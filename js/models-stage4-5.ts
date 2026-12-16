/* =========================================================
   models-stage4-5.js — ステージ4(カニ軍団のしま)+ステージ5(海の精霊の修行の場)専用モンスター
   2026/08/11: models.js(4499行)から分割
========================================================= */


/* ---------------------------------------------------------
   ステージ4(カニ軍団のしま)専用モンスター (2026/07/28 追加)
--------------------------------------------------------- */

/** カニマン (水属性・雑魚専用。ステージ4は雑魚をこの1種に絞る方針) */
function buildCrabMan() {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xd94a2a, flatShading: true, roughness: 0.55 });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), shellMat);
  shell.rotation.x = Math.PI;
  shell.position.y = 0.62;
  shell.castShadow = true;
  g.add(shell);

  // おなか(下側の淡い色)
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xf0c8a0, flatShading: true });
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), bellyMat);
  belly.position.y = 0.42;
  g.add(belly);

  // 脚 (左右3本ずつ、横に張り出す)
  const legMat = new THREE.MeshStandardMaterial({ color: 0xb93a1e, flatShading: true });
  for (let i = 0; i < 3; i++) {
    [-1, 1].forEach(side => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.4, 5), legMat);
      const z = -0.15 + i * 0.16;
      leg.position.set(side * 0.42, 0.28, z);
      leg.rotation.z = side * 1.0;
      leg.rotation.x = 0.3;
      g.add(leg);
    });
  }

  // 大きなハサミ (左右)
  const clawMat = new THREE.MeshStandardMaterial({ color: 0xe85838, flatShading: true });
  [-1, 1].forEach(side => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.3, 8), clawMat);
    arm.position.set(side * 0.56, 0.55, 0.28);
    arm.rotation.z = side * 0.6;
    g.add(arm);

    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), clawMat);
    palm.position.set(side * 0.72, 0.42, 0.44);
    g.add(palm);

    for (let p = 0; p < 2; p++) {
      const pincer = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 5), clawMat);
      pincer.position.set(side * 0.72 + (p === 0 ? side * 0.05 : side * -0.02), 0.42 + (p === 0 ? 0.09 : -0.09), 0.6);
      pincer.rotation.x = Math.PI / 2 + (p === 0 ? -0.25 : 0.25);
      g.add(pincer);
    }
  });

  // 目 (にょきっと伸びた目玉)
  const eyeStalkMat = new THREE.MeshStandardMaterial({ color: 0xd94a2a, flatShading: true });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a1a10 });
  [-0.13, 0.13].forEach(ex => {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.22, 6), eyeStalkMat);
    stalk.position.set(ex, 0.94, 0.32);
    stalk.rotation.x = -0.35;
    g.add(stalk);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    eye.position.set(ex, 1.03, 0.42);
    g.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), eyeMat);
    pupil.position.set(ex, 1.03, 0.46);
    g.add(pupil);
  });

  // 口の泡
  const bubble = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 })
  );
  bubble.position.set(0, 0.5, 0.5);
  g.add(bubble);

  return g;
}

function buildCrabManEvolved() {
  const g = buildCrabMan();
  addAuraRing(g, 0x2f8ac0, 0.02, 0.55);
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffe8a0, transparent: true, opacity: 0.7 });
  const shine = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), shineMat);
  shine.position.set(-0.15, 0.85, 0.35);
  g.add(shine);
  return g;
}

