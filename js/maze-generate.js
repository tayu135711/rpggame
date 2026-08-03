/* =========================================================
   maze-generate.js — 迷路: 生成アルゴリズム・壁・宝箱・回復地点・敵スポーン・後片付け
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   内容: 再帰バックトラッカーによる迷路生成, 壁セグメント/当たり判定,
        宝箱(開封演出含む), 回復地点(いやしのいずみ), 敵スポーン,
        ステージオブジェクトの一括削除
   依存: maze-render.js
   読み込み順: maze-render.js → maze-generate.js → maze-stage1〜5.js → ...
========================================================= */

/* ---------------------------------------------------------
   迷路生成 (再帰バックトラッカー)
--------------------------------------------------------- */
function generateMaze(cols, rows) {
  const grid = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      row.push({ visited: false, walls: { N: true, S: true, E: true, W: true } });
    }
    grid.push(row);
  }

  const dirs = [
    { name: 'N', dr: -1, dc:  0, opp: 'S' },
    { name: 'S', dr:  1, dc:  0, opp: 'N' },
    { name: 'E', dr:  0, dc:  1, opp: 'W' },
    { name: 'W', dr:  0, dc: -1, opp: 'E' },
  ];

  const stack = [{ r: 0, c: 0 }];
  grid[0][0].visited = true;

  while (stack.length) {
    const cur       = stack[stack.length - 1];
    const neighbors = [];
    for (const d of dirs) {
      const nr = cur.r + d.dr, nc = cur.c + d.dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !grid[nr][nc].visited) {
        neighbors.push({ r: nr, c: nc, dir: d });
      }
    }
    if (neighbors.length) {
      const next = neighbors[Math.floor(Math.random() * neighbors.length)];
      grid[cur.r][cur.c].walls[next.dir.name]  = false;
      grid[next.r][next.c].walls[next.dir.opp] = false;
      grid[next.r][next.c].visited             = true;
      stack.push({ r: next.r, c: next.c });
    } else {
      stack.pop();
    }
  }
  return grid;
}

/** BFSでスタートから最も遠いセルを探す (ボス配置用) */
function findFarthestCell(grid, cols, rows) {
  const dist = grid.map(row => row.map(() => -1));
  const queue = [{ r: 0, c: 0 }];
  dist[0][0] = 0;
  let farthest = { r: 0, c: 0, d: 0 };

  while (queue.length) {
    const cur  = queue.shift();
    const d    = dist[cur.r][cur.c];
    if (d > farthest.d) farthest = { r: cur.r, c: cur.c, d };
    const cell  = grid[cur.r][cur.c];
    const moves = [];
    if (!cell.walls.N) moves.push({ r: cur.r - 1, c: cur.c });
    if (!cell.walls.S) moves.push({ r: cur.r + 1, c: cur.c });
    if (!cell.walls.E) moves.push({ r: cur.r,     c: cur.c + 1 });
    if (!cell.walls.W) moves.push({ r: cur.r,     c: cur.c - 1 });
    for (const m of moves) {
      if (dist[m.r][m.c] === -1) {
        dist[m.r][m.c] = d + 1;
        queue.push(m);
      }
    }
  }
  return farthest;
}

/** グリッド全体のBFS距離を返す (2026/07/25 追加: 2番目に遠いセルの特定などに使う) */
function bfsDistances(grid, cols, rows, startR = 0, startC = 0) {
  const dist = grid.map(row => row.map(() => -1));
  const queue = [{ r: startR, c: startC }];
  dist[startR][startC] = 0;
  while (queue.length) {
    const cur  = queue.shift();
    const d    = dist[cur.r][cur.c];
    const cell = grid[cur.r][cur.c];
    const moves = [];
    if (!cell.walls.N) moves.push({ r: cur.r - 1, c: cur.c });
    if (!cell.walls.S) moves.push({ r: cur.r + 1, c: cur.c });
    if (!cell.walls.E) moves.push({ r: cur.r,     c: cur.c + 1 });
    if (!cell.walls.W) moves.push({ r: cur.r,     c: cur.c - 1 });
    for (const m of moves) {
      if (dist[m.r][m.c] === -1) {
        dist[m.r][m.c] = d + 1;
        queue.push(m);
      }
    }
  }
  return dist;
}

/**
 * スタートから2番目に遠いセルを探す (2026/07/25 追加)
 * 固定の宝箱を「奥のほう」に置くために使う。ボスセルは除外する。
 */
