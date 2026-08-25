/* =========================================================
   maze-generate.js — 迷路: 生成アルゴリズム・壁・宝箱・回復地点・敵スポーン・後片付け
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   内容: 再帰バックトラッカーによる迷路生成, 壁セグメント/当たり判定,
        宝箱(開封演出含む), 回復地点(いやしのいずみ), 敵スポーン,
        ステージオブジェクトの一括削除
   依存: maze-render.js
   読み込み順: maze-render.js → maze-generate.js → maze-stage1〜5.js → ...
========================================================= */

/**
 * 迷路の壁際に、雰囲気づくり用の装飾(木・岩など、当たり判定なし)を散らして配置する。
 */
function scatterMazeDecorations(grid: any[][], cols: number, rows: number, buildFn: () => any, opts: any = {}): void {
  const density: number  = opts.density ?? 0.32;
  const [minS, maxS] = opts.scaleRange || [0.85, 1.25];
  const exclude  = new Set((opts.excludeCells || []).map((p: any) => `${p.r},${p.c}`));
  const cellConst = typeof (window as any).CELL === 'number' ? (window as any).CELL : 4;
  const edgeOffset = cellConst * 0.32;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (exclude.has(`${r},${c}`)) continue;
      const cell = grid[r][c];
      const closedDirs: { dx: number; dz: number }[] = [];
      if (cell.walls.N) closedDirs.push({ dx: 0, dz: -edgeOffset });
      if (cell.walls.S) closedDirs.push({ dx: 0, dz:  edgeOffset });
      if (cell.walls.E) closedDirs.push({ dx:  edgeOffset, dz: 0 });
      if (cell.walls.W) closedDirs.push({ dx: -edgeOffset, dz: 0 });
      if (!closedDirs.length) continue;
      if (Math.random() > density) continue;

      const pick = closedDirs[Math.floor(Math.random() * closedDirs.length)];
      const obj  = buildFn();
      const s    = minS + Math.random() * (maxS - minS);
      obj.scale.set(s, s, s);
      obj.rotation.y = Math.random() * Math.PI * 2;
      obj.position.set(cellToWorldX(c) + pick.dx, 0, cellToWorldZ(r) + pick.dz);
      if ((window as any).scene) (window as any).scene.add(obj);
      stageDecorations.push(obj);
    }
  }
}

/* ---------------------------------------------------------
   迷路生成 (再帰バックトラッカー)
--------------------------------------------------------- */
function generateMaze(cols: number, rows: number): any[][] {
  const grid: any[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: any[] = [];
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

  const stack: { r: number; c: number }[] = [{ r: 0, c: 0 }];
  grid[0][0].visited = true;

  while (stack.length) {
    const cur       = stack[stack.length - 1];
    const neighbors: { r: number; c: number; dir: typeof dirs[0] }[] = [];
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
function findFarthestCell(grid: any[][], cols: number, rows: number): { r: number; c: number; d: number } {
  const dist = grid.map(row => row.map(() => -1));
  const queue = [{ r: 0, c: 0 }];
  dist[0][0] = 0;
  let farthest = { r: 0, c: 0, d: 0 };

  while (queue.length) {
    const cur  = queue.shift()!;
    const d    = dist[cur.r][cur.c];
    if (d > farthest.d) farthest = { r: cur.r, c: cur.c, d };
    const cell  = grid[cur.r][cur.c];
    const moves: { r: number; c: number }[] = [];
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
function bfsDistances(grid: any[][], cols: number, rows: number, startR: number = 0, startC: number = 0): number[][] {
  const dist = grid.map(row => row.map(() => -1));
  const queue = [{ r: startR, c: startC }];
  dist[startR][startC] = 0;
  while (queue.length) {
    const cur  = queue.shift()!;
    const d    = dist[cur.r][cur.c];
    const cell = grid[cur.r][cur.c];
    const moves: { r: number; c: number }[] = [];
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
 */
function findSecondFarthestCell(grid: any[][], cols: number, rows: number, excludeR: number, excludeC: number): { r: number; c: number; d: number } {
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

/**
 * 迷路を「ブレイド化」する (2026/08/13 追加)。
 */
function braidMaze(grid: any[][], cols: number, rows: number, loopChance: number = (window as any).MAZE_BRAID_CHANCE || 0.2): void {
  const dirs = [
    { name: 'N', dr: -1, dc:  0, opp: 'S' },
    { name: 'S', dr:  1, dc:  0, opp: 'N' },
    { name: 'E', dr:  0, dc:  1, opp: 'W' },
    { name: 'W', dr:  0, dc: -1, opp: 'E' },
  ];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = grid[r][c];
      const openCount = dirs.reduce((n, d) => n + (cell.walls[d.name] ? 0 : 1), 0);
      if (openCount !== 1) continue;           // 行き止まり(開いている方向が1つ)だけが対象
      if (Math.random() > loopChance) continue; // 確率で「あえて」行き止まりのまま残す

      const candidates = dirs.filter(d => {
        if (!cell.walls[d.name]) return false;
        const nr = r + d.dr, nc = c + d.dc;
        return nr >= 0 && nr < rows && nc >= 0 && nc < cols;
      });
      if (candidates.length === 0) continue;

      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      cell.walls[chosen.name] = false;
      grid[r + chosen.dr][c + chosen.dc].walls[chosen.opp] = false;
    }
  }
}

/* ---------------------------------------------------------
   壁セグメントの生成・当たり判定
--------------------------------------------------------- */
function addWallSegment(cx: number, cz: number, width: number, depth: number): void {
  const wallH = typeof (window as any).WALL_HEIGHT === 'number' ? (window as any).WALL_HEIGHT : 2.5;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, wallH, depth), wallMat);
  mesh.position.set(cx, wallH / 2, cz);
  mesh.castShadow    = true;
  mesh.receiveShadow = true;
  if ((window as any).scene) (window as any).scene.add(mesh);
  mazeWallMeshes.push(mesh);
  mazeWallColliders.push({
    minX: cx - width / 2, maxX: cx + width / 2,
    minZ: cz - depth / 2, maxZ: cz + depth / 2,
  });
}

/**
 * 取り外し可能な壁セグメント (2026/08/04 追加: ステージ6の「釣りゲート」用)。
 */
function addRemovableWallSegment(cx: number, cz: number, width: number, depth: number): { mesh: any; collider: any } {
  const wallH = typeof (window as any).WALL_HEIGHT === 'number' ? (window as any).WALL_HEIGHT : 2.5;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, wallH, depth), wallMat);
  mesh.position.set(cx, wallH / 2, cz);
  mesh.castShadow    = true;
  mesh.receiveShadow = true;
  if ((window as any).scene) (window as any).scene.add(mesh);
  mazeWallMeshes.push(mesh);
  const collider = {
    minX: cx - width / 2, maxX: cx + width / 2,
    minZ: cz - depth / 2, maxZ: cz + depth / 2,
  };
  mazeWallColliders.push(collider);
  return { mesh, collider };
}

function removeRemovableWallSegment(handle: any): void {
  if (!handle) return;
  if ((window as any).scene) (window as any).scene.remove(handle.mesh);
  mazeWallMeshes    = mazeWallMeshes.filter(m => m !== handle.mesh);
  mazeWallColliders = mazeWallColliders.filter(c => c !== handle.collider);
}

/* ---------------------------------------------------------
   ボタン(スイッチ)ギミック (2026/08/12 追加)
--------------------------------------------------------- */
let switchButtons: any[] = []; // { mesh, x, z, groupId, pressed }
let switchGates: any[]    = []; // { handle, groupId, requiredCount, opened }
let switchHintUntil: number        = 0;
let switchInteractionUntil: number = 0;

/** ボタンの見た目 (押されるとへこんで色が変わる、餅の的をイメージ) */
function buildSwitchButton(): any {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.6, 0.22, 12),
    new THREE.MeshStandardMaterial({ color: 0x5a4a3a, flatShading: true, roughness: 0.8 })
  );
  base.position.y = 0.11;
  base.castShadow = true;
  g.add(base);

  const padMat = new THREE.MeshStandardMaterial({
    color: 0xd8a850, emissive: 0x5a3010, emissiveIntensity: 0.25, flatShading: true,
  });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 12), padMat);
  pad.position.y = 0.29;
  pad.castShadow = true;
  g.add(pad);

  const light = new THREE.PointLight(0xffcf80, 0, 3.2, 2); // 初期は消灯
  light.position.y = 0.5;
  g.add(light);

  g.userData.pad    = pad;
  g.userData.padMat = padMat;
  g.userData.light  = light;
  return g;
}

/** ボタンを1つ配置する。同じgroupIdのボタン全てが押されると対応するゲートが開く */
function spawnSwitchButton(x: number, z: number, groupId: any): void {
  const mesh = buildSwitchButton();
  mesh.position.set(x, 0, z);
  if ((window as any).scene) (window as any).scene.add(mesh);
  switchButtons.push({ mesh, x, z, groupId, pressed: false });
}

