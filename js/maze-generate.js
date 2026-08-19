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
 * (2026/08/15 追加: 「単色の壁だけで質感が無い」との指摘を受けた第一弾対応)
 * 壁が閉じている方向にだけ寄せて置くことで、通路の真ん中を塞いで邪魔にならないようにしている。
 * @param {object[][]} grid  generateMaze()が返すグリッド
 * @param {number} cols, rows
 * @param {function():THREE.Object3D} buildFn  装飾を1つ作るビルダー関数(呼ぶたびに新規メッシュを返すこと)
 * @param {object} opts
 *   density: 0〜1。壁際があるセルのうち実際に置く割合(既定0.32)
 *   scaleRange: [min,max] 見た目にばらつきを出すスケール範囲(既定[0.85,1.25])
 *   excludeCells: 置きたくないセル配列 [{r,c}, ...] (スタート地点や階段セルなど)
 */
function scatterMazeDecorations(grid, cols, rows, buildFn, opts = {}) {
  const density  = opts.density ?? 0.32;
  const [minS, maxS] = opts.scaleRange || [0.85, 1.25];
  const exclude  = new Set((opts.excludeCells || []).map(p => `${p.r},${p.c}`));
  const edgeOffset = CELL * 0.32;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (exclude.has(`${r},${c}`)) continue;
      const cell = grid[r][c];
      const closedDirs = [];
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
      scene.add(obj);
      stageDecorations.push(obj);
    }
  }
}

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

/**
 * 迷路を「ブレイド化」する (2026/08/13 追加)。
 * generateMaze()は再帰バックトラッカーなので、出来上がる迷路は必ず
 * 「行き止まりだらけの一本道ツリー」になる(セル間の経路が常に1通りしかない)。
 * これが全ステージで同じ手触りになってしまう最大の原因だったため、
 * 行き止まりセルを一定確率で見つけて隣の壁を1枚壊し、ループ(周回できる経路)を作る。
 *
 * 呼び出しタイミングは generateMaze() の直後、findFarthestCell() などで
 * ボス/宝箱位置を決めた「後」がおすすめ(先に純粋な木構造でBFS距離を出してから、
 * 見た目上のバリエーションとしてループを足す、という役割分担にするため)。
 *
 * @param {object[][]} grid
 * @param {number} cols
 * @param {number} rows
 * @param {number} loopChance 0〜1。行き止まり1つあたりループ化する確率
 */
function braidMaze(grid, cols, rows, loopChance = MAZE_BRAID_CHANCE) {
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

      // まだ壁が残っている方向のうち、盤面内に収まるものを候補にする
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

/**
 * 取り外し可能な壁セグメント (2026/08/04 追加: ステージ6の「釣りゲート」用)。
 * 通常のaddWallSegment()は共有配列に積むだけで後から個別に消せないため、
 * 返り値のハンドルでこの壁だけを後から removeRemovableWallSegment() で消せるようにする。
 */
function addRemovableWallSegment(cx, cz, width, depth) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, WALL_HEIGHT, depth), wallMat);
  mesh.position.set(cx, WALL_HEIGHT / 2, cz);
  mesh.castShadow    = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  mazeWallMeshes.push(mesh);
  const collider = {
    minX: cx - width / 2, maxX: cx + width / 2,
    minZ: cz - depth / 2, maxZ: cz + depth / 2,
  };
  mazeWallColliders.push(collider);
  return { mesh, collider };
}

function removeRemovableWallSegment(handle) {
  if (!handle) return;
  scene.remove(handle.mesh);
  mazeWallMeshes    = mazeWallMeshes.filter(m => m !== handle.mesh);
  mazeWallColliders = mazeWallColliders.filter(c => c !== handle.collider);
}

/* ---------------------------------------------------------
   ボタン(スイッチ)ギミック (2026/08/12 追加)
   同じgroupIdのボタンを指定数ぶん押すと、対応するswitchGateの
   取り外し可能な壁が開く。宝物庫や近道など、任意のオマケ要素の
   解放条件として汎用的に使える。
--------------------------------------------------------- */
let switchButtons = []; // { mesh, x, z, groupId, pressed }
let switchGates    = []; // { handle, groupId, requiredCount, opened }
let switchHintUntil        = 0;
let switchInteractionUntil = 0;

/** ボタンの見た目 (押されるとへこんで色が変わる、餅の的をイメージ) */
function buildSwitchButton() {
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
function spawnSwitchButton(x, z, groupId) {
  const mesh = buildSwitchButton();
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  switchButtons.push({ mesh, x, z, groupId, pressed: false });
}

/**
 * 取り外し可能な壁を「ゲート」として登録する。あらかじめ
 * addRemovableWallSegment() で作った壁のハンドルを渡す。
 * 同じgroupIdのボタンがrequiredCount個押されると自動で開く。
 */
function registerSwitchGate(handle, groupId, requiredCount) {
  switchGates.push({ handle, groupId, requiredCount, opened: false });
}

function pressSwitchButton(btn) {
  btn.pressed = true;
  btn.mesh.userData.pad.position.y = 0.20;
  btn.mesh.userData.padMat.color.setHex(0x7ad06a);
  btn.mesh.userData.padMat.emissive.setHex(0x1a4a10);
  btn.mesh.userData.light.intensity = 1.1;
  if (typeof SFX !== 'undefined' && SFX.pickup) SFX.pickup();

  const pressedCount = switchButtons.filter(b => b.groupId === btn.groupId && b.pressed).length;
  for (const gate of switchGates) {
    if (gate.opened || gate.groupId !== btn.groupId) continue;
    if (pressedCount >= gate.requiredCount) {
      gate.opened = true;
      removeRemovableWallSegment(gate.handle);
      showToast('ゴゴゴゴ……どこかで扉が開いた音がした！');
    }
  }
  if (!switchGates.some(g => g.groupId === btn.groupId && g.opened)) {
    const need = (switchGates.find(g => g.groupId === btn.groupId)?.requiredCount || 0) - pressedCount;
    if (need > 0) showToast(`ボタンを押した！ (のこり ${need}こ)`);
  }
}

/** ボタン演出とZキー押下判定(毎フレーム呼び出す) */
function updateSwitchButtons() {
  if (currentMapMode !== 'stage' || !switchButtons.length) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (typeof chestConfirmOpen !== 'undefined' && chestConfirmOpen) return;
  if (typeof gateConfirmOpen !== 'undefined' && gateConfirmOpen) return;
  if (battleState) return;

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
      showToast('Zをおして ボタンをおす');
    }
  }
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
  chests.push({ mesh, opened: false, isGolden, id, isMimic: false });
}

function spawnMimicChest(x, z, id = null) {
  if (id && openedChestIds.has(id)) return;
  const mesh = buildChest();
  mesh.position.set(x, 0, z);
  mesh.rotation.y = (Math.random() - 0.5) * 0.4;
  scene.add(mesh);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff5b75 }));
  marker.position.y = 1.8;
  mesh.add(marker);
  chests.push({ mesh, opened: false, isGolden: false, id, isMimic: true });
}

