import test from 'node:test';
import assert from 'node:assert/strict';
import { dec, toString } from '../src/decimal.mjs';
import { makeQ, addQ, subQ, mulQ, radius, intervalOf } from '../src/affine.mjs';

// 两台读数共用同一证书符号 s：差值中共享偏差相消，不等于两次独立误差。
test('共享校准因子在差值中相消', () => {
  const left = makeQ(dec('90.00'), [['i:l', dec('0.01')], ['s', dec('0.30')]]);
  const right = makeQ(dec('100.11'), [['i:r', dec('0.01')], ['s', dec('0.30')]]);
  const gap = subQ(right, left);
  assert.equal(gap.terms.has('s'), false);
  assert.equal(toString(radius(gap)), '0.02');
  assert.deepEqual(intervalOf(gap).map(toString), ['10.09', '10.13']);
});

test('同向相加时共享偏差按一次相关量叠加而非独立', () => {
  const left = makeQ(dec('90.00'), [['i:l', dec('0.01')], ['s', dec('0.30')]]);
  const right = makeQ(dec('100.11'), [['i:r', dec('0.01')], ['s', dec('0.30')]]);
  const sum = addQ(right, left);
  assert.equal(toString(sum.terms.get('s')), '0.6');
  assert.equal(toString(radius(sum)), '0.62');
});

test('乘法引入保守高阶余项', () => {
  const a = makeQ(dec('1'), [['x', dec('0.5')]]);
  const b = makeQ(dec('1'), [['y', dec('0.5')]]);
  let made = null;
  const q = mulQ(a, b, () => {
    made = 'p';
    return 'p';
  });
  assert.equal(made, 'p');
  assert.equal(toString(radius(q)), '1.25');
  assert.deepEqual(intervalOf(q).map(toString), ['-0.25', '2.25']);
});
