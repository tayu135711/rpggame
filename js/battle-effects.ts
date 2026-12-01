declare function showCoopBanner(title: string, sub: string, color: string): void;
declare function ensureCoopAnimeFx(color: string, element?: string): HTMLElement | null;
declare function pulseCoopAnimeFx(color: string, finisher?: boolean): void;
declare function removeCoopBanner(): void;
declare function removeCoopAnimeFx(): void;

/* =========================================================
   battle-effects.js — バトル: 属性エフェクト・入場演出・攻撃モーション
   (旧 battle.js を分割 / 2026/08/03 リファクタ)
   内容: 属性ごとの攻撃エフェクト, 入場ズームイン演出, 各キャラの攻撃モーション定義
   依存: battle-scene.js, battle-camera.js
   読み込み順: battle-scene.js → battle-camera.js → battle-effects.js → ...
========================================================= */

/* ---------------------------------------------------------
   属性エフェクト (2026/07/25 追加)
--------------------------------------------------------- */
const ELEMENT_EFFECT_COLORS: Record<string, number> = {
  fire: 0xff5522, water: 0x3fa8ff, nature: 0x4fae4f, dark: 0x8a3fe0, light: 0xffe066,
};

/* 総攻撃は同じ形の粒子を短時間に大量生成するため、形状だけは属性ごとに共有する。
 * Materialは演出ごとに透明度を変えるので共有せず、演出終了時に破棄する。
 * これで1演出あたりのGeometry生成数を「粒子数個」から「属性ごとに1個」へ抑える。 */
const elementParticleGeometryCache: Record<string, any> = {};
function getElementParticleGeometry(element: string): any {
  if (elementParticleGeometryCache[element]) return elementParticleGeometryCache[element];
  let geo: any;
  if (element === 'fire')        geo = new THREE.ConeGeometry(0.08, 0.26, 6);
  else if (element === 'water')  geo = new THREE.SphereGeometry(0.07, 6, 6);
  else if (element === 'nature') geo = new THREE.BoxGeometry(0.15, 0.15, 0.025);
  else if (element === 'dark')   geo = new THREE.OctahedronGeometry(0.1);
  else                           geo = new THREE.SphereGeometry(0.07, 6, 6);
  elementParticleGeometryCache[element] = geo;
  return geo;
}

function disposeElementParticleGroup(group: BattleObject3DLike, material: any): void {
  const bScene = window.battleScene;
  try { if (bScene) bScene.remove(group); } catch (e) {}
  // GeometryはキャッシュしているためdisposeModel(group)を呼ばない。
  try { if (material && typeof material.dispose === 'function') material.dispose(); } catch (e) {}
}

/** 戦闘途中終了(リタイア・全滅・次の戦闘への遷移)でも残さないための一時演出印。 */
function markBattleTransient(node: BattleObject3DLike, keepGeometry: boolean = false): BattleObject3DLike {
  node.userData = node.userData || {};
  node.userData.battleTransient = true;
  node.userData.keepTransientGeometry = keepGeometry;
  return node;
}

function disposeBattleTransientNode(node: BattleObject3DLike): void {
  const keepGeometry = !!node.userData?.keepTransientGeometry;
  try { window.battleScene?.remove(node); } catch (e) {}
  try {
    node.traverse((o: any) => {
      if (o.geometry && !keepGeometry && typeof o.geometry.dispose === 'function') o.geometry.dispose();
      if (o.material) {
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => {
          if (m.map && typeof m.map.dispose === 'function') m.map.dispose();
          if (typeof m.dispose === 'function') m.dispose();
        });
      }
    });
  } catch (e) {}
}

function clearBattleTransientEffects(): void {
  const scene = window.battleScene;
  if (scene) {
    scene.children.slice().filter((node: any) => node.userData?.battleTransient)
      .forEach((node: any) => disposeBattleTransientNode(node));
  }
  ['coop-banner', 'coop-anime-fx', 'balanced-nutrition-burst', 'battle-resource-callout'].forEach(id => document.getElementById(id)?.remove());
  ['skill-banner', 'skill-burst', 'skill-cutin', 'boss-entrance-cinematic', 'boss-speech'].forEach(id => {
    document.getElementById(id)?.classList.remove('show', 'active');
  });
  // 会心演出も前の戦闘から持ち越さない。スタンプとキャンバスのパン状態を同時に戻す。
  document.getElementById('crit-stamp')?.classList.remove('show');
  document.getElementById('battle-canvas')?.classList.remove('crit-punch');
  window.battleCinematic = null;
}
window.clearBattleTransientEffects = clearBattleTransientEffects;

/* ---------------------------------------------------------
   Kenney Food Kit の通常総攻撃用ツール
   攻撃の瞬間だけ調理器具を持たせ、装備や次の戦闘へ残さない。
--------------------------------------------------------- */
const KENNEY_ALL_OUT_PROPS = ['cooking-fork.glb', 'cooking-knife.glb', 'cooking-spatula.glb'];
const kenneyAllOutPropCache: Record<string, any | null> = {};
const kenneyAllOutPropLoads: Record<string, Promise<any | null>> = {};

function loadKenneyAllOutProp(file: string): Promise<any | null> {
  if (Object.prototype.hasOwnProperty.call(kenneyAllOutPropCache, file)) return Promise.resolve(kenneyAllOutPropCache[file]);
  if (kenneyAllOutPropLoads[file]) return kenneyAllOutPropLoads[file];
  const loader = (typeof THREE !== 'undefined' && typeof (THREE as any).GLTFLoader === 'function')
    ? new (THREE as any).GLTFLoader() : null;
  if (!loader) { kenneyAllOutPropCache[file] = null; return Promise.resolve(null); }
  kenneyAllOutPropLoads[file] = new Promise((resolve) => {
    loader.load(`images/models/battle/${file}`, (result: any) => {
      const source = result?.scene || result?.scenes?.[0] || null;
      kenneyAllOutPropCache[file] = source;
      resolve(source);
    }, undefined, () => { kenneyAllOutPropCache[file] = null; resolve(null); });
  });
  return kenneyAllOutPropLoads[file];
}

function preloadKenneyAllOutProps(): Promise<void> {
  return Promise.all(KENNEY_ALL_OUT_PROPS.map((file) => loadKenneyAllOutProp(file))).then(() => undefined);
}

function attachKenneyAllOutProp(model: BattleObject3DLike, fighterIndex: number): BattleObject3DLike | null {
  const file: string = KENNEY_ALL_OUT_PROPS[fighterIndex % KENNEY_ALL_OUT_PROPS.length] ?? 'cooking-fork.glb';
  const source = kenneyAllOutPropCache[file];
  if (!model || !source || typeof source.clone !== 'function') return null;
  const prop = source.clone(true) as BattleObject3DLike;
  prop.userData = prop.userData || {};
  prop.userData.battleTransient = true;
  prop.scale?.set?.(0.32, 0.32, 0.32);
  prop.position?.set?.(0.28, 0.72, -0.28);
  if (prop.rotation) { prop.rotation.x = -0.35; prop.rotation.y = 0.15; prop.rotation.z = -0.55; }
  model.add?.(prop);
  return prop;
}

function removeKenneyAllOutProp(model: BattleObject3DLike, prop: BattleObject3DLike | null): void {
  if (!model || !prop) return;
  try { (model as any).remove?.(prop); } catch (e) { /* noop */ }
}

window.preloadKenneyAllOutProps = preloadKenneyAllOutProps;
window.attachKenneyAllOutProp = attachKenneyAllOutProp;
window.removeKenneyAllOutProp = removeKenneyAllOutProp;

/* ---------------------------------------------------------
   イージング関数 (2026/09/11 追加)
   これまで各演出が「t/duration」の生の線形補間(リニア)をそのまま座標・回転に
   使っていたため、動きの緩急(タメ・スナップ感)が無く「のっぺり」と見える一因に
   なっていた。作画原則(アニメーションの12原則)でいう「Slow In / Slow Out」を
   安価に足すための共有ヘルパー。spawnUltimateWeaponFX から使用を開始し、今後の
   新規演出もここに乗せていく想定。
--------------------------------------------------------- */
/** ゆっくり始まり、後半一気に加速する(振りかぶり・タメに向く) */
function easeInCubic(t: number): number { return t * t * t; }
/** 一気に加速し、後半でゆっくり止まる(打撃の減速・着地に向く) */
function easeOutCubic(t: number): number { return 1 - Math.pow(1 - t, 3); }
/** 目標値を少しだけ通り越してから戻る、跳ね返るような着地(オーバーシュート) */
function easeOutBack(t: number): number {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/** spawnElementEffect / spawnHealEffect / spawnReviveEffect で共有する演出オプション。
 * THREE本体はany宣言のため中身の値(色・座標等)はanyのままだが、opts自体の形は
 * 呼び出し側の実際の使い方(skill/offsetY/color)に合わせて固定した。 */
interface EffectSpawnOpts {
  skill?: boolean;
  offsetY?: number;
  color?: number;
}

/**
 * 回復した対象の足元に白いリングを表示する共通演出。
 * 対象自身の子にすることで、戦闘・フィールドのどちらでも座標系を
 * 個別に意識せず、移動中のキャラクターにも追従できるようにする。
 */
/** 敵の攻撃開始時に足元へ赤い危険予兆リングを収束させる */
function spawnEnemyWarningRingFX(enemyMesh: BattleObject3DLike): void {
  const bScene = window.battleScene;
  if (!enemyMesh || !bScene || typeof THREE === 'undefined') return;
  const group: any = markBattleTransient(new THREE.Group());
  const ringGeo = new THREE.RingGeometry(0.55, 0.72, 28);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xff3b52, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);
  group.position.set(enemyMesh.position.x, 0.04, enemyMesh.position.z);
  bScene.add(group);
  const start = battleNow();
  const dur = 260;
  function tickWarn(): void {
    const t = Math.min(1, (battleNow() - start) / dur);
    const ease = 1 - Math.pow(1 - t, 2);
    const sc = 1.45 - ease * 0.65;
    group.scale.set(sc, 1, sc);
    ringMat.opacity = 0.9 * (1 - Math.pow(t, 2));
    if (t < 1 && window.battleState) {
      requestAnimationFrame(tickWarn);
    } else {
      bScene.remove(group);
      ringGeo.dispose();
      ringMat.dispose();
    }
  }
  requestAnimationFrame(tickWarn);
}
(window as any).spawnEnemyWarningRingFX = spawnEnemyWarningRingFX;

/** 選択中味方の足元に表示する光のターンリング */
let commandTurnRing: any = null;
function updateCommandTurnRing(activeAllyMesh: BattleObject3DLike | null): void {
  const bScene = window.battleScene;
  if (!bScene || typeof THREE === 'undefined') return;
  if (!activeAllyMesh || !window.battleState) {
    if (commandTurnRing) commandTurnRing.visible = false;
    return;
  }
  if (!commandTurnRing || !commandTurnRing.parent) {
    const grp: any = markBattleTransient(new THREE.Group());
    const ringGeo = new THREE.RingGeometry(0.46, 0.56, 32);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x6be8ff, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    const innerGeo = new THREE.RingGeometry(0.32, 0.36, 24, 1, 0, Math.PI * 1.4);
    const innerMat = new THREE.MeshBasicMaterial({ color: 0xffe47a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.01;
    grp.add(ring);
    grp.add(inner);
    grp.userData.ringMat = ringMat;
    grp.userData.inner = inner;
    bScene.add(grp);
    commandTurnRing = grp;
  }
  const t = battleNow() * 0.0024;
  commandTurnRing.visible = true;
  commandTurnRing.position.set(activeAllyMesh.position.x, 0.03, activeAllyMesh.position.z);
  const pulse = 1 + Math.sin(t * 2.0) * 0.06;
  commandTurnRing.scale.set(pulse, 1, pulse);
  if (commandTurnRing.userData.inner) {
    commandTurnRing.userData.inner.rotation.z = t * 1.6;
  }
}

/** 特技フィニッシュ時の光の柱バースト */
function spawnFinishPillarFX(targetMesh: BattleObject3DLike, element: string = 'light'): void {
  const bScene = window.battleScene;
  if (!targetMesh || !bScene || typeof THREE === 'undefined') return;
  const color = ELEMENT_EFFECT_COLORS[element] || 0xffffff;
  const group: any = markBattleTransient(new THREE.Group());
  const cylGeo = new THREE.CylinderGeometry(0.35, 0.62, 4.8, 16, 1, true);
  const cylMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  const cyl = new THREE.Mesh(cylGeo, cylMat);
  cyl.position.y = 2.4;
  group.add(cyl);

  const coreGeo = new THREE.CylinderGeometry(0.14, 0.24, 5.2, 12, 1, true);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.y = 2.6;
  group.add(core);

  group.position.set(targetMesh.position.x, 0, targetMesh.position.z);
  bScene.add(group);
  const start = battleNow();
  const dur = 320;
  function tickPillar(): void {
    const t = Math.min(1, (battleNow() - start) / dur);
    const ease = 1 - Math.pow(1 - t, 3);
    group.scale.set(0.75 + ease * 0.65, 0.6 + ease * 0.6, 0.75 + ease * 0.65);
    cylMat.opacity = 0.45 * (1 - t);
    coreMat.opacity = 0.65 * (1 - t);
    if (t < 1 && window.battleState) {
      requestAnimationFrame(tickPillar);
    } else {
      bScene.remove(group);
      cylGeo.dispose(); cylMat.dispose();
      coreGeo.dispose(); coreMat.dispose();
    }
  }
  requestAnimationFrame(tickPillar);
}
(window as any).spawnFinishPillarFX = spawnFinishPillarFX;

/** ダッシュ踏み込み時のスピード粒子トレイル */
function spawnDashTrailFX(mesh: BattleObject3DLike): void {
  const bScene = window.battleScene;
  if (!mesh || !bScene || typeof THREE === 'undefined') return;
  const density = (typeof window.getEffectDensity === 'function') ? window.getEffectDensity() : 1;
  const count = Math.max(3, Math.round(6 * density));
  const group: any = markBattleTransient(new THREE.Group());
  const geo = new THREE.SphereGeometry(0.06, 6, 6);
  const particles: { m: any; mat: any; vx: number; vy: number; vz: number; sx: number; sy: number; sz: number }[] = [];
  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false });
    const p = new THREE.Mesh(geo, mat);
    const sx = mesh.position.x + (Math.random() - 0.5) * 0.45;
    const sy = 0.22 + Math.random() * 0.65;
    const sz = mesh.position.z + 0.15;
    p.position.set(sx, sy, sz);
    p.scale.set(0.6, 0.6, 2.2);
    group.add(p);
    particles.push({ m: p, mat, vx: (Math.random() - 0.5) * 0.6, vy: 0.15 + Math.random() * 0.35, vz: 1.4 + Math.random() * 1.1, sx, sy, sz });
  }
  bScene.add(group);
  const start = battleNow();
  const dur = 240;
  function tickDash(): void {
    const t = Math.min(1, (battleNow() - start) / dur);
    const ease = 1 - Math.pow(1 - t, 2);
    particles.forEach((pt) => {
      pt.m.position.set(pt.sx + pt.vx * ease, pt.sy + pt.vy * ease, pt.sz + pt.vz * ease);
      pt.mat.opacity = 0.85 * (1 - t);
    });
    if (t < 1 && window.battleState) {
      requestAnimationFrame(tickDash);
    } else {
      bScene.remove(group);
      particles.forEach((pt) => pt.mat.dispose());
      geo.dispose();
    }
  }
  requestAnimationFrame(tickDash);
}

/** 被弾時にモデルのマテリアルを一瞬だけ白く発光させるヒットフラッシュ */
function triggerHitEmissiveFlash(mesh: BattleObject3DLike, big: boolean = false): void {
  if (!mesh || typeof (mesh as any).traverse !== 'function' || typeof THREE === 'undefined') return;
  const targets: { mat: any; origHex: number }[] = [];
  (mesh as any).traverse((child: any) => {
    if (!child || !child.isMesh || !child.material) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    mats.forEach((mat: any) => {
      if (!mat || !mat.emissive || typeof mat.emissive.getHex !== 'function') return;
      if (mat.userData && typeof mat.userData._origEmissiveHex !== 'number') {
        mat.userData._origEmissiveHex = mat.emissive.getHex();
      } else if (!mat.userData) {
        mat.userData = { _origEmissiveHex: mat.emissive.getHex() };
      }
      targets.push({ mat, origHex: mat.userData._origEmissiveHex });
    });
  });
  if (targets.length === 0) return;
  const flashHex = big ? 0xffe89e : 0xffffff;
  const start = battleNow();
  const dur = big ? 110 : 75;
  function tickFlash(): void {
    const t = Math.min(1, (battleNow() - start) / dur);
    if (t < 1 && window.battleState) {
      const blend = 1 - t;
      targets.forEach(({ mat, origHex }) => {
        mat.emissive.setHex(origHex).lerp(new THREE.Color(flashHex), blend * 0.72);
      });
      requestAnimationFrame(tickFlash);
    } else {
      targets.forEach(({ mat, origHex }) => {
        mat.emissive.setHex(origHex);
      });
    }
  }
  requestAnimationFrame(tickFlash);
}

/** 3D斬撃・打撃アーク軌跡 */
function spawnSlashArcFX(targetMesh: BattleObject3DLike, element: string = 'light', opts: { angle?: number; scale?: number } = {}): void {
  const bScene = window.battleScene;
  if (!targetMesh || !bScene || typeof THREE === 'undefined') return;
  const color = ELEMENT_EFFECT_COLORS[element] || 0xffffff;
  const group: any = markBattleTransient(new THREE.Group());
  const box = new THREE.Box3().setFromObject(targetMesh);
  const cy = box.isEmpty() ? 0.9 : (box.min.y + box.max.y) * 0.52;
  const radius = box.isEmpty() ? 0.85 : Math.max(0.7, (box.max.y - box.min.y) * 0.58) * (opts.scale || 1.0);

  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const arcGeo = new THREE.RingGeometry(radius * 0.68, radius * 1.05, 24, 1, 0, Math.PI * 0.85);
  const arcMesh = new THREE.Mesh(arcGeo, mat);
  group.add(arcMesh);

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const coreGeo = new THREE.RingGeometry(radius * 0.82, radius * 0.96, 24, 1, 0.08, Math.PI * 0.72);
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  group.add(coreMesh);

  group.position.set(targetMesh.position.x, cy, targetMesh.position.z + 0.35);
  const baseTilt = opts.angle !== undefined ? opts.angle : (Math.random() - 0.5) * 1.3;
  group.rotation.set(0.18, 0, baseTilt);
  bScene.add(group);

  const start = battleNow();
  const dur = 240;
  function tickSlash(): void {
    const t = Math.min(1, (battleNow() - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    group.rotation.z = baseTilt + eased * 1.15;
    const sc = 0.72 + eased * 0.58;
    group.scale.set(sc, sc, sc);
    const alpha = Math.max(0, 1 - Math.pow(t, 1.6));
    mat.opacity = 0.92 * alpha;
    coreMat.opacity = 0.95 * alpha;
    if (t < 1 && window.battleState) {
      requestAnimationFrame(tickSlash);
    } else {
      bScene.remove(group);
      arcGeo.dispose();
      coreGeo.dispose();
      mat.dispose();
      coreMat.dispose();
    }
  }
  requestAnimationFrame(tickSlash);
}
(window as any).spawnSlashArcFX = spawnSlashArcFX;

function spawnWhiteHealRing(targetMesh: BattleObject3DLike): void {
  if (!targetMesh) return;
  const ring: BattleObject3DLike = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.38, 32),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.04, 0);
  targetMesh.add(ring);

  const start = performance.now();
  const duration = 850;
  (function animateWhiteHealRing() {
    const t = (performance.now() - start) / duration;
    if (t >= 1) {
      try {
        targetMesh.remove(ring);
        ring.geometry?.dispose?.();
        ring.material?.dispose?.();
      } catch (e) {}
      return;
    }
    const eased = 1 - Math.pow(1 - t, 2);
    ring.scale.setScalar(1 + eased * 1.9);
    ring.material.opacity = 0.9 * (1 - t);
    requestAnimationFrame(animateWhiteHealRing);
  })();
}