function findSecondFarthestCell(grid, cols, rows, excludeR, excludeC) {
  const dist = bfsDistances(grid, cols, rows);
  let best = { r: 0, c: 0, d: -1 };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === excludeR && c === excludeC) continue;
      if (dist[r][c] > best.d) best = { r, c, d: dist[r][c] };
    }
  }
  return best;
}

/* ---------------------------------------------------------
   壁セグメントの生成・当たり判定
--------------------------------------------------------- */
function addWallSegment(cx, cz, width, depth) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, WALL_HEIGHT, depth), wallMat);
  mesh.position.set(cx, WALL_HEIGHT / 2, cz);
  mesh.castShadow    = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  mazeWallMeshes.push(mesh);
  mazeWallColliders.push({
    minX: cx - width / 2, maxX: cx + width / 2,
    minZ: cz - depth / 2, maxZ: cz + depth / 2,
  });
}

/** 指定座標(x,z)が壁コライダーと衝突しているか判定 */
function collidesWithWalls(x, z, radius) {
  for (const w of mazeWallColliders) {
    const cx = Math.max(w.minX, Math.min(x, w.maxX));
    const cz = Math.max(w.minZ, Math.min(z, w.maxZ));
    const dx = x - cx, dz = z - cz;
    if (dx * dx + dz * dz < radius * radius) return true;
  }
  return false;
}

/* ---------------------------------------------------------
   宝箱
--------------------------------------------------------- */
function spawnChest(x, z, isGolden = false, id = null) {
  // 2026/07/25 追加: idが指定されていて、既に開封済みなら二度と出現させない
  if (id && openedChestIds.has(id)) return;

  const mesh   = buildChest();
  if (isGolden) {
    mesh.traverse(child => {
      if (!child.material?.color) return;
      child.material.color.setHex(child.material.color.getHex() === 0xd9a13c ? 0xffd447 : 0xb87818);
      child.material.emissive?.setHex(0x4a2600);
      if (child.material.emissiveIntensity !== undefined) child.material.emissiveIntensity = 0.35;
    });
  }
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  // 大型化した宝笱に合わせてマーカー位置を上方に調整
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe45e })
  );
  marker.position.y = 1.8;
  mesh.add(marker);
  // 宝笱自体に少し左右えている感じを出す
  mesh.rotation.y = (Math.random() - 0.5) * 0.4;
  chests.push({ mesh, opened: false, isGolden, id });
}

function openChest(chest) {
  if (chest.opened) return;
  chest.opened = true;
  if (typeof SFX !== 'undefined') SFX.chest();
  if (typeof triggerChestOpenAnimation === 'function') triggerChestOpenAnimation(chest);
  // 2026/07/25 追加: idを持つ宝箱は開封済みとして記録し、二度と出現しないようにする
  if (chest.id) {
    openedChestIds.add(chest.id);
    if (typeof saveGame === 'function') saveGame(false);
  }

  // ふたが開ききったタイミングで中身を見せる (2026/07/26 追加)
  setTimeout(() => {
    scene.remove(chest.mesh);
    let gotCoins = chest.isGolden ? 80 + Math.floor(Math.random() * 61) : 10 + Math.floor(Math.random() * 21);
    // 食中毒システム (2026/08/01 追加): 発動中のステージはコイン・経験値が減る
    if (typeof window.foodPoisonRewardMult === 'number') gotCoins = Math.round(gotCoins * window.foodPoisonRewardMult);
    coins += gotCoins;
    let msg = `たからばこを あけた！ コイン+${gotCoins}`;
    // 2026/08/02 修正: ダイヤの入手経路を「宝箱からのランダムドロップ」から
    // 「ステージ初回クリア時に1個だけ」に一本化したため、宝箱からのダイヤ抽選は廃止
    // 一定確率で装備もドロップする(2026/07/24 追加)
    if (chest.isGolden || Math.random() < CHEST_EQUIP_DROP_CHANCE) {
      const newEquip = createEquipItem(rollRarity());
      playerEquipInventory.push(newEquip);
      msg += ` 「${newEquip.name}」も みつけた！`;
    }
    // ものがたりアイテム (2026/07/27 追加: 金の宝箱限定。ステージごとに1つ、最初の1回だけ)
    if (chest.isGolden && typeof collectStoryItem === 'function') {
      const gotItem = collectStoryItem(currentStageNo);
      if (gotItem) msg += ` 「${gotItem.name}」を てにいれた！`;
    }
    updateCurrencyUI();
    showToast(msg); // showToastはtextContent表示のため装備名もプレーンテキストで追記する

    // ボス撃破後の金の宝箱を開けたら、少し間を置いてから島へ戻る
    // (2026/07/25 修正: 以前はボスを倒すとチェストを取りに行く前に
    //  1.8秒で強制送還されてしまい、金の宝箱が実質受け取れないバグがあった)
    if (chest.isGolden && typeof scheduleBossReturn === 'function') {
      scheduleBossReturn(1600);
    }
  }, 550);
}

