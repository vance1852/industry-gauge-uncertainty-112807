import test from 'node:test';
import assert from 'node:assert/strict';
import { addSubTypes, mulTypes, typeOfUnit, DimensionError } from '../src/units.mjs';

const abs = typeOfUnit('degC');
const delta = typeOfUnit('deltaC');
const mm = typeOfUnit('mm');
const coeff = typeOfUnit('mm/deltaC');

test('温度绝对值与温差含义不同', () => {
  assert.equal(addSubTypes(abs, abs, '-').origin, 'delta');
  assert.equal(addSubTypes(abs, delta, '+').origin, 'abs');
  assert.equal(addSubTypes(abs, delta, '-').origin, 'abs');
  assert.equal(addSubTypes(delta, delta, '+').origin, 'delta');
  assert.throws(() => addSubTypes(abs, abs, '+'), DimensionError);
  assert.throws(() => addSubTypes(delta, abs, '-'), /温差不能减去绝对温度/);
});

test('温差乘系数得长度，绝对温度不能参与乘法', () => {
  const heat = mulTypes(delta, coeff);
  assert.deepEqual(heat, { dim: { L: 1 }, origin: null });
  assert.throws(() => mulTypes(abs, coeff), /绝对温度不能参与乘除/);
});

test('不同量纲不能相加减', () => {
  assert.throws(() => addSubTypes(mm, abs, '+'), /量纲不合/);
  assert.equal(addSubTypes(mm, mm, '-').dim.L, 1);
});
