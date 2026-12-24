/* =========================================================
   models-stage1.js — ステージ1(ケーキのしま)専用モンスター + ボス(きのこの大魔王)
   2026/08/11: models.js(4499行)から分割
========================================================= */


/* ---------------------------------------------------------
   敵キャラクター (食べ物モチーフ)
--------------------------------------------------------- */

/** チョコドロップ */
function buildChocoGhost() {
  const g       = new THREE.Group();
  // 高級感のあるつやつやチョコレートマテリアル
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x42230e, roughness: 0.25, metalness: 0.08, flatShading: true });
  const body    = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12), bodyMat);
  body.scale.set(1, 1.15, 1);
  body.position.y = 0.6; body.castShadow = true;
  g.add(body);

  // とろ〜り垂れるチョコドリップ
  const dripMat   = new THREE.MeshStandardMaterial({ color: 0x2e1607, roughness: 0.2, metalness: 0.1, flatShading: true });
  const dripCount = 7;
  for (let i = 0; i < dripCount; i++) {
    const angle = (i / dripCount) * Math.PI * 2;
    const dripLen = 0.22 + (i % 3) * 0.06;
    const drip  = new THREE.Mesh(new THREE.ConeGeometry(0.09, dripLen, 6), dripMat);
    drip.position.set(Math.cos(angle) * 0.52, 0.12, Math.sin(angle) * 0.52);
    drip.rotation.x = Math.PI; drip.castShadow = true;
    g.add(drip);
  }

  // 表情: つぶらな瞳とキラキラハイライト
  const eyeMat   = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  const hlMat    = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.18, 0.18].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.11, 12), eyeMat);
    eye.position.set(ex, 0.66, 0.57);
    g.add(eye);
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.055, 10), pupilMat);
    pupil.position.set(ex, 0.64, 0.585);
    g.add(pupil);
    const hl = new THREE.Mesh(new THREE.CircleGeometry(0.02, 8), hlMat);
    hl.position.set(ex + 0.025, 0.665, 0.588);
    g.add(hl);
  });

  // ほっぺのチーク
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.6 });
  [-0.34, 0.34].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.09, 12), blush);
    cheek.position.set(ex, 0.55, 0.55);
    cheek.rotation.y = ex < 0 ? -0.55 : 0.55;
    g.add(cheek);
  });

  // 頭のチェリー (つややかな実とヘタ)
  const cherryMat = new THREE.MeshStandardMaterial({ color: 0xd61e38, roughness: 0.15, metalness: 0.1 });
  const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), cherryMat);
  cherry.position.set(0, 1.28, 0); cherry.castShadow = true;
  g.add(cherry);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x3d7020, roughness: 0.6 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.14, 4), stemMat);
  stem.position.set(0.03, 1.40, 0);
  stem.rotation.z = -0.3;
  g.add(stem);

  // 2026/12/09 変更: 丸い球状のキャラは手足なし(ユーザー指示)。内蔵の腕を外した。

  // チョコのつやハイライト
  const shine = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 })
  );
  shine.position.set(-0.24, 0.86, 0.48);
  g.add(shine);

  return g;
}

