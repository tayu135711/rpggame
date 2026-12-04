/**
 * test/test_battle_camera_follow.js — 顔アップの「追従」(2026/12/04 追加)
 * 症状: 敵が属性とくぎを出すとき、顔のアップ(cineCut 'face')が入るが、
 *   その裏で近接モーション+接近移動が同時に始まり、敵は着弾までに約2.1〜3.0前進する。
 *   カメラはカット開始時の敵の位置で固定されていたため、敵がカメラ(敵の約1.7〜2.5前方、
 *   突進経路の真上)を通り過ぎて背後に回り、着弾のカットまでの間「背景だけが映る」
 *   状態になっていた。
 * 直し方: 'face' のショットに followModel / followBase を持たせ、cineComputePose が
 *   本人の移動量をカメラ位置と注視点へ加える。カット開始時点の相対フレーミングが
 *   保たれるため、突進しても本人が画角から外れない。本人が動かない顔アップ
 *   (味方のとくぎ・ボスのため・補助・アイテム)では移動量0で従来と完全に同じ。
 * 実行方法: node test/test_battle_camera_follow.js
 * (test_cine_shots.js と同じく、battle-camera.ts のカット割り部分を実物のまま動かす)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const cameraSrc = read('js/battle-camera.ts');
const uiSrc = read('js/battle-ui.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- 1. cineFollowOffset の単体動作(実物を抜き出して動かす) ----------
const offsetOf = loadActualFunction('js/battle-camera.ts', 'cineFollowOffset').invoke;
check('追従量: ショットが無ければ null', offsetOf(null) === null);
check('追従量: followModel が無ければ null', offsetOf({ followBase: { x: 0, y: 0, z: 0 } }) === null);
check('追従量: followBase が無ければ null', offsetOf({ followModel: { position: { x: 1, y: 0, z: 1 } } }) === null);
{
  const model = { position: { x: 0.5, y: 0, z: -2.9 } };
  const shot = { followModel: model, followBase: { x: 0.5, y: 0, z: -2.9 } };
  const o0 = offsetOf(shot);
  check('追従量: 動いていなければ 0', !!o0 && o0.x === 0 && o0.y === 0 && o0.z === 0, JSON.stringify(o0));
  model.position.z += 2.4; // 敵の突進(着弾までの前進量に相当)
  model.position.x += 0.3;
  const o1 = offsetOf(shot);
  check('追従量: 本人の移動量がそのまま返る', !!o1 && Math.abs(o1.x - 0.3) < 1e-9 && Math.abs(o1.z - 2.4) < 1e-9, JSON.stringify(o1));
}

// ---------- 2. ソースの静的チェック(配線) ----------
check('CineShot に followModel / followBase がある',
  cameraSrc.includes('followModel?: any;') && cameraSrc.includes('followBase?: any;'));
check("cineCut は 'face' のときだけ followModel を入れる",
  cameraSrc.includes("followModel: kind === 'face' ? (opts.caster || null) : null"));
check('cineCut は face のとき caster の開始位置を followBase に控える',
  /followBase: kind === 'face' && opts\.caster/.test(cameraSrc));
check('cineComputePose が cineFollowOffset を使う',
  cameraSrc.includes('const follow = cineFollowOffset(s);'));
{
  // 追従の適用は blend(いまのカメラ位置からのなめらかな移行)の後でないと、移行の始点がずれる
  const poseStart = cameraSrc.indexOf('function cineComputePose(');
  const blendIdx = cameraSrc.indexOf('cineLook.set(s.blendLook.x', poseStart);
  const followIdx = cameraSrc.indexOf('const follow = cineFollowOffset(s);', poseStart);
  check('追従は blend の後に適用される', poseStart >= 0 && blendIdx > poseStart && followIdx > blendIdx);
  const followBlock = cameraSrc.slice(followIdx, followIdx + 260);
  check('追従はカメラ位置と注視点の両方へ加える',
    followBlock.includes('cinePos.x += follow.x') && followBlock.includes('cineLook.x += follow.x')
    && followBlock.includes('cinePos.z += follow.z') && followBlock.includes('cineLook.z += follow.z'));
}
check('前提: 敵のとくぎの顔アップは caster に敵モデルを渡している',
  uiSrc.includes("window.cineCut('face', { name: e.type.name, motion: 'bodyslam', element: enemyElement, caster: mesh, facing: 1, dur: 900 });"));

// ---------- 3. 実物のカット割りで再現: 突進しても敵が画角に残る ----------
const start = cameraSrc.indexOf('/* ---------------------------------------------------------\n   技のカット割り');
const endMarker = 'window.cineProfileFor = cineProfileFor;';
const end = cameraSrc.indexOf(endMarker);
assert(start >= 0 && end > start, 'battle-camera.ts に技のカット割りの部分が見つからない');
const block = cameraSrc.slice(start, end + endMarker.length);

const context = { console, performance, setTimeout, Math };
context.window = context;
context.self = context;
context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), context, { filename: 'three' });
const THREE = context.THREE;

let nowVal = 1000;
context.battleCameraCurrentPos = new THREE.Vector3(0, 2.5, 4.6);
context.battleCameraCurrentLook = new THREE.Vector3(0, 1.0, -1.2);
context.battleNow = () => nowVal;
context.triggerHitStop = () => {};
context.triggerCameraShake = () => {};
context.document = { getElementById: () => null, createElement: () => ({}) };
context.battleCamera = new THREE.PerspectiveCamera(42, 1.6, 0.1, 100);
context.getFlashScale = () => 1;

const out = transformSync('cine-block.ts', block);
if (out.errors.length) throw new Error(out.errors.map(e => e.message).join('\n'));
vm.runInContext(out.code, context, { filename: 'cine-block' });

function makeModel(x, z, h = 1.6, w = 1.0) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshBasicMaterial());
  m.position.y = h / 2;
  g.add(m);
  g.position.set(x, 0, z);
  g.updateMatrixWorld(true);
  return g;
}
const pose = () => ({
  pos: vm.runInContext('cinePos.clone()', context),
  look: vm.runInContext('cineLook.clone()', context),
});

// 敵(単体・手前列 z=-2.9)に顔アップを入れる。 dur は実物と同じ 900ms。
const foe = makeModel(0.5, -2.9);
context.cineCut('face', { name: 'チョコドロップ', motion: 'normal', element: 'dark', caster: foe, facing: 1, dur: 900 });
nowVal = 1000 + 5000; // ブレンドと寄りが終わった時点まで進める
context.cineComputePose(nowVal);
const before = pose();
const relBefore = { x: before.pos.x - foe.position.x, y: before.pos.y - foe.position.y, z: before.pos.z - foe.position.z };
const lookRelBefore = { x: before.look.x - foe.position.x, z: before.look.z - foe.position.z };
check('突進前: カメラは敵の手前(味方側)にある', relBefore.z > 0.5, `rel.z=${relBefore.z.toFixed(2)}`);
check('突進前: 注視点は敵の位置にある', Math.abs(lookRelBefore.x) < 0.6 && Math.abs(lookRelBefore.z) < 0.05,
  `lookRel=(${lookRelBefore.x.toFixed(2)}, ${lookRelBefore.z.toFixed(2)})`);

// 敵が着弾までに前進する(接近移動+モーションの踏み込み。単体敵で約2.1、奥の敵で約3.0)
foe.position.z += 2.4;
foe.position.x += 0.3;
foe.updateMatrixWorld(true);
nowVal += 300;
context.cineComputePose(nowVal);
const after = pose();
const relAfter = { x: after.pos.x - foe.position.x, y: after.pos.y - foe.position.y, z: after.pos.z - foe.position.z };
const lookRelAfter = { x: after.look.x - foe.position.x, z: after.look.z - foe.position.z };
check('突進後: カメラと敵の相対位置が変わらない(カメラが追いつく)',
  Math.abs(relAfter.x - relBefore.x) < 1e-6 && Math.abs(relAfter.y - relBefore.y) < 1e-6 && Math.abs(relAfter.z - relBefore.z) < 1e-6,
  `before=(${relBefore.x.toFixed(2)}, ${relBefore.z.toFixed(2)}) after=(${relAfter.x.toFixed(2)}, ${relAfter.z.toFixed(2)})`);
check('突進後: 注視点と敵の相対位置も変わらない(敵が画の中心に残る)',
  Math.abs(lookRelAfter.x - lookRelBefore.x) < 1e-6 && Math.abs(lookRelAfter.z - lookRelBefore.z) < 1e-6,
  `before=(${lookRelBefore.x.toFixed(2)}, ${lookRelBefore.z.toFixed(2)}) after=(${lookRelAfter.x.toFixed(2)}, ${lookRelAfter.z.toFixed(2)})`);
check('突進後: カメラはまだ敵の手前にいる(敵が背後に回っていない)',
  relAfter.z > 0.5, `rel.z=${relAfter.z.toFixed(2)}`);
context.cineEnd(true);

// 対照: 着弾カット('impact')は追従しない(ショットが終わった後に対象が動いてもカメラは元の画のまま)
const tgt = makeModel(0, -2.5, 1.4, 1.0);
context.cineCut('impact', { name: 'あなた', motion: 'smash', targets: [tgt], power: 1.0 });
nowVal += 5000; // ショットの進行が終わった時点まで進める(これ以降は追従が無ければ姿勢は変わらない)
context.cineComputePose(nowVal);
const impactBefore = pose();
tgt.position.z += 1.5;
tgt.updateMatrixWorld(true);
nowVal += 200;
context.cineComputePose(nowVal);
const impactAfter = pose();
check("対照: 'impact' は追従しない(カメラは動かない)",
  impactAfter.pos.distanceTo(impactBefore.pos) < 1e-6 && impactAfter.look.distanceTo(impactBefore.look) < 1e-6);
context.cineEnd(true);

// 対照: 動かない本人の顔アップ(味方のとくぎ想定)は従来どおり(追従量0)
const ally = makeModel(0, 0.2, 1.5, 0.8);
context.cineCut('face', { name: 'あなた', motion: 'spin', element: 'fire', caster: ally, dur: 440 });
nowVal += 5000;
context.cineComputePose(nowVal);
const allyPose = pose();
check('対照: 動かない本人の顔アップはカメラが余計に動かない',
  Math.abs(allyPose.look.z - ally.position.z) < 0.05 && allyPose.pos.z < ally.position.z - 0.5,
  `look.z=${allyPose.look.z.toFixed(2)} pos.z=${allyPose.pos.z.toFixed(2)}`);
context.cineEnd(true);

console.log(`顔アップの追従: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
