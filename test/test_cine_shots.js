// 技のカット割り(cineCut)のテスト (2026/11/11)
//  ・キャラの名前と技の種類から見せ方が決まる(同じ名前は同じ、違う名前は違う)
//  ・顔のアップ=キャラの正面側から / 着弾=敵の手前から / 列=味方の正面から、カメラが置かれる
//  ・終了(cineEnd)で画角・傾きが元に戻る
//  ・技の流れ(battle-commands / battle-ui)に3カットが入り、途中で抜けても必ず終了する
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

// --- battle-camera.ts から カット割りの部分だけ取り出して動かす ---
const cameraSrc = read('js/battle-camera.ts');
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

context.battleCameraCurrentPos = new THREE.Vector3();
context.battleCameraCurrentLook = new THREE.Vector3();
context.battleNow = () => 1000;
context.hitStops = 0;
context.triggerHitStop = () => { context.hitStops++; };
context.triggerCameraShake = () => {};
context.document = { getElementById: () => null, createElement: () => ({}) };
context.battleCamera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 100);
context.getFlashScale = () => 1;

const out = transformSync('cine-block.ts', block);
if (out.errors.length) throw new Error(out.errors.map(e => e.message).join('\n'));
vm.runInContext(out.code, context, { filename: 'cine-block' });

// 高さ0.9の箱を (x, 0, z) に置いたモデル
function makeModel(x, z, h = 0.9, w = 0.5) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshBasicMaterial());
  m.position.y = h / 2;
  g.add(m);
  g.position.set(x, 0, z);
  g.updateMatrixWorld(true);
  return g;
}

// ショットの最後の姿勢まで時間を進めて、カメラに反映する(顔・横・列は いまのカメラ位置からなめらかに移るため)
function settle(ms = 5000) {
  context.cineComputePose(1000 + ms);
  const p = vm.runInContext('cinePos', context), l = vm.runInContext('cineLook', context);
  context.battleCamera.position.copy(p);
  context.battleCamera.lookAt(l);
}

// 1. 見せ方はキャラごとに決まる
const a1 = context.cineProfileFor('あなた', 'spin');
const a2 = context.cineProfileFor('あなた', 'spin');
assert.deepStrictEqual(a1, a2, '同じ名前なら毎回同じ見せ方になる');
assert.strictEqual(a1.sideDir, 1, 'あなた は専用の設定(右から)');
assert.strictEqual(context.cineProfileFor('タケオ', 'jump').sideDir, -1, 'タケオ は専用の設定(左から)');
const names = ['プレッツェルの騎士', 'いちごスライム', 'たこやきおばけ', '毒きのこ', 'チョコドロップ', 'マロンライダー'];
const keys = names.map(n => JSON.stringify(context.cineProfileFor(n, 'normal')));
assert(new Set(keys).size >= 5, '名前が違えば見せ方も違う(少なくとも5通り以上)');
assert(context.cineProfileFor('x', 'spin').orbit > context.cineProfileFor('x', 'normal').orbit, '回転技は回り込む角度が大きい');
assert.strictEqual(context.cineProfileFor('x', 'smash').impactLow, true, '重い技は下からあおる');

// 2. 顔のアップ: 味方(-z向き)の正面側=カメラのzは本人より小さい、敵(+z向き)なら大きい
const ally = makeModel(0, 0);
context.cineCut('face', { name: 'あなた', motion: 'spin', element: 'fire', caster: ally, dur: 600 });
settle();
assert.strictEqual(context.cineIsActive(), true, '顔のアップでカット割りが始まる');
assert(context.battleCamera.position.z < ally.position.z - 0.5, '味方の顔のアップは本人の前(敵側)から撮る');
assert(context.battleCamera.position.z > ally.position.z - 3, '顔のアップは近くから撮る');
assert(Math.abs(context.battleCamera.position.y - 0.72) < 0.5, '顔のアップの高さは頭まわり');
assert(context.battleCamera.fov < 50, '顔のアップは望遠(画角が狭い)');
context.cineEnd(true);
assert.strictEqual(context.cineIsActive(), false, 'cineEnd で終わる');
// 操作待ちで「カメラの方へ向く」向きが残っていても、顔のカットでは敵の方向(基本の向き)に直して顔を映す
const turned = makeModel(0, 0);
turned.userData.baseRotationY = Math.PI;
turned.userData.faceCameraYaw = 0.42;
turned.rotation.y = 0.42;
context.cineCut('face', { name: 'あなた', motion: 'normal', caster: turned });
assert(Math.abs(turned.rotation.y - Math.PI) < 1e-6, '顔のカットでは本人を基本の向きにそろえる');
assert.strictEqual(turned.userData.faceCameraYaw, undefined, '「カメラへ向く」指定は解除される');
context.cineEnd(true);
assert.strictEqual(context.battleCamera.fov, 50, 'cineEnd(true) で画角が一瞬で元に戻る');
assert.strictEqual(context.battleCamera.up.x, 0, 'cineEnd で傾きが元に戻る');

