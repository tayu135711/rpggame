/* =========================================================
   models-scenery.js — しま広場のシーナリー(看板/噴水/どうぐや建物/ダイヤショップ建物/港/家/街灯/釣り桟橋/ベンチ)
   2026/08/11: models.js(4499行)から分割
========================================================= */

/* ---------------------------------------------------------
   静的プロップの描画結合 (2026/12/05 追加・性能対策)
   島シーンは小さなメッシュの寄せ集めが多く、実測で1フレーム
   約460回のドローコールに達していた。見た目を一切変えずに
   描画回数だけを減らすため、「同じマテリアル＋同じ影フラグ＋
   同じ描画順」の静的メッシュ同士を1つのジオメトリに結合する。
   - 変換(位置・回転・スケール)はジオメトリ側へ焼き込む。
   - マテリアルは元のインスタンスをそのまま使うので、後から
     色を変える処理があってもそのまま効く。
   - 対象はグループ直下の Mesh だけ。ライト等の非メッシュ、
     配列マテリアル、結合相手が1つしかないものは触らない。
   - 動く物・個別に透明度を変える物(遮蔽フェード対象の街灯や
     ヤシの木など)には使わないこと。静的プロップのビルダーの
     中でのみ呼ぶ。
--------------------------------------------------------- */
function mergeStaticPropMeshes(root: any): void {
  interface Bucket { mat: any; castShadow: boolean; receiveShadow: boolean; renderOrder: number; parts: Array<{ baked: any; original: any }>; }
  const buckets = new Map<string, Bucket>();
  [...root.children].forEach((child: any) => {
    if (!child || !child.isMesh || Array.isArray(child.material) || !child.geometry) return;
    const geo = child.geometry;
    const attrKey = Object.keys(geo.attributes).sort().join(',');
    const key = [child.material.uuid, child.castShadow ? 1 : 0, child.receiveShadow ? 1 : 0, child.renderOrder, attrKey].join('|');
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { mat: child.material, castShadow: !!child.castShadow, receiveShadow: !!child.receiveShadow, renderOrder: child.renderOrder, parts: [] };
      buckets.set(key, bucket);
    }
    child.updateMatrix();
    const baked = geo.index ? geo.toNonIndexed() : geo.clone();
    baked.applyMatrix4(child.matrix);
    bucket.parts.push({ baked, original: child });
  });
  buckets.forEach(bucket => {
    if (bucket.parts.length < 2) {
      bucket.parts.forEach(p => p.baked.dispose());
      return;
    }
    const attrNames = Object.keys(bucket.parts[0].baked.attributes);
    let totalVerts = 0;
    bucket.parts.forEach(p => { totalVerts += p.baked.attributes.position.count; });
    const merged = new THREE.BufferGeometry();
    attrNames.forEach(name => {
      const first = bucket.parts[0].baked.attributes[name];
      const itemSize = first.itemSize;
      const arr = new (first.array.constructor as any)(totalVerts * itemSize);
      let offset = 0;
      bucket.parts.forEach(p => {
        const attr = p.baked.attributes[name];
        arr.set(attr.array, offset);
        offset += attr.array.length;
      });
      merged.setAttribute(name, new THREE.BufferAttribute(arr, itemSize));
    });
    const mesh = new THREE.Mesh(merged, bucket.mat);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    mesh.renderOrder = bucket.renderOrder;
    root.add(mesh);
    bucket.parts.forEach(p => {
      root.remove(p.original);
      p.original.geometry.dispose();
      p.baked.dispose();
    });
  });
}


/* =========================================================
   汎用ネイチャー装飾 (2026/08/15 追加)
   迷路の壁際に散らして「ただの単色壁」から一歩進んだ雰囲気を出すための、
   当たり判定なしの軽量プロップ群。ステージごとに色だけ変えて使い回す。
========================================================= */

/** 針葉樹(円錐を重ねたシルエット)。深い森・不気味な森など向け */
function buildPineTreeProp(leafHex = 0x223a24, trunkHex = 0x2a2018) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.22, 1.4, 6),
    new THREE.MeshStandardMaterial({ color: trunkHex, flatShading: true, roughness: 1 })
  );
  trunk.position.y = 0.7;
  trunk.castShadow = true;
  g.add(trunk);
  const leafMat = new THREE.MeshStandardMaterial({ color: leafHex, flatShading: true, roughness: 1 });
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.9 - i * 0.2, 1.1, 7), leafMat);
    cone.position.y = 1.5 + i * 0.75;
    cone.castShadow = true;
    g.add(cone);
  }
  mergeStaticPropMeshes(g); // 2026/12/05: 円錐3つは同一マテリアル・同一影設定なので1メッシュに結合(見た目不変・フィールド装飾の描画削減)
  return g;
}

/** 広葉樹(丸い樹冠1〜2玉)。里山・果樹園っぽい雰囲気向け */
function buildLeafyTreeProp(leafHex = 0x4a8a3a, trunkHex = 0x5a4028) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.2, 1.1, 6),
    new THREE.MeshStandardMaterial({ color: trunkHex, flatShading: true, roughness: 1 })
  );
  trunk.position.y = 0.55;
  trunk.castShadow = true;
  g.add(trunk);
  const leafMat = new THREE.MeshStandardMaterial({ color: leafHex, flatShading: true, roughness: 0.9 });
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 0), leafMat);
  top.position.y = 1.5;
  top.castShadow = true;
  g.add(top);
  const sub = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), leafMat);
  sub.position.set(0.45, 1.25, 0.15);
  sub.castShadow = true;
  g.add(sub);
  mergeStaticPropMeshes(g); // 2026/12/05: 樹冠2玉は同一マテリアル・同一影設定なので1メッシュに結合(見た目不変)
  return g;
}

/** ごろっとした岩のかたまり。港・洞窟・グリル台っぽい無機質な雰囲気向け */
function buildRockClusterProp(colorHex = 0x8a8a86, random: () => number = Math.random) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, flatShading: true, roughness: 1 });
  const sizes = [[0.5, 0, 0, 0], [0.32, 0.35, 0.1, 0.5], [0.26, -0.3, 0.08, -0.4]];
  sizes.forEach(([r, dx, dy, dz]) => {
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(r!, 0), mat);
    rock.position.set(dx!, r! * 0.6 + dy!, dz!);
    rock.rotation.set(random() * Math.PI, random() * Math.PI, 0);
    rock.castShadow = true;
    g.add(rock);
  });
  mergeStaticPropMeshes(g); // 2026/12/05: 3つの岩は同一マテリアル・同一影設定なので1メッシュに結合(見た目不変)
  return g;
}

/** 貝殻 (2026/12/03 追加・島の拡張E・F): 浜辺に置く小さな二枚貝。半球を平たくし、筋を3本付けただけの小物。 */
function buildShellProp(shellHex = 0xffe8d8) {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: shellHex, roughness: 0.7, flatShading: true })
  );
  shell.scale.y = 0.55;
  shell.position.y = 0.02;
  shell.castShadow = true;
  g.add(shell);
  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0xf2c9a0, roughness: 0.8 });
  for (let i = -1; i <= 1; i++) {
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.26), ridgeMat);
    ridge.position.set(i * 0.07, 0.05, 0);
    ridge.rotation.x = -0.3;
    g.add(ridge);
  }
  mergeStaticPropMeshes(g); // 2026/12/05: 筋3本を1メッシュに結合(見た目不変)
  return g;
}

/** ヒトデ (2026/12/03 追加・島の拡張E・F): 砂浜に置く星形のヒトデ。ShapeGeometryで平たく作る。 */
function buildStarfishProp(starHex = 0xff8c42) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = (i % 2 === 0) ? 0.22 : 0.09;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  shape.closePath();
  const mesh = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshStandardMaterial({ color: starHex, roughness: 0.9, side: THREE.DoubleSide })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.02;
  return mesh;
}

/** 潮だまり (2026/12/03 追加・島の拡張E・F): 砂浜の水たまり。2枚の円盤+縁の小石3つ。 */
function buildTidePoolProp() {
  const g = new THREE.Group();
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(0.7, 20),
    new THREE.MeshStandardMaterial({ color: 0x4a90c2, roughness: 0.2, transparent: true, opacity: 0.85 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.015;
  g.add(water);
  const inner = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 16),
    new THREE.MeshStandardMaterial({ color: 0x7fc4e8, roughness: 0.2, transparent: true, opacity: 0.7 })
  );
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.02;
  g.add(inner);
  const pebbleMat = new THREE.MeshStandardMaterial({ color: 0x8a8a86, roughness: 1 });
  [[0.62, 0.2], [-0.55, 0.35], [0.1, -0.65]].forEach(([px, pz]) => {
    const pebble = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), pebbleMat);
    pebble.scale.y = 0.6;
    pebble.position.set(px, 0.03, pz);
    g.add(pebble);
  });
  mergeStaticPropMeshes(g); // 2026/12/05: 小石3つを1メッシュに結合(水面の円盤は元々個別のまま)
  return g;
}

/** 実のなる茂み。果樹園・お菓子っぽい甘い雰囲気向け(実の色を変えて使い回す) */
function buildBerryBushProp(leafHex = 0x3a7a34, berryHex = 0xe85a5a) {
  const g = new THREE.Group();
  const leafMat = new THREE.MeshStandardMaterial({ color: leafHex, flatShading: true, roughness: 0.9 });
  const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), leafMat);
  bush.position.y = 0.4;
  bush.castShadow = true;
  g.add(bush);
  const berryMat = new THREE.MeshStandardMaterial({ color: berryHex, flatShading: true, roughness: 0.5 });
  for (let i = 0; i < 5; i++) {
    const berry = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), berryMat);
    const angle = (i / 5) * Math.PI * 2;
    berry.position.set(Math.cos(angle) * 0.32, 0.4 + Math.sin(i) * 0.15, Math.sin(angle) * 0.32);
    g.add(berry);
  }
  mergeStaticPropMeshes(g); // 2026/12/05: 実5つは同一マテリアル・同一影設定なので1メッシュに結合(見た目不変)
  return g;
}

/**
 * カップケーキ(フリル紙カップ+3段フロスティング+チェリー)。2026/08/31 追加。
 * ステージ1「ケーキのしま」向け。buildBerryBushPropと同じ縦シルエットの
 * 差し替え用プロップで、迷路の壁際にスイーツらしい彩りを出す。
 */
function buildCupcakeProp(wrapperHex = 0xf2a6c6, frostingHex = 0xfff3e0, cherryHex = 0xd6304a) {
  const g = new THREE.Group();
  const wrapperMat = new THREE.MeshStandardMaterial({ color: wrapperHex, flatShading: true, roughness: 0.8 });
  const wrapper = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.4, 10), wrapperMat);
  wrapper.position.y = 0.2;
  wrapper.castShadow = true;
  g.add(wrapper);

  const frostingMat = new THREE.MeshStandardMaterial({ color: frostingHex, flatShading: true, roughness: 0.55 });
  let y = 0.42;
  [0.3, 0.22, 0.15].forEach(r => {
    const swirl = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), frostingMat);
    swirl.position.y = y + r * 0.6;
    swirl.castShadow = true;
    g.add(swirl);
    y += r * 0.85;
  });

  const cherryMat = new THREE.MeshStandardMaterial({ color: cherryHex, flatShading: true, roughness: 0.4 });
  const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), cherryMat);
  cherry.position.y = y + 0.02;
  cherry.castShadow = true;
  g.add(cherry);
  mergeStaticPropMeshes(g); // 2026/12/05: フロスティング3段は同一マテリアル・同一影設定なので1メッシュに結合(見た目不変)
  return g;
}

