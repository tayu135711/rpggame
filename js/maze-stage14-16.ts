/* =========================================================
   maze-stage14-16.ts — ステージ14〜16(最終章): 雪・砂漠・龍
   2026/11/20 新規追加

   ステージ13(maze-stage13.ts)と同じ「村 → 迷路 → ボスの間」の流れを、
   3つのステージで共有する。新しい仕組みは足さず、色・敵・文言だけをテーマ表で切りかえる。
     14 ひえひえの雪国     … 冷やす(菌は増えにくいが、死なない)  ボス: キーンとひめ
     15 ほしがきの砂漠     … 干す  (水がないと菌は増えない)      ボス: 高野豆腐将軍
     16 龍のひげ飴の谷     … 加熱  (菌をやっつける)              ボス: 龍のひげ飴の精(→ 菌王は別途)
   ステージごとの関数(setupStage14 など)は、一番下で window に公開している。

   2026/11/21 追加: イベント「実りのオアシス 第1章」の難破船(ステージ番号101)と、第2章の倉庫(102)も、同じ型で作っている。
  102 忘れられた倉庫(期限切れの食べ物) … 難破船を1回クリアすると、島の左奥に入口が開く。ボスはたな卸し大佐。
  103 おかし工房の市場 … 倉庫の先に開く、食材と工房をテーマにしたボーナス迷路。
     101 難破船(カビた海賊船)  … 島(event-stage.ts)から入り、迷路 → ボス(カビカビ船長)。村は無い。
     ステージ番号101は STAGES には載せない特別枠(強さの目安は config.ts の STAGE_LEVEL_ALIAS)。
========================================================= */

interface LateStageTheme {
  no: number;
  /** 村・迷路・ボスの間で使う乱数の種(毎回同じ地形にするため) */
  villageSeed: number;
  floorSeed: number;
  bossSeed: number;
  bossName: string;
  mobNames: string[];
  /** 空気感(霧・背景・明るさ) */
  fog: number; fogNear: number; fogFar: number; bg: number; hemi: number; sun: number;
  villageWall: number; villageFloor: number;
  wall: number; floor: number; bossWall: number; bossFloor: number;
  /** 飾りの色(光る結晶・岩・街灯) */
  glow: number; rock: number;
  introGuide: string; floorGuide: string; bossGuide: string;
  gateLabel: string; gateDesc: string; mapLabel: string; secretMessage: string;
  roomCount: number;
}

