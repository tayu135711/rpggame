/* =========================================================
   sailing.ts — 船移動 (船で海を巡る層) Phase 0 / 0.5 / 1 (2026/12/06 追加)
   設計: ~/workspace/ship-sailing-proposal.md (独立レビュー反映済みの最終版)

   実装範囲:
     Phase 0  … 海モードの基盤。新しい描画基盤は作らず、島シーン
                (islandScene / islandRenderer / islandCamera) をそのまま
                拡張する。常駐 WebGL コンテキストは増やさない。
     Phase 0.5… 出発処理の共通化は island-stage.ts 側
                (prepareStageEntryDeparture / commitStageEntryDeparture)。
     Phase 1  … 第1海域「ひだまり海」: ステージ1・2 と実りのオアシス (99) の
                遠景の島を置き、航行・上陸・発見登録・ファストトラベル連携
                までを通す。海上釣り・海流・敵船は入れない (Phase 2〜3)。

   決めごと (設計の確定事項):
     - 解放 (=挑戦資格) は一切変えない。変わるのは初回の到達手段だけ:
       未発見の島はステージ選択から出発できず、まず船で辿り着く。
       発見後はステージ選択から即出発できる (ファストトラベル)。
     - 出航・帰港は無料。胃袋などの消費はステージ入場時のみ
       (island-stage.ts の共通関数を上陸時に呼ぶ)。
     - 船移動の解放はステージ1クリア後。序盤のチュートリアル導線は不変。
     - 「航行中」の状態はセーブに残さない。追加の保存は visitedPorts のみ。
       読み込み時は常に拠点の島から始まる (現行の島復元と同じ)。
     - FEATURE_FLAGS.sailing が OFF なら、発見ゲートも含めて全て従来動作。
   依存: THREE, island-scene.ts (islandScene/islandCamera/islandPort/PORT_POS),
         island-stage.ts (updateIslandPlayer からの委譲・共通入場処理・
         closeIslandOverlay 等), save.ts (任意項目 sailing の保存/復元フック)
========================================================= */

/* ---------------------------------------------------------
   海域と港の定義 (Phase 1: 第1海域「ひだまり海」)
   座標は拠点の島を原点とするワールド座標。島の遠景は記号的な
   低ポリモデルでよく、ステージ内部の作り込みとは切り離す。
--------------------------------------------------------- */
interface SailPortDef {
  stageNo: number;      // 1, 2, 99 (オアシス)
  name: string;
  x: number; z: number; // 島の中心
  landRadius: number;   // 島の当たり判定 (中心からの半径)
}

const SAIL_PORTS: SailPortDef[] = [
  { stageNo: 1,  name: 'ケーキのしま',   x: -80, z: -58,  landRadius: 10.5 },
  { stageNo: 2,  name: 'わがしのしま',   x: 86,  z: -72,  landRadius: 10.5 },
  { stageNo: 99, name: '実りのオアシス', x: 6,   z: -126, landRadius: 10.5 },
];
const SAIL_PORT_NOS: number[] = SAIL_PORTS.map(p => p.stageNo);

/** 上陸判定をする「桟橋の先」の地点。島の中心から拠点方向へ landRadius+2.5 */
function sailDockPoint(port: SailPortDef): { x: number; z: number } {
  const len = Math.hypot(port.x, port.z) || 1;
  const r = port.landRadius + 2.5;
  return { x: port.x - (port.x / len) * r, z: port.z - (port.z / len) * r };
}

/** 拠点の港に停泊している船の位置 (ワールド)。ここが帰港の目的地 */
const SAIL_HOME_DOCK = { x: -6.7, z: -14.5 };

/** 海の広さ (原点からの半径)。これより沖には出られない */
const SAIL_SEA_RADIUS = 150;
/** 拠点の島の keep-out 半径 (草地の最大半径 14.5 + 船の余白) */
const SAIL_HUB_KEEP_OUT = 15.6;
/** 船の最高速 (徒歩 ISLAND_PLAYER_SPEED=3.8 の約2.7倍。天気倍率が別に掛かる) */
const SAIL_MAX_SPEED = 10.5;
/** 旋回速度 (rad/s)。船らしい穏やかな向きの変わり方にする */
const SAIL_TURN_RATE = 2.6;
/** 上陸/帰港の確認を出す距離 */
const SAIL_PROMPT_RADIUS = 7.5;

/** 岩礁 (当たり判定つきの障害物)。航路のど真ん中は避けて配置する */
const SAIL_ROCKS: Array<{ x: number; z: number; r: number }> = [
  { x: -32, z: -18, r: 2.0 }, { x: -48, z: -88, r: 2.6 }, { x: 42, z: -34, r: 2.0 },
  { x: 66, z: -108, r: 2.4 }, { x: -14, z: -58, r: 1.8 }, { x: 34, z: -126, r: 2.0 },
  { x: -62, z: -30, r: 1.8 }, { x: 104, z: -28, r: 2.2 }, { x: -104, z: -92, r: 2.6 },
  { x: -30, z: -120, r: 2.2 }, { x: 58, z: -140, r: 2.4 }, { x: -120, z: -20, r: 2.4 },
];

