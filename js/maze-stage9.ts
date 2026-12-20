/* =========================================================
   maze-stage9.js — ステージ9: カニロードの城
   (2026/08/06 新規追加)
   依存: maze-render.js, maze-generate.js
   これまでの通常の迷路+ボスとは違い、迷路生成をせず「ゲートの連続で
   ボスラッシュ」という構成にしている(本人の要望による)。
   カニ衛兵隊長・壱→弐→参→タケオ(敵として)→カニロード(本当のボス)の
   5連戦。タケオを倒すと短い会話をはさみ、以後カニロード戦にゲスト参戦する
   (ステージ4のカニ軍団戦と同じ仕組みを流用。battle-ui.js側で分岐)。
   食べ物テーマから離れ、石造りの重厚な玉座の間のイメージにしている。
========================================================= */

const STAGE9_ARENA_HALF = 9; // サブ決戦アリーナの半径(本当の最終決戦は14で、そちらより一回り小さい)
const STAGE9_ROUTE_MARKER_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xe7bd65, transparent: true, opacity: 0.78 });
const STAGE9_CREST_ORDER = [0, 1, 2];
const STAGE9_CREST_POSITIONS = [
  { x: 5.1, z: 4.2, label: '王冠', color: 0xf0c767 },
  { x: -5.1, z: 0, label: '盾', color: 0x72b9e8 },
  { x: -5.1, z: -5.1, label: 'カニ爪', color: 0xe98272 },
];

interface Stage9Crest {
  mesh: any;
  plate: any;
  emblem: any;
  activated: boolean;
  glowBlend: number; // 表示の寄せ具合(0=未点灯/1=点灯。判定は activated で即時)
}

let stage9Crests: Stage9Crest[] = [];
let stage9CrestProgress = 0;
let stage9CrestChestSpawned = false;
let stage9CrestHintUntil = 0;
let stage9CrestInteractUntil = 0;

function calculateStage9CrestProgress(progress: number, pressed: number) {
  if (pressed !== STAGE9_CREST_ORDER[progress]) {
    return { progress: 0, correct: false, complete: false };
  }
  const nextProgress = progress + 1;
  return {
    progress: nextProgress,
    correct: true,
    complete: nextProgress === STAGE9_CREST_ORDER.length,
  };
}

/** 石造りの玉座の間をイメージした、重々しく薄暗い雰囲気に切り替える */
function setCastleAtmosphere() {
  scene.fog.color.setHex(0x241830);
  scene.fog.near = 7;
  scene.fog.far  = 26;
  scene.background.setHex(0x180f20);
  hemi.intensity = 0.69;
  sun.intensity  = 0.35; // 旧: hemi 0.55 / sun 0.3
}

function addStage9RouteStripe(x: number, z: number, width: number, depth: number): void {
  const stripe = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), STAGE9_ROUTE_MARKER_MATERIAL);
  stripe.rotation.x = -Math.PI / 2;
  stripe.position.set(x, 0.035, z);
  stripe.receiveShadow = false;
  scene.add(stripe);
  stageDecorations.push(stripe);
}

function buildStage9Crests(): void {
  stage9Crests = [];
  stage9CrestProgress = 0;
  stage9CrestChestSpawned = false;
  stage9CrestHintUntil = 0;
  stage9CrestInteractUntil = 0;

  STAGE9_CREST_POSITIONS.forEach((position, index) => {
    if (!position) return;
    const color = new THREE.Color(position.color);
    const mesh = new THREE.Group();
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.84, 0.18, 6),
      new THREE.MeshStandardMaterial({ color: 0x4b4653, roughness: 0.8, metalness: 0.25 }),
    );
    plate.position.y = 0.12;
    const emblemGeometry = index === 0
      ? new THREE.ConeGeometry(0.34, 0.55, 5)
      : index === 1
        ? new THREE.OctahedronGeometry(0.34)
        : new THREE.TorusGeometry(0.24, 0.11, 5, 8, Math.PI * 1.5);
    const emblem = new THREE.Mesh(
      emblemGeometry,
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.08, roughness: 0.55 }),
    );
    emblem.position.y = 0.48;
    if (index === 0) emblem.rotation.y = Math.PI;
    if (index === 2) emblem.rotation.x = Math.PI / 2;
    mesh.add(plate, emblem);
    mesh.position.set(position.x, 0, position.z);
    if (scene) scene.add(mesh);
    stageDecorations.push(mesh);
    stage9Crests.push({ mesh, plate, emblem, activated: false, glowBlend: 0 });
  });
}

