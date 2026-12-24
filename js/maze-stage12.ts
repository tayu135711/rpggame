/* =========================================================
   maze-stage12.js — ステージ12: 不気味な森
   (2026/08/15 新規追加)
   依存: maze-render.js, maze-generate.js, config.js(STAGE12_*定数)

   ステージ1〜8・11のような「generateMaze()による自動生成迷路」ではなく、
   村→部屋1→部屋2→部屋3→部屋4→部屋5→部屋6→ボスの間、と手作業で配置した
   部屋を一直線につなぐ「ダンジョン」構成にしている(本人の要望による、迷路の使い回し脱却の第一弾)。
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
   部屋4「灯りの間・奥」(2026/12/03 追加): 松明6本のパズル(北→南西→東→西→南→北東)。
                       順番は入口の石板に彫ってあり、読み返せる。
   部屋5「落ち葉の回廊・奥」(2026/12/03 追加): 部屋2より幅広・長く、罠10個。
   部屋6「4つの分かれ道」(2026/12/03 追加): 4方向に分かれた道のうち、正しい道は
                       人魂の連なりで示される。外れの3本には宝箱・回復スポット・
                       敵が1つずつ置いてある。
========================================================= */

const STAGE12_VILLAGE_SEED = 1200100;
const STAGE12_ROOM1_SEED   = 1200200;
const STAGE12_ROOM2_SEED   = 1200300;
const STAGE12_ROOM3_SEED   = 1200350;
const STAGE12_ROOM4_SEED   = 1200450;
const STAGE12_ROOM5_SEED   = 1200500;
const STAGE12_ROOM6_SEED   = 1200550;
const STAGE12_BOSS_SEED    = 1200400;

/** 解いた部屋の記録('room1'〜'room6')。セーブに保存し、ロードで復元する
 * (openedChestIds / brokenCrackedWalls と同じ考え方)。部屋は一方通行で
 * ロード時は島に戻るため、部屋内の途中経過そのものはセーブしない。
 * ここに残すのは「どの部屋を解いたか」の記録(あとで見返す・数える用)。 */
let stage12SolvedRooms: Set<string> = new Set();
function stage12MarkRoomSolved(room: string): void {
  stage12SolvedRooms.add(room);
}

/** 追従モデルの初期位置を置く(2026/12/03 修正・第1周QA)。
 * プレイヤーの後ろ(南側)に 1.3 ずつ並べるが、南の壁の外に出ないよう
 * 壁の内側 0.9 の位置で止める。以前はパーティ3体(追従2体)のとき、
 * 2体目が南の壁の外(部屋1: z=11.6/壁11、部屋2: 11.3/壁10、部屋3・6: 9.3/壁8、
 * 部屋4: 11.6/壁11、部屋5: 13.3/壁12)に置かれ、壁を通り抜けて戻ってきていた。
 * 重なったぶんは歩き出せば追従で自然に離れる。 */
function stage12PlaceFollowers(playerZ: number, southWallZ: number): void {
  const limit = southWallZ - 0.9;
  fieldPartyModels.forEach((m: any, i: number) => {
    m.position.set(0, 0, Math.min(playerZ + 1.3 * (i + 1), limit));
  });
}

/** 松明パズルの順番判定（純粋関数）。order の next 番目と dir が合えば進む。
 * 戻り値: next=進んだあとの次インデックス、result は 'ok'(正解・まだ途中) /
 * 'solved'(全部正解) / 'wrong'(順番違い・最初からやり直し)。 */
function stage12CheckTorchOrder(order: string[], next: number, dir: string): { next: number; result: 'ok' | 'solved' | 'wrong' } {
  if (dir !== order[next]) return { next: 0, result: 'wrong' };
  const n = next + 1;
  if (n >= order.length) return { next: n, result: 'solved' };
  return { next: n, result: 'ok' };
}

/** 罠マスの当たり判定（純粋関数）。踏んでいる罠があればそれを返す。 */
function stage12FindPitfallTrap(traps: { x: number; z: number; r: number }[], x: number, z: number): { x: number; z: number; r: number } | null {
  for (const trap of traps) {
    if (Math.hypot(x - trap.x, z - trap.z) < trap.r) return trap;
  }
  return null;
}

/** 部屋6の正しい道を決める（純粋関数）。seed のハッシュで 0〜3 のレーン番号を返す。 */
function stage12Room6CorrectLaneFor(seed: number): number {
  let h = seed >>> 0;
  h = (h ^ 61) ^ (h >>> 16);
  h = (h + (h << 3)) >>> 0;
  h = h ^ (h >>> 4);
  h = Math.imul(h, 0x27d4eb2d) >>> 0;
  h = h ^ (h >>> 15);
  return (h >>> 0) % 4; // XORは符号付き32bitになるので、剰余の前に符号なしへ戻す
}

/** ステージ12内のどの部屋にいるか('room1'〜'room6'/null)。各部屋固有の毎フレーム処理のガードに使う */
let stage12ActiveRoom: string | null = null;

/** 現在の部屋に浮かんでいる人魂(will-o-wisp)一覧。main.js側のupdateWillOWisps()で毎フレーム漂わせる */
let stage12Wisps: any[] = [];

/**
 * 2026/12/24 修正(周O・ギミックの終わったあと): 部屋固有の毎フレーム処理は
 * stage12ActiveRoom だけで判定していたため、部屋の途中で島へ戻って別ステージへ
 * 移ると、見えない松明・石板・落とし穴が座標の重なる場所で反応し続けていた
 * (順番違いで敵まで湧く)。ステージ12の探索中だけに絞る(判定・順番は不変)。
 */
function stage12FieldActive(): boolean {
  return typeof currentStageNo !== 'undefined' && currentStageNo === 12
    && typeof currentMapMode !== 'undefined' && currentMapMode === 'stage';
}
let stage12BogZones: any[] = [];
let stage12BogHintUntil = 0;

