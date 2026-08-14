/* =========================================================
   battle-effects.js — バトル: 属性エフェクト・入場演出・攻撃モーション
   (旧 battle.js を分割 / 2026/08/03 リファクタ)
   内容: 属性ごとの攻撃エフェクト, 入場ズームイン演出, 各キャラの攻撃モーション定義
   依存: battle-scene.js, battle-camera.js
   読み込み順: battle-scene.js → battle-camera.js → battle-effects.js → ...
========================================================= */

/* ---------------------------------------------------------
   属性エフェクト (2026/07/25 追加)
   炎=火柱状のコーン、水=水しぶきの球、自然=舞う葉っぱ、
   闇=紫の結晶、光=金色の粒子。命中したモデルの位置に一瞬だけ噴き出す。
--------------------------------------------------------- */
const ELEMENT_EFFECT_COLORS = {
  fire: 0xff5522, water: 0x3fa8ff, nature: 0x4fae4f, dark: 0x8a3fe0, light: 0xffe066,
};

function spawnElementEffect(targetMesh, element, opts = {}) {
  if (!targetMesh || !element) return;
  const color = ELEMENT_EFFECT_COLORS[element] || 0xffffff;
  const group = new THREE.Group();
  const skillBoost = opts.skill ? 1.8 : 1.0;
  const count = opts.skill ? (element === 'nature' ? 18 : element === 'water' ? 22 : 18)
                          : (element === 'nature' ? 9 : element === 'water' ? 12 : 10);

  for (let i = 0; i < count; i++) {
    let geo;
    if (element === 'fire')        geo = new THREE.ConeGeometry((0.05 + Math.random() * 0.04) * skillBoost, (0.2 + Math.random() * 0.14) * skillBoost, 6);
    else if (element === 'water')  geo = new THREE.SphereGeometry((0.045 + Math.random() * 0.035) * skillBoost, 6, 6);
    else if (element === 'nature') geo = new THREE.BoxGeometry(0.09 * skillBoost, 0.09 * skillBoost, 0.015 * skillBoost);
    else if (element === 'dark')   geo = new THREE.OctahedronGeometry(0.07 * skillBoost);
    else                           geo = new THREE.SphereGeometry(0.045 * skillBoost, 6, 6); // light

    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
    const p = new THREE.Mesh(geo, mat);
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
  battleScene.add(group);

  // スキル演出用の追加エフェクト: 火なら火球の余韻、海なら波のリング
  if (opts.skill) {
    if (element === 'fire') {
      const ringGeo = new THREE.RingGeometry(0.2, 0.4, 32);
      const ringMat = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.copy(targetMesh.position);
      ring.position.y += 0.06;
      battleScene.add(ring);
      // ringアニメ
      const ringStart = performance.now();
      (function animateRing() {
        const rt = (performance.now() - ringStart) / 420;
        if (rt >= 1) { try { battleScene.remove(ring); disposeModel(ring); } catch (e) {} ; return; }
        ring.scale.set(1 + rt * 1.6, 1 + rt * 1.6, 1);
        ring.material.opacity = 0.45 * (1 - rt);
        requestAnimationFrame(animateRing);
      })();
    } else if (element === 'water') {
      const rippleGeo = new THREE.RingGeometry(0.08, 0.2, 32);
      const rippleMat = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.42, side: THREE.DoubleSide });
      const ripple = new THREE.Mesh(rippleGeo, rippleMat);
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.copy(targetMesh.position);
      ripple.position.y += 0.02;
      battleScene.add(ripple);
      const rStart = performance.now();
      (function animateRipple() {
        const rt = (performance.now() - rStart) / 520;
        if (rt >= 1) { try { battleScene.remove(ripple); disposeModel(ripple); } catch (e) {} ; return; }
        ripple.scale.set(1 + rt * 2.4, 1 + rt * 2.4, 1);
        ripple.material.opacity = 0.42 * (1 - rt);
        requestAnimationFrame(animateRipple);
      })();
    } else if (element === 'nature') {
      // 自然: 2本のツタの輪が逆回転しながら締め付けるように回る
      const vineGroup = new THREE.Group();
      for (let i = 0; i < 2; i++) {
        const ringGeo = new THREE.TorusGeometry(0.28, 0.018, 6, 24);
        const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 2 + (i === 0 ? 0.35 : -0.35);
        vineGroup.add(ring);
      }
      vineGroup.position.copy(targetMesh.position);
      vineGroup.position.y += 0.35;
      battleScene.add(vineGroup);
      const vStart = performance.now();
      (function animateVine() {
        const vt = (performance.now() - vStart) / 620;
        if (vt >= 1) { try { battleScene.remove(vineGroup); disposeModel(vineGroup); } catch (e) {} ; return; }
        vineGroup.children[0].rotation.z += 0.22;
        vineGroup.children[1].rotation.z -= 0.22;
        vineGroup.scale.setScalar(1 + vt * 0.5);
        vineGroup.children.forEach(r => { r.material.opacity = 0.75 * (1 - vt); });
        requestAnimationFrame(animateVine);
      })();
    } else if (element === 'dark') {
      // 闇: 中心に収縮していく紫の"のみこむ"球体オーラ
      const voidGeo = new THREE.SphereGeometry(0.5, 12, 12);
      const voidMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, wireframe: true });
      const voidOrb = new THREE.Mesh(voidGeo, voidMat);
      voidOrb.position.copy(targetMesh.position);
      voidOrb.position.y += 0.3;
      battleScene.add(voidOrb);
      const dStart = performance.now();
      (function animateVoid() {
        const dt = (performance.now() - dStart) / 560;
        if (dt >= 1) { try { battleScene.remove(voidOrb); disposeModel(voidOrb); } catch (e) {} ; return; }
        const s = 1.4 - dt * 1.1; // だんだん縮んで吸い込まれる
        voidOrb.scale.setScalar(Math.max(0.05, s));
        voidOrb.rotation.y += 0.25;
        voidOrb.material.opacity = 0.32 * (1 - dt);
        requestAnimationFrame(animateVoid);
      })();
    } else if (element === 'light') {
      // 光: 十字に伸びる光の筋 + 拡大する輪
      const rayGroup = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const rayGeo = new THREE.PlaneGeometry(0.06, 0.9);
        const rayMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
        const ray = new THREE.Mesh(rayGeo, rayMat);
        ray.rotation.z = (Math.PI / 4) * i;
        rayGroup.add(ray);
      }
      rayGroup.position.copy(targetMesh.position);
      rayGroup.position.y += 0.3;
      battleScene.add(rayGroup);
      const lStart = performance.now();
      (function animateRay() {
        const lt = (performance.now() - lStart) / 460;
        if (lt >= 1) { try { battleScene.remove(rayGroup); disposeModel(rayGroup); } catch (e) {} ; return; }
        rayGroup.rotation.z += 0.05;
        rayGroup.scale.setScalar(1 + lt * 0.8);
        rayGroup.children.forEach(r => { r.material.opacity = 0.55 * (1 - lt); });
        requestAnimationFrame(animateRay);
      })();
    }
  }

  const start    = performance.now();
  const duration = opts.skill ? 720 : 550;
  (function animateEffect() {
    const t = (performance.now() - start) / duration;
    if (t >= 1) { try { battleScene.remove(group); disposeModel(group); } catch (e) {} ; return; }
    group.children.forEach(p => {
      p.position.x += p.userData.vel.x * 0.016;
      p.position.y += p.userData.vel.y * 0.016;
      p.position.z += p.userData.vel.z * 0.016;
      p.userData.vel.y -= 0.05; // 重力
      p.rotation.x += 0.2; p.rotation.y += 0.15;
      p.material.opacity = 0.95 * (1 - t);
    });
    requestAnimationFrame(animateEffect);
  })();
}

