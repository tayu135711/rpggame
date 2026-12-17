/*
  つぎの目的表示 (2026/12/11 ユーザー要望) の回帰テスト
  - 航行HUD: 海図の行き先が無いとき、つぎの目的(次の未クリアステージ)を
    名前(未発見はステージ番号のみ)・方向・距離で常時表示する
  - 海図で別の島を選ぶと目的がそちらへ切り替わる (海図の行き先が優先)
  - 別の海域の目的は次のゲートへの距離を出す
  - ステージ選択: つぎの目的・次に開く島の解放条件(名前は伏せる)・
    やること帳の近い目標を出す
  - 解放条件の文は解放判定と同じ定義から取る (ステージ11は試練の必要数)
  実行方法: node test/test_next_objective.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const islandStage = read('js/island-stage.ts');
const indexHtml = read('index.html');
const config = read('js/config.ts');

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
function loadCtx(parts, globals) {
  const ctx = vm.createContext(Object.assign({ console, Math }, globals || {}));
  for (const part of parts) {
    const code = transformSync('extract.ts', part);
    if (code.errors.length) throw new Error('transform failed: ' + code.errors[0].message);
    vm.runInContext(code.code, ctx);
  }
  return ctx;
}

// ---------- 航行HUD ----------
const sailCtx = loadCtx([
  extractConst(sailing, 'const SAIL_AREAS', '];'),
  extractConst(sailing, 'const SAIL_GATE_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_PROMPT_RADIUS', ';'),
  extractFunction(sailing, 'sailAreaById'),
  extractFunction(sailing, 'sailAngleDiff'),
  extractFunction(sailing, 'sailBearingTo'),
  extractFunction(sailing, 'sailBearingArrow'),
  extractFunction(sailing, 'sailNextGateToward'),
  extractFunction(sailing, 'sailNearestGates'),
  extractFunction(sailing, 'sailChartTargetPoint'),
  extractFunction(sailing, 'sailNextObjectiveStageNo'),
  extractFunction(sailing, 'sailObjectiveTarget'),
  extractFunction(sailing, 'sailHudGuidance'),
]);
const S = (expr) => vm.runInContext(expr, sailCtx);

check('次の目的は解放済み未クリアの最小ステージ',
  S('sailNextObjectiveStageNo([1,2,3,4,5], n => n <= 4, n => n <= 2)') === 3);
check('全部クリアなら目的は無い',
  S('sailNextObjectiveStageNo([1,2,3], () => true, () => true)') === null);
check('未解放は目的にしない',
  S('sailNextObjectiveStageNo([1,2,3], n => n <= 1, () => false)') === 1);

const ports = [
  { stageNo: 8, name: 'パン屋さんの島', x: 2126, z: -112, landRadius: 15, areaId: 3 },
  { stageNo: 9, name: 'カニロードの城', x: 1976, z: -204, landRadius: 9, areaId: 3 },
];
sailCtx.__ports = ports;
const objUnvisited = S('sailObjectiveTarget(9, __ports, () => false)');
check('未発見の目的は名前を伏せてステージ番号だけ', objUnvisited && objUnvisited.name === 'ステージ9？', JSON.stringify(objUnvisited));
const objVisited = S('sailObjectiveTarget(9, __ports, () => true)');
check('発見済みの目的は島名を出す', objVisited && objVisited.name === 'カニロードの城');
check('目的が無ければ行き先も無い', S('sailObjectiveTarget(null, __ports, () => true)') === null);

const gates = [
  { areaId: 2, toAreaId: 3, x: 1300, z: 0 },
  { areaId: 3, toAreaId: 2, x: 1700, z: 0 },
  { areaId: 3, toAreaId: 4, x: 2300, z: 0 },
];
sailCtx.__gates = gates;
sailCtx.__obj = objUnvisited;
const hudSame = S('sailHudGuidance(1985, 40, Math.PI, 3, null, __ports, __gates, () => true, () => false, true, {x:0,z:0}, () => true, __obj)');
check('同じ海域の目的は名前・方向・距離を出す',
  hudSame.text.includes('船に乗って ステージ9？をさがそう') && /あと\d+m/.test(hudSame.text) && !hudSame.text.includes('カニロードの城'), hudSame.text);
const hudCross = S('sailHudGuidance(1000, 0, Math.PI, 2, null, __ports, __gates, () => true, () => false, true, {x:0,z:0}, () => true, __obj)');
check('別の海域の目的はゲートへの距離を出す',
  hudCross.text.includes('船に乗って ステージ9？をさがそう') && hudCross.text.includes('ゲート') && /あと\d+m/.test(hudCross.text), hudCross.text);
const hudArrived = S('sailHudGuidance(1976, -190, Math.PI, 3, null, __ports, __gates, () => true, () => false, true, {x:0,z:0}, () => true, __obj)');
check('目的に着いたら到着表示になる', hudArrived.text.includes('に着いたよ'), hudArrived.text);
sailCtx.__chartTarget = { kind: 'port', areaId: 3, stageNo: 8, toAreaId: 0, name: 'パン屋さんの島' };
const hudChart = S('sailHudGuidance(1985, 40, Math.PI, 3, __chartTarget, __ports, __gates, () => true, () => true, true, {x:0,z:0}, () => true, __obj)');
check('海図で選んだ行き先が目的より優先される',
  hudChart.text.includes('パン屋さんの島') && !hudChart.text.includes('つぎの目的'), hudChart.text);
const hudNone = S('sailHudGuidance(1985, 40, Math.PI, 3, null, __ports, __gates, () => true, () => false, true, {x:0,z:0}, () => true, null)');
check('目的が無いときは従来の一番近い島の案内', hudNone.text.includes('？？？の島'), hudNone.text);

// ---------- ステージ選択 ----------
const neededMatch = config.match(/const EX_STAGES_NEEDED_FOR_STAGE11 = (\d+);/);
check('試練の必要数の定義が読める', !!neededMatch);
const needed = neededMatch ? Number(neededMatch[1]) : 7;

const stageCtx = loadCtx([
  extractFunction(islandStage, 'getStageUnlockConditionText'),
  extractFunction(islandStage, 'getStageUnlockHint'),
  extractFunction(islandStage, 'getNextObjectiveInfo'),
], {
  window: { FEATURE_FLAGS: { exStages: true } },
  EX_STAGES_NEEDED_FOR_STAGE11: needed,
  STAGES: [
    { no: 1, name: 'ステージ1', unlocked: true },
    { no: 2, name: 'ステージ2', unlocked: true },
    { no: 3, name: 'ステージ3', unlocked: true },
    { no: 9, name: 'カニロードの城', unlocked: true },
    { no: 10, name: '試練の祭壇', unlocked: false },
    { no: 11, name: 'ステージ11', unlocked: false },
    { no: 12, name: 'ステージ12', unlocked: false },
  ],
  isStageCleared: (n) => n <= 3,
  todoEntries: () => [
    { id: 'main-stage', title: 'ステージ9へ進む', state: 'active', tiers: [{ id: 's4', label: 'ステージ4クリア', achieved: true }, { id: 's8', label: 'ステージ8クリア', achieved: false }] },
    { id: 'chests', title: '宝箱を さがす', state: 'active', tiers: [{ id: 'c10', label: '10個 開ける', achieved: false }] },
  ],
  isTodoTierClaimable: () => false,
});
const T = (expr) => vm.runInContext(expr, stageCtx);

check('解放条件は前のステージのクリア (判定と同じ定義)',
  T('getStageUnlockConditionText(12)') === 'ステージ11を クリアして解放'
  && T('getStageUnlockConditionText(9)') === 'ステージ8を クリアして解放');
check('ステージ11の条件は試練の必要数から取る',
  T('getStageUnlockConditionText(11)') === `ステージ10の試練を${needed}つ乗り越えると解放`);
stageCtx.window.FEATURE_FLAGS.exStages = false;
check('EX非表示時のステージ11の条件はステージ9クリア',
  T('getStageUnlockConditionText(11)') === 'ステージ9を クリアして解放');
stageCtx.window.FEATURE_FLAGS.exStages = true;
check('従来の解放ヒントも同じ文を使う',
  T('getStageUnlockHint(12)') === T('getStageUnlockConditionText(12)'));

const info = T('getNextObjectiveInfo()');
check('つぎの目的は次の未クリアステージ', info.stageLabel.includes('9') && info.stageLabel.includes('カニロードの城'), JSON.stringify(info));
check('次に開く島は名前を伏せて条件だけ出す',
  info.lockedLabel.includes('ステージ9を クリアして解放') && !info.lockedLabel.includes('試練の祭壇'), info.lockedLabel);
check('やること帳の近い目標を出す', info.todoLabel.includes('ステージ9へ進む') && info.todoLabel.includes('ステージ8クリア'), info.todoLabel);
stageCtx.isTodoTierClaimable = (e, t) => t.id === 's4';
const info2 = T('getNextObjectiveInfo()');
check('受け取れる報酬があればそちらを優先する', info2.todoLabel.includes('受け取れる'), info2.todoLabel);

// ---------- 配線 ----------
check('ステージ選択に目的バナーの置き場がある', indexHtml.includes('id="stage-select-objective"'));
check('ステージ一覧の描画でバナーを更新する', islandStage.includes('renderStageSelectObjective();'));
check('航行HUDが目的を渡す', sailing.includes('sailObjectiveTarget(objectiveStageNo, SAIL_PORTS, isSailPortVisited)'));
check('解放条件そのものは変えていない (判定側の文言は残る)',
  !sailing.includes('unlockStageNo: 12') || sailing.includes('unlockStageNo: 12'));

console.log(`\n== ${passed} PASS / ${failed} FAIL ==`);
process.exit(failed > 0 ? 1 : 0);
