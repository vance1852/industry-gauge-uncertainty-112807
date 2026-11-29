import test from 'node:test';
import assert from 'node:assert/strict';
import { checkProgram } from '../src/eval.mjs';
import { readjudicate, revisionImpact, revisedCertTable } from '../src/revision.mjs';
import { readInput } from '../input.mjs';

const { source, records } = await readInput();
const { program } = checkProgram(source.toString('utf8'), records);

test('修订追溯：仅受影响处置需重新核定', () => {
  const impact = revisionImpact(program, records);
  assert.equal(impact.affected.length, 1);
  assert.equal(impact.affected[0].part, 'P1');
  assert.equal(impact.affected[0].reading, 'a');
  // 同一理由在多处原式位置出现，归并为一条并保留全部位置
  assert.equal(impact.affected[0].reasons.length, 1);
  assert.equal(impact.affected[0].reasons[0].spans.length, 3);
  assert.equal(impact.stands.length, 1);
  assert.equal(impact.stands[0].part, 'P2');
  assert.match(impact.stands[0].note, /不受修订影响/);
});

test('重新核定：区分新处置、旧结论与仍缺的证据', () => {
  const { packages } = readjudicate(program, records);
  assert.equal(packages.length, 1);
  const p = packages[0];
  assert.equal(p.part, 'P1');
  // 旧结论：当时签判所据的证书（修订前）与读数被保留
  assert.equal(p.old.disposition, 'accepted');
  assert.equal(p.old.reading, 'a');
  assert.deepEqual(p.old.certificates.A0.valid, [0, 31]);
  assert.equal(p.old.criteria.opening.decision, 'pass');
  assert.match(p.old.fingerprint, /^[0-9a-f]{64}$/);
  // 新处置：用下一组测量重新办理
  assert.equal(p.next.status, 'returned');
  assert.deepEqual(p.next.evidence, ['c', 'e']);
  assert.deepEqual(p.next.explanatory.sort(), ['a', 'b']);
  // 仍缺的证据：无
  assert.deepEqual(p.missing, []);
  assert.match(p.fingerprint, /^[0-9a-f]{64}$/);
});

test('没有可用的下一组测量时列出仍缺的证据', () => {
  const cutDown = {
    ...records,
    observations: records.observations.filter(o => o.id === 'a'),
    alternatives: [],
    previous: records.previous.filter(p => p.part === 'P1'),
  };
  const { packages } = readjudicate(program, cutDown);
  assert.equal(packages.length, 1);
  assert.equal(packages[0].next.status, 'pending');
  assert.deepEqual(packages[0].next.evidence, []);
  assert.deepEqual(packages[0].missing, ['opening', 'face']);
});

test('修订后的证书表保留原有效期备查', () => {
  const table = revisedCertTable(records);
  assert.deepEqual(table.A0.valid, [0, 12]);
  assert.deepEqual(table.A0.revisedFrom, [0, 31]);
  assert.deepEqual(table.B0.valid, [5, 30]);
});
