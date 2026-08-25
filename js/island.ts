/* =========================================================
   island.js — 島シーン・ガチャ・パーティ編成 UI
   依存: THREE, config.js, models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types), party.js
   読み込み順: config.js → models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types) → maze-*.js → party.js → island.js
========================================================= */

/* ---------------------------------------------------------
   通貨
--------------------------------------------------------- */
var diamonds = 20;
var coins    = 50;
// 2026/08/06 追加: EXステージ解放用の「証」。ステージ初回クリアで1個ずつ手に入る(交換制でEXステージを解放する)
var stageProofs = 0;
// 2026/08/10 追加: EXステージ(ステージ1〜9のボスの色違い強敵)の解放/クリア状況。
// EX_STAGES(config.js)と同じ並び順。一度解放/クリアしたら以後ずっとそのまま(セーブ対象)。
var exStageState = (typeof EX_STAGES !== 'undefined')
  ? EX_STAGES.map(() => ({ unlocked: false, cleared: false }))
  : [];

function updateCurrencyUI(): void {
  document.getElementById('diamond-count')!.textContent = String(diamonds);
  document.getElementById('coin-count')!.textContent    = String(coins);
  if (typeof updateFishUI === 'function') updateFishUI();
}

/* ---------------------------------------------------------
   島シーン (Three.js)
--------------------------------------------------------- */
const islandCanvas   = document.getElementById('island-canvas');
const islandScene    = new THREE.Scene();
const islandCamera   = new THREE.PerspectiveCamera(45, 1, 0.1, 60);
const islandRenderer = new THREE.WebGLRenderer({ canvas: islandCanvas, antialias: true, alpha: true });

// 2026/08/02 修正: オープニング演出(嵐→晴れ)で明暗を操作できるよう変数に格納
const islandHemi = new THREE.HemisphereLight(0xeaf6ff, 0x2f6fae, 0.8);
islandScene.add(islandHemi);
const islandSun = new THREE.DirectionalLight(0xfff3d0, 0.5);
islandSun.position.set(5, 8, 4);
islandScene.add(islandSun);

// 水面 (広場の外周を囲む)
const water = new THREE.Mesh(
  new THREE.CircleGeometry(26, 32),
  new THREE.MeshStandardMaterial({ color: 0x3fa8e0, roughness: 1, transparent: true, opacity: 0.92 })
);
water.rotation.x = -Math.PI / 2;
water.position.y = -0.08;
islandScene.add(water);

// 砂浜
const sand = new THREE.Mesh(
  new THREE.CylinderGeometry(14.2, 14.5, 0.3, 32),
  new THREE.MeshStandardMaterial({ color: 0xf0d89a, roughness: 1 })
);
sand.position.y = -0.16; // 表面がy=0になる高さ
islandScene.add(sand);

// 草地
const islandGrass = new THREE.Mesh(
  new THREE.CylinderGeometry(13.4, 13.7, 0.28, 32),
  new THREE.MeshStandardMaterial({ color: 0x6bc96b, roughness: 1 })
);
islandGrass.position.y = -0.11; // 砂浜よりわずかに高くZファイティング回避
islandScene.add(islandGrass);

// 広場 (石畳。ガチャ/パーティの建物と噴水を囲む中央エリア)
// ※ 以前は草地の表面(y=0.03)とぴったり同じ高さでZファイティング(ちらつき)していたため、
//    明確に浮かせて重なりを解消 (2026/07/25 修正)
const islandPlaza = new THREE.Mesh(
  new THREE.CylinderGeometry(6.6, 6.7, 0.06, 28),
  new THREE.MeshStandardMaterial({ color: 0xdcd0b4, roughness: 0.95 })
);
islandPlaza.position.y = 0.02;
islandScene.add(islandPlaza);

// 噴水 (広場中央)
islandScene.add(buildIslandFountain());

// ガチャの建物 (向かって左。2026/07/27 修正: 大きすぎたので縮小)
// 2026/08/13 修正: 誰も入れない書き割りだった問題への対応で「食材合成屋」として再利用する。
const islandShop = buildShopBuilding();
islandShop.scale.set(0.72, 0.72, 0.72);
islandShop.position.set(-6.5, 0, -2.6);
islandShop.rotation.y = 0.35;
islandScene.add(islandShop);
// ロック演出用に元のマテリアル色を保持しておく (2026/08/13 追加: 他の建物と同様に解放前は灰色にくすませる)
const islandShopOriginalColors = [];
islandShop.traverse(child => {
  if (child.material && child.material.color) {
    islandShopOriginalColors.push({ mat: child.material, hex: child.material.color.getHex() });
  }
});

// アイテムショップの建物 (向かって右。スイートポテトの店として復活させる)
const islandHouse = buildHouseBuilding();
islandHouse.scale.set(0.72, 0.72, 0.72);
islandHouse.position.set(6.5, 0, -2.6);
islandHouse.rotation.y = -0.35;
islandScene.add(islandHouse);
// ロック演出用に元のマテリアル色を保持しておく
const islandHouseOriginalColors = [];
islandHouse.traverse(child => {
  if (child.material && child.material.color) {
    islandHouseOriginalColors.push({ mat: child.material, hex: child.material.color.getHex() });
  }
});

// 2026/08/05 修正: 以前は「左側の家は取り除き、別画面で表示する」方針だったが、
// 入口が完全に見えない状態(判定範囲だけの透明な入口)になっており分かりにくいとの指摘を受け、
// 建物モデルを追加することにした。あわせて、ガチャ(-4.3,-1.6)の真下(-4.3,-4.2)に詰まって
// 配置されていたのを、噴水の裏(0,-4.6)へ移動。ガチャ・どうぐや・ダイヤショップが噴水を囲む
// 三角形の配置になり、左側だけ建物が密集して見える問題も解消される。
const islandDiamondShop = buildDiamondShopBuilding();
islandDiamondShop.scale.set(0.72, 0.72, 0.72);
islandDiamondShop.position.set(0, 0, -6.6); // DIAMOND_SHOP_POSと同じ座標(宣言順の都合でリテラル指定。変更時は両方直すこと)
islandScene.add(islandDiamondShop);
const islandDiamondShopOriginalColors = [];
islandDiamondShop.traverse(child => {
  if (child.material && child.material.color) {
    islandDiamondShopOriginalColors.push({ mat: child.material, hex: child.material.color.getHex() });
  }
});

/** ステージ4をクリア済みか (ダイヤショップの解放条件) */
function isDiamondShopUnlocked() {
  const st = STAGES.find(s => s.no === DIAMOND_SHOP_UNLOCK_STAGE + 1);
  return !!(st && st.unlocked);
}

/** ダイヤショップの見た目を解放状況に合わせて更新する (未解放時は灰色にくすませる) */
function refreshDiamondShopLockVisual() {
  if (!islandDiamondShopOriginalColors.length) return;
  const unlocked = isDiamondShopUnlocked();
  islandDiamondShopOriginalColors.forEach(({ mat, hex }) => {
    mat.color.setHex(unlocked ? hex : 0x8a8378);
  });
}
refreshDiamondShopLockVisual();

/** ステージ7をクリア済みか (食材合成屋の解放条件。2026/08/13 追加) */
function isFusionShopUnlocked() {
  const st = STAGES.find(s => s.no === FUSION_SHOP_UNLOCK_STAGE + 1);
  return !!(st && st.unlocked);
}

/** 食材合成屋の見た目を解放状況に合わせて更新する (未解放時は灰色にくすませる) */
function refreshFusionShopLockVisual() {
  if (!islandShopOriginalColors.length) return;
  const unlocked = isFusionShopUnlocked();
  islandShopOriginalColors.forEach(({ mat, hex }) => {
    mat.color.setHex(unlocked ? hex : 0x8a8378);
  });
}
refreshFusionShopLockVisual();

/** ステージ2をクリア済みか (どうぐやの解放条件) */
function isItemShopUnlocked() {
  const st = STAGES.find(s => s.no === 2);
  return !!(st && st.unlocked);
}

/** どうぐやの見た目を解放状況に合わせて更新する (未解放時は灰色にくすませる) */
function refreshItemShopLockVisual() {
  if (!islandHouseOriginalColors.length) return;
  const unlocked = isItemShopUnlocked();
  islandHouseOriginalColors.forEach(({ mat, hex }) => {
    mat.color.setHex(unlocked ? hex : 0x8a8378);
  });
}
refreshItemShopLockVisual();

// 街灯 (広場の四隅)
[[-3.8, 3.4], [3.8, 3.4], [-3.8, -4.6], [3.8, -4.6]].forEach(([x, z]) => {
  const lamp = buildLamppost();
  lamp.position.set(x, 0, z);
  islandScene.add(lamp);
});

// ベンチ
[[-2.6, 4.2, 0.15], [2.6, 4.2, -0.15]].forEach(([x, z, rot]) => {
  const bench = buildBench();
  bench.position.set(x, 0, z);
  bench.rotation.y = rot;
  islandScene.add(bench);
});

// ヤシの木 (草地の外周に散らす)
// 2026/08/11 修正: [6.4,-2.8]と[-6.6,-2.4]が、それぞれどうぐや(6.5,-2.6)と
// ガチャの建物(-6.5,-2.6)からの距離が約0.22しかなく、建物モデルに木がめり込んで
// 表示されていたため、建物と重ならない位置まで外側へ離した。
const islandTreeSpots = [
  [5.6, 2.4], [-5.9, 2.0], [8.2, -1.0], [-8.2, -1.0],
  [3.4, 5.4], [-3.6, 5.6], [0.4, 6.6], [-1.4, -6.4], [2.6, -6.0],
];
islandTreeSpots.forEach(([x, z]) => {
  islandScene.add(buildPalmTree(x, z, 0.9 + Math.random() * 0.3));
});

// 2026/08/16 修正(たくあんたく報告): 「島にものが多い」との要望を受け、
// 上記の花壇・岩・茂みの追加装飾は一旦すべて削除。将来デコレーションシステムを
// 導入する予定のため、それまでは装飾なしのシンプルな状態に戻す。

/* ---------------------------------------------------------
   港 (桟橋+船) — 2026/07/30 追加。ここに近づくとステージ選択画面へ。
--------------------------------------------------------- */
// 2026/07/31 修正: 「船を下側(南側)に設置してほしい」との要望で北東寄りから南側へ移動
// 2026/08/16 修正: 「ステージ選択の船を左に置いてほしい」との要望で、南側は保ったまま
// 島の左側(-x方向)へ移動。タケオさん(-3.6,7.2)・釣り桟橋(-9.5〜-13.5,8.5〜12.0)とは
// 十分距離を取れる位置(x=-2.8)にした。
const PORT_POS = { x: -2.8, z: 12.0 };
const islandPort = buildPortDock();
islandPort.position.set(PORT_POS.x, 0, PORT_POS.z);
islandPort.rotation.y = Math.atan2(-PORT_POS.x, -PORT_POS.z) + Math.PI; // 桟橋が沖(島の外側)を向くように
islandScene.add(islandPort);

// 2026/08/16 修正: 上記と同じ理由で港の石灯籠も削除(デコレーションシステム導入まで保留)。

// 島プレイヤー (広場を向いてスタート)
// 2026/08/06 修正: 「服」を装備していなければ裸で表示し、帽子・マフラーも反映する。
const islandPlayer = buildTrainerModel({ clothed: !!TRAINER.equips['服'] });
if (typeof attachEquipmentVisuals === 'function') attachEquipmentVisuals(islandPlayer, TRAINER);
islandPlayer.scale.set(0.42, 0.42, 0.42);
islandPlayer.position.set(0, 0, 3.6);
islandPlayer.rotation.y = Math.PI;
islandScene.add(islandPlayer);

/* ---------------------------------------------------------
   タケオさん (島の案内役NPC。2026/07/26 追加。将来ボスになる予定)
--------------------------------------------------------- */
const takeoNPC = buildTakeoNPC();
takeoNPC.scale.set(0.42, 0.42, 0.42);
const TAKEO_POS = { x: -3.6, z: 7.2 };
takeoNPC.position.set(TAKEO_POS.x, 0, TAKEO_POS.z);
takeoNPC.rotation.y = Math.PI * 0.3;
islandScene.add(takeoNPC);

/* ---------------------------------------------------------
   チュートリアル導線 (2026/08/17 追加)
   初心者が「次にどこへ行けばよいか」を見失わないよう、タケオと船への
   足元の道しるべを表示する。ゲーム進行を止めるものではなく、既存の建物や
   NPCを隠さない低い位置のマーカーだけで構成する。
--------------------------------------------------------- */
const islandGuideGroup = new THREE.Group();
islandScene.add(islandGuideGroup);
const islandGuideMaterials = {
  takeo: new THREE.MeshBasicMaterial({ color: 0xffd45a, transparent: true, opacity: 0.82 }),
  port:  new THREE.MeshBasicMaterial({ color: 0x82e6c0, transparent: true, opacity: 0.82 }),
};
const islandGuidePaths = { takeo: new THREE.Group(), port: new THREE.Group() };
const islandGuideTargets = { takeo: new THREE.Group(), port: new THREE.Group() };
islandGuideGroup.add(islandGuidePaths.takeo, islandGuidePaths.port, islandGuideTargets.takeo, islandGuideTargets.port);

function addIslandGuidePath(group, from, to, material) {
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  const count = Math.max(2, Math.floor(distance / 1.15));
  for (let i = 1; i <= count; i++) {
    const t = i / count;
    const tile = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.035, 8), material);
    tile.position.set(from.x + (to.x - from.x) * t, 0.055, from.z + (to.z - from.z) * t);
    group.add(tile);
  }
}

function addIslandGuideTarget(group, pos, material) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.82, 24), material);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(pos.x, 0.07, pos.z);
  group.add(ring);
  const beacon = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 6), material);
  beacon.position.set(pos.x, 0.38, pos.z);
  group.add(beacon);
}

addIslandGuidePath(islandGuidePaths.takeo, { x: 0, z: 3.6 }, TAKEO_POS, islandGuideMaterials.takeo);
addIslandGuidePath(islandGuidePaths.port, TAKEO_POS, PORT_POS, islandGuideMaterials.port);
addIslandGuideTarget(islandGuideTargets.takeo, TAKEO_POS, islandGuideMaterials.takeo);
addIslandGuideTarget(islandGuideTargets.port, PORT_POS, islandGuideMaterials.port);

const islandGuideHintEl = document.getElementById('island-guide-hint');

/* ---------------------------------------------------------
   島チュートリアル実習ツアー (2026/08/17 全面改訂)
   短い操作説明の後、合成屋→どうぐや→釣り場→船 の順に実際に歩かせ、
   到着するたびその場だけの短い説明を挟む。座標定数(FUSION_SHOP_POS等)は
   このファイルの後方で定義されるため、必ず関数の中で参照して遅延評価する。
--------------------------------------------------------- */
let islandTutorialWaypoints = null;   // ツアー中のみ配列。それ以外は null
let islandTutorialStepIndex = -1;
let islandTutorialAwaitingDialogue = false; // 到着時ダイアログ表示中の多重発火防止

function buildIslandTutorialWaypoints() {
  // 2026/08/17 修正: 合成屋(ステージ7解放)・どうぐや(ステージ2解放)は序盤では
  // まだ使えず、近づくと別途「〇〇クリアで解放されるよ」トーストも出て説明が
  // 二重になるため、実習ツアーからは外す。今すぐ使える場所だけを案内する。
  return [
    {
      pos: (typeof FISHING_POS !== 'undefined') ? FISHING_POS : { x: -11, z: 10 },
      radius: 2.3,
      hint: '実習：つり場へ 行ってみよう',
      getLines: () => (typeof STORY !== 'undefined' ? STORY.takeoWaypointFishing : null),
    },
    {
      pos: PORT_POS,
      radius: 2.8,
      hint: '実習：船（ステージ選択）へ 行ってみよう',
      getLines: () => (typeof STORY !== 'undefined' ? STORY.takeoTutorialPortReached : null),
      isPort: true,
    },
  ];
}

/** 島チュートリアルの実習ツアーを開始する(合成屋→どうぐや→釣り場→船)。 */
function startIslandTutorialTour() {
  if (typeof storyFlags === 'undefined' || !storyFlags.seenTakeoIslandTutorial) return;
  islandTutorialWaypoints = buildIslandTutorialWaypoints();
  islandTutorialStepIndex = 0;
  showToast('実習スタート！ 道しるべをたどって 施設を回ってみよう');
  refreshIslandTutorialGuide();
}
window.startIslandTutorialTour = startIslandTutorialTour;
// 旧名で呼んでいる箇所が残っていても動くように別名でも公開しておく
window.startIslandTutorialPractice = startIslandTutorialTour;

function currentIslandTutorialWaypoint() {
  if (!islandTutorialWaypoints) return null;
  if (islandTutorialStepIndex < 0 || islandTutorialStepIndex >= islandTutorialWaypoints.length) return null;
  return islandTutorialWaypoints[islandTutorialStepIndex];
}

function updateIslandTutorialPractice() {
  const wp = currentIslandTutorialWaypoint();
  if (!wp || islandTutorialAwaitingDialogue) return;
  const dist = Math.hypot(islandPlayer.position.x - wp.pos.x, islandPlayer.position.z - wp.pos.z);
  if (dist > wp.radius) return;

  islandTutorialAwaitingDialogue = true;
  const lines = wp.getLines ? wp.getLines() : null;
  if (wp.isPort) portPromptAnswered = true; // 到着直後に出発確認が割り込まないようにする

  const finishStep = () => {
    islandTutorialAwaitingDialogue = false;
    if (wp.isPort) {
      // 港はツアーの最終目的地。ここからは既存の「出発ボタンを押す」実演に引き継ぐ。
      islandTutorialWaypoints = null;
      islandTutorialStepIndex = -1;
      portPromptAnswered = false;
      if (islandGuideHintEl) islandGuideHintEl.textContent = '船の前で Z / Enter / Space を押してみよう';
    } else {
      islandTutorialStepIndex += 1;
    }
    refreshIslandTutorialGuide();
  };

  if (typeof showDialogue === 'function' && lines) {
    showDialogue(lines, finishStep);
  } else {
    finishStep();
  }
}

/** ツアー中の目的地に合わせて、足元の道しるべ(黄色い道+リング)を張り直す。 */
function refreshIslandTutorialGuide() {
  const tutorialFinished = typeof storyFlags !== 'undefined' && !!storyFlags.seenTakeoIslandTutorial;
  const takeoGuideVisible = !tutorialFinished;
  islandGuidePaths.takeo.visible = takeoGuideVisible;
  islandGuideTargets.takeo.visible = takeoGuideVisible;

  const wp = currentIslandTutorialWaypoint();
  if (wp) {
    islandGuidePaths.port.clear();
    islandGuideTargets.port.clear();
    addIslandGuidePath(islandGuidePaths.port, { x: islandPlayer.position.x, z: islandPlayer.position.z }, wp.pos, islandGuideMaterials.port);
    addIslandGuideTarget(islandGuideTargets.port, wp.pos, islandGuideMaterials.port);
    islandGuidePaths.port.visible = true;
    islandGuideTargets.port.visible = true;
    if (islandGuideHintEl) islandGuideHintEl.textContent = wp.hint;
  } else {
    islandGuidePaths.port.visible = tutorialFinished;
    islandGuideTargets.port.visible = tutorialFinished;
    if (islandGuideHintEl) {
      islandGuideHintEl.textContent = tutorialFinished
        ? 'つぎの目的地：左奥の 船（ステージ選択）'
        : 'まずは 黄色い道しるべをたどって タケオへ';
    }
  }
}
refreshIslandTutorialGuide();

let takeoIdleTime = 0;
/** タケオさんの待機アニメ (ゆらゆら+たまに会釈するような動き) */
function updateTakeoIdle(dt) {
  if (typeof storyFlags !== 'undefined' && storyFlags.seenTakeoCurseAftermath) return; // 出かけていて島にいない
  takeoIdleTime += dt;
  takeoNPC.position.y = Math.max(0, Math.sin(takeoIdleTime * 1.6)) * 0.05;
  takeoNPC.rotation.y = Math.PI * 0.3 + Math.sin(takeoIdleTime * 0.5) * 0.06;
  if (takeoNPC.userData.armR) {
    takeoNPC.userData.armR.rotation.x = Math.sin(takeoIdleTime * 1.6) * 0.08;
  }
}

let takeoCooldownUntil = 0;
let takeoInteractKeyWasDown = false;
const takeoTalkHintEl = document.getElementById('takeo-talk-hint');

/**
 * プレイヤーが対象物の方を向いているか判定する (2026/08/01 追加)
 * @param {object} targetPos - 対象の座標 {x, z}
 * @param {number} thresholdAngle - 許容する角度（ラジアン）。正面から±60度とする
 */
function isFacingTarget(targetPos, thresholdAngle = Math.PI / 3) {
  // プレイヤーからターゲットへの角度
  const angleToTarget = Math.atan2(
    targetPos.x - islandPlayer.position.x,
    targetPos.z - islandPlayer.position.z
  );
  // プレイヤーの現在のY軸回転との差を計算
  let diff = islandPlayer.rotation.y - angleToTarget;
  // -PI から PI の範囲に正規化
  while (diff < -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  return Math.abs(diff) <= thresholdAngle;
}

/**
 * 近づいたら「Z / Enter / Space で話す」ヒントを表示し、キーを押した瞬間だけ話しかける。
 * (2026/07/27 修正: 以前は近づくだけで自動的に話しかけてしまい、通り過ぎるだけで
 *  何度も会話が始まってしまっていたため、決定キー入力式に変更した。
 *  さらに、押しっぱなしで連続発火しないようエッジ検出にし、ヒントもトースト連打ではなく
 *  常設のヒント表示に変更した)
 */
function updateTakeoProximity() {
  if (typeof storyFlags !== 'undefined' && storyFlags.seenTakeoCurseAftermath) {
    if (takeoTalkHintEl) takeoTalkHintEl.style.display = 'none';
    return; // 出かけていて島にいない
  }
  const dist = Math.hypot(
    islandPlayer.position.x - TAKEO_POS.x,
    islandPlayer.position.z - TAKEO_POS.z
  );
  // 2026/08/01 修正: 距離だけでなく、プレイヤーがタケオの方を向いている時だけ反応するようにする
  const near = dist <= 1.7 && isFacingTarget(TAKEO_POS);
  // スマホの「はなす」ボタンは data-key="z" を送るので、z/Enter/Spaceのどれでも反応するようにする
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);

  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
    if (takeoTalkHintEl) takeoTalkHintEl.style.display = 'none';
    takeoInteractKeyWasDown = keyDown; // 会話中の入力は「押しっぱなし」として無視する
    return;
  }

  if (takeoTalkHintEl) takeoTalkHintEl.style.display = near ? 'block' : 'none';

  const justPressed = keyDown && !takeoInteractKeyWasDown;
  takeoInteractKeyWasDown = keyDown;

  if (!near || !justPressed) return;
  if (isAnyIslandConfirmOpen()) return; // 2026/08/11 追加: 他の確認ダイアログと重ねて出さない
  if (performance.now() < takeoCooldownUntil) return;
  takeoCooldownUntil = performance.now() + 800;

  // 初回は既存の魚渡し・通常ヒントより先に、島と戦闘の操作チュートリアルを案内する。
  // showDialogue() 中はメインループ側で島の移動が止まり、ロック幕が他UIへのクリックも遮断する。
  if (typeof showTakeoIslandTutorial === 'function' && showTakeoIslandTutorial()) return;

  // 魚を持っている場合は、話しかけると自動的に1匹渡す(好感度が貯まる)。
  // タケオの正式加入はステージ12クリア報酬に変更したため、魚渡しだけでは加入しない。
  if (typeof fishFoodCount !== 'undefined' && fishFoodCount > 0 && !(typeof takeoRecruited !== 'undefined' && takeoRecruited)) {
    fishFoodCount -= 1;
    takeoAffinity = (typeof takeoAffinity === 'number' ? takeoAffinity : 0) + 1;
    window.fishFoodCount = fishFoodCount;
    if (typeof updateFishUI === 'function') updateFishUI();

    // 2026/08/19 追加: 好感度がしきい値(TAKEO_RECRUIT_FISH_THRESHOLD)に初めて到達したら
    // 通常の魚渡しセリフの代わりに一回きりの特別イベント + ダイヤ報酬を出す。
    const hitAffinityMilestone = typeof TAKEO_RECRUIT_FISH_THRESHOLD === 'number'
      && takeoAffinity >= TAKEO_RECRUIT_FISH_THRESHOLD
      && !(storyFlags && storyFlags.takeoAffinityMilestoneSeen);
    if (hitAffinityMilestone) {
      storyFlags.takeoAffinityMilestoneSeen = true;
      if (typeof diamonds !== 'undefined') {
        diamonds += 1;
        if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
      }
      if (typeof showDialogue === 'function') {
        showDialogue(STORY.takeoAffinityMilestone, () => showToast('タケオから ダイヤ+1 もらった！'));
      }
    } else if (typeof showDialogue === 'function' && typeof getTakeoFishGiftLines === 'function') {
      showDialogue(getTakeoFishGiftLines(takeoAffinity));
    }
    if (typeof saveGame === 'function') saveGame(false);
    return;
  }

  if (typeof getTakeoLines === 'function' && typeof showDialogue === 'function') {
    showDialogue(getTakeoLines());
  }
}

let portIdleTime = 0;
/** 船がゆらゆら浮かぶ待機アニメ */
function updatePortIdle(dt) {
  portIdleTime += dt;
  const boat = islandPort.userData.boat;
  if (!boat) return;
  boat.position.y = Math.sin(portIdleTime * 1.3 + boat.userData.bobPhase) * 0.06;
  boat.rotation.z = Math.sin(portIdleTime * 0.9 + boat.userData.bobPhase) * 0.035;
}

/* ---------------------------------------------------------
   釣り場 (2026/08/02 追加、2026/08/03 復元。15シート/6シート ステージ6関連の先行実装)
   釣った魚はタケオに渡すと好感度が貯まり、しきい値でタケオが恒久的な仲間になる。
   魚は捕獲した仲間モンスターとは別物として扱う(FRESHNESS_TABLE対象外=腐らない)ため、
   「焼けば安全」のような食中毒システムの回避ルートにはならない。
--------------------------------------------------------- */
let fishCount     = 0;
let fishFoodCount = 0;
let takeoAffinity = 0;
let takeoRecruited = false;
window.fishCount = fishCount; // (デバッグ確認用。実体はlet変数を直接参照する)
window.fishFoodCount = fishFoodCount;

function updateFishUI(): void {
  const food = Math.max(0, Number(typeof fishFoodCount !== 'undefined' ? fishFoodCount : 0));
  const total = Math.max(0, Number(typeof fishCount !== 'undefined' ? fishCount : 0));
  ['fish-food-count', 'fish-food-count-inventory'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(food);
  });
  const confirmEl = document.getElementById('fish-food-count-confirm');
  if (confirmEl) confirmEl.textContent = String(food);
  const ringStatusEl = document.getElementById('fishing-ring-status');
  if (ringStatusEl) ringStatusEl.textContent = `🐟 食べられる魚: ${food}　🎣 えさ: ${Math.max(0, Number(baitCount || 0))}こ`;
  const totalEl = document.getElementById('fish-catch-total');
  if (totalEl) totalEl.textContent = String(total);
  const baitEl = document.getElementById('fishing-bait-status');
  if (baitEl) baitEl.textContent = `えさ ${Math.max(0, Number(baitCount || 0))}こ`;
  const rodEl = document.getElementById('fishing-rod-status');
  if (rodEl) rodEl.textContent = (typeof FISHING_ROD_NAMES !== 'undefined' && FISHING_ROD_NAMES[fishingRodTier || 0]) || 'つりざお なし';
}
window.updateFishUI = updateFishUI;

/**
 * つりざお(3段階)とえさ (2026/08/04 追加)。
 * スイートポテトのお店で購入するまでは釣りができない(つりざお未所持=Lv0)。
 * えさは1回のキャストにつき1個消費する消費アイテム。
 */
let fishingRodTier = 0; // 0=未所持, 1〜3=所持している最高段階のつりざお
let baitCount       = 0;
window.fishingRodTier = fishingRodTier;
window.baitCount      = baitCount;

/**
 * つりざおの段階ごとの性能 (2026/08/05 修正: 円形タイミングゲージ方式に合わせて変更)。
 * 上位ロッドほど、ゲージの針がゆっくり回り(ringSpinMs↑)、成功ゾーンが広くなる(zoneSizeDeg↑)ため、
 * 「あわせ」が簡単になる。hitDurationMsはringSpinMsの約1.3倍(針が1周と少し回るぶんの猶予)。
 */
const FISHING_ROD_TIERS = [
  null, // index0は「未所持」用のダミー
  { name: 'つりざお(はじめての)',    price: 20,  bundledBait: 5, waitMin: 1200, waitMax: 3000, ringSpinMs: 1300, hitDurationMs: 1700, zoneSizeDeg: 70  },
  { name: 'つりざお(じょうきゅうの)', price: 60,  bundledBait: 5, waitMin: 900,  waitMax: 2000, ringSpinMs: 1600, hitDurationMs: 2100, zoneSizeDeg: 85  },
  { name: 'つりざお(でんせつの)',    price: 150, bundledBait: 8, waitMin: 600,  waitMax: 1400, ringSpinMs: 1900, hitDurationMs: 2500, zoneSizeDeg: 100 },
];
const BAIT_REFILL_PRICE  = 10;
const BAIT_REFILL_AMOUNT = 5;

