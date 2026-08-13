/* =========================================================
   maze-stage11.js — ステージ11(？？？): 深淵の最終決戦
   (2026/08/12 新規追加)
   依存: maze-render.js, maze-generate.js, config.js(STAGE11_*定数),
        story.js(stage11BossIntro/Victory), island.js(STAGE_THEME_COLORS)

   証の祭壇(ステージ10)でEXステージを全てクリアすると解放される、隠しの
   最終エリア。他ステージのような2階建て迷路ではなく、緊張感を優先して
   1フロア構成にしている(ステージ9がボスラッシュで村を省いたのと同じ考え方)。

   ギミック:「祭壇最奥の消えゆく灯り」
   入場時からscene.fog.far(見える距離)が時間経過でじわじわ縮んでいく。
   マップ内に浮かぶ「あかりの捧げもの」を拾うと視界が回復する。
   灯りを完全に切らすと、恐怖で入口付近まで押し戻されてしまう
   (ダメージ等のペナルティにはせず、探索のやり直しのみにとどめている)。
========================================================= */

const STAGE11_SEED = 1100100;
let   stage11FogFar        = STAGE11_FOG_FAR_START; // 現在の見える距離
let   stage11DarkWarned     = false; // 警告トーストの多重発火防止
let   stage11LastPenaltyAt  = 0;     // ペナルティのクールダウン(演出が終わるまで再発火させない)
let   stage11EntranceX      = 0;
let   stage11EntranceZ      = 0;
let   stage11LightOfferings = []; // [{ mesh, x, z, collected }]

/** 深淵の底をイメージした、光の乏しい暗紫〜黒の雰囲気に切り替える */
function setVoidAtmosphere() {
  scene.fog.color.setHex(0x0a0612);
  scene.fog.near = 3;
  scene.fog.far  = stage11FogFar;
  scene.background.setHex(0x05030a);
  hemi.intensity = 0.28;
  sun.intensity  = 0.12;
}

