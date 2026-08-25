/* =========================================================
   models-stage2-3.js — ステージ2(わがしのしま)+ステージ3(フルーツパーラーのしま)専用モンスター
   2026/08/11: models.js(4499行)から分割
========================================================= */


/* ---------------------------------------------------------
   ステージ2専用モンスター (わがしのしま) — 2026/07/25 追加
   これまでステージ1のチョコおばけ/抹茶ロールを使い回していたのを、
   和菓子テーマの専用モンスターに一新する。
--------------------------------------------------------- */

/** 大福おばけ (闇属性) */
function buildDaifukuGhost() {
  const g = new THREE.Group();
  // 2026/08/03 修正: 元の色(0xfaf3e6)が白すぎて背景に溶け込み見えづらかったため、
  // 大福らしい白さは残しつつ少しだけ影を落として視認性を上げる
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xede0c8, flatShading: true, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.58, 14, 10), bodyMat);
  body.scale.set(1.05, 0.95, 1.05);
  body.position.y = 0.55;
  body.castShadow = true;
  g.add(body);
  // 視認性確保のための縁取り(アウトライン)
  g.add(addOutline(body));

  // てっぺんのつまみ (大福らしいひねり)
  const knot = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 6), bodyMat);
  knot.position.set(0, 1.05, 0);
  g.add(knot);

  // きなこ粉 (小さな点々)
  const kinakoMat = new THREE.MeshStandardMaterial({ color: 0xe0c078, flatShading: true });
  for (let i = 0; i < 10; i++) {
    const angle  = Math.random() * Math.PI * 2;
    const radius = Math.random() * 0.45;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.02 + Math.random() * 0.015, 5, 5), kinakoMat);
    dot.position.set(Math.cos(angle) * radius, 0.6 + Math.random() * 0.4, Math.sin(angle) * radius * 0.6 + 0.4);
    g.add(dot);
  }

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  [-0.15, 0.15].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(ex, 0.58, 0.52);
    g.add(eye);
  });

  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.06, 0.016, 6, 10, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xc8a878 })
  );
  mouth.position.set(0, 0.44, 0.54);
  mouth.rotation.z = Math.PI;
  g.add(mouth);

  // ゆらゆら揺れる腕
  [-1, 1].forEach(side => {
    const arm = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), bodyMat);
    arm.scale.set(1, 1.2, 0.75);
    arm.position.set(side * 0.55, 0.42, 0.05);
    arm.rotation.z = side * -0.5;
    arm.castShadow = true;
    g.add(arm);
  });

  return g;
}

function buildDaifukuGhostEvolved() {
  const g = buildDaifukuGhost();
  addAuraRing(g, 0x8a3fe0, 0.02, 0.75);
  // 黒蜜のつや (進化で贅沢な見た目に)
  const syrup = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0x2a1810, flatShading: true, transparent: true, opacity: 0.55 })
  );
  syrup.scale.set(1.08, 0.5, 1.08);
  syrup.position.y = 0.85;
  g.add(syrup);
  return g;
}

