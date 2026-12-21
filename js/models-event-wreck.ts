/* =========================================================
   models-event-wreck.ts — イベント第1章「カビた難破船」の敵モデル
   2026/11/21 新規追加

   カビた食べ物の海賊たち(「食べ残されて忘れられた食べ物」がテーマ)と、仲間になる「いいカビ」。
     カビパン海賊 / カビみかん砲手 / カビハム見張り  … 通常の敵(闇・光・自然)
     カビカビ船長                                  … ボス(本物の戦闘)
     ブルーチーズの精                              … ボスを倒すと仲間になる「いいカビ」
   どれも既存のモデル(models-stage14-16.ts など)と同じ書き方で、THREE のグローバルだけを使う。

   豆知識(ゲーム内の学びにつなげる):
   ・カビは目に見える部分だけでなく、食べ物の奥まで根(菌糸)をのばしている。
   ・カビは「ぬるい・湿っている・空気がある」所で増える。冷やす・乾かす・包んで空気にふれさせない、が基本。
   ・ブルーチーズは、わざと選んだ青カビ(食べて安全な種類)で熟成させた食べ物。「いいカビ」の代表。

   2026/11/21 追加: 第2章「忘れられた倉庫」(ステージ番号102)の敵モデルも、このファイルにある。
     期限切れ缶づめ兵 / 期限切れおべんとう兵 / 期限切れ卵兵  … 通常の敵(炎・闇・自然)
     たな卸し大佐                                          … ボス
     梅干しの精                                            … ボスを倒すと仲間になる保存食の達人
   豆知識(ゲーム内の学び):
   ・賞味期限は「おいしく食べられる期限」で、過ぎてもすぐ食べられなくなるわけではない(缶づめ・卵・牛乳・スナック菓子など)。
   ・消費期限は「安全に食べられる期限」で、過ぎたら食べない(お弁当・サンドイッチ・生めん・惣菜・ケーキなど)。
   ・開封した食品は、期限にかかわらず早めに食べる。
========================================================= */

/** 食べ物の表面にカビの斑点(青緑+白いふわふわ)をちらす共通の飾り */
function addMoldSpots(g: any, spots: number[][], baseColor: number = 0x4fae93) {
  const moldMat = new THREE.MeshStandardMaterial({ color: baseColor, flatShading: true, roughness: 0.9 });
  const fuzzMat = new THREE.MeshStandardMaterial({ color: 0xe8f6ee, flatShading: true, roughness: 1 });
  spots.forEach(([x, y, z, r], i) => {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(r!, 7, 6), moldMat);
    spot.scale.set(1, 0.7, 1);
    spot.position.set(x!, y!, z!);
    g.add(spot);
    if (i % 2 === 0) {
      const fuzz = new THREE.Mesh(new THREE.SphereGeometry(r! * 0.5, 6, 5), fuzzMat);
      fuzz.position.set(x!, y! + r! * 0.35, z!);
      g.add(fuzz);
    }
  });
}

/** 目(白目+瞳)を左右につける共通の部品 */
function addMoldyEyes(g: any, y: number, z: number, spread: number, size: number, pupil: number = 0x2a1a1a) {
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: pupil });
  [-1, 1].forEach(side => {
    const white = new THREE.Mesh(new THREE.SphereGeometry(size, 10, 8), whiteMat);
    white.position.set(side * spread, y, z);
    g.add(white);
    const p = new THREE.Mesh(new THREE.SphereGeometry(size * 0.5, 8, 8), pupilMat);
    p.position.set(side * spread, y - size * 0.05, z + size * 0.75);
    g.add(p);
  });
}

/** カビパン海賊: 食パンのような体に、赤いバンダナと眼帯、ちいさな曲刀。弱点は炭水化物(パン) */
function buildMoldyBreadPirate(_opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const crustMat = new THREE.MeshStandardMaterial({ color: 0xd9a05b, flatShading: true, roughness: 0.8 });
  const crumbMat = new THREE.MeshStandardMaterial({ color: 0xf2d9a6, flatShading: true, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.75, 0.7), crumbMat);
  body.position.y = 0.62;
  body.castShadow = true;
  g.add(body);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), crustMat);
  top.scale.set(0.92, 0.7, 0.72);
  top.position.y = 0.98;
  g.add(top);
  // 切れ目
  const cutMat = new THREE.MeshStandardMaterial({ color: 0xb07a3a, flatShading: true });
  [-0.22, 0, 0.22].forEach(cx => {
    const cut = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.5), cutMat);
    cut.position.set(cx, 1.3, 0);
    cut.rotation.z = cx * 0.6;
    g.add(cut);
  });
  addMoldyEyes(g, 0.78, 0.33, 0.2, 0.1);
  // 眼帯
  const patch = new THREE.Mesh(new THREE.CircleGeometry(0.11, 12), new THREE.MeshBasicMaterial({ color: 0x151515 }));
  patch.position.set(0.2, 0.78, 0.44);
  g.add(patch);
  // 赤いバンダナ
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xc0392b, flatShading: true });
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.76), bandMat);
  band.position.y = 1.0;
  g.add(band);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), bandMat);
  knot.position.set(-0.5, 1.0, -0.2);
  g.add(knot);
  // 曲刀
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xcfd8dc, flatShading: true, metalness: 0.5, roughness: 0.4 });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.6, 0.03), bladeMat);
  blade.position.set(0.62, 0.7, 0.2);
  blade.rotation.z = -0.4;
  g.add(blade);
  const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.05), new THREE.MeshStandardMaterial({ color: 0x6b4a2b, flatShading: true }));
  hilt.position.set(0.5, 0.42, 0.2);
  hilt.rotation.z = -0.4;
  g.add(hilt);
  // 足
  [-0.2, 0.2].forEach(lx => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.25, 6), crustMat);
    leg.position.set(lx, 0.14, 0.02);
    g.add(leg);
  });
  addMoldSpots(g, [[-0.3, 0.9, 0.36, 0.1], [0.3, 0.55, 0.36, 0.12], [-0.46, 0.6, 0.1, 0.09], [0.1, 1.3, 0.2, 0.1], [-0.15, 0.45, 0.36, 0.08], [0.46, 0.9, -0.1, 0.09]]);
  return g;
}

/** カビみかん砲手: みかんの体に、肩の大砲と海賊帽。弱点はビタミン(みかん) */
function buildMoldyMandarinGunner(_opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const fruitMat = new THREE.MeshStandardMaterial({ color: 0xf08a24, flatShading: true, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.46, 1), fruitMat);
  body.scale.set(1.08, 0.92, 1.0);
  body.position.y = 0.55;
  body.castShadow = true;
  g.add(body);
  // へた
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4f8a3a, flatShading: true });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.12, 6), leafMat);
  stem.position.set(0, 1.04, 0);
  g.add(stem);
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), leafMat);
  leaf.scale.set(1.6, 0.35, 0.8);
  leaf.position.set(0.1, 1.06, 0);
  g.add(leaf);
  // 海賊帽(三角帽)
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x1c1c24, flatShading: true });
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.06, 3), hatMat);
  brim.position.set(0, 1.12, 0);
  brim.rotation.y = Math.PI / 6;
  g.add(brim);
  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.2, 3), hatMat);
  crown.position.set(0, 1.25, 0);
  g.add(crown);
  addMoldyEyes(g, 0.62, 0.42, 0.18, 0.1);
  // 怒ったまゆ
  const browMat = new THREE.MeshStandardMaterial({ color: 0x3a1c08, flatShading: true });
  [-1, 1].forEach(s => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.04), browMat);
    brow.position.set(s * 0.18, 0.78, 0.41); // 2026/12/03 修正(du): 果実の表面(z=0.412)に載せ、短くして端の浮きを減らす
    brow.rotation.z = -s * 0.35;
    g.add(brow);
  });
  // 大砲(右肩)
  const cannonMat = new THREE.MeshStandardMaterial({ color: 0x3a3a44, flatShading: true, metalness: 0.6, roughness: 0.4 });
  const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.6, 8), cannonMat);
  cannon.rotation.x = Math.PI / 2 - 0.2;
  cannon.position.set(0.5, 0.75, 0.25);
  g.add(cannon);
  const muzzle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 6, 10), cannonMat);
  muzzle.position.set(0.5, 0.82, 0.55);
  g.add(muzzle);
  addMoldSpots(g, [[-0.3, 0.85, 0.3, 0.12], [0.2, 0.3, 0.42, 0.13], [-0.42, 0.45, 0.2, 0.1], [0.35, 0.95, 0.1, 0.09], [-0.1, 0.25, 0.44, 0.09], [-0.2, 0.55, -0.4, 0.12], [0.3, 0.55, -0.35, 0.1]]);
  return g;
}

