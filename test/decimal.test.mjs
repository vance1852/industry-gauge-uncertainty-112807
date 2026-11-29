import test from 'node:test';
import assert from 'node:assert/strict';
import { dec, add, sub, mul, cmp, round, toString, toFixed } from '../src/decimal.mjs';

test('十进制精确：录入值相减不受浮点污染', () => {
  assert.equal(toString(sub(dec('100.11'), dec('90.00'))), '10.11');
  assert.equal(toString(add(dec('0.1'), dec('0.2'))), '0.3');
  assert.equal(toString(mul(dec('16.0'), dec('0.01'))), '0.16');
});

test('规范化与比较', () => {
  assert.equal(toString(dec('-0.30')), '-0.3');
  assert.equal(toString(dec('0')), '0');
  assert.equal(cmp(dec('9.90'), dec('9.9')), 0);
  assert.equal(cmp(dec('10.09'), dec('10.10')), -1);
});

test('取整：half 按绝对值四舍五入，floor/ceil 定向', () => {
  assert.equal(toString(round(dec('10.05'), 1, 'half')), '10.1');
  assert.equal(toString(round(dec('-10.05'), 1, 'half')), '-10.1');
  assert.equal(toString(round(dec('10.04'), 1, 'half')), '10');
  assert.equal(toString(round(dec('10.05'), 1, 'floor')), '10');
  assert.equal(toString(round(dec('-10.05'), 1, 'floor')), '-10.1');
  assert.equal(toString(round(dec('10.01'), 1, 'ceil')), '10.1');
  assert.equal(toString(round(dec('-10.01'), 1, 'ceil')), '-10');
  assert.equal(toString(round(dec('10.05'), 2, 'half')), '10.05');
});

test('toFixed 补齐显示位数', () => {
  assert.equal(toFixed(dec('10'), 1), '10.0');
  assert.equal(toFixed(dec('99.8'), 2), '99.80');
  assert.equal(toFixed(dec('10.05'), 1), '10.1');
});
