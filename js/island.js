/* =========================================================
   island.js — 島シーン・ガチャ・パーティ編成 UI
   依存: THREE, config.js, models.js, party.js
   読み込み順: config.js → models.js → maze-*.js → party.js → island.js
========================================================= */

/* ---------------------------------------------------------
   通貨
--------------------------------------------------------- */
var diamonds = 20;
var coins    = 50;

function updateCurrencyUI() {
  document.getElementById('diamond-count').textContent = diamonds;
  document.getElementById('coin-count').textContent    = coins;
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
  new THREE.CircleGeometry(20, 32),
  new THREE.MeshStandardMaterial({ color: 0x3fa8e0, roughness: 1, transparent: true, opacity: 0.92 })
);
water.rotation.x = -Math.PI / 2;
water.position.y = -0.08;
islandScene.add(water);

// 砂浜
const sand = new THREE.Mesh(
  new THREE.CylinderGeometry(9.2, 9.5, 0.3, 32),
  new THREE.MeshStandardMaterial({ color: 0xf0d89a, roughness: 1 })
);
sand.position.y = -0.16; // 表面がy=0になる高さ
islandScene.add(sand);

// 草地
const islandGrass = new THREE.Mesh(
  new THREE.CylinderGeometry(8.4, 8.7, 0.28, 32),
  new THREE.MeshStandardMaterial({ color: 0x6bc96b, roughness: 1 })
);
islandGrass.position.y = -0.11; // 砂浜よりわずかに高くZファイティング回避
islandScene.add(islandGrass);

// 広場 (石畳。ガチャ/パーティの建物と噴水を囲む中央エリア)
// ※ 以前は草地の表面(y=0.03)とぴったり同じ高さでZファイティング(ちらつき)していたため、
//    明確に浮かせて重なりを解消 (2026/07/25 修正)
const islandPlaza = new THREE.Mesh(
  new THREE.CylinderGeometry(4.6, 4.7, 0.06, 28),
  new THREE.MeshStandardMaterial({ color: 0xdcd0b4, roughness: 0.95 })
);
islandPlaza.position.y = 0.02;
islandScene.add(islandPlaza);

// 噴水 (広場中央)
islandScene.add(buildIslandFountain());

// ガチャの建物 (向かって左。2026/07/27 修正: 大きすぎたので縮小)
const islandShop = buildShopBuilding();
islandShop.scale.set(0.72, 0.72, 0.72);
islandShop.position.set(-4.3, 0, -1.6);
islandShop.rotation.y = 0.35;
islandScene.add(islandShop);

// アイテムショップの建物 (向かって右。スイートポテトの店として復活させる)
const islandHouse = buildHouseBuilding();
islandHouse.scale.set(0.72, 0.72, 0.72);
islandHouse.position.set(4.3, 0, -1.6);
islandHouse.rotation.y = -0.35;
islandScene.add(islandHouse);
// ロック演出用に元のマテリアル色を保持しておく
const islandHouseOriginalColors = [];
islandHouse.traverse(child => {
  if (child.material && child.material.color) {
    islandHouseOriginalColors.push({ mat: child.material, hex: child.material.color.getHex() });
  }
});

// 左側の家は取り除き、イカ商人のダイヤショップは別画面で表示する。
const islandDiamondShopOriginalColors = [];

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
[[-2.6, 2.2], [2.6, 2.2], [-2.6, -3.4], [2.6, -3.4]].forEach(([x, z]) => {
  const lamp = buildLamppost();
  lamp.position.set(x, 0, z);
  islandScene.add(lamp);
});

// ベンチ
[[-1.8, 3.0, 0.15], [1.8, 3.0, -0.15]].forEach(([x, z, rot]) => {
  const bench = buildBench();
  bench.position.set(x, 0, z);
  bench.rotation.y = rot;
  islandScene.add(bench);
});

// ヤシの木 (草地の外周に散らす)
const islandTreeSpots = [
  [5.6, 2.4], [-5.9, 2.0], [6.4, -2.8], [-6.6, -2.4],
  [3.4, 5.4], [-3.6, 5.6], [0.4, 6.6], [-1.4, -6.4], [2.6, -6.0],
];
islandTreeSpots.forEach(([x, z]) => {
  islandScene.add(buildPalmTree(x, z, 0.9 + Math.random() * 0.3));
});

