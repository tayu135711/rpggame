/*
  E2Eスクリプトの構文チェック (2026/12/08 追加)

  scripts/*.mjs は普段のテストチェーンでは実行されないため、構文エラーが
  入っても気づかれず、全体バグチェックで初めて発覚することがあった
  (e2e-oasis-removed-check.mjs の括弧ミス)。全スクリプトを node --check で
  構文解析し、壊れたまま残らないように見張る。
*/
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('\n[E2Eスクリプト構文チェック]');
const scripts = fs.readdirSync(path.join(root, 'scripts')).filter((f) => f.endsWith('.mjs')).sort();
check('E2Eスクリプトが存在する', scripts.length > 0, `${scripts.length}件`);
for (const f of scripts) {
  let ok = true, detail = '';
  try {
    execFileSync(process.execPath, ['--check', path.join(root, 'scripts', f)], { stdio: 'pipe' });
  } catch (e) {
    ok = false;
    detail = String(e.stderr || e.message || e).split('\n').slice(0, 3).join(' ');
  }
  check(`${f} の構文が正しい`, ok, detail);
}

console.log(`\n結果: ${passed} passed / ${failed} failed`);
if (failed) process.exit(1);