/**
 * きずぐすり使用時の専用モーション (2026/08/03 追加)
 * 足元から緑色の光の粒が螺旋を描きながら立ちのぼり、やわらかい輪が広がる。
 * 属性攻撃エフェクト(spawnElementEffect)とは別に、回復専用の演出として用意した。
 */
function spawnHealEffect(mesh, opts = {}) {
  if (!mesh || !battleScene) return;
  const color = (typeof opts.color === 'number') ? opts.color : 0x5be07a; // 2026/08/14 修正: MPのくすり等で色を指定できるように
  const group = new THREE.Group();
  const count = 16;
  for (let i = 0; i < count; i++) {
    const p = new THREE.Mesh(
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
  battleScene.add(group);

  // 足元に広がる淡いリング
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.1, 0.3, 28),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.copy(mesh.position);
  ring.position.y += 0.03;
  battleScene.add(ring);

  const start    = performance.now();
  const duration = 750;
  (function animateHeal() {
    const t = (performance.now() - start) / duration;
    if (t >= 1) {
      try { battleScene.remove(group); disposeModel(group); } catch (e) {}
      try { battleScene.remove(ring); disposeModel(ring); } catch (e) {}
      return;
    }
    group.children.forEach(p => {
      p.userData.angle += 0.06;
      p.position.x = Math.cos(p.userData.angle) * p.userData.radius * (1 - t * 0.3);
      p.position.z = Math.sin(p.userData.angle) * p.userData.radius * 0.6 * (1 - t * 0.3);
      p.position.y += p.userData.riseSpeed * 0.016;
      p.material.opacity = 0.9 * (1 - t);
    });
    ring.scale.setScalar(1 + t * 1.8);
    ring.material.opacity = 0.5 * (1 - t);
    requestAnimationFrame(animateHeal);
  })();
}

/**
 * ふっかつのくすり使用時の専用モーション (2026/08/03 追加)
 * きずぐすりより派手に: 金色の光の柱が上から降りてきて、粒子も多め・長め。
 */
function spawnReviveEffect(mesh, opts = {}) {
  if (!mesh || !battleScene) return;
  spawnHealEffect(mesh, opts); // 足元の粒子演出は共通で使う

  const color = 0xffd24a;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.35, 1.8, 16, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
  );
  beam.position.copy(mesh.position);
  beam.position.y += 0.9;
  battleScene.add(beam);

  const start    = performance.now();
  const duration = 800;
  (function animateBeam() {
    const t = (performance.now() - start) / duration;
    if (t >= 1) { try { battleScene.remove(beam); disposeModel(beam); } catch (e) {} ; return; }
    beam.rotation.y += 0.1;
    beam.material.opacity = 0.5 * (1 - t);
    beam.scale.x = beam.scale.z = 1 + t * 0.4;
    requestAnimationFrame(animateBeam);
  })();
}


