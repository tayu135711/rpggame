/*
  お宝地図ゲート (2026/12/10 追加) の回帰テスト
  - 地図の入手条件 (やること帳・レア魚・巨大生物) の判定
  - 宝箱の地図枠 (金の宝箱の天井つき抽選・ボス再戦箱の帯別初回・試練箱と隠し金箱の除外)
  - 海図マーカーは地図を持っているお宝だけ出ること
  - 配線の静的チェック (現地の光・引き上げ不可・各経路の付与フック)
  実行方法: node test/test_treasure_map.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const maze = read('js/maze-generate.ts');
const todo = read('js/island-todo.ts');
const fishing = read('js/island-fishing.ts');
const indexHtml = read('index.html');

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
function extractConst(src, marker, endMarker) {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error('const not found: ' + marker);
  const end = src.indexOf(endMarker, start);
  if (end < 0) throw new Error('end marker not found: ' + marker);
  return src.slice(start, end + endMarker.length);
}
function runBundle(bundleSrc, globals) {
  const ctx = vm.createContext({ console, Math, ...globals });
  const code = transformSync('bundle.ts', bundleSrc);
  if (code.errors.length) throw new Error(code.errors.map((e) => e.message).join('\n'));
  vm.runInContext(code.code, ctx, { filename: 'bundle.ts' });
  return ctx;
}

const ctx = runBundle([
  extractConst(sailing, 'const SAIL_AREAS', '];'),
  extractConst(sailing, 'const SAIL_PORTS', '];'),
  extractConst(sailing, 'const SAIL_GATES', '];'),
  extractConst(sailing, 'const SAIL_HOME_DOCK', '};'),
  extractConst(sailing, 'const SAIL_GATE_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_GIANTS', '];'),
  extractConst(sailing, 'const SAIL_TREASURES', '];'),
  extractConst(sailing, 'const SAIL_WHIRLPOOLS', '];'),
  ...['sailAreaById', 'sailChartLayout', 'sailChartMapRect',
    'sailChartWorldToPanel', 'sailChartBuildMarkers',
    'sailTreasureMapEligible', 'sailTreasureMapForChest', 'sailGoldChestStage5Opened',
    'sailTreasureMapToastText']
    .map((n) => extractFunction(sailing, n)),
  'globalThis.SAIL_TREASURES = SAIL_TREASURES;',
].join('\n'), {});

/* ===== お宝の定義 ===== */
check('お宝は8か所', ctx.SAIL_TREASURES.length === 8, `件数=${ctx.SAIL_TREASURES.length}`);
check('お宝IDが t1a〜t4b', JSON.stringify(ctx.SAIL_TREASURES.map(t => t.id))
  === JSON.stringify(['t1a', 't1b', 't2a', 't2b', 't3a', 't3b', 't4a', 't4b']));

/* ===== 入手条件の判定 ===== */
const base = { todoFishingR2Claimed: false, rareFishInStock: false, whaleSeen: false, turtleLanded: false, shadowSeen: false, goldChestStage5Opened: false };
check('t1a: やること帳釣りr2受取で条件成立', ctx.sailTreasureMapEligible('t1a', { ...base, todoFishingR2Claimed: true }) === true);
check('t1a: 未受取では成立しない', ctx.sailTreasureMapEligible('t1a', base) === false);
check('t2a: レア魚在庫で条件成立', ctx.sailTreasureMapEligible('t2a', { ...base, rareFishInStock: true }) === true);
check('t2b: クジラ遭遇で条件成立', ctx.sailTreasureMapEligible('t2b', { ...base, whaleSeen: true }) === true);
check('t3b: 甲羅の島上陸で条件成立', ctx.sailTreasureMapEligible('t3b', { ...base, turtleLanded: true }) === true);
check('t4a: 影をまくと条件成立', ctx.sailTreasureMapEligible('t4a', { ...base, shadowSeen: true }) === true);
check('t3a/t4b は宝箱経路のみ (条件では成立しない)',
  ['t3a', 't4b'].every(id => ctx.sailTreasureMapEligible(id,
    { todoFishingR2Claimed: true, rareFishInStock: true, whaleSeen: true, turtleLanded: true, shadowSeen: true, goldChestStage5Opened: true }) === false));
check('t1b: ステージ5以降の金箱を開封済みで遅延付与の条件成立', ctx.sailTreasureMapEligible('t1b', { ...base, goldChestStage5Opened: true }) === true);
check('t1b: 金箱未開封では遅延付与の条件は成立しない', ctx.sailTreasureMapEligible('t1b', base) === false);
check('t1b: 他の条件が全部立っていても金箱開封が無ければ成立しない',
  ctx.sailTreasureMapEligible('t1b',
    { todoFishingR2Claimed: true, rareFishInStock: true, whaleSeen: true, turtleLanded: true, shadowSeen: true, goldChestStage5Opened: false }) === false);

