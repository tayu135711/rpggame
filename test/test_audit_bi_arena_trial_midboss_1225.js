// test_audit_bi_arena_trial_midboss_1225.js — リリース前チェック周BI(2026/12/25)
// アリーナ・試練EX・中ボス再戦の状態遷移と終了後復帰:
//  1. 前戦のアリーナ結果控えを送信中に次戦が終わると、次戦の結果が
//     控えを上書きしたうえで送信されず、報酬・戦績が消えていた。
//  2. 「対戦相手を探す」の二重押しで相手取得を二重に発行していた。
//  3. 試練EXは入場後も入場処理を受け付け、隠れた「いどむ」ボタンへの
//     Enter連打でアリーナを作り直せた。
//  4. 節目報酬は受け取り応答が失われると、サーバー側だけ受け取り済みに
//     なり、報酬を受け取るボタンも出なくなっていた。
// 数値・判定の強さ・報酬量・解放条件・セーブ形式は変えない
// (控えは1件のとき従来形式のまま、複数件のときだけ配列にする)。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const hub = read('js/online-hub.ts');
const islandStage = read('js/island-stage.ts');
const stage10 = read('js/maze-stage10.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const story = read('js/story.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}
const slice = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

async function main() {
  // ---- 1. 結果控えの送信中に次戦が終わっても両方記録・付与される(実コード) ----
  {
    const code = slice(hub,
      "const ONLINE_ARENA_RESULT_PENDING_KEY",
      "function onlineShowArenaResult");
    const store = new Map();
    store.set('kuutabi_arena_result_pending_v1',
      JSON.stringify({ matchId: 'match-a', result: 'win', rewardCoins: null }));
    const apiCalls = [];
    const sandbox = {
      console,
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      },
      window: { coins: 1000, saveGame: () => true, updateCurrencyUI: () => {} },
      onlineArenaMatchId: 'match-b',
      onlineArenaMeCache: null,
      showToast: () => {},
      onlineApi: async (method, url, body) => {
        apiCalls.push(body.matchId);
        // 前戦の送信だけ遅らせ、次戦の決着を割り込ませる
        if (body.matchId === 'match-a') await new Promise((r) => setTimeout(r, 30));
        return {
          status: 200,
          body: body.matchId === 'match-a'
            ? { rewardCoins: 100, wins: 1, losses: 0 }
            : { rewardCoins: 50, wins: 2, losses: 0 },
        };
      },
    };
    vm.createContext(sandbox);
    vm.runInContext(transformSync('extract.ts', code).code, sandbox);
    const processing = sandbox.onlineProcessArenaResultPending();
    const report = await sandbox.onlineReportArenaResult('win');
    await processing;
    check('控え送信中の次戦結果もサーバーへ送られる',
      JSON.stringify(apiCalls) === JSON.stringify(['match-a', 'match-b']),
      JSON.stringify(apiCalls));
    check('前戦と次戦の報酬コインが両方付与される',
      sandbox.window.coins === 1150, String(sandbox.window.coins));
    check('次戦の結果表示には次戦の報酬と戦績が出る',
      report.rewardCoins === 50 && report.wins === 2, JSON.stringify(report));
    check('両方終わったら控えが空になる',
      !store.has('kuutabi_arena_result_pending_v1'),
      store.get('kuutabi_arena_result_pending_v1'));
  }

  // ---- 1b. 控えが1件のときは従来形式(単体)で保存する ----
  {
    const code = slice(hub,
      "const ONLINE_ARENA_RESULT_PENDING_KEY",
      "function onlineShowArenaResult");
    const store = new Map();
    const sandbox = {
      console,
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      },
      window: { coins: 0, saveGame: () => true, updateCurrencyUI: () => {} },
      onlineArenaMatchId: 'match-x',
      onlineArenaMeCache: null,
      showToast: () => {},
      onlineApi: async () => ({ status: 0, body: null }),
    };
    vm.createContext(sandbox);
    vm.runInContext(transformSync('extract.ts', code).code, sandbox);
    await sandbox.onlineReportArenaResult('lose');
    const saved = JSON.parse(store.get('kuutabi_arena_result_pending_v1') || 'null');
    check('通信失敗時の控えは従来どおり単体形式で残る',
      saved && !Array.isArray(saved) && saved.matchId === 'match-x' && saved.result === 'lose',
      JSON.stringify(saved));
  }

  // ---- 2. 相手検索の二重押し ----
  {
    const find = slice(hub, 'async function onlineFindArenaOpponent',
      'let onlineArenaMyRankCache');
    check('相手検索は実行中の二重押しを受け付けない',
      find.includes('onlineArenaFindSeq') && find.includes('onlineArenaViewSeq'));
    check('キャンセル後は検索し直せる(世代で判定)',
      find.includes('onlineArenaFindSeq === onlineArenaViewSeq'));
  }

  // ---- 3. 試練EXの二重入場 ----
  {
    const enter = slice(stage10, 'function enterExArena', '/** ステージ1〜9のボスと同じ土台');
    check('EXアリーナ入場中・戦闘中の再入場を受け付けない',
      enter.includes("currentMapMode === 'bossArena'") && enter.includes('battleState'));
    const action = slice(islandStage, 'if (btnExStageAction) {',
      'function updateExStageSelectProofUI');
    check('島のEX選択が閉じた後の「いどむ」再発火を受け付けない',
      action.includes('if (!exStageSelectOpen) return;'));
  }

  // ---- 4. 節目報酬の応答喪失救済(実コード) ----
  {
    const code = slice(hub, 'const onlineArenaClaiming',
      'async function onlineRenderArenaRewards');
    const applied = [];
    const pendings = [];
    const sandbox = {
      console,
      window: { saveGame: () => true, showToast: () => {} },
      claimedArenaRewardMilestones: new Set(),
      onlineApi: async () => ({
        status: 200,
        body: { alreadyClaimed: true, milestoneWins: 3, type: 'coins', coins: 300 },
      }),
      onlineArenaRewardSetPending: (v) => pendings.push(v),
      onlineApplyArenaReward: (claim) => { applied.push(claim); return 'コイン 300'; },
      onlineArenaRewardPendingResolved: (pending, granted) => !!granted,
      onlineRenderArenaHome: () => {},
    };
    vm.createContext(sandbox);
    vm.runInContext(transformSync('extract.ts', code).code, sandbox);
    await sandbox.onlineClaimArenaReward(3);
    check('受け取り済み応答でも未付与なら報酬を付与する',
      applied.length === 1 && applied[0].coins === 300, JSON.stringify(applied));
    check('救済付与も控えを経由する(保存失敗で消えない)',
      pendings.length >= 1 && pendings[0] && pendings[0].milestoneWins === 3,
      JSON.stringify(pendings));
    const rewards = slice(hub, 'async function onlineRenderArenaRewards',
      'async function onlineRenderArenaHistory');
    check('サーバー受け取り済み・未付与の節目にも受け取るボタンを出す',
      rewards.includes('needsRescue') || rewards.includes('claimedArenaRewardMilestones.has'));
    const home = slice(hub, 'async function onlineRenderArenaHome',
      'function onlineArenaHistoryDateText');
    check('アリーナを開いた時点で節目報酬の控えも処理する',
      home.includes('onlineProcessArenaRewardPending()'));
  }

  // ---- 5. 回帰: 未解放の名前・姿を漏らさない ----
  check('未解放の試練タイルは名前を伏せる',
    islandStage.includes("st.unlocked ? ex.name : '？？？'"));
  check('未解放の試練の鳥居は？？？とシルエット',
    stage10.includes("{ text: '？？？'") && stage10.includes('buildAltarGateBoss(exIdx, unlocked)'));
  check('アリーナ未解放画面は相手情報を出さない',
    slice(hub, 'function onlineRenderArenaLocked', 'function onlineOpenArena')
      .includes('onlineVersusLockedText()'));

  // ---- 6. 回帰: 中ボス再戦・捕獲表示と実判定・決着後復帰 ----
  check('ボス再戦セリフは短い2行',
    story.includes('function getBossRematchLines')
    && story.includes('function getExBossRematchLines'));
  check('捕獲可否の表示と実行が同じ判定を使う',
    battleUi.includes('isBossCaptureLocked(capTargetForText)')
    && battleCommands.includes('isBossCaptureLocked(e)'));
  check('アリーナ敗北・リタイアで決着姿勢へ戻す',
    (battleUi.match(/settleBattleEndPoses\(\)/g) || []).length >= 2);
  check('アリーナ勝利・捕獲勝利で常駐表示を消す',
    battleCommands.includes('settleBattleEndPoses(true)'));
  check('EX勝利の二重呼び出しで宝箱・帰還を二重に作らない',
    stage10.includes('exBossReturnPending === true) return;'));
  check('package.json に周BIテストが登録されている',
    pkg.scripts['test:audit-bi'] === 'node test/test_audit_bi_arena_trial_midboss_1225.js'
    && pkg.scripts.test.includes('test_audit_bi_arena_trial_midboss_1225.js'));

  console.log(`\n周BI: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => { console.error(err); process.exit(1); });