const foe = makeModel(0, -2.5, 1.4, 1.0);
context.cineCut('face', { name: 'チョコドロップ', motion: 'bodyslam', caster: foe, facing: 1, dur: 600 });
settle();
assert(context.battleCamera.position.z > foe.position.z + 0.5, '敵の顔のアップは本人の手前(味方側)から撮る');
context.cineEnd();

// 3. 着弾のアップ: 敵の手前(+z側)から。複数なら列全体が入る距離
const foeA = makeModel(-1, -2.5, 1.4, 1.0), foeB = makeModel(1.2, -2.5, 1.4, 1.0);
context.cineCut('impact', { name: 'あなた', motion: 'smash', targets: [foeA], power: 1.2 });
const zOne = context.battleCamera.position.z;
assert(zOne > foeA.position.z + 1, '着弾のアップは敵の手前から撮る');
assert(context.battleCamera.position.y < 0.77, 'あおり(下から)のとき、カメラは敵の中心より低い');
assert(context.hitStops >= 1, '着弾でヒットストップが入る');
context.cineCut('impact', { name: 'あなた', motion: 'smash', targets: [foeA, foeB], power: 1.2 });
assert(context.battleCamera.position.z >= zOne, '敵が2体なら引きぎみ(距離が同じか長い)');
context.cineEnd();
// 技を出した本人(味方)が居る場合: カメラは味方の列より前(敵側)に置く。踏み込んでいても元の位置(baseZ)を基準にする
const striker = makeModel(0, -1.2); // 敵の近くまで踏み込んだ状態
striker.userData.baseZ = 0.3;
const bigFoe = makeModel(0, -2.5, 1.8, 1.4);
context.cineCut('impact', { name: 'あなた', motion: 'normal', caster: striker, targets: [bigFoe], power: 1 });
assert(context.battleCamera.position.z <= 0.3 - 0.55 + 1e-6, '着弾のアップは味方の列より前から撮る(味方の体で敵が隠れない)');
assert(context.battleCamera.position.z > bigFoe.position.z + 0.5, '敵の手前から撮る');
assert(context.battleCamera.fov > 36, '近いときは画角を広げて敵の全身を入れる');
// 近接ガード(最小距離の押し戻し)が働く終点でも、味方の列より後ろへ押し出されない
settle();
assert(context.battleCamera.position.z <= 0.3 - 0.55 + 1e-6, '着弾の終点でも味方の列より前から撮る(近接ガードと両立する)');
assert(context.battleCamera.position.z > bigFoe.position.z + 0.5, '終点でも敵の手前から撮る');
context.cineEnd();
// 巨大な対象(飴の大龍級: 高さ3.5/幅6.8)の着弾は、味方の列より前という制約で
// 距離が潰れて体の中に張り付かないよう、列の後ろ上から全体が入る距離まで引く
const dragon = makeModel(0, -2.9, 3.5, 6.8);
context.cineCut('impact', { name: 'あなた', motion: 'normal', caster: striker, targets: [dragon], power: 1 });
assert(context.battleCamera.position.z > 1.5, '巨大な対象の着弾は味方の列の後ろまで引いて全体を映す');
assert(context.battleCamera.position.y > 1.9, '巨大な対象の着弾は上から見て味方の体で隠れない');
settle();
assert(context.battleCamera.position.z > 1.5, '巨大な対象の着弾の終点でも引いたまま(近接ガードで押し出されない)');
context.cineEnd();