/* ---------------------------------------------------------
   純粋関数 (テストから直接呼べるよう、THREE・DOM・状態に触らない形にする)
--------------------------------------------------------- */
/** 角度の差を -π〜π に丸める */
function sailAngleDiff(from: number, to: number): number {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/** heading を desired へ最大 maxStep (rad) だけ近づけた新しい heading */
function sailTurnToward(heading: number, desired: number, maxStep: number): number {
  const diff = sailAngleDiff(heading, desired);
  const step = Math.max(-maxStep, Math.min(maxStep, diff));
  return heading + step;
}

/** 速度を target へ指数的に近づける (tau=時定数秒)。船の慣性の表現 */
function sailApproachSpeed(speed: number, target: number, tau: number, dt: number): number {
  const k = 1 - Math.exp(-Math.max(0, dt) / Math.max(0.01, tau));
  return speed + (target - speed) * k;
}

/**
 * 円の障害物 (島・岩礁) の外へ押し出す。circles は {x, z, r} で、
 * margin は船の分の余白。押し出した後の [x, z] を返す。
 */
function sailPushOutOfCircles(x: number, z: number, circles: Array<{ x: number; z: number; r: number }>, margin: number): [number, number] {
  let px = x, pz = z;
  for (const c of circles) {
    const dx = px - c.x, dz = pz - c.z;
    const dist = Math.hypot(dx, dz);
    const minDist = c.r + margin;
    if (dist >= minDist) continue;
    if (dist < 1e-4) { px = c.x + minDist; pz = c.z; continue; }
    px = c.x + (dx / dist) * minDist;
    pz = c.z + (dz / dist) * minDist;
  }
  return [px, pz];
}

/** 海の範囲 (半径 radius の円) の内側に収める */
function sailClampToSea(x: number, z: number, radius: number): [number, number] {
  const dist = Math.hypot(x, z);
  if (dist <= radius || dist < 1e-4) return [x, z];
  return [(x / dist) * radius, (z / dist) * radius];
}

/* ---------------------------------------------------------
   状態
--------------------------------------------------------- */
let sailVisitedPorts: Set<number> = new Set();
let sailingActive = false;
let sailSeaBuilt = false;
let sailSeaGroup: any = null;
let sailHeading = 0;        // 船の進行方向 (島の移動と同じ atan2(dx, dz) 規約)
let sailSpeed = 0;          // 現在の速さ
let sailCamYaw = 0;         // カメラ用の緩やかに追う向き
let sailTime = 0;           // 揺れアニメーション用
let sailTransitioning = false; // 上陸・帰港の暗転中は操作を受けない
let sailPromptTarget: string | null = null;  // 確認表示中の対象 ('home' or stageNo)
let sailDeclinedKey: string | null = null;   // 「やめる」を選んだ対象 (離れるまで再表示しない)
let sailHomeArmed = false; // 出航直後は帰港確認を出さない (一度港から離れたら有効化する)
let sailHudLabelAt = 0;
/** 開始時に控える、船の港ローカル変換 (帰港時にそのまま戻す) */
let sailBoatHome: { pos: any; rot: any; scale: any } | null = null;
/** 開始時に控える、島シーンのフォグとカメラの遠方クリップ (復元用) */
let sailSavedFog: { near: number; far: number } | null = null;
let sailSavedCamFar = 60;
let sailMenuButtonsDisplay: string | null = null;

/* ---------------------------------------------------------
   解放・発見の判定
--------------------------------------------------------- */
function isSailingFeatureOn(): boolean {
  return typeof window !== 'undefined' && !!(window as any).FEATURE_FLAGS?.sailing;
}

/** 船移動が解放されているか (フラグON かつ ステージ1クリア後) */
function isSailingUnlocked(): boolean {
  if (!isSailingFeatureOn()) return false;
  return typeof isStageCleared === 'function' ? isStageCleared(1) : false;
}

function isSailPortVisited(stageNo: number): boolean {
  return sailVisitedPorts.has(stageNo);
}

/**
 * 発見ゲート: このステージは「ステージ選択から出発できない」状態か。
 * フラグOFF・未解放・海に無いステージ・発見済み では常に false
 * (=従来どおり出発できる)。island-stage.ts の出発ハンドラと詳細表示が使う。
 */
function isSailDiscoveryBlocked(stageNo: number): boolean {
  if (!isSailingUnlocked()) return false;
  if (!SAIL_PORT_NOS.includes(stageNo)) return false;
  return !sailVisitedPorts.has(stageNo);
}

function markSailPortVisited(stageNo: number): void {
  if (!SAIL_PORT_NOS.includes(stageNo)) return;
  sailVisitedPorts.add(stageNo);
}

/* ---------------------------------------------------------
   セーブ (任意項目 sailing)。「航行中」の状態は保存しない。
--------------------------------------------------------- */
function getSailingSaveState(): { visitedPorts: number[] } {
  return { visitedPorts: Array.from(sailVisitedPorts).sort((a, b) => a - b) };
}

function restoreSailingSaveState(state: any): void {
  sailVisitedPorts = new Set();
  if (state && Array.isArray(state.visitedPorts)) {
    state.visitedPorts.forEach((n: any) => {
      const no = Math.floor(Number(n));
      if (SAIL_PORT_NOS.includes(no)) sailVisitedPorts.add(no);
    });
  }
  backfillSailVisitedPorts();
}

/**
 * 既存プレイヤーの救済 (旧セーブ互換): この機能より前に到達していた島は
 * 「行ったことがある」ので発見済みとして扱う。判定は進行の記録から導く:
   メインの島はクリア記録、オアシスはイベント側の進行記録から。
 */
function backfillSailVisitedPorts(): void {
  [1, 2].forEach(no => {
    if (typeof isStageCleared === 'function' && isStageCleared(no)) sailVisitedPorts.add(no);
  });
  const garden = typeof (window as any).getEventGardenSaveState === 'function'
    ? (window as any).getEventGardenSaveState() : null;
  if (garden && (((garden.piratesDefeated || 0) > 0) || garden.bossCleared)) {
    sailVisitedPorts.add(99);
  } else if (typeof isEventStageUnlocked === 'function'
    && [101, 102, 103, 104].some(no => isEventStageUnlocked(no))) {
    sailVisitedPorts.add(99);
  }
}

/* ---------------------------------------------------------
   海の見た目 (遠景の島・岩礁・水面)。初回の出航時に一度だけ作る。
   遠景モデルは記号的な低ポリで、影は落とさない (描画負荷と影カメラの
   範囲外対策)。島シーンの静的プロップと同じ作法で、色は素のまま出す。
--------------------------------------------------------- */
function sailMat(color: number): any {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.95 });
}