/** カビハム見張り: ハムの塊に望遠鏡。弱点はたんぱく質(ハム) */
function buildMoldyHamLookout(_opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const hamMat = new THREE.MeshStandardMaterial({ color: 0xe58a9a, flatShading: true, roughness: 0.7 });
  const fatMat = new THREE.MeshStandardMaterial({ color: 0xf8e4dc, flatShading: true, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.46, 0.78, 10), hamMat);
  body.position.y = 0.56;
  body.castShadow = true;
  g.add(body);
  const topCap = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), hamMat);
  topCap.position.y = 0.95;
  g.add(topCap);
  // 脂身のふち
  const fatRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 6, 14), fatMat);
  fatRing.rotation.x = Math.PI / 2;
  fatRing.position.y = 0.3;
  g.add(fatRing);
  // 骨
  const boneMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, flatShading: true });
  const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.28, 6), boneMat);
  bone.position.set(0, 1.28, 0);
  g.add(bone);
  [-1, 1].forEach(s => {
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), boneMat);
    knob.position.set(s * 0.06, 1.44, 0);
    g.add(knob);
  });
  addMoldyEyes(g, 0.72, 0.36, 0.17, 0.1);
  // 望遠鏡(右目にあてる)
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0xc89b3c, flatShading: true, metalness: 0.5, roughness: 0.4 });
  const tube1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.34, 8), tubeMat);
  tube1.rotation.x = Math.PI / 2;
  tube1.position.set(0.17, 0.72, 0.58);
  g.add(tube1);
  const tube2 = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.18, 8), tubeMat);
  tube2.rotation.x = Math.PI / 2;
  tube2.position.set(0.17, 0.72, 0.8);
  g.add(tube2);
  // しましまのシャツ(胴の帯)
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x2f4f8f, flatShading: true });
  [0.42, 0.56].forEach(sy => {
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.46, 0.05, 10), stripeMat); // 2026/12/03 修正(du): 体の半径(0.43-0.44)より大きく
    stripe.position.y = sy;
    g.add(stripe);
  });
  // 足
  [-0.2, 0.2].forEach(lx => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.22, 6), hamMat);
    leg.position.set(lx, 0.12, 0.05);
    g.add(leg);
  });
  addMoldSpots(g, [[-0.3, 0.9, 0.3, 0.11], [0.22, 0.4, 0.38, 0.12], [-0.4, 0.5, 0.1, 0.1], [0.3, 1.0, 0.15, 0.09], [-0.1, 0.3, 0.42, 0.08], [0.0, 0.6, -0.42, 0.12]]);
  return g;
}

/** カビもち甲板員: 丸い餅の体にモップ。船の掃除と力仕事を担当する壁役。弱点は炭水化物(餅) */
function buildMoldyMochiDeckhand(_opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const mochiMat = new THREE.MeshStandardMaterial({ color: 0xf6efe0, flatShading: true, roughness: 0.85 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 9), mochiMat);
  body.scale.set(1.05, 0.82, 0.95);
  body.position.y = 0.5;
  body.castShadow = true;
  g.add(body);
  const bump = new THREE.Mesh(new THREE.SphereGeometry(0.2, 9, 7), mochiMat);
  bump.position.set(0.12, 0.88, -0.05);
  g.add(bump);
  // 船員のスカーフ
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0x2f6fb0, flatShading: true });
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.07, 6, 14), scarfMat);
  scarf.rotation.x = Math.PI / 2 - 0.25;
  scarf.position.set(0, 0.78, 0.05);
  g.add(scarf);
  addMoldyEyes(g, 0.58, 0.46, 0.19, 0.1);
  // モップ
  const stickMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, flatShading: true });
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 6), stickMat);
  stick.position.set(0.58, 0.55, 0.2);
  stick.rotation.z = 0.35;
  g.add(stick);
  const mopMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c3, flatShading: true });
  [-0.05, 0.05].forEach(off => {
    const mop = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 7), mopMat);
    mop.rotation.x = Math.PI;
    mop.position.set(0.72 + off, 0.18, 0.2);
    g.add(mop);
  });
  // 2026/12/09 変更: 丸い球状のキャラは手足なし(ユーザー指示)。内蔵の足を外した(モップとスカーフは残す)。
  addMoldSpots(g, [[-0.35, 0.75, 0.35, 0.13], [0.3, 0.4, 0.44, 0.12], [-0.48, 0.5, 0.15, 0.1], [0.05, 0.95, 0.25, 0.1], [-0.15, 0.3, 0.47, 0.09], [0.4, 0.7, -0.3, 0.11]], 0x5a9e4a);
  return g;
}

/** カビきのこ航海士: きのこの傘に方位磁針。胞子で相手を弱らせる。弱点はビタミン(きのこ) */
function buildMoldyMushroomNavigator(_opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: 0xf3e8d2, flatShading: true, roughness: 0.85 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.55, 9), stemMat);
  stem.position.y = 0.42;
  stem.castShadow = true;
  g.add(stem);
  const capMat = new THREE.MeshStandardMaterial({ color: 0xb5533c, flatShading: true, roughness: 0.7 });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
  cap.scale.set(1, 0.75, 1);
  cap.position.y = 0.68;
  cap.castShadow = true;
  g.add(cap);
  // 傘の白い点
  const dotMat = new THREE.MeshStandardMaterial({ color: 0xf8f2e2, flatShading: true });
  [[-0.25, 0.95, 0.2], [0.2, 1.0, 0.12], [0.0, 0.9, 0.38], [-0.1, 1.02, -0.2]].forEach(([x, y, z]) => {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 7, 6), dotMat);
    dot.scale.set(1, 0.5, 1);
    dot.position.set(x!, y!, z!);
    g.add(dot);
  });
  addMoldyEyes(g, 0.48, 0.27, 0.13, 0.09);
  // 方位磁針
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc89b3c, flatShading: true, metalness: 0.5, roughness: 0.4 });
  const compass = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 12), brassMat);
  compass.rotation.x = Math.PI / 2 - 0.4;
  compass.position.set(0.3, 0.45, 0.35);
  g.add(compass);
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.02), new THREE.MeshBasicMaterial({ color: 0xc0392b }));
  needle.rotation.x = -0.4;
  needle.rotation.z = 0.5;
  needle.position.set(0.3, 0.48, 0.42);
  g.add(needle);
  // 足
  [-0.15, 0.15].forEach(lx => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.16, 6), stemMat);
    leg.position.set(lx, 0.08, 0.03);
    g.add(leg);
  });
  addMoldSpots(g, [[-0.35, 0.8, 0.25, 0.1], [0.3, 0.85, 0.2, 0.09], [-0.15, 0.35, 0.28, 0.08], [0.15, 0.55, -0.35, 0.1], [0.42, 0.7, -0.1, 0.08]]);
  return g;
}

/** カビケーキ調理長: 2段ケーキにコック帽。船の台所で仲間を回復させる。弱点は炭水化物(ケーキ) */
function buildMoldyCakeChef(_opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const spongeMat = new THREE.MeshStandardMaterial({ color: 0xf2c94c, flatShading: true, roughness: 0.8 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfdf3f8, flatShading: true, roughness: 0.6 });
  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.5, 0.34, 12), spongeMat);
  lower.position.y = 0.3;
  lower.castShadow = true;
  g.add(lower);
  const creamBand = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 12), creamMat);
  creamBand.position.y = 0.5;
  g.add(creamBand);
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.26, 12), spongeMat);
  upper.position.y = 0.68;
  g.add(upper);
  const topCream = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.08, 12), creamMat);
  topCream.position.y = 0.83;
  g.add(topCream);
  // さくらんぼ
  const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.1, 9, 7), new THREE.MeshStandardMaterial({ color: 0xd23b4e, flatShading: true, roughness: 0.4 }));
  cherry.position.set(0.18, 0.93, 0.12);
  g.add(cherry);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.14, 5), new THREE.MeshStandardMaterial({ color: 0x4f8a3a, flatShading: true }));
  stem.position.set(0.2, 1.04, 0.12);
  stem.rotation.z = -0.3;
  g.add(stem);
  // コック帽
  const hatBase = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.14, 10), creamMat);
  hatBase.position.set(-0.1, 0.92, -0.05);
  g.add(hatBase);
  const hatPuff = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), creamMat);
  hatPuff.scale.set(1, 0.8, 1);
  hatPuff.position.set(-0.1, 1.08, -0.05);
  g.add(hatPuff);
  addMoldyEyes(g, 0.34, 0.47, 0.18, 0.1);
  // おたま
  const ladleMat = new THREE.MeshStandardMaterial({ color: 0xcfd8dc, flatShading: true, metalness: 0.5, roughness: 0.4 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 6), ladleMat);
  handle.position.set(0.56, 0.55, 0.15);
  handle.rotation.z = -0.5;
  g.add(handle);
  const cup = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), ladleMat);
  cup.position.set(0.68, 0.36, 0.15);
  g.add(cup);
  // 足
  [-0.2, 0.2].forEach(lx => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.18, 6), spongeMat);
    leg.position.set(lx, 0.09, 0.04);
    g.add(leg);
  });
  addMoldSpots(g, [[-0.3, 0.72, 0.3, 0.1], [0.35, 0.4, 0.35, 0.11], [-0.42, 0.35, 0.2, 0.09], [0.1, 0.85, 0.3, 0.08], [-0.15, 0.55, -0.42, 0.1]]);
  return g;
}

