/* =========================================================
   models-stage2-3.js — ステージ2(わがしのしま)+ステージ3(フルーツパーラーのしま)専用モンスター
   2026/08/11: models.js(4499行)から分割
========================================================= */


/* ---------------------------------------------------------
   ステージ2専用モンスター (わがしのしま) — 2026/07/25 追加
   これまでステージ1のチョコドロップ/抹茶ロールを使い回していたのを、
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

  // きなこ粉 (小さな点々。体の表面にまぶす。上半分の前面に)
  const kinakoMat = new THREE.MeshStandardMaterial({ color: 0xe0c078, flatShading: true });
  for (let i = 0; i < 10; i++) {
    // 楕円体の表面に沿わせる(中心に置くと埋もれて見えなくなるため)
    const theta = (Math.random() - 0.5) * Math.PI * 1.1;
    const phi = 0.35 + Math.random() * 0.85;
    const sx = Math.sin(phi) * Math.sin(theta);
    const sy = Math.cos(phi);
    const sz = Math.sin(phi) * Math.cos(theta);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.02 + Math.random() * 0.015, 5, 5), kinakoMat);
    dot.position.set(sx * 0.609, 0.55 + sy * 0.551, sz * 0.609);
    dot.userData.polishPart = 'daifuku-kinako';
    g.add(dot);
  }

  // 2026/12/03 修正(dg): 目と口が体の表面より内側にあって、正面から見えなかった。
  // 体は楕円体(半径0.609)なので、目・口は表面より少し前に出す。
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  [-0.15, 0.15].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(ex, 0.58, 0.60);
    g.add(eye);
  });

  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.06, 0.016, 6, 10, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xc8a878 })
  );
  mouth.position.set(0, 0.44, 0.60);
  mouth.rotation.z = Math.PI;
  g.add(mouth);

  // 桜の葉 (大福のしるし。てっぺんのひねりの横に1枚)
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4a8a3a, flatShading: true, roughness: 0.7 });
  const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 4), leafMat);
  leaf.scale.set(1, 1, 0.35);
  leaf.position.set(0.17, 1.08, 0.03);
  leaf.rotation.z = -0.55;
  leaf.rotation.x = 0.15;
  leaf.castShadow = true;
  leaf.userData.polishPart = 'daifuku-leaf';
  g.add(leaf);

  // ほっぺ (もちのやわらかさを出す)
  const cheekMat = new THREE.MeshBasicMaterial({ color: 0xffb0c0, transparent: true, opacity: 0.6 });
  [-0.3, 0.3].forEach((cx, idx) => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.055, 10), cheekMat);
    cheek.position.set(cx, 0.5, 0.54);
    cheek.rotation.y = idx === 0 ? -0.55 : 0.55;
    cheek.userData.polishPart = 'daifuku-cheek';
    g.add(cheek);
  });

  // もちのしわ (下の方に1本、やわらかい丸みのしるし)
  const fold = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.018, 6, 20),
    new THREE.MeshStandardMaterial({ color: 0xd8c8a8, flatShading: true, transparent: true, opacity: 0.55 })
  );
  fold.rotation.x = Math.PI / 2;
  fold.position.y = 0.32;
  fold.userData.polishPart = 'daifuku-fold';
  g.add(fold);

  // 2026/12/09 変更: 丸い球状のキャラは手足なし(ユーザー指示)。内蔵の腕を外した。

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
  // 2026/12/03 追加(dg): 金粉 (進化のごうかさ。きなこの上に金色の粒を少し)
  const goldPowderMat = new THREE.MeshBasicMaterial({ color: 0xffd24a });
  for (let i = 0; i < 4; i++) {
    const theta = (Math.random() - 0.5) * Math.PI;
    const phi = 0.5 + Math.random() * 0.6;
    const sx = Math.sin(phi) * Math.sin(theta);
    const sy = Math.cos(phi);
    const sz = Math.sin(phi) * Math.cos(theta);
    const gp = new THREE.Mesh(new THREE.SphereGeometry(0.02, 5, 5), goldPowderMat);
    gp.position.set(sx * 0.609, 0.55 + sy * 0.551, sz * 0.609);
    gp.userData.polishPart = 'daifuku-gold-powder';
    g.add(gp);
  }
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

  // 2026/12/03 追加(dg): 焼き目の格子 (たい焼きのしるし。斜めの筋を前後に交差させる。
  // 体は楕円体なので、筋は表面より少し前に出して埋もれないようにする)
  const grillMat = new THREE.MeshStandardMaterial({ color: 0x9a6420, flatShading: true, roughness: 0.6 });
  [0.49, -0.49].forEach(z => {
    [-0.15, 0.15].forEach(x => {
      [0.6, -0.6].forEach(rot => {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.035, 0.03), grillMat);
        strip.position.set(x, 0.55, z);
        strip.rotation.z = rot;
        strip.userData.polishPart = 'taiyaki-grill';
        g.add(strip);
      });
    });
  });

  // 2026/12/03 追加(dg): 魚の口 (目の下に小さく。目と同じ顔の面に置く)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.05, 0.012, 6, 10, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x7a4a1a })
  );
  mouth.position.set(0.34, 0.43, 0.43); // 2026/12/03 修正(du): 体の表面(z=0.421)の前に出す
  mouth.rotation.z = Math.PI;
  mouth.userData.polishPart = 'taiyaki-mouth';
  g.add(mouth);

  // 2026/12/03 追加(dg): 腹びれ (下の方に小さく2枚)
  const finSideMat = new THREE.MeshStandardMaterial({ color: 0xc87d2a, flatShading: true });
  [1, -1].forEach(side => {
    const pfin = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 4), finSideMat);
    pfin.position.set(0.22, 0.28, side * 0.42);
    pfin.rotation.x = side * 1.1;
    pfin.scale.set(1, 1, 0.4);
    pfin.userData.polishPart = 'taiyaki-fin';
    g.add(pfin);
  });

  // 忍者の鉢巻 (結び目つき)
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x1f1f1f, roughness: 0.8 });
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.09, 0.05), bandMat);
  band.position.set(0.32, 0.66, 0.405); // 2026/12/03 修正(du): 体の表面(z=0.431)の前に出す
  band.rotation.y = 0.35; // 楕円体の傾きに沿わせる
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
    // 2026/12/03 修正(du): 楕円体(0.7425,0.4675,0.495)@y=0.55の表面に載せる。
    // z=0.495*sqrt(1-(x/0.7425)^2)+0.01、ハイライトは表面+0.05。
    const exx = ex + 0.32;
    const eyeZ = 0.495 * Math.sqrt(Math.max(0, 1 - (exx / 0.7425) * (exx / 0.7425))) + 0.01;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), eyeMat);
    eye.position.set(exx, 0.55, eyeZ);
    g.add(eye);
    const hl = new THREE.Mesh(new THREE.CircleGeometry(0.015, 6), eyeHlMat);
    const hlX = ex + 0.33;
    const hlZ = 0.495 * Math.sqrt(Math.max(0, 1 - (hlX / 0.7425) * (hlX / 0.7425))) + 0.05;
    hl.position.set(hlX, 0.56, hlZ);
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
  goldPlaque.position.set(0.32, 0.66, 0.46); // 2026/12/03 修正(du): 体の表面の前に出す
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

  // 2026/12/03 追加(dg): 金の手裏剣 (特上の証。あんこ手裏剣の向かい側に)
  const goldShuriken = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.04), goldBandMat);
  goldShuriken.position.set(0.15, 0.7, -0.42);
  goldShuriken.rotation.set(0.3, -0.4, 0.9);
  goldShuriken.userData.polishPart = 'taiyaki-gold-shuriken';
  g.add(goldShuriken);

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
  return wrapModelRootScale(g); // loop10: 生成時倍率を表示側の正規化で捨てない
}

/** はなみ団子三兄弟 (自然属性) */
function buildMitarashiDangoTrio() {
  const g = new THREE.Group();
  const glazeMat = new THREE.MeshStandardMaterial({ color: 0x8a5a28, flatShading: true, transparent: true, opacity: 0.12 }); // 2026/12/20: 三色が茶色に洗われないよう薄く
  const eyeMat   = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });

  // 2026/12/03 変更(dg): 三兄弟で色分け (下から よもぎ・プレーン・さくら)。
  // 三色(よもぎ・プレーン・さくら)がはなみ団子らしく見えるよう、つやは共通のままにする。
  const ballColors = [0x7fb069, 0xfff6e8, 0xf28bb4]; // 2026/12/20: はなみ団子の緑・白・ピンクをはっきり
  [0.32, 0.72, 1.12].forEach((y, bi) => {
    const dangoMat = new THREE.MeshStandardMaterial({ color: ballColors[bi]!, flatShading: true });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), dangoMat);
    ball.position.y = y;
    ball.castShadow = true;
    ball.userData.polishPart = 'dango-ball';
    g.add(ball);

    const glaze = new THREE.Mesh(new THREE.SphereGeometry(0.335, 12, 10), glazeMat);
    glaze.position.y = y;
    g.add(glaze);

    [-0.1, 0.1].forEach(ex => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), eyeMat); // 2026/12/20: 顔を大きく
      eye.position.set(ex, y + 0.02, 0.3);
      g.add(eye);
    });
    // 2026/12/03 変更(dg): 三兄弟で口を変える (下から にっこり・あーん・すました口)。
    // 顔が3つとも同じだと見分けがつかないため。
    if (bi === 0) {
      const mouth = new THREE.Mesh(
        new THREE.TorusGeometry(0.035, 0.01, 5, 8, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0x6a3a18 })
      );
      mouth.position.set(0, y - 0.08, 0.31);
      mouth.rotation.z = Math.PI;
      g.add(mouth);
    } else if (bi === 1) {
      const mouth = new THREE.Mesh(
        new THREE.CircleGeometry(0.04, 10),
        new THREE.MeshStandardMaterial({ color: 0x6a3a18 })
      );
      mouth.position.set(0, y - 0.08, 0.31);
      g.add(mouth);
    } else {
      const mouth = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.014, 0.01),
        new THREE.MeshStandardMaterial({ color: 0x6a3a18 })
      );
      mouth.position.set(0, y - 0.08, 0.31);
      g.add(mouth);
    }
  });

  // 2026/12/03 追加(dg): タレの垂れ (真ん中の団子から1滴)
  const drip = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0x8a5a28, flatShading: true })
  );
  drip.scale.set(1, 1.8, 1);
  drip.position.set(0.14, 0.42, 0.18);
  drip.userData.polishPart = 'dango-drip';
  g.add(drip);

  // 竹串
  const skewer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6),
    new THREE.MeshStandardMaterial({ color: 0xc8a878, flatShading: true })
  );
  skewer.position.y = 0.7;
  g.add(skewer);

  // 2026/12/03 追加(dg): 串の先 (上だけとがらせる)
  const tip = new THREE.Mesh(
    new THREE.ConeGeometry(0.035, 0.14, 6),
    new THREE.MeshStandardMaterial({ color: 0xc8a878, flatShading: true })
  );
  tip.position.y = 1.5;
  tip.userData.polishPart = 'dango-skewer-tip';
  g.add(tip);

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
      // 2026/12/03 修正(dg): 以前は団子の中心から0.28の位置に置いていて、団子(半径0.32)の
      // 中にすっぽり埋もれて見えなかった。表面(0.315)に沿わせて見えるようにする。
      sesame.position.set(Math.cos(angle) * 0.315, y + (Math.random() - 0.5) * 0.1, Math.sin(angle) * 0.315);
      sesame.userData.polishPart = 'dango-sesame';
      g.add(sesame);
    }
  });
  // 2026/12/03 追加(dg): 桜の花 (進化のしるし。一番上の団子のてっぺん、串のまわりに)
  const petalMat = new THREE.MeshBasicMaterial({ color: 0xffb0c0 });
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), petalMat);
    petal.scale.set(1, 0.5, 1);
    petal.position.set(Math.cos(ang) * 0.09, 1.45, Math.sin(ang) * 0.09);
    petal.userData.polishPart = 'dango-blossom';
    g.add(petal);
  }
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

  // 2026/12/16 委任判断: 敵ボスの目は金色。味方表示(opts.ally)は落ち着いた色のまま
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a1a10 : 0xffc94d });
  eyeMat.userData = { preserveBossEyeColor: !opts.ally };
  [-0.16, 0.16].forEach(ex => {
    // 2026/12/17 微調整(夜間点検): 目を大きくし、小さな口を足す
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), eyeMat);
    eye.position.set(ex, 0.98, 0.37);
    g.add(eye);
  });
  const mouth = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.04, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xd8a878, flatShading: true })
  );
  mouth.position.set(0, 0.82, 0.37);
  g.add(mouth);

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
  mouth.position.set(0, 0.34, 0.5); // 2026/12/03 修正(du): 体の表面(z=0.491)の前に出す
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
  const builtInLegs: any[] = [];
  [-0.16, 0.16].forEach(ex => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 8), legMat);
    leg.position.set(ex, 0.12, 0);
    g.add(leg);
    builtInLegs.push(leg);
  });
  // 2026/12/03 追加(dg): この脚はモデル内蔵のもの。ensureModelArmNodes が同じ場所に
  // もう1組の脚を付けないよう、userData に登録する(トレーナーモデルと同じ決まり)。
  g.userData.legL = builtInLegs[0];
  g.userData.legR = builtInLegs[1];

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
  // 2026/12/09 修正(夜間監査): 剣を根元の軸で回るグループにし、武器パーツとして明示登録する。
  // 以前は登録上限で押し出され、剣が振られていなかった。
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x3f8a3f, flatShading: true });
  const leafSword = new THREE.Group();
  leafSword.position.set(0.46, 0.3, 0.1);
  leafSword.rotation.z = -0.7;
  const blade = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.65, 4), bladeMat);
  blade.position.set(0, 0.3, 0);
  leafSword.add(blade);
  g.add(leafSword);
  g.userData.weaponMesh = leafSword;
  g.userData.weaponKind = 'sword';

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
  // 2026/12/17 修正(見た目と名前の点検): 進化名はマスカットなのに紫のぶどうのままだった。
  // 実の色をマスカットの黄緑へ、羽も淡い緑へ寄せる(形・数値・手足なしは不変)。
  g.traverse((o: any) => {
    if (!o || !o.isMesh || !o.material || !o.material.color) return;
    const hex = o.material.color.getHex();
    if (hex === 0x7c4fae) o.material = o.material.clone(), o.material.color.setHex(0x9fd66a);
    else if (hex === 0xd8c8f0) o.material = o.material.clone(), o.material.color.setHex(0xd8f0c8);
  });
  addAuraRing(g, 0x7ac74f, 0.02, 0.6);
  const sparkleMat = new THREE.MeshBasicMaterial({ color: 0xffe9ff });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const sparkle = new THREE.Mesh(new THREE.OctahedronGeometry(0.03), sparkleMat);
    sparkle.position.set(Math.cos(angle) * 0.5, 0.55 + Math.random() * 0.3, Math.sin(angle) * 0.5);
    g.add(sparkle);
  }
  return g;
}