/**
 * トロフィー(木の台座+金のカップ+取っ手2つ+星)。2026/12/03 追加。
 * 宝箱から出る家具。金のカップは少し光沢のある金色で、
 * 島のデコレとして置いたときに目立つようにした。
 */
function buildTrophyProp() {
  const g = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf2c14e, flatShading: true, metalness: 0.6, roughness: 0.3 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, flatShading: true, roughness: 0.9 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.15, 0.5), woodMat);
  base.position.y = 0.075;
  base.castShadow = true;
  g.add(base);

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.12, 10), goldMat);
  pedestal.position.y = 0.21;
  pedestal.castShadow = true;
  g.add(pedestal);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.3, 8), goldMat);
  stem.position.y = 0.42;
  stem.castShadow = true;
  g.add(stem);

  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.12, 0.35, 12), goldMat);
  cup.position.y = 0.75;
  cup.castShadow = true;
  g.add(cup);

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.03, 8, 16), goldMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.92;
  rim.castShadow = true;
  g.add(rim);

  [-1, 1].forEach(side => {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 8, 12, Math.PI), goldMat);
    handle.position.set(side * 0.28, 0.72, 0);
    handle.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    handle.castShadow = true;
    g.add(handle);
  });

  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), goldMat);
  star.position.y = 1.08;
  star.castShadow = true;
  g.add(star);
  return g;
}

/**
 * 黄金の図鑑台 (2026/12/08 追加・全図鑑達成報酬)。
 * 金の台座の上に開いた図鑑(赤い表紙・白いページ)を載せ、星の飾りを添えた記念家具。
 * 島に飾って調べると、BGMジュークボックスと達成日の表示が開く(island-decoration.ts)。
 */
function buildDexStand() {
  const g = new THREE.Group();
  const goldMat  = new THREE.MeshStandardMaterial({ color: 0xf2c14e, flatShading: true, metalness: 0.6, roughness: 0.3 });
  const woodMat  = new THREE.MeshStandardMaterial({ color: 0x6b4226, flatShading: true, roughness: 0.9 });
  const coverMat = new THREE.MeshStandardMaterial({ color: 0xb03a48, flatShading: true, roughness: 0.6 });
  const pageMat  = new THREE.MeshStandardMaterial({ color: 0xfff6e0, flatShading: true, roughness: 0.8 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.72), woodMat);
  base.position.y = 0.07;
  base.castShadow = true;
  g.add(base);

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 0.62, 10), goldMat);
  pillar.position.y = 0.45;
  pillar.castShadow = true;
  g.add(pillar);

  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.07, 0.62), goldMat);
  tray.position.y = 0.79;
  tray.castShadow = true;
  g.add(tray);

  // 開いた本: 表紙を少し傾け、左右のページを山形に開く
  const book = new THREE.Group();
  book.position.y = 0.84;
  book.rotation.x = -0.18;
  const cover = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.045, 0.56), coverMat);
  cover.castShadow = true;
  book.add(cover);
  [-1, 1].forEach(side => {
    const page = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.5), pageMat);
    page.position.set(side * 0.185, 0.035, 0);
    page.rotation.z = side * -0.1;
    page.castShadow = true;
    book.add(page);
  });
  g.add(book);

  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), goldMat);
  star.position.y = 1.22;
  star.castShadow = true;
  g.add(star);
  return g;
}

/**
 * 竹の行灯 (2026/12/09 追加・迷宮再設計 Phase 2)。
 * ステージ2の深い隠しの報酬家具。竹の枠と温かい光の紙面。
 */
function buildBambooLanternProp() {
  const g = new THREE.Group();
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0x6a9a3a, flatShading: true, roughness: 0.7 });
  const paperMat = new THREE.MeshStandardMaterial({ color: 0xffe8b0, emissive: 0xffb84a, emissiveIntensity: 0.55, flatShading: true, roughness: 0.9 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.1, 8), bambooMat);
  base.position.y = 0.05;
  base.castShadow = true;
  g.add(base);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.55, 8), paperMat);
  shade.position.y = 0.42;
  shade.castShadow = true;
  g.add(shade);
  for (let i = 0; i < 4; i++) {
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.62, 5), bambooMat);
    rib.position.set(Math.cos(i * Math.PI / 2) * 0.27, 0.42, Math.sin(i * Math.PI / 2) * 0.27);
    g.add(rib);
  }
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.08, 8), bambooMat);
  top.position.y = 0.74;
  top.castShadow = true;
  g.add(top);
  const light = new THREE.PointLight(0xffc060, 0.7, 3.0, 2);
  light.position.y = 0.45;
  g.add(light);
  return g;
}

/**
 * フルーツの棚 (2026/12/09 追加・迷宮再設計 Phase 2)。
 * ステージ3の深い隠しの報酬家具。果物を並べた小さな棚。
 */
function buildFruitShelfProp() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, flatShading: true, roughness: 0.85 });
  for (const dx of [-0.55, 0.55]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.1, 0.4), woodMat);
    leg.position.set(dx, 0.55, 0);
    leg.castShadow = true;
    g.add(leg);
  }
  const fruitColors = [0xe84f5b, 0xf6bd3d, 0x62c76a, 0xffa83a, 0x9fd06a, 0xc76ad0];
  [0.35, 0.75, 1.12].forEach((y, row) => {
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.07, 0.45), woodMat);
    board.position.y = y;
    board.castShadow = true;
    g.add(board);
    for (let i = 0; i < 3; i++) {
      const fruit = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 8, 8),
        new THREE.MeshStandardMaterial({ color: fruitColors[(row * 3 + i) % fruitColors.length]!, flatShading: true, roughness: 0.55 })
      );
      fruit.position.set(-0.38 + i * 0.38, y + 0.16, 0);
      fruit.castShadow = true;
      g.add(fruit);
    }
  });
  return g;
}

/**
 * 精霊のランプ (2026/12/09 追加・迷宮再設計 Phase 3)。
 * ステージ5の深い隠しの報酬家具。石の台座と青く光る精霊の玉。
 */
function buildSpiritLampProp() {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8fb8c8, flatShading: true, roughness: 0.8 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.12, 8), stoneMat);
  base.position.y = 0.06;
  base.castShadow = true;
  g.add(base);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.5, 8), stoneMat);
  pillar.position.y = 0.35;
  pillar.castShadow = true;
  g.add(pillar);
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xd8f6ff, emissive: 0x7ad8f0, emissiveIntensity: 1.1, flatShading: true, roughness: 0.3 }),
  );
  orb.position.y = 0.82;
  orb.castShadow = true;
  g.add(orb);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 6, 14), stoneMat);
  ring.position.y = 0.82;
  ring.rotation.x = Math.PI / 2.6;
  g.add(ring);
  const light = new THREE.PointLight(0x8de8ff, 0.8, 3.5, 2);
  light.position.y = 0.85;
  g.add(light);
  return g;
}

/**
 * 窯の置物 (2026/12/09 追加・迷宮再設計 Phase 3)。
 * ステージ8の深い隠し(窯の裏の壁を食べる)の報酬家具。小さな窯と焼きたてパン。
 */
function buildKilnOrnamentProp() {
  const g = new THREE.Group();
  const brickMat = new THREE.MeshStandardMaterial({ color: 0x9a5a34, flatShading: true, roughness: 0.9 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x3a2412, flatShading: true, roughness: 0.95 });
  const breadMat = new THREE.MeshStandardMaterial({ color: 0xe8b96a, flatShading: true, roughness: 0.6 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.7), brickMat);
  base.position.y = 0.07;
  base.castShadow = true;
  g.add(base);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), brickMat);
  dome.position.y = 0.14;
  dome.scale.set(1, 0.85, 0.85);
  dome.castShadow = true;
  g.add(dome);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.06), darkMat);
  mouth.position.set(0, 0.26, 0.34);
  g.add(mouth);
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.3, 6), brickMat);
  chimney.position.set(0.2, 0.55, -0.1);
  chimney.castShadow = true;
  g.add(chimney);
  const bread = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), breadMat);
  bread.position.set(-0.22, 0.2, 0.38);
  bread.scale.set(1.2, 0.75, 0.9);
  bread.castShadow = true;
  g.add(bread);
  const light = new THREE.PointLight(0xffa040, 0.6, 2.6, 2);
  light.position.set(0, 0.3, 0.3);
  g.add(light);
  return g;
}

/**
 * 船の舵輪 (2026/12/09 追加・迷宮再設計 Phase 3)。
 * ステージ6の深い隠し(滝の裏)の報酬家具。木の輪とスポーク、台座つき。
 */
function buildShipWheelProp() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, flatShading: true, roughness: 0.8 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x5a4028, flatShading: true, roughness: 0.85 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.4), darkMat);
  base.position.y = 0.06;
  base.castShadow = true;
  g.add(base);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 0.14), darkMat);
  post.position.y = 0.35;
  post.castShadow = true;
  g.add(post);
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.055, 7, 18), woodMat);
  rim.castShadow = true;
  wheel.add(rim);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.98, 5), woodMat);
    spoke.position.set(Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0);
    spoke.rotation.z = a + Math.PI / 2;
    wheel.add(spoke);
    const grip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), darkMat);
    grip.position.set(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0);
    wheel.add(grip);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 8), darkMat);
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  wheel.position.y = 0.85;
  g.add(wheel);
  return g;
}

/**
 * 深海の記念碑 (2026/12/10 追加・無限の島)。
 * 30階層制覇の記念家具。深海の石でできた石碑と、青く光る結晶。
 */
function buildAbyssMonumentProp() {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x2e4a66, flatShading: true, roughness: 0.9 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c2f42, flatShading: true, roughness: 0.95 });
  const crystalMat = new THREE.MeshStandardMaterial({ color: 0x59c8e8, emissive: 0x2a7fa8, emissiveIntensity: 0.9, flatShading: true, roughness: 0.3 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 0.7), darkMat);
  base.position.y = 0.08;
  base.castShadow = true;
  g.add(base);
  const slab = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.95, 0.22), stoneMat);
  slab.position.y = 0.63;
  slab.castShadow = true;
  g.add(slab);
  const slabTop = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.22, 10, 1, false, 0, Math.PI), stoneMat);
  slabTop.rotation.x = Math.PI / 2;
  slabTop.rotation.z = Math.PI / 2;
  slabTop.position.y = 1.1;
  g.add(slabTop);
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.17), crystalMat);
  crystal.position.set(0, 0.78, 0.17);
  crystal.scale.set(0.75, 1.5, 0.5);
  g.add(crystal);
  const crystalSmall = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), crystalMat);
  crystalSmall.position.set(0.28, 0.3, 0.2);
  crystalSmall.scale.set(0.7, 1.4, 0.6);
  g.add(crystalSmall);
  const light = new THREE.PointLight(0x59c8e8, 0.7, 2.8, 2);
  light.position.set(0, 0.8, 0.3);
  g.add(light);
  return g;
}

/**
 * 焼きいも屋台 (2026/12/14 追加・隠し家具)。
 * ステージ13「焼きいもの香りの回廊」の記憶の扉の金箱の報酬家具。
 * 小さな屋台と石焼きの釜、焼きいも3本。点光源は付けず自己発光で温かく見せる。
 */
