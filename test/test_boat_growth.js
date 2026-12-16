/*
  出発カットシーンの船の成長 (2026/12/04 段階5) の回帰テスト
  案A: 船体と甲板は変えず、マスト・帆・旗と追加部品で、島の拡張レベル(0〜3)に
  合わせて船が育つ。あわせて、ムキムキマン加入後に拡張が買えなくなる不具合の
  修正(加入セリフのあとに拡張の案内へ進む)と、購入完了の会話への船の整備の
  1行追加を確認する。
  実行方法: node test/test_boat_growth.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const scenery = read('js/models-scenery.ts');
const scene = read('js/island-scene.ts');
const stage = read('js/island-stage.ts');
const config = read('js/config.ts');
const save = read('js/save.ts');
const story = read('js/story.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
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

/* ---------- (a) 拡張レベルごとの部品(本物の THREE で船を組み立てる) ---------- */
const ctx = vm.createContext({ console, performance, setTimeout, Math });
ctx.window = ctx;
ctx.self = ctx;
ctx.globalThis = ctx;
// buildSignboard が使う最小限の document スタブ(canvas 2d)
const fakeCtx2d = {
  fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '',
  fillRect() {}, strokeRect() {}, fillText() {},
  measureText() { return { width: 10 }; },
};
ctx.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx2d }),
};
vm.runInContext(read('js/vendor/three.min.js'), ctx);
function loadFile(f) {
  const code = transformSync(path.join(root, f), read(f));
  if (code.errors.length) throw new Error(code.errors.map((e) => e.message).join('\n'));
  vm.runInContext(code.code, ctx, { filename: f });
}
loadFile('js/models-scenery.ts');
const buildPortDock = vm.runInContext('buildPortDock', ctx);
const applyBoatGrowthTier = vm.runInContext('applyBoatGrowthTier', ctx);
check('buildPortDock と applyBoatGrowthTier が読み込める',
  typeof buildPortDock === 'function' && typeof applyBoatGrowthTier === 'function');

function growthTags(boat) {
  const g = boat.userData.growthGroup;
  if (!g) return [];
  return g.children.map((c) => c.userData.growthPart).sort();
}
function boatAt(level) {
  const port = buildPortDock();
  const boat = port.userData.boat;
  applyBoatGrowthTier(boat, level);
  return boat;
}