function buildSailIslandBase(port: SailPortDef): any {
  const g = new THREE.Group();
  const sand = new THREE.Mesh(new THREE.CircleGeometry(port.landRadius + 1.6, 24), sailMat(0xe8d8a8));
  sand.rotation.x = -Math.PI / 2;
  sand.position.y = 0.02;
  g.add(sand);
  const grass = new THREE.Mesh(new THREE.CircleGeometry(port.landRadius, 24), sailMat(0x77b255));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = 0.07;
  g.add(grass);
  // 桟橋 (島から拠点のほうへ伸ばす板)。座標はすべて島ローカル:
  // 拠点→島の単位ベクトル u の逆向き (-u) が「拠点のほう」。
  const len = Math.hypot(port.x, port.z) || 1;
  const ux = port.x / len, uz = port.z / len;
  const dockLocal = { x: -ux * (port.landRadius + 2.5), z: -uz * (port.landRadius + 2.5) };
  const pier = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, Math.hypot(dockLocal.x, dockLocal.z) + 1.5), sailMat(0x9a6a3a));
  pier.position.set(dockLocal.x / 2, 0.12, dockLocal.z / 2);
  pier.rotation.y = Math.atan2(dockLocal.x, dockLocal.z);
  g.add(pier);
  // 島名の看板 (桟橋の付け根に立て、拠点のほうを向ける)
  if (typeof buildSignboard === 'function') {
    const sign = buildSignboard(port.name, '#fff8ec');
    sign.scale.setScalar(3.2);
    sign.position.set(-ux * (port.landRadius - 1.5), 1.1, -uz * (port.landRadius - 1.5));
    sign.rotation.y = Math.atan2(-ux, -uz);
    g.add(sign);
  }
  return g;
}

function decorateSailCakeIsland(g: any): void {
  // ケーキのしま: 3段のケーキとろうそく・さくらんぼ
  const tiers: Array<[number, number, number]> = [
    [2.7, 0.75, 0xfff5f8], [2.0, 0.7, 0xf7a8b8], [1.35, 0.65, 0x8a5a2b],
  ];
  let y = 0.1;
  tiers.forEach(([r, h, color]) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 18), sailMat(color));
    m.position.y = y + h / 2;
    g.add(m);
    y += h;
  });
  for (let i = 0; i < 3; i++) {
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.8, 6), sailMat(0xffffff));
    const a = (i / 3) * Math.PI * 2;
    candle.position.set(Math.cos(a) * 0.7, y + 0.4, Math.sin(a) * 0.7);
    g.add(candle);
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), sailMat(0xffb340));
    flame.position.set(Math.cos(a) * 0.7, y + 0.88, Math.sin(a) * 0.7);
    g.add(flame);
  }
  const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), sailMat(0xd42a3a));
  cherry.position.y = y + 0.25;
  g.add(cherry);
}

