// test_motion_loop37_island_1216.js — モーション点検ループ37 島系統(2026/12/16)の回帰固定
// 1. ボスラッシュの制覇獲得一覧(700ms)と次戦出現(700ms)が通常タイマーで、
//    縦持ち・タブ非表示の裏で開く/始まっていた(無限の島はループ26で
//    保留化済みの横展開漏れ)。共通の保留タイマー化(700ms不変)。
// 2. reduced-motionで transition が残っていた島系統: シーン切替明転は
//    .is-exiting 指定が既存停止に特異度で勝ち、漂着/出航/航行の暗転・
//    明転と漂着時島UIはJSインライン指定のため重要度が要った。料理材料列・
//    進化アイコン・場面プレビュー・航行セリフ・島ヒント・EXバー・起動
//    バー・引き上げ・釣りリング案内も即時反映化(演出長は不変)。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const css = read('css/style.css');
const stopAt = css.indexOf('/* loop37島: reduced-motionでアニメーションだけ止まって');
const stopBlock = stopAt > 0 ? css.slice(stopAt, stopAt + 1600) : '';

// 1. ボスラッシュ保留タイマー
{
  const br = read('js/boss-rush.ts');
  check('1 制覇一覧は保留タイマー700ms', br.includes('scheduleLoot(showLoot, 700)'));
  check('1 次戦出現は保留タイマー700ms', br.includes('scheduleNext(spawnNext, 700)'));
  check('1 生タイマーは抽出環境フォールバックのみ',
    (br.match(/setTimeout\(/g) || []).length === 2
    && br.includes('else setTimeout(showLoot, 700);')
    && br.includes('else setTimeout(spawnNext, 700);'));
  check('1 次戦の活性ガードと案内は不変',
    br.includes('if (!bossRushRun.active) return;')
    && br.includes('spawnBossRushFight(wins);'));
}

// 2. reduced transition停止
{
  check('2 停止ブロックが存在する', stopAt > 0);
  for (const sel of ['#scene-transition-screen.is-exiting', '#cooking-ingredients',
    '#evolution-monster-icon', '#stage-detail-scene-preview', '#sailing-hero-line',
    '#island-guide-hint', '#island-discovery-hint', '#ex-stage-detail-bar',
    '#boot-loading-bar', '.salvage-splash', '#sail-salvage-chest',
    '#fishing-ring-action', '.timing-ring-zone']) {
    check('2 transition停止: ' + sel, stopBlock.includes(sel));
  }
  check('2 停止はtransition:none', stopBlock.includes('transition: none;'));
  for (const sel of ['#opening-fade', '#island-title', '#island-hint',
    '#island-currency', '#island-menu-buttons']) {
    check('2 インライン対抗の重要度停止: ' + sel, stopBlock.includes(sel));
  }
  check('2 重要度停止がある', stopBlock.includes('transition: none !important;'));
  // 後勝ち: 停止指定が元の指定より後ろ
  check('2 数値: 停止指定は元の指定より後ろ(後勝ち)',
    stopAt > css.indexOf('#scene-transition-screen.is-exiting { opacity: 0; transition: opacity .32s ease; }')
    && stopAt > css.indexOf('transition: opacity 1.4s ease;')
    && stopAt > css.indexOf('transition: transform .35s ease;'));
  // 演出長は不変
  check('2 演出長は不変(暗転1.4秒・明転.32秒・材料列.35秒)',
    css.includes('transition: opacity 1.4s ease;')
    && css.includes('#scene-transition-screen.is-exiting { opacity: 0; transition: opacity .32s ease; }')
    && css.includes('transition: transform .35s ease;'));
  // JSインライン指定の実在(重要度が必要な根拠)
  const stage = read('js/island-stage.ts');
  check('2 根拠: 漂着UIと暗転はJSインラインtransition',
    stage.includes("el.style.transition = 'opacity 1s ease';")
    && stage.includes('fadeEl.style.transition = `opacity ${FADE_MS}ms ease`;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
