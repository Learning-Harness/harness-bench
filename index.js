// Root GitHub install entrypoint. Resolve the implementation inside the
// repository so the public repo URL works without a machine-specific path.
export { name, inject, apply } from './packages/harness-bench/index.js';