/** たい焼き忍者 (炎属性) */
function buildTaiyakiNinja() {
  const g = new THREE.Group();
  // こんがりきつね色のたい焼き生地マテリアル
  const batterMat = new THREE.MeshStandardMaterial({ color: 0xd48b3b, roughness: 0.65, flatShading: true });

  // 魚型のボディ
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), batterMat);
  body.scale.set(1.35, 0.85, 0.9);
  body.position.y = 0.55;
  body.castShadow = true;
  g.add(body);

  // しっぽ (尾びれ)
  const finMat = new THREE.MeshStandardMaterial({ color: 0xb56f26, roughness: 0.6, flatShading: true });
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.4, 4), finMat);
  tail.rotation.z = Math.PI / 2;
  tail.position.set(-0.8, 0.55, 0);
  tail.scale.set(1, 1, 0.35);
  tail.castShadow = true;
  g.add(tail);

  // 背びれ
  const finTop = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.22, 4), finMat);
  finTop.position.set(0.05, 0.95, 0);
  finTop.rotation.x = Math.PI;
  finTop.scale.set(1, 1, 0.3);
  g.add(finTop);

  // 忍者の鉢巻 (結び目つき)
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x1f1f1f, roughness: 0.8 });
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.09, 0.05), bandMat);
  band.position.set(0.32, 0.66, 0.6);
  g.add(band);

  // 鉢巻の結び目 (風になびくリボン)
  const ribbon1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.03), bandMat);
  ribbon1.position.set(0.1, 0.72, -0.45);
  ribbon1.rotation.z = 0.6;
  g.add(ribbon1);

  // 背中に背負ったあんこ手裏剣
  const shurikenMat = new THREE.MeshStandardMaterial({ color: 0x3d1d11, roughness: 0.3, metalness: 0.2 });
  const shuriken = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.04), shurikenMat);
  shuriken.position.set(-0.25, 0.82, -0.35);
  shuriken.rotation.set(0.4, 0.3, 0.7);
  g.add(shuriken);

  // 鋭い眼光の目
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x221100 });
  const eyeHlMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), eyeMat);
    eye.position.set(ex + 0.32, 0.55, 0.66);
    g.add(eye);
    const hl = new THREE.Mesh(new THREE.CircleGeometry(0.015, 6), eyeHlMat);
    hl.position.set(ex + 0.33, 0.56, 0.71);
    g.add(hl);
  });

  return g;
}

function buildTaiyakiNinjaEvolved() {
  const g = buildTaiyakiNinja();
  g.scale.set(1.2, 1.2, 1.2);

  // 特上の金文字ハチマキ
  const goldBandMat = new THREE.MeshStandardMaterial({ color: 0xe5a823, metalness: 0.6, roughness: 0.3 });
  const goldPlaque = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.03), goldBandMat);
  goldPlaque.position.set(0.32, 0.66, 0.64);
  g.add(goldPlaque);

  // 背中の二刀流 (黒漆鞘の忍者刀)
  const scabbardMat = new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0.4, roughness: 0.4 });
  const hiltMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.8, roughness: 0.2 });
  [-0.12, 0.12].forEach((offset, idx) => {
    const sword = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 6), scabbardMat);
    sword.position.set(-0.25 + offset, 0.75, -0.38);
    sword.rotation.z = (idx === 0 ? 0.7 : -0.7);
    g.add(sword);

    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 6), hiltMat);
    hilt.position.set(-0.25 + offset * 2.2, 0.95, -0.38);
    hilt.rotation.z = (idx === 0 ? 0.7 : -0.7);
    g.add(hilt);
  });

  // 二尾化 (特上の証)
  const tail2 = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 0.32, 4),
    new THREE.MeshStandardMaterial({ color: 0xc87d2a, flatShading: true })
  );
  tail2.rotation.z = Math.PI / 2;
  tail2.position.set(-0.85, 0.72, 0.18);
  tail2.scale.set(1, 1, 0.35);
  g.add(tail2);

  addAuraRing(g, 0xff6622, 0.025, 0.9);
  return g;
}