/* ---------------------------------------------------------
   港 (桟橋+船) — 2026/07/30 追加。ここに近づくとステージ選択画面へ。
--------------------------------------------------------- */
// 2026/07/31 修正: 「船を下側(南側)に設置してほしい」との要望で北東寄りから南側へ移動
const PORT_POS = { x: 1.6, z: 7.8 };
const islandPort = buildPortDock();
islandPort.position.set(PORT_POS.x, 0, PORT_POS.z);
islandPort.rotation.y = Math.atan2(-PORT_POS.x, -PORT_POS.z) + Math.PI; // 桟橋が沖(島の外側)を向くように
islandScene.add(islandPort);

// 島プレイヤー (広場を向いてスタート)
const islandPlayer = buildTrainerModel();
islandPlayer.scale.set(0.42, 0.42, 0.42);
islandPlayer.position.set(0, 0, 3.6);
islandPlayer.rotation.y = Math.PI;
islandScene.add(islandPlayer);

/* ---------------------------------------------------------
   タケオさん (島の案内役NPC。2026/07/26 追加。将来ボスになる予定)
--------------------------------------------------------- */
const takeoNPC = buildTakeoNPC();
takeoNPC.scale.set(0.42, 0.42, 0.42);
const TAKEO_POS = { x: -2.2, z: 4.8 };
takeoNPC.position.set(TAKEO_POS.x, 0, TAKEO_POS.z);
takeoNPC.rotation.y = Math.PI * 0.3;
islandScene.add(takeoNPC);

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
  if (performance.now() < takeoCooldownUntil) return;
  takeoCooldownUntil = performance.now() + 800;

  // 2026/08/02 追加(2026/08/03 復元): 魚を持っている場合は、話しかけると自動的に1匹渡す(好感度が貯まる)
  if (typeof fishCount !== 'undefined' && fishCount > 0 && !(typeof takeoRecruited !== 'undefined' && takeoRecruited)) {
    fishCount -= 1;
    takeoAffinity = (typeof takeoAffinity === 'number' ? takeoAffinity : 0) + 1;
    window.fishCount = fishCount;

    if (takeoAffinity >= TAKEO_RECRUIT_FISH_THRESHOLD) {
      takeoRecruited = true;
      if (typeof recruitTakeoPermanently === 'function') recruitTakeoPermanently();
      if (typeof showDialogue === 'function' && typeof STORY !== 'undefined' && STORY.takeoRecruited) {
        showDialogue(STORY.takeoRecruited);
      }
      if (typeof saveGame === 'function') saveGame(false);
      return;
    }
    if (typeof showDialogue === 'function' && typeof getTakeoFishGiftLines === 'function') {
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
let takeoAffinity = 0;
let takeoRecruited = false;
window.fishCount = fishCount; // (デバッグ確認用。実体はlet変数を直接参照する)

/** 釣り場の目印(常時表示のビルボード。値引きシールと同じCanvasテクスチャ方式) */
function buildFishingSpotMarker() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = '96px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🎣', 64, 68);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  marker.scale.set(1.0, 1.0, 1);
  return marker;
}

const FISHING_POS = { x: -6.0, z: 5.5 }; // ダイヤショップ(-4.3,-4.2)・タケオ(-2.2,4.8)から十分離した位置
const fishingSpotMarker = buildFishingSpotMarker();
fishingSpotMarker.position.set(FISHING_POS.x, 1.4, FISHING_POS.z);
islandScene.add(fishingSpotMarker);

let fishingIdleTime = 0;
/** 釣り場マーカーのぷかぷか浮くアニメ */
function updateFishingIdle(dt) {
  fishingIdleTime += dt;
  fishingSpotMarker.position.y = 1.4 + Math.sin(fishingIdleTime * 1.4) * 0.08;
}

// 'idle' (何もしていない) → 'waiting' (竿を投げて待機中) → 'bite' (食いついた、合わせ待ち)
let fishingState        = 'idle';
let fishingCooldownUntil = 0;
let fishingInteractKeyWasDown = false;
const fishingTalkHintEl = document.getElementById('fishing-talk-hint');

function startFishing() {
  if (fishingState !== 'idle') return;
  fishingState = 'waiting';
  showToast('つりざおを なげた……');
  const waitMs = 1200 + Math.random() * 1800; // アタリが来るまでの時間(ランダム)
  setTimeout(() => {
    if (fishingState !== 'waiting') return; // 途中でリセットされていたら何もしない
    fishingState = 'bite';
    showToast('！！ なにか かかった！ Zで あわせろ！', { suspense: true, duration: 900 });
    setTimeout(() => {
      if (fishingState === 'bite') {
        fishingState = 'idle';
        showToast('……にげられた');
      }
    }, 750); // 合わせ猶予(この間にZを押さないと逃げられる)
  }, waitMs);
}

