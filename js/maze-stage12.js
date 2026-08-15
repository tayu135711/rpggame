/* =========================================================
   maze-stage12.js — ステージ12: 不気味な森
   (2026/08/15 新規追加)
   依存: maze-render.js, maze-generate.js, config.js(STAGE12_*定数)

   ステージ1〜8・11のような「generateMaze()による自動生成迷路」ではなく、
   村→部屋1→部屋2→ボスの間、と手作業で配置した部屋を一直線につなぐ
   「ダンジョン」構成にしている(本人の要望による、迷路の使い回し脱却の第一弾)。
   部屋の切り替えは、他ステージのボスゲートと同じ「近づく→確認ダイアログ→
   次の部屋をセットアップ」という仕組みを流用している(壁に穴を開けて歩いて
   通り抜けさせる方式ではない。村→ダンジョンの導線と同じ考え方)。

   部屋1「松明の間」: 東→南→西→北の順で松明を灯すと、奥への扉が出現する。
                     順番を間違えると灯りが消え、ばけものが目を覚ます。
   部屋2「落ち葉の回廊」: 見た目ではほぼ分からない、床が崩れる罠マス。
                       踏むと部屋の入口まで押し戻される。
========================================================= */

const STAGE12_VILLAGE_SEED = 1200100;
const STAGE12_ROOM1_SEED   = 1200200;
const STAGE12_ROOM2_SEED   = 1200300;
const STAGE12_BOSS_SEED    = 1200400;

/** ステージ12内のどの部屋にいるか('room1'/'room2'/null)。各部屋固有の毎フレーム処理のガードに使う */
let stage12ActiveRoom = null;

/** 苔むした薄暗い森の雰囲気に切り替える */
function setEerieForestAtmosphere() {
  scene.fog.color.setHex(0x18241a);
  scene.fog.near = 6;
  scene.fog.far  = 22;
  scene.background.setHex(0x101a12);
  hemi.intensity = 0.4;
  sun.intensity  = 0.22;
}

/** 簡易的な針葉樹シルエット(共通版buildPineTreePropに統一。2026/08/15 修正: models-scenery.jsの
 * 汎用ビルダーができたため、重複していた自前実装を薄いラッパーに置き換えた) */
function buildEerieTree() {
  return buildPineTreeProp(0x223a24, 0x2a2018);
}

/** ステージ12の入り口(村エリア)。タケオの財布探しの導入会話を挟む */
function setupStage12() {
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false);
  stage12ActiveRoom = null;

  setupStageVillage(12, {
    atmosphereFn: setEerieForestAtmosphere,
    wallColor:  0x2e3a28,
    floorColor: 0x18220e,
    bgm: getStageBgm(12),
    seed: STAGE12_VILLAGE_SEED,
    decorateFn: (startX, startZ, half) => {
      // 村エリアの縁にぽつぽつと木を配置(当たり判定なし、雰囲気のみ)
      const spots = [
        [-half + 1.5, -half + 1.8], [half - 1.5, -half + 1.6],
        [-half + 1.8, half - 2.2],  [half - 2.0, half - 1.8],
        [-half + 1.2, 0],           [half - 1.2, 0.6],
      ];
      spots.forEach(([x, z]) => {
        const t = buildEerieTree();
        t.position.set(x, 0, z);
        t.rotation.y = Math.random() * Math.PI * 2;
        scene.add(t);
        stageDecorations.push(t);
      });
    },
    enterDungeon: () => setupStage12Room1(),
  });

  if (typeof showDialogueOnce === 'function') {
    showDialogueOnce('stage12-intro', [
      { name: 'タケオ', text: 'そういえば……この森で 財布を落とした気がするんだ。' },
      { name: 'タケオ', text: 'すまないが、探すのを 手伝ってくれないか？' },
      { name: '', text: '木々のすきまから、なにかの視線を感じる……' },
    ]);
  }
}

