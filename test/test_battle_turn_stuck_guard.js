/**
 * test_battle_turn_stuck_guard.js — ターン停止の再発防止 (2026/12/13)
 *
 * 実機バグ: 最終決戦の間 (ステージ17・菌王戦) で「毒きのこの番です」の
 * 表示のままコマンド選択に進めず、ずっとユーザーのターンが来なかった。
 *
 * 再現で確認した経路:
 *  1. nextActor() は「○○の番です」を表示した後、モデル・カメラの
 *     表示切り替えを経てからコマンドボタンを有効化していたため、
 *     表示切り替えで例外が起きるとボタン無効のまま止まった
 *     (直前の queueAction がボタンを無効化している)。
 *  2. resolveRound() は行動の実行で例外が起きると
 *     finishRoundBookkeeping() へ進まず、次ラウンドが始まらなかった
 *     (最後のコマンド選択者の「○○の番です」表示が残る形と一致)。
 *  3. 協力の coopPlayEvents() はイベント再生の例外で playing が
 *     立ったまま残り、次のターンのコマンド選択が開かなかった。
 *
 * 修正: 表示系・行動実行の例外を握りつぶして (console.error に残す)、
 * コマンド選択 / 残りの行動 / 次ラウンドへ必ず進める。数値・判定は不変。
 *
 * 実行: node test/test_battle_turn_stuck_guard.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

const ROOT = path.join(__dirname, '..');
let passed = 0;
function check(name, cond, detail) {
  assert.ok(cond, `${name}${detail ? ` (${detail})` : ''}`);
  passed++;
}
function stripTypes(relFile) {
  const filename = path.join(ROOT, relFile);
  const result = transformSync(filename, fs.readFileSync(filename, 'utf8'));
  if (result.errors.length > 0) throw new Error(`${relFile} の型除去に失敗`);
  return result.code;
}
function extractFunction(source, name) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`);
  const m = re.exec(source);
  if (!m) throw new Error(`function ${name} が見つからない`);
  const start = m.index;
  let i = source.indexOf('{', start);
  let depth = 0, quote = null, esc = false, lineC = false, blockC = false;
  for (; i < source.length; i++) {
    const ch = source[i], nx = source[i + 1];
    if (lineC) { if (ch === '\n') lineC = false; continue; }
    if (blockC) { if (ch === '*' && nx === '/') { blockC = false; i++; } continue; }
    if (quote) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === quote) quote = null; continue; }
    if (ch === '/' && nx === '/') { lineC = true; i++; continue; }
    if (ch === '/' && nx === '*') { blockC = true; i++; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    if (ch === '}') { depth--; if (depth === 0) return source.slice(start, i + 1); }
  }
  throw new Error(`function ${name} の終端が見つからない`);
}

const battleUiSrc = stripTypes('js/battle-ui.ts');
const coopSrc = stripTypes('js/coop-battle.ts');
const guardSrc = extractFunction(battleUiSrc, 'battlePresentationGuard');

/* ---- 1. nextActor: 表示切り替えが失敗してもコマンド選択が開く ---- */
{
  const ctx = {
    console: { error: () => {} },
    battleState: { enemies: [{ hp: 10 }] },
    turnQueue: [{ name: '毒きのこ', hp: 100 }],
    activeFighter: null,
    battleCurrentActionActor: '',
    battleJustStarted: false,
    itemPanel: { style: {} },
    skillPanel: { style: {} },
    battleTutorialPracticeActive: false,
    escapeHtml: (s) => s,
    log: () => {},
    setBattleActionStatus: (m) => { ctx.__status = m; },
    setActionButtons: (v) => { ctx.__btn = v; },
    updateCommandUI: () => { ctx.__upd = true; },
    resolveRound: () => {},
    queueAction: () => {},
    isCoopBattle: () => false,
    showBattleTutorialStep: () => {},
  };
  ctx.window = {
    hideAllAllyModels: () => { throw new Error('model boom'); },
    setAllyCommandTurn: () => { throw new Error('pose boom'); },
    setBattleCameraMode: () => { throw new Error('camera boom'); },
  };
  vm.createContext(ctx);
  vm.runInContext(`${guardSrc}\n${extractFunction(battleUiSrc, 'nextActor')}\n;globalThis.__next = nextActor;`, ctx);
  ctx.__next(); // 例外が伝播しないこと自体も確認になる
  check('「毒きのこの番です」が表示される', ctx.__status === '毒きのこの番です', ctx.__status);
  check('表示切り替えが失敗してもコマンドボタンが有効になる', ctx.__btn === true, `btn=${ctx.__btn}`);
  check('コマンド表示の更新まで進む', ctx.__upd === true);
}

/* ---- 2. resolveRound: 1つの行動が失敗しても次ラウンドへ進む ---- */
(async () => {
  const ally = { name: '毒きのこ', hp: 100 };
  let secondRan = false;
  const ctx = {
    console: { error: () => {} },
    battleState: { enemies: [{ hp: 10, alive: true }] },
    pendingActions: [
      { fighter: ally, speed: 20, run: async () => { throw new Error('action boom'); } },
      { fighter: ally, speed: 10, run: async () => { secondRan = true; } },
    ],
    queuedFighters: [],
    activeFighter: ally,
    itemPanel: { style: {} },
    skillPanel: { style: {} },
    escapeHtml: (s) => s,
    log: () => {},
    setBattlePerforming: () => {},
    setActionButtons: () => {},
    isCoopBattle: () => false,
    isArenaBattle: () => false,
    arenaBattleHalted: false, // 2026/12/16 loop6: アリーナ結果確定後の停止フラグ
    stopArenaCommandTimer: () => {},
    buildEnemyActions: () => [],
    wait: () => Promise.resolve(),
    finishRoundBookkeeping: () => { ctx.__finished = true; },
  };
  ctx.window = {
    getPlayerFighters: () => [ally],
    resetAllAllyPoses: () => { throw new Error('pose boom'); },
    hideAllAllyModels: () => {},
  };
  vm.createContext(ctx);
  vm.runInContext(`${guardSrc}\n${extractFunction(battleUiSrc, 'resolveRound')}\n;globalThis.__resolve = resolveRound;`, ctx);
  await ctx.__resolve();
  check('失敗した行動の次の行動も実行される', secondRan === true);
  check('ラウンド終了処理まで進む', ctx.__finished === true);
  check('実行中フラグが戻る', ctx.window.isBattleResolving === false);

  /* ---- 3. 協力: イベント再生の例外で playing が残らない ---- */
  const playEvents = extractFunction(coopSrc, 'coopPlayEvents');
  check('協力のイベント再生は例外を握りつぶして次へ進む',
    /try\s*\{[^}]*await coopPlayEvent/.test(playEvents));

  console.log(`test_battle_turn_stuck_guard: ${passed} checks passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