function openChest(chest) {
  if (chest.opened) return;
  chest.opened = true;
  if (chest.isMimic) {
    if (chest.id) {
      openedChestIds.add(chest.id);
      if (typeof saveGame === 'function') saveGame(false);
    }
    if (typeof SFX !== 'undefined' && SFX.hitBig) SFX.hitBig();
    showToast('ギギギ……その宝箱、動いた！？ ミミックだ！');
    if (typeof triggerChestOpenAnimation === 'function') triggerChestOpenAnimation(chest);
    setTimeout(() => {
      scene.remove(chest.mesh);
      if (typeof spawnMimic === 'function') spawnMimic(chest.mesh.position.x, chest.mesh.position.z);
    }, 420);
    return;
  }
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
    // 2026/08/13 変更: 金の宝箱は「アイテムのロゴを1つずつ表示→ステージクリア画面」で見せる。
    // 通常の宝箱は従来どおりトーストのみ。
    const lootItems = [{ icon: '🪙', label: `コイン +${gotCoins}` }];
    let msg = `たからばこを あけた！ コイン+${gotCoins}`;
    // 2026/08/02 修正: ダイヤの入手経路を「宝箱からのランダムドロップ」から
    // 「ステージ初回クリア時に1個だけ」に一本化したため、宝箱からのダイヤ抽選は廃止
    // 一定確率で装備もドロップする(2026/07/24 追加)
    if (chest.isGolden || Math.random() < CHEST_EQUIP_DROP_CHANCE) {
      // 2026/08/04修正: ガチャ=星3以上、通常の宝箱=星1・2のみ、黄金の宝箱=フルレンジ、で役割分担。
      // 黄金の宝箱(ボス撃破後の特別な宝箱)は据え置きでrollRarity()のまま
      const newEquip = createEquipItem(chest.isGolden ? rollRarity() : rollRarityCapped(2));
      playerEquipInventory.push(newEquip);
      msg += ` 「${newEquip.name}」も みつけた！`;
      const EQUIP_PART_ICON = { '頭': '🎩', '服': '👕', '足': '👢' };
      lootItems.push({ icon: EQUIP_PART_ICON[newEquip.part] || '⭐', label: newEquip.name });
    }
    // ものがたりアイテム (2026/07/27 追加: 金の宝箱限定。ステージごとに1つ、最初の1回だけ)
    if (chest.isGolden && typeof collectStoryItem === 'function') {
      const gotItem = collectStoryItem(currentStageNo);
      if (gotItem) {
        msg += ` 「${gotItem.name}」を てにいれた！`;
        lootItems.push({ icon: '📜', label: gotItem.name });
      }
    }
    updateCurrencyUI();
    // 2026/08/10 修正(重要バグ): 上の「開封済み」記録は開封直後に即セーブされるが、
    // 実際の中身(コイン・装備・ものがたりアイテム)はこの550ms後のタイムアウト内でしか付与されず、
    // ここでセーブしていなかったため、開封直後にアプリを閉じると「開封済みなのに中身だけ消える」
    // (=もう二度と受け取れない)という状態になり得た。中身付与の直後に改めてセーブする。
    if (typeof saveGame === 'function') saveGame(false);

    if (chest.isGolden && currentMapMode === 'bossArena' && typeof showStageClearScreen === 'function') {
      // ステージクリア画面を見ている間に、ボス撃破時に仕込まれた強制送還タイマーが
      // 割り込んで島へ引き戻されないよう、いったん長めに延長しておく
      if (typeof scheduleBossReturn === 'function') scheduleBossReturn(120000);
      showStageClearScreen(lootItems, () => {
        if (typeof scheduleBossReturn === 'function') scheduleBossReturn(300);
      });
    } else {
      showToast(msg); // showToastはtextContent表示のため装備名もプレーンテキストで追記する
      // ボス撃破後の金の宝箱を開けたら、少し間を置いてから島へ戻る
      // (2026/07/25 修正: 以前はボスを倒すとチェストを取りに行く前に
      //  1.8秒で強制送還されてしまい、金の宝箱が実質受け取れないバグがあった)
      if (chest.isGolden && typeof scheduleBossReturn === 'function') {
        scheduleBossReturn(1600);
      }
    }
  }, 550);
}

function spawnMimic(x, z) {
  const mimicType = {
    name: 'ミミック', color: 0x5d3828, build: buildStage12Mimic,
    baseHp: 210, atk: 32, catchMod: 0, element: 'dark', uncatchable: true,
    fleeResistance: 1, moveName: 'かみつき',
    skillProfile: { role: 'attack', name: 'かみつき', dmgMult: 1.25, mpCost: 0, effectElement: 'dark', motion: 'smash', desc: '宝箱の口でかみつく' },
  };
  const mesh = mimicType.build();
  mesh.scale.set(1.25, 1.25, 1.25);
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  const marker = buildEnemyAlertMarker(true);
  marker.visible = true;
  mesh.add(marker);
  enemies.push({ mesh, type: mimicType, hp: mimicType.baseHp, maxHp: mimicType.baseHp, alive: true, isGuardBoss: true, isMimic: true, wasChasing: false, visionRange: 8.5, visionAngle: Math.cos(Math.PI * 0.34), wanderTarget: new THREE.Vector3(x, 0, z), wanderTimer: 0, isDiscountSticker: false, chaseSpeedMult: 0.85, displayLevel: rollDisplayLevelForStage(currentStageNo, false) });
}

/* ---------------------------------------------------------
   ステージクリア演出 (2026/08/13 追加)
   金の宝箱の中身を1つずつ「アイテムげっと！」画面で見せたあと、
   最後に「ステージクリア！」で入手品をまとめて振り返る画面を出す。
--------------------------------------------------------- */
function showLootRevealQueueThen(lootQueue, onDone) {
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
    if (typeof SFX !== 'undefined' && typeof SFX.gacha === 'function') SFX.gacha();
  };

  if (btn && !btn._lootRevealBound) {
    btn._lootRevealBound = true;
    btn.addEventListener('click', showNext);
  }
  showNext();
}