function spawnElementEffect(targetMesh: BattleObject3DLike, element: string, opts: EffectSpawnOpts = {}): void {
  if (!targetMesh || !element) return;
  // 2026/10/20 追加: 技の属性ごとの音(連携攻撃・フォーク中は専用の音を鳴らすので重ねない)
  if (opts.skill && typeof SFX !== 'undefined' && typeof SFX.elementCast === 'function' && !(window.battleCinematic && window.battleCinematic.active)) SFX.elementCast(element);
  const color = ELEMENT_EFFECT_COLORS[element] || 0xffffff;
  const group: BattleObject3DLike = markBattleTransient(new THREE.Group(), true);
  const skillBoost = opts.skill ? 1.8 : 1.0;
  const count = opts.skill ? (element === 'nature' ? 18 : element === 'water' ? 22 : 18)
                          : (element === 'nature' ? 9 : element === 'water' ? 12 : 10);
  const particleGeo = getElementParticleGeometry(element);
  const particleMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });

  for (let i = 0; i < count; i++) {
    // THREE本体がany宣言のため、各Geometryコンストラクタの戻り値には型が無く、
    // ここだけは@types/three無しでは実型を与えられない(意図的に残しているany)。
    const p: BattleObject3DLike = new THREE.Mesh(particleGeo, particleMat);
    const randomScale = (0.62 + Math.random() * 0.48) * skillBoost;
    p.scale.setScalar(randomScale);
    const angle  = Math.random() * Math.PI * 2;
    const radius = Math.random() * (0.45 * skillBoost);
    p.position.set(Math.cos(angle) * radius, Math.random() * (0.4 * skillBoost), Math.sin(angle) * radius * 0.4);
    p.userData.vel = {
      x: Math.cos(angle) * (0.3 + Math.random() * 0.3) * (0.9 + 0.4 * skillBoost),
      y: (1.1 + Math.random() * 0.9) * (0.9 + 0.4 * skillBoost),
      z: Math.sin(angle) * (0.2 + Math.random() * 0.2) * (0.9 + 0.4 * skillBoost),
    };
    group.add(p);
  }

  group.position.copy(targetMesh.position);
  group.position.y += opts.offsetY || 0.15;
  const bScene = window.battleScene;
  if (bScene) bScene.add(group);

  // スキル演出用の追加エフェクト: 火なら火球の余韻、海なら波のリング
  if (opts.skill && bScene) {
    const disposeFn = window.disposeModel;
    if (element === 'fire') {
      const ringGeo = new THREE.RingGeometry(0.2, 0.4, 32);
      const ringMat = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
      const ring: BattleObject3DLike = markBattleTransient(new THREE.Mesh(ringGeo, ringMat));
      ring.rotation.x = -Math.PI / 2;
      ring.position.copy(targetMesh.position);
      ring.position.y += 0.06;
      bScene.add(ring);
      const ringStart = battleNow();
      (function animateRing() {
        const rt = (battleNow() - ringStart) / 420;
        if (rt >= 1) { try { bScene.remove(ring); if (disposeFn) disposeFn(ring); } catch (e) {} ; return; }
        ring.scale.set(1 + rt * 1.6, 1 + rt * 1.6, 1);
        ring.material.opacity = 0.45 * (1 - rt);
        requestAnimationFrame(animateRing);
      })();
    } else if (element === 'water') {
      const rippleGeo = new THREE.RingGeometry(0.08, 0.2, 32);
      const rippleMat = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.42, side: THREE.DoubleSide });
      const ripple: BattleObject3DLike = markBattleTransient(new THREE.Mesh(rippleGeo, rippleMat));
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.copy(targetMesh.position);
      ripple.position.y += 0.02;
      bScene.add(ripple);
      const rStart = battleNow();
      (function animateRipple() {
        const rt = (battleNow() - rStart) / 520;
        if (rt >= 1) { try { bScene.remove(ripple); if (disposeFn) disposeFn(ripple); } catch (e) {} ; return; }
        ripple.scale.set(1 + rt * 2.4, 1 + rt * 2.4, 1);
        ripple.material.opacity = 0.42 * (1 - rt);
        requestAnimationFrame(animateRipple);
      })();
    } else if (element === 'nature') {
      const vineGroup: BattleObject3DLike = markBattleTransient(new THREE.Group());
      for (let i = 0; i < 2; i++) {
        const ringGeo = new THREE.TorusGeometry(0.28, 0.018, 6, 24);
        const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 2 + (i === 0 ? 0.35 : -0.35);
        vineGroup.add(ring);
      }
      vineGroup.position.copy(targetMesh.position);
      vineGroup.position.y += 0.35;
      bScene.add(vineGroup);
      const vStart = battleNow();
      (function animateVine() {
        const vt = (battleNow() - vStart) / 620;
        if (vt >= 1) { try { bScene.remove(vineGroup); if (disposeFn) disposeFn(vineGroup); } catch (e) {} ; return; }
        vineGroup.children[0]!.rotation.z += 0.22;
        vineGroup.children[1]!.rotation.z -= 0.22;
        vineGroup.scale.setScalar(1 + vt * 0.5);
        vineGroup.children.forEach((r) => { r.material.opacity = 0.75 * (1 - vt); });
        requestAnimationFrame(animateVine);
      })();
    } else if (element === 'dark') {
      // ワイヤーフレームだけでは線の網に見えて、闇の塊としての存在感が弱い。
      // 半透明の核と、角度の違う輪郭リングを重ねて「中身のある球」にする。
      const voidOrb = markBattleTransient(new THREE.Group());
      const coreMat = new THREE.MeshBasicMaterial({ color: 0x090313, transparent: true, opacity: 0.78 });
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), coreMat);
      const rimMats: any[] = [];
      voidOrb.add(core);
      for (let i = 0; i < 3; i++) {
        const rimMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.62, side: THREE.DoubleSide });
        rimMats.push(rimMat);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.43 + i * 0.035, 0.026, 6, 24), rimMat);
        rim.rotation.set(i * 0.72, i * 1.05, i * 0.38);
        voidOrb.add(rim);
      }
      voidOrb.position.copy(targetMesh.position);
      voidOrb.position.y += 0.3;
      bScene.add(voidOrb);
      const dStart = battleNow();
      (function animateVoid() {
        const dt = (battleNow() - dStart) / 560;
        if (dt >= 1) { try { bScene.remove(voidOrb); if (disposeFn) disposeFn(voidOrb); } catch (e) {} ; return; }
        const s = 1.4 - dt * 1.1;
        voidOrb.scale.setScalar(Math.max(0.05, s));
        voidOrb.rotation.y += 0.25;
        coreMat.opacity = 0.78 * (1 - dt);
        rimMats.forEach((rimMat, i) => { rimMat.opacity = (0.62 - i * 0.08) * (1 - dt); });
        requestAnimationFrame(animateVoid);
      })();
    } else if (element === 'light') {
      const rayGroup: BattleObject3DLike = markBattleTransient(new THREE.Group());
      for (let i = 0; i < 4; i++) {
        const rayGeo = new THREE.PlaneGeometry(0.06, 0.9);
        const rayMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
        const ray = new THREE.Mesh(rayGeo, rayMat);
        ray.rotation.z = (Math.PI / 4) * i;
        rayGroup.add(ray);
      }
      rayGroup.position.copy(targetMesh.position);
      rayGroup.position.y += 0.3;
      bScene.add(rayGroup);
      const lStart = battleNow();
      (function animateRay() {
        const lt = (battleNow() - lStart) / 460;
        if (lt >= 1) { try { bScene.remove(rayGroup); if (disposeFn) disposeFn(rayGroup); } catch (e) {} ; return; }
        rayGroup.rotation.z += 0.05;
        rayGroup.scale.setScalar(1 + lt * 0.8);
        rayGroup.children.forEach((r) => { r.material.opacity = 0.55 * (1 - lt); });
        requestAnimationFrame(animateRay);
      })();
    }
  }

  const start    = battleNow();
  const duration = opts.skill ? 720 : 550;
  (function animateEffect() {
    const t = (battleNow() - start) / duration;
    if (t >= 1) { disposeElementParticleGroup(group, particleMat); return; }
    particleMat.opacity = 0.95 * (1 - t);
    group.children.forEach((p) => {
      p.position.x += p.userData.vel.x * 0.016;
      p.position.y += p.userData.vel.y * 0.016;
      p.position.z += p.userData.vel.z * 0.016;
      p.userData.vel.y -= 0.05;
      p.rotation.x += 0.2; p.rotation.y += 0.15;
    });
    requestAnimationFrame(animateEffect);
  })();
}

function spawnHealEffect(mesh: BattleObject3DLike, opts: EffectSpawnOpts = {}): void {
  const bScene = window.battleScene;
  if (!mesh || !bScene) return;
  const color = (typeof opts.color === 'number') ? opts.color : 0x5be07a;
  spawnWhiteHealRing(mesh);
  const group: BattleObject3DLike = markBattleTransient(new THREE.Group());
  const count = 16;
  for (let i = 0; i < count; i++) {
    const p: BattleObject3DLike = new THREE.Mesh(
      new THREE.SphereGeometry(0.035 + Math.random() * 0.02, 6, 6),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })
    );
    const angle  = (i / count) * Math.PI * 2 + Math.random() * 0.3;
    const radius = 0.25 + Math.random() * 0.25;
    p.position.set(Math.cos(angle) * radius, Math.random() * 0.2, Math.sin(angle) * radius * 0.6);
    p.userData.angle  = angle;
    p.userData.radius = radius;
    p.userData.riseSpeed = 0.9 + Math.random() * 0.6;
    group.add(p);
  }
  group.position.copy(mesh.position);
  bScene.add(group);

  const start    = battleNow();
  const duration = 750;
  (function animateHeal() {
    const t = (battleNow() - start) / duration;
    const disposeFn = window.disposeModel;
    if (t >= 1) {
      try { bScene.remove(group); if (disposeFn) disposeFn(group); } catch (e) {}
      return;
    }
    group.children.forEach((p) => {
      p.userData.angle += 0.06;
      p.position.x = Math.cos(p.userData.angle) * p.userData.radius * (1 - t * 0.3);
      p.position.z = Math.sin(p.userData.angle) * p.userData.radius * 0.6 * (1 - t * 0.3);
      p.position.y += p.userData.riseSpeed * 0.016;
      p.material.opacity = 0.9 * (1 - t);
    });
    requestAnimationFrame(animateHeal);
  })();
}

function showBattleResourceCallout(title: string, detail: string, theme: 'heal' | 'revive' | 'mp'): void {
  let el = document.getElementById('battle-resource-callout') as HTMLElement | null;
  if (!el) { el = document.createElement('div'); el.id = 'battle-resource-callout'; document.body.appendChild(el); }
  el.className = `battle-resource-callout ${theme}`;
  el.innerHTML = `<strong>${title}</strong><span>${detail}</span>`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  // 2026/11/26 修正: 生 setTimeout から setBattleTimeout に変更。
  // 戦闘終了時に clearAllBattleTimeouts() で確実に消えるようにする。
  // これにより、戦闘が素早く切り替わっても前の戦闘のポップアップが次の画面で消えることがなくなる。
  const withTimer = showBattleResourceCallout as typeof showBattleResourceCallout & { timer?: ReturnType<typeof setTimeout> };
  clearTimeout(withTimer.timer);
  const setBT = (typeof window.setBattleTimeout === 'function') ? window.setBattleTimeout : setTimeout;
  withTimer.timer = setBT(() => el?.classList.remove('show'), 1500) as ReturnType<typeof setTimeout>;
}

/**
 * ふっかつのくすり使用時の専用モーション (2026/08/03 追加)
 * きずぐすりより派手に: 金色の光の柱が上から降りてきて、粒子も多め・長め。
 */
function spawnReviveEffect(mesh: BattleObject3DLike, opts: EffectSpawnOpts = {}): void {
  const bScene = window.battleScene;
  if (!mesh || !bScene) return;
  spawnHealEffect(mesh, opts); // 足元の粒子演出は共通で使う

  const color = 0xffd24a;
  const beam: BattleObject3DLike = markBattleTransient(new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.35, 1.8, 16, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
  ));
  beam.position.copy(mesh.position);
  beam.position.y += 0.9;
  bScene.add(beam);

  const start    = battleNow();
  const duration = 800;
  (function animateBeam() {
    const t = (battleNow() - start) / duration;
    if (t >= 1) { try { bScene.remove(beam); const disposeFn = window.disposeModel; if (disposeFn) disposeFn(beam); } catch (e) {} ; return; }
    beam.rotation.y += 0.1;
    beam.material.opacity = 0.5 * (1 - t);
    beam.scale.x = beam.scale.z = 1 + t * 0.4;
    requestAnimationFrame(animateBeam);
  })();
}

function spawnSkillChargeEffect(model: BattleObject3DLike, element: string): void {
  const bScene = window.battleScene;
  if (!model || !bScene) return;
  const color = ELEMENT_EFFECT_COLORS[element] || 0xffe066;
  const count = 16;
  const group: BattleObject3DLike = markBattleTransient(new THREE.Group());

  for (let i = 0; i < count; i++) {
    const geo = new THREE.SphereGeometry(0.035 + Math.random() * 0.025, 6, 6);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const p: BattleObject3DLike = new THREE.Mesh(geo, mat);
    const angle  = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const radius = 0.35 + Math.random() * 0.15;
    p.userData.angle  = angle;
    p.userData.radius = radius;
    p.userData.speed  = 4.2 + Math.random() * 2.2;
    p.userData.riseY  = 0.02 + Math.random() * 0.02;
    p.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    group.add(p);
  }

  group.position.copy(model.position);
  bScene.add(group);

  const start    = battleNow();
  const duration = 560;
  (function animateCharge() {
    const t = (battleNow() - start) / duration;
    const disposeFn = window.disposeModel;
    if (t >= 1 || !bScene.children.includes(group)) {
      try { bScene.remove(group); if (disposeFn) disposeFn(group); } catch (e) {}
      return;
    }
    group.children.forEach((p) => {
      p.userData.angle  += p.userData.speed * 0.016;
      p.userData.radius *= 0.965;
      p.position.x = Math.cos(p.userData.angle) * p.userData.radius;
      p.position.z = Math.sin(p.userData.angle) * p.userData.radius;
      p.position.y += p.userData.riseY;
      p.material.opacity = 0.9 * (1 - t);
    });
    requestAnimationFrame(animateCharge);
  })();
}

/** 支援技専用モーション。攻撃モーションを流用せず、役割ごとに姿勢を変える。 */
function triggerSupportSkillMotion(mesh: BattleObject3DLike, role: string = 'buff'): void {
  // 2026/11/12 追加: 主人公の3Dモデルは、回復・補助のとくぎで「うなずく」動きを流す
  if (mesh && mesh.userData && mesh.userData.isBlockyHero && typeof window.playBlockyHeroClip === 'function') {
    window.playBlockyHeroClip(mesh, 'emote-yes');
  }
  if (!mesh) return;
  const start = battleNow();
  const baseY = mesh.position.y;
  const baseX = mesh.position.x;
  const baseZ = mesh.position.z;
  const baseRotY = mesh.rotation.y;
  const baseRot = mesh.rotation.z;
  const duration = role === 'revive' ? 1150 : 900;
  (function animateSupport() {
    const t = Math.min(1, (battleNow() - start) / duration);
    const wave = Math.sin(t * Math.PI);
    if (role === 'buff' || role === 'taunt') {
      const reach = role === 'taunt' ? 0.38 : 0.28;
      mesh.position.x = baseX + Math.sin(t * Math.PI) * 0.06;
      mesh.position.z = baseZ + wave * reach;
      mesh.position.y = baseY + wave * 0.16;
      mesh.rotation.z = baseRot + Math.sin(t * Math.PI * 4) * 0.12 * wave;
    } else if (role === 'heal') {
      mesh.position.z = baseZ + wave * 0.16;
      mesh.position.y = baseY + wave * 0.24;
      mesh.rotation.y += 0.035;
    } else if (role === 'revive') {
      mesh.position.z = baseZ + wave * 0.22;
      mesh.position.y = baseY - Math.sin(t * Math.PI) * 0.08 + wave * 0.12;
      mesh.rotation.y += 0.045;
    } else if (role === 'debuff') {
      // 弱体化は一歩引いてから、敵へ呪いを投げるように左右へ揺れる。
      mesh.position.x = baseX - wave * 0.14;
      mesh.position.z = baseZ - wave * 0.12;
      mesh.position.y = baseY + Math.abs(Math.sin(t * Math.PI * 2)) * 0.05;
      mesh.rotation.z = baseRot - wave * 0.18;
    } else {
      mesh.position.y = baseY + Math.sin(t * Math.PI * 2) * 0.06;
      mesh.rotation.z = baseRot + Math.sin(t * Math.PI * 3) * 0.1;
    }
    if (t >= 1) {
      mesh.position.x = baseX;
      mesh.position.z = baseZ;
      mesh.position.y = baseY;
      mesh.rotation.y = baseRotY;
      mesh.rotation.z = baseRot;
      return;
    }
    requestAnimationFrame(animateSupport);
  })();
}

/** アイテム使用モーション。主人公は右手を上げ、仲間は2回ジャンプする。 */
function triggerItemUseMotion(mesh: BattleObject3DLike, isTrainer: boolean = false): void {
  if (!mesh) return;
  if (isTrainer && mesh.userData?.isBlockyHero && typeof window.playBlockyHeroClip === 'function') {
    // Kenneyモデルの右手を前に上げる「使う」動き。
    window.playBlockyHeroClip(mesh, 'interact-right');
    return;
  }

  // 従来モデルや仲間は、アイテムを掲げる代わりに2段ジャンプで使用を明示する。
  const baseY = mesh.position.y;
  const baseRot = mesh.rotation.z;
  const start = battleNow();
  const duration = 1050;
  (function animateItemUse() {
    if (!mesh || !mesh.position) return;
    const t = Math.min(1, (battleNow() - start) / duration);
    const jump = Math.max(0, Math.sin(t * Math.PI * 4));
    mesh.position.y = baseY + jump * 0.22;
    mesh.rotation.z = baseRot + Math.sin(t * Math.PI * 4) * 0.035;
    if (t >= 1) {
      mesh.position.y = baseY;
      mesh.rotation.z = baseRot;
      return;
    }
    requestAnimationFrame(animateItemUse);
  })();
}

/** 支援技の役割を視覚的に分けるリング演出。 */
function spawnSupportSkillEffect(mesh: BattleObject3DLike, element: string, role: string = 'buff'): void {
  const bScene = window.battleScene;
  if (!mesh || !bScene) return;
  const colors: Record<string, number> = { buff: 0xffd24a, heal: 0x5be0ff, revive: 0xfff0a0, debuff: 0x9a55df, taunt: 0x3a78d8 };
  const color = colors[role] || ELEMENT_EFFECT_COLORS[element] || 0xffffff;
  const group: BattleObject3DLike = markBattleTransient(new THREE.Group());
  const ring: BattleObject3DLike = new THREE.Mesh(
    new THREE.TorusGeometry(role === 'revive' ? 0.42 : 0.34, 0.035, 8, 28),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 })
  );
  ring.rotation.x = Math.PI / 2;
  group.add(ring);
  group.position.copy(mesh.position);
  group.position.y += 0.2;
  bScene.add(group);
  const start = battleNow();
  (function animateSupportEffect() {
    const t = Math.min(1, (battleNow() - start) / 900);
    ring.rotation.z += role === 'debuff' ? -0.08 : 0.08;
    group.scale.setScalar(0.7 + t * 1.5);
    ring.material.opacity = 0.8 * (1 - t);
    if (t >= 1) { try { bScene.remove(group); const disposeFn = window.disposeModel; if (disposeFn) disposeFn(group); } catch (e) {} ; return; }
    requestAnimationFrame(animateSupportEffect);
  })();
}

/** ステージ13限定。スイートポテトの応援を花びらと光の輪で強調する。 */
function triggerSweetPotatoCheerEffect(mesh: BattleObject3DLike): void {
  const bScene = window.battleScene;
  if (!mesh || !bScene) return;
  const group: BattleObject3DLike = markBattleTransient(new THREE.Group());
  const petals: { petal: BattleObject3DLike; angle: number }[] = [];
  for (let i = 0; i < 8; i++) {
    const petal: BattleObject3DLike = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 6),
      new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffd36e : 0xff9fca, transparent: true, opacity: 0.95 })
    );
    const angle = i / 8 * Math.PI * 2;
    petal.position.set(Math.cos(angle) * 0.45, 0.3 + (i % 2) * 0.12, Math.sin(angle) * 0.45);
    group.add(petal);
    petals.push({ petal, angle });
  }
  group.position.copy(mesh.position);
  bScene.add(group);
  const start = battleNow();
  (function animateCheer() {
    const t = Math.min(1, (battleNow() - start) / 1200);
    petals.forEach(({ petal, angle }) => {
      const r = 0.45 + t * 1.35;
      petal.position.x = Math.cos(angle + t * 3) * r;
      petal.position.z = Math.sin(angle + t * 3) * r;
      petal.position.y = 0.3 + t * 0.9 + Math.sin(t * Math.PI + angle) * 0.12;
      petal.material.opacity = 0.95 * (1 - t);
    });
    if (t >= 1) { try { bScene.remove(group); const disposeFn = window.disposeModel; if (disposeFn) disposeFn(group); } catch (e) {} return; }
    requestAnimationFrame(animateCheer);
  })();
}

/* ---------------------------------------------------------
   演出: 入場ズームイン (バトル開始時に敵が飛び込んでくる演出)
--------------------------------------------------------- */
function triggerEnemyEnterAnimation(): void {
  const enemyModels: BattleObject3DLike[] = window.enemyBattleModels || [];
  enemyModels.forEach(m => {
    if (!m) return;
    const startScale = m.userData.baseScale || 1;
    m.scale.set(startScale * 3.5, startScale * 3.5, startScale * 3.5);
    m.userData.enterAnim = {
      start: battleNow(), duration: 650,
      from: startScale * 3.5, to: startScale,
    };
  });
}

interface BossEntranceProfile {
  caption: string;
  element: string;
  duration: number;
  cameraDistance: number;
  cameraHeight: number;
  startScale: number;
  startX: number;
  startY: number;
  startZ: number;
  turn: number;
  motion: 'sweep' | 'surge' | 'float' | 'burst' | 'wake' | 'deep' | 'shadow' | 'forest' | 'memory';
  flash: string;
  flashPeak: number;
  shake: number;
}

/** 舞台の空気に合わせ、登場方向・動き・衝撃色をボスごとに変える。 */
const BOSS_ENTRANCE_PROFILES: Record<number, BossEntranceProfile> = {
  4:  { caption: '荒波を割り、ケガニマンが現れる', element: 'water', duration: 1750, cameraDistance: 4.8, cameraHeight: 1.1, startScale: 0.16, startX: -0.8, startY: -0.25, startZ: 0.85, turn: 0.3, motion: 'sweep', flash: '#1d6d86', flashPeak: 0.22, shake: 0.07 },
  5:  { caption: '幻の水面から、海の精霊が姿を現す', element: 'light', duration: 2050, cameraDistance: 5.1, cameraHeight: 1.2, startScale: 0.06, startX: 0, startY: 1.15, startZ: 0.2, turn: -0.18, motion: 'float', flash: '#3c8da8', flashPeak: 0.24, shake: 0.045 },
  6:  { caption: '深い潮の底から、うに大王が迫る', element: 'water', duration: 1700, cameraDistance: 4.8, cameraHeight: 1.1, startScale: 0.12, startX: 0, startY: -0.2, startZ: 1.05, turn: 0.25, motion: 'surge', flash: '#267d99', flashPeak: 0.24, shake: 0.08 },
  7:  { caption: '灼熱の海に、溶岩ステーキ王が現れる', element: 'fire', duration: 1650, cameraDistance: 4.7, cameraHeight: 1.1, startScale: 0.04, startX: 0, startY: -1.0, startZ: 0.15, turn: -0.08, motion: 'burst', flash: '#b33b1f', flashPeak: 0.42, shake: 0.16 },
  8:  { caption: '静寂を破り、フランスパン将軍が目覚める', element: 'fire', duration: 2000, cameraDistance: 4.9, cameraHeight: 1.15, startScale: 0.16, startX: 0, startY: -0.1, startZ: 0.3, turn: 1.1, motion: 'wake', flash: '#a2773d', flashPeak: 0.2, shake: 0.045 },
  9:  { caption: '深海の玉座から、カニロードが立ち上がる', element: 'water', duration: 2600, cameraDistance: 6.8, cameraHeight: 1.5, startScale: 0.035, startX: 0, startY: -1.7, startZ: 1.25, turn: 0.42, motion: 'deep', flash: '#153e59', flashPeak: 0.32, shake: 0.12 },
  11: { caption: '闇の奥で、おにぎりロードが目を覚ます', element: 'dark', duration: 2300, cameraDistance: 5.6, cameraHeight: 1.4, startScale: 0.015, startX: 0, startY: -0.35, startZ: 0.6, turn: -0.5, motion: 'shadow', flash: '#271943', flashPeak: 0.38, shake: 0.08 },
  12: { caption: '森の奥から、マロンライダーが現れる', element: 'nature', duration: 1900, cameraDistance: 4.9, cameraHeight: 1.2, startScale: 0.08, startX: -1.1, startY: 0.2, startZ: 0.65, turn: -0.8, motion: 'forest', flash: '#203d25', flashPeak: 0.23, shake: 0.07 },
  13: { caption: '記憶の夕焼けに、スイートポテトが立つ', element: 'light', duration: 2100, cameraDistance: 5.2, cameraHeight: 1.3, startScale: 0.025, startX: 0, startY: 0.55, startZ: 0.35, turn: 0.72, motion: 'memory', flash: '#70394e', flashPeak: 0.3, shake: 0.07 },
};

