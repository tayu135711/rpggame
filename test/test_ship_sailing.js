/*
  船移動 (Phase 0/0.5/1) の回帰テスト (2026/12/06 追加)
  - 航行の純粋関数 (旋回・速度・押し出し・海域クランプ) を実コードから抜いて検証
  - 発見ゲート (解放条件・フラグOFFで無効・対象は 1/2/99 のみ) と visitedPorts の
    保存/復元/旧セーブ補完 (backfill)
  - Phase 0.5: 入場時処理 (prepare/commit) の挙動等価性
    (スタミナ消費は commit のみ、非常食ゲート、回廊リセットはメインのみ)
  - 配線の静的チェック (出発ハンドラが prepare→commit を使う、海モード委譲、
    save.ts の任意項目、フラグ)
  実行方法: node test/test_ship_sailing.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const stage = read('js/island-stage.ts');
const save = read('js/save.ts');
const config = read('js/config.ts');
const main = read('src/main.ts');
const indexHtml = read('index.html');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  // 引数リストの対応する ')' を先に見つける (型注釈の波括弧を誤認しないため)
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  // 戻り値の型注釈 (: { ... } 形式) があると本体の '{' と紛れるので、
  // ')' の後ろの '{' を候補として順に試し、コンパイルできる抜き出しを採用する。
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
      // 戻り値の型注釈だけの抜き出しは「本体のない宣言」として消えてしまうので、
      // 変換後のコードに実体 (function 名) が残る候補だけを採用する。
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

/* ================= 航行の純粋関数 + 発見ゲート + 保存 ================= */
const garden = { state: null };
let clearedSet = new Set();
const sailCtx = runBundle([
  extractConst(sailing, 'const SAIL_PORTS', '];'),
  extractConst(sailing, 'const SAIL_PORT_NOS', ';'),
  extractConst(sailing, 'let sailVisitedPorts', ';'),
  ...['sailDockPoint', 'sailAngleDiff', 'sailTurnToward', 'sailApproachSpeed',
    'sailPushOutOfCircles', 'sailClampToSea', 'isSailingFeatureOn', 'isSailingUnlocked',
    'isSailPortVisited', 'isSailDiscoveryBlocked', 'markSailPortVisited',
    'getSailingSaveState', 'restoreSailingSaveState', 'backfillSailVisitedPorts']
    .map((fn) => extractFunction(sailing, fn)),
].join('\n'), {
  window: {
    FEATURE_FLAGS: { sailing: true },
    getEventGardenSaveState: () => garden.state,
  },
  isStageCleared: (no) => clearedSet.has(no),
  isEventStageUnlocked: () => false,
});
const S = (expr) => vm.runInContext(expr, sailCtx);

// --- 旋回: 最短方向・上限つき ---
check('sailTurnToward: 目標へ上限ぶんだけ回る', near(S('sailTurnToward(0, 1.0, 0.3)'), 0.3));
check('sailTurnToward: ±π をまたぐ最短方向 (+方向へ回る)', near(S('sailTurnToward(3.0, -3.0, 0.5)'), 3.0 + (2 * Math.PI - 6), 0.001));
check('sailAngleDiff: 反対方向は π', near(Math.abs(S('sailAngleDiff(0, Math.PI)')), Math.PI));

// --- 速度: 指数接近で目標へ収束 (引数順は speed, target, tau, dt) ---
let v = 0; for (let i = 0; i < 400; i++) v = S(`sailApproachSpeed(${v}, 10, 0.55, 0.016)`);
check('sailApproachSpeed: 目標速度へ収束する', near(v, 10, 0.01), String(v));
check('sailApproachSpeed: 1フレームで行き過ぎない', S('sailApproachSpeed(0, 10, 0.55, 0.016)') < 10);

// --- 押し出し: 円の内側からは半径+余白へ、外側は不変 (戻り値は [x, z]) ---
const pushed = S('sailPushOutOfCircles(1, 0, [{x:0, z:0, r:10}], 1.1)');
check('sailPushOutOfCircles: 内側の点は円周+余白へ押し出される', near(Math.hypot(pushed[0], pushed[1]), 11.1, 0.001), JSON.stringify(pushed));
const outside = S('sailPushOutOfCircles(50, 0, [{x:0, z:0, r:10}], 1.1)');
check('sailPushOutOfCircles: 外側の点は動かない', outside[0] === 50 && outside[1] === 0);

// --- 海域クランプ (戻り値は [x, z]) ---
const clamped = S('sailClampToSea(200, 0, 150)');
check('sailClampToSea: 海域の外は円周へ', near(Math.hypot(clamped[0], clamped[1]), 150, 0.001));
const insideSea = S('sailClampToSea(10, 10, 150)');
check('sailClampToSea: 内側は不変', insideSea[0] === 10 && insideSea[1] === 10);