const LATE_STAGE_THEMES: Record<number, LateStageTheme> = {
  14: {
    no: 14, villageSeed: 1400100, floorSeed: 1400200, bossSeed: 1400300,
    bossName: 'キーンとひめ',
    mobNames: ['いちごかき氷の精', 'ソフトクリームスライム'],
    fog: 0xbcd6ea, fogNear: 9, fogFar: 32, bg: 0x9ec0dc, hemi: 0.95, sun: 0.55,
    villageWall: 0x9fc2d8, villageFloor: 0xdbe9f3,
    wall: 0xcfe6f5, floor: 0xe8f2fa, bossWall: 0x86a9c6, bossFloor: 0xc8dcec,
    glow: 0x9fe3ff, rock: 0xb8c9d6,
    introGuide: 'ひえひえの雪国：奥の門を目指そう',
    floorGuide: 'こおりの回廊：ひえた道をたどって宮殿へ',
    bossGuide: 'こおりの宮殿：キーンとひめに 立ちむかおう',
    gateLabel: 'こおりの宮殿へ すすみますか？',
    gateDesc: '「冷やしておけば安心」と 食べ物を ねむらせていた ひめの いる場所だ',
    mapLabel: 'ステージ14 (こおりの回廊)',
    secretMessage: 'こおりの中に ねむっていた 箱をみつけた！',
    roomCount: 1,
  },
  15: {
    no: 15, villageSeed: 1500100, floorSeed: 1500200, bossSeed: 1500300,
    bossName: '高野豆腐将軍',
    mobNames: ['干し柿ゴーレム', 'するめん'],
    fog: 0xe6c48a, fogNear: 9, fogFar: 32, bg: 0xd9b072, hemi: 0.95, sun: 0.7,
    villageWall: 0xc79a5a, villageFloor: 0xe3c58e,
    wall: 0xc79a5a, floor: 0xe3c58e, bossWall: 0xa87a3e, bossFloor: 0xcfa96a,
    glow: 0xffc36a, rock: 0xa8793f,
    introGuide: 'ほしがきの砂漠：奥の門を目指そう',
    floorGuide: 'かわいた砂の道：封印の門をさがそう',
    bossGuide: '封印の門：高野豆腐将軍に 立ちむかおう',
    gateLabel: '封印の門へ すすみますか？',
    gateDesc: '「干せば増えない」と 菌王の ふういんを 守る 将軍の いる場所だ',
    mapLabel: 'ステージ15 (かわいた砂の道)',
    secretMessage: '砂に うまっていた 干物の箱を みつけた！',
    roomCount: 1,
  },
  16: {
    no: 16, villageSeed: 1600100, floorSeed: 1600200, bossSeed: 1600300,
    bossName: '龍のひげ飴の精',
    mobNames: ['杏仁豆腐の精', '小籠包ボム'],
    fog: 0x3a1c1c, fogNear: 7, fogFar: 27, bg: 0x24100f, hemi: 0.72, sun: 0.4,
    villageWall: 0x6a2a22, villageFloor: 0x3a1a14,
    wall: 0x7a2a22, floor: 0x3a1a14, bossWall: 0x4a1a16, bossFloor: 0x24100c,
    glow: 0xff6a4a, rock: 0x5a2a22,
    introGuide: '龍のひげ飴の谷：奥の門を目指そう',
    floorGuide: 'あめ細工の回廊：熱をたよりに奥へ',
    bossGuide: '龍の谷の最奥：龍のひげ飴の精に 立ちむかおう',
    gateLabel: '龍の谷の最奥へ すすみますか？',
    gateDesc: 'さいごの ふういんを 守る 龍のひげ飴の精が いる場所だ',
    mapLabel: 'ステージ16 (あめ細工の回廊)',
    secretMessage: 'あめ細工の かげに かくれていた 箱を みつけた！',
    roomCount: 1,
  },
  101: {
    no: 101, villageSeed: 0, floorSeed: 1010200, bossSeed: 1010300,
    bossName: 'カビカビ船長',
    mobNames: ['カビパン海賊', 'カビみかん砲手', 'カビハム見張り'],
    fog: 0x1d3a33, fogNear: 7, fogFar: 26, bg: 0x10241f, hemi: 0.75, sun: 0.4,
    villageWall: 0x5a4a2e, villageFloor: 0x3a2f1e,
    wall: 0x6b5a3a, floor: 0x3d3222, bossWall: 0x4a3a24, bossFloor: 0x2a2418,
    glow: 0x6fe0b8, rock: 0x4a5a42,
    introGuide: '難破船：船長室を目指そう',
    floorGuide: '難破船の船内：カビの道をたどって船長室へ',
    bossGuide: '船長室：カビカビ船長に立ちむかおう',
    gateLabel: '船長室へ すすみますか？',
    gateDesc: '食べ残されて 忘れられた 食べ物たちの 船長が いる場所だ',
    mapLabel: 'イベント (難破船の船内)',
    secretMessage: '船底に かくれていた 箱を みつけた！',
    roomCount: 1,
  },
  102: {
    no: 102, villageSeed: 0, floorSeed: 1020200, bossSeed: 1020300,
    bossName: 'たな卸し大佐',
    mobNames: ['期限切れ缶づめ兵', '期限切れおべんとう兵', '期限切れ卵兵'],
    fog: 0x2a2f36, fogNear: 8, fogFar: 28, bg: 0x1a1e24, hemi: 0.8, sun: 0.45,
    villageWall: 0x5a6470, villageFloor: 0x2e3238,
    wall: 0x7a8490, floor: 0x3a4048, bossWall: 0x5a6470, bossFloor: 0x2a2e34,
    glow: 0xffc86a, rock: 0x9a6f42,
    introGuide: '忘れられた倉庫：奥の事務室を目指そう',
    floorGuide: '倉庫の棚の間：期限切れの食べ物の道をたどろう',
    bossGuide: '倉庫の事務室：たな卸し大佐に立ちむかおう',
    gateLabel: '事務室へ すすみますか？',
    gateDesc: '期限を見ずに しまいこんだ 倉庫の主が いる場所だ',
    mapLabel: 'イベント (忘れられた倉庫)',
    secretMessage: '棚のうらに かくれていた 箱を みつけた！',
    roomCount: 1,
  },
  103: {
    no: 103, villageSeed: 0, floorSeed: 1030200, bossSeed: 1030300,
    bossName: '大あくびフランスパン将軍',
    mobNames: ['くるくるクロワッサン', 'メロンパンぼうや', 'あんぱん地蔵', 'くいしんぼうバゲット'],
    fog: 0xf1d6a8, fogNear: 8, fogFar: 30, bg: 0xd79a61, hemi: 0.95, sun: 0.65,
    villageWall: 0xc47a42, villageFloor: 0xf1d09b,
    wall: 0xb8693d, floor: 0xf0c47a, bossWall: 0x8f4d31, bossFloor: 0xe3a15e,
    glow: 0xffe09b, rock: 0x98704c,
    introGuide: 'おかし工房の市場：甘い香りの奥へ進もう',
    floorGuide: '工房の迷路：食材の箱を避けて奥へ進もう',
    bossGuide: '工房の大窯：大あくびフランスパン将軍に挑もう',
    gateLabel: '工房の大窯へ すすみますか？',
    gateDesc: '焼きたての香りを守る フランスパン将軍が いる場所だ',
    mapLabel: 'イベント (おかし工房の市場)',
    secretMessage: '市場の棚の奥に かくれていた おかし箱をみつけた！',
    roomCount: 1,
  },
  104: {
    no: 104, villageSeed: 0, floorSeed: 1040200, bossSeed: 1040300,
    bossName: 'うに大王',
    mobNames: ['いちごかき氷の精', 'ソフトクリームスライム', 'カニマン', 'ケガ二マン'],
    fog: 0x182b48, fogNear: 8, fogFar: 30, bg: 0x081426, hemi: 0.82, sun: 0.5,
    villageWall: 0x345274, villageFloor: 0x15243a,
    wall: 0x31506b, floor: 0x182b42, bossWall: 0x203a5b, bossFloor: 0x0d1b31,
    glow: 0x63d9ff, rock: 0x476582,
    introGuide: '星くず宇宙ステーション：中央管制室を目指そう',
    floorGuide: '宇宙ステーションの回廊：星の信号を追って進もう',
    bossGuide: '中央管制室：うに大王に立ちむかおう',
    gateLabel: '中央管制室へ すすみますか？',
    gateDesc: '海の星を集めて宇宙へ逃げた うに大王がいる場所だ',
    mapLabel: 'イベント (星くず宇宙ステーション)',
    secretMessage: '管制室の端末のうらに ひみつの星くず箱をみつけた！',
    roomCount: 2,
  },
};

