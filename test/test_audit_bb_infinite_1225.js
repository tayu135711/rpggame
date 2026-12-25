// test_audit_bb_infinite_1225.js — 規律全体チェック周BB(2026/12/25)
// 無限の島30F・中ボス・制覇報酬の状態遷移:
// 1) セーブ置き換え(ファイル読込・はじめから)で記録だけ差し替わり、
//    置き換え前の挑戦(run)が残って新セーブへ節目・制覇を持ち込めた
//    (同系統のボスラッシュも同じ)。
// 2) 島での連絡・感謝シーンは会話開始時点で既読化していたため、
//    会話中の再読み込みでシーンが消えた(出迎え・showDialogueOnce と非対称)。
// 3) 節目記録の重複が復元で残っていた(ボスラッシュ周AFの横展開漏れ)。
// 4) 中ボス勝利の結果表示中に挑戦が終わると、島側へ下りの階段を出していた。
// 5) 階層入場で仲間の向き・傾きが前場面のままだった(終了後の待機復帰)。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const infiniteSrc = read('js/infinite-island.ts');
const bossRushSrc = read('js/boss-rush.ts');
const battleUi = read('js/battle-ui.ts');
const mainTs = read('js/main.ts');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

function loadInfinite() {
  const sandbox = {
    console,
    performance: { now: () => 0 },
    document: { getElementById: () => null },
    THREE: {},
    window: null,
    setTimeout: () => 0,
    clearTimeout: () => {},
    consumables: { potionMax: 0, revive: 0 },
    grantDecorationItem: () => true,
    createEffectEquipItem: () => ({ name: 'しんかいのくつ', effectEquipKey: 'abyssShoes' }),
    isStageCleared: () => true,
    saveGame: () => true,
    showToast: () => {},
    openedChestIds: new Set(),
    captureUsesLeft: 3,
    currentMapMode: 'stage',
    currentStageNo: 18,
  };
  sandbox.window = sandbox;
  sandbox.window.ENEMY_TYPES = [];
  sandbox.window.coins = 0;
  sandbox.window.playerEquipInventory = [];
  vm.createContext(sandbox);
  vm.runInContext(transformSync('infinite-island.ts', infiniteSrc).code, sandbox);
  return sandbox;
}

// ---- 1) 記録復元で挑戦を残さない / 3) 節目の重複除去 ----
{
  const W = loadInfinite();
  // 階層生成は重いので差し替え、挑戦開始の状態だけを作る
  W.setupInfiniteFloor = () => {};
  W.beginInfiniteIslandRun(1);
  check('挑戦開始できる(前提)', W.getInfiniteSaveState().runSeedCounter === 1);
  // セーブ置き換え相当: 別セーブの記録を復元する
  W.restoreInfiniteSaveState({ bestFloor: 0, checkpoint: 0, cleared: false, claimedMilestones: [20, 10, 20], runSeedCounter: 0, noticeSeen: false, thanksSeen: false });
  const rec = W.getInfiniteSaveState();
  check('節目記録の重複が除かれ昇順になる',
    JSON.stringify(rec.claimedMilestones) === JSON.stringify([10, 20]),
    JSON.stringify(rec.claimedMilestones));
  // 旧挑戦が残っていれば二重開始ガード(周Y)で弾かれ、seed が進まない
  W.setupInfiniteFloor = () => {};
  W.beginInfiniteIslandRun(1);
  check('記録復元後は旧挑戦が残らず新しく開始できる',
    W.getInfiniteSaveState().runSeedCounter === 1,
    `runSeedCounter=${W.getInfiniteSaveState().runSeedCounter}`);
  // 復元直後に旧挑戦のボス勝利が届いても節目を付与しない
  const W2 = loadInfinite();
  W2.setupInfiniteFloor = () => {};
  W2.beginInfiniteIslandRun(10);
  W2.restoreInfiniteSaveState({});
  let popups = 0;
  W2.showPostBattlePopups = () => { popups++; };
  W2.onInfiniteBossVictory({});
  check('記録復元後の旧勝利では節目・階段処理へ進まない',
    popups === 0 && W2.coins === 0 && W2.getInfiniteSaveState().claimedMilestones.length === 0,
    `popups=${popups} coins=${W2.coins}`);
}

