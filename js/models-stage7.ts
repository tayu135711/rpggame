/* =========================================================
   models-stage7.js — ステージ7(焼肉の島)専用モンスター
   2026/08/11: models.js(4499行)から分割
========================================================= */


/* ===========================================================
   ステージ7(焼肉の島)専用モンスター (2026/08/05 追加)
   雑魚5種+ボス1種。テーマは「お肉・焼肉」。溶岩グリルの演出で、
   これまでのパステル系のステージから一転、焦げ茶・赤・黒主体の
   引き締まった配色にしている。
=========================================================== */

/** ハンバーグ小僧 (火属性) */
function buildHambaguKid() {
  const g = new THREE.Group();
  const pattyMat = new THREE.MeshStandardMaterial({ color: 0x7a4526, flatShading: true, roughness: 0.7 });
  const patty = new THREE.Mesh(new THREE.SphereGeometry(0.4, 18, 12), pattyMat);
  patty.scale.set(1, 0.6, 1);
  patty.position.y = 0.32;
  patty.castShadow = true;
  g.add(patty);
  // グリル網目模様
  const grillMat = new THREE.MeshBasicMaterial({ color: 0x4a2a18 });
  // 2026/12/03 修正(du): 長い線は真ん中がパティの中に埋まるので、短いダッシュにして
  // ドームの上面の傾きに沿わせる(yは楕円体(0.4,0.24,0.4)@y=0.32の表面から計算)。
  for (let i = -1; i <= 1; i++) {
    const dx = i * 0.15;
    const dy = 0.32 + 0.24 * Math.sqrt(Math.max(0, 1 - (dx / 0.4) * (dx / 0.4) - (0.2 / 0.4) * (0.2 / 0.4))) + 0.005;
    const line1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.03), grillMat);
    line1.position.set(dx, dy, 0.2);
    line1.rotation.y = 0.5;
    line1.rotation.x = -0.3;
    g.add(line1);
    const line2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.03), grillMat);
    line2.position.set(dx, dy, 0.2);
    line2.rotation.y = -0.5;
    line2.rotation.x = -0.3;
    g.add(line2);
  }
  // デミグラスソース(照りの水たまり)
  const sauceMat = new THREE.MeshStandardMaterial({ color: 0x5a2e1a, flatShading: true, roughness: 0.25 });
  const sauce = new THREE.Mesh(new THREE.CircleGeometry(0.46, 16), sauceMat);
  sauce.rotation.x = -Math.PI / 2;
  sauce.position.y = 0.03;
  g.add(sauce);
  // 湯気
  const steamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 });
  for (let i = 0; i < 3; i++) {
    const steam = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), steamMat);
    steam.position.set((i - 1) * 0.15, 0.68 + i * 0.05, 0);
    g.add(steam);
  }
  // 目・ほっぺ
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a0a05 });
  [-0.14, 0.14].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), eyeMat);
    eye.position.set(ex, 0.44, 0.32);
    g.add(eye);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hl.position.set(ex + 0.02, 0.465, 0.36);
    g.add(hl);
  });
  const blush = new THREE.MeshBasicMaterial({ color: 0xff8060, transparent: true, opacity: 0.65 });
  [-0.24, 0.24].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.05, 10), blush);
    cheek.position.set(ex, 0.38, 0.3);
    cheek.rotation.y = ex < 0 ? -0.6 : 0.6;
    g.add(cheek);
  });
  return g;
}
function buildHambaguKidEvolved() {
  const g = buildHambaguKid();
  addAuraRing(g, 0xff6a2a, 0.02, 0.5);
  return g;
}

/** ぎょうざ忍者 (火属性) */
function buildGyozaNinja() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf0d8a8, flatShading: true, roughness: 0.7 });
  // 半月型(トーラスの半分)で餃子の形を表現
  const body = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.22, 10, 16, Math.PI), bodyMat);
  body.rotation.x = Math.PI / 2;
  body.position.y = 0.38;
  body.castShadow = true;
  g.add(body);
  // ひだ(ひだひだの縁)
  const pleatMat = new THREE.MeshStandardMaterial({ color: 0xe0c090, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const angle = t * Math.PI;
    const pleat = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), pleatMat);
    pleat.position.set(Math.cos(angle) * 0.34, 0.58, Math.sin(angle) * 0.34); // 2026/12/03 修正(du): 半トーラスの管の上(リングの頂上)に沿わせる
    g.add(pleat);
  }
  // 焼き目のついた底
  const searMat = new THREE.MeshStandardMaterial({ color: 0x5a3a1e, flatShading: true, roughness: 0.5 });
  const sear = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.3), searMat);
  sear.position.y = 0.13;
  g.add(sear);
  // 忍者はちまき
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x35486e, flatShading: true });
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.08), bandMat);
  band.position.set(0, 0.5, 0.5); // 2026/12/03 修正(du): 管の前面(z=0.53)の前に出す
  g.add(band);
  // 目(丸い目+ハイライト)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x241408 });
  [-0.12, 0.12].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), eyeMat);
    eye.position.set(ex, 0.44, 0.54); // 2026/12/03 修正(du): 管の前面(z=0.53)の前に出す
    g.add(eye);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hl.position.set(ex + 0.015, 0.46, 0.57);
    g.add(hl);
  });
  return g;
}
function buildGyozaNinjaEvolved() {
  const g = buildGyozaNinja();
  addAuraRing(g, 0xff6a2a, 0.02, 0.5);
  return g;
}