/** ステージ11の入り口 (証の祭壇からEXステージを全てクリアすると選べるようになる) */
function setupStage11() {
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false); // 他ステージから戻ってきた場合に備えてイカダを外す
  currentStageNo = 11;
  currentMapMode = 'stage';
  stage11FogFar       = STAGE11_FOG_FAR_START;
  stage11DarkWarned    = false;
  stage11LastPenaltyAt = 0;

  if (typeof playBgm === 'function') playBgm(getStageBgm(11));

  withSeededRandom(STAGE11_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setVoidAtmosphere();

    wallMat.color.setHex(0x241432);
    mazeFloorMat.color.setHex(0x140a1c);
    if (minimapWrapEl) minimapWrapEl.style.display = ''; // 通常の迷路ステージなのでミニマップは表示する

    const grid      = generateMaze(MAZE_COLS, MAZE_ROWS);
    const bossCell   = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ11 (？？？)');

    // 壁を配置
    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        const cell = grid[r][c];
        const cx   = cellToWorldX(c);
        const cz   = cellToWorldZ(r);
        if (cell.walls.N) addWallSegment(cx, cz - CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.S) addWallSegment(cx, cz + CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.E) addWallSegment(cx + CELL / 2, cz, WALL_THICKNESS, CELL);
        if (cell.walls.W) addWallSegment(cx - CELL / 2, cz, WALL_THICKNESS, CELL);
      }
    }

    // プレイヤーをスタート位置へ (ペナルティ発生時、ここまで押し戻す)
    stage11EntranceX = cellToWorldX(0);
    stage11EntranceZ = cellToWorldZ(0);
    player.position.set(stage11EntranceX, 0, stage11EntranceZ);
    player.rotation.y = 0;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(stage11EntranceX, 0, stage11EntranceZ - 1.3 * (i + 1));
    });

    const usedCells = new Set([`0,0`, `${bossCell.r},${bossCell.c}`]);

    // 雑魚敵 10体 (最終ステージらしく、これまでの島々の強敵をランダムに再構成)
    let spawned = 0, guard = 0;
    while (spawned < 10 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [12, 20, 21, 27, 33, 34]);
      spawned++;
    }

    // ボスの間へのゲート
    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: '……なにかが 待ちうけている。すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
      nextAction: () => setupStage11BossArena(),
    });

    // 宝箱2個
    const chestUsed = new Set(usedCells);
    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      chestUsed.add(key);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage11-chest-${r}-${c}`);
      chestSpawned++;
    }

    // 「あかりの捧げもの」を STAGE11_LIGHT_OFFERINGS 個配置 (灯りギミックの回復手段)
    stage11LightOfferings = [];
    let lightSpawned = 0, lightGuard = 0;
    while (lightSpawned < STAGE11_LIGHT_OFFERINGS && lightGuard < 500) {
      lightGuard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      chestUsed.add(key);
      spawnStage11LightOffering(cellToWorldX(c), cellToWorldZ(r));
      lightSpawned++;
    }

    // 学びの回廊 入口 (16シート参照。他ステージ同様に1箇所)
    {
      let corridorGuard = 0;
      while (corridorGuard < 500) {
        corridorGuard++;
        const r = Math.floor(Math.random() * MAZE_ROWS);
        const c = Math.floor(Math.random() * MAZE_COLS);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 11);
        break;
      }
    }

    // 装飾: 消えかけの松明を通常より少なめに(暗さを演出として活かすため)
    for (let i = 0; i < 6; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
    }

    if (typeof showDialogueOnce === 'function') {
      showDialogueOnce('stage11-intro', [
        { name: '', text: 'あかりが……とても とおい。' },
        { name: '', text: '足もとを照らす、わずかな灯りだけが たよりだ。' },
        { name: '', text: '「あかりの捧げもの」を見つけたら、忘れずに拾っておこう。' },
      ]);
    }
  });
}

/** あかりの捧げもの(灯りギミックの回復アイテム)をワールド座標(x, z)に設置する */
function spawnStage11LightOffering(x, z) {
  const mesh = buildTorch();
  mesh.scale.set(0.55, 0.55, 0.55);
  // 松明と見分けがつくよう、捧げものは淡いピンク〜白の灯りにする
  if (mesh.userData.flameOuter) mesh.userData.flameOuter.material.color.setHex(0xffd0f0);
  if (mesh.userData.flameInner) mesh.userData.flameInner.material.color.setHex(0xfff6ff);
  if (mesh.userData.light) {
    mesh.userData.light.color.setHex(0xffc8f0);
    mesh.userData.light.intensity = 1.4;
  }
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  stage11LightOfferings.push({ mesh, x, z, collected: false });
}

/** あかりの捧げものの演出更新+プレイヤーが近づいた時の自動回収(毎フレーム呼び出す) */
function updateStage11LightOfferings(dt) {
  if (currentStageNo !== 11 || stage11LightOfferings.length === 0) return;
  for (const offer of stage11LightOfferings) {
    if (offer.collected) continue;
    const dist = Math.hypot(player.position.x - offer.x, player.position.z - offer.z);
    if (dist < 1.4) {
      offer.collected = true;
      scene.remove(offer.mesh);
      stage11FogFar = Math.min(STAGE11_FOG_FAR_START, stage11FogFar + STAGE11_LIGHT_RESTORE);
      stage11DarkWarned = false; // 十分回復したので、また閾値を下回ったら再警告できるようにする
      if (typeof SFX !== 'undefined' && SFX.pickup) SFX.pickup();
      showToast('あかりの捧げものを 拾った……視界が すこし もどった。');
    }
  }
}

/**
 * ステージ11「消えゆく灯り」ギミックの時間経過処理(毎フレーム呼び出す)。
 * 探索中(currentMapMode==='stage')の間だけ縮み、ボス戦中や会話中は進行しない。
 */
function updateStage11Darkness(dt) {
  if (currentStageNo !== 11 || currentMapMode !== 'stage') return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (battleState) return;

  stage11FogFar = Math.max(STAGE11_FOG_FAR_MIN, stage11FogFar - STAGE11_FOG_DECAY_PER_SEC * dt);
  if (scene.fog) scene.fog.far = stage11FogFar;

  if (stage11FogFar <= STAGE11_DARK_WARNING_AT && !stage11DarkWarned) {
    stage11DarkWarned = true;
    showToast('暗闇が せまっている……「あかりの捧げもの」を さがそう');
  }

  if (stage11FogFar <= STAGE11_FOG_FAR_MIN && performance.now() - stage11LastPenaltyAt > 4000) {
    stage11LastPenaltyAt = performance.now();
    // 完全に暗闇に飲まれる → 恐怖で入口付近まで押し戻される(ダメージ等は与えない)
    player.position.set(stage11EntranceX, 0, stage11EntranceZ);
    player.rotation.y = 0;
    stage11FogFar = STAGE11_FOG_FAR_MIN + STAGE11_LIGHT_RESTORE; // 少しだけ猶予を持たせて再スタート
    stage11DarkWarned = false;
    showToast('……なにも 見えない。こわくなって、もと来た道まで もどってしまった。');
  }
}

/** ステージ11ボスの間 (通常ステージ共通のsetupBossArena()は使わず、専用の演出にする) */
function setupStage11BossArena() {
  currentStageNo = 11;
  currentMapMode = 'bossArena';
  if (typeof playBgm === 'function') playBgm(getBossBgm(11));

  withSeededRandom(STAGE11_SEED + 1, () => {
    clearStageObjects();
    setupMazeFloor();
    setVoidAtmosphere();
    // ボスの間は探索中と違い、灯りギミックの影響を受けない固定の薄暗さにする
    scene.fog.far = 16;
    wallMat.color.setHex(0x1c1024);
    mazeFloorMat.color.setHex(0x0e0716);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    const arenaHalf = 14;
    addWallSegment(0, -arenaHalf, arenaHalf * 2, WALL_THICKNESS);
    addWallSegment(0, arenaHalf,  arenaHalf * 2, WALL_THICKNESS);
    addWallSegment(-arenaHalf, 0, WALL_THICKNESS, arenaHalf * 2);
    addWallSegment(arenaHalf, 0,  WALL_THICKNESS, arenaHalf * 2);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      spawnTorch(Math.cos(angle) * 10, Math.sin(angle) * 10);
    }

    player.position.set(0, 0, 8);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => m.position.set(0, 0, 8 + 1.3 * (i + 1)));

    spawnHealSpot(0, 5);
    spawnStage11Boss(0, -6);
    showToast('「おにぎりロード」が あらわれた！');
  });
}

/**
 * 真の最終ボス「おにぎりロード」を配置する。専用モデル(idx40)を使用しつつ、
 * EXステージと同じ「土台+ステータス上書き」方式で、歴代最強のカニロード
 * (HP9520)を上回るステータスの専用ボスに仕立てる。
 * (2026/08/12: 大福おばけ(idx6)の土台の色違いから、専用モデルbuildOnigiriLordに変更)
 */
function spawnStage11Boss(x, z) {
  spawnBoss(x, z, 40); // おにぎりロードの土台
  const e = enemies[enemies.length - 1];
  if (!e) return;
  // 2026/08/12 修正(バグ): maxHp/hpだけを直接上書きしていたが、捕獲成功時の
  // ステータス計算(battle-commands.js)は e.type.baseHp を参照するため、そちらを
  // 直さないと「野生では13000HPなのに捕獲すると1400HPの仲間になる」という
  // 不整合が起きていた。他のボス(カニロードなど)と同じく、type.baseHpを
  // 単一の参照元にして両方が連動するようにする。
  e.type = Object.assign({}, e.type, {
    baseHp: STAGE11_BOSS_HP,
    atk:  STAGE11_BOSS_ATK,
    // 野生HP(13000)は歴代最強を誇示するための数値。仲間にした時まで
    // その値を引き継ぐと壊れた強さになるため、仲間用の基準値は
    // 歴代最強ボス「カニロード」(野生換算9520)よりやや強い程度に留める。
    captureBaseHp: 420,
  });
  e.maxHp = STAGE11_BOSS_HP;
  e.hp    = STAGE11_BOSS_HP;
  e.isBoss = true;
}