/** カビカビ船長: 難破船のボス。大きなカビのかたまりが、三角帽とコートで船長のふりをしている */
function buildMoldyCaptain(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2f5f55, flatShading: true, roughness: 0.85, emissive: 0x0a2a22, emissiveIntensity: 0.25 });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 1), bodyMat);
  body.scale.set(1.0, 1.0, 0.9);
  body.position.y = 1.0;
  body.castShadow = true;
  g.add(body);
  // コート(下半身の広がり)
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x5a1f2a, flatShading: true, roughness: 0.8 });
  const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.95, 0.9, 10), coatMat);
  coat.position.y = 0.45;
  g.add(coat);
  // ボタン
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9b84a, flatShading: true, metalness: 0.5, roughness: 0.35 });
  [0.7, 0.45, 0.2].forEach(by => {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), goldMat);
    btn.position.set(0, by, 0.95 - by * (0.33 / 0.9)); // 2026/12/03 修正(du): コートの表面に載せる
    g.add(btn);
  });
  // 光る目(怒り)。2026/12/16 委任判断: 敵ボスの瞳は赤でなく濃い金(白目との対比を残す)
  const eyeWhite = new THREE.MeshBasicMaterial({ color: 0xfff2c0 });
  const eyePupil = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a2a2a : 0xd99a1f });
  eyePupil.userData = { preserveBossEyeColor: !opts.ally };
  [-1, 1].forEach(s => {
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), eyeWhite);
    w.position.set(s * 0.28, 1.2, 0.62);
    g.add(w);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), eyePupil);
    p.position.set(s * 0.28, 1.18, 0.75);
    g.add(p);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.06), new THREE.MeshStandardMaterial({ color: 0x142a24, flatShading: true }));
    brow.position.set(s * 0.28, 1.42, 0.62);
    brow.rotation.z = -s * 0.5;
    g.add(brow);
  });
  // 大きな口と牙
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 6), new THREE.MeshStandardMaterial({ color: 0x1a0a10, flatShading: true }));
  mouth.scale.set(1.5, 0.5, 0.5);
  mouth.position.set(0, 0.88, 0.7);
  g.add(mouth);
  const toothMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, flatShading: true });
  [-0.18, -0.06, 0.06, 0.18].forEach(tx => {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 6), toothMat);
    tooth.position.set(tx, 0.94, 0.78);
    tooth.rotation.x = Math.PI;
    g.add(tooth);
  });
  // 三角帽 + ドクロ
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x15131c, flatShading: true });
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.9, 0.1, 3), hatMat);
  brim.position.y = 1.85;
  brim.rotation.y = Math.PI / 6;
  g.add(brim);
  const hatTop = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.45, 3), hatMat);
  hatTop.position.y = 2.1;
  hatTop.rotation.y = Math.PI / 6;
  g.add(hatTop);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), toothMat);
  skull.position.set(0, 1.9, 0.62);
  g.add(skull);
  [-0.035, 0.035].forEach(sx => {
    const hole = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    hole.position.set(sx, 1.91, 0.7);
    g.add(hole);
  });
  // かぎ爪の手
  const hookMat = new THREE.MeshStandardMaterial({ color: 0xcfd8dc, flatShading: true, metalness: 0.6, roughness: 0.3 });
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.5, 6), coatMat);
  arm.position.set(0.95, 0.85, 0.1);
  arm.rotation.z = -0.5;
  g.add(arm);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 6, 10, Math.PI * 1.3), hookMat);
  hook.position.set(1.12, 0.58, 0.1);
  hook.rotation.z = 0.6;
  g.add(hook);
  // ひげ(カビの糸)
  const beardMat = new THREE.MeshStandardMaterial({ color: 0xb8e6d2, flatShading: true });
  [-0.3, -0.15, 0, 0.15, 0.3].forEach((bx, i) => {
    const strand = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.38 - Math.abs(bx) * 0.4, 5), beardMat);
    strand.position.set(bx, 0.62 - Math.abs(bx) * 0.2, 0.68);
    strand.rotation.x = Math.PI + (i % 2 ? 0.1 : -0.1);
    g.add(strand);
  });
  addMoldSpots(g, [[-0.5, 1.3, 0.5, 0.16], [0.55, 1.0, 0.5, 0.18], [-0.75, 0.9, 0.2, 0.15], [0.4, 1.5, 0.3, 0.14], [-0.3, 0.75, 0.75, 0.13], [0.0, 1.55, 0.7, 0.12], [0.7, 1.35, -0.2, 0.15], [-0.6, 1.4, -0.3, 0.16], [0.0, 1.0, -0.75, 0.2], [0.3, 0.3, 0.75, 0.15], [-0.45, 0.28, 0.7, 0.14]], 0x58c7a4);
  g.scale.setScalar(1.05);
  return g;
}

/**
 * ブルーチーズの精 (いいカビの仲間 / 水属性)
 * 青カビで熟成させたチーズの精。同じカビでも、食べ物をおいしくしてくれる「いいカビ」。
 * (わざわざ選んで育てた、食べても安全なカビ。冷蔵庫で買ったチーズに自然にはえたカビとは別物)
 */
function buildBlueCheeseSprite(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const cheeseMat = new THREE.MeshStandardMaterial({ color: 0xf5d66b, flatShading: true, roughness: 0.75 });
  // くさび形のチーズ(三角柱)
  const wedge = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.5, 3), cheeseMat);
  wedge.position.y = 0.52;
  wedge.rotation.y = Math.PI / 3; // 2026/12/03 修正(du): 平らな面を正面にする(頂点が前だと顔が左右非対称になる)
  wedge.castShadow = true;
  g.add(wedge);
  const rind = new THREE.Mesh(new THREE.CylinderGeometry(0.505, 0.505, 0.06, 3), new THREE.MeshStandardMaterial({ color: 0xe0b44a, flatShading: true }));
  rind.position.y = 0.8;
  rind.rotation.y = Math.PI / 3;
  g.add(rind);
  // 青い筋(いいカビ) と 穴
  const veinMat = new THREE.MeshStandardMaterial({ color: 0x4a74d4, flatShading: true, roughness: 0.8 });
  [[-0.2, 0.62, 0.25, 0.07], [0.15, 0.42, 0.25, 0.08], [0.3, 0.7, 0.25, 0.06], [-0.32, 0.4, 0.25, 0.06], [0.0, 0.75, 0.25, 0.05]].forEach(([x, y, z, r]) => { // 2026/12/03 修正(du): 正面(z=0.25)に載せる
    const v = new THREE.Mesh(new THREE.SphereGeometry(r!, 7, 6), veinMat);
    v.scale.set(1.5, 0.7, 0.6);
    v.position.set(x!, y!, z!);
    v.rotation.z = (x! * 2);
    g.add(v);
  });
  const holeMat = new THREE.MeshStandardMaterial({ color: 0xc89a30, flatShading: true });
  [[0.25, 0.55, 0.24, 0.06], [-0.1, 0.48, 0.24, 0.05]].forEach(([x, y, z, r]) => {
    const h = new THREE.Mesh(new THREE.SphereGeometry(r!, 7, 6), holeMat);
    h.scale.set(1, 1, 0.5);
    h.position.set(x!, y!, z!);
    g.add(h);
  });
  // 頭の上の青いちいさな花(カビのふわふわ)
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0x7fa6ff, flatShading: true });
  [[-0.08, 0.92, 0], [0.08, 0.95, 0.04], [0.0, 1.0, -0.04]].forEach(([x, y, z]) => {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 7, 6), flowerMat);
    f.position.set(x!, y!, z!);
    g.add(f);
  });
  // 顔
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a2a2a : 0x2a1a0a });
  [-0.14, 0.14].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
    eye.position.set(ex, 0.56, 0.25); // 2026/12/03 修正(du): 正面(z=0.25)に載せる
    g.add(eye);
  });
  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xffb0a8, flatShading: true });
  [-0.24, 0.24].forEach(cx => {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), cheekMat);
    cheek.scale.set(1, 0.7, 0.5);
    cheek.position.set(cx, 0.46, 0.25);
    g.add(cheek);
  });
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.013, 6, 12, Math.PI), eyeMat);
  smile.position.set(0, 0.46, 0.25);
  smile.rotation.z = Math.PI;
  g.add(smile);
  // 足
  [-0.18, 0.18].forEach(lx => {
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), cheeseMat);
    foot.scale.set(1, 0.6, 1.2);
    foot.position.set(lx, 0.1, 0.12);
    g.add(foot);
  });
  return g;
}


/* ---------------------------------------------------------
   第2章「忘れられた倉庫」(ステージ番号102)
--------------------------------------------------------- */

