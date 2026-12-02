/** Metric registry: a dimension is a module exporting `{ id, label, evaluate }`. */
import * as tokens from './tokens.js';
import * as logging from './logging.js';
import * as calls from './calls.js';
import * as visualization from './visualization.js';
import * as reproducibility from './reproducibility.js';
import * as task from './task.js';

export const METRICS = [task, tokens, logging, calls, visualization, reproducibility];

export function evaluateAll(run, ctx) {
  const dimensions = {};
  for (const metric of METRICS) {
    const result = metric.evaluate(run, ctx);
    if (!result) continue;
    dimensions[metric.id] = { ...result, id: metric.id, label: metric.label };
  }
  return dimensions;
}
