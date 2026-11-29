import test from 'node:test';
import assert from 'node:assert/strict';
import { toString } from '../src/decimal.mjs';
import { checkProgram } from '../src/eval.mjs';
import { buildRecords, certTableOf, findConflicts } from '../src/records.mjs';
import { readInput } from '../input.mjs';

const { source, records } = await readInput();
const { program } = checkProgram(source.toString('utf8'), records);
const certs = certTableOf(records);
const recs = buildRecords(program, records);

test('复测记录与旧记录同看：超温记录仅作说明', () => {
  const byId = Object.fromEntries(recs.map(r => [r.id, r]));
  assert.equal(byId.a.admissible, true);
  assert.equal(byId.b.admissible, false);
  assert.equal(byId.b.findings.length, 3);
  assert.equal(byId.c.admissible, true);
  assert.equal(byId.d.admissible, true);
  assert.equal(byId.e.admissible, true);
  assert.equal(byId.e.group, 'alternatives');
});

test('两份都有效却相互矛盾时给出可追查的冲突前提', () => {
  const conflicts = findConflicts(recs, certs);
  assert.equal(conflicts.length, 1);
  const c = conflicts[0];
  assert.equal(c.part, 'P1');
  assert.equal(c.criterion, 'opening');
  const byRecord = Object.fromEntries(c.sides.map(s => [s.record, s]));
  assert.deepEqual(Object.keys(byRecord).sort(), ['a', 'c', 'e']);
  assert.equal(byRecord.a.decision, 'pass');
  assert.deepEqual(byRecord.a.interval.map(toString), ['10.05', '10.09']);
  assert.equal(byRecord.c.decision, 'fail');
  // 前提可追查：读数三元组与证书范围都在
  assert.deepEqual(byRecord.a.premises.readings.right, ['100.11', '0.01', 'A0']);
  assert.deepEqual(byRecord.a.premises.certificates.A0.valid, [0, 31]);
  assert.deepEqual(byRecord.c.premises.certificates.B0.temperature, [10, 35]);
  // 仅作说明的 b 不参与冲突
  assert.equal(byRecord.b, undefined);
});
