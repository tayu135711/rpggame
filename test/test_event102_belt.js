/*
イベント102「忘れられた倉庫」棚卸しラッシュの回帰テスト (2026/12/06 書き替え)

曜日イベント Phase 2 で、102 の中身を「荷物5個を調べる棚卸し」から
時間制の仕分けラッシュ(倉庫デー)に作り替えた。test_event101_ship.js と
同じ jsdom 環境にゲーム全本を読み込んで通しで確認する:
→ ベルトレーンの探索(通路に沿った帯・入口側→奥向き)とレーン型ドリフト
→ フロア入場(ベルト・開始ベル・荷物はまだ無い・ガイドは1行)
→ ベルでラッシュ開始(会話→開始、最初の荷物、タイマー表示)
→ 荷物が流れ続け、仕分け2択モーダルで仕分ける(正解・間違い・コンボ)
→ 2択を開いている間は時計が止まる
→ たまりすぎた期限切れが自動で出荷されて減点
→ 時間切れで終了(参加+ランク報酬・ベストスコア保存・ガイド更新)
→ ラッシュ終了までは事務室の扉が開かない(warehouse102GateBlocked)
→ ボスの間(たな卸し大佐)とクリア処理(倉庫報酬+梅干しの精)
→ 旧セーブ互換(warehouseBestScore は欠けていても 0 で復元される)
→ 隠し部屋は「レア敵」の部屋(通常迷路のミミックは出ない)

描画はモック、戦闘そのものは行わない(構造と状態遷移のテスト)。
*/
const fs = require('fs');
const path = require('path');
const { JSDOM} = require('jsdom');
const { transformSync} = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) { console.error('legacyScripts not found in src/main.ts'); process.exit(1);}
const legacyScripts = scriptListMatch[1]
.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
.split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);

console.log(`[event102-rush] ${legacyScripts.length}本のスクリプトを読み込んで、倉庫の棚卸しラッシュを通しで確認します...\n`);

const dom = new JSDOM(htmlContent, {
url: 'http://localhost:5173/',
runScripts: 'dangerously',
pretendToBeVisual: true,
});
const { window} = dom;
const document = window.document;

window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
window.matchMedia = (query) => ({
matches: false, media: query, onchange: null,
addListener: () => {}, removeListener: () => {},
addEventListener: () => {}, removeEventListener: () => {},
dispatchEvent: () => false,
});
const mockAudioParam = {
value: 1, setValueAtTime: () => {},
linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {},
};
window.AudioContext = class {
createGain() { return { gain: mockAudioParam, connect: () => {}};}
createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {}, frequency: mockAudioParam};}
createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {}};}
};
window.webkitAudioContext = window.AudioContext;
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.Image = class {
constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload();}, 1);}
};
window.HTMLCanvasElement.prototype.getContext = function (type,...args) {
if (type === '2d') {
return new Proxy({
fillRect: () => {}, clearRect: () => {}, strokeRect: () => {},
getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)), width: w, height: h}),
putImageData: () => {}, createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)), width: w, height: h}),
setTransform: () => {}, drawImage: () => {}, save: () => {}, fillText: () => {}, restore: () => {},
beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {}, stroke: () => {}, fill: () => {},
arc: () => {}, measureText: () => ({ width: 10}), transform: () => {}, rect: () => {}, clip: () => {},
}, { get: (t, k) => (k in t? t[k]: (typeof k === 'string'? () => ({ addColorStop: () => {}}): undefined)), set: (t, k, v) => { t[k] = v; return true;}});
}
return null;
};

