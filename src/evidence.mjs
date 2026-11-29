// 证据：签判快照的内容寻址指纹。检验员签证据即登记指纹；
// 指纹相同的两次办理内容完全一致，指纹不同则可逐项比对。

import { createHash } from 'node:crypto';

export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + stableStringify(value[k])).join(',') + '}';
}

export function fingerprint(value) {
  return createHash('sha256').update(stableStringify(value)).digest('hex');
}