/** 釣り場の目印(常時表示のビルボード。値引きシールと同じCanvasテクスチャ方式) */
function buildFishingSpotMarker() {
  const group = new THREE.Group();

  // ウキ(赤と白の球体)
  const bobberGeom = new THREE.SphereGeometry(0.18, 16, 16);
  const redMat = new THREE.MeshStandardMaterial({ color: 0xee3333, roughness: 0.4 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
  
  const topHalf = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16, 0, Math.PI * 2, 0, Math.PI / 2), redMat);
  topHalf.position.y = 0;
  
  const bottomHalf = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), whiteMat);
  bottomHalf.position.y = 0;

  // 上の棒
  const stickMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.8 });
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.25, 8), stickMat);
  stick.position.y = 0.25;

  group.add(topHalf);
  group.add(bottomHalf);
  group.add(stick);

  // 波紋 (水面近くのリング)
  const rippleGeom = new THREE.RingGeometry(0.3, 0.35, 32);
  const rippleMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  const ripple = new THREE.Mesh(rippleGeom, rippleMat);
  ripple.rotation.x = -Math.PI / 2;
  ripple.position.y = -0.1;
  group.add(ripple);

  return group;
}

// 釣り桟橋 (2026/08/05 追加): これまで砂浜にマーカーが1つ浮いているだけだったのを、
// 水面へ張り出す木製の桟橋+柵+木箱+ランタンのある「ちゃんとした釣り場」に作り替えた。
const FISHING_DOCK_START = { x: -9.5, z: 8.5 }; // 砂浜側の付け根
const FISHING_DOCK_END   = { x: -13.5, z: 12.0 }; // 水面に張り出す先端
{
  const dx = FISHING_DOCK_END.x - FISHING_DOCK_START.x;
  const dz = FISHING_DOCK_END.z - FISHING_DOCK_START.z;
  const dock = buildFishingDock(Math.hypot(dx, dz));
  dock.position.set(FISHING_DOCK_START.x, 0, FISHING_DOCK_START.z);
  dock.rotation.y = Math.atan2(dx, dz);
  islandScene.add(dock);
}

/**
 * 釣り場まわりの追加装飾 (2026/08/16 追加)。
 * 「釣り堀のところをもっと工夫してほしい」との要望を受け、桟橋1本だけだった
 * 釣り場の付け根に、働く漁港らしい木箱+浮き球や干し網、釣り待ちのあいだ
 * ひと休みできるパラソル席、彩りの花壇を足して雰囲気を厚くした。
 * ステージ6(漁村)用に作ったプロップ(models-scenery.js)を再利用している。
 */
// 2026/08/16 修正(たくあんたく報告): 「島にものが多い」との要望を受け、上記の
// 木箱・浮き球・干し網・パラソル席・花壇の追加装飾は一旦すべて削除。将来
// デコレーションシステムを導入する予定のため、それまでは保留とする。
// (釣り場のマーカー自体は機能に必要なため残す)

const FISHING_POS = {
  x: FISHING_DOCK_START.x + (FISHING_DOCK_END.x - FISHING_DOCK_START.x) * 0.78,
  z: FISHING_DOCK_START.z + (FISHING_DOCK_END.z - FISHING_DOCK_START.z) * 0.78,
}; // 桟橋の先寄りに立って釣る(ダイヤショップ(-4.3,-4.2)・タケオ(-2.2,4.8)から十分離れている)
const fishingSpotMarker = buildFishingSpotMarker();
fishingSpotMarker.position.set(FISHING_POS.x, 0.1, FISHING_POS.z);
islandScene.add(fishingSpotMarker);

// 2026/08/17 追加: 線分(a→b)上でpに最も近い点を返す。distanceToSegment()の
// 距離計算と、桟橋レールへのスナップ処理(closestPointOnSegmentを直接使う側)の
// 両方から共通で使う。
function closestPointOnSegment(px, pz, ax, az, bx, bz) {
  const abx = bx - ax, abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  let t = abLenSq > 0 ? ((px - ax) * abx + (pz - az) * abz) / abLenSq : 0;
  t = Math.max(0, Math.min(1, t));
  return { x: ax + abx * t, z: az + abz * t };
}
function distanceToSegment(px, pz, ax, az, bx, bz) {
  const c = closestPointOnSegment(px, pz, ax, az, bx, bz);
  return Math.hypot(px - c.x, pz - c.z);
}

/**
 * 2026/08/11 修正(重要バグ): 桟橋の先端(FISHING_DOCK_END, FISHING_POS)が
 * ISLAND_RADIUSの外側にあり、通常の境界判定(原点からの距離で強制的に
 * 押し戻す処理)にひっかかって、プレイヤーが桟橋の途中までしか歩けず釣り場に
 * 一生たどり着けない「見えない壁」状態になっていた。
 * 桟橋の上にいる時だけはISLAND_RADIUSの外に出ることを許可し、桟橋という
 * 一本道の上だけ島の外(海上)へ張り出せるようにする。
 * 判定用の線分の起点は、桟橋の付け根(FISHING_DOCK_START)そのものだと
 * ISLAND_RADIUSの外側になってしまい、島の内側から桟橋への切り替わり地点に
 * 隙間ができて結局そこで止まってしまうため、確実にISLAND_RADIUSの内側まで
 * 食い込む地点を起点にする。
 * 2026/08/16 修正(重要バグ・再発): この「島の内側へ少し伸ばした地点」が
 * 固定で3ユニット分しか内側に伸びておらず、当時(ISLAND_RADIUS=11.0)は
 * 十分だったが、08/15に「島が広すぎる」との理由でISLAND_RADIUSを8.5へ
 * 縮小した際にこの値を見直していなかったため、島の可動域(半径8.5)と
 * 桟橋の可動域(起点が半径9.75)の間に再び隙間ができ、釣り場だけでなく
 * 同じしくみで作った港の桟橋(船)にも同種の「見えない壁」が生じていた。
 * ISLAND_RADIUSを基準に動的に計算し、常に可動域へ確実に食い込むようにする。
 */
function computeDockApproachStart(dockRootPos) {
  const len = Math.hypot(dockRootPos.x, dockRootPos.z) || 1;
  const targetDist = Math.max(0, ISLAND_RADIUS - 1.0); // 通常可動域へ1ユニット食い込ませて隙間をなくす
  return {
    x: dockRootPos.x / len * targetDist,
    z: dockRootPos.z / len * targetDist,
  };
}

const FISHING_DOCK_APPROACH_START = computeDockApproachStart(FISHING_DOCK_START);
function isOnFishingDock(x, z) {
  return distanceToSegment(
    x, z,
    FISHING_DOCK_APPROACH_START.x, FISHING_DOCK_APPROACH_START.z,
    FISHING_DOCK_END.x, FISHING_DOCK_END.z
  ) <= 0.9;
}

/**
 * 港の桟橋(船・ステージ選択への入口)も、船の位置(PORT_POS)がISLAND_RADIUSの
 * 外側にあり釣り場とまったく同じ原因で「船まで歩いて行けない」状態になっていた
 * (2026/08/16 修正・重要バグ)。釣り桟橋と同じ考え方で専用の許可レーンを作る。
 */
const PORT_DOCK_END = (() => {
  const len = Math.hypot(PORT_POS.x, PORT_POS.z) || 1;
  return {
    x: PORT_POS.x / len * (len + 3.5), // 船本体まで確実にカバーするよう沖側へ少し伸ばす
    z: PORT_POS.z / len * (len + 3.5),
  };
})();
const PORT_DOCK_APPROACH_START = computeDockApproachStart(PORT_POS);
function isOnPortDock(x, z) {
  return distanceToSegment(
    x, z,
    PORT_DOCK_APPROACH_START.x, PORT_DOCK_APPROACH_START.z,
    PORT_DOCK_END.x, PORT_DOCK_END.z
  ) <= 0.9;
}

/**
 * 釣り竿を投げるアニメーション (2026/08/15 追加)。
 * 「投げるところが見た目でわからない」との要望を受け、ウキ(マーカー)が
 * プレイヤー側から釣りポイントへ放物線を描いて飛んでいくようすを表現する。
 * 見た目だけの演出で、待ち時間やあたり判定などのゲームロジックには影響しない。
 * 島の桟橋・迷路内の釣りゲート(ステージ6・7)の両方から共通で呼び出せる。
 */
function animateFishingCastArc(marker, fromX, fromZ, toX, toZ, durationMs = 550) {
  if (!marker) return;
  const baseY = marker.position.y;
  const start = performance.now();
  (function step() {
    const t = Math.min(1, (performance.now() - start) / durationMs);
    const ease = 1 - (1 - t) * (1 - t); // ease-out
    marker.position.x = fromX + (toX - fromX) * ease;
    marker.position.z = fromZ + (toZ - fromZ) * ease;
    marker.position.y = baseY + Math.sin(Math.PI * t) * 0.9; // 山なりに飛んで着水
    if (t < 1) {
      requestAnimationFrame(step);
    } else {
      marker.position.set(toX, baseY, toZ);
    }
  })();
}

let fishingIdleTime = 0;

// スマホ操作対応 (2026/08/05 追加): 円形ゲージのポップアップ自体をタップしても
// Zキーと同じ「あわせ」操作になるようにする(押せるボタンが画面上にないと詰む対策)
{
  const ringBoxEl = document.getElementById('fishing-ring-box');
  if (ringBoxEl) {
    ringBoxEl.addEventListener('click', () => {
      if (fishingState === 'bite' && fishingRingCtrl) fishingRingCtrl.press();
    });
  }
}
/** 釣り場マーカーのぷかぷか浮くアニメ */
function updateFishingIdle(dt) {
  fishingIdleTime += dt;
  fishingSpotMarker.position.y = 0.1 + Math.sin(fishingIdleTime * 2.0) * 0.05;
}

// 'idle' (何もしていない) → 'waiting' (竿を投げて待機中) → 'bite' (食いついた、あわせ中)
let fishingState        = 'idle';
let fishingCooldownUntil = 0;
let fishingInteractKeyWasDown = false;
let fishingRingCtrl = null; // 円形タイミングゲージの制御オブジェクト (2026/08/05 追加)
const fishingTalkHintEl = document.getElementById('fishing-talk-hint');

/**
 * 釣りざおを投げるか確認するダイアログ (2026/08/11 追加)
 * 以前はZキーを押した瞬間、無警告でえさを1個消費して釣りを開始していた。
 * 限りある「えさ」を無警告で消費するのはプレイヤーに不親切なので、
 * 他の島の確認ダイアログ(港/どうぐや等)と同じ はい/いいえ 方式にした。
 * つりざお未所持・えさ切れの場合はそもそも確認するまでもないので、
 * 従来どおりトーストで案内するだけにする(確認ダイアログは出さない)。
 * 島の桟橋・迷路内の釣りゲート(ステージ6)の両方から共用できるよう、
 * 「はい」を押した時に実行する処理を pendingFishingStartAction に預ける方式にした。
 */
let fishingStartConfirmOpen = false;
let pendingFishingStartAction = null;
const fishingStartConfirmPanel = document.getElementById('fishing-start-confirm-panel');
const btnFishingStartYes = document.getElementById('btn-fishing-start-yes');
const btnFishingStartNo  = document.getElementById('btn-fishing-start-no');

function showFishingStartConfirm(action) {
  pendingFishingStartAction = action;
  fishingStartConfirmOpen = true;
  if (fishingStartConfirmPanel) fishingStartConfirmPanel.style.display = 'block';
}
function hideFishingStartConfirm() {
  fishingStartConfirmOpen = false;
  pendingFishingStartAction = null;
  if (fishingStartConfirmPanel) fishingStartConfirmPanel.style.display = 'none';
}
if (btnFishingStartYes) {
  btnFishingStartYes.addEventListener('click', () => {
    const action = pendingFishingStartAction;
    hideFishingStartConfirm();
    if (typeof action === 'function') action();
  });
}
if (btnFishingStartNo) {
  btnFishingStartNo.addEventListener('click', () => {
    if (typeof SFX !== 'undefined') SFX.cancel();
    hideFishingStartConfirm();
  });
}

/** 島の桟橋で釣りを始めてよいか確認する(つりざお/えさが無ければ確認せずトースト案内のみ) */
function requestStartFishing() {
  if (fishingState !== 'idle') return;
  if (fishingRodTier <= 0) {
    showToast('つりざおを 持っていないよ。どうぐやの スイートポテトに 相談してみよう！');
    return;
  }
  if (baitCount <= 0) {
    // 2026/08/17 強化: どうぐやが未解放の場合は「ステージを進めれば開く」と案内する
    const shopStage = typeof STAGES !== 'undefined'
      ? STAGES.find(s => s.no === 2)
      : null;
    const shopUnlocked = !shopStage || shopStage.unlocked;
    if (shopUnlocked) {
      showToast('えさが ない！どうぐやで えさを 買ってこよう！');
    } else {
      showToast('えさが ない！ステージを 進めると どうぐやが開くよ。まずは船で ステージに挑戦してみよう！');
    }
    return;
  }
  updateFishUI();
  showFishingStartConfirm(startFishing);
}

function startFishing() {
  if (fishingState !== 'idle') return;
  // 2026/08/04 追加: つりざお・えさが無いと釣りができないようにする
  if (fishingRodTier <= 0) {
    showToast('つりざおを 持っていないよ。どうぐやの スイートポテトに 相談してみよう！');
    return;
  }
  if (baitCount <= 0) {
    showToast('えさが ない！どうぐやで えさを 買ってこよう！');
    return;
  }
  baitCount--;
  window.baitCount = baitCount;
  updateFishUI();
  if (typeof saveGame === 'function') saveGame(false);

  const rod = FISHING_ROD_TIERS[fishingRodTier];
  fishingState = 'waiting';
  showToast('つりざおを なげた……');
  // 2026/08/15 追加: 竿を投げる見た目の演出(ウキがプレイヤー側から釣りポイントへ飛ぶ)
  animateFishingCastArc(fishingSpotMarker, islandPlayer.position.x, islandPlayer.position.z, FISHING_POS.x, FISHING_POS.z);
  const waitMs = rod.waitMin + Math.random() * (rod.waitMax - rod.waitMin); // アタリが来るまでの時間(ランダム、つりざおの段階で短縮)
  setTimeout(() => triggerFishingBite(rod), waitMs);
}

/**
 * 2026/08/19 修正(重大バグ): あたりの発生自体はゲームループとは独立したsetTimeoutで
 * 予約されるため、竿を投げた直後にボックス(#party-modal)やずかん・ガチャなど他の
 * 島メニューを開いてしまうと、その裏で時間が来た瞬間に#fishing-ring-modal(z-index:48)が
 * 問答無用でせり出してきて、開いていたメニュー(z-index:40前後)を覆い隠して割り込んで
 * いた(プレイヤーには何が起きたか分からない、脈絡のないポップアップに見える)。
 * さらに、この間に港から出発してステージ側へ移り、島(#island-overlay)自体が
 * 非表示になっていた場合は、迷路やバトル画面の上に唐突にタイミングリングが
 * 出現するというもっと深刻な事故になっていた。
 * 島から完全に離れていたら魚を静かに諦めさせ、他のメニューが開いている間は
 * 少し待って再チェックすることで、必ず「島にいて、他に何も開いていない」
 * 安全なタイミングでだけリングを表示するようにする。
 */
function triggerFishingBite(rod) {
  if (fishingState !== 'waiting') return; // 途中でリセットされていたら何もしない
  if (!islandOverlayOpen) {
    // 島を離れてしまっていた場合は、リングを他画面に割り込ませず静かに逃がす
    fishingState = 'idle';
    return;
  }
  if (isIslandMenuOpen()) {
    setTimeout(() => triggerFishingBite(rod), 300); // メニューが閉じるまで少し待って再チェック
    return;
  }
  fishingState = 'bite';
  showToast('！！ なにか かかった！ Zで あわせろ！', { suspense: true, duration: 900 });
  openFishingRingUI(rod, (success) => landFish(success));
}

/**
 * 円形タイミングゲージのポップアップを開く (2026/08/05 追加)。
 * 針が成功ゾーンに重なった瞬間にZであわせる。判定確定後にonResult(success)を呼ぶ。
 * 島の釣り場・迷路内の釣りゲート(ステージ6)で共通利用する。
 */
function openFishingRingUI(rod, onResult) {
  const modal   = document.getElementById('fishing-ring-modal');
  const promptEl = document.getElementById('fishing-ring-prompt');
  const wrapEl   = document.getElementById('fishing-ring-wrap');
  const ringEl   = document.getElementById('fishing-ring-el');
  const actionEl = document.getElementById('fishing-ring-action');
  updateFishUI();
  if (!modal || !ringEl || typeof createTimingRing !== 'function') { onResult(true); return; } // 保険: UI/部品が無ければ即成功にして遊びを止めない

  if (promptEl) promptEl.textContent = '…きた！ 今だ！';
  if (wrapEl) wrapEl.style.display = 'flex';
  if (actionEl) actionEl.style.opacity = '1';
  modal.style.display = 'block';

  let hitTimer = null;
  fishingRingCtrl = createTimingRing(ringEl, {
    durationMs: rod.ringSpinMs,
    zoneSizeDeg: rod.zoneSizeDeg,
    ringColor: '#c98a2b',
    onResult: (success) => {
      clearTimeout(hitTimer);
      modal.style.display = 'none';
      fishingRingCtrl = null;
      onResult(success);
    },
  });
  hitTimer = setTimeout(() => {
    if (fishingRingCtrl) fishingRingCtrl.timeout();
  }, rod.hitDurationMs);
}

/** 釣り成功/失敗時: 成功なら魚を1匹獲得する (2026/08/05 修正: 円形ゲージの判定結果を受け取る形に変更) */
function landFish(success) {
  fishingState = 'idle';
  fishingCooldownUntil = performance.now() + 900;
  if (!success) {
    showToast('……にげられた');
    return;
  }
  fishCount += 1;
  fishFoodCount += 1;
  window.fishCount = fishCount;
  window.fishFoodCount = fishFoodCount;
  if (typeof SFX !== 'undefined' && typeof SFX.gacha === 'function') SFX.gacha();
  updateFishUI();
  showToast(`<span style="color:var(--green);">魚を つった！ 食べられる魚 ${fishFoodCount}ひき</span>`);
  if (typeof saveGame === 'function') saveGame(false);
}

/**
 * 釣り場の近接判定+入力処理。updateTakeoProximity()と同じ設計(距離+向き+エッジ検出)。
 * 「あわせ」の瞬間は逃げられたタイミングとシビアに競合するため、必ず釣り場の近くにいる時だけ反応する。
 */
function updateFishingProximity() {
  const dist = Math.hypot(
    islandPlayer.position.x - FISHING_POS.x,
    islandPlayer.position.z - FISHING_POS.z
  );
  const near = dist <= 1.9 && isFacingTarget(FISHING_POS);
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);

  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
    if (fishingTalkHintEl) fishingTalkHintEl.style.display = 'none';
    fishingInteractKeyWasDown = keyDown;
    return;
  }

  const justPressed = keyDown && !fishingInteractKeyWasDown;
  fishingInteractKeyWasDown = keyDown;

  // ヒント表示: 「あわせ」待ち中(bite)は円形ゲージのポップアップ自体が案内を出すので、
  // 吹き出しヒントは重ならないよう隠す。それ以外は通常のヒントを出す。
  // 2026/08/04 追加: つりざお未所持・えさ切れの時もひと目で分かるようにする
  if (fishingTalkHintEl) {
    fishingTalkHintEl.style.display = (near && fishingState === 'idle') ? 'block' : 'none';
    if (fishingRodTier <= 0) {
      fishingTalkHintEl.textContent = 'つりざおが 無い(どうぐやで 買えるよ)';
    } else if (baitCount <= 0) {
      fishingTalkHintEl.textContent = 'えさが 無い(どうぐやで 買えるよ)';
    } else {
      fishingTalkHintEl.textContent = `Z / Enter / Space で つりを する（えさ ${baitCount}こ・食べられる魚 ${fishFoodCount}ひき）`;
    }
  }

  // 2026/08/15 修正(重要バグ): 「あわせ」待ち中(bite)は円形ゲージのモーダルが
  // 画面に出ている間、プレイヤーが釣り場から少し離れたり向きが変わったりしただけで
  // 上のnear判定にひっかかり、Zキーを押しても「あわせ」が反応しなくなっていた。
  // あわせの間はモーダルが唯一の入力先なので、near判定より先にここで処理してしまう。
  if (fishingState === 'bite') {
    if (justPressed && fishingRingCtrl) fishingRingCtrl.press();
    return;
  }

  if (!near || !justPressed) return;

  if (fishingState === 'idle') {
    if (isAnyIslandConfirmOpen()) return; // 2026/08/11 追加: 他の確認ダイアログと重ねて出さない
    if (performance.now() < fishingCooldownUntil) return;
    requestStartFishing();
  }
}

/* ---------------------------------------------------------
   島のリサイズ対応
--------------------------------------------------------- */
function resizeIslandCanvas() {
  const w = islandCanvas.clientWidth  || 400;
  const h = islandCanvas.clientHeight || 400;
  islandRenderer.setSize(w, h, false);
  islandCamera.aspect = w / h;
  islandCamera.updateProjectionMatrix();
}

// 2026/07/30 追加: 「全画面にしてほしい」との指摘への対応。
// window の resize イベントだけに頼っていると、ウィンドウ自体は動かさずに
// レイアウトだけが変わるケース(フォント読み込み後の再計算やDPI/ズームの違いなど)で
// キャンバスのサイズが正しく再計算されないことがあったため、コンテナの実サイズを
// 直接監視するResizeObserverで確実に追従させる。
if (typeof ResizeObserver !== 'undefined') {
  const islandCanvasWrapEl = document.getElementById('island-canvas-wrap');
  if (islandCanvasWrapEl) {
    new ResizeObserver(() => resizeIslandCanvas()).observe(islandCanvasWrapEl);
  }
}

// 噴水・建物との簡易当たり判定 (2026/07/25 追加。円形の障害物として扱う)
const islandObstacles = [
  { x: 0,    z: 0,    r: 2.05 }, // 噴水
  { x: -6.5, z: -2.6, r: 1.15 }, // ガチャの建物
  { x: 6.5,  z: -2.6, r: 1.15 }, // どうぐやの建物
  { x: TAKEO_POS.x, z: TAKEO_POS.z, r: 0.6 }, // タケオさん
  { x: PORT_POS.x,  z: PORT_POS.z,  r: 1.3 }, // 港の桟橋
  { x: 0, z: -6.6, r: 1.05 }, // ダイヤショップの建物
];
function collidesWithIslandObstacles(x, z, margin = 0.42) {
  return islandObstacles.some(o => {
    // 港の円形コリジョンは桟橋の上にもかかっていたため、見た目では通れる
    // 桟橋の入口〜船の手前で止まることがあった。桟橋レーン上では港の
    // オブジェクト衝突だけを無効にし、海へ出られる範囲は既存の桟橋判定に任せる。
    if (o.x === PORT_POS.x && o.z === PORT_POS.z && isOnPortDock(x, z)) return false;
    // 2026/08/17 修正(重要バグ): タケオの当たり判定はislandObstaclesに最初の1回だけ
    // 固定で入っており、takeoNPC.visible = false で姿を消した後も円形コリジョンだけが
    // 残り続けて、いない場所にぶつかり続けていた。見た目(visible)と連動させ、
    // タケオが不在の間はこの障害物を無効にする。
    if (o.x === TAKEO_POS.x && o.z === TAKEO_POS.z && !takeoNPC.visible) return false;
    return Math.hypot(x - o.x, z - o.z) < o.r + margin;
  });
}

/* ---------------------------------------------------------
   島プレイヤー移動 (毎フレーム)
--------------------------------------------------------- */
// 2026/08/02 追加: 漂着オープニング演出中は、通常の移動入力・カメラ追従を止めて
// カットシーン側(playArrivalCutscene)がカメラ・トレーナーの姿勢を専有できるようにする
let openingCutscenePlaying = false;

/**
 * 島マップ上の各種モーダル/メニュー(もちもの・ずかん・パーティ・ガチャ・新規図鑑登録・
 * プルダウンメニュー・食事確認)のどれかが開いているかどうか。
 * (2026/08/11 追加: これまでどのメニューも判定しておらず、例えば「もちもの」画面を
 *  開いたままでもプレイヤーが裏で動けてしまい、港や釣り場の確認ダイアログが
 *  開いているメニューの上に無関係に飛び出してきて邪魔になっていたバグを修正)
 */
function isIslandMenuOpen() {
  const flexOpen = (id) => document.getElementById(id)?.style.display === 'flex';
  return (
    flexOpen('party-modal') ||
    flexOpen('dex-modal') ||
    flexOpen('dex-new-registration') ||
    flexOpen('gacha-modal') ||
    flexOpen('inventory-modal') ||
    // 2026/08/14 追加: 桟橋の釣りでも「あわせ」リング中に歩いて離れられてしまっていたため、
    // main.js側のisFieldMenuOpen()と合わせてこちらにも入れる(fishing-ring-modalはblock表示)
    document.getElementById('fishing-ring-modal')?.style.display === 'block' ||
    !!document.getElementById('island-menu-dropdown-panel')?.classList.contains('open') ||
    (typeof eatConfirmOpen !== 'undefined' && eatConfirmOpen)
  );
}

function updateIslandPlayer(dt) {
  if (openingCutscenePlaying) return;
  refreshIslandTutorialGuide();
  // 2026/08/11 追加: メニューが開いている間はプレイヤー移動・港や釣り場などの
  // 近接確認ダイアログの判定を止める(メニューの裏で移動してしまい、確認ダイアログが
  // メニューの上に脈絡なく飛び出すのを防ぐ)
  if (isIslandMenuOpen()) return;

  let dx = 0, dz = 0;
  if (keys['w'] || keys['arrowup'])    dz -= 1;
  if (keys['s'] || keys['arrowdown'])  dz += 1;
  if (keys['a'] || keys['arrowleft'])  dx -= 1;
  if (keys['d'] || keys['arrowright']) dx += 1;

  if (dx !== 0 || dz !== 0) {
    const len = Math.hypot(dx, dz);
    dx /= len; dz /= len;
    const moveX = dx * ISLAND_PLAYER_SPEED * dt;
    const moveZ = dz * ISLAND_PLAYER_SPEED * dt;

    // 2026/08/12 修正: 従来はX/Zをまとめて1回だけ判定していたため、噴水や建物の
    // 縁に斜めに接触すると移動そのものが完全にキャンセルされ、壁沿いにすべる
    // ことができず操作性が悪かった(「オブジェクト周りにぶつかると操作性が悪くなる」)。
    // X軸・Z軸を別々に判定し、片方だけでも進めるならその分だけ進めることで、
    // 障害物の角に沿ってすべるように移動できるようにする。
    let nx = islandPlayer.position.x;
    let nz = islandPlayer.position.z;
    const tryX = nx + moveX;
    if (!collidesWithIslandObstacles(tryX, nz)) {
      nx = tryX;
    }
    const tryZ = nz + moveZ;
    if (!collidesWithIslandObstacles(nx, tryZ)) {
      nz = tryZ;
    }

    const dist = Math.hypot(nx, nz);
    // 2026/08/11 修正(重要バグ): 桟橋の上(島の外周ISLAND_RADIUSより遠い場所)にいる状態から
    // 横に少しそれて桟橋の判定(isOnFishingDock)を外れた瞬間、この直後の
    // 「ISLAND_RADIUSまで一気に縮める」処理が、遠く沖に出ていたぶんだけ一瞬で
    // 原点方向へ引き戻してしまい、プレイヤーには「ワープした」ように見えていた。
    // 2026/08/17 修正(重要バグ・再発): 上記対策として「桟橋の上にいる場合はその一歩を
    // 丸ごと無効化して足止めする」実装にしていたが、レーン判定(distanceToSegment <= 0.9)は
    // 中心線から0.9ユニット外れた瞬間に完全アウトになる二値判定のため、レーン幅を
    // 狭くすると「桟橋の上でまっすぐ歩いているだけで頻繁に足止めされる」操作性の悪さが
    // 出てしまい、逆にレーン幅を広げると見た目の桟橋(幅1.5ユニット)からはみ出して
    // 海の上を歩けてしまっていた(レーン幅をどちらに振っても問題が出る構造だった)。
    // → 足止めではなく、レーンから外れた分だけ桟橋の中心線(レール)へ寄せる方式に変更。
    // 中心線への射影(closestPointOnSegment)はプレイヤーが進もうとした方向も加味されるため、
    // 多少ズレても前進が止まらず、かつ海へはみ出すこともない。
    // 2026/08/16 追加: 港の桟橋(isOnPortDock)も釣り桟橋とまったく同じ扱いにする。
    if (dist > ISLAND_RADIUS && !isOnFishingDock(nx, nz) && !isOnPortDock(nx, nz)) {
      const wasOnFishingDock = isOnFishingDock(islandPlayer.position.x, islandPlayer.position.z);
      const wasOnPortDock    = isOnPortDock(islandPlayer.position.x, islandPlayer.position.z);
      if (wasOnFishingDock || wasOnPortDock) {
        const rail = wasOnFishingDock
          ? closestPointOnSegment(nx, nz, FISHING_DOCK_APPROACH_START.x, FISHING_DOCK_APPROACH_START.z, FISHING_DOCK_END.x, FISHING_DOCK_END.z)
          : closestPointOnSegment(nx, nz, PORT_DOCK_APPROACH_START.x, PORT_DOCK_APPROACH_START.z, PORT_DOCK_END.x, PORT_DOCK_END.z);
        nx = rail.x;
        nz = rail.z;
      } else {
        nx *= ISLAND_RADIUS / dist;
        nz *= ISLAND_RADIUS / dist;
      }
    }
    islandPlayer.position.x = nx;
    islandPlayer.position.z = nz;
    islandPlayer.rotation.y = Math.atan2(dx, dz);
  }
  updateWalkAnimation(islandPlayer, dt, dx !== 0 || dz !== 0);
  updateItemShopProximity();
  updateDiamondShopProximity();
  updateFusionShopProximity();
  updateTakeoIdle(dt); // 2026/08/02 修正: この呼び出しが誤って消えていたため復元(タケオが待機アニメしなくなっていたバグの原因)
  updateTakeoProximity();
  updateFishingIdle(dt);
  updateFishingProximity();
  updatePortIdle(dt);
  updateIslandTutorialPractice();
  updatePortProximity();

  // カメラ追従 (広場全体を見渡せるよう少し高め・遠めに)
  const targetPos = islandPlayer.position.clone().add(new THREE.Vector3(0, 3.3, 4.3));
  islandCamera.position.lerp(targetPos, 0.1);
  islandCamera.lookAt(islandPlayer.position.clone().add(new THREE.Vector3(0, 0.35, 0)));
}
// 他のクラシックスクリプトからも島シーンを確実に参照できるよう公開する。
window.updateIslandPlayer = updateIslandPlayer;
window.islandRenderer = islandRenderer;
window.islandScene = islandScene;
window.islandCamera = islandCamera;