/** ステージ4以降のボス登場カット。登場方向・動き・着地エフェクトを舞台別にする。 */
function playBossEntranceCinematic(mesh: BattleObject3DLike | null, stageNo: number, onDone: () => void): void {
  const overlay = document.getElementById('boss-entrance-cinematic');
  const caption = document.getElementById('boss-entrance-caption');
  const allies: BattleObject3DLike[] = window.allyModels || [];
  const allyVisibility = allies.map(ally => ally.visible);
  const complete = () => {
    if (overlay) overlay.classList.remove('active');
    allies.forEach((ally, i) => { ally.visible = allyVisibility[i] ?? true; });
    if (typeof window.endBattleCameraCinematic === 'function') window.endBattleCameraCinematic();
    onDone();
  };
  if (!mesh) { complete(); return; }

  const profile = BOSS_ENTRANCE_PROFILES[stageNo] || {
    caption: `${mesh.userData.fighter?.name || 'ボス'}が現れる`, element: 'light', duration: 1650,
    cameraDistance: 4.8, cameraHeight: 1.1, startScale: 0.18, startX: 0, startY: -0.45, startZ: 0.65,
    turn: 0.18, motion: 'surge' as const, flash: '#24485a', flashPeak: 0.2, shake: 0.06,
  };
  const baseScale = mesh.userData.baseScale || 1;
  const baseX = mesh.userData.baseX ?? mesh.position.x;
  const baseY = mesh.position.y;
  const baseZ = mesh.userData.baseZ ?? mesh.position.z;
  const baseRotY = mesh.rotation.y;
  const baseRotZ = mesh.rotation.z;
  const startX = baseX + profile.startX;
  const startY = baseY + profile.startY;
  const startZ = baseZ + profile.startZ;
  if (caption) caption.textContent = profile.caption;
  if (overlay) overlay.classList.add('active');
  allies.forEach(ally => { ally.visible = false; });
  mesh.visible = true;
  mesh.scale.setScalar(baseScale * profile.startScale);
  mesh.position.set(startX, startY, startZ);
  if (typeof window.beginBattleCameraCinematic === 'function') {
    window.beginBattleCameraCinematic(mesh, profile.cameraDistance, profile.cameraHeight);
  }

  const start = performance.now();
  let impactTriggered = false;
  (function animateEntrance() {
    const t = Math.min(1, (performance.now() - start) / profile.duration);
    const eased = profile.motion === 'float' ? 1 - Math.pow(1 - t, 2) : 1 - Math.pow(1 - t, 3);
    const hover = profile.motion === 'float' || profile.motion === 'memory' ? Math.sin(t * Math.PI * 1.5) * (1 - t) * 0.28 : 0;
    const rebound = profile.motion === 'burst' ? Math.sin(t * Math.PI) * 0.14 : 0;
    mesh.scale.setScalar(baseScale * (profile.startScale + (1 - profile.startScale) * eased + rebound));
    const lateralMotion = profile.motion === 'sweep'
      ? Math.sin(t * Math.PI) * 0.38
      : profile.motion === 'forest' ? Math.sin(t * Math.PI * 2) * 0.16 : 0;
    mesh.position.set(
      baseX + profile.startX * (1 - eased) + lateralMotion,
      baseY + profile.startY * (1 - eased) + hover + Math.sin(t * Math.PI) * (profile.motion === 'deep' ? 0.12 : 0.05),
      baseZ + profile.startZ * (1 - eased)
    );
    const turnWobble = profile.motion === 'wake' || profile.motion === 'forest' ? Math.sin(t * Math.PI) * 0.12 : 0;
    mesh.rotation.y = baseRotY + profile.turn * (1 - eased) + turnWobble;
    mesh.rotation.z = baseRotZ + (profile.motion === 'sweep' ? Math.sin(t * Math.PI) * 0.16 : 0);
    if (!impactTriggered && t >= 0.68) {
      impactTriggered = true;
      if (typeof window.triggerBattleFlash === 'function') window.triggerBattleFlash(profile.flash, profile.flashPeak);
      if (typeof window.triggerCameraShake === 'function') window.triggerCameraShake(profile.shake);
      if (typeof window.spawnElementEffect === 'function') window.spawnElementEffect(mesh, profile.element, { skill: true, offsetY: 0.45 });
    }
    if (t < 1) {
      requestAnimationFrame(animateEntrance);
      return;
    }
    mesh.position.set(baseX, baseY, baseZ);
    mesh.scale.setScalar(baseScale);
    mesh.rotation.y = baseRotY;
    mesh.rotation.z = baseRotZ;
    complete();
  })();
}

/* ---------------------------------------------------------
   アタックモーション
--------------------------------------------------------- */
/**
 * 遠距離の弾の攻撃「bolt」のタイミング (2026/11/19 追加)。
 * 全体の長さ / 弾を撃つ瞬間(全体の割合) / 弾が相手に当たる瞬間(=ダメージが入る瞬間・全体の割合)。
 * モーション(updateAttackMotions)と弾の演出(spawnBoltProjectileFX)が、同じ値を見て動く。
 */
const BOLT_MOTION = { duration: 1700, launch: 0.46, strike: 0.74 };
const WEAPON_MOTION_DURATIONS: Record<string, number> = { slash: 1500, thrust: 1300, clamp: 1400, smash: 1600, slap: 1450, claw: 1500, headbutt: 1450, doubleSlap: 1750 };
const ENEMY_NORMAL_MOTION_DURATION = 1650;

function getAttackMotionDuration(type?: string, isEnemyAttacker?: boolean): number {
  if (type === 'bodyslam') return 1800;
  if (type === 'spin')     return 1450;
  if (type === 'jump')     return 1350;
  if (type === 'breath')   return 1900;
  if (type === 'bolt')     return BOLT_MOTION.duration;
  if (type && WEAPON_MOTION_DURATIONS[type]) return WEAPON_MOTION_DURATIONS[type];
  if ((type === 'normal' || type === undefined) && isEnemyAttacker) return ENEMY_NORMAL_MOTION_DURATION;
  return 1150;
}
window.getAttackMotionDuration = getAttackMotionDuration;

const ATTACK_MOTION_STRIKE_RATIOS: Record<string, number> = {
  normal_enemy: 0.72,
  normal_ally:  0.55,
  thrust: 0.5, slash: 0.5, smash: 0.56, clamp: 0.55,
  bodyslam: 0.65, slap: 0.68, claw: 0.64, headbutt: 0.72, doubleSlap: 0.645,
  spin: 0.6, wobble: 0.625, roll: 0.6,
  jump: 0.85,
  breath: 0.42,
  bolt: BOLT_MOTION.strike,
};

const ATTACK_MOTION_MULTI_STRIKE_RATIOS: Record<string, number[]> = {
  doubleSlap: [0.415, 0.645],
};

const ATTACK_MOTION_SOUND_RATIOS: Record<string, number> = {
  normal_enemy: 0.64, normal_ally: 0.42,
  slash: 0.38, thrust: 0.38, smash: 0.44, clamp: 0.42,
  bodyslam: 0.54, slap: 0.52, claw: 0.48, headbutt: 0.61, doubleSlap: 0.34,
  spin: 0.45, wobble: 0.45, roll: 0.42, jump: 0.76,
  breath: 0.34, bolt: BOLT_MOTION.launch,
};

function getAttackMotionKey(type?: string, isEnemyAttacker?: boolean): string {
  return type === 'normal' || type === undefined
    ? (isEnemyAttacker ? 'normal_enemy' : 'normal_ally')
    : type;
}

function getAttackMotionStrikeDelays(type?: string, isEnemyAttacker?: boolean): number[] {
  const duration = getAttackMotionDuration(type, isEnemyAttacker);
  const key = getAttackMotionKey(type, isEnemyAttacker);
  const ratios = ATTACK_MOTION_MULTI_STRIKE_RATIOS[key]
    || [ATTACK_MOTION_STRIKE_RATIOS[key] ?? 0.5];
  return ratios.map(ratio => Math.round(duration * ratio));
}

function getAttackMotionStrikeDelay(type?: string, isEnemyAttacker?: boolean): number {
  const delays = getAttackMotionStrikeDelays(type, isEnemyAttacker);
  return delays[delays.length - 1] ?? Math.round(getAttackMotionDuration(type, isEnemyAttacker) * 0.5);
}
window.getAttackMotionStrikeDelay = getAttackMotionStrikeDelay;
window.getAttackMotionStrikeDelays = getAttackMotionStrikeDelays;

function getAttackMotionSoundRatio(type?: string, isEnemyAttacker?: boolean): number {
  const key = getAttackMotionKey(type, isEnemyAttacker);
  return ATTACK_MOTION_SOUND_RATIOS[key] ?? Math.max(0.05, (ATTACK_MOTION_STRIKE_RATIOS[key] ?? 0.5) - 0.12);
}
window.getAttackMotionSoundRatio = getAttackMotionSoundRatio;

/** 狙った相手の方向へ斜めに踏み込む動き(武器・体当たり・ブレス・bolt は、それぞれ専用の向きがあるので含めない) */
// 既存の外部テスト・互換コード向けに、従来5種の一覧は維持する。
const ENEMY_AIMABLE_MOTIONS = ['normal', 'spin', 'jump', 'wobble', 'roll'];
const ENEMY_SPECIAL_AIMABLE_MOTIONS = ['slap', 'claw', 'headbutt', 'doubleSlap'];

function triggerAttackMotion(mesh: BattleObject3DLike, dir: { x: number; z: number }, type: string = 'normal', meta: { element?: string | null; targetMesh?: BattleObject3DLike | null; bossUltimate?: boolean; bossMotion?: string } = {}): void {
  if (!mesh) return;
  // 2026/11/12 追加: 主人公の3Dモデルは、技の種類に合わせて殴る/蹴るの動きも流す(体ごとの前進などは従来どおり下の処理)
  if (mesh.userData && mesh.userData.isBlockyHero && typeof window.playBlockyHeroClip === 'function') {
    window.playBlockyHeroClip(mesh, (type === 'jump' || type === 'spin') ? 'attack-kick-right' : 'attack-melee-right');
  }
  const bx = mesh.userData.baseX !== undefined ? mesh.userData.baseX : mesh.position.x;
  const bz = mesh.userData.baseZ !== undefined ? mesh.userData.baseZ : mesh.position.z;

  const enemyModels: BattleObject3DLike[] = window.enemyBattleModels || [];
  const isEnemyAttacker = enemyModels.includes(mesh);
  let atkDir = isEnemyAttacker ? { x: dir.x * 1.45, z: dir.z * 1.45 } : dir;
  // 2026/11/19 追加: 敵の近接系の動き(ふつう/回る/跳ぶ/ゆれる/転がる)は、狙った相手の方向へ少し斜めに踏み込む。
  // 以前は、誰を狙っていてもまっすぐ前(+z)へ突っ込むだけで、「誰を攻撃しているか」が分かりにくかった。
  // 横へのずれは控えめ(最大でも前進の半分)にして、隣の味方に突き抜けたり、見た目が大きく崩れないようにする。
  if (isEnemyAttacker && meta && meta.targetMesh && meta.targetMesh.position
      && (ENEMY_AIMABLE_MOTIONS.indexOf(type) !== -1 || ENEMY_SPECIAL_AIMABLE_MOTIONS.indexOf(type) !== -1)) {
    const toZ = meta.targetMesh.position.z - bz;
    if (toZ > 0.5) {
      const ratio = Math.max(-0.5, Math.min(0.5, (meta.targetMesh.position.x - bx) / toZ));
      atkDir = { x: atkDir.z * ratio, z: atkDir.z };
    }
  }

  const duration = getAttackMotionDuration(type, isEnemyAttacker);

  mesh.userData.atkAnim = {
    start:    battleNow(),
    duration,
    dir: atkDir,
    type,
    baseX: bx,
    baseZ: bz,
    baseY: mesh.position.y,
    meta: meta || {},
    isEnemy: isEnemyAttacker,
    bossUltimate: !!(meta as any)?.bossUltimate,
    bossMotion: (meta as any)?.bossMotion || null,
  };

  // 2026/11/19 追加: 遠距離の弾の攻撃は、弾の演出(光を溜める→相手へ飛ぶ)を一緒に始める
  if (type === 'bolt') {
    try { spawnBoltProjectileFX(mesh, (meta && meta.targetMesh) || null, (meta && meta.element) || 'light'); } catch (e) { /* 演出が失敗しても、ダメージ処理は止めない */ }
  } else if (!isEnemyAttacker) {
    try { spawnDashTrailFX(mesh); } catch (e) { /* 演出失敗時も攻撃処理は止めない */ }
  }

  const variantFn = window.variantForMotion;
  if (typeof variantFn === 'function') {
    battleActionVariant = variantFn(type);
  }
}

/* ---------------------------------------------------------
   遠距離の弾の攻撃「bolt」の弾の演出 (2026/11/19 追加)
   敵が光を溜める → 弾を撃つ → 弾が「実際に狙った相手」へ飛んで当たる(当たる瞬間にダメージが入る)。
   以前の敵の攻撃は、どの敵もまっすぐ前へ突っ込むだけで、狙った相手が誰なのか分かりにくかった。
   ・弾=白い芯 + 属性色の光の玉。飛ぶあいだ、小さな光の粒の尾を引く
   ・使い捨てのTHREE.Group(markBattleTransient)なので、戦闘が途中で終わっても残らない
   ・失敗してもダメージ処理には影響しない(タイミングは getAttackMotionStrikeDelay が決める)
--------------------------------------------------------- */
function spawnBoltProjectileFX(mesh: BattleObject3DLike, targetMesh: BattleObject3DLike | null, element: string): void {
  const bScene = window.battleScene;
  if (!mesh || !bScene) return;
  const color = ELEMENT_EFFECT_COLORS[element] || 0xffe066;
  const launchAt = BOLT_MOTION.duration * BOLT_MOTION.launch;
  const hitAt    = BOLT_MOTION.duration * BOLT_MOTION.strike;

  // 発射口: 敵の胸のあたり・少し前。狙う先: 相手の胸の高さ(相手が分からないときは、まっすぐ前)
  const baseX = mesh.userData.baseX !== undefined ? mesh.userData.baseX : mesh.position.x;
  const baseZ = mesh.userData.baseZ !== undefined ? mesh.userData.baseZ : mesh.position.z;
  const box = new THREE.Box3().setFromObject(mesh);
  const height = box.isEmpty() ? 1.2 : Math.max(0.6, box.max.y - box.min.y);
  const muzzle = new THREE.Vector3(baseX, Math.min(1.7, Math.max(0.5, height * 0.62)), baseZ + 0.55);
  const goal = (targetMesh && targetMesh.position)
    ? new THREE.Vector3(targetMesh.position.x, 0.8, targetMesh.position.z)
    : new THREE.Vector3(baseX, 0.8, baseZ + 3.2);

  const orb: BattleObject3DLike = markBattleTransient(new THREE.Group());
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }));
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false }));
  orb.add(halo); orb.add(core);
  orb.position.copy(muzzle);
  orb.scale.setScalar(0.05);
  bScene.add(orb);

  const trailGroup: any = markBattleTransient(new THREE.Group());
  bScene.add(trailGroup);
  const TRAIL_LIFE_MS = 280;
  const trail: { m: any; born: number }[] = [];
  const trailGeo = new THREE.SphereGeometry(0.09, 6, 6);
  const launchPos = new THREE.Vector3();
  let launched = false;
  let lastTrailAt = 0;
  const start = battleNow();

  const cleanup = () => {
    try { bScene.remove(orb); bScene.remove(trailGroup); } catch (e) { /* noop */ }
    try { core.geometry.dispose(); halo.geometry.dispose(); core.material.dispose(); halo.material.dispose(); trailGeo.dispose(); } catch (e) { /* noop */ }
    trail.forEach(tr => { try { tr.m.material.dispose(); } catch (e) { /* noop */ } });
  };

  (function tick() {
    const el = battleNow() - start;
    // 戦闘が終わって、一時演出として片付けられていたら止める
    if (!bScene.children.includes(orb) || el >= hitAt + 40) { cleanup(); return; }

    if (el < launchAt) {
      // 溜め: 小さい光が、脈打ちながら大きくなる
      const p = el / launchAt;
      const pulse = 1 + Math.sin(el * 0.03) * 0.09;
      orb.scale.setScalar((0.15 + 0.85 * (1 - Math.pow(1 - p, 2))) * pulse);
      orb.position.set(muzzle.x, muzzle.y + Math.sin(p * Math.PI) * 0.05, muzzle.z);
    } else {
      if (!launched) {
        launched = true;
        launchPos.copy(orb.position);
        try { if (typeof SFX !== 'undefined' && typeof SFX.elementCast === 'function') SFX.elementCast(element); } catch (e) { /* noop */ }
      }
      // 飛ぶ: 相手へ向かって加速しながら、少し山なりに
      const p = Math.min(1, (el - launchAt) / (hitAt - launchAt));
      const e = p * p * (0.55 + 0.45 * p);
      orb.position.x = launchPos.x + (goal.x - launchPos.x) * e;
      orb.position.z = launchPos.z + (goal.z - launchPos.z) * e;
      orb.position.y = launchPos.y + (goal.y - launchPos.y) * e + Math.sin(p * Math.PI) * 0.28;
      orb.scale.setScalar(1 - 0.15 * p);
      orb.rotation.y += 0.3;
      if (el - lastTrailAt > 34) {
        lastTrailAt = el;
        const m = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false }));
        m.position.copy(orb.position);
        trailGroup.add(m);
        trail.push({ m, born: el });
      }
    }
    // 尾の粒は、だんだん小さく・薄くなって消える
    for (let i = trail.length - 1; i >= 0; i--) {
      const tr = trail[i]!;
      const life = (el - tr.born) / TRAIL_LIFE_MS;
      if (life >= 1) { trailGroup.remove(tr.m); try { tr.m.material.dispose(); } catch (e) { /* noop */ } trail.splice(i, 1); continue; }
      tr.m.material.opacity = 0.6 * (1 - life);
      tr.m.scale.setScalar(1 - 0.7 * life);
    }
    requestAnimationFrame(tick);
  })();
}
window.spawnBoltProjectileFX = spawnBoltProjectileFX;

/* ---------------------------------------------------------
   敵ごとの「得意な動き」 (2026/11/19 追加)
   以前は、どの敵も通常攻撃の動きを「回る/跳ぶ/ゆれる/転がる/ふつう」から同じ確率でランダムに選んでいた。
   ここで、敵の名前(と属性)から「らしい動き」の配分を決める。上から順に、最初に当てはまったものを使う。
   同じ敵は いつも同じ傾向の動きになるので、敵を見分ける手がかりになる。表を書き換えるだけで調整できる。
   動きの名前は triggerAttackMotion が扱うもの(spin/jump/wobble/roll/normal/bolt)だけ。数字は「出やすさ」(相対値)。
--------------------------------------------------------- */
type EnemyMotionPool = ReadonlyArray<readonly [string, number]>;
const ENEMY_MOTION_RULES: ReadonlyArray<{ label: string; match: RegExp; pool: EnemyMotionPool }> = [
  // おばけ・妖精・精霊・姫・分身など、ふわふわした魔法使い: 光の弾を撃つのが得意
  { label: 'caster',  match: /おばけ|妖精|精霊|姫|分身|ゆらり|記憶喰らい/, pool: [['bolt', 5], ['wobble', 2], ['jump', 1], ['normal', 1]] },
  // 忍者・剣客: 跳ぶ・回る素早い動き
  { label: 'ninja',   match: /忍者|一太刀/, pool: [['jump', 4], ['spin', 4], ['normal', 1], ['roll', 1]] },
  // スライム: ぷるぷる
  { label: 'slime',   match: /スライム/, pool: [['wobble', 5], ['roll', 2], ['jump', 2]] },
  // 丸いもの・くるくるしたもの: 転がる
  { label: 'roller',  match: /ぐるぐる|くるくる|ドーナツ|団子|いくら|ボンバー|ハンバーグ|メロンパン|ロール|坊や|ぼうや|小僧/, pool: [['roll', 5], ['wobble', 2], ['spin', 2], ['jump', 1]] },
  // カニ: 横ゆれ
  { label: 'crab',    match: /カニ|ケガ/, pool: [['wobble', 4], ['normal', 3], ['roll', 1], ['jump', 1]] },
  // 将軍・騎士・兵士など: どっしり踏み込む
  { label: 'warrior', match: /将軍|鎧武者|騎士|兵士|衛兵|番長|地蔵|バゲット|ライダー/, pool: [['normal', 5], ['jump', 2], ['spin', 1]] },
];
/** 名前が表のどれにも当てはまらない敵は、属性で傾向を決める(それも無ければ、これまでと同じ均等なランダム) */
const ENEMY_MOTION_BY_ELEMENT: Record<string, EnemyMotionPool> = {
  dark:  [['bolt', 3], ['wobble', 2], ['jump', 2], ['normal', 2]],
  light: [['bolt', 3], ['spin', 2], ['jump', 2], ['normal', 2]],
  fire:  [['roll', 3], ['spin', 2], ['jump', 2], ['normal', 2]],
  water: [['wobble', 3], ['bolt', 2], ['roll', 2], ['jump', 2]],
};
const ENEMY_MOTION_DEFAULT: EnemyMotionPool = [['spin', 2], ['jump', 2], ['wobble', 2], ['roll', 2], ['normal', 2]];

type EnemyAttackVariantPool = ReadonlyArray<readonly [string, number]>;
const ENEMY_ATTACK_VARIANT_RULES: ReadonlyArray<{ label: string; match: RegExp; pool: EnemyAttackVariantPool }> = [
  // カニ・ハサミ系は左右の爪を交互に使う。通常の動き選択とは別のレイヤー。
  { label: 'claw', match: /カニ|ケガ|うに|爪|ハサミ/, pool: [['claw', 5], ['doubleSlap', 2], ['normal', 3]] },
  // 将軍・兵士系は片手の平手打ちと頭突きを混ぜる。
  { label: 'warrior', match: /将軍|兵士|騎士|衛兵|番長|武者|ライダー|大佐/, pool: [['slap', 4], ['headbutt', 2], ['normal', 4]] },
  // 丸い食べ物は手を広げた体当たり寄りの平手打ち。
  { label: 'round', match: /団子|おばけ|スライム|ボンバー|坊や|ぼうや|パン/, pool: [['slap', 3], ['normal', 7]] },
];

function pickEnemyAttackVariant(enemyType: any, baseMotion: string, rand: number = Math.random()): string {
  if (baseMotion !== 'normal') return baseMotion;
  const name: string = (enemyType && enemyType.name) || '';
  const rule = ENEMY_ATTACK_VARIANT_RULES.find(r => r.match.test(name));
  if (!rule) return baseMotion;
  const total = rule.pool.reduce((sum, p) => sum + p[1], 0);
  let r = Math.min(0.999999, Math.max(0, rand)) * total;
  for (const [motion, weight] of rule.pool) {
    if (r < weight) return motion;
    r -= weight;
  }
  return rule.pool[rule.pool.length - 1]![0];
}