/**
 * 取り外し可能な壁を「ゲート」として登録する。
 */
function registerSwitchGate(handle: any, groupId: any, requiredCount: number): void {
  switchGates.push({ handle, groupId, requiredCount, opened: false });
}

function pressSwitchButton(btn: any): void {
  btn.pressed = true;
  btn.mesh.userData.pad.position.y = 0.20;
  btn.mesh.userData.padMat.color.setHex(0x7ad06a);
  btn.mesh.userData.padMat.emissive.setHex(0x1a4a10);
  btn.mesh.userData.light.intensity = 1.1;
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.pickup === 'function') (window as any).SFX.pickup();

  const pressedCount = switchButtons.filter(b => b.groupId === btn.groupId && b.pressed).length;
  for (const gate of switchGates) {
    if (gate.opened || gate.groupId !== btn.groupId) continue;
    if (pressedCount >= gate.requiredCount) {
      gate.opened = true;
      removeRemovableWallSegment(gate.handle);
      if (typeof (window as any).showToast === 'function') (window as any).showToast('ゴゴゴゴ……どこかで扉が開いた音がした！');
    }
  }
  if (!switchGates.some(g => g.groupId === btn.groupId && g.opened)) {
    const need = (switchGates.find(g => g.groupId === btn.groupId)?.requiredCount || 0) - pressedCount;
    if (need > 0 && typeof (window as any).showToast === 'function') (window as any).showToast(`ボタンを押した！ (のこり ${need}こ)`);
  }
}

/** ボタン演出とZキー押下判定(毎フレーム呼び出す) */
function updateSwitchButtons(): void {
  if (currentMapMode !== 'stage' || !switchButtons.length) return;
  if (typeof (window as any).dialogueOpen !== 'undefined' && (window as any).dialogueOpen) return;
  if (typeof (window as any).chestConfirmOpen !== 'undefined' && (window as any).chestConfirmOpen) return;
  if (typeof (window as any).gateConfirmOpen !== 'undefined' && (window as any).gateConfirmOpen) return;
  if ((window as any).battleState) return;

  const player = (window as any).player;
  const keys = (window as any).keys || {};
  if (!player) return;

  for (const btn of switchButtons) {
    if (btn.pressed) continue;
    const dist = Math.hypot(player.position.x - btn.x, player.position.z - btn.z);
    if (dist > 1.6) continue;
    if ((keys['z'] || keys['enter']) && performance.now() > switchInteractionUntil) {
      switchInteractionUntil = performance.now() + 900;
      pressSwitchButton(btn);
      return;
    }
    if (performance.now() > switchHintUntil) {
      switchHintUntil = performance.now() + 2200;
      if (typeof (window as any).showToast === 'function') (window as any).showToast('Zをおして ボタンをおす');
    }
  }
}

/** 指定座標(x,z)が壁コライダーと衝突しているか判定 */
function collidesWithWalls(x: number, z: number, radius: number): boolean {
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
function spawnChest(x: number, z: number, isGolden: boolean = false, id: string | null = null): void {
  if (id && openedChestIds.has(id)) return;

  const mesh = (typeof (window as any).buildChest === 'function') ? (window as any).buildChest() : new THREE.Group();
  if (isGolden) {
    mesh.traverse((child: any) => {
      if (!child.material?.color) return;
      child.material.color.setHex(child.material.color.getHex() === 0xd9a13c ? 0xffd447 : 0xb87818);
      child.material.emissive?.setHex(0x4a2600);
      if (child.material.emissiveIntensity !== undefined) child.material.emissiveIntensity = 0.35;
    });
  }
  mesh.position.set(x, 0, z);
  if ((window as any).scene) (window as any).scene.add(mesh);
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe45e })
  );
  marker.position.y = 1.8;
  mesh.add(marker);
  mesh.rotation.y = (Math.random() - 0.5) * 0.4;
  chests.push({ mesh, opened: false, isGolden, id, isMimic: false });
}

function spawnMimicChest(x: number, z: number, id: string | null = null): void {
  if (id && openedChestIds.has(id)) return;

  const mesh = (typeof (window as any).buildChest === 'function') ? (window as any).buildChest() : new THREE.Group();
  mesh.position.set(x, 0, z);
  mesh.rotation.y = (Math.random() - 0.5) * 0.4;
  if ((window as any).scene) (window as any).scene.add(mesh);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff5b75 }));
  marker.position.y = 1.8;
  mesh.add(marker);
  chests.push({ mesh, opened: false, isGolden: false, id, isMimic: true });
}

function openChest(chest: any): void {
  if (chest.opened) return;
  chest.opened = true;
  if (chest.isMimic) {
    if (chest.id) {
      openedChestIds.add(chest.id);
      if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
    }
    if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.hitBig === 'function') (window as any).SFX.hitBig();
    if (typeof (window as any).showToast === 'function') (window as any).showToast('ギギギ……その宝箱、動いた！？ ミミックだ！');
    if (typeof (window as any).triggerChestOpenAnimation === 'function') (window as any).triggerChestOpenAnimation(chest);
    setTimeout(() => {
      if ((window as any).scene) (window as any).scene.remove(chest.mesh);
      if (typeof (window as any).spawnMimic === 'function') (window as any).spawnMimic(chest.mesh.position.x, chest.mesh.position.z);
    }, 420);
    return;
  }
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.chest === 'function') (window as any).SFX.chest();
  if (typeof (window as any).triggerChestOpenAnimation === 'function') (window as any).triggerChestOpenAnimation(chest);
  if (chest.id) {
    openedChestIds.add(chest.id);
    if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
  }

  setTimeout(() => {
    if ((window as any).scene) (window as any).scene.remove(chest.mesh);
    let gotCoins = chest.isGolden ? 80 + Math.floor(Math.random() * 61) : 10 + Math.floor(Math.random() * 21);
    if (typeof (window as any).foodPoisonRewardMult === 'number') gotCoins = Math.round(gotCoins * (window as any).foodPoisonRewardMult);
    if (typeof (window as any).coins === 'number') (window as any).coins += gotCoins;

    const lootItems = [{ icon: '🪙', label: `コイン +${gotCoins}` }];
    let msg = `たからばこを あけた！ コイン+${gotCoins}`;
    const dropChance = typeof (window as any).CHEST_EQUIP_DROP_CHANCE === 'number' ? (window as any).CHEST_EQUIP_DROP_CHANCE : 0.45;
    if (chest.isGolden || Math.random() < dropChance) {
      const rolledRarity = chest.isGolden
        ? ((typeof (window as any).rollRarity === 'function') ? (window as any).rollRarity() : 3)
        : ((typeof (window as any).rollRarityCapped === 'function') ? (window as any).rollRarityCapped(2) : 2);
      const newEquip = (typeof (window as any).createEquipItem === 'function') ? (window as any).createEquipItem(rolledRarity) : null;
      if (newEquip) {
        if (Array.isArray((window as any).playerEquipInventory)) (window as any).playerEquipInventory.push(newEquip);
        msg += ` 「${newEquip.name}」も みつけた！`;
        const EQUIP_PART_ICON: Record<string, string> = { '頭': '🎩', '服': '👕', '足': '👢' };
        lootItems.push({ icon: EQUIP_PART_ICON[newEquip.part] || '⭐', label: newEquip.name });
      }
    }
    if (chest.isGolden && typeof collectStoryItem === 'function') {
      const gotItem = collectStoryItem((window as any).currentStageNo);
      if (gotItem) {
        msg += ` 「${gotItem.name}」を てにいれた！`;
        lootItems.push({ icon: '📜', label: gotItem.name });
      }
    }
    if (typeof (window as any).updateCurrencyUI === 'function') (window as any).updateCurrencyUI();
    if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);

    if (chest.isGolden && currentMapMode === 'bossArena' && typeof showStageClearScreen === 'function') {
      if (typeof (window as any).scheduleBossReturn === 'function') (window as any).scheduleBossReturn(120000);
      showStageClearScreen(lootItems, () => {
        if (typeof (window as any).scheduleBossReturn === 'function') (window as any).scheduleBossReturn(300);
      });
    } else {
      if (typeof (window as any).showToast === 'function') (window as any).showToast(msg);
      if (chest.isGolden && typeof (window as any).scheduleBossReturn === 'function') {
        (window as any).scheduleBossReturn(1600);
      }
    }
  }, 550);
}

