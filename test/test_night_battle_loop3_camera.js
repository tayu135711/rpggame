// test_night_battle_loop3_camera.js — 夜間バグ探し第3周(カメラ)
// 2026/12/15 点検で見つけた不具合を、箱の頂点の透視投影(NDC)で固定する。
//  1. 全体攻撃の着弾で敵4体の端が切れる(協力の前列ではカメラ平面の後ろに入る)
//  2. 横カットが横の広がり・巨大対象を見ておらず切れる
//  3. 列カットが縦の収まりを見ておらず、協力の後列・遮蔽回避後の足元が切れる
//  4. リサイズでアスペクトが1を跨ぐと、カット終了時に古い基準FOVへ戻る
// PC 1280x720 とスマホ横 740x360 の両方で、ブレンド完了後(t=0.75)と
// 終点(t=1)で全頂点が |NDC| <= 0.98 に収まることを見る。
// 着弾はブレンド無しなので t=0 と画角キック最大付近(t=0.25)も見る。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const cameraSrc = read('js/battle-camera.ts');
const start = cameraSrc.indexOf('/* ---------------------------------------------------------\n   技のカット割り');
const endMarker = 'window.cineProfileFor = cineProfileFor;';
const block = cameraSrc.slice(start, cameraSrc.indexOf(endMarker) + endMarker.length);
assert(start >= 0 && block.length > 1000, 'カット割りの部分を取り出せる');

function makeCtx(aspect) {
  const context = { console, performance, setTimeout, Math };
  context.window = context;
  context.self = context;
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), context, { filename: 'three' });
  const THREE = context.THREE;
  context.battleCameraCurrentPos = new THREE.Vector3(0, 2.5, 4.6);
  context.battleCameraCurrentLook = new THREE.Vector3(0, 1, -1.2);
  context.battleNow = () => 1000;
  context.triggerHitStop = () => {};
  context.triggerCameraShake = () => {};
  context.document = { getElementById: () => null, createElement: () => ({}) };
  context.battleCamera = new THREE.PerspectiveCamera(42, aspect, 0.1, 100);
  context.getFlashScale = () => 1;
  const out = transformSync('cine-block.ts', block);
  if (out.errors.length) throw new Error(out.errors.map((e) => e.message).join('\n'));
  vm.runInContext(out.code, context, { filename: 'cine-block' });
  return { context, THREE };
}

function model(THREE, x, z, h = 1.4, w = 1.0, d) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d === undefined ? w : d), new THREE.MeshBasicMaterial());
  m.position.y = h / 2;
  g.add(m);
  g.position.set(x, 0, z);
  g.updateMatrixWorld(true);
  return g;
}

function corners(THREE, models) {
  const pts = [];
  for (const m of models) {
    const b = new THREE.Box3().setFromObject(m);
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
      pts.push(new THREE.Vector3(x, y, z));
    }
  }
  return pts;
}

// 指定時刻の姿勢で全頂点を投影し、最大 |NDC| とカメラ平面後ろの頂点数を返す
function measure(THREE, context, models, frac) {
  const shot = vm.runInContext('cine.shot', context);
  assert(shot, 'カットが始まっている');
  context.cineComputePose(1000 + shot.dur * frac);
  const p = vm.runInContext('cinePos', context);
  const l = vm.runInContext('cineLook', context);
  const tilt = vm.runInContext('cineTiltNow', context);
  const cam = context.battleCamera;
  cam.position.copy(p);
  cam.up.set(Math.sin(tilt), Math.cos(tilt), 0);
  cam.lookAt(l);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  let mx = 0, my = 0, behind = 0;
  for (const pt of corners(THREE, models)) {
    const v = pt.clone().project(cam);
    const view = pt.clone().applyMatrix4(cam.matrixWorldInverse);
    if (view.z >= -0.1) behind++;
    mx = Math.max(mx, Math.abs(v.x));
    my = Math.max(my, Math.abs(v.y));
  }
  return { mx, my, behind, fov: cam.fov, pos: p.clone() };
}

function assertFits(THREE, context, models, label, fracs = [0.75, 1]) {
  for (const frac of fracs) {
    const r = measure(THREE, context, models, frac);
    assert(r.behind === 0, `${label} t=${frac}: カメラ平面の後ろに頂点が入らない(behind=${r.behind})`);
    assert(r.mx <= 0.98, `${label} t=${frac}: 横が収まる(|NDCx|=${r.mx.toFixed(2)} fov=${r.fov.toFixed(1)})`);
    assert(r.my <= 0.98, `${label} t=${frac}: 縦が収まる(|NDCy|=${r.my.toFixed(2)} fov=${r.fov.toFixed(1)})`);
  }
  context.cineEnd(true);
}

