// test_audit_df_online_restore_1226.js — リリース前チェック周DF(2026/12/26)
// 協力・部屋コード対戦・みんなと対戦の状態遷移 3巡目+セーブ置き換え境界:
//  1. 協力ロビー(部屋作成・入室・準備OK済み・結果画面)・部屋コード対戦の
//     待機/結果・みんなと対戦の相手発見/VS画面の状態が、セーブ置き換え
//     (競合控え復元・ファイル読み込み・はじめから・つづきから)の共通入口
//     resetTransientStateForSaveReplacement に含まれていなかった。
//     戦闘中は周CXの resetBattleStateForSaveRestore が畳むが、戦闘前/結果
//     待ちは battleState が無く素通りするため、置き換え前の準備スナップ
//     ショット・相手編成・部屋接続が残り、置き換え後の冒険で戦闘開始・
//     協力報酬(コイン/星5/家具/限定キャラ/初回クリア記録)・結果表示が
//     成立し得た(周CP〜DC同系統)。
//  2. 部屋コード対戦の close ハンドラは同一性チェック前に ping 停止と
//     タイムアウト消去を行っていたため、部屋を閉じてすぐ別の部屋へ入ると
//     古い接続の close が新しい部屋の ping/タイムアウトを止め得た
//     (周CDの横展開漏れ)。協力側も古い接続の close 理由トーストが
//     新しい部屋へ出得た。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。結果控え/節目控えの
// 救済付与(アカウント側の記録)は従来どおり残す。
// 魔法フォーク/速度式の非対称・協力大技 smash・ボット二重回転の疑い・
// 協力未解放「最強」の名前/姿/報酬表示は判断待ちのため変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const coop = read('js/coop-battle.ts');
const room = read('js/online-room.ts');
const hub = read('js/online-hub.ts');
const save = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}
const slice = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

// ---- 1. 協力: 置き換えでセッションを畳み報酬を封じる(実関数) ----
{
  const calls = [];
  const session = { rewardsGranted: false, started: false, state: null };
  const loaded = loadActualFunction('js/coop-battle.ts', 'resetCoopStateForSaveRestore', {
    coopSession: session,
    coopLobbyEntryBoss: 'strongest',
    coopClose: () => { calls.push('close'); },
    coopHideBattleChrome: () => { calls.push('hideChrome'); },
    window: {},
  });
  loaded.invoke();
  check('協力: 置き換え前の勝利報酬を封じる', session.rewardsGranted === true);
  check('協力: セッション/接続を閉じる(coopClose)', calls.includes('close'), calls.join(','));
  check('協力: 結果/切断パネル含む戦闘クロームを隠す', calls.includes('hideChrome'), calls.join(','));
  check('協力: 入口のボス選択を初期へ戻す(未解放最強の選択残留防止)',
    loaded.context.coopLobbyEntryBoss === 'easy', loaded.context.coopLobbyEntryBoss);
  check('協力: 畳み入口を window へ公開する',
    coop.includes('(window as any).resetCoopStateForSaveRestore = resetCoopStateForSaveRestore;'));
}

// ---- 2. 部屋コード対戦: 置き換えで部屋を閉じる(実関数) ----
{
  const calls = [];
  const loaded = loadActualFunction('js/online-room.ts', 'resetPvpRoomStateForSaveRestore', {
    pvpClose: () => { calls.push('close'); },
    window: {},
  });
  loaded.invoke();
  check('部屋対戦: 置き換えで接続・画面・状態を閉じる(pvpClose)',
    calls.join(',') === 'close', calls.join(','));
  check('部屋対戦: 畳み入口を window へ公開する',
    room.includes('(window as any).resetPvpRoomStateForSaveRestore = resetPvpRoomStateForSaveRestore;'));
}

