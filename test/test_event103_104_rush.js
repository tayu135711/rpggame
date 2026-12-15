/*
イベント103「屋台ラッシュ」+104「カプセル集め」の回帰テスト (2026/12/06 新規)

曜日イベント Phase 4 で、103 の中身を「迷路+熱風+屋台の買い物」から
時間制の屋台ラッシュ(市場デー)に、104 を「渦の上のカプセル1個」から
時間制のカプセル集め(日曜枠)に作り替えた。test_event102_belt.js と
同じ jsdom 環境にゲーム全本を読み込んで通しで確認する:
→ 103: 熱風ゾーンが無い / 屋台がラッシュの入口 / 注文(栄養)の判定と
  コンボ / 値引き交渉で客足アップ / 戦闘中は時計が止まる / 終了で
  報酬+ベスト売上保存 / 終了まで大窯の扉が開かない / ボスとクリア処理
→ 品ぞろえの栄養が stomach.ts の割り当てと一致する
→ 104: 渦が最大4つ・カプセルは渦+2個 / 計測前は開けられない /
  集めると数え、規定数で管制室が開く / 時間切れでも集めた分は残り
  再計測できる / ベストタイム保存 / ボスとクリア処理
→ 旧セーブ互換(新しい記録フィールドは欠けていても 0 で復元される)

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
/** Zキーを押した状態で更新を1フレーム回す(屋台・コンソール・カプセルの操作)。クールダウンは毎回リセット */
function pressZAndUpdate() {
ev(`lateStageInteractCooldownUntil = 0;`);
ev(`window.keys['z'] = true;`);
ev(`updateLateStageEventMechanic(0.016);`);
ev(`window.keys['z'] = false;`);
}
const guideText = () => document.getElementById('stage-guide-hint')?.textContent || '';
const dialogueTexts = () => ev(`window.__dialogues.flat().map(l => String(l.text || ''))`);

