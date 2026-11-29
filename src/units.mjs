// 量纲与温度原点代数。
// 温度绝对值（degC，origin 'abs'）与温差（deltaC，origin 'delta'）含义不同：
//   绝对值 - 绝对值 = 温差；绝对值 ± 温差 = 绝对值；温差 ± 温差 = 温差；
//   绝对值 + 绝对值、温差 - 绝对值、绝对值参与乘除 —— 均为量纲不合。

export class DimensionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DimensionError';
  }
}

function normalizeDim(dim) {
  const out = {};
  for (const [k, v] of Object.entries(dim)) {
    if (v !== 0) out[k] = v;
  }
  return out;
}

export const DIMENSIONLESS = { dim: {}, origin: null };

// 单位表：dim 以 L（长度）、T（温度）为基；origin 仅对纯温度量有意义。
const UNIT_TABLE = {
  mm: { dim: { L: 1 }, origin: null },
  degC: { dim: { T: 1 }, origin: 'abs' },
  deltaC: { dim: { T: 1 }, origin: 'delta' },
  'mm/deltaC': { dim: { L: 1, T: -1 }, origin: null },
  '': DIMENSIONLESS,
};

export function typeOfUnit(unit) {
  const t = UNIT_TABLE[unit ?? ''];
  return t ? { dim: { ...t.dim }, origin: t.origin } : null;
}

export function knownUnits() {
  return Object.keys(UNIT_TABLE).filter(u => u !== '');
}

export function dimEq(a, b) {
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => a[k] === b[k]);
}

function dimAdd(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = (out[k] ?? 0) + v;
  return normalizeDim(out);
}

function isPureTemp(dim) {
  return dim.T === 1 && Object.keys(dim).length === 1;
}

export function dimLabel(dim) {
  if (Object.keys(dim).length === 0) return '无量纲';
  if (dimEq(dim, { L: 1 })) return '长度';
  if (dimEq(dim, { T: 1 })) return '温度';
  if (dimEq(dim, { L: 1, T: -1 })) return '长度/温度';
  return `复合量纲(${Object.entries(dim).map(([k, v]) => `${k}^${v}`).join('·')})`;
}

export function typeLabel(t) {
  const base = dimLabel(t.dim);
  if (t.origin === 'abs') return `${base}(绝对值)`;
  if (t.origin === 'delta') return `${base}(温差)`;
  return base;
}

export function addSubTypes(a, b, op) {
  if (!dimEq(a.dim, b.dim)) {
    throw new DimensionError(`量纲不合：${typeLabel(a)} 与 ${typeLabel(b)} 不能相${op === '+' ? '加' : '减'}`);
  }
  if (isPureTemp(a.dim)) {
    const oa = a.origin;
    const ob = b.origin;
    if (op === '+') {
      if (oa === 'abs' && ob === 'abs') throw new DimensionError('量纲不合：两个绝对温度不能相加（绝对值与温差含义不同）');
      if (oa === 'abs' && ob === 'delta') return { dim: a.dim, origin: 'abs' };
      if (oa === 'delta' && ob === 'abs') return { dim: a.dim, origin: 'abs' };
      return { dim: a.dim, origin: 'delta' };
    }
    if (oa === 'abs' && ob === 'abs') return { dim: a.dim, origin: 'delta' };
    if (oa === 'abs' && ob === 'delta') return { dim: a.dim, origin: 'abs' };
    if (oa === 'delta' && ob === 'delta') return { dim: a.dim, origin: 'delta' };
    throw new DimensionError('量纲不合：温差不能减去绝对温度');
  }
  return { dim: a.dim, origin: null };
}

export function mulTypes(a, b) {
  if (a.origin === 'abs' || b.origin === 'abs') {
    throw new DimensionError('量纲不合：绝对温度不能参与乘除（只有温差可以）');
  }
  const dim = dimAdd(a.dim, b.dim);
  const origin = isPureTemp(dim) && (a.origin === 'delta' || b.origin === 'delta') ? 'delta' : null;
  return { dim, origin };
}