const loadErrors = [];
for (const relPath of legacyScripts) {
const fullPath = path.join(repoRoot, relPath);
if (!fs.existsSync(fullPath)) { loadErrors.push(`${relPath}: ファイルが無い`); continue;}
const rawCode = fs.readFileSync(fullPath, 'utf8');
let jsCode = rawCode;
if (relPath.endsWith('.ts')) {
try { jsCode = transformSync(fullPath, rawCode).code;}
catch (e) { loadErrors.push(`${relPath}: transpile失敗 ${e.message}`); continue;}
}
try {
const scriptEl = document.createElement('script');
scriptEl.textContent = jsCode;
document.head.appendChild(scriptEl);
if (relPath.includes('three.min.js') && window.THREE) {
window.THREE.WebGLRenderer = function (opts) {
return {
domElement: (opts && opts.canvas) || document.createElement('canvas'),
setSize: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1,
setClearColor: () => {}, getClearColor: () => new window.THREE.Color(0),
getClearAlpha: () => 1, render: () => {}, dispose: () => {},
shadowMap: { enabled: false}, outputEncoding: 3001,
capabilities: { isWebGL2: false},
getSize: (t) => { if (t) { t.x = 800; t.y = 600; return t;} return { width: 800, height: 600};},
getDrawingBufferSize: (t) => { if (t) { t.x = 800; t.y = 600; return t;} return { width: 800, height: 600};},
setRenderTarget: () => {}, getRenderTarget: () => null, clear: () => {}, getContext: () => ({}),
};
};
}
} catch (err) {
loadErrors.push(`${relPath}: ${err && err.message}`);
}
}

/* ---------------- ドライバ ---------------- */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ev = (code) => window.eval(code);
/** 条件が満たされるまで状態を読み直して待つ(固定待ちの置き換え)。上限を過ぎたら失敗として投げる */
async function waitUntil(desc, cond, timeoutMs = 15000) {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try { ok = typeof cond === 'string' ? !!ev(cond) : !!(await cond()); } catch (e) { ok = false; }
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`タイムアウト(${desc})`);
    await sleep(80);
  }
}
let passed = 0, failed = 0;
function check(name, cond, detail) {
if (cond) { passed++; console.log(` [PASS] ${name}`);}
else { failed++; console.log(` [FAIL] ${name}${detail!== undefined? ' => ' + detail: ''}`);}
}
/** Zキーを押した状態で102の更新を1フレーム回す(ベル・荷物の操作)。クールダウンは毎回リセット */
function pressZAndUpdate() {
ev(`lateStageInteractCooldownUntil = 0;`);
ev(`window.keys['z'] = true;`);
ev(`updateLateStageEventMechanic(0.016);`);
ev(`window.keys['z'] = false;`);
}
/** 仕分けモーダルの選択肢をクリックする(0=OKスタンプ / 1=仕分け箱) */
function clickSortOption(idx) {
const btn = document.querySelector(`#shrine-quiz-options button[data-idx="${idx}"]`);
if (!btn) return false;
btn.click();
return true;
}
/** ベルトに残っている未処理の荷物を全部片づける(近接判定の競合をなくし、仕分けの確認を決定的にする) */
function clearFieldCargo() {
ev(`for (const c of warehouse102CargoList) {
if (c.opened) continue;
c.opened = true;
if (c.interact) c.interact.done = true;
if (c.mesh && c.mesh.parent) c.mesh.parent.remove(c.mesh);
}`);
}

