// test_audit_bj_online_end_1225.js — リリース前チェック周BJ(2026/12/25)
// 協力・部屋コード対戦・みんなと対戦の切断/再戦/終了後復帰:
//  1. 協力の決着・切断後もスタンプ欄が開いたまま残り、スタンプを送信できた。
//     非メンバーのスタンプも名前付きで表示されていた。
//  2. 決着後・切断後に遅れて届いた retire_notice / turn_start / submitted /
//     ready / settings が結果・切断画面の裏の表示や状態を書き換えていた
//     (retire_notice は勝利後にボス表示の再配置まで走り得た)。
//  3. 部屋コード対戦の決着後、味方対象選びの強調(pvp-targetable)が残り、
//     戦闘前の中断では背景パネルが閉じられなかった。
//  4. 部屋コード対戦の背景えらびに未解放ステージの名前が全部出て、
//     未解放ステージの背景も選べた(相手から届いた場合も名前が出た)。
//  5. 協力捕獲の実行ガードが全体判定(window.isCoopBattle)だけに頼り、
//     対象自身の isCoopBattle フラグを見ていなかった。
//  6. みんなと対戦で相手編成が空だと matchId が残り、戦うボタンが
//     押せないまま再挑戦もできなかった。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
// 魔法フォーク/速度式の非対称と協力大技 smash は判断待ちのため変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const coop = read('js/coop-battle.ts');
const room = read('js/online-room.ts');
const hub = read('js/online-hub.ts');
const commands = read('js/battle-commands.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}
const slice = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

// ---- 1. 協力スタンプ: 決着・切断後は閉じて送れない(実関数+配線) ----
{
  // スタンプ送信可否の実関数: 戦闘中だけ true
  const canSend = loadActualFunction('js/coop-battle.ts', 'coopCanSendStamp', {}).invoke;
  check('戦闘中はスタンプを送れる',
    canSend({ started: true, aborted: false, state: { finished: false } }) === true);
  check('決着後はスタンプを送れない',
    canSend({ started: true, aborted: false, state: { finished: true } }) === false);
  check('切断・ロビーではスタンプを送れない',
    canSend({ started: true, aborted: true, state: { finished: false } }) === false
    && canSend({ started: false, aborted: false, state: null }) === false
    && canSend(null) === false);
  const stampBtn = slice(coop, 'coopCanSendStamp(coopSession)) { coopCloseStampBar(); return; }', 'stampBar.append(btn);');
  check('スタンプボタンは送信可否を通る', stampBtn.includes('coopCanSendStamp(coopSession)'));
  const finish = slice(coop, 'function coopFinishBattle()', 'function coopClearReadyForRematch');
  check('協力決着でスタンプ欄を閉じる', finish.includes('coopCloseStampBar();'));
  const disconnect = slice(coop, 'function coopHandleDisconnect', 'function coopShowBattleDisconnectPanel');
  check('協力切断でスタンプ欄を閉じる', disconnect.includes('coopCloseStampBar();'));
  const hide = slice(coop, 'function coopHideBattleChrome()', 'function coopMemberStatusText');
  check('戦闘画面を閉じたらスタンプ欄も閉じる', hide.includes('coopCloseStampBar();'));
  const show = slice(coop, 'function coopShowStamp', 'const coopBossImageCache');
  check('非メンバーのスタンプは表示しない',
    show.includes('coopSession.members.includes(from)'));
}

// ---- 2. 遅延通知が決着・切断後の画面を書き換えない ----
{
  const relay = slice(coop, 'function coopOnRelay', 'function coopHostStartBattle');
  const retireNotice = slice(relay, "case 'retire_notice':", "case 'stamp':");
  check('決着後の retire_notice は無視する',
    retireNotice.includes('if (s.aborted || s.state.finished) return;'));
  check('非メンバーの retire_notice は無視する',
    retireNotice.includes('!s.members.includes(owner)'));
  const turnStart = slice(relay, "case 'turn_start':", "case 'commands':");
  check('切断後の turn_start は無視する', turnStart.includes('s.aborted'));
  const submitted = slice(relay, "case 'submitted':", "case 'turn_result':");
  check('未開始・切断後の submitted は無視する',
    submitted.includes('!s.started') && submitted.includes('s.aborted'));
  const ready = slice(relay, "case 'ready':", "case 'start':");
  check('切断後の ready は無視する', ready.includes('s.aborted'));
  const settings = slice(relay, "case 'settings':", "case 'ready':");
  check('切断後の settings は無視する', settings.includes('s.aborted'));
  const commandsCase = slice(relay, "case 'commands':", "case 'submitted':");
  check('切断後の commands は解決しない', commandsCase.includes('s.aborted'));
  // 再戦開始で切断控えを持ち越さない(開始ガードと二重)
  const enter = slice(coop, 'function coopEnterBattleScreen()', 'function coopExitBattleScreen()');
  check('再戦開始で切断控えを空にする',
    enter.includes('s.disconnected = false;') && enter.includes('s.aborted = false;'));
}

// ---- 3. 部屋コード対戦の決着後復帰 ----
{
  const finish = slice(room, 'function pvpFinish(', 'function pvpAbort');
  check('対戦決着で味方対象選びを解く', finish.includes('pvpAllyTargetPick = null;'));
  check('戦闘前の中断でも背景パネルを閉じる',
    finish.indexOf('if (pvpBgPanel) pvpBgPanel.hidden = true;')
      < finish.indexOf('if (pvpBattleState) {'));
  const cards = slice(room, 'function pvpRenderAllyCards()', 'function pvpRenderEnemyRow()');
  check('ロック中は味方カードを対象強調しない',
    cards.includes('pvpAllyTargetPick && !pvpIsLocked()'));
}

// ---- 4. 背景えらびは解放済みステージだけ(実関数) ----
{
  const stages = [
    { no: 1, name: 'ケーキのしま', unlocked: true },
    { no: 5, name: '海の精霊の修行の場', unlocked: true },
    { no: 17, name: '最終決戦の間', unlocked: false },
  ];
  const list = loadActualFunction('js/online-room.ts', 'pvpBackgroundStages', {
    STAGES: stages,
  }).invoke();
  check('背景リストは解放済みだけ',
    list.length === 2 && list.every((s) => s.no !== 17)
    && list[0].name === 'ケーキのしま');
  const receive = slice(room, 'function pvpReceiveBackground', 'function pvpHpClass');
  check('未解放背景の受信は名前を出さず無視する(解放済みリストで引く)',
    receive.includes('pvpBackgroundStages().find'));
}

// ---- 5. 協力捕獲ガードは対象フラグでも塞ぐ ----
{
  const capture = slice(commands, 'async function executeCapture', 'if (captureBlocked) {');
  check('捕獲ガードに対象の isCoopBattle がある',
    capture.includes('!!(e as any).isCoopBattle'));
  check('全体判定の捕獲ガードも従来どおりある',
    capture.includes('window.isCoopBattle()'));
}

// ---- 6. みんなと対戦: 空編成で matchId を残さない ----
{
  const begin = slice(hub, 'function onlineBeginArenaBattle()', 'const ONLINE_ARENA_RESULT_PENDING_KEY');
  check('空編成では matchId を戻して再挑戦できる',
    begin.includes("if (!arenaParty.length) { onlineArenaMatchId = null;"));
  check('二重押しガードは従来どおり',
    begin.includes('if (onlineArenaMatchId === onlineArenaOpponent.matchId) return;'));
}

// ---- 回帰: 判断待ちは変えていない ----
{
  check('協力大技 smash は従来どおり(判断待ち)',
    coop.includes("motion: 'smash'"));
  check('package.json に周BJテストが登録されている',
    pkg.scripts.test.includes('test_audit_bj_online_end_1225.js'));
}

console.log(`\n周BJ: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
