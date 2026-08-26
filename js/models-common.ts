/* =========================================================
   models-common.js — 共通ヘルパー(石/木/椰子/岩礁/イカダ/宝箱/回復スポット等の環境プリミティブ + そうび見た目反映まわり: 帽子/マフラー/オーラ/アウトライン)。他のmodels-*.jsより必ず先に読み込むこと
   2026/08/11: models.js(4499行)から分割
========================================================= */

/* =========================================================
   models.js — Three.js プリミティブによる3Dモデル生成
   依存: THREE (three.min.js)
   読み込み順: config.js → models.js
========================================================= */

/* ---------------------------------------------------------
   ユーティリティ: 岩・宝箱
--------------------------------------------------------- */

/** 装飾用の岩を生成して返す */
function makeRock(x: number, z: number) {
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.6 + Math.random() * 0.4, 0),
    new THREE.MeshStandardMaterial({ color: 0x8a8378, flatShading: true })
  );
  rock.position.set(x, 0.4, z);
  rock.castShadow = true;
  return rock;
}

/** 装飾用の木を生成して返す (2026/07/25 追加: ステージ2「森」テーマ用) */
function makeTree(x: number, z: number) {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3420, flatShading: true, roughness: 0.9 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.1, 7), trunkMat);
  trunk.position.y = 0.55;
  trunk.castShadow = true;
  g.add(trunk);

  const leafColors = [0x2f6b2f, 0x387a38, 0x275c27];
  for (let i = 0; i < 3; i++) {
    const leaf = new THREE.Mesh(
      new THREE.ConeGeometry(0.55 - i * 0.12, 0.7, 8),
      new THREE.MeshStandardMaterial({ color: leafColors[i % leafColors.length], flatShading: true, roughness: 0.85 })
    );
    leaf.position.y = 1.15 + i * 0.45;
    leaf.castShadow = true;
    g.add(leaf);
  }

  g.position.set(x, 0, z);
  const scale = 0.9 + Math.random() * 0.4;
  g.scale.set(scale, scale, scale);
  g.rotation.y = Math.random() * Math.PI * 2;
  return g;
}

/** 装飾用のヤシの木を生成して返す (2026/07/28 追加: ステージ3「フルーツパーラーのしま」用) */
function makePalmTree(x: number, z: number) {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0xa88450, flatShading: true, roughness: 0.85 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 1.7, 6), trunkMat);
  trunk.position.y = 0.85;
  trunk.rotation.z = 0.08;
  trunk.castShadow = true;
  g.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f8a4a, flatShading: true, roughness: 0.8, side: THREE.DoubleSide });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const leaf  = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.95, 4), leafMat);
    leaf.position.set(Math.cos(angle) * 0.15, 1.75, Math.sin(angle) * 0.15);
    leaf.rotation.x = Math.PI / 2 - 0.5;
    leaf.rotation.z = -angle;
    g.add(leaf);
  }

  // ココナッツの実
  const coconutMat = new THREE.MeshStandardMaterial({ color: 0x5a3c1e, flatShading: true });
  for (let i = 0; i < 3; i++) {
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), coconutMat);
    const angle = (i / 3) * Math.PI * 2;
    nut.position.set(Math.cos(angle) * 0.16, 1.6, Math.sin(angle) * 0.16);
    g.add(nut);
  }

  g.position.set(x, 0, z);
  const scale = 0.9 + Math.random() * 0.4;
  g.scale.set(scale, scale, scale);
  g.rotation.y = Math.random() * Math.PI * 2;
  return g;
}

/**
 * 海面に浮かぶ岩礁を生成して返す (2026/07/28 追加: ステージ4「カニ軍団のしま」用)
 * 当たり判定つきの障害物として obstacles 配列に登録して使うことを想定。
 */
function makeReefRock(x: number, z: number) {
  const g = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x5a6a68, flatShading: true, roughness: 0.9 });
  const rockCount = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < rockCount; i++) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35 + Math.random() * 0.35, 0), rockMat);
    rock.position.set((Math.random() - 0.5) * 0.6, 0.15 + Math.random() * 0.15, (Math.random() - 0.5) * 0.6);
    rock.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    rock.castShadow = true;
    g.add(rock);
  }
  // 海藻(緑のとげとげ)を少し生やす
  const seaweedMat = new THREE.MeshStandardMaterial({ color: 0x3f8a5a, flatShading: true });
  for (let i = 0; i < 3; i++) {
    const weed = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 4), seaweedMat);
    const angle = Math.random() * Math.PI * 2;
    weed.position.set(Math.cos(angle) * 0.4, 0.1, Math.sin(angle) * 0.4);
    weed.rotation.z = (Math.random() - 0.5) * 0.6;
    g.add(weed);
  }
  g.position.set(x, 0, z);
  return g;
}