/** 「期限切れ」の赤いスタンプ(丸い印)。体や箱にぺたぺた押す共通の飾り */
function addExpiredStamps(g: any, stamps: number[][]) {
  const stampMat = new THREE.MeshStandardMaterial({ color: 0xc8322a, flatShading: true, roughness: 0.7 });
  stamps.forEach(([x, y, z, r]) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r!, r! * 0.18, 5, 14), stampMat);
    ring.position.set(x!, y!, z!);
    g.add(ring);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(r! * 1.5, r! * 0.22, r! * 0.2), stampMat);
    bar.position.set(x!, y!, z!);
    bar.rotation.z = -0.5;
    g.add(bar);
  });
}

/** 期限切れ缶づめ兵: 缶づめの体に兵隊のヘルメット。賞味期限切れ(缶づめは日持ちする)。弱点はミネラル */
function buildExpiredCanSoldier(_opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const tinMat = new THREE.MeshStandardMaterial({ color: 0xb8c0c8, flatShading: true, metalness: 0.6, roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.85, 14), tinMat);
  body.position.y = 0.6;
  body.castShadow = true;
  g.add(body);
  // 上下のふち
  [0.19, 1.03].forEach(ry => {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 6, 16), tinMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = ry;
    g.add(rim);
  });
  // ラベル(赤い帯)
  const labelMat = new THREE.MeshStandardMaterial({ color: 0xd04a3a, flatShading: true, roughness: 0.8 });
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.435, 0.435, 0.42, 14, 1, true), labelMat);
  label.position.y = 0.6;
  g.add(label);
  // ヘルメット
  const helmMat = new THREE.MeshStandardMaterial({ color: 0x4a5a3a, flatShading: true, roughness: 0.7 });
  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), helmMat);
  helm.position.y = 1.06;
  g.add(helm);
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 14), helmMat);
  visor.position.y = 1.08;
  g.add(visor);
  addMoldyEyes(g, 0.72, 0.38, 0.17, 0.09);
  // 怒りのまゆ
  const browMat = new THREE.MeshStandardMaterial({ color: 0x222222, flatShading: true });
  [-1, 1].forEach(sd => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.04, 0.04), browMat);
    brow.position.set(sd * 0.17, 0.87, 0.4);
    brow.rotation.z = -sd * 0.45;
    g.add(brow);
  });
  // やり(栓抜きの槍)
  // 2026/12/09 修正(夜間監査): 柄と穂先を1つの武器グループにし、振りのときに離れないようにする。
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2a, flatShading: true });
  const spear = new THREE.Group();
  spear.position.set(0.58, 0.35, 0.1);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6), poleMat);
  pole.position.set(0, 0.45, 0);
  spear.add(pole);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 6), tinMat);
  tip.position.set(0, 1.27, 0);
  spear.add(tip);
  g.add(spear);
  g.userData.weaponMesh = spear;
  g.userData.weaponKind = 'spear';
  // 足
  [-0.18, 0.18].forEach(lx => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.2, 6), tinMat);
    leg.position.set(lx, 0.1, 0.05);
    g.add(leg);
  });
  addExpiredStamps(g, [[0.0, 0.52, 0.44, 0.14], [-0.3, 0.7, 0.3, 0.09]]);
  return g;
}

/** 期限切れおべんとう兵: お弁当箱の体。消費期限切れ(お弁当は傷みやすい)。弱点は炭水化物(ごはん) */
function buildExpiredBentoSoldier(_opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x7a2a22, flatShading: true, roughness: 0.5 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.6, 0.75), boxMat);
  box.position.y = 0.5;
  box.castShadow = true;
  g.add(box);
  // おかず(ごはん・たまご・トマト・葉)が上にのぞく
  const riceMat = new THREE.MeshStandardMaterial({ color: 0xf6f2e6, flatShading: true, roughness: 0.9 });
  const rice = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.62), riceMat);
  rice.position.set(-0.24, 0.86, 0);
  g.add(rice);
  const riceTop = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), riceMat);
  riceTop.scale.set(1, 0.5, 1.2);
  riceTop.position.set(-0.24, 0.93, 0);
  g.add(riceTop);
  const eggMat = new THREE.MeshStandardMaterial({ color: 0xf2c94a, flatShading: true });
  const egg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.3), eggMat);
  egg.position.set(0.26, 0.86, 0.15);
  g.add(egg);
  const tomato = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc8322a, flatShading: true }));
  tomato.position.set(0.28, 0.9, -0.2);
  g.add(tomato);
  // ふたの盾
  const lidMat = new THREE.MeshStandardMaterial({ color: 0x5a1f1a, flatShading: true, roughness: 0.5 });
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.5), lidMat);
  lid.position.set(-0.62, 0.7, 0.1);
  lid.rotation.z = 0.15;
  g.add(lid);
  // 顔(箱の前面)
  addMoldyEyes(g, 0.58, 0.39, 0.22, 0.09);
  const browMat = new THREE.MeshStandardMaterial({ color: 0x222222, flatShading: true });
  [-1, 1].forEach(sd => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.04, 0.04), browMat);
    brow.position.set(sd * 0.22, 0.74, 0.4);
    brow.rotation.z = -sd * 0.45;
    g.add(brow);
  });
  // はしの槍
  const chopMat = new THREE.MeshStandardMaterial({ color: 0xd9b46a, flatShading: true });
  [-0.025, 0.025].forEach(cx => {
    const chop = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.012, 1.5, 5), chopMat);
    chop.position.set(0.62 + cx, 0.85, 0.12);
    chop.rotation.z = -0.1;
    g.add(chop);
  });
  // 傷みの黄緑のしみ
  const spoilMat = new THREE.MeshStandardMaterial({ color: 0x9aaa3a, flatShading: true, roughness: 1 });
  [[0.0, 0.84, 0.3, 0.07], [-0.3, 0.9, -0.2, 0.06], [0.4, 0.5, 0.39, 0.08]].forEach(([x, y, z, r]) => {
    const sp = new THREE.Mesh(new THREE.SphereGeometry(r!, 7, 6), spoilMat);
    sp.scale.set(1.2, 0.6, 1);
    sp.position.set(x!, y!, z!);
    g.add(sp);
  });
  // 足
  [-0.28, 0.28].forEach(lx => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.22, 6), boxMat);
    leg.position.set(lx, 0.11, 0.05);
    g.add(leg);
  });
  addExpiredStamps(g, [[0.0, 0.4, 0.39, 0.13]]);
  return g;
}

/** 期限切れ卵兵: たまごの体に、ひび割れとかけらのヘルメット。賞味期限切れ(加熱すれば食べられる場合もあるが、目安を過ぎている)。弱点はたんぱく質 */
function buildExpiredEggGuard(_opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xf3e2c4, flatShading: true, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 12), shellMat);
  body.scale.set(0.85, 1.15, 0.85);
  body.position.y = 0.66;
  body.castShadow = true;
  g.add(body);
  // ひび割れ(ギザギザの線)
  const crackMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, flatShading: true });
  [[-0.12, 0.98, 0.34, 0.5], [0.0, 0.92, 0.36, -0.7], [0.12, 0.86, 0.36, 0.6], [0.0, 0.8, 0.37, -0.6]].forEach(([x, y, z, rz]) => {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.025), crackMat);
    c.position.set(x!, y!, z!);
    c.rotation.z = rz!;
    g.add(c);
  });
  // からのかけらのヘルメット
  const capMat = new THREE.MeshStandardMaterial({ color: 0xe8d4b0, flatShading: true, roughness: 0.9 });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
  cap.position.y = 1.12;
  g.add(cap);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 4), capMat);
    tooth.position.set(Math.cos(a) * 0.3, 1.1, Math.sin(a) * 0.3);
    tooth.rotation.x = Math.PI;
    g.add(tooth);
  }
  addMoldyEyes(g, 0.72, 0.34, 0.16, 0.09);
  const browMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, flatShading: true });
  [-1, 1].forEach(sd => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.04), browMat);
    brow.position.set(sd * 0.16, 0.88, 0.36);
    brow.rotation.z = -sd * 0.45;
    g.add(brow);
  });
  // たまごの黄身の盾
  const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf2b630, flatShading: true }));
  yolk.scale.set(1, 1, 0.45);
  yolk.position.set(-0.52, 0.6, 0.15);
  g.add(yolk);
  const white = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfaf6ee, flatShading: true }));
  white.scale.set(1, 1, 0.3);
  white.position.set(-0.52, 0.6, 0.1);
  g.add(white);
  // 足
  [-0.17, 0.17].forEach(lx => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.2, 6), shellMat);
    leg.position.set(lx, 0.1, 0.05);
    g.add(leg);
  });
  addExpiredStamps(g, [[0.12, 0.5, 0.38, 0.1]]);
  return g;
}