function decorateSailWagashiIsland(g: any): void {
  // わがしのしま: 緑の丘と竹と鳥居
  const mound = new THREE.Mesh(new THREE.SphereGeometry(3.4, 14, 10), sailMat(0x5da24a));
  mound.scale.set(1, 0.42, 1);
  mound.position.y = 0.1;
  g.add(mound);
  for (let i = 0; i < 5; i++) {
    const bamboo = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.8, 6), sailMat(0x4e9a3d));
    const a = (i / 5) * Math.PI * 2 + 0.4;
    bamboo.position.set(Math.cos(a) * 4.6, 1.4, Math.sin(a) * 4.6);
    bamboo.rotation.z = Math.cos(a) * 0.08;
    bamboo.rotation.x = Math.sin(a) * 0.08;
    g.add(bamboo);
  }
  const toriiMat = sailMat(0xd43a2a);
  [-0.8, 0.8].forEach(dx => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.4, 8), toriiMat);
    post.position.set(dx, 1.2, -5.4);
    g.add(post);
  });
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 0.22), toriiMat);
  topBar.position.set(0, 2.45, -5.4);
  g.add(topBar);
  const midBar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.16, 0.16), toriiMat);
  midBar.position.set(0, 1.8, -5.4);
  g.add(midBar);
}

function decorateSailOasisIsland(g: any): void {
  // 実りのオアシス: ヤシの木とテントと木箱
  const palmAt = (x: number, z: number, tilt: number) => {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 2.6, 7), sailMat(0x9a6a3a));
    trunk.position.set(x, 1.3, z);
    trunk.rotation.z = tilt;
    g.add(trunk);
    for (let i = 0; i < 4; i++) {
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.2, 5), sailMat(0x3f9e4d));
      const a = (i / 4) * Math.PI * 2 + 0.5;
      frond.position.set(x + Math.cos(a) * 0.8 + tilt * -2.2, 2.85, z + Math.sin(a) * 0.8);
      frond.rotation.z = Math.PI / 2.4 * Math.cos(a);
      frond.rotation.x = -Math.PI / 2.4 * Math.sin(a);
      g.add(frond);
    }
  };
  palmAt(-3.4, -2.2, 0.12);
  palmAt(3.8, 1.4, -0.1);
  palmAt(0.6, -4.6, 0.05);
  const tent = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.6, 4), sailMat(0xff8a5c));
  tent.position.set(2.6, 0.9, -2.8);
  tent.rotation.y = Math.PI / 4;
  g.add(tent);
  [[-2.2, 2.8], [-1.4, 2.8], [-1.8, 3.6]].forEach(([x, z]) => {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), sailMat(0xb5854a));
    crate.position.set(x, 0.5, z);
    g.add(crate);
  });
}

function buildSailSea(): void {
  if (sailSeaBuilt) return;
  sailSeaBuilt = true;
  const group = new THREE.Group();
  group.name = 'sailSea';

  // 水面 (不透明にして、島の水面 (半透明) と重なっても描画が安定するように)
  const sea = new THREE.Mesh(
    new THREE.CircleGeometry(SAIL_SEA_RADIUS + 60, 40),
    new THREE.MeshStandardMaterial({ color: 0x2f8fd0, flatShading: true, roughness: 1 })
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.14;
  group.add(sea);

  // 波紋 (島の周りの波紋と同じ表現を、海にも控えめに散らす)
  const rippleGeo = new THREE.RingGeometry(0.5, 0.72, 20);
  for (let i = 0; i < 9; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xc5efff, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide });
    const ripple = new THREE.Mesh(rippleGeo, mat);
    const a = (i / 9) * Math.PI * 2 + 0.7;
    const r = 34 + (i % 4) * 26;
    ripple.rotation.x = -Math.PI / 2;
    ripple.position.set(Math.cos(a) * r, -0.05, Math.sin(a) * r);
    ripple.scale.setScalar(2.2 + (i % 3));
    group.add(ripple);
  }

  // 目的地の島々
  SAIL_PORTS.forEach(port => {
    const island = buildSailIslandBase(port);
    island.position.set(port.x, 0, port.z);
    // 島ごとの飾りは島ローカル座標で付ける (base の子として島グループへ)
    const deco = new THREE.Group();
    if (port.stageNo === 1) decorateSailCakeIsland(deco);
    else if (port.stageNo === 2) decorateSailWagashiIsland(deco);
    else if (port.stageNo === 99) decorateSailOasisIsland(deco);
    island.add(deco);
    group.add(island);
  });

  // 岩礁
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  SAIL_ROCKS.forEach((rock, i) => {
    const mesh = new THREE.Mesh(rockGeo, sailMat(0x8a8f98));
    mesh.position.set(rock.x, -rock.r * 0.35, rock.z);
    mesh.scale.setScalar(rock.r);
    mesh.rotation.set(i * 1.7, i * 2.3, i * 0.9);
    group.add(mesh);
  });

  group.visible = false;
  islandScene.add(group);
  sailSeaGroup = group;
}