function getEnemyMotionPool(enemyType: any): EnemyMotionPool {
  const name: string = (enemyType && enemyType.name) || '';
  for (const rule of ENEMY_MOTION_RULES) { if (rule.match.test(name)) return rule.pool; }
  const byElement = enemyType && enemyType.element ? ENEMY_MOTION_BY_ELEMENT[enemyType.element as string] : undefined;
  return byElement || ENEMY_MOTION_DEFAULT;
}

/** 敵の通常攻撃の動きを選ぶ。rand(0以上1未満)を渡せば結果が決まる(テスト用) */
function pickEnemyNormalMotion(enemyType: any, rand: number = Math.random()): string {
  const pool = getEnemyMotionPool(enemyType);
  const total = pool.reduce((sum, p) => sum + p[1], 0);
  let r = Math.min(0.999999, Math.max(0, rand)) * total;
  for (const [motion, weight] of pool) {
    if (r < weight) return motion;
    r -= weight;
  }
  return pool[pool.length - 1]![0];
}
window.getEnemyMotionPool = getEnemyMotionPool;
window.pickEnemyNormalMotion = pickEnemyNormalMotion;
window.pickEnemyAttackVariant = pickEnemyAttackVariant;
window.ENEMY_MOTION_RULES = ENEMY_MOTION_RULES;

/* ---------------------------------------------------------
   ボス必殺技: 専用武器の召喚モーション (2026/08/14 追加)
   「ボスごとに違う武器(刀・ハサミ・つち等)を実際に呼び出して振るう演出に
   したい」との要望を受けて追加。既存のspawnElementEffectと同じ「使い捨て
   THREE.Groupを自前のrAFループでアニメして最後に破棄する」方式で、ボス本体
   のモーション(triggerAttackMotion側の slash/thrust/clamp/smash)とは独立
   して並行再生する。
   対応キーはmodels-enemy-types.jsの各ボスのultimateMotionで指定する。
--------------------------------------------------------- */
const ULTIMATE_WEAPON_CONFIGS = {
  fist:         { style: 'smash',  color: 0x6a4a2a },
  sword:        { style: 'slash',  color: 0x1a1a2a },
  dualblade:    { style: 'slash',  color: 0xc8e0a0 },
  pincer:       { style: 'clamp',  color: 0xc98a5a },
  spikes:       { style: 'thrust', color: 0x2a1830 },
  lavasword:    { style: 'slash',  color: 0xff5a1a },
  breadclub:    { style: 'smash',  color: 0xd8a860 },
  goldscissors: { style: 'clamp',  color: 0xe8c840 },
  paddle:       { style: 'smash',  color: 0xf0ead8 },
  scepter:      { style: 'smash',  color: 0xffe680 },
  towershield:  { style: 'thrust', color: 0x4a3868 },
  dualspear:    { style: 'thrust', color: 0x8ac0e8 },
  naginata:     { style: 'slash',  color: 0x6fae3f },
};

/** style:'slash'/'thrust'/'smash' 用の一体型武器メッシュを組み立てる */
function buildUltimateWeaponMesh(weaponKey: string, color: number): BattleObject3DLike {
  const g = new THREE.Group();
  const mat = (c: number, opts: { metalness?: number; roughness?: number } = {}) => new THREE.MeshStandardMaterial({
    color: c, flatShading: true, metalness: opts.metalness ?? 0.35, roughness: opts.roughness ?? 0.5,
  });
  const glowMat = (c: number) => new THREE.MeshBasicMaterial({ color: c });

  if (weaponKey === 'sword' || weaponKey === 'lavasword') {
    const glow = weaponKey === 'lavasword';
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.32, 8), mat(0x3a281a, { roughness: 0.7, metalness: 0.05 }));
    hilt.position.y = 0.16;
    g.add(hilt);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.07), mat(0xd4a838, { metalness: 0.6, roughness: 0.35 }));
    guard.position.y = 0.33;
    g.add(guard);
    const bladeLen = glow ? 1.0 : 0.85;
    const bladeMat = glow ? glowMat(color) : mat(color, { metalness: 0.75, roughness: 0.2 });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(glow ? 0.16 : 0.09, bladeLen, 0.025), bladeMat);
    blade.position.y = 0.33 + bladeLen / 2;
    g.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(glow ? 0.08 : 0.05, 0.16, 4), bladeMat);
    tip.position.y = 0.33 + bladeLen + 0.08;
    tip.rotation.y = Math.PI / 4;
    g.add(tip);
    if (glow) {
      const aura = new THREE.Mesh(new THREE.BoxGeometry(0.24, bladeLen + 0.2, 0.06),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35 }));
      aura.position.y = blade.position.y;
      g.add(aura);
    }
  } else if (weaponKey === 'dualblade') {
    [-1, 1].forEach(side => {
      const sub = new THREE.Group();
      const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 6), mat(0x3a281a, { roughness: 0.7, metalness: 0.05 }));
      hilt.position.y = 0.1;
      sub.add(hilt);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.02), mat(color, { metalness: 0.55, roughness: 0.3 }));
      blade.position.y = 0.1 + 0.28;
      sub.add(blade);
      sub.position.x = side * 0.06;
      sub.rotation.z = side * 0.35;
      g.add(sub);
    });
  } else if (weaponKey === 'fist') {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.4, 8), mat(0x5a3a20, { roughness: 0.75, metalness: 0.05 }));
    arm.position.y = 0.2;
    g.add(arm);
    const knuckle = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), mat(color, { roughness: 0.8, metalness: 0.05 }));
    knuckle.position.y = 0.5;
    g.add(knuckle);
    [[-0.13, 0.6, 0.1], [0.13, 0.6, 0.1], [0, 0.66, -0.05]].forEach(([x, y, z]) => {
      const bump = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), mat(color, { roughness: 0.8, metalness: 0.05 }));
      bump.position.set(x, y, z);
      g.add(bump);
    });
  } else if (weaponKey === 'spikes') {
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), mat(color, { roughness: 0.6, metalness: 0.15 }));
    core.position.y = 0.3;
    g.add(core);
    const spikeMat = mat(color, { roughness: 0.5, metalness: 0.2 });
    const spikeCount = 7;
    for (let i = 0; i < spikeCount; i++) {
      const ang = (i / spikeCount) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.34, 5), spikeMat);
      spike.position.set(Math.cos(ang) * 0.14, 0.3 + Math.sin(ang) * 0.1, Math.sin(ang) * 0.14);
      spike.rotation.x = Math.PI / 2 + Math.sin(ang) * 0.4;
      spike.rotation.z = Math.cos(ang);
      g.add(spike);
    }
    const mainSpike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.5, 6), spikeMat);
    mainSpike.position.set(0, 0.3, 0.2);
    mainSpike.rotation.x = Math.PI / 2;
    g.add(mainSpike);
  } else if (weaponKey === 'breadclub') {
    const club = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 0.75, 10), mat(color, { roughness: 0.85, metalness: 0 }));
    club.position.y = 0.5;
    g.add(club);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), mat(0xe8c890, { roughness: 0.85, metalness: 0 }));
    tip.position.y = 0.88;
    g.add(tip);
    for (let i = 0; i < 4; i++) {
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.01), mat(0x8a5a30, { roughness: 0.9, metalness: 0 }));
      slit.position.set(0, 0.28 + i * 0.14, 0.13);
      slit.rotation.z = 0.5;
      g.add(slit);
    }
  } else if (weaponKey === 'paddle') {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.4, 8), mat(0xc8a878, { roughness: 0.7, metalness: 0 }));
    handle.position.y = 0.2;
    g.add(handle);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), mat(color, { roughness: 0.6, metalness: 0 }));
    head.scale.set(1, 1.15, 0.35);
    head.position.y = 0.62;
    g.add(head);
  } else if (weaponKey === 'scepter') {
    // ホールケーキ王(ステージ1ボス)専用: 王冠ろうそく型の王笏。
    // 金色の柄+クリーム色の球体クッションの上に、光る「ろうそくの炎」を模した
    // クリスタルを立てる。styleは'smash'(振りかぶって叩きつける)なので
    // triggerAttackMotion側のsmashモーションに合わせて縦向きに構える形状にする。
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.5, 8), mat(0xd8a838, { metalness: 0.75, roughness: 0.25 }));
    handle.position.y = 0.25;
    g.add(handle);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.02, 6, 12), mat(0xffe066, { metalness: 0.8, roughness: 0.2 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.12 + i * 0.14;
      g.add(ring);
    }
    const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), mat(0xfff2cc, { roughness: 0.65, metalness: 0 }));
    cushion.scale.set(1, 0.7, 1);
    cushion.position.y = 0.54;
    g.add(cushion);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 6), glowMat(color));
    flame.position.y = 0.78;
    g.add(flame);
    const aura = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4 }));
    aura.position.y = 0.76;
    g.add(aura);
  } else if (weaponKey === 'towershield') {
    // カニ衛兵隊長・壱専用: 大盾を構えたまま突進する「シールドプレス」。
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 6), mat(color, { roughness: 0.5, metalness: 0.3 }));
    body.rotation.x = Math.PI / 2;
    body.position.y = 0.4;
    g.add(body);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.025, 6, 6), mat(0x8a7a3a, { metalness: 0.6, roughness: 0.3 }));
    rim.position.y = 0.4;
    g.add(rim);
    const boss = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.12, 6), mat(0xc8b858, { metalness: 0.65, roughness: 0.25 }));
    boss.rotation.x = -Math.PI / 2;
    boss.position.set(0, 0.4, 0.05);
    g.add(boss);
  } else if (weaponKey === 'dualspear') {
    // カニ衛兵隊長・弐専用: 二本の槍をそろえて突き出す「ダブルスピア」。
    [-1, 1].forEach(side => {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.6, 6), mat(0x8a5a30, { roughness: 0.7, metalness: 0.05 }));
      shaft.rotation.x = Math.PI / 2;
      shaft.position.set(side * 0.12, 0.4, 0.1);
      g.add(shaft);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.24, 6), mat(color, { metalness: 0.6, roughness: 0.25 }));
      tip.rotation.x = -Math.PI / 2;
      tip.position.set(side * 0.12, 0.4, 0.42);
      g.add(tip);
    });
  } else if (weaponKey === 'naginata') {
    // カニ衛兵隊長・参専用: 大薙刀を振りかぶる「ぐんきしんげき」。
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.7, 8), mat(0x4a3520, { roughness: 0.7, metalness: 0.05 }));
    shaft.position.y = 0.35;
    g.add(shaft);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.03), mat(color, { metalness: 0.5, roughness: 0.3 }));
    blade.position.set(0, 0.7, 0.06);
    blade.rotation.z = -0.25;
    blade.rotation.x = 0.35;
    g.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 5), mat(color, { metalness: 0.5, roughness: 0.3 }));
    tip.position.set(0, 0.98, 0.16);
    tip.rotation.x = 0.35;
    g.add(tip);
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 0.1), mat(color));
    box.position.y = 0.3;
    g.add(box);
  }
  return g;
}

/** style:'clamp' 用の左右2パーツ武器(ハサミ・ツメ)を組み立てる */
function buildUltimateClampParts(weaponKey: keyof typeof ULTIMATE_WEAPON_CONFIGS, color: number) {
  const gold = weaponKey === 'goldscissors';
  const group: BattleObject3DLike = new THREE.Group();
  const arm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.08, 0.28, 8),
    new THREE.MeshStandardMaterial({ color: gold ? 0x8a6a18 : 0x6a4020, flatShading: true, roughness: gold ? 0.3 : 0.7, metalness: gold ? 0.6 : 0.05 })
  );
  arm.position.y = 0.14;
  group.add(arm);

  const bladeMat = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: gold ? 0.3 : 0.55, metalness: gold ? 0.7 : 0.15 });
  function buildHalf(sign: number) {
    const pivot = new THREE.Group();
    pivot.position.y = 0.26;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.4, 0.04), bladeMat);
    blade.position.y = 0.2;
    pivot.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 4), bladeMat);
    tip.position.y = 0.42;
    pivot.add(tip);
    pivot.rotation.z = sign * 0.55;
    return pivot;
  }
  const left = buildHalf(1);
  const right = buildHalf(-1);
  group.add(left, right);
  return { group, left, right };
}

/**
 * ボスの必殺技演出: 専用武器を召喚して振るう。
 * mesh側のボディモーション(triggerAttackMotionのslash/thrust/clamp/smash)と
 * 同時に呼び出し、同じ命中フレームで衝撃を出す。
 * @param {THREE.Object3D} mesh - 武器を振るうボスの3Dモデル
 * @param {string} weaponKey - ULTIMATE_WEAPON_CONFIGSのキー(ボスのtype.ultimateMotion)
 * @param {object} dir - 攻撃方向 { x, z }(triggerAttackMotionと同じもの)
 */
function spawnUltimateWeaponFX(mesh: BattleObject3DLike, weaponKey: keyof typeof ULTIMATE_WEAPON_CONFIGS, dir: { x?: number; z?: number }) {
  const cfg = ULTIMATE_WEAPON_CONFIGS[weaponKey];
  if (!mesh || !cfg) return;
  const style = cfg.style;
  const color = cfg.color;

  const anchorX = (mesh.userData.baseX !== undefined ? mesh.userData.baseX : mesh.position.x) + (dir.x || 0) * 0.3;
  const anchorZ = (mesh.userData.baseZ !== undefined ? mesh.userData.baseZ : mesh.position.z) + (dir.z || 0) * 0.35;
  const anchorY = 0.75;

  let group, left, right;
  if (style === 'clamp') {
    const parts = buildUltimateClampParts(weaponKey, color);
    group = parts.group; left = parts.left; right = parts.right;
  } else {
    group = buildUltimateWeaponMesh(weaponKey, color);
  }
  markBattleTransient(group);
  group.position.set(anchorX, anchorY, anchorZ);
  group.scale.set(0.001, 0.001, 0.001);
  if (style === 'slash') group.rotation.z = -0.9;
  battleScene.add(group);

  // 召喚のきらめき
  spawnElementEffect(mesh, 'light', { offsetY: 0.5 });

  const isEnemyAttacker = (window.enemyBattleModels || []).includes(mesh);
  const duration = getAttackMotionDuration(style, isEnemyAttacker);
  const strikeAt = getAttackMotionStrikeDelay(style, isEnemyAttacker) / duration;
  const start = battleNow();
  (function animate() {
    const t = Math.min(1, (battleNow() - start) / duration);

    // 2026/09/11 追加: 着弾の瞬間だけ一瞬だけ膨らませる「衝撃パルス」。
    // スクワッシュ&ストレッチの簡易版で、カメラシェイク・フラッシュに視覚的な「重み」を足す。
    const hitAt = group.userData.hitAt as number | undefined;
    const impactPulse = (hitAt !== undefined && t - hitAt < 0.09) ? (1 - (t - hitAt) / 0.09) * 0.22 : 0;

    if (t < 0.28) {
      // 予備動作: 素の線形ではなくeaseOutBack(少し行き過ぎてから収まる)にして、
      // 武器が「ポン」と勢いよく現れるポップ感を出す。
      const tp = easeOutBack(t / 0.28);
      group.scale.set(tp, tp, tp);
      group.position.y = anchorY + (1 - Math.min(1, tp)) * 0.4;
    } else if (style === 'slash') {
      if (t < strikeAt) {
        const rawTp = (t - 0.28) / (strikeAt - 0.28);
        const tp = easeInCubic(rawTp); // ゆっくり振りかぶり、最後に一気に振り抜く
        group.scale.setScalar(1 + impactPulse);
        group.rotation.z = -0.9 + tp * 2.1;
        group.position.z = anchorZ + tp * 0.4;
      } else {
        const rawTp = (t - strikeAt) / (1 - strikeAt);
        const tp = easeOutCubic(rawTp); // 振り抜いた後は減速しながら収まる
        group.rotation.z = 1.2 - tp * 0.4;
        group.position.z = anchorZ + 0.4 - tp * 0.4;
        const fade = 1 - tp * 0.4;
        group.scale.setScalar(fade + impactPulse);
      }
    } else if (style === 'thrust') {
      if (t < strikeAt) {
        const rawTp = (t - 0.28) / (strikeAt - 0.28);
        const tp = easeInCubic(rawTp); // ゆっくり構え、最後に鋭く突き出す
        group.scale.setScalar(1 + impactPulse);
        group.position.z = anchorZ + tp * 0.7;
      } else {
        const rawTp = (t - strikeAt) / (1 - strikeAt);
        const tp = easeOutCubic(rawTp);
        group.position.z = anchorZ + 0.7 - tp * 0.7;
        const fade = 1 - tp * 0.4;
        group.scale.setScalar(fade + impactPulse);
      }
    } else if (style === 'smash') {
      const windupEnd = 0.4;
      if (t < strikeAt) {
        group.scale.setScalar(1 + impactPulse);
        if (t < windupEnd) {
          const tp = easeOutCubic((t - 0.28) / (windupEnd - 0.28));
          group.position.y = anchorY + tp * 0.5;
          group.rotation.x = -tp * 0.8;
        } else {
          const rawTp = (t - windupEnd) / (strikeAt - windupEnd);
          const drop = Math.pow(rawTp, 2.2);
          group.position.y = anchorY + 0.5 - drop * 0.9;
          group.rotation.x = -0.8 + drop;
        }
      } else {
        const tp = easeOutCubic((t - strikeAt) / (1 - strikeAt));
        group.position.y = anchorY - 0.4 * (1 - tp);
        group.rotation.x = 0.2 * (1 - tp);
        group.scale.setScalar(1 - tp * 0.4 + impactPulse);
      }
    } else if (style === 'clamp') {
      const openAngle = 0.55;
      if (t < strikeAt) {
        const rawTp = (t - 0.28) / (strikeAt - 0.28);
        const tp = easeInCubic(rawTp); // 開いたまま溜めて、最後に一気に閉じる
        left.rotation.z = openAngle * (1 - tp) + 0.05 * tp;
        right.rotation.z = -openAngle * (1 - tp) - 0.05 * tp;
        group.scale.setScalar(1 + impactPulse);
      } else {
        const rawTp = (t - strikeAt) / (1 - strikeAt);
        const tp = easeOutCubic(rawTp);
        left.rotation.z = 0.05 + tp * 0.3;
        right.rotation.z = -0.05 - tp * 0.3;
        const fade = 1 - tp * 0.4;
        group.scale.setScalar(fade + impactPulse);
      }
    }

    if (!group.userData.hit && t >= strikeAt) {
      group.userData.hit = true;
      group.userData.hitAt = strikeAt;
      if (style === 'smash') triggerShockwave();
      triggerCameraShake(style === 'smash' ? 0.3 : style === 'clamp' ? 0.22 : 0.2);
      triggerBattleFlash('#ffffff', 0.4);
    }

    if (t >= 1) {
      try { battleScene.remove(group); disposeModel(group); } catch (e) { /* noop */ }
      return;
    }
    requestAnimationFrame(animate);
  })();
}

/* ---------------------------------------------------------
   魔法のフォーク (2026/10/20 作り直し)
   以前は、小さなフォークが0.7秒でふわっと飛んで当たるだけで、カメラも動かず「技」に見えなかった。
   今は、カメラワークで4つの場面をつなぐ「必殺技」にした:
     ① ため(0.72秒)  : 味方を横から寄りで映し、フォークが頭上に現れて回りながら光る。足元に輪。技名バナー。
     ② 投てき(0.52秒): 飛んでいくフォークを後ろから追いかけるカメラ。光の尾を引き、スピード線が走る。
     ③ 命中          : 一瞬止まり(ヒットストップ)、敵へ寄ったカメラが衝撃で揺れる。放射状の光とフラッシュ。
     ④ 余韻(0.62秒)  : カメラがゆっくり元の位置へ戻る。
   カメラは battleCinematic の compute(経過ms)で毎フレーム決める(総攻撃と同じ仕組み)。
   ダメージ表示は「命中の瞬間」に出るよう、この関数は命中の少しあとで解決し、余韻はそのまま続ける。
--------------------------------------------------------- */
let forkGlowTexture: any = null;
function getForkGlowTexture(): any {
  if (forkGlowTexture) return forkGlowTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  }
  forkGlowTexture = new THREE.CanvasTexture(canvas);
  return forkGlowTexture;
}

const FORK_CHARGE_MS = 720;
const FORK_THROW_MS = 520;
const FORK_OUTRO_MS = 620;