/** たな卸し大佐: 倉庫の主(ボス)。ダンボール箱の体に軍帽。期限を見ずに、しまいこんだ大佐 */
function buildInventoryColonel(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({ color: 0xb98b5a, flatShading: true, roughness: 0.9 });
  const darkBoxMat = new THREE.MeshStandardMaterial({ color: 0x9a6f42, flatShading: true, roughness: 0.9 });
  // 体(大きなダンボール箱)とガムテープ
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.4, 1.1), boxMat);
  body.position.y = 0.85;
  body.castShadow = true;
  g.add(body);
  const tape = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 1.12), new THREE.MeshStandardMaterial({ color: 0xd8c08a, flatShading: true }));
  tape.position.set(0, 1.56, 0);
  g.add(tape);
  // 頭(小さめの箱)
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.7, 0.8), darkBoxMat);
  head.position.y = 1.9;
  g.add(head);
  // めがね
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x202020, flatShading: true, metalness: 0.5 });
  [-0.24, 0.24].forEach(gx => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 6, 14), glassMat);
    ring.position.set(gx, 1.95, 0.42);
    g.add(ring);
    const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a2a2a : 0xffc94d }); // 敵ボスの目は金色(2026/12/16委任判断)
    eyeMat.userData = { preserveBossEyeColor: !opts.ally };
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), eyeMat);
    eye.position.set(gx, 1.95, 0.44);
    g.add(eye);
  });
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.03), glassMat);
  bridge.position.set(0, 1.97, 0.42);
  g.add(bridge);
  // まゆとひげ
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, flatShading: true });
  [-1, 1].forEach(sd => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.05), hairMat);
    brow.position.set(sd * 0.24, 2.18, 0.42);
    brow.rotation.z = -sd * 0.4;
    g.add(brow);
    const mus = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.34, 5), hairMat);
    mus.position.set(sd * 0.18, 1.72, 0.42);
    mus.rotation.z = sd * (Math.PI / 2 + 0.2);
    g.add(mus);
  });
  // 軍帽
  const capMat = new THREE.MeshStandardMaterial({ color: 0x4a5a3a, flatShading: true });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.28, 10), capMat);
  cap.position.y = 2.38;
  g.add(cap);
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.12, 10), capMat);
  capTop.position.y = 2.56;
  g.add(capTop);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 0.35), new THREE.MeshStandardMaterial({ color: 0x1c1c1c, flatShading: true }));
  visor.position.set(0, 2.28, 0.58);
  g.add(visor);
  const badge = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd9b84a, flatShading: true, metalness: 0.5 }));
  badge.position.set(0, 2.4, 0.55);
  g.add(badge);
  // 右手: クリップボード(棚卸しの帳面)
  const boardMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, flatShading: true });
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 0.6), boardMat);
  board.position.set(-1.0, 1.0, 0.3);
  g.add(board);
  const paper = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.68, 0.48), new THREE.MeshStandardMaterial({ color: 0xf6f2e6, flatShading: true }));
  paper.position.set(-0.94, 1.0, 0.3);
  g.add(paper);
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.2), new THREE.MeshStandardMaterial({ color: 0xcfd8dc, flatShading: true, metalness: 0.6 }));
  clip.position.set(-0.96, 1.4, 0.3);
  g.add(clip);
  // 左手: 「期限切れ」の大きなスタンプ
  const handleMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, flatShading: true });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.5, 8), handleMat);
  handle.position.set(1.0, 1.15, 0.35);
  g.add(handle);
  const stampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 12), new THREE.MeshStandardMaterial({ color: 0xc8322a, flatShading: true }));
  stampBase.position.set(1.0, 0.85, 0.35);
  g.add(stampBase);
  // 足(小さな箱)
  [-0.4, 0.4].forEach(lx => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.45), darkBoxMat);
    leg.position.set(lx, 0.1, 0.05);
    g.add(leg);
  });
  addExpiredStamps(g, [[0.4, 1.0, 0.56, 0.22], [-0.3, 0.55, 0.56, 0.16], [0.0, 1.35, 0.56, 0.12]]);
  g.scale.setScalar(1.0);
  return g;
}

/**
 * 梅干しの精 (保存食の達人 / 炎属性)
 * 塩と時間で長持ちする保存食の精。第1章の「塩はカビを抑える」とつながる。
 * 豆知識: 梅干しは塩分が高く、昔から長く保存できる。赤い色は、一緒に漬けたしその色。
 */
function buildUmeboshiSprite(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const umeMat = new THREE.MeshStandardMaterial({ color: 0xc2303a, flatShading: true, roughness: 0.75 });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), umeMat);
  body.scale.set(1.05, 0.95, 1.0);
  body.position.y = 0.5;
  body.castShadow = true;
  g.add(body);
  // しわ(深い色の線)
  const wrinkleMat = new THREE.MeshStandardMaterial({ color: 0x8a1f2a, flatShading: true });
  [[-0.2, 0.7, 0.34, 0.5], [0.22, 0.62, 0.33, -0.5], [0.0, 0.34, 0.4, 0.2], [-0.3, 0.4, 0.28, -0.4], [0.32, 0.4, 0.26, 0.4]].forEach(([x, y, z, rz]) => {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.03), wrinkleMat);
    w.position.set(x!, y!, z!);
    w.rotation.z = rz!;
    g.add(w);
  });
  // 塩の結晶(白い粒)
  const saltMat = new THREE.MeshStandardMaterial({ color: 0xf8f8f4, flatShading: true, roughness: 0.4 });
  [[-0.3, 0.8, 0.1], [0.3, 0.8, -0.05], [0.05, 0.92, 0.2], [-0.42, 0.5, -0.1], [0.42, 0.55, 0.12], [0.0, 0.12, 0.35], [-0.15, 0.85, -0.25]].forEach(([x, y, z], i) => {
    const salt = new THREE.Mesh(new THREE.BoxGeometry(0.06 + (i % 2) * 0.02, 0.06, 0.06), saltMat);
    salt.position.set(x!, y!, z!);
    salt.rotation.set(i * 0.5, i * 0.7, 0);
    g.add(salt);
  });
  // 頭の上のしその葉
  const shisoMat = new THREE.MeshStandardMaterial({ color: 0x7a2a5a, flatShading: true, roughness: 0.8 });
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), shisoMat);
  leaf.scale.set(0.85, 0.28, 0.8); // 2026/12/21 点検: 葉を縮める
  leaf.position.set(0.04, 0.92, 0);
  leaf.rotation.z = -0.25;
  g.add(leaf);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.1, 5), new THREE.MeshStandardMaterial({ color: 0x4f8a3a, flatShading: true }));
  stem.position.set(-0.05, 0.9, 0);
  g.add(stem);
  // 顔
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a2a2a : 0x2a1010 });
  [-0.14, 0.14].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
    eye.position.set(ex, 0.54, 0.38);
    g.add(eye);
  });
  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xffb0a8, flatShading: true });
  [-0.26, 0.26].forEach(cx => {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), cheekMat);
    cheek.scale.set(1, 0.7, 0.5);
    cheek.position.set(cx, 0.44, 0.34);
    g.add(cheek);
  });
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.013, 6, 12, Math.PI), eyeMat);
  smile.position.set(0, 0.44, 0.42);
  smile.rotation.z = Math.PI;
  g.add(smile);
  // 2026/12/09 変更: 丸い球状のキャラは手足なし(ユーザー指示)。内蔵の足を外した。
  return g;
}

/* =========================================================
   2026/12/04 追加: 第3章「おかし工房の市場」(ステージ103)の専用モデル。
   それまでステージ8のパン敵の流用だったのをやめ、市場専用の顔ぶれにした。
     シュークリームぼうず / キャンディツイスト … 市場の通常敵(乳製品)
     ねむたげフランスパン元帥                   … ボス。ステージ8の将軍とは別人(格上の元帥)
     マカロンの精                               … ボスを倒すと仲間になる市場の精
   豆知識(ゲーム内の学びにつなげる):
   ・シュークリームの皮は、オーブンの熱で生地の中の水分が蒸気になってふくらむ。
   ・マカロンはアーモンドの粉で作る焼き菓子。表面のひび割れ模様(ピエ)が上手に焼けた証拠。
   ・キャンディ(あめ)は砂糖を煮つめて作る。熱いうちに引っぱると空気が入って色が変わる。
========================================================= */

