/*
船バトル Phase A1 (2026/12/06) の回帰テスト

設計 (ship-battle-proposal.md) の確定事項を固定する:
 ・弾の型は種族ごとの手書き表＋element フォールバック (ふつう/かたい/かるい)
 ・ダメージは基本値×型倍率のみ。仲間の戦闘ステータスは使わない
 ・接近は経過時間の3段階 (40秒/90秒) で、ゾーン幅は 1.0/1.25/1.5 倍＋下限保証
 ・ランクは既存101の computeShip101Rank (S/A/B) に一本化する
   (与ダメージ割合→撃破数相当、被ダメージ割合→被ダメージ相当に換算)
 ・時間切れの接舷条件は与ダメージ25%以上 (未満・敗北・離脱はランクなし)
 ・配線: FEATURE_FLAGS.shipBattle / SHIP_BATTLE_BASE / legacyScripts / sw.js /
   main.ts の描画分岐 / オーバーレイ DOM / オアシスとステージ選択の入口
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
let failed = 0;
function check(name, condition) {
  if (condition) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}

const shipSrc = read('js/ship-battle.ts');
const configSrc = read('js/config.ts');
const mainSrc = read('js/main.ts');
const srcMainSrc = read('src/main.ts');
const swSrc = read('sw.js');
const indexSrc = read('index.html');
const eventSrc = read('js/event-stage.ts');
const islandStageSrc = read('js/island-stage.ts');

/* ---------- 1. 純粋ロジックの実行 ---------- */
console.log('\n[1] 船バトルの純粋ロジック (ship-battle.ts から抽出)');
{
  const start = shipSrc.indexOf('type ShipAmmoKind');
  const markEnd = shipSrc.indexOf('(window as any).computeShipBattleRank = computeShipBattleRank;');
  check('ロジックブロックを抽出できる', start >= 0 && markEnd > start);
  const code = transformSync('ship-battle-logic.ts', shipSrc.slice(start, markEnd)).code;

  // 既存101のランク式は実物を使う (一本化の確認)
  const realRank = loadActualFunction('js/maze-stage14-16.ts', 'computeShip101Rank').invoke;
  const sandbox = {
    window: { computeShip101Rank: realRank },
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const run = (expr) => vm.runInContext(expr, sandbox);

  // 弾の型: 手書き表
  check('干し柿ゴーレム は かたい弾', run(`getShipAmmoKind('干し柿ゴーレム', 'nature')`) === 'hard');
  check('カニロード は かたい弾', run(`getShipAmmoKind('カニロード', 'water')`) === 'hard');
  check('冷凍庫の番人 は かたい弾', run(`getShipAmmoKind('冷凍庫の番人', 'water')`) === 'hard');
  check('いちごスライム は かるい弾', run(`getShipAmmoKind('いちごスライム', 'nature')`) === 'light');
  check('大福おばけ は かるい弾', run(`getShipAmmoKind('大福おばけ', 'dark')`) === 'light');
  // 弾の型: element フォールバック (表に無い種族)
  check('表に無い dark 種族は かたい弾', run(`getShipAmmoKind('チョコドロップ', 'dark')`) === 'hard');
  check('表に無い water 種族は かるい弾', run(`getShipAmmoKind('さけにぎり坊や', 'water')`) === 'light');
  check('表に無い fire 種族は ふつう弾', run(`getShipAmmoKind('ドーナツリング', 'fire')`) === 'normal');
  check('情報が無ければ ふつう弾', run(`getShipAmmoKind(undefined, undefined)`) === 'normal');

  // ダメージ: 基本値×型倍率のみ
  check('ふつう弾は基本値どおり (34)', run(`computeShipShotDamage('normal', 34)`) === 34);
  check('かたい弾は 1.4 倍 (48)', run(`computeShipShotDamage('hard', 34)`) === 48);
  check('かるい弾は 0.65 倍 (22)', run(`computeShipShotDamage('light', 34)`) === 22);

  // 接近の段階
  check('接近: 開始直後は段階0', run(`getShipApproachStage(0, [40000, 90000])`) === 0);
  check('接近: 40秒で段階1', run(`getShipApproachStage(40000, [40000, 90000])`) === 1);
  check('接近: 90秒で段階2', run(`getShipApproachStage(90000, [40000, 90000])`) === 2);
  check('接近: 89.9秒は段階1', run(`getShipApproachStage(89999, [40000, 90000])`) === 1);

  // ゾーン幅: 型倍率×接近倍率、下限と上限
  const zone = (kind, stage, over = {}) => run(`computeShipZoneDeg('${kind}', ${stage}, Object.assign({ baseZoneDeg: 64, minZoneDeg: 30, maxZoneDeg: 110, approachZoneMults: [1.0, 1.25, 1.5] }, ${JSON.stringify(over)}))`);
  check('ゾーン: ふつう×段階0 = 64', Math.abs(zone('normal', 0) - 64) < 0.01);
  check('ゾーン: ふつう×段階2 = 96', Math.abs(zone('normal', 2) - 96) < 0.01);
  check('ゾーン: かたい×段階0 は狭い (約49.9)', Math.abs(zone('hard', 0) - 49.92) < 0.01);
  check('ゾーン: かるい×段階2 は上限110で止まる', zone('light', 2) === 110);
  check('ゾーン: 下限30を下回らない', zone('hard', 0, { baseZoneDeg: 20 }) === 30);

  // ランク換算
  const conv = (dealt, taken, max) => run(`convertShipBattleToRankParams(${dealt}, ${taken}, ${max})`);
  check('換算: 与ダメ100% は撃破数相当10', conv(1.0, 0, 240).defeats === 10);
  check('換算: 与ダメ80% は撃破数相当8 (S圏)', conv(0.8, 0, 240).defeats === 8);
  check('換算: 与ダメ50% は撃破数相当5 (A圏)', conv(0.5, 0, 240).defeats === 5);
  check('換算: 与ダメ25% は撃破数相当2', conv(0.25, 0, 240).defeats === 2);
  check('換算: 被ダメ0 は 0', conv(1.0, 0, 240).damageTaken === 0);
  check('換算: 被ダメ半分は 450', conv(1.0, 120, 240).damageTaken === 450);
  check('換算: 被ダメ全損は 900', conv(1.0, 240, 240).damageTaken === 900);

  // ランク決定 (実物の computeShip101Rank と連携)
  const rank = (outcome, dealt, taken, max) => run(`computeShipBattleRank('${outcome}', ${dealt}, ${taken}, ${max})`);
  check('ランク: 沈没＋与ダメ100%＋無傷 は S', rank('sunk', 1.0, 0, 240) === 'S');
  check('ランク: 沈没＋与ダメ100%＋被ダメ半分 は A', rank('sunk', 1.0, 120, 240) === 'A');
  check('ランク: 時間切れ接舷 (与ダメ50%) でもランクが付く', rank('timeoutBoarding', 0.5, 0, 240) === 'A');
  check('ランク: 逃げられた場合は付かない', rank('escaped', 0.2, 0, 240) === null);
  check('ランク: 自船が流された場合は付かない', rank('sunkPlayer', 0.9, 240, 240) === null);
  check('ランク: あきらめた場合は付かない', rank('abandoned', 0.9, 0, 240) === null);
}

/* ---------- 2. 基本値テーブルとフラグ ---------- */
console.log('\n[2] 基本値テーブル (config.ts)');
{
  check('FEATURE_FLAGS に shipBattle がある', /FEATURE_FLAGS = \{[^}]*shipBattle: true/.test(configSrc));
  const baseStart = configSrc.indexOf('const SHIP_BATTLE_BASE');
  const baseEnd = configSrc.indexOf('window.SHIP_BATTLE_BASE', baseStart);
  check('SHIP_BATTLE_BASE を抽出できる', baseStart >= 0 && baseEnd > baseStart);
  const code = transformSync('ship-base.ts', configSrc.slice(baseStart, baseEnd) + '\nthis.__base = SHIP_BATTLE_BASE;').code;
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const base = sandbox.__base ?? sandbox.window.SHIP_BATTLE_BASE;
  check('接舷条件は与ダメージ25%', base.boardingDamageRatio === 0.25);
  check('制限時間は3分', base.eventTimeLimitMs === 180000);
  check('接近の境界は 40秒/90秒', base.approachStageBoundsMs[0] === 40000 && base.approachStageBoundsMs[1] === 90000);
  check('接近のゾーン倍率は 1.0/1.25/1.5', base.approachZoneMults.join(',') === '1,1.25,1.5');
}

/* ---------- 3. 配線 ---------- */
console.log('\n[3] 配線の確認');
{
  check('legacyScripts に ship-battle.ts がある', srcMainSrc.includes("'js/ship-battle.ts'"));
  check('sw.js のプリキャッシュに ship-battle.js がある', swSrc.includes("'./js/ship-battle.js'"));
  check('index.html に船バトルオーバーレイがある', indexSrc.includes('id="ship-battle-overlay"'));
  check('index.html にステージ選択の船バトルボタンがある', indexSrc.includes('id="btn-ship-battle"'));
  check('main.ts の animate に船バトル分岐がある', mainSrc.includes('isShipBattleActive') && mainSrc.includes('updateShipBattle'));
  check('描画は battleRenderer を借りる', shipSrc.includes('(window as any).battleRenderer'));
  check('専用 composer を持つ', shipSrc.includes('new THREE.EffectComposer(renderer)'));
  check('タイマーは専用スコープに所属する', shipSrc.includes("beginGameRuntimeScope('ship-battle')"));
  check('記録は event-stage 側に任意項目で持つ', eventSrc.includes('shipBattleBestRank') && eventSrc.includes('recordShipBattleResult'));
  check('オアシスに入口 (大砲台) がある', eventSrc.includes('buildEventShipBattleStand') && eventSrc.includes('enterEventShipBattle'));
  check('ステージ選択に入口がある', islandStageSrc.includes('refreshShipBattleStageSelectButton') && islandStageSrc.includes('startShipBattleEvent101'));
  check('101 本編の到達手段は残っている', eventSrc.includes('enterEventWreck') && eventSrc.includes('setupStage101Floor1'));
}

console.log(`\n[ship-battle] ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