/** みたらし団子三兄弟 (自然属性) */
function buildMitarashiDangoTrio() {
  const g = new THREE.Group();
  const dangoMat = new THREE.MeshStandardMaterial({ color: 0xf0e0c0, flatShading: true });
  const glazeMat = new THREE.MeshStandardMaterial({ color: 0x8a5a28, flatShading: true, transparent: true, opacity: 0.5 });
  const eyeMat   = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });

  [0.32, 0.72, 1.12].forEach(y => {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), dangoMat);
    ball.position.y = y;
    ball.castShadow = true;
    g.add(ball);

    const glaze = new THREE.Mesh(new THREE.SphereGeometry(0.335, 12, 10), glazeMat);
    glaze.position.y = y;
    g.add(glaze);

    [-0.1, 0.1].forEach(ex => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), eyeMat);
      eye.position.set(ex, y + 0.02, 0.3);
      g.add(eye);
    });
    const mouth = new THREE.Mesh(
      new THREE.TorusGeometry(0.035, 0.01, 5, 8, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x6a3a18 })
    );
    mouth.position.set(0, y - 0.08, 0.31);
    mouth.rotation.z = Math.PI;
    g.add(mouth);
  });

  // 竹串
  const skewer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6),
    new THREE.MeshStandardMaterial({ color: 0xc8a878, flatShading: true })
  );
  skewer.position.y = 0.7;
  g.add(skewer);

  return g;
}

function buildMitarashiDangoTrioEvolved() {
  const g = buildMitarashiDangoTrio();
  addAuraRing(g, 0x4fae4f, 0.02, 0.6);
  const sesameMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  [0.32, 0.72, 1.12].forEach(y => {
    for (let i = 0; i < 4; i++) {
      const angle  = Math.random() * Math.PI * 2;
      const sesame = new THREE.Mesh(new THREE.SphereGeometry(0.018, 4, 4), sesameMat);
      sesame.position.set(Math.cos(angle) * 0.28, y + (Math.random() - 0.5) * 0.2, Math.sin(angle) * 0.28);
      g.add(sesame);
    }
  });
  return g;
}

/** 羊羹将軍 (ステージ2ボス。闇属性) */
function buildYokanGeneral(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4a1a20, flatShading: true, roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.1, 0.7), bodyMat);
  body.position.y = 0.65;
  body.castShadow = true;
  g.add(body);

  // つや (羊羹らしい照り)
  const shine = new THREE.Mesh(
    new THREE.BoxGeometry(1.01, 1.11, 0.02),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16 })
  );
  shine.position.set(0, 0.65, 0.36);
  g.add(shine);

  // 兜
  const kabutoMat = new THREE.MeshStandardMaterial({ color: 0x3a2a18, flatShading: true, metalness: 0.3, roughness: 0.5 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), kabutoMat);
  dome.position.y = 1.28;
  dome.castShadow = true;
  g.add(dome);

  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4a838, metalness: 0.4, roughness: 0.4, flatShading: true });
  const crescent = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 6, 12, Math.PI), goldMat);
  crescent.position.set(0, 1.55, 0.05);
  crescent.rotation.x = Math.PI / 2;
  g.add(crescent);

  // 眉
  const browMat = new THREE.MeshStandardMaterial({ color: 0x1a0a08 });
  [-0.16, 0.16].forEach((ex, idx) => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.05), browMat);
    brow.position.set(ex, 1.08, 0.37);
    brow.rotation.z = idx === 0 ? 0.3 : -0.3;
    g.add(brow);
  });

  // 2026/08/04 修正: 敵として出会う時は赤くこわい目、なかまになった後は赤い目のままだと
  // 怖がられてしまうという指摘があったため、味方表示のとき(opts.ally)は落ち着いた色にする
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a1a10 : 0xff3020 });
  [-0.16, 0.16].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeMat);
    eye.position.set(ex, 0.98, 0.37);
    g.add(eye);
  });

  // 背中の軍旗
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 1.0, 6),
    new THREE.MeshStandardMaterial({ color: 0x5a4028 })
  );
  pole.position.set(0, 1.3, -0.4);
  g.add(pole);
  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.4, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x8a2020, flatShading: true })
  );
  flag.position.set(0.16, 1.55, -0.4);
  g.add(flag);

  return g;
}

function buildYokanGeneralEvolved(opts: { ally?: boolean } = {}) {
  const g = buildYokanGeneral(opts);
  addAuraRing(g, 0x8a3fe0, 0.02, 1.0);
  const shoulder = new THREE.Mesh(
    new THREE.BoxGeometry(0.25, 0.12, 0.4),
    new THREE.MeshStandardMaterial({ color: 0xd4a838, metalness: 0.4, roughness: 0.4, flatShading: true })
  );
  shoulder.position.set(0, 1.05, 0);
  g.add(shoulder);
  return g;
}