/* ---------------------------------------------------------
   出航・帰港・上陸
--------------------------------------------------------- */
function sailBoat(): any {
  return (typeof islandPort !== 'undefined' && islandPort && islandPort.userData)
    ? islandPort.userData.boat : null;
}

function sailFadeEl(): any {
  return document.getElementById('opening-fade');
}

/** 画面を黒くする (出発カットシーンと同じ opening-fade の作法) */
function sailFadeToBlack(ms: number): void {
  const fadeEl = sailFadeEl();
  if (!fadeEl) return;
  fadeEl.style.display = 'block';
  fadeEl.style.transition = 'none';
  fadeEl.classList.add('hidden'); // 透明な状態から確実に開始する
  void fadeEl.offsetHeight; // 強制リフロー
  fadeEl.style.transition = `opacity ${ms}ms ease`;
  requestAnimationFrame(() => fadeEl.classList.remove('hidden')); // 黒くフェードイン
}

/** 黒から戻す */
function sailFadeFromBlack(ms: number): void {
  const fadeEl = sailFadeEl();
  if (!fadeEl) return;
  fadeEl.style.transition = 'none';
  fadeEl.classList.remove('hidden');
  void fadeEl.offsetHeight;
  fadeEl.style.transition = `opacity ${ms}ms ease`;
  requestAnimationFrame(() => fadeEl.classList.add('hidden'));
}

/** 航行モードに入る。ステージ選択の「船で出航する」から呼ばれる */
function startSailing(): void {
  if (sailingActive || sailTransitioning) return;
  if (!isSailingUnlocked()) {
    if (typeof showToast === 'function') showToast('船移動は ステージ1をクリアすると 解放されるよ');
    return;
  }
  const boat = sailBoat();
  if (!boat) return;
  if (typeof closeStageSelectScreen === 'function') closeStageSelectScreen();
  const io = document.getElementById('island-overlay');
  if (io) io.style.display = 'flex';

  buildSailSea();
  if (sailSeaGroup) sailSeaGroup.visible = true;

  // 船を港 (islandPort の子) から島シーン直下へ移し、ワールド変換を保ったまま
  // 操作対象にする。見た目 (成長段階・パーツ) は同じ船オブジェクトなので
  // 二重管理にならない。帰港時に控えたローカル変換へそのまま戻す。
  sailBoatHome = {
    pos: boat.position.clone(),
    rot: boat.rotation.clone(),
    scale: boat.scale.clone(),
  };
  islandScene.attach(boat);
  const boatWorld = new THREE.Vector3();
  boat.getWorldPosition(boatWorld);
  SAIL_HOME_DOCK.x = boatWorld.x;
  SAIL_HOME_DOCK.z = boatWorld.z;
  // 船首 (-z ローカル) が沖を向いている状態から、進行方向の規約へ変換する
  sailHeading = boat.rotation.y + Math.PI;
  sailSpeed = 0;
  sailCamYaw = sailHeading;
  sailTime = 0;
  sailPromptTarget = null;
  sailDeclinedKey = null;
  sailHomeArmed = false; // 港を離れるまでは帰港確認を出さない (出航直後に誤って出ないように)

  // フォグとカメラの遠方は航行用に広げ、終わったら控えた値へ戻す
  if (islandScene.fog) {
    sailSavedFog = { near: islandScene.fog.near, far: islandScene.fog.far };
  }
  sailSavedCamFar = islandCamera.far;
  islandCamera.far = 600;
  islandCamera.updateProjectionMatrix();

  // 航行中は島メニュー (ボスラッシュ等の別導線) を開けないようにする
  const menuButtons = document.getElementById('island-menu-buttons');
  if (menuButtons) {
    sailMenuButtonsDisplay = menuButtons.style.display;
    menuButtons.style.display = 'none';
  }
  const hud = document.getElementById('sailing-hud');
  if (hud) hud.style.display = 'block';

  sailingActive = true;
  if (typeof showToast === 'function') {
    showToast('⛵ 出航！ 島に近づくと上陸できるよ。港にもどると無料で帰れる');
  }
}