const ASPECTS = [['PC1280x720', 1280 / 720], ['スマホ横740x360', 740 / 360]];
const ENEMY4 = [[-2.4, -3.0], [-0.8, -3.8], [0.8, -3.8], [2.4, -3.0]];

for (const [label, aspect] of ASPECTS) {
  // 1. 全体攻撃の着弾: 敵4体(半幅0.5)。横ずらし±0.22の名前と0の名前、
  //    通常の味方列・協力の前列(baseZ=-1.0)・後列(baseZ=0.4)
  for (const name of ['あなた', 'c']) {
    for (const baseZ of [-0.1, -1.0, 0.4]) {
      const { context, THREE } = makeCtx(aspect);
      const foes = ENEMY4.map(([x, z]) => model(THREE, x, z, 1.4, 1.0));
      const caster = model(THREE, 0, baseZ, 1.1, 0.7);
      caster.userData.baseZ = baseZ;
      context.allyModels = [caster];
      context.enemyBattleModels = foes;
      context.cineCut('impact', { name, motion: 'normal', caster, targets: foes, power: 1.5 });
      assertFits(THREE, context, foes, `${label} 着弾・敵4体 ${name} baseZ=${baseZ}`, [0, 0.25, 0.5, 0.75, 1]);
    }
  }
  // 協力16体: 前列・後列の術者でも、味方全員が回避箱になる状態で収まる
  for (const idx of [0, 15]) {
    const { context, THREE } = makeCtx(aspect);
    const allies = [];
    const rc = 8, sp = Math.min(1.05, 6.4 / rc);
    for (let i = 0; i < 16; i++) {
      const row = i < rc ? 0 : 1, col = row === 0 ? i : i - rc;
      const m = model(THREE, (col - (rc - 1) / 2) * sp + (row === 0 ? sp / 2 : 0),
        -0.1 + (row === 0 ? -0.9 : 0.5), 1.1 * 0.78, 0.7 * 0.78);
      m.userData.baseZ = m.position.z;
      allies.push(m);
    }
    const foes = ENEMY4.map(([x, z]) => model(THREE, x, z, 1.4, 1.0));
    context.allyModels = allies;
    context.enemyBattleModels = foes;
    context.cineCut('impact', { name: 'あなた', motion: 'normal', caster: allies[idx], targets: foes, power: 1 });
    assertFits(THREE, context, foes, `${label} 着弾・協力16体 術者${idx}`, [0, 0.25, 1]);
  }

  // 2. 横カット: 端同士(左端の味方→右端の敵、その逆)、巨大対象が相手/術者
  for (const [casterX, targetX] of [[-1.58, 2.4], [1.58, -2.4]]) {
    for (const name of ['あなた', 'タケオ']) {
      const { context, THREE } = makeCtx(aspect);
      const caster = model(THREE, casterX, -0.1, 1.1, 0.7);
      const target = model(THREE, targetX, -3.0, 1.4, 1.0);
      context.allyModels = [caster];
      context.enemyBattleModels = [target];
      context.cineCut('side', { name, motion: 'normal', caster, target });
      assertFits(THREE, context, [caster, target], `${label} 横・端同士 ${casterX}->${targetX} ${name}`);
    }
  }
  for (const [bl, h, w, d] of [['おにぎりロード級', 4.3, 7.6, 3.0], ['龍級', 3.4, 4.6, 2.5]]) {
    for (const name of ['あなた', 'タケオ']) {
      {
        const { context, THREE } = makeCtx(aspect);
        const caster = model(THREE, 0, -0.1, 1.1, 0.7);
        const target = model(THREE, 0, -2.9, h, w, d);
        context.allyModels = [caster];
        context.enemyBattleModels = [target];
        context.cineCut('side', { name, motion: 'normal', caster, target });
        assertFits(THREE, context, [caster, target], `${label} 横・${bl}が相手 ${name}`);
      }
      {
        const { context, THREE } = makeCtx(aspect);
        const caster = model(THREE, 0, -2.9, h, w, d);
        const target = model(THREE, 0, -0.1, 1.1, 0.7);
        context.allyModels = [target];
        context.enemyBattleModels = [caster];
        context.cineCut('side', { name, motion: 'normal', caster, target });
        assertFits(THREE, context, [caster, target], `${label} 横・${bl}が術者 ${name}`);
      }
    }
  }

  // 3. 列カット: 味方4体(ボス単体相手・遮蔽回避後)と協力9/16体
  for (const n of [4, 9, 16]) {
    const { context, THREE } = makeCtx(aspect);
    const allies = [];
    if (n < 7) {
      const sp = Math.min(1.05, 4.6 / n);
      for (let i = 0; i < n; i++) allies.push(model(THREE, (i - (n - 1) / 2) * sp, -0.1, 1.1, 0.7));
    } else {
      const rc = Math.ceil(n / 2), sp = Math.min(1.05, 6.4 / rc), cs = n > 12 ? 0.78 : 0.88;
      for (let i = 0; i < n; i++) {
        const row = i < rc ? 0 : 1, col = row === 0 ? i : i - rc, inRow = row === 0 ? rc : n - rc;
        allies.push(model(THREE, (col - (inRow - 1) / 2) * sp + (row === 0 ? sp / 2 : 0),
          -0.1 + (row === 0 ? -0.9 : 0.5), 1.1 * cs, 0.7 * cs));
      }
    }
    const boss = model(THREE, 0, -2.9, 2.35, 2.15, 2.15);
    context.allyModels = allies;
    context.enemyBattleModels = [boss];
    context.cineCut('row', { name: 'チョコドロップ', motion: 'normal', targets: allies, soft: true });
    assertFits(THREE, context, allies, `${label} 列・味方${n}体 vs ボス`);
  }
}

