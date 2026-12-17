/**
 * test/test_pirate_material_cycle.js — 海賊と素材の循環 (2026/12/06 作り直し)
 * 旧 test_festival_pirate_cycle.js の後継。おまつり・畑の削除に伴い、
 * おまつり側の検証を外し、海賊・オアシス交換・素材付与・組み合わせ料理の
 * 検証を新仕様(素材は付与と購入で増え、丘の成長は増えない)へ追随させた。
 * 実行方法: node test/test_pirate_material_cycle.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const sailingSrcForPirates = fs.readFileSync(path.join(__dirname, '..', 'js', 'sailing.ts'), 'utf8');
const eventSrc = fs.readFileSync(path.join(root, 'js', 'event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
const compostSrc = fs.readFileSync(path.join(root, 'js', 'island-compost.ts'), 'utf8');
const lifeSrc = fs.readFileSync(path.join(root, 'js', 'island-life.ts'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const packageJson = fs.readFileSync(path.join(root, 'package.json'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function runJsIn(ctx, code, ret) {
  const js = transformSync(path.join(root, 'js', 'event-stage.ts'), code).code;
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

// ---------- 共通のDOMモック ----------
class Group {
  constructor() { this.children = []; this.position = { set() {} }; }
  add(child) { this.children.push(child); child.parent = this; }
  remove(child) { this.children.splice(this.children.indexOf(child), 1); }
  traverse(callback) {
    callback(this);
    this.children.forEach(child => child.traverse ? child.traverse(callback) : callback(child));
  }
}
class Mesh extends Group {
  constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; this.scale = { set() {} }; }
}
class Geometry { dispose() {} }
const makeElement = () => {
  const classes = new Set();
  return {
    style: { display: '', setProperty() {}, removeProperty() {} },
    dataset: {},
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
    offsetWidth: 0,
    textContent: '',
    innerHTML: '',
    setAttribute(name, value) { this[name] = value; },
    removeAttribute() {},
    addEventListener() {},
    querySelectorAll() { return []; },
  };
};

// ---------- 土台: 素材を直接もらう ----------
console.log('--- 土台: 素材の付与 ---');
const compostContext = {
  THREE: {
    Group, Mesh, MeshStandardMaterial: class {}, SphereGeometry: Geometry, ConeGeometry: Geometry, CylinderGeometry: Geometry,
  },
  islandScene: { add() {} },
  document: {
    getElementById() { return makeElement(); },
    querySelector() { return makeElement(); },
  },
  window: { setTimeout() { return 1; }, clearTimeout() {} },
  showToast() {},
  saveGame: () => true,
};
// 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
if (!compostContext.performance) compostContext.performance = performance;
if (!compostContext.window) compostContext.window = compostContext;
if (!compostContext.setTimeout) compostContext.setTimeout = setTimeout;
if (!compostContext.clearTimeout) compostContext.clearTimeout = clearTimeout;
vm.createContext(compostContext);
vm.runInContext(transformSync('island-compost.ts', compostSrc).code, compostContext);
const compost = (expr) => vm.runInContext(expr, compostContext);

compost(`restoreCompostSaveState({ growth: 0, berries: 0, nuts: 0 })`);
compost(`restoreFieldSaveState({ vegetable: 0, herb: 0, melon: 0 })`);
compost(`grantFieldHarvest('vegetable', 2)`);
check('素材(やさい)を直接もらえる', compost(`getFieldSaveState().vegetable`) === 2);
compost(`grantFieldHarvest('herb', 1)`);
check('素材(ハーブ)を直接もらえる', compost(`getFieldSaveState().herb`) === 1);
compost(`grantFieldHarvest('nuts', 3)`);
check('素材(木の実)は木の実の財布に入る', compost(`getCompostSaveState().nuts`) === 3);
compost(`grantFieldHarvest('vegetable', 0)`);
compost(`grantFieldHarvest('herb', -2)`);
check('0以下の素材はもらえない', compost(`getFieldSaveState().vegetable`) === 2 && compost(`getFieldSaveState().herb`) === 1);
check('素材の付与でセーブ状態は在庫だけになる', JSON.stringify(compost(`getCompostSaveState()`)) === JSON.stringify({ berries: 0, nuts: 3 }));
compost(`restoreFieldSaveState({ vegetable: 0, herb: 0, melon: 0 })`);
check('素材の状態はセーブ・復元できる',
  JSON.stringify(compost(`getFieldSaveState()`)) === JSON.stringify({ vegetable: 0, herb: 0, melon: 0 }));

// ---------- 磨き: 組み合わせ料理の名前 ----------
console.log('--- 磨き: 組み合わせ料理の名前 ---');
const lifeElements = new Map();
const fieldStock = { vegetable: 3, herb: 2, nuts: 2, berries: 1, melon: 0 };
const lifeFishStock = [{ name: 'タイ' }, { name: 'タイ' }, { name: 'ブリ' }, { name: 'アジ' }];
const lifeContext = {
  // 2026/12/16: island-life.ts が住民の仮想時計の初期値に performance.now() を
  // 使うようになったため、ブラウザ同様に performance を渡す（モック不足の修正）。
  performance,
  document: {
    getElementById(id) {
      if (!lifeElements.has(id)) lifeElements.set(id, makeElement());
      return lifeElements.get(id);
    },
    querySelectorAll() { return []; },
  },
  window: {
    setTimeout(fn) { if (typeof fn === 'function') fn(); return 1; },
    clearTimeout() {},
    getFieldHarvestCounts: () => ({ ...fieldStock }),
    consumeFieldHarvest: (kind) => {
      if ((fieldStock[kind] || 0) <= 0) return false;
      fieldStock[kind]--;
      return true;
    },
  },
  showToast() {},
  saveGame: () => true,
  openModal() {},
  closeModal() {},
  fishFoodCount: 4,
  fishInventory: { 'タイ': 2, 'ブリ': 1, 'アジ': 1 },
  fishStock: lifeFishStock,
  consumeOneFish: (mode, kind, speciesName) => {
    const i = lifeFishStock.findIndex(f => f.name === speciesName);
    if (i < 0) return null;
    return lifeFishStock.splice(i, 1)[0];
  },
  FISH_SPECIES: [
    { name: 'アジ', eatRestore: 1 }, { name: 'イワシ', eatRestore: 1 }, { name: 'サバ', eatRestore: 2 },
    { name: 'タイ', eatRestore: 2 }, { name: 'ヒラメ', eatRestore: 2 },
    { name: 'ブリ', eatRestore: 3 }, { name: 'マグロ', eatRestore: 4 },
  ],
  getNutrientOfFish: (name) => ({ 'アジ': 'protein', 'イワシ': 'protein', 'サバ': 'protein', 'タイ': 'mineral', 'ヒラメ': 'mineral', 'ブリ': 'fat', 'マグロ': 'fat' }[name] || 'protein'),
  NUTRIENT_NAMES: { protein: 'たんぱく質', vitamin: 'ビタミン', carb: '炭水化物', fat: '脂質', mineral: 'ミネラル' },
};
// 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
if (!lifeContext.performance) lifeContext.performance = performance;
if (!lifeContext.window) lifeContext.window = lifeContext;
if (!lifeContext.setTimeout) lifeContext.setTimeout = setTimeout;
if (!lifeContext.clearTimeout) lifeContext.clearTimeout = clearTimeout;
vm.createContext(lifeContext);
vm.runInContext(transformSync('island-life.ts', lifeSrc).code, lifeContext);
const life = (expr) => vm.runInContext(expr, lifeContext);

check('組み合わせ料理に材料ごとの名前が付く(やさい・ハーブ・木の実)',
  life(`getComboMealName('vegetable')`) === 'やさいたっぷりスープ'
  && life(`getComboMealName('herb')`) === 'ハーブソテー'
  && life(`getComboMealName('nuts')`) === '木の実の炊きこみ');
check('知らない材料の名前は汎用のまま', life(`getComboMealName('seaweed')`) === '組み合わせ料理');
{
  const meal = life(`buildComboMeal('タイ', 'herb')`);
  check('組み合わせ料理の出来上がりの名前が材料で決まる(タイのハーブソテー)',
    meal.name === 'ハーブソテー' && meal.fishName === 'タイ' && meal.nutrient === 'mineral');
  const vegMeal = life(`buildComboMeal('アジ', 'vegetable')`);
  check('やさいの組み合わせ料理の名前も変わる', vegMeal.name === 'やさいたっぷりスープ' && vegMeal.nutrient === 'vitamin');
}
check('基本5レシピの名前は変わっていない (+2026/12/04 ed: きなこだんごが末尾に追加された)',
  JSON.stringify(life(`MEAL_RECIPES.map(r => r.name)`)) === JSON.stringify(['ぽかぽかおべんとう', 'やさいスープ', 'キラキラおにぎり', 'バターさかなソテー', 'うみのミネラルしる', 'きなこだんご']));
check('組み合わせの計算(会心は確率標準Bで6%)',
  life(`computeComboMeal('タイ', 'herb').critBonus`) === 0.06
  && life(`computeComboMeal('ブリ', 'nuts').atkMult`) === 1.15
  && life(`computeComboMeal('アジ', 'vegetable').uses`) === 2);
life(`cookComboMeal('タイ', 'herb')`);
check('組み合わせ料理を作ると名前つきでおべんとうになる',
  life(`cookedMeals.length`) === 1 && life(`cookedMeals[0].name`) === 'ハーブソテー'
  && life(`cookedMeals[0].fishName`) === 'タイ');
check('出来上がりの表示にも新しい名前が出る', lifeElements.get('cooking-result').textContent.includes('ハーブソテー'));
{
  // 旧おまつり限定メニューの所持分は、効果インライン保存のまま使える
  life(`addCookedMeal({ name: 'おまつりやきとり', description: '攻撃力が15%アップ', atkMult: 1.15, poisonResist: 0, critBonus: 0, uses: 1, nutrient: 'protein' })`);
  check('できあがりのおべんとうを1つ追加できる(旧限定メニューの所持分)',
    life(`cookedMeals.length`) === 2 && life(`cookedMeals[1].name`) === 'おまつりやきとり'
    && life(`getCookingSaveState().activeMealName`) === 'おまつりやきとり');
  const saved = life(`getCookingSaveState()`);
  life(`restoreCookingSaveState({ cookedMeals: [], activeMealName: null })`);
  check('おべんとうを全部消せる', life(`cookedMeals.length`) === 0);
  life('restoreCookingSaveState(' + JSON.stringify(saved) + ')');
  check('追加したおべんとうはセーブ・復元できる(栄養つき)',
    life(`cookedMeals.length`) === 2 && life(`cookedMeals[1].nutrient`) === 'protein'
    && life(`getCookingSaveState().activeMealName`) === 'おまつりやきとり');
  life(`addCookedMeal(null)`);
  life(`addCookedMeal({ name: 'こわれたおべんとう' })`);
  check('おかしなおべんとうは追加されない', life(`cookedMeals.length`) === 2);
}

// ---------- 実り交換・イベント説明の削除 (2026/12/09) ----------
console.log('--- 実り交換・イベント説明の削除と旅人の守りの移設 ---');
check('実り交換の品目表・モーダル・実行関数が残っていない',
  !eventSrc.includes('HARVEST_TRADES') && !eventSrc.includes('openHarvestTradeModal')
  && !eventSrc.includes('function tradeHarvestItem') && !eventSrc.includes('harvest-trade-modal'));
check('イベント説明の会話が残っていない',
  !eventSrc.includes('function showEventHelpDialogue') && !eventSrc.includes("label: 'イベントの話を聞く'"));
check('タケオの用件は「さかなを あげる」と「やめる」だけ',
  /function talkToTakeoErrand[\s\S]*?label: 'さかなを あげる'[\s\S]*?label: 'やめる'/.test(eventSrc)
  && !eventSrc.includes("label: '実りを交換する'"));
check('魚50ぴきでイベント105が解放される仕組みは残っている',
  eventSrc.includes('FISH_GRUDGE_UNLOCK_FISH = 50') && eventSrc.includes('function giveFishToTakeo'));
check('初回会話の採集依頼解放は残っている',
  /function talkToTakeoErrand[\s\S]*?islandForageQuestAccepted = true/.test(eventSrc));
{
  // 交換品は店や他の経路で手に入る (入手不能が出ていないこと)
  const shopSrc = fs.readFileSync(path.join(root, 'js', 'island-shop.ts'), 'utf8');
  const decoSrc = fs.readFileSync(path.join(root, 'js', 'island-decoration.ts'), 'utf8');
  check('薬3種はどうぐやで買える',
    shopSrc.includes('btn-buy-potion') && shopSrc.includes('btn-buy-mp-potion') && shopSrc.includes('btn-buy-revive'));
  check('やさい・ハーブ・えさはどうぐやで買える',
    shopSrc.includes("grantFieldHarvest(item.kind, count)") && shopSrc.includes('buyBait'));
  check('干し網・看板はどうぐやで買える',
    /key: 'dryingnet'[^}]*source: 'shop'/.test(decoSrc) && /key: 'signboard'[^}]*source: 'shop'/.test(decoSrc));
}
{
  // 「旅人の守り」は難破船3回クリアの追加報酬で1回だけ渡る
  const grantSrc = extractFunction(eventSrc, 'function grantEventChapterRewards(');
  const wreckSrc = extractFunction(eventSrc, 'function grantEventWreckClearRewards(');
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  const charmSrc = extractFunction(eventSrc, 'function ownsTravelerCharm(');
  check('難破船報酬と旅人の守り判定の関数が抜き出せる', !!grantSrc && !!wreckSrc && !!scaleSrc && !!charmSrc);
  if (grantSrc && wreckSrc && scaleSrc && charmSrc) {
    const makeCtx = (initialInv) => {
      const compostState = { berries: 0, nuts: 0, growth: 0 };
      const ctx = {
        console,
        window: {
          getCompostSaveState: () => compostState,
          restoreCompostSaveState: (st) => { compostState.berries = st.berries; compostState.nuts = st.nuts; compostState.growth = st.growth; },
          coins: 0, playerEquipInventory: initialInv.slice(),
          getAllFighters: () => [],
          updateCurrencyUI() {}, saveGame() {}, showToast() {},
        },
      };
      // 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
      if (!ctx.performance) ctx.performance = performance;
      if (!ctx.window) ctx.window = ctx;
      if (!ctx.setTimeout) ctx.setTimeout = setTimeout;
      if (!ctx.clearTimeout) ctx.clearTimeout = clearTimeout;
      vm.createContext(ctx);
      const code = 'let eventGardenProgress = { wreckClears: 0, claimedWreckMilestones: [] };\n'
        + scaleSrc + '\n' + charmSrc + '\n' + grantSrc + '\n' + wreckSrc;
      const grant = runJsIn(ctx, code, 'grantEventWreckClearRewards');
      return { ctx, grant, compostState };
    };
    const a = makeCtx([]);
    const r1 = a.grant();
    const r2 = a.grant();
    const r3 = a.grant();
    check('難破船1・2回クリアでは旅人の守りは渡らない',
      !r1.messages.some(m => m.includes('旅人の守り')) && !r2.messages.some(m => m.includes('旅人の守り'))
      && a.ctx.window.playerEquipInventory.length === 1);
    check('難破船3回クリアで旅人の守りが渡る',
      r3.messages.some(m => m.includes('限定装備「旅人の守り」を手に入れた'))
      && a.ctx.window.playerEquipInventory[0].name === '旅人の守り'
      && a.ctx.window.playerEquipInventory[0].rarity === 4
      && a.ctx.window.playerEquipInventory[0].hpBonus === 30
      && a.ctx.window.playerEquipInventory[0].atkBonus === 8);
    const r4 = a.grant();
    check('4回目以降は重複して渡らない',
      !r4.messages.some(m => m.includes('旅人の守り')) && a.ctx.window.playerEquipInventory.length === 1);
    check('難破船の実り報酬は残っている (初回 野いちご6・木の実5)',
      a.compostState.berries === 6 + 2 + 2 + 4 + 2 && a.compostState.nuts === 5 + 1 + 1 + 3 + 1);
    const b = makeCtx([{ id: 'x', name: '旅人の守り', part: '服', rarity: 4, hpBonus: 30, atkBonus: 8 }]);
    b.grant(); b.grant();
    const rb3 = b.grant();
    check('すでに持っているときは3回クリアでも渡らない',
      !rb3.messages.some(m => m.includes('旅人の守り')) && b.ctx.window.playerEquipInventory.length === 1);
  }
}

// ---------- 海賊C: オアシス削除後の移設 (2026/12/07) ----------
console.log('--- 海賊C: オアシス削除後の移設 ---');
check('海賊の踏みつけ撃破の仕組みは削除されている', !eventSrc.includes('function defeatEventGardenFoe'));
check('船長の影の撃破の仕組みは削除されている', !eventSrc.includes('function defeatEventGardenBoss'));
check('海賊の報酬はイベント章の報酬に残っている', eventSrc.includes('grantEventChapterRewards'));

// ---------- 既存の仕組みが残っている ----------
console.log('--- 既存の仕組みが残っている ---');
check('おまつりへの導線が残っていない',
  !eventSrc.includes('openFestivalModal') && !eventSrc.includes('おまつり屋台通りへ'));
check('海賊: タケオの用件はさかなをあげるだけ (2026/12/09)', /function talkToTakeoErrand[\s\S]*?giveFishToTakeo/.test(eventSrc) && !eventSrc.includes('openHarvestTradeModal'));
// 2026/12/08 変更: 確認ダイアログではなく会話ボックス内の選択肢で選ぶ
check('タケオの用件に「さかなを あげる」があり説明文はない',
  eventSrc.includes("label: 'さかなを あげる'")
  && eventSrc.includes('function giveFishToTakeo')
  && eventSrc.includes('FISH_GRUDGE_UNLOCK_FISH = 50')
  && !eventSrc.includes('集めた野いちご・木の実は、俺と交換できるぞ'));
check('魚のうらみ(105)の登録と解放条件がある',
  (() => {
    const configSrc = fs.readFileSync('js/config.ts', 'utf-8');
    const islandSrc = fs.readFileSync('js/island-stage.ts', 'utf-8');
    const mazeSrc = fs.readFileSync('js/maze-stage14-16.ts', 'utf-8');
    return configSrc.includes("105: '魚のうらみ'")
      && configSrc.includes('105: 80')
      && configSrc.includes('105: [18, 19, 20, 21, 22, 88, 89]')
      && islandSrc.includes('stageNo === 105')
      && islandSrc.includes('fishGivenToTakeo')
      && mazeSrc.includes('setupStage105Floor1')
      && mazeSrc.includes('runEventFishGrudgeFinale')
      && eventSrc.includes("grantEventChapterRewards('fishGrudge')");
  })());
check('タケオの用件は会話の選択肢で選ぶ', /function talkToTakeoErrand[\s\S]*?choiceTitle: 'タケオへの ようじ'/.test(eventSrc) && !/function talkToTakeoErrand[\s\S]*?openConfirmDialog/.test(eventSrc.slice(eventSrc.indexOf('function talkToTakeoErrand'), eventSrc.indexOf('function talkToTakeoErrand') + 2000)));
check('海賊: タケオの案内に畑への導線が無い', !eventSrc.includes('島の「畑」も見てみてね'));
check('海賊: 103章の報酬とフィナーレが残っている', /function grantEventMarketClearRewards/.test(eventSrc) && /function runEventMarketFinale/.test(eventSrc));
check('海賊: 3種類の海賊は海の敵船に移設されている', sailingSrcForPirates.includes('SAIL_PIRATE_TYPE_IDX'));
check('海賊: 船長の影の仕組みは削除されている', !eventSrc.includes('eventGardenBossCooldown'));
{
  const restoreSrc = extractFunction(eventSrc, 'function restoreEventGardenSaveState(');
  const getSrc = extractFunction(eventSrc, 'function getEventGardenSaveState(');
  check('イベント進行のセーブ・復元関数が抜き出せる', !!restoreSrc && !!getSrc);
  if (restoreSrc && getSrc) {
    const ctx = { console, window: {} };
    // 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
    if (!ctx.performance) ctx.performance = performance;
    if (!ctx.window) ctx.window = ctx;
    if (!ctx.setTimeout) ctx.setTimeout = setTimeout;
    if (!ctx.clearTimeout) ctx.clearTimeout = clearTimeout;
    vm.createContext(ctx);
    const code = 'let eventGardenProgress = {};\nfunction updateEventGardenQuestHud(){}\n' + restoreSrc + '\n' + getSrc;
    const fns = runJsIn(ctx, code, '{ restoreEventGardenSaveState, getEventGardenSaveState }');
    fns.restoreEventGardenSaveState({ killsSinceBoss: 5, marketClears: 2, piratesDefeated: 9 });
    check('章のクリア回数がセーブ・復元される (オアシス項目は捨てられる)',
      fns.getEventGardenSaveState().marketClears === 2 && fns.getEventGardenSaveState().killsSinceBoss === undefined);
    fns.restoreEventGardenSaveState({});
    check('旧セーブ(未設定)でも復元できる', fns.getEventGardenSaveState().marketClears === 0);
  }
}
{
  const grantSrc = extractFunction(eventSrc, 'function grantEventChapterRewards(');
  const marketSrc = extractFunction(eventSrc, 'function grantEventMarketClearRewards(');
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  check('市場報酬の関数が抜き出せる', !!grantSrc && !!marketSrc && !!scaleSrc);
  if (grantSrc && marketSrc && scaleSrc) {
    const compostState = { berries: 0, nuts: 0, growth: 0 };
    const ctx = {
      console,
      window: {
        getCompostSaveState: () => compostState,
        restoreCompostSaveState: (s) => { compostState.berries = s.berries; compostState.nuts = s.nuts; compostState.growth = s.growth; },
        coins: 0, updateCurrencyUI() {}, saveGame() {}, showToast() {},
      },
    };
    // 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
    if (!ctx.performance) ctx.performance = performance;
    if (!ctx.window) ctx.window = ctx;
    if (!ctx.setTimeout) ctx.setTimeout = setTimeout;
    if (!ctx.clearTimeout) ctx.clearTimeout = clearTimeout;
    vm.createContext(ctx);
    const code = 'let eventGardenProgress = { marketClears: 0, claimedMarketMilestones: [] };\nfunction updateEventGardenQuestHud(){}\n'
      + scaleSrc + '\n' + grantSrc + '\n' + marketSrc;
    const grant = runJsIn(ctx, code, 'grantEventMarketClearRewards');
    const first = grant();
    check('市場初回クリアで報酬が出る(野いちご9・木の実7)', first.firstClear === true && compostState.berries === 9 && compostState.nuts === 7);
    check('市場報酬にまつりの実りが含まれない', !first.messages.some(m => m.includes('まつりの実り')) && !('festivalFruits' in compostState));
  }
}
check('料理C: 組み合わせの材料と相性ぴったりが残っている',
  lifeSrc.includes('COMBO_INGREDIENTS') && lifeSrc.includes('相性ぴったり') && lifeSrc.includes('computeComboMeal'));

// ---------- 実り交換モーダルの除去と、おまつり・畑CSSの除去 ----------
{
  check('実り交換モーダルの描画クラスが残っていない (2026/12/09)',
    !eventSrc.includes('harvest-trade-title') && !eventSrc.includes('harvest-trade-stock')
    && !eventSrc.includes('harvest-trade-item'));
  check('おまつり・畑のCSSが残っていない',
    !cssSrc.includes('.festival-') && !cssSrc.includes('#field-modal')
    && !cssSrc.includes('.field-crop') && !cssSrc.includes('.field-match-note'));
}
check('npm test のチェーンに新しいテストが追加されている', packageJson.includes('test_pirate_material_cycle.js'));

console.log(`\n海賊・素材循環のテスト: ${failed === 0 ? 'all passed' : failed + '件 不合格'}`);
process.exit(failed ? 1 : 0);
