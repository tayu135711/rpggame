/* =========================================================
   maze-stage13.js — ステージ13: 桜餅の記憶
   2026/08/17 新規追加

   桜餅が自分の過去と向き合う、夕焼け色の記憶の島。
   村→一本道に近い迷宮→記憶喰らいの祭壇という、物語を追いやすい構成にする。
========================================================= */

const STAGE13_VILLAGE_SEED = 1300100;
const STAGE13_F1_SEED      = 1300200;
const STAGE13_BOSS_SEED    = 1300300;
const STAGE13_BOSS_TYPE_IDX = 42;

/* ---------------------------------------------------------
   2026/12/13 追加(ステージ13刷新・主役ギミック):
   「焼きいもの香りの回廊」。迷宮全体が焼きいも屋台の香りに満ち、
   香りの筋(湯気の粒子)が本線の道筋をほのかに示す。枝にそれる
   香りの先には記憶のかけら3つがあり、そろえると祭壇前の
   記憶の扉が開いて限定会話と隠し報酬(金の宝箱・★4上限)が出る。
   香りは案内だけで、たどらなくても本線は通れる(失敗要素なし)。
   ふしぎな渦(ランダムワープ)とは併存する。粒子は点光源を持たない
   (THREE.Points 1つで描く。重さ対策)。
--------------------------------------------------------- */
const STAGE13_FRAGMENT_FLAGS: string[] = [
  'stage13MemoryFragment1', 'stage13MemoryFragment2', 'stage13MemoryFragment3',
];
const STAGE13_MEMORY_DOOR_CHEST_ID = 'hidden-13-memory-door-chest';

interface Stage13ScentParticle {
  ax: number; az: number; bx: number; bz: number;
  phase: number; speed: number; y: number;
  r?: number; g?: number; b?: number;
}
let stage13ScentParticles: Stage13ScentParticle[] = [];
let stage13ScentPoints: any = null;
let stage13ScentTime = 0;
let stage13MemoryDoorPanel: any = null;
// 2026/12/16 追加(モーション点検ループ13): 記憶の扉板の開封演出。
// 二値消失+破棄漏れだったため、短く沈めてから dispose する。
let stage13MemoryDoorPanelAnim: { panel: any; t: number; baseY: number } | null = null;
function disposeStage13Object(obj: any): void {
  if (!obj || typeof obj.traverse !== 'function') return;
  obj.traverse((o: any) => {
    if (o.geometry && o.geometry.dispose) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    mats.forEach((m: any) => { if (m && m.dispose) m.dispose(); });
  });
}
function updateStage13MemoryDoorPanelAnim(dt: number): void {
  const anim = stage13MemoryDoorPanelAnim;
  if (!anim) return;
  // 2026/12/24 修正(周O): 場面が変わったら破棄済みの扉板を動かし続けない
  if (typeof currentStageNo !== 'undefined' && currentStageNo !== 13) {
    stage13MemoryDoorPanelAnim = null;
    return;
  }
  anim.t = Math.min(1, anim.t + Math.max(0, dt || 0) / 0.5);
  const k = anim.t * anim.t * (3 - 2 * anim.t);
  // 扉板(高さ2.25)が地面へ沈んで金箱が見える形。開く条件・中身は不変。
  anim.panel.position.y = anim.baseY - k * 2.3;
  if (anim.t >= 1) {
    if (anim.panel.parent) anim.panel.parent.remove(anim.panel);
    disposeStage13Object(anim.panel);
    stage13MemoryDoorPanelAnim = null;
  }
}
let stage13MemoryDoorCell: { r: number; c: number } | null = null;
// 2026/12/18 追加(ステージ13〜17絞る案1): 記憶の扉の梁にかけらの窪みを
// 3つ並べ、集めた分だけ橙に灯す。残り数が扉の見た目で分かる。
// 既存のかけら(八面体)の流用で、点光源は付けない(発光素材のみ)。
let stage13MemoryDoorSockets: any[] = [];

/** 扉の窪みの点灯を、集めたかけらの数に合わせる */
function refreshStage13MemoryDoorSockets(): void {
  const lit = stage13FragmentCount();
  stage13MemoryDoorSockets.forEach((socket, i) => {
    const mat = socket && socket.material;
    if (!mat) return;
    if (i < lit) {
      mat.color.setHex(0xffb36b);
      mat.emissive.setHex(0xff8a3c);
      mat.emissiveIntensity = 0.95;
    } else {
      mat.color.setHex(0x4a2c1c);
      mat.emissive.setHex(0x1c0f08);
      mat.emissiveIntensity = 0.25;
    }
  });
}

if (typeof window !== 'undefined') (window as any).updateStage13MemoryDoorPanelAnim = updateStage13MemoryDoorPanelAnim;

