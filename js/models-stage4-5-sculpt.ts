/* Stage 4-5 character-specific sculpt recovery + refinement. */
(function installStage4To5SculptPass() {
  const w = window as any, T = THREE;
  if (!T || w.__stage4To5SculptPassInstalled) return;
  w.__stage4To5SculptPassInstalled = true;
  const material = (color: number, roughness = 0.65, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
  const mesh = (g: any, geo: any, mat: any, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const m = new T.Mesh(geo, mat); m.position.set(x,y,z); m.rotation.set(rx,ry,rz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
  };
  const sphere = (g: any,c:number,x:number,y:number,z:number,sx:number,sy:number,sz:number) => { const m=mesh(g,new T.SphereGeometry(1,12,10),material(c),x,y,z);m.scale.set(sx,sy,sz);return m; };
  const tube = (g:any,c:number,pts:number[][],r:number) => mesh(g,new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p))),18,r,7,false),material(c),0,0,0);
  const wrap = (name:string, detail:(g:any)=>void) => { const original=w[name]; if(typeof original!=='function'||original.__sculpted45)return; const fn=function(this:any,...args:any[]){const g=original.apply(this,args);if(g&&g.add)detail(g);return g;};fn.__sculpted45=true;w[name]=fn; };
  // Crabman: articulated abdomen plates, knuckle joints, shell ridges and whisker-like feelers.
  wrap('buildCrabMan',g=>{
    for(let i=0;i<4;i++){const y=0.24+i*0.075;mesh(g,new T.BoxGeometry(0.38-i*0.045,0.045,0.055),material(0x8e3022,0.58),0,y,0.2,0,0,0);}
    for(const side of [-1,1]){sphere(g,0xe56b43,side*0.31,0.37,0.05,0.1,0.1,0.1);tube(g,0x9e3c2b,[[side*0.2,0.32,0],[side*0.39,0.25,0.02],[side*0.49,0.35,0.04]],0.035);}
    for(let i=0;i<3;i++)mesh(g,new T.TorusGeometry(0.14+i*0.035,0.012,5,16,Math.PI*0.65),material(0xffb071,0.48),0,0.58,0.02,0,0,(i-1)*0.18);
    tube(g,0x54251e,[[-0.08,0.82,0],[-0.16,0.94,0.02],[-0.21,0.96,0.02]],0.012);tube(g,0x54251e,[[0.08,0.82,0],[0.16,0.94,0.02],[0.21,0.96,0.02]],0.012);
  });
  wrap('buildCrabManEvolved',g=>{mesh(g,new T.TorusGeometry(0.48,0.035,7,24),material(0xf2c36b,0.3,0.45),0,0.48,0,Math.PI/2);for(let i=0;i<3;i++)mesh(g,new T.ConeGeometry(0.045,0.18,5),material(0xffd77a,0.35,0.3),-0.16+i*0.16,0.93,0);});
  wrap('buildKeganiMan',g=>{
    const hair=material(0x5b3025,0.92);
    for(let i=0;i<18;i++){const a=i*2.399,r=0.34+(i%3)*0.035;const x=Math.cos(a)*r,z=Math.sin(a)*r;const h=0.13+(i%4)*0.035;mesh(g,new T.ConeGeometry(0.018,h,4),hair,x,0.55+(i%5)*0.07,z,Math.cos(a)*0.55,0,Math.sin(a)*0.55);}
    for(let i=0;i<5;i++)mesh(g,new T.BoxGeometry(0.36-i*0.035,0.055,0.06),material(0x75412e,0.78),0,0.18+i*0.07,0.25);
    for(const s of [-1,1]){sphere(g,0x9a4b35,s*0.38,0.42,0.05,0.14,0.12,0.13);tube(g,0x6b3328,[[s*0.28,0.3,0.05],[s*0.48,0.2,0.08],[s*0.57,0.34,0.1]],0.055);}
  });
  wrap('buildKeganiManEvolved',g=>{mesh(g,new T.TorusGeometry(0.58,0.045,8,24),material(0xe5b75b,0.3,0.5),0,0.52,0,Math.PI/2);for(let i=0;i<5;i++)mesh(g,new T.ConeGeometry(0.055,0.22,5),material(0xeac16b,0.32,0.35),-0.3+i*0.15,1.0,0.02);});
  // Water echo: layered translucent fins, suspended droplets and a clear flowing silhouette.
  wrap('buildWaterEcho',g=>{
    const water=new T.MeshStandardMaterial({color:0x82e7f4,roughness:0.18,metalness:0.12,transparent:true,opacity:0.58});
    for(let i=0;i<3;i++){const fin=mesh(g,new T.SphereGeometry(0.24,12,10),water,-0.2+i*0.2,0.48+(i%2)*0.13,-0.12);fin.scale.set(0.38,1.25,0.22);fin.rotation.z=(i-1)*0.42;}
    for(let i=0;i<5;i++){const a=i*2.4;const d=sphere(g,0xb9f6ff,Math.cos(a)*0.34,0.72+(i%2)*0.16,Math.sin(a)*0.22,0.035,0.055,0.035);d.material.transparent=true;d.material.opacity=0.72;}
    tube(g,0x9ceefa,[[-0.35,0.2,0],[-0.5,0.36,0.02],[-0.42,0.55,0.04]],0.018);tube(g,0x9ceefa,[[0.32,0.22,0],[0.49,0.39,0.02],[0.4,0.58,0.04]],0.018);
  });
  wrap('buildWaterEchoEvolved',g=>{mesh(g,new T.TorusGeometry(0.48,0.02,6,24),new T.MeshBasicMaterial({color:0x9df4ff,transparent:true,opacity:0.7}),0,0.55,0,Math.PI/2);sphere(g,0xe3ffff,0,1.03,0,0.08,0.1,0.08);});
  // Sea spirit: pearl-shell chest ornament, coral crown, flowing water mantle and pearls.
  wrap('buildSeaSpirit',g=>{
    const shell=material(0xf1d9cb,0.28,0.18);
    mesh(g,new T.SphereGeometry(0.2,16,12),shell,0,0.72,0.36).scale.set(0.82,0.72,0.25); // 2026/12/03 修正(du): 貝殻をはっきり見せる(円錐の表面z=0.349の前に出す)
    for(let i=0;i<5;i++){const a=Math.PI+i*Math.PI/4;mesh(g,new T.TorusGeometry(0.12+i*0.018,0.009,5,18,Math.PI*0.7),material(0xf7c9d4,0.35),Math.cos(a)*0.13,0.72+Math.sin(a)*0.12,0.34,0,0,a);}
    const coral=material(0xff8c9c,0.42);tube(g,0xff9aa9,[[-0.2,1.08,0],[-0.28,1.23,0],[-0.38,1.3,0]],0.025);tube(g,0xff9aa9,[[0,1.1,0],[0.02,1.3,0],[0.12,1.38,0]],0.025);tube(g,0xff9aa9,[[0.2,1.08,0],[0.28,1.23,0],[0.38,1.29,0]],0.025);
    tube(g,0x75d8ec,[[-0.34,0.55,-0.05],[-0.52,0.38,-0.12],[-0.43,0.16,-0.18]],0.045);tube(g,0x75d8ec,[[0.34,0.55,-0.05],[0.52,0.38,-0.12],[0.43,0.16,-0.18]],0.045);
    for(let i=0;i<7;i++){const a=i*2.399;sphere(g,0xfff1dc,Math.cos(a)*0.4,0.35+(i%3)*0.17,Math.sin(a)*0.25,0.035,0.035,0.035);}
  });
  wrap('buildSeaSpiritEvolved',g=>{mesh(g,new T.TorusGeometry(0.64,0.025,7,28),material(0xd4f7ff,0.22,0.25),0,0.66,0,Math.PI/2);for(let i=0;i<7;i++){const a=i*Math.PI*2/7;mesh(g,new T.ConeGeometry(0.035,0.18,5),material(0xffb4c4,0.35),Math.cos(a)*0.32,1.36,Math.sin(a)*0.32);}});
})();