function spawnMimic(x: number, z: number): void {
  const mimicType = {
    name: 'ミミック', color: 0x5d3828, build: (window as any).buildStage12Mimic || (() => new THREE.Group()),
    baseHp: 210, atk: 32, catchMod: 0, element: 'dark', uncatchable: true,
    fleeResistance: 1, moveName: 'かみつき',
    skillProfile: { role: 'attack', name: 'かみつき', dmgMult: 1.25, mpCost: 0, effectElement: 'dark', motion: 'smash', desc: '宝箱の口でかみつく' },
  };
  const mesh = mimicType.build();
  mesh.scale.set(1.25, 1.25, 1.25);
  mesh.position.set(x, 0, z);
  if ((window as any).scene) (window as any).scene.add(mesh);
  const marker = buildEnemyAlertMarker(true);
  marker.visible = true;
  mesh.add(marker);
  enemies.push({
    mesh, type: mimicType, hp: mimicType.baseHp, maxHp: mimicType.baseHp, alive: true,
    isGuardBoss: true, isMimic: true, wasChasing: false, visionRange: 8.5,
    visionAngle: Math.cos(Math.PI * 0.34), wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0, isDiscountSticker: false, chaseSpeedMult: 0.85,
    displayLevel: rollDisplayLevelForStage(currentStageNo, false)
  });
}

/* ---------------------------------------------------------
   ステージクリア演出 (2026/08/13 追加)
--------------------------------------------------------- */
function showLootRevealQueueThen(lootQueue: any[], onDone: () => void): void {
  const box    = document.getElementById('loot-reveal-modal');
  const iconEl = document.getElementById('loot-reveal-icon');
  const nameEl = document.getElementById('loot-reveal-name');
  const btn    = document.getElementById('btn-loot-reveal-next');
  if (!box || !lootQueue || !lootQueue.length) { onDone(); return; }

  const queue = lootQueue.slice();
  const showNext = () => {
    if (!queue.length) {
      box.style.display = 'none';
      onDone();
      return;
    }
    const item = queue.shift();
    if (iconEl) iconEl.textContent = item.icon;
    if (nameEl) nameEl.textContent = item.label;
    box.style.display = 'flex';
    if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.gacha === 'function') (window as any).SFX.gacha();
  };

  if (btn && !(btn as any)._lootRevealBound) {
    (btn as any)._lootRevealBound = true;
    btn.addEventListener('click', showNext);
  }
  showNext();
}

function showStageClearScreen(lootQueue: any[], onClose?: () => void): void {
  showLootRevealQueueThen(lootQueue, () => {
    const modal        = document.getElementById('stage-clear-modal');
    const listEl        = document.getElementById('stage-clear-loot-list');
    const stageNameEl   = document.getElementById('stage-clear-stagename');
    if (!modal) { if (onClose) onClose(); return; }

    const stages: any[] = (window as any).STAGES || [];
    const stage = (typeof currentStageNo === 'number') ? stages.find(s => s.no === currentStageNo) : null;
    if (stageNameEl) stageNameEl.textContent = stage ? stage.name : '';
    if (listEl) {
      listEl.innerHTML = lootQueue.map(item =>
        `<div class="stage-clear-loot-row"><span class="stage-clear-loot-icon">${item.icon}</span><span>${item.label}</span></div>`
      ).join('');
    }
    modal.style.display = 'flex';

    const btn = document.getElementById('btn-stage-clear-close');
    if (btn) {
      btn.onclick = () => {
        modal.style.display = 'none';
        if (onClose) onClose();
      };
    }
  });
}

/* ---------------------------------------------------------
   宝箱を開けるモーション (2026/07/26 追加)
--------------------------------------------------------- */
let openingChestAnims: any[] = [];

function triggerChestOpenAnimation(chest: any): void {
  const hinge = chest.mesh.userData.lidHinge;
  if (hinge) {
    openingChestAnims.push({ hinge, start: performance.now(), duration: 550 });
  }

  const sparkle = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 })
  );
  sparkle.position.copy(chest.mesh.position);
  sparkle.position.y += 1.3;
  if ((window as any).scene) (window as any).scene.add(sparkle);
  const sparkleStart = performance.now();
  (function animateSparkle() {
    const t = (performance.now() - sparkleStart) / 500;
    if (t >= 1) {
      if ((window as any).scene) (window as any).scene.remove(sparkle);
      if (typeof (window as any).disposeModel === 'function') (window as any).disposeModel(sparkle);
      return;
    }
    sparkle.scale.setScalar(1 + t * 3.2);
    sparkle.material.opacity = 1 - t;
    requestAnimationFrame(animateSparkle);
  })();
}

/** 毎フレーム呼び出して、開封中の宝箱のふたアニメを進める */
function updateChestAnimations(): void {
  if (openingChestAnims.length === 0) return;
  const now = performance.now();
  openingChestAnims = openingChestAnims.filter(a => {
    const t = Math.min(1, (now - a.start) / a.duration);
    const eased = 1 - Math.pow(1 - t, 3);
    a.hinge.rotation.x = -eased * 2.05;
    return t < 1;
  });
}

function buildBossGate(kind: string = 'boss'): any {
  const gate = new THREE.Group();
  const stone  = new THREE.MeshStandardMaterial({ color: 0x4a3028, flatShading: true });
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

function spawnBossGate(x: number, z: number, opts: any = {}): void {
  const kind = opts.kind || 'boss';
  const mesh = buildBossGate(kind);
  mesh.position.set(x, 0, z);
  if ((window as any).scene) (window as any).scene.add(mesh);
  stageDecorations.push(mesh);
  bossGate = {
    mesh, x, z, triggered: false, promptOpen: false, promptAnswered: false,
    kind,
    label: opts.label || 'ボスの間へ すすみますか？',
    desc:  opts.desc  || 'この先に入ると、たおすまで もどれません',
    nextAction: opts.nextAction || (() => { if (typeof setupBossArena === 'function') setupBossArena(); }),
  };
}

/**
 * 各ステージの「村マップ」共通処理 (2026/08/10 追加)
 */
function setupStageVillage(stageNo: number, opts: any): void {
  currentStageNo = stageNo;
  currentMapMode = 'stage';
  if (typeof (window as any).playBgm === 'function' && opts.bgm) (window as any).playBgm(opts.bgm);

  withSeededRandom(opts.seed, () => {
    clearStageObjects();
    setupMazeFloor();
    if (typeof opts.atmosphereFn === 'function') opts.atmosphereFn();
    if (opts.wallColor  != null) wallMat.color.setHex(opts.wallColor);
    if (opts.floorColor != null) mazeFloorMat.color.setHex(opts.floorColor);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    const half = 6.5;
    const wallThick = typeof (window as any).WALL_THICKNESS === 'number' ? (window as any).WALL_THICKNESS : 0.5;
    addWallSegment(0, -half, half * 2, wallThick);
    addWallSegment(0, half,  half * 2, wallThick);
    addWallSegment(-half, 0, wallThick, half * 2);
    addWallSegment(half, 0,  wallThick, half * 2);

    const startX = 0, startZ = half - 2;
    const player = (window as any).player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = Math.PI;
    }
    const fieldPartyModels: any[] = (window as any).fieldPartyModels || [];
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ + 1.3 * (i + 1));
    });

    if (typeof opts.decorateFn === 'function') opts.decorateFn(startX, startZ, half);

    spawnBossGate(0, -(half - 1.5), {
      kind:  'stairs',
      label: 'ダンジョンへ すすみますか？',
      desc:  'この先が本来の探索エリアです',
      nextAction: opts.enterDungeon,
    });
  });
}

