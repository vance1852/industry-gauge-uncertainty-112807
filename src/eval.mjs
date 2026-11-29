// 规程求值。
// checkProgram：静态量纲检查，诊断带原式位置（量纲不合定位到运算符）。
// evaluateObservation：按一条观测求值，证书范围不符（有效期、使用温度、单位）
// 作为采信障碍定位到读数变量的原式出现处；此类观测只能作为说明。

import { dec, ZERO, add as dAdd, sub as dSub, mul as dMul, cmp as dCmp } from './decimal.mjs';
import { DIMENSIONLESS, DimensionError, addSubTypes, mulTypes, dimEq, dimLabel, typeLabel, typeOfUnit } from './units.mjs';
import { constQ, makeQ, addQ, subQ, negQ, mulQ, intervalOf, radius } from './affine.mjs';
import { parseProgram, ParseError } from './parser.mjs';
import { decideInterval } from './disposition.mjs';

export const READING_VARS = ['left', 'right'];
const HALF = dec('0.5');

// 量纲环境：读数变量（单位随证书）、环境量 surface（degC 绝对温度）、records 常量。
export function buildSchema(records) {
  const vars = new Map();
  const certUnits = [...new Set((records.certificates ?? []).map(c => c.unit))];
  let readingType = null;
  let readingProblem = null;
  if (certUnits.length === 1) {
    readingType = typeOfUnit(certUnits[0]);
    if (!readingType) readingProblem = `未知单位 ${certUnits[0]}`;
  } else {
    readingProblem = `证书单位不一致：${certUnits.join('、') || '（无证书）'}`;
  }
  for (const name of READING_VARS) vars.set(name, { kind: 'reading', type: readingType, problem: readingProblem });
  vars.set('surface', { kind: 'env', type: typeOfUnit('degC') });
  for (const [name, c] of Object.entries(records.constants ?? {})) {
    const type = typeOfUnit(c.unit);
    vars.set(name, { kind: 'const', type, value: dec(c.value), unit: c.unit, problem: type ? null : `未知单位 ${c.unit}` });
  }
  return vars;
}

function indexFeatures(program, diagnostics) {
  const features = new Map();
  const criteria = new Set();
  for (const line of program.lines) {
    if (line.kind === 'feature') {
      if (features.has(line.name)) diagnostics.push({ message: `特征 ${line.name} 重复定义`, span: line.nameSpan });
      else features.set(line.name, line);
    } else if (line.kind === 'criterion') {
      if (criteria.has(line.name)) diagnostics.push({ message: `判定 ${line.name} 重复定义`, span: line.nameSpan });
      criteria.add(line.name);
    }
  }
  return features;
}

// 静态类型推导。出错时登记诊断并返回 null（毒化，抑制级联报错）。
function typeOfNode(node, schema, features, featureTypes, visiting, diagnostics) {
  switch (node.kind) {
    case 'num': {
      if (!node.unit) return DIMENSIONLESS;
      const t = typeOfUnit(node.unit);
      if (!t) {
        diagnostics.push({ message: `未知单位 ${node.unit}`, span: node.span });
        return null;
      }
      return t;
    }
    case 'neg':
      return typeOfNode(node.expr, schema, features, featureTypes, visiting, diagnostics);
    case 'bin': {
      const lt = typeOfNode(node.left, schema, features, featureTypes, visiting, diagnostics);
      const rt = typeOfNode(node.right, schema, features, featureTypes, visiting, diagnostics);
      if (!lt || !rt) return null;
      try {
        return node.op === '*' ? mulTypes(lt, rt) : addSubTypes(lt, rt, node.op);
      } catch (e) {
        if (e instanceof DimensionError) {
          diagnostics.push({ message: e.message, span: node.opSpan });
          return null;
        }
        throw e;
      }
    }
    case 'var': {
      if (features.has(node.name)) {
        if (visiting.has(node.name)) {
          diagnostics.push({ message: `特征 ${node.name} 循环引用`, span: node.span });
          return null;
        }
        return typeOfFeature(node.name, visiting);
      }
      const v = schema.get(node.name);
      if (!v) {
        diagnostics.push({ message: `未声明的量 ${node.name}`, span: node.span });
        return null;
      }
      if (v.problem) {
        diagnostics.push({ message: `量 ${node.name}：${v.problem}`, span: node.span });
        return null;
      }
      return v.type;
    }
    default:
      throw new Error(`未知节点 ${node.kind}`);
  }

  function typeOfFeature(name, visiting) {
    if (featureTypes.has(name)) return featureTypes.get(name);
    visiting.add(name);
    const type = typeOfNode(features.get(name).expr, schema, features, featureTypes, visiting, diagnostics);
    visiting.delete(name);
    featureTypes.set(name, type);
    return type;
  }
}