/* ---------------------------------------------------------
   イベント102/103 Kenney景観
   既存の迷路セル・壁コリジョン・敵配置は変更せず、床と外周の装飾だけを
   イベント専用GLBで重ねる。読み込みに失敗しても従来の床へ戻れる構成にする。
--------------------------------------------------------- */
const eventKenneyLoader: any = (typeof THREE !== 'undefined' && (THREE as any).GLTFLoader)
  ? new (THREE as any).GLTFLoader()
  : null;
const eventKenneyCache: Record<string, Promise<any | null>> = {};

function loadEventKenneyModel(stageNo: number, file: string, targetHeight: number): Promise<any | null> {
  const key = `${stageNo}/${file}|${targetHeight}`;
  if (eventKenneyCache[key]) return eventKenneyCache[key];
  eventKenneyCache[key] = new Promise((resolve) => {
    if (!eventKenneyLoader) { resolve(null); return; }
    eventKenneyLoader.load(`images/models/events/${stageNo}/${file}`, (result: any) => {
      const root = result.scene || result.scenes?.[0];
      if (!root) { resolve(null); return; }
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      if (size.y > 0.001 && targetHeight > 0) root.scale.setScalar(targetHeight / size.y);
      root.position.x -= center.x * root.scale.x;
      root.position.z -= center.z * root.scale.z;
      root.position.y -= box.min.y * root.scale.y;
      root.traverse((child: any) => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.receiveShadow = true;
        if (!child.material) return;
        child.material = Array.isArray(child.material)
          ? child.material.map((mat: any) => mat.clone ? mat.clone() : mat)
          : (child.material.clone ? child.material.clone() : child.material);
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach((mat: any) => {
          if (mat && typeof mat.metalness === 'number') mat.metalness = Math.min(mat.metalness, 0.08);
          if (mat && typeof mat.roughness === 'number') mat.roughness = Math.max(mat.roughness, 0.72);
        });
      });
      resolve(root);
    }, undefined, () => resolve(null));
  });
  return eventKenneyCache[key];
}

function cloneEventKenneyModel(source: any): any {
  const clone = source.clone(true);
  clone.traverse((child: any) => {
    if (!child.isMesh || !child.material) return;
    child.material = Array.isArray(child.material)
      ? child.material.map((mat: any) => mat.clone ? mat.clone() : mat)
      : (child.material.clone ? child.material.clone() : child.material);
  });
  return clone;
}