/* ---------------------------------------------------------
   宝箱を開けるモーション (2026/07/26 追加)
   ふたが奥のちょうつがいを軸にパカッと開き、同時にキラッと光る。
--------------------------------------------------------- */
let openingChestAnims = [];

function triggerChestOpenAnimation(chest) {
  const hinge = chest.mesh.userData.lidHinge;
  if (hinge) {
    openingChestAnims.push({ hinge, start: performance.now(), duration: 550 });
  }

  // キラッと光るスパークル演出
  const sparkle = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 })
  );
  sparkle.position.copy(chest.mesh.position);
  sparkle.position.y += 1.3;
  scene.add(sparkle);
  const sparkleStart = performance.now();
  (function animateSparkle() {
    const t = (performance.now() - sparkleStart) / 500;
    if (t >= 1) { scene.remove(sparkle); if (typeof disposeModel === 'function') disposeModel(sparkle); return; }
    sparkle.scale.setScalar(1 + t * 3.2);
    sparkle.material.opacity = 1 - t;
    requestAnimationFrame(animateSparkle);
  })();
}

/** 毎フレーム呼び出して、開封中の宝箱のふたアニメを進める */
function updateChestAnimations() {
  if (openingChestAnims.length === 0) return;
  const now = performance.now();
  openingChestAnims = openingChestAnims.filter(a => {
    const t = Math.min(1, (now - a.start) / a.duration);
    const eased = 1 - Math.pow(1 - t, 3); // イーズアウトで勢いよく開く
    a.hinge.rotation.x = -eased * 2.05;
    return t < 1;
  });
}

function buildBossGate(kind = 'boss') {
  const gate = new THREE.Group();
  const stone  = new THREE.MeshStandardMaterial({ color: 0x4a3028, flatShading: true });
  // 2026/07/25 修正: 階段(次の階へ)は青系、ボスの間へは金色系で見分けられるようにする
  const accentColor = kind === 'stairs' ? 0x3fa0c8 : 0xd49b38;
  const gold = new THREE.MeshStandardMaterial({ color: accentColor, emissive: 0x102a3a, emissiveIntensity: 0.2, flatShading: true });
  [-1.25, 1.25].forEach(x => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 3.3, 0.7), stone);
    pillar.position.set(x, 1.65, 0);
    pillar.castShadow = true;
    gate.add(pillar);
  });
  const top = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.65, 0.75), stone);
  top.position.y = 3.15;
  top.castShadow = true;
  gate.add(top);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.5, 0.18), gold);
  door.position.set(0, 1.25, 0.12);
  door.castShadow = true;
  gate.add(door);
  const sign = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), new THREE.MeshBasicMaterial({ color: kind === 'stairs' ? 0x6fd0ff : 0xffe45e }));
  sign.position.set(0, 3.55, 0);
  gate.add(sign);
  return gate;
}

function spawnBossGate(x, z, opts = {}) {
  const kind = opts.kind || 'boss';
  const mesh = buildBossGate(kind);
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  stageDecorations.push(mesh);
  bossGate = {
    mesh, x, z, triggered: false, promptOpen: false, promptAnswered: false,
    kind,
    label: opts.label || 'ボスの間へ すすみますか？',
    desc:  opts.desc  || 'この先に入ると、たおすまで もどれません',
    nextAction: opts.nextAction || (() => { if (typeof setupBossArena === 'function') setupBossArena(); }),
  };
}

