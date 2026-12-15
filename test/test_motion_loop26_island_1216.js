// test_motion_loop26_island_1216.js — モーション点検ループ26 島系統(2026/12/16)の回帰固定
// 1. 漂着・出航の暗転/明転: #opening-fade の transition は縦持ちゲートで
//    一時停止できず、パン・暗転待ち(保留/仮想時計)だけ止まって黒フェード
//    だけゲート裏で終わっていた。開始を横復帰・タブ復帰まで繰り延べる
//    (漂着1.4秒・出航600ms/スキップ250ms・順序は不変)。
// 2. ステージ選択プレビュー: has-image が付いたまま背景だけ差し替わると
//    入り包絡(stageSceneReveal 500ms)が再始動せず画像が二値で切り替わって
//    いた。別ステージへ切り替えたときだけ頭から再生する(同ステージ再選択
//    では再生しない。メイン/イベント両経路)。
// 3. 遮蔽フェード: 線形で開始・終了の瞬間に不透明度の速度が跳んでいた。
//    両端速度0の包絡へ(0.2秒・通常1・遮蔽中0.35・中点0.675は不変)。
// 4. 店紹介の光柱: 消える側が線形で消え始め・消え切りの速度が跳んでいた。
//    出現側と同じ包絡へ(最後の3秒・中点0.5は不変)。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const stage = read('js/island-stage.ts');
const scene = read('js/island-scene.ts');
const disc = read('js/island-discovery.ts');
const css = read('css/style.css');

// 1. 暗転/明転の開始保留
{
  const helper = stage.slice(stage.indexOf('function startOpeningFade'),
    stage.indexOf('/** CLEAR!!'));
  check('1 縦持ち・タブ非表示中は開始を繰り延べる',
    helper.includes('isPortraitOrientationBlocked') && helper.includes('document.hidden')
    && helper.includes('window.setTimeout(apply, 100)'));
  check('1 世代ガードで古い予約を捨てる',
    helper.includes('generation !== openingFadeGeneration'));
  check('1 漂着の明転は保留経由', stage.includes('startOpeningFade(fadeEl, true); // ここで1.4s'));
  check('1 出航の明転2経路は保留経由',
    (stage.match(/startOpeningFade\(fadeEl, true\)/g) || []).length === 3);
  check('1 出航の暗転2経路(通常/スキップ)は保留経由',
    (stage.match(/startOpeningFade\(fadeEl, false\)/g) || []).length === 2);
  check('1 縦持ちを無視する直接rAF切替は残っていない',
    !/requestAnimationFrame\(\(\) => \{? ?fadeEl\.classList\.(add|remove)\('hidden'\)/.test(stage));
  check('1 フェード長は不変(漂着1.4秒・出航600ms・スキップ250ms)',
    css.includes('transition: opacity 1.4s ease;')
    && stage.includes('const FADE_MS = 600;')
    && stage.includes("fadeEl.style.transition = 'opacity 250ms ease';"));
  check('1 暗転待ちの保留タイマーは不変',
    stage.includes('scheduleHeldTimeout(finishDeparture, FADE_MS + 60)')
    && stage.includes('scheduleHeldTimeout(finishDeparture, 280)'));
}

// 2. プレビュー入り包絡の再始動
{
  const helper = stage.slice(stage.indexOf('function restartStagePreviewReveal'),
    stage.indexOf('/** CLEAR!!'));
  check('2 別ステージ切替時だけリフローで再始動',
    helper.includes("el.dataset.previewKey !== key")
    && helper.includes("el.classList.remove('has-image')")
    && helper.includes('void el.offsetWidth')
    && helper.includes("el.classList.add('has-image')"));
  check('2 画像なしではhas-imageを外す', helper.includes('if (!hasImage)'));
  check('2 メイン経路が再始動ヘルパー経由',
    stage.includes("restartStagePreviewReveal(scenePreviewEl, `stage:${st.no}`, !!activeBg)"));
  check('2 イベント経路が再始動ヘルパー経由',
    stage.includes("restartStagePreviewReveal(scenePreview, `event:${stageNo}`, !!diorama)"));
  check('2 包絡500ms・paused登録は不変',
    css.includes('animation: stageSceneReveal 500ms ease-out both;')
    && css.includes('body.portrait-orientation-blocked #stage-detail-scene-preview.has-image'));
}

// 3. 遮蔽フェードの包絡
{
  check('3 両端速度0の包絡で不透明度を決める',
    scene.includes('const easedLevel = state.level * state.level * (3 - 2 * state.level);')
    && scene.includes('const factor = 1 - easedLevel * (1 - ISLAND_OCCLUSION_FADE_OPACITY);'));
  const factor = (level) => 1 - (level * level * (3 - 2 * level)) * (1 - 0.35);
  check('3 数値: 通常1・中点0.675・遮蔽中0.35',
    Math.abs(factor(0) - 1) < 1e-9 && Math.abs(factor(0.5) - 0.675) < 1e-9
    && Math.abs(factor(1) - 0.35) < 1e-9);
  check('3 両端の速度はほぼ0(線形では0.65だった)',
    Math.abs(factor(0.01) - factor(0)) < 0.001
    && Math.abs(factor(1) - factor(0.99)) < 0.001);
  check('3 フェード速度・遮蔽不透明度は不変',
    scene.includes('const ISLAND_OCCLUSION_FADE_OPACITY = 0.35;')
    && scene.includes('const ISLAND_OCCLUSION_FADE_SPEED = 5;'));
}

// 4. 光柱の消える側の包絡
{
  check('4 消える側も両端速度0の包絡',
    disc.includes('const fadeOutRaw = Math.min(1, Math.max(0, b.left / 3));')
    && disc.includes('const fadeOut = fadeOutRaw * fadeOutRaw * (3 - 2 * fadeOutRaw);'));
  const fadeOut = (left) => { const r = Math.min(1, Math.max(0, left / 3)); return r * r * (3 - 2 * r); };
  check('4 数値: 残り3秒で1・1.5秒で0.5・0秒で0',
    fadeOut(3) === 1 && fadeOut(1.5) === 0.5 && fadeOut(0) === 0);
  check('4 出現側0.4秒包絡は不変',
    disc.includes('const ISLAND_BEAM_FADE_IN_SECONDS = 0.4;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