/** 航行モードを終える (船・カメラ・フォグ・HUD をすべて元に戻す) */
function endSailingMode(restoreHeroToPort: boolean): void {
  if (!sailingActive) return;
  sailingActive = false;
  sailTransitioning = false;
  sailSpeed = 0;
  sailPromptTarget = null;
  sailDeclinedKey = null;
  sailHomeArmed = false;
  // 航行用の確認ダイアログが開いたままなら閉じる (島に戻った後に残さない)
  if (typeof (window as any).closeConfirmDialog === 'function') {
    (window as any).closeConfirmDialog('sail-land');
    (window as any).closeConfirmDialog('sail-home');
  }
  if (sailSeaGroup) sailSeaGroup.visible = false;

  const boat = sailBoat();
  if (boat && sailBoatHome) {
    if (typeof islandPort !== 'undefined' && islandPort) islandPort.add(boat);
    boat.position.copy(sailBoatHome.pos);
    boat.rotation.copy(sailBoatHome.rot);
    boat.scale.copy(sailBoatHome.scale);
  }
  sailBoatHome = null;

  if (islandScene.fog && sailSavedFog) {
    islandScene.fog.near = sailSavedFog.near;
    islandScene.fog.far = sailSavedFog.far;
  }
  sailSavedFog = null;
  islandCamera.far = sailSavedCamFar;
  islandCamera.updateProjectionMatrix();

  const menuButtons = document.getElementById('island-menu-buttons');
  if (menuButtons && sailMenuButtonsDisplay !== null) {
    menuButtons.style.display = sailMenuButtonsDisplay;
    sailMenuButtonsDisplay = null;
  }
  const hud = document.getElementById('sailing-hud');
  if (hud) hud.style.display = 'none';

  if (restoreHeroToPort && typeof islandPlayer !== 'undefined' && islandPlayer) {
    islandPlayer.position.set(PORT_POS.x, 0, PORT_POS.z);
    islandPlayer.rotation.y = Math.atan2(-PORT_POS.x, -PORT_POS.z);
  }
  if (typeof followIslandCamera === 'function') followIslandCamera(true);
}

/** 帰港 (無料・無処理)。確認ダイアログと「港にもどる」ボタンの両方から */
function sailReturnToPort(): void {
  if (!sailingActive || sailTransitioning) return;
  sailTransitioning = true;
  sailFadeToBlack(350);
  setTimeout(() => {
    endSailingMode(true);
    sailFadeFromBlack(450);
    if (typeof showToast === 'function') showToast('港にもどった');
  }, 380);
}

/** 目的地の setup 関数を引く (メニュー経由の解決と同じ規則) */
function sailResolveSetupFn(port: SailPortDef): any {
  if (port.stageNo === 99) return (window as any).setupEventStageGarden;
  return (window as any)['setupStage' + port.stageNo];
}

/** 上陸してステージに入る。入場処理は island-stage.ts の共通関数で実行する */
function sailLandAtPort(port: SailPortDef): void {
  if (!sailingActive || sailTransitioning) return;
  const setupFn = sailResolveSetupFn(port);
  if (typeof setupFn !== 'function') {
    if (typeof showToast === 'function') showToast('この先は まだ じゅんびちゅう……');
    return;
  }
  // 発見の登録は「島に辿り着いて上陸しようとした」時点で確定させる。
  // 胃袋が空で入場できなくても、島を見つけた事実は残り、次からは
  // ステージ選択 (ファストトラベル) で同じ門番にかかるだけになる。
  markSailPortVisited(port.stageNo);
  if (typeof saveGame === 'function') saveGame(false);

  if (typeof (window as any).prepareStageEntryDeparture === 'function'
    && !(window as any).prepareStageEntryDeparture()) {
    return; // 非常食の会話が出た / 胃袋が空。航行は続くので立て直して上陸し直せる
  }
  sailTransitioning = true;
  sailFadeToBlack(500);
  setTimeout(() => {
    if (typeof (window as any).commitStageEntryDeparture === 'function') {
      (window as any).commitStageEntryDeparture(port.stageNo === 99
        ? { kind: 'event', stageNo: null }
        : { kind: 'main', stageNo: port.stageNo });
    }
    endSailingMode(false);
    // 食事の消費は遷移の締めで (メニュー経由のカットシーン終了時と同じ位置)
    if (typeof (window as any).consumeActiveMeal === 'function') (window as any).consumeActiveMeal();
    setupFn();
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
  }, 560);
}

/* ---------------------------------------------------------
   確認ダイアログ (上陸・帰港)
--------------------------------------------------------- */
function sailPromptKeyFor(port: SailPortDef | null): string {
  return port ? `port:${port.stageNo}` : 'home';
}