function setupBossArena() {
  currentMapMode = 'bossArena';
  if (typeof playBgm === 'function') playBgm(getBossBgm(currentStageNo));
  clearStageObjects();
  setupMazeFloor();
  if (currentStageNo === 4) {
    setSeaAtmosphere();
    wallMat.color.setHex(0x1a3a4a);
    mazeFloorMat.color.setHex(0x1f6a8a);
  } else {
    setDungeonAtmosphere();
    wallMat.color.setHex(0x241a24);
  }
  if (minimapWrapEl) minimapWrapEl.style.display = 'none';

  const arenaHalf = 14;
  addWallSegment(0, -arenaHalf, arenaHalf * 2, WALL_THICKNESS);
  addWallSegment(0, arenaHalf, arenaHalf * 2, WALL_THICKNESS);
  addWallSegment(-arenaHalf, 0, WALL_THICKNESS, arenaHalf * 2);
  addWallSegment(arenaHalf, 0, WALL_THICKNESS, arenaHalf * 2);

  player.position.set(0, 0, 8);
  player.rotation.y = Math.PI;
  fieldPartyModels.forEach((m, i) => m.position.set(0, 0, 8 + 1.3 * (i + 1)));
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    spawnTorch(Math.cos(angle) * 10, Math.sin(angle) * 10);
  }
  // いやしのいずみ (2026/08/03 修正: ボスの手前(ゲート前)ではなく、
  // ゲートを抜けてボスの間に入ってすぐの場所に置くよう変更。全ステージ共通の
  // このsetupBossArena()に1箇所だけ配置することで、道中には一切出現しないようにした)
  spawnHealSpot(0, 5);
  spawnBoss(0, -6, STAGE_BOSS_TYPE_IDX[currentStageNo] || 1);
}

/* ---------------------------------------------------------
   回復地点 (いやしのいずみ)
--------------------------------------------------------- */
function spawnHealSpot(x, z) {
  const mesh = buildHealSpring();
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  healSpots.push({ mesh, active: false });
}

/**
 * 指定セルの近く(隣接優先、無ければ徐々に範囲を広げる)で、
 * まだ使われていない空きセルを1つ探して返す。見つからなければnull。
 * (2026/07/28 追加: 回復地点を「ボスのすぐ手前」に固定配置するために使う。
 *  道中に置くとヌルゲー化するため、ボス戦直前の1箇所だけにする方針。)
 */
function findNearbyFreeCell(centerR, centerC, usedSet) {
  for (let radius = 1; radius <= Math.max(MAZE_ROWS, MAZE_COLS); radius++) {
    const candidates = [];
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== radius) continue; // このradiusの外周だけ
        const r = centerR + dr, c = centerC + dc;
        if (r < 0 || r >= MAZE_ROWS || c < 0 || c >= MAZE_COLS) continue;
        const key = `${r},${c}`;
        if (usedSet.has(key)) continue;
        candidates.push({ r, c });
      }
    }
    if (candidates.length > 0) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
  }
  return null;
}

/** 回復地点のふわふわアニメーション(毎フレーム呼び出す) */
function updateHealSpots() {
  if (healSpots.length === 0) return;
  const t0 = performance.now() / 1000;
  for (const spot of healSpots) {
    const g = spot.mesh;
    const phase = g.userData.phase;
    if (g.userData.crystal) g.userData.crystal.rotation.y = t0 * 0.8 + phase;
    if (g.userData.light)   g.userData.light.intensity = 0.85 + Math.sin(t0 * 2 + phase) * 0.25;
    (g.userData.motes || []).forEach((mote, i) => {
      const a = t0 * 0.6 + phase + (i / 5) * Math.PI * 2;
      mote.position.x = Math.cos(a) * 0.55;
      mote.position.z = Math.sin(a) * 0.55;
      mote.position.y = 0.35 + Math.sin(t0 * 2 + i) * 0.12;
    });
  }
}

/** プレイヤーが回復地点に近づいたときの判定・発動(毎フレーム呼び出す) */
function updateHealSpotTrigger() {
  for (const spot of healSpots) {
    const dist = Math.hypot(
      player.position.x - spot.mesh.position.x,
      player.position.z - spot.mesh.position.z
    );
    if (dist < HEAL_SPOT_TRIGGER_DIST && !spot.active) {
      spot.active = true;
      const healed = healPartyFully();
      if (healed) showToast('いやしのいずみで やすんだ！なかまが ぜんかいふくした！');
    } else if (dist > HEAL_SPOT_RESET_DIST && spot.active) {
      spot.active = false;
    }
  }
}