function buildYakiimoStallProp() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, flatShading: true, roughness: 0.85 });
  const clothMat = new THREE.MeshStandardMaterial({ color: 0xb84a3a, flatShading: true, roughness: 0.9 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6a6a66, flatShading: true, roughness: 0.95 });
  const imoMat = new THREE.MeshStandardMaterial({ color: 0x9a4a6a, flatShading: true, roughness: 0.6 });
  const imoInsideMat = new THREE.MeshStandardMaterial({ color: 0xf6c94a, emissive: 0xcc8a2a, emissiveIntensity: 0.35, flatShading: true, roughness: 0.6 });
  const counter = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.5, 0.6), woodMat);
  counter.position.y = 0.25;
  counter.castShadow = true;
  g.add(counter);
  for (const dx of [-0.58, 0.58]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.85, 0.08), woodMat);
    post.position.set(dx, 0.9, -0.22);
    post.castShadow = true;
    g.add(post);
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.08, 0.85), clothMat);
  roof.position.set(0, 1.36, 0);
  roof.rotation.x = -0.18;
  roof.castShadow = true;
  g.add(roof);
  const curtain = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.28, 0.04), clothMat);
  curtain.position.set(0, 1.14, 0.36);
  g.add(curtain);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.3, 10), stoneMat);
  pot.position.set(-0.32, 0.65, 0.05);
  pot.castShadow = true;
  g.add(pot);
  for (let i = 0; i < 3; i++) {
    const imo = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), i === 1 ? imoInsideMat : imoMat);
    imo.position.set(0.18 + i * 0.2, 0.58, 0.12 - (i % 2) * 0.18);
    imo.scale.set(1.5, 0.8, 0.8);
    imo.rotation.y = i * 0.5;
    imo.castShadow = true;
    g.add(imo);
  }
  return g;
}

/**
 * かき氷機 (2026/12/14 追加・隠し家具)。
 * ステージ14「迷宮全体が冷蔵庫」の隠し部屋(クイズ)の報酬家具。
 * 青い機械と氷の山、シロップのかかったかき氷。
 */
function buildKakigoriMachineProp() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3a7ac8, flatShading: true, roughness: 0.5 });
  const iceMat = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, emissive: 0x9fd4f0, emissiveIntensity: 0.35, flatShading: true, roughness: 0.3 });
  const syrupMat = new THREE.MeshStandardMaterial({ color: 0xf26a9a, flatShading: true, roughness: 0.45 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xb8c4cc, flatShading: true, roughness: 0.4 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.12, 0.6), bodyMat);
  base.position.y = 0.06;
  base.castShadow = true;
  g.add(base);
  const column = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.75, 0.4), bodyMat);
  column.position.set(-0.26, 0.5, 0);
  column.castShadow = true;
  g.add(column);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.28, 0.5), bodyMat);
  head.position.set(0.05, 0.98, 0);
  head.castShadow = true;
  g.add(head);
  const iceBlock = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.34), iceMat);
  iceBlock.position.set(0.18, 0.72, 0);
  iceBlock.castShadow = true;
  g.add(iceBlock);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 14), metalMat);
  wheel.position.set(-0.26, 1.28, 0);
  wheel.castShadow = true;
  g.add(wheel);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.13, 0.12, 10), metalMat);
  bowl.position.set(0.2, 0.18, 0.05);
  bowl.castShadow = true;
  g.add(bowl);
  const shaved = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.3, 10), iceMat);
  shaved.position.set(0.2, 0.38, 0.05);
  shaved.castShadow = true;
  g.add(shaved);
  const syrup = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.2, 10), syrupMat);
  syrup.position.set(0.2, 0.46, 0.05);
  g.add(syrup);
  return g;
}

/**
 * 干し柿のれん (2026/12/14 追加・隠し家具)。
 * ステージ15「干し場の迷宮」の隠し部屋の金箱の報酬家具。
 * 竹の物干し竿に干し柿が3連で下がる。
 */
function buildHoshigakiNorenProp() {
  const g = new THREE.Group();
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0xc8a86a, flatShading: true, roughness: 0.8 });
  const kakiMat = new THREE.MeshStandardMaterial({ color: 0xe07a2a, flatShading: true, roughness: 0.55 });
  const kakiDarkMat = new THREE.MeshStandardMaterial({ color: 0xb85a1e, flatShading: true, roughness: 0.6 });
  const stringMat = new THREE.MeshStandardMaterial({ color: 0x8a7a5a, flatShading: true, roughness: 0.9 });
  for (const dx of [-0.62, 0.62]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.35, 6), bambooMat);
    post.position.set(dx, 0.675, 0);
    post.castShadow = true;
    g.add(post);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.3), bambooMat);
    foot.position.set(dx, 0.035, 0);
    foot.castShadow = true;
    g.add(foot);
  }
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.45, 6), bambooMat);
  rod.position.y = 1.32;
  rod.rotation.z = Math.PI / 2;
  rod.castShadow = true;
  g.add(rod);
  for (let col = 0; col < 4; col++) {
    const x = -0.45 + col * 0.3;
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.85, 4), stringMat);
    str.position.set(x, 0.9, 0);
    g.add(str);
    for (let row = 0; row < 3; row++) {
      const kaki = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), (col + row) % 2 ? kakiDarkMat : kakiMat);
      kaki.position.set(x, 1.18 - row * 0.27, 0);
      kaki.scale.set(0.9, 1.1, 0.9);
      kaki.castShadow = true;
      g.add(kaki);
    }
  }
  return g;
}

/**
 * 飴の糸のトロッコ (2026/12/14 追加・隠し家具)。
 * ステージ16「龍のひげ飴の糸の谷」の隠し部屋(レア敵)の報酬家具。
 * 飴細工の荷車に水飴ときな粉の山、短い飴の線路つき。
 */
function buildAmeitoTrolleyProp() {
  const g = new THREE.Group();
  const candyMat = new THREE.MeshStandardMaterial({ color: 0xd84a3a, flatShading: true, roughness: 0.4 });
  const threadMat = new THREE.MeshStandardMaterial({ color: 0xfff3e0, emissive: 0xf0d8a8, emissiveIntensity: 0.25, flatShading: true, roughness: 0.7 });
  const kinakoMat = new THREE.MeshStandardMaterial({ color: 0xe8c88a, flatShading: true, roughness: 0.9 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, flatShading: true, roughness: 0.85 });
  for (const dz of [-0.22, 0.22]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.07), candyMat);
    rail.position.set(0, 0.1, dz);
    rail.castShadow = true;
    g.add(rail);
  }
  for (let i = 0; i < 5; i++) {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.62), woodMat);
    tie.position.set(-0.6 + i * 0.3, 0.045, 0);
    g.add(tie);
  }
  const cart = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.42, 0.58), candyMat);
  cart.position.y = 0.48;
  cart.castShadow = true;
  g.add(cart);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.09, 0.68), threadMat);
  rim.position.y = 0.72;
  rim.castShadow = true;
  g.add(rim);
  const mound = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), kinakoMat);
  mound.position.y = 0.78;
  mound.scale.set(1.25, 0.55, 0.85);
  mound.castShadow = true;
  g.add(mound);
  for (const dx of [-0.3, 0.3]) {
    for (const dz of [-0.24, 0.24]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 10), woodMat);
      wheel.position.set(dx, 0.16, dz);
      wheel.rotation.x = Math.PI / 2;
      wheel.castShadow = true;
      g.add(wheel);
    }
  }
  return g;
}

/**
 * 発酵の甕 (2026/12/14 追加・隠し家具)。
 * ステージ17「発酵の参道」の隠し部屋の金箱の報酬家具。
 * 大きな甕と木の蓋、泡立つ発酵の表面。
 */
function buildHakkouKameProp() {
  const g = new THREE.Group();
  const clayMat = new THREE.MeshStandardMaterial({ color: 0x7a4a2e, flatShading: true, roughness: 0.75 });
  const clayDarkMat = new THREE.MeshStandardMaterial({ color: 0x5a3620, flatShading: true, roughness: 0.8 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc8a86a, flatShading: true, roughness: 0.85 });
  const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xf6e3b0, emissive: 0xd8a83a, emissiveIntensity: 0.4, flatShading: true, roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 10), clayMat);
  body.position.y = 0.45;
  body.scale.set(1, 0.92, 1);
  body.castShadow = true;
  g.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.22, 12), clayDarkMat);
  neck.position.y = 0.88;
  neck.castShadow = true;
  g.add(neck);
  const surface = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.05, 12), bubbleMat);
  surface.position.y = 0.97;
  g.add(surface);
  for (let i = 0; i < 5; i++) {
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.05 + (i % 3) * 0.02, 7, 7), bubbleMat);
    const a = i * 1.7;
    bubble.position.set(Math.cos(a) * 0.15, 1.02, Math.sin(a) * 0.15);
    g.add(bubble);
  }
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 12), woodMat);
  lid.position.set(0.42, 0.1, 0.3);
  lid.rotation.z = 0.5;
  lid.castShadow = true;
  g.add(lid);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.035, 6, 18), clayDarkMat);
  band.position.y = 0.5;
  band.rotation.x = Math.PI / 2;
  g.add(band);
  return g;
}

/**
 * キャンディケイン(縞模様の杖形あめ)。2026/08/31 追加。
 * ステージ1「ケーキのしま」向け。buildRockClusterPropの差し替え用プロップ。
 */
function buildCandyCaneProp(stripeHexA = 0xffffff, stripeHexB = 0xd6304a) {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: stripeHexA, flatShading: true, roughness: 0.35 });
  const redMat   = new THREE.MeshStandardMaterial({ color: stripeHexB, flatShading: true, roughness: 0.35 });
  const segCount  = 6;
  const segHeight = 0.16;
  for (let i = 0; i < segCount; i++) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, segHeight, 8),
      i % 2 === 0 ? whiteMat : redMat
    );
    seg.position.y = 0.08 + i * segHeight;
    seg.castShadow = true;
    g.add(seg);
  }
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.085, 8, 12, Math.PI), whiteMat);
  hook.rotation.z = Math.PI / 2;
  hook.position.y = 0.08 + segCount * segHeight;
  hook.castShadow = true;
  g.add(hook);
  mergeStaticPropMeshes(g); // 2026/12/05: 白セグメント+フックと赤セグメントを色ごとに1メッシュへ結合(見た目不変)
  return g;
}

/**
 * 倒木(横倒しの丸太+苔のパッチ)。2026/08/16 追加。
 * 「森に生きてきた時間の長さ」を感じさせる低い横方向のシルエットで、
 * 縦に伸びる木だけだと単調になりがちな地面付近を埋めるための小道具。
 * 当たり判定なし・低ポリで、不気味な森(ステージ12)向けに苔色を初期値にしている。
 */
function buildFallenLogProp(barkHex = 0x3a2c1e, mossHex = 0x3a5a34) {
  const g = new THREE.Group();
  const barkMat = new THREE.MeshStandardMaterial({ color: barkHex, flatShading: true, roughness: 1 });
  const log = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.8, 7), barkMat);
  log.rotation.z = Math.PI / 2;
  log.position.y = 0.22;
  log.castShadow = true;
  g.add(log);
  // 木口(切り株の断面のような年輪の色)
  const endMat = new THREE.MeshStandardMaterial({ color: 0x5a4530, flatShading: true, roughness: 0.9 });
  const end = new THREE.Mesh(new THREE.CircleGeometry(0.22, 7), endMat);
  end.rotation.y = Math.PI / 2;
  end.position.set(-0.9, 0.22, 0);
  g.add(end);
  // 苔のパッチ(上面にいくつか貼り付けて、朽ちた古さを出す)
  const mossMat = new THREE.MeshStandardMaterial({ color: mossHex, flatShading: true, roughness: 1 });
  for (let i = 0; i < 3; i++) {
    const moss = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14 + Math.random() * 0.06, 0), mossMat);
    moss.scale.y = 0.4;
    moss.position.set(-0.5 + i * 0.55, 0.34, (i % 2 === 0 ? 0.1 : -0.08));
    g.add(moss);
  }
  mergeStaticPropMeshes(g); // 2026/12/05: 苔パッチ3つは同一マテリアル・同一影設定なので1メッシュに結合(見た目不変)
  return g;
}

