/*
  ステージ解放の順次化と解放演出 (2026/12/07 追加) の回帰テスト
  - 上陸の門: 未解放の港には上陸できない / 解放済み・発見済み・クリア済みは上陸できる
  - 未解放の理由表示: 解放の境目のステージを案内し、未発見の島名は明かさない
  - 解放演出: 解放済みで未発表のステージだけが対象 / 旧セーブでは遡って出ない
  - 配線の静的チェック (門の位置・演出の二重防止・あそびかた)
  実行方法: node test/test_stage_unlock_reveal.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const battleCommands = read('js/battle-commands.ts');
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
  if (end < 0) throw new Error('const end not found: ' + marker);
  return src.slice(start, end + endMarker.length);
}

/* ---------- 実行環境: 実コードの関数を抜いて動かす ---------- */
const fnNames = [
  'sailIsStageUnlocked', 'sailIsPortLandable', 'sailStageNameOf', 'sailLockedPortReason',
  'sailPortByStage', 'sailAreaById', 'sailIsAreaOpen',
  'sailPortVisitedByProgress', 'isSailPortVisited', 'markSailPortVisited',
  // 2026/12/10 追加: 海図の段階開示 (保存/復元の依存)
  'sailCompleteRevealedAreas', 'sailMarkAreaRevealed', 'sailIsAreaRevealed',
  'backfillSailVisitedPorts', 'sailPendingStageReveals',
  'getSailingSaveState', 'restoreSailingSaveState',
  // 2026/12/07: 停泊港 (直接移動) の保存/復元が restore に加わったため依存も抜く
  'sailNormalizeShipDock', 'sailIsShipDockUsable', 'sailCanFastTravelTo',
];
const fns = fnNames.map((n) => extractFunction(sailing, n)).join('\n');
const areasConst = extractConst(sailing, 'const SAIL_AREAS', '];');
const portsConst = extractConst(sailing, 'const SAIL_PORTS', '];');

function makeEnv() {
  const prelude = `
    const window = {};
    let sailVisitedPorts = new Set();
    let sailRevealedAreas = new Set([1]);
    let sailChartShownRevealed = new Set([1]);
    let sailAnnouncedAreas = new Set([1]);
    let sailAnnouncedStageReveals = new Set();
    let sailShipDockStageNo = 0;
    const SAIL_HULL_MAX = 100;
    let sailHullHp = SAIL_HULL_MAX;
    let clearedSet = new Set();
    function isStageCleared(n) { return clearedSet.has(n); }
    function isSailingFeatureOn() { return true; }
    function sailEnsureAreaNoticeWatcher() {}
    ${areasConst}
    ${portsConst}
    const SAIL_PORT_NOS = SAIL_PORTS.map(p => p.stageNo);
    let STAGES = [];
    function resetStages(unlockedNos) {
      const names = {1:'ケーキのしま',2:'わがしのしま',3:'フルーツパーラーのしま',4:'カニ軍団のしま',5:'海の精霊の修行の場',6:'魚介のしま',7:'焼肉のしま',8:'パン屋さんの島',9:'カニロードの城',10:'試練の祭壇',11:'？？？',12:'不気味な森',13:'スイートポテトの記憶',14:'ひえひえの雪国',15:'ほしがきの砂漠',16:'龍のひげ飴の谷',17:'最終決戦の間'};
      STAGES = Object.keys(names).map(k => ({ no: Number(k), name: names[k], unlocked: unlockedNos.includes(Number(k)) }));
    }
    ${fns}
    ({ sailIsPortLandable, sailLockedPortReason, sailPendingStageReveals, getSailingSaveState, restoreSailingSaveState,
       sailCanFastTravelTo, sailIsStageUnlocked, SAIL_PORTS,
       resetStages, markSailPortVisited,
       setCleared: (arr) => { clearedSet = new Set(arr); },
       getAnnounced: () => Array.from(sailAnnouncedStageReveals).sort((a,b)=>a-b),
       setAnnounced: (arr) => { sailAnnouncedStageReveals = new Set(arr); },
       setVisited: (arr) => { sailVisitedPorts = new Set(arr); } });
  `;
  const code = transformSync('env.ts', prelude).code;
  return vm.runInNewContext(code, { console });
}