function fitEventKenneyFootprint(model: any, width: number, depth: number): void {
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  if (size.x > 0.001) model.scale.x *= width / size.x;
  if (size.z > 0.001) model.scale.z *= depth / size.z;
}

function addEventKenneyProp(parent: any, stageNo: number, file: string, height: number, x: number, z: number, scale = 1, rotation = 0): void {
  loadEventKenneyModel(stageNo, file, height).then((source) => {
    if (!source || !parent.parent) return;
    const model = cloneEventKenneyModel(source);
    model.position.set(x, 0, z);
    model.rotation.y = rotation;
    model.scale.multiplyScalar(scale);
    parent.add(model);
  });
}

function addEventKenneyMazeWall(parent: any, stageNo: number, x: number, z: number, horizontal: boolean): void {
  loadEventKenneyModel(stageNo, 'wall-low.glb', 0.95).then((source) => {
    if (!source || !parent) return;
    const model = cloneEventKenneyModel(source);
    // wall-low はローカルZ方向が壁の長手。迷路セル幅に合わせて、
    // 既存の当たり判定を変えずにKenney外観だけを重ねる。
    model.scale.x *= 1.8;
    model.scale.z *= (CELL * 0.92) / 2;
    model.rotation.y = horizontal ? Math.PI / 2 : 0;
    model.position.set(x, 0, z);
    parent.add(model);
  });
}

function spawnEventKenneyMazeWalls(parent: any, stageNo: number, grid: any[][], cols: number, rows: number): void {
  if (!grid || cols <= 0 || rows <= 0) return;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = grid[r]?.[c];
      if (!cell) continue;
      const x = cellToWorldX(c), z = cellToWorldZ(r);
      if (cell.walls.N) addEventKenneyMazeWall(parent, stageNo, x, z - CELL / 2, true);
      if (cell.walls.S) addEventKenneyMazeWall(parent, stageNo, x, z + CELL / 2, true);
      if (cell.walls.W) addEventKenneyMazeWall(parent, stageNo, x - CELL / 2, z, false);
      if (cell.walls.E) addEventKenneyMazeWall(parent, stageNo, x + CELL / 2, z, false);
    }
  }
}

function spawnEventKenneyEnvironment(stageNo: number, cols: number, rows: number): any {
  if (stageNo !== 102 && stageNo !== 103 && stageNo !== 104) return null;
  const group = new THREE.Group();
  group.name = `kenney-event-${stageNo}-environment`;
  group.position.y = 0.025;
  scene.add(group);
  stageDecorations.push(group);

  const floorFile = 'floor.glb';
  loadEventKenneyModel(stageNo, floorFile, 0.12).then((source) => {
    if (!source || !group.parent) return;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tile = cloneEventKenneyModel(source);
        fitEventKenneyFootprint(tile, CELL * 1.02, CELL * 1.02);
        tile.position.set(cellToWorldX(c), 0, cellToWorldZ(r));
        group.add(tile);
      }
    }
  });

  if (stageNo === 102) {
    // 迷路の壁は後から生成されるため、列車は外周の駅に限定する。
    // 屋根や柱を迷路内へ置くとカメラを塞ぐので、背景のランドマークだけにする。
    const stationZ = -rows * CELL * 0.5 - 1.1;
    for (let i = -2; i <= 2; i++) addEventKenneyProp(group, 102, 'railroad-straight.glb', 0.24, i * 2.0, stationZ, 0.8, 0);
    addEventKenneyProp(group, 102, 'train-locomotive-a.glb', 1.15, -2.2, stationZ, 0.72, 0);
    addEventKenneyProp(group, 102, 'train-carriage-box.glb', 0.95, 0.2, stationZ, 0.68, 0);
    addEventKenneyProp(group, 102, 'train-carriage-box.glb', 0.95, 2.3, stationZ, 0.68, 0);
  } else if (stageNo === 103) {
    addEventKenneyProp(group, 103, 'cake.glb', 2.4, -5.4, -5.2, 1.0, 0.2);
    addEventKenneyProp(group, 103, 'pie.glb', 1.8, 5.2, -4.8, 1.0, -0.3);
    addEventKenneyProp(group, 103, 'bread.glb', 1.6, -5.0, 5.0, 1.0, 0.6);
    addEventKenneyProp(group, 103, 'apple.glb', 1.2, 5.0, 4.8, 1.0, 0);
    addEventKenneyProp(group, 103, 'tree_oak.glb', 3.0, -cols * CELL * 0.5 - 1.5, -rows * CELL * 0.5 - 1.5, 0.8, 0.2);
    addEventKenneyProp(group, 103, 'tree_oak.glb', 3.0, cols * CELL * 0.5 + 1.5, rows * CELL * 0.5 + 1.5, 0.8, -0.4);
    addEventKenneyProp(group, 103, 'rock_largeA.glb', 1.0, -cols * CELL * 0.5 - 0.8, rows * CELL * 0.5, 0.8, 0);
  } else {
    for (let i = -2; i <= 2; i++) {
      addEventKenneyProp(group, 104, 'wall-window.glb', 2.1, i * 3.2, -rows * CELL * 0.5 - 0.7, 0.9, 0);
      addEventKenneyProp(group, 104, 'pipe.glb', 0.7, i * 3.2, rows * CELL * 0.5 + 0.8, 1.1, Math.PI / 2);
    }
    // 管制室の外周を壁パネルでつなぎ、床タイルだけに見えないようにする。
    for (let i = -3; i <= 3; i++) {
      addEventKenneyProp(group, 104, 'wall.glb', 1.7, i * 2.1, -rows * CELL * 0.5 - 0.45, 0.95, 0);
      addEventKenneyProp(group, 104, 'wall.glb', 1.7, i * 2.1, rows * CELL * 0.5 + 0.45, 0.95, Math.PI);
    }
    addEventKenneyProp(group, 104, 'computer-system.glb', 1.2, -5.4, -5.0, 1.0, 0.2);
    addEventKenneyProp(group, 104, 'table-display-planet.glb', 1.5, 5.0, -4.8, 0.9, -0.3);
    addEventKenneyProp(group, 104, 'door-double-closed.glb', 2.4, 0, rows * CELL * 0.5 + 1.0, 1.0, Math.PI);
  }
  return group;
}

