/**
 * test/test_audit_bd_daynight_1225.js — 周BD(昼夜・日付境界・夜イベント中断と復帰)
 * 1) 夜の場面から次フロアへ移り昼になっても、夜色・減光が雰囲気の「元」に
 *    引き継がれて残らない(ステージ設定が触らない光の色・太陽光の強さ)。
 * 2) ステージが明示した光の色(後半ステージのテーマ色)は「元」として尊重される。
 * 3) 村の家から外へ出た直後、同じ分の中でも昼の空のまま残らず夜へ合わせ直す。
 * 4) 日曜お知らせは、104未解放の間は星くずステーションの名前を出さない。
 * 5) 会話クイズは日付をまたいで答えても答えた日の分として数える
 *    (前日分に数えて当日分が丸ごと戻る二重取りをしない)。
 * 6) 夜の宝箱IDの形式は従来どおり(night-chest-{stage}-{floor}-{date})。
 * 実行方法: node test/test_audit_bd_daynight_1225.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
let failed = 0;
function check(name, condition, detail) {
  if (condition) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

/* ---------- weather-time.ts を丸ごと vm で動かす ---------- */
class StubColor {
  constructor(hex) { this.hex = hex; }
  getHex() { return this.hex; }
  setHex(h) { this.hex = h; }
}
function makeWeatherCtx() {
  const scene = {
    fog: { color: new StubColor(0x8fd0e8), near: 30, far: 70 },
    background: new StubColor(0x8fd0e8),
    traverse() {},
  };
  const ctx = {
    console,
    window: {},
    document: { getElementById: () => null },
    THREE: {
      BufferGeometry: class { setAttribute() {} getAttribute() { return { array: new Float32Array(3) }; } },
      BufferAttribute: class {}, PointsMaterial: class {}, Points: class {},
      Mesh: class {}, SphereGeometry: class {}, MeshBasicMaterial: class {},
    },
    performance: { now: () => 0 },
    Math, Intl, Date,
    mazeSceneGeneration: 1,
  };
  ctx.window.scene = scene;
  ctx.window.hemi = { intensity: 0.67, color: new StubColor(0xffffff), groundColor: new StubColor(0x556b2f) };
  ctx.window.sun = { intensity: 0.55, color: new StubColor(0xfff6e0) };
  vm.createContext(ctx);
  vm.runInContext(transformSync('weather-time.ts', read('js/weather-time.ts')).code, ctx);
  const run = (expr) => vm.runInContext(expr, ctx);
  const setClock = (hour) => run(`getGameJstHourFloat = () => ${hour}; getTodayWeather = () => 'sunny';`);
  return { ctx, scene, run, setClock };
}

console.log('[1] 夜→次フロア→昼で夜色・減光が残らない');
{
  const { ctx, scene, run, setClock } = makeWeatherCtx();
  setClock(21); run('applyFieldAtmosphere()');
  check('夜は太陽光が減る', ctx.window.sun.intensity < 0.4, `sun=${ctx.window.sun.intensity}`);
  check('夜は空色が夜色になる', ctx.window.hemi.color.hex !== 0xffffff);
  // 次フロアの典型的な設定: 霧・背景・半球光だけ置き直し、太陽光と光の色は触らない
  scene.fog.color.setHex(0x8fd8e0); scene.background.setHex(0x6cc7d8);
  scene.fog.near = 30; scene.fog.far = 70;
  ctx.window.hemi.intensity = 0.78;
  run('mazeSceneGeneration = 2');
  setClock(12); run('applyFieldAtmosphere()');
  check('昼の太陽光は既定0.55へ戻る', Math.abs(ctx.window.sun.intensity - 0.55) < 1e-6, `sun=${ctx.window.sun.intensity}`);
  check('昼の空色は白へ戻る', ctx.window.hemi.color.hex === 0xffffff, `hemiSky=0x${ctx.window.hemi.color.hex.toString(16)}`);
  check('昼の太陽色は既定へ戻る', ctx.window.sun.color.hex === 0xfff6e0);
  check('次フロアの半球光0.78は尊重される', Math.abs(ctx.window.hemi.intensity - 0.78) < 1e-6);
  check('次フロアの背景色は尊重される', scene.background.hex === 0x6cc7d8);
  // もう一度夜→昼を繰り返しても減光が積み重ならない
  setClock(21); run('applyFieldAtmosphere()');
  run('mazeSceneGeneration = 3');
  scene.fog.color.setHex(0x8fd0e8); scene.background.setHex(0x8fd0e8); ctx.window.hemi.intensity = 0.67;
  setClock(12); run('applyFieldAtmosphere()');
  check('夜昼を繰り返しても太陽光は0.55へ戻る', Math.abs(ctx.window.sun.intensity - 0.55) < 1e-6, `sun=${ctx.window.sun.intensity}`);
}

console.log('[2] ステージが明示した光の色は「元」として尊重される');
{
  const { ctx, scene, run, setClock } = makeWeatherCtx();
  setClock(21); run('applyFieldAtmosphere()');
  // 後半ステージのテーマ設定のように、光の色まで明示して置き直す
  scene.fog.color.setHex(0x2a1a3a); scene.background.setHex(0x1a1026);
  ctx.window.hemi.intensity = 0.7; ctx.window.sun.intensity = 0.42;
  ctx.window.hemi.color.setHex(0xcfd8ff); ctx.window.hemi.groundColor.setHex(0x3a3050);
  ctx.window.sun.color.setHex(0xbfa8ff);
  run('mazeSceneGeneration = 2');
  setClock(12); run('applyFieldAtmosphere()');
  check('明示した空色が昼の元になる', ctx.window.hemi.color.hex === 0xcfd8ff);
  check('明示した太陽色が昼の元になる', ctx.window.sun.color.hex === 0xbfa8ff);
  check('明示した太陽光0.42が昼の元になる', Math.abs(ctx.window.sun.intensity - 0.42) < 1e-6);
}