console.log('\n[boat-growth] (a) 拡張レベル0〜3の部品');
{
  const b0 = boatAt(0);
  const p0 = b0.userData.boatParts;
  check('レベル0: 成長部品は付かない', growthTags(b0).length === 0 && b0.userData.growthGroup === null);
  // 2026/12/06 変更(船移動 Phase 4): 土台の船に常時装飾 (船底の帯・縁取り・
  // 船尾楼・舵輪・バウスプリット・ブーム) が付いたため、基本の子は16になった。
  check('レベル0: 船の子は基本22 (中核5+土台の装飾11+オール6) のまま', b0.children.length === 22,
    `実際: ${b0.children.length}`);
  check('レベル0: マスト・帆・旗は元の大きさと位置',
    near(p0.mast.scale.y, 1) && near(p0.sail.scale.x, 1) && near(p0.sail.scale.y, 1)
    && near(p0.sail.position.y, 1.55) && near(p0.flag.scale.x, 1) && near(p0.flag.position.y, 2.15));
  check('レベル0: growthLevel は 0', b0.userData.growthLevel === 0);
}
{
  const b1 = boatAt(1);
  const p1 = b1.userData.boatParts;
  check('レベル1: 部品は旗の縁取り(flagTrim)だけ', JSON.stringify(growthTags(b1)) === JSON.stringify(['flagTrim']),
    growthTags(b1).join(','));
  check('レベル1: マストが少し伸びる(×1.18)', near(p1.mast.scale.y, 1.18), `実際: ${p1.mast.scale.y}`);
  check('レベル1: 帆が大きくなる(×1.2)', near(p1.sail.scale.x, 1.2) && near(p1.sail.scale.y, 1.2));
  check('レベル1: 旗が大きくなる(×1.5)', near(p1.flag.scale.x, 1.5) && near(p1.flag.scale.y, 1.5));
  check('レベル1: 旗がマストの伸びに追従して上がる', p1.flag.position.y > 2.15, `実際: ${p1.flag.position.y}`);
}
{
  const b2 = boatAt(2);
  check('レベル2: ランタン・樽2つ・木箱が増える',
    JSON.stringify(growthTags(b2)) === JSON.stringify(['barrel', 'barrel', 'crate', 'flagTrim', 'lantern']),
    growthTags(b2).join(','));
  check('レベル2: マストはレベル1と同じ(×1.18)', near(b2.userData.boatParts.mast.scale.y, 1.18));
}
{
  const b3 = boatAt(3);
  check('レベル3: 船室と第2の帆が増える',
    JSON.stringify(growthTags(b3)) === JSON.stringify(['barrel', 'barrel', 'cabin', 'crate', 'flagTrim', 'lantern', 'topsail']),
    growthTags(b3).join(','));
  check('レベル3: マストがさらに伸びる(×1.35)', near(b3.userData.boatParts.mast.scale.y, 1.35),
    `実際: ${b3.userData.boatParts.mast.scale.y}`);
}
{
  // 立ち位置(マストの手前=桟橋寄り、ローカル z>0.2 かつ |x|<0.45 の甲板中央付近)に
  // 成長部品が入っていないこと。部品グループは原点にあるので子の位置がそのまま船ローカル座標。
  const b3 = boatAt(3);
  const offenders = [];
  b3.userData.growthGroup.traverse((o) => {
    if (o.isMesh && Math.abs(o.position.x) < 0.45 && o.position.z > 0.2) {
      offenders.push(`${o.position.x},${o.position.y},${o.position.z}`);
    }
  });
  check('レベル3: 主人公の立ち位置(桟橋寄りの甲板中央)に部品が無い', offenders.length === 0, offenders.join(' / '));
}
{
  // 付け直し: 上げてから下げても残らず、二重にも付かない
  const port = buildPortDock();
  const boat = port.userData.boat;
  applyBoatGrowthTier(boat, 3);
  applyBoatGrowthTier(boat, 1);
  check('付け直し: レベル3→1で部品が旗の縁取りだけに戻る',
    JSON.stringify(growthTags(boat)) === JSON.stringify(['flagTrim']), growthTags(boat).join(','));
  applyBoatGrowthTier(boat, 2);
  applyBoatGrowthTier(boat, 2);
  check('付け直し: レベル2を2回適用しても部品は5つのまま', growthTags(boat).length === 5,
    growthTags(boat).join(','));
  applyBoatGrowthTier(boat, 0);
  const p = boat.userData.boatParts;
  check('付け直し: レベル0に戻すと部品が消え、マスト・帆・旗も元に戻る',
    boat.userData.growthGroup === null && boat.children.length === 22
    && near(p.mast.scale.y, 1) && near(p.sail.scale.x, 1) && near(p.flag.scale.x, 1)
    && near(p.flag.position.y, 2.15));
}

/* ---------- (b) 購入済みセーブで島を作ると正しい段階になる ---------- */
console.log('\n[boat-growth] (b) セーブ読み込み時の同期');
check('save.ts: islandExpansionLevel がセーブから復元される',
  /islandExpansionLevel = \(typeof data\.islandExpansionLevel === 'number' && Number\.isFinite\(data\.islandExpansionLevel\)\)/.test(save));
check('save.ts: loadGame が船の同期(refreshBoatGrowth)を呼ぶ',
  save.includes('window.refreshBoatGrowth'));
check('save.ts: 船の同期は拡張レベルの復元より後で呼ばれる',
  save.indexOf('window.refreshBoatGrowth') > save.indexOf('islandExpansionLevel = (typeof data.islandExpansionLevel'));
check('island-scene.ts: 島の構築時に refreshBoatGrowth が呼ばれる',
  (scene.match(/refreshBoatGrowth\(\);/g) || []).length >= 4,
  `refreshBoatGrowth(); の出現: ${(scene.match(/refreshBoatGrowth\(\);/g) || []).length}回(構築時1+購入D/E/Fの3)`);
{
  // config のレベル関数 + island-scene の refreshBoatGrowth を抜き出して実行する。
  // 「購入済みのセーブを読み込んだ状態」= islandExpansionLevel が復元済みの状態を再現する。
  function runInCtx(code) { vm.runInContext(transformSync('snippet.ts', code).code, ctx); }
  runInCtx('var islandExpansionLevel = 0;');
  ['getIslandExpansionLevel', 'setIslandExpansionLevel'].forEach((fn) => runInCtx(extractFunction(config, fn)));
  const port = buildPortDock();
  ctx.islandPort = port;
  runInCtx(extractFunction(scene, 'refreshBoatGrowth'));
  const boat = port.userData.boat;

  vm.runInContext('setIslandExpansionLevel(2); refreshBoatGrowth();', ctx);
  check('購入済み(レベル2)の状態で同期すると船がレベル2になる',
    JSON.stringify(growthTags(boat)) === JSON.stringify(['barrel', 'barrel', 'crate', 'flagTrim', 'lantern']),
    growthTags(boat).join(','));
  vm.runInContext('setIslandExpansionLevel(3); refreshBoatGrowth();', ctx);
  check('購入済み(レベル3)の状態で同期すると船がレベル3になる',
    growthTags(boat).includes('cabin') && growthTags(boat).includes('topsail')
    && near(boat.userData.boatParts.mast.scale.y, 1.35));
  vm.runInContext('setIslandExpansionLevel(0); refreshBoatGrowth();', ctx);
  check('未購入(レベル0)の状態で同期すると船は元の姿',
    boat.userData.growthGroup === null && near(boat.userData.boatParts.mast.scale.y, 1));
}

