// ロックチョコゴーレム Run / おこげ龍 Idle_loop 配線の回帰テスト
// (2026/12/16 ユーザー決定)
// - ゴーレム: 味方追従で主人公の通常速度では Walk、ダッシュ・追いつき
//   (実速度が通常速度を超える)では Run。移動速度そのものは不変。
//   しきい値付近でちらつかないようヒステリシス+平滑化した実速度で判定。
// - 龍: 図鑑・島・会話・冷蔵庫など地上で止まる場面は Idle_loop 全編。
//   戦闘中の着地余韻(Idle_loop短時間→Flying_loop)と飛行待機は不変。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' :: ' + detail : '')); }
}
function extractFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) return null;
  let j = src.indexOf('{\n', i), d = 0, k = j;
  for (; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (!d) break; }
  }
  return src.slice(i, k + 1);
}
function extractConstObject(src, name) {
  const i = src.indexOf('const ' + name);
  if (i < 0) return null;
  const j = src.indexOf('};', i);
  return j < 0 ? null : src.slice(i, j + 2);
}

// --- 0. GLB素材に Run / Idle_loop がある ---
function glbAnims(p) {
  const buf = fs.readFileSync(path.join(root, p));
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  return (gltf.animations || []).map((a) => a.name);
}
check('0 ゴーレムGLBにRun・龍GLBにIdle_loopがある',
  glbAnims('images/models/stone-golem/stone-golem.glb').includes('Run')
  && glbAnims('images/models/dragon/dragon.glb').includes('Idle_loop'));

// --- 1. ゴーレム Run クリップ再生(抽出実行) ---
{
  const src = read('js/models-stone-golem.ts');
  const clips = extractConstObject(src, 'STONE_GOLEM_CLIPS');
  // 2026/12/16 追随: 常駐クリップ低速化(stoneGolemClipPace)も抽出に含める
  const pace = extractConstObject(src, 'STONE_GOLEM_MOTION_PACE');
  const paceFn = extractFn(src, 'stoneGolemClipPace');
  const fn = extractFn(src, 'playStoneGolemClip');
  let ok = !!(clips && fn && clips.includes("run: 'Run'"));
  if (ok) {
    const mkAction = (dur) => ({
      resets: 0, loops: [], plays: 0, enabled: false, timeScale: 1, clampWhenFinished: false,
      reset() { this.resets++; }, setLoop(m, n) { this.loops.push([m, n]); },
      crossFadeFrom() {}, play() { this.plays++; }, getClip() { return { duration: dur }; },
    });
    const actions = { Idle: mkAction(3), Walk: mkAction(1.7), Run: mkAction(0.95), Attack: mkAction(1.5) };
    let finishedListeners = 0;
    const model = { userData: {
      golemMixer: { addEventListener() { finishedListeners++; }, removeEventListener() {} },
      golemActions: actions, golemCurrent: null,
    } };
    const ctx = { THREE: { LoopRepeat: 'repeat', LoopOnce: 'once' }, model };
    vm.createContext(ctx);
    vm.runInContext(stripTypeScriptTypes(pace + '\n' + paceFn + '\n' + clips + '\n' + fn
      + '\nplayStoneGolemClip(model, "walk");'
      + '\nplayStoneGolemClip(model, "run");'
      + '\nplayStoneGolemClip(model, "run");'), ctx);
    ok = actions.Walk.plays === 1
      && actions.Run.plays === 1 && actions.Run.resets === 1 // 再指定で位相を巻き戻さない
      && actions.Run.loops.length === 1 && actions.Run.loops[0][0] === 'repeat'
      && finishedListeners === 0 // 繰り返しクリップに終了待ちを付けない
      && model.userData.golemCurrent === actions.Run;
  }
  check('1 ゴーレムRunは繰り返し再生・再指定で巻き戻らない', ok);
}

