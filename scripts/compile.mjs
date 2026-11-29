// 编译核验：对项目内全部模块做语法编译检查（node --check）。
// 项目依仓库约定仅使用标准库、不经转译，本步骤即“编译”环节。

import { readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = new URL('..', import.meta.url).pathname;
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'coverage']);

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(path)));
    else if (entry.name.endsWith('.mjs')) out.push(path);
  }
  return out;
}

const files = (await walk(root)).sort();
let failed = 0;
for (const file of files) {
  try {
    await run(process.execPath, ['--check', file]);
    console.log(`✓ ${relative(root, file)}`);
  } catch (e) {
    failed += 1;
    console.error(`✗ ${relative(root, file)}\n${e.stderr ?? e.message}`);
  }
}
if (failed > 0) {
  console.error(`编译核验失败：${failed} 个文件`);
  process.exit(1);
}
console.log(`编译核验通过：${files.length} 个模块`);
