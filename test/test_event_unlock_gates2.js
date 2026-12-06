// イベントステージ解放条件の付け直し (2026/12/06) の回帰テスト
//  ・解放は「相当ステージ (STAGE_LEVEL_ALIAS: 101=9 / 102=11 / 103=8 / 104=12)
//    のクリア」に統一。隠し宝箱キーは解放キーではない
//  ・すでにクリア済みのプレイヤーは条件変更で締め出さない (クリア済み保護)
//  ・源泉の船長の影への体当たりは 101 解放が必須 (未解放はヒントのみ)
//  ・オアシス内の4入口に解放ガードがあり、建物の出現にも解放済みが要る
//  ・案内カードは未解放の 101 を特例で open にしない (解放判定が先)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
let failed = 0;
function check(name, condition) {
  if (condition) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}

const islandStageSrc = read('js/island-stage.ts');
const eventSrc = read('js/event-stage.ts');
const mazeGenSrc = read('js/maze-generate.ts');

function sliceFn(src, name) {
  const start = src.indexOf(`function ${name}`);
  if (start < 0) return '';
  const end = src.indexOf('\n}\n', start);
  return src.slice(start, end + 3);
}

/* ---------- 1. 解放判定そのもの (isEventStageUnlocked + isStageCleared) ---------- */
console.log('\n[1] 解放判定: 相当ステージのクリア＋クリア済み保護');
{
  const code = transformSync('unlock-extract.ts',
    sliceFn(islandStageSrc, 'isStageCleared') + '\n'
    + sliceFn(islandStageSrc, 'isEventStageUnlocked') + '\n'
    + sliceFn(islandStageSrc, 'getEventStageUnlockHint')).code;
  check('解放まわりの関数を抽出できる', code.includes('isEventStageUnlocked') && code.includes('isStageCleared'));

  const garden = {
    bossCleared: false, wreckClears: 0, warehouseClears: 0, marketClears: 0, stationClears: 0,
  };
  const sandbox = {
    console,
    FEATURE_FLAGS: { allEventStages: false },
    openedChestIds: new Set(),
    // 次ステージ解放でのクリア扱いに頼らないよう、解放フラグは全部 false に固定し、
    // クリアは stage-cleared:N の記録だけで駆動する
    STAGES: Array.from({ length: 17 }, (_, i) => ({ no: i + 1, unlocked: false })),
    getEventGardenSaveState: () => garden,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const run = (expr) => vm.runInContext(expr, sandbox);
  const unlocked = (no) => run(`isEventStageUnlocked(${no})`);
  const ALL = [101, 102, 103, 104];

  // 新規セーブ: 全部ロック
  check('新規セーブでは 101〜104 が全部ロック', ALL.every((no) => unlocked(no) === false));

  // 隠し宝箱キーを全部開けても開かない (旧仕様の穴)
  ['stage6-tide-niche-chest', 'stage5-f1-spirit-sanctuary', 'stage3-f1-fruit-parlor', 'stage2-f1-switch-treasure']
    .forEach((id) => sandbox.openedChestIds.add(id));
  check('隠し宝箱キーを全部開けても開かない', ALL.every((no) => unlocked(no) === false));
  sandbox.openedChestIds.clear();

  // 相当ステージのクリアで開く
  sandbox.openedChestIds.add('stage-cleared:9');
  check('ステージ9クリアで 101 が開く', unlocked(101) === true);
  check('ステージ9クリアだけでは 102〜104 は開かない', [102, 103, 104].every((no) => unlocked(no) === false));
  sandbox.openedChestIds.add('stage-cleared:8');
  check('ステージ8クリアで 103 が開く', unlocked(103) === true);
  sandbox.openedChestIds.add('stage-cleared:11');
  check('ステージ11クリアで 102 が開く', unlocked(102) === true);
  sandbox.openedChestIds.add('stage-cleared:12');
  check('ステージ12クリアで 104 が開く', unlocked(104) === true);
  sandbox.openedChestIds.clear();
  check('クリア記録を消すと (保護なしでは) また閉じる', ALL.every((no) => unlocked(no) === false));

  // クリア済み保護: 相当ステージ未クリアでも、クリア記録があれば開いたまま
  garden.bossCleared = true;
  check('保護: 影を倒したことがあれば 101 は開いたまま', unlocked(101) === true);
  garden.bossCleared = false;
  garden.wreckClears = 1;
  check('保護: 難破船クリア記録で 101 は開いたまま', unlocked(101) === true);
  garden.wreckClears = 0;
  garden.warehouseClears = 1;
  check('保護: 倉庫クリア記録で 102 は開いたまま', unlocked(102) === true);
  check('保護: 倉庫クリアだけでは 103・104 は開かない (旧仕様の連動は廃止)',
    unlocked(103) === false && unlocked(104) === false);
  garden.warehouseClears = 0;
  garden.marketClears = 1;
  check('保護: 市場クリア記録で 103 は開いたまま', unlocked(103) === true);
  garden.marketClears = 0;
  garden.stationClears = 1;
  check('保護: ステーションクリア記録で 104 は開いたまま', unlocked(104) === true);
  garden.stationClears = 0;

  // 全解放フラグは従来どおり素通し
  sandbox.FEATURE_FLAGS.allEventStages = true;
  check('全解放フラグでは全部開く', ALL.every((no) => unlocked(no) === true));
  sandbox.FEATURE_FLAGS.allEventStages = false;

  // ヒントは新条件
  check('ヒント 101 はステージ9', run('getEventStageUnlockHint(101)') === 'ステージ9をクリアすると解放されます');
  check('ヒント 102 はステージ11', run('getEventStageUnlockHint(102)') === 'ステージ11をクリアすると解放されます');
  check('ヒント 103 はステージ8', run('getEventStageUnlockHint(103)') === 'ステージ8をクリアすると解放されます');
  check('ヒント 104 はステージ12', run('getEventStageUnlockHint(104)') === 'ステージ12をクリアすると解放されます');
}

/* ---------- 2. 影への体当たりゲート ---------- */
console.log('\n[2] 船長の影: 未解放では体当たりできない');
{
  const fnSrc = sliceFn(eventSrc, 'updateEventGardenBoss');
  check('updateEventGardenBoss を抽出できる', fnSrc.length > 0);
  const makeCtx = (unlockFn) => {
    const log = { defeated: 0, toasts: [] };
    const ctx = {
      eventGardenBoss: {
        visible: true, position: { x: 0, y: 0, z: 0 }, rotation: { y: 0 },
        scale: { set() {} }, children: [], userData: { hpOrbs: [{ visible: true }, { visible: true }, { visible: true }] },
      },
      eventGardenBossHp: 3, eventGardenBossCooldown: 0, eventGardenBossPromptCooldown: 0, eventGardenTime: 0,
      spawnGardenBurst() {}, updateEventGardenQuestHud() {},
      defeatEventGardenBoss() { log.defeated++; },
      isEventStageUnlocked: unlockFn,
      getEventStageUnlockHint: () => 'ステージ9をクリアすると解放されます',
      window: { setTimeout: () => 0, showToast: (m) => log.toasts.push(m) },
    };
    vm.createContext(ctx);
    vm.runInContext(transformSync('boss-gate-extract.ts', fnSrc).code, ctx);
    return { ctx, log };
  };

  // 未解放: ぶつかっても HP は減らず、ヒントだけ出る
  const locked = makeCtx(() => false);
  locked.ctx.updateEventGardenBoss(0.016, 0.8, 0.6);
  check('未解放: 体当たりしても影の HP は減らない', locked.ctx.eventGardenBossHp === 3);
  check('未解放: 倒した処理は呼ばれない', locked.log.defeated === 0);
  check('未解放: 解放ヒントのトーストが出る',
    locked.log.toasts.some((m) => m.includes('🔒') && m.includes('ステージ9')));
  // ヒントは間引かれる (クールダウン中は出直さない)
  const toastCount = locked.log.toasts.length;
  locked.ctx.updateEventGardenBoss(0.016, 0.8, 0.6);
  check('未解放: ヒントはクールダウンで間引かれる', locked.log.toasts.length === toastCount);

  // 解放済み: 従来どおり当たる
  const open = makeCtx(() => true);
  open.ctx.updateEventGardenBoss(0.016, 0.8, 0.6);
  check('解放済み: 体当たりで影の HP が減る', open.ctx.eventGardenBossHp === 2);
}

/* ---------- 3. 入口ガードと建物の出現 (配線) ---------- */
console.log('\n[3] 入口ガード・建物の出現条件');
{
  check('解放ガード関数がある', eventSrc.includes('function guardEventUnlockEntrance(stageNo: number): boolean'));
  const entrances = [
    ['enterEventWreck', 101], ['enterEventWarehouse', 102],
    ['enterEventMarket', 103], ['enterEventSpaceStation', 104],
  ];
  for (const [fn, no] of entrances) {
    const body = sliceFn(eventSrc, fn);
    const unlockAt = body.indexOf(`guardEventUnlockEntrance(${no})`);
    const weekdayAt = body.indexOf(`guardEventWeekdayEntrance(${no})`);
    check(`${fn}: 解放ガードが曜日ゲートより先にある`, unlockAt >= 0 && weekdayAt > unlockAt);
  }
  const setupBody = sliceFn(eventSrc, 'setupEventStageGarden');
  check('建物の出現に解放済み (eventBuildingUnlocked) が要る',
    setupBody.includes('eventBuildingUnlocked(101)') && setupBody.includes('eventBuildingUnlocked(102)')
    && setupBody.includes('eventBuildingUnlocked(103)') && setupBody.includes('eventBuildingUnlocked(104)'));
  check('倉庫の出現は進行条件＋解放済み', setupBody.includes('wreckClears >= 1 && eventBuildingUnlocked(102)'));
  check('市場・ステーションの出現は進行条件＋解放済み',
    setupBody.includes('warehouseClears >= 1 && eventBuildingUnlocked(103)')
    && setupBody.includes('warehouseClears >= 1 && eventBuildingUnlocked(104)'));

  // 案内カード: 未解放の判定が 101 特例より先
  const guideBody = sliceFn(eventSrc, 'getOasisGuideEntries');
  check('案内カードは未解放を 101 特例より先に判定する',
    guideBody.indexOf('if (!unlocked)') >= 0
    && guideBody.indexOf('if (!unlocked)') < guideBody.indexOf('eventGardenProgress.wreckClears < 1'));

  // 隠し宝箱の「解放された」トーストは廃止 (中身の報酬は従来どおり)
  check('隠し宝箱の解放トーストが無い', !mazeGenSrc.includes('unlockMap') && !mazeGenSrc.includes('が解放された！'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