/** シュークリームぼうず: ふくらんだシュー皮の体に、生クリームのうずまき帽子。弱点はたんぱく質(乳製品) */
function buildChouxCreamKid(_opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const puffMat = new THREE.MeshStandardMaterial({ color: 0xd9a04e, flatShading: true, roughness: 0.75 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), puffMat);
  body.scale.set(1.05, 0.88, 1.0);
  body.position.y = 0.48;
  body.castShadow = true;
  g.add(body);
  // シュー皮の焼き色の濃淡(上面のこんがり部分)
  const bakedMat = new THREE.MeshStandardMaterial({ color: 0xb57e2e, flatShading: true, roughness: 0.8 });
  const baked = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.6), bakedMat);
  baked.scale.set(1.05, 0.7, 1.0);
  baked.position.y = 0.56;
  g.add(baked);
  // 生クリームのうずまき(小さい球を積んで絞り出し風に)
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff6e8, flatShading: true, roughness: 0.55 });
  [[0.2, 0.86, 0.16], [0.13, 0.99, 0.11], [0.06, 1.1, 0.07]].forEach(([r, y, _], i) => {
    const swirl = new THREE.Mesh(new THREE.SphereGeometry(r!, 9, 7), creamMat);
    swirl.scale.y = 0.75;
    swirl.position.set(i * 0.02, y!, 0);
    g.add(swirl);
  });
  const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), new THREE.MeshStandardMaterial({ color: 0xd23434, flatShading: true, roughness: 0.35 }));
  cherry.position.set(0.06, 1.16, 0);
  g.add(cherry);
  addMoldyEyes(g, 0.52, 0.4, 0.16, 0.085);
  // 口(小さな「お」の字)
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 6, 12), new THREE.MeshBasicMaterial({ color: 0x5a3010 }));
  mouth.position.set(0, 0.38, 0.44);
  g.add(mouth);
  // ほっぺ
  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xffc0a0, flatShading: true });
  [-0.28, 0.28].forEach(cx => {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), cheekMat);
    cheek.scale.set(1, 0.7, 0.5);
    cheek.position.set(cx, 0.42, 0.36);
    g.add(cheek);
  });
  // 2026/12/09 変更: 丸い球状のキャラは手足なし(ユーザー指示)。内蔵の足を外した。
  return g;
}

/** キャンディツイスト: ねじれたあめの体。両端はキャンディの包み紙結び。弱点はたんぱく質(乳製品) */
function buildCandyTwist(_opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const candyMat = new THREE.MeshStandardMaterial({ color: 0xe8483f, flatShading: true, roughness: 0.35 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfff2f2, flatShading: true, roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.78, 10), candyMat);
  body.position.y = 0.55;
  body.castShadow = true;
  g.add(body);
  // ねじれ模様(白い帯をらせん状に巻く)
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.07, 0.56), stripeMat);
    seg.position.y = 0.22 + t * 0.66;
    seg.rotation.y = t * Math.PI * 1.6;
    seg.scale.set(1, 1, 0.32);
    g.add(seg);
  }
  // 包み紙の結び(上下の三角)
  [[0.99, 0], [-0.99, Math.PI]].forEach(([y, flip]) => {
    [-0.14, 0.14].forEach(off => {
      const tie = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 4), stripeMat);
      tie.position.set(off, 0.55 + y! * 0.5, 0);
      tie.rotation.z = (off > 0 ? -0.5 : 0.5) + (flip as number);
      g.add(tie);
    });
  });
  addMoldyEyes(g, 0.62, 0.24, 0.12, 0.07);
  // 口(にっこり)
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 12, Math.PI), new THREE.MeshBasicMaterial({ color: 0x5a1010 }));
  smile.position.set(0, 0.5, 0.26);
  smile.rotation.z = Math.PI;
  g.add(smile);
  // 足
  [-0.13, 0.13].forEach(lx => {
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), candyMat);
    foot.scale.set(1, 0.6, 1.25);
    foot.position.set(lx, 0.05, 0.06);
    g.add(foot);
  });
  return g;
}

/** ねむたげフランスパン元帥: ステージ8の将軍の上官。紫のたすきと勲章が格の違い。いつも眠そう。
 *  弱点はミネラル(パン)。必殺は将軍の「眠り」と違い、香りで守りをふやけさせる防御ダウン */
function buildSleepyBaguetteMarshal(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const doughMat = new THREE.MeshStandardMaterial({ color: 0xb57e33, flatShading: true, roughness: 0.78 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.7, 12), doughMat);
  body.rotation.z = Math.PI / 2;
  body.position.y = 0.72;
  body.castShadow = true;
  g.add(body);
  [-0.85, 0.85].forEach(x => {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), doughMat);
    cap.position.set(x, 0.72, 0);
    g.add(cap);
  });
  // クープ(切れ込み)は将軍より深く多めに
  const cutMat = new THREE.MeshStandardMaterial({ color: 0x6e4218, flatShading: true, roughness: 0.5 });
  for (let i = -4; i <= 4; i++) {
    const cut = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.035, 0.18), cutMat);
    cut.position.set(i * 0.18, 1.05, 0.03);
    cut.rotation.y = 0.5;
    cut.rotation.x = -0.15;
    g.add(cut);
  }
  // 大きな肩章(元帥の格)
  const epauletMat = new THREE.MeshStandardMaterial({ color: 0xffd85a, flatShading: true, roughness: 0.35, metalness: 0.3 });
  [-0.8, 0.8].forEach(x => {
    const epaulet = new THREE.Mesh(new THREE.SphereGeometry(0.19, 9, 8), epauletMat);
    epaulet.scale.y = 0.75;
    epaulet.position.set(x, 1.02, 0);
    g.add(epaulet);
  });
  // 紫のたすき(斜めがけ)
  const sashMat = new THREE.MeshStandardMaterial({ color: 0x7a3fa0, flatShading: true, roughness: 0.6 });
  const sash = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.78), sashMat);
  sash.position.set(0.28, 0.72, 0.3);
  sash.rotation.y = 0.65;
  sash.rotation.x = 0.1;
  g.add(sash);
  // 勲章3つ
  const medalMat = new THREE.MeshStandardMaterial({ color: 0xffe98a, flatShading: true, roughness: 0.3, metalness: 0.5 });
  [[0.05, 0.6, 0.36], [0.28, 0.52, 0.35], [0.5, 0.62, 0.33]].forEach(([x, y, z]) => {
    const medal = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 10), medalMat);
    medal.rotation.x = Math.PI / 2 - 0.25;
    medal.position.set(x!, y!, z!);
    g.add(medal);
  });
  // 大あくびの口(将軍よりさらに大きく)
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x331106 });
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 10), mouthMat);
  mouth.scale.set(1, 1.35, 0.7);
  mouth.position.set(0.68, 0.6, 0.27);
  g.add(mouth);
  const tongueMat = new THREE.MeshStandardMaterial({ color: 0xd85a6a, flatShading: true });
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), tongueMat);
  tongue.scale.set(1, 0.5, 0.8);
  tongue.position.set(0.68, 0.45, 0.32);
  g.add(tongue);
  // 眠そうな目(半分閉じた細い線。将軍と違い、たれ下がっている)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x4a2c10 : 0x2a1a08 });
  [0.42, 0.58].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.022, 0.02), eyeMat);
    eye.position.set(ex, 0.92, 0.31);
    eye.rotation.z = -0.25;
    g.add(eye);
  });
  // 「Zzz」の泡(眠気のしるし)
  const zMat = new THREE.MeshBasicMaterial({ color: 0xbfe3ff, transparent: true, opacity: 0.55 });
  [[0.85, 1.15, 0.15, 0.05], [0.98, 1.32, 0.1, 0.075], [1.12, 1.52, 0.05, 0.1]].forEach(([x, y, z, r]) => {
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(r!, 7, 6), zMat);
    bubble.position.set(x!, y!, z!);
    g.add(bubble);
  });
  return g;
}

/** マカロンの精: 市場の屋台育ちの精。ピンクの殻(ピエつき)とクリーム。仲間加入用。弱点はたんぱく質(乳製品) */
function buildMacaronSprite(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xf28bb4, flatShading: true, roughness: 0.55 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff6ec, flatShading: true, roughness: 0.6 });
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), shellMat);
  top.scale.set(1, 0.55, 1);
  top.position.y = 0.78;
  top.castShadow = true;
  g.add(top);
  const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), shellMat);
  bottom.scale.set(1, 0.55, 1);
  bottom.position.y = 0.34;
  g.add(bottom);
  const cream = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.16, 12), creamMat);
  cream.position.y = 0.56;
  g.add(cream);
  // ピエ(殻のふちのひび割れ模様。小さな粒をぐるりと)
  const pieMat = new THREE.MeshStandardMaterial({ color: 0xe2739c, flatShading: true, roughness: 0.7 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const pie = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), pieMat);
    pie.position.set(Math.cos(a) * 0.38, 0.66, Math.sin(a) * 0.38);
    g.add(pie);
  }
  addMoldyEyes(g, 0.56, 0.3, 0.14, 0.075, opts.ally ? 0x2a2a2a : 0x40202a);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.013, 6, 12, Math.PI), new THREE.MeshBasicMaterial({ color: 0x7a2040 }));
  smile.position.set(0, 0.47, 0.34);
  smile.rotation.z = Math.PI;
  g.add(smile);
  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xffc4d8, flatShading: true });
  [-0.25, 0.25].forEach(cx => {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), cheekMat);
    cheek.scale.set(1, 0.7, 0.5);
    cheek.position.set(cx, 0.47, 0.27);
    g.add(cheek);
  });
  // 頭の上に金色の星(市場の看板娘のしるし)
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshStandardMaterial({ color: 0xffd85a, flatShading: true, roughness: 0.3, metalness: 0.4 }));
  star.position.y = 1.06;
  star.rotation.y = Math.PI / 4;
  g.add(star);
  // 2026/12/09 変更: 丸い球状のキャラは手足なし(ユーザー指示)。内蔵の足を外した。
  return g;
}

