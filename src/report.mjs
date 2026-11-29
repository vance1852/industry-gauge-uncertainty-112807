// 原式位置的人类可读呈现：行、列与划线。

export function lineStarts(source) {
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

export function positionOf(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, col: offset - starts[lo] + 1 };
}

export function formatDiagnostic(source, d, file = 'program.txt') {
  const starts = lineStarts(source);
  const from = positionOf(starts, d.span.start);
  const lines = source.split('\n');
  const lineText = lines[from.line - 1] ?? '';
  const sameLineEnd = d.span.end <= starts[from.line - 1] + lineText.length;
  const width = Math.max(1, (sameLineEnd ? d.span.end : starts[from.line - 1] + lineText.length) - d.span.start);
  return `${file}:${from.line}:${from.col} ${d.message}\n  ${lineText}\n  ${' '.repeat(from.col - 1)}${'~'.repeat(width)}`;
}
