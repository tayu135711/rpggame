/* =========================================================
   field-grass.ts — フィールド（迷宮・探索エリア）の草
   InstancedMesh で草を1回の描画で揺らす。
   配置は通路の真ん中を避けて壁際に寄せ、短くまばらに置く。
   数値・判定・報酬・解放条件・セーブ形式には触らない見た目だけの部品。
   島には置かない（実機指摘「くさ気持ち悪いかも」で島から外した）。
========================================================= */

function fieldGrassMulberry32(seed: number): () => number {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createFieldGrassBladeGeometry(): any {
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

/**
 * フィールドの草を作る。cols×rows セル（1セル cellSize m）の迷宮全体に、
 * セルの中心（通路の真ん中）から離れた壁際へまばらに置く。
 * 戻り値は mesh、update(時刻)、setWindStrength(値)
 */
function createFieldGrass(cols: number, rows: number, cellSize: number):
  { mesh: any; update: (t: number) => void; setWindStrength: (v: number) => void } {
  const COUNT = 600;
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

  const mesh = new THREE.InstancedMesh(createFieldGrassBladeGeometry(), material, COUNT);
  const rand = fieldGrassMulberry32(20261218);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const width = cols * cellSize;
  const depth = rows * cellSize;
  let placed = 0;
  let guard = 0;
  while (placed < COUNT && guard < COUNT * 40) {
    guard++;
    const x = (rand() - 0.5) * width;
    const z = (rand() - 0.5) * depth;
    // セルの中心（通路の真ん中）からは離し、壁際に寄せる。
    // 敵・宝箱・ギミックはセルの中心付近にあるため、視界を塞がない。
    const cellX = ((x + width / 2) % cellSize) - cellSize / 2;
    const cellZ = ((z + depth / 2) % cellSize) - cellSize / 2;
    if (Math.abs(cellX) < 1.3 && Math.abs(cellZ) < 1.3) continue;
    dummy.position.set(x, 0.02, z);
    dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI, (rand() - 0.5) * 0.25);
    // 短くして主人公や敵を隠さない
    dummy.scale.set(0.7 + rand() * 0.4, 0.25 + rand() * 0.2, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);
    // 明るく軽い色
    color.setHSL(0.27 + rand() * 0.05, 0.45, 0.45 + rand() * 0.13);
    mesh.setColorAt(placed, color);
    placed++;
  }
  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.castShadow = false; // 影は付けない（重くなるため）
  mesh.receiveShadow = true;

  return {
    mesh,
    update(elapsedSeconds: number) { wind.uTime.value = elapsedSeconds; },
    setWindStrength(value: number) { wind.uWindStrength.value = value; },
  };
}

(window as any).createFieldGrass = createFieldGrass;
