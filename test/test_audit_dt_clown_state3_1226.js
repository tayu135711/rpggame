/*
  周DT: ピエロ劇場・ダーツ・追跡・劇場戦闘の状態遷移 3巡目
  (セーブ置き換え境界 + 終了後復帰 + 戦闘待ちの割り込み)
  - 劇場の結果確定が戦闘中(協力マッチ成立等の割り込み)に重なったら、
    報酬・おにごっこ開始を戦闘中へ直接成立させず、戦闘後に回すか
  - おにごっこ開始の会話明けが戦闘中に重なったら、追跡を戦闘中へ
    開始せず、戦闘後に開始位置を取り直して始めるか
  - セーブ置き換えの畳みで、悪夢の幕・赤ビネット・劇場の声かけ確認が
    状態フラグの組み合わせによらず残らないか
  - 場面遷移の掃除(closeAllVisibleOverlays)で悪夢の幕が戦闘画面等へ
    残らないか(登場タイマー自体は従来どおり保留・再開する)
  - 割合40/30/22.5/7.5・時間上限45秒/75秒・強さ・報酬・セーブ形式は不変
  実行方法: node test/test_audit_dt_clown_state3_1226.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const maze = read('js/maze-generate.ts');
const modal = read('js/modal-manager.ts');
const save = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); }
}
function fnBody(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return '';
  let depth = 0; const brace = src.indexOf('{', start);
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  return src.slice(start);
}

console.log('\n[劇場の結果確定が戦闘中に重なった場合(実関数)]');
function finishCtx(opts = {}) {
  const applied = [];
  const timers = [];
  const elder = { completed: false, promptAnswered: false, mesh: { id: 'elder' } };
  const ctx = {
    window: { battleState: opts.battle ? { enemies: [] } : null, showToast() {} },
    clownTheaterState: { phase: 'result', elder, generation: 3, openedStoryFlags: null },
    mazeSceneGeneration: 3,
    clownAdventureReplaced: () => false,
    closeClownTheater() { ctx.clownTheaterState = null; },
    scheduleClownFieldTimer(kind, delayMs, fn) { timers.push({ kind, delayMs, fn }); },
    applyClownRouletteResult(e, result, sceneChanged) { applied.push({ result, sceneChanged }); },
    beginEnemyMeshFadeOut() {},
  };
  const loaded = loadActualFunction('js/maze-generate.ts', 'finishClownTheater', ctx);
  return { fn: loaded.invoke, ctx: loaded.context, elder, applied, timers };
}
{
  const c = finishCtx({ battle: true });
  c.fn('jackpot');
  check('戦闘中は報酬を直接成立させない', c.applied.length === 0,
    `applied=${JSON.stringify(c.applied)}`);
  const roulette = c.timers.find((t) => t.kind === 'roulette');
  check('結果は遅延処理(roulette)へ回し戦闘後に適用する', !!roulette);
  if (roulette) roulette.fn(false);
  check('遅延処理の発火で結果が1回だけ適用される',
    c.applied.length === 1 && c.applied[0].result === 'jackpot');
  check('劇場イベント自体は消費済みになる(再挑戦で回避できない)',
    c.elder.completed === true);
}
{
  const c = finishCtx({});
  c.fn('miss');
  check('戦闘中でなければ従来どおりその場で結果を適用する',
    c.applied.length === 1 && c.applied[0].result === 'miss'
    && !c.timers.some((t) => t.kind === 'roulette'));
}

console.log('\n[おにごっこ開始が戦闘中に重なった場合(実関数)]');
function spawnCtx(opts = {}) {
  const timers = [];
  const mesh = {
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    rotation: { y: 0 }, userData: {}, scale: { set() {} }, add() {},
  };
  const baseEnemy = { alive: true, isBoss: false, clownTag: false,
    type: { name: '土台', baseHp: 100, atk: 10, build: () => mesh } };
  const elder = { mesh: { position: { x: 10, z: 0 } } };
  const ctx = {
    window: {
      battleState: opts.battle ? { enemies: [] } : null,
      ENEMY_TYPES: [baseEnemy.type],
      buildPopcornClown: () => mesh,
      scene: { add() {} },
      showToast() {},
    },
    THREE: { Vector3: class { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } },
      Group: class {} },
    performance: { now: () => 1000 },
    player: { position: { x: 0, z: 0 } },
    enemies: [baseEnemy],
    currentMapMode: 'stage',
    currentStageNo: 5,
    currentMazeFloorIdx: 0,
    nightmareChaseActive: false,
    nightmareChaseEnemy: null,
    nightmareChaseElapsed: 0,
    clownTagKind: 'nightmare',
    clownTagTimeLimit: 75,
    clownTagStartFloorIdx: 0,
    clownTagStartStageNo: null,
    NIGHTMARE_CHASE_TIME_LIMIT: 75,
    CLOWN_TAG_TIME_LIMIT: 45,
    scheduleClownFieldTimer(kind, delayMs, fn) { timers.push({ kind, delayMs, fn }); },
    clownTagSpawnPosition: () => ({ x: 4, z: 0 }),
    buildEnemyAlertMarker: () => ({ visible: false, material: { color: { setHex() {} } } }),
    beginEnemySpawnRise() {},
    nightmareChaseSetVignette() {},
    rollDisplayLevelForStage: () => 10,
  };
  const loaded = loadActualFunction('js/maze-generate.ts', 'spawnClownTagChaser', ctx);
  return { fn: loaded.invoke, ctx: loaded.context, elder, timers, mesh };
}
{
  const c = spawnCtx({ battle: true });
  c.fn('miss', 4, 0, c.elder);
  check('戦闘中は追跡を開始しない(敵一覧・追跡フラグに触れない)',
    c.ctx.nightmareChaseActive === false && c.ctx.enemies.length === 1,
    `active=${c.ctx.nightmareChaseActive} enemies=${c.ctx.enemies.length}`);
  const enc = c.timers.find((t) => t.kind === 'encounter');
  check('開始は遅延処理(encounter)へ回す', !!enc);
  c.ctx.window.battleState = null;
  if (enc) enc.fn(false);
  check('戦闘後に追跡が始まる(種類・時間上限45秒は従来どおり)',
    c.ctx.nightmareChaseActive === true && c.ctx.enemies.length === 2
    && c.ctx.clownTagKind === 'miss' && c.ctx.clownTagTimeLimit === 45);
}
{
  const c = spawnCtx({});
  c.fn('nightmare', 4, 0, c.elder);
  check('戦闘中でなければ従来どおりその場で追跡が始まる(上限75秒)',
    c.ctx.nightmareChaseActive === true && c.ctx.clownTagTimeLimit === 75
    && c.timers.length === 0);
}

console.log('\n[セーブ置き換えの畳み: 幕・ビネット・声かけ確認(実関数)]');
{
  const removed = [];
  const vignetteCalls = [];
  const confirmClosed = [];
  const ctx = {
    window: {
      nightmareStagingActive: false, // 幕だけ開いた組み合わせでも残さない
      scene: { remove() {} },
      closeConfirmDialog(id) { confirmClosed.push(id); },
    },
    document: { getElementById: () => ({ classList: { remove(c) { removed.push(c); } } }) },
    clownTheaterState: null,
    clownFieldTimers: [{ kind: 'staging' }],
    nightmareChaseActive: false,
    nightmareChaseEnemy: null,
    nightmareChaseElapsed: 30,
    clownTagStartStageNo: 5,
    enemies: [],
    closeClownTheater() {},
    beginEnemyMeshFadeOut() {},
    disposeStageGeometry() {},
    nightmareChaseSetVignette(on) { vignetteCalls.push(on); },
  };
  const loaded = loadActualFunction('js/maze-generate.ts', 'resetClownTheaterForSaveRestore', ctx);
  loaded.invoke();
  check('悪夢の幕は登場フラグによらず閉じる', removed.includes('open'));
  check('赤ビネットは追跡中でなくても消す(亡霊追跡中は関数側で守る)',
    vignetteCalls.includes(false));
  check('劇場の声かけ確認は置き換え後の冒険へ残さない',
    confirmClosed.includes('clown-theater-confirm'),
    `closed=${JSON.stringify(confirmClosed)}`);
  check('追跡の経過・開始ステージも初期へ戻す',
    loaded.context.nightmareChaseElapsed === 0
    && loaded.context.clownTagStartStageNo === null);
  check('声かけ確認には専用idが付いている',
    maze.includes("id: 'clown-theater-confirm'"));
}

console.log('\n[場面遷移の掃除と共通入口]');
check('closeAllVisibleOverlays で悪夢の幕を閉じる(戦闘画面へ残さない)',
  fnBody(modal, 'closeAllVisibleOverlays').includes('nightmare-curtain'));
check('共通入口 resetTransientStateForSaveReplacement からピエロ畳みが呼ばれる',
  fnBody(save, 'resetTransientStateForSaveReplacement')
    .includes('resetClownTheaterForSaveRestore()'));

console.log('\n[数値・判定の不変]');
check('的の割合40/30/22.5/7.5は不変',
  maze.includes('span: 0.40') && maze.includes('span: 0.30')
  && maze.includes('span: 0.225') && maze.includes('span: 0.075'));
check('おにごっこ時間上限45秒/75秒は不変',
  maze.includes('const CLOWN_TAG_TIME_LIMIT = 45;')
  && maze.includes('const NIGHTMARE_CHASE_TIME_LIMIT = 75;'));
check('投げた後のキャンセル不可(周AX)は維持',
  fnBody(maze, 'finishClownTheater').includes("if (!result && state.phase !== 'aim') return;"));
check('package.jsonのtestに登録済み',
  pkg.scripts.test.includes('test_audit_dt_clown_state3_1226.js'));

console.log(`\n結果: PASS ${passed} / FAIL ${failed}`);
process.exit(failed ? 1 : 0);