// 4. 味方の列を斜め上から(敵の全体技)。敵の背後・中景の帯へは入らない
const allyA = makeModel(-0.6, 0.3), allyB = makeModel(0.6, 0.3);
context.cineCut('row', { name: 'チョコドロップ', motion: 'bodyslam', targets: [allyA, allyB], power: 1.5 });
settle();
assert(context.battleCamera.position.z < allyA.position.z - 1.5, '味方の列は敵側から映す');
assert(Math.abs(context.battleCamera.position.x) > 0.5, '列は斜めから映す(敵の背後に回り込まない)');
assert(context.battleCamera.position.y > 1.2, '列は上から見下ろして映す(敵の背中越しに見える)');
context.cineEnd();

// 4a2. 4人並んだ列でも全体が収まる。ただし敵の列より奥(中景の岩の帯)へは入らない
const row4 = [makeModel(-2.4, 0.3), makeModel(-0.8, 0.3), makeModel(0.8, 0.3), makeModel(2.4, 0.3)];
context.cineCut('row', { name: 'チョコドロップ', motion: 'bodyslam', targets: row4, power: 1.5 });
settle();
assert(context.battleCamera.position.z > -3.9, '4人の列でもカメラは中景(岩など)の帯へ入らない');
assert(context.battleCamera.fov > 41, '距離で稼げない分は画角を広げて列全体を収める');
context.cineEnd();

// 4a3. 敵が2体並んでいても、列の各人が敵の背中に隠れない(2026/12/14 実機指摘)
// 桜餅が3番目の編成で補助技を使うと敵に隠れていた再現条件に合わせる
{
  const allies4 = [makeModel(-1.58, -0.1, 1.1, 0.7), makeModel(-0.52, -0.1, 1.0, 0.7), makeModel(0.53, -0.1, 1.1, 0.7), makeModel(1.58, -0.1, 1.0, 0.7)];
  const foes2 = [makeModel(-1.3, -3.1, 2.0, 2.4), makeModel(1.3, -3.1, 1.5, 1.4)];
  context.allyModels = allies4;
  context.enemyBattleModels = foes2;
  context.cineCut('row', { name: '桜餅', motion: 'normal', targets: allies4, soft: true });
  settle();
  const camPos = context.battleCamera.position.clone();
  assert(camPos.z > -3.9, '補助技の列カットでもカメラは中景の帯へ入らない');
  const foeBoxes = foes2.map(f => new THREE.Box3().setFromObject(f).expandByScalar(-0.05));
  allies4.forEach((ally, i) => {
    const look = new THREE.Vector3(ally.position.x, 0.75, ally.position.z);
    const dir = look.clone().sub(camPos);
    const len = dir.length();
    const ray = new THREE.Ray(camPos, dir.divideScalar(len));
    const hit = new THREE.Vector3();
    const blocked = foeBoxes.some(b => b.containsPoint(camPos) || (ray.intersectBox(b, hit) && camPos.distanceTo(hit) < len - 0.6));
    assert(!blocked, `列カットで${i + 1}番目の味方が敵に隠れない`);
  });
  context.cineEnd();
  delete context.allyModels;
  delete context.enemyBattleModels;
}
assert(cameraSrc.includes('const dist = 2.4 + w * 0.78'), '列カットの距離は列の幅に合わせて広がる');
assert(cameraSrc.includes('defendFrontShield'), '構図の基準にぼうぎょの盾を含めない');
assert(cameraSrc.includes('Math.sin(rp * Math.PI) * 1.5'), 'カットから戻るときは高く弧を描いて味方の中を通らない');

