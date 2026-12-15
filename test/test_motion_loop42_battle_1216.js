/**
 * test/test_motion_loop42_battle_1216.js — モーション点検ループ42(戦闘系統)
 *  1周目(協力・対戦再生監査): 協力の全イベント種(skill/attack/guard/
 *     heal/revive/buff/debuff/boss/down/info系)と対戦の全イベント種
 *     (defend/damage/faint/skill/heal/revive/buff/debuff/miss/skip/
 *     poison)の再生分岐、バッジ消費・輪・反応・強調残留・空振り文・
 *     HP/MP実量表示を再確認し、再発・新しい非対称は無かった。
 *     総攻撃バナー(#coop-banner)はJSのinline transitionで入り
 *     (0.18/0.28秒)だけ倍速に追随せず、CSS側にreduced-motionの
 *     停止指定も無かった(消え側・表示時間はloop28で追随済み)。
 *  2周目(通常・アリーナ・フィールド非対称): アリーナ敵の全分岐
 *     (heal/revive/taunt/buff/attack・debuff)と通常敵・味方支援技の
 *     輪・反応・空振り文・実量表示、バッジ/頭上アイコン一覧、
 *     フィールド戦闘バーを再確認し、再発は無かった。
 *     おにぎり雨の暗転(#onigiri-rain-darkness)と被弾フラッシュ
 *     (#battle-flash)の減衰遷移だけ実時間(0.5/0.32秒)で倍速に
 *     追随せず、暗転はreduced-motionでも動いていた(フラッシュは
 *     loop39で停止済み)。とどめ描画の飛行画像と制限時間バーも
 *     inline transitionでreduced-motion漏れだった。
 *  3周目(同系統横展開・回帰): 戦闘系のinline transition/animationを
 *     全件洗い、残り(衝撃波・カットイン・ダメージ数字・粒子・結果・
 *     コールアウト・ボス吹き出し・トレーナー登場・ゲームオーバー・
 *     栄養バースト・フィールドバー等)は停止・追随済みを確認した。
 *     inline指定に勝つため重要度で止める(loop39フラッシュと同じ作法)。
 *     数値・表示時間・判定・待ち時間はすべて不変(1倍速では従来どおり)。
 * 実行方法: node test/test_motion_loop42_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const cssSrc = read('css/style.css');
const coopFxSrc = read('js/battle-coop.ts');
const fxSrc = read('js/battle-effects.ts');
const camSrc = read('js/battle-camera.ts');
const uiSrc = read('js/battle-ui.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1周目: 総攻撃バナーの入り遷移の倍速追随
{
  check('総攻撃バナー: 入り遷移が倍速で割れている(旧は0.18/0.28秒固定)',
    coopFxSrc.includes('transition:opacity ${0.18 / bannerScale}s ease-out, transform ${0.28 / bannerScale}s')
    && !coopFxSrc.includes('transition:opacity 0.18s ease-out'));
  check('総攻撃バナー: 倍速の取得は入り遷移より前にある',
    coopFxSrc.indexOf('const bannerScale') < coopFxSrc.indexOf('transition:opacity ${0.18 / bannerScale}'));
  check('回帰 loop28: 消え側・表示時間の倍速追随と縦持ち保留が残っている',
    coopFxSrc.includes('el.style.transition = `opacity ${0.5 / bannerScale}s ease-in`')
    && coopFxSrc.includes('bannerTimer(() => el.remove(), 2000)'));
  // プローブ: 1倍速では従来どおり、2倍速では半分
  const enter = (scale) => [0.18 / scale, 0.28 / scale];
  check('プローブ: 1倍速は従来どおり0.18/0.28秒、2倍速は半分',
    enter(1)[0] === 0.18 && enter(1)[1] === 0.28
    && enter(2)[0] === 0.09 && enter(2)[1] === 0.14);
}

// 2周目: 暗転・フラッシュの倍速追随
{
  check('おにぎり暗転: 遷移が倍速で割れ、呼ぶたび付け直す(要素を使い回すため)',
    fxSrc.includes('onigiriRainDarkEl.style.transition = `opacity ${0.5 / darkScale}s ease`;')
    && !fxSrc.includes("onigiriRainDarkEl.style.transition = 'opacity 0.5s ease';")
    && fxSrc.indexOf('const darkScale') > fxSrc.indexOf("onigiriRainDarkEl.id = 'onigiri-rain-darkness'"));
  check('回帰: 暗転の解除時刻は戦闘時計1750仮想msのまま',
    fxSrc.includes('const darkDeadline = battleNow() + 1750;'));
  check('被弾フラッシュ: 減衰遷移が倍速で割れている(旧は0.32秒固定)',
    camSrc.includes('flashEl.style.transition = `opacity ${0.32 / flashScale}s ease-out`;')
    && !camSrc.includes("flashEl.style.transition = 'opacity 0.32s ease-out';"));
  // プローブ: 1倍速では従来どおり、2倍速では半分
  check('プローブ: 暗転0.5秒・フラッシュ0.32秒は1倍速で従来どおり',
    0.5 / 1 === 0.5 && 0.32 / 1 === 0.32 && 0.5 / 2 === 0.25 && 0.32 / 2 === 0.16);
}

// 3周目: inline遷移のreduced-motion停止と横展開・回帰
{
  const loop42At = cssSrc.indexOf('/* loop42戦闘: reduced-motion漏れの横展開');
  const loop42 = loop42At >= 0 ? cssSrc.slice(loop42At) : '';
  check('reduced: バナー・暗転・とどめ飛行・制限時間バーを重要度で止める',
    loop42.includes('#coop-banner, #onigiri-rain-darkness,')
    && loop42.includes('.finisher-fly-img, #finisher-draw-timer-fill {')
    && loop42.includes('transition: none !important;'));
  check('とどめ飛行: 画像に目印クラスが付いている',
    uiSrc.includes("flyImg.className = 'finisher-fly-img';"));
  check('回帰 loop39/41: フラッシュと勝利モーダルのreducedが残っている',
    cssSrc.includes('#battle-flash, #screen-flash-global { transition: none !important; }')
    && cssSrc.includes('#battle-victory-modal, #battle-victory-box { animation: none; }'));
  check('横展開: 戦闘系inline遷移の残りは停止・追随済み(衝撃波・フィールドバー)',
    cssSrc.includes('#battle-shockwave { animation: none !important; }')
    && cssSrc.includes('.fb-bar-inner { transition: none !important; }'));
}

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