/** ケガ二マン (水属性・ステージ4ボス。「毛ガニ」をもじった、より大きく毛深いカニ) */
function buildKeganiMan(opts: any = {}) {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x8a4a2a, flatShading: true, roughness: 0.7 });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.78, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), shellMat);
  shell.rotation.x = Math.PI;
  shell.position.y = 0.92;
  shell.castShadow = true;
  g.add(shell);

  // 甲羅の毛(細いトゲトゲを無数に生やして「毛ガニ」感を出す)
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x5a2c14, flatShading: true });
  for (let i = 0; i < 40; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi   = Math.random() * Math.PI * 0.55;
    const hair  = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.13, 4), hairMat);
    const px = Math.sin(phi) * Math.cos(theta) * 0.78;
    const pz = Math.sin(phi) * Math.sin(theta) * 0.78;
    const py = 0.92 + Math.cos(phi) * 0.78;
    hair.position.set(px, py, pz);
    hair.lookAt(px * 2, py + 0.9, pz * 2);
    hair.rotateX(Math.PI / 2);
    g.add(hair);
  }

  // おなか
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xd8a878, flatShading: true });
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.66, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), bellyMat);
  belly.position.y = 0.62;
  g.add(belly);

  // 脚 (左右4本ずつ、太くたくましい)
  const legMat = new THREE.MeshStandardMaterial({ color: 0x6a3218, flatShading: true });
  for (let i = 0; i < 4; i++) {
    [-1, 1].forEach(side => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.55, 6), legMat);
      const z = -0.28 + i * 0.19;
      leg.position.set(side * 0.62, 0.35, z);
      leg.rotation.z = side * 1.0;
      leg.rotation.x = 0.3;
      g.add(leg);
    });
  }

  // 巨大なハサミ (左右。武者風に構える)
  const clawMat = new THREE.MeshStandardMaterial({ color: 0xb9542e, flatShading: true, roughness: 0.5 });
  [-1, 1].forEach(side => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.5, 8), clawMat);
    arm.position.set(side * 0.88, 0.85, 0.4);
    arm.rotation.z = side * 0.7;
    g.add(arm);

    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), clawMat);
    palm.position.set(side * 1.14, 0.62, 0.68);
    g.add(palm);

    for (let p = 0; p < 2; p++) {
      const pincer = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.4, 5), clawMat);
      pincer.position.set(side * 1.14 + (p === 0 ? side * 0.08 : side * -0.03), 0.62 + (p === 0 ? 0.16 : -0.16), 0.98);
      pincer.rotation.x = Math.PI / 2 + (p === 0 ? -0.3 : 0.3);
      g.add(pincer);
    }
  });

  // 目 (赤く光る、いかつい目)
  const eyeStalkMat = new THREE.MeshStandardMaterial({ color: 0x8a4a2a, flatShading: true });
  [-0.2, 0.2].forEach(ex => {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.32, 6), eyeStalkMat);
    stalk.position.set(ex, 1.42, 0.46);
    stalk.rotation.x = -0.35;
    g.add(stalk);
    const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a1a10 : 0xffc94d }); // 敵ボスの目は金色(2026/12/16委任判断)
    eyeMat.userData = { preserveBossEyeColor: !opts.ally };
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), eyeMat);
    eye.position.set(ex, 1.56, 0.6);
    g.add(eye);
  });

  return g;
}

function buildKeganiManEvolved(opts: any = {}) {
  const g = buildKeganiMan(opts);
  addAuraRing(g, 0x2f8ac0, 0.02, 1.1);
  const crown = new THREE.Mesh(
    new THREE.TorusGeometry(0.35, 0.05, 6, 14, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xd4a838, metalness: 0.4, roughness: 0.4, flatShading: true })
  );
  crown.position.set(0, 1.6, 0.05);
  crown.rotation.x = Math.PI / 2;
  g.add(crown);
  return g;
}

/* ---------------------------------------------------------
   ステージ5(海の精霊の修行の場)専用モンスター (2026/07/28 追加)
   どちらも精霊が生み出した幻/分身なので、つかまえることはできない(uncatchable)。
--------------------------------------------------------- */

/** 水しぶきの分身 (水属性・雑魚専用。半透明の水でできた修行相手) */
function buildWaterEcho() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x6fd0e8, transparent: true, opacity: 0.62, flatShading: true, roughness: 0.2,
  });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.1, 10), bodyMat);
  body.position.y = 0.6;
  body.castShadow = true;
  g.add(body);

  // 水面のような波打つ縁を裾に
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x9fe6f5, transparent: true, opacity: 0.5, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), rimMat);
    drop.position.set(Math.cos(angle) * 0.38, 0.12, Math.sin(angle) * 0.38);
    g.add(drop);
  }

  // 顔(ぼんやり光る目だけ)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
  [-0.1, 0.1].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat);
    eye.position.set(ex, 0.72, 0.13); // 2026/12/03 修正(du): 円錐の表面(z=0.12)の前に出す
    g.add(eye);
  });

  return g;
}

function buildWaterEchoEvolved() {
  const g = buildWaterEcho();
  addAuraRing(g, 0xffffff, 0.02, 0.5);
  return g;
}

/** 海の精霊 (水属性・ステージ5ボス。修行をつける精霊そのもの) */
function buildSeaSpirit() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x2ea8c8, transparent: true, opacity: 0.72, flatShading: true, roughness: 0.15,
  });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.7, 12), bodyMat);
  body.position.y = 0.95;
  body.castShadow = true;
  g.add(body);

  // まとう水のリング(3枚、高さを変えて浮かせる)
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x9fe6f5, transparent: true, opacity: 0.55, flatShading: true });
  [0.5, 0.95, 1.4].forEach((y, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5 - i * 0.08, 0.035, 6, 20), ringMat);
    ring.position.y = y;
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
  });

  // 髪のように伸びる水の筋
  const streamMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const stream = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.5, 4), streamMat);
    stream.position.set(Math.cos(angle) * 0.15, 1.75, Math.sin(angle) * 0.15);
    stream.rotation.x = -0.5;
    g.add(stream);
  }

  // 顔(光る目、静かな表情)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), eyeMat);
    eye.position.set(ex, 1.15, 0.17); // 2026/12/03 修正(du): 円錐の表面(z=0.165)の前に出す
    g.add(eye);
  });

  return g;
}

function buildSeaSpiritEvolved() {
  const g = buildSeaSpirit();
  addAuraRing(g, 0xffffff, 0.02, 1.0);
  return g;
}
