/*
  デコレモードの刷新 (2026/12/03 追加・cz) のテスト
  ・家具が7種→17種に増え、テーマ別・入手ルート別に分かれていること
  ・ピッカーに所持数0の種類もグレー表示で出る＋お店への導線があること
  ・(2026/12/06 宝箱レア度で変更) 家具は金の宝箱から出るようになり、宝箱限定は
    カップケーキ・光るキノコ・ウィルオウィスプ・トロフィーの4種になったこと
  ・金の宝箱の装備レア度がステージ進行で段階的に変わること
  ・じゆう配置の上限が基本25・拡張Dありで30になること
  ・可動物(噴水・街灯・ベンチ・ヤシの木・外周の岩)の位置がセーブ・復元されること
  ・入手ルート(ダイヤショップ限定・おまつりスタンプ・実り交換)があること
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const deco = read('js/island-decoration.ts');
const config = read('js/config.ts');
const maze = read('js/maze-generate.ts');
const shop = read('js/island-shop.ts');
const eventStage = read('js/event-stage.ts');
const save = read('js/save.ts');
const scene = read('js/island-scene.ts');
const css = read('css/style.css');
const html = read('index.html');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---- ソースから配列リテラルを抜き出して評価する小物 ----
// (build/give の中身は呼ばれないので、未定義の名前が入っていても評価できる)
function extractArrayLiteral(src, constName) {
  const start = src.indexOf(`const ${constName}`);
  if (start < 0) throw new Error(`const not found: ${constName}`);
  // 型注釈(Array<...number[]> や () => void)の [ や = を拾わないよう、「= [」の形で探す
  const eqMatch = src.slice(start).match(/=\s*\[/);
  if (!eqMatch) throw new Error(`array literal not found: ${constName}`);
  const bracket = start + eqMatch.index + eqMatch[0].indexOf('[');
  let depth = 0, quote = null, escaped = false, lineComment = false, blockComment = false;
  for (let i = bracket; i < src.length; i++) {
    const ch = src[i], next = src[i + 1];
    if (lineComment) { if (ch === '\n') lineComment = false; continue; }
    if (blockComment) { if (ch === '*' && next === '/') { blockComment = false; i++; } continue; }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && next === '/') { lineComment = true; continue; }
    if (ch === '/' && next === '*') { blockComment = true; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '[') depth++;
    if (ch === ']') { depth--; if (depth === 0) return src.slice(bracket, i + 1); }
  }
  throw new Error(`unclosed array: ${constName}`);
}
function evalArray(src, constName) {
  const literal = extractArrayLiteral(src, constName);
  // .ts の型注釈((window as any) など)を剥がしてから評価する
  const stripped = transformSync('eval.ts', literal);
  if (stripped.errors.length > 0) {
    throw new Error(`型除去に失敗しました(${constName}):\n` + stripped.errors.map(e => e.message ?? String(e)).join('\n'));
  }
  // 変換後のコードは文(`[...];`)なので、代入文として評価して取り出す
  const ctx = vm.createContext({});
  vm.runInContext(`this.__evaled = ${stripped.code}`, ctx);
  return ctx.__evaled;
}

const defs = evalArray(deco, 'DECORATION_ITEM_DEFS');
const tiers = evalArray(config, 'GOLDEN_CHEST_RARITY_TIERS');

console.log('\n[decoration-refresh] 家具の種類');
check('家具が39種類ある(隠し家具12種・節目の家具7種・無限の島の記念碑含む)', defs.length === 39 && !defs.some(d => d.key === 'lookout'), `defs.length=${defs.length}`);
check('黄金の図鑑台の入手先は全図鑑達成(dex)だけ(2026/12/08 全図鑑達成報酬)', defs.find(d => d.key === 'dexstand')?.source === 'dex');
check('トロフィーの入手先は宝箱(chest)(2026/12/06 ボスラッシュ撤廃で付け替え)', defs.find(d => d.key === 'trophy')?.source === 'chest');
check('全ての家具にアイコン・価格・テーマ・入手ルート・starterがある',
  defs.every(d => typeof d.key === 'string' && typeof d.label === 'string' && typeof d.icon === 'string'
    && typeof d.price === 'number' && typeof d.theme === 'string'
    && ['shop', 'chest', 'diamond', 'dex', 'hidden', 'infinite'].includes(d.source)
    && typeof d.starter === 'boolean' && typeof d.build === 'function'));
const starterKeys = defs.filter(d => d.starter).map(d => d.key).sort();
check('最初の7種だけがフェーズ報酬(starter)対象', JSON.stringify(starterKeys) === JSON.stringify(['bench', 'cottage', 'cratebuoy', 'flowerbed', 'lamppost', 'lantern', 'parasol']), `starter=${starterKeys.join(',')}`);
check('既存7種の値段は30コインのまま',
  defs.filter(d => d.starter).every(d => d.price === 30));
const newShopPrices = defs.filter(d => !d.starter && d.source === 'shop').map(d => d.price);
check('どうぐや家具は14種で、値段は50〜140コイン(節目の家具7種。みはらし台は2026/12/11撤去)',
  newShopPrices.length === 14 && newShopPrices.every(p => p >= 50 && p <= 140), `prices=${newShopPrices.join(',')}`);
check('宝箱限定の家具は4種(カップケーキ・光るキノコ・ウィルオウィスプ・トロフィー)',
  defs.filter(d => d.source === 'chest').map(d => d.key).sort().join(',') === 'cupcake,glowmushroom,trophy,willowisp'

  && defs.find(d => d.key === 'candycane').source === 'shop'
  && defs.find(d => d.key === 'candycane').price === 100);
check('クリームのソファの入手先は迷宮の隠し(hidden)だけ(2026/12/09 迷宮再設計 Phase 1)',
  defs.find(d => d.key === 'creamsofa')?.source === 'hidden'
  && defs.filter(d => d.source === 'hidden').length === 12);
check('ダイヤショップ限定の家具は0種(ウィルオウィスプは宝箱へ移行)',
  defs.filter(d => d.source === 'diamond').length === 0);
check('テーマは5つ(自然・和風・海・お菓子・ふしぎ)ある',
  ['自然', '和風', '海', 'お菓子', 'ふしぎ'].every(t => defs.some(d => d.theme === t)));
check('全ての家具に障害物半径がある',
  (() => {
    const radiiMatch = deco.match(/const DECORATION_OBSTACLE_RADII[^;]*;/s);
    return radiiMatch && defs.every(d => new RegExp(`${d.key}: [\\d.]+`).test(radiiMatch[0]));
  })());
check('decorationInventory の初期値に31種ぜんぶのキーがある',
  defs.every(d => new RegExp(`${d.key}: 0`).test(deco)));

// build() がスタブ環境で呼べる(ビルダー名の間違い・引数の間違いが無い)
console.log('\n[decoration-refresh] 新家具のモデル生成');
{
  const fakeMesh = () => ({ position: { set() {}, x: 0, y: 0, z: 0 }, rotation: {}, add() {}, scale: { set() {} } });
  const builders = {};
  ['buildBench', 'buildFlowerBed', 'buildStoneLantern', 'buildDecoCottage', 'buildLamppost',
    'buildParasolTable', 'buildCrateBuoyStack', 'buildPalmTree', 'buildRockClusterProp',
    'buildBerryBushProp', 'buildFallenLogProp', 'buildSignboard', 'buildDryingNet',
    'buildCupcakeProp', 'buildCandyCaneProp', 'buildGlowMushroomClusterProp', 'buildWillOWispProp', 'buildTrophyProp', 'buildDexStand', 'buildCreamSofa',
    'buildLeafyTreeProp', 'buildShellProp', 'buildPineTreeProp', 'buildStarfishProp', 'buildTidePoolProp',
    'buildBambooLanternProp', 'buildFruitShelfProp', 'buildShipWheelProp', 'buildSpiritLampProp', 'buildIronTableProp', 'buildKilnOrnamentProp', 'buildAbyssMonumentProp',
    'buildYakiimoStallProp', 'buildKakigoriMachineProp', 'buildHoshigakiNorenProp', 'buildAmeitoTrolleyProp', 'buildHakkouKameProp']
    .forEach(name => { builders[name] = (...args) => fakeMesh(); });
  class FakeGroup {
    constructor() { this.children = []; this.position = { set() {}, x: 0, y: 0, z: 0 }; this.rotation = {}; }
    add(child) { this.children.push(child); }
  }
  // 色違い家具は配置IDから決定的に色を選ぶ(decorationColorFor)ため、スタブも渡す
  const ctx = vm.createContext({ ...builders, THREE: { Group: FakeGroup }, Math, decorationColorFor: (seed, colors) => colors[0] });
  let builtOk = true;
  let builtDetail = '';
  defs.forEach(d => {
    try {
      const built = vm.runInContext(`(${d.build.toString()})()`, ctx);
      if (!built || typeof built !== 'object') { builtOk = false; builtDetail = `${d.key}: 戻り値がオブジェクトではない`; }
    } catch (e) {
      builtOk = false; builtDetail = `${d.key}: ${e.message}`;
    }
  });
  check('39種ぜんぶの build() がエラーなくモデルを返す', builtOk, builtDetail);
}

console.log('\n[decoration-refresh] じゆう配置の上限');
const freeMaxMatch = deco.match(/const FREE_DECORATION_MAX = (\d+);/);
check('じゆう配置の基本上限が25(20→25)', freeMaxMatch && Number(freeMaxMatch[1]) === 25, `FREE_DECORATION_MAX=${freeMaxMatch && freeMaxMatch[1]}`);
{
  const maxFn = loadActualFunction('js/island-decoration.ts', 'getFreeDecorationMax', {
    FREE_DECORATION_MAX: 25,
    getIslandExpansionLevel: () => 0,
  }).invoke;
  check('拡張なしの上限は25', maxFn() === 25, `got ${maxFn()}`);
  const maxFnD = loadActualFunction('js/island-decoration.ts', 'getFreeDecorationMax', {
    FREE_DECORATION_MAX: 25,
    FREE_DECORATION_MAX_EXPANSION_D_BONUS: 5,
    getIslandExpansionLevel: () => 1,
  }).invoke;
  check('拡張Dありの上限は30(25+5)', maxFnD() === 30, `got ${maxFnD()}`);
}

console.log('\n[decoration-refresh] ピッカーの改善');
check('ピッカーは持っている家具を先に出し、もっていない家具も開いて全種類を見られる',
  deco.includes("label: '持っている'")
  && deco.includes('decorationPickerShowUnowned')
  && deco.includes("header.textContent = 'もっていない家具'")
  && html.includes('id="btn-decoration-toggle-unowned"'));
check('ピッカーがテーマ別タブで並べる',
  deco.includes('DECORATION_THEME_ORDER') && deco.includes('decoration-picker-tabs'));
check('所持数0の種類は未所持カード表示で、入手方法のヒントが付く',
  deco.includes("owned > 0 ? 'owned' : 'unowned'")
  && css.includes('.decoration-picker-card.unowned')
  && deco.includes('getDecorationSourceHint(def)'));
{
  const hintFn = loadActualFunction('js/island-decoration.ts', 'getDecorationSourceHint', {}).invoke;
  check('入手方法のヒントがルートごとに違う',
    hintFn({ source: 'shop' }).includes('どうぐや')
    && hintFn({ source: 'chest' }).includes('宝箱')
    && hintFn({ source: 'diamond' }).includes('ダイヤショップ')
    && hintFn({ source: 'hidden' }).includes('かくし場所'));
}
check('ピッカーのフッターに「どうぐやで買う」(お店への導線)がある',
  html.includes('id="btn-decoration-shop"') && html.includes('どうぐやで買う')
  && deco.includes("getElementById('btn-decoration-shop')")
  && deco.includes("typeof openItemShop === 'function') openItemShop()"));

console.log('\n[decoration-refresh] 家具は金の宝箱から出る(2026/12/06 宝箱レア度)');
check('金の宝箱の家具抽選がある(grantChestFurniture 経由・図鑑台を除く18種から未所持優先)',
  maze.includes('grantChestFurniture()') && deco.includes('function rollChestFurnitureKey()')
  && deco.includes('getDecorationOwnedCount(d.key) === 0')
  && config.includes('furniture: 55'));
check('移行先: おまつりの特別屋台は撤廃され、カップケーキと光るキノコは宝箱ルート(source=chest)',
  defs.find(d => d.key === 'cupcake').source === 'chest'
  && defs.find(d => d.key === 'glowmushroom').source === 'chest');

check('移行先: キャンディケーンはどうぐやの品ぞろえ(source=shop)に入る',
  shop.includes("def.source === 'shop'") && defs.find(d => d.key === 'candycane').source === 'shop');
check('宝箱家具のバッジ用CSSは残っている(過去の表示互換のため)',
  (() => {
    const m = css.match(/\.badge-decoration \{[^}]*\}/);
    return !!m && m[0].includes('var(') && !/#[0-9a-fA-F]{3,8}/.test(m[0]);
  })());

console.log('\n[decoration-refresh] 金の宝箱の段階的レア度');
check('段階表は4段階(ステージ1・5・9・13)', tiers.length === 4
  && tiers.map(t => t.minStage).join(',') === '1,5,9,13');
check('序盤(1〜4)は☆1〜2がメイン(☆1 62%)で☆4・☆5は出ない (2026/12/09 段階分け)',
  tiers[0].weights[0] === 62 && tiers[0].weights[3] === 0 && tiers[0].weights[4] === 0, `weights=${tiers[0].weights.join(',')}`);
check('後半(13〜16)は☆4・☆5の合計が36%ある (☆5は4%で不変)',
  tiers[3].weights[3] + tiers[3].weights[4] === 36 && tiers[3].weights[4] === 4, `weights=${tiers[3].weights.join(',')}`);
check('段階が進むほど☆1の割合が下がり、☆4・☆5の割合が上がる',
  tiers.every((t, i) => i === 0 || (t.weights[0] < tiers[i - 1].weights[0] && t.weights[3] + t.weights[4] > tiers[i - 1].weights[3] + tiers[i - 1].weights[4])));
check('ブロンズは☆2・銀は序盤☆2/ステージ5以降☆3の上限 (2026/12/09 段階分け)',
  maze.includes("(currentStageNo >= 100 || currentStageNo >= 5)) ? 3 : 2") && maze.includes("rollRarityCapped(chestRarity === 'silver' ? silverCap : 2)"));
{
  const rollFn = loadActualFunction('js/config.ts', 'rollGoldenChestRarity', {
    GOLDEN_CHEST_RARITY_TIERS: tiers,
  }).invoke;
  const counts = (stage, n) => {
    const c = [0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) c[rollFn(stage) - 1]++;
    return c;
  };
  const early = counts(2, 2000);
  const late = counts(15, 2000);
  check('序盤の統計: ☆1が4割超で☆5は0', early[0] / 2000 > 0.45 && early[4] === 0, `stage2: ${early.join('/')}`);
  check('後半の統計: ☆4・☆5が2割超で序盤より多い', (late[3] + late[4]) / 2000 > 0.2 && (late[3] + late[4]) > (early[3] + early[4]), `stage15: ${late.join('/')} / stage2: ${early.join('/')}`);
  const eventCounts = counts(101, 2000);
  check('イベントステージ(101)は13〜16段と同じ扱い', (eventCounts[3] + eventCounts[4]) / 2000 > 0.2, `stage101: ${eventCounts.join('/')}`);
}
check('金の宝箱が rollGoldenChestRarity(ステージ番号) を使う',
  maze.includes('rollGoldenChestRarity(currentStageNo)'));
check('段階表の対象外の抽選(rollRarity本体)は変わらない',
  config.includes('function rollRarity(): Rarity') && config.includes('const RARITY_WEIGHTS = [40, 30, 18, 9, 3]'));

console.log('\n[decoration-refresh] 入手ルート');
check('どうぐやは「shop」の種類だけを並べ、種類ごとの値段を使う',
  shop.includes("def.source === 'shop'") && shop.includes('const price = (typeof def.price'));
check('どうぐやの購入も種類ごとの値段を使う(既存7種は30コインのまま)',
  shop.includes('const price = (typeof itemDef.price'));
check('ウィルオウィスプはダイヤショップから外れ金の宝箱入手になった',
  defs.find(d => d.key === 'willowisp').source === 'chest'
  && shop.includes('金の宝箱入手に移行'));
check('おまつりスタンプの入手ルートはもう無い',
  !defs.some(d => d.source === 'festival' || d.source === 'harvest'));

check('干し網・看板はどうぐやで買える (2026/12/09 実り交換の削除後も入手可能)',
  defs.find(d => d.key === 'dryingnet').source === 'shop'
  && defs.find(d => d.key === 'signboard').source === 'shop'
  && !eventStage.includes('HARVEST_TRADES'));
check('フェーズB/C到達報酬は最初の7種だけ(新家具まで配らない)',
  deco.includes('const starterDefs = DECORATION_ITEM_DEFS.filter(def => def.starter)'));
check('全種類コンプリートのトーストが種類数を動的に出す(7固定でない)',
  deco.includes('かざりもの ${collectibleDefs.length}しゅるい ぜんぶ あつめた'));

console.log('\n[decoration-refresh] 可動物の位置セーブ');
check('セーブの型に islandMovableDecorations(任意項目)がある',
  save.includes('islandMovableDecorations?: IslandMovableDecorationSaveState;'));
check('保存時に可動物の位置を書き出す',
  save.includes('islandMovableDecorations: (typeof window.getIslandMovableDecorationSaveState'));
check('読み込み時に可動物の位置を復元する',
  save.includes('window.restoreIslandMovableDecorationSaveState(data.islandMovableDecorations)'));
{
  // 往復テスト: 位置を動かす→保存→初期位置に戻す→復元→動かした位置に戻る
  const makePos = (x, z) => ({ x, z, set(nx, _ny, nz) { this.x = nx; this.z = nz; } });
  // 2026/12/25 周T: 向き(rotation.y)も保存・復元するようになったためモックにも持たせる
  const fountain = { position: makePos(0, -4.6), rotation: { y: 0 } };
  const lamps = [{ position: makePos(-3.8, 3.4), rotation: { y: 0 } }, { position: makePos(3.8, 3.4), rotation: { y: 0 } }];
  const benches = [{ position: makePos(2.6, 4.2), rotation: { y: 0 } }];
  const trees = [{ position: makePos(5.6, 2.4), rotation: { y: 0 } }];
  const rocks = [{ position: makePos(9, 9), rotation: { y: 0 } }];
  let rockAngles = [0, 30, 60];
  let rebuiltRadius = null;
  const shared = {
    islandFountain: fountain,
    islandLamps: lamps,
    islandBenches: benches,
    islandTrees: trees,
    islandBoundaryRocks: rocks,
    islandBoundaryRockAngles: rockAngles,
    ISLAND_MOVABLE_DEFAULTS: {
      fountain: { x: 0, z: -4.6, rotationY: 0 },
      boundaryRockAngles: [0, 30, 60],
      boundaryRockRotations: [0],
      props: { 'lamp-0': { x: -3.8, z: 3.4, rotationY: 0 }, 'lamp-1': { x: 3.8, z: 3.4, rotationY: 0 }, 'bench-0': { x: 2.6, z: 4.2, rotationY: 0 }, 'tree-0': { x: 5.6, z: 2.4, rotationY: 0 } },
    },
    getCurrentIslandRadius: () => 13.4,
    buildBoundaryRocks: (r) => { rebuiltRadius = r; },
    getIslandMovableDecorationTargets: () => [],
    window: { registerIslandDynamicObstacle: () => {} },
  };
  const getLoaded = loadActualFunction('js/island-scene.ts', 'getIslandMovableDecorationSaveState', shared);
  const restoreLoaded = loadActualFunction('js/island-scene.ts', 'restoreIslandMovableDecorationSaveState', shared);
  const getState = getLoaded.invoke;
  const restore = restoreLoaded.invoke;
  // 動かす(角度は配列を直接書き換える。vmコンテキストは shared のコピーなので再代入は伝わらない)
  fountain.position.set(2, 0, 3);
  lamps[0].position.set(-1, 0, 1);
  rockAngles.splice(0, rockAngles.length, 10, 40, 70);
  const saved = getState();
  check('保存した状態に動かした位置が入る(噴水・街灯・外周の岩の角度)',
    saved.fountain.x === 2 && saved.fountain.z === 3
    && saved.props['lamp-0'].x === -1 && saved.props['lamp-0'].z === 1
    && JSON.stringify(saved.boundaryRockAngles) === JSON.stringify([10, 40, 70]),
    JSON.stringify(saved));
  // 初期位置に戻してから復元する
  fountain.position.set(0, 0, -4.6);
  lamps[0].position.set(-3.8, 0, 3.4);
  rockAngles.splice(0, rockAngles.length, 0, 30, 60);
  restore(saved);
  check('復元すると動かした位置に戻る',
    fountain.position.x === 2 && fountain.position.z === 3
    && lamps[0].position.x === -1 && lamps[0].position.z === 1
    // restore は角度の配列を作り直して代入するので、復元側のコンテキストで見る
    && JSON.stringify(restoreLoaded.context.islandBoundaryRockAngles) === JSON.stringify([10, 40, 70]));
  check('復元で外周の岩が作り直される', rebuiltRadius === 13.4, `rebuiltRadius=${rebuiltRadius}`);
  // 旧セーブ(項目なし)でも壊れない
  let threw = false;
  try { restore(null); restore(undefined); } catch (e) { threw = true; }
  check('旧セーブ(可動物の項目なし)の復元でエラーにならず、初期位置に戻る(前のセーブの位置を残さない)',
    !threw && fountain.position.x === 0 && fountain.position.z === -4.6
    && lamps[0].position.x === -3.8 && lamps[0].position.z === 3.4
    && JSON.stringify(restoreLoaded.context.islandBoundaryRockAngles) === JSON.stringify([0, 30, 60]));
  // 壊れた記録は弾く
  restore({ fountain: { x: NaN, z: 3 }, props: { 'lamp-0': { x: 5, z: NaN } }, boundaryRockAngles: [NaN, 'x', 20] });
  check('壊れた記録(数値でない座標)は初期位置に戻る',
    fountain.position.x === 0 && fountain.position.z === -4.6 && lamps[0].position.x === -3.8);
}

console.log('\n[decoration-refresh] 当たり判定・置けない場所のルール');
check('置ける場所の判定関数が残っている',
  deco.includes('function canPlaceFreeDecorationAt(') && deco.includes('function canMoveDecorationTo('));
check('固定建物・港・桟橋の通路・出現地点を避けるルールが残っている',
  deco.includes('DECORATION_FIXED_BUILDINGS') && deco.includes('decorationDistanceToSegment'));
check('島の拡張D(半径・上限ボーナス・decoD1〜D3)が残っている',
  deco.includes('decoD1') && deco.includes('decoD2') && deco.includes('decoD3')
  && deco.includes('FREE_DECORATION_MAX_EXPANSION_D_BONUS'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
