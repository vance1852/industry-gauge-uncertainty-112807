// 判定与分流。
// 放行依据是证据允许的整个区间（端点包含）；显示值只在显示环节按工位精度取整。
// 用取整后的显示值放行可能把跨过限值的件误放 —— displayHazard 专查这一风险。

import { dec, add as dAdd, mul as dMul, cmp, round, toFixed } from './decimal.mjs';

const HALF = dec('0.5');

export function decideInterval([lo, hi], [L, U]) {
  if (cmp(hi, L) < 0 || cmp(lo, U) > 0) return 'fail';
  if (cmp(lo, L) >= 0 && cmp(hi, U) <= 0) return 'pass';
  return 'pending';
}

export const DECISION_LABELS = { pass: '合格', fail: '超差', pending: '待测', error: '无法判定' };
export const STATUS_LABELS = { accepted: '合格', returned: '退回', pending: '待测', conflict: '冲突待裁' };
export const CRITERION_STATUS_LABELS = { pass: '合格', fail: '超差', pending: '待测', conflict: '冲突', missing: '缺证据' };

// 批次分流：合格 / 退回 / 待测 / 冲突待裁。
// 同一准则下，有效记录既有合格又有超差 → 冲突，交检验员按前提追查，不自动并票。
export function triageRecords(recordList, criteriaNames) {
  const byPart = new Map();
  for (const r of recordList) {
    if (!byPart.has(r.part)) byPart.set(r.part, []);
    byPart.get(r.part).push(r);
  }
  const out = [];
  for (const [part, recs] of byPart) {
    const admissible = recs.filter(r => r.admissible);
    const explanatory = recs.filter(r => !r.admissible);
    const perCriterion = {};
    for (const name of criteriaNames) {
      const entries = admissible
        .filter(r => r.criteria[name] && r.criteria[name].decision !== 'error')
        .map(r => ({ record: r.id, decision: r.criteria[name].decision, interval: r.criteria[name].interval }));
      const decisions = new Set(entries.map(e => e.decision));
      let status;
      if (decisions.has('pass') && decisions.has('fail')) status = 'conflict';
      else if (decisions.has('fail')) status = 'fail';
      else if (decisions.has('pending')) status = 'pending';
      else if (decisions.has('pass')) status = 'pass';
      else status = 'missing';
      perCriterion[name] = { status, entries };
    }
    const states = Object.values(perCriterion).map(c => c.status);
    let status;
    if (admissible.length === 0) status = 'pending';
    else if (states.includes('conflict')) status = 'conflict';
    else if (states.includes('fail')) status = 'returned';
    else if (states.includes('pending') || states.includes('missing')) status = 'pending';
    else status = 'accepted';
    out.push({
      part,
      status,
      criteria: perCriterion,
      evidence: admissible.map(r => r.id),
      explanatory: explanatory.map(r => r.id),
    });
  }
  return out;
}

export function midpoint([lo, hi]) {
  return dMul(dAdd(lo, hi), HALF);
}

// 显示取整：区间端点向外取整（不缩小证据范围），中心值绝对值四舍五入；均按位数补齐。
export function displayInterval(interval, digits) {
  const [lo, hi] = interval;
  return {
    lo: toFixed(round(lo, digits, 'floor'), digits),
    hi: toFixed(round(hi, digits, 'ceil'), digits),
    center: toFixed(midpoint(interval), digits),
  };
}

// 误放风险：工位只按显示精度看到中心值。若显示值判定合格而完整区间并非合格，
// 则按显示值放行会把越限或待测的件误放。
export function displayHazard(interval, limits, digits) {
  const shown = round(midpoint(interval), digits, 'half');
  const displayedDecision = decideInterval([shown, shown], limits);
  const exactDecision = decideInterval(interval, limits);
  return {
    displayedCenter: toFixed(shown, digits),
    displayedDecision,
    exactDecision,
    hazard: displayedDecision === 'pass' && exactDecision !== 'pass',
  };
}