/* ---------- (c) 出発カットシーンの動きが変わらない ---------- */
console.log('\n[boat-growth] (c) 出発カットシーンの不変条件');
{
  const fnSrc = extractFunction(stage, 'playDepartureCutscene');
  const numIn = (re) => { const m = fnSrc.match(re); return m ? parseFloat(m[1]) : NaN; };
  const boardMs = numIn(/const BOARD_MS = ([\d.]+)/);
  const panMs = numIn(/const PAN_MS\s*= ([\d.]+)/);
  const fadeMs = numIn(/const FADE_MS = ([\d.]+)/);
  const total = boardMs + panMs + fadeMs * 2 + 60;
  check('カットシーンの合計時間は約5秒(乗船1100+パン2700+暗転600×2+余白60)',
    boardMs === 1100 && panMs === 2700 && fadeMs === 600 && total >= 4500 && total <= 5600,
    `BOARD=${boardMs} PAN=${panMs} FADE=${fadeMs} 合計=${total}`);
  check('甲板の高さ0.39と立ち位置オフセット0.55は不変',
    fnSrc.includes('const deckHeight = 0.39') && fnSrc.includes('const BOARD_STAND_OFFSET = 0.55'));
  check('setupFn は1回だけ呼ばれる', (fnSrc.match(/setupFn\(\)/g) || []).length === 1,
    `実際: ${(fnSrc.match(/setupFn\(\)/g) || []).length}回`);
  check('終わった後に船とプレイヤーの位置が復元される',
    fnSrc.includes('boat.position.x = boatOriginalX')
    && fnSrc.includes('boat.position.z = boatOriginalZ')
    && fnSrc.includes('islandPlayer.position.copy(playerBoardStart)'));
  check('カットシーン側は船の成長に触らない(干渉なし)',
    !fnSrc.includes('applyBoatGrowthTier') && !fnSrc.includes('refreshBoatGrowth'));
  check('船体・甲板・マストの元の寸法は不変',
    scenery.includes('function buildBoatHullMeshes')
    && scenery.includes('function buildBoatDeckMesh')
    && scenery.includes('CylinderGeometry(0.05, 0.06, 1.7, 6)'));
  check('船体は押し出し成形で甲板より上に出ない(2026/12/08 作り直し)',
    scenery.includes('new THREE.ExtrudeGeometry(hullShape') && scenery.includes('hullShape.moveTo(-1.02, 0.46)')
    && scenery.includes('deck.position.y = 0.39'));
}

