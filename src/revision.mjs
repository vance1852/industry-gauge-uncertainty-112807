// 校准修订的追溯与重新核定。
// 修订把证书有效期收窄到过去 → 当时据该证书签判的处置受影响，需重新核定。
// 重新核定时：保留旧结论签判所据的证书与读数（快照），用下一组测量重新办理，
// 并区分新处置、旧结论与仍缺的证据。

import { buildSchema, evaluateObservation } from './eval.mjs';
import { buildRecords, certTableOf } from './records.mjs';
import { triageRecords } from './disposition.mjs';
import { fingerprint } from './evidence.mjs';
import { toString as dToString } from './decimal.mjs';

export function revisedCertTable(records) {
  const table = certTableOf(records);
  const rev = records.revision;
  if (rev && table[rev.certificate]) {
    table[rev.certificate] = {
      ...table[rev.certificate],
      valid: rev.valid,
      revisedFrom: (records.certificates ?? []).find(c => c.id === rev.certificate)?.valid,
      publishedAt: rev.publishedAt,
    };
  }
  return table;
}

// 旧结论的证据快照：当时签判所据的证书（修订前）与读数，按原证书复算留档。
export function evidenceSnapshot(previousEntry, program, records) {
  const certs = certTableOf(records);
  const obs = (records.observations ?? []).find(o => o.id === previousEntry.reading);
  if (!obs) {
    return { part: previousEntry.part, reading: previousEntry.reading, disposition: previousEntry.disposition, error: '签判所据读数缺失' };
  }
  const ctx = { constants: records.constants ?? {}, certs, schema: buildSchema(records) };
  const ev = evaluateObservation(program, ctx, obs, { certs });
  const criteria = {};
  for (const name of previousEntry.criteria) {
    const c = ev.criteria[name];
    criteria[name] = c && c.decision !== 'error'
      ? { interval: c.interval.map(dToString), decision: c.decision }
      : { decision: 'error' };
  }
  const certIds = [...new Set([obs.left?.[2], obs.right?.[2]].filter(Boolean))];
  const snapshot = {
    part: previousEntry.part,
    reading: obs.id,
    disposition: previousEntry.disposition,
    criteria,
    t: obs.t,
    surface: obs.surface,
    readings: { left: obs.left, right: obs.right },
    certificates: Object.fromEntries(certIds.map(id => [id, certs[id]])),
    admissibleThen: ev.findings.length === 0,
  };
  return { ...snapshot, fingerprint: fingerprint(snapshot) };
}

// 影响分析：哪些旧处置的采信前提被修订推翻。
export function revisionImpact(program, records) {
  const rev = records.revision;
  const previous = records.previous ?? [];
  if (!rev) return { revision: null, affected: [], stands: previous.map(p => ({ ...p, note: '无修订' })) };
  const original = certTableOf(records);
  const revised = revisedCertTable(records);
  const schema = buildSchema(records);
  const ctxO = { constants: records.constants ?? {}, certs: original, schema };
  const ctxR = { constants: records.constants ?? {}, certs: revised, schema };
  const affected = [];
  const stands = [];
  for (const prev of previous) {
    const obs = (records.observations ?? []).find(o => o.id === prev.reading);
    if (!obs) {
      stands.push({ ...prev, note: '签判所据读数缺失，无法复核' });
      continue;
    }
    const before = evaluateObservation(program, ctxO, obs, { certs: original }).findings;
    const after = evaluateObservation(program, ctxR, obs, { certs: revised }).findings;
    if (before.length === 0 && after.length > 0) {
      // 同一理由会在多个原式位置出现，按内容归并并保留全部位置。
      const seen = new Map();
      for (const f of after) {
        if (seen.has(f.message)) seen.get(f.message).spans.push(f.span);
        else seen.set(f.message, { ...f, spans: [f.span] });
      }
      affected.push({ part: prev.part, reading: obs.id, previous: prev, reasons: [...seen.values()] });
    } else {
      stands.push({ ...prev, note: before.length > 0 ? '签判所据读数当时即不可采信' : '不受修订影响' });
    }
  }
  return { revision: rev, affected, stands };
}

// 重新核定：受影响的处置用修订后的证书表，把观测与下一组测量放在一起重新办理。
export function readjudicate(program, records) {
  const impact = revisionImpact(program, records);
  if (!impact.revision) return { impact, packages: [] };
  const revised = revisedCertTable(records);
  const all = buildRecords(program, records, { certs: revised });
  const packages = [];
  for (const aff of impact.affected) {
    const scope = aff.previous.criteria;
    const partRecords = all.filter(r => r.part === aff.part);
    const admissible = partRecords.filter(r => r.admissible);
    const tri = triageRecords(partRecords, scope).find(t => t.part === aff.part);
    const missing = scope.filter(name => !admissible.some(r => r.criteria[name] && r.criteria[name].decision !== 'error'));
    const old = evidenceSnapshot(aff.previous, program, records);
    const nextCriteria = Object.fromEntries(
      Object.entries(tri?.criteria ?? {}).map(([name, c]) => [name, {
        status: c.status,
        entries: c.entries.map(e => ({ record: e.record, decision: e.decision, interval: e.interval.map(dToString) })),
      }]),
    );
    const next = {
      status: tri?.status ?? 'pending',
      criteria: nextCriteria,
      evidence: admissible.map(r => r.id),
      explanatory: partRecords.filter(r => !r.admissible).map(r => r.id),
    };
    const pkg = { part: aff.part, reasons: aff.reasons, old, next, missing };
    packages.push({ ...pkg, fingerprint: fingerprint({ part: pkg.part, old: old.fingerprint, next, missing }) });
  }
  return { impact, packages };
}
