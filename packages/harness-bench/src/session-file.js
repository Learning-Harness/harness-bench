/**
 * Reads one harness log file into JSON records.
 *
 * DSH stores a session as `session.v<N>.jsonl.zstd`: one JSON header frame
 * followed by one zstd frame per committed batch. Node's zstd API decodes the
 * first frame of a buffer, so every frame start is detected by probing each
 * candidate offset and keeping the probes that decode and look like JSONL.
 * Plain `.jsonl` files are read as UTF-8.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { sha256 } from './util.js';

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

/**
 * The log file of one DSH session id. Sessions live under
 * `<sessionsDir>/<encoded cwd>/<sessionId>/session.v<N>.jsonl[.zstd]`; the cwd
 * encoding is not reproduced here, so every project directory is checked.
 */
export function findSessionById(sessionId, sessionsDir = path.join(os.homedir(), '.dsh', 'sessions')) {
  if (typeof sessionId !== 'string' || !sessionId || sessionId.includes('/') || sessionId.includes('\\') || sessionId.startsWith('.')) return null;
  let projects;
  try {
    projects = fs.readdirSync(sessionsDir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const project of projects) {
    if (!project.isDirectory()) continue;
    const sessionDir = path.join(sessionsDir, project.name, sessionId);
    let files;
    try {
      files = fs.readdirSync(sessionDir);
    } catch {
      continue;
    }
    const log = files.filter((name) => /\.jsonl(\.zstd)?$/.test(name)).sort().pop();
    if (log) return path.join(sessionDir, log);
  }
  return null;
}

/** Newest DSH session log under the profile sessions directory. */
export function findLatestSession(sessionsDir = path.join(os.homedir(), '.dsh', 'sessions')) {
  const found = [];
  let projects;
  try {
    projects = fs.readdirSync(sessionsDir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const project of projects) {
    if (!project.isDirectory()) continue;
    const projectDir = path.join(sessionsDir, project.name);
    let sessions;
    try {
      sessions = fs.readdirSync(projectDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const session of sessions) {
      if (!session.isDirectory()) continue;
      const sessionDir = path.join(projectDir, session.name);
      let files;
      try {
        files = fs.readdirSync(sessionDir);
      } catch {
        continue;
      }
      for (const name of files) {
        if (!/\.jsonl(\.zstd)?$/.test(name)) continue;
        const file = path.join(sessionDir, name);
        try {
          const stat = fs.statSync(file);
          found.push({ file, mtimeMs: stat.mtimeMs, bytes: stat.size });
        } catch {
          /* unreadable entry */
        }
      }
    }
  }
  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found[0]?.file ?? null;
}

/** Decode every zstd frame in a buffer, in order. */
function decodeZstdFrames(buf) {
  const offsets = [];
  let index = -1;
  while ((index = buf.indexOf(ZSTD_MAGIC, index + 1)) !== -1) offsets.push(index);
  if (offsets.length === 0) throw new Error('not a zstd stream: no frame magic found');
  let text = '';
  let frames = 0;
  for (const offset of offsets) {
    let decoded;
    try {
      decoded = zlib.zstdDecompressSync(buf.subarray(offset));
    } catch {
      continue; // a magic-like byte sequence inside compressed data
    }
    const chunk = decoded.toString('utf8');
    if (!chunk.trim()) continue;
    text += chunk.endsWith('\n') ? chunk : `${chunk}\n`;
    frames += 1;
  }
  return { text, frames };
}

/**
 * Read one session/log file.
 * @param {string} file - absolute path, or "latest" for the newest DSH session.
 * @param {{maxBytes:number, sessionsDir?:string}} options
 * @returns {{file:string, bytes:number, sha256:string, compressed:boolean, frames:number, records:object[], badLines:number, text:string}}
 */
export function readSessionFile(file, options) {
  const target = file === 'latest' ? findLatestSession(options.sessionsDir) : file;
  if (!target) throw new Error('no session log found; pass an explicit source path');
  const resolved = path.resolve(target);
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) throw new Error(`source is not a file: ${resolved}`);
  if (stat.size > options.maxBytes) {
    throw new Error(`source is ${stat.size} bytes, above maxSourceBytes (${options.maxBytes})`);
  }
  const buf = fs.readFileSync(resolved);
  const compressed = buf.length >= 4 && buf.subarray(0, 4).equals(ZSTD_MAGIC);
  const { text, frames } = compressed ? decodeZstdFrames(buf) : { text: buf.toString('utf8'), frames: 0 };
  const parsed = parseJsonl(text);
  return {
    file: resolved,
    bytes: buf.length,
    sha256: sha256(buf),
    compressed,
    frames,
    records: parsed.records,
    badLines: parsed.badLines,
    text,
  };
}

export function parseJsonl(text) {
  const records = [];
  let badLines = 0;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const value = JSON.parse(trimmed);
      if (value && typeof value === 'object') records.push(value);
      else badLines += 1;
    } catch {
      badLines += 1;
    }
  }
  return { records, badLines };
}