/**
 * 発光きのこの群生。2026/08/16 追加。
 * 「不気味だけど幻想的」な森の足元を演出する小道具。傘の裏に自己発光の
 * MeshStandardMaterial(emissive)を使い、暗い森でもぼんやり自ら光って見える。
 */
function buildGlowMushroomClusterProp(capHex = 0x6fe3a8, stemHex = 0xd8e8c8, opts?: { withLight?: boolean }) {
  const g = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: stemHex, flatShading: true, roughness: 0.8 });
  const capMat  = new THREE.MeshStandardMaterial({
    color: capHex, flatShading: true, roughness: 0.6,
    emissive: new THREE.Color(capHex), emissiveIntensity: 0.9,
  });
  const count = 3 + Math.floor(Math.random() * 3);
  for (let i = 0; i < count; i++) {
    const s = 0.5 + Math.random() * 0.6;
    // 2026/12/05 変更(描画削減): 以前はキノコごとに中間グループを作っていたが、
    // グループ側の変換は平行移動だけなので、茎と傘を直接 g の子として
    // 絶対位置で置く形に変えた(見た目は完全に同じ)。これにより下の
    // mergeStaticPropMeshes で茎同士・傘同士を各1メッシュに結合できる。
    const angle = Math.random() * Math.PI * 2, dist = Math.random() * 0.18;
    const mx = Math.cos(angle) * dist, mz = Math.sin(angle) * dist;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * s, 0.045 * s, 0.22 * s, 6), stemMat);
    stem.position.set(mx, 0.11 * s, mz);
    g.add(stem);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1 * s, 7, 5, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
    cap.position.set(mx, 0.22 * s, mz);
    g.add(cap);
  }
  mergeStaticPropMeshes(g); // 2026/12/05: 茎は茎同士・傘は傘同士で各1メッシュに結合(見た目不変・点光源は対象外)
  // ほんのり地面を照らす、控えめな点光源(密集させすぎるとFPS負荷になるため呼び出し側で間引くこと)
  // 2026/12/13 変更(ステージ13〜16の重さ対策): 点光源の数は前方描画では全ピクセルの
  // 計算量に直結する。散布飾りのように数が多い場所では opts.withLight=false で
  // 点光源を付けず、傘の自己発光(emissive)だけで光って見せる。
  if (!opts || opts.withLight !== false) {
    const glow = new THREE.PointLight(capHex, 0.5, 2.2);
    glow.position.y = 0.2;
    g.add(glow);
  }
  return g;
}

/**
 * 氷の結晶の群生。2026/12/13 追加(実機指摘: ステージ14「こおりの回廊」)。
 * 発光きのこの代わりに置く氷の飾り。点光源は持たせず、自己発光とつやだけで
 * 青白く見せる(きのこ1群生=点光源1つだった分、描画負荷も下がる)。
 */
function buildIceCrystalClusterProp(glowHex = 0x9fe3ff) {
  const g = new THREE.Group();
  const iceMat = new THREE.MeshStandardMaterial({
    color: 0xcfeaf8, flatShading: true, roughness: 0.25, metalness: 0.05,
    emissive: new THREE.Color(glowHex), emissiveIntensity: 0.35,
    transparent: true, opacity: 0.92,
  });
  const count = 3 + Math.floor(Math.random() * 3);
  for (let i = 0; i < count; i++) {
    const s = 0.5 + Math.random() * 0.7;
    const angle = Math.random() * Math.PI * 2, dist = Math.random() * 0.22;
    const crystal = new THREE.Mesh(new THREE.ConeGeometry(0.14 * s, 0.85 * s, 6), iceMat);
    crystal.position.set(Math.cos(angle) * dist, 0.4 * s, Math.sin(angle) * dist);
    crystal.rotation.set((Math.random() - 0.5) * 0.45, Math.random() * Math.PI, (Math.random() - 0.5) * 0.45);
    crystal.castShadow = true;
    g.add(crystal);
  }
  mergeStaticPropMeshes(g); // 同一マテリアルの結晶を1メッシュに結合(描画削減)
  return g;
}

/** 雪だまり。2026/12/13 追加(ステージ14)。平たい雪の山2〜3個。点光源なし。 */
function buildSnowMoundProp(snowHex = 0xeef6fc) {
  const g = new THREE.Group();
  const snowMat = new THREE.MeshStandardMaterial({ color: snowHex, flatShading: true, roughness: 0.65 });
  const count = 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < count; i++) {
    const r = 0.34 + Math.random() * 0.22;
    const mound = new THREE.Mesh(new THREE.SphereGeometry(r, 9, 6), snowMat);
    mound.scale.y = 0.42;
    mound.position.set((Math.random() - 0.5) * 0.55, r * 0.3, (Math.random() - 0.5) * 0.55);
    mound.castShadow = true;
    mound.receiveShadow = true;
    g.add(mound);
  }
  mergeStaticPropMeshes(g); // 同一マテリアルの雪山を1メッシュに結合(描画削減)
  return g;
}

/**
 * 人魂・鬼火(ふわふわ浮遊する小さな光の玉)。2026/08/16 追加。
 * updateWillOWisps()で毎フレーム呼び出すことで、上下にゆっくり漂う+明滅させる。
 * 「木々のすきまから、なにかの視線を感じる」という導入セリフの視覚的な裏付けとして使う。
 */
function buildWillOWispProp(colorHex = 0x9fe8c8) {
  const g = new THREE.Group();
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return g;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  const c = new THREE.Color(colorHex);
  const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`;
  grad.addColorStop(0, `rgba(${rgb},0.95)`);
  grad.addColorStop(0.4, `rgba(${rgb},0.5)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(0.55, 0.55, 1);
  g.add(sprite);
  const light = new THREE.PointLight(colorHex, 0.7, 3.2);
  g.add(light);
  g.userData.wispBaseY = 0;
  // 基準位置は初回更新時に捕捉する(配置側が position を決めてから)。
  // undefined の間は未捕捉。島家具の内側モデルは基準(0,0,0)で捕捉される。
  g.userData.wispBaseX = undefined;
  g.userData.wispBaseZ = undefined;
  g.userData.wispPhase = Math.random() * Math.PI * 2;
  g.userData.wispSpeed = 0.6 + Math.random() * 0.4;
  return g;
}

/** 毎フレーム呼び出し、buildWillOWispProp()で作った人魂を上下にふわふわ漂わせる。
 * 2026/12/16 修正(モーション点検ループ13): 位相は実時間ではなく環境時計
 * (fieldEnvTimeSec)で見る。会話・メニュー・戦闘・縦持ちで止まっている間に
 * 位相だけ進んで復帰時に跳ぶのを防ぐ。横移動も「毎フレーム加算」(FPSで
 * 振幅が変わる)から基準位置からの絶対配置へ変えた。振幅は旧実装の
 * 60fps換算(0.002/frame = 0.12/秒、角速度 sp*0.5 の積分振幅 0.24/sp)。
 * timeSec を渡すとその時計で進める(島家具は島側の dt 積算時計を渡す。
 * 環境時計はフィールド探索中しか進まないため)。周期・振幅は従来どおり。 */
function updateWillOWisps(wisps: any[], dt: number, timeSec?: number) {
  const t = (typeof timeSec === 'number') ? timeSec
    : (typeof (window as any).fieldEnvTimeSec === 'function')
      ? (window as any).fieldEnvTimeSec() : performance.now() * 0.001;
  void dt;
  wisps.forEach((w: any) => {
    const ph = w.userData.wispPhase, sp = w.userData.wispSpeed;
    if (typeof w.userData.wispBaseX !== 'number') {
      w.userData.wispBaseX = w.position.x;
      w.userData.wispBaseZ = w.position.z;
    }
    w.position.y = w.userData.wispBaseY + 0.9 + Math.sin(t * sp + ph) * 0.25;
    w.position.x = w.userData.wispBaseX + Math.sin(t * sp * 0.5 + ph) * (0.24 / sp);
    w.position.z = w.userData.wispBaseZ;
    if (w.children[1]) w.children[1].intensity = 0.5 + Math.sin(t * sp * 2 + ph) * 0.25;
  });
}

/* =========================================================
   しま広場 用シーナリー (2026/07/25 追加)
   ガチャ/パーティ機能の建物・噴水・街灯・ベンチなど、
   参考画像のような「広場に建物が並ぶ」構図を再現するためのモデル群
========================================================= */

/** 看板 (canvasテクスチャで文字を描画したプレート) */
function buildSignboard(text: string, plateColor = '#fff8ec') {
  const canvas = document.createElement('canvas');
  // 2026/12/10 修正(実機指摘): 航行中の距離から島名の看板が読めなかった。
  // テクスチャを 256x96 → 512x192 に高解像度化し、文字に縁取りを足して
  // 遠くでも潰れにくくした (板の大きさと配置は呼び出し側のまま)
  canvas.width = 512; canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = plateColor;
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#2b1810';
  ctx.lineWidth = 16;
  ctx.strokeRect(8, 8, 496, 176);
  ctx.fillStyle = '#3a2a1a';
  // 2026/08/05 修正: 文字数が多い看板(例:「ダイヤショップ」)がはみ出していたため、
  // 横幅に収まるようフォントサイズを自動的に縮小する
  let fontSize = 88;
  ctx.font = `bold ${fontSize}px "M PLUS Rounded 1c", sans-serif`;
  while (ctx.measureText(text).width > 472 && fontSize > 40) {
    fontSize -= 4;
    ctx.font = `bold ${fontSize}px "M PLUS Rounded 1c", sans-serif`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 縁取りで字画を太らせ、遠距離でも読めるようにする
  if (typeof ctx.strokeText === 'function') {
    ctx.strokeStyle = '#3a2a1a';
    ctx.lineWidth = Math.max(4, fontSize * 0.12);
    ctx.lineJoin = 'round';
    ctx.strokeText(text, 256, 100);
  }
  ctx.fillText(text, 256, 100);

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

  mergeStaticPropMeshes(g); // 2026/12/05: 水盤・柱・水しぶきなど同マテリアル同士を結合(見た目不変)
  return g;
}

/** 食材合成屋の建物 (青い屋根。旧ガチャの建物を転用) */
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

  const sign = buildSignboard('合成', '#eaf3ff');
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
 * 船体の形 (2026/12/08 作り直し)。
 * 旧: 六角柱(CylinderGeometry)を横倒しにしたもので、甲板より上に船体の頂点が
 * 突き出て「船体が2つ重なって見える」と実機で指摘された。
 * 新: 横から見た船体の輪郭を押し出して、両端を細く絞った形にする。
 * 船首は -z、船尾は +z。甲板(y=0.34)より上には出ない(上縁 y=0.40 は甲板の縁)。
 * 戻り値の hull は船パーツの色替え対象、keel は喫水線下の濃い帯。
 */
function buildBoatHullMeshes(hullMat: any, keelMat: any): { hull: any; keel: any } {
  const taperHull = (geo: any, halfWidth: number): void => {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lon = pos.getX(i); // 押し出し前の x = 船の前後(-1.06〜1.0)。船首は -x 側
      const t = Math.min(1, Math.abs(lon) / 1.05);
      // 船首は細く尖らせ、船尾は少し残して平らな後ろ姿にする
      const factor = 1 - (lon < 0 ? 0.82 : 0.36) * Math.pow(t, 2.2);
      pos.setZ(i, (pos.getZ(i) - halfWidth) * factor + halfWidth);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  };
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-1.02, 0.46);
  hullShape.lineTo(-1.07, 0.16);
  hullShape.lineTo(-0.80, -0.20);
  hullShape.lineTo(0.55, -0.28);
  hullShape.lineTo(0.78, -0.20);
  hullShape.lineTo(0.97, 0.08);
  hullShape.lineTo(0.92, 0.46);
  hullShape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.88, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
  taperHull(hullGeo, 0.46);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.rotation.y = -Math.PI / 2;
  hull.position.x = 0.46;
  hull.castShadow = true;

  const keelShape = new THREE.Shape();
  keelShape.moveTo(-0.96, 0.04);
  keelShape.lineTo(-0.74, -0.28);
  keelShape.lineTo(0.58, -0.35);
  keelShape.lineTo(0.86, -0.24);
  keelShape.lineTo(0.93, 0.04);
  keelShape.closePath();
  const keelGeo = new THREE.ExtrudeGeometry(keelShape, { depth: 0.86, bevelEnabled: false });
  taperHull(keelGeo, 0.43);
  const keel = new THREE.Mesh(keelGeo, keelMat);
  keel.rotation.y = -Math.PI / 2;
  keel.position.x = 0.43;
  return { hull, keel };
}