function updateStage9CrestPuzzle(dt: number = 0.016): void {
  if (currentStageNo !== 9 || currentMapMode !== 'stage' || !stage9Crests.length) return;
  // 2026/12/16 修正(モーション点検ループ14): 紋章の色・発光が二値で跳んで
  // いた。順番判定・宝箱出現は即時のまま、表示だけ約0.3秒で寄せる。
  // 完成後・会話中も表示の寄せだけは進める(判定は下で止める)。
  {
    const step = Math.max(0, dt) / 0.3;
    const offColor = new THREE.Color(0x4b4653);
    const onColor = new THREE.Color(0x497b64);
    for (const crest of stage9Crests) {
      const target = crest.activated ? 1 : 0;
      crest.glowBlend = target > crest.glowBlend
        ? Math.min(target, crest.glowBlend + step)
        : Math.max(target, crest.glowBlend - step);
      const k = crest.glowBlend * crest.glowBlend * (3 - 2 * crest.glowBlend);
      crest.plate.material.color.copy(offColor).lerp(onColor, k);
      crest.emblem.material.emissiveIntensity = 0.08 + 0.72 * k;
    }
  }
  if (stage9CrestChestSpawned) return;
  if (dialogueOpen || battleState) return;

  const now = performance.now();
  for (let i = 0; i < stage9Crests.length; i++) {
    const crest = stage9Crests[i];
    const position = STAGE9_CREST_POSITIONS[i];
    if (!crest || !position || crest.activated) continue;
    const distance = Math.hypot(player.position.x - position.x, player.position.z - position.z);
    if (distance > 2.2) continue;
    // 2026/12/14 修正(ステージ9・10最終点検): 宝箱・鳥居と同じく Space でも調べられるようにする
    if ((keys['z'] || keys['enter'] || keys[' ']) && now > stage9CrestInteractUntil) {
      stage9CrestInteractUntil = now + 800;
      const result = calculateStage9CrestProgress(stage9CrestProgress, i);
      if (!result.correct) {
        stage9CrestProgress = 0;
        stage9Crests.forEach((item) => {
          item.activated = false; // 表示は上の寄せで戻る
        });
        showToast('紋章の順番が違う。王冠からやり直す');
        return;
      }

      stage9CrestProgress = result.progress;
      crest.activated = true; // 表示は上の寄せで光る
      if (result.complete) {
        stage9CrestChestSpawned = true;
        spawnChest(-5.4, 7.2, false, 'stage9-crest-cache', false, true); // 途中出現はせり上がり(ループ22)
        showToast('三つの紋章が共鳴した！ 入口に隠し宝箱が現れた');
        // 2026/12/11 追加(ユーザー決定): 紋章の由来を1行だけ添える
        if (typeof showDialogueOnce === 'function') {
          showDialogueOnce('stage9-crest-done', [
            { name: '', text: '王冠・盾・カニ爪の紋章は、王と城と民を表す城のしるしだという。' },
          ]);
        }
      } else {
        showToast(`${position.label}の紋章が光った`);
      }
      return;
    }

    if (now > stage9CrestHintUntil) {
      stage9CrestHintUntil = now + 2200;
      showToast(`${position.label}の紋章。${interactPressLabel()} 調べる`);
    }
    return;
  }
}

/**
 * ステージ9の床をアリーナの大きさに合わせる (2026/12/11 追加、実機報告)。
 * 汎用の setupMazeFloor は迷路グリッド(9x9)基準で47x47の市松床を敷くため、
 * 20x20のアリーナでは床が壁の外へ大きくはみ出し、タイルの境目と壁の位置も
 * 合っていなかった。タイルは2.0単位で刻み、壁の中心線(±10・±9・仕切り±2)が
 * タイルの境目に来るよう床の範囲と繰り返しをそろえる。
 */
function fitStage9Floor(centerX: number, width: number, depth: number): void {
  if (!mazeFloorMesh) return;
  mazeFloorMesh.geometry.dispose();
  mazeFloorMesh.geometry = new THREE.PlaneGeometry(width, depth);
  mazeFloorMesh.position.set(centerX, 0.01, 0);
  if (mazeFloorTexture) mazeFloorTexture.repeat.set(width / 2, depth / 2);
}