/** バースデーケーキ王 */
function buildCakeKing() {
  const g     = new THREE.Group();
  const tier1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.8, 0.45, 14),
    new THREE.MeshStandardMaterial({ color: 0xf6dfc4, flatShading: true })
  );
  tier1.position.y = 0.225; tier1.castShadow = true;

  const tier2 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.6, 0.4, 14),
    new THREE.MeshStandardMaterial({ color: 0xf4c6d0, flatShading: true })
  );
  tier2.position.y = 0.65; tier2.castShadow = true;

  const tier3 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.42, 0.35, 14),
    new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true })
  );
  tier3.position.y = 1.02; tier3.castShadow = true;

  g.add(tier1, tier2, tier3);

  const crown = new THREE.Mesh(
    new THREE.TorusGeometry(0.3, 0.06, 8, 16),
    new THREE.MeshStandardMaterial({ color: 0xe0b83a, metalness: 0.3, roughness: 0.4 })
  );
  crown.rotation.x = Math.PI / 2;
  crown.position.y = 1.28; crown.castShadow = true;
  g.add(crown);

  const cherry = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xc42840 })
  );
  cherry.position.y = 1.44;
  g.add(cherry);

  for (let i = 0; i < 3; i++) {
    const angle  = (i / 3) * Math.PI * 2;
    const candle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff })
    );
    candle.position.set(Math.cos(angle) * 0.2, 1.2, Math.sin(angle) * 0.2);
    g.add(candle);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.03, 0.08, 6),
      new THREE.MeshBasicMaterial({ color: 0xffb020 })
    );
    flame.position.set(Math.cos(angle) * 0.2, 1.35, Math.sin(angle) * 0.2);
    g.add(flame);
  }

  // 目 (2026/07/28 修正: 大きなキラキラ目+ハイライトに変更してかわいさアップ。
  // 「への字口」の威厳のある表情はそのまま残した)
  const eyeMat       = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.19, 0.19].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), eyeMat);
    eye.position.set(ex, 0.7, 0.62);
    g.add(eye);
    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), highlightMat);
    hl1.position.set(ex + 0.025, 0.73, 0.68);
    g.add(hl1);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), highlightMat);
    hl2.position.set(ex - 0.02, 0.67, 0.68);
    g.add(hl2);
  });

  // ほっぺの赤み (2026/07/28 追加)
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.55 });
  [-0.36, 0.36].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.09, 12), blush);
    cheek.position.set(ex, 0.6, 0.58);
    cheek.rotation.y = ex < 0 ? -0.55 : 0.55;
    g.add(cheek);
  });

  // 口 (王らしい威厳のある「への字口」, 2026/07/25 デザイン強化)
  const mouth = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.03, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x7a3a2a })
  );
  mouth.position.set(0, 0.56, 0.6);
  g.add(mouth);

  // アイシングの垂れ (層と層の間からとろけるクリーム, 2026/07/25 追加)
  const icingMat = new THREE.MeshStandardMaterial({ color: 0xfff6e8, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const drip  = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), icingMat);
    drip.position.set(Math.cos(angle) * 0.56, 0.4, Math.sin(angle) * 0.56);
    drip.rotation.x = Math.PI;
    g.add(drip);
  }

  return g;
}

/** ドーナツリング */
function buildDonutRing() {
  const g     = new THREE.Group();
  const donut = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.22, 10, 20),
    new THREE.MeshStandardMaterial({ color: 0xe8a0c0, flatShading: true })
  );
  donut.rotation.x = Math.PI / 2;
  donut.position.y = 0.45; donut.castShadow = true;
  g.add(donut);

  const sprinkleColors = [0xffe45e, 0x5ed6ff, 0x7bd67a, 0xff6f91, 0xffffff];
  for (let i = 0; i < 14; i++) {
    const angle  = Math.random() * Math.PI * 2;
    const radius = 0.24 + Math.random() * 0.36;
    const spr    = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.09, 5),
      new THREE.MeshStandardMaterial({ color: sprinkleColors[i % sprinkleColors.length] })
    );
    spr.position.set(
      Math.cos(angle) * radius,
      0.58 + Math.random() * 0.06,
      Math.sin(angle) * radius
    );
    spr.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    g.add(spr);
  }

  // 目 (2026/07/28 修正: 大きなキラキラ目+ハイライトに変更)
  const eyeMat       = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), eyeMat);
    eye.position.set(ex, 0.46, 0.61);
    g.add(eye);
    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), highlightMat);
    hl1.position.set(ex + 0.016, 0.48, 0.66);
    g.add(hl1);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 6), highlightMat);
    hl2.position.set(ex - 0.014, 0.43, 0.66);
    g.add(hl2);
  });

  // ほっぺの赤み (2026/07/28 追加)
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.55 });
  [-0.26, 0.26].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.065, 12), blush);
    cheek.position.set(ex, 0.38, 0.56);
    cheek.rotation.y = ex < 0 ? -0.55 : 0.55;
    g.add(cheek);
  });

  // 口 (ぱくっと開けた元気な口, 2026/07/25 デザイン強化)
  const mouth = new THREE.Mesh(
    new THREE.CircleGeometry(0.058, 12),
    new THREE.MeshStandardMaterial({ color: 0x7a2030 })
  );
  mouth.position.set(0, 0.32, 0.60);
  g.add(mouth);

  // 焼き目のグラデーション風の焦げ目 (ドーナツらしい質感の強化)
  const glazeSpotMat = new THREE.MeshStandardMaterial({ color: 0xb8557a, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 0.26 + Math.random() * 0.28;
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.04 + Math.random() * 0.025, 8), glazeSpotMat);
    spot.position.set(Math.cos(angle) * radius, 0.61 + Math.random() * 0.05, Math.sin(angle) * radius);
    spot.lookAt(spot.position.x * 2, 3, spot.position.z * 2);
    g.add(spot);
  }

  return g;
}

