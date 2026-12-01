const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'src/main.ts'), 'utf8');
const runtime = fs.readFileSync(path.join(root, 'js/runtime-lifecycle.ts'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
const checks = [
  ['ランタイム基盤が起動順に登録される', main.includes("'js/runtime-lifecycle.ts'")],
  ['画面単位のタイマーをキャンセルできる', runtime.includes('beginGameRuntimeScope') && runtime.includes('clearTimeout') && runtime.includes('clearInterval')],
  ['WebGLオブジェクトのgeometryとmaterialを破棄できる', runtime.includes('geometry?.dispose') && runtime.includes('material.dispose')],
  ['実行時エラーとアセット失敗を記録できる', runtime.includes('unhandledrejection') && runtime.includes('assetFailures')],
  ['Service Workerのキャッシュ版が更新される', (() => { const m = sw.match(/CACHE_VERSION = 'v(\d+)'/); return !!m && Number(m[1]) >= 108; })() && sw.includes("runtime-lifecycle.js")],
  ['横画面案内と横長レイアウトがある', html.includes('orientation-hint') && css.includes('(orientation: landscape)')],
];
let failed = 0;
for (const [label, ok] of checks) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}
console.log(`ランタイム・横画面テスト: ${checks.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
