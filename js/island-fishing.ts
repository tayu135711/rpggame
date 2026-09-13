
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
    const el = document.getElementById(id)!;
    if (el) el.textContent = String(food);
  });
  const confirmEl = document.getElementById('fish-food-count-confirm')!;
  if (confirmEl) confirmEl.textContent = String(food);
  const ringStatusEl = document.getElementById('fishing-ring-status')!;
  if (ringStatusEl) ringStatusEl.textContent = `食べられる魚: ${food}　えさ: ${Math.max(0, Number(baitCount || 0))}こ`;
  const totalEl = document.getElementById('fish-catch-total')!;
  if (totalEl) totalEl.textContent = String(total);
  const baitEl = document.getElementById('fishing-bait-status')!;
  if (baitEl) baitEl.textContent = `えさ ${Math.max(0, Number(baitCount || 0))}こ`;
  const rodEl = document.getElementById('fishing-rod-status')!;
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

/**
 * 釣り上げる魚の魚種テーブル (2026/09 追加: 釣り成果カットイン用)。
 * weightが大きいほど出やすい。sizeCmは種ごとの体長レンジで、つりざおの段階が
 * 上がるほど大きめのサイズが出やすくなるよう startFishing() 側で軽くゲタを履かせる。
 */
const FISH_SPECIES = [
  { name: 'アジ',   minCm: 15, maxCm: 28,  weight: 30 },
  { name: 'イワシ', minCm: 10, maxCm: 20,  weight: 30 },
  { name: 'サバ',   minCm: 20, maxCm: 35,  weight: 20 },
  { name: 'タイ',   minCm: 25, maxCm: 45,  weight: 12 },
  { name: 'ヒラメ', minCm: 20, maxCm: 40,  weight: 12 },
  { name: 'ブリ',   minCm: 40, maxCm: 70,  weight: 6  },
  { name: 'マグロ', minCm: 60, maxCm: 120, weight: 2  },
];

/** つりざおの段階に応じて魚種・サイズを抽選する */
function pickFishCatch(rodTier: number): { name: string; sizeCm: number } {
  const totalWeight = FISH_SPECIES.reduce((sum, f) => sum + f.weight, 0);
  let r = Math.random() * totalWeight;
  let species = FISH_SPECIES[FISH_SPECIES.length - 1]!;
  for (const f of FISH_SPECIES) {
    if (r < f.weight) { species = f; break; }
    r -= f.weight;
  }
  const rodSizeBonus = Math.max(0, (rodTier || 0) - 1) * 2; // 上位ロッドほど少し大きめが出やすい
  const sizeCm = Math.round(species.minCm + Math.random() * (species.maxCm - species.minCm) + rodSizeBonus);
  return { name: species.name, sizeCm: Math.min(sizeCm, species.maxCm + rodSizeBonus) };
}

/**
 * 釣り成果の「お披露目カットイン」(2026/09 追加)。竿を掲げて魚種・サイズ・
 * 食べられる魚+1をクラシックなRPGウィンドウで見せる。数秒後に自動で閉じるが、
 * タップ/クリックですぐ閉じてもよい。
 */
function showFishCatchCutin(catchInfo: { name: string; sizeCm: number }): void {
  const modal = document.getElementById('fish-catch-modal');
  if (!modal) {
    showToast(`<span style="color:var(--green);">魚を つった！ 食べられる魚 ${fishFoodCount}ひき</span>`);
    return;
  }
  const nameEl  = document.getElementById('fish-catch-name');
  const sizeEl  = document.getElementById('fish-catch-size');
  const countEl = document.getElementById('fish-catch-food-count');
  if (nameEl)  nameEl.textContent  = catchInfo.name;
  if (sizeEl)  sizeEl.textContent  = `${catchInfo.sizeCm}cm`;
  if (countEl) countEl.textContent = '食べられる魚 +1';

  modal.style.display = 'flex';
  modal.classList.remove('fish-catch-pop');
  void (modal as HTMLElement).offsetWidth; // リフロー強制でアニメーションを再生させる
  modal.classList.add('fish-catch-pop');

  const closeBtn = document.getElementById('btn-fish-catch-close');
  let closed = false;
  const doClose = () => {
    if (closed) return;
    closed = true;
    modal.style.display = 'none';
    if (closeBtn) closeBtn.removeEventListener('click', doClose);
    clearTimeout(autoTimer);
  };
  const autoTimer = setTimeout(doClose, 2200);
  if (closeBtn) closeBtn.addEventListener('click', doClose);
}