// 2026/12/14追加(最終点検): 実ブラウザ監査から部屋の状態を読むための読み取り専用窓口。
(window as any).getStage12Debug = () => ({
  room: stage12ActiveRoom,
  torches: (typeof stage12Torches !== 'undefined' ? stage12Torches : []).map((t) => ({
    dir: t.dir, lit: !!t.lit, x: t.mesh.position.x, z: t.mesh.position.z,
    flame: !!(t.mesh.userData.flameOuter && t.mesh.userData.flameOuter.visible),
    light: t.mesh.userData.light ? t.mesh.userData.light.intensity : null,
  })),
  room4Torches: (typeof stage12Room4Torches !== 'undefined' ? stage12Room4Torches : []).map((t) => ({
    dir: t.dir, lit: !!t.lit, x: t.mesh.position.x, z: t.mesh.position.z,
    flame: !!(t.mesh.userData.flameOuter && t.mesh.userData.flameOuter.visible),
    light: t.mesh.userData.light ? t.mesh.userData.light.intensity : null,
  })),
  wisps: stage12Wisps.map((w) => ({ x: w.position.x, z: w.position.z })),
  bogZones: stage12BogZones.map((b) => ({ x: b.x, z: b.z, r: b.r })),
  correctLane: typeof stage12Room6CorrectLane !== 'undefined' ? stage12Room6CorrectLane : null,
});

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
    // 2026/12/04 追加(ec): 再会の会話中、木々のすきまに寄生虫の姿を出す
    // (「なにかの視線を感じる」の正体)。既に見た会話では出ない(モジュール側で判定)。
    if (typeof window.beginStage12ParasiteScene === 'function') window.beginStage12ParasiteScene();
    showDialogueOnce('stage12-intro', STORY.stage12TakeoReunion, () => {
      if (typeof window.endStage12ParasiteScene === 'function') window.endStage12ParasiteScene();
    });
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
  N: { x:  0, z: -8.2 }, // 北側は奥の扉(階段)の手前に置く(階段に埋まらない位置)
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
    stage12PlaceFollowers(half - 2, half);

    // 2026/12/03 追加(de): 仲良し2人組(ぶどう妖精トリオ＋抹茶ロール)を部屋1の隅に置く
    if (typeof spawnFriendlyPairAt === 'function') spawnFriendlyPairAt(12, 0, -7.5, -7.5);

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

    // 2026/12/03 追加(dm): 隠し部屋。東の壁(11, 8)の1マス分をひび割れた壁に置き換える。
    // 部屋は壁の東側（中心 (15, 8)）。置き換える壁全体は中心 (11, 0)・長さ22（部屋1 half=11 の2倍）。
    // 東の松明は (9, 0) で、壁の位置 (11, 8) からは離れているのでパズルの邪魔にならない。
    if (typeof spawnHiddenRoomAtWall === 'function') spawnHiddenRoomAtWall(12, 0, 11, 8, 'z', 'E', 15, 8, { cx: 11, cz: 0, length: 22 });

    // 2026/12/05 追加(敵カーブ監査): ステージ12は通常スポーンが部屋6の1体だけで、
    // 1周の経験値収入がレベル上げ必要量の2%ほどしかない「谷」だった。
    // 各部屋に雑魚を2体ずつ(計12体)置く。種族は STAGE_MOB_TYPE_IDX[12] から選ばれる。
    // 松明(東西南北)・仲良し2人組・隠し部屋の壁とは距離を取って配置した。
    spawnEnemy(-6.5, 5.5, STAGE_MOB_TYPE_IDX[12]);
    spawnEnemy(6.5, -5.5, STAGE_MOB_TYPE_IDX[12]);

    if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined') {
      showDialogueOnce('stage12-room1-intro', [
        { name: '', text: '壁に、古い文字が彫られている……' },
        { name: '', text: '「灯りは、東・南・西・北の順にともすべし」' },
        ...STORY.stage12Room1TakeoUnease,
      ]);
    }
  });
}

/**
 * パズル松明の点火・消灯フェード (2026/12/16 モーション点検ループ11)。
 * lit 判定は即時確定し、炎と光量だけ約0.4秒で寄せる
 * (applyTorchFlicker が flameFade01 を掛ける)。
 */
function stage12SetTorchFadeTarget(torch: { mesh: any; lit: boolean }, lit: boolean): void {
  const u = torch.mesh.userData;
  if (typeof u.flameFade01 !== 'number') u.flameFade01 = lit ? 0 : 1;
  u.flameFadeTarget01 = lit ? 1 : 0;
  if (lit) {
    if (u.flameOuter) u.flameOuter.visible = true;
    if (u.flameInner) u.flameInner.visible = true;
  }
}
let stage12TorchFadeLastEnvSec: number | null = null;
function stage12TorchFadeDt(): number {
  const envSec = (typeof (window as any).fieldEnvTimeSec === 'function')
    ? (window as any).fieldEnvTimeSec() : performance.now() / 1000;
  const dt = stage12TorchFadeLastEnvSec === null
    ? 0.016 : Math.max(0, Math.min(0.1, envSec - stage12TorchFadeLastEnvSec));
  stage12TorchFadeLastEnvSec = envSec;
  return dt;
}
function stage12UpdateTorchFades(
  torches: Array<{ mesh: any; lit: boolean }>, dt: number,
): void {
  for (const torch of torches) {
    const u = torch.mesh.userData;
    if (typeof u.flameFade01 !== 'number') u.flameFade01 = torch.lit ? 1 : 0;
    const target = typeof u.flameFadeTarget01 === 'number'
      ? u.flameFadeTarget01 : (torch.lit ? 1 : 0);
    const step = Math.max(0, dt) / 0.4;
    const cur = u.flameFade01;
    u.flameFade01 = target > cur ? Math.min(target, cur + step) : Math.max(target, cur - step);
    if (u.flameFade01 <= 0) {
      if (u.flameOuter) u.flameOuter.visible = false;
      if (u.flameInner) u.flameInner.visible = false;
      if (u.light) u.light.intensity = 0;
      continue;
    }
    u.baseLightIntensity = 1.1;
    if (typeof (window as any).applyTorchFlicker === 'function') {
      (window as any).applyTorchFlicker(torch.mesh);
    }
  }
}