// ---- 2) 連絡・感謝シーンは会話完了後に既読化 ----
{
  const W = loadInfinite();
  let dialogueCb = null;
  let reopened = 0;
  W.showDialogue = (lines, cb) => { dialogueCb = cb; };
  W.restoreInfiniteSaveState({ cleared: true, thanksSeen: false, noticeSeen: true });
  check('感謝シーンが始まる', W.maybeInfiniteIslandScene(() => { reopened++; }) === true);
  check('会話中はまだ既読化しない(再読み込みで消えない)',
    W.getInfiniteSaveState().thanksSeen === false);
  check('会話中に重ねて呼ばれても二重に始めない',
    W.maybeInfiniteIslandScene(() => { reopened++; }) === false);
  dialogueCb();
  check('会話完了で既読化して島を開き直す',
    W.getInfiniteSaveState().thanksSeen === true && reopened === 1);
  check('既読後はシーンを繰り返さない',
    W.maybeInfiniteIslandScene(() => { reopened++; }) === false && reopened === 1);

  const W3 = loadInfinite();
  let cb3 = null;
  W3.showDialogue = (lines, cb) => { cb3 = cb; };
  W3.restoreInfiniteSaveState({ cleared: false, noticeSeen: false });
  check('連絡シーンが始まる', W3.maybeInfiniteIslandScene(() => {}) === true);
  check('連絡シーンも会話中は既読化しない',
    W3.getInfiniteSaveState().noticeSeen === false);
  cb3();
  check('連絡シーンは完了で既読化する',
    W3.getInfiniteSaveState().noticeSeen === true);
}

// ---- 同系統: ボスラッシュ ----
function loadBossRush() {
  const sandbox = {
    console,
    performance: { now: () => 0 },
    document: { getElementById: () => null },
    THREE: {},
    window: null,
    setTimeout: () => 0,
    clearTimeout: () => {},
    isStageCleared: () => true,
    saveGame: () => true,
    showToast: () => {},
    grantShipPart: () => true,
    createEffectEquipItem: () => ({ name: 'おうごんのゲートマント', effectEquipKey: 'gateMantle' }),
  };
  sandbox.window = sandbox;
  sandbox.window.ENEMY_TYPES = [];
  sandbox.window.coins = 0;
  sandbox.window.playerEquipInventory = [];
  vm.createContext(sandbox);
  vm.runInContext(transformSync('boss-rush.ts', bossRushSrc).code, sandbox);
  return sandbox;
}
{
  const W = loadBossRush();
  let cb = null;
  let reopened = 0;
  W.showDialogue = (lines, done) => { cb = done; };
  W.restoreBossRushSaveState({ cleared: true, thanksSeen: false, gateNoticeSeen: true, letterOwned: false });
  check('ボスラッシュ感謝シーンが始まる', W.maybeBossRushIslandScene(() => { reopened++; }) === true);
  check('ボスラッシュも会話中は既読化しない(手紙は先に渡す)',
    W.getBossRushSaveState().thanksSeen === false && W.getBossRushSaveState().letterOwned === true);
  check('ボスラッシュも会話中の二重開始をしない',
    W.maybeBossRushIslandScene(() => { reopened++; }) === false);
  cb();
  check('ボスラッシュは完了で既読化して島を開き直す',
    W.getBossRushSaveState().thanksSeen === true && reopened === 1);

  const W2 = loadBossRush();
  let cb2 = null;
  W2.showDialogue = (lines, done) => { cb2 = done; };
  W2.restoreBossRushSaveState({ cleared: false, gateNoticeSeen: false });
  check('ボスラッシュ連絡シーンが始まる', W2.maybeBossRushIslandScene(() => {}) === true);
  check('ボスラッシュ連絡も会話中は既読化しない',
    W2.getBossRushSaveState().gateNoticeSeen === false);
  cb2();
  check('ボスラッシュ連絡は完了で既読化する',
    W2.getBossRushSaveState().gateNoticeSeen === true);
}

// ---- 4) 結果表示中に挑戦が終わったら階段を出さない / 5) 入場時の仲間の向き ----
// 周CC: 世代ガードへ一般化(制覇会話・島帰還・獲得一覧も同じ守り)
check('中ボス勝利後の階段は挑戦継続中だけ出す',
  infiniteSrc.includes('if (runGen !== infiniteRunGen) return;'));
check('階層入場で仲間の傾きと向きを待機へそろえる',
  /fieldPartyModels\.forEach\(\(m, i\) => \{[\s\S]{0,300}m\.rotation\.x = 0;[\s\S]{0,120}m\.rotation\.y = 0;/.test(infiniteSrc));
check('挑戦終了で階段位置と帰還門案内の残りを落とす',
  infiniteSrc.includes('infiniteBossStairsPos = null;\n  infiniteGateGuideNear = false;'));

// ---- 点検で確認した既存仕様(回帰固定) ----
// 中ボスは spawnBoss(isBoss/isGuardBoss)で逃走不可、捕獲は二重ガード。
check('逃走不可判定はボス級を見る', battleUi.includes('en.isBoss || en.isCoopBattle || en.isGuardBoss'));
check('帰還の門のキー表示は端末別(タッチは「はなす」ボタン)',
  infiniteSrc.includes('interactKeyDeLabel()'));
check('階段確認は triggered で二重遷移しない', mainTs.includes('!bossGate.triggered'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
