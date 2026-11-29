// 精确十进制：value = m * 10^e，m 为 BigInt。
// 规范化：m 不含多余尾零；0 统一为 { m: 0n, e: 0 }。
// 录入的十进制字符串视为精确值，判定全程不经过浮点。

function normalize(m, e) {
  if (m === 0n) return { m: 0n, e: 0 };
  while (m % 10n === 0n) {
    m /= 10n;
    e += 1;
  }
  return { m, e };
}

export function dec(raw) {
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw)) throw new Error(`只允许整数值转入十进制: ${raw}`);
    raw = String(raw);
  }
  if (typeof raw !== 'string') throw new Error(`无法解析十进制数: ${String(raw)}`);
  const m = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(raw.trim());
  if (!m) throw new Error(`无法解析十进制数: ${raw}`);
  const sign = m[1] === '-' ? -1n : 1n;
  const mantissa = sign * BigInt(m[2] + (m[3] ?? ''));
  return normalize(mantissa, -(m[3] ?? '').length);
}

export const ZERO = dec('0');
export const ONE = dec('1');

function align(a, b) {
  const e = Math.min(a.e, b.e);
  return [a.m * 10n ** BigInt(a.e - e), b.m * 10n ** BigInt(b.e - e), e];
}

export function add(a, b) {
  const [x, y, e] = align(a, b);
  return normalize(x + y, e);
}

export function sub(a, b) {
  const [x, y, e] = align(a, b);
  return normalize(x - y, e);
}

export function neg(a) {
  return normalize(-a.m, a.e);
}

export function mul(a, b) {
  return normalize(a.m * b.m, a.e + b.e);
}

export function abs(a) {
  return a.m < 0n ? neg(a) : a;
}

export function cmp(a, b) {
  const [x, y] = align(a, b);
  return x < y ? -1 : x > y ? 1 : 0;
}

export function eq(a, b) {
  return cmp(a, b) === 0;
}

export function isZero(a) {
  return a.m === 0n;
}

export function min(a, b) {
  return cmp(a, b) <= 0 ? a : b;
}

export function max(a, b) {
  return cmp(a, b) >= 0 ? a : b;
}

export function toString(d) {
  if (d.m === 0n) return '0';
  const negative = d.m < 0n;
  const digits = (negative ? -d.m : d.m).toString();
  const sign = negative ? '-' : '';
  if (d.e >= 0) return sign + digits + '0'.repeat(d.e);
  const point = digits.length + d.e;
  if (point > 0) return sign + digits.slice(0, point) + '.' + digits.slice(point);
  return sign + '0.' + '0'.repeat(-point) + digits;
}

// 按小数位数取整。mode: 'half'（绝对值四舍五入，用于显示中心值）、
// 'floor'（向小，用于区间下端显示）、'ceil'（向大，用于区间上端显示）。
export function round(d, digits, mode = 'half') {
  if (!Number.isInteger(digits) || digits < 0) throw new Error(`取整位数须为非负整数: ${digits}`);
  const shift = -d.e - digits;
  if (shift <= 0) return d;
  const div = 10n ** BigInt(shift);
  let q = d.m / div;
  const r = d.m % div;
  if (r !== 0n) {
    if (mode === 'floor') {
      if (d.m < 0n) q -= 1n;
    } else if (mode === 'ceil') {
      if (d.m > 0n) q += 1n;
    } else if (mode === 'half') {
      if (2n * (r < 0n ? -r : r) >= div) q += d.m < 0n ? -1n : 1n;
    } else {
      throw new Error(`未知取整方式: ${mode}`);
    }
  }
  return normalize(q, -digits);
}

// 显示用：先按 'half' 取整，再补齐到指定位数的小数位。
export function toFixed(d, digits) {
  const s = toString(round(d, digits, 'half'));
  if (digits === 0) return s;
  const point = s.indexOf('.');
  if (point === -1) return s + '.' + '0'.repeat(digits);
  const have = s.length - point - 1;
  return have >= digits ? s : s + '0'.repeat(digits - have);
}
