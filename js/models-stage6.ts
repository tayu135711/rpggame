/* =========================================================
   models-stage6.js — ステージ6(魚介のしま)専用モンスター
   2026/08/11: models.js(4499行)から分割
========================================================= */


/* ===========================================================
   ステージ6(魚介のしま)専用モンスター (2026/08/04 追加)
   雑魚5種+ボス1種。テーマは「お寿司・海の幸」。
=========================================================== */

/** さけにぎり坊や (水属性) */
function buildSakeNigiriKid() {
  const g = new THREE.Group();
  // しゃり(ごはん)
  const riceMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, flatShading: true, roughness: 0.9 });
  const rice = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.4), riceMat);
  rice.position.y = 0.3;
  rice.castShadow = true;
  g.add(rice);
  // 米つぶ感(小さい球を散らす)
  const grainMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true });
  for (let i = 0; i < 8; i++) {
    const grain = new THREE.Mesh(new THREE.SphereGeometry(0.035, 5, 5), grainMat);
    grain.position.set((Math.random() - 0.5) * 0.5, 0.14 + Math.random() * 0.3, (Math.random() - 0.5) * 0.32);
    g.add(grain);
  }
  // サーモン(切り身)
  const salmonMat = new THREE.MeshStandardMaterial({ color: 0xff8f6a, flatShading: true, roughness: 0.6 });
  const salmon = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.22, 0.42), salmonMat);
  salmon.position.y = 0.55;
  salmon.castShadow = true;
  g.add(salmon);
  // 脂のすじ
  const fatMat = new THREE.MeshBasicMaterial({ color: 0xffe0d0 });
  for (let i = 0; i < 3; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.03), fatMat);
    stripe.position.set(0, 0.6, -0.14 + i * 0.13);
    stripe.rotation.y = 0.3;
    g.add(stripe);
  }
  // のり(帯)
  const noriMat = new THREE.MeshStandardMaterial({ color: 0x1a2a1a, flatShading: true });
  const nori = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.14, 0.46), noriMat);
  nori.position.y = 0.42;
  g.add(nori);
  // 目
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  [-0.15, 0.15].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(ex, 0.58, 0.22);
    g.add(eye);
  });
  // ほっぺ
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9090, transparent: true, opacity: 0.6 });
  [-0.26, 0.26].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.05, 10), blush);
    cheek.position.set(ex, 0.52, 0.21);
    cheek.rotation.y = ex < 0 ? -0.6 : 0.6;
    g.add(cheek);
  });
  return g;
}
function buildSakeNigiriKidEvolved() {
  const g = buildSakeNigiriKid();
  addAuraRing(g, 0x3fa8ff, 0.02, 0.45);
  const crown = new THREE.Mesh(
    new THREE.ConeGeometry(0.08, 0.14, 5),
    new THREE.MeshStandardMaterial({ color: 0xffcf5a, flatShading: true })
  );
  crown.position.set(0, 0.74, 0);
  g.add(crown);
  return g;
}

/** たこやきボンバー (火属性) */
function buildTakoyakiBomber() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xc98a3e, flatShading: true, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), bodyMat);
  body.position.y = 0.42;
  body.castShadow = true;
  g.add(body);
  // ソースのつや
  const sauceMat = new THREE.MeshStandardMaterial({ color: 0x5a2a10, flatShading: true, roughness: 0.3 });
  const sauceCap = new THREE.Mesh(new THREE.SphereGeometry(0.43, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), sauceMat);
  sauceCap.position.y = 0.5;
  g.add(sauceCap);
  // マヨのジグザグ
  const mayoMat = new THREE.MeshBasicMaterial({ color: 0xfff2d8 });
  for (let i = 0; i < 4; i++) {
    const drip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.28), mayoMat);
    drip.position.set(-0.24 + i * 0.16, 0.68, 0);
    drip.rotation.y = Math.PI / 2;
    g.add(drip);
  }
  // かつおぶし(ゆらゆら揺れる小片)
  const flakeMat = new THREE.MeshStandardMaterial({ color: 0xe8c890, flatShading: true, side: THREE.DoubleSide });
  const flakes = [];
  for (let i = 0; i < 5; i++) {
    const flake = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.14), flakeMat);
    const angle = (i / 5) * Math.PI * 2;
    flake.position.set(Math.cos(angle) * 0.12, 0.78, Math.sin(angle) * 0.12);
    flake.rotation.x = -0.3;
    flakes.push(flake);
    g.add(flake);
  }
  g.userData.flakes = flakes;
  // 導火線(ボンバーらしさ)
  const fuseMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, flatShading: true });
  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6), fuseMat);
  fuse.position.set(0, 0.88, 0);
  g.add(fuse);
  const spark = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffd040 })
  );
  spark.position.set(0, 0.97, 0);
  g.add(spark);
  // 目
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1008 });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
    eye.position.set(ex, 0.44, 0.38);
    g.add(eye);
  });
  return g;
}
function buildTakoyakiBomberEvolved() {
  const g = buildTakoyakiBomber();
  addAuraRing(g, 0xff8020, 0.02, 0.5);
  return g;
}