// 4b. 回復・補助(soft): 味方の列は映すが、衝撃(ヒットストップ)は入れない
const hsBefore = context.hitStops;
context.cineCut('row', { name: 'くるくるクロワッサン', motion: 'normal', targets: [allyA, allyB], soft: true });
settle();
assert.strictEqual(context.hitStops, hsBefore, '回復・補助のカットではヒットストップを入れない');
assert(context.battleCamera.position.z < allyA.position.z - 1.5, '回復・補助でも味方を敵側から映す');
context.cineEnd();
assert.notDeepStrictEqual(context.cineProfileFor('プレッツェルの騎士', 'normal'), context.cineProfileFor('くるくるクロワッサン', 'normal'), '仲間ごとに専用の見せ方がある');

// 4c. 設定「技のカメラ演出」: なし / かんたん / ふつう
const gateCount = () => (context.cineIsActive() ? 1 : 0);
context.getCinemaLevel = () => 'off';
context.cineCut('face', { name: 'あなた', motion: 'normal', caster: ally });
context.cineCut('impact', { name: 'あなた', motion: 'normal', targets: [foeA] });
assert.strictEqual(gateCount(), 0, '「なし」ではどのカットも出ない(従来のカメラのまま)');
context.getCinemaLevel = () => 'weak';
context.cineCut('face', { name: 'あなた', motion: 'normal', caster: ally });
assert.strictEqual(gateCount(), 0, '「かんたん」では顔のアップは出ない');
context.cineCut('side', { name: 'あなた', motion: 'normal', caster: ally, target: foeA });
assert.strictEqual(gateCount(), 0, '「かんたん」では横から追うカットも出ない');
context.cineCut('impact', { name: 'あなた', motion: 'normal', targets: [foeA], basic: true });
assert.strictEqual(gateCount(), 0, '「かんたん」では通常こうげきの短いアップは出ない');
context.cineCut('impact', { name: 'あなた', motion: 'smash', targets: [foeA] });
assert.strictEqual(gateCount(), 1, '「かんたん」でも、技の着弾のアップは出る');
context.cineEnd();
context.cineCut('row', { name: 'チョコドロップ', motion: 'bodyslam', targets: [allyA, allyB] });
assert.strictEqual(gateCount(), 1, '「かんたん」でも、敵の全体技の味方の列は出る');
context.cineEnd();
context.getCinemaLevel = () => 'normal';
context.cineCut('impact', { name: 'あなた', motion: 'normal', targets: [foeA], basic: true });
assert.strictEqual(gateCount(), 1, '「ふつう」では通常こうげきの短いアップも出る');
context.cineEnd();
delete context.getCinemaLevel;

// 4d. 通常こうげき(basic)は、黒帯・集中線・色の反転を出さず、ヒットストップ・画面ゆれの軽い版だけ
{
  const fxClasses = new Set();
  const fxEl = { classList: { toggle: (c, on) => { on ? fxClasses.add(c) : fxClasses.delete(c); }, add: c => fxClasses.add(c), remove: c => fxClasses.delete(c) }, style: { setProperty() {} }, set innerHTML(v) {} };
  context.document = { getElementById: (id) => (id === 'cine-fx' ? fxEl : id === 'battle-stage-wrap' ? { appendChild() {} } : null), createElement: () => fxEl };
  const stopsBefore = context.hitStops;
  context.cineCut('impact', { name: 'あなた', motion: 'normal', targets: [foeA], basic: true, power: 0.55, dur: 380 });
  assert(!fxClasses.has('on'), '通常こうげきの短いアップでは、黒帯を出さない');
  assert(!fxClasses.has('lines'), '通常こうげきの短いアップでは、集中線を出さない');
  assert(context.hitStops > stopsBefore, '軽いヒットストップは入る');
  context.cineEnd();
  context.cineCut('impact', { name: 'あなた', motion: 'smash', targets: [foeA], power: 1.2 });
  assert(fxClasses.has('on') && fxClasses.has('lines'), '技の着弾のアップでは、黒帯と集中線が出る');
  context.cineEnd();
  context.document = { getElementById: () => null, createElement: () => ({}) };
}

