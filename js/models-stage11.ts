/* =========================================================
   models-stage11.js — ステージ11(？？？)専用モンスター
   2026/08/12 追加: 真の最終ボスに専用デザインを与えるため新設。
   これまで「大福おばけ(idx6)の土台+色違い」で間に合わせていたが、
   「おにぎりロード」という固有の姿を持たせることになった。
   2026/08/12 改修: 参考画像(黒い吊り眉+白い髭+金の兜+巨大な四角い金槌を
   構える筋骨隆々の巨躯)に寄せて全面リニューアル。海苔の帯を"燃え上がる
   ように逆立つ房飾り"にして髪(たてがみ)に見立て、白いひげを追加、
   腕は上腕・前腕の2段構成で筋肉質に、得物はしゃもじ型から金の格子模様
   入りの四角い巨大槌に変更した。
========================================================= */

/**
 * おにぎりロード (ステージ11ボス。闇属性。真の最終決戦を飾る王)
 * 丸みを帯びた三角形の本体(白米)+下段を巻く海苔帯という、
 * おにぎりらしさを保ったまま、逆立つ海苔のたてがみ・白いひげ・
 * 金の兜・頂上の梅干し(宝玉)・金格子の巨大な槌で「王」の貫禄を出す。
 */
function buildOnigiriLord(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe0b23a, flatShading: true, metalness: 0.5, roughness: 0.28 });

  // 本体(白米。丸みを帯びた三角柱。肩幅を張らせて筋骨隆々な印象に)
  const riceMat = new THREE.MeshStandardMaterial({ color: 0xf0ead8, flatShading: true, roughness: 0.72 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.0, 1.65, 3, 1), riceMat);
  body.position.y = 1.05;
  // 2026/12/03 修正(du): 3面の三角柱はそのままだと正面が縦の「角」になる。
  // 60°回すと平らな面が正面(z=0.5*r)になり、顔のパーツが面に載る。
  body.rotation.y = Math.PI / 3;
  body.castShadow = true;
  g.add(body);
  // 胸まわりの筋肉の張り(左右に丸みを追加)
  [-0.42, 0.42].forEach(x => {
    const pec = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), riceMat);
    pec.position.set(x, 1.42, 0.6);
    pec.scale.set(1, 0.8, 0.7);
    g.add(pec);
  });

  // 米粒の質感(白いつぶつぶを点在させる)
  // 2026/12/03 修正(du): 正面の平らな面(z=0.5*r(y))に載せる。r(y)=1.0+(y-0.225)/1.65*0.12。
  // 顔の中心(目・口・ひげ)を避け、面の左右の端に2列で並べる。
  const grainMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.9 });
  for (let i = 0; i < 10; i++) {
    const grain = new THREE.Mesh(new THREE.SphereGeometry(0.045, 5, 5), grainMat);
    const gx = (i % 2 === 0 ? -0.55 : 0.55);
    const gy = 0.65 + Math.floor(i / 2) * 0.28;
    const gr = 1.0 + (gy - 0.225) / 1.65 * 0.12;
    grain.position.set(gx, gy, 0.5 * gr + 0.03);
    g.add(grain);
  }

  // 海苔帯(下段を巻く黒い帯、腰まわりの防具のように)
  const noriMat = new THREE.MeshStandardMaterial({ color: 0x12190f, flatShading: true, roughness: 0.9 });
  const nori = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.2, 0.6, 3, 1), noriMat);
  nori.position.y = 0.5;
  nori.rotation.y = Math.PI / 3; // 本体と同じ向きに回す(平らな面を正面に)
  g.add(nori);
  const noriShine = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.21, 0.08, 3, 1),
    new THREE.MeshStandardMaterial({ color: 0x2a3a22, flatShading: true, roughness: 0.4, metalness: 0.2 }));
  noriShine.position.y = 0.78;
  noriShine.rotation.y = Math.PI / 3;
  g.add(noriShine);
  const noriBeltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 0.1), goldMat);
  noriBeltBuckle.position.set(0, 0.55, 0.62); // 2026/12/03 修正(du): 海苔帯の正面(z=0.5*r=0.59)の前に出す
  g.add(noriBeltBuckle);

  // 逆立つ海苔のたてがみ(参考画像の白い燃えるようなマネを、海苔の炎状シルエットに翻案)
  const maneMat = new THREE.MeshStandardMaterial({ color: 0x0d150a, flatShading: true, side: THREE.DoubleSide });
  for (let i = -3; i <= 3; i++) {
    const h = 0.55 + (3 - Math.abs(i)) * 0.14;
    const strip = new THREE.Mesh(new THREE.ConeGeometry(0.09, h, 4), maneMat);
    const ang = i * 0.22;
    strip.position.set(Math.sin(ang) * 0.42, 1.95 + h / 2 - 0.1, -0.15 - Math.abs(i) * 0.02);
    strip.rotation.z = -ang * 0.6;
    strip.rotation.x = -0.25;
    g.add(strip);
  }

  // 白いひげ(参考画像のふさふさの白ひげを再現。あごの下に垂らす)
  const beardMat = new THREE.MeshStandardMaterial({ color: 0xf5f0e0, flatShading: true });
  for (let i = -2; i <= 2; i++) {
    const strand = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.4 - Math.abs(i) * 0.05, 5), beardMat);
    strand.position.set(i * 0.11, 0.95 - Math.abs(i) * 0.05, 0.56); // 2026/12/03 修正(du): 正面(y=0.95の面z=0.53)の前に出す
    strand.rotation.x = Math.PI + 0.15;
    g.add(strand);
  }

  // 王冠がわりの梅干し(頂上の赤い宝玉)
  const umeMat = new THREE.MeshStandardMaterial({ color: 0xc21f3f, flatShading: true, roughness: 0.35 });
  const ume = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), umeMat);
  ume.position.y = 2.15;
  g.add(ume);
  const umeHl = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffb3c0 }));
  umeHl.position.set(0.09, 2.21, 0.13);
  g.add(umeHl);

  // 金の兜(額当て+左右の突起。参考画像の金色ヘッドギアを翻案)
  // 2026/12/03 修正(du): Rを体の半径(1.11)に合わせ、三角の帯の頂点を体の頂点にそろえる
  // (rotation.z=π/6で、帯の3つの頂点が体の3つの頂点と同じ角度になる)。
  const band = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.06, 8, 3), goldMat);
  band.rotation.set(Math.PI / 2, 0, Math.PI / 6);
  band.position.y = 1.72;
  g.add(band);
  [-0.34, 0.34].forEach(x => {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.32, 6), goldMat);
    horn.position.set(x, 1.98, -0.05);
    horn.rotation.z = x > 0 ? -0.4 : 0.4;
    g.add(horn);
  });

  // 太く黒い吊り眉(参考画像の激しい怒り顔を再現)
  const browMat = new THREE.MeshStandardMaterial({ color: 0x1a1208, flatShading: true });
  [-0.26, 0.26].forEach(x => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.09, 0.08), browMat);
    brow.position.set(x, 1.52, 0.58); // 2026/12/03 修正(du): 正面(y=1.52の面z=0.55)の前に出す
    brow.rotation.z = x > 0 ? -0.5 : 0.5;
    g.add(brow);
  });

  // 目 (2026/08/04パターン踏襲: なかまになったら落ち着いた色にする。2026/12/03 決定: 味方は黒 0x2a2a2a、敵は赤のまま)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a2a2a : 0xff3a1a });
  [-0.22, 0.22].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), eyeMat);
    eye.position.set(ex, 1.38, 0.6); // 2026/12/03 修正(du): 正面(y=1.38の面z=0.54)の前に出す
    g.add(eye);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hl.position.set(ex + 0.03, 1.41, 0.67);
    g.add(hl);
  });

  // 牙をむいた口(激怒の表情)
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x3a1008 });
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.06), mouthMat);
  mouth.position.set(0, 1.15, 0.57); // 2026/12/03 修正(du): 正面(y=1.15の面z=0.53)の前に出す
  g.add(mouth);
  const fangMat = new THREE.MeshStandardMaterial({ color: 0xfffbe8, flatShading: true });
  [-0.11, 0.11].forEach(x => {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.1, 5), fangMat);
    fang.position.set(x, 1.09, 0.6);
    fang.rotation.x = Math.PI;
    g.add(fang);
  });

  // 太い筋肉質の両腕(上腕+前腕の2段構成、参考画像のマッシブな腕を再現)+ 金の肩当て・腕輪
  const armMat = new THREE.MeshStandardMaterial({ color: 0xf0ead8, flatShading: true, roughness: 0.72 });
  [-1, 1].forEach(side => {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 10), goldMat);
    shoulder.position.set(side * 0.92, 1.62, 0.15);
    g.add(shoulder);
    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.24, 0.62, 8), armMat);
    upperArm.position.set(side * 1.15, 1.25, 0.1);
    upperArm.rotation.z = side * 0.4;
    g.add(upperArm);
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), armMat);
    elbow.position.set(side * 1.42, 0.92, 0.2);
    g.add(elbow);
    const foreArm = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.55, 8), armMat);
    foreArm.position.set(side * 1.55, 0.62, 0.32);
    foreArm.rotation.z = side * 0.25;
    foreArm.rotation.x = -0.3;
    g.add(foreArm);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), armMat);
    fist.position.set(side * 1.68, 0.32, 0.5);
    g.add(fist);
    const gaunt = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.05, 6, 12), goldMat);
    gaunt.position.set(side * 1.62, 0.46, 0.44);
    gaunt.rotation.y = Math.PI / 2;
    g.add(gaunt);
  });

  // 太くて短い脚
  const legMat = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, flatShading: true, roughness: 0.8 });
  [-0.4, 0.4].forEach(x => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.42, 8), legMat);
    leg.position.set(x, 0.21, 0.05);
    g.add(leg);
  });

  // 金格子模様の四角い巨大槌(参考画像の巨大な金づちを翻案。柄+四角い槌頭+格子の意匠)
  const handleMat = new THREE.MeshStandardMaterial({ color: 0xb3843a, flatShading: true, roughness: 0.6 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.35, 8), handleMat);
  handle.position.set(-1.85, 1.35, 0.55);
  handle.rotation.z = 0.3;
  g.add(handle);
  const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.5), goldMat);
  hammerHead.position.set(-2.35, 2.02, 0.72);
  hammerHead.rotation.z = 0.3;
  g.add(hammerHead);
  // 格子模様(縦横のバー)
  const gridMat = new THREE.MeshStandardMaterial({ color: 0xb3843a, flatShading: true, roughness: 0.55, metalness: 0.2 });
  [-0.22, 0, 0.22].forEach(off => {
    const barV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.87, 0.52), gridMat);
    barV.position.set(-2.35 + Math.sin(0.3) * off, 2.02 + Math.cos(0.3) * off, 0.72);
    barV.rotation.z = 0.3;
    g.add(barV);
  });
  [-0.22, 0, 0.22].forEach(off => {
    const barH = new THREE.Mesh(new THREE.BoxGeometry(0.87, 0.06, 0.52), gridMat);
    barH.position.set(-2.35 - Math.sin(0.3) * off, 2.02 + Math.cos(0.3) * off, 0.72);
    barH.rotation.z = 0.3;
    g.add(barH);
  });
  const hammerRim = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.42), new THREE.MeshStandardMaterial({ color: 0xffe066, flatShading: true, metalness: 0.5, roughness: 0.25 }));
  hammerRim.position.set(-2.35, 2.02, 0.72);
  hammerRim.rotation.z = 0.3;
  hammerRim.scale.set(1.06, 1.06, 0.3);
  g.add(hammerRim);

  return g;
}

/** おにぎりロード(なかまになった後/捕獲進化後の姿。金色のオーラをまとわせる) */
function buildOnigiriLordEvolved(opts: { ally?: boolean } = {}) {
  const g = buildOnigiriLord(opts);
  if (typeof addAuraRing === 'function') addAuraRing(g, 0xffd700, 0.02, 1.5);
  return g;
}