/** まぐろ一太刀 (闇属性) */
function buildMaguroIttachi() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd6304a, flatShading: true, roughness: 0.55 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.68, 0.34), bodyMat);
  body.position.y = 0.5;
  body.castShadow = true;
  g.add(body);
  // 大トロの霜降り模様
  const fatMat = new THREE.MeshBasicMaterial({ color: 0xffb0b8 });
  for (let i = 0; i < 5; i++) {
    const marble = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 0.02), fatMat);
    marble.position.set(0, 0.28 + i * 0.11, 0.175);
    marble.rotation.z = (Math.random() - 0.5) * 0.5;
    g.add(marble);
  }
  // はちまき
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xf0f0f0, flatShading: true });
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.36), bandMat);
  band.position.y = 0.86;
  g.add(band);
  const bandDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.05, 10),
    new THREE.MeshBasicMaterial({ color: 0xc8362a })
  );
  bandDot.position.set(0, 0.86, 0.185);
  g.add(bandDot);
  // 刀(一太刀の名の通り、小さな刃を構える)
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xd8e0e8, flatShading: true, metalness: 0.3, roughness: 0.3 });
  const blade = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.55, 4), bladeMat);
  blade.position.set(0.42, 0.55, 0.1);
  blade.rotation.z = -0.9;
  g.add(blade);
  const hilt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.16, 6),
    new THREE.MeshStandardMaterial({ color: 0x3a2418, flatShading: true })
  );
  hilt.position.set(0.24, 0.32, 0.1);
  hilt.rotation.z = -0.9;
  g.add(hilt);
  // 目(鋭い三角)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.14, 0.14].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.03, 3), eyeMat);
    eye.position.set(ex, 0.62, 0.175);
    eye.rotation.x = Math.PI / 2;
    eye.rotation.z = ex < 0 ? 0.4 : -0.4;
    g.add(eye);
  });
  return g;
}
function buildMaguroIttachiEvolved() {
  const g = buildMaguroIttachi();
  addAuraRing(g, 0x8a3fe0, 0.02, 0.6);
  return g;
}

/** えびフライ兵士 (火属性) */
function buildEbiFrySoldier() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe8b860, flatShading: true, roughness: 0.85 });
  // えびの丸まった体をトーラスの一部で表現
  const body = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.19, 10, 16, Math.PI * 1.3), bodyMat);
  body.rotation.x = Math.PI / 2;
  body.rotation.z = 0.3;
  body.position.y = 0.5;
  body.castShadow = true;
  g.add(body);
  // 衣のツブツブ
  const crumbMat = new THREE.MeshStandardMaterial({ color: 0xf0d090, flatShading: true });
  for (let i = 0; i < 10; i++) {
    const crumb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 5, 5), crumbMat);
    const t = Math.random() * Math.PI * 1.3;
    crumb.position.set(
      Math.cos(t) * 0.34,
      0.5 + Math.sin(t) * 0.34,
      (Math.random() - 0.5) * 0.3
    );
    g.add(crumb);
  }
  // しっぽ(尾びれ)
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xd8443a, flatShading: true });
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.2, 4), tailMat);
  tail.position.set(0.36, 0.18, 0);
  tail.rotation.z = 1.6;
  g.add(tail);
  // 兵士のかぶと
  const helmMat = new THREE.MeshStandardMaterial({ color: 0x8a8a90, flatShading: true, metalness: 0.4, roughness: 0.4 });
  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8, 0, Math.PI * 2, 0, Math.PI / 1.8), helmMat);
  helm.position.set(-0.3, 0.78, 0);
  g.add(helm);
  const spike = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.14, 5), helmMat);
  spike.position.set(-0.3, 0.95, 0);
  g.add(spike);
  // 目
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1008 });
  [-0.05, 0.05].forEach(ez => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), eyeMat);
    eye.position.set(-0.3, 0.68, ez + 0.1);
    g.add(eye);
  });
  return g;
}
function buildEbiFrySoldierEvolved() {
  const g = buildEbiFrySoldier();
  addAuraRing(g, 0xff8020, 0.02, 0.5);
  return g;
}