/** いちごタルト姫 */
/**
 * いちごタルト姫
 * (2026/07/28 修正: 「もっとかわいく」との要望を受けて、目を大きなキラキラ目+
 *  ハイライトに変更し、ほっぺの赤みを追加。クラウンベリーは変えず、
 *  お姫様らしいシルエットは維持した)
 */
function buildTartPrincess() {
  const g     = new THREE.Group();
  const crust = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.7, 0.22, 14),
    new THREE.MeshStandardMaterial({ color: 0xd9a066, flatShading: true })
  );
  crust.position.y = 0.11; crust.castShadow = true;
  g.add(crust);

  const cream = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xfff6e8, flatShading: true })
  );
  cream.position.y = 0.22; cream.castShadow = true;
  g.add(cream);

  const berryMat = new THREE.MeshStandardMaterial({ color: 0xd6304a, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const berry = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 8), berryMat);
    berry.position.set(Math.cos(angle) * 0.28, 0.55, Math.sin(angle) * 0.28);
    berry.rotation.x = Math.PI; berry.castShadow = true;
    g.add(berry);
  }

  const crownBerry = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 8), berryMat);
  crownBerry.position.y = 0.72;
  crownBerry.rotation.x = Math.PI;
  g.add(crownBerry);

  // ほっぺの赤み (2026/07/28 追加)
  const blush = new THREE.MeshBasicMaterial({ color: 0xff8aa0, transparent: true, opacity: 0.8 });
  [-0.34, 0.34].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.075, 12), blush);
    cheek.position.set(ex, 0.28, 0.37);
    cheek.rotation.y = ex < 0 ? -0.55 : 0.55;
    g.add(cheek);
  });

  // 目 (2026/07/28 修正: 大きなキラキラ目+ハイライト2つに変更)
  const eyeMat       = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.17, 0.17].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), eyeMat);
    eye.position.set(ex, 0.33, 0.44); // 2026/12/03 修正(du): クリームの表面の前に出す
    g.add(eye);
    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 6), highlightMat);
    hl1.position.set(ex + 0.022, 0.36, 0.49); // 2026/12/03 修正(du): 目の表面に載せる(0.47だと目の球の中に隠れる)
    g.add(hl1);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), highlightMat);
    hl2.position.set(ex - 0.018, 0.30, 0.5);
    g.add(hl2);
  });

  // 口 (お姫様らしい小さな笑顔, 2026/07/25 デザイン強化)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.055, 0.018, 6, 10, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xa8384a })
  );
  mouth.position.set(0, 0.24, 0.5); // 2026/12/03 修正(du): クリームの表面の前に出す
  mouth.rotation.z = Math.PI;
  g.add(mouth);

  // クリームのツヤ (瑞々しさを出すハイライト)
  const shine = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 })
  );
  shine.position.set(-0.18, 0.42, 0.34); // 2026/12/03 修正(du): クリームの表面(z=0.421)の前に出す
  g.add(shine);

  return g;
}