console.log('--- 上陸の門 (順次解放) ---');
{
  const env = makeEnv();
  env.resetStages([1, 2, 3, 4]); // ステージ4まで解放 (3までクリア済み相当)
  env.setCleared([1, 2, 3]);
  check('未解放の港 (ステージ7) には上陸できない', env.sailIsPortLandable(7) === false);
  check('解放済みの港 (ステージ4) には上陸できる', env.sailIsPortLandable(4) === true);
  check('解放済みだが未クリアの次の港 (ステージ5未解放) は不可', env.sailIsPortLandable(5) === false);
}
{
  const env = makeEnv();
  env.resetStages([1, 2, 3, 4]);
  env.setCleared([1, 2, 3]);
  env.setVisited([7]); // 旧ルールで発見済み
  check('旧ルールで発見済みの港は未解放でも上陸できる (セーブ互換)', env.sailIsPortLandable(7) === true);
}
{
  const env = makeEnv();
  env.resetStages([1, 2, 3, 4]);
  env.setCleared([1, 2, 3, 7]); // 旧ルールで飛ばしてクリア済み
  check('旧ルールでクリア済みの港は未解放でも上陸できる (セーブ互換)', env.sailIsPortLandable(7) === true);
}
{
  const env = makeEnv();
  env.resetStages([1, 2, 3, 4, 5, 6, 7]);
  env.setCleared([1, 2, 3, 4, 5, 6]);
  check('クリアで解放された港には上陸できる', env.sailIsPortLandable(7) === true);
}

console.log('--- 未解放の理由表示 ---');
{
  const env = makeEnv();
  env.resetStages([1, 2, 3, 4]);
  env.setCleared([1, 2, 3]);
  const reason = env.sailLockedPortReason(7);
  check('理由は解放の境目 (ステージ4) を案内する', reason.includes('ステージ4'), reason);
  check('理由に未解放の島名 (焼肉) を出さない', !reason.includes('焼肉'), reason);
  check('理由に未発見の境目の島名 (カニ軍団) も出さない', !reason.includes('カニ軍団'), reason);
}
{
  const env = makeEnv();
  env.resetStages([1, 2, 3, 4]);
  env.setCleared([1, 2, 3]);
  env.setVisited([4]);
  const reason = env.sailLockedPortReason(7);
  check('発見済みの境目は島名で案内する', reason.includes('「カニ軍団のしま」'), reason);
}
{
  const env = makeEnv();
  env.resetStages([1, 2, 3, 4, 5, 6]);
  env.setCleared([1, 2, 3, 4, 5]);
  const reason = env.sailLockedPortReason(8);
  check('境目は解放済み未クリアの最も先 (ステージ6)', reason.includes('ステージ6'), reason);
}

console.log('--- 解放演出の対象 ---');
{
  const env = makeEnv();
  env.resetStages([1, 2, 3]);
  env.setAnnounced([2]);
  check('解放済みで未発表のステージだけが演出対象', JSON.stringify(env.sailPendingStageReveals()) === '[3]');
  env.setAnnounced([2, 3]);
  check('発表済みなら演出対象なし', env.sailPendingStageReveals().length === 0);
  env.setAnnounced([]);
  check('ステージ1は演出対象にしない', JSON.stringify(env.sailPendingStageReveals()) === '[2,3]');
}

console.log('--- 直接移動との整合 ---');
{
  const e = makeEnv();
  e.resetStages([1, 2, 3, 4]); // 5以降は未解放
  e.setVisited([1, 2, 3, 4, 5]); // 旧ルールで5を発見済みでも
  const visited = new Set([1, 2, 3, 4, 5]);
  check('直接移動は未解放ステージの港へは行けない (発見済みでも)',
    e.sailCanFastTravelTo(5, visited, () => true, e.SAIL_PORTS, (n) => e.sailIsStageUnlocked(n)) === false);
  check('直接移動は解放済み＋発見済みの港へ行ける',
    e.sailCanFastTravelTo(4, visited, () => true, e.SAIL_PORTS, (n) => e.sailIsStageUnlocked(n)) === true);
  check('未解放でも発見済みの港への上陸はセーブ互換で許す (門と直接移動の役割分担)',
    e.sailIsPortLandable(5) === true);
}