/**
 * イカダの見た目モデルを生成して返す (2026/07/28 追加: ステージ4「カニ軍団のしま」用)
 * プレイヤー/パーティの足元に重ねて表示し、海の上を移動している見た目にする。
 */
function buildRaft() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9a6a3a, flatShading: true, roughness: 0.8 });
  for (let i = 0; i < 5; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.3, 8), woodMat);
    log.rotation.z = Math.PI / 2;
    log.position.set(0, 0.02, -0.5 + i * 0.25);
    log.castShadow = true;
    g.add(log);
  }
  // 縛っているロープ(前後2本)
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x6a4a28, flatShading: true });
  [-0.5, 0.5].forEach(zOff => {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.35, 6), ropeMat);
    rope.rotation.x = Math.PI / 2;
    rope.position.set(0, 0.09, zOff);
    g.add(rope);
  });
  return g;
}
function buildChest() {
  const g       = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2a, flatShading: true });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd9a13c, flatShading: true });

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 0.92), woodMat);
  base.position.y = 0.4; base.castShadow = true;
  g.add(base);

  const band1 = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 1.0), trimMat);
  band1.position.y = 0.4;
  g.add(band1);

  // ふた: 奥側(-z)のちょうつがいを軸に開閉できるよう、専用のヒンジグループでラップする
  // (2026/07/26 追加: 開封モーション用。g.userData.lidHingeを回転させると蓋が開く)
  const lidHinge = new THREE.Group();
  lidHinge.position.set(0, 0.8, -0.48);
  g.add(lidHinge);

  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.44, 0.96), woodMat);
  lid.position.set(0, 0.22, 0.48);
  lid.castShadow = true;
  lidHinge.add(lid);

  const band2 = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 1.0), trimMat);
  band2.position.set(0, 0.22, 0.48);
  lidHinge.add(band2);

  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.12), trimMat);
  lock.position.set(0, -0.1, 0.98);
  lidHinge.add(lock);

  // 宝石飾り
  const gemMat = new THREE.MeshBasicMaterial({ color: 0x4adfff });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), gemMat);
  gem.position.set(0, -0.1, 1.0);
  lidHinge.add(gem);

  // 金色の角鉄 (本体側)
  [[-0.68, -0.45], [0.68, -0.45], [-0.68, 0.45], [0.68, 0.45]].forEach(([bx, bz]) => {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.88, 0.14), trimMat);
    corner.position.set(bx, 0.44, bz);
    g.add(corner);
  });

  g.userData.lidHinge = lidHinge;

  return g;
}

/** 回復地点(いやしのいずみ)メッシュを生成して返す。中央の水晶+浮遊する光の粒で回復スポットとわかるようにする */
function buildHealSpring() {
  const g = new THREE.Group();

  const basinMat = new THREE.MeshStandardMaterial({ color: 0x9a8a6a, flatShading: true, roughness: 1 });
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.16, 12), basinMat);
  basin.position.y = 0.08;
  g.add(basin);

  const waterMat = new THREE.MeshStandardMaterial({ color: 0x6fe0d0, transparent: true, opacity: 0.85, roughness: 0.2 });
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 12), waterMat);
  water.position.y = 0.17;
  g.add(water);

  const crystalMat = new THREE.MeshBasicMaterial({ color: 0xb0fff0 });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), crystalMat);
  crystal.position.y = 0.5;
  g.add(crystal);

  const glowLight = new THREE.PointLight(0x7fffe0, 1.0, 4.5, 2);
  glowLight.position.y = 0.55;
  g.add(glowLight);

  // 周囲を漂う光の粒(回復スポットの目印。ふわふわアニメーションさせる)
  const motes = [];
  for (let i = 0; i < 5; i++) {
    const mote = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xe0fff8 })
    );
    const angle = (i / 5) * Math.PI * 2;
    mote.position.set(Math.cos(angle) * 0.55, 0.35 + Math.random() * 0.3, Math.sin(angle) * 0.55);
    g.add(mote);
    motes.push(mote);
  }

  g.userData.crystal = crystal;
  g.userData.motes    = motes;
  g.userData.light    = glowLight;
  g.userData.phase    = Math.random() * Math.PI * 2;

  return g;
}