/* ---------------------------------------------------------
   ENEMY_TYPES — 全敵キャラクターのマスタデータ
   (build関数を参照するため models.js 末尾に定義)
--------------------------------------------------------- */
/** 抹茶ロール (自然属性) */
function buildMatchaRoll() {
  const g = new THREE.Group();
  const rollMat = new THREE.MeshStandardMaterial({ color: 0x4a7c3f, flatShading: true });
  const roll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 0.6, 0.4, 16),
    rollMat
  );
  roll.rotation.x = Math.PI / 2;
  roll.position.y = 0.6;
  roll.castShadow = true;
  g.add(roll);

  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfffcf0, flatShading: true });
  const innerRoll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.48, 0.41, 16),
    creamMat
  );
  innerRoll.rotation.x = Math.PI / 2;
  innerRoll.position.y = 0.6;
  g.add(innerRoll);

  const spiralMat = new THREE.MeshStandardMaterial({ color: 0x4a7c3f, flatShading: true });
  // 2026/12/17 修正(全キャラ顔点検): 渦の四角(中心x=0.1・一辺0.15)が
  // 右目の中心(x=0.16)と重なり、目が四角に食い込んで半分隠れて見えた。
  // 四角を小さくして中央(x=0)へ寄せ、目・口と重ならないようにする。
  const spiral = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.12, 0.42),
    spiralMat
  );
  spiral.position.set(0, 0.62, 0);
  g.add(spiral);

  // 目 (2026/07/28 修正: 大きなキラキラ目+ハイライトに変更)
  const eyeMat       = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.16, 0.16].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), eyeMat);
    eye.position.set(ex, 0.61, 0.24);
    g.add(eye);
    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), highlightMat);
    hl1.position.set(ex + 0.02, 0.64, 0.29);
    g.add(hl1);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), highlightMat);
    hl2.position.set(ex - 0.016, 0.58, 0.29);
    g.add(hl2);
  });

  // 口 (2026/07/28 追加: 今まで無かったのでにっこり口を追加)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.045, 0.012, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x2f5a28 })
  );
  mouth.position.set(0, 0.5, 0.21); // 2026/12/03 修正(du): ロールの端面(z=0.2)の前に出す
  mouth.rotation.x = Math.PI;
  g.add(mouth);

  // ほっぺの赤み (2026/07/28 追加)
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.55 });
  [-0.32, 0.32].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.075, 12), blush);
    cheek.position.set(ex, 0.55, 0.2);
    cheek.rotation.y = ex < 0 ? -0.6 : 0.6;
    g.add(cheek);
  });

  return g;
}

/** チョコドロップ 進化形態: ビターチョコドロップ (闇) */
function buildChocoGhostEvolved() {
  const g = buildChocoGhost();
  g.scale.set(1.25, 1.25, 1.25);

  // ビターチョコ特有の深いダークカラーと金箔・カカオニブのトッピング
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.8, roughness: 0.2 });
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.12, 5), goldMat);
  crown.position.set(0, 1.35, 0);
  g.add(crown);

  // カカオニブのキューブ装飾
  const nibMat = new THREE.MeshStandardMaterial({ color: 0x1a0a03, roughness: 0.9, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const nib = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), nibMat);
    const angle = (i / 6) * Math.PI * 2;
    nib.position.set(Math.cos(angle) * 0.42, 0.6 + Math.sin(i * 2) * 0.15, Math.sin(angle) * 0.42);
    nib.rotation.set(i * 0.5, i * 0.3, i * 0.8);
    g.add(nib);
  }

  addAuraRing(g, 0x6a1ba0, 0.025, 0.9);
  return wrapModelRootScale(g); // loop10: 生成時倍率を表示側の正規化で捨てない
}

/** バースデーケーキ王 進化形態: バースデーケーキ大王 (光) */
function buildCakeKingEvolved() {
  const g = buildCakeKing();
  g.scale.set(1.2, 1.25, 1.2);

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.04, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xfff3b0 })
  );
  halo.position.y = 1.75;
  g.add(halo);

  addAuraRing(g, 0xb07800, 0.02, 0.95);
  return wrapModelRootScale(g); // loop10: 生成時倍率を表示側の正規化で捨てない
}

/** ドーナツリング 進化形態: アツアツドーナツリング (炎) */
function buildDonutRingEvolved() {
  const g = buildDonutRing();
  g.scale.set(1.2, 1.2, 1.2);

  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff7a30 });
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 6), flameMat);
    flame.position.set(Math.cos(angle) * 0.55, 0.5 + Math.sin(i) * 0.05, Math.sin(angle) * 0.55);
    flame.rotation.x = Math.PI;
    g.add(flame);
  }

  addAuraRing(g, 0xc8361a, 0.02, 0.85);
  return wrapModelRootScale(g); // loop10: 生成時倍率を表示側の正規化で捨てない
}