/** 決戦アリーナの壁・松明を組み立てる。入口だけはS字の城壁通路にする。 */
function buildStage9Arena(half: number, approach = false) {
  addWallSegment(0, -half, half * 2, WALL_THICKNESS);
  addWallSegment(0, half,  half * 2, WALL_THICKNESS);
  addWallSegment(-half, 0, WALL_THICKNESS, half * 2);
  addWallSegment(half, 0,  WALL_THICKNESS, half * 2);
  if (approach) {
    const openingWidth = half * 0.65;
    const partitionWidth = half * 2 - openingWidth;
    const turnX = half * 0.55;
    const firstGapWallCenter = -openingWidth / 2;
    const secondGapWallCenter = openingWidth / 2;
    // 2026/12/11 修正(実機報告): 仕切り壁は床タイルの境目(z=±2)に合わせ、
    // 高さは胸壁程度(1.7)に下げる。3.2のままだと、壁の北側に立つプレイヤーが
    // カメラから見て壁の上に立っているように見えていた。当たり判定は不変。
    const partitionZ = 2;
    const partitionHeight = 1.7;
    addWallSegment(firstGapWallCenter, partitionZ, partitionWidth, WALL_THICKNESS, partitionHeight);
    addWallSegment(secondGapWallCenter, -partitionZ, partitionWidth, WALL_THICKNESS, partitionHeight);

    addStage9RouteStripe(turnX / 2, half * 0.72, turnX, 0.18);
    addStage9RouteStripe(turnX, half * 0.36, 0.18, half * 0.72);
    addStage9RouteStripe(0, 0, turnX * 2, 0.18);
    addStage9RouteStripe(-turnX, -half * 0.36, 0.18, half * 0.72);
    addStage9RouteStripe(-turnX / 2, -half * 0.66, turnX, 0.18);
  }
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    spawnTorch(Math.cos(angle) * half * 0.75, Math.sin(angle) * half * 0.75);
  }
  // 装飾: 石柱・垂れ幕 (2026/08/13 追加。玉座の間らしい重厚さを出す)
  if (!approach && typeof scatterThroneRoomPillars === 'function') scatterThroneRoomPillars(half);
}

/** ステージ9の入り口 (島から選ぶと必ずここから始まる) */
function setupStage9() {
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false); // 他ステージから戻ってきた場合に備えてイカダを外す
  currentStageNo = 9;
  currentMapMode = 'stage';
  // 2026/12/14 修正(ステージ9・10最終点検): 手作りマップでグリッドが無いため、
  // 前の迷宮のミニマップが残らないよう明示的に隠す(ステージ10・12と同じ扱い)。
  if (typeof minimapWrapEl !== 'undefined' && minimapWrapEl) minimapWrapEl.style.display = 'none';

  if (typeof playBgm === 'function') playBgm(getStageBgm(9));
  withSeededRandom(890401, () => {
    clearStageObjects();
    setupMazeFloor();
    setCastleAtmosphere();
    wallMat.color.setHex(0x585268);
    mazeFloorMat.color.setHex(0x3a1e2c);

    // 床はアリーナ+隠し部屋(x=16.25まで)を覆う範囲に合わせる
    fitStage9Floor(4, 28, 24);
    buildStage9Arena(10, true);
    buildStage9Crests();

    // 2026/12/03 追加(dm): 隠し部屋。東の壁(10, 7)の1マス分をひび割れた壁に置き換える。
    // 部屋は壁の東側（中心 (14, 7)）。置き換える壁全体は中心 (10, 0)・長さ20（アリーナ half=10 の2倍）。
    if (typeof spawnHiddenRoomAtWall === 'function') spawnHiddenRoomAtWall(9, 0, 10, 7, 'z', 'E', 14, 7, { cx: 10, cz: 0, length: 20 });

    player.position.set(0, 0, 7);
    player.rotation.y = Math.PI;
    // 2026/12/14 修正(全ステージ点検): 3体目が南壁(z=10)の外(z=10.9)に出ていた。
    // 決戦アリーナ側と同じく壁の内側0.9で止め、重ならないよう横にもずらす。
    fieldPartyModels.forEach((m, i) => {
      m.position.set((i - 1) * 0.7, 0, Math.min(7 + 1.3 * (i + 1), 10 - 0.9));
    });

    spawnBossGate(0, -6, {
      kind: 'stairs',
      bossAhead: true, // 先は衛兵ボス戦。門前警告を出す
      label: 'カニ衛兵隊長・壱が 立ちふさがる……！ すすみますか？',
      desc:  'ここから先は、たおすまで もどれません',
      nextAction: () => setupStage9Arena(1),
    });

    if (typeof showDialogueOnce === 'function') {
      showDialogueOnce('stage9-intro', [
        { name: '', text: '重々しい とびらの奥、玉座のまつ しろ。' },
        { name: '', text: 'ここは もう、食べ物のしまではない……' },
        { name: '', text: '王冠・盾・カニ爪の紋章を順に調べると、隠し宝箱が現れる。' },
      ]);
    }
  });
}

