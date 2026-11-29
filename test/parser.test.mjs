import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProgram, ParseError } from '../src/parser.mjs';
import { toString } from '../src/decimal.mjs';
import { readInput } from '../input.mjs';

const { source } = await readInput();
const text = source.toString('utf8');

test('解析示例规程：特征、判定、区间与单位', () => {
  const program = parseProgram(text);
  assert.equal(program.lines.length, 4);
  const [gap, heat, opening, face] = program.lines;
  assert.equal(gap.kind, 'feature');
  assert.equal(gap.expr.kind, 'bin');
  assert.equal(gap.expr.op, '-');
  assert.equal(heat.expr.op, '*');
  assert.equal(opening.kind, 'criterion');
  assert.equal(toString(opening.lo.value), '9.9');
  assert.equal(opening.lo.unit, 'mm');
  assert.equal(toString(opening.hi.value), '10.1');
  assert.equal(face.expr.kind, 'var');
});

test('语法节点带原式位置', () => {
  const program = parseProgram(text);
  const gap = program.lines[0];
  assert.equal(text.slice(gap.expr.left.span.start, gap.expr.left.span.end), 'right');
  assert.equal(text.slice(gap.expr.right.span.start, gap.expr.right.span.end), 'left');
  const opening = program.lines[2];
  assert.equal(text.slice(opening.limitsSpan.start, opening.limitsSpan.end), '[9.90 mm, 10.10 mm]');
});

test('语法错误带位置', () => {
  assert.throws(() => parseProgram('feature = 1'), e => e instanceof ParseError && e.start === 8);
  assert.throws(() => parseProgram('feature f = a / b'), /不支持除法/);
  assert.throws(() => parseProgram('criterion c = x'), /inside/);
});