/* ---------------------------------------------------------
   漂着オープニング演出 (2026/08/02 追加, 15シート No.4/No.5)
   新規プレイ開始時に、既存の島シーンだけで「嵐の海から浜辺に流れ着く」を演出する。
   新規3Dアセットは使わず、islandCamera/islandHemi/islandSun/islandPlayer/waterの
   演出だけで構成している。
--------------------------------------------------------- */
function lerp(a, b, t) { return a + (b - a) * t; }

/**
 * 現在島マップが表示中の時のみ fn を実行する (2026/08/17 追加).
 * setTimeout のコールバックを島限定にガードするためのラッパー。
 * タイマー起動後に画面が切り替わると（ステージへ出発するなど）ダイアログが
 * 迷路中で発火される事故を防ぐ。
 */
function runIfOnIsland(fn) {
  const el = document.getElementById('island-overlay');
  if (el && el.style.display !== 'none') fn();
}

function checkStage9EndingEvent() {
  const stage10 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 10) : null;
  if (!stage10 || !stage10.unlocked) return;
  if (typeof showDialogueOnce !== 'function' || typeof STORY === 'undefined') return;
  showDialogueOnce('seenStage9Ending', STORY.stage9HomecomingEnding, () => {
    // 2026/08/17 修正(バグ): タイマー発火前にステージへ出発すると迷路内で
    // ダイアログが開いてしまう問題を runIfOnIsland() ガードで防ぐ
    setTimeout(() => runIfOnIsland(runStage9PostCredits), 2200); // 「少し間を置いて」の余韻
  });
}

/** checkStage9EndingEvent() から呼ばれるポストクレジット本体。地鳴り+フラッシュ演出つき。 */
function runStage9PostCredits() {
  if (typeof triggerFieldRumble === 'function') triggerFieldRumble();
  // 2026/08/17 修正: 同様に、フラッシュ演出も島画面でのみ発火させる
  setTimeout(() => runIfOnIsland(() => {
    if (typeof triggerScreenFlashGlobal === 'function') triggerScreenFlashGlobal('#2a1830', 0.5);
  }), 900); // 「祭壇が浮かび上がる」あたりのセリフに合わせて、少し遅らせて発火
  showDialogueOnce('seenStage9PostCredits', STORY.stage9PostCredits, () => {
    showToast('海辺に、見知らぬ祭壇が 姿を現した……');
  });
}

function playArrivalCutscene() {
  const fadeEl = document.getElementById('opening-fade');
  const seaOverlayEl = document.getElementById('opening-sea-overlay');
  const uiEls = [
    document.getElementById('island-title'),
    document.getElementById('island-hint'),
    document.getElementById('island-currency'),
    document.getElementById('island-menu-buttons'),
  ].filter(Boolean);

  openingCutscenePlaying = true;
  if (seaOverlayEl) seaOverlayEl.classList.add('active');
  if (typeof SFX !== 'undefined') SFX.bossAppear();

  // 島シーン自体のセットアップは先にやってしまうが、黒画面の裏なのでまだ見えない
  openIslandOverlay();

  // 会話が終わるまでは拠点UI(通貨・メニュー等)を隠しておく
  uiEls.forEach(el => {
    el.style.transition = 'opacity 1s ease';
    el.style.opacity = '0';
  });

  // トレーナーを波打ちぎわ寄りに、うつぶせ風の姿勢で配置
  islandPlayer.position.set(0, 0.22, 11.2);
  islandPlayer.rotation.y = Math.PI;
  islandPlayer.rotation.x = Math.PI / 2.2; // 簡易的な「倒れている」表現
  islandPlayer.rotation.z = 0.12;
  islandPlayer.scale.set(0.42, 0.42, 0.42);

  // 嵐直後を思わせる、暗く青みがかった照明から開始
  const STORM_HEMI_SKY = new THREE.Color(0x223244);
  const STORM_HEMI_GND = new THREE.Color(0x0f1620);
  const CLEAR_HEMI_SKY = new THREE.Color(0xeaf6ff);
  const CLEAR_HEMI_GND = new THREE.Color(0x2f6fae);
  const STORM_SUN_COL  = new THREE.Color(0x3a4a66);
  const CLEAR_SUN_COL  = new THREE.Color(0xfff3d0);
  const STORM_HEMI_I = 0.35, CLEAR_HEMI_I = 0.8;
  const STORM_SUN_I  = 0.12, CLEAR_SUN_I  = 0.5;

  islandHemi.color.copy(STORM_HEMI_SKY);
  islandHemi.groundColor.copy(STORM_HEMI_GND);
  islandHemi.intensity = STORM_HEMI_I;
  islandSun.color.copy(STORM_SUN_COL);
  islandSun.intensity = STORM_SUN_I;

  // カメラは海側の少し高い位置から開始し、砂浜のトレーナーへゆっくり寄っていく
  const CAM_START = new THREE.Vector3(0, 5.6, 15.2);
  const CAM_END   = new THREE.Vector3(0, 2.3, 8.6);
  const LOOK_START = new THREE.Vector3(0, 0.2, 1.8);
  const LOOK_END   = new THREE.Vector3(0, 0.6, 6.1);
  islandCamera.position.copy(CAM_START);
  islandCamera.lookAt(LOOK_START);

  const PAN_MS   = 3600; // カメラが寄り切るまでの時間
  const CLEAR_MS = 2200; // 照明が晴れていく時間(パン後半に重ねる)
  const t0 = performance.now();
  const lookNow = new THREE.Vector3();

  function frame(now) {
    if (!openingCutscenePlaying) return; // 万一途中でスキップされた場合の保険
    const elapsed = now - t0;
    const panT  = Math.min(1, elapsed / PAN_MS);
    const eased = 1 - Math.pow(1 - panT, 3); // ease-out

    islandCamera.position.lerpVectors(CAM_START, CAM_END, eased);
    lookNow.lerpVectors(LOOK_START, LOOK_END, eased);
    islandCamera.lookAt(lookNow);

    // パンの後半で嵐が晴れていく
    const clearStart = Math.max(0, PAN_MS - CLEAR_MS);
    if (elapsed > clearStart) {
      const ct = Math.min(1, (elapsed - clearStart) / CLEAR_MS);
      islandHemi.intensity = lerp(STORM_HEMI_I, CLEAR_HEMI_I, ct);
      islandSun.intensity  = lerp(STORM_SUN_I, CLEAR_SUN_I, ct);
      islandHemi.color.copy(STORM_HEMI_SKY).lerp(CLEAR_HEMI_SKY, ct);
      islandHemi.groundColor.copy(STORM_HEMI_GND).lerp(CLEAR_HEMI_GND, ct);
      islandSun.color.copy(STORM_SUN_COL).lerp(CLEAR_SUN_COL, ct);
    }

    // ひとつ前のフレームから少しだけ揺れて、流れ着いた感じを強める
    const drift = Math.sin(elapsed * 0.0038) * 0.12;
    const seaT = Math.min(1, panT * 0.9);
    const washT = Math.max(0, Math.min(1, (panT - 0.72) / 0.28));
    const washLift = (1 - Math.cos(Math.PI * washT)) * 0.22;
    const cameraSway = Math.sin(elapsed * 0.0045) * 0.14 * (1 - washT) + Math.sin(elapsed * 0.0014) * 0.04 * washT;

    islandPlayer.position.x = lerp(0, drift, seaT) + Math.sin(elapsed * 0.006) * 0.02 * (1 - washT);
    islandPlayer.position.z = lerp(11.2, 6.4, seaT) - washLift * 0.9;
    islandPlayer.position.y = 0.22 + Math.sin(elapsed * 0.0044) * 0.08 + washLift * 0.08;
    islandPlayer.rotation.z = lerp(0.12, 0.02, seaT) + washLift * 0.12;
    islandPlayer.rotation.y = Math.PI + drift * 0.55 + Math.sin(elapsed * 0.002) * 0.03 * (1 - washT);
    water.position.y = -0.08 + Math.sin(elapsed * 0.0022) * 0.04;
    water.material.opacity = 0.72 + Math.sin(elapsed * 0.0018) * 0.08 + washLift * 0.12;
    water.material.color.setHex(washT > 0 ? 0x5aa9e6 : 0x3fa8e0);

    const baseCameraPos = new THREE.Vector3();
    baseCameraPos.lerpVectors(CAM_START, CAM_END, eased);
    baseCameraPos.x += cameraSway;
    baseCameraPos.y += Math.sin(elapsed * 0.0017) * 0.008;
    islandCamera.position.copy(baseCameraPos);

    if (panT < 1) {
      requestAnimationFrame(frame);
    } else {
      // トレーナーを起こして通常の待機ポーズに戻す
      islandPlayer.rotation.x = 0;
      islandPlayer.rotation.z = 0;
      islandPlayer.position.set(0, 0, 3.6);
      islandPlayer.scale.set(0.42, 0.42, 0.42);
      islandCamera.position.copy(CAM_END);

      openingCutscenePlaying = false; // ここから先は通常のカメラ追従・移動入力を許可
      if (seaOverlayEl) seaOverlayEl.classList.remove('active');

      if (typeof showDialogue === 'function' && typeof STORY !== 'undefined' && STORY.opening) {
        showDialogue(STORY.opening, () => {
          uiEls.forEach(el => { el.style.opacity = '1'; });
        });
      } else {
        uiEls.forEach(el => { el.style.opacity = '1'; });
      }
    }
  }

  // 黒画面を数百ms見せてから、その裏でパン演出を開始しつつフェードアウトする
  // 2026/08/02 修正: 以前は style.opacity='1' というインライン指定を残したまま
  // classList.add('hidden')(CSS側のopacity:0)を後から効かせようとしていたが、
  // インラインスタイルはCSSクラスより優先度が高いため永久に不透明のまま(=真っ黒画面が消えない)
  // というバグがあった。opacityの制御をクラスだけに一本化し、最初の1コマだけtransitionを
  // 切って瞬時に真っ黒にしてから、改めてフェードアウトのtransitionをかけ直す。
  if (fadeEl) {
    fadeEl.style.display = 'block';
    fadeEl.style.transition = 'none';
    fadeEl.classList.remove('hidden'); // クラスのみでopacity:1(瞬時に真っ黒)
    void fadeEl.offsetHeight; // 強制リフロー: 上の「transition無し」を確実に一度反映させる
    fadeEl.style.transition = ''; // 以後はCSS本来のtransitionに戻す
    requestAnimationFrame(() => {
      requestAnimationFrame(() => { fadeEl.classList.add('hidden'); }); // ここで1.4sかけて滑らかにフェードアウト
    });
  }
  setTimeout(() => requestAnimationFrame(frame), 300);
}
window.playArrivalCutscene = playArrivalCutscene;

/**
 * ステージ選択画面で「出発する」を押した後に挟む、港から船で少し沖へ出る短い演出
 * (2026/08/17 追加、たくあんたくの提案)。ステージへ行くたびに毎回見る演出になるため、
 * 周回のテンポを崩さないよう合計3.5秒前後(カメラ演出2.7秒+暗転0.6秒×2)に収めている。
 * カメラが船へ寄りながら少し沖へ進んだところで暗転し、その裏でステージ本編の
 * セットアップ(setupFn)を呼んでからフェードインする。
 * @param {function} setupFn - 暗転後に呼び出す、遷移先ステージのセットアップ関数
 */
function playDepartureCutscene(setupFn) {
  const fadeEl = document.getElementById('opening-fade');
  const boat = (islandPort && islandPort.userData) ? islandPort.userData.boat : null;

  closeStageSelectScreen();
  islandOverlayEl.style.display = 'flex'; // 島シーン(港・船)を裏で見せる。以後はanimate()側が描画を再開する
  resizeIslandCanvas();

  // 通常の移動入力・カメラ追従を止める(漂着オープニング演出と同じロック変数を共用)
  openingCutscenePlaying = true;

  // 港から見て沖(島の外側)へ向かう方向。桟橋の向き(rotation.y設定時)と同じ考え方で、
  // 島の中心(0,0)からPORT_POSへ向かうベクトルをそのまま「沖側」として扱う。
  const portLen = Math.hypot(PORT_POS.x, PORT_POS.z) || 1;
  const outX = PORT_POS.x / portLen, outZ = PORT_POS.z / portLen;

  const boatWorldPos = new THREE.Vector3();
  if (boat) boat.getWorldPosition(boatWorldPos);
  else boatWorldPos.set(PORT_POS.x, 0.4, PORT_POS.z); // 船が見つからない場合の保険

  const CAM_START = islandCamera.position.clone();
  const CAM_END = new THREE.Vector3(
    boatWorldPos.x + outX * 1.6, 2.0, boatWorldPos.z + outZ * 1.6 + 2.2
  );
  const LOOK_START = boatWorldPos.clone().add(new THREE.Vector3(0, 0.5, 0));
  const LOOK_END = new THREE.Vector3(
    boatWorldPos.x + outX * 8, 0.5, boatWorldPos.z + outZ * 8
  );

  const boatOriginalX = boat ? boat.position.x : null;
  const boatOriginalZ = boat ? boat.position.z : null;

  const PAN_MS  = 2700; // カメラが船に寄って沖を見せるまでの時間
  const FADE_MS = 600;  // 暗転にかける時間(行き/戻りそれぞれ)
  const t0 = performance.now();
  const lookNow = new THREE.Vector3();

  function frame(now) {
    if (!openingCutscenePlaying) return; // 万一途中でスキップされた場合の保険
    const elapsed = now - t0;
    const panT  = Math.min(1, elapsed / PAN_MS);
    const eased = 1 - Math.pow(1 - panT, 2); // ease-out

    islandCamera.position.lerpVectors(CAM_START, CAM_END, eased);
    lookNow.lerpVectors(LOOK_START, LOOK_END, eased);
    islandCamera.lookAt(lookNow);

    // 船も少しずつ沖へ滑り出していく
    if (boat) {
      boat.position.x = boatOriginalX + outX * eased * 3.2;
      boat.position.z = boatOriginalZ + outZ * eased * 3.2;
      boat.position.y = Math.sin(elapsed * 0.006) * 0.05;
    }

    if (panT < 1) {
      requestAnimationFrame(frame);
      return;
    }

    // 暗転(通常のCSS既定(1.4s)より速い、この演出専用の速さに上書きする)
    if (fadeEl) {
      fadeEl.style.display = 'block';
      fadeEl.style.transition = 'none';
      fadeEl.classList.add('hidden'); // 透明な状態から確実に開始する
      void fadeEl.offsetHeight; // 強制リフロー
      fadeEl.style.transition = `opacity ${FADE_MS}ms ease`;
      requestAnimationFrame(() => fadeEl.classList.remove('hidden')); // 黒くフェードイン
    }

    setTimeout(() => {
      // 船を元の位置へ戻す(暗転中で見えないタイミングで戻すので違和感が出ない)
      if (boat) { boat.position.x = boatOriginalX; boat.position.z = boatOriginalZ; boat.position.y = 0; }

      setupFn();
      closeIslandOverlay();
      openingCutscenePlaying = false; // 通常の移動入力・カメラ追従を再開

      if (fadeEl) {
        fadeEl.style.transition = 'none';
        fadeEl.classList.remove('hidden');
        void fadeEl.offsetHeight;
        fadeEl.style.transition = `opacity ${FADE_MS}ms ease`;
        requestAnimationFrame(() => fadeEl.classList.add('hidden')); // フェードアウトして新しいステージを見せる
      }
    }, FADE_MS + 60);
  }

  requestAnimationFrame(frame);
}
window.playDepartureCutscene = playDepartureCutscene;

/* ---------------------------------------------------------
   島オーバーレイの開閉
--------------------------------------------------------- */
let islandOverlayOpen = true;

const islandOverlayEl = document.getElementById('island-overlay');
const hudEl           = document.getElementById('hud');
const partyPanelEl    = document.getElementById('party-panel');

/* ---------------------------------------------------------
   #party-panel の折りたたみ (2026/08/12 追加)
   探索中、常に全開のパーティカード列がフィールドの視界を塞いでいたとの指摘を受け、
   見出しタップで開閉できるようにした。タッチ端末(スマホ・タブレット)では
   初期状態を折りたたみにして、最初から視界の邪魔にならないようにする。
   PC(マウス操作)では従来通り最初から展開した状態にする。
--------------------------------------------------------- */
const partyPanelHeaderEl = document.getElementById('party-panel-header');
if (partyPanelHeaderEl && partyPanelEl) {
  partyPanelHeaderEl.addEventListener('click', () => {
    partyPanelEl.classList.toggle('collapsed');
  });
  // 2026/08/12 修正: (hover:none)+(pointer:coarse)だけの判定だと、端末/ブラウザに
  // よっては正しく検出できず、スマホなのに展開状態のまま(dpad等と重なって邪魔)になる
  // 報告があったため、画面幅(700px以下)も合わせて判定するようにした。
  // 2026/08/13 修正: main.js で付与される .is-touch-device (ontouchstart/
  // maxTouchPoints による直接判定)もOR条件に加え、メディアクエリが効かない
  // 端末でも確実に初期状態を折りたたみにする
  const looksLikeTouchDevice =
    window.matchMedia('(hover: none) and (pointer: coarse)').matches ||
    window.matchMedia('(max-width: 700px)').matches ||
    document.documentElement.classList.contains('is-touch-device');
  if (looksLikeTouchDevice) {
    partyPanelEl.classList.add('collapsed');
  }
}

/* ---------------------------------------------------------
   スタミナ制度 (2026/07/26 追加, 2026/08/01 胃袋システムへ移行)
   戦闘のたびに1消費し、0になると新しい戦闘に挑めなくなる。
   2026/08/01以降: 壁時計での自動回復・島にもどるだけでの全回復は廃止。
   回復手段は「ボックスの子を食べる」「非常食」のみ(下記 regenStamina は現在は no-op)。
--------------------------------------------------------- */
let stamina         = MAX_STAMINA;
let lastStaminaTick = Date.now();

/**
 * (2026/08/01 廃止: 胃袋システム導入により、壁時計での自動回復は行わない)
 * 「食べなくても待てば解決する」を防ぐための確定仕様(11_胃袋システム シート item7)。
 * 関数自体は既存の呼び出し箇所を壊さないよう残すが、中身は何もしない。
 * 回復は performEatFromBox() / grantEmergencyFood() (js/stomach.js) からのみ行う。
 */
function regenStamina() {
  lastStaminaTick = Date.now();
  // 2026/08/14 追加: 現実1時間経過によるリセットを、次に食べようとした瞬間だけでなく
  // 毎フレームのバッジ表示にも反映させる(こまめに呼ばれても中身は軽い判定のみ)
  if (typeof updateMealCountBadge === 'function') updateMealCountBadge();
}

/** スタミナを消費する (戦闘開始時に呼ぶ) */
function consumeStamina(amount) {
  stamina = Math.max(0, stamina - amount);
  updateStaminaUI();
}

/**
 * 島で全回復する (現在はどこからも呼ばれていない未使用関数)
 * 【注意】胃袋システム(11_胃袋システム item7)は「島に戻るだけで回復できてしまう」ことを
 * 明示的に禁止する仕様なので、今後この関数を安易に呼び出し箇所に繋いでしまわないよう注意。
 */
function restoreStaminaFully() {
  stamina = MAX_STAMINA;
  lastStaminaTick = Date.now();
  updateStaminaUI();
}

/** スタミナ表示を更新する (フィールドHUD・島画面の両方) */
function updateStaminaUI() {
  const text = `${stamina}/${MAX_STAMINA}`;
  const fieldEl  = document.getElementById('stamina-count');
  const islandEl = document.getElementById('stamina-count-island');
  if (fieldEl)  fieldEl.textContent  = text;
  if (islandEl) islandEl.textContent = text;
  const badge = document.getElementById('stamina-badge');
  if (badge) badge.classList.toggle('low', stamina <= 3);
}
updateStaminaUI();

// 他のファイルからも参照できるよう公開
window.regenStamina        = regenStamina;
window.consumeStamina      = consumeStamina;
window.restoreStaminaFully = restoreStaminaFully;

function openIslandOverlay() {
  // 2026/08/17 追加(バグ対策): 島に戻る=ステージ探索の場面が終わるタイミングなので、
  // ここでも世代を進めておく。ステージ内でsetTimeout()予約されたストーリー演出が
  // 島に戻った後に誤発火するのを防ぐ (story.js の scopedStoryTimeout() を参照)。
  if (typeof mazeSceneGeneration === 'number') mazeSceneGeneration++;

  // 2026/08/19 追加(重大バグ対策): ボス撃破後、金の宝箱を取り忘れた場合の保険として
  // scheduleBossReturn()が「N秒後に自動で島へ戻す」setTimeoutを仕込む(battle-ui.js)。
  // ところが、その保険タイマーが発火する前にプレイヤーが「リタイア」等で自力で
  // 先に島へ戻ってしまうと、このタイマーは誰にも解除されないままバックグラウンドに
  // 残り続けていた。そのため、島で買い物をしている最中や、続けて次のステージへ
  // 出発した直後に、忘れた頃になって突然 openIslandOverlay() が二重に発火し、
  // 「しまに戻ってきた！」というトーストと共に、遊んでいる最中の全く別の画面
  // (次のダンジョン探索中など)から問答無用で島へ強制送還されるという事故になっていた。
  // 島へ戻るこの関数を通るタイミングで、その保険タイマーが残っていれば必ず解除する。
  if (typeof bossReturnTimeoutId !== 'undefined' && bossReturnTimeoutId) {
    clearTimeout(bossReturnTimeoutId);
    bossReturnTimeoutId = null;
  }
  if (typeof bossReturnScheduled !== 'undefined') bossReturnScheduled = false;

  // 2026/08/14 追加(防御): ボスの間・回廊入口・宝箱・いやしのいずみ・つり開始など
  // フィールド上の「はい/いいえ」確認ダイアログ(z-index:60)は、状態変数の片付けに
  // 漏れがあると display:block のまま残ることがあり、その場合 #island-overlay(z-index:20)
  // より手前に浮いたまま出てしまう「変なポップ」の原因になる。島に戻るタイミングでは
  // 常にこれらを閉じ、どの経路で島に戻っても迷子のダイアログが残らないようにする。
  ['gate-confirm-panel', 'corridor-confirm-panel', 'chest-confirm-panel',
   'heal-spot-confirm-panel', 'fishing-start-confirm-panel'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  // 2026/08/14 追加(防御): 学びの回廊の鳥居ヒント(corridor-talk-hint)は
  // updateCorridorEntranceProximity()が「近づいた/離れた」でしか出し分けておらず、
  // 回廊クリア直後(入口のすぐ近く)に島へ戻ると display:block が残ったまま
  // 島マップ上に「はなしかける」ヒントが浮いてしまうバグがあったため、
  // 他の確認パネルと同様ここで必ず閉じる。
  if (typeof updateCorridorHint === 'function') updateCorridorHint(false);
  if (typeof gateConfirmOpen !== 'undefined') gateConfirmOpen = false;
  if (typeof corridorGateConfirmOpen !== 'undefined') corridorGateConfirmOpen = false;
  if (typeof chestConfirmOpen !== 'undefined') chestConfirmOpen = false;
  if (typeof healSpotConfirmOpen !== 'undefined') healSpotConfirmOpen = false;
  if (typeof fishingStartConfirmOpen !== 'undefined') fishingStartConfirmOpen = false;

  // 2026/08/10 修正(重要バグ): 学びの回廊(神社アリーナ)の途中でリタイアやボス撃破などにより
  // reloadCurrentStage() を経由せずに島へ戻るケースがあり、その場合 currentMapMode が
  // 'corridor' のまま残ってしまっていた。main.js のボスの間ゲート判定は
  // currentMapMode === 'stage' の時しか動かないため、これが原因で「次のステージに入っても
  // ボスの間のゲートが一切反応しない」という致命的なバグが起きていた。
  // 島に戻るタイミングで必ずリセットし、道半ばの回廊状態も片付ける。
  if (typeof currentMapMode !== 'undefined' && currentMapMode === 'corridor') {
    currentMapMode = 'stage';
    if (typeof shrineGates !== 'undefined') shrineGates = [];
    if (typeof shrineQuizzes !== 'undefined') shrineQuizzes = [];
    if (typeof shrineAnswers !== 'undefined') shrineAnswers = [];
    if (typeof corridorReturnState !== 'undefined') corridorReturnState = null;
    const sq = document.getElementById('shrine-quiz-modal');   if (sq) sq.style.display = 'none';
    const sr = document.getElementById('shrine-result-modal'); if (sr) sr.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
  }
  // 2026/08/10 追加: 証の祭壇(ステージ10)やEXステージの戦闘中にリタイアした場合も、
  // 同じ理由(corridorの時と同様)でcurrentMapModeを必ず'stage'に戻し、道半ばの状態を片付ける。
  if (typeof currentMapMode !== 'undefined' && (currentMapMode === 'altar' || currentMapMode === 'bossArena')) {
    currentMapMode = 'stage';
    if (typeof altarGates !== 'undefined') altarGates = [];
    if (typeof altarReturnTimeoutId !== 'undefined' && altarReturnTimeoutId) {
      clearTimeout(altarReturnTimeoutId);
      altarReturnTimeoutId = null;
    }
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
  }
  islandOverlayOpen = true;
  const stageGuideHintEl = document.getElementById('stage-guide-hint');
  if (stageGuideHintEl) stageGuideHintEl.style.display = 'none';
  islandOverlayEl.style.display = 'flex';
  hudEl.style.display       = 'none';
  document.getElementById('stamina-badge').style.display = 'none';
  // 2026/08/15 追加: ステージ11の「消えゆく灯り」演出(中央だけ見えるスポットライトと
  // 残り時間バッジ)は、どの経路(タイムアウト送還・リタイア・ボス撃破)で島に
  // 戻っても必ず消しておく。ここで片付けないと他ステージ・島の上でも画面が
  // 暗いままになってしまう。
  const stage11VignetteEl = document.getElementById('stage11-vignette');
  if (stage11VignetteEl) stage11VignetteEl.style.display = 'none';
  const stage11TimerBadgeEl = document.getElementById('stage11-timer-badge');
  if (stage11TimerBadgeEl) stage11TimerBadgeEl.style.display = 'none';
  // 2026/08/11 修正(重大バグ): 島の移動もフィールドと同じ keys[] を見ているため
  // スマホの十字キーで動けるはずなのに、ここでdpadごと非表示にしていたため
  // スマホ実機だと島の上で一切操作できなくなっていた。島でも表示したままにする。
  partyPanelEl.style.display = 'none';
  document.getElementById('minimap-wrap').style.display = 'none';
  document.getElementById('minimap-zoom-overlay').style.display = 'none';
  const exploreMenu1 = document.getElementById('explore-menu-buttons'); if (exploreMenu1) exploreMenu1.style.display = 'none';
  minimapZoomOpen = false;
  resizeIslandCanvas();
  // 修正: 以前は (0,0,1.6) が噴水の当たり判定(半径2.05+余白0.42)の内側だったため、
  // ステージクリアで島に戻るたびに噴水にめり込んで動けなくなっていた。
  // 初期スポーン地点と同じ (0,0,3.6) に統一して解消する (2026/07/25 修正)
  islandPlayer.position.set(0, 0, 3.6);
  islandPlayer.rotation.y = Math.PI;
  resetFieldAtmosphere();
  refreshItemShopLockVisual();
  refreshDiamondShopLockVisual();
  refreshFusionShopLockVisual();
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island); // 2026/08/02 修正: この呼び出しが誤って消えていたため復元(音楽が切り替わらないバグの原因)
  const healed = healPartyFully();
  if (typeof regenStamina === 'function') regenStamina();
  if (typeof tickAllFreshness === 'function') tickAllFreshness();
  if (typeof clearActiveFoodPoison === 'function') clearActiveFoodPoison();
  if (healed) showToast('しまで やすんで、なかまが ぜんかいふくした！');
  takeoNPC.visible = !(typeof storyFlags !== 'undefined' && storyFlags.seenTakeoCurseAftermath);
  checkStage4AftermathEvent();
  checkStage9EndingEvent();
}

/**
 * ステージ4クリア後、島に戻ってきた時に一度だけ再生される演出 (2026/07/28 追加)。
 * タケオが姿を消し、その後 残影のカニロードに惨敗、スイートポテトが海の精霊を提案するまでの一連の流れ。
 * ステージ5(次のステージ)が解放済み = ステージ4クリア済みの目印として使う。
 */
function checkStage4AftermathEvent() {
  const stage5 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 5) : null;
  if (!stage5 || !stage5.unlocked) return;
  if (typeof showDialogueOnce !== 'function' || typeof STORY === 'undefined') return;
  showDialogueOnce('seenTakeoCurseAftermath', STORY.takeoCurseAftermath, () => {
    takeoNPC.visible = false;
  });
}




