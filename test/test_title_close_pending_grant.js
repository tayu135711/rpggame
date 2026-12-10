/*
  ゲーム開始直後のプレゼントpending付与が消える不具合の再発防止テスト
  (2026/12/10 再点検で確定)

  closeTitleScreen は titleScreenOpen=false にしてから processPendingGrants を
  呼ぶが、タイトル表示(display:none)を消すのはその後。onlineGameStarted が
  表示だけで「ゲーム開始前」と判定すると、付与がセーブJSON直接書き込みになり、
  loadGame 済みのメモリ値(coins等)が次のセーブで上書きして付与分が消える。
  判定は titleScreenOpen フラグを優先すること。
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const strip = (code, name = 'x.ts') => transformSync(path.join(root, name), code).code;
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  return src.slice(s, src.indexOf('\n}\n', s) + 3);
}

const hub = read('js/online-hub.ts');
const main = read('js/main.ts');

// closeTitleScreen: フラグを落としてから pending 付与を呼ぶ順序を固定する
{
  const body = sliceFn(main, 'closeTitleScreen');
  const flagAt = body.indexOf('titleScreenOpen = false');
  const grantAt = body.indexOf('processPendingGrants');
  check('closeTitleScreen はフラグを落としてから付与する', flagAt >= 0 && grantAt > flagAt);
}

function makeApi(titleScreenOpen, display) {
  const code = strip([
    sliceFn(hub, 'onlineGameStarted'),
    'globalThis.__api = { onlineGameStarted };',
  ].join('\n'), 'js/online-hub.ts');
  const sandbox = {
    console,
    document: { getElementById: () => ({ style: { display } }) },
  };
  if (titleScreenOpen !== undefined) sandbox.titleScreenOpen = titleScreenOpen;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.__api.onlineGameStarted;
}

console.log('\n[onlineGameStarted の判定]');
check('タイトルを閉じた直後(フラグfalse・表示未消去)はゲーム開始後',
  makeApi(false, '')() === true);
check('タイトル表示中(フラグtrue)はゲーム開始前',
  makeApi(true, '')() === false);
check('タイトルへ戻った直後(フラグtrue・表示noneでも)はゲーム開始前',
  makeApi(true, 'none')() === false);
check('フラグが無い環境では表示で判定する(表示none=開始後)',
  makeApi(undefined, 'none')() === true);
check('フラグが無い環境では表示で判定する(表示あり=開始前)',
  makeApi(undefined, '')() === false);

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
