// test_game_over_despair_1216.js — ゲームオーバー演出の絶望度 (2026/12/16 ユーザー依頼)
// 「ゲームオーバの演出をもう少し効果音もつけて絶望度合いを上げて欲しい」
// 1 暗転ビネット→文字の重い着地→赤い線→説明文の順で、間を持って出す
// 2 効果音は地響き+静寂+遅い下降音+締めの短調和音(既存合成+既存実音源のみ)
// 3 戦闘BGMを止め、画面のゆれ設定に連動。reduced-motionでは動きを止める
// 4 数値・判定・報酬・解放条件・セーブ形式・島へ戻る流れは不変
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
const audio = read('js/audio.ts');
const bu = read('js/battle-ui.ts');
const html = read('index.html');

check('1 暗転はビネットで周囲が真っ黒に落ちる',
  css.includes('radial-gradient(ellipse 72% 62% at 50% 46%')
  && css.includes('rgba(0, 0, 0, 0.99) 100%'));
check('1 文字は遅れて重く着地する(0.45秒遅延・1.5秒)',
  css.includes('animation: game-over-title-in 1.5s cubic-bezier(0.16, 1, 0.3, 1) 0.45s both')
  && css.includes('@keyframes game-over-title-in'));
check('1 赤い線と説明文は文字のあとに出る',
  html.includes('<div class="game-over-line"></div>')
  && css.includes('animation: game-over-line-in 0.9s ease-out 1.15s both')
  && css.includes('animation: game-over-desc-in 0.9s ease-out 1.45s both'));
check('1 文字はスマホ横持ちでも1行に収まる大きさ',
  css.includes('font-size: clamp(40px, 9vw, 68px)'));
check('1 点滅アニメーションは使わない',
  !/game-over[^}]*animation:[^;]*(blink|flash|pulse)/.test(css));

const go = audio.slice(audio.indexOf('gameOver() {'), audio.indexOf('encounterJingle()'));
check('2 地響き(低音スイープ+ノイズ+崩れる実音源)から始まる',
  go.includes("sweep(96, 30, 1.15, 'sine', 0.42)")
  && go.includes("noiseBurst(0.95, 520, 70, 'lowpass', 0.26)")
  && go.includes("playSample('collapse', 0.5, 0, 0.04)"));
check('2 下降音は遅く重ねる(0.55秒開始・0.42秒間隔)',
  go.includes('const t = 0.55 + i * 0.42;'));
check('2 締めの短調和音が長く残る',
  go.includes('[130.81, 155.56, 196.00]') && go.includes('2.65'));
check('2 新規音源パスを足していない',
  !go.includes('audio/se/') && !go.includes('.bin') && !go.includes('.mp3'));

check('3 ゲームオーバーで戦闘BGMを止める',
  /stopBgm\(\)[\s\S]{0,900}SFX\.gameOver\(\)/.test(bu));
check('3 文字の震えは画面のゆれ設定に連動する',
  bu.includes("gameOverEl.style.setProperty('--game-over-shake', String(shakeScale))")
  && css.includes('calc(var(--game-over-shake) * -3px)'));
check('3 カメラゆれも設定連動の既存経路を使う',
  bu.includes('window.triggerCameraShake(0.14)'));
check('3 reduced-motionでは拡大・震え・遅延表示を止める',
  css.includes('#game-over-overlay.show .game-over-title,\n  #game-over-overlay.show .game-over-line,\n  #game-over-overlay.show .game-over-desc { animation: none; }')
  && css.includes('#game-over-overlay.show .game-over-desc { opacity: 1; transform: none; }'));
check('3 食中毒ゲームオーバーは説明文が変わる',
  bu.includes("'食中毒に たおれてしまった……'"));

check('4 表示は3600msで島へ戻る流れは従来どおり',
  bu.includes('}, 3600);')
  && bu.includes('hideGameOverOverlay(false); // 島へ戻る演出なので、ゆっくりフェードアウトさせる')
  && bu.includes('window.openIslandOverlay()'));
check('4 コインペナルティ計算は不変',
  bu.includes('const lostCoins = currentCoins > 0 ? Math.min(currentCoins, Math.round(currentCoins * penaltyRatio)) : 0;'));
check('4 アリーナ敗北は結果記録へ分岐したまま(演出対象外)',
  bu.includes('onArenaBattleDefeat'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
