/*
  島の拡張E・F (2026/12/03 追加、zip dx) の回帰テスト
  ムキムキマンにゴールドを払って島を広げる(拡張E: 5000G・半径15.6・ステージ12クリア後、
  拡張F: 10000G・半径16.8・ステージ16クリア後)。D→E→Fの順番にしか買えない。
  「しっかり島のアイランドっぽく」: 広がった帯に南の浜辺(E)・夕日の入り江(F)の
  小道具(ヤシの木・岩・貝殻・ヒトデ・潮だまり・パラソル・看板)と湿った砂のリングを置き、
  波紋も島の外周に追従させる。既存のDとステージ進行の半径を壊さないことを確認する。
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
const scenery = read('js/models-scenery.ts');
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

console.log('\n[island-expansion-ef] 拡張E・Fの定数');
check('拡張Eの値段が5000G', num(/const ISLAND_EXPANSION_E_PRICE\s*=\s*([\d.]+)/, config) === 5000);
check('拡張Eの解放条件がステージ12クリア後', num(/const ISLAND_EXPANSION_E_UNLOCK_CLEARED\s*=\s*([\d.]+)/, config) === 12);
check('拡張Eの半径ボーナスが1.1(14.5+1.1=15.6)', num(/const ISLAND_EXPANSION_RADIUS_BONUS_E\s*=\s*([\d.]+)/, config) === 1.1);
check('拡張Eで増えるじゆう配置の上限が+5', num(/const FREE_DECORATION_MAX_EXPANSION_E_BONUS\s*=\s*([\d.]+)/, config) === 5);
check('拡張Fの値段が10000G', num(/const ISLAND_EXPANSION_F_PRICE\s*=\s*([\d.]+)/, config) === 10000);
check('拡張Fの解放条件がステージ16クリア後', num(/const ISLAND_EXPANSION_F_UNLOCK_CLEARED\s*=\s*([\d.]+)/, config) === 16);
check('拡張Fの半径ボーナスが1.2(15.6+1.2=16.8)', num(/const ISLAND_EXPANSION_RADIUS_BONUS_F\s*=\s*([\d.]+)/, config) === 1.2);
check('拡張Fで増えるじゆう配置の上限が+5', num(/const FREE_DECORATION_MAX_EXPANSION_F_BONUS\s*=\s*([\d.]+)/, config) === 5);
check('拡張E・Fの定数がconfig.tsに1回だけ定義されている(重複constは読み込み時例外になる)',
  (config.match(/const ISLAND_EXPANSION_E_PRICE\s*=/g) || []).length === 1
  && (config.match(/const ISLAND_EXPANSION_F_PRICE\s*=/g) || []).length === 1
  && (config.match(/const FREE_DECORATION_MAX_EXPANSION_E_BONUS\s*=/g) || []).length === 1
  && (config.match(/const FREE_DECORATION_MAX_EXPANSION_F_BONUS\s*=/g) || []).length === 1);
check('じゆう配置上限のボーナス定数はisland-decoration.ts側に重複定義していない',
  !(deco.match(/const FREE_DECORATION_MAX_EXPANSION_[EF]_BONUS\s*=/g) || []).length);

// ---- config.ts の半径・レベル関数を vm で実行する ----
const ctx = {
  window: null, console, performance,
  STAGES: [],
  coins: 0,
  openedChestIds: new Set(),
  storyFlags: { seenMukimukiIntro: true },
  STORY: {
    mukimukiExpansionOffer: [{ name: 'ムキムキマン', text: '案内D' }],
    mukimukiExpansionBuilding: [{ name: 'ムキムキマン', text: '工事1' }],
    mukimukiExpansionDone: [{ name: 'ムキムキマン', text: '完成D' }],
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
  'ISLAND_EXPANSION_E_PRICE', 'ISLAND_EXPANSION_E_UNLOCK_CLEARED',
  'ISLAND_EXPANSION_RADIUS_BONUS_E', 'FREE_DECORATION_MAX_EXPANSION_E_BONUS',
  'ISLAND_EXPANSION_F_PRICE', 'ISLAND_EXPANSION_F_UNLOCK_CLEARED',
  'ISLAND_EXPANSION_RADIUS_BONUS_F', 'FREE_DECORATION_MAX_EXPANSION_F_BONUS',
].forEach((name) => {
  const m = config.match(new RegExp('const ' + name + ' = ([^;]+);'));
  if (!m) throw new Error('const not found: ' + name);
  run('const ' + name + ' = ' + m[1] + ';');
});
run('var islandExpansionLevel = 0;');
['getIslandGrowthStageCount', 'getCurrentIslandRadius', 'getIslandExpansionLevel',
  'setIslandExpansionLevel', 'getIslandExpansionRadiusBonus',
  'isIslandExpansionDAvailable', 'isIslandExpansionDPurchased',
  'isIslandExpansionEAvailable', 'isIslandExpansionEPurchased',
  'isIslandExpansionFAvailable', 'isIslandExpansionFPurchased',
].forEach((fn) => run(extractFunction(config, fn)));
run('let mukimukiHammeringUntil = 0;');
['startMukimukiHammering', 'talkToMukimukiMan', 'showMukimukiErrandMenu', 'offerExpansionIfAvailable', 'hasPurchasableIslandExpansion', 'showMukimukiExpansionOffer', 'buyIslandExpansionD',
  'showMukimukiExpansionOfferE', 'buyIslandExpansionE',
  'showMukimukiExpansionOfferF', 'buyIslandExpansionF',
].forEach((fn) => run(extractFunction(scene, fn)));

function setCleared(n) { ctx.STAGES = Array.from({ length: 16 }, (_, i) => ({ unlocked: i < n + 1 })); }
function resetFlow() {
  calls.dialogue = []; calls.dialogueDone = []; calls.confirm = []; calls.toast = []; calls.boundary = []; calls.save = []; calls.hud = 0;
  ctx.coins = 0;
  ctx.openedChestIds = new Set();
  vm.runInContext('setIslandExpansionLevel(0);', ctx);
}
const radiusAt = (cleared, level) => {
  setCleared(cleared);
  vm.runInContext('setIslandExpansionLevel(' + level + ');', ctx);
  return vm.runInContext('getCurrentIslandRadius();', ctx);
};

console.log('\n[island-expansion-ef] 拡張E・Fの半径ボーナス(ステージ進行の半径と別加算)');
check('拡張レベル2のボーナスは2.2(1.1+1.1)', vm.runInContext('setIslandExpansionLevel(2); getIslandExpansionRadiusBonus();', ctx) === 2.2);
check('拡張レベル3のボーナスは3.4(1.1+1.1+1.2)', near(vm.runInContext('setIslandExpansionLevel(3); getIslandExpansionRadiusBonus();', ctx), 3.4));
check('クリア12＋拡張Eで半径15.6', near(radiusAt(12, 2), 15.6), `実際: ${radiusAt(12, 2)}`);
check('クリア12＋拡張Fで半径16.8', near(radiusAt(12, 3), 16.8), `実際: ${radiusAt(12, 3)}`);
check('クリア15＋拡張Fでも半径16.8(基本は13.4で頭打ち)', near(radiusAt(15, 3), 16.8), `実際: ${radiusAt(15, 3)}`);
check('拡張Dだけの半径は変わっていない(クリア12＋レベル1で14.5)', near(radiusAt(12, 1), 14.5), `実際: ${radiusAt(12, 1)}`);
check('拡張Eの解放条件: クリア11では未解放、クリア12で解放',
  (setCleared(11), vm.runInContext('isIslandExpansionEAvailable();', ctx) === false)
  && (setCleared(12), vm.runInContext('isIslandExpansionEAvailable();', ctx) === true));
check('購入済みフラグ: レベル1はE未購入、レベル2はE購入済み・F未購入、レベル3はF購入済み',
  vm.runInContext('setIslandExpansionLevel(1); isIslandExpansionEPurchased();', ctx) === false
  && vm.runInContext('setIslandExpansionLevel(2); isIslandExpansionEPurchased();', ctx) === true
  && vm.runInContext('setIslandExpansionLevel(2); isIslandExpansionFPurchased();', ctx) === false
  && vm.runInContext('setIslandExpansionLevel(3); isIslandExpansionFPurchased();', ctx) === true);
check('拡張Fの解放条件: ステージ16未クリア(クリア15・記録なし)では未解放',
  (setCleared(15), ctx.openedChestIds = new Set(), vm.runInContext('isIslandExpansionFAvailable();', ctx) === false));
check('拡張Fの解放条件: stage-cleared:16の記録があれば解放(クリア数は15のまま)',
  (setCleared(15), ctx.openedChestIds = new Set(['stage-cleared:16']), vm.runInContext('isIslandExpansionFAvailable();', ctx) === true));
check('拡張Fの解放条件: ステージ15までの記録だけでは解放されない',
  (setCleared(15), ctx.openedChestIds = new Set(['stage-cleared:15']), vm.runInContext('isIslandExpansionFAvailable();', ctx) === false));

// ---- じゆう配置の上限と固定スポット ----
const ctx2 = { window: null, console };
ctx2.window = ctx2;
vm.createContext(ctx2);
let level2 = 0;
ctx2.getIslandExpansionLevel = () => level2;
function run2(code) { vm.runInContext(transformSync('snippet.ts', code).code, ctx2); }
run2('const FREE_DECORATION_MAX = ' + num(/const FREE_DECORATION_MAX\s*=\s*([\d.]+)/, deco) + ';');
['D', 'E', 'F'].forEach((s) => {
  run2('const FREE_DECORATION_MAX_EXPANSION_' + s + '_BONUS = ' + num(new RegExp('const FREE_DECORATION_MAX_EXPANSION_' + s + '_BONUS\\s*=\\s*([\\d.]+)'), config) + ';');
});
run2(extractFunction(deco, 'getFreeDecorationMax'));
run2('const DECORATION_UNLOCK_MILESTONE_B = ' + num(/const DECORATION_UNLOCK_MILESTONE_B\s*=\s*([\d.]+)/, config) + ';');
run2('const DECORATION_UNLOCK_MILESTONE_C = ' + num(/const ISLAND_GROWTH_MILESTONE_C\s*=\s*([\d.]+)/, config) + ';');
run2(extractFunction(deco, 'isPhaseReached'));

console.log('\n[island-expansion-ef] じゆう配置の上限と固定スポットの解放');
check('じゆう配置の上限: 拡張なし25、Dあり30、Eあり35、Fあり40',
  (level2 = 0, vm.runInContext('getFreeDecorationMax();', ctx2) === 25)
  && (level2 = 1, vm.runInContext('getFreeDecorationMax();', ctx2) === 30)
  && (level2 = 2, vm.runInContext('getFreeDecorationMax();', ctx2) === 35)
  && (level2 = 3, vm.runInContext('getFreeDecorationMax();', ctx2) === 40));
check("isPhaseReached: 'E' は拡張E、'F' は拡張Fの購入で解放",
  (level2 = 1, vm.runInContext("isPhaseReached('E', 12);", ctx2) === false)
  && (level2 = 2, vm.runInContext("isPhaseReached('E', 0);", ctx2) === true)
  && (level2 = 2, vm.runInContext("isPhaseReached('F', 15);", ctx2) === false)
  && (level2 = 3, vm.runInContext("isPhaseReached('F', 0);", ctx2) === true));
check("isPhaseReached: 'D' は従来どおり拡張Dの購入で解放",
  (level2 = 0, vm.runInContext("isPhaseReached('D', 12);", ctx2) === false)
  && (level2 = 1, vm.runInContext("isPhaseReached('D', 0);", ctx2) === true));

// ---- 固定スポット decoE1〜E3・decoF1〜F3 の配置 ----
const slotRe = /\{ id: '(deco\w+)', \.\.\.slotPos\((\d+), ([\d.]+)\),\s+minPhase: '(\w+)'/g;
const slots = [...deco.matchAll(slotRe)].map((m) => {
  const deg = Number(m[2]), r = Number(m[3]);
  const rad = deg * Math.PI / 180;
  return { id: m[1], deg, r, phase: m[4], x: Math.sin(rad) * r, z: Math.cos(rad) * r };
});
const eSlots = slots.filter((s) => s.phase === 'E');
const fSlots = slots.filter((s) => s.phase === 'F');
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

console.log('\n[island-expansion-ef] 固定スポット decoE1〜E3・decoF1〜F3');
check('固定スポットは16か所(従来の10か所＋拡張E・Fの6か所)', slots.length === 16, `実際: ${slots.length}か所`);
check('拡張Eのスポットが3か所(decoE1〜E3)', eSlots.length === 3
  && ['decoE1', 'decoE2', 'decoE3'].every((id) => eSlots.some((s) => s.id === id)),
  eSlots.map((s) => s.id).join(', '));
check('拡張Fのスポットが3か所(decoF1〜F3)', fSlots.length === 3
  && ['decoF1', 'decoF2', 'decoF3'].every((id) => fSlots.some((s) => s.id === id)),
  fSlots.map((s) => s.id).join(', '));
check('拡張Eのスポットはすべて南の浜辺(半径15.0)にある', eSlots.every((s) => near(s.r, 15.0)));
check('拡張Fのスポットはすべて夕日の入り江(半径16.2)にある', fSlots.every((s) => near(s.r, 16.2)));
check('拡張Eのスポットは新しい外周リングにある(拡張D後の14.5より外、拡張E後の15.6より内)',
  eSlots.every((s) => Math.hypot(s.x, s.z) > 14.5 && Math.hypot(s.x, s.z) < 15.6));
check('拡張Fのスポットは新しい外周リングにある(拡張E後の15.6より外、拡張F後の16.8より内)',
  fSlots.every((s) => Math.hypot(s.x, s.z) > 15.6 && Math.hypot(s.x, s.z) < 16.8));
check('拡張E・Fのスポットは境界岩のあき(港190〜216°・釣り桟橋300〜326°)に入っていない',
  [...eSlots, ...fSlots].every((s) => !(s.deg >= 190 && s.deg <= 216) && !(s.deg >= 300 && s.deg <= 326)),
  [...eSlots, ...fSlots].map((s) => `${s.id}:${s.deg}°`).join(', '));
check('固定スポット同士は3.0以上離れている',
  slots.every((a, i) => slots.every((b, j) => i >= j || dist2(a, b) >= 3.0)),
  (() => {
    let min = Infinity, pair = '';
    slots.forEach((a, i) => slots.forEach((b, j) => {
      if (i < j && dist2(a, b) < min) { min = dist2(a, b); pair = `${a.id}-${b.id}`; }
    }));
    return `最小: ${pair} ${min.toFixed(2)}`;
  })());
const num2 = (re, text) => { const m = text.match(re); if (!m) throw new Error('not found: ' + re); return parseFloat(m[1]); };
const fixedPoints = [
  ['港', num2(/const PORT_POS\s*=\s*\{\s*x:\s*(-?[\d.]+)/, scene), num2(/const PORT_POS\s*=\s*\{[^}]*z:\s*(-?[\d.]+)/, scene)],
  ['畑の丘', 7.0, 1.2],
  ['見晴らし台(270°)', Math.sin(270 * Math.PI / 180) * 12.8, Math.cos(270 * Math.PI / 180) * 12.8],
  ['感謝の広場(0°)', 0, 12.6],
  ['タケオ', num2(/const TAKEO_POS\s*=\s*\{\s*x:\s*(-?[\d.]+)/, scene), num2(/const TAKEO_POS\s*=\s*\{[^}]*z:\s*(-?[\d.]+)/, scene)],
  ['ムキムキマン', num2(/const MUKIMUKI_POS\s*=\s*\{\s*x:\s*(-?[\d.]+)/, scene), num2(/const MUKIMUKI_POS\s*=\s*\{[^}]*z:\s*(-?[\d.]+)/, scene)],
];
check('拡張E・Fのスポットは建物・ランドマークから3.2以上離れている',
  [...eSlots, ...fSlots].every((s) => fixedPoints.every(([name, fx, fz]) => Math.hypot(s.x - fx, s.z - fz) >= 3.2)),
  [...eSlots, ...fSlots].flatMap((s) => fixedPoints.map(([name, fx, fz]) => `${s.id}-${name}:${Math.hypot(s.x - fx, s.z - fz).toFixed(2)}`)).filter((t) => parseFloat(t.split(':')[1]) < 3.2).join(', '));

// ---- 浜辺バンドの小道具の配置 ----
function extractBandProps(name) {
  const m = scene.match(new RegExp('const ' + name + ': ExpansionBandProp\\[\\] = \\[([\\s\\S]*?)\\n\\];'));
  if (!m) throw new Error('band props not found: ' + name);
  return [...m[1].matchAll(/\{ kind: '(\w+)', deg: ([\d.]+), radius: ([\d.]+)(?:, text: '([^']+)')? \}/g)]
    .map((mm) => {
      const deg = Number(mm[2]), r = Number(mm[3]);
      const rad = deg * Math.PI / 180;
      return { kind: mm[1], deg, r, text: mm[4] || null, x: Math.sin(rad) * r, z: Math.cos(rad) * r };
    });
}
const eProps = extractBandProps('EXPANSION_E_BAND_PROPS');
const fProps = extractBandProps('EXPANSION_F_BAND_PROPS');
const SOLID_KINDS = new Set(['palm', 'rock', 'parasol', 'sign']);
const FLAT_KINDS = new Set(['shell', 'starfish', 'tidepool']);

console.log('\n[island-expansion-ef] 浜辺バンドの小道具(南の浜辺・夕日の入り江)');
check('南の浜辺の小道具が15個ある', eProps.length === 15, `実際: ${eProps.length}個`);
check('夕日の入り江の小道具が14個ある', fProps.length === 14, `実際: ${fProps.length}個`);
check('南の浜辺はヤシの木3・岩3・貝殻4・ヒトデ2・潮だまり2・看板1',
  ['palm', 'rock', 'shell', 'starfish', 'tidepool', 'sign'].every((k) =>
    eProps.filter((p) => p.kind === k).length === { palm: 3, rock: 3, shell: 4, starfish: 2, tidepool: 2, sign: 1 }[k]));
check('夕日の入り江はパラソル1・ヤシの木2・岩2・貝殻4・ヒトデ2・潮だまり2・看板1',
  ['parasol', 'palm', 'rock', 'shell', 'starfish', 'tidepool', 'sign'].every((k) =>
    fProps.filter((p) => p.kind === k).length === { parasol: 1, palm: 2, rock: 2, shell: 4, starfish: 2, tidepool: 2, sign: 1 }[k]));
check('南の浜辺の看板の文字が「南の浜辺」', eProps.some((p) => p.kind === 'sign' && p.text === '南の浜辺'));
check('夕日の入り江の看板の文字が「夕日の入り江」', fProps.some((p) => p.kind === 'sign' && p.text === '夕日の入り江'));
check('南の浜辺の小道具はすべて新しい帯(半径14.5〜15.6)の中にある',
  eProps.every((p) => p.r >= 14.5 && p.r <= 15.6), eProps.filter((p) => p.r < 14.5 || p.r > 15.6).map((p) => `${p.kind}${p.deg}°`).join(', '));
check('夕日の入り江の小道具はすべて新しい帯(半径15.6〜16.8)の中にある',
  fProps.every((p) => p.r >= 15.6 && p.r <= 16.8), fProps.filter((p) => p.r < 15.6 || p.r > 16.8).map((p) => `${p.kind}${p.deg}°`).join(', '));
check('浜辺バンドの小道具は境界岩のあき(港190〜216°・釣り桟橋300〜326°)に入っていない',
  [...eProps, ...fProps].every((p) => !(p.deg >= 190 && p.deg <= 216) && !(p.deg >= 300 && p.deg <= 326)),
  [...eProps, ...fProps].filter((p) => (p.deg >= 190 && p.deg <= 216) || (p.deg >= 300 && p.deg <= 326)).map((p) => `${p.kind}${p.deg}°`).join(', '));
check('立体物の小道具は固定スポットから1.5以上離れている',
  [...eProps, ...fProps].filter((p) => SOLID_KINDS.has(p.kind)).every((p) => slots.every((s) => dist2(p, s) >= 1.5)),
  [...eProps, ...fProps].filter((p) => SOLID_KINDS.has(p.kind)).flatMap((p) => slots.map((s) => `${p.kind}${p.deg}-${s.id}:${dist2(p, s).toFixed(2)}`)).filter((t) => parseFloat(t.split(':')[1]) < 1.5).join(', '));
check('立体物の小道具は建物・ランドマークから2.0以上離れている',
  [...eProps, ...fProps].filter((p) => SOLID_KINDS.has(p.kind)).every((p) => fixedPoints.every(([name, fx, fz]) => Math.hypot(p.x - fx, p.z - fz) >= 2.0)),
  [...eProps, ...fProps].filter((p) => SOLID_KINDS.has(p.kind)).flatMap((p) => fixedPoints.map(([name, fx, fz]) => `${p.kind}${p.deg}-${name}:${Math.hypot(p.x - fx, p.z - fz).toFixed(2)}`)).filter((t) => parseFloat(t.split(':')[1]) < 2.0).join(', '));
check('立体物の小道具同士は1.5以上離れている',
  [...eProps, ...fProps].filter((p) => SOLID_KINDS.has(p.kind)).every((a, i, arr) => arr.every((b, j) => i >= j || dist2(a, b) >= 1.5)),
  (() => {
    const solids = [...eProps, ...fProps].filter((p) => SOLID_KINDS.has(p.kind));
    let min = Infinity, pair = '';
    solids.forEach((a, i) => solids.forEach((b, j) => { if (i < j && dist2(a, b) < min) { min = dist2(a, b); pair = `${a.kind}${a.deg}-${b.kind}${b.deg}`; } }));
    return `最小: ${pair} ${min.toFixed(2)}`;
  })());
check('平らな小道具(貝殻・ヒトデ・潮だまり)は立体物から0.8以上離れている',
  [...eProps, ...fProps].filter((p) => FLAT_KINDS.has(p.kind)).every((a) => [...eProps, ...fProps].filter((p) => SOLID_KINDS.has(p.kind)).every((b) => dist2(a, b) >= 0.8)),
  [...eProps, ...fProps].filter((p) => FLAT_KINDS.has(p.kind)).flatMap((a) => [...eProps, ...fProps].filter((p) => SOLID_KINDS.has(p.kind)).map((b) => `${a.kind}${a.deg}-${b.kind}${b.deg}:${dist2(a, b).toFixed(2)}`)).filter((t) => parseFloat(t.split(':')[1]) < 0.8).join(', '));
check('平らな小道具は固定スポットから1.0以上離れている',
  [...eProps, ...fProps].filter((p) => FLAT_KINDS.has(p.kind)).every((a) => slots.every((s) => dist2(a, s) >= 1.0)),
  [...eProps, ...fProps].filter((p) => FLAT_KINDS.has(p.kind)).flatMap((a) => slots.map((s) => `${a.kind}${a.deg}-${s.id}:${dist2(a, s).toFixed(2)}`)).filter((t) => parseFloat(t.split(':')[1]) < 1.0).join(', '));

// ---- 浜辺バンドの見た目の実装 ----
console.log('\n[island-expansion-ef] 浜辺バンドの見た目の実装');
check('貝殻・ヒトデ・潮だまりのビルダーがある(models-scenery.ts)',
  scenery.includes('function buildShellProp')
  && scenery.includes('function buildStarfishProp')
  && scenery.includes('function buildTidePoolProp'));
check('南の浜辺に湿った砂のリングがある(内14.5・外15.6)',
  scene.includes('new THREE.RingGeometry(14.5, 15.6, 48)'));
check('夕日の入り江に湿った砂のリングがある(内15.6・外16.8)',
  scene.includes('new THREE.RingGeometry(15.6, 16.8, 48)'));
check('浜辺バンドは購入レベルで作る(一度だけ・ロード時も復元)',
  scene.includes('function buildExpansionEBandIfNeeded')
  && scene.includes('function buildExpansionFBandIfNeeded')
  && scene.includes('expansionEBandBuilt')
  && scene.includes('expansionFBandBuilt')
  && /function buildExpansionEBandIfNeeded[\s\S]*?getIslandExpansionLevel\(\) < 2/.test(scene)
  && /function buildExpansionFBandIfNeeded[\s\S]*?getIslandExpansionLevel\(\) < 3/.test(scene));
check('浜辺バンドは境界の同期から呼ばれる(購入時・ロード時)',
  scene.includes('buildExpansionEBandIfNeeded()')
  && scene.includes('buildExpansionFBandIfNeeded()')
  && /function syncIslandBoundaryVisuals[\s\S]*?buildExpansionEBandIfNeeded\(\)[\s\S]*?buildExpansionFBandIfNeeded\(\)/.test(scene));
check('立体物の小道具に当たり判定を付ける(ヤシの木・岩・パラソル・看板)',
  scene.includes('EXPANSION_BAND_OBSTACLE_RADII')
  && scene.includes("registerIslandDynamicObstacle(`${keyPrefix}-${prop.kind}-${index}`")
  || scene.includes('registerIslandDynamicObstacle('));
check('波紋が島の半径に追従する(砂浜の下に隠れない)',
  scene.includes('function syncOceanRipplesForRadius')
  && scene.includes('ripple.radius = radius + 1.2 + ripple.band * 2.25')
  && /function syncIslandBoundaryVisuals[\s\S]*?syncOceanRipplesForRadius\(radius\)/.test(scene));
check('波紋に帯番号(band)が付いている',
  scene.includes('band: (i % 3)'));

// ---- ムキムキマンの案内と購入フロー(vm) ----
console.log('\n[island-expansion-ef] ムキムキマンの案内と購入フロー(E)');
resetFlow();
setCleared(12);
ctx.coins = 6000;
vm.runInContext('setIslandExpansionLevel(1); talkToMukimukiMan();', ctx);
check('話しかけると用件メニューが出る(D購入済み・ステージ12クリア・E未購入)',
  calls.dialogue.length === 1
  && calls.dialogue[0].some((l) => l.choice && l.choice.some((c) => c.label === '島を広げる')),
  `dialogue回数: ${calls.dialogue.length}`);
chooseErrand('島を広げる');
check('「島を広げる」を選ぶと拡張Eの案内のセリフが出る',
  calls.dialogue.length === 2
  && calls.dialogue[1][1].text.includes('5000コイン')
  && calls.dialogue[1][1].text.includes('南の浜辺'),
  `dialogue回数: ${calls.dialogue.length}`);
check('案内のあと確認ダイアログが出て、価格5000Gと所持金6000Gが文面に入る',
  calls.confirm.length === 1
  && calls.confirm[0].message.includes('5000')
  && calls.confirm[0].message.includes('6000')
  && calls.confirm[0].message.includes('拡張E')
  && calls.confirm[0].yesLabel === '広げる'
  && calls.confirm[0].noLabel === 'やめる',
  calls.confirm[0] ? calls.confirm[0].message : 'ダイアログなし');
calls.confirm[0].onYes();
check('「広げる」を選ぶとコインが5000引かれて1000になる', ctx.coins === 1000, `所持金: ${ctx.coins}`);
check('購入するとislandExpansionLevelが2になる', vm.runInContext('getIslandExpansionLevel();', ctx) === 2);
check('購入するとセーブされる', calls.save.length === 1 && calls.save[0] === false);
check('購入すると工事の演出が始まる(ハンマー振りの終了時刻が未来)',
  vm.runInContext('mukimukiHammeringUntil', ctx) > performance.now());
check('工事のセリフのあと、島の境界が広がる(購入前の半径14.5を渡す)',
  calls.boundary.length === 1 && near(calls.boundary[0], 14.5), `渡された半径: ${calls.boundary.join(', ')}`);
check('工事のあと「南の浜辺ができたよ」のトーストが出る', calls.toast.some((t) => t.includes('南の浜辺ができた')));
check('工事のあと完成のセリフが出る(南の浜辺・デコスポット3か所)',
  calls.dialogue.some((lines) => lines.some((l) => l.text && l.text.includes('南の浜辺ができた')))
  && calls.dialogue.some((lines) => lines.some((l) => l.text && l.text.includes('3か所'))));

resetFlow();
setCleared(12);
ctx.coins = 3000;
vm.runInContext('setIslandExpansionLevel(1); talkToMukimukiMan();', ctx);
chooseErrand('島を広げる');
check('お金が足りないときは確認ダイアログが出ず、足りない旨のセリフが出る(E)',
  calls.confirm.length === 0
  && calls.dialogue.length === 3
  && calls.dialogue[2][0].text.includes('3000')
  && calls.dialogue[2][0].text.includes('5000コイン'),
  `dialogue回数: ${calls.dialogue.length}, confirm回数: ${calls.confirm.length}`);

resetFlow();
ctx.coins = 6000;
vm.runInContext('buyIslandExpansionE();', ctx);
check('Dを買っていないとEは直接買えない(コイン・レベル不変)',
  ctx.coins === 6000 && vm.runInContext('getIslandExpansionLevel();', ctx) === 0 && calls.boundary.length === 0);

resetFlow();
ctx.coins = 3000;
vm.runInContext('setIslandExpansionLevel(1); buyIslandExpansionE();', ctx);
check('D購入済み・お金が足りなければEは買えない(コイン・レベル不変、トーストあり)',
  ctx.coins === 3000
  && vm.runInContext('getIslandExpansionLevel();', ctx) === 1
  && calls.toast.some((t) => t.includes('コインが足りない'))
  && calls.boundary.length === 0);

resetFlow();
ctx.coins = 20000;
vm.runInContext('setIslandExpansionLevel(2); buyIslandExpansionE();', ctx);
check('すでにE購入済みなら二重購入できない(コイン・境界不変)',
  ctx.coins === 20000 && calls.boundary.length === 0 && calls.save.length === 0);

resetFlow();
setCleared(12);
ctx.coins = 5000;
vm.runInContext('setIslandExpansionLevel(0); talkToMukimukiMan();', ctx);
chooseErrand('島を広げる');
check('D未購入ならEよりDの案内が先に出る(順番購入)',
  calls.dialogue.length === 2 && calls.dialogue[1] === ctx.STORY.mukimukiExpansionOffer
  && calls.confirm.length === 1 && calls.confirm[0].message.includes('2000'));

resetFlow();
setCleared(11);
ctx.coins = 20000;
vm.runInContext('setIslandExpansionLevel(1); talkToMukimukiMan();', ctx);
check('ステージ12未クリアならEの案内は出ない(日常会話になる)',
  calls.dialogue.length === 1 && calls.dialogue[0][0].text === '日常会話' && calls.confirm.length === 0);

console.log('\n[island-expansion-ef] ムキムキマンの案内と購入フロー(F)');
resetFlow();
setCleared(15);
ctx.openedChestIds = new Set(['stage-cleared:16']);
ctx.coins = 12000;
vm.runInContext('setIslandExpansionLevel(2); talkToMukimukiMan();', ctx);
chooseErrand('島を広げる');
check('「島を広げる」を選ぶと拡張Fの案内のセリフが出る(E購入済み・ステージ16クリア・F未購入)',
  calls.dialogue.length === 2
  && calls.dialogue[1][0].text.includes('夕日の入り江')
  && calls.dialogue[1][1].text.includes('10000コイン'),
  `dialogue回数: ${calls.dialogue.length}`);
check('案内のあと確認ダイアログが出て、価格10000Gと所持金12000Gが文面に入る',
  calls.confirm.length === 1
  && calls.confirm[0].message.includes('10000')
  && calls.confirm[0].message.includes('12000')
  && calls.confirm[0].message.includes('拡張F')
  && calls.confirm[0].yesLabel === '広げる'
  && calls.confirm[0].noLabel === 'やめる',
  calls.confirm[0] ? calls.confirm[0].message : 'ダイアログなし');
calls.confirm[0].onYes();
check('「広げる」を選ぶとコインが10000引かれて2000になる', ctx.coins === 2000, `所持金: ${ctx.coins}`);
check('購入するとislandExpansionLevelが3になる', vm.runInContext('getIslandExpansionLevel();', ctx) === 3);
check('購入するとセーブされる', calls.save.length === 1 && calls.save[0] === false);
check('工事のセリフのあと、島の境界が広がる(購入前の半径15.6を渡す)',
  calls.boundary.length === 1 && near(calls.boundary[0], 15.6), `渡された半径: ${calls.boundary.join(', ')}`);
check('工事のあと「夕日の入り江ができたよ」のトーストが出る', calls.toast.some((t) => t.includes('夕日の入り江ができた')));
check('工事のあと完成のセリフが出る(島は最大・パラソル)',
  calls.dialogue.some((lines) => lines.some((l) => l.text && l.text.includes('島は最大')))
  && calls.dialogue.some((lines) => lines.some((l) => l.text && l.text.includes('パラソル'))));

resetFlow();
setCleared(15);
ctx.openedChestIds = new Set(['stage-cleared:16']);
ctx.coins = 5000;
vm.runInContext('setIslandExpansionLevel(2); talkToMukimukiMan();', ctx);
chooseErrand('島を広げる');
check('お金が足りないときは確認ダイアログが出ず、足りない旨のセリフが出る(F)',
  calls.confirm.length === 0
  && calls.dialogue.length === 3
  && calls.dialogue[2][0].text.includes('5000')
  && calls.dialogue[2][0].text.includes('10000コイン'),
  `dialogue回数: ${calls.dialogue.length}, confirm回数: ${calls.confirm.length}`);

resetFlow();
ctx.coins = 20000;
vm.runInContext('setIslandExpansionLevel(1); buyIslandExpansionF();', ctx);
check('Eを買っていないとFは直接買えない(コイン・レベル不変)',
  ctx.coins === 20000 && vm.runInContext('getIslandExpansionLevel();', ctx) === 1 && calls.boundary.length === 0);

resetFlow();
ctx.coins = 20000;
vm.runInContext('setIslandExpansionLevel(3); buyIslandExpansionF();', ctx);
check('すでにF購入済みなら二重購入できない(コイン・境界不変)',
  ctx.coins === 20000 && calls.boundary.length === 0 && calls.save.length === 0);

resetFlow();
setCleared(15);
ctx.openedChestIds = new Set();
ctx.coins = 20000;
vm.runInContext('setIslandExpansionLevel(2); talkToMukimukiMan();', ctx);
check('ステージ16未クリアならFの案内は出ない(日常会話になる)',
  calls.dialogue.length === 1 && calls.dialogue[0][0].text === '日常会話' && calls.confirm.length === 0);

resetFlow();
setCleared(15);
ctx.openedChestIds = new Set(['stage-cleared:16']);
ctx.coins = 20000;
vm.runInContext('setIslandExpansionLevel(1); talkToMukimukiMan();', ctx);
chooseErrand('島を広げる');
check('E未購入ならFよりEの案内が先に出る(順番購入)',
  calls.dialogue.length === 2
  && calls.dialogue[1][1].text.includes('5000コイン')
  && calls.dialogue[1][1].text.includes('南の浜辺')
  && calls.confirm.length === 1 && calls.confirm[0].message.includes('5000'));

// ---- セーブ・見た目・チェーン ----
console.log('\n[island-expansion-ef] セーブ・見た目・チェーン');
check('セーブ項目islandExpansionLevelは0〜3を扱える(ロード時の丸め)',
  save.includes('islandExpansionLevel?: number;')
  && save.includes('Math.max(0, Math.min(3, Math.floor(data.islandExpansionLevel)))'));
check('島の境界の同期で地面(砂浜)と影の範囲も広げる(半径+0.8の砂浜・半径+2の影)',
  scene.includes('function syncIslandGroundForRadius')
  && scene.includes('syncIslandGroundForRadius(radius)')
  && scene.includes('const sandScale = Math.max(1, (radius + 0.8) / 14.2)')
  && scene.includes('const shadowHalf = Math.max(14.5, radius + 2)'));
check('拡張E・Fの購入フローがムキムキマンの会話に組み込まれている',
  scene.includes('function talkToMukimukiMan')
  && scene.includes('showMukimukiExpansionOfferE')
  && scene.includes('showMukimukiExpansionOfferF')
  && scene.includes('function buyIslandExpansionE') && scene.includes('window.buyIslandExpansionE')
  && scene.includes('function buyIslandExpansionF') && scene.includes('window.buyIslandExpansionF'));
check('この機能で新しいCSSは要らない(会話・確認ダイアログ・トーストの既存UIだけ)',
  !style.includes('island-expansion') && !style.includes('expansion-e') && !style.includes('expansion-f'));
check('package.jsonのnpm testのチェーンにこのテストが追加されている',
  pkg.includes('node test/test_island_expansion_ef.js'));

console.log(`\n[island-expansion-ef] ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