/** 松明1本を灯す/やり直しにする処理 */
function stage12LightTorch(torch: { mesh: any; dir: string; lit: boolean }) {
  const expectedDir = STAGE12_TORCH_ORDER[stage12NextTorch];
  torch.lit = true;
  stage12SetTorchFadeTarget(torch, true);
  if (typeof SFX !== 'undefined' && SFX.cursor) SFX.cursor();

  if (torch.dir === expectedDir) {
    stage12NextTorch++;
    if (stage12NextTorch >= STAGE12_TORCH_ORDER.length) {
      // 4本すべて正しい順番で点灯 → 奥への扉(ゲート)が出現する
      stage12Room1GateOpen = true;
      stage12MarkRoomSolved('room1');
      showToast('灯りが 呼応するように輝き……奥への扉が現れた！');
      // 2026/12/12 修正(実機報告: 階段の上まで来ても進めない): ゲートが北壁(z=-11)まで
      // 0.8しかなく、上段判定(中心から北0.2以上)に届く前に壁で止まっていた。
      // 他の部屋と同じく壁から1.6離し、上段に立てる踊り場を確保する。
      spawnBossGate(0, -9.4, {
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
      stage12SetTorchFadeTarget(t, false);
    });
    showToast('とたんに 灯りが かき消え……なにかが 目を覚ました！');
    // 目覚めた敵は土煙とともにせり上がる(位置・数・数値は不変)
    const awakenedA = spawnEnemy(-2, 0, [0, 6]);
    const awakenedB = spawnEnemy(2, 0, [0, 6]);
    if (typeof (window as any).beginEnemySpawnRise === 'function') {
      (window as any).beginEnemySpawnRise(awakenedA);
      (window as any).beginEnemySpawnRise(awakenedB);
    }
  }
}

/** 部屋1の松明インタラクション判定(毎フレーム呼び出す) */
function updateStage12TorchPuzzle() {
  if (!stage12FieldActive() || stage12ActiveRoom !== 'room1' || !stage12Torches.length) return;
  // 点火中のちらつきと点火・消灯フェード(基準光量は点火時の1.1)
  stage12UpdateTorchFades(stage12Torches, stage12TorchFadeDt());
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
      showToast(`${interactPressLabel()} 松明に火をともす`);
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
let stage12PitfallFall: { t: number; startY: number; entranceX: number; entranceZ: number } | null = null;

function clearStage12PitfallTimer(): void {
  if (stage12PitfallTimer !== null) {
    clearInterval(stage12PitfallTimer);
    stage12PitfallTimer = null;
  }
  stage12PitfallActive = false;
  stage12PitfallFall = null;
  (window as any).surprisePitfallFalling = false;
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
    stage12BogZones = []; // 2026/12/14修正(最終点検): 再セットアップで沼地が重複しないよう他部屋と同様にリセット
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
    stage12PlaceFollowers(stage12Room2EntranceZ, lenZ);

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

    // 2026/12/05 追加(敵カーブ監査): 部屋1と同じ理由で、回廊にも雑魚を2体置く
    // (罠マス・沼地とは重ならない位置)。
    spawnEnemy(0.3, 3.4, STAGE_MOB_TYPE_IDX[12]);
    spawnEnemy(-0.3, -2.2, STAGE_MOB_TYPE_IDX[12]);

    // 奥への扉(いつでも近づけば挑める。落とし穴自体が本ステージの難所)
    // 2026/08/16 修正: 「すぐボスにたどり着けてしまう」との指摘を受け、直接ボスの間へは
    // つながず、間に部屋3「分かれ道の森」を挟むようにした。
    spawnBossGate(0, -lenZ + 1.3, {
      kind: 'stairs',
      label: 'まだ奥が あるようだ……すすみますか？',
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
  if (!stage12FieldActive() || !stage12BogZones.length) return 1;
  const inBog = stage12BogZones.some(b => Math.hypot(player.position.x - b.x, player.position.z - b.z) < b.r);
  if (inBog && performance.now() > stage12BogHintUntil) {
    stage12BogHintUntil = performance.now() + 2500;
    showToast('ぬかるみ。移動が遅くなる');
  }
  return inBog ? 0.42 : 1;
}

function updateStage12BogAnimations(dt = 0.016) {
  void dt;
  if (!stage12FieldActive()) return; // 別場面で破棄済みの沼地を書き続けない
  // 環境時計基準(会話・メニュー・戦闘復帰時に泡の位相が跳ばない)
  const envSec = (typeof (window as any).fieldEnvTimeSec === 'function')
    ? (window as any).fieldEnvTimeSec() : performance.now() / 1000;
  stage12BogZones.forEach((bog, index) => {
    const bubbles = bog.mesh?.userData?.bogBubbles || [];
    bubbles.forEach((bubble: any, i: number) => {
      bubble.position.y = 0.16 + Math.sin(envSec * 2 + i * 1.7 + index) * 0.025;
      bubble.material.opacity = 0.45 + (Math.sin(envSec * 3 + i) + 1) * 0.15;
    });
  });
}

/** 落とし穴の落下演出＋入口への押し戻し（部屋2・部屋5共通）。 */
function stage12TriggerPitfallFall(entranceX: number, entranceZ: number): void {
  stage12PitfallActive = true;
  (window as any).surprisePitfallFalling = true; // 落下中は移動ロック+エンカウント抑止
  showToast('足元が崩れた');
  if (typeof SFX !== 'undefined' && SFX.hit) SFX.hit();
  // 実時間タイマーだと会話・戦闘で止まっている間も落下が進み、階段高さと
  // 取り合っていた。フィールドdtで進める(240msで0.48沈む従来の長さ)
  stage12PitfallFall = { t: 0, startY: player.position.y, entranceX, entranceZ };
}

/** 部屋2の罠マス判定(毎フレーム呼び出す)。踏むと入口まで押し戻される */
function updateStage12Pitfall(dt = 0.016) {
  // 2026/12/24 修正(周O): 落下の途中で場面が変わったら、別場面で落下を
  // 続けてステージ12の入口へ跳ばない。沈んだ高さも戻す。
  if (!stage12FieldActive()) {
    if (stage12PitfallFall) {
      clearStage12PitfallTimer();
      if (typeof player !== 'undefined' && player && player.position.y < 0) player.position.y = 0;
    }
    return;
  }
  if (stage12PitfallFall) {
    stage12PitfallFall.t += Math.max(0, dt) / 0.24;
    const fall = stage12PitfallFall;
    player.position.y = fall.startY - pitfallFallEase01(fall.t) * 0.48;
    if (fall.t >= 1) {
      const ex = fall.entranceX, ez = fall.entranceZ;
      clearStage12PitfallTimer();
      player.position.set(ex, 0, ez);
      if (typeof (window as any).snapFieldFollowersBehindPlayer === 'function') (window as any).snapFieldFollowersBehindPlayer();
    }
    return;
  }
  if (stage12ActiveRoom !== 'room2' || stage12PitfallActive) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (battleState) return;

  if (stage12FindPitfallTrap(STAGE12_PITFALL_TRAPS, player.position.x, player.position.z)) {
    stage12TriggerPitfallFall(stage12Room2EntranceX, stage12Room2EntranceZ);
  }
}

/** 部屋5の罠マス判定(毎フレーム呼び出す)。部屋2と同じ仕組み（罠の配置と入口が違うだけ） */
function updateStage12Room5Pitfall(dt = 0.016) {
  if (!stage12FieldActive()) { updateStage12Pitfall(dt); return; }
  if (stage12PitfallFall) { updateStage12Pitfall(dt); return; }
  if (stage12ActiveRoom !== 'room5' || stage12PitfallActive) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (battleState) return;

  if (stage12FindPitfallTrap(STAGE12_PITFALL_TRAPS_ROOM5, player.position.x, player.position.z)) {
    stage12TriggerPitfallFall(stage12Room5EntranceX, stage12Room5EntranceZ);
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
  stage12MarkRoomSolved('room2');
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
    stage12PlaceFollowers(lenZ - 1.3, lenZ);

    // 奥への扉(中央レーンの突き当たり。2026/12/03 変更: ここから先は部屋4へ。
    // 以前は直接ボスの間へつながっていた)
    spawnBossGate(0, -lenZ + 1.3, {
      kind: 'stairs',
      label: 'まだ奥が あるようだ……すすみますか？',
      desc:  'この先に入ると、この部屋へは もどれません',
      nextAction: () => setupStage12Room4(),
    });

    // 探索の見返り: 左の行き止まりに回復スポットを置く(外れルートでも足を運ぶ価値を出す)
    spawnHealSpot(-(laneGap + capW / 2), deadEndZ + 1.2);

    // 2026/12/05 追加(敵カーブ監査): 部屋1と同じ理由で雑魚を2体置く
    // (中央レーンの途中と、右の行き止まり)。
    spawnEnemy(0, -3.0, STAGE_MOB_TYPE_IDX[12]);
    spawnEnemy(2.7, -0.5, STAGE_MOB_TYPE_IDX[12]);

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
        { name: 'タケオ', voice: 'takeo_123', text: '……あっちから、風というか……気配みたいなのが 流れてきてる気がする。' },
        { name: 'あなた', text: 'あの火の玉が飛んでる方、だよね？ たどってみよう。' },
      ]);
    }
  });
}