function sailMaybeShowPrompt(): void {
  if (sailTransitioning) return;
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  const boat = sailBoat();
  if (!boat) return;
  const bx = boat.position.x, bz = boat.position.z;

  // 近くの対象 (目的地の桟橋 or 拠点の港) を探す
  let target: SailPortDef | null = null;
  let targetDist = Infinity;
  SAIL_PORTS.forEach(port => {
    const dock = sailDockPoint(port);
    const d = Math.hypot(bx - dock.x, bz - dock.z);
    if (d < targetDist) { targetDist = d; target = port; }
  });
  const homeDist = Math.hypot(bx - SAIL_HOME_DOCK.x, bz - SAIL_HOME_DOCK.z);
  if (homeDist > SAIL_PROMPT_RADIUS + 2) sailHomeArmed = true; // 一度港を離れたら帰港確認が有効になる
  const nearHome = sailHomeArmed && homeDist <= SAIL_PROMPT_RADIUS && homeDist <= targetDist;
  const nearPort = !nearHome && target !== null && targetDist <= SAIL_PROMPT_RADIUS;
  const key = nearHome ? 'home' : (nearPort ? sailPromptKeyFor(target) : null);

  if (key === null) {
    // どの対象からも離れたら「やめる」の記録を解除し、次はまた尋ねる
    sailDeclinedKey = null;
    sailPromptTarget = null;
    return;
  }
  if (sailDeclinedKey === key) return;
  if (sailPromptTarget === key) return;
  sailPromptTarget = key;

  if (nearHome) {
    openConfirmDialog({
      id: 'sail-home',
      message: '港に もどりますか？',
      yesLabel: 'もどる',
      noLabel: 'まだ出る',
      onYes: () => { sailPromptTarget = null; sailReturnToPort(); },
      onNo: () => { sailDeclinedKey = 'home'; sailPromptTarget = null; },
    });
  } else if (target) {
    const port: SailPortDef = target;
    const visited = isSailPortVisited(port.stageNo);
    openConfirmDialog({
      id: 'sail-land',
      message: visited ? `「${port.name}」に 上陸しますか？` : `島を見つけた！ 「${port.name}」に 上陸しますか？`,
      yesLabel: '上陸する',
      noLabel: 'やめる',
      onYes: () => { sailPromptTarget = null; sailLandAtPort(port); },
      onNo: () => { sailDeclinedKey = sailPromptKeyFor(port); sailPromptTarget = null; },
    });
  }
}

/* ---------------------------------------------------------
   毎フレーム更新 (updateIslandPlayer から委譲される)
--------------------------------------------------------- */
function sailInputBlocked(): boolean {
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return true;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return true;
  if (typeof isIslandMenuOpen === 'function' && isIslandMenuOpen()) return true;
  return false;
}

