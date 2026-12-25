/*
  周BH (2026/12/25): 船・航行・海図・港の状態遷移と終了後復帰。
  航行用の確認ダイアログ (上陸/帰港/お宝/海亀/未解放/直接移動) は
  中央パネルだけで全画面を覆わないため、表示中でも航行HUDの
  「港にもどる」「海図」ボタンが押せる。遷移側 (endSailingMode /
  openSeaChart / startSeaBattle) が開いている航行ダイアログを
  全部閉じないと、島に戻った後・海図の上にダイアログが残り、
  お宝引き上げを島から実行できてしまう。
  不変条件: sailing.ts が開く sail-* ダイアログIDは、3つの遷移
  経路すべてで閉じられること。
  実行方法: node test/test_audit_bh_sail_dialog_cleanup_1225.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const sailing = fs.readFileSync(path.join(root, 'js/sailing.ts'), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// sailing.ts が openConfirmDialog で開く sail-* ID を全部集める
const openedIds = [...new Set([...sailing.matchAll(/id:\s*'(sail-[a-z-]+)'/g)].map(m => m[1]))].sort();
check('航行ダイアログIDが集まる', openedIds.length >= 6, openedIds.join(','));

// 関数本体を取り出す (素朴な波括弧対応)
function functionBody(name) {
  const start = sailing.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const brace = sailing.indexOf('{', sailing.indexOf(')', start));
  let depth = 0;
  for (let i = brace; i < sailing.length; i++) {
    if (sailing[i] === '{') depth++;
    else if (sailing[i] === '}') { depth--; if (depth === 0) return sailing.slice(start, i + 1); }
  }
  throw new Error('body not found: ' + name);
}

// 遷移経路が閉じるID集合。共通ヘルパー経由ならヘルパー本体も見る。
function closedIdsIn(fnName) {
  let body = functionBody(fnName);
  const helperCall = body.match(/sailClose\w*Dialogs?\s*\(/);
  if (helperCall) {
    const helperName = helperCall[0].replace(/\s*\($/, '');
    body += '\n' + functionBody(helperName);
    // ヘルパーが定数配列を回す形なら配列定義も足す
    const arrName = body.match(/SAIL_\w*DIALOG\w*/);
    if (arrName) {
      const at = sailing.indexOf(arrName[0]);
      body += '\n' + sailing.slice(at, sailing.indexOf('];', at) + 2);
    }
  }
  return new Set([...body.matchAll(/'(sail-[a-z-]+)'/g)].map(m => m[1]));
}

for (const fn of ['endSailingMode', 'openSeaChart', 'startSeaBattle']) {
  const closed = closedIdsIn(fn);
  const missing = openedIds.filter(id => !closed.has(id));
  check(`${fn} が航行ダイアログを全部閉じる`, missing.length === 0,
    '閉じ漏れ: ' + missing.join(','));
}

// 海上釣りのアタリは「他に何も開いていない」ときだけ出す仕様。
// 海図を開いたまま待ちが終わると、海図の上にリングが重なっていた。
check('アタリ判定が海図表示中は保留する',
  /sailChartOpen/.test(functionBody('sailTriggerSeaFishingBite')));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
