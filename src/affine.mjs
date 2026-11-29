// 仿射算术：量 = 中心值 + Σ 系数·εᵢ，εᵢ ∈ [-1, 1] 为噪声符号。
// 共享校准因子在多个读数间使用同一个符号：差值中同名符号的系数先相消再取绝对值，
// 因此同一个校准偏差用两次不会变成两次独立误差。
// 区间半径 = Σ|系数|，端点包含。

import { ZERO, add, sub, neg, mul, abs, isZero } from './decimal.mjs';

// terms: [符号 id, 系数 Dec][]，零系数项丢弃。
export function makeQ(center, terms = []) {
  const map = new Map();
  for (const [id, coeff] of terms) {
    if (isZero(coeff)) continue;
    map.set(id, coeff);
  }
  return { center, terms: map };
}

export function constQ(value) {
  return makeQ(value, []);
}

function mergeTerms(a, b, signB) {
  const out = new Map(a);
  for (const [id, coeff] of b) {
    const next = signB < 0 ? neg(coeff) : coeff;
    const merged = out.has(id) ? add(out.get(id), next) : next;
    if (isZero(merged)) out.delete(id);
    else out.set(id, merged);
  }
  return out;
}

export function addQ(a, b) {
  return { center: add(a.center, b.center), terms: mergeTerms(a.terms, b.terms, 1) };
}

export function subQ(a, b) {
  return { center: sub(a.center, b.center), terms: mergeTerms(a.terms, b.terms, -1) };
}

export function negQ(a) {
  return { center: neg(a.center), terms: mergeTerms(new Map(), a.terms, -1) };
}

export function scaleQ(a, k) {
  const terms = new Map();
  for (const [id, coeff] of a.terms) terms.set(id, mul(coeff, k));
  return { center: mul(a.center, k), terms };
}

export function radius(q) {
  let r = ZERO;
  for (const coeff of q.terms.values()) r = add(r, abs(coeff));
  return r;
}

// 乘法：线性部分精确；(Σ|aᵢ|)(Σ|bᵢ|) 作为新的独立噪声符号保守包络高阶项。
// freshSymbol(halfWidth) 由调用方提供，返回新符号 id 并登记来源。
export function mulQ(a, b, freshSymbol) {
  const terms = new Map();
  for (const [id, coeff] of a.terms) terms.set(id, mul(coeff, b.center));
  for (const [id, coeff] of b.terms) {
    const next = mul(coeff, a.center);
    const merged = terms.has(id) ? add(terms.get(id), next) : next;
    if (isZero(merged)) terms.delete(id);
    else terms.set(id, merged);
  }
  const ra = radius(a);
  const rb = radius(b);
  if (!isZero(ra) && !isZero(rb)) {
    const half = mul(ra, rb);
    terms.set(freshSymbol(half), half);
  }
  return { center: mul(a.center, b.center), terms };
}

export function intervalOf(q) {
  const r = radius(q);
  return [sub(q.center, r), add(q.center, r)];
}