/** いくらの大群 (自然属性、複数の粒が群れているタイプ) */
function buildIkuraSwarm() {
  const g = new THREE.Group();
  const eggMat = new THREE.MeshStandardMaterial({ color: 0xff7a2a, flatShading: true, roughness: 0.25, transparent: true, opacity: 0.92 });
  const positions = [
    [0, 0.32, 0, 0.22], [-0.26, 0.42, 0.1, 0.16], [0.26, 0.4, -0.08, 0.17],
    [-0.15, 0.6, -0.15, 0.14], [0.18, 0.62, 0.12, 0.15], [0, 0.78, 0, 0.12],
  ];
  positions.forEach(([x, y, z, r]) => {
    const egg = new THREE.Mesh(new THREE.SphereGeometry(r!, 10, 10), eggMat);
    egg.position.set(x!, y!, z!);
    egg.castShadow = true;
    g.add(egg);
    // ハイライト(つや)
    const hl = new THREE.Mesh(
      new THREE.SphereGeometry(r! * 0.28, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe0b0, transparent: true, opacity: 0.8 })
    );
    hl.position.set(x! - r! * 0.35, y! + r! * 0.35, z! + r! * 0.6);
    g.add(hl);
  });
  // リーダー格の一番大きな粒に顔をつける
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x6a2a10 });
  [-0.07, 0.07].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMat);
    eye.position.set(ex, 0.35, 0.2);
    g.add(eye);
  });
  return g;
}
function buildIkuraSwarmEvolved() {
  const g = buildIkuraSwarm();
  addAuraRing(g, 0x4a9c4a, 0.02, 0.55);
  return g;
}

/** うに大王 (ステージ6ボス。水属性) */
function buildUniKing(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x241830, flatShading: true, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 14), bodyMat);
  body.position.y = 0.72;
  body.castShadow = true;
  g.add(body);
  // とげ(スパイク)を全方位に生やす
  // 2026/08/16 修正(たくあんたく報告): 「ふぐみたいに全身からもっと出して」との要望で、
  // 本数を26→52本に倍増。さらに完全ランダム配置だと偏り・すき間ができやすいため、
  // フィボナッチ球面分布(黄金角で均等に点を散らす手法)に変更し、密度ムラなく
  // ぎっしり生えているように見せる。
  const spikeMat = new THREE.MeshStandardMaterial({ color: 0x120a18, flatShading: true });
  const SPIKE_COUNT = 52;
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < SPIKE_COUNT; i++) {
    const t = (i + 0.5) / SPIKE_COUNT;
    const yFrac = 1 - 2 * t;               // 1 → -1 に均等分布
    const radiusAtY = Math.sqrt(1 - yFrac * yFrac);
    const theta = GOLDEN_ANGLE * i;
    const dir = new THREE.Vector3(
      Math.cos(theta) * radiusAtY,
      yFrac,
      Math.sin(theta) * radiusAtY
    );
    const len   = 0.24 + Math.random() * 0.16; // 長さはランダムのまま残し、単調にならないようにする
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.04, len, 5), spikeMat);
    spike.position.copy(dir.clone().multiplyScalar(0.6));
    spike.position.y += 0.72;
    spike.lookAt(dir.clone().multiplyScalar(2).add(new THREE.Vector3(0, 0.72, 0)));
    spike.rotateX(Math.PI / 2);
    g.add(spike);
  }
  // 王冠のとげ(頭頂に大きめ5本)
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffcf3a, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const cSpike = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 5), crownMat);
    cSpike.position.set(Math.cos(angle) * 0.18, 1.28, Math.sin(angle) * 0.18);
    g.add(cSpike);
  }
  // 目 (2026/08/04: なかまになった後は落ち着いた色にする)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a1a3a : 0xff2050 });
  [-0.2, 0.2].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), eyeMat);
    eye.position.set(ex, 0.78, 0.56);
    g.add(eye);
    const hl = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    hl.position.set(ex + 0.025, 0.81, 0.6);
    g.add(hl);
  });
  // 口
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.09, 0.02, 6, 12, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x5a1030 })
  );
  mouth.position.set(0, 0.58, 0.61); // 2026/12/03 修正(du): 体の表面(z=0.60)の前に出す
  mouth.rotation.x = Math.PI;
  g.add(mouth);
  return g;
}
function buildUniKingEvolved(opts: { ally?: boolean } = {}) {
  const g = buildUniKing(opts);
  addAuraRing(g, 0xff2050, 0.02, 1.1);
  return g;
}