/** 魔法のフォーク専用攻撃: ため → 追いかけるカメラで投てき → 命中。戻り値は「命中の少しあと」に解決する。 */
function playMagicForkAttackEffect(
  attacker: BattleObject3DLike | null,
  target: BattleObject3DLike | null,
  stageNo: number,
  quality: number
): Promise<void> {
  return new Promise(resolve => {
    const scene = window.battleScene;
    if (!attacker || !target || !scene) { resolve(); return; }

    const strong = quality >= 1.4;
    const profile = BOSS_ENTRANCE_PROFILES[stageNo] || {
      element: 'light', motion: 'surge' as const, flash: '#fff0a8', flashPeak: 0.36, shake: 0.14,
    };
    const elementColor = ELEMENT_EFFECT_COLORS[profile.element] || 0xffe066;
    const colorHex = '#' + elementColor.toString(16).padStart(6, '0');
    const shaftMaterial = new THREE.MeshStandardMaterial({ color: 0x98661f, metalness: 0.55, roughness: 0.35 });
    const tineMaterial = new THREE.MeshStandardMaterial({
      color: elementColor, metalness: 0.58, roughness: 0.28,
      emissive: elementColor, emissiveIntensity: strong ? 0.5 : 0.32,
    });

    // --- フォーク本体 (outer=位置と向き / spinner=軸まわりの回転) ---
    const outer: any = markBattleTransient(new THREE.Group());
    outer.rotation.order = 'YXZ';
    const spinner: any = new THREE.Group();
    outer.add(spinner);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.62, 8), shaftMaterial);
    handle.position.y = -0.16;
    spinner.add(handle);
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.055, 0.065), tineMaterial);
    crossbar.position.y = 0.22;
    spinner.add(crossbar);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.065;
      const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.021, 0.24, 6), tineMaterial);
      tine.position.set(x, 0.36, 0);
      spinner.add(tine);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.021, 0.1, 6), tineMaterial);
      tip.position.set(x, 0.52, 0);
      spinner.add(tip);
    }
    // 後光(フォークの後ろでふくらむ光)
    const haloMat = new THREE.SpriteMaterial({ map: getForkGlowTexture(), color: elementColor, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.0 });
    const halo = new THREE.Sprite(haloMat);
    halo.position.y = 0.2;
    halo.scale.set(1.4, 1.4, 1);
    outer.add(halo);
    outer.traverse((obj: any) => { if (obj.isMesh) { obj.castShadow = false; obj.receiveShadow = false; } });
    outer.scale.setScalar(0.001);
    scene.add(outer);

    // --- 光の尾(使い回す小さな光の玉) ---
    const trail: any[] = [];
    const TRAIL_N = 14;
    for (let i = 0; i < TRAIL_N; i++) {
      const m = new THREE.SpriteMaterial({ map: getForkGlowTexture(), color: elementColor, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
      const sp: any = markBattleTransient(new THREE.Sprite(m));
      sp.scale.set(0.5, 0.5, 1);
      sp.visible = false;
      scene.add(sp);
      trail.push({ sp, life: 0 });
    }
    let trailHead = 0;

    // --- 足元の輪(ため) ---
    const ringMat = new THREE.MeshBasicMaterial({ color: elementColor, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const ring: any = markBattleTransient(new THREE.Mesh(new THREE.RingGeometry(0.82, 1.0, 40), ringMat));
    ring.rotation.x = -Math.PI / 2;
    scene.add(ring);

    // --- 位置関係 ---
    const ax = attacker.position.x, az = attacker.position.z;
    const side = ax >= 0 ? -1 : 1; // 画面の中央側から撮る(闘技場の外が映らない)
    const from = { x: ax, y: Math.max(0.85, attacker.position.y + 1.05), z: az + 0.1 };
    const hover = { x: ax, y: from.y + 0.5, z: az + 0.05 };
    const to = { x: target.position.x, y: 0.95, z: target.position.z };
    const tx = to.x - from.x, tz = to.z - from.z;
    const hLen = Math.hypot(tx, tz) || 1;
    const dirH = { x: tx / hLen, z: tz / hLen };
    const heading = Math.atan2(-tx, -tz);
    const flightPos = (u: number) => {
      const e = easeInCubic(u);
      const arc = Math.sin(u * Math.PI) * 0.55;
      return {
        x: hover.x + (to.x - hover.x) * e,
        y: hover.y + (to.y - hover.y) * e + arc,
        z: hover.z + (to.z - hover.z) * e,
      };
    };

    const T_THROW = FORK_CHARGE_MS;
    const T_IMPACT = FORK_CHARGE_MS + FORK_THROW_MS;
    const T_END = T_IMPACT + FORK_OUTRO_MS;
    const start = battleNow();

    // --- カメラ(battleCinematic: 毎フレーム battle-camera.ts が参照する) ---
    const camPose = (t: number) => {
      if (t < T_THROW) {
        // ① 味方を横から寄りで。ゆっくり近づく
        const p = easeOutCubic(Math.min(1, t / T_THROW));
        const d = 2.7 - 0.7 * p;
        return { px: ax + side * d, py: 1.0 + 0.2 * p, pz: az + 0.35, lx: ax, ly: 0.85 + 0.35 * p, lz: az - 0.15 };
      }
      if (t < T_IMPACT) {
        // ② 飛んでいくフォークを、少し後ろ上から追いかける
        const u = (t - T_THROW) / FORK_THROW_MS;
        const f = flightPos(u);
        return { px: f.x - dirH.x * 2.1 + side * 0.9, py: f.y + 0.8, pz: f.z - dirH.z * 2.1, lx: f.x + dirH.x * 1.6, ly: f.y - 0.05, lz: f.z + dirH.z * 1.6 };
      }
      // ③④ 命中: 敵へ寄る(衝撃でぐっと近づき、そのあとゆっくり引く)
      const k = t - T_IMPACT;
      const push = easeOutCubic(Math.min(1, k / 240));
      const pull = k > 380 ? easeOutCubic(Math.min(1, (k - 380) / 240)) : 0;
      const dist = 3.0 - 0.9 * push + 0.7 * pull;
      return { px: to.x - side * 1.3, py: 1.0 + 0.2 * pull, pz: to.z + dist, lx: to.x, ly: 1.0, lz: to.z };
    };
    window.battleCinematic = {
      active: true, start, compute: camPose,
      pos: new THREE.Vector3(), look: new THREE.Vector3(),
    };
    if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');

    const sfx = (name: string) => { const f = window.SFX && window.SFX[name]; if (typeof f === 'function') f(); };
    const flash = (color: string, peak: number) => { if (typeof window.triggerBattleFlash === 'function') window.triggerBattleFlash(color, peak); };
    const cleanupFns: Array<() => void> = [];
    let finished = false;
    let resolved = false;
    const settle = () => { if (!resolved) { resolved = true; resolve(); } };
    const finish = () => {
      if (finished) return;
      finished = true;
      if (window.battleCinematic) window.battleCinematic.active = false;
      window.battleCinematic = null;
      if (typeof removeCoopBanner === 'function') removeCoopBanner();
      if (typeof removeCoopAnimeFx === 'function') removeCoopAnimeFx();
      [outer, ring, ...trail.map(t => t.sp)].forEach((o: any) => {
        try { scene.remove(o); if (typeof window.disposeModel === 'function') window.disposeModel(o); } catch (e) { /* noop */ }
      });
      cleanupFns.forEach(fn => { try { fn(); } catch (e) { /* noop */ } });
      settle();
    };

    // ① の始まり: 技名・光・音
    if (typeof showCoopBanner === 'function') showCoopBanner('魔法のフォーク！', 'うみの精霊の力が、フォークに宿る', colorHex);
    if (typeof ensureCoopAnimeFx === 'function') ensureCoopAnimeFx(colorHex, profile.element);
    sfx('forkCharge');
    flash(colorHex, 0.18);

    let threwSound = false;
    let impacted = false;
    let bannerRemoved = false;
    (function frame() {
      if (finished) return;
      if (!window.battleState) { finish(); return; } // 戦闘が途中で終わったら片付けて終了
      const t = battleNow() - start;

      if (t < T_THROW) {
        // ①: 頭上に現れ、回りながら大きくなって光る。足元に輪が広がる
        const p = Math.min(1, t / T_THROW);
        const grow = easeOutBack(Math.min(1, p * 1.25));
        outer.position.set(hover.x, hover.y + 0.08 * Math.sin(p * Math.PI), hover.z);
        const aim = Math.max(0, (p - 0.78) / 0.22); // 最後の0.15秒で、敵のほうへ向きを変える
        const elev = Math.atan2(to.y - hover.y, hLen);
        outer.rotation.set((-Math.PI / 2 + elev) * aim, heading * aim, 0);
        spinner.rotation.y = p * p * 14;
        outer.scale.setScalar(Math.max(0.001, (0.5 + (strong ? 0.75 : 0.6) * grow)));
        haloMat.opacity = 0.55 * Math.min(1, p * 1.6);
        halo.scale.setScalar(0.8 + 0.8 * p);
        ring.position.set(ax, attacker.position.y + 0.06, az);
        const rp = (p * 1.4) % 1;
        ring.scale.setScalar(0.5 + 1.8 * rp);
        ringMat.opacity = 0.85 * (1 - rp) * Math.min(1, p * 3);
        if (typeof window.spawnElementEffect === 'function' && !(Math.floor(p * 10) % 4) && Math.random() < 0.18) window.spawnElementEffect(attacker, profile.element, { offsetY: 0.4 });
      } else if (t < T_IMPACT) {
        if (!bannerRemoved) { bannerRemoved = true; if (typeof removeCoopBanner === 'function') removeCoopBanner(); }
        if (!threwSound) { threwSound = true; sfx('forkThrow'); flash('#ffffff', 0.22); if (typeof window.triggerCameraShake === 'function') window.triggerCameraShake(0.1); }
        // ②: 加速しながら飛ぶ。軸まわりに高速回転し、光の尾を引く
        const u = (t - T_THROW) / FORK_THROW_MS;
        const f = flightPos(u);
        const nx = flightPos(Math.min(1, u + 0.02));
        const elev = Math.atan2(nx.y - f.y, Math.hypot(nx.x - f.x, nx.z - f.z));
        outer.position.set(f.x, f.y, f.z);
        outer.rotation.set(-Math.PI / 2 + elev, heading, 0);
        spinner.rotation.y += 0.9;
        outer.scale.setScalar(strong ? 1.35 : 1.2);
        haloMat.opacity = 0.5;
        halo.scale.setScalar(1.3);
        ringMat.opacity = Math.max(0, ringMat.opacity - 0.1);
        const tr = trail[trailHead]; trailHead = (trailHead + 1) % TRAIL_N;
        tr.sp.position.set(f.x, f.y, f.z); tr.sp.visible = true; tr.life = 1;
        trail.forEach((it) => {
          if (it.life <= 0) { it.sp.visible = false; return; }
          it.life -= 0.085;
          it.sp.material.opacity = Math.max(0, it.life) * 0.9;
          const sc = 0.25 + it.life * 0.7;
          it.sp.scale.set(sc, sc, 1);
        });
      } else {
        if (!impacted) {
          impacted = true;
          // ③ 命中: 一瞬止まり、光が弾ける
          if (typeof triggerHitStop === 'function') triggerHitStop(strong ? 150 : 110);
          if (typeof window.triggerCameraShake === 'function') window.triggerCameraShake(strong ? 0.5 : 0.36);
          flash('#ffffff', 0.5);
          setTimeout(() => flash(colorHex, strong ? 0.6 : 0.42), 90);
          if (typeof pulseCoopAnimeFx === 'function') pulseCoopAnimeFx(colorHex, true);
          if (typeof window.triggerShockwave === 'function') window.triggerShockwave();
          sfx('forkHit');
          if (typeof window.spawnElementEffect === 'function') {
            window.spawnElementEffect(target, profile.element, { skill: true, offsetY: 0.35 });
            setTimeout(() => window.spawnElementEffect && window.spawnElementEffect(target, profile.element, { skill: true, offsetY: 0.6 }), 100);
            setTimeout(() => window.spawnElementEffect && window.spawnElementEffect(target, profile.element, { skill: true, offsetY: 0.15 }), 200);
          }
          outer.visible = false;
          trail.forEach((it) => { it.sp.visible = false; });
          // 地面に広がる衝撃の輪
          ring.position.set(to.x, 0.06, to.z);
          ring.scale.setScalar(0.4);
          ringMat.opacity = 0.95;
          setTimeout(settle, 110); // ダメージ表示は命中の瞬間に出す。余韻のカメラはこのまま続ける
        }
        const k = t - T_IMPACT;
        ring.scale.setScalar(0.4 + (strong ? 4.2 : 3.2) * easeOutCubic(Math.min(1, k / 420)));
        ringMat.opacity = 0.95 * Math.max(0, 1 - k / 420);
        if (t >= T_END) { finish(); return; }
      }
      requestAnimationFrame(frame);
    })();
    // 万一 battleNow が止まったままでも、実時間で最大6秒で片付ける
    setTimeout(() => { if (!finished) finish(); }, (typeof window.FORK_REAL_CAP_MS === 'number') ? window.FORK_REAL_CAP_MS : 6000);
  });
}

/**
 * ボス必殺技: 口から放つ光線(ブレス)攻撃の演出。2026/08/16 追加(マロンライダー用)。
 * spawnUltimateWeaponFX(武器を召喚して振るう)とは別系統で、代わりに「溜め→発射→減衰」の
 * 光の柱をボスの口元からパーティ全体へ向けて伸ばす。triggerAttackMotion側の'breath'モーション
 * (しゃがむ→頭をもたげる)と並行して呼び出し、同じ命中フレームでビームの衝撃を出す。
 * @param {THREE.Object3D} mesh - ブレスを放つボスの3Dモデル
 * @param {string} element - 属性(ELEMENT_EFFECT_COLORSのキー。ビームの色に使う)
 * @param {object} dir - 攻撃方向 { x, z }(triggerAttackMotionと同じもの)
 */
function spawnBreathBeamFX(mesh: BattleObject3DLike, element: string, dir: { x?: number; z?: number }) {
  if (!mesh) return;
  const color = ELEMENT_EFFECT_COLORS[element] || 0x8a3fe0;

  const muzzleX = (mesh.userData.baseX !== undefined ? mesh.userData.baseX : mesh.position.x) + (dir.x || 0) * 0.5;
  const muzzleZ = (mesh.userData.baseZ !== undefined ? mesh.userData.baseZ : mesh.position.z) + (dir.z || 0) * 0.7;
  const muzzleY = 1.05;
  // パーティ全体 / 敵全体のどちらを薙ぎ払うかは dir の向きで判定する
  // (2026/08/16 修正: 仲間になったマロンライダーが使う場合はdir.z<0=敵側を狙うため、
  //  味方陣形の座標に固定していると敵と反対方向に発射されてしまっていた)
  const aimingAtAllies = (dir.z || 0) > 0;
  const targetX = 0, targetZ = aimingAtAllies ? (window.ALLY_BATTLE_Z ?? 0.2) : -2.4, targetY = aimingAtAllies ? 0.65 : 0.75;
  const dx = targetX - muzzleX, dz = targetZ - muzzleZ, dy = targetY - muzzleY;
  const fullLen = Math.max(0.5, Math.hypot(dx, dz, dy));
  const dirNorm = { x: dx / fullLen, y: dy / fullLen, z: dz / fullLen };

  const group: BattleObject3DLike = markBattleTransient(new THREE.Group());
  group.position.set(muzzleX, muzzleY, muzzleZ);
  // ビームをdirNorm方向へ向ける(デフォルトで+Y軸方向のジオメトリを、目的の向きへ回転させる)
  const upAxis = new THREE.Vector3(0, 1, 0);
  const targetVec = new THREE.Vector3(dirNorm.x, dirNorm.y, dirNorm.z);
  group.quaternion.setFromUnitVectors(upAxis, targetVec);
  battleScene.add(group);

  // 発射口できらめく、溜めの光球
  const chargeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
  const charge = new THREE.Mesh(new THREE.SphereGeometry(0.001, 10, 8), chargeMat);
  group.add(charge);

  // ビーム本体(芯の白light + 属性色の外側)。CylinderGeometryは中心軸がY方向なので、
  // 上のquaternion設定でそのままdirNorm方向を向く。長さ方向は最初0にしておき、発射時にY方向へ伸ばす。
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.16, 1, 10, 1, true), coreMat);
  core.position.y = 0.5; // 生成後にscale.yで実長を制御するため、原点(発射口)を基準に配置
  core.scale.y = 0.0001;
  group.add(core);

  const outerMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.55, 1, 12, 1, true), outerMat);
  outer.position.y = 0.5;
  outer.scale.y = 0.0001;
  group.add(outer);

  const isEnemyAttacker = (window.enemyBattleModels || []).includes(mesh);
  const duration = getAttackMotionDuration('breath', isEnemyAttacker);
  const strikeAt = getAttackMotionStrikeDelay('breath', isEnemyAttacker) / duration;
  const start = battleNow();
  let firedShake = false;
  (function animate() {
    const t = Math.min(1, (battleNow() - start) / duration);
    const chargeEnd = Math.max(0.2, strikeAt - 0.1);
    const fireEnd = Math.min(0.86, chargeEnd + (strikeAt - chargeEnd) / (0.5 / 1.8));

    if (t < chargeEnd) {
      const tp = t / chargeEnd;
      const s = 0.05 + tp * 0.16;
      charge.scale.set(s, s, s);
      charge.material.opacity = 0.5 + tp * 0.5;
    } else if (t < fireEnd) {
      const tp = (t - chargeEnd) / (fireEnd - chargeEnd);
      const grow = Math.min(1, tp * 1.8); // 伸びる動作自体は前半で終わらせ、後半は全長を維持
      charge.scale.set(0.2, 0.2, 0.2);
      charge.material.opacity = 1 - tp * 0.6;
      core.scale.y = Math.max(0.0001, grow * fullLen);
      outer.scale.y = Math.max(0.0001, grow * fullLen);
      const wobble = 1 + Math.sin(battleNow() * 0.045) * 0.12;
      core.scale.x = core.scale.z = wobble;
      outer.scale.x = outer.scale.z = 0.9 + Math.sin(battleNow() * 0.03) * 0.15;
      if (t >= strikeAt && !firedShake) {
        firedShake = true;
        triggerCameraShake(0.24);
        triggerBattleFlash('#f5ffe8', 0.5);
      }
    } else {
      const tp = (t - fireEnd) / (1 - fireEnd);
      charge.scale.set(0, 0, 0);
      core.material.opacity   = Math.max(0, 0.95 - tp * 1.1);
      outer.material.opacity  = Math.max(0, 0.45 - tp * 0.5);
      core.scale.y = fullLen;
      outer.scale.y = fullLen;
    }

    if (t >= 1) {
      try { battleScene.remove(group); disposeModel(group); } catch (e) { /* noop */ }
      return;
    }
    requestAnimationFrame(animate);
  })();
}

// 2026/09/16 追加: 攻撃モーション終了時に共通で差し込む「着地の弾み(バネの収束)」。
// strengthは技の勢いに応じて呼び出し側で加減する(通常攻撃は控えめ、bodyslam等の
// 大技は強め、など)。updateAttackMotions側のsettleAnim分岐が実際の見た目を担当する。
function triggerSettleBounce(mesh: BattleObject3DLike, strength: number = 1): void {
  if (!mesh) return;
  mesh.userData.settleAnim = { start: battleNow(), duration: 320, strength };
}
window.triggerSettleBounce = triggerSettleBounce;

/* ---------------------------------------------------------
   演出: 着弾の土ぼこり (2026/10/16 追加)
   攻撃が当たった足元から、ふわっと舞い上がって広がり、消えていく小さなほこり。
   「キャラが地面に立っていて、そこに衝撃が伝わった」という接地感を出す(フラッシュやゆれは画面全体の演出で、
   地面への衝撃は今まで表現が無かった)。色はステージの地面の色を明るくしたもの(白っぽい光の粒にならないよう、
   不透明度は最大0.6に抑える)。battleNow()の仮想時計に乗せているので、ヒットストップ中はほこりも一緒に止まる。
--------------------------------------------------------- */
let battleDustTexture: any = null;

function getBattleDustTexture(): any {
  if (battleDustTexture) return battleDustTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.4)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  battleDustTexture = new THREE.CanvasTexture(canvas);
  return battleDustTexture;
}

/**
 * ほこりの色: 必ず地面と見分けがつくように、地面の明るさで向きを変える。
 * 地面が明るいステージ(ステージ1のピンクなど)は、地面の色を少し暗く土っぽくした色。
 * 地面が暗いステージは、地面の色に白を半分まぜた明るい色。(「地面の色を明るくしただけ」だと、明るい地面では背景に溶けて見えなかった)
 */
function getBattleDustColor(): any {
  const stageNo = (typeof currentStageNo === 'number' && currentStageNo >= 1) ? currentStageNo : 1;
  const theme = (typeof window.getStageSkyTheme === 'function') ? window.getStageSkyTheme(stageNo) : null;
  const ground = new THREE.Color(theme ? theme.groundInner : '#d8d0c8');
  const luminance = 0.2126 * ground.r + 0.7152 * ground.g + 0.0722 * ground.b;
  if (luminance > 0.5) return ground.clone().multiplyScalar(0.55).lerp(new THREE.Color(0xa88a78), 0.35);
  return ground.clone().lerp(new THREE.Color(0xffffff), 0.5);
}

function spawnImpactDust(mesh: BattleObject3DLike, strength: number = 1): void {
  const bScene = window.battleScene;
  const tex = getBattleDustTexture();
  if (!bScene || !mesh || !tex) return;
  const density = (typeof window.getEffectDensity === 'function') ? window.getEffectDensity() : 1;
  const count = Math.max(3, Math.round((5 + 4 * strength) * density));
  // 足元の外周から出す: 体の中心から出すと、不透明な体の中に隠れて見えない(2026/10/16に撮影で発見)。
  // モデルの大きさ(足元の広がり)を測って、その外周に沿って並べる。
  const box = new THREE.Box3().setFromObject(mesh);
  const footprint = Math.max(0.35, Math.min(2.6, Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.5));
  const tint = getBattleDustColor();
  const group: BattleObject3DLike = markBattleTransient(new THREE.Group(), true);
  for (let i = 0; i < count; i++) {
    const material = new THREE.SpriteMaterial({ map: tex, color: tint, transparent: true, opacity: 0, depthWrite: false });
    const puff: BattleObject3DLike = new THREE.Sprite(material);
    // 戦闘の地面は transparent なので、半透明どうしは「カメラから遠い順」に描かれる。ほこりは地面の中心より奥にあると
    // 地面に上書きされて見えなくなる(2026/10/16に撮影で発見)。描画順を明示して、必ず地面の後に描く。
    (puff as any).renderOrder = 12;
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.6;
    puff.userData.x0 = Math.cos(angle) * footprint * 0.9;
    puff.userData.z0 = Math.sin(angle) * footprint * 0.75;
    puff.position.set(puff.userData.x0, 0.06, puff.userData.z0);
    puff.userData.vx = Math.cos(angle) * (0.5 + Math.random() * 0.7) * strength;
    puff.userData.vz = Math.sin(angle) * (0.5 + Math.random() * 0.7) * strength * 0.7 + 0.35; // カメラ側(+z)へ少し流す
    puff.userData.vy = 0.35 + Math.random() * 0.45;
    puff.userData.size0 = 0.16 + Math.random() * 0.1;
    puff.userData.size1 = (0.65 + Math.random() * 0.45) * (0.8 + 0.3 * strength);
    puff.scale.setScalar(puff.userData.size0);
    group.add(puff);
  }
  group.position.set(mesh.position.x, 0, mesh.position.z);
  bScene.add(group);

  const start = battleNow();
  const duration = 520;
  (function animateDust() {
    const t = (battleNow() - start) / duration;
    if (t >= 1 || !(group as any).parent) {
      try { bScene.remove(group); group.children.forEach((p: any) => p.material.dispose()); } catch (e) {}
      return;
    }
    const ease = 1 - (1 - t) * (1 - t); // 最初に勢いよく広がり、だんだん落ち着く
    const sec = duration / 1000;
    group.children.forEach((p: any) => {
      const u = p.userData;
      // フレームレートに左右されないよう、開始位置+速度×(減速しながら進む距離)の式で毎回求める
      p.position.x = u.x0 + u.vx * sec * ease * 0.6;
      p.position.z = u.z0 + u.vz * sec * ease * 0.6;
      p.position.y = 0.06 + u.vy * sec * ease * 0.6;
      p.scale.setScalar(u.size0 + (u.size1 - u.size0) * ease);
      p.material.opacity = 0.6 * Math.pow(1 - t, 1.5) * Math.min(1, t * 8);
    });
    requestAnimationFrame(animateDust);
  })();
}

