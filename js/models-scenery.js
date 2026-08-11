/* =========================================================
   models-scenery.js — しま広場のシーナリー(看板/噴水/どうぐや建物/ダイヤショップ建物/港/家/街灯/釣り桟橋/ベンチ)
   2026/08/11: models.js(4499行)から分割
========================================================= */


/* =========================================================
   しま広場 用シーナリー (2026/07/25 追加)
   ガチャ/パーティ機能の建物・噴水・街灯・ベンチなど、
   参考画像のような「広場に建物が並ぶ」構図を再現するためのモデル群
========================================================= */

/** 看板 (canvasテクスチャで文字を描画したプレート) */
function buildSignboard(text, plateColor = '#fff8ec') {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = plateColor;
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#2b1810';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 88);
  ctx.fillStyle = '#3a2a1a';
  // 2026/08/05 修正: 文字数が多い看板(例:「ダイヤショップ」)がはみ出していたため、
  // 横幅(240px程度)に収まるようフォントサイズを自動的に縮小する
  let fontSize = 44;
  ctx.font = `bold ${fontSize}px "M PLUS Rounded 1c", sans-serif`;
  while (ctx.measureText(text).width > 236 && fontSize > 20) {
    fontSize -= 2;
    ctx.font = `bold ${fontSize}px "M PLUS Rounded 1c", sans-serif`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 50);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.43),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true })
  );
  return mesh;
}

/** 広場中央の噴水 */
function buildIslandFountain() {
  const g = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe8d9b8, flatShading: true, roughness: 1 });
  const trimMat  = new THREE.MeshStandardMaterial({ color: 0xc9a568, flatShading: true, roughness: 0.9 });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x6fc8e0, transparent: true, opacity: 0.88, roughness: 0.15 });

  const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.85, 0.35, 20), stoneMat);
  baseRing.position.y = 0.17;
  baseRing.castShadow = true;
  g.add(baseRing);

  const water1 = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.12, 20), waterMat);
  water1.position.y = 0.38;
  g.add(water1);

  const midPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.55, 12), trimMat);
  midPillar.position.y = 0.7;
  g.add(midPillar);

  const midRing = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.9, 0.22, 16), stoneMat);
  midRing.position.y = 1.05;
  g.add(midRing);

  const water2 = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 16), waterMat);
  water2.position.y = 1.17;
  g.add(water2);

  const topPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.5, 10), trimMat);
  topPillar.position.y = 1.42;
  g.add(topPillar);

  const spout = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), new THREE.MeshBasicMaterial({ color: 0xdff5ff }));
  spout.position.y = 1.7;
  g.add(spout);

  // 水しぶき粒子(装飾)
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xeafcff, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 6; i++) {
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.035, 5, 5), dropMat);
    const a = (i / 6) * Math.PI * 2;
    drop.position.set(Math.cos(a) * 0.25, 1.55 + Math.random() * 0.1, Math.sin(a) * 0.25);
    g.add(drop);
  }

  return g;
}

/** ガチャの建物 (青い屋根、ダイヤの看板) */
function buildShopBuilding() {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3f6fb0, flatShading: true, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2a4f85, flatShading: true, roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf0d89a, flatShading: true });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x2b3a52, flatShading: true });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.7, 2.0), wallMat);
  body.position.y = 0.85;
  body.castShadow = true;
  g.add(body);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.15, 4), roofMat);
  roof.position.y = 2.25;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  g.add(roof);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.95, 0.08), doorMat);
  door.position.set(0, 0.48, 1.02);
  g.add(door);

  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.5), trimMat);
  awning.position.set(0, 1.05, 1.15);
  awning.rotation.x = -0.15;
  g.add(awning);

  const diamondMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), diamondMat);
  diamond.position.set(0, 1.35, 1.05);
  g.add(diamond);

  const sign = buildSignboard('ガチャ', '#eaf3ff');
  sign.position.set(0, 1.85, 1.02);
  g.add(sign);

  return g;
}

/**
 * ダイヤショップの建物 (2026/08/05 追加)
 * buildShopBuilding()と同じ構造を踏襲しつつ、紫・銀を基調にした「プレミアム感」のある配色にして
 * ガチャの建物(青)・どうぐや(buildHouseBuilding)と見分けがつくようにした。
 * イカ商人のテーマカラー(桃紫)とも合わせている。
 */