// 4e. 緩急: 顔・横・列は いまのカメラ位置からなめらかに移る。着弾だけは一瞬で切り替える
{
  context.cineEnd(true);
  context.battleNow = () => 1000;
  context.battleCameraCurrentPos.set(1, 2, 3);
  context.battleCameraCurrentLook.set(0, 1, 0);
  context.battleCamera.fov = 50;
  const caster = makeModel(0, 0);
  context.cineCut('face', { name: 'あなた', motion: 'normal', caster, dur: 620 });
  const p0 = context.battleCamera.position;
  assert(Math.abs(p0.x - 1) < 1e-6 && Math.abs(p0.y - 2) < 1e-6 && Math.abs(p0.z - 3) < 1e-6, '顔のアップは、いまのカメラ位置から動き出す(パッと切り替えない)');
  assert(Math.abs(context.battleCamera.fov - 50) < 1e-6, '画角も、いまの画角から動き出す');
  context.cineComputePose(1000 + 210);
  const mid = vm.runInContext('cinePos.clone()', context);
  context.cineComputePose(1000 + 5000);
  const fin = vm.runInContext('cinePos.clone()', context);
  assert(mid.distanceTo(new THREE.Vector3(1, 2, 3)) > 0.05 && mid.distanceTo(fin) > 0.05, '途中は、元の位置と最終位置のあいだにいる');
  context.cineEnd(true);
  const tgt = makeModel(0, -2.5, 1.4, 1.0);
  context.battleCameraCurrentPos.set(1, 2, 3);
  context.cineCut('impact', { name: 'あなた', motion: 'smash', targets: [tgt], power: 1.2 });
  assert(context.battleCamera.position.distanceTo(new THREE.Vector3(1, 2, 3)) > 1.0, '着弾のアップは一瞬で切り替わる(命中の瞬間を見せる)');
  context.cineEnd(true);

  // 終わりも急に戻さない: 画角はゆっくり元へ、傾きも少しずつ戻る
  context.battleCamera.fov = 50;
  context.cineCut('face', { name: 'タケオ', motion: 'normal', caster, dur: 620 });
  context.cineComputePose(1000 + 5000);
  const fovEnd = context.battleCamera.fov;
  assert(fovEnd < 49, '顔のアップの最後は望遠になっている');
  context.cineEnd();
  assert.strictEqual(context.cineIsActive(), false, 'cineEnd で終わる');
  assert(Math.abs(context.battleCamera.fov - fovEnd) < 1e-6, 'cineEnd の直後は、画角を急に戻さない');
  context.cineUpdateRelease(1000 + 240);
  const fovMid = context.battleCamera.fov;
  assert(fovMid > fovEnd + 0.1 && fovMid < 50 - 0.1, '途中まで、ゆっくり戻っている');
  context.cineUpdateRelease(1000 + 700);
  assert(Math.abs(context.battleCamera.fov - 50) < 1e-6, '最後は元の画角に戻る');
  for (let i = 0; i < 60; i++) context.cineUpdateRelease(1000 + 800 + i * 16);
  assert(Math.abs(context.battleCamera.up.x) < 1e-3 && context.battleCamera.up.y > 0.999, '傾きもだんだん元に戻る');
  // 2026/12/03(dv): cineIsReturningSlow は削除済み。cineReturnUntil を直接読む(cineEnd で now + CINE_RETURN_SLOW_MS が入る)
  assert.strictEqual(vm.runInContext('cineReturnUntil > 1000 + 100', context), true, '終了直後は通常カメラへゆっくり戻る');
  assert.strictEqual(vm.runInContext('cineReturnUntil > 1000 + 5000', context), false, 'しばらくしたら通常の速さに戻る');
  // 戦闘のリセットは一瞬で戻す
  context.cineCut('face', { name: 'タケオ', motion: 'normal', caster, dur: 620 });
  context.cineComputePose(1000 + 5000);
  context.cineEnd(true);
  assert.strictEqual(context.battleCamera.fov, 50, 'cineEnd(true) は一瞬で元に戻す');
}