/* ---------------------------------------------------------
   ステージ16の連戦: 龍のひげ飴の精 → 菌王「ビブリオ大王」3段階
   ・ひげ飴の精を倒すと、ボスの間のまま次の形態が出る(クリア扱いは最後の1体を倒した時だけ)。
   ・途中で島へ戻っても、倒した段階まではセーブ(openedChestIds の stage16-phase:N)に残り、
     次に入ると続きの段階から始まる。クリア後は記録を消すので、やり直しは最初(ひげ飴)から。
   ・battle-commands.ts の runBossVictorySequence から stage16BossDefeated() が呼ばれる。
--------------------------------------------------------- */
const STAGE16_BOSS_CHAIN = ['龍のひげ飴の精', 'ベタベタ菌王', 'ぷくぷく菌王', 'のこりび菌王'];
const STAGE16_CHAIN_GUIDE = [
  '龍の谷の最奥：龍のひげ飴の精に 立ちむかおう',
  '菌王(1/3) ベタベタ菌王：弱点は 炭水化物',
  '菌王(2/3) ぷくぷく菌王：弱点は 脂質',
  '菌王(3/3) のこりび菌王：弱点は ミネラル',
];
let stage16ChainIdx = 0;

function stage16SavedPhase(): number {
  if (typeof openedChestIds === 'undefined') return 0;
  for (let i = 3; i >= 1; i--) if (openedChestIds.has(`stage16-phase:${i}`)) return i;
  return 0;
}
function stage16SetSavedPhase(phase: number) {
  if (typeof openedChestIds === 'undefined') return;
  for (let i = 1; i <= 3; i++) openedChestIds.delete(`stage16-phase:${i}`);
  if (phase >= 1) openedChestIds.add(`stage16-phase:${phase}`);
}

/** ボスを倒した直後に呼ぶ。連戦の途中(次の形態がある)なら true を返し、クリア扱いにしない */
function stage16BossDefeated(): boolean {
  if (currentStageNo !== 16 || currentMapMode !== 'bossArena') return false;
  stage16ChainIdx++;
  if (stage16ChainIdx >= STAGE16_BOSS_CHAIN.length) {
    stage16ChainIdx = 0;
    stage16SetSavedPhase(0);
    return false;
  }
  stage16SetSavedPhase(stage16ChainIdx);
  if (typeof window.saveGame === 'function') window.saveGame(false);
  return true;
}