/* ===== t1b 遅延付与の金箱開封判定 ===== */
check('村のお礼金箱 (ステージ5) 開封済みで成立', ctx.sailGoldChestStage5Opened(['village-5-thanks']) === true);
check('村のお礼金箱 (ステージ16) 開封済みで成立', ctx.sailGoldChestStage5Opened(['stage1-f1-chest-0-0', 'village-16-thanks']) === true);
check('村のお礼金箱 (ステージ4) だけでは成立しない (確定はステージ5以降)', ctx.sailGoldChestStage5Opened(['village-4-thanks']) === false);
check('村のお礼金箱 (ステージ1) だけでは成立しない', ctx.sailGoldChestStage5Opened(['village-1-thanks']) === false);
check('星上限つき金箱 (イベント解放) では成立しない', ctx.sailGoldChestStage5Opened(['stage5-f1-spirit-sanctuary', 'stage6-tide-niche-chest']) === false);
check('隠し部屋の金箱では成立しない', ctx.sailGoldChestStage5Opened(['hidden-7-f2-chest']) === false);
check('ボス報酬箱では成立しない', ctx.sailGoldChestStage5Opened(['stage9-boss-reward-chest']) === false);
check('無限の島の金箱では成立しない (繰り返し入手できるため)', ctx.sailGoldChestStage5Opened(['infinite-123-f3-gold-1-2']) === false);
check('開封記録なしでは成立しない', ctx.sailGoldChestStage5Opened([]) === false);

/* ===== 宝箱の地図枠 ===== */
const none = () => false;
const gold = (stageNo, extra = {}) => ({ rarity: 'gold', stageNo, isBossReward: false, isFirstClearReward: false, starCapped: false, chestId: 'x', ...extra });
const boss = (stageNo, extra = {}) => ({ rarity: 'bossGold', stageNo, isBossReward: true, isFirstClearReward: false, starCapped: false, chestId: `stage${stageNo}-boss-reward-chest`, ...extra });
check('金箱: 抽選当たりで t1b', ctx.sailTreasureMapForChest(gold(3), none, none, () => 0.1) === 't1b');
check('金箱: 抽選外れでは出ない', ctx.sailTreasureMapForChest(gold(3), none, none, () => 0.5) === null);
check('金箱: ステージ5以降は確定 (天井)', ctx.sailTreasureMapForChest(gold(5), none, none, () => 0.99) === 't1b');
check('金箱: 隠し金箱 (星上限つき) には入らない', ctx.sailTreasureMapForChest(gold(6, { starCapped: true }), none, none, () => 0.0) === null);
check('金箱: t1b 地図所持済みでは出ない', ctx.sailTreasureMapForChest(gold(6), id => id === 't1b', none, () => 0.0) === null);
check('金箱: t1b 回収済みでは出ない', ctx.sailTreasureMapForChest(gold(6), none, id => id === 't1b', () => 0.0) === null);
check('ボス再戦箱: ステージ7で t3a', ctx.sailTreasureMapForChest(boss(7), none, none, () => 0.5) === 't3a');
check('ボス再戦箱: ステージ12で t3a', ctx.sailTreasureMapForChest(boss(12), none, none, () => 0.5) === 't3a');
check('ボス再戦箱: ステージ6では出ない', ctx.sailTreasureMapForChest(boss(6), none, none, () => 0.5) === null);
check('ボス再戦箱: ステージ13で t4b', ctx.sailTreasureMapForChest(boss(13), none, none, () => 0.5) === 't4b');
check('ボス再戦箱: ステージ16で t4b', ctx.sailTreasureMapForChest(boss(16), none, none, () => 0.5) === 't4b');
check('ボス再戦箱: イベント105で t4b', ctx.sailTreasureMapForChest(boss(105), none, none, () => 0.5) === 't4b');
check('ボス箱: 初回クリア (証) では出ない', ctx.sailTreasureMapForChest(boss(9, { isFirstClearReward: true }), none, none, () => 0.5) === null);
check('ボス箱: 試練(EX)箱では出ない', ctx.sailTreasureMapForChest(boss(10, { chestId: 'stage10-ex1-boss-reward-chest' }), none, none, () => 0.5) === null);
check('ボス再戦箱: t3a 所持済みでは出ない', ctx.sailTreasureMapForChest(boss(9), id => id === 't3a', none, () => 0.5) === null);
check('ブロンズ/銀では出ない',
  ctx.sailTreasureMapForChest({ rarity: 'bronze', stageNo: 9, isBossReward: false, isFirstClearReward: false, starCapped: false, chestId: 'x' }, none, none, () => 0.0) === null
  && ctx.sailTreasureMapForChest({ rarity: 'silver', stageNo: 9, isBossReward: false, isFirstClearReward: false, starCapped: false, chestId: 'x' }, none, none, () => 0.0) === null);