// 4f. 敵の背中でカメラが隠れない: 間にモデルが入るなら、見える位置に置き直す
{
  const blockedBy = (cam, look, models, margin = 0.6) => {
    const dir = look.clone().sub(cam); const len = dir.length(); dir.normalize();
    const ray = new THREE.Ray(cam.clone(), dir);
    return models.some(m => {
      const b = new THREE.Box3().setFromObject(m);
      const hit = new THREE.Vector3();
      return b.containsPoint(cam) || (ray.intersectBox(b, hit) && cam.distanceTo(hit) < len - margin);
    });
  };
  const aA = makeModel(-0.6, 1.0), aB = makeModel(0.6, 1.0);
  const bigBack = makeModel(0, -1.3, 2.4, 2.2); // 敵の列の大きな敵(カメラが後ろに回ると体が画面をふさぐ)
  context.allyModels = [aA, aB];
  context.enemyBattleModels = [];
  context.cineEnd(true);
  context.cineCut('row', { name: 'チョコドロップ', motion: 'bodyslam', targets: [aA, aB], power: 1.5 });
  settle();
  const camNoOcc = context.battleCamera.position.clone();
  context.cineEnd(true);
  context.enemyBattleModels = [bigBack];
  const lookC = new THREE.Vector3(0, 0.55, 1.0);
  assert(blockedBy(camNoOcc, lookC, [bigBack]), '(前提)置き直さないと、大きな敵の体でカメラが隠れる配置になっている');
  context.cineCut('row', { name: 'チョコドロップ', motion: 'bodyslam', targets: [aA, aB], power: 1.5 });
  settle();
  const camOcc = context.battleCamera.position.clone();
  assert(!blockedBy(camOcc, lookC, [bigBack]), '敵の体が間に入らない位置にカメラを置き直す');
  assert(camOcc.distanceTo(lookC) > 1.0, '映したい味方に寄りすぎない');
  context.cineEnd(true);
  // 映したい相手そのもの(targets)は邪魔ものとして扱わない
  const t1 = makeModel(0, -2.5, 1.4, 1.0);
  context.enemyBattleModels = [];
  context.cineCut('impact', { name: 'あなた', motion: 'smash', targets: [t1], power: 1 });
  const zFree = context.battleCamera.position.clone();
  context.cineEnd(true);
  context.enemyBattleModels = [t1];
  context.cineCut('impact', { name: 'あなた', motion: 'smash', targets: [t1], power: 1 });
  assert(context.battleCamera.position.distanceTo(zFree) < 1e-6, '映したい敵そのものは、よけの対象にならない');
  context.cineEnd(true);
  // ほかのモデルが無い/邪魔しないときは位置を変えない
  context.allyModels = []; context.enemyBattleModels = [makeModel(5, -5, 1, 1)];
  context.cineCut('impact', { name: 'あなた', motion: 'smash', targets: [t1], power: 1 });
  assert(context.battleCamera.position.distanceTo(zFree) < 1e-6, '邪魔が無いなら置き直さない');
  context.cineEnd(true);
  delete context.allyModels; delete context.enemyBattleModels;
}

// 5. 対象が無いときは何もしない(カメラを乗っ取らない)
context.cineCut('face', { name: 'x' });
assert.strictEqual(context.cineIsActive(), false, 'モデルが無ければカット割りは始まらない');
context.cineCut('impact', { name: 'x', targets: [] });
assert.strictEqual(context.cineIsActive(), false, '対象が空なら始まらない');

