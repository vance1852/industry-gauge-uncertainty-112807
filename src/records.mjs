// 测量记录：把观测与备选（下一组测量）按同一规程求值，复测记录与旧记录放在一起看。
// 超出当时使用温度或证书有效期的读数降级为“仅作说明”，不参与判定与冲突。

import { buildSchema, evaluateObservation } from './eval.mjs';

export function certTableOf(records) {
  return Object.fromEntries((records.certificates ?? []).map(c => [c.id, c]));
}

export function buildRecords(program, records, opts = {}) {
  const certs = opts.certs ?? certTableOf(records);
  const ctx = { constants: records.constants ?? {}, certs, schema: buildSchema(records) };
  const out = [];
  const groups = [
    ['observations', records.observations ?? []],
    ['alternatives', records.alternatives ?? []],
  ];
  for (const [group, list] of groups) {
    for (const obs of list) {
      const normal = evaluateObservation(program, ctx, obs, { certs });
      const naive = evaluateObservation(program, ctx, obs, { certs, independentShared: true });
      const criteria = {};
      for (const [name, c] of Object.entries(normal.criteria)) {
        if (c.decision === 'error') {
          criteria[name] = { decision: 'error' };
          continue;
        }
        const n = naive.criteria[name];
        criteria[name] = {
          interval: c.interval,
          center: c.center,
          radius: c.radius,
          limits: c.limits,
          unit: c.unit,
          decision: c.decision,
          sources: c.sources,
          // 对照：若漏掉共享因子的相关性，区间会被放宽，结论可能从明确合格滞留为待测。
          naive: n && n.decision !== 'error' ? { interval: n.interval, decision: n.decision } : null,
        };
      }
      out.push({
        id: obs.id,
        part: obs.part,
        t: obs.t,
        surface: obs.surface,
        group,
        observation: obs,
        admissible: normal.findings.length === 0 && normal.diagnostics.length === 0,
        findings: normal.findings,
        diagnostics: normal.diagnostics,
        criteria,
      });
    }
  }
  return out;
}

// 可追查前提：该记录采信所依据的读数、证书及其范围。
export function recordPremises(record, certs) {
  const obs = record.observation;
  const used = {};
  for (const name of ['left', 'right']) {
    const triple = obs[name];
    if (triple && certs[triple[2]]) used[triple[2]] = certs[triple[2]];
  }
  return {
    observation: record.id,
    t: record.t,
    surface: record.surface,
    readings: { left: obs.left, right: obs.right },
    certificates: used,
  };
}

// 两份都有效却相互矛盾 → 冲突，双方前提一并给出，供检验员追查。
export function findConflicts(recordList, certs) {
  const byKey = new Map();
  for (const r of recordList) {
    if (!r.admissible) continue;
    for (const [name, c] of Object.entries(r.criteria)) {
      if (c.decision !== 'pass' && c.decision !== 'fail') continue;
      const key = `${r.part} ${name}`;
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push({ record: r, criterion: name, decision: c.decision, interval: c.interval });
    }
  }
  const conflicts = [];
  for (const [key, sides] of byKey) {
    const decisions = new Set(sides.map(s => s.decision));
    if (!(decisions.has('pass') && decisions.has('fail'))) continue;
    const [part, criterion] = key.split(' ');
    conflicts.push({
      part,
      criterion,
      sides: sides.map(s => ({
        record: s.record.id,
        decision: s.decision,
        interval: s.interval,
        premises: recordPremises(s.record, certs),
        sources: s.record.criteria[criterion].sources,
      })),
    });
  }
  return conflicts;
}