/** ココナッツ大将軍 (ステージ3ボス。GLB読み込み失敗時の手組みヤシ姿) */
function buildCoconutGeneral(opts: { ally?: boolean; phase2?: boolean } = {}) {
  const g = new THREE.Group();
  // 承認姿の代替: 幹・葉には顔を付けず、手も付けない。大きな実3個だけに目を置く。
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8a5a34, flatShading: true, roughness: 0.9 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x6f4426, flatShading: true, roughness: 0.9 });
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.15 - i * 0.008, 0.17 - i * 0.008, 0.38, 9), i % 2 ? bandMat : trunkMat);
    seg.position.set(Math.sin(i * 0.42) * 0.08, 0.2 + i * 0.34, 0);
    seg.rotation.z = -0.07;
    seg.castShadow = true; seg.receiveShadow = true;
    seg.userData.skipCharacterPolish = true;
    g.add(seg);
  }
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f9a4a, flatShading: true, roughness: 0.85, side: THREE.DoubleSide });
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2 + 0.25;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), leafMat);
    leaf.scale.set(0.78, 0.10, 0.24);
    leaf.position.set(Math.cos(angle) * 0.62, 2.28 - Math.abs(Math.sin(angle)) * 0.08, Math.sin(angle) * 0.62);
    leaf.rotation.y = -angle;
    leaf.rotation.z = Math.cos(angle) * -0.38;
    leaf.rotation.x = Math.sin(angle) * 0.38;
    leaf.castShadow = true;
    leaf.userData.skipCharacterPolish = true;
    g.add(leaf);
  }
  const colors = [0xc4742e, 0xcd8038, 0xbc6c2c];
  const positions = [[-0.24, 1.82, 0.15], [0, 1.92, 0.19], [0.25, 1.81, 0.15]];
  const eyes: any[] = [];
  positions.forEach((pos, i) => {
    let nut: any = null;
    if (typeof (window as any).makeCoconutNutModel === 'function') {
      nut = (window as any).makeCoconutNutModel(0.17, colors[i], !!opts.phase2);
    } else {
      nut = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14),
        new THREE.MeshStandardMaterial({ color: colors[i], flatShading: true, roughness: 0.85 }));
      body.scale.set(1, 0.9, 0.92); body.castShadow = true;
      nut.add(body);
      [-1, 1].forEach((side) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8),
          new THREE.MeshBasicMaterial({ color: opts.phase2 ? 0xc20010 : 0x20140e }));
        eye.scale.set(opts.phase2 ? 2.4 : 0.85, opts.phase2 ? 0.55 : 1.15, 0.45);
        eye.position.set(side * 0.063, 0.004, 0.145);
        eye.rotation.z = opts.phase2 ? side * 0.5 : 0;
        nut.add(eye); eyes.push(eye);
      });
    }
    nut.position.set(pos[0], pos[1], pos[2]);
    g.add(nut);
    (nut.userData?.coconutEyes || []).forEach((eye: any) => eyes.push(eye));
  });
  g.userData.coconutPhase2 = !!opts.phase2;
  // 葉の広がりで戦闘表示が潰れないよう、GLB版と近い実寸で正規化する。
  g.userData.measuredSize = { width: 2.2, height: 2.38, depth: 2.2, bottom: 0, centerX: 0 };
  g.userData.foodGlbEyes = eyes;
  g.userData.setBlink = (blink: boolean | number) => {
    const squash = typeof blink === 'number' ? blink : blink ? 0.12 : 1;
    eyes.forEach((eye: any) => { eye.scale.y = squash; });
  };
  const dummy = () => { const o = new THREE.Object3D(); g.add(o); return o; };
  g.userData.armL = dummy(); g.userData.armR = dummy();
  g.userData.legL = dummy(); g.userData.legR = dummy();
  const head = new THREE.Object3D(); head.position.set(0, 1.9, 0); g.add(head);
  g.userData.head = head; g.userData.headGroup = head;
  return g;
}

function buildCoconutGeneralEvolved(opts: { ally?: boolean; phase2?: boolean } = {}) {
  // 進化形も素材姿とそろえ、オーラ輪・マント等の後付け記号は付けない。
  return buildCoconutGeneral(opts);
}
