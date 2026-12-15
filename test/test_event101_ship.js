/*
イベント101「カビた難破船」作り替えの回帰テスト (2026/12/04 追加)

承認済み設計案で作り替えた難破船(ステージ101)を、test_e2e_lategame.js と
同じ jsdom 環境にゲーム全本を読み込んで通しで確認する:

敵データ(役割分担・船長の必殺技「カビの大砲」)
→ setupStage101Floor1 で手作り3エリア(甲板/船室/宝物庫)に入る
→ 甲板の配置(見張り2・砲手2・海賊1)と船室の配置(海賊2・見張り1)
→ 大砲Bで甲板の敵を1体倒す(扉の条件に数えられる)
→ 甲板の敵を合計3体倒すと船室の扉が開く
→ 宝物庫の「船長の宝箱」(初回: まんたんぐすり+実り)
→ 被ダメージの記録(周回ランク用)
→ クリア処理(章報酬+ランク報酬+ブルーチーズの精の加入)
→ ボスの間(カビカビ船長)
→ 船長モデルの生成(旧ハブ「船長の影」は2026/12/07オアシス削除で廃止)

描画はモック、戦闘そのものは行わない(構造と状態遷移のテスト)。
エンカウントは猶予時間を延ばして止め、敵の撃破は alive=false で再現する
(戦闘で倒す/捕獲する/大砲で倒す、どれも最終的に alive=false になるため)。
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

console.log(`[event101-ship] ${legacyScripts.length}本のスクリプトを読み込んで、難破船の作り替えを通しで確認します...\n`);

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

const windowErrors = [];
window.addEventListener('error', (event) => {
windowErrors.push(String(event.message || event.error || ''));
});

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
/** Zキーを押した状態で101の更新を1フレーム回す(調べものの実行)。
 * クールダウン(900ms)は「押し直し」を再現するため毎回リセットする */
function pressZAndUpdate() {
ev(`ship101InteractCooldownUntil = 0;`);
ev(`window.keys['z'] = true;`);
ev(`updateLateStageEventMechanic(0.016);`);
ev(`window.keys['z'] = false;`);
}