function showStageClearScreen(lootQueue, onClose) {
  showLootRevealQueueThen(lootQueue, () => {
    const modal        = document.getElementById('stage-clear-modal');
    const listEl        = document.getElementById('stage-clear-loot-list');
    const stageNameEl   = document.getElementById('stage-clear-stagename');
    if (!modal) { if (onClose) onClose(); return; }

    const stage = (typeof STAGES !== 'undefined' && typeof currentStageNo === 'number')
      ? STAGES.find(s => s.no === currentStageNo) : null;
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

/**
 * 各ステージの「村マップ」共通処理 (2026/08/10 追加)
 * 村人NPC・小屋を置いた小さな安全エリアを独立した部屋として用意し、
 * 奥のゲートをくぐるとそのステージ本来のダンジョン(迷路)へ入る導線にする。
 * それまでは迷路の入口セルに村人・小屋を同居させていたが、手狭で見た目も窮屈だったため分離した。
 *
 * 2026/08/13 修正: 「全ステージに同じ村人NPC+小屋がいる」のは不自然、との指摘を受けて
 * 自動での村人NPC・小屋の設置をやめ、ステージごとの装飾はopts.decorateFnに委ねる方式に変更。
 * 何も渡さなければ、ただの何もない安全な待機部屋になる。
 *
 * @param {number} stageNo
 * @param {object} opts
 *   atmosphereFn: そのステージの雰囲気切り替え関数 (例: setForestAtmosphere)
 *   wallColor:  村エリアの壁色 (0x......、省略可)
 *   floorColor: 村エリアの床色 (0x......、省略可)
 *   bgm:        村エリアで流すBGMパス (省略時は無音のまま継続)
 *   seed:       withSeededRandom用のシード(ステージごとに固有の値を渡す)
 *   decorateFn: (startX, startZ, half) => void。このステージ独自の小物を配置したい時に渡す。
 *               stageDecorations/obstaclesへの登録は呼び出し側の責任で行うこと。
 *   enterDungeon: ゲートを抜けた時に呼ぶ関数(そのステージのFloor1セットアップ)
 */
function setupStageVillage(stageNo, opts) {
  currentStageNo = stageNo;
  currentMapMode = 'stage';
  if (typeof playBgm === 'function' && opts.bgm) playBgm(opts.bgm);

  withSeededRandom(opts.seed, () => {
    clearStageObjects();
    setupMazeFloor();
    if (typeof opts.atmosphereFn === 'function') opts.atmosphereFn();
    if (opts.wallColor  != null) wallMat.color.setHex(opts.wallColor);
    if (opts.floorColor != null) mazeFloorMat.color.setHex(opts.floorColor);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none'; // 迷路グリッドではないのでミニマップは非表示

    // 村エリアを囲う四方の壁 (迷路ではなく正方形の1部屋として構成)
    const half = 6.5;
    addWallSegment(0, -half, half * 2, WALL_THICKNESS);
    addWallSegment(0, half,  half * 2, WALL_THICKNESS);
    addWallSegment(-half, 0, WALL_THICKNESS, half * 2);
    addWallSegment(half, 0,  WALL_THICKNESS, half * 2);

    // プレイヤーは手前(南側)からスタート。奥(北側、-Z方向)にダンジョンへのゲートを置く
    const startX = 0, startZ = half - 2;
    player.position.set(startX, 0, startZ);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ + 1.3 * (i + 1));
    });

    // ステージ独自の小物 (2026/08/13 追加: 村人NPC+小屋の自動設置に代わる仕組み)
    if (typeof opts.decorateFn === 'function') opts.decorateFn(startX, startZ, half);

    // ダンジョンへのゲート。くぐる(近づいて「はい」)とそのステージの迷路本編が始まる
    spawnBossGate(0, -(half - 1.5), {
      kind:  'stairs',
      label: 'ダンジョンへ すすみますか？',
      desc:  'この先が本来の探索エリアです',
      nextAction: opts.enterDungeon,
    });
  });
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
  } else if (currentStageNo === 6) {
    // うに大王(ステージ6ボス)は深海のイメージなので、暗く沈んだ海底風の配色にする (2026/08/04 追加)
    if (typeof setHarborAtmosphere === 'function') setHarborAtmosphere();
    scene.fog.color.setHex(0x122a2e);
    scene.fog.near = 6;
    scene.fog.far  = 22;
    scene.background.setHex(0x0e2024);
    hemi.intensity = 0.3;
    sun.intensity  = 0.12;
    wallMat.color.setHex(0x1a2e2a);
    mazeFloorMat.color.setHex(0x143038);
  } else if (currentStageNo === 7) {
    // 溶岩ステーキ王(ステージ7ボス)は灼熱のグリル炉心のイメージなので、
    // 赤く発光したような明るめの配色にする (2026/08/05 追加)
    if (typeof setGrillAtmosphere === 'function') setGrillAtmosphere();
    scene.fog.color.setHex(0x3a1208);
    scene.fog.near = 5;
    scene.fog.far  = 20;
    scene.background.setHex(0x240a04);
    hemi.intensity = 0.55;
    sun.intensity  = 0.5;
    wallMat.color.setHex(0x2a1008);
    mazeFloorMat.color.setHex(0x1c0a06);
  } else if (currentStageNo === 8) {
    // 大あくびフランスパン将軍(ステージ8ボス)は焼きたてのオーブンの中のイメージなので、
    // これまでのステージより明るく、きつね色にあたたかい配色にする (2026/08/06 追加)
    if (typeof setBakeryAtmosphere === 'function') setBakeryAtmosphere();
    scene.fog.color.setHex(0x4a3018);
    scene.fog.near = 7;
    scene.fog.far  = 26;
    scene.background.setHex(0x3a2410);
    hemi.intensity = 0.75;
    sun.intensity  = 0.55;
    wallMat.color.setHex(0x5a3e20);
    mazeFloorMat.color.setHex(0x3a2814);
  } else if (currentStageNo === 9) {
    // カニロード(ステージ9ボス)は玉座の間のイメージなので、石造りの重厚な
    // 配色にする(食べ物テーマから離れた唯一のステージ。2026/08/06 追加)
    if (typeof setCastleAtmosphere === 'function') setCastleAtmosphere();
    scene.fog.color.setHex(0x201828);
    scene.fog.near = 6;
    scene.fog.far  = 24;
    scene.background.setHex(0x140e18);
    hemi.intensity = 0.45;
    sun.intensity  = 0.25;
    wallMat.color.setHex(0x4a4854);
    mazeFloorMat.color.setHex(0x3a1420);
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
  // 2026/08/14 修正: 自動発動(active)をやめ、宝箱と同じ「確認ダイアログ」方式にしたため、
  // promptOpen(確認中か)/promptAnswered(答えて離れるまで再度たずねないか)を持たせる
  healSpots.push({ mesh, promptOpen: false, promptAnswered: false });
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

/** プレイヤーが回復地点に近づいたときの判定・発動(毎フレーム呼び出す)。
 * (2026/08/14 修正: これまでは近づくだけで自動的に全回復していたが、宝箱と同じく
 *  「回復しますか？」を選べるようにした) */
function updateHealSpotTrigger() {
  if (typeof healSpotConfirmOpen !== 'undefined' && healSpotConfirmOpen) return;
  for (const spot of healSpots) {
    if (spot.promptOpen) continue;
    const dist = Math.hypot(
      player.position.x - spot.mesh.position.x,
      player.position.z - spot.mesh.position.z
    );
    if (dist < HEAL_SPOT_TRIGGER_DIST && !spot.promptAnswered) {
      if (typeof showHealSpotConfirm === 'function') showHealSpotConfirm(spot);
      break;
    } else if (dist > HEAL_SPOT_RESET_DIST && spot.promptAnswered) {
      spot.promptAnswered = false; // 十分離れたら再度たずねられるようにする
    }
  }
}

/* ---------------------------------------------------------
   学びの回廊 入口 (2026/08/04 追加。16シート参照)
   常時表示のビルボードマーカー(値引きシール・釣り場マーカーと同じCanvasテクスチャ方式)。
   宝探し感覚で見つけられるよう、隠しはせず遠くからでも見えるようにする。
--------------------------------------------------------- */
const CORRIDOR_TRIGGER_DIST = 1.9;

/**
 * 2026/08/11 追加: 1階に入ってから一度でも学びの回廊に挑戦したステージ番号を記録する。
 * これが立っている間は spawnCorridorEntrance() が鳥居を出さないようにし、
 * 「同じ1階滞在中に何度でも回廊に挑戦してガチャを回せてしまう」のを防ぐ。
 * 島から改めてそのステージへ「出発する」を押すたびにリセットされ、また挑戦できるようになる。
 */
let corridorUsedForStage = {};

function buildCorridorEntranceMarker() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = '92px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('⛩️', 64, 70);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  marker.scale.set(1.15, 1.15, 1);
  marker.position.y = 1.3;
  return marker;
}