function buildDiamondShopBuilding() {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x6b3a8c, flatShading: true, roughness: 0.85 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x3a2560, flatShading: true, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd8c8f0, flatShading: true });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x2a1840, flatShading: true });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.7, 2.0), wallMat);
  body.position.y = 0.85;
  body.castShadow = true;
  g.add(body);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.15, 4), roofMat);
  roof.position.y = 2.25;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  g.add(roof);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.95, 0.08), doorMat);
  door.position.set(0, 0.48, 1.02);
  g.add(door);

  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.5), trimMat);
  awning.position.set(0, 1.05, 1.15);
  awning.rotation.x = -0.15;
  g.add(awning);

  // ガチャ建物より一回り大きい宝石飾り(プレミアム感を強調)
  const diamondMat = new THREE.MeshStandardMaterial({ color: 0x7fd8f0, flatShading: true, metalness: 0.2, roughness: 0.25 });
  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), diamondMat);
  diamond.position.set(0, 1.4, 1.05);
  g.add(diamond);
  // 小さい飾りダイヤを左右にも
  [-0.55, 0.55].forEach(sx => {
    const small = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), diamondMat);
    small.position.set(sx, 1.1, 1.05);
    g.add(small);
  });

  const sign = buildSignboard('ダイヤショップ', '#f3e8ff');
  sign.position.set(0, 1.85, 1.02);
  g.add(sign);

  return g;
}

/**
 * 港 (桟橋+船)。2026/07/30 追加。
 * ここに近づいて話しかけると、ステージ選択画面(専用フルスクリーン)に移動する。
 */
function buildPortDock() {
  const g = new THREE.Group();
  const woodMat  = new THREE.MeshStandardMaterial({ color: 0x9a6a3a, flatShading: true, roughness: 0.85 });
  const postMat  = new THREE.MeshStandardMaterial({ color: 0x6a4a28, flatShading: true, roughness: 0.9 });
  const hullMat  = new THREE.MeshStandardMaterial({ color: 0xc85a3a, flatShading: true, roughness: 0.8 });
  const deckMat  = new THREE.MeshStandardMaterial({ color: 0xe8c99a, flatShading: true, roughness: 0.85 });
  const mastMat  = new THREE.MeshStandardMaterial({ color: 0x7a5230, flatShading: true, roughness: 0.9 });
  const sailMat  = new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.95, side: THREE.DoubleSide });
  const flagMat  = new THREE.MeshStandardMaterial({ color: 0xc8362a, flatShading: true, side: THREE.DoubleSide });

  // 桟橋 (板を並べて水上に伸ばす)
  const pier = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.42), woodMat);
    plank.position.set(0, 0.02, -0.9 - i * 0.42);
    plank.castShadow = true;
    pier.add(plank);
  }
  // 支柱
  [[-0.6, -1.1], [0.6, -1.1], [-0.6, -3.0], [0.6, -3.0]].forEach(([x, z]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.6, 6), postMat);
    post.position.set(x, -0.28, z);
    pier.add(post);
  });
  g.add(pier);

  // 船本体 (桟橋の先に浮かぶ)
  // 2026/08/11 修正: 桟橋の中央に船が置かれていて出港サインと重なって見えていたため、
  // 桟橋の左側(-x方向)へ寄せて設置した。
  const boat = new THREE.Group();
  boat.position.set(-0.45, 0, -3.7);
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 0.55, 6, 1, false), hullMat);
  hull.scale.set(1, 1, 1.9);
  hull.rotation.z = Math.PI / 2;
  hull.position.y = 0.05;
  hull.castShadow = true;
  boat.add(hull);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 1.9), deckMat);
  deck.position.y = 0.34;
  boat.add(deck);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.7, 6), mastMat);
  mast.position.set(0, 1.2, 0.1);
  boat.add(mast);

  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0.7);
  sailShape.lineTo(0, -0.7);
  sailShape.lineTo(0.62, -0.5);
  sailShape.closePath();
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape), sailMat);
  sail.position.set(0.03, 1.55, 0.1);
  sail.rotation.y = Math.PI / 2;
  boat.add(sail);

  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.18), flagMat);
  flag.position.set(0, 2.15, 0.1);
  boat.add(flag);

  boat.userData.bobPhase = Math.random() * Math.PI * 2;
  g.userData.boat = boat;
  g.add(boat);

  const sign = buildSignboard('しゅっぱつ', '#eaf6ff');
  sign.position.set(0, 1.05, -0.6);
  sign.rotation.x = -0.25;
  g.add(sign);

  return g;
}

/** パーティ編成の建物 (赤い屋根、丸窓) */
function buildHouseBuilding() {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd6714a, flatShading: true, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9c3a2e, flatShading: true, roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf0d89a, flatShading: true });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x5a3320, flatShading: true });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.7, 2.0), wallMat);
  body.position.y = 0.85;
  body.castShadow = true;
  g.add(body);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.15, 4), roofMat);
  roof.position.y = 2.25;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  g.add(roof);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.95, 0.08), doorMat);
  door.position.set(0, 0.48, 1.02);
  g.add(door);

  [-0.75, 0.75].forEach(x => {
    const windowPane = new THREE.Mesh(new THREE.CircleGeometry(0.24, 16), trimMat);
    windowPane.position.set(x, 1.1, 1.01);
    g.add(windowPane);
  });

  const sign = buildSignboard('どうぐや', '#fff1ea');
  sign.position.set(0, 1.85, 1.02);
  g.add(sign);

  return g;
}

