import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/engine.mjs';
import { readInput } from '../input.mjs';

const { source, records } = await readInput();
const report = analyze(source.toString('utf8'), records);

test('端到端：编译、判定、冲突、分流、追溯', () => {
  assert.equal(report.fatal, false);
  assert.deepEqual(report.diagnostics, []);
  assert.equal(report.conflicts.length, 1);
  const tri = Object.fromEntries(report.triage.map(t => [t.part, t.status]));
  assert.equal(tri.P1, 'conflict');
  assert.equal(tri.P2, 'accepted');
  assert.equal(report.revision.packages[0].next.status, 'returned');
});

test('端到端：显示层与相关性对照', () => {
  const a = report.records.find(r => r.id === 'a');
  assert.equal(a.criteria.opening.decision, 'pass');
  assert.equal(a.criteria.opening.naive.decision, 'pending');
  assert.deepEqual(a.criteria.opening.interval, ['10.05', '10.09']);
  const d = report.display['a:opening'];
  assert.equal(d.shown.center, '10.1');
  assert.equal(d.hazard.hazard, false);
  const b = report.records.find(r => r.id === 'b');
  assert.equal(b.admissible, false);
});

test('分析结果可直接 JSON 化供签证据', () => {
  assert.doesNotThrow(() => JSON.stringify(report));
});