(async () => {
try {
check('スクリプトが全て読み込める', loadErrors.length === 0, loadErrors.join(' / '));
// 起動タイマーの完了を固定300msで待たず、必要な状態がそろうまで待つ
await waitUntil('起動状態がそろう', `typeof SFX !== 'undefined' && typeof storyFlags !== 'undefined' && typeof ENEMY_TYPES !== 'undefined'`);
ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {};}`);
ev(`storyFlags.stage102FloorIntro = true; storyFlags.stage102FinalVictory = true;`);
ev(`encounterGraceUntil = performance.now() + 600000;`);
ev(`window.__toasts = []; window.showToast = (m) => { window.__toasts.push(String(m));};`);
ev(`window.__dialogues = []; window.showDialogue = (lines, cb) => { window.__dialogues.push(lines); if (cb) cb();};`);

console.log('\n[レーン探索とドリフト(純粋関数)]');
{
const runs = ev(`(() => {
const grid = [];
for (let r = 0; r < 6; r++) { const row = []; for (let c = 0; c < 6; c++) row.push({ walls: { N: false, S: false, E: false, W: false}}); grid.push(row);}
return findWarehouse102BeltRuns(grid, 6, 6).map(run => ({ h: run.horizontal, n: run.cells.length, cells: run.cells.map(cell => cell.r + ',' + cell.c)}));
})()`);
check('開けた地形ではレーンが2本見つかる', runs.length === 2, JSON.stringify(runs));
const allCells = runs.flatMap(r => r.cells);
check('2本のレーンはセルが重ならない', new Set(allCells).size === allCells.length, JSON.stringify(allCells));
check('レーンは2セル以上のまっすぐな通路', runs.every(r => r.n >= 2));
const reservedRuns = ev(`(() => {
const grid = [];
for (let r = 0; r < 6; r++) { const row = []; for (let c = 0; c < 6; c++) row.push({ walls: { N: false, S: false, E: false, W: false}}); grid.push(row);}
return findWarehouse102BeltRuns(grid, 6, 6, new Set(['0,0','0,1','0,2','0,3','0,4','0,5','1,0','2,0','3,0','4,0','5,0']))
  .map(run => run.cells.map(cell => cell.r + ',' + cell.c));
})()`);
check('予約セル(敵・入口など)を通るレーンは選ばれない',
reservedRuns.length === 2 && reservedRuns.flat().every(cell => !cell.startsWith('0,') && !cell.endsWith(',0')),
JSON.stringify(reservedRuns));
const lane = [{ x: 0, z: 0, dx: 1, dz: 0, halfLen: 10, halfWid: 1.7}];
check('帯の中では流れ方向へ2.4で運ばれる',
ev(`JSON.stringify(calculateLateStageEventDrift(102, 5, 1.5, 0, ${JSON.stringify(lane)}))`) === '{"dx":2.4,"dz":0}');
check('帯の横にはみ出すと流されない',
ev(`JSON.stringify(calculateLateStageEventDrift(102, 5, 2.5, 0, ${JSON.stringify(lane)}))`) === '{"dx":0,"dz":0}');
check('帯の終端より先では流されない',
ev(`JSON.stringify(calculateLateStageEventDrift(102, 11, 0, 0, ${JSON.stringify(lane)}))`) === '{"dx":0,"dz":0}');
}

console.log('\n[荷物の出現率]');
{
let spoiled = 0;
const N = 2000;
for (let i = 0; i < N; i++) { if (ev(`warehouse102RushCargoKind()`) === 'spoiled') spoiled++;}
const rate = spoiled / N;
check('期限切れの割合は 0.28 前後(0.2〜0.36)', rate > 0.2 && rate < 0.36, `rate=${rate.toFixed(3)}`);
check('ランク境界(S>=3200 / A>=2400 / B>=1500)',
ev(`computeWarehouse102Rank(3200)`) === 'S' && ev(`computeWarehouse102Rank(3199)`) === 'A'
&& ev(`computeWarehouse102Rank(2400)`) === 'A' && ev(`computeWarehouse102Rank(1500)`) === 'B'
&& ev(`computeWarehouse102Rank(1499)`) === 'C');
}

console.log('\n[フロアへの入場]');
ev(`setupStage102Floor1();`);
await waitUntil('ステージ102のフロアに入る', `currentStageNo === 102 && currentMapMode === 'stage'`);
check('ステージ102のフロアに入る', ev(`currentStageNo === 102 && currentMapMode === 'stage'`),
ev(`JSON.stringify({ s: currentStageNo, m: currentMapMode})`));
check('ベルトが1〜2本ある', ev(`warehouse102Belts.length >= 1 && warehouse102Belts.length <= 2`),
ev(`String(warehouse102Belts.length)`));
check('ドリフトゾーンは全てレーン(帯)になっている',
ev(`lateStageDriftZones.length === warehouse102Belts.length && lateStageDriftZones.every(z => typeof z.halfLen === 'number')`));
check('開始ベルが置かれている', ev(`warehouse102BellInteract!== null && lateStageInteractables.includes(warehouse102BellInteract)`));
check('ベルト帯に敵が重なっていない', ev(`warehouse102Belts.every(b => enemies.every(e => {
const along = (e.mesh.position.x - b.cx) * b.dx + (e.mesh.position.z - b.cz) * b.dz;
const across = Math.abs((e.mesh.position.x - b.cx) * -b.dz + (e.mesh.position.z - b.cz) * b.dx);
return Math.abs(along) > b.halfLen || across > 1.7;
}))`), ev(`JSON.stringify({ belts: warehouse102Belts.map(b => ({ cx: b.cx, cz: b.cz, halfLen: b.halfLen })), enemies: enemies.map(e => ({ name: e.type.name, x: e.mesh.position.x, z: e.mesh.position.z })) })`));
check('荷物はまだ流れていない(ラッシュ前)', ev(`warehouse102CargoList.length === 0 && warehouse102Rush.state === 'idle'`),
ev(`JSON.stringify({ n: warehouse102CargoList.length, s: warehouse102Rush.state})`));
check('ガイドは1行でベルを案内する',
(document.getElementById('stage-guide-hint')?.textContent || '').includes('ベル'),
document.getElementById('stage-guide-hint')?.textContent);
check('入場ガイドで3分の仕分けと調べ方が分かる',
(document.getElementById('stage-guide-hint')?.textContent || '').includes('3分間')
&& (document.getElementById('stage-guide-hint')?.textContent || '').includes('荷物に近づいて調べ'),
document.getElementById('stage-guide-hint')?.textContent);
{
const islandStageSrc = fs.readFileSync(path.join(repoRoot, 'js/island-stage.ts'), 'utf8');
check('イベント選択の1行説明でやることが分かる',
islandStageSrc.includes("desc: '3分間、流れる荷物を仕分けてから大佐を倒そう'")
&& islandStageSrc.includes('入口のベルを鳴らすと、3分間のたな卸しラッシュが始まる'));
check('同系統の103・104も1行説明が実態に合う',
islandStageSrc.includes("desc: '屋台ラッシュで客の注文に応えてから元帥を倒そう'")
&& islandStageSrc.includes("desc: '星くずカプセルを集めて管制室を開け、番人を倒そう'"));
}
check('ラッシュ前は事務室の扉が開かない', ev(`warehouse102GateBlocked()`) === true);
ev(`window.__dialogues = [];`);
{
const drift = ev(`(() => {
const b = warehouse102Belts[0];
player.position.set(b.cx, 0, b.cz);
const d = window.getLateStageEventDrift();
return { mag: Math.hypot(d.dx, d.dz), dot: d.dx * b.dx + d.dz * b.dz};
})()`);
check('ベルトの上では流れ方向へ2.4のドリフト', Math.abs(drift.mag - 2.4) < 0.001 && drift.dot > 2.3, JSON.stringify(drift));
}

console.log('\n[ベルでラッシュ開始]');
ev(`(() => { const b = warehouse102BellInteract; player.position.set(b.x, 0, b.z);})()`);
pressZAndUpdate();
check('開始の会話が出た', ev(`window.__dialogues.flat().some(l => String(l.text || '').includes('たな卸しラッシュ、スタート'))`),
ev(`JSON.stringify(window.__dialogues.flat().map(l => l.text))`));
check('ラッシュが始まった', ev(`warehouse102Rush.state === 'running' && warehouse102Rush.timeLeft > 170`),
ev(`JSON.stringify({ s: warehouse102Rush.state, t: warehouse102Rush.timeLeft})`));
check('最初の荷物が流れてきた', ev(`warehouse102CargoList.filter(c =>!c.opened).length === 1`),
ev(`String(warehouse102CargoList.length)`));
check('ガイドに残り時間とスコアが出る',
(document.getElementById('stage-guide-hint')?.textContent || '').includes('たな卸しラッシュ！'),
document.getElementById('stage-guide-hint')?.textContent);
check('開始会話で制限時間・調べ方・たまりすぎ・終了後が分かる',
ev(`window.__dialogues.flat().some(l => String(l.text || '').includes('制限時間は3分'))`)
&& ev(`window.__dialogues.flat().some(l => String(l.text || '').includes('荷物に近づいて調べよう'))`)
&& ev(`window.__dialogues.flat().some(l => String(l.text || '').includes('たまりすぎると'))`)
&& ev(`window.__dialogues.flat().some(l => String(l.text || '').includes('事務室の扉が開く'))`),
ev(`JSON.stringify(window.__dialogues.flat().map(l => l.text))`));
check('開始直後のトーストで最初の行動が分かる',
ev(`window.__toasts.some(m => m.includes('荷物に近づいて調べよう'))`),
ev(`JSON.stringify(window.__toasts)`));
check('ラッシュ中ガイドに次の行動が出る',
(document.getElementById('stage-guide-hint')?.textContent || '').includes('荷物に近づいて調べよう'),
document.getElementById('stage-guide-hint')?.textContent);
check('ラッシュ中も事務室の扉は開かない', ev(`warehouse102GateBlocked()`) === true);
ev(`window.__dialogues = [];`);

console.log('\n[荷物が流れ続ける]');
{
ev(`updateWarehouse102Belts(4.0);`);
const n1 = ev(`warehouse102CargoList.filter(c =>!c.opened).length`);
check('時間がたつと荷物が増える', n1 >= 2, `n=${n1}`);
const before = ev(`warehouse102CargoList.map(c => c.dist)`);
ev(`updateWarehouse102Belts(1.0);`);
const after = ev(`warehouse102CargoList.map(c => c.dist)`);
check('荷物はベルトの速さで下流へ進む(止まっているもの以外)',
after.every((d, i) => d >= before[i]) && after.some((d, i) => d > before[i]),
JSON.stringify({ before, after}));
ev(`updateWarehouse102Belts(60);`);
const settled = ev(`warehouse102CargoList.map(c => ({ dist: c.dist, travel: c.belt.travel}))`);
check('荷物は下流端を超えずに止まる', settled.every(s => s.dist <= s.travel - 0.7 + 0.001), JSON.stringify(settled));
}

console.log('\n[仕分け: 正解とコンボ]');
{
// 決め打ちで荷物を置いて仕分ける(出現の抽選や既存の荷物との競合に頼らない)
clearFieldCargo();
ev(`spawnWarehouse102Cargo(warehouse102Belts[0], 'fresh', 2.0);`);
ev(`spawnWarehouse102Cargo(warehouse102Belts[0], 'spoiled', 6.0);`);
const score0 = ev(`warehouse102Rush.score`);
// 新鮮な荷物をスタンプで正解
ev(`(() => { const c = warehouse102CargoList.find(x =>!x.opened && x.kind === 'fresh'); player.position.set(c.mesh.position.x, 0, c.mesh.position.z);})()`);
pressZAndUpdate();
check('仕分けモーダルが開く', document.getElementById('shrine-quiz-modal')?.style.display === 'flex',
document.getElementById('shrine-quiz-modal')?.style.display);
check('選択肢は2つ(スタンプ/仕分け箱)',
document.querySelectorAll('#shrine-quiz-options button[data-idx]').length === 2);
check('期限切れでない荷物の様子が文で分かる',
(document.getElementById('shrine-quiz-question')?.textContent || '').includes('きれい'),
document.getElementById('shrine-quiz-question')?.textContent);
// 2択を開いている間は時計が止まる
const t0 = ev(`warehouse102Rush.timeLeft`);
ev(`updateWarehouse102Belts(5.0);`);
check('2択を開いている間はラッシュの時計が止まる', ev(`warehouse102Rush.timeLeft`) === t0,
`${t0} -> ${ev(`warehouse102Rush.timeLeft`)}`);
check('クリックで仕分けできる', clickSortOption(0));
check('モーダルが閉じて入力が戻る',
document.getElementById('shrine-quiz-modal')?.style.display === 'none' && ev(`window.dialogueOpen`) === false);
check('新鮮+スタンプで +100・コンボ1',
ev(`warehouse102Rush.score`) === score0 + 100 && ev(`warehouse102Rush.combo`) === 1,
ev(`JSON.stringify({ s: warehouse102Rush.score, c: warehouse102Rush.combo})`));
// 期限切れを仕分け箱で正解
ev(`(() => { const c = warehouse102CargoList.find(x =>!x.opened && x.kind === 'spoiled'); player.position.set(c.mesh.position.x, 0, c.mesh.position.z);})()`);
pressZAndUpdate();
check('期限切れの荷物は緑がかった様子が文に出る',
(document.getElementById('shrine-quiz-question')?.textContent || '').includes('緑がかって'),
document.getElementById('shrine-quiz-question')?.textContent);
check('クリックで仕分けできる(仕分け箱)', clickSortOption(1));
check('期限切れ+仕分け箱で +150・コンボ2',
ev(`warehouse102Rush.score`) === score0 + 250 && ev(`warehouse102Rush.combo`) === 2,
ev(`JSON.stringify({ s: warehouse102Rush.score, c: warehouse102Rush.combo})`));
}

console.log('\n[仕分け: 間違えると敵が出る]');
{
clearFieldCargo();
const enemies0 = ev(`enemies.length`);
ev(`spawnWarehouse102Cargo(warehouse102Belts[0], 'fresh', 2.0);`);
ev(`(() => { const c = warehouse102CargoList.find(x =>!x.opened && x.kind === 'fresh'); player.position.set(c.mesh.position.x, 0, c.mesh.position.z);})()`);
pressZAndUpdate();
clickSortOption(1); // 新鮮なのに仕分け箱 = 間違い
check('間違えると倉庫の専用敵が飛び出す',
ev(`enemies.length`) === enemies0 + 1
&& ev(`['期限切れ缶づめ兵', '期限切れおべんとう兵', '期限切れ卵兵', 'ゆでたまごぼうや'].includes(enemies[enemies.length - 1].type.name)`),
ev(`enemies.length? enemies[enemies.length - 1].type.name: 'なし'`));
check('間違えるとコンボが切れる', ev(`warehouse102Rush.combo`) === 0);
// 期限切れをスタンプで通す間違いは減点もある
const scoreBefore = ev(`warehouse102Rush.score`);
ev(`spawnWarehouse102Cargo(warehouse102Belts[0], 'spoiled', 2.0);`);
ev(`resolveWarehouse102Sort(warehouse102CargoList[warehouse102CargoList.length - 1], 'stamp');`);
check('期限切れ+スタンプは -100 の減点', ev(`warehouse102Rush.score`) === Math.max(0, scoreBefore - 100),
`${scoreBefore} -> ${ev(`warehouse102Rush.score`)}`);
}

console.log('\n[コンボボーナス]');
{
ev(`warehouse102Rush.combo = 0;`);
const s0 = ev(`warehouse102Rush.score`);
for (let i = 0; i < 5; i++) {
ev(`spawnWarehouse102Cargo(warehouse102Belts[0], 'fresh', 2.0);`);
ev(`resolveWarehouse102Sort(warehouse102CargoList[warehouse102CargoList.length - 1], 'stamp');`);
}
check('5れんぞく正解でコンボボーナス+100(100×5+100)',
ev(`warehouse102Rush.score`) === s0 + 600 && ev(`warehouse102Rush.combo`) === 5,
ev(`JSON.stringify({ s: warehouse102Rush.score, c: warehouse102Rush.combo})`));
}

console.log('\n[たまりすぎると自動で出荷される]');
{
// 1本のレーンだけに絞って満杯にする
ev(`warehouse102Belts = [warehouse102Belts[0]];`);
ev(`warehouse102CargoList = warehouse102CargoList.filter(c => c.opened);`);
ev(`warehouse102Rush.score = 500; warehouse102Rush.spoiledPassed = 0; warehouse102Rush.judged = 0;`);
ev(`spawnWarehouse102Cargo(warehouse102Belts[0], 'spoiled', warehouse102Belts[0].travel - 1.0);`);
for (let i = 0; i < 5; i++) ev(`spawnWarehouse102Cargo(warehouse102Belts[0], 'fresh', 1.0);`);
check('レーンに6こたまった', ev(`warehouse102CargoList.filter(c =>!c.opened).length`) === 6,
ev(`String(warehouse102CargoList.filter(c =>!c.opened).length)`));
ev(`warehouse102Rush.nextBelt = 0; spawnWarehouse102RushCargo();`);
check('7こ目は一番下流(期限切れ)が出荷されて -100',
ev(`warehouse102Rush.spoiledPassed`) === 1 && ev(`warehouse102Rush.score`) === 400,
ev(`JSON.stringify({ p: warehouse102Rush.spoiledPassed, s: warehouse102Rush.score})`));
check('出荷されてもレーンの荷物は上限(6こ)のまま',
ev(`warehouse102CargoList.filter(c =>!c.opened).length`) === 6,
ev(`String(warehouse102CargoList.filter(c =>!c.opened).length)`));
}

console.log('\n[途中の残り時間案内]');
{
ev(`window.__toasts = []; warehouse102Rush.timeLeft = 61; updateWarehouse102Belts(2.0);`);
check('のこり1分で案内が出る', ev(`window.__toasts.some(m => m.includes('のこり1分'))`),
ev(`JSON.stringify(window.__toasts)`));
ev(`window.__toasts = []; warehouse102Rush.timeLeft = 31; updateWarehouse102Belts(2.0);`);
check('のこり30秒で案内が出る', ev(`window.__toasts.some(m => m.includes('のこり30秒'))`),
ev(`JSON.stringify(window.__toasts)`));
ev(`window.__toasts = []; updateWarehouse102Belts(1.0);`);
check('残り時間案内は繰り返さない', ev(`window.__toasts.every(m => !m.includes('のこり30秒'))`),
ev(`JSON.stringify(window.__toasts)`));
}

console.log('\n[時間切れで終了]');
{
ev(`warehouse102Rush.score = 2500; warehouse102Rush.correct = 20; warehouse102Rush.judged = 25;`);
const coins0 = ev(`coins`);
const potionMax0 = ev(`consumables.potionMax || 0`);
ev(`window.__dialogues = [];`);
ev(`warehouse102Rush.timeLeft = 0.5; updateWarehouse102Belts(1.0);`);
check('ラッシュが終わった', ev(`warehouse102Rush.state === 'done'`), ev(`String(warehouse102Rush.state)`));
check('参加ボーナス300+ランクAボーナス150のコイン', ev(`coins`) === coins0 + 450, `${coins0} -> ${ev(`coins`)}`);
check('参加ボーナスでまんたんぐすり+1', (ev(`consumables.potionMax || 0`)) === potionMax0 + 1);
check('結果の会話にランクが出る',
ev(`window.__dialogues.flat().some(l => String(l.text || '').includes('ランク'))`),
ev(`JSON.stringify(window.__dialogues.flat().map(l => l.text))`));
check('ベストスコアがセーブ状態に残る', ev(`eventGardenProgress.warehouseBestScore`) === 2500,
ev(`String(eventGardenProgress.warehouseBestScore)`));
check('残っていた荷物は片づけられる', ev(`warehouse102CargoList.every(c => c.opened)`));
check('ガイドが「棚卸し完了」に変わる',
(document.getElementById('stage-guide-hint')?.textContent || '').includes('棚卸し完了'),
document.getElementById('stage-guide-hint')?.textContent);
check('終了後は事務室の扉が開く', ev(`warehouse102GateBlocked()`) === false);
}

console.log('\n[ボスの間とクリア処理]');
ev(`setupLateStageBossArena(102);`);
await waitUntil('ボスの間に入る', `currentMapMode === 'bossArena'`);
check('ボスの間に入る', ev(`currentMapMode === 'bossArena'`), ev(`String(currentMapMode)`));
check('ボスはたな卸し大佐', ev(`enemies.some(e => e.isBoss && e.type.name === 'たな卸し大佐')`),
ev(`JSON.stringify(enemies.map(e => e.type.name))`));
const clears0 = ev(`eventGardenProgress.warehouseClears`);
ev(`window.__next = 0; runEventWarehouseFinale(() => { window.__next++;});`);
await waitUntil('クリア処理が呼ばれる', `window.__next >= 1`);
check('クリア処理(next)が1回呼ばれる', ev(`window.__next === 1`));
check('倉庫のクリア回数が増える', ev(`eventGardenProgress.warehouseClears`) === clears0 + 1);
check('梅干しの精が仲間になる', ev(`pendingRecruits.some(r => r.fighter && r.fighter.name === '梅干しの精')`));

console.log('\n[旧セーブ互換]');
{
ev(`restoreEventGardenSaveState({ warehouseClears: 3});`);
check('旧セーブ(ベストスコア無し)は 0 で復元される',
ev(`eventGardenProgress.warehouseBestScore`) === 0 && ev(`eventGardenProgress.warehouseClears`) === 3,
ev(`JSON.stringify({ b: eventGardenProgress.warehouseBestScore, c: eventGardenProgress.warehouseClears})`));
ev(`restoreEventGardenSaveState({ warehouseBestScore: 1234});`);
check('ベストスコアは往復で保たれる',
ev(`eventGardenProgress.warehouseBestScore`) === 1234 && ev(`getEventGardenSaveState().warehouseBestScore`) === 1234);
const rec = ev(`recordWarehouseRushResult(1000)`);
check('低いスコアではベストは更新されない', rec.best === 1234 && rec.isNewBest === false, JSON.stringify(rec));
const rec2 = ev(`recordWarehouseRushResult(2000)`);
check('高いスコアでベストが更新される', rec2.best === 2000 && rec2.isNewBest === true, JSON.stringify(rec2));
}

console.log('\n[隠し部屋: ミミックは出ない]');
check('102の隠し部屋は「レア敵」の部屋', ev(`getHiddenRoomKind(102) === 'rare'`),
ev(`typeof getHiddenRoomKind === 'function'? getHiddenRoomKind(102): '関数なし'`));

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed? 1: 0);
} catch (err) {
console.error('テスト実行中にエラー:', err);
process.exit(1);
}
})();