/**
 * とくぎ発動前の「ため」演出: 使い手の足元から属性色の粒子が
 * 渦を巻きながら立ちのぼる。攻撃が飛んでいく前の一瞬に再生する。
 * (2026/07/28 追加)
 */
function spawnSkillChargeEffect(model, element) {
  if (!model) return;
  const color = ELEMENT_EFFECT_COLORS[element] || 0xffe066;
  const count = 16;
  const group = new THREE.Group();

  for (let i = 0; i < count; i++) {
    const geo = new THREE.SphereGeometry(0.035 + Math.random() * 0.025, 6, 6);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const p = new THREE.Mesh(geo, mat);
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
  battleScene.add(group);

  const start    = performance.now();
  const duration = 560;
  (function animateCharge() {
    const t = (performance.now() - start) / duration;
    if (t >= 1 || !battleScene.children.includes(group)) {
      try { battleScene.remove(group); disposeModel(group); } catch (e) {}
      return;
    }
    group.children.forEach(p => {
      p.userData.angle  += p.userData.speed * 0.016;
      p.userData.radius *= 0.965; // だんだん中心に寄っていく
      p.position.x = Math.cos(p.userData.angle) * p.userData.radius;
      p.position.z = Math.sin(p.userData.angle) * p.userData.radius;
      p.position.y += p.userData.riseY;
      p.material.opacity = 0.9 * (1 - t);
    });
    requestAnimationFrame(animateCharge);
  })();
}

/* ---------------------------------------------------------
   演出: 入場ズームイン (バトル開始時に敵が飛び込んでくる演出)
--------------------------------------------------------- */
function triggerEnemyEnterAnimation() {
  enemyBattleModels.forEach(m => {
    if (!m) return;
    const startScale = m.userData.baseScale || 1;
    m.scale.set(startScale * 3.5, startScale * 3.5, startScale * 3.5);
    m.userData.enterAnim = {
      start: performance.now(), duration: 650,
      from: startScale * 3.5, to: startScale,
    };
  });
}

/* ---------------------------------------------------------
   アタックモーション
--------------------------------------------------------- */
function triggerAttackMotion(mesh, dir, type = 'normal', meta = {}) {
  if (!mesh) return;
  const bx = mesh.userData.baseX !== undefined ? mesh.userData.baseX : mesh.position.x;
  const bz = mesh.userData.baseZ !== undefined ? mesh.userData.baseZ : mesh.position.z;
  // 2026/08/14 追加: ボス専用武器モーション(slash/thrust/clamp/smash)の尺。
  // 武器プロップ側(spawnUltimateWeaponFX)のduration(1500ms)と合わせている
  const WEAPON_MOTION_DURATIONS = { slash: 1500, thrust: 1300, clamp: 1400, smash: 1600 };
  const duration = type === 'bodyslam' ? 1800 : type === 'spin' ? 1450 : type === 'jump' ? 1350
    : WEAPON_MOTION_DURATIONS[type] || 1150;

  // 2026/08/06 追加: 「敵が攻撃してくるときにもっと近づける」との要望を受け、
  // 敵モデルが攻撃する時だけ踏み込み距離を大きくする。
  // 各モーション種別は dir の大きさに比例して踏み込み量を計算しているため、
  // ここで dir を伸ばすだけで全モーション共通で「敵がより深く踏み込む」ようになる。
  const isEnemyAttacker = (typeof enemyBattleModels !== 'undefined') && enemyBattleModels.includes(mesh);
  const atkDir = isEnemyAttacker ? { x: dir.x * 1.45, z: dir.z * 1.45 } : dir;

  mesh.userData.atkAnim = {
    start:    performance.now(),
    duration,
    dir: atkDir,
    type,
    baseX: bx,
    baseZ: bz,
    baseY: mesh.position.y,
    meta: meta || {},
  };

  // モーションに合わせてカメラバリアントを変更（演出用）
  battleActionVariant = variantForMotion(type);
  // 他のアニメが終わるまで action モードを維持（呼び出し側で setBattleCameraMode('action') すること）
}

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
};