/* ---------------------------------------------------------
   ステージ3(フルーツパーラーのしま)専用モンスター (2026/07/28 追加)
--------------------------------------------------------- */

/** いちごスライム (水属性) */
function buildStrawberrySlime() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xff3f5f, flatShading: true });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), bodyMat);
  body.scale.set(1, 0.85, 1);
  body.position.y = 0.42;
  body.castShadow = true;
  g.add(body);

  // つや
  const shine = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 })
  );
  shine.position.set(-0.2, 0.62, 0.32);
  g.add(shine);

  // 種つぶ
  const seedMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  for (let i = 0; i < 10; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi   = Math.random() * Math.PI * 0.6 + 0.15;
    const seed  = new THREE.Mesh(new THREE.SphereGeometry(0.028, 5, 5), seedMat);
    seed.position.set(
      Math.sin(phi) * Math.cos(theta) * 0.49,
      0.42 + Math.cos(phi) * 0.41,
      Math.sin(phi) * Math.sin(theta) * 0.49
    );
    g.add(seed);
  }

  // ヘタ (葉っぱ5枚)
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4a9c4a, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const leaf  = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 4), leafMat);
    leaf.position.set(Math.cos(angle) * 0.13, 0.85, Math.sin(angle) * 0.13);
    leaf.rotation.x = 0.5 * Math.cos(angle + Math.PI / 2);
    leaf.rotation.z = 0.5 * Math.sin(angle + Math.PI / 2);
    g.add(leaf);
  }

  // 目・ハイライト
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const hlMat  = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.16, 0.16].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), eyeMat);
    eye.position.set(ex, 0.46, 0.44);
    g.add(eye);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), hlMat);
    hl.position.set(ex + 0.02, 0.49, 0.48);
    g.add(hl);
  });

  // 口
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.04, 0.011, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x9c1a30 })
  );
  mouth.position.set(0, 0.34, 0.47);
  mouth.rotation.x = Math.PI;
  g.add(mouth);

  // ほっぺ
  const blush = new THREE.MeshBasicMaterial({ color: 0xffb0c0, transparent: true, opacity: 0.55 });
  [-0.34, 0.34].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12), blush);
    cheek.position.set(ex, 0.4, 0.4);
    cheek.rotation.y = ex < 0 ? -0.7 : 0.7;
    g.add(cheek);
  });

  return g;
}

function buildStrawberrySlimeEvolved() {
  const g = buildStrawberrySlime();
  addAuraRing(g, 0x3fa8ff, 0.02, 0.55);
  // つぶつぶがきらめく大粒の種を追加
  const bigSeedMat = new THREE.MeshBasicMaterial({ color: 0xfff2a0 });
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2;
    const seed  = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), bigSeedMat);
    seed.position.set(Math.cos(angle) * 0.5, 0.5, Math.sin(angle) * 0.5);
    g.add(seed);
  }
  return g;
}