/* ---------------------------------------------------------
   部屋4: 灯りの間・奥 (松明6本のパズル。2026/12/03 追加(dp))
   部屋1と同じ仕組みで、順番と本数が違う。順番は壁の古い文字に彫ってあり、
   入口の石板に近づいてZを押すといつでも読み返せる(6本ぶん覚えるのは
   大変なので、覚え直せる場所を用意して難しすぎないようにした)。
   正しい順番: 北→南西→東→西→南→北東 (STAGE12_TORCH_ORDER_ROOM4)
--------------------------------------------------------- */
const STAGE12_TORCH_POS_ROOM4 = {
  N:  { x: 0,    z: -8.2 }, // 部屋1と同じく階段の手前(埋まらない位置)
  NE: { x: 6.4,  z: -6.4 },
  E:  { x: 9,    z: 0 },
  W:  { x: -9,   z: 0 },
  S:  { x: 0,    z: 9 },
  SW: { x: -6.4, z: 6.4 },
};
const STAGE12_ROOM4_INSCRIPTION_POS = { x: 3.4, z: 8.0 };
const STAGE12_ROOM4_ORDER_LINES = [
  { name: '', text: '石板に、古い文字が彫られている……' },
  { name: '', text: '「灯りは、北・南西・東・西・南・北東の順にともすべし」' },
];

let stage12Room4Torches: { mesh: any; dir: string; lit: boolean }[] = [];
let stage12Room4NextTorch = 0;
let stage12Room4GateOpen = false;
let stage12Room4HintUntil = 0;
let stage12Room4InteractUntil = 0;
let stage12Room4InscriptionUntil = 0;