/** ニワトリ番長 (火属性) */
function buildKaraageBoss() {
  const g = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: 0xc98a3f, flatShading: true, roughness: 0.8 });
  // ゴツゴツの衣を、複数の球を寄せ集めて表現
  const bumps = [
    [0, 0.4, 0, 0.34], [-0.22, 0.5, 0.14, 0.16], [0.22, 0.5, -0.1, 0.17],
    [-0.14, 0.6, -0.14, 0.15], [0.16, 0.62, 0.1, 0.14], [0, 0.24, 0.2, 0.15],
  ];
  bumps.forEach(([x, y, z, r]) => {
    const bump = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), coatMat);
    bump.position.set(x, y, z);
    bump.castShadow = true;
    g.add(bump);
  });
  // 学ラン風の襟(番長らしさ。2026/12/10: 黒い帯に見えたため紺色で小さくし、顔から離した)
  const collarMat = new THREE.MeshStandardMaterial({ color: 0x2a3a5a, flatShading: true });
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.1), collarMat);
  collar.position.set(0, 0.72, 0.12);
  collar.rotation.x = -0.2;
  g.add(collar);
  // 目(丸い目+ハイライト)とほっぺ
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a1408 });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), eyeMat);
    eye.position.set(ex, 0.48, 0.3);
    g.add(eye);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hl.position.set(ex + 0.018, 0.5, 0.34);
    g.add(hl);
  });
  const blush = new THREE.MeshBasicMaterial({ color: 0xff8060, transparent: true, opacity: 0.6 });
  [-0.22, 0.22].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.045, 10), blush);
    cheek.position.set(ex, 0.42, 0.27);
    cheek.rotation.y = ex < 0 ? -0.6 : 0.6;
    g.add(cheek);
  });
  return g;
}
function buildKaraageBossEvolved() {
  const g = buildKaraageBoss();
  addAuraRing(g, 0xff6a2a, 0.02, 0.55);
  return g;
}

/** うでぐるぐるソーセージ (火属性) */
function buildSausageCoil() {
  const g = new THREE.Group();
  const meatMat = new THREE.MeshStandardMaterial({ color: 0xd65a44, flatShading: true, roughness: 0.6 });
  // らせん状に小さな筒を並べてソーセージのとぐろを表現
  const segCount = 14;
  for (let i = 0; i < segCount; i++) {
    const t = i / segCount;
    const angle = t * Math.PI * 2.4;
    const radius = 0.32 - t * 0.14;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 6), meatMat);
    seg.position.set(Math.cos(angle) * radius, 0.16 + t * 0.5, Math.sin(angle) * radius);
    seg.rotation.z = angle + Math.PI / 2;
    seg.rotation.x = 0.3;
    seg.castShadow = true;
    g.add(seg);
  }
  // 焼き目
  const grillMat = new THREE.MeshBasicMaterial({ color: 0x6a2a18 });
  for (let i = 0; i < 6; i++) {
    const t = i / 6;
    const angle = t * Math.PI * 2.4;
    const radius = 0.32 - t * 0.14;
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.03), grillMat);
    mark.position.set(Math.cos(angle) * radius, 0.16 + t * 0.5 + 0.09, Math.sin(angle) * radius);
    mark.rotation.y = angle;
    g.add(mark);
  }
  // 目(渦の先端にちょこんと)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a0805 });
  [-0.06, 0.06].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), eyeMat);
    eye.position.set(ex, 0.72, 0.14);
    g.add(eye);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hl.position.set(ex + 0.018, 0.74, 0.18);
    g.add(hl);
  });
  return g;
}
function buildSausageCoilEvolved() {
  const g = buildSausageCoil();
  addAuraRing(g, 0xff6a2a, 0.02, 0.5);
  return g;
}

