/* =========================================================
   island-grass.ts — 島の草（試作）
   InstancedMesh で草を1回の描画で揺らす。
   配置は島の草地のうち、広場と建物を避けた環状エリアだけ。
   数値・判定・報酬・解放条件・セーブ形式には触らない見た目だけの部品。
========================================================= */

function islandGrassMulberry32(seed: number): () => number {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createIslandGrassBladeGeometry(): any {
  // 幅0.12m、高さ1m、高さ方向に4分割。根元を y=0、先を y=1 にする
  const geo = new THREE.PlaneGeometry(0.12, 1, 1, 4);
  geo.translate(0, 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setX(i, pos.getX(i) * (1 - y * 0.85)); // 先細り
  }
  geo.computeVertexNormals();
  return geo;
}

/** 島の草を作る。戻り値は mesh、update(時刻)、setWindStrength(値) */
function createIslandGrass(): { mesh: any; update: (t: number) => void; setWindStrength: (v: number) => void } {
  const COUNT = 900; // 実機指摘（高く濃くて気持ち悪い）を受けて3000→900へ減らした
  const INNER_RADIUS = 7.6;  // 広場（半径6.6）の外側
  const OUTER_RADIUS = 12.6; // 草地（半径13.4）の内側
  // 建物の中心。草が建物や入口の邪魔にならないよう、この周りは避ける
  const AVOID = [
    { x: -6.5, z: -2.6, r: 2.6 }, // 食材合成屋
    { x: 6.5, z: -2.6, r: 2.6 },  // どうぐや
    { x: 0, z: -6.6, r: 2.6 },    // ダイヤショップ
    { x: 0, z: 0, r: 7.0 },       // 広場と噴水
  ];
  const wind = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.06 },
  };
  const material = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader: any) => {
    shader.uniforms.uTime = wind.uTime;
    shader.uniforms.uWindStrength = wind.uWindStrength;
    shader.vertexShader = 'uniform float uTime;\nuniform float uWindStrength;\n'
      + 'varying float vBladeY;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n'
        + 'vBladeY = clamp(position.y, 0.0, 1.0);')
      .replace('#include <project_vertex>', `
        vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        float bend = vBladeY * vBladeY;
        float phase = mvPosition.x * 0.35 + mvPosition.z * 0.45;
        float wave = sin(uTime * 1.8 + phase) * 0.6 + sin(uTime * 3.1 + phase * 1.7) * 0.4;
        mvPosition.x += wave * bend * uWindStrength;
        mvPosition.z += cos(uTime * 1.3 + phase) * bend * uWindStrength * 0.35;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = 'varying float vBladeY;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n' + 'diffuseColor.rgb *= mix(0.55, 1.15, vBladeY);');
  };

  const mesh = new THREE.InstancedMesh(createIslandGrassBladeGeometry(), material, COUNT);
  const rand = islandGrassMulberry32(12345);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let placed = 0;
  let guard = 0;
  while (placed < COUNT && guard < COUNT * 30) {
    guard++;
    // 環状エリアに均一に置く
    const r = Math.sqrt(
      INNER_RADIUS * INNER_RADIUS
      + rand() * (OUTER_RADIUS * OUTER_RADIUS - INNER_RADIUS * INNER_RADIUS));
    const a = rand() * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (AVOID.some((spot) => {
      const dx = x - spot.x;
      const dz = z - spot.z;
      return dx * dx + dz * dz < spot.r * spot.r;
    })) continue;
    dummy.position.set(x, 0.03, z); // 草地の表面の高さ
    dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI, (rand() - 0.5) * 0.25);
    dummy.scale.set(0.7 + rand() * 0.4, 0.25 + rand() * 0.2, 1); // 短くして主人公や村人を隠さない
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);
    color.setHSL(0.27 + rand() * 0.05, 0.45, 0.45 + rand() * 0.13); // 明るく軽い色
    mesh.setColorAt(placed, color);
    placed++;
  }
  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;

  return {
    mesh,
    update(elapsedSeconds: number) { wind.uTime.value = elapsedSeconds; },
    setWindStrength(value: number) { wind.uWindStrength.value = value; },
  };
}

(window as any).createIslandGrass = createIslandGrass;
