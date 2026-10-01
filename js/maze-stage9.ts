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

/** 石造りの玉座の間をイメージした、重々しく薄暗い雰囲気に切り替える */
function setCastleAtmosphere() {
  scene.fog.color.setHex(0x241830);
  scene.fog.near = 7;
  scene.fog.far  = 26;
  scene.background.setHex(0x180f20);
  hemi.intensity = 0.69;
  sun.intensity  = 0.35; // 旧: hemi 0.55 / sun 0.3
}

/** 正方形の決戦アリーナの壁・松明を組み立てる共通処理 */
function buildStage9Arena(half: number) {
  addWallSegment(0, -half, half * 2, WALL_THICKNESS);
  addWallSegment(0, half,  half * 2, WALL_THICKNESS);
  addWallSegment(-half, 0, WALL_THICKNESS, half * 2);
  addWallSegment(half, 0,  WALL_THICKNESS, half * 2);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    spawnTorch(Math.cos(angle) * half * 0.75, Math.sin(angle) * half * 0.75);
  }
  // 装飾: 石柱・垂れ幕 (2026/08/13 追加。玉座の間らしい重厚さを出す)
  if (typeof scatterThroneRoomPillars === 'function') scatterThroneRoomPillars(half);
}

/** ステージ9の入り口 (島から選ぶと必ずここから始まる) */
function setupStage9() {
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false); // 他ステージから戻ってきた場合に備えてイカダを外す
  currentStageNo = 9;
  currentMapMode = 'stage';

  if (typeof playBgm === 'function') playBgm(getStageBgm(9));
  withSeededRandom(890401, () => {
    clearStageObjects();
    setupMazeFloor();
    setCastleAtmosphere();
    wallMat.color.setHex(0x585268);
    mazeFloorMat.color.setHex(0x3a1e2c);

    buildStage9Arena(10);

    player.position.set(0, 0, 7);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(0, 0, 7 + 1.3 * (i + 1));
    });

    spawnBossGate(0, -6, {
      kind: 'stairs',
      label: 'カニ衛兵隊長・壱が 立ちふさがる…！ すすみますか？',
      desc:  'ここから先は、たおすまで もどれません',
      nextAction: () => setupStage9Arena(1),
    });

    if (typeof showDialogueOnce === 'function') {
      showDialogueOnce('stage9-intro', [
        { name: '', text: '重々しい とびらの奥、玉座のまつ しろ。' },
        { name: '', text: 'ここは もう、食べ物のしまではない……' },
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
  if (typeof playBgm === 'function') playBgm(getStageBgm(9));

  withSeededRandom(890401 + n, () => {
    clearStageObjects();
    setupMazeFloor();
    setCastleAtmosphere();
    wallMat.color.setHex(0x585268);
    mazeFloorMat.color.setHex(0x3a1e2c);

    buildStage9Arena(STAGE9_ARENA_HALF);

    const startZ = STAGE9_ARENA_HALF - 2;
    player.position.set(0, 0, startZ);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(0, 0, startZ + 1.3 * (i + 1));
    });

    // 2戦目以降は、前の戦いの傷を癒やせるよう入り口にいやしのいずみを置く
    if (n > 1) spawnHealSpot(0, startZ - 2);

    const enemyZ = -(STAGE9_ARENA_HALF - 2);
    if (n === 1) spawnEnemy(0, enemyZ, [36], { standGuard: true });      // カニ衛兵隊長・壱
    else if (n === 2) spawnEnemy(0, enemyZ, [37], { standGuard: true }); // カニ衛兵隊長・弐
    else if (n === 3) spawnEnemy(0, enemyZ, [38], { standGuard: true }); // カニ衛兵隊長・参
    else if (n === 4) {
      spawnTakeoEnemy(0, enemyZ);
      if (typeof showDialogueOnce === 'function') {
        showDialogueOnce('stage9-takeo-warn', [
          { name: 'タケオ', text: '……すまない。ここから先には 行かせられない。' },
          { name: 'タケオ', text: '力ずくでも、通してもらう……！' },
        ]);
      }
    }

    // このアリーナの敵を倒したら、次のゲートを出す (2026/08/06 追加のフック機構)
    window.onArenaEnemyCleared = () => {
      if (n < 4) {
        spawnStage9NextGate((n + 1) as 2 | 3 | 4);
      } else {
        // タケオを撃破 → 短い会話をはさんでから、本物のボスゲート(カニロード)を出す
        const openFinalGate = () => {
          spawnBossGate(0, -(STAGE9_ARENA_HALF - 3), {
            label: 'カニロードが 待ちうけている…！ すすみますか？',
            desc:  'この先に入ると、たおすまで もどれません',
          });
        };
        if (typeof showDialogueOnce === 'function') {
          showDialogueOnce('stage9-takeo-join', [
            { name: 'タケオ', text: '……ぐっ。頭が、すこし はっきりした気がする。' },
            { name: 'タケオ', text: 'おれも 連れて行ってくれ。カニロードは、おれが 止める。' },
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
    label: `${labels[next]}が 立ちふさがる…！ すすみますか？`,
    desc:  'ここから先は、たおすまで もどれません',
    nextAction: () => setupStage9Arena(next),
  });
}

// 2026/09/24 修正(バグ): island-stage.ts が window['setupStage'+no] で動的に関数を引くため、
// const宣言ではwindowに自動で乗らない。Stage1〜8と同様にここで明示的に公開する。
window.setupStage9 = setupStage9;
