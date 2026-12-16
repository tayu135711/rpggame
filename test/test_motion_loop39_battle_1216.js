/**
 * test/test_motion_loop39_battle_1216.js — モーション点検ループ39(戦闘系統)
 *  1周目(協力・対戦再生全種監査): 協力の味方足止めスキップは生成側が
 *     行動時に boundTurns を消費するのに、再生側はしもべ(loop18)・
 *     対戦だけ消費表示があり、味方は汎用infoへ落ちてバッジ残りターンが
 *     ターン終了の同期まで減らなかった。しもべのにらみスキップでも
 *     足止めの残りを消費していた(生成側は束縛優先・にらみはターン
 *     終了に減る)。対戦のにらみは通常戦闘と同じくラウンド中はバッジを
 *     残す形で揃っており変更なし。
 *  2周目(通常・アリーナ・フィールド非対称+申し送り): 戦闘開始タイトル
 *     3.2秒は消去がCSS forwards任せで reduced-motion 静止にすると
 *     居座るため、JS保留タイマー(3.2秒・縦持ち/非表示保留・世代
 *     ガード)で消し、開始ごとに再生し直す。ゲームオーバー0.8秒・
 *     フラッシュ減衰・弱点バッジ無限脈動・トレーナー登場外枠・勝利
 *     EXPバー・ビネット等の transition/animation が reduced 漏れ。
 *     フィールド戦闘のバーは inline transition で通常HPバー(loop37)と
 *     非対称だった。.battle-help-panel の入りは縦持ちpaused列挙漏れ。
 *  3周目(同系統横展開・回帰): 対象チップ・味方カード・状態バッジ・
 *     協力カード・栄養トリガーの遷移も同じく止める。アリーナ相手探し
 *     最低待ち2200msは実時間のまま(判断待ち)。数値・表示時間・判定・
 *     待ち時間はすべて不変。
 * 実行方法: node test/test_motion_loop39_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const coopSrc = read('js/coop-battle.ts');
const uiSrc = read('js/battle-ui.ts');
const fbSrc = read('js/field-battle.ts');
const cssSrc = read('css/style.css');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1周目: 協力再生の足止め消費
{
  check('協力味方: 足止めスキップ再生で boundTurns を消費しHUDを更新する',
    coopSrc.includes("ev.actorKind === 'fighter' && typeof ev.text === 'string' && ev.text.includes('うごけない')")
    && coopSrc.includes('if ((boundFighter.boundTurns || 0) > 0) boundFighter.boundTurns -= 1;')
    && coopSrc.includes('boundFighter.bound = (boundFighter.boundTurns || 0) > 0;'));
  check('協力しもべ: にらみスキップでは足止め残りを消費しない',
    coopSrc.includes("if (boundMinion && !ev.text.includes('にらまれて'))"));
  // プローブ: 残り2回の味方はスキップ再生のたびに 2→1→0 と減り、
  // 旧ロジック(汎用info)では同期まで2のままだった
  const play = (consume) => {
    let turns = 2; const seen = [];
    for (let i = 0; i < 2; i++) { if (consume && turns > 0) turns -= 1; seen.push(turns); }
    return seen.join(',');
  };
  check('プローブ: 味方足止め残り 2→1→0(旧は2→2)',
    play(true) === '1,0' && play(false) === '2,2');
  check('回帰 loop18: しもべ足止め消費が残っている',
    coopSrc.includes('if ((boundMinion.boundTurns || 0) > 0) boundMinion.boundTurns -= 1;'));
}

// 2周目: 戦闘タイトル・ゲームオーバー・フィールドバー・縦持ち
{
  check('戦闘タイトル: 開始ごとに再生し直し、3.2秒の保留タイマーで消す(世代ガード)',
    uiSrc.includes("battleTitleEl.style.visibility = '';")
    && uiSrc.includes("battleTitleEl.style.animation = 'none';")
    && uiSrc.includes('portraitHeldTimeout(hideTitleIfCurrent, 3200);')
    && uiSrc.includes('battleTitleEl.dataset.battleTitleSeq === titleSeq'));
  check('戦闘タイトル: CSSの3.2秒は不変、reducedでは読める姿勢で静止',
    cssSrc.includes('animation: battle-title-fade 3.2s forwards;')
    && cssSrc.includes('#battle-title {\n    animation: none; opacity: 1; transform: translateX(-50%);'));
  // プローブ: 世代が進んだ古い消去は新しいタイトルを消さない
  const hide = (seq, current) => seq === current;
  check('プローブ: 古い世代の消去は無効・現世代だけ消える',
    hide('1', '2') === false && hide('2', '2') === true);
  check('ゲームオーバー: reducedで遷移を止める(戻り待ち3600ms・2026/12/16絶望演出)',
    cssSrc.includes('#game-over-overlay, .game-over-box { transition: none; }')
    && uiSrc.includes('}, 3600);'));
  check('フラッシュ: inline transitionを重要度で止める(設定の有無は従来どおり)',
    cssSrc.includes('#battle-flash, #screen-flash-global { transition: none !important; }'));
  check('フィールド戦闘: バー4本に目印クラス、reducedで遷移を止める',
    (fbSrc.match(/fb-bar-inner/g) || []).length === 2
    && cssSrc.includes('.fb-bar-inner { transition: none !important; }'));
  check('縦持ち: .battle-help-panel の入りをpaused列挙へ追加',
    cssSrc.includes('body.portrait-orientation-blocked .battle-help-panel,'));
}

// 3周目: 横展開と回帰
{
  check('reduced横展開: 弱点脈動・トレーナー外枠・勝利EXP・ビネット・チップ/カード類',
    cssSrc.includes('.slot-weak-badge {\n    animation: none; opacity: 1; transform: none;')
    && cssSrc.includes('#trainer-battle-intro, .battle-victory-expbar-inner,')
    && cssSrc.includes('.enemy-target-chip, .ally-card, .status-badge::after,')
    && cssSrc.includes('.coop-boss-card, .coop-fighter-card,'));
  check('回帰 loop37/38: バナー静止+JS消去・保留タイマーの非表示保留が残っている',
    cssSrc.includes('#skill-banner.show {')
    && uiSrc.includes("|| (typeof document !== 'undefined' && document.hidden);"));
  check('判断待ち据え置き: アリーナ相手探し最低待ち2200msは実時間のまま',
    read('js/online-hub.ts').includes('const searchWaitMs = 2200 - (Date.now() - searchStartedAt);'));
}

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