/** いちごタルト姫 進化形態: ダブルいちごタルト姫 (光) */
function buildTartPrincessEvolved() {
  const g = buildTartPrincess();
  g.scale.set(1.2, 1.2, 1.2);

  // ダブルイチゴ盛り (上段にもう1つの大粒イチゴ)
  const topBerryMat = new THREE.MeshStandardMaterial({ color: 0xe61c3c, roughness: 0.2, metalness: 0.05 });
  const topBerry = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.32, 8), topBerryMat);
  topBerry.position.set(0, 0.95, 0);
  g.add(topBerry);

  // ロイヤルティアラ
  const tiaraMat = new THREE.MeshStandardMaterial({ color: 0xffe680, metalness: 0.7, roughness: 0.2 });
  const tiara = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 8, 16, Math.PI), tiaraMat);
  tiara.rotation.x = Math.PI / 2;
  tiara.position.y = 0.82;
  g.add(tiara);

  addAuraRing(g, 0xe0a020, 0.025, 0.85);
  return wrapModelRootScale(g); // loop10: 生成時倍率を表示側の正規化で捨てない
}

/** 抹茶ロール 進化形態: 抹茶ロール大樹 (自然) */
function buildMatchaRollEvolved() {
  const g = buildMatchaRoll();
  g.scale.set(1.15, 1.3, 1.15);

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f9142, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 5), leafMat);
    leaf.position.set(Math.cos(angle) * 0.25, 0.95, Math.sin(angle) * 0.25);
    leaf.rotation.x = Math.PI;
    g.add(leaf);
  }

  addAuraRing(g, 0x246e2e, 0.02, 0.8);
  return wrapModelRootScale(g); // loop10: 生成時倍率を表示側の正規化で捨てない
}