/* ---------------------------------------------------------
   部屋1: 松明の間 (東→南→西→北の順で灯すパズル)
--------------------------------------------------------- */
let stage12Torches        = [];  // { mesh, dir, lit }
let stage12NextTorch      = 0;   // STAGE12_TORCH_ORDER内の次に灯すべきインデックス
let stage12Room1GateOpen  = false;
let stage12TorchHintUntil = 0;
let stage12TorchInteractUntil = 0;

const STAGE12_TORCH_POS = {
  E: { x:  6, z:  0 },
  S: { x:  0, z:  6 },
  W: { x: -6, z:  0 },
  N: { x:  0, z: -6.5 }, // 北側は奥の扉に近いぶん少し手前に
};

function setupStage12Room1() {
  currentStageNo   = 12;
  currentMapMode   = 'stage';
  stage12ActiveRoom = 'room1';
  if (typeof playBgm === 'function') playBgm(getStageBgm(12));

  withSeededRandom(STAGE12_ROOM1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setEerieForestAtmosphere();
    wallMat.color.setHex(0x2e3a28);
    mazeFloorMat.color.setHex(0x182212);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none'; // 手作りダンジョンなので通常のミニマップは使わない

    const half = 8;
    addWallSegment(0, -half, half * 2, WALL_THICKNESS);
    addWallSegment(0, half,  half * 2, WALL_THICKNESS);
    addWallSegment(-half, 0, WALL_THICKNESS, half * 2);
    addWallSegment(half, 0,  WALL_THICKNESS, half * 2);

    player.position.set(0, 0, half - 2);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(0, 0, half - 2 + 1.3 * (i + 1));
    });

    // 松明4本を東西南北に設置(初期状態は消灯)
    stage12Torches = [];
    stage12NextTorch = 0;
    stage12Room1GateOpen = false;
    ['E', 'S', 'W', 'N'].forEach(dir => {
      const pos = STAGE12_TORCH_POS[dir];
      const mesh = buildTorch();
      mesh.userData.flameOuter.visible = false;
      mesh.userData.flameInner.visible = false;
      mesh.userData.light.intensity = 0;
      mesh.position.set(pos.x, 0, pos.z);
      scene.add(mesh);
      stageDecorations.push(mesh);
      stage12Torches.push({ mesh, dir, lit: false });
    });

    // 部屋を照らす通常の松明(演出用、パズルには関係ない)
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
      spawnTorch(Math.cos(angle) * half * 0.5, Math.sin(angle) * half * 0.5);
    }

    // 壁際に木を点在させる(2026/08/15 追加。松明・扉の位置とかぶらないよう外周寄りに限定)
    for (let i = 0; i < 7; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist  = half - 1.1 - Math.random() * 1.2;
      const tx = Math.cos(angle) * dist, tz = Math.sin(angle) * dist;
      if (Math.hypot(tx, tz - (-half + 1.5)) < 2.2) continue; // 北側の扉付近は避ける
      const tree = buildEerieTree();
      tree.rotation.y = Math.random() * Math.PI * 2;
      const s = 0.8 + Math.random() * 0.4;
      tree.scale.set(s, s, s);
      tree.position.set(tx, 0, tz);
      scene.add(tree);
      stageDecorations.push(tree);
    }

    if (typeof showDialogueOnce === 'function') {
      showDialogueOnce('stage12-room1-intro', [
        { name: '', text: '壁に、古い文字が彫られている……' },
        { name: '', text: '「灯りは、東・南・西・北の順にともすべし」' },
      ]);
    }
  });
}

