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
  // 胸まわりの筋肉の張り(2026/12/11 修正: 目の位置にあったため頬・閉じ目に見えた。
  // 顔より下の胸の位置へ下げ、顔の圧を目と眉で出す)
  [-0.58, 0.58].forEach(x => {
    const pec = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), riceMat);
    pec.position.set(x, 0.98, 0.46);
    pec.scale.set(1.05, 0.7, 0.5);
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

  // 白いひげ(2026/12/11 修正: 細い房が歯に見えたため、太く長くしてあごを包む。
  // 頬の両脇の房と口ひげで「王の顔」の格を作る)
  const beardMat = new THREE.MeshStandardMaterial({ color: 0xe9e2d0, flatShading: true });
  for (let i = -2; i <= 2; i++) {
    const strand = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5 - Math.abs(i) * 0.05, 5), beardMat);
    strand.position.set(i * 0.13, 0.8 - Math.abs(i) * 0.04, 0.5);
    strand.rotation.x = Math.PI + 0.12;
    g.add(strand);
  }
  [-0.48, 0.48].forEach(x => {
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), beardMat);
    jaw.position.set(x, 0.95, 0.48);
    jaw.scale.set(0.9, 1.2, 0.6);
    g.add(jaw);
  });
  // 口ひげ(口の両端へ垂れる)
  [-0.15, 0.15].forEach(x => {
    const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.055, 0.05), beardMat);
    mustache.position.set(x, 1.21, 0.575);
    mustache.rotation.z = x > 0 ? -0.3 : 0.3;
    g.add(mustache);
  });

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
  const band = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.08, 8, 3), goldMat);
  band.rotation.set(Math.PI / 2, 0, Math.PI / 6);
  band.position.y = 1.72;
  g.add(band);
  // 額の紋章板と宝玉(2026/12/11 追加: 王冠としての格を出す)
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.07), goldMat);
  crest.position.set(0, 1.8, 0.52);
  crest.rotation.x = -0.15;
  g.add(crest);
  const crestJewel = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), umeMat);
  crestJewel.position.set(0, 1.8, 0.58);
  g.add(crestJewel);
  // 梅干しを受ける金の台座
  const umeCup = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.11, 0.09, 10), goldMat);
  umeCup.position.y = 1.97;
  g.add(umeCup);
  [-0.4, 0.4].forEach(x => {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.46, 6), goldMat);
    horn.position.set(x, 2.04, -0.05);
    horn.rotation.z = x > 0 ? -0.35 : 0.35;
    g.add(horn);
  });

  // 太く黒い吊り眉(2026/12/11 修正: 内側が上がる角度で困り眉に見えたため、
  // 内側を下げる角度に直し、長く太くした。眉間の縦皺と重い瞼で視線の圧を出す)
  const browMat = new THREE.MeshStandardMaterial({ color: 0x1a1208, flatShading: true });
  [-0.28, 0.28].forEach(x => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 0.09), browMat);
    brow.position.set(x, 1.58, 0.57);
    brow.rotation.z = x > 0 ? 0.45 : -0.45;
    g.add(brow);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.045, 0.05), browMat);
    lid.position.set(x > 0 ? 0.25 : -0.25, 1.475, 0.575);
    lid.rotation.z = x > 0 ? 0.3 : -0.3;
    g.add(lid);
  });
  const glabella = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.06), browMat);
  glabella.position.set(0, 1.52, 0.57);
  g.add(glabella);

  // 目 (2026/12/11 修正: 胸の丸みに埋もれて見えなかった。細く鋭い目に作り直し、
  // ボスの目は赤くしない方針で、暗い目に金の虹彩を入れた。味方は虹彩を落ち着いた色にする)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x14141c });
  const irisMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x9a7a4a : 0xe8b13a });
  irisMat.userData = { preserveBossEyeColor: !opts.ally }; // 金の虹彩をEX色変えで赤へ寄せない
  [-0.25, 0.25].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), eyeMat);
    eye.position.set(ex, 1.4, 0.56);
    eye.scale.set(1.45, 0.6, 0.55);
    eye.rotation.z = ex > 0 ? 0.16 : -0.16;
    g.add(eye);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), irisMat);
    iris.position.set(ex, 1.4, 0.63);
    g.add(iris);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hl.position.set(ex + 0.012, 1.412, 0.655);
    g.add(hl);
  });

  // 鼻筋(顔の中心に立体感を出す)
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.18, 0.07),
    new THREE.MeshStandardMaterial({ color: 0xd9cdb0, flatShading: true, roughness: 0.8 }));
  nose.position.set(0, 1.27, 0.565);
  nose.rotation.x = 0.1;
  g.add(nose);

  // 牙をむいた口(2026/12/11 修正: 小さくて間が抜けて見えたため、横に広くし、
  // 口角を下げ、牙を大きくした)
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x3a1008 });
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.06), mouthMat);
  mouth.position.set(0, 1.12, 0.565);
  g.add(mouth);
  [-0.26, 0.26].forEach(x => {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.045, 0.05), mouthMat);
    corner.position.set(x, 1.09, 0.56);
    corner.rotation.z = x > 0 ? -0.55 : 0.55;
    g.add(corner);
  });
  const fangMat = new THREE.MeshStandardMaterial({ color: 0xfffbe8, flatShading: true });
  [-0.15, 0.15].forEach(x => {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.15, 5), fangMat);
    fang.position.set(x, 1.05, 0.59);
    fang.rotation.x = Math.PI;
    g.add(fang);
  });
  [-0.07, 0.07].forEach(x => {
    const lowerFang = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 5), fangMat);
    lowerFang.position.set(x, 1.05, 0.59);
    g.add(lowerFang);
  });

  // 太い筋肉質の両腕(上腕+前腕の2段構成、参考画像のマッシブな腕を再現)+ 金の肩当て・腕輪
  // 2026/12/11 変更: 肩を軸にしたグループにし、攻撃モーションで腕ごと振れるようにした
  // (見た目の位置は従来どおり。userData.armL/armR に登録する)。
  const armMat = new THREE.MeshStandardMaterial({ color: 0xf0ead8, flatShading: true, roughness: 0.72 });
  const armGroups: Record<string, any> = {};
  [-1, 1].forEach(side => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.92, 1.62, 0.15);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 10), goldMat);
    arm.add(shoulder);
    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.24, 0.62, 8), armMat);
    upperArm.position.set(side * 0.23, -0.37, -0.05);
    upperArm.rotation.z = side * 0.4;
    arm.add(upperArm);
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), armMat);
    elbow.position.set(side * 0.5, -0.7, 0.05);
    arm.add(elbow);
    const foreArm = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.55, 8), armMat);
    foreArm.position.set(side * 0.63, -1.0, 0.17);
    foreArm.rotation.z = side * 0.25;
    foreArm.rotation.x = -0.3;
    arm.add(foreArm);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), armMat);
    fist.position.set(side * 0.76, -1.3, 0.35);
    arm.add(fist);
    const gaunt = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.05, 6, 12), goldMat);
    gaunt.position.set(side * 0.7, -1.16, 0.29);
    gaunt.rotation.y = Math.PI / 2;
    arm.add(gaunt);
    g.add(arm);
    armGroups[side < 0 ? 'armL' : 'armR'] = arm;
  });
  (g as any).userData.armL = armGroups.armL;
  (g as any).userData.armR = armGroups.armR;

  // 太くて短い脚
  const legMat = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, flatShading: true, roughness: 0.8 });
  [-0.4, 0.4].forEach(x => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.42, 8), legMat);
    leg.position.set(x, 0.21, 0.05);
    g.add(leg);
    (g as any).userData[x < 0 ? 'legL' : 'legR'] = leg;
  });

  // 金格子模様の四角い巨大槌(参考画像の巨大な金づちを翻案。柄+四角い槌頭+格子の意匠)
  // 2026/12/11 変更: 握りを軸にしたグループにし、武器として登録した
  // (攻撃モーションで槌そのものが振れる。見た目の位置は従来どおり)。
  const hammerGrip = new THREE.Group();
  hammerGrip.position.set(-0.76, -1.3, 0.35); // 左手の拳の位置(腕グループ内)
  const handleMat = new THREE.MeshStandardMaterial({ color: 0xb3843a, flatShading: true, roughness: 0.6 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.35, 8), handleMat);
  handle.position.set(-0.17, 1.03, 0.05);
  handle.rotation.z = 0.3;
  hammerGrip.add(handle);
  const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.5), goldMat);
  hammerHead.position.set(-0.67, 1.7, 0.22);
  hammerHead.rotation.z = 0.3;
  hammerGrip.add(hammerHead);
  // 格子模様(縦横のバー)
  const gridMat = new THREE.MeshStandardMaterial({ color: 0xb3843a, flatShading: true, roughness: 0.55, metalness: 0.2 });
  [-0.22, 0, 0.22].forEach(off => {
    const barV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.87, 0.52), gridMat);
    barV.position.set(-0.67 + Math.sin(0.3) * off, 1.7 + Math.cos(0.3) * off, 0.22);
    barV.rotation.z = 0.3;
    hammerGrip.add(barV);
  });
  [-0.22, 0, 0.22].forEach(off => {
    const barH = new THREE.Mesh(new THREE.BoxGeometry(0.87, 0.06, 0.52), gridMat);
    barH.position.set(-0.67 - Math.sin(0.3) * off, 1.7 + Math.cos(0.3) * off, 0.22);
    barH.rotation.z = 0.3;
    hammerGrip.add(barH);
  });
  const hammerRim = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.42), new THREE.MeshStandardMaterial({ color: 0xffe066, flatShading: true, metalness: 0.5, roughness: 0.25 }));
  hammerRim.position.set(-0.67, 1.7, 0.22);
  hammerRim.rotation.z = 0.3;
  hammerRim.scale.set(1.06, 1.06, 0.3);
  hammerGrip.add(hammerRim);
  armGroups.armL.add(hammerGrip);
  (g as any).userData.weaponMesh = hammerGrip;
  (g as any).userData.weaponKind = 'hammer';

  return g;
}

/** おにぎりロード(なかまになった後/捕獲進化後の姿。金色のオーラをまとわせる) */
function buildOnigiriLordEvolved(opts: { ally?: boolean } = {}) {
  const g = buildOnigiriLord(opts);
  if (typeof addAuraRing === 'function') addAuraRing(g, 0xffd700, 0.02, 1.5);
  return g;
}