/** style:'slash'/'thrust'/'smash' 用の一体型武器メッシュを組み立てる */
function buildUltimateWeaponMesh(weaponKey, color) {
  const g = new THREE.Group();
  const mat = (c, opts = {}) => new THREE.MeshStandardMaterial({
    color: c, flatShading: true, metalness: opts.metalness ?? 0.35, roughness: opts.roughness ?? 0.5,
  });
  const glowMat = c => new THREE.MeshBasicMaterial({ color: c });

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
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 0.1), mat(color));
    box.position.y = 0.3;
    g.add(box);
  }
  return g;
}

/** style:'clamp' 用の左右2パーツ武器(ハサミ・ツメ)を組み立てる */
function buildUltimateClampParts(weaponKey, color) {
  const gold = weaponKey === 'goldscissors';
  const group = new THREE.Group();
  const arm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.08, 0.28, 8),
    new THREE.MeshStandardMaterial({ color: gold ? 0x8a6a18 : 0x6a4020, flatShading: true, roughness: gold ? 0.3 : 0.7, metalness: gold ? 0.6 : 0.05 })
  );
  arm.position.y = 0.14;
  group.add(arm);

  const bladeMat = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: gold ? 0.3 : 0.55, metalness: gold ? 0.7 : 0.15 });
  function buildHalf(sign) {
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
 * 同時に呼び出す想定(演出のタイミングを合わせるため、duration=1500msで統一)。
 * @param {THREE.Object3D} mesh - 武器を振るうボスの3Dモデル
 * @param {string} weaponKey - ULTIMATE_WEAPON_CONFIGSのキー(ボスのtype.ultimateMotion)
 * @param {object} dir - 攻撃方向 { x, z }(triggerAttackMotionと同じもの)
 */
function spawnUltimateWeaponFX(mesh, weaponKey, dir) {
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
  group.position.set(anchorX, anchorY, anchorZ);
  group.scale.set(0.001, 0.001, 0.001);
  if (style === 'slash') group.rotation.z = -0.9;
  battleScene.add(group);

  // 召喚のきらめき
  spawnElementEffect(mesh, 'light', { offsetY: 0.5 });

  const duration = 1500;
  const start = performance.now();
  (function animate() {
    const t = Math.min(1, (performance.now() - start) / duration);

    if (t < 0.28) {
      const tp = t / 0.28;
      group.scale.set(tp, tp, tp);
      group.position.y = anchorY + (1 - tp) * 0.4;
    } else if (style === 'slash') {
      group.scale.set(1, 1, 1);
      const strikeEnd = 0.55;
      if (t < strikeEnd) {
        const tp = (t - 0.28) / (strikeEnd - 0.28);
        group.rotation.z = -0.9 + tp * 2.1;
        group.position.z = anchorZ + tp * 0.4;
        if (tp > 0.75 && !group.userData.hit) {
          group.userData.hit = true;
          triggerCameraShake(0.2);
          triggerBattleFlash('#ffffff', 0.4);
        }
      } else {
        const tp = (t - strikeEnd) / (1 - strikeEnd);
        group.rotation.z = 1.2 - tp * 0.4;
        group.position.z = anchorZ + 0.4 - tp * 0.4;
        group.scale.set(1 - tp * 0.4, 1 - tp * 0.4, 1 - tp * 0.4);
      }
    } else if (style === 'thrust') {
      group.scale.set(1, 1, 1);
      const strikeEnd = 0.5;
      if (t < strikeEnd) {
        const tp = (t - 0.28) / (strikeEnd - 0.28);
        group.position.z = anchorZ + tp * 0.7;
        if (tp > 0.8 && !group.userData.hit) {
          group.userData.hit = true;
          triggerCameraShake(0.2);
          triggerBattleFlash('#ffffff', 0.4);
        }
      } else {
        const tp = (t - strikeEnd) / (1 - strikeEnd);
        group.position.z = anchorZ + 0.7 - tp * 0.7;
        group.scale.set(1 - tp * 0.4, 1 - tp * 0.4, 1 - tp * 0.4);
      }
    } else if (style === 'smash') {
      group.scale.set(1, 1, 1);
      const strikeEnd = 0.5;
      if (t < strikeEnd) {
        const tp = (t - 0.28) / (strikeEnd - 0.28);
        group.position.y = anchorY + tp * 0.5;
        group.rotation.x = -tp * 0.8;
      } else {
        const tp = (t - strikeEnd) / (1 - strikeEnd);
        const drop = Math.pow(tp, 0.5);
        group.position.y = anchorY + 0.5 - drop * 0.9;
        group.rotation.x = -0.8 + drop * 1.0;
        if (drop > 0.85 && !group.userData.hit) {
          group.userData.hit = true;
          triggerShockwave();
          triggerCameraShake(0.3);
          triggerBattleFlash('#ffffff', 0.4);
        }
        if (tp > 0.85) {
          const fp = (tp - 0.85) / 0.15;
          group.scale.set(1 - fp, 1 - fp, 1 - fp);
        }
      }
    } else if (style === 'clamp') {
      const openAngle = 0.55;
      const strikeEnd = 0.55;
      if (t < strikeEnd) {
        const tp = (t - 0.28) / (strikeEnd - 0.28);
        left.rotation.z = openAngle * (1 - tp) + 0.05 * tp;
        right.rotation.z = -openAngle * (1 - tp) - 0.05 * tp;
        if (tp > 0.85 && !group.userData.hit) {
          group.userData.hit = true;
          triggerCameraShake(0.22);
          triggerBattleFlash('#ffffff', 0.4);
        }
      } else {
        const tp = (t - strikeEnd) / (1 - strikeEnd);
        left.rotation.z = 0.05 + tp * 0.3;
        right.rotation.z = -0.05 - tp * 0.3;
        group.scale.set(1 - tp * 0.4, 1 - tp * 0.4, 1 - tp * 0.4);
      }
    }

    if (t >= 1) {
      try { battleScene.remove(group); disposeModel(group); } catch (e) { /* noop */ }
      return;
    }
    requestAnimationFrame(animate);
  })();
}

function triggerHitReaction(mesh, opts) {
  if (!mesh) return;
  mesh.userData.hitAnim = { start: performance.now(), duration: 400 };
  const big = opts && opts.big;
  triggerCameraShake(big ? 0.28 : 0.13);
  const flashColor = opts && opts.element
    ? ({
        fire: '#ff6b30', water: '#30a8ff', nature: '#50d050',
        dark: '#a050ff', light: '#ffe050',
      }[opts.element] || '#ffffff')
    : (big ? '#ffe36b' : '#ffffff');
  triggerBattleFlash(flashColor, big ? 0.7 : 0.42);
  if (typeof SFX !== 'undefined') (big ? SFX.hitBig() : SFX.hit());
}

function triggerDefendMotion(mesh) {
  if (!mesh) return;
  mesh.userData.defendAnim = { start: performance.now(), duration: 700 };
}

/** 毎フレーム呼び出してバトルモデルのアニメを更新 */
function updateAttackMotions() {
  const all = [...allyModels, ...enemyBattleModels.filter(Boolean)];
  all.forEach(mesh => {
    if (!mesh) return;
    const baseScale = mesh.userData.baseScale || 1;
    const bx = mesh.userData.baseX !== undefined ? mesh.userData.baseX : mesh.position.x;
    const bz = mesh.userData.baseZ !== undefined ? mesh.userData.baseZ : mesh.position.z;

    // Entrance animation
    if (mesh.userData.enterAnim) {
      const ea = mesh.userData.enterAnim;
      const t  = Math.min(1, (performance.now() - ea.start) / ea.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      const s = ea.from + (ea.to - ea.from) * ease;
      mesh.scale.set(s, s, s);
      if (t >= 1) {
        mesh.scale.set(ea.to, ea.to, ea.to);
        delete mesh.userData.enterAnim;
      }
      return;
    }

    if (mesh.userData.atkAnim) {
      const a = mesh.userData.atkAnim;
      const t = Math.min(1, (performance.now() - a.start) / a.duration);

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
          } else {
            // normal / default: 新しい「溜め→リリース」のタイミングに合わせて
            // 振りかぶってから一気に振り下ろす動きにする (2026/07/27 修正)
            const windupEnd  = 0.28;
            const releaseEnd = 0.55;
            let armSwing;
            if (t < windupEnd) {
              armSwing = -(t / windupEnd) * 0.5; // 振りかぶる(後ろに引く)
            } else if (t < releaseEnd) {
              const tp = (t - windupEnd) / (releaseEnd - windupEnd);
              armSwing = -0.5 + (1 - Math.pow(1 - tp, 2)) * 1.4; // 一気に振り下ろす
            } else {
              const tp = (t - releaseEnd) / (1 - releaseEnd);
              armSwing = 0.9 * (1 - tp); // ゆっくり戻す
            }
            mesh.userData.armR.rotation.x = -armSwing * 0.9;
            mesh.userData.armL.rotation.x = -armSwing * 0.45;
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
        const strikeEnd = a.type === 'clamp' ? 0.55 : 0.5;
        if (t < windupEnd) {
          const tp = t / windupEnd;
          mesh.position.x = a.baseX;
          mesh.position.z = a.baseZ - tp * 0.12; // わずかに引いて構える
          const s = baseScale * (1 - tp * 0.05);
          mesh.scale.set(s, s, s);
          if (a.type === 'smash') mesh.rotation.x = -tp * 0.15;
        } else if (t < strikeEnd) {
          const tp = (t - windupEnd) / (strikeEnd - windupEnd);
          const eased = 1 - Math.pow(1 - tp, 2);
          mesh.position.x = a.baseX;
          mesh.position.z = a.baseZ - 0.12 + eased * (a.type === 'clamp' ? 0.15 : 0.35);
          const s = baseScale * (1 + eased * (a.type === 'clamp' ? 0.06 : 0.12));
          mesh.scale.set(s, s, s);
          if (a.type === 'smash') mesh.rotation.x = -0.15 + eased * 0.35;
          if (a.type === 'slash') mesh.rotation.y = eased * (mesh.rotation.y < 0 ? -0.3 : 0.3);
        } else {
          const tp = (t - strikeEnd) / (1 - strikeEnd);
          const easedBack = 1 - Math.pow(1 - tp, 3);
          mesh.position.x = a.baseX;
          const peak = a.type === 'clamp' ? 0.03 : 0.23;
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
          mesh.position.z = a.baseZ + a.dir.z * lunge;
          mesh.position.x = a.baseX + a.dir.x * lunge;
          mesh.rotation.y = -0.5 + tp * Math.PI * 4.5; // 勢いよく回転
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
          mesh.position.x = a.baseX + a.dir.x * lunge;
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
        }
      } else {
        // 通常攻撃: 溜め(振りかぶり)→ 一気に繰り出す → 戻る、の3段階モーションに変更
        // (2026/07/27 修正: 以前は単調な往復の突進(sinカーブ1本)だけで、
        //  「前に出て突進してるだけ」に見えがちだったため、技を繰り出している
        //  感じが出るよう、溜めと加速感のあるリリースを追加した)
        const windupEnd  = 0.28;
        const releaseEnd = 0.55;
        if (t < windupEnd) {
          const tp   = t / windupEnd;
          const pull = Math.sin(tp * Math.PI * 0.5) * 0.18; // ほんの少し後ろに溜める
          mesh.position.x = a.baseX - a.dir.x * pull;
          mesh.position.z = a.baseZ - a.dir.z * pull;
          const s = baseScale * (1 - tp * 0.06); // わずかに縮んで「溜め」を表現
          mesh.scale.set(s, s, s);
          mesh.rotation.x = -tp * 0.12;
        } else if (t < releaseEnd) {
          const tp    = (t - windupEnd) / (releaseEnd - windupEnd);
          const eased = 1 - Math.pow(1 - tp, 2); // 一気に加速して繰り出す
          const lunge = -0.18 + eased * 0.98;
          mesh.position.x = a.baseX + a.dir.x * lunge;
          mesh.position.z = a.baseZ + a.dir.z * lunge;
          const s = baseScale * (0.94 + eased * 0.22); // 繰り出す瞬間に少し膨らむ
          mesh.scale.set(s, s, s);
          mesh.rotation.x = -0.12 + eased * 0.22;
        } else {
          const tp        = (t - releaseEnd) / (1 - releaseEnd);
          const easedBack = 1 - Math.pow(1 - tp, 3);
          const lunge      = 0.8 * (1 - easedBack);
          mesh.position.x = a.baseX + a.dir.x * lunge;
          mesh.position.z = a.baseZ + a.dir.z * lunge;
          const s = baseScale * (1.16 - easedBack * 0.16);
          mesh.scale.set(s, s, s);
          mesh.rotation.x = 0.1 * (1 - easedBack);
        }
        if (t >= 1) {
          mesh.position.set(a.baseX, 0, a.baseZ);
          mesh.scale.set(baseScale, baseScale, baseScale);
          mesh.rotation.x = 0;
          delete mesh.userData.atkAnim;
        }
      }
    } else if (mesh.userData.hitAnim) {
      const h = mesh.userData.hitAnim;
      const t = Math.min(1, (performance.now() - h.start) / h.duration);
      const s = baseScale * (1 - Math.sin(t * Math.PI) * 0.15);
      mesh.scale.set(s, s, s);
      const shake = Math.sin(t * Math.PI * 6) * 0.06 * (1 - t);
      mesh.position.x = bx + shake;
      mesh.position.z = bz;
      if (t >= 1) {
        mesh.scale.set(baseScale, baseScale, baseScale);
        mesh.position.set(bx, 0, bz);
        delete mesh.userData.hitAnim;
      }
    } else if (mesh.userData.defendAnim) {
      const d = mesh.userData.defendAnim;
      const t = Math.min(1, (performance.now() - d.start) / d.duration);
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
      // 待機中のブレスアニメーション (弦波ブリング)
      const breathPhase = performance.now() / 1000;
      mesh.position.y = Math.sin(breathPhase * 1.4 + mesh.id) * 0.04
                      + Math.sin(breathPhase * 2.3 + mesh.id * 0.5) * 0.02;
      const breathScale = 1 + Math.sin(breathPhase * 1.2 + mesh.id) * 0.015;
      mesh.scale.set(baseScale * breathScale, baseScale / breathScale, baseScale * breathScale);

      // 腕があれば徐々にニュートラルに戻す（攻撃モーション後の戻り）
      if (mesh.userData.armL) {
        mesh.userData.armL.rotation.x *= 0.78;
        mesh.userData.armR.rotation.x *= 0.78;
        mesh.userData.armL.rotation.z *= 0.78;
        mesh.userData.armR.rotation.z *= 0.78;
      }
    }
  });

  // 全メッシュの更新が終わったあと、攻撃アニメがまだ残っているか調べる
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
   HPが一定割合を下回った瞬間に一度だけ発動し、見た目(色・大きさ)と
   攻撃力を変化させる。対象ボスの設定は config.js の BOSS_PHASE2_CONFIGS を参照。
--------------------------------------------------------- */
function maybeTriggerBossPhase2(e) {
  if (!e || !e.isBoss || e.isPhase2 || e.hp <= 0) return;
  if (typeof BOSS_PHASE2_CONFIGS === 'undefined') return;
  const cfg = BOSS_PHASE2_CONFIGS[e.enemyTypeIdx];
  if (!cfg) return;
  if (e.hp / e.maxHp > cfg.triggerHpPct) return;

  e.isPhase2 = true;
  e.type = Object.assign({}, e.type, {
    atk: Math.round(e.type.atk * (cfg.atkMult || 1)),
  });

  // 見た目の変化: バトル用モデルを再着色 + 一回り大きくする
  const mesh = (typeof enemyMeshFor === 'function') ? enemyMeshFor(e) : null;
  if (mesh) {
    applyColorVariantToMesh(mesh, cfg.colorHex, cfg.emissiveHex, cfg.colorIntensity || 0.5);
    const newScale = (mesh.userData.baseScale || 1) * (cfg.scaleMult || 1);
    mesh.scale.set(newScale, newScale, newScale);
    mesh.userData.baseScale = newScale;
  }

  // 演出: 画面フラッシュ + カメラシェイク + バナー + ログ
  if (typeof triggerBattleFlash === 'function') triggerBattleFlash('#ff2222', 0.55);
  if (typeof triggerCameraShake === 'function') triggerCameraShake(0.24);
  if (typeof showSkillBanner === 'function') showSkillBanner(cfg.bannerText || `${e.type.name} 形態変化！`, 'fire');
  if (typeof SFX !== 'undefined' && SFX.bossAppear) SFX.bossAppear();
  if (typeof log === 'function') log(cfg.logText || `<b>${e.type.name}の 様子が おかしい…！</b>`);
  if (typeof updateHpBar === 'function') updateHpBar();
}

/* ---------------------------------------------------------
   おにぎりロード専用必殺技「おにぎりシャイニングバード」演出 (2026/08/15 追加)
   武器(だいしゃもじ→大槌)を振り上げたのに合わせて、対象の頭上から
   複数のおにぎりが降ってくるようすを表現する。spawnElementEffect等と
   同じ「使い捨てGroupを自前のrAFループでアニメして最後に破棄する」方式。
--------------------------------------------------------- */
function spawnOnigiriRainFX(targetMesh) {
  if (!targetMesh) return;
  const group = new THREE.Group();
  const riceMat = new THREE.MeshStandardMaterial({ color: 0xf5efe0, flatShading: true, roughness: 0.8 });
  const noriMat = new THREE.MeshStandardMaterial({ color: 0x14190f, flatShading: true, roughness: 0.9 });

  const count = 6 + Math.floor(Math.random() * 3); // 6〜8個
  const items = [];
  for (let i = 0; i < count; i++) {
    const onigiri = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.2, 3, 1), riceMat);
    body.rotation.y = Math.random() * Math.PI;
    onigiri.add(body);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.165, 0.08, 3, 1), noriMat);
    band.position.y = -0.02;
    band.rotation.y = body.rotation.y;
    onigiri.add(band);

    onigiri.position.set(
      (Math.random() - 0.5) * 1.0,
      2.6 + Math.random() * 0.9 + i * 0.12, // 少しずつ高さをずらして連続落下に見せる
      (Math.random() - 0.5) * 0.5
    );
    onigiri.userData.fallSpeed = 5.5 + Math.random() * 1.8;
    onigiri.userData.spin = (Math.random() - 0.5) * 9;
    onigiri.userData.landed = false;
    group.add(onigiri);
    items.push(onigiri);
  }

  group.position.set(targetMesh.position.x, 0, targetMesh.position.z);
  battleScene.add(group);

  const start = performance.now();
  let shookOnce = false;
  (function animateOnigiriRain() {
    const elapsed = performance.now() - start;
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
      // 最初の一粒が着弾したタイミングで軽くカメラを揺らす
      if (typeof triggerCameraShake === 'function') triggerCameraShake(0.16);
      shookOnce = true;
    }
    if (!allLanded && elapsed < 1400) {
      requestAnimationFrame(animateOnigiriRain);
    } else {
      setTimeout(() => { try { battleScene.remove(group); disposeModel(group); } catch (err) { /* noop */ } }, 260);
    }
  })();
}