function closeIslandOverlay() {
  islandOverlayOpen = false;
  islandOverlayEl.style.display = 'none';
  hudEl.style.display       = 'block';
  document.getElementById('stamina-badge').style.display = 'flex';
  const mc2 = document.getElementById('mobile-controls'); if (mc2) mc2.style.removeProperty('display');
  // 2026/08/15 修正: 「探索時にパーティ画面が出るのはいらない」との要望を受け、
  // 迷路探索中は常時表示しないようにした(以前はここで'block'にして毎回開いていた)。
  // パーティの様子は探索メニュー(explore-menu-buttons)からいつでも確認できる。
  partyPanelEl.style.display = 'none';
  const exploreMenu2 = document.getElementById('explore-menu-buttons'); if (exploreMenu2) exploreMenu2.style.display = 'flex';
}

/* ---------------------------------------------------------
   ステージ選択画面 (2026/07/30 追加)
   港の船から入る、専用のフルスクリーン画面。ステージごとの絵札を
   グリッドで並べ、選ぶと下部に説明+出発ボタンが出る。
--------------------------------------------------------- */
let stageSelectOpen = false;
const stageSelectScreenEl = document.getElementById('stage-select-screen');
const stageSelectGridEl   = document.getElementById('stage-select-grid');
const stageDetailBarEl    = document.getElementById('stage-detail-bar');
const btnDepart           = document.getElementById('btn-depart') as HTMLButtonElement;
const btnStageSelectExit  = document.getElementById('btn-stage-select-exit');
let selectedStage = null;

// ステージごとのテーマカラー (絵札の背景グラデーションに使う。しまテーマに合わせた配色)
const STAGE_THEME_COLORS = {
  1: ['#ff9fc6', '#ff5f9e'], // ケーキのしま
  2: ['#c98a5a', '#8a5a2e'], // わがしのしま
  3: ['#ffd166', '#ff9f3f'], // フルーツパーラーのしま
  4: ['#ff7a5c', '#d9432a'], // カニ軍団のしま
  5: ['#b28cf0', '#6b3ab0'], // 海の精霊の修行の場
  6: ['#5ac8d8', '#2a7a94'], // 魚介のしま
  7: ['#e8623a', '#7a2010'], // 焼肉のしま
  8: ['#e0a850', '#8a5a2e'], // パン屋さんの島
  9: ['#8a5aa8', '#2a1830'], // カニロードの城
  11: ['#3a1a52', '#0a0612'], // ？？？(深淵) — 2026/08/12 追加。灯りが消えていく世界観に合わせた暗い紫〜黒
  12: ['#3a5a34', '#14241a'], // 不気味な森 — 2026/08/15 追加。苔むした深緑〜黒に近い暗がり
  13: ['#c87954', '#5a2432'], // スイートポテトの記憶 — あまい夕焼けとほろ苦い紫
};
const STAGE_THEME_DEFAULT = ['#9aa3ad', '#5f6870'];

function renderStageSelectGrid() {
  stageSelectGridEl.innerHTML = '';
  // 未解放ステージは番号・名前・テーマも表示しない。
  STAGES.filter(st => st.unlocked).forEach(st => {
    const [c1, c2] = STAGE_THEME_COLORS[st.no] || STAGE_THEME_DEFAULT;
    const tile = document.createElement('div');
    tile.className = 'stage-tile';
    tile.innerHTML = `
      <div class="stage-tile-art" style="background:linear-gradient(150deg, ${c1}, ${c2});">
        <span class="stage-tile-letter">${st.letter}</span>
        <span class="stage-tile-no">STAGE ${st.no}</span>
      </div>
      <div class="stage-tile-name">${st.name}</div>`;
    tile.addEventListener('click', () => selectStage(st, tile));
    stageSelectGridEl.appendChild(tile);
  });
}

function selectStage(st, tileEl) {
  document.querySelectorAll('.stage-tile').forEach(d => d.classList.remove('selected'));
  if (tileEl) tileEl.classList.add('selected');
  selectedStage = st;
  const [c1, c2] = STAGE_THEME_COLORS[st.no] || STAGE_THEME_DEFAULT;

  // 2026/08/17 修正: 見出しバー(#stage-detail-banner)はステージ名+推奨Lvを
  // 見せる色帯に変更したため、ここにはテーマカラーのグラデーションだけを敷く。
  // 実際の戦闘背景イラスト(STAGE_BG_IMAGES)は、代わりに右側のサムネ枠の
  // 背景として使う(添付デザインの「サムネ画像」に相当する見せ方)。
  const bannerEl = document.getElementById('stage-detail-banner');
  bannerEl.style.background = `linear-gradient(150deg, ${c1}, ${c2})`;
  const bgImage = st.unlocked && typeof STAGE_BG_IMAGES !== 'undefined' ? STAGE_BG_IMAGES[st.no] : null;

  // ボスサムネ: そのステージのボスを、既存の3Dモデル→アイコン画像パイプラインで
  // 撮影したものをそのまま使う。取得できない(未解放/ボス無し)場合は絵文字アイコンにフォールバック
  const bossImgEl  = document.getElementById('stage-detail-boss-img') as HTMLImageElement;
  const fallbackEl = document.getElementById('stage-detail-icon-fallback')!;
  const bossWrapEl = document.getElementById('stage-detail-boss-wrap')!;
  fallbackEl.textContent = st.unlocked ? st.letter : '🔒';
  fallbackEl.style.background = `linear-gradient(150deg, ${c1}, ${c2})`;
  bossWrapEl.style.background = bgImage
    ? `url('${bgImage}') center/cover no-repeat`
    : 'var(--paper)';

  let bossIconUrl = null;
  if (st.unlocked && typeof getStageIconMonsterType === 'function') {
    const bossType = getStageIconMonsterType(st.no);
    if (bossType && typeof getMonsterTypeIconUrl === 'function') {
      // bossType(EnemyTypeLike)は models-enemy-types.ts が型付けフェーズ対象外のため
      // buildの有無を静的に保証できない。実体は必ずbuildを持つENEMY_TYPESの要素。
      try { bossIconUrl = getMonsterTypeIconUrl(bossType as any); } catch (e) { bossIconUrl = null; }
    }
  }
  if (bossIconUrl) {
    bossImgEl.src = bossIconUrl;
    bossImgEl.style.display  = 'block';
    fallbackEl.style.display = 'none';
  } else {
    bossImgEl.removeAttribute('src');
    bossImgEl.style.display  = 'none';
    fallbackEl.style.display = 'flex';
  }

  // 推奨Lv/登場モンスターLv帯 (2026/08/17 追加、仕様相談メモ対応)
  const lvBadgeEl    = document.getElementById('stage-detail-lv-badge');
  const monsterLvEl  = document.getElementById('stage-detail-monsterlv');
  if (st.unlocked && typeof getStageLevelInfo === 'function') {
    const lv = getStageLevelInfo(st.no);
    lvBadgeEl.textContent   = `推奨 Lv.${lv.recommended}`;
    lvBadgeEl.style.display = 'inline-block';
    monsterLvEl.textContent   = `🐾 登場モンスター: Lv.${lv.minLv}〜${lv.maxLv}`;
    monsterLvEl.style.display = 'block';
  } else {
    lvBadgeEl.style.display   = 'none';
    monsterLvEl.style.display = 'none';
  }

  document.getElementById('stage-detail-name').textContent = st.unlocked ? `ステージ${st.no}: ${st.name}` : `ステージ${st.no}`;
  document.getElementById('stage-detail-desc').textContent = st.unlocked ? st.desc : 'まだ たんけんできない…';
  btnDepart.textContent = st.unlocked ? '出発する' : 'じゅんびちゅう';
  btnDepart.disabled    = !st.unlocked;

  // 2026/08/17 追加(仕様相談メモ・添付デザイン参考): 出発前のパーティの顔ぶれを
  // 主人公+なかま(最大MAX_PARTY人)のアバター列として見せる。図鑑・パーティ編成と
  // 同じgetFighterIconUrl()をそのまま使い、専用の見た目は用意しない。
  const partyRowEl = document.getElementById('stage-detail-party');
  if (partyRowEl) {
    partyRowEl.innerHTML = '';
    if (st.unlocked && typeof TRAINER !== 'undefined' && typeof getFighterIconUrl === 'function') {
      const fighters = [TRAINER, ...party];
      fighters.forEach(f => {
        const slot = document.createElement('div');
        slot.className = 'stage-detail-party-slot';
        try {
          const img = document.createElement('img');
          img.src = getFighterIconUrl(f);
          img.alt = f.name || '';
          slot.appendChild(img);
        } catch (e) { /* アイコン生成に失敗しても他のスロットの表示は継続する */ }
        partyRowEl.appendChild(slot);
      });
      // なかまが揃っていない残り枠は「空き」として点線の丸で見せる
      for (let i = fighters.length; i < MAX_PARTY + 1; i++) {
        const emptySlot = document.createElement('div');
        emptySlot.className = 'stage-detail-party-slot empty';
        partyRowEl.appendChild(emptySlot);
      }
      partyRowEl.style.display = 'flex';
    } else {
      partyRowEl.style.display = 'none';
    }
  }

  stageDetailBarEl.classList.add('show');
}

// ポップアップを閉じる: ✕ボタン、またはカード外(バックドロップ)クリックで閉じる
// (2026/08/17 追加。バーからポップアップ化したことで、明示的な閉じる手段が必要になったため)
const btnStageDetailClose = document.getElementById('btn-stage-detail-close');
if (btnStageDetailClose) {
  btnStageDetailClose.addEventListener('click', () => {
    stageDetailBarEl.classList.remove('show');
    document.querySelectorAll('.stage-tile').forEach(d => d.classList.remove('selected'));
    selectedStage = null;
  });
}
stageDetailBarEl.addEventListener('click', (e) => {
  if (e.target === stageDetailBarEl) btnStageDetailClose.click();
});

btnDepart.addEventListener('click', () => {
  if (!selectedStage || !selectedStage.unlocked) return;
  if (typeof regenStamina === 'function') regenStamina();
  if (typeof tickAllFreshness === 'function') tickAllFreshness();
  if (typeof stamina !== 'undefined' && stamina <= 0) {
    if (typeof tryGrantEmergencyFood === 'function' && tryGrantEmergencyFood()) {
      return; // 非常食の会話を表示。もう一度「出発する」を押してもらう
    }
    const helpMsg = (typeof getStomachDepletedHelpMessage === 'function')
      ? getStomachDepletedHelpMessage()
      : '胃袋が空っぽ…ボックスの子を食べるか、非常食で満たそう';
    showToast(helpMsg);
    if (typeof SFX !== 'undefined') SFX.cancel();
    return;
  }
  if (typeof consumeStamina === 'function') consumeStamina(STAMINA_COST_STAGE);
  // 食中毒システム (2026/08/01 追加): ステージへの出発タイミングで、食べたときに
  // 内部で確定させておいた食中毒の発動判定を行う (12_食中毒システム シート item2)
  if (typeof onDepartForFoodPoison === 'function') onDepartForFoodPoison();
  // 2026/08/11 追加: 島から改めてこのステージへ出発するたびに「学びの回廊、挑戦済みフラグ」を
  // リセットする。これにより、1階に再入場すれば回廊の鳥居がまた出るようになる
  // (逆に言うと、同じ1階に居続ける間は一度挑戦したら鳥居は消えたまま=無限周回防止)
  if (typeof corridorUsedForStage !== 'undefined') corridorUsedForStage[selectedStage.no] = false;
  // 2026/08/10 修正(バグ): 以前はここが if/else if の決め打ちの羅列で、対応するsetupStageN()が
  // 無いステージ番号(解放だけされて中身が未実装なステージ、例:このあとステージ10が
  // 解放された瞬間)を選ぶと、島画面を閉じたのに何も始まらず操作不能になっていた。
  // reloadCurrentStage()と同じ「関数名をステージ番号から動的に探す」方式に統一し、
  // 該当関数が無い場合は安全に島へ戻すフォールバックを用意する。
  const setupFn = window['setupStage' + selectedStage.no];
  if (typeof setupFn === 'function') {
    // 2026/08/17 追加: 即座に切り替えず、船で港を出るカットシーンを挟んでから
    // ステージのセットアップを呼ぶ(playDepartureCutscene内でclose処理も行う)
    playDepartureCutscene(setupFn);
  } else {
    closeStageSelectScreen();
    closeIslandOverlay();
    showToast('この先は まだ じゅんびちゅう……');
    openIslandOverlay();
  }
});

function openStageSelectScreen() {
  selectedStage = null;
  stageDetailBarEl.classList.remove('show');
  renderStageSelectGrid();
  document.getElementById('island-overlay').style.display = 'none';
  stageSelectScreenEl.style.display = 'block';
  stageSelectOpen = true;
  // 2026/08/14 追加: 証の祭壇(ステージ10)が解放済みのときだけ、EXステージへの近道ボタンを出す
  if (typeof btnOpenExStageSelect !== 'undefined' && btnOpenExStageSelect) {
    const st10 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 10) : null;
    btnOpenExStageSelect.style.display = (st10 && st10.unlocked) ? 'block' : 'none';
  }
  // 2026/08/11 追加: dpad/はなすボタンはz-indexを引き上げた影響で、島以外の
  // この手のフルスクリーンメニューの上にも浮いて出てきてしまうため明示的に隠す
  const mc = document.getElementById('mobile-controls'); if (mc) mc.style.display = 'none';
  const ma = document.getElementById('mobile-action');   if (ma) ma.style.display = 'none';
}

function closeStageSelectScreen() {
  stageSelectScreenEl.style.display = 'none';
  stageSelectOpen = false;
  const mc = document.getElementById('mobile-controls'); if (mc) mc.style.removeProperty('display');
  const ma = document.getElementById('mobile-action');   if (ma) ma.style.removeProperty('display');
}

if (btnStageSelectExit) {
  btnStageSelectExit.addEventListener('click', () => {
    closeStageSelectScreen();
    document.getElementById('island-overlay').style.display = 'block';
  });
}

/* ---------------------------------------------------------
   EXステージ選択画面 (2026/08/14 追加)
   証の祭壇(ステージ10)まで毎回歩いて鳥居を選び直さなくても、通常の
   ステージ選択画面から「⛩️ EXステージに いどむ」ボタンで直接、
   解放/挑戦ができるようにするための専用画面。
--------------------------------------------------------- */
let exStageSelectOpen = false;
const exStageSelectScreenEl = document.getElementById('ex-stage-select-screen');
const exStageSelectGridEl   = document.getElementById('ex-stage-select-grid');
const exStageDetailBarEl    = document.getElementById('ex-stage-detail-bar');
const btnExStageAction      = document.getElementById('btn-ex-stage-action') as HTMLButtonElement;
const btnExStageSelectExit  = document.getElementById('btn-ex-stage-select-exit');
const btnOpenExStageSelect  = document.getElementById('btn-open-ex-stage-select');
let selectedExIdx = null;

function renderExStageSelectGrid() {
  if (!exStageSelectGridEl || typeof EX_STAGES === 'undefined') return;
  exStageSelectGridEl.innerHTML = '';
  EX_STAGES.forEach((ex, i) => {
    const st = exStageState[i];
    if (!st || !st.unlocked) return;
    const theme = (typeof EX_STAGE_COLOR_THEMES !== 'undefined' && EX_STAGE_COLOR_THEMES[i])
      ? EX_STAGE_COLOR_THEMES[i] : [0x9b1fd6, 0xff2d6b];
    const c1 = '#' + theme[0].toString(16).padStart(6, '0');
    const c2 = '#' + theme[1].toString(16).padStart(6, '0');
    const statusIcon = st.cleared ? '🏆' : '⛩️';
    const tile = document.createElement('div');
    tile.className = 'stage-tile';
    tile.style.position = 'relative';
    tile.innerHTML = `
      <span class="ex-stage-tile-status">${statusIcon}</span>
      <div class="stage-tile-art" style="background:linear-gradient(150deg, ${c1}, ${c2});">
        <span class="stage-tile-letter">誓</span>
        <span class="stage-tile-no">EX ${i + 1}</span>
      </div>
      <div class="stage-tile-name">${ex.name}</div>`;
    tile.addEventListener('click', () => selectExStage(i, tile));
    exStageSelectGridEl.appendChild(tile);
  });
}

function selectExStage(exIdx, tileEl) {
  document.querySelectorAll('#ex-stage-select-grid .stage-tile').forEach(d => d.classList.remove('selected'));
  if (tileEl) tileEl.classList.add('selected');
  selectedExIdx = exIdx;
  const ex = EX_STAGES[exIdx];
  const st = exStageState[exIdx];
  const theme = (typeof EX_STAGE_COLOR_THEMES !== 'undefined' && EX_STAGE_COLOR_THEMES[exIdx])
    ? EX_STAGE_COLOR_THEMES[exIdx] : [0x9b1fd6, 0xff2d6b];
  const c1 = '#' + theme[0].toString(16).padStart(6, '0');
  const c2 = '#' + theme[1].toString(16).padStart(6, '0');

  document.getElementById('ex-stage-detail-icon').textContent = st.unlocked ? '誓' : '🔒';
  document.getElementById('ex-stage-detail-icon').style.background = `linear-gradient(150deg, ${c1}, ${c2})`;
  document.getElementById('ex-stage-detail-name').textContent = st.unlocked ? ex.name : `EXステージ ${exIdx + 1}`;

  if (st.unlocked) {
    document.getElementById('ex-stage-detail-desc').textContent = st.cleared
      ? 'クリア済み。もう一度いどんで、金の宝箱をねらおう'
      : 'かてば きんの たからばこが てにはいる';
    btnExStageAction.textContent = st.cleared ? 'もう一度いどむ' : 'いどむ';
    btnExStageAction.disabled = false;
  } else {
    document.getElementById('ex-stage-detail-desc').textContent =
      `証を${EX_STAGE_PROOF_COST}つ ささげて解放できるよ(のこり: ${stageProofs}こ)`;
    btnExStageAction.textContent = '証をささげて解放する';
    btnExStageAction.disabled = stageProofs < EX_STAGE_PROOF_COST;
  }
  exStageDetailBarEl.classList.add('show');
}

if (btnExStageAction) {
  btnExStageAction.addEventListener('click', () => {
    if (selectedExIdx === null) return;
    const st = exStageState[selectedExIdx];
    if (st.unlocked) {
      // 「出発する」と同じ手順(ステージ選択・島オーバーレイを閉じてから遷移)で祭壇の決戦アリーナへ
      closeExStageSelectScreen();
      closeStageSelectScreen();
      closeIslandOverlay();
      if (typeof enterExArena === 'function') enterExArena(selectedExIdx);
    } else {
      if (typeof unlockExStage === 'function') unlockExStage(selectedExIdx);
      // 解放した直後、その場で表示を更新して続けて挑めるようにする
      renderExStageSelectGrid();
      const tiles = document.querySelectorAll('#ex-stage-select-grid .stage-tile');
      selectExStage(selectedExIdx, tiles[selectedExIdx]);
      updateExStageSelectProofUI();
      updateExStageSelectProgressUI();
    }
  });
}

function updateExStageSelectProofUI(): void {
  const el = document.getElementById('ex-stage-select-proof-count');
  if (el) el.textContent = String((typeof stageProofs !== 'undefined') ? stageProofs : 0);
}

/**
 * EXステージ全体の進捗(解放数/クリア数/ステージ11まであと何体か)をまとめて表示する (2026/08/14 追加)。
 * これまでは鳥居1本ずつ現地で確認しないと全体の状況が分からなかったが、
 * この画面を開けば一目で分かるようにする。
 */
function updateExStageSelectProgressUI() {
  const el = document.getElementById('ex-stage-select-progress');
  if (!el || typeof exStageState === 'undefined' || typeof EX_STAGES === 'undefined') return;
  const unlockedCount = exStageState.filter(s => s.unlocked).length;
  const clearedCount  = exStageState.filter(s => s.cleared).length;
  const needed = (typeof EX_STAGES_NEEDED_FOR_STAGE11 !== 'undefined') ? EX_STAGES_NEEDED_FOR_STAGE11 : 7;
  const st11 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 11) : null;

  let stage11Text;
  if (st11 && st11.unlocked) {
    stage11Text = 'ステージ11 解放ずみ！';
  } else {
    const remain = Math.max(0, needed - clearedCount);
    stage11Text = remain > 0
      ? `ステージ11まで あと${remain}体`
      : 'ステージ11が まもなく解放されます';
  }
  el.textContent = `解放: ${unlockedCount}/${EX_STAGES.length}　クリア: ${clearedCount}/${EX_STAGES.length}　${stage11Text}`;
}

function openExStageSelectScreen() {
  if (!exStageSelectScreenEl) return;
  selectedExIdx = null;
  if (exStageDetailBarEl) exStageDetailBarEl.classList.remove('show');
  renderExStageSelectGrid();
  updateExStageSelectProofUI();
  updateExStageSelectProgressUI();
  stageSelectScreenEl.style.display = 'none';
  exStageSelectScreenEl.style.display = 'block';
  exStageSelectOpen = true;
  const mc = document.getElementById('mobile-controls'); if (mc) mc.style.display = 'none';
  const ma = document.getElementById('mobile-action');   if (ma) ma.style.display = 'none';
}

function closeExStageSelectScreen() {
  if (!exStageSelectScreenEl) return;
  exStageSelectScreenEl.style.display = 'none';
  exStageSelectOpen = false;
  // 呼び出し元(通常のステージ選択画面)に戻す。実際に出発する場合はこの直後に
  // closeStageSelectScreen()が呼ばれて上書きされるので問題ない
  if (stageSelectOpen) stageSelectScreenEl.style.display = 'block';
}

if (btnOpenExStageSelect) {
  btnOpenExStageSelect.addEventListener('click', openExStageSelectScreen);
}
if (btnExStageSelectExit) {
  btnExStageSelectExit.addEventListener('click', closeExStageSelectScreen);
}

/* ---------------------------------------------------------
   港 (船) との会話トリガー — 近づいて「はなす」でステージ選択画面へ
--------------------------------------------------------- */
/**
 * 2026/08/11 追加: 島マップの近接確認ダイアログ(港/どうぐや/ダイヤショップ/タケオさんとの会話/
 * 食事確認)のうち、どれか1つでも既に開いているかどうか。
 * どうぐやとダイヤショップの建物が近い、タケオさんの立ち位置と釣り場がそう遠くない、など
 * 立ち位置と向き次第では複数の対象に同時に反応できてしまう場面があり、既にダイアログが
 * 出ている最中に別のダイアログが上から重なって出てしまうことがあった。
 * 各ダイアログを新しく開く前に必ずこの判定を通すことで、常に1つだけしか出ないようにする。
 */
function isAnyIslandConfirmOpen() {
  return (
    portConfirmOpen ||
    shopConfirmOpen ||
    diamondShopConfirmOpen ||
    fusionShopConfirmOpen ||
    fishingStartConfirmOpen ||
    (typeof dialogueOpen !== 'undefined' && dialogueOpen) ||
    (typeof eatConfirmOpen !== 'undefined' && eatConfirmOpen)
  );
}

let portConfirmOpen     = false;
let portPromptAnswered  = false;
let portCooldownUntil   = 0;
const portConfirmPanel  = document.getElementById('port-confirm-panel');
const btnPortYes = document.getElementById('btn-port-yes');
const btnPortNo  = document.getElementById('btn-port-no');

function showPortConfirm() {
  portConfirmOpen = true;
  if (portConfirmPanel) portConfirmPanel.style.display = 'block';
}
function hidePortConfirm() {
  portConfirmOpen = false;
  if (portConfirmPanel) portConfirmPanel.style.display = 'none';
}
if (btnPortYes) {
  btnPortYes.addEventListener('click', () => {
    hidePortConfirm();
    openStageSelectScreen();
  });
}
if (btnPortNo) {
  btnPortNo.addEventListener('click', () => {
    portPromptAnswered = true; // 離れるまでは再度たずねない
    hidePortConfirm();
  });
}

function updatePortProximity() {
  if (stageSelectOpen) return;
  if (performance.now() < portCooldownUntil) return;
  const dist = Math.hypot(
    islandPlayer.position.x - PORT_POS.x,
    islandPlayer.position.z - PORT_POS.z
  );
  if (dist > 2.2) {
    portPromptAnswered = false; // 離れたら次にまた近づいた時にたずね直す
    if (portConfirmOpen) hidePortConfirm();
    return;
  }
  // 2026/08/01 修正: 港(船)の方を向いている時だけ反応するようにする
  // 2026/08/11 修正: 他の確認ダイアログが出ている間は重ねて出さない
  if (!portConfirmOpen && !portPromptAnswered && isFacingTarget(PORT_POS) && !isAnyIslandConfirmOpen()) {
    // 2026/08/13 追加: タケオにまだ会っていない(オープニング直後)なら、船には乗せず引き止める
    if (typeof storyFlags !== 'undefined' && !storyFlags.metTakeo) {
      portPromptAnswered = true; // 離れるまでは連呼しない
      if (typeof showDialogue === 'function' && typeof STORY !== 'undefined' && STORY.takeoBoatBlock) {
        showDialogue(STORY.takeoBoatBlock);
      }
      return;
    }
    showPortConfirm();
  }
}


/* ---------------------------------------------------------
   ガチャモーダル & 装備インベントリ
--------------------------------------------------------- */
const gachaModal    = document.getElementById('gacha-modal');
const gachaResultEl = document.getElementById('gacha-result');

/** プレイヤーの所持装備リスト */
const playerEquipInventory = [];
let currentGachaTab = 'equip';

// 装備の形容詞マッピング
const EQUIP_PREFIXES = {
  1: ['ボロい', 'ふつうの', 'みならいの'],
  2: ['がんじょうな', 'てつの', 'ブロンズ'],
  3: ['かがやく', 'ぎんの', 'シルバー'],
  4: ['まほうの', 'きんの', 'ゴールド'],
  5: ['でんせつの', 'しんぴの', 'プラチナ'],
};

/**
 * 指定レア度の装備アイテムをランダムに1つ生成して返す(所持リストへの追加は呼び出し側で行う)
 * @param {number} rarity - 1〜5
 * @returns {object} 装備アイテム
 */
function createEquipItem(rarity) {
  const part = EQUIP_PARTS[Math.floor(Math.random() * EQUIP_PARTS.length)];
  const prefixes = EQUIP_PREFIXES[rarity];
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
  const partNameMap = { '頭': 'ヘッドギア', '服': 'ウェア', '足': 'ブーツ' };
  const equipName = `${prefix}${partNameMap[part]}`;
  const bonus = EQUIP_STAT_BY_RARITY[rarity];

  return {
    id: performance.now() + Math.random(),
    name: equipName,
    part: part,
    rarity: rarity,
    hpBonus: bonus.hp,
    atkBonus: bonus.atk,
    equippedTo: null, // 誰にも装備されていない
  };
}

/* 2026/07/31 追加: 「ガチャ」「パーティ」をまとめたプルダウンメニューの開閉 */
(() => {
  const toggleBtn = document.getElementById('btn-island-menu-toggle');
  const panel     = document.getElementById('island-menu-dropdown-panel');
  if (!toggleBtn || !panel) return;

  function closeMenu() {
    panel.classList.remove('open');
    toggleBtn.classList.remove('open');
  }
  function toggleMenu() {
    const willOpen = !panel.classList.contains('open');
    panel.classList.toggle('open', willOpen);
    toggleBtn.classList.toggle('open', willOpen);
  }

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMenu();
  });
  // メニュー内のボタンを押したら(ガチャ/パーティが開くので)閉じておく
  panel.addEventListener('click', () => closeMenu());
  // メニュー外をタップ/クリックしたら閉じる
  document.addEventListener('click', (e) => {
    if (!panel.classList.contains('open')) return;
    if (e.target === toggleBtn || panel.contains(e.target as Node)) return;
    closeMenu();
  });
})();

// 2026/08/04 修正(16シートNo.1): 島メニューからの「ガチャ」ボタンは廃止し、
// 学びの回廊(各ステージの入口)経由でのみアクセスできるようにした。
// ここは元は島メニューのガチャボタンのクリック処理だったが、コードを関数化して
// 学びの回廊側からも同じ処理を呼べるようにする。
function openGachaModal() {
  currentGachaTab = 'equip';
  gachaResultEl.textContent = `そうびガチャ: コインを${GACHA_COST_EQUIP}消費して、星${REGULAR_GACHA_MIN_RARITY}以上確定の装備を1つひくよ`;
  gachaModal.style.display = 'flex';
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.gachaBox);
}
window.openGachaModal = openGachaModal;

const openGachaBtnLegacy = document.getElementById('btn-open-gacha'); // 2026/08/04時点でHTML側からは削除済み(廃止方針)
if (openGachaBtnLegacy) openGachaBtnLegacy.addEventListener('click', openGachaModal);

/* ---------------------------------------------------------
   アイテムショップ (どうぐや) — 2026/07/25 追加
   ステージ2クリアで解放。歩いて近づくと自動で入店する。
   (2026/07/27 変更: モーダルポップアップから専用の画面遷移に変更。
    新キャラ「スイートポテト」が売り子として立つ)
--------------------------------------------------------- */
const ITEM_SHOP_POS  = { x: 6.5, z: -2.6 };
const POTION_PRICE   = 15;
const REVIVE_PRICE   = 40; // ふっかつのくすり(2026/07/28 追加: 戦闘中に仲間が倒れても復活できる手段が無いという要望から)
const MP_POTION_PRICE = 20; // MPのくすり(2026/08/14 追加: 「みんなMP回復もほしい」との要望から)
let itemShopCooldownUntil = 0;
let shopConfirmOpen     = false;
let shopPromptAnswered  = false; // 一度「いいえ」を選んだら、離れるまで再度たずねない
const shopConfirmPanel  = document.getElementById('shop-confirm-panel');
const btnShopYes = document.getElementById('btn-shop-yes');
const btnShopNo  = document.getElementById('btn-shop-no');
const itemShopListEl = document.getElementById('item-shop-list');