/**
 * 甲板 (2026/12/08 作り直し)。船体の絞りに合わせた上から見た輪郭で作る。
 * 旧: 長方形の板で、船首・船尾で船体からはみ出して見えた。
 * 船首は -z。上面 y=0.39。
 */
function buildBoatDeckMesh(deckMat: any): any {
  // 2026/12/08 修正: 船体(半幅0.44)より甲板が広く、横からはみ出して重なって見えたため少し狭めた
  const s = new THREE.Shape();
  s.moveTo(0, -0.98);
  s.quadraticCurveTo(0.31, -0.85, 0.40, -0.35);
  s.lineTo(0.415, 0.35);
  s.quadraticCurveTo(0.38, 0.85, 0.22, 0.95);
  s.lineTo(-0.22, 0.95);
  s.quadraticCurveTo(-0.38, 0.85, -0.415, 0.35);
  s.lineTo(-0.40, -0.35);
  s.quadraticCurveTo(-0.31, -0.85, 0, -0.98);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false });
  const deck = new THREE.Mesh(geo, deckMat);
  deck.rotation.x = Math.PI / 2;
  deck.position.y = 0.39;
  return deck;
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
  mergeStaticPropMeshes(pier); // 2026/12/05: 桟橋の板と支柱を結合(船と看板は対象外=船は揺れ・成長で個別に動く)
  g.add(pier);

  // 船本体 (桟橋の先に浮かぶ)
  // 2026/08/11 修正: 桟橋の中央に船が置かれていて出港サインと重なって見えていたため、
  // 桟橋の左側(-x方向)へ寄せて設置した。
  const boat = new THREE.Group();
  boat.position.set(-0.45, 0, -3.7);
  const keelMat = new THREE.MeshStandardMaterial({ color: 0x6a4a28, flatShading: true, roughness: 0.9 });
  const { hull, keel } = buildBoatHullMeshes(hullMat, keelMat);
  boat.add(hull);

  const deck = buildBoatDeckMesh(deckMat);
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

  // 2026/12/06 追加(船移動 Phase 4): 土台の船そのものの見栄え引き上げ。
  // 成長部品 (growthGroup) とも船パーツ (partsGroup) とも別レイヤーの常時装備で、
  // 「低ポリでかわいい」流儀のまま、船らしい重みと豪華さを足す。
  // 船首は -z、船尾は +z。主人公の立ち位置 (甲板中央) の頭上は空ける。
  // 船底の濃い帯 (喫水線の下に重みを出す)。形は buildBoatHullMeshes で船体と一緒に作る
  boat.add(keel);
  // 甲板の縁取り (両舷の細いレール)
  [-0.46, 0.46].forEach((rx) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.3), keelMat);
    rail.position.set(rx, 0.47, 0.05);
    boat.add(rail);
  });
  // 船尾楼 (小さな一段高い甲板) と屋根
  const sternDeck = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.32), deckMat);
  sternDeck.position.set(0, 0.48, 0.72);
  sternDeck.castShadow = true;
  boat.add(sternDeck);
  const sternRoof = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.38), hullMat);
  sternRoof.position.set(0, 0.60, 0.72);
  boat.add(sternRoof);
  // 舵輪 (船尾楼の手前)
  const wheelPost = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.3, 6), mastMat);
  wheelPost.position.set(0, 0.54, 0.5);
  boat.add(wheelPost);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 6, 12), mastMat);
  wheel.position.set(0, 0.72, 0.5);
  boat.add(wheel);
  [Math.PI / 4, -Math.PI / 4].forEach((rz) => {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.27, 0.02), mastMat);
    spoke.position.set(0, 0.72, 0.5);
    spoke.rotation.z = rz;
    boat.add(spoke);
  });
  // バウスプリット (船首から斜め前に伸びる棒。船首像の土台にもなる)
  const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.85, 6), mastMat);
  bowsprit.position.set(0, 0.52, -1.12);
  bowsprit.rotation.x = -0.62;
  boat.add(bowsprit);
  // 帆の下端のブーム (帆の裾の横棒)
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.68, 6), mastMat);
  boom.position.set(0.03, 0.95, -0.21);
  boom.rotation.x = -1.25;
  boat.add(boom);

  // 2026/12/06 追加: 両舷のオール (3本ずつ)。大砲パーツ (z=-0.38/0.34) と
  // 重ならない位置に置く。漕ぐ動きは sailing.ts が速度に連動して付ける。
  // 停泊中は刃が水面すれすれの休止姿勢 (dip 0.30) で止まる。
  const oars: Array<{ pivot: any; side: number }> = [];
  [-1, 1].forEach((side) => {
    [-0.72, -0.02, 0.68].forEach((oz) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.48, 0.40, oz);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.030, 1.15, 6), keelMat);
      shaft.rotation.z = Math.PI / 2;
      shaft.position.x = side * 0.50;
      shaft.castShadow = true;
      pivot.add(shaft);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.12), deckMat);
      blade.position.x = side * 1.02;
      blade.castShadow = true;
      pivot.add(blade);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 6), mastMat);
      collar.rotation.z = Math.PI / 2;
      collar.position.x = side * 0.05;
      pivot.add(collar);
      pivot.rotation.z = -side * 0.30;
      boat.add(pivot);
      oars.push({ pivot, side });
    });
  });
  boat.userData.oars = oars;

  // 2026/12/04 追加(段階5): 船の成長(applyBoatGrowthTier)で調整する部品への参照を控える。
  // 成長部品のグループと現在の段階もここに持つ(セーブには保存しない。拡張レベルから導く)。
  // 2026/12/06 変更(Phase 4): 船パーツ (ship-parts.ts) が色を付け替える船体と甲板も参照に加え、
  // 素の色と帆の素のマテリアルを控える (パーツを外したときに正確に戻すため)。
  boat.userData.boatParts = { mast, sail, flag, hull, deck };
  boat.userData.boatBaseColors = { hull: 0xc85a3a };
  sail.userData.baseMaterial = sailMat;
  boat.userData.growthGroup = null;
  boat.userData.growthLevel = 0;
  boat.userData.partsGroup = null;

  boat.userData.bobPhase = Math.random() * Math.PI * 2;
  g.userData.boat = boat;
  g.add(boat);

  const sign = buildSignboard('しゅっぱつ', '#eaf6ff');
  sign.position.set(0, 1.05, -0.6);
  sign.rotation.x = -0.25;
  g.add(sign);

  return g;
}

/**
 * 2026/12/04 追加(段階5): 島の拡張レベルに合わせて船を育てる(案A)。
 * 船体と甲板は変えず、マスト・帆・旗の調整と追加部品で成長を表現する。
 * レベル0は購入前の姿そのまま(最初の出発は今の船)。
 * 追加部品は船首側(-z)と両舷に寄せ、主人公の立ち位置(マストの手前=桟橋寄り、
 * ローカル+z側の甲板中央付近)とその頭上は空ける。
 * 追加部品は boat.userData.growthGroup にまとめ、各部品グループには
 * userData.growthPart の目印を付ける(段階の付け直しで残らないようにするためと、テスト用)。
 * @param boat buildPortDock が作った船のグループ
 * @param level 拡張レベル 0〜3(getIslandExpansionLevel の値)
 */
function applyBoatGrowthTier(boat: any, level: number): void {
  if (!boat || !boat.userData || !boat.userData.boatParts) return;
  const lv = Math.max(0, Math.min(3, Math.floor(level) || 0));
  const parts = boat.userData.boatParts;
  const mast = parts.mast;
  const sail = parts.sail;
  const flag = parts.flag;
  if (!mast || !sail || !flag) return;

  // 前回の成長部品を外す(段階を付け直したときに二重に付かないように)
  if (boat.userData.growthGroup) {
    boat.remove(boat.userData.growthGroup);
    // 2026/12/16 修正(モーション点検ループ13・横展開): 外した成長部品の
    // 形状・素材を破棄する(付け直しのたびに漏れていた)。部品専用の
    // 素材だけを持つグループなので、まとめて破棄してよい。
    boat.userData.growthGroup.traverse((o: any) => {
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
      mats.forEach((m: any) => { if (m && m.dispose) m.dispose(); });
    });
    boat.userData.growthGroup = null;
  }

  // マスト: 付け根(甲板の上 y=0.35)は変えず、レベル1で少し・レベル3でさらに伸ばす
  const mastScaleY = lv >= 3 ? 1.35 : (lv >= 1 ? 1.18 : 1);
  const mastHeight = 1.7 * mastScaleY;
  mast.scale.y = mastScaleY;
  mast.position.y = 0.35 + mastHeight / 2;
  const mastTop = 0.35 + mastHeight;

  // 帆: レベル1から大きくする
  if (lv >= 1) { sail.scale.set(1.2, 1.2, 1); sail.position.y = 1.6; }
  else { sail.scale.set(1, 1, 1); sail.position.y = 1.55; }

  // 旗: レベル1から大きくし、マストのてっぺんに追従させる
  const flagScale = lv >= 1 ? 1.5 : 1;
  flag.scale.set(flagScale, flagScale, 1);
  flag.position.y = lv >= 1 ? mastTop + 0.14 : 2.15;

  boat.userData.growthLevel = lv;
  if (lv === 0) return;

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9a6a3a, flatShading: true, roughness: 0.85 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x6a4a28, flatShading: true, roughness: 0.9 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, flatShading: true, roughness: 0.6 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffc46b, emissive: 0xff9a2a, emissiveIntensity: 0.9, flatShading: true });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0xf3e2c7, flatShading: true, roughness: 0.85 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xc85a3a, flatShading: true, roughness: 0.8 });
  const topsailMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.95, side: THREE.DoubleSide });

  const g = new THREE.Group();
  g.name = 'boatGrowth';

  // レベル1: 旗の金色の縁取りと紋章(旗のすぐ後ろ・前に重ねる)
  if (lv >= 1) {
    const trimGroup = new THREE.Group();
    trimGroup.userData.growthPart = 'flagTrim';
    const trim = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.35), goldMat);
    trim.position.set(0, flag.position.y, 0.094);
    const emblem = new THREE.Mesh(new THREE.CircleGeometry(0.055, 12), goldMat);
    emblem.position.set(0, flag.position.y, 0.107);
    trimGroup.add(trim);
    trimGroup.add(emblem);
    g.add(trimGroup);
  }

  // レベル2: 船首のランタン、両舷の樽、船首寄りの木箱
  if (lv >= 2) {
    const lanternGroup = new THREE.Group();
    lanternGroup.userData.growthPart = 'lantern';
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.8, 6), darkWoodMat);
    pole.position.set(0.3, 0.79, -0.88);
    pole.castShadow = true;
    const lampBody = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.2, 0.15), glowMat);
    lampBody.position.set(0.3, 1.27, -0.88);
    const lampCap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.1, 4), darkWoodMat);
    lampCap.position.set(0.3, 1.42, -0.88);
    lanternGroup.add(pole);
    lanternGroup.add(lampBody);
    lanternGroup.add(lampCap);
    g.add(lanternGroup);

    [-0.36, 0.36].forEach((bx) => {
      const barrelGroup = new THREE.Group();
      barrelGroup.userData.growthPart = 'barrel';
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 8), woodMat);
      body.position.set(bx, 0.54, -0.05);
      body.castShadow = true;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.05, 8), darkWoodMat);
      band.position.set(bx, 0.54, -0.05);
      barrelGroup.add(body);
      barrelGroup.add(band);
      g.add(barrelGroup);
    });

    const crateGroup = new THREE.Group();
    crateGroup.userData.growthPart = 'crate';
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.26), woodMat);
    crate.position.set(-0.38, 0.52, -0.55);
    crate.castShadow = true;
    const crateLid = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.05, 0.29), darkWoodMat);
    crateLid.position.set(-0.38, 0.67, -0.55);
    crateGroup.add(crate);
    crateGroup.add(crateLid);
    g.add(crateGroup);
  }

  // レベル3: 船首の小さな船室と、マスト上部の小さい第2の帆
  if (lv >= 3) {
    const cabinGroup = new THREE.Group();
    cabinGroup.userData.growthPart = 'cabin';
    const cabinBody = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), cabinMat);
    cabinBody.position.set(0, 0.64, -0.58);
    cabinBody.castShadow = true;
    const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.09, 0.62), roofMat);
    cabinRoof.position.set(0, 0.94, -0.58);
    const cabinWindow = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), glowMat);
    cabinWindow.position.set(0, 0.68, -0.84);
    cabinWindow.rotation.y = Math.PI;
    const cabinDoor = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.34), darkWoodMat);
    cabinDoor.position.set(0, 0.56, -0.32);
    cabinGroup.add(cabinBody);
    cabinGroup.add(cabinRoof);
    cabinGroup.add(cabinWindow);
    cabinGroup.add(cabinDoor);
    g.add(cabinGroup);

    const topsailGroup = new THREE.Group();
    topsailGroup.userData.growthPart = 'topsail';
    const topShape = new THREE.Shape();
    topShape.moveTo(0, 0.3);
    topShape.lineTo(0, -0.3);
    topShape.lineTo(0.38, -0.22);
    topShape.closePath();
    const topsail = new THREE.Mesh(new THREE.ShapeGeometry(topShape), topsailMat);
    topsail.position.set(-0.03, 2.42, 0.1);
    topsail.rotation.y = Math.PI / 2;
    topsailGroup.add(topsail);
    g.add(topsailGroup);
  }

  boat.add(g);
  boat.userData.growthGroup = g;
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

  mergeStaticPropMeshes(g); // 2026/12/05: 板・支柱・手すりなど同マテリアル同士を結合(見た目不変)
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
  mergeStaticPropMeshes(g); // 2026/12/05: 座面・背もたれ・脚は同一マテリアルなので1メッシュに結合(見た目不変)
  return g;
}

