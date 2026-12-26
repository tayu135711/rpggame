/*
  敵船戦闘の遷移でマップが一瞬見える不具合の回帰テスト (2026/12/07 追加)

  実機報告「敵船との戦闘になる時一瞬だけマップが表示される」の修正を固定する。
  原因: startSeaBattle がエンカウント演出(「！」→黒フェード)の前に
  島オーバーレイを即座に隠していたため、演出の間メインループが
  フィールド分岐へ入り、航行画面の代わりにマップが見えていた。

  遷移の仕様として次を検証する:
  - startSeaBattle は島オーバーレイを同期的に隠さない
  - 黒フェードが掛かり切った瞬間(beforeBattleStart)に隠し、その後に
    startBattle が呼ばれる (隠す→戦闘開始の順序)
  - 場面切替ガードで演出が中止されたら、オーバーレイを隠さず航行へ戻す
  - startBattle が例外で失敗したら、航行画面へ戻す
  - 戦闘が始まっている場合は中止処理で畳まない
  実行方法: node test/test_sea_battle_transition.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const mainTs = read('js/main.ts');
const sailing = read('js/sailing.ts');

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

function toJs(tsSlice) {
  const code = transformSync('extract.ts', tsSlice);
  if (code.errors.length) throw new Error('transform failed: ' + code.errors[0].message);
  return code.code;
}

const triggerEncounterJs = toJs(extractFunction(mainTs, 'triggerEncounter'));
const startSeaBattleJs = toJs(extractFunction(sailing, 'startSeaBattle'));
// 周BH: startSeaBattle が使う航行ダイアログ一括クローズの依存
const sailCloseDialogsJs = toJs(
  sailing.slice(sailing.indexOf('const SAIL_DIALOG_IDS'), sailing.indexOf('];', sailing.indexOf('const SAIL_DIALOG_IDS')) + 2)
  + '\n' + extractFunction(sailing, 'sailCloseDialogs'));
const sailAbortSeaBattleJs = toJs(extractFunction(sailing, 'sailAbortSeaBattle'));
const sailRestoreContextJs = toJs(extractFunction(sailing, 'sailRestoreSeaBattleContext'));
const sailRestoreViewJs = toJs(extractFunction(sailing, 'sailRestoreIslandViewAfterBattle'));

function makeElement() {
  return {
    style: {},
    classList: { add() {}, remove() {}, contains() { return false; } },
    offsetWidth: 100,
    getClientRects() { return [{}]; },
  };
}

function makeWorld(opts = {}) {
  const elements = {
    'island-overlay': makeElement(),
    'encounter-flash': makeElement(),
    'encounter-exclaim': makeElement(),
    'battle-overlay': makeElement(),
  };
  elements['island-overlay'].style.display = 'flex';
  elements['battle-overlay'].style.display = 'none';

  let now = 0;
  const timers = [];
  const calls = [];
  const sandbox = {
    console,
    performance: { now: () => now },
    setTimeout: (fn, ms) => { timers.push({ at: now + (ms || 0), fn }); return timers.length; },
    clearTimeout: () => {},
    document: { getElementById: (id) => elements[id] || null },
    SFX: { encounterJingle() {} },
    ENEMY_TYPES: [{ name: 'テスト敵', baseHp: 100 }],
    scaleEnemyHp: (hp) => hp,
    rollDisplayLevelForStage: () => 10,
    sailSeaEnemyAreaDef: () => ({ repStageNo: 2 }),
    sailSeaEnemyRepStage: (areaId, big) => (big ? 11 : 2),
    sailHideHeroLine() {},
    sailScaleSeaType: (t) => t,
    sailPlayAreaBgm() {},
    sailBigLineUntil: 0,
    sailCancelSeaFishing() {},
    // 2026/12/26追加(周CJ): 戦闘開始時に案内ボタンを隠す呼び出し先スタブ
    sailUpdatePromptButton() {},
    closeConfirmDialog() {},
    startBattle(e) {
      calls.push({ kind: 'startBattle', overlay: elements['island-overlay'].style.display, flash: elements['encounter-flash'].style.opacity });
      if (opts.startBattleThrows) throw new Error('boom');
      sandbox.battleState = { enemy: e };
      elements['battle-overlay'].style.display = 'flex';
    },
  };
  sandbox.window = sandbox;
  sandbox.storyFlags = {};
  sandbox.saveGame = () => {};
  sandbox.battleState = null;

  const prelude = `
    let encounterLocked = false;
    let mazeSceneGeneration = 1;
    const encounterFlashEl = document.getElementById('encounter-flash');
    const encounterExclaimEl = document.getElementById('encounter-exclaim');
    let sailingActive = true;
    let sailTransitioning = false;
    let seaBattleActive = false;
    let seaBattlePending = false;
    let seaBattleShip = null;
    let seaBattleOutcome = null;
    let seaBattlePrevStageNo = null;
    let seaBattlePrevMapMode = null;
    let sailPromptTarget = null;
    let sailSpeed = 5;
    let sailTurnVel = 1;
    let sailInputVecX = 1;
    let sailInputVecZ = 1;
    let currentStageNo = 1;
    let currentMapMode = 'island';
  `;
  vm.createContext(sandbox);
  vm.runInContext(prelude, sandbox);
  vm.runInContext(triggerEncounterJs, sandbox);
  vm.runInContext(sailRestoreContextJs, sandbox);
  vm.runInContext(sailRestoreViewJs, sandbox);
  vm.runInContext(sailAbortSeaBattleJs, sandbox);
  vm.runInContext(sailCloseDialogsJs, sandbox);
  vm.runInContext(startSeaBattleJs, sandbox);

  function advance(ms) {
    const target = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (!next || next.at > target) break;
      timers.shift();
      now = next.at;
      next.fn();
    }
    now = target;
  }
  const ship = { def: { areaId: 1 }, partyIdx: [0], immunityUntil: 0 };
  return { sandbox, elements, calls, advance, ship, getNow: () => now };
}

console.log('--- 敵船戦闘の遷移順序 ---');
{
  const w = makeWorld();
  w.sandbox.startSeaBattle(w.ship);
  check('startSeaBattle は島オーバーレイを同期的に隠さない',
    w.elements['island-overlay'].style.display === 'flex',
    `display=${w.elements['island-overlay'].style.display}`);
  check('演出中は seaBattlePending が立つ',
    vm.runInContext('seaBattlePending', w.sandbox) === true);

  w.advance(260);
  check('「！」の間 (260ms) は航行画面のまま黒フェードが始まる',
    w.elements['island-overlay'].style.display === 'flex'
    && w.elements['encounter-flash'].style.opacity === '1',
    `overlay=${w.elements['island-overlay'].style.display} flash=${w.elements['encounter-flash'].style.opacity}`);

  w.advance(460);
  check('黒フェード完了後に島オーバーレイを隠してから startBattle が呼ばれる',
    w.calls.length === 1 && w.calls[0].overlay === 'none' && w.calls[0].flash === '1',
    JSON.stringify(w.calls));
  check('戦闘開始後は戦闘画面が出ている',
    w.elements['battle-overlay'].style.display === 'flex' && !!w.sandbox.battleState);

  w.advance(160);
  check('戦闘画面へフェードインしてロックが解ける',
    w.elements['encounter-flash'].style.opacity === '0'
    && vm.runInContext('encounterLocked', w.sandbox) === false);

  w.advance(10000);
  check('見張りタイマーは開始済みの戦闘を畳まない',
    vm.runInContext('seaBattleActive', w.sandbox) === true
    && w.elements['island-overlay'].style.display === 'none');
}

console.log('--- 演出中止 (場面切替ガード) ---');
{
  const w = makeWorld();
  w.sandbox.startSeaBattle(w.ship);
  vm.runInContext('mazeSceneGeneration = 2', w.sandbox); // 演出中に場面が切り替わった
  w.advance(260);
  check('中止時は startBattle が呼ばれない', w.calls.length === 0, JSON.stringify(w.calls));
  check('中止時は島オーバーレイを隠さない (航行画面のまま)',
    w.elements['island-overlay'].style.display === 'flex',
    `display=${w.elements['island-overlay'].style.display}`);
  check('中止時は海上戦闘の状態が戻り、敵船に猶予が付く',
    vm.runInContext('seaBattleActive', w.sandbox) === false
    && vm.runInContext('seaBattlePending', w.sandbox) === false
    && w.ship.immunityUntil > 0,
    `immunityUntil=${w.ship.immunityUntil}`);
  check('中止時はステージ文脈が戻る',
    vm.runInContext('currentStageNo', w.sandbox) === 1
    && w.sandbox.__seaBattleBg === false);
}

console.log('--- startBattle の例外 ---');
{
  const w = makeWorld({ startBattleThrows: true });
  w.sandbox.startSeaBattle(w.ship);
  w.advance(260 + 460);
  check('例外時も島オーバーレイは隠れた状態で startBattle が試みられる',
    w.calls.length === 1 && w.calls[0].overlay === 'none', JSON.stringify(w.calls));
  check('例外時は航行画面へ戻る (オーバーレイ再表示)',
    w.elements['island-overlay'].style.display === 'flex'
    && vm.runInContext('seaBattleActive', w.sandbox) === false,
    `display=${w.elements['island-overlay'].style.display}`);
}

console.log('--- 通常エンカウント (フックなし) の互換 ---');
{
  const w = makeWorld();
  w.sandbox.triggerEncounter({ isBoss: false });
  w.advance(260 + 460);
  check('フックなしでも従来どおり戦闘が始まる',
    w.calls.length === 1 && !!w.sandbox.battleState, JSON.stringify(w.calls));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
