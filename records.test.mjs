import test from 'node:test';
import assert from 'node:assert/strict';
import { readInput } from './input.mjs';

test('测量记录含共享因子、超温读数和追溯边界', async () => {
  const { records } = await readInput();
  const [initial, warm, repeat] = records.observations;
  assert.equal(initial.left[2], initial.right[2]);
  assert.ok(Number(warm.surface) > records.certificates[1].temperature[1]);
  assert.equal(repeat.part, initial.part);
  assert.equal(records.revision.valid[1], initial.t);
});
