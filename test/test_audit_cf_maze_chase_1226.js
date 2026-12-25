/*
  周CF: 迷宮探索・敵ラベル・ミニマップ・カメラ・追跡の状態遷移(2巡目)
  - 逃走成功後の再追跡猶予(fleeGraceUntil)は、戦闘終了直後の
    エンカウント猶予(encounterGraceUntil)と同じ長さで付く決まりなのに、
    会話・確認・メニュー・縦持ちでフィールドが止まっていた分の
    繰り延べ対象から漏れていた。逃げた直後にメニューを開いて回復すると、
    閉じた瞬間には再追跡猶予だけが消えていた(エンカウント猶予は残る)。
    突進の保険・壁ミミックの溜めと同じ繰り延べにそろえる。
  - 回帰: 敵Lv/「！」は壁越し・未発見ミミックに出ない、ミニマップの
    宝箱/出口は開封・隠しで出ない、罠は最大HP5%・床HP1・ステージ1なし、
    拡大ミニマップは場面切替で閉じる、blur/非表示で入力が残らない。
  実行方法: node test/test_audit_cf_maze_chase_1226.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const main = read('js/main.ts');
const render = read('js/maze-render.ts');
const generate = read('js/maze-generate.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
function slice(src, start, end) {
  const i = src.indexOf(start);
  if (i < 0) return '';
  const j = end ? src.indexOf(end, i + start.length) : -1;
  return src.slice(i, j < 0 ? undefined : j);
}

console.log('\n[追跡: 逃走後の再追跡猶予の繰り延べ]');
const shiftBlock = slice(main, 'const shiftMs = fieldUiBlockedMs;', '2026/12/11 修正: ステージ7の熱ゲージ');
check('エンカウント猶予は止まっていた分だけ繰り延べる(既存)',
  shiftBlock.includes('encounterGraceUntil += shiftMs'));
check('突進の保険・壁ミミックの溜めも繰り延べる(既存)',
  shiftBlock.includes('e.chargeStartedAt += shiftMs')
  && shiftBlock.includes('e.chaseStartAt += shiftMs'));
check('逃走後の再追跡猶予も同じ繰り延べに含まれる',
  shiftBlock.includes('e.fleeGraceUntil += shiftMs'),
  'fleeGraceUntil が繰り延べ対象にない(メニュー中に猶予が消費される)');
// 数値シミュレーション: 逃走直後(t=0)に猶予1400ms、メニューで5000ms停止。
// 繰り延べがあれば閉じた直後も猶予が1400ms残る。
{
  const graceMs = 1400, blockedMs = 5000, unblockAt = blockedMs;
  const fleeUntil = graceMs + (shiftBlock.includes('e.fleeGraceUntil += shiftMs') ? blockedMs : 0);
  check('メニュー5000msのあとも再追跡猶予が1400ms残る',
    fleeUntil - unblockAt === graceMs,
    `残り=${Math.max(0, fleeUntil - unblockAt)}ms`);
}
const pushAway = slice(main, 'function pushEnemyAway', 'ボスの間ゲート確認ダイアログ');
check('再追跡猶予はエンカウント猶予と同じ長さで付く(周Pの回帰)',
  pushAway.includes('window.ENCOUNTER_GRACE_MS')
  && pushAway.includes('enemy.fleeGraceUntil = performance.now() + fleeGraceMs')
  && pushAway.includes('enemy.alertMarkerOn = false'));

console.log('\n[回帰: 敵ラベル・ミニマップ・罠・入力]');
const labelFn = slice(render, 'function shouldShowEnemyFieldLabel', 'worldToCell');
check('壁越し・未発見ミミックにはLv/「！」を出さない',
  labelFn.includes('if (!losClear) return false')
  && labelFn.includes('enemy.isMimic && !enemy.mimicRevealed'));
const chestMarkers = slice(render, 'function minimapChestMarkers', 'function minimapExitMarker');
check('ミニマップ宝箱は開封済み・隠し宝箱を出さない',
  chestMarkers.includes('if (ch.opened || !ch.mesh) continue')
  && chestMarkers.includes('isMinimapHiddenChest(ch.id)'));
const exitMarker = slice(render, 'function minimapExitMarker', 'ミニマップ静的レイヤー');
check('ミニマップ出口は到達済みゲートを出さない',
  exitMarker.includes('bossGate.triggered'));
check('罠は最大HP5%・床HP1・ステージ1に置かない',
  generate.includes('const TRAP_DAMAGE_RATIO = 0.05')
  && generate.includes('Math.max(1, hp - trapDamageForMaxHp(maxHp))')
  && /const TRAP_STAGES: number\[\] = \[2, 3, 5, 6, 7, 8, 11, 13, 14, 15, 16\]/.test(generate));
const clearStage = slice(generate, 'function clearStageObjects', 'let stageSecretHintUntil');
check('拡大ミニマップは場面切替で閉じる(周Uの回帰)',
  clearStage.includes('minimapZoomOpen = false'));
check('blur/非表示で入力キーが残らない',
  main.includes("window.addEventListener('blur', clearStuckInputKeys)")
  && main.includes("document.visibilityState === 'hidden') clearStuckInputKeys()"));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