/* ---------- (d) 加入後でも拡張の案内に到達できる ---------- */
console.log('\n[boat-growth] (d) ムキムキマンの会話(加入後の拡張購入)');
const ctx2 = {
  window: null, console, performance,
  STAGES: [],
  coins: 0,
  openedChestIds: new Set(),
  storyFlags: { seenMukimukiIntro: true, seenMukimukiProteinHint: true },
  STORY: {
    mukimukiExpansionOffer: [{ name: 'ムキムキマン', text: '案内D' }],
    mukimukiExpansionBuilding: [{ name: 'ムキムキマン', text: '工事1' }],
    mukimukiExpansionDone: [{ name: 'ムキムキマン', text: '完成D' }],
  },
  showDialogue: null, showDialogueOnce: null,
  getMukimukiIntroLines: () => null,
  getMukimukiLines: () => [{ name: 'ムキムキマン', text: '日常会話' }],
  getMukimukiJoinedLines: () => [{ name: 'ムキムキマン', text: '加入セリフ' }],
  hasMukimukimanCompanion: () => flags2.joined,
  hasAllProteinCompanions: () => flags2.protein,
  getMissingProteinCompanions: () => ['ダミー'],
  showMukimukiChallengeOffer: () => { calls2.challenge++; },
  openConfirmDialog: null, showToast: null, refreshIslandBoundary: null, saveGame: null, updateStageSelectHud: null,
};
const flags2 = { joined: false, protein: false };
const calls2 = { dialogue: [], confirm: [], challenge: 0 };
ctx2.window = ctx2;
ctx2.showDialogue = (lines, onComplete) => { calls2.dialogue.push(lines); (calls2.dialogueDone = calls2.dialogueDone || []).push(onComplete || null); const arr = Array.isArray(lines) ? lines : [lines]; if (!arr.some((l) => l && l.choice) && typeof onComplete === 'function') onComplete(); };
function chooseErrand2(label) {
  for (let i = calls2.dialogue.length - 1; i >= 0; i--) {
    const arr = Array.isArray(calls2.dialogue[i]) ? calls2.dialogue[i] : [calls2.dialogue[i]];
    const ch = arr.find((l) => l && l.choice);
    if (ch) { const entry = ch.choice.find((c) => c.label === label); if (entry && entry.onChoose) entry.onChoose(); const done = (calls2.dialogueDone || [])[i]; if (done) done(); return true; }
  }
  return false;
}
ctx2.showDialogueOnce = (flag, lines) => { calls2.dialogue.push(lines); };
ctx2.openConfirmDialog = (opts) => { calls2.confirm.push(opts); };
ctx2.showToast = () => {};
ctx2.refreshIslandBoundary = () => {};
ctx2.saveGame = () => {};
ctx2.updateStageSelectHud = () => {};
vm.createContext(ctx2);
function run2(code) { vm.runInContext(transformSync('snippet.ts', code).code, ctx2); }
[
  'ISLAND_RADIUS_PHASE_A', 'ISLAND_RADIUS_PHASE_B', 'ISLAND_RADIUS_PHASE_C',
  'ISLAND_GROWTH_MILESTONE_B', 'ISLAND_GROWTH_MILESTONE_C',
  'ISLAND_EXPANSION_D_PRICE', 'ISLAND_EXPANSION_D_UNLOCK_CLEARED',
  'ISLAND_EXPANSION_RADIUS_BONUS_D', 'FREE_DECORATION_MAX_EXPANSION_D_BONUS',
  'ISLAND_EXPANSION_E_PRICE', 'ISLAND_EXPANSION_E_UNLOCK_CLEARED',
  'ISLAND_EXPANSION_RADIUS_BONUS_E', 'FREE_DECORATION_MAX_EXPANSION_E_BONUS',
  'ISLAND_EXPANSION_F_PRICE', 'ISLAND_EXPANSION_F_UNLOCK_CLEARED',
  'ISLAND_EXPANSION_RADIUS_BONUS_F', 'FREE_DECORATION_MAX_EXPANSION_F_BONUS',
].forEach((name) => {
  const m = config.match(new RegExp('const ' + name + ' = ([^;]+);'));
  if (!m) throw new Error('const not found: ' + name);
  run2('const ' + name + ' = ' + m[1] + ';');
});
run2('var islandExpansionLevel = 0;');
['getIslandGrowthStageCount', 'getCurrentIslandRadius', 'getIslandExpansionLevel',
  'setIslandExpansionLevel', 'getIslandExpansionRadiusBonus',
  'isIslandExpansionDAvailable', 'isIslandExpansionDPurchased',
  'isIslandExpansionEAvailable', 'isIslandExpansionEPurchased',
  'isIslandExpansionFAvailable', 'isIslandExpansionFPurchased',
].forEach((fn) => run2(extractFunction(config, fn)));
['talkToMukimukiMan', 'showMukimukiErrandMenu', 'offerExpansionIfAvailable', 'hasPurchasableIslandExpansion', 'showMukimukiExpansionOffer',
  'showMukimukiExpansionOfferE', 'showMukimukiExpansionOfferF',
].forEach((fn) => run2(extractFunction(scene, fn)));

function setCleared2(n) { ctx2.STAGES = Array.from({ length: 16 }, (_, i) => ({ unlocked: i < n + 1 })); }
function resetFlow2() {
  calls2.dialogue = []; calls2.dialogueDone = []; calls2.confirm = []; calls2.challenge = 0;
  ctx2.coins = 0;
  ctx2.openedChestIds = new Set();
  flags2.joined = false; flags2.protein = false;
  vm.runInContext('setIslandExpansionLevel(0);', ctx2);
}