/* --- どうぐや専用の3Dシーン (カウンターとスイートポテトNPC) --- */
const shopCanvas   = document.getElementById('shop-canvas');
const shopScene    = new THREE.Scene();
const shopCamera   = new THREE.PerspectiveCamera(42, 1, 0.1, 30);
const shopRenderer = new THREE.WebGLRenderer({ canvas: shopCanvas, antialias: true, alpha: true });

shopScene.add(new THREE.HemisphereLight(0xfff3d8, 0x8a5a3a, 0.9));
const shopSun = new THREE.DirectionalLight(0xfff0c8, 0.55);
shopSun.position.set(3, 6, 4);
shopScene.add(shopSun);

// 床
const shopFloor = new THREE.Mesh(
  new THREE.CylinderGeometry(4.2, 4.2, 0.2, 24),
  new THREE.MeshStandardMaterial({ color: 0xd8b478, roughness: 1 })
);
shopFloor.position.y = -0.1;
shopScene.add(shopFloor);

// 奥の壁
const shopBackWall = new THREE.Mesh(
  new THREE.BoxGeometry(9, 4, 0.3),
  new THREE.MeshStandardMaterial({ color: 0xf0dcae, roughness: 1 })
);
shopBackWall.position.set(0, 1.9, -2.6);
shopScene.add(shopBackWall);

// 棚に並んだ商品風の箱 (雰囲気づくり)
[[-3.0, -2.35, 0xe89858], [3.0, -2.35, 0x8ac06a], [-3.4, -2.4, 0xd85a5a]].forEach(([x, z, hex]) => {
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.5, 0.5),
    new THREE.MeshStandardMaterial({ color: hex, roughness: 0.9 })
  );
  crate.position.set(x, 0.25, z);
  shopScene.add(crate);
});

// カウンター (2026/07/27 修正: スイートポテトをちびキャラ化したのに合わせて低めにし、
// 顔がしっかり見えるようにした)
const shopCounter = new THREE.Mesh(
  new THREE.BoxGeometry(3.4, 0.55, 0.7),
  new THREE.MeshStandardMaterial({ color: 0xb98452, roughness: 0.9 })
);
shopCounter.position.set(0, 0.275, -1.1);
shopScene.add(shopCounter);

// スイートポテト (売り子NPC。カウンターの奥に立つ)
const sweetPotatoNPC = buildSweetPotatoNPC();
sweetPotatoNPC.scale.set(0.85, 0.85, 0.85);
sweetPotatoNPC.position.set(0, 0, -1.75);
shopScene.add(sweetPotatoNPC);

// 2026/08/16 修正(再発): 07/27・08/14・08/16と3回カメラの微調整だけで直してきたが
// 毎回どこかの環境で顔が隠れる報告が繰り返されていた。原因を数値で追ったところ、
// これまでのlookAt(y=0.95)は「頭球の中心」を狙っていただけで、実際の顔パーツ
// (目=ローカルy1.0、口=ローカルy0.89、スケール0.85適用で世界座標では目0.85・口0.76)
// より高い位置を注視していたため、口から下は常に画面中央よりかなり下寄りに描画され、
// 商品パネルの上端とのわずかな余白に賭ける不安定な状態になっていた。
// 今回は「lookAtは頭球の中心ではなく実際の顔パーツの中心を狙う」+「カメラを少し
// 引いてモデル自体を一回り小さく映す(=同じズレでも画面上のピクセル差が縮む)」の
// 2本立てで、ピクセル単位の微調整に頼らず根本的に余白を作る。
shopCamera.position.set(0, 1.4, 3.6);
shopCamera.lookAt(0, 0.8, -1.55);

let sweetPotatoIdleTime = 0;
/** スイートポテトの待機アニメ (ゆらゆら+たまに手を振るような動き) */
function updateSweetPotatoIdle(dt) {
  sweetPotatoIdleTime += dt;
  sweetPotatoNPC.position.y = Math.max(0, Math.sin(sweetPotatoIdleTime * 1.4)) * 0.04;
  if (sweetPotatoNPC.userData.armR) {
    sweetPotatoNPC.userData.armR.rotation.x = Math.sin(sweetPotatoIdleTime * 1.1) * 0.12;
  }
}

function resizeShopCanvas() {
  const w = shopCanvas.clientWidth  || 400;
  const h = shopCanvas.clientHeight || 400;
  shopRenderer.setSize(w, h, false);
  shopCamera.aspect = w / h;
  shopCamera.updateProjectionMatrix();
}
window.addEventListener('resize', resizeShopCanvas);

const shopScreenEl   = document.getElementById('shop-screen');
const shopDialogueEl = document.getElementById('shop-dialogue');
const SWEET_POTATO_LINES = [
  'いらっしゃい！ここは なんでも屋の スイートポテトの お店だよ！',
  'きずぐすり、いる？たびの おともに どうぞ！',
  'また きてね〜！',
];

function showShopConfirm() {
  shopConfirmOpen = true;
  if (shopConfirmPanel) shopConfirmPanel.style.display = 'block';
}

function hideShopConfirm() {
  shopConfirmOpen = false;
  if (shopConfirmPanel) shopConfirmPanel.style.display = 'none';
}

if (btnShopYes) {
  btnShopYes.addEventListener('click', () => {
    hideShopConfirm();
    openItemShop();
  });
}
if (btnShopNo) {
  btnShopNo.addEventListener('click', () => {
    shopPromptAnswered = true; // 離れるまでは再度たずねない
    hideShopConfirm();
  });
}

function updateItemShopProximity() {
  if (shopScreenEl.style.display === 'block') return;
  if (performance.now() < itemShopCooldownUntil) return;
  const dist = Math.hypot(
    islandPlayer.position.x - ITEM_SHOP_POS.x,
    islandPlayer.position.z - ITEM_SHOP_POS.z
  );
  if (dist > 1.9) {
    shopPromptAnswered = false; // 離れたら次にまた近づいた時にたずね直す
    if (shopConfirmOpen) hideShopConfirm();
    return;
  }

  // 2026/08/01 修正: ショップの方を向いている時だけ反応するようにする
  if (!isFacingTarget(ITEM_SHOP_POS) && !shopConfirmOpen) return;

  if (isItemShopUnlocked()) {
    // 2026/08/11 修正: 他の確認ダイアログが出ている間は重ねて出さない
    if (!shopConfirmOpen && !shopPromptAnswered && !isAnyIslandConfirmOpen()) showShopConfirm();
  } else {
    itemShopCooldownUntil = performance.now() + 4000;
    showToast('どうぐやは ステージ2をクリアすると 開放されるよ！');
  }
}

/** どうぐや画面の現在のタブ('buy'=購入する / 'sell'=売却する。2026/08/13 追加) */
let itemShopTab = 'buy';

function renderItemShopList() {
  const tabsHtml = `
    <div class="shop-tab-bar">
      <button class="shop-tab-btn ${itemShopTab === 'buy'  ? 'active' : ''}" id="btn-item-shop-tab-buy">購入する</button>
      <button class="shop-tab-btn ${itemShopTab === 'sell' ? 'active' : ''}" id="btn-item-shop-tab-sell">売却する</button>
    </div>`;
  itemShopListEl.innerHTML = tabsHtml + (itemShopTab === 'sell' ? renderItemShopSellRows() : renderItemShopBuyRows());

  const tabBuyBtn  = document.getElementById('btn-item-shop-tab-buy');
  const tabSellBtn = document.getElementById('btn-item-shop-tab-sell');
  if (tabBuyBtn)  tabBuyBtn.addEventListener('click', () => { itemShopTab = 'buy';  renderItemShopList(); });
  if (tabSellBtn) tabSellBtn.addEventListener('click', () => { itemShopTab = 'sell'; renderItemShopList(); });

  if (itemShopTab === 'sell') {
    itemShopListEl.querySelectorAll('.btn-sell-equip').forEach(btn => {
      btn.addEventListener('click', () => sellEquipItem((btn as HTMLElement).dataset.equipId));
    });
    return;
  }

  const buyBtn = document.getElementById('btn-buy-potion');
  if (buyBtn) buyBtn.addEventListener('click', buyPotion);
  const reviveBtn = document.getElementById('btn-buy-revive');
  if (reviveBtn) reviveBtn.addEventListener('click', buyRevive);
  const mpPotionBtn = document.getElementById('btn-buy-mp-potion');
  if (mpPotionBtn) mpPotionBtn.addEventListener('click', buyMpPotion);
  bindFishingGearShopButtons();
}

function renderItemShopBuyRows() {
  const potionCount = (typeof consumables !== 'undefined') ? consumables.potion : 0;
  const reviveCount = (typeof consumables !== 'undefined') ? consumables.revive : 0;
  const mpPotionCount = (typeof consumables !== 'undefined') ? consumables.mpPotion : 0;
  return `
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">きずぐすり</div>
        <div class="shop-item-desc">HP+${typeof POTION_HEAL !== 'undefined' ? POTION_HEAL : 40} かいふく (のこり ${potionCount}こ)</div>
      </div>
      <button class="btn shop-buy-btn" id="btn-buy-potion">${POTION_PRICE}コインで買う</button>
    </div>
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">MPのくすり</div>
        <div class="shop-item-desc">なかま1体の MPを 全回復 (のこり ${mpPotionCount}こ)</div>
      </div>
      <button class="btn shop-buy-btn" id="btn-buy-mp-potion">${MP_POTION_PRICE}コインで買う</button>
    </div>
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">ふっかつのくすり</div>
        <div class="shop-item-desc">たおれた なかまが HP${Math.round((typeof REVIVE_HEAL_PCT !== 'undefined' ? REVIVE_HEAL_PCT : 0.5) * 100)}%で ふっかつ (のこり ${reviveCount}こ)</div>
      </div>
      <button class="btn shop-buy-btn" id="btn-buy-revive">${REVIVE_PRICE}コインで買う</button>
    </div>
    ${renderFishingGearShopRows()}`;
}

/**
 * 売却するタブの中身 (2026/08/13 追加)
 * 手持ち装備(playerEquipInventory)のうち、誰にも装備されていないものだけを売却対象にする。
 * 装備中のものは先にパーティ編成画面で外してから来てね、という案内を出す。
 */
function renderItemShopSellRows() {
  const sellable = playerEquipInventory.filter(eq => !eq.equippedTo);
  const equippedCount = playerEquipInventory.length - sellable.length;

  if (sellable.length === 0) {
    return `
      <div class="shop-item-row">
        <div>
          <div class="shop-item-name">売れる そうびが 無いよ</div>
          <div class="shop-item-desc">${equippedCount > 0 ? 'いま持っているそうびは 全部だれかに装備されてるみたい。パーティ編成画面で外してから来てね' : 'ガチャや食材合成でそうびを手に入れると、ここで売れるようになるよ'}</div>
        </div>
      </div>`;
  }

  return sellable.map(eq => {
    const price = EQUIP_SELL_PRICE_BY_RARITY[eq.rarity] || 5;
    const stars = '★'.repeat(eq.rarity);
    return `
      <div class="shop-item-row">
        <div>
          <div class="shop-item-name">${eq.name}</div>
          <div class="shop-item-desc">${stars} HP+${eq.hpBonus} ATK+${eq.atkBonus}</div>
        </div>
        <button class="btn shop-buy-btn btn-sell-equip" data-equip-id="${eq.id}">${price}コインで売る</button>
      </div>`;
  }).join('');
}

/** 装備1個を売却してコインに変える */
function sellEquipItem(equipId) {
  const idx = playerEquipInventory.findIndex(eq => String(eq.id) === String(equipId));
  if (idx === -1) return;
  const eq = playerEquipInventory[idx];
  if (eq.equippedTo) return; // 装備中は売れない(念のための二重チェック)

  const price = EQUIP_SELL_PRICE_BY_RARITY[eq.rarity] || 5;
  playerEquipInventory.splice(idx, 1);
  coins += price;
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  showToast(`${eq.name} を 売って ${price}コイン手に入れた！`);
  if (shopDialogueEl) shopDialogueEl.textContent = 'まいど！ また 何か持ってきてね';
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList();
}

/**
 * 豆知識クイズ (2026/08/05 追加 / 2026/08/13 移設)。
 * 元は「豆知識の門」というそうびガチャの必須ゲートだったが、学びの回廊(各ステージ入口)が
 * 同じ役割を果たすようになったため、任意のミニゲームとして再利用している。
 * 正解するとコイン少量 or えさ1個をランダムでもらえる(ペナルティ無し)。
 * 1日(ゲーム内時間。鮮度システムと同じHOUR_MS=1ゲーム内日の換算)に数回までの制限あり。
 * 2026/08/13: どうぐや(スイートポテト)に置いていたが、「情報屋」っぽいクイズ出題が
 * スイートポテトのキャラクター性に合っていなかったため、ダイヤショップのイカ商人に移設。
 * 雑学・小ネタを振ってくる物知りキャラという方が「イカしてるねぇ」のノリとも噛み合う。
 */
const QUIZ_DAILY_LIMIT = 3;
let dailyQuizCount    = 0;
let dailyQuizResetAt  = Date.now();

/** 挑戦できる残り回数を返す。ゲーム内で1日経っていたら自動でリセットする */
function getRemainingQuizAttempts() {
  const dayMs = (typeof HOUR_MS !== 'undefined') ? HOUR_MS : 3600000; // 鮮度システムと同じ「現実1時間=ゲーム内1日」換算
  if (Date.now() - dailyQuizResetAt >= dayMs) {
    dailyQuizCount   = 0;
    dailyQuizResetAt = Date.now();
  }
  return Math.max(0, QUIZ_DAILY_LIMIT - dailyQuizCount);
}

function renderShopQuizRow() {
  const remaining = getRemainingQuizAttempts();
  return `
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">🦑 豆知識クイズ</div>
        <div class="shop-item-desc">正解すると コインかえさを もらえるよ (きょうの のこり ${remaining}かい)</div>
      </div>
      <button class="btn shop-buy-btn" id="btn-shop-quiz-start" ${remaining > 0 ? '' : 'disabled'}>いどむ</button>
    </div>`;
}

/** クイズを開始する。問題は既存の豆知識バンクから自動生成(getRandomQuizQuestion)をそのまま使う */
function openShopQuiz() {
  if (getRemainingQuizAttempts() <= 0) {
    showToast('きょうは もう挑戦したよ。また 明日ためそう！');
    return;
  }
  const quiz = (typeof getRandomQuizQuestion === 'function') ? getRandomQuizQuestion() : null;
  if (!quiz) return;

  dailyQuizCount++;
  if (typeof saveGame === 'function') saveGame(false);

  const modal    = document.getElementById('shop-quiz-modal');
  const titleEl  = document.getElementById('shop-quiz-title');
  const qEl      = document.getElementById('shop-quiz-question');
  const optsEl   = document.getElementById('shop-quiz-options');
  const resultEl = document.getElementById('shop-quiz-result');
  const closeBtn = document.getElementById('btn-shop-quiz-close');
  if (!modal || !qEl || !optsEl) return;

  titleEl.textContent  = '🦑 豆知識クイズ';
  qEl.textContent      = quiz.question;
  resultEl.style.display  = 'none';
  closeBtn.style.display  = 'none';
  optsEl.style.display    = 'grid';
  optsEl.innerHTML = quiz.options.map((opt, i) =>
    `<button class="btn quiz-option-btn" data-idx="${i}">${escapeHtml(opt)}</button>`
  ).join('');
  modal.style.display = 'flex';

  optsEl.querySelectorAll('button[data-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const chosen = quiz.options[Number((btn as HTMLElement).dataset.idx)];
      optsEl.style.display = 'none';
      resultEl.style.display = 'block';
      closeBtn.style.display = 'inline-block';

      if (chosen === quiz.correctAnswer) {
        // ランダムでコイン少量 or えさ1個 (2026/08/05: 本人の希望で「ランダムでどちらか」に決定)
        if (Math.random() < 0.5) {
          const coinReward = 15;
          coins += coinReward;
          if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
          resultEl.innerHTML = `せいかい！「${escapeHtml(quiz.correctTitle)}」<br><span style="color:var(--green); font-weight:800;">コイン +${coinReward}</span>`;
        } else {
          baitCount += 1;
          window.baitCount = baitCount;
          resultEl.innerHTML = `せいかい！「${escapeHtml(quiz.correctTitle)}」<br><span style="color:var(--green); font-weight:800;">えさ +1</span>`;
        }
        if (typeof SFX !== 'undefined') SFX.levelUp();
      } else {
        resultEl.innerHTML =
          `ざんねん…正解は「${escapeHtml(quiz.correctAnswer)}」だったよ<br>` +
          `<span style="font-size:11px; opacity:0.8;">${escapeHtml(quiz.correctTitle)}: ${escapeHtml(quiz.question)}</span>`;
        if (typeof SFX !== 'undefined') SFX.captureFail();
      }
      if (typeof saveGame === 'function') saveGame(false);
    }, { once: true });
  });

  closeBtn.onclick = () => {
    modal.style.display = 'none';
    renderDiamondShopList(); // 残り回数の表示を更新
  };
}

/**
 * つりざお(3段階)・えさの購入欄を組み立てる (2026/08/04 追加)。
 * つりざおは持っている最高段階の1つ上だけを「つぎの段階」として表示し、
 * 買うと今の段階を置き換える(下位互換のえさ・釣果はそのまま)。
 */
function renderFishingGearShopRows() {
  let rows = '';
  const nextTier = fishingRodTier + 1;
  if (nextTier < FISHING_ROD_TIERS.length) {
    const rod = FISHING_ROD_TIERS[nextTier];
    rows += `
      <div class="shop-item-row">
        <div>
          <div class="shop-item-name">${rod.name}</div>
          <div class="shop-item-desc">えさ${rod.bundledBait}こ 付属。アタリが早く来て、あわせの猶予も長くなるよ</div>
        </div>
        <button class="btn shop-buy-btn" id="btn-buy-rod">${rod.price}コインで買う</button>
      </div>`;
  } else {
    rows += `
      <div class="shop-item-row">
        <div>
          <div class="shop-item-name">つりざお</div>
          <div class="shop-item-desc">もう さいこう段階の つりざおを 持っているよ！</div>
        </div>
      </div>`;
  }
  if (fishingRodTier > 0) {
    rows += `
      <div class="shop-item-row">
        <div>
          <div class="shop-item-name">えさ (${BAIT_REFILL_AMOUNT}こ入り)</div>
          <div class="shop-item-desc">釣りに使うえさ (のこり ${baitCount}こ)</div>
        </div>
        <button class="btn shop-buy-btn" id="btn-buy-bait">${BAIT_REFILL_PRICE}コインで買う</button>
      </div>`;
  }
  return rows;
}

function bindFishingGearShopButtons() {
  const rodBtn = document.getElementById('btn-buy-rod');
  if (rodBtn) rodBtn.addEventListener('click', buyFishingRod);
  const baitBtn = document.getElementById('btn-buy-bait');
  if (baitBtn) baitBtn.addEventListener('click', buyBait);
}

function buyFishingRod() {
  const nextTier = fishingRodTier + 1;
  const rod = FISHING_ROD_TIERS[nextTier];
  if (!rod) return;
  if (coins < rod.price) {
    showToast('コインが たりないよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'あちゃー、コインが たりないみたいだね…';
    return;
  }
  coins -= rod.price;
  fishingRodTier = nextTier;
  baitCount += rod.bundledBait;
  window.fishingRodTier = fishingRodTier;
  window.baitCount = baitCount;
  updateCurrencyUI();
  showToast(`${rod.name} を 手に入れた！`);
  if (shopDialogueEl) shopDialogueEl.textContent = 'その竿なら いい魚が つれそうだね！';
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList();
}

function buyBait() {
  if (coins < BAIT_REFILL_PRICE) {
    showToast('コインが たりないよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'あちゃー、コインが たりないみたいだね…';
    return;
  }
  coins -= BAIT_REFILL_PRICE;
  baitCount += BAIT_REFILL_AMOUNT;
  window.baitCount = baitCount;
  updateCurrencyUI();
  showToast(`えさを ${BAIT_REFILL_AMOUNT}こ 手に入れた！`);
  if (shopDialogueEl) shopDialogueEl.textContent = '新鮮なえさだよ、釣れるといいね！';
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList();
}

function buyPotion() {
  if (coins < POTION_PRICE) {
    showToast('コインが たりないよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'あちゃー、コインが たりないみたいだね…';
    return;
  }
  coins -= POTION_PRICE;
  if (typeof consumables !== 'undefined') consumables.potion++;
  updateCurrencyUI();
  showToast('きずぐすりを 買った！');
  if (shopDialogueEl) shopDialogueEl.textContent = 'まいど！だいじに つかってね！';
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList();
}

function buyRevive() {
  if (coins < REVIVE_PRICE) {
    showToast('コインが たりないよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'あちゃー、コインが たりないみたいだね…';
    return;
  }
  coins -= REVIVE_PRICE;
  if (typeof consumables !== 'undefined') consumables.revive++;
  updateCurrencyUI();
  showToast('ふっかつのくすりを 買った！');
  if (shopDialogueEl) shopDialogueEl.textContent = 'いざという時のお守りだよ。持っておいて損はないさ！';
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList();
}

/** MPのくすりを購入する (2026/08/14 追加: 「みんなMP回復もほしい」との要望から) */
function buyMpPotion() {
  if (coins < MP_POTION_PRICE) {
    showToast('コインが たりないよ！');
    if (shopDialogueEl) shopDialogueEl.textContent = 'あちゃー、コインが たりないみたいだね…';
    return;
  }
  coins -= MP_POTION_PRICE;
  if (typeof consumables !== 'undefined') consumables.mpPotion++;
  updateCurrencyUI();
  showToast('MPのくすりを 買った！');
  if (shopDialogueEl) shopDialogueEl.textContent = 'とくぎを たくさん つかいたい時に どうぞ！';
  if (typeof saveGame === 'function') saveGame(false);
  renderItemShopList();
}

function openItemShop() {
  document.getElementById('island-overlay').style.display = 'none';
  shopScreenEl.style.display = 'block';
  resizeShopCanvas();
  itemShopTab = 'buy'; // 2026/08/13 追加: 入店するたびに購入タブから開始
  renderItemShopList();
  shopDialogueEl.textContent = SWEET_POTATO_LINES[Math.floor(Math.random() * SWEET_POTATO_LINES.length)];
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.shop);
  // 2026/08/11 追加: dpad/はなすボタンがショップ画面の上にも浮いて出てしまうため隠す
  const mc = document.getElementById('mobile-controls'); if (mc) mc.style.display = 'none';
  const ma = document.getElementById('mobile-action');   if (ma) ma.style.display = 'none';
  // 2026/08/17 追加: 3Dシーンのカメラ任せだと環境差で顔が隠れることがあるため、
  // 確実に見える顔アイコンを別途セットする(「顔が隠れる」問題の根本対応)
  setShopNpcPortrait('shop-npc-portrait-img', 'sweetpotato', (typeof buildSweetPotatoNPC === 'function') ? buildSweetPotatoNPC : null);

  // 2026/08/14 追加: どうぐやに初めて入ったときだけ、スイートポテトが自己紹介+お店の説明をしてくれる
  if (typeof storyFlags !== 'undefined' && !storyFlags.seenItemShopMerchantIntro
      && typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined') {
    showDialogueOnce('seenItemShopMerchantIntro', STORY.itemShopMerchantIntro);
  }
  if (typeof storyFlags !== 'undefined' && storyFlags.sweetPotatoJoined
      && !storyFlags.seenSweetPotatoIslandAfterJoin
      && typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.sweetPotatoIslandAfterJoin) {
    showDialogueOnce('seenSweetPotatoIslandAfterJoin', STORY.sweetPotatoIslandAfterJoin);
  }
}

/**
 * ショップNPCの顔アイコンを固定表示の<img>にセットする共通ヘルパー (2026/08/17 追加)。
 * 既存のgetPortraitIconUrl()(会話ウィンドウの顔アイコンと同じ仕組み)をそのまま流用し、
 * 3Dシーンのカメラ位置に関係なく確実に顔が見えるようにする。
 * @param {string} imgId - 対象<img>のid
 * @param {string} cacheKey - getPortraitIconUrlのキャッシュキー
 * @param {function|null} buildModelFn - NPCモデルを作る関数
 */
function setShopNpcPortrait(imgId, cacheKey, buildModelFn) {
  const imgEl = document.getElementById(imgId) as HTMLImageElement | null;
  if (!imgEl || typeof getPortraitIconUrl !== 'function' || !buildModelFn) return;
  try {
    const url = getPortraitIconUrl(cacheKey, buildModelFn);
    if (url) {
      imgEl.src = url;
      imgEl.style.display = 'block';
    }
  } catch (e) { /* 取得に失敗しても顔アイコンが出ないだけで、ショップ自体は続行する */ }
}

function closeItemShop() {
  shopScreenEl.style.display = 'none';
  document.getElementById('island-overlay').style.display = 'block';
  itemShopCooldownUntil = performance.now() + 1500; // 閉じた直後に再入店しないように
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island);
  const mc = document.getElementById('mobile-controls'); if (mc) mc.style.removeProperty('display');
  const ma = document.getElementById('mobile-action');   if (ma) ma.style.removeProperty('display');
}
document.getElementById('btn-shop-exit').addEventListener('click', closeItemShop);

window.shopRenderer = shopRenderer;
window.shopScene    = shopScene;
window.shopCamera   = shopCamera;
window.updateSweetPotatoIdle = updateSweetPotatoIdle;

/* ---------------------------------------------------------
   ダイヤショップ (2026/08/02 追加。ステージ4クリアで解放。
   イカ商人が、ダイヤ限定の特別なアイテムを2種類だけ売っている)
--------------------------------------------------------- */
const DIAMOND_SHOP_POS = { x: 0, z: -6.6 }; // 2026/08/05修正: (-4.3,-4.2)→(0,-6.6)。ガチャの真下から噴水の裏(やや遠め)へ移動し、三角形の配置にした
let diamondShopCooldownUntil   = 0;
let diamondShopConfirmOpen     = false;
let diamondShopPromptAnswered  = false;
const diamondShopConfirmPanel  = document.getElementById('diamond-shop-confirm-panel');
const btnDiamondShopYes = document.getElementById('btn-diamond-shop-yes');
const btnDiamondShopNo  = document.getElementById('btn-diamond-shop-no');
const diamondShopListEl = document.getElementById('diamond-shop-list');
const diamondShopScreenEl   = document.getElementById('diamond-shop-screen');
const diamondShopDialogueEl = document.getElementById('diamond-shop-dialogue');
const btnDiamondShopExit = document.getElementById('btn-diamond-shop-exit');
const diamondShopCanvas   = document.getElementById('diamond-shop-canvas');
const diamondShopUiReady = !!(diamondShopCanvas && diamondShopConfirmPanel && diamondShopListEl && btnDiamondShopYes && btnDiamondShopNo && diamondShopScreenEl && diamondShopDialogueEl && btnDiamondShopExit);

let diamondShopScene = null;
let diamondShopCamera = null;
let diamondShopRenderer = null;

/* --- ダイヤショップ専用の3Dシーン (どうぐやと同じ構造。カウンター+イカ商人) --- */
if (diamondShopCanvas) {
  diamondShopScene  = new THREE.Scene();
  diamondShopCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 30);
  diamondShopRenderer = new THREE.WebGLRenderer({ canvas: diamondShopCanvas, antialias: true, alpha: true });

  diamondShopScene.add(new THREE.HemisphereLight(0xd8e8ff, 0x3a2a6a, 0.9));
  const diamondShopSun = new THREE.DirectionalLight(0xd8c8ff, 0.55);
  diamondShopSun.position.set(3, 6, 4);
  diamondShopScene.add(diamondShopSun);

  const diamondShopFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 4.2, 0.2, 24),
    new THREE.MeshStandardMaterial({ color: 0x6b53b8, roughness: 1 })
  );
  diamondShopFloor.position.y = -0.1;
  diamondShopScene.add(diamondShopFloor);

  const diamondShopBackWall = new THREE.Mesh(
    new THREE.BoxGeometry(9, 4, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xa99be0, roughness: 1 })
  );
  diamondShopBackWall.position.set(0, 1.9, -2.6);
  diamondShopScene.add(diamondShopBackWall);

  // 棚に並んだ宝石風の小さな飾り(雰囲気づくり)
  [[-3.0, -2.35, 0x7fe3ff], [3.0, -2.35, 0xffb3e6], [-3.4, -2.4, 0xb3ffcf]].forEach(([x, z, hex]) => {
    const gemDeco = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28),
      new THREE.MeshStandardMaterial({ color: hex, flatShading: true, emissive: hex, emissiveIntensity: 0.25 })
    );
    gemDeco.position.set(x, 0.3, z);
    diamondShopScene.add(gemDeco);
  });

  const diamondShopCounter = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.55, 0.7),
    new THREE.MeshStandardMaterial({ color: 0x4a3a8a, roughness: 0.9 })
  );
  diamondShopCounter.position.set(0, 0.275, -1.1);
  diamondShopScene.add(diamondShopCounter);

  // イカ商人 (売り子NPC。カウンターの奥に立つ)
  const squidMerchantNPC = buildSquidMerchantNPC();
  squidMerchantNPC.scale.set(0.85, 0.85, 0.85);
  squidMerchantNPC.position.set(0, 0, -1.75);
  diamondShopScene.add(squidMerchantNPC);

  // 2026/08/16 修正: どうぐや・シャッフルさんの店で発覚した「顔が見えない」問題と、
  // カメラ設定(奥行き2.2・lookAt y:0.78)も目の高さ(y≈1.0)もほぼ同一だったため、
  // まだ報告はないが同じ原因で顔が隠れている可能性が高いと判断し、同じ修正を先回りで適用する。
  diamondShopCamera.position.set(0, 1.35, 2.9);
  diamondShopCamera.lookAt(0, 0.95, -1.55);
}

