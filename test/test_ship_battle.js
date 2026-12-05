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

/* ---------- 4. Phase A2: 船長戦への接続 ---------- */
console.log('\n[4] Phase A2 の接続 (接舷 → 甲板戦 → フィナーレ)');
{
  const battleUiSrc = read('js/battle-ui.ts');
  const battleCommandsSrc = read('js/battle-commands.ts');
  const mazeSrc = read('js/maze-stage14-16.ts');

  // 接舷フロー: 接舷できる決着は結果表示ではなく接舷演出へ
  check('イベント入口は甲板戦接続つきで始める', shipSrc.includes('deckBattleOnBoarding: true'));
  check('接舷できる決着は接舷演出へ分岐する', shipSrc.includes("st.deckBattleOnBoarding && (outcome === 'sunk' || outcome === 'timeoutBoarding')"));
  check('接舷演出の長さが定義されている', shipSrc.includes('SHIP_BOARDING_DURATION_MS'));
  check('接舷演出はスキップできる', shipSrc.includes("if (st.phase === 'boarding') { startDeckBattle(st); return; }"));
  check('接舷中は敵の反撃が止まる', shipSrc.includes("st.phase === 'aim' || st.phase === 'ring' || st.phase === 'flight'"));
  // 二重付与の防止: finishShipBattle 本体は記録を付けない (記録は決着時の1か所だけ)
  const finishBody = shipSrc.slice(shipSrc.indexOf('function finishShipBattle'), shipSrc.indexOf('function showShipBattleResult'));
  check('finishShipBattle は記録を付けない (甲板戦の決着まで遅らせる)', finishBody.length > 0 && !finishBody.includes('recordShipBattleResult'));
  check('結果表示 (A1経路) は記録を付ける', shipSrc.includes('function showShipBattleResult'));
  check('勝利時はフィナーレ側で記録を付ける', shipSrc.includes('function shipBattleDeckFinaleNext') && shipSrc.includes('getShip101RunSummary'));
  check('敗北・中断時は後片付けで記録を付ける', shipSrc.includes('function shipBattleDeckBattleCleanup'));

  // 甲板戦の開始: 成績の受け渡しと文脈の切り替え
  check('大砲の成績を換算して追跡へ渡す', shipSrc.includes('beginShip101RunFromShipBattle(params.defeats, params.damageTaken)'));
  check('甲板戦の間だけ文脈を101のボスアリーナへ切り替える', shipSrc.includes("applyShipStageContext(101, 'bossArena')"));
  check('船長は既存の ENEMY_TYPES から作る', shipSrc.includes('buildShipBattleCaptainEnemy') && shipSrc.includes("'カビカビ船長'"));
  check('甲板戦は既存の startBattle で始める', shipSrc.includes('(window as any).startBattle(enemy)'));
  check('船バトル側の公開関数がある', shipSrc.includes('(window as any).isShipBattleDeckBattle = isShipBattleDeckBattle')
    && shipSrc.includes('(window as any).shipBattleDeckFinaleNext = shipBattleDeckFinaleNext')
    && shipSrc.includes('(window as any).shipBattleDeckBattleCleanup = shipBattleDeckBattleCleanup'));

  // 101 側の受け口
  check('101側に追跡の受け口がある', mazeSrc.includes('function beginShip101RunFromShipBattle')
    && mazeSrc.includes('(window as any).beginShip101RunFromShipBattle = beginShip101RunFromShipBattle'));
  check('101側に追跡の後片付けと参照がある', mazeSrc.includes('function endShip101RunFromShipBattle')
    && mazeSrc.includes('function getShip101RunSummary'));
  check('フィナーレは従来どおり grantShip101RankRewards を使う', mazeSrc.includes('grantShip101RankRewards(firstClear)'));

  // 戦闘側の接続
  check('開幕斉射は船バトル経由では抑止される', battleUiSrc.includes("captainBarragePending = currentStageNo === 101")
    && battleUiSrc.includes('isShipBattleDeckBattle'));
  check('endBattle から甲板戦の後片付けが呼ばれる', battleUiSrc.includes('shipBattleDeckBattleCleanup'));
  check('勝利時は同じフィナーレへ船バトル用の next で合流する', battleCommandsSrc.includes('isShipBattleDeckBattle')
    && battleCommandsSrc.includes('runEventWreckFinale((window as any).shipBattleDeckFinaleNext)'));

  // 追跡の受け渡しロジック (実物を実行)
  const runState = { active: false, defeats: 0, damageTaken: 0, battleStartHp: new Map(), chestOpened: true };
  const beginRun = loadActualFunction('js/maze-stage14-16.ts', 'beginShip101RunFromShipBattle', { ship101Run: runState, ship101Tracked: [{ ref: null }] });
  beginRun.invoke(8, 450);
  check('受け渡しで追跡が有効になる', beginRun.context.ship101Run.active === true);
  check('受け渡しで撃破数相当が入る', beginRun.context.ship101Run.defeats === 8);
  check('受け渡しで被ダメージ相当が入る', beginRun.context.ship101Run.damageTaken === 450);
  check('受け渡しで宝箱は未開封扱い (初回の保証が効く)', beginRun.context.ship101Run.chestOpened === false);
  check('受け渡しで甲板の追跡対象は混ざらない', Array.isArray(beginRun.context.ship101Tracked) && beginRun.context.ship101Tracked.length === 0);
  const summary = loadActualFunction('js/maze-stage14-16.ts', 'getShip101RunSummary', { ship101Run: beginRun.context.ship101Run });
  const sum = summary.invoke();
  check('成績の参照が同じ値を返す', sum.active === true && sum.defeats === 8 && sum.damageTaken === 450);
  const endRun = loadActualFunction('js/maze-stage14-16.ts', 'endShip101RunFromShipBattle', { ship101Run: beginRun.context.ship101Run });
  endRun.invoke();
  check('後片付けで追跡が無効になる', endRun.context.ship101Run.active === false);
  // 受け渡した成績が、そのまま既存ランク式で報酬ランクになる (一本化)
  const realRank2 = loadActualFunction('js/maze-stage14-16.ts', 'computeShip101Rank').invoke;
  check('受け渡した成績 (8, 450) は既存式で A', realRank2(8, 450) === 'A');
  check('受け渡した成績 (10, 0) は既存式で S', realRank2(10, 0) === 'S');
}

console.log(`\n[ship-battle] ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