/** パイナップル鎧武者 (火属性) */
function buildPineappleWarrior() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd9a52c, flatShading: true, roughness: 0.5 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.95, 12), bodyMat);
  body.position.y = 0.68;
  body.castShadow = true;
  g.add(body);

  // 鎧の菱形模様 (斜めの帯を2方向に交差させる)
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xb9821c, flatShading: true, roughness: 0.5 });
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      [0.5, -0.5].forEach(dir => {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.32, 0.05), plateMat);
        const r = 0.41;
        strip.position.set(Math.cos(angle) * r, 0.35 + row * 0.3, Math.sin(angle) * r);
        strip.rotation.y = -angle;
        strip.rotation.z = dir * 0.9;
        g.add(strip);
      });
    }
  }

  // 葉の冠 (トゲトゲの葉っぱが上に広がる)
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f8a3f, flatShading: true });
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2;
    const leaf  = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.5, 4), leafMat);
    const outward = i % 2 === 0 ? 0.55 : 0.3;
    leaf.position.set(Math.cos(angle) * outward * 0.3, 1.28, Math.sin(angle) * outward * 0.3);
    leaf.rotation.x = Math.cos(angle) * outward;
    leaf.rotation.z = Math.sin(angle) * outward;
    g.add(leaf);
  }

  // 脚
  const legMat = new THREE.MeshStandardMaterial({ color: 0x8a5a1c, flatShading: true });
  [-0.16, 0.16].forEach(ex => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 8), legMat);
    leg.position.set(ex, 0.12, 0);
    g.add(leg);
  });

  // りりしい眉+目
  const browMat = new THREE.MeshStandardMaterial({ color: 0x3a2408 });
  [-0.14, 0.14].forEach((ex, idx) => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.04, 0.04), browMat);
    brow.position.set(ex, 0.86, 0.36);
    brow.rotation.z = idx === 0 ? 0.35 : -0.35;
    g.add(brow);
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a1a08 });
  [-0.14, 0.14].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
    eye.position.set(ex, 0.78, 0.37);
    g.add(eye);
  });

  // 葉の剣 (右手側に構える)
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x3f8a3f, flatShading: true });
  const blade = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.65, 4), bladeMat);
  blade.position.set(0.46, 0.55, 0.1);
  blade.rotation.z = -0.7;
  g.add(blade);

  return g;
}

function buildPineappleWarriorEvolved() {
  const g = buildPineappleWarrior();
  addAuraRing(g, 0xff5522, 0.02, 0.55);
  const shoulder = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.1, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xffd24a, metalness: 0.3, roughness: 0.4, flatShading: true })
  );
  shoulder.position.y = 1.02;
  g.add(shoulder);
  return g;
}

/** ぶどう妖精トリオ (闇属性) */
function buildGrapeFairyTrio() {
  const g = new THREE.Group();
  const berryMat = new THREE.MeshStandardMaterial({ color: 0x7c4fae, flatShading: true });
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 });
  const eyeMat   = new THREE.MeshBasicMaterial({ color: 0x1a1a2a });
  const wingMat  = new THREE.MeshStandardMaterial({ color: 0xd8c8f0, flatShading: true, transparent: true, opacity: 0.75 });

  const positions = [
    { x: -0.3, z: 0.15, y: 0.42, s: 1.0 },
    { x: 0.3,  z: 0.15, y: 0.42, s: 1.0 },
    { x: 0,    z: -0.2, y: 0.68, s: 0.85 },
  ];
  positions.forEach(p => {
    const berry = new THREE.Mesh(new THREE.SphereGeometry(0.26 * p.s, 12, 10), berryMat);
    berry.position.set(p.x, p.y, p.z);
    berry.castShadow = true;
    g.add(berry);

    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.06 * p.s, 6, 6), shineMat);
    shine.position.set(p.x - 0.1 * p.s, p.y + 0.1 * p.s, p.z + 0.2 * p.s);
    g.add(shine);

    [-0.09, 0.09].forEach(ex => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035 * p.s, 6, 6), eyeMat);
      eye.position.set(p.x + ex * p.s, p.y, p.z + 0.24 * p.s);
      g.add(eye);
    });

    // 羽
    [-1, 1].forEach(dir => {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.09 * p.s, 0.22 * p.s, 3), wingMat);
      wing.position.set(p.x + dir * 0.24 * p.s, p.y + 0.08 * p.s, p.z);
      wing.rotation.z = dir * 1.1;
      wing.rotation.x = 0.3;
      g.add(wing);
    });
  });

  // つるとリーフ (3粒をつなぐ)
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x4a7c3f, flatShading: true });
  const vine = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 6, 12, Math.PI * 1.3), vineMat);
  vine.position.set(0, 0.78, -0.05);
  vine.rotation.x = Math.PI / 2.2;
  g.add(vine);
  const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 4), vineMat);
  leaf.position.set(0, 0.95, -0.15);
  leaf.rotation.x = -0.6;
  g.add(leaf);

  return g;
}

