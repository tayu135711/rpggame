// test_audit_ah_online_transition_1225.js — リリース前チェック周AH(2026/12/25)
// 協力・部屋コード対戦・みんなと対戦の開始/切断/決着/再戦の状態遷移:
//  1. 協力の再戦開始で前戦の提出済み・コマンド・スタンプ・結果ターンが残っていた
//     (開始直後の情報バーが全員「選択済み」、ターン1スタンプの再利用)。
//  2. 結果画面からロビーへ戻ると全員分の準備OKを消していたため、先にロビーへ
//     戻って選び直した相手まで未準備に戻っていた。
//  3. 戦闘開始後に入室した人が協力情報バーの選択済み分母に入り、届かない
//     分母になっていた。ゲスト側はメンバー退出後も情報バーが古いままだった。
//  4. 決着後に届いたスタンプ・提出済み通知・設定・準備変更が結果画面の裏や
//     再戦ロビーを書き換えていた。開始・登録・対戦開始の二重押しも止める。
//  5. 部屋コード対戦を開き直すと接続中でも状態だけ初期化され詰まった。
//     決着後の遅延通知も受け付けない。背景えらびは決着後に開けない。
//  6. みんなと対戦が外から終わると編成差し替え・戦闘前HP/MPの控え・
//     制限時間タイマーが残っていた。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
// 魔法フォーク/速度式の非対称は判断待ちとして分け、ここでは変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const coop = read('js/coop-battle.ts');
const room = read('js/online-room.ts');
const hub = read('js/online-hub.ts');
const battleUi = read('js/battle-ui.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}
const slice = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

// ---- 1. 再戦開始で前戦の状態を持ち越さない(実関数) ----
{
  const session = {
    state: {
      fighters: [{ owner: 'm1', retired: true }, { owner: 'm2', retired: true }],
      retiredOwners: ['m1', 'm2'],
    },
    retiredOwners: new Set(['m1', 'm2']),
    battleFighters: null, bossEnemy: null, minionEnemies: [{}], displayState: null,
    playing: true, needsRoundStart: true, pendingTurnStart: {}, rewardsGranted: true,
    finishHandled: true, exiting: true,
    myCommands: { 0: { action: 'attack' } }, collectedCommands: { 1: { action: 'guard' } },
    submittedOwners: new Set(['m1', 'm2']), submittedOwnersAll: new Set(['m1', 'm2']),
    lastStamp: { stamp: '回復たのむ', turn: 1 }, lastResultTurn: 9,
    readyAfterFinish: new Set(['m2']),
  };
  const win = {};
  loadActualFunction('js/coop-battle.ts', 'coopEnterBattleScreen', {
    coopSession: session,
    coopEl: { hidden: false },
    window: win,
    document: { getElementById: () => null },
    coopBuildBattleFighter: (snap, i) => ({ ...snap, index: i }),
    coopNormalizeSnapshot: (snap) => ({ ...snap }),
    coopBuildBossEnemy: () => ({ isCoopBattle: true }),
    coopCloneState: (st) => JSON.parse(JSON.stringify(st)),
    coopShowBattleChrome: () => {},
    coopUpdateInfoBar: () => {},
  }).invoke();
  check('再戦開始で提出済み・コマンドが空になる',
    session.submittedOwners.size === 0 && session.submittedOwnersAll.size === 0
    && Object.keys(session.myCommands).length === 0
    && Object.keys(session.collectedCommands).length === 0);
  check('再戦開始でスタンプ・結果ターン・離脱控えが空になる',
    session.lastStamp === null && session.lastResultTurn === 0
    && session.retiredOwners.size === 0 && session.readyAfterFinish.size === 0
    && session.state.fighters.every((f) => f.retired === false));
  check('再戦開始で報酬・終了印が戻る',
    session.rewardsGranted === false && session.finishHandled === false
    && session.playing === false && win.coopBattleActive === true);
}

// ---- 2. 決着後の新しい準備OKはロビー復帰で消さない(実関数) ----
{
  const clear = loadActualFunction('js/coop-battle.ts', 'coopClearReadyForRematch', {}).invoke;
  const s = {
    myId: 'm1',
    readyFighters: { m1: [{ name: '自分' }], m2: [{ name: '先に準備' }], m3: [{ name: '前戦のまま' }] },
    readyAvailable: { m1: 4, m2: 3, m3: 2 },
    readyAfterFinish: new Set(['m2']),
  };
  clear(s);
  check('決着後に選び直した相手の準備OKは残る',
    Array.isArray(s.readyFighters.m2) && s.readyAvailable.m2 === 3);
  check('前戦のままの準備OKと自分の準備は消える',
    !s.readyFighters.m1 && !s.readyFighters.m3 && s.readyAfterFinish.size === 0);
  const relay = slice(coop, "case 'ready':", "case 'start':");
  check('決着後に届いた準備OKを控える',
    relay.includes('s.readyAfterFinish.add(from)'));
  check('決着再生中でも印付きの再戦準備を受け付ける',
    relay.includes('data.afterFinish === true'));
}

// ---- 3. 情報バーの分母は参加者だけ(実関数) ----
{
  const bar = { innerHTML: '', textContent: '', querySelector: () => null };
  const state = {
    turn: 1, bossKey: 'easy', shield: 0, shieldMax: 0, chargeTurns: -1, phase2: false,
    focusIdx: -1, minions: [], botOwners: [], botNames: {},
    fighters: [{ owner: 'm1', name: 'A', hp: 10 }, { owner: 'm2', name: 'B', hp: 10 }],
  };
  const session = {
    members: ['m1', 'm2', 'm3'], myId: 'm1',
    displayNames: { m1: '自分', m2: '相手', m3: '途中入室' },
    displayState: state, state, playing: false,
    submittedOwnersAll: new Set(['m1']),
  };
  loadActualFunction('js/coop-battle.ts', 'coopUpdateInfoBar', {
    document: { getElementById: () => bar },
    coopSession: session,
    coopBossDef: () => ({ gimmicks: [], element: 'fire' }),
    coopSafeWeakness: () => 'fire',
    COOP_ELEMENT_NAMES: { fire: '火' },
    escapeHtml: (t) => String(t),
    coopMemberStatusText: (owner) => (owner === 'm1' ? '選択済み' : '選択中……'),
  }).invoke();
  check('途中入室者は選択済み分母に入らない',
    bar.innerHTML.includes('選択済み 1/2人'), bar.innerHTML);
  check('途中入室者は情報バーに出ない', !bar.innerHTML.includes('途中入室'));
  const left = slice(coop, "if (msg.type === 'member_left')", "if (msg.type === 'relay')");
  check('ゲスト側もメンバー退出で情報バーを更新する',
    left.includes('s.submittedOwnersAll.delete(msg.member)')
    && left.includes('coopUpdateInfoBar();'));
}

// ---- 4. 決着後の残留通知を止める ----
{
  const bubble = { style: { display: 'none' }, className: '', innerHTML: '', setAttribute: () => {} };
  const show = loadActualFunction('js/coop-battle.ts', 'coopShowStamp', {
    document: { getElementById: () => bubble },
    coopSession: { started: true, aborted: false, state: { finished: true }, displayNames: {} },
    coopStampArt: () => ({ tone: 'plain' }),
    coopStampSvg: () => '',
    escapeHtml: (t) => String(t),
    window: { clearTimeout: () => {}, setTimeout: () => 1 },
    coopStampBubbleTimer: null, coopStampBubbleSeq: 0,
  }).invoke;
  show('m2', 'ありがとう');
  check('決着後のスタンプは結果画面に出ない', bubble.style.display === 'none');
  const settings = slice(coop, "case 'settings':", "case 'ready':");
  check('ホスト設定は従来どおり適用される(前提)', settings.includes('s.difficulty ='));
  const submitted = slice(coop, "case 'submitted':", "case 'turn_result':");
  check('決着後の提出済み通知を受け付けない',
    submitted.includes('if (!s.started || s.aborted || (s.state && s.state.finished)) return;')); // 周BJで未開始・切断後も追加
  const hostStart = slice(coop, 'function coopHostStartBattle', 'function coopHostBeginTurn');
  check('協力開始の二重押し・切断後開始を止める',
    hostStart.includes('if (!s || s.started || s.disconnected || s.aborted) return;'));
  const exit = slice(coop, 'function coopExitBattleScreen', '// ---- 部屋');
  check('協力画面を閉じたら制限時間タイマーを止める', exit.includes('clearInterval(s.timer)'));
  const abandon = slice(coop, 'function coopAbandonBattle', 'function coopGrantRewards');
  check('協力の片付けでpingとロビー選択も残さない',
    abandon.includes('coopStopPing(s)') && abandon.includes('coopResetLobbyGlobals()'));
  check('新しい部屋・1人挑戦の前に前のセッションを閉じる',
    (coop.match(/if \(coopSession\) coopClose\(\);/g) || []).length >= 2);
}

// ---- 5. 部屋コード対戦の開き直し・決着後通知 ----
{
  let helloSent = false;
  loadActualFunction('js/online-room.ts', 'pvpHandleMessage', {
    pvpFinished: true,
    pvpHelloSent: false,
    pvpSendHello: () => { helloSent = true; },
    pvpArmTimeout: () => {}, pvpAbort: () => {}, pvpFinish: () => {},
    pvpClearTimeout: () => {}, pvpSetStatus: () => {},
    pvpSocket: null, pvpBattleState: null, pvpLeftGraceTimer: null,
    window: { clearTimeout: () => {}, setTimeout: () => 1 },
  }).invoke('start');
  check('決着後に遅れて届いた開始通知を受け付けない', helloSent === false);
  const open = slice(room, 'function pvpOpen', 'function pvpWarmBackend');
  check('接続中に開き直しても対戦状態を初期化しない',
    open.includes('pvpSocket.readyState < WebSocket.CLOSING'));
  const finish = slice(room, 'function pvpFinish', 'function pvpAbort');
  check('決着後は背景えらびを開けない', finish.includes('pvpBgButton.disabled = true'));
  const reset = slice(room, 'function pvpReset', 'function pvpClearTimeout');
  check('初期化で背景えらびを戻す', reset.includes('pvpBgButton.disabled = false'));
}

// ---- 6. みんなと対戦の二重開始・外から終わった場合 ----
{
  const begin = slice(hub, 'function onlineBeginArenaBattle', '// 2026/12/17');
  check('みんなと対戦の二重開始を止める',
    begin.includes('if (onlineArenaMatchId === onlineArenaOpponent.matchId) return;'));
  check('登録の二重送信を止める', hub.includes('onlineArenaRegisterInFlight'));
  let restored = false;
  const ctx = {
    onlineArenaResultDecided: false,
    onlineArenaMatchId: 'match-1',
    onlineArenaOpponent: { matchId: 'match-1', members: [] },
    onlineArenaPreBattle: [{ fighter: {}, hp: 1, mp: 1 }],
    onlineArenaVsSummaryCache: { matchId: 'match-1' },
    window: { arenaBattleFighters: [{}] },
    onlineRestoreArenaPreBattle: () => { restored = true; },
  };
  const loaded = loadActualFunction('js/online-hub.ts', 'onlineArenaAbandonBattle', ctx);
  loaded.invoke();
  check('外から終わったら試合・相手・控えを片付ける',
    restored && loaded.context.onlineArenaMatchId === null
    && loaded.context.onlineArenaOpponent === null);
  const end = slice(battleUi, 'function endBattle', 'window.endBattle = endBattle');
  check('戦闘終了でアリーナ片付けと制限時間停止を通す',
    end.includes('onArenaBattleAbandoned') && end.includes('stopArenaCommandTimer()'));
  check('結果画面で終わった相手を残さない',
    hub.includes('onlineArenaOpponent = null;\nonlineArenaVsSummaryCache = null;'));
}

// ---- 判断待ちは変えない(前提確認) ----
check('相手登録編成の装備固有効果なし注記がある(前提)',
  hub.includes('相手の登録編成にそうびの固有効果は付きません（自分には付きます）'));
check('部屋コード対戦で魔法フォークは使わない(前提・判断待ち)',
  room.includes("'btn-magic-fork'"));
check('package.jsonのtestに登録', pkg.scripts.test.includes('test_audit_ah_online_transition_1225.js'));

console.log(`\n周AHオンライン遷移: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