(async () => {
try {
check('スクリプトが全て読み込める', loadErrors.length === 0, loadErrors.join(' / '));
// 起動タイマーの完了を固定300msで待たず、必要な状態がそろうまで待つ
await waitUntil('起動状態がそろう', `typeof SFX !== 'undefined' && typeof storyFlags !== 'undefined' && typeof ENEMY_TYPES !== 'undefined'`);
// jsdomのAudioContextモックは不完全で効果音でエラーになるため無音にする(E2Eテストと同じ流儀)
ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);

// 導入とフィナーレの会話は「見た」扱いにして即完了させる。構造テスト中はエンカウントさせない。
ev(`storyFlags.stage101FloorIntro = true; storyFlags.stage101FinalVictory = true;`);
ev(`encounterGraceUntil = performance.now() + 600000;`);
ev(`window.__toasts = []; window.showToast = (m) => { window.__toasts.push(String(m));};`);

console.log('\n[敵データと役割分担]');
check('船長の必殺技は「カビの大砲」(名前・モーション)', ev(`ENEMY_TYPES[59].ultimateName === 'カビの大砲' && ENEMY_TYPES[59].ultimateMotion === 'cannon'`));
check('大砲の武器設定がある(style=smash)', ev(`!!window.ULTIMATE_WEAPON_CONFIGS && window.ULTIMATE_WEAPON_CONFIGS.cannon && window.ULTIMATE_WEAPON_CONFIGS.cannon.style === 'smash'`));
check('船長の基礎数値は不変(HP360・攻撃34・捕獲しにくさ)', ev(`ENEMY_TYPES[59].baseHp === 360 && ENEMY_TYPES[59].atk === 34 && ENEMY_TYPES[59].catchMod === 0.45`));
check('砲手は範囲攻撃役(全体攻撃の確率が専用に高い)', ev(`ENEMY_TYPES[57].mobUltimateChance === 0.22`));
check('見張りは先制役(行動順ボーナス)', ev(`ENEMY_TYPES[58].speedBonus === 14`));
check('海賊は標準役(専用特性なし)', ev(`ENEMY_TYPES[56].mobUltimateChance === undefined && ENEMY_TYPES[56].speedBonus === undefined`));
check('ランク判定: S(撃破8・被ダメ400)', ev(`window.computeShip101Rank(8, 400) === 'S' && window.computeShip101Rank(9, 0) === 'S'`));
check('ランク判定: A(撃破5・被ダメ900)', ev(`window.computeShip101Rank(5, 900) === 'A' && window.computeShip101Rank(8, 401) === 'A'`));
check('ランク判定: B(それ以外)', ev(`window.computeShip101Rank(4, 0) === 'B' && window.computeShip101Rank(8, 5000) === 'B'`));

console.log('\n[船内への入場と3エリアの配置]');
ev(`setupStage101Floor1();`);
await waitUntil('ステージ101のフロアに入る', `currentStageNo === 101 && currentMapMode === 'stage'`);
check('ステージ101のフロアに入る', ev(`currentStageNo === 101 && currentMapMode === 'stage'`), ev(`JSON.stringify({ s: currentStageNo, m: currentMapMode})`));
check('プレイヤーは甲板の入口(南)から', ev(`Math.abs(player.position.z - 29) < 0.01 && Math.abs(player.position.x) < 0.01`), ev(`JSON.stringify(player.position)`));
const areas = ev(`ship101Tracked.map(t => t.area + ':' + t.ref.type.name).sort()`);
check('敵は8体、エリアごとに役割が分かれている',
JSON.stringify(areas) === JSON.stringify(['cabin:カビケーキ調理長', 'cabin:カビハム見張り', 'cabin:カビパン海賊', 'deck:カビきのこ航海士', 'deck:カビみかん砲手', 'deck:カビもち甲板員', 'deck:カビハム見張り', 'deck:カビパン海賊'].sort()),
JSON.stringify(areas));
check('大波の安全地帯が3つ登録される(マスト2本+荷物台)', ev(`lateStageDriftZones.length === 3 && lateStageDriftZones.every(z => typeof z.r === 'number')`));
check('対決の入口(ボスゲート)は船長への挑戦になっている', ev(`!!bossGate && bossGate.label.includes('カビカビ船長')`), ev(`bossGate && bossGate.label`));
check('周回トラッキングが始まっている', ev(`ship101Run.active === true && ship101Run.defeats === 0`));
check('船室の扉は閉じている', ev(`ship101DoorHandle!== null && ship101DoorOpen === false`));

console.log('\n[大砲B: 遠くの敵を倒す]');
ev(`player.position.set(5, 0, 27.5);`);
pressZAndUpdate();
// 撃破の集計は次のフレームの更新で数える(戦闘を終えて戻った直後に数えるのと同じ)
ev(`updateLateStageEventMechanic(0.016);`);
check('大砲で甲板の敵を1体倒した(撃破に数えられる)', ev(`ship101Run.defeats === 1`), ev(`String(ship101Run.defeats)`));
check('扉はまだ開かない(あと2体)', ev(`ship101DoorOpen === false`));

console.log('\n[甲板の敵を倒して船室の扉が開く]');
ev(`ship101Tracked.filter(t => t.area === 'deck' && t.ref.alive).slice(0, 2).forEach(t => { t.ref.alive = false;});`);
ev(`updateLateStageEventMechanic(0.016);`);
check('甲板の撃破が合計3体になった', ev(`ship101Run.defeats === 3`), ev(`String(ship101Run.defeats)`));
check('船室の扉が開いた', ev(`ship101DoorOpen === true && ship101DoorHandle === null`));
check('案内が「船室が開いた」に変わる', (document.getElementById('stage-guide-hint')?.textContent || '').includes('船室が開いた'),
document.getElementById('stage-guide-hint')?.textContent);

console.log('\n[船長の宝箱(初回の中身)]');
const potionBefore = ev(`consumables.potionMax`);
ev(`player.position.set(7, 0, -23);`);
pressZAndUpdate();
check('宝箱が開いた', ev(`ship101Run.chestOpened === true`));
check('初回の中身: まんたんぐすり+1', ev(`consumables.potionMax`) === potionBefore + 1, `${potionBefore} -> ${ev(`consumables.potionMax`)}`);

console.log('\n[被ダメージの記録(ランク用)]');
const hp0 = ev(`getAllFighters()[0].hp`);
ev(`window.ship101TrackBattleStart();`);
ev(`getAllFighters()[0].hp = Math.max(0, getAllFighters()[0].hp - 30);`);
ev(`window.ship101TrackBattleEnd();`);
check('戦闘で失ったHPが加算される', ev(`ship101Run.damageTaken === 30`), ev(`String(ship101Run.damageTaken)`));
ev(`getAllFighters()[0].hp = ${hp0};`);

console.log('\n[クリア処理: 章報酬+ランク報酬+仲間]');
const coinsBefore = ev(`coins`);
const clearsBefore = ev(`eventGardenProgress.wreckClears`);
const scaled1200 = ev(`typeof window.scaleCoinReward === 'function'? window.scaleCoinReward(1200): 1200`);
ev(`window.__next = 0; runEventWreckFinale(() => { window.__next++;});`);
await waitUntil('クリア処理が呼ばれる', `window.__next >= 1`);
check('クリア処理(next)が1回呼ばれる', ev(`window.__next === 1`));
check('難破船のクリア回数が増える', ev(`eventGardenProgress.wreckClears`) === clearsBefore + 1);
check('章報酬(1200G換算)+ランクB報酬(150G)が入る', ev(`coins`) === coinsBefore + scaled1200 + 150,
`${coinsBefore} -> ${ev(`coins`)} (期待 +${scaled1200 + 150})`);
check('ブルーチーズの精が仲間になる', ev(`pendingRecruits.some(r => r.fighter && r.fighter.name === 'ブルーチーズの精')`));
check('宝箱は二重に渡らない(開けた分だけ)', ev(`consumables.potionMax`) === potionBefore + 1);
check('ランクのトーストが出る', ev(`window.__toasts.some(t => t.includes('難破船ランク'))`), ev(`window.__toasts.join(' | ')`));

console.log('\n[ボスの間]');
ev(`setupLateStageBossArena(101);`);
await waitUntil('ボスの間に入る', `currentMapMode === 'bossArena'`);
check('ボスの間に入る', ev(`currentMapMode === 'bossArena'`), ev(`String(currentMapMode)`));
check('ボスはカビカビ船長', ev(`enemies.some(e => e.isBoss && e.type.name === 'カビカビ船長')`));

console.log('\n[船長モデルとカビ系の捕獲不可]');
// 2026/12/07 オアシス削除: 旧ハブの「船長の影」(buildEventGardenBoss)と
// 海賊の色替え(applyEventGardenFoeTint)は廃止。船長モデル自体は残る。
const bossInfo = ev(`(() => {
const g = ENEMY_TYPES[59].build();
const modelBox = new THREE.Box3().setFromObject(g);
let meshes = 0; g.traverse(o => { if (o.isMesh) meshes++;});
return { h: modelBox.max.y - modelBox.min.y, meshes};
})()`);
check('カビカビ船長のモデルが生成できる(高さ約2.4・メッシュ多数)', bossInfo.h > 2.0 && bossInfo.h < 3.0 && bossInfo.meshes >= 20, JSON.stringify(bossInfo));
check('オアシスのハブ関数が残っていない', ev(`typeof buildEventGardenBoss === 'undefined' && typeof applyEventGardenFoeTint === 'undefined'`));
check('カビ系(56〜59)は捕獲不可のまま', ev(`[56,57,58,59].every(i => ENEMY_TYPES[i].uncatchable === true)`));

const fatalErrors = windowErrors.filter(e =>!/AudioContext|autoplay/i.test(e));
check('実行時エラーが出ていない', fatalErrors.length === 0, fatalErrors.slice(0, 3).join(' / '));
} catch (e) {
failed++;
console.log(' [FAIL] 例外: ' + (e && e.stack || e));
}
console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed? 1: 0);
})();
