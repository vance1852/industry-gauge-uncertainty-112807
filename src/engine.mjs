// 汇报层：把内部精确十进制结果整理为可展示、可 JSON 化的分析结果。

import { checkProgram } from './eval.mjs';
import { buildRecords, certTableOf, findConflicts } from './records.mjs';
import { displayHazard, displayInterval, triageRecords } from './disposition.mjs';
import { readjudicate } from './revision.mjs';
import { toString as dToString } from './decimal.mjs';

const iv = interval => interval.map(dToString);

function presentCriterion(c) {
  if (c.decision === 'error') return { decision: 'error' };
  return {
    interval: iv(c.interval),
    center: dToString(c.center),
    radius: dToString(c.radius),
    limits: iv(c.limits),
    unit: c.unit,
    decision: c.decision,
    sources: c.sources.map(s => ({ id: s.id, kind: s.kind, label: s.label, coeff: dToString(s.coeff) })),
    naive: c.naive ? { interval: iv(c.naive.interval), decision: c.naive.decision } : null,
  };
}

function presentTriage(t) {
  const criteria = {};
  for (const [name, c] of Object.entries(t.criteria)) {
    criteria[name] = {
      status: c.status,
      entries: c.entries.map(e => ({ record: e.record, decision: e.decision, interval: iv(e.interval) })),
    };
  }
  return { ...t, criteria };
}

export function analyze(source, records) {
  const { program, diagnostics } = checkProgram(source, records);
  if (!program) return { fatal: true, diagnostics };

  const criteriaNames = program.lines.filter(l => l.kind === 'criterion').map(l => l.name);
  const featureNames = program.lines.filter(l => l.kind === 'feature').map(l => l.name);
  const certs = certTableOf(records);
  const recs = buildRecords(program, records);
  const conflicts = findConflicts(recs, certs);
  const triage = triageRecords(recs, criteriaNames);
  const revision = records.revision ? readjudicate(program, records) : null;

  const display = {};
  for (const r of recs) {
    for (const [name, c] of Object.entries(r.criteria)) {
      const digits = records.display?.[`${name}Digits`];
      if (digits == null || !c.interval) continue;
      display[`${r.id}:${name}`] = {
        digits,
        shown: displayInterval(c.interval, digits),
        hazard: displayHazard(c.interval, c.limits, digits),
      };
    }
  }

  return {
    fatal: false,
    diagnostics,
    programInfo: { features: featureNames, criteria: criteriaNames, lines: program.lines.length },
    records: recs.map(r => ({
      id: r.id,
      part: r.part,
      t: r.t,
      surface: r.surface,
      group: r.group,
      admissible: r.admissible,
      findings: r.findings,
      diagnostics: r.diagnostics,
      criteria: Object.fromEntries(Object.entries(r.criteria).map(([n, c]) => [n, presentCriterion(c)])),
    })),
    conflicts: conflicts.map(c => ({
      ...c,
      sides: c.sides.map(s => ({
        ...s,
        interval: iv(s.interval),
        sources: s.sources.map(x => ({ id: x.id, kind: x.kind, label: x.label, coeff: dToString(x.coeff) })),
      })),
    })),
    triage: triage.map(presentTriage),
    revision,
    display,
  };
}