/**
 * クリームのソファ (2026/12/09 追加: 迷宮再設計 Phase 1)
 * ステージ1の深い隠しで手に入る家具。スポンジ色の座面にクリームの背もたれと
 * いちごのクッションを載せた、ケーキみたいなソファ。
 */
function buildCreamSofa() {
  const g = new THREE.Group();
  const spongeMat = new THREE.MeshStandardMaterial({ color: 0xf2c078, flatShading: true });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff6e8, flatShading: true });
  const berryMat = new THREE.MeshStandardMaterial({ color: 0xe8455a, flatShading: true });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x5aa860, flatShading: true });
  // 座面(スポンジ)
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.32, 0.7), spongeMat);
  seat.position.y = 0.28;
  seat.castShadow = true;
  g.add(seat);
  // 座面のクリーム(少しはみ出す)
  const seatCream = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.1, 0.76), creamMat);
  seatCream.position.y = 0.47;
  seatCream.castShadow = true;
  g.add(seatCream);
  // 背もたれ(クリーム)
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 0.18), creamMat);
  back.position.set(0, 0.72, -0.28);
  back.castShadow = true;
  g.add(back);
  // 肘掛け(クリームの渦のイメージで丸みのある箱)
  [-0.72, 0.72].forEach(x => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.42, 0.7), creamMat);
    arm.position.set(x, 0.55, 0);
    arm.castShadow = true;
    g.add(arm);
    const swirl = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.16, 8), creamMat);
    swirl.position.set(x, 0.84, 0.18);
    g.add(swirl);
  });
  // 脚(スポンジ)
  [-0.62, 0.62].forEach(x => {
    [-0.24, 0.24].forEach(z => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.12), spongeMat);
      leg.position.set(x, 0.07, z);
      g.add(leg);
    });
  });
  // いちごのクッション
  const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), berryMat);
  cushion.scale.set(1, 0.85, 0.7);
  cushion.position.set(-0.32, 0.62, -0.12);
  cushion.castShadow = true;
  g.add(cushion);
  const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.09, 6), leafMat);
  leaf.position.set(-0.32, 0.78, -0.12);
  g.add(leaf);
  mergeStaticPropMeshes(g);
  return g;
}

/**
 * プリンの床 (2026/12/09 追加・迷宮再設計 Phase 1)
 * 乗ると跳ねる床。プルプルの揺れは updatePuddingFloors 側で group の
 * scale を揺らすため、ここでは静的マージしない。
 */
function buildPuddingFloor() {
  const g = new THREE.Group();
  const custardMat = new THREE.MeshStandardMaterial({ color: 0xf6cf6b, flatShading: true });
  const caramelMat = new THREE.MeshStandardMaterial({ color: 0xc47b33, flatShading: true });
  const cherryMat = new THREE.MeshStandardMaterial({ color: 0xd92b3a, flatShading: true });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xfff6e8, flatShading: true });
  // お皿
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.2, 0.1, 18), plateMat);
  plate.position.y = 0.05;
  plate.receiveShadow = true;
  g.add(plate);
  // プリン本体(上が少し狭い台形)
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.24, 0.52, 18), custardMat);
  body.position.y = 0.36;
  body.castShadow = true;
  g.add(body);
  // カラメルの天面(少し垂れるイメージで薄い円盤+縁)
  const top = new THREE.Mesh(new THREE.CylinderGeometry(1.04, 1.0, 0.1, 18), caramelMat);
  top.position.y = 0.65;
  top.castShadow = true;
  g.add(top);
  // さくらんぼ
  const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), cherryMat);
  cherry.position.y = 0.84;
  cherry.castShadow = true;
  g.add(cherry);
  return g;
}

/**
 * 焼き網の床 (2026/12/09 追加・迷宮再設計 Phase 3 ステージ7)
 * 1セル分の焼き網。鉄の格子の下で炭が赤く光る。乗ってもダメージは無く、
 * 踏むとジューッと焼けて敵が寄ってくる「火加減」ギミックの床。炭の光は
 * userData.embers に入れ、呼び出し側が明滅させる。
 */
function buildGrillCellProp() {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2e2a28, flatShading: true, roughness: 0.7, metalness: 0.4 });
  const barMat = new THREE.MeshStandardMaterial({ color: 0x4a4440, flatShading: true, roughness: 0.5, metalness: 0.6 });
  // 2026/12/10 変更: 焚き火に見えないよう炭の光を強め、熱い鉄板だと分かる形にした
  const emberMat = new THREE.MeshStandardMaterial({ color: 0xff5a1e, emissive: 0xff3c00, emissiveIntensity: 1.25, flatShading: true });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xff7a1e, emissive: 0xff4d00, emissiveIntensity: 0.9, flatShading: true, roughness: 0.5 });
  // 炭火の面
  const embers = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 3.4), emberMat);
  embers.position.y = 0.06;
  embers.receiveShadow = true;
  g.add(embers);
  g.userData.embers = embers;
  // 枠
  const frame = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.16, 3.7), frameMat);
  frame.position.y = 0.02;
  g.add(frame);
  // 枠の縁のオレンジの縁取り (熱い鉄板の目印)
  for (const [rx, rz, rw, rd] of [[0, -1.8, 3.7, 0.12], [0, 1.8, 3.7, 0.12], [-1.8, 0, 0.12, 3.7], [1.8, 0, 0.12, 3.7]] as Array<[number, number, number, number]>) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.2, rd), rimMat);
    rim.position.set(rx, 0.12, rz);
    g.add(rim);
  }
  // 格子 (縦横の鉄棒)
  for (let i = -2; i <= 2; i++) {
    const barV = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 3.5), barMat);
    barV.position.set(i * 0.7, 0.16, 0);
    g.add(barV);
    const barH = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.07, 0.09), barMat);
    barH.position.set(0, 0.16, i * 0.7);
    g.add(barH);
  }
  // 湯気 (白い粒が上がる。呼び出し側が userData.steamPuffs を動かす)
  const steamPuffs: Array<{ mesh: any; phase: number; x: number; z: number }> = [];
  for (let i = 0; i < 6; i++) {
    const puff = new THREE.Mesh(
      new THREE.SphereGeometry(0.2 + (i % 3) * 0.06, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: 0.4, roughness: 1 })
    );
    const sx = Math.sin(i * 2.4) * 0.9;
    const sz = Math.cos(i * 1.9) * 0.9;
    puff.position.set(sx, 0.4, sz);
    g.add(puff);
    steamPuffs.push({ mesh: puff, phase: i / 6, x: sx, z: sz });
  }
  g.userData.steamPuffs = steamPuffs;
  return g;
}

/**
 * ポップコーンの鉄板 (2026/12/09 追加・迷宮再設計 Phase 3 ステージ7)
 * 鉄板の上でコーンが弾ける足場。userData.kernel (弾ける前の粒) と
 * userData.puff (弾けたあとの白いふくらみ) を呼び出し側が周期で切り替える。
 */
function buildPopcornLauncherProp() {
  const g = new THREE.Group();
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3e, flatShading: true, roughness: 0.45, metalness: 0.65 });
  const kernelMat = new THREE.MeshStandardMaterial({ color: 0xf6cf6b, flatShading: true, roughness: 0.6 });
  const puffMat = new THREE.MeshStandardMaterial({ color: 0xfff6e8, flatShading: true, roughness: 0.9 });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.6, 0.14, 18), plateMat);
  plate.position.y = 0.07;
  plate.receiveShadow = true;
  plate.castShadow = true;
  g.add(plate);
  // 2026/12/10 追加: 網と同じオレンジの縁取りと湯気で「熱い鉄板」の見た目をそろえる
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(1.52, 0.07, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0xff7a1e, emissive: 0xff4d00, emissiveIntensity: 0.9, flatShading: true, roughness: 0.5 })
  );
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.15;
  g.add(rim);
  const steamPuffs: Array<{ mesh: any; phase: number; x: number; z: number }> = [];
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(
      new THREE.SphereGeometry(0.15 + (i % 2) * 0.05, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: 0.35, roughness: 1 })
    );
    const sx = Math.sin(i * 2.1 + 0.7) * 0.7;
    const sz = Math.cos(i * 1.7 + 0.4) * 0.7;
    puff.position.set(sx, 0.35, sz);
    g.add(puff);
    steamPuffs.push({ mesh: puff, phase: i / 4, x: sx, z: sz });
  }
  g.userData.steamPuffs = steamPuffs;
  // 弾ける前のコーンの粒
  const kernel = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), kernelMat);
  kernel.position.y = 0.34;
  kernel.scale.set(1, 1.25, 1);
  kernel.castShadow = true;
  g.add(kernel);
  g.userData.kernel = kernel;
  // 弾けたあとの白いふくらみ (球の集まり)
  const puff = new THREE.Group();
  const puffSpots: Array<[number, number, number, number]> = [
    [0, 0.42, 0, 0.34], [0.3, 0.3, 0.12, 0.24], [-0.28, 0.3, -0.1, 0.22],
    [0.1, 0.3, -0.3, 0.2], [-0.12, 0.32, 0.28, 0.2],
  ];
  for (const [px, py, pz, pr] of puffSpots) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(pr, 8, 6), puffMat);
    s.position.set(px, py, pz);
    s.castShadow = true;
    puff.add(s);
  }
  puff.visible = false;
  g.add(puff);
  g.userData.puff = puff;
  return g;
}