/* ---------------------------------------------------------
   敵スポーン
--------------------------------------------------------- */
function buildEnemyAlertMarker(isBoss = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = 'bold 112px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('!', 64, 65);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    color: isBoss ? 0xff5050 : 0xff2020,
    transparent: true,
    depthTest: false,
  }));
  marker.scale.set(isBoss ? 1.25 : 0.9, isBoss ? 1.25 : 0.9, 1);
  marker.position.y = isBoss ? 2.8 : 2.15;
  marker.visible = false;
  return marker;
}

/**
 * 値引きシールのビルボードマーカー (2026/08/02 追加)
 * 追跡マーカー(!)とは違って、常時表示にしておく(遠くからでも「あ、値引き個体だ」と
 * 気づいて狙いに行けるようにするため。追いかけっこの緊張感ではなく、宝探しの楽しさを狙う演出)
 */
function applyColorVariantToMesh(mesh, colorHex = 0xffcf4d, emissiveHex = 0xff8a3d) {
  const tint = new THREE.Color(colorHex);
  const emissive = new THREE.Color(emissiveHex);
  mesh.traverse((child) => {
    if (!child.isMesh || !child.material) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    mats.forEach((mat) => {
      if (mat.color) mat.color.lerp(tint, 0.28);
      if (mat.emissive) {
        mat.emissive.copy(emissive);
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0.15, 0.35);
      }
      if (mat.opacity !== undefined) mat.opacity = Math.min(1, (mat.opacity || 1) + 0.02);
    });
  });
}

function spawnEnemy(x, z, allowedIndices = [0, 1, 2, 3, 4]) {
  const randIdx = allowedIndices[Math.floor(Math.random() * allowedIndices.length)];
  const type  = ENEMY_TYPES[randIdx];
  const mesh  = type.build();
  mesh.scale.set(1.3, 1.3, 1.3);
  mesh.position.set(x, 0, z);
  scene.add(mesh);

  // 追跡マーカー: 通常は黄色、追跡中は赤に変わる
  const marker = buildEnemyAlertMarker();
  mesh.add(marker);
  mesh.userData.chaseMarker = marker; // main.jsから参照できるよう保存

  // 値引きシール個体の抽選 (2026/08/02 追加)
  const isDiscountSticker = Math.random() < DISCOUNT_STICKER_CHANCE;
  if (isDiscountSticker) {
    applyColorVariantToMesh(mesh, 0xffcf4d, 0xff8a3d);
  }

  // 2026/08/03 追加: 敵によって追いかけるスピードに差をつける(今までは全員一律のCHASE_SPEEDだった)。
  // 体力(baseHp)が高い=大柄でどっしりしたキャラほど遅く、身軽なキャラほど速くする。
  const chaseSpeedMult = Math.max(0.7, Math.min(1.35, 1.5 - type.baseHp / 150));

  enemies.push({
    mesh, type,
    hp: type.baseHp, maxHp: type.baseHp,
    alive: true,
    wasChasing: false,
    visionRange: 8.5,
    visionAngle: Math.cos(Math.PI * 0.34),
    wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0,
    isDiscountSticker, // 捕獲時にレアリティを底上げするために使う(battle-commands.js側で参照)
    chaseSpeedMult,
  });
}

function spawnBoss(x, z, enemyTypeIdx = 1) {
  const baseType = ENEMY_TYPES[enemyTypeIdx];
  // 2026/08/03 修正: ステージ4のボスがやや重いので、見た目は維持しつつ数値だけ落とす。
  const bossType = Object.assign({}, baseType, {
    baseHp:      Math.round(baseType.baseHp * 2.8),
    atk:         Math.round(baseType.atk * 1.6),
    battleScale: BOSS_SCALE_MULT,
  });
  const mesh = baseType.build();
  mesh.scale.set(BOSS_SCALE_MULT + 0.25, BOSS_SCALE_MULT + 0.25, BOSS_SCALE_MULT + 0.25); // フィールド上ではさらに目立つよう少し大きめに
  mesh.position.set(x, 0, z);
  scene.add(mesh);

  const marker = buildEnemyAlertMarker(true);
  mesh.add(marker);

  enemies.push({
    mesh, type: bossType,
    hp: bossType.baseHp, maxHp: bossType.baseHp,
    alive: true, isBoss: true, isGuardBoss: true,
    wasChasing: false,
    visionRange: 10.5,
    visionAngle: Math.cos(Math.PI * 0.42),
    wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0,
  });
}