/** 集めた記憶のかけらの数 (純粋関数寄り。storyFlags を読むだけ) */
function stage13FragmentCount(): number {
  if (typeof storyFlags === 'undefined' || !storyFlags) return 0;
  return STAGE13_FRAGMENT_FLAGS.filter(f => !!storyFlags[f]).length;
}

/** 本線(入口→ボスの門)のセル列。入口セルを含む (純粋関数) */
function stage13MainPathCells(grid: any[][], bossCell: { r: number; c: number }): Array<{ r: number; c: number }> {
  const path = (typeof mazeFindPath === 'function') ? mazeFindPath(grid, 0, 0, bossCell.r, bossCell.c) : [];
  return [{ r: 0, c: 0 }, ...path];
}

/** 枝の香りのセル列(入口→かけら のうち本線に無いセルだけ) (純粋関数) */
function stage13BranchCells(grid: any[][], mainPath: Array<{ r: number; c: number }>, target: { r: number; c: number }): Array<{ r: number; c: number }> {
  const mainSet = new Set(mainPath.map(p => `${p.r},${p.c}`));
  const path = (typeof mazeFindPath === 'function') ? mazeFindPath(grid, 0, 0, target.r, target.c) : [];
  return path.filter(p => !mainSet.has(`${p.r},${p.c}`));
}

/**
 * 記憶のかけらの配置セルを選ぶ (2026/12/14 修正・ステージ13見直し)。
 * 台帳の pick は条件を段階的に緩めるため、距離帯・分離距離の条件が
 * 厳しいと minOffPath まで緩めて本線上のセルを返し、枝の淡い桃色の
 * 香りが引けなくなっていた(実測: かけら3つのうち2つが本線上、
 * 桃色粒子は2個だけ)。ここでは本線から外れていること(offPath>=1)
 * だけは最後まで緩めず、距離帯・行き止まり優先の順に緩めて候補を
 * 探す。本線外の候補が皆無のときだけ従来の pick に戻す。
 * 2026/12/14 最終点検: 分離距離を距離帯より先に緩めていたため、
 * かけら2つが隣り合うセル(1,0)・(2,0)に置かれ、枝の探索が
 * 1か所で2つ集まる形になっていた。分離距離は距離帯を広げ切って
 * から緩める。
 */
function stage13PickFragmentCell(
  ledger: any, bandMin: number, bandMax: number
): { r: number; c: number } | null {
  if (!ledger) return null;
  const tiers: Array<{ lo: number; hi: number; minSeparation: number }> = [
    { lo: bandMin, hi: bandMax, minSeparation: 2 },
    { lo: Math.max(0, bandMin - 0.25), hi: Math.min(1, bandMax + 0.25), minSeparation: 2 },
    { lo: 0, hi: 1, minSeparation: 2 },
    { lo: bandMin, hi: bandMax, minSeparation: 1 },
    { lo: 0, hi: 1, minSeparation: 1 },
  ];
  const claims = (typeof ledger.claimsList === 'function') ? ledger.claimsList() : [];
  for (const tier of tiers) {
    const candidates: Array<{ r: number; c: number; deadEnd: boolean }> = [];
    for (let r = 0; r < ledger.rows; r++) {
      for (let c = 0; c < ledger.cols; c++) {
        if (!ledger.walkable(r, c) || ledger.isClaimed(r, c)) continue;
        if (!ledger.offPath[r] || ledger.offPath[r][c] < 1) continue;
        if (!ledger.dist[r] || ledger.dist[r][c] < 2) continue;
        const rt = ledger.ratio(r, c);
        if (rt < tier.lo || rt > tier.hi) continue;
        // 既存のかけら(secret)との隣接だけは最後まで緩めない
        // (他の配置物との分離で候補が尽きても、かけら同士は離す)
        if (claims.some((cl: any) => cl.owner === 'secret'
          && Math.max(Math.abs(cl.r - r), Math.abs(cl.c - c)) < 2)) continue;
        if (tier.minSeparation >= 2 && claims.some((cl: any) =>
          cl.priority >= 40 && Math.max(Math.abs(cl.r - r), Math.abs(cl.c - c)) < 2)) continue;
        candidates.push({ r, c, deadEnd: ledger.isDeadEnd(r, c) });
      }
    }
    if (!candidates.length) continue;
    const deadEnds = candidates.filter(p => p.deadEnd);
    const pool = deadEnds.length ? deadEnds : candidates;
    const chosen = pool[Math.floor(Math.random() * pool.length)]!;
    if (ledger.claim(chosen.r, chosen.c, 'secret')) return { r: chosen.r, c: chosen.c };
  }
  return ledger.pick('secret', {
    bandMin, bandMax, minOffPath: 1, preferDeadEnd: true,
    minSeparation: 2, minDistFromStart: 2,
  });
}

