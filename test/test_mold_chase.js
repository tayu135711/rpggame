/*
  ステージ16 追跡パート(mold-chase.ts)の動作テスト (2026/12/02 追加)
  ・ボス強化/回復の計算(上限つき)
  ・組み込み: 登録4か所、ぷくぷく菌王(2/3)の前だけで追跡が走る、spawnBoss が強化を受け取る
  ・jsdom で実際に40秒ぶん回し、onDone が1回だけ呼ばれ、オーバーレイが消え、二重起動されないこと
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

const src = read('js/mold-chase.ts');
const js = transformSync('mold-chase.ts', src).code;

function makeWorld() {
  const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true, runScripts: 'outside-only' });
  const w = dom.window;
  // カビの出現・被弾は乱数依存のため固定シード化する(実行ごとに結果が揺れないように。
  // シードは環境変数 MOLD_CHASE_SEED で変えられる)
  let seedState = (Number(process.env.MOLD_CHASE_SEED) || 20261210) >>> 0;
  w.Math.random = () => {
    seedState = (seedState + 0x6D2B79F5) >>> 0;
    let t = seedState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (k === 'createLinearGradient' || k === 'createRadialGradient') ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  w.HTMLCanvasElement.prototype.getContext = () => ctx;
  const rafQueue = [];
  w.requestAnimationFrame = (cb) => { rafQueue.push(cb); return rafQueue.length; };
  w.cancelAnimationFrame = () => {};
  const sounds = [];
  w.beep = (...a) => sounds.push(a);
  w.sweep = (...a) => sounds.push(a);
  const timers = [];
  w.setTimeout = (fn) => { timers.push(fn); return timers.length; };
  // jsdom 31 対応: vm.createContext(window) は EventTarget のブランドチェックで
  // 落ちるため、window.eval で読み込む。
  w.eval(js + '\nthis.__api = { runMoldChase, moldChaseBossBoost, moldChaseHealRatio, MOLD_CHASE_SECONDS, MOLD_CHASE_MAX_HITS };');
  return { w, api: w.__api, rafQueue, timers, sounds };
}
function run(world, seconds, dtMs = 16) {
  // ゲーム側は開始時に performance.now() を取るため、合成時計の原点を
  // 実 performance.now() に合わせる(原点0のままだと初フレームで dt が
  // 大きな負値になり、時間が巻き戻って余裕を食う)。
  // 終了は固定秒数で切らず、終了の予約(timers)が立つまで上限つきで回す。
  let now = world.w.performance.now();
  const start = now;
  let guard = 0;
  while (world.rafQueue.length && guard++ < 100000) {
    const cb = world.rafQueue.shift();
    now += dtMs;
    cb(now);
    if (world.timers.length >= 1) break;
    if ((now - start) / 1000 > seconds + 30) break;
  }
}

// ---- 計算 ----
{
  const { api } = makeWorld();
  const b0 = api.moldChaseBossBoost(0), b6 = api.moldChaseBossBoost(6), bMax = api.moldChaseBossBoost(999), bNeg = api.moldChaseBossBoost(-3);
  check('カビ0回ならボス強化なし(倍率1)', b0.hpMult === 1 && b0.atkMult === 1);
  check('カビが増えるほどボスが強くなる', b6.hpMult > b0.hpMult && b6.atkMult > b0.atkMult);
  check('強化には上限がある(12回まで)', bMax.hpMult === api.moldChaseBossBoost(api.MOLD_CHASE_MAX_HITS).hpMult && bMax.hpMult <= 1.5);
  check('マイナスや不正な回数は強化なし扱い', bNeg.hpMult === 1 && api.moldChaseBossBoost(NaN).atkMult === 1);
  check('新鮮な食べ物0個なら回復なし', api.moldChaseHealRatio(0) === 0);
  check('回復には上限がある', api.moldChaseHealRatio(1000) <= 0.3 && api.moldChaseHealRatio(1000) > 0);
}

// ---- 実際に回す ----
{
  const world = makeWorld();
  const results = [];
  world.api.runMoldChase((r) => results.push(r));
  check('開始するとオーバーレイが出る', !!world.w.document.getElementById('mold-chase-overlay'));
  world.api.runMoldChase((r) => results.push({ dup: true }));
  check('遊んでいる最中の二重起動は無視される', world.w.document.querySelectorAll('#mold-chase-overlay').length === 1);
  run(world, world.api.MOLD_CHASE_SECONDS + 3);
  check('時間がたつと自動で終わり、終了の処理が予約される', world.timers.length >= 1);
  world.timers.forEach((fn) => fn());
  check('onDone は1回だけ呼ばれる', results.length === 1 && !results[0].dup);
  check('結果にカビ被弾数と新鮮な食べ物の数が入る', typeof results[0].hits === 'number' && typeof results[0].fresh === 'number' && results[0].hits >= 0 && results[0].fresh >= 0);
  check('終わったらオーバーレイが消える', !world.w.document.getElementById('mold-chase-overlay'));
  const again = [];
  world.api.runMoldChase((r) => again.push(r));
  check('終わったあとは、もう一度遊べる', !!world.w.document.getElementById('mold-chase-overlay'));
}

// ---- 操作しなくても失敗にならず、カビに当たると数えられる ----
{
  const world = makeWorld();
  const results = [];
  world.api.runMoldChase((r) => results.push(r));
  // 画面の中央に張りついたまま(動かない)で最後まで流す。ゲームオーバーにならず、必ず終わる
  run(world, world.api.MOLD_CHASE_SECONDS + 3);
  world.timers.forEach((fn) => fn());
  check('まったく動かなくてもゲームオーバーにならず、最後まで進む', results.length === 1);
  check('動かずに居続けると、カビに当たる(被弾数が上限以内で数えられる)', results[0].hits >= 1 && results[0].hits < 100, `hits=${results[0].hits}`);
}

// ---- 時刻が巻き戻っても時間が逆行しない ----
// タブ復帰などで rAF の時刻が巻き戻ると dt が負になり、経過時間が減って
// 終了が遅れたり物が逆向きに動いたりする。下限0のクランプで止まることを固定する。
function framesUntilFinish(rewindAtFrame, rewindMs) {
  const world = makeWorld();
  world.api.runMoldChase(() => {});
  let now = world.w.performance.now();
  let frames = 0;
  while (world.rafQueue.length && frames < 100000) {
    const cb = world.rafQueue.shift();
    now += 16;
    if (frames === rewindAtFrame) now -= rewindMs; // 時刻の巻き戻し
    cb(now);
    frames++;
    if (world.timers.length >= 1) break;
  }
  return frames;
}
{
  const base = framesUntilFinish(-1, 0);
  const rewound = framesUntilFinish(100, 5000); // 5秒巻き戻す
  check('時刻が5秒巻き戻っても、終了までのフレーム数がほぼ変わらない(時間が逆行しない)',
    Math.abs(rewound - base) <= 2, `base=${base} rewound=${rewound}`);
  check('dt の下限0クランプが入っている', /Math\.max\(0, Math\.min\(0\.05, \(now - last\) \/ 1000\)\)/.test(src));
}

// ---- 組み込み(ソースの確認) ----
const maze = read('js/maze-stage14-16.ts');
const gen = read('js/maze-generate.ts');
const story = read('js/story.ts');
// 2026/12/04 変更(eb): ステージ16の連戦が廃止され、追跡はどのステージの流れにも
// 組み込まれなくなった。モジュール自体は再利用できるように残してある。
check('追跡は今のステージ16/17の流れには組み込まれていない(未配線)', !/runMoldChase/.test(maze));
check('連戦の次ボス関数(spawnStage16NextBoss)はもう無い', !maze.includes('spawnStage16NextBoss'));
check('モジュール自体は残っている(再利用のため)', /function runMoldChase/.test(src) && /function moldChaseBossBoost/.test(src) && /function moldChaseHealRatio/.test(src));
check('ステージ16のボスはテーマ表の 龍のひげ飴の精(通常の spawnBoss 経路)', maze.includes("bossName: '龍のひげ飴の精'"));
check('spawnBoss は強化なしなら従来どおりの値', /const hpBoost = \(boost && boost\.hpMult > 0\) \? boost\.hpMult : 1;/.test(gen) && /baseType\.baseHp \* hpMult \* hpBoost/.test(gen));
check('追いついた時の会話(KinPhase2Caught)がある', /stage16KinPhase2Caught:/.test(story));
check('ぷくぷく菌王の変身の描写は、追いついたあとの会話へ移した', !/stage16KinPhase2: \[[\s\S]*?ふくらみ[\s\S]*?\],\n  \/\/ 2026\/12\/02/.test(story));
const reg = {
  'src/main.ts': "'js/mold-chase.ts'", 'index.html': 'js/mold-chase.ts', 'tsconfig.json': '"js/mold-chase.ts"', 'sw.js': './js/mold-chase.js',
};
for (const f of Object.keys(reg)) check(`${f} に mold-chase が登録されている`, read(f).includes(reg[f]));

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