let squidMerchantIdleTime = 0;
/** イカ商人の待機アニメ (ぷかぷか浮くように上下+触腕をゆらす) */
function updateSquidMerchantIdle(dt) {
  if (!diamondShopScene || !diamondShopUiReady) return;
  squidMerchantIdleTime += dt;
  const squidMerchantNPC = diamondShopScene.children.find(child => child.userData && child.userData.isSquidMerchant);
  if (!squidMerchantNPC) return;
  squidMerchantNPC.position.y = Math.max(0, Math.sin(squidMerchantIdleTime * 1.2)) * 0.06;
  if (squidMerchantNPC.userData.legL) squidMerchantNPC.userData.legL.rotation.z = Math.sin(squidMerchantIdleTime * 1.6) * 0.15;
  if (squidMerchantNPC.userData.legR) squidMerchantNPC.userData.legR.rotation.z = -Math.sin(squidMerchantIdleTime * 1.6) * 0.15;
}

function resizeDiamondShopCanvas() {
  if (!diamondShopCanvas || !diamondShopRenderer || !diamondShopCamera) return;
  const w = diamondShopCanvas.clientWidth  || 400;
  const h = diamondShopCanvas.clientHeight || 400;
  diamondShopRenderer.setSize(w, h, false);
  diamondShopCamera.aspect = w / h;
  diamondShopCamera.updateProjectionMatrix();
}
window.addEventListener('resize', resizeDiamondShopCanvas);

// イカ商人のセリフ (ダジャレ気味のキャラ付け。2026/08/02 追加)
const SQUID_MERCHANT_LINES = [
  'いらっしゃい〜！ここは ダイヤ専門の ちょっと特別な お店だよ！',
  'youの買い物、イカしてるねぇ〜！',
  'ダイヤは なかなか手に入らない から、ここぞという時に つかってね！',
  '暇な時は 豆知識クイズにでも 挑戦してって！イカした 雑学、仕入れてあるよ〜！',
  'また きてね〜、イカ商人でした！',
];

function showDiamondShopConfirm() {
  if (!diamondShopUiReady) return;
  diamondShopConfirmOpen = true;
  if (diamondShopConfirmPanel) diamondShopConfirmPanel.style.display = 'block';
}

function hideDiamondShopConfirm() {
  if (!diamondShopUiReady) return;
  diamondShopConfirmOpen = false;
  if (diamondShopConfirmPanel) diamondShopConfirmPanel.style.display = 'none';
}

if (diamondShopUiReady) {
  btnDiamondShopYes.addEventListener('click', () => {
    hideDiamondShopConfirm();
    openDiamondShop();
  });
  btnDiamondShopNo.addEventListener('click', () => {
    diamondShopPromptAnswered = true;
    hideDiamondShopConfirm();
  });
}

function updateDiamondShopProximity() {
  if (!diamondShopUiReady) return;
  if (diamondShopScreenEl.style.display === 'block') return;
  if (performance.now() < diamondShopCooldownUntil) return;
  const dist = Math.hypot(
    islandPlayer.position.x - DIAMOND_SHOP_POS.x,
    islandPlayer.position.z - DIAMOND_SHOP_POS.z
  );
  if (dist > 1.9) {
    diamondShopPromptAnswered = false;
    if (diamondShopConfirmOpen) hideDiamondShopConfirm();
    return;
  }

  if (!isFacingTarget(DIAMOND_SHOP_POS) && !diamondShopConfirmOpen) return;

  if (isDiamondShopUnlocked()) {
    // 2026/08/11 修正: 他の確認ダイアログが出ている間は重ねて出さない
    if (!diamondShopConfirmOpen && !diamondShopPromptAnswered && !isAnyIslandConfirmOpen()) showDiamondShopConfirm();
  } else {
    diamondShopCooldownUntil = performance.now() + 4000;
    showToast(`ダイヤショップは ステージ${DIAMOND_SHOP_UNLOCK_STAGE}をクリアすると 開放されるよ！`);
  }
}

function renderDiamondShopList() {
  if (!diamondShopUiReady) return;
  const insuranceCount = (typeof consumables !== 'undefined') ? consumables.catchInsurance : 0;
  diamondShopListEl.innerHTML = `
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">もういっかい！</div>
        <div class="shop-item-desc">捕獲失敗を その場で成功あつかいにできる(のこり ${insuranceCount}こ)</div>
      </div>
      <button class="btn shop-buy-btn" id="btn-buy-catch-insurance">ダイヤ${DIAMOND_CATCH_INSURANCE_PRICE}こで買う</button>
    </div>
    ${renderShopQuizRow()}`;
  const insuranceBtn = document.getElementById('btn-buy-catch-insurance');
  if (insuranceBtn) insuranceBtn.addEventListener('click', buyCatchInsurance);
  const quizBtn = document.getElementById('btn-shop-quiz-start');
  if (quizBtn) quizBtn.addEventListener('click', openShopQuiz);
}

function buyCatchInsurance() {
  if (!diamondShopUiReady) return;
  if (diamonds < DIAMOND_CATCH_INSURANCE_PRICE) {
    showToast('ダイヤが たりないよ！');
    if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'おっと、ダイヤが たりないみたいだね…';
    return;
  }
  diamonds -= DIAMOND_CATCH_INSURANCE_PRICE;
  if (typeof consumables !== 'undefined') consumables.catchInsurance++;
  updateCurrencyUI();
  showToast('「もういっかい！」を 買った！');
  if (diamondShopDialogueEl) diamondShopDialogueEl.textContent = 'レアな子を逃したくない時にどうぞ！';
  if (typeof saveGame === 'function') saveGame(false);
  renderDiamondShopList();
}

function openDiamondShop() {
  if (!diamondShopUiReady) return;
  document.getElementById('island-overlay').style.display = 'none';
  diamondShopScreenEl.style.display = 'block';
  resizeDiamondShopCanvas();
  renderDiamondShopList();
  diamondShopDialogueEl.textContent = SQUID_MERCHANT_LINES[Math.floor(Math.random() * SQUID_MERCHANT_LINES.length)];
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.shop);
  // 2026/08/11 追加: dpad/はなすボタンがダイヤショップ画面の上にも浮いて出てしまうため隠す
  const mc = document.getElementById('mobile-controls'); if (mc) mc.style.display = 'none';
  const ma = document.getElementById('mobile-action');   if (ma) ma.style.display = 'none';
  // 2026/08/17 追加: 顔が隠れる問題の根本対応(どうぐやと同じ仕組み)
  setShopNpcPortrait('diamond-shop-npc-portrait-img', 'squidmerchant', (typeof buildSquidMerchantNPC === 'function') ? buildSquidMerchantNPC : null);

  // 2026/08/14 追加: ダイヤショップに初めて入ったときだけ、イカ商人が自己紹介+お店の説明をしてくれる
  if (typeof storyFlags !== 'undefined' && !storyFlags.seenDiamondShopMerchantIntro
      && typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined') {
    showDialogueOnce('seenDiamondShopMerchantIntro', STORY.diamondShopMerchantIntro);
  }
}

function closeDiamondShop() {
  if (!diamondShopUiReady) return;
  diamondShopScreenEl.style.display = 'none';
  document.getElementById('island-overlay').style.display = 'block';
  diamondShopCooldownUntil = performance.now() + 1500;
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island);
  const mc = document.getElementById('mobile-controls'); if (mc) mc.style.removeProperty('display');
  const ma = document.getElementById('mobile-action');   if (ma) ma.style.removeProperty('display');
}
if (btnDiamondShopExit) {
  btnDiamondShopExit.addEventListener('click', closeDiamondShop);
}

window.diamondShopRenderer = diamondShopRenderer;
window.diamondShopScene    = diamondShopScene;
window.diamondShopCamera   = diamondShopCamera;
window.updateSquidMerchantIdle = updateSquidMerchantIdle;

/* ---------------------------------------------------------
   食材合成屋 (2026/08/13 追加)
   「ガチャの建物」が誰も入れない書き割りだった問題への対応として新設。
   手持ちの仲間2体をかけあわせて、ランダムな新しい仲間1体を生み出すミニゲーム。
   学びの回廊のガチャは「無料のボーナスルート」として残し、こちらはコインでいつでも
   遊べる通常入口という役割分担。どうぐや/ダイヤショップと同じ構造を踏襲している。
--------------------------------------------------------- */
const FUSION_SHOP_POS = { x: -6.5, z: -2.6 }; // 既存の「ガチャの建物」と同じ座標をそのまま流用
let fusionShopCooldownUntil  = 0;
let fusionShopConfirmOpen    = false;
let fusionShopPromptAnswered = false;
const fusionShopConfirmPanel = document.getElementById('fusion-shop-confirm-panel');
const btnFusionShopYes  = document.getElementById('btn-fusion-shop-yes');
const btnFusionShopNo   = document.getElementById('btn-fusion-shop-no');
const fusionShopListEl  = document.getElementById('fusion-shop-list');
const fusionShopScreenEl    = document.getElementById('fusion-shop-screen');
const fusionShopDialogueEl  = document.getElementById('fusion-shop-dialogue');
const btnFusionShopExit = document.getElementById('btn-fusion-shop-exit');
const fusionShopCanvas  = document.getElementById('fusion-shop-canvas');
const fusionShopUiReady = !!(fusionShopCanvas && fusionShopConfirmPanel && fusionShopListEl && btnFusionShopYes && btnFusionShopNo && fusionShopScreenEl && fusionShopDialogueEl && btnFusionShopExit);

let fusionShopScene = null;
let fusionShopCamera = null;
let fusionShopRenderer = null;

/* --- 食材合成屋専用の3Dシーン (どうぐや/ダイヤショップと同じ構造。合成釜のカウンター+シャッフルさん) --- */
if (fusionShopCanvas) {
  fusionShopScene  = new THREE.Scene();
  fusionShopCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 30);
  fusionShopRenderer = new THREE.WebGLRenderer({ canvas: fusionShopCanvas, antialias: true, alpha: true });

  fusionShopScene.add(new THREE.HemisphereLight(0xffe8c8, 0x5a2a18, 0.9));
  const fusionShopSun = new THREE.DirectionalLight(0xffd8a8, 0.6);
  fusionShopSun.position.set(3, 6, 4);
  fusionShopScene.add(fusionShopSun);

  const fusionShopFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 4.2, 0.2, 24),
    new THREE.MeshStandardMaterial({ color: 0xb87a48, roughness: 1 })
  );
  fusionShopFloor.position.y = -0.1;
  fusionShopScene.add(fusionShopFloor);

  const fusionShopBackWall = new THREE.Mesh(
    new THREE.BoxGeometry(9, 4, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xd9a56c, roughness: 1 })
  );
  fusionShopBackWall.position.set(0, 1.9, -2.6);
  fusionShopScene.add(fusionShopBackWall);

  // 棚に並んだ食材風の小さな飾り(雰囲気づくり)
  [[-3.0, -2.35, 0xff6f6f], [3.0, -2.35, 0xffd35a], [-3.4, -2.4, 0x7fd0ff]].forEach(([x, z, hex]) => {
    const ingredientDeco = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 10),
      new THREE.MeshStandardMaterial({ color: hex, flatShading: true })
    );
    ingredientDeco.position.set(x, 0.3, z);
    fusionShopScene.add(ingredientDeco);
  });

  const fusionShopCounter = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.55, 0.7),
    new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.9 })
  );
  fusionShopCounter.position.set(0, 0.275, -1.1);
  fusionShopScene.add(fusionShopCounter);

  // シャッフルさん (売り子NPC。カウンターの奥に立つ)
  const fusionMerchantNPC = buildFusionMerchantNPC();
  fusionMerchantNPC.scale.set(0.85, 0.85, 0.85);
  fusionMerchantNPC.position.set(0, 0, -1.75);
  fusionShopScene.add(fusionMerchantNPC);

  // 2026/08/16 修正(たくあんたく報告): どうぐやと同じ「顔が見えない」問題のため、
  // 同じ考え方でカメラを引いて頭を上寄りにフレーミングし直す。
  fusionShopCamera.position.set(0, 1.35, 2.9);
  fusionShopCamera.lookAt(0, 0.95, -1.55);
}

let fusionMerchantIdleTime = 0;
/** シャッフルさんの待機アニメ (鍋のふたがふわふわ上下+腕を軽く揺らす) */
function updateFusionMerchantIdle(dt) {
  if (!fusionShopScene || !fusionShopUiReady) return;
  fusionMerchantIdleTime += dt;
  const npc = fusionShopScene.children.find(child => child.userData && child.userData.isFusionMerchant);
  if (!npc) return;
  npc.position.y = Math.max(0, Math.sin(fusionMerchantIdleTime * 1.2)) * 0.06;
  if (npc.userData.potLid) npc.userData.potLid.position.y = 1.28 + Math.sin(fusionMerchantIdleTime * 2.2) * 0.02;
  if (npc.userData.armR) npc.userData.armR.rotation.x = Math.sin(fusionMerchantIdleTime * 1.8) * 0.12 - 0.1;
}

function resizeFusionShopCanvas() {
  if (!fusionShopCanvas || !fusionShopRenderer || !fusionShopCamera) return;
  const w = fusionShopCanvas.clientWidth  || 400;
  const h = fusionShopCanvas.clientHeight || 400;
  fusionShopRenderer.setSize(w, h, false);
  fusionShopCamera.aspect = w / h;
  fusionShopCamera.updateProjectionMatrix();
}
window.addEventListener('resize', resizeFusionShopCanvas);

// シャッフルさんのセリフ
const FUSION_MERCHANT_LINES = [
  'いらっしゃい〜！ここは 食材合成のお店だよ！',
  'なかま2体を かけあわせると、あたらしい なかまが うまれるよ！',
  'かけあわせた 2体は いなくなっちゃうから、よく考えて選んでね',
  'どんな子が うまれるかは、まぜてみるまで お楽しみ！',
  'また きてね〜、シャッフルさんでした！',
];

function showFusionShopConfirm() {
  if (!fusionShopUiReady) return;
  fusionShopConfirmOpen = true;
  if (fusionShopConfirmPanel) fusionShopConfirmPanel.style.display = 'block';
}

function hideFusionShopConfirm() {
  if (!fusionShopUiReady) return;
  fusionShopConfirmOpen = false;
  if (fusionShopConfirmPanel) fusionShopConfirmPanel.style.display = 'none';
}

if (fusionShopUiReady) {
  btnFusionShopYes.addEventListener('click', () => {
    hideFusionShopConfirm();
    openFusionShop();
  });
  btnFusionShopNo.addEventListener('click', () => {
    fusionShopPromptAnswered = true;
    hideFusionShopConfirm();
  });
}

function updateFusionShopProximity() {
  if (!fusionShopUiReady) return;
  if (fusionShopScreenEl.style.display === 'block') return;
  if (performance.now() < fusionShopCooldownUntil) return;
  const dist = Math.hypot(
    islandPlayer.position.x - FUSION_SHOP_POS.x,
    islandPlayer.position.z - FUSION_SHOP_POS.z
  );
  if (dist > 1.9) {
    fusionShopPromptAnswered = false;
    if (fusionShopConfirmOpen) hideFusionShopConfirm();
    return;
  }

  if (!isFacingTarget(FUSION_SHOP_POS) && !fusionShopConfirmOpen) return;

  if (isFusionShopUnlocked()) {
    if (!fusionShopConfirmOpen && !fusionShopPromptAnswered && !isAnyIslandConfirmOpen()) {
      // 2026/08/14 追加: 解放後、初めて近づいたときだけ先に説明会話をはさむ
      // (タケオが島にいればタケオ、離脱済みならスイートポテトが代わりに説明する)
      if (typeof storyFlags !== 'undefined' && !storyFlags.seenFusionShopExplain
          && typeof showDialogueOnce === 'function' && typeof getFusionShopExplainLines === 'function') {
        showDialogueOnce('seenFusionShopExplain', getFusionShopExplainLines(), () => {
          if (!fusionShopConfirmOpen && !fusionShopPromptAnswered) showFusionShopConfirm();
        });
      } else {
        showFusionShopConfirm();
      }
    }
  } else {
    fusionShopCooldownUntil = performance.now() + 4000;
    showToast(`食材合成屋は ステージ${FUSION_SHOP_UNLOCK_STAGE}をクリアすると 開放されるよ！`);
  }
}

/** パーティ+ボックスの中から、合成に選べる仲間の一覧を返す(トレーナー本体は対象外) */
function getFusionCandidates() {
  return [...party, ...box];
}

let fusionCandidates = [];
// 2026/08/14 修正: 素の<select>2つだけだと候補の見た目が一切わからなかったため、
// アイコン付きのグリッドからタップして選ぶ方式に変更。選択中の仲間はオブジェクト参照で保持する。
let fusionSelectedA = null;
let fusionSelectedB = null;

/** 選択スロット(A/B)1枠分のHTMLを作る */
function renderFusionSlotHtml(fighter, label) {
  if (!fighter) {
    return `
      <div class="fusion-slot fusion-slot-empty">
        <div class="fusion-slot-label">${label}</div>
        <div class="fusion-slot-empty-text">タップして選択</div>
      </div>`;
  }
  const iconUrl = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(fighter) : '';
  const stars = '★'.repeat(fighter.rarity || 1);
  return `
    <div class="fusion-slot fusion-slot-filled">
      <div class="fusion-slot-label">${label}</div>
      <img class="fusion-slot-icon" src="${iconUrl}" alt="${fighter.name}">
      <div class="fusion-slot-name">${fighter.name}</div>
      <div class="fusion-slot-sub">Lv.${fighter.level || 1} ${stars}</div>
    </div>`;
}

function renderFusionShopList() {
  if (!fusionShopUiReady) return;
  fusionCandidates = getFusionCandidates();

  // 合成成立などで選択中の仲間が候補から消えていたら選択を解除する
  if (fusionSelectedA && !fusionCandidates.includes(fusionSelectedA)) fusionSelectedA = null;
  if (fusionSelectedB && !fusionCandidates.includes(fusionSelectedB)) fusionSelectedB = null;

  const gridHtml = fusionCandidates.length > 0
    ? fusionCandidates.map((f, i) => {
        const iconUrl = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(f) : '';
        const stars = '★'.repeat(f.rarity || 1);
        const isSelected = (f === fusionSelectedA || f === fusionSelectedB);
        return `
          <div class="fusion-cell${isSelected ? ' fusion-cell-selected' : ''}" data-idx="${i}">
            <img class="fusion-cell-icon" src="${iconUrl}" alt="${f.name}">
            <div class="fusion-cell-name">${f.name}</div>
            <div class="fusion-cell-sub">Lv.${f.level || 1} ${stars}</div>
          </div>`;
      }).join('')
    : `<div class="fusion-empty-msg">(なかまが いないよ)</div>`;

  const canExecute = !!(fusionSelectedA && fusionSelectedB && fusionSelectedA !== fusionSelectedB);

  fusionShopListEl.innerHTML = `
    <div class="shop-item-row" style="flex-direction:column; align-items:stretch; gap:10px;">
      <div class="shop-item-name">🍲 食材合成</div>
      <div class="shop-item-desc">なかま2体を かけあわせて、あたらしい なかまを 1体 うみだすよ(コイン${FUSION_COST_COINS}・かけあわせた2体は いなくなるよ)</div>
      <div class="fusion-slots-row">
        ${renderFusionSlotHtml(fusionSelectedA, 'A')}
        <div class="fusion-slots-plus">＋</div>
        ${renderFusionSlotHtml(fusionSelectedB, 'B')}
      </div>
      <div class="fusion-grid">${gridHtml}</div>
      <button class="btn shop-buy-btn" id="btn-fusion-execute" ${canExecute ? '' : 'disabled'}>がっせいする</button>
      <div id="fusion-shop-result" style="font-size:11px; font-weight:700; min-height:14px; text-align:center;"></div>
    </div>`;

  fusionShopListEl.querySelectorAll('.fusion-cell').forEach(cell => {
    cell.addEventListener('click', () => {
      const idx = Number((cell as HTMLElement).dataset.idx);
      const fighter = fusionCandidates[idx];
      if (!fighter) return;
      if (fighter === fusionSelectedA) {
        fusionSelectedA = null;
      } else if (fighter === fusionSelectedB) {
        fusionSelectedB = null;
      } else if (!fusionSelectedA) {
        fusionSelectedA = fighter;
      } else if (!fusionSelectedB) {
        fusionSelectedB = fighter;
      } else {
        // 既に2体選択済みなら、Aを新しい選択で差し替える
        fusionSelectedA = fighter;
      }
      if (typeof SFX !== 'undefined' && SFX.cursor) SFX.cursor();
      renderFusionShopList();
    });
  });

  const execBtn = document.getElementById('btn-fusion-execute');
  if (execBtn) execBtn.addEventListener('click', executeFusion);
}

/** 仲間1体をパーティ/ボックスのどちらからでも取り除く(合成の消費用。フィールド追従モデルの後始末も行う) */
function consumeFighterForFusion(fighter) {
  const partyIdx = party.indexOf(fighter);
  if (partyIdx !== -1) {
    party.splice(partyIdx, 1);
    const model = fieldPartyModels[partyIdx];
    if (model) {
      scene.remove(model);
      model.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
      });
    }
    fieldPartyModels.splice(partyIdx, 1);
    return true;
  }
  const boxIdx = box.indexOf(fighter);
  if (boxIdx !== -1) {
    box.splice(boxIdx, 1);
    return true;
  }
  return false;
}

/** 合成結果のモンスター種族を、解放済みステージのモンスターからランダムに選ぶ(先の展開のネタバレ防止) */
function pickFusionResultType() {
  const unlockedStageNos = STAGES.filter(s => s.unlocked).map(s => s.no);
  let idxPool = [];
  unlockedStageNos.forEach(no => {
    (STAGE_MOB_TYPE_IDX[no] || []).forEach(i => idxPool.push(i));
    if (typeof STAGE_BOSS_TYPE_IDX !== 'undefined' && STAGE_BOSS_TYPE_IDX[no] != null) idxPool.push(STAGE_BOSS_TYPE_IDX[no]);
  });
  idxPool = idxPool.filter(i => ENEMY_TYPES[i] && !ENEMY_TYPES[i].uncatchable);
  if (idxPool.length === 0) idxPool = ENEMY_TYPES.map((_, i) => i).filter(i => !ENEMY_TYPES[i].uncatchable);
  const chosenIdx = idxPool[Math.floor(Math.random() * idxPool.length)];
  return ENEMY_TYPES[chosenIdx];
}

function executeFusion() {
  if (!fusionShopUiReady) return;
  const resultEl = document.getElementById('fusion-shop-result');

  if (!fusionSelectedA || !fusionSelectedB) {
    if (resultEl) resultEl.textContent = 'なかまを 2体えらんでね！';
    return;
  }
  if (fusionSelectedA === fusionSelectedB) {
    if (resultEl) resultEl.textContent = 'ちがう なかまを 2体えらんでね！';
    return;
  }
  const fighterA = fusionSelectedA;
  const fighterB = fusionSelectedB;
  if (!fighterA || !fighterB) return;
  if (coins < FUSION_COST_COINS) {
    if (resultEl) resultEl.textContent = 'コインが たりないよ…';
    if (fusionShopDialogueEl) fusionShopDialogueEl.textContent = 'おっと、コインが たりないみたいだね…';
    return;
  }

  coins -= FUSION_COST_COINS;
  consumeFighterForFusion(fighterA);
  consumeFighterForFusion(fighterB);
  fusionSelectedA = null;
  fusionSelectedB = null;

  const rarityA = fighterA.rarity || 1;
  const rarityB = fighterB.rarity || 1;
  const variance = Math.floor(Math.random() * 3) - 1; // -1, 0, +1
  const rarity = Math.max(1, Math.min(5, Math.round((rarityA + rarityB) / 2) + variance));

  const type = pickFusionResultType();
  const captureBaseHp = (typeof type.captureBaseHp === 'number') ? type.captureBaseHp : type.baseHp;
  const fusedRarity = rarity as Rarity;
  const fused: Fighter = {
    name:    type.name,
    color:   type.color,
    hp:      Math.round(captureBaseHp * 0.8),
    maxHp:   captureBaseHp,
    atk:     Math.round(4 + captureBaseHp / 10),
    typeRef: type,
    element: type.element,
    level:   calcCaptureLevel(fusedRarity, false, (typeof currentStageNo !== 'undefined' ? currentStageNo : 1)),
    exp:     0,
    rarity:  fusedRarity,
    equips:  { 頭: null, 服: null, 足: null },
    mp:      (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30,
    maxMp:   (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30,
  };
  if (typeof initFreshness === 'function') initFreshness(fused);

  // 2026/08/14 修正: 合成で生まれた仲間も、捕獲時(executeCapture)と同じく図鑑に登録する。
  // 今まではここが抜けていたため、合成だけで初めて出会った種族が図鑑に永遠に「？？？」のままになるバグがあった。
  let isFirstFusionCatch = false;
  if (typeof markMonsterCaught === 'function') {
    isFirstFusionCatch = markMonsterCaught(type.name);
  }

  let placedIn = 'party';
  if (party.length < MAX_PARTY) {
    party.push(fused);
    if (typeof addFieldFollower === 'function') addFieldFollower(type);
  } else {
    box.push(fused);
    placedIn = 'box';
  }
  if (typeof updatePartyPanel === 'function') updatePartyPanel();
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();

  // 選択枠をリセットした状態で、まず背景のリストだけ先に更新しておく
  // (演出モーダルが閉じたあとに再描画すると、その時点の選択状態を巻き戻してしまうため)
  renderFusionShopList();

  // 2026/08/14 追加: 「A+Bが鍋でまざる→バーストで一瞬フラッシュ→レア度で色分けされた結果発表」の
  // 豪華な演出を挟む。モーダル要素が無い場合は、演出をスキップして即座に結果を確定する。
  if (typeof showFusionRevealAnimation === 'function' && document.getElementById('fusion-reveal-modal')) {
    showFusionRevealAnimation(fighterA, fighterB, fused, fusedRarity, placedIn, isFirstFusionCatch, type);
  } else {
    finalizeFusionResult(fused, fusedRarity, placedIn, isFirstFusionCatch, type);
  }
}

/** レア度ごとの結果アイコンの光彩色(演出用) */
const FUSION_RARITY_GLOW = {
  1: 'rgba(154, 154, 154, 0.85)',
  2: 'rgba(74, 124, 63, 0.85)',
  3: 'rgba(47, 111, 208, 0.85)',
  4: 'rgba(138, 63, 208, 0.85)',
  5: 'rgba(224, 168, 58, 0.95)',
};

/**
 * 合成の「混ぜ合わせ→バースト→結果発表」演出を再生する。
 * (2026/08/14 追加) 演出が終わって「とじる」が押されたら finalizeFusionResult() を呼ぶ。
 */
function showFusionRevealAnimation(
  fighterA: Fighter, fighterB: Fighter, fused: Fighter, rarity: Rarity,
  placedIn: string, isFirstFusionCatch: boolean, type: any
): void {
  const modal       = document.getElementById('fusion-reveal-modal');
  const iconA        = document.getElementById('fusion-reveal-icon-a') as HTMLImageElement | null;
  const iconB        = document.getElementById('fusion-reveal-icon-b') as HTMLImageElement | null;
  const mixStage     = document.getElementById('fusion-reveal-mix-stage');
  const suspenseText = document.getElementById('fusion-reveal-suspense-text');
  const burst        = document.getElementById('fusion-reveal-burst');
  const resultBox    = document.getElementById('fusion-reveal-result-box');
  const resultIcon   = document.getElementById('fusion-reveal-result-icon') as HTMLImageElement | null;
  const resultName   = document.getElementById('fusion-reveal-result-name');
  const resultStars  = document.getElementById('fusion-reveal-result-stars');
  const resultNote   = document.getElementById('fusion-reveal-result-note');
  const closeBtn     = document.getElementById('btn-fusion-reveal-close') as
    (HTMLElement & { _fusionRevealBound?: boolean; _onFusionRevealClose?: () => void }) | null;
  if (!modal) { finalizeFusionResult(fused, rarity, placedIn, isFirstFusionCatch, type); return; }

  // 毎回アニメーションを最初から再生させるため、いったんクラスを外して状態をリセットする
  [iconA, iconB, burst, resultBox].forEach(el => { if (el) el.classList.remove('show'); });
  if (resultBox) resultBox.style.display = 'none';
  if (burst) burst.style.opacity = '0';
  if (mixStage) mixStage.style.display = 'flex';
  if (suspenseText) suspenseText.style.display = 'block';

  if (iconA) iconA.src = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(fighterA) : '';
  if (iconB) iconB.src = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(fighterB) : '';

  // converge系のkeyframeアニメーションを強制的に頭から再生させる(CSSアニメのリスタート)
  [iconA, iconB].forEach(el => {
    if (!el) return;
    el.style.animation = 'none';
    void el.offsetWidth; // 強制リフロー
    el.style.animation = '';
  });

  modal.classList.add('show');
  if (typeof SFX !== 'undefined' && SFX.gacha) SFX.gacha();

  clearTimeout((showFusionRevealAnimation as any)._burstTimer);
  clearTimeout((showFusionRevealAnimation as any)._revealTimer);

  // ① まぜまぜアニメーションが終わったタイミングでバーストフラッシュ
  (showFusionRevealAnimation as any)._burstTimer = setTimeout(() => {
    if (mixStage) mixStage.style.display = 'none';
    if (suspenseText) suspenseText.style.display = 'none';
    if (burst) {
      burst.style.opacity = '';
      burst.classList.add('show');
    }
  }, 1050);

  // ② バーストの少し後に結果発表(レア度で光彩色を変え、星は1つずつポップイン)
  (showFusionRevealAnimation as any)._revealTimer = setTimeout(() => {
    if (typeof SFX !== 'undefined' && SFX.gacha) SFX.gacha();
    const glow = FUSION_RARITY_GLOW[rarity] || FUSION_RARITY_GLOW[1];
    if (resultBox) resultBox.style.setProperty('--fusion-glow-color', glow);
    if (resultIcon) resultIcon.src = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(fused) : '';
    if (resultName) resultName.textContent = `${fused.name} が うまれた！`;
    if (resultStars) {
      resultStars.innerHTML = '';
      for (let i = 0; i < 5; i++) {
        const span = document.createElement('span');
        span.className = 'fusion-star';
        span.textContent = i < rarity ? '★' : '☆';
        span.style.color = i < rarity ? '#e0a83a' : '#c9c0af';
        span.style.animationDelay = `${i * 0.08}s`;
        resultStars.appendChild(span);
      }
    }
    if (resultNote) {
      resultNote.textContent = isFirstFusionCatch
        ? 'はじめての なかま……！ あとで図鑑を チェックしよう'
        : (placedIn === 'box' ? '(パーティがいっぱいなので ボックスへ)' : '');
    }
    if (resultBox) {
      resultBox.style.display = 'flex';
      resultBox.classList.add('show');
    }
  }, 1400);

  if (closeBtn && !closeBtn._fusionRevealBound) {
    closeBtn._fusionRevealBound = true;
    closeBtn.addEventListener('click', () => {
      const m  = document.getElementById('fusion-reveal-modal');
      const rb = document.getElementById('fusion-reveal-result-box');
      if (m) m.classList.remove('show');
      if (rb) rb.classList.remove('show');
      // クリックした瞬間に結び付いていた結果を確定させる(クロージャで保持)
      closeBtn._onFusionRevealClose();
    });
  }
  // 今回分の確定処理を、押された時点のclosure値で呼べるようにセットしておく
  if (closeBtn) {
    closeBtn._onFusionRevealClose = () => finalizeFusionResult(fused, rarity, placedIn, isFirstFusionCatch, type);
  }
}

/** 演出モーダルを閉じたあとの後処理(トースト・図鑑新規登録・セーブ)をまとめる (2026/08/14 追加) */
function finalizeFusionResult(
  fused: Fighter, rarity: Rarity, placedIn: string, isFirstFusionCatch: boolean, type: any
): void {
  const starsFilled = '★'.repeat(rarity) + '☆'.repeat(5 - rarity);
  const resultEl = document.getElementById('fusion-shop-result');
  if (resultEl) {
    const fusedIconUrl = (typeof getFighterIconUrl === 'function') ? getFighterIconUrl(fused) : '';
    resultEl.innerHTML = `
      <img src="${fusedIconUrl}" alt="${fused.name}" class="fusion-result-icon">
      ${fused.name} が うまれた！<br><span style="color:#e0a83a;">${starsFilled}</span>${placedIn === 'box' ? '(パーティがいっぱいなので ボックスへ)' : ''}`;
  }
  showToast(`${fused.name} が うまれた！`);

  // 種族として初めての合成なら、図鑑の「新規登録」演出を出す(捕獲時の演出と揃える)
  if (isFirstFusionCatch && typeof showDexNewRegistration === 'function') {
    setTimeout(() => showDexNewRegistration(type), 300);
  }

  if (typeof saveGame === 'function') saveGame(false);
}

function openFusionShop() {
  if (!fusionShopUiReady) return;
  document.getElementById('island-overlay').style.display = 'none';
  fusionShopScreenEl.style.display = 'block';
  fusionSelectedA = null;
  fusionSelectedB = null;
  resizeFusionShopCanvas();
  renderFusionShopList();
  fusionShopDialogueEl.textContent = FUSION_MERCHANT_LINES[Math.floor(Math.random() * FUSION_MERCHANT_LINES.length)];
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.shop);
  const mc = document.getElementById('mobile-controls'); if (mc) mc.style.display = 'none';
  const ma = document.getElementById('mobile-action');   if (ma) ma.style.display = 'none';
  // 2026/08/17 追加: 顔が隠れる問題の根本対応(どうぐや/ダイヤショップと同じ仕組み)
  setShopNpcPortrait('fusion-shop-npc-portrait-img', 'fusionmerchant', (typeof buildFusionMerchantNPC === 'function') ? buildFusionMerchantNPC : null);

  // 2026/08/14 追加: お店に初めて入ったときだけ、シャッフルさんが自己紹介+お店の説明をしてくれる
  if (typeof storyFlags !== 'undefined' && !storyFlags.seenFusionShopMerchantIntro
      && typeof showDialogueOnce === 'function' && typeof getFusionShopMerchantIntroLines === 'function') {
    showDialogueOnce('seenFusionShopMerchantIntro', getFusionShopMerchantIntroLines());
  }
}

function closeFusionShop() {
  if (!fusionShopUiReady) return;
  fusionShopScreenEl.style.display = 'none';
  document.getElementById('island-overlay').style.display = 'block';
  fusionShopCooldownUntil = performance.now() + 1500;
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island);
  const mc = document.getElementById('mobile-controls'); if (mc) mc.style.removeProperty('display');
  const ma = document.getElementById('mobile-action');   if (ma) ma.style.removeProperty('display');
}
if (btnFusionShopExit) {
  btnFusionShopExit.addEventListener('click', closeFusionShop);
}