/** 香りの粒子の柔らかい丸テクスチャ(プロシージャル生成・外部画像なし) */
function stage13ScentTexture(): any {
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return null;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/**
 * 香りの粒子を置く。色は2種に絞る(2026/12/18 絞る案6):
 * 本線は暖かい橙、寄り道(枝・隠し部屋の壁への吸い込み)は淡い桃色。
 * 隠し壁への流れは色ではなく密度の濃さで区別する(手がかり1段階目)。
 * segments は [ax,az,bx,bz,colorHex,個数] の列。
 */
function buildStage13Scent(segments: Array<{ ax: number; az: number; bx: number; bz: number; color: number; count: number }>): void {
  stage13ScentParticles = [];
  stage13ScentPoints = null;
  const positions: number[] = [];
  const colors: number[] = [];
  const col = new THREE.Color();
  for (const seg of segments) {
    col.setHex(seg.color);
    for (let i = 0; i < seg.count; i++) {
      const jitter = () => (Math.random() - 0.5) * 1.1;
      stage13ScentParticles.push({
        ax: seg.ax + jitter(), az: seg.az + jitter(),
        bx: seg.bx + jitter(), bz: seg.bz + jitter(),
        phase: Math.random(), speed: 0.10 + Math.random() * 0.08,
        y: 0.65 + Math.random() * 0.8,
        r: col.r, g: col.g, b: col.b,
      });
      positions.push(seg.ax, 1, seg.az);
      colors.push(col.r, col.g, col.b);
    }
  }
  if (!stage13ScentParticles.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.55, map: stage13ScentTexture(), vertexColors: true,
    transparent: true, opacity: 0.75, depthWrite: false,
    blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  stage13ScentPoints = new THREE.Points(geo, mat);
  stage13ScentPoints.frustumCulled = false;
  scene.add(stage13ScentPoints);
  stageDecorations.push(stage13ScentPoints);
}

/** 香りの粒子を流す(main.ts から毎フレーム呼ぶ) */
function updateStage13Scent(dt: number): void {
  if (typeof currentStageNo !== 'undefined' && currentStageNo !== 13) return;
  // 2026/12/25 修正(周U・ギミック持ち越し): 村も currentMapMode='stage' のため、
  // 村で破棄済みの香り粒子・記憶の扉板を書き続けていた。迷宮内だけ進める。
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  updateStage13MemoryDoorPanelAnim(dt);
  if (!stage13ScentPoints || !stage13ScentParticles.length) return;
  stage13ScentTime += dt;
  const pos = stage13ScentPoints.geometry.attributes.position;
  const colAttr = stage13ScentPoints.geometry.attributes.color;
  for (let i = 0; i < stage13ScentParticles.length; i++) {
    const p = stage13ScentParticles[i]!;
    const t = (stage13ScentTime * p.speed + p.phase) % 1;
    // 周期の端で色を落として巻き戻しのポップを消す(加算合成なので黒=透明)
    const edge = Math.min(1, Math.min(t, 1 - t) / 0.14);
    const fade = edge * edge * (3 - 2 * edge);
    pos.setXYZ(i,
      p.ax + (p.bx - p.ax) * t,
      p.y + Math.sin((stage13ScentTime * 1.6 + p.phase * 6.28)) * 0.14 + t * 0.35 - (1 - fade) * 0.25,
      p.az + (p.bz - p.az) * t);
    if (colAttr) colAttr.setXYZ(i, (p.r || 0) * fade, (p.g || 0) * fade, (p.b || 0) * fade);
  }
  pos.needsUpdate = true;
  if (colAttr) colAttr.needsUpdate = true;
}
if (typeof window !== 'undefined') (window as any).updateStage13Scent = updateStage13Scent;
// 実ブラウザ確認用(表示・数値には影響しない)
if (typeof window !== 'undefined') {
  (window as any).getStage13Debug = () => ({
    scentParticles: stage13ScentParticles.length,
    scentColors: [...new Set(stage13ScentParticles.map(p =>
      `#${[p.r, p.g, p.b].map(v => Math.round((v || 0) * 255).toString(16).padStart(2, '0')).join('')}`))],
    fragmentCount: stage13FragmentCount(),
    doorSocketLit: stage13MemoryDoorSockets.filter(s =>
      s && s.material && s.material.emissiveIntensity > 0.5).length,
    doorSocketTotal: stage13MemoryDoorSockets.length,
    doorCell: stage13MemoryDoorCell,
    chestIds: (typeof chests !== 'undefined' && Array.isArray(chests))
      ? chests.map((c: any) => c && c.id) : [],
    chestRarity: (typeof chests !== 'undefined' && Array.isArray(chests))
      ? chests.map((c: any) => c && c.rarity) : [],
    enemyNames: (typeof enemies !== 'undefined' && Array.isArray(enemies))
      ? enemies.map((e: any) => e && e.type && e.type.name) : [],
    trapKinds: (typeof mazeTraps !== 'undefined' && Array.isArray(mazeTraps))
      ? mazeTraps.map((t: any) => t && t.kind) : [],
    // 実ブラウザ確認で本線を歩くとき、敵との戦闘で止まらないよう空にする
    clearEnemies: () => {
      if (typeof enemies !== 'undefined' && Array.isArray(enemies)) enemies.length = 0;
    },
  });
}

/** 記憶のかけらの見た目(光るかけら。点光源は付けない) */
function buildStage13FragmentMarker(x: number, z: number): any {
  const group = new THREE.Group();
  const shard = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.34, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffb36b, flatShading: true, roughness: 0.35,
      emissive: 0xff8a3c, emissiveIntensity: 0.85,
    })
  );
  shard.position.y = 0.95;
  shard.castShadow = true;
  group.add(shard);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.045, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.8 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.16;
  group.add(ring);
  group.position.set(x, 0, z);
  // updateStageInteractables の上下動アニメーションに乗せる
  group.userData.sparkle = shard;
  // 2026/12/16 修正(ステージ13〜17点検): 共通の上下動は基準0.72で
  // 上書きするため、かけら(0.95)が下がって見えていた。基準の高さと
  // 発光の基準(0.85)を渡す(ステージ14のかき氷の山と同じ扱い)。
  group.userData.sparkleBaseY = 0.95;
  group.userData.marker = shard;
  group.userData.markerEmissiveBase = 0.85;
  group.userData.bobTime = Math.random() * Math.PI * 2;
  return group;
}