/** 釣り成功時: 魚を1匹獲得する */
function landFish() {
  fishingState = 'idle';
  fishCount += 1;
  window.fishCount = fishCount;
  if (typeof SFX !== 'undefined' && typeof SFX.gacha === 'function') SFX.gacha();
  showToast(`<span style="color:var(--green);">魚を つった！(のこり ${fishCount}ひき たずさえている)</span>`);
  fishingCooldownUntil = performance.now() + 900;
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

  // ヒント表示: 「あわせ」待ち中(bite)は"!"を強調、それ以外は通常のヒント
  if (fishingTalkHintEl) {
    fishingTalkHintEl.style.display = (near && fishingState !== 'waiting') ? 'block' : 'none';
    fishingTalkHintEl.textContent = (fishingState === 'bite') ? '！ Zで あわせろ！' : 'Z / Enter / Space で つりを する';
  }

  if (!near || !justPressed) return;

  if (fishingState === 'bite') {
    landFish();
    return;
  }
  if (fishingState === 'idle') {
    if (performance.now() < fishingCooldownUntil) return;
    startFishing();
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
  { x: -4.3, z: -1.6, r: 1.15 }, // ガチャの建物 (2026/07/27: 建物を0.72倍に縮小したのに合わせて調整)
  { x: 4.3,  z: -1.6, r: 1.15 }, // どうぐやの建物
  { x: TAKEO_POS.x, z: TAKEO_POS.z, r: 0.6 }, // タケオさん
  { x: PORT_POS.x,  z: PORT_POS.z,  r: 1.3 }, // 港の桟橋
  { x: -4.3, z: -4.2, r: 1.05 }, // ダイヤショップの建物 (DIAMOND_SHOP_POSと同じ座標。宣言順の都合でリテラル指定)
];
function collidesWithIslandObstacles(x, z, margin = 0.42) {
  return islandObstacles.some(o => Math.hypot(x - o.x, z - o.z) < o.r + margin);
}

/* ---------------------------------------------------------
   島プレイヤー移動 (毎フレーム)
--------------------------------------------------------- */
// 2026/08/02 追加: 漂着オープニング演出中は、通常の移動入力・カメラ追従を止めて
// カットシーン側(playArrivalCutscene)がカメラ・トレーナーの姿勢を専有できるようにする
let openingCutscenePlaying = false;

function updateIslandPlayer(dt) {
  if (openingCutscenePlaying) return;

  let dx = 0, dz = 0;
  if (keys['w'] || keys['arrowup'])    dz -= 1;
  if (keys['s'] || keys['arrowdown'])  dz += 1;
  if (keys['a'] || keys['arrowleft'])  dx -= 1;
  if (keys['d'] || keys['arrowright']) dx += 1;

  if (dx !== 0 || dz !== 0) {
    const len = Math.hypot(dx, dz);
    dx /= len; dz /= len;
    let nx = islandPlayer.position.x + dx * ISLAND_PLAYER_SPEED * dt;
    let nz = islandPlayer.position.z + dz * ISLAND_PLAYER_SPEED * dt;
    const dist = Math.hypot(nx, nz);
    if (dist > ISLAND_RADIUS) {
      nx *= ISLAND_RADIUS / dist;
      nz *= ISLAND_RADIUS / dist;
    }
    if (!collidesWithIslandObstacles(nx, nz)) {
      islandPlayer.position.x = nx;
      islandPlayer.position.z = nz;
    }
    islandPlayer.rotation.y = Math.atan2(dx, dz);
  }
  updateWalkAnimation(islandPlayer, dt, dx !== 0 || dz !== 0);
  updateItemShopProximity();
  updateDiamondShopProximity();
  updateTakeoIdle(dt); // 2026/08/02 修正: この呼び出しが誤って消えていたため復元(タケオが待機アニメしなくなっていたバグの原因)
  updateTakeoProximity();
  updateFishingIdle(dt);
  updateFishingProximity();
  updatePortIdle(dt);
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

/* ---------------------------------------------------------
   島オーバーレイの開閉
--------------------------------------------------------- */
let islandOverlayOpen = true;

const islandOverlayEl = document.getElementById('island-overlay');
const hudEl           = document.getElementById('hud');
const partyPanelEl    = document.getElementById('party-panel');

/* ---------------------------------------------------------
   スタミナ制度 (2026/07/26 追加)
   戦闘のたびに1消費し、0になると新しい戦闘に挑めなくなる。
   島にもどると全回復するほか、時間経過でも少しずつ回復する。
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
}

/** スタミナを消費する (戦闘開始時に呼ぶ) */
function consumeStamina(amount) {
  stamina = Math.max(0, stamina - amount);
  updateStaminaUI();
}

/** 島で休んで全回復する */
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
  islandOverlayOpen = true;
  islandOverlayEl.style.display = 'flex';
  hudEl.style.display       = 'none';
  document.getElementById('stamina-badge').style.display = 'none';
  const mc1 = document.getElementById('mobile-controls'); if (mc1) mc1.style.display = 'none';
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
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island); // 2026/08/02 修正: この呼び出しが誤って消えていたため復元(音楽が切り替わらないバグの原因)
  const healed = healPartyFully();
  if (typeof regenStamina === 'function') regenStamina();
  if (typeof tickAllFreshness === 'function') tickAllFreshness();
  if (typeof clearActiveFoodPoison === 'function') clearActiveFoodPoison();
  if (healed) showToast('しまで やすんで、なかまが ぜんかいふくした！');
  takeoNPC.visible = !(typeof storyFlags !== 'undefined' && storyFlags.seenTakeoCurseAftermath);
  checkStage4AftermathEvent();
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
  partyPanelEl.style.display = 'block';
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
const btnDepart           = document.getElementById('btn-depart');
const btnStageSelectExit  = document.getElementById('btn-stage-select-exit');
let selectedStage = null;

// ステージごとのテーマカラー (絵札の背景グラデーションに使う。しまテーマに合わせた配色)
const STAGE_THEME_COLORS = {
  1: ['#ff9fc6', '#ff5f9e'], // ケーキのしま
  2: ['#c98a5a', '#8a5a2e'], // わがしのしま
  3: ['#ffd166', '#ff9f3f'], // フルーツパーラーのしま
  4: ['#ff7a5c', '#d9432a'], // カニ軍団のしま
  5: ['#b28cf0', '#6b3ab0'], // 海の精霊の修行の場
};
const STAGE_THEME_DEFAULT = ['#9aa3ad', '#5f6870'];

function renderStageSelectGrid() {
  stageSelectGridEl.innerHTML = '';
  STAGES.forEach(st => {
    const [c1, c2] = STAGE_THEME_COLORS[st.no] || STAGE_THEME_DEFAULT;
    const tile = document.createElement('div');
    tile.className = 'stage-tile' + (st.unlocked ? '' : ' locked');
    tile.innerHTML = `
      <div class="stage-tile-art" style="background:linear-gradient(150deg, ${c1}, ${c2});">
        <span class="stage-tile-letter">${st.unlocked ? st.letter : '🔒'}</span>
        <span class="stage-tile-no">STAGE ${st.no}</span>
      </div>
      <div class="stage-tile-name">${st.unlocked ? st.name : '？？？'}</div>`;
    tile.addEventListener('click', () => selectStage(st, tile));
    stageSelectGridEl.appendChild(tile);
  });
}

function selectStage(st, tileEl) {
  document.querySelectorAll('.stage-tile').forEach(d => d.classList.remove('selected'));
  if (tileEl) tileEl.classList.add('selected');
  selectedStage = st;
  const [c1, c2] = STAGE_THEME_COLORS[st.no] || STAGE_THEME_DEFAULT;
  document.getElementById('stage-detail-icon').textContent = st.unlocked ? st.letter : '🔒';
  document.getElementById('stage-detail-icon').style.background = `linear-gradient(150deg, ${c1}, ${c2})`;
  document.getElementById('stage-detail-name').textContent = st.unlocked ? `ステージ${st.no}: ${st.name}` : `ステージ${st.no}`;
  document.getElementById('stage-detail-desc').textContent = st.desc;
  btnDepart.textContent = st.unlocked ? '出発する' : 'じゅんびちゅう';
  btnDepart.disabled    = !st.unlocked;
  stageDetailBarEl.classList.add('show');
}

btnDepart.addEventListener('click', () => {
  if (!selectedStage || !selectedStage.unlocked) return;
  if (typeof regenStamina === 'function') regenStamina();
  if (typeof tickAllFreshness === 'function') tickAllFreshness();
  if (typeof stamina !== 'undefined' && stamina <= 0) {
    if (typeof tryGrantEmergencyFood === 'function' && tryGrantEmergencyFood()) {
      return; // 非常食の会話を表示。もう一度「出発する」を押してもらう
    }
    showToast('胃袋が空っぽ…ボックスの子を食べるか、非常食で満たそう');
    if (typeof SFX !== 'undefined') SFX.cancel();
    return;
  }
  if (typeof consumeStamina === 'function') consumeStamina(STAMINA_COST_STAGE);
  // 食中毒システム (2026/08/01 追加): ステージへの出発タイミングで、食べたときに
  // 内部で確定させておいた食中毒の発動判定を行う (12_食中毒システム シート item2)
  if (typeof onDepartForFoodPoison === 'function') onDepartForFoodPoison();
  closeStageSelectScreen();
  closeIslandOverlay();
  if (selectedStage.no === 1) setupStage1();
  else if (selectedStage.no === 2) setupStage2();
  else if (selectedStage.no === 3) setupStage3();
  else if (selectedStage.no === 4) setupStage4();
  else if (selectedStage.no === 5) setupStage5();
});

function openStageSelectScreen() {
  selectedStage = null;
  stageDetailBarEl.classList.remove('show');
  renderStageSelectGrid();
  document.getElementById('island-overlay').style.display = 'none';
  stageSelectScreenEl.style.display = 'block';
  stageSelectOpen = true;
}

function closeStageSelectScreen() {
  stageSelectScreenEl.style.display = 'none';
  stageSelectOpen = false;
}

if (btnStageSelectExit) {
  btnStageSelectExit.addEventListener('click', () => {
    closeStageSelectScreen();
    document.getElementById('island-overlay').style.display = 'block';
  });
}

/* ---------------------------------------------------------
   港 (船) との会話トリガー — 近づいて「はなす」でステージ選択画面へ
--------------------------------------------------------- */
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
  if (!portConfirmOpen && !portPromptAnswered && isFacingTarget(PORT_POS)) showPortConfirm();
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
    if (e.target === toggleBtn || panel.contains(e.target)) return;
    closeMenu();
  });
})();

