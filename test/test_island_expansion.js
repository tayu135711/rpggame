/*
  島の拡張D (2026/12/03 追加、zip cx) の回帰テスト
  ムキムキマンに2000G払って島を広げる(半径14.5、じゆう配置上限25→30、
  固定スポットdecoD1〜D3を追加)。E・Fは今回やらない。
  既存のステージ進行の半径(A/B/C)とデコレの仕組みを壊さないことを確認する。
  2026/12/03 変更(cz・デコレ刷新): じゆう配置の基本上限が20→25に増えたため、
  拡張なし25・拡張Dあり30に更新。
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const config = read('js/config.ts');
const deco = read('js/island-decoration.ts');
const scene = read('js/island-scene.ts');
const story = read('js/story.ts');
const save = read('js/save.ts');
const pkg = read('package.json');
const style = read('css/style.css');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const num = (re, text) => { const m = text.match(re); if (!m) throw new Error('not found: ' + re); return parseFloat(m[1]); };
const near = (a, b) => Math.abs(a - b) < 1e-9;

// 波括弧の対応を数えて関数全体を抜き出す(ネストしたブロックにも対応)
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const brace = src.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('unbalanced braces: ' + name);
}

console.log('\n[island-expansion] 拡張Dの定数');
check('拡張Dの値段が2000G', num(/const ISLAND_EXPANSION_D_PRICE\s*=\s*([\d.]+)/, config) === 2000);
check('拡張Dの解放条件がステージ3クリア後(2026/12/03変更: 8→3)', num(/const ISLAND_EXPANSION_D_UNLOCK_CLEARED\s*=\s*([\d.]+)/, config) === 3);
check('拡張Dの半径ボーナスが1.1(13.4+1.1=14.5)', num(/const ISLAND_EXPANSION_RADIUS_BONUS_D\s*=\s*([\d.]+)/, config) === 1.1);
check('拡張Dで増えるじゆう配置の上限が+5', num(/const FREE_DECORATION_MAX_EXPANSION_D_BONUS\s*=\s*([\d.]+)/, config) === 5);
check('拡張Dの定数がconfig.tsに1回だけ定義されている(重複constは読み込み時例外になる)',
  (config.match(/const ISLAND_EXPANSION_D_PRICE\s*=/g) || []).length === 1
  && (config.match(/const FREE_DECORATION_MAX_EXPANSION_D_BONUS\s*=/g) || []).length === 1);
check('じゆう配置上限のボーナス定数はisland-decoration.ts側に重複定義していない',
  !(deco.match(/const FREE_DECORATION_MAX_EXPANSION_D_BONUS\s*=/g) || []).length);

// ---- config.ts の半径・レベル関数を vm で実行する ----
const ctx = {
  window: null, console, performance,
  STAGES: [],
  coins: 0,
  storyFlags: { seenMukimukiIntro: true },
  STORY: {
    mukimukiExpansionOffer: [{ name: 'ムキムキマン', text: '案内1' }, { name: 'ムキムキマン', text: '案内2' }],
    mukimukiExpansionBuilding: [{ name: 'ムキムキマン', text: '工事1' }],
    mukimukiExpansionDone: [{ name: 'ムキムキマン', text: '完成1' }],
  },
  showDialogue: null, showDialogueOnce: null,
  getMukimukiIntroLines: () => null,
  getMukimukiLines: () => [{ name: 'ムキムキマン', text: '日常会話' }],
  openConfirmDialog: null, showToast: null, refreshIslandBoundary: null, saveGame: null, updateStageSelectHud: null,
};
ctx.window = ctx;
const calls = { dialogue: [], confirm: [], toast: [], boundary: [], save: [], hud: 0 };
ctx.showDialogue = (lines, onComplete) => { calls.dialogue.push(lines); (calls.dialogueDone = calls.dialogueDone || []).push(onComplete || null); const arr = Array.isArray(lines) ? lines : [lines]; if (!arr.some((l) => l && l.choice) && typeof onComplete === 'function') onComplete(); };
function chooseErrand(label) {
  for (let i = calls.dialogue.length - 1; i >= 0; i--) {
    const arr = Array.isArray(calls.dialogue[i]) ? calls.dialogue[i] : [calls.dialogue[i]];
    const ch = arr.find((l) => l && l.choice);
    if (ch) { const entry = ch.choice.find((c) => c.label === label); if (entry && entry.onChoose) entry.onChoose(); const done = (calls.dialogueDone || [])[i]; if (done) done(); return true; }
  }
  return false;
}
ctx.showDialogueOnce = (flag, lines) => { calls.dialogue.push(lines); };
ctx.openConfirmDialog = (opts) => { calls.confirm.push(opts); };
ctx.showToast = (msg) => { calls.toast.push(msg); };
ctx.refreshIslandBoundary = (oldR) => { calls.boundary.push(oldR); };
ctx.saveGame = (showMsg) => { calls.save.push(showMsg); };
ctx.updateStageSelectHud = () => { calls.hud++; };
vm.createContext(ctx);
function run(code) { vm.runInContext(transformSync('snippet.ts', code).code, ctx); }
[
  'ISLAND_RADIUS_PHASE_A', 'ISLAND_RADIUS_PHASE_B', 'ISLAND_RADIUS_PHASE_C',
  'ISLAND_GROWTH_MILESTONE_B', 'ISLAND_GROWTH_MILESTONE_C',
  'ISLAND_EXPANSION_D_PRICE', 'ISLAND_EXPANSION_D_UNLOCK_CLEARED',
  'ISLAND_EXPANSION_RADIUS_BONUS_D', 'FREE_DECORATION_MAX_EXPANSION_D_BONUS',
].forEach((name) => {
  const m = config.match(new RegExp('const ' + name + ' = ([^;]+);'));
  if (!m) throw new Error('const not found: ' + name);
  run('const ' + name + ' = ' + m[1] + ';');
});
run('var islandExpansionLevel = 0;');
['getIslandGrowthStageCount', 'getCurrentIslandRadius', 'getIslandExpansionLevel',
  'setIslandExpansionLevel', 'getIslandExpansionRadiusBonus',
  'isIslandExpansionDAvailable', 'isIslandExpansionDPurchased',
].forEach((fn) => run(extractFunction(config, fn)));
run('let mukimukiHammeringUntil = 0;');
['startMukimukiHammering', 'talkToMukimukiMan', 'showMukimukiErrandMenu', 'offerExpansionIfAvailable', 'hasPurchasableIslandExpansion', 'showMukimukiExpansionOffer', 'buyIslandExpansionD',
].forEach((fn) => run(extractFunction(scene, fn)));

function setCleared(n) { ctx.STAGES = Array.from({ length: 16 }, (_, i) => ({ unlocked: i < n + 1 })); }
function resetFlow() {
  calls.dialogue = []; calls.dialogueDone = []; calls.confirm = []; calls.toast = []; calls.boundary = []; calls.save = []; calls.hud = 0;
  ctx.coins = 0;
  vm.runInContext('setIslandExpansionLevel(0);', ctx);
}
const radiusAt = (cleared, level) => {
  setCleared(cleared);
  vm.runInContext('setIslandExpansionLevel(' + level + ');', ctx);
  return vm.runInContext('getCurrentIslandRadius();', ctx);
};

console.log('\n[island-expansion] 既存のステージ進行の半径が変わっていない(有料ボーナスなし)');
check('クリア0で半径8.5(フェーズA)', near(radiusAt(0, 0), 8.5), `実際: ${radiusAt(0, 0)}`);
check('クリア7で半径11.0(フェーズB)', near(radiusAt(7, 0), 11.0), `実際: ${radiusAt(7, 0)}`);
check('クリア8で半径11.48(線形補間)', near(radiusAt(8, 0), 11.48), `実際: ${radiusAt(8, 0)}`);
check('クリア10で半径12.44(線形補間)', near(radiusAt(10, 0), 12.44), `実際: ${radiusAt(10, 0)}`);
check('クリア12で半径13.4(フェーズC)', near(radiusAt(12, 0), 13.4), `実際: ${radiusAt(12, 0)}`);

console.log('\n[island-expansion] 拡張Dの半径ボーナス(ステージ進行の半径と別加算)');
check('拡張レベル0のボーナスは0', vm.runInContext('setIslandExpansionLevel(0); getIslandExpansionRadiusBonus();', ctx) === 0);
check('拡張レベル1のボーナスは1.1', vm.runInContext('setIslandExpansionLevel(1); getIslandExpansionRadiusBonus();', ctx) === 1.1);
check('クリア12＋拡張Dで半径14.5', near(radiusAt(12, 1), 14.5), `実際: ${radiusAt(12, 1)}`);
check('クリア8＋拡張Dで半径12.58(11.48+1.1)', near(radiusAt(8, 1), 12.58), `実際: ${radiusAt(8, 1)}`);
check('クリア0＋拡張Dでも+1.1だけ(9.6)', near(radiusAt(0, 1), 9.6), `実際: ${radiusAt(0, 1)}`);
check('拡張レベルは0〜3に丸められる(99→3、-1→0)',
  vm.runInContext('setIslandExpansionLevel(99); getIslandExpansionLevel();', ctx) === 3
  && vm.runInContext('setIslandExpansionLevel(-1); getIslandExpansionLevel();', ctx) === 0);
check('拡張Dの解放条件: クリア2では未解放、クリア3で解放(2026/12/03変更: 8→3)',
  (setCleared(2), vm.runInContext('isIslandExpansionDAvailable();', ctx) === false)
  && (setCleared(3), vm.runInContext('isIslandExpansionDAvailable();', ctx) === true));
check('購入済みフラグ: レベル0は未購入、レベル1は購入済み',
  vm.runInContext('setIslandExpansionLevel(0); isIslandExpansionDPurchased();', ctx) === false
  && vm.runInContext('setIslandExpansionLevel(1); isIslandExpansionDPurchased();', ctx) === true);

// ---- じゆう配置の上限 ----
const ctx2 = { window: null, console };
ctx2.window = ctx2;
vm.createContext(ctx2);
let level2 = 0;
ctx2.getIslandExpansionLevel = () => level2;
function run2(code) { vm.runInContext(transformSync('snippet.ts', code).code, ctx2); }
run2('const FREE_DECORATION_MAX = ' + num(/const FREE_DECORATION_MAX\s*=\s*([\d.]+)/, deco) + ';');
run2('const FREE_DECORATION_MAX_EXPANSION_D_BONUS = ' + num(/const FREE_DECORATION_MAX_EXPANSION_D_BONUS\s*=\s*([\d.]+)/, config) + ';');
run2(extractFunction(deco, 'getFreeDecorationMax'));
run2('const DECORATION_UNLOCK_MILESTONE_B = ' + num(/const DECORATION_UNLOCK_MILESTONE_B\s*=\s*([\d.]+)/, config) + ';');
run2('const DECORATION_UNLOCK_MILESTONE_C = ' + num(/const ISLAND_GROWTH_MILESTONE_C\s*=\s*([\d.]+)/, config) + ';');
run2(extractFunction(deco, 'isPhaseReached'));

console.log('\n[island-expansion] じゆう配置の上限と固定スポットの解放');
check('じゆう配置の上限: 拡張なし25、拡張Dあり30',
  (level2 = 0, vm.runInContext('getFreeDecorationMax();', ctx2) === 25)
  && (level2 = 1, vm.runInContext('getFreeDecorationMax();', ctx2) === 30));
check('基本の上限25そのものは変わっていない', num(/const FREE_DECORATION_MAX\s*=\s*([\d.]+)/, deco) === 25);
check('isPhaseReached: Bはステージ1クリア、Cはステージ12クリアで解放',
  vm.runInContext("isPhaseReached('B', 1);", ctx2) === true
  && vm.runInContext("isPhaseReached('C', 11);", ctx2) === false
  && vm.runInContext("isPhaseReached('C', 12);", ctx2) === true);
check("isPhaseReached: 'D' はステージ進行ではなく拡張Dの購入で解放",
  (level2 = 0, vm.runInContext("isPhaseReached('D', 12);", ctx2) === false)
  && (level2 = 1, vm.runInContext("isPhaseReached('D', 0);", ctx2) === true));

// ---- 固定スポット decoD1〜D3 の配置 ----
const slotRe = /\{ id: '(deco\w+)', \.\.\.slotPos\((\d+), ([\d.]+)\),\s+minPhase: '(\w+)'/g;
const slots = [...deco.matchAll(slotRe)].map((m) => {
  const deg = Number(m[2]), r = Number(m[3]);
  const rad = deg * Math.PI / 180;
  return { id: m[1], deg, r, phase: m[4], x: Math.sin(rad) * r, z: Math.cos(rad) * r };
});
const dSlots = slots.filter((s) => s.phase === 'D');
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

console.log('\n[island-expansion] 固定スポット decoD1〜D3');
check('固定スポットは16か所(従来の7か所＋拡張Dの3か所＋拡張E・Fの6か所)', slots.length === 16, `実際: ${slots.length}か所`);
check('拡張Dのスポットが3か所(decoD1〜D3)', dSlots.length === 3
  && ['decoD1', 'decoD2', 'decoD3'].every((id) => dSlots.some((s) => s.id === id)),
  dSlots.map((s) => s.id).join(', '));
check('拡張Dのスポットはすべて外周(半径13.9)にある', dSlots.every((s) => near(s.r, 13.9)));
check('拡張Dのスポットは新しい外周リングにある(旧フェーズCの13.4より外、拡張後の14.5より内)',
  dSlots.every((s) => Math.hypot(s.x, s.z) > 13.4 && Math.hypot(s.x, s.z) < 14.5));
check('拡張Dのスポットは境界岩のあき(港190〜216°・釣り桟橋300〜326°)に入っていない',
  dSlots.every((s) => !(s.deg >= 190 && s.deg <= 216) && !(s.deg >= 300 && s.deg <= 326)),
  dSlots.map((s) => `${s.id}:${s.deg}°`).join(', '));
check('固定スポット同士は3.0以上離れている(既存の最小間隔はdecoB4-decoC3の3.09)',
  slots.every((a, i) => slots.every((b, j) => i >= j || dist2(a, b) >= 3.0)),
  (() => {
    let min = Infinity, pair = '';
    slots.forEach((a, i) => slots.forEach((b, j) => {
      if (i < j && dist2(a, b) < min) { min = dist2(a, b); pair = `${a.id}-${b.id}`; }
    }));
    return `最小: ${pair} ${min.toFixed(2)}`;
  })());
// 建物・ランドマークとの距離(島の採集ポイントのテストと同じ基準3.2)
const num2 = (re, text) => { const m = text.match(re); if (!m) throw new Error('not found: ' + re); return parseFloat(m[1]); };
const fixedPoints = [
  ['港', num2(/const PORT_POS\s*=\s*\{\s*x:\s*(-?[\d.]+)/, scene), num2(/const PORT_POS\s*=\s*\{[^}]*z:\s*(-?[\d.]+)/, scene)],
  ['畑の丘', 7.0, 1.2],
  ['見晴らし台(270°)', Math.sin(270 * Math.PI / 180) * 12.8, Math.cos(270 * Math.PI / 180) * 12.8],
  ['感謝の広場(0°)', 0, 12.6],
  ['タケオ', num2(/const TAKEO_POS\s*=\s*\{\s*x:\s*(-?[\d.]+)/, scene), num2(/const TAKEO_POS\s*=\s*\{[^}]*z:\s*(-?[\d.]+)/, scene)],
  ['ムキムキマン', num2(/const MUKIMUKI_POS\s*=\s*\{\s*x:\s*(-?[\d.]+)/, scene), num2(/const MUKIMUKI_POS\s*=\s*\{[^}]*z:\s*(-?[\d.]+)/, scene)],
];
check('拡張Dのスポットは建物・ランドマークから3.2以上離れている',
  dSlots.every((s) => fixedPoints.every(([name, fx, fz]) => Math.hypot(s.x - fx, s.z - fz) >= 3.2)),
  dSlots.flatMap((s) => fixedPoints.map(([name, fx, fz]) => `${s.id}-${name}:${Math.hypot(s.x - fx, s.z - fz).toFixed(2)}`)).filter((t) => parseFloat(t.split(':')[1]) < 3.2).join(', '));

// ---- ムキムキマンの案内と購入フロー(vm) ----
console.log('\n[island-expansion] ムキムキマンの案内と購入フロー');
resetFlow();
setCleared(8);
ctx.coins = 2500;
vm.runInContext('talkToMukimukiMan();', ctx);
check('話しかけると用件メニューが出て、拡張の提案はまだ出ない',
  calls.dialogue.length === 1
  && calls.dialogue[0].some((l) => l.choice && l.choice.some((c) => c.label === '島を広げる'))
  && !calls.dialogue.includes(ctx.STORY.mukimukiExpansionOffer),
  `dialogue回数: ${calls.dialogue.length}`);
chooseErrand('島を広げる');
check('「島を広げる」を選ぶと拡張の案内のセリフが出る',
  calls.dialogue.includes(ctx.STORY.mukimukiExpansionOffer),
  `dialogue回数: ${calls.dialogue.length}`);
check('案内のあと確認ダイアログが出て、価格2000Gと所持金2500Gが文面に入る',
  calls.confirm.length === 1
  && calls.confirm[0].message.includes('2000')
  && calls.confirm[0].message.includes('2500')
  && calls.confirm[0].yesLabel === '広げる'
  && calls.confirm[0].noLabel === 'やめる',
  calls.confirm[0] ? calls.confirm[0].message : 'ダイアログなし');
calls.confirm[0].onYes();
check('「広げる」を選ぶとコインが2000引かれて500になる', ctx.coins === 500, `所持金: ${ctx.coins}`);
check('購入するとislandExpansionLevelが1になる', vm.runInContext('getIslandExpansionLevel();', ctx) === 1);
check('購入するとセーブされる', calls.save.length === 1 && calls.save[0] === false);
check('購入すると工事の演出が始まる(ハンマー振りの終了時刻が未来)',
  vm.runInContext('mukimukiHammeringUntil', ctx) > performance.now());
check('工事のセリフのあと、島の境界が広がる(購入前の半径11.48を渡す)',
  calls.boundary.length === 1 && near(calls.boundary[0], 11.48), `渡された半径: ${calls.boundary.join(', ')}`);
check('工事のあと「島が広がった！」のトーストが出る', calls.toast.some((t) => t.includes('島が広がった')));
check('工事のあと完成のセリフが出る',
  calls.dialogue.some((lines) => lines === ctx.STORY.mukimukiExpansionDone));

resetFlow();
setCleared(8);
ctx.coins = 1000;
vm.runInContext('talkToMukimukiMan();', ctx);
chooseErrand('島を広げる');
check('お金が足りないときは確認ダイアログが出ず、足りない旨のセリフが出る',
  calls.confirm.length === 0
  && calls.dialogue.length === 3
  && calls.dialogue[2][0].text.includes('1000')
  && calls.dialogue[2][0].text.includes('2000コイン'),
  `dialogue回数: ${calls.dialogue.length}, confirm回数: ${calls.confirm.length}`);

resetFlow();
ctx.coins = 100;
vm.runInContext('buyIslandExpansionD();', ctx);
check('直接買う場合も、お金が足りなければ買えない(コイン・レベル不変、トーストあり)',
  ctx.coins === 100
  && vm.runInContext('getIslandExpansionLevel();', ctx) === 0
  && calls.toast.some((t) => t.includes('コインが足りない'))
  && calls.boundary.length === 0);

resetFlow();
ctx.coins = 5000;
vm.runInContext('setIslandExpansionLevel(1); buyIslandExpansionD();', ctx);
check('すでに購入済みなら二重購入できない(コイン・境界不変)',
  ctx.coins === 5000 && calls.boundary.length === 0 && calls.save.length === 0);

resetFlow();
setCleared(8);
vm.runInContext('setIslandExpansionLevel(1); talkToMukimukiMan();', ctx);
check('購入済みなら拡張の案内は出ず、日常会話になる',
  calls.dialogue.length === 1 && calls.dialogue[0][0].text === '日常会話' && calls.confirm.length === 0);

resetFlow();
setCleared(2);
ctx.coins = 5000;
vm.runInContext('talkToMukimukiMan();', ctx);
check('ステージ3未クリアなら拡張の案内は出ない(日常会話になる)',
  calls.dialogue.length === 1 && calls.dialogue[0][0].text === '日常会話' && calls.confirm.length === 0);

// ---- セリフ・セーブ・見た目 ----
console.log('\n[island-expansion] セリフ・セーブ・見た目の連動');
const storyBlock = (key) => {
  const m = story.match(new RegExp(key + ': \\[([\\s\\S]*?)\\n  \\],'));
  return m ? m[1] : '';
};
check('拡張の案内のセリフがある(2000G・デコスポットに言及)',
  storyBlock('mukimukiExpansionOffer').includes('2000コイン')
  && storyBlock('mukimukiExpansionOffer').includes('デコスポット'));
check('工事中のセリフがある(ガンガン！)',
  storyBlock('mukimukiExpansionBuilding').includes('ガンガン'));
check('完成のセリフがある(デコスポット3か所に言及)',
  storyBlock('mukimukiExpansionDone').includes('3か所'));
check('ムキムキマンの紹介・日常会話が壊れていない',
  story.includes('mukimukiLines') && story.includes('mukimukiIntro') && story.includes('seenMukimukiIntro'));
check('セーブ項目islandExpansionLevelがある(任意項目・旧セーブ互換)',
  save.includes('islandExpansionLevel?: number;'));
check('セーブ時にislandExpansionLevelを書き出す',
  save.includes('islandExpansionLevel: (typeof islandExpansionLevel'));
check('ロード時にislandExpansionLevelを復元し、無いセーブは0扱い',
  save.includes('data.islandExpansionLevel')
  && /islandExpansionLevel = \(typeof data\.islandExpansionLevel === 'number' && Number\.isFinite\(data\.islandExpansionLevel\)\) \? [^:]+ : 0/.test(save));
check('島の境界の同期で地面(砂浜)と影の範囲も広げる',
  scene.includes('function syncIslandGroundForRadius')
  && scene.includes('syncIslandGroundForRadius(radius)')
  && scene.includes('sand.scale.set'));
check('工事の演出は待機アニメに組み込まれている(レンチを振り下ろす)',
  scene.includes('mukimukiHammeringUntil') && scene.includes('startMukimukiHammering')
  && /function updateMukimukiIdle[\s\S]*?mukimukiHammeringUntil[\s\S]*?\n\}/.test(scene));
check('拡張の購入フローがムキムキマンの会話に組み込まれている',
  scene.includes('function talkToMukimukiMan') && scene.includes('showMukimukiExpansionOffer')
  && scene.includes('function buyIslandExpansionD') && scene.includes('window.buyIslandExpansionD'));
check('この機能で新しいCSSは要らない(会話・確認ダイアログ・トーストの既存UIだけ)',
  !style.includes('island-expansion') && !style.includes('mukimuki-expansion'));
check('package.jsonのnpm testのチェーンにこのテストが追加されている',
  pkg.includes('node test/test_island_expansion.js'));

console.log(`\n[island-expansion] ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