window.fusionShopRenderer = fusionShopRenderer;
window.fusionShopScene    = fusionShopScene;
window.fusionShopCamera   = fusionShopCamera;
window.updateFusionMerchantIdle = updateFusionMerchantIdle;

document.getElementById('btn-gacha-close').addEventListener('click', () => {
  gachaModal.style.display = 'none';
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island);
});

document.getElementById('tab-equip').addEventListener('click', () => {
  currentGachaTab = 'equip';
  gachaResultEl.textContent = `そうびガチャ: コインを${GACHA_COST_EQUIP}消費して、星${REGULAR_GACHA_MIN_RARITY}以上確定の装備を1つひくよ`;
});

document.getElementById('tab-premium').addEventListener('click', () => {
  currentGachaTab = 'premium';
  gachaResultEl.textContent =
    `プレミアムそうびガチャ: ダイヤを${GACHA_COST_PREMIUM_EQUIP}消費して、星${PREMIUM_GACHA_MIN_RARITY}以上確定の装備を1つひくよ`;
});

// でんぱガチャは廃止(仕様書5-5)。仲間の入手はバトル内の捕獲のみ。
// ダイヤの使い道はプレミアムそうびガチャ(レア度保証)に一本化(仕様書5-13)
document.getElementById('btn-gacha-pull').addEventListener('click', () => {
  const isPremium = currentGachaTab === 'premium';

  if (isPremium) {
    if (diamonds < GACHA_COST_PREMIUM_EQUIP) {
      gachaResultEl.textContent = 'ダイヤが たりない…';
      return;
    }
    executeEquipGachaPull(true);
    return;
  }

  if (coins < GACHA_COST_EQUIP) {
    gachaResultEl.textContent = 'コインが たりない…';
    return;
  }
  // 2026/08/05 修正: 「豆知識の門」(引く前のクイズ)は撤去した。学びの回廊(各ステージ入口)が
  // 既に「学んでからガチャにたどり着く」役割を果たしているため、ここで二重に足止めしていた。
  // クイズの仕組み自体はどうぐや(スイートポテトの店)の任意ミニゲームとして再利用している。
  executeEquipGachaPull(false);
});

/** 実際にガチャを1回引く処理 (2026/08/15修正・仕様会議⑩: タメ→結果ポップインの演出を追加) */
async function executeEquipGachaPull(isPremium) {
  if (isPremium) diamonds -= GACHA_COST_PREMIUM_EQUIP;
  else coins -= GACHA_COST_EQUIP;
  updateCurrencyUI();

  // 連打で多重に演出が走らないよう、タメ〜結果表示の間はボタンを封じる
  const pullBtn  = document.getElementById('btn-gacha-pull') as HTMLButtonElement | null;
  const closeBtn = document.getElementById('btn-gacha-close') as HTMLButtonElement | null;
  if (pullBtn)  pullBtn.disabled  = true;
  if (closeBtn) closeBtn.disabled = true;

  // 2026/08/04修正: 通常ガチャもrollRarity()(星1〜5フルレンジ)からrollRarityWithFloor(3)に変更。
  // 星1・2は宝箱専用にする方針のため、ガチャ(通常・プレミアムとも)からは出さない
  const rolledRarity = isPremium ? rollRarityWithFloor(PREMIUM_GACHA_MIN_RARITY) : rollRarityWithFloor(3);
  const newEquip = createEquipItem(rolledRarity);

  // ① タメ演出: ★の数が多いほど、光る玉の演出が激しく・長く続く
  const chargeEl = document.getElementById('gacha-charge');
  gachaResultEl.style.display = 'none';
  if (chargeEl) {
    chargeEl.className = `tier${rolledRarity}`;
    chargeEl.style.display = 'flex';
  }
  if (typeof SFX !== 'undefined' && SFX.gachaCharge) SFX.gachaCharge(rolledRarity);
  const chargeDuration = 350 + rolledRarity * 220; // ★1=570ms 〜 ★5=1450ms
  await new Promise(resolve => setTimeout(resolve, chargeDuration));

  if (chargeEl) chargeEl.style.display = 'none';

  // ② 結果ポップイン。★4以上は画面フラッシュも添える
  playerEquipInventory.push(newEquip);
  const stars = '★'.repeat(rolledRarity) + '☆'.repeat(5 - rolledRarity);
  gachaResultEl.innerHTML = `<span style="color:var(--green);">${newEquip.name}</span> をてにいれた！<br><span style="color:#e0a83a;">${stars}</span><br>HP+${newEquip.hpBonus} / ATK+${newEquip.atkBonus}`;
  gachaResultEl.style.display = 'flex';
  gachaResultEl.classList.remove('reveal-pop');
  void gachaResultEl.offsetWidth; // アニメーション再トリガー
  gachaResultEl.classList.add('reveal-pop');

  if (typeof SFX !== 'undefined') SFX.gacha();
  if (rolledRarity >= 4 && typeof SFX !== 'undefined' && SFX.evolve) SFX.evolve(); // 高レア追加の華やかな音を重ねる
  if (rolledRarity >= 4 && typeof triggerScreenFlashGlobal === 'function') {
    triggerScreenFlashGlobal(rolledRarity === 5 ? '#fff54a' : '#d888ff', rolledRarity === 5 ? 0.5 : 0.35);
  }

  showToast(`${newEquip.name} を てにいれた！`);
  if (typeof saveGame === 'function') saveGame(false);

  if (pullBtn)  pullBtn.disabled  = false;
  if (closeBtn) closeBtn.disabled = false;
}

/* ---------------------------------------------------------
   パーティ編成モーダル & 装備変更UI
--------------------------------------------------------- */
const partyModal = document.getElementById('party-modal');
let explorationPartyLocked = false;

function renderPartyRoster(options: { locked?: boolean } = {}): void {
  explorationPartyLocked = !!options.locked;
  // 2026/08/03 修正: 自動そうびボタンは装備変更画面(openEquipManager)でだけ表示したいので、
  // 一覧画面に戻ってきたタイミングでは隠す
  const autoEquipBtnEl = document.getElementById('btn-auto-equip');
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = 'none';
  const openBoxBtnEl = document.getElementById('btn-open-box');
  if (openBoxBtnEl) openBoxBtnEl.style.display = explorationPartyLocked ? 'none' : '';

  const el = document.getElementById('party-roster');
  const partyNotice = explorationPartyLocked ? '<div style="padding:6px 8px; margin-bottom:6px; background:#fff4d6; border:1px solid var(--gold); font-size:10px; font-weight:800;">探索中はパーティを入れ替えできません</div>' : '';
  el.innerHTML = partyNotice + getAllFighters().map((f, index) => {
    const equipmentAllowed = typeof canUseEquipment === 'function' ? canUseEquipment(f) : !!f.isTrainer;
    const headText = f.equips?.頭 ? f.equips.頭.name : 'なし';
    const bodyText = f.equips?.服 ? f.equips.服.name : 'なし';
    const legText = f.equips?.足 ? f.equips.足.name : 'なし';
    const stars = p => p.rarity ? '★'.repeat(p.rarity) + '☆'.repeat(5 - p.rarity) : '';
    
    const evoInfo = typeof getEvolutionInfo === 'function' ? getEvolutionInfo(f) : null;
    const evoBadge = evoInfo ? (evoInfo.evolved
      ? '<div style="font-size:9px; color:#d97706; font-weight:800; margin-top:2px;">しんか済み (' + evoInfo.evolvedName + ')</div>'
      : `<div style="font-size:9px; color:#2563eb; font-weight:800; margin-top:2px;">【進化】 あとLv.${evoInfo.remainLv}で『${evoInfo.evolvedName}』にしんか！</div>`
    ) : '';

    return `
      <div class="roster-row" style="flex-direction: column; align-items: flex-start; gap: 6px; padding: 10px 6px;">
        <div style="display:flex; align-items:center; width:100%; gap:8px;">
          <img class="roster-icon" src="${getFighterIconUrl(f)}" alt="${f.name}" style="flex-shrink:0;">
          <div style="min-width: 0; flex: 1; text-align: left;">
            <div class="roster-name" style="width:100%; font-weight:800; font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${f.name}</div>
            <div style="font-size:10px; color:var(--ink); opacity:0.75; font-weight:800;">Lv.${f.level || 1}</div>
          </div>
        </div>
        <div style="display:flex; flex-wrap:wrap; align-items:center; gap:4px; width:100%;">
          ${f.element ? `<span style="background:${ELEMENT_COLORS[f.element]}; color:#fff; font-size:8px; padding:1px 2px; border:1.5px solid var(--ink); font-weight:800; border-radius:2px;">${ELEMENT_NAMES[f.element]}</span>` : ''}
          ${(typeof getFreshnessBadgeHtml === 'function') ? getFreshnessBadgeHtml(f) : ''}
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:4px; width:100%; justify-content:flex-end;">
            ${!f.isTrainer && !explorationPartyLocked ? `<button class="btn" style="font-size:9px; padding:4px 6px; box-shadow:1px 1px 0 var(--ink); white-space:nowrap; width:auto;" onclick="actionSendToBox(${index})">ボックスへ</button>` : ''}
            <button class="btn" style="font-size:9px; padding:4px 6px; box-shadow:1px 1px 0 var(--ink); white-space:nowrap; width:auto;" onclick="openStatusView(${index})">ステータス</button>
            ${equipmentAllowed
              ? `<button class="btn" style="font-size:9px; padding:4px 6px; box-shadow:1px 1px 0 var(--ink); white-space:nowrap; width:auto;" onclick="openEquipManager(${index})">そうび変更</button>`
              : '<span style="font-size:8px; color:#777; font-weight:800; white-space:nowrap;">装備対象外</span>'}
        </div>
        <div class="roster-stats" style="width: 100%; text-align: left;">
          <div style="color:#e0a83a; font-weight:800; font-size:10px; margin-bottom:2px;">${stars(f)}</div>
          HP: ${Math.max(0, Math.ceil(f.hp))}/${f.maxHp} ・ ATK: ${f.atk}<br>
          <span style="font-size:9px; opacity:0.8; font-weight:700;">頭: ${headText} | 服: ${bodyText} | 足: ${legText}</span>
          ${evoBadge}
        </div>
      </div>
    `;
  }).join('');
}

window.renderPartyRoster = renderPartyRoster;

/* ---------------------------------------------------------
   ボックス UI (4列ハウス風グリッド仕様)
--------------------------------------------------------- */
function renderBoxRoster() {
  if (explorationPartyLocked) {
    showToast('探索中は ボックスを ひらけません');
    return;
  }
  const el = document.getElementById('party-roster');
  
  const rooms = box.length > 0 ? box.map((f, index) => {
    const stars = f.rarity ? '★'.repeat(f.rarity) : '';
    const freshDot = (typeof getFreshnessDotHtml === 'function') ? getFreshnessDotHtml(f) : '';
    // 2026/08/02 追加、2026/08/09 更新: 「冷蔵庫に入れている間は劣化がゆっくりになっている」ことを
    // 実際に見て確認できるように、鮮度対象の子にだけ保存中バッジを出す(見た目だけでなく機能していることの可視化)
    const isFreshTarget = (typeof isFreshnessTarget === 'function') && isFreshnessTarget(f);
    const frozenBadge = isFreshTarget ? '<div style="font-size:6.5px; color:#2f8aa8; font-weight:800; line-height:1.3; margin-top:1px;">❄️保存中</div>' : '';
    return `
      <div class="box-room" onclick="actionCallFromBox(${index})">
        <span style="position:relative; display:inline-block;">
          <img class="roster-icon" src="${getFighterIconUrl(f)}" alt="${f.name}">
          ${freshDot}
        </span>
        <div class="box-room-name">${f.name}</div>
        <div class="box-room-lvl">Lv.${f.level}</div>
        <div style="font-size:7px; color:#e0a83a; line-height:1; transform:scale(0.9);">${stars}</div>
        ${frozenBadge}
        ${f.isSweetPotatoAlly || f.typeRef?.name === 'スイートポテト'
          ? '<span style="font-size:8px; color:var(--plum); font-weight:800;">たべられない</span>'
          : `<button class="box-room-eat-btn" title="食べる" onclick="event.stopPropagation(); requestEatFromBox(${index});">🍽</button>`}
      </div>
    `;
  }).join('') : '';

  el.innerHTML = `
    <div style="text-align:left;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; border-bottom:2px solid var(--ink); padding-bottom:6px;">
        <span class="display" style="font-size:13px; color:var(--plum);">🧊 なかまの れいぞうこ (${box.length}体)</span>
        <button class="btn" style="font-size:10px; padding:4px 8px; box-shadow:1.5px 1.5px 0 var(--ink);" onclick="renderPartyRoster()">もどる</button>
      </div>
      <div style="font-size:9px; opacity:0.7; font-weight:700; margin-bottom:6px; color:#3d6b7a;">❄️ ここに入れている間は 鮮度の劣化がゆっくりになるよ</div>
      <div class="box-house-grid">
        ${rooms || '<div style="grid-column: span 5; text-align:center; padding:35px 0; font-size:11px; opacity:0.6; font-weight:700; color:#3d6b7a;">なにも 入っていないよ</div>'}
      </div>
    </div>
  `;
}
window.renderBoxRoster = renderBoxRoster;

window.actionCallFromBox = function(index) {
  if (explorationPartyLocked) {
    showToast('探索中は パーティを いれかえできません');
    return;
  }
  const fighter = box[index];
  if (!fighter) return;
  if (party.length >= MAX_PARTY) {
    showToast('パーティがいっぱいです！だれかをボックスへ预けてください');
    return;
  }
  moveToParty(fighter);
  renderBoxRoster();
};

window.actionSendToBox = function(fighterIdx) {
  if (explorationPartyLocked) {
    showToast('探索中は パーティを いれかえできません');
    return;
  }
  const fighter = getAllFighters()[fighterIdx];
  if (!fighter || fighter.isTrainer) return;
  moveToBox(fighter);
  renderPartyRoster();
};

/**
 * ステータス詳細画面 (2026/08/03 追加)
 * パーティ画面では出していなかったMP・つぎのレベルまでの経験値・属性・レア度などを
 * まとめて確認できるようにする。
 */
window.openStatusView = function(fighterIdx) {
  // 自動そうびボタンは装備変更画面だけで見せたいので、ステータス画面では隠す (2026/08/03 追加)
  const autoEquipBtnEl = document.getElementById('btn-auto-equip');
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = 'none';

  const fighter = getAllFighters()[fighterIdx];
  const el = document.getElementById('party-roster');
  if (!fighter) return;

  const level   = fighter.level || 1;
  const mp      = (typeof fighter.mp === 'number') ? fighter.mp : 0;
  const maxMp   = (typeof fighter.maxMp === 'number') ? fighter.maxMp : 0;
  const exp     = fighter.exp || 0;
  const nextExp = (typeof calcNextExp === 'function' && level < MAX_LEVEL) ? calcNextExp(level) : null;
  const expPct  = nextExp ? Math.min(100, Math.round((exp / nextExp) * 100)) : 100;
  const stars   = fighter.rarity ? '★'.repeat(fighter.rarity) + '☆'.repeat(5 - fighter.rarity) : '';
  const skillReady = level >= (typeof SKILL_UNLOCK_LEVEL !== 'undefined' ? SKILL_UNLOCK_LEVEL : 10);
  const evoInfo = (typeof getEvolutionInfo === 'function') ? getEvolutionInfo(fighter) : null;
  const evoText = evoInfo ? (evoInfo.evolved
    ? `<div style="margin-top:8px; padding:6px 8px; background:#fffbeb; border:1px solid var(--gold); font-size:11px; font-weight:800; color:#b45309;">✨ 進化済み形態: ${evoInfo.evolvedName}</div>`
    : `<div style="margin-top:8px; padding:6px 8px; background:#eff6ff; border:1px solid #60a5fa; font-size:11px; font-weight:800; color:#1d4ed8;">【進化】 しんか: Lv.${evoInfo.levelReq}で『${evoInfo.evolvedName}』にしんか！（あと${evoInfo.remainLv}Lv）</div>`
  ) : '';

  // 2026/08/25 修正: この画面はスイートポテトのゲスト参戦フォームのプロフィール
  // (役割・専用技など)も表示する設計だったが、declaration自体が抜けており
  // 常に ReferenceError になっていたバグを修正(図鑑側のrenderDexGridと同じ取得方法に揃えた)。
  const allyProfile = (typeof ALLY_DEX_PROFILES !== 'undefined' && fighter.isSweetPotatoAlly)
    ? ALLY_DEX_PROFILES['スイートポテト']
    : null;

  el.innerHTML = `
    <div style="text-align:left;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; border-bottom:2px solid var(--ink); padding-bottom:6px;">
        <span class="display" style="font-size:14px; color:var(--plum);">${fighter.name} の ステータス</span>
        <button class="btn" style="font-size:11px; padding:4px 8px; box-shadow:1px 1px 0 var(--ink);" onclick="renderPartyRoster()">もどる</button>
      </div>
      <div style="display:flex; align-items:center; gap:8px; margin-bottom:10px;">
        <img class="roster-icon" src="${getFighterIconUrl(fighter)}" alt="${fighter.name}">
        <div>
          <div style="font-weight:800; font-size:13px;">${fighter.name}</div>
          <div style="font-size:10px; color:var(--ink); opacity:0.75; font-weight:800;">Lv.${level} ${fighter.element ? `／ ${ELEMENT_NAMES[fighter.element]}属性` : ''}</div>
          <div style="font-size:10px; color:#e0a83a; font-weight:800;">${stars}</div>
        </div>
      </div>
      <div style="font-size:12px; line-height:2;">
        HP: ${Math.max(0, Math.ceil(fighter.hp))} / ${fighter.maxHp}<br>
        ATK: ${fighter.atk}<br>
        MP: ${mp} / ${maxMp}<br>
        ${nextExp ? `つぎのLvまで: ${Math.max(0, nextExp - exp)} (EXP ${exp}/${nextExp}・${expPct}%)` : 'さいだいレベル に とうたつ！'}<br>
        とくぎ: ${skillReady ? '解放ずみ' : `Lv.${SKILL_UNLOCK_LEVEL}で 解放`}
      </div>
      ${evoText}
      ${allyProfile ? `<div style="margin-top:10px; padding:8px; border:1.5px solid var(--plum); background:#fff8fb; font-size:10px; line-height:1.6;">
        <div style="font-weight:800; color:var(--plum);">${allyProfile.roleName}：${allyProfile.title}</div>
        <div>${allyProfile.description.replace(/\n/g, '<br>')}</div>
        <div style="margin-top:4px;"><b>専用技：</b>${allyProfile.skillName} — ${allyProfile.skillDesc}</div>
      </div>` : ''}
    </div>
  `;
};

window.openEquipManager = function(fighterIdx) {
  // 自動そうびボタンは、この装備変更画面でだけ表示する (2026/08/03 修正:
  // 以前はパーティ一覧・ステータス画面でも常に出しっぱなしだったのを、
  // 「装備変更のときだけ表示してほしい」という要望を受けて限定した)
  const autoEquipBtnEl = document.getElementById('btn-auto-equip');
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = '';

  const fighter = getAllFighters()[fighterIdx];
  if (!fighter || (typeof canUseEquipment === 'function' && !canUseEquipment(fighter))) {
    showToast('そうびできるのは 主人公と タケオだけだよ');
    renderPartyRoster({ locked: explorationPartyLocked });
    return;
  }
  const el = document.getElementById('party-roster');
  const equippedPreview = getFighterIconUrl(fighter);
  
  const parts = ['頭', '服', '足'];
  const slotsHtml = parts.map(part => {
    const item = fighter.equips?.[part];
    const itemInfo = item ? `<span style="color:var(--green);">${item.name}</span> (HP+${item.hpBonus} / ATK+${item.atkBonus})` : '<span style="opacity:0.6;">未そうび</span>';
    const actionBtn = item 
      ? `<button class="btn" style="font-size:10px; padding:4px 8px; background:var(--red); box-shadow:1px 1px 0 var(--ink);" onclick="actionUnequip(${fighterIdx}, '${part}')">はずす</button>`
      : `<button class="btn" style="font-size:10px; padding:4px 8px; background:var(--green); box-shadow:1px 1px 0 var(--ink);" onclick="showEquipOptions(${fighterIdx}, '${part}')">そうび</button>`;
      
    return `
      <div style="display:flex; align-items:center; justify-content:space-between; border-bottom:1px dashed var(--ink); padding:8px 0;">
        <span style="font-weight:800; font-size:12px;">${part}: ${itemInfo}</span>
        ${actionBtn}
      </div>
    `;
  }).join('');

  el.innerHTML = `
    <div style="text-align:left;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; border-bottom:2px solid var(--ink); padding-bottom:6px;">
        <span class="display" style="font-size:14px; color:var(--plum);">${fighter.name} のそうび</span>
        <button class="btn" style="font-size:11px; padding:4px 8px; box-shadow:1px 1px 0 var(--ink);" onclick="renderPartyRoster()">もどる</button>
      </div>
      <div style="display:flex; align-items:center; gap:10px; padding:8px; margin-bottom:8px; background:#fff8fb; border:1.5px solid var(--plum);">
        <img src="${equippedPreview}" alt="${fighter.name} 装備中" style="width:88px; height:88px; object-fit:contain; image-rendering:auto; background:#fff; border:1px solid #d9bfd0;">
        <div style="font-size:10px; line-height:1.7; text-align:left;"><b>現在のすがた</b><br>頭・服・足の装備が<br>ここに反映されます。</div>
      </div>
      <div>
        ${slotsHtml}
      </div>
    </div>
  `;
};

window.actionUnequip = function(fighterIdx: number, part: EquipPartKey): void {
  const fighter = getAllFighters()[fighterIdx];
  if (!fighter || (typeof canUseEquipment === 'function' && !canUseEquipment(fighter))) {
    showToast('そうびできるのは 主人公と タケオだけだよ');
    return;
  }
  unequipItem(fighter, part);
  openEquipManager(fighterIdx);
};

window.showEquipOptions = function(fighterIdx: number, part: EquipPartKey): void {
  // アイテムを1つ選ぶだけの画面なので、自動そうびボタンはここでは隠す (2026/08/03 追加)
  const autoEquipBtnEl = document.getElementById('btn-auto-equip');
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = 'none';

  const fighter = getAllFighters()[fighterIdx];
  if (!fighter || (typeof canUseEquipment === 'function' && !canUseEquipment(fighter))) {
    showToast('そうびできるのは 主人公と タケオだけだよ');
    return;
  }
  const el = document.getElementById('party-roster');
  const currentPreview = getFighterIconUrl(fighter);
  
  // 未装備の装備アイテムのうち、該当部位のものを探す
  const options = playerEquipInventory.filter(item => item.part === part && !item.equippedTo);
  
  const optionsHtml = options.length > 0 
    ? options.map(item => {
        const previewFighter: Fighter = {
          ...fighter, _iconUrl: null,
          equips: { ...(fighter.equips || {}), [part]: item } as FighterEquipSlots,
        };
        const afterPreview = getFighterIconUrl(previewFighter);
        return `
        <div style="display:flex; align-items:center; justify-content:space-between; border-bottom:1px dashed var(--ink); padding:8px 0;">
          <div style="display:flex; align-items:center; gap:7px; min-width:0;">
            <div style="text-align:center; font-size:8px; font-weight:800; opacity:0.65;"><img src="${currentPreview}" style="width:42px; height:42px; object-fit:contain; display:block;">現在</div>
            <span style="font-size:15px; font-weight:900;">→</span>
            <div style="text-align:center; font-size:8px; font-weight:800; color:var(--green);"><img src="${afterPreview}" style="width:54px; height:54px; object-fit:contain; display:block; border:1px solid #b8d9c0;">装備後</div>
          </div>
          <div style="display:flex; flex-direction:column; text-align:left; gap:2px;">
            <span style="font-weight:800; font-size:12px; color:var(--green);">${item.name}</span>
            <span style="font-size:9px; font-weight:700; opacity:0.8;">HP+${item.hpBonus} / ATK+${item.atkBonus} (${'★'.repeat(item.rarity)}${'☆'.repeat(5 - item.rarity)})</span>
          </div>
          <button class="btn" style="font-size:10px; padding:4px 8px; background:var(--green); box-shadow:1px 1px 0 var(--ink);" onclick="actionEquip(${fighterIdx}, ${item.id})">そうび</button>
        </div>
      `;
      }).join('')
    : '<div style="padding:15px 0; text-align:center; font-size:12px; opacity:0.6; font-weight:700;">そうびできるアイテムがありません</div>';

  el.innerHTML = `
    <div style="text-align:left;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; border-bottom:2px solid var(--ink); padding-bottom:6px;">
        <span class="display" style="font-size:13px; color:var(--plum);">${part}にそうびする</span>
        <button class="btn" style="font-size:11px; padding:4px 8px; box-shadow:1px 1px 0 var(--ink);" onclick="openEquipManager(${fighterIdx})">もどる</button>
      </div>
      <div style="max-height:200px; overflow-y:auto;">
        ${optionsHtml}
      </div>
    </div>
  `;
};