document.getElementById('btn-open-gacha').addEventListener('click', () => {
  currentGachaTab = 'equip';
  gachaResultEl.textContent = 'そうびガチャ: コインを30消費して、装備を1つひくよ';
  gachaModal.style.display = 'flex';
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.gachaBox);
});

/* ---------------------------------------------------------
   アイテムショップ (どうぐや) — 2026/07/25 追加
   ステージ2クリアで解放。歩いて近づくと自動で入店する。
   (2026/07/27 変更: モーダルポップアップから専用の画面遷移に変更。
    新キャラ「スイートポテト」が売り子として立つ)
--------------------------------------------------------- */
const ITEM_SHOP_POS  = { x: 4.3, z: -1.6 };
const POTION_PRICE   = 15;
const REVIVE_PRICE   = 40; // ふっかつのくすり(2026/07/28 追加: 戦闘中に仲間が倒れても復活できる手段が無いという要望から)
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

shopCamera.position.set(0, 1.15, 2.2);
shopCamera.lookAt(0, 0.78, -1.3);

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
    if (!shopConfirmOpen && !shopPromptAnswered) showShopConfirm();
  } else {
    itemShopCooldownUntil = performance.now() + 4000;
    showToast('どうぐやは ステージ2をクリアすると 開放されるよ！');
  }
}