/** 松明1本を灯す/やり直しにする処理 */
function stage12LightTorch(torch) {
  const expectedDir = STAGE12_TORCH_ORDER[stage12NextTorch];
  torch.lit = true;
  torch.mesh.userData.flameOuter.visible = true;
  torch.mesh.userData.flameInner.visible = true;
  torch.mesh.userData.light.intensity = 1.1;
  if (typeof SFX !== 'undefined' && SFX.cursor) SFX.cursor();

  if (torch.dir === expectedDir) {
    stage12NextTorch++;
    if (stage12NextTorch >= STAGE12_TORCH_ORDER.length) {
      // 4本すべて正しい順番で点灯 → 奥への扉(ゲート)が出現する
      stage12Room1GateOpen = true;
      showToast('灯りが 呼応するように輝き……奥への扉が現れた！');
      spawnBossGate(0, -7.2, {
        kind: 'stairs',
        label: '奥へ すすみますか？',
        desc:  'ここから先は、この部屋へは戻れません',
        nextAction: () => setupStage12Room2(),
      });
    } else {
      showToast('灯りが ともった……つぎは？');
    }
  } else {
    // 順番違い → 全消灯してやり直し、ばけものが目を覚ます
    stage12NextTorch = 0;
    stage12Torches.forEach(t => {
      t.lit = false;
      t.mesh.userData.flameOuter.visible = false;
      t.mesh.userData.flameInner.visible = false;
      t.mesh.userData.light.intensity = 0;
    });
    showToast('とたんに 灯りが かき消え……なにかが 目を覚ました！');
    spawnEnemy(-2, 0, [0, 6]);
    spawnEnemy(2, 0, [0, 6]);
  }
}

/** 部屋1の松明インタラクション判定(毎フレーム呼び出す) */
function updateStage12TorchPuzzle() {
  if (stage12ActiveRoom !== 'room1' || !stage12Torches.length) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (battleState) return;

  for (const torch of stage12Torches) {
    if (torch.lit) continue;
    const dist = Math.hypot(player.position.x - torch.mesh.position.x, player.position.z - torch.mesh.position.z);
    if (dist > STAGE12_TORCH_TRIGGER_DIST) continue;
    if ((keys['z'] || keys['enter']) && performance.now() > stage12TorchInteractUntil) {
      stage12TorchInteractUntil = performance.now() + 900;
      stage12LightTorch(torch);
      return;
    }
    if (performance.now() > stage12TorchHintUntil) {
      stage12TorchHintUntil = performance.now() + 2200;
      showToast('Zをおして 松明に火をともす');
    }
  }
}

/* ---------------------------------------------------------
   部屋2: 落ち葉の回廊 (見た目では分からない、崩れる床の罠)
--------------------------------------------------------- */
let stage12Room2EntranceX = 0;
let stage12Room2EntranceZ = 0;
let stage12PitfallActive  = false; // 落下演出中は再トリガーしない

function setupStage12Room2() {
  currentStageNo   = 12;
  currentMapMode   = 'stage';
  stage12ActiveRoom = 'room2';
  stage12PitfallActive = false;
  if (typeof playBgm === 'function') playBgm(getStageBgm(12));

  withSeededRandom(STAGE12_ROOM2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setEerieForestAtmosphere();
    wallMat.color.setHex(0x28321f);
    mazeFloorMat.color.setHex(0x141c0f);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    const halfW = 2.2, lenZ = 6;
    addWallSegment(0, lenZ,  halfW * 2, WALL_THICKNESS);   // 手前(入口側)の壁
    addWallSegment(0, -lenZ, halfW * 2, WALL_THICKNESS);   // 奥(出口側)の壁
    addWallSegment(-halfW, 0, WALL_THICKNESS, lenZ * 2);
    addWallSegment(halfW, 0,  WALL_THICKNESS, lenZ * 2);

    stage12Room2EntranceX = 0;
    stage12Room2EntranceZ = lenZ - 1.3;
    player.position.set(stage12Room2EntranceX, 0, stage12Room2EntranceZ);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(stage12Room2EntranceX, 0, stage12Room2EntranceZ + 1.3 * (i + 1));
    });

    // 落ち葉だまり(罠マスの上にだけ、少し色の違う枯れ葉を敷いて手がかりにする)
    STAGE12_PITFALL_TRAPS.forEach(trap => {
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x5a4a20, flatShading: true, roughness: 1 });
      const leaf = new THREE.Mesh(new THREE.CircleGeometry(trap.r, 10), leafMat);
      leaf.rotation.x = -Math.PI / 2;
      leaf.position.set(trap.x, 0.015, trap.z);
      scene.add(leaf);
      stageDecorations.push(leaf);
    });

    // 奥への扉(いつでも近づけば挑める。落とし穴自体が本ステージの難所)
    spawnBossGate(0, -lenZ + 1.3, {
      kind: 'stairs',
      label: 'この先に ボスの気配がする…すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
      nextAction: () => setupStage12BossArena(),
    });

    // 通路の両脇に木を並べて、細い一本道を「森の中の回廊」らしく見せる(2026/08/15 追加)
    for (let side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const tree = buildEerieTree();
        const tz = lenZ - 2.2 - i * 2.6;
        tree.position.set(side * (halfW - 0.35), 0, tz);
        tree.rotation.y = Math.random() * Math.PI * 2;
        const s = 0.6 + Math.random() * 0.3;
        tree.scale.set(s, s, s);
        scene.add(tree);
        stageDecorations.push(tree);
      }
    }

    if (typeof showDialogueOnce === 'function') {
      showDialogueOnce('stage12-room2-intro', [
        { name: '', text: '足元に、落ち葉が やけに厚く積もっている……' },
        { name: 'タケオ', text: '……なんだか、いやな予感がする。慎重に進もう。' },
      ]);
    }
  });
}