/** 祭壇前の記憶の扉(枠＋扉板)。判定は付けない(任意要素・詰み防止) */
function buildStage13MemoryDoor(x: number, z: number, faceAngle: number, opened: boolean): void {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a3b26, flatShading: true, roughness: 0.8 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xffb36b, flatShading: true, roughness: 0.5,
    // 2026/12/14 修正(祭壇が光らない指摘の同系統点検): 灯りが弱く
    // 暗い回廊で埋もれていたため、発光を強める(点光源は増やさない)。
    emissive: 0xff8a3c, emissiveIntensity: 0.95,
  });
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.5, 0.24), woodMat);
    post.position.set(side * 1.05, 1.25, 0);
    post.castShadow = true;
    group.add(post);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 10), glowMat);
    lamp.position.set(side * 1.05, 2.62, 0);
    group.add(lamp);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.26, 0.3), woodMat);
  lintel.position.y = 2.45;
  lintel.castShadow = true;
  group.add(lintel);
  // かけらの窪み3つ(梁の正面)。暗い窪みにかけら形(八面体)をはめ込み、
  // 集めた分だけ橙に灯る。扉が開いた後も梁に残り、そろったことが分かる。
  stage13MemoryDoorSockets = [];
  const socketDarkMat = new THREE.MeshStandardMaterial({
    color: 0x2e1a10, flatShading: true, roughness: 0.9,
  });
  for (let i = 0; i < 3; i++) {
    const socketX = (i - 1) * 0.58;
    const recess = new THREE.Mesh(new THREE.OctahedronGeometry(0.21, 0), socketDarkMat);
    recess.position.set(socketX, 2.45, 0.17);
    recess.scale.z = 0.45;
    group.add(recess);
    const shard = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.15, 0),
      new THREE.MeshStandardMaterial({
        color: 0x4a2c1c, flatShading: true, roughness: 0.35,
        emissive: 0x1c0f08, emissiveIntensity: 0.25,
      })
    );
    shard.name = 'stage13-door-socket';
    shard.position.set(socketX, 2.45, 0.24);
    shard.scale.z = 0.55;
    group.add(shard);
    stage13MemoryDoorSockets.push(shard);
  }
  refreshStage13MemoryDoorSockets();
  stage13MemoryDoorPanel = null;
  if (!opened) {
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 2.25, 0.14),
      new THREE.MeshStandardMaterial({
        color: 0x9a5a34, flatShading: true, roughness: 0.75,
        emissive: 0x572a10, emissiveIntensity: 0.35,
      })
    );
    panel.position.set(0, 1.12, 0.42);
    panel.castShadow = true;
    group.add(panel);
    stage13MemoryDoorPanel = panel;
  }
  group.position.set(x, 0, z);
  group.rotation.y = faceAngle;
  scene.add(group);
  stageDecorations.push(group);
}