/* ---------------------------------------------------------
   ヤシの木 (島マップ用)
--------------------------------------------------------- */
function buildPalmTree(x: number, z: number, scale: number) {
  const g      = new THREE.Group();
  const trunk  = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.14, 1.8, 6),
    new THREE.MeshStandardMaterial({ color: 0x9a7a4a })
  );
  trunk.position.y = 0.9;
  trunk.rotation.z = 0.12;
  g.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3fae4f, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const leaf  = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.0, 4), leafMat);
    leaf.position.set(Math.cos(angle) * 0.32, 1.85, Math.sin(angle) * 0.32);
    leaf.rotation.x = Math.PI / 2.2;
    leaf.rotation.y = angle;
    g.add(leaf);
  }

  const coconut = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 6, 6),
    new THREE.MeshStandardMaterial({ color: 0x5a3a20 })
  );
  coconut.position.y = 1.72;
  g.add(coconut);

  g.position.set(x, 0, z);
  g.scale.set(scale, scale, scale);
  return g;
}

/* ---------------------------------------------------------
   進化後モデル (Lv.30到達で見た目が強化される)
--------------------------------------------------------- */
/** 進化演出共通パーツ: 足元に属性カラーの光る輪をつける */
/**
 * 装備の見た目反映: 頭(帽子)・服(マフラー) (2026/08/04 追加、7シートNo.10)
 * 全モンスターモデルに個別で「頭アンカー」を追加するのは大工事になるため、
 * 代わりに「モデル全体のバウンディングボックスの上端」を頭の位置とみなす汎用方式にした。
 * どの低ポリちびキャラも頭部が体の比率の大部分を占めるため、この近似で十分に見栄えする。
 */

/** レア度が高いほど付与するきらめきパーティクル(小さな八面体を数個ちりばめる) */
function addSparkles(g: any, count: number, color: number, radius: number, yBase: number) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + i * 0.7;
    const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.018 + (i % 2) * 0.008), mat);
    s.position.set(Math.cos(ang) * radius, yBase + Math.sin(i * 1.7) * 0.04, Math.sin(ang) * radius);
    g.add(s);
  }
}