/** 街灯 */
function buildLamppost() {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3226, flatShading: true });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.8, 8), poleMat);
  pole.position.y = 0.9;
  g.add(pole);

  const armMat = new THREE.MeshStandardMaterial({ color: 0x3a3226, flatShading: true });
  const arm = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), armMat);
  arm.position.y = 1.82;
  g.add(arm);

  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), new THREE.MeshBasicMaterial({ color: 0xfff2c0 }));
  glow.position.y = 1.82;
  g.add(glow);

  const light = new THREE.PointLight(0xfff0c0, 0.5, 3.5, 2);
  light.position.y = 1.82;
  g.add(light);

  return g;
}

/** ベンチ */
/**
 * 釣り桟橋 (2026/08/05 追加)。
 * これまで釣り場は砂浜の上にマーカーが1つ浮いているだけだったのを、
 * 「しっかり釣れる場所」として、水面へ張り出す木製の桟橋+柵+木箱に作り替えた。
 * ローカル座標で+Z方向へlengthぶん伸びる形で作り、呼び出し側でposition/rotation.yを設定して使う。
 */
function buildFishingDock(length = 3.6) {
  const g = new THREE.Group();
  const woodMat  = new THREE.MeshStandardMaterial({ color: 0x9c6a3e, flatShading: true, roughness: 0.9 });
  const darkMat  = new THREE.MeshStandardMaterial({ color: 0x6b4426, flatShading: true, roughness: 0.9 });
  const postMat  = new THREE.MeshStandardMaterial({ color: 0x5a3a20, flatShading: true, roughness: 0.9 });

  // 板張りの通路 (何枚かの板をすこしずつ色違いで並べて、木の板感を出す)
  const plankCount = Math.max(4, Math.round(length / 0.42));
  for (let i = 0; i < plankCount; i++) {
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.1, 0.4),
      i % 2 === 0 ? woodMat : darkMat
    );
    plank.position.set(0, 0.02, 0.25 + i * 0.42);
    plank.castShadow = true;
    plank.receiveShadow = true;
    g.add(plank);
  }

  // 支柱 (水中に立つ杭)
  for (let i = 0; i < plankCount; i += 2) {
    [-0.5, 0.5].forEach(sx => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.55, 6), postMat);
      post.position.set(sx, -0.25, 0.25 + i * 0.42);
      g.add(post);
    });
  }

  // 手すり (両側、桟橋の途中から先だけ)
  [-0.52, 0.52].forEach(sx => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, length * 0.7), woodMat);
    rail.position.set(sx, 0.42, length * 0.5 + length * 0.1);
    g.add(rail);
    for (let i = 0; i < 4; i++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.05), woodMat);
      post.position.set(sx, 0.22, length * 0.25 + i * (length * 0.5 / 3));
      g.add(post);
    }
  });

  // 先端の木箱 (釣った魚を入れるイメージ)
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.3), darkMat);
  crate.position.set(0.35, 0.15, length - 0.35);
  crate.rotation.y = 0.3;
  crate.castShadow = true;
  g.add(crate);
  const crateBandMat = new THREE.MeshStandardMaterial({ color: 0x3a2a18, flatShading: true });
  [-0.08, 0.08].forEach(oy => {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.03, 0.31), crateBandMat);
    band.position.set(0.35, 0.06 + oy + 0.1, length - 0.35);
    band.rotation.y = 0.3;
    g.add(band);
  });

  // 先端のランタン(棒+灯り)
  const lanternPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6), postMat);
  lanternPole.position.set(-0.4, 0.35, length - 0.3);
  g.add(lanternPole);
  const lanternGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xffd88a, emissive: 0xffb84a, emissiveIntensity: 0.6, flatShading: true })
  );
  lanternGlow.position.set(-0.4, 0.68, length - 0.3);
  g.add(lanternGlow);

  // ロープでまとめた小さな網(装飾)
  const netMat = new THREE.MeshStandardMaterial({ color: 0xd8c8a0, flatShading: true, wireframe: true });
  const net = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), netMat);
  net.position.set(0.42, 0.5, length * 0.4);
  g.add(net);

  return g;
}

function buildBench() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9c6a3e, flatShading: true });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.35), woodMat);
  seat.position.y = 0.35;
  g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 0.06), woodMat);
  back.position.set(0, 0.55, -0.15);
  g.add(back);
  [-0.35, 0.35].forEach(x => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 0.3), woodMat);
    leg.position.set(x, 0.17, 0);
    g.add(leg);
  });
  return g;
}