/** 毒きのこ (自然属性) — 画像のようなずっしり丸い体に赤いキノコが生えているモンスター */
function buildMushroomBoss(opts: any = {}) {
  const g = new THREE.Group();

  // ボディ — ずっしりした丸い角张り
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd4c8a8, flatShading: true, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.75, 14, 10), bodyMat);
  body.scale.set(1.15, 1.05, 1.1);
  body.position.y = 0.72;
  body.castShadow = true;
  g.add(body);

  // 腐葉層 — 下半を少し木色に
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xa89878, flatShading: true, roughness: 1 });
  const baseBody = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.55, 0.5, 12), baseMat);
  baseBody.position.y = 0.25;
  baseBody.castShadow = true;
  g.add(baseBody);

  // なまこ髪 (ボディ横幅に旀) — 大型キノコを何本か繋りまとめたような形
  const capMat    = new THREE.MeshStandardMaterial({ color: 0xc23030, flatShading: true, roughness: 0.7 });
  const capSpotMat = new THREE.MeshBasicMaterial({ color: 0xfff5e0 });

  // メインキノコ (真正面上)
  const mainCap = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8, 0, Math.PI*2, 0, Math.PI*0.6), capMat);
  mainCap.position.set(0, 1.42, 0);
  mainCap.castShadow = true;
  g.add(mainCap);

  const mainStem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.28, 8), bodyMat);
  mainStem.position.set(0, 1.2, 0);
  g.add(mainStem);

  // 山の点
  for (let si = 0; si < 4; si++) {
    const sAngle = (si / 4) * Math.PI * 2 + 0.3;
    const r      = 0.47; // 2026/12/03 修正(du): カサの表面(y=1.7)に載る半径に固定
    const sx = Math.cos(sAngle) * r;
    const sz = Math.sin(sAngle) * r;
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.06 + Math.random()*0.04, 8), capSpotMat);
    spot.position.set(sx, 1.7, sz);
    spot.lookAt(sx * 3, 3.5, sz * 3);
    g.add(spot);
  }

  // サイドキノコ (左)
  const sideCapL = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 7, 0, Math.PI*2, 0, Math.PI*0.6), capMat);
  sideCapL.position.set(-0.5, 1.18, 0.1);
  sideCapL.rotation.z = -0.3;
  sideCapL.castShadow = true;
  g.add(sideCapL);
  const sideStemL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.18, 6), bodyMat);
  sideStemL.position.set(-0.46, 1.06, 0.1);
  sideStemL.rotation.z = -0.3;
  g.add(sideStemL);

  // サイドキノコ (右)
  const sideCapR = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 7, 0, Math.PI*2, 0, Math.PI*0.6), capMat);
  sideCapR.position.set(0.52, 1.22, 0.05);
  sideCapR.rotation.z = 0.35;
  sideCapR.castShadow = true;
  g.add(sideCapR);
  const sideStemR = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.15, 6), bodyMat);
  sideStemR.position.set(0.48, 1.1, 0.05);
  sideStemR.rotation.z = 0.35;
  g.add(sideStemR);

  // 小さなキノコ (左耂部)
  const tinyCap1 = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6, 0, Math.PI*2, 0, Math.PI*0.55), capMat);
  tinyCap1.position.set(-0.62, 0.75, 0.57); // 2026/12/03 修正(du): 体の表面(z=0.572)に載せる
  g.add(tinyCap1);
  const tinyCap2 = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6, 0, Math.PI*2, 0, Math.PI*0.55), capMat);
  tinyCap2.position.set(0.60, 0.72, 0.58);
  g.add(tinyCap2);

  // 目 (2026/12/16 委任判断: 敵ボスの目は赤でなく金。味方は落ち着いた色のまま)
  const eyeMat    = new THREE.MeshStandardMaterial({ color: opts.ally ? 0x2a1a10 : 0x8a5a10, flatShading: true });
  const eyeGlowMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a1a10 : 0xffc94d });
  eyeMat.userData = { preserveBossEyeColor: !opts.ally };
  eyeGlowMat.userData = { preserveBossEyeColor: !opts.ally };
  [-0.22, 0.22].forEach((ex, idx) => {
    // 外側の目
    const eyeOuter = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), eyeMat);
    eyeOuter.position.set(ex, 0.84, 0.73); // 2026/12/03 修正(du): 体の表面(z=0.788)の前に出す
    eyeOuter.scale.set(1, 0.6, 0.7);
    g.add(eyeOuter);
    // 光る瞳子
    const eyeGlow = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 7), eyeGlowMat);
    eyeGlow.position.set(ex, 0.84, 0.77);
    g.add(eyeGlow);
    // 山屡たまゆ
    const browMat = new THREE.MeshStandardMaterial({ color: 0x4a2020, flatShading: true });
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.06), browMat);
    brow.position.set(ex, 0.94, 0.77);
    brow.rotation.z = idx === 0 ? 0.3 : -0.3;
    g.add(brow);
  });

  // 小さなバビ (脂肪たっぷり感)
  const blobMat = new THREE.MeshStandardMaterial({ color: 0xccc0a0, flatShading: true, roughness: 0.9 });
  [[-0.58, 0.5, 0.5, 0.15], [0.55, 0.48, 0.55, 0.13], [-0.2, 0.28, 0.68, 0.11], [0.22, 0.3, 0.66, 0.10]].forEach(([bx, by, bz, br]) => {
    const blob = new THREE.Mesh(new THREE.SphereGeometry(br, 8, 6), blobMat);
    blob.position.set(bx, by, bz);
    g.add(blob);
  });

  // 自然属性の「かび」演出用オーラリング
  addAuraRing(g, 0x246e2e, 0.04, 0.9);

  return g;
}

/** 毒きのこ 進化 (大樹キノコ王) */
function buildMushroomBossEvolved(opts: any = {}) {
  const g = buildMushroomBoss(opts);
  g.scale.set(1.2, 1.2, 1.2);

  // 追加の巨大キノコ
  const capMat = new THREE.MeshStandardMaterial({ color: 0xa01818, flatShading: true });
  const megaCap = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8, 0, Math.PI*2, 0, Math.PI*0.55), capMat);
  megaCap.position.set(0.15, 1.85, 0);
  megaCap.rotation.z = 0.2;
  g.add(megaCap);

  // 木の根のようなもの
  const rootMat = new THREE.MeshStandardMaterial({ color: 0x6a4a28, flatShading: true });
  [-0.4, 0.4].forEach(rx => {
    const root = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 0.1), rootMat);
    root.position.set(rx, -0.05, 0.3);
    root.rotation.z = rx > 0 ? 0.4 : -0.4;
    g.add(root);
  });

  addAuraRing(g, 0x1a5e22, 0.04, 1.1);
  return wrapModelRootScale(g); // loop10: 生成時倍率を表示側の正規化で捨てない
}