window.actionEquip = function(fighterIdx, itemId) {
  const fighter = getAllFighters()[fighterIdx];
  if (!fighter || (typeof canUseEquipment === 'function' && !canUseEquipment(fighter))) {
    showToast('そうびできるのは 主人公と タケオだけだよ');
    return;
  }
  const item = playerEquipInventory.find(eq => eq.id === itemId);
  if (item) {
    equipItem(fighter, item);
  }
  openEquipManager(fighterIdx);
};


document.getElementById('btn-open-party').addEventListener('click', () => {
  renderPartyRoster({ locked: false });
  partyModal.style.display = 'flex';
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.gachaBox);
});

document.getElementById('btn-party-close').addEventListener('click', () => {
  partyModal.style.display = 'none';
  // 2026/08/03 修正: 探索中に開いた場合は島のBGMに切り替えず、そのステージのBGMに戻す
  if (typeof playBgm === 'function') {
    if (islandOverlayOpen) {
      playBgm(BGM_PATHS.island);
    } else if (typeof getStageBgm === 'function' && typeof currentStageNo !== 'undefined') {
      playBgm(getStageBgm(currentStageNo));
    }
  }
});

/* ---------------------------------------------------------
   探索中メニュー: パーティ確認・リタイア (2026/08/03 追加)
--------------------------------------------------------- */
const exploreMenuPartyBtn = document.getElementById('btn-explore-party');
if (exploreMenuPartyBtn) {
  exploreMenuPartyBtn.addEventListener('click', () => {
    renderPartyRoster({ locked: true });
    partyModal.style.display = 'flex';
  });
}

const autoEquipBtn = document.getElementById('btn-auto-equip');
if (autoEquipBtn) {
  autoEquipBtn.addEventListener('click', () => {
    const count = (typeof autoEquipAll === 'function') ? autoEquipAll() : 0;
    renderPartyRoster();
    showToast(count > 0 ? `${count}件、いちばん強いそうびに 付け替えたよ！` : 'これ以上 強くできる そうびは ないみたい');
  });
}

const retireBtn         = document.getElementById('btn-retire');
const retireConfirmEl   = document.getElementById('retire-confirm-panel');
const retireCancelBtn   = document.getElementById('btn-retire-cancel');
const retireConfirmBtn  = document.getElementById('btn-retire-confirm');

if (retireBtn) {
  retireBtn.addEventListener('click', () => {
    retireConfirmEl.style.display = 'block';
  });
}
if (retireCancelBtn) {
  retireCancelBtn.addEventListener('click', () => {
    retireConfirmEl.style.display = 'none';
  });
}
if (retireConfirmBtn) {
  retireConfirmBtn.addEventListener('click', () => {
    retireConfirmEl.style.display = 'none';
    openIslandOverlay();
    showToast('しまに もどったよ');
  });
}

/* ---------------------------------------------------------
   モンスターずかん (2026/08/04 追加。17シート参照)
--------------------------------------------------------- */
const dexModalEl        = document.getElementById('dex-modal');
const dexBoxEl          = document.getElementById('dex-box');
const dexDetailBoxEl    = document.getElementById('dex-detail-box');
const dexGridEl         = document.getElementById('dex-grid');
const dexProgressEl     = document.getElementById('dex-progress-count');
const dexDetailContentEl = document.getElementById('dex-detail-content');

// 17シート No.12: 「図鑑説明(ギャップ演出)」に該当する子だけの一言キャッチ
const DEX_GAP_CATCHPHRASES = {
  'ホールケーキ王': '見た目:こわい／中身:とてもデリケート',
  '羊羹将軍':       '見た目:地味／中身:圧倒的サバイバル力',
};

/** ずかん一覧画面を描画して開く */
function openDexModal() {
  renderDexGrid();
  dexBoxEl.style.display = 'flex';
  dexDetailBoxEl.style.display = 'none';
  dexModalEl.style.display = 'flex';
}

function closeDexModal() {
  dexModalEl.style.display = 'none';
}

function renderDexGrid() {
  const discovered = (typeof discoveredMonsters !== 'undefined') ? discoveredMonsters : new Set();
  const caught      = (typeof caughtMonsters !== 'undefined') ? caughtMonsters : new Set();
  const allyProfile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['スイートポテト'] : null;
  const sweetPotatoSeen = discovered.has('スイートポテト');
  const sweetPotatoJoined = typeof storyFlags !== 'undefined' && !!storyFlags.sweetPotatoJoined;

  // スイートポテトはステージ13で markMonsterDiscovered 済みなので、発見数を二重加算しない。
  dexProgressEl.textContent = `${discovered.size}/${ENEMY_TYPES.length + (allyProfile ? 1 : 0)} はっけん`;

  dexGridEl.innerHTML = ENEMY_TYPES.map((type, idx) => {
    const isCaught = caught.has(type.name);
    const isSeen   = discovered.has(type.name);
    if (!isSeen) {
      return `
        <div class="dex-cell dex-unknown">
          <div class="dex-cell-icon" style="display:flex; align-items:center; justify-content:center; font-size:22px; opacity:0.5;">？</div>
          <div class="dex-cell-num">No.${idx + 1}</div>
          <div class="dex-cell-name">？？？</div>
        </div>`;
    }
    const iconUrl = getMonsterTypeIconUrl(type, false);
    const seenOnlyClass = isCaught ? '' : 'dex-seen-only';
    return `
      <div class="dex-cell ${seenOnlyClass}" onclick="openDexDetail(${idx})">
        <img class="dex-cell-icon" src="${iconUrl}" alt="${type.name}">
        <div class="dex-cell-num">No.${idx + 1}</div>
        <div class="dex-cell-name">${isCaught ? type.name : '？？？'}</div>
      </div>`;
  }).join('') + (allyProfile ? `
    <div class="dex-cell ${sweetPotatoSeen ? '' : 'dex-unknown'}" ${sweetPotatoSeen ? 'onclick="openSweetPotatoDexDetail()"' : ''}>
      ${sweetPotatoSeen
        ? `<img class="dex-cell-icon" src="${getMonsterTypeIconUrl({ ...allyProfile, build: buildSweetPotatoNPC }, false)}" alt="スイートポテト">`
        : '<div class="dex-cell-icon" style="display:flex; align-items:center; justify-content:center; font-size:22px; opacity:0.5;">？</div>'}
      <div class="dex-cell-num">No.SP</div>
      <div class="dex-cell-name">${sweetPotatoJoined ? 'スイートポテト' : '？？？'}</div>
    </div>` : '');
}

window.openSweetPotatoDexDetail = function() {
  const profile = (typeof ALLY_DEX_PROFILES !== 'undefined') ? ALLY_DEX_PROFILES['スイートポテト'] : null;
  if (!profile || typeof storyFlags === 'undefined' || !storyFlags.sweetPotatoJoined) return;
  dexBoxEl.style.display = 'none';
  dexDetailBoxEl.style.display = 'block';
  const elemColor = ELEMENT_COLORS[profile.element] || '#888';
  const elemName = ELEMENT_NAMES[profile.element] || '';
  const iconUrl = getMonsterTypeIconUrl({ ...profile, build: buildSweetPotatoNPC }, false);
  dexDetailContentEl.innerHTML = `
    <div style="font-size:11px; opacity:0.6; font-weight:800;">No.SP</div>
    <img class="dex-detail-icon" src="${iconUrl}" alt="${profile.name}">
    <div class="dex-detail-name">${profile.name}</div>
    <span style="background:${elemColor}; color:#fff; font-size:10px; padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">${elemName}属性</span>
    <div class="dex-detail-body">
      <div class="dex-detail-catch-tip">${profile.roleName}：${profile.title}</div>
      ${profile.description.replace(/\n/g, '<br>')}
      <div style="margin-top:10px; font-weight:800; color:var(--plum);">専用技：${profile.skillName}</div>
      <div>${profile.skillDesc}</div>
    </div>`;
};

/** ずかん詳細画面を開く(indexはENEMY_TYPES上の番号) */
window.openDexDetail = function(idx, showEvolved) {
  const type = ENEMY_TYPES[idx];
  if (!type) return;
  const discovered = (typeof discoveredMonsters !== 'undefined') ? discoveredMonsters : new Set();
  if (!discovered.has(type.name)) return; // 未発見は開けない

  dexBoxEl.style.display = 'none';
  dexDetailBoxEl.style.display = 'block';
  renderDexDetailContent(type, idx, !!showEvolved);
};

function renderDexDetailContent(type, idx, showEvolved) {
  const caught      = (typeof caughtMonsters !== 'undefined') ? caughtMonsters : new Set();
  const evolvedSeen  = (typeof seenEvolvedMonsters !== 'undefined') ? seenEvolvedMonsters : new Set();
  const isCaught     = caught.has(type.name);
  const canShowEvolved = isCaught && evolvedSeen.has(type.name) && !!type.evolvedBuild;
  const useEvolved   = canShowEvolved && showEvolved;

  const displayName = isCaught ? (useEvolved ? type.evolvedName : type.name) : '？？？';
  const iconUrl = isCaught ? getMonsterTypeIconUrl(type, useEvolved) : getMonsterTypeIconUrl(type, false);
  const elemColor = ELEMENT_COLORS[type.element] || '#888';
  const elemName  = ELEMENT_NAMES[type.element] || '';
  // 2026/08/17追加(仕様会議⑤): 推奨Lv。出現ステージが特定できない場合(進化後の姿など)は非表示
  const recommendedLv = (typeof getRecommendedLevelForMonster === 'function') ? getRecommendedLevelForMonster(idx) : null;

  let bodyHtml;
  if (!isCaught) {
    bodyHtml = type.uncatchable
      ? `<div class="dex-detail-catch-tip">このモンスターは つかまえられない</div>すがたを見たことはあるけど、くわしい情報は まだ わからない……`
      : `まだ つかまえていない……つかまえると、くわしい情報が わかるようになるよ`;
  } else {
    const knowledgeLine = (typeof getMonsterKnowledgeLine === 'function')
      ? getMonsterKnowledgeLine(type.name, 'dex')
      : null;
    const gapCatch = DEX_GAP_CATCHPHRASES[type.name];
    const count = (typeof caughtCounts !== 'undefined' && caughtCounts[type.name]) ? caughtCounts[type.name] : 1;
    bodyHtml = `
      ${gapCatch ? `<div class="dex-detail-catch-tip">${gapCatch}</div>` : ''}
      ${knowledgeLine ? knowledgeLine : 'この子の豆知識は、まだ研究中みたい…'}
      <div style="margin-top:8px; font-size:10px; opacity:0.7;">これまでに ${count}匹 つかまえた</div>
    `;
  }

  const tabsHtml = canShowEvolved ? `
    <div class="dex-detail-tabs">
      <div class="dex-detail-tab ${!useEvolved ? 'active' : ''}" onclick="openDexDetail(${idx}, false)">進化前</div>
      <div class="dex-detail-tab ${useEvolved ? 'active' : ''}" onclick="openDexDetail(${idx}, true)">進化後</div>
    </div>` : '';

  dexDetailContentEl.innerHTML = `
    <div style="font-size:11px; opacity:0.6; font-weight:800;">No.${idx + 1}</div>
    <img class="dex-detail-icon" src="${iconUrl}" alt="${displayName}">
    <div class="dex-detail-name">${displayName}</div>
    ${type.element ? `<span style="background:${elemColor}; color:#fff; font-size:10px; padding:2px 8px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">${elemName}属性</span>` : ''}
    ${recommendedLv != null ? `<span style="background:#fff; color:var(--ink); font-size:10px; padding:2px 8px; margin-left:4px; border:1.5px solid var(--ink); font-weight:800; border-radius:10px;">推奨Lv ${recommendedLv}</span>` : ''}
    ${tabsHtml}
    <div class="dex-detail-body">${bodyHtml}</div>
  `;
}

/**
 * 捕獲成功時、種族として初めての捕獲なら呼ばれる「新登録」演出。
 * onClose を渡すと、閉じるボタンを押したタイミングで呼び出す
 * (2026/08/06 追加: レベルアップ演出との表示順を制御するため)。
 */
function showDexNewRegistration(type: any, onClose?: (() => void) | null): void {
  const iconUrl = getMonsterTypeIconUrl(type, false);
  const elemColor = ELEMENT_COLORS[type.element] || '#888';
  const elemName  = ELEMENT_NAMES[type.element] || '';
  const knowledgeLine = (typeof getMonsterKnowledgeLine === 'function')
    ? getMonsterKnowledgeLine(type.name, 'dex')
    : null;
  const gapCatch = DEX_GAP_CATCHPHRASES[type.name];

  (document.getElementById('dex-new-registration-icon') as HTMLImageElement).src = iconUrl;
  document.getElementById('dex-new-registration-name').textContent = type.name;
  document.getElementById('dex-new-registration-element').innerHTML = type.element
    ? `<span style="background:${elemColor}; color:#fff; padding:2px 8px; border:1.5px solid var(--ink); border-radius:10px;">${elemName}属性</span>`
    : '';
  document.getElementById('dex-new-registration-trivia').innerHTML = `
    ${gapCatch ? `<div class="dex-detail-catch-tip">${gapCatch}</div>` : ''}
    ${knowledgeLine ? knowledgeLine : 'この子の豆知識は、まだ研究中みたい…'}
  `;
  if (typeof SFX !== 'undefined' && typeof SFX.gacha === 'function') SFX.gacha();

  const el = document.getElementById('dex-new-registration') as
    HTMLElement & { _pendingOnClose?: (() => void) | null };
  el.style.display = 'flex';
  el._pendingOnClose = (typeof onClose === 'function') ? onClose : null;
}

/**
 * pendingDexNewRegistrations に溜まった「新規登録」演出を1つずつ順番に表示し、
 * すべて表示し終えたら onDone を呼ぶ (2026/08/06 追加)。
 * 捕獲直後に即ポップアップしていたのをやめ、「戦闘が終わってから」
 * かつ「レベルアップ演出より先に」1画面ずつ出すようにする (showPostBattlePopups 参照)。
 */
function showDexRegistrationQueueThen(onDone) {
  const queue = (typeof pendingDexNewRegistrations !== 'undefined') ? pendingDexNewRegistrations.slice() : [];
  if (typeof pendingDexNewRegistrations !== 'undefined') pendingDexNewRegistrations = [];

  const showNext = () => {
    if (!queue.length) { onDone(); return; }
    const type = queue.shift();
    showDexNewRegistration(type, showNext);
  };
  showNext();
}

const openDexBtn = document.getElementById('btn-open-dex');
if (openDexBtn) openDexBtn.addEventListener('click', openDexModal);

/**
 * もちものメニュー (2026/08/06 追加)
 * コイン・ダイヤ・証・釣り関連(つりざお段階・えさ)をまとめて一覧表示する。
 * マップ探索中に表示している間は他のモーダルと同様、main.js側の一時停止判定の対象にする。
 */
const FISHING_ROD_NAMES = ['なし', 'いっぽん目', 'にほん目', 'さんぼん目'];
function updateInventoryUI() {
  const list = document.getElementById('inventory-list');
  if (!list) return;
  // 2026/08/11 修正: どうぐやで買える消費アイテム(きずぐすり/ふっかつのくすり/もういっかい)が
  // セーブデータには持っているのに、この「もちもの」一覧には表示されていなかったため追加。
  const rows = [
    { label: '食事（1時間）', value: (() => {
        if (typeof checkDailyEatReset === 'function') checkDailyEatReset();
        const cnt = (typeof dailyEatCount === 'number') ? dailyEatCount : 0;
        const limit = (typeof DAILY_EAT_LIMIT === 'number') ? DAILY_EAT_LIMIT : 3;
        return `${Math.max(0, limit - cnt)}/${limit}`;
      })() },
    { label: 'コイン', value: (typeof coins === 'number') ? coins : 0 },
    { label: 'ダイヤ', value: (typeof diamonds === 'number') ? diamonds : 0 },
    { label: '証', value: (typeof stageProofs === 'number') ? stageProofs : 0 },
    { label: 'つりざお', value: FISHING_ROD_NAMES[(typeof fishingRodTier === 'number') ? fishingRodTier : 0] },
    { label: 'えさ', value: (typeof baitCount === 'number') ? baitCount : 0 },
    { label: '食べられる魚', value: `<span id="fish-food-count-inventory">${(typeof fishFoodCount === 'number') ? fishFoodCount : 0}</span>ひき <button class="btn" style="font-size:9px; padding:3px 7px; margin-left:5px; background:var(--green);" onclick="requestEatFish()">食べる</button>` },
    { label: '釣った累計', value: `<span id="fish-catch-total">${(typeof fishCount === 'number') ? fishCount : 0}</span>ひき` },
    { label: 'きずぐすり', value: (typeof consumables !== 'undefined') ? consumables.potion : 0 },
    { label: 'MPのくすり', value: (typeof consumables !== 'undefined') ? consumables.mpPotion : 0 },
    { label: 'ふっかつのくすり', value: (typeof consumables !== 'undefined') ? consumables.revive : 0 },
    { label: 'もういっかい！', value: (typeof consumables !== 'undefined') ? consumables.catchInsurance : 0 },
  ];
  list.innerHTML = rows.map(r => `
    <div class="inventory-row">
      <div class="inventory-row-label">${r.label}</div>
      <div class="inventory-row-value">${r.value}</div>
    </div>
  `).join('');
}
window.updateInventoryUI = updateInventoryUI;

function openInventoryModal() {
  updateInventoryUI();
  const modal = document.getElementById('inventory-modal');
  if (modal) modal.style.display = 'flex';
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
}
const openInventoryBtn = document.getElementById('btn-open-inventory');
if (openInventoryBtn) openInventoryBtn.addEventListener('click', openInventoryModal);
const closeInventoryBtn = document.getElementById('btn-inventory-close');
if (closeInventoryBtn) closeInventoryBtn.addEventListener('click', () => {
  const modal = document.getElementById('inventory-modal');
  if (modal) modal.style.display = 'none';
});

const exploreDexBtn = document.getElementById('btn-explore-dex');
if (exploreDexBtn) exploreDexBtn.addEventListener('click', openDexModal);

const dexCloseBtn = document.getElementById('btn-dex-close');
if (dexCloseBtn) dexCloseBtn.addEventListener('click', closeDexModal);

const dexDetailBackBtn = document.getElementById('btn-dex-detail-back');
if (dexDetailBackBtn) {
  dexDetailBackBtn.addEventListener('click', () => {
    renderDexGrid();
    dexBoxEl.style.display = 'flex';
    dexDetailBoxEl.style.display = 'none';
  });
}

const dexNewRegCloseBtn = document.getElementById('btn-dex-new-registration-close');
if (dexNewRegCloseBtn) {
  dexNewRegCloseBtn.addEventListener('click', () => {
    const el = document.getElementById('dex-new-registration') as
      HTMLElement & { _pendingOnClose?: (() => void) | null };
    el.style.display = 'none';
    const cb = el._pendingOnClose;
    el._pendingOnClose = null;
    if (cb) cb();
  });
}

/* ---------------------------------------------------------
   学びの回廊 (2026/08/04 追加。16シート参照 / 2026/08/10 3Dアリーナ版に差し替え)
   神社アリーナ(setupShrineArena)を3体分歩いてくぐり、鳥居ごとに3択クイズに挑戦する。
   3問とも正解すると本殿が輝いてガチャ機が解放され、正解数が足りなくても
   参加賞としてそうびが手に入る。
--------------------------------------------------------- */
function updateCorridorHint(visible) {
  const el = document.getElementById('corridor-talk-hint');
  if (el) el.style.display = visible ? 'block' : 'none';
}
window.updateCorridorHint = updateCorridorHint;

/** そのステージの雑魚+ボスの名前一覧から、モンスター別の豆知識をすべて集める */
function getStageMonsterKnowledgePool(stageNo) {
  const idxList = (STAGE_MOB_TYPE_IDX[stageNo] || []).slice();
  if (typeof STAGE_BOSS_TYPE_IDX !== 'undefined' && STAGE_BOSS_TYPE_IDX[stageNo] != null) {
    idxList.push(STAGE_BOSS_TYPE_IDX[stageNo]);
  }
  let pool = [];
  idxList.forEach(i => {
    const type = ENEMY_TYPES[i];
    if (!type) return;
    pool = pool.concat(getMonsterKnowledgeEntries(type.name));
  });
  return pool;
}

/** 門1つ分の豆知識を選ぶ（フォールバック用として残すか、未使用になるが安全のため維持） */
function pickCorridorKnowledgeEntry(stageNo, gateIdx, usedTitles) {
  const isMonsterGate = (gateIdx % 2 === 0);
  let pool = isMonsterGate ? getStageMonsterKnowledgePool(stageNo) : [];
  if (pool.length === 0) pool = (typeof getFoodSafetyKnowledgeEntries === 'function') ? getFoodSafetyKnowledgeEntries() : [];
  if (pool.length === 0) return null;
  const unused = pool.filter(e => !usedTitles.has(e.title));
  const candidates = unused.length > 0 ? unused : pool;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

let shrineQuizzes   = [];
let shrineAnswers   = [];
let shrineStageNo   = null;

/**
 * 3問のクイズを重複なしで生成して shrineQuizzes に格納する
 * 2026/08/10 修正: KNOWLEDGE_BANKの残数が少ないステージだとgetRandomQuizQuestionが
 * nullを返すことがあり、3問そろわないまま最後の鳥居で無言終了するバグがあったため、
 * 3問そろうまで(最大10回まで)重複除外を緩めながらリトライするようにした。
 */
function initShrineQuizzes(stageNo: number) {
  shrineStageNo = stageNo;
  shrineAnswers = [];
  const usedTitles = new Set<string>();
  shrineQuizzes = [];
  if (typeof getRandomQuizQuestion === 'function') {
    let attempts = 0;
    while (shrineQuizzes.length < 3 && attempts < 10) {
      attempts++;
      const q = getRandomQuizQuestion(usedTitles);
      if (q) {
        shrineQuizzes.push(q);
        usedTitles.add(q.correctTitle);
      } else if (usedTitles.size > 0) {
        // 除外条件が厳しすぎて候補切れになった場合は、重複を許可して再挑戦する
        usedTitles.clear();
      } else {
        break; // 豆知識バンク自体が4件未満などクイズが成立しない場合は諦める
      }
    }
  }
}
window.initShrineQuizzes = initShrineQuizzes;

/** 鳥居に近づいてクイズを開く */
function openShrineQuiz(questionIdx) {
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = true; // 他の入力をブロック
  const quiz = shrineQuizzes[questionIdx];
  if (!quiz) { finishShrineQuiz(); return; }

  const modal    = document.getElementById('shrine-quiz-modal');
  const titleEl  = document.getElementById('shrine-quiz-title');
  const qEl      = document.getElementById('shrine-quiz-question');
  const optsEl   = document.getElementById('shrine-quiz-options');
  const resultEl = document.getElementById('shrine-quiz-result');
  const nextBtn  = document.getElementById('btn-shrine-quiz-next');
  const gateNoEl = document.getElementById('shrine-quiz-gate-no');

  const dots = ['〇', '〇', '〇'];
  for (let i = 0; i < 3; i++) {
    if (i < questionIdx) dots[i] = shrineAnswers[i] ? '🟢' : '🔴';
    else if (i === questionIdx) dots[i] = '🟡';
  }
  gateNoEl.textContent = dots.join(' ');

  titleEl.textContent  = `まなびの 鳥居 ${questionIdx + 1}/3`;
  qEl.textContent      = quiz.question;
  resultEl.style.display  = 'none';
  nextBtn.style.display   = 'none';
  optsEl.style.display    = 'grid';
  optsEl.innerHTML = quiz.options.map((opt, i) =>
    `<button class="btn quiz-option-btn" data-idx="${i}">${escapeHtml(opt)}</button>`
  ).join('');
  modal.style.display = 'flex';

  optsEl.querySelectorAll('button[data-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const chosen = quiz.options[Number((btn as HTMLElement).dataset.idx)];
      optsEl.style.display = 'none';
      resultEl.style.display = 'block';
      nextBtn.style.display = 'inline-block';

      const isCorrect = (chosen === quiz.correctAnswer);
      shrineAnswers[questionIdx] = isCorrect;

      if (isCorrect) {
        resultEl.innerHTML = `せいかい！<br><span style="color:var(--green); font-size:12px;">${escapeHtml(quiz.correctTitle)}</span>`;
        if (typeof SFX !== 'undefined') SFX.levelUp();
      } else {
        resultEl.innerHTML = `ざんねん…正解は「${escapeHtml(quiz.correctAnswer)}」<br><span style="color:#aaa; font-size:11px;">${escapeHtml(quiz.correctTitle)}</span>`;
        if (typeof SFX !== 'undefined') SFX.captureFail();
      }
    }, { once: true });
  });

  nextBtn.onclick = () => {
    modal.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    if (questionIdx === 2) {
      finishShrineQuiz();
    } else {
      if (typeof shrineGates !== 'undefined' && shrineGates[questionIdx]) {
        shrineGates[questionIdx].answered = true;
      }
    }
  };
}
window.openShrineQuiz = openShrineQuiz;

function finishShrineQuiz() {
  const correctCount = shrineAnswers.filter(Boolean).length;
  // 統計用に記録
  if (typeof clearedCorridors !== 'undefined') clearedCorridors.add(shrineStageNo);
  if (typeof saveGame === 'function') saveGame(false);

  if (correctCount === 3) {
    if (typeof shineShrineHonden === 'function') shineShrineHonden();
    showShrineResult(true, () => {
      exitShrineArena();
      if (typeof openGachaModal === 'function') openGachaModal();
    }, null, correctCount);
  } else {
    const equip = createEquipItem(rollRarityCapped(2));
    playerEquipInventory.push(equip);
    updateCurrencyUI();
    if (typeof saveGame === 'function') saveGame(false);
    showShrineResult(false, () => {
      exitShrineArena();
    }, equip.name, correctCount);
  }
}
window.finishShrineQuiz = finishShrineQuiz;

function showShrineResult(isFullClear, onClose, equipName, correctCount) {
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = true;
  const modal = document.getElementById('shrine-result-modal');
  const icon = document.getElementById('shrine-result-icon');
  const title = document.getElementById('shrine-result-title');
  const body = document.getElementById('shrine-result-body');
  const closeBtn = document.getElementById('btn-shrine-result-close');

  if (isFullClear) {
    icon.textContent = '✨';
    title.textContent = '全問正解！';
    body.innerHTML = 'みごと 全ての知識を 身につけた！<br>本殿への道が 開かれた！';
    if (typeof SFX !== 'undefined') SFX.chest();
  } else {
    icon.textContent = '🎁';
    title.textContent = `${correctCount}問 正解！`;
    body.innerHTML = `たからばこを みつけた！<br>「${equipName}」を てにいれた！`;
    if (typeof SFX !== 'undefined') SFX.chest();
  }

  modal.style.display = 'flex';
  closeBtn.onclick = () => {
    modal.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    if (onClose) onClose();
  };
}
window.showShrineResult = showShrineResult;

/**
 * 2026/08/10 修正(重要バグ): 回廊アリーナの途中でリタイア/戦闘離脱などにより
 * reloadCurrentStage を経由せず島に戻ってしまうケースがあり、その場合ここが
 * 呼ばれないまま currentMapMode が 'corridor' に残り続け、以後どのステージでも
 * ボスの間のゲートが反応しなくなる致命的なバグの原因になっていた。
 * → 対策として openIslandOverlay() 側にも安全装置を追加済み(island.js参照)。
 */
function exitShrineArena() {
  shrineQuizzes = [];
  shrineAnswers = [];
  const el = document.getElementById('minimap-wrap');
  if (el) el.style.display = '';
  if (typeof reloadCurrentStage === 'function') reloadCurrentStage(shrineStageNo);

  // 2026/08/11 追加: 迷路そのものは同じシードで再生成される(=見た目・宝箱の
  // 開封状況・敵配置は変わらない)ので、あとはプレイヤー座標とミニマップの
  // 探索状況だけを回廊に入る前の状態に戻せば、体感として「そのまま続きから」になる。
  if (typeof corridorReturnState !== 'undefined' && corridorReturnState && corridorReturnState.stageNo === shrineStageNo) {
    player.position.set(corridorReturnState.x, corridorReturnState.y, corridorReturnState.z);
    player.rotation.y = corridorReturnState.rotY;
    if (corridorReturnState.exploredCells && typeof exploredCells !== 'undefined') {
      exploredCells = corridorReturnState.exploredCells.map(row => row.slice());
      if (typeof renderMinimap === 'function') renderMinimap();
    }
    corridorReturnState = null;
  }
}
window.exitShrineArena = exitShrineArena;/* ---------------------------------------------------------
   初期化
--------------------------------------------------------- */
updateCurrencyUI();
resizeIslandCanvas();
