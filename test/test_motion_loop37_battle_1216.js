/**
 * test/test_motion_loop37_battle_1216.js — モーション点検ループ37(戦闘系統)
 *  1周目(協力・対戦再生): 総攻撃CSS演出(#coop-anime-fx一式・疑似要素)が
 *     reduced-motionでも動いていた。対戦・協力の空振り表示は揃っていた。
 *  2周目(通常・アリーナ・フィールド非対称): アリーナ敵の浄化/MP回復と
 *     通常敵・アリーナ敵cleanseSelfの空振りが無言だった(味方・協力・
 *     対戦は結果を出す)。技名バナー・結果テキスト・会心スタンプは
 *     消去がCSS forwards任せで .show が残っていた。
 *  3周目(同系統横展開・回帰): 戦闘共通CSS演出(カットイン・ダメージ
 *     数字・資源コールアウト・トレーナー登場・ボス登場・とどめ結果・
 *     勝利粒子・衝撃波・HPバーtransition)のreduced漏れを止め、文字
 *     表示は読める姿勢で静止+JS消去タイマー(表示時間・倍速・縦持ち
 *     保留は従来どおり)で居座らないようにした。数値・判定は不変。
 * 実行方法: node test/test_motion_loop37_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const cssSrc = read('css/style.css');
const uiSrc = read('js/battle-ui.ts');
const sceneSrc = read('js/battle-scene.ts');
const camSrc = read('js/battle-camera.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const reducedAt = cssSrc.indexOf('/* loop37戦闘: reduced-motion漏れの横展開');
const reduced = reducedAt >= 0 ? cssSrc.slice(reducedAt) : '';

// 1周目: 協力総攻撃のreduced
{
  check('協力総攻撃: 子要素と疑似要素がreducedで止まる',
    reduced.includes('#coop-anime-fx *, #coop-anime-fx.balanced::after,')
    && reduced.includes('#coop-anime-fx.finisher::before,')
    && reduced.includes('#coop-anime-fx .coop-dark-void::before,')
    && reduced.includes('#coop-anime-fx .coop-dark-void::after { animation: none !important; }')); // loop52: 特異度負け解消で!important化
  check('回帰 loop36: 総攻撃疑似要素の縦持ちpausedが残っている',
    cssSrc.includes('body.portrait-orientation-blocked #coop-anime-fx.balanced::after,'));
  check('回帰 loop33/35: 対戦cleanseSelf空振り・対象無効の理由文が残っている',
    read('js/pvp-battle.ts').includes('let pvpCleanseSelfAny = false;')
    && read('js/pvp-battle.ts').includes('は たおれていて こうかは なかった！'));
}

// 2周目: 敵側空振りと文字表示の消去タイマー
{
  const whiffLogs = (uiSrc.match(/てきの からだの へんかは なかった！/g) || []).length;
  check('敵側空振り: アリーナ回復浄化・アリーナ/通常cleanseSelfの結果文(計4か所)',
    whiffLogs === 4 && uiSrc.includes("log('てきの MPは まんたんだ！');"),
    `whiffLogs=${whiffLogs}`);
  check('技名バナー: 850ms/倍速・縦持ち保留・世代で消去(表示時間不変)',
    sceneSrc.includes('bannerHeld(hideBannerIfCurrent, 850 / battleFxTimeScale())')
    && sceneSrc.includes('skillBannerEl.dataset.skillBannerSeq === bannerSeq'));
  check('結果テキスト: bossline2500ms・他1150ms/倍速・縦持ち保留・世代で消去',
    uiSrc.includes("const resultHoldMs = kind === 'bossline' ? 2500 : 1150 / resultScale;")
    && uiSrc.includes('resultHeld(hideResultIfCurrent, resultHoldMs)')
    && uiSrc.includes('battleResultDisplaySeq++; // loop37'));
  check('会心スタンプ: 550ms/倍速・縦持ち保留・世代で消去(表示時間不変)',
    camSrc.includes('stampHeld(hideStampIfCurrent, 550 / critFxScale)')
    && camSrc.includes('stampEl.dataset.critStampSeq === stampSeq'));
  // プローブ: 世代ガードで古い消去が新しい表示を消さない
  let seq = 0; const shown = { show: false };
  const show = () => { shown.show = true; const my = ++seq; return () => { if (my === seq) shown.show = false; }; };
  const hideOld = show(); const hideNew = show(); hideOld();
  const keptAfterOld = shown.show === true; hideNew();
  check('プローブ: 古い消去は新しい表示を消さず、現行の消去だけ外す',
    keptAfterOld && shown.show === false);
}

// 3周目: reduced横展開と回帰
{
  check('reduced静止: バナー・結果・スタンプ・とどめ結果が読める姿勢',
    reduced.includes('#skill-banner.show {')
    && reduced.includes('transform: translate(-50%, 50%) skewX(-8deg) scaleX(1);')
    && reduced.includes('#battle-result-display.show {')
    && reduced.includes('#crit-stamp.show {')
    && reduced.includes('#finisher-draw-result.show { animation: none; opacity: 1; transform: scale(1); }'));
  check('reduced静止: カットイン(ボス版含む)・ダメージ数字・ボス登場キャプション',
    reduced.includes('#skill-cutin.boss.show #skill-cutin-bar { transform: skewX(10deg) translateX(0%); }')
    && reduced.includes('.damage-popup.crit.killing-blow {')
    && reduced.includes('#boss-entrance-cinematic.active #boss-entrance-caption {'));
  check('reduced停止: 衝撃波はinline animationに重要度で勝ち、HPバー等transitionも止まる',
    reduced.includes('#battle-shockwave { animation: none !important; }')
    && reduced.includes('#cine-fx .cine-bar, .hpbar-inner, .ap-inner, .coop-shield-fill,') // loop55: MPバーもreduced停止へ列挙
    && reduced.includes('#trainer-battle-intro.show #trainer-battle-intro-band,')
    && reduced.includes('.battle-resource-callout.show { animation: none; }'));
  check('回帰 loop36: ステージクリアバナーreduced・1人協力タイマー保留が残っている',
    cssSrc.includes('#stage-clear-banner.show {\n    animation: none; opacity: 1;')
    && read('js/coop-battle.ts').includes('if (s.solo && portraitBlocked) s.deadline += Math.max(0, nowMs - coopTimerLastTickAt);'));
}

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