function setupBossArena(): void {
  currentMapMode = 'bossArena';
  if (typeof (window as any).playBgm === 'function' && typeof (window as any).getBossBgm === 'function') {
    (window as any).playBgm((window as any).getBossBgm(currentStageNo));
  }
  clearStageObjects();
  setupMazeFloor();
  const scene = (window as any).scene;
  const hemi = (window as any).hemi;
  const sun = (window as any).sun;

  if (currentStageNo === 4) {
    setSeaAtmosphere();
    wallMat.color.setHex(0x1a3a4a);
    mazeFloorMat.color.setHex(0x1f6a8a);
  } else if (currentStageNo === 6) {
    if (typeof (window as any).setHarborAtmosphere === 'function') (window as any).setHarborAtmosphere();
    if (scene && scene.fog) {
      scene.fog.color.setHex(0x122a2e);
      scene.fog.near = 6;
      scene.fog.far  = 22;
      scene.background.setHex(0x0e2024);
    }
    if (hemi) hemi.intensity = 0.3;
    if (sun) sun.intensity  = 0.12;
    wallMat.color.setHex(0x1a2e2a);
    mazeFloorMat.color.setHex(0x143038);
  } else if (currentStageNo === 7) {
    if (typeof (window as any).setGrillAtmosphere === 'function') (window as any).setGrillAtmosphere();
    if (scene && scene.fog) {
      scene.fog.color.setHex(0x3a1208);
      scene.fog.near = 5;
      scene.fog.far  = 20;
      scene.background.setHex(0x240a04);
    }
    if (hemi) hemi.intensity = 0.55;
    if (sun) sun.intensity  = 0.5;
    wallMat.color.setHex(0x2a1008);
    mazeFloorMat.color.setHex(0x1c0a06);
  } else if (currentStageNo === 8) {
    if (typeof (window as any).setBakeryAtmosphere === 'function') (window as any).setBakeryAtmosphere();
    if (scene && scene.fog) {
      scene.fog.color.setHex(0x4a3018);
      scene.fog.near = 7;
      scene.fog.far  = 26;
      scene.background.setHex(0x3a2410);
    }
    if (hemi) hemi.intensity = 0.75;
    if (sun) sun.intensity  = 0.55;
    wallMat.color.setHex(0x5a3e20);
    mazeFloorMat.color.setHex(0x3a2814);
  } else if (currentStageNo === 9) {
    if (typeof (window as any).setCastleAtmosphere === 'function') (window as any).setCastleAtmosphere();
    if (scene && scene.fog) {
      scene.fog.color.setHex(0x201828);
      scene.fog.near = 6;
      scene.fog.far  = 24;
      scene.background.setHex(0x140e18);
    }
    if (hemi) hemi.intensity = 0.45;
    if (sun) sun.intensity  = 0.25;
    wallMat.color.setHex(0x4a4854);
    mazeFloorMat.color.setHex(0x3a1420);
  } else {
    setDungeonAtmosphere();
    wallMat.color.setHex(0x241a24);
  }
  if (minimapWrapEl) minimapWrapEl.style.display = 'none';

  const arenaHalf = 14;
  const wallThick = typeof (window as any).WALL_THICKNESS === 'number' ? (window as any).WALL_THICKNESS : 0.5;
  addWallSegment(0, -arenaHalf, arenaHalf * 2, wallThick);
  addWallSegment(0, arenaHalf, arenaHalf * 2, wallThick);
  addWallSegment(-arenaHalf, 0, wallThick, arenaHalf * 2);
  addWallSegment(arenaHalf, 0, wallThick, arenaHalf * 2);

  const player = (window as any).player;
  if (player) {
    player.position.set(0, 0, 8);
    player.rotation.y = Math.PI;
  }
  const fieldPartyModels: any[] = (window as any).fieldPartyModels || [];
  fieldPartyModels.forEach((m, i) => m.position.set(0, 0, 8 + 1.3 * (i + 1)));
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    spawnTorch(Math.cos(angle) * 10, Math.sin(angle) * 10);
  }
  spawnHealSpot(0, 5);
  const bossIdxMap = (window as any).STAGE_BOSS_TYPE_IDX || {};
  spawnBoss(0, -6, bossIdxMap[currentStageNo || 1] || 1);
}

/* ---------------------------------------------------------
   回復地点 (いやしのいずみ)
--------------------------------------------------------- */
function spawnHealSpot(x: number, z: number): void {
  const mesh = (typeof (window as any).buildHealSpring === 'function') ? (window as any).buildHealSpring() : new THREE.Group();
  mesh.position.set(x, 0, z);
  if ((window as any).scene) (window as any).scene.add(mesh);
  healSpots.push({ mesh, promptOpen: false, promptAnswered: false });
}

/**
 * 指定セルの近くで、まだ使われていない空きセルを1つ探して返す。
 */
function findNearbyFreeCell(centerR: number, centerC: number, usedSet: Set<string>): { r: number; c: number } | null {
  const rows = typeof (window as any).MAZE_ROWS === 'number' ? (window as any).MAZE_ROWS : 15;
  const cols = typeof (window as any).MAZE_COLS === 'number' ? (window as any).MAZE_COLS : 15;
  for (let radius = 1; radius <= Math.max(rows, cols); radius++) {
    const candidates: { r: number; c: number }[] = [];
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== radius) continue;
        const r = centerR + dr, c = centerC + dc;
        if (r < 0 || r >= rows || c < 0 || c >= cols) continue;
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
function updateHealSpots(): void {
  if (healSpots.length === 0) return;
  const t0 = performance.now() / 1000;
  for (const spot of healSpots) {
    const g = spot.mesh;
    if (!g || !g.userData) continue;
    const phase = g.userData.phase || 0;
    if (g.userData.crystal) g.userData.crystal.rotation.y = t0 * 0.8 + phase;
    if (g.userData.light)   g.userData.light.intensity = 0.85 + Math.sin(t0 * 2 + phase) * 0.25;
    (g.userData.motes || []).forEach((mote: any, i: number) => {
      const a = t0 * 0.6 + phase + (i / 5) * Math.PI * 2;
      mote.position.x = Math.cos(a) * 0.55;
      mote.position.z = Math.sin(a) * 0.55;
      mote.position.y = 0.35 + Math.sin(t0 * 2 + i) * 0.12;
    });
  }
}

/** プレイヤーが回復地点に近づいたときの判定・発動(毎フレーム呼び出す) */
function updateHealSpotTrigger(): void {
  if (typeof (window as any).healSpotConfirmOpen !== 'undefined' && (window as any).healSpotConfirmOpen) return;
  const player = (window as any).player;
  if (!player) return;
  const triggerDist = typeof (window as any).HEAL_SPOT_TRIGGER_DIST === 'number' ? (window as any).HEAL_SPOT_TRIGGER_DIST : 1.8;
  const resetDist = typeof (window as any).HEAL_SPOT_RESET_DIST === 'number' ? (window as any).HEAL_SPOT_RESET_DIST : 2.5;

  for (const spot of healSpots) {
    if (spot.promptOpen || !spot.mesh) continue;
    const dist = Math.hypot(
      player.position.x - spot.mesh.position.x,
      player.position.z - spot.mesh.position.z
    );
    if (dist < triggerDist && !spot.promptAnswered) {
      if (typeof (window as any).showHealSpotConfirm === 'function') (window as any).showHealSpotConfirm(spot);
      break;
    } else if (dist > resetDist && spot.promptAnswered) {
      spot.promptAnswered = false;
    }
  }
}

/* ---------------------------------------------------------
   学びの回廊 入口 (2026/08/04 追加)
--------------------------------------------------------- */
const CORRIDOR_TRIGGER_DIST = 1.9;

let corridorUsedForStage: Record<number, boolean> = {};

function buildCorridorEntranceMarker(): any {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '92px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⛩️', 64, 70);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  marker.scale.set(1.15, 1.15, 1);
  marker.position.y = 1.3;
  return marker;
}

/** 迷路内に「学びの回廊」の入口を1つ設置する */
function spawnCorridorEntrance(x: number, z: number, stageNo: number): void {
  if (corridorUsedForStage[stageNo]) return;
  const torii = typeof buildShrineTorii === 'function' ? buildShrineTorii(0xe74c3c) : buildCorridorEntranceMarker();
  torii.position.x = x;
  torii.position.z = z;
  if (typeof buildShrineTorii === 'function') {
    torii.position.y = 0;
    torii.scale.set(0.6, 0.6, 0.6);
  } else {
    torii.position.y = 1.3;
  }
  if ((window as any).scene) (window as any).scene.add(torii);
  corridorEntrances.push({ mesh: torii, stageNo, spawnY: torii.position.y });
}

/** 入口のふわふわアニメーション(毎フレーム呼び出す) */
function updateCorridorEntrances(): void {
  if (corridorEntrances.length === 0) return;
}

let corridorReturnState: any = null;

let corridorGateConfirmOpen: boolean = false;
let corridorGateConfirmTarget: any = null;
const corridorConfirmPanel = document.getElementById('corridor-confirm-panel');
const btnCorridorYes = document.getElementById('btn-corridor-yes');
const btnCorridorNo  = document.getElementById('btn-corridor-no');

function showCorridorGateConfirm(c: any): void {
  c.promptOpen = true;
  corridorGateConfirmOpen = true;
  corridorGateConfirmTarget = c;
  if (corridorConfirmPanel) corridorConfirmPanel.style.display = 'block';
}
function hideCorridorGateConfirm(): void {
  corridorGateConfirmOpen = false;
  if (corridorGateConfirmTarget) corridorGateConfirmTarget.promptOpen = false;
  corridorGateConfirmTarget = null;
  if (corridorConfirmPanel) corridorConfirmPanel.style.display = 'none';
}
if (btnCorridorYes) {
  btnCorridorYes.addEventListener('click', () => {
    const c = corridorGateConfirmTarget;
    hideCorridorGateConfirm();
    if (!c || typeof setupShrineArena !== 'function') return;
    const player = (window as any).player;
    corridorReturnState = {
      stageNo: c.stageNo,
      x: player ? player.position.x : 0,
      y: player ? player.position.y : 0,
      z: player ? player.position.z : 0,
      rotY: player ? player.rotation.y : 0,
      exploredCells: (typeof exploredCells !== 'undefined')
        ? exploredCells.map(row => row.slice())
        : null,
    };
    corridorUsedForStage[c.stageNo] = true;
    setupShrineArena(c.stageNo);
  });
}
if (btnCorridorNo) {
  btnCorridorNo.addEventListener('click', () => {
    if (corridorGateConfirmTarget) corridorGateConfirmTarget.promptAnswered = true;
    hideCorridorGateConfirm();
  });
}

