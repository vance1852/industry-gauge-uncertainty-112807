#!/usr/bin/env node
// 检验员工位入口：处理读数、核对冲突、查看追溯重核，输出可签的证据包。
// 用法：node cli.mjs [资料目录] [--json]

import { readInput } from './input.mjs';
import { analyze } from './src/engine.mjs';
import { formatDiagnostic } from './src/report.mjs';
import { DECISION_LABELS, STATUS_LABELS, CRITERION_STATUS_LABELS } from './src/disposition.mjs';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const folder = args.find(a => a !== '--json');

const { source, records } = await readInput(folder);
const text = source.toString('utf8');
const report = analyze(text, records);

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

const out = [];
const dec = d => DECISION_LABELS[d] ?? d;
const stat = s => STATUS_LABELS[s] ?? s;
const cstat = s => CRITERION_STATUS_LABELS[s] ?? s;

out.push('== 规程编译 ==');
if (report.fatal) {
  out.push('源式无法解析：');
  for (const d of report.diagnostics) out.push(formatDiagnostic(text, d));
  console.log(out.join('\n'));
  process.exit(1);
}
if (report.diagnostics.length > 0) {
  out.push(`发现 ${report.diagnostics.length} 处问题（相关判定无法作出）：`);
  for (const d of report.diagnostics) out.push(formatDiagnostic(text, d));
} else {
  const info = report.programInfo;
  out.push(`通过：${info.lines} 行，特征 [${info.features.join('、')}]，判定 [${info.criteria.join('、')}]`);
}

out.push('', '== 读数判定（放行依据为完整区间；显示值仅按工位精度取整） ==');
for (const r of report.records) {
  const head = `读数 ${r.id} ｜件 ${r.part} ｜t=${r.t} ｜表面 ${r.surface} ｜${r.group === 'alternatives' ? '下一组测量' : '在册观测'}`;
  out.push(head);
  if (!r.admissible) {
    out.push('  仅作说明（不可作为放行依据）：');
    for (const f of r.findings) out.push('    ' + formatDiagnostic(text, f).replace(/\n/g, '\n    '));
    for (const d of r.diagnostics) out.push('    ' + formatDiagnostic(text, d).replace(/\n/g, '\n    '));
  }
  for (const [name, c] of Object.entries(r.criteria)) {
    if (c.decision === 'error') {
      out.push(`  ${name}：无法判定（规程存在问题）`);
      continue;
    }
    out.push(`  ${name}：区间 [${c.interval.join(', ')}] 对限值 [${c.limits.join(', ')}] ${c.unit ?? ''} → ${dec(c.decision)}`);
    const d = report.display[`${r.id}:${name}`];
    if (d) {
      out.push(`    显示（${d.digits} 位）：中心 ${d.shown.center}，区间 [${d.shown.lo}, ${d.shown.hi}]`);
      if (d.hazard.hazard) {
        out.push(`    ⚠ 误放风险：显示值 ${d.hazard.displayedCenter} 看似合格，完整区间实为${dec(d.hazard.exactDecision)}，不得以显示值放行`);
      }
    }
    if (c.naive && c.naive.decision !== c.decision) {
      out.push(`    相关性：保留共享因子相关性为 ${dec(c.decision)}；若漏掉相关性，区间放宽为 [${c.naive.interval.join(', ')}]，结论滞留为 ${dec(c.naive.decision)}`);
    }
  }
}

out.push('', '== 记录冲突（两份都有效却相互矛盾，前提可追查） ==');
if (report.conflicts.length === 0) {
  out.push('无');
} else {
  for (const c of report.conflicts) {
    out.push(`件 ${c.part} ｜判定 ${c.criterion}：`);
    for (const s of c.sides) {
      const p = s.premises;
      const certs = Object.entries(p.certificates)
        .map(([id, cert]) => `${id} 量程[${cert.range.join(',')}]${cert.unit} 有效期[${cert.valid.join(',')}) 温度[${cert.temperature.join(',')}]`)
        .join('；');
      out.push(`  读数 ${s.record}（t=${p.t}，表面 ${p.surface}）→ ${dec(s.decision)}，区间 [${s.interval.join(', ')}]`);
      out.push(`    前提：left=${JSON.stringify(p.readings.left)} right=${JSON.stringify(p.readings.right)}；证书 ${certs}`);
    }
  }
}

out.push('', '== 批次分流 ==');
for (const t of report.triage) {
  const detail = Object.entries(t.criteria)
    .map(([n, c]) => `${n}:${cstat(c.status)}`)
    .join('，');
  out.push(`件 ${t.part} → ${stat(t.status)}（${detail}；依据 ${t.evidence.join('、') || '无'}${t.explanatory.length ? `；仅作说明 ${t.explanatory.join('、')}` : ''}）`);
}

if (report.revision) {
  const { impact, packages } = report.revision;
  const rev = impact.revision;
  out.push('', '== 修订追溯与重新核定 ==');
  out.push(`修订：证书 ${rev.certificate} 有效期收窄为 [${rev.valid.join(', ')})，发布于 t=${rev.publishedAt}`);
  for (const s of impact.stands) {
    out.push(`维持：件 ${s.part}（读数 ${s.reading}，${stat(s.disposition)}）—— ${s.note}`);
  }
  for (const p of packages) {
    out.push(`重核：件 ${p.part}`);
    out.push(`  旧结论：${stat(p.old.disposition)}（据读数 ${p.old.reading}、证书 ${Object.keys(p.old.certificates ?? {}).join('、')}，快照指纹 ${p.old.fingerprint?.slice(0, 12)}…）`);
    for (const r of p.reasons) {
      out.push('  追溯理由：' + formatDiagnostic(text, { message: r.message, span: r.spans[0] }).replace(/\n/g, '\n  '));
      if (r.spans.length > 1) out.push(`  （同一理由还出现在其余 ${r.spans.length - 1} 处原式位置）`);
    }
    out.push(`  新处置：${stat(p.next.status)}（据 ${p.next.evidence.join('、') || '无'}${p.next.explanatory.length ? `；仅作说明 ${p.next.explanatory.join('、')}` : ''}）`);
    out.push(`  仍缺的证据：${p.missing.length ? p.missing.join('、') : '无'}`);
    out.push(`  证据指纹：${p.fingerprint}`);
  }
}

console.log(out.join('\n'));
