/* =========================================================
   Character-specific sculpt pass: stages 9, 11, 12, 14-16.
   Adds identity geometry to each original builder without replacing
   its silhouette, stats, animation hooks, or ally/enemy behavior.
   Three.js r128 / classic-script compatible.
========================================================= */
(function installLateStageSculptPass() {
  const w = window as any;
  const T = (window as any).THREE;
  if (!T || w.__lateStageSculptPassInstalled) return;
  w.__lateStageSculptPassInstalled = true;

  // 2026/12/07 軽量化: 同じ色・質感のマテリアルは1体の中では1つにまとめ、
  // 追加した装飾メッシュ同士を結合できるようにする (被弾フラッシュが
  // マテリアル単位で効くため、個体をまたいだ共有はしない)。
  let materialCache = new Map<string, any>();
  const material = (color: number, roughness = 0.62, metalness = 0) => {
    const key = `${color}|${roughness}|${metalness}`;
    let m = materialCache.get(key);
    if (!m) {
      m = new T.MeshStandardMaterial({ color, roughness, metalness });
      materialCache.set(key, m);
    }
    return m;
  };
  const mesh = (g: any, geo: any, mat: any, p: [number, number, number], r: [number, number, number] = [0,0,0], s: [number, number, number] = [1,1,1]) => {
    const m = new T.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r); m.scale.set(...s);
    m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
  };
  // 2026/12/07 軽量化: 小さな装飾球は分割数を下げても輪郭がほぼ変わらないため、
  // 大きさに応じて分割数を選ぶ (大きな球は従来寄りの分割を残す)。
  const orb = (g: any, color: number, p: [number,number,number], s: [number,number,number], rough = 0.62) =>
    mesh(g, Math.max(s[0], s[1], s[2]) >= 0.15 ? new T.SphereGeometry(1, 14, 10) : new T.SphereGeometry(1, 10, 8), material(color, rough), p, [0,0,0], s);
  const bar = (g: any, color: number, p: [number,number,number], s: [number,number,number], r: [number,number,number] = [0,0,0], metal = 0) =>
    mesh(g, new T.BoxGeometry(1,1,1), material(color, 0.48, metal), p, r, s);
  const ring = (g: any, color: number, p: [number,number,number], radius: number, tube: number, rx = Math.PI/2) =>
    mesh(g, new T.TorusGeometry(radius, tube, 7, 22), material(color, 0.38, 0.3), p, [rx,0,0]);
  const spike = (g: any, color: number, p: [number,number,number], radius: number, height: number, r: [number,number,number] = [0,0,0]) =>
    mesh(g, new T.ConeGeometry(radius,height,8), material(color,0.55,0.08), p,r);
  // 2026/12/07 軽量化: 細い管は分割数を下げても曲線の見た目がほぼ変わらない。
  const tube = (g: any, color: number, points: [number,number,number][], radius: number, rough = 0.65) => {
    const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
    const segments: [number, number] = radius >= 0.04 ? [20, 7] : [14, 6];
    return mesh(g, new T.TubeGeometry(curve, segments[0], radius, segments[1], false), material(color,rough), [0,0,0]);
  };
  const wrap = (name: string, detail: (g: any, opts: any) => void) => {
    const original = w[name];
    if (typeof original !== 'function' || original.__lateSculpted) return;
    const enhanced = function(this: any, ...args: any[]) {
      const g = original.apply(this,args);
      if (g && typeof g.add === 'function') {
        materialCache = new Map();
        const before = new Set(g.children);
        detail(g,args[0] || {});
        // 2026/12/07 軽量化: 追加した装飾だけを同じマテリアル同士で結合し、
        // 描画回数を減らす (本体側の目など、まばたき対象のメッシュには触らない)。
        const added = g.children.filter((c: any) => !before.has(c));
        if (added.length >= 2 && typeof w.mergeStaticPropMeshes === 'function') {
          const tmp = new T.Group();
          added.forEach((c: any) => tmp.add(c));
          w.mergeStaticPropMeshes(tmp);
          [...tmp.children].forEach((c: any) => g.add(c));
        }
      }
      return g;
    };
    enhanced.__lateSculpted = true;
    w[name] = enhanced;
  };

  // STAGE 9 — each crab guard gets a different heraldic silhouette.
  wrap('buildCrabGuardOne', g => {
    const gold = material(0xd9ad55,0.34,0.62);
    for (let i=0;i<3;i++) bar(g,0xb38b49,[-0.22+i*0.22,0.88,[0.41,0.465,0.41][i]],[0.055,0.22,0.035],[0,0,(i-1)*0.18],0.4); // 2026/12/03 修正(du): 甲羅の表面に載せる
    orb(g,0x25152e,[0,0.38,-0.28],[0.22,0.12,0.18]);
    ring(g,0xd9ad55,[0,0.68,0.02],0.52,0.018); // 2026/12/03 修正(du): 甲羅の半径(0.498)より大きく
    spike(g,0xd9ad55,[-0.55,0.76,0.22],0.11,0.3,[0,0,0.8]);
    mesh(g,new T.BoxGeometry(0.13,0.42,0.08),gold,[0.55,0.62,-0.02],[0,0,-0.35]); // 2026/12/03 修正(du): 甲羅の側面に出す
  });
  wrap('buildCrabGuardOneEvolved', g => { ring(g,0xb99aff,[0,0.88,0],0.72,0.025); for(let i=0;i<3;i++) spike(g,0xcbb8ff,[-0.3+i*0.3,1.15,-0.08],0.07,0.25); });
  wrap('buildCrabGuardTwo', g => {
    ring(g,0x7bdcff,[0,0.68,0],0.52,0.022); // 2026/12/03 修正(du): 甲羅の半径(0.498)より大きく
    for(let i=0;i<3;i++) orb(g,0x6bcfff,[-0.24+i*0.24,0.93,[0.37,0.44,0.37][i]],[0.045,0.045,0.045],0.22); // 2026/12/03 修正(du): 甲羅の表面に載せる
    spike(g,0x8ce6ff,[-0.57,0.76,0.2],0.075,0.32,[0,0,0.55]);
    spike(g,0x8ce6ff,[0.57,0.76,0.2],0.075,0.32,[0,0,-0.55]);
    bar(g,0x275477,[0,0.34,-0.38],[0.34,0.12,0.06]); // 2026/12/03 修正(du): 背面のバーも甲羅の後ろに出す
  });
  wrap('buildCrabGuardTwoEvolved', g => { ring(g,0x9beaff,[0,0.91,0],0.72,0.025); orb(g,0xb8f4ff,[0,1.23,0],[0.12,0.12,0.12],0.18); });
  wrap('buildCrabGuardThree', g => {
    // Banner with a raised leaf crest and stitched border.
    bar(g,0x315d32,[0.17,1.1,-0.22],[0.34,0.38,0.035],[0,0,-0.12]);
    bar(g,0xd7c46c,[0.17,1.1,-0.19],[0.025,0.36,0.012]);
    for(let i=0;i<3;i++) orb(g,0x9acb63,[0.05+i*0.12,1.1, -0.17],[0.035,0.035,0.018]);
    tube(g,0x7fb84d,[[-0.18,0.88,-0.22],[-0.04,1.04,-0.22],[0.08,1.2,-0.22]],0.018);
    ring(g,0xb2d66a,[0,0.67,0],0.52,0.018); // 2026/12/03 修正(du): 甲羅の半径(0.498)より大きく
  });
  wrap('buildCrabGuardThreeEvolved', g => { bar(g,0xd9e9a0,[0.2,1.17,-0.24],[0.42,0.48,0.025],[0,0,-0.18]); ring(g,0x9edb73,[0,0.95,0],0.7,0.025); });
  wrap('buildCrabLord', (g,opts) => {
    const gold = material(0xe7bf62,0.3,0.72);
    // Royal abdominal plates, layered pauldrons and a face guard.
    // 2026/12/03 修正(du): 腹板を甲羅の下の前面に出す(zは球面から計算。甲羅はy=0.678まで)。
    const plateZ = [0.51, 0.61, 0.68, 0.735];
    for(let i=0;i<4;i++) bar(g,0x7e2143,[0,0.34+i*0.095,plateZ[i]],[0.42-i*0.045,0.055,0.035],[0,0,0]);
    for(const x of [-0.92,0.92]) {
      orb(g,0x9b3154,[x,1.05,0.18],[0.28,0.2,0.25]);
      ring(g,0xe7bf62,[x,1.05,0.18],0.23,0.022);
      spike(g,0xe7bf62,[x*1.08,1.35,0.08],0.12,0.34,[0,0,x<0?0.25:-0.25]);
    }
    bar(g,0xe7bf62,[0,0.98,0.81],[0.5,0.1,0.045],[0,0,0],0.7); // 2026/12/03 修正(du): 甲羅の前面(z=0.792)の前に出す
    orb(g,opts?.ally?0x9a526c:0xff3c54,[0,0.98,0.84],[0.075,0.075,0.025],0.2);
    tube(g,0x4d1029,[[-0.38,0.18,-0.47],[-0.3,-0.02,-0.52],[0,-0.1,-0.54],[0.3,-0.02,-0.52],[0.38,0.18,-0.47]],0.045);
  });
  wrap('buildCrabLordEvolved', g => { ring(g,0xffd77b,[0,1.02,0],1.02,0.035); for(let i=0;i<7;i++){const a=i*Math.PI*2/7; spike(g,0xffe29a,[Math.cos(a)*0.34,1.9,Math.sin(a)*0.34],0.08,0.32);} orb(g,0xff526b,[0,1.55,0.72],[0.13,0.13,0.04],0.2); });

  // STAGE 11 — rice-ball monarch: nori, grains, pickled plum and ceremonial cord.
  wrap('buildOnigiriLord', (g,opts) => {
    // 2026/12/03 修正(du): 全部、回転した本体の正面(z=0.5*r(y))の前に出す。
    // r(y)=1.0+(y-0.225)/1.65*0.12(本体)。海苔の帯はy=0.48で半径1.177。
    const nori = material(0x172d26,0.82);
    mesh(g,new T.SphereGeometry(1,18,14),nori,[0,0.42,0.53],[0,0,0],[0.31,0.2,0.055]);
    for(let i=0;i<18;i++){const x=((i%6)-2.5)*0.075;const y=0.62+Math.floor(i/6)*0.055;orb(g,0xffffff,[x,y,0.53],[0.012,0.018,0.009],0.3);}
    // 2026/12/11 修正: 頬の赤い丸が間の抜けた印象だったため、帯の宝玉へ移した。
    orb(g,0xb82e46,[0.52,0.6,0.55],[0.1,0.08,0.09],0.28);
    // 三角の帯(本体と同じ向き。頂点が海苔の帯の頂点にそろう)。
    mesh(g,new T.TorusGeometry(1.25,0.018,8,3),material(0xd9b86a,0.38,0.3),[0,0.48,0],[Math.PI/2,0,Math.PI/6]);
    if(!opts?.ally) orb(g,0x2a1820,[-0.52,0.6,0.55],[0.035,0.035,0.018],0.3);
  });
  // 2026/12/03 修正(du): 帯を三角にして海苔の帯(y=0.6で半径1.167)に巻く。宝珠を正面に出す。
  // トゲはy=1.08で口・ひげ・目に重なるので外す。R=1.08だと海苔の帯の中に入るので1.25にする。
  wrap('buildOnigiriLordEvolved', g => { mesh(g,new T.TorusGeometry(1.25,0.025,8,3),material(0xf2d58a,0.38,0.3),[0,0.6,0],[Math.PI/2,0,Math.PI/6]); orb(g,0xff6576,[0.58,0.62,0.55],[0.09,0.09,0.09],0.22); });

  // STAGE 12 — chestnut rider / mimic / bog creature.
  wrap('buildChestnutRiderBoss', (g,opts) => {
    const bronze=material(0x8c552e,0.42,0.38);
    for(let i=0;i<5;i++) spike(g,0x6b3824,[-0.28+i*0.14,0.94,0.02],0.055,0.2,[0,0,(i-2)*0.12]);
    ring(g,0xd7a35b,[0,0.52,0],0.42,0.024);
    bar(g,0x4a2c24,[0,0.26,0.34],[0.34,0.12,0.06]);
    for(const x of [-0.28,0.28]) { orb(g,0x9b6337,[x,0.48,0.32],[0.13,0.17,0.12]); orb(g,0xd9b27a,[x,0.5,0.43],[0.035,0.05,0.02],0.35); }
    mesh(g,new T.CylinderGeometry(0.035,0.05,0.52,8),bronze,[0.48,0.78,-0.08],[0,0,-0.2]);
  });
  wrap('buildChestnutRiderBossEvolved', g => { ring(g,0xffd88a,[0,0.65,0],0.72,0.028); for(let i=0;i<6;i++) spike(g,0xffd88a,[-0.36+i*0.144,1.16,-0.02],0.06,0.28); });
  wrap('buildStage12Mimic', g => {
    // Hinged-looking lid, teeth and brass corner guards.
    // 2026/12/03 修正(du): フタのバーをフタの上面(y=1.25)に載せ、金具・歯・宝珠をフタの前面(z=0.48)に出す。
    bar(g,0x9d713d,[0,1.25,0],[0.94,0.08,0.72],[0,0,0]);
    bar(g,0xd5b36b,[-0.43,0.55,0.47],[0.12,0.34,0.05]); bar(g,0xd5b36b,[0.43,0.55,0.47],[0.12,0.34,0.05]);
    for(let i=0;i<7;i++) spike(g,0xffe7c2,[-0.3+i*0.1,0.73,0.48],0.035,0.1,[Math.PI,0,0]);
    orb(g,0xf1c75b,[0,0.55,0.47],[0.1,0.07,0.035],0.25);
  });
  wrap('buildStage12BogPool', g => {
    const slime=material(0x527b43,0.28);
    for(let i=0;i<7;i++){const a=i*Math.PI*2/7;orb(g,0x83b85b,[Math.cos(a)*0.4,0.18+(i%2)*0.06,Math.sin(a)*0.35],[0.12,0.08,0.1],0.25);}
    mesh(g,new T.TorusGeometry(0.48,0.025,8,32),slime,[0,0.12,0],[Math.PI/2,0,0]);
    for(let i=0;i<4;i++) orb(g,0xd4e68b,[-0.28+i*0.18,0.28,0.16],[0.025,0.025,0.025],0.18);
  });

  // STAGES 14-16 — snow sweets, squid, tofu and steamed dumpling identities.
  wrap('buildIceStrawberrySpirit', g => {
    // 2026/12/03 修正(du): 氷の粒を20面体(0.44,y方向1.15)@y=0.48の表面に載せる(zは表面から計算)。
    for(let i=0;i<13;i++){const a=i*2.4;const y=0.25+(i%4)*0.13;const ox=Math.cos(a)*0.26;const cross=0.44*Math.sqrt(Math.max(0,1-((y-0.48)/0.506)*((y-0.48)/0.506)));const oz=Math.sqrt(Math.max(0,cross*cross-ox*ox))+0.005;orb(g,0xfff0d8,[ox,y,oz],[0.018,0.028,0.012],0.28);}
    for(let i=0;i<5;i++) spike(g,0x70b86b,[-0.16+i*0.08,0.95,0],0.045,0.18,[0,0,(i-2)*0.2]);
    ring(g,0xaeeaff,[0,0.35,0],0.43,0.018);
  });
  wrap('buildSoftServeSlime', g => {
    tube(g,0xfff4dc,[[0,0.48,0.2],[0.14,0.58,0.2],[0.12,0.72,0.2],[-0.04,0.81,0.2],[-0.13,0.94,0.2],[0.02,1.04,0.2]],0.105,0.28);
    ring(g,0xd7a96a,[0,0.2,0],0.34,0.025);
    for(let i=0;i<5;i++) orb(g,0xf3c9d4,[-0.2+i*0.1,0.42,0.28],[0.018,0.018,0.018],0.3);
  });
  wrap('buildIceHeadachePrincess', g => {
    const ice=material(0x9fe6ff,0.2,0.18);
    for(let i=0;i<7;i++){const a=(i/7)*Math.PI*2;spike(g,0xc8f4ff,[Math.cos(a)*0.32,1.12,Math.sin(a)*0.25],0.07,0.34,[0,0,Math.cos(a)*0.25]);}
    mesh(g,new T.TorusGeometry(0.36,0.035,8,28),ice,[0,0.95,0],[Math.PI/2,0,0]);
    orb(g,0x5ec8f0,[0,1.6,0.27],[0.09,0.12,0.035],0.2); // 2026/12/03 修正(du): 胸の宝石は胴体(y=1.649,r=0.26)に載せる
    for(const x of [-0.23,0.23]) spike(g,0x8be2ff,[x,0.48,0.2],0.055,0.28,[0,0,x<0?0.3:-0.3]);
  });
  wrap('buildDriedPersimmonGolem', g => {
    const stem=material(0x63432a,0.8);
    mesh(g,new T.CylinderGeometry(0.035,0.055,0.28,7),stem,[0,1.02,0]);
    for(let i=0;i<6;i++){const a=i*Math.PI/3; tube(g,0xc77a32,[[Math.cos(a)*0.08,0.9,0.22+Math.sin(a)*0.04],[Math.cos(a)*0.19,0.66,0.23+Math.sin(a)*0.04],[Math.cos(a)*0.25,0.4,0.2+Math.sin(a)*0.04]],0.018,0.85);}
    ring(g,0xe3a04d,[0,0.38,0],0.38,0.02);
    orb(g,0x4a2818,[0,0.7,0.28],[0.07,0.035,0.025],0.4);
  });
  wrap('buildSurumen', g => {
    for(let i=0;i<8;i++){const a=(i/8)*Math.PI*2; tube(g,0xe9d2b0,[[Math.cos(a)*0.12,0.42,Math.sin(a)*0.1],[Math.cos(a)*0.25,0.2,Math.sin(a)*0.22],[Math.cos(a)*0.34,0.05,Math.sin(a)*0.3]],0.027,0.72);}
    for(let i=0;i<3;i++) bar(g,0x6b4d3d,[0,0.62+i*0.1,0.16],[0.34-i*0.04,0.025,0.02],[0,0,0.08]);
    orb(g,0x291d1b,[-0.08,0.76,0.2],[0.025,0.045,0.02],0.25); orb(g,0x291d1b,[0.08,0.76,0.2],[0.025,0.045,0.02],0.25);
  });
  wrap('buildKoyaTofuGeneral', g => {
    for(let i=0;i<4;i++) bar(g,0xe9dfc7,[-0.24+i*0.16,0.42,0.27],[0.11,0.28,0.08],[0,0,(i-1.5)*0.08]);
    const crest=material(0xb28a48,0.38,0.55);
    mesh(g,new T.TorusGeometry(0.25,0.025,8,24),crest,[0,0.95,0],[Math.PI/2,0,0]);
    for(let i=0;i<3;i++) orb(g,0x8c6b40,[-0.13+i*0.13,0.94,0.03],[0.025,0.035,0.025],0.35);
  });
  wrap('buildAlmondTofuSprite', g => {
    orb(g,0xf4e3c9,[0,0.83,0],[0.11,0.09,0.1],0.25);
    // 2026/12/03 修正(du): 飾りを豆腐の箱(0.82x0.68x0.7)の面に載せる(光線で面までの距離を計算)。
    // 丸いリングは四角い箱に巻けないので外す。笑顔の管を前面(z=0.35)の前に出す。
    for(let i=0;i<6;i++){const a=i*Math.PI/3;const ca=Math.cos(a),sa=Math.sin(a);const d=Math.min(0.41/Math.abs(ca),0.35/Math.abs(sa));orb(g,0xd9b7a2,[ca*(d+0.01),0.4,sa*(d+0.01)],[0.035,0.035,0.025],0.35);}
    tube(g,0x8c5b47,[[-0.18,0.23,0.36],[0,0.16,0.36],[0.18,0.23,0.36]],0.012,0.5);
  });
  wrap('buildXiaolongbaoBomb', g => {
    for(let i=0;i<8;i++){const a=i*Math.PI/4; tube(g,0xe9d4ad,[[0,0.9,0.05],[Math.cos(a)*0.1,1.02,0.05],[Math.cos(a)*0.22,0.9,0.05]],0.018,0.8);}
    orb(g,0x8d4935,[0,1.05,0.05],[0.06,0.06,0.06],0.4);
    ring(g,0xe9cfa4,[0,0.38,0],0.47,0.022); // 2026/12/03 修正(du): 体の半径(0.455)より大きく
    // 2026/12/03 修正(du): オーブを球面に載せる(z=sqrt(0.44^2-x^2)+0.005)。
    for(let i=0;i<4;i++){const ox=-0.18+i*0.12;orb(g,0xfff1d6,[ox,0.56,Math.sqrt(Math.max(0,0.44*0.44-ox*ox))+0.005],[0.015,0.015,0.012],0.25);}
  });
  wrap('buildDragonBeardCandySpirit', g => {
    const sugar=material(0xffe6ef,0.28);
    for(let i=0;i<9;i++){const x=-0.32+i*0.08; tube(g,0xffe8f0,[[x,0.75,0.12],[x+(i%2?0.06:-0.06),0.45,0.15],[x*0.72,0.18,0.2]],0.012,0.3);}
    mesh(g,new T.TorusGeometry(0.2,0.025,7,24),sugar,[0.12,0.84,-0.5],[Math.PI/2,0,0]); // 2026/12/03 修正(du): リングを胴体の管に巻く(管の中心(0.15,0.8,-0.45)付近)
    // 2026/12/03 修正(du): オーブを頭の前面(y=0.42)に載せる(zは頭の球面から計算)。
    for(let i=0;i<5;i++){const ox=-0.16+i*0.08;orb(g,0xfff8fb,[ox,0.42,0.85+0.312*Math.sqrt(Math.max(0,0.654-(ox/0.24)*(ox/0.24)))+0.005],[0.025,0.025,0.025],0.18);}
  });
})();
