/*
  ステージ11「おにぎりの亡霊」振り出し戻り仕様 (2026/12/11 ユーザー決定) の回帰テスト
  - 捕まると戦闘にならず振り出しへ戻され、亡霊は消える
  - 振り出しで待っても再出現せず、離れると再出現する(初回だけ25秒の保険あり)
  - 戻されても宝箱・撃破などの進行とコインは巻き戻らない
  - ゲートまで逃げ切ると完了し、報酬500コインは初回のみ
  maze-stage11.ts の追跡セクションを実コードから取り出し、最小限のスタブで動かす。
  実行方法: node test/test_stage11_ghost_return.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const stage11 = fs.readFileSync(path.join(root, 'js/maze-stage11.ts'), 'utf8');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' :: ' + detail : ''}`); }
}

console.log('== ステージ11 亡霊の振り出し戻り ==');

// 追跡セクションを取り出す(STAGE11_CHASE_REWARD_COINS から stage11ChaseState まで)
const m = stage11.match(/const STAGE11_CHASE_REWARD_COINS[\s\S]*?window\.stage11ChaseState = \(\) => \(\{[\s\S]*?\}\);/);
check('追跡セクションが取り出せる', !!m);
if (!m) { console.log('1 failed'); process.exit(1); }
const chaseJs = transformSync('stage11-chase.ts', m[0]).code;

function makeMesh() {
  return {
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    scale: { set() {} },
    userData: {},
    add() {},
  };
}

function makeWorld() {
  const toasts = [];
  const vignetteEl = { style: {} };
  const enemyTypes = [];
  enemyTypes[69] = { name: 'くさりたまご', build: () => makeMesh() };
  const sandbox = {
    console,
    THREE: { Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } } },
    document: { getElementById: (id) => (id === 'chase-vignette' ? vignetteEl : null) },
    player: {
      position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
      rotation: { y: 0 },
    },
    fieldPartyModels: [makeMesh(), makeMesh()],
    enemies: [],
    storyFlags: {},
    currentStageNo: 11,
    currentMapMode: 'stage',
    dialogueOpen: false,
    battleState: null,
    bossGate: { x: 100, z: 100 },
    openedChestIds: new Set(),
    showToast: (text) => { toasts.push(String(text)); },
    saveGame: () => {},
    rollDisplayLevelForStage: () => 50,
    buildEnemyAlertMarker: () => ({ visible: false, material: { color: { setHex() {} } } }),
  };
  sandbox.window = sandbox;
  sandbox.ENEMY_TYPES = enemyTypes;
  sandbox.coins = 1000;
  sandbox.scene = { add() {}, remove() {} };
  vm.createContext(sandbox);
  // stage11EntranceX/Z はファイル冒頭の let。振り出し(0,0)として先に宣言する
  vm.runInContext('let stage11EntranceX = 0; let stage11EntranceZ = 0;\n' + chaseJs, sandbox);
  return { sandbox, toasts, vignetteEl };
}

// --- 本流: 出現 → 捕まる → 振り出し → 待っても出ない → 離れると再出現 → ゲートで完了
{
  const { sandbox, toasts, vignetteEl } = makeWorld();
  const state = () => sandbox.stage11ChaseState();

  sandbox.armStage11Chase();
  check('仕掛け: 未完了なら armed', state().armed === true && state().active === false);

  sandbox.updateStage11Chase(0.1);
  check('出現前: 振り出しでは出ない', state().active === false);

  sandbox.player.position.set(20, 0, 0);
  sandbox.updateStage11Chase(0.1);
  check('出現: 振り出しから離れると出る', state().active === true && state().enemyAlive === true);
  check('出現: 画面端の演出が出る', vignetteEl.style.display === 'block');
  check('出現: 警告表示が出る', toasts.some((t) => t.includes('亡霊が追ってくる')));
  const ghost = sandbox.enemies.find((e) => e && e.chaseEvent);
  check('出現: 亡霊に振り出し戻りの印がある', !!ghost && ghost.ghostReturnOnCatch === true);

  // 進行の目印(開けた宝箱・倒した敵)を用意してから捕まる
  sandbox.openedChestIds.add('stage11-test-chest');
  const slain = { alive: false, mesh: makeMesh(), chaseEvent: false };
  sandbox.enemies.push(slain);
  const coinsBefore = sandbox.coins;

  check('捕獲: 振り出し戻りの処理が配線されている', typeof sandbox.onStage11GhostCaught === 'function');
  if (typeof sandbox.onStage11GhostCaught === 'function') sandbox.onStage11GhostCaught();
  check('捕獲: 振り出しへ戻される', Math.hypot(sandbox.player.position.x, sandbox.player.position.z) < 0.01);
  // 2026/12/14 追随: 仲間は横並びで壁の内側(z=-1.1)に戻る(北壁の中・外に出ない)
  check('捕獲: 仲間も振り出しへ戻る', sandbox.fieldPartyModels.every((mm) => Math.abs(mm.position.x) <= 0.71 && Math.abs(mm.position.z + 1.1) < 0.01));
  check('捕獲: 亡霊が消える', state().active === false && state().enemyAlive === false && !sandbox.enemies.includes(ghost));
  // ループ30追随: ビネットは二値で消さず filter 遷移で薄れて消える
  check('捕獲: 演出が消える', vignetteEl.style.filter === 'opacity(0)');
  check('捕獲: 捕まったことが分かる表示', toasts.some((t) => t.includes('ふりだしに戻された')));
  check('捕獲: 完了扱いにならない', state().cleared === false && state().armed === true);
  check('進行: 宝箱の記録が巻き戻らない', sandbox.openedChestIds.has('stage11-test-chest'));
  check('進行: 倒した敵が復活しない', sandbox.enemies.includes(slain) && slain.alive === false);
  check('進行: コインが増減しない', sandbox.coins === coinsBefore);

  // 振り出しで30秒待っても再出現しない(時間保険は初回だけ)
  for (let i = 0; i < 30; i++) sandbox.updateStage11Chase(1);
  check('再出現: 振り出しで待っても出ない', state().active === false);

  sandbox.player.position.set(20, 0, 0);
  sandbox.updateStage11Chase(0.1);
  check('再出現: 離れると再び出る', state().active === true && state().enemyAlive === true);

  sandbox.player.position.set(100, 0, 100);
  sandbox.updateStage11Chase(0.1);
  check('完了: ゲート到達で完了する', state().cleared === true && state().active === false && state().armed === false);
  check('完了: 報酬500コイン(初回のみ)', sandbox.coins === coinsBefore + 500);
  check('完了: 亡霊が消える', !sandbox.enemies.some((e) => e && e.chaseEvent));

  sandbox.armStage11Chase();
  check('完了後: 再入場しても出ない', state().armed === false);
}

// --- 初回だけの時間保険: 離れなくても25秒で出る(従来どおり)
{
  const { sandbox } = makeWorld();
  sandbox.armStage11Chase();
  for (let i = 0; i < 24; i++) sandbox.updateStage11Chase(1);
  check('初回保険: 25秒未満では出ない', sandbox.stage11ChaseState().active === false);
  sandbox.updateStage11Chase(2);
  check('初回保険: 25秒で出る', sandbox.stage11ChaseState().active === true);
}

// --- 会話中・戦闘中は進まない(操作中の停止を維持)
{
  const { sandbox } = makeWorld();
  sandbox.armStage11Chase();
  sandbox.player.position.set(20, 0, 0);
  sandbox.dialogueOpen = true;
  sandbox.updateStage11Chase(0.1);
  check('停止: 会話中は出現しない', sandbox.stage11ChaseState().active === false);
  sandbox.dialogueOpen = false;
  sandbox.battleState = {};
  sandbox.updateStage11Chase(0.1);
  check('停止: 戦闘中は出現しない', sandbox.stage11ChaseState().active === false);
  sandbox.battleState = null;
  sandbox.updateStage11Chase(0.1);
  check('停止: 解けると出現する', sandbox.stage11ChaseState().active === true);
}

// --- ボスの間では灯り演出とタイマーを消す(2026/12/14 最終点検)
{
  const arena = stage11.slice(stage11.indexOf('function setupStage11BossArena'));
  check('ボスの間: スポットライトを消す', arena.includes("getElementById('stage11-vignette')") && arena.includes("bossVignetteEl.style.display = 'none'"));
  check('ボスの間: 残り時間バッジを消す', arena.includes("getElementById('stage11-timer-badge')") && arena.includes("bossTimerBadgeEl.style.display = 'none'"));
}

console.log(failed === 0 ? '全チェック合格' : `${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