/** 入口への近接判定(毎フレーム呼び出す) */
function updateCorridorEntranceProximity(): void {
  if (corridorEntrances.length === 0) return;
  if (typeof (window as any).dialogueOpen !== 'undefined' && (window as any).dialogueOpen) return;
  if (corridorGateConfirmOpen) return;

  const player = (window as any).player;
  if (!player) return;

  for (const c of corridorEntrances) {
    if (!c.mesh) continue;
    const dist = Math.hypot(player.position.x - c.mesh.position.x, player.position.z - c.mesh.position.z);
    const near = dist < CORRIDOR_TRIGGER_DIST;
    if (near && typeof (window as any).updateCorridorHint === 'function') (window as any).updateCorridorHint(true);
    if (near && !c.promptAnswered) {
      showCorridorGateConfirm(c);
      return;
    }
    if (!near && c.promptAnswered && dist > CORRIDOR_TRIGGER_DIST + 1.3) {
      c.promptAnswered = false;
    }
    if (near) return;
  }
  if (typeof (window as any).updateCorridorHint === 'function') (window as any).updateCorridorHint(false);
}

/* ---------------------------------------------------------
   村人NPC (2026/08/05 追加、試作)
--------------------------------------------------------- */
const VILLAGER_TRIGGER_DIST = 1.9;
let villagerInteractKeyWasDown: boolean = false;
let villagerTalkHintUntilCheck: boolean = false;

/**
 * 迷路内に村人NPCを1体配置する。
 */
function spawnVillagerNPC(x: number, z: number, dialogueLines: any): void {
  const mesh = (typeof (window as any).buildVillagerNPC === 'function') ? (window as any).buildVillagerNPC() : ((typeof (window as any).buildTrainerModel === 'function') ? (window as any).buildTrainerModel() : new THREE.Group());
  mesh.position.set(x, 0, z);
  if ((window as any).scene) (window as any).scene.add(mesh);
  villagerNPCs.push({ mesh, dialogueLines, cooldownUntil: 0 });
}

/** 村人の待機アニメーション(毎フレーム呼び出す) */
function updateVillagerIdle(dt: number): void {
  if (villagerNPCs.length === 0) return;
  const t0 = performance.now() / 1000;
  villagerNPCs.forEach(v => {
    if (v.mesh) v.mesh.rotation.z = Math.sin(t0 * 1.1) * 0.03;
  });
}

/** 村人への近接判定+入力処理(毎フレーム呼び出す) */
function updateVillagerProximity(): void {
  if (villagerNPCs.length === 0) return;
  const keys = (window as any).keys || {};
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const justPressed = keyDown && !villagerInteractKeyWasDown;
  villagerInteractKeyWasDown = keyDown;

  if (typeof (window as any).dialogueOpen !== 'undefined' && (window as any).dialogueOpen) return;

  const player = (window as any).player;
  if (!player) return;

  for (const v of villagerNPCs) {
    if (!v.mesh) continue;
    const dist = Math.hypot(player.position.x - v.mesh.position.x, player.position.z - v.mesh.position.z);
    const near = dist < VILLAGER_TRIGGER_DIST;
    if (near && typeof updateVillagerHint === 'function') updateVillagerHint(true);
    if (near && justPressed && performance.now() >= v.cooldownUntil) {
      v.cooldownUntil = performance.now() + 800;
      const lines = (typeof v.dialogueLines === 'function') ? v.dialogueLines() : v.dialogueLines;
      if (typeof (window as any).showDialogue === 'function' && lines) (window as any).showDialogue(lines);
      return;
    }
    if (near) return;
  }
  if (typeof updateVillagerHint === 'function') updateVillagerHint(false);
}

function updateVillagerHint(visible: boolean): void {
  const el = document.getElementById('villager-talk-hint');
  if (el) el.style.display = visible ? 'block' : 'none';
}
(window as any).updateVillagerHint = updateVillagerHint;

/* ---------------------------------------------------------
   敵スポーン
--------------------------------------------------------- */
function buildEnemyAlertMarker(isBoss: boolean = false): any {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 112px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('!', 64, 65);
  }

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

function applyColorVariantToMesh(mesh: any, colorHex: number = 0xffcf4d, emissiveHex: number = 0xff8a3d, intensity: number = 0.28): void {
  const tint = new THREE.Color(colorHex);
  const emissive = new THREE.Color(emissiveHex);
  mesh.traverse((child: any) => {
    if (!child.isMesh || !child.material) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    mats.forEach((mat: any) => {
      if (mat.color) mat.color.lerp(tint, intensity);
      if (mat.emissive) {
        mat.emissive.copy(emissive);
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0.15, 0.35);
      }
      if (mat.opacity !== undefined) mat.opacity = Math.min(1, (mat.opacity || 1) + 0.02);
    });
  });
}

function spawnEnemy(x: number, z: number, allowedIndices: number[] = [0, 1, 2, 3, 4], opts: any = {}): void {
  const randIdx = allowedIndices[Math.floor(Math.random() * allowedIndices.length)];
  const enemyTypes = (window as any).ENEMY_TYPES || [];
  const type  = enemyTypes[randIdx];
  if (!type) return;
  const mesh  = type.build();
  mesh.scale.set(1.3, 1.3, 1.3);
  mesh.position.set(x, 0, z);
  if ((window as any).scene) (window as any).scene.add(mesh);

  const standGuard = !!opts.standGuard;

  const marker = buildEnemyAlertMarker(standGuard);
  mesh.add(marker);
  mesh.userData.chaseMarker = marker;
  if (standGuard) {
    marker.visible = true;
    marker.material.color.setHex(0xff2020);
  }

  const stickerChance = typeof (window as any).DISCOUNT_STICKER_CHANCE === 'number' ? (window as any).DISCOUNT_STICKER_CHANCE : 0.08;
  const isDiscountSticker = !standGuard && Math.random() < stickerChance;
  if (isDiscountSticker) {
    applyColorVariantToMesh(mesh, 0xffcf4d, 0xff8a3d);
  }

  const chaseSpeedMult = Math.max(0.7, Math.min(1.35, 1.5 - type.baseHp / 150));

  enemies.push({
    mesh, type,
    hp: type.baseHp, maxHp: type.baseHp,
    alive: true,
    isGuardBoss: standGuard,
    wasChasing: false,
    visionRange: 8.5,
    visionAngle: Math.cos(Math.PI * 0.34),
    wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0,
    isDiscountSticker,
    chaseSpeedMult,
    displayLevel: rollDisplayLevelForStage(currentStageNo, standGuard),
  });
}

function rollDisplayLevelForStage(stageNo: any, isBoss: boolean): number {
  const stage = (typeof stageNo === 'number' && stageNo >= 1) ? stageNo : 1;
  const base1 = typeof (window as any).CAPTURE_LEVEL_BASE_STAGE1 !== 'undefined' ? (window as any).CAPTURE_LEVEL_BASE_STAGE1 : 1;
  const perStage = typeof (window as any).CAPTURE_LEVEL_PER_STAGE !== 'undefined' ? (window as any).CAPTURE_LEVEL_PER_STAGE : 5;
  let base = base1 + perStage * (stage - 1);
  if (isBoss) {
    const bossBonus = typeof (window as any).CAPTURE_LEVEL_BOSS_BONUS !== 'undefined' ? (window as any).CAPTURE_LEVEL_BOSS_BONUS : 8;
    base += bossBonus;
  }
  const variance = 0.85 + Math.random() * 0.3; // ±15%
  return Math.max(1, Math.round(base * variance));
}

function spawnTakeoEnemy(x: number, z: number): void {
  const takeoType = {
    name: 'タケオ',
    color: 0x2f6fd0,
    build: (typeof (window as any).buildTakeoNPC === 'function') ? (window as any).buildTakeoNPC : (window as any).buildTrainerModel,
    baseHp: 260, atk: 27, catchMod: 0, element: 'light',
    uncatchable: true, fleeResistance: 1,
    moveName: 'せいなるひかり',
  };
  const mesh = typeof takeoType.build === 'function' ? takeoType.build() : new THREE.Group();
  mesh.scale.set(1.3, 1.3, 1.3);
  mesh.position.set(x, 0, z);
  if ((window as any).scene) (window as any).scene.add(mesh);

  const marker = buildEnemyAlertMarker();
  mesh.add(marker);
  mesh.userData.chaseMarker = marker;

  enemies.push({
    mesh, type: takeoType,
    hp: takeoType.baseHp, maxHp: takeoType.baseHp,
    alive: true,
    wasChasing: false,
    visionRange: 8.5,
    visionAngle: Math.cos(Math.PI * 0.34),
    wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0,
    isDiscountSticker: false,
    chaseSpeedMult: 1,
  });
}