/** 部屋2の罠マス判定(毎フレーム呼び出す)。踏むと入口まで押し戻される */
function updateStage12Pitfall() {
  if (stage12ActiveRoom !== 'room2' || stage12PitfallActive) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (battleState) return;

  const px = player.position.x, pz = player.position.z;
  for (const trap of STAGE12_PITFALL_TRAPS) {
    const dist = Math.hypot(px - trap.x, pz - trap.z);
    if (dist < trap.r) {
      stage12PitfallActive = true;
      showToast('ズズズ……足元が 崩れた！');
      if (typeof SFX !== 'undefined' && SFX.hit) SFX.hit();
      const fallStartY = player.position.y;
      let t = 0;
      const dropTimer = setInterval(() => {
        t += 1;
        player.position.y = fallStartY - t * 0.08;
        if (t >= 6) {
          clearInterval(dropTimer);
          player.position.y = 0;
          player.position.set(stage12Room2EntranceX, 0, stage12Room2EntranceZ);
          stage12PitfallActive = false;
        }
      }, 40);
      return;
    }
  }
}

/* ---------------------------------------------------------
   ボスの間 (仮のボス。専用モンスターが用意でき次第、差し替え予定)
--------------------------------------------------------- */
function setupStage12BossArena() {
  currentStageNo    = 12;
  currentMapMode    = 'bossArena';
  stage12ActiveRoom = null;
  if (typeof playBgm === 'function') playBgm(getBossBgm(12));

  withSeededRandom(STAGE12_BOSS_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setEerieForestAtmosphere();
    scene.fog.far = 18;
    wallMat.color.setHex(0x1e2818);
    mazeFloorMat.color.setHex(0x101808);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    const arenaHalf = 12;
    addWallSegment(0, -arenaHalf, arenaHalf * 2, WALL_THICKNESS);
    addWallSegment(0, arenaHalf,  arenaHalf * 2, WALL_THICKNESS);
    addWallSegment(-arenaHalf, 0, WALL_THICKNESS, arenaHalf * 2);
    addWallSegment(arenaHalf, 0,  WALL_THICKNESS, arenaHalf * 2);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      spawnTorch(Math.cos(angle) * 8, Math.sin(angle) * 8);
    }

    // 外周にぐるりと木を配置し、森の奥の祭場らしい雰囲気にする(2026/08/15 追加)
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2 + Math.random() * 0.2;
      const dist  = arenaHalf - 1.4 + Math.random() * 0.8;
      const tree = buildEerieTree();
      tree.position.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
      tree.rotation.y = Math.random() * Math.PI * 2;
      const s = 0.9 + Math.random() * 0.5;
      tree.scale.set(s, s, s);
      scene.add(tree);
      stageDecorations.push(tree);
    }

    player.position.set(0, 0, 7);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => m.position.set(0, 0, 7 + 1.3 * (i + 1)));

    spawnHealSpot(0, 4);
    spawnBoss(0, -5, STAGE12_BOSS_TYPE_IDX);
    showToast('森の奥ぬしが あらわれた！');
  });
}