(async () => {
try {
check('スクリプトが全て読み込める', loadErrors.length === 0, loadErrors.join(' / '));
// 起動タイマーの完了を固定300msで待たず、必要な状態がそろうまで待つ
await waitUntil('起動状態がそろう', `typeof SFX !== 'undefined' && typeof storyFlags !== 'undefined' && typeof ENEMY_TYPES !== 'undefined'`);
ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);
ev(`storyFlags.stage103FloorIntro = true; storyFlags.stage103FinalVictory = true; storyFlags.stage104FloorIntro = true; storyFlags.stage104FinalVictory = true;`);
ev(`encounterGraceUntil = performance.now() + 600000;`);
ev(`window.__toasts = []; window.showToast = (m) => { window.__toasts.push(String(m)); };`);
ev(`window.__dialogues = []; window.showDialogue = (lines, cb) => { window.__dialogues.push(lines); if (cb) cb(); };`);

console.log('\n[品ぞろえの栄養(stomach.ts と一致)]');
{
const bad = ev(`MARKET103_MENU.filter(item => {
const n = window.getNutrientOfMonsterName ? window.getNutrientOfMonsterName(item.source) : null;
return n !== item.nutrient;
}).map(item => item.name + ':' + item.source)`);
check('全品の栄養が stomach.ts の割り当てと一致する', Array.isArray(bad) && bad.length === 0, JSON.stringify(bad));
check('5種類すべての栄養に品がある',
ev(`['protein', 'carb', 'fat', 'vitamin', 'mineral'].every(n => MARKET103_MENU.some(i => i.nutrient === n))`));
check('ランク境界(S>=5000 / A>=3800 / B>=2500)',
ev(`computeMarket103Rank(5000)`) === 'S' && ev(`computeMarket103Rank(4999)`) === 'A'
&& ev(`computeMarket103Rank(3800)`) === 'A' && ev(`computeMarket103Rank(2500)`) === 'B'
&& ev(`computeMarket103Rank(2499)`) === 'C');
let okCount = 0;
for (let i = 0; i < 60; i++) {
const good = ev(`(() => { nextMarket103Customer(); const c = market103Rush.current; if (!c) return false; return c.items.length === 3 && c.items.filter(it => market103ItemNutrient(it) === c.nutrient).length === 1; })()`);
if (good) okCount++;
}
check('客の注文は3品中ちょうど1品が正解になる(60回)', okCount === 60, `${okCount}/60`);
ev(`market103Rush = freshMarket103Rush();`);
}

console.log('\n[103 フロアへの入場]');
ev(`setupStage103Floor1();`);
await waitUntil('ステージ103のフロアに入る', `currentStageNo === 103 && currentMapMode === 'stage'`);
check('ステージ103のフロアに入る', ev(`currentStageNo === 103 && currentMapMode === 'stage'`),
ev(`JSON.stringify({ s: currentStageNo, m: currentMapMode })`));
check('熱風のドリフトゾーンは置かれていない', ev(`lateStageDriftZones.length === 0`),
ev(`String(lateStageDriftZones.length)`));
check('市場の屋台が置かれている', ev(`marketStallInteract !== null && lateStageInteractables.includes(marketStallInteract)`));
check('屋台と店主には当たり判定がある', ev(`(() => {
const s = marketStallInteract;
return obstacles.some(o => Math.hypot(o.x - (s.x - 0.45), o.z - s.z) < 0.01 && o.r === 0.45)
  && obstacles.some(o => Math.hypot(o.x - (s.x + 0.45), o.z - s.z) < 0.01 && o.r === 0.45)
  && obstacles.some(o => Math.hypot(o.x - s.x, o.z - (s.z - 0.55)) < 0.01 && o.r === 0.35)
  && checkCollision(s.x, s.z, 0.5);
})()`), ev(`JSON.stringify(obstacles.filter(o => Math.hypot(o.x - marketStallInteract.x, o.z - marketStallInteract.z) < 2))`));
check('ラッシュ前は大窯の扉が開かない', ev(`market103GateBlocked()`) === true);
ev(`window.__dialogues = [];`);

console.log('\n[屋台でラッシュ開始]');
ev(`(() => { const s = marketStallInteract; player.position.set(s.x, 0, s.z); })()`);
pressZAndUpdate();
check('開始の会話が出た', dialogueTexts().some(t => t.includes('屋台ラッシュ')),
JSON.stringify(dialogueTexts()));
check('ラッシュが始まった', ev(`market103Rush.state === 'running' && market103Rush.timeLeft > 170`),
ev(`JSON.stringify({ s: market103Rush.state, t: market103Rush.timeLeft })`));
check('屋台モーダルが開いている', document.getElementById('market-stall-modal')?.style.display === 'flex',
document.getElementById('market-stall-modal')?.style.display);
check('最初の客が来ている', ev(`!!market103Rush.current && market103Rush.current.items.length === 3`));
check('ガイドに残り時間と売上が出る', guideText().includes('屋台ラッシュ！'), guideText());
check('ラッシュ中も大窯の扉は開かない', ev(`market103GateBlocked()`) === true);
ev(`window.__dialogues = [];`);

console.log('\n[応対: 正解とコンボ]');
{
const s0 = ev(`market103Rush.sales`);
ev(`(() => { const c = market103Rush.current; const idx = c.items.findIndex(it => market103ItemNutrient(it) === c.nutrient); serveMarket103Item(idx); })()`);
check('正解で売上が入る(+80・コンボ1)', ev(`market103Rush.sales`) === s0 + 80 && ev(`market103Rush.combo`) === 1,
ev(`JSON.stringify({ s: market103Rush.sales, c: market103Rush.combo })`));
check('結果表示の間になる', ev(`market103Rush.phase === 'feedback'`));
ev(`updateMarket103Rush(1.0);`);
check('時間がたつと次の客が来る', ev(`market103Rush.phase === 'choice' && !!market103Rush.current`));
ev(`(() => { const c = market103Rush.current; const idx = c.items.findIndex(it => market103ItemNutrient(it) !== c.nutrient); serveMarket103Item(idx); })()`);
check('間違えるとコンボが切れる', ev(`market103Rush.combo`) === 0);
check('間違えても売上は減らない', ev(`market103Rush.sales`) === s0 + 80);
ev(`updateMarket103Rush(1.0);`);
}

console.log('\n[戦闘中は時計が止まる]');
{
const t0 = ev(`market103Rush.timeLeft`);
ev(`window.battleState = {};`);
ev(`updateMarket103Rush(5.0);`);
check('戦闘中はラッシュの時計が止まる', ev(`market103Rush.timeLeft`) === t0, `${t0} -> ${ev(`market103Rush.timeLeft`)}`);
ev(`window.battleState = null;`);
}

console.log('\n[値引き交渉で客足アップ]');
{
ev(`market103Rush.served = 6; market103Rush.phase = 'feedback'; market103Rush.phaseTimer = 0.01;`);
ev(`updateMarket103Rush(0.1);`);
check('規定数さばくと値引き交渉の客(クイズ)が来る', ev(`!!market103Rush.quiz`),
ev(`JSON.stringify({ served: market103Rush.served, quiz: !!market103Rush.quiz })`));
check('クイズがモーダルに出る',
(document.getElementById('market-stall-box')?.textContent || '').includes('値引き交渉'));
ev(`(() => { const q = market103Rush.quiz; const idx = q.options.findIndex(o => o === q.correctAnswer); answerMarket103RushQuiz(idx); })()`);
check('正解で客足アップになる', ev(`market103Rush.crowdBoost === true && market103Rush.haggleUsed === true`));
ev(`updateMarket103Rush(1.2);`);
check('交渉のあとは通常の客に戻る', ev(`!market103Rush.quiz && !!market103Rush.current`));
}

console.log('\n[ラッシュの中断]');
{
ev(`closeMarketStallModal();`);
check('途中で閉じると中断になる(報酬なし)', ev(`market103Rush.state === 'idle'`),
ev(`String(market103Rush.state)`));
// 2026/12/16 追随(loop43): 屋台モーダルは0.18秒フェード後に畳むため、
// display:noneの確認と再操作は畳み終わりを待ってから行う。
await waitUntil('屋台モーダルが畳まれる', () => document.getElementById('market-stall-modal')?.style.display === 'none');
check('モーダルが閉じて入力が戻る',
document.getElementById('market-stall-modal')?.style.display === 'none' && ev(`window.dialogueOpen`) === false);
check('中断しても大窯の扉は開かない', ev(`market103GateBlocked()`) === true);
ev(`window.__dialogues = [];`);
pressZAndUpdate();
check('屋台から もう一度始められる', ev(`market103Rush.state === 'running'`),
ev(`String(market103Rush.state)`));
}

console.log('\n[時間切れで終了]');
{
ev(`market103Rush.sales = 4000; market103Rush.correct = 30; market103Rush.served = 34; market103Rush.bestCombo = 9;`);
const coins0 = ev(`coins`);
ev(`window.__dialogues = [];`);
ev(`market103Rush.timeLeft = 0.5; updateMarket103Rush(1.0);`);
check('ラッシュが終わった', ev(`market103Rush.state === 'done'`), ev(`String(market103Rush.state)`));
check('参加ボーナス300+ランクAボーナス150のコイン', ev(`coins`) === coins0 + 450, `${coins0} -> ${ev(`coins`)}`);
// 2026/12/16 追随(loop43): 終了時も0.18秒フェード後に畳むため待って確認する。
await waitUntil('屋台モーダルが畳まれる', () => document.getElementById('market-stall-modal')?.style.display === 'none');
check('モーダルが閉じて入力が戻る',
document.getElementById('market-stall-modal')?.style.display === 'none' && ev(`window.dialogueOpen`) === false);
check('結果の会話にランクが出る', dialogueTexts().some(t => t.includes('ランク')),
JSON.stringify(dialogueTexts()));
check('ベスト売上がセーブ状態に残る', ev(`eventGardenProgress.marketBestScore`) === 4000,
ev(`String(eventGardenProgress.marketBestScore)`));
check('ガイドが「屋台ラッシュ完了」に変わる', guideText().includes('屋台ラッシュ完了'), guideText());
check('終了後は大窯の扉が開く', ev(`market103GateBlocked()`) === false);
}

console.log('\n[ラッシュ後の屋台は買い物ができる]');
ev(`(() => { const s = marketStallInteract; player.position.set(s.x, 0, s.z); })()`);
pressZAndUpdate();
await waitUntil('屋台の買い物モーダルが開く', () => document.getElementById('market-stall-modal')?.style.display === 'flex');
check('屋台の買い物モーダルが開く',
document.getElementById('market-stall-modal')?.style.display === 'flex'
&& (document.getElementById('market-stall-box')?.textContent || '').includes('市場の屋台'),
document.getElementById('market-stall-box')?.textContent?.slice(0, 60));
ev(`closeMarketStallModal();`);

console.log('\n[103 ボスの間とクリア処理]');
ev(`setupLateStageBossArena(103);`);
await waitUntil('ボスの間に入る', `currentMapMode === 'bossArena'`);
check('ボスの間に入る', ev(`currentMapMode === 'bossArena'`), ev(`String(currentMapMode)`));
check('ボスはねむたげフランスパン元帥', ev(`enemies.some(e => e.isBoss && e.type.name === 'ねむたげフランスパン元帥')`),
ev(`JSON.stringify(enemies.map(e => e.type.name))`));
const clears103 = ev(`eventGardenProgress.marketClears`);
ev(`window.__next103 = 0; runEventMarketFinale(() => { window.__next103++; });`);
await waitUntil('103: クリア処理が呼ばれる', `window.__next103 >= 1`);
check('103: クリア処理(next)が1回呼ばれる', ev(`window.__next103 === 1`));
check('103: 市場のクリア回数が増える', ev(`eventGardenProgress.marketClears`) === clears103 + 1);
check('103: マカロンの精が仲間になる', ev(`pendingRecruits.some(r => r.fighter && r.fighter.name === 'マカロンの精')`));

console.log('\n[104 フロアへの入場]');
ev(`setupStage104Floor1();`);
await waitUntil('ステージ104のフロアに入る', `currentStageNo === 104 && currentMapMode === 'stage'`);
check('ステージ104のフロアに入る', ev(`currentStageNo === 104 && currentMapMode === 'stage'`),
ev(`JSON.stringify({ s: currentStageNo, m: currentMapMode })`));
check('重力の渦が3つ以上ある', ev(`lateStageDriftZones.length >= 3`), ev(`String(lateStageDriftZones.length)`));
check('カプセルは渦の数+2個ある', ev(`station104Capsules.length === station104Run.total && station104Run.total === lateStageDriftZones.length + 2`),
ev(`JSON.stringify({ caps: station104Capsules.length, total: station104Run.total, zones: lateStageDriftZones.length })`));
check('規定数は最大5つ', ev(`station104Run.goal === Math.min(5, station104Run.total)`),
ev(`String(station104Run.goal)`));
check('管制コンソールが置かれている', ev(`station104ConsoleInteract !== null && lateStageInteractables.includes(station104ConsoleInteract)`));
check('カプセル集め前は管制室の扉が開かない', ev(`station104GateBlocked()`) === true);
ev(`window.__dialogues = [];`);

console.log('\n[計測前はカプセルを開けられない]');
ev(`(() => { const c = station104Capsules[0]; player.position.set(c.x, 0, c.z); })()`);
pressZAndUpdate();
check('計測前はカプセルが開かない', ev(`station104Capsules[0].taken === false && station104Run.collected === 0`),
ev(`JSON.stringify({ taken: station104Capsules[0].taken, n: station104Run.collected })`));

console.log('\n[コンソールで計測開始]');
ev(`station104ConsoleInteract.onUse();`);
check('開始の会話が出た', dialogueTexts().some(t => t.includes('回収をはじめます')),
JSON.stringify(dialogueTexts()));
check('計測が始まった', ev(`station104Run.state === 'running' && station104Run.timeLeft > 230`),
ev(`JSON.stringify({ s: station104Run.state, t: station104Run.timeLeft })`));
check('ガイドに残り時間と収集数が出る', guideText().includes('カプセル集め！'), guideText());
check('計測中も管制室の扉は開かない', ev(`station104GateBlocked()`) === true);
ev(`window.__dialogues = [];`);

console.log('\n[カプセルを集める]');
{
const coins0 = ev(`coins`);
const goal = ev(`station104Run.goal`);
let collectedOk = true;
for (let i = 0; i < goal; i++) {
ev(`(() => { const c = station104Capsules.find(x => !x.taken); player.position.set(c.x, 0, c.z); })()`);
pressZAndUpdate();
if (ev(`station104Run.collected`) !== i + 1) { collectedOk = false; break; }
}
check('規定数まで1つずつ集められる', collectedOk, ev(`String(station104Run.collected)`));
check('カプセル1つにつきコイン+80', ev(`coins`) === coins0 + 80 * goal, `${coins0} -> ${ev(`coins`)}`);
check('規定数で集め終わる', ev(`station104Run.state === 'done'`), ev(`String(station104Run.state)`));
check('ベストタイムがセーブ状態に残る', ev(`eventGardenProgress.stationBestCapsuleTime`) > 0,
ev(`String(eventGardenProgress.stationBestCapsuleTime)`));
check('ガイドが「管制室が開いた」に変わる', guideText().includes('管制室が開いた'), guideText());
check('完了後は管制室の扉が開く', ev(`station104GateBlocked()`) === false);
}

console.log('\n[時間切れでも集めた分は残る]');
ev(`setupStage104Floor1();`);
await waitUntil('ステージ104のフロアに再入場する', `currentStageNo === 104 && currentMapMode === 'stage' && station104ConsoleInteract !== null`);
ev(`station104ConsoleInteract.onUse();`);
check('再入場で計測を始め直せる', ev(`station104Run.state === 'running'`), ev(`String(station104Run.state)`));
ev(`(() => { const c = station104Capsules[0]; player.position.set(c.x, 0, c.z); })()`);
pressZAndUpdate();
check('1つ集められる', ev(`station104Run.collected`) === 1, ev(`String(station104Run.collected)`));
ev(`station104Run.timeLeft = 0.1; updateStation104Capsules(0.2);`);
check('時間切れで計測が止まる(未完了に戻る)', ev(`station104Run.state === 'idle'`), ev(`String(station104Run.state)`));
check('集めたカプセルは残る', ev(`station104Run.collected`) === 1 && ev(`station104Capsules[0].taken`));
check('コンソールで再計測できる状態に戻る', ev(`station104ConsoleInteract.done === false`));
ev(`station104ConsoleInteract.onUse();`);
check('再計測が始まる', ev(`station104Run.state === 'running' && station104Run.attempts === 2`),
ev(`JSON.stringify({ s: station104Run.state, a: station104Run.attempts })`));

console.log('\n[104 ボスの間とクリア処理]');
ev(`setupLateStageBossArena(104);`);
await waitUntil('ボスの間に入る', `currentMapMode === 'bossArena'`);
check('ボスは冷凍庫の番人', ev(`enemies.some(e => e.isBoss && e.type.name === '冷凍庫の番人')`),
ev(`JSON.stringify(enemies.map(e => e.type.name))`));
const clears104 = ev(`eventGardenProgress.stationClears`);
ev(`window.__next104 = 0; runEventSpaceStationFinale(() => { window.__next104++; });`);
await waitUntil('104: クリア処理が呼ばれる', `window.__next104 >= 1`);
check('104: クリア処理(next)が1回呼ばれる', ev(`window.__next104 === 1`));
check('104: ステーションのクリア回数が増える', ev(`eventGardenProgress.stationClears`) === clears104 + 1);
check('104: シャーベットの精が仲間になる', ev(`pendingRecruits.some(r => r.fighter && r.fighter.name === 'シャーベットの精')`));

console.log('\n[旧セーブ互換]');
{
ev(`restoreEventGardenSaveState({ marketClears: 2, stationClears: 3 });`);
check('旧セーブ(記録フィールド無し)は 0 で復元される',
ev(`eventGardenProgress.marketBestScore`) === 0 && ev(`eventGardenProgress.stationBestCapsuleTime`) === 0
&& ev(`eventGardenProgress.marketClears`) === 2 && ev(`eventGardenProgress.stationClears`) === 3,
ev(`JSON.stringify({ m: eventGardenProgress.marketBestScore, t: eventGardenProgress.stationBestCapsuleTime })`));
ev(`restoreEventGardenSaveState({ marketBestScore: 4321, stationBestCapsuleTime: 150 });`);
check('記録は往復で保たれる',
ev(`getEventGardenSaveState().marketBestScore`) === 4321 && ev(`getEventGardenSaveState().stationBestCapsuleTime`) === 150);
const rec = ev(`recordMarketRushResult(3000)`);
check('低い売上ではベストは更新されない', rec.best === 4321 && rec.isNewBest === false, JSON.stringify(rec));
const rec2 = ev(`recordStationCapsuleResult(200)`);
check('遅いタイムではベストは更新されない', rec2.best === 150 && rec2.isNewBest === false, JSON.stringify(rec2));
const rec3 = ev(`recordStationCapsuleResult(120)`);
check('速いタイムでベストが更新される', rec3.best === 120 && rec3.isNewBest === true, JSON.stringify(rec3));
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
} catch (err) {
console.error('テスト実行中にエラー:', err);
process.exit(1);
}
})();