/**
 * 火柱 (2026/12/09 追加・迷宮再設計 Phase 3 ステージ7)
 * 周期で噴き上がる炎の柱。userData.flame の scale.y を呼び出し側が
 * 周期に合わせて伸縮させる。ダメージは無く、噴いている間だけ通れない。
 */
function buildFlamePillarProp() {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x2a1410, flatShading: true, roughness: 0.9 });
  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xff7a1e, emissive: 0xff4d00, emissiveIntensity: 1.1,
    flatShading: true, transparent: true, opacity: 0.92,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xffd23e, emissive: 0xffb300, emissiveIntensity: 1.2,
    flatShading: true, transparent: true, opacity: 0.95,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.1, 0.22, 12), baseMat);
  base.position.y = 0.11;
  base.receiveShadow = true;
  g.add(base);
  const flame = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.2, 10), flameMat);
  outer.position.y = 1.7;
  flame.add(outer);
  const core = new THREE.Mesh(new THREE.ConeGeometry(0.48, 2.3, 8), coreMat);
  core.position.y = 1.25;
  flame.add(core);
  flame.scale.set(1, 0.04, 1);
  g.add(flame);
  g.userData.flame = flame;
  return g;
}

/**
 * 鉄板テーブル (2026/12/09 追加・迷宮再設計 Phase 3 ステージ7の隠し家具)
 * 黒い鉄板の天板に脚が付いたテーブル。焼けた食材の小物をのせてある。
 */
function buildIronTableProp() {
  const g = new THREE.Group();
  const plateMat = new THREE.MeshStandardMaterial({ color: 0x2e2e32, flatShading: true, roughness: 0.4, metalness: 0.6 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x4a3220, flatShading: true, roughness: 0.85 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 1.1), plateMat);
  top.position.y = 0.62;
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);
  for (const [lx, lz] of [[-0.72, -0.42], [0.72, -0.42], [-0.72, 0.42], [0.72, 0.42]] as Array<[number, number]>) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 0.1), legMat);
    leg.position.set(lx, 0.3, lz);
    leg.castShadow = true;
    g.add(leg);
  }
  // 鉄板の上の食材 (肉と野菜の小物)
  const meatMat = new THREE.MeshStandardMaterial({ color: 0xb5503c, flatShading: true, roughness: 0.7 });
  const vegMat = new THREE.MeshStandardMaterial({ color: 0x62c76a, flatShading: true, roughness: 0.7 });
  const meat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.34), meatMat);
  meat.position.set(-0.35, 0.72, 0.05);
  meat.castShadow = true;
  g.add(meat);
  const veg = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 8), vegMat);
  veg.position.set(0.38, 0.71, -0.15);
  veg.castShadow = true;
  g.add(veg);
  const veg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 8), vegMat);
  veg2.position.set(0.55, 0.71, 0.22);
  g.add(veg2);
  return g;
}

/**
 * 冷蔵庫 (2026/12/09 追加・迷宮再設計 Phase 3 ステージ7の冷蔵室)
 * 白い箱型の冷蔵庫。扉の線と取っ手だけのシンプルな見た目。
 */
function buildFridgeProp() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xeef4f8, flatShading: true, roughness: 0.35, metalness: 0.15 });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xb9c8d2, flatShading: true, roughness: 0.5 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.0, 0.8), bodyMat);
  body.position.y = 1.0;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const doorLine = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.05, 0.82), lineMat);
  doorLine.position.y = 1.35;
  g.add(doorLine);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.5, 0.07), lineMat);
  handle.position.set(0.42, 1.55, 0.44);
  g.add(handle);
  return g;
}

/**
 * ピエロのポップコーン (2026/12/09 追加: ダブルアップイベント大刷新)
 * 謎の老人に代わる運試しのピエロ。体は箱型(手足なし)、頭の上にポップコーンの
 * 帽子、赤い鼻。お手玉のボール3つは userData.balls に入れ、呼び出し側が
 * 毎フレーム回す。スポットライトの輪は半透明の円錐で表す。
 */
function buildPopcornClown() {
  const g = new THREE.Group();
  const bodyMatA = new THREE.MeshStandardMaterial({ color: 0xd92b3a, flatShading: true });
  const bodyMatB = new THREE.MeshStandardMaterial({ color: 0xfff6e8, flatShading: true });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xffe3c2, flatShading: true });
  const noseMat = new THREE.MeshStandardMaterial({ color: 0xe33b3b, flatShading: true });
  const popMat = new THREE.MeshStandardMaterial({ color: 0xfff3d6, flatShading: true });
  const popMatB = new THREE.MeshStandardMaterial({ color: 0xf6cf6b, flatShading: true });

  // 箱型の体(赤と白の縦じま: 細い箱を並べる)
  for (let i = 0; i < 5; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.85, 0.5), i % 2 === 0 ? bodyMatA : bodyMatB);
    stripe.position.set(-0.32 + i * 0.16, 0.55, 0);
    stripe.castShadow = true;
    g.add(stripe);
  }
  // 丸い頭と赤い鼻
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), skinMat);
  head.position.y = 1.25;
  head.castShadow = true;
  g.add(head);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), noseMat);
  nose.position.set(0, 1.22, 0.3);
  g.add(nose);
  // ポップコーンの帽子(小さな球の集まり)
  const hat = new THREE.Group();
  const hatSpots: Array<[number, number, number]> = [
    [0, 0.16, 0], [0.16, 0.1, 0.06], [-0.16, 0.1, -0.04], [0.05, 0.12, 0.16], [-0.06, 0.13, -0.15], [0.1, 0.22, -0.08],
  ];
  hatSpots.forEach(([hx, hy, hz], i) => {
    const pop = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 6), i % 2 === 0 ? popMat : popMatB);
    pop.position.set(hx, hy, hz);
    hat.add(pop);
  });
  hat.position.y = 1.48;
  g.add(hat);
  // お手玉のボール3つ(呼び出し側が回す)
  const ballColors = [0xd92b3a, 0x3b7de3, 0xf6cf6b];
  const balls: any[] = ballColors.map((color) => {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8),
      new THREE.MeshStandardMaterial({ color, flatShading: true }));
    g.add(ball);
    return ball;
  });
  g.userData.balls = balls;
  // スポットライトの輪(半透明の円錐)
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.85, 2.6, 20, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false })
  );
  cone.position.y = 1.3;
  g.add(cone);
  g.userData.spotlight = cone;
  return g;
}
window.buildPopcornClown = buildPopcornClown;

/**
 * 悪夢のポップコーンピエロ (2026/12/10 追加: ユーザー決定「かなり強い、見たことない敵」)
 * ルーレットのハズレでまれに現れる強敵。サーカスの舞台から出てきたような、
 * 通常の敵と一目で違う大きさ・色・顔にする。捕獲不可・図鑑には載らない。
 */
function buildNightmareClown() {
  const g = new THREE.Group();
  const stripeA = new THREE.MeshStandardMaterial({ color: 0x8f1420, flatShading: true });
  const stripeB = new THREE.MeshStandardMaterial({ color: 0xe8ddc8, flatShading: true });
  const faceMat = new THREE.MeshStandardMaterial({ color: 0xf7f1e3, flatShading: true });
  const noseMat = new THREE.MeshStandardMaterial({ color: 0xc40f2e, flatShading: true, emissive: 0x550510 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffd23e, flatShading: true, emissive: 0xcc8800, emissiveIntensity: 0.9 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x241722, flatShading: true });
  const popMat = new THREE.MeshStandardMaterial({ color: 0xf3e3bd, flatShading: true });
  const popMatB = new THREE.MeshStandardMaterial({ color: 0xd9a83e, flatShading: true });

  // 逆台形のポップコーン容器の体(赤と骨色の縦じま、通常より大きく背が高い)
  for (let i = 0; i < 7; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 1.15, 0.62), i % 2 === 0 ? stripeA : stripeB);
    stripe.position.set(-0.51 + i * 0.17, 0.72, 0);
    stripe.rotation.z = (i - 3) * 0.045;
    stripe.castShadow = true;
    g.add(stripe);
  }
  // 容器のふち
  const rim = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.1, 0.72), darkMat);
  rim.position.y = 1.32;
  g.add(rim);
  // 大きな白い顔
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), faceMat);
  head.position.y = 1.78;
  head.scale.set(1, 1.12, 0.92);
  head.castShadow = true;
  g.add(head);
  // 大きな赤い鼻
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), noseMat);
  nose.position.set(0, 1.74, 0.4);
  g.add(nose);
  // 光る左右非対称の目(左は大きく、右は細い)
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), eyeMat);
  eyeL.position.set(-0.16, 1.92, 0.36);
  g.add(eyeL);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
  eyeR.position.set(0.17, 1.9, 0.37);
  eyeR.scale.set(1, 1.7, 0.6);
  g.add(eyeR);
  // 大きく裂けた笑い口(暗い弧と牙)
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.035, 6, 14, Math.PI), darkMat);
  mouth.position.set(0, 1.62, 0.36);
  mouth.rotation.z = Math.PI;
  g.add(mouth);
  for (let i = 0; i < 5; i++) {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 5), faceMat);
    tooth.position.set(-0.16 + i * 0.08, 1.58 - Math.abs(i - 2) * 0.012, 0.38);
    tooth.rotation.x = Math.PI;
    g.add(tooth);
  }
  // 乱れたポップコーンの髪
  const hairSpots: Array<[number, number, number, number]> = [
    [0, 0.34, 0, 0.17], [0.26, 0.24, 0.1, 0.14], [-0.26, 0.24, -0.06, 0.15], [0.08, 0.3, 0.24, 0.13],
    [-0.1, 0.3, -0.22, 0.14], [0.2, 0.4, -0.14, 0.12], [-0.2, 0.38, 0.16, 0.12], [0, 0.46, 0.02, 0.13],
  ];
  hairSpots.forEach(([hx, hy, hz, r], i) => {
    const pop = new THREE.Mesh(new THREE.SphereGeometry(r, 7, 6), i % 2 === 0 ? popMat : popMatB);
    pop.position.set(hx, 1.78 + hy, hz);
    pop.castShadow = true;
    g.add(pop);
  });
  // 長く細い腕と爪
  // 2026/12/14 夜間点検: 内蔵腕を登録していなかったため、戦闘で自動追加の
  // かわいい手足が長い腕に重なっていた。内蔵腕を登録し、足はダミーで防ぐ。
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.85, 6), darkMat);
    arm.position.set(side * 0.78, 1.05, 0.05);
    arm.rotation.z = side * 0.5;
    arm.castShadow = true;
    g.add(arm);
    if (side < 0) g.userData.armL = arm; else g.userData.armR = arm;
    for (let f = 0; f < 3; f++) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.16, 5), faceMat);
      claw.position.set(side * (1.02 + f * 0.03), 0.68 - f * 0.02, 0.02 + (f - 1) * 0.07);
      claw.rotation.z = side * 2.4;
      g.add(claw);
    }
  }
  // 周りを漂うお手玉ボール(静止配置。戦闘の揺れで動いて見える)
  const ballColors = [0xc40f2e, 0x2e5fd9, 0xd9a83e, 0x3fae6a];
  ballColors.forEach((color, i) => {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8),
      new THREE.MeshStandardMaterial({ color, flatShading: true, emissive: color, emissiveIntensity: 0.25 }));
    const ang = (i / ballColors.length) * Math.PI * 2;
    ball.position.set(Math.cos(ang) * 0.95, 1.55 + Math.sin(ang * 2) * 0.22, Math.sin(ang) * 0.55);
    g.add(ball);
  });
  // 足元の暗い輪(舞台の影)
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.95, 24),
    new THREE.MeshBasicMaterial({ color: 0x2a0a12, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  g.add(ring);
  const dummyLeg = () => { const o = new THREE.Group(); g.add(o); return o; };
  g.userData.legL = dummyLeg();
  g.userData.legR = dummyLeg();
  return g;
}
window.buildNightmareClown = buildNightmareClown;

/**
 * ビーチパラソル付きの丸テーブル+スツール (2026/08/13 追加)
 * ステージ3(フルーツパーラーのしま)の村エリア用。南国リゾートのカフェをイメージし、
 * 丸テーブル+パラソル+スツール2脚をひとまとめにしたグループとして返す。
 * @param {number} [parasolHex] - パラソルの色(省略時はいちご寄りの赤)
 */
function buildParasolTable(parasolHex = 0xe85a5a) {
  const g = new THREE.Group();
  const poleMat   = new THREE.MeshStandardMaterial({ color: 0xd8d0c0, flatShading: true }); // テーブル脚・パラソルの柄(白っぽい)
  const topMat    = new THREE.MeshStandardMaterial({ color: 0xfff6e8, flatShading: true }); // テーブル天板
  const stoolMat  = new THREE.MeshStandardMaterial({ color: 0xc98a3e, flatShading: true }); // スツール(木製)
  const parasolMat = new THREE.MeshStandardMaterial({ color: parasolHex, flatShading: true });
  const parasolMatB = new THREE.MeshStandardMaterial({ color: 0xfff6e8, flatShading: true }); // パラソルの縞(白)

  // テーブル脚+天板
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.62, 8), poleMat);
  leg.position.y = 0.31;
  g.add(leg);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 16), topMat);
  top.position.y = 0.63;
  top.castShadow = true;
  g.add(top);

  // パラソル(天板の穴を貫通するイメージで、8枚の傘布を三角錐で表現)
  const canopy = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const panel = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.32, 3, 1, true), i % 2 === 0 ? parasolMat : parasolMatB);
    panel.rotation.y = (Math.PI * 2 / 8) * i;
    canopy.add(panel);
  }
  canopy.position.y = 1.55;
  canopy.castShadow = true;
  g.add(canopy);
  const parasolPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.35, 8), poleMat);
  parasolPole.position.y = 1.0;
  g.add(parasolPole);
  const parasolKnob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), parasolMat);
  parasolKnob.position.y = 1.72;
  g.add(parasolKnob);

  // スツール2脚(テーブルを挟むように配置)
  [-0.75, 0.75].forEach(sx => {
    const stool = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 12), stoolMat);
    seat.position.y = 0.4;
    seat.castShadow = true;
    stool.add(seat);
    for (let i = 0; i < 3; i++) {
      const a = (Math.PI * 2 / 3) * i;
      const stoolLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 6), stoolMat);
      stoolLeg.position.set(Math.cos(a) * 0.13, 0.2, Math.sin(a) * 0.13);
      stool.add(stoolLeg);
    }
    stool.position.set(sx, 0, 0);
    g.add(stool);
  });

  return g;
}