function triggerHitReaction(mesh: BattleObject3DLike, opts?: { big?: boolean; element?: ElementKey; damage?: number; critical?: boolean; sourceMesh?: BattleObject3DLike | null }) {
  if (!mesh) return;
  if (typeof window.setCharacterEmotion === 'function') window.setCharacterEmotion(mesh, 'hurt', opts?.big || opts?.critical ? 680 : 450);
  // settleAnim(自分の攻撃モーション後の着地バウンド)が残っている状態で被弾した場合、
  // 優先度の都合でhitAnimの表示が遅延しないよう先に消しておく。
  delete mesh.userData.settleAnim;
  const big = opts && opts.big;
  const crit = opts && opts.critical;
  const source = opts?.sourceMesh;
  const dx = source && source.position ? mesh.position.x - source.position.x : 0;
  const dz = source && source.position ? mesh.position.z - source.position.z : 0;
  const distance = Math.hypot(dx, dz);
  const directionX = distance > 0.001 ? dx / distance : 0;
  const directionZ = distance > 0.001 ? dz / distance : ((mesh.userData.baseZ ?? mesh.position.z) < 0 ? -1 : 1);
  mesh.userData.hitAnim = { start: battleNow(), duration: crit ? 460 : 400, big, critical: crit, directionX, directionZ };
  try { triggerHitEmissiveFlash(mesh, !!(big || crit)); } catch (e) { /* 発光失敗時も処理は継続 */ }
  // 2026/09/11 追加: ヒットストップ(着弾の瞬間だけ全体を一瞬だけ止める演出技法)。
  // アクションゲームで「重み」を出す定番テクで、ボス撃破演出用に用意されていた
  // スローモーション基盤(setBattleSlowMotion)をそのまま流用できたため追加した。
  // battleNow()を使う演出(atkAnim/hitAnim等)は全部この仮想時計に乗っているので、
  // ここで一言呼ぶだけで攻撃モーション全体が一瞬止まる/粘るような効果になる。
  if (typeof setBattleSlowMotion === 'function') triggerHitStop(big ? 90 : 55);
  triggerCameraShake(crit ? 0.36 : big ? 0.28 : 0.16);
  if (typeof window.HAPTICS !== 'undefined') (big || crit ? window.HAPTICS.bigHit : window.HAPTICS.hit)();
  const flashColor = opts && opts.element
    ? ({
        fire: '#ff6b30', water: '#30a8ff', nature: '#50d050',
        dark: '#a050ff', light: '#ffe050',
      }[opts.element] || '#ffffff')
    : (big || crit ? '#ffe36b' : '#ffffff');
  triggerBattleFlash(flashColor, crit ? 0.8 : big ? 0.7 : 0.45);
  spawnImpactDust(mesh, big ? 1.5 : 1); // 2026/10/16 追加: 足元の土ぼこり
  if (typeof SFX !== 'undefined') {
    if (big && typeof SFX.hitBig === 'function') SFX.hitBig();
    else if (!big) {
      if (typeof SFX.hitByDamage === 'function') SFX.hitByDamage(opts?.damage ?? 0, opts?.critical ?? false);
      else if (typeof SFX.hit === 'function') SFX.hit();
    }
  }
}

function triggerDefendMotion(mesh: BattleObject3DLike) {
  if (!mesh) return;
  mesh.userData.defendAnim = { start: battleNow(), duration: 700 };
}

/** 2026/09/03 追加: 敵が倒れた瞬間の消滅演出(縮小しながら少し浮き上がって消える)。
 * ロジック上(battleState.enemies/enemyBattleModels)からは既に外れたモデルを受け取り、
 * アニメが終わったらonCompleteでシーンから片付ける。defeatingModelsに積んでおくことで
 * updateAttackMotions()のループに引き続き含める。 */
function triggerEnemyDefeatEffect(mesh: BattleObject3DLike, onComplete: () => void): void {
  if (!mesh) { onComplete(); return; }
  const mats: BattleObject3DLike['material'][] = [];
  mesh.traverse((o) => {
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.push(m));
  });
  mats.forEach((m) => { m.transparent = true; });
  mesh.userData.defeatAnim = { start: battleNow(), duration: 480, mats, onComplete };
  if (Array.isArray(window.defeatingModels)) window.defeatingModels.push(mesh);
  // 2026/10/16 追加: とどめの一撃は、通常の着弾(55ms)より少し長く止めて「倒した」手応えを出す
  triggerHitStop(110);
  if (typeof SFX !== 'undefined' && typeof SFX.enemyDefeat === 'function') SFX.enemyDefeat();
}

/** 2026/09/03 追加: 味方がひんしになった瞬間の演出(その場に少し沈み、色が薄くなる)。
 * 撃破と違って盤面には残り続ける(ふっかつの可能性があるため)ので、状態はmesh.userData.fainted
 * に持たせ、ふっかつ時はtriggerReviveVisualで元に戻す。 */
function triggerFaintEffect(mesh: BattleObject3DLike): void {
  if (!mesh || mesh.userData.fainted) return;
  mesh.userData.fainted = true;
  const mats: BattleObject3DLike['material'][] = [];
  mesh.traverse((o) => {
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.push(m));
  });
  mats.forEach((m) => { m.transparent = true; });
  mesh.userData.faintMats = mats;
  mesh.userData.faintAnim = { start: battleNow(), duration: 500 };
  // 3Dモデルの主人公は、素材の「倒れる動き」(後ろへ倒れて寝る)を流して、最後の姿勢のまま止める
  if (mesh.userData.isBlockyHero && typeof window.playBlockyHeroClip === 'function') window.playBlockyHeroClip(mesh, 'die', { hold: true });
  if (typeof SFX !== 'undefined' && typeof SFX.allyFaint === 'function') SFX.allyFaint();
}

/** ふっかつ時、faint演出を元に戻す */
function triggerReviveVisual(mesh: BattleObject3DLike): void {
  if (!mesh) return;
  mesh.userData.fainted = false;
  delete mesh.userData.faintAnim;
  mesh.position.y = 0;
  mesh.rotation.x = 0;
  if (mesh.userData.isBlockyHero && typeof window.resetBlockyHeroPose === 'function') window.resetBlockyHeroPose(mesh); // 寝た姿勢から立ち姿へ
  (mesh.userData.faintMats || []).forEach((m: any) => { m.opacity = 1; });
  delete mesh.userData.faintMats;
  if (typeof spawnReviveEffect === 'function') spawnReviveEffect(mesh);
}

/** 毎フレーム呼び出してバトルモデルのアニメを更新 */
/* ---------------------------------------------------------
   勝利ポーズ (2026/10/20 作り直し)
   以前は、1人ずつ順番に前へ出して、体をわずかに傾けるだけだった。しかも味方は敵のほう(=カメラに背中)を
   向いたままなので、背中が小さく揺れるだけに見え、「変な感じ」だった。
   今は、全員がカメラへ振り返り、そろって2回ジャンプしながら両腕を上げる。
   動きは「ポーズの進み具合」だけで決まる純粋関数(computeVictoryPose)。
--------------------------------------------------------- */
const VICTORY_POSE_MS = 1500;
const VICTORY_POSE_STAGGER_MS = 90;

interface VictoryPose { rotY: number; y: number; arm: number; spread: number; }

/** t: ポーズが始まってからの時間 ms / i: 何番目の味方か(回る向きを交互にする) */
function computeVictoryPose(t: number, i: number): VictoryPose {
  const dir = (i % 2 === 0) ? 1 : -1;
  const TURN = 280, HOP_FROM = 280, HOP_LEN = 500, HOPS = 2;
  const hopEnd = HOP_FROM + HOP_LEN * HOPS;
  if (t <= 0) return { rotY: Math.PI, y: 0, arm: 0, spread: 0 };
  // ① カメラのほうへ振り返る(半回転。最後は静止)
  const turnP = 1 - Math.pow(1 - Math.min(1, t / TURN), 3);
  const rotY = Math.PI + dir * Math.PI * turnP;
  // ② 両腕を上げる(振り返りながら上がり、ジャンプ中は上げたまま。最後にゆっくり下ろす)
  const raise = Math.min(1, Math.max(0, (t - 120) / 220));
  const lower = t > hopEnd ? Math.min(1, (t - hopEnd) / (VICTORY_POSE_MS - hopEnd)) : 0;
  const arm = raise * (1 - lower);
  // ③ 2回ジャンプ(着地ではy=0に戻る)
  let y = 0;
  if (t > HOP_FROM && t < hopEnd) y = 0.5 * Math.abs(Math.sin(Math.PI * (t - HOP_FROM) / HOP_LEN));
  // 腕を左右へ開く量(ジャンプのたびにゆっくり1回開閉。細かく震えない)
  const spread = arm * (0.2 + 0.18 * Math.abs(Math.sin(Math.PI * Math.max(0, t - HOP_FROM) / HOP_LEN)));
  return { rotY, y, arm, spread };
}

/** 勝利ポーズ中の味方1体に、姿勢を反映する */
function applyVictoryPose(mesh: BattleObject3DLike): void {
  const v = mesh.userData.victoryAnim as { start: number; delay: number; i: number } | undefined;
  if (!v) return;
  const t = battleNow() - v.start - v.delay;
  const pose = computeVictoryPose(t, v.i);
  // 3Dモデルの主人公: 腕を手で動かすので、動きのデータ(AnimationMixer)が腕を上書きしないよう止める
  if (mesh.userData.isBlockyHero) mesh.userData.blockyMixerPaused = true;
  mesh.rotation.y = pose.rotY;
  mesh.position.y = pose.y;
  if (mesh.userData.armL && mesh.userData.armR) {
    mesh.userData.armL.rotation.x = -2.9 * pose.arm;
    mesh.userData.armR.rotation.x = -2.9 * pose.arm;
    mesh.userData.armL.rotation.z = -pose.spread;
    mesh.userData.armR.rotation.z =  pose.spread;
  }
}
window.computeVictoryPose = computeVictoryPose;
window.applyVictoryPose = applyVictoryPose;
window.VICTORY_POSE_MS = VICTORY_POSE_MS;
window.VICTORY_POSE_STAGGER_MS = VICTORY_POSE_STAGGER_MS;

