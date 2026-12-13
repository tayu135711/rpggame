// 2026/12/13 追加: テスト一式の並列実行。
// 対象は package.json の scripts.test のチェーンそのまま(内容・合格条件は不変)。
// 各テストを独立プロセスで同時に回し、失敗したテストの出力だけ最後に出す。
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import os from 'node:os';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const files = [...pkg.scripts.test.matchAll(/node (test\/[\w.-]+)/g)].map(m => m[1]);
const jobs = Math.max(1, Number(process.env.TEST_JOBS) || os.cpus().length);
console.log(`テスト ${files.length}件を並列${jobs}で実行します`);

const results = new Array(files.length);
let next = 0;
const started = Date.now();

async function worker() {
  while (next < files.length) {
    const i = next++;
    const file = files[i];
    const t0 = Date.now();
    const { code, out } = await new Promise(resolve => {
      const child = spawn(process.execPath, [file], { cwd: new URL('..', import.meta.url).pathname });
      let out = '';
      child.stdout.on('data', d => { out += d; });
      child.stderr.on('data', d => { out += d; });
      child.on('close', code => resolve({ code, out }));
      child.on('error', err => resolve({ code: 1, out: String(err) }));
    });
    results[i] = { file, code, out, ms: Date.now() - t0 };
    console.log(`${code === 0 ? 'PASS' : 'FAIL'} ${file} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  }
}

await Promise.all(Array.from({ length: Math.min(jobs, files.length) }, worker));

const failed = results.filter(r => r.code !== 0);
for (const r of failed) {
  console.log(`\n===== FAIL ${r.file} =====\n${r.out}`);
}
const slowest = [...results].sort((a, b) => b.ms - a.ms).slice(0, 10);
console.log('\n遅いテスト上位10件:');
for (const r of slowest) console.log(`  ${(r.ms / 1000).toFixed(1)}s ${r.file}`);
console.log(`\n結果: ${files.length - failed.length}/${files.length} 合格、所要 ${((Date.now() - started) / 1000).toFixed(1)}s`);
process.exit(failed.length ? 1 : 0);