// --- 2. 追従の速度しきい値で Walk/Run/Idle が切り替わる(抽出実行) ---
{
  const src = read('js/party.ts');
  const motion = extractConstObject(src, 'FIELD_FOLLOW_MOTION');
  const fns = ['followerDampK', 'followerLagParts', 'followerSoftAbsSin01', 'updateFollowerWalkMotion']
    .map((n) => extractFn(src, n));
  let ok = !!(motion && fns.every(Boolean));
  const seq = [];
  if (ok) {
    const ctx = {
      PLAYER_SPEED: 4.8,
      window: { playStoneGolemClip: (m, kind) => seq.push(kind) },
    };
    vm.createContext(ctx);
    vm.runInContext(stripTypeScriptTypes(motion + '\n' + fns.join('\n')
      + '\nthis.updateFollowerWalkMotion = updateFollowerWalkMotion;'), ctx);
    const model = {
      userData: { golemMixer: {} },
      scale: { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
      rotation: { x: 0, y: 0, z: 0 },
    };
    const dt = 1 / 60;
    const drive = (speed, sec) => {
      for (let i = 0; i < Math.round(sec * 60); i++) {
        ctx.updateFollowerWalkMotion(model, dt, speed * dt);
      }
    };
    drive(4.8, 1);    // 主人公の通常速度で追従 → Walk のまま
    const afterWalk = seq.slice();
    drive(5.52, 1);   // ダッシュ追従・追いつき上限(FOLLOW_SPEED) → Run
    const afterRun = seq.slice();
    drive(5.0, 1);    // しきい値のあいだ(4.896〜5.184) → Run を維持(ちらつかない)
    const afterHold = seq.slice();
    drive(4.8, 1);    // 通常速度へ戻る → Walk
    drive(0, 1);      // 停止 → Idle
    drive(4.8, 1);    // 再び通常速度 → Walk(Run から始まらない)
    ok = JSON.stringify(afterWalk) === JSON.stringify(['walk'])
      && JSON.stringify(afterRun) === JSON.stringify(['walk', 'run'])
      && JSON.stringify(afterHold) === JSON.stringify(['walk', 'run'])
      && JSON.stringify(seq) === JSON.stringify(['walk', 'run', 'walk', 'idle', 'walk']);
    if (!ok) console.log('  seq=' + JSON.stringify(seq));
  }
  check('2 追従は通常速度Walk・ダッシュ/追いつきRun・停止Idle(ヒステリシス付き)', ok);
}

// --- 3. 龍の追従は従来どおり(歩行/飛行待機)。Run判定に巻き込まれない ---
{
  const party = read('js/party.ts');
  check('3 龍の追従クリップは従来どおりWalk_menacing_loop/Flying_loop',
    party.includes("walking ? 'Walk_menacing_loop' : 'Flying_loop'")
    && party.includes("(ud.golemMixer && ud._followRunning) ? 'run' : 'walk'"));
}

// --- 4. 龍の地上待機(抽出実行) ---
{
  const src = read('js/models-dragon-glb.ts');
  // 2026/12/16 統合追随: デバフ咆哮の DRAGON_DEBUFF_MOTION 定数も抽出に含める
  const debuffMotion = extractConstObject(src, 'DRAGON_DEBUFF_MOTION');
  // 2026/12/16 追随: 常駐クリップ低速化(DRAGON_MOTION_PACE等)も抽出に含める
  const pace = extractConstObject(src, 'DRAGON_MOTION_PACE');
  const fns = ['dragonReducedMotion', 'dragonClipPace', 'playDragonClip', 'setDragonGroundIdle', 'updateDragonMixer']
    .map((n) => extractFn(src, n));
  if (pace) fns.unshift('const DRAGON_REDUCED_PACE = 0.75;\n' + pace);
  if (debuffMotion) fns.unshift(debuffMotion);
  let ok = fns.every(Boolean);
  const log = [];
  if (ok) {
    const mkAction = () => ({
      running: false, resets: 0,
      reset() { this.resets++; }, setLoop() {}, fadeIn() {}, fadeOut() {},
      play() { this.running = true; }, isRunning() { return this.running; },
    });
    const names = ['Attack', 'AttackPose', 'Flying_loop', 'GroundToFly', 'Idle_loop', 'Walk_menacing_loop'];
    const mkModel = () => {
      const actions = {};
      names.forEach((n) => { actions[n] = mkAction(); });
      return { userData: {
        dragonMixer: { update() {} }, dragonActions: actions,
        dragonCurrentClip: '', dragonClipLoop: true,
        dragonInner: { position: { y: 0.85 }, rotation: { z: 0 } },
        dragonBaseY: 0.85, dragonQueue: null,
      } };
    };
    let nowMs = 1000;
    const ctx = {
      THREE: { LoopRepeat: 'repeat', LoopOnce: 'once' },
      performance: { now: () => nowMs },
      window: {},
      mkModel,
    };
    vm.createContext(ctx);
    vm.runInContext(stripTypeScriptTypes(fns.join('\n')
      + '\nthis.api = { playDragonClip, setDragonGroundIdle, updateDragonMixer };'), ctx);
    const api = ctx.api;

    // 4a 飛行待機 → 地上指定で Idle_loop・浮かせ分が外れて接地
    const m1 = mkModel();
    api.playDragonClip(m1, 'Flying_loop', true);
    api.setDragonGroundIdle(m1, true);
    log.push(m1.userData.dragonCurrentClip, m1.userData.dragonInner.position.y);
    ok = ok && m1.userData.dragonCurrentClip === 'Idle_loop'
      && Math.abs(m1.userData.dragonInner.position.y - 0.5) < 1e-9;

    // 4b 地上場面でキュー復帰先 Flying_loop は Idle_loop に読み替わる
    m1.userData.dragonQueue = [{ clip: 'Flying_loop', loop: true, ts: 1, at: nowMs }];
    api.playDragonClip(m1, 'AttackPose', false, 0.8);
    nowMs += 16;
    api.updateDragonMixer(m1, nowMs);
    ok = ok && m1.userData.dragonCurrentClip === 'Idle_loop';

    // 4c 島住民の歩行中は地上指定でも歩行クリップを上書きしない
    api.playDragonClip(m1, 'Walk_menacing_loop', true, 0.55);
    nowMs += 16;
    api.updateDragonMixer(m1, nowMs);
    ok = ok && m1.userData.dragonCurrentClip === 'Walk_menacing_loop'
      && Math.abs(m1.userData.dragonInner.position.y - 0.5) < 0.01;

    // 4d 戦闘中は地上指定があっても飛行待機へ戻る(着地余韻は不変)
    const m2 = mkModel();
    api.setDragonGroundIdle(m2, true);
    api.playDragonClip(m2, 'Idle_loop', false, 2.2); // 着地余韻の再生中
    m2.userData.dragonActions.Idle_loop.running = false; // 余韻が終わった
    ctx.window.battleState = {};
    ctx.window.battleNow = () => nowMs;
    nowMs += 16;
    api.updateDragonMixer(m2, nowMs);
    ok = ok && m2.userData.dragonCurrentClip === 'Flying_loop';
    delete ctx.window.battleState;
    delete ctx.window.battleNow;

    // 4e 指定解除で飛行待機・浮かせ分が戻る
    api.setDragonGroundIdle(m1, false); // 歩行中は切り替えない
    ok = ok && m1.userData.dragonCurrentClip === 'Walk_menacing_loop';
    api.playDragonClip(m1, 'Idle_loop', true);
    api.setDragonGroundIdle(m1, false);
    ok = ok && m1.userData.dragonCurrentClip === 'Flying_loop'
      && Math.abs(m1.userData.dragonInner.position.y - 0.85) < 1e-9;
  }
  check('4 龍は地上場面でIdle_loop・戦闘中は飛行待機のまま', ok, log.join(','));
}

// --- 5. 場面配線と戦闘側の不変 ---
{
  const dex = read('js/island-dex.ts');
  const life = read('js/island-life.ts');
  const maze = read('js/maze-generate.ts');
  const dragon = read('js/models-dragon-glb.ts');
  const config = read('js/config.ts');
  check('5 図鑑・冷蔵庫・島・会話へ地上待機を配線',
    dex.includes('setDragonGroundIdle(_viewerModel, true)')
    && dex.includes('setDragonGroundIdle(model, true)')
    && life.includes('setDragonGroundIdle(model, true)')
    && life.includes("moving ? 'Walk_menacing_loop' : 'Idle_loop'")
    && maze.includes('setDragonGroundIdle(mesh, true)'));
  check('5 戦闘の着地余韻・溜め・攻撃配線は不変',
    dragon.includes("['Idle_loop', false, 2.2, 1500], ['Flying_loop', true, 1, 2100]")
    && dragon.includes("['Idle_loop', false, 2.2, 1450], ['Flying_loop', true, 1, 2050]")
    && dragon.includes("playDragonClip(model, 'GroundToFly', false, 1.1)"));
  check('5 移動速度の定数は不変(PLAYER_SPEED/FOLLOW_SPEED)',
    config.includes('const PLAYER_SPEED   = 4.8;')
    && config.includes('const FOLLOW_SPEED = PLAYER_SPEED * 1.15;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