/** 記憶の扉を開く(かけら3つそろったとき／再訪でそろっているとき) */
function openStage13MemoryDoor(withDialogue: boolean): void {
  if (stage13MemoryDoorPanel) {
    // 2026/12/14 修正(ステージ13見直し): 扉板は扉グループの子なので、
    // scene.remove では外れず、開いたあとも扉板が金箱を覆っていた
    // (実ブラウザ撮影で確認)。親から外す。
    // 2026/12/16 修正(モーション点検ループ13): 即時消失ではなく短く
    // 沈める演出の後に親から外して dispose する(破棄漏れも解消)。
    stage13MemoryDoorPanelAnim = {
      panel: stage13MemoryDoorPanel, t: 0, baseY: stage13MemoryDoorPanel.position.y,
    };
    stage13MemoryDoorPanel = null;
  }
  if (stage13MemoryDoorCell) {
    // 同じ場面で開く処理が重なっても金箱を二重に出さない
    const alreadySpawned = (typeof chests !== 'undefined' && Array.isArray(chests))
      && chests.some((c: any) => c && c.id === STAGE13_MEMORY_DOOR_CHEST_ID && !c.opened);
    if (!alreadySpawned) {
      spawnChest(
        cellToWorldX(stage13MemoryDoorCell.c), cellToWorldZ(stage13MemoryDoorCell.r),
        true, STAGE13_MEMORY_DOOR_CHEST_ID, false, true); // 途中出現はせり上がり(ループ22)
    }
  }
  if (withDialogue && typeof showDialogueOnce === 'function'
      && typeof STORY !== 'undefined' && STORY.stage13MemoryDoorOpen) {
    showDialogueOnce('stage13MemoryDoorOpen', STORY.stage13MemoryDoorOpen);
  }
}

function setSweetPotatoStageGuide(text: string) {
  const el = document.getElementById('stage-guide-hint');
  if (!el) return;
  el.textContent = text;
  el.style.display = 'block';
}

function setSweetPotatoMemoryAtmosphere() {
  scene.fog.color.setHex(0x321c2a);
  scene.fog.near = 7;
  scene.fog.far = 26;
  scene.background.setHex(0x1e1020);
  // 2026/12/05 底上げ: 床色が暗く光の合計も 1.04 と低く、フィールドの実効の暗さが
  // 最暗級だった。夕焼けの記憶という色味はそのままに、光だけ引き上げた(合計 1.04→1.20)。
  hemi.intensity = 0.78;
  sun.intensity = 0.42; // 旧: hemi 0.55 / sun 0.3 → 2026/12/05 前: hemi 0.69 / sun 0.35
}

function stage13EnemyIndices(names: string[]) {
  return names.map((name: string) => ENEMY_TYPES.findIndex((t: any) => t.name === name)).filter((i: number) => i >= 0);
}

function decorateStage13Village(startX: number, startZ: number, half: number) {
  // 店では見せない桜餅の「故郷」らしく、焼きいも屋台と夕焼け色の灯りを置く。
  [[-3.8, -1.8], [3.8, -1.6], [-4.4, 2.3], [4.3, 2.1]].forEach(([x, z], i) => {
    const lamp = buildLamppost();
    lamp.position.set(x, 0, z);
    lamp.scale.setScalar(0.85 + (i % 2) * 0.08);
    scene.add(lamp);
    stageDecorations.push(lamp);
  });
  const sign = buildFallenLogProp(0x5a281c, 0xb86d42);
  sign.position.set(-2.4, 0, -2.6);
  sign.rotation.y = Math.PI * 0.5;
  scene.add(sign);
  stageDecorations.push(sign);
  const mush = buildGlowMushroomClusterProp(0xf08a63);
  mush.position.set(2.5, 0, -2.4);
  scene.add(mush);
  stageDecorations.push(mush);
}

function setupStage13() {
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false);
  setSweetPotatoStageGuide('桜餅の記憶：奥の門を目指そう');
  setupStageVillage(13, {
    atmosphereFn: setSweetPotatoMemoryAtmosphere,
    wallColor: 0x5a2830,
    floorColor: 0x2d1820,
    // 2026/08/17 修正: 村エリアはダンジョン探索と同じ曲だと無機質なので、村専用BGMに変更
    bgm: BGM_PATHS.village,
    seed: STAGE13_VILLAGE_SEED,
    decorateFn: decorateStage13Village,
    enterDungeon: setupStage13Floor1,
  });
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage13Intro) {
    showDialogueOnce('stage13Intro', STORY.stage13Intro);
  }
}

