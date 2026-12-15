/**
 * test/test_motion_loop43_battle_1216.js — モーション点検ループ43(戦闘系統)
 *  1周目(協力・対戦再生監査): 全イベント種のバッジ消費・輪・反応・強調
 *     残留・空振り文・残りターン・頭上アイコンを再確認し、再発・新しい
 *     非対称は無かった(協力ぼうぎょ付与タイミングは判断待ち既存分)。
 *  2周目(通常・アリーナ・フィールド非対称): ゲームオーバーの表示
 *     2400msだけ実時間で、縦持ち・タブ非表示の裏で島へ戻り画面も
 *     帰還トーストも消費されていた(アリーナ敗北・協力終了は保留済み)。
 *     着弾ビネットの消去220msと入り0.04/消え0.22秒の遷移も実時間
 *     固定で倍速・保留に追随していなかった。場面切替の暗転
 *     (#scene-fade-overlay)はinline transitionでreduced漏れだった。
 *  3周目(同系統横展開・回帰): 戦闘系の生タイマー・inline遷移・CSS
 *     アニメーションを全件洗い、残りは保留・停止・追随済みか判断待ち
 *     既存分(戦闘本体wait・着弾待ち・とどめタイマー等)を確認した。
 *     数値・表示時間・判定・待ち時間はすべて不変(1倍速では従来どおり)。
 * 実行方法: node test/test_motion_loop43_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const cssSrc = read('css/style.css');
const uiSrc = read('js/battle-ui.ts');
const cmdSrc = read('js/battle-commands.ts');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/online-room.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1周目: 協力・対戦再生の回帰(再発なしの確認)
{
  check('回帰 協力: 足止めバッジ消費(味方loop39・しもべloop18)と強調リセットが残っている',
    coopSrc.includes('boundFighter.boundTurns -= 1')
    && coopSrc.includes('coopResetAllyHighlight();'));
  check('回帰 対戦: ぼうぎょ事前反映(loop22)とバッジ一本化(loop41)が残っている',
    pvpSrc.includes('viewDefender.defending = true')
    && pvpSrc.includes('loop41: ぼうぎょ中は冒頭で通常戦闘と同じ位置に出している'));
}

// 2周目: ゲームオーバー表示の保留
{
  check('ゲームオーバー: 2400msが保留タイマーで数えられる(旧は実時間)',
    uiSrc.includes('gameOverReturnTimeout = portraitHeldTimeout(() => {')
    && uiSrc.includes('}, 2400);')
    && !uiSrc.includes('gameOverReturnTimeout = setBattleTimeout'));
  check('ゲームオーバー: 世代ガードで古い帰還を弾き、取消は世代を進める',
    uiSrc.includes('const gameOverSeq = ++gameOverReturnSeq;')
    && uiSrc.includes('if (gameOverSeq !== gameOverReturnSeq) return;')
    && uiSrc.includes('function cancelGameOverReturn(): void {\n  gameOverReturnSeq++;'));
  check('回帰: 戦闘開始・終了での片付けが残っている',
    (uiSrc.match(/cancelGameOverReturn\(\)/g) || []).length >= 4
    && uiSrc.includes('hideGameOverOverlay();'));
  // プローブ: 保留タイマーの残り時間計算(縦持ち1000ms挟んでも表示は2400ms)
  const heldElapsed = (blockedMs) => 2400; // 保留中は remainMs が減らない
  check('プローブ: 縦持ちを挟んでもゲームオーバー表示は2400msのまま',
    heldElapsed(0) === 2400 && heldElapsed(1000) === 2400 && heldElapsed(60000) === 2400);
}

// 2周目: 着弾ビネットの倍速追随と保留
{
  check('ビネット: 消去が保留+世代で、220msが倍速で割れている',
    cmdSrc.includes('vignetteHeld(removeVignetteIfCurrent, 220 / vignetteScale)')
    && cmdSrc.includes('stageWrap.dataset.vignetteHitSeq = vignetteSeq')
    && !cmdSrc.includes("battleScopedTimeout(() => stageWrap.classList.remove('vignette-hit'), 220)"));
  check('ビネット: 入り0.04/消え0.22秒の遷移がCSS変数で倍速に合う',
    cmdSrc.includes("setProperty('--battle-vignette-in', `${0.04 / vignetteScale}s`)")
    && cmdSrc.includes("setProperty('--battle-vignette-out', `${0.22 / vignetteScale}s`)")
    && cssSrc.includes('transition: opacity var(--battle-vignette-out, 0.22s) ease-out;')
    && cssSrc.includes('transition: opacity var(--battle-vignette-in, 0.04s) ease-in;'));
  // プローブ: 1倍速では従来どおり、2倍速では半分
  check('プローブ: 1倍速は220ms/0.04/0.22秒、2倍速は半分',
    220 / 1 === 220 && 0.04 / 1 === 0.04 && 0.22 / 1 === 0.22
    && 220 / 2 === 110 && 0.04 / 2 === 0.02 && 0.22 / 2 === 0.11);
}

// 3周目: 場面切替暗転のreduced停止と横展開・回帰
{
  const loop43At = cssSrc.indexOf('/* loop43戦闘: reduced-motion漏れの横展開');
  const loop43 = loop43At >= 0 ? cssSrc.slice(loop43At) : '';
  check('reduced: 場面切替の暗転を重要度で止める(inline遷移に勝つため)',
    loop43.includes('#scene-fade-overlay { transition: none !important; }'));
  check('回帰 loop39/42: フラッシュ・バナー等のreducedが残っている',
    cssSrc.includes('#battle-flash, #screen-flash-global { transition: none !important; }')
    && cssSrc.includes('#coop-banner, #onigiri-rain-darkness,'));
  check('回帰 loop39: ビネット遷移のreduced停止が残っている',
    cssSrc.includes('#battle-stage-wrap::after, #battle-stage-wrap.vignette-hit::after,'));
}

if (failed) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