/** 釣り場の目印(常時表示のビルボード。値引きシールと同じCanvasテクスチャ方式) */
function buildFishingSpotMarker() {
  const group = new THREE.Group();

  // ウキ(赤と白の球体)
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
function closestPointOnSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const abx = bx - ax, abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  let t = abLenSq > 0 ? ((px - ax) * abx + (pz - az) * abz) / abLenSq : 0;
  t = Math.max(0, Math.min(1, t));
  return { x: ax + abx * t, z: az + abz * t };
}
function distanceToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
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
 * 2026/09/01 修正: ISLAND_RADIUSが固定値からgetCurrentIslandRadius()(フェーズ制)に
 * 変わったため、ここもそれに合わせて呼び出すよう変更。
 */
function computeDockApproachStart(dockRootPos: { x: number; z: number }) {
  const len = Math.hypot(dockRootPos.x, dockRootPos.z) || 1;
  const targetDist = Math.max(0, getCurrentIslandRadius() - 1.0); // 通常可動域へ1ユニット食い込ませて隙間をなくす
  return {
    x: dockRootPos.x / len * targetDist,
    z: dockRootPos.z / len * targetDist,
  };
}

const FISHING_DOCK_APPROACH_START = computeDockApproachStart(FISHING_DOCK_START);
function isOnFishingDock(x: number, z: number) {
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
function isOnPortDock(x: number, z: number) {
  return distanceToSegment(
    x, z,
    PORT_DOCK_APPROACH_START.x, PORT_DOCK_APPROACH_START.z,
    PORT_DOCK_END.x, PORT_DOCK_END.z
  ) <= 0.9;
}

/**
 * 2026/09/01 追加: FISHING_DOCK_APPROACH_START/PORT_DOCK_APPROACH_STARTは
 * 読み込み時に一度だけgetCurrentIslandRadius()の値で計算されるconstなので、
 * ステージクリアで島の可動範囲フェーズが切り替わっても自動では追従しない。
 * refreshIslandBoundary()(island-scene.ts)からフェーズ切り替え時に呼んでもらい、
 * 既存のオブジェクトのx/zをその場で書き換える(再代入すると他ファイルが握っている
 * 参照が古いままになるため、プロパティ上書きにしている)。
 */
function updateDockApproachPoints(): void {
  const fishing = computeDockApproachStart(FISHING_DOCK_START);
  FISHING_DOCK_APPROACH_START.x = fishing.x;
  FISHING_DOCK_APPROACH_START.z = fishing.z;
  const port = computeDockApproachStart(PORT_POS);
  PORT_DOCK_APPROACH_START.x = port.x;
  PORT_DOCK_APPROACH_START.z = port.z;
}
window.updateDockApproachPoints = updateDockApproachPoints;

/**
 * 釣り竿を投げるアニメーション (2026/08/15 追加)。
 * 「投げるところが見た目でわからない」との要望を受け、ウキ(マーカー)が
 * プレイヤー側から釣りポイントへ放物線を描いて飛んでいくようすを表現する。
 * 見た目だけの演出で、待ち時間やあたり判定などのゲームロジックには影響しない。
 * 島の桟橋・迷路内の釣りゲート(ステージ6・7)の両方から共通で呼び出せる。
 */
function animateFishingCastArc(marker: any, fromX: number, fromZ: number, toX: number, toZ: number, durationMs = 550) {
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
  const ringBoxEl = document.getElementById('fishing-ring-box')!;
  if (ringBoxEl) {
    ringBoxEl.addEventListener('click', () => {
      if (fishingState === 'bite' && fishingRingCtrl) fishingRingCtrl.press();
    });
  }
}
/** 釣り場マーカーのぷかぷか浮くアニメ */
function updateFishingIdle(dt: number) {
  fishingIdleTime += dt;
  fishingSpotMarker.position.y = 0.1 + Math.sin(fishingIdleTime * 2.0) * 0.05;
}

// 'idle' (何もしていない) → 'waiting' (竿を投げて待機中) → 'bite' (食いついた、あわせ中)
let fishingState        = 'idle';
let fishingCooldownUntil = 0;
let fishingInteractKeyWasDown = false;
let fishingRingCtrl: any = null; // 円形タイミングゲージの制御オブジェクト (2026/08/05 追加)
const fishingTalkHintEl = document.getElementById('fishing-talk-hint')!;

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
let pendingFishingStartAction: (() => void) | null = null;
const fishingStartConfirmPanel = document.getElementById('fishing-start-confirm-panel')!;
const btnFishingStartYes = document.getElementById('btn-fishing-start-yes')!;
const btnFishingStartNo  = document.getElementById('btn-fishing-start-no')!;

function showFishingStartConfirm(action: () => void) {
  pendingFishingStartAction = action;
  fishingStartConfirmOpen = true;
  window.fishingStartConfirmOpen = true; // 2026/09/01 追加: window側が初回読み込み時のfalseで
  // 固定されたまま更新されず、maze-generate.ts側の「釣りゲート開始確認中は他の操作をブロック
  // する」ガードが常にすり抜けてしまっていたバグの修正(gateConfirmOpen等と同じ再同期パターン)
  if (fishingStartConfirmPanel) fishingStartConfirmPanel.style.display = 'block';
}
function hideFishingStartConfirm() {
  fishingStartConfirmOpen = false;
  window.fishingStartConfirmOpen = false; // 2026/09/01 追加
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
    if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel();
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
    // 2026/09/11 修正(バグ): ここだけ「stage2.unlocked(=ステージ1クリアで即true)」という
    // 古い基準を使っていたため、実際の解放判定(isItemShopUnlocked、ステージ2クリアが必要)より
    // 早いタイミングで「どうぐやで えさを買おう」と案内してしまい、行ってみるとまだ閉まっている
    // という食い違いが起きていた。実際の判定関数に統一する。
    const shopUnlocked = (typeof window !== 'undefined' && typeof window.isItemShopUnlocked === 'function') ? window.isItemShopUnlocked() : true;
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

  const rod = FISHING_ROD_TIERS[fishingRodTier]!;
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
function triggerFishingBite(rod: any) {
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
  openFishingRingUI(rod, (success: boolean) => landFish(success));
}

/**
 * 円形タイミングゲージのポップアップを開く (2026/08/05 追加)。
 * 針が成功ゾーンに重なった瞬間にZであわせる。判定確定後にonResult(success)を呼ぶ。
 * 島の釣り場・迷路内の釣りゲート(ステージ6)で共通利用する。
 */
function openFishingRingUI(rod: any, onResult: (success: boolean) => void) {
  const modal   = document.getElementById('fishing-ring-modal')!;
  const promptEl = document.getElementById('fishing-ring-prompt')!;
  const wrapEl   = document.getElementById('fishing-ring-wrap')!;
  const ringEl   = document.getElementById('fishing-ring-el')!;
  const actionEl = document.getElementById('fishing-ring-action')!;
  updateFishUI();
  if (!modal || !ringEl || typeof createTimingRing !== 'function') { onResult(true); return; } // 保険: UI/部品が無ければ即成功にして遊びを止めない

  if (promptEl) promptEl.textContent = '…きた！ 今だ！';
  if (wrapEl) wrapEl.style.display = 'flex';
  if (actionEl) actionEl.style.opacity = '1';
  modal.style.display = 'block';

  let hitTimer: ReturnType<typeof setTimeout> | null = null;
  fishingRingCtrl = createTimingRing(ringEl, {
    durationMs: rod.ringSpinMs,
    zoneSizeDeg: rod.zoneSizeDeg,
    ringColor: '#c98a2b',
    onResult: (success: boolean) => {
      if (hitTimer) clearTimeout(hitTimer);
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
function landFish(success: boolean) {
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
  const catchInfo = pickFishCatch(fishingRodTier);
  showFishCatchCutin(catchInfo);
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

// 2026/08/28 追加: const/letがwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.FISHING_ROD_TIERS = FISHING_ROD_TIERS;
window.fishingStartConfirmOpen = fishingStartConfirmOpen;