/** 星1〜5の帽子メッシュを生成 */
function createHatMesh(rarity: 1 | 2 | 3 | 4 | 5) {
  const g = new THREE.Group();
  switch (rarity) {
    case 1: { // 麦わら帽子
      const brimMat = new THREE.MeshStandardMaterial({ color: 0xe8cf7a, flatShading: true, roughness: 0.8 });
      const brimUnder = new THREE.MeshStandardMaterial({ color: 0xc9a854, flatShading: true, roughness: 0.85 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.025, 16), brimMat);
      g.add(brim);
      const brimEdge = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.012, 6, 16), brimUnder);
      brimEdge.rotation.x = Math.PI / 2;
      g.add(brimEdge);
      const crown = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.13, 12), brimMat);
      crown.position.y = 0.075;
      g.add(crown);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.015, 6, 16),
        new THREE.MeshStandardMaterial({ color: 0xc8362a, flatShading: true, roughness: 0.6 }));
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.025;
      g.add(band);
      break;
    }
    case 2: { // ニット帽
      const knitMat = new THREE.MeshStandardMaterial({ color: 0x4a7c9e, flatShading: true, roughness: 0.85 });
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), knitMat);
      g.add(cap);
      // 編み目の畝(横方向のリブ2本)で単色球のノッペリ感を消す
      [0.03, 0.08].forEach(ry => {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.148 - ry * 0.4, 0.012, 6, 16),
          new THREE.MeshStandardMaterial({ color: 0x3a6280, flatShading: true, roughness: 0.85 }));
        rib.rotation.x = Math.PI / 2; rib.position.y = ry;
        g.add(rib);
      });
      const brimBand = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.02, 6, 16),
        new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.8 }));
      brimBand.rotation.x = Math.PI / 2; brimBand.position.y = -0.01;
      g.add(brimBand);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.9 }));
      pom.position.y = 0.14;
      g.add(pom);
      break;
    }
    case 3: { // リボン付き帽子
      const hatMat = new THREE.MeshStandardMaterial({ color: 0xfbecc8, flatShading: true, roughness: 0.55 });
      const hatShade = new THREE.MeshStandardMaterial({ color: 0xe8d2a0, flatShading: true, roughness: 0.6 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.018, 16), hatMat);
      g.add(brim);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.1, 12), hatMat);
      crown.position.y = 0.06;
      g.add(crown);
      const crownTop = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 12), hatShade);
      crownTop.position.y = 0.11;
      g.add(crownTop);
      const ribbonMat = new THREE.MeshStandardMaterial({ color: 0x6b3a5c, flatShading: true, roughness: 0.45 });
      [-0.08, 0.08].forEach(sx => {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.08, 6), ribbonMat);
        wing.position.set(sx, 0.03, 0.14);
        wing.rotation.z = sx > 0 ? -1.0 : 1.0;
        g.add(wing);
      });
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), ribbonMat);
      knot.position.set(0, 0.03, 0.14);
      g.add(knot);
      const knotHl = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xffffff }));
      knotHl.position.set(0.012, 0.038, 0.155);
      g.add(knotHl);
      break;
    }
    case 4: { // 羽根飾りの帽子
      const hatMat = new THREE.MeshStandardMaterial({ color: 0x3a2e6b, flatShading: true, roughness: 0.4 });
      const hatMatLight = new THREE.MeshStandardMaterial({ color: 0x5646a0, flatShading: true, roughness: 0.45 });
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hatMat);
      g.add(crown);
      const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.018, 6, 16), hatMatLight);
      crownBand.rotation.x = Math.PI / 2; crownBand.position.y = 0.05;
      g.add(crownBand);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.02, 16), hatMat);
      brim.position.y = -0.01;
      g.add(brim);
      const featherMat = new THREE.MeshStandardMaterial({ color: 0xe0a83a, flatShading: true, roughness: 0.5 });
      const featherMat2 = new THREE.MeshStandardMaterial({ color: 0xf0d090, flatShading: true, roughness: 0.5 });
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.22, 6), featherMat);
      feather.position.set(0.1, 0.16, 0);
      feather.rotation.z = -0.5;
      g.add(feather);
      const feather2 = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.13, 6), featherMat2);
      feather2.position.set(0.13, 0.09, 0.02);
      feather2.rotation.z = -0.75;
      g.add(feather2);
      const gemMat = new THREE.MeshStandardMaterial({ color: 0x2fb0d8, flatShading: true, metalness: 0.25, roughness: 0.3 });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.03), gemMat);
      gem.position.set(0, 0.02, 0.19);
      g.add(gem);
      addSparkles(g, 3, 0xc8b0ff, 0.19, 0.05);
      break;
    }
    default: { // 王冠 (星5)
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xe0b23a, flatShading: true, metalness: 0.4, roughness: 0.3 });
      const goldMatLight = new THREE.MeshStandardMaterial({ color: 0xf5d878, flatShading: true, metalness: 0.4, roughness: 0.3 });
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.09, 12), goldMat);
      g.add(band);
      const bandTrim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.012, 6, 16), goldMatLight);
      bandTrim.rotation.x = Math.PI / 2; bandTrim.position.y = 0.05;
      g.add(bandTrim);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 6), i % 2 === 0 ? goldMat : goldMatLight);
        spike.position.set(Math.cos(ang) * 0.14, 0.09, Math.sin(ang) * 0.14);
        g.add(spike);
        // 尖端の小さな飾り玉
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), gemMatForCrown());
        tip.position.set(Math.cos(ang) * 0.14, 0.14, Math.sin(ang) * 0.14);
        g.add(tip);
      }
      const gemMat = new THREE.MeshStandardMaterial({ color: 0xc8362a, flatShading: true, metalness: 0.25, roughness: 0.25 });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.038), gemMat);
      gem.position.set(0, 0.03, 0.165);
      g.add(gem);
      addSparkles(g, 5, 0xfff2b8, 0.2, 0.08);
      break;
    }
  }
  return g;
}

function gemMatForCrown() {
  return new THREE.MeshStandardMaterial({ color: 0x5fd0e8, flatShading: true, metalness: 0.2, roughness: 0.3 });
}