function setupStage13Floor1() {
  currentStageNo = 13;
  currentMapMode = 'stage';
  // 2026/12/13 変更(ステージ13刷新): 案内を主役ギミック「焼きいもの香りの筋」へ
  setSweetPotatoStageGuide('記憶の回廊：焼きいもの香りの筋をたどって祭壇へ');
  if (typeof playBgm === 'function') playBgm(getStageBgm(13));

  withSeededRandom(STAGE13_F1_SEED, () => {
    clearStageObjects();
    stage13ScentParticles = [];
    stage13ScentPoints = null;
    stage13MemoryDoorPanel = null;
    stage13MemoryDoorPanelAnim = null;
    stage13MemoryDoorCell = null;
    stage13MemoryDoorSockets = [];
    const stageMazeSize = applyStageMazeSize(13);
    setupMazeFloor();
    setSweetPotatoMemoryAtmosphere();
    wallMat.color.setHex(0x4a2735);
    mazeFloorMat.color.setHex(0x21131d);

    // 2026/09/09 修正(ダンジョン探索刷新 Phase2): 以前は生のMAZE_COLS/MAZE_ROWS
    // (config.tsのconst、常に9)を直接参照していたため、applyStageMazeSize(13)で
    // window.MAZE_COLS/MAZE_ROWSを7に変えても実際には反映されていなかった。
    // 他ステージと同じくwindow経由で読み直す方式に統一する。
    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : MAZE_COLS;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : MAZE_ROWS;

    const grid = generateMaze(cols, rows, { roomCount: stageMazeSize.roomCount });
    braidMaze(grid, cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    resetExploration(grid, 'ステージ13 （記憶の回廊）', 0, 0, [bossCell]);
    // 2026/12/13 追加(ステージ13刷新): 配置台帳を開始し、敵・宝箱・かけら・
    // 飾り・隠し部屋の入口が重ならないようにする(ステージ8と同じ形)。
    // ステージ13は TRAP_STAGES の対象のため、台帳開始でわなも置かれる
    // (見える・避けられる既存仕様。ダメージは最大HP5%・HP1で止まる)。
    const ledger = beginMazePlacement(grid, cols, rows, bossCell);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r]![c]!;
        const x = cellToWorldX(c), z = cellToWorldZ(r);
        if (cell.walls.N) addWallSegment(x, z - CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.S) addWallSegment(x, z + CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.E) addWallSegment(x + CELL / 2, z, WALL_THICKNESS, CELL);
        if (cell.walls.W) addWallSegment(x - CELL / 2, z, WALL_THICKNESS, CELL);
      }
    }

    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    player.position.set(startX, 0, startZ);
    player.rotation.y = 0;
    // 2026/12/04 修正(全面点検): 開始セルは北端の行で、北へ並べると2体目以降が壁の外に出ていた。壁の内側で止め、横にずらして重なりも避ける(ステージ12の前例と同じ考え方)。
    fieldPartyModels.forEach((m, i) => m.position.set(startX + (i - 1) * 0.7, 0, Math.max(startZ - 1.3 * (i + 1), startZ - 1.1)));

    // 2026/12/14 変更(敵プール組み替え): 焼きいも屋台の焼きもの・あん組へ組み替えた
    // (config.ts の STAGE_MOB_TYPE_IDX[13] と一致させること)。
    const pool = stage13EnemyIndices(['あんぱん地蔵', 'くるくるクロワッサン', 'ハンバーグ小僧', 'ニワトリ番長', 'ぎょうざ忍者']);
    const used = new Set([`0,0`, `${bossCell.r},${bossCell.c}`]);
    // 敵8体(総数は現行維持)。台帳から確保して宝箱・かけら等と重ねない。
    for (let spawned = 0; spawned < 8 && pool.length; spawned++) {
      const spot = ledger.pick('enemy', { minDistFromStart: 3, minSeparation: 2 });
      if (!spot) break;
      used.add(`${spot.r},${spot.c}`);
      spawnEnemy(cellToWorldX(spot.c), cellToWorldZ(spot.r), pool);
    }

    // 2026/12/03 追加(de): 仲良し2人組(いちごタルト姫＋プレッツェルの騎士)を行き止まりに置く
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(13, grid, cols, rows, used);
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: '記憶の祭壇へ すすみますか？',
      desc: '桜餅の過去と向き合う場所だ',
      nextAction: setupStage13BossArena,
    });

    const healCell = findNearbyFreeCell(bossCell.r, bossCell.c, used);
    if (healCell) {
      used.add(`${healCell.r},${healCell.c}`);
      ledger.claim(healCell.r, healCell.c, 'heal');
      spawnHealSpot(cellToWorldX(healCell.c), cellToWorldZ(healCell.r));
    }

    // 2026/12/13 変更(ステージ13刷新): 思い出の箱は隠し箱から通常宝箱へ寄せた。
    // 宝箱の総数は現行維持(この1つ＋記憶の扉の金箱が隠し報酬)。
    // IDは従来の stage13-memory-<r>-<c> 形式のまま(銀の宝箱)。
    // 配置セルが従来と変わるため、開封済みセーブでは一度だけ復活しうる。
    const chestCell = ledger.pick('chest', {
      bandMin: 0.25, bandMax: 0.9, minOffPath: 1, preferDeadEnd: true, minSeparation: 2,
    });
    if (chestCell) {
      used.add(`${chestCell.r},${chestCell.c}`);
      spawnChest(cellToWorldX(chestCell.c), cellToWorldZ(chestCell.r), false,
        `stage13-memory-${chestCell.r}-${chestCell.c}`);
    }

    // 記憶のかけら3つ。枝の香りの先(本線から外れた行き止まり寄り)に、
    // 入口からの距離帯を分けて置く。集めた分は再訪で出ない。
    const fragmentBands: Array<[number, number]> = [[0.12, 0.42], [0.4, 0.68], [0.66, 0.95]];
    // 枝の香りは未収集のかけらへだけ引く(集めた先へ誘導し続けない。
    // 隠し部屋の吸い込み粒子が壊したあと出ないのと同じ扱い)
    const fragmentCells: Array<{ r: number; c: number }> = [];
    fragmentBands.forEach(([bandMin, bandMax], i) => {
      const spot = stage13PickFragmentCell(ledger, bandMin, bandMax);
      if (!spot) return;
      used.add(`${spot.r},${spot.c}`);
      const flag = STAGE13_FRAGMENT_FLAGS[i]!;
      if (typeof storyFlags !== 'undefined' && storyFlags && storyFlags[flag]) return;
      fragmentCells.push(spot);
      const x = cellToWorldX(spot.c), z = cellToWorldZ(spot.r);
      const mesh = buildStage13FragmentMarker(x, z);
      scene.add(mesh);
      stageDecorations.push(mesh);
      stageSecrets.push({
        x, z, mesh, resolved: false, kind: 'dialogue',
        id: `stage13-memory-fragment-${i + 1}`,
        lines: (typeof STORY !== 'undefined') ? (STORY as any)[`stage13MemoryFragment${i + 1}`] : undefined,
        onReveal: (secret: any) => {
          if (typeof storyFlags === 'undefined' || !storyFlags || storyFlags[flag]) return;
          storyFlags[flag] = true;
          if (typeof saveGame === 'function') saveGame(false);
          secret.resolved = true;
          if (secret.mesh) {
            // 2026/12/16 修正(モーション点検ループ21): かけらマーカーが
            // 二値で消えていた。フラグ・カウント・扉は従来どおり即時で、
            // 姿だけ共通フェードで消す。破棄はフェード側が行う。
            if (typeof (window as any).beginEnemyMeshFadeOut === 'function') {
              (window as any).beginEnemyMeshFadeOut(secret.mesh);
            } else if (scene) {
              scene.remove(secret.mesh);
              disposeStage13Object(secret.mesh);
              stageDecorations = stageDecorations.filter((d: any) => d !== secret.mesh);
            }
          }
          const count = stage13FragmentCount();
          refreshStage13MemoryDoorSockets(); // 扉の窪みをその場で灯す
          if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
            window.showToast(`記憶のかけらを みつけた！（${count}/3）`);
          }
          if (count >= 3) openStage13MemoryDoor(true);
        },
      } as any);
    });

    // 祭壇前の記憶の扉。かけら3つで開き、金の宝箱(★4上限)が出る。
    // 扉に判定は付けないので、集めなくても祭壇へは進める。
    const doorCell = ledger.pickNear('secret', bossCell.r, bossCell.c);
    if (doorCell) {
      used.add(`${doorCell.r},${doorCell.c}`);
      stage13MemoryDoorCell = doorCell;
      const mainPathForFace = stage13MainPathCells(grid, bossCell);
      const prevCell = mainPathForFace.length > 1 ? mainPathForFace[mainPathForFace.length - 2]! : bossCell;
      const faceAngle = Math.atan2(
        cellToWorldX(prevCell.c) - cellToWorldX(doorCell.c),
        cellToWorldZ(prevCell.r) - cellToWorldZ(doorCell.r));
      const doorOpened = stage13FragmentCount() >= 3;
      buildStage13MemoryDoor(cellToWorldX(doorCell.c), cellToWorldZ(doorCell.r), faceAngle, doorOpened);
      if (doorOpened) openStage13MemoryDoor(false);
    }

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    const hiddenRoom = (typeof spawnHiddenRoomForGridStage === 'function')
      ? spawnHiddenRoomForGridStage(13, 0) : null;

    // 香りの筋: 本線は暖かい橙の粒子が祭壇へ流れ、枝は淡い桃色が
    // かけらへ続く。隠し部屋の壁へ吸い込まれる粒子は手がかりの補強。
    const mainPath = stage13MainPathCells(grid, bossCell);
    const scentSegments: Array<{ ax: number; az: number; bx: number; bz: number; color: number; count: number }> = [];
    for (let i = 0; i + 1 < mainPath.length; i++) {
      const a = mainPath[i]!, b = mainPath[i + 1]!;
      scentSegments.push({
        ax: cellToWorldX(a.c), az: cellToWorldZ(a.r),
        bx: cellToWorldX(b.c), bz: cellToWorldZ(b.r),
        color: 0xffb36b, count: 3,
      });
    }
    for (const frag of fragmentCells) {
      const branch = stage13BranchCells(grid, mainPath, frag);
      // 枝の入口(本線側の分岐点)からかけらまでを結ぶ
      const fullPath = (typeof mazeFindPath === 'function') ? mazeFindPath(grid, 0, 0, frag.r, frag.c) : [];
      const branchSet = new Set(branch.map(p => `${p.r},${p.c}`));
      for (let i = 0; i + 1 < fullPath.length; i++) {
        const a = fullPath[i]!, b = fullPath[i + 1]!;
        if (!branchSet.has(`${b.r},${b.c}`)) continue;
        scentSegments.push({
          ax: cellToWorldX(a.c), az: cellToWorldZ(a.r),
          bx: cellToWorldX(b.c), bz: cellToWorldZ(b.r),
          color: 0xff9ec4, count: 2,
        });
      }
    }
    if (hiddenRoom && !hiddenRoom.broken) {
      // 入口セルの中心から、ひび割れた壁へ粒子が吸い込まれる。
      // 2026/12/18 絞る案6: 白はやめて枝と同じ桃色にし、枝(1区間2個)より
      // ずっと濃い密度(18個)で「寄り道の中でも特別な先」を表す。
      const dv = hiddenRoomDirVector(hiddenRoom.dir);
      scentSegments.push({
        ax: hiddenRoom.wallX - dv.dx * CELL * 0.75, az: hiddenRoom.wallZ - dv.dz * CELL * 0.75,
        bx: hiddenRoom.wallX, bz: hiddenRoom.wallZ,
        color: 0xff9ec4, count: 18,
      });
    }
    buildStage13Scent(scentSegments);

    scatterMazeDecorations(grid, cols, rows,
      // 2026/12/13: 散布キノコは点光源なし(傘の自己発光のみ)。数が多く重さの主因だった
      () => Math.random() < 0.6 ? buildGlowMushroomClusterProp(0xd86a80, undefined, { withLight: false }) : buildRockClusterProp(0x574052),
      { density: 0.25, excludeCells: [{ r: 0, c: 0 }, bossCell] });
    // 松明12本(総数は現行維持)。台帳で確保して配置物と重ねない。
    for (let i = 0; i < 12; i++) {
      const spot = ledger.pick('decor', { minDistFromStart: 1 });
      if (!spot) break;
      spawnTorch(cellToWorldX(spot.c) + decorJitterAxis(grid, spot.r, spot.c, 'x', 1.0, 0.2),
        cellToWorldZ(spot.r) + decorJitterAxis(grid, spot.r, spot.c, 'z', 1.0, 0.2), undefined, i % 3 === 0); // 点光源は3本に1本
    }
  });
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage13FloorIntro) {
    scopedStoryTimeout(() => showDialogueOnce('stage13FloorIntro', STORY.stage13FloorIntro, () => {
      if (typeof STORY.stage13Midpoint === 'undefined') return;
      scopedStoryTimeout(() => showDialogueOnce('stage13Midpoint', STORY.stage13Midpoint), 350);
    }), 400);
  }
}