/* =========================================================
   2026/12/04 追加: 第4章「星くず宇宙ステーション」(ステージ104)の専用モデル。
   それまでボスがステージ6のうに大王の流用だったのをやめ、専用ボスを新設した。
     冷凍庫の番人   … ボス。ステーションの冷凍庫を守る氷の番人
     シャーベットの精 … ボスを倒すと仲間になる冷たい精
   豆知識(ゲーム内の学びにつなげる):
   ・冷凍すると、食べ物の中の細菌やカビは増えにくくなる(止まるだけで、死ぬわけではない)。
   ・冷凍庫の霜は、空気中の水分が冷えて固まったもの。霜が多いと冷えにくくなる。
   ・シャーベットは果汁などを凍らせてかき混ぜて作る。氷の粒が細かいほどなめらか。
========================================================= */

/** 冷凍庫の番人: 冷蔵庫のような四角い体に、霜の冠とつらら。窓の中に冷凍食材が見える。弱点はたんぱく質(乳製品) */
function buildFreezerGuardian(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xa8c8d8, flatShading: true, roughness: 0.35, metalness: 0.35 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.5, 0.8), bodyMat);
  body.position.y = 0.95;
  body.castShadow = true;
  g.add(body);
  // ドアのすき間(横の線)と取っ手
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x5a7a8c, flatShading: true, roughness: 0.5 });
  const seam = new THREE.Mesh(new THREE.BoxGeometry(1.17, 0.04, 0.82), seamMat);
  seam.position.y = 1.28;
  g.add(seam);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.06), seamMat);
  handle.position.set(0.48, 1.0, 0.43);
  g.add(handle);
  // 冷凍庫の窓(半透明のパネルの奥に、凍った食材の色玉)
  const windowMat = new THREE.MeshStandardMaterial({ color: 0xd8f2ff, flatShading: true, roughness: 0.15, transparent: true, opacity: 0.55 });
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.04), windowMat);
  win.position.set(-0.18, 1.45, 0.41);
  g.add(win);
  [[0xf28b3c, -0.36, 1.5], [0x7ac74f, -0.18, 1.38], [0xe8483f, 0.0, 1.52]].forEach(([c, x, y]) => {
    const food = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 7), new THREE.MeshStandardMaterial({ color: c as number, flatShading: true, roughness: 0.5 }));
    food.position.set(x as number, y as number, 0.36);
    g.add(food);
  });
  // 霜の冠(頭の上のギザギザの霜)
  const frostMat = new THREE.MeshStandardMaterial({ color: 0xf4fbff, flatShading: true, roughness: 0.9 });
  [[-0.4, 0.16], [-0.13, 0.24], [0.14, 0.2], [0.4, 0.15]].forEach(([x, h]) => {
    const frost = new THREE.Mesh(new THREE.ConeGeometry(0.13, h! * 2, 5), frostMat);
    frost.position.set(x!, 1.7 + h!, 0);
    g.add(frost);
  });
  // ひさしから垂れるつらら
  [[-0.5, 0.3], [-0.25, 0.2], [0.3, 0.26], [0.52, 0.18]].forEach(([x, len]) => {
    const icicle = new THREE.Mesh(new THREE.ConeGeometry(0.045, len!, 5), frostMat);
    icicle.rotation.x = Math.PI;
    icicle.position.set(x!, 1.68 - len! / 2, 0.38);
    g.add(icicle);
  });
  // 目(氷色。怒っても赤くはしない)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a4a5a : 0x9fe8ff });
  [-0.2, 0.2].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.05, 0.03), eyeMat);
    eye.position.set(ex - 0.0, 1.02, 0.41);
    eye.rotation.z = ex > 0 ? -0.18 : 0.18;
    g.add(eye);
  });
  // 口(冷気のもれる格子)
  [-0.08, 0, 0.08].forEach(off => {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.14, 0.03), seamMat);
    vent.position.set(off - 0.0, 0.82, 0.41);
    g.add(vent);
  });
  // 温度計(胸のダイヤル)
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 12), new THREE.MeshStandardMaterial({ color: 0xfff6e8, flatShading: true, roughness: 0.4 }));
  dial.rotation.x = Math.PI / 2;
  dial.position.set(0.32, 0.82, 0.41);
  g.add(dial);
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.02), new THREE.MeshBasicMaterial({ color: 0x2a6ac7 }));
  needle.position.set(0.32, 0.85, 0.44);
  needle.rotation.z = -0.7;
  g.add(needle);
  // 氷の腕
  [-0.68, 0.68].forEach(ax => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.62, 7), new THREE.MeshStandardMaterial({ color: 0xcfeaf8, flatShading: true, roughness: 0.3 }));
    arm.position.set(ax, 0.85, 0.05);
    arm.rotation.z = ax > 0 ? 0.25 : -0.25;
    g.add(arm);
  });
  // 足(霜のついた台)
  [-0.3, 0.3].forEach(lx => {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.5), frostMat);
    foot.position.set(lx, 0.09, 0.05);
    g.add(foot);
  });
  return g;
}

/** シャーベットの精: ワッフルカップに3色のシャーベット。仲間加入用。弱点はたんぱく質(乳製品) */
function buildSherbetSprite(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const cupMat = new THREE.MeshStandardMaterial({ color: 0xc98d4e, flatShading: true, roughness: 0.8 });
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.2, 0.42, 10), cupMat);
  cup.position.y = 0.28;
  cup.castShadow = true;
  g.add(cup);
  // カップの格子模様(ワッフル)
  const waffleMat = new THREE.MeshStandardMaterial({ color: 0xa06a30, flatShading: true });
  [0.18, 0.3, 0.42].forEach(y => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.35 - (y - 0.18) * 0.28, 0.014, 5, 14), waffleMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    g.add(ring);
  });
  // 3色のシャーベット(いちご・メロン・レモン)
  const scoopCols = [0xf28bb4, 0x9fe08a, 0xffe98a];
  scoopCols.forEach((c, i) => {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const scoop = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.5 }));
    scoop.position.set(Math.cos(a) * 0.13, 0.56, Math.sin(a) * 0.13);
    g.add(scoop);
  });
  const topScoop = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshStandardMaterial({ color: 0xbfe3ff, flatShading: true, roughness: 0.45 }));
  topScoop.position.y = 0.74;
  g.add(topScoop);
  // 星のトッピング
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), new THREE.MeshStandardMaterial({ color: 0xffd85a, flatShading: true, roughness: 0.3, metalness: 0.4 }));
  star.position.y = 0.92;
  star.rotation.y = Math.PI / 4;
  g.add(star);
  addMoldyEyes(g, 0.3, 0.28, 0.11, 0.06, opts.ally ? 0x2a2a2a : 0x20303a);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 6, 12, Math.PI), new THREE.MeshBasicMaterial({ color: 0x5a3010 }));
  smile.position.set(0, 0.22, 0.3);
  smile.rotation.z = Math.PI;
  g.add(smile);
  // 足
  [-0.12, 0.12].forEach(lx => {
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), cupMat);
    foot.scale.set(1, 0.6, 1.25);
    foot.position.set(lx, 0.04, 0.06);
    g.add(foot);
  });
  return g;
}

/** 市場の屋台(ステージ103の小道具): カウンター+紅白のひさし+並んだ商品。当たり判定なしの飾り */
function buildMarketStallProp() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, flatShading: true, roughness: 0.85 });
  const counter = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.7, 0.6), woodMat);
  counter.position.y = 0.35;
  counter.castShadow = true;
  g.add(counter);
  // 支柱とひさし(紅白のストライプ)
  [-0.68, 0.68].forEach(px => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6), woodMat);
    pole.position.set(px, 0.75, -0.22);
    g.add(pole);
  });
  for (let i = 0; i < 5; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.85),
      new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0xe8483f : 0xfff6ec, flatShading: true, roughness: 0.7 }));
    stripe.position.set(-0.64 + i * 0.32, 1.52, 0);
    stripe.rotation.x = 0.18;
    g.add(stripe);
  }
  // 商品(カラフルな丸いお菓子を並べる)
  const goodsCols = [0xf28bb4, 0xffe98a, 0x9fe08a, 0xbfe3ff, 0xf2a65a];
  goodsCols.forEach((c, i) => {
    const good = new THREE.Mesh(new THREE.SphereGeometry(0.11, 9, 7), new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.5 }));
    good.position.set(-0.55 + i * 0.28, 0.78, 0.12);
    g.add(good);
  });
  // 看板(星マーク)
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.04), new THREE.MeshStandardMaterial({ color: 0xfff2c8, flatShading: true, roughness: 0.8 }));
  board.position.set(0, 1.28, 0.34);
  g.add(board);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshStandardMaterial({ color: 0xffb020, flatShading: true, roughness: 0.35, metalness: 0.3 }));
  star.position.set(0, 1.28, 0.38);
  star.rotation.y = Math.PI / 4;
  g.add(star);
  return g;
}