/** 星1〜5のマフラーメッシュを生成 (「服」スロットの見た目) */
function createScarfMesh(rarity: 1 | 2 | 3 | 4 | 5) {
  const g = new THREE.Group();
  switch (rarity) {
    case 1: { // 布切れ
      const mat = new THREE.MeshStandardMaterial({ color: 0xd8c8a0, flatShading: true, roughness: 0.85 });
      const matShade = new THREE.MeshStandardMaterial({ color: 0xc0aa80, flatShading: true, roughness: 0.9 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 6, 16), mat);
      g.add(ring);
      // ほつれた端切れを1枚垂らして「巻いてる感」を出す
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.015), matShade);
      flap.position.set(0.04, -0.11, 0.12); flap.rotation.z = 0.2;
      g.add(flap);
      break;
    }
    case 2: { // リボン結び
      const mat = new THREE.MeshStandardMaterial({ color: 0xc8362a, flatShading: true, roughness: 0.55 });
      const matDark = new THREE.MeshStandardMaterial({ color: 0x9c1f1f, flatShading: true, roughness: 0.6 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.02, 6, 16), mat);
      g.add(ring);
      [-0.06, 0.06].forEach(sx => {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.07, 6), mat);
        wing.position.set(sx, 0, 0.15);
        wing.rotation.z = sx > 0 ? -1.1 : 1.1;
        g.add(wing);
      });
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), matDark);
      knot.position.set(0, 0, 0.15);
      g.add(knot);
      break;
    }
    case 3: { // 毛糸マフラー
      const mat = new THREE.MeshStandardMaterial({ color: 0x4a7c3f, flatShading: true, roughness: 0.85 });
      const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe8d29a, flatShading: true, roughness: 0.85 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 16), mat);
      g.add(ring);
      // 編み目のボーダー柄
      [-0.09, 0.09].forEach(sy => {
        const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 6, 16), stripeMat);
        stripe.position.y = sy;
        g.add(stripe);
      });
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.02), mat);
      tail.position.set(0, -0.12, 0.15);
      g.add(tail);
      const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.03, 0.022), stripeMat);
      fringe.position.set(0, -0.2, 0.15);
      g.add(fringe);
      break;
    }
    case 4: { // 毛皮マフラー
      const mat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.75 });
      const matShade = new THREE.MeshStandardMaterial({ color: 0xe8dcc8, flatShading: true, roughness: 0.8 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.05, 8, 16), mat);
      g.add(ring);
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), i % 2 === 0 ? mat : matShade);
        tuft.position.set(Math.cos(ang) * 0.17, Math.sin(ang) * 0.17 * 0.3, 0);
        g.add(tuft);
      }
      const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.03),
        new THREE.MeshStandardMaterial({ color: 0xe0b23a, flatShading: true, metalness: 0.3, roughness: 0.4 }));
      clasp.position.set(0, -0.15, 0.11);
      g.add(clasp);
      break;
    }
    default: { // 宝石つきマフラー (星5)
      const mat = new THREE.MeshStandardMaterial({ color: 0x6b3a5c, flatShading: true, roughness: 0.45 });
      const matLight = new THREE.MeshStandardMaterial({ color: 0x8a5678, flatShading: true, roughness: 0.5 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 8, 16), mat);
      g.add(ring);
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.008, 6, 16),
        new THREE.MeshStandardMaterial({ color: 0xe0b23a, flatShading: true, metalness: 0.35, roughness: 0.3 }));
      trim.position.y = 0.028;
      g.add(trim);
      const gemMat = new THREE.MeshStandardMaterial({ color: 0x2fb0d8, flatShading: true, metalness: 0.25, roughness: 0.25 });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.045), gemMat);
      gem.position.set(0, -0.14, 0.1);
      g.add(gem);
      const gemSmall1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.02), matLight);
      gemSmall1.position.set(-0.09, -0.11, 0.11);
      g.add(gemSmall1);
      const gemSmall2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.02), matLight);
      gemSmall2.position.set(0.09, -0.11, 0.11);
      g.add(gemSmall2);
      addSparkles(g, 4, 0xc8f0ff, 0.17, -0.02);
      break;
    }
  }
  return g;
}

/**
 * 星1〜5の足装備。頭(createHatMesh)・服(createScarfMesh)は星ごとにシルエットそのものが
 * 変わるのに対し、足だけはずっと同じ箱型ブーツのまま色(+星4以降の羽根)しか変えていなかった。
 * 「装備を変えても変化がわかりにくい」との指摘を受け、頭・服と同じ考え方で星ごとに
 * 形そのものを作り分ける(2026/08/17 全面書き直し)。
 * 星1=わらじ、星2=革のショートブーツ、星3=編み上げロングブーツ、
 * 星4=毛皮トリムのウィンターブーツ、星5=黄金の翼ブーツ。
 */