/** 迷路内に「学びの回廊」の入口を1つ設置する */
function spawnCorridorEntrance(x, z, stageNo) {
  // 2026/08/11 追加: このステージの1階滞在中に既に回廊へ挑戦済みなら、鳥居はもう出さない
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
  scene.add(torii);
  corridorEntrances.push({ mesh: torii, stageNo, spawnY: torii.position.y });
}

/** 入口のふわふわアニメーション(毎フレーム呼び出す) */
function updateCorridorEntrances() {
  if (corridorEntrances.length === 0) return;
}

/**
 * 2026/08/11 追加: 回廊に入る直前のプレイヤー座標・向き・ミニマップ探索状況を
 * ここに保存しておき、回廊から戻ってきた時にそのまま復元する(迷路自体は同じ
 * シードで再生成されるだけなので見た目は変わらないが、以前は復元していなかった
 * ため「クリアしたら入口までワープする」ように見えるバグがあった)。
 */
let corridorReturnState = null;

/**
 * 学びの回廊 入口の確認ダイアログ (2026/08/11 追加)
 * 以前はZ/Enter/Spaceを押した瞬間に無警告で回廊へ突入していたが、ボスの間ゲートと
 * 同様に「近づいたら はい/いいえ を確認する」方式に統一した。
 */
let corridorGateConfirmOpen = false;
let corridorGateConfirmTarget = null;
const corridorConfirmPanel = document.getElementById('corridor-confirm-panel');
const btnCorridorYes = document.getElementById('btn-corridor-yes');
const btnCorridorNo  = document.getElementById('btn-corridor-no');

function showCorridorGateConfirm(c) {
  c.promptOpen = true;
  corridorGateConfirmOpen = true;
  corridorGateConfirmTarget = c;
  if (corridorConfirmPanel) corridorConfirmPanel.style.display = 'block';
}
function hideCorridorGateConfirm() {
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
    corridorReturnState = {
      stageNo: c.stageNo,
      x: player.position.x,
      y: player.position.y,
      z: player.position.z,
      rotY: player.rotation.y,
      exploredCells: (typeof exploredCells !== 'undefined')
        ? exploredCells.map(row => row.slice())
        : null,
    };
    corridorUsedForStage[c.stageNo] = true; // この1階滞在中はもう再挑戦できないようにする
    setupShrineArena(c.stageNo);
  });
}
if (btnCorridorNo) {
  btnCorridorNo.addEventListener('click', () => {
    if (corridorGateConfirmTarget) corridorGateConfirmTarget.promptAnswered = true; // 離れるまでは再度たずねない
    hideCorridorGateConfirm();
  });
}

/** 入口への近接判定(毎フレーム呼び出す)。近づくと自動的に確認ダイアログを出す */
function updateCorridorEntranceProximity() {
  if (corridorEntrances.length === 0) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (corridorGateConfirmOpen) return;

  for (const c of corridorEntrances) {
    const dist = Math.hypot(player.position.x - c.mesh.position.x, player.position.z - c.mesh.position.z);
    const near = dist < CORRIDOR_TRIGGER_DIST;
    if (near && typeof updateCorridorHint === 'function') updateCorridorHint(true);
    if (near && !c.promptAnswered) {
      showCorridorGateConfirm(c);
      return;
    }
    if (!near && c.promptAnswered && dist > CORRIDOR_TRIGGER_DIST + 1.3) {
      c.promptAnswered = false; // 十分離れたら再度たずねられるようにする
    }
    if (near) return; // 1体だけヒントを出せば十分
  }
  if (typeof updateCorridorHint === 'function') updateCorridorHint(false);
}


/* ---------------------------------------------------------
   村人NPC (2026/08/05 追加、試作。各ステージ入口付近に配置し、
   そのステージの背景ストーリーを話す。学びの回廊入口と同じ設計を踏襲。
   まずステージ1のみ試作し、手応えを見てから他ステージへ展開する。
--------------------------------------------------------- */
const VILLAGER_TRIGGER_DIST = 1.9;
let villagerInteractKeyWasDown = false;
let villagerTalkHintUntilCheck = false;

/**
 * 迷路内に村人NPCを1体配置する。
 * @param {number} x, {number} z - 配置座標
 * @param {Array} dialogueLines - showDialogue()にそのまま渡せる会話データ(story.jsのSTAGE_VILLAGE_DIALOGUES参照)
 */
function spawnVillagerNPC(x, z, dialogueLines) {
  const mesh = (typeof buildVillagerNPC === 'function') ? buildVillagerNPC() : buildTrainerModel();
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  villagerNPCs.push({ mesh, dialogueLines, cooldownUntil: 0 });
}

/** 村人の待機アニメーション(毎フレーム呼び出す)。軽く左右に揺れて「その場に佇んでいる」感を出す */
function updateVillagerIdle(dt) {
  if (villagerNPCs.length === 0) return;
  const t0 = performance.now() / 1000;
  villagerNPCs.forEach(v => {
    v.mesh.rotation.z = Math.sin(t0 * 1.1) * 0.03;
  });
}

/** 村人への近接判定+入力処理(毎フレーム呼び出す) */
function updateVillagerProximity() {
  if (villagerNPCs.length === 0) return;
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const justPressed = keyDown && !villagerInteractKeyWasDown;
  villagerInteractKeyWasDown = keyDown;

  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;

  for (const v of villagerNPCs) {
    const dist = Math.hypot(player.position.x - v.mesh.position.x, player.position.z - v.mesh.position.z);
    const near = dist < VILLAGER_TRIGGER_DIST;
    if (near && typeof updateVillagerHint === 'function') updateVillagerHint(true);
    if (near && justPressed && performance.now() >= v.cooldownUntil) {
      v.cooldownUntil = performance.now() + 800;
      // 2026/08/14 修正: dialogueLinesを固定配列だけでなく関数(初対面/2回目以降で内容を変える等)も渡せるようにした
      const lines = (typeof v.dialogueLines === 'function') ? v.dialogueLines() : v.dialogueLines;
      if (typeof showDialogue === 'function' && lines) showDialogue(lines);
      return;
    }
    if (near) return;
  }
  if (typeof updateVillagerHint === 'function') updateVillagerHint(false);
}