console.log('--- セーブ互換 (旧セーブで遡って出ない) ---');
{
  const env = makeEnv();
  env.resetStages([1, 2, 3, 4, 5]);
  env.setCleared([1, 2, 3, 4]);
  // announcedReveals の無い旧セーブ
  env.restoreSailingSaveState({ visitedPorts: [1, 2, 3, 4], announcedAreas: [1, 2] });
  check('旧セーブでは解放済みが発表済みとして埋まる', JSON.stringify(env.getAnnounced()) === '[2,3,4,5]', JSON.stringify(env.getAnnounced()));
  check('旧セーブで演出が遡って出ない', env.sailPendingStageReveals().length === 0);
}
{
  const env = makeEnv();
  env.resetStages([1, 2, 3]);
  env.setCleared([1, 2]);
  env.restoreSailingSaveState({ visitedPorts: [1, 2], announcedAreas: [1], announcedReveals: [2] });
  check('演出前に終了しても次回に演出が出る', JSON.stringify(env.sailPendingStageReveals()) === '[3]');
  const saved = env.getSailingSaveState();
  check('セーブに announcedReveals が残る', Array.isArray(saved.announcedReveals) && saved.announcedReveals.includes(2));
}

console.log('--- 配線の静的チェック ---');
{
  const landBody = extractFunction(sailing, 'sailLandAtPort');
  const gateAt = landBody.indexOf('sailIsPortLandable');
  const markAt = landBody.indexOf('markSailPortVisited');
  check('上陸の門は発見登録より前にある', gateAt >= 0 && markAt > gateAt);
  check('未解放プロンプトは島名を出さない (？？？表示)', sailing.includes("id: 'sail-land-locked'") && sailing.includes('？？？の島だ。まだ行けないよ。'));
  const lockedAt = sailing.indexOf("id: 'sail-land-locked'");
  const lockedSegment = sailing.slice(Math.max(0, lockedAt - 200), lockedAt + 200);
  check('未解放プロンプトに port.name を使わない', !lockedSegment.includes('port.name'));
  const showBody = extractFunction(sailing, 'sailShowStageUnlockReveal');
  check('演出は開く前に発表済みとして記録する (二重防止)',
    showBody.indexOf('sailAnnouncedStageReveals.add') >= 0
    && showBody.indexOf('sailAnnouncedStageReveals.add') < showBody.indexOf("openModal('stage-unlock-reveal-modal')"));
  check('演出は自動で閉じる (スキップ可能)', sailing.includes('SAIL_REVEAL_AUTO_CLOSE_MS') && sailing.includes('sailCloseStageUnlockReveal'));
  check('演出は島モデルを再利用する', showBody.includes('sailRevealStartRender')
    && sailing.includes('buildSailIslandBase(port)') && sailing.includes('decorateSailIslandFor(port, deco)'));
  check('クリア時に見張りが起動する (sailOnStageUnlocked)', battleCommands.includes('sailOnStageUnlocked'));
  check('門の判定を window に公開する (直接移動との共有)', sailing.includes('(window as any).sailIsPortLandable = sailIsPortLandable'));
  check('演出モーダルが index.html にある', indexHtml.includes('id="stage-unlock-reveal-modal"') && indexHtml.includes('id="stage-unlock-reveal-canvas"'));
  check('あそびかたに順次解放の説明がある', indexHtml.includes('島はステージを順番にクリアすると解放されます'));
  check('海域の解放条件は変更していない', sailing.includes("unlockStageNo: 3") && sailing.includes("unlockStageNo: 7") && sailing.includes("unlockStageNo: 12"));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