function renderItemShopList() {
  const potionCount = (typeof consumables !== 'undefined') ? consumables.potion : 0;
  const reviveCount = (typeof consumables !== 'undefined') ? consumables.revive : 0;
  itemShopListEl.innerHTML = `
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">きずぐすり</div>
        <div class="shop-item-desc">HP+${typeof POTION_HEAL !== 'undefined' ? POTION_HEAL : 40} かいふく (のこり ${potionCount}こ)</div>
      </div>
      <button class="btn" id="btn-buy-potion" style="font-size:12px; padding:8px 14px;">${POTION_PRICE}コインで買う</button>
    </div>
    <div class="shop-item-row">
      <div>
        <div class="shop-item-name">ふっかつのくすり</div>
        <div class="shop-item-desc">たおれた なかまが HP${Math.round((typeof REVIVE_HEAL_PCT !== 'undefined' ? REVIVE_HEAL_PCT : 0.5) * 100)}%で ふっかつ (のこり ${reviveCount}こ)</div>
      </div>
      <button class="btn" id="btn-buy-revive" style="font-size:12px; padding:8px 14px;">${REVIVE_PRICE}コインで買う</button>
    </div>`;
  const buyBtn = document.getElementById('btn-buy-potion');
  if (buyBtn) buyBtn.addEventListener('click', buyPotion);
  const reviveBtn = document.getElementById('btn-buy-revive');
  if (reviveBtn) reviveBtn.addEventListener('click', buyRevive);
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
  renderItemShopList();
}

function openItemShop() {
  document.getElementById('island-overlay').style.display = 'none';
  shopScreenEl.style.display = 'block';
  resizeShopCanvas();
  renderItemShopList();
  shopDialogueEl.textContent = SWEET_POTATO_LINES[Math.floor(Math.random() * SWEET_POTATO_LINES.length)];
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.shop);
}