function updateVillagerHint(visible) {
  const el = document.getElementById('villager-talk-hint');
  if (el) el.style.display = visible ? 'block' : 'none';
}
window.updateVillagerHint = updateVillagerHint;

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
function applyColorVariantToMesh(mesh, colorHex = 0xffcf4d, emissiveHex = 0xff8a3d, intensity = 0.28) {
  const tint = new THREE.Color(colorHex);
  const emissive = new THREE.Color(emissiveHex);
  mesh.traverse((child) => {
    if (!child.isMesh || !child.material) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    mats.forEach((mat) => {
      if (mat.color) mat.color.lerp(tint, intensity);
      if (mat.emissive) {
        mat.emissive.copy(emissive);
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0.15, 0.35);
      }
      if (mat.opacity !== undefined) mat.opacity = Math.min(1, (mat.opacity || 1) + 0.02);
    });
  });
}

function spawnEnemy(x, z, allowedIndices = [0, 1, 2, 3, 4], opts = {}) {
  const randIdx = allowedIndices[Math.floor(Math.random() * allowedIndices.length)];
  const type  = ENEMY_TYPES[randIdx];
  const mesh  = type.build();
  mesh.scale.set(1.3, 1.3, 1.3);
  mesh.position.set(x, 0, z);
  scene.add(mesh);

  // 2026/08/15追加(仕様会議⑧): 「構えて待ち受ける」タイプの雑魚(カニ衛兵隊長など)は
  // 通常のマーカーではなく、spawnBoss()と同じ目立つ炎マーカーを使い、その場に立ったまま
  // プレイヤーを待ち受ける(徘徊しない・視界チェックで追ってこない)。
  const standGuard = !!opts.standGuard;

  // 追跡マーカー: 通常は黄色、追跡中は赤に変わる(構え待ちタイプは最初から目立つ表示に)
  const marker = buildEnemyAlertMarker(standGuard);
  mesh.add(marker);
  mesh.userData.chaseMarker = marker; // main.jsから参照できるよう保存
  if (standGuard) {
    marker.visible = true;
    marker.material.color.setHex(0xff2020);
  }

  // 値引きシール個体の抽選 (2026/08/02 追加。構え待ちタイプには付けない)
  const isDiscountSticker = !standGuard && Math.random() < DISCOUNT_STICKER_CHANCE;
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
    // standGuardタイプはisGuardBossを流用(main.jsの徘徊/視界チェックを両方スキップし、
    // プレイヤーが近づいた瞬間のエンカウント判定だけで戦闘に入る=「立ちふさがる番人」の挙動)
    isGuardBoss: standGuard,
    wasChasing: false,
    visionRange: 8.5,
    visionAngle: Math.cos(Math.PI * 0.34),
    wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0,
    isDiscountSticker, // 捕獲時にレアリティを底上げするために使う(battle-commands.js側で参照)
    chaseSpeedMult,
    // 2026/08/15追加(仕様会議④): マップ探索中に頭上表示するLv。厳密な計算式は不要
    // ("敵モンスターのLvは常識的な範囲で適当でOK"の指示)なので、ステージ基準値
    // (calcCaptureLevelと同じ考え方)に±15%程度のばらつきを持たせるだけの簡易値。
    displayLevel: rollDisplayLevelForStage(currentStageNo, standGuard),
  });
}

/**
 * マップ探索中に敵の頭上へ表示する、見た目用の目安レベルを算出する。
 * (2026/08/15追加。calcCaptureLevelと同じ「ステージ基準値」の考え方を流用しつつ、
 * ランダムなばらつきを加えただけの簡易版。厳密なバランス計算には使わない)
 */
function rollDisplayLevelForStage(stageNo, isBoss) {
  const stage = (typeof stageNo === 'number' && stageNo >= 1) ? stageNo : 1;
  let base = (typeof CAPTURE_LEVEL_BASE_STAGE1 !== 'undefined' ? CAPTURE_LEVEL_BASE_STAGE1 : 1)
    + (typeof CAPTURE_LEVEL_PER_STAGE !== 'undefined' ? CAPTURE_LEVEL_PER_STAGE : 5) * (stage - 1);
  if (isBoss) base += (typeof CAPTURE_LEVEL_BOSS_BONUS !== 'undefined' ? CAPTURE_LEVEL_BOSS_BONUS : 8);
  const variance = 0.85 + Math.random() * 0.3; // ±15%
  return Math.max(1, Math.round(base * variance));
}

/**
 * タケオを「敵」として配置する (2026/08/06 追加: ステージ9・ゲート4専用)。
 * ENEMY_TYPESに属さない特別な出現なので、spawnEnemy()とは別に用意している。
 * つかまえることはできない(uncatchable)。
 */
