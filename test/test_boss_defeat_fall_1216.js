/*
  ボス撃破演出 (2026/12/16 ユーザー指定)
  ・回って小さくなっていく形にしない (scale一定・rotation.y一定)
  ・最後に喋ってから倒れる (hold→fall、会話の受け皿 claim/release)
  ・姿がなくなったら黒い靄が出て終わる (mistはfade完了後だけ)
  ・reduced-motionでは倒れ込みと靄の広がりを抑える (長さは不変)
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

const fx = read('js/battle-effects.ts');
const a = fx.indexOf('const BOSS_DEFEAT_FALL_MOTION');
const b = fx.indexOf('function spawnBossDefeatMist', a);
if (a < 0 || b < 0) throw new Error('boss defeat fall slice not found');
const ctx = { window: {}, Math, console };
vm.runInNewContext(transformSync('boss-fall.ts', fx.slice(a, b)).code, ctx);
const M = ctx.window.BOSS_DEFEAT_FALL_MOTION;
const poseAt = ctx.window.bossDefeatFallPoseAt;
const holdAt = ctx.window.bossDefeatHoldPoseAt;
check('定数と純関数が公開される', !!M && typeof poseAt === 'function' && typeof holdAt === 'function');

// 回転縮小になっていない: 全時刻で scale=1、姿勢に rotation.y を含まない
let scaleConstant = true;
for (let t = 0; t <= M.fallMs; t += 25) {
  if (poseAt(t, false).scale !== 1 || poseAt(t, true).scale !== 1) scaleConstant = false;
}
check('倒れる全区間で大きさが変わらない(縮小しない)', scaleConstant);
check('更新側は向き(rotation.y)を基準のまま保つ',
  fx.includes('mesh.rotation.y = mesh.userData.baseRotationY ?? 0;'));
const bossBranchAt = fx.indexOf('if (da.bossFall) {');
check('ボス分岐は汎用の回転縮小より先に処理される',
  bossBranchAt > 0
  && bossBranchAt < fx.indexOf('mesh.rotation.y = (mesh.userData.baseRotationY', bossBranchAt));

// 倒れる動き: よろける→前へ倒れ込む→横たわる
const stagger = poseAt(150, false);
const falling = poseAt(600, false);
const impact = poseAt(M.impactMs, false);
check('よろけ→倒れ込みで前傾が深くなる',
  Math.abs(stagger.rotX) < 0.1 && falling.rotX > 0.3 && impact.rotX > 1.2,
  `stagger=${stagger.rotX} falling=${falling.rotX} impact=${impact.rotX}`);
check('倒れ込むまでは姿が薄れない', poseAt(M.impactMs - 1, false).opacity === 1);
check('横たわってから姿が薄れて消える',
  poseAt(1100, false).opacity < 1 && poseAt(M.fadeEndMs, false).opacity === 0);

// 黒い靄は姿がなくなってから
let mistOnlyAfterGone = true;
for (let t = 0; t < M.fadeEndMs; t += 25) {
  if (poseAt(t, false).mistOpacity !== 0) mistOnlyAfterGone = false;
}
const mistMid = poseAt((M.fadeEndMs + M.mistEndMs) / 2, false);
check('黒い靄は姿が消える前には出ない', mistOnlyAfterGone);
check('姿が消えたあと黒い靄が出て広がる',
  mistMid.phase === 'mist' && mistMid.mistOpacity > 0.4 && mistMid.mistScale > 1);
check('靄が消えて終わる', poseAt(M.mistEndMs, false).phase === 'done'
  && poseAt(M.mistEndMs, false).mistOpacity === 0);
check('靄は黒い色で戦闘transientとして片付く',
  fx.includes('color: 0x17121f') && fx.includes('markBattleTransient(new THREE.Group())')
  && fx.includes('disposeBossDefeatMist(da);'));

// reduced-motion: 長さ不変・振幅と靄を抑える
const impactReduced = poseAt(M.impactMs, true);
const mistReduced = poseAt((M.fadeEndMs + M.mistEndMs) / 2, true);
check('reduced-motionでは倒れ込みが小さい', impactReduced.rotX < impact.rotX * 0.6);
check('reduced-motionでは靄の濃さと広がりが小さい',
  mistReduced.mistOpacity < mistMid.mistOpacity && mistReduced.mistScale < mistMid.mistScale);
check('reduced-motionでも区間の時刻は同じ',
  poseAt(M.fadeEndMs, true).phase === 'mist' && poseAt(M.mistEndMs, true).phase === 'done');

// 会話中は立ったまま (hold): 大きさ・濃さ一定、よろけだけ
let holdOk = true;
for (let t = 0; t <= 5000; t += 100) {
  const h = holdAt(t, false);
  if (h.scale !== 1 || h.opacity !== 1 || Math.abs(h.rotZ) > 0.06) holdOk = false;
}
check('最後のセリフの間は立ったままよろけるだけ', holdOk);
check('会話の受け皿 claim/release がある',
  fx.includes('function claimBossDefeatDialogue') && fx.includes('function releaseBossDefeatFall'));
check('会話が来ないボスは自動で倒れ始める(止まらない)',
  fx.includes('!da.claimed && holdElapsed >= BOSS_DEFEAT_FALL_MOTION.holdAutoMs'));
check('捕獲成功時(姿が消えている)は倒れる演出にしない',
  fx.includes('mesh.userData.isBoss && mesh.visible !== false'));

// 素材ボスの死亡クリップは会話中(hold)に始めない
for (const f of ['js/models-food-monsters.ts', 'js/models-stone-golem.ts']) {
  check(`${f}: 死亡クリップはhold中に出さない`,
    read(f).includes("if (!(ud.defeatAnim && ud.defeatAnim.phase === 'hold')) trigger(ud.defeatAnim, 'death');"));
}
check('龍の撃破姿勢もhold中は始めない',
  read('js/models-dragon-glb.ts').includes("ud.defeatAnim.phase !== 'hold'"));

// 勝利会話側: 最初と同じ会話形式(boss-talk+話者カメラ)で喋ってから倒れる
const cmds = read('js/battle-commands.ts');
check('勝利会話の前にボスを受け取る(claim)', cmds.includes('claimBossDefeatDialogue()'));
check('勝利会話にboss-talk形式と話者カメラを付ける',
  cmds.includes("classList.add('boss-talk')") && cmds.includes('focusCameraOnDialogueSpeaker(speaker, bossTalkName)'));
check('会話が終わってから倒れて、靄のあとに宝箱等の流れへ進む',
  cmds.includes('releaseBossFallThen(proceed)') && cmds.includes('releaseBossFallThen(finishClear)'));
check('再戦時も最後の一言を喋ってから倒れる',
  cmds.includes('……くっ、ここまでか……！'));
check('話者カメラは撃破後のボス(defeatingModels)も探す',
  read('js/battle-ui.ts').includes('defeating.find((m: any) => m && m.userData && m.userData.isBoss'));

console.log(`\ntest_boss_defeat_fall_1216: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