/** しゃぶしゃぶゆらり (水属性・箸休め枠) */
function buildShabuShabuYurari() {
  const g = new THREE.Group();
  const meatMat = new THREE.MeshStandardMaterial({
    color: 0xffb0b8, flatShading: true, roughness: 0.4, transparent: true, opacity: 0.82, side: THREE.DoubleSide,
  });
  // 薄切り肉を、少しずつ波打つ平面を重ねて表現(ゆらゆら揺れる幽霊のようなシルエット)
  const sheets = [];
  for (let i = 0; i < 4; i++) {
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.55, 6, 8), meatMat);
    sheet.position.set((i - 1.5) * 0.16, 0.4, 0);
    sheet.userData.baseX = sheet.position.x;
    sheets.push(sheet);
    g.add(sheet);
  }
  g.userData.shabuSheets = sheets;
  // 霜降りの模様
  const fatMat = new THREE.MeshBasicMaterial({ color: 0xffe0e0, transparent: true, opacity: 0.7 });
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      const marble = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.015), fatMat);
      marble.position.set((i - 1.5) * 0.16, 0.2 + j * 0.16, 0.001);
      marble.rotation.z = (Math.random() - 0.5) * 0.6;
      g.add(marble);
    }
  }
  // 目(うっすら、幽霊っぽく)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x6a3030, transparent: true, opacity: 0.8 });
  [-0.05, 0.05].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), eyeMat);
    eye.position.set(ex, 0.58, 0.02);
    g.add(eye);
  });
  return g;
}
function buildShabuShabuYurariEvolved() {
  const g = buildShabuShabuYurari();
  addAuraRing(g, 0x3fa8ff, 0.02, 0.5);
  return g;
}

/** 溶岩ステーキ王 (ステージ7ボス。火属性) */
function buildLavaSteakKing(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const meatMat = new THREE.MeshStandardMaterial({ color: 0x7a3a22, flatShading: true, roughness: 0.75 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 0.9), meatMat);
  body.position.y = 0.55;
  body.castShadow = true;
  g.add(body);
  // 分厚い脂身の縁
  const fatMat = new THREE.MeshStandardMaterial({ color: 0xf0dcb8, flatShading: true, roughness: 0.4 });
  const fatRim = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.1, 0.96), fatMat);
  fatRim.position.y = 0.32;
  g.add(fatRim);
  // グリルの焦げ目(格子)
  const grillMat = new THREE.MeshBasicMaterial({ color: 0x3a1c10 });
  for (let i = -2; i <= 2; i++) {
    const line1 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 1.0), grillMat);
    line1.position.set(i * 0.2, 0.81, 0);
    g.add(line1);
  }
  for (let i = -1; i <= 1; i++) {
    const line2 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.02, 0.04), grillMat);
    line2.position.set(0, 0.81, i * 0.3);
    g.add(line2);
  }
  // 溶岩のひび割れ(発光)
  const lavaMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1a, emissive: 0xff3a0a, emissiveIntensity: 0.9, flatShading: true,
  });
  for (let i = 0; i < 6; i++) {
    const crack = new THREE.Mesh(new THREE.BoxGeometry(0.05 + Math.random() * 0.1, 0.03, 0.25 + Math.random() * 0.3), lavaMat);
    crack.position.set((Math.random() - 0.5) * 0.9, 0.815, (Math.random() - 0.5) * 0.7);
    crack.rotation.y = Math.random() * Math.PI;
    g.add(crack);
  }
  // シェフ帽(王冠がわり)
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true });
  const hatBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.18, 10), hatMat);
  hatBase.position.y = 0.88; // 2026/12/03 修正(du): 体の上面(0.8)に載せる
  g.add(hatBase);
  const hatPuff = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), hatMat);
  hatPuff.position.y = 1.08;
  hatPuff.scale.y = 0.85;
  g.add(hatPuff);
  // 湯気
  const steamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 });
  for (let i = 0; i < 4; i++) {
    const steam = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), steamMat);
    steam.position.set((i - 1.5) * 0.25, 0.95, (Math.random() - 0.5) * 0.5);
    g.add(steam);
  }
  // 目 (2026/08/04パターン踏襲: なかまになったら落ち着いた色にする)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x3a1a10 : 0xffe030 });
  eyeMat.userData = { preserveBossEyeColor: !opts.ally }; // 黄色い目をEX色変えで赤へ寄せない
  [-0.28, 0.28].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), eyeMat);
    eye.position.set(ex, 0.62, 0.46);
    g.add(eye);
    const hl = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    hl.position.set(ex + 0.025, 0.65, 0.5);
    g.add(hl);
  });
  return g;
}
function buildLavaSteakKingEvolved(opts: { ally?: boolean } = {}) {
  const g = buildLavaSteakKing(opts);
  addAuraRing(g, 0xff5a1a, 0.02, 1.15);
  return g;
}
