/*
  敵船の気づき表示 (2026/12/10 追加) の回帰テスト
  - 発見音の間引き (同時発見でも0.5秒に1回)
  - 「！」のポップ拡大 (直後に大きく出て戻る)
  - chase 遷移で音と表示が配線されていること、敵船の数値が変わっていないこと
  - 発見音の実音源と台帳の追記
  実行方法: node test/test_enemy_ship_notice.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const audio = read('js/audio.ts');
const credits = read('docs/se-credits.md');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      if (!code.errors.length && code.code.includes('function ' + name)) return slice;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('body not found: ' + name);
}
function runBundle(bundleSrc, globals) {
  const ctx = vm.createContext({ console, Math, ...globals });
  const code = transformSync('bundle.ts', bundleSrc);
  if (code.errors.length) throw new Error(code.errors.map((e) => e.message).join('\n'));
  vm.runInContext(code.code, ctx, { filename: 'bundle.ts' });
  return ctx;
}

const ctx = runBundle([
  'const SAIL_ENEMY_SHIP_DETECT_RADIUS = 28;',
  'const SAIL_ENEMY_SHIP_GIVEUP_RADIUS = 44;',
  ...['sailEnemyNoticeShouldPlay', 'sailEnemyNoticeScale', 'sailEnemyShipNextMode']
    .map((n) => extractFunction(sailing, n)),
].join('\n'), {});

/* ===== 発見音の間引き ===== */
check('初回は鳴る', ctx.sailEnemyNoticeShouldPlay(1000, -Infinity) === true);
check('0.5秒未満は間引く', ctx.sailEnemyNoticeShouldPlay(1400, 1000) === false);
check('0.5秒ちょうどで鳴る', ctx.sailEnemyNoticeShouldPlay(1500, 1000) === true);
check('同時発見3件でも1回だけ', (() => {
  let last = -Infinity, plays = 0;
  for (const now of [1000, 1010, 1050, 1200, 1600]) {
    if (ctx.sailEnemyNoticeShouldPlay(now, last)) { plays++; last = now; }
  }
  return plays === 2; // 1000 と 1600
})());

/* ===== ポップ拡大 ===== */
check('気づいた直後は等倍から', Math.abs(ctx.sailEnemyNoticeScale(0) - 1) < 1e-9);
check('途中で大きくなる', ctx.sailEnemyNoticeScale(0.15) > 1.4);
check('0.3秒で等倍に戻る', ctx.sailEnemyNoticeScale(0.3) === 1 && ctx.sailEnemyNoticeScale(2) === 1);
check('負の経過は等倍', ctx.sailEnemyNoticeScale(-1) === 1);

/* ===== 遷移の前提 (既存の数値・遷移が変わっていないこと) ===== */
check('巡回→発見距離で chase', ctx.sailEnemyShipNextMode('patrol', 28, 10, true) === 'chase');
check('巡回→発見距離の外では patrol', ctx.sailEnemyShipNextMode('patrol', 29, 10, true) === 'patrol');
check('chase→あきらめ距離で return', ctx.sailEnemyShipNextMode('chase', 45, 10, true) === 'return');
check('return→再発見で chase', ctx.sailEnemyShipNextMode('return', 20, 10, true) === 'chase');

/* ===== 配線の静的チェック ===== */
// ループ14: UI凍結中は遷移を進めないため、発見音の時刻もshipNow基準へ変更(意図した変更)
check('chase 遷移で発見音を鳴らす', sailing.includes('SFX.enemyNotice') && sailing.includes('sailEnemyNoticeShouldPlay(shipNow, sailEnemyNoticeSoundAt)'));
// ループ32: 表示希望は chase 中だけのまま、出入りは濃さ包絡(0.18秒)経由に変更(意図した変更)
check('「！」は chase 中だけ表示', sailing.includes("sailEnemyNoticeFadeStep01(curFade, ship.mode === 'chase', dt)")
  && sailing.includes('ship.notice.visible = nextFade > 0;'));
check('「！」はボスの「！」と同じ系統 (白字+赤ティント+depthTest無効)',
  sailing.includes("ctx.fillText('!', 64, 65)") && sailing.includes('0xff5050') && sailing.includes('0xff2020') && sailing.includes('depthTest: false'));
check('発見音の実音源が登録されている', audio.includes("enemyNotice: 'audio/se/enemy_notice.bin'") && audio.includes('enemyNotice()'));
check('発見音ファイルが存在する', fs.existsSync(path.join(root, 'audio/se/enemy_notice.bin')));
check('台帳に警告音1が記録されている', credits.includes('audio/se/enemy_notice.bin') && credits.includes('警告音1'));
check('発見距離・あきらめ距離の定数が不変',
  /SAIL_ENEMY_SHIP_DETECT_RADIUS = 28/.test(sailing) && /SAIL_ENEMY_SHIP_GIVEUP_RADIUS = 44/.test(sailing));
check('追跡速度の倍率が不変', /SAIL_ENEMY_SHIP_CHASE_SPEED_MULT = 0\.82/.test(sailing));

console.log(`\ntest_enemy_ship_notice: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
