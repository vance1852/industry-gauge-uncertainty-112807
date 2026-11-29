import test from 'node:test';
import assert from 'node:assert/strict';
import { toString } from '../src/decimal.mjs';
import { buildSchema, checkProgram, evaluateObservation } from '../src/eval.mjs';
import { readInput } from '../input.mjs';

const { source, records } = await readInput();
const text = source.toString('utf8');
const certs = Object.fromEntries(records.certificates.map(c => [c.id, c]));
const ctx = { constants: records.constants, certs, schema: buildSchema(records) };
const { program, diagnostics } = checkProgram(text, records);

test('示例规程静态检查通过', () => {
  assert.deepEqual(diagnostics, []);
  assert.equal(program.lines.length, 4);
});

test('量纲不合定位到原式运算符', () => {
  const bad = 'feature gap = right - left\nfeature bad = gap + surface\n';
  const r = checkProgram(bad, records);
  assert.equal(r.diagnostics.length, 1);
  const d = r.diagnostics[0];
  assert.match(d.message, /量纲不合/);
  assert.equal(bad.slice(d.span.start, d.span.end), '+');
});

test('两个绝对温度相加被指出', () => {
  const bad = 'feature bad = surface + reference\n';
  const r = checkProgram(bad, records);
  assert.equal(r.diagnostics.length, 1);
  assert.match(r.diagnostics[0].message, /绝对温度不能相加/);
});

test('判定区间单位与表达式量纲不符时定位到区间', () => {
  const bad = 'feature gap = right - left\ncriterion bad = gap inside [1 degC, 2 degC]\n';
  const r = checkProgram(bad, records);
  assert.equal(r.diagnostics.length, 1);
  const d = r.diagnostics[0];
  assert.match(d.message, /量纲不符/);
  assert.equal(bad.slice(d.span.start, d.span.end), '[1 degC, 2 degC]');
});

test('区间两端单位不一致与循环引用', () => {
  const mixed = 'criterion c = right inside [1 mm, 2]\n';
  assert.match(checkProgram(mixed, records).diagnostics[0].message, /单位不一致/);
  const cyclic = 'feature a = b\nfeature b = a\n';
  assert.match(checkProgram(cyclic, records).diagnostics[0].message, /循环引用/);
});

test('观测 a 求值：共享因子相消，判定用完整区间', () => {
  const ev = evaluateObservation(program, ctx, records.observations[0], { certs });
  assert.equal(ev.findings.length, 0);
  assert.deepEqual(ev.criteria.opening.interval.map(toString), ['10.05', '10.09']);
  assert.equal(ev.criteria.opening.decision, 'pass');
  assert.deepEqual(ev.criteria.face.interval.map(toString), ['99.8', '100.42']);
  assert.equal(ev.criteria.face.decision, 'pass');
  assert.deepEqual(ev.features.gap.interval.map(toString), ['10.09', '10.13']);
  // gap 中共享偏差相消：opening 的不确定度只剩两个独立误差
  assert.ok(ev.criteria.opening.sources.every(s => s.kind === 'independent'));
  // face 直接使用 right：共享校准偏差保留
  const shared = ev.criteria.face.sources.find(s => s.kind === 'shared-cert');
  assert.equal(shared.certId, 'A0');
  assert.equal(toString(shared.coeff), '0.3');
});

test('漏掉相关性的对照：同一观测结论滞留为待测', () => {
  const naive = evaluateObservation(program, ctx, records.observations[0], { certs, independentShared: true });
  assert.deepEqual(naive.criteria.opening.interval.map(toString), ['9.45', '10.69']);
  assert.equal(naive.criteria.opening.decision, 'pending');
});

test('超温读数的证书范围不符定位到读数变量的原式出现处', () => {
  const ev = evaluateObservation(program, ctx, records.observations[1], { certs });
  assert.equal(ev.findings.length, 3);
  assert.ok(ev.findings.every(f => f.code === 'cert-temperature' && f.certId === 'B0'));
  const spots = ev.findings.map(f => text.slice(f.span.start, f.span.end)).sort();
  assert.deepEqual(spots, ['left', 'right', 'right']);
});

test('修订后的证书有效期使读数不可采信', () => {
  const revised = { ...certs, A0: { ...certs.A0, valid: [0, 12] } };
  const ev = evaluateObservation(program, ctx, records.observations[0], { certs: revised });
  assert.ok(ev.findings.length > 0);
  assert.ok(ev.findings.every(f => f.code === 'cert-validity' && f.certId === 'A0'));
});
