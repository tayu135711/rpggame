// test_audit_cd_online_transition2_1226.js — リリース前チェック周CD(2026/12/26)
// 協力・部屋コード対戦・みんなと対戦の状態遷移 2巡目:
//  1. 協力・対戦とも切断(close)側は接続の同一性を見ていたが、
//     message/open/error 側は見ていなかった。部屋を閉じてすぐ別の部屋へ
//     入ると、古い接続に遅れて届いた通知(joined/member_left/left/cmd等)が
//     新しい部屋の状態・画面を書き換え、古い open が新しい部屋の
//     タイムアウト・pingを上書きし得た。
//  2. 協力の切断後に遅れて届いたサーバー通知(member_joined等)が
//     切断パネルをロビー表示で上書きし得た。
//  3. 協力リタイア直後(接続を閉じるまでの間)に届いたスタンプが
//     吹き出しを表示状態のまま残し、次の協力戦闘の開始直後に出得た。
//  4. みんなと対戦で相手編成の構築が例外になると matchId が残り、
//     「戦う」が押せないまま再挑戦もできなかった(周BJの空編成と同系統)。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
// 魔法フォーク/速度式の非対称・協力大技 smash・ボット二重回転の疑いは
// 判断待ちのため変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const coop = read('js/coop-battle.ts');
const room = read('js/online-room.ts');
const hub = read('js/online-hub.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}
const slice = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

// ---- 1. 古い接続の遅延通知を新しい部屋へ効かせない ----
{
  const join = slice(coop, 'function coopJoinRoom', 'function coopHandleDisconnect');
  check('協力: 古い接続のmessageは新しいセッションへ渡さない',
    join.includes("ws.addEventListener('message', (event) => { if (coopSession === session) coopOnMessage(event.data); });"));
  check('協力: 古い接続のopenでpingを始めない',
    join.includes("ws.addEventListener('open', () => { if (coopSession === session) coopStartPing(session); });"));
  const connect = slice(room, 'function pvpConnect', 'function pvpSyncCopyButton');
  check('対戦: 古い接続のmessageは新しい部屋へ渡さない',
    connect.includes('if (pvpSocket !== socket) return;'));
  check('対戦: 古い接続のopenでタイムアウト・pingを上書きしない',
    slice(connect, "socket.addEventListener('open'", "socket.addEventListener('message'")
      .includes('if (pvpSocket !== socket) return;'));
  check('対戦: 古い接続のerrorで状態表示を上書きしない',
    slice(connect, "socket.addEventListener('error'", "socket.addEventListener('close'")
      .includes('if (pvpSocket !== socket) return;'));
}

// ---- 2. 切断後のサーバー通知で切断パネルを上書きしない(実関数) ----
{
  let rendered = 0;
  const session = {
    disconnected: true, started: false, members: ['m1'], myId: 'm1', hostId: 'm1',
    displayNames: {}, readyFighters: {}, readyAvailable: {},
  };
  loadActualFunction('js/coop-battle.ts', 'coopOnMessage', {
    coopSession: session,
    coopRenderLobby: () => { rendered++; },
    coopUpdateInfoBar: () => { rendered++; },
    coopBroadcastSettings: () => {},
    coopTrimBotsToSlots: () => {},
    coopIsHost: () => true,
    coopMyDisplayName: () => '自分',
    coopSend: () => {},
    coopClose: () => {},
    coopRenderDisconnected: () => { rendered++; },
    showToast: () => {},
  }).invoke(JSON.stringify({ type: 'member_joined', members: ['m1', 'm2'] }));
  check('切断後のmember_joinedでロビーを描き直さない', rendered === 0, `rendered=${rendered}`);
  check('切断後の通知はメンバー一覧も書き換えない',
    session.members.length === 1 && session.members[0] === 'm1');
}

// ---- 3. リタイア直後のスタンプを次の戦闘へ残さない(実関数+配線) ----
{
  const bubble = { style: { display: 'none' }, className: '', innerHTML: '', setAttribute: () => {} };
  const show = loadActualFunction('js/coop-battle.ts', 'coopShowStamp', {
    document: { getElementById: () => bubble },
    coopSession: {
      started: true, aborted: false, exiting: true,
      state: { finished: false }, members: ['m1', 'm2'], displayNames: {},
    },
    coopStampArt: () => ({ tone: 'plain' }),
    coopStampSvg: () => '',
    escapeHtml: (t) => String(t),
    window: { clearTimeout: () => {}, setTimeout: () => 1 },
    coopStampBubbleTimer: null, coopStampBubbleSeq: 0,
  }).invoke;
  show('m2', 'ありがとう');
  check('リタイア直後(画面終了中)のスタンプは表示しない', bubble.style.display === 'none');
  const chrome = slice(coop, 'function coopShowBattleChrome()', 'function coopHideBattleChrome()');
  check('戦闘開始で前回のスタンプ吹き出しを必ず消す',
    chrome.includes("document.getElementById('coop-stamp-bubble')")
    && chrome.includes("stampBubble.style.display = 'none'"));
}

// ---- 4. みんなと対戦: 編成構築の例外でmatchIdを残さない(実関数) ----
{
  let toast = '';
  const loaded = loadActualFunction('js/online-hub.ts', 'onlineBeginArenaBattle', {
    onlineVersusUnlocked: () => true,
    onlineVersusLockedText: () => '',
    onlineRenderArenaLocked: () => {},
    onlineArenaOpponent: { matchId: 'match-1', opponentName: '相手', members: null },
    onlineArenaMatchId: null,
    onlineArenaVsSummaryCache: { matchId: 'match-1' },
    onlineArenaResultDecided: true,
    onlineArenaOpponentName: '',
    onlineBuildArenaEnemy: () => ({}),
    onlineArenaOpponentHasTrainer: () => false,
    onlineArenaMyFighters: () => [],
    onlineCaptureArenaPreBattle: () => {},
    onlineCloseArena: () => {},
    onlineArenaOpponentPartyLabel: () => '相手の編成',
    showToast: (t) => { toast = t; },
    document: { getElementById: () => null },
    window: { startBattle: () => {} },
  });
  let threw = false;
  try { loaded.invoke(); } catch (err) { threw = true; }
  check('編成が壊れていても例外で止まらない', !threw);
  check('編成構築の失敗ではmatchIdを戻して再挑戦できる',
    loaded.context.onlineArenaMatchId === null, `matchId=${loaded.context.onlineArenaMatchId}`);
  check('編成構築の失敗を伝える', toast.includes('編成'), toast);
}

// ---- 回帰: 判断待ちは変えていない ----
{
  check('協力大技 smash は従来どおり(判断待ち)', coop.includes("motion: 'smash'"));
  check('部屋コード対戦で魔法フォークは使わない(前提・判断待ち)',
    room.includes("'btn-magic-fork'"));
  check('package.json に周CDテストが登録されている',
    pkg.scripts.test.includes('test_audit_cd_online_transition2_1226.js'));
}

console.log(`\n周CD: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
