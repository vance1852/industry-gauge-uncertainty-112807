// 规程源式解析。每个语法节点带 span（原式字符偏移），供诊断定位。
// 语法：
//   程序     := 行*
//   行       := 'feature' 名 '=' 表达式
//             | 'criterion' 名 '=' 表达式 'inside' '[' 数值 单位? ',' 数值 单位? ']'
//   表达式   := 项 (('+'|'-') 项)*
//   项       := 因子 (('*') 因子)*        —— 不支持除法，保持十进制精确
//   因子     := '-' 因子 | '(' 表达式 ')' | 数值 单位? | 名
//   单位     := 'mm' | 'degC' | 'deltaC' | 单位 '/' 单位
// 注释：'#' 至行尾。

import { dec } from './decimal.mjs';

export class ParseError extends Error {
  constructor(message, start, end) {
    super(message);
    this.name = 'ParseError';
    this.start = start;
    this.end = end;
  }
}

const KEYWORDS = new Set(['feature', 'criterion', 'inside']);
const UNIT_ATOMS = new Set(['mm', 'degC', 'deltaC']);

function lex(text) {
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i += 1;
      continue;
    }
    if (ch === '#') {
      while (i < text.length && text[i] !== '\n') i += 1;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      const m = /^\d+(?:\.\d+)?/.exec(text.slice(i));
      tokens.push({ kind: 'num', text: m[0], start: i, end: i + m[0].length });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(i));
      tokens.push({ kind: 'ident', text: m[0], start: i, end: i + m[0].length });
      i += m[0].length;
      continue;
    }
    if ('=+-*()[],/'.includes(ch)) {
      tokens.push({ kind: ch, text: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    throw new ParseError(`无法识别的字符 ${JSON.stringify(ch)}`, i, i + 1);
  }
  tokens.push({ kind: 'eof', text: '', start: text.length, end: text.length });
  return tokens;
}

const spanOf = tok => ({ start: tok.start, end: tok.end });

export function parseProgram(text) {
  const tokens = lex(text);
  let pos = 0;
  const peek = (ahead = 0) => tokens[Math.min(pos + ahead, tokens.length - 1)];
  const next = () => tokens[pos++];
  const expect = (kind, what) => {
    const t = peek();
    if (t.kind !== kind) {
      throw new ParseError(`期望${what}，实际为 ${t.kind === 'eof' ? '结尾' : JSON.stringify(t.text)}`, t.start, t.end);
    }
    return next();
  };

  const lines = [];
  while (peek().kind !== 'eof') {
    const kw = peek();
    if (kw.kind === 'ident' && kw.text === 'feature') lines.push(parseFeature());
    else if (kw.kind === 'ident' && kw.text === 'criterion') lines.push(parseCriterion());
    else throw new ParseError(`期望 feature 或 criterion，实际为 ${JSON.stringify(kw.text)}`, kw.start, kw.end);
  }
  return { kind: 'program', lines, text };

  function parseFeature() {
    const start = next();
    const name = expect('ident', '特征名');
    expect('=', '“=”');
    const expr = parseExpr();
    return { kind: 'feature', name: name.text, nameSpan: spanOf(name), expr, span: { start: start.start, end: expr.span.end } };
  }

  function parseCriterion() {
    const start = next();
    const name = expect('ident', '判定名');
    expect('=', '“=”');
    const expr = parseExpr();
    const insideTok = peek();
    if (!(insideTok.kind === 'ident' && insideTok.text === 'inside')) {
      throw new ParseError('判定需要 inside [下限 单位, 上限 单位]', insideTok.start, insideTok.end);
    }
    next();
    const open = expect('[', '“[”');
    const lo = parseBound();
    expect(',', '“,”');
    const hi = parseBound();
    const close = expect(']', '“]”');
    return {
      kind: 'criterion',
      name: name.text,
      nameSpan: spanOf(name),
      expr,
      lo,
      hi,
      limitsSpan: { start: open.start, end: close.end },
      span: { start: start.start, end: close.end },
    };
  }

  function parseBound() {
    const num = expect('num', '区间端点数值');
    const unit = parseUnitSuffix();
    return { value: dec(num.text), raw: num.text, unit, span: spanOf(num) };
  }

  function parseUnitSuffix() {
    const t = peek();
    if (t.kind === 'ident' && UNIT_ATOMS.has(t.text)) {
      let unit = next().text;
      if (peek().kind === '/' && peek(1).kind === 'ident' && UNIT_ATOMS.has(peek(1).text)) {
        next();
        unit += '/' + next().text;
      }
      return unit;
    }
    return null;
  }

  function parseExpr() {
    let left = parseTerm();
    while (peek().kind === '+' || peek().kind === '-') {
      const op = next();
      const right = parseTerm();
      left = { kind: 'bin', op: op.kind, left, right, opSpan: spanOf(op), span: { start: left.span.start, end: right.span.end } };
    }
    return left;
  }

  function parseTerm() {
    let left = parseFactor();
    for (;;) {
      if (peek().kind === '*') {
        const op = next();
        const right = parseFactor();
        left = { kind: 'bin', op: '*', left, right, opSpan: spanOf(op), span: { start: left.span.start, end: right.span.end } };
        continue;
      }
      if (peek().kind === '/') {
        const t = peek();
        throw new ParseError('规程表达式不支持除法（保持十进制精确）；请改用倒数常量相乘', t.start, t.end);
      }
      return left;
    }
  }

  function parseFactor() {
    const t = peek();
    if (t.kind === '-') {
      next();
      const e = parseFactor();
      return { kind: 'neg', expr: e, span: { start: t.start, end: e.span.end } };
    }
    if (t.kind === '(') {
      next();
      const e = parseExpr();
      expect(')', '“)”');
      return e;
    }
    if (t.kind === 'num') {
      next();
      const unit = parseUnitSuffix();
      return { kind: 'num', raw: t.text, value: dec(t.text), unit, span: spanOf(t) };
    }
    if (t.kind === 'ident') {
      next();
      if (KEYWORDS.has(t.text)) throw new ParseError(`关键字 ${t.text} 不能用作量名`, t.start, t.end);
      return { kind: 'var', name: t.text, span: spanOf(t) };
    }
    throw new ParseError(`期望数值或量名，实际为 ${t.kind === 'eof' ? '结尾' : JSON.stringify(t.text)}`, t.start, t.end);
  }
}
