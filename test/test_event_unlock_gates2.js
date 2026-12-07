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

/* ---------- 2. 出発ガード (2026/12/07 オアシス削除で入口建物から移設) ---------- */
console.log('\n[2] 出発ガード: 未解放・閉まっている日は出発できない');
{
  const islandStageSrc = read('js/island-stage.ts');
  check('出発ハンドラーで解放チェックをする',
    islandStageSrc.includes('!isEventStageUnlocked(selectedEventStageNo)'));
  check('解放チェックは曜日チェックより先にある',
    islandStageSrc.indexOf('!isEventStageUnlocked(selectedEventStageNo)') >= 0
    && islandStageSrc.indexOf('!isEventStageUnlocked(selectedEventStageNo)')
       < islandStageSrc.indexOf('!isEventOpenToday(selectedEventStageNo)'));
  check('影・入口建物の仕組みは削除されている',
    !eventSrc.includes('function updateEventGardenBoss')
    && !eventSrc.includes('guardEventUnlockEntrance')
    && !eventSrc.includes('eventBuildingUnlocked'));

  // 案内カード: 未解放は locked になる (101 特例は廃止)
  const guideBody = sliceFn(eventSrc, 'getEventGuideEntries');
  check('案内カードは未解放を locked にする',
    guideBody.includes('if (!unlocked)') && !guideBody.includes('wreckClears < 1'));

  // 隠し宝箱の「解放された」トーストは廃止 (中身の報酬は従来どおり)
  check('隠し宝箱の解放トーストが無い', !mazeGenSrc.includes('unlockMap') && !mazeGenSrc.includes('が解放された！'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