function spawnBoss(x: number, z: number, enemyTypeIdx: number = 1): void {
  const enemyTypes = (window as any).ENEMY_TYPES || [];
  const baseType = enemyTypes[enemyTypeIdx];
  if (!baseType) return;
  const bossHpMultStage1 = typeof (window as any).BOSS_HP_MULT_STAGE1 !== 'undefined' ? (window as any).BOSS_HP_MULT_STAGE1 : 4.5;
  const bossHpMultGeneral = typeof (window as any).BOSS_HP_MULT !== 'undefined' ? (window as any).BOSS_HP_MULT : 8.5;
  const hpMult = (currentStageNo === 1) ? bossHpMultStage1 : bossHpMultGeneral;
  const bossScale = typeof (window as any).BOSS_SCALE_MULT === 'number' ? (window as any).BOSS_SCALE_MULT : 1.6;
  const bossType = Object.assign({}, baseType, {
    baseHp:      Math.round(baseType.baseHp * hpMult),
    atk:         Math.round(baseType.atk * 1.6),
    battleScale: bossScale,
  });
  const mesh = baseType.build();
  mesh.scale.set(bossScale + 0.25, bossScale + 0.25, bossScale + 0.25);
  mesh.position.set(x, 0, z);
  if ((window as any).scene) (window as any).scene.add(mesh);

  const marker = buildEnemyAlertMarker(true);
  marker.visible = true;
  mesh.add(marker);

  enemies.push({
    mesh, type: bossType,
    hp: bossType.baseHp, maxHp: bossType.baseHp,
    alive: true, isBoss: true, isGuardBoss: true,
    enemyTypeIdx,
    wasChasing: false,
    visionRange: 10.5,
    visionAngle: Math.cos(Math.PI * 0.42),
    wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0,
    displayLevel: rollDisplayLevelForStage(currentStageNo, true),
  });
}

/* ---------------------------------------------------------
   ステージオブジェクトの一括削除
--------------------------------------------------------- */
function clearStageObjects(): void {
  if (typeof mazeSceneGeneration === 'number') mazeSceneGeneration++;
  const scene = (window as any).scene;

  mazeWallMeshes.forEach(m => { if (scene) scene.remove(m); disposeStageGeometry(m); });
  mazeWallMeshes   = [];
  mazeWallColliders = [];
  enemies.forEach(e => { if (e.mesh) { if (scene) scene.remove(e.mesh); disposeStageGeometry(e.mesh); } });
  enemies.length = 0;
  stageDecorations.forEach(d => { if (scene) scene.remove(d); disposeStageGeometry(d); });
  stageDecorations = [];
  torches.forEach(t => { if (scene) scene.remove(t); disposeStageGeometry(t); });
  torches = [];
  chests.forEach(c => { if (c.mesh) { if (scene) scene.remove(c.mesh); disposeStageGeometry(c.mesh); } });
  chests = [];
  healSpots.forEach(s => { if (s.mesh) { if (scene) scene.remove(s.mesh); disposeStageGeometry(s.mesh); } });
  healSpots = [];
  stageSecrets.forEach(s => { if (s.mesh) { if (scene) scene.remove(s.mesh); disposeStageGeometry(s.mesh); } });
  stageSecrets = [];
  corridorEntrances.forEach(c => { if (c.mesh) { if (scene) scene.remove(c.mesh); disposeStageGeometry(c.mesh); } });
  corridorEntrances = [];
  villagerNPCs.forEach(v => { if (v.mesh) { if (scene) scene.remove(v.mesh); disposeStageGeometry(v.mesh); } });
  villagerNPCs = [];
  bossGate = null;
  obstacles.length = 0;

  if (mazeFishingGate && mazeFishingGate.marker) { if (scene) scene.remove(mazeFishingGate.marker); disposeStageGeometry(mazeFishingGate.marker); }
  mazeFishingGate = null;
  mazeFishingState = 'idle';

  if (typeof (window as any).fishingRingCtrl !== 'undefined' && (window as any).fishingRingCtrl) {
    (window as any).fishingRingCtrl.destroy();
    (window as any).fishingRingCtrl = null;
  }
  const m = document.getElementById('fishing-ring-modal');
  if (m) m.style.display = 'none';

  if (typeof (window as any).shrineGates !== 'undefined') {
    (window as any).shrineGates.forEach((g: any) => { if (g.mesh) { if (scene) scene.remove(g.mesh); disposeStageGeometry(g.mesh); } });
    (window as any).shrineGates = [];
  }
  if ((window as any).shrineHonden) {
    if (scene) scene.remove((window as any).shrineHonden);
    disposeStageGeometry((window as any).shrineHonden);
    (window as any).shrineHonden = null;
  }
  if (typeof (window as any).altarGates !== 'undefined') {
    (window as any).altarGates.forEach((g: any) => { if (g.mesh) { if (scene) scene.remove(g.mesh); disposeStageGeometry(g.mesh); } });
    (window as any).altarGates = [];
  }
  if (typeof (window as any).stage11LightOfferings !== 'undefined') {
    (window as any).stage11LightOfferings.forEach((o: any) => { if (o.mesh) { if (scene) scene.remove(o.mesh); disposeStageGeometry(o.mesh); } });
    (window as any).stage11LightOfferings = [];
  }
  if (typeof switchButtons !== 'undefined') {
    switchButtons.forEach(b => { if (b.mesh) { if (scene) scene.remove(b.mesh); disposeStageGeometry(b.mesh); } });
    switchButtons = [];
  }
  if (typeof switchGates !== 'undefined') {
    switchGates.forEach(g => { if (g.handle) { if (scene) scene.remove(g.handle); disposeStageGeometry(g.handle); } });
    switchGates = [];
  }
}

let stageSecretHintUntil: number       = 0;
let stageSecretInteractionUntil: number = 0;

function createHiddenSecretMarker(x: number, z: number): any {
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

function placeHiddenStageSecret(x: number, z: number, opts: any = {}): void {
  const mesh = createHiddenSecretMarker(x, z);
  mesh.userData.hidden = true;
  if ((window as any).scene) (window as any).scene.add(mesh);
  stageDecorations.push(mesh);
  stageSecrets.push(Object.assign({ x, z, mesh, resolved: false }, opts));
}

function revealStageSecret(secret: any): void {
  secret.resolved = true;
  if (secret.mesh) {
    if ((window as any).scene) (window as any).scene.remove(secret.mesh);
    stageDecorations = stageDecorations.filter(d => d !== secret.mesh);
  }
  if (secret.kind === 'chest') {
    spawnChest(secret.x, secret.z, false, secret.id);
    if (typeof (window as any).showToast === 'function') (window as any).showToast('ひみつの たからばこを みつけた！');
  } else if (secret.kind === 'enemy') {
    spawnEnemy(secret.x, secret.z, secret.allowedIndices || [0, 2, 4, 5]);
    if (typeof (window as any).showToast === 'function') (window as any).showToast('どこからか かくれたモンスターが あらわれた！');
  }
}

function updateStageInteractables(dt: number = 0.016): void {
  if (currentMapMode !== 'stage' || !stageSecrets.length) return;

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

  if (typeof (window as any).dialogueOpen !== 'undefined' && (window as any).dialogueOpen) return;
  if (typeof (window as any).chestConfirmOpen !== 'undefined' && (window as any).chestConfirmOpen) return;
  if (typeof (window as any).gateConfirmOpen !== 'undefined' && (window as any).gateConfirmOpen) return;
  if ((window as any).battleState) return;

  const player = (window as any).player;
  const keys = (window as any).keys || {};
  if (!player) return;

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
      if (typeof (window as any).showToast === 'function') (window as any).showToast('Zをおして しらべる');
    }
  }
}

/** 迷路突入時、屋外の明るいフォグ/ライティングから暗い洞窟風の雰囲気に切り替える */
function setDungeonAtmosphere(): void {
  const scene = (window as any).scene;
  const hemi = (window as any).hemi;
  const sun = (window as any).sun;
  if (scene && scene.fog) {
    scene.fog.color.setHex(0x140f18);
    scene.fog.near = 6;
    scene.fog.far  = 26;
    scene.background.setHex(0x140f18);
  }
  if (hemi) hemi.intensity = 0.35;
  if (sun) sun.intensity  = 0.15;
}

/* ---------------------------------------------------------
   釣りゲート (2026/08/04 追加: ステージ6「魚介のしま」専用)
--------------------------------------------------------- */
let mazeFishingGate: any  = null; // { x, z, marker, wallHandle, resolved }
let mazeFishingState: string = 'idle'; // idle / waiting / bite
let mazeFishingCooldownUntil: number = 0;
let mazeFishingInteractKeyWasDown: boolean = false;
let mazeFishingHintUntil: number = 0;

function placeMazeFishingGate(spotX: number, spotZ: number, wallSpecs: { cx: number; cz: number; w: number; d: number }[]): void {
  const marker = (typeof (window as any).buildFishingSpotMarker === 'function') ? (window as any).buildFishingSpotMarker() : null;
  if (marker) {
    marker.position.set(spotX, 1.4, spotZ);
    if ((window as any).scene) (window as any).scene.add(marker);
    stageDecorations.push(marker);
  }
  const wallHandles = wallSpecs.map(w => addRemovableWallSegment(w.cx, w.cz, w.w, w.d));
  mazeFishingGate  = { x: spotX, z: spotZ, marker, wallHandles, resolved: false };
  mazeFishingState = 'idle';
}