function setupStage12Room4() {
  currentStageNo   = 12;
  currentMapMode   = 'stage';
  stage12ActiveRoom = 'room4';
  clearStage12PitfallTimer();
  stage12MarkRoomSolved('room3');
  if (typeof playBgm === 'function') playBgm(getStageBgm(12));

  withSeededRandom(STAGE12_ROOM4_SEED, () => {
    clearStageObjects();
    stage12Wisps = [];
    stage12BogZones = [];
    setupMazeFloor();
    setEerieForestAtmosphere();
    wallMat.color.setHex(0x42533a);
    mazeFloorMat.color.setHex(0x25341b);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    const half = 11;
    addWallSegment(0, -half, half * 2, WALL_THICKNESS);
    addWallSegment(0, half,  half * 2, WALL_THICKNESS);
    addWallSegment(-half, 0, WALL_THICKNESS, half * 2);
    addWallSegment(half, 0,  WALL_THICKNESS, half * 2);

    player.position.set(0, 0, half - 2);
    player.rotation.y = Math.PI;
    stage12PlaceFollowers(half - 2, half);

    // 松明6本を東西南北＋北東・南西に設置(初期状態は消灯)
    stage12Room4Torches = [];
    stage12Room4NextTorch = 0;
    stage12Room4GateOpen = false;
    (['N', 'NE', 'E', 'W', 'S', 'SW'] as const).forEach(dir => {
      const pos = STAGE12_TORCH_POS_ROOM4[dir];
      const mesh = buildTorch();
      mesh.userData.flameOuter.visible = false;
      mesh.userData.flameInner.visible = false;
      mesh.userData.light.intensity = 0;
      mesh.position.set(pos.x, 0, pos.z);
      scene.add(mesh);
      stageDecorations.push(mesh);
      stage12Room4Torches.push({ mesh, dir, lit: false });
    });

    // 部屋を照らす通常の松明(演出用、パズルには関係ない)
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + Math.PI / 6;
      spawnTorch(Math.cos(angle) * half * 0.55, Math.sin(angle) * half * 0.55);
    }

    // 入口の石板(古い文字)。近づいてZで順番を読み返せる。
    // 南の松明(0, 9)とは 3.5 以上離して、調べる対象がかぶらないようにした。
    const tablet = buildSignboard('古い文字', '#d8cbb0');
    tablet.position.set(STAGE12_ROOM4_INSCRIPTION_POS.x, 1.0, STAGE12_ROOM4_INSCRIPTION_POS.z);
    scene.add(tablet);
    stageDecorations.push(tablet);
    const tabletBase = buildRockClusterProp(0x454f45);
    tabletBase.scale.set(0.5, 0.5, 0.5);
    tabletBase.position.set(STAGE12_ROOM4_INSCRIPTION_POS.x, 0, STAGE12_ROOM4_INSCRIPTION_POS.z + 0.3);
    scene.add(tabletBase);
    stageDecorations.push(tabletBase);

    // 壁際に木を点在させる(松明6本・石板・奥の扉の位置とかぶらないよう外周寄りに限定)
    const room4AvoidPts = [
      ...Object.values(STAGE12_TORCH_POS_ROOM4),
      { x: 0, z: -(half - 1.5) },
      { x: STAGE12_ROOM4_INSCRIPTION_POS.x, z: STAGE12_ROOM4_INSCRIPTION_POS.z },
    ];
    const room4TooClose = (x: number, z: number) => room4AvoidPts.some(p => Math.hypot(x - p.x, z - p.z) < 1.9);
    for (let i = 0; i < 10; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist  = half - 1.2 - Math.random() * 1.6;
      const tx = Math.cos(angle) * dist, tz = Math.sin(angle) * dist;
      if (Math.hypot(tx, tz - (-half + 1.5)) < 2.2) continue;
      if (room4TooClose(tx, tz)) continue;
      const tree = buildEerieTree();
      tree.rotation.y = Math.random() * Math.PI * 2;
      const s = 0.8 + Math.random() * 0.4;
      tree.scale.set(s, s, s);
      tree.position.set(tx, 0, tz);
      scene.add(tree);
      stageDecorations.push(tree);
    }
    for (let i = 0; i < 5; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist  = 3.2 + Math.random() * 4.4;
      const x = Math.cos(angle) * dist, z = Math.sin(angle) * dist;
      if (room4TooClose(x, z)) continue;
      const log = buildFallenLogProp(0x342718, 0x2e4a2a);
      log.position.set(x, 0, z);
      log.rotation.y = Math.random() * Math.PI * 2;
      scene.add(log);
      stageDecorations.push(log);
    }
    [[-half + 1.6, half - 1.6], [half - 1.8, -half + 1.8]].forEach(([x, z]) => {
      const mush = buildGlowMushroomClusterProp(0x7fd8c0);
      mush.position.set(x, 0, z);
      scene.add(mush);
      stageDecorations.push(mush);
    });
    spawnStage12Wisp(-half + 2.0, -half + 2.4);
    spawnStage12Wisp(half - 2.2, half - 2.0);
    spawnStage12Wisp(-half + 2.4, half - 2.6);

    // 2026/12/05 追加(敵カーブ監査): 部屋1と同じ理由で雑魚を2体置く
    // (松明6本・石板とは距離を取った位置)。
    spawnEnemy(3.2, -3.2, STAGE_MOB_TYPE_IDX[12]);
    spawnEnemy(-3.2, 3.2, STAGE_MOB_TYPE_IDX[12]);

    if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined') {
      showDialogueOnce('stage12-room4-intro', [
        ...STAGE12_ROOM4_ORDER_LINES,
        { name: 'タケオ', voice: 'takeo_124', text: '6本か……順番、覚えられるかな。入口の石板に書いてあったから、忘れたら読み返そう。' },
      ]);
    }
  });
}

/** 部屋4の松明1本を灯す/やり直しにする処理（部屋1の stage12LightTorch と同じ流れ） */
function stage12LightTorchRoom4(torch: { mesh: any; dir: string; lit: boolean }) {
  torch.lit = true;
  stage12SetTorchFadeTarget(torch, true);
  if (typeof SFX !== 'undefined' && SFX.cursor) SFX.cursor();

  const checked = stage12CheckTorchOrder(STAGE12_TORCH_ORDER_ROOM4, stage12Room4NextTorch, torch.dir);
  stage12Room4NextTorch = checked.next;
  if (checked.result === 'solved') {
    // 6本すべて正しい順番で点灯 → 奥への扉(ゲート)が出現する
    stage12Room4GateOpen = true;
    stage12MarkRoomSolved('room4');
    showToast('灯りが 呼応するように輝き……奥への扉が現れた！');
    // 2026/12/12 修正(実機報告: 階段の上まで来ても進めない): ゲートが北壁(z=-11)まで
      // 0.8しかなく、上段判定(中心から北0.2以上)に届く前に壁で止まっていた。
      // 他の部屋と同じく壁から1.6離し、上段に立てる踊り場を確保する。
      spawnBossGate(0, -9.4, {
      kind: 'stairs',
      label: '奥へ すすみますか？',
      desc:  'ここから先は、この部屋へは戻れません',
      nextAction: () => setupStage12Room5(),
    });
  } else if (checked.result === 'ok') {
    showToast('灯りが ともった……つぎは？');
  } else {
    // 順番違い → 全消灯してやり直し、ばけものが目を覚ます
    stage12Room4NextTorch = 0;
    stage12Room4Torches.forEach(t => {
      t.lit = false;
      stage12SetTorchFadeTarget(t, false);
    });
    showToast('とたんに 灯りが かき消え……なにかが 目を覚ました！');
    // 目覚めた敵は土煙とともにせり上がる(位置・数・数値は不変)
    const awakenedA = spawnEnemy(-2, 0, [0, 6]);
    const awakenedB = spawnEnemy(2, 0, [0, 6]);
    if (typeof (window as any).beginEnemySpawnRise === 'function') {
      (window as any).beginEnemySpawnRise(awakenedA);
      (window as any).beginEnemySpawnRise(awakenedB);
    }
  }
}

