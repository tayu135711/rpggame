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
   部屋3「分かれ道の森」(2026/08/16 追加。「すぐにボスへたどり着けてしまう」との
                       指摘を受けて追加): 3方向に分かれた道のうち、正しい道は
                       人魂の連なりで示される。誤った道は行き止まりだが、
                       片方には探索の見返り(回復スポット)を置いてある。
========================================================= */

const STAGE12_VILLAGE_SEED = 1200100;
const STAGE12_ROOM1_SEED   = 1200200;
const STAGE12_ROOM2_SEED   = 1200300;
const STAGE12_ROOM3_SEED   = 1200350;
const STAGE12_BOSS_SEED    = 1200400;

/** ステージ12内のどの部屋にいるか('room1'/'room2'/null)。各部屋固有の毎フレーム処理のガードに使う */
let stage12ActiveRoom: string | null = null;

/** 現在の部屋に浮かんでいる人魂(will-o-wisp)一覧。main.js側のupdateWillOWisps()で毎フレーム漂わせる */
let stage12Wisps: any[] = [];
let stage12BogZones: any[] = [];
let stage12BogHintUntil = 0;

/** 人魂を1体生成してscene・装飾破棄リスト・アニメ更新リストの3箇所へ登録する共通ヘルパー */
function spawnStage12Wisp(x: number, z: number, colorHex?: number) {
  const wisp = buildWillOWispProp(colorHex);
  wisp.position.set(x, 0, z);
  scene.add(wisp);
  stageDecorations.push(wisp);
  stage12Wisps.push(wisp);
  return wisp;
}

/** 苔むした薄暗い森の雰囲気に切り替える */
function setEerieForestAtmosphere() {
  // 2026/10/23 調整: 「暗すぎる」との指摘を受け、霧を遠く・ライトを強め・背景を少し明るくした
  // (旧: fog 6〜22 / hemi 0.54 / sun 0.28。苔むした薄暗い森の雰囲気は残す)
  scene.fog.color.setHex(0x233629);
  scene.fog.near = 10;
  scene.fog.far  = 36;
  scene.background.setHex(0x1a2a1c);
  hemi.intensity = 0.9;
  sun.intensity  = 0.48; // 合計1.38(頂面の白飛びライン1.4以内)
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
  clearStage12PitfallTimer();
  stage12ActiveRoom = null;
  stage12Wisps = []; // 前回の部屋の人魂参照が残らないようリセット
  stage12BogZones = [];

  setupStageVillage(12, {
    atmosphereFn: setEerieForestAtmosphere,
    wallColor:  0x2e3a28,
    floorColor: 0x18220e,
    // 2026/08/17 修正: 村エリアはダンジョン探索と同じ曲だと無機質なので、村専用BGMに変更
    bgm: BGM_PATHS.village,
    seed: STAGE12_VILLAGE_SEED,
    decorateFn: (startX: number, startZ: number, half: number) => {
      // 2026/08/16 修正: 針葉樹だけの単調な縁取りだったのを、倒木・岩・発光きのこ・
      // 人魂を混ぜて密度と表情を出す(たくあんたく報告: 装飾の工夫をもっと、との要望対応)。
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
      // 倒木を2本、村の端に転がす(木立ちだけの縁取りに低い横シルエットを足して奥行きを出す)
      [[-half + 2.6, -0.6, 0.3], [half - 2.4, 1.4, -0.5]].forEach(([x, z, rot]) => {
        const log = buildFallenLogProp(0x3a2c1e, 0x33502e);
        log.position.set(x, 0, z);
        log.rotation.y = rot! + Math.PI / 2;
        scene.add(log);
        stageDecorations.push(log);
      });
      // 岩のかたまりをアクセントに2箇所
      [[-half + 0.9, half - 3.4], [half - 0.8, -half + 3.2]].forEach(([x, z]) => {
        const rock = buildRockClusterProp(0x4a534a);
        rock.position.set(x, 0, z);
        scene.add(rock);
        stageDecorations.push(rock);
      });
      // 発光きのこの群生を1〜2箇所(森の異質さ・幻想味を足す控えめなアクセント)
      const mush = buildGlowMushroomClusterProp();
      mush.position.set(0.6, 0, -half + 3.4);
      scene.add(mush);
      stageDecorations.push(mush);
      // 人魂を2体、村の奥にふわふわ漂わせる(「なにかの視線を感じる」の視覚的裏付け)
      spawnStage12Wisp(-1.8, -half + 4.2);
      spawnStage12Wisp(2.1, -half + 3.0);
    },
    enterDungeon: () => setupStage12Room1(),
  });

  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined') {
    showDialogueOnce('stage12-intro', STORY.stage12TakeoReunion);
  }
}

