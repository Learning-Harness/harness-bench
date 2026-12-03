/**
 * Host half of the Harness Bench bundle.
 *
 * Function plugin (named `name` / `inject` / `apply`, no default export, per
 * packages/AGENTS.md). It contributes:
 * - model-facing tools (`ctx.tools`, required);
 * - live runtime measurement: a LiveMonitor following `session/*` events on
 *   this fiber, rescoring each session at turn end;
 * - the `harnessBench` projection unit, registered as an optional contributor
 *   under `ctx.inject(['sessionProjections'], …)`, so the composer panel reads
 *   live figures through the projection seam;
 * - read-only JSON routes for saved runs and live scorecards (optional
 *   `webServer`).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveConfig } from './src/config.js';
import { BenchEngine } from './src/engine.js';
import { makeLiveProjection } from './src/live/fold.js';
import { LiveMonitor } from './src/live/monitor.js';
import { makeTools } from './src/tools.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export const name = 'harness-bench';
export const inject = ['tools', 'credentials', 'settings'];

export function apply(ctx, config) {
  const resolved = resolveConfig(config, here);
  const engine = new BenchEngine(resolved, { dsh: ctx });

  if (resolved.live.enabled) {
    engine.live = new LiveMonitor(ctx, engine, resolved).start();
    ctx.effect(() => () => {
      engine.live = null;
    });
    ctx.inject(['sessionProjections'], async (projectionCtx) => {
      // Awaited registration belongs to this inner fiber and is released when it unloads.
      await projectionCtx.sessionProjections.register(makeLiveProjection(resolved));
    });
  }

  for (const definition of makeTools(engine)) {
    ctx.effect(() => ctx.tools.register(definition));
  }
  ctx.inject(['webServer'], (webCtx) => {
    // DSH Desktop loads its static dsh-app:// document and receives these
    // startup globals through the structured injection table. tapIndex below
    // remains as the compatibility path for ordinary served pages.
    engine.registerIndexInjections(webCtx);
    const dispose = engine.serve(webCtx.webServer);
    webCtx.effect(() => dispose);
  });
}