// ---- 3. みんなと対戦: 置き換えで相手/試合/結果待ちを畳む(実関数) ----
{
  const calls = [];
  const loaded = loadActualFunction('js/online-hub.ts', 'resetOnlineArenaStateForSaveRestore', {
    onlineArenaSaveEpoch: 3,
    onlineArenaMatchId: 'match-1',
    onlineArenaResultDecided: true,
    onlineArenaOpponent: { matchId: 'match-1', opponentName: '相手', members: [{}] },
    onlineArenaOpponentName: '相手',
    onlineArenaPreBattle: [{ fighter: {}, hp: 10, mp: 5 }],
    onlineArenaVsSummaryCache: { matchId: 'match-1' },
    onlineArenaMeCache: { wins: 9, losses: 1 },
    onlineArenaMyRankCache: 4,
    onlineArenaRankBeforeBattle: 5,
    onlineArenaFirstMoveText: 'すばやさ有利：あなた',
    onlineArenaTab: 'rewards',
    onlineCloseArena: () => { calls.push('close'); },
    window: { arenaBattleFighters: [{}] },
  });
  loaded.invoke();
  const ctx = loaded.context;
  check('みんな: 世代を進めて結果表示の遅延成立を止める', ctx.onlineArenaSaveEpoch === 4,
    `epoch=${ctx.onlineArenaSaveEpoch}`);
  check('みんな: 画面を閉じる(非同期描画の世代も進む)', calls.includes('close'), calls.join(','));
  check('みんな: 試合/相手/決着印を消す',
    ctx.onlineArenaMatchId === null && ctx.onlineArenaOpponent === null
    && ctx.onlineArenaResultDecided === false && ctx.onlineArenaOpponentName === '');
  check('みんな: 戦闘前控えと編成差し替えを外す',
    ctx.onlineArenaPreBattle === null && ctx.window.arenaBattleFighters === null);
  check('みんな: VS集計/戦績/順位の控えを消す',
    ctx.onlineArenaVsSummaryCache === null && ctx.onlineArenaMeCache === null
    && ctx.onlineArenaMyRankCache === null && ctx.onlineArenaRankBeforeBattle === null
    && ctx.onlineArenaFirstMoveText === '');
  check('みんな: タブを対戦へ戻す', ctx.onlineArenaTab === 'battle', ctx.onlineArenaTab);
  check('みんな: 畳み入口を window へ公開する',
    hub.includes('(window as any).resetOnlineArenaStateForSaveRestore = resetOnlineArenaStateForSaveRestore;'));
  // 決着後の結果表示(遅延タイマー)は世代が変わったら開かない
  const victory = slice(hub, '(window as any).onArenaBattleVictory', '(window as any).onArenaBattleDefeat');
  const defeat = slice(hub, '(window as any).onArenaBattleDefeat', '/** バッジ');
  check('みんな: 勝利結果表示は置き換え世代を見て止まる',
    victory.includes('onlineArenaSaveEpoch'));
  check('みんな: 敗北結果表示は置き換え世代を見て止まる',
    defeat.includes('onlineArenaSaveEpoch'));
}

// ---- 4. 共通入口への配線(戦闘の畳みの後) ----
{
  const helper = slice(save, 'function resetTransientStateForSaveReplacement',
    '(window as any).resetTransientStateForSaveReplacement');
  for (const name of ['resetCoopStateForSaveRestore', 'resetPvpRoomStateForSaveRestore',
    'resetOnlineArenaStateForSaveRestore']) {
    const calls = helper.split(name + '()').length - 1;
    check(`共通入口が ${name} をちょうど1回呼ぶ`, calls === 1, `calls=${calls}`);
  }
  check('オンラインの畳みは戦闘の畳み(周CX)の後に行う',
    helper.indexOf('resetBattleStateForSaveRestore()') >= 0
    && helper.indexOf('resetBattleStateForSaveRestore()')
      < helper.indexOf('resetCoopStateForSaveRestore()'));
}

// ---- 5. 古い接続の close が新しい部屋を止めない ----
{
  const connect = slice(room, 'function pvpConnect', 'function pvpSyncCopyButton');
  const closeHandler = slice(connect, "socket.addEventListener('close'", 'function pvpSyncCopyButton');
  check('部屋対戦: close は同一性チェックを先に行う(ping/タイムアウトを止める前)',
    closeHandler.indexOf('if (pvpSocket !== socket) return;') >= 0
    && closeHandler.indexOf('if (pvpSocket !== socket) return;')
      < closeHandler.indexOf('pvpStopPing()'));
  const join = slice(coop, 'function coopJoinRoom', 'function coopHandleDisconnect');
  const coopCloseHandler = slice(join, "ws.addEventListener('close'", 'function coopHandleDisconnect');
  check('協力: 古い接続の close 理由トーストを新しい部屋へ出さない',
    coopCloseHandler.includes('if (coopSession !== session) return;')
    && coopCloseHandler.indexOf('if (coopSession !== session) return;')
      < coopCloseHandler.indexOf('showToast'));
}

// ---- 回帰: 判断待ち・現状確認は変えていない ----
{
  check('協力大技 smash は従来どおり(判断待ち)', coop.includes("motion: 'smash'"));
  check('部屋コード対戦で魔法フォークは使わない(前提・判断待ち)',
    room.includes("'btn-magic-fork'"));
  check('協力未解放「最強」はロック判定のまま(表示は意図的・判断済み)',
    coop.includes("def.key === 'strongest' && !coopHardCleared()"));
  check('部屋対戦の背景は解放済みステージだけ(未解放名を漏らさない)',
    room.includes('STAGES.filter((stage) => stage.unlocked)'));
  check('結果控えの救済付与は残す(アカウント側の記録)',
    hub.includes('onlineProcessArenaResultPending')
    && hub.includes('ONLINE_ARENA_RESULT_PENDING_KEY'));
  check('package.json に周DFテストが登録されている',
    pkg.scripts.test.includes('test_audit_df_online_restore_1226.js'));
}

console.log(`\n周DF: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