/**
 * ステージ9の決戦アリーナ (n=1,2,3: カニ衛兵隊長 壱/弐/参、n=4: タケオ)。
 * 敵を1体倒すと、onArenaEnemyClearedフック(battle-ui.js参照)経由で
 * 次のゲートがこのアリーナの奥に出現する。
 */
function setupStage9Arena(n: 1 | 2 | 3 | 4) {
  currentStageNo = 9;
  currentMapMode = 'stage';
  if (typeof minimapWrapEl !== 'undefined' && minimapWrapEl) minimapWrapEl.style.display = 'none';
  if (typeof playBgm === 'function') playBgm(getStageBgm(9));

  withSeededRandom(890401 + n, () => {
    clearStageObjects();
    setupMazeFloor();
    setCastleAtmosphere();
    wallMat.color.setHex(0x585268);
    mazeFloorMat.color.setHex(0x3a1e2c);

    fitStage9Floor(0, 22, 22);
    buildStage9Arena(STAGE9_ARENA_HALF);

    const startZ = STAGE9_ARENA_HALF - 2;
    player.position.set(0, 0, startZ);
    player.rotation.y = Math.PI;
    // 2026/12/03 修正(第1周QA): 追従2体目が南の壁の外(z=9.6/壁9)に出ていた。
    // 壁の内側 0.9 で止める(ステージ12の stage12PlaceFollowers と同じ考え方)。
    fieldPartyModels.forEach((m, i) => {
      m.position.set(0, 0, Math.min(startZ + 1.3 * (i + 1), STAGE9_ARENA_HALF - 0.9));
    });

    // 2026/12/03 追加(de): 仲良し2人組(えびフライ兵士＋ぎょうざ忍者)を1つ目のアリーナの脇に置く
    if (n === 1 && typeof spawnFriendlyPairAt === 'function') spawnFriendlyPairAt(9, 0, -6, 4);

    // すべての衛兵隊長の前に、前の戦いの傷を癒やせるよう入り口にいやしのいずみを置く
    if (n >= 1) spawnHealSpot(0, startZ - 2);

    const enemyZ = -(STAGE9_ARENA_HALF - 2);
    let guardEnemy: any = null;
    if (n === 1) guardEnemy = spawnEnemy(0, enemyZ, [36], { standGuard: true });      // カニ衛兵隊長・壱
    else if (n === 2) guardEnemy = spawnEnemy(0, enemyZ, [37], { standGuard: true }); // カニ衛兵隊長・弐
    else if (n === 3) guardEnemy = spawnEnemy(0, enemyZ, [38], { standGuard: true }); // カニ衛兵隊長・参
    // 2026/12/11 追加(ユーザー決定): 衛兵3戦に短い会話を足す。壱は制止、
    // 弐は焦り、参は忠誠と不安、と段階を付け、「カニロードが操られている」
    // 伏線を少しずつ進める。戦闘の扱い(強さ・報酬・捕獲・逃走不可)は不変。
    if (n >= 1 && n <= 3 && typeof showDialogueOnce === 'function') {
      const guardIntroLines = {
        1: [{ name: 'カニ衛兵隊長・壱', text: '止まれ。ここから先は 王の間だ。王の命により、誰も通さない。' }],
        2: [{ name: 'カニ衛兵隊長・弐', text: '壱が 倒れた……！？ ま、まさか。ここは 俺が 止める！' }],
        3: [{ name: 'カニ衛兵隊長・参', text: '王は 変わってしまった……それでも 俺は 王を守る。来い！' }],
      } as const;
      // 2026/12/15 追加(同系統点検): アリーナの奥にいる衛兵の声だけが
      // 聞こえる形にならないよう、初回会話の間は主人公と衛兵が向かい合う
      // 構図で映す(誰も動かさない。戦闘・配置は不変)。
      const guardFlag = `stage9-guard${n}-intro`;
      if (guardEnemy && guardEnemy.mesh
        && !(typeof storyFlags !== 'undefined' && storyFlags[guardFlag])
        && typeof (window as any).startBossDialogueStaging === 'function') {
        (window as any).startBossDialogueStaging({
          mesh: guardEnemy.mesh,
          name: guardIntroLines[n as 1 | 2 | 3][0].name,
          height: typeof guardEnemy.labelHeight === 'number' ? Math.max(1.5, guardEnemy.labelHeight - 0.5) : 3.1,
          span: 3.5,
          owned: false,
          bossX: guardEnemy.mesh.position.x,
          bossZ: guardEnemy.mesh.position.z,
          speakerNames: [guardIntroLines[n as 1 | 2 | 3][0].name],
        });
      }
      showDialogueOnce(guardFlag, guardIntroLines[n as 1 | 2 | 3].map((l) => ({ ...l })));
    }
    if (n === 4) {
      spawnTakeoEnemy(0, enemyZ);
      if (typeof showDialogueOnce === 'function') {
        // 2026/12/15 追加(同系統点検): タケオの制止の会話も、本人が見える構図で映す
        const takeoEnemy = (typeof enemies !== 'undefined' && Array.isArray(enemies))
          ? enemies[enemies.length - 1] : null;
        if (takeoEnemy && takeoEnemy.mesh
          && !(typeof storyFlags !== 'undefined' && storyFlags['stage9-takeo-warn'])
          && typeof (window as any).startBossDialogueStaging === 'function') {
          (window as any).startBossDialogueStaging({
            mesh: takeoEnemy.mesh,
            name: 'タケオ',
            height: 1.8,
            span: 1.2,
            owned: false,
            bossX: takeoEnemy.mesh.position.x,
            bossZ: takeoEnemy.mesh.position.z,
            speakerNames: ['タケオ'],
          });
        }
        showDialogueOnce('stage9-takeo-warn', [
          { name: 'タケオ', voice: 'takeo_112', text: '……すまない。ここから先には 行かせられない。' },
          { name: 'タケオ', voice: 'takeo_113', text: '力ずくでも、通してもらう……！' },
        ]);
      }
    }

    // このアリーナの敵を倒したら、次のゲートを出す (2026/08/06 追加のフック機構)
    window.onArenaEnemyCleared = () => {
      if (n < 4) {
        // 2026/12/11 追加(ユーザー決定): 衛兵を倒した直後の一言をはさんでから
        // 次のゲートを出す。2回目以降は showDialogueOnce が即 onComplete を呼ぶ。
        const openNextGate = () => spawnStage9NextGate((n + 1) as 2 | 3 | 4);
        if (typeof showDialogueOnce === 'function') {
          const guardWinLines = {
            1: [{ name: 'カニ衛兵隊長・壱', text: 'ぐっ……王の命に、背くわけには……いかなかったんだ……' }],
            2: [{ name: 'カニ衛兵隊長・弐', text: '王は……前は こんな命令、しなかったのに……' }],
            3: [{ name: 'カニ衛兵隊長・参', text: '王を……止めてくれ。あの方は、もう 自分じゃない……' }],
          } as const;
          showDialogueOnce(`stage9-guard${n}-win`, guardWinLines[n as 1 | 2 | 3].map((l) => ({ ...l })), openNextGate);
        } else {
          openNextGate();
        }
      } else {
        // タケオを撃破 → 短い会話をはさんでから、本物のボスゲート(カニロード)を出す
        const openFinalGate = () => {
          spawnBossGate(0, -(STAGE9_ARENA_HALF - 3), {
            label: 'カニロードが 待ちうけている……！ すすみますか？',
            desc:  'この先に入ると、たおすまで もどれません',
          });
        };
        if (typeof showDialogueOnce === 'function') {
          showDialogueOnce('stage9-takeo-join', [
            { name: 'タケオ', voice: 'takeo_114', text: '……ぐっ。頭が、すこし はっきりした気がする。' },
            { name: 'タケオ', voice: 'takeo_115', text: 'おれも 連れて行ってくれ。カニロードは、おれが 止める。' },
          ], openFinalGate);
        } else {
          openFinalGate();
        }
      }
    };
  });
}

/** アリーナの敵を倒した後、次の相手へのゲートをこの部屋の奥に出す */
function spawnStage9NextGate(next: 2 | 3 | 4) {
  const labels = {
    2: 'カニ衛兵隊長・弐',
    3: 'カニ衛兵隊長・参',
    4: 'タケオ',
  };
  spawnBossGate(0, -(STAGE9_ARENA_HALF - 3), {
    kind: 'stairs',
    bossAhead: true, // 先は衛兵ボス戦。門前警告を出す
    label: `${labels[next]}が 立ちふさがる……！ すすみますか？`,
    desc:  'ここから先は、たおすまで もどれません',
    nextAction: () => setupStage9Arena(next),
  });
}

// 2026/09/24 修正(バグ): island-stage.ts が window['setupStage'+no] で動的に関数を引くため、
// const宣言ではwindowに自動で乗らない。Stage1〜8と同様にここで明示的に公開する。
window.setupStage9 = setupStage9;
window.updateStage9CrestPuzzle = updateStage9CrestPuzzle;