/* ---------------------------------------------------------
   部屋1: 松明の間 (東→南→西→北の順で灯すパズル)
--------------------------------------------------------- */
let stage12Torches: { mesh: any; dir: string; lit: boolean }[] = [];  // { mesh, dir, lit }
let stage12NextTorch      = 0;   // STAGE12_TORCH_ORDER内の次に灯すべきインデックス
let stage12Room1GateOpen  = false;
let stage12TorchHintUntil = 0;
let stage12TorchInteractUntil = 0;

const STAGE12_TORCH_POS = {
  E: { x:  9, z:  0 },
  S: { x:  0, z:  9 },
  W: { x: -9, z:  0 },
  N: { x:  0, z: -9.5 }, // 北側は奥の扉に近いぶん少し手前に
};

function setupStage12Room1() {
  currentStageNo   = 12;
  currentMapMode   = 'stage';
  stage12ActiveRoom = 'room1';
  clearStage12PitfallTimer();
  if (typeof playBgm === 'function') playBgm(getStageBgm(12));

  withSeededRandom(STAGE12_ROOM1_SEED, () => {
    clearStageObjects();
    stage12Wisps = []; // 前の部屋の人魂参照をリセット
    stage12BogZones = [];
    setupMazeFloor();
    setEerieForestAtmosphere();
    wallMat.color.setHex(0x42533a);
    mazeFloorMat.color.setHex(0x25341b);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none'; // 手作りダンジョンなので通常のミニマップは使わない

    // 2026/08/16 修正(たくあんたく報告: 「部屋1・2の回廊自体を長くしてほしい」):
    // 8→11に拡張し、松明同士の間の移動距離を伸ばした(パズルのロジック自体は変更なし)
    const half = 11;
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
    (['E', 'S', 'W', 'N'] as const).forEach(dir => {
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

    // 部屋を照らす通常の松明(演出用、パズルには関係ない)。部屋の拡張に合わせて本数も6本に増やした
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + Math.PI / 6;
      spawnTorch(Math.cos(angle) * half * 0.55, Math.sin(angle) * half * 0.55);
    }

    // 壁際に木を点在させる(2026/08/15 追加。松明・扉の位置とかぶらないよう外周寄りに限定)
    // 2026/08/16 修正: 部屋の拡張に合わせて本数を7→10に増やし、密度を保つ
    for (let i = 0; i < 10; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist  = half - 1.2 - Math.random() * 1.6;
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

    // 2026/08/16 追加: 木だけの均一な縁取りに、倒木・岩・人魂を混ぜて表情をつける。
    // 松明4本(東西南北・半径9前後)と近すぎるとパズルの操作性を邪魔するため、
    // それらの位置からは距離を離して配置する。
    const room1AvoidPts = [
      ...Object.values(STAGE12_TORCH_POS),
      { x: 0, z: -(half - 1.5) }, // 奥の扉
    ];
    const room1TooClose = (x: number, z: number) => room1AvoidPts.some(p => Math.hypot(x - p.x, z - p.z) < 1.9);

    // 部屋の拡張に合わせて倒木・岩の数も増やした(3→5、2→4)
    for (let i = 0; i < 5; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist  = 3.2 + Math.random() * 4.4;
      const x = Math.cos(angle) * dist, z = Math.sin(angle) * dist;
      if (room1TooClose(x, z)) continue;
      const log = buildFallenLogProp(0x342718, 0x2e4a2a);
      log.position.set(x, 0, z);
      log.rotation.y = Math.random() * Math.PI * 2;
      scene.add(log);
      stageDecorations.push(log);
    }
    [[-2.6, 2.4], [2.8, -2.2], [-4.6, -3.4], [4.4, 3.6]].forEach(([x, z]) => {
      if (room1TooClose(x!, z!)) return;
      const rock = buildRockClusterProp(0x454f45);
      rock.position.set(x, 0, z);
      scene.add(rock);
      stageDecorations.push(rock);
    });
    // 松明の間らしく「古い言い伝えの部屋」感を出す、隅の発光きのこ(2箇所に増やした)
    [[-half + 1.6, half - 1.6], [half - 1.8, -half + 1.8]].forEach(([x, z]) => {
      const room1Mush = buildGlowMushroomClusterProp(0x7fd8c0);
      room1Mush.position.set(x, 0, z);
      scene.add(room1Mush);
      stageDecorations.push(room1Mush);
    });
    // 天井付近を漂う人魂を3体(部屋の拡張に合わせて2→3、パズルの緊張感を邪魔しない四隅寄り)
    spawnStage12Wisp(-half + 2.0, -half + 2.4);
    spawnStage12Wisp(half - 2.2, half - 2.0);
    spawnStage12Wisp(-half + 2.4, half - 2.6);

    if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined') {
      showDialogueOnce('stage12-room1-intro', [
        { name: '', text: '壁に、古い文字が彫られている……' },
        { name: '', text: '「灯りは、東・南・西・北の順にともすべし」' },
        ...STORY.stage12Room1TakeoUnease,
      ]);
    }
  });
}

/** 松明1本を灯す/やり直しにする処理 */
function stage12LightTorch(torch: { mesh: any; dir: string; lit: boolean }) {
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
      spawnBossGate(0, -10.2, {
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
let stage12PitfallTimer: ReturnType<typeof setInterval> | null = null;

function clearStage12PitfallTimer(): void {
  if (stage12PitfallTimer !== null) {
    clearInterval(stage12PitfallTimer);
    stage12PitfallTimer = null;
  }
  stage12PitfallActive = false;
}

function setupStage12Room2() {
  currentStageNo   = 12;
  currentMapMode   = 'stage';
  stage12ActiveRoom = 'room2';
  clearStage12PitfallTimer();
  if (typeof playBgm === 'function') playBgm(getStageBgm(12));

  withSeededRandom(STAGE12_ROOM2_SEED, () => {
    clearStageObjects();
    stage12Wisps = []; // 前の部屋の人魂参照をリセット
    setupMazeFloor();
    setEerieForestAtmosphere();
    wallMat.color.setHex(0x3b4a30);
    mazeFloorMat.color.setHex(0x212e17);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    // 2026/08/16 修正(たくあんたく報告: 「部屋1・2の回廊自体を長くしてほしい」): 6→10に延長。
    // 罠の数はconfig.js側のSTAGE12_PITFALL_TRAPSを5→8に増やして密度を保っている。
    const halfW = 2.2, lenZ = 10;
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

    // 沼地を3箇所配置。罠と違い即座に入口へ戻されず、慎重に進む判断を促す。
    [[-1.05, 7.1], [1.05, 0.0], [-1.0, -5.5]].forEach(([x, z]) => {
      const bog = buildStage12BogPool();
      bog.position.set(x, 0, z);
      scene.add(bog);
      stageDecorations.push(bog);
      stage12BogZones.push({ x, z, r: 0.85, mesh: bog });
    });
    // 沼地の奥にひとつだけ偽宝箱を置く。通常の宝箱と同じ見た目なので、開けるまで正体は分からない。
    spawnMimicChest(1.05, -8.2, 'stage12-mimic-room2');

    // 奥への扉(いつでも近づけば挑める。落とし穴自体が本ステージの難所)
    // 2026/08/16 修正: 「すぐボスにたどり着けてしまう」との指摘を受け、直接ボスの間へは
    // つながず、間に部屋3「分かれ道の森」を挟むようにした。
    spawnBossGate(0, -lenZ + 1.3, {
      kind: 'stairs',
      label: 'まだ奥が あるようだ…すすみますか？',
      desc:  'この先に入ると、この部屋へは もどれません',
      nextAction: () => setupStage12Room3(),
    });

    // 通路の両脇に木を並べて、細い一本道を「森の中の回廊」らしく見せる(2026/08/15 追加)
    // 2026/08/16 修正: 針葉樹だけの繰り返しだったのを、1本おきに広葉樹を混ぜてシルエットに
    // 変化を出す。あわせて全長延長(6→10)に合わせて本数を4→7本/片側に増やした。
    for (let side of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        const tree = (i % 2 === 0) ? buildEerieTree() : buildLeafyTreeProp(0x2e4a26, 0x2a2018);
        const tz = lenZ - 2.2 - i * 2.4;
        tree.position.set(side * (halfW - 0.35), 0, tz);
        tree.rotation.y = Math.random() * Math.PI * 2;
        const s = 0.6 + Math.random() * 0.3;
        tree.scale.set(s, s, s);
        scene.add(tree);
        stageDecorations.push(tree);
      }
    }

    // 2026/08/16 追加: 壁際の根元に小さな発光きのこを点在させ、罠マスの落ち葉との
    // 見分けにアクセントをつける(トラップの目印そのものにはしない=難易度は変えない)。
    // 全長延長に合わせて2→4本/片側に増やした。
    for (let side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const mush = buildGlowMushroomClusterProp(0x6fc8a0);
        mush.scale.set(0.7, 0.7, 0.7);
        mush.position.set(side * (halfW - 0.22), 0, lenZ - 3.4 - i * 4.6);
        scene.add(mush);
        stageDecorations.push(mush);
      }
    }

    // 人魂を通路に5体、奥へ向かうほど数が増えるイメージで縦に配置(ボスへの接近感を出す)
    // 2026/08/16 修正: 全長延長(6→10)に合わせて3→5体に増やした
    spawnStage12Wisp(0.9, lenZ - 4.4);
    spawnStage12Wisp(-0.8, lenZ - 8.0);
    spawnStage12Wisp(0.6, 0.2);
    spawnStage12Wisp(-0.7, -lenZ + 6.6);
    spawnStage12Wisp(0.5, -lenZ + 3.0);

    if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined') {
      showDialogueOnce('stage12-room2-intro', [
        { name: '', text: '足元に、落ち葉が やけに厚く積もっている……' },
        ...STORY.stage12Room2TakeoDread,
      ]);
    }
  });
}

function getStage12MovementSpeedMult() {
  if (currentStageNo !== 12 || !stage12BogZones.length) return 1;
  const inBog = stage12BogZones.some(b => Math.hypot(player.position.x - b.x, player.position.z - b.z) < b.r);
  if (inBog && performance.now() > stage12BogHintUntil) {
    stage12BogHintUntil = performance.now() + 2500;
    showToast('ぬかるみに 足をとられた……移動が おそくなった！');
  }
  return inBog ? 0.42 : 1;
}

function updateStage12BogAnimations(dt = 0.016) {
  stage12BogZones.forEach((bog, index) => {
    const bubbles = bog.mesh?.userData?.bogBubbles || [];
    bubbles.forEach((bubble: any, i: number) => {
      bubble.position.y = 0.16 + Math.sin(performance.now() * 0.002 + i * 1.7 + index) * 0.025;
      bubble.material.opacity = 0.45 + (Math.sin(performance.now() * 0.003 + i) + 1) * 0.15;
    });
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
      stage12PitfallTimer = setInterval(() => {
        t += 1;
        player.position.y = fallStartY - t * 0.08;
        if (t >= 6) {
          clearStage12PitfallTimer();
          player.position.y = 0;
          player.position.set(stage12Room2EntranceX, 0, stage12Room2EntranceZ);
        }
      }, 40);
      return;
    }
  }
}

/* ---------------------------------------------------------
   部屋3: 分かれ道の森 (2026/08/16 追加。「すぐにボスへたどり着けてしまう」
   との指摘を受けて、部屋2とボスの間に追加した一部屋)
   3方向に分かれた道のうち、正しいのは中央の道だけ。左右は行き止まりだが、
   片方(左)には探索の見返りとして回復スポットを置いてある。
   正しい道は、村から漂ってきていた人魂の連なりが目印になる
   (「気配をたどってきた」というタケオの物語と噛み合わせている)。
--------------------------------------------------------- */
function setupStage12Room3() {
  currentStageNo   = 12;
  currentMapMode   = 'stage';
  stage12ActiveRoom = 'room3';
  clearStage12PitfallTimer();
  stage12BogZones = [];
  if (typeof playBgm === 'function') playBgm(getStageBgm(12));

  withSeededRandom(STAGE12_ROOM3_SEED, () => {
    clearStageObjects();
    stage12Wisps = []; // 前の部屋の人魂参照をリセット
    setupMazeFloor();
    setEerieForestAtmosphere();
    wallMat.color.setHex(0x384a2e);
    mazeFloorMat.color.setHex(0x1f2b15);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    const halfW = 4.2, lenZ = 8, hubZ = 2, laneGap = 1.2;

    // 外周
    addWallSegment(0, lenZ,  halfW * 2, WALL_THICKNESS);   // 入口側
    addWallSegment(0, -lenZ, halfW * 2, WALL_THICKNESS);   // 奥側
    addWallSegment(-halfW, 0, WALL_THICKNESS, lenZ * 2);
    addWallSegment(halfW, 0,  WALL_THICKNESS, lenZ * 2);

    // 3レーンの仕切り壁(手前の「ひろば」部分(z > hubZ)は仕切らず、奥だけ3分割する)
    const dividerCenterZ = (hubZ - lenZ) / 2;
    const dividerLenZ    = hubZ + lenZ;
    addWallSegment(-laneGap, dividerCenterZ, WALL_THICKNESS, dividerLenZ);
    addWallSegment(laneGap,  dividerCenterZ, WALL_THICKNESS, dividerLenZ);

    // 左右レーンは行き止まり(z=-1で蓋をする)。中央レーンだけ奥の扉までつながる。
    const deadEndZ = -1;
    const capW = halfW - laneGap;
    addWallSegment(-(laneGap + capW / 2), deadEndZ, capW, WALL_THICKNESS); // 左レーンの蓋
    addWallSegment( (laneGap + capW / 2), deadEndZ, capW, WALL_THICKNESS); // 右レーンの蓋

    player.position.set(0, 0, lenZ - 1.3);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(0, 0, lenZ - 1.3 + 1.3 * (i + 1));
    });

    // 奥への扉(中央レーンの突き当たり。ここでようやくボスの間へ)
    spawnBossGate(0, -lenZ + 1.3, {
      kind: 'stairs',
      label: 'この先に ボスの気配がする…すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
      nextAction: () => setupStage12BossArena(),
    });

    // 探索の見返り: 左の行き止まりに回復スポットを置く(外れルートでも足を運ぶ価値を出す)
    spawnHealSpot(-(laneGap + capW / 2), deadEndZ + 1.2);

    // 正しい道(中央レーン)に沿って人魂を連ねて配置し、視覚的な手がかりにする
    for (let i = 0; i < 4; i++) {
      spawnStage12Wisp(0, hubZ - 1.5 - i * 2.3);
    }
    // ひろば・行き止まりの雰囲気づけ(木・岩・発光きのこ)
    // 2026/08/16 修正: 当初、行き止まりの蓋(deadEndZ=-1)より奥に置いてしまっていて
    // プレイヤーが絶対に到達できない位置だったため、実際に歩ける範囲に置き直した。
    [[-2.6, hubZ + 1.6], [2.6, hubZ + 1.4], [-3.3, 0.8], [3.3, 0.8]].forEach(([x, z]) => {
      const tree = buildEerieTree();
      tree.position.set(x, 0, z);
      tree.rotation.y = Math.random() * Math.PI * 2;
      const s = 0.8 + Math.random() * 0.4;
      tree.scale.set(s, s, s);
      scene.add(tree);
      stageDecorations.push(tree);
    });
    const rock = buildRockClusterProp(0x454f45);
    rock.position.set(2.6, 0, 1.3);
    scene.add(rock);
    stageDecorations.push(rock);
    const mush = buildGlowMushroomClusterProp(0x6fc8a0);
    mush.position.set(-3.5, 0, -0.5);
    scene.add(mush);
    stageDecorations.push(mush);

    if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined') {
      showDialogueOnce('stage12-room3-intro', [
        { name: '', text: '道が、三つに分かれている……' },
        { name: 'タケオ', text: '……あっちから、風というか……気配みたいなのが 流れてきてる気がする。' },
        { name: 'あなた', text: 'あの人魂が飛んでる方、だよね？ たどってみよう。' },
      ]);
    }
  });
}