function buildGrapeFairyTrioEvolved() {
  const g = buildGrapeFairyTrio();
  addAuraRing(g, 0x8a3fe0, 0.02, 0.6);
  const sparkleMat = new THREE.MeshBasicMaterial({ color: 0xffe9ff });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const sparkle = new THREE.Mesh(new THREE.OctahedronGeometry(0.03), sparkleMat);
    sparkle.position.set(Math.cos(angle) * 0.5, 0.55 + Math.random() * 0.3, Math.sin(angle) * 0.5);
    g.add(sparkle);
  }
  return g;
}

/** マスクメロン将軍 (ステージ3ボス。自然属性) */
function buildMelonGeneral(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x8fbf5a, flatShading: true, roughness: 0.5 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.65, 16, 14), bodyMat);
  body.position.y = 0.85;
  body.castShadow = true;
  g.add(body);

  // 網目模様 (トーラスを何本も交差させる)
  const netMat = new THREE.MeshStandardMaterial({ color: 0xe8f0c8, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.02, 6, 20), netMat);
    ring.position.y = 0.85;
    ring.rotation.x = Math.PI / 2;
    ring.rotation.z = (i / 5) * Math.PI;
    g.add(ring);
  }
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5 - i * 0.15, 0.02, 6, 20), netMat);
    ring.position.y = 0.35 + i * 0.5;
    g.add(ring);
  }

  // へた(将軍の兜がわり)
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x6a4a28, flatShading: true });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.3, 8), stemMat);
  stem.position.y = 1.55;
  g.add(stem);
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4a838, metalness: 0.4, roughness: 0.4, flatShading: true });
  const crown = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 6, 14, Math.PI), goldMat);
  crown.position.set(0, 1.42, 0.02);
  crown.rotation.x = Math.PI / 2;
  g.add(crown);

  // 肩あて
  [-0.6, 0.6].forEach(ex => {
    const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.15, 0.3), goldMat);
    shoulder.position.set(ex, 1.05, 0);
    g.add(shoulder);
  });

  // 眉+目 (いかつい表情)
  const browMat = new THREE.MeshStandardMaterial({ color: 0x2a3a18 });
  [-0.2, 0.2].forEach((ex, idx) => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.06), browMat);
    brow.position.set(ex, 1.05, 0.58);
    brow.rotation.z = idx === 0 ? 0.35 : -0.35;
    g.add(brow);
  });
  // 2026/08/04 修正: なかまになった後も赤い目のままだと怖い印象になるため、
  // 味方表示のとき(opts.ally)は落ち着いた色にする
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a3a18 : 0xff5020 });
  [-0.2, 0.2].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), eyeMat);
    eye.position.set(ex, 0.92, 0.6);
    g.add(eye);
  });
  const mouth = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.05, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x2a3a18 })
  );
  mouth.position.set(0, 0.72, 0.62);
  g.add(mouth);

  // 脚
  [-0.28, 0.28].forEach(ex => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.3, 8), stemMat);
    leg.position.set(ex, 0.15, 0);
    g.add(leg);
  });

  return g;
}

function buildMelonGeneralEvolved(opts: { ally?: boolean } = {}) {
  const g = buildMelonGeneral(opts);
  addAuraRing(g, 0x4fae4f, 0.02, 1.0);
  const cape = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.9, 0.04),
    new THREE.MeshStandardMaterial({ color: 0x3f6a2f, flatShading: true, side: THREE.DoubleSide })
  );
  cape.position.set(0, 0.85, -0.6);
  g.add(cape);
  return g;
}
