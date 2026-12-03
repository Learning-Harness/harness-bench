/**
 * Benchmark adapter registry.
 *
 * Adding a benchmark is a manifest plus (when its route is executable) an
 * adapter object with `execute` and `collect`. The catalog and the panel read
 * the manifest, not the adapter's private state.
 */
import { createTerminalBenchAdapter } from './terminal-bench.js';
import { createGatedAdapters } from './gated.js';

export function benchmarkAdapters() {
  return [createTerminalBenchAdapter(), ...createGatedAdapters()];
}

export function adapterIds() {
  return benchmarkAdapters().map((adapter) => adapter.id);
}