/** 部屋4の松明インタラクション判定(毎フレーム呼び出す。main.ts から呼ばれる) */
function updateStage12Room4TorchPuzzle() {
  if (!stage12FieldActive() || stage12ActiveRoom !== 'room4' || !stage12Room4Torches.length) return;
  // 点火中のちらつきと点火・消灯フェード(部屋1と同じ。基準光量1.1)
  stage12UpdateTorchFades(stage12Room4Torches, stage12TorchFadeDt());
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (battleState) return;

  // 入口の石板: 近づいてZで順番を読み返せる
  const insDist = Math.hypot(player.position.x - STAGE12_ROOM4_INSCRIPTION_POS.x, player.position.z - STAGE12_ROOM4_INSCRIPTION_POS.z);
  if (insDist < STAGE12_TORCH_TRIGGER_DIST) {
    if ((keys['z'] || keys['enter']) && performance.now() > stage12Room4InscriptionUntil) {
      stage12Room4InscriptionUntil = performance.now() + 900;
      if (typeof showDialogue === 'function') showDialogue(STAGE12_ROOM4_ORDER_LINES);
      return;
    }
    if (performance.now() > stage12Room4HintUntil) {
      stage12Room4HintUntil = performance.now() + 2200;
      showToast(`${interactPressLabel()} 石板を読む`);
    }
  }

  for (const torch of stage12Room4Torches) {
    if (torch.lit) continue;
    const dist = Math.hypot(player.position.x - torch.mesh.position.x, player.position.z - torch.mesh.position.z);
    if (dist > STAGE12_TORCH_TRIGGER_DIST) continue;
    if ((keys['z'] || keys['enter']) && performance.now() > stage12Room4InteractUntil) {
      stage12Room4InteractUntil = performance.now() + 900;
      stage12LightTorchRoom4(torch);
      return;
    }
    if (performance.now() > stage12Room4HintUntil) {
      stage12Room4HintUntil = performance.now() + 2200;
      showToast(`${interactPressLabel()} 松明に火をともす`);
    }
  }
}

/* ---------------------------------------------------------
   部屋5: 落ち葉の回廊・奥 (崩れる床・幅広。2026/12/03 追加(dp))
   部屋2と同じ仕組みで、幅広(halfW 3.5)・長く(lenZ 12)・罠10個。
   罠の配置は STAGE12_PITFALL_TRAPS_ROOM5。
--------------------------------------------------------- */
let stage12Room5EntranceX = 0;
let stage12Room5EntranceZ = 0;

function setupStage12Room5() {
  currentStageNo   = 12;
  currentMapMode   = 'stage';
  stage12ActiveRoom = 'room5';
  clearStage12PitfallTimer();
  if (typeof playBgm === 'function') playBgm(getStageBgm(12));

  withSeededRandom(STAGE12_ROOM5_SEED, () => {
    clearStageObjects();
    stage12Wisps = [];
    stage12BogZones = [];
    setupMazeFloor();
    setEerieForestAtmosphere();
    wallMat.color.setHex(0x3b4a30);
    mazeFloorMat.color.setHex(0x212e17);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    const halfW = 3.5, lenZ = 12;
    addWallSegment(0, lenZ,  halfW * 2, WALL_THICKNESS);   // 手前(入口側)の壁
    addWallSegment(0, -lenZ, halfW * 2, WALL_THICKNESS);   // 奥(出口側)の壁
    addWallSegment(-halfW, 0, WALL_THICKNESS, lenZ * 2);
    addWallSegment(halfW, 0,  WALL_THICKNESS, lenZ * 2);

    stage12Room5EntranceX = 0;
    stage12Room5EntranceZ = lenZ - 1.3;
    player.position.set(stage12Room5EntranceX, 0, stage12Room5EntranceZ);
    player.rotation.y = Math.PI;
    stage12PlaceFollowers(stage12Room5EntranceZ, lenZ);

    // 落ち葉だまり(罠マスの上にだけ、少し色の違う枯れ葉を敷いて手がかりにする)
    STAGE12_PITFALL_TRAPS_ROOM5.forEach(trap => {
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x5a4a20, flatShading: true, roughness: 1 });
      const leaf = new THREE.Mesh(new THREE.CircleGeometry(trap.r, 10), leafMat);
      leaf.rotation.x = -Math.PI / 2;
      leaf.position.set(trap.x, 0.015, trap.z);
      scene.add(leaf);
      stageDecorations.push(leaf);
    });

    // 奥への扉
    spawnBossGate(0, -lenZ + 1.3, {
      kind: 'stairs',
      label: 'まだ奥が あるようだ……すすみますか？',
      desc:  'この先に入ると、この部屋へは もどれません',
      nextAction: () => setupStage12Room6(),
    });

    // 慎重に進んだ見返り: 出口の近くに宝箱を1つ
    spawnChest(2.8, -10.5, false, 'stage12-room5-chest');

    // 2026/12/05 追加(敵カーブ監査): 部屋1と同じ理由で、回廊・奥にも雑魚を2体置く
    // (罠マスとは重ならない位置)。
    spawnEnemy(1.5, 6.2, STAGE_MOB_TYPE_IDX[12]);
    spawnEnemy(-1.5, -4.6, STAGE_MOB_TYPE_IDX[12]);

    // 通路の両脇に木を並べて、細い一本道を「森の中の回廊」らしく見せる
    for (let side of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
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

    // 壁際の根元に小さな発光きのこを点在させる
    for (let side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const mush = buildGlowMushroomClusterProp(0x6fc8a0);
        mush.scale.set(0.7, 0.7, 0.7);
        mush.position.set(side * (halfW - 0.22), 0, lenZ - 3.4 - i * 4.6);
        scene.add(mush);
        stageDecorations.push(mush);
      }
    }

    // 人魂を通路に6体、奥へ向かうほど数が増えるイメージで縦に配置
    spawnStage12Wisp(0.9, lenZ - 4.4);
    spawnStage12Wisp(-0.8, lenZ - 8.0);
    spawnStage12Wisp(0.6, 0.2);
    spawnStage12Wisp(-0.7, -lenZ + 6.6);
    spawnStage12Wisp(0.5, -lenZ + 3.0);
    spawnStage12Wisp(-0.9, -lenZ + 1.8);

    if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined') {
      showDialogueOnce('stage12-room5-intro', [
        { name: '', text: 'また、落ち葉の回廊だ……こっちは幅が広くて、罠も多い。' },
        { name: 'タケオ', voice: 'takeo_125', text: '落ち葉の色が ちょっと違うところは、気をつけた方がいいかも。' },
      ]);
    }
  });
}