console.log('[3] 村の家から出た直後に夜へ合わせ直す');
{
  const { ctx, scene, run, setClock } = makeWeatherCtx();
  setClock(21); run('applyFieldAtmosphere()');
  const nightBg = scene.background.hex;
  // 家の中へ: 室内の見た目を置き、雰囲気適用は止まる
  ctx.window.vtIndoor = true;
  scene.background.setHex(0x1a1410); scene.fog.color.setHex(0x1a1410);
  ctx.window.hemi.intensity = 0.85; ctx.window.sun.intensity = 0.45;
  run('applyFieldAtmosphere()');
  check('屋内では室内の背景が上書きされない', scene.background.hex === 0x1a1410);
  // 外へ: vtLook(昼の空)が置かれる。同じ分の中でも夜へ合わせ直すこと
  ctx.window.vtIndoor = false;
  scene.background.setHex(0x8fd0e8); scene.fog.color.setHex(0x8fd0e8);
  ctx.window.hemi.intensity = 0.7; ctx.window.sun.intensity = 0.55;
  run('applyFieldAtmosphere()');
  check('屋外へ出た直後に夜の背景へ戻る', scene.background.hex === nightBg,
    `bg=0x${scene.background.hex.toString(16)} night=0x${nightBg.toString(16)}`);
}

console.log('[4] 日曜お知らせの未解放名漏れ');
{
  const eventSrc = read('js/event-stage.ts');
  const start = eventSrc.indexOf('const EVENT_WEEKDAY_NAMES');
  const markEnd = eventSrc.indexOf('function markEventWeekdayNoticeShown');
  const end = eventSrc.indexOf('\n}\n', markEnd) + 3;
  const code = transformSync('event-weekday-extract.ts', eventSrc.slice(start, end)).code;
  const sandbox = {
    window: { FEATURE_FLAGS: { allEventStages: false } },
    console, Date, Intl,
    EVENT_STAGE_NAMES: { 101: 'カビた難破船', 102: '忘れられた倉庫', 103: 'おかし工房の市場', 104: '星くず宇宙ステーション' },
    eventGardenProgress: { weekdayNoticeDay: '' },
    saveGame: () => {},
    getEventGardenToday: () => '2026-12-06', // 日曜日
    isEventStageUnlocked: () => true,
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const notice = (unlocked) => vm.runInContext(`getEventWeekdayNoticeText('2026-12-06', ${JSON.stringify(unlocked)})`, sandbox);
  check('104未解放の日曜は名前を出さない', !(notice([101]) || '').includes('星くず'));
  check('104未解放でも日曜の案内自体は出る', (notice([101]) || '').includes('日曜'));
  check('104解放済みの日曜は名前を出す', (notice([101, 104]) || '').includes('星くずステーション'));
  check('未解放のみなら案内なし', notice([]) === null);
}

console.log('[5] 会話クイズの日付跨ぎ');
{
  const shopSrc = read('js/island-shop.ts');
  const onChooseAt = shopSrc.indexOf('onChoose: () => {');
  const slice = shopSrc.slice(onChooseAt, onChooseAt + 700);
  check('答える前に日付の繰り越しを反映する',
    // 周CK: 残り0判定の条件式の中で繰り越しを反映する形になった
    slice.indexOf('getRemainingQuizAttempts()') >= 0
    && slice.indexOf('getRemainingQuizAttempts()') < slice.indexOf('dailyQuizCount++;'));
  // 残り回数の繰り越し自体: 前日3回消費→翌日は3回に戻り、時計を戻しても戻らない
  const start = shopSrc.indexOf('const QUIZ_DAILY_LIMIT');
  const end = shopSrc.indexOf('/* ---------------------------------------------------------\n   ムキムキマンのジャンケン');
  const code = transformSync('quiz-extract.ts', shopSrc.slice(start, end)).code;
  let today = '2026-12-25';
  const sandbox = { console, getGameDayKey: () => today };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const run = (expr) => vm.runInContext(expr, sandbox);
  run('dailyQuizCount = 3; dailyQuizDayKey = "2026-12-25";');
  check('当日3回消費で残り0', run('getRemainingQuizAttempts()') === 0);
  today = '2026-12-26';
  check('翌日は残り3へ戻る', run('getRemainingQuizAttempts()') === 3);
  run('dailyQuizCount = 1;');
  today = '2026-12-25';
  check('時計を戻しても回数は戻らない', run('getRemainingQuizAttempts()') === 2);
}

console.log('[6] 夜の宝箱IDと島帰還時の色リセット(回帰)');
{
  const mazeSrc = read('js/maze-generate.ts');
  check('夜の宝箱ID形式は従来どおり', mazeSrc.includes('`night-chest-${stageNo}-${floorIdx}-${dayKey}`'));
  const mainSrc = read('js/main.ts');
  const resetAt = mainSrc.indexOf('function resetFieldAtmosphere()');
  const resetSlice = mainSrc.slice(resetAt, resetAt + 900);
  check('島帰還時に光の色も既定へ戻す',
    resetSlice.includes('hemi.color.setHex(0xffffff)')
    && resetSlice.includes('hemi.groundColor.setHex(0x556b2f)')
    && resetSlice.includes('sun.color.setHex(0xfff6e0)'));
}

console.log(`\n周BDテスト: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