/** 星くずカプセル(ステージ104の小道具): 重力の渦の上に浮かぶ補給カプセル。開けると中身がもらえる */
function buildStarCapsuleProp() {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xd8e4ee, flatShading: true, roughness: 0.3, metalness: 0.45 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.55, 12), shellMat);
  body.castShadow = true;
  g.add(body);
  [-0.28, 0.28].forEach(y => {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), shellMat);
    cap.scale.y = 0.6;
    cap.position.y = y;
    g.add(cap);
  });
  // 光るコア(星くずのエネルギー)
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16),
    new THREE.MeshStandardMaterial({ color: 0xffe98a, emissive: 0xffc93c, emissiveIntensity: 0.9, flatShading: true, roughness: 0.3 }));
  g.add(core);
  g.userData.core = core;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.03, 6, 16), new THREE.MeshStandardMaterial({ color: 0x5ab0e8, flatShading: true, roughness: 0.4 }));
  band.rotation.x = Math.PI / 2;
  g.add(band);
  g.userData.band = band;
  return g;
}

/* =========================================================
   Mint素材4点の新種(idx 83〜86) 2026/12/14 追加
   本体は Mint 無料GLB(CC0、models-mint-monsters.ts が差し替える)。
   ここは読み込みが間に合わない・失敗したときの手組みフォールバック。
   丸い球状キャラのため手足は付けない。
========================================================= */
function buildMintFallback(bodyColor: number, accentColor: number, opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12),
    new THREE.MeshStandardMaterial({ color: bodyColor, flatShading: true, roughness: 0.6 }));
  body.scale.set(1, 1.08, 0.92);
  body.position.y = 0.55;
  body.castShadow = true;
  g.add(body);
  // 2026/12/20: 大きな鼻色の楕円に見えていたため、小さなおなかの模様にする
  const accent = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10),
    new THREE.MeshStandardMaterial({ color: accentColor, flatShading: true, roughness: 0.55 }));
  accent.scale.set(1.15, 0.75, 0.35);
  accent.position.set(0, 0.33, 0.38);
  g.add(accent);
  addMoldyEyes(g, 0.72, 0.4, 0.16, 0.075, opts.ally ? 0x2a2a2a : 0x40202a);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 12, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x7a4322 }));
  smile.position.set(0, 0.58, 0.43);
  smile.rotation.z = Math.PI;
  g.add(smile);
  // 2026/12/14 夜間点検: GLB版(models-mint-monsters.ts)はダミー手足を登録して
  // 自動追加を防いでいたが、フォールバックには無く、丸い体に手足が後付けされていた。
  const dummy = () => { const o = new THREE.Group(); g.add(o); return o; };
  g.userData.armL = dummy();
  g.userData.armR = dummy();
  g.userData.legL = dummy();
  g.userData.legR = dummy();
  return g;
}
/** ゆでたまご兄弟: 白身の体に黄身のおなか */
function buildMintEggBoy(opts: { ally?: boolean } = {}) { return buildMintFallback(0xfffaf0, 0xf2b83a, opts); }
/** チーズケーキの精: クリーム色の体にいちご色のアクセント */
function buildMintCheesecakeSprite(opts: { ally?: boolean } = {}) { return buildMintFallback(0xf7e3ae, 0xe84a5f, opts); }
/** バタークロワッサンぼうや: 焼き色の体にバター色のアクセント */
function buildMintCroissantBoy(opts: { ally?: boolean } = {}) { return buildMintFallback(0xd9903f, 0xffe28a, opts); }
/** アボカドの精: 緑の体に種色のアクセント */
function buildMintAvocadoSprite(opts: { ally?: boolean } = {}) { return buildMintFallback(0x7ab648, 0x8a5a2e, opts); }

/* =========================================================
   GLB素材6点の新種(idx 87〜89) 2026/12/17 追加
   本体は持ち込みGLB(models-food-glb.ts が差し替える)。
   ここは読み込みが間に合わない・失敗したときの手組みフォールバック。
========================================================= */
/** かがみもちさま: 白い餅の体に橙のアクセント */
function buildKagamiMochiSama(opts: { ally?: boolean } = {}) { return buildMintFallback(0xfffaf0, 0xf28c28, opts); }
/** えびにぎり坊や: シャリ色の体にえび色のアクセント */
function buildEbiNigiriBoy(opts: { ally?: boolean } = {}) { return buildMintFallback(0xfff6e8, 0xf2784a, opts); }
/** たまごにぎり坊や: シャリ色の体に玉子色のアクセント */
function buildTamagoNigiriBoy(opts: { ally?: boolean } = {}) { return buildMintFallback(0xfff6e8, 0xffc93c, opts); }

/* =========================================================
   Sketchfab CC BY 4.0 素材の新種(idx 98〜101) 2026/12/19 追加
   本体は持ち込みGLB(models-food-glb.ts が差し替える)。
   ここは読み込みが間に合わない・失敗したときの手組みフォールバック。
========================================================= */
/** しゃりしゃりスイカバー: 赤い果肉色の体に緑の皮アクセント */
function buildSuikabarSprite(opts: { ally?: boolean } = {}) { return buildMintFallback(0xff5a6e, 0x2ea84e, opts); }
/** 抹茶アイス侍: 抹茶色の体にコーン色のアクセント */
function buildMatchaIceSprite(opts: { ally?: boolean } = {}) { return buildMintFallback(0x8fbf5a, 0xd99a4e, opts); }
/** どら焼き職人: 焼き色の体にあんこ色のアクセント */
function buildDorayakiBoy(opts: { ally?: boolean } = {}) { return buildMintFallback(0xe8a34e, 0x6b3a2a, opts); }
/** ふわふわカステラ: 黄色い生地色の体に焼き色のアクセント */
function buildCastellaBoy(opts: { ally?: boolean } = {}) { return buildMintFallback(0xf2d492, 0xc97a3a, opts); }

/* =========================================================
   Sketchfab CC BY 4.0 素材の新種(idx 102〜105) 2026/12/19 追加
   本体は持ち込みGLB(models-food-glb.ts / models-food-monsters.ts が差し替える)。
   ここは読み込みが間に合わない・失敗したときの手組みフォールバック。
========================================================= */
/** ぷちぷちとうもろこし: 黄色い体に緑の皮アクセント */
function buildCornBoy(opts: { ally?: boolean } = {}) { return buildMintFallback(0xf7c948, 0x4a9a3a, opts); }
/** もりもりブロッコリー: 緑の体に濃緑アクセント */
function buildBroccoliBoy(opts: { ally?: boolean } = {}) { return buildMintFallback(0x3f9e4d, 0x1e5a2a, opts); }
/** ねこバナナ: バナナ色の体に茶色アクセント */
function buildCatBanana(opts: { ally?: boolean } = {}) { return buildMintFallback(0xf2b544, 0x8a5a2e, opts); }
/** にんじんナイト: にんじん色の体に葉の緑アクセント */
function buildCarrotKnight(opts: { ally?: boolean } = {}) { return buildMintFallback(0xe87a2a, 0x3f9e4d, opts); }

/* =========================================================
   ライブラリ素材ボス8体(idx 90〜97) 2026/12/19 追加
   本体は CC BY 4.0 素材GLB(models-food-monsters.ts が差し替える)。
   ここは読み込みが間に合わない・失敗したときの手組みフォールバック。
   丸い体に手足は付けない(buildMintFallback のダミー手足で自動追加を防ぐ)。
========================================================= */
function buildGingerbreadGeneral(opts: { ally?: boolean } = {}) { return buildMintFallback(0x7a4a22, 0xf2e3c8, opts); }
function buildSquidBoss(opts: { ally?: boolean } = {}) { return buildMintFallback(0xf2c8d0, 0xe87a9a, opts); }
function buildKrakenKing(opts: { ally?: boolean } = {}) { return buildMintFallback(0xc22a2a, 0x2a7ac8, opts); }
function buildTacoFighter(opts: { ally?: boolean } = {}) { return buildMintFallback(0xe8c86a, 0x4a9a3a, opts); }
function buildArepaFighter(opts: { ally?: boolean } = {}) { return buildMintFallback(0xf2d492, 0xd63a2a, opts); }
function buildHamburguerFighter(opts: { ally?: boolean } = {}) { return buildMintFallback(0xe0a85a, 0x7a4526, opts); }
function buildPumpkinKnight(opts: { ally?: boolean } = {}) { return buildMintFallback(0xe87a1a, 0x3a5a8a, opts); }
function buildCottonCandyGhost(opts: { ally?: boolean } = {}) { return buildMintFallback(0xfffaf0, 0xf2a8c8, opts); }