function updateAttackMotions() {
  const all = [...allyModels, ...enemyBattleModels.filter(Boolean), ...defeatingModels.filter(Boolean)];
  all.forEach(mesh => {
    if (!mesh) return;
    const baseScale = mesh.userData.baseScale || 1;
    const bx = mesh.userData.baseX !== undefined ? mesh.userData.baseX : mesh.position.x;
    const bz = mesh.userData.baseZ !== undefined ? mesh.userData.baseZ : mesh.position.z;

    // 2026/09/03 追加: 撃破の消滅演出(縮小+フェード)。終わったらonCompleteで片付ける。
    if (mesh.userData.defeatAnim) {
      const da = mesh.userData.defeatAnim;
      const t = Math.min(1, (battleNow() - da.start) / da.duration);
      const s = baseScale * (1 - t);
      mesh.scale.set(s, s, s);
      mesh.rotation.y += 0.3;
      mesh.position.y = 0.35 * Math.sin(t * Math.PI);
      (da.mats || []).forEach((m: any) => { m.opacity = 1 - t; });
      if (t >= 1) {
        delete mesh.userData.defeatAnim;
        const idx = defeatingModels.indexOf(mesh);
        if (idx !== -1) defeatingModels.splice(idx, 1);
        if (typeof da.onComplete === 'function') da.onComplete();
      }
      return;
    }

    // 2026/09/03 追加: ひんし状態。faintAnim(遷移中)以外は静止させ、通常のブレス等は行わない。
    // 2026/09/16 修正: 不透明度の着地点が0.45(中途半端に見える状態)だったため、
    // 沈み込み+傾きと合わさって「半透明の幽霊が戦場に居座り続ける」ように見えてしまい、
    // 「気持ち悪い」との指摘を受けた。0.15まで下げ、ほぼ見えない状態に寄せる
    // (仲間が誰か分かる最低限の輪郭だけは残す)。
    if (mesh.userData.fainted) {
      if (mesh.userData.faintAnim) {
        const fa = mesh.userData.faintAnim;
        const t = Math.min(1, (battleNow() - fa.start) / fa.duration);
        const ease = 1 - Math.pow(1 - t, 2);
        // 3Dモデルの主人公は、倒れる動き(素材)が体を寝かせるので、沈み込みと傾きは足さない(透明化だけ)
        if (!mesh.userData.isBlockyHero) {
          mesh.position.y = -0.16 * ease;
          mesh.rotation.x = 0.3 * ease;
        }
        (mesh.userData.faintMats || []).forEach((m: any) => { m.opacity = 1 - 0.85 * ease; });
        if (t >= 1) delete mesh.userData.faintAnim;
      }
      return;
    }

    // Entrance animation
    if (mesh.userData.enterAnim) {
      const ea = mesh.userData.enterAnim;
      const t  = Math.min(1, (battleNow() - ea.start) / ea.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      const s = ea.from + (ea.to - ea.from) * ease;
      mesh.scale.set(s, s, s);
      if (t >= 1) {
        mesh.scale.set(ea.to, ea.to, ea.to);
        delete mesh.userData.enterAnim;
      }
      return;
    }

    // 2026/10/14 追加: 栄養つき総攻撃の連携攻撃(battle-coop.ts)。位置・向き・大きさを演出の計算どおりに
    // 動かすので、他の動き(通常の攻撃モーションなど)は止めて、この味方はここで終わりにする。
    if (mesh.userData.coopAnim) {
      if (typeof window.applyCoopAllyPose === 'function') window.applyCoopAllyPose(mesh);
      return;
    }
    // 2026/10/20 追加: 勝利ポーズ(全員がカメラへ振り返り、ジャンプして腕を上げる)
    if (mesh.userData.victoryAnim) {
      applyVictoryPose(mesh);
      return;
    }

    if (mesh.userData.atkAnim) {
      const a = mesh.userData.atkAnim;
      const t = Math.min(1, (battleNow() - a.start) / a.duration);

      if (!a.attackSfxPlayed && t >= getAttackMotionSoundRatio(a.type, a.isEnemy)) {
        a.attackSfxPlayed = true;
        if (typeof SFX !== 'undefined' && typeof SFX.attack === 'function'
            && (!(window.battleCinematic && window.battleCinematic.active) || a.bossUltimate)) {
          SFX.attack(a.type);
        }
      }

      // 手足があるモデルなら腕の演出も少し入れる（振りかぶる・振り下ろすなど）
      if (mesh.userData.armL) {
        try {
          // 基本的なスイング量
          const swing = Math.sin(t * Math.PI);
          if (a.type === 'spin') {
            mesh.userData.armL.rotation.x = -swing * 1.1;
            mesh.userData.armR.rotation.x =  swing * 1.1;
          } else if (a.type === 'jump') {
            mesh.userData.armR.rotation.x = -swing * 1.0;
            mesh.userData.armL.rotation.x = -swing * 0.5;
          } else if (a.type === 'bodyslam') {
            // のしかかりは両腕を突き出すように
            const phase = Math.min(1, t / 0.35);
            mesh.userData.armL.rotation.x = -0.6 * phase;
            mesh.userData.armR.rotation.x = -0.6 * phase;
            // 少し外側にも広げる
            mesh.userData.armL.rotation.z = -0.25 * phase;
            mesh.userData.armR.rotation.z =  0.25 * phase;
          } else if (a.type === 'bolt') {
            // 2026/11/19 追加: 弾を撃つ前に両腕を上げて光を抱え、撃つ瞬間に前へ突き出す
            const launch = BOLT_MOTION.launch;
            const up = t < launch ? 1 - Math.pow(1 - t / launch, 2) : Math.max(0, 1 - (t - launch) / 0.22);
            const thrust = (t >= launch && t < launch + 0.12) ? Math.sin(((t - launch) / 0.12) * Math.PI) * 0.6 : 0;
            mesh.userData.armL.rotation.x = -(1.25 * up) + thrust;
            mesh.userData.armR.rotation.x = -(1.25 * up) + thrust;
            mesh.userData.armL.rotation.z = -0.35 * up;
            mesh.userData.armR.rotation.z =  0.35 * up;
          } else {
            // normal / default: 新しい「溜め→リリース」のタイミングに合わせて
            // 振りかぶってから一気に力強く振り下ろす動きにする
            const windupEnd  = 0.28;
            const releaseEnd = 0.55;
            let armSwing;
            if (t < windupEnd) {
              armSwing = -(t / windupEnd) * 0.65; // より深く後ろに振りかぶる
            } else if (t < releaseEnd) {
              const tp = (t - windupEnd) / (releaseEnd - windupEnd);
              armSwing = -0.65 + (1 - Math.pow(1 - tp, 3)) * 1.75; // 一気に力強く振り下ろす！
            } else {
              const tp = (t - releaseEnd) / (1 - releaseEnd);
              armSwing = 1.1 * (1 - tp); // 余韻を残して戻す
            }
            mesh.userData.armR.rotation.x = -armSwing * 1.1;
            mesh.userData.armL.rotation.x = -armSwing * 0.55;
          }

          // 属性ごとの追加ポーズ (例: 火はより大きく振りかぶる、水はためて跳ぶ)
          if (a.meta && a.meta.element) {
            const el = a.meta.element;
            if (el === 'fire') {
              // 火属性は腕をより大きく振りかぶらせる
              mesh.userData.armR.rotation.x *= 1.25;
              mesh.userData.armL.rotation.x *= 1.15;
            } else if (el === 'water') {
              // 水属性は両腕を抱えるようにためてから跳ぶ
              mesh.userData.armL.rotation.x -= Math.sin(t * Math.PI) * 0.12;
              mesh.userData.armR.rotation.x -= Math.sin(t * Math.PI) * 0.12;
            } else if (el === 'nature') {
              mesh.userData.armL.rotation.z += Math.sin(t * Math.PI) * 0.06;
              mesh.userData.armR.rotation.z -= Math.sin(t * Math.PI) * 0.06;
            }
          }

          // 2026/11/26: ボス必殺技は武器FXだけでなく、本人の構えも技ごとに変える。
          // 「ためる→発動→余韻」の比率を共通にしつつ、剣/拳/はさみ/槍/ブレスで
          // 腕の形を変えるため、遠目でもどのボス技か読み取りやすくする。
          if (a.bossUltimate) {
            const motion = a.bossMotion || a.type;
            const charge = Math.min(1, t / 0.38);
            const strikeAt = ATTACK_MOTION_STRIKE_RATIOS[a.type] ?? 0.5;
            const releaseStart = Math.max(0.38, strikeAt - 0.16);
            const release = t < releaseStart ? 0 : Math.min(1, (t - releaseStart) / Math.max(0.01, strikeAt - releaseStart));
            const settleStart = Math.min(0.92, strikeAt + 0.08);
            const settle = Math.max(0, 1 - Math.max(0, t - settleStart) / (1 - settleStart));
            if (motion === 'sword' || motion === 'dualblade' || motion === 'lavasword' || motion === 'naginata' || motion === 'goldscissors') {
              mesh.userData.armR.rotation.x = -1.05 * charge + 1.35 * release;
              mesh.userData.armL.rotation.x = -0.28 * charge + 0.35 * release;
              mesh.userData.armR.rotation.z = -0.42 * charge;
              mesh.userData.armL.rotation.z = 0.22 * charge;
            } else if (motion === 'pincer') {
              mesh.userData.armL.rotation.x = -0.72 * charge + 0.55 * release;
              mesh.userData.armR.rotation.x = -0.72 * charge + 0.55 * release;
              mesh.userData.armL.rotation.z = -0.58 * charge;
              mesh.userData.armR.rotation.z = 0.58 * charge;
            } else if (motion === 'spikes' || motion === 'dualspear' || motion === 'towershield') {
              mesh.userData.armL.rotation.x = -0.92 * charge + 0.72 * release;
              mesh.userData.armR.rotation.x = -0.92 * charge + 0.72 * release;
              mesh.userData.armL.rotation.z = 0.16 * charge;
              mesh.userData.armR.rotation.z = -0.16 * charge;
            } else if (motion === 'breath') {
              const open = Math.sin(Math.min(1, t / strikeAt) * Math.PI * 0.5);
              mesh.userData.armL.rotation.x = -0.48 * open;
              mesh.userData.armR.rotation.x = -0.48 * open;
              mesh.userData.armL.rotation.z = -0.5 * open;
              mesh.userData.armR.rotation.z = 0.5 * open;
            } else {
              // fist / breadclub / paddle / scepter: 両腕を高く掲げて叩きつける。
              mesh.userData.armL.rotation.x = -1.0 * charge + 1.1 * release;
              mesh.userData.armR.rotation.x = -1.0 * charge + 1.1 * release;
              mesh.userData.armL.rotation.z = -0.28 * charge;
              mesh.userData.armR.rotation.z = 0.28 * charge;
            }
            // 発動後は一気に戻さず、最後の16%でゆっくり余韻を残す。
            mesh.userData.armL.rotation.x *= settle;
            mesh.userData.armR.rotation.x *= settle;
            mesh.userData.armL.rotation.z *= settle;
            mesh.userData.armR.rotation.z *= settle;
          }
        } catch (e) {
          // 何かのモデルでarmノードが違う構成でも落ちないよう防御
        }
      }

      // 攻撃の演出エフェクトを攻撃者の身体で発生させる(一度だけ)。
      // (2026/07/27 修正: 今まで属性つきの技にしか出ていなかったが、
      //  無属性の通常攻撃も「技を出してる感」が薄かったので、控えめな白い衝撃波を追加した)
      try {
        if (a.meta && a.meta.element && !a.elementFxTriggered && t > 0.32) {
          a.elementFxTriggered = true;
          spawnElementEffect(mesh, a.meta.element, { skill: true, offsetY: 0.25 });
        } else if ((!a.meta || !a.meta.element) && !a.elementFxTriggered && t > 0.32) {
          a.elementFxTriggered = true;
          spawnElementEffect(mesh, 'light', { offsetY: 0.25 });
        }
      } catch (e) { /* noop */ }

      if (a.type === 'slash' || a.type === 'thrust' || a.type === 'clamp' || a.type === 'smash') {
        // 2026/08/14 追加: ボス専用武器モーション(剣・つち等)。
        // 実際の武器プロップの見た目/振り方はspawnUltimateWeaponFX側が担当し、
        // ここではボス本体の「構え→踏み込み→戻り」のシンプルな身体動作だけを付ける。
        const windupEnd = 0.28;
        const strikeEnd = a.type === 'clamp' ? 0.55 : a.type === 'smash' ? 0.56 : 0.5;
        if (t < windupEnd) {
          const tp = t / windupEnd;
          const side = a.type === 'slash' ? Math.sin(tp * Math.PI) * 0.12 : 0;
          mesh.position.x = a.baseX + side;
          mesh.position.z = a.baseZ - tp * (a.type === 'thrust' ? 0.18 : 0.12); // 技ごとに構えの深さを変える
          const s = baseScale * (1 - tp * 0.05);
          mesh.scale.set(s, s, s);
          if (a.type === 'smash') mesh.rotation.x = -tp * 0.2;
          if (a.type === 'thrust') mesh.rotation.x = -tp * 0.08;
        } else if (t < strikeEnd) {
          const tp = (t - windupEnd) / (strikeEnd - windupEnd);
          const eased = 1 - Math.pow(1 - tp, 2);
          const side = a.type === 'slash' ? Math.sin(tp * Math.PI) * 0.24 : 0;
          mesh.position.x = a.baseX + side;
          mesh.position.z = a.baseZ - (a.type === 'thrust' ? 0.18 : 0.12) + eased * (a.type === 'clamp' ? 0.15 : a.type === 'thrust' ? 0.46 : 0.35);
          const s = baseScale * (1 + eased * (a.type === 'clamp' ? 0.06 : 0.12));
          mesh.scale.set(s, s, s);
          if (a.type === 'smash') mesh.rotation.x = -0.15 + eased * 0.35;
          if (a.type === 'smash') mesh.position.y = Math.sin(tp * Math.PI) * 0.12;
          if (a.type === 'thrust') mesh.rotation.x = -0.08 + eased * 0.12;
          if (a.type === 'slash') mesh.rotation.y = eased * (mesh.rotation.y < 0 ? -0.5 : 0.5);
        } else {
          const tp = (t - strikeEnd) / (1 - strikeEnd);
          const easedBack = 1 - Math.pow(1 - tp, 3);
          mesh.position.x = a.baseX + (a.type === 'slash' ? 0.12 * (1 - easedBack) : 0);
          const peak = a.type === 'clamp' ? 0.03 : a.type === 'thrust' ? 0.34 : 0.23;
          mesh.position.z = a.baseZ + peak * (1 - easedBack);
          const s = baseScale * (1 + (a.type === 'clamp' ? 0.06 : 0.12) * (1 - easedBack));
          mesh.scale.set(s, s, s);
          mesh.rotation.x *= (1 - easedBack);
          mesh.rotation.y *= (1 - easedBack);
        }
        if (t >= 1) {
          mesh.position.set(a.baseX, 0, a.baseZ);
          mesh.scale.set(baseScale, baseScale, baseScale);
          mesh.rotation.x = 0; mesh.rotation.y = enemyBattleModels.includes(mesh) ? 0 : Math.PI;
          delete mesh.userData.atkAnim;
          if (typeof triggerSettleBounce === 'function') triggerSettleBounce(mesh, 1.1);
        }

      } else if (a.type === 'bodyslam') {
        const phase1End = 0.35;
        const phase2End = 0.70;
        if (t < phase1End) {
          const tp = t / phase1End;
          const s = baseScale * (1 + tp * 0.45);
          mesh.scale.set(s, s * (1 + tp * 0.25), s);
          mesh.position.z = a.baseZ - tp * 0.8;
          mesh.rotation.x = tp * 0.3;
          mesh.position.x = a.baseX;
        } else if (t < phase2End) {
          const tp = (t - phase1End) / (phase2End - phase1End);
          const squash = 1 - tp * 0.55;
          const s = baseScale * 1.45;
          mesh.scale.set(s * (1 + tp * 0.4), s * squash, s * (1 + tp * 0.4));
          mesh.position.z = a.baseZ - 0.8 + tp * 3.5;
          mesh.position.y = -tp * 0.25;
          mesh.rotation.x = 0.3 - tp * 0.6;
          mesh.position.x = a.baseX;
          if (tp > 0.85 && !a.shockwaveTriggered) {
            a.shockwaveTriggered = true;
            triggerShockwave();
            triggerCameraShake(0.35);
            triggerBattleFlash('#ff8830', 0.7);
          }
        } else {
          const tp = (t - phase2End) / (1 - phase2End);
          const bounce = Math.sin(tp * Math.PI) * 0.15;
          mesh.scale.set(baseScale * (1 + bounce * 0.1), baseScale * (1 - bounce * 0.05), baseScale * (1 + bounce * 0.1));
          mesh.position.z = a.baseZ + (1 - tp) * 2.7;
          mesh.position.y = Math.sin(tp * Math.PI) * 0.08;
          mesh.rotation.x = -(1 - tp) * 0.3;
          mesh.position.x = a.baseX;
        }
        if (t >= 1) {
          mesh.position.set(a.baseX, 0, a.baseZ);
          mesh.scale.set(baseScale, baseScale, baseScale);
          mesh.rotation.x = 0;
          delete mesh.userData.atkAnim;
          if (typeof triggerSettleBounce === 'function') triggerSettleBounce(mesh, 1.6);
        }

      } else if (a.type === 'spin') {
        // 2026/07/28 修正: 溜め→加速する回転→着地、の3段階にしてメリハリを出す。
        // ピーク(回転が最速になる瞬間)で軽いカメラシェイク+フラッシュを追加し、
        // 「技が当たった」感を出す(今までは単調なsinカーブの往復回転だけだった)
        const windupEnd = 0.2;
        if (t < windupEnd) {
          const tp = t / windupEnd;
          const s = baseScale * (1 - tp * 0.08); // 少し縮んで溜める
          mesh.scale.set(s, s, s);
          mesh.rotation.y = -tp * 0.5; // 逆方向に少しひねって溜める
          mesh.position.x = a.baseX;
          mesh.position.z = a.baseZ;
        } else {
          const tp = (t - windupEnd) / (1 - windupEnd);
          const lunge = Math.sin(tp * Math.PI) * 0.85;
          mesh.position.z = a.baseZ + a.dir.z * lunge + Math.sin(tp * Math.PI) * 0.12;
          mesh.position.x = a.baseX + a.dir.x * lunge;
          mesh.rotation.y = -0.5 + tp * Math.PI * 5.5; // 技ごとに回転の勢いを強める
          const s = baseScale * (1 + Math.sin(tp * Math.PI) * 0.2);
          mesh.scale.set(s, s, s);
          if (tp > 0.45 && tp < 0.6 && !a.shockwaveTriggered) {
            a.shockwaveTriggered = true;
            triggerCameraShake(0.16);
            triggerBattleFlash('#ffffff', 0.35);
          }
        }
        if (t >= 1) {
          mesh.position.set(a.baseX, 0, a.baseZ);
          mesh.scale.set(baseScale, baseScale, baseScale);
          mesh.rotation.y = enemyBattleModels.includes(mesh) ? 0 : Math.PI;
          delete mesh.userData.atkAnim;
          if (typeof triggerSettleBounce === 'function') triggerSettleBounce(mesh, 1.0);
        }

      } else if (a.type === 'jump') {
        // 2026/07/28 修正: ジャンプ前にしゃがむ溜めと、着地の瞬間の軽い衝撃を追加。
        // 今までは滑らかなsinカーブの放物線だけで「跳んで戻る」だけに見えがちだった。
        const crouchEnd = 0.16;
        if (t < crouchEnd) {
          const tp = t / crouchEnd;
          const s = baseScale * (1 - tp * 0.12);
          mesh.scale.set(s * 1.08, s * 0.85, s * 1.08); // 少し潰れてしゃがむ
          mesh.position.x = a.baseX;
          mesh.position.z = a.baseZ;
          mesh.position.y = 0;
        } else {
          const tp     = (t - crouchEnd) / (1 - crouchEnd);
          const lunge  = Math.sin(tp * Math.PI) * 0.7;
          const height = Math.sin(tp * Math.PI) * 0.85;
          mesh.position.x = a.baseX + a.dir.x * lunge + Math.sin(tp * Math.PI) * 0.08;
          mesh.position.z = a.baseZ + a.dir.z * lunge;
          mesh.position.y = height;
          // 空中では少し縦に伸びる、着地直前は潰れる
          const airStretch = height > 0.15 ? 1 + height * 0.12 : 1;
          const landSquash = tp > 0.85 ? 1 - (tp - 0.85) * 1.2 : 1;
          const s = baseScale * airStretch * landSquash;
          mesh.scale.set(s * (2 - airStretch), s * airStretch, s * (2 - airStretch));
          if (tp > 0.82 && !a.shockwaveTriggered) {
            a.shockwaveTriggered = true;
            triggerCameraShake(0.14);
          }
        }
        if (t >= 1) {
          mesh.position.set(a.baseX, 0, a.baseZ);
          mesh.scale.set(baseScale, baseScale, baseScale);
          delete mesh.userData.atkAnim;
          if (typeof triggerSettleBounce === 'function') triggerSettleBounce(mesh, 1.2);
        }

      } else if (a.type === 'breath') {
        // 2026/08/16 追加: マロンライダー(ステージ12ボス)の必殺技「いがいがスパーク」。
        // 「しゃがんで溜める→頭をもたげて 吐息(ビーム)を放つ→ゆっくり収まる」の3段階。
        // 実際のビームFX(spawnBreathBeamFX)は呼び出し側(battle-ui.js)が別途、
        // このモーションのstrike比率(ATTACK_MOTION_STRIKE_RATIOS.breath)に合わせて発火させる。
        const crouchEnd = 0.3;
        const rearEnd    = 0.78;
        if (t < crouchEnd) {
          const tp = t / crouchEnd;
          const s = baseScale * (1 - tp * 0.1);
          mesh.scale.set(s * 1.06, s * 0.82, s * 1.06); // 低く身構える
          mesh.rotation.x = -tp * 0.12; // わずかに前かがみ
          mesh.position.x = a.baseX;
          mesh.position.z = a.baseZ;
          mesh.position.y = 0;
        } else if (t < rearEnd) {
          const tp = (t - crouchEnd) / (rearEnd - crouchEnd);
          const rise = Math.sin(Math.min(1, tp * 1.6) * Math.PI * 0.5); // 素早く立ち上がり、その後は高い姿勢を保持
          mesh.position.y = rise * 0.32;
          mesh.position.z = a.baseZ + a.dir.z * rise * 0.35;
          mesh.position.x = a.baseX + a.dir.x * rise * 0.35;
          mesh.rotation.x = -0.12 + rise * 0.22; // 頭をもたげる(吐息を放つ姿勢)
          const s = baseScale * (0.9 + rise * 0.14);
          mesh.scale.set(s * 1.1, s * (1.02 + rise * 0.08), s * 1.1); // 胸を張って少し伸び上がる
          if (tp > 0.05 && !a.shockwaveTriggered) {
            a.shockwaveTriggered = true;
            triggerCameraShake(0.06);
          }
        } else {
          const tp = (t - rearEnd) / (1 - rearEnd);
          mesh.position.y = (1 - tp) * 0.32;
          mesh.position.z = a.baseZ + a.dir.z * (1 - tp) * 0.35;
          mesh.position.x = a.baseX + a.dir.x * (1 - tp) * 0.35;
          mesh.rotation.x = -0.12 + (1 - tp) * 0.22;
          const s = baseScale * (0.9 + (1 - tp) * 0.14 + tp * 0.1);
          mesh.scale.set(s * (1.1 - tp * 0.1), s * (1.02 + (1 - tp) * 0.08), s * (1.1 - tp * 0.1));
        }
        if (t >= 1) {
          mesh.position.set(a.baseX, 0, a.baseZ);
          mesh.scale.set(baseScale, baseScale, baseScale);
          mesh.rotation.x = 0;
          delete mesh.userData.atkAnim;
          if (typeof triggerSettleBounce === 'function') triggerSettleBounce(mesh, 0.9);
        }

      } else if (a.type === 'bolt') {
        // 2026/11/19 追加: 遠距離の弾の攻撃。溜め(のけぞって震える・大きくなる) → 撃つ(反動で前のめり) → 余韻。
        // 弾そのものは spawnBoltProjectileFX が飛ばす。ここは敵の体の動きだけ。前に出ないので、その場から撃つ。
        const launch = BOLT_MOTION.launch;
        const shotEnd = launch + 0.12;
        mesh.position.x = a.baseX;
        if (t < launch) {
          const tp = t / launch;
          const e = 1 - Math.pow(1 - tp, 2);
          mesh.rotation.x = -0.28 * e;
          mesh.position.y = 0.1 * e + Math.sin(tp * Math.PI * 14) * 0.012 * tp; // 力をためて小刻みに震える
          mesh.position.z = a.baseZ - a.dir.z * 0.1 * e;
          const s = baseScale * (1 + 0.12 * e);
          mesh.scale.set(s, s, s);
        } else if (t < shotEnd) {
          const tp = (t - launch) / (shotEnd - launch);
          const e = 1 - Math.pow(1 - tp, 3);
          mesh.rotation.x = -0.28 + 0.52 * e; // 撃った反動で前のめり
          mesh.position.y = 0.1 * (1 - e);
          mesh.position.z = a.baseZ - a.dir.z * 0.1 + a.dir.z * 0.3 * e;
          const s = baseScale * (1.12 - 0.12 * e);
          mesh.scale.set(s, s, s);
          if (!a.boltKickDone) { a.boltKickDone = true; triggerCameraShake(0.06); }
        } else {
          const tp = (t - shotEnd) / (1 - shotEnd);
          const e = 1 - Math.pow(1 - tp, 2);
          mesh.rotation.x = 0.24 * (1 - e);
          mesh.position.y = 0;
          mesh.position.z = a.baseZ + a.dir.z * 0.2 * (1 - e);
          mesh.scale.set(baseScale, baseScale, baseScale);
        }
        if (t >= 1) {
          mesh.position.set(a.baseX, 0, a.baseZ);
          mesh.rotation.x = 0;
          mesh.scale.set(baseScale, baseScale, baseScale);
          delete mesh.userData.atkAnim;
          if (typeof triggerSettleBounce === 'function') triggerSettleBounce(mesh, 0.9);
        }
      } else if (a.type === 'wobble') {
        const windupEnd = 0.25;
        if (t < windupEnd) {
          const tp = t / windupEnd;
          mesh.rotation.z = Math.sin(tp * Math.PI * 8) * 0.15;
          mesh.scale.set(baseScale * (1 + tp * 0.1), baseScale * (1 - tp * 0.2), baseScale * (1 + tp * 0.1));
          mesh.position.z = a.baseZ - a.dir.z * 0.1;
          mesh.position.x = a.baseX;
        } else {
          const tp = (t - windupEnd) / (1 - windupEnd);
          const lunge = Math.sin(tp * Math.PI) * 0.85;
          mesh.position.z = a.baseZ + a.dir.z * lunge;
          mesh.position.x = a.baseX + a.dir.x * lunge;
          mesh.rotation.z = Math.sin(tp * Math.PI * 12) * 0.2;
          mesh.position.y = Math.max(0, Math.sin(tp * Math.PI * 4) * 0.15);
          mesh.scale.set(baseScale, baseScale, baseScale);
        }
        if (t >= 1) {
          mesh.position.set(a.baseX, 0, a.baseZ);
          mesh.position.y = 0;
          mesh.rotation.z = 0;
          delete mesh.userData.atkAnim;
          if (typeof triggerSettleBounce === 'function') triggerSettleBounce(mesh, 0.8);
        }
      } else if (a.type === 'roll') {
        const windupEnd = 0.2;
        if (t < windupEnd) {
          const tp = t / windupEnd;
          mesh.rotation.x = -tp * 0.3;
          mesh.position.z = a.baseZ - a.dir.z * 0.2;
          mesh.position.x = a.baseX;
        } else {
          const tp = (t - windupEnd) / (1 - windupEnd);
          const lunge = Math.sin(tp * Math.PI) * 0.85;
          mesh.position.z = a.baseZ + a.dir.z * lunge;
          mesh.position.x = a.baseX + a.dir.x * lunge;
          mesh.rotation.x = tp * Math.PI * 4;
          mesh.position.y = -0.05 * Math.sin(tp * Math.PI);
        }
        if (t >= 1) {
          mesh.position.set(a.baseX, 0, a.baseZ);
          mesh.position.y = 0;
          mesh.rotation.x = 0;
          delete mesh.userData.atkAnim;
          if (typeof triggerSettleBounce === 'function') triggerSettleBounce(mesh, 1.0);
        }
      } else if (a.type === 'slap' || a.type === 'claw' || a.type === 'headbutt' || a.type === 'doubleSlap') {
        // 2026/11/26: 敵固有の近接攻撃。共通の振り下ろしだけにせず、
        // 腕を「引く→手を出す→余韻で戻す」順に動かして、平手打ち・爪・頭突きを読み取れるようにする。
        const windupEnd = a.type === 'headbutt' ? 0.28 : 0.30;
        const strikeEnd = a.type === 'doubleSlap' ? 0.76 : 0.66;
        if (t < windupEnd) {
          const tp = t / windupEnd;
          const eased = 1 - Math.pow(1 - tp, 2);
          mesh.position.x = a.baseX - a.dir.x * eased * 0.18;
          mesh.position.z = a.baseZ - a.dir.z * eased * 0.16;
          mesh.position.y = a.type === 'headbutt' ? 0 : Math.sin(tp * Math.PI) * 0.035;
          if (a.type === 'headbutt') {
            mesh.rotation.x = -0.18 * eased;
            mesh.scale.set(baseScale * (1 - eased * 0.06), baseScale * (1 - eased * 0.12), baseScale * (1 - eased * 0.06));
          } else {
            mesh.rotation.y = (enemyBattleModels.includes(mesh) ? 0 : Math.PI) + (a.type === 'claw' ? 0.16 : -0.12) * eased;
            mesh.scale.set(baseScale * (1 - eased * 0.04), baseScale * (1 + eased * 0.035), baseScale * (1 - eased * 0.04));
          }
        } else if (t < strikeEnd) {
          const tp = (t - windupEnd) / (strikeEnd - windupEnd);
          const eased = 1 - Math.pow(1 - tp, 3);
          const first = a.type !== 'doubleSlap' || tp < 0.5;
          const beat = a.type === 'doubleSlap' ? (tp < 0.5 ? tp * 2 : (tp - 0.5) * 2) : tp;
          const impact = Math.sin(Math.min(1, beat) * Math.PI);
          const reach = a.type === 'headbutt' ? 1.04 : a.type === 'claw' ? 0.92 : 0.82;
          mesh.position.x = a.baseX + a.dir.x * (reach * eased);
          mesh.position.z = a.baseZ + a.dir.z * (reach * eased);
          mesh.position.y = a.type === 'headbutt' ? Math.sin(beat * Math.PI) * 0.14 : impact * 0.045;
          if (a.type === 'headbutt') {
            mesh.rotation.x = -0.18 + eased * 0.42;
            mesh.scale.set(baseScale * (1 + impact * 0.18), baseScale * (1 - impact * 0.08), baseScale * (1 + impact * 0.18));
          } else if (mesh.userData.armL && mesh.userData.armR) {
            if (a.type === 'claw') {
              const claw = first ? impact : -impact;
              mesh.userData.armL.rotation.x = -0.75 * eased + claw * 1.25;
              mesh.userData.armR.rotation.x = -0.75 * eased - claw * 1.25;
              mesh.userData.armL.rotation.z = 0.58 * eased;
              mesh.userData.armR.rotation.z = -0.58 * eased;
            } else {
              const hand = first ? impact : -impact;
              mesh.userData.armR.rotation.x = -0.45 * eased + hand * 1.55;
              mesh.userData.armL.rotation.x = -0.20 * eased - hand * 0.35;
              mesh.userData.armR.rotation.z = -0.38 * eased + hand * 0.34;
              mesh.userData.armL.rotation.z = 0.18 * eased;
            }
          }
          if (a.type === 'doubleSlap' && tp >= 0.25 && !a.firstStrikeFx) {
            a.firstStrikeFx = true;
            triggerCameraShake(0.08);
          }
          if (a.type === 'doubleSlap' && tp >= 0.75 && !a.secondStrikeFx) {
            a.secondStrikeFx = true;
            triggerCameraShake(0.11);
          }
        } else {
          const tp = (t - strikeEnd) / (1 - strikeEnd);
          const easedBack = 1 - Math.pow(1 - tp, 3);
          mesh.position.x = a.baseX + a.dir.x * 0.18 * (1 - easedBack);
          mesh.position.z = a.baseZ + a.dir.z * 0.18 * (1 - easedBack);
          mesh.position.y = Math.sin(tp * Math.PI) * 0.035;
          mesh.rotation.x *= 1 - easedBack;
          mesh.rotation.y = (enemyBattleModels.includes(mesh) ? 0 : Math.PI) + ((mesh.rotation.y || 0) - (enemyBattleModels.includes(mesh) ? 0 : Math.PI)) * (1 - easedBack);
        }
        if (t >= 1) {
          mesh.position.set(a.baseX, 0, a.baseZ);
          mesh.scale.set(baseScale, baseScale, baseScale);
          mesh.rotation.x = 0;
          mesh.rotation.y = enemyBattleModels.includes(mesh) ? 0 : Math.PI;
          mesh.rotation.z = 0;
          delete mesh.userData.atkAnim;
          if (typeof triggerSettleBounce === 'function') triggerSettleBounce(mesh, a.type === 'headbutt' ? 1.0 : 0.8);
        }
      } else {
        // 通常攻撃: 溜め(振りかぶり)→ 一気に繰り出す → 戻る、の3段階モーションに変更
        // (2026/07/27 修正: 以前は単調な往復の突進(sinカーブ1本)だけで、
        //  「前に出て突進してるだけ」に見えがちだったため、技を繰り出している
        //  感じが出るよう、溜めと加速感のあるリリースを追加した)
        // 2026/08/16 修正: 「敵の近接攻撃が、もっと味方まで歩いてきてから
        // 繰り出すようにしてほしい」との要望を受け、敵が攻撃するときだけ
        // 「溜め」だった最初の区間を「歩いて近づく」区間に置き換えた
        // (durationもtriggerAttackMotion側でenemyNormalDuration=1650msに延長済み)。
        // 味方の通常攻撃(isEnemy:false)は従来どおりの「軽く後ろに溜める」動き。
        const windupEnd  = a.isEnemy ? 0.5 : 0.28;
        const releaseEnd = a.isEnemy ? 0.72 : 0.55;
        if (t < windupEnd) {
          const tp = t / windupEnd;
          if (a.isEnemy) {
            // 歩いて近づく: 距離の大半(0→0.62)をここで詰める。
            // sin波の上下動+左右のわずかな揺れで、一歩ずつ踏み出しているように見せる。
            const eased = 1 - Math.pow(1 - tp, 2); // だんだん加速しながら近づく
            const approach = eased * 0.62;
            mesh.position.x = a.baseX + a.dir.x * approach;
            mesh.position.z = a.baseZ + a.dir.z * approach;
            const stepBob = Math.abs(Math.sin(tp * Math.PI * 3.5)) * 0.05; // 足取りの上下動
            mesh.position.y = stepBob;
            const s = baseScale * (1 + Math.sin(tp * Math.PI * 3.5) * 0.02); // 一歩ごとの軽い伸縮
            mesh.scale.set(s, s, s);
            mesh.rotation.x = 0;
            // 歩み寄りに合わせて足も交互に動かす
            if (mesh.userData.legL && mesh.userData.legR) {
              const step = Math.sin(tp * Math.PI * 5.0) * 0.55;
              mesh.userData.legL.rotation.x = step;
              mesh.userData.legR.rotation.x = -step;
            }
            // 腕の振りかぶりは、歩み寄りの終盤(直前)にまとめて行う
            if (mesh.userData.armL && tp > 0.7) {
              const swingTp = (tp - 0.7) / 0.3;
              mesh.userData.armR.rotation.x = -swingTp * 0.85;
              mesh.userData.armL.rotation.x = -swingTp * 0.45;
            }
          } else {
            // 味方は軽く身を沈め、右腕を大きく後ろへ振りかぶる
            const pull = Math.sin(tp * Math.PI * 0.5) * 0.22;
            mesh.position.x = a.baseX - a.dir.x * pull;
            mesh.position.z = a.baseZ - a.dir.z * pull;
            mesh.position.y = -Math.sin(tp * Math.PI * 0.5) * 0.04;
            const s = baseScale * (1 - tp * 0.05);
            mesh.scale.set(s * 1.03, s * 0.94, s * 1.03);
            mesh.rotation.x = -tp * 0.08;
            if (mesh.userData.armR) {
              mesh.userData.armR.rotation.x = -tp * 1.45;
              mesh.userData.armR.rotation.z = tp * 0.35;
            }
            if (mesh.userData.armL) {
              mesh.userData.armL.rotation.x = tp * 0.45;
            }
            if (mesh.userData.legL && mesh.userData.legR) {
              mesh.userData.legL.rotation.x = -tp * 0.35;
              mesh.userData.legR.rotation.x = tp * 0.45;
            }
          }
        } else if (t < releaseEnd) {
          const tp    = (t - windupEnd) / (releaseEnd - windupEnd);
          const eased = 1 - Math.pow(1 - tp, 3); // 味方・敵ともに鋭い加速ダッシュで踏み込む
          const lungeFrom = a.isEnemy ? 0.62 : -0.22;
          const lungeTo   = a.isEnemy ? 1.18 : 1.32;
          const lunge = lungeFrom + eased * (lungeTo - lungeFrom);
          mesh.position.x = a.baseX + a.dir.x * lunge;
          mesh.position.z = a.baseZ + a.dir.z * lunge;
          mesh.position.y = a.isEnemy ? Math.max(0, (1 - eased)) * 0.02 : Math.sin(tp * Math.PI) * 0.08;
          const s = baseScale * (0.95 + eased * 0.18);
          mesh.scale.set(s, s, s);
          mesh.rotation.x = -0.06 + eased * 0.14; // 体ごと倒しすぎず腕の振りを主役にする
          if (mesh.userData.armR) {
            mesh.userData.armR.rotation.x = -1.45 + eased * 2.85; // 大きく前へ振り抜く
            mesh.userData.armR.rotation.z = 0.35 - eased * 0.55;
          }
          if (mesh.userData.armL) {
            mesh.userData.armL.rotation.x = 0.45 - eased * 0.95;
          }
          if (mesh.userData.legL && mesh.userData.legR) {
            mesh.userData.legL.rotation.x = -0.35 + eased * 0.85;
            mesh.userData.legR.rotation.x = 0.45 - eased * 0.85;
          }
        } else {
          const tp        = (t - releaseEnd) / (1 - releaseEnd);
          const easedBack = 1 - Math.pow(1 - tp, 3);
          const peak       = a.isEnemy ? 1.18 : 1.32;
          const lunge      = peak * (1 - easedBack);
          mesh.position.x = a.baseX + a.dir.x * lunge;
          mesh.position.z = a.baseZ + a.dir.z * lunge;
          // 味方は軽やかなバックステップの跳ね戻りで着地する
          mesh.position.y = a.isEnemy ? 0 : Math.sin(tp * Math.PI) * 0.14;
          const s = baseScale * (1.13 - easedBack * 0.13);
          mesh.scale.set(s, s, s);
          mesh.rotation.x = 0.08 * (1 - easedBack);
          if (mesh.userData.armR) {
            mesh.userData.armR.rotation.x = 1.40 * (1 - easedBack);
            mesh.userData.armR.rotation.z = -0.20 * (1 - easedBack);
          }
          if (mesh.userData.armL) {
            mesh.userData.armL.rotation.x = -0.50 * (1 - easedBack);
          }
          if (mesh.userData.legL && mesh.userData.legR) {
            mesh.userData.legL.rotation.x = 0.50 * (1 - easedBack);
            mesh.userData.legR.rotation.x = -0.40 * (1 - easedBack);
          }
        }
        if (t >= 1) {
          mesh.position.set(a.baseX, 0, a.baseZ);
          mesh.scale.set(baseScale, baseScale, baseScale);
          mesh.rotation.x = 0;
          if (mesh.userData.armR) { mesh.userData.armR.rotation.x = 0; mesh.userData.armR.rotation.z = 0; }
          if (mesh.userData.armL) { mesh.userData.armL.rotation.x = 0; mesh.userData.armL.rotation.z = 0; }
          if (mesh.userData.legL) mesh.userData.legL.rotation.x = 0;
          if (mesh.userData.legR) mesh.userData.legR.rotation.x = 0;
          delete mesh.userData.atkAnim;
          if (typeof triggerSettleBounce === 'function') triggerSettleBounce(mesh, 0.7);
        }
      }
    } else if (mesh.userData.settleAnim) {
      // 2026/09/16 追加: 「着地オーバーシュート(動きの最後に少し行き過ぎて戻る、
      // バネっぽい動き)がほしい」との要望を受けて追加。既存のatkAnim各分岐は
      // どれも最後にt>=1でピッタリ基準位置/スケールへ戻すだけ(オーバーシュート無し)
      // だったので、各分岐を書き換える代わりに、攻撃モーション終了時に共通で
      // 差し込める「着地後のひと弾み」を1つだけ用意する方式にした。
      // 減衰する正弦波(バネの動き)でスケールを基準値より一瞬だけ行き過ぎさせてから収束させる。
      const sa = mesh.userData.settleAnim;
      const t = Math.min(1, (battleNow() - sa.start) / sa.duration);
      const decay = 1 - t;
      const wobble = Math.sin(t * Math.PI * 2.4) * 0.07 * sa.strength * decay * decay;
      const s = baseScale * (1 + wobble);
      mesh.scale.set(s, s * (1 - wobble * 0.6), s);
      mesh.position.x = bx;
      mesh.position.z = bz;
      mesh.position.y = Math.max(0, -wobble) * 0.5;
      if (t >= 1) {
        mesh.scale.set(baseScale, baseScale, baseScale);
        mesh.position.set(bx, 0, bz);
        delete mesh.userData.settleAnim;
      }
    } else if (mesh.userData.hitAnim) {
      const h = mesh.userData.hitAnim;
      const t = Math.min(1, (battleNow() - h.start) / h.duration);
      // 被弾時の衝撃スケール(潰れ・跳ね返り)
      const squash = Math.sin(t * Math.PI);
      const s = baseScale * (1 - squash * (h.critical ? 0.22 : h.big ? 0.18 : 0.14));
      mesh.scale.set(s * (1 + squash * 0.12), s * (1 - squash * 0.15), s * (1 + squash * 0.12));

      // 左右の衝撃ブレ
      const shake = Math.sin(t * Math.PI * 6) * (h.critical ? 0.12 : h.big ? 0.09 : 0.06) * (1 - t);
      const dirX = h.directionX ?? 0;
      const dirZ = h.directionZ ?? (bz < 0 ? -1 : 1);
      const knockPower = h.critical ? 0.36 : h.big ? 0.26 : 0.18;
      const knockEased = t < 0.22 ? (t / 0.22) : 1 - Math.pow((t - 0.22) / 0.78, 2);
      mesh.position.x = bx + knockEased * knockPower * dirX - shake * dirZ;
      mesh.position.z = bz + knockEased * knockPower * dirZ + shake * dirX;

      // 衝撃でのけぞる角度
      mesh.rotation.x = -knockEased * (h.critical ? 0.26 : h.big ? 0.18 : 0.12) * (dirZ < 0 ? -1 : 1);

      if (t >= 1) {
        mesh.scale.set(baseScale, baseScale, baseScale);
        mesh.position.set(bx, 0, bz);
        mesh.rotation.x = 0;
        delete mesh.userData.hitAnim;
      }
    } else if (mesh.userData.defendAnim) {
      const d = mesh.userData.defendAnim;
      const t = Math.min(1, (battleNow() - d.start) / d.duration);
      const dip = Math.sin(t * Math.PI) * 0.14;
      const s   = baseScale * (1 + dip * 0.4);
      mesh.scale.set(s, s * (1 - dip * 0.5), s);
      mesh.position.y = -dip * 0.5;
      mesh.position.x = bx;
      mesh.position.z = bz;
      if (t >= 1) {
        mesh.scale.set(baseScale, baseScale, baseScale);
        mesh.position.set(bx, 0, bz);
        delete mesh.userData.defendAnim;
      }
    } else {
      // 待機中のブレス・戦闘構えアニメーション
      const breathPhase = battleNow() / 1000;
      const isAllyIdle = allyModels.includes(mesh);
      if (isAllyIdle) {
        const activeBoost = mesh.userData.isCommandActive ? 1.35 : 1.0;
        const bounce = Math.abs(Math.sin(breathPhase * 2.8 + mesh.id)) * 0.045 * activeBoost;
        mesh.position.y = bounce;
        const breathScale = 1 + Math.sin(breathPhase * 2.8 + mesh.id) * 0.018;
        mesh.scale.set(baseScale * breathScale, baseScale / breathScale, baseScale * breathScale);
        mesh.rotation.x = mesh.userData.isCommandActive ? 0.06 : 0.02;
        mesh.rotation.z = 0;
        // 味方の待機構え: 腕を軽く構えてリズムに合わせて揺らす
        if (mesh.userData.armL && mesh.userData.armR) {
          const sway = Math.sin(breathPhase * 2.8 + mesh.id) * 0.16;
          mesh.userData.armR.rotation.x = -0.35 + sway;
          mesh.userData.armL.rotation.x = 0.22 - sway;
          mesh.userData.armR.rotation.z = -0.14;
          mesh.userData.armL.rotation.z = 0.14;
        }
        if (mesh.userData.legL && mesh.userData.legR) {
          mesh.userData.legL.rotation.x *= 0.8;
          mesh.userData.legR.rotation.x *= 0.8;
        }
      } else {
        // 敵の待機モーション: 静止させず、手足をぶんぶん振って臨場感を出す
        const enemyCycle = breathPhase * 4.2 + mesh.id;
        mesh.position.y = Math.abs(Math.sin(enemyCycle * 0.7)) * 0.055;
        const breathScale = 1 + Math.sin(enemyCycle) * 0.022;
        mesh.scale.set(baseScale * breathScale, baseScale / breathScale, baseScale * breathScale);
        mesh.rotation.z = Math.sin(enemyCycle * 0.5) * 0.045;
        mesh.rotation.x = Math.sin(enemyCycle) * 0.03;
        if (mesh.userData.armL && mesh.userData.armR) {
          const swing = Math.sin(enemyCycle) * 0.42;
          mesh.userData.armL.rotation.x = swing;
          mesh.userData.armR.rotation.x = -swing;
          mesh.userData.armL.rotation.z = -0.22 + Math.cos(enemyCycle) * 0.12;
          mesh.userData.armR.rotation.z = 0.22 - Math.cos(enemyCycle) * 0.12;
        }
        if (mesh.userData.legL && mesh.userData.legR) {
          const step = Math.sin(enemyCycle) * 0.26;
          mesh.userData.legL.rotation.x = -step;
          mesh.userData.legR.rotation.x = step;
        }
      }
    }
  });

  // 全メッシュの更新が終わったあと、コマンド選択中の足元リングと攻撃アニメ状態を更新する
  const activeCmdAlly = allyModels.find(m => m && m.visible && m.userData && m.userData.isCommandActive && !m.userData.atkAnim) || null;
  if (typeof updateCommandTurnRing === 'function') updateCommandTurnRing(activeCmdAlly);
  const anyAtkLeft = [...allyModels, ...enemyBattleModels.filter(Boolean)].some(m => m && m.userData && m.userData.atkAnim);
  if (!anyAtkLeft && !battleCameraActionLocked) {
    // すべての攻撃アニメが終わったらカメラのアクションバリアントをリセット
    // (演出シーケンス中はbattleCameraActionLockedが立っているのでここでは戻さない)
    battleActionVariant = 'default';
  }
  updateCameraShake();
}

/* ---------------------------------------------------------
   ボスの第2形態(フォームチェンジ) (2026/08/11 追加)
   初回の撃破ダメージを受けた瞬間に一度だけ発動し、いったん倒れた後に
   見た目(色・大きさ)・攻撃力を変化させて復帰する。対象ボスの設定は
   config.js の BOSS_PHASE2_CONFIGS を参照。
--------------------------------------------------------- */
function maybeTriggerBossPhase2(e: BattleEnemy): void {
  if (!e || !e.isBoss || e.isPhase2 || e.hp > 0) return;
  // 2026/11/26 追加: 「いま進行中の戦闘」に属していて、まだ戦闘から取り除かれていない敵だけを対象にする。
  // 前の戦闘の敵オブジェクトや、すでに倒れて取り除かれた敵で、第2形態が誤発動しないようにする。
  const currentBattle = window.battleState;
  if (!currentBattle || !Array.isArray(currentBattle.enemies) || !currentBattle.enemies.includes(e)) return;
  if (e.alive === false) return;
  const phase2Configs = window.BOSS_PHASE2_CONFIGS;
  if (typeof phase2Configs === 'undefined') return;
  const cfg = phase2Configs[e.enemyTypeIdx as number];
  if (!cfg) return;

  e.isPhase2 = true;
  e.alive = true;
  // 第1形態は「倒された」ことを明確にしてから、第2形態のHPで復帰させる。
  // reviveHpPct が未設定の既存ボスは50%復帰に統一する。
  const reviveHpPct = (typeof (cfg as any).reviveHpPct === 'number')
    ? (cfg as any).reviveHpPct : 0.5;
  e.hp = Math.max(1, Math.round(e.maxHp * Math.max(0.1, Math.min(0.9, reviveHpPct))));
  (e as any).defeatHandled = false;
  e.type = Object.assign({}, e.type, {
    atk: Math.round((e.type.atk || 0) * (cfg.atkMult || 1)),
    phase2MoveName: cfg.phase2MoveName || e.type.phase2MoveName,
    phase2UltimateDesc: cfg.phase2UltimateDesc || e.type.phase2UltimateDesc,
    phase2Dialogue: cfg.phase2Dialogue || e.type.phase2Dialogue,
  });

  // 見た目の変化: バトル用モデルを再着色 + 一回り大きくする
  const getEnemyMeshFn = window.enemyMeshFor;
  const mesh = (typeof getEnemyMeshFn === 'function') ? getEnemyMeshFn(e) : null;
  if (mesh) {
    if (typeof window.applyColorVariantToMesh === 'function') {
      window.applyColorVariantToMesh(mesh, cfg.colorHex, cfg.emissiveHex, cfg.colorIntensity || 0.5);
    }
    const newScale = (mesh.userData.baseScale || 1) * (cfg.scaleMult || 1);
    mesh.scale.set(newScale, newScale, newScale);
    mesh.userData.baseScale = newScale;
  }

  // 演出: 画面フラッシュ + カメラシェイク + バナー + ログ
  if (typeof window.triggerBattleFlash === 'function') window.triggerBattleFlash('#ff2222', 0.55);
  if (typeof window.triggerCameraShake === 'function') window.triggerCameraShake(0.24);
  if (typeof window.showSkillBanner === 'function') window.showSkillBanner(cfg.bannerText || `${e.type.name} 形態変化！`, 'fire');
  if (typeof window.SFX !== 'undefined' && window.SFX.bossAppear) window.SFX.bossAppear();
  if (typeof window.log === 'function') window.log(cfg.logText || `<b>${e.type.name}の 様子が おかしい…！</b>`);
  // 第2形態への移行時に専用台詞を一度だけ流す。主人公以外の会話と同じ
  // 「ほにゃほにゃ」系の発声チップも、台詞ごとに鳴らす。
  const phase2Dialogue = Array.isArray(cfg.phase2Dialogue) ? cfg.phase2Dialogue : [];
  if (phase2Dialogue.length > 0) {
    (e as any).phase2DialogueShown = true;
    // 2026/11/26 修正: 生 setTimeout から setBattleTimeout に変更。
    // 戦闘終了/切り替え時に clearAllBattleTimeouts() で確実にキャンセルされるようにする。
    // 以前は battleState チェックがあったものの、次の戦闘が始まると battleState が復活するため
    // 「前の戦闘の第2形態セリフが次の戦闘に流れる」バグがあった。
    const setBT = (typeof window.setBattleTimeout === 'function') ? window.setBattleTimeout : setTimeout;
    phase2Dialogue.forEach((line: string, index: number) => {
      setBT(() => {
        if (!window.battleState || e.alive === false || !e.isPhase2) return;
        if (typeof window.log === 'function') window.log(`<span style="color:var(--red);">${line}</span>`);
        if (typeof window.SFX !== 'undefined' && typeof window.SFX.dialogueBlip === 'function') {
          window.SFX.dialogueBlip(index % 2 === 0 ? 0.05 : -0.04);
        }
      }, 360 + index * 620);
    });
  }
  if (typeof window.updateHpBar === 'function') window.updateHpBar();
}

/* ---------------------------------------------------------
   おにぎりロード専用必殺技「おにぎりシャイニングバード」演出 (2026/08/15 追加)
--------------------------------------------------------- */
function spawnOnigiriRainFX(targetMesh: BattleObject3DLike): void {
  const bScene = window.battleScene;
  if (!targetMesh || !bScene) return;
  const group: BattleObject3DLike = markBattleTransient(new THREE.Group());
  const riceMat = new THREE.MeshStandardMaterial({ color: 0xf5efe0, flatShading: true, roughness: 0.8 });
  const noriMat = new THREE.MeshStandardMaterial({ color: 0x14190f, flatShading: true, roughness: 0.9 });

  const count = 6 + Math.floor(Math.random() * 3); // 6〜8個
  const items: BattleObject3DLike[] = [];
  for (let i = 0; i < count; i++) {
    const onigiri: BattleObject3DLike = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.2, 3, 1), riceMat);
    body.rotation.y = Math.random() * Math.PI;
    onigiri.add(body);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.165, 0.08, 3, 1), noriMat);
    band.position.y = -0.02;
    band.rotation.y = body.rotation.y;
    onigiri.add(band);

    onigiri.position.set(
      (Math.random() - 0.5) * 1.0,
      2.6 + Math.random() * 0.9 + i * 0.12,
      (Math.random() - 0.5) * 0.5
    );
    onigiri.userData.fallSpeed = 5.5 + Math.random() * 1.8;
    onigiri.userData.spin = (Math.random() - 0.5) * 9;
    onigiri.userData.landed = false;
    group.add(onigiri);
    items.push(onigiri);
  }

  group.position.set(targetMesh.position.x, 0, targetMesh.position.z);
  bScene.add(group);

  const start = battleNow();
  let shookOnce = false;
  (function animateOnigiriRain() {
    const elapsed = battleNow() - start;
    let allLanded = true;
    items.forEach(it => {
      if (!it.userData.landed) {
        it.position.y -= it.userData.fallSpeed * 0.016;
        it.rotation.z += it.userData.spin * 0.016;
        if (it.position.y <= 0.1) {
          it.position.y = 0.1;
          it.userData.landed = true;
        } else {
          allLanded = false;
        }
      }
    });
    if (!shookOnce && elapsed > 250) {
      if (typeof window.triggerCameraShake === 'function') window.triggerCameraShake(0.16);
      shookOnce = true;
    }
    if (!allLanded && elapsed < 1400) {
      requestAnimationFrame(animateOnigiriRain);
    } else {
      setTimeout(() => { try { bScene.remove(group); const disposeFn = window.disposeModel; if (disposeFn) disposeFn(group); } catch (err) { /* noop */ } }, 260);
    }
  })();
}