function spawnTakeoEnemy(x, z) {
  const takeoType = {
    name: 'タケオ',
    color: 0x2f6fd0,
    build: (typeof buildTakeoNPC === 'function') ? buildTakeoNPC : buildTrainerModel,
    baseHp: 260, atk: 27, catchMod: 0, element: 'light',
    uncatchable: true, fleeResistance: 1,
    moveName: 'せいなるひかり',
  };
  const mesh = takeoType.build();
  mesh.scale.set(1.3, 1.3, 1.3);
  mesh.position.set(x, 0, z);
  scene.add(mesh);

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

function spawnBoss(x, z, enemyTypeIdx = 1) {
  const baseType = ENEMY_TYPES[enemyTypeIdx];
  // 2026/08/11 修正: HP倍率は一箇所にまとめたBOSS_HP_MULT(config.js)を参照する形にした。
  // (以前は2.8をここに直書きしていたが、「ボスのHPを10倍に」との要望を受けて
  //  config.js側の定数を変えるだけで全ボス・EXボスに一律反映できるようにした)
  // 2026/08/12 修正: 「ステージ1のボスHPが高すぎる」との指摘を受け、ステージ1の
  // 通常ボス戦(currentStageNo===1)だけ専用の低めの倍率(BOSS_HP_MULT_STAGE1)を使う。
  // EXステージの同ボスはステージ10側から呼ばれる(currentStageNo===10)ため対象外。
  const hpMult = (currentStageNo === 1 && typeof BOSS_HP_MULT_STAGE1 !== 'undefined')
    ? BOSS_HP_MULT_STAGE1
    : BOSS_HP_MULT;
  const bossType = Object.assign({}, baseType, {
    baseHp:      Math.round(baseType.baseHp * hpMult),
    atk:         Math.round(baseType.atk * 1.6),
    battleScale: BOSS_SCALE_MULT,
  });
  const mesh = baseType.build();
  mesh.scale.set(BOSS_SCALE_MULT + 0.25, BOSS_SCALE_MULT + 0.25, BOSS_SCALE_MULT + 0.25); // フィールド上ではさらに目立つよう少し大きめに
  mesh.position.set(x, 0, z);
  scene.add(mesh);

  const marker = buildEnemyAlertMarker(true);
  marker.visible = true;
  mesh.add(marker);

  enemies.push({
    mesh, type: bossType,
    hp: bossType.baseHp, maxHp: bossType.baseHp,
    alive: true, isBoss: true, isGuardBoss: true,
    enemyTypeIdx, // 2026/08/11 追加: ENEMY_TYPES内の元インデックス(第2形態の設定参照などに使う)
    wasChasing: false,
    visionRange: 10.5,
    visionAngle: Math.cos(Math.PI * 0.42),
    wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0,
    displayLevel: rollDisplayLevelForStage(currentStageNo, true), // 2026/08/15追加(仕様会議④)
  });
}

/* ---------------------------------------------------------
   ステージオブジェクトの一括削除
--------------------------------------------------------- */
function clearStageObjects() {
  // 2026/08/17 追加(バグ対策): フロア/ステージが切り替わるたびに世代を進める。
  // scopedStoryTimeout() で予約された演出が、この世代を過ぎてから発火しようと
  // した場合はキャンセルされる。
  if (typeof mazeSceneGeneration === 'number') mazeSceneGeneration++;

  mazeWallMeshes.forEach(m => { scene.remove(m); disposeStageGeometry(m); });
  mazeWallMeshes   = [];
  mazeWallColliders = [];
  enemies.forEach(e => { if (e.mesh) { scene.remove(e.mesh); disposeStageGeometry(e.mesh); } });
  enemies.length = 0;
  stageDecorations.forEach(d => { scene.remove(d); disposeStageGeometry(d); });
  stageDecorations = [];
  torches.forEach(t => { scene.remove(t); disposeStageGeometry(t); });
  torches = [];
  chests.forEach(c => { if (c.mesh) { scene.remove(c.mesh); disposeStageGeometry(c.mesh); } });
  chests = [];
  healSpots.forEach(s => { if (s.mesh) { scene.remove(s.mesh); disposeStageGeometry(s.mesh); } });
  healSpots = [];
  stageSecrets.forEach(s => { if (s.mesh) { scene.remove(s.mesh); disposeStageGeometry(s.mesh); } });
  stageSecrets = [];
  // 学びの回廊の入口 (2026/08/04 追加)
  corridorEntrances.forEach(c => { if (c.mesh) { scene.remove(c.mesh); disposeStageGeometry(c.mesh); } });
  corridorEntrances = [];
  // 村人NPC (2026/08/05 追加、試作)
  villagerNPCs.forEach(v => { if (v.mesh) { scene.remove(v.mesh); disposeStageGeometry(v.mesh); } });
  villagerNPCs = [];
  bossGate = null;
  obstacles.length = 0; // 丸型障害物(2026/07/28 追加: ステージ4の浮き岩などで使用)
  // 釣りゲート (2026/08/04 追加): フロア切り替え・ステージ移動のたびに必ずリセットする
  if (mazeFishingGate && mazeFishingGate.marker) { scene.remove(mazeFishingGate.marker); disposeStageGeometry(mazeFishingGate.marker); }
  mazeFishingGate = null;
  mazeFishingState = 'idle';
  // 円形ゲージのポップアップが開いたままだと迷子になるため、念のため片付ける (2026/08/05 追加)
  if (typeof fishingRingCtrl !== 'undefined' && fishingRingCtrl) { fishingRingCtrl.destroy(); fishingRingCtrl = null; }
  { const m = document.getElementById('fishing-ring-modal'); if (m) m.style.display = 'none'; }
  if (typeof shrineGates !== 'undefined') {
    shrineGates.forEach(g => { if (g.mesh) { scene.remove(g.mesh); disposeStageGeometry(g.mesh); } });
    shrineGates = [];
  }
  if (window.shrineHonden) {
    scene.remove(window.shrineHonden);
    disposeStageGeometry(window.shrineHonden);
    window.shrineHonden = null;
  }
  // 証の祭壇のEXステージ入口ゲート (2026/08/10 追加)
  if (typeof altarGates !== 'undefined') {
    altarGates.forEach(g => { if (g.mesh) { scene.remove(g.mesh); disposeStageGeometry(g.mesh); } });
    altarGates = [];
  }
  // ステージ11「あかりの捧げもの」ピックアップ (2026/08/12 追加)
  if (typeof stage11LightOfferings !== 'undefined') {
    stage11LightOfferings.forEach(o => { if (o.mesh) { scene.remove(o.mesh); disposeStageGeometry(o.mesh); } });
    stage11LightOfferings = [];
  }
  // ボタン(スイッチ)ギミック (2026/08/12 追加)
  if (typeof switchButtons !== 'undefined') {
    switchButtons.forEach(b => { if (b.mesh) { scene.remove(b.mesh); disposeStageGeometry(b.mesh); } });
    switchButtons = [];
  }
  if (typeof switchGates !== 'undefined') {
    switchGates.forEach(g => { if (g.handle) { scene.remove(g.handle); disposeStageGeometry(g.handle); } });
    switchGates = [];
  }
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

/* ---------------------------------------------------------
   釣りゲート (2026/08/04 追加: ステージ6「魚介のしま」専用)
   マップの最初の通路を、つりざお・えさで魚を釣るまでふさぐ「関門」。
   島の釣りシステム(FISHING_ROD_TIERS等)を流用しつつ、迷路内で完結する
   簡易版のあたり判定・状態管理として別途実装している。
--------------------------------------------------------- */
let mazeFishingGate  = null; // { x, z, marker, wallHandle, resolved }
let mazeFishingState = 'idle'; // idle / waiting / bite
let mazeFishingCooldownUntil = 0;
let mazeFishingInteractKeyWasDown = false;
let mazeFishingHintUntil = 0;

/**
 * 迷路内に釣りゲートを設置する。
 * @param {number} spotX,spotZ - 釣り場(マーカー)の座標
 * @param {Array<{cx:number,cz:number,w:number,d:number}>} wallSpecs - ふさぐ壁(複数可)。
 *   スタートセルの出口が2つ以上ある場合、1つだけふさいでも別の出口から迂回できてしまうため、
 *   開いている出口はすべてふさぐ必要がある。
 */
function placeMazeFishingGate(spotX, spotZ, wallSpecs) {
  const marker = (typeof buildFishingSpotMarker === 'function') ? buildFishingSpotMarker() : null;
  if (marker) {
    marker.position.set(spotX, 1.4, spotZ);
    scene.add(marker);
    stageDecorations.push(marker);
  }
  const wallHandles = wallSpecs.map(w => addRemovableWallSegment(w.cx, w.cz, w.w, w.d));
  mazeFishingGate  = { x: spotX, z: spotZ, marker, wallHandles, resolved: false };
  mazeFishingState = 'idle';
}

function updateMazeFishingGate() {
  if (!mazeFishingGate || mazeFishingGate.resolved) return;
  if (mazeFishingGate.marker) {
    mazeFishingGate.marker.position.y = 1.4 + Math.sin(performance.now() * 0.0014) * 0.08;
  }
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (typeof chestConfirmOpen !== 'undefined' && chestConfirmOpen) return;
  if (typeof gateConfirmOpen !== 'undefined' && gateConfirmOpen) return;
  if (typeof fishingStartConfirmOpen !== 'undefined' && fishingStartConfirmOpen) return; // 2026/08/11 追加
  if (battleState) return;

  const dist = Math.hypot(player.position.x - mazeFishingGate.x, player.position.z - mazeFishingGate.z);
  const near = dist <= 1.9;
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const justPressed = keyDown && !mazeFishingInteractKeyWasDown;
  mazeFishingInteractKeyWasDown = keyDown;

  if (near && mazeFishingState === 'idle' && performance.now() > mazeFishingHintUntil) {
    mazeFishingHintUntil = performance.now() + 2200;
    if (typeof fishingRodTier === 'undefined' || fishingRodTier <= 0) {
      showToast('つりざおが無い…どうぐや(スイートポテト)で買ってこよう');
    } else if (typeof baitCount === 'undefined' || baitCount <= 0) {
      showToast('えさが無い…どうぐやで買ってこよう');
    } else {
      showToast('Zで つりを する(魚を釣らないと この先へ進めない)');
    }
  }

  // 2026/08/15 修正(重要バグ): 島の桟橋と同じ原因で、あわせ待ち(bite)中は
  // near判定より先にZキーを処理する(モーダルが出ている間は位置に関係なく反応させる)
  if (mazeFishingState === 'bite') {
    if (justPressed && typeof fishingRingCtrl !== 'undefined' && fishingRingCtrl) fishingRingCtrl.press();
    return;
  }

  if (!near || !justPressed) return;

  if (mazeFishingState === 'idle') {
    if (performance.now() < mazeFishingCooldownUntil) return;
    requestStartMazeFishing();
  }
}

/** 迷路内の釣りゲートで釣りを始めてよいか確認する(2026/08/11 追加。島の桟橋と同じ確認方式に統一) */
function requestStartMazeFishing() {
  if (mazeFishingState !== 'idle') return;
  if (typeof fishingRodTier === 'undefined' || fishingRodTier <= 0) {
    showToast('つりざおを 持っていないよ。どうぐやの スイートポテトに 相談してみよう！');
    return;
  }
  if (typeof baitCount === 'undefined' || baitCount <= 0) {
    showToast('えさが ない！どうぐやで えさを 買ってこよう！');
    return;
  }
  if (typeof showFishingStartConfirm !== 'function') { startMazeFishing(); return; } // 保険
  showFishingStartConfirm(startMazeFishing);
}

function startMazeFishing() {
  if (mazeFishingState !== 'idle') return;
  if (typeof fishingRodTier === 'undefined' || fishingRodTier <= 0) {
    showToast('つりざおを 持っていないよ。どうぐやの スイートポテトに 相談してみよう！');
    return;
  }
  if (typeof baitCount === 'undefined' || baitCount <= 0) {
    showToast('えさが ない！どうぐやで えさを 買ってこよう！');
    return;
  }
  baitCount--;
  window.baitCount = baitCount;
  if (typeof saveGame === 'function') saveGame(false);

  const rod = FISHING_ROD_TIERS[fishingRodTier];
  mazeFishingState = 'waiting';
  showToast('つりざおを なげた……');
  // 2026/08/15 追加: 竿を投げる見た目の演出(島の桟橋と同じ共通関数を流用)
  if (mazeFishingGate && mazeFishingGate.marker && typeof animateFishingCastArc === 'function') {
    animateFishingCastArc(mazeFishingGate.marker, player.position.x, player.position.z, mazeFishingGate.x, mazeFishingGate.z);
  }
  const waitMs = rod.waitMin + Math.random() * (rod.waitMax - rod.waitMin);
  const biteGeneration = (typeof mazeSceneGeneration === 'number') ? mazeSceneGeneration : null;
  setTimeout(() => triggerMazeFishingBite(rod, biteGeneration), waitMs);
}

/**
 * 2026/08/19 修正(重大バグ・島の釣り場と同種): あたりの発生はゲームループとは独立した
 * setTimeoutで予約されるため、竿を投げた直後にパーティ確認やずかんなど他のメニューを
 * 開いてしまうと、その裏で時間が来た瞬間に#fishing-ring-modalが問答無用でせり出して
 * 割り込んでいた。さらに悪いことに、この釣りゲートはステージ内(迷路)にあるため、
 * 待っている間にリタイアして島へ戻ったり、他の階/ステージへ移動したりして場面
 * (mazeSceneGeneration)が切り替わっていた場合、戻った先の島や次のステージの上に
 * 唐突にタイミングリングが出現するという事故になっていた。
 * scopedStoryTimeout()と同じ「世代(generation)」の考え方を流用し、予約時から場面が
 * 変わっていないか・他のメニューが開いていないかを毎回確認してから表示する。
 */
function triggerMazeFishingBite(rod, biteGeneration) {
  if (mazeFishingState !== 'waiting') return; // 途中でリセットされていたら何もしない
  const sceneChanged = (biteGeneration !== null)
    && (typeof mazeSceneGeneration === 'number')
    && mazeSceneGeneration !== biteGeneration;
  if (sceneChanged) {
    // 場面が切り替わってしまっていたら、他画面に割り込ませず静かに逃がす
    mazeFishingState = 'idle';
    return;
  }
  if (typeof isFieldMenuOpen === 'function' && isFieldMenuOpen()) {
    setTimeout(() => triggerMazeFishingBite(rod, biteGeneration), 300); // メニューが閉じるまで少し待って再チェック
    return;
  }
  mazeFishingState = 'bite';
  showToast('！！ なにか かかった！ Zで あわせろ！');
  if (typeof openFishingRingUI === 'function') {
    openFishingRingUI(rod, (success) => landMazeFish(success));
  } else {
    landMazeFish(true); // 保険: 円形ゲージが無ければそのまま釣れたことにする
  }
}

function landMazeFish(success) {
  mazeFishingState = 'idle';
  mazeFishingCooldownUntil = performance.now() + 900;
  if (!success) {
    showToast('……にげられた');
    return;
  }
  if (!mazeFishingGate) return;
  mazeFishingGate.resolved = true;
  (mazeFishingGate.wallHandles || []).forEach(h => removeRemovableWallSegment(h));
  if (mazeFishingGate.marker) {
    scene.remove(mazeFishingGate.marker);
    stageDecorations = stageDecorations.filter(d => d !== mazeFishingGate.marker);
  }
  if (typeof fishCount !== 'undefined') { fishCount++; window.fishCount = fishCount; }
  if (typeof saveGame === 'function') saveGame(false);
  showToast('魚が つれた！ 道が ひらけた！');
  if (typeof SFX !== 'undefined' && SFX.levelUp) SFX.levelUp();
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


/* =========================================================
   学びの回廊 入口用の鳥居モデル・神社アリーナ
   (2026/08/10: 3D で歩き回れる神社アリーナ版を採用。以前マージ時に誤って
   「モーダルで進行する設計」を採用してしまっていたが、こちらの3D版の方が
   質が良いとのことで差し替えた)
========================================================= */
function buildShrineTorii(accentColor = 0xc0392b) {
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

function buildShrineHonden() {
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

function setShrineAtmosphere() {
  if (typeof scene === 'undefined') return;
  // 2026/08/11 調整: 暗すぎるとの要望を受け、背景・霧・環境光を全体的に明るめに変更
  // 2026/08/13 修正(重大バグ): ここで scene.fog を THREE.Fog から THREE.FogExp2 に
  // 差し替えていたため、回廊クリア後にワープで元のステージへ戻った際、他の場所の
  // 復元コードが軒並み「scene.fog.near / scene.fog.far」を書き換える前提(通常のFog)
  // なのに対し、FogExp2にはその2つのプロパティが存在せず(density依存)、指定しても
  // 見た目に反映されない。結果、密度0.032の暗い霧が戻ってこず、マップが暗くなった
  // ままになるバグの原因になっていた。fogのオブジェクト自体は差し替えず、既存の
  // THREE.Fog のプロパティ(color/near/far)だけを書き換えるように変更し、他の全ての
  // 復元処理(reloadCurrentStage経由の各ステージ雰囲気関数・resetFieldAtmosphere等)と
  // 型を揃えて正しく戻せるようにした
  scene.background.setHex(0x1c1930);
  scene.fog.color.setHex(0x1c1930);
  scene.fog.near = 6;
  scene.fog.far  = 22;
  if (typeof wallMat !== 'undefined')      wallMat.color.setHex(0x2b2b3d);
  if (typeof mazeFloorMat !== 'undefined') mazeFloorMat.color.setHex(0x1e1e2a);
  if (typeof hemi !== 'undefined') hemi.intensity = 0.5;
  if (typeof sun !== 'undefined') sun.intensity = 0.32;
}

let shrineGates = [];
let shrineGateWasNear = false; // 2026/08/11 追加: ボタン不要で「前に進んだら自動でクイズ」にするための立ち上がり検出用

function setupShrineArena(stageNo) {
  currentMapMode = 'corridor';
  shrineGateWasNear = false;
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.shrine || BGM_PATHS.boss2 || getBossBgm(stageNo));
  clearStageObjects();
  setupMazeFloor();
  setShrineAtmosphere();

  if (typeof minimapWrapEl !== 'undefined' && minimapWrapEl) minimapWrapEl.style.display = 'none';

  const pathLen = 30;
  addWallSegment( 4, 0, WALL_THICKNESS, pathLen);
  addWallSegment(-4, 0, WALL_THICKNESS, pathLen);
  addWallSegment(0, -pathLen / 2, 8, WALL_THICKNESS);
  addWallSegment(0,  pathLen / 2, 8, WALL_THICKNESS);

  for (let z = 10; z >= -10; z -= 5) {
    spawnTorch( 3, z);
    spawnTorch(-3, z);
  }

  const honden = buildShrineHonden();
  honden.position.set(0, 0, -11);
  scene.add(honden);
  stageDecorations.push(honden);
  window.shrineHonden = honden;

  const gateZPositions = [6, 0, -6];
  shrineGates = [];
  gateZPositions.forEach((z, i) => {
    const torii = buildShrineTorii(0xe74c3c);
    torii.position.set(0, 0, z);
    scene.add(torii);
    stageDecorations.push(torii);
    shrineGates.push({ mesh: torii, z, questionIdx: i, answered: false });
  });

  player.position.set(0, 0, 13);
  player.rotation.y = Math.PI;
  if (typeof fieldPartyModels !== 'undefined') {
    fieldPartyModels.forEach((m, i) => m.position.set(0, 0, 13 + 1.2 * (i + 1)));
  }

  if (typeof initShrineQuizzes === 'function') {
    initShrineQuizzes(stageNo);
  }
}
window.setupShrineArena = setupShrineArena;

function shineShrineHonden() {
  if (!window.shrineHonden) return;
  const door = window.shrineHonden.userData.door;
  if (door) {
    door.material.emissive.setHex(0xffaa00);
    door.material.emissiveIntensity = 0.8;
  }
  const light = new THREE.PointLight(0xffaa00, 1.5, 10);
  light.position.set(0, 2, 3);
  window.shrineHonden.add(light);
}
window.shineShrineHonden = shineShrineHonden;

/**
 * 2026/08/10 修正(重要バグ): 鳥居には当たり判定が無く歩いてすり抜けられるため、
 * 手前の鳥居に答えないまま奥の鳥居だけ調べて答えることができてしまっていた。
 * その場合 shrineAnswers に歯抜け(undefined)ができ、3問とも実際は答えていても
 * shrineAnswers.filter(Boolean).length が3にならず、「全問正解」判定(→ガチャ)に
 * 入れずに「一部正解」判定(→装備1つ+いつもの探索マップへ帰還)に落ちてしまい、
 * 「正解したのにガチャではなく違うマップが出てくる」ように見えるバグの原因だった。
 * → 手前から順番に、答えていない鳥居のうち一番手前の1つだけを反応対象にする。
 */
/**
 * 2026/08/11 修正: ボタン(Z/Enter/Space)を押す方式をやめ、鳥居の前まで歩いて
 * 進んだら自動でクイズが始まるようにした。inRangeがfalse→trueに変わった
 * 瞬間(=鳥居に向かって歩き込んだ瞬間)だけ開くようにして、クイズを閉じた直後に
 * その場に立ち続けているだけで連続で開き直してしまわないようにしている。
 */
function updateShrineGateProximity() {
  if (currentMapMode !== 'corridor' || !shrineGates || shrineGates.length === 0) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;

  // 未回答のうち、questionIdxが一番小さい(=一番手前の)鳥居だけを対象にする
  const gate = shrineGates
    .filter(g => !g.answered)
    .sort((a, b) => a.questionIdx - b.questionIdx)[0];

  if (!gate) {
    shrineGateWasNear = false;
    return;
  }

  const dist = Math.abs(player.position.z - gate.z);
  const inRange = dist < 2.0 && Math.abs(player.position.x) < 3.0;
  if (inRange && !shrineGateWasNear && typeof openShrineQuiz === 'function') {
    openShrineQuiz(gate.questionIdx);
  }
  shrineGateWasNear = inRange;
}

function reloadCurrentStage(stageNo) {
  currentMapMode = 'stage';
  clearStageObjects();

  // 2026/08/10 修正: setupStageN() は村マップ入り口に変わったため、回廊クリア後などの
  // リロードでは村マップを経由せず、そのステージの迷路本編(Floor1)へ直接戻す。
  // 迷路本編の入口関数(setupStageNFloor1)が無いステージ(4・9など)は従来通りsetupStageNへ
  const floorFn = window['setupStage' + stageNo + 'Floor1'];
  const setupFn = (typeof floorFn === 'function') ? floorFn : window['setupStage' + stageNo];
  if (typeof setupFn === 'function') {
    setupFn();
  } else {
    // 2026/08/14 追加(防御): stageNoが不正/未設定などで対応するセットアップ関数が
    // 見つからない場合、以前はここで何もせず終わっていたため、回廊の暗い霧の設定
    // (setShrineAtmosphere)がそのまま残り続け、マップが真っ暗になったまま復旧しない
    // バグの原因になりえた。最低限、明るいフィールドの雰囲気には戻しておく。
    console.warn('[reloadCurrentStage] setupStage' + stageNo + '(Floor1) が見つかりません。フィールドの雰囲気だけ復元します。');
    if (typeof resetFieldAtmosphere === 'function') resetFieldAtmosphere();
  }
}
window.reloadCurrentStage = reloadCurrentStage;
