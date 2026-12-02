import assert from 'node:assert/strict';
import { average, sum } from '../src/sum.js';

assert.equal(sum(2, 3), 5);
assert.equal(sum(-1, 1), 0);
assert.equal(average([2, 4, 6]), 4);
assert.equal(average([]), 0);

console.log('all assertions passed');