/* ---------------------------------------------------------
   ボスの間(祭場)。2026/08/16: 専用ボス「マロンライダー」実装に伴い、
   仮ボスからの差し替えが完了(models-stage12.js参照)
--------------------------------------------------------- */
function setupStage12BossArena() {
  currentStageNo    = 12;
  currentMapMode    = 'bossArena';
  clearStage12PitfallTimer();
  stage12ActiveRoom = null;
  stage12BogZones = [];
  if (typeof playBgm === 'function') playBgm(getBossBgm(12));

  withSeededRandom(STAGE12_BOSS_SEED, () => {
    clearStageObjects();
    stage12Wisps = []; // 前の部屋の人魂参照をリセット
    setupMazeFloor();
    setEerieForestAtmosphere();
    scene.fog.far = 30; // 2026/10/23: 18→30(ボスの間も見通しを確保)
    wallMat.color.setHex(0x33442a);
    mazeFloorMat.color.setHex(0x1d2a10);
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

    // 2026/08/16 追加: 木だけの外周に、倒木・岩・人魂を足して、ラストバトルの祭場らしい
    // 密度と不穏さを底上げする(村・部屋1・部屋2と統一感を持たせる)。
    // 松明(半径8)・戦闘開始時のプレイヤー位置(z:7〜)とは距離を取って配置する。
    const bossAvoidPts = [{ x: 0, z: 7 }, { x: 0, z: -5 }];
    const bossTooClose = (x: number, z: number) => bossAvoidPts.some(p => Math.hypot(x - p.x, z - p.z) < 2.6)
      || Math.abs(Math.hypot(x, z) - 8) < 1.3; // 松明の輪(半径8)ともかぶらないようにする

    for (let i = 0; i < 5; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist  = 4 + Math.random() * (arenaHalf - 6);
      const x = Math.cos(angle) * dist, z = Math.sin(angle) * dist;
      if (bossTooClose(x, z)) continue;
      const log = buildFallenLogProp(0x2e2214, 0x2a4526);
      log.position.set(x, 0, z);
      log.rotation.y = Math.random() * Math.PI * 2;
      scene.add(log);
      stageDecorations.push(log);
    }
    for (let i = 0; i < 4; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist  = 3.5 + Math.random() * (arenaHalf - 5.5);
      const x = Math.cos(angle) * dist, z = Math.sin(angle) * dist;
      if (bossTooClose(x, z)) continue;
      const rock = buildRockClusterProp(0x3f453f);
      rock.position.set(x, 0, z);
      scene.add(rock);
      stageDecorations.push(rock);
    }
    // 祭場らしい静けさと不穏さを出す発光きのこ(松明の輪の外側、少なめに)
    [[6.5, 6.5], [-7, 6], [7, -6.5]].forEach(([x, z]) => {
      const mush = buildGlowMushroomClusterProp(0x5ab88a);
      mush.position.set(x, 0, z);
      scene.add(mush);
      stageDecorations.push(mush);
    });
    // 人魂を4体、祭場全体にゆったり漂わせる(道中より数を増やし、ラストバトルらしい緊張感を出す)
    spawnStage12Wisp(-5.5, -1.5);
    spawnStage12Wisp(5.2, -2.6);
    spawnStage12Wisp(-4.0, 4.8);
    spawnStage12Wisp(3.6, 3.2);

    player.position.set(0, 0, 7);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => m.position.set(0, 0, 7 + 1.3 * (i + 1)));

    spawnHealSpot(0, 4);
    spawnBoss(0, -5, STAGE12_BOSS_TYPE_IDX);
    // 2026/08/16 修正: 「森の奥ぬしが あらわれた！」だけの単発トーストだったのを、
    // stage12BossIntro(story.js)の会話につながる一言に寄せた(実際の会話自体は
    // battle-ui.js側のgetBossIntroLines()経由でボス戦突入時に自動再生される)。
    // ボス自体も「もりのぬし」の仮配置から、専用モンスター「マロンライダー」に差し替え済み。
    // 2026/09/10 追記: 差し替えられた「もりのぬし」はSTAGE_MOB_TYPE_IDX[12]の増援プールに
    // 残留し、「不気味な森の隠れた強敵」として正式に位置づけた。松明パズルの誤点灯ペナルティ
    // (spawnEnemy([0,6]))には含まれないが、バトル中の増援として低確率で姿を現す。
    showToast('マロンライダーが 森の奥で 待ちうけている……');
  });
}

// 2026/09/24 修正(バグ): island-stage.ts が window['setupStage'+no] で動的に関数を引くため、
// Stage1〜8と同様にここで明示的に公開する。
window.setupStage12 = setupStage12;