function updateMazeFishingGate(): void {
  if (!mazeFishingGate || mazeFishingGate.resolved) return;
  if (mazeFishingGate.marker) {
    mazeFishingGate.marker.position.y = 1.4 + Math.sin(performance.now() * 0.0014) * 0.08;
  }
  if (typeof (window as any).dialogueOpen !== 'undefined' && (window as any).dialogueOpen) return;
  if (typeof (window as any).chestConfirmOpen !== 'undefined' && (window as any).chestConfirmOpen) return;
  if (typeof (window as any).gateConfirmOpen !== 'undefined' && (window as any).gateConfirmOpen) return;
  if (typeof (window as any).fishingStartConfirmOpen !== 'undefined' && (window as any).fishingStartConfirmOpen) return;
  if ((window as any).battleState) return;

  const player = (window as any).player;
  const keys = (window as any).keys || {};
  if (!player) return;

  const dist = Math.hypot(player.position.x - mazeFishingGate.x, player.position.z - mazeFishingGate.z);
  const near = dist <= 1.9;
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const justPressed = keyDown && !mazeFishingInteractKeyWasDown;
  mazeFishingInteractKeyWasDown = keyDown;

  if (near && mazeFishingState === 'idle' && performance.now() > mazeFishingHintUntil) {
    mazeFishingHintUntil = performance.now() + 2200;
    if (typeof (window as any).fishingRodTier === 'undefined' || (window as any).fishingRodTier <= 0) {
      if (typeof (window as any).showToast === 'function') (window as any).showToast('つりざおが無い…どうぐや(スイートポテト)で買ってこよう');
    } else if (typeof (window as any).baitCount === 'undefined' || (window as any).baitCount <= 0) {
      if (typeof (window as any).showToast === 'function') (window as any).showToast('えさが無い…どうぐやで買ってこよう');
    } else {
      if (typeof (window as any).showToast === 'function') (window as any).showToast('Zで つりを する(魚を釣らないと この先へ進めない)');
    }
  }

  if (mazeFishingState === 'bite') {
    if (justPressed && typeof (window as any).fishingRingCtrl !== 'undefined' && (window as any).fishingRingCtrl) (window as any).fishingRingCtrl.press();
    return;
  }

  if (!near || !justPressed) return;

  if (mazeFishingState === 'idle') {
    if (performance.now() < mazeFishingCooldownUntil) return;
    requestStartMazeFishing();
  }
}

function requestStartMazeFishing(): void {
  if (mazeFishingState !== 'idle') return;
  if (typeof (window as any).fishingRodTier === 'undefined' || (window as any).fishingRodTier <= 0) {
    if (typeof (window as any).showToast === 'function') (window as any).showToast('つりざおを 持っていないよ。どうぐやの スイートポテトに 相談してみよう！');
    return;
  }
  if (typeof (window as any).baitCount === 'undefined' || (window as any).baitCount <= 0) {
    if (typeof (window as any).showToast === 'function') (window as any).showToast('えさが ない！どうぐやで えさを 買ってこよう！');
    return;
  }
  if (typeof (window as any).showFishingStartConfirm !== 'function') { startMazeFishing(); return; }
  (window as any).showFishingStartConfirm(startMazeFishing);
}

function startMazeFishing(): void {
  if (mazeFishingState !== 'idle') return;
  if (typeof (window as any).fishingRodTier === 'undefined' || (window as any).fishingRodTier <= 0) {
    if (typeof (window as any).showToast === 'function') (window as any).showToast('つりざおを 持っていないよ。どうぐやの スイートポテトに 相談してみよう！');
    return;
  }
  if (typeof (window as any).baitCount === 'undefined' || (window as any).baitCount <= 0) {
    if (typeof (window as any).showToast === 'function') (window as any).showToast('えさが ない！どうぐやで えさを 買ってこよう！');
    return;
  }
  if (typeof (window as any).baitCount === 'number') (window as any).baitCount--;
  if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);

  const rodTiers = (window as any).FISHING_ROD_TIERS || [];
  const rodTierIdx = typeof (window as any).fishingRodTier === 'number' ? (window as any).fishingRodTier : 1;
  const rod = rodTiers[rodTierIdx] || { waitMin: 1200, waitMax: 3000 };
  mazeFishingState = 'waiting';
  if (typeof (window as any).showToast === 'function') (window as any).showToast('つりざおを なげた……');
  const player = (window as any).player;
  if (mazeFishingGate && mazeFishingGate.marker && player && typeof (window as any).animateFishingCastArc === 'function') {
    (window as any).animateFishingCastArc(mazeFishingGate.marker, player.position.x, player.position.z, mazeFishingGate.x, mazeFishingGate.z);
  }
  const waitMs = rod.waitMin + Math.random() * (rod.waitMax - rod.waitMin);
  const biteGeneration = (typeof mazeSceneGeneration === 'number') ? mazeSceneGeneration : null;
  setTimeout(() => triggerMazeFishingBite(rod, biteGeneration), waitMs);
}

function triggerMazeFishingBite(rod: any, biteGeneration: any): void {
  if (mazeFishingState !== 'waiting') return;
  const sceneChanged = (biteGeneration !== null)
    && (typeof mazeSceneGeneration === 'number')
    && mazeSceneGeneration !== biteGeneration;
  if (sceneChanged) {
    mazeFishingState = 'idle';
    return;
  }
  if (typeof (window as any).isFieldMenuOpen === 'function' && (window as any).isFieldMenuOpen()) {
    setTimeout(() => triggerMazeFishingBite(rod, biteGeneration), 300);
    return;
  }
  mazeFishingState = 'bite';
  if (typeof (window as any).showToast === 'function') (window as any).showToast('！！ なにか かかった！ Zで あわせろ！');
  if (typeof (window as any).openFishingRingUI === 'function') {
    (window as any).openFishingRingUI(rod, (success: boolean) => landMazeFish(success));
  } else {
    landMazeFish(true);
  }
}

function landMazeFish(success: boolean): void {
  mazeFishingState = 'idle';
  mazeFishingCooldownUntil = performance.now() + 900;
  if (!success) {
    if (typeof (window as any).showToast === 'function') (window as any).showToast('……にげられた');
    return;
  }
  if (!mazeFishingGate) return;
  mazeFishingGate.resolved = true;
  (mazeFishingGate.wallHandles || []).forEach((h: any) => removeRemovableWallSegment(h));
  if (mazeFishingGate.marker) {
    if ((window as any).scene) (window as any).scene.remove(mazeFishingGate.marker);
    stageDecorations = stageDecorations.filter(d => d !== mazeFishingGate.marker);
  }
  if (typeof (window as any).fishCount !== 'undefined') { (window as any).fishCount++; }
  if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
  if (typeof (window as any).showToast === 'function') (window as any).showToast('魚が つれた！ 道が ひらけた！');
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.levelUp === 'function') (window as any).SFX.levelUp();
}

/** 森の中の雰囲気に切り替える (2026/07/25 追加: ステージ2「わがしのしま」用) */
function setForestAtmosphere(): void {
  const scene = (window as any).scene;
  const hemi = (window as any).hemi;
  const sun = (window as any).sun;
  if (scene && scene.fog) {
    scene.fog.color.setHex(0x14260f);
    scene.fog.near = 7;
    scene.fog.far  = 24;
    scene.background.setHex(0x1c3016);
  }
  if (hemi) hemi.intensity = 0.55;
  if (sun) sun.intensity  = 0.3;
}

/** 南国の明るい雰囲気に切り替える (2026/07/28 追加: ステージ3「フルーツパーラーのしま」用) */
function setBeachAtmosphere(): void {
  const scene = (window as any).scene;
  const hemi = (window as any).hemi;
  const sun = (window as any).sun;
  if (scene && scene.fog) {
    scene.fog.color.setHex(0x8fd8e0);
    scene.fog.near = 9;
    scene.fog.far  = 30;
    scene.background.setHex(0x6cc7d8);
  }
  if (hemi) hemi.intensity = 0.85;
  if (sun) sun.intensity  = 0.55;
}

/** 荒波の海の雰囲気に切り替える (2026/07/28 追加: ステージ4「カニ軍団のしま」用) */
function setSeaAtmosphere(): void {
  const scene = (window as any).scene;
  const hemi = (window as any).hemi;
  const sun = (window as any).sun;
  if (scene && scene.fog) {
    scene.fog.color.setHex(0x1c4a5e);
    scene.fog.near = 8;
    scene.fog.far  = 27;
    scene.background.setHex(0x143848);
  }
  if (hemi) hemi.intensity = 0.6;
  if (sun) sun.intensity  = 0.35;
}