window.ELEMENT_EFFECT_COLORS = ELEMENT_EFFECT_COLORS;
window.spawnElementEffect = spawnElementEffect;
window.spawnHealEffect = spawnHealEffect;
window.spawnWhiteHealRing = spawnWhiteHealRing;
window.showBattleResourceCallout = showBattleResourceCallout;
window.spawnReviveEffect = spawnReviveEffect;
window.spawnSkillChargeEffect = spawnSkillChargeEffect;
window.triggerSupportSkillMotion = triggerSupportSkillMotion;
window.triggerItemUseMotion = triggerItemUseMotion;
window.spawnSupportSkillEffect = spawnSupportSkillEffect;
window.triggerSweetPotatoCheerEffect = triggerSweetPotatoCheerEffect;
window.triggerEnemyEnterAnimation = triggerEnemyEnterAnimation;
window.playBossEntranceCinematic = playBossEntranceCinematic;
window.BOSS_ENTRANCE_PROFILES = BOSS_ENTRANCE_PROFILES;
window.playMagicForkAttackEffect = playMagicForkAttackEffect;
window.WEAPON_MOTION_DURATIONS = WEAPON_MOTION_DURATIONS;
window.ENEMY_NORMAL_MOTION_DURATION = ENEMY_NORMAL_MOTION_DURATION;
window.ATTACK_MOTION_STRIKE_RATIOS = ATTACK_MOTION_STRIKE_RATIOS;
window.triggerAttackMotion = triggerAttackMotion;
window.triggerHitReaction = triggerHitReaction;
window.triggerDefendMotion = triggerDefendMotion;
window.triggerEnemyDefeatEffect = triggerEnemyDefeatEffect;
window.triggerFaintEffect = triggerFaintEffect;
window.triggerReviveVisual = triggerReviveVisual;
window.updateAttackMotions = updateAttackMotions;
// battle-ui.ts のHP更新から呼ばれるフォームチェンジ判定を、実行時にも公開する。
// これが無いと静的には第2形態の処理が存在していても、実戦では判定が常にスキップされる。
window.maybeTriggerBossPhase2 = maybeTriggerBossPhase2;
window.spawnOnigiriRainFX = spawnOnigiriRainFX;
window.spawnUltimateWeaponFX = spawnUltimateWeaponFX;
window.spawnBreathBeamFX = spawnBreathBeamFX;

// 2026/08/28 追加: const宣言がwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.ULTIMATE_WEAPON_CONFIGS = ULTIMATE_WEAPON_CONFIGS;

// 2026/09/16 追加: 「コイン/経験値の獲得数字が一瞬で確定表示されるのは味気ない」との
// 指摘を受けて追加した汎用カウントアップ演出。battleNow()(バトル中のスローモーション
// 仮想時計)ではなく、実時間のperformance.now()で動かす — 戦闘終了後のリザルト画面で
// 使う想定のため、バトル側のスロー状態に影響されたくない。
// イージングは減速カーブ(ease-out)で、数字が「シャリシャリ」っと減速しながら止まる感じにする。
function animateNumberCountUp(
  el: HTMLElement,
  target: number,
  opts: { duration?: number; delay?: number; prefix?: string; suffix?: string } = {}
): void {
  if (!el) return;
  const duration = opts.duration ?? 600;
  const delay    = opts.delay ?? 0;
  const prefix   = opts.prefix ?? '';
  const suffix   = opts.suffix ?? '';
  const run = () => {
    const startTime = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3); // cubic ease-out
      const value = Math.round(target * eased);
      el.textContent = `${prefix}${value}${suffix}`;
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = `${prefix}${target}${suffix}`; // 誤差防止で最後にきっちり確定値へ
      }
    };
    requestAnimationFrame(step);
  };
  if (delay > 0) setTimeout(run, delay); else run();
}
window.animateNumberCountUp = animateNumberCountUp;