/**
 * デコ部屋 (2026/09/01 追加): デコレーションモード専用の小さな飾り小屋。
 * どうぐや(buildHouseBuilding)の意匠を流用しつつ、置物として1スロットに収まるサイズ・
 * パステル配色にしてある(実際に入れる部屋があるわけではなく、島を彩る置物としての建物)。
 */
function buildDecoCottage() {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf6c9d8, flatShading: true, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x8a5a9c, flatShading: true, roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xfff3e0, flatShading: true });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0xb8875a, flatShading: true });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.0, 1.1), wallMat);
  body.position.y = 0.5;
  body.castShadow = true;
  g.add(body);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.7, 4), roofMat);
  roof.position.y = 1.35;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  g.add(roof);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.55, 0.06), doorMat);
  door.position.set(0, 0.28, 0.56);
  g.add(door);

  const windowPane = new THREE.Mesh(new THREE.CircleGeometry(0.14, 16), trimMat);
  windowPane.position.set(0, 0.72, 0.56);
  g.add(windowPane);

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.4, 0.16), wallMat);
  chimney.position.set(0.42, 1.5, -0.15);
  chimney.castShadow = true;
  g.add(chimney);

  return g;
}

/**
 * 花壇 (2026/08/13 追加)。円形の縁石+土+丸い花の集合体。
 * ステージ3の村エリアで、いちご/みかん/レモン寄りの色をpetalHexに渡して使い分ける。
 * @param {number} [petalHex] - 花びらの色
 */
function buildFlowerBed(petalHex = 0xe85a5a) {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcfc6b0, flatShading: true }); // 縁石
  const soilMat  = new THREE.MeshStandardMaterial({ color: 0x5a4028, flatShading: true }); // 土
  const leafMat  = new THREE.MeshStandardMaterial({ color: 0x5a9a3e, flatShading: true }); // 葉
  const petalMat = new THREE.MeshStandardMaterial({ color: petalHex, flatShading: true });
  const centerMat = new THREE.MeshStandardMaterial({ color: 0xfff2a0, flatShading: true }); // 花の中心(黄色)

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.7, 0.22, 14), stoneMat);
  rim.position.y = 0.11;
  rim.castShadow = true;
  g.add(rim);
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.06, 14), soilMat);
  soil.position.y = 0.23;
  g.add(soil);

  // 花7〜8輪をランダムに散らす(この関数はwithSeededRandom内で呼ばれる想定なのでMath.randomでOK)
  const flowerCount = 7;
  for (let i = 0; i < flowerCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.42;
    const fx = Math.cos(a) * r, fz = Math.sin(a) * r;

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 5), leafMat);
    stem.position.set(fx, 0.32, fz);
    g.add(stem);

    const flower = new THREE.Group();
    for (let p = 0; p < 5; p++) {
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), petalMat);
      const pa = (Math.PI * 2 / 5) * p;
      petal.position.set(Math.cos(pa) * 0.045, 0, Math.sin(pa) * 0.045);
      petal.scale.set(1, 0.6, 1);
      flower.add(petal);
    }
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), centerMat);
    flower.add(center);
    flower.position.set(fx, 0.4, fz);
    g.add(flower);
  }
  return g;
}

/**
 * 石灯籠 (2026/08/13 追加)。ステージ6(漁村)の村エリア四隅に置く和風の灯籠。
 * 台座+竿+火袋(あたたかい灯り入り)+笠、の4段構成。
 */
function buildStoneLantern() {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8a8a82, flatShading: true, roughness: 0.95 });
  const mossMat  = new THREE.MeshStandardMaterial({ color: 0x6a8a5a, flatShading: true, roughness: 0.95 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.14, 8), stoneMat);
  base.position.y = 0.07; base.castShadow = true;
  g.add(base);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.7, 8), stoneMat);
  shaft.position.y = 0.49; shaft.castShadow = true;
  g.add(shaft);
  const firebox = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 8), stoneMat);
  firebox.position.y = 1.0; firebox.castShadow = true;
  g.add(firebox);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xffd88a, emissive: 0xffb84a, emissiveIntensity: 0.7, flatShading: true })
  );
  glow.position.y = 1.0;
  g.add(glow);
  const light = new THREE.PointLight(0xffd08a, 0.6, 4, 2);
  light.position.y = 1.0;
  g.add(light);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.24, 8), mossMat);
  roof.position.y = 1.28; roof.castShadow = true;
  g.add(roof);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), stoneMat);
  knob.position.y = 1.44;
  g.add(knob);

  return g;
}



function buildCrateBuoyStack() {
  const g = new THREE.Group();
  const crateMat  = new THREE.MeshStandardMaterial({ color: 0x8a5a34, flatShading: true, roughness: 0.9 });
  const bandMat   = new THREE.MeshStandardMaterial({ color: 0x4a3220, flatShading: true });
  const buoyMats  = [
    new THREE.MeshStandardMaterial({ color: 0x4a9a7a, flatShading: true, roughness: 0.3 }),
    new THREE.MeshStandardMaterial({ color: 0x3f8ab0, flatShading: true, roughness: 0.3 }),
  ];

  // 木箱を積む(下段2つ+上段1つ、少しずらして乱雑な積み方に)
  const cratePositions = [[-0.22, 0.19, 0], [0.2, 0.19, 0.05], [0, 0.55, 0.02]];
  cratePositions.forEach(([x, y, z], i) => {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), crateMat);
    crate.position.set(x, y, z);
    crate.rotation.y = (i * 0.35) - 0.2;
    crate.castShadow = true;
    g.add(crate);
    [-0.1, 0.1].forEach(oy => {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.03, 0.37), bandMat);
      band.position.set(x!, y! + oy, z!);
      band.rotation.y = crate.rotation.y;
      g.add(band);
    });
  });

  // ガラス浮き球を根元にまとめて配置
  [[-0.45, 0.42, 0x0], [-0.55, 0.4, 0x1], [0.5, 0.42, 0x1], [0.42, 0.5, 0x0]].forEach(([x, z, matIdx]) => {
    const buoy = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), buoyMats[matIdx!]!);
    buoy.position.set(x!, 0.13, z!);
    buoy.castShadow = true;
    g.add(buoy);
    // 浮き球を包む網目(縄目模様、ワイヤーフレームで簡易表現)
    const netWrap = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xd8c8a0, flatShading: true, wireframe: true })
    );
    netWrap.position.copy(buoy.position);
    g.add(netWrap);
  });

  return g;
}

/**
 * 干した漁網 (2026/08/13 追加)。ステージ6(漁村)の村エリア用。
 * 2本の支柱の間にロープを渡し、そこへワイヤーフレームの網をたるませてかけたイメージ。
 * ローカル座標で+X方向に渡る形で作り、呼び出し側でrotation.yを設定して使う。
 */
function buildDryingNet(width = 2.4) {
  const g = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x5a3a20, flatShading: true, roughness: 0.9 });
  const netMat  = new THREE.MeshStandardMaterial({ color: 0xcfc09a, flatShading: true, wireframe: true });
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x8a7452, flatShading: true });

  [-width / 2, width / 2].forEach(x => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.5, 6), postMat);
    post.position.set(x, 0.75, 0);
    post.castShadow = true;
    g.add(post);
  });

  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, width, 6), ropeMat);
  rope.rotation.z = Math.PI / 2;
  rope.position.y = 1.42;
  g.add(rope);

  // 網本体(たるみを出すため、少し下にたわませた大きめの平面をワイヤーフレームで)
  const net = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.94, 1.0, 8, 5), netMat);
  net.position.set(0, 0.95, 0);
  // 中央だけ少し垂らして「干してかけてある」感を出す
  const posAttr = net.geometry.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const sag = (1 - Math.pow(px / (width * 0.47), 2)) * 0.12;
    posAttr.setZ(i, posAttr.getZ(i) - sag);
  }
  posAttr.needsUpdate = true;
  net.castShadow = true;
  g.add(net);

  // 上端の吊り具(数か所、ロープに引っかけたイメージの小さな輪)
  for (let i = 0; i < 5; i++) {
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.008, 6, 8), ropeMat);
    hook.position.set(-width * 0.4 + (width * 0.8 / 4) * i, 1.42, 0);
    hook.rotation.y = Math.PI / 2;
    g.add(hook);
  }

  return g;
}