/** ステージ4用: 地面をゆらゆら揺れる海面風に見せるための小さな変形を与える */
function updateSeaStageFloor(): void {
  if (currentStageNo !== 4 || !mazeFloorMesh) return;
  const t = performance.now() * 0.001;
  mazeFloorMesh.position.y = 0.01 + Math.sin(t * 1.7) * 0.008;
  mazeFloorMesh.rotation.z = Math.sin(t * 0.8) * 0.012;
  if (mazeFloorMesh.material && mazeFloorMesh.material.map) {
    mazeFloorMesh.material.map.offset.x = (t * 0.03) % 1;
  }
}

/** 幻想的な修行の場の雰囲気に切り替える (2026/07/28 追加: ステージ5「海の精霊の修行の場」用) */
function setSpiritAtmosphere(): void {
  const scene = (window as any).scene;
  const hemi = (window as any).hemi;
  const sun = (window as any).sun;
  if (scene && scene.fog) {
    scene.fog.color.setHex(0xdff4f8);
    scene.fog.near = 7;
    scene.fog.far  = 24;
    scene.background.setHex(0xcdeef5);
  }
  if (hemi) hemi.intensity = 1.0;
  if (sun) sun.intensity  = 0.5;
}

/**
 * プレイヤー/パーティの足元にイカダを表示するかどうかを切り替える (2026/07/28 追加)
 */
function setRaftVisual(enabled: boolean): void {
  const fieldPartyModels: any[] = (window as any).fieldPartyModels || [];
  const targets = [(window as any).player, ...fieldPartyModels];
  targets.forEach(m => {
    if (!m) return;
    if (enabled) {
      if (m.userData.raftMesh) return;
      const raft = (typeof (window as any).buildRaft === 'function') ? (window as any).buildRaft() : new THREE.Group();
      raft.position.y = -0.05;
      m.add(raft);
      m.userData.raftMesh = raft;
    } else if (m.userData.raftMesh) {
      m.remove(m.userData.raftMesh);
      m.userData.raftMesh = null;
    }
  });
}

/* =========================================================
   学びの回廊 入口用の鳥居モデル・神社アリーナ
========================================================= */
function buildShrineTorii(accentColor: number = 0xc0392b): any {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.9, flatShading: true });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x3d1c04, roughness: 0.9, flatShading: true });

  [-1.8, 1.8].forEach(x => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 4.5, 8), woodMat);
    pillar.position.set(x, 2.25, 0);
    pillar.castShadow = true;
    group.add(pillar);
  });
  const kasagi = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.35, 0.4), darkWood);
  kasagi.position.set(0, 4.5, 0);
  kasagi.castShadow = true;
  group.add(kasagi);
  const shimaki = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.25, 0.35), woodMat);
  shimaki.position.set(0, 4.2, 0);
  shimaki.castShadow = true;
  group.add(shimaki);
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.2, 0.15), woodMat);
  nuki.position.set(0, 3.2, 0);
  nuki.castShadow = true;
  group.add(nuki);

  return group;
}

function buildShrineHonden(): any {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x3d1c04, roughness: 0.9 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8b7355, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1a251a, roughness: 0.9 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x8b0000, roughness: 0.5 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(6, 0.5, 5), baseMat);
  base.position.set(0, 0.25, 0);
  base.castShadow = true; base.receiveShadow = true;
  group.add(base);

  const body = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 4), wallMat);
  body.position.set(0, 2, 0);
  body.castShadow = true; body.receiveShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.5, 2, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.set(0, 4.5, 0);
  roof.castShadow = true;
  group.add(roof);

  const door = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 0.2), doorMat);
  door.position.set(0, 1.6, 2.0);
  group.add(door);
  group.userData.door = door;

  return group;
}

function setShrineAtmosphere(): void {
  const scene = (window as any).scene;
  const hemi = (window as any).hemi;
  const sun = (window as any).sun;
  if (scene) {
    scene.background.setHex(0x1c1930);
    if (scene.fog) {
      scene.fog.color.setHex(0x1c1930);
      scene.fog.near = 6;
      scene.fog.far  = 22;
    }
  }
  if (typeof wallMat !== 'undefined')      wallMat.color.setHex(0x2b2b3d);
  if (typeof mazeFloorMat !== 'undefined') mazeFloorMat.color.setHex(0x1e1e2a);
  if (hemi) hemi.intensity = 0.5;
  if (sun) sun.intensity = 0.32;
}

let shrineGates: any[] = [];
let shrineGateWasNear: boolean = false;

function setupShrineArena(stageNo: number): void {
  currentMapMode = 'corridor';
  shrineGateWasNear = false;
  const bgmPaths = (window as any).BGM_PATHS || {};
  const getBoss = (typeof (window as any).getBossBgm === 'function') ? (window as any).getBossBgm(stageNo) : bgmPaths.boss1;
  if (typeof (window as any).playBgm === 'function') (window as any).playBgm(bgmPaths.shrine || bgmPaths.boss2 || getBoss);
  clearStageObjects();
  setupMazeFloor();
  setShrineAtmosphere();

  if (typeof minimapWrapEl !== 'undefined' && minimapWrapEl) minimapWrapEl.style.display = 'none';

  const pathLen = 30;
  const wallThick = typeof (window as any).WALL_THICKNESS === 'number' ? (window as any).WALL_THICKNESS : 0.5;
  addWallSegment( 4, 0, wallThick, pathLen);
  addWallSegment(-4, 0, wallThick, pathLen);
  addWallSegment(0, -pathLen / 2, 8, wallThick);
  addWallSegment(0,  pathLen / 2, 8, wallThick);

  for (let z = 10; z >= -10; z -= 5) {
    spawnTorch( 3, z);
    spawnTorch(-3, z);
  }

  const honden = buildShrineHonden();
  honden.position.set(0, 0, -11);
  if ((window as any).scene) (window as any).scene.add(honden);
  stageDecorations.push(honden);
  (window as any).shrineHonden = honden;

  const gateZPositions = [6, 0, -6];
  shrineGates = [];
  gateZPositions.forEach((z, i) => {
    const torii = buildShrineTorii(0xe74c3c);
    torii.position.set(0, 0, z);
    if ((window as any).scene) (window as any).scene.add(torii);
    stageDecorations.push(torii);
    shrineGates.push({ mesh: torii, z, questionIdx: i, answered: false });
  });

  const player = (window as any).player;
  if (player) {
    player.position.set(0, 0, 13);
    player.rotation.y = Math.PI;
  }
  const fieldPartyModels: any[] = (window as any).fieldPartyModels || [];
  fieldPartyModels.forEach((m, i) => m.position.set(0, 0, 13 + 1.2 * (i + 1)));

  if (typeof (window as any).initShrineQuizzes === 'function') {
    (window as any).initShrineQuizzes(stageNo);
  }
}
(window as any).setupShrineArena = setupShrineArena;

function shineShrineHonden(): void {
  if (!(window as any).shrineHonden) return;
  const door = (window as any).shrineHonden.userData.door;
  if (door) {
    door.material.emissive.setHex(0xffaa00);
    door.material.emissiveIntensity = 0.8;
  }
  const light = new THREE.PointLight(0xffaa00, 1.5, 10);
  light.position.set(0, 2, 3);
  (window as any).shrineHonden.add(light);
}
(window as any).shineShrineHonden = shineShrineHonden;

function updateShrineGateProximity(): void {
  if (currentMapMode !== 'corridor' || !shrineGates || shrineGates.length === 0) return;
  if (typeof (window as any).dialogueOpen !== 'undefined' && (window as any).dialogueOpen) return;

  const gate = shrineGates
    .filter(g => !g.answered)
    .sort((a, b) => a.questionIdx - b.questionIdx)[0];

  if (!gate) {
    shrineGateWasNear = false;
    return;
  }

  const player = (window as any).player;
  if (!player) return;

  const dist = Math.abs(player.position.z - gate.z);
  const inRange = dist < 2.0 && Math.abs(player.position.x) < 3.0;
  if (inRange && !shrineGateWasNear && typeof (window as any).openShrineQuiz === 'function') {
    (window as any).openShrineQuiz(gate.questionIdx);
  }
  shrineGateWasNear = inRange;
}

function reloadCurrentStage(stageNo: number): void {
  currentMapMode = 'stage';
  clearStageObjects();

  const floorFn = (window as any)['setupStage' + stageNo + 'Floor1'];
  const setupFn = (typeof floorFn === 'function') ? floorFn : (window as any)['setupStage' + stageNo];
  if (typeof setupFn === 'function') {
    setupFn();
  } else {
    console.warn('[reloadCurrentStage] setupStage' + stageNo + '(Floor1) が見つかりません。フィールドの雰囲気だけ復元します。');
    if (typeof (window as any).resetFieldAtmosphere === 'function') (window as any).resetFieldAtmosphere();
  }
}
(window as any).reloadCurrentStage = reloadCurrentStage;