/* ---------------------------------------------------------
   部屋6: 4つの分かれ道 (2026/12/03 追加(dp))
   config.ts の設計メモどおり「4つの分かれ道」。南のひろばから北へ4本の
   道が分かれ、正しいのは1本だけ。人魂の連なりが正しい道を示す
   (部屋3と同じ考え方)。残りの3本は行き止まりだが、宝箱・回復スポット・
   敵が1つずつ置いてあり、足を運ぶ価値がある。
   正しい道は STAGE12_ROOM6_SEED のハッシュで決まる（決定的）。
   毎フレーム処理は要らない(扉はボスゲートの仕組みで開く)ので、
   updateStage12Room6* は作らない。
   2026/12/13 追加(実機指摘「見えない扉みたいにしてもいいかも」):
   回復スポットの行き止まりの蓋壁はひび割れた壁になっていて、壊すと
   向こう側（仕切り壁と外周で囲まれた帯）が金の宝箱（★4上限）の
   隠し部屋になる。手がかりは隠し部屋共通の3段階（音→ひび→Zで壊す）。
   進行には必須ではない任意の隠し要素。
--------------------------------------------------------- */
const STAGE12_ROOM6_LANES = [-3.15, -1.05, 1.05, 3.15];
let stage12Room6CorrectLane = 0;

function setupStage12Room6() {
  currentStageNo   = 12;
  currentMapMode   = 'stage';
  stage12ActiveRoom = 'room6';
  clearStage12PitfallTimer();
  stage12MarkRoomSolved('room5');
  if (typeof playBgm === 'function') playBgm(getStageBgm(12));

  withSeededRandom(STAGE12_ROOM6_SEED, () => {
    clearStageObjects();
    stage12Wisps = [];
    stage12BogZones = [];
    setupMazeFloor();
    setEerieForestAtmosphere();
    wallMat.color.setHex(0x384a2e);
    mazeFloorMat.color.setHex(0x1f2b15);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    const halfW = 4.2, lenZ = 8, hubZ = 2;

    // 外周
    addWallSegment(0, lenZ,  halfW * 2, WALL_THICKNESS);   // 入口側
    addWallSegment(0, -lenZ, halfW * 2, WALL_THICKNESS);   // 奥側
    addWallSegment(-halfW, 0, WALL_THICKNESS, lenZ * 2);
    addWallSegment(halfW, 0,  WALL_THICKNESS, lenZ * 2);

    // 4レーンの仕切り壁(手前の「ひろば」部分(z > hubZ)は仕切らず、奥だけ4分割する)
    const dividerCenterZ = (hubZ - lenZ) / 2;
    const dividerLenZ    = hubZ + lenZ;
    [-2.1, 0, 2.1].forEach(x => {
      addWallSegment(x, dividerCenterZ, WALL_THICKNESS, dividerLenZ);
    });

    // 正しい道を決める(決定的)
    stage12Room6CorrectLane = stage12Room6CorrectLaneFor(STAGE12_ROOM6_SEED);
    const correctX = STAGE12_ROOM6_LANES[stage12Room6CorrectLane] as number;

    // 外れの3レーンは行き止まり(z=-1で蓋をする)
    const deadEndZ = -1;
    const wrongLanes = STAGE12_ROOM6_LANES.map((x, i) => ({ x, i })).filter(l => l.i !== stage12Room6CorrectLane);
    // 外れルートの見返りはレーンの並び順に宝箱・回復スポット・敵。
    // 回復スポットのレーンの蓋だけ、隠し扉（ひび割れた壁）にする。
    const wrongRewards = ['chest', 'heal', 'enemy'] as const;
    const healLane = wrongLanes[wrongRewards.indexOf('heal')];
    wrongLanes.forEach(l => {
      if (healLane && l.x === healLane.x) return; // 隠し扉として後で置き換える
      addWallSegment(l.x, deadEndZ, 2.1, WALL_THICKNESS);
    });
    if (healLane) {
      // 蓋壁を一度建ててから、隠し扉の仕組みでひび割れた壁に置き換える。
      // 向こう側は仕切り壁と外周で囲まれた帯で、そのまま隠し部屋になる。
      addWallSegment(healLane.x, deadEndZ, 2.1, WALL_THICKNESS);
      if (typeof spawnHiddenRoomCustom === 'function') {
        spawnHiddenRoomCustom({
          id: 'hidden-12-room6',
          stageNo: 12,
          floorIdx: 0,
          kind: 'chest',
          condition: 'direct',
          wallX: healLane.x,
          wallZ: deadEndZ,
          axis: 'x',
          dir: 'N',
          roomX: healLane.x,
          roomZ: -6.4,
          existingWall: { cx: healLane.x, cz: deadEndZ, length: 2.1 },
        });
      }
      // 隠し部屋の中の雰囲気づけ（発光きのこと人魂。壁越しに光が見えるのも手がかりになる）
      [[healLane.x - 0.75, -3.4], [healLane.x + 0.75, -5.2]].forEach(([x, z]) => {
        const hiddenMush = buildGlowMushroomClusterProp(0x6fc8a0);
        hiddenMush.scale.set(0.8, 0.8, 0.8);
        hiddenMush.position.set(x, 0, z);
        scene.add(hiddenMush);
        stageDecorations.push(hiddenMush);
      });
      spawnStage12Wisp(healLane.x, -4.4);
    }

    player.position.set(0, 0, lenZ - 1.3);
    player.rotation.y = Math.PI;
    stage12PlaceFollowers(lenZ - 1.3, lenZ);

    // 奥への扉(正しいレーンの突き当たり。ここでようやくボスの間へ)
    spawnBossGate(correctX, -lenZ + 1.3, {
      kind: 'stairs',
      bossAhead: true, // 階段の見た目だが先はボス戦。門前警告(編成門番含む)を出す
      label: 'この先に ボスの気配がする……すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
      nextAction: () => setupStage12BossArena(),
    });

    // 外れルートの見返り(レーンの並び順に宝箱・回復スポット・敵を1つずつ)
    wrongLanes.forEach((l, k) => {
      const kind = wrongRewards[k];
      if (kind === 'chest') spawnChest(l.x, deadEndZ + 1.4, false, 'stage12-room6-chest');
      else if (kind === 'heal') spawnHealSpot(l.x, deadEndZ + 1.4);
      else spawnEnemy(l.x, deadEndZ + 1.4, STAGE_MOB_TYPE_IDX[12]);
    });

    // 正しい道に沿って人魂を連ねて配置し、視覚的な手がかりにする
    for (let i = 0; i < 3; i++) {
      spawnStage12Wisp(correctX, 0.5 - i * 2.5);
    }
    // ひろば・行き止まりの雰囲気づけ
    spawnStage12Wisp(-2.5, 5);
    spawnStage12Wisp(2.5, 4.5);

    // 2026/12/05 追加(敵カーブ監査): 部屋1と同じ理由で、ひろばにも雑魚を2体置く
    // (外れレーンの敵1体と合わせて、この部屋では3体と戦える)。
    spawnEnemy(-1.6, 4.4, STAGE_MOB_TYPE_IDX[12]);
    spawnEnemy(1.6, 3.6, STAGE_MOB_TYPE_IDX[12]);
    [[-3.3, 5.5], [3.3, 5.2], [-3.5, 3.2], [3.5, 3.0]].forEach(([x, z]) => {
      const tree = buildEerieTree();
      tree.position.set(x, 0, z);
      tree.rotation.y = Math.random() * Math.PI * 2;
      const s = 0.8 + Math.random() * 0.4;
      tree.scale.set(s, s, s);
      scene.add(tree);
      stageDecorations.push(tree);
    });
    const mush = buildGlowMushroomClusterProp(0x6fc8a0);
    mush.position.set(-3.5, 0, 0.5);
    scene.add(mush);
    stageDecorations.push(mush);

    if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined') {
      showDialogueOnce('stage12-room6-intro', [
        { name: '', text: '道が、四つに分かれている……' },
        { name: 'タケオ', voice: 'takeo_126', text: 'おっと、また分かれ道だな。あっち、火の玉が飛んでる方に行ってみようぜ。' },
        { name: 'あなた', text: '人魂の道をたどれば、ボスの間に着くはず。ほかの道にも何かあるかも。' },
      ]);
    }
  });
}