/** 次の形態を、ボスの間に出す(endBattle のあとに呼ぶ) */
function spawnStage16NextBoss() {
  if (currentStageNo !== 16 || currentMapMode !== 'bossArena') return;
  const name = STAGE16_BOSS_CHAIN[stage16ChainIdx];
  const idx = ENEMY_TYPES.findIndex((e: any) => e.name === name);
  if (idx < 0) return;
  const key = `stage16KinPhase${stage16ChainIdx}`;
  const spawn = () => {
    spawnBoss(0, -5, idx);
    setLateStageGuide(STAGE16_CHAIN_GUIDE[stage16ChainIdx] ?? '');
  };
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any)[key]) {
    showDialogueOnce(key, (STORY as any)[key], spawn);
  } else {
    spawn();
  }
}

/** 最後の1体を倒したあと: 会話 → 麹の精が仲間になる → (続けて)通常のクリア処理 */
function runStage16Finale(next: () => void) {
  const done = () => {
    grantKojiSprite();
    if (typeof window.queueEnding === 'function') window.queueEnding(); // 島へ戻る時にエンディングを流す(初回のみ)
    next();
  };
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any).stage16FinalVictory) {
    showDialogueOnce('stage16FinalVictory', (STORY as any).stage16FinalVictory, done);
  } else {
    done();
  }
}

/**
 * 仲間にする(捕獲と同じ作り方。戦闘が終わるときにパーティ/ボックスへ入る)。
 * joinedMarker は「もう仲間にした」記録(openedChestIds に入るのでセーブされる)。二重に仲間にならない。
 */
function grantRecruitByName(typeName: string, joinedMarker: string, rarity: number = 4) {
  if (typeof openedChestIds === 'undefined' || openedChestIds.has(joinedMarker)) return;
  const type = ENEMY_TYPES.find((e: any) => e.name === typeName);
  if (!type) return;
  const baseHp = (typeof type.captureBaseHp === 'number') ? type.captureBaseHp : (type.baseHp as number);
  const level = (typeof window.calcCaptureLevel === 'function') ? window.calcCaptureLevel(rarity as any, false, currentStageNo ?? 16) : 1;
  const mpMax = (typeof window.calcMaxMp === 'function') ? window.calcMaxMp(level) : 30;
  const stats = (typeof window.calcRecruitStats === 'function')
    ? window.calcRecruitStats(baseHp, false)
    : { maxHp: Math.round(baseHp * 1.15), hp: Math.round(baseHp * 1.15 * 0.8), atk: Math.round(5 + baseHp / 9) };
  const fighter: any = {
    name: type.name, color: type.color, hp: stats.hp, maxHp: stats.maxHp, atk: stats.atk,
    typeRef: type, element: type.element, level, exp: 0, rarity,
    mp: mpMax, maxMp: mpMax, equips: { 頭: null, 服: null, 足: null },
  };
  if (typeof window.initFreshness === 'function') window.initFreshness(fighter);
  pendingRecruits.push({ fighter, type } as any);
  openedChestIds.add(joinedMarker);
  if (typeof window.markMonsterCaught === 'function') {
    const first = window.markMonsterCaught(type.name);
    if (first && typeof pendingDexNewRegistrations !== 'undefined') pendingDexNewRegistrations.push(type);
  }
  if (typeof window.showToast === 'function') window.showToast(`${type.name}が なかまに なった！`);
}

/** 麹の精を仲間にする(ステージ16のクリア報酬) */
function grantKojiSprite() {
  grantRecruitByName('麹の精', 'stage16-koji-joined');
}

/** 倉庫(イベント第2章)の最後: 会話 → 報酬(コイン・実り)と梅干しの精 → (続けて)通常のクリア処理 */
function runEventWarehouseFinale(next: () => void) {
  const done = () => {
    let messages: string[] = [];
    if (typeof window.grantEventWarehouseClearRewards === 'function') messages = window.grantEventWarehouseClearRewards().messages;
    grantRecruitByName('梅干しの精', 'event-warehouse-ume-joined');
    if (typeof window.showToast === 'function') messages.forEach(m => window.showToast(m));
    next();
  };
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any).stage102FinalVictory) {
    showDialogueOnce('stage102FinalVictory', (STORY as any).stage102FinalVictory, done);
  } else {
    done();
  }
}

/** 難破船(イベント)の最後: 会話 → 報酬(コイン・実り)とブルーチーズの精 → (続けて)通常のクリア処理 */
function runEventWreckFinale(next: () => void) {
  const done = () => {
    let messages: string[] = [];
    if (typeof window.grantEventWreckClearRewards === 'function') messages = window.grantEventWreckClearRewards().messages;
    grantRecruitByName('ブルーチーズの精', 'event-wreck-cheese-joined');
    if (typeof window.showToast === 'function') messages.forEach(m => window.showToast(m));
    next();
  };
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any).stage101FinalVictory) {
    showDialogueOnce('stage101FinalVictory', (STORY as any).stage101FinalVictory, done);
  } else {
    done();
  }
}