// 静态检查：解析 + 量纲/原点/区间单位核对。返回 { program, diagnostics }。
export function checkProgram(source, records) {
  let program;
  try {
    program = parseProgram(source);
  } catch (e) {
    if (e instanceof ParseError) return { program: null, diagnostics: [{ message: e.message, span: { start: e.start, end: e.end } }] };
    throw e;
  }
  const diagnostics = [];
  const schema = buildSchema(records);
  const features = indexFeatures(program, diagnostics);
  const featureTypes = new Map();
  for (const line of program.lines) {
    if (line.kind === 'feature') {
      typeOfNode(line.expr, schema, features, featureTypes, new Set(), diagnostics);
    } else if (line.kind === 'criterion') {
      const exprType = typeOfNode(line.expr, schema, features, featureTypes, new Set(), diagnostics);
      const loType = line.lo.unit ? typeOfUnit(line.lo.unit) : DIMENSIONLESS;
      const hiType = line.hi.unit ? typeOfUnit(line.hi.unit) : DIMENSIONLESS;
      if ((line.lo.unit ?? '') !== (line.hi.unit ?? '')) {
        diagnostics.push({ message: `区间两端单位不一致：${line.lo.unit ?? '（无）'} 与 ${line.hi.unit ?? '（无）'}`, span: line.hi.span });
      } else if (exprType && loType && !dimEq(exprType.dim, loType.dim)) {
        diagnostics.push({
          message: `判定区间单位与表达式量纲不符：表达式为 ${typeLabel(exprType)}，区间为 ${line.lo.unit ?? '无量纲'}（${dimLabel(loType.dim)}）`,
          span: line.limitsSpan,
        });
      } else if (exprType && loType && exprType.origin !== loType.origin) {
        diagnostics.push({
          message: `判定区间与表达式的温度含义不符：表达式为 ${typeLabel(exprType)}，区间为 ${typeLabel(loType)}`,
          span: line.limitsSpan,
        });
      }
      if (dCmp(line.lo.value, line.hi.value) > 0) {
        diagnostics.push({ message: `区间下限 ${line.lo.raw} 大于上限 ${line.hi.raw}`, span: line.limitsSpan });
      }
    }
  }
  return { program, diagnostics };
}

const POISON = { poison: true, q: null, type: null };

