import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(`使い方: node scripts/run-tests.mjs [オプション]
  --filter=<語句>      指定した文字列を含むテストのみ実行
  --continue           失敗しても最後まで実行し、最後にサマリ表示
  --skip-missing-deps  未導入モジュール(rolldown/jsdom等)のエラーをSKIP扱い
  --help, -h           このヘルプを表示`);
  process.exit(0);
}
const filterArg = args.find((a) => a.startsWith('--filter='))?.slice('--filter='.length) ?? '';
const continueOnFail = args.includes('--continue');
const skipMissingDeps = args.includes('--skip-missing-deps');

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const rawTests = String(pkg.scripts?.test || '')
  .split(/\s*&&\s*/)
  .map((s) => s.replace(/^node\s+/, '').trim())
  .filter(Boolean);

const tests = filterArg ? rawTests.filter((t) => t.includes(filterArg)) : rawTests;

if (tests.length === 0) {
  console.error(`対象のテストが見つかりません (filter="${filterArg}")`);
  process.exit(1);
}

console.log(`[run-tests] 対象: ${tests.length} / ${rawTests.length} 件`);

const passed = [];
const skipped = [];
const failed = [];

for (let i = 0; i < tests.length; i++) {
  const testFile = tests[i];
  const startedAt = Date.now();
  try {
    execFileSync(process.execPath, [path.join(root, testFile)], {
      cwd: root,
      stdio: 'pipe',
      encoding: 'utf8',
    });
    const ms = Date.now() - startedAt;
    passed.push({ testFile, ms });
    console.log(`[PASS] (${i + 1}/${tests.length}) ${testFile} (${ms}ms)`);
  } catch (err) {
    const ms = Date.now() - startedAt;
    const stderr = String(err.stderr || err.stdout || err.message || '');
    const missingMatch = stderr.match(/Cannot find module '([^']+)'/);
    if (skipMissingDeps && missingMatch) {
      skipped.push({ testFile, ms, module: missingMatch[1] });
      console.log(`[SKIP] (${i + 1}/${tests.length}) ${testFile} (未導入モジュール: ${missingMatch[1]})`);
      continue;
    }
    failed.push({ testFile, ms, stderr: stderr.trim().split('\n').slice(-6).join('\n') });
    console.error(`[FAIL] (${i + 1}/${tests.length}) ${testFile} (${ms}ms)`);
    if (!continueOnFail) {
      console.error(stderr.trim());
      break;
    }
  }
}

console.log('\n=== 実行サマリ ===');
console.log(`PASS: ${passed.length}, SKIP: ${skipped.length}, FAIL: ${failed.length}`);

if (passed.length > 0) {
  const slowest = [...passed].sort((a, b) => b.ms - a.ms).slice(0, 5);
  console.log('所要時間トップ5:');
  for (const s of slowest) {
    console.log(`  - ${s.testFile}: ${s.ms}ms`);
  }
}

if (failed.length > 0) {
  console.log('\n失敗したテスト:');
  for (const f of failed) {
    console.log(`  - ${f.testFile} (${f.ms}ms)\n    ${f.stderr.replace(/\n/g, '\n    ')}`);
  }
  process.exit(1);
}