// 6. 技の流れに3カットが入っていて、途中で抜けても必ず終わる
const cmd = read('js/battle-commands.ts');
const ui = read('js/battle-ui.ts');
['face', 'side', 'impact'].forEach(kind => {
  assert(cmd.includes(`cineCut('${kind}'`), `battle-commands.ts に ${kind} のカットがある`);
});
assert(cmd.includes("cineCut('row', { ...supportCineInfo"), '回復・補助のとくぎにも味方の列のカットがある');
assert(/async function executeSkillAttack\([^)]*\)[^{]*\{\s*try \{\s*await executeSkillAttackCore[\s\S]*?finally \{\s*if \(typeof window\.cineEnd === 'function'\) window\.cineEnd\(\);/.test(cmd),
  '味方の技は finally で必ず cineEnd する');
['face', 'side', 'row'].forEach(kind => {
  assert(ui.includes(`cineCut('${kind}'`), `battle-ui.ts に ${kind} のカットがある`);
});
assert(/async function performBossUltimate\([^)]*\)[^{]*\{\s*try \{\s*await performBossUltimateCore[\s\S]*?finally \{\s*if \(typeof window\.cineEnd === 'function'\) window\.cineEnd\(\);/.test(ui),
  '敵の必殺技も finally で必ず cineEnd する');
assert(/function resetBattleCameraState[\s\S]*?cineEnd\(\);/.test(cameraSrc), '戦闘カメラのリセットでカット割りも止まる');
assert(/async function executeSingleAttack\([^)]*\)[^{]*\{\s*try \{\s*await executeSingleAttackCore[\s\S]*?finally \{\s*if \(typeof window\.cineEnd === 'function'\) window\.cineEnd\(\);/.test(cmd), '通常こうげきも finally で必ず cineEnd する');
assert(cmd.includes('dur: motionTiming.strikeDelayMs') && cmd.includes('await wait(motionTiming.strikeDelayMs)'),
  'スキルの横カットと命中は、モーションごとのストライク時刻に同期する');
assert(cmd.includes('const faceShotMs = 440;') && cmd.includes('await wait(faceShotMs)'),
  'スキル開始時は顔のカメラ移動を見せ切ってから攻撃へ移る');
assert(cmd.includes('Math.max(impactHoldMs, motionStartAt + motionTiming.durationMs - battleNow())'),
  '命中後もモーションの復帰が終わるまで演出を保持する');
assert(cmd.includes('await wait(Math.max(240, latestMotionEndAt - battleNow()))'),
  '総攻撃は最後の味方の攻撃モーション完了後にカメラを戻す');
assert(cmd.includes("basic: true"), '通常こうげきに短いアップ(basic)がある');
assert(/async function performEnemyAction\([^)]*\)[^{]*\{\s*try \{\s*await performEnemyActionCore[\s\S]*?finally \{\s*if \(typeof window\.cineEnd === 'function'\) window\.cineEnd\(\);/.test(ui), '敵の行動も finally で必ず cineEnd する');
assert(ui.includes("cineCut('row', { name: e.type.name, motion: 'normal'") , '敵の通常こうげきに、攻撃を受ける味方の短いカットがある');
assert(!cmd.includes('battleCameraCurrentPos.copy(window.BATTLE_CAM_ACTION_POS_WIDE)')
  && !ui.includes('battleCameraCurrentPos.copy(window.BATTLE_CAM_ACTION_POS_CLOSE)')
  && !cmd.includes('battleCameraCurrentLook.copy(window.BATTLE_CAM_ACTION_LOOK_WIDE)')
  && !ui.includes('battleCameraCurrentLook.copy(window.BATTLE_CAM_ACTION_LOOK_CLOSE)'),
  'ボス必殺技のカメラ切り替えは位置を即時コピーせず、遷移ブレンドを使う');
assert(ui.includes('bossUltimate: true') && cmd.includes('bossUltimate: true'),
  '敵・味方のボス必殺技が専用の身体モーションを有効にする');
assert(ui.includes('getAttackMotionStrikeDelays(motionUsed, true)'),
  '敵の二連打は、それぞれのモーション命中フレームで処理される');
assert(ui.includes('while (battleNow() < strikeAt)'),
  '最初のヒットストップ後も、二発目は仮想モーション時計の命中時刻を待つ');
assert(read('js/graphics-settings.ts').includes('window.getCinemaLevel') && read('index.html').includes('data-gfx-key="cinema"'), '設定に「技のカメラ演出」がある');

// 7. CSS: 色は変数だけ・黒帯/集中線/衝撃フレームがある
const css = read('css/style.css');
assert(css.includes('#cine-fx.on .cine-bar'), '黒帯のCSSがある');
assert(css.includes('#battle-canvas.cine-impact'), '衝撃フレームのCSSがある');
assert(css.includes('prefers-reduced-motion'), '動きを減らす設定への配慮がある');

console.log('Cine shot tests passed: profiles, face/impact/row placement, cleanup, wiring.');