function lateStageTheme(no: number): LateStageTheme {
  return LATE_STAGE_THEMES[no] ?? LATE_STAGE_THEMES[14]!;
}

function setLateStageGuide(text: string) {
  const el = document.getElementById('stage-guide-hint');
  if (!el) return;
  el.textContent = text;
  el.style.display = 'block';
}

function setLateStageAtmosphere(no: number) {
  const t = lateStageTheme(no);
  scene.fog.color.setHex(t.fog);
  scene.fog.near = t.fogNear;
  scene.fog.far = t.fogFar;
  scene.background.setHex(t.bg);
  hemi.intensity = t.hemi;
  sun.intensity = t.sun;
}

function lateStageEnemyIndices(names: string[]) {
  return names.map((name: string) => ENEMY_TYPES.findIndex((e: any) => e.name === name)).filter((i: number) => i >= 0);
}

function decorateLateStageVillage(no: number) {
  const t = lateStageTheme(no);
  // 村の広場に、ステージの色をした街灯・倒木・光る結晶を置く(ステージ13の村と同じ配置)。
  [[-3.8, -1.8], [3.8, -1.6], [-4.4, 2.3], [4.3, 2.1]].forEach(([x, z], i) => {
    const lamp = buildLamppost();
    lamp.position.set(x, 0, z);
    lamp.scale.setScalar(0.85 + (i % 2) * 0.08);
    scene.add(lamp);
    stageDecorations.push(lamp);
  });
  const log = buildFallenLogProp(t.rock, t.glow);
  log.position.set(-2.4, 0, -2.6);
  log.rotation.y = Math.PI * 0.5;
  scene.add(log);
  stageDecorations.push(log);
  const crystal = buildGlowMushroomClusterProp(t.glow);
  crystal.position.set(2.5, 0, -2.4);
  scene.add(crystal);
  stageDecorations.push(crystal);
}

function setupLateStage(no: number) {
  const t = lateStageTheme(no);
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false);
  setLateStageGuide(t.introGuide);
  setupStageVillage(no, {
    atmosphereFn: () => setLateStageAtmosphere(no),
    wallColor: t.villageWall,
    floorColor: t.villageFloor,
    bgm: BGM_PATHS.village,
    seed: t.villageSeed,
    decorateFn: () => decorateLateStageVillage(no),
    enterDungeon: () => setupLateStageFloor1(no),
  });
  const introKey = `stage${no}Intro`;
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any)[introKey]) {
    showDialogueOnce(introKey, (STORY as any)[introKey]);
  }
}