// --- 接岸点: 島中心から landRadius+2.5 で、拠点寄り ---
const dock1 = S('sailDockPoint(SAIL_PORTS[0])');
const port1 = S('SAIL_PORTS[0]');
check('sailDockPoint: 中心からの距離は landRadius+2.5', near(Math.hypot(dock1.x - port1.x, dock1.z - port1.z), port1.landRadius + 2.5, 0.001));
check('sailDockPoint: 拠点 (原点) に近い側にある', Math.hypot(dock1.x, dock1.z) < Math.hypot(port1.x, port1.z));

// --- 発見ゲート ---
clearedSet = new Set();
check('未解放 (ステージ1未クリア) では航行自体が閉じている', S('isSailingUnlocked()') === false);
check('未解放では発見ブロックも効かない (従来挙動)', S('isSailDiscoveryBlocked(2)') === false);
clearedSet = new Set([1]);
check('ステージ1クリアで解放される', S('isSailingUnlocked()') === true);
S('restoreSailingSaveState({})');
check('旧セーブ補完: クリア済みのステージ1は発見済みになる', S('isSailPortVisited(1)') === true);
check('未発見のステージ2はブロックされる', S('isSailDiscoveryBlocked(2)') === true);
check('未発見のオアシス(99)はブロックされる', S('isSailDiscoveryBlocked(99)') === true);
check('海域外のステージ3はブロックされない (従来どおり)', S('isSailDiscoveryBlocked(3)') === false);
S('markSailPortVisited(2)');
check('発見登録後はステージ2が解放される', S('isSailDiscoveryBlocked(2)') === false);
check('保存状態は visitedPorts だけを持つ', JSON.stringify(Object.keys(S('getSailingSaveState()'))) === '["visitedPorts"]');
check('保存状態に 1 と 2 が入る', JSON.stringify(S('getSailingSaveState().visitedPorts')) === '[1,2]');

// --- 保存/復元の堅牢性 (旧セーブ・壊れた値) ---
S('restoreSailingSaveState(undefined)');
check('restore(undefined) で落ちない', true);
S('restoreSailingSaveState({ visitedPorts: [99, 12345, "x", 2] })');
check('不正な港番号は捨てられる', JSON.stringify(S('getSailingSaveState().visitedPorts')) === '[1,2,99]', JSON.stringify(S('getSailingSaveState()')));

// --- 補完: ステージ2クリア済み・イベント庭園の進行 ---
clearedSet = new Set([1, 2]);
S('restoreSailingSaveState({})');
check('補完: ステージ2クリア済みなら発見済み', S('isSailPortVisited(2)') === true);
garden.state = { piratesDefeated: 2, bossCleared: false };
S('restoreSailingSaveState({})');
check('補完: イベント庭園を遊んだ形跡があればオアシス発見済み', S('isSailPortVisited(99)') === true);
garden.state = null;

// --- フラグOFFで完全に従来挙動 ---
vm.runInContext('window.FEATURE_FLAGS.sailing = false', sailCtx);
check('フラグOFF: 解放されない', S('isSailingUnlocked()') === false);
check('フラグOFF: 発見ブロックが一切効かない', S('isSailDiscoveryBlocked(2)') === false && S('isSailDiscoveryBlocked(99)') === false);
vm.runInContext('window.FEATURE_FLAGS.sailing = true', sailCtx);

/* ================= Phase 0.5: 入場時処理の等価性 ================= */
const calls = { consume: [], poison: 0, tick: 0, toast: 0 };
let emergencyResult = false;
const entryCtx = runBundle([
  'const STAMINA_COST_STAGE = 1;',
  'let corridorUsedForStage = { 5: true };',
  extractFunction(stage, 'prepareStageEntryDeparture'),
  extractFunction(stage, 'commitStageEntryDeparture'),
].join('\n'), {
  window: {},
  stamina: 3,
  showToast: () => { calls.toast++; },
  SFX: { error() {}, success() {} },
  tryGrantEmergencyFood: () => emergencyResult,
  getStomachDepletedHelpMessage: () => 'help',
  tickAllFreshness: () => { calls.tick++; },
  consumeStamina: (n) => { calls.consume.push(n); },
  onDepartForFoodPoison: () => { calls.poison++; },
});
const E = (expr) => vm.runInContext(expr, entryCtx);