resetFlow2();
flags2.joined = true;
flags2.protein = true; // 加入済みなら挑戦の案内は出ないことも合わせて見る
setCleared2(3);
ctx2.coins = 2500;
vm.runInContext('talkToMukimukiMan();', ctx2);
check('加入後: まず加入セリフが出る',
  calls2.dialogue.length >= 1 && calls2.dialogue[0][0].text === '加入セリフ',
  `dialogue回数: ${calls2.dialogue.length}`);
check('加入後: 用件メニューに「島を広げる」がある',
  calls2.dialogue.length === 1
  && calls2.dialogue[0].some((l) => l.choice && l.choice.some((c) => c.label === '島を広げる')),
  `dialogue回数: ${calls2.dialogue.length}`);
chooseErrand2('島を広げる');
check('加入後: 「島を広げる」を選ぶと拡張Dの案内に到達できる',
  calls2.dialogue.length === 2 && calls2.dialogue[1] === ctx2.STORY.mukimukiExpansionOffer,
  `dialogue回数: ${calls2.dialogue.length}`);
check('加入後: 拡張Dの確認ダイアログが開く(価格2000G)',
  calls2.confirm.length === 1 && calls2.confirm[0].message.includes('2000'));
check('加入後: 挑戦の案内は出ない', calls2.challenge === 0);

resetFlow2();
flags2.joined = true;
setCleared2(15);
ctx2.openedChestIds = new Set(['stage-cleared:16']);
ctx2.coins = 20000;
vm.runInContext('setIslandExpansionLevel(2); talkToMukimukiMan();', ctx2);
chooseErrand2('島を広げる');
check('加入後: レベル2なら拡張Fの案内に到達できる',
  calls2.dialogue.length === 2
  && calls2.dialogue[1].some((l) => l.text && l.text.includes('最後の工事'))
  && calls2.confirm.length === 1 && calls2.confirm[0].message.includes('10000'),
  `dialogue回数: ${calls2.dialogue.length}, confirm回数: ${calls2.confirm.length}`);

resetFlow2();
flags2.joined = true;
setCleared2(16);
vm.runInContext('setIslandExpansionLevel(3); talkToMukimukiMan();', ctx2);
check('加入後: 全拡張を購入済みなら加入セリフだけで終わる',
  calls2.dialogue.length === 1 && calls2.dialogue[0][0].text === '加入セリフ' && calls2.confirm.length === 0,
  `dialogue回数: ${calls2.dialogue.length}`);

resetFlow2();
flags2.joined = false;
flags2.protein = true;
setCleared2(3);
ctx2.coins = 2500;
vm.runInContext('talkToMukimukiMan();', ctx2);
check('未加入: 用件メニューに挑戦と島を広げるが並ぶ',
  calls2.dialogue.length === 1
  && calls2.dialogue[0].some((l) => l.choice
    && l.choice.some((c) => c.label === 'ムキムキマンに挑戦する')
    && l.choice.some((c) => c.label === '島を広げる')));
chooseErrand2('ムキムキマンに挑戦する');
check('未加入: 挑戦を選ぶと挑戦の案内が出て、拡張の提案は出ない',
  calls2.challenge === 1 && !calls2.dialogue.includes(ctx2.STORY.mukimukiExpansionOffer));

/* ---------- 購入会話への船の整備の1行 ---------- */
console.log('\n[boat-growth] 購入完了の会話に船の整備の1行');
{
  const doneBlock = story.slice(story.indexOf('mukimukiExpansionDone:'));
  const doneLines = doneBlock.slice(0, doneBlock.indexOf('],'));
  check('拡張Dの完了会話に帆と旗の整備の1行がある',
    doneLines.includes('船も整備しといたぜ') && doneLines.includes('帆を大きくして'));
  check('拡張Eの完了会話にランタンの1行がある', scene.includes('船首にランタンを吊るして'));
  check('拡張Fの完了会話に船室と第2の帆の1行がある', scene.includes('小さな船室と第2の帆を付けた'));
  const buySrc = ['buyIslandExpansionD', 'buyIslandExpansionE', 'buyIslandExpansionF']
    .map((fn) => extractFunction(scene, fn)).join('\n');
  check('購入処理D・E・Fすべてで船の見た目が更新される',
    (buySrc.match(/refreshBoatGrowth\(\)/g) || []).length === 3,
    `実際: ${(buySrc.match(/refreshBoatGrowth\(\)/g) || []).length}回`);
}

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
