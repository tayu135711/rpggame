/* ---------------------------------------------------------
   島のリサイズ対応
--------------------------------------------------------- */
/** 島カメラの基準FOV(横画面ではこの値のまま。縦画面の補正は gfxPortraitFov) */
const ISLAND_CAMERA_BASE_FOV = 45;
function resizeIslandCanvas() {
  const w = islandCanvas.clientWidth  || 400;
  const h = islandCanvas.clientHeight || 400;
  islandRenderer.setSize(w, h, false);
  if (typeof islandComposer !== 'undefined') islandComposer.setSize(w, h);
  islandCamera.aspect = w / h;
  // 2026/12/05 追加(実機報告): 縦画面ではFOV45固定だと水平視野が狭く、設定の
  // 「カメラの距離」を変えても寄って見えた。縦画面だけFOVを広げる。
  // 食事・料理の寄り演出は followIslandCamera が毎フレーム画角を設定し直し、
  // 終了時も開始時の画角へ復元するので、ここで上書きしても演出は保たれる。
  if (typeof window.getPortraitFov === 'function') {
    islandCamera.fov = window.getPortraitFov(ISLAND_CAMERA_BASE_FOV, islandCamera.aspect);
  }
  islandCamera.updateProjectionMatrix();
}

// 2026/07/30 追加: 「全画面にしてほしい」との指摘への対応。
// window の resize イベントだけに頼っていると、ウィンドウ自体は動かさずに
// レイアウトだけが変わるケース(フォント読み込み後の再計算やDPI/ズームの違いなど)で
// キャンバスのサイズが正しく再計算されないことがあったため、コンテナの実サイズを
// 直接監視するResizeObserverで確実に追従させる。
if (typeof ResizeObserver !== 'undefined') {
  const islandCanvasWrapEl = document.getElementById('island-canvas-wrap')!;
  if (islandCanvasWrapEl) {
    new ResizeObserver(() => resizeIslandCanvas()).observe(islandCanvasWrapEl);
  }
}

// 噴水・建物との簡易当たり判定 (2026/07/25 追加。円形の障害物として扱う)
const islandObstacles = [
  { x: -6.5, z: -2.6, r: 1.15 }, // ガチャの建物
  { x: 6.5,  z: -2.6, r: 1.15 }, // どうぐやの建物
  { x: TAKEO_POS.x, z: TAKEO_POS.z, r: 0.6 }, // タケオさん
  { x: MUKIMUKI_POS.x, z: MUKIMUKI_POS.z, r: 0.6 }, // ムキムキマン (2026/12/03 追加)
  { x: PORT_POS.x,  z: PORT_POS.z,  r: 1.3 }, // 港の桟橋
  { x: 0, z: -6.6, r: 1.05 }, // ダイヤショップの建物
];
const islandDynamicObstacles: Array<{ key: string; x: number; z: number; r: number }> = [];
(window as any).registerIslandDynamicObstacle = (key: string, x: number, z: number, r: number) => {
  const existing = islandDynamicObstacles.find(o => o.key === key);
  if (existing) { existing.x = x; existing.z = z; existing.r = r; }
  else islandDynamicObstacles.push({ key, x, z, r });
};
(window as any).unregisterIslandDynamicObstacle = (key: string) => {
  const index = islandDynamicObstacles.findIndex(o => o.key === key);
  if (index >= 0) islandDynamicObstacles.splice(index, 1);
};
const movableDecorationTargets = typeof window.getIslandMovableDecorationTargets === 'function'
  ? window.getIslandMovableDecorationTargets()
  : [];
movableDecorationTargets.forEach((target: any) => {
  const key = target.id === 'fountain' ? 'island-fountain' : `island-decoration:${target.id}`;
  if (!target.id.startsWith('boundary-rock-')) {
    (window as any).registerIslandDynamicObstacle(key, target.x, target.z, target.radius);
  }
});
// 2026/12/11 追加: 島の歩ける面の高さ。桟橋の板の上では
// 足元をその高さに合わせ、段差が大きすぎる場所は歩いて越えられないようにする
// (主人公の y が常に 0 だと、板に体がめり込んで見えるため)。
// みはらし台のスロープ対応は撤去(2026/12/11)で、感謝の広場の台座対応は
// 広場の撤去(2026/12/14)で、それぞれ役目を終えた。
const ISLAND_STEP_LIMIT = 0.35; // 歩いて越えられる段差の上限(これを超えると壁扱い)
function getIslandGroundHeightAt(x: number, z: number): number {
  // 2026/12/24 修正: 広場(0.05)・草地(0.03)の表面ぶん足元が沈んでいた。
  // 建物は上げず、歩く側(主人公・住民・祝いコピー)の基準だけ表面に合わせる。
  let height = (typeof (window as any).islandSurfaceHeightAt === 'function')
    ? (window as any).islandSurfaceHeightAt(x, z) : 0;
  // 桟橋の板の上面(釣り桟橋 y=0.07 / 港の桟橋 y=0.06)
  if (typeof isOnFishingDock === 'function' && isOnFishingDock(x, z)) height = Math.max(height, 0.07);
  if (typeof isOnPortDock === 'function' && isOnPortDock(x, z)) height = Math.max(height, 0.06);
  return height;
}
// from の高さから to へ歩いて移れるか(上りも下りも段差の上限まで)
function canIslandStepTo(fromHeight: number, toX: number, toZ: number): boolean {
  const toHeight = getIslandGroundHeightAt(toX, toZ);
  if (toHeight - fromHeight > ISLAND_STEP_LIMIT) return false;
  if (fromHeight - toHeight > ISLAND_STEP_LIMIT) return false;
  return true;
}
(window as any).getIslandGroundHeightAt = getIslandGroundHeightAt;
// 2026/12/24 追加(6周目): 島住民の徘徊も主人公と同じ障害物判定を使う
(window as any).collidesWithIslandObstacles = collidesWithIslandObstacles;
(window as any).canIslandStepTo = canIslandStepTo;

function collidesWithIslandObstacles(x: number, z: number, margin = 0.42, fromX?: number, fromZ?: number) {
  // 2026/12/09 追加(詰み防止): すでに障害物の内側にいる(出現・飾りの移動などで
  // 入ってしまった)ときは、めり込みが深くならない動きだけは許す。村の壁
  // (collidesWithWalls)やフィールドの丸型障害物(checkCollision)と同じ脱出救済。
  // from を渡さない呼び出し(配置可否の確認など)は従来どおり厳密に判定する。
  const hits = (ox: number, oz: number, or: number): boolean => {
    const depth = or + margin - Math.hypot(x - ox, z - oz);
    if (depth <= 0) return false;
    if (typeof fromX === 'number' && typeof fromZ === 'number') {
      const fromDepth = or + margin - Math.hypot(fromX - ox, fromZ - oz);
      if (fromDepth > 0 && depth <= fromDepth + 1e-6) return false;
    }
    return true;
  };
  const hitsStatic = islandObstacles.some(o => {
    // 港の円形コリジョンは桟橋の上にもかかっていたため、見た目では通れる
    // 桟橋の入口〜船の手前で止まることがあった。桟橋レーン上では港の
    // オブジェクト衝突だけを無効にし、海へ出られる範囲は既存の桟橋判定に任せる。
    if (o.x === PORT_POS.x && o.z === PORT_POS.z && isOnPortDock(x, z)) return false;
    // 2026/08/17 修正(重要バグ): タケオの当たり判定はislandObstaclesに最初の1回だけ
    // 固定で入っており、takeoNPC.visible = false で姿を消した後も円形コリジョンだけが
    // 残り続けて、いない場所にぶつかり続けていた。見た目(visible)と連動させ、
    // タケオが不在の間はこの障害物を無効にする。
    if (o.x === TAKEO_POS.x && o.z === TAKEO_POS.z
      && (!takeoNPC.visible || (typeof (window as any).isTakeoPortExitWalking === 'function' && (window as any).isTakeoPortExitWalking()))) return false;
    // 2026/12/19 修正(厳し目評価): 未解放の店は建物が見えないのに当たり判定だけ残り、
    // 何もない場所で止まっていた。見た目(visible)と連動させ、未解放の間は無効にする。
    if (o.x === -6.5 && o.z === -2.6 && typeof islandShop !== 'undefined' && !islandShop.visible) return false; // 食材合成屋
    if (o.x === 6.5 && o.z === -2.6 && typeof islandHouse !== 'undefined' && !islandHouse.visible) return false; // どうぐや
    if (o.x === 0 && o.z === -6.6 && typeof islandDiamondShop !== 'undefined' && !islandDiamondShop.visible) return false; // ダイヤショップ
    return hits(o.x, o.z, o.r);
  });
  if (hitsStatic) return true;
  return islandDynamicObstacles.some(o => hits(o.x, o.z, o.r));
}

/**
 * 島の出現地点(0, 3.6)へプレイヤーを置く。動かせる飾り(噴水など)が
 * 出現地点の上に置かれた旧セーブでも詰まらないよう、重なっていたら
 * 近くの空いた場所へずらす(2026/12/09 追加)。
 */
function placeIslandPlayerAtSpawn(): void {
  islandPlayer.position.set(0, 0, 3.6);
  if (!collidesWithIslandObstacles(0, 3.6)) return;
  const islandRadius = typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() : 12;
  for (let ring = 0.6; ring <= 4.8; ring += 0.6) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const x = Math.cos(a) * ring, z = 3.6 + Math.sin(a) * ring;
      if (Math.hypot(x, z) > islandRadius - 0.5) continue;
      if (!collidesWithIslandObstacles(x, z)) {
        islandPlayer.position.set(x, 0, z);
        return;
      }
    }
  }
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
  const flexOpen = (id: string) => document.getElementById(id)?.style.display === 'flex';
  return (
    isAnyModalOpen() ||
    // 2026/12/05 追加(状態の組み合わせ対策): main.ts の isFieldMenuOpen と同じく、
    // 見えているオーバーレイ全般を DOM から検出する (modal-manager.ts の
    // isAnyOverlayVisible)。これにより、従来どの列挙にも入っていなかった
    // PvPルーム (.pvp-overlay) 表示中も島の時間が止まり、裏でログインボーナスの
    // 紹介会話や解放通知が割り込むこともなくなる。下のID列挙は .modal-overlay で
    // ない要素とフラグ系のために残す。
    (typeof isAnyOverlayVisible === 'function' && isAnyOverlayVisible()) ||
    flexOpen('party-modal') ||
    flexOpen('dex-modal') ||
    flexOpen('dex-new-registration') ||
    flexOpen('inventory-modal') ||
    flexOpen('todo-modal') ||
    flexOpen('fish-catch-modal') ||
    // 2026/08/14 追加: 桟橋の釣りでも「あわせ」リング中に歩いて離れられてしまっていたため、
    // main.js側のisFieldMenuOpen()と合わせてこちらにも入れる(fishing-ring-modalはblock表示)
    document.getElementById('fishing-ring-modal')?.style.display === 'block' ||
    !!document.getElementById('island-menu-dropdown-panel')?.classList.contains('open') ||
    (typeof eatConfirmOpen !== 'undefined' && eatConfirmOpen) ||
    // 2026/09/24 追加: 島で開く可能性のあるモーダルを追加
    flexOpen('evolution-modal') ||
    flexOpen('fusion-reveal-modal') ||
    flexOpen('help-modal') ||
    // 2026/10/16 追加: 設定モーダル(#audio-settings-modal)は style.display ではなく .show クラスで開くため別判定
    !!document.getElementById('audio-settings-modal')?.classList.contains('show') ||
    flexOpen('shop-quiz-modal') ||
    flexOpen('shrine-quiz-modal') ||
    flexOpen('shrine-result-modal') ||
    flexOpen('dex-viewer-modal') ||
    // 2026/09/01 追加: デコレーションの「むき調整プレビュー」はA/D・矢印キーを回転に使うため、
    // 開いている間は通常の島移動を止めないと、回そうとした分だけ島を歩いてしまう。
    (typeof decorationPreviewActive !== 'undefined' && decorationPreviewActive) ||
    // 2026/09/15 追加(重要バグ修正): 汎用ConfirmDialog(confirm-dialog.ts、どうぐや/ダイヤ
    // ショップ/合成屋/港/宝箱/回復スポット等が共通で使う confirmDialogOpen)がここに
    // 含まれていなかったため、「どうぐやに行きますか？」等が表示されている間もプレイヤーが
    // 裏でWASD移動し続けられてしまっていた。近づいてダイアログが開いた直後、そのまま前進を
    // 続けると各施設の updateXxxProximity() が次フレームで dist>2.2 を検出して即座に
    // closeConfirmDialog() してしまい、「プルプルプルルと音は鳴るがダイアログが一瞬で消えて
    // 見えない」という報告の原因になっていた。他のモーダルと同様にここへ追加し、
    // ダイアログ表示中は島の移動そのものを止める。
    (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) ||
    // 2026/09/15 追加(同種バグの横展開調査で発見): 会話ウィンドウ(dialogueOpen、story.ts)は
    // 画面下の小さなボックスで島シーン自体を覆わないため、この判定に入っていないと会話中も
    // 裏でWASD移動できてしまう。迷路/フィールド側は main.ts の isFieldMenuOpen() 相当の判定に
    // 既に dialogueOpen が入っているのに、島マップ側だけ抜けていた非対称を解消する。
    // (updateTakeoProximity側のコメントは「showDialogue中はメインループ側で島の移動が止まる」
    // 前提で書かれていたが、実際には止まっていなかった)
    (typeof dialogueOpen !== 'undefined' && dialogueOpen) ||
    // 2026/09/15 追加(同種): デコレーションの「かざれるアイテムを選んでね」一覧
    // (decorationPickerOpen)も、同じ設置フローの後半にある「むき調整プレビュー」
    // (decorationPreviewActive、既にここでブロック済み)と扱いを揃える。
    (typeof decorationPickerOpen !== 'undefined' && decorationPickerOpen) ||
    // 2026/09/15 追加(同種・予防的): 釣り開始確認(fishingStartConfirmOpen)は距離超過での
    // 自動クローズこそ無い(ボタン操作待ち)ものの、表示中に歩き回れてしまう点は同じ穴。
    // フィールド側(main.ts)の判定には元から入っており、島側だけ抜けていた。
    (typeof fishingStartConfirmOpen !== 'undefined' && fishingStartConfirmOpen) ||
    // 2026/12/03 追加(釣り大会): ステージ選択画面と店の画面(どうぐや・ダイヤショップ・合成屋)も
    // 「開いているメニュー」に入れる。以前は入っておらず、釣りの待機中にステージ選択や
    // 店を開くと、アタリのリングがその画面の上に割り込んで出てしまっていた。
    // (どれも display:block で開く game-screen なので、flex判定では拾えない)
    document.getElementById('stage-select-screen')?.style.display === 'block' ||
    document.getElementById('ex-stage-select-screen')?.style.display === 'block' ||
    document.getElementById('shop-screen')?.style.display === 'block' ||
    document.getElementById('diamond-shop-screen')?.style.display === 'block' ||
    document.getElementById('fusion-shop-screen')?.style.display === 'block' ||
    // 2026/12/03 追加(QA第1周・C): 島で開くモーダルが漏れていた。どれも .modal-overlay
    // (flex表示)で画面を覆うのに、ここに入っていないと開いている間もWASD/十字キーで
    // 裏を歩けてしまい、近接確認ダイアログがモーダルの上に割り込んで出ていた。
    // ・login-bonus-modal: 島に着いた直後に開く(ログインボーナス)。
    // ・ally-draw-modal: タケオの誘い→会話のあとに開く(お絵かき)。会話が終わると
    //   dialogueOpen が落ちるため、描いている最中も歩けてしまっていた。
    flexOpen('login-bonus-modal') ||
    flexOpen('ally-draw-modal')
  );
}

let lastIslandFootstepAt = 0; // 2026/09/16 追加: 足音の間引き用タイマー
let smoothIslandMoveX = 0;
let smoothIslandMoveZ = 0;
let islandPlayerEatAnimation: {
  player: any;
  startedAt: number;
  leftPosition: [number, number, number];
  leftRotation: [number, number, number];
  rightPosition: [number, number, number];
  rightRotation: [number, number, number];
  headRotation: [number, number, number];
  playerRotation: [number, number, number];
  cameraFov: number;
  food: any;
  // 2026/12/16 追加(期限モーション): fresh=通常 / stale=賞味期限切れ(少し元気が落ちる) /
  // spoiled=消費期限切れ・傷んでいる(おそるおそる食べ、不安が残る)。演出長3200msは不変。
  variant: 'fresh' | 'stale' | 'spoiled';
  sweatDrops: any[];
  blockyMixerPaused: boolean;
  eyes: { open: boolean; blink: boolean };
  eyeBaseScales?: { obj: any; sy: number }[];
} | null = null;
let islandPlayerCookingAnimation: {
  player: any;
  startedAt: number;
  leftPosition: [number, number, number];
  leftRotation: [number, number, number];
  rightPosition: [number, number, number];
  rightRotation: [number, number, number];
  headRotation: [number, number, number];
  playerRotation: [number, number, number];
  cameraFov: number;
  pot: any;
  spoon: any;
  chefHat: any;   // 2026/12/03 追加: コック帽(料理中だけ頭にかぶる)
  chefApron: any; // 2026/12/03 追加: エプロン(料理中だけ体につける)
  eyes: { open: boolean; blink: boolean };
  eyeBaseScales?: { obj: any; sy: number }[];
} | null = null;

// 2026/12/09 追加(実機指摘): 島帰還で回復したとき、主人公が回復したことが
// 見た目で分かるよう、緑の光の粒が下から舞い上がり、小さく跳ねて伸びる
// 短い演出を出す。回復量・全回復の仕様は変えず、実際に回復したときだけ始める。
interface IslandHealParticle {
  mesh: any;
  angle: number;
  radius: number;
  speed: number;
  phase: number;
  size: number;
}
interface IslandHealResidentState {
  model: any;
  index: number;
  baseScale: number;
  basePosY: number;
  baseRotationY: number;
  armBaseLX: number;
  armBaseLZ: number;
  armBaseRX: number;
  armBaseRZ: number;
  group: any;
  ring: any;
  particles: IslandHealParticle[];
}
interface IslandHealAnimationState {
  startedAt: number;
  duration: number;
  hero: any;
  baseScale: number;
  basePosY: number;
  baseRotationZ: number;
  prevBlockyMixerPaused: any;
  leftBaseQ: any;
  rightBaseQ: any;
  leftSide: number;
  rightSide: number;
  usePalmTwist: boolean;
  headBaseX: number;
  legBaseLX: number;
  legBaseRX: number;
  group: any;
  ring: any;
  particles: IslandHealParticle[];
  residents: IslandHealResidentState[];
  finished: boolean;
}
let islandHealAnimation: IslandHealAnimationState | null = null;

/* ---------------------------------------------------------
   ステージクリアのお祝い一幕 (2026/12/06 追加)
   ボスを倒して島へ戻ると、仲間全員が集まってカメラの方を向き、そろって喜ぶ
   (電波人間の動画が手本)。動きは戦闘の勝利ポーズ (computeVictoryPose) を流用する。
   クリアの保存・解放は battle-commands.ts の finishClear で完了済みで、
   ここは保留データ (window.pendingStageClearCelebration) を消費して
   演出とリザルト表示だけを行う。演出を途中で閉じても処理は二重に走らない。
--------------------------------------------------------- */
interface IslandClearCelebrationEntry {
  model: any;
  index: number;
  height: number;
  isHero: boolean;
  baseRotationY: number;
  basePosY: number;
  baseScale: number;
  prevBlockyMixerPaused: any;
  armBase?: { lx: number; lz: number; rx: number; rz: number };
  exitFrom?: { rotY: number; posY: number; scale: number; armLx: number; armLz: number; armRx: number; armRz: number };
}
interface IslandClearCelebrationState {
  startedAt: number;
  entries: IslandClearCelebrationEntry[];
  payload: { stageNo: number | null; stageName: string; loot: any[]; hadChest: boolean };
  finished: boolean;
  hiddenResidents?: any[];
  hiddenResidentScales?: { model: any; sx: number; sy: number; sz: number; exitSx?: number; exitSy?: number; exitSz?: number }[];
  exitingAt?: number;
}
const CLEAR_CELEBRATION_ENTER_MS = 280; // 仲間コピーの拡大入場
const CLEAR_CELEBRATION_EXIT_MS = 240;  // スキップ/終了で基準姿勢へ戻す時間
let islandClearCelebration: IslandClearCelebrationState | null = null;
let clearCelebrationWaitTimer: { cancel: () => void } | null = null;

/**
 * 島演出(食事・料理・回復・クリア祝い)の仮想時計
 * (2026/12/16 追加・モーション点検ループ15)。
 * 以前は performance.now() の実時間で経過を数えていたため、縦持ち中や
 * タブ非表示の間に演出が裏で進み、横に戻した瞬間に終端へ跳んでいた。
 * 島描画の dt を積算して進めるので、縦持ち(main停止)・タブ復帰(dt
 * クランプ)では跳ばない。初期値を実時刻に合わせ、共通表示
 * (updateCharacterPresentation)の呼吸位相が通常時とずれないようにする。
 * 演出長・回復量・報酬は不変。
 */
// performance が無い抽出環境(vmのトップレベル)でも落ちないようガードする。
// ブラウザでは従来どおり performance.now() が初期値(位相は不変)。
let islandFxVirtualMs = (typeof performance !== 'undefined' && typeof performance.now === 'function')
  ? performance.now() : Date.now();
function advanceIslandFxClock(dt: number): number {
  islandFxVirtualMs += Math.min(0.1, Math.max(0, dt)) * 1000;
  return islandFxVirtualMs;
}
/** 縦持ち・タブ非表示中は待ちを消費しないタイマー(保険タイマーも同時計) */
function scheduleIslandFxHeldTimeout(fn: () => void, waitMs: number): { cancel: () => void } {
  const schedule = (window as any).scheduleHeldTimeout;
  if (typeof schedule === 'function') return schedule(fn, waitMs);
  const id = window.setTimeout(fn, waitMs);
  return { cancel: () => window.clearTimeout(id) };
}

/**
 * 漂着・出航の暗転/明転(#opening-fade の transition)を開始する
 * (2026/12/16 追加・モーション点検ループ26)。transition は縦持ちゲートで
 * 一時停止できず、パン・暗転待ち(保留タイマー/仮想時計)だけが止まって
 * 黒フェードだけゲート裏で終わっていた(横復帰時に漂着の明転や出航の
 * 暗転が済んだ状態から始まる)。開始そのものを横復帰・タブ復帰まで
 * 繰り延べる。フェード長・順序は不変。新しいフェードが予約されたら
 * 古い予約は世代で捨てる。
 */
let openingFadeGeneration = 0;
function startOpeningFade(fadeEl: HTMLElement, hidden: boolean): void {
  const generation = ++openingFadeGeneration;
  const apply = () => {
    if (generation !== openingFadeGeneration) return;
    if ((window as any).isPortraitOrientationBlocked?.()
      || (typeof document !== 'undefined' && document.hidden)) {
      window.setTimeout(apply, 100);
      return;
    }
    requestAnimationFrame(() => {
      if (generation !== openingFadeGeneration) return;
      fadeEl.classList.toggle('hidden', hidden);
    });
  };
  apply();
}

/**
 * ステージ選択プレビューの入り包絡(stageSceneReveal 500ms)を、別の
 * ステージへ切り替えたときだけ頭から再生する
 * (2026/12/16 追加・モーション点検ループ26)。has-image が付いたまま
 * 背景だけ差し替わるとアニメーションは再始動せず、画像が二値で
 * 切り替わっていた。同じステージの再選択では再生し直さない。
 */
function restartStagePreviewReveal(el: HTMLElement, key: string, hasImage: boolean): void {
  const changed = el.dataset.previewKey !== key;
  el.dataset.previewKey = key;
  if (!hasImage) { el.classList.remove('has-image'); return; }
  if (changed && el.classList.contains('has-image')) {
    el.classList.remove('has-image');
    void el.offsetWidth; // リフローを挟んで入り包絡を頭から再生する
  }
  el.classList.add('has-image');
}

// loop55島: ステージ詳細(名前・推奨Lv・出現てき・説明・情報)はタイルを
// 替えるたび本文だけ二値で替わっていた(風景プレビューはloop26で入り済み)。
// 実際に別のステージ/状態へ替わったときだけ.18秒で入れる。開いた直後の
// 初期選択(キーが未設定)と、同じタイルの再選択では再生しない。
let stageDetailShownKey: string | null = null;
function markStageDetailSwitched(key: string): void {
  const prev = stageDetailShownKey;
  stageDetailShownKey = key;
  if (prev === key) return;
  const ids = ['stage-detail-name', 'stage-detail-lv-badge', 'stage-preview-enemies',
    'stage-detail-desc', 'stage-detail-monsterlv', 'stage-detail-discovery', 'stage-detail-caution'];
  ids.forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('just-switched');
    if (prev !== null) { void el.offsetWidth; el.classList.add('just-switched'); }
  });
}

// loop55島: 試練詳細(アイコン・名前・説明)もタイル切替と解放直後の
// 再選択で二値で替わっていた(バー自体の入り.18秒・タイル/証/進捗の
// 解放入りは既存)。替わったときだけ.18秒で入れ、開いた直後の初回選択と
// 同じタイルの再選択では再生しない。
let exStageDetailShownKey: string | null = null;
function markExStageDetailSwitched(key: string): void {
  const prev = exStageDetailShownKey;
  exStageDetailShownKey = key;
  if (prev === key) return;
  ['ex-stage-detail-icon', 'ex-stage-detail-name', 'ex-stage-detail-desc'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('just-switched');
    if (prev !== null) { void el.offsetWidth; el.classList.add('just-switched'); }
  });
}

/** CLEAR!! 一幕かステージクリア結果が画面を占有しているか。帰還直後の案内会話はこれが終わるまで待つ。 */
function isStageClearPresentationOpen(): boolean {
  if (typeof document === 'undefined') return !!islandClearCelebration;
  const resultModal = document.getElementById('stage-clear-modal');
  const celebration = document.getElementById('stage-clear-celebration');
  return !!islandClearCelebration ||
    (!!resultModal && resultModal.style.display === 'flex') ||
    (!!celebration && celebration.classList.contains('show'));
}

function measureCelebrationModelHeight(model: any): number {
  const measuredCeleb = model && model.userData && model.userData.measuredSize;
  if (measuredCeleb && measuredCeleb.height > 0.1) {
    return measuredCeleb.height * (Math.abs(model.scale && model.scale.y) || 1);
  }
  try {
    const box = new THREE.Box3().setFromObject(model);
    const h = box.max.y - box.min.y;
    return (Number.isFinite(h) && h > 0.1) ? h : 1.05;
  } catch (e) { return 1.05; }
}

/**
 * 帰還直後に呼ばれる入口。会話・ログインボーナス・メニュー等が開いている間は
 * 少し待ってから始め、それらが閉じない/島を離れた場合は一幕を諦める
 * (クリア自体は保存済みなので、諦めても進行には影響しない)。
 */
function playStageClearCelebrationIfPending(): void {
  if (!(window as any).pendingStageClearCelebration) return;
  if (clearCelebrationWaitTimer != null) return; // 既に開始待ち
  const waitStartedAt = islandFxVirtualMs; // 猶予45秒も仮想時計で数える
  const tryStart = () => {
    clearCelebrationWaitTimer = null;
    const payload = (window as any).pendingStageClearCelebration;
    if (!payload) return;
    const islandEl = document.getElementById('island-overlay');
    if (!islandEl || islandEl.style.display === 'none') {
      (window as any).pendingStageClearCelebration = null;
      if (typeof window !== 'undefined' && typeof (window as any).discardStageRunLedger === 'function') (window as any).discardStageRunLedger();
      return;
    }
    const loginBonus = typeof document !== 'undefined' ? document.getElementById('login-bonus-modal') : null;
    const blocked =
      (typeof dialogueOpen !== 'undefined' && dialogueOpen) ||
      (!!loginBonus && loginBonus.style.display === 'flex') ||
      isIslandMenuOpen() ||
      !!islandClearCelebration || !!islandPlayerEatAnimation || !!islandPlayerCookingAnimation || !!islandHealAnimation;
    if (blocked) {
      // ログインボーナスや装備ガイドを読み終わるまで待てるよう、猶予は長めに取る
      if (islandFxVirtualMs - waitStartedAt < 45000) {
        clearCelebrationWaitTimer = scheduleIslandFxHeldTimeout(tryStart, 300);
      } else {
        (window as any).pendingStageClearCelebration = null;
        if (typeof window !== 'undefined' && typeof (window as any).discardStageRunLedger === 'function') (window as any).discardStageRunLedger();
      }
      return;
    }
    // 消費は開始前に確定させる (二重再生防止)
    (window as any).pendingStageClearCelebration = null;
    playStageClearCelebration(payload);
  };
  clearCelebrationWaitTimer = scheduleIslandFxHeldTimeout(tryStart, 700);
}
(window as any).playStageClearCelebrationIfPending = playStageClearCelebrationIfPending;

function playStageClearCelebration(payload: IslandClearCelebrationState['payload']): void {
  const hero: any = (window as any).islandPlayer;
  const scene: any = (window as any).islandScene;
  if (!hero || !scene || typeof (window as any).computeVictoryPose !== 'function') {
    showStageClearCelebrationResult(payload);
    return;
  }
  const entries: IslandClearCelebrationEntry[] = [{
    model: hero, index: 0, height: measureCelebrationModelHeight(hero), isHero: true,
    baseRotationY: hero.rotation.y, basePosY: hero.position.y, baseScale: hero.scale.x || 1,
    prevBlockyMixerPaused: hero.userData ? hero.userData.blockyMixerPaused : undefined,
  }];
  if (hero.userData) hero.userData.blockyMixerPaused = true;
  const fighters: any[] = (typeof (window as any).getAllFighters === 'function') ? ((window as any).getAllFighters() || []) : [];
  let slot = 0;
  const celebrationSideOffsets: Record<number, number> = {}; // loop13: 左右ごとの累積間隔
  for (const f of fighters) {
    if (!f || f.isTrainer) continue;
    const tr = f.typeRef;
    if (!tr) continue;
    let model: any = null;
    try {
      if (f.evolved && typeof tr.evolvedBuild === 'function') model = tr.evolvedBuild({ ally: true });
      else if (typeof tr.build === 'function') model = tr.build({ ally: true });
    } catch (e) { model = null; }
    if (!model) continue;
    if (typeof (window as any).enhanceCharacterModel === 'function') {
      try { (window as any).enhanceCharacterModel(model, { outlineColor: 0x272447, accentColor: 0xfff2cf }); } catch (e) { /* 強調表示なしでも続ける */ }
    }
    if (typeof attachEquipmentVisuals === 'function') {
      try { attachEquipmentVisuals(model, f); } catch (e) { /* 装備見た目なしでも続ける */ }
    }
    const s = (typeof (window as any).companionScaleFor === 'function') ? (window as any).companionScaleFor(model, 'island') : 0.48;
    model.scale.set(s, s, s);
    const copyHeight = measureCelebrationModelHeight(model); // 縮める前に測る(跳ね高さの基準)
    // いきなり等倍で出現させず、小さい状態から拡大入場させる(update側で育てる)
    model.scale.set(s * 0.05, s * 0.05, s * 0.05);
    // 2026/12/15 夜間点検: enhance済みモデルの表示基準は等倍で控えられているため、
    // 島スケールを基準にも同期しないと共通表示が等倍へ戻してしまう
    model.userData.baseScale = s;
    slot++;
    const side = slot % 2 === 1 ? -1 : 1;
    const rank = Math.ceil(slot / 2);
    // loop13: 横広の仲間(バーガー・カニ・クラーケン等)が固定間隔で
    // 主人公・隣と重なっていた。表示幅から間隔を決める(倍率は不変)。
    const measuredCeleb = model.userData && model.userData.measuredSize;
    let celebW = measuredCeleb ? measuredCeleb.width * s : 0;
    if (!celebW) {
      try {
        const cb = new THREE.Box3().setFromObject(model);
        celebW = Math.max(0, cb.max.x - cb.min.x) / 0.05; // 生成直後は0.05倍で置かれている
      } catch (e) { celebW = 0; }
    }
    const celebHalf = Math.min(1.6, Math.max(0.45, celebW / 2));
    const sideOffset = (celebrationSideOffsets[side] = (celebrationSideOffsets[side] || 0.55) + celebHalf + 0.18);
    celebrationSideOffsets[side] = sideOffset + celebHalf;
    const copyX = hero.position.x + side * sideOffset;
    const copyZ = hero.position.z + 0.3 - (rank - 1) * 0.5;
    // 桟橋・斜面でも沈まない/浮かないよう、その場所の地面高さに合わせる
    const copyY = getIslandGroundHeightAt(copyX, copyZ);
    model.position.set(copyX, copyY, copyZ);
    model.rotation.y = Math.PI;
    scene.add(model);
    entries.push({
      model, index: slot, height: copyHeight, isHero: false,
      baseRotationY: Math.PI, basePosY: copyY, baseScale: s, prevBlockyMixerPaused: undefined,
    });
    if (typeof (window as any).setCharacterEmotion === 'function') (window as any).setCharacterEmotion(model, 'happy', 2800);
  }
  if (typeof (window as any).setCharacterEmotion === 'function') (window as any).setCharacterEmotion(hero, 'happy', 2800);
  // 祝い用コピーと既存島住民が二重に見えないよう、祝い中は住民を隠す。
  // 即消失にせず、基準スケールを控えて update 側で短時間縮めてから隠す。
  const hiddenResidents: any[] = (typeof (window as any).getIslandResidentModels === 'function')
    ? ((window as any).getIslandResidentModels() || []) : [];
  const hiddenResidentScales = hiddenResidents.filter(Boolean).map((m: any) => ({
    model: m, sx: m.scale.x, sy: m.scale.y, sz: m.scale.z,
  }));
  islandClearCelebration = { startedAt: islandFxVirtualMs, entries, payload, finished: false, hiddenResidents, hiddenResidentScales };
  const overlay = document.getElementById('stage-clear-celebration');
  const stageEl = document.getElementById('stage-clear-celebration-stage');
  if (stageEl) stageEl.textContent = payload.stageName ? `${payload.stageName} クリア！` : 'ステージクリア！';
  if (overlay) {
    overlay.classList.remove('show', 'exiting');
    void overlay.offsetWidth; // アニメーションを頭から再生し直す
    overlay.classList.add('show');
  }
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.stageClearFanfare === 'function') window.SFX.stageClearFanfare();
  window.addEventListener('pointerdown', skipStageClearCelebration);
  window.addEventListener('keydown', skipStageClearCelebrationKey);
}

function updateStageClearCelebration(now: number): void {
  const state = islandClearCelebration;
  if (!state) return;
  const stagger = typeof (window as any).VICTORY_POSE_STAGGER_MS === 'number' ? (window as any).VICTORY_POSE_STAGGER_MS : 90;
  const poseMs = typeof (window as any).VICTORY_POSE_MS === 'number' ? (window as any).VICTORY_POSE_MS : 1500;
  const total = poseMs + stagger * Math.max(0, state.entries.length - 1) + 650;
  const elapsed = now - state.startedAt;
  const smooth01 = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
  // 退場中: 控えた姿勢から基準姿勢へ短時間で寄せ、コピーは縮み、住民は戻る
  if (state.exitingAt) {
    const exitP = Math.min(1, Math.max(0, (now - state.exitingAt) / CLEAR_CELEBRATION_EXIT_MS));
    const exitE = smooth01(exitP);
    for (const entry of state.entries) {
      const model = entry.model;
      if (typeof (window as any).updateCharacterPresentation === 'function') (window as any).updateCharacterPresentation(model, now);
      const from = entry.exitFrom;
      if (!from) continue;
      const rotDelta = Math.atan2(Math.sin(entry.baseRotationY - from.rotY), Math.cos(entry.baseRotationY - from.rotY));
      model.rotation.y = from.rotY + rotDelta * exitE;
      model.position.y = from.posY + (entry.basePosY - from.posY) * exitE;
      if (!entry.isHero) {
        const sc = from.scale + (entry.baseScale * 0.05 - from.scale) * exitE;
        model.scale.set(sc, sc, sc);
      }
      const ud = model.userData;
      if (entry.armBase && ud && ud.armL && ud.armR) {
        ud.armL.rotation.x = from.armLx + (entry.armBase.lx - from.armLx) * exitE;
        ud.armL.rotation.z = from.armLz + (entry.armBase.lz - from.armLz) * exitE;
        ud.armR.rotation.x = from.armRx + (entry.armBase.rx - from.armRx) * exitE;
        ud.armR.rotation.z = from.armRz + (entry.armBase.rz - from.armRz) * exitE;
      }
    }
    (state.hiddenResidentScales || []).forEach((r) => {
      r.model.visible = true;
      r.model.scale.set(
        (r.exitSx ?? r.sx) + (r.sx - (r.exitSx ?? r.sx)) * exitE,
        (r.exitSy ?? r.sy) + (r.sy - (r.exitSy ?? r.sy)) * exitE,
        (r.exitSz ?? r.sz) + (r.sz - (r.exitSz ?? r.sz)) * exitE);
    });
    if (exitP >= 1) finishStageClearCelebration();
    return;
  }
  // 住民は短時間縮めてから隠す(即消失の防止)
  if (elapsed < 220) {
    const shrinkE = smooth01(elapsed / 220);
    (state.hiddenResidentScales || []).forEach((r) => {
      const f = 1 - 0.95 * shrinkE;
      r.model.scale.set(r.sx * f, r.sy * f, r.sz * f);
    });
  } else {
    (state.hiddenResidents || []).forEach((m: any) => { if (m) m.visible = false; });
  }
  for (const entry of state.entries) {
    const model = entry.model;
    if (typeof (window as any).updateCharacterPresentation === 'function') (window as any).updateCharacterPresentation(model, now);
    const t = Math.max(0, elapsed - entry.index * stagger);
    const pose = (window as any).computeVictoryPose(t, entry.index);
    // ポーズの絶対角をそのまま代入すると、遅延開始で向きが変わっていた主人公が
    // 開始・終了の瞬間に跳ねる。開始向きからの相対回転として重ね、ポーズ後は
    // 同じ回転方向のまま開始向き(等価角)へ戻す。
    const celebDir = (entry.index % 2 === 0) ? 1 : -1;
    let celebRotY = entry.baseRotationY + (pose.rotY - Math.PI);
    if (t > poseMs) {
      const backP = Math.min(1, (t - poseMs) / 450);
      const backEased = backP * backP * (3 - 2 * backP);
      celebRotY = entry.baseRotationY + celebDir * Math.PI + celebDir * Math.PI * backEased;
    }
    model.rotation.y = celebRotY;
    model.position.y = entry.basePosY + pose.y * (entry.height / 1.69);
    // 仲間コピーは順番に拡大入場する(主人公は元からいるため拡大しない)。
    // 入場中だけ絶対スケールで書き、終わったら共通表示の呼吸へ戻す。
    if (!entry.isHero) {
      const enterE = smooth01((elapsed - (entry.index - 1) * stagger) / CLEAR_CELEBRATION_ENTER_MS);
      if (enterE < 1) {
        const sc = entry.baseScale * (0.05 + 0.95 * enterE);
        model.scale.set(sc, sc, sc);
      }
    }
    const ud = model.userData;
    if (ud && ud.armL && ud.armR && !ud.foodMixer && !ud.golemMixer && !ud.dragonMixer) { // 素材の腕ボーンは上書きしない
      // 基準姿勢から上げる(大福おばけ姿など基準で腕を開く形態で腕が埋まらない)。
      // 開く向きは腕のある側で決める(モデルにより左右の符号が逆)。
      if (!entry.armBase) {
        entry.armBase = {
          lx: ud.armL.rotation.x, lz: ud.armL.rotation.z,
          rx: ud.armR.rotation.x, rz: ud.armR.rotation.z,
        };
      }
      const base = entry.armBase;
      const outL = typeof (window as any).armOutwardSign === 'function' ? (window as any).armOutwardSign(ud.armL) : -1;
      const outR = typeof (window as any).armOutwardSign === 'function' ? (window as any).armOutwardSign(ud.armR) : 1;
      ud.armL.rotation.x = base.lx - 2.7 * pose.arm;
      ud.armR.rotation.x = base.rx - 2.7 * pose.arm;
      ud.armL.rotation.z = base.lz + outL * pose.spread;
      ud.armR.rotation.z = base.rz + outR * pose.spread;
    }
  }
  // 終了も即復元にせず、総時間の最後を退場ブレンドに使う(全体の長さは変えない)
  if (elapsed >= total - CLEAR_CELEBRATION_EXIT_MS) beginStageClearCelebrationExit();
}

/** スキップ/自然終了の共通退場開始。姿勢を控えて短時間で基準へ戻す。 */
function beginStageClearCelebrationExit(): void {
  const state = islandClearCelebration;
  if (!state || state.finished || state.exitingAt) return;
  state.exitingAt = islandFxVirtualMs;
  // loop45島: タイトル等の文字もモデルの退場ブレンド(240ms)と同じ長さで
  // フェードアウトする(以前は終了瞬間に二値消失していた)
  document.getElementById('stage-clear-celebration')?.classList.add('exiting');
  for (const entry of state.entries) {
    const model = entry.model;
    const ud = model.userData;
    entry.exitFrom = {
      rotY: model.rotation.y, posY: model.position.y, scale: model.scale.x,
      armLx: ud?.armL ? ud.armL.rotation.x : 0, armLz: ud?.armL ? ud.armL.rotation.z : 0,
      armRx: ud?.armR ? ud.armR.rotation.x : 0, armRz: ud?.armR ? ud.armR.rotation.z : 0,
    };
  }
  (state.hiddenResidentScales || []).forEach((r) => {
    r.exitSx = r.model.scale.x; r.exitSy = r.model.scale.y; r.exitSz = r.model.scale.z;
    r.model.visible = true;
  });
  // 更新ループが止まる場面へ移っても結果表示を止めないための保険。
  // 縦持ち・タブ非表示中は消費しない(演出時計とそろえる)
  scheduleIslandFxHeldTimeout(() => {
    if (islandClearCelebration === state) finishStageClearCelebration();
  }, CLEAR_CELEBRATION_EXIT_MS + 80);
}

function finishStageClearCelebration(): void {
  const state = islandClearCelebration;
  if (!state || state.finished) return;
  state.finished = true;
  islandClearCelebration = null;
  window.removeEventListener('pointerdown', skipStageClearCelebration);
  window.removeEventListener('keydown', skipStageClearCelebrationKey);
  const overlay = document.getElementById('stage-clear-celebration');
  if (overlay) overlay.classList.remove('show', 'exiting');
  (state.hiddenResidentScales || []).forEach((r) => {
    r.model.scale.set(r.sx, r.sy, r.sz);
    r.model.visible = true;
  });
  (state.hiddenResidents || []).forEach((m: any) => { if (m) m.visible = true; });
  const scene: any = (window as any).islandScene;
  for (const entry of state.entries) {
    const model = entry.model;
    const ud = model.userData;
    if (ud && ud.armL && ud.armR) {
      if (entry.armBase) {
        ud.armL.rotation.x = entry.armBase.lx;
        ud.armL.rotation.z = entry.armBase.lz;
        ud.armR.rotation.x = entry.armBase.rx;
        ud.armR.rotation.z = entry.armBase.rz;
      } else {
        ud.armL.rotation.set(0, 0, 0);
        ud.armR.rotation.set(0, 0, 0);
      }
    }
    model.position.y = entry.basePosY;
    if (entry.isHero) {
      model.rotation.y = entry.baseRotationY;
      if (ud) ud.blockyMixerPaused = entry.prevBlockyMixerPaused;
    } else {
      if (scene) scene.remove(model);
      if (typeof (window as any).disposeModel === 'function') (window as any).disposeModel(model);
    }
  }
  showStageClearCelebrationResult(state.payload);
}

function showStageClearCelebrationResult(payload: IslandClearCelebrationState['payload']): void {
  // 2026/12/11 変更(獲得台帳): 結果表示の時点で台帳を閉じ、入場中の獲得を全部出す。
  // ボスの宝箱や捕獲の合流はこの時点までに済んでいるため、ここで集計するのが正確。
  let loot = payload.loot || [];
  if (typeof window !== 'undefined' && typeof (window as any).finishStageRunLedger === 'function'
    && typeof window !== 'undefined' && typeof (window as any).isStageRunLedgerActive === 'function'
    && (window as any).isStageRunLedgerActive()) {
    loot = (window as any).finishStageRunLedger();
  }
  if (typeof (window as any).showStageClearResultModal === 'function') {
    (window as any).showStageClearResultModal(loot, payload.stageName || '', undefined, 'とじる');
  }
}

function skipStageClearCelebration(): void {
  // 開始直後の誤タップ (帰還操作の残りなど) で即終了しないよう少しだけ猶予を置く
  if (islandClearCelebration && islandFxVirtualMs - islandClearCelebration.startedAt > 400) beginStageClearCelebrationExit();
}
function skipStageClearCelebrationKey(e: KeyboardEvent): void {
  if (!islandClearCelebration) return;
  if (islandFxVirtualMs - islandClearCelebration.startedAt <= 400) return;
  if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape' || e.key === 'z' || e.key === 'Z') beginStageClearCelebrationExit();
}

function createIslandMealFood(): any {
  const food = new THREE.Group();
  food.userData.isMealFood = true;
  const rice = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xfff3d4, roughness: 0.82 })
  );
  rice.scale.set(0.82, 1, 0.68);
  rice.castShadow = true;
  food.add(rice);
  const nori = new THREE.Mesh(
    new THREE.BoxGeometry(0.19, 0.095, 0.025),
    new THREE.MeshStandardMaterial({ color: 0x234d3a, roughness: 0.9 })
  );
  nori.position.set(0, -0.105, 0.01);
  food.add(nori);
  const filling = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xe87555, roughness: 0.75 })
  );
  filling.position.set(0.015, 0.015, 0.09);
  food.add(filling);
  return food;
}

function createIslandCookingPot(): any {
  const pot = new THREE.Group();
  pot.userData.isMealCookingProp = true;
  const bowl = new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    new THREE.MeshStandardMaterial({ color: 0xc76c43, roughness: 0.55, metalness: 0.12 })
  );
  bowl.rotation.x = Math.PI;
  bowl.position.y = 0.12;
  bowl.castShadow = true;
  pot.add(bowl);
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.31, 0.035, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0xf3bd74, roughness: 0.42, metalness: 0.22 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.18;
  pot.add(rim);
  const soup = new THREE.Mesh(
    new THREE.CircleGeometry(0.27, 20),
    new THREE.MeshStandardMaterial({ color: 0xf3c96c, roughness: 0.35, transparent: true, opacity: 0.94 })
  );
  soup.rotation.x = -Math.PI / 2;
  soup.position.y = 0.19;
  pot.add(soup);
  const handles = new THREE.Mesh(
    new THREE.TorusGeometry(0.33, 0.035, 6, 12, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x7d4933, roughness: 0.64 })
  );
  handles.rotation.z = Math.PI / 2;
  handles.position.y = 0.11;
  pot.add(handles);
  return pot;
}

function createIslandCookingSpoon(): any {
  const spoon = new THREE.Group();
  spoon.userData.isMealCookingProp = true;
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.026, 0.48, 8),
    new THREE.MeshStandardMaterial({ color: 0xe7c58a, roughness: 0.55 })
  );
  handle.position.y = -0.2;
  spoon.add(handle);
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xf4dbac, roughness: 0.48 })
  );
  head.scale.set(0.72, 0.42, 1);
  head.position.y = 0.06;
  spoon.add(head);
  return spoon;
}

/**
 * コック帽 (2026/12/03 追加・料理B)。料理中だけ主人公がかぶる白いトック。
 * headGroup の子にする。頭の上(帽子・リボンのさらに上)にのせる高さにしてあり、
 * 主人公の見た目(ショート/キャップ/リボン)どれでも上からかぶれる。
 */
function createIslandChefHat(): any {
  const hat = new THREE.Group();
  hat.userData.isMealCookingProp = true;
  const white = new THREE.MeshStandardMaterial({ color: 0xfffdf4, roughness: 0.85 });
  // バンド(頭に巻く部分)
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.32, 0.16, 16), white);
  band.position.y = 0.72;
  band.castShadow = true;
  hat.add(band);
  // ふくらんだ上の部分(トックの「もこもこ」)
  const puff = new THREE.Mesh(new THREE.SphereGeometry(0.30, 16, 12), white);
  puff.scale.set(1, 0.85, 1);
  puff.position.y = 0.88;
  puff.castShadow = true;
  hat.add(puff);
  // てっぺんのしぼり
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.10, 10, 8), white);
  top.position.y = 1.10;
  hat.add(top);
  return hat;
}

/**
 * エプロン (2026/12/03 追加・料理B)。料理中だけ主人公の体の前につける白いエプロン。
 * プレイヤーグループの子にする(体の前・+z側)。ポケット付き。
 */
function createIslandChefApron(): any {
  const apron = new THREE.Group();
  apron.userData.isMealCookingProp = true;
  const white = new THREE.MeshStandardMaterial({ color: 0xfffdf4, roughness: 0.85 });
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.58, 0.045), white);
  cloth.position.set(0, 0.74, 0.27);
  cloth.castShadow = true;
  apron.add(cloth);
  // ポケット
  const pocket = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.15, 0.02),
    new THREE.MeshStandardMaterial({ color: 0xf3e3c2, roughness: 0.85 })
  );
  pocket.position.set(0, 0.60, 0.30);
  apron.add(pocket);
  // 首ひも(左右2本)
  const strapMat = new THREE.MeshStandardMaterial({ color: 0xd8c49a, roughness: 0.9 });
  [-1, 1].forEach(side => {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.30, 0.02), strapMat);
    strap.position.set(side * 0.20, 1.10, 0.24);
    strap.rotation.z = side * -0.25;
    apron.add(strap);
  });
  return apron;
}

/**
 * 料理小物(コック帽・エプロン)と腕目標の形態別位置 (2026/12/16 追加・
 * モーション点検ループ14)。以前は人間座標固定で、モンスター形態では
 * 帽子のバンドとエプロンが球体・岩体の内側に埋まり、腕目標も体へ
 * 引き込まれていた。食事の mouthY と同じく heroForm で表引きし、
 * 体表面へ寄せる。hatBandY は headGroup 座標でのバンド中心、
 * apronY/apronZ は主人公座標でのエプロン布中心、armL/armR は腕の
 * 親座標での目標(符号は呼び出し側で腕のある側へ合わせる)。
 * 料理時間1250ms・鍋の位置・数値は不変。手足は付け足さない
 * (スライム形態は腕が無いので arm 目標は使われない)。
 */
function islandCookingFormLayout(form: string): {
  hatBandY: number; apronY: number; apronZ: number;
  armL: [number, number, number]; armR: [number, number, number]; spoonX: number;
} {
  if (form === 'slime') return { hatBandY: 1.00, apronY: 0.50, apronZ: 0.60, armL: [0.29, 0.86, 0.30], armR: [0.37, 0.91, 0.36], spoonX: 0.38 };
  if (form === 'golem') return { hatBandY: 1.20, apronY: 0.66, apronZ: 0.48, armL: [0.50, 0.90, 0.36], armR: [0.52, 0.95, 0.42], spoonX: 0.50 };
  if (form === 'ghost') return { hatBandY: 0.98, apronY: 0.60, apronZ: 0.58, armL: [0.50, 0.55, 0.38], armR: [0.52, 0.60, 0.42], spoonX: 0.48 };
  return { hatBandY: 0.72, apronY: 0.74, apronZ: 0.27, armL: [0.29, 0.86, 0.30], armR: [0.37, 0.91, 0.36], spoonX: 0.38 };
}

/**
 * 目の開閉を二値切替でなく連続量(closeT 0=開 1=閉)で表す。
 * 開いた目は縦に潰れながら閉じ目が育つ。子パーツ単位で縮めるので
 * 目の中心位置は動かない。基準の縦倍率は演出開始時に控えて復元する。
 */
function captureIslandEyeBaseScales(userData: any): { obj: any; sy: number }[] {
  const list: { obj: any; sy: number }[] = [];
  [userData.openEyes, userData.blinkEyes].forEach((group: any) => {
    if (!group || !Array.isArray(group.children)) return;
    group.children.forEach((child: any) => {
      if (child && child.scale) list.push({ obj: child, sy: child.scale.y });
    });
  });
  return list;
}
function restoreIslandEyeScales(baseScales?: { obj: any; sy: number }[]): void {
  (baseScales || []).forEach(({ obj, sy }) => { if (obj && obj.scale) obj.scale.y = sy; });
}
function applyIslandEyeClose(
  userData: any,
  closeT: number,
  baseScales: { obj: any; sy: number }[] | undefined,
  fallback: { open: boolean; blink: boolean }
): void {
  const c = Math.max(0, Math.min(1, closeT));
  if (c <= 0) {
    restoreIslandEyeScales(baseScales);
    if (userData.openEyes) userData.openEyes.visible = fallback.open;
    if (userData.blinkEyes) userData.blinkEyes.visible = fallback.blink;
    return;
  }
  const openSet = new Set<any>((userData.openEyes?.children) || []);
  (baseScales || []).forEach(({ obj, sy }) => {
    if (!obj || !obj.scale) return;
    obj.scale.y = sy * (openSet.has(obj) ? Math.max(0.05, 1 - c * 0.95) : 0.1 + c * 0.9);
  });
  if (userData.openEyes) userData.openEyes.visible = c < 0.98;
  if (userData.blinkEyes) userData.blinkEyes.visible = true;
}

function restoreIslandPlayerCookingAnimation(): void {
  const animation = islandPlayerCookingAnimation;
  if (!animation) return;
  const userData = animation.player.userData;
  if (userData.armL) { userData.armL.position.set(...animation.leftPosition); userData.armL.rotation.set(...animation.leftRotation); }
  if (userData.armR) { userData.armR.position.set(...animation.rightPosition); userData.armR.rotation.set(...animation.rightRotation); }
  if (userData.isBlockyHero) userData.blockyMixerPaused = (animation as any).blockyMixerPaused;
  userData.headGroup.rotation.set(...animation.headRotation);
  animation.player.rotation.set(...animation.playerRotation);
  restoreIslandEyeScales(animation.eyeBaseScales);
  if (userData.openEyes) userData.openEyes.visible = animation.eyes.open;
  if (userData.blinkEyes) userData.blinkEyes.visible = animation.eyes.blink;
  [animation.pot, animation.spoon].forEach((prop: any) => {
    animation.player.remove(prop);
    prop.traverse((object: any) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach((material: any) => material.dispose());
    });
  });
  // 2026/12/03 追加: コック帽(頭)とエプロン(体)も外して片付ける
  if (animation.chefHat && userData.headGroup) {
    userData.headGroup.remove(animation.chefHat);
    animation.chefHat.traverse((object: any) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach((material: any) => material.dispose());
    });
  }
  if (animation.chefApron) {
    animation.player.remove(animation.chefApron);
    animation.chefApron.traverse((object: any) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach((material: any) => material.dispose());
    });
  }
  islandCamera.fov = animation.cameraFov;
  islandCamera.updateProjectionMatrix();
  islandPlayerCookingAnimation = null;
}

function playIslandPlayerCookingAnimation(): boolean {
  const player = window.islandPlayer;
  const userData = player?.userData;
  if (!player || !userData?.headGroup) return false;
  if (islandPlayerEatAnimation) updateIslandPlayerEatingAnimation(islandFxVirtualMs, true);
  restoreIslandPlayerCookingAnimation();
  const pot = createIslandCookingPot();
  const spoon = createIslandCookingSpoon();
  pot.position.set(0, 0.02, 0.72);
  spoon.position.set(0.38, 0.98, 0.47);
  player.add(pot, spoon);
  // 2026/12/03 追加(料理B): 料理中はコック帽＋エプロン姿になる(さっさ！と作る感じ)。
  const chefHat = createIslandChefHat();
  const chefApron = createIslandChefApron();
  if (userData.headGroup) userData.headGroup.add(chefHat);
  player.add(chefApron);
  // 小物は二値で出さず、更新側の包絡で育てる。帽子・エプロンは子の
  // オフセット分だけ位置を補正し、縮んでも頭・体から沈まないようにする。
  [pot, spoon, chefHat, chefApron].forEach((prop: any) => prop.scale.setScalar(0.001));
  const cookLayout = islandCookingFormLayout(userData.heroForm || 'human');
  chefHat.position.y = cookLayout.hatBandY - 0.72 * 0.001;
  chefApron.position.set(0, cookLayout.apronY - 0.74 * 0.001, cookLayout.apronZ - 0.27 * 0.001);
  islandPlayerCookingAnimation = {
    player,
    startedAt: islandFxVirtualMs,
    leftPosition: userData.armL ? [userData.armL.position.x, userData.armL.position.y, userData.armL.position.z] : [0, 0, 0],
    leftRotation: userData.armL ? [userData.armL.rotation.x, userData.armL.rotation.y, userData.armL.rotation.z] : [0, 0, 0],
    rightPosition: userData.armR ? [userData.armR.position.x, userData.armR.position.y, userData.armR.position.z] : [0, 0, 0],
    rightRotation: userData.armR ? [userData.armR.rotation.x, userData.armR.rotation.y, userData.armR.rotation.z] : [0, 0, 0],
    headRotation: [userData.headGroup.rotation.x, userData.headGroup.rotation.y, userData.headGroup.rotation.z],
    playerRotation: [player.rotation.x, player.rotation.y, player.rotation.z],
    cameraFov: islandCamera.fov,
    pot,
    spoon,
    chefHat,
    chefApron,
    // まばたきの瞬間に始めると仕上げ前に両目が消えるため、開いた目を基準にする
    eyes: { open: true, blink: false },
    eyeBaseScales: captureIslandEyeBaseScales(userData),
  };
  (islandPlayerCookingAnimation as any).blockyMixerPaused = !!userData.blockyMixerPaused;
  if (userData.isBlockyHero) userData.blockyMixerPaused = true;
  return true; // 向きは更新側で正面へなめらかに回す(開始瞬間に跳ばせない)
}

function updateIslandPlayerCookingAnimation(now: number): void {
  const animation = islandPlayerCookingAnimation;
  if (!animation) return;
  const elapsed = now - animation.startedAt;
  const duration = 1250;
  if (elapsed >= duration) {
    restoreIslandPlayerCookingAnimation();
    return;
  }
  const smooth = (t: number) => {
    const clamped = Math.max(0, Math.min(1, t));
    return clamped * clamped * (3 - 2 * clamped);
  };
  const mix = (from: number, to: number, t: number) => from + (to - from) * smooth(t);
  const userData = animation.player.userData;
  // 2026/12/15 夜間点検: 演出は1250msに短縮済みなのに内部境界が旧3800ms前提で、
  // 混ぜ始めの途中で打ち切られ喜びポーズが一度も出なかった。長さは変えず境界を圧縮する。
  const stirring = elapsed >= 220 && elapsed < 820;
  const finish = elapsed >= 820;
  const reducedMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motionScale = reducedMotion ? 0.25 : 1;
  // 混ぜの振幅は境界で包絡を掛ける(開始/終了瞬間に腕・スプーン・鍋が跳ばない)
  const stirEnvelope = stirring ? smooth((elapsed - 220) / 120) * (1 - smooth((elapsed - 700) / 120)) : 0;
  const stir = stirring ? Math.sin((elapsed - 220) / 55) * 0.09 * motionScale * stirEnvelope : 0;
  const reach = elapsed < 220 ? smooth(elapsed / 220) : finish ? 1 - smooth((elapsed - 980) / 270) : 1;
  const celebrate = finish ? Math.sin(Math.PI * smooth((elapsed - 820) / 430)) * motionScale : 0;
  // 腕の目標は腕のある側の符号で決める(モデルにより左右が逆で、固定符号だと腕が交差する)。
  // 左手は鍋を押さえ、右手はスプーンを持って混ぜる。スプーンは右手の側へ置く。
  const sideL = (animation.leftPosition[0] ?? 0) >= 0 ? 1 : -1;
  const sideR = (animation.rightPosition[0] ?? 0) >= 0 ? 1 : -1;
  const cookLayout = islandCookingFormLayout(userData.heroForm || 'human');
  if (userData.armL) {
    userData.armL.position.set(mix(animation.leftPosition[0] ?? 0, sideL * cookLayout.armL[0], reach), mix(animation.leftPosition[1] ?? 0, cookLayout.armL[1], reach), mix(animation.leftPosition[2] ?? 0, cookLayout.armL[2], reach));
    userData.armL.rotation.set(mix(animation.leftRotation[0] ?? 0, -0.38, reach), mix(animation.leftRotation[1] ?? 0, 0, reach), mix(animation.leftRotation[2] ?? 0, sideL * 0.78, reach));
  }
  if (userData.armR) {
    userData.armR.position.set(mix(animation.rightPosition[0] ?? 0, sideR * cookLayout.armR[0], reach), mix(animation.rightPosition[1] ?? 0, cookLayout.armR[1], reach) + celebrate * 0.34, mix(animation.rightPosition[2] ?? 0, cookLayout.armR[2], reach));
    userData.armR.rotation.set(mix(animation.rightRotation[0] ?? 0, -0.72, reach) - stir * 0.3, mix(animation.rightRotation[1] ?? 0, stir, reach), mix(animation.rightRotation[2] ?? 0, sideR * 0.62, reach) - celebrate * sideR * 1.1);
  }
  // スプーンは右手に追従させる。以前は固定位置のままで、腕が伸びる間・
  // 仕上げで腕を上げる間に手だけがスプーンから離れて浮いて見えていた。
  // 腕が無い形態では従来の固定位置を使う(鍋・演出長は不変)。
  if (userData.armR) {
    animation.spoon.position.set(
      userData.armR.position.x + sideR * 0.01,
      userData.armR.position.y + 0.07,
      userData.armR.position.z + 0.11);
  } else {
    animation.spoon.position.set(sideR * cookLayout.spoonX, 0.98, 0.47);
  }
  { // 向き: 開始0.22秒で正面へ、終わり0.27秒で元の向きへ戻す
    const fromYaw = animation.playerRotation[1] ?? 0;
    let dy = -fromYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const faceT = elapsed < 220 ? smooth(elapsed / 220) : elapsed >= 980 ? 1 - smooth((elapsed - 980) / 270) : 1;
    animation.player.rotation.y = fromYaw + dy * faceT;
  }
  // 頭の傾きは reach に連動させる。開始瞬間に0.09跳ばず、腕が伸びるにつれて
  // 鍋へ傾き、仕上げで少し上げ、終わりは reach と一緒に基準へ戻る。
  const headTilt = reach * (0.09 - 0.11 * smooth((elapsed - 760) / 160));
  userData.headGroup.rotation.set(animation.headRotation[0] + headTilt, animation.headRotation[1], animation.headRotation[2] + celebrate * 0.1);
  // 目は食事側と同じ連続開閉にする。傾きが入る境界(180ms)から140msかけて閉じ、
  // 頭が上がる境界(840ms)から140msかけて開き切る(全体1250msは不変)。
  // 二値切替だと180ms/840msの瞬間に目が跳んでいた。
  const eyeCloseT = smooth((elapsed - 180) / 140) * (1 - smooth((elapsed - 840) / 140));
  applyIslandEyeClose(userData, eyeCloseT, animation.eyeBaseScales, animation.eyes);
  // 小物(鍋・スプーン・帽子・エプロン)は開始180msで育ち、終わり180msで
  // 縮んでから消える。全体の長さ(1250ms)は変えない。
  const propScale = Math.max(0.001,
    smooth(elapsed / 180) * (1 - smooth((elapsed - 1070) / 180)));
  animation.pot.scale.setScalar(propScale);
  animation.spoon.scale.setScalar(propScale);
  if (animation.chefHat) {
    animation.chefHat.scale.setScalar(propScale);
    // バンド中心が形態別の体表面位置に留まるよう、縮小ぶんを補正する
    animation.chefHat.position.y = cookLayout.hatBandY - 0.72 * propScale;
  }
  if (animation.chefApron) {
    animation.chefApron.scale.setScalar(propScale);
    animation.chefApron.position.set(0, cookLayout.apronY - 0.74 * propScale, cookLayout.apronZ - 0.27 * propScale);
  }
  animation.spoon.rotation.z = stir;
  animation.spoon.rotation.x = -0.45 + (stirring ? Math.sin((elapsed - 220) / 140) * 0.12 * stirEnvelope : 0);
  animation.pot.position.y = 0.02 + (stirring ? Math.abs(Math.sin((elapsed - 220) / 105)) * 0.025 * stirEnvelope : 0);
}
window.playIslandPlayerCookingAnimation = playIslandPlayerCookingAnimation;

function playIslandPlayerEatingAnimation(variant: 'fresh' | 'stale' | 'spoiled' = 'fresh'): boolean {
  const player = window.islandPlayer;
  const userData = player?.userData;
  if (!player || !userData?.headGroup) return false;
  if (islandPlayerEatAnimation) updateIslandPlayerEatingAnimation(islandFxVirtualMs, true);
  const food = createIslandMealFood();
  food.scale.setScalar(0.001); // 二値で出さず更新側の包絡で育てる
  player.add(food);
  // 消費期限切れだけ冷や汗を出す(食中毒に当たったかどうかは見せない。
  // 抽選結果によらず消費期限切れを食べたときは毎回同じ不安の反応にする)
  const sweatDrops: any[] = [];
  if (variant === 'spoiled' && typeof THREE !== 'undefined') {
    for (let i = 0; i < 3; i++) {
      const drop = new THREE.Mesh(
        new THREE.SphereGeometry(0.035, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0 })
      );
      drop.scale.set(0.75, 1.35, 0.75);
      drop.visible = false;
      player.add(drop);
      sweatDrops.push(drop);
    }
  }
  islandPlayerEatAnimation = {
    player,
    startedAt: islandFxVirtualMs,
    leftPosition: userData.armL ? [userData.armL.position.x, userData.armL.position.y, userData.armL.position.z] : [0, 0, 0],
    leftRotation: userData.armL ? [userData.armL.rotation.x, userData.armL.rotation.y, userData.armL.rotation.z] : [0, 0, 0],
    rightPosition: userData.armR ? [userData.armR.position.x, userData.armR.position.y, userData.armR.position.z] : [0, 0, 0],
    rightRotation: userData.armR ? [userData.armR.rotation.x, userData.armR.rotation.y, userData.armR.rotation.z] : [0, 0, 0],
    headRotation: [userData.headGroup.rotation.x, userData.headGroup.rotation.y, userData.headGroup.rotation.z],
    playerRotation: [player.rotation.x, player.rotation.y, player.rotation.z],
    cameraFov: islandCamera.fov,
    food,
    variant,
    sweatDrops,
    blockyMixerPaused: !!userData.blockyMixerPaused,
    // まばたきの瞬間に始めると閉じ目が残るため、開いた目を基準にする
    eyes: { open: true, blink: false },
    eyeBaseScales: captureIslandEyeBaseScales(userData),
  };
  // 固定ポーズとGLTFの待機アニメーションが同じ腕を同時に動かすと、手が交差する。
  if (userData.isBlockyHero) userData.blockyMixerPaused = true;
  return true; // 向きは更新側で正面へなめらかに回す
}

function updateIslandPlayerEatingAnimation(now: number, restoreOnly = false): void {
  const animation = islandPlayerEatAnimation;
  if (!animation) return;
  const { player } = animation;
  const userData = player.userData;
  const restore = () => {
    if (userData.armL) { userData.armL.position.set(...animation.leftPosition); userData.armL.rotation.set(...animation.leftRotation); }
    if (userData.armR) { userData.armR.position.set(...animation.rightPosition); userData.armR.rotation.set(...animation.rightRotation); }
    if ((animation as any).playerBaseY !== undefined) player.position.y = (animation as any).playerBaseY;
    userData.headGroup.rotation.set(...animation.headRotation);
    player.rotation.set(...animation.playerRotation);
    restoreIslandEyeScales(animation.eyeBaseScales);
    if (userData.openEyes) userData.openEyes.visible = animation.eyes.open;
    if (userData.blinkEyes) userData.blinkEyes.visible = animation.eyes.blink;
    if (userData.isBlockyHero) userData.blockyMixerPaused = animation.blockyMixerPaused;
    player.remove(animation.food);
    animation.food.traverse((object: any) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach((material: any) => material.dispose());
    });
    for (const drop of animation.sweatDrops || []) {
      player.remove(drop);
      if (drop.geometry) drop.geometry.dispose();
      if (drop.material) drop.material.dispose();
    }
    islandCamera.fov = animation.cameraFov;
    islandCamera.updateProjectionMatrix();
    islandPlayerEatAnimation = null;
  };
  if (restoreOnly) { restore(); return; }

  const elapsed = now - animation.startedAt;
  const duration = 3200;
  if (elapsed >= duration) { restore(); return; }

  const smooth = (t: number) => {
    const clamped = Math.max(0, Math.min(1, t));
    return clamped * clamped * (3 - 2 * clamped);
  };
  const mix = (from: number, to: number, t: number) => from + (to - from) * smooth(t);
  const reducedMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motionScale = reducedMotion ? 0.3 : 1;
  // 2026/12/16 追加(期限モーション): fresh は従来どおり一切変えない。
  // stale(賞味期限切れ)=弾みが弱く、満足の跳ね上がりの代わりに少しうなだれる。
  // spoiled(消費期限切れ)=口元でためらい、震えながらかみ、最後はおなかを抱えて不安が残る。
  const variant = animation.variant || 'fresh';
  const stale = variant === 'stale';
  const spoiled = variant === 'spoiled';
  const endEnv = (stale || spoiled)
    ? smooth((elapsed - 2600) / 350) * (1 - smooth((elapsed - 3050) / 150))
    : 0;

  // 食べるモーション刷新(2026/12/12): 手に取る→口へ運ぶ→かむ→もう一口→飲み込む→満足。
  // 食べ物の位置を先に決め、両手は食べ物を下から支える位置へ追従する(手と食べ物が合う)。
  // 口の高さは形態ごとに合わせる。腕のない形態(いちごスライム)は食べ物と体の動きだけで表す。
  const form = userData.heroForm || 'human';
  const mouthY = form === 'slime' ? 0.52 : form === 'golem' ? 0.82 : form === 'ghost' ? 0.62 : 1.14;
  const holdY = mouthY - 0.44;
  const holdZ = 0.5;
  const mouthZ = 0.37;

  // 食べ物の軌跡: 持つ(0-500)→口へ(500-1050)→かむ(1050-1650、少し下げる)
  // →もう一口(1650-2250)→飲み込む(2250-2600、下げる)→満足(2600-3200、消える)
  let foodY = holdY;
  let foodZ = holdZ;
  let lift = 0; // 0=持つ高さ 1=口元
  if (elapsed < 500) lift = 0;
  else if (elapsed < 1050) lift = smooth((elapsed - 500) / 550);
  else if (elapsed < 1650) lift = 1 - 0.35 * smooth((elapsed - 1200) / 450);
  else if (elapsed < 2250) lift = 0.65 + 0.35 * smooth((elapsed - 1650) / 400);
  else if (elapsed < 2600) lift = 1 - smooth((elapsed - 2250) / 350);
  else lift = 0;
  if (spoiled) {
    // 口元まで運んでから一度引く(ためらい)。かむ区間の境界は動かさない
    lift = Math.max(0, lift - 0.22 * Math.sin(Math.PI * smooth((elapsed - 620) / 430)));
  } else if (stale) {
    lift *= 0.94; // 元気が落ちて、運ぶ高さも少し低い
  }
  foodY = holdY + (mouthY - holdY) * lift;
  foodZ = holdZ + (mouthZ - holdZ) * lift;
  // 持つ間と運ぶ間は小さく揺れて「手に取っている」感じを出す
  foodY += Math.sin(elapsed / 160) * 0.012 * motionScale;

  // 咀嚼区間は1150-1650msと2050-2400ms。振幅は区間の前後180msで包絡を掛ける。区間境界の位相では
  // 頭のうなずき・体の弾みが最大付近にあり、そのまま切ると跳んでいた。
  const chewEnvelope = Math.min(1,
    smooth((elapsed - 1150) / 180) * (1 - smooth((elapsed - 1470) / 180))
    + smooth((elapsed - 2050) / 180) * (1 - smooth((elapsed - 2220) / 180)));
  const swallowing = elapsed >= 2400 && elapsed < 2750;
  const satisfied = elapsed >= 2600;
  // かじると段階的に小さくなる(1口目・2口目)
  const bite1 = smooth((elapsed - 1080) / 180);
  const bite2 = smooth((elapsed - 1980) / 180);
  // 飲み込み終わりに向けて縮めてから消す(26%の大きさのまま突然消えていた)
  const swallowShrink = elapsed < 2400 ? 1 : Math.max(0.02, 1 - (elapsed - 2400) / 220);
  // 出現も180msの拡大包絡にする(消える側は飲み込み縮小で既に連続)
  const foodAppear = smooth(elapsed / 180);
  const foodScale = Math.max(0.02, (1 - bite1 * 0.34 - bite2 * 0.4) * swallowShrink) * foodAppear;
  animation.food.visible = elapsed < 2620;
  animation.food.position.set(
    spoiled ? Math.sin(elapsed / 50) * 0.012 * motionScale * (0.4 + lift * 0.6) : 0,
    foodY, foodZ);
  animation.food.rotation.set(-0.25 * lift, Math.sin(elapsed / 300) * 0.08, 0);
  animation.food.scale.setScalar(foodScale);

  // 両手: 基準姿勢から、食べ物を支える位置へ。満足時は両手を上げて喜ぶ。
  const celebrate = (satisfied && variant === 'fresh')
    ? Math.sin(Math.PI * smooth((elapsed - 2600) / 600)) * motionScale : 0;
  const handT = elapsed < 350 ? smooth(elapsed / 350) : elapsed >= 2950 ? 1 - smooth((elapsed - 2950) / 250) : 1;
  const placeArm = (arm: any, basePos: number[], baseRot: number[]) => {
    if (!arm) return;
    const side = (basePos[0] ?? 0) >= 0 ? 1 : -1;
    let targetX = side * 0.17;
    let targetY = foodY - 0.1 + celebrate * 0.55;
    let targetZ = foodZ - 0.04;
    if (spoiled && endEnv > 0) {
      // 食べ終わりに両手をおなかへ寄せる(不安)。腕のない形態では呼ばれない
      targetX = targetX * (1 - endEnv) + side * 0.1 * endEnv;
      targetY = targetY * (1 - endEnv) + (mouthY - 0.52) * endEnv;
      targetZ = targetZ * (1 - endEnv) + 0.34 * endEnv;
    }
    arm.position.set(
      mix(basePos[0] ?? 0, targetX, handT),
      mix(basePos[1] ?? 0, targetY, handT),
      mix(basePos[2] ?? 0, targetZ, handT)
    );
    arm.rotation.set(
      mix(baseRot[0] ?? 0, -1.05 - celebrate * 1.2 + (spoiled ? 0.5 * endEnv : 0), handT),
      mix(baseRot[1] ?? 0, 0, handT),
      mix(baseRot[2] ?? 0, side * (0.22 + celebrate * 0.5), handT)
    );
  };
  placeArm(userData.armL, animation.leftPosition, animation.leftRotation);
  placeArm(userData.armR, animation.rightPosition, animation.rightRotation);

  // 頭: 食べ物を見てうなずき、かむ間はもぐもぐ、飲み込むとき少し上を向き、満足で首をかしげる
  const chewBob = Math.abs(Math.sin((elapsed % 500) / 500 * Math.PI * 3)) * 0.07 * motionScale * chewEnvelope;
  const nod = lift * 0.14 + (elapsed < 500 ? smooth(elapsed / 500) * 0.1 : 0);
  const swallowTilt = swallowing ? -0.16 * Math.sin(Math.PI * smooth((elapsed - 2400) / 350)) : 0;
  const headDroop = stale ? 0.2 * endEnv : spoiled ? 0.34 * endEnv + 0.1 * chewEnvelope : 0;
  const headTremble = spoiled ? Math.sin(elapsed / 60) * 0.03 * motionScale * chewEnvelope : 0;
  userData.headGroup.rotation.set(
    animation.headRotation[0] + nod + chewBob + swallowTilt - celebrate * 0.08 + headDroop,
    animation.headRotation[1],
    animation.headRotation[2] + celebrate * 0.14 + headTremble
  );
  // 体: かむ間は小さく弾み、満足で跳ねる(腕のない形態でも食べている感じが出る)
  const baseY = (animation as any).playerBaseY ?? ((animation as any).playerBaseY = player.position.y);
  const bounceFactor = stale ? 0.45 : spoiled ? 0.25 : 1;
  const chewBounce = Math.abs(Math.sin(elapsed / 95)) * 0.02 * motionScale * chewEnvelope * bounceFactor;
  const bodySink = (stale ? 0.025 : spoiled ? 0.05 : 0) * endEnv;
  player.position.y = baseY + chewBounce + celebrate * 0.16 - bodySink;
  player.rotation.z = (animation.playerRotation[2] ?? 0)
    + (spoiled
      ? Math.sin(elapsed / 55) * 0.018 * motionScale * chewEnvelope
        + Math.sin(elapsed / 90) * 0.012 * motionScale * endEnv
      : stale ? Math.sin(elapsed / 240) * 0.01 * motionScale * endEnv : 0);
  if (elapsed >= duration - 1) player.position.y = baseY;

  { // 向き: 開始0.35秒で正面へ、終わり0.25秒で元の向きへ戻す
    const fromYaw = animation.playerRotation[1] ?? 0;
    let dy = -fromYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const faceT = elapsed < 350 ? smooth(elapsed / 350) : elapsed >= 2950 ? 1 - smooth((elapsed - 2950) / 250) : 1;
    player.rotation.y = fromYaw + dy * faceT;
  }
  // 目は咀嚼・満足の境界で140msかけて閉じ開きする(二値切替の跳び防止)。
  // 満足の閉じ目は終わり(3200ms)前に開き切り、復元で跳ばない。
  let eyeCloseT = Math.min(1,
    smooth((elapsed - 1150) / 140) * (1 - smooth((elapsed - 1510) / 140))
    + smooth((elapsed - 2050) / 140) * (1 - smooth((elapsed - 2260) / 140))
    + (stale ? 0.55 : 1) * smooth((elapsed - 2600) / 160) * (1 - smooth((elapsed - 3040) / 160)));
  if (spoiled) {
    // かむ間と食べ終わりは目をぎゅっと閉じる(終わり前に開き切り、復元で跳ばない)
    eyeCloseT = Math.max(eyeCloseT, Math.min(1, chewEnvelope * 0.9 + endEnv * 0.85));
  }
  applyIslandEyeClose(userData, eyeCloseT, animation.eyeBaseScales, animation.eyes);
  // 冷や汗(spoiledのみ): かむ頃から食べ終わりまで、頭の横を伝って落ちる
  if (animation.sweatDrops && animation.sweatDrops.length > 0) {
    const sweatEnv = Math.min(1, chewEnvelope + endEnv)
      * smooth((elapsed - 900) / 300) * (1 - smooth((elapsed - 3000) / 200));
    animation.sweatDrops.forEach((drop: any, i: number) => {
      const side = i === 1 ? -1 : 1;
      const fall = reducedMotion ? 0.3 : ((elapsed / 700) + i * 0.37) % 1;
      drop.visible = sweatEnv > 0.02;
      drop.position.set(
        side * (0.3 + i * 0.05),
        mouthY + 0.32 - fall * 0.34,
        0.18);
      if (drop.material) drop.material.opacity = 0.85 * sweatEnv * (1 - fall * 0.55);
    });
  }
}
window.playIslandPlayerEatingAnimation = playIslandPlayerEatingAnimation;

function finishIslandHealAnimation(): void {
  const state = islandHealAnimation;
  if (!state || state.finished) return;
  state.finished = true;
  islandHealAnimation = null;
  const hero = state.hero;
  const ud = hero && hero.userData;
  if (hero) {
    hero.position.y = state.basePosY;
    hero.rotation.z = state.baseRotationZ;
    hero.scale.set(state.baseScale, state.baseScale, state.baseScale);
    if (hero.userData) hero.userData.baseScale = state.baseScale;
  }
  if (ud) {
    if (ud.armL && state.leftBaseQ) ud.armL.quaternion.copy(state.leftBaseQ);
    if (ud.armR && state.rightBaseQ) ud.armR.quaternion.copy(state.rightBaseQ);
    if (ud.headGroup) ud.headGroup.rotation.x = state.headBaseX;
    if (ud.legL) ud.legL.rotation.x = state.legBaseLX;
    if (ud.legR) ud.legR.rotation.x = state.legBaseRX;
    if (ud.isBlockyHero) ud.blockyMixerPaused = state.prevBlockyMixerPaused;
  }
  for (const resident of state.residents || []) {
    const model = resident.model;
    if (!model) continue;
    model.position.y = resident.basePosY;
    model.rotation.y = resident.baseRotationY;
    model.rotation.z = 0; // 歩行の傾きは演出開始時に基準へ寄せ済み。終了で跳ばせない
    model.scale.set(resident.baseScale, resident.baseScale, resident.baseScale);
    const rud = model.userData;
    if (rud && rud.armL) { rud.armL.rotation.x = resident.armBaseLX; rud.armL.rotation.z = resident.armBaseLZ; }
    if (rud && rud.armR) { rud.armR.rotation.x = resident.armBaseRX; rud.armR.rotation.z = resident.armBaseRZ; }
  }
  const scene: any = (window as any).islandScene;
  const groups = [state.group, ...(state.residents || []).map(r => r.group)].filter(Boolean);
  for (const group of groups) {
    if (scene) scene.remove(group);
    group.traverse((object: any) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach((material: any) => material.dispose());
    });
  }
}

function playIslandHealAnimation(): boolean {
  const hero: any = (window as any).islandPlayer;
  const scene: any = (window as any).islandScene;
  if (!hero || !scene || typeof THREE === 'undefined') return false;
  if (islandPlayerEatAnimation || islandPlayerCookingAnimation || islandClearCelebration) return false;
  finishIslandHealAnimation();
  const ud = hero.userData || {};
  const baseScale = (typeof ud.baseScale === 'number' && Number.isFinite(ud.baseScale) && ud.baseScale > 0)
    ? ud.baseScale
    : (hero.scale && Number.isFinite(hero.scale.x) && hero.scale.x > 0 ? hero.scale.x : 0.62);
  const density = (typeof (window as any).getEffectDensity === 'function') ? (window as any).getEffectDensity() : 1;
  const makeHealFx = (model: any, particleCount: number, ringScale: number) => {
    const fxGroup = new THREE.Group();
    fxGroup.position.set(model.position.x, (model.position.y || 0) + 0.03, model.position.z); // 桟橋上でも板へ沈まない
    scene.add(fxGroup);
    const fxRing = new THREE.Mesh(
      new THREE.RingGeometry(0.34 * ringScale, 0.46 * ringScale, 40),
      // 出現瞬間に不透明度0.85でポップしないよう0で作り、更新側で上げる
      new THREE.MeshBasicMaterial({ color: 0x62e58a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    fxRing.rotation.x = -Math.PI / 2;
    fxRing.position.y = 0.02;
    fxGroup.add(fxRing);
    const particleGeo = new THREE.SphereGeometry(0.045, 8, 6);
    const fxParticles: IslandHealParticle[] = [];
    for (let i = 0; i < particleCount; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xb8ffc7 : 0x62e58a, transparent: true, opacity: 0 });
      const mesh = new THREE.Mesh(particleGeo, mat);
      const angle = (i / particleCount) * Math.PI * 2 + (i % 5) * 0.37;
      const radius = (0.22 + (i % 7) * 0.055) * ringScale;
      mesh.position.set(Math.cos(angle) * radius, 0.08, Math.sin(angle) * radius * 0.72);
      fxGroup.add(mesh);
      fxParticles.push({ mesh, angle, radius, speed: 0.82 + (i % 6) * 0.09, phase: (i % 9) / 9, size: 0.75 + (i % 4) * 0.18 });
    }
    return { group: fxGroup, ring: fxRing, particles: fxParticles };
  };
  hero.userData._healBaseY = hero.position.y || 0;
  const heroFx = makeHealFx(hero, Math.max(10, Math.min(24, Math.round(20 * density))), 1);
  const group = heroFx.group;
  const ring = heroFx.ring;
  const particles = heroFx.particles;

  const residentModels: any[] = (typeof (window as any).getIslandResidentModels === 'function')
    ? ((window as any).getIslandResidentModels() || [])
    : [];
  // 回復で跳ねる住民は配列順ではなく主人公に近い順(近くの住民が凍って見えないように)
  const residents: IslandHealResidentState[] = residentModels
    .slice()
    .sort((a: any, b: any) => Math.hypot(a.position.x - hero.position.x, a.position.z - hero.position.z)
      - Math.hypot(b.position.x - hero.position.x, b.position.z - hero.position.z))
    .slice(0, 3).map((model: any, index: number) => {
    const rud = model.userData || {};
    model.userData._healBaseY = model.position.y || 0;
    const fx = makeHealFx(model, Math.max(6, Math.min(12, Math.round(10 * density))), 0.78);
    if (typeof (window as any).setCharacterEmotion === 'function') (window as any).setCharacterEmotion(model, 'happy', 1600);
    return {
      model,
      index,
      baseScale: (model.scale && Number.isFinite(model.scale.x) && model.scale.x > 0) ? model.scale.x : 0.48,
      basePosY: model.position.y || 0,
      baseRotationY: model.rotation.y || 0,
      armBaseLX: rud.armL ? rud.armL.rotation.x : 0,
      armBaseLZ: rud.armL ? rud.armL.rotation.z : 0,
      armBaseRX: rud.armR ? rud.armR.rotation.x : 0,
      armBaseRZ: rud.armR ? rud.armR.rotation.z : 0,
      group: fx.group,
      ring: fx.ring,
      particles: fx.particles,
    };
  });

  islandHealAnimation = {
    startedAt: islandFxVirtualMs,
    duration: 1500,
    hero,
    baseScale,
    basePosY: hero.position.y || 0,
    baseRotationZ: hero.rotation.z || 0,
    prevBlockyMixerPaused: ud.blockyMixerPaused,
    leftBaseQ: ud.armL && ud.armL.quaternion ? ud.armL.quaternion.clone() : null,
    rightBaseQ: ud.armR && ud.armR.quaternion ? ud.armR.quaternion.clone() : null,
    leftSide: (typeof (window as any).armOutwardSign === 'function' && ud.armL) ? (window as any).armOutwardSign(ud.armL) : 1,
    rightSide: (typeof (window as any).armOutwardSign === 'function' && ud.armR) ? (window as any).armOutwardSign(ud.armR) : -1,
    usePalmTwist: !ud.isBlockyHero && !ud.heroForm,
    headBaseX: ud.headGroup ? ud.headGroup.rotation.x : 0,
    legBaseLX: ud.legL ? ud.legL.rotation.x : 0,
    legBaseRX: ud.legR ? ud.legR.rotation.x : 0,
    group,
    ring,
    particles,
    residents,
    finished: false,
  };
  if (ud.isBlockyHero) ud.blockyMixerPaused = true;
  if (typeof (window as any).setCharacterEmotion === 'function') (window as any).setCharacterEmotion(hero, 'happy', 1600);
  updateIslandHealAnimation(islandFxVirtualMs);
  return true;
}
(window as any).playIslandHealAnimation = playIslandHealAnimation;

function residentBaseY(model: any): number { return typeof model?.userData?._healBaseY === 'number' ? model.userData._healBaseY : 0; }
function updateIslandHealAnimation(now: number): void {
  const state = islandHealAnimation;
  if (!state) return;
  const hero = state.hero;
  const ud = hero && hero.userData;
  if (!hero) { finishIslandHealAnimation(); return; }
  const elapsed = now - state.startedAt;
  const t = Math.min(1, Math.max(0, elapsed / state.duration));
  if (t >= 1) { finishIslandHealAnimation(); return; }
  const smooth = (value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    return clamped * clamped * (3 - 2 * clamped);
  };
  const seg = (from: number, to: number) => smooth((t - from) / (to - from));
  const reducedMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motionScale = reducedMotion ? 0.35 : 1;
  const crouch = seg(0, 0.16) * (1 - seg(0.16, 0.30));
  const hopU = Math.min(1, Math.max(0, (t - 0.16) / 0.39));
  const hop = (t > 0.16 && t < 0.55) ? 4 * hopU * (1 - hopU) : 0;
  const bounceU = Math.min(1, Math.max(0, (t - 0.58) / 0.27));
  const bounce = (t > 0.58 && t < 0.85) ? 4 * bounceU * (1 - bounceU) : 0;
  const stretch = Math.max(hop, bounce * 0.55);
  hero.position.y = state.basePosY + (hop * 0.18 + bounce * 0.07 - crouch * 0.045) * motionScale;
  hero.scale.set(
    state.baseScale * (1 + crouch * 0.045 - stretch * 0.035 * motionScale),
    state.baseScale * (1 - crouch * 0.055 + stretch * 0.085 * motionScale),
    state.baseScale * (1 + crouch * 0.045 - stretch * 0.035 * motionScale)
  );
  hero.rotation.z = state.baseRotationZ + Math.sin(t * Math.PI * 2) * 0.018 * motionScale;
  if (ud) {
    const lift = seg(0.02, 0.30) * (1 - seg(0.74, 0.98));
    // 腕の震えは区間(0.18-0.78)の前後で包絡を掛ける。境界の位相では
    // sin が最大付近にあり、そのまま切ると腕が跳んでいた。
    const shimmer = Math.sin(t * Math.PI * 10) * 0.03 * motionScale
      * seg(0.18, 0.30) * (1 - seg(0.66, 0.78));
    const applyArm = (arm: any, baseQ: any, side: number, shimmerArm: number) => {
      if (!arm || !baseQ || !arm.quaternion) return;
      if (typeof (window as any).computeSpringHealArmQuaternion === 'function') {
        const target = (window as any).computeSpringHealArmQuaternion(side, state.usePalmTwist, shimmerArm);
        arm.quaternion.copy(baseQ).slerp(new THREE.Quaternion(target.x, target.y, target.z, target.w), lift);
      } else {
        arm.rotation.x = -1.25 * lift;
        arm.rotation.z = side * 0.22 * lift;
      }
    };
    applyArm(ud.armL, state.leftBaseQ, state.leftSide, shimmer);
    applyArm(ud.armR, state.rightBaseQ, state.rightSide, -shimmer);
    if (ud.headGroup) ud.headGroup.rotation.x = state.headBaseX - stretch * 0.10 * motionScale + crouch * 0.05;
    if (ud.legL) ud.legL.rotation.x = state.legBaseLX + crouch * 0.16 - hop * 0.18 * motionScale;
    if (ud.legR) ud.legR.rotation.x = state.legBaseRX - crouch * 0.16 + hop * 0.12 * motionScale;
  }
  const updateHealFx = (fxGroup: any, fxRing: any, fxParticles: IslandHealParticle[], model: any, localT: number, endT = 1) => {
    if (fxGroup && model) fxGroup.position.set(model.position.x, (residentBaseY(model)) + 0.03, model.position.z);
    if (fxRing) {
      const ringT = Math.min(1, localT / 0.72);
      fxRing.scale.setScalar(1 + ringT * 1.65);
      // 出現側も短い包絡を掛ける(最大0.85・広がり・1500msは不変)
      const ringFadeIn = smooth(localT / 0.12);
      // 消える側も両端速度0の包絡(ループ27。最大0.85・中点0.425は不変)
      fxRing.material.opacity = 0.85 * smooth(1 - ringT) * ringFadeIn;
    }
    for (const p of fxParticles) {
      // 寿命は localT=1 でちょうど1になるよう正規化する。以前は遅い粒子が
      // 不透明なまま演出終了で消えていた(住民側は localT が1未満で終わる分も含め、
      // 各fxの localT 終端でフェードが完了する)。
      const life = Math.min(1, Math.max(0,
        (localT * p.speed - p.phase * 0.18) / Math.max(0.01, endT * p.speed - p.phase * 0.18)));
      const rise = life * life * (3 - 2 * life);
      const sway = Math.sin((localT * 5 + p.phase * 6.28)) * 0.035;
      p.mesh.position.set(
        Math.cos(p.angle) * (p.radius + rise * 0.10) + sway,
        0.08 + rise * 1.28,
        Math.sin(p.angle) * (p.radius * 0.72 + rise * 0.07)
      );
      // 入り・消えとも線形だと境界で明るさの速度が跳んでいた(ループ27)。
      // 両端速度0の包絡に寄せる(区間・最大0.95・各中点0.5は不変)
      const fadeIn = smooth(life / 0.16);
      const fadeOut = 1 - smooth((life - 0.72) / 0.28);
      p.mesh.material.opacity = 0.95 * fadeIn * fadeOut;
      p.mesh.scale.setScalar(p.size * (0.75 + Math.sin(life * Math.PI) * 0.45));
    }
  };
  updateHealFx(state.group, state.ring, state.particles, hero, t);
  for (const resident of state.residents || []) {
    const model = resident.model;
    if (!model) continue;
    if (typeof (window as any).updateCharacterPresentation === 'function') (window as any).updateCharacterPresentation(model, now); // 素材クリップを凍らせない(姿勢上書きの前に進める)
    const localT = Math.min(1, Math.max(0, (t - resident.index * 0.07) / 0.93));
    const localSeg = (from: number, to: number) => smooth((localT - from) / (to - from));
    const rCrouch = localSeg(0, 0.16) * (1 - localSeg(0.16, 0.30));
    const rHopU = Math.min(1, Math.max(0, (localT - 0.16) / 0.39));
    const rHop = (localT > 0.16 && localT < 0.55) ? 4 * rHopU * (1 - rHopU) : 0;
    const rBounceU = Math.min(1, Math.max(0, (localT - 0.58) / 0.27));
    const rBounce = (localT > 0.58 && localT < 0.85) ? 4 * rBounceU * (1 - rBounceU) : 0;
    const rStretch = Math.max(rHop, rBounce * 0.55);
    model.position.y = resident.basePosY + (rHop * 0.11 + rBounce * 0.045 - rCrouch * 0.03) * motionScale;
    model.scale.set(
      resident.baseScale * (1 + rCrouch * 0.04 - rStretch * 0.03 * motionScale),
      resident.baseScale * (1 - rCrouch * 0.05 + rStretch * 0.075 * motionScale),
      resident.baseScale * (1 + rCrouch * 0.04 - rStretch * 0.03 * motionScale)
    );
    const rud = model.userData;
    if (rud && !rud.foodMixer && !rud.golemMixer && !rud.dragonMixer) { // 素材の腕ボーンは上書きしない
      const rLift = localSeg(0.02, 0.30) * (1 - localSeg(0.74, 0.98));
      if (rud.armL) { rud.armL.rotation.x = resident.armBaseLX - rLift * 1.35; rud.armL.rotation.z = resident.armBaseLZ + rLift * 0.18; }
      if (rud.armR) { rud.armR.rotation.x = resident.armBaseRX - rLift * 1.35; rud.armR.rotation.z = resident.armBaseRZ - rLift * 0.18; }
    }
    // 住民は開始が遅れる分 localT が1未満で終わるため、終端値を渡して
    // 粒子のフェードが演出終了までに完了するようにする
    updateHealFx(resident.group, resident.ring, resident.particles, model, localT,
      (1 - resident.index * 0.07) / 0.93);
  }
}

function updateIslandPlayer(dt: number) {
  // 島描画の全分岐(食事・料理・回復・祝い・メニュー・飾り付け等)で
  // 演出仮想時計と道しるべフェードを進める。以前は道しるべが飾り付け
  // 分岐でしか更新されず、他分岐で半透明のまま凍結していた(ループ15)。
  const fxNowMs = advanceIslandFxClock(dt);
  if (typeof (window as any).updateIslandGuideFade === 'function') (window as any).updateIslandGuideFade();
  updateIslandPlayerEatingAnimation(fxNowMs);
  updateIslandPlayerCookingAnimation(fxNowMs);
  updateIslandHealAnimation(fxNowMs);
  if (openingCutscenePlaying) return;
  // 2026/12/06 追加(船移動): 航行中は拠点の移動・近接判定・NPC更新を止め、
  // 船の更新 (sailing.ts) に委ねる。島の描画ループ自体はそのまま使う。
  if (typeof (window as any).isSailingActive === 'function' && (window as any).isSailingActive()) {
    if (typeof (window as any).updateSailing === 'function') (window as any).updateSailing(dt);
    return;
  }
  if (islandPlayerEatAnimation) {
    smoothIslandMoveX = 0;
    smoothIslandMoveZ = 0;
    // 食事・料理の演出中も背景の住民・NPCは止めない(歩行途中の姿勢で凍っていた)
    if (typeof window.updateIslandLife === 'function') window.updateIslandLife(dt);
    updateTakeoIdle(dt);
    updateMukimukiIdle(dt);
    if (!isIslandMenuOpen()) followIslandCamera();
    return;
  }
  if (islandPlayerCookingAnimation) {
    if (typeof window.updateIslandLife === 'function') window.updateIslandLife(dt);
    updateTakeoIdle(dt);
    updateMukimukiIdle(dt);
    followIslandCamera();
    return;
  }
  if (islandHealAnimation) {
    smoothIslandMoveX = 0;
    smoothIslandMoveZ = 0;
    if (typeof window.updateCharacterPresentation === 'function') {
      window.updateCharacterPresentation(islandPlayer, fxNowMs);
    }
    // 2026/12/16 修正(モーション点検ループ14): 回復対象外の住民は
    // 通常更新(歩行・待機)を続ける。以前は呼吸・まばたきだけ進めており、
    // 歩行途中の姿勢・位置で凍って見えた。対象住民は除外集合で外し、
    // 傾きだけ基準へ寄せる(updateIslandLife 側)。
    if (typeof window.updateIslandLife === 'function') {
      const healTargets = new Set(((islandHealAnimation as any).residents || []).map((r: any) => r.model));
      window.updateIslandLife(dt, healTargets);
    }
    updateTakeoIdle(dt);
    updateMukimukiIdle(dt);
    updateIslandHealAnimation(fxNowMs);
    followIslandCamera();
    return;
  }
  // 2026/12/06 追加: クリアのお祝い一幕の間は移動入力を受けず、ポーズの更新とカメラだけ回す
  if (islandClearCelebration) {
    smoothIslandMoveX = 0;
    smoothIslandMoveZ = 0;
    if (typeof (window as any).openIslandNpcEyes === 'function') (window as any).openIslandNpcEyes();
    updateStageClearCelebration(fxNowMs);
    followIslandCamera();
    return;
  }
  // デコモード中は主人公を止め、島全体を見下ろす編集カメラだけを更新する。
  // 通常の近接判定や移動入力を通さないことで、編集画面の裏で歩いてしまうのを防ぐ。
  if (decorationModeActive) {
    smoothIslandMoveX = 0;
    smoothIslandMoveZ = 0;
    // 編集の裏で島全体が凍り、まばたき途中のNPCが目を閉じたままにならないよう、
    // 移動は止めたまま待機・まばたき・船・発見物だけ進める(影の凍結は現行維持)
    updateTakeoIdle(dt);
    updateMukimukiIdle(dt);
    updatePortIdle(dt);
    if (typeof window.updateIslandDiscoveries === 'function') window.updateIslandDiscoveries(dt);
    // 住民は歩行途中の姿勢で凍らせず、待機・歩行だけ進める
    if (typeof window.updateIslandLife === 'function') window.updateIslandLife(dt);
    // 2026/12/26修正(周DS): 主人公も歩行姿勢のまま凍らせない。
    // メニューを開いてすぐデコへ入ると歩行の寄せが終わっておらず、
    // 編集カメラの島全体表示で足を上げた姿勢のまま止まっていた
    // (周AAのメニュー分岐と同系統。位置・向きは変えない)。
    if (typeof updateWalkAnimation === 'function') updateWalkAnimation(islandPlayer, dt, false);
    if (typeof window.updateCharacterPresentation === 'function') {
      window.updateCharacterPresentation(islandPlayer, fxNowMs);
    }
    if (typeof updateDecorationProximity === 'function') updateDecorationProximity(dt);
    return;
  }
  refreshIslandTutorialGuide();
  // 2026/08/11 追加: メニューが開いている間はプレイヤー移動・港や釣り場などの
  // 近接確認ダイアログの判定を止める(メニューの裏で移動してしまい、確認ダイアログが
  // メニューの上に脈絡なく飛び出すのを防ぐ)
  if (isIslandMenuOpen()) {
    // 2026/10/16 追加: メニューが開いている間は採集/旅人の更新が止まるため、直前に出ていた「ひろう」案内だけが残らないよう消す
    if (typeof window.hideIslandDiscoveryHint === 'function') window.hideIslandDiscoveryHint();
    // 2026/09/24 修正: 釣りの「あわせ」中(fishing-ring-modal表示中)はZキー判定が必要なため、
    // 移動をブロックしている間も釣りの更新判定だけは呼ぶ
    if (typeof updateFishingProximity === 'function') updateFishingProximity();
    // アタリ中はリング表示でこのメニュー分岐に入るため、通常側の updateFishingIdle が
    // 呼ばれずウキ・竿・波紋が凍結していた。アタリの間だけ見た目更新も進める
    // (判定・制限時間・抽選は updateFishingProximity 側のままで変えない)。
    if (typeof fishingState !== 'undefined' && fishingState === 'bite'
      && typeof updateFishingIdle === 'function') updateFishingIdle(dt);
    smoothIslandMoveX = 0; smoothIslandMoveZ = 0; // 閉じた直後に滑らない
    // まばたき中に会話が始まっても目をとじたままにしない。ただし会話中は
    // ムキムキマンの待機が進むため、毎フレーム目を開け直すとまばたきが1フレームで消える
    const inDialogue = typeof dialogueOpen !== 'undefined' && dialogueOpen;
    if (typeof (window as any).openIslandNpcEyes === 'function') (window as any).openIslandNpcEyes(inDialogue);
    // 会話相手のムキムキマン本人は凍らせない(島拡張の工事モーションが会話中に終わっていた)
    if (inDialogue) updateMukimukiIdle(dt);
    // 周AM: 会話中も島NPCと主人公が向かい合う向きへ寄せる(タケオの待機は
    // トークアニメと競合するため止めたまま、向きだけをここで進める)
    if (typeof (window as any).updateIslandNpcTalkFacing === 'function') {
      (window as any).updateIslandNpcTalkFacing(dt);
    }
    // 2026/12/25修正(周AA): 主人公も歩行姿勢のまま凍らせない。歩きながら
    // メニュー/会話/確認を開くと足を上げた姿勢で止まっていた(フィールド
    // 周Iの待機復帰と同系統。位置・向きは変えず待機へ戻すだけ)。
    if (typeof updateWalkAnimation === 'function') updateWalkAnimation(islandPlayer, dt, false);
    if (typeof window.updateCharacterPresentation === 'function') {
      window.updateCharacterPresentation(islandPlayer, fxNowMs);
    }
    // 2026/10/23 追加: 会話・メニュー中もカメラはプレイヤーを映し続ける(移動だけを止める)
    // 釣りカメラの寄りは、釣りの見た目が止まるメニュー中は進めない。
    // アタリ中と魚が上がった後の結果表示中は、寄り／戻りを進める。
    followIslandCamera(false, !(
      (typeof fishingState !== 'undefined' && fishingState === 'bite')
      || (typeof fishCatchPresentationOpen !== 'undefined' && fishCatchPresentationOpen)
    ));
    return;
  }

  // 島住民もメニュー・会話中は止める(タケオ・船・発見物と同じ「島の時間が止まる」扱い)
  if (typeof window.updateIslandLife === 'function') window.updateIslandLife(dt);
  let dx = 0, dz = 0;
  const fishingMovementLocked = fishingState === 'waiting' || fishingState === 'bite'
    || (typeof fishingReel !== 'undefined' && !!fishingReel) || (typeof fishingCast !== 'undefined' && !!fishingCast); // リール中も歩いて糸を伸ばさない
  if (!fishingMovementLocked) {
    if (keys['w'] || keys['arrowup'])    dz -= 1;
    if (keys['s'] || keys['arrowdown'])  dz += 1;
    if (keys['a'] || keys['arrowleft']) dx -= 1;
    if (keys['d'] || keys['arrowright']) dx += 1;
  }

  let desiredDx = dx, desiredDz = dz;
  if (desiredDx !== 0 || desiredDz !== 0) {
    const len = Math.hypot(desiredDx, desiredDz);
    desiredDx /= len; desiredDz /= len;
  }
  const moveBlend = 1 - Math.exp(-14 * dt);
  smoothIslandMoveX += (desiredDx - smoothIslandMoveX) * moveBlend;
  smoothIslandMoveZ += (desiredDz - smoothIslandMoveZ) * moveBlend;
  dx = smoothIslandMoveX;
  dz = smoothIslandMoveZ;
  const movingInput = Math.hypot(dx, dz) > 0.001;
  if (movingInput) {
    // 2026/09/24 追加: 図鑑コンプリート報酬の歩行速度アップ(dexSpeedBonusMult)を反映
    const dexSpeedMult = (typeof dexSpeedBonusMult === 'number') ? dexSpeedBonusMult : 1;
    // 2026/10/07 追加: Bダッシュ
    const wantsDash = !!(keys['shift'] || keys['b'] || (keys as any)['B'] || (typeof (window as any).isPointerDashHeld === 'function' && (window as any).isPointerDashHeld()));
    const isDashing = typeof window.updateDashStamina === 'function'
      ? window.updateDashStamina(dt, wantsDash, true, islandPlayer)
      : wantsDash;
    // 2026/12/17: 倍率は1フレームで跳ばさずなめらかに寄せる(定常1.45・スタミナ判定は不変)
    const dashMult = typeof window.dashSpeedMultiplier === 'function'
      ? window.dashSpeedMultiplier(dt, isDashing) : (isDashing ? 1.45 : 1.0);
    // 2026/12/03 追加(dk): 天気による移動速度(晴れ=1.05倍、くもり=0.95倍、雨=0.9倍)。
    const weatherMoveMult = (typeof window.getWeatherMoveSpeedMult === 'function') ? window.getWeatherMoveSpeedMult() : 1;
    const moveX = dx * ISLAND_PLAYER_SPEED * dexSpeedMult * dashMult * weatherMoveMult * dt;
    const moveZ = dz * ISLAND_PLAYER_SPEED * dexSpeedMult * dashMult * weatherMoveMult * dt;

    // 2026/08/12 修正: 従来はX/Zをまとめて1回だけ判定していたため、噴水や建物の
    // 縁に斜めに接触すると移動そのものが完全にキャンセルされ、壁沿いにすべる
    // ことができず操作性が悪かった(「オブジェクト周りにぶつかると操作性が悪くなる」)。
    // X軸・Z軸を別々に判定し、片方だけでも進めるならその分だけ進めることで、
    // 障害物の角に沿ってすべるように移動できるようにする。
    let nx = islandPlayer.position.x;
    let nz = islandPlayer.position.z;
    let movedX = false, movedZ = false;
    // 2026/12/11 追加: スロープや床のような段差は、越えられる高さのときだけ進める
    const fromHeight = getIslandGroundHeightAt(nx, nz);
    const tryX = nx + moveX;
    if (!collidesWithIslandObstacles(tryX, nz, 0.42, nx, nz) && canIslandStepTo(fromHeight, tryX, nz)) {
      nx = tryX;
      movedX = true;
    }
    const tryZ = nz + moveZ;
    if (!collidesWithIslandObstacles(nx, tryZ, 0.42, nx, nz) && canIslandStepTo(getIslandGroundHeightAt(nx, nz), nx, tryZ)) {
      nz = tryZ;
      movedZ = true;
    }

    const dist = Math.hypot(nx, nz);
    // 2026/09/01 修正: 固定値だったISLAND_RADIUSを、ステージ進行で段階的に広がる
    // getCurrentIslandRadius()に置き換え。移動判定のたびに呼ぶ(軽量な計算なので毎フレームでも問題なし)。
    const currentIslandRadius = getCurrentIslandRadius();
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
    // 2026/09/09 修正(重要バグ): 上記までは「前フレームが桟橋レーン上だったか
    // (wasOnFishingDock/wasOnPortDock)」で補正方法(レールへ寄せる/島中心へ縮める)を
    // 切り替えていた。桟橋の入口はレーン判定(distanceToSegment <= 0.9)のギリギリ
    // 境目にあたるため、斜めに歩くとこの判定が1フレームごとにオン/オフを行き来し、
    // 「レールへの吸着」と「島中心への引き戻し」が交互に発生してその場でガクガク
    // 震えて見えていた。前フレームの状態を見るのをやめ、今まさに歩こうとしている
    // 位置(nx, nz)から見て一番近い有効な着地点(島の円境界上/釣り桟橋レール上/
    // 港桟橋レール上のうち最短のもの)を毎フレーム同じ基準で選ぶことで、判定が
    // フレームごとに切り替わること自体をなくす。
    if (dist > currentIslandRadius && !isOnFishingDock(nx, nz) && !isOnPortDock(nx, nz)) {
      const circlePoint = { x: nx * (currentIslandRadius / dist), z: nz * (currentIslandRadius / dist) };
      const fishingRailPoint = closestPointOnSegment(nx, nz, FISHING_DOCK_APPROACH_START.x, FISHING_DOCK_APPROACH_START.z, FISHING_DOCK_END.x, FISHING_DOCK_END.z);
      const portRailPoint = closestPointOnSegment(nx, nz, PORT_DOCK_APPROACH_START.x, PORT_DOCK_APPROACH_START.z, PORT_DOCK_END.x, PORT_DOCK_END.z);

      let best = circlePoint;
      let bestDist = Math.hypot(nx - circlePoint.x, nz - circlePoint.z);
      const fishingDist = Math.hypot(nx - fishingRailPoint.x, nz - fishingRailPoint.z);
      if (fishingDist < bestDist) { best = fishingRailPoint; bestDist = fishingDist; }
      const portDist = Math.hypot(nx - portRailPoint.x, nz - portRailPoint.z);
      if (portDist < bestDist) { best = portRailPoint; bestDist = portDist; }

      nx = best.x;
      nz = best.z;
    }
    islandPlayer.position.x = nx;
    islandPlayer.position.z = nz;
    // 入力方向へ向きも補間し、方向転換をなめらかにする。
    const targetAngle = Math.atan2(dx, dz);
    let angleDelta = targetAngle - islandPlayer.rotation.y;
    while (angleDelta > Math.PI) angleDelta -= Math.PI * 2;
    while (angleDelta < -Math.PI) angleDelta += Math.PI * 2;
    islandPlayer.rotation.y += angleDelta * (1 - Math.exp(-18 * dt));
    // 同じ方向へ回り続けると角度が累積し、乗船補間で何回転も回るため等価角へ巻き戻す
    islandPlayer.rotation.y = Math.atan2(Math.sin(islandPlayer.rotation.y), Math.cos(islandPlayer.rotation.y));
    // 2026/09/16 追加: 「足音が無い」との指摘を受けて追加。実際に位置が動いた
    // フレームだけ、一定間隔(280ms)ごとに軽い足音を鳴らす(毎フレーム鳴らすと
    // うるさくなるため間引く)。
    if (movedX || movedZ) {
      const nowMs = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
      if (nowMs - lastIslandFootstepAt > 280) {
        lastIslandFootstepAt = nowMs;
        if (typeof SFX !== 'undefined' && typeof SFX.footstep === 'function') SFX.footstep();
      }
    }
  }
  if (!movingInput && typeof window.updateDashStamina === 'function') window.updateDashStamina(dt, false, false);
  if (!movingInput && typeof window.dashSpeedMultiplier === 'function') window.dashSpeedMultiplier(dt, false);
  // 2026/12/11 追加: 足元の高さ(スロープ・床・桟橋・台座)に主人公の y を合わせる
  const islandGroundY = getIslandGroundHeightAt(islandPlayer.position.x, islandPlayer.position.z);
  islandPlayer.position.y += (islandGroundY - islandPlayer.position.y) * (1 - Math.exp(-20 * dt));
  if (Math.abs(islandGroundY - islandPlayer.position.y) < 0.002) islandPlayer.position.y = islandGroundY;
  updateWalkAnimation(islandPlayer, dt, Math.hypot(dx, dz) > 0.05);
  if (typeof window.updateCharacterPresentation === 'function') window.updateCharacterPresentation(islandPlayer, fxNowMs);
  if (typeof window.updateDashGaugeAnchor === 'function') window.updateDashGaugeAnchor(islandPlayer, islandCamera);
  updateItemShopProximity();
  updateDiamondShopProximity();
  updateFusionShopProximity();
  // 周AM: 会話が終わっていたら話しかけ向きの記録を消す(待機アニメが元の向きへ戻す)
  if (typeof (window as any).updateIslandNpcTalkFacing === 'function') {
    (window as any).updateIslandNpcTalkFacing(dt);
  }
  updateTakeoIdle(dt); // 2026/08/02 修正: この呼び出しが誤って消えていたため復元(タケオが待機アニメしなくなっていたバグの原因)
  updateTakeoProximity();
  updateMukimukiIdle(dt); // 2026/12/03 追加: ムキムキマンの待機アニメ
  updateMukimukiProximity(); // 2026/12/03 追加: ムキムキマンへの話しかけ判定
  updateFishingIdle(dt);
  updateFishingProximity();
  updatePortIdle(dt);
  updateIslandTutorialPractice();
  // 2026/10/16 追加: 島の隠し食材・採集依頼・時間帯限定の発見を更新する。
  if (typeof window.updateIslandDiscoveries === 'function') window.updateIslandDiscoveries(dt);
  updatePortProximity();
  // 2026/09/01 追加: デコレーションスポットへの接近判定(空きなら設置、設置済みなら片付け)
  if (typeof updateDecorationProximity === 'function') updateDecorationProximity(dt);
  // 2026/12/08 追加(全図鑑達成報酬): 黄金の図鑑台を調べる判定
  if (typeof (window as any).updateDexStandProximity === 'function') (window as any).updateDexStandProximity();

  followIslandCamera();
}

/**
 * カメラ追従 (広場全体を見渡せるよう少し高め・遠めに)
 * 2026/09/11 修正: 見下ろし角度が急(高さ3.3・奥行き4.3 → 真上から約34.5°)で、
 * 建物の屋根ばかりが見えて村らしい立体感が出ない、との指摘を受けて調整。
 * 高さを下げて奥行きを増やし、見下ろし角度を約20°まで浅くすることで、
 * 建物の壁面(正面)がより多く見える、横からの見た目に近づけた。
 * 2026/10/16 追加: 設定の「カメラの距離」(近い=0.85 / ふつう=1 / 遠い=1.2)。追従の位置だけに掛け、演出用のカメラは変えない
 * 2026/10/23 切り出し: 以前は updateIslandPlayer() の末尾にしか無く、会話・メニューが開いている間は
 * 早期returnで一度も呼ばれなかった。船で出航した後のカメラ(沖の海を向いたまま)が残るため、
 * 島に戻った直後に会話イベントが始まると、会話中ずっと海しか映らなかった。
 * snap=true なら補間せずに即座に合わせる(島を開いた瞬間用)。
 */
let islandCameraLastAt = 0;
function followIslandCamera(snap: boolean = false, fishingCameraHeld: boolean = false) {
  // 補間係数はフレームレート依存だったためdt換算する(60Hzでの見え方は同じ)
  const camNow = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
  // 2026/12/16 修正(モーション点検ループ44): 上限がメインループの
  // dt上限(0.05秒)より大きかったため、縦持ち・タブ非表示からの復帰
  // フレームだけカメラが世界の2倍の時間分(通常追従で残距離の約47%)
  // 一気に寄って跳んでいた。世界のdt上限にそろえる(通常時の追従は不変)
  const camDt = islandCameraLastAt ? Math.min(0.05, Math.max(0, (camNow - islandCameraLastAt) / 1000)) : 1 / 60;
  islandCameraLastAt = camNow;
  const camLerp = (k: number) => 1 - Math.pow(1 - k, camDt * 60);
  if (islandPlayerEatAnimation) {
    // 2026/12/09 修正(実機指摘): 寄りが強すぎて、主人公の向こうに立つキャラが
    // 画面いっぱいに映っていた。少し引いて、主人公と周りが見える距離にする。
    const closeUp = new THREE.Vector3(0, 1.9, 4.6);
    const cameraTarget = islandPlayer.position.clone().add(closeUp);
    islandCamera.position.lerp(cameraTarget, camLerp(0.14));
    islandCamera.lookAt(islandPlayer.position.clone().add(new THREE.Vector3(0, 0.92, 0)));
    islandCamera.fov = 42;
    islandCamera.updateProjectionMatrix();
    return;
  }
  if (islandPlayerCookingAnimation) {
    const closeUp = new THREE.Vector3(0, 1.85, 4.7);
    islandCamera.position.lerp(islandPlayer.position.clone().add(closeUp), camLerp(0.12));
    islandCamera.lookAt(islandPlayer.position.clone().add(new THREE.Vector3(0, 0.77, 0.45)));
    islandCamera.fov = 42;
    islandCamera.updateProjectionMatrix();
    return;
  }
  // 2026/12/05 追加: 縦画面のFOV補正を通常の追従でも確かめる(リサイズが来ない
  // 端末でも効くように。食事・料理の寄り演出は上の分岐で画角を握っているので対象外)。
  if (typeof window.getPortraitFov === 'function') {
    const wantFov = window.getPortraitFov(ISLAND_CAMERA_BASE_FOV, islandCamera.aspect);
    if (Math.abs(islandCamera.fov - wantFov) > 0.01) {
      islandCamera.fov = wantFov;
      islandCamera.updateProjectionMatrix();
    }
  }
  const camDistanceScale = (typeof window.getCameraDistanceScale === 'function') ? window.getCameraDistanceScale() : 1;
  // 島の小道具や主人公が画面いっぱいに迫りすぎないよう、適度に引いた見下ろし視点にする。
  const targetPos = islandPlayer.position.clone().add(new THREE.Vector3(0, 3.2, 7.2).multiplyScalar(camDistanceScale));
  const lookPos = islandPlayer.position.clone().add(new THREE.Vector3(0, 0.28, 0));
  if (snap) {
    // 島を開いた瞬間は通常構図へ合わせ、釣りの寄りを残さない
    if (typeof (window as any).resetIslandFishingCameraFocus === 'function') {
      (window as any).resetIslandFishingCameraFocus();
    }
    const snapFishingFrame = (typeof (window as any).getIslandFishingCameraFrame === 'function')
      ? (window as any).getIslandFishingCameraFrame(targetPos, lookPos, 0, false)
      : null;
    if (snapFishingFrame) {
      targetPos.set(snapFishingFrame.pos.x, snapFishingFrame.pos.y, snapFishingFrame.pos.z);
      lookPos.set(snapFishingFrame.look.x, snapFishingFrame.look.y, snapFishingFrame.look.z);
    }
    islandCamera.position.copy(targetPos);
    islandCamera.lookAt(lookPos);
    return;
  }
  // 2026/12/17 追加: 釣りで投げたらウキ側へ寄せ、魚が上がったら戻す
  const fishingFrame = (typeof (window as any).getIslandFishingCameraFrame === 'function')
    ? (window as any).getIslandFishingCameraFrame(targetPos, lookPos, camDt, fishingCameraHeld)
    : null;
  if (fishingFrame) {
    targetPos.set(fishingFrame.pos.x, fishingFrame.pos.y, fishingFrame.pos.z);
    lookPos.set(fishingFrame.look.x, fishingFrame.look.y, fishingFrame.look.z);
  }
  islandCamera.position.lerp(targetPos, camLerp(0.1));
  islandCamera.lookAt(lookPos);
}
// 2026/10/26 追加: タイトル画面の背景プレビュー。本編と別の動画を読み込まず、
// 既存の島シーンと主人公モデルを短い往復移動に使う。
let titlePreviewClock = 0;
let titlePreviewLastAt = 0;
function updateTitleIslandPreview(dt: number) {
  const previewNow = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
  const fxNowMs = advanceIslandFxClock(dt);
  if (typeof (window as any).updateIslandGuideFade === 'function') (window as any).updateIslandGuideFade();
  // タイトルへ再入したとき(前回更新から1秒以上空いたとき)は、時計と
  // 主人公の位置・向きを軌道の始点へ初期化する。以前は本編で止まった
  // 場所から軌道上の点へ瞬間移動し、向きも移動量次第で任意になっていた。
  if (!titlePreviewLastAt || previewNow - titlePreviewLastAt > 1000) {
    titlePreviewClock = 0;
    islandPlayer.position.set(0, 0, 5.5); // 軌道 t=0 の点
    // 軌道の速度ベクトル (dx/dt, dz/dt) = (1.5*0.38, 0.76) の向き
    islandPlayer.rotation.y = Math.atan2(1.5 * 0.38, 0.76);
  }
  titlePreviewLastAt = previewNow;
  // 2026/12/26修正(周DD): タイトル背景の島でも住民・ペットと島NPCの
  // 待機を進める。島メニューからタイトルへ戻ると、住民が歩行途中の
  // 姿勢(傾き・手足の振り)やまばたき途中のまま背景で凍っていた
  // (食事・デコ分岐で「歩行途中の姿勢で凍らせない」とそろえた系統)。
  // セーブ置き換え後は住民の同期もここで進み、置き換え前の住民が
  // 背景に残り続けない。判定・配置・向きの決まりは変えない。
  if (typeof window.updateIslandLife === 'function') window.updateIslandLife(dt);
  updateTakeoIdle(dt);
  updateMukimukiIdle(dt);
  if (islandPlayerEatAnimation) {
    updateIslandPlayerEatingAnimation(fxNowMs);
    followIslandCamera();
    return;
  }
  if (islandPlayerCookingAnimation) {
    updateIslandPlayerCookingAnimation(fxNowMs);
    followIslandCamera();
    return;
  }
  titlePreviewClock += dt;
  const t = titlePreviewClock;
  // 2026/11/18 修正: タイトル画面の歩行がベンチ・噴水をすり抜けていた。
  // 楕円軌道から、広場中央の開けたエリア(噴水・ベンチを通らない)の8の字ループに変更。
  // 軌道は x=[-1.5, 1.5], z=[4.5, 6.5] の安全な歩道範囲内のみ。
  const x = Math.sin(t * 0.38) * 1.5;
  const z = 5.5 + Math.sin(t * 0.76) * 1.0;
  // 前位置も軌道上から取る(再入直後の向きが本編の停止位置に引っ張られない)
  const prevT = t - Math.max(dt, 1 / 240);
  const previous = {
    x: Math.sin(prevT * 0.38) * 1.5,
    z: 5.5 + Math.sin(prevT * 0.76) * 1.0,
  };
  islandPlayer.position.set(x, 0, z);
  islandPlayer.rotation.y = Math.atan2(x - previous.x, z - previous.z);
  updateWalkAnimation(islandPlayer, dt, true);
  if (typeof window.updateCharacterPresentation === 'function') window.updateCharacterPresentation(islandPlayer, fxNowMs);
  // 2026/12/06 変更(タイトル作り込み): 主人公に寄る画から、島の全景を見せる
  // キービジュアルの引き画へ。カメラは島の南側・高めに置き、ゆっくり左右へ
  // パンしながら微妙に寄っては引く。島の広さ(拡張段階)に合わせて距離を決める
  // ので、港の船(左奥)や建物、歩く主人公まで1枚の画に入る。
  const islandRadius = (typeof getCurrentIslandRadius === 'function') ? getCurrentIslandRadius() : 11;
  const panX = Math.sin(t * 0.06) * islandRadius * 0.42;
  const dolly = Math.sin(t * 0.045 + 1.2) * 1.6;
  // 島全体(建物・港の船まで)が1枚に入る距離まで引く。半径8.5で約21、13.4で約30。
  const camY = islandRadius * 0.95 + 3.5;
  const camZ = islandRadius * 1.9 + 5.0 + dolly;
  const target = new THREE.Vector3(panX, camY, camZ);
  islandCamera.position.lerp(target, Math.min(1, dt * 1.6));
  islandCamera.lookAt(new THREE.Vector3(panX * 0.3, 0.8, -0.5));
}
// 他のクラシックスクリプトからも島シーンを確実に参照できるよう公開する。
window.updateIslandPlayer = updateIslandPlayer;
(window as any).updateTitleIslandPreview = updateTitleIslandPreview;
window.islandRenderer = islandRenderer;
window.islandScene = islandScene;
window.islandCamera = islandCamera;

/* ---------------------------------------------------------
   漂着オープニング演出 (2026/08/02 追加, 15シート No.4/No.5)
   新規プレイ開始時に、既存の島シーンだけで「嵐の海から浜辺に流れ着く」を演出する。
   新規3Dアセットは使わず、islandCamera/islandHemi/islandSun/islandPlayer/waterの
   演出だけで構成している。
--------------------------------------------------------- */
function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }

/**
 * 現在島マップが表示中の時のみ fn を実行する (2026/08/17 追加).
 * setTimeout のコールバックを島限定にガードするためのラッパー。
 * タイマー起動後に画面が切り替わると（ステージへ出発するなど）ダイアログが
 * 迷路中で発火される事故を防ぐ。
 */
function runIfOnIsland(fn: () => void) {
  const el = document.getElementById('island-overlay')!;
  if (el && el.style.display !== 'none') fn();
}

function checkStage9EndingEvent() {
  const stage10 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 10) : null;
  if (!stage10 || !stage10.unlocked) return;
  if (typeof showDialogueOnce !== 'function' || typeof STORY === 'undefined') return;
  // 2026/12/17 修正(同系統): 既読でも onComplete が呼ばれるため、島を開くたびに
  // ポストクレジットの地鳴りだけが再発していた。会話を見た回だけ進める。
  if (typeof storyFlags !== 'undefined' && storyFlags.seenStage9Ending) {
    // 帰還会話の余韻中に島を離れるとポストクレジットが失われるため、島を開くたび予約し直す
    if (!storyFlags.seenStage9PostCredits) {
      scheduleIslandFxHeldTimeout(() => runIfOnIsland(runStage9PostCredits), 2200);
    }
    return;
  }
  showDialogueOnce('seenStage9Ending', STORY.stage9HomecomingEnding, () => {
    // 2026/08/17 修正(バグ): タイマー発火前にステージへ出発すると迷路内で
    // ダイアログが開いてしまう問題を runIfOnIsland() ガードで防ぐ
    // 余韻2200msも保留中は消費しない(縦持ち中に地鳴り・会話が裏で始まっていた)
    scheduleIslandFxHeldTimeout(() => runIfOnIsland(runStage9PostCredits), 2200);
  });
}

/** checkStage9EndingEvent() から呼ばれるポストクレジット本体。地鳴り演出つき。 */
function runStage9PostCredits() {
  if (typeof triggerFieldRumble === 'function') triggerFieldRumble();
  // 2026/12/12 修正(ユーザー要望): 画面が少し黒くなるフラッシュと、
  // 会話後の「海辺に、見知らぬ祭壇が 姿を現した……」トーストは不要のため外した。
  // 祭壇の出現条件・機能と会話自体は変えていない。
  showDialogueOnce('seenStage9PostCredits', STORY.stage9PostCredits);
}

function playArrivalCutscene() {
  const fadeEl = document.getElementById('opening-fade')!;
  const seaOverlayEl = document.getElementById('opening-sea-overlay')!;
  const uiEls = [
    document.getElementById('island-title'),
    document.getElementById('island-hint'),
    document.getElementById('island-currency'),
    document.getElementById('island-menu-buttons'),
    // 2026/12/25修正(周AT): 漂着演出中も目的地案内とスマホ操作が残っていた
    document.getElementById('island-guide-hint'),
    document.getElementById('mobile-controls'),
    document.getElementById('mobile-action'),
  ].filter(Boolean);

  openingCutscenePlaying = true;
  if (seaOverlayEl) seaOverlayEl.classList.add('active');
  if (typeof SFX !== 'undefined' && typeof SFX.bossAppear === 'function') SFX.bossAppear();

  // 島シーン自体のセットアップは先にやってしまうが、黒画面の裏なのでまだ見えない
  openIslandOverlay();

  // 会話が終わるまでは拠点UI(通貨・メニュー等)を隠しておく
  uiEls.forEach((el: HTMLElement | null) => {
    if (!el) return;
    el.style.transition = 'opacity 1s ease';
    el.style.opacity = '0';
    // 周AT: 見えない島メニューが押せて、演出中にタイトルへ戻る等ができた
    el.style.pointerEvents = 'none';
  });
  // 2026/12/16 修正(モーション点検ループ43島): 明転後にインラインの
  // transition(1秒)と opacity:1 が残り続け、以後ずっと会話中の島UI
  // 非表示/復帰(CSS側は0.2秒)がインライン指定に負けて1秒かかっていた
  // (新規開始のたびに発生)。明転が終わったら両方とも外してCSS本来の
  // 遷移に戻す(1秒の明転・表示条件は不変)。縦持ち中は遷移自体が
  // ゲート裏で終わるため transitionend で外れ、reduced では遷移が
  // 止まって transitionend が来ないため保留タイマーの保険で外す。
  const restoreArrivalUi = () => {
    uiEls.forEach((el: HTMLElement | null) => {
      if (!el) return;
      el.style.opacity = '1';
      el.style.pointerEvents = ''; // 周AT: 明転で操作も戻す
      const clearInline = () => {
        if (el.style.opacity !== '1') return; // 再び隠されていたら触らない
        el.style.opacity = '';
        el.style.transition = '';
      };
      el.addEventListener('transitionend', function onEnd(ev: TransitionEvent) {
        if (ev.propertyName !== 'opacity') return;
        el.removeEventListener('transitionend', onEnd);
        clearInline();
      });
      if (typeof (window as any).scheduleHeldTimeout === 'function') {
        (window as any).scheduleHeldTimeout(clearInline, 1100);
      } else {
        setTimeout(clearInline, 1100);
      }
    });
  };

  // トレーナーを波打ちぎわ寄りに、うつぶせ風の姿勢で配置
  islandPlayer.position.set(0, 0.22, 11.2);
  islandPlayer.rotation.y = Math.PI;
  islandPlayer.rotation.x = Math.PI / 2.2; // 簡易的な「倒れている」表現
  islandPlayer.rotation.z = 0.12;
  // 2026/10/30 修正: 古い0.42直書きを廃止し、config.ts の定数 PLAYER_ISLAND_SCALE を使用
  const introScale = typeof PLAYER_ISLAND_SCALE !== 'undefined' ? PLAYER_ISLAND_SCALE : (window.PLAYER_ISLAND_SCALE ?? 0.62);
  islandPlayer.scale.set(introScale, introScale, introScale);
  islandPlayer.userData.baseScale = introScale;
  if (islandPlayer.userData.characterPresentation) {
    if (!islandPlayer.userData.characterPresentation.baseScale) {
      islandPlayer.userData.characterPresentation.baseScale = new THREE.Vector3();
    }
    islandPlayer.userData.characterPresentation.baseScale.set(introScale, introScale, introScale);
  }

  // 嵐直後を思わせる、暗く青みがかった照明から開始
  // 2026/09/28 修正: 「島がまぶしい」対策でislandHemi/islandSunの既定値(island-scene.ts)を
  // 落としたのに合わせて、この演出の「晴れ」到達点(CLEAR_*)も同じ値に変更。
  // 2026/09/30 修正: island-scene.tsのトーンマッピング廃止(書いた色がそのまま出る出力)に合わせ、
  // CLEAR_*をisland-scene.tsの既定値と揃え直した。嵐側(STORM_*)も、以前はガンマで持ち上がって
  // 見えていた分を補うため少し強めにしてある(でないと出だしが真っ暗に近くなる)。
  // 2026/12/03 修正: 12/02に島の光を「暖かい午後」へ変えた(island-scene.ts)のに、ここの晴れ到達点が
  // 旧値(青い空・灰青の地面光・0.75/0.5)のままだった。演出が終わると光はここで止まるので、
  // 開幕のあとだけ島が青白く見えてしまう。到達点はisland-scene.tsの既定値と必ず揃えること
  // (test_suite.jsが空以外の強さ・地面色・太陽強さの一致を検査している)。
  const STORM_HEMI_SKY = new THREE.Color(0x223244);
  const STORM_HEMI_GND = new THREE.Color(0x0f1620);
  const CLEAR_HEMI_SKY = new THREE.Color(0xffe3b3);
  const CLEAR_HEMI_GND = new THREE.Color(0x9a7a5a);
  const STORM_SUN_COL  = new THREE.Color(0x3a4a66);
  const CLEAR_SUN_COL  = new THREE.Color(0xffd9a0);
  const STORM_HEMI_I = 0.6, CLEAR_HEMI_I = 0.78;
  const STORM_SUN_I  = 0.2, CLEAR_SUN_I  = 0.48;
  // 空(islandScene.background)も嵐の暗さに合わせておき、下のframe()内で一緒に晴れさせる
  const STORM_BG = STORM_HEMI_SKY;
  const WATER_BASE_COL = new THREE.Color(0x3fa8e0);
  const WATER_WASH_COL = new THREE.Color(0x5aa9e6);

  islandHemi.color.copy(STORM_HEMI_SKY);
  islandHemi.groundColor.copy(STORM_HEMI_GND);
  islandHemi.intensity = STORM_HEMI_I;
  islandSun.color.copy(STORM_SUN_COL);
  islandSun.intensity = STORM_SUN_I;
  if (islandScene.background) (islandScene.background as any).copy(STORM_BG);
  // 12/02に足した薄いフォグ(暖色)が、嵐の暗い空の中で浮かないよう、空と同じ色から始める
  if (islandScene.fog) (islandScene.fog as any).color.copy(STORM_BG);

  // カメラは海側の少し高い位置から開始し、砂浜のトレーナーへゆっくり寄っていく
  const CAM_START = new THREE.Vector3(0, 5.6, 15.2);
  const CAM_END   = new THREE.Vector3(0, 2.3, 8.6);
  const LOOK_START = new THREE.Vector3(0, 0.2, 1.8);
  const LOOK_END   = new THREE.Vector3(0, 0.6, 6.1);
  islandCamera.position.copy(CAM_START);
  islandCamera.lookAt(LOOK_START);

  const PAN_MS   = 3600; // カメラが寄り切るまでの時間
  const CLEAR_MS = 2200; // 照明が晴れていく時間(パン後半に重ねる)
  // 2026/12/16 修正(モーション点検ループ16): 経過は実時間でなくrAFの
  // dt積算(縦持ち中は0・タブ復帰は100msまで)。以前は縦持ち・タブ非表示の
  // 間にパン3600msが消費され、戻った瞬間に起き上がり完了へ跳んでいた。
  // カメラの経路・演出長は不変。
  let arrivalElapsedMs = 0;
  let arrivalLastAt = 0;
  // rAF が時刻引数を渡さない環境(jsdom等のスタブ setTimeout(fn,16))では
  // now が undefined になり経過が0のまま演出が終わらない。数値でない時刻を
  // 一度でも受けたら、その演出中は Date.now() の時計に固定する
  // (rAF時刻と混ぜない)。実ブラウザは必ず時刻を渡すため挙動・長さは不変。
  let arrivalUseFallbackClock = false;
  const lookNow = new THREE.Vector3();

  function frame(now: number) {
    if (!openingCutscenePlaying) return; // 万一途中でスキップされた場合の保険
    if (typeof now !== 'number' || !Number.isFinite(now)) arrivalUseFallbackClock = true;
    if (arrivalUseFallbackClock) now = Date.now();
    if (arrivalLastAt) {
      arrivalElapsedMs += (window as any).isPortraitOrientationBlocked?.()
        ? 0 : Math.min(100, Math.max(0, now - arrivalLastAt));
    }
    arrivalLastAt = now;
    const elapsed = arrivalElapsedMs;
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
      // 空も光と一緒に晴れさせる(2026/09/28 追加。以前はislandScene.background自体が
      // 未設定で、空にあたる部分がキャンバスの透過を通してページの背景色に抜けていた)
      if (islandScene.background) (islandScene.background as any).copy(STORM_BG).lerp(CLEAR_HEMI_SKY, ct);
      if (islandScene.fog) (islandScene.fog as any).color.copy(STORM_BG).lerp(CLEAR_HEMI_SKY, ct);
    }

    // ひとつ前のフレームから少しだけ揺れて、流れ着いた感じを強める
    const drift = Math.sin(elapsed * 0.0038) * 0.12;
    const seaT = Math.min(1, panT * 0.9);
    const washT = Math.max(0, Math.min(1, (panT - 0.72) / 0.28));
    const washLift = (1 - Math.cos(Math.PI * washT)) * 0.22;
    // 終盤10%で揺れを0へ寄せる。寄せないと終了フレームの
    // islandCamera.position.copy(CAM_END) で横へ約0.038跳んでいた
    // (水面の終盤寄せと同じ区間・包絡。揺れの最大値と経路は不変)
    const swayEndRaw = Math.max(0, Math.min(1, (panT - 0.9) / 0.1));
    const swayEndEased = swayEndRaw * swayEndRaw * (3 - 2 * swayEndRaw);
    const cameraSway = (Math.sin(elapsed * 0.0045) * 0.14 * (1 - washT) + Math.sin(elapsed * 0.0014) * 0.04 * washT)
      * (1 - swayEndEased);

    islandPlayer.position.x = lerp(0, drift, seaT) + Math.sin(elapsed * 0.006) * 0.02 * (1 - washT);
    islandPlayer.position.z = lerp(11.2, 6.4, seaT) - washLift * 0.9;
    // 終盤で倒れた姿勢から起き上がる(終了瞬間に立ち姿勢へ跳ばない)
    const riseT = Math.min(1, Math.max(0, (panT - 0.78) / 0.22));
    const riseEased = riseT * riseT * (3 - 2 * riseT);
    islandPlayer.position.y = (0.22 + Math.sin(elapsed * 0.0044) * 0.08 + washLift * 0.08) * (1 - riseEased);
    islandPlayer.rotation.x = (Math.PI / 2.2) * (1 - riseEased);
    islandPlayer.rotation.z = (lerp(0.12, 0.02, seaT) + washLift * 0.12) * (1 - riseEased);
    islandPlayer.rotation.y = Math.PI + drift * 0.55 + Math.sin(elapsed * 0.002) * 0.03 * (1 - washT);
    // 水面の色・高さ・不透明度は二値切替にせず washT で補間し、終盤10%で
    // 基準値(高さ-0.08・不透明度0.92・通常色)へ寄せ切る。終了時のリセットで跳ばない。
    const washEased = washT * washT * (3 - 2 * washT);
    const waterEndT = Math.max(0, Math.min(1, (panT - 0.9) / 0.1));
    const waterEndEased = waterEndT * waterEndT * (3 - 2 * waterEndT);
    water.position.y = lerp(-0.08 + Math.sin(elapsed * 0.0022) * 0.04, -0.08, waterEndEased);
    water.material.opacity = lerp(
      0.72 + Math.sin(elapsed * 0.0018) * 0.08 + washLift * 0.12, 0.92, waterEndEased);
    water.material.color.copy(WATER_BASE_COL)
      .lerp(WATER_WASH_COL, washEased * (1 - waterEndEased));

    const baseCameraPos = new THREE.Vector3();
    baseCameraPos.lerpVectors(CAM_START, CAM_END, eased);
    baseCameraPos.x += cameraSway;
    baseCameraPos.y += Math.sin(elapsed * 0.0017) * 0.008 * (1 - swayEndEased);
    islandCamera.position.copy(baseCameraPos);

    if (panT < 1) {
      requestAnimationFrame(frame);
    } else {
      // トレーナーを起こして通常の待機ポーズに戻す
      islandPlayer.rotation.x = 0;
      islandPlayer.rotation.z = 0;
      water.position.y = -0.08; // 漂着演出で変えた水面を基準へ戻す
      water.material.opacity = 0.92;
      water.material.color.setHex(0x3fa8e0);
      // 起き上がったその場から始める(出現地点へ瞬間移動しない)。
      // 障害物と重なっている場合だけ出現地点へ寄せる。
      islandPlayer.position.y = getIslandGroundHeightAt(islandPlayer.position.x, islandPlayer.position.z);
      if (collidesWithIslandObstacles(islandPlayer.position.x, islandPlayer.position.z)) {
        placeIslandPlayerAtSpawn();
      }
      // 2026/10/30 修正: 古い0.42直書きを廃止し、config.ts の定数 PLAYER_ISLAND_SCALE を使用
      const endIntroScale = typeof PLAYER_ISLAND_SCALE !== 'undefined' ? PLAYER_ISLAND_SCALE : (window.PLAYER_ISLAND_SCALE ?? 0.62);
      islandPlayer.scale.set(endIntroScale, endIntroScale, endIntroScale);
      islandPlayer.userData.baseScale = endIntroScale;
      if (islandPlayer.userData.characterPresentation) {
        if (!islandPlayer.userData.characterPresentation.baseScale) {
          islandPlayer.userData.characterPresentation.baseScale = new THREE.Vector3();
        }
        islandPlayer.userData.characterPresentation.baseScale.set(endIntroScale, endIntroScale, endIntroScale);
      }
      islandCamera.position.copy(CAM_END);

      openingCutscenePlaying = false; // ここから先は通常のカメラ追従・移動入力を許可
      if (seaOverlayEl) seaOverlayEl.classList.remove('active');

      if (typeof showDialogue === 'function' && typeof STORY !== 'undefined' && STORY.opening) {
        showDialogue(STORY.opening, restoreArrivalUi);
      } else {
        restoreArrivalUi();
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
      startOpeningFade(fadeEl, true); // ここで1.4sかけて滑らかにフェードアウト(縦持ち中は開始を保留)
    });
  }
  // 黒画面の待ち300msも縦持ち・タブ非表示中は消費しない(長さは不変)
  if (typeof (window as any).scheduleHeldTimeout === 'function') {
    (window as any).scheduleHeldTimeout(() => requestAnimationFrame(frame), 300);
  } else {
    setTimeout(() => requestAnimationFrame(frame), 300);
  }
}
window.playArrivalCutscene = playArrivalCutscene;

/**
 * ステージ選択画面で「出発する」を押した後に挟む、港から船で少し沖へ出る短い演出
 * (2026/08/17 追加、たくあんたくの提案。2026/09/10 追加: 乗船モーションを追加)。
 * ステージへ行くたびに毎回見る演出になるため、周回のテンポを崩さないよう合計4.2秒前後
 * (乗船0.7秒+カメラ演出2.7秒+暗転0.6秒×2)に収めている。
 * まず桟橋に立っているプレイヤーが船に乗り込む短いモーションを挟み(この間カメラは
 * 動かさず、乗り込む様子をそのまま見せる)、乗船が終わってから初めてカメラが船へ寄り
 * つつ沖を見せるパンを始める。パン中はプレイヤーも船と同じだけ動かして甲板に立ったまま
 * 一緒に沖へ進んでいるように見せ、そこで暗転してその裏でステージ本編のセットアップ
 * (setupFn)を呼んでからフェードインする。
 * 2026/12/05 追加(FTUEフォローアップ): 初回は従来どおり最後まで見せるが、2回目以降は
 * タップ/決定操作でスキップできるようにした(storyFlags.departureCutsceneSeenで判定し、
 * 右下に小さな案内を出す)。演出の中身自体は変えていない。
 * @param {function} setupFn - 暗転後に呼び出す、遷移先ステージのセットアップ関数
 */
function playDepartureCutscene(setupFn: () => void, destStageNo?: number | null) {
  // 2026/12/09 追加(会話選択肢の拡大): 各ステージへの初回出発時は、桜餅の
  // 見送りを先に流す(演出本体はそのあと)。2026/12/10 変更(実機指摘): 返事の選択肢は
  // 流れを止めるだけなので外し、セリフだけにした
  if (destStageNo && destStageNo > 2 && typeof storyFlags !== 'undefined' && typeof showDialogue === 'function'
    && !storyFlags[`sendoff_stage${destStageNo}`]) {
    // 2026/12/19 修正(厳し目評価): 見送りを見終わる前に既読化すると、会話中に
    // 再読み込みしたときに見送りが消えてしまう。既読化は会話完了後に行う。
    showDialogue([
      { name: '桜餅', text: '行ってらっしゃい！ 気をつけてね。無事に帰ってきてね。' },
    ], () => {
      storyFlags[`sendoff_stage${destStageNo}`] = true;
      if (typeof saveGame === 'function') saveGame(false);
      playDepartureCutscene(setupFn, destStageNo);
    });
    return;
  }
  const fadeEl = document.getElementById('opening-fade')!;
  const boat = (islandPort && islandPort.userData) ? islandPort.userData.boat : null;

  closeStageSelectScreen();
  islandOverlayEl.style.display = 'flex'; // 島シーン(港・船)を裏で見せる。以後はanimate()側が描画を再開する
  resizeIslandCanvas();

  // 通常の移動入力・カメラ追従を止める(漂着オープニング演出と同じロック変数を共用)
  openingCutscenePlaying = true;

  // --- スキップ対応 (2026/12/05 追加・FTUEフォローアップ) -------------------
  // 初回は最後まで見せ、2回目以降はタップ/決定操作で暗転まで飛ばせる。
  // 見たかどうかは storyFlags.departureCutsceneSeen(セーブ対象)で判定し、
  // この関数に入った時点で「見た」扱いにしてフラグを立てる。
  const skipHintEl = document.getElementById('departure-skip-hint');
  const canSkipDeparture = (typeof storyFlags !== 'undefined' && !!storyFlags.departureCutsceneSeen);
  if (typeof storyFlags !== 'undefined' && !storyFlags.departureCutsceneSeen) {
    storyFlags.departureCutsceneSeen = true;
  }
  let skipRequested = false;
  let panFinished = false; // パン完了後の暗転フェーズに入ったらスキップは受け付けない(残り約0.7秒)
  let departureFinished = false;

  // 演出の締め処理(船・プレイヤーの復元→セットアップ→フェードイン)。
  // 通常フロー(パン完了後の暗転タイマー)とスキップの両方から呼ばれるため、
  // departureFinished で一度だけに制限する。
  function finishDeparture() {
    if (departureFinished) return;
    departureFinished = true;
    window.removeEventListener('pointerdown', onSkipPointerDown);
    window.removeEventListener('keydown', onSkipKeyDown);
    if (skipHintEl) skipHintEl.style.display = 'none';
    // 船を元の位置へ戻す(暗転中で見えないタイミングで戻すので違和感が出ない)
    if (boat) { boat.position.x = boatOriginalX; boat.position.z = boatOriginalZ; boat.position.y = boatOriginalY ?? 0; boat.rotation.z = 0; }
    // プレイヤーも乗船前の位置へ戻しておく(島に戻る際は別途スポーン地点へ再配置されるが、
    // 万一そこを通らない経路があっても桟橋の外に置き去りにならないようにする保険)
    islandPlayer.position.copy(playerBoardStart);
    islandPlayer.rotation.y = playerBoardStartRotY;

    if (typeof window.consumeActiveMeal === 'function') window.consumeActiveMeal();
    // 2026/12/10 修正(島オーバーレイ残留の根治): セットアップ関数が例外を投げると
    // closeIslandOverlay() に到達せず、島オーバーレイが表示されたまま残り、
    // メインループが島分岐を取り続けてフィールド更新が止まっていた
    // (e2eの「島オーバーレイ残留でフィールド更新が止まる」の正体)。
    // セットアップに失敗したら島へ戻して通常操作を再開し、再出発できるようにする。
    try {
      setupFn();
    } catch (err) {
      console.error('ステージのセットアップに失敗しました', err);
      openingCutscenePlaying = false; // 通常の移動入力・カメラ追従を再開
      if (fadeEl) {
        fadeEl.style.transition = 'none';
        fadeEl.classList.remove('hidden');
        void fadeEl.offsetHeight;
        fadeEl.style.transition = `opacity ${FADE_MS}ms ease`;
        startOpeningFade(fadeEl, true); // 暗転を解いて島を見せる(縦持ち中は開始を保留)
      }
      openIslandOverlay();
      showToast('ステージへ行けなかった……島に戻ったよ');
      return;
    }
    closeIslandOverlay();
    openingCutscenePlaying = false; // 通常の移動入力・カメラ追従を再開

    // 2026/12/07 追加(ロード画面の見直し): セットアップが終わったら、行き先名と
    // そのステージの種族に合う豆知識つきのロード画面を見せてからステージへ入る。
    // 暗転(fadeEl)はロード画面を覆っているので、先にロード画面を出してから
    // 暗転を解くと、黒→ロード画面→ステージの順で滑らかに切り替わる。
    // ロード画面の表示中はフィールドの時間が止まるため、入力は競合しない。
    if (typeof (window as any).showTransitionLoading === 'function'
      && typeof (window as any).hideTransitionLoading === 'function'
      && typeof destStageNo === 'number') {
      const destInfo = (typeof (window as any).getStageLoadingInfo === 'function')
        ? (window as any).getStageLoadingInfo(destStageNo) : null;
      (window as any).showTransitionLoading('stage', {
        title: `${destInfo ? destInfo.name : '？？？'}へ移動中……`,
        tipContext: { kind: 'stage', species: destInfo ? destInfo.species : [] },
      });
      (window as any).hideTransitionLoading();
    }

    if (fadeEl) {
      fadeEl.style.transition = 'none';
      fadeEl.classList.remove('hidden');
      void fadeEl.offsetHeight;
      fadeEl.style.transition = `opacity ${FADE_MS}ms ease`;
      startOpeningFade(fadeEl, true); // フェードアウトして新しいステージを見せる(縦持ち中は開始を保留)
    }
  }

  function requestSkipDeparture() {
    if (!canSkipDeparture || skipRequested || panFinished || departureFinished) return;
    skipRequested = true;
    if (skipHintEl) skipHintEl.style.display = 'none';
    // 通常の暗転(FADE_MS)より速い専用の速さで黒くして、すぐ締め処理へ進む
    if (fadeEl) {
      fadeEl.style.display = 'block';
      fadeEl.style.transition = 'none';
      fadeEl.classList.add('hidden'); // 透明な状態から確実に開始する
      void fadeEl.offsetHeight; // 強制リフロー
      fadeEl.style.transition = 'opacity 250ms ease';
      startOpeningFade(fadeEl, false); // 黒くフェードイン(縦持ち中は開始を保留)
    }
    // 縦持ち・タブ非表示中は暗転待ちを消費しない(280msは不変)
    if (typeof (window as any).scheduleHeldTimeout === 'function') {
      (window as any).scheduleHeldTimeout(finishDeparture, 280);
    } else {
      setTimeout(finishDeparture, 280);
    }
  }
  function onSkipPointerDown() { requestSkipDeparture(); }
  function onSkipKeyDown(e: KeyboardEvent) {
    const k = (e.key || '').toLowerCase();
    if (k === 'z' || k === 'enter' || k === ' ') requestSkipDeparture();
  }
  if (canSkipDeparture) {
    if (skipHintEl) {
      skipHintEl.textContent = (typeof isCoarsePointerDevice === 'function' && isCoarsePointerDevice())
        ? 'タップでスキップ'
        : 'クリック / Z・Enter・Space でスキップ';
      skipHintEl.style.display = 'block';
    }
    window.addEventListener('pointerdown', onSkipPointerDown);
    window.addEventListener('keydown', onSkipKeyDown);
  }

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
  const boatOriginalY = boat ? boat.position.y : null;
  // 2026/12/15 修正(モーション点検): パン開始時点の船Y・傾きを基準にする。
  // 以前は boat.position.y = bobOffset と基準なしで代入していたため、
  // 待機揺れの途中位置から 0 付近へ跳んでいた。主人公側も同じ基準で動かす。
  let boatPanBaseY = boat ? boat.position.y : 0;
  let boatPanBaseRotZ = boat ? boat.rotation.z : 0;
  let playerPanBaseY = 0; // boardTarget 確定後に代入する
  const boatTargetWorld = new THREE.Vector3(); // 出航中の船の目標位置(ワールド座標)の作業用

  // --- 乗船モーション(桟橋 → 船の甲板) ---------------------------------
  // 呼び出し時点でプレイヤーは港の近く(dist<=2.2)に立って港の方を向いているので、
  // そこから船の甲板の上、桟橋寄りの位置まで少し歩かせてから船を出す。
  const BOARD_MS = 1100; // 桟橋から船に乗り込むまでの時間(桟橋を歩いて船まで行く様子が見えるように)
  const playerBoardStart = islandPlayer.position.clone();
  const playerBoardStartRotY = islandPlayer.rotation.y;
  // 船の甲板上面のワールド座標 (deck height: 0.34 + 0.05 = 0.39)
  const deckHeight = 0.39;
  // 2026/10/08 修正: マスト(甲板中央の少し桟橋寄り)がプレイヤーの身体と重なって「頭からマストが生えて」
  // 見えていたので、立ち位置をマストの手前(桟橋寄り=とも側)へ少しずらす。
  const BOARD_STAND_OFFSET = 0.55;
  const boardTarget = new THREE.Vector3(
    boatWorldPos.x - outX * BOARD_STAND_OFFSET,
    boatWorldPos.y + deckHeight,
    boatWorldPos.z - outZ * BOARD_STAND_OFFSET
  );
  playerPanBaseY = boardTarget.y;
  const sailDirectionAngleRaw = Math.atan2(outX, outZ);
  // 開始角に近い等価角へ寄せないと、累積した開始角との差で何回転も回る
  let sailRotDiff = sailDirectionAngleRaw - playerBoardStartRotY;
  while (sailRotDiff < -Math.PI) sailRotDiff += Math.PI * 2;
  while (sailRotDiff > Math.PI) sailRotDiff -= Math.PI * 2;
  const sailDirectionAngle = playerBoardStartRotY + sailRotDiff;
  const boardAngle = Math.atan2(
    boardTarget.x - playerBoardStart.x, boardTarget.z - playerBoardStart.z
  );
  let boardRotDiff = boardAngle - playerBoardStartRotY;
  while (boardRotDiff < -Math.PI) boardRotDiff += Math.PI * 2;
  while (boardRotDiff > Math.PI) boardRotDiff -= Math.PI * 2;

  // 桟橋と船の両方が見える横からのアングルへパン
  const BOARD_CAM_START = islandCamera.position.clone();
  const perpX = -outZ, perpZ = outX; // 沖方向(out)を90°回した、真横から見る向き
  const boardMidpoint = new THREE.Vector3().lerpVectors(playerBoardStart, boardTarget, 0.5);
  const BOARD_CAM_END = boatWorldPos.clone().add(new THREE.Vector3(perpX * 3.0 + outX * 0.4, 2.1, perpZ * 3.0 + outZ * 0.4));
  const BOARD_LOOK_START = playerBoardStart.clone().add(new THREE.Vector3(0, 0.6, 0));
  const BOARD_LOOK_END = boardMidpoint.clone().add(new THREE.Vector3(0, 0.5, 0));
  const boardLookNow = new THREE.Vector3();

  const PAN_MS  = 2700; // カメラが船に寄って沖を見せるまでの時間
  const FADE_MS = 600;  // 暗転にかける時間(行き/戻りそれぞれ)
  const lookNow = new THREE.Vector3();

  let boardPrevAt = 0;
  // 2026/12/16 修正(モーション点検ループ16): 乗船・パンの経過は実時間で
  // なくrAFのdt積算(縦持ち中は0・タブ復帰は100msまで)。以前は縦持ち・
  // タブ非表示の間に乗船1100ms/パン2700msが消費され、戻った瞬間に
  // 甲板・沖の位置へ跳んでいた。カメラ経路・演出長・スキップ条件は不変。
  let boardElapsedMs = 0;
  let panElapsedMs = 0;
  let panPrevAt = 0;
  // 漂着と同じく、rAF が時刻引数を渡さない環境では Date.now() の時計に
  // 固定する(乗船・パンで時計を混ぜない)。実ブラウザでは不変。
  let departureUseFallbackClock = false;
  const departureNow = (now: number): number => {
    if (typeof now !== 'number' || !Number.isFinite(now)) departureUseFallbackClock = true;
    return departureUseFallbackClock ? Date.now() : now;
  };
  const departureFrameDtMs = (now: number, prevAt: number): number => prevAt > 0
    ? ((typeof window !== 'undefined' && (window as any).isPortraitOrientationBlocked?.())
      ? 0 : Math.min(100, Math.max(0, now - prevAt)))
    : 0;
  function boardFrame(now: number) {
    if (!openingCutscenePlaying || skipRequested) return; // スキップ時は締め処理(finishDeparture)側に任せる
    now = departureNow(now);
    const boardFrameDtMs = departureFrameDtMs(now, boardPrevAt);
    boardElapsedMs += boardFrameDtMs;
    const boardDt = boardPrevAt > 0 ? Math.min(0.05, Math.max(0, boardFrameDtMs / 1000)) : 0.016;
    boardPrevAt = now;
    const elapsed = boardElapsedMs;
    const t = Math.min(1, elapsed / BOARD_MS);
    const eased = 1 - Math.pow(1 - t, 2); // ease-out

    // 桟橋と船が両方フレームに入る専用アングルへ軽くパンしながら、
    // 桟橋を歩いて船に乗り込む様子をはっきり見せる。
    islandCamera.position.lerpVectors(BOARD_CAM_START, BOARD_CAM_END, eased);
    boardLookNow.lerpVectors(BOARD_LOOK_START, BOARD_LOOK_END, eased);
    islandCamera.lookAt(boardLookNow);

    islandPlayer.position.x = lerp(playerBoardStart.x, boardTarget.x, eased);
    islandPlayer.position.z = lerp(playerBoardStart.z, boardTarget.z, eased);
    // 歩いている感じを出す小刻みな上下動(乗り込み終わりで自然に甲板へ着地)
    islandPlayer.position.y = lerp(playerBoardStart.y, boardTarget.y, eased)
      + Math.abs(Math.sin(t * Math.PI * 4)) * 0.05 * (1 - t);
    // 乗り込み中は進行方向へ回転、乗り込み完了間際に沖の出港方向へ身体を向ける
    islandPlayer.rotation.y = lerp(playerBoardStartRotY + boardRotDiff * eased, sailDirectionAngle, t * t);
    updateWalkAnimation(islandPlayer, boardDt, t < 1); // 凍った姿勢のまま滑らせない(実dtで足運びが端末に依らない)
    if (typeof window.updateCharacterPresentation === 'function') window.updateCharacterPresentation(islandPlayer, tBoard0 + elapsed); // 共通表示も仮想経過で進める

    if (t < 1) {
      requestAnimationFrame(boardFrame);
    } else {
      // 乗船が終わったところで、沖へのパン・出航演出を開始
      islandPlayer.position.copy(boardTarget);
      islandPlayer.rotation.y = sailDirectionAngle;
      // パン開始時の船Y・傾きを基準に取る(主人公は甲板位置との差を保ったまま同じ揺れを受ける)
      if (boat) {
        boatPanBaseY = boat.position.y;
        boatPanBaseRotZ = boat.rotation.z;
        const boatNowWorld = new THREE.Vector3();
        boat.getWorldPosition(boatNowWorld);
        playerPanBaseY = boardTarget.y + (boatNowWorld.y - boatWorldPos.y);
        islandPlayer.position.y = playerPanBaseY;
      }
      CAM_START.copy(islandCamera.position);
      t0 = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
      panElapsedMs = 0;
      panPrevAt = 0;
      requestAnimationFrame(frame);
    }
  }
  const tBoard0 = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
  let t0 = 0; // frame() 側のパン演出の開始時刻。乗船完了時にセットする

  function frame(now: number) {
    if (!openingCutscenePlaying || skipRequested) return; // スキップ時は締め処理(finishDeparture)側に任せる
    now = departureNow(now);
    panElapsedMs += departureFrameDtMs(now, panPrevAt);
    panPrevAt = now;
    const elapsed = panElapsedMs;
    const panT  = Math.min(1, elapsed / PAN_MS);
    const eased = 1 - Math.pow(1 - panT, 2); // ease-out

    islandCamera.position.lerpVectors(CAM_START, CAM_END, eased);
    lookNow.lerpVectors(LOOK_START, LOOK_END, eased);
    islandCamera.lookAt(lookNow);

    // 船も少しずつ沖へ滑り出していく
    // 2026/10/08 修正(船問題の根本原因): boat は islandPort(Y回転している)の子なので、
    // boat.position はポートのローカル座標。そこへワールドの沖方向ベクトル(outX/outZ)を
    // そのまま足していたため、ポートの回転ぶんだけ船とプレイヤーの進む向きがずれ、
    // 出航の途中からプレイヤーが船の外(海の上)に取り残されていた。
    // 船の目標位置は先にワールド座標で決め、parent.worldToLocal でローカルへ変換して反映する。
    const SAIL_DIST = 6.4;
    const bobOffset = Math.sin(elapsed * 0.006) * 0.05;
    if (boat) {
      boatTargetWorld.set(
        boatWorldPos.x + outX * eased * SAIL_DIST,
        0,
        boatWorldPos.z + outZ * eased * SAIL_DIST
      );
      if (boat.parent) {
        boat.parent.updateWorldMatrix(true, false);
        boat.parent.worldToLocal(boatTargetWorld);
      }
      boat.position.x = boatTargetWorld.x;
      boat.position.z = boatTargetWorld.z;
      boat.position.y = boatPanBaseY + bobOffset;
      // 待機揺れで付いていた傾きは、パンに合わせて滑らかに水平へ戻す
      boat.rotation.z = boatPanBaseRotZ * (1 - eased);
    }
    // プレイヤーは乗船時に立った甲板の位置関係を保ったまま、船と同じだけ沖へ動かす
    islandPlayer.position.x = boardTarget.x + outX * eased * SAIL_DIST;
    islandPlayer.position.z = boardTarget.z + outZ * eased * SAIL_DIST;
    islandPlayer.position.y = playerPanBaseY + bobOffset;
    islandPlayer.rotation.y = sailDirectionAngle;

    if (panT < 1) {
      requestAnimationFrame(frame);
      return;
    }

    panFinished = true; // ここから先は暗転フェーズ。スキップは受け付けず通常フローで締める

    // 暗転(通常のCSS既定(1.4s)より速い、この演出専用の速さに上書きする)
    if (fadeEl) {
      fadeEl.style.display = 'block';
      fadeEl.style.transition = 'none';
      fadeEl.classList.add('hidden'); // 透明な状態から確実に開始する
      void fadeEl.offsetHeight; // 強制リフロー
      fadeEl.style.transition = `opacity ${FADE_MS}ms ease`;
      startOpeningFade(fadeEl, false); // 黒くフェードイン(縦持ち中は開始を保留)
    }

    // 縦持ち・タブ非表示中は暗転待ちを消費しない(FADE_MS+60は不変)
    if (typeof (window as any).scheduleHeldTimeout === 'function') {
      (window as any).scheduleHeldTimeout(finishDeparture, FADE_MS + 60);
    } else {
      setTimeout(finishDeparture, FADE_MS + 60);
    }
  }

  requestAnimationFrame(boardFrame);
}
window.playDepartureCutscene = playDepartureCutscene;

/* ---------------------------------------------------------
   島オーバーレイの開閉
--------------------------------------------------------- */
let islandOverlayOpen = true;

const islandOverlayEl = document.getElementById('island-overlay')!;
const hudEl           = document.getElementById('hud')!;
const partyPanelEl    = document.getElementById('party-panel')!;

/* ---------------------------------------------------------
   #party-panel の折りたたみ (2026/08/12 追加)
   探索中、常に全開のパーティカード列がフィールドの視界を塞いでいたとの指摘を受け、
   見出しタップで開閉できるようにした。タッチ端末(スマホ・タブレット)では
   初期状態を折りたたみにして、最初から視界の邪魔にならないようにする。
   PC(マウス操作)では従来通り最初から展開した状態にする。
--------------------------------------------------------- */
const partyPanelHeaderEl = document.getElementById('party-panel-header')!;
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
   2026/08/01以降: 壁時計での自動回復・島にもどるだけでの胃袋の全回復は廃止。
   胃袋の回復は食べ物で行う(下記 regenStamina は現在は no-op)。
   なお HP・MP は 2026/12/09 から島に戻ると全回復する(openIslandOverlay)。
   探索中のHP・MP回復は、いやしのいずみ・戦闘中の回復技・回復アイテムで行う。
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
function consumeStamina(amount: number) {
  stamina = Math.max(0, stamina - amount);
  updateStaminaUI();
}

/** スタミナ表示を更新する (フィールドHUD・島画面の両方) */
function updateStaminaUI() {
  const text = `${stamina}/${MAX_STAMINA}`;
  const fieldEl  = document.getElementById('stamina-count')!;
  const islandEl = document.getElementById('stamina-count-island')!;
  if (fieldEl)  fieldEl.textContent  = text;
  if (islandEl) islandEl.textContent = text;
  const badge = document.getElementById('stamina-badge')!;
  // 2026/12/03 修正(小バグS6): low(赤)のしきい値を ≤3 から ≤1 にする。
  // MAX_STAMINA が 3 なので、以前は常に赤だった。
  if (badge) badge.classList.toggle('low', stamina <= 1);
}
updateStaminaUI();

// 他のファイルからも参照できるよう公開
window.regenStamina        = regenStamina;
window.consumeStamina      = consumeStamina;

let sakuraWelcomeWatchId: ReturnType<typeof setTimeout> | null = null;

function openIslandOverlay() {
  // 2026/12/18 追加(冷蔵庫仕様): カビ感染は「島の外から戻った」ときだけ1回。
  // 島にいる間の開き直し・起動直後の初回表示では広げない(二重発火・リロード稼ぎ防止)。
  const wasIslandOpenBeforeReturn = islandOverlayOpen;
  // 2026/12/17 修正(夜間点検): ステージ選択を開いた時点で港の回答済みにする
  // 変更(PR #602)で、ステージから島へ戻っても港の出発確認が出なくなっていた。
  // 島へ戻るたびに回答済みを解き、港でまたたずねられるようにする
  // (同じ滞在中にステージ選択を閉じたときの再表示防止は維持される)。
  portPromptAnswered = false;
  // 2026/12/10 追加(設定の効き点検): 島へ戻るたびに通貨・胃袋の表示を実数へ合わせ直す。
  // 付与側で表示更新を漏らした経路があっても、島の表示が古いまま残らないようにする。
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  updateStaminaUI();
  // 2026/12/03 追加(dk): 夜の街灯・ホタル・夜の釣り場マーカーを置く(初回だけ。中で一度きりにする)。
  if (typeof window.mountIslandStreetlights === 'function') window.mountIslandStreetlights();
  if (typeof window.mountIslandFireflies === 'function') window.mountIslandFireflies();
  if (typeof window.mountNightFishingSpot === 'function') window.mountNightFishingSpot();
  // 食べ物由来の総攻撃属性はステージ中だけ有効。島へ戻ったら次のステージ用に消去する。
  if (typeof window.resetActiveBattleNutrient === 'function') window.resetActiveBattleNutrient();
  // 2026/08/17 追加(バグ対策): 島に戻る=ステージ探索の場面が終わるタイミングなので、
  // ここでも世代を進めておく。ステージ内でsetTimeout()予約されたストーリー演出が
  // 島に戻った後に誤発火するのを防ぐ (story.js の scopedStoryTimeout() を参照)。
  if (typeof mazeSceneGeneration === 'number') { mazeSceneGeneration++; window.mazeSceneGeneration = mazeSceneGeneration; }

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

  // 2026/12/24修正(周P): 試練EXの宝箱を開けず島へ戻る経路では、祭壇帰還の
  // 保留フラグと実タイマーが残っていた。残ると次の通常ボス宝箱まで試練扱い
  // になり、クリア演出・島帰還の分岐を外す。裏ボスゲート待ちも同じく、
  // 場面を離れた時点で持ち越さない(報酬・解放条件は変えない)。
  (window as any).exBossReturnPending = false;
  if (typeof (window as any).cancelAltarReturnTimer === 'function') {
    (window as any).cancelAltarReturnTimer();
  }
  (window as any).golemGatePending = false;
  (window as any).dragonGatePending = false;
  (window as any).golemBossActive = false;
  (window as any).dragonBossActive = false;

  // 2026/12/09 追加(会話選択肢の拡大): 新しいステージをクリアして島へ戻ったときは、
  // 桜餅の出迎えを出す(ステージごとに1回。タイトル表示中は出さない)
  // 2026/12/15 修正(モーション点検): 900ms固定で発火していたため、帰還直後に
  // メニューやステージ選択を開くとその上へ割り込んでいた。店紹介・解放通知と
  // 同じく、島が静かになるまで待つ形にし、既読フラグは会話が始まった時点で立てる。
  if (sakuraWelcomeWatchId === null) {
    const tickSakuraWelcome = () => {
      sakuraWelcomeWatchId = null;
      try {
        // 2026/12/10 修正: 待っている間に島を出ていたら出迎えを出さない
        // (探索中に会話が始まるのを防ぐ。既読フラグも立てないので次回帰還で出る)
        if (!islandOverlayOpen) return;
        if (document.body.classList.contains('title-screen-active')) return;
        if (typeof showDialogue !== 'function' || typeof storyFlags === 'undefined') return;
        if (openingCutscenePlaying
          || (typeof window !== 'undefined' && (window as any).isPortraitOrientationBlocked?.())
          || (typeof dialogueOpen !== 'undefined' && dialogueOpen)
          || isIslandMenuOpen()
          || (typeof stageSelectOpen !== 'undefined' && stageSelectOpen)
          || (typeof isStageClearPresentationOpen === 'function' && isStageClearPresentationOpen())) {
          sakuraWelcomeWatchId = setTimeout(tickSakuraWelcome, 500);
          return;
        }
        const highest = (typeof getHighestClearedStageNo === 'function') ? getHighestClearedStageNo() : 0;
        if (highest < 2 || storyFlags[`welcomed_stage${highest}`]) return; // 2026/12/16: 桜餅はステージ2クリア後から
        // 2026/12/10 変更(実機指摘): 返事の選択肢は流れを止めるだけなので外し、セリフだけにした
        // 2026/12/13 追加(ユーザー要望): クリアした島の振り返りと、次の島への案内を短く添える
        const stages: any[] = (typeof window !== 'undefined' && Array.isArray((window as any).STAGES)) ? (window as any).STAGES : [];
        const clearedName = (stages.find((st: any) => st && st.no === highest) || {}).name || '';
        const nextName = (stages.find((st: any) => st && st.no === highest + 1) || {}).name || '';
        const reflections = [
          clearedName ? `${clearedName}、大変だったでしょう。よく帰ってきてくれたわ。` : '大変だったでしょう。よく帰ってきてくれたわ。',
          clearedName ? `${clearedName}の冒険、おつかれさま。みんなの顔が、少し頼もしくなった気がするわ。` : '冒険、おつかれさま。',
          clearedName ? `${clearedName}で見たもの、忘れないでね。きっと次で役に立つわ。` : '見たもの、忘れないでね。',
        ];
        showDialogue([
          { name: '桜餅', expression: 'joy', text: 'おかえりなさい！ 無事でよかった。まずは温かいごはんにしましょう。' },
          { name: '桜餅', text: reflections[highest % reflections.length] },
          // タケオが島にもパーティにもいない間は、タケオのセリフを出さない(不整合防止)
          ...((!storyFlags.seenTakeoCurseAftermath || (typeof party !== 'undefined' && Array.isArray(party) && party.some((f: any) => f && (f.isTakeoAlly || f.name === 'タケオ'))))
            ? [{ name: 'タケオ', text: nextName ? `次は「${nextName}」だな。行ってみれば、何か分かるかもな。準備ができたら出発しようぜ。` : 'ここまでよく来たな。島でゆっくり休んでくれ。' }]
            : (nextName ? [{ name: '桜餅', text: `次は「${nextName}」ね。行ってみれば、何か分かるかもしれないわ。` }] : [])),
        ], () => {
          // 2026/12/20 修正(全体バグ点検): 見送りと同じく、会話完了後に既読化する。
          // 開始時点で既読にすると、会話中の再読み込みで出迎えが消えてしまう。
          storyFlags[`welcomed_stage${highest}`] = true;
          if (typeof saveGame === 'function') saveGame(false);
        });
      } catch (e) { /* 出迎えは任意演出。失敗しても島の表示は続ける */ }
    };
    sakuraWelcomeWatchId = setTimeout(tickSakuraWelcome, 900);
  }

  // 2026/11/21 追加(バグ対策): ステージ16を初めてクリアしたあとの「エンディング」の予約が残っていれば、島を開く前に流す。
  // エンディングは本来「ボス撃破後に島へ戻る処理(returnToIslandAfterBoss)」から流れるが、宝箱を待たずに
  // リタイア等で自力で島へ戻ると、その処理を通らない。予約だけが残ると、あとで別のボスを倒した時に
  // 突然エンディングが出てしまう(上の保険タイマーの件と同じ種類の持ち越し)。閉じたあとに、もう一度この関数が呼ばれる。
  (openIslandOverlay as any).__endingDedupeKey = 'island-return';
  if (typeof window.playEndingIfPending === 'function' && window.playEndingIfPending(openIslandOverlay)) return;

  // 2026/12/09 追加(ボスラッシュ20連戦): 挑戦中に島へ戻る経路(リタイア等)では挑戦を終えて記録を残す。
  // 制覇・全滅の正規経路では既に挑戦が閉じているので何もしない。
  if (typeof (window as any).onBossRushRunInterrupted === 'function') (window as any).onBossRushRunInterrupted();
  // 2026/12/10 追加(無限の島): 挑戦中に島へ戻る経路では挑戦を終えて記録を残す。
  if (typeof (window as any).onInfiniteRunInterrupted === 'function') (window as any).onInfiniteRunInterrupted();
  // 制覇後の感謝シーンと、ゲート出現のタケオ連絡は島を開く前に流す(エンディングと同じ作法)。
  if (typeof (window as any).maybeBossRushIslandScene === 'function'
    && (window as any).maybeBossRushIslandScene(() => openIslandOverlay())) return;
  // 2026/12/10 追加(無限の島): 制覇後の感謝シーンと、霧の島出現のタケオ連絡も島を開く前に流す。
  if (typeof (window as any).maybeInfiniteIslandScene === 'function'
    && (window as any).maybeInfiniteIslandScene(() => openIslandOverlay())) return;

  // 2026/08/14 追加(防御): 学びの回廊の鳥居ヒント(corridor-talk-hint)は
  // updateCorridorEntranceProximity()が「近づいた/離れた」でしか出し分けておらず、
  // 回廊クリア直後(入口のすぐ近く)に島へ戻ると display:block が残ったまま
  // 島マップ上に「はなしかける」ヒントが浮いてしまうバグがあったため、
  // 他の確認パネルと同様ここで必ず閉じる。
  if (typeof updateCorridorHint === 'function') updateCorridorHint(false);
  if (typeof fishingStartConfirmOpen !== 'undefined') fishingStartConfirmOpen = false;
  // 2026/09/01 追加: 上の一括リセットはローカル変数だけを書き換えており、window側
  // (maze-generate.ts側のガードが実際に見ている値)が更新されないままだった。もし
  // このリセットの直前にどれかの確認パネルが開いていた場合、window側の値だけが
  // true のまま取り残され、以後そのスポット種別の判定が「戦闘中/確認中」扱いに
  // なって永久にブロックされ続けるバグになっていた。念のため両方を同期しておく。
  window.fishingStartConfirmOpen = false;
  // 2026/09/01 修正: 宝箱・回復スポット確認は汎用ConfirmDialog(confirm-dialog.ts)に
  // 移行したので、そちらをまとめて閉じる(コールバックは呼ばずただ閉じるだけでよい)。
  // 2026/09/03 追記: ボスの間ゲート確認も同じく移行済みのため、これで一緒にカバーされる。
  if (typeof closeConfirmDialog === 'function') closeConfirmDialog();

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
    const sq = document.getElementById('shrine-quiz-modal')!;   if (sq) sq.style.display = 'none';
    const sr = document.getElementById('shrine-result-modal')!; if (sr) sr.style.display = 'none';
    // 2026/12/17: ごほうび箱の進行・選択モーダル・星5演出も片付ける
    if (typeof (window as any).resetCorridorRewardState === 'function') {
      (window as any).resetCorridorRewardState();
    }
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    document.body.classList.remove('dialogue-active'); // 2026/10/23 追加: 強制リセット時も会話中HUD非表示を解除
    window.dialogueOpen = false; // 2026/09/01 追加: window側の再同期漏れ対策(gateConfirmOpen等と同様)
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
    document.body.classList.remove('dialogue-active'); // 2026/10/23 追加: 強制リセット時も会話中HUD非表示を解除
    window.dialogueOpen = false; // 2026/09/01 追加
  }
  islandOverlayOpen = true;
  // 2026/12/11 追加(獲得台帳): クリア演出が待っていない島帰還(全滅・リタイア・中断)は
  // 獲得一覧を出さないので台帳を捨てる。ボスラッシュ・無限の島の制覇は
  // 島を開いたあとに結果を出すため、ここでは捨てない。
  if (!(window as any).pendingStageClearCelebration
    && typeof window !== 'undefined' && typeof (window as any).getStageRunLedgerKind === 'function'
    && typeof window !== 'undefined' && typeof (window as any).discardStageRunLedger === 'function') {
    const ledgerKind = (window as any).getStageRunLedgerKind();
    if (ledgerKind === 'main' || ledgerKind === 'event' || ledgerKind === 'stage') {
      (window as any).discardStageRunLedger();
    }
  }
  const stageGuideHintEl = document.getElementById('stage-guide-hint');
  if (stageGuideHintEl) stageGuideHintEl.style.display = 'none';
  if (typeof window.triggerSceneFadeReveal === 'function') window.triggerSceneFadeReveal();
  if (islandOverlayEl) islandOverlayEl.style.display = 'flex';
  if (hudEl) hudEl.style.display = 'none';
  const stBadge = document.getElementById('stamina-badge');
  if (stBadge) stBadge.style.display = 'none';
  const stage11VignetteEl = document.getElementById('stage11-vignette');
  if (stage11VignetteEl) stage11VignetteEl.style.display = 'none';
  const stage11TimerBadgeEl = document.getElementById('stage11-timer-badge');
  if (stage11TimerBadgeEl) stage11TimerBadgeEl.style.display = 'none';
  // 2026/12/11 追加: ステージ7の熱ゲージ・ステージ6の潮バッジ・追跡の暗転も
  // 島帰還の片付けで消す (毎フレーム判定と二重に守り、場面遷移で残さない)
  if (typeof (window as any).hideStage7HeatGauge === 'function') (window as any).hideStage7HeatGauge();
  // 2026/12/14 追加(最終全点検): ステージ8のボス接近警告も島帰還で消す
  if (typeof (window as any).resetStage8GuardHint === 'function') (window as any).resetStage8GuardHint();
  const stage6TideBadgeEl = document.getElementById('stage6-tide-badge');
  // 潮バッジの消え側フェード(ループ27)とそろえ、島帰還でも二値で切らない
  if (stage6TideBadgeEl && stage6TideBadgeEl.style.display !== 'none') {
    stage6TideBadgeEl.style.opacity = '0';
    stage6TideBadgeEl.style.visibility = 'hidden';
  }
  const chaseVignetteEl = document.getElementById('chase-vignette');
  if (chaseVignetteEl) chaseVignetteEl.style.display = 'none';
  if (partyPanelEl) partyPanelEl.style.display = 'none';
  const mmw = document.getElementById('minimap-wrap');
  if (mmw) mmw.style.display = 'none';
  const mmz = document.getElementById('minimap-zoom-overlay');
  if (mmz) mmz.style.display = 'none';
  const exploreMenu1 = document.getElementById('explore-menu-buttons');
  if (exploreMenu1) exploreMenu1.style.display = 'none';
  minimapZoomOpen = false;
  resizeIslandCanvas();
  // 修正: 以前は (0,0,1.6) が噴水の当たり判定(半径2.05+余白0.42)の内側だったため、
  // ステージクリアで島に戻るたびに噴水にめり込んで動けなくなっていた。
  // 初期スポーン地点と同じ (0,0,3.6) に統一して解消する (2026/07/25 修正)
  // 2026/12/09 追加: 動かせる飾りが出現地点の上にあっても詰まらないよう、
  // 重なっていたら近くの空いた場所へずらす(placeIslandPlayerAtSpawn)。
  placeIslandPlayerAtSpawn();
  islandPlayer.rotation.y = Math.PI;
  // 2026/10/23 追加: 出航演出のカメラ(沖の海を向いた位置)が残ったまま島に戻ると、最初の会話イベント中に
  // 海しか映らなかった。島を開く瞬間にプレイヤーの後ろへ合わせる(漂着オープニングは直後に自前で上書きする)
  followIslandCamera(true);
  resetFieldAtmosphere();
  refreshItemShopLockVisual();
  refreshDiamondShopLockVisual();
  refreshFusionShopLockVisual();
  // 2026/09/02 追加: ステージ11はmaze-stage10.ts側から直接unlocked=trueにする特殊な
  // 解放ルートを持っており、通常のunlockNextStageAndSave()を経由しないため
  // refreshIslandBoundary()が呼ばれない。島の広さが毎ステージクリアで変わるようになった
  // 今、これを放置すると境界の岩・桟橋の食い込み位置が古いまま残ってしまうことがあるため、
  // 島を開くたびに念のため再同期しておく(安価な処理なので毎回呼んでも問題ない)。
  if (typeof syncIslandBoundaryVisuals === 'function' && typeof getCurrentIslandRadius === 'function') {
    syncIslandBoundaryVisuals(getCurrentIslandRadius());
  }
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.island); // 2026/08/02 修正: この呼び出しが誤って消えていたため復元(音楽が切り替わらないバグの原因)
  if (typeof regenStamina === 'function') regenStamina();
  if (typeof tickAllFreshness === 'function') tickAllFreshness();
  // 2026/12/18 追加(冷蔵庫仕様): 島に戻るたび、冷蔵庫のカビが同じページ・同じ段の
  // 左右隣へうつる(ラップ中は感染源にならない。パーティにはうつらない)。
  // 新しく広がったときだけ短く知らせる。
  if (!wasIslandOpenBeforeReturn
      && typeof window !== 'undefined' && typeof (window as any).spreadFridgeMold === 'function'
      && typeof box !== 'undefined' && Array.isArray(box)) {
    const infectedNames: string[] = (window as any).spreadFridgeMold(box);
    if (infectedNames.length > 0) {
      const esc = (typeof escapeHtml === 'function') ? escapeHtml : (t: string) => t;
      showToast(`冷蔵庫でカビが広がりました。${infectedNames.map(esc).join('・')}にうつりました`, { duration: 4200 });
      if (typeof saveGame === 'function') saveGame(false);
    }
  }
  if (typeof clearActiveFoodPoison === 'function') clearActiveFoodPoison();
  // 2026/12/09 追加(ユーザー決定): 島に戻ったらパーティ全員のHP・MPを全回復する
  // (倒れた仲間も復活する。胃袋は対象外で、ステージ入場の門番はそのまま)。
  // 探索中の消耗はステージ内だけの駆け引きになり、島は休憩の拠点になる。
  if (typeof healPartyFully === 'function' && healPartyFully()) {
    if (typeof SFX !== 'undefined' && typeof SFX.heal === 'function') SFX.heal();
    showToast('❤ 島にもどって、みかた全員の HP・MP が かんぜんかいふくした！');
    if (typeof saveGame === 'function') saveGame(false);
    // 2026/12/09 追加(実機指摘): 回復したことが見た目で分かるよう、主人公の
    // 回復モーションと緑の光の粒をトーストと同じタイミングで出す。
    playIslandHealAnimation();
  }
  takeoNPC.visible = !(typeof storyFlags !== 'undefined' && storyFlags.seenTakeoCurseAftermath);
  checkStage4AftermathEvent();
  checkStage5AftermathEvent();
  checkStage9EndingEvent();
  checkShopRevealEvents(); // 2026/10/23 追加: 上のイベントが終わってから、新しく開いた店を紹介する
  // 2026/12/03 追加(cn): 初めて装備を手に入れたときの案内。島に戻ったタイミングで出すので、
  // 宝箱・店・合成・イベントのどの入手経路でも出るし、装備を持っている既存セーブでも出る。
  if (typeof window.maybeShowEquipGuide === 'function') window.maybeShowEquipGuide();
  if (typeof window.checkIslandMenuUnlockTutorials === 'function') window.checkIslandMenuUnlockTutorials();
  // 2026/12/08 追加(全図鑑達成報酬): 全図鑑達成のお祝いシーン(達成後に島へ戻ったとき1回だけ)
  if (typeof window.checkDexCompleteCelebration === 'function') window.checkDexCompleteCelebration();
  // 島に着いたタイミングでだけ、今日のログインボーナスを表示する。
  if (typeof window.checkLoginBonus === 'function') window.checkLoginBonus();
  // 2026/12/03 追加: 7日目のログインボーナスをすでに受け取り済みのセーブには、
  // 次に島へ戻ったときに一度だけイベントステージの紹介を出す。
  if (typeof window.checkLoginBonusDay7Intro === 'function') window.checkLoginBonusDay7Intro();
  // 2026/12/03 追加(cw): 解放されたばかりのイベントステージがあれば、島に戻ったときに一度だけ知らせる。
  checkEventStageUnlockNotice();
  // 2026/12/05 追加(曜日イベント Phase 1): 曜日イベントの「きょうは◯◯の日」を1日1回だけ知らせる。
  if (typeof window.checkEventWeekdayNotice === 'function') window.checkEventWeekdayNotice();
  // 2026/12/05 追加(FTUE監査): 島チュートリアルのツアー途中でリロードした場合の復帰。
  // ツアー状態はメモリ上にしか無いため、続きから開いた島ではツアーを張り直す
  // (このままでは港の「最初の仲間お絵かきイベント」が二度と発生しなくなる)。
  if (typeof window.maybeResumeIslandTutorialTour === 'function') window.maybeResumeIslandTutorialTour();
  // 2026/12/09 追加(ユーザー決定): つりざおの追いつき導線。チュートリアルを通らなかった
  // セーブでも、ステージ4解放後の島帰還でタケオ(不在時は桜餅)から竿を受け取れる。
  if (typeof window.checkTakeoRodGiftCatchUp === 'function') window.checkTakeoRodGiftCatchUp();
}

/**
 * 新しく開いた店の紹介 (2026/10/23 追加)。
 * 以前は、店が解放されたことを知らせるのはステージクリア時の小さなトーストだけ(戦闘のリザルトの最中で見逃しやすい)で、
 * 島に戻ると建物が黙って増えているだけだった。いまは島に戻って最初の1回だけ、
 *   1) 新しい店の上に光の柱が立ち  2) 話し手(タケオ、島を離れたあとは桜餅)が場所と何ができる店かを話す。
 * 会話は同時に2つ流れると後の方で上書きされるため、ステージ4の後日談などの既存イベントが終わって島が静かになるまで待つ。
 * 既にその先まで進んでいるセーブ(店を前から知っている人)には出さず、黙って「見た」ことにする。
 */
const SHOP_REVEALS: { id: string; flag: string; stageNo: number; pos: { x: number; z: number }; color: number; visitedFlags: string[] }[] = [
  { id: 'itemShop',    flag: 'seenShopReveal_itemShop',    stageNo: 3, pos: { x: 6.5,  z: -2.6 }, color: 0xffd24a, visitedFlags: [] },
  { id: 'diamondShop', flag: 'seenShopReveal_diamondShop', stageNo: 5, pos: { x: 0,    z: -6.6 }, color: 0x66d9ff, visitedFlags: ['seenDiamondShopMerchantIntro'] },
  { id: 'fusionShop',  flag: 'seenShopReveal_fusionShop',  stageNo: 8, pos: { x: -6.5, z: -2.6 }, color: 0xc77dff, visitedFlags: ['seenFusionShopExplain', 'seenFusionShopMerchantIntro'] },
];
let shopRevealWatchId: ReturnType<typeof setTimeout> | null = null;

/** この店の解放から「ステージ1つぶん」より先まで進んでいる(=店を前から知っている)セーブか */
function isShopRevealStale(r: { stageNo: number; visitedFlags: string[] }): boolean {
  if (r.visitedFlags.some(f => typeof storyFlags !== 'undefined' && storyFlags[f])) return true;
  const highest = (typeof STAGES !== 'undefined') ? Math.max(0, ...STAGES.filter(s => s.unlocked).map(s => s.no)) : 0;
  return highest > r.stageNo + 1;
}

function isShopUnlockedForReveal(id: string): boolean {
  if (id === 'itemShop') return typeof isItemShopUnlocked === 'function' && isItemShopUnlocked();
  if (id === 'diamondShop') return typeof isDiamondShopUnlocked === 'function' && isDiamondShopUnlocked();
  if (id === 'fusionShop') return typeof isFusionShopUnlocked === 'function' && isFusionShopUnlocked();
  return false;
}

function checkShopRevealEvents() {
  if (typeof storyFlags === 'undefined' || typeof showDialogueOnce !== 'function') return;
  let next: typeof SHOP_REVEALS[number] | null = null;
  for (const r of SHOP_REVEALS) {
    if (storyFlags[r.flag] || !isShopUnlockedForReveal(r.id)) continue;
    if (isShopRevealStale(r)) { storyFlags[r.flag] = true; continue; } // 前から知っている店は紹介しない
    if (!next) next = r;
  }
  if (!next) {
    // 2026/12/09 夜間点検で修正: 紹介する店が無い場合も古い待ちタイマーを止める。
    // 止めないと、セーブ切替(復元→新規開始など)の後に別セーブで誤発火し、
    // 店が未解放のセーブで紹介会話が出て既読フラグが汚染される。
    if (shopRevealWatchId !== null) { clearTimeout(shopRevealWatchId); shopRevealWatchId = null; }
    return;
  }
  const target = next;
  if (shopRevealWatchId !== null) clearTimeout(shopRevealWatchId);
  const tick = () => {
    shopRevealWatchId = null;
    if (!islandOverlayOpen) return; // 島を出た。次に島を開いたとき、もう一度ここから判定される
    // 表示直前に条件を再確認する(待機中のセーブ切替対策)。合わなければ現在の状態で選び直す。
    if (typeof storyFlags === 'undefined' || storyFlags[target.flag] || !isShopUnlockedForReveal(target.id) || isShopRevealStale(target)) {
      checkShopRevealEvents();
      return;
    }
    const loginBonus = typeof document !== 'undefined' ? document.getElementById('login-bonus-modal') : null;
    // 2026/12/26修正(周DD): 島メニューからタイトルへ戻っても
    // islandOverlayOpen は立ったままのため、店紹介の光の柱と会話が
    // タイトル画面の上で発火し既読フラグまで消費されていた
    // (周BX・周DCと同じ系統)。タイトルでは待ち直す。
    if ((typeof titleScreenOpen !== 'undefined' && titleScreenOpen) ||
        openingCutscenePlaying || (typeof window !== 'undefined' && (window as any).isPortraitOrientationBlocked?.()) || (typeof dialogueOpen !== 'undefined' && dialogueOpen) || isIslandMenuOpen() ||
        (typeof isStageClearPresentationOpen === 'function' && isStageClearPresentationOpen()) ||
        (!!loginBonus && loginBonus.style.display === 'flex')) {
      shopRevealWatchId = setTimeout(tick, 500);
      return;
    } // 会話・メニュー・クリア結果の表示中は待つ
    if (typeof window.spawnIslandShopBeam === 'function') window.spawnIslandShopBeam(target.pos.x, target.pos.z, target.color);
    const lines = (typeof getShopRevealLines === 'function') ? getShopRevealLines(target.id) : [];
    showDialogueOnce(target.flag, lines, () => checkShopRevealEvents()); // 次に紹介する店があれば続ける
  };
  shopRevealWatchId = setTimeout(tick, 900);
}

/**
 * ステージ4クリア後、島に戻ってきた時に一度だけ再生される演出 (2026/07/28 追加)。
 * タケオが姿を消し、その後 残影のカニロードに惨敗、桜餅が海の精霊を提案するまでの一連の流れ。
 * ステージ5(次のステージ)が解放済み = ステージ4クリア済みの目印として使う。
 */
function checkStage4AftermathEvent() {
  const stage5 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 5) : null;
  if (!stage5 || !stage5.unlocked) return;
  if (typeof showDialogueOnce !== 'function' || typeof STORY === 'undefined') return;
  // 2026/12/17 修正(実機指摘「ゲームを始めたらタケオが広場に走っていく」):
  // showDialogueOnce は既読フラグが立っているときも onComplete を即座に呼ぶため、
  // 島を開くたびに退場歩行が再発し、姿を消しているはずのタケオが現れて
  // 港方向(広場を横切る)へ走っていた。会話を実際に見た回だけ歩かせる。
  if (typeof storyFlags !== 'undefined' && storyFlags.seenTakeoCurseAftermath) return;
  showDialogueOnce('seenTakeoCurseAftermath', STORY.takeoCurseAftermath, () => {
    // 会話終了の瞬間に消さず、港方向への短い退場歩行を挟んでから隠す
    if (typeof (window as any).startTakeoPortExitWalk === 'function') (window as any).startTakeoPortExitWalk();
    else takeoNPC.visible = false;
  });
}

/**
 * ステージ5クリア後、島に戻ってきた時に一度だけ再生される演出 (2026/09/13 追加)。
 * タケオ不在のまま桜餅が案内役を引き継いだことを、ここではっきりセリフで
 * 確定させる。ステージ6(次のステージ)が解放済み = ステージ5クリア済みの目印として使う。
 */
function checkStage5AftermathEvent() {
  const stage6 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 6) : null;
  if (!stage6 || !stage6.unlocked) return;
  if (typeof showDialogueOnce !== 'function' || typeof STORY === 'undefined') return;
  showDialogueOnce('seenStage5SweetPotatoGuide', STORY.stage5SweetPotatoGuideStart);
}




function closeIslandOverlay() {
  if (typeof cancelFishing === 'function') cancelFishing();
  if (typeof (window as any).resetIslandFishingCameraFocus === 'function') {
    (window as any).resetIslandFishingCameraFocus();
  }
  finishIslandHealAnimation();
  islandOverlayOpen = false;
  // 2026/11/26 修正: 島の店紹介の待ちタイマーも、島を出るときに止める。
  // 残っていると、ステージ探索に入ってから店紹介の会話が始まることがあった。
  if (shopRevealWatchId !== null) { clearTimeout(shopRevealWatchId); shopRevealWatchId = null; }
  // 2026/12/09 追加: つりざお追いつき導線の待ちタイマーも同じ理由で止める。
  if (typeof window.cancelTakeoRodGiftWatch === 'function') window.cancelTakeoRodGiftWatch();
  if (typeof window.triggerSceneFadeReveal === 'function') window.triggerSceneFadeReveal();
  if (islandOverlayEl) islandOverlayEl.style.display = 'none';
  if (hudEl) hudEl.style.display = 'block';
  const stBadge = document.getElementById('stamina-badge');
  if (stBadge) stBadge.style.display = 'flex';
  const mc2 = document.getElementById('mobile-controls'); if (mc2) mc2.style.removeProperty('display');
  if (partyPanelEl) partyPanelEl.style.display = 'none';
  const exploreMenu2 = document.getElementById('explore-menu-buttons'); if (exploreMenu2) exploreMenu2.style.display = 'flex';
}

// battle-ui.ts のボス撃破後タイマーなど、別ファイルから島へ戻す経路で使う。
// classic scriptでも暗黙にwindowへ載るとは限らないため、明示的に公開する。
window.openIslandOverlay = openIslandOverlay;

// 2026/12/09 追加: セーブ読み込み直後の再描画だけを行う。
// openIslandOverlay は全回復・ログインボーナス・ED判定などの副作用があるため呼ばず、
// ステージ一覧・店の解放見た目・島の境界など、表示だけを復元後のセーブに合わせる。
function refreshIslandAfterSaveRestore(): void {
  if (!islandOverlayOpen) return;
  renderStageSelectGrid();
  renderExStageSelectGrid();
  updateStageSelectHud();
  refreshItemShopLockVisual();
  refreshDiamondShopLockVisual();
  refreshFusionShopLockVisual();
  if (typeof syncIslandBoundaryVisuals === 'function' && typeof getCurrentIslandRadius === 'function') {
    syncIslandBoundaryVisuals(getCurrentIslandRadius());
  }
  updateStaminaUI();
  refreshEventTabLoginBadge();
  takeoNPC.visible = !(typeof storyFlags !== 'undefined' && storyFlags.seenTakeoCurseAftermath);
}
window.refreshIslandAfterSaveRestore = refreshIslandAfterSaveRestore;
window.closeIslandOverlay = closeIslandOverlay;

/* ---------------------------------------------------------
   ステージ選択画面 (2026/07/30 追加)
   港の船から入る、専用のフルスクリーン画面。ステージごとの絵札を
   グリッドで並べ、選ぶと下部に説明+出発ボタンが出る。
--------------------------------------------------------- */
let stageSelectOpen = false;
// 2026/12/26追加(周DQ): セーブ置き換えの世代。ボス素材待ちの再撮影
// タイマーが置き換えを跨いで、置き換え後の選択を選び直さないようにする。
let stageSelectSaveEpoch = 0;
// 2026/12/26修正(周CN): 探索プレビューのジオラマ撮影結果キャッシュ。
// 以前は selectStage 関数内のローカルで、選択のたびに作り直されて
// キャッシュが効かず、毎回3D撮影(WebGL生成/破棄)が走っていた。
// キーは「ステージ:姿/シルエット」。素材未着の仮姿は入れない(従来どおり)。
const stageDioramaUrlCache: Record<string, string> = {};
// 2026/12/26追加(周CN): 会話(見送り等)・確認ダイアログが選択画面の上に
// 出ている間は、裏の選択画面ボタンを受け付けない。見送り会話中に
// 「船で出航する」を押すと、会話完了後の出発演出と二重遷移になっていた。
function isSelectScreenActionBlocked(): boolean {
  return (typeof dialogueOpen !== 'undefined' && dialogueOpen)
    || (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen);
}
const stageSelectScreenEl = document.getElementById('stage-select-screen')!;
const stageSelectGridEl   = document.getElementById('stage-select-grid')!;
const stageDetailBarEl    = document.getElementById('stage-detail-bar')!;
const btnDepart           = document.getElementById('btn-depart')! as HTMLButtonElement;
const btnStageSelectExit  = document.getElementById('btn-stage-select-exit')!;
let selectedStage: any = null;
let selectedEventStage = false;
let selectedEventStageNo: number | null = null;
let stageSelectTab: 'main' | 'event' = 'main';

// ステージごとのテーマカラー (絵札の背景グラデーションに使う。しまテーマに合わせた配色)
const STAGE_THEME_COLORS: Record<number, string[]> = {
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
  13: ['#c87954', '#5a2432'], // 桜餅の記憶 — あまい夕焼けとほろ苦い紫
  14: ['#bfe8ff', '#4e7899'], // ひえひえの雪国 — 氷の光
  15: ['#e5ad56', '#8b4b28'], // ほしがきの砂漠 — 乾いた砂と橙色の夕日
  16: ['#ef8b55', '#681f24'], // 龍のひげ飴の谷 — 赤い熱気と飴細工
};
const STAGE_THEME_DEFAULT = ['#9aa3ad', '#5f6870'];

function updateStageSelectHud(): void {
  const staminaEl = document.getElementById('stage-hud-stamina');
  const coinsEl   = document.getElementById('stage-hud-coins');
  const diaEl     = document.getElementById('stage-hud-diamonds');
  if (staminaEl) staminaEl.textContent = `${(typeof stamina !== 'undefined') ? stamina : 0}/${(typeof MAX_STAMINA !== 'undefined') ? MAX_STAMINA : 3}`;
  if (coinsEl)   coinsEl.textContent   = String((typeof coins !== 'undefined') ? coins : 0);
  if (diaEl)     diaEl.textContent     = String((typeof diamonds !== 'undefined') ? diamonds : 0);
}

function isEventStageUnlocked(stageNo: number): boolean {
  if (window.FEATURE_FLAGS?.allEventStages) return true;
  const garden = typeof (window as any).getEventGardenSaveState === 'function'
    ? (window as any).getEventGardenSaveState()
    : null;
  // 2026/12/06 付け直し(解放条件の不整合の修正): 解放は「相当ステージ
  // (config.ts の STAGE_LEVEL_ALIAS: 101=9 / 102=11 / 103=8 / 104=12)のクリア」に
  // 統一する。以前の隠し宝箱キーは相当ステージより大幅に手前(104はステージ2、
  // 103はステージ3)で開いてしまい、レベル帯が合わないままイベントに入れて
  // 進行がおかしくなっていた。
  // ただし、そのイベントをすでにクリア済みのプレイヤーは条件変更で
  // 締め出さない(クリア済み保護: 記録がある限り開いたままにする)。
  // bossCleared は旧オアシスの船長の影の撃破記録で、解放保護のためだけに残す。
  const cleared = (no: number) => typeof isStageCleared === 'function' && isStageCleared(no);
  if (stageNo === 101) {
    return cleared(9) || !!(garden && (garden.bossCleared || (garden.wreckClears || 0) >= 1));
  }
  if (stageNo === 102) {
    return cleared(11) || !!(garden && (garden.warehouseClears || 0) >= 1);
  }
  if (stageNo === 103) {
    return cleared(8) || !!(garden && (garden.marketClears || 0) >= 1);
  }
  if (stageNo === 104) {
    return cleared(12) || !!(garden && (garden.stationClears || 0) >= 1);
  }
  if (stageNo === 106) {
    // 2026/12/17 追加: 戦闘なしの調査イベント。相当ステージ7のクリアで解放し、
    // クリア済み保護で条件変更後も締め出さない。
    return cleared(7) || !!(garden && (garden.nutritionTrialClears || 0) >= 1);
  }
  if (stageNo === 105) {
    // 2026/12/08 追加: タケオに魚を50ぴきあげると解放 (2026/12/09 に10ぴきから変更)。
    // 解放済みフラグとクリア済み保護で、条件変更後も解放済みのプレイヤーを締め出さない。
    const need = (window as any).FISH_GRUDGE_UNLOCK_FISH || 50;
    return !!(garden && (garden.fishGrudgeUnlocked || (garden.fishGivenToTakeo || 0) >= need || (garden.fishGrudgeClears || 0) >= 1));
  }
  return true;
}

function getEventStageUnlockHint(stageNo: number): string {
  // 2026/12/06 付け直し: ヒントも新しい解放条件(相当ステージのクリア)に合わせる。
  // クリア済み保護で開いているプレイヤーにはこのヒントは表示されない。
  const hints: Record<number, string> = {
    101: 'ステージ9をクリアすると解放されます',
    102: 'ステージ11をクリアすると解放されます',
    103: 'ステージ8をクリアすると解放されます',
    104: 'ステージ12をクリアすると解放されます',
    105: `タケオに さかなを ${(window as any).FISH_GRUDGE_UNLOCK_FISH || 50}匹 あげると解放されます`,
    106: 'ステージ7をクリアすると解放されます',
  };
  return hints[stageNo] ?? '探索を進めると解放されます';
}

/**
 * 曜日ゲート (2026/12/05 追加・イベント再設計 v2 Phase 1)。
 * 判定本体は event-stage.ts(曜日テーブルと一元化するため)。ここは表示と
 * 出発チェックから使うための薄いラッパーで、本体が読めないときは
 * 「開いている」扱いにして従来表示へ倒す(安全側)。
 */
function isEventOpenToday(stageNo: number): boolean {
  return typeof window !== 'undefined' && typeof (window as any).isEventStageOpenOnWeekday === 'function'
    ? !!(window as any).isEventStageOpenOnWeekday(stageNo)
    : true;
}

/** きょう閉まっているイベントが、つぎに開く曜日の名前(「木曜日」の形) */
function getEventNextOpenLabel(stageNo: number): string {
  return typeof window !== 'undefined' && typeof (window as any).getEventStageNextOpenWeekdayName === 'function'
    ? (window as any).getEventStageNextOpenWeekdayName(stageNo)
    : '日曜日';
}

const EVENT_STAGE_NUMBERS = [101, 102, 103, 104, 105, 106];
// EVENT_STAGE_NAMES は config.ts:1402 のものを使う(ここで重複宣言すると全スクリプトが止まる)。

let eventUnlockNoticeWatchId: ReturnType<typeof setTimeout> | null = null;

/**
 * イベントステージの解放通知 (2026/12/03 追加 cw)。
 * 島に戻ったときに、解放されたばかりのイベントステージがあれば一度だけ
 * トースト＋タケオの一言で知らせる。初めての判定では、すでに解放済みの
 * ステージは黙って「見た」ことにする(古い解放をいまさら知らせない)。
 * 会話・メニュー中は checkLoginBonusDay7Intro と同じく待つ。
 */
function checkEventStageUnlockNotice(): void {
  if (typeof storyFlags === 'undefined') return;
  if (eventUnlockNoticeWatchId !== null) return;
  const tick = () => {
    eventUnlockNoticeWatchId = null;
    if (typeof islandOverlayOpen !== 'undefined' && !islandOverlayOpen) return;
    // 2026/12/26修正(周DD): 島メニューからタイトルへ戻っても
    // islandOverlayOpen は立ったままのため、解放通知のトーストと会話が
    // タイトル画面の上で発火し既読記録まで付いていた
    // (周BX・周DCと同じ系統)。タイトルでは待ち直す。
    if (typeof titleScreenOpen !== 'undefined' && titleScreenOpen) { eventUnlockNoticeWatchId = setTimeout(tick, 500); return; }
    if (typeof window !== 'undefined' && (window as any).isPortraitOrientationBlocked?.()) { eventUnlockNoticeWatchId = setTimeout(tick, 500); return; }
    if (typeof dialogueOpen !== 'undefined' && dialogueOpen) { eventUnlockNoticeWatchId = setTimeout(tick, 500); return; }
    if (typeof isIslandMenuOpen === 'function' && isIslandMenuOpen()) { eventUnlockNoticeWatchId = setTimeout(tick, 500); return; }
    if (typeof stageSelectOpen !== 'undefined' && stageSelectOpen) { eventUnlockNoticeWatchId = setTimeout(tick, 500); return; }
    if (typeof isStageClearPresentationOpen === 'function' && isStageClearPresentationOpen()) { eventUnlockNoticeWatchId = setTimeout(tick, 500); return; }
    const unlocked = EVENT_STAGE_NUMBERS.filter(no => isEventStageUnlocked(no));
    if (!storyFlags.eventUnlockNoticeReady) {
      unlocked.forEach(no => { storyFlags['seenEventUnlock' + no] = true; });
      storyFlags.eventUnlockNoticeReady = true;
      if (typeof saveGame === 'function') saveGame(false);
      return;
    }
    const newly = unlocked.filter(no => !storyFlags['seenEventUnlock' + no]);
    if (newly.length === 0) return;
    newly.forEach(no => { storyFlags['seenEventUnlock' + no] = true; });
    storyFlags.eventUnlockBadgePending = true;
    if (typeof saveGame === 'function') saveGame(false);
    refreshEventTabLoginBadge();
    const names = newly.map(no => EVENT_STAGE_NAMES[no] ?? `イベント${no}`).join('・');
    if (typeof showToast === 'function') showToast(`★ イベントステージ「${names}」が解放された！`);
    if (typeof showDialogueOnce === 'function') {
      const key = 'seenEventUnlockNotice_' + newly.join('_');
      // 2026/12/11 修正(実機報告・ユーザー決定「システム案内が妥当」):
      // ステージ4後日談でタケオが島を離れた後は、島のタケオNPCも消えているため、
      // タケオの顔・声で案内しない。タケオが仲間としてパーティにいる場合は
      // 同行しているのでタケオでよい。いない場合は上のシステム案内(トースト)と
      // イベントタブのNEWバッジだけにし、会話は出さない。
      const takeoPresent = !storyFlags.seenTakeoCurseAftermath
        || (typeof party !== 'undefined' && Array.isArray(party) && party.some((f: any) => f && (f.isTakeoAlly || f.name === 'タケオ')));
      if (takeoPresent) {
        showDialogueOnce(key, [
          { name: 'タケオ', voice: 'takeo_062', text: `おい、見ろよ！「${names}」が解放されたぞ！` },
          { name: 'タケオ', voice: 'takeo_063', text: 'ステージ選択の「イベント」タブから行ける。気になるなら寄ってみな！' },
        ]);
      }
    }
  };
  eventUnlockNoticeWatchId = setTimeout(tick, 900);
}

function renderEventStageCard(): void {
  // 2026/12/07: 実りのオアシス(99)の削除に伴い、イベントタブは101〜104の
  // 直接出発カードだけにした。
  // 2026/12/08 削除: 「きょうのイベント案内」の入口と自動表示をなくした (実機の指摘)。
  // 曜日で開くかどうかは各カードの「お休み」表示で分かる。

  // 2026/12/05 変更(説明文の1行化): カードと詳細の説明は1行の要約だけにする。
  // 元の紹介文は selectDirectEventStage の「くわしく見る」(discovery)側に残してある。
  const directEvents = [
    { no: 101, name: 'カビた難破船', desc: 'カビ海賊の難破船を探索して、船長を倒そう', enemies: 'カビパン海賊・カビみかん砲手' },
    { no: 102, name: '忘れられた倉庫', desc: '3分間、流れる荷物を仕分けてから大佐を倒そう', enemies: '期限切れ缶づめ兵・期限切れおべんとう兵' },
    { no: 103, name: 'おかし工房の市場', desc: '屋台ラッシュで客の注文に応えてから元帥を倒そう', enemies: 'シュークリームぼうず・キャンディツイスト' },
    { no: 104, name: '星くず宇宙ステーション', desc: '星くずカプセルを集めて管制室を開け、番人を倒そう', enemies: 'いちごかき氷の精・ソフトクリームの精' },
    { no: 105, name: '魚のうらみ', desc: 'うらみを持った魚たちを鎮めて、あおカニ大王を倒そう', enemies: 'さけにぎり坊や・まぐろ一太刀' },
    { no: 106, name: '証拠で解く栄養村', desc: '村人の証言に混ざった栄養のうそを、証拠で解こう', enemies: '' },
  ];
  directEvents.forEach((event) => {
    const unlocked = isEventStageUnlocked(event.no);
    // 曜日ゲート (2026/12/05 追加・Phase 1): 解放済みでも、きょう閉まっている日は
    // 🔒(未解放)とは別の見た目で「お休み」と次に開く曜日を示す。
    const openToday = unlocked && isEventOpenToday(event.no);
    const card = document.createElement('div');
    card.className = `stage-list-item event-stage-item direct-event-stage${unlocked ? (openToday ? '' : ' weekday-closed') : ' locked'}`;
    if (!unlocked) {
      // 2026/12/24修正(周E未解放漏れ): 未解放のうちは実名も目的文も出さない。
      // 解放条件だけにして、詳細の「？？？」と食い違わせない。
      card.innerHTML = `<div class="stage-item-check">🔒</div><div class="stage-item-text">？？？</div><small>🔒 ${getEventStageUnlockHint(event.no)}</small>`;
    } else if (openToday) {
      // 解放済みのカードも目的1行だけ。敵名は右の詳細で出す(カードと詳細で重ねない)。
      card.innerHTML = `<div class="stage-item-check">${event.no}</div><div class="stage-item-text">${event.name}<span class="event-stage-today-badge">今日！</span></div><small>${event.desc}</small>`;
    } else {
      card.innerHTML = `<div class="stage-item-check">${event.no}</div><div class="stage-item-text">${event.name}</div><small>🌙 きょうはお休み・つぎは${getEventNextOpenLabel(event.no)}</small>`;
    }
    card.addEventListener('click', () => {
      if (!stageSelectOpen || isSelectScreenActionBlocked()) return; // 周DQ
      selectDirectEventStage(event.no, card);
    });
    stageSelectGridEl.appendChild(card);
    // 2026/12/07: オアシスカードの自動選択の代わりに、先頭の101を選んでおく
    if (event.no === 101) selectDirectEventStage(101, card);
  });
}

function selectDirectEventStage(stageNo: number, tileEl: HTMLElement): void {
  selectedStage = null;
  selectedEventStage = true;
  selectedEventStageNo = stageNo;
  document.querySelectorAll('.stage-list-item').forEach(d => d.classList.remove('selected'));
  tileEl.classList.add('selected');
  document.getElementById('stage-select-extra-details')?.removeAttribute('open');
  const names: Record<number, string> = { 101: 'カビた難破船', 102: '忘れられた倉庫', 103: 'おかし工房の市場', 104: '星くず宇宙ステーション', 105: '魚のうらみ', 106: '証拠で解く栄養村' };
  // カード側の説明は1行の要約のまま。右の詳細だけ、2026/12/09の実機指摘で
  // 3行程度まで広げて雰囲気が伝わる文にした(紹介文は discoveryTexts 側にも残す)。
  const descriptions: Record<number, string> = {
    101: 'カビ海賊の難破船を探索して、船長を倒そう。腐った食材を武器にする海賊団が、船長室への道をふさいでいる。甲板から船内へ、順に進んでいこう。',
    102: '入口のベルを鳴らすと、3分間のたな卸しラッシュが始まる。流れてくる荷物に近づいて調べ、新鮮ならOKスタンプ、緑テープの期限切れは仕分け箱へ。終わったら奥の事務室で大佐を倒そう。',
    103: '市場の屋台で屋台ラッシュを始め、3分間、客の注文（栄養）に合う品を渡そう。終わったら大窯の扉が開くので、奥で元帥を倒そう。買い物と値引き交渉も楽しめる。',
    104: '入口のコンソールで計測を始め、制限時間内に星くずカプセルを集めよう。渦に乗るとカプセルを開けられる。集め終わったら中央管制室が開くので、奥で冷凍庫の番人を倒そう。',
    106: '村人の証言に、栄養についてのうそが1つ混ざっている。村を調べて証拠を集め、うその証言に突きつけて解こう。戦闘はない調査イベントだよ。',
    105: 'うらみを持った魚たちを鎮めて、あおカニ大王を倒そう。タケオに魚をあげすぎて集まった魚たちの、うらみの声が響いている。海の仲間たちを越えて、奥を目指そう。',
  };
  const unlocked = isEventStageUnlocked(stageNo);
  // 曜日ゲート (2026/12/05 追加・Phase 1): 入口の状態は「未解放／きょうは閉まっている／
  // 開いている」の3つを区別して出す(解放条件と曜日の案内を混ぜない)。
  const openToday = unlocked && isEventOpenToday(stageNo);
  const scenePreview = document.getElementById('stage-detail-scene-preview');
  // 未解放のうちはジオラマを生成しない (メイン詳細と同じ扱い)。
  // 暗転してもモンスターのシルエットが読めてしまうため、画像自体を付けない。
  const diorama = unlocked && stageNo !== 106 && typeof (window as any).getStagePreviewDioramaUrl === 'function'
    ? (window as any).getStagePreviewDioramaUrl(stageNo)
    : null;
  if (scenePreview) {
    // loop11: 短い横持ち帯ではcoverだとボスの頭・足が切れるため、CSS側が
    // 前景contain/背面ぼかしcoverを組めるよう画像URLを変数でも渡す。
    scenePreview.style.setProperty('--stage-diorama', diorama ? `url('${diorama}')` : 'none');
    scenePreview.style.background = diorama
      ? `url('${diorama}') center 40%/cover no-repeat`
      : 'linear-gradient(135deg, #33485c, #121820)';
    restartStagePreviewReveal(scenePreview, `event:${stageNo}`, !!diorama);
    scenePreview.innerHTML = unlocked
      ? `<span>${stageNo === 106 ? '調査イベント' : 'てき編成プレビュー'} / ${names[stageNo]}</span>`
      : '<span>🔒 ？？？</span>';
  }
  const previewHero = document.getElementById('stage-preview-hero');
  previewHero?.classList.remove('event-stage-preview');
  previewHero?.classList.toggle('stage-preview-locked', !unlocked);
  const setText = (id: string, value: string) => { const el = document.getElementById(id); if (el) el.textContent = value; };
  setText('stage-detail-name', unlocked ? `${stageNo}. ${names[stageNo] ?? 'イベントステージ'}` : '？？？');
  renderStagePreviewBossPlate(stageNo, unlocked && stageNo !== 106);
  setText('stage-detail-stamina-cost', `${typeof stamina === 'number' ? stamina : 0} / ${typeof MAX_STAMINA !== 'undefined' ? MAX_STAMINA : 3}`);
  // 推奨Lvは相当ステージ番号(9など)ではなく、getStageLevelInfo の実レベル帯で出す
  // (101: 推奨41・登場35〜60 / 102: 51・43〜71 / 103: 36・31〜54 / 104: 56・48〜77)。
  const levelInfo = typeof getStageLevelInfo === 'function' ? getStageLevelInfo(stageNo) : null;
  // 未解放のうちは推奨Lvの数値を出さない (メイン詳細の未解放表示とそろえる)。
  setText('stage-detail-lv-badge', !unlocked ? 'イベント / ？？？' : stageNo === 106 ? 'イベント / 戦闘なし' : levelInfo ? `イベント / 推奨 Lv.${levelInfo.recommended}〜` : 'イベントステージ');
  const monsterLabels: Record<number, string> = {
    101: 'カビパン海賊 / カビみかん砲手',
    102: '期限切れ缶づめ兵 / 期限切れおべんとう兵',
    103: 'シュークリームぼうず / キャンディツイスト', // 周AV: カード・紹介文・ジオラマ代表(71,72)とそろえる
    104: 'いちごかき氷の精 / ソフトクリームの精',
    105: 'さけにぎり坊や / まぐろ一太刀',
    106: '戦闘なし・証拠集め',
  };
  setText('stage-detail-monsterlv', !unlocked ? '？？？' : stageNo === 106 ? '戦闘なし・証拠集め' : levelInfo ? `登場モンスター： Lv.${levelInfo.minLv}〜${levelInfo.maxLv}` : (monsterLabels[stageNo] ?? '出現モンスター'));
  const enemyListEl = document.getElementById('stage-preview-enemy-list');
  const mapLabelEl = document.getElementById('stage-preview-map-label');
  if (mapLabelEl) mapLabelEl.textContent = unlocked ? (names[stageNo] ?? '探索マップ') : '？？？';
  if (enemyListEl) {
    // 周AV: 106は戦闘なしの調査イベント。「代表のてき」チップにしない
    enemyListEl.innerHTML = !unlocked
      ? '<span class="stage-preview-enemy-locked">？？？</span>'
      : stageNo === 106
        ? '<span class="stage-preview-enemy-chip featured"><strong>戦闘なし</strong><small>証拠集め</small></span>'
        : (monsterLabels[stageNo] ?? '').split(' / ').filter(Boolean).map((name, index) => `<span class="stage-preview-enemy-chip ${index < 2 ? 'featured' : ''}"><strong>${name}</strong><small>${index < 2 ? '代表のてき' : '道中にも出現'}</small></span>`).join('');
  }
  // 周AV: メイン詳細の注意文・風景モチーフがイベント詳細に残らないよう片付ける
  const cautionEl = document.getElementById('stage-detail-caution');
  if (cautionEl) { cautionEl.textContent = ''; cautionEl.style.display = 'none'; }
  const stageArtEl = document.getElementById('stage-preview-art');
  if (stageArtEl) stageArtEl.style.display = 'none';
  const enemiesHeadingEl = document.getElementById('stage-preview-enemies-heading-text');
  // 2026/12/26修正(周DO): 未解放106だけ見出しが「調査イベント」で、
  // カード・詳細の「？？？」と食い違い内容の種類が漏れていた。
  if (enemiesHeadingEl) enemiesHeadingEl.textContent = unlocked && stageNo === 106 ? '調査イベント' : 'このステージに出現';
  // 2026/12/25修正(周Y未解放漏れ): 未解放の詳細説明に目的文を出すと、
  // カードの「？？？」と食い違い、ボス名(船長・大佐・元帥・番人・
  // あおカニ大王)まで読めてしまっていた。メイン詳細と同じく、
  // 未解放のうちは解放条件だけを出す(紹介文は解放後にだけ出す)。
  setText('stage-detail-desc', unlocked
    ? (descriptions[stageNo] ?? 'イベントステージへ出発できます。')
    : `🔒 ${getEventStageUnlockHint(stageNo)}`);
  // 下部のパーティ列はイベント詳細でも出す (未解放のときは伏せる)
  renderStagePreviewParty(unlocked);
  const lv = document.getElementById('stage-detail-lv-badge');
  const monster = document.getElementById('stage-detail-monsterlv');
  if (lv) lv.style.display = 'inline-flex';
  if (monster) monster.style.display = 'inline-flex';
  const discovery = document.getElementById('stage-detail-discovery');
  // 2026/12/05 変更(説明文の1行化): mood には、常時表示から外した元の紹介文をそのまま残す。
  const discoveryTexts: Record<number, { mood: string; hint: string }> = {
    101: { mood: '難破した大型帆船に巣くうカビの海賊団。腐った食材を武器に立ちふさがる。', hint: 'カビパン海賊・カビみかん砲手が待ち受ける。船長室でカビカビ船長に挑め！' },
    102: { mood: '廃線沿いの古倉庫に眠る期限切れ食材が暴れ出した。大佐を倒して在庫を一掃しよう。', hint: '期限切れ食材の兵士たちをかたづけ、たな卸し大佐を倒して倉庫を制圧しよう。' },
    103: { mood: 'パンとお菓子が生き物になった不思議な工房市場。屋台で買い物もできる。甘い香りの裏に手ごわいてきが潜む。', hint: 'シュークリームぼうずやキャンディツイストに注意。屋台では買い物と値引き交渉ができる！' },
    104: { mood: '冷凍食材が漂う宇宙ステーション回廊。アイスの精たちが中央管制室を守っている。', hint: 'いちごかき氷の精・ソフトクリームの精を越えて中央管制室へ。重力の渦に乗ると、浮かぶカプセルに手が届く。' },
    105: { mood: 'タケオに魚をあげすぎて、海の魚たちがうらみを持って集まってきた。', hint: 'さけにぎり坊や・まぐろ一太刀・えびフライ兵士を越えて、あおカニ大王を鎮めよう。' },
    // 周BV: 初回3幕は各幕3か所・短い形は4か所のため、数を固定で言わない
    106: { mood: '栄養のことを語り合う村で、うわさが1つ混ざってしまった。', hint: '証言を聞いて、村を調べて証拠を集め、うその証言に合う証拠を突きつけよう。' },
  };
  if (discovery) {
    const dt = discoveryTexts[stageNo] ?? { mood: 'イベントステージを探索しよう', hint: 'モンスターを弁当につめて仲間にしよう。' };
    discovery.className = 'stage-discovery has-preview event-discovery';
    discovery.style.display = '';
    // 判断に使える情報(解放条件・閉まっている日・待ち受ける敵)だけを出す。雰囲気文は説明文に任せる
    discovery.innerHTML = !unlocked
      ? `<div class="stage-discovery-label">解放条件</div><div class="stage-discovery-hint">${getEventStageUnlockHint(stageNo)}</div>`
      : !openToday
        ? `<div class="stage-discovery-label">イベントステージ情報</div><div class="stage-discovery-hint">🌙 きょうは閉まっているよ。つぎは${getEventNextOpenLabel(stageNo)}に開くよ（日曜は全部開くよ）。</div>`
        : `<div class="stage-discovery-label">イベントステージ情報</div><div class="stage-discovery-hint">${dt.hint}</div>`;
  }
  btnDepart.textContent = !unlocked ? '未解放' : !openToday ? 'きょうはお休み' : 'イベントへ出発';
  btnDepart.disabled = !unlocked || !openToday;
  updateDepartStomachState(unlocked && openToday);
  markStageDetailSwitched(`event:${stageNo}:${unlocked}:${openToday}`); // loop55島
  scheduleStagePreviewBossRetry(stageNo, () => {
    // 2026/12/26修正(周BT): メイン側の再撮影は画面表示中だけだが、イベント側は
    // 選択画面を閉じたあとも裏で選び直し、ジオラマ生成と詳細更新が走っていた。
    if (selectedEventStage && selectedEventStageNo === stageNo
      && document.getElementById('stage-select-screen')?.style.display === 'block') {
      selectDirectEventStage(stageNo, tileEl);
    }
  });
  if (stageDetailBarEl) stageDetailBarEl.classList.add('show');
}

/**
 * ステージをクリア済みかどうか (2026/12/03 追加: E-01)。
 * 判定は stage-cleared:N の記録、または次ステージが解放済み。
 * 2026/12/11 統一(試練まわりの仕様衝突点検): ステージ10だけ「次解放ではクリア扱いに
 * しない」例外があったため、試練を7つ終えてステージ11が開いてもステージ10のタイルが
 * 永遠に未クリア表示だった。ステージ10の目的は試練でステージ11を開くことなので、
 * ステージ11解放をもってステージ10クリアとみなす(村側 vtIsCleared とも一致する)。
 * ステージ10のボス撃破記録(stage-cleared:10)は存在しないため、判定は次解放に寄る。
 */
function isStageCleared(stageNo: number): boolean {
  const hasClearRecord = typeof openedChestIds !== 'undefined' && openedChestIds.has(`stage-cleared:${stageNo}`);
  const nextStage = (typeof STAGES !== 'undefined') ? STAGES.find(next => next.no === stageNo + 1) : undefined;
  return hasClearRecord || !!nextStage?.unlocked;
}
(window as any).isStageCleared = isStageCleared;

/**
 * 初期選択の項目を一覧の見える範囲へ入れる (2026/12/26 周BT)。
 * 後半ステージが初期選択でも一覧は先頭のままで、選ばれている項目が
 * 画面外にあり詳細と食い違って見えていた。画面が隠れている間は
 * 測れないため何もせず、開いた直後に呼び直す。
 */
function scrollSelectedStageItemIntoView(): void {
  // 一覧のスクロール容器はグリッドではなく左ペイン(#stage-list-pane)
  const pane = document.getElementById('stage-list-pane');
  const grid = stageSelectGridEl;
  if (!pane || !grid || pane.clientHeight <= 0) return;
  const sel = grid.querySelector('.stage-list-item.selected') as HTMLElement | null;
  if (!sel) return;
  const pr = pane.getBoundingClientRect();
  const sr = sel.getBoundingClientRect();
  if (sr.top >= pr.top && sr.bottom <= pr.bottom) return;
  pane.scrollTop += (sr.top - pr.top) - (pane.clientHeight - sr.height) / 2;
}

function renderStageSelectGrid(justSwitched = false) { // loop53島: メイン/イベントタブ切替だけ印を付ける
  if (justSwitched) {
    stageSelectGridEl.classList.remove('just-switched');
    void stageSelectGridEl.offsetWidth;
    stageSelectGridEl.classList.add('just-switched');
  }
  stageSelectGridEl.innerHTML = '';
  renderStageSelectObjective();
  if (stageSelectTab === 'event') {
    renderEventStageCard();
    scrollSelectedStageItemIntoView();
    return;
  }
  let firstSelectable: any = null;
  let firstItemEl: any = null;
  let lastUnlocked: any = null;
  let lastUnlockedItem: any = null;

  STAGES.forEach(st => {
    if (!st.unlocked) return;
    // 2026/11/19 追加: EXを隠している間は、EXの入口である「証の祭壇(ステージ10)」も一覧に出さない
    if (st.no === 10 && !window.FEATURE_FLAGS?.exStages) return;
    const item = document.createElement('div');
    const isCleared = isStageCleared(st.no);
    // 未発見の島 (発見ゲートが効いている間) は一覧でも名前を伏せる。
    // 船で探しに行くのが主役で、発見すると従来表示に戻る。
    const discoveryBlocked = typeof (window as any).isSailDiscoveryBlocked === 'function'
      && (window as any).isSailDiscoveryBlocked(st.no);
    // 2026/12/08 変更: まだ行けない (未発見の) ステージは一覧に出さない。
    // 船で見つけて上陸したら出るようになる (ステージの総数も分からなくなる)。
    if (discoveryBlocked) return;
    item.className = `stage-list-item${isCleared ? ' cleared' : ' current'}`;
    item.innerHTML = `
      <div class="stage-item-check${isCleared ? '' : ' current-check'}">${isCleared ? '✓' : st.no}</div>
      <div class="stage-item-text">${st.no}. ${st.name}</div>
    `;
    item.addEventListener('click', () => {
      if (!stageSelectOpen || isSelectScreenActionBlocked()) return; // 周DQ
      if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
      selectStage(st, item);
    });
    stageSelectGridEl.appendChild(item);
    lastUnlocked = st;
    lastUnlockedItem = item;

    if (stageSelectPreselectNo !== null && st.no === stageSelectPreselectNo) {
      firstSelectable = st;
      firstItemEl = item;
    } else if (selectedStage && selectedStage.no === st.no) {
      firstSelectable = st;
      firstItemEl = item;
    } else if (!firstSelectable && !isCleared) {
      firstSelectable = st;
      firstItemEl = item;
    }
  });

  if (!firstSelectable) {
    firstSelectable = lastUnlocked;
    firstItemEl = lastUnlockedItem;
  }

  // 初期選択（前回の選択、または最初の未クリアステージ）
  if (firstSelectable && firstItemEl) {
    selectStage(firstSelectable, firstItemEl);
  }
  scrollSelectedStageItemIntoView(); // 周BT: 選択項目を一覧の見える範囲へ
  stageSelectPreselectNo = null; // 初期選択に使ったら消す(タブ切替で選択が戻らない)
}

/**
 * ステージの解放条件文 (2026/12/11 追加)。
 * 解放判定そのもの (前のステージのボス撃破で次が開く。ステージ11は
 * 試練の必要数 EX_STAGES_NEEDED_FOR_STAGE11、EX非表示時はステージ10解放=
 * ステージ9クリア) と同じ定義から文を作る。表示と判定を食い違わせない。
 */
function getStageUnlockConditionText(stageNo: number): string {
  if (stageNo === 1) return 'さいしょから あそべるよ';
  if (stageNo === 11) {
    if (!window.FEATURE_FLAGS?.exStages) return 'ステージ9を クリアして解放';
    const needed = (typeof EX_STAGES_NEEDED_FOR_STAGE11 !== 'undefined') ? EX_STAGES_NEEDED_FOR_STAGE11 : 7;
    return `ステージ10の試練を${needed}つ乗り越えると解放`;
  }
  return `ステージ${stageNo - 1}を クリアして解放`;
}

function getStageUnlockHint(stageNo: number): string {
  return getStageUnlockConditionText(stageNo);
}

/**
 * 試練ゲートの進行目的 (2026/12/20追加・夜のバグ点検)。
 * ステージ9クリア後〜ステージ11解放前は、解放済み未クリアのメインステージが
 * 無いため「すべて攻略」と誤表示していた。ステージ10解放済み・ステージ11
 * 未解放・EX表示中なら、試練の進捗(x/必要数)を共通の目的として返す。
 * ステージ選択・やること帳・航行HUDはこの判定を共有する(表示を食い違わせない)。
 * 解放条件そのものは変えない。
 */
function getTrialGateObjectiveInfo(): { cleared: number; needed: number; label: string } | null {
  if (typeof window !== 'undefined' && !window.FEATURE_FLAGS?.exStages) return null;
  const stages: any[] = (typeof STAGES !== 'undefined' && STAGES) ? STAGES : [];
  const st10 = stages.find(s => s.no === 10);
  const st11 = stages.find(s => s.no === 11);
  if (!st10 || !st10.unlocked || !st11 || st11.unlocked) return null;
  const needed = (typeof EX_STAGES_NEEDED_FOR_STAGE11 !== 'undefined') ? EX_STAGES_NEEDED_FOR_STAGE11 : 7;
  const clearedRaw = (typeof exStageState !== 'undefined' && Array.isArray(exStageState))
    ? exStageState.filter(s => s.cleared).length : 0;
  const cleared = Math.min(clearedRaw, needed);
  return { cleared, needed, label: `ステージ10の試練（${cleared}/${needed}）` };
}
(window as any).getTrialGateObjectiveInfo = getTrialGateObjectiveInfo;

/**
 * つぎの目的の表示内容 (2026/12/11 追加)。
 * 次のステージ・次に開く島の解放条件・やること帳の近い目標を、
 * 解放/クリア判定とやること帳の定義からそのまま取る。
 * 未発見の島名は伏せ、未解放の島は名前を出さず条件だけを出す。
 */
function getNextObjectiveInfo(): { stageLabel: string; lockedLabel: string; todoLabel: string } {
  const stages: any[] = (typeof STAGES !== 'undefined' && STAGES) ? STAGES : [];
  const mainStages = stages.filter(s => s.no !== 10);
  const nextStage = mainStages.find(s => s.unlocked && !isStageCleared(s.no));
  let stageLabel = '';
  if (nextStage) {
    const discoveryBlocked = typeof (window as any).isSailDiscoveryBlocked === 'function'
      && (window as any).isSailDiscoveryBlocked(nextStage.no);
    stageLabel = discoveryBlocked
      ? `ステージ${nextStage.no}（船で探しに行こう）`
      : `${nextStage.no}. ${nextStage.name}`;
  }
  // 次に開く島: 最初の未解放ステージ (名前は伏せ、解放条件だけ出す)
  const nextLocked = stages.find(s => !s.unlocked);
  let lockedLabel = nextLocked
    ? `つぎの島は ${getStageUnlockConditionText(nextLocked.no)}`
    : '';
  if (!nextStage && mainStages.length > 0) {
    // 2026/12/20修正: 解放済み未クリアが無いだけでは「すべて攻略」ではない。
    // 試練ゲート中は試練の進捗、全メインクリア時のみ「すべて攻略」を出す。
    const trialGate = getTrialGateObjectiveInfo();
    if (trialGate) {
      stageLabel = trialGate.label;
    } else if (mainStages.every(s => isStageCleared(s.no))) {
      stageLabel = 'メインステージを すべて攻略';
    } else if (nextLocked) {
      // EX非表示で解放付け替え前など: 次の島の解放条件そのものを目的にする
      stageLabel = getStageUnlockConditionText(nextLocked.no);
      lockedLabel = '';
    }
  }
  // やること帳の近い目標: 受け取れる報酬を優先し、なければ進行中の最初の段
  let todoLabel = '';
  if (typeof todoEntries === 'function') {
    const entries = todoEntries();
    const claimable = entries.find(e => e.tiers.some(t => typeof isTodoTierClaimable === 'function' && isTodoTierClaimable(e, t)));
    if (claimable) {
      todoLabel = `やること帳：「${claimable.title}」の ごほうびが 受け取れるよ`;
    } else {
      const active = entries.find(e => e.state === 'active' && e.tiers.some(t => !t.achieved));
      if (active) {
        const tier = active.tiers.find(t => !t.achieved);
        todoLabel = `やること帳：${active.title}（${tier ? tier.label : ''}）`;
      }
    }
  }
  return { stageLabel, lockedLabel, todoLabel };
}

/** ステージ選択の「つぎの目的」バナーを更新する (2026/12/11 追加) */
function renderStageSelectObjective(): void {
  const el = document.getElementById('stage-select-objective');
  if (!el) return;
  if (stageSelectTab === 'event') {
    el.style.display = 'none';
    return;
  }
  const info = getNextObjectiveInfo();
  const lines: string[] = [];
  // 2026/12/16: 重複をなくし一言で分かる形に(つぎの目的だけ)
  // 2026/12/19: 初めての人にも次の一手が分かるよう、2行目に1つだけ添える。
  // 受け取れるごほうびがあればそれを優先し、なければ次の島の解放条件を出す。
  if (info.stageLabel) lines.push(`🎯 つぎは ${info.stageLabel}`);
  const second = info.todoLabel.includes('受け取れる') ? info.todoLabel : info.lockedLabel;
  if (second) lines.push(second);
  el.innerHTML = lines.map(line => `<div class="stage-objective-line">${line}</div>`).join('');
  el.style.display = lines.length > 0 ? '' : 'none';
}

function getStageCaution(stageNo: number): string {
  // 2026/12/11 追加(試練まわりの仕様衝突点検): ステージ10はメインステージでありながら
  // 試練の祭壇でもあるため、詳細でも試練の進捗を出す(祭壇・試練タブの表示と一致させる)。
  if (stageNo === 10 && typeof exStageState !== 'undefined' && Array.isArray(exStageState)) {
    const needed = (typeof EX_STAGES_NEEDED_FOR_STAGE11 !== 'undefined') ? EX_STAGES_NEEDED_FOR_STAGE11 : 7;
    const cleared = exStageState.filter(s => s.cleared).length;
    const st11 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 11) : null;
    return (st11 && st11.unlocked)
      ? `試練クリア ${cleared}/${exStageState.length}（ステージ11は解放ずみ）`
      : `試練クリア ${Math.min(cleared, needed)}/${needed}（${needed}つでステージ11が開く）`;
  }
  // 判断に使えるギミック・注意だけを出す。雰囲気文は説明文に任せる (2026/12/10 実機指摘)
  const cautions: Record<number, string> = {
    6: 'ギミック：潮の満ち引きで道や宝箱が変わります',
    7: 'ギミック：熱がたまりやすい島です。長居に注意',
    8: '注意：眠っている強敵が待ち構えています',
    11: 'ギミック：残り時間に注意。灯りを集めて進みます',
    12: 'ギミック：松明の順番と落とし穴に注意',
    13: '注意：見つからないように進む場面があります',
  };
  return cautions[stageNo] || '';
}

// 出発前パーティのアイコン列。メイン・イベントのどちらの詳細でも下部に出すため共通化した
// (2026/12/09: 折りたたみの中から下部アクションバーへ移した)
function renderStagePreviewParty(show: boolean): void {
  const partyRowEl = document.getElementById('stage-detail-party');
  const partyWrapEl = document.getElementById('stage-detail-party-wrap');
  if (!partyRowEl) return;
  partyRowEl.innerHTML = '';
  if (show && typeof TRAINER !== 'undefined' && typeof getFighterIconUrl === 'function') {
    const fighters = [TRAINER, ...party];
    const labelEl = partyWrapEl ? partyWrapEl.querySelector('.party-label') : null;
    if (labelEl) labelEl.textContent = `出発パーティ（${fighters.length}人）`;
    fighters.forEach(f => {
      const slot = document.createElement('div');
      slot.className = 'stage-detail-party-slot';
      slot.title = f.name || '';
      try {
        const img = document.createElement('img');
        img.src = getFighterIconUrl(f);
        img.alt = f.name || '';
        slot.appendChild(img);
      } catch (e) { /* アイコン生成エラー回避 */ }
      partyRowEl.appendChild(slot);
    });
    for (let i = fighters.length; i < MAX_PARTY + 1; i++) {
      const emptySlot = document.createElement('div');
      emptySlot.className = 'stage-detail-party-slot empty';
      partyRowEl.appendChild(emptySlot);
    }
    partyRowEl.style.display = 'flex';
    if (partyWrapEl) partyWrapEl.style.display = 'flex';
  } else {
    partyRowEl.style.display = 'none';
    if (partyWrapEl) partyWrapEl.style.display = 'none';
  }
}

// 胃袋0のとき、出発できないことが押す前に分かる形にする (2026/12/10 実機指摘)。
// ボタン自体は押せるままにして、押したら非常食の案内が出る従来の導線を保つ
function updateDepartStomachState(canDepart: boolean): void {
  const noteEl = document.getElementById('stage-depart-stomach-note');
  const empty = canDepart && typeof stamina !== 'undefined' && stamina <= 0;
  if (noteEl) noteEl.style.display = empty ? 'block' : 'none';
  btnDepart.classList.toggle('stomach-empty', empty);
}

// 2026/12/24 追加(ユーザー意見): 島の探索プレビューでボスをデカデカと見せる。
// ボスの種族は STAGE_BOSS_TYPE_IDX を正とし、表に無いステージ11(バーガー
// ファイター直接配置)だけ補う。ステージ10(証の祭壇)は単独ボスがいない
// ため null。素材そのままの原則は守り、色・顔・記号は足さない。
function getStagePreviewBossIdx(stageNo: number): number | null {
  // loop9: ステージ17は未クリアの間、最終形態(のこりび菌王 idx54)を
  // 見せず仮の姿(寄生虫ビブリオ idx68)を出す。クリア後は最終形態。
  // 名前札もこの関数経由なので姿と札が一致する。
  if (stageNo === 17) {
    return (typeof isStageCleared === 'function' && isStageCleared(17)) ? 54 : 68;
  }
  const map = (window as any).STAGE_BOSS_TYPE_IDX as Record<number, number> | undefined;
  const idx = map ? map[stageNo] : undefined;
  if (typeof idx === 'number') return idx;
  if (stageNo === 11) return 95; // バーガーファイター
  return null;
}
(window as any).getStagePreviewBossIdx = getStagePreviewBossIdx;
function getStagePreviewBossName(stageNo: number): string {
  const idx = getStagePreviewBossIdx(stageNo);
  if (idx === null) return '';
  const types = (window as any).ENEMY_TYPES as any[] | undefined;
  return types && types[idx] ? String(types[idx].name || '') : '';
}
// プレビュー下部の札に「ボス：○○」を出す。未解放・未発見では伏せる。
function renderStagePreviewBossPlate(stageNo: number, show: boolean): void {
  const el = document.getElementById('stage-detail-boss-name');
  if (!el) return;
  if (!show) { el.textContent = ''; el.style.display = 'none'; return; }
  // loop9: ステージ10(証の祭壇)は単独ボスがいない試練の場。札が空だと
  // 大きく見せた門番が誰か分からなかったため、試練の説明を出す。
  // 門番の姿そのものは変えない(姿変更は判断待ち)。
  if (stageNo === 10) {
    el.textContent = '試練：証をささげて、強くなったボスたちに挑む';
    el.style.display = '';
    return;
  }
  const name = getStagePreviewBossName(stageNo);
  el.textContent = name ? `ボス：${name}` : '';
  el.style.display = name ? '' : 'none';
}

// ボス素材の到着待ちで仮姿を撮った場合、少し待って同じステージを選び直し、
// 本来の姿へ撮り直す。素材の到着が遅い端末でも仮姿のまま固定しないよう、
// 最大15回(約30秒)まで待つ。
function scheduleStagePreviewBossRetry(stageNo: number, reselect: () => void): void {
  if ((window as any).__stagePreviewBossPending !== stageNo) return;
  const w = window as any;
  w.__stagePreviewBossRetryCount = (w.__stagePreviewBossRetryStage === stageNo)
    ? (w.__stagePreviewBossRetryCount || 0) + 1 : 1;
  w.__stagePreviewBossRetryStage = stageNo;
  if (w.__stagePreviewBossRetryCount > 15) return;
  const epochAtSchedule = stageSelectSaveEpoch; // 周DQ: 置き換え前の再撮影は捨てる
  setTimeout(() => {
    if (epochAtSchedule !== stageSelectSaveEpoch) return;
    reselect();
  }, 2000);
}

function selectStage(st: any, tileEl: any) {
  selectedEventStage = false;
  selectedEventStageNo = null;
  document.getElementById('stage-preview-hero')?.classList.remove('event-stage-preview');
  if (selectedStage && selectedStage.no !== st.no) {
    document.getElementById('stage-select-extra-details')?.removeAttribute('open');
  }
  document.querySelectorAll('.stage-list-item').forEach(d => d.classList.remove('selected'));
  if (tileEl) tileEl.classList.add('selected');
  selectedStage = st;
  // 「船で出航する」の出航港表示を選んだ島に合わせる (2026/12/10)
  if (typeof (window as any).refreshSailDepartButton === 'function') (window as any).refreshSailDepartButton();
  if (typeof (window as any).refreshMealSelectButton === 'function') (window as any).refreshMealSelectButton();
  const [c1, c2] = STAGE_THEME_COLORS[st.no] || STAGE_THEME_DEFAULT;

  // 発見ゲート (sailing.ts): 未発見の島は、名前・出現する敵・風景・説明などの
  // 詳細を伏せて「？？？」として出す。船で発見すると従来表示に戻る。
  // フラグOFF・未解放・海に無いステージ・発見済みでは常に false。
  const sailDiscoveryBlocked = st.unlocked
    && typeof (window as any).isSailDiscoveryBlocked === 'function'
    && (window as any).isSailDiscoveryBlocked(st.no);

  // 旧見出しバー互換
  const legacyBannerEl = document.getElementById('stage-detail-banner');
  if (legacyBannerEl) legacyBannerEl.style.background = `linear-gradient(150deg, ${c1}, ${c2})`;
  const legacyBossWrapEl = document.getElementById('stage-detail-boss-wrap');
  if (legacyBossWrapEl) legacyBossWrapEl.style.background = `linear-gradient(150deg, ${c1}, ${c2})`;

// 2026/11/09 追加: 各ステージの探索風景ジオラマ(マップ背景 + モンスター2体 + 右側アングルカメラ)
// 撮影結果キャッシュ stageDioramaUrlCache はモジュールスコープ(周CN)

// 各ステージの出現代表モンスター(ENEMY_TYPESのインデックス)
const STAGE_PREVIEW_MONSTERS: Record<number, [number, number]> = {
  1:  [0, 2],   // ケーキのしま: チョコドロップ, ドーナツリング (2026/12/11 変更: いちごタルト姫はフィールド出現が無いため実際に出現する種へ)
  2:  [6, 7],   // わがしのしま: 大福おばけ, たい焼き忍者
  3:  [10, 11], // フルーツパーラー: いちごスライム, パイナップル鎧武者
  4:  [14, 15], // カニ軍団: カニマン, ケガ二マン
  5:  [16, 91], // ぷかぷかいかの修行の場: 水しぶきの分身, ぷかぷかいか
  6:  [18, 19], // 魚介のしま: さけにぎり坊や, たこやき一舟ボンバー
  7:  [24, 26], // 焼肉のしま: ハンバーグ小僧, ニワトリ番長
  8:  [30, 31], // パン屋さんの島: くるくるクロワッサン, メロンパンぼうや
  9:  [36, 37], // カニロードの城: カニ衛兵隊長・壱, カニ衛兵隊長・弐
  10: [9, 20],  // 証の祭壇: 羊羹将軍(門番), まぐろ一太刀(loop9: 出現プールに合わせ整理)
  11: [95, 20],  // ？？？: バーガーファイター, まぐろ一太刀(2026/12/25 周AV: チョコドロップは出現プール[12,20,21,27,33,34]に無く、チップ表示が実態と違っていた)
  12: [5, 41],  // 不気味な森: 毒きのこ, マロンライダー
  13: [42, 32],  // 桜餅の記憶: ダークモンブラン, あんぱん地蔵(2026/12/25 周AV: はなみ団子三兄弟は出現プール[32,30,24,26,25]に無かった)
  14: [45, 43], // ひえひえの雪国: キーンとひめ, いちごかき氷の精
  15: [96, 46], // ほしがきの砂漠: パンプキンナイト, 干し柿ゴーレム
  16: [97, 49], // 龍のひげ飴の谷: わたあめおばけ, 杏仁豆腐の精
  17: [68, 56], // 最終決戦: 寄生虫ビブリオ(仮の姿), カビ系(loop9: 最終形態名は伏せる)
  101: [56, 57], // カビた難破船
  102: [61, 62], // 忘れられた倉庫
  103: [71, 72], // おかし工房の市場: シュークリームぼうず, キャンディツイスト(2026/12/04 専用化)
  104: [43, 44], // 星くず宇宙ステーション: いちごかき氷の精, ソフトクリームの精
  105: [18, 20], // 魚のうらみ: さけにぎり坊や, まぐろ一太刀
};

// 2026/11/17 追加: 「そのステージにモンスターが住んでいる」感じを出すための群れ(手前の2体のうしろに並ぶ)。
// ENEMY_TYPESのインデックス。ボス級は入れない。足りないステージは同じ種類を何体か並べる。
const STAGE_PREVIEW_CROWD: Record<number, number[]> = {
  1:  [2, 4, 0, 4],
  2:  [8, 6, 7],
  3:  [12, 10, 11],
  4:  [14, 15, 14, 15],
  5:  [16, 16, 91],
  6:  [20, 21, 22, 19],
  7:  [25, 27, 28, 24],
  8:  [32, 33, 34, 30],
  9:  [38, 36, 37],
  10: [21, 25, 24], // loop9: 出現プール(えびフライ兵士・ぎょうざ忍者・ハンバーグ小僧)
  11: [20, 21, 95], // 周AV: 出現プール内のまぐろ一太刀・えびフライ兵士
  12: [41, 5, 41],
  13: [32, 30, 42], // 周AV: 出現プール内のあんぱん地蔵・くるくるクロワッサン
  14: [43, 44, 43],
  15: [46, 47, 46],
  16: [49, 50, 49],
  17: [57, 58, 77], // loop9: カビ系・腐った食べ物(出現プール内)
  101: [56, 57, 58],
  102: [61, 62, 63],
  103: [71, 72, 30, 31], // 周AV: あんぱん地蔵(32)は市場プール[71,72,30,31,84]に無いためメロンパンぼうやへ
  104: [43, 44, 43, 44],
  105: [19, 21, 22, 18],
};

// 2026/11/25: 敵が「ばらばらに置かれた」印象にならないよう、ステージごとに
// 入口→道中→奥の3列を基本にした配置を持たせる。値は背景の道に沿ったXZ座標。
const STAGE_PREVIEW_FORMATIONS: Record<number, [number, number][]> = {
  1: [[-1.65, 0.75], [-0.55, 0.95], [0.55, 0.9], [1.6, 0.65], [-1.1, -0.45], [1.15, -0.35]],
  2: [[1.55, 0.65], [0.55, 0.95], [-0.45, 0.95], [-1.5, 0.7], [0.95, -0.4], [-0.95, -0.35]],
  3: [[-1.65, 0.6], [-0.55, 0.85], [0.55, 0.85], [1.65, 0.55], [-1.0, -0.5], [1.0, -0.45]],
  4: [[-1.55, 0.5], [-0.7, 0.85], [0.1, 0.95], [0.95, 0.85], [1.65, 0.45], [0, -0.45]],
  5: [[1.6, 0.55], [0.75, 0.9], [-0.1, 0.95], [-0.95, 0.8], [-1.65, 0.45], [0, -0.5]],
  6: [[-1.55, 0.7], [-0.55, 0.95], [0.55, 0.9], [1.55, 0.65], [-0.75, -0.4], [0.8, -0.35]],
  7: [[-1.55, 0.55], [-0.6, 0.85], [0.4, 0.95], [1.45, 0.65], [-0.9, -0.45], [0.85, -0.35]],
  8: [[1.55, 0.6], [0.65, 0.9], [-0.3, 0.9], [-1.45, 0.6], [0.95, -0.4], [-0.9, -0.35]],
  9: [[-1.5, 0.5], [-0.65, 0.85], [0.25, 0.95], [1.2, 0.8], [1.75, 0.35], [-0.15, -0.5]],
  10: [[-1.45, 0.65], [-0.5, 0.95], [0.5, 0.95], [1.45, 0.65], [-0.8, -0.4], [0.8, -0.4]],
  11: [[1.5, 0.65], [0.6, 0.95], [-0.35, 0.9], [-1.5, 0.55], [0.9, -0.45], [-0.9, -0.4]],
  12: [[-1.5, 0.6], [-0.65, 0.95], [0.15, 0.85], [1.15, 0.95], [1.65, 0.45], [-0.15, -0.5]],
  13: [[1.55, 0.6], [0.65, 0.9], [-0.25, 0.95], [-1.45, 0.65], [-0.9, -0.4], [0.95, -0.4]],
  14: [[-1.5, 0.6], [-0.55, 0.9], [0.45, 0.95], [1.55, 0.6], [-0.85, -0.45], [0.85, -0.4]],
  15: [[1.55, 0.55], [0.7, 0.9], [-0.2, 0.95], [-1.45, 0.6], [0.9, -0.4], [-0.9, -0.4]],
  16: [[-1.5, 0.55], [-0.6, 0.9], [0.35, 0.95], [1.45, 0.6], [-0.95, -0.4], [0.85, -0.38]],
};

const STAGE_PREVIEW_MAP_LABELS: Record<number, string> = {
  1: 'ケーキの小道', 2: '和菓子の庭', 3: 'フルーツ回廊', 4: '潮だまりの砦',
  5: '精霊の水路', 6: '港の荷揚げ場', 7: '熱い鉄板通り', 8: 'パン屋の路地',
  9: '深海城の大広間', 10: '試練の祭壇前', 11: '灯りの深淵', 12: '胞子の森道',
  13: '記憶の夕暮れ道', 14: '氷の回廊', 15: '干し柿砂丘', 16: '龍の谷の一本道',
  17: '菌王との最終決戦',
};

// 各ステージのカメラワーク設定(右側視点をベースに、ステージごとの世界観に合わせてバリエーションを持たせる)
interface StagePreviewCameraConfig {
  camPos: [number, number, number];
  lookAt: [number, number, number];
  fov: number;
  lightColor: number;
  hemiSky: number;
  hemiGround: number;
  m1Pos: [number, number, number];
  m1RotY: number;
  m2Pos: [number, number, number];
  m2RotY: number;
}

const DEFAULT_CAMERA_CONFIG: StagePreviewCameraConfig = {
  camPos: [2.9, 1.45, 2.7],
  lookAt: [0.1, 0.5, 0.1],
  fov: 40,
  lightColor: 0xfffaed,
  hemiSky: 0xffffff,
  hemiGround: 0x444455,
  m1Pos: [0.45, 0, 0.45],
  m1RotY: -Math.PI * 0.25,
  m2Pos: [-0.85, 0, -0.2],
  m2RotY: -Math.PI * 0.15,
};

const STAGE_PREVIEW_CAMERA_CONFIGS: Record<number, StagePreviewCameraConfig> = {
  // ステージ1: ケーキのしま (右斜め・親しみやすいアイレベル)
  1: {
    camPos: [2.8, 1.4, 2.7], lookAt: [0.1, 0.5, 0.1], fov: 40,
    lightColor: 0xfff6ec, hemiSky: 0xffe8f0, hemiGround: 0x553344,
    m1Pos: [0.45, 0, 0.45], m1RotY: -Math.PI * 0.25,
    m2Pos: [-0.85, 0, -0.2], m2RotY: -Math.PI * 0.15,
  },
  // ステージ2: わがしのしま (左斜め見下ろし・月明かりと和菓子庭園の優雅なアイソメ風)
  2: {
    camPos: [-2.9, 1.85, 2.7], lookAt: [0.1, 0.45, 0.0], fov: 38,
    lightColor: 0xfff8ee, hemiSky: 0xeef5f0, hemiGround: 0x334433,
    m1Pos: [-0.4, 0, 0.35], m1RotY: Math.PI * 0.25,
    m2Pos: [0.75, 0, -0.25], m2RotY: Math.PI * 0.12,
  },
  // ステージ3: フルーツパーラーのしま (右サイド・シネマティック横長パノラマビュー)
  3: {
    camPos: [3.6, 1.1, 0.9], lookAt: [-0.1, 0.5, 0.0], fov: 42,
    lightColor: 0xfff2dc, hemiSky: 0xfff5e6, hemiGround: 0x4a3250,
    m1Pos: [0.55, 0, 0.15], m1RotY: -Math.PI * 0.35,
    m2Pos: [-0.6, 0, -0.4], m2RotY: -Math.PI * 0.2,
  },
  // ステージ4: カニ軍団のしま (正面寄りローアングル・甲殻の砦と荒波に立ち向かう迫力)
  4: {
    camPos: [0.2, 0.82, 3.2], lookAt: [0.0, 0.7, 0.0], fov: 43,
    lightColor: 0xfffaea, hemiSky: 0xe6f2ff, hemiGround: 0x223344,
    m1Pos: [0.55, 0, 0.2], m1RotY: -Math.PI * 0.12,
    m2Pos: [-0.55, 0, -0.15], m2RotY: Math.PI * 0.12,
  },
  // ステージ5: 海の精霊の修行の場 (海の精霊の神々しい全身と水しぶきの分身が美しく収まるアングル)
  5: {
    camPos: [1.8, 1.35, 3.2], lookAt: [0.0, 0.75, 0.0], fov: 40,
    lightColor: 0xdff4ff, hemiSky: 0xd6f0ff, hemiGround: 0x1a2e40,
    m1Pos: [0.7, 0, 0.3], m1RotY: -Math.PI * 0.22,
    m2Pos: [-0.45, 0, -0.1], m2RotY: -Math.PI * 0.08,
  },
  // ステージ6: 魚介のしま (ハイアングル鳥瞰・みなとの潮風と広がる荷揚げ場を見下ろす)
  6: {
    camPos: [2.2, 2.35, 2.8], lookAt: [0.0, 0.35, -0.1], fov: 39,
    lightColor: 0xfffaed, hemiSky: 0xedf7ff, hemiGround: 0x334440,
    m1Pos: [0.5, 0, 0.35], m1RotY: -Math.PI * 0.28,
    m2Pos: [-0.65, 0, -0.3], m2RotY: -Math.PI * 0.14,
  },
  // ステージ7: 焼肉のしま (左サイド・熱気と煙が立ち込める迫力の鉄板ローアングル)
  7: {
    camPos: [-2.8, 0.85, 2.1], lookAt: [0.1, 0.65, -0.1], fov: 44,
    lightColor: 0xffe2cc, hemiSky: 0xffd8c0, hemiGround: 0x552211,
    m1Pos: [-0.4, 0, 0.45], m1RotY: Math.PI * 0.26,
    m2Pos: [0.75, 0, -0.1], m2RotY: Math.PI * 0.16,
  },
  // ステージ8: パン屋さんの島 (正面寄り・焼きたてショーケースを覗き込むような温かみ)
  8: {
    camPos: [0.7, 1.25, 3.1], lookAt: [0.0, 0.5, 0.0], fov: 40,
    lightColor: 0xfff3db, hemiSky: 0xfffaea, hemiGround: 0x4a3824,
    m1Pos: [0.5, 0, 0.25], m1RotY: -Math.PI * 0.18,
    m2Pos: [-0.6, 0, -0.2], m2RotY: Math.PI * 0.14,
  },
  // ステージ9: カニロードの城 (右奥へ続く深海城内アングル・重厚な衛兵の威圧感)
  9: {
    camPos: [2.85, 0.9, 2.3], lookAt: [-0.1, 0.72, 0.0], fov: 45,
    lightColor: 0xebd6ff, hemiSky: 0x2d1a38, hemiGround: 0x140a1c,
    m1Pos: [0.4, 0, 0.35], m1RotY: -Math.PI * 0.24,
    m2Pos: [-0.75, 0, -0.2], m2RotY: -Math.PI * 0.15,
  },
  // ステージ10: 証の祭壇 (正面・鳥居と祭壇の奥行きを見せる厳かなシンメトリー構図)
  10: {
    camPos: [0.05, 1.35, 3.4], lookAt: [0.0, 0.55, 0.0], fov: 37,
    lightColor: 0xf5eeff, hemiSky: 0xeee6fa, hemiGround: 0x332840,
    m1Pos: [0.5, 0, 0.1], m1RotY: -Math.PI * 0.15,
    m2Pos: [-0.5, 0, -0.25], m2RotY: Math.PI * 0.12,
  },
  // ステージ11: ？？？ (左斜め・漆黒の闇に浮かび上がるドラマチックな灯火スポットライト)
  11: {
    camPos: [-2.3, 1.2, 2.5], lookAt: [0.1, 0.52, -0.1], fov: 38,
    lightColor: 0xfff0aa, hemiSky: 0x3a3045, hemiGround: 0x110c18,
    m1Pos: [-0.3, 0, 0.35], m1RotY: Math.PI * 0.22,
    m2Pos: [0.7, 0, -0.2], m2RotY: Math.PI * 0.15,
  },
  // ステージ12: 不気味な森 (右奥・木陰の隙間からモンスターと目が合うサスペンス風アングル)
  12: {
    camPos: [3.2, 1.3, 2.2], lookAt: [-0.1, 0.58, -0.1], fov: 41,
    lightColor: 0xddf0e6, hemiSky: 0x22382e, hemiGround: 0x15241d,
    m1Pos: [0.5, 0, 0.35], m1RotY: -Math.PI * 0.3,
    m2Pos: [-0.7, 0, -0.25], m2RotY: -Math.PI * 0.16,
  },
  // ステージ13: 桜餅の記憶 (左斜め・夕暮れの逆光があたたかく差し込むエモーショナルビュー)
  13: {
    camPos: [-2.4, 1.35, 2.7], lookAt: [0.1, 0.52, 0.0], fov: 39,
    lightColor: 0xffe2ba, hemiSky: 0xffc499, hemiGround: 0x48242e,
    m1Pos: [-0.35, 0, 0.35], m1RotY: Math.PI * 0.24,
    m2Pos: [0.75, 0, -0.2], m2RotY: Math.PI * 0.14,
  },
  // ステージ14: ひえひえの雪国 (右手前・澄んだ冷気が白く光る明るいアングル)
  14: {
    camPos: [2.7, 1.25, 2.6], lookAt: [-0.1, 0.55, -0.1], fov: 40,
    lightColor: 0xdff3ff, hemiSky: 0xbfe3ff, hemiGround: 0x5a7a96,
    m1Pos: [0.45, 0, 0.35], m1RotY: -Math.PI * 0.26,
    m2Pos: [-0.7, 0, -0.2], m2RotY: -Math.PI * 0.14,
  },
  // ステージ15: ほしがきの砂漠 (左斜め・かわいた金色の光)
  15: {
    camPos: [-2.5, 1.3, 2.6], lookAt: [0.1, 0.55, -0.05], fov: 40,
    lightColor: 0xffe0a8, hemiSky: 0xffd49a, hemiGround: 0x7a5a30,
    m1Pos: [-0.4, 0, 0.35], m1RotY: Math.PI * 0.24,
    m2Pos: [0.7, 0, -0.2], m2RotY: Math.PI * 0.14,
  },
  // ステージ16: 龍のひげ飴の谷 (正面やや下から・赤い熱気に浮かぶ最終章のアングル)
  16: {
    camPos: [0.4, 1.0, 3.0], lookAt: [0.0, 0.62, -0.1], fov: 42,
    lightColor: 0xffb08a, hemiSky: 0xff8f6a, hemiGround: 0x3a1a18,
    m1Pos: [0.55, 0, 0.35], m1RotY: -Math.PI * 0.2,
    m2Pos: [-0.7, 0, -0.2], m2RotY: Math.PI * 0.16,
  },
  101: { camPos: [2.7, 1.5, 3.4], lookAt: [0, .62, 0], fov: 36, lightColor: 0xd9ffe9, hemiSky: 0x9bc8b1, hemiGround: 0x20352e, m1Pos: [.48, 0, .25], m1RotY: -.25, m2Pos: [-.62, 0, -.18], m2RotY: -.12 },
  102: { camPos: [3.0, 1.8, 3.8], lookAt: [0, .58, 0], fov: 34, lightColor: 0xffe7bd, hemiSky: 0xb8c5d1, hemiGround: 0x343b45, m1Pos: [.46, 0, .2], m1RotY: -.2, m2Pos: [-.58, 0, -.18], m2RotY: -.1 },
  103: { camPos: [2.8, 1.45, 3.2], lookAt: [0, .58, 0], fov: 35, lightColor: 0xfff0cf, hemiSky: 0xffd7aa, hemiGround: 0x624334, m1Pos: [.45, 0, .22], m1RotY: -.24, m2Pos: [-.62, 0, -.2], m2RotY: -.15 },
  104: { camPos: [2.9, 1.7, 3.7], lookAt: [0, .62, 0], fov: 34, lightColor: 0xd6f3ff, hemiSky: 0x7da9d1, hemiGround: 0x17243b, m1Pos: [.46, 0, .2], m1RotY: -.2, m2Pos: [-.62, 0, -.16], m2RotY: -.12 },
  105: { camPos: [2.8, 1.4, 3.3], lookAt: [0, .6, 0], fov: 35, lightColor: 0xcff4ff, hemiSky: 0x8fd4e8, hemiGround: 0x1e3a44, m1Pos: [.46, 0, .22], m1RotY: -.22, m2Pos: [-.6, 0, -.18], m2RotY: -.14 },
};

// 2026/12/24 追加(ユーザー指摘): ステージをクリアしたら探索プレビューの
// ボスは黒いシルエットではなく本来の姿で出す。未クリア・未解放はシルエット。
// イベント(101〜105)は各イベントのクリア記録で判定する。セーブ形式は不変。
function isStagePreviewBossRevealed(stageNo: number): boolean {
  if (stageNo >= 101 && stageNo <= 105) {
    const garden = typeof (window as any).getEventGardenSaveState === 'function'
      ? (window as any).getEventGardenSaveState() : null;
    if (!garden) return false;
    if (stageNo === 101) return !!(garden.bossCleared || (garden.wreckClears || 0) >= 1);
    if (stageNo === 102) return (garden.warehouseClears || 0) >= 1;
    if (stageNo === 103) return (garden.marketClears || 0) >= 1;
    if (stageNo === 104) return (garden.stationClears || 0) >= 1;
    return (garden.fishGrudgeClears || 0) >= 1;
  }
  return typeof isStageCleared === 'function' && isStageCleared(stageNo);
}

// 2026/12/24 追加(ユーザー指摘「ちゃんと戦闘の構えをとってくださいね」):
// 生成直後(クリップ0秒)は直立・Tポーズの素材があるため、戦闘の待機と
// 同じ経路で少し進めて構えの姿勢で撮る。ファイター系は拳のガード構え
// (攻撃の溜め)まで進め、手組みモデルは腕を前に構える。
function poseStagePreviewBoss(model: any): void {
  try {
    const ud = model.userData || {};
    if (ud.fighterPunchBones && typeof (window as any).updateFoodMonsterMixer === 'function') {
      ud.atkAnim = { start: 0, duration: 1200, type: 'normal', isEnemy: true };
      for (let ms = 0; ms <= 420; ms += 60) (window as any).updateFoodMonsterMixer(model, ms);
      delete ud.atkAnim;
    } else {
      // 2026/12/25 実機指摘: ジンジャーブレッド将軍は待機クリップ0.6秒時点で
      // 頭だけ横を向き、顔が見えなかった。構えは進めたまま頭だけ正面へ戻す。
      const isGinger = ud.foodMonsterKey === 'gingerbreadMan';
      const mixers = [ud.foodMixer, ud.dragonMixer, ud.golemMixer, ud.behemothMixer];
      mixers.forEach((mixer: any) => {
        if (mixer && typeof mixer.update === 'function') {
          // 戦闘の待機が始まって少し経った姿勢で撮る
          // ジンジャーは骨名が無く頭だけ戻せないため、顔が正面の早い時点で撮る
          for (let i = 0; i < (isGinger ? 6 : 10); i++) mixer.update(0.06);
        }
      });
      if (ud.armL && ud.armR) {
        // 元の角度に足す(絶対値で上書きすると部品が外れるモデルがある)
        ud.armL.rotation.x += -0.55;
        ud.armR.rotation.x += -0.55;
        ud.armL.rotation.z += -0.25;
        ud.armR.rotation.z += 0.25;
      }
    }
    // わずかに前へ重心を置き、棒立ちではなく向き合う構えに見せる
    model.rotation.x += 0.05;
  } catch (e) { /* 構えが付けられなくても待機姿勢のまま撮る */ }
}

function getStagePreviewDioramaUrl(stageNo: number): string | null {
  if (typeof THREE === 'undefined' || typeof document === 'undefined') return null;
  const revealBoss = isStagePreviewBossRevealed(stageNo);
  const cacheKey = `${stageNo}:${revealBoss ? 'real' : 'silhouette'}`;
  if (stageDioramaUrlCache[cacheKey]) return stageDioramaUrlCache[cacheKey];

  const enemyTypes = (window as any).ENEMY_TYPES;
  if (!enemyTypes) return null;

  const pair = STAGE_PREVIEW_MONSTERS[stageNo] || [0, 2];
  const type1 = enemyTypes[pair[0]];
  const type2 = enemyTypes[pair[1]];
  if (!type1 || !type2) return null;

  // 2026/12/16 修正(モーション点検ループ41): 撮影途中で例外が出ると
  // 成功経路の破棄に到達せず、使い捨てレンダラーのWebGLコンテキストが
  // GC待ちで積み上がっていた(ステージ詳細を開くたび再試行される)。
  // 例外経路でも解放できるよう、レンダラーとcanvasをtryの外で持つ。
  let dioramaRenderer: any = null;
  let dioramaCanvas: HTMLCanvasElement | null = null;
  try {
    // 2026/11/17: 高解像度ディスプレイで約1000px幅に引き伸ばされるので、それに合わせて大きく撮る(以前は480x180でぼやけていた)
    // 2026/12/09: プレビュー枠が高くなったため、縦も増やしてキャラが大きく見える比率にした
    const width = 1080;
    const height = 460;
    const canvas = document.createElement('canvas');
    dioramaCanvas = canvas;
    canvas.width = width;
    canvas.height = height;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    dioramaRenderer = renderer;
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // 2026/12/24 修正(ユーザー指摘「色も変じゃない？」): ここだけ
    // ACESFilmic + sRGBEncoding で、戦闘・島(LinearEncoding + NoToneMapping)
    // と色の出方が違い、白っぽく薄く見えていた。本編と同じ設定にそろえる。
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputEncoding = THREE.LinearEncoding;
    // 2026/12/03 追加(cu): 撮影中だけ台帳に載せる(ロスト時の数表示用)。撮り終わったら外す。
    if (typeof (window as any).gameRuntime?.registerWebglContext === 'function') (window as any).gameRuntime.registerWebglContext('ジオラマ', canvas);

    const cfg = STAGE_PREVIEW_CAMERA_CONFIGS[stageNo] || DEFAULT_CAMERA_CONFIG;
    const scene = new THREE.Scene();
    // 2026/12/24 変更(ユーザー指摘「シルエットの大きさバラバラじゃない？」):
    // ステージごとにカメラ距離・角度が違い、同じ表示高さでも小さく・
    // 見下ろしで潰れて見えるボスがあった。全ステージ共通の目線カメラに
    // そろえ、ボスがフィールドに立って向き合う構図で撮る。色と光だけ
    // ステージ設定(cfg)から引き継ぐ。
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 40);
    camera.position.set(1.05, 1.3, 4.35);
    camera.lookAt(0, 0.92, 0);

    // ステージの世界観に合わせたライティング。強さは戦闘(hemi0.71+sun0.52)・
    // 島(hemi0.78+sun0.48)と同程度にし、白飛びで色が薄くならないようにする
    // (以前は hemi1.25+dir1.2+rim0.55 で本編の2倍以上明るかった)。
    const hemi = new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGround, stageNo >= 100 ? 0.85 : 0.78);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(cfg.lightColor, stageNo >= 100 ? 0.6 : 0.52);
    dir.position.set(4, 6, 3);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.left = -5; dir.shadow.camera.right = 5;
    dir.shadow.camera.top = 5; dir.shadow.camera.bottom = -5;
    dir.shadow.camera.far = 20;
    dir.shadow.bias = -0.002;
    scene.add(dir);
    // 2026/12/08 改善: 奥からのリムライトでモンスターの輪郭を立たせる
    const rim = new THREE.DirectionalLight(cfg.lightColor, 0.22);
    rim.position.set(-3, 2.5, -4);
    scene.add(rim);

    // ステージごとのマップ背景(床 + 壁)
    const themeNo = stageNo;
    const theme = (typeof (window as any).MAZE_VISUAL_THEMES !== 'undefined')
      ? (window as any).MAZE_VISUAL_THEMES[themeNo] || (window as any).MAZE_VISUAL_THEMES[1]
      : null;
    const floorColor = theme?.floor || 0xdd88aa;
    const wallColor = theme?.wall || 0xbb5577;
    // 背景(空)とかすみ: ステージの明るい色と影色を混ぜて、奥行きが出るようにする
    // 2026/12/10 修正(実機指摘): 霧が白っぽく濃くて島の形が読み取れなかったため、
    // 空の色を影色寄りに深くし、霧は島の範囲(カメラから約9以内)にはほぼ掛からない距離へ退けた。
    // 全ステージ同じ基準で、遠くの海だけがやわらかくかすむ
    const skyColor = new THREE.Color(theme?.light || '#ffe1bc').lerp(new THREE.Color(theme?.shade || '#c98270'), 0.62);
    renderer.setClearColor(skyColor, 1);
    scene.fog = new THREE.Fog(skyColor, 9, 26);
    // 2026/12/08 改善: 空のグラデーションと島の土台・海で「島」らしく見せる
    try {
      const skyCanvas = document.createElement('canvas');
      skyCanvas.width = 4; skyCanvas.height = 128;
      const sctx = skyCanvas.getContext('2d');
      if (sctx) {
        const grad = sctx.createLinearGradient(0, 0, 0, 128);
        const top = new THREE.Color(theme?.light || '#ffe1bc');
        const horizon = skyColor.clone().lerp(new THREE.Color('#ffffff'), 0.10);
        grad.addColorStop(0, '#' + top.getHexString());
        grad.addColorStop(0.62, '#' + horizon.getHexString());
        grad.addColorStop(1, '#' + skyColor.getHexString());
        sctx.fillStyle = grad;
        sctx.fillRect(0, 0, 4, 128);
        const skyTex = new THREE.CanvasTexture(skyCanvas);
        const skyPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(40, 16),
          new THREE.MeshBasicMaterial({ map: skyTex, fog: false }),
        );
        skyPlane.position.set(0, 4.5, -11);
        scene.add(skyPlane);
      }
    } catch (_) { /* 空は単色でも成立する */ }
    // 島の土台(逆円錐)と海
    const islandBase = new THREE.Mesh(
      new THREE.CylinderGeometry(4.6, 1.1, 1.6, 24),
      new THREE.MeshStandardMaterial({ color: theme?.shade || '#c98270', roughness: 0.95, flatShading: true }),
    );
    islandBase.position.y = -0.82;
    scene.add(islandBase);
    const sea = new THREE.Mesh(
      new THREE.CircleGeometry(16, 32),
      new THREE.MeshStandardMaterial({ color: 0x3fa8d8, roughness: 0.35, metalness: 0.1, transparent: true, opacity: 0.92 }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.55; // 島の縁の外に海が見える高さ(以前は低すぎて床に隠れていた)
    scene.add(sea);

    // 地面(島の上面)。2026/12/24 修正(ユーザー感想「背景殺風景すぎない？」):
    // 14x14の平面が海も島の土台も覆い、空と床の2色だけになっていた。
    // 丸い島の上面にして、奥と左右に海と島の縁が見えるようにする。
    const floorGeo = new THREE.CircleGeometry(5.4, 40);
    const floorMat = new THREE.MeshStandardMaterial({ color: floorColor, roughness: 0.85 });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, -0.01, -0.6);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);
    // 島の縁(砂浜・崖のふち)。地面と海の境目を読み取れるようにする
    const islandRim = new THREE.Mesh(
      new THREE.RingGeometry(5.05, 5.42, 40),
      new THREE.MeshStandardMaterial({ color: theme?.accent || '#fff0d4', roughness: 0.9 }),
    );
    islandRim.rotation.x = -Math.PI / 2;
    islandRim.position.set(0, 0.0, -0.6);
    islandRim.receiveShadow = true;
    scene.add(islandRim);
    // ゆかのタイル目地。以前は線が強く、未完成のデバッグ用グリッドのように
    // 見えていたため、ステージの床色を主役にして目地は控えめにする。
    // 2026/12/24 整理(ユーザー指示「オブジェクトも整理してください」):
    // 床のタイル目地はデバッグ用グリッドに見えるため置かない。
    const gridLines = new THREE.GridHelper(14, 14, theme?.mortar || '#8b5146', theme?.mortar || '#8b5146');
    gridLines.position.y = 0.002;
    (gridLines.material as any).transparent = true;
    (gridLines.material as any).opacity = 0;
    gridLines.visible = false;
    scene.add(gridLines);

    // 背景の壁。以前の高さ2.4の箱壁は、画面の大半を単色で埋めて
    // 「グリッドの部屋」に見せてしまっていた。低い縁石・建物の土台程度にし、
    // 奥の空とランドマークが見える高さへ下げる。
    const wallGeo = new THREE.BoxGeometry(2.2, 0.6, 0.72);
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.75 });
    // 奥の低い縁だけを残し、左右の箱壁はボスと重なるため置かない
    const wallPositions: [number, number, number][] = []; // 箱壁はベンチに見えるため置かない
    // 低い壁の上に、ステージの差し色のふちどりを置く。
    const capGeo = new THREE.BoxGeometry(2.28, 0.12, 0.8);
    const capMat = new THREE.MeshStandardMaterial({ color: theme?.accent || '#fff0d4', roughness: 0.6 });
    wallPositions.forEach(pos => {
      const w = new THREE.Mesh(wallGeo, wallMat);
      w.position.set(...pos);
      scene.add(w);
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(pos[0], pos[1] + 0.3 + 0.06, pos[2]);
      scene.add(cap);
    });

    // 手前から奥へ続く探索ルートを1本置く。敵を隠さない低い床面なので、
    // 「どこを歩く島なのか」と「背景の壁」を同時に読み取りやすくする。
    const routeMat = new THREE.MeshStandardMaterial({
      color: theme?.shade || '#c98270',
      roughness: 0.92,
      transparent: true,
      opacity: 0.3,
    });
    const route = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 6.4), routeMat);
    route.rotation.x = -Math.PI / 2;
    route.position.set(0, 0.006, 0.15);
    scene.add(route);
    const routeEdgeMat = new THREE.MeshStandardMaterial({ color: theme?.accent || '#fff0d4', roughness: 0.8, transparent: true, opacity: 0 }); // 縁の線は散らかるため出さない
    [-1.72, 1.72].forEach(x => {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.025, 4.8), routeEdgeMat);
      edge.position.set(x, 0.025, -0.25);
      route.add(edge);
    });

    // 背景が「共通の壁」に見えないよう、各ステージの地形記号を奥に置く。
    // 敵を隠さないよう低く・左右に寄せ、床の道筋と一緒にテーマを伝える。
    const landmark = new THREE.Group();
    const accentMat = new THREE.MeshStandardMaterial({ color: theme?.accent || '#fff0d4', roughness: 0.58 });
    const shadeMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.78 });
    const addLandmarkBox = (x: number, y: number, z: number, sx: number, sy: number, sz: number, mat = accentMat) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      landmark.add(mesh);
    };
    const addLandmarkCrystal = (x: number, z: number, color = theme?.accent || '#fff0d4') => {
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, emissive: color, emissiveIntensity: 0.18 });
      const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), mat);
      mesh.position.set(x, 0.38, z);
      mesh.scale.y = 1.45;
      landmark.add(mesh);
    };
    const addLandmarkTree = (x: number, z: number) => {
      addLandmarkBox(x, 0.42, z, 0.14, 0.84, 0.14, shadeMat);
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), accentMat);
      crown.position.set(x, 0.95, z);
      crown.scale.y = 0.8;
      landmark.add(crown);
    };
    const addLandmarkArch = (x: number, z: number, color = theme?.accent || '#fff0d4') => {
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.62 });
      addLandmarkBox(x - 0.48, 0.65, z, 0.13, 1.3, 0.13, mat);
      addLandmarkBox(x + 0.48, 0.65, z, 0.13, 1.3, 0.13, mat);
      addLandmarkBox(x, 1.25, z, 1.1, 0.14, 0.13, mat);
    };
    // 2026/12/24 修正(ユーザー感想「背景殺風景すぎない？ただかなり良くなったぞ」):
    // 整理しすぎて空と床の2色になっていたため、島らしい背景を戻す。
    // ただしボスと重なる中央の小物の散らかりは戻さない。配置は
    // 「奥の島影・空の雲と太陽/月」「左右奥のステージ別目印」
    // 「左右手前の低い地面の模様」の3層だけにし、中央(|x|<2.6)は空ける。
    const wallShape = theme?.wallShape || 'frosting';
    const lightMat = new THREE.MeshStandardMaterial({ color: theme?.light || '#ffe1bc', roughness: 0.9 });
    const mortarMat = new THREE.MeshStandardMaterial({ color: theme?.mortar || '#8b5146', roughness: 0.9 });
    const addScenery = (geo: any, mat: any, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      landmark.add(mesh);
      return mesh;
    };
    // 奥の島影(丘の稜線)。ボスの後ろでも頭より上には出さず、奥行きだけ作る
    ([[-5.6, -7.5, 3.4, 1.5], [-1.8, -8.2, 4.2, 1.15], [2.2, -8.0, 4.6, 1.35], [5.8, -7.4, 3.2, 1.7]] as [number, number, number, number][]).forEach(([x, z, r, h]) => {
      addScenery(new THREE.SphereGeometry(1, 18, 12), shadeMat, x, -0.25, z, r, h, r * 0.55);
    });
    // 空: 雲と太陽/月。暗いステージは月と星、明るいステージは太陽
    const cloudMat = new THREE.MeshBasicMaterial({ color: theme?.light || '#ffe1bc', transparent: true, opacity: 0.75, fog: false });
    ([[-4.6, 3.6, -9.5, 1.15], [3.9, 4.1, -9.8, 1.35], [0.4, 4.7, -10.2, 0.9]] as [number, number, number, number][]).forEach(([x, y, z, s]) => {
      ([[0, 0, 1], [0.75, -0.08, 0.72], [-0.72, -0.1, 0.66]] as [number, number, number][]).forEach(([dx, dy, ds]) => {
        const puff = addScenery(new THREE.SphereGeometry(0.55, 14, 10), cloudMat, x + dx * s, y + dy * s, z, s * ds * 1.5, s * ds * 0.55, 0.4);
        puff.castShadow = false;
      });
    });
    const darkSky = [9, 10, 11, 16, 17, 101, 104].indexOf(stageNo) >= 0;
    const orb = addScenery(
      new THREE.CircleGeometry(darkSky ? 0.42 : 0.55, 24),
      new THREE.MeshBasicMaterial({ color: darkSky ? '#f4f0ff' : (theme?.accent || '#fff0d4'), fog: false }),
      darkSky ? -4.4 : 4.5, 3.55, -10.4,
    );
    orb.castShadow = false;
    if (darkSky) {
      const starMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, fog: false });
      ([[-5.8, 4.4], [-2.6, 4.9], [-0.8, 4.1], [1.6, 4.8], [3.4, 4.3], [5.6, 4.9], [6.3, 3.6], [-6.4, 3.3]] as [number, number][]).forEach(([x, y]) => {
        const star = addScenery(new THREE.CircleGeometry(0.055, 8), starMat, x, y, -10.4);
        star.castShadow = false;
      });
    }
    // 左右奥のステージ別目印。形は迷宮テーマの壁形状に合わせる
    const addTree = (x: number, z: number, s: number, crownMat = accentMat) => {
      addScenery(new THREE.CylinderGeometry(0.07 * s, 0.1 * s, 0.95 * s, 8), mortarMat, x, 0.47 * s, z);
      addScenery(new THREE.SphereGeometry(0.5 * s, 12, 10), crownMat, x, 1.22 * s, z, 1, 0.88, 1);
      addScenery(new THREE.SphereGeometry(0.34 * s, 10, 8), crownMat, x + 0.34 * s, 0.98 * s, z + 0.08, 1, 0.85, 1);
    };
    const addSpire = (x: number, z: number, s: number, mat = accentMat) => {
      const spire = addScenery(new THREE.ConeGeometry(0.34 * s, 1.7 * s, 7), mat, x, 0.85 * s, z);
      spire.rotation.z = x < 0 ? 0.07 : -0.07;
      addScenery(new THREE.ConeGeometry(0.22 * s, 1.05 * s, 7), mat, x + (x < 0 ? -0.42 : 0.42) * s, 0.52 * s, z + 0.15);
    };
    const addTower = (x: number, z: number, s: number) => {
      addScenery(new THREE.CylinderGeometry(0.42 * s, 0.5 * s, 1.9 * s, 10), shadeMat, x, 0.95 * s, z);
      addScenery(new THREE.ConeGeometry(0.62 * s, 0.75 * s, 10), accentMat, x, 2.25 * s, z);
      addScenery(new THREE.BoxGeometry(0.2 * s, 0.34 * s, 0.06), lightMat, x, 1.35 * s, z + 0.46 * s);
    };
    const addHouse = (x: number, z: number, s: number) => {
      addScenery(new THREE.BoxGeometry(1.15 * s, 0.85 * s, 0.9 * s), lightMat, x, 0.42 * s, z);
      const roof = addScenery(new THREE.ConeGeometry(0.95 * s, 0.62 * s, 4), accentMat, x, 1.15 * s, z);
      roof.rotation.y = Math.PI / 4;
      addScenery(new THREE.BoxGeometry(0.28 * s, 0.5 * s, 0.06), mortarMat, x, 0.25 * s, z + 0.47 * s);
    };
    const addCrates = (x: number, z: number, s: number) => {
      addScenery(new THREE.BoxGeometry(0.85 * s, 0.85 * s, 0.85 * s), shadeMat, x, 0.42 * s, z);
      const top = addScenery(new THREE.BoxGeometry(0.62 * s, 0.62 * s, 0.62 * s), accentMat, x + 0.18 * s, 1.15 * s, z);
      top.rotation.y = 0.35;
      addScenery(new THREE.CylinderGeometry(0.3 * s, 0.34 * s, 0.8 * s, 10), mortarMat, x + (x < 0 ? -0.75 : 0.75) * s, 0.4 * s, z + 0.2);
    };
    const addMast = (x: number, z: number, s: number) => {
      addScenery(new THREE.CylinderGeometry(0.06 * s, 0.08 * s, 2.5 * s, 8), mortarMat, x, 1.25 * s, z);
      const sail = addScenery(new THREE.ConeGeometry(0.62 * s, 1.55 * s, 3), lightMat, x + 0.42 * s, 1.55 * s, z, 1, 1, 0.16);
      sail.rotation.z = 0.12;
      addScenery(new THREE.BoxGeometry(1.5 * s, 0.34 * s, 0.55 * s), shadeMat, x, 0.18 * s, z);
    };
    const addPlanet = (x: number, z: number, s: number) => {
      addScenery(new THREE.SphereGeometry(0.55 * s, 16, 12), accentMat, x, 1.85 * s, z);
      const ring = addScenery(new THREE.TorusGeometry(0.85 * s, 0.07 * s, 8, 28), lightMat, x, 1.85 * s, z);
      ring.rotation.x = Math.PI / 2.4;
      ring.rotation.y = 0.3;
    };
    // 左右に大きめ1つ+小さめ1つずつ。中央のボスとは重ならない位置だけ
    const sideSpots: [number, number, number][] = [[-3.55, -2.9, 1.15], [3.55, -2.9, 1.15], [-4.35, -1.7, 0.8], [4.35, -1.7, 0.8]];
    sideSpots.forEach(([x, z, s], i) => {
      if (wallShape === 'bamboo' || wallShape === 'canopy') addTree(x, z, s, i % 2 ? accentMat : shadeMat);
      else if (wallShape === 'berry-arch') addTree(x, z, s, i % 2 ? shadeMat : accentMat);
      else if (wallShape === 'crystal' || wallShape === 'ice-spire' || wallShape === 'icicle') addSpire(x, z, s, i % 2 ? lightMat : accentMat);
      else if (wallShape === 'flame' || wallShape === 'candy-ridge' || wallShape === 'mold-spire') addSpire(x, z, s, i % 2 ? shadeMat : accentMat);
      else if (wallShape === 'coral' || wallShape === 'shell-ridge' || wallShape === 'bone-ridge') addSpire(x, z, s * 0.85, i % 2 ? accentMat : shadeMat);
      else if (wallShape === 'battlement' || wallShape === 'shrine-roof') addTower(x, z, s * 0.92);
      else if (wallShape === 'bread' || wallShape === 'oven-arch' || wallShape === 'frosting') addHouse(x, z, s);
      else if (wallShape === 'storage-rack') addCrates(x, z, s);
      else if (wallShape === 'ship-hull') addMast(x, z, s);
      else if (wallShape === 'orbit') { if (i < 2) addPlanet(x, z, s); else addSpire(x, z, s * 0.8, shadeMat); }
      else if (wallShape === 'dune' || wallShape === 'dune-ridge') {
        addScenery(new THREE.SphereGeometry(1, 14, 10), shadeMat, x, -0.12, z, 1.25 * s, 0.5 * s, 0.8 * s);
        addTree(x + (x < 0 ? 0.5 : -0.5), z + 0.3, s * 0.72, accentMat);
      } else addTree(x, z, s);
    });
    // 左右手前の地面の模様(低い円の重なり)。ボスの足元には置かない
    const patchMat = new THREE.MeshStandardMaterial({ color: theme?.shade || '#c98270', roughness: 0.95, transparent: true, opacity: 0.35 });
    const patchAccentMat = new THREE.MeshStandardMaterial({ color: theme?.accent || '#fff0d4', roughness: 0.95, transparent: true, opacity: 0.3 });
    ([[-3.1, 0.9, 0.85], [3.2, 0.7, 0.95], [-3.9, -0.5, 0.7], [4.0, -0.7, 0.75], [-2.85, -1.6, 0.6], [2.9, -1.8, 0.65]] as [number, number, number][]).forEach(([x, z, r], i) => {
      const patch = addScenery(new THREE.CircleGeometry(r, 20), i % 2 ? patchAccentMat : patchMat, x, 0.008, z, 1, 1, 0.62);
      patch.rotation.x = -Math.PI / 2;
      patch.castShadow = false;
    });
    // 道の両脇の飛び石。歩く道として読める程度に控えめに置く
    [-2.05, -0.9, 0.35, 1.55].forEach((z, i) => {
      [-1.62, 1.62].forEach(x => {
        const stone = addScenery(new THREE.CircleGeometry(0.21, 12), i % 2 ? patchAccentMat : patchMat, x, 0.01, z, 1, 1, 0.72);
        stone.rotation.x = -Math.PI / 2;
        stone.castShadow = false;
      });
    });
    scene.add(landmark);

    // 2026/12/24 変更(ユーザー意見): 探索プレビューはボスだけをデカデカと、
    // 黒いシルエットで見せる。道中の敵は出さない。単独ボスのいない
    // ステージ10(証の祭壇)だけ、代表の門番を同じ形で見せる。
    const bossIdx = getStagePreviewBossIdx(stageNo) ?? pair[0];
    const bossType = bossIdx !== null ? enemyTypes[bossIdx] : null;
    let bossModel: any = null;
    if (bossType && typeof bossType.build === 'function') {
      try { bossModel = bossType.build(); } catch (e) { bossModel = null; }
    }
    // 黒いシルエット化(未クリアのみ)。切り抜き(alphaTest)だけ元の材質から
    // 引き継ぎ、板が残らないようにする。霧は受ける設定にして、フィールドの
    // 奥行きになじませる(ボスまでの距離ではほぼ効かない)。
    const toSilhouetteModel = (model: any) => {
      model.traverse((o: any) => {
        if (!o || !o.isMesh) return;
        // loop22: 内蔵接地影は黒円板化せず隠す
        if (o.userData?.isGroundShadow || o.name === 'ground-shadow' || o.name === 'character-contact-shadow') { o.visible = false; return; }
        o.castShadow = true;
        const toSilhouette = (mat: any) => new THREE.MeshBasicMaterial({
          color: 0x1a1420,
          fog: true,
          // 2026/12/24 修正: 骨変形(skinning)を引き継がないと、構えを付けても
          // bind pose(Tポーズ・胴だけの姿)で描かれてしまう
          skinning: !!(mat && mat.skinning),
          // loop16: 半透明層(シロップ・窓)まで残すと二重輪郭になるため不透明化
          transparent: false,
          opacity: 1,
          alphaTest: mat && typeof mat.alphaTest === 'number' ? mat.alphaTest : 0,
          alphaMap: mat && mat.alphaTest > 0 ? (mat.alphaMap || mat.map || null) : null,
          side: mat && mat.side !== undefined ? mat.side : THREE.FrontSide,
        });
        o.material = Array.isArray(o.material) ? o.material.map(toSilhouette) : toSilhouette(o.material);
      });
    };
    if (bossModel) {
      // 戦闘の構えを付けてから大きさを測る(構えで広がった分も含める)
      poseStagePreviewBoss(bossModel);
      const measuredBoss = bossModel.userData && bossModel.userData.measuredSize;
      const bossBox = measuredBoss ? null : new THREE.Box3().setFromObject(bossModel);
      const bossH = measuredBoss ? measuredBoss.height
        : Math.max(0.1, bossBox.max.y - bossBox.min.y);
      const bossW = measuredBoss ? measuredBoss.width
        : Math.max(0.1, bossBox.max.x - bossBox.min.x);
      const bossD = measuredBoss ? measuredBoss.depth
        : Math.max(0.1, bossBox.max.z - bossBox.min.z);
      // loop9: モデルは rotation.y=0.22 回転するため、正面幅だけでなく
      // 奥行きの投影分も幅上限に含める(横広・奥深いボスのはみ出し防止)。
      const bossProjectedW = bossW * Math.cos(0.22) + bossD * Math.sin(0.22);
      // 2026/12/24 変更(ユーザー指摘): 全ボスの表示高さを2.0にそろえて
      // デカデカと見せる。横に広いボス(カニロード等)だけ幅4.6で頭打ちにし、
      // PC・スマホ横持ちの切り取りでも全体が収まる範囲で最大にする。
      const bossScaleComp = ({ 5: 1.05, 10: 1.1, 12: 1.25, 14: 1.2, 17: 1.15, 101: 1.1, 104: 1.2 } as Record<number, number>)[stageNo] || 1;
      // loop7: 補正倍率は高さ2.0の目標にだけ掛け、幅4.8・高さ上限2.3は
      // 補正で超えないようにする
      const bossScale = Math.min(2.0 * bossScaleComp / bossH, 4.8 / bossProjectedW, 2.3 / bossH);
      bossModel.scale.multiplyScalar(bossScale);
      bossModel.position.set(0, 0, 0);
      // カメラへ少し斜めに体を向け、フィールドで向き合う感じにする
      bossModel.rotation.y = 0.22;
      if (!measuredBoss && bossBox) {
        // 手組みモデルは足元・中心のずれを寄せて地面に立たせる。
        // loop7: 中心オフセットは回転させてから位置へ入れる(回転後の中心ずれ防止)
        const offsetX = -(bossBox.min.x + bossBox.max.x) / 2 * bossScale;
        const offsetZ = -(bossBox.min.z + bossBox.max.z) / 2 * bossScale;
        const rotCos = Math.cos(bossModel.rotation.y);
        const rotSin = Math.sin(bossModel.rotation.y);
        bossModel.position.x = offsetX * rotCos + offsetZ * rotSin;
        bossModel.position.y = -bossBox.min.y * bossScale;
        bossModel.position.z = -offsetX * rotSin + offsetZ * rotCos;
      }
      bossModel.traverse((o: any) => { if (o && o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      if (!revealBoss) toSilhouetteModel(bossModel);
      scene.add(bossModel);
    }

    // ボスだけを見せるため、代表てきは出さない。ボスの組み立てに失敗した
    // ときだけ、従来の代表てき2体へ戻して空の風景にしない。
    const m1 = bossModel ? null : (type1.build ? type1.build() : null);
    if (m1) {
      m1.position.set(...cfg.m1Pos);
      m1.rotation.y = cfg.m1RotY;
      m1.traverse((o: any) => { if (o && o.isMesh) o.castShadow = true; });
      if (!revealBoss) toSilhouetteModel(m1);
      scene.add(m1);
    }
    const m2 = bossModel ? null : (type2.build ? type2.build() : null);
    if (m2) {
      m2.position.set(...cfg.m2Pos);
      m2.rotation.y = cfg.m2RotY;
      m2.traverse((o: any) => { if (o && o.isMesh) o.castShadow = true; });
      if (!revealBoss) toSilhouetteModel(m2);
      scene.add(m2);
    }

    // ---- 2026/11/17: 住んでいる感じ ----
    // (a) 足もとの影 → 「そこに立っている」感じ
    // (b) 手前の2体のうしろに、同じステージの仲間たちを散らして並べる
    // (c) 地面に差し色の小さな落ちもの(クリームのつぶ・木の実など)を散らす
    const crowd = new THREE.Group();
    scene.add(crowd);
    try { // 群れの組み立てで失敗しても、背景と手前の2体だけの画像は出せるようにする
    let seed = (stageNo * 9301 + 49297) % 233280;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const addBlobShadow = (obj: any) => {
      const box = new THREE.Box3().setFromObject(obj);
      let sx = box.max.x - box.min.x, sz = box.max.z - box.min.z;
      let shadowCx = (box.max.x + box.min.x) / 2, shadowCz = (box.max.z + box.min.z) / 2;
      const measuredBlob = obj.userData && obj.userData.measuredSize;
      if (measuredBlob) {
        sx = measuredBlob.width * (Math.abs(obj.scale && obj.scale.x) || 1);
        sz = measuredBlob.depth * (Math.abs(obj.scale && obj.scale.z) || 1);
        shadowCx = obj.position.x + (measuredBlob.centerX || 0) * (Math.abs(obj.scale && obj.scale.x) || 1);
        shadowCz = obj.position.z;
      }
      const r = Math.max(0.2, Math.max(sx, sz) * 0.5 * 0.95);
      const blob = new THREE.Mesh(new THREE.CircleGeometry(r, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.14 /* loop22: 実影と重なる丸影を薄める */, depthWrite: false }));
      blob.scale.set(1, 0.62, 1); // 接地感が出るよう奥行き方向へ潰した楕円影にする
      blob.rotation.x = -Math.PI / 2;
      blob.position.set(shadowCx, 0.012, shadowCz);
      crowd.add(blob);
    };
    if (bossModel) addBlobShadow(bossModel);
    if (m1) addBlobShadow(m1);
    if (m2) addBlobShadow(m2);

    const camX = camera.position.x, camZ = camera.position.z;
    const mainSpots: [number, number][] = [[cfg.m1Pos[0], cfg.m1Pos[2]], [cfg.m2Pos[0], cfg.m2Pos[2]]];
    const crowdSpots: [number, number][] = STAGE_PREVIEW_FORMATIONS[stageNo] || [[-1.7, 0.8], [1.6, 0.8], [-0.9, -0.45], [0.9, -0.45]];
    const crowdList = bossModel ? [] : (STAGE_PREVIEW_CROWD[stageNo] || []);
    let spotIdx = 0;
    crowdList.forEach((typeIdx) => {
      // ボスは中央に大きく1体だけ。群れに小さい重複を混ぜない
      if (bossModel && typeIdx === bossIdx) return;
      const ct = enemyTypes[typeIdx];
      if (!ct || typeof ct.build !== 'function') return;
      // 手前の2体と近すぎる場所は飛ばす
      let spot: [number, number] | null = null;
      while (spotIdx < crowdSpots.length) {
        const cand = crowdSpots[spotIdx++]!;
        if (mainSpots.every(ms => Math.hypot(ms[0] - cand[0], ms[1] - cand[1]) > 0.95)) { spot = cand; break; }
      }
      if (!spot) return;
      let cm: any = null;
      try { cm = ct.build(); } catch (e) { cm = null; }
      if (!cm) return;
      // 大きすぎる個体はおさえる
      const measuredCrowd = cm.userData && cm.userData.measuredSize;
      const h = measuredCrowd ? measuredCrowd.height
        : new THREE.Box3().setFromObject(cm).getSize(new THREE.Vector3()).y;
      const sc = (h > 1.7 ? 1.7 / h : 1) * (0.88 + rnd() * 0.12);
      cm.scale.multiplyScalar(sc);
      cm.position.set(spot[0], 0, spot[1]);
      // 道の上で同じ方向を向く。わずかな差だけ残して、敵の群れとして見せる。
      cm.rotation.y = Math.atan2(camX - spot[0], camZ - spot[1]) + (rnd() - 0.5) * 0.28;
      crowd.add(cm);
      addBlobShadow(cm);
    });

    // 2026/12/24 整理: 地面の散らかった落ちものは置かない(ボスを主役にする)
    } catch (crowdErr) { console.warn('Stage crowd failed:', crowdErr); }
    renderer.render(scene, camera);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9); // 背景を塗りつぶしたので、PNGより軽いJPEGで十分
    // 素材キャラ(ニワトリ番長・くるくるクロワッサン・毒きのこ等)が
    // 読み込み前の手組み姿で写っていたらキャッシュに固定しない。
    // 素材が届けば次回表示で素材姿の風景に撮り直される。
    const hasAssetFallback = [bossModel, m1, m2].concat(crowd.children).some((m: any) =>
      m && typeof (window as any).isAssetFallbackCapture === 'function'
      && (window as any).isAssetFallbackCapture(m));
    if (!hasAssetFallback) stageDioramaUrlCache[cacheKey] = dataUrl;
    // ボス素材がまだ届いていない仮姿(卵型)で撮れたら、呼び出し側に知らせて
    // 素材到着後に撮り直してもらう。シルエットでも仮姿のまま固定しない。
    (window as any).__stagePreviewBossPending = hasAssetFallback ? stageNo : null;

    // リソース破棄
    renderer.dispose();
    // 2026/12/03 追加(cu): dispose() だけでは WebGL コンテキストは解放されない。
    // 撮り終わったら forceContextLoss() で明示的に返す。しないとステージ詳細を
    // 開くたびにコンテキストが GC 待ちで積み上がる。canvas はこの関数のローカルで、以後は使わない。
    try { if (typeof renderer.forceContextLoss === 'function') renderer.forceContextLoss(); } catch (e) { /* noop */ }
    if (typeof (window as any).gameRuntime?.unregisterWebglContext === 'function') (window as any).gameRuntime.unregisterWebglContext(canvas);
    floorGeo.dispose();
    floorMat.dispose();
    wallGeo.dispose();
    wallMat.dispose();
    route.geometry.dispose();
    routeMat.dispose();
    routeEdgeMat.dispose();
    route.traverse((o: any) => { if (o !== route) o.geometry?.dispose?.(); });
    crowd.traverse((o: any) => { o.geometry?.dispose?.(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => m?.dispose?.()); });
    landmark.traverse((o: any) => { o.geometry?.dispose?.(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => m?.dispose?.()); });
    islandRim.geometry.dispose();
    (islandRim.material as any).dispose();
    accentMat.dispose();
    shadeMat.dispose();
    capGeo.dispose();
    capMat.dispose();
    gridLines.geometry.dispose();
    (gridLines.material as any).dispose();
    if (bossModel) bossModel.traverse((o: any) => { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => m?.dispose?.()); });
    if (m1) m1.traverse((o: any) => { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => m?.dispose?.()); });
    if (m2) m2.traverse((o: any) => { o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => m?.dispose?.()); });

    return dataUrl;
  } catch (e) {
    console.warn('Diorama render failed:', e);
    // 成功経路と同じくコンテキストを明示的に返し、台帳からも外す
    if (dioramaRenderer) {
      try { dioramaRenderer.dispose(); } catch (disposeErr) { /* noop */ }
      try { if (typeof dioramaRenderer.forceContextLoss === 'function') dioramaRenderer.forceContextLoss(); } catch (disposeErr) { /* noop */ }
    }
    if (dioramaCanvas && typeof (window as any).gameRuntime?.unregisterWebglContext === 'function') {
      (window as any).gameRuntime.unregisterWebglContext(dioramaCanvas);
    }
    return null;
  }
}

  // イベントタブの直接プレビューからも同じ高解像度ジオラマを使う。
  (window as any).getStagePreviewDioramaUrl = getStagePreviewDioramaUrl;

  // 上部ワイド風景プレビュー (STAGE_BG_IMAGES & 3Dマップジオラマ)
  // 未発見の間は風景も敵の姿も見せない (ジオラマ自体を生成しない)
  const scenePreviewEl = document.getElementById('stage-detail-scene-preview');
  const bgImage = st.unlocked && !sailDiscoveryBlocked && typeof STAGE_BG_IMAGES !== 'undefined' ? STAGE_BG_IMAGES[st.no] : null;
  const dioramaUrl = st.unlocked && !sailDiscoveryBlocked ? getStagePreviewDioramaUrl(st.no) : null;
  const activeBg = dioramaUrl || bgImage;

  if (scenePreviewEl) {
    scenePreviewEl.style.setProperty('--stage-diorama', activeBg ? `url('${activeBg}')` : 'none'); // loop11
    scenePreviewEl.style.background = activeBg
      ? `url('${activeBg}') center 40%/cover no-repeat`
      : `radial-gradient(circle at 50% 30%, rgba(255,255,255,0.4), transparent 60%), linear-gradient(135deg, ${c1}, ${c2})`;
    restartStagePreviewReveal(scenePreviewEl, `stage:${st.no}`, !!activeBg);
    const span = scenePreviewEl.querySelector('span');
    if (span) span.textContent = !st.unlocked ? '🔒 ？？？' : sailDiscoveryBlocked ? '？？？' : '島の探索風景';
  }
  document.getElementById('stage-preview-hero')?.classList.toggle('stage-preview-locked', !st.unlocked);

  // 画像内の敵を見落としても、出現敵を名前で確認できるようにする。
  const enemyListEl = document.getElementById('stage-preview-enemy-list');
  const mapLabelEl = document.getElementById('stage-preview-map-label');
  const enemiesHeadingEl = document.getElementById('stage-preview-enemies-heading-text');
  if (enemiesHeadingEl) enemiesHeadingEl.textContent = 'このステージに出現';
  if (mapLabelEl) mapLabelEl.textContent = !st.unlocked || sailDiscoveryBlocked ? '？？？' : (STAGE_PREVIEW_MAP_LABELS[st.no] || '探索マップ');
  if (enemyListEl) {
    const enemyTypes = (window as any).ENEMY_TYPES || [];
    const pair: number[] = STAGE_PREVIEW_MONSTERS[st.no] || [];
    const uniqueIndices = Array.from(new Set(pair.concat(STAGE_PREVIEW_CROWD[st.no] || [])));
    enemyListEl.innerHTML = st.unlocked && !sailDiscoveryBlocked && uniqueIndices.length
      ? uniqueIndices.slice(0, 5).map((idx: number, index: number) => {
          const enemy = enemyTypes[idx];
          const name = enemy?.name || '？？？';
          const role = index < 2 ? '代表てき' : '道中にも出現';
          return `<span class="stage-preview-enemy-chip ${index < 2 ? 'featured' : ''}"><strong>${name}</strong><small>${role}</small></span>`;
        }).join('')
      : '<span class="stage-preview-enemy-locked">？？？</span>';
  }

  // ステージごとの風景モチーフ (ジオラマ画像がある場合は非表示にしてクリアに見せる)
  const stageArtEl = document.getElementById('stage-preview-art');
  const stageArtSymbols: Record<number, string[]> = {
    1: ['🍰', '🍓', '🍬'], 2: ['🎋', '🍡', '🌙'], 3: ['🍊', '🍹', '🍇'],
    4: ['🦀', '⚓', '🌊'], 5: ['🪸', '💎', '🫧'], 6: ['🐟', '🛟', '📦'],
    7: ['🔥', '🍳', '🥩'], 8: ['🥖', '🍞', '🔥'], 9: ['🏰', '🦀', '🕯️'],
    10: ['⛩️', '🕯️', '💜'], 11: ['🌑', '🏮', '✨'], 12: ['🌳', '🍄', '🌿'],
    13: ['🍠', '🌇', '🌸'],
  };
  if (stageArtEl) {
    if (dioramaUrl || sailDiscoveryBlocked || !st.unlocked) {
      stageArtEl.style.display = 'none';
    } else {
      stageArtEl.style.display = '';
      stageArtEl.dataset.stage = String(st.no);
      stageArtEl.style.setProperty('--stage-art-light', c1 ?? '');
      stageArtEl.style.setProperty('--stage-art-dark', c2 ?? '');
      stageArtSymbols[st.no]?.forEach((symbol, index) => {
        const prop = stageArtEl.querySelector(`.stage-art-prop-${['left', 'center', 'right'][index]}`);
        if (prop) prop.textContent = symbol;
      });
    }
  }

  // タイトルプレート
  const titleNameEl = document.getElementById('stage-detail-name');
  if (titleNameEl) {
    titleNameEl.textContent = !st.unlocked
      ? `ステージ${st.no} （未解放）`
      : sailDiscoveryBlocked ? `${st.no}. ？？？` : `${st.no}. ${st.name}`;
  }
  // 大きく見せたボスが誰か分かるよう、札の右にボス名を出す(未解放・未発見は伏せる)
  renderStagePreviewBossPlate(st.no, !!st.unlocked && !sailDiscoveryBlocked);
  scheduleStagePreviewBossRetry(st.no, () => {
    if (selectedStage && selectedStage.no === st.no
      && document.getElementById('stage-select-screen')?.style.display === 'block') {
      selectStage(st, tileEl);
    }
  });

  // 推奨Lv/登場モンスターLv帯
  const lvBadgeEl    = document.getElementById('stage-detail-lv-badge');
  const monsterLvEl  = document.getElementById('stage-detail-monsterlv');
  const cautionEl     = document.getElementById('stage-detail-caution');
  const staminaCostEl = document.getElementById('stage-detail-stamina-cost');
  // 2026/12/17 変更(実機指摘): 出発前に胃袋の残りが見える形にする
  if (staminaCostEl) staminaCostEl.textContent = `${typeof stamina === 'number' ? stamina : 0} / ${typeof MAX_STAMINA !== 'undefined' ? MAX_STAMINA : 5}`;

  if (st.unlocked && !sailDiscoveryBlocked && typeof getStageLevelInfo === 'function') {
    const lv = getStageLevelInfo(st.no);
    if (lvBadgeEl) {
      lvBadgeEl.textContent = `推奨 Lv.${lv.recommended}`;
      lvBadgeEl.style.display = 'inline-flex';
    }
    if (monsterLvEl) {
      monsterLvEl.textContent = `登場モンスター： Lv.${lv.minLv}〜${lv.maxLv}`;
      monsterLvEl.style.display = 'inline-flex';
    }
  } else {
    if (lvBadgeEl) lvBadgeEl.style.display = 'none';
    if (monsterLvEl) monsterLvEl.style.display = 'none';
  }

  if (cautionEl) {
    const caution = st.unlocked && !sailDiscoveryBlocked ? getStageCaution(st.no) : '';
    cautionEl.textContent = caution;
    cautionEl.style.display = caution ? 'block' : 'none';
  }

  // 説明文
  // 未発見の間はステージ説明 (島のテーマが分かる文) 自体を出さず、
  // 船で探しに行く案内だけを出す (発見ゲートは selectStage の冒頭で判定済み)。
  const descEl = document.getElementById('stage-detail-desc');
  if (descEl) {
    descEl.textContent = !st.unlocked
      ? `🔒 ${getStageUnlockHint(st.no)}`
      : sailDiscoveryBlocked
        ? '⛵ まだ見つけていない島。港から船で出航して、探しに行こう。'
        : st.desc;
  }

  // ステージ情報は判断に使えるものだけにする (登場モンスターLv・ギミック注意)。
  // 雰囲気文の食材ヒントは説明文と重なるため出さない (2026/12/10 実機指摘)
  const discoveryEl = document.getElementById('stage-detail-discovery');
  if (discoveryEl) {
    discoveryEl.innerHTML = '';
    discoveryEl.className = 'stage-discovery';
    discoveryEl.style.display = 'none';
  }

  // 出発ボタン
  btnDepart.textContent = !st.unlocked ? '条件を満たしてね' : sailDiscoveryBlocked ? '船で探しに行こう' : '出発する';
  btnDepart.disabled    = !st.unlocked;
  updateDepartStomachState(!!st.unlocked && !sailDiscoveryBlocked);

  // 出発前パーティアイコン
  renderStagePreviewParty(!!st.unlocked);

  markStageDetailSwitched(`stage:${st.no}:${st.unlocked}:${sailDiscoveryBlocked}`); // loop55島
  if (stageDetailBarEl) stageDetailBarEl.classList.add('show');
}

// ポップアップを閉じる(互換性維持)
const btnStageDetailClose = document.getElementById('btn-stage-detail-close');
if (btnStageDetailClose) {
  btnStageDetailClose.addEventListener('click', () => {
    if (stageDetailBarEl) stageDetailBarEl.classList.remove('show');
    document.querySelectorAll('.stage-list-item').forEach(d => d.classList.remove('selected'));
    selectedStage = null;
  });
}
if (stageDetailBarEl) {
  stageDetailBarEl.addEventListener('click', (e) => {
    if (e.target === stageDetailBarEl && btnStageDetailClose) btnStageDetailClose.click();
  });
}

/* ---------------------------------------------------------
   ステージ入場時の「出発処理」の共通化 (2026/12/06 追加・船移動 Phase 0.5)
   船移動の設計 (ship-sailing-proposal.md 第4.1章) では、胃袋などの消費は
   「出航時」ではなく「ステージ入場時」の単位で実行する。従来は出発ボタン
   (btnDepart) のハンドラに直書きされていた処理群を、船経由の上陸でも
   同じ順序・同じ内容で呼べるよう、2つの関数に切り出した:
     prepareStageEntryDeparture() … 鮮度tick + 胃袋0の門番 (非常食/案内)
     commitStageEntryDeparture()  … 胃袋消費 + 食中毒判定 + 回廊リセット
   メニュー経由の呼び出し順序は従来と完全に同じ (prepare → 各種チェック →
   setup関数の解決 → commit → カットシーン)。食事の消費 (consumeActiveMeal)
   だけは従来どおり遷移の締め側 (カットシーン終了時 / 上陸の暗転時) で呼ぶ。
   チュートリアルガード (guardTutorialPortDeparture) はメニュー経由専用:
   船移動はステージ1クリア後に解放されるため、序盤の誘導とは競合しない。
--------------------------------------------------------- */
interface StageEntryDepartureRequest {
  kind: 'main' | 'event';
  /** main: ステージ番号。event: 101〜104 */
  stageNo: number | null;
}

/**
 * 入場前の門番。鮮度を進め、胃袋が空なら非常食の会話を出すか案内して false。
 * true が返った場合だけ、呼び出し側は入場を続けてよい。
 */
function prepareStageEntryDeparture(): boolean {
  if (typeof regenStamina === 'function') regenStamina();
  if (typeof tickAllFreshness === 'function') tickAllFreshness();
  if (typeof stamina !== 'undefined' && stamina <= 0) {
    // 2026/12/09 変更: 胃袋0のときは確認フロー(冷蔵庫の子を食べる導入/非常食の購入確認)を出す。
    // 回復したら、もう一度「出発する」を押してもらう。
    if (typeof startStomachEmptyGuidance === 'function' && startStomachEmptyGuidance()) {
      return false;
    }
    const helpMsg = (typeof getStomachDepletedHelpMessage === 'function')
      ? getStomachDepletedHelpMessage()
      : '胃袋が空っぽ……ボックスの子を食べるか、非常食で満たそう';
    showToast(helpMsg);
    if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel();
    return false;
  }
  return true;
}

/** 入場の確定処理。胃袋の消費・食中毒の発動判定・学びの回廊の再挑戦リセット。 */
function commitStageEntryDeparture(req: StageEntryDepartureRequest): void {
  // 2026/12/11 追加(獲得台帳): この入場で得たものをクリア結果に全部出すため、
  // 入場時点の控えを取る。ボスラッシュ・無限の島は開始側で専用ラベルに差し替える。
  if (typeof window !== 'undefined' && typeof (window as any).beginStageRunLedger === 'function') {
    (window as any).beginStageRunLedger({ kind: req.kind, stageNo: req.stageNo });
  }
  if (typeof consumeStamina === 'function') consumeStamina(STAMINA_COST_STAGE);
  // 食中毒システム (2026/08/01 追加): ステージへの入場タイミングで、食べたときに
  // 内部で確定させておいた食中毒の発動判定を行う (12_食中毒システム シート item2)
  if (typeof onDepartForFoodPoison === 'function') onDepartForFoodPoison();
  // 2026/08/11 追加: ステージへ入場するたびに「学びの回廊、挑戦済みフラグ」を
  // リセットする。これにより、1階に再入場すれば回廊の鳥居がまた出るようになる
  // (逆に言うと、同じ1階に居続ける間は一度挑戦したら鳥居は消えたまま=無限周回防止)。
  // 従来どおりメインステージだけが対象 (イベント経由ではリセットしない)。
  if (req.kind === 'main' && req.stageNo !== null) {
    if (typeof corridorUsedForStage !== 'undefined') corridorUsedForStage[req.stageNo] = false;
  }
}
(window as any).prepareStageEntryDeparture = prepareStageEntryDeparture;
(window as any).commitStageEntryDeparture = commitStageEntryDeparture;

// 2026/12/26修正(周CM): 出発を確定したら印を立て、見送り会話中(初回出発は
// ステージ選択が開いたまま会話が出る)の連打で胃袋消費・出発演出・
// セットアップが二重に走らないようにする。印は選択画面を開き直すときに解く。
let stageDepartureLaunchInProgress = false;
btnDepart.addEventListener('click', () => {
  // 2026/12/26修正(周DQ): 出発だけ周CNのガードが無く、選択画面を閉じた後や
  // 見送り会話中の焦点連打で、置き換え前の選択のまま出発が走り得た。
  if (!stageSelectOpen || isSelectScreenActionBlocked()) return;
  if (!guardTutorialPortDeparture()) return;
  if (stageDepartureLaunchInProgress) return; // 周CM: 確定済みの出発を連打で二重にしない
  const launchingEvent = selectedEventStage;
  if (!launchingEvent && (!selectedStage || !selectedStage.unlocked)) return;
  if (!prepareStageEntryDeparture()) return;
  // 2026/12/03 修正(小バグS14): イベントステージの出発は、ボタンの disabled だけに頼らず、
  // ハンドラー側でも解放チェックをする。選ばれている番号が未解放なら出発しない。
  if (launchingEvent && selectedEventStageNo !== null && typeof isEventStageUnlocked === 'function' && !isEventStageUnlocked(selectedEventStageNo)) {
    showToast('まだ解放されていない イベントステージだよ');
    return;
  }
  // 2026/12/05 追加(曜日ゲート・Phase 1): 解放済みでも、きょう閉まっている日は出発しない。
  // 判定はこの「出発の瞬間」だけ。入場済みのステージは日付をまたいでも追い出さない。
  if (launchingEvent && selectedEventStageNo !== null && !isEventOpenToday(selectedEventStageNo)) {
    showToast(`🌙 きょうは閉まっているよ。つぎは${getEventNextOpenLabel(selectedEventStageNo)}に開くよ（日曜は全部開くよ）`);
    if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel();
    return;
  }
  // 2026/12/06 追加(船移動 Phase 1・発見ゲート、Phase 2 で全海域へ拡張): 海に
  // 置かれた島 (全ステージの島。10・17 は海に置かない) が未発見の
  // 間は、ステージ選択からは出発できない。初回は船で辿り着いて上陸することが
  // 行き方になり、発見後は従来どおり即出発できる。
  // イベント(101〜104)は海に島を持たないため発見ゲートの対象外。
  // 判定は sailing.ts 側 (フラグOFF・未解放・対象外ステージでは常に false)。
  const sailGateStageNo = launchingEvent
    ? null
    : (selectedStage ? selectedStage.no : null);
  if (sailGateStageNo !== null
    && typeof (window as any).isSailDiscoveryBlocked === 'function'
    && (window as any).isSailDiscoveryBlocked(sailGateStageNo)) {
    showToast('⛵ まだ見つけていない島だよ。港のステージ選択にある「船で出航する」から探しに行こう！');
    if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel();
    return;
  }
  // 2026/12/03 修正(小バグS7): 行き先の setup 関数があるかを先に確かめてからスタミナを消費する。
  // 以前は消費が先で、関数が無いとき(島へ戻される)もスタミナが減っていた。
  // 2026/08/10 修正(バグ): 対応するsetupStageN()が無いステージ番号(解放だけされて中身が未実装な
  // ステージ)を選ぶと、島画面を閉じたのに何も始まらず操作不能になっていた。reloadCurrentStage()と
  // 同じ「関数名をステージ番号から動的に探す」方式に統一し、該当関数が無い場合は安全に島へ戻す。
  let setupFn: any = null;
  if (launchingEvent) {
    setupFn = (selectedEventStageNo !== null)
      ? window['setupStage' + selectedEventStageNo + 'Floor1']
      : null;
  } else {
    setupFn = window['setupStage' + selectedStage.no];
  }
  // 2026/12/17 追加: イベント106は迷宮・戦闘を持たない調査イベント。
  // 胃袋の消費など入場の確定は他のイベントとそろえ、専用画面を開く。
  if (launchingEvent && selectedEventStageNo === 106) {
    if (typeof (window as any).openNutritionTrialEvent !== 'function') {
      showToast('イベントステージを読み込めませんでした');
      return;
    }
    stageDepartureLaunchInProgress = true;
    commitStageEntryDeparture({ kind: 'event', stageNo: 106 });
    closeStageSelectScreen();
    (window as any).openNutritionTrialEvent();
    return;
  }
  if (typeof setupFn !== 'function') {
    if (launchingEvent) {
      showToast('イベントステージを読み込めませんでした');
    } else {
      closeStageSelectScreen();
      closeIslandOverlay();
      showToast('この先は まだ じゅんびちゅう……');
      openIslandOverlay();
    }
    return;
  }
  stageDepartureLaunchInProgress = true;
  commitStageEntryDeparture(launchingEvent
    ? { kind: 'event', stageNo: selectedEventStageNo }
    : { kind: 'main', stageNo: selectedStage.no });
  // 2026/08/17 追加: 即座に切り替えず、船で港を出るカットシーンを挟んでから
  // ステージのセットアップを呼ぶ(playDepartureCutscene内でclose処理も行う)
  playDepartureCutscene(setupFn, launchingEvent
    ? (selectedEventStageNo !== null ? selectedEventStageNo : 99)
    : selectedStage.no);
});

/**
 * 「船で出航する」で出航先にしたいステージ番号 (2026/12/10 実機指摘)。
 * メインタブで解放済みのステージを選んでいればその番号、イベントタブ・
 * 未選択・未解放なら null (船の停泊港から出航する従来の動き)。
 * sailing.ts のボタンの表示 (refreshSailDepartButton) と出航の実行の
 * 両方がこれを見るので、表示と実際の出航港がずれない。
 */
function getSailDepartStageNo(): number | null {
  if (selectedEventStage) return null;
  if (!selectedStage || !selectedStage.unlocked) return null;
  return selectedStage.no;
}
(window as any).getSailDepartStageNo = getSailDepartStageNo;

/**
 * 「船で出航する」ボタン (2026/12/06 追加・船移動 Phase 1)。
 * 表示の出し分けは sailing.ts の refreshSailDepartButton が担い、
 * ステージ選択を開くたびにここから声をかける。クリックでステージ選択を
 * 閉じて航行モードへ入る (実際の開始処理は sailing.ts の startSailing)。
 * 2026/12/10 修正(実機指摘): 選んでいるステージを渡しておらず、どの島を
 * 選んでいても拠点の島の港から始まっていた。選択中のステージ番号を
 * 渡し、その島の港から出航する (港として使えない場合は sailing.ts 側の
 * ガードで停泊港へ戻る)。
 */
const btnSailDepartEl = document.getElementById('btn-sail-depart');
if (btnSailDepartEl) {
  btnSailDepartEl.addEventListener('click', () => {
    // 周CN: 選択画面が閉じた後・会話/確認表示中の再発火で出航しない
    if (!stageSelectOpen || isSelectScreenActionBlocked()) return;
    if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
    if (typeof (window as any).startSailing !== 'function') return;
    const departStageNo = getSailDepartStageNo();
    if (departStageNo !== null) (window as any).startSailing(departStageNo);
    else (window as any).startSailing();
  });
}

/**
 * 終盤ステージ(12〜17)の解放を、保存済みの「クリアした」記録(stage-cleared:N)から補う。
 * ステージの解放は本来「前のステージのボスを倒した瞬間」にだけ起きる。次ステージを足す前に
 * 前のステージをクリア済みのセーブでは、その瞬間がもう過ぎているため、何もしないと次が開かないままになる。
 * 何度呼んでも安全。(2026/11/20 追加、2026/12/04(eb) ステージ17まで拡張、
 * 2026/12/25 周AFでステージ11・12クリア済みセーブも対象に拡張)
 */
function reconcileLateStageUnlocks(): void {
  if (typeof STAGES === 'undefined' || typeof openedChestIds === 'undefined') return;
  let newlyUnlocked = false;
  for (let no = 11; no <= 16; no++) {
    if (!openedChestIds.has(`stage-cleared:${no}`)) continue;
    const next = STAGES.find(s => s.no === no + 1);
    if (next && !next.unlocked) { next.unlocked = true; newlyUnlocked = true; }
  }
  // 2026/12/24修正(周B): 補いで解放したときも解放演出の見張りを始める
  // (始めないと島へ戻っても発表が出ず、再読み込みまで遅れる)
  if (newlyUnlocked && typeof window['sailOnStageUnlocked'] === 'function') {
    window['sailOnStageUnlocked']();
  }
}
window.reconcileLateStageUnlocks = reconcileLateStageUnlocks;

/**
 * 機能スイッチ(config.ts FEATURE_FLAGS)で EX を隠している間、ステージ11の解放条件を付け替える。
 * 本来ステージ11は「EXステージを7つクリア」でしか開かない。EXを隠すと永久に開かなくなるので、
 * 代わりに「ステージ10が開いた(=ステージ9をクリアした)」時点で開く。何度呼んでも安全。
 * 旧セーブ(すでにステージ10が開いているデータ)にも、ステージ選択画面を開いた時に効く。
 */
function reconcileFeatureFlagUnlocks(): void {
  if (typeof reconcileLateStageUnlocks === 'function') reconcileLateStageUnlocks();
  // 2026/12/11 追加(試練まわりの仕様衝突点検): 試練7つクリア済みなのにステージ11が
  // 開いていないセーブ(解放判定の瞬間を逃した・古いセーブ等)でも、ここで開く。
  // 勝利時の判定(runExBossVictorySequence)は初回クリア時にしか走らないため、
  // 記録と解放状態の食い違いをステージ選択・祭壇入場のたびに直す。
  if (typeof window !== 'undefined' && window.FEATURE_FLAGS?.exStages && typeof STAGES !== 'undefined'
    && typeof exStageState !== 'undefined' && Array.isArray(exStageState)) {
    const needed = (typeof EX_STAGES_NEEDED_FOR_STAGE11 !== 'undefined') ? EX_STAGES_NEEDED_FOR_STAGE11 : 7;
    const st11 = STAGES.find(s => s.no === 11);
    if (st11 && !st11.unlocked && exStageState.filter(s => s.cleared).length >= needed) {
      st11.unlocked = true;
      if (typeof (window as any).sailOnStageUnlocked === 'function') (window as any).sailOnStageUnlocked();
    }
  }
  if (typeof window !== 'undefined' && window.FEATURE_FLAGS?.exStages) return;
  if (typeof STAGES === 'undefined') return;
  const st10 = STAGES.find(s => s.no === 10);
  const st11 = STAGES.find(s => s.no === 11);
  if (st10 && st10.unlocked && st11 && !st11.unlocked) {
    st11.unlocked = true;
    if (typeof (window as any).sailOnStageUnlocked === 'function') (window as any).sailOnStageUnlocked();
  }
}
window.reconcileFeatureFlagUnlocks = reconcileFeatureFlagUnlocks;

/** 機能スイッチに合わせて、ステージ選択画面の入口(エクストラ/イベントのタブ・EXへの近道ボタン)を出し分ける */
function applyFeatureFlagsToStageSelect(): void {
  const flags = window.FEATURE_FLAGS || {};
  const exTab = document.getElementById('tab-stage-ex');
  const eventTab = document.getElementById('tab-stage-event');
  // 2026/12/18: 試練・イベントタブは解放されるまで表示しない(未解放ステージ非表示と統一)
  const st10 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 10) : null;
  const exUnlocked = !!(st10 && st10.unlocked);
  const eventUnlocked = typeof EVENT_STAGE_NUMBERS !== 'undefined'
    && EVENT_STAGE_NUMBERS.some(no => typeof isEventStageUnlocked === 'function' && isEventStageUnlocked(no));
  if (exTab) exTab.style.display = flags.exStages && exUnlocked ? '' : 'none';
  if (eventTab) eventTab.style.display = flags.eventStages && eventUnlocked ? '' : 'none';
  if (!flags.exStages) {
    const exShortcut = document.getElementById('btn-open-ex-stage-select');
    if (exShortcut) exShortcut.style.display = 'none';
  }
}

let stageSelectPreselectNo: number | null = null;
(window as any).openStageSelectScreen = openStageSelectScreen;
function openStageSelectScreen(preselectStageNo?: number) {
  if (!guardTutorialPortDeparture()) return;
  reconcileFeatureFlagUnlocks();
  stageDepartureLaunchInProgress = false; // 周CM: 開き直したら次の出発を受け付ける
  stageSelectPreselectNo = (typeof preselectStageNo === 'number') ? preselectStageNo : null;
  selectedStage = null;
  // 2026/12/06 追加(船移動 Phase 1): 「船で出航する」ボタンの表示を今の解放状態に合わせる
  if (typeof (window as any).refreshSailDepartButton === 'function') (window as any).refreshSailDepartButton();
  // 2026/12/05 追加(状態の組み合わせ対策): 島側で開いたままのオーバーレイ
  // (モーダル・確認ダイアログ・図鑑の新規登録ポップ等) をすべて閉じてから
  // 遷移する。港の確認ダイアログ経由では確認側が先に閉じるため通常は何も
  // 起きないが、会話や他の仕組みから直接呼ばれた場合でも「前の場面のパネルが
  // ステージ選択の上に残る」ことがないようにする (modal-manager.ts)。
  if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays();
  (window as any).beginGameRuntimeScope?.('stage-select');
  selectedEventStage = false;
  stageSelectTab = 'main';
  stageDetailShownKey = null; // loop55島: 開いた直後の初期選択では詳細の入りを再生しない
  document.getElementById('stage-preview-hero')?.classList.remove('event-stage-preview');
  updateStageSelectHud();
  renderStageSelectGrid();
  const io = document.getElementById('island-overlay');
  if (io) io.style.display = 'none';
  if (stageSelectScreenEl) stageSelectScreenEl.style.display = 'block';
  stageSelectOpen = true;
  scrollSelectedStageItemIntoView(); // 周BT: 表示前は測れないため開いた直後に寄せる
  // 2026/12/09 追加: 初回出航の案内(指差し)は画面表示後でないと対象を測れないため、
  // 表示直後にもう一度だけ案内判定を走らせる (sailing.ts)。
  if (typeof (window as any).sailUpdateFirstDepartGuide === 'function') (window as any).sailUpdateFirstDepartGuide();
  (btnStageSelectExit as HTMLButtonElement | null)?.focus();

  // タブのメインをアクティブにする
  const tabMain = document.getElementById('tab-stage-main');
  const tabEx   = document.getElementById('tab-stage-ex');
  const tabEvent = document.getElementById('tab-stage-event');
  if (tabMain) tabMain.classList.add('active');
  if (tabEx)   tabEx.classList.remove('active');
  if (tabEvent) tabEvent.classList.remove('active');

  // 2026/08/14 追加: 証の祭壇(ステージ10)が解放済みのときだけ、EXステージへの近道ボタンを出す
  if (typeof btnOpenExStageSelect !== 'undefined' && btnOpenExStageSelect) {
    const st10 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 10) : null;
    btnOpenExStageSelect.style.display = (st10 && st10.unlocked) ? 'block' : 'none';
  }
  applyFeatureFlagsToStageSelect();
  const mc = document.getElementById('mobile-controls'); if (mc) mc.style.display = 'none';
  const ma = document.getElementById('mobile-action');   if (ma) ma.style.display = 'none';
  refreshEventTabLoginBadge(); // 2026/12/03 追加: 7日目のログインボーナス後のNEWバッジ
}

/**
 * イベントタブのNEWバッジ (2026/12/03 追加)。
 * ログインボーナス7日目を受け取ってから、イベントタブを一度も開いていない間だけ出す。
 * タブを開いたら消える(フラグは storyFlags に保存される)。
 */
function refreshEventTabLoginBadge(): void {
  const badge = document.getElementById('tab-stage-event-new');
  if (!badge) return;
  const claimed7 = typeof loginBonusClaimedDays === 'number' && loginBonusClaimedDays >= 7;
  const seen = typeof storyFlags !== 'undefined' && !!storyFlags.seenEventTabAfterLogin7;
  // 2026/12/03 追加(cw): イベントステージの解放通知も同じバッジで知らせる。
  const unlockPending = typeof storyFlags !== 'undefined' && !!storyFlags.eventUnlockBadgePending;
  badge.style.display = (claimed7 && !seen) || unlockPending ? 'inline-block' : 'none';
}

function closeStageSelectScreen() {
  // 2026/12/09 追加: 初回出航の案内(指差し)が残らないよう閉じる側でも消す
  if (typeof (window as any).sailHideFirstDepartGuide === 'function') (window as any).sailHideFirstDepartGuide();
  // 2026/12/05 追加(状態の組み合わせ対策): 島へ戻る/ステージへ出発する前に、
  // ステージ選択の上に開いたままのオーバーレイがあれば閉じる (開く側と対)。
  if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays();
  if (stageSelectScreenEl) stageSelectScreenEl.style.display = 'none';
  stageSelectOpen = false;
  const mc = document.getElementById('mobile-controls'); if (mc) mc.style.removeProperty('display');
  const ma = document.getElementById('mobile-action');   if (ma) ma.style.removeProperty('display');
}

// タブ切り替えリスナー (2026/10/29 追加)
const tabStageMainEl = document.getElementById('tab-stage-main');
const tabStageExEl   = document.getElementById('tab-stage-ex');
const tabStageEventEl = document.getElementById('tab-stage-event');
if (tabStageMainEl) {
  tabStageMainEl.addEventListener('click', () => {
    if (!stageSelectOpen || isSelectScreenActionBlocked()) return; // 周CN
    const changed = stageSelectTab !== 'main'; // loop53島
    stageSelectTab = 'main';
    selectedEventStage = false;
    tabStageMainEl.classList.add('active');
    tabStageExEl?.classList.remove('active');
    tabStageEventEl?.classList.remove('active');
    document.getElementById('stage-preview-hero')?.classList.remove('event-stage-preview');
    renderStageSelectGrid(changed);
    // 「船で出航する」の出航港表示をタブに合わせる (2026/12/10)
    if (typeof (window as any).refreshSailDepartButton === 'function') (window as any).refreshSailDepartButton();
  });
}
if (tabStageExEl) {
  tabStageExEl.addEventListener('click', () => {
    if (!stageSelectOpen || isSelectScreenActionBlocked()) return; // 周CN
    if (!window.FEATURE_FLAGS?.exStages) return; // 2026/11/19: EXを隠している間は何もしない
    const st10 = (typeof STAGES !== 'undefined') ? STAGES.find(s => s.no === 10) : null;
    if (st10 && st10.unlocked && typeof openExStageSelectScreen === 'function') {
      // 2026/12/12 修正(実機指摘): ここで closeStageSelectScreen() を呼ぶと
      // stageSelectOpen が false になり、試練画面の「もどる」で戻り先が無く
      // 真っ黒な画面になっていた。近道ボタンと同じく、ステージ選択は開いた
      // まま試練画面を重ねる (openExStageSelectScreen が表示を切り替える)。
      openExStageSelectScreen();
    } else {
      if (typeof showToast === 'function') showToast('ステージ9をクリアすると 試練ステージが解放されるよ！');
    }
  });
}
if (tabStageEventEl) {
  tabStageEventEl.addEventListener('click', () => {
    if (!stageSelectOpen || isSelectScreenActionBlocked()) return; // 周CN
    if (!window.FEATURE_FLAGS?.eventStages) return; // 2026/11/19: イベントを隠している間は何もしない
    const changed = stageSelectTab !== 'event'; // loop53島
    stageSelectTab = 'event';
    selectedStage = null;
    selectedEventStage = true;
    tabStageMainEl?.classList.remove('active');
    tabStageExEl?.classList.remove('active');
    tabStageEventEl.classList.add('active');
    // 2026/12/03 追加: イベントタブを開いたら、ログインボーナス7日目のNEWバッジを消す
    if (typeof storyFlags !== 'undefined' && !storyFlags.seenEventTabAfterLogin7) {
      storyFlags.seenEventTabAfterLogin7 = true;
      if (typeof saveGame === 'function') saveGame(false);
    }
    // 2026/12/03 追加(cw): イベントステージの解放通知のバッジも、タブを開いたら消す
    if (typeof storyFlags !== 'undefined' && storyFlags.eventUnlockBadgePending) {
      storyFlags.eventUnlockBadgePending = false;
      if (typeof saveGame === 'function') saveGame(false);
    }
    refreshEventTabLoginBadge();
    renderStageSelectGrid(changed);
    // 「船で出航する」の出航港表示をタブに合わせる (イベントタブは停泊港から。2026/12/10)
    if (typeof (window as any).refreshSailDepartButton === 'function') (window as any).refreshSailDepartButton();
  });
}

if (btnStageSelectExit) {
  btnStageSelectExit.addEventListener('click', () => {
    // 周CN: 閉じた後・会話/確認表示中の再発火で島表示を上書きしない
    if (!stageSelectOpen || isSelectScreenActionBlocked()) return;
    closeStageSelectScreen();
    const io = document.getElementById('island-overlay');
    if (io) io.style.display = 'block';
  });
}

/* ---------------------------------------------------------
   EXステージ選択画面 (2026/08/14 追加)
   証の祭壇(ステージ10)まで毎回歩いて鳥居を選び直さなくても、通常の
   ステージ選択画面から「⛩️ EXステージに いどむ」ボタンで直接、
   解放/挑戦ができるようにするための専用画面。
--------------------------------------------------------- */
let exStageSelectOpen = false;
const exStageSelectScreenEl = document.getElementById('ex-stage-select-screen')!;
const exStageSelectGridEl   = document.getElementById('ex-stage-select-grid')!;
const exStageDetailBarEl    = document.getElementById('ex-stage-detail-bar')!;
const btnExStageAction      = document.getElementById('btn-ex-stage-action')! as HTMLButtonElement;
const btnExStageSelectExit  = document.getElementById('btn-ex-stage-select-exit')!;
const btnOpenExStageSelect  = document.getElementById('btn-open-ex-stage-select')!;
let selectedExIdx: number | null = null;

function renderExStageSelectGrid(justUnlockedIdx?: number) { // loop54島: 解放した直後のタイルだけ印を付ける
  if (!exStageSelectGridEl || typeof EX_STAGES === 'undefined') return;
  // loop56島: 解放の再描画で格子のスクロールが先頭へ戻っていたため保つ(開くときは付けない)
  const prevExGridScrollTop = justUnlockedIdx !== undefined ? exStageSelectGridEl.scrollTop : 0;
  exStageSelectGridEl.innerHTML = '';
  EX_STAGES.forEach((ex, i) => {
    const st = exStageState[i];
    if (!st) return;
    // 2026/10/23 修正: 以前は解放済みしか並べず、鍵のかかったステージは画面に出なかった。そのため
    // 「証をささげて解放する」ボタン(selectExStage に実装済み)にこの画面からは届かず、祭壇まで歩く必要があった。
    // 鍵のかかったステージも暗い見た目で並べ、選ぶと証をささげて解放できるようにする(ボス名は解放するまで伏せる)。
    const theme = (typeof EX_STAGE_COLOR_THEMES !== 'undefined' && EX_STAGE_COLOR_THEMES[i])
      ? EX_STAGE_COLOR_THEMES[i] : [0x9b1fd6, 0xff2d6b];
    const c1 = st.unlocked ? '#' + theme[0]!.toString(16).padStart(6, '0') : '#4a4a58';
    const c2 = st.unlocked ? '#' + theme[1]!.toString(16).padStart(6, '0') : '#2a2a34';
    const statusIcon = !st.unlocked ? '錠' : (st.cleared ? '済' : '未');
    const tile = document.createElement('div');
    tile.className = (st.unlocked ? 'stage-tile' : 'stage-tile ex-stage-locked-tile') + (i === justUnlockedIdx ? ' just-unlocked' : '');
    tile.style.position = 'relative';
    tile.innerHTML = `
      <span class="ex-stage-tile-status">${statusIcon}</span>
      <div class="stage-tile-art" style="background:linear-gradient(150deg, ${c1}, ${c2});">
        <span class="stage-tile-letter">${st.unlocked ? '誓' : '錠'}</span>
        <span class="stage-tile-no">試練 ${i + 1}</span>
      </div>
      <div class="stage-tile-name">${st.unlocked ? ex.name : '？？？'}</div>`;
    tile.addEventListener('click', () => {
      if (!exStageSelectOpen || isSelectScreenActionBlocked()) return; // 周DQ
      selectExStage(i, tile);
    });
    exStageSelectGridEl.appendChild(tile);
  });
  if (justUnlockedIdx !== undefined) exStageSelectGridEl.scrollTop = prevExGridScrollTop; // loop56島
}

function selectExStage(exIdx: number, tileEl: any) {
  document.querySelectorAll('#ex-stage-select-grid .stage-tile').forEach(d => d.classList.remove('selected'));
  if (tileEl) tileEl.classList.add('selected');
  selectedExIdx = exIdx;
  const ex = EX_STAGES[exIdx];
  const st = exStageState[exIdx];
  if (!ex || !st) return;
  const theme = (typeof EX_STAGE_COLOR_THEMES !== 'undefined' && EX_STAGE_COLOR_THEMES[exIdx])
    ? EX_STAGE_COLOR_THEMES[exIdx] : [0x9b1fd6, 0xff2d6b];
    const c1 = '#' + theme[0]!.toString(16).padStart(6, '0');
    const c2 = '#' + theme[1]!.toString(16).padStart(6, '0');

  const exIconEl = document.getElementById('ex-stage-detail-icon');
  if (exIconEl) {
    exIconEl.textContent = st.unlocked ? '誓' : '錠';
    exIconEl.style.background = st.unlocked
      ? `linear-gradient(150deg, ${c1}, ${c2})`
      : 'linear-gradient(150deg, #4a4a58, #23232d)';
  }
  const exNameEl = document.getElementById('ex-stage-detail-name');
  if (exNameEl) exNameEl.textContent = st.unlocked ? ex.name : `試練${exIdx + 1}`;

  const exDescEl = document.getElementById('ex-stage-detail-desc');
  if (st.unlocked) {
    if (exDescEl) {
      // 2026/12/06 変更(宝箱レア度): 試練の金の宝箱は再挑戦でも出る (装備1品)。いつでもねらえる。
      // 2026/12/11 追加(試練まわりの仕様衝突点検): 試練ごとの強さの目安が無く、ステージ10の
      // 推奨Lv1つだけでは試練1〜9の難易度差が読めなかった。EXボスは素のボスの体力1.4倍で
      // 攻撃は同じため、目安は素のステージの推奨Lvにそろえる(数値は変えない)。
      const lvInfo = (typeof getStageLevelInfo === 'function') ? getStageLevelInfo(ex.baseStage) : null;
      const lvText = lvInfo ? `推奨 Lv.${lvInfo.recommended}（ステージ${ex.baseStage}のボスの強化版）` : '';
      exDescEl.textContent = (st.cleared
        ? 'クリア済み。もう一度いどんで、金の宝箱（装備）をねらおう'
        : 'かてば きんの たからばこが てにはいる') + (lvText ? `　${lvText}` : '');
    }
    if (btnExStageAction) {
      btnExStageAction.textContent = st.cleared ? 'もう一度いどむ' : 'いどむ';
      btnExStageAction.disabled = false;
    }
  } else {
    // 2026/10/23 変更: 証が足りないときは、どうすれば手に入るかも書く
    if (exDescEl) {
      exDescEl.textContent = stageProofs >= EX_STAGE_PROOF_COST
        ? `証を${EX_STAGE_PROOF_COST}つ ささげて解放できるよ（いま ${stageProofs}こ もっている）`
        : `証が たりないよ（いま ${stageProofs}こ）。ステージを クリアすると 証が もらえる`;
    }
    if (btnExStageAction) {
      btnExStageAction.textContent = '証をささげて解放する';
      btnExStageAction.disabled = stageProofs < EX_STAGE_PROOF_COST;
    }
  }
  markExStageDetailSwitched(`ex:${exIdx}:${st.unlocked}:${st.cleared}`); // loop55島
  if (exStageDetailBarEl) exStageDetailBarEl.classList.add('show');
}

let exStageJustUnlockedAtMs = Number.NEGATIVE_INFINITY;
if (btnExStageAction) {
  btnExStageAction.addEventListener('click', () => {
    // 2026/12/25修正(周BI): 選択画面を閉じたあともボタンにフォーカスが
    // 残り、Enter連打で隠れたボタンが再発火していた。閉じていたら受け付けない。
    if (!exStageSelectOpen) return;
    if (isSelectScreenActionBlocked()) return; // 周CN: 門前警告の確認中に重ねない
    if (selectedExIdx === null) return;
    const st = exStageState[selectedExIdx];
    if (!st) return;
    // 2026/12/25修正(周Y): 解放ボタンを二重に押すと、同じ場所で
    // 「いどむ」に変わったボタンへ2回目が当たり、解放だけのつもりが
    // そのまま挑戦に入ってしまっていた。解放直後の短い間は挑戦を
    // 受け付けない(表示の更新と続けて挑める形は従来どおり)。
    if (st.unlocked && performance.now() - exStageJustUnlockedAtMs < 700) return;
    if (st.unlocked) {
      // 2026/12/24修正(周B): 祭壇の鳥居と違い、島のEX選択からは食中毒・
      // 準備不足の警告なしで即挑戦していた。鳥居と同じ門前警告を通し、
      // 引き返したら選択画面を開いたままにする(警告が無ければ従来どおり即挑戦)。
      const exIdx = selectedExIdx;
      const exDef = (typeof EX_STAGES !== 'undefined') ? EX_STAGES[exIdx] : null;
      bossGate = {
        mesh: null, x: null, z: null,
        triggered: false, promptOpen: false, promptAnswered: false,
        kind: 'altar', altarAction: 'challenge',
        altarBaseStage: exDef ? exDef.baseStage : undefined,
        skipFinalConfirm: true,
        label: '', desc: '',
        nextAction: () => {
          // 「出発する」と同じ手順(ステージ選択・島オーバーレイを閉じてから遷移)で祭壇の決戦アリーナへ
          closeExStageSelectScreen();
          closeStageSelectScreen();
          if (typeof window.consumeActiveMeal === 'function') window.consumeActiveMeal();
          closeIslandOverlay();
          if (typeof enterExArena === 'function') enterExArena(exIdx);
        },
      };
      if (typeof showGateConfirm === 'function') showGateConfirm();
    } else {
      if (typeof unlockExStage === 'function') unlockExStage(selectedExIdx);
      if (st.unlocked) exStageJustUnlockedAtMs = performance.now();
      // 解放した直後、その場で表示を更新して続けて挑めるようにする
      // loop54島: 解放したタイル・証の数・進捗が二値で替わっていたため、
      // 解放した直後だけ印を付ける(開くとき・復元時は付けない)
      renderExStageSelectGrid(selectedExIdx);
      const tiles = document.querySelectorAll('#ex-stage-select-grid .stage-tile');
      selectExStage(selectedExIdx, tiles[selectedExIdx]);
      updateExStageSelectProofUI(true);
      updateExStageSelectProgressUI(true);
    }
  });
}

function updateExStageSelectProofUI(justChanged = false): void {
  const el = document.getElementById('ex-stage-select-proof-count')!;
  if (!el) return;
  el.textContent = String((typeof stageProofs !== 'undefined') ? stageProofs : 0);
  el.classList.remove('just-unlocked');
  if (justChanged) { void el.offsetWidth; el.classList.add('just-unlocked'); }
}

/**
 * EXステージ全体の進捗(解放数/クリア数/ステージ11まであと何体か)をまとめて表示する (2026/08/14 追加)。
 * これまでは鳥居1本ずつ現地で確認しないと全体の状況が分からなかったが、
 * この画面を開けば一目で分かるようにする。
 */
function updateExStageSelectProgressUI(justChanged = false) {
  const el = document.getElementById('ex-stage-select-progress')!;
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
  el.textContent = `解放： ${unlockedCount}/${EX_STAGES.length} クリア： ${clearedCount}/${EX_STAGES.length} ${stage11Text}`;
  el.classList.remove('just-unlocked');
  if (justChanged) { void el.offsetWidth; el.classList.add('just-unlocked'); }
}

function openExStageSelectScreen() {
  if (!exStageSelectScreenEl) return;
  selectedExIdx = null;
  exStageDetailShownKey = null; // loop55島: 開いた直後の初回選択では詳細の入りを再生しない
  if (exStageDetailBarEl) exStageDetailBarEl.classList.remove('show');
  renderExStageSelectGrid();
  updateExStageSelectProofUI();
  updateExStageSelectProgressUI();
  stageSelectScreenEl.style.display = 'none';
  exStageSelectScreenEl.style.display = 'block';
  exStageSelectOpen = true;
  (btnExStageSelectExit as HTMLButtonElement | null)?.focus();
  const mc = document.getElementById('mobile-controls')!; if (mc) mc.style.display = 'none';
  const ma = document.getElementById('mobile-action')!;   if (ma) ma.style.display = 'none';
}

function closeExStageSelectScreen() {
  if (!exStageSelectScreenEl) return;
  exStageSelectScreenEl.style.display = 'none';
  exStageSelectOpen = false;
  // 呼び出し元(通常のステージ選択画面)に戻す。実際に出発する場合はこの直後に
  // closeStageSelectScreen()が呼ばれて上書きされるので問題ない
  if (stageSelectOpen) {
    stageSelectScreenEl.style.display = 'block';
  } else {
    // 2026/12/12 修正(実機指摘): 戻り先が無いまま閉じると真っ黒な画面に
    // なるため、島の画面に戻す (二重の守り)。
    const io = document.getElementById('island-overlay');
    if (io) io.style.display = 'block';
  }
}

/**
 * 2026/12/26追加(周DQ): セーブ置き換え(競合控え復元・ファイル読み込み・
 * はじめから・つづきから)のときに、ステージ選択・試練選択・イベント選択と
 * 探索プレビューを畳む。開き直しで描き直されるため見た目は隠れていたが、
 * 選択・タブ・プレビューのDOM(ボスの姿・名前札・敵名)・出発確定印・
 * ボス素材待ちの再撮影タイマーは置き換え前の冒険のまま残っていた。
 * 設定モーダルから置き換える経路があるため closeAllVisibleOverlays は
 * 呼ばない(設定まで巻き添えで閉じない)。ジオラマの撮影キャッシュは
 * キーが姿/シルエットで分かれているため、未クリアの冒険へ実姿は出ず、
 * そのまま残す(周CNの性能対策を戻さない)。
 */
function resetStageSelectStateForSaveRestore(): void {
  stageSelectSaveEpoch++;
  const w = window as any;
  w.__stagePreviewBossPending = null;
  w.__stagePreviewBossRetryCount = 0;
  w.__stagePreviewBossRetryStage = null;
  const wasOpen = stageSelectOpen || exStageSelectOpen;
  stageSelectOpen = false;
  exStageSelectOpen = false;
  if (stageSelectScreenEl) stageSelectScreenEl.style.display = 'none';
  if (exStageSelectScreenEl) exStageSelectScreenEl.style.display = 'none';
  selectedStage = null;
  selectedEventStage = false;
  selectedEventStageNo = null;
  selectedExIdx = null;
  stageSelectPreselectNo = null;
  stageSelectTab = 'main';
  stageDepartureLaunchInProgress = false;
  stageDetailShownKey = null;
  exStageDetailShownKey = null;
  if (typeof (window as any).sailHideFirstDepartGuide === 'function') (window as any).sailHideFirstDepartGuide();
  // 一覧とプレビューの中身を空にする(旧解放状態のタイル・ボス札を残さない)
  if (stageSelectGridEl) stageSelectGridEl.innerHTML = '';
  if (exStageSelectGridEl) exStageSelectGridEl.innerHTML = '';
  if (stageDetailBarEl) stageDetailBarEl.classList.remove('show');
  if (exStageDetailBarEl) exStageDetailBarEl.classList.remove('show');
  const clearIds = [
    'stage-select-objective', 'stage-detail-name', 'stage-detail-boss-name',
    'stage-detail-desc', 'stage-detail-monsterlv', 'stage-detail-discovery',
    'stage-detail-caution', 'stage-detail-lv-badge', 'stage-detail-stamina-cost',
    'stage-preview-enemy-list', 'stage-preview-map-label', 'stage-detail-party',
    'ex-stage-detail-name', 'ex-stage-detail-desc',
    'ex-stage-select-proof-count', 'ex-stage-select-progress',
  ];
  clearIds.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = '';
  });
  const scenePreview = document.getElementById('stage-detail-scene-preview');
  if (scenePreview) {
    scenePreview.style.removeProperty('--stage-diorama');
    scenePreview.style.background = '';
    scenePreview.classList.remove('has-image');
    delete scenePreview.dataset.previewKey;
    const span = scenePreview.querySelector('span');
    if (span) span.textContent = '';
  }
  document.getElementById('stage-preview-hero')?.classList.remove('event-stage-preview', 'stage-preview-locked');
  document.getElementById('stage-select-extra-details')?.removeAttribute('open');
  if (btnDepart) btnDepart.disabled = true;
  if (btnExStageAction) btnExStageAction.disabled = true;
  const tabMain = document.getElementById('tab-stage-main');
  const tabEx = document.getElementById('tab-stage-ex');
  const tabEvent = document.getElementById('tab-stage-event');
  if (tabMain) tabMain.classList.add('active');
  if (tabEx) tabEx.classList.remove('active');
  if (tabEvent) tabEvent.classList.remove('active');
  // 隠れた選択画面の中に焦点を残すと Enter 連打で出発等が再発火する。
  // 設定モーダル側に焦点があるときは触らない。
  const active = document.activeElement as HTMLElement | null;
  if (active && typeof active.blur === 'function'
    && ((stageSelectScreenEl && stageSelectScreenEl.contains(active))
      || (exStageSelectScreenEl && exStageSelectScreenEl.contains(active)))) {
    active.blur();
  }
  // 選択画面を開いたまま置き換えた場合は島の表示へ戻す
  // (タイトル表示中は島を出さない。つづきからで開き直される)。
  if (wasOpen && typeof islandOverlayOpen !== 'undefined' && islandOverlayOpen
    && !(typeof titleScreenOpen !== 'undefined' && titleScreenOpen)) {
    const io = document.getElementById('island-overlay');
    if (io) io.style.display = 'block';
    const mc = document.getElementById('mobile-controls'); if (mc) mc.style.removeProperty('display');
    const ma = document.getElementById('mobile-action'); if (ma) ma.style.removeProperty('display');
  }
}
(window as any).resetStageSelectStateForSaveRestore = resetStageSelectStateForSaveRestore;

if (btnOpenExStageSelect) {
  btnOpenExStageSelect.addEventListener('click', () => {
    // 周CN: 選択画面が閉じた後・会話/確認表示中の再発火で試練画面を開かない
    if (!stageSelectOpen || isSelectScreenActionBlocked()) return;
    openExStageSelectScreen();
  });
}
if (btnExStageSelectExit) {
  btnExStageSelectExit.addEventListener('click', () => {
    // 周CN: 閉じた後・会話/確認表示中の再発火で戻り先表示を上書きしない
    if (!exStageSelectOpen || isSelectScreenActionBlocked()) return;
    closeExStageSelectScreen();
  });
}
window.addEventListener('keydown', (event: KeyboardEvent) => {
  const key = event.key.toLowerCase();
  if (key !== 'escape' && key !== 'x') return;
  // 2026/12/24修正(周B): 確認ダイアログ(試練の門前警告など)が開いている間の
  // Escape/Xは確認側の「引き返す」に任せ、後ろの選択画面まで閉じない
  // 2026/12/26修正(周CN): 見送り会話中も同じ(会話完了で出発が始まるため)
  if (isSelectScreenActionBlocked()) return;
  if (exStageSelectOpen) {
    event.preventDefault();
    event.stopPropagation();
    closeExStageSelectScreen();
  } else if (stageSelectOpen) {
    event.preventDefault();
    event.stopPropagation();
    closeStageSelectScreen();
    const io = document.getElementById('island-overlay');
    if (io) io.style.display = 'block';
  }
}, true);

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
    (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) ||
    fishingStartConfirmOpen ||
    (typeof dialogueOpen !== 'undefined' && dialogueOpen) ||
    (typeof eatConfirmOpen !== 'undefined' && eatConfirmOpen)
  );
}

/**
 * 2026/12/09 追加(実機指摘): 「話す」などの近接ヒントを隠すべき状態か。
 * 会話・確認ダイアログ・モーダル・食事演出の間は、ヒントがキャラや画面部品に
 * 重なって見えるため出さない。
 */
function shouldHideIslandTalkHints(): boolean {
  if (isAnyIslandConfirmOpen()) return true;
  if (typeof isAnyModalOpen === 'function' && isAnyModalOpen()) return true;
  if (typeof islandPlayerEatAnimation !== 'undefined' && islandPlayerEatAnimation) return true;
  if (typeof islandPlayerCookingAnimation !== 'undefined' && islandPlayerCookingAnimation) return true;
  return false;
}
window.shouldHideIslandTalkHints = shouldHideIslandTalkHints;

let portPromptAnswered  = false;

function guardTutorialPortDeparture(): boolean {
  if (typeof window.isIslandTutorialReadyToDepart !== 'function' || window.isIslandTutorialReadyToDepart()) return true;
  portPromptAnswered = true;
  if (typeof window.showToast === 'function') window.showToast('まずは 道しるべをたどって つり場へ行こう！');
  return false;
}

function showPortConfirm() {
  // 2026/12/17 変更(実機指摘): 船で探して見つけた島へそのまま入るのが本線。
  // 港では直接出航でき、ステージ選択は解放済みの島へ戻るときだけ使う。
  const sailingReady = typeof (window as any).isSailingUnlocked === 'function'
    && (window as any).isSailingUnlocked()
    && typeof (window as any).startSailing === 'function';
  if (!sailingReady) {
    openConfirmDialog({
      id: 'port',
      message: '船で ステージへ むかいますか？',
      yesLabel: 'のる',
      noLabel: 'やめる',
      onYes: () => { portPromptAnswered = true; openStageSelectScreen(); },
      onNo:  () => { portPromptAnswered = true; },
    });
    return;
  }
  openConfirmDialog({
    id: 'port',
    message: '船で出航しますか？\n島を見つけたら そのまま上陸できるよ。',
    yesLabel: '船で出航する',
    altLabel: 'ステージをえらぶ',
    noLabel: 'やめる',
    onYes: () => { (window as any).startSailing(); },
    onAlt: () => { portPromptAnswered = true; openStageSelectScreen(); },
    onNo:  () => { portPromptAnswered = true; }, // 離れるまでは再度たずねない
  });
}
function hidePortConfirm() {
  if (typeof closeConfirmDialog === 'function') closeConfirmDialog('port');
}

function updatePortProximity() {
  if (stageSelectOpen) return;
  const dist = Math.hypot(
    islandPlayer.position.x - PORT_POS.x,
    islandPlayer.position.z - PORT_POS.z
  );
  if (dist > 2.2) {
    portPromptAnswered = false; // 離れたら次にまた近づいた時にたずね直す
    if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) hidePortConfirm();
    return;
  }

  // スマホの「はなす」ボタンや決定キー(Z/Enter/Space)が押されたら、いつでもダイアログを開く
  const keyDown = !!(typeof keys !== 'undefined' && (keys['z'] || keys['enter'] || keys[' ']));
  if (keyDown) {
    portPromptAnswered = false;
  }

  const isConfirmOpen = typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen;
  // 2026/09/15 修正(横展開調査で発見): どうぐや/ダイヤショップ/合成屋は「近づいても
  // 反応がない」バグの対策として過去に isFacingTarget() による向き判定を撤廃し、
  // 距離だけで反応するように緩和済み(33811ca "Relax facing-angle check for island shops"等)。
  // 港(updatePortProximity)だけこの緩和が漏れており、他の施設と違って「船の方を
  // 向いていないと反応しない」ままだった。他施設と挙動を揃えるため撤廃する。
  if (!isConfirmOpen && !portPromptAnswered) {
    // 2026/12/06 追加(船移動 Phase 1): 船移動の解放後、初めて港に近づいたときだけ、
    // 港の整備士ムキムキマンの紹介会話で新しい行き方を教える (一度だけ)。
    if (typeof (window as any).isSailingUnlocked === 'function' && (window as any).isSailingUnlocked()
      && typeof storyFlags !== 'undefined' && !storyFlags.sailingIntroSeen
      && typeof showDialogueOnce === 'function') {
      portPromptAnswered = true; // 離れるまでは連呼しない
      showDialogueOnce('sailingIntroSeen', [
        { name: 'ムキムキマン', voice: 'mukimuki_sail_01', text: 'おう、来たな！ ステージ1を制したあんたには、船の操船を教える時が来たようだ！' },
        { name: 'ムキムキマン', text: '港のステージ選択に「船で出航する」が増えたはずだ。船は自分で操れる。海を自由に進んで、島に近づいたら上陸だ！' },
        { name: 'ムキムキマン', text: 'まだ見つけていない島は、ステージ選択からは出発できない。まず船で辿り着くのが、初回の行き方だ。一度見つけた島へは、今までどおり選択からすぐ出発できるぞ。' },
        { name: 'ムキムキマン', text: '出航はタダだ。胃袋を使うのは、島に上陸してステージに入る時だけ。気軽に海へ出な！' },
      ], () => { portPromptAnswered = false; }); // 読み終わったら、その場で出発確認を出し直す
      return;
    }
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


// 2026/08/28 追加: const宣言がwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.STAGE_THEME_COLORS = STAGE_THEME_COLORS;
window.STAGE_THEME_DEFAULT = STAGE_THEME_DEFAULT;