function createBootsMesh(rarity: 1 | 2 | 3 | 4 | 5) {
  const g = new THREE.Group();
  const addPair = (build: (side: number) => void) => { [-1, 1].forEach(side => build(side)); };
  switch (rarity) {
    case 1: { // わらじ
      const mat = new THREE.MeshStandardMaterial({ color: 0xd8b060, flatShading: true, roughness: 0.85 });
      const strapMat = new THREE.MeshStandardMaterial({ color: 0x9a6a3a, flatShading: true, roughness: 0.75 });
      addPair((side: number) => {
        const sole = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, 0.29), mat);
        sole.position.set(side * 0.13, 0.02, 0.045);
        g.add(sole);
        const strapA = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.02, 0.03), strapMat);
        strapA.position.set(side * 0.13, 0.06, -0.02);
        strapA.rotation.y = 0.5;
        g.add(strapA);
        const strapB = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.02, 0.03), strapMat);
        strapB.position.set(side * 0.13, 0.06, 0.08);
        strapB.rotation.y = -0.5;
        g.add(strapB);
      });
      break;
    }
    case 2: { // 革のショートブーツ
      const mat = new THREE.MeshStandardMaterial({ color: 0x3f7192, flatShading: true, roughness: 0.65 });
      const accentMat = new THREE.MeshStandardMaterial({ color: 0xb9e8ff, flatShading: true, roughness: 0.5 });
      const buckleMat = new THREE.MeshStandardMaterial({ color: 0xe0b23a, flatShading: true, metalness: 0.3, roughness: 0.4 });
      addPair((side: number) => {
        const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.3), mat);
        boot.position.set(side * 0.13, 0.08, 0.045);
        g.add(boot);
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.018, 6, 10), accentMat);
        cuff.rotation.x = Math.PI / 2;
        cuff.position.set(side * 0.13, 0.16, 0.045);
        g.add(cuff);
        const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.01), buckleMat);
        buckle.position.set(side * 0.13, 0.09, 0.2);
        g.add(buckle);
      });
      break;
    }
    case 3: { // 編み上げロングブーツ
      const mat = new THREE.MeshStandardMaterial({ color: 0x5a9b62, flatShading: true, roughness: 0.6 });
      const laceMat = new THREE.MeshStandardMaterial({ color: 0xe8d29a, flatShading: true, roughness: 0.6 });
      const cuffMat = new THREE.MeshStandardMaterial({ color: 0xc8f0b0, flatShading: true, roughness: 0.55 });
      addPair((side: number) => {
        const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.24, 0.28), mat);
        boot.position.set(side * 0.13, 0.12, 0.04);
        g.add(boot);
        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.095, 0.04, 10), cuffMat);
        cuff.position.set(side * 0.13, 0.24, 0.04);
        g.add(cuff);
        [0.06, 0.13, 0.2].forEach(y => {
          const lace = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.015, 0.02), laceMat);
          lace.position.set(side * 0.13, y, 0.19);
          g.add(lace);
        });
      });
      break;
    }
    case 4: { // 毛皮トリムのウィンターブーツ
      const mat = new THREE.MeshStandardMaterial({ color: 0x5a3f91, flatShading: true, roughness: 0.6 });
      const furMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.8 });
      const wingMat = new THREE.MeshStandardMaterial({ color: 0xe4c8ff, flatShading: true, roughness: 0.5 });
      addPair((side: number) => {
        const boot = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.2, 0.3), mat);
        boot.position.set(side * 0.13, 0.1, 0.045);
        g.add(boot);
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * Math.PI - Math.PI / 2;
          const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), furMat);
          tuft.position.set(side * 0.13 + Math.cos(ang) * 0.09, 0.2, 0.045 + Math.sin(ang) * 0.09);
          g.add(tuft);
        }
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.035, 0.32), wingMat);
        wing.position.set(side * 0.13, 0.15, 0.09);
        wing.rotation.z = side * -0.08;
        g.add(wing);
      });
      break;
    }
    default: { // 星5: 黄金の翼ブーツ
      const mat = new THREE.MeshStandardMaterial({ color: 0xd08a24, flatShading: true, metalness: 0.35, roughness: 0.35 });
      const trimMat = new THREE.MeshStandardMaterial({ color: 0xfff0a0, flatShading: true, metalness: 0.4, roughness: 0.3 });
      const wingMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.45 });
      const gemMat = new THREE.MeshStandardMaterial({ color: 0xc8362a, flatShading: true, metalness: 0.25, roughness: 0.25 });
      addPair((side: number) => {
        const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.3), mat);
        boot.position.set(side * 0.13, 0.13, 0.045);
        g.add(boot);
        const trim = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.016, 6, 12), trimMat);
        trim.rotation.x = Math.PI / 2;
        trim.position.set(side * 0.13, 0.26, 0.045);
        g.add(trim);
        const wingBig = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.22, 6), wingMat);
        wingBig.position.set(side * 0.13, 0.17, 0.13);
        wingBig.rotation.z = side * -0.9;
        wingBig.rotation.x = 0.3;
        g.add(wingBig);
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.03), gemMat);
        gem.position.set(side * 0.13, 0.1, 0.2);
        g.add(gem);
      });
      addSparkles(g, 4, 0xfff2b8, 0.2, 0.15);
      break;
    }
  }
  return g;
}