/* ---------------------------------------------------------
   ステージオブジェクトの一括削除
--------------------------------------------------------- */
function clearStageObjects() {
  mazeWallMeshes.forEach(m => scene.remove(m));
  mazeWallMeshes   = [];
  mazeWallColliders = [];
  enemies.forEach(e => { if (e.mesh) scene.remove(e.mesh); });
  enemies.length = 0;
  stageDecorations.forEach(d => scene.remove(d));
  stageDecorations = [];
  torches.forEach(t => scene.remove(t));
  torches = [];
  chests.forEach(c => { if (c.mesh) scene.remove(c.mesh); });
  chests = [];
  healSpots.forEach(s => { if (s.mesh) scene.remove(s.mesh); });
  healSpots = [];
  stageSecrets.forEach(s => { if (s.mesh) scene.remove(s.mesh); });
  stageSecrets = [];
  bossGate = null;
  obstacles.length = 0; // 丸型障害物(2026/07/28 追加: ステージ4の浮き岩などで使用)
}

let stageSecretHintUntil       = 0;
let stageSecretInteractionUntil = 0;

/**
 * 隠し要素(宝箱/モンスター)の目印。
 * (2026/07/27 修正: 「もう少しわかりやすく」との要望を受けて、ただの緑の球体だけでなく、
 *  ふわふわ浮かぶ淡い光の粒を追加。近づく前から遠目に「なにか光ってる」と気づけるようにした。
 *  ただし宝箱/モンスターどちらかまでは分からないよう、演出自体は控えめにしてある)
 */
function createHiddenSecretMarker(x, z) {
  const group = new THREE.Group();

  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 10, 10),
    new THREE.MeshStandardMaterial({
      color: 0x86c67f, flatShading: true, roughness: 0.85,
      emissive: 0xffe27a, emissiveIntensity: 0.2,
    })
  );
  marker.position.y = 0.22;
  marker.castShadow = true;
  group.add(marker);

  // ふわふわ浮かぶ光の粒
  const sparkle = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.09, 0),
    new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.85 })
  );
  sparkle.position.y = 0.72;
  group.add(sparkle);

  const glowLight = new THREE.PointLight(0xffe6a0, 0.55, 2.6);
  glowLight.position.y = 0.5;
  group.add(glowLight);

  group.position.set(x, 0, z);
  group.userData.sparkle  = sparkle;
  group.userData.marker   = marker;
  group.userData.glowLight = glowLight;
  group.userData.bobTime  = Math.random() * Math.PI * 2;
  return group;
}

function placeHiddenStageSecret(x, z, opts = {}) {
  const mesh = createHiddenSecretMarker(x, z);
  mesh.userData.hidden = true;
  scene.add(mesh);
  stageDecorations.push(mesh);
  stageSecrets.push(Object.assign({ x, z, mesh, resolved: false }, opts));
}

function revealStageSecret(secret) {
  secret.resolved = true;
  if (secret.mesh) {
    scene.remove(secret.mesh);
    stageDecorations = stageDecorations.filter(d => d !== secret.mesh);
  }
  if (secret.kind === 'chest') {
    spawnChest(secret.x, secret.z, false, secret.id);
    showToast('ひみつの たからばこを みつけた！');
  } else if (secret.kind === 'enemy') {
    spawnEnemy(secret.x, secret.z, secret.allowedIndices || [0, 2, 4, 5]);
    showToast('どこからか かくれたモンスターが あらわれた！');
  }
}