// 按一条观测求值。ctx = { constants, certs, schema }；opts.certs 可替换证书表（修订复核用），
// opts.independentShared 把共享因子当作每次读数独立（用于对照“漏掉相关性”的后果）。
export function evaluateObservation(program, ctx, observation, opts = {}) {
  const certs = opts.certs ?? ctx.certs;
  const independentShared = opts.independentShared ?? false;
  const schema = ctx.schema ?? buildSchema({ certificates: Object.values(certs), constants: ctx.constants });
  const features = indexFeatures(program, []);
  const sources = new Map();
  const findings = [];
  const diagnostics = [];
  let productCount = 0;

  const readingQ = {};
  for (const name of READING_VARS) {
    const triple = observation[name];
    if (!triple) continue;
    const [rawCenter, rawHalf, certId] = triple;
    const cert = certs[certId];
    const indepId = `indep:${observation.id}:${name}`;
    sources.set(indepId, { kind: 'independent', label: `读数 ${name} 独立误差 ±${rawHalf}` });
    const terms = [[indepId, dec(rawHalf)]];
    let offset = ZERO;
    if (cert) {
      const lo = dec(cert.range[0]);
      const hi = dec(cert.range[1]);
      offset = dMul(dAdd(lo, hi), HALF);
      const sharedHalf = dMul(dSub(hi, lo), HALF);
      const sharedId = independentShared ? `cert:${certId}@${observation.id}:${name}` : `cert:${certId}`;
      sources.set(sharedId, { kind: 'shared-cert', certId, label: `证书 ${certId} 共享校准偏差 [${cert.range[0]}, ${cert.range[1]}] ${cert.unit}` });
      terms.push([sharedId, sharedHalf]);
    }
    readingQ[name] = makeQ(dAdd(dec(rawCenter), offset), terms);
  }

  const memo = new Map();
  const visiting = new Set();

  function collectCertFindings(certId, node) {
    const cert = certs[certId];
    const base = { observation: observation.id, var: node.name, certId, span: node.span };
    if (!cert) {
      findings.push({ ...base, code: 'cert-missing', message: `读数 ${node.name} 引用的证书 ${certId} 不存在` });
      return;
    }
    const certType = typeOfUnit(cert.unit);
    if (!certType || !dimEq(certType.dim, { L: 1 })) {
      findings.push({ ...base, code: 'cert-unit', message: `证书 ${certId} 的量程单位 ${cert.unit} 与长度读数量纲不合` });
    }
    const [v0, v1] = cert.valid;
    if (!(observation.t >= v0 && observation.t < v1)) {
      findings.push({ ...base, code: 'cert-validity', message: `读数时刻 t=${observation.t} 超出证书 ${certId} 有效期 [${v0}, ${v1})` });
    }
    const surface = dec(observation.surface);
    if (dCmp(surface, dec(cert.temperature[0])) < 0 || dCmp(surface, dec(cert.temperature[1])) > 0) {
      findings.push({ ...base, code: 'cert-temperature', message: `使用温度 ${observation.surface} 超出证书 ${certId} 允许范围 [${cert.temperature[0]}, ${cert.temperature[1]}]` });
    }
  }

  function evalNode(node) {
    switch (node.kind) {
      case 'num': {
        if (!node.unit) return { q: constQ(node.value), type: DIMENSIONLESS };
        const t = typeOfUnit(node.unit);
        if (!t) {
          diagnostics.push({ message: `未知单位 ${node.unit}`, span: node.span });
          return POISON;
        }
        return { q: constQ(node.value), type: t };
      }
      case 'neg': {
        const v = evalNode(node.expr);
        return v.poison ? POISON : { q: negQ(v.q), type: v.type };
      }
      case 'bin': {
        const l = evalNode(node.left);
        const r = evalNode(node.right);
        if (l.poison || r.poison) return POISON;
        try {
          if (node.op === '+') return { q: addQ(l.q, r.q), type: addSubTypes(l.type, r.type, '+') };
          if (node.op === '-') return { q: subQ(l.q, r.q), type: addSubTypes(l.type, r.type, '-') };
          return {
            q: mulQ(l.q, r.q, half => {
              const id = `product#${++productCount}`;
              sources.set(id, { kind: 'product', label: '乘法高阶余项（保守包络）' });
              return id;
            }),
            type: mulTypes(l.type, r.type),
          };
        } catch (e) {
          if (e instanceof DimensionError) {
            diagnostics.push({ message: e.message, span: node.opSpan });
            return POISON;
          }
          throw e;
        }
      }
      case 'var': {
        if (features.has(node.name)) return evalFeature(node.name, node.span);
        if (READING_VARS.includes(node.name)) {
          const q = readingQ[node.name];
          if (!q) {
            diagnostics.push({ message: `观测 ${observation.id} 缺少读数 ${node.name}`, span: node.span });
            return POISON;
          }
          collectCertFindings(observation[node.name][2], node);
          const declared = schema.get(node.name);
          return { q, type: declared?.type ?? typeOfUnit('mm') };
        }
        if (node.name === 'surface') return { q: constQ(dec(observation.surface)), type: typeOfUnit('degC') };
        const c = (ctx.constants ?? {})[node.name];
        if (c) {
          const t = typeOfUnit(c.unit);
          if (!t) {
            diagnostics.push({ message: `常量 ${node.name} 单位未知：${c.unit}`, span: node.span });
            return POISON;
          }
          return { q: constQ(dec(c.value)), type: t };
        }
        diagnostics.push({ message: `未声明的量 ${node.name}`, span: node.span });
        return POISON;
      }
      default:
        throw new Error(`未知节点 ${node.kind}`);
    }
  }

  function evalFeature(name, span) {
    if (memo.has(name)) return memo.get(name);
    if (visiting.has(name)) {
      diagnostics.push({ message: `特征 ${name} 循环引用`, span });
      return POISON;
    }
    visiting.add(name);
    const v = evalNode(features.get(name).expr);
    visiting.delete(name);
    memo.set(name, v);
    return v;
  }

  const criteria = {};
  for (const line of program.lines) {
    if (line.kind !== 'criterion') continue;
    const v = evalNode(line.expr);
    if (v.poison) {
      criteria[line.name] = { decision: 'error' };
      continue;
    }
    const interval = intervalOf(v.q);
    criteria[line.name] = {
      interval,
      center: v.q.center,
      radius: radius(v.q),
      limits: [line.lo.value, line.hi.value],
      unit: line.lo.unit,
      decision: decideInterval(interval, [line.lo.value, line.hi.value]),
      sources: [...v.q.terms.entries()].map(([id, coeff]) => ({ id, coeff, ...(sources.get(id) ?? { kind: 'unknown', label: id }) })),
    };
  }

  const featureValues = {};
  for (const name of features.keys()) {
    const v = evalFeature(name, features.get(name).span);
    featureValues[name] = v.poison ? null : { interval: intervalOf(v.q), center: v.q.center, radius: radius(v.q) };
  }

  return { criteria, features: featureValues, findings, diagnostics, sources };
}