function setupLateStageFloor1(no: number) {
  const t = lateStageTheme(no);
  currentStageNo = no;
  currentMapMode = 'stage';
  setLateStageGuide(t.floorGuide);
  if (typeof playBgm === 'function') playBgm(getStageBgm(no));

  withSeededRandom(t.floorSeed, () => {
    clearStageObjects();
    const stageMazeSize = applyStageMazeSize(no);
    setupMazeFloor();
    setLateStageAtmosphere(no);
    wallMat.color.setHex(t.wall);
    mazeFloorMat.color.setHex(t.floor);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : MAZE_COLS;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : MAZE_ROWS;
    const eventKenneyEnvironment = spawnEventKenneyEnvironment(no, cols, rows);

    const grid = generateMaze(cols, rows, { roomCount: stageMazeSize.roomCount ?? t.roomCount });
    braidMaze(grid, cols, rows);
    if ((no === 102 || no === 103) && eventKenneyEnvironment) {
      spawnEventKenneyMazeWalls(eventKenneyEnvironment, no, grid, cols, rows);
    }
    const bossCell = findFarthestCell(grid, cols, rows);
    resetExploration(grid, t.mapLabel);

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
    fieldPartyModels.forEach((m, i) => m.position.set(startX, 0, startZ - 1.3 * (i + 1)));

    const pool = lateStageEnemyIndices(t.mobNames);
    const used = new Set([`0,0`, `${bossCell.r},${bossCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 8 && guard++ < 500) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (used.has(key) || !pool.length) continue;
      used.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), pool);
      spawned++;
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: t.gateLabel,
      desc: t.gateDesc,
      nextAction: () => setupLateStageBossArena(no),
    });

    const healCell = findNearbyFreeCell(bossCell.r, bossCell.c, used);
    if (healCell) spawnHealSpot(cellToWorldX(healCell.c), cellToWorldZ(healCell.r));

    // 寄り道の隠し箱を1つ(ボス直行の最短ルートには置かない)
    let secretGuard = 0;
    while (secretGuard++ < 500) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (used.has(key) || (r === 0 && c === 0) || (r === bossCell.r && c === bossCell.c)) continue;
      used.add(key);
      placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), {
        kind: 'chest',
        id: `stage${no}-secret-${r}-${c}`,
        message: t.secretMessage,
      });
      break;
    }

    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.6 ? buildGlowMushroomClusterProp(t.glow) : buildRockClusterProp(t.rock),
      { density: 0.25, excludeCells: [{ r: 0, c: 0 }, bossCell] });
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      spawnTorch(cellToWorldX(c) + (Math.random() - 0.5), cellToWorldZ(r) + (Math.random() - 0.5));
    }
  });

  const floorKey = `stage${no}FloorIntro`;
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any)[floorKey]) {
    scopedStoryTimeout(() => showDialogueOnce(floorKey, (STORY as any)[floorKey]), 400);
  }
}

function setupLateStageBossArena(no: number) {
  const t = lateStageTheme(no);
  currentStageNo = no;
  currentMapMode = 'bossArena';
  if (typeof playBgm === 'function') playBgm(getBossBgm(no));
  withSeededRandom(t.bossSeed, () => {
    clearStageObjects();
    applyStageMazeSize(no);
    setupMazeFloor();
    setLateStageAtmosphere(no);
    scene.fog.far = 20;
    wallMat.color.setHex(t.bossWall);
    mazeFloorMat.color.setHex(t.bossFloor);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';
    const half = 12;
    spawnEventKenneyEnvironment(no, 6, 6);
    addWallSegment(0, -half, half * 2, WALL_THICKNESS);
    addWallSegment(0, half, half * 2, WALL_THICKNESS);
    addWallSegment(-half, 0, WALL_THICKNESS, half * 2);
    addWallSegment(half, 0, WALL_THICKNESS, half * 2);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      spawnTorch(Math.cos(a) * 8.5, Math.sin(a) * 8.5);
      const crystal = buildGlowMushroomClusterProp(t.glow);
      crystal.position.set(Math.cos(a) * 6.5, 0, Math.sin(a) * 6.5);
      scene.add(crystal);
      stageDecorations.push(crystal);
    }
    player.position.set(0, 0, 7);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => m.position.set(0, 0, 7 + 1.3 * (i + 1)));
    spawnHealSpot(0, 4);
    if (no === 16) stage16ChainIdx = stage16SavedPhase();
    const bossName = (no === 16) ? STAGE16_BOSS_CHAIN[stage16ChainIdx]! : t.bossName;
    const bossIdx = ENEMY_TYPES.findIndex((e: any) => e.name === bossName);
    spawnBoss(0, -5, bossIdx >= 0 ? bossIdx : (STAGE_BOSS_TYPE_IDX[no] ?? 0));
    setLateStageGuide(no === 16 ? (STAGE16_CHAIN_GUIDE[stage16ChainIdx] ?? t.bossGuide) : t.bossGuide);
  });
}

// island-stage.ts が window['setupStage'+no] で、maze-generate.ts の reloadCurrentStage が
// window['setupStage'+no+'Floor1'] で関数を動的に探すため、ステージごとに公開する(ステージ13と同じ)。
window.stage16BossDefeated = stage16BossDefeated;
window.spawnStage16NextBoss = spawnStage16NextBoss;
window.runStage16Finale = runStage16Finale;
window.grantKojiSprite = grantKojiSprite;
window.grantRecruitByName = grantRecruitByName;
window.runEventWreckFinale = runEventWreckFinale;
window.runEventWarehouseFinale = runEventWarehouseFinale;
[14, 15, 16].forEach((no) => {
  window['setupStage' + no] = () => setupLateStage(no);
  window['setupStage' + no + 'Floor1'] = () => setupLateStageFloor1(no);
});
// イベント難破船(ステージ番号101)は村が無く、島(event-stage.ts)の入口から迷路へ入る。
window.setupStage101Floor1 = () => setupLateStageFloor1(101);
window.setupStage102Floor1 = () => setupLateStageFloor1(102); // 第2章「忘れられた倉庫」
window.setupStage103Floor1 = () => setupLateStageFloor1(103); // 第3章「おかし工房の市場」
window.setupStage104Floor1 = () => setupLateStageFloor1(104); // 第4章「星くず宇宙ステーション」