function updateStageInteractables(dt = 0.016) {
  if (currentMapMode !== 'stage' || !stageSecrets.length) return;

  // マーカーのふわふわ演出は、会話中や戦闘中でも見た目だけは動かし続けてOK
  for (const secret of stageSecrets) {
    if (secret.resolved || !secret.mesh || !secret.mesh.userData.sparkle) continue;
    const u = secret.mesh.userData;
    u.bobTime += dt;
    u.sparkle.position.y = 0.72 + Math.sin(u.bobTime * 1.8) * 0.08;
    u.sparkle.rotation.y += dt * 1.4;
    const pulse = 0.55 + Math.sin(u.bobTime * 2.2) * 0.35;
    if (u.glowLight) u.glowLight.intensity = 0.35 + pulse * 0.4;
    if (u.marker)    u.marker.material.emissiveIntensity = 0.12 + pulse * 0.18;
  }

  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (typeof chestConfirmOpen !== 'undefined' && chestConfirmOpen) return;
  if (typeof gateConfirmOpen !== 'undefined' && gateConfirmOpen) return;
  if (battleState) return;

  for (const secret of stageSecrets) {
    if (secret.resolved) continue;
    const dist = Math.hypot(player.position.x - secret.x, player.position.z - secret.z);
    if (dist > 1.7) continue;
    if ((keys['z'] || keys['enter']) && performance.now() > stageSecretInteractionUntil) {
      stageSecretInteractionUntil = performance.now() + 900;
      revealStageSecret(secret);
      return;
    }
    if (performance.now() > stageSecretHintUntil) {
      stageSecretHintUntil = performance.now() + 2200;
      showToast('Zをおして しらべる');
    }
  }
}

/** 迷路突入時、屋外の明るいフォグ/ライティングから暗い洞窟風の雰囲気に切り替える */
function setDungeonAtmosphere() {
  scene.fog.color.setHex(0x140f18);
  scene.fog.near = 6;
  scene.fog.far  = 26;
  scene.background.setHex(0x140f18);
  hemi.intensity = 0.35;
  sun.intensity  = 0.15;
}

/** 森の中の雰囲気に切り替える (2026/07/25 追加: ステージ2「わがしのしま」用) */
function setForestAtmosphere() {
  scene.fog.color.setHex(0x14260f);
  scene.fog.near = 7;
  scene.fog.far  = 24;
  scene.background.setHex(0x1c3016);
  hemi.intensity = 0.55;
  sun.intensity  = 0.3;
}

/** 南国の明るい雰囲気に切り替える (2026/07/28 追加: ステージ3「フルーツパーラーのしま」用) */
function setBeachAtmosphere() {
  scene.fog.color.setHex(0x8fd8e0);
  scene.fog.near = 9;
  scene.fog.far  = 30;
  scene.background.setHex(0x6cc7d8);
  hemi.intensity = 0.85;
  sun.intensity  = 0.55;
}

/** 荒波の海の雰囲気に切り替える (2026/07/28 追加: ステージ4「カニ軍団のしま」用) */
function setSeaAtmosphere() {
  scene.fog.color.setHex(0x1c4a5e);
  scene.fog.near = 8;
  scene.fog.far  = 27;
  scene.background.setHex(0x143848);
  hemi.intensity = 0.6;
  sun.intensity  = 0.35;
}

/** ステージ4用: 地面をゆらゆら揺れる海面風に見せるための小さな変形を与える */
function updateSeaStageFloor() {
  if (currentStageNo !== 4 || !mazeFloorMesh) return;
  const t = performance.now() * 0.001;
  mazeFloorMesh.position.y = 0.01 + Math.sin(t * 1.7) * 0.008;
  mazeFloorMesh.rotation.z = Math.sin(t * 0.8) * 0.012;
  mazeFloorMesh.material && (mazeFloorMesh.material.map && (mazeFloorMesh.material.map.offset.x = (t * 0.03) % 1));
}

/** 幻想的な修行の場の雰囲気に切り替える (2026/07/28 追加: ステージ5「海の精霊の修行の場」用) */
function setSpiritAtmosphere() {
  scene.fog.color.setHex(0xdff4f8);
  scene.fog.near = 7;
  scene.fog.far  = 24;
  scene.background.setHex(0xcdeef5);
  hemi.intensity = 1.0;
  sun.intensity  = 0.5;
}

/**
 * プレイヤー/パーティの足元にイカダを表示するかどうかを切り替える (2026/07/28 追加)
 * ステージ4「カニ軍団のしま」限定。他のステージに移動する際は必ずfalseで呼び出すこと。
 */
function setRaftVisual(enabled) {
  const targets = [player, ...fieldPartyModels];
  targets.forEach(m => {
    if (!m) return;
    if (enabled) {
      if (m.userData.raftMesh) return; // 既についていれば何もしない
      const raft = buildRaft();
      raft.position.y = -0.05;
      m.add(raft);
      m.userData.raftMesh = raft;
    } else if (m.userData.raftMesh) {
      m.remove(m.userData.raftMesh);
      m.userData.raftMesh = null;
    }
  });
}