/**
 * fighterの装備(頭・服)をmodelに反映する。モデルのバウンディングボックス上端を頭位置とみなす。
 * party.js / battle-scene.js から、モデル生成直後に呼ぶ想定。
 * @param {THREE.Object3D} model
 * @param {object} fighter - equips.頭 / equips.服 を参照する
 */
function attachEquipmentVisuals(model: any, fighter: Fighter) {
  if (!fighter || !fighter.equips) return;
  const headItem  = fighter.equips['頭'];
  const scarfItem = fighter.equips['服'];
  const bootsItem = fighter.equips['足'];
  if (!headItem && !scarfItem && !bootsItem) return;

  const box = new THREE.Box3().setFromObject(model);
  const topY    = box.max.y;
  const centerX = (box.min.x + box.max.x) / 2;
  const centerZ = (box.min.z + box.max.z) / 2;
  const headHeight = box.max.y - box.min.y;

  // 帽子/マフラーはトレーナー(身長約1.85)基準で作ってあるため、
  // モンスターなど体格が違うモデルに着けても違和感が出ないようスケールを合わせる。
  const REF_HEIGHT = 1.85;
  const fitScale = THREE.MathUtils.clamp(headHeight / REF_HEIGHT, 0.45, 1.6);

  if (headItem) {
    const hat = createHatMesh((headItem.rarity || 1) as 1 | 2 | 3 | 4 | 5);
    // 装備したことが一目で分かるよう、頭装備は少し大きめにする。
    hat.scale.setScalar(fitScale * (1.12 + (headItem.rarity || 1) * 0.035));
    hat.position.set(centerX, topY - headHeight * 0.06, centerZ);
    model.add(hat);
  }
  if (scarfItem) {
    const scarf = createScarfMesh((scarfItem.rarity || 1) as 1 | 2 | 3 | 4 | 5);
    scarf.scale.setScalar(fitScale * (1.05 + (scarfItem.rarity || 1) * 0.03));
    scarf.position.set(centerX, box.min.y + headHeight * 0.78, centerZ);
    model.add(scarf);
  }
  if (bootsItem) {
    const boots = createBootsMesh((bootsItem.rarity || 1) as 1 | 2 | 3 | 4 | 5);
    boots.scale.setScalar(fitScale * (1.05 + (bootsItem.rarity || 1) * 0.04));
    boots.position.set(centerX, box.min.y, centerZ + headHeight * 0.035);
    model.add(boots);
  }

  // 2026/08/17 追加: 帽子・マフラー・ブーツだけでなく、本体の上着(プレイヤーのジャケット/
  // タケオのはっぴ)の配色そのものも装備レベルに応じて変える。「もっと大胆に見た目の変化を」
  // との要望を受け、遠くからでも分かる大きな色面を動かす演出。対象のモデルが
  // buildTrainerModel/buildTakeoNPCでg.userData.equipTintMaterialsにタグ付けしている場合だけ働く。
  applyEquipTierTint(model, fighter);
}

/**
 * 装備している頭・服・足のレア度平均から「見た目の変化レベル」(1〜5)を算出する。
 * 装備していない部位は平均の対象から除外する(何も装備していなければ0)。
 */
