import test from 'node:test';
import assert from 'node:assert/strict';
import { dec } from '../src/decimal.mjs';
import { checkProgram } from '../src/eval.mjs';
import { buildRecords } from '../src/records.mjs';
import { decideInterval, displayHazard, displayInterval, triageRecords } from '../src/disposition.mjs';
import { readInput } from '../input.mjs';

const { source, records } = await readInput();
const { program } = checkProgram(source.toString('utf8'), records);
const recs = buildRecords(program, records);

test('区间判定：端点包含，跨界为待测', () => {
  const L = dec('9.90');
  const U = dec('10.10');
  assert.equal(decideInterval([dec('9.90'), dec('10.10')], [L, U]), 'pass');
  assert.equal(decideInterval([dec('10.10'), dec('10.20')], [L, U]), 'pending');
  assert.equal(decideInterval([dec('10.11'), dec('10.20')], [L, U]), 'fail');
  assert.equal(decideInterval([dec('9.80'), dec('9.89')], [L, U]), 'fail');
});

test('批次分流：冲突待裁不自动并票', () => {
  const tri = triageRecords(recs, ['opening', 'face']);
  const byPart = Object.fromEntries(tri.map(t => [t.part, t]));
  assert.equal(byPart.P1.status, 'conflict');
  assert.equal(byPart.P1.criteria.opening.status, 'conflict');
  assert.equal(byPart.P2.status, 'accepted');
  assert.deepEqual(byPart.P1.explanatory, ['b']);
});

test('显示取整不缩小证据区间', () => {
  const shown = displayInterval([dec('10.05'), dec('10.09')], 1);
  assert.deepEqual(shown, { lo: '10.0', hi: '10.1', center: '10.1' });
});

test('用显示值放行的误放风险被标出', () => {
  // 完整区间整体越上限，但中心值按 1 位取整后看似合格
  const h = displayHazard([dec('10.115'), dec('10.125')], [dec('9.9'), dec('10.1')], 1);
  assert.equal(h.displayedCenter, '10.1');
  assert.equal(h.displayedDecision, 'pass');
  assert.equal(h.exactDecision, 'fail');
  assert.equal(h.hazard, true);
  // 完整区间合格时无风险
  const ok = displayHazard([dec('10.05'), dec('10.09')], [dec('9.9'), dec('10.1')], 1);
  assert.equal(ok.hazard, false);
});
