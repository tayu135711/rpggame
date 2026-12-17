/* =========================================================
   Stage 6-8 character-specific sculpt pass
   Each builder receives a small set of identity-defining forms.
   Deterministic placement; no random geometry; Three.js r128 compatible.
========================================================= */
(function installStage6To8SculptPass() {
  const w = window as any;
  const T = THREE;
  if (!T || w.__stage6To8SculptPassInstalled) return;
  w.__stage6To8SculptPassInstalled = true;

  const mat = (color: number, roughness = 0.72, metalness = 0) =>
    new T.MeshStandardMaterial({ color, roughness, metalness });
  const add = (g: any, geo: any, material: any, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new T.Mesh(geo, material);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
    m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
  };
  const sphere = (g: any, color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rough = 0.72) =>
    add(g, new T.SphereGeometry(1, 12, 10), mat(color, rough), x, y, z, 0, 0, 0, sx, sy, sz);
  const tube = (g: any, color: number, pts: number[][], radius: number, rough = 0.7) => {
    const curve = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], p[1], p[2])));
    return add(g, new T.TubeGeometry(curve, Math.max(12, pts.length * 5), radius, 7, false), mat(color, rough), 0, 0, 0);
  };
  const cone = (g: any, color: number, x: number, y: number, z: number, radius: number, height: number, rotZ = 0) =>
    add(g, new T.ConeGeometry(radius, height, 7), mat(color, 0.58), x, y, z, 0, 0, rotZ);
  const torus = (g: any, color: number, x: number, y: number, z: number, radius: number, tubeR: number, rx = Math.PI / 2) =>
    add(g, new T.TorusGeometry(radius, tubeR, 7, 20), mat(color, 0.55), x, y, z, rx);
  const wrap = (name: string, detail: (g: any, opts?: any) => void) => {
    const original = w[name];
    if (typeof original !== 'function' || original.__sculpted) return;
    const enhanced = function(this: any, ...args: any[]) {
      const g = original.apply(this, args);
      if (g && typeof g.add === 'function') detail(g, args[0] || {});
      return g;
    };
    enhanced.__sculpted = true;
    w[name] = enhanced;
  };

  // STAGE 6 — sushi / seafood: rice, batter, fish-flesh, roe and sea-urchin identities.
  wrap('buildSakeNigiriKid', g => {
    const salmon = mat(0xf27e62, 0.42);
    for (let i = 0; i < 4; i++) add(g, new T.TorusGeometry(0.17, 0.012, 5, 18, Math.PI * 0.78), salmon, -0.19 + i * 0.12, 0.666, 0.02, Math.PI / 2, 0, -0.18);
    // 2026/12/17 修正(見た目と名前の点検): 緑の葉が大きく、正面からサーモンの切り身が
    // 見えず玉子にぎりのように見えていた。葉を小さく後ろへ寄せ、切り身を見せる。
    sphere(g, 0x244b3a, 0, 0.74, -0.14, 0.17, 0.03, 0.11);
    // 2026/12/03 修正(du): スカルプトの目は外す(ベースの目と二重になる)。
    tube(g, 0x365a40, [[-0.25,0.22,0.02],[-0.36,0.12,0.04],[-0.39,0.2,0.06]], 0.025);
    tube(g, 0x365a40, [[0.25,0.22,0.02],[0.36,0.12,0.04],[0.39,0.2,0.06]], 0.025);
  });
  wrap('buildSakeNigiriKidEvolved', g => { torus(g, 0xffd46a, 0, 0.93, 0, 0.22, 0.025); cone(g, 0xffd46a, 0, 0.91, 0, 0.11, 0.2); });
  wrap('buildTakoyakiBomber', g => {
    const leg = mat(0x8f4522, 0.68);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; tube(g, 0x9c4c2b, [[Math.cos(a)*0.25,0.25,Math.sin(a)*0.25],[Math.cos(a)*0.42,0.17,Math.sin(a)*0.42],[Math.cos(a)*0.5,0.08,Math.sin(a)*0.5]], 0.035); }
    for (let i = 0; i < 3; i++) add(g, new T.TorusGeometry(0.09,0.018,5,14,Math.PI*0.72), mat(0xf5dfb3,0.4), -0.13+i*0.13, 0.69, 0.17, 0, 0, 0.2);
    sphere(g, 0x3d2114, 0, 0.32, 0.35, 0.075, 0.025, 0.018);
  });
  wrap('buildTakoyakiBomberEvolved', g => { torus(g, 0xff9b36, 0, 0.48, 0, 0.47, 0.018); for (let i=0;i<3;i++) cone(g,0xffc34b,-0.2+i*0.2,1.02,0.02,0.035,0.12); });
  wrap('buildMaguroIttachi', g => {
    const fin = mat(0x741c32,0.55);
    add(g,new T.ConeGeometry(0.16,0.36,4),fin,-0.29,0.48,0,0,0,Math.PI/2);
    add(g,new T.ConeGeometry(0.12,0.3,4),fin,0.29,0.48,0,0,0,-Math.PI/2);
    for(let i=0;i<4;i++) add(g,new T.TorusGeometry(0.16+i*0.025,0.009,4,16,Math.PI*0.7),mat(0xffc1c2,0.45),0,0.32+i*0.1,0.19,Math.PI/2,0,0.1);
    // 2026/12/03 修正(du): スカルプトの目は外す(ベースの白目と二重になる)。
    tube(g,0x2c1d26,[[0.18,0.2,0.02],[0.34,0.12,0.08],[0.48,0.18,0.1]],0.025);
  });
  wrap('buildMaguroIttachiEvolved', g => { torus(g,0xd9e6ff,0,0.52,0,0.48,0.018); sphere(g,0xffd36a,0,1.08,0,0.08,0.08,0.08,0.35); });
  wrap('buildEbiFrySoldier', g => {
    for(let i=0;i<5;i++) sphere(g,0xd88c39,-0.2+i*0.1,0.48+Math.sin(i*0.7)*0.08,0.15,0.075,0.09,0.12,0.8);
    tube(g,0x9f4528,[[-0.34,0.72,0],[-0.47,0.88,0.03],[-0.52,0.98,0.04]],0.018);
    tube(g,0x9f4528,[[-0.25,0.75,0],[-0.28,0.94,0.04],[-0.22,1.02,0.04]],0.018);
    cone(g,0xe65b45,0.44,0.2,0,0.09,0.22,-Math.PI/2);
    // 2026/12/03 修正(du): スカルプトの目は外す(ベースの目と二重になる)。
  });
  wrap('buildEbiFrySoldierEvolved', g => { torus(g,0xffd16a,-0.3,0.78,0,0.18,0.025,0); cone(g,0xffe2a0,-0.3,1.04,0,0.08,0.2); });
  wrap('buildIkuraSwarm', g => {
    const membrane=mat(0xffbd79,0.28);
    tube(g,0xffa04a,[[-0.25,0.4,0.02],[-0.12,0.54,0.03],[0.02,0.52,0.04],[0.18,0.63,0.02]],0.012);
    tube(g,0xffa04a,[[0.18,0.63,0.02],[0.28,0.5,0.02],[0.12,0.36,0.02],[-0.05,0.32,0.02]],0.012);
    sphere(g,0xffe2bd,0,0.8,0,0.045,0.045,0.045,0.22);
    sphere(g,0xffe2bd,-0.27,0.42,0.1,0.025,0.025,0.025,0.22);
  });
  wrap('buildIkuraSwarmEvolved', g => { torus(g,0xffd66b,0,0.52,0,0.48,0.018); sphere(g,0xfff2cf,0,0.95,0,0.09,0.07,0.09,0.2); });
  wrap('buildUniKing', (g, opts) => {
    const shell=mat(0x51405d,0.52);
    for(let i=0;i<8;i++){ const a=i*Math.PI/4; sphere(g,0x4b3a58,Math.cos(a)*0.46,0.72+Math.sin(a)*0.18,Math.sin(a)*0.46,0.11,0.11,0.11,0.55); }
    torus(g,0xb9a1d7,0,0.73,0,0.39,0.018);
    for(let i=0;i<3;i++) sphere(g,0xffd86b,-0.18+i*0.18,1.35,0.02,0.035,0.05,0.035,0.3);
    if(!opts?.ally){ sphere(g,0xff5b70,0,0.53,0.58,0.09,0.025,0.025,0.3); }
  });
  wrap('buildUniKingEvolved', g => { torus(g,0xffd36a,0,0.72,0,0.72,0.025); sphere(g,0x8be7ff,0,1.48,0,0.11,0.11,0.11,0.22); });

  // STAGE 7 — grilled meat: char lines, folded wrappers, spice crust and butcher regalia.
  wrap('buildHambaguKid', g => {
    const char=mat(0x4a2a18,0.9);
    // 2026/12/03 修正(du): 焼き目のバーをパティの前面(z=0.33)に載せ、短くする(長いと中に埋まる)。
    // 2026/12/10: 目に重なって見えたため、短くして目の下へ下げた。
    for(let i=0;i<4;i++) add(g,new T.BoxGeometry(0.02,0.12,0.018),char,-0.2+i*0.13,0.37,0.33,0,0,-0.3);
    sphere(g,0x6b3c25,-0.36,0.3,0.02,0.11,0.12,0.1); sphere(g,0x6b3c25,0.36,0.3,0.02,0.11,0.12,0.1);
    // 2026/12/03 修正(du): スカルプトの目は外す(ベースの目と二重になる)。
    tube(g,0x5b291b,[[-0.08,0.31,0.4],[0,0.27,0.44],[0.08,0.31,0.4]],0.014); // 2026/12/03 修正(du): 笑顔の管をパティの前面に出す
  });
  wrap('buildHambaguKidEvolved', g => { torus(g,0xffb44d,0,0.48,0,0.46,0.022); sphere(g,0xffd477,0,0.94,0,0.1,0.1,0.1,0.3); });
  wrap('buildGyozaNinja', g => {
    const pleat=mat(0xe5c58a,0.82);
    for(let i=0;i<7;i++){ const x=-0.24+i*0.08; sphere(g,0xe5c58a,x,0.62,0.03,0.035,0.045,0.035); } // 2026/12/10: ひだのトゲを丸い盛り上がりに変えた
    tube(g,0x38251c,[[-0.3,0.35,0.05],[-0.43,0.22,0.12],[-0.48,0.12,0.12]],0.025);
    tube(g,0x38251c,[[0.3,0.35,0.05],[0.43,0.22,0.12],[0.48,0.12,0.12]],0.025);
    // 2026/12/03 修正(du): スカルプトのハチマキは外す(体の上面y=0.60より上で浮く。直したベースのハチマキがある)。
    // 2026/12/03 修正(du): スカルプトの目は外す(ベースの目と二重になる)。
  });
  wrap('buildGyozaNinjaEvolved', g => { torus(g,0x9cdbff,0,0.48,0,0.52,0.02); cone(g,0x272b36,0,1.02,0,0.12,0.24); });
  wrap('buildKaraageBoss', g => {
    const crust=mat(0xd49a45,0.88);
    for(let i=0;i<11;i++){ const a=i*2.399; sphere(g,0xe5b85e,Math.cos(a)*0.32,0.42+(i%3)*0.11,Math.sin(a)*0.26,0.055,0.07,0.05,0.9); }
    for(let i=0;i<3;i++) sphere(g,0xe0a850,-0.18+i*0.18,0.78,0,0.07,0.055,0.07); // 2026/12/10: トゲ状のコーンを衣の丸い盛り上がりに変えた
    // 2026/12/03 修正(du): スカルプトの目は外す(ベースの円錐の目と二重になる)。
  });
  wrap('buildKaraageBossEvolved', g => { torus(g,0xffcf6a,0,0.55,0,0.58,0.025); sphere(g,0x7b3320,0,1.08,0,0.14,0.08,0.11); });
  wrap('buildSausageCoil', g => {
    tube(g,0x8e3e2a,[[-0.34,0.26,0.05],[-0.25,0.48,0.08],[-0.08,0.56,0.08],[0.1,0.46,0.08],[0.26,0.54,0.05],[0.36,0.32,0.02]],0.055,0.55);
    for(let i=0;i<5;i++) sphere(g,0xe7a15a,-0.24+i*0.12,0.47+Math.sin(i*1.4)*0.07,0.14,0.025,0.018,0.012,0.4);
    // 2026/12/03 修正(du): スカルプトの目は外す(ベースの目と二重になる)。
  });
  wrap('buildSausageCoilEvolved', g => { torus(g,0xe5bd78,0,0.48,0,0.48,0.02); sphere(g,0xf8d48a,0,0.86,0,0.09,0.12,0.09,0.3); });
  wrap('buildShabuShabuYurari', g => {
    tube(g,0x8edce4,[[-0.35,0.8,0],[-0.25,1.02,0.02],[-0.05,0.9,0.02],[0.12,1.08,0],[0.3,0.84,0]],0.018,0.35);
    // 2026/12/03 修正(du): 横の管をシートの面に沿わせる(前の管はz=0.08〜0.12で浮いていた)。
    tube(g,0xf0c1c1,[[-0.32,0.32,0.02],[-0.4,0.2,0.02],[-0.42,0.3,0.02]],0.025);
    tube(g,0xf0c1c1,[[0.32,0.32,0.02],[0.4,0.2,0.02],[0.42,0.3,0.02]],0.025);
    sphere(g,0xffe8cf,0,0.68,0.25,0.07,0.04,0.025,0.25);
  });
  wrap('buildShabuShabuYurariEvolved', g => { torus(g,0xa4f0ef,0,0.5,0,0.55,0.02); sphere(g,0x9ce7ee,0,1.15,0,0.1,0.14,0.08,0.25); });
  wrap('buildLavaSteakKing', g => {
    const gold=mat(0xd8a64d,0.35,0.55);
    // 2026/12/03 修正(du): ハットの飾りをハットの前面(膨らみ)に載せる。
    for(let i=0;i<3;i++) add(g,new T.BoxGeometry(0.11,0.3,0.07),gold,([-0.17,0,0.17][i] as number),1.0,([0.2,0.27,0.2][i] as number),0,0,(i-1)*0.22);
    for(let i=0;i<5;i++) add(g,new T.BoxGeometry(0.025,0.34,0.02),mat(0x4a2415,0.9),-0.28+i*0.14,0.54,0.46,0,0,-0.3); // 2026/12/03 修正(du): 前面の縞を体の前面(z=0.45)の前に出す
    tube(g,0x7c321f,[[-0.42,0.3,0.02],[-0.58,0.18,0.08],[-0.6,0.08,0.1]],0.06);
    tube(g,0x7c321f,[[0.42,0.3,0.02],[0.58,0.18,0.08],[0.6,0.08,0.1]],0.06);
    sphere(g,0xff8b36,0,1.27,0,0.09,0.12,0.09,0.3);
  });
  wrap('buildLavaSteakKingEvolved', g => { torus(g,0xff7438,0,0.55,0,0.75,0.028); cone(g,0xffd16b,0,1.4,0,0.14,0.3); });

  // STAGE 8 — bakery: laminated dough, scored crust, sugar, flour and baker's insignia.
  wrap('buildCroissantSwirl', g => {
    for(let i=0;i<5;i++) add(g,new T.TorusGeometry(0.2+i*0.018,0.012,5,18,Math.PI*0.85),mat(0x9a5c26,0.75),-0.12+i*0.06,0.43+i*0.025,0.16,Math.PI/2,0,0.22);
    cone(g,0xc9863b,-0.34,0.35,0,0.11,0.24,Math.PI/2); cone(g,0xc9863b,0.34,0.35,0,0.11,0.24,-Math.PI/2);
    sphere(g,0xffe6a8,0,0.69,0.02,0.1,0.035,0.06,0.25);
  });
  wrap('buildCroissantSwirlEvolved', g => { torus(g,0xffd77b,0,0.48,0,0.48,0.02); sphere(g,0xfff0c0,0,0.88,0,0.09,0.07,0.09,0.2); });
  wrap('buildMelonPanBoy', g => {
    const score=mat(0xb17b3c,0.8);
    for(let i=-2;i<=2;i++){ add(g,new T.TorusGeometry(0.365,0.009,4,18,Math.PI*0.65),score,0,0.39,0.03,Math.PI/2,0,i*0.25); } // 2026/12/03 修正(du): メッシュの輪を体の半径(0.36)より大きく
    // 2026/12/03 修正(du): 砂糖つぶを体の表面に載せる(z=sqrt(0.226^2-x^2)+0.005)。
    for(let i=0;i<5;i++){ const x=-0.22+i*0.11; const sz=Math.sqrt(Math.max(0,0.226*0.226-x*x))+0.005; sphere(g,0xfff0c9,x,0.66,sz,0.018,0.012,0.014,0.3); }
    sphere(g,0x4f8b42,0,0.73,-0.12,0.12,0.035,0.1,0.8);
    // 2026/12/03 修正(du): スカルプトの目は外す(ベースの目と二重になる)。
  });
  wrap('buildMelonPanBoyEvolved', g => { torus(g,0xffe29a,0,0.42,0,0.46,0.02); cone(g,0x4b9a54,0,0.88,-0.08,0.12,0.22); });
  wrap('buildAnpanJizo', g => {
    const robe=mat(0x6b3f28,0.88);
    // 2026/12/03 修正(du): 法衣を水平の前半分の帯にする(縦のリングは体の中に入る)。
    add(g,new T.TorusGeometry(0.42,0.055,8,20,Math.PI),robe,0,0.35,0,Math.PI/2,0,0);
    // 2026/12/03 修正(du): 数珠を体の表面に載せる(zは球面から計算)。
    for(let i=0;i<7;i++){ const a=Math.PI*0.15+i*Math.PI*0.7/6; const bx=Math.cos(a)*0.3, by=0.28+Math.sin(a)*0.14; const bz=Math.sqrt(Math.max(0,0.4*0.4*(1-((by-0.34)/0.34)*((by-0.34)/0.34))-bx*bx))+0.01; sphere(g,0xd8b36b,bx,by,bz,0.025,0.025,0.025,0.35); }
    sphere(g,0x5a2117,0,0.65,0.2,0.045,0.035,0.025,0.4);
    tube(g,0x6b3f28,[[-0.24,0.24,0.3],[-0.12,0.16,0.33],[0,0.18,0.33],[0.12,0.16,0.33],[0.24,0.24,0.3]],0.045); // 2026/12/03 修正(du): 紐を体の表面に載せる
  });
  wrap('buildAnpanJizoEvolved', g => { torus(g,0xe7c77b,0,0.34,0,0.52,0.02); sphere(g,0xffe3a0,0,0.88,0,0.1,0.1,0.1,0.3); });
  wrap('buildGluttonBaguette', g => {
    const crust=mat(0x8c5429,0.82);
    // 2026/12/03 修正(du): クラストをバゲットの前面に載せる(前は体の上0.58で浮いていた)。
    for(let i=-2;i<=2;i++) add(g,new T.BoxGeometry(0.08,0.04,0.06),crust,i*0.22,0.44,0.11,0,0,-0.22);
    tube(g,0x5b3018,[[-0.35,0.28,0.1],[-0.48,0.17,0.18],[-0.55,0.22,0.16]],0.035);
    tube(g,0x5b3018,[[0.35,0.28,0.1],[0.48,0.17,0.18],[0.55,0.22,0.16]],0.035);
    sphere(g,0x3c1a12,0.35,0.32,0.19,0.075,0.045,0.025,0.3);
  });
  wrap('buildGluttonBaguetteEvolved', g => { torus(g,0xf1d18a,0,0.42,0,0.52,0.02); sphere(g,0xffe4aa,0,0.84,0,0.1,0.08,0.08,0.3); });
  wrap('buildPretzelKnight', g => {
    const steel=mat(0x9da8b4,0.38,0.58);
    add(g,new T.BoxGeometry(0.16,0.32,0.06),steel,-0.36,0.43,0.03,0,0,-0.18);
    add(g,new T.BoxGeometry(0.16,0.32,0.06),steel,0.36,0.43,0.03,0,0,0.18);
    torus(g,0xe9c987,0,0.44,0.1,0.14,0.025,0);
    for(let i=0;i<3;i++) sphere(g,0xf6e7c4,-0.12+i*0.12,0.7,0.13,0.025,0.025,0.02,0.25);
  });
  wrap('buildPretzelKnightEvolved', g => { torus(g,0xc9eaff,0,0.48,0,0.58,0.022); cone(g,0xc4d6e8,0,1.02,0,0.13,0.28); });
  wrap('buildYawningBaguetteGeneral', g => {
    const gold=mat(0xd5ad58,0.32,0.62);
    add(g,new T.BoxGeometry(0.55,0.12,0.1),gold,0,1.03,0.18);
    for(let i=0;i<5;i++) cone(g,0xe7c56d,-0.24+i*0.12,1.17,0.18,0.035,0.12);
    tube(g,0x55301d,[[-0.25,0.72,0.25],[-0.14,0.66,0.29],[0,0.7,0.3],[0.14,0.66,0.29],[0.25,0.72,0.25]],0.035);
    // 2026/12/03 修正(du): スカルプトの目は外す(ベースの目と二重になる)。
    // 2026/12/03 修正(du): 金の板を体の前面に載せる(前は体の中)。
    add(g,new T.BoxGeometry(0.12,0.2,0.09),gold,-0.42,0.75,0.28,-0.32,0,-0.15);
    add(g,new T.BoxGeometry(0.12,0.2,0.09),gold,0.42,0.75,0.28,-0.32,0,0.15);
  });
  wrap('buildYawningBaguetteGeneralEvolved', g => { torus(g,0xffe0a0,0,0.68,0,0.92,0.025); sphere(g,0xfff0c2,0,1.35,0,0.12,0.12,0.12,0.2); });
})();