entryCtx.stamina = 3; calls.consume = []; calls.poison = 0; calls.tick = 0;
check('prepare: スタミナありなら入場可', E('prepareStageEntryDeparture()') === true);
check('prepare: 鮮度tickは1回だけ走る', calls.tick === 1);
check('prepare: スタミナはまだ消費しない (消費は commit)', calls.consume.length === 0);
E('commitStageEntryDeparture({ kind: "main", stageNo: 5 })');
check('commit(メイン): スタミナを STAMINA_COST_STAGE 消費', calls.consume.length === 1 && calls.consume[0] === 1);
check('commit(メイン): 食中毒チェックが走る', calls.poison === 1);
check('commit(メイン): 回廊リセットされる', E('corridorUsedForStage[5]') === false);

E('corridorUsedForStage[5] = true');
E('commitStageEntryDeparture({ kind: "event", stageNo: null })');
check('commit(イベント): 回廊はリセットされない', E('corridorUsedForStage[5]') === true);
check('commit(イベント): スタミナ消費と食中毒は走る', calls.consume.length === 2 && calls.poison === 2);

entryCtx.stamina = 0; emergencyResult = true; calls.consume = [];
check('prepare: スタミナ0+非常食が配られたら入場不可', E('prepareStageEntryDeparture()') === false);
check('prepare: 入場不可のとき commit 相当の消費は起きていない', calls.consume.length === 0);
emergencyResult = false; calls.toast = 0;
check('prepare: スタミナ0+非常食なしでも入場不可+案内', E('prepareStageEntryDeparture()') === false && calls.toast === 1);

/* ================= 配線の静的チェック ================= */
const handlerStart = stage.indexOf("btnDepart.addEventListener('click'");
const handler = stage.slice(handlerStart, handlerStart + 6000);
check('出発ハンドラが prepare を呼ぶ', handler.includes('prepareStageEntryDeparture()'));
check('出発ハンドラが commit を呼ぶ', handler.includes('commitStageEntryDeparture('));
check('prepare は commit より前に呼ばれる', handler.indexOf('prepareStageEntryDeparture()') < handler.indexOf('commitStageEntryDeparture('));
check('出発ハンドラに発見ゲートがある', handler.includes('isSailDiscoveryBlocked'));
check('consumeStamina の直接呼び出しは commit 内の1か所だけ', (stage.match(/consumeStamina\(STAMINA_COST_STAGE\)/g) || []).length === 1);
check('onDepartForFoodPoison の呼び出しは commit 内の1か所だけ', (stage.match(/onDepartForFoodPoison\(\)/g) || []).length === 1);
const cutscene = stage.slice(stage.indexOf('function playDepartureCutscene'), stage.indexOf('function playDepartureCutscene') + 7000);
check('食事消費 (consumeActiveMeal) はカットシーン到着側に残っている', cutscene.includes('window.consumeActiveMeal()'));
check('updateIslandPlayer が海モードへ委譲する', stage.includes('isSailingActive') && stage.includes('updateSailing(dt)'));
check('ムキムキマンの航行案内 (sailingIntroSeen) がある', stage.includes("showDialogueOnce('sailingIntroSeen'"));
check('出航ボタンがステージ選択で表示更新される', stage.includes('refreshSailDepartButton'));
check('FEATURE_FLAGS に sailing がある', /sailing:\s*true/.test(config));
check('save.ts に sailing の型・保存・復元がある',
  save.includes('sailing?: { visitedPorts: number[] }') &&
  save.includes('getSailingSaveState') && save.includes('restoreSailingSaveState'));
check('sailing.ts が window に保存/復元を公開する',
  sailing.includes('getSailingSaveState = getSailingSaveState') &&
  sailing.includes('restoreSailingSaveState = restoreSailingSaveState'));
check('航行中フラグは保存対象に含まれない (getSailingSaveState は visitedPorts のみ)',
  /function getSailingSaveState\(\)[^{]*\{[^}]*visitedPorts/.test(sailing));
check('船は islandScene.attach で海へ出す (成長段階ごと運ぶ)',
  sailing.includes('islandScene.attach(boat)'));
check('帰港で船を islandPort へ戻す', sailing.includes('islandPort.add(boat)'));
check('上陸の入場も prepare/commit を使う',
  sailing.includes('prepareStageEntryDeparture') && sailing.includes('commitStageEntryDeparture'));
check('出航直後に帰港確認が出ない (sailHomeArmed で港を離れるまで無効)',
  sailing.includes('sailHomeArmed = false') && sailing.includes('sailHomeArmed = true'));
check('上陸では食事消費も入場側で確定する', sailing.includes('consumeActiveMeal()'));
check('main.ts の読み込み順に sailing がある', main.includes("'js/island-stage.ts', 'js/sailing.ts'"));
check('index.html に出航ボタンと航行HUDがある',
  indexHtml.includes('id="btn-sail-depart"') && indexHtml.includes('id="sailing-hud"') && indexHtml.includes('id="btn-sail-return"'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