function getEquipVisualTier(fighter: Fighter): 0 | 1 | 2 | 3 | 4 | 5 {
  if (!fighter || !fighter.equips) return 0;
  const rarities: number[] = (['頭', '服', '足'] as const)
    .map(part => fighter.equips[part] && fighter.equips[part]!.rarity)
    .filter((r): r is number => !!r);
  if (rarities.length === 0) return 0;
  const avg = rarities.reduce((a, b) => a + b, 0) / rarities.length;
  return Math.max(1, Math.min(5, Math.round(avg))) as 1 | 2 | 3 | 4 | 5;
}

/** 装備レベル(1〜5)ごとの上着配色パレット。レベル1は既定色と同じにしてあり、
 *  レベルが上がるごとに青→緑→紫→紅蓮→黄金と大胆に変わる。 */
const EQUIP_TIER_PALETTE = {
  1: { main: 0x2f6fd0, alt: 0x1e4f9c, trim: 0xfff6e0 }, // 青(既定)
  2: { main: 0x3f9e52, alt: 0x276b34, trim: 0xeaffd8 }, // 緑
  3: { main: 0x8a3fc0, alt: 0x5c2986, trim: 0xf0dcff }, // 紫
  4: { main: 0xe0662c, alt: 0xa8431a, trim: 0xfff0dc }, // 紅蓮
  5: { main: 0xe8c23a, alt: 0xb8901e, trim: 0xfffbe0 }, // 黄金(頭・服・足すべて★5)
};

/**
 * fighterの装備レベルに応じて、モデル本体の上着(ジャケット/はっぴ)の色を塗り替える。
 * モデル側は自分の主要な配色に使っているmaterialインスタンスを
 * g.userData.equipTintMaterials = { main, alt, trim } (alt/trimは無くても可) にタグ付けしておくだけでよい
 * (2026/08/17 追加: buildTrainerModel/buildTakeoNPCでタグ付け済み)。
 * レベル5(頭・服・足すべて★5)では足元に黄金のオーラも追加する。
 */
function applyEquipTierTint(model: any, fighter: Fighter) {
  const tagged = model && model.userData && model.userData.equipTintMaterials;
  if (!tagged) return;
  const tier = getEquipVisualTier(fighter);
  if (tier <= 1) return; // 未装備 or レベル1は既定色のままでよい
  const palette = EQUIP_TIER_PALETTE[tier as 1 | 2 | 3 | 4 | 5];
  if (!palette) return;
  if (tagged.main && tagged.main.color) tagged.main.color.setHex(palette.main);
  if (tagged.alt  && tagged.alt.color)  tagged.alt.color.setHex(palette.alt);
  if (tagged.trim && tagged.trim.color) tagged.trim.color.setHex(palette.trim);
  if (tier >= 5 && typeof addAuraRing === 'function' && !model.userData.equipTierAuraAdded) {
    // モデルごとに体格が違う(プレイヤー/タケオ)ため、足元の実際の横幅からリング半径を決める。
    const box = new THREE.Box3().setFromObject(model);
    const radius = Math.max(0.4, ((box.max.x - box.min.x) + (box.max.z - box.min.z)) / 2 * 0.9);
    addAuraRing(model, palette.trim, box.min.y + 0.02, radius);
    model.userData.equipTierAuraAdded = true;
  }
}

function addAuraRing(g: any, color: number, y: number, radius: number) {
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 0.04, 8, 24),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = y;
  g.add(ring);
  return ring;
}

/**
 * 白っぽいキャラ用の縁取り(アウトライン) (2026/08/03 追加)
 * 大福おばけが背景に溶け込んで見えづらいという指摘への対応。
 * 対象メッシュを少しだけ拡大した「裏面だけ表示する」ダークな複製を重ねることで、
 * トゥーンアウトライン風に輪郭を強調する。色を暗くしすぎず視認性だけ上げたい場合に使う。
 * 白系キャラを今後追加する際(例: ホールケーキ王)も同様の手法で視認性を確保すること。
 */
function addOutline(mesh: any, color = 0x3a2e1a, scale = 1.06) {
  const outlineMat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.scale.copy(mesh.scale).multiplyScalar(scale);
  outline.position.copy(mesh.position);
  outline.rotation.copy(mesh.rotation);
  return outline;
}