function updateSailing(dt: number): void {
  const boat = sailBoat();
  if (!boat) return;
  sailTime += dt;
  const blocked = sailInputBlocked() || sailTransitioning;

  // --- 入力と操船 ---
  let dx = 0, dz = 0;
  if (!blocked && typeof keys !== 'undefined') {
    if (keys['w'] || keys['arrowup']) dz -= 1;
    if (keys['s'] || keys['arrowdown']) dz += 1;
    if (keys['a'] || keys['arrowleft']) dx -= 1;
    if (keys['d'] || keys['arrowright']) dx += 1;
  }
  const hasInput = (dx !== 0 || dz !== 0);
  if (hasInput) {
    const desired = Math.atan2(dx, dz);
    sailHeading = sailTurnToward(sailHeading, desired, SAIL_TURN_RATE * dt);
  }
  const weatherMult = typeof (window as any).getWeatherMoveSpeedMult === 'function'
    ? (window as any).getWeatherMoveSpeedMult() : 1;
  const targetSpeed = hasInput ? SAIL_MAX_SPEED * weatherMult : 0;
  sailSpeed = sailApproachSpeed(sailSpeed, targetSpeed, hasInput ? 0.55 : 0.35, dt);

  if (Math.abs(sailSpeed) > 0.01) {
    const stepX = Math.sin(sailHeading) * sailSpeed * dt;
    const stepZ = Math.cos(sailHeading) * sailSpeed * dt;
    let nx = boat.position.x + stepX;
    let nz = boat.position.z + stepZ;
    // 障害物 (目的地の島・岩礁・拠点の島) の外へ押し出してから、海の範囲に収める
    const obstacles: Array<{ x: number; z: number; r: number }> = [
      { x: 0, z: 0, r: SAIL_HUB_KEEP_OUT },
      ...SAIL_PORTS.map(p => ({ x: p.x, z: p.z, r: p.landRadius })),
      ...SAIL_ROCKS,
    ];
    [nx, nz] = sailPushOutOfCircles(nx, nz, obstacles, 1.1);
    [nx, nz] = sailClampToSea(nx, nz, SAIL_SEA_RADIUS);
    boat.position.x = nx;
    boat.position.z = nz;
  }

  // --- 船の見た目 (向き・波の揺れ) ---
  const bobPhase = boat.userData && typeof boat.userData.bobPhase === 'number' ? boat.userData.bobPhase : 0;
  boat.position.y = Math.sin(sailTime * 1.3 + bobPhase) * 0.06;
  boat.rotation.set(
    Math.sin(sailTime * 1.1 + bobPhase) * 0.015,
    sailHeading - Math.PI,
    Math.sin(sailTime * 0.9 + bobPhase) * 0.03
  );

  // --- 主人公は甲板に立たせる (出港カットシーンと同じ見せ方) ---
  if (typeof islandPlayer !== 'undefined' && islandPlayer) {
    islandPlayer.position.set(boat.position.x, boat.position.y + 0.39, boat.position.z);
    islandPlayer.rotation.y = sailHeading;
    if (typeof (window as any).updateCharacterPresentation === 'function') {
      (window as any).updateCharacterPresentation(islandPlayer, performance.now());
    }
  }

  // --- カメラ (船の後ろ・少し上から。向きは船より緩やかに追う) ---
  sailCamYaw = sailTurnToward(sailCamYaw, sailHeading, 1.9 * dt);
  const camDist = 13, camHeight = 10.5;
  const camTarget = new THREE.Vector3(
    boat.position.x - Math.sin(sailCamYaw) * camDist,
    camHeight,
    boat.position.z - Math.cos(sailCamYaw) * camDist
  );
  islandCamera.position.lerp(camTarget, 1 - Math.exp(-5 * dt));
  islandCamera.lookAt(boat.position.x + Math.sin(sailCamYaw) * 5, 0.4, boat.position.z + Math.cos(sailCamYaw) * 5);
  if (typeof (window as any).getPortraitFov === 'function') {
    const wantFov = (window as any).getPortraitFov(45, islandCamera.aspect);
    if (Math.abs(islandCamera.fov - wantFov) > 0.01) {
      islandCamera.fov = wantFov;
      islandCamera.updateProjectionMatrix();
    }
  }
  // フォグは航行用に広げ直す (天気の更新が島用の値に戻しても、毎フレーム上書きする)
  if (islandScene.fog) {
    islandScene.fog.near = 70;
    islandScene.fog.far = 300;
  }

  // --- 確認とHUD ---
  if (!blocked) sailMaybeShowPrompt();
  const now = performance.now();
  if (now - sailHudLabelAt > 200) {
    sailHudLabelAt = now;
    sailUpdateHudLabel(boat.position.x, boat.position.z);
  }
}

/** HUDの行き先表示: 一番近い島の名前と距離感を出す */
function sailUpdateHudLabel(bx: number, bz: number): void {
  const label = document.getElementById('sailing-dest-label');
  if (!label) return;
  let best: SailPortDef | null = null;
  let bestDist = Infinity;
  SAIL_PORTS.forEach(port => {
    const d = Math.hypot(bx - port.x, bz - port.z);
    if (d < bestDist) { bestDist = d; best = port; }
  });
  if (!best) return;
  const port: SailPortDef = best;
  const visitedMark = isSailPortVisited(port.stageNo) ? '' : '（まだ見つけていない）';
  label.textContent = `🧭 いちばん近い島: ${port.name}${visitedMark} ・ あと ${Math.max(0, Math.round(bestDist - port.landRadius))}m`;
}

/** 「船で出航する」ボタンの表示を解放状態に合わせる (ステージ選択を開く時に呼ばれる) */
function refreshSailDepartButton(): void {
  const btn = document.getElementById('btn-sail-depart');
  if (btn) btn.style.display = isSailingUnlocked() ? '' : 'none';
}

/* ---------------------------------------------------------
   公開API
--------------------------------------------------------- */
function isSailingActive(): boolean { return sailingActive; }

(window as any).isSailingActive = isSailingActive;
(window as any).updateSailing = updateSailing;
(window as any).startSailing = startSailing;
(window as any).endSailingMode = endSailingMode;
(window as any).sailReturnToPort = sailReturnToPort;
(window as any).isSailingUnlocked = isSailingUnlocked;
(window as any).isSailDiscoveryBlocked = isSailDiscoveryBlocked;
(window as any).isSailPortVisited = isSailPortVisited;
(window as any).markSailPortVisited = markSailPortVisited;
(window as any).refreshSailDepartButton = refreshSailDepartButton;
(window as any).getSailingSaveState = getSailingSaveState;
(window as any).restoreSailingSaveState = restoreSailingSaveState;

// 「港にもどる」ボタン (航行中の非常手段。詰み防止のため常時出しておく)
const btnSailReturnEl = document.getElementById('btn-sail-return');
if (btnSailReturnEl) {
  btnSailReturnEl.addEventListener('click', () => {
    if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
    sailReturnToPort();
  });
}