function closeItemShop() {
  shopScreenEl.style.display = 'none';
  document.getElementById('island-overlay').style.display = 'block';
  itemShopCooldownUntil = performance.now() + 1500; // 閉じた直後に再入店しないように
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island);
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
const DIAMOND_SHOP_POS = { x: -4.3, z: -4.2 };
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

  diamondShopCamera.position.set(0, 1.15, 2.2);
  diamondShopCamera.lookAt(0, 0.78, -1.3);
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
    if (!diamondShopConfirmOpen && !diamondShopPromptAnswered) showDiamondShopConfirm();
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
      <button class="btn" id="btn-buy-catch-insurance" style="font-size:12px; padding:8px 14px;">ダイヤ${DIAMOND_CATCH_INSURANCE_PRICE}こで買う</button>
    </div>`;
  const insuranceBtn = document.getElementById('btn-buy-catch-insurance');
  if (insuranceBtn) insuranceBtn.addEventListener('click', buyCatchInsurance);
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
}

function closeDiamondShop() {
  if (!diamondShopUiReady) return;
  diamondShopScreenEl.style.display = 'none';
  document.getElementById('island-overlay').style.display = 'block';
  diamondShopCooldownUntil = performance.now() + 1500;
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island);
}
if (btnDiamondShopExit) {
  btnDiamondShopExit.addEventListener('click', closeDiamondShop);
}

window.diamondShopRenderer = diamondShopRenderer;
window.diamondShopScene    = diamondShopScene;
window.diamondShopCamera   = diamondShopCamera;
window.updateSquidMerchantIdle = updateSquidMerchantIdle;

document.getElementById('btn-gacha-close').addEventListener('click', () => {
  gachaModal.style.display = 'none';
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island);
});

document.getElementById('tab-equip').addEventListener('click', () => {
  currentGachaTab = 'equip';
  gachaResultEl.textContent = 'そうびガチャ: コインを30消費して、装備を1つひくよ';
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
    // ダイヤは希少資源のため、プレミアムガチャは門(クイズ)を挟まずこれまで通りそのまま引ける
    executeEquipGachaPull(true);
    return;
  }

  // そうびガチャ(コイン)は「豆知識の門」を通ってから引く (2026/08/03 追加)
  if (coins < GACHA_COST_EQUIP) {
    gachaResultEl.textContent = 'コインが たりない…';
    return;
  }
  openGachaQuiz();
});

/** 実際にガチャを1回引く処理 (プレミアムはそのまま、通常はクイズ正解後に呼ばれる) */
function executeEquipGachaPull(isPremium) {
  if (isPremium) diamonds -= GACHA_COST_PREMIUM_EQUIP;
  else coins -= GACHA_COST_EQUIP;
  updateCurrencyUI();
  if (typeof SFX !== 'undefined') SFX.gacha();
  const rolledRarity = isPremium ? rollRarityWithFloor(PREMIUM_GACHA_MIN_RARITY) : rollRarity();
  const newEquip = createEquipItem(rolledRarity);
  playerEquipInventory.push(newEquip);
  const stars = '★'.repeat(rolledRarity) + '☆'.repeat(5 - rolledRarity);
  gachaResultEl.innerHTML = `<span style="color:var(--green);">${newEquip.name}</span> をてにいれた！<br><span style="color:#e0a83a;">${stars}</span><br>HP+${newEquip.hpBonus} / ATK+${newEquip.atkBonus}`;
  showToast(`${newEquip.name} を てにいれた！`);
}

/**
 * 豆知識の門 (2026/08/03 追加): そうびガチャ(コイン)を引く前に、豆知識クイズに
 * 正解してもらう。ダイヤのプレミアムガチャは対象外(ダイヤは希少資源のため、
 * これ以上入手のハードルを上げないよう手を付けない)。
 * 不正解でもコインは減らず、正解を見せたうえで「ひく」から引き直せる
 * (ペナルティ無しのゲートにすることで、豆知識を覚えるほど遊びやすくなる形にした)。
 */
function openGachaQuiz() {
  const quiz = (typeof getRandomQuizQuestion === 'function') ? getRandomQuizQuestion() : null;
  if (!quiz) {
    // 万一クイズが作れない場合は、門を素通りしてそのまま引けるようにする(遊びを止めない保険)
    executeEquipGachaPull(false);
    return;
  }

  document.getElementById('gacha-tabs').style.display = 'none';
  gachaResultEl.style.display = 'none';
  document.getElementById('btn-gacha-pull').style.display = 'none';

  const quizPanel = document.getElementById('gacha-quiz-panel');
  quizPanel.style.display = 'block';
  document.getElementById('gacha-quiz-question').textContent = quiz.question;
  const optionsEl = document.getElementById('gacha-quiz-options');
  optionsEl.innerHTML = quiz.options.map((opt, i) =>
    `<button class="btn quiz-option-btn" data-idx="${i}">${escapeHtml(opt)}</button>`
  ).join('');

  optionsEl.querySelectorAll('button[data-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const chosen = quiz.options[Number(btn.dataset.idx)];
      closeGachaQuiz();
      if (chosen === quiz.correctAnswer) {
        if (typeof SFX !== 'undefined') SFX.levelUp();
        showToast(`せいかい！「${quiz.correctTitle}」`);
        executeEquipGachaPull(false);
      } else {
        if (typeof SFX !== 'undefined') SFX.captureFail();
        gachaResultEl.innerHTML =
          `ざんねん…正解は「${escapeHtml(quiz.correctAnswer)}」だったよ<br>` +
          `<span style="font-size:11px; opacity:0.8;">${escapeHtml(quiz.correctTitle)}: ${escapeHtml(quiz.question)}</span><br>` +
          `もういちど「ひく」を おしてね`;
      }
    });
  });
}

/** 豆知識クイズ画面を閉じて、通常のガチャ画面表示に戻す */
function closeGachaQuiz() {
  document.getElementById('gacha-quiz-panel').style.display = 'none';
  document.getElementById('gacha-tabs').style.display = '';
  gachaResultEl.style.display = '';
  document.getElementById('btn-gacha-pull').style.display = '';
}

/* ---------------------------------------------------------
   パーティ編成モーダル & 装備変更UI
--------------------------------------------------------- */
const partyModal = document.getElementById('party-modal');

function renderPartyRoster() {
  // 2026/08/03 修正: 自動そうびボタンは装備変更画面(openEquipManager)でだけ表示したいので、
  // 一覧画面に戻ってきたタイミングでは隠す
  const autoEquipBtnEl = document.getElementById('btn-auto-equip');
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = 'none';

  const el = document.getElementById('party-roster');
  el.innerHTML = getAllFighters().map((f, index) => {
    const headText = f.equips?.頭 ? f.equips.頭.name : 'なし';
    const bodyText = f.equips?.服 ? f.equips.服.name : 'なし';
    const legText = f.equips?.足 ? f.equips.足.name : 'なし';
    const stars = p => p.rarity ? '★'.repeat(p.rarity) + '☆'.repeat(5 - p.rarity) : '';
    
    return `
      <div class="roster-row" style="flex-direction: column; align-items: flex-start; gap: 6px; padding: 10px 6px;">
        <div style="display:flex; align-items:center; width:100%; justify-content:space-between; gap:4px;">
          <div style="display:flex; align-items:center; gap:6px; min-width: 0; flex: 1;">
            <img class="roster-icon" src="${getFighterIconUrl(f)}" alt="${f.name}">
            <div style="min-width: 0; flex: 1; text-align: left;">
              <div class="roster-name" style="width:100%; font-weight:800; font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${f.name}</div>
              <div style="font-size:10px; color:var(--red); font-weight:800;">Lv.${f.level || 1}</div>
            </div>
            ${f.element ? `<span style="background:${ELEMENT_COLORS[f.element]}; color:#fff; font-size:8px; padding:1px 2px; border:1.5px solid var(--ink); font-weight:800; border-radius:2px; flex-shrink:0;">${ELEMENT_NAMES[f.element]}</span>` : ''}
            ${(typeof getFreshnessBadgeHtml === 'function') ? getFreshnessBadgeHtml(f) : ''}
          </div>
          <div style="display:flex; gap:4px; flex-shrink:0;">
            ${!f.isTrainer ? `<button class="btn" style="font-size:9px; padding:4px 6px; background:var(--red); box-shadow:1px 1px 0 var(--ink); white-space:nowrap; width:auto;" onclick="actionSendToBox(${index})">ボックスへ</button>` : ''}
            <button class="btn" style="font-size:9px; padding:4px 6px; background:var(--blue, #4a90d9); box-shadow:1px 1px 0 var(--ink); white-space:nowrap; width:auto;" onclick="openStatusView(${index})">ステータス</button>
            <button class="btn" style="font-size:9px; padding:4px 6px; background:var(--plum); box-shadow:1px 1px 0 var(--ink); white-space:nowrap; width:auto;" onclick="openEquipManager(${index})">そうび変更</button>
          </div>
        </div>
        <div class="roster-stats" style="width: 100%; text-align: left;">
          <div style="color:#e0a83a; font-weight:800; font-size:10px; margin-bottom:2px;">${stars(f)}</div>
          HP: ${Math.max(0, Math.ceil(f.hp))}/${f.maxHp} ・ ATK: ${f.atk}<br>
          <span style="font-size:9px; opacity:0.8; font-weight:700;">頭: ${headText} | 服: ${bodyText} | 足: ${legText}</span>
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
  const el = document.getElementById('party-roster');
  
  const rooms = box.length > 0 ? box.map((f, index) => {
    const stars = f.rarity ? '★'.repeat(f.rarity) : '';
    const freshDot = (typeof getFreshnessDotHtml === 'function') ? getFreshnessDotHtml(f) : '';
    // 2026/08/02 追加: 「冷蔵庫に入れている間は劣化が止まっている」ことを実際に見て確認できるように、
    // 鮮度対象の子にだけ保存中バッジを出す(見た目だけでなく機能していることの可視化)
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
        <button class="box-room-eat-btn" title="食べる" onclick="event.stopPropagation(); requestEatFromBox(${index});">🍽</button>
      </div>
    `;
  }).join('') : '';

  el.innerHTML = `
    <div style="text-align:left;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; border-bottom:2px solid var(--ink); padding-bottom:6px;">
        <span class="display" style="font-size:13px; color:var(--plum);">🧊 なかまの れいぞうこ (${box.length}体)</span>
        <button class="btn" style="font-size:10px; padding:4px 8px; box-shadow:1.5px 1.5px 0 var(--ink);" onclick="renderPartyRoster()">もどる</button>
      </div>
      <div style="font-size:9px; opacity:0.7; font-weight:700; margin-bottom:6px; color:#3d6b7a;">❄️ ここに入れている間は 鮮度が劣化しないよ</div>
      <div class="box-house-grid">
        ${rooms || '<div style="grid-column: span 5; text-align:center; padding:35px 0; font-size:11px; opacity:0.6; font-weight:700; color:#3d6b7a;">なにも 入っていないよ</div>'}
      </div>
    </div>
  `;
}
window.renderBoxRoster = renderBoxRoster;

window.actionCallFromBox = function(index) {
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
          <div style="font-size:10px; color:var(--red); font-weight:800;">Lv.${level} ${fighter.element ? `／ ${ELEMENT_NAMES[fighter.element]}属性` : ''}</div>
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
  const el = document.getElementById('party-roster');
  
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
      <div>
        ${slotsHtml}
      </div>
    </div>
  `;
};

window.actionUnequip = function(fighterIdx, part) {
  const fighter = getAllFighters()[fighterIdx];
  unequipItem(fighter, part);
  openEquipManager(fighterIdx);
};

window.showEquipOptions = function(fighterIdx, part) {
  // アイテムを1つ選ぶだけの画面なので、自動そうびボタンはここでは隠す (2026/08/03 追加)
  const autoEquipBtnEl = document.getElementById('btn-auto-equip');
  if (autoEquipBtnEl) autoEquipBtnEl.style.display = 'none';

  const fighter = getAllFighters()[fighterIdx];
  const el = document.getElementById('party-roster');
  
  // 未装備の装備アイテムのうち、該当部位のものを探す
  const options = playerEquipInventory.filter(item => item.part === part && !item.equippedTo);
  
  const optionsHtml = options.length > 0 
    ? options.map(item => `
        <div style="display:flex; align-items:center; justify-content:space-between; border-bottom:1px dashed var(--ink); padding:8px 0;">
          <div style="display:flex; flex-direction:column; text-align:left; gap:2px;">
            <span style="font-weight:800; font-size:12px; color:var(--green);">${item.name}</span>
            <span style="font-size:9px; font-weight:700; opacity:0.8;">HP+${item.hpBonus} / ATK+${item.atkBonus} (${'★'.repeat(item.rarity)}${'☆'.repeat(5 - item.rarity)})</span>
          </div>
          <button class="btn" style="font-size:10px; padding:4px 8px; background:var(--green); box-shadow:1px 1px 0 var(--ink);" onclick="actionEquip(${fighterIdx}, ${item.id})">そうび</button>
        </div>
      `).join('')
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
  const item = playerEquipInventory.find(eq => eq.id === itemId);
  if (item) {
    equipItem(fighter, item);
  }
  openEquipManager(fighterIdx);
};

document.getElementById('btn-open-party').addEventListener('click', () => {
  renderPartyRoster();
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
    renderPartyRoster();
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
   初期化
--------------------------------------------------------- */
updateCurrencyUI();
resizeIslandCanvas();