// 通常対象の構図は変えない: 横カット(通常の味方→通常の敵)の終点は従来どおり
{
  const { context, THREE } = makeCtx(1280 / 720);
  const caster = model(THREE, 0, -0.1, 1.1, 0.7);
  const target = model(THREE, 0, -2.9, 1.6, 1.2);
  context.allyModels = [caster];
  context.enemyBattleModels = [target];
  context.cineCut('side', { name: 'あなた', motion: 'normal', caster, target });
  const r = measure(THREE, context, [caster, target], 1);
  assert(Math.abs(r.pos.x - 4.11) < 0.05 && Math.abs(r.pos.y - 1.55) < 0.05 && Math.abs(r.pos.z - (-0.45)) < 0.05,
    `通常の横カットの終点位置は従来どおり (${r.pos.x.toFixed(2)},${r.pos.y.toFixed(2)},${r.pos.z.toFixed(2)})`);
  assert(Math.abs(r.fov - 42) < 0.5, `通常の横カットの終点画角は従来どおり (${r.fov.toFixed(1)})`);
  context.cineEnd(true);
}

// 4. リサイズ時の基準FOV復帰: カット中に基準が変わったら新しい基準へ戻る
{
  const { context, THREE } = makeCtx(1280 / 720);
  const ally = model(THREE, 0, 0, 0.9, 0.5);
  // 横画面(基準42)でカット開始 → 縦画面(基準70)へリサイズ → 終了で70へ戻る
  context.battleCamera.fov = 42;
  context.cineCut('face', { name: 'あなた', motion: 'normal', caster: ally });
  context.cineComputePose(1000 + 5000);
  context.cineNoteBaseFov(70, 42);
  context.cineEnd(true);
  assert.strictEqual(context.battleCamera.fov, 70, 'カット中に縦画面へ変わったら新しい基準FOVへ戻る');
  // 逆向き: 縦画面(基準70)で開始 → 横画面(基準42)へ → 42へ戻る
  context.battleCamera.fov = 70;
  context.cineCut('face', { name: 'あなた', motion: 'normal', caster: ally });
  context.cineComputePose(1000 + 5000);
  context.cineNoteBaseFov(42, 70);
  context.cineEnd(true);
  assert.strictEqual(context.battleCamera.fov, 42, 'カット中に横画面へ変わったら新しい基準FOVへ戻る');
  // 余韻(ゆっくり戻る途中)でリサイズしても戻り先が差し替わる
  context.battleCamera.fov = 42;
  context.cineCut('face', { name: 'あなた', motion: 'normal', caster: ally });
  context.cineComputePose(1000 + 5000);
  context.cineEnd();
  context.cineNoteBaseFov(70, 42);
  context.cineUpdateRelease(1000 + 5000);
  assert(Math.abs(context.battleCamera.fov - 70) < 1e-6, '余韻中のリサイズでも新しい基準FOVへ戻る');
  context.cineEnd(true);
  // FOVパンチ適用中のリサイズ: パンチ分を保って土台だけ移る
  context.battleCamera.fov = 45;
  vm.runInContext('camFovPunchApplied = 3', context);
  context.cineNoteBaseFov(70, 42);
  assert.strictEqual(context.battleCamera.fov, 73, 'パンチ中はパンチ分を保って基準だけ差し替わる');
  vm.runInContext('camFovPunchApplied = 0', context);
  // battle-scene.ts のリサイズが新しい基準をカメラ側へ伝えている
  assert(read('js/battle-scene.ts').includes('cineNoteBaseFov(nextBaseFov, battleBaseFovApplied)'),
    'resizeBattleCanvas が cineNoteBaseFov を呼ぶ');
}

console.log('Night battle loop3 camera tests passed: impact/side/row framing fits, base FOV resize.');