function setupStage13BossArena() {
  currentStageNo = 13;
  currentMapMode = 'bossArena';
  if (typeof playBgm === 'function') playBgm(getBossBgm(13));
  withSeededRandom(STAGE13_BOSS_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(13);
    setupMazeFloor();
    setSweetPotatoMemoryAtmosphere();
    scene.fog.far = 26; // 2026/12/10: 夜に主人公が霧率5割超になるため20→26(ボスの間も見通しを確保)
    wallMat.color.setHex(0x351a2a);
    mazeFloorMat.color.setHex(0x180d18);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';
    const half = 12;
    addWallSegment(0, -half, half * 2, WALL_THICKNESS);
    addWallSegment(0, half, half * 2, WALL_THICKNESS);
    addWallSegment(-half, 0, WALL_THICKNESS, half * 2);
    addWallSegment(half, 0, WALL_THICKNESS, half * 2);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      spawnTorch(Math.cos(a) * 8.5, Math.sin(a) * 8.5, undefined, i % 2 === 0); // 点光源は2本に1本
      const mush = buildGlowMushroomClusterProp(0xe16b91, undefined, { withLight: false }); // 2026/12/13: 輪のキノコは点光源なし(松明8本が残る)
      mush.position.set(Math.cos(a) * 6.5, 0, Math.sin(a) * 6.5);
      scene.add(mush);
      stageDecorations.push(mush);
    }
    player.position.set(0, 0, 7);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => m.position.set(0, 0, 7 + 1.3 * (i + 1)));
    spawnHealSpot(0, 4);
    spawnBoss(0, -5, STAGE13_BOSS_TYPE_IDX);
    setSweetPotatoStageGuide('記憶の祭壇：桜餅と力を合わせよう');
  });
}

// 2026/09/24 修正(バグ): island-stage.ts が window['setupStage'+no] で動的に関数を引くため、
// Stage1〜8と同様にここで明示的に公開する。
// setupStage13Floor1 も maze-generate.ts の reloadCurrentStage が
// window['setupStage13Floor1'] として探すため、あわせて公開する。
window.setupStage13      = setupStage13;
window.setupStage13Floor1 = setupStage13Floor1;