/* ---------------------------------------------------------
   ボスの間(祭場)。2026/08/16: 専用ボス「マロンライダー」実装に伴い、
   仮ボスからの差し替えが完了(models-stage12.js参照)
--------------------------------------------------------- */
function setupStage12BossArena(opts?: { golem?: boolean }) {
  // 2026/12/13追加(裏ボス): ボスの間に入った時点でゴーレムGLBの先読みを始める
  if (typeof (window as any).preloadStoneGolemGlb === 'function') (window as any).preloadStoneGolemGlb();
  currentStageNo    = 12;
  currentMapMode    = 'bossArena';
  clearStage12PitfallTimer();
  stage12MarkRoomSolved('room6');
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
    stage12PlaceFollowers(7, arenaHalf);

    spawnHealSpot(0, 4);
    // 2026/12/13追加(裏ボス): golem指定時はロックゴーレムを置く。
    // マロンライダーは通常のステージ12ボスとしてそのまま残る。
    const golemIdx = ENEMY_TYPES.findIndex((e: any) => e.name === ((window as any).STONE_GOLEM_TYPE_NAME || 'ロックゴーレム'));
    spawnBoss(0, -5, opts?.golem && golemIdx >= 0 ? golemIdx : STAGE12_BOSS_TYPE_IDX);
    (window as any).golemBossActive = !!opts?.golem;
    // 裏ボスは推奨レベル99を頭上表示にも出す
    if (opts?.golem && enemies.length) enemies[enemies.length - 1]!.displayLevel = 99;
    // 2026/08/16 修正: 「森の奥ぬしが あらわれた！」だけの単発トーストだったのを、
    // stage12BossIntro(story.js)の会話につながる一言に寄せた(実際の会話自体は
    // battle-ui.js側のgetBossIntroLines()経由でボス戦突入時に自動再生される)。
    // ボス自体も「毒きのこ」の仮配置から、専用モンスター「マロンライダー」に差し替え済み。
    // 2026/09/10 追記: 差し替えられた「毒きのこ」はSTAGE_MOB_TYPE_IDX[12]の増援プールに
    // 残留し、「不気味な森の隠れた強敵」として正式に位置づけた。松明パズルの誤点灯ペナルティ
    // (spawnEnemy([0,6]))には含まれないが、バトル中の増援として低確率で姿を現す。
    showToast(opts?.golem
      ? 'ロックゴーレムが 森の奥で 待ちうけている……推奨レベル99！'
      : 'マロンライダーが 森の奥で 待ちうけている……');
  });
}

// 2026/09/24 修正(バグ): island-stage.ts が window['setupStage'+no] で動的に関数を引くため、
// Stage1〜8と同様にここで明示的に公開する。
/**
 * 2026/12/13変更(裏ボス): マロンライダーを倒したら、金の宝箱と同時に
 * 宝箱の奥(0,-10.5)に赤いゲートを出す。ゲートはゴゴゴとせり上がる演出つき。
 * 任意の強敵で進行必須ではない。宝箱を開ける前はゲートに入れない
 * (中身の取り逃し防止)。ゲートには推奨レベル99を赤く表示し、
 * 確認ダイアログでも警告する。いいえの場合はその場に残り、
 * メニューの「島にもどる」で帰れる。
 */
function spawnStoneGolemGate(): void {
  if (typeof bossGate !== 'undefined' && bossGate && bossGate.kind === 'hidden') return; // 二重出現防止
  if (typeof (window as any).preloadStoneGolemGlb === 'function') (window as any).preloadStoneGolemGlb();
  spawnBossGate(0, -10.5, {
    kind: 'hidden',
    appear: true,
    entryBlocked: () => typeof (window as any).hasUnopenedBossRewardChest === 'function'
      && (window as any).hasUnopenedBossRewardChest(),
    entryBlockedMessage: '金の宝箱を 開けてから すすもう！',
    label: '赤いゲートの先へ すすみますか？',
    desc: 'この先は強敵が待っています。ロックゴーレムを たおすまで もどれません',
    warning: '推奨レベル99',
    nextAction: () => {
      (window as any).golemGatePending = false;
      setupStage12BossArena({ golem: true });
    },
  });
  if (typeof window.storyFlags !== 'undefined') window.storyFlags.stoneGolemGateSeen = true;
  showToast('ゴゴゴ…！ 奥に 赤いゲートが 現れた！ 推奨レベル99の強敵が待っています', { duration: 5000 });
}
(window as any).spawnStoneGolemGate = spawnStoneGolemGate;
(window as any).setupStage12BossArena = setupStage12BossArena;

window.setupStage12 = setupStage12;