/* ===== 海図マーカーのゲート ===== */
const panels = ctx.sailChartLayout(960, 540);
const ship = { areaId: 1, x: 0, z: 0 };
const build = (mapOwned, collected) => ctx.sailChartBuildMarkers(
  panels, new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]), true,
  () => true, ship, () => true, collected, () => false, () => false, () => true, mapOwned);
const treasureMarkers = (ms) => ms.filter(m => m.kind === 'treasure');
check('地図なしではお宝マーカーが出ない', treasureMarkers(build(() => false, () => false)).length === 0);
const onlyT1a = treasureMarkers(build(id => id === 't1a', () => false));
check('地図のあるお宝だけマーカーが出る', onlyT1a.length === 1 && onlyT1a[0].areaId === 1,
  `マーカー=${JSON.stringify(onlyT1a)}`);
check('回収済みは地図があっても出ない', treasureMarkers(build(() => true, id => id === 't1a')).length === 7);
check('全地図ありで8件出る', treasureMarkers(build(() => true, () => false)).length === 8);

/* ===== 配線の静的チェック ===== */
check('保存フラグは treasure_map_<id>', sailing.includes("'treasure_map_' + id"));
check('引き上げ開始が地図なしで止まる', /function sailStartSalvage[\s\S]{0,300}!sailTreasureMapOwned\(id\)/.test(sailing));
check('近接判定が地図なしを除外する', sailing.includes('!sailTreasureCollected(t.id) && sailTreasureMapOwned(t.id)'));
check('現地の光が地図なしで出ない', sailing.includes('g.visible = !sailTreasureCollected(def.id) && sailTreasureMapOwned(def.id)'));
check('海図描画が地図所持を渡す', sailing.includes('id => sailTreasureMapOwned(id)'));
check('入手表示「お宝地図を手に入れた」', sailing.includes('お宝地図を手に入れた'));
check('遅延付与の呼び出しが5か所以上', (sailing.match(/sailCheckTreasureMapGrants\(\)/g) || []).length >= 5,
  `呼び出し数=${(sailing.match(/sailCheckTreasureMapGrants\(\)/g) || []).length}`);
check('やること帳フック (t1a)', todo.includes("grantTreasureMap('t1a'") && todo.includes("id: 'fishing'"));
check('釣りフック (t2a)', fishing.includes("grantTreasureMap('t2a'") && fishing.includes("'ブリ'"));
check('宝箱フック (地図枠)', maze.includes('treasureMapForChest') && maze.includes('treasureMapGranted'));
check('宝箱の地図は1品 (装備・目玉・船パーツと排他)',
  (maze.match(/!treasureMapGranted/g) || []).length >= 3,
  `排他ガード数=${(maze.match(/!treasureMapGranted/g) || []).length}`);
check('宝箱の獲得行に地図が出る', maze.includes('お宝地図を手に入れた！\\n海図に お宝の印が ついたよ'));
check('回収済みの地図は付与しない', sailing.includes('!sailTreasureMapOwned(id) && !sailTreasureCollected(id)'));

/* ===== 見せ方監査 (2026/12/12) ===== */
check('案内文: 海域が分かるときは名前を出す',
  ctx.sailTreasureMapToastText('ひだまり海') === 'ひだまり海の お宝地図を手に入れた！ 海図に お宝の印が ついたよ');
check('案内文: 海域が伏せられているときは名前を出さない',
  ctx.sailTreasureMapToastText(null) === 'お宝地図を手に入れた！ 海図に お宝の印が ついたよ');
check('案内文: 海域名は開いている海域だけ出す',
  sailing.includes('sailIsAreaRevealed(def.areaId) ? sailAreaById(def.areaId).name : null'));
check('一括付与: 案内は1回にまとめる (枚数表示)',
  sailing.includes('お宝地図を ${granted.length}枚 手に入れた'));
check('回収そのものも地図なしで止まる (二重の守り)',
  /function sailCollectTreasure[\s\S]{0,400}!sailTreasureMapOwned\(id\)/.test(sailing));
check('やること帳: 釣りr2の報酬表示に地図が入る (受け取る前から分かる)',
  todo.includes('todoReward(todoBait(10), todoTreasureMap())')
  && todo.includes("case 'treasureMap':"));
check('やること帳: 地図は報酬の1つとして付与される (特例の後付けではない)',
  !todo.includes("grantedLabels.push('お宝地図')"));
check('宝箱: 獲得案内に海域名が出る',
  maze.includes('treasureMapAreaName') && maze.includes('の お宝の印が 海図に ついたよ'));
check('あそびかた: お宝地図の存在と入手経路の手がかりがある',
  indexHtml.includes('お宝地図を手に入れると海図に印がつき')
  && indexHtml.includes('金の宝箱やボスの再戦宝箱、釣り、巨大生物との出会い'));

console.log(`\ntest_treasure_map: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
