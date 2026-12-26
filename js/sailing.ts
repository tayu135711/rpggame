/* =========================================================
   sailing.ts — 船移動 (船で海を巡る層) Phase 0 / 0.5 / 1 / 2 (2026/12/06 追加)
   設計: ~/workspace/ship-sailing-proposal.md (独立レビュー反映済みの最終版)

   実装範囲:
     Phase 0  … 海モードの基盤。新しい描画基盤は作らず、島シーン
                (islandScene / islandRenderer / islandCamera) をそのまま
                拡張する。常駐 WebGL コンテキストは増やさない。
     Phase 0.5… 出発処理の共通化は island-stage.ts 側
                (prepareStageEntryDeparture / commitStageEntryDeparture)。
     Phase 1  … 第1海域「ひだまり海」: ステージ1・2。
     Phase 2  … 海域を全域へ拡張 (第2〜第4海域 + 全ステージの島の配置)、
                漂流物・海上釣り (魚影スポット) を追加 (海流は2026/12/10に
                渦潮ブーストと岩の近道水道へ置き換えた)。
     仕上げ   … 航行カメラを低め・水平寄りにし、航行中は主人公を映さない
                (船が主役の画にする)。ステージ選択で未発見ステージの
                詳細を伏せる表示は island-stage.ts 側 (発見ゲート連動)。
                例外 (設計 2.2): ステージ10 (試練の祭壇) と 17 (最終決戦の間)
                は海に置かない。ステージ9 (カニロードの城) は海面に突き出た
                尖塔だけを出す。ステージ11 (？？？) は発見するまで遠景自体を
                出さず、濃い霧と岩礁だけにしておく。

   決めごと (設計の確定事項):
     - 解放 (=挑戦資格) は一切変えない。変わるのは初回の到達手段だけ:
       未発見の島はステージ選択から出発できず、まず船で辿り着く。
       発見後はステージ選択から即出発できる (ファストトラベル)。
     - 出航・帰港は無料。胃袋などの消費はステージ入場時のみ
       (island-stage.ts の共通関数を上陸時に呼ぶ)。
     - 船移動の解放はステージ1クリア後。序盤のチュートリアル導線は不変。
     - 「航行中」の状態はセーブに残さない。保存するのは visitedPorts と
       船の停泊港 (shipDock)。読み込み時は主人公は拠点の島から始まるが、
       船は最後に上陸した港に留まり、出航はその港から始まる (2026/12/07)。
       発見済みの港へは海図から直接移動できる (未発見・未解放海域は不可)。
     - FEATURE_FLAGS.sailing が OFF なら、発見ゲートも含めて全て従来動作。
   依存: THREE, island-scene.ts (islandScene/islandCamera/islandPort/PORT_POS),
         island-stage.ts (updateIslandPlayer からの委譲・共通入場処理・
         closeIslandOverlay 等), island-fishing.ts (海上釣りの共通部品),
         save.ts (任意項目 sailing の保存/復元フック)
========================================================= */

/* ---------------------------------------------------------
   海域と港の定義
   座標はワールド座標 (拠点の島が原点)。海域ごとに中心を 1000 ずつ
   ずらしてあり、表示中の海域グループだけを見せる。遠景の島は
   記号的な低ポリモデルでよく、ステージ内部の作り込みとは切り離す。
--------------------------------------------------------- */
interface SailAreaDef {
  id: number;
  name: string;
  cx: number; cz: number;   // 海域の中心 (ワールド)
  radius: number;           // 海域の広さ (中心からの半径)
  unlockStageNo: number;    // この海域が開く連動ステージ (0 = 最初から)
}

const SAIL_AREAS: SailAreaDef[] = [
  // 2026/12/09 変更: 島同士の間隔を広げた (半径215→365、配置は中心から1.7倍)。船の移動時間を1.5〜2倍にするため
  { id: 1, name: 'ひだまり海',       cx: 0,    cz: 0, radius: 365, unlockStageNo: 0 },
  { id: 2, name: 'うみかぜ海',       cx: 1000, cz: 0, radius: 365, unlockStageNo: 3 },
  { id: 3, name: 'あらなみ海',       cx: 2000, cz: 0, radius: 365, unlockStageNo: 7 },
  { id: 4, name: 'しんかい・封印海域', cx: 3000, cz: 0, radius: 365, unlockStageNo: 12 },
];

interface SailPortDef {
  stageNo: number;      // 1〜16 (10・17 は海に置かない)
  name: string;
  x: number; z: number; // 島の中心 (ワールド)
  landRadius: number;   // 島の当たり判定 (中心からの半径)
  areaId: number;       // 所属海域
  kind: 'island' | 'spire' | 'hidden';
  sandColor: number;
  landColor: number;
}

const SAIL_PORTS: SailPortDef[] = [
  // 第1海域「ひだまり海」
  { stageNo: 1,  name: 'ケーキのしま',       x: -136, z: -99,  landRadius: 15, areaId: 1, kind: 'island', sandColor: 0xe8d8a8, landColor: 0x77b255 },
  { stageNo: 2,  name: 'わがしのしま',       x: 146, z: -122,  landRadius: 15, areaId: 1, kind: 'island', sandColor: 0xe8d8a8, landColor: 0x77b255 },
  // 第2海域「うみかぜ海」
  { stageNo: 3,  name: 'フルーツパーラーのしま', x: 881, z: -99,  landRadius: 15, areaId: 2, kind: 'island', sandColor: 0xf0dfae, landColor: 0x8fce62 },
  { stageNo: 4,  name: 'カニ軍団のしま',     x: 1136, z: -85,  landRadius: 15, areaId: 2, kind: 'island', sandColor: 0xdfc184, landColor: 0x7ca85c },
  { stageNo: 5,  name: '海の精霊の修行の場', x: 973, z: -197, landRadius: 15, areaId: 2, kind: 'island', sandColor: 0xd8ecf2, landColor: 0x7fc4c9 },
  { stageNo: 6,  name: '魚介のしま',         x: 1160, z: 68,   landRadius: 15, areaId: 2, kind: 'island', sandColor: 0xe8d8a8, landColor: 0x6fae5e },
  // 第3海域「あらなみ海」
  { stageNo: 7,  name: '焼肉のしま',         x: 1864, z: -78,  landRadius: 15, areaId: 3, kind: 'island', sandColor: 0x9a7a5c, landColor: 0x6e5540 },
  // 2026/12/25修正(周AE): STAGES名「パン屋さんのしま」と表記をそろえる(港看板・上陸/解放発表で二つの名前になっていた)
  { stageNo: 8,  name: 'パン屋さんのしま',     x: 2126, z: -112,  landRadius: 15, areaId: 3, kind: 'island', sandColor: 0xf2e3b3, landColor: 0xe8cf87 },
  { stageNo: 9,  name: 'カニロードの城',     x: 1976, z: -204, landRadius: 9,  areaId: 3, kind: 'spire',  sandColor: 0x4a5568, landColor: 0x4a5568 },
  { stageNo: 11, name: '？？？',             x: 2163, z: 92,   landRadius: 15, areaId: 3, kind: 'hidden', sandColor: 0x5a5f6e, landColor: 0x3f4653 },
  // 第4海域「しんかい・封印海域」
  { stageNo: 12, name: '不気味な森',         x: 2857, z: -68,  landRadius: 15, areaId: 4, kind: 'island', sandColor: 0x6a7a5a, landColor: 0x47663c },
  { stageNo: 13, name: '桜餅の記憶', x: 3095, z: -143, landRadius: 15, areaId: 4, kind: 'island', sandColor: 0xf0d7ae, landColor: 0xa87fae },
  { stageNo: 14, name: 'ひえひえの雪国',     x: 2915, z: 95,   landRadius: 15, areaId: 4, kind: 'island', sandColor: 0xffffff, landColor: 0xeef6ff },
  { stageNo: 15, name: 'ほしがきの砂漠',     x: 3150, z: 44,   landRadius: 15, areaId: 4, kind: 'island', sandColor: 0xf0d9a0, landColor: 0xe6c884 },
  { stageNo: 16, name: '龍のひげ飴の谷',     x: 3000, z: -211, landRadius: 15, areaId: 4, kind: 'island', sandColor: 0xf0dfae, landColor: 0xd9a84e },
];
const SAIL_PORT_NOS: number[] = SAIL_PORTS.map(p => p.stageNo);

/** 海域の定義を引く */
/* ---------------------------------------------------------
   海の巨大生物 (2026/12/08 追加): 海域ごとに1種。戦闘にはならず、
   全部任意の寄り道。近づくと並走・発光・上陸・追いかけっこが起きる。
   海図には「巨大生物の気配」として出る。
--------------------------------------------------------- */
interface SailGiantDef {
  id: string;
  areaId: number;
  name: string;
  kind: 'whale' | 'jelly' | 'turtle' | 'shadow';
  homeX: number;
  homeZ: number;
}
const SAIL_GIANTS: SailGiantDef[] = [
  { id: 'whale', areaId: 1, name: 'でかクジラ', kind: 'whale', homeX: 51, homeZ: 105 },
  { id: 'jelly', areaId: 2, name: 'クラゲの群れ', kind: 'jelly', homeX: 1000, homeZ: 58 },
  { id: 'turtle', areaId: 3, name: '巨大海亀', kind: 'turtle', homeX: 2003, homeZ: 75 },
  { id: 'shadow', areaId: 4, name: '巨大な影', kind: 'shadow', homeX: 3000, homeZ: -31 },
];
interface SailGiantState {
  def: SailGiantDef;
  mesh: any;
  x: number; z: number;
  heading: number;
  mode: string;
  modeAt: number;
  phase: number;
  spoutAt: number;
  spoutUntilSailTime: number; // 潮吹き表示の終了(sailTime基準。setTimeoutだと凍結中も消える)
  spoutStartSailTime: number; // 潮吹き表示の開始(sailTime基準。出入り包絡用)
  chaseAt: number;
  escapeHold: number;
  cooldownUntil: number;
  lastNow: number; // 前フレームの実時間(holdPosition中の期限繰り延べ用)
  displayHeading?: number; // 見た目の向き(移動方向 heading へ寄せる。判定・移動は不変)
}
let sailGiants: SailGiantState[] = [];
const SAIL_SHADOW_CHASE_SPEED = 12.5; // 通常航行(10.5)より速く、ダッシュ(15.75)より遅い
/**
 * 巨大生物の当たり判定の半径 (2026/12/10 追加・実機指摘: 甲羅の島に船がめり込む)。
 * 見た目の最大の張り出しに合わせ、岩と同じ押し出しで船を止める。
 * 巨大な影は船の下をくぐる仕様なので判定を持たない。
 */
const SAIL_TURTLE_COLLISION_R = 8.4;  // 甲羅 (6.5×1.15)・頭 (中心から約9.4) を覆う
const SAIL_WHALE_COLLISION_R = 4.2;   // 体の張り出しに合わせる (並走位置は11m先なので干渉しない)
const SAIL_JELLY_COLLISION_R = 4.0;   // 群れの中心のドームに合わせる
/** 海亀の「岸」からの距離 (甲羅の縁を岸として、上陸判定は港と同じ13m) */
function sailTurtleShoreDist(dist: number): number {
  return dist - SAIL_TURTLE_COLLISION_R;
}
/** 巨大生物の当たり判定の円 (判定を持たないものは null) */
function sailGiantObstacle(kind: string, x: number, z: number): { x: number; z: number; r: number } | null {
  if (kind === 'turtle') return { x, z, r: SAIL_TURTLE_COLLISION_R };
  if (kind === 'whale') return { x, z, r: SAIL_WHALE_COLLISION_R };
  if (kind === 'jelly') return { x, z, r: SAIL_JELLY_COLLISION_R };
  return null; // 巨大な影は船の下をくぐる
}
/** 海亀の甲羅の上を歩ける半径 (草地3.6＋砂の縁。純関数) */
const SAIL_TURTLE_WALK_R = 4.1;
/** 甲羅の島の桟橋がある側 (海亀ローカルの +z = しっぽ側)。この lz 以上で「船にもどる」が出る */
const SAIL_TURTLE_PIER_LOCAL_Z = 3.0;
/**
 * ワールド座標を海亀ローカル座標へ写す (純関数)。
 * 海亀の向き heading は進行方向 (atan2(dx,dz))、頭はローカル -z。
 */
function sailTurtleLocalPos(tx: number, tz: number, heading: number, wx: number, wz: number): { lx: number; lz: number } {
  const dx = wx - tx, dz = wz - tz;
  const fwd = dx * Math.sin(heading) + dz * Math.cos(heading);
  const side = dx * Math.cos(heading) - dz * Math.sin(heading);
  return { lx: -side, lz: -fwd };
}
/** 海亀ローカル座標をワールド座標へ写す (純関数) */
function sailTurtleWorldPos(tx: number, tz: number, heading: number, lx: number, lz: number): { x: number; z: number } {
  const fwd = -lz, side = -lx;
  return {
    x: tx + Math.sin(heading) * fwd + Math.cos(heading) * side,
    z: tz + Math.cos(heading) * fwd - Math.sin(heading) * side,
  };
}
/** 甲羅の上の歩行位置を歩ける範囲へ収める (純関数) */
function sailTurtleWalkClamp(lx: number, lz: number): { lx: number; lz: number } {
  const d = Math.hypot(lx, lz);
  if (d <= SAIL_TURTLE_WALK_R || d < 1e-6) return { lx, lz };
  const k = SAIL_TURTLE_WALK_R / d;
  return { lx: lx * k, lz: lz * k };
}
/**
 * 甲羅の島の地面の高さ (純関数)。モデルの形に合わせる:
 * 草地の上面 (半径3.6まで y=3.35) → 草地の斜面 → 砂の上面 (y=2.95)。
 * 以前は半径3.6を境に高さが0.4段差で切り替わり、斜面で体が沈んで見えた
 * (2026/12/11 実機動画)。斜面の表面をそのままなぞる形にして段差を無くす。
 */
function sailTurtleGroundY(lx: number, lz: number): number {
  const r = Math.hypot(lx, lz);
  if (r <= 3.6) return 3.35;
  return Math.max(2.95, 3.35 - (r - 3.6) * (0.5 / 0.6));
}
/** 桟橋のそばか (純関数)。しっぽ側の縁 (半径3.0以上・しっぽ方向60度以内) で船にもどれる */
function sailTurtleNearPier(lx: number, lz: number): boolean {
  const r = Math.hypot(lx, lz);
  return r >= SAIL_TURTLE_PIER_LOCAL_Z && lz >= r * 0.5;
}
/**
 * 甲羅の島の歩行1ステップ (純関数)。
 * カメラの向き (camYaw) は上陸時のまま固定して使う。カメラが主人公の向きを
 * 追いかけると、画面基準の入力と循環して主人公が丘を回り続け、桟橋へ
 * 降りられなくなる (2026/12/11 実機動画)。向きを固定すれば、押し続けた
 * 方向へまっすぐ進み、縁では円に沿ってすべって桟橋側へ寄る。
 */
function sailTurtleWalkStep(
  local: { lx: number; lz: number }, turtleHeading: number,
  inputX: number, inputZ: number, camYaw: number, dt: number,
): { lx: number; lz: number } {
  const mag = Math.hypot(inputX, inputZ);
  if (mag <= 0.12) return local;
  const desired = sailDesiredHeading(inputX, inputZ, camYaw);
  const speed = 4.2 * Math.min(1, mag);
  const dx = Math.sin(desired) * speed * dt;
  const dz = Math.cos(desired) * speed * dt;
  const cur = sailTurtleWorldPos(0, 0, turtleHeading, local.lx, local.lz);
  const nextLocal = sailTurtleLocalPos(0, 0, turtleHeading, cur.x + dx, cur.z + dz);
  return sailTurtleWalkClamp(nextLocal.lx, nextLocal.lz);
}
/** 甲羅の島の桟橋の船の停泊位置 (純関数)。しっぽ側の沖に船首を向けて止める */
function sailTurtleBoatAnchor(tx: number, tz: number, heading: number): { x: number; z: number; heading: number } {
  const p = sailTurtleWorldPos(tx, tz, heading, 0, SAIL_TURTLE_COLLISION_R + 2.6);
  return { x: p.x, z: p.z, heading: Math.atan2(tx - p.x, tz - p.z) };
}

/* ---------------------------------------------------------
   海のお宝 (2026/12/08 追加): 海域ごとに2か所。海図に「！」で出て、
   近づくと引き上げられる。一度取ると消える。
--------------------------------------------------------- */
interface SailTreasureDef {
  id: string;
  areaId: number;
  x: number; z: number;
  coins: number;
  berries: number;
  nuts: number;
}
const SAIL_TREASURES: SailTreasureDef[] = [
  { id: 't1a', areaId: 1, x: -51, z: 162, coins: 800, berries: 3, nuts: 0 },
  { id: 't1b', areaId: 1, x: 207, z: 54, coins: 800, berries: 0, nuts: 3 },
  { id: 't2a', areaId: 2, x: 898, z: 122, coins: 1500, berries: 4, nuts: 0 },
  { id: 't2b', areaId: 2, x: 1156, z: -190, coins: 1500, berries: 0, nuts: 4 },
  { id: 't3a', areaId: 3, x: 1838, z: 146, coins: 2500, berries: 5, nuts: 3 },
  { id: 't3b', areaId: 3, x: 2180, z: -163, coins: 2500, berries: 3, nuts: 5 },
  { id: 't4a', areaId: 4, x: 2838, z: 180, coins: 4000, berries: 6, nuts: 4 },
  { id: 't4b', areaId: 4, x: 3163, z: -105, coins: 4000, berries: 4, nuts: 6 },
];
interface SailTreasureState { def: SailTreasureDef; mesh: any; exit01?: number; enter01?: number; }
let sailTreasures: SailTreasureState[] = [];

function sailTreasureCollected(id: string): boolean {
  const flags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
    : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
  return !!flags['treasure_' + id];
}

/* ---------------------------------------------------------
   お宝地図ゲート (2026/12/10 追加・ユーザー決定)
   海のお宝8か所は、それぞれのお宝地図を手に入れるまで
   海図の印も現地の光も出ず、引き上げもできない。
   地図の入手経路は分散させ、豪華なお宝ほど後半に置く:
   - t1a (800): やること帳「釣りを楽しむ」つりざお2段階目の報酬受取
   - t1b (800): 金の宝箱の地図枠 (30%抽選、ステージ5以降の金箱は確定)。
     地図ゲート導入前にステージ5以降の村のお礼金箱を開け切ったセーブは遅延付与
   - t2a (1500): ブリ/マグロの初釣り
   - t2b (1500): でかクジラとの初遭遇
   - t3a (2500): ステージ7〜12のボス再戦箱の初回
   - t3b (2500): 甲羅の島への初上陸
   - t4a (4000): 巨大な影を初めてまく
   - t4b (4000): ステージ13〜16・イベントのボス再戦箱の初回
   条件を満たし済みの既存セーブは、航行開始・海図表示・各イベント時に
   遅延付与される。回収済みのお宝の地図は付与しない (回収済みのまま)。
--------------------------------------------------------- */
function sailTreasureMapOwned(id: string): boolean {
  const flags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
    : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
  return !!flags['treasure_map_' + id];
}

function sailTreasureMapGrantable(id: string): boolean {
  return !sailTreasureMapOwned(id) && !sailTreasureCollected(id);
}

/** お宝地図を渡す。既に持っている・回収済みのときは何もしない */
function sailGrantTreasureMap(id: string, opts?: { silent?: boolean }): boolean {
  if (!sailTreasureMapGrantable(id)) return false;
  const flags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
    : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
  flags['treasure_map_' + id] = true;
  const st = sailTreasures.find(t => t.def.id === id);
  if (st && st.mesh) {
    st.exit01 = undefined;
    // 2026/12/16 修正(モーション点検ループ26): 航行中に地図が付与されると
    // (クジラ遭遇・甲羅上陸・影をまく等)現地の光が等倍で二値出現していた。
    // 今いる海域のお宝だけ入り包絡で浮かび上がらせ、他海域・非航行時は
    // 従来どおり即時表示にする(付与判定・案内は不変)。
    const def = SAIL_TREASURES.find(t => t.id === id);
    if (sailingActive && def && def.areaId === sailCurrentAreaId && !st.mesh.visible) {
      st.enter01 = 0;
      st.mesh.scale.setScalar(0.001);
    } else {
      st.enter01 = undefined;
      st.mesh.scale.setScalar(1);
    }
    st.mesh.visible = true;
  }
  if (!opts || !opts.silent) {
    if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.fanfare === 'function') (window as any).SFX.fanfare();
    if (typeof showToast === 'function') showToast(sailTreasureMapToastText(sailTreasureMapAreaName(id)), { duration: 4000 });
  }
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}
(window as any).grantTreasureMap = sailGrantTreasureMap;
(window as any).sailTreasureMapOwned = sailTreasureMapOwned;

/**
 * 地図のお宝がある海域の名前 (開いていない海域は伏せて null)。
 * 入手案内で「どの海のお宝か」を伝えるために使う (2026/12/12 見せ方監査)。
 */
function sailTreasureMapAreaName(id: string): string | null {
  const def = SAIL_TREASURES.find(t => t.id === id);
  if (!def) return null;
  return sailIsAreaRevealed(def.areaId) ? sailAreaById(def.areaId).name : null;
}
(window as any).treasureMapAreaName = sailTreasureMapAreaName;

/** 地図入手の案内文 (純関数)。海域が分かるときは名前を出す */
function sailTreasureMapToastText(areaName: string | null): string {
  return areaName
    ? `${areaName}の お宝地図を手に入れた！ 海図に お宝の印が ついたよ`
    : 'お宝地図を手に入れた！ 海図に お宝の印が ついたよ';
}

interface SailTreasureMapEligibilityCtx {
  todoFishingR2Claimed: boolean;
  rareFishInStock: boolean;
  whaleSeen: boolean;
  turtleLanded: boolean;
  shadowSeen: boolean;
  goldChestStage5Opened: boolean;
}

/**
 * ステージ5以降の本線の金箱 (村のお礼金箱) を開封済みか (純粋関数)。
 * 地図ゲート導入前に開け切ったセーブへ t1b を遅延付与するための判定。
 * 星上限つき金箱 (イベント解放・隠し部屋) とボス報酬箱、無限の島の金箱
 * (繰り返し入手できる) は対象にしない。
 */
function sailGoldChestStage5Opened(openedIds: Iterable<string>): boolean {
  for (const id of openedIds) {
    const m = /^village-(\d+)-thanks$/.exec(id);
    if (m && Number(m[1]) >= 5) return true;
  }
  return false;
}

/** 宝箱以外の経路で地図の入手条件を満たしているか (純粋関数) */
function sailTreasureMapEligible(id: string, ctx: SailTreasureMapEligibilityCtx): boolean {
  switch (id) {
    case 't1a': return ctx.todoFishingR2Claimed;
    case 't1b': return ctx.goldChestStage5Opened;
    case 't2a': return ctx.rareFishInStock;
    case 't2b': return ctx.whaleSeen;
    case 't3b': return ctx.turtleLanded;
    case 't4a': return ctx.shadowSeen;
    default: return false;
  }
}

/** 条件を満たしている地図をまとめて付与する (既存セーブの遅延付与もここ) */
function sailCheckTreasureMapGrants(): void {
  const flags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
    : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
  const fishInv: any = (typeof (window as any).fishInventory !== 'undefined') ? (window as any).fishInventory : {};
  const ctx: SailTreasureMapEligibilityCtx = {
    todoFishingR2Claimed: (typeof openedChestIds !== 'undefined') && openedChestIds.has('todo-reward:fishing:r2'),
    rareFishInStock: (fishInv['ブリ'] || 0) > 0 || (fishInv['マグロ'] || 0) > 0,
    whaleSeen: sailGiantSeen('whale'),
    turtleLanded: !!flags.giantTurtleLanded,
    shadowSeen: sailGiantSeen('shadow'),
    goldChestStage5Opened: (typeof openedChestIds !== 'undefined') && sailGoldChestStage5Opened(openedChestIds),
  };
  // まとめて付与するときは案内を1回にまとめる (トーストの上書きで見落とさないため)
  const granted: string[] = [];
  for (const def of SAIL_TREASURES) {
    if (sailTreasureMapEligible(def.id, ctx) && sailGrantTreasureMap(def.id, { silent: true })) {
      granted.push(def.id);
    }
  }
  if (granted.length > 0) {
    if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.fanfare === 'function') (window as any).SFX.fanfare();
    if (typeof showToast === 'function') {
      showToast(granted.length === 1
        ? sailTreasureMapToastText(sailTreasureMapAreaName(granted[0]!))
        : `お宝地図を ${granted.length}枚 手に入れた！ 海図に お宝の印が ついたよ`, { duration: 4000 });
    }
  }
}
(window as any).checkTreasureMapGrants = sailCheckTreasureMapGrants;

interface SailTreasureMapChestInput {
  rarity: string;
  stageNo: number | null;
  isBossReward: boolean;
  isFirstClearReward: boolean;
  starCapped: boolean;
  chestId: string | null;
}

/**
 * 宝箱の地図枠 (純粋関数)。地図が出るときはその地図のIDを返す。
 * 金の宝箱は t1b の枠 (30%抽選、ステージ5以降は確定が天井)。
 * ボス再戦箱は帯ごとに t3a / t4b を初回だけ出す。試練(EX)箱は対象外。
 * 隠しの金箱 (星上限つき) には地図を入れない。
 */
function sailTreasureMapForChest(
  input: SailTreasureMapChestInput,
  owned: (id: string) => boolean,
  collected: (id: string) => boolean,
  rand: () => number,
): string | null {
  const grantable = (id: string) => !owned(id) && !collected(id);
  // 2026/12/10 修正(再点検): 無限の島の金箱は星5対策で星上限つきになったが、
  // 地図枠だけは対象に残す(既存セーブで本線の金箱を開け切った場合の t1b 入手源)。
  const infiniteGold = /^infinite-\d+-f\d+-gold-\d+-\d+$/.test(input.chestId || '');
  if (input.rarity === 'gold' && (!input.starCapped || infiniteGold) && grantable('t1b')) {
    if ((input.stageNo !== null && input.stageNo >= 5) || rand() < 0.3) return 't1b';
    return null;
  }
  if (input.rarity === 'bossGold' && input.isBossReward && !input.isFirstClearReward) {
    if (/^stage10-ex\d+-boss-reward-chest$/.test(input.chestId || '')) return null;
    const s = input.stageNo;
    if (s !== null && s >= 7 && s <= 12 && grantable('t3a')) return 't3a';
    if (s !== null && s >= 13 && grantable('t4b')) return 't4b';
  }
  return null;
}
(window as any).treasureMapForChest = (input: SailTreasureMapChestInput) =>
  sailTreasureMapForChest(input, sailTreasureMapOwned, sailTreasureCollected, Math.random);

/**
 * 取得包絡(2026/12/16 追加・モーション点検ループ20)。漂流物と海のお宝の
 * 目印が取得瞬間に visible=false で二値消失していた。取得条件・報酬・
 * 再出現時刻は即時確定のまま、見た目だけ持ち上げながら縮めて消す。
 * t は 0..1、戻りは縮み具合(1=元の大きさ、0=消える直前)。
 */
const SAIL_PICKUP_EXIT_SEC = 0.4;
function sailPickupExitScale01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const eased = c * c * (3 - 2 * c);
  return 1 - eased;
}

/**
 * 海のお宝の目印の入り包絡(2026/12/16 追加・モーション点検ループ26)。
 * 取得包絡の逆向きで、両端の速度は0。入り途中で回収されたら
 * exit01 = 1 - enter01 から始めると大きさが跳ばない
 * (enterScale(e) = exitScale(1-e) が恒等式になるため)。
 */
const SAIL_TREASURE_ENTER_SEC = 0.45;
function sailTreasureEnterScale01(t: number): number {
  return 1 - sailPickupExitScale01(t);
}

/** 海のお宝を引き上げる。bonusRawCoins は引き上げミニゲームの完璧ボーナス(未換算) */
function sailCollectTreasure(id: string, bonusRawCoins: number = 0): void {
  const def = SAIL_TREASURES.find(t => t.id === id);
  // 地図が無いお宝は回収そのものもできない (引き上げ開始の判定と二重に守る)
  if (!def || sailTreasureCollected(id) || !sailTreasureMapOwned(id)) return;
  const flags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
    : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
  flags['treasure_' + id] = true;
  const coins = (typeof (window as any).scaleCoinReward === 'function')
    ? (window as any).scaleCoinReward(def.coins + Math.max(0, bonusRawCoins)) : def.coins + Math.max(0, bonusRawCoins);
  const bonusCoins = Math.max(0, coins - ((typeof (window as any).scaleCoinReward === 'function')
    ? (window as any).scaleCoinReward(def.coins) : def.coins));
  if (typeof window.coins === 'number') window.coins += coins;
  if (def.berries > 0 && typeof window.addCompostBerries === 'function') window.addCompostBerries(def.berries);
  if (def.nuts > 0 && typeof window.addCompostNuts === 'function') window.addCompostNuts(def.nuts);
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  const st = sailTreasures.find(t => t.def.id === id);
  // 目印は二値で消さず取得包絡で縮める(回収判定・報酬は上で確定済み)。
  // 入り包絡の途中なら大きさが跳ばない位置から退場を始める(ループ26)。
  if (st && st.mesh) {
    st.exit01 = typeof st.enter01 === 'number' ? 1 - st.enter01 : 0;
    st.enter01 = undefined;
    st.mesh.visible = true;
  }
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.fanfare === 'function') (window as any).SFX.fanfare();
  const extras = [
    def.berries > 0 ? `野いちご${def.berries}こ` : '',
    def.nuts > 0 ? `木の実${def.nuts}こ` : '',
  ].filter(Boolean).join('と');
  // 2026/12/10 変更(ユーザーの実機指摘): 海のお宝の返事3択は外し、獲得行だけ残す
  if (typeof showDialogue === 'function') {
    showDialogue([
      { name: '海のお宝', text: `お宝を 引き上げた！ ${coins}コイン${extras ? 'と' + extras : ''}を 手に入れた${bonusCoins > 0 ? `（完璧な引き上げボーナス +${bonusCoins}コイン！）` : ''}` },
      
    ]);
  } else if (typeof showToast === 'function') {
    showToast(`お宝を 引き上げた！ ${coins}コイン${extras ? 'と' + extras : ''}を 手に入れた`);
  }
  if (typeof saveGame === 'function') saveGame(false);
}
(window as any).sailCollectTreasure = sailCollectTreasure;

/* ---------------------------------------------------------
   お宝引き上げミニゲーム (2026/12/09 追加・ユーザー発案):
   ロープのテンション管理。押して巻くと宝箱が上がるが張りが強くなり、
   張りすぎるとロープが切れる。離すと張りは下がるが宝箱が少し沈む。
   波が予告つきで来て張りが跳ねる。失敗してもお宝は消えず再挑戦でき、
   3回失敗で補助(張りの上限緩和・波の跳ね半分)が出る。
   ノーミス成功で報酬コインの25%ボーナス。成功時のみ sailCollectTreasure を呼ぶ。
--------------------------------------------------------- */
interface SailSalvageDifficulty {
  depth: number;        // 巻き上げ量(深さ)
  windRate: number;     // 巻いている間の上昇速度(/秒)
  tensionRate: number;  // 巻いている間の張りの上がり方(/秒)
  waveMin: number;      // 波の間隔(秒)
  waveMax: number;
  spikeMin: number;     // 波で跳ねる張り
  spikeMax: number;
}
// 難しさは報酬段階(800→4000コイン)に合わせる。
// 2026/12/12 難易度引き上げ(ユーザー許可): 張りの上がり方・波の跳ねと頻度・
// 沈みを強め、予告を短くした。慎重な操作なら全海域クリアでき、
// 張りを見ない操作は海域3・4で半分ほど切れる水準(シミュレーションで確認)。
// 3回失敗の補助(上限120・跳ね半分)は据え置きで、詰みにはならない。
const SAIL_SALVAGE_DIFFICULTY: Record<number, SailSalvageDifficulty> = {
  1: { depth: 110, windRate: 8.5, tensionRate: 10, waveMin: 5, waveMax: 8, spikeMin: 15, spikeMax: 20 },
  2: { depth: 170, windRate: 10, tensionRate: 12, waveMin: 4.2, waveMax: 6.2, spikeMin: 17, spikeMax: 23 },
  3: { depth: 230, windRate: 11, tensionRate: 14, waveMin: 3.4, waveMax: 5.2, spikeMin: 19, spikeMax: 25 },
  4: { depth: 300, windRate: 12.5, tensionRate: 15, waveMin: 2.6, waveMax: 4.4, spikeMin: 21, spikeMax: 27 },
};
const SAIL_SALVAGE_TENSION_LIMIT = 100;
const SAIL_SALVAGE_ASSIST_LIMIT = 120;
const SAIL_SALVAGE_RELEASE_RATE = 17; // 離したときの張りの下がり方(/秒)
const SAIL_SALVAGE_SINK_RATE = 2.6;   // 離したときの沈み(/秒)
const SAIL_SALVAGE_WAVE_WARNING_SEC = 0.7;
const SAIL_SALVAGE_ASSIST_AFTER_FAILS = 3;

interface SailSalvageState {
  def: SailTreasureDef;
  diff: SailSalvageDifficulty;
  progress: number;
  tension: number;
  waveTimer: number;
  waveWarning: boolean;
  fails: number;
  status: 'playing' | 'success' | 'failed';
}
function sailSalvageDifficultyFor(areaId: number): SailSalvageDifficulty {
  return SAIL_SALVAGE_DIFFICULTY[areaId] || SAIL_SALVAGE_DIFFICULTY[1]!;
}
function sailSalvageLimit(state: SailSalvageState): number {
  return state.fails >= SAIL_SALVAGE_ASSIST_AFTER_FAILS ? SAIL_SALVAGE_ASSIST_LIMIT : SAIL_SALVAGE_TENSION_LIMIT;
}
function sailSalvageNewState(def: SailTreasureDef, fails: number, rand: () => number): SailSalvageState {
  const diff = sailSalvageDifficultyFor(def.areaId);
  return {
    def, diff, progress: 0, tension: 0,
    waveTimer: diff.waveMin + rand() * (diff.waveMax - diff.waveMin),
    waveWarning: false, fails, status: 'playing',
  };
}
/** 1フレーム進める。波が当たった瞬間だけ 'wave' を返す(音・演出用) */
function sailSalvageStep(state: SailSalvageState, dt: number, holding: boolean, rand: () => number): 'wave' | null {
  if (state.status !== 'playing' || dt <= 0) return null;
  const diff = state.diff;
  if (holding) {
    state.progress += diff.windRate * dt;
    state.tension += diff.tensionRate * dt;
  } else {
    state.tension = Math.max(0, state.tension - SAIL_SALVAGE_RELEASE_RATE * dt);
    state.progress = Math.max(0, state.progress - SAIL_SALVAGE_SINK_RATE * dt);
  }
  let event: 'wave' | null = null;
  state.waveTimer -= dt;
  state.waveWarning = state.waveTimer <= SAIL_SALVAGE_WAVE_WARNING_SEC;
  if (state.waveTimer <= 0) {
    let spike = diff.spikeMin + rand() * (diff.spikeMax - diff.spikeMin);
    if (state.fails >= SAIL_SALVAGE_ASSIST_AFTER_FAILS) spike *= 0.5;
    state.tension += spike;
    state.waveTimer = diff.waveMin + rand() * (diff.waveMax - diff.waveMin);
    state.waveWarning = false;
    event = 'wave';
  }
  if (state.progress >= diff.depth) {
    state.progress = diff.depth;
    state.status = 'success';
  } else if (state.tension >= sailSalvageLimit(state)) {
    state.status = 'failed';
    state.fails += 1;
  }
  return event;
}
/** ノーミス成功のボーナス(未換算コイン)。失敗があれば0 */
function sailSalvagePerfectBonusRaw(def: SailTreasureDef, fails: number): number {
  return fails === 0 ? Math.floor(def.coins * 0.25) : 0;
}

// 2026/12/26追加(周DL): セーブ置き換えの世代。遷移の暗転待ち・引き上げ
// 成功後の受け取り待ちなど、遅れて発火する処理が置き換え前の冒険の
// 上陸・入場・報酬を置き換え後の冒険へ成立させないための印。
let sailSaveEpoch = 0;
let sailSalvageOpen = false;
let sailSalvageState: SailSalvageState | null = null;
// 2026/12/09 夜間点検: 失敗回数はお宝ごとに覚える。「やめる」で閉じて開き直しても
// 完璧ボーナスの条件(ノーミス)と補助の進み具合がリセットされないようにする
const sailSalvageFailsByTreasure: { [id: string]: number } = {};
let sailSalvageHolding = false;
let sailSalvageRaf = 0;
let sailSalvageLastTs = 0;
interface SailSalvageEls {
  overlay: HTMLElement;
  panel: HTMLElement;
  scene: HTMLElement;
  chest: HTMLElement;
  rope: HTMLElement;
  ropeBroken: HTMLElement;
  winch: HTMLElement;
  waveShape: HTMLElement;
  splash: HTMLElement;
  depthFill: HTMLElement;
  depthText: HTMLElement;
  tensionFill: HTMLElement;
  tensionNeedle: HTMLElement;
  wave: HTMLElement;
  assist: HTMLElement;
  status: HTMLElement;
  hold: HTMLElement;
  holdLabel: HTMLElement;
  retry: HTMLElement;
}
let sailSalvageWinchDeg = 0;
// 水しぶき表示の終了(sailSalvageSwayMs基準)。2026/12/16 修正
// (モーション点検ループ24): 実時間期限だとタブ非表示の間に650msが
// 消費され、戻った瞬間に水しぶきだけ消えていた。揺れ時計(dt積算)は
// 縦持ち・タブ非表示で止まるため、表示時間650msのまま凍結に追随する。
let sailSalvageSplashUntil = 0;
let sailSalvageChestY = 178; // 宝箱の表示Y(失敗時は現在位置から海底へ落とす)
let sailSalvageFallFromY: number | null = null; // ロープ切断時の落下開始Y
let sailSalvageFallAgeSec = 0; // 落下開始からの表示時間(dt積算)
let sailSalvageSwayMs = 0; // 宝箱の揺れ位相(dt積算。縦持ちで止まっている間に跳ばない)
let sailSalvageFailSfxPlayed = false;
let sailSalvageEls: SailSalvageEls | null = null;

function sailSalvageSfx(name: string): void {
  const sfx: any = (window as any).SFX;
  if (sfx && typeof sfx[name] === 'function') sfx[name]();
}

function sailSalvageBuildDom(): SailSalvageEls {
  let overlay = document.getElementById('sail-salvage-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'sail-salvage-overlay';
    // 2026/12/12 見た目改善: 海の断面シーン(船・ウィンチ・ロープ・宝箱・海底)で
    // 巻く/張る/波/切断の状態が一目で分かる形にした。数値・判定は不変。
    overlay.innerHTML = `
      <div class="sail-salvage-panel" id="sail-salvage-panel">
        <div class="sail-salvage-title">お宝引き上げ</div>
        <div class="sail-salvage-hint">長押しで巻くと宝箱が上がるよ。ロープが赤く張ったら離そう。波の予告が出たら緩めてね。</div>
        <div class="sail-salvage-assist" id="sail-salvage-assist" style="display:none">ゆっくり引き上げ中（補助：張りの上限が緩んで、波の跳ねも弱いよ）</div>
        <div class="sail-salvage-scene" id="sail-salvage-scene">
          <svg class="sail-salvage-svg" viewBox="0 0 480 210" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
            <defs>
              <linearGradient id="salvage-sea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#2e8fd6"/><stop offset="0.55" stop-color="#1663a8"/><stop offset="1" stop-color="#0b3d6e"/>
              </linearGradient>
              <linearGradient id="salvage-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#bfe9ff"/><stop offset="1" stop-color="#e8f8ff"/>
              </linearGradient>
            </defs>
            <rect x="0" y="0" width="480" height="62" fill="url(#salvage-sky)"/>
            <circle cx="52" cy="26" r="14" fill="#ffd95e"/>
            <g fill="#ffffff" opacity="0.9"><ellipse cx="120" cy="22" rx="30" ry="9"/><ellipse cx="392" cy="16" rx="36" ry="10"/></g>
            <rect x="0" y="62" width="480" height="148" fill="url(#salvage-sea)"/>
            <g fill="#ffffff" opacity="0.10"><polygon points="90,62 130,62 90,210 40,210"/><polygon points="300,62 330,62 310,210 270,210"/></g>
            <path class="salvage-surface" d="M-40 62 q15 -7 30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 L520 74 L-40 74 Z" fill="#7cc7f2" opacity="0.85"/>
            <g class="salvage-bubbles" fill="#dff4ff">
              <circle cx="96" cy="180" r="3.4"/><circle cx="112" cy="150" r="2.4"/><circle cx="368" cy="168" r="3"/><circle cx="386" cy="132" r="2.2"/><circle cx="150" cy="196" r="2.6"/><circle cx="330" cy="192" r="2.8"/>
            </g>
            <g fill="#0a2f52" opacity="0.55">
              <path d="M30 128 q14 -8 28 0 q-14 8 -28 0 Z"/><polygon points="58,128 68,120 68,136"/>
              <path d="M404 104 q12 -7 24 0 q-12 7 -24 0 Z"/><polygon points="428,104 437,97 437,111"/>
            </g>
            <path d="M0 210 L0 196 q60 -12 120 -4 q70 9 130 2 q80 -9 140 0 q50 7 90 0 L480 210 Z" fill="#c9a86a"/>
            <g stroke="#2e8b57" stroke-width="4" fill="none" stroke-linecap="round">
              <path d="M44 200 q-6 -18 2 -30"/><path d="M60 202 q6 -14 -2 -26"/><path d="M424 200 q-6 -18 2 -30"/><path d="M440 202 q6 -14 -2 -26"/>
            </g>
            <g id="sail-salvage-wave-shape" class="salvage-wave-shape">
              <path d="M0 62 q26 -44 58 -34 q-16 4 -18 18 q14 -12 26 -4 q-20 6 -22 20 Z" fill="#1b74c4" stroke="#dff4ff" stroke-width="3"/>
            </g>
            <g class="salvage-ship">
              <path d="M186 58 L294 58 L278 78 L202 78 Z" fill="#8a5a2b" stroke="#2b1810" stroke-width="3"/>
              <rect x="196" y="50" width="88" height="10" rx="3" fill="#a9743f" stroke="#2b1810" stroke-width="2.5"/>
              <rect x="236" y="6" width="6" height="46" fill="#6b4423"/>
              <path d="M242 8 L282 44 L242 44 Z" fill="#fff7e0" stroke="#2b1810" stroke-width="2.5"/>
              <path d="M236 12 L206 42 L236 42 Z" fill="#ffe9b8" stroke="#2b1810" stroke-width="2.5"/>
              <polygon points="242,6 262,11 242,17" fill="#f05b57"/>
            </g>
            <line id="sail-salvage-rope" x1="240" y1="56" x2="240" y2="170" stroke="#e8d9b0" stroke-width="3.5" stroke-linecap="round"/>
            <g id="sail-salvage-rope-broken" style="display:none" stroke="#e8d9b0" stroke-width="3.5" stroke-linecap="round">
              <path d="M240 56 q6 26 -4 44" fill="none"/><path d="M240 150 q-8 18 2 30" fill="none"/>
            </g>
            <g id="sail-salvage-winch">
              <circle cx="240" cy="52" r="11" fill="#5b3a1e" stroke="#2b1810" stroke-width="2.5"/>
              <g stroke="#e8d9b0" stroke-width="3" stroke-linecap="round"><line x1="240" y1="43" x2="240" y2="61"/><line x1="231" y1="52" x2="249" y2="52"/></g>
              <circle cx="240" cy="52" r="3.4" fill="#ffd95e"/>
            </g>
            <g id="sail-salvage-chest">
              <ellipse cx="0" cy="26" rx="30" ry="7" fill="#062a4a" opacity="0.35"/>
              <rect x="-27" y="-6" width="54" height="30" rx="5" fill="#a9743f" stroke="#2b1810" stroke-width="3"/>
              <path d="M-27 -4 a27 15 0 0 1 54 0 Z" fill="#c08b4e" stroke="#2b1810" stroke-width="3"/>
              <rect x="-27" y="-8" width="54" height="6" fill="#ffd95e" stroke="#2b1810" stroke-width="2"/>
              <rect x="-6" y="-16" width="12" height="38" fill="#ffd95e" stroke="#2b1810" stroke-width="2"/>
              <circle cx="0" cy="2" r="6" fill="#f5b301" stroke="#2b1810" stroke-width="2.5"/>
              <circle cx="0" cy="2" r="2.2" fill="#2b1810"/>
            </g>
            <g id="sail-salvage-splash" class="salvage-splash" fill="#eaf7ff">
              <circle cx="214" cy="58" r="4"/><circle cx="232" cy="48" r="3"/><circle cx="252" cy="46" r="3.6"/><circle cx="268" cy="56" r="3"/><circle cx="240" cy="40" r="2.6"/>
            </g>
            <text x="466" y="80" text-anchor="end" class="salvage-sea-label">海面</text>
          </svg>
          <div class="sail-salvage-wave" id="sail-salvage-wave" style="visibility:hidden">波がくる！ 緩めて！</div>
        </div>
        <div class="sail-salvage-label">深さ <span id="sail-salvage-depth-text"></span></div>
        <div class="sail-salvage-bar"><div class="sail-salvage-fill sail-salvage-depth-fill" id="sail-salvage-depth-fill"></div></div>
        <div class="sail-salvage-label">ロープの張り <span class="sail-salvage-tension-note">赤いところまで張ると切れるよ</span></div>
        <div class="sail-salvage-bar sail-salvage-tension-bar">
          <div class="sail-salvage-fill sail-salvage-tension-fill" id="sail-salvage-tension-fill"></div>
          <div class="sail-salvage-tension-needle" id="sail-salvage-tension-needle"></div>
        </div>
        <div class="sail-salvage-status" id="sail-salvage-status"></div>
        <div class="sail-salvage-buttons">
          <button type="button" class="btn sail-salvage-hold" id="sail-salvage-hold"><span id="sail-salvage-hold-label">おして まく</span><span class="sail-salvage-hold-sub">長押し／スペース</span></button>
          <button type="button" class="btn" id="sail-salvage-retry" style="display:none">もういちど</button>
          <button type="button" class="btn" id="sail-salvage-cancel">やめる</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const holdBtn = overlay.querySelector('#sail-salvage-hold') as HTMLElement;
    const setHold = (on: boolean) => { sailSalvageHolding = on; holdBtn.classList.toggle('is-holding', on); };
    holdBtn.addEventListener('pointerdown', e => { e.preventDefault(); setHold(true); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => holdBtn.addEventListener(ev, () => setHold(false)));
    holdBtn.addEventListener('contextmenu', e => e.preventDefault());
    (overlay.querySelector('#sail-salvage-cancel') as HTMLElement).addEventListener('click', () => sailSalvageClose(false));
    (overlay.querySelector('#sail-salvage-retry') as HTMLElement).addEventListener('click', () => sailSalvageRetry());
  }
  const q = (sel: string) => overlay!.querySelector(sel) as HTMLElement;
  return {
    overlay,
    panel: q('#sail-salvage-panel'),
    scene: q('#sail-salvage-scene'),
    chest: q('#sail-salvage-chest'),
    rope: q('#sail-salvage-rope'),
    ropeBroken: q('#sail-salvage-rope-broken'),
    winch: q('#sail-salvage-winch'),
    waveShape: q('#sail-salvage-wave-shape'),
    splash: q('#sail-salvage-splash'),
    depthFill: q('#sail-salvage-depth-fill'),
    depthText: q('#sail-salvage-depth-text'),
    tensionFill: q('#sail-salvage-tension-fill'),
    tensionNeedle: q('#sail-salvage-tension-needle'),
    wave: q('#sail-salvage-wave'),
    assist: q('#sail-salvage-assist'),
    status: q('#sail-salvage-status'),
    hold: q('#sail-salvage-hold'),
    holdLabel: q('#sail-salvage-hold-label'),
    retry: q('#sail-salvage-retry'),
  };
}

/**
 * 2026/12/16 修正(モーション点検ループ20): 波の予告が濃さ0.35で二値出現し、
 * ロープ色も張りの閾値(0.65/0.9)で二値に跳んでいた。予告の長さ・波の
 * 到達時刻・危険判定は不変で、入りだけ包絡にし、色は閾値の手前で寄せる
 * (閾値以上・寄せ帯より下の色は従来どおり)。
 */
function sailSalvageWaveOpacity01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const entry = Math.min(1, c / 0.25);
  const eased = entry * entry * (3 - 2 * entry);
  return (0.35 + c * 0.65) * eased;
}
function sailSalvageRopeColor(ratio: number): string {
  const stops: Array<[number, number, number, number]> = [
    // [張り, R, G, B] 寄せ帯の両端。帯の外は従来色そのまま
    [0.5, 0xe8, 0xd9, 0xb0],
    [0.65, 0xf5, 0x9e, 0x0b],
    [0.8, 0xf5, 0x9e, 0x0b],
    [0.9, 0xf0, 0x5b, 0x57],
  ];
  const r = Math.max(0, Math.min(1, ratio));
  let rgb = stops[stops.length - 1]!.slice(1);
  if (r <= stops[0]![0]) {
    rgb = stops[0]!.slice(1);
  } else {
    for (let i = 1; i < stops.length; i++) {
      if (r <= stops[i]![0]) {
        const a = stops[i - 1]!, b = stops[i]!;
        const k = (r - a[0]) / (b[0] - a[0]);
        rgb = [1, 2, 3].map(j => Math.round(a[j]! + (b[j]! - a[j]!) * k));
        break;
      }
    }
  }
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

/**
 * 2026/12/16 修正(モーション点検ループ43): ロープ切断後の宝箱が
 * 等速150px/秒で落ち、切れた瞬間に速度が0→150px/秒へ跳んでいた。
 * 開始Y・海底178・到達時間(距離/150秒)は従来どおりで、静止から
 * 加速する二乗の落下にする。判定・報酬・再挑戦可否は不変。
 */
function sailSalvageChestFallY(fromY: number, ageSec: number): number {
  const distance = Math.max(0, 178 - fromY);
  if (distance <= 0) return 178;
  const durationSec = distance / 150;
  const p = Math.max(0, Math.min(1, ageSec / durationSec));
  return fromY + distance * p * p;
}

function sailSalvageRender(dt: number = 0): void {
  if (!sailSalvageState || !sailSalvageEls) return;
  const st = sailSalvageState;
  const els = sailSalvageEls;
  const depthRatio = Math.max(0, Math.min(1, st.progress / st.diff.depth));
  els.depthFill.style.width = `${Math.round(depthRatio * 100)}%`;
  els.depthText.textContent = `あと ${Math.max(0, Math.ceil(st.diff.depth - st.progress))}m`;
  const limit = sailSalvageLimit(st);
  const tensionRatio = Math.max(0, Math.min(1, st.tension / limit));
  els.tensionFill.style.width = `${Math.round(tensionRatio * 100)}%`;
  els.tensionFill.classList.toggle('is-danger', st.tension >= limit * 0.9);
  els.tensionNeedle.style.left = `${Math.round(tensionRatio * 100)}%`;
  // 宝箱は海底(178)から海面(84)へ。張りが強いほど小刻みに震える
  sailSalvageSwayMs += Math.max(0, dt) * 1000;
  const shake = st.status === 'playing' ? Math.max(0, tensionRatio - 0.55) * 5 : 0;
  const sway = Math.sin(sailSalvageSwayMs / 420) * 2.2
    + (shake ? Math.sin(sailSalvageSwayMs / 34) * shake : 0);
  // 2026/12/16 修正(モーション点検ループ11): 失敗した瞬間に宝箱が海底へ
  // 瞬間移動していた。現在Yを保持し、短時間で海底(178)へ落とす。
  // 判定・進捗は従来どおり即時確定で、表示だけが追いつく。
  const chestTargetY = st.status === 'failed' ? 178 : 178 - depthRatio * 94;
  if (st.status === 'failed') {
    if (sailSalvageFallFromY === null) {
      sailSalvageFallFromY = sailSalvageChestY;
      sailSalvageFallAgeSec = 0;
    }
    sailSalvageFallAgeSec += Math.max(0, dt);
    sailSalvageChestY = sailSalvageChestFallY(sailSalvageFallFromY, sailSalvageFallAgeSec);
  } else {
    sailSalvageFallFromY = null;
    sailSalvageFallAgeSec = 0;
    sailSalvageChestY = chestTargetY;
  }
  const chestY = sailSalvageChestY;
  els.chest.setAttribute('transform', `translate(${240 + sway} ${chestY}) rotate(${Math.sin(sailSalvageSwayMs / 520) * 2.4})`);
  els.chest.classList.toggle('is-sunk', st.status === 'failed');
  els.rope.style.display = st.status === 'failed' ? 'none' : '';
  els.ropeBroken.style.display = st.status === 'failed' ? '' : 'none';
  els.rope.setAttribute('x2', String(240 + sway));
  els.rope.setAttribute('y2', String(chestY - 18));
  // ロープは張るほど赤く太くなる(色は閾値の手前で寄せる)
  els.rope.setAttribute('stroke', sailSalvageRopeColor(tensionRatio));
  els.rope.setAttribute('stroke-width', String(3.5 + tensionRatio * 1.6));
  if (sailSalvageHolding && st.status === 'playing') sailSalvageWinchDeg = (sailSalvageWinchDeg + Math.max(0, dt) * 540) % 360; // 9度/フレーム(60fps)を秒速へ
  els.winch.setAttribute('transform', `rotate(${sailSalvageWinchDeg} 240 52)`);
  // 波の予告: 大波が右から迫る(残り時間で位置が決まる)
  const warning = st.waveWarning && st.status === 'playing';
  // 警告バッジも不透明度で出し入れする(ループ26。visibilityは遷移後に畳む)
  els.wave.style.visibility = warning ? 'visible' : 'hidden';
  els.wave.style.opacity = warning ? '1' : '0';
  if (warning) {
    const t = Math.max(0, Math.min(1, 1 - st.waveTimer / SAIL_SALVAGE_WAVE_WARNING_SEC));
    els.waveShape.setAttribute('transform', `translate(${430 - t * 150} 0)`);
    els.waveShape.style.opacity = String(sailSalvageWaveOpacity01(t));
  } else {
    els.waveShape.style.opacity = '0';
  }
  els.splash.classList.toggle('is-on', sailSalvageSwayMs < sailSalvageSplashUntil || st.status === 'success');
  els.panel.classList.toggle('is-danger', st.status === 'playing' && st.tension >= limit * 0.9);
  els.panel.classList.toggle('is-failed', st.status === 'failed');
  els.panel.classList.toggle('is-success', st.status === 'success');
  els.holdLabel.textContent = sailSalvageHolding && st.status === 'playing' ? '巻いてる… 離すと緩む' : 'おして まく';
  els.assist.style.display = st.fails >= SAIL_SALVAGE_ASSIST_AFTER_FAILS ? 'block' : 'none';
  if (st.status === 'failed') {
    els.status.textContent = 'ロープが切れた！ お宝は消えていないよ。もういちど挑戦できる。';
    els.hold.style.display = 'none';
    els.retry.style.display = '';
  } else if (st.status === 'success') {
    els.status.textContent = '引き上げ成功！';
    els.hold.style.display = 'none';
    els.retry.style.display = 'none';
  } else {
    els.status.textContent = st.tension >= limit * 0.9 ? '張りすぎ！ 離して！' : '';
    els.hold.style.display = '';
    els.retry.style.display = 'none';
  }
}

function sailSalvageLoop(ts: number): void {
  if (!sailSalvageOpen || !sailSalvageState) return;
  // 2026/12/16 修正(モーション点検ループ13): 縦持ち中は独自 rAF の進行を
  // 保留する(メインループが止まってもサルベージだけ進んでいた)。
  // 水しぶきの期限は揺れ時計基準(ループ24)なので繰り延べは不要。
  // 待ち・数値は不変。
  if ((window as any).portraitOrientationBlocked) {
    // 縦持ち中は keyup が届かないため、巻き長押しはここで解除する
    // (離したのに横復帰後も巻き続けるのを防ぐ)
    if (sailSalvageHolding) {
      sailSalvageHolding = false;
      if (sailSalvageEls) sailSalvageEls.hold.classList.remove('is-holding');
    }
    sailSalvageLastTs = ts;
    sailSalvageRaf = requestAnimationFrame(sailSalvageLoop);
    return;
  }
  const dt = Math.min(0.05, sailSalvageLastTs ? (ts - sailSalvageLastTs) / 1000 : 0);
  sailSalvageLastTs = ts;
  const event = sailSalvageStep(sailSalvageState, dt, sailSalvageHolding, Math.random);
  if (event === 'wave') { sailSalvageSfx('shipCrash'); sailSalvageSplashUntil = sailSalvageSwayMs + 650; }
  sailSalvageRender(dt);
  if (sailSalvageState.status === 'success') {
    const st = sailSalvageState;
    const bonus = sailSalvagePerfectBonusRaw(st.def, st.fails);
    sailSalvageSfx('fanfare');
    // 成功後の閉じ処理も縦持ち中は保留する(450msの待ちはそのまま)。
    // 2026/12/16 修正(モーション点検ループ28): 縦持ちだけ再確認して
    // いたため、タブ非表示中は450msが実時間で過ぎ、閉じ処理と宝の
    // 受け取り・案内が裏で終わっていた。共通の保留タイマーで
    // 縦持ち・タブ非表示とも残り時間を保持する。
    // 2026/12/26修正(周DL): 成功後の待ちの間にセーブが置き換わったら、
    // 置き換え前のお宝報酬を置き換え後の冒険へ付けない(画面の畳みは
    // resetSailingStateForSaveRestore 側で行う)。
    const epochAtSalvageSuccess = typeof sailSaveEpoch !== 'undefined' ? sailSaveEpoch : 0;
    const closeAfterSuccess = () => {
      if ((typeof sailSaveEpoch !== 'undefined' ? sailSaveEpoch : 0) !== epochAtSalvageSuccess) return;
      sailSalvageClose(true);
      sailCollectTreasure(st.def.id, bonus);
    };
    const scheduleClose = (window as any).scheduleHeldTimeout as
      ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
    if (typeof scheduleClose === 'function') scheduleClose(closeAfterSuccess, 450);
    else setTimeout(closeAfterSuccess, 450);
    return;
  }
  if (sailSalvageState.status === 'failed') {
    if (!sailSalvageFailSfxPlayed) {
      sailSalvageFailSfxPlayed = true;
      sailSalvageSfx('shipCrash');
    }
    // 宝箱が海底へ落ちきるまで描画だけ続ける(落ちたら再挑戦ボタン待ち)
    if (sailSalvageChestY < 178) sailSalvageRaf = requestAnimationFrame(sailSalvageLoop);
    return;
  }
  sailSalvageRaf = requestAnimationFrame(sailSalvageLoop);
}

function sailSalvageReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// 2026/12/16 修正(モーション点検ループ43): 引き上げ画面だけ暗幕ごと
// 二値出現・消失していた。村の店・屋台と同じ0.18秒の不透明度遷移で
// 出し入れする。開始・終了判定、報酬、入力可否の確定時刻は不変。
function sailSalvageShowOverlay(overlay: HTMLElement): void {
  const wasHidden = overlay.style.display === 'none' || overlay.style.display === '';
  overlay.style.display = 'flex';
  overlay.style.pointerEvents = 'auto';
  if (wasHidden && !sailSalvageReducedMotion()) {
    overlay.style.opacity = '0';
    requestAnimationFrame(() => { if (sailSalvageOpen) overlay.style.opacity = '1'; });
  } else {
    overlay.style.opacity = '1';
  }
}

function sailSalvageHideOverlay(overlay: HTMLElement): void {
  if (overlay.style.display === 'none') return;
  overlay.style.opacity = '0';
  overlay.style.pointerEvents = 'none';
  if (sailSalvageReducedMotion()) {
    overlay.style.display = 'none';
    return;
  }
  const fold = () => { if (!sailSalvageOpen) overlay.style.display = 'none'; };
  const schedule = (window as any).scheduleHeldTimeout as
    ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
  if (typeof schedule === 'function') schedule(fold, 180);
  else setTimeout(fold, 180);
}

function sailSalvageRetry(): void {
  if (!sailSalvageState) return;
  sailSalvageFailsByTreasure[sailSalvageState.def.id] = sailSalvageState.fails;
  sailSalvageState = sailSalvageNewState(sailSalvageState.def, sailSalvageState.fails, Math.random);
  sailSalvageChestY = 178;
  sailSalvageFallFromY = null;
  sailSalvageFallAgeSec = 0;
  sailSalvageSwayMs = 0;
  sailSalvageSplashUntil = 0; // 揺れ時計を戻すので期限も戻す(前回の水しぶきを持ち越さない)
  sailSalvageFailSfxPlayed = false;
  sailSalvageHolding = false;
  sailSalvageLastTs = 0;
  sailSalvageRender();
  sailSalvageRaf = requestAnimationFrame(sailSalvageLoop);
}

function sailSalvageClose(collected: boolean): void {
  if (sailSalvageState) sailSalvageFailsByTreasure[sailSalvageState.def.id] = sailSalvageState.fails;
  sailSalvageOpen = false;
  sailSalvageHolding = false;
  if (sailSalvageRaf) cancelAnimationFrame(sailSalvageRaf);
  sailSalvageRaf = 0;
  if (sailSalvageEls) sailSalvageHideOverlay(sailSalvageEls.overlay);
  sailSalvageFallFromY = null;
  sailSalvageFallAgeSec = 0;
  sailSalvageState = null;
  void collected;
}

function sailStartSalvage(id: string): void {
  const def = SAIL_TREASURES.find(t => t.id === id);
  // 2026/12/10 追加(お宝地図): 地図がないお宝は引き上げられない
  if (!def || sailTreasureCollected(id) || !sailTreasureMapOwned(id) || sailSalvageOpen) return;
  if (!sailingActive || sailTransitioning || seaBattlePending || seaBattleActive || sailChartOpen) return;
  sailSalvageEls = sailSalvageBuildDom();
  sailSalvageState = sailSalvageNewState(def, sailSalvageFailsByTreasure[def.id] || 0, Math.random);
  sailSalvageChestY = 178;
  sailSalvageFallFromY = null;
  sailSalvageFallAgeSec = 0;
  sailSalvageSwayMs = 0;
  sailSalvageSplashUntil = 0; // 揺れ時計を戻すので期限も戻す(前回の水しぶきを持ち越さない)
  sailSalvageFailSfxPlayed = false;
  sailSalvageOpen = true;
  sailSalvageHolding = false;
  sailSalvageLastTs = 0;
  sailSalvageShowOverlay(sailSalvageEls.overlay);
  sailSalvageRender();
  sailSalvageRaf = requestAnimationFrame(sailSalvageLoop);
}
(window as any).sailStartSalvage = sailStartSalvage;
// 2026/12/26修正(周CO): 場面遷移の掃除(closeAllVisibleOverlays)から
// 「やめる」と同じ閉じ経路を通せるよう公開する。
(window as any).sailSalvageClose = sailSalvageClose;
// 動作確認用: ミニゲームの状態と進行関数への参照 (実機確認・自動確認で使う)
(window as any).sailSalvageDebug = () => ({ state: sailSalvageState, step: sailSalvageStep, render: sailSalvageRender, holding: sailSalvageHolding });

// スペース長押しでも巻ける(ミニゲーム中だけ。操船入力は sailInputBlocked で止める)
document.addEventListener('keydown', e => {
  if (!sailSalvageOpen) return;
  if (e.key === ' ' || e.key === 'Spacebar') {
    e.preventDefault();
    sailSalvageHolding = true;
    if (sailSalvageEls) sailSalvageEls.hold.classList.add('is-holding');
  } else if (e.key === 'Escape') {
    e.preventDefault();
    sailSalvageClose(false);
  }
}, true);
document.addEventListener('keyup', e => {
  if (!sailSalvageOpen) return;
  if (e.key === ' ' || e.key === 'Spacebar') {
    sailSalvageHolding = false;
    if (sailSalvageEls) sailSalvageEls.hold.classList.remove('is-holding');
  }
}, true);
// 2026/12/26修正(周BR): スペース長押し/ボタン長押しのまま画面を離れると
// keyup/pointerupを取りこぼし、戻ったあとも巻き続けてロープが切れていた。
// 離れた時点で長押しを解く(押し直せば再開できる)。
const sailSalvageReleaseHoldOnAway = () => {
  if (!sailSalvageOpen) return;
  sailSalvageHolding = false;
  if (sailSalvageEls) sailSalvageEls.hold.classList.remove('is-holding');
};
window.addEventListener('blur', sailSalvageReleaseHoldOnAway);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') sailSalvageReleaseHoldOnAway();
});

/** 巨大生物の初回遭遇を記録する (初回だけ true) */
function sailGiantMarkSeen(id: string): boolean {
  const flags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
    : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
  const key = 'giantSeen_' + id;
  if (flags[key]) return false;
  flags[key] = true;
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}

function sailGiantSeen(id: string): boolean {
  const flags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
    : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
  return !!flags['giantSeen_' + id];
}

function sailAreaById(areaId: number): SailAreaDef {
  return SAIL_AREAS.find(a => a.id === areaId) || SAIL_AREAS[0]!;
}

/** 港の定義を引く */
function sailPortByStage(stageNo: number): SailPortDef | null {
  return SAIL_PORTS.find(p => p.stageNo === stageNo) || null;
}

/** 上陸判定をする「桟橋の先」の地点。島の中心から海域の中心方向へ landRadius+2.5 */
function sailDockPoint(port: SailPortDef): { x: number; z: number } {
  const area = sailAreaById(port.areaId);
  const dx = area.cx - port.x, dz = area.cz - port.z;
  const len = Math.hypot(dx, dz) || 1;
  const r = port.landRadius + 2.5;
  return { x: port.x + (dx / len) * r, z: port.z + (dz / len) * r };
}

/** 拠点の港に停泊している船の位置 (ワールド)。ここが帰港の目的地 */
const SAIL_HOME_DOCK = { x: -6.7, z: -14.5 };

/** 拠点の島の keep-out 半径 (草地の最大半径 14.5 + 船の余白)。第1海域だけに効く */
const SAIL_HUB_KEEP_OUT = 15.6;
/** 船の最高速 (徒歩 ISLAND_PLAYER_SPEED=3.8 の約2.7倍。天気倍率が別に掛かる) */
const SAIL_MAX_SPEED = 10.5;
/* ---------------------------------------------------------
   船体の傷み (2026/12/08 追加): 岩礁にぶつかると船体が傷む。
   傷むほど見た目がぼろぼろになり(色が暗く・少し傾く)、速度も落ちる。
   港に上陸すると修理されて元に戻る。沈没はしない(詰み防止)。
--------------------------------------------------------- */
const SAIL_HULL_MAX = 100;
let sailHullHp = SAIL_HULL_MAX;
let sailHullHitCooldownUntil = 0;
function sailHullSpeedMult(hull: number): number {
  if (hull >= 50) return 1;
  if (hull >= 25) return 0.85;
  return 0.7;
}
function sailHullDamageForSpeed(speed: number): number {
  if (speed <= 3) return 0;
  return Math.min(30, Math.round((speed - 3) * 2));
}
(window as any).sailHullState = () => ({ hull: sailHullHp, mult: sailHullSpeedMult(sailHullHp) });


/** 旋回速度の上限 (rad/s、最高速時)。低速では下のボーナス分だけ機敏になる。
 * 2026/12/06 調整: 急に切れる感じを弱め、大きくゆったり曲がるよう 2.6→2.2 */
const SAIL_TURN_RATE = 2.2;
/** 旋回: 角度差に対する目標旋回速度の比例ゲイン (1/s)。小さい修正は穏やかに、大きい旋回は上限まで素早く回す。
 * 2026/12/06 調整: 6.0→5.0 (旋回の出だしを緩やかに) */
const SAIL_TURN_GAIN = 5.0;
/** 旋回速度が目標へ追いつく時定数 (秒)。旋回の出だしと止まりを滑らかにする。
 * 2026/12/06 調整: 0.12→0.18 (船らしい重さのある旋回に) */
const SAIL_TURN_TAU = 0.18;
/** 速度が目標へ近づく時定数 (秒)。加速は緩やかに、減速はそれより速く、入力なしは慣性で滑る。
 * 2026/12/06 調整: すっと進んで、すっと緩む「滑る」感覚へ (旧 0.50/0.26/0.35) */
const SAIL_SPEED_TAU_ACCEL = 0.75;
const SAIL_SPEED_TAU_DECEL = 0.45;
const SAIL_SPEED_TAU_COAST = 0.70;
/** 上陸補助の上限へ落とすときだけ使う、しっかりした減速の時定数 (接岸の止まりやすさを保つ) */
const SAIL_SPEED_TAU_DOCK_BRAKE = 0.28;
/** 低速時の旋回上限ボーナス (速度0で +70%)。接岸の向き合わせを機敏にする。
 * 2026/12/06 調整: 高速時はゆったり曲がり、低速 (接岸) では従来以上に機敏に */
const SAIL_LOW_SPEED_TURN_BONUS = 0.70;
/** スティック入力のデッドゾーン (正規化した倒し量)。これ以下は無入力として扱う */
const SAIL_INPUT_DEADZONE = 0.10;
/** アナログ入力の平滑化の時定数 (秒)。指のブレで船首がふらつかないようにする */
const SAIL_INPUT_SMOOTH_TAU = 0.07;
/** 上陸補助が効く距離 (桟橋から)。この範囲で桟橋へ向かうと速度に上限がかかる */
const SAIL_DOCK_ASSIST_RADIUS = 18;
/** 上陸補助の速度上限の傾き (上限 = 距離 × これ) */
const SAIL_DOCK_CAP_SLOPE = 0.72;
/** 上陸補助の速度上限の下限 (桟橋のすぐそばでもこの速さで寄れる) */
const SAIL_DOCK_CAP_FLOOR = 1.6;
/** 魚影への接近補助の速度上限の下限 */
const SAIL_FISH_CAP_FLOOR = 1.4;
/** 上陸補助が最大限効く角度 (進みたい向きと桟橋への向きのずれ、rad) */
const SAIL_DOCK_CAP_ANGLE_FULL = 0.70;
/** 上陸補助が効かなくなる角度 (rad)。横切るとき・離れるときは減速しない */
const SAIL_DOCK_CAP_ANGLE_NONE = 1.13;
/** カメラ追従: 向きの差への比例ゲイン (1/s) */
const SAIL_CAM_FOLLOW_GAIN = 3.2;
/** カメラ追従: 船の旋回速度への先読み係数 (旋回中も船が画面中央付近に収まる) */
const SAIL_CAM_FEEDFORWARD = 0.55;
/** カメラの注視方向の先読み (旋回速度×これ、最大 SAIL_CAM_LEAD_MAX) */
const SAIL_CAM_LEAD = 0.16;
const SAIL_CAM_LEAD_MAX = 0.28;
/**
 * 航行カメラの構図 (2026/12/06: スライムもりもり3の航行画面をお手本に、
 * 船のすぐ後ろ・低い位置から船越しに前方を見る追尾カメラへ変更)。
 * 旧: 距離12.5・高さ5.6・注視点は前方5.5・高さ1.1・FOV45。
 * 近づけた分、FOVを広げて島・岩礁・魚影への見通しを確保する。
 * 船の成長 (マスト最大高さ約2.85) とパーツ装着時でも、船尾の水面との
 * 境目が画面下部に収まり、マスト先端が画面上部に収まる値にしてある。
 */
/** 航行中の船の拡大率 (2026/12/06: ユーザー要望で船を少し大きく。港では元の大きさに戻る) */
const SAIL_BOAT_SCALE = 1.2;
/** 船の当たり判定の半径 (障害物からの余白)。船の拡大に合わせて 1.1→1.3 */
const SAIL_BOAT_RADIUS = 1.3;
// 2026/12/06 調整: 船の拡大 (1.2倍) に合わせ、構図が保てるよう少しだけ引いた
// (旧: 距離5.6・高さ2.9・注視点は前方4.2・高さ1.05)
const SAIL_CAM_DIST = 6.0;
const SAIL_CAM_HEIGHT = 3.0;
const SAIL_CAM_LOOK_AHEAD = 4.5;
const SAIL_CAM_LOOK_HEIGHT = 1.15;
const SAIL_CAM_BASE_FOV = 55;
/**
 * 横に長い画面 (スマホ横持ち等、アスペクト比1.9超) 用の補正。縦が短い分、
 * 上部の航行HUDとマストが重なりやすいため、注視点を上げて船を画面下寄りに置き、
 * FOVを少し広げて船尾が下端で切れないようにする。
 */
const SAIL_CAM_WIDE_ASPECT = 1.9;
const SAIL_CAM_WIDE_LOOK_HEIGHT = 2.05;
const SAIL_CAM_WIDE_FOV = 60;
/** カメラ位置の追従の速さ (1/s)。近いカメラでも旋回に置いていかれないよう旧来より速くする */
const SAIL_CAM_POS_FOLLOW_RATE = 12;
/**
 * 航行カメラのズーム (2026/12/09 追加: 実機要望「周りの景色が分からないので
 * スクロールで視野を広げたい」)。zoom はカメラ距離の倍率で、1 が従来の構図。
 * 引く側 (2.6 で距離15.6・高さ約5.2) を主役にし、寄る側は 0.7 まで。
 * 海面は海域中心から295の広さがあり霧の far は300のため、最大まで引いても
 * 世界の端は露骨に見えない (船が海域の縁にいてもカメラは海面上に収まる)。
 */
const SAIL_CAM_ZOOM_MIN = 0.7;
const SAIL_CAM_ZOOM_MAX = 2.6;
/** ホイール1ノッチ (deltaY 100 / 3行) で目標ズームが変わる割合 */
const SAIL_CAM_ZOOM_WHEEL_STEP = 1.12;
/** 現在のズームが目標へ追いつく速さ (1/s)。急に跳ばず滑らかに引く/寄る */
const SAIL_CAM_ZOOM_FOLLOW_RATE = 7;
/**
 * 上陸/帰港の確認を出す距離 (2026/12/10 実機指摘で 7.5 → 13 へ拡大)。
 * 港は「島の岸からの距離」(中心までの距離 − landRadius) で判定するので、
 * HUD の「あと○m」と同じ物差しで、どの向きから近づいても あと13m で
 * 確認が出る。以前は桟橋の先の点からの距離 7.5 だったため、桟橋の
 * 反対側では あと1m まで近づいても出なかった。拠点の港は点からの距離。
 */
const SAIL_PROMPT_RADIUS = 13;

/**
 * 岩礁 (当たり判定つきの障害物)。航路のど真ん中は避けて配置する。
 * 2026/12/09: 実機要望「岩をもっと大きくして障害物らしい立ち位置に」で
 * 半径を1.7倍 (3.1〜4.4 → 5.3〜7.5) に拡大。拡大で直線航路 (港同士・
 * 港とゲート・出現位置から) を塞ぐ岩と、敵船の巡回に重なる岩は最小限
 * ずらした (配置の検証は test_ship_sailing の岩礁テストで固定する)。
 */
const SAIL_ROCKS: Array<{ x: number; z: number; r: number; areaId: number }> = [
  // 第1海域 (Phase 1 の配置そのまま)
  { x: -54, z: -31, r: 5.8, areaId: 1 }, { x: -82, z: -150, r: 7.5, areaId: 1 }, { x: 71, z: -58, r: 5.8, areaId: 1 },
  { x: 112, z: -184, r: 7, areaId: 1 }, { x: -18, z: -91, r: 5.3, areaId: 1 }, { x: 58, z: -214, r: 5.8, areaId: 1 },
  { x: -105, z: -51, r: 5.3, areaId: 1 }, { x: 179, z: -47, r: 6.3, areaId: 1 }, { x: -177, z: -156, r: 7.5, areaId: 1 },
  { x: -51, z: -204, r: 6.3, areaId: 1 }, { x: 99, z: -238, r: 7, areaId: 1 }, { x: -204, z: -34, r: 7, areaId: 1 },
  // 第2海域
  { x: 940, z: -26, r: 5.8, areaId: 2 }, { x: 1051, z: -162, r: 7, areaId: 2 }, { x: 838, z: -162, r: 6.3, areaId: 2 },
  { x: 1204, z: -162, r: 5.8, areaId: 2 }, { x: 796, z: 76, r: 7, areaId: 2 }, { x: 1076, z: 144, r: 6.3, areaId: 2 },
  { x: 924, z: 94, r: 5.3, areaId: 2 }, { x: 1212, z: 144, r: 7.5, areaId: 2 }, { x: 1017, z: 204, r: 6.3, areaId: 2 },
  { x: 822, z: 187, r: 5.8, areaId: 2 },
  // 第3海域 (ステージ11の周りの岩礁は「姿を伏せる」ための目隠しも兼ねる)
  { x: 1927, z: -165, r: 6.3, areaId: 3 }, { x: 2060, z: -34, r: 5.3, areaId: 3 }, { x: 1804, z: -136, r: 7, areaId: 3 },
  { x: 2204, z: -187, r: 6.3, areaId: 3 }, { x: 1796, z: 51, r: 5.8, areaId: 3 }, { x: 2085, z: 170, r: 7, areaId: 3 },
  { x: 1906, z: 136, r: 5.3, areaId: 3 }, { x: 2218, z: 187, r: 5.8, areaId: 3 }, { x: 2023, z: -106, r: 5.3, areaId: 3 },
  // ステージ11の目隠しの岩礁は島との相対位置を保つ (中心から広げると海域の外へ出るため)
  { x: 2281, z: 112, r: 6.3, areaId: 3 }, { x: 2287, z: 158, r: 5.8, areaId: 3 }, { x: 2233, z: 180, r: 6.3, areaId: 3 },
  // 第4海域
  { x: 2934, z: -156, r: 6.3, areaId: 4 }, { x: 3068, z: -51, r: 5.3, areaId: 4 }, { x: 2804, z: -144, r: 7, areaId: 4 },
  { x: 3204, z: -102, r: 6.3, areaId: 4 }, { x: 2796, z: 26, r: 5.8, areaId: 4 }, { x: 3051, z: 162, r: 7, areaId: 4 },
  { x: 2864, z: 162, r: 5.8, areaId: 4 }, { x: 3212, z: 162, r: 6.3, areaId: 4 }, { x: 2974, z: 204, r: 5.8, areaId: 4 },
  { x: 3119, z: -196, r: 5.8, areaId: 4 },
  // 2026/12/08 追加: 広がった海域の外側にも岩礁を置く (港・ゲート・航路の中心は避ける)
  { x: -289, z: -102, r: 7.1, areaId: 1 }, { x: -255, z: 153, r: 6.5, areaId: 1 }, { x: 255, z: 119, r: 6.8, areaId: 1 },
  { x: 102, z: 289, r: 6.1, areaId: 1 }, { x: -102, z: -314, r: 7.5, areaId: 1 }, { x: 298, z: -204, r: 6.5, areaId: 1 },
  { x: 711, z: -136, r: 6.8, areaId: 2 }, { x: 745, z: 170, r: 6.5, areaId: 2 }, { x: 1255, z: 204, r: 7.1, areaId: 2 },
  { x: 1000, z: 314, r: 6.1, areaId: 2 }, { x: 1306, z: -153, r: 6.8, areaId: 2 }, { x: 898, z: -298, r: 7.5, areaId: 2 },
  { x: 1711, z: -153, r: 7.1, areaId: 3 }, { x: 1745, z: 187, r: 6.5, areaId: 3 }, { x: 2195, z: 148, r: 6.8, areaId: 3 },
  { x: 2000, z: 323, r: 6.1, areaId: 3 }, { x: 2238, z: -272, r: 7.5, areaId: 3 }, { x: 1830, z: -289, r: 6.5, areaId: 3 },
  { x: 2711, z: -170, r: 6.8, areaId: 4 }, { x: 2762, z: 204, r: 6.5, areaId: 4 }, { x: 3289, z: 187, r: 7.1, areaId: 4 },
  { x: 3000, z: 323, r: 6.1, areaId: 4 }, { x: 3255, z: -255, r: 7.5, areaId: 4 }, { x: 2864, z: -306, r: 6.5, areaId: 4 },
  // 2026/12/09 追加: 間隔を広げた分、中ほどの海にも岩礁を足す (港・ゲート・航路の中心は避ける)
  { x: -210, z: 40, r: 6.8, areaId: 1 }, { x: 210, z: 120, r: 6.5, areaId: 1 }, { x: -40, z: 220, r: 6.1, areaId: 1 },
  { x: 120, z: -230, r: 7.1, areaId: 1 },
  { x: 770, z: -140, r: 6.8, areaId: 2 }, { x: 1240, z: 60, r: 6.5, areaId: 2 }, { x: 940, z: 230, r: 6.1, areaId: 2 },
  { x: 1060, z: -240, r: 7.1, areaId: 2 },
  { x: 1770, z: 60, r: 6.8, areaId: 3 }, { x: 2215, z: -71, r: 6.5, areaId: 3 }, { x: 1910, z: -250, r: 6.1, areaId: 3 },
  { x: 2040, z: 240, r: 7.1, areaId: 3 },
  { x: 2772, z: -52, r: 6.8, areaId: 4 }, { x: 3230, z: 140, r: 6.5, areaId: 4 }, { x: 2940, z: 250, r: 6.1, areaId: 4 },
  { x: 3090, z: -250, r: 7.1, areaId: 4 },
  // 2026/12/10 追加: 岩の近道水道 (SAIL_CHANNELS)。航路を横切る岩の壁に
  // 隙間 (見た目幅8) を空け、隙間を通る方が壁の端を回るより短い。
  // 配置は全直線航路を塞がないこと等を test_ship_sailing で固定する。
  { x: 178, z: -84, r: 6.2, areaId: 1 }, { x: 169, z: -76, r: 6.2, areaId: 1 }, { x: 160, z: -67, r: 6.2, areaId: 1 },
  { x: 192, z: -98, r: 6.2, areaId: 1 }, { x: 201, z: -107, r: 6.2, areaId: 1 }, { x: 210, z: -116, r: 6.2, areaId: 1 },
  { x: 1214, z: 57, r: 6.2, areaId: 2 }, { x: 1222, z: 66, r: 6.2, areaId: 2 }, { x: 1230, z: 75, r: 6.2, areaId: 2 },
  { x: 1201, z: 41, r: 6.2, areaId: 2 }, { x: 1193, z: 32, r: 6.2, areaId: 2 }, { x: 1185, z: 23, r: 6.2, areaId: 2 },
  { x: 1962, z: 51, r: 6.2, areaId: 3 }, { x: 1963, z: 39, r: 6.2, areaId: 3 }, { x: 1965, z: 26, r: 6.2, areaId: 3 },
  { x: 1966, z: 14, r: 6.2, areaId: 3 }, { x: 1959, z: 71, r: 6.2, areaId: 3 }, { x: 1958, z: 83, r: 6.2, areaId: 3 },
  { x: 1957, z: 95, r: 6.2, areaId: 3 }, { x: 1955, z: 107, r: 6.2, areaId: 3 },
  { x: 2834, z: 16, r: 6.2, areaId: 4 }, { x: 2841, z: 6, r: 6.2, areaId: 4 }, { x: 2848, z: -4, r: 6.2, areaId: 4 },
  { x: 2855, z: -14, r: 6.2, areaId: 4 }, { x: 2822, z: 33, r: 6.2, areaId: 4 }, { x: 2815, z: 43, r: 6.2, areaId: 4 },
  { x: 2808, z: 53, r: 6.2, areaId: 4 }, { x: 2801, z: 63, r: 6.2, areaId: 4 },
];

/* ---------------------------------------------------------
   海域間ゲート。渦巻く光の輪に触れると暗転して
   隣の海域へ出る。開いていない海域へのゲートは灰色で回らず、
   障害物として船を押し返す (詰みにはならない)。
--------------------------------------------------------- */
interface SailGateDef {
  areaId: number;          // このゲートがある海域
  toAreaId: number;        // 行き先の海域
  x: number; z: number;    // ゲートの位置 (ワールド)
  spawnX: number; spawnZ: number; // 遷移先での出現位置 (ワールド)
  spawnHeading: number;    // 遷移後の船首方向
  label: string;           // 行き先の表示名
}

const SAIL_GATES: SailGateDef[] = [
  { areaId: 1, toAreaId: 2, x: 320,  z: -41, spawnX: 694,  spawnZ: -41, spawnHeading: Math.PI / 2,  label: 'うみかぜ海' },
  { areaId: 2, toAreaId: 1, x: 680,  z: -41, spawnX: 306,  spawnZ: -41, spawnHeading: -Math.PI / 2, label: 'ひだまり海' },
  { areaId: 2, toAreaId: 3, x: 1320, z: 27,  spawnX: 1694, spawnZ: 27,  spawnHeading: Math.PI / 2,  label: 'あらなみ海' },
  { areaId: 3, toAreaId: 2, x: 1680, z: 27,  spawnX: 1306, spawnZ: 27,  spawnHeading: -Math.PI / 2, label: 'うみかぜ海' },
  { areaId: 3, toAreaId: 4, x: 2320,  z: -61, spawnX: 2694,  spawnZ: -61, spawnHeading: Math.PI / 2,  label: 'しんかい・封印海域' },
  { areaId: 4, toAreaId: 3, x: 2680,  z: -61, spawnX: 2306,  spawnZ: -61, spawnHeading: -Math.PI / 2, label: 'あらなみ海' },
];
/** ゲートに触れたと判定する距離 */
const SAIL_GATE_RADIUS = 5.5;
/** 閉じたゲートの解放条件を案内し始める距離 (押し返される位置より外側) */
const SAIL_GATE_NOTICE_RADIUS = 15;

/* ---------------------------------------------------------
   渦潮ブースト (2026/12/10 追加: 海流の置き換え)。渦に入ると
   3秒だけ最高速が1.6倍になる。渦ごとに、離れてから8秒は
   再発動しない (渦の上に居座って無限加速できないように)。
   海図にも渦の位置が出る。任意の寄り道で、進行には必須でない。
--------------------------------------------------------- */
interface SailWhirlpoolDef {
  id: string;
  areaId: number;
  x: number; z: number;  // 渦の中心 (ワールド)
}

const SAIL_WHIRLPOOLS: SailWhirlpoolDef[] = [
  { id: 'w1a', areaId: 1, x: -73, z: -90 },
  { id: 'w1b', areaId: 1, x: 279, z: -80 },
  { id: 'w1c', areaId: 1, x: 106, z: -2 },
  { id: 'w2a', areaId: 2, x: 936, z: -82 },
  { id: 'w2b', areaId: 2, x: 1278, z: 57 },
  { id: 'w2c', areaId: 2, x: 731, z: -75 },
  { id: 'w3a', areaId: 3, x: 1923, z: -72 },
  { id: 'w3b', areaId: 3, x: 2289, z: -7 },
  { id: 'w3c', areaId: 3, x: 2129, z: -158 },
  { id: 'w4a', areaId: 4, x: 2914, z: -71 },
  { id: 'w4b', areaId: 4, x: 3157, z: -11 },
  { id: 'w4c', areaId: 4, x: 3072, z: -187 },
];
/** 渦に入ったと判定する半径 */
const SAIL_WHIRLPOOL_RADIUS = 4;
/** ブースト中の最高速の倍率 (ダッシュ1.5倍とは重なる) */
const SAIL_WHIRLPOOL_BOOST_MULT = 1.6;
/** ブーストの持続秒数 */
const SAIL_WHIRLPOOL_BOOST_SEC = 3;
/** 渦を離れてから再発動できるまでの秒数 */
const SAIL_WHIRLPOOL_COOLDOWN_SEC = 8;

/* ---------------------------------------------------------
   岩の近道水道 (2026/12/10 追加)。航路を横切る岩の壁 (SAIL_ROCKS
   末尾の水道岩) の隙間を通ると、壁の端を回るより短い。
   a→b は隙間の中心線 (隙間中心±30)、from→to は水道が結ぶ航路の
   両端 (桟橋・ゲート)、detour は壁の端を回る中継点。
   隙間の中心線を通れば岩に当たらないことと、隙間経由が迂回より
   短いことを test_ship_sailing で固定する。
--------------------------------------------------------- */
interface SailChannelDef {
  areaId: number;
  ax: number; az: number; bx: number; bz: number;         // 隙間の中心線
  fromX: number; fromZ: number; toX: number; toZ: number; // 航路の両端
  gapX: number; gapZ: number;                             // 隙間の中心
  detourX: number; detourZ: number;                       // 迂回の中継点
}
const SAIL_CHANNELS: SailChannelDef[] = [
  { areaId: 1, ax: 157, az: -101, bx: 213, bz: -81, fromX: 133, fromZ: -111, toX: 320, toZ: -41, gapX: 185, gapZ: -91, detourX: 218, detourZ: -124 },
  { areaId: 2, ax: 1178, az: 55, bx: 1236, bz: 43, fromX: 1144, fromZ: 61, toX: 1320, toZ: 27, gapX: 1207, gapZ: 49, detourX: 1238, detourZ: 84 },
  { areaId: 3, ax: 1991, az: 65, bx: 1931, bz: 57, fromX: 2148, fromZ: 83, toX: 1680, toZ: 27, gapX: 1961, gapZ: 61, detourX: 1954, detourZ: 119 },
  { areaId: 4, ax: 2854, az: 40, bx: 2802, bz: 10, fromX: 2927, fromZ: 82, toX: 2680, toZ: -61, gapX: 2828, gapZ: 25, detourX: 2794, detourZ: 73 },
];

/* ---------------------------------------------------------
   魚影スポット (海上釣り) と漂流物
--------------------------------------------------------- */
interface SailFishSpotDef { areaId: number; x: number; z: number; }

const SAIL_FISH_SPOTS: SailFishSpotDef[] = [
  { areaId: 1, x: -68, z: -162 }, { areaId: 1, x: 94, z: -51 }, { areaId: 1, x: -178, z: -26 },
  { areaId: 2, x: 906, z: -162 }, { areaId: 2, x: 1051, z: 136 }, { areaId: 2, x: 1162, z: -119 },
  { areaId: 3, x: 1890, z: -162 }, { areaId: 3, x: 2102, z: 102 }, { areaId: 3, x: 1932, z: 144 },
  { areaId: 4, x: 2898, z: -162 }, { areaId: 4, x: 3153, z: -51 }, { areaId: 4, x: 2915, z: 144 },
];
/** 魚影スポットに「近づいた」と判定する距離 */
const SAIL_FISH_SPOT_RADIUS = 4.2;

interface SailDriftSpotDef { areaId: number; x: number; z: number; }

const SAIL_DRIFT_SPOTS: SailDriftSpotDef[] = [
  // 2026/12/10 変更: 各海域1つずつを岩の近道水道の出口へ移した (水道を通るご褒美)
  { areaId: 1, x: -42, z: -119 }, { areaId: 1, x: 200, z: -85 }, { areaId: 1, x: -102, z: -187 },
  { areaId: 2, x: 932, z: -34 }, { areaId: 2, x: 1223, z: 46 }, { areaId: 2, x: 864, z: 102 },
  { areaId: 3, x: 1945, z: 59 }, { areaId: 3, x: 2085, z: -170 }, { areaId: 3, x: 1830, z: -102 },
  { areaId: 4, x: 2966, z: -119 }, { areaId: 4, x: 3102, z: 119 }, { areaId: 4, x: 2814, z: 17 },
];
/** 漂流物に触れたと判定する距離 */
const SAIL_DRIFT_RADIUS = 2.4;
/** 漂流物が拾われてから再出現するまでの秒数 */
const SAIL_DRIFT_RESPAWN_SEC = 75;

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
 * スティックの倒し量 (0〜1) を速度の割合へ変換する応答カーブ (1.3乗)。
 * 浅い倒しでは細かく速度を調整でき、深く倒すと気持ちよく加速する。
 */
function sailStickSpeedFraction(mag: number): number {
  const m = Math.max(0, Math.min(1, mag));
  return Math.pow(m, 1.3);
}

/** デッドゾーンを適用して倒し量を 0〜1 に振り直す (dz 以下は 0) */
function sailApplyDeadzone(mag: number, dz: number): number {
  if (!(mag > dz)) return 0;
  return Math.min(1, (mag - dz) / Math.max(0.01, 1 - dz));
}

/**
 * 旋回の1ステップ。角速度 (turnVel) の状態を持ち、角度差に比例した
 * 目標角速度へ滑らかに追いつかせることで、旋回の出だし・止まりを
 * 滑らかにしつつ、小さい修正は穏やかに、大きい旋回は上限速度まで
 * 素早く回す。低速では上限を上げて接岸の向き合わせを機敏にする。
 * 目標を跨がないようステップを角度差で止める (行き過ぎて揺れない)。
 * 戻り値: [新しい heading, 新しい turnVel]
 */
function sailTurnStep(heading: number, desired: number, turnVel: number, speedFrac: number, dt: number): [number, number] {
  const sf = Math.max(0, Math.min(1, speedFrac));
  const maxRate = SAIL_TURN_RATE * (1 + SAIL_LOW_SPEED_TURN_BONUS * (1 - sf));
  const diff = sailAngleDiff(heading, desired);
  const targetVel = Math.max(-maxRate, Math.min(maxRate, diff * SAIL_TURN_GAIN));
  const k = 1 - Math.exp(-Math.max(0, dt) / SAIL_TURN_TAU);
  let vel = turnVel + (targetVel - turnVel) * k;
  let step = vel * dt;
  if (Math.abs(step) >= Math.abs(diff)) { step = diff; vel = 0; }
  return [heading + step, vel];
}

/**
 * 進みたい向きと船首のずれに応じた速度の割合。
 * 正面=1、真横≒0.58、正反対=0.25。大きく向きを変えるときは自然に
 * 減速し、旋回の弧が小さくなって接岸で行き過ぎにくくなる。
 */
function sailAlignmentFactor(diff: number): number {
  const c = (Math.cos(diff) + 1) / 2;
  return 0.25 + 0.75 * Math.pow(c, 1.2);
}

/**
 * 上陸補助の速度上限。対象までの距離 dist と、進みたい向きと対象への
 * 向きのずれ angleToDock (rad) から上限を返す。上限が効かない場合は
 * 大きい値 (30) を返す。対象へ真っ直ぐ向かうときだけ強く効き、
 * 横切るとき・離れるときは効かない (角度で滑らかに弱まる)。
 */
function sailDockSpeedCap(dist: number, angleToDock: number, floor: number): number {
  if (!(dist < SAIL_DOCK_ASSIST_RADIUS)) return 30;
  const a = Math.abs(angleToDock);
  if (a >= SAIL_DOCK_CAP_ANGLE_NONE) return 30;
  const t = Math.min(1, (SAIL_DOCK_CAP_ANGLE_NONE - a) / (SAIL_DOCK_CAP_ANGLE_NONE - SAIL_DOCK_CAP_ANGLE_FULL));
  const cap = Math.max(floor, dist * SAIL_DOCK_CAP_SLOPE);
  return cap + (30 - cap) * (1 - t);
}

/**
 * カメラの向きの1ステップ。船の旋回速度への先読み (フィードフォワード) と
 * 角度差への比例追従を組み合わせ、旋回中も船が画面中央付近に収まり、
 * 旋回が止まるときは滑らかに収まるようにする。
 */
function sailCamYawStep(camYaw: number, heading: number, turnVel: number, dt: number): number {
  const lead = Math.max(-SAIL_CAM_LEAD_MAX, Math.min(SAIL_CAM_LEAD_MAX, turnVel * SAIL_CAM_LEAD));
  const diff = sailAngleDiff(camYaw, heading + lead);
  let step = (diff * SAIL_CAM_FOLLOW_GAIN + turnVel * SAIL_CAM_FEEDFORWARD) * dt;
  if (Math.abs(turnVel) < 0.1 && Math.abs(step) > Math.abs(diff)) step = diff;
  return camYaw + step;
}

/**
 * 入力ベクトルから「進みたい方位」を求める。画面基準 (カメラ相対) で解釈する:
 * スティック上 (inputZ=-1) = カメラの前方へ、右 (inputX=+1) = 画面右へ曲がる。
 * 旧実装は入力をワールド方位へ直接変換していたため、船が -z 以外を向いている
 * ときに左右が画面と逆に感じられた (2026/12/06 実機報告「操作が逆」)。
 * 方位の規約では方位の増加が画面左向きなので、符号を反転して合わせる。
 */
function sailDesiredHeading(inputX: number, inputZ: number, camYaw: number): number {
  return camYaw - Math.atan2(inputX, -inputZ);
}

/**
 * 船体の波の揺れ (2026/12/06 追加: 「波に揺られて滑る」動き)。
 * 上下 (ヒーブ)・前後 (ピッチ)・左右 (ロール) を緩やかな周期で揺らし、
 * 速度に応じた船首の持ち上がりと、旋回に合わせた傾きを足す。
 * 周期: ヒーブ約6.0秒 (副成分約10.1秒)、ピッチ約7.7秒、ロール約9.8秒。
 * 振幅: ヒーブ最大約0.115、ピッチ約1.8度、ロール約2.6度。
 */
/** 船体の傷みを見た目に反映する (船体の色を暗くする)。元の色は初回に控える */
function sailApplyHullDamageVisual(boat: any): void {
  if (!boat || typeof boat.traverse !== 'function') return;
  const wear = 1 - sailHullHp / SAIL_HULL_MAX;
  boat.traverse((o: any) => {
    if (!o || !o.isMesh || !o.material || !o.material.color) return;
    if (o.userData.__hullBaseColor === undefined) o.userData.__hullBaseColor = o.material.color.getHex();
    const base = new THREE.Color(o.userData.__hullBaseColor);
    // 船体らしい茶系・赤系だけを暗くする (帆や旗はそのまま)
    const hsl: any = {};
    base.getHSL(hsl);
    if (hsl.h > 0.02 && hsl.h < 0.12 && hsl.s > 0.15) {
      o.material.color.copy(base).multiplyScalar(1 - wear * 0.45);
    }
  });
}

function sailHullSway(time: number, speedFrac: number, turnVel: number, phase: number): {
  y: number; pitch: number; roll: number;
} {
  const sf = Math.max(0, Math.min(1, speedFrac));
  const y = Math.sin(time * 1.05 + phase) * 0.085 + Math.sin(time * 0.62 + phase * 1.7) * 0.030;
  const pitch = Math.sin(time * 0.82 + phase + 0.6) * 0.032 + 0.014 * sf;
  const lean = Math.max(-0.05, Math.min(0.05, turnVel * 0.03));
  const roll = Math.sin(time * 0.64 + phase * 0.8) * 0.045 + lean;
  return { y, pitch, roll };
}

/** オールの漕ぎ周期 (Hz)。速いほど速く漕ぐ (速度0で0.4Hz、最高速で1.2Hz) */
function sailOarFrequency(speedFrac: number): number {
  const sf = Math.max(0, Math.min(1, speedFrac));
  return 0.4 + 0.8 * sf;
}

/**
 * オールの1周期の動き。phase 0 = 刃を水に入れる (キャッチ、刃は船首寄り)、
 * 0〜π = 水を引く (刃は船尾へ掃き、深く沈む)、π〜2π = 刃を上げて戻す。
 * swing: 前後の掃き角 (正 = 刃が船首寄り)。dip: 刃を沈める角 (正 = 深い)。
 * amp (0〜1) が小さいときは休止姿勢 (swing 0、dip は水面すれすれ) へ寄る。
 */
function sailOarStroke(phase: number, amp: number): { swing: number; dip: number } {
  const a = Math.max(0, Math.min(1, amp));
  const swing = 0.42 * Math.cos(phase) * a;
  const depth = Math.max(0, Math.sin(phase));
  const lift = Math.max(0, -Math.sin(phase));
  const dip = 0.30 + a * (0.18 * depth - 0.12 * lift);
  return { swing, dip };
}

/** ズーム倍率を範囲へ丸める (不正な値は従来の1へ倒す) */
function sailClampSailZoom(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(SAIL_CAM_ZOOM_MIN, Math.min(SAIL_CAM_ZOOM_MAX, value));
}

/**
 * ホイール入力で目標ズームを更新する (純粋関数)。
 * 下スクロール (deltaY>0) で引く (倍率が増える)、上スクロールで寄る。
 * deltaMode は 0=ピクセル (1ノッチ約100)、1=行 (1ノッチ3行)、2=ページ。
 * トラックパッドの細かい deltaY でも滑らかに効くよう、ノッチ数へ換算して
 * 1ノッチ約12%の指数変化にする。極端な入力は3ノッチまでに丸める。
 */
function sailZoomTargetForWheel(current: number, deltaY: number, deltaMode: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return sailClampSailZoom(current);
  const notches = deltaMode === 1 ? deltaY / 3 : (deltaMode === 2 ? deltaY : deltaY / 100);
  const capped = Math.max(-3, Math.min(3, notches));
  return sailClampSailZoom(sailClampSailZoom(current) * Math.pow(SAIL_CAM_ZOOM_WHEEL_STEP, capped));
}

/**
 * ピンチ入力で目標ズームを更新する (純粋関数)。
 * 指を広げる (距離が増える) と寄り、狭めると引く (通常のピンチズームと同じ向き)。
 * 開始時の目標ズームと指間距離を基準に、距離の比で決める。
 */
function sailZoomTargetForPinch(startTarget: number, startDist: number, dist: number): number {
  if (!(startDist > 0) || !(dist > 0)) return sailClampSailZoom(startTarget);
  return sailClampSailZoom(sailClampSailZoom(startTarget) * (startDist / dist));
}

/**
 * 航行カメラの目標位置と注視点。船のすぐ後ろ (船尾から約4.6)・低い位置に置き、
 * 船越しに前方の海・島・岩礁が見える構図にする。純粋関数 (テスト用)。
 * zoom (2026/12/09 追加) は距離の倍率: 距離はそのまま倍率ぶん伸ばし、
 * 高さと注視点の先読みも単調に伸ばして、引くほど周りの海が見えるようにする。
 * 寄るときは注視点を下げて、船尾とマストが画面から外れにくくする。
 * zoom=1 では従来の構図と完全に一致する。FOV は変えない (距離で広げる)。
 */
function sailCameraFrame(boatX: number, boatZ: number, camYaw: number, aspect: number = 1.6, zoom: number = 1): {
  x: number; y: number; z: number; lookX: number; lookY: number; lookZ: number; fov: number;
} {
  const sx = Math.sin(camYaw), cz = Math.cos(camYaw);
  const wide = aspect > SAIL_CAM_WIDE_ASPECT;
  const z = sailClampSailZoom(zoom);
  const dist = SAIL_CAM_DIST * z;
  const height = SAIL_CAM_HEIGHT * (0.55 + 0.45 * z);
  const lookAhead = SAIL_CAM_LOOK_AHEAD * (0.62 + 0.38 * z);
  const baseLookY = wide ? SAIL_CAM_WIDE_LOOK_HEIGHT : SAIL_CAM_LOOK_HEIGHT;
  const lookY = baseLookY * (z < 1 ? z * z : 1 + 0.18 * (z - 1));
  return {
    x: boatX - sx * dist,
    y: height,
    z: boatZ - cz * dist,
    lookX: boatX + sx * lookAhead,
    lookY,
    lookZ: boatZ + cz * lookAhead,
    fov: wide ? SAIL_CAM_WIDE_FOV : SAIL_CAM_BASE_FOV,
  };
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

/** 海域 (中心 cx, cz・半径 radius の円) の内側に収める */
function sailClampToArea(x: number, z: number, area: SailAreaDef): [number, number] {
  const [lx, lz] = sailClampToSea(x - area.cx, z - area.cz, area.radius);
  return [lx + area.cx, lz + area.cz];
}

/** 船が入っている渦 (同じ海域で半径以内)。なければ null */
function sailWhirlpoolAt(x: number, z: number, areaId: number, whirlpools: SailWhirlpoolDef[]): SailWhirlpoolDef | null {
  for (const w of whirlpools) {
    if (w.areaId !== areaId) continue;
    if (Math.hypot(x - w.x, z - w.z) <= SAIL_WHIRLPOOL_RADIUS) return w;
  }
  return null;
}

/** 渦潮ブーストの状態 (セッション内のみ。セーブには残さない) */
interface SailWhirlpoolState {
  boostUntil: number;                        // この時刻まで最高速が上がる
  insideId: string | null;                   // 今入っている渦
  cooldownUntil: Record<string, number>;     // 渦ごとの再発動可能時刻
}
function sailWhirlpoolInitialState(): SailWhirlpoolState {
  return { boostUntil: 0, insideId: null, cooldownUntil: {} };
}

/**
 * 渦潮ブーストを1ステップ進める (純関数)。
 * 渦に入った瞬間にクールダウンが明けていれば発動し、離れた瞬間に
 * その渦のクールダウン (離れてから8秒) が始まる。
 */
function sailWhirlpoolStep(
  state: SailWhirlpoolState, x: number, z: number, areaId: number, now: number,
  whirlpools: SailWhirlpoolDef[]
): { state: SailWhirlpoolState; triggered: string | null } {
  const inside = sailWhirlpoolAt(x, z, areaId, whirlpools);
  const next: SailWhirlpoolState = {
    boostUntil: state.boostUntil,
    insideId: inside ? inside.id : null,
    cooldownUntil: { ...state.cooldownUntil },
  };
  let triggered: string | null = null;
  if (inside && inside.id !== state.insideId) {
    if (now >= (next.cooldownUntil[inside.id] || 0)) {
      next.boostUntil = now + SAIL_WHIRLPOOL_BOOST_SEC;
      triggered = inside.id;
    }
  }
  if (!inside && state.insideId) {
    next.cooldownUntil[state.insideId] = now + SAIL_WHIRLPOOL_COOLDOWN_SEC;
  }
  return { state: next, triggered };
}

/** ブースト中なら最高速の倍率、そうでなければ1 */
function sailWhirlpoolBoostMult(state: SailWhirlpoolState, now: number): number {
  return now < state.boostUntil ? SAIL_WHIRLPOOL_BOOST_MULT : 1;
}

/** 船ダッシュの最高速倍率 */
const SAIL_DASH_MULT = 1.5;
/** ダッシュと渦潮が重なったときの上乗せ倍率 (2026/12/12 実機要望) */
const SAIL_BOOST_SYNERGY_MULT = 1.15;

/**
 * ダッシュと渦潮ブーストを合わせた最高速倍率 (純関数)。
 * 単体は従来どおり (ダッシュ1.5 / 渦潮1.6)。重なると掛け算に
 * さらに1.15倍が乗り、最高速は 10.5×2.76=約29.0 になる
 * (従来の重なり25.2より速く、どちらか一方よりはっきり速い)。
 */
function sailSpeedBoostMult(dashing: boolean, whirlpoolMult: number): number {
  const base = (dashing ? SAIL_DASH_MULT : 1) * whirlpoolMult;
  return dashing && whirlpoolMult > 1 ? base * SAIL_BOOST_SYNERGY_MULT : base;
}

/**
 * 加速演出の強さの目標 (0〜1、純関数)。渦潮は1、ダッシュ単体は
 * 控えめな0.55で同じ航跡・泡・スピードラインを出す (2026/12/12 実機要望)。
 */
function sailBoostFxTarget(dashing: boolean, whirlpoolBoosting: boolean): number {
  if (whirlpoolBoosting) return 1;
  return dashing ? 0.55 : 0;
}

/**
 * ブースト演出の強さ (0〜1) を1ステップ進める (2026/12/10 実機指摘:
 * 「渦潮に乗った！」は出るがスピード感が足りない)。加速の数値
 * (最高速×1.6・3秒・クールダウン8秒) は変えず、FOV・スピードライン・
 * 航跡・水しぶき・船の振動の見た目だけをこの値で滑らかに出し入れする。
 * ブースト中は速く立ち上がり、終わったらゆっくり戻す。
 */
function sailBoostFxStep(fx: number, boosting: boolean | number, dt: number): number {
  const target = typeof boosting === 'number' ? Math.max(0, Math.min(1, boosting)) : (boosting ? 1 : 0);
  const rate = target > fx ? 5 : 2.2;
  const next = fx + (target - fx) * (1 - Math.exp(-rate * Math.max(0, dt)));
  return Math.max(0, Math.min(1, next));
}

/** ブースト中のFOV (演出の強さ0では従来のFOVと完全一致、1で+7度) */
function sailBoostFov(baseFov: number, fx: number): number {
  const f = Math.max(0, Math.min(1, fx));
  return baseFov + 7 * f;
}

/** ブースト中だけ出す航跡の濃さ (演出の強さ0では常に0 = 通常航行は無航跡のまま) */
function sailBoostWakeFade(ageSec: number, speed: number, fx: number): number {
  const f = Math.max(0, Math.min(1, fx));
  return sailWakeFade(ageSec, speed) * f;
}

/**
 * 漂流物の報酬抽選 (r1 で種類、r2 で量)。経済を壊さない小ささに留める:
 * コイン (30〜60) / えさ+3 / あたり (コイン 90〜120)。
 */
function sailRollDriftReward(r1: number, r2: number): { kind: 'coins' | 'bait' | 'jackpot'; amount: number } {
  if (r1 < 0.5) return { kind: 'coins', amount: 30 + Math.floor(r2 * 31) };
  if (r1 < 0.8) return { kind: 'bait', amount: 3 };
  return { kind: 'jackpot', amount: 90 + Math.floor(r2 * 31) };
}

/**
 * 漂流物の再出現位置を決める。海域内のランダムな点のうち、島と岩礁に
 * 重ならない最初の候補を返す (最大 tries 回試して、駄目なら中心付近)。
 */
function sailPickDriftRespawn(area: SailAreaDef, rand: () => number, tries = 8): { x: number; z: number } {
  for (let i = 0; i < tries; i++) {
    const a = rand() * Math.PI * 2;
    const r = 40 + rand() * (area.radius - 60);
    const x = area.cx + Math.cos(a) * r;
    const z = area.cz + Math.sin(a) * r;
    const blocked = SAIL_PORTS.some(p => p.areaId === area.id && Math.hypot(x - p.x, z - p.z) < p.landRadius + 7)
      || SAIL_ROCKS.some(rk => rk.areaId === area.id && Math.hypot(x - rk.x, z - rk.z) < rk.r + 5);
    if (!blocked) return { x, z };
  }
  return { x: area.cx + 30, z: area.cz + 30 };
}

/* ---------------------------------------------------------
   海の敵船 (2026/12/06 追加)
   海上に目に見える敵船が漂い、触れると通常戦闘が始まる。
   2026/12/07 追加: プレイヤーの船を見つけると追いかけてくる
   (自船より少し遅いので、全速で逃げれば振り切れる)。
   戦闘そのものは通常戦闘 (船バトルの大砲フェーズ等は復活させない)。
   敵の編成は既存種と既存のレベル式 (代表ステージ) の範囲で組む:
   敵の強さは種族の baseHp/atk で決まるため、海域のステージ帯に
   合う種族だけを使う。海賊系 (56〜58) はステージ9前後の強さなので
   第3・第4海域の主役にし、序盤の海域は海らしい弱めの種族にする。
   2026/12/07: 実りのオアシス削除に伴い、オアシスの海賊(56〜58)と
   カビカビ船長(59)はこの海の敵船へ移設した。カビ系は弁当につめられない。
--------------------------------------------------------- */
interface SailSeaEnemyAreaDef {
  areaId: number;
  repStageNo: number;   // 戦闘の文脈に使う代表ステージ (レベル・捕獲・BGMの帯)
  leadPool: number[];    // 先頭 (船長格) の候補 ENEMY_TYPES インデックス
  crewPool: number[];    // 仲間の候補
  pirateCrewChance: number; // 仲間が海賊系になる確率 (0〜1)
}

const SAIL_SEA_ENEMY_AREAS: SailSeaEnemyAreaDef[] = [
  // 2026/12/08 変更: 船での敵は全員カビにする決定に合わせ、全海域の編成をカビの船員で組む。
  // 強さの帯は SAIL_SEA_STAT_MULT で海域ごとに寄せる(序盤の海域は弱めに)。
  // ひだまり海 (ステージ1〜2帯): 弱めの船員2〜3体
  { areaId: 1, repStageNo: 2, leadPool: [56, 78], crewPool: [56, 78, 58], pirateCrewChance: 0 },
  // うみかぜ海 (ステージ3〜6帯)
  { areaId: 2, repStageNo: 5, leadPool: [56, 57, 58, 78], crewPool: [56, 57, 58, 77, 78], pirateCrewChance: 0 },
  // あらなみ海 (ステージ7〜11帯): 船員全員が顔ぶれに入る
  { areaId: 3, repStageNo: 9, leadPool: [56, 57, 58, 77, 78, 79], crewPool: [56, 57, 58, 77, 78, 79], pirateCrewChance: 0 },
  // しんかい・封印海域 (ステージ12〜16帯): カビカビ船長も船長格としてまれに現れる
  { areaId: 4, repStageNo: 15, leadPool: [56, 57, 58, 77, 79, 59], crewPool: [56, 57, 58, 77, 78, 79], pirateCrewChance: 0 },
];
const SAIL_PIRATE_TYPE_IDX: number[] = [56, 57, 58, 77, 78, 79];
/**
 * 海域ごとの敵ステータス倍率 (2026/12/08 追加)。
 * 船員の種族はステージ9前後の強さで作られているため、そのまま序盤の海域に出すと
 * 強すぎる。海域の帯に合わせて HP・攻撃を寄せる(報酬も同じ倍率で寄る)。
 */
const SAIL_SEA_STAT_MULT: Record<number, number> = { 1: 0.55, 2: 0.78, 3: 1.0, 4: 1.18 };
/** 海の敵の型を海域の帯に合わせて複製する (元の種族定義は変えない) */
function sailScaleSeaType(type: any, areaId: number): any {
  const mult = SAIL_SEA_STAT_MULT[areaId] ?? 1;
  if (!type || mult === 1) return type;
  return Object.assign({}, type, {
    baseHp: Math.max(1, Math.round((type.baseHp || 1) * mult)),
    atk: Math.max(1, Math.round((type.atk || 1) * mult)),
  });
}

/* ---------------------------------------------------------
   大きな強敵船 (2026/12/07 追加)
   あらなみ海・しんかい封印海域に各1隻。中心はカビカビ船長
   (2026/12/08: 船の敵は全員カビにする決定で海の精霊から変更。船員を呼ぶこともある)。
   レベル帯は海域の帯の上限側に寄せ、編成は3体固定で一段強くする。
   近づくと海が荒れて主人公が気配に気づく演出つき。
--------------------------------------------------------- */
const SAIL_BIG_SHIP_LEAD_IDX = 59; // カビカビ船長 (ENEMY_TYPES)。2026/12/08: 船の敵は全員カビにする決定で海の精霊から変更
/** 大きな強敵船の戦闘文脈の代表ステージ (海域の帯: 3=7〜11 / 4=12〜16 の上限側) */
const SAIL_BIG_SHIP_REP_STAGE: Record<number, number> = { 3: 11, 4: 16 };
/** 大きな強敵船を沈めたときの追加コイン */
const SAIL_BIG_SHIP_BONUS_COINS: Record<number, number> = { 3: 300, 4: 500 };
/** 大きな強敵船に触れたと判定する距離 (船が大きいぶん広め) */
const SAIL_BIG_SHIP_RADIUS = 5.8;
/** 気配の演出が始まる距離と、離れたとみなす距離 (ヒステリシス) */
const SAIL_BIG_PRESENCE_ENTER = 58;
const SAIL_BIG_PRESENCE_EXIT = 74;
/** 気配に気づいたときの主人公のセリフ */
const SAIL_BIG_PRESENCE_LINE = '……大気があれている。でかい船がいる……！';
/** 2026/12/13 追加(ユーザー要望): カビカビ船長の船が近いときの桜餅の警告 */
const SAIL_CAPTAIN_WARNING_SPEAKER = '桜餅';
function sailCaptainWarningLine(shipName: string): string {
  return `ここら辺は危ないから気をつけて。${shipName}の船だよ…！`;
}

/** 海域の敵船編成定義を引く */
function sailSeaEnemyAreaDef(areaId: number): SailSeaEnemyAreaDef {
  return SAIL_SEA_ENEMY_AREAS.find(d => d.areaId === areaId) || SAIL_SEA_ENEMY_AREAS[0]!;
}

/** 敵船の戦闘文脈の代表ステージ。大きな強敵船は海域の帯の上限側を使う */
function sailSeaEnemyRepStage(areaId: number, big: boolean): number {
  if (big && SAIL_BIG_SHIP_REP_STAGE[areaId]) return SAIL_BIG_SHIP_REP_STAGE[areaId]!;
  return sailSeaEnemyAreaDef(areaId).repStageNo;
}

/**
 * 敵船1隻分の編成 (ENEMY_TYPES インデックス列) を決める。
 * 先頭が船長格。人数は2〜3体。乱数は引数で受けてテスト可能にする。
 * 大きな強敵船 (big) はカビカビ船長を中心に3体固定。
 */
function sailPickSeaParty(areaId: number, rand: () => number, big = false): number[] {
  const def = sailSeaEnemyAreaDef(areaId);
  const pickFrom = (pool: number[]): number => pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))]!;
  const party: number[] = [big ? SAIL_BIG_SHIP_LEAD_IDX : pickFrom(def.leadPool)];
  const crewCount = big ? 2 : (rand() < 0.6 ? 1 : 2); // 通常: 2体 60% / 3体 40%。大船は3体固定
  // 2026/12/08: 編成は全員カビの船員。大船の取り巻きも船員から選ぶ
  for (let i = 0; i < crewCount; i++) {
    if (!big && def.pirateCrewChance > 0 && rand() < def.pirateCrewChance) {
      party.push(pickFrom(SAIL_PIRATE_TYPE_IDX));
    } else {
      party.push(pickFrom(def.crewPool));
    }
  }
  return party;
}

/** 大きな強敵船の気配の範囲内か (入る距離と出る距離を分けて連発を防ぐ) */
function sailBigShipPresenceTarget(dist: number, present: boolean): boolean {
  if (dist < SAIL_BIG_PRESENCE_ENTER) return true;
  if (dist > SAIL_BIG_PRESENCE_EXIT) return false;
  return present;
}

/** 敵船の初期配置 (海域ごとに3隻＋後半の海域に大きな強敵船1隻)。港・ゲート・魚影・漂流物の近くは避けてある */
interface SailEnemyShipDef { areaId: number; x: number; z: number; patrolR: number; patrolSpeed: number; phase: number; big?: boolean }
const SAIL_ENEMY_SHIPS: SailEnemyShipDef[] = [
  { areaId: 1, x: -37, z: -173, patrolR: 13, patrolSpeed: 0.07, phase: 0.4 },
  { areaId: 1, x: 88, z: -75, patrolR: 15, patrolSpeed: 0.06, phase: 2.1 },
  { areaId: 1, x: -184, z: -51, patrolR: 11, patrolSpeed: 0.08, phase: 4.0 },
  { areaId: 2, x: 1008, z: -65, patrolR: 14, patrolSpeed: 0.07, phase: 1.2 },
  { areaId: 2, x: 1119, z: 128, patrolR: 13, patrolSpeed: 0.06, phase: 3.3 },
  { areaId: 2, x: 856, z: 8, patrolR: 11, patrolSpeed: 0.08, phase: 5.1 },
  { areaId: 3, x: 2017, z: -65, patrolR: 14, patrolSpeed: 0.07, phase: 0.9 },
  { areaId: 3, x: 1906, z: 51, patrolR: 13, patrolSpeed: 0.06, phase: 2.8 },
  { areaId: 3, x: 2170, z: -162, patrolR: 11, patrolSpeed: 0.08, phase: 4.6 },
  { areaId: 4, x: 3008, z: -51, patrolR: 14, patrolSpeed: 0.07, phase: 1.7 },
  { areaId: 4, x: 3034, z: 128, patrolR: 13, patrolSpeed: 0.06, phase: 3.9 },
  { areaId: 4, x: 2838, z: -128, patrolR: 11, patrolSpeed: 0.08, phase: 5.5 },
  // 大きな強敵船 (2026/12/07 追加): 重い船なので巡回はゆっくり
  { areaId: 3, x: 2128, z: 34, patrolR: 17, patrolSpeed: 0.05, phase: 0.6, big: true },
  { areaId: 4, x: 3144, z: -102, patrolR: 17, patrolSpeed: 0.05, phase: 2.4, big: true },
];
/** 敵船に触れたと判定する距離 */
const SAIL_ENEMY_SHIP_RADIUS = 4.2;
/** 逃げた直後の再エンカウント猶予 (ms) */
const SAIL_ENEMY_SHIP_IMMUNITY_MS = 20000;
/** 倒した敵船が再出現するまでの秒数 */
const SAIL_ENEMY_SHIP_RESPAWN_SEC = 90;
/** 敵船がプレイヤーの船を見つけて追跡を始める距離 (2026/12/07 追加) */
const SAIL_ENEMY_SHIP_DETECT_RADIUS = 28;
/** 追跡を諦めて巡回に戻る距離 (発見距離より大きくして、境界で出入りしない) */
const SAIL_ENEMY_SHIP_GIVEUP_RADIUS = 44;
/** 追跡速度 (自船の最高速度に対する割合)。全速で逃げれば振り切れる */
const SAIL_ENEMY_SHIP_CHASE_SPEED_MULT = 0.82;
/** 追跡時の旋回速度 (rad/秒)。急には曲がれないので、切り返しでも振り切れる */
const SAIL_ENEMY_SHIP_CHASE_TURN_RATE = 1.7;
/** 追跡速度の立ち上がりの時定数 (秒) */
const SAIL_ENEMY_SHIP_CHASE_ACCEL_TAU = 0.9;
/** 巡回へ戻るときの速度 */
const SAIL_ENEMY_SHIP_RETURN_SPEED = 5.2;
/** 敵船の船体半径 (陸地への押し出し用) */
const SAIL_ENEMY_SHIP_HULL_RADIUS = 2.4;

/**
 * 敵船の配置が航行の邪魔にならないか (港・ゲート・魚影・漂流物・岩礁・
 * 拠点の港から十分離れているか) を判定する。初期配置と再出現の両方で使う。
 */
function sailEnemyShipSpotOk(areaId: number, x: number, z: number): boolean {
  const area = sailAreaById(areaId);
  if (Math.hypot(x - area.cx, z - area.cz) > area.radius - 14) return false;
  if (areaId === 1 && Math.hypot(x - SAIL_HOME_DOCK.x, z - SAIL_HOME_DOCK.z) < 26) return false;
  if (areaId === 1 && Math.hypot(x, z) < SAIL_HUB_KEEP_OUT + 12) return false;
  if (SAIL_PORTS.some(p => p.areaId === areaId && Math.hypot(x - p.x, z - p.z) < p.landRadius + 20)) return false;
  if (SAIL_GATES.some(g => g.areaId === areaId && Math.hypot(x - g.x, z - g.z) < 17)) return false;
  if (SAIL_FISH_SPOTS.some(s => s.areaId === areaId && Math.hypot(x - s.x, z - s.z) < 13)) return false;
  if (SAIL_DRIFT_SPOTS.some(d => d.areaId === areaId && Math.hypot(x - d.x, z - d.z) < 11)) return false;
  if (SAIL_ROCKS.some(r => r.areaId === areaId && Math.hypot(x - r.x, z - r.z) < r.r + 7)) return false;
  return true;
}

/**
 * 敵船の再出現位置を決める。配置条件を満たし、プレイヤーと他の敵船からも
 * 離れた候補を返す (最大 tries 回。駄目なら元の錨位置)。
 */
function sailPickEnemyShipRespawn(
  area: SailAreaDef, rand: () => number,
  playerX: number, playerZ: number,
  others: Array<{ x: number; z: number }>,
  anchor: { x: number; z: number },
  tries = 24,
): { x: number; z: number } {
  for (let i = 0; i < tries; i++) {
    const a = rand() * Math.PI * 2;
    const r = 45 + rand() * Math.max(10, area.radius - 70);
    const x = area.cx + Math.cos(a) * r;
    const z = area.cz + Math.sin(a) * r;
    if (!sailEnemyShipSpotOk(area.id, x, z)) continue;
    if (Math.hypot(x - playerX, z - playerZ) < 42) continue;
    if (others.some(o => Math.hypot(x - o.x, z - o.z) < 30)) continue;
    return { x, z };
  }
  return { x: anchor.x, z: anchor.z };
}

/** 敵船の巡回位置 (錨の周りをゆっくり回る)。戻り値は [x, z, 向き] */
function sailEnemyShipPatrolPos(def: SailEnemyShipDef, t: number): [number, number, number] {
  const a = def.phase + t * def.patrolSpeed;
  const x = def.x + Math.cos(a) * def.patrolR;
  const z = def.z + Math.sin(a) * def.patrolR;
  // 進行方向 (円の接線)。atan2(dx, dz) 規約に合わせる
  const heading = Math.atan2(-Math.sin(a), Math.cos(a));
  return [x, z, heading];
}

/**
 * 敵船の行動モードの遷移 (2026/12/07 追加・純粋関数)。
 * patrol: 発見距離内で追跡へ / chase: 離れるか追跡不可で帰還へ /
 * return: 巡回点へ着いたら巡回へ、再発見したら追跡へ。
 * canChase は猶予中・戦闘中・モーダル中などで false になる。
 */
function sailEnemyShipNextMode(mode: string, distToPlayer: number, distToPatrol: number, canChase: boolean): string {
  if (mode === 'patrol') {
    return canChase && distToPlayer <= SAIL_ENEMY_SHIP_DETECT_RADIUS ? 'chase' : 'patrol';
  }
  if (mode === 'chase') {
    return !canChase || distToPlayer > SAIL_ENEMY_SHIP_GIVEUP_RADIUS ? 'return' : 'chase';
  }
  if (mode === 'return') {
    if (canChase && distToPlayer <= SAIL_ENEMY_SHIP_DETECT_RADIUS) return 'chase';
    return distToPatrol <= 0.6 ? 'patrol' : 'return';
  }
  return mode;
}

/**
 * 追跡速度 (自船の最高速度×天候倍率の82%)。
 * 自船は最高速度×天候倍率×帆パーツ倍率で進むため、全速で逃げれば
 * 必ず振り切れる (帆パーツが良いほど余裕が増える)。
 */
function sailEnemyShipChaseSpeed(weatherMult: number): number {
  return SAIL_MAX_SPEED * weatherMult * SAIL_ENEMY_SHIP_CHASE_SPEED_MULT;
}

/**
 * 目標へ舵を切って進む (純粋関数)。向きは旋回速度で制限する。
 * 戻り値は [x, z, heading]。陸地への押し出しは呼び出し側で行う。
 */
function sailEnemyShipSteer(x: number, z: number, heading: number, tx: number, tz: number, speed: number, turnRate: number, dt: number): [number, number, number] {
  const desired = Math.atan2(tx - x, tz - z);
  const h = sailTurnToward(heading, desired, turnRate * dt);
  return [x + Math.sin(h) * speed * dt, z + Math.cos(h) * speed * dt, h];
}

/* ---------------------------------------------------------
   海の見た目 (2026/12/06 追加): 波・色・航跡の純粋関数
--------------------------------------------------------- */
interface SailSeaLookDef {
  shallow: number; deep: number; // 水面の色 (浅い側・深い側)
  waveAmp: number;               // 波の高さ
  waveSpeed: number;             // 波の速さ
}
const SAIL_SEA_LOOKS: Record<number, SailSeaLookDef> = {
  1: { shallow: 0x57c8e2, deep: 0x2a8fd0, waveAmp: 0.16, waveSpeed: 1.0 },
  2: { shallow: 0x45b4dc, deep: 0x237fc0, waveAmp: 0.18, waveSpeed: 1.1 },
  3: { shallow: 0x3a9cd2, deep: 0x1d6cae, waveAmp: 0.23, waveSpeed: 1.3 },
  4: { shallow: 0x2e74b2, deep: 0x174a80, waveAmp: 0.20, waveSpeed: 1.15 },
};

/**
 * 波頭の白さ (0〜1、純関数)。波の高さの正規化値 (-1〜1) が
 * 0.45 を超えた分だけ白波として明るくする (2026/12/13 海っぽさ改善)。
 */
function sailSeaCrestFoam(hNorm: number): number {
  const f = (hNorm - 0.45) / 0.55;
  return Math.max(0, Math.min(1, f)) * 0.55;
}

/**
 * 水面のきらめき (0〜1、純関数)。細かい波の重なりが重なった所だけ
 * 光るようにし、平らな単色に見えないようにする (頂点色に足すだけ)。
 */
function sailSeaSparkle(x: number, z: number, t: number): number {
  const a = Math.sin(x * 0.9 + t * 2.1) * Math.sin(z * 0.8 - t * 1.7);
  const b = Math.sin((x - z) * 0.55 - t * 1.3);
  const v = a * 0.7 + b * 0.3;
  return Math.max(0, (v - 0.62) / 0.38);
}

/** 水面の高さ (3つの波の重ね合わせ)。|戻り値| は waveAmp 以下に収まる */
function sailWaveHeight(x: number, z: number, t: number, look: SailSeaLookDef): number {
  const s = look.waveSpeed;
  const h = Math.sin(x * 0.11 + t * 1.3 * s) * 0.45
    + Math.sin(z * 0.14 - t * 1.05 * s + x * 0.03) * 0.35
    + Math.sin((x + z) * 0.045 + t * 0.6 * s) * 0.20;
  return h * look.waveAmp;
}

/** 航跡の濃さ (生まれてからの秒数と船速から)。0〜1 */
function sailWakeFade(ageSec: number, speed: number): number {
  const life = 2.6;
  if (ageSec < 0 || ageSec > life) return 0;
  const speedFactor = Math.max(0, Math.min(1, (speed - 1.2) / 5));
  return (1 - ageSec / life) * speedFactor;
}

/**
 * 気配の見た目包絡 (2026/12/16 追加・モーション点検ループ42)。
 * 気配の強さは一定速度(dt*0.7)で寄るため、暗転ベール・雲の色・霧の
 * 距離が開始と満ち切りの瞬間に速度跳びしていた(ベール濃さ0.28/秒→0)。
 * 見た目だけ両端で速度0の包絡にする(寄る時間・終端値・判定は不変。
 * 波の高さ・速さは位相の連続性を守るため従来どおり素の強さで見る)。
 */
function sailPresenceVisual01(presence: number): number {
  const p = Math.max(0, Math.min(1, presence));
  return p * p * (3 - 2 * p);
}

/**
 * 大きな強敵船の気配で荒れた海の見た目 (2026/12/07 追加)。
 * 気配の強さ 0〜1 に応じて波を高く速くする (色は変えない)。
 */
function sailPresenceLook(look: SailSeaLookDef, presence: number): SailSeaLookDef {
  const p = Math.max(0, Math.min(1, presence));
  if (p <= 0) return look;
  return {
    shallow: look.shallow, deep: look.deep,
    waveAmp: Math.min(0.32, look.waveAmp * (1 + 0.85 * p)),
    waveSpeed: look.waveSpeed * (1 + 0.35 * p),
  };
}

/* ---------------------------------------------------------
   状態
--------------------------------------------------------- */
let sailVisitedPorts: Set<number> = new Set();
/** 開けた海域 (2026/12/10 追加・海図の段階開示): 海図で島の形と名前が見える海域。
 *  その海域に入ったか、その海域の港を発見したときに開く。第1海域は出航時点で開く */
let sailRevealedAreas: Set<number> = new Set([1]);
/** 前回の海図表示時点で開けていた海域 (めくる演出の対象判定用。セーブには残さない) */
let sailChartShownRevealed: Set<number> = new Set([1]);
/** めくる演出の進行 (対象海域と 0〜1 の進み具合。演出中だけ使う) */
let sailChartAnimAreas: Set<number> = new Set();
let sailChartAnimT = 1;
let sailingActive = false;
let sailSeaBuilt = false;
let sailAreaGroups: Map<number, any> = new Map();
let sailCurrentAreaId = 1;
let sailHeading = 0;        // 船の進行方向 (島の移動と同じ atan2(dx, dz) 規約)
let sailSpeed = 0;          // 現在の速さ
let sailTurnVel = 0;        // 旋回の角速度 (rad/s)。旋回の出だし・止まりを滑らかにするための状態
let sailInputVecX = 0;      // 平滑化したアナログ入力ベクトル (スティックのブレ取り用)
let sailInputVecZ = 0;
let sailCamYaw = 0;         // カメラ用の緩やかに追う向き
// 航行カメラのズーム (2026/12/09 追加)。現在の倍率は目標へ滑らかに追う。
// セーブには入れず、出航をまたいで保持する (見やすい距離の好みを毎回戻さないため)。
let sailCamZoom = 1;
let sailCamZoomTarget = 1;
// 2本指ピンチ中の状態。ピンチ中はスティック操船を止める (指の動きで船が曲がらないように)
let sailPinchActive = false;
let sailPinchStartDist = 0;
let sailPinchStartTarget = 1;
let sailTime = 0;
let sailLastRowSeAt = -10;           // 揺れアニメーション用
let sailUiFrozenMs = 0;     // 会話・確認・メニュー・海図・縦持ちで止めた実時間(敵船等の期限を繰り延べる)
let sailOarPhase = 0;       // オールの漕ぎ周期の位相 (rad)
let sailOarAmp = 0;         // オールの漕ぎの強さ (0〜1)。速度に応じて滑らかに変わる
let sailTransitioning = false; // 上陸・帰港・海域遷移の暗転中は操作を受けない
let sailPromptTarget: string | null = null;  // 確認表示中の対象 ('home' / 'port:N' / 'fish:N')
let sailDeclinedKey: string | null = null;   // 「やめる」を選んだ対象 (その対象の範囲を出るまで再表示しない)
let sailHomeArmed = false; // 出航直後は帰港確認を出さない (一度港から離れたら有効化する)
// 2026/12/10 追加(実機指摘: 接岸しても上陸確認が出ない): 実際の移動速度。
// 岸に押し付けられると sailSpeed は残るが船は動かないため、確認の
// 「止まっている」判定は実際の移動でも見る (sailPromptBoatSlow)。
let sailActualSpeedEma = 0;
let sailPrevBoatX: number | null = null;
let sailPrevBoatZ: number | null = null;
let sailHudLabelAt = 0;
let sailGateCooldownUntil = 0;   // 海域遷移直後のゲート再判定を抑える
let sailGateToastAt = 0;         // 閉じたゲートの案内トーストの間引き
let sailStage11Revealed = false; // ステージ11の島影をこの航行で見つけたか (発見済みなら常時表示)
/** ゲートの見た目 (開閉で色・回転・光の柱・バリア・ラベルを切り替えるため保持) */
interface SailGateVisual {
  def: SailGateDef;
  group: any;
  swirl: any;
  ringMat: any;
  pillar: any;      // 開いたゲートの光の柱 (遠くからでも目印になる)
  pillarMat: any;
  orb: any;         // 柱の上に浮かぶ光の玉
  barrier: any;     // 閉じたゲートのバリア (閉じていることが分かる見た目)
  label: any;       // 行き先ラベル (スプライト)
  labelKey: string; // ラベル再生成の判定用
  phase: number;    // アニメーションの位相ずらし
}
let sailGateVisuals: SailGateVisual[] = [];
/** 海域解放のお知らせを出した海域 (セーブに残す。旧セーブは復元時に現在開いている海域で埋める) */
let sailAnnouncedAreas: Set<number> = new Set([1]);
/** 一度でも出航したか (セーブに残す)。初回出航までの間、ステージ選択で出航ボタンの案内を出す */
let sailDepartedOnce = false;
/** 初回出航の案内(指差し)を今出しているか (消すときの判定用) */
let sailFirstDepartGuideShown = false;
let sailAreaNoticeTimer: number | null = null;
/** 海図で選んだ行き先 (セーブに残さない、その航行かぎり。帰港しても次の出航まで保持する) */
interface SailChartTarget {
  kind: 'port' | 'gate' | 'bossRush' | 'infinite';
  areaId: number;   // 対象が実際に置かれている海域 (港の所属 / ゲートのある海域)
  stageNo: number;  // kind=port のステージ番号 (0 = 拠点の島)
  toAreaId: number; // kind=gate の行き先海域
  name: string;     // HUDに出す名前 (未発見の島は「？？？の島」)
  visited?: boolean; // つぎの目的用: 発見済みなら「さがそう」ではなく「めざそう」(周AV)
}
let sailChartTarget: SailChartTarget | null = null;
let sailChartOpen = false;
let sailChartPageAreaId = 1; // 海図のページ (1海域ずつめくる。2026/12/13)
/** 海図のマーカー (描画とタップ判定で共用する。座標はキャンバスのCSSピクセル) */
interface SailChartMarker {
  kind: 'port' | 'gate' | 'home' | 'ship' | 'giant' | 'treasure' | 'bossRush' | 'infinite' | 'whirlpool';
  areaId: number;
  stageNo: number;
  toAreaId: number;
  name: string | null;  // 未発見の港は null (名前を出さない)
  visited: boolean;
  open: boolean;        // ゲートの開閉 (港では使わない)
  x: number; y: number; r: number;
}
let sailChartMarkers: SailChartMarker[] = [];
/** 海図ラベルの配置結果 (重なり回避済み。描画と確認用) */
let sailChartLabelPlacements: SailChartLabelPlacement[] = [];
let sailChartLabelCacheKey = '';
/** 謎のゲート(20連戦)の見た目。ステージ17クリア後に表示する */
let sailBossRushGateVisual: { group: any; ring: any; pillarMat: any; orb: any } | null = null;
// 2026/12/10 追加(無限の島): 霧の島の見た目(島+霧の輪+光の柱)
let sailInfiniteIslandVisual: { group: any; fogRing: any; pillarMat: any } | null = null;
/** 渦潮の見た目 (回転アニメーション用) */
let sailWhirlpoolVisuals: Array<{ def: SailWhirlpoolDef; group: any; mats: any[] }> = [];
/** 渦潮ブーストの状態 (セッション内のみ) */
let sailWhirlpoolState: SailWhirlpoolState = sailWhirlpoolInitialState();
/** ブースト演出の強さ 0〜1 (FOV・スピードライン・航跡・水しぶき・振動の共通のつまみ) */
let sailBoostFx = 0;
let sailShipDashingNow = false; // Bダッシュ中か (加速演出の判定用)
/** ブースト中の水しぶき (再利用する小さな粒のプール。スマホでも重くならない量) */
let sailBoostSpray: any = null;
let sailBoostSprayData: Array<{ vx: number; vy: number; vz: number; life: number }> = [];
let sailBoostSprayLastAt = -1; // sailTime(秒)基準。実時間だと凍結中も粒を出し直していた
/** 魚影スポットの見た目 */
let sailFishSpotVisuals: Array<{ def: SailFishSpotDef; ripples: any[]; shadow: any; phase: number }> = [];
/** 漂流物の状態 (セーブには残さない、その航行かぎり) */
interface SailDriftState { def: SailDriftSpotDef; mesh: any; taken: boolean; respawnAt: number; x: number; z: number; exit01?: number; enter01?: number }
let sailDriftStates: SailDriftState[] = [];
/** 海の見た目 (水面・波紋・岸の泡・雲) のアニメーション用参照 */
interface SailSeaVisualState {
  areaId: number;
  water: any;               // 水面メッシュ (頂点を波で動かす)
  waterBase: Float32Array;  // 水面の元の頂点位置 (ローカル)
  waterBaseColors: Float32Array; // 水面の元の頂点カラー (波頭の明るさ調整の土台)
  ripples: any[];           // 波紋リング
  shoreFoams: any[];        // 島の岸の泡リング
  clouds: any[];            // 雲スプライト
}
let sailSeaVisuals: SailSeaVisualState[] = [];
/** 船の航跡 (ウェイク) の状態 */
interface SailWakePoint { x: number; z: number; heading: number; bornAt: number; speed: number }
let sailWakePoints: SailWakePoint[] = [];
let sailWakeMesh: any = null;
let sailWakeLastAt = 0;
let sailBowFoamL: any = null;
let sailBowFoamR: any = null;
let sailSternFoam: any = null;
/** 敵船の状態 (セーブには残さない、その航行かぎり) */
type SailEnemyShipMode = 'patrol' | 'chase' | 'return' | 'sinking' | 'leaving' | 'gone';
interface SailEnemyShipState {
  def: SailEnemyShipDef;
  mesh: any;
  label: any;
  mode: SailEnemyShipMode;
  modeAt: number;          // mode に入った時刻 (performance.now)
  respawnAt: number;       // 再出現時刻 (gone のとき)
  immunityUntil: number;   // 逃げた直後の猶予
  x: number; z: number; heading: number;
  patrolT: number;         // 巡回の時計 (止まっている間は進めない)
  chaseSpeedNow: number;   // 追跡・帰還中の現在の速さ (加速の立ち上がり用)
  leaveHeading: number;    // 離脱 (捕獲勝利) の進路
  partyIdx: number[];      // 今の編成 (ENEMY_TYPES インデックス)
  labelKey: string;        // ラベル再生成の判定用
  notice: any;             // 気づき表示「！」のスプライト (2026/12/10 追加)
  noticeAt: number;        // chase に入った時刻 (performance.now)
}
let sailEnemyShips: SailEnemyShipState[] = [];
/** 海上戦闘の文脈 (戦闘中だけ有効。終わったら必ず戻す) */
let seaBattleActive = false;
let seaBattlePending = false;  // エンカウント演出中 (戦闘画面が開くまで)
let seaBattleShip: SailEnemyShipState | null = null;
let seaBattleOutcome: 'win' | 'capture' | 'flee' | 'wipe' | 'retire' | null = null;
let seaBattlePrevStageNo: number | null = null;
let seaBattlePrevMapMode: string | null = null;
let sailSeenEnemyShipToast = false;
/** 大きな強敵船の気配の状態 (2026/12/07 追加。セーブには残さない) */
let sailBigPresence = 0;       // 気配の強さ 0〜1 (滑らかに追う)
let sailNightVisionBlend: number | null = null; // 夜間視界の効き 0〜1 (null=未初期化、初回は即時)

/** 航行フォグの距離。blend 0/1 の端は従来値そのまま(昼70/300・夜間視界95/390) */
function sailSailingFogDistances(blend: number, presenceP: number): [number, number] {
  const b = Math.max(0, Math.min(1, blend));
  const p = Math.max(0, Math.min(1, presenceP));
  return [
    (70 + (95 - 70) * b) * (1 - 0.25 * p),
    (300 + (390 - 300) * b) * (1 - 0.3 * p),
  ];
}
let sailBigPresent = false;    // 気配の範囲内か (ヒステリシス判定の保持)
let sailBigLineShown = false;  // この接近で主人公のセリフを出したか
let sailBigLineUntil = 0;      // セリフ表示の終了時刻 (performance.now)
let sailVeilOpacityShown = -1; // 暗転ベールの不透明度の前回値 (DOM書き込みの間引き)
/** ステージ11の島と霧のパッチ (発見連動の表示切り替え用) */
let sailHiddenIslandGroup: any = null;
let sailHiddenFogGroup: any = null;
// 発見の見せ方(0=霧だけ、1=島だけ)。null は未初期化で次回即時反映
let sailHiddenIslandBlend: number | null = null;
let sailHiddenIslandBlendTarget = 0;
/** 開始時に控える、船の港ローカル変換 (帰港時にそのまま戻す) */
let sailBoatHome: { pos: any; rot: any; scale: any } | null = null;
/** 開始時に控える、島シーンのフォグとカメラの遠方クリップ (復元用) */
let sailSavedFog: { near: number; far: number } | null = null;
let sailSavedCamFar = 60;
let sailMenuButtonsDisplay: string | null = null;
// 航行中は主人公を映さない (船が主役の画にする)。開始前の表示状態を控えて終了時に戻す
let sailSavedHeroVisible: boolean | null = null;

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

/** 2026/12/11 追加(最初の15分点検): 島の目的地案内の表示判定用。初出発済みか。 */
function hasSailDepartedOnce(): boolean {
  return !!sailDepartedOnce;
}

/** ステージが解放 (挑戦可能) か。STAGES の unlocked フラグが正 */
function sailIsStageUnlocked(stageNo: number): boolean {
  if (typeof STAGES === 'undefined') return false;
  const st = STAGES.find(s => s.no === stageNo);
  return !!st && !!st.unlocked;
}

/**
 * この港に上陸できるか (2026/12/07 追加: 解放演出つき順次解放)。
 * 船移動の導入で、海域さえ開いていれば前のステージ未クリアでも後の
 * ステージに上陸できてしまう穴があったため、ステージ選択と同じ解放
 * チェーン (STAGES[].unlocked) を上陸の門にする。
 * 旧ルールで発見・クリア済みの港は巻き戻さない (セーブ互換)。
 */
function sailIsPortLandable(stageNo: number): boolean {
  return sailIsStageUnlocked(stageNo) || isSailPortVisited(stageNo);
}

/** ステージ名を引く (解放理由の表示用。無ければ空) */
function sailStageNameOf(stageNo: number): string {
  if (typeof STAGES !== 'undefined') {
    const st = STAGES.find(s => s.no === stageNo);
    if (st && st.name) return st.name;
  }
  const port = sailPortByStage(stageNo);
  return port ? port.name : '';
}

/**
 * 未解放の港に行けない理由文 (2026/12/07 追加)。
 * 解放の境目 (解放済みだが未クリアの最も先のステージ) を案内する。
 * その島の名前は、発見済みのときだけ出す (未発見の島名は明かさない)。
 */
function sailLockedPortReason(stageNo: number): string {
  // 2026/12/11 修正(試練まわりの仕様衝突点検): ステージ11の解放条件はステージ10の
  // クリアではなく試練7つクリア。「試練の祭壇をクリアしよう」は実態と合わないため、
  // 試練の条件そのものを案内する(ステージ選択の解放ヒントと文言をそろえる)。
  if (stageNo === 11 && (window as any).FEATURE_FLAGS?.exStages) {
    return 'ステージ10の試練を7つ乗り越えよう！';
  }
  let frontier = stageNo - 1;
  for (let m = stageNo - 1; m >= 1; m--) {
    const cleared = typeof isStageCleared === 'function' && isStageCleared(m);
    if (sailIsStageUnlocked(m) && !cleared) { frontier = m; break; }
  }
  const name = sailStageNameOf(frontier);
  const label = (name && isSailPortVisited(frontier)) ? `「${name}」` : `ステージ${frontier}`;
  return `${label}をクリアしよう！`;
}

/** 海域が開いているか (連動ステージの解放に連動。解放条件そのものは変えない) */
function sailIsAreaOpen(area: SailAreaDef): boolean {
  if (!isSailingFeatureOn()) return false;
  if (area.unlockStageNo <= 0) return true;
  return sailIsStageUnlocked(area.unlockStageNo);
}

/**
 * つぎの目的のステージ (2026/12/11 追加): 解放済みで未クリアの最も若い
 * ステージ番号。解放・クリアの判定は呼び出し側の定義をそのまま使う
 * (表示と実際の進行判定を食い違わせないため)。無ければ null。
 */
function sailNextObjectiveStageNo(
  stageNos: number[],
  isUnlocked: (stageNo: number) => boolean,
  isCleared: (stageNo: number) => boolean
): number | null {
  const sorted = [...stageNos].sort((a, b) => a - b);
  for (const no of sorted) {
    if (isUnlocked(no) && !isCleared(no)) return no;
  }
  return null;
}

/**
 * つぎの目的を海図の行き先と同じ形にする (2026/12/11 追加)。
 * 未発見の島は名前を伏せて「ステージN」とだけ出す (未発見の島名は明かさない)。
 */
function sailObjectiveTarget(
  stageNo: number | null,
  ports: SailPortDef[],
  isVisited: (stageNo: number) => boolean
): SailChartTarget | null {
  if (stageNo === null) return null;
  const port = ports.find(p => p.stageNo === stageNo);
  if (!port) return null;
  return {
    kind: 'port',
    areaId: port.areaId,
    stageNo: port.stageNo,
    toAreaId: 0,
    name: isVisited(port.stageNo) ? port.name : `？？？の島（ステージ${port.stageNo}）`, // 2026/12/24修正(周H): 近い島案内の「？？？の島」と表記をそろえる
    visited: isVisited(port.stageNo),
  };
}

/**
 * 進行記録から「行ったことがある」と言える港か (2026/12/07 追加)。
 * クリア済みの島は、船で辿り着いた記録 (visitedPorts) が無くても発見済みとして扱う。
 * ステージ1は船移動の解放前にメニューから入ってクリアするため、記録だけを見ると
 * クリア直後の出航で「？？？」になってしまう (実機報告)。
 */
function sailPortVisitedByProgress(stageNo: number): boolean {
  return typeof isStageCleared === 'function' && isStageCleared(stageNo);
}

function isSailPortVisited(stageNo: number): boolean {
  return sailVisitedPorts.has(stageNo) || sailPortVisitedByProgress(stageNo);
}

/**
 * 発見ゲート: このステージは「ステージ選択から出発できない」状態か。
 * フラグOFF・未解放・海に無いステージ・発見済み では常に false
 * (=従来どおり出発できる)。island-stage.ts の出発ハンドラと詳細表示が使う。
 */
function isSailDiscoveryBlocked(stageNo: number): boolean {
  if (!isSailingUnlocked()) return false;
  if (!SAIL_PORT_NOS.includes(stageNo)) return false;
  return !isSailPortVisited(stageNo);
}

function markSailPortVisited(stageNo: number): void {
  if (!SAIL_PORT_NOS.includes(stageNo)) return;
  sailVisitedPorts.add(stageNo);
  // 港を発見した海域は海図で開ける (2026/12/10 海図の段階開示)
  const port = sailPortByStage(stageNo);
  if (port) sailMarkAreaRevealed(port.areaId);
}

/**
 * 開けた海域の補完 (2026/12/10 追加・海図の段階開示。純粋関数)。
 * セーブの revealedAreas に加え、発見済み港の海域・解放お知らせ済みの海域・
 * 入った記録 (areaSeen) の海域を開けた扱いにする。旧セーブでも到達済みの
 * 海域が開けた状態で始まる。第1海域は常に対象。
 */
function sailCompleteRevealedAreas(
  saved: any,
  visitedPorts: Set<number>,
  announcedAreas: Set<number>,
  seenAreaIds: number[],
  ports: SailPortDef[],
  areaIds: number[]
): Set<number> {
  const out = new Set<number>([1]);
  const add = (v: any) => {
    const id = Math.floor(Number(v));
    if (areaIds.includes(id)) out.add(id);
  };
  if (Array.isArray(saved)) saved.forEach(add);
  ports.forEach(p => { if (visitedPorts.has(p.stageNo)) out.add(p.areaId); });
  announcedAreas.forEach(add);
  (seenAreaIds || []).forEach(add);
  return out;
}

/** 海域を開けた扱いにする (入った・港を発見したとき)。新しく開けたらセーブする */
function sailMarkAreaRevealed(areaId: number): void {
  if (!SAIL_AREAS.some(a => a.id === areaId)) return;
  if (sailRevealedAreas.has(areaId)) return;
  sailRevealedAreas.add(areaId);
  if (typeof saveGame === 'function') saveGame(false);
}

/** 海図で開けている海域か (島の形と名前が見えるか) */
function sailIsAreaRevealed(areaId: number): boolean {
  return sailRevealedAreas.has(areaId);
}

/** ステージ11の島影が見える状態か (発見済み、またはこの航行で姿を見つけた) */
function sailIsStage11Visible(): boolean {
  return isSailPortVisited(11) || sailStage11Revealed;
}

/* ---------------------------------------------------------
   海域解放のお知らせ・ゲート案内・海図の純粋関数 (2026/12/07 追加)
   実機フィードバック「新しい海域が開いたことが分かりにくい」への対応。
   数値 (速度・発見距離・解放条件) は変えず、目印と案内だけを足す。
--------------------------------------------------------- */

/** お知らせをまだ出していない、開いている海域の一覧 (第1海域は最初から開いているので除く) */
function sailAreasToAnnounce(
  areas: SailAreaDef[],
  isOpen: (area: SailAreaDef) => boolean,
  announced: Set<number>
): SailAreaDef[] {
  return areas.filter(a => a.unlockStageNo > 0 && isOpen(a) && !announced.has(a.id));
}

/**
 * 画面基準の相対方位を8方向の矢印にする。
 * rel は sailAngleDiff(カメラの向き, 対象への方位) で、0=正面、負=画面右、正=画面左
 * (操船の画面基準変換 sailDesiredHeading と同じ規約)。
 */
function sailBearingArrow(rel: number): string {
  const arrows = ['↑', '↖', '←', '↙', '↓', '↘', '→', '↗'];
  const idx = ((Math.round(rel / (Math.PI / 4)) % 8) + 8) % 8;
  return arrows[idx]!;
}

/** 対象への方位 (船の進行方向と同じ atan2(dx, dz) 規約) */
function sailBearingTo(bx: number, bz: number, tx: number, tz: number): number {
  return Math.atan2(tx - bx, tz - bz);
}

/** 8方位の言葉 (-z を北とする海図の慣習) */
function sailCompassWord(dx: number, dz: number): string {
  const words = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
  const idx = ((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8;
  return words[idx]!;
}

/**
 * 今いる海域から目的の海域へ向かうとき、次にくぐるゲート。
 * 海域は西から東へ1列に並んでいるので、隣の海域へのゲートが正解になる。
 */
function sailNextGateToward(fromAreaId: number, toAreaId: number, gates: SailGateDef[]): SailGateDef | null {
  if (fromAreaId === toAreaId) return null;
  const step = toAreaId > fromAreaId ? fromAreaId + 1 : fromAreaId - 1;
  return gates.find(g => g.areaId === fromAreaId && g.toAreaId === step) || null;
}

/** 今いる海域で一番近いゲート (開いているもの／閉じているものを分けて返す) */
function sailNearestGates(
  bx: number, bz: number, areaId: number,
  gates: SailGateDef[],
  isOpen: (areaId: number) => boolean
): { open: { gate: SailGateDef; dist: number } | null; closed: { gate: SailGateDef; dist: number } | null } {
  let open: { gate: SailGateDef; dist: number } | null = null;
  let closed: { gate: SailGateDef; dist: number } | null = null;
  gates.filter(g => g.areaId === areaId).forEach(gate => {
    const dist = Math.hypot(bx - gate.x, bz - gate.z);
    if (isOpen(gate.toAreaId)) {
      if (!open || dist < open.dist) open = { gate, dist };
    } else if (!closed || dist < closed.dist) {
      closed = { gate, dist };
    }
  });
  return { open, closed };
}

/** 海図で選んだ行き先の案内先 (同じ海域なら対象そのもの、違う海域なら次のゲート) */
function sailChartTargetPoint(
  target: SailChartTarget,
  areaId: number,
  ports: SailPortDef[],
  gates: SailGateDef[],
  homeDock: { x: number; z: number },
  // 2026/12/10 追加(段階開示): 入っていない海域の名前は案内でも伏せる
  revealed: (areaId: number) => boolean = () => true
): { x: number; z: number; name: string; shoreAdjust: number; arriveRadius: number } | null {
  if (target.areaId !== areaId) {
    const gate = sailNextGateToward(areaId, target.areaId, gates);
    if (!gate) return null;
    return {
      x: gate.x, z: gate.z,
      name: revealed(gate.toAreaId) ? `${sailAreaById(gate.toAreaId).name}へのゲート` : '次の海へのゲート',
      shoreAdjust: 0,
      arriveRadius: SAIL_GATE_RADIUS,
    };
  }
  if (target.kind === 'gate') {
    const gate = gates.find(g => g.areaId === target.areaId && g.toAreaId === target.toAreaId);
    if (!gate) return null;
    return {
      x: gate.x, z: gate.z,
      // 周AV: 同じ海域のゲートでも、入っていない海域の名前は伏せる
      // (海図ラベル・行き先表示の「次の海へのゲート」と食い違わせない)
      name: revealed(gate.toAreaId) ? `${sailAreaById(gate.toAreaId).name}へのゲート` : '次の海へのゲート',
      shoreAdjust: 0,
      arriveRadius: SAIL_GATE_RADIUS,
    };
  }
  // 2026/12/09 追加(ボスラッシュ20連戦): 謎のゲートへの案内
  if (target.kind === 'bossRush') {
    const gate = (typeof window !== 'undefined' && (window as any).BOSS_RUSH_GATE) || { x: 3000, z: 155 };
    return {
      x: gate.x, z: gate.z,
      name: '謎のゲート',
      shoreAdjust: 0,
      arriveRadius: SAIL_GATE_RADIUS,
    };
  }
  // 2026/12/10 追加(無限の島): 霧の島への案内
  if (target.kind === 'infinite') {
    const pos = (typeof window !== 'undefined' && (window as any).INFINITE_ISLAND_POS) || { x: 3000, z: -290 };
    return {
      x: pos.x, z: pos.z,
      name: '無限の島',
      shoreAdjust: 0,
      arriveRadius: SAIL_GATE_RADIUS,
    };
  }
  if (target.stageNo === 0) {
    return { x: homeDock.x, z: homeDock.z, name: '拠点の島', shoreAdjust: 0, arriveRadius: SAIL_PROMPT_RADIUS };
  }
  const port = ports.find(p => p.stageNo === target.stageNo);
  if (!port) return null;
  return {
    x: port.x, z: port.z,
    name: target.name,
    shoreAdjust: port.landRadius,
    arriveRadius: SAIL_PROMPT_RADIUS + port.landRadius,
  };
}

/** 海図の4パネル配置 (キャンバスのCSSピクセル座標) */
interface SailChartPanel { areaId: number; x: number; y: number; w: number; h: number; headerH: number }
function sailChartLayout(w: number, h: number, pageAreaId?: number): SailChartPanel[] {
  const gap = 8;
  // 2026/12/10 変更(段階開示): 海域名を大きく読めるようヘッダーを高くした
  const headerH = 30;
  // 2026/12/13 変更: 海図は1海域ずつページをめくる方式。pageAreaId を
  // 渡すとその海域のパネル1枚だけを中央に大きく返す (省略時は従来の4枚)。
  if (pageAreaId !== undefined) {
    const panelH = h - gap * 2;
    const panelW = Math.min(w - gap * 2, (panelH - headerH) * 1.45);
    return [{
      areaId: pageAreaId,
      x: Math.max(gap, (w - panelW) / 2),
      y: gap,
      w: panelW,
      h: panelH,
      headerH,
    }];
  }
  const panelW = (w - gap * (SAIL_AREAS.length + 1)) / SAIL_AREAS.length;
  const panelH = h - gap * 2;
  return SAIL_AREAS.map((area, i) => ({
    areaId: area.id,
    x: gap + i * (panelW + gap),
    y: gap,
    w: panelW,
    h: panelH,
    headerH,
  }));
}

/** 海図パネル内の地図描画範囲 (ヘッダーを除く) */
function sailChartMapRect(panel: SailChartPanel): { x: number; y: number; w: number; h: number } {
  return { x: panel.x + 4, y: panel.y + panel.headerH, w: panel.w - 8, h: panel.h - panel.headerH - 4 };
}

/** ワールド座標を海図パネルの座標へ写す (-z が上) */
function sailChartWorldToPanel(area: SailAreaDef, x: number, z: number, rect: { x: number; y: number; w: number; h: number }): [number, number] {
  const range = area.radius + 14;
  const px = rect.x + ((x - (area.cx - range)) / (range * 2)) * rect.w;
  const py = rect.y + ((z - (area.cz - range)) / (range * 2)) * rect.h;
  return [px, py];
}

/**
 * 海図のマーカー一覧を作る (描画とタップ判定の土台)。
 * 未発見の港は名前なし (？表示)、ステージ11は姿が見えるまで出さない。
 */
function sailChartBuildMarkers(
  panels: SailChartPanel[],
  visited: Set<number>,
  stage11Visible: boolean,
  isOpen: (areaId: number) => boolean,
  ship: { areaId: number; x: number; z: number },
  // 2026/12/08 追加: まだ解放されていないステージの港は海図に出さない (総数が分かってしまうため)
  stageUnlocked: (stageNo: number) => boolean = () => true,
  // 2026/12/08 追加: 取っていないお宝だけ「！」で出す
  treasureCollected: (id: string) => boolean = () => false,
  // 2026/12/09 追加(ボスラッシュ20連戦): ステージ17クリア後だけ謎のゲートを出す
  bossRushUnlocked: () => boolean = () => false,
  // 2026/12/10 追加(無限の島): ステージ17クリア後だけ霧の島を出す
  infiniteUnlocked: () => boolean = () => false,
  // 2026/12/10 追加(海図の段階開示): 開けていない海域の島・マーカー・名前は一切出さない
  revealed: (areaId: number) => boolean = () => true,
  // 2026/12/10 追加(お宝地図): 地図を手に入れたお宝だけ印を出す
  treasureMapOwned: (id: string) => boolean = () => true
): SailChartMarker[] {
  const markers: SailChartMarker[] = [];
  const panelOf = (areaId: number) => panels.find(p => p.areaId === areaId) || panels[0]!;
  SAIL_PORTS.forEach(port => {
    if (!revealed(port.areaId)) return;
    if (port.kind === 'hidden' && !stage11Visible) return;
    // 2026/12/24修正(周E未解放漏れ): 未解放・未発見の港はマーカー自体を出さない。
    // 名前だけ伏せても位置と総数が分かり、行き先にも設定できてしまっていた。
    if (!visited.has(port.stageNo) && !stageUnlocked(port.stageNo)) return;
    const area = sailAreaById(port.areaId);
    const [x, y] = sailChartWorldToPanel(area, port.x, port.z, sailChartMapRect(panelOf(port.areaId)));
    const isVisited = visited.has(port.stageNo);
    markers.push({
      kind: 'port', areaId: port.areaId, stageNo: port.stageNo, toAreaId: 0,
      // 2026/12/13 変更: 解放済みの島は名前を出し、クリア済みならタップでワープできる。
      // 未解放の島は従来どおり名前を伏せる (そもそもマーカー自体出さない)
      name: isVisited || stageUnlocked(port.stageNo) ? port.name : null,
      visited: isVisited, open: false, x, y, r: 8,
    });
  });
  {
    const area = sailAreaById(1);
    const [x, y] = sailChartWorldToPanel(area, SAIL_HOME_DOCK.x, SAIL_HOME_DOCK.z, sailChartMapRect(panelOf(1)));
    markers.push({ kind: 'home', areaId: 1, stageNo: 0, toAreaId: 0, name: '拠点の島', visited: true, open: false, x, y, r: 9 });
  }
  // 2026/12/08 追加: 巨大生物の気配 (開いている海域だけ)
  SAIL_GIANTS.forEach(giant => {
    if (!isOpen(giant.areaId) || !revealed(giant.areaId)) return;
    const area = sailAreaById(giant.areaId);
    const [x, y] = sailChartWorldToPanel(area, giant.homeX, giant.homeZ, sailChartMapRect(panelOf(giant.areaId)));
    markers.push({
      kind: 'giant', areaId: giant.areaId, stageNo: 0, toAreaId: 0,
      name: '巨大生物の気配', visited: false, open: false, x, y, r: 7,
    });
  });
  // 2026/12/10 追加: 渦潮ブーストの位置 (開いている海域だけ)
  SAIL_WHIRLPOOLS.forEach(whirl => {
    if (!isOpen(whirl.areaId) || !revealed(whirl.areaId)) return;
    const area = sailAreaById(whirl.areaId);
    const [x, y] = sailChartWorldToPanel(area, whirl.x, whirl.z, sailChartMapRect(panelOf(whirl.areaId)));
    markers.push({
      kind: 'whirlpool', areaId: whirl.areaId, stageNo: 0, toAreaId: 0,
      name: '渦潮', visited: false, open: false, x, y, r: 7,
    });
  });
  SAIL_TREASURES.forEach(treasure => {
    if (!isOpen(treasure.areaId) || !revealed(treasure.areaId) || treasureCollected(treasure.id) || !treasureMapOwned(treasure.id)) return;
    const area = sailAreaById(treasure.areaId);
    const [x, y] = sailChartWorldToPanel(area, treasure.x, treasure.z, sailChartMapRect(panelOf(treasure.areaId)));
    markers.push({
      kind: 'treasure', areaId: treasure.areaId, stageNo: 0, toAreaId: 0,
      name: 'お宝の気配', visited: false, open: false, x, y, r: 8,
    });
  });
  SAIL_GATES.forEach(gate => {
    if (!revealed(gate.areaId)) return;
    const area = sailAreaById(gate.areaId);
    const [x, y] = sailChartWorldToPanel(area, gate.x, gate.z, sailChartMapRect(panelOf(gate.areaId)));
    markers.push({
      kind: 'gate', areaId: gate.areaId, stageNo: 0, toAreaId: gate.toAreaId,
      // 2026/12/08 変更: まだ開いていない海域の名前は伏せる
      // 2026/12/10 変更(段階開示): 解放済みでも入っていない海域の名前は伏せる
      name: isOpen(gate.toAreaId) && revealed(gate.toAreaId) ? gate.label : null, visited: false, open: isOpen(gate.toAreaId), x, y, r: 9,
    });
  });
  // 2026/12/09 追加(ボスラッシュ20連戦): 謎のゲート(第4海域)。解放前は出さない
  if (bossRushUnlocked() && revealed(4)) {
    const gate = (typeof window !== 'undefined' && (window as any).BOSS_RUSH_GATE) || { areaId: 4, x: 3000, z: 155 };
    const area = sailAreaById(gate.areaId);
    const [x, y] = sailChartWorldToPanel(area, gate.x, gate.z, sailChartMapRect(panelOf(gate.areaId)));
    markers.push({
      kind: 'bossRush', areaId: gate.areaId, stageNo: 0, toAreaId: 0,
      name: '謎のゲート', visited: false, open: true, x, y, r: 9,
    });
  }
  // 2026/12/10 追加(無限の島): 霧の島(第4海域)。解放前は出さない
  if (infiniteUnlocked() && revealed(4)) {
    const pos = (typeof window !== 'undefined' && (window as any).INFINITE_ISLAND_POS) || { areaId: 4, x: 3000, z: -290 };
    const area = sailAreaById(pos.areaId);
    const [x, y] = sailChartWorldToPanel(area, pos.x, pos.z, sailChartMapRect(panelOf(pos.areaId)));
    markers.push({
      kind: 'infinite', areaId: pos.areaId, stageNo: 0, toAreaId: 0,
      name: '無限の島', visited: false, open: true, x, y, r: 9,
    });
  }
  {
    const area = sailAreaById(ship.areaId);
    const [x, y] = sailChartWorldToPanel(area, ship.x, ship.z, sailChartMapRect(panelOf(ship.areaId)));
    markers.push({ kind: 'ship', areaId: ship.areaId, stageNo: 0, toAreaId: 0, name: null, visited: false, open: false, x, y, r: 10 });
  }
  return markers;
}

/** 海図マーカーから行き先 (SailChartTarget) を作る。船マーカーは対象外 */
function sailChartTargetFromMarker(marker: SailChartMarker): SailChartTarget | null {
  if (marker.kind === 'ship') return null;
  if (marker.kind === 'giant') return null; // 気配は目印だけ (行き先にはしない)
  if (marker.kind === 'treasure') return null; // お宝も目印だけ
  if (marker.kind === 'whirlpool') return null; // 渦潮も目印だけ
  if (marker.kind === 'gate') {
    // 2026/12/10 変更(段階開示): 入っていない海域へのゲートは行き先の名前を伏せる
    return { kind: 'gate', areaId: marker.areaId, stageNo: 0, toAreaId: marker.toAreaId, name: marker.name ? `${marker.name}へのゲート` : '次の海へのゲート' };
  }
  // 2026/12/09 追加(ボスラッシュ20連戦): 謎のゲートも行き先にできる
  if (marker.kind === 'bossRush') {
    return { kind: 'bossRush', areaId: marker.areaId, stageNo: 0, toAreaId: 0, name: '謎のゲート' };
  }
  // 2026/12/10 追加(無限の島): 霧の島も行き先にできる
  if (marker.kind === 'infinite') {
    return { kind: 'infinite', areaId: marker.areaId, stageNo: 0, toAreaId: 0, name: '無限の島' };
  }
  return {
    kind: 'port', areaId: marker.areaId, stageNo: marker.stageNo, toAreaId: 0,
    name: marker.name || '？？？の島',
  };
}

/* ---------------------------------------------------------
   海図ラベルの重なり回避 (2026/12/10 追加・実機指摘)
   ラベルは種類ごとの固定位置に描いていたため、近いマーカー同士で
   文字が重なって読めなかった。配置を純関数へ切り出し、優先順位の
   高いラベル (島名 > ゲート > お宝・巨大生物 > 渦潮) から順に、
   既に置いたラベルとマーカーのアイコンに重ならない候補位置を
   選ぶ。ずれたラベルには引き出し線を引く。マーカー自体の位置と
   タップ判定は変えない。
--------------------------------------------------------- */
interface SailChartLabelItem {
  id: string;
  kind: SailChartMarker['kind'];
  text: string;
  lines?: string[];      // 2行折り返し (狭い画面で長いラベルだけ)
  fontPx: number;
  priority: number;      // 小さいほど優先 (元の位置に近く残す)
  areaId: number;
  markerX: number; markerY: number; markerR: number;
  defCx: number; defCy: number;  // 既定の中心
  w: number; h: number;
}
interface SailChartLabelPlacement {
  id: string;
  kind: SailChartMarker['kind'];
  text: string;
  lines?: string[];
  fontPx: number;
  x: number; y: number; w: number; h: number;  // 矩形 (左上)
  cx: number; cy: number;                      // 中心
  markerX: number; markerY: number; markerR: number;
  leader: boolean;  // 引き出し線を引くか
}
interface SailChartRect { x: number; y: number; w: number; h: number }

/** ラベル文字の幅の見積もり (全角は1em、白ふち3pxぶんの余白を足して安全側にする) */
function sailChartLabelWidth(text: string, fontPx: number): number {
  let w = 3; // 白ふちの余白
  for (const ch of text) {
    const cp = ch.codePointAt(0) || 0;
    if (cp === 0x20) w += fontPx * 0.35;
    else if (cp < 0x1100) w += fontPx * 0.6;  // 半角英数
    else w += fontPx * 1.0;                     // 全角 (実寸1em)
  }
  return Math.ceil(w);
}

/**
 * 狭い画面 (パネルの地図幅が小さいとき) だけ、長いラベルを2行に折る。
 * 文字の大きさは変えず、横幅だけを詰めて置ける場所を増やす。
 */
function sailChartLabelLines(text: string, fontPx: number, mapW: number): { lines: string[]; w: number; h: number } {
  const single = sailChartLabelWidth(text, fontPx);
  if (mapW >= 170 || text.length < 5 || single <= mapW * 0.34) {
    return { lines: [text], w: single, h: fontPx + 5 };
  }
  let best: { lines: string[]; w: number } | null = null;
  // 同じ幅なら前半が長い分け方を選ぶ (「巨大生物/の気配」のような読みやすい切れ目)
  for (let i = text.length - 2; i >= 2; i--) {
    const a = text.slice(0, i), b = text.slice(i);
    const w = Math.max(sailChartLabelWidth(a, fontPx), sailChartLabelWidth(b, fontPx));
    if (!best || w < best.w) best = { lines: [a, b], w };
  }
  const lineH = Math.ceil(fontPx * 1.2);
  // 2行でもまだ広い長い名前は3行にする (文字の大きさは変えない)
  if (best!.w > mapW * 0.34 && text.length >= 8) {
    let best3: { lines: string[]; w: number } | null = null;
    for (let i = 2; i <= text.length - 4; i++) {
      for (let j = i + 2; j <= text.length - 2; j++) {
        const parts = [text.slice(0, i), text.slice(i, j), text.slice(j)];
        const w = Math.max(...parts.map(p => sailChartLabelWidth(p, fontPx)));
        if (!best3 || w < best3.w) best3 = { lines: parts, w };
      }
    }
    if (best3 && best3.w < best!.w) {
      return { lines: best3.lines, w: best3.w, h: fontPx + 4 + lineH * 2 };
    }
  }
  return { lines: best!.lines, w: best!.w, h: fontPx + 4 + lineH };
}

/** ゲートのラベル文字 (行き先海域が伏せられている間は名前を出さない) */
function sailChartGateLabelText(marker: SailChartMarker): string {
  if (marker.name) return `${marker.name}へ`;
  if (marker.open) return '次の海へ';
  return `ステージ${sailAreaById(marker.toAreaId).unlockStageNo}`;
}

/**
 * 海図に出るラベル項目を作る (純関数)。未発見の港の「？」は島の絵の
 * 中に描くのでラベルには含めない。船マーカーにもラベルはない。
 */
function sailChartBuildLabelItems(
  markers: SailChartMarker[],
  panels: SailChartPanel[]
): SailChartLabelItem[] {
  const items: SailChartLabelItem[] = [];
  const panelOf = (areaId: number) => panels.find(p => p.areaId === areaId) || panels[0]!;
  const push = (
    m: SailChartMarker, text: string, fontPx: number, priority: number,
    defCx: number, defCy: number
  ) => {
    const mapW = sailChartMapRect(panelOf(m.areaId)).w;
    const wrapped = sailChartLabelLines(text, fontPx, mapW);
    items.push({
      id: `${m.kind}:${m.areaId}:${m.stageNo}:${m.toAreaId}:${Math.round(m.x)},${Math.round(m.y)}`,
      kind: m.kind, text, lines: wrapped.lines.length > 1 ? wrapped.lines : undefined,
      fontPx, priority, areaId: m.areaId,
      markerX: m.x, markerY: m.y, markerR: m.r,
      defCx, defCy, w: wrapped.w, h: wrapped.h,
    });
  };
  markers.forEach(m => {
    const rect = sailChartMapRect(panelOf(m.areaId));
    if (m.kind === 'port') {
      if (!m.name) return; // 解放済み未発見も名前を出す (2026/12/13)
      // 狭い画面では島名も他のラベルと同じ10pxにする (置ける場所を確保するため)
      const fontPx = rect.w < 170 ? 10 : 11;
      const h = fontPx + 5;
      let cy = m.y - m.r - 10;
      if (cy - h / 2 < rect.y + 2) cy = m.y + m.r + 11;
      push(m, m.name, fontPx, 0, m.x, cy);
    } else if (m.kind === 'home') {
      push(m, '拠点の島', rect.w < 170 ? 10 : 11, 0, m.x, m.y + m.r + 8);
    } else if (m.kind === 'gate') {
      const text = sailChartGateLabelText(m);
      const w = sailChartLabelLines(text, 10, rect.w).w;
      const east = m.toAreaId > m.areaId;
      const cx = east ? m.x - m.r - 4 - w / 2 : m.x + m.r + 4 + w / 2;
      push(m, text, 10, 1, cx, m.y);
    } else if (m.kind === 'bossRush') {
      push(m, '謎のゲート', 10, 1, m.x, m.y + m.r + 9);
    } else if (m.kind === 'infinite') {
      push(m, '無限の島', 10, 1, m.x, m.y + m.r + 9);
    } else if (m.kind === 'treasure') {
      // 狭い画面では短い表示にする (置ける場所を確保するため)
      push(m, rect.w < 170 ? 'お宝' : 'お宝の気配', 10, 2, m.x, m.y + m.r + 9);
    } else if (m.kind === 'giant') {
      push(m, rect.w < 170 ? '巨大生物' : '巨大生物の気配', 10, 2, m.x, m.y + m.r + 9);
    } else if (m.kind === 'whirlpool') {
      push(m, '渦潮', 10, 3, m.x, m.y + m.r + 9);
    }
  });
  return items;
}

/** 矩形同士の重なり面積 (重ならなければ 0) */
function sailChartRectOverlap(a: SailChartRect, b: SailChartRect): number {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > 0 && oy > 0 ? ox * oy : 0;
}

/**
 * ラベル配置を決める (純関数)。優先順位の高い順に、既定位置から
 * 渦巻き状に候補を広げ、置いたラベル・障害物 (マーカーのアイコン、
 * 羅針盤、未開海域の案内文など) と重ならず既定位置に最も近い
 * 候補を選ぶ。ラベルは所属パネルの地図範囲からはみ出さない。
 */
function sailChartLayoutLabels(
  items: SailChartLabelItem[],
  panels: SailChartPanel[],
  obstacles: SailChartRect[]
): SailChartLabelPlacement[] {
  const panelOf = (areaId: number) => panels.find(p => p.areaId === areaId) || panels[0]!;
  // 優先順位の高い順。同順位では大きいラベルから置く (狭い画面で詰まらないように)
  const ordered = [...items].sort((a, b) =>
    a.priority - b.priority || a.areaId - b.areaId || b.w - a.w || a.defCy - b.defCy || a.defCx - b.defCx);
  // 候補のずれ (既定位置から渦巻き状に広げる。近い順に並べておく)
  const offsets: Array<[number, number]> = [[0, 0]];
  [9, 18, 30, 46, 68, 92].forEach(dist => {
    for (let s = 0; s < 10; s++) {
      const ang = (s / 10) * Math.PI * 2;
      offsets.push([Math.cos(ang) * dist, Math.sin(ang) * dist * 0.72]);
    }
  });
  // 海域ごとに障害物と「置いたラベル」を持つ (ラベルは自パネル内だけに置く)
  const obstaclesByArea = new Map<number, Array<SailChartRect & { ownerId?: string }>>();
  const placedByArea = new Map<number, SailChartRect[]>();
  panels.forEach(panel => {
    const rect = sailChartMapRect(panel);
    obstaclesByArea.set(panel.areaId,
      (obstacles as Array<SailChartRect & { ownerId?: string }>).filter(o => sailChartRectOverlap(o, rect) > 0));
    placedByArea.set(panel.areaId, []);
  });
  const result: SailChartLabelPlacement[] = [];
  for (const item of ordered) {
    const rect = sailChartMapRect(panelOf(item.areaId));
    const placedLabels = placedByArea.get(item.areaId) || [];
    const areaObstacles = obstaclesByArea.get(item.areaId) || [];
    const minCx = rect.x + item.w / 2 + 1, maxCx = rect.x + rect.w - item.w / 2 - 1;
    const minCy = rect.y + item.h / 2 + 1, maxCy = rect.y + rect.h - item.h / 2 - 1;
    // 評価は「ラベル同士の重なり > アイコンとの重なり > 既定位置からの距離」の順。
    // ラベル同士の重なりゼロが最優先で、アイコンは次点 (狭い画面で詰まらないように)
    let bestCx = item.defCx, bestCy = item.defCy;
    let bestLabelOverlap = Infinity, bestObstacleOverlap = Infinity, bestMoved = Infinity;
    const overlapAt = (cx: number, cy: number): { label: number; obstacle: number } => {
      // 文字の白ふちと字形のばらつきに備え、判定だけ1px広げて隙間を確保する
      const bx = cx - item.w / 2 - 1, by = cy - item.h / 2 - 1;
      const bw = item.w + 2, bh = item.h + 2;
      let label = 0, obstacle = 0;
      for (const p of placedLabels) {
        const ovx = Math.min(bx + bw, p.x + p.w) - Math.max(bx, p.x);
        if (ovx <= 0) continue;
        const ovy = Math.min(by + bh, p.y + p.h) - Math.max(by, p.y);
        if (ovy > 0) {
          label += ovx * ovy;
          if (label > bestLabelOverlap) return { label, obstacle };
        }
      }
      // 自分のマーカーのアイコンは避けない (ラベルはアイコンのすぐ脇が既定位置)
      for (const o of areaObstacles) {
        if (o.ownerId === item.id) continue;
        const ovx = Math.min(bx + bw, o.x + o.w) - Math.max(bx, o.x);
        if (ovx <= 0) continue;
        const ovy = Math.min(by + bh, o.y + o.h) - Math.max(by, o.y);
        if (ovy > 0) {
          obstacle += ovx * ovy;
          if (label === bestLabelOverlap && obstacle > bestObstacleOverlap) return { label, obstacle };
        }
      }
      return { label, obstacle };
    };
    const consider = (cxRaw: number, cyRaw: number): void => {
      const cx = Math.max(minCx, Math.min(maxCx, cxRaw));
      const cy = Math.max(minCy, Math.min(maxCy, cyRaw));
      const ov = overlapAt(cx, cy);
      if (ov.label > bestLabelOverlap) return;
      if (ov.label === bestLabelOverlap && ov.obstacle > bestObstacleOverlap) return;
      const moved = Math.hypot(cx - item.defCx, cy - item.defCy);
      if (ov.label < bestLabelOverlap || ov.obstacle < bestObstacleOverlap || moved < bestMoved) {
        bestCx = cx; bestCy = cy;
        bestLabelOverlap = ov.label; bestObstacleOverlap = ov.obstacle; bestMoved = moved;
      }
    };
    const settled = () => bestLabelOverlap === 0 && bestObstacleOverlap === 0 && bestMoved <= 18;
    for (const [ox, oy] of offsets) {
      consider(item.defCx + ox, item.defCy + oy);
      if (settled()) break; // 既定位置の近くで重なりなし
    }
    if (bestLabelOverlap > 0 || bestObstacleOverlap > 0) {
      // 候補で重なりが消えなければ、パネル全体を格子で探す (狭い画面の保険)。
      // 重なりゼロの中で既定位置に最も近い場所まで探し切る (後のラベルの場所を塞がないため)
      for (let gy = minCy; gy <= maxCy; gy += 3) {
        for (let gx = minCx; gx <= maxCx; gx += 3) {
          consider(gx, gy);
          if (bestLabelOverlap === 0 && bestObstacleOverlap === 0 && bestMoved <= 24) break;
        }
        if (bestLabelOverlap === 0 && bestObstacleOverlap === 0 && bestMoved <= 24) break;
      }
    }
    placedLabels.push({ x: bestCx - item.w / 2, y: bestCy - item.h / 2, w: item.w, h: item.h });
    result.push({
      id: item.id, kind: item.kind, text: item.text, lines: item.lines, fontPx: item.fontPx,
      x: bestCx - item.w / 2, y: bestCy - item.h / 2, w: item.w, h: item.h, cx: bestCx, cy: bestCy,
      markerX: item.markerX, markerY: item.markerY, markerR: item.markerR,
      leader: bestMoved > 12,
    });
  }
  // 貪欲配置のあとの詰め直し。狭い画面では先に置いたラベルが場所を塞ぐことがあるため、
  // 「他のラベルを固定して自分の最適位置を探す」磨きと、重なりが残るときの格子修復で解消する。
  // すべて決定的 (同じ入力では同じ配置になる)
  const itemById = new Map(items.map(i => [i.id, i]));
  const rectOverlapArea = (ax: number, ay: number, aw: number, ah: number, b: SailChartRect): number => {
    const ovx = Math.min(ax + aw, b.x + b.w) - Math.max(ax, b.x);
    if (ovx <= 0) return 0;
    const ovy = Math.min(ay + ah, b.y + b.h) - Math.max(ay, b.y);
    return ovy > 0 ? ovx * ovy : 0;
  };
  panels.forEach(panel => {
    const areaId = panel.areaId;
    const mine = result.filter(r => itemById.get(r.id)?.areaId === areaId);
    if (mine.length < 2) return;
    const rect = sailChartMapRect(panel);
    const areaObstacles = obstaclesByArea.get(areaId) || [];
    const bounds = (r: SailChartLabelPlacement) => ({
      minCx: rect.x + r.w / 2, maxCx: rect.x + rect.w - r.w / 2,
      minCy: rect.y + r.h / 2, maxCy: rect.y + rect.h - r.h / 2,
    });
    // 1件ぶんの重なり (ラベル同士・障害物) と既定位置からの距離。
    // capLabel/capObstacle を超えたら途中で打ち切る (候補の棄却を速くするため)
    const contrib = (r: SailChartLabelPlacement, cx: number, cy: number, capLabel = Infinity, capObstacle = Infinity): { label: number; obstacle: number; moved: number } => {
      const item = itemById.get(r.id)!;
      // 貪欲配置と同じく、判定だけ1px広げて隙間を確保する
      const bx = cx - r.w / 2 - 1, by = cy - r.h / 2 - 1;
      let label = 0, obstacle = 0;
      for (const o of mine) {
        if (o === r) continue;
        label += rectOverlapArea(bx, by, r.w + 2, r.h + 2, o);
        if (label > capLabel) return { label, obstacle, moved: Infinity };
      }
      for (const o of areaObstacles) {
        if (o.ownerId === r.id) continue;
        if (o.ownerId) {
          // マーカーのアイコンは円。四角の角に触れるだけの位置も使えるよう、
          // 実寸の矩形と円との距離で判定する (半径+0.5px 未満の近さだけを罰する)
          const ocx = o.x + o.w / 2, ocy = o.y + o.h / 2, orad = o.w / 2 - 1.5;
          const rx = cx - r.w / 2, ry = cy - r.h / 2;
          const dx = Math.max(rx - ocx, 0, ocx - (rx + r.w));
          const dy = Math.max(ry - ocy, 0, ocy - (ry + r.h));
          const dist = Math.hypot(dx, dy);
          if (dist < orad + 0.5) obstacle += (orad + 0.5 - dist) * 10;
        } else {
          obstacle += rectOverlapArea(bx, by, r.w + 2, r.h + 2, o);
        }
        if (label === capLabel && obstacle > capObstacle) return { label, obstacle, moved: Infinity };
      }
      return { label, obstacle, moved: Math.hypot(cx - item.defCx, cy - item.defCy) };
    };
    // 実寸判定: ラベル同士の隙間を要求しない版。余白つき判定では置けない
    // 詰まった海域でも、実寸で重ならなければ読み取りに支障はないため最終手段に使う
    const contribReal = (r: SailChartLabelPlacement, cx: number, cy: number): { label: number; obstacle: number; moved: number } => {
      const item = itemById.get(r.id)!;
      const rx = cx - r.w / 2, ry = cy - r.h / 2;
      let label = 0, obstacle = 0;
      for (const o of mine) {
        if (o === r) continue;
        label += rectOverlapArea(rx, ry, r.w, r.h, o);
      }
      for (const o of areaObstacles) {
        if (o.ownerId === r.id) continue;
        if (o.ownerId) {
          const ocx = o.x + o.w / 2, ocy = o.y + o.h / 2, orad = o.w / 2 - 1.5;
          const dx = Math.max(rx - ocx, 0, ocx - (rx + r.w));
          const dy = Math.max(ry - ocy, 0, ocy - (ry + r.h));
          const dist = Math.hypot(dx, dy);
          if (dist < orad + 0.5) obstacle += (orad + 0.5 - dist) * 10;
        } else {
          obstacle += rectOverlapArea(rx, ry, r.w, r.h, o);
        }
      }
      return { label, obstacle, moved: Math.hypot(cx - item.defCx, cy - item.defCy) };
    };
    const totalOverlap = (): number => mine.reduce((sum, r) => {
      const c = contrib(r, r.cx, r.cy);
      return sum + c.label + c.obstacle;
    }, 0);
    const applyPos = (r: SailChartLabelPlacement, cx: number, cy: number): void => {
      const b = bounds(r);
      r.cx = Math.max(b.minCx, Math.min(b.maxCx, cx));
      r.cy = Math.max(b.minCy, Math.min(b.maxCy, cy));
      r.x = r.cx - r.w / 2; r.y = r.cy - r.h / 2;
    };
    // 磨き: 他を固定して自分の最適位置 (重なりゼロ優先、次に既定位置への近さ) へ寄せる
    const polish = (): void => {
      for (let round = 0; round < 2; round++) {
        let changed = false;
        for (const r of mine) {
          const item = itemById.get(r.id)!;
          const cur = contrib(r, r.cx, r.cy);
          // 既に重なりなしで既定位置の近傍にあるラベルは磨かない (計算の節約)
          if (cur.label === 0 && cur.obstacle === 0 && cur.moved <= 18) continue;
          let bx = r.cx, by = r.cy, bl = cur.label, bo = cur.obstacle, bm = cur.moved;
          const tryPos = (cx: number, cy: number): void => {
            const b = bounds(r);
            const ccx = Math.max(b.minCx, Math.min(b.maxCx, cx));
            const ccy = Math.max(b.minCy, Math.min(b.maxCy, cy));
            const c = contrib(r, ccx, ccy, bl, bo);
            if (c.label < bl || (c.label === bl && (c.obstacle < bo || (c.obstacle === bo && c.moved < bm)))) {
              bx = ccx; by = ccy; bl = c.label; bo = c.obstacle; bm = c.moved;
            }
          };
          for (const [ox, oy] of offsets) tryPos(item.defCx + ox, item.defCy + oy);
          // 辺にぴったり寄せる候補 (狭い隙間へ入れるため)。重なりが残るときだけ、
          // 軸ごとの辺寄せ→辺の組み合わせ→格子の順に探す
          if (bl > 0 || bo > 0) {
            const edgeRects: SailChartRect[] = [...mine.filter(o => o !== r), ...areaObstacles];
            const xs = new Set<number>([r.cx, item.defCx]);
            const ys = new Set<number>([r.cy, item.defCy]);
            for (const er of edgeRects) {
              xs.add(er.x - r.w / 2 - 1.5);
              xs.add(er.x + er.w + r.w / 2 + 1.5);
              ys.add(er.y - r.h / 2 - 1.5);
              ys.add(er.y + er.h + r.h / 2 + 1.5);
            }
            for (const ex of xs) { tryPos(ex, r.cy); tryPos(ex, item.defCy); }
            for (const ey of ys) { tryPos(r.cx, ey); tryPos(item.defCx, ey); }
            if (bl > 0 || bo > 0) {
              for (const ex of xs) for (const ey of ys) tryPos(ex, ey);
            }
            if (bl > 0 || bo > 0) {
              const b2 = bounds(r);
              // 狭い隙間を取りこぼさないよう1px刻みで探す (重なりが残るときだけ)
              for (let gy = b2.minCy; gy <= b2.maxCy; gy += 1) {
                for (let gx = b2.minCx; gx <= b2.maxCx; gx += 1) tryPos(gx, gy);
              }
            }
          }
          tryPos(r.cx, r.cy);
          if (bx !== r.cx || by !== r.cy) changed = true;
          applyPos(r, bx, by);
        }
        if (!changed) break;
      }
    };
    // 最終修復: 磨きでも重なりが残るラベルを、全格子探索とペア移動で解消する。
    // 狭い海域で障害物の角に少しだけ触れるような残りを残さないための保険。
    const finalRepair = (): void => {
      const scanZero = (r: SailChartLabelPlacement, step: number, cap: number): Array<{ cx: number; cy: number; moved: number }> => {
        const b = bounds(r);
        const list: Array<{ cx: number; cy: number; moved: number }> = [];
        for (let gy = b.minCy; gy <= b.maxCy; gy += step) {
          for (let gx = b.minCx; gx <= b.maxCx; gx += step) {
            const c = contrib(r, gx, gy, 0, 0);
            if (c.label === 0 && c.obstacle === 0) list.push({ cx: gx, cy: gy, moved: c.moved });
          }
        }
        list.sort((a, b2) => a.moved - b2.moved);
        return list.slice(0, cap);
      };
      const farAway = (r: SailChartLabelPlacement): void => { r.cx = -10000; r.cy = -10000; r.x = -10000; r.y = -10000; };
      for (let iter = 0; iter < 4; iter++) {
        const bad = mine.filter(r => { const c = contrib(r, r.cx, r.cy); return c.label > 0 || c.obstacle > 0; });
        if (!bad.length) return;
        let progressed = false;
        for (const r of bad) {
          const cur = contrib(r, r.cx, r.cy);
          if (cur.label === 0 && cur.obstacle === 0) continue;
          // 単独で全格子探索: 重なりゼロの位置があれば既定位置に最も近いものへ
          const solo = scanZero(r, 1, 1);
          if (solo.length) { applyPos(r, solo[0]!.cx, solo[0]!.cy); progressed = true; continue; }
          // ペア修復: 相手ラベルも一緒に動かして両方ゼロになる組み合わせを探す
          const savedR = { cx: r.cx, cy: r.cy };
          let done = false;
          for (const q of mine) {
            if (q === r || done) continue;
            const savedQ = { cx: q.cx, cy: q.cy };
            farAway(r);
            const qCands = scanZero(q, 2, 100);
            farAway(q);
            const rCands = scanZero(r, 2, 100);
            for (const rc of rCands) {
              applyPos(r, rc.cx, rc.cy);
              for (const qc of qCands) {
                const c = contrib(q, qc.cx, qc.cy, 0, 0);
                if (c.label === 0 && c.obstacle === 0) { applyPos(q, qc.cx, qc.cy); done = true; break; }
              }
              if (done) break;
            }
            if (!done) { applyPos(r, savedR.cx, savedR.cy); applyPos(q, savedQ.cx, savedQ.cy); }
          }
          if (done) { progressed = true; continue; }
          // トリプル修復: 相手2件も一緒に動かす (狭い海域の詰まった配置向け)
          for (let qi = 0; qi < mine.length && !done; qi++) {
            const q = mine[qi]!;
            if (q === r) continue;
            for (let ki = qi + 1; ki < mine.length && !done; ki++) {
              const k = mine[ki]!;
              if (k === r) continue;
              const savedQ2 = { cx: q.cx, cy: q.cy };
              const savedK = { cx: k.cx, cy: k.cy };
              farAway(r); farAway(q); farAway(k);
              const rC3 = scanZero(r, 2, 40);
              const qC3 = scanZero(q, 2, 40);
              const kC3 = scanZero(k, 2, 40);
              for (const rc of rC3) {
                applyPos(r, rc.cx, rc.cy);
                for (const qc of qC3) {
                  const cq = contrib(q, qc.cx, qc.cy, 0, 0);
                  if (cq.label > 0 || cq.obstacle > 0) continue;
                  applyPos(q, qc.cx, qc.cy);
                  for (const kc of kC3) {
                    const ck = contrib(k, kc.cx, kc.cy, 0, 0);
                    if (ck.label === 0 && ck.obstacle === 0) { applyPos(k, kc.cx, kc.cy); done = true; break; }
                  }
                  if (done) break;
                  farAway(q);
                }
                if (done) break;
              }
              if (!done) {
                applyPos(r, savedR.cx, savedR.cy);
                applyPos(q, savedQ2.cx, savedQ2.cy);
                applyPos(k, savedK.cx, savedK.cy);
              }
            }
          }
          if (done) { progressed = true; continue; }
          // ペアでも解けないときは、自分の重なり合計が最も小さい位置へ寄せて
          // 次の周回で相手側の修復につなげる (行き詰まりをほどく)
          const b2 = bounds(r);
          let bestPos: { cx: number; cy: number; sum: number; moved: number } | null = null;
          for (let gy = b2.minCy; gy <= b2.maxCy; gy += 1) {
            for (let gx = b2.minCx; gx <= b2.maxCx; gx += 1) {
              const c = contrib(r, gx, gy, bestPos ? bestPos.sum : Infinity, bestPos ? bestPos.sum : Infinity);
              const sum = c.label + c.obstacle;
              if (!bestPos || sum < bestPos.sum || (sum === bestPos.sum && c.moved < bestPos.moved)) {
                bestPos = { cx: gx, cy: gy, sum, moved: c.moved };
              }
            }
          }
          if (bestPos && bestPos.sum < cur.label + cur.obstacle) {
            applyPos(r, bestPos.cx, bestPos.cy);
            progressed = true;
          }
        }
        if (!progressed) break;
      }
    };
    // 実寸で重なりゼロになる候補位置を既定位置に近い順に返す
    const scanZeroRealPub = (r: SailChartLabelPlacement, step: number, cap: number, maxMoved = Infinity): Array<{ cx: number; cy: number; moved: number }> => {
      const b = bounds(r);
      const item = itemById.get(r.id)!;
      const list: Array<{ cx: number; cy: number; moved: number }> = [];
      for (let gy = b.minCy; gy <= b.maxCy; gy += step) {
        for (let gx = b.minCx; gx <= b.maxCx; gx += step) {
          if (Math.hypot(gx - item.defCx, gy - item.defCy) >= maxMoved) continue;
          const c = contribReal(r, gx, gy);
          if (c.label === 0 && c.obstacle === 0) list.push({ cx: gx, cy: gy, moved: c.moved });
        }
      }
      list.sort((a, b2) => a.moved - b2.moved);
      return list.slice(0, cap);
    };
    // 実寸修復: 余白つき判定で解けない場合の最終手段。実寸で重なりゼロになる
    // 配置を単独・ペア・トリプルの全格子探索で探す
    const realRepair = (): void => {
      const scanZeroReal = scanZeroRealPub;
      const farAway = (r: SailChartLabelPlacement): void => { r.cx = -10000; r.cy = -10000; r.x = -10000; r.y = -10000; };
      // 全件厳密探索 (実寸判定): 障害物に触れない候補を列挙し、候補の少ない順に割り当てる。
      // 複数ラベルを同時に動かす必要がある詰まった配置でも解ける
      // 最小競合探索: 重なりのあるラベルを1件ずつ、競合が最小になる位置へ動かし続ける。
      // 複数ラベルの同時移動が必要な詰まった配置でも、連鎖で解けることが多い
      const minConflicts = (): boolean => {
        let seed = 123456789;
        const rnd = (): number => {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          return seed / 4294967296;
        };
        // 障害物に触れない候補位置を先に列挙し、探索中はラベル同士の重なりだけを見る
        const savedMC = mine.map(r => ({ cx: r.cx, cy: r.cy }));
        mine.forEach(r => farAway(r));
        const candLists = mine.map(r => scanZeroReal(r, 1, 100000));
        mine.forEach((r, j) => applyPos(r, savedMC[j]!.cx, savedMC[j]!.cy));
        if (candLists.some(l => !l.length)) return false;
        const labelSumAt = (idx: number, cx: number, cy: number): number => {
          const r = mine[idx]!;
          let s = 0;
          for (let j = 0; j < mine.length; j++) {
            if (j === idx) continue;
            s += rectOverlapArea(cx - r.w / 2, cy - r.h / 2, r.w, r.h, mine[j]!);
          }
          return s;
        };
        const totalReal = (): number => mine.reduce((s, r) => { const c = contribReal(r, r.cx, r.cy); return s + c.label + c.obstacle; }, 0);
        let bestTotal = totalReal();
        let bestState = mine.map(r => ({ cx: r.cx, cy: r.cy }));
        let sinceBest = 0;
        for (let iter = 0; iter < 1200; iter++) {
          const badIdx: number[] = [];
          mine.forEach((r, i) => { const c = contribReal(r, r.cx, r.cy); if (c.label > 0 || c.obstacle > 0) badIdx.push(i); });
          if (!badIdx.length) return true;
          const idx = badIdx[Math.floor(rnd() * badIdx.length)]!;
          const r = mine[idx]!;
          const scored = candLists[idx]!.map(c => ({ cx: c.cx, cy: c.cy, sum: labelSumAt(idx, c.cx, c.cy), moved: c.moved }));
          scored.sort((a, b2) => (a.sum - b2.sum) || (a.moved - b2.moved));
          const top = scored.slice(0, 5);
          const pick = top[Math.floor(rnd() * top.length)]!;
          applyPos(r, pick.cx, pick.cy);
          const t = totalReal();
          if (t < bestTotal) { bestTotal = t; bestState = mine.map(r2 => ({ cx: r2.cx, cy: r2.cy })); sinceBest = 0; }
          else if (++sinceBest > 250) {
            mine.forEach((r2, j) => applyPos(r2, bestState[j]!.cx, bestState[j]!.cy));
            sinceBest = 0;
          }
        }
        mine.forEach((r2, j) => applyPos(r2, bestState[j]!.cx, bestState[j]!.cy));
        return bestTotal === 0;
      };
      if (minConflicts()) return;
      const exactReal = (): boolean => {
        interface RCand { cx: number; cy: number; moved: number }
        const savedAll = mine.map(r => ({ cx: r.cx, cy: r.cy }));
        // 候補は障害物だけを見て列挙する (ラベル同士は探索側で判定する)
        mine.forEach(r => farAway(r));
        const lists = new Map<number, RCand[]>();
        for (let i = 0; i < mine.length; i++) {
          const list = scanZeroReal(mine[i]!, 2, 1500);
          if (!list.length) {
            mine.forEach((r, j) => applyPos(r, savedAll[j]!.cx, savedAll[j]!.cy));
            return false;
          }
          lists.set(i, list);
        }
        const assignment = new Map<number, RCand>();
        let trials = 0;
        const dfs = (cur: Map<number, RCand[]>): boolean => {
          if (assignment.size === mine.length) return true;
          let pick = -1;
          let pickList: RCand[] | null = null;
          for (const [i, list] of cur) {
            if (!list.length) return false;
            if (!pickList || list.length < pickList.length) { pick = i; pickList = list; }
          }
          const pr = mine[pick]!;
          for (const c of pickList!) {
            if (++trials > 20000) return false;
            const next = new Map<number, RCand[]>();
            let alive = true;
            for (const [i, list] of cur) {
              if (i === pick) continue;
              const o = mine[i]!;
              const filtered = list.filter(nc => rectOverlapArea(nc.cx - o.w / 2, nc.cy - o.h / 2, o.w, o.h,
                { x: c.cx - pr.w / 2, y: c.cy - pr.h / 2, w: pr.w, h: pr.h }) === 0);
              if (!filtered.length) { alive = false; break; }
              next.set(i, filtered);
            }
            if (!alive) continue;
            assignment.set(pick, c);
            if (dfs(next)) return true;
            assignment.delete(pick);
          }
          return false;
        };
        if (!dfs(lists)) {
          mine.forEach((r, j) => applyPos(r, savedAll[j]!.cx, savedAll[j]!.cy));
          return false;
        }
        assignment.forEach((c, i) => applyPos(mine[i]!, c.cx, c.cy));
        return true;
      };
      if (exactReal()) return;
      for (let iter = 0; iter < 3; iter++) {
        const bad = mine.filter(r => { const c = contribReal(r, r.cx, r.cy); return c.label > 0 || c.obstacle > 0; });
        if (!bad.length) return;
        let progressed = false;
        for (const r of bad) {
          const cur = contribReal(r, r.cx, r.cy);
          if (cur.label === 0 && cur.obstacle === 0) continue;
          const solo = scanZeroReal(r, 1, 1);
          if (solo.length) { applyPos(r, solo[0]!.cx, solo[0]!.cy); progressed = true; continue; }
          const savedR = { cx: r.cx, cy: r.cy };
          let done = false;
          for (const q of mine) {
            if (q === r || done) continue;
            const savedQ = { cx: q.cx, cy: q.cy };
            farAway(r);
            const qCands = scanZeroReal(q, 1, 80);
            farAway(q);
            const rCands = scanZeroReal(r, 1, 80);
            for (const rc of rCands) {
              applyPos(r, rc.cx, rc.cy);
              for (const qc of qCands) {
                const c = contribReal(q, qc.cx, qc.cy);
                if (c.label === 0 && c.obstacle === 0) { applyPos(q, qc.cx, qc.cy); done = true; break; }
              }
              if (done) break;
            }
            if (!done) { applyPos(r, savedR.cx, savedR.cy); applyPos(q, savedQ.cx, savedQ.cy); }
          }
          if (done) { progressed = true; continue; }
          for (let qi = 0; qi < mine.length && !done; qi++) {
            const q = mine[qi]!;
            if (q === r) continue;
            for (let ki = qi + 1; ki < mine.length && !done; ki++) {
              const k = mine[ki]!;
              if (k === r) continue;
              const savedQ2 = { cx: q.cx, cy: q.cy };
              const savedK = { cx: k.cx, cy: k.cy };
              farAway(r); farAway(q); farAway(k);
              const rC3 = scanZeroReal(r, 2, 40);
              const qC3 = scanZeroReal(q, 2, 40);
              const kC3 = scanZeroReal(k, 2, 40);
              for (const rc of rC3) {
                applyPos(r, rc.cx, rc.cy);
                for (const qc of qC3) {
                  const cq = contribReal(q, qc.cx, qc.cy);
                  if (cq.label > 0 || cq.obstacle > 0) continue;
                  applyPos(q, qc.cx, qc.cy);
                  for (const kc of kC3) {
                    const ck = contribReal(k, kc.cx, kc.cy);
                    if (ck.label === 0 && ck.obstacle === 0) { applyPos(k, kc.cx, kc.cy); done = true; break; }
                  }
                  if (done) break;
                  farAway(q);
                }
                if (done) break;
              }
              if (!done) {
                applyPos(r, savedR.cx, savedR.cy);
                applyPos(q, savedQ2.cx, savedQ2.cy);
                applyPos(k, savedK.cx, savedK.cy);
              }
            }
          }
          if (done) progressed = true;
        }
        if (!progressed) break;
      }
    };
    polish();
    // 焼きなまし修復: 重なりが残る海域だけ、ラベル位置を整数格子で動かしながら
    // 「ラベル同士の重なり×3 + 障害物との重なり×2 + 既定位置からの距離×0.02」を下げる。
    // 最良状態を保持し、最後に磨きで既定位置へ寄せる。乱数は固定シードで決定的。
    // 全件の厳密探索: 障害物と重ならない候補位置を列挙し、置ける候補が最も少ない
    // ラベルから割り当てる。見つかれば重なりゼロが保証される。
    if (totalOverlap() > 0) {
      const gx0 = Math.ceil(rect.x), gy0 = Math.ceil(rect.y);
      const gx1 = Math.floor(rect.x + rect.w), gy1 = Math.floor(rect.y + rect.h);
      const idxById2 = new Map(mine.map((r, i) => [r.id, i]));
      const obsFlat2 = areaObstacles.map(o => ({
        x0: o.x, y0: o.y, x1: o.x + o.w, y1: o.y + o.h,
        owner: o.ownerId ? (idxById2.get(o.ownerId) ?? -1) : -1,
        // マーカーのアイコンは円として判定する (四角の角の隙間も候補に含める)
        ocx: o.x + o.w / 2, ocy: o.y + o.h / 2, orad: o.w / 2 - 1.5, isMarker: !!o.ownerId,
      }));
      // 判定の余白 (1px) を含めた大きさで探索する (実寸の矩形は +1 ずらして置く)
      const sizes2 = mine.map(r => ({ iw: Math.ceil(r.w) + 2, ih: Math.ceil(r.h) + 2 }));
      const defs2 = mine.map(r => { const it = itemById.get(r.id)!; return { cx: it.defCx, cy: it.defCy }; });
      interface Cand2 { x: number; y: number; moved: number }
      // 候補生成の高速化: 障害物の占有を累積和にし、セルで重なる位置だけ正確に判定する
      const GW = Math.max(1, gx1 - gx0), GH = Math.max(1, gy1 - gy0);
      const obsGrid = new Uint8Array(GW * GH);
      for (const o of obsFlat2) {
        const cx0 = Math.max(gx0, Math.floor(o.x0)), cy0 = Math.max(gy0, Math.floor(o.y0));
        const cx1 = Math.min(gx1, Math.ceil(o.x1)), cy1 = Math.min(gy1, Math.ceil(o.y1));
        for (let yy = cy0; yy < cy1; yy++) for (let xx = cx0; xx < cx1; xx++) obsGrid[(yy - gy0) * GW + (xx - gx0)] = 1;
      }
      const obsII = new Int32Array((GW + 1) * (GH + 1));
      for (let yy = 0; yy < GH; yy++) {
        let rowSum = 0;
        for (let xx = 0; xx < GW; xx++) {
          rowSum += obsGrid[yy * GW + xx]!;
          obsII[(yy + 1) * (GW + 1) + (xx + 1)] = obsII[yy * (GW + 1) + (xx + 1)]! + rowSum;
        }
      }
      const obsSum = (x: number, y: number, iw: number, ih: number): number => {
        const ax = x - gx0, ay = y - gy0, bx = ax + iw, by = ay + ih;
        return obsII[by * (GW + 1) + bx]! - obsII[ay * (GW + 1) + bx]! - obsII[by * (GW + 1) + ax]! + obsII[ay * (GW + 1) + ax]!;
      };
      const candLists = new Map<number, Cand2[]>();
      let feasible = true;
      for (let i = 0; i < mine.length; i++) {
        const { iw, ih } = sizes2[i]!;
        const list: Cand2[] = [];
        for (let y = gy0; y + ih <= gy1; y++) {
          for (let x = gx0; x + iw <= gx1; x++) {
            let oo = obsSum(x, y, iw, ih);
            if (oo > 0) {
              // セルの縁だけが掛かっている場合は正確な矩形判定で確かめる
              oo = 0;
              for (const o of obsFlat2) {
                if (o.owner === i) continue;
                if (o.isMarker) {
                  const rr = mine[i]!;
                  const dx = Math.max(x + 1 - o.ocx, 0, o.ocx - (x + 1 + rr.w));
                  const dy = Math.max(y + 1 - o.ocy, 0, o.ocy - (y + 1 + rr.h));
                  if (Math.hypot(dx, dy) < o.orad + 0.5) { oo = 1; break; }
                  continue;
                }
                const ox = Math.min(x + iw, o.x1) - Math.max(x, o.x0);
                if (ox <= 0) continue;
                const oy = Math.min(y + ih, o.y1) - Math.max(y, o.y0);
                if (oy > 0) { oo += ox * oy; break; }
              }
            }
            if (oo === 0) {
              const r = mine[i]!;
              list.push({ x, y, moved: Math.hypot(x + 1 + r.w / 2 - defs2[i]!.cx, y + 1 + r.h / 2 - defs2[i]!.cy) });
            }
          }
        }
        if (!list.length) { feasible = false; break; }
        list.sort((a, b) => a.moved - b.moved);
        candLists.set(i, list);
      }
      if (feasible) {
        const assignment = new Map<number, Cand2>();
        let nodes = 0;
        let nodeCap = 1500;
        let trials = 0;
        const dfs = (lists: Map<number, Cand2[]>): boolean => {
          if (assignment.size === mine.length) return true;
          if (++nodes > nodeCap) return false;
          let pick = -1;
          let pickList: Cand2[] | null = null;
          for (const [i, list] of lists) {
            if (!list.length) return false;
            if (!pickList || list.length < pickList.length) { pick = i; pickList = list; }
          }
          const ps = sizes2[pick]!;
          for (const c of pickList!) {
            if (++trials > 4000) return false;
            const next = new Map<number, Cand2[]>();
            let alive = true;
            for (const [i, list] of lists) {
              if (i === pick) continue;
              const s = sizes2[i]!;
              const filtered = list.filter(nc => {
                const ox = Math.min(nc.x + s.iw, c.x + ps.iw) - Math.max(nc.x, c.x);
                if (ox <= 0) return true;
                const oy = Math.min(nc.y + s.ih, c.y + ps.ih) - Math.max(nc.y, c.y);
                return oy <= 0;
              });
              if (!filtered.length) { alive = false; break; }
              next.set(i, filtered);
            }
            if (!alive) continue;
            assignment.set(pick, c);
            if (dfs(next)) return true;
            assignment.delete(pick);
            if (nodes > nodeCap) return false;
          }
          return false;
        };
        let solved = false;
        for (const radius of [110, 160, Infinity]) {
          const limited = new Map<number, Cand2[]>();
          let ok = true;
          for (const [i, list] of candLists) {
            const sub = (radius === Infinity ? list : list.filter(c => c.moved <= radius)).slice(0, 200);
            if (!sub.length) { ok = false; break; }
            limited.set(i, sub);
          }
          if (!ok) continue;
          nodes = 0; trials = 0;
          nodeCap = radius === Infinity ? 400 : 300;
          assignment.clear();
          if (dfs(limited)) { solved = true; break; }
        }
        if (solved) {
          mine.forEach((r, i) => {
            const c = assignment.get(i)!;
            r.x = c.x + 1; r.y = c.y + 1;
            r.cx = r.x + r.w / 2; r.cy = r.y + r.h / 2;
          });
          polish();
        }
      }
    }
    const gx0 = Math.ceil(rect.x), gy0 = Math.ceil(rect.y);
    const gx1 = Math.floor(rect.x + rect.w), gy1 = Math.floor(rect.y + rect.h);
    const idxById = new Map(mine.map((r, i) => [r.id, i]));
    const obsFlat = areaObstacles.map(o => ({
      x0: o.x, y0: o.y, x1: o.x + o.w, y1: o.y + o.h,
      owner: o.ownerId ? (idxById.get(o.ownerId) ?? -1) : -1,
    }));
    const sizes = mine.map(r => ({ iw: Math.ceil(r.w) + 2, ih: Math.ceil(r.h) + 2 }));
    const defs = mine.map(r => { const it = itemById.get(r.id)!; return { cx: it.defCx, cy: it.defCy }; });
    const overlapRect = (ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number): number => {
      const ox = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
      if (ox <= 0) return 0;
      const oy = Math.min(ay + ah, by + bh) - Math.max(ay, by);
      return oy > 0 ? ox * oy : 0;
    };
    let freeCands: Array<Array<{ x: number; y: number; moved: number }>> | null = null;
    for (let attempt = 0; attempt < 2 && totalOverlap() > 0; attempt++) {
      if (!freeCands) {
      // 障害物と重ならない位置をラベルごとに一度だけ列挙する (修復の候補として使い回す)
      freeCands = mine.map((r, i) => {
        const iw = sizes[i]!.iw, ih = sizes[i]!.ih;
        const list: Array<{ x: number; y: number; moved: number }> = [];
        for (let y = gy0; y + ih <= gy1; y++) {
          for (let x = gx0; x + iw <= gx1; x++) {
            let oo = 0;
            for (const o of obsFlat) {
              if (o.owner === i) continue;
              oo += overlapRect(x, y, iw, ih, o.x0, o.y0, o.x1 - o.x0, o.y1 - o.y0);
              if (oo > 0) break;
            }
            if (oo === 0) list.push({ x, y, moved: Math.hypot(x + 1 + r.w / 2 - defs[i]!.cx, y + 1 + r.h / 2 - defs[i]!.cy) });
          }
        }
        list.sort((a, b) => a.moved - b.moved);
        return list.slice(0, 600);
      });
      }
      const cands = freeCands;
      const pos = mine.map((r, i) => ({
        x: Math.max(gx0, Math.min(gx1 - sizes[i]!.iw, Math.round(r.x) - 1)),
        y: Math.max(gy0, Math.min(gy1 - sizes[i]!.ih, Math.round(r.y) - 1)),
      }));
      const scoreOf = (i: number, x: number, y: number): { lo: number; oo: number; moved: number } => {
        const iw = sizes[i]!.iw, ih = sizes[i]!.ih;
        const x1 = x + iw, y1 = y + ih;
        let lo = 0, oo = 0;
        for (let j = 0; j < mine.length; j++) {
          if (j === i) continue;
          const ox = Math.min(x1, pos[j]!.x + sizes[j]!.iw) - Math.max(x, pos[j]!.x);
          if (ox <= 0) continue;
          const oy = Math.min(y1, pos[j]!.y + sizes[j]!.ih) - Math.max(y, pos[j]!.y);
          if (oy > 0) lo += ox * oy;
        }
        for (const o of obsFlat) {
          if (o.owner === i) continue;
          const ox = Math.min(x1, o.x1) - Math.max(x, o.x0);
          if (ox <= 0) continue;
          const oy = Math.min(y1, o.y1) - Math.max(y, o.y0);
          if (oy > 0) oo += ox * oy;
        }
        const r = mine[i]!;
        return { lo, oo, moved: Math.hypot(x + 1 + r.w / 2 - defs[i]!.cx, y + 1 + r.h / 2 - defs[i]!.cy) };
      };
      const energyOf = (s: { lo: number; oo: number; moved: number }): number => s.lo * 3 + s.oo * 2 + s.moved * 0.02;
      const totalOf = (): { overlap: number; moved: number } => {
        let overlap = 0, moved = 0;
        for (let i = 0; i < mine.length; i++) {
          const s = scoreOf(i, pos[i]!.x, pos[i]!.y);
          overlap += s.lo + s.oo;
          moved += s.moved;
        }
        return { overlap, moved };
      };
      let seed = (0x9e3779b9 ^ (areaId * 2654435761) ^ (mine.length * 97) ^ (attempt * 0x85ebca6b)) >>> 0;
      const rand = (): number => {
        seed = (seed + 0x6d2b79f5) >>> 0;
        let t = seed;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      let best = totalOf();
      let bestPos = pos.map(p => ({ ...p }));
      const iters = 8000;
      let badCache: number[] = [];
      for (let iter = 0; iter < iters; iter++) {
        if (iter % 1000 === 0) {
          const t = totalOf();
          if (t.overlap < best.overlap || (t.overlap === best.overlap && t.moved < best.moved)) {
            best = t;
            bestPos = pos.map(p => ({ ...p }));
          }
          if (best.overlap === 0) break;
          badCache = mine.map((_, i) => i).filter(i => { const s = scoreOf(i, pos[i]!.x, pos[i]!.y); return s.lo > 0 || s.oo > 0; });
        }
        const i = (badCache.length && rand() < 0.75)
          ? badCache[Math.floor(rand() * badCache.length)]!
          : Math.floor(rand() * mine.length);
        const r = mine[i]!;
        const iw = sizes[i]!.iw, ih = sizes[i]!.ih;
        const old = scoreOf(i, pos[i]!.x, pos[i]!.y);
        const oldX = pos[i]!.x, oldY = pos[i]!.y;
        let nx: number, ny: number;
        const pick = rand();
        if (pick < 0.4) {
          nx = gx0 + Math.floor(rand() * Math.max(1, gx1 - iw - gx0 + 1));
          ny = gy0 + Math.floor(rand() * Math.max(1, gy1 - ih - gy0 + 1));
        } else if (pick < 0.7 && obsFlat.length) {
          const o = obsFlat[Math.floor(rand() * obsFlat.length)]!;
          const side = Math.floor(rand() * 4);
          if (side === 0) { nx = Math.floor(o.x0) - iw; ny = Math.floor(o.y0 + rand() * (o.y1 - o.y0)); }
          else if (side === 1) { nx = Math.ceil(o.x1); ny = Math.floor(o.y0 + rand() * (o.y1 - o.y0)); }
          else if (side === 2) { nx = Math.floor(o.x0 + rand() * (o.x1 - o.x0)); ny = Math.floor(o.y0) - ih; }
          else { nx = Math.floor(o.x0 + rand() * (o.x1 - o.x0)); ny = Math.ceil(o.y1); }
        } else {
          nx = oldX + Math.floor((rand() - 0.5) * 60);
          ny = oldY + Math.floor((rand() - 0.5) * 44);
        }
        nx = Math.max(gx0, Math.min(gx1 - iw, nx));
        ny = Math.max(gy0, Math.min(gy1 - ih, ny));
        if (nx === oldX && ny === oldY) continue;
        pos[i]!.x = nx; pos[i]!.y = ny;
        const delta = energyOf(scoreOf(i, nx, ny)) - energyOf(old);
        const temp = 30 * Math.pow(0.15 / 30, iter / iters);
        if (delta > 0 && rand() >= Math.exp(-delta / temp)) {
          pos[i]!.x = oldX; pos[i]!.y = oldY;
        }
      }
      const endT = totalOf();
      if (endT.overlap < best.overlap || (endT.overlap === best.overlap && endT.moved < best.moved)) {
        best = endT;
        bestPos = pos.map(p => ({ ...p }));
      }
      mine.forEach((r, i) => {
        pos[i]!.x = bestPos[i]!.x; pos[i]!.y = bestPos[i]!.y;
      });
      // 決定的な修復: 重なっているラベルを全位置走査で置き直し、だめなら相手と2件同時に置き直す
      const labelOverlapAt = (i: number, x: number, y: number): number => {
        const iw = sizes[i]!.iw, ih = sizes[i]!.ih;
        let lo = 0;
        for (let j = 0; j < mine.length; j++) {
          if (j === i) continue;
          lo += overlapRect(x, y, iw, ih, pos[j]!.x, pos[j]!.y, sizes[j]!.iw, sizes[j]!.ih);
        }
        return lo;
      };
      const scanAll = (i: number): { x: number; y: number; lo: number; oo: number; moved: number } => {
        for (const c of cands[i]!) {
          if (labelOverlapAt(i, c.x, c.y) === 0) return { x: c.x, y: c.y, lo: 0, oo: 0, moved: c.moved };
        }
        const iw = sizes[i]!.iw, ih = sizes[i]!.ih;
        let bestS = { x: pos[i]!.x, y: pos[i]!.y, lo: Infinity, oo: Infinity, moved: Infinity };
        for (let y = gy0; y + ih <= gy1; y += 2) {
          for (let x = gx0; x + iw <= gx1; x += 2) {
            const s = scoreOf(i, x, y);
            if (s.lo < bestS.lo || (s.lo === bestS.lo && (s.oo < bestS.oo || (s.oo === bestS.oo && s.moved < bestS.moved)))) {
              bestS = { x, y, ...s };
            }
          }
        }
        return bestS;
      };
      const zeroCands = (i: number, cap: number): Array<{ x: number; y: number; oo: number; moved: number }> => {
        const list: Array<{ x: number; y: number; oo: number; moved: number }> = [];
        for (const c of cands[i]!) {
          if (labelOverlapAt(i, c.x, c.y) === 0) list.push({ x: c.x, y: c.y, oo: 0, moved: c.moved });
          if (list.length >= cap) break;
        }
        return list;
      };
      for (let round = 0; round < 3; round++) {
        const badIdx = mine.map((_, i) => i).filter(i => { const s = scoreOf(i, pos[i]!.x, pos[i]!.y); return s.lo > 0 || s.oo > 0; });
        if (!badIdx.length) break;
        let improved = false;
        for (const i of badIdx) {
          const before = scoreOf(i, pos[i]!.x, pos[i]!.y);
          const bestS = scanAll(i);
          pos[i]!.x = bestS.x; pos[i]!.y = bestS.y;
          if (bestS.lo + bestS.oo < before.lo + before.oo) improved = true;
        }
        const stillBad = mine.map((_, i) => i).filter(i => { const s = scoreOf(i, pos[i]!.x, pos[i]!.y); return s.lo > 0 || s.oo > 0; });
        if (!stillBad.length) break;
        for (const i of stillBad) {
          const savedI = { ...pos[i]! };
          let done = false;
          const beforeTotal = totalOf().overlap;
          pos[i]!.x = -10000; // 一時的に外す (候補は相手ごとに再計算しない)
          const iCands = zeroCands(i, 40);
          for (let j = 0; j < mine.length && !done; j++) {
            if (j === i) continue;
            const savedJ = { ...pos[j]! };
            pos[j]!.x = -10000; // 両方を一時的に外す
            const jCands = zeroCands(j, 120);
            let combo: { ix: number; iy: number; jx: number; jy: number } | null = null;
            let comboScore = Infinity;
            for (const c of iCands) {
              pos[i]!.x = c.x; pos[i]!.y = c.y;
              for (const pc of jCands) {
                const s = scoreOf(j, pc.x, pc.y);
                const total = c.oo + s.lo + s.oo;
                if (total < comboScore) {
                  comboScore = total;
                  combo = { ix: c.x, iy: c.y, jx: pc.x, jy: pc.y };
                  if (total === 0) break;
                }
              }
              if (comboScore === 0) break;
            }
            if (combo) {
              pos[i]!.x = combo.ix; pos[i]!.y = combo.iy;
              pos[j]!.x = combo.jx; pos[j]!.y = combo.jy;
              if (totalOf().overlap < beforeTotal) { improved = true; done = true; }
              else { pos[i]!.x = savedI.x; pos[i]!.y = savedI.y; pos[j]!.x = savedJ.x; pos[j]!.y = savedJ.y; }
            } else {
              pos[i]!.x = savedI.x; pos[i]!.y = savedI.y;
              pos[j]!.x = savedJ.x; pos[j]!.y = savedJ.y;
            }
          }
          if (done) break;
        }
        // 3件同時の置き直し (2件で解消できないとき)
        const badNow = (): number[] => mine.map((_, t) => t).filter(t => { const s = scoreOf(t, pos[t]!.x, pos[t]!.y); return s.lo > 0 || s.oo > 0; });
        if (badNow().length) {
          for (const i of badNow()) {
            const partners = mine.map((_, k) => k).filter(k => k !== i
              && rectOverlapArea(pos[i]!.x - 30, pos[i]!.y - 30, sizes[i]!.iw + 60, sizes[i]!.ih + 60,
                { x: pos[k]!.x, y: pos[k]!.y, w: sizes[k]!.iw, h: sizes[k]!.ih }) > 0).slice(0, 5);
            let done3 = false;
            for (let a = 0; a < partners.length && !done3; a++) {
              for (let b = a + 1; b < partners.length && !done3; b++) {
                const j = partners[a]!, k = partners[b]!;
                const beforeTotal = totalOf().overlap;
                const saved = [i, j, k].map(t => ({ ...pos[t]! }));
                [i, j, k].forEach(t => { pos[t]!.x = -10000; });
                const iCands = zeroCands(i, 12).filter(c => c.oo === 0);
                const jCands = zeroCands(j, 80);
                const kCands = zeroCands(k, 80);
                let combo3: { ix: number; iy: number; jx: number; jy: number; kx: number; ky: number } | null = null;
                for (const c of iCands) {
                  pos[i]!.x = c.x; pos[i]!.y = c.y;
                  const pc = jCands.find(pc2 => { const s = scoreOf(j, pc2.x, pc2.y); return s.lo === 0 && s.oo === 0; });
                  if (!pc) continue;
                  pos[j]!.x = pc.x; pos[j]!.y = pc.y;
                  const kc = kCands.find(kc2 => { const s = scoreOf(k, kc2.x, kc2.y); return s.lo === 0 && s.oo === 0; });
                  if (kc) { combo3 = { ix: c.x, iy: c.y, jx: pc.x, jy: pc.y, kx: kc.x, ky: kc.y }; break; }
                  pos[j]!.x = -10000;
                }
                if (combo3) {
                  pos[i]!.x = combo3.ix; pos[i]!.y = combo3.iy;
                  pos[j]!.x = combo3.jx; pos[j]!.y = combo3.jy;
                  pos[k]!.x = combo3.kx; pos[k]!.y = combo3.ky;
                  if (totalOf().overlap < beforeTotal) { improved = true; done3 = true; }
                  else [i, j, k].forEach((t, n) => { pos[t]!.x = saved[n]!.x; pos[t]!.y = saved[n]!.y; });
                } else {
                  [i, j, k].forEach((t, n) => { pos[t]!.x = saved[n]!.x; pos[t]!.y = saved[n]!.y; });
                }
              }
            }
            if (done3) break;
          }
        }
        if (!improved) break;
      }
      // 部分集合の厳密探索: 重なっているラベルと、その場所を塞いでいるラベルだけを
      // 対象に、固定した他ラベルと障害物を避ける割り当てを探す
      {
        const badIdx = mine.map((_, i) => i).filter(i => { const s = scoreOf(i, pos[i]!.x, pos[i]!.y); return s.lo > 0 || s.oo > 0; });
        if (badIdx.length) {
          const subsetSet = new Set<number>(badIdx);
          mine.forEach((_, j) => {
            if (subsetSet.has(j)) return;
            const near = badIdx.some(i => overlapRect(pos[j]!.x, pos[j]!.y, sizes[j]!.iw, sizes[j]!.ih,
              pos[i]!.x - 24, pos[i]!.y - 24, sizes[i]!.iw + 48, sizes[i]!.ih + 48) > 0);
            if (near) subsetSet.add(j);
          });
          const subset = [...subsetSet].slice(0, 7);
          const inSubset = new Set(subset);
          interface Cand3 { x: number; y: number; moved: number }
          const candLists = new Map<number, Cand3[]>();
          let feasible = true;
          for (const i of subset) {
            const { iw, ih } = sizes[i]!;
            const list: Cand3[] = [];
            for (let y = gy0; y + ih <= gy1; y++) {
              for (let x = gx0; x + iw <= gx1; x++) {
                let bad = false;
                for (const o of obsFlat) {
                  if (o.owner === i) continue;
                  if (overlapRect(x, y, iw, ih, o.x0, o.y0, o.x1 - o.x0, o.y1 - o.y0) > 0) { bad = true; break; }
                }
                if (bad) continue;
                for (let j = 0; j < mine.length; j++) {
                  if (inSubset.has(j)) continue;
                  if (overlapRect(x, y, iw, ih, pos[j]!.x, pos[j]!.y, sizes[j]!.iw, sizes[j]!.ih) > 0) { bad = true; break; }
                }
                if (bad) continue;
                const r = mine[i]!;
                list.push({ x, y, moved: Math.hypot(x + 1 + r.w / 2 - defs[i]!.cx, y + 1 + r.h / 2 - defs[i]!.cy) });
              }
            }
            if (!list.length) { feasible = false; break; }
            list.sort((a, b) => a.moved - b.moved);
            candLists.set(i, list.slice(0, 150));
          }
          if (feasible) {
            const assignment = new Map<number, Cand3>();
            let nodes = 0;
            const NODE_CAP = 400;
            let trials3 = 0;
            const dfs = (lists: Map<number, Cand3[]>): boolean => {
              if (assignment.size === subset.length) return true;
              if (++nodes > NODE_CAP) return false;
              let pick = -1;
              let pickList: Cand3[] | null = null;
              for (const [i, list] of lists) {
                if (!list.length) return false;
                if (!pickList || list.length < pickList.length) { pick = i; pickList = list; }
              }
              const ps = sizes[pick]!;
              for (const c of pickList!) {
                if (++trials3 > 1500) return false;
                const next = new Map<number, Cand3[]>();
                let alive = true;
                for (const [i, list] of lists) {
                  if (i === pick) continue;
                  const s = sizes[i]!;
                  const filtered = list.filter(nc => overlapRect(nc.x, nc.y, s.iw, s.ih, c.x, c.y, ps.iw, ps.ih) === 0);
                  if (!filtered.length) { alive = false; break; }
                  next.set(i, filtered);
                }
                if (!alive) continue;
                assignment.set(pick, c);
                if (dfs(next)) return true;
                assignment.delete(pick);
                if (nodes > NODE_CAP) return false;
              }
              return false;
            };
            if (dfs(new Map(candLists))) {
              subset.forEach(i => {
                const c = assignment.get(i)!;
                pos[i]!.x = c.x; pos[i]!.y = c.y;
              });
            }
          }
        }
      }
      mine.forEach((r, i) => {
        r.x = pos[i]!.x + 1; r.y = pos[i]!.y + 1;
        r.cx = r.x + r.w / 2; r.cy = r.y + r.h / 2;
      });
      polish();
    }
    if (totalOverlap() > 0) { finalRepair(); polish(); }
    if (mine.some(r => { const c = contribReal(r, r.cx, r.cy); return c.label > 0 || c.obstacle > 0; })) realRepair();
    // 大きく逃げたラベルを、重なりゼロを保ったまま既定位置へ寄せ直す。
    // 優先度の高い島名から先に寄せ、邪魔になる低優先ラベルは逃がす (渦潮が逃げる形を保つ)
    const movedOf = (r: SailChartLabelPlacement): number => {
      const it = itemById.get(r.id)!;
      return Math.hypot(r.cx - it.defCx, r.cy - it.defCy);
    };
    // 寄せ直しはラベル同士1px以上の隙間とアイコン接近なしを保つ
    const hybridBad = (r: SailChartLabelPlacement): boolean =>
      contrib(r, r.cx, r.cy).label > 0 || contribReal(r, r.cx, r.cy).obstacle > 0;
    const scanZeroHybrid = (r: SailChartLabelPlacement, cap: number, maxMoved = Infinity): Array<{ cx: number; cy: number; moved: number }> => {
      const b = bounds(r);
      const item = itemById.get(r.id)!;
      const list: Array<{ cx: number; cy: number; moved: number }> = [];
      for (let gy = b.minCy; gy <= b.maxCy; gy += 1) {
        for (let gx = b.minCx; gx <= b.maxCx; gx += 1) {
          if (Math.hypot(gx - item.defCx, gy - item.defCy) >= maxMoved) continue;
          if (contrib(r, gx, gy).label === 0 && contribReal(r, gx, gy).obstacle === 0) {
            list.push({ cx: gx, cy: gy, moved: Math.hypot(gx - item.defCx, gy - item.defCy) });
          }
        }
      }
      list.sort((a, b2) => a.moved - b2.moved);
      return list.slice(0, cap);
    };
    if (!mine.some(hybridBad)
      && mine.some(r => itemById.get(r.id)!.kind !== 'whirlpool' && movedOf(r) > 20)) {
      const order = [...mine].sort((a, b) => itemById.get(a.id)!.priority - itemById.get(b.id)!.priority);
      for (let round = 0; round < 2; round++) {
        let changed = false;
        for (const r of order) {
          // 渦潮は逃げた位置のままにする (島名が元の位置に近く残る形を保つ)
          if (itemById.get(r.id)!.kind === 'whirlpool') continue;
          if (hybridBad(r)) continue;
          const curMoved = movedOf(r);
          if (curMoved <= 20) continue;
          const cands = scanZeroHybrid(r, 5, curMoved - 0.5);
          if (cands.length) {
            applyPos(r, cands[0]!.cx, cands[0]!.cy);
            changed = true;
            continue;
          }
          // 入れ替え寄せ: 近い位置を低優先ラベルが塞いでいる場合は相手を逃がす
          const myPri = itemById.get(r.id)!.priority;
          const item = itemById.get(r.id)!;
          const b = bounds(r);
          const near: Array<{ cx: number; cy: number; moved: number }> = [];
          for (let gy = b.minCy; gy <= b.maxCy; gy += 1) {
            for (let gx = b.minCx; gx <= b.maxCx; gx += 1) {
              if (Math.hypot(gx - item.defCx, gy - item.defCy) >= curMoved - 0.5) continue;
              if (contribReal(r, gx, gy).obstacle === 0) {
                near.push({ cx: gx, cy: gy, moved: Math.hypot(gx - item.defCx, gy - item.defCy) });
              }
            }
          }
          near.sort((a, b2) => a.moved - b2.moved);
          for (const cand of near.slice(0, 30)) {
            const blockers = mine.filter(o => o !== r
              && rectOverlapArea(cand.cx - r.w / 2 - 1, cand.cy - r.h / 2 - 1, r.w + 2, r.h + 2,
                { x: o.x - 1, y: o.y - 1, w: o.w + 2, h: o.h + 2 }) > 0);
            if (!blockers.length || blockers.some(o => itemById.get(o.id)!.priority <= myPri)) continue;
            const saved = mine.map(o => ({ cx: o.cx, cy: o.cy }));
            applyPos(r, cand.cx, cand.cy);
            let ok = true;
            for (const o of blockers) {
              const oc = scanZeroHybrid(o, 1);
              if (!oc.length) { ok = false; break; }
              applyPos(o, oc[0]!.cx, oc[0]!.cy);
            }
            if (ok && !mine.some(hybridBad)) {
              changed = true;
              break;
            }
            mine.forEach((o, j) => applyPos(o, saved[j]!.cx, saved[j]!.cy));
          }
        }
        if (!changed) break;
      }
    }
    mine.forEach(r => {
      const item = itemById.get(r.id)!;
      r.leader = Math.hypot(r.cx - item.defCx, r.cy - item.defCy) > 12;
    });
  });
  return result;
}

/** ラベルが避けるべき障害物 (マーカーのアイコン・羅針盤・北表示・未開案内) を作る */
function sailChartLabelObstacles(
  markers: SailChartMarker[],
  panels: SailChartPanel[],
  cssW: number, cssH: number,
  revealed: (areaId: number) => boolean
): SailChartRect[] {
  const obstacles: Array<SailChartRect & { ownerId?: string }> = [];
  markers.forEach(m => {
    // 障害物はアイコンの円に少し余白を足した大きさ。ラベルの矩形の角が
    // アイコンの円に入り込んで読み取りにくくならないよう、縁の外側まで避ける
    const pad = 1.5;
    obstacles.push({
      x: m.x - m.r - pad, y: m.y - m.r - pad, w: (m.r + pad) * 2, h: (m.r + pad) * 2,
      ownerId: `${m.kind}:${m.areaId}:${m.stageNo}:${m.toAreaId}:${Math.round(m.x)},${Math.round(m.y)}`,
    });
  });
  // 羅針盤 (右下) と「北」表示
  obstacles.push({ x: cssW - 30 - 19, y: cssH - 30 - 19 - 14, w: 38, h: 52 });
  obstacles.push({ x: cssW - 52, y: cssH - 22, w: 42, h: 14 });
  // 未開海域の案内文 (パネル下部中央)
  panels.forEach(panel => {
    if (revealed(panel.areaId)) return;
    const rect = sailChartMapRect(panel);
    obstacles.push({ x: rect.x + 4, y: rect.y + rect.h - 22, w: rect.w - 8, h: 20 });
  });
  return obstacles;
}

/* ---------------------------------------------------------
   船の停泊港と港への直接移動 (2026/12/07 追加)
   実機フィードバック「船の移動元がずっと初期の島からで、遠い海域への
   移動が毎回大変」への対応。船は最後に上陸した港に留まり、出航は
   その港から始まる。発見済みの港へは海図から直接移動できる。
   未発見の港と未解放海域の港へは直接移動できない (初回到達は船での
   発見が主役、という既存方針を守る)。
--------------------------------------------------------- */
/** 船が停泊している港のステージ番号 (0 = 拠点の島の港)。セーブに残す */
let sailShipDockStageNo = 0;

/** セーブの shipDock を検証する。港でない値・欠落は拠点の島 (0) に戻す */
function sailNormalizeShipDock(value: any, portNos: number[]): number {
  const no = Math.floor(Number(value));
  if (!Number.isFinite(no) || no <= 0) return 0;
  return portNos.includes(no) ? no : 0;
}

/**
 * その港へ直接移動できるか。拠点の島 (0) は常に対象。
 * 港は「発見済み」かつ「所属海域が開いている」ときだけ対象になる。
 */
function sailCanFastTravelTo(
  stageNo: number,
  visited: Set<number>,
  isOpen: (areaId: number) => boolean,
  ports: SailPortDef[],
  isUnlocked?: (stageNo: number) => boolean
): boolean {
  if (stageNo === 0) return true;
  const port = ports.find(p => p.stageNo === stageNo);
  if (!port) return false;
  // 2026/12/13 変更(ユーザー要望): ワープの条件はそのステージをクリア済みのみ。
  // 解放済みでも未クリアの島へはワープできない (船で航行して行く)。
  if (isUnlocked) return isUnlocked(stageNo);
  return visited.has(stageNo) && isOpen(port.areaId);
}

/** 港に着いたときの船の位置と向き (桟橋の先・船首は沖向き) */
function sailPortArrival(port: SailPortDef): { x: number; z: number; heading: number } {
  const dock = sailDockPoint(port);
  return { x: dock.x, z: dock.z, heading: Math.atan2(dock.x - port.x, dock.z - port.z) };
}

/** 船が今いる港のワールド位置と海域 (航行していないときの船の居場所) */
function sailShipDockPoint(): { areaId: number; x: number; z: number } {
  const port = sailPortByStage(sailShipDockStageNo);
  if (!port) return { areaId: 1, x: SAIL_HOME_DOCK.x, z: SAIL_HOME_DOCK.z };
  const dock = sailDockPoint(port);
  return { areaId: port.areaId, x: dock.x, z: dock.z };
}

/** 船の停泊港として使えるか (港が実在し、発見済みで、海域が開いている) */
function sailIsShipDockUsable(stageNo: number): boolean {
  if (stageNo === 0) return true;
  const port = sailPortByStage(stageNo);
  if (!port) return false;
  return isSailPortVisited(stageNo) && sailIsAreaOpen(sailAreaById(port.areaId));
}

/**
 * 出航する港を決める (2026/12/10 実機指摘: ステージ選択で選んだ島の港から
 * 出航できず、拠点の島から始まってしまっていた)。
 * 希望の港 (ステージ選択で選んだステージ等) が停泊港として使えるならそこ、
 * 使えない (港でない・未発見・海域が閉じている) なら今の停泊港、
 * それも使えなければ拠点の島 (0)。希望が無いときは停泊港から。
 * 出航の実行と「船で出航する」ボタンの表示の両方がこの判定を使うので、
 * 表示と実際の出航港がずれない。
 */
function sailPickDepartureStageNo(
  requestedStageNo: number | undefined,
  dockStageNo: number,
  isUsable: (stageNo: number) => boolean
): number {
  if (requestedStageNo !== undefined && isUsable(requestedStageNo)) return requestedStageNo;
  return isUsable(dockStageNo) ? dockStageNo : 0;
}

/* ---------------------------------------------------------
   セーブ (任意項目 sailing)。「航行中」の状態は保存しない。
--------------------------------------------------------- */
function getSailingSaveState(): { visitedPorts: number[]; announcedAreas: number[]; announcedReveals: number[]; revealedAreas: number[]; shipDock: number; departedOnce: boolean; shipParts?: any; hullHp?: number } {
  // クリア済みの島は保存にも発見済みとして残す (判定は isSailPortVisited 側でも
  // 進行記録を見るが、記録自体をそろえておくと次回以降の表示が安定する)
  backfillSailVisitedPorts();
  const state: { visitedPorts: number[]; announcedAreas: number[]; announcedReveals: number[]; revealedAreas: number[]; shipDock: number; departedOnce: boolean; shipParts?: any; hullHp?: number } = {
    visitedPorts: Array.from(sailVisitedPorts).sort((a, b) => a - b),
    // 2026/12/10 追加: 海図で開けた海域 (段階開示)。読み込み時に他記録から補完する
    revealedAreas: Array.from(sailRevealedAreas).sort((a, b) => a - b),
    // 2026/12/07 追加: 海域解放のお知らせを出した海域 (二重に出さないため)
    announcedAreas: Array.from(sailAnnouncedAreas).sort((a, b) => a - b),
    // 2026/12/07 追加: ステージ解放の演出を出し終えたステージ (二重に出さないため)
    announcedReveals: Array.from(sailAnnouncedStageReveals).sort((a, b) => a - b),
    // 2026/12/07 追加: 船の停泊港 (0 = 拠点の島)。出航はこの港から始まる
    shipDock: sailShipDockStageNo,
    // 2026/12/09 追加: 一度でも出航したか (初回出航の案内を二度と出さないため)
    departedOnce: sailDepartedOnce,
    // 2026/12/08 追加: 船体の傷み具合
    hullHp: sailHullHp,
  };
  // 2026/12/06 追加(Phase 4): 船パーツの所持・装着も sailing の任意項目に含める
  if (typeof (window as any).getShipPartsSaveState === 'function') {
    state.shipParts = (window as any).getShipPartsSaveState();
  }
  return state;
}

function restoreSailingSaveState(state: any): void {
  sailVisitedPorts = new Set();
  if (state && Array.isArray(state.visitedPorts)) {
    state.visitedPorts.forEach((n: any) => {
      const no = Math.floor(Number(n));
      if (SAIL_PORT_NOS.includes(no)) sailVisitedPorts.add(no);
    });
  }
  // 2026/12/09 追加: 初回出航の案内の要否。項目が無い旧セーブは、
  // 船でしか付けられない発見記録 (クリア記録から導けない港) か
  // 停泊港の移動があれば「出航済み」として扱い、案内を遡って出さない。
  // 出航しても何も発見せず拠点へ戻った旧セーブだけは区別できないため、
  // その場合だけ案内が一度出る (出航すれば二度と出ない)。
  sailDepartedOnce = !!(state && state.departedOnce === true)
    || [...sailVisitedPorts].some(no => !sailPortVisitedByProgress(no))
    || !!(state && typeof state.shipDock === 'number' && Math.floor(state.shipDock) !== 0);
  backfillSailVisitedPorts();
  // 2026/12/07 追加: 海域解放のお知らせ済み海域の復元。
  // 項目が無い旧セーブは「今開いている海域はお知らせ済み」として埋め、
  // 昔開いた海域のお知らせが遡って出ないようにする (ステージ解放状況は
  // save.ts 側で先に復元済みなので、ここで判定できる)。
  sailAnnouncedAreas = new Set([1]);
  if (state && Array.isArray(state.announcedAreas)) {
    state.announcedAreas.forEach((n: any) => {
      const id = Math.floor(Number(n));
      if (SAIL_AREAS.some(a => a.id === id)) sailAnnouncedAreas.add(id);
    });
  } else {
    SAIL_AREAS.forEach(area => {
      if (sailIsAreaOpen(area)) sailAnnouncedAreas.add(area.id);
    });
  }
  // 2026/12/07 追加: ステージ解放の演出を出し終えたステージの復元。
  // 項目が無い旧セーブは「今解放済みのステージは出し終えた」として埋め、
  // 昔解放された島の演出が遡って連続で出ないようにする。
  sailAnnouncedStageReveals = new Set();
  if (state && Array.isArray(state.announcedReveals)) {
    state.announcedReveals.forEach((n: any) => {
      const no = Math.floor(Number(n));
      if (no >= 2 && no <= 17) sailAnnouncedStageReveals.add(no);
    });
  } else {
    const stages: any[] = (typeof STAGES !== 'undefined' && STAGES) ? STAGES : [];
    stages.forEach((s: any) => {
      if (s.no >= 2 && s.unlocked) sailAnnouncedStageReveals.add(s.no);
    });
  }
  sailEnsureAreaNoticeWatcher();
  // 2026/12/10 追加: 海図で開けた海域の復元。項目が無い旧セーブは発見済み港・
  // 解放お知らせ済み・入った記録 (areaSeen) から補完し、到達済みの海域が
  // 開けた状態で始まる。復元時点の開け具合は「表示済み」としてめくる演出の
  // 対象から外す (昔開けた海域の演出が遡って出ないように)。
  {
    const flags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
      : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
    const seenAreaIds = SAIL_AREAS.filter(a => !!flags['areaSeen_' + a.id]).map(a => a.id);
    sailRevealedAreas = sailCompleteRevealedAreas(
      state ? state.revealedAreas : undefined,
      sailVisitedPorts, sailAnnouncedAreas, seenAreaIds,
      SAIL_PORTS, SAIL_AREAS.map(a => a.id)
    );
    sailChartShownRevealed = new Set(sailRevealedAreas);
  }
  // 2026/12/07 追加: 船の停泊港の復元。項目が無い旧セーブは拠点の島 (0)。
  // 発見記録や海域の開閉と食い違う値 (手編集セーブ等) も拠点の島へ戻す。
  sailShipDockStageNo = sailNormalizeShipDock(state ? state.shipDock : undefined, SAIL_PORT_NOS);
  sailHullHp = (state && typeof state.hullHp === 'number')
    ? Math.max(1, Math.min(SAIL_HULL_MAX, Math.round(state.hullHp))) : SAIL_HULL_MAX;
  if (!sailIsShipDockUsable(sailShipDockStageNo)) sailShipDockStageNo = 0;
  // 2026/12/06 追加(Phase 4): 船パーツの復元 (項目が無い旧セーブは素の船になる)
  if (typeof (window as any).restoreShipPartsSaveState === 'function') {
    (window as any).restoreShipPartsSaveState(state ? state.shipParts : undefined);
  }
}

/**
 * 既存プレイヤーの救済 (旧セーブ互換): この機能より前に到達していた島は
 * 「行ったことがある」ので発見済みとして扱う。判定は進行の記録から導く:
 * メインの島はクリア記録、海に置いた全ステージが対象。
 */
function backfillSailVisitedPorts(): void {
  SAIL_PORTS.forEach(port => {
    if (sailPortVisitedByProgress(port.stageNo)) {
      sailVisitedPorts.add(port.stageNo);
    }
  });
}

/* ---------------------------------------------------------
   海の見た目 (遠景の島・岩礁・水面・ゲート・渦潮・魚影・漂流物)。
   初回の出航時に海域ごとに一度だけ作る。遠景モデルは記号的な
   低ポリで、影は落とさない (描画負荷と影カメラの範囲外対策)。
   表示は現在の海域のグループだけに絞る。
--------------------------------------------------------- */
function sailMat(color: number): any {
  return new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.95 });
}

function sailGlowMat(color: number): any {
  return new THREE.MeshBasicMaterial({ color });
}

/**
 * 島名看板の配置 (島ローカル座標)。
 * 2026/12/10 変更(実機指摘: 接岸すると看板が視界いっぱいに広がる):
 * 桟橋の正面ではなく横へずらし、接岸時の視界中央を塞がないようにした。
 * 高さと大きさは従来どおり (結晶より上に読める位置を維持)。
 */
function sailSignPlacement(port: SailPortDef): { x: number; z: number; rotY: number; lateral: number } {
  const area = sailAreaById(port.areaId);
  const dx = area.cx - port.x, dz = area.cz - port.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len, uz = dz / len;
  const sideX = -uz, sideZ = ux;
  const lateral = 4.6;
  const radial = port.landRadius - 0.3;
  return {
    x: ux * radial + sideX * lateral,
    z: uz * radial + sideZ * lateral,
    rotY: Math.atan2(ux, uz),
    lateral,
  };
}

/** 島名看板の柱 (看板を地形より高く立てて読みやすくする。2026/12/10 実機指摘) */
function sailAddSignPosts(g: any, x: number, z: number, rotY: number): void {
  const postMat = sailMat(0x5a4230);
  [-2.2, 2.2].forEach((side) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 3.4, 6), postMat);
    post.position.set(x + Math.cos(rotY) * side, 1.7, z - Math.sin(rotY) * side);
    post.userData.sailSignPost = true;
    g.add(post);
  });
}

function buildSailIslandBase(port: SailPortDef): any {
  const g = new THREE.Group();
  const sand = new THREE.Mesh(new THREE.CircleGeometry(port.landRadius + 1.6, 24), sailMat(port.sandColor));
  sand.rotation.x = -Math.PI / 2;
  sand.position.y = 0.02;
  sand.userData.sailBasePart = 'sand';
  sand.userData.sailOrigColor = port.sandColor;
  g.add(sand);
  const grass = new THREE.Mesh(new THREE.CircleGeometry(port.landRadius, 24), sailMat(port.landColor));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = 0.07;
  grass.userData.sailBasePart = 'grass';
  grass.userData.sailOrigColor = port.landColor;
  g.add(grass);
  // 桟橋 (島から海域の中心のほうへ伸ばす板)。座標はすべて島ローカル:
  // 島→海域中心の単位ベクトル u の向きが「中心のほう」。
  const area = sailAreaById(port.areaId);
  const dx = area.cx - port.x, dz = area.cz - port.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len, uz = dz / len;
  const dockLocal = { x: ux * (port.landRadius + 2.5), z: uz * (port.landRadius + 2.5) };
  const pier = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, Math.hypot(dockLocal.x, dockLocal.z) + 1.5), sailMat(0x9a6a3a));
  pier.position.set(dockLocal.x / 2, 0.12, dockLocal.z / 2);
  pier.rotation.y = Math.atan2(dockLocal.x, dockLocal.z);
  g.add(pier);
  // 島名の看板 (桟橋の横に立て、海域の中心のほうを向ける)
  // 2026/12/10 修正(実機指摘): 看板が低く島の地形と重なって読みにくかった。
  // 柱つきで高く立てて地形より上に読める位置へ置く。
  // 同日再修正: 文字が小さく、手前の結晶に隠れて読めなかったため、看板を
  // 大きく (scale 5.6)・高く (y3.3、上端約4.6) した。文字自体の
  // 高解像度化は buildSignboard 側。
  // 同日再々修正: 桟橋の正面だと接岸時に視界いっぱいに広がるため、
  // 配置は sailSignPlacement で桟橋軸から横へずらす。
  if (typeof buildSignboard === 'function') {
    const sign = buildSignboard(port.name, '#fff8ec');
    sign.userData.sailSignStageNo = port.stageNo;
    sign.scale.setScalar(5.6);
    // 2026/12/10 変更(実機指摘): 桟橋の正面から横へずらし、接岸時の視界を塞がない
    const place = sailSignPlacement(port);
    sign.position.set(place.x, 3.3, place.z);
    sign.rotation.y = place.rotY;
    g.add(sign);
    sailAddSignPosts(g, sign.position.x, sign.position.z, sign.rotation.y);
  }
  return g;
}

/** 飾りの小物ヘルパー (島ローカル座標で置く) */
function sailTree(g: any, x: number, z: number, trunkColor: number, leafColor: number, s = 1): void {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * s, 0.16 * s, 1.1 * s, 6), sailMat(trunkColor));
  trunk.position.set(x, 0.55 * s, z);
  g.add(trunk);
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.85 * s, 8, 6), sailMat(leafColor));
  leaf.position.set(x, 1.35 * s, z);
  g.add(leaf);
}

function sailRockAt(g: any, x: number, z: number, s: number, color = 0x8a8f98): void {
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), sailMat(color));
  rock.position.set(x, s * 0.3, z);
  rock.scale.setScalar(s);
  rock.rotation.set(x * 1.3, z * 2.1, x * 0.7);
  g.add(rock);
}

function sailLamp(g: any, x: number, z: number, color = 0xffc46b): void {
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.5, 6), sailMat(0x5a4632));
  post.position.set(x, 0.75, z);
  g.add(post);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), sailGlowMat(color));
  lamp.position.set(x, 1.6, z);
  g.add(lamp);
}

function sailCrystal(g: any, x: number, z: number, s: number, color: number): void {
  const c = new THREE.Mesh(new THREE.OctahedronGeometry(s, 0), sailMat(color));
  c.position.set(x, s * 0.9, z);
  c.rotation.y = x + z;
  g.add(c);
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

function decorateSailFruitIsland(g: any): void {
  // フルーツパーラーのしま: 色とりどりの果実の木とガラスのドーム
  const fruitColors = [0xe33e4e, 0xff9d2e, 0xffe066, 0x9ede55, 0xd96fd0];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.5;
    sailTree(g, Math.cos(a) * 4.4, Math.sin(a) * 4.4, 0x8a5a2b, 0x4e9a3d, 1.15);
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), sailMat(fruitColors[i % fruitColors.length]));
    fruit.position.set(Math.cos(a) * 4.4 + 0.5, 1.5, Math.sin(a) * 4.4 + 0.3);
    g.add(fruit);
  }
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xbfe8ff, flatShading: true, roughness: 0.2, transparent: true, opacity: 0.55 })
  );
  dome.position.y = 0.1;
  g.add(dome);
}

function decorateSailCrabIsland(g: any): void {
  // カニ軍団のしま: 砂の砦と錨と、カニのハサミ岩
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.4, 1.0, 8, 1, true), sailMat(0xd9c08a));
  wall.position.y = 0.55;
  g.add(wall);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 2.6, 8), sailMat(0xc9ae76));
  tower.position.set(0, 1.3, 0);
  g.add(tower);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.3, 0.9, 8), sailMat(0xb0503c));
  roof.position.set(0, 3.05, 0);
  g.add(roof);
  [-3.9, 3.9].forEach(x => {
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.8, 6), sailMat(0xc4452e));
    claw.position.set(x, 0.8, 2.6);
    claw.rotation.z = x < 0 ? 0.5 : -0.5;
    g.add(claw);
  });
  const anchorMat = sailMat(0x5a6068);
  const anchorBar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.0, 0.18), anchorMat);
  anchorBar.position.set(3.4, 0.9, -3.2);
  anchorBar.rotation.z = 0.35;
  g.add(anchorBar);
  const anchorCross = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 0.16), anchorMat);
  anchorCross.position.set(3.15, 1.55, -3.2);
  anchorCross.rotation.z = 0.35;
  g.add(anchorCross);
}

function decorateSailSpiritIsland(g: any): void {
  // 海の精霊の修行の場: 水晶と浮かぶ光と珊瑚
  sailCrystal(g, -2.6, -1.8, 1.15, 0x9fd8ff);
  sailCrystal(g, 2.4, -2.4, 0.85, 0xc4ecff);
  sailCrystal(g, 0.4, 2.8, 0.7, 0x7fc4ff);
  sailCrystal(g, -3.4, 2.2, 0.55, 0xd8f4ff);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.8;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), sailGlowMat(0xbfefff));
    orb.position.set(Math.cos(a) * 3.6, 2.0 + (i % 2) * 0.5, Math.sin(a) * 3.6);
    g.add(orb);
  }
  [-4.2, 4.4].forEach(x => {
    const coral = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.6, 5), sailMat(0xff8fa8));
    coral.position.set(x, 0.7, 3.4);
    g.add(coral);
  });
}

function decorateSailHarborIsland(g: any): void {
  // 魚介のしま: 港の木箱・樽と小さな灯台
  [[-3.6, 2.4], [-2.7, 2.4], [-3.15, 3.3], [3.8, 3.0], [4.5, 3.0]].forEach(([x, z]) => {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.85), sailMat(0xb5854a));
    crate.position.set(x, 0.5, z);
    g.add(crate);
  });
  [[-4.4, -1.5], [2.9, -3.6]].forEach(([x, z]) => {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.95, 8), sailMat(0x9a6a3a));
    barrel.position.set(x, 0.5, z);
    g.add(barrel);
  });
  const lightBase = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 3.2, 8), sailMat(0xf2ede2));
  lightBase.position.set(0.5, 1.6, -1.2);
  g.add(lightBase);
  const lightStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.78, 0.7, 8), sailMat(0xd43a2a));
  lightStripe.position.set(0.5, 2.1, -1.2);
  g.add(lightStripe);
  const lightTop = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), sailGlowMat(0xffe9a8));
  lightTop.position.set(0.5, 3.5, -1.2);
  g.add(lightTop);
}

function decorateSailGrillIsland(g: any): void {
  // 焼肉のしま: 黒い岩と鉄板グリルと煙突のけむり
  sailRockAt(g, -3.8, -2.6, 1.3, 0x4a4038);
  sailRockAt(g, 4.2, 1.8, 1.0, 0x4a4038);
  sailRockAt(g, -2.2, 4.0, 0.8, 0x55483c);
  const grill = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 1.8), sailMat(0x2e2a26));
  grill.position.set(0.4, 0.45, -0.6);
  g.add(grill);
  const coals = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 1.4), sailGlowMat(0xff5a26));
  coals.position.set(0.4, 0.86, -0.6);
  g.add(coals);
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 2.6, 7), sailMat(0x6e6258));
  chimney.position.set(-1.8, 1.3, -2.2);
  g.add(chimney);
  for (let i = 0; i < 3; i++) {
    const smoke = new THREE.Mesh(new THREE.SphereGeometry(0.5 + i * 0.22, 7, 6),
      new THREE.MeshStandardMaterial({ color: 0xcfd4d8, flatShading: true, transparent: true, opacity: 0.55 }));
    smoke.position.set(-1.8 + i * 0.35, 2.9 + i * 0.75, -2.2);
    g.add(smoke);
  }
}

function decorateSailBakeryIsland(g: any): void {
  // パン屋さんの島: 大きな窯とパンと小麦
  const oven = new THREE.Mesh(new THREE.SphereGeometry(1.9, 10, 8), sailMat(0xb0764a));
  oven.scale.set(1, 0.78, 1);
  oven.position.set(-0.8, 0.6, -1.4);
  g.add(oven);
  const ovenMouth = new THREE.Mesh(new THREE.CircleGeometry(0.62, 10), sailGlowMat(0xff8a3c));
  ovenMouth.position.set(-0.8, 0.75, 0.48);
  g.add(ovenMouth);
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.6, 7), sailMat(0x9a6a4a));
  chimney.position.set(-0.8, 2.2, -1.4);
  g.add(chimney);
  [[2.6, 1.8], [3.5, 2.3], [2.9, 0.8]].forEach(([x, z]) => {
    const loaf = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), sailMat(0xd9a860));
    loaf.scale.set(1.35, 0.7, 0.8);
    loaf.position.set(x, 0.42, z);
    g.add(loaf);
  });
  for (let i = 0; i < 5; i++) {
    const wheat = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.5, 5), sailMat(0xe8c95c));
    const a = (i / 5) * Math.PI * 2 + 0.3;
    wheat.position.set(Math.cos(a) * 4.8, 0.8, Math.sin(a) * 4.8);
    g.add(wheat);
  }
}

function decorateSailForestIsland(g: any): void {
  // 不気味な森: 暗い大樹と光るキノコ
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.6;
    sailTree(g, Math.cos(a) * 4.2, Math.sin(a) * 4.2, 0x3a2e22, 0x2c5230, 1.5);
  }
  sailTree(g, 0, -0.5, 0x3a2e22, 0x24403a, 1.9);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 1.2;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), sailGlowMat(0x7fe8d8));
    cap.position.set(Math.cos(a) * 2.6, 0.32, Math.sin(a) * 2.6);
    g.add(cap);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.34, 6), sailMat(0xd8e2d0));
    stem.position.set(Math.cos(a) * 2.6, 0.17, Math.sin(a) * 2.6);
    g.add(stem);
  }
}

function decorateSailMemoryIsland(g: any): void {
  // 桜餅の記憶: 紫の丘と焼きいもと記憶の灯
  const mound = new THREE.Mesh(new THREE.SphereGeometry(3.2, 12, 9), sailMat(0x9a76a8));
  mound.scale.set(1, 0.45, 1);
  mound.position.y = 0.1;
  g.add(mound);
  [[-3.4, 2.2], [3.6, 1.6], [1.8, -3.8]].forEach(([x, z]) => {
    const potato = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), sailMat(0x7a4a6e));
    potato.scale.set(1.3, 0.75, 0.85);
    potato.position.set(x, 0.4, z);
    g.add(potato);
  });
  sailLamp(g, -2.4, -2.8, 0xffd9a8);
  sailLamp(g, 3.0, -2.2, 0xffd9a8);
  sailLamp(g, 0.2, 3.6, 0xffd9a8);
}

function decorateSailSnowIsland(g: any): void {
  // ひえひえの雪国: 雪の丘と氷の結晶
  const mound = new THREE.Mesh(new THREE.SphereGeometry(3.3, 12, 9), sailMat(0xffffff));
  mound.scale.set(1, 0.4, 1);
  mound.position.y = 0.08;
  g.add(mound);
  sailCrystal(g, -2.8, -2.0, 1.1, 0xbfe4ff);
  sailCrystal(g, 2.6, -2.6, 0.85, 0xd8f2ff);
  sailCrystal(g, 3.4, 2.4, 0.65, 0xa8d8ff);
  sailCrystal(g, -3.6, 2.6, 0.6, 0xe2f4ff);
  sailTree(g, -1.2, 3.4, 0x6a5138, 0xeef6ff, 1.1);
  sailTree(g, 1.6, 3.8, 0x6a5138, 0xeef6ff, 0.9);
}

function decorateSailDesertIsland(g: any): void {
  // ほしがきの砂漠: 砂丘と干し柿の木とのれん
  const dune = new THREE.Mesh(new THREE.SphereGeometry(3.4, 12, 9), sailMat(0xecd096));
  dune.scale.set(1, 0.35, 1);
  dune.position.y = 0.08;
  g.add(dune);
  sailRockAt(g, -4.0, -2.4, 0.9, 0xc9a86a);
  sailRockAt(g, 4.4, 2.8, 0.7, 0xc9a86a);
  [-0.7, 0.7].forEach(dx => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.3, 6), sailMat(0x8a6a42));
    post.position.set(dx, 1.15, -2.6);
    g.add(post);
  });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.14, 0.14), sailMat(0x8a6a42));
  bar.position.set(0, 2.25, -2.6);
  g.add(bar);
  for (let i = 0; i < 4; i++) {
    const persimmon = new THREE.Mesh(new THREE.SphereGeometry(0.17, 7, 6), sailMat(0xe87f2e));
    persimmon.position.set(-0.66 + i * 0.44, 1.85, -2.6);
    g.add(persimmon);
  }
  sailTree(g, 3.2, -3.4, 0x8a6a42, 0xd8b25c, 1.0);
}

function decorateSailDragonIsland(g: any): void {
  // 龍のひげ飴の谷: 金色のあめ細工の柱と赤い灯と龍の岩
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const x = Math.cos(a) * 3.4, z = Math.sin(a) * 3.4;
    for (let j = 0; j < 3; j++) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.85 - j * 0.16, 0.85, 0.85 - j * 0.16), sailMat(0xe8b84e));
      seg.position.set(x, 0.5 + j * 0.82, z);
      seg.rotation.y = j * 0.5 + i;
      g.add(seg);
    }
  }
  sailLamp(g, -3.0, -3.0, 0xff7a5c);
  sailLamp(g, 3.2, 3.0, 0xff7a5c);
  const dragonRock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 0), sailMat(0x8a7a68));
  dragonRock.scale.set(1.7, 0.8, 0.8);
  dragonRock.position.set(0.4, 0.5, 3.6);
  g.add(dragonRock);
}

function decorateSailHiddenIsland(g: any): void {
  // ？？？: 黒い岩と、わずかな灯火だけの島
  sailRockAt(g, -3.4, -2.2, 1.4, 0x2e3238);
  sailRockAt(g, 3.8, 1.6, 1.1, 0x2e3238);
  sailRockAt(g, 0.5, -4.2, 0.9, 0x363b42);
  sailLamp(g, -2.2, 2.6, 0xffc46b);
  sailLamp(g, 2.6, -2.4, 0xffc46b);
  sailLamp(g, 0.2, 0.4, 0xffe2a8);
}

/** ステージ9 (海底城): 海面に突き出た尖塔だけを見せる専用の姿 */
function buildSailSpireIsland(port: SailPortDef): any {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CircleGeometry(port.landRadius + 1.2, 20), sailMat(0x3c4654));
  base.rotation.x = -Math.PI / 2;
  base.position.y = 0.03;
  g.add(base);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.4, 13.5, 10), sailMat(0x5c6a7a));
  tower.position.y = 6.2;
  g.add(tower);
  const towerTop = new THREE.Mesh(new THREE.ConeGeometry(2.7, 2.9, 10), sailMat(0x37424f));
  towerTop.position.y = 14.4;
  g.add(towerTop);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 9, 7), sailGlowMat(0xff5a4a));
  lamp.position.y = 12.2;
  g.add(lamp);
  // 脇塔2本と旗 (2026/12/08 追加: 遠くから城と分かるように)
  [[-4.6, 1.8], [4.6, 1.8]].forEach(([x, z]) => {
    const side = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.5, 7.5, 8), sailMat(0x66758a));
    side.position.set(x, 3.4, z);
    g.add(side);
    const sideTop = new THREE.Mesh(new THREE.ConeGeometry(1.3, 1.7, 8), sailMat(0x37424f));
    sideTop.position.set(x, 7.9, z);
    g.add(sideTop);
    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.6, 0.9), sailMat(0xc4452e));
    banner.position.set(x, 6.4, z + 1.2);
    g.add(banner);
  });
  // 門 (海域の中心側に開く2本柱と梁) と小さな桟橋
  const area = sailAreaById(port.areaId);
  const dx = area.cx - port.x, dz = area.cz - port.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len, uz = dz / len;
  const gateDist = port.landRadius - 0.6;
  const gx = ux * gateDist, gz = uz * gateDist;
  const sideX = -uz, sideZ = ux;
  [-1.1, 1.1].forEach(off => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 3.6, 7), sailMat(0x6a7889));
    post.position.set(gx + sideX * off, 1.5, gz + sideZ * off);
    g.add(post);
  });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.4, 0.5), sailMat(0x6a7889));
  beam.position.set(gx, 3.4, gz);
  beam.rotation.y = Math.atan2(ux, uz) + Math.PI / 2;
  g.add(beam);
  const dockLocal = { x: ux * (port.landRadius + 2.5), z: uz * (port.landRadius + 2.5) };
  const pier = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, Math.hypot(dockLocal.x, dockLocal.z) + 1.2), sailMat(0x7a6a52));
  pier.position.set(dockLocal.x / 2, 0.12, dockLocal.z / 2);
  pier.rotation.y = Math.atan2(dockLocal.x, dockLocal.z);
  g.add(pier);
  if (typeof buildSignboard === 'function') {
    const sign = buildSignboard(port.name, '#fff8ec');
    sign.userData.sailSignStageNo = port.stageNo;
    // 2026/12/10 再修正: 通常の島と同じく大きく・高く (門より上に読める位置)。
    // 同日再々修正: 桟橋の正面から横へずらし、接岸時の視界を塞がない
    sign.scale.setScalar(5.4);
    const place = sailSignPlacement(port);
    sign.position.set(place.x, 3.3, place.z);
    sign.rotation.y = place.rotY;
    g.add(sign);
    sailAddSignPosts(g, sign.position.x, sign.position.z, sign.rotation.y);
  }
  return g;
}

/** ステージ11の場所に漂う濃い霧 (島影が見えない間の目隠し) */
/* ---------------------------------------------------------
   未解放の島の目隠し (2026/12/09 追加、実機指摘):
   未解放港は「？？？」表示が仕様なのに、看板に島名が出て島の
   外観 (テーマ飾り) もそのまま見えていた。航行画面の島モデルへ
   上陸可否 (sailIsPortLandable) に連動した目隠しを掛ける:
   看板は「？？？」へ差し替え、テーマ飾りは隠し、土台の色を
   霧色へ落として霧を漂わせる (島の形だけ分かる程度)。
   解放演出の島モデル (sailRevealStartRender) は解放後の発表
   なので対象外 (登録しない)。
--------------------------------------------------------- */
const sailIslandVisuals: any[] = [];

function sailBuildConcealFog(port: SailPortDef): any {
  const g = new THREE.Group();
  const fogMat = new THREE.MeshStandardMaterial({ color: 0xc3ced6, flatShading: true, transparent: true, opacity: 0.42 });
  const r = port.landRadius;
  [[0, 0, r * 0.62], [-r * 0.5, r * 0.3, r * 0.42], [r * 0.5, -r * 0.25, r * 0.46], [r * 0.15, r * 0.55, r * 0.38], [-r * 0.2, -r * 0.5, r * 0.4]].forEach(([x, z, s]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 6), fogMat);
    puff.scale.y = 0.3;
    puff.position.set(x, 1.0, z);
    g.add(puff);
  });
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(r * 1.05, 14, 9),
    new THREE.MeshBasicMaterial({ color: 0xd7e2ea, transparent: true, opacity: 0.15, depthWrite: false })
  );
  dome.scale.y = 0.42;
  dome.position.y = 0.6;
  g.add(dome);
  g.userData.sailConcealFog = true;
  return g;
}

function sailFindIslandSign(group: any, stageNo: number): any {
  let found: any = null;
  group.traverse((o: any) => {
    if (!found && o.userData && o.userData.sailSignStageNo === stageNo) found = o;
  });
  return found;
}

function sailApplyIslandConcealment(entry: any): void {
  const concealed = !sailIsPortLandable(entry.stageNo);
  if (entry.concealed === concealed) return;
  entry.concealed = concealed;
  // 看板: 未解放は「？？？」、解放後は島名へ差し替える
  if (entry.sign && typeof buildSignboard === 'function' && entry.sign.parent) {
    const parent = entry.sign.parent;
    const next = buildSignboard(concealed ? '？？？' : entry.port.name, '#fff8ec');
    next.userData.sailSignStageNo = entry.stageNo;
    next.scale.copy(entry.sign.scale);
    next.position.copy(entry.sign.position);
    next.rotation.copy(entry.sign.rotation);
    parent.remove(entry.sign);
    if (entry.sign.geometry) entry.sign.geometry.dispose();
    if (entry.sign.material) {
      if (entry.sign.material.map) entry.sign.material.map.dispose();
      entry.sign.material.dispose();
    }
    parent.add(next);
    entry.sign = next;
  }
  // テーマ飾りは未解放の間だけ隠す (島の形は土台と桟橋で分かる)
  if (entry.deco) entry.deco.visible = !concealed;
  // 土台 (砂・草) と塔型の島は霧色へ落とし、解放後は元の色へ戻す
  entry.group.traverse((o: any) => {
    if (!o.isMesh || !o.material || !o.material.color) return;
    if (o.userData && o.userData.sailSignStageNo) return;
    if (o.userData && o.userData.sailConcealFog) return;
    if (entry.port.kind === 'spire') {
      if (o.userData.sailOrigColor === undefined) o.userData.sailOrigColor = o.material.color.getHex();
      o.material.color.setHex(concealed ? 0x9fb0bc : o.userData.sailOrigColor);
    } else if (o.userData && o.userData.sailBasePart) {
      // 2026/12/10 修正(実機指摘): 旧霧色は砂と草の明度差が小さく、
      // 島全体が白っぽい塊に見えて形が読み取れなかった。砂は暖かい
      // 薄色・草は深い緑灰にして、霧の中でも島の層が分かる差を付ける。
      o.material.color.setHex(concealed
        ? (o.userData.sailBasePart === 'sand' ? 0xcdbfa0 : 0x6e8f78)
        : o.userData.sailOrigColor);
    }
  });
  // 霧 (ステージ11は専用の濃霧があるので二重にしない)
  if (entry.port.kind !== 'hidden') {
    if (concealed && !entry.fog) {
      entry.fog = sailBuildConcealFog(entry.port);
      entry.group.add(entry.fog);
    }
    if (entry.fog) entry.fog.visible = concealed;
  }
}

function sailRegisterIslandVisual(port: SailPortDef, island: any, deco: any): void {
  const entry = {
    stageNo: port.stageNo,
    port,
    group: island,
    deco: deco || null,
    sign: sailFindIslandSign(island, port.stageNo),
    fog: null as any,
    concealed: null as boolean | null,
  };
  sailIslandVisuals.push(entry);
  sailApplyIslandConcealment(entry);
}

/** 解放状態の変化を航行画面の島モデルへ反映する (出航時・解放時) */
function sailRefreshIslandConcealment(): void {
  sailIslandVisuals.forEach(sailApplyIslandConcealment);
}

function buildSailHiddenFog(port: SailPortDef): any {
  const g = new THREE.Group();
  const fogMat = new THREE.MeshStandardMaterial({ color: 0xb8c2cc, flatShading: true, transparent: true, opacity: 0.5 });
  [[0, 0, 5.5], [-5, 2, 4], [5, -2, 4.4], [1, 5, 3.6], [-2, -5, 3.8]].forEach(([x, z, s]) => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 6), fogMat);
    puff.scale.y = 0.32;
    puff.position.set(x, 0.8, z);
    g.add(puff);
  });
  g.position.set(port.x, 0, port.z);
  return g;
}


/**
 * 島の追加飾り (2026/12/08 追加): 遠くからでもステージの個性が分かるよう、
 * 各島のテーマに合った大きめの目印を外周に足す。座標は飾りグループ内
 * (deco は 1.7 倍で島に載るため、半径 7 前後までが島の内側)。
 */
function sailFlagPole(g: any, x: number, z: number, color: number): void {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.4, 6), sailMat(0x6a5138));
  pole.position.set(x, 1.7, z);
  g.add(pole);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.62, 0.06), sailMat(color));
  flag.position.set(x + 0.6, 3.05, z);
  g.add(flag);
}

function decorateSailIslandExtras(port: SailPortDef, g: any): void {
  switch (port.stageNo) {
    case 1: {
      // ケーキのしま: 大きないちごとクリームの山、旗
      const berry = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.7, 9), sailMat(0xe33e4e));
      berry.rotation.x = Math.PI;
      berry.position.set(4.6, 1.1, -3.4);
      g.add(berry);
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.5, 6), sailMat(0x4e9a3d));
      leaf.position.set(4.6, 2.1, -3.4);
      g.add(leaf);
      [[-4.8, 2.8], [-3.6, 4.4], [5.2, 2.2]].forEach(([x, z]) => {
        const cream = new THREE.Mesh(new THREE.SphereGeometry(0.62, 8, 6), sailMat(0xfff5f8));
        cream.scale.set(1, 0.65, 1);
        cream.position.set(x, 0.35, z);
        g.add(cream);
      });
      sailFlagPole(g, -5.4, -2.6, 0xf7a8b8);
      sailLamp(g, 5.6, -0.6, 0xffd9a8);
      break;
    }
    case 2: {
      // わがしのしま: 餅の重ねと提灯
      [[0.75, 0xfff8ee], [0.6, 0xf7c8d8], [0.45, 0xfff8ee]].forEach(([r, color], i) => {
        const mochi = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), sailMat(color));
        mochi.scale.set(1, 0.62, 1);
        mochi.position.set(-4.4, 0.4 + i * 0.55, 3.2);
        g.add(mochi);
      });
      const orange = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), sailMat(0xff9d2e));
      orange.position.set(-4.4, 2.05, 3.2);
      g.add(orange);
      [[4.8, 3.4], [5.6, -1.8], [-5.2, -3.0]].forEach(([x, z]) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 6), sailMat(0x4a3826));
        post.position.set(x, 1.1, z);
        g.add(post);
        const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), sailGlowMat(0xffb46b));
        lantern.scale.set(1, 0.85, 1);
        lantern.position.set(x, 2.1, z);
        g.add(lantern);
      });
      sailTree(g, 3.8, 5.2, 0x5a4632, 0xf2a8c0, 1.3);
      break;
    }
    case 3: {
      // フルーツパーラーのしま: 大きなヤシの木とジュースの旗
      // loop8: ボスがココナッツ大将軍へ置き換わったため、島の目印も
      // 旧メロン造形からヤシの木(幹+葉+茶色い実)へ差し替える。位置は同じ。
      const palmTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 2.3, 7), sailMat(0x8a6a44));
      palmTrunk.position.set(-4.2, 1.15, -3.0);
      palmTrunk.rotation.z = 0.08;
      g.add(palmTrunk);
      for (let i = 0; i < 7; i++) {
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.9, 5), sailMat(0x3f9e4d));
        const ang = (i / 7) * Math.PI * 2;
        leaf.scale.set(1, 1, 0.28);
        leaf.position.set(-4.2 + Math.cos(ang) * 0.72, 2.55, -3.0 + Math.sin(ang) * 0.72);
        leaf.rotation.set(Math.sin(ang) * 1.15, -ang, -Math.cos(ang) * 1.15);
        g.add(leaf);
      }
      ([[-0.42, 0.1], [0.4, 0.22], [0.02, -0.42]] as Array<[number, number]>).forEach(([dx, dz]) => {
        const nut = new THREE.Mesh(new THREE.SphereGeometry(0.42, 9, 8), sailMat(0x8a5a33));
        nut.scale.set(1, 0.92, 1);
        nut.position.set(-4.2 + dx, 2.05, -3.0 + dz);
        g.add(nut);
      });
      sailFlagPole(g, 5.2, 3.4, 0xff9d2e);
      sailFlagPole(g, -5.4, 2.6, 0xe33e4e);
      sailTree(g, 5.4, -3.2, 0x8a5a2b, 0x6fbf4a, 1.35);
      break;
    }
    case 4: {
      // カニ軍団のしま: ハサミのアーチと貝がら
      [-1.5, 1.5].forEach(x => {
        const claw = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.6, 6), sailMat(0xc4452e));
        claw.position.set(x, 1.1, -5.6);
        claw.rotation.z = x < 0 ? 0.42 : -0.42;
        g.add(claw);
      });
      [[-5.0, 0.6], [5.0, 0.6], [0, 5.6]].forEach(([x, z]) => {
        const shell = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), sailMat(0xf2e3c8));
        shell.position.set(x, 0.15, z);
        shell.rotation.y = x + z;
        g.add(shell);
      });
      sailFlagPole(g, 0, -5.6, 0xc4452e);
      break;
    }
    case 5: {
      // 海の精霊の修行の場: 水の柱と大きな水晶
      [[-4.6, -3.4], [4.8, 2.6]].forEach(([x, z]) => {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 3.6, 8),
          new THREE.MeshStandardMaterial({ color: 0x7fc4ff, flatShading: true, transparent: true, opacity: 0.6 }));
        pillar.position.set(x, 1.8, z);
        g.add(pillar);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), sailGlowMat(0xbfefff));
        orb.position.set(x, 3.9, z);
        g.add(orb);
      });
      sailCrystal(g, 0, 5.4, 1.3, 0x9fd8ff);
      sailCrystal(g, -5.6, 1.4, 0.8, 0xc4ecff);
      break;
    }
    case 6: {
      // 魚介のしま: 魚のぼりと網干し
      sailFlagPole(g, -5.2, -2.8, 0x2f7fb8);
      const fish = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.5, 6), sailMat(0x9fd8ff));
      fish.rotation.z = -Math.PI / 2;
      fish.position.set(-4.2, 2.7, -2.8);
      g.add(fish);
      [[-1.6, 5.2], [1.6, 5.2]].forEach(([x, z]) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 6), sailMat(0x6a5138));
        post.position.set(x, 1.2, z);
        g.add(post);
      });
      const net = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.3, 0.05),
        new THREE.MeshStandardMaterial({ color: 0xd8cfb8, flatShading: true, transparent: true, opacity: 0.7 }));
      net.position.set(0, 1.5, 5.2);
      g.add(net);
      sailLamp(g, 5.4, 3.6, 0xffe9a8);
      break;
    }
    case 7: {
      // 焼肉のしま: 串焼きと炎
      [[-4.4, 3.0], [4.6, -3.4]].forEach(([x, z]) => {
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 5), sailMat(0xd8b878));
        stick.position.set(x, 1.3, z);
        stick.rotation.z = 0.25;
        g.add(stick);
        for (let i = 0; i < 3; i++) {
          const meat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.62), sailMat(0x9a4a2e));
          meat.position.set(x - 0.32 + i * 0.32, 1.9 - i * 0.55, z);
          g.add(meat);
        }
      });
      [[-5.4, -3.6], [5.6, 2.4], [0, 5.8]].forEach(([x, z]) => {
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.3, 6), sailGlowMat(0xff7a2e));
        flame.position.set(x, 0.65, z);
        g.add(flame);
      });
      break;
    }
    case 8: {
      // パン屋さんの島: パンの家と小麦畑
      const house = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.5, 1.7), sailMat(0xe8cf87));
      house.position.set(4.2, 0.75, -3.2);
      g.add(house);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.1, 4), sailMat(0xb0764a));
      roof.rotation.y = Math.PI / 4;
      roof.position.set(4.2, 2.05, -3.2);
      g.add(roof);
      for (let i = 0; i < 6; i++) {
        const wheat = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.7, 5), sailMat(0xe8c95c));
        wheat.position.set(-5.4 + (i % 3) * 0.9, 0.85, 2.6 + Math.floor(i / 3) * 0.9);
        g.add(wheat);
      }
      sailFlagPole(g, -4.6, -4.2, 0xd9a860);
      break;
    }
    case 11: {
      // ？？？: 黒い岩塔と紫の結晶 (霧の向こうでも影が分かる程度に)
      [[-4.2, -2.4, 3.4], [4.4, 1.6, 2.6], [0.6, 5.0, 2.0]].forEach(([x, z, h]) => {
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.8, h, 6), sailMat(0x2e3440));
        spire.position.set(x, h / 2, z);
        g.add(spire);
      });
      sailCrystal(g, -3.4, 3.8, 0.9, 0x9a6fd0);
      sailCrystal(g, 5.2, -3.6, 0.7, 0xb48fe0);
      break;
    }
    case 12: {
      // 不気味な森: 大きなキノコとつる
      [[-4.6, 2.8], [5.0, -2.8]].forEach(([x, z]) => {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 1.6, 7), sailMat(0xd8e2d0));
        stem.position.set(x, 0.8, z);
        g.add(stem);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(1.05, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), sailMat(0x7a3a4a));
        cap.position.set(x, 1.55, z);
        g.add(cap);
      });
      sailTree(g, 0, 5.6, 0x3a2e22, 0x24403a, 2.1);
      sailLamp(g, -5.6, -3.4, 0x7fe8d8);
      break;
    }
    case 13: {
      // 桜餅の記憶: 焼きいもの山と記憶の灯
      [[-4.4, -3.0], [4.6, 3.2]].forEach(([x, z]) => {
        const potato = new THREE.Mesh(new THREE.SphereGeometry(0.95, 9, 7), sailMat(0x9a5a7a));
        potato.scale.set(1.5, 0.75, 0.9);
        potato.position.set(x, 0.55, z);
        potato.rotation.y = x;
        g.add(potato);
      });
      [[-5.4, 2.4], [5.4, -2.2], [0, -5.8]].forEach(([x, z]) => {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), sailGlowMat(0xf2c8ff));
        orb.position.set(x, 2.2, z);
        g.add(orb);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 5), sailMat(0x6a5138));
        post.position.set(x, 1.0, z);
        g.add(post);
      });
      break;
    }
    case 14: {
      // ひえひえの雪国: 雪だるまと氷の結晶
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), sailMat(0xffffff));
      body.position.set(4.4, 0.8, -3.0);
      g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.62, 9, 7), sailMat(0xffffff));
      head.position.set(4.4, 2.0, -3.0);
      g.add(head);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 5), sailMat(0xff9d2e));
      nose.rotation.x = Math.PI / 2;
      nose.position.set(4.4, 2.0, -2.35);
      g.add(nose);
      sailCrystal(g, -4.6, 2.6, 1.2, 0xbfe8ff);
      sailCrystal(g, -3.4, -4.4, 0.8, 0xd8f4ff);
      sailTree(g, -5.4, -1.2, 0x4a3826, 0xeef6ff, 1.4);
      break;
    }
    case 15: {
      // ほしがきの砂漠: 干し柿のつるしと砂丘
      [[-4.4, -3.2], [4.8, 2.8]].forEach(([x, z]) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.8, 6), sailMat(0x6a5138));
        post.position.set(x, 1.4, z);
        g.add(post);
        for (let i = 0; i < 3; i++) {
          const kaki = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), sailMat(0xe8842e));
          kaki.position.set(x, 2.4 - i * 0.62, z);
          g.add(kaki);
        }
      });
      const dune = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 7), sailMat(0xe6c884));
      dune.scale.set(1.3, 0.3, 1);
      dune.position.set(0, 0.1, 5.2);
      g.add(dune);
      sailRockAt(g, -5.2, 2.0, 0.9, 0xc9a86a);
      break;
    }
    case 16: {
      // 龍のひげ飴の谷: 飴の柱と龍のひげアーチ
      [[-4.6, -2.6], [4.8, 2.4]].forEach(([x, z]) => {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 3.2, 8), sailMat(0xf2e3b3));
        pillar.position.set(x, 1.6, z);
        g.add(pillar);
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.55, 9, 7), sailMat(0xd9a84e));
        ball.position.set(x, 3.5, z);
        g.add(ball);
      });
      [-1.7, 1.7].forEach(x => {
        const arch = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.12, 6, 10, Math.PI), sailMat(0xf2e3b3));
        arch.position.set(0, 0.2, -5.2);
        arch.rotation.z = x < 0 ? 0.25 : -0.25;
        g.add(arch);
      });
      sailFlagPole(g, 0, 5.6, 0xd9a84e);
      break;
    }
  }
}

function decorateSailIslandFor(port: SailPortDef, deco: any): void {
  switch (port.stageNo) {
    case 1: decorateSailCakeIsland(deco); break;
    case 2: decorateSailWagashiIsland(deco); break;
    case 3: decorateSailFruitIsland(deco); break;
    case 4: decorateSailCrabIsland(deco); break;
    case 5: decorateSailSpiritIsland(deco); break;
    case 6: decorateSailHarborIsland(deco); break;
    case 7: decorateSailGrillIsland(deco); break;
    case 8: decorateSailBakeryIsland(deco); break;
    case 11: decorateSailHiddenIsland(deco); break;
    case 12: decorateSailForestIsland(deco); break;
    case 13: decorateSailMemoryIsland(deco); break;
    case 14: decorateSailSnowIsland(deco); break;
    case 15: decorateSailDesertIsland(deco); break;
    case 16: decorateSailDragonIsland(deco); break;
  }
  decorateSailIslandExtras(port, deco);
}

/* ---------------------------------------------------------
   海の見た目の部品 (2026/12/06 追加): 雲・敵船・航跡
--------------------------------------------------------- */
let sailCloudTexCache: any = null;
/** 雲のスプライト用テクスチャ (白い丸の重なりを1枚に描く) */
function sailCloudTexture(): any {
  if (sailCloudTexCache) return sailCloudTexCache;
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx && typeof ctx.createRadialGradient === 'function') {
    const blob = (x: number, y: number, r: number) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.6, 'rgba(255,255,255,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    };
    blob(80, 78, 52); blob(128, 62, 62); blob(178, 78, 50); blob(104, 84, 44); blob(154, 86, 42);
  }
  sailCloudTexCache = new THREE.CanvasTexture(canvas);
  return sailCloudTexCache;
}

let sailPirateFlagTexCache: any = null;
/** 海賊旗のテクスチャ (黒地に白いドクロ風の印) */
function sailPirateFlagTexture(): any {
  if (sailPirateFlagTexCache) return sailPirateFlagTexCache;
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 88;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#22242c';
    ctx.fillRect(0, 0, 128, 88);
    ctx.fillStyle = '#f4f1e6';
    ctx.beginPath(); ctx.arc(64, 38, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(54, 48, 20, 10);
    ctx.fillStyle = '#22242c';
    ctx.beginPath(); ctx.arc(57, 36, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(71, 36, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f4f1e6';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(44, 66); ctx.lineTo(84, 78); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(84, 66); ctx.lineTo(44, 78); ctx.stroke();
  }
  sailPirateFlagTexCache = new THREE.CanvasTexture(canvas);
  return sailPirateFlagTexCache;
}

/**
 * 敵船のモデル (低ポリの海賊船)。船首は -z ローカル (自船と同じ規約)。
 * 影は落とさない (遠景モデルと同じ扱い)。
 */
function buildSailEnemyShipMesh(big = false): any {
  const g = new THREE.Group();
  // 2026/12/13 変更(ユーザー要望): カビカビ船長の船(big)はどす黒くして遠くからでも目立たせる。
  // 船体・甲板・マスト・帆を黒寄りにし、赤いランタンだけを目印に残す(判定は不変)。
  const hullMat = sailMat(big ? 0x17100c : 0x4a3423);
  const deckMat = sailMat(big ? 0x241a12 : 0x6e5136);
  const mastMat = sailMat(big ? 0x100c08 : 0x3a2c1e);
  // 船体と船首
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 3.2), hullMat);
  hull.position.y = 0.22;
  g.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.3, 4), hullMat);
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.position.set(0, 0.22, -2.15);
  g.add(bow);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.12, 3.0), deckMat);
  deck.position.y = 0.55;
  g.add(deck);
  const stern = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 0.8), deckMat);
  stern.position.set(0, 0.82, 1.15);
  g.add(stern);
  // マストと帆 (風をはらんだ形に少し曲げる)
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.7, 6), mastMat);
  mast.position.set(0, 1.85, -0.3);
  g.add(mast);
  const sailGeo = new THREE.PlaneGeometry(1.8, 1.9, 2, 2);
  const sp = sailGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i);
    sp.setZ(i, 0.28 * (1 - Math.abs(x) / 0.9));
  }
  sailGeo.computeVertexNormals();
  const sail = new THREE.Mesh(sailGeo, new THREE.MeshStandardMaterial({ color: big ? 0x101218 : 0x454b57, flatShading: true, roughness: 0.95, side: THREE.DoubleSide }));
  sail.position.set(0, 2.0, -0.22);
  g.add(sail);
  const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.0, 5), mastMat);
  yard.rotation.z = Math.PI / 2;
  yard.position.set(0, 2.95, -0.3);
  g.add(yard);
  // 海賊旗
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(big ? 1.1 : 0.78, big ? 0.76 : 0.54),
    new THREE.MeshBasicMaterial({ map: sailPirateFlagTexture(), side: THREE.DoubleSide })
  );
  flag.position.set(big ? 0.58 : 0.42, 3.28, -0.3);
  g.add(flag);
  // 船尾の赤いランタン (敵の目印)
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.19 : 0.14, 8, 6), sailGlowMat(big ? 0xff3a22 : 0xff5a3a));
  lantern.position.set(0, 1.25, 1.6);
  g.add(lantern);
  // 両舷の大砲 (飾り。撃たない)
  [-0.8, 0.8].forEach(x => {
    const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.5, 6), sailMat(0x2c2c30));
    cannon.rotation.z = Math.PI / 2;
    cannon.position.set(x, 0.5, -0.7);
    g.add(cannon);
  });
  if (big) {
    // 大きな強敵船 (2026/12/07 追加): 後ろのマストと帆、大砲とランタンを増やして
    // 通常の敵船より大きく・強そうに見せる (全体も 1.68 倍)
    const mast2 = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.2, 6), mastMat);
    mast2.position.set(0, 1.65, 1.05);
    g.add(mast2);
    const sail2 = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 1.4), sail.material);
    sail2.position.set(0, 1.85, 1.1);
    g.add(sail2);
    const yard2 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 5), mastMat);
    yard2.rotation.z = Math.PI / 2;
    yard2.position.set(0, 2.55, 1.05);
    g.add(yard2);
    [-0.8, 0.8].forEach(x => {
      const cannon2 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.5, 6), sailMat(0x2c2c30));
      cannon2.rotation.z = Math.PI / 2;
      cannon2.position.set(x, 0.5, 0.15);
      g.add(cannon2);
    });
    [-0.42, 0.42].forEach(x => {
      const lantern2 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), sailGlowMat(0xff3a22));
      lantern2.position.set(x, 1.1, 1.62);
      g.add(lantern2);
    });
    g.scale.setScalar(1.68);
  }
  g.traverse((o: any) => { o.castShadow = false; o.receiveShadow = false; });
  return g;
}

/* ---------------------------------------------------------
   敵船の気づき表示 (2026/12/10 追加・ユーザー依頼)
   patrol/return から chase に入った瞬間に敵船の上に「！」を出し、
   発見音 (効果音ラボ「警告音1」) を鳴らす。「！」はフィールドの
   ボスの「！」(buildEnemyAlertMarker) と同じ系統 (白字＋赤ティント、
   depthTest 無効)。chase を抜けたら消す。複数同時発見時は音を
   0.5秒に1回へ間引く。敵船の強さ・発見距離・追跡速度は変えない。
--------------------------------------------------------- */
function sailBuildEnemyNoticeMarker(big: boolean): any {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 112px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('!', 64, 65);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    color: big ? 0xff5050 : 0xff2020,
    transparent: true,
    depthTest: false,
  }));
  marker.scale.set(big ? 2.2 : 1.7, big ? 2.2 : 1.7, 1);
  marker.position.set(0, big ? 7.4 : 6.3, 0);
  marker.renderOrder = 10;
  marker.visible = false;
  return marker;
}

/** 発見音を鳴らしてよいか (純粋関数)。同時発見の重なりを0.5秒に1回へ間引く */
function sailEnemyNoticeShouldPlay(nowMs: number, lastPlayedMs: number): boolean {
  return nowMs - lastPlayedMs >= 500;
}

/** 「！」のポップ拡大の倍率 (純粋関数)。気づいた直後に少し大きく出て戻る */
function sailEnemyNoticeScale(ageSec: number): number {
  if (ageSec < 0) return 1;
  if (ageSec >= 0.3) return 1;
  const t = ageSec / 0.3;
  return 1 + 0.45 * Math.sin(t * Math.PI);
}

/**
 * 「！」の濃さ包絡 (2026/12/16 追加・モーション点検ループ32)。
 * フィールドの「！」はループ31で包絡済みだったが、敵船側は等倍・
 * 濃さ1で二値出現し、追跡をやめた瞬間も二値で消えていた。
 * 判定・発見音・ポップ拡大は従来どおりで、濃さだけ0.18秒で寄せる。
 */
const SAIL_ENEMY_NOTICE_FADE_SEC = 0.18;
function sailEnemyNoticeOpacity01(fade01: number): number {
  const c = Math.max(0, Math.min(1, fade01));
  return c * c * (3 - 2 * c);
}
function sailEnemyNoticeFadeStep01(cur: number, wantVisible: boolean, dt: number): number {
  const step = Math.max(0, Math.min(dt || 0, 0.1)) / SAIL_ENEMY_NOTICE_FADE_SEC;
  return wantVisible ? Math.min(1, cur + step) : Math.max(0, cur - step);
}

let sailEnemyNoticeSoundAt = -Infinity;

/**
 * 敵船の表示名 (2026/12/10 追加・ユーザー提案)。
 * 船を指す表示は敵個人の名前ではなく海賊団風の名前にする。弱い海域は
 * 小さな一家風、強い海域・大船は海賊団風。名前は船の定義 (海域と
 * 配置順) だけで決まるので、再出現で編成が変わっても同じ船は同じ名前。
 * 戦闘の中の敵の名前・編成・強さは変えない。
 */
const SAIL_ENEMY_SHIP_NAMES: Record<number, string[]> = {
  1: ['カビパン一家', 'カビもち一家', 'カビきのこ一家'],
  2: ['カビみかん一家', 'カビハム一家', 'うみかぜ海賊団'],
  3: ['あらなみ海賊団', 'カビケーキ海賊団', 'カビハム海賊団'],
  4: ['しんかい海賊団', 'カビきのこ海賊団', 'カビパン大海賊団'],
};
const SAIL_BIG_SHIP_NAMES: Record<number, string> = {
  3: 'カビカビ海賊団',
  4: 'カビカビ大海賊団',
};

/** 同じ海域の通常敵船の中で何番目か (再出現で座標が変わっても安定する phase 順) */
function sailEnemyShipSlot(def: SailEnemyShipDef): number {
  const same = SAIL_ENEMY_SHIPS
    .filter(d => d.areaId === def.areaId && !d.big)
    .sort((a, b) => a.phase - b.phase);
  const idx = same.findIndex(d => d.phase === def.phase && d.patrolR === def.patrolR);
  return idx >= 0 ? idx : 0;
}

/** 敵船の表示名 (海賊団風)。船の定義だけで決まる */
function sailEnemyShipDisplayName(def: SailEnemyShipDef): string {
  if (def.big) return SAIL_BIG_SHIP_NAMES[def.areaId] || 'カビカビ海賊団';
  const names = SAIL_ENEMY_SHIP_NAMES[def.areaId] || SAIL_ENEMY_SHIP_NAMES[1]!;
  return names[Math.min(names.length - 1, sailEnemyShipSlot(def))]!;
}

/** 敵船ラベルの文字 (名前＋目安レベル。大船は「でかい船・」で強さを示す) */
function sailEnemyShipLabelText(def: SailEnemyShipDef, level: number): string {
  const name = sailEnemyShipDisplayName(def);
  return def.big ? `でかい船・${name} Lv.${level}` : `${name} Lv.${level}`;
}

/** 敵船の頭上ラベル (海賊団風の名前と目安レベル)。名前かレベルが変わったら作り直す */
function sailRefreshEnemyShipLabel(state: SailEnemyShipState): void {
  const repStageNo = sailSeaEnemyRepStage(state.def.areaId, !!state.def.big);
  const level = (typeof rollDisplayLevelForStage === 'function')
    ? rollDisplayLevelForStage(repStageNo, false)
    : 1 + 5 * (repStageNo - 1);
  const text = sailEnemyShipLabelText(state.def, level);
  const key = `${text}`;
  if (state.label && state.labelKey === key) return;
  state.labelKey = key;
  const canvas = document.createElement('canvas');
  canvas.width = state.def.big ? 440 : 320; canvas.height = 80;
  const W = canvas.width;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(24,20,28,0.82)';
    const r = 18;
    ctx.beginPath();
    ctx.moveTo(r, 6); ctx.lineTo(W - r, 6); ctx.quadraticCurveTo(W - 6, 6, W - 6, r);
    ctx.lineTo(W - 6, 74 - r); ctx.quadraticCurveTo(W - 6, 74, W - r, 74);
    ctx.lineTo(r, 74); ctx.quadraticCurveTo(6, 74, 6, 74 - r);
    ctx.lineTo(6, 6 + r); ctx.quadraticCurveTo(6, 6, r, 6);
    ctx.fill();
    ctx.strokeStyle = '#ff5a3a';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // 名前が長くても札からはみ出さないよう、測って文字を収める
    let fontPx = state.def.big ? 30 : 34;
    ctx.font = `bold ${fontPx}px sans-serif`;
    const measured = ctx.measureText(text).width;
    if (measured > W - 28) {
      fontPx = Math.max(16, Math.floor(fontPx * (W - 28) / measured));
      ctx.font = `bold ${fontPx}px sans-serif`;
    }
    ctx.fillText(text, W / 2, 42);
  }
  const tex = new THREE.CanvasTexture(canvas);
  if (!state.label) {
    state.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    state.label.scale.set(state.def.big ? 6.05 : 4.4, 1.1, 1);
    state.label.position.set(0, 4.6, 0);
    state.mesh.add(state.label);
  } else {
    if (state.label.material.map) state.label.material.map.dispose();
    state.label.material.map = tex;
    state.label.material.needsUpdate = true;
  }
}

/** 航跡のリボンと船首・船尾の泡を用意する (航行開始時に一度だけ) */
function sailEnsureWake(): void {
  if (sailWakeMesh) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 2 * 40), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(3 * 2 * 40), 3));
  const idx: number[] = [];
  for (let i = 0; i < 39; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geo.setIndex(idx);
  sailWakeMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  }));
  sailWakeMesh.frustumCulled = false;
  sailWakeMesh.visible = false;
  islandScene.add(sailWakeMesh);
  const foamGeo = new THREE.PlaneGeometry(0.5, 2.2);
  const foamMat = new THREE.MeshBasicMaterial({
    color: 0xeafcff, transparent: true, opacity: 0, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const mkFoam = (x: number, z: number, rotY: number): any => {
    const m = new THREE.Mesh(foamGeo, foamMat.clone());
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rotY;
    m.position.set(x, 0.02, z);
    return m;
  };
  sailBowFoamL = mkFoam(-0.55, -1.5, 0.5);
  sailBowFoamR = mkFoam(0.55, -1.5, -0.5);
  sailSternFoam = mkFoam(0, 1.5, 0);
  sailSternFoam.scale.set(1.6, 0.8, 1);
}

/**
 * 水面の波模様テクスチャ (2026/12/13 海っぽさ改善)。
 * 白地に波の筋と泡の点々を描き、頂点色と掛け合わせて使う。
 * 頂点だけでは細かい波が見えないため、模様はテクスチャで出す。
 * 模様はゆっくり流して、止まって見えないようにする。
 */
let sailSeaTextureCache: any = null;
function sailSeaTexture(): any {
  if (sailSeaTextureCache) return sailSeaTextureCache;
  const cvs = document.createElement('canvas');
  cvs.width = 256; cvs.height = 256;
  const ctx = cvs.getContext('2d')!;
  ctx.fillStyle = '#d9e6ec';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  // 波の筋 (横に流れる短い弧)
  for (let i = 0; i < 90; i++) {
    const x = rnd() * 256, y = rnd() * 256, len = 14 + rnd() * 34;
    ctx.strokeStyle = rnd() < 0.6 ? 'rgba(255,255,255,0.85)' : 'rgba(150,190,215,0.55)';
    ctx.lineWidth = 1.6 + rnd() * 2.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len / 2, y - 3 - rnd() * 4, x + len, y);
    ctx.stroke();
    // タイルの継ぎ目でも途切れないよう反対側にも描く
    if (x + len > 256) {
      ctx.beginPath();
      ctx.moveTo(x - 256, y);
      ctx.quadraticCurveTo(x - 256 + len / 2, y - 3, x - 256 + len, y);
      ctx.stroke();
    }
  }
  // 泡の点々
  for (let i = 0; i < 260; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 0.8 + rnd() * 2.0;
    ctx.fillStyle = `rgba(255,255,255,${0.35 + rnd() * 0.5})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(cvs);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(46, 46);
  sailSeaTextureCache = tex;
  return tex;
}

/** 海域1つ分の見た目を作る (水面・島・岩礁・ゲート・渦潮・魚影・漂流物) */
function buildSailAreaGroup(area: SailAreaDef): any {
  const group = new THREE.Group();
  group.name = 'sailSea' + area.id;

  // 水面 (2026/12/06 改善): 分割した平面の頂点を波で動かし、中心からの
  // 距離で浅い色→深い色のグラデーションを付ける。平らな単色に見えないようにする。
  // 不透明にして、島の水面 (半透明) と重なっても描画が安定するように。
  const look = SAIL_SEA_LOOKS[area.id] || SAIL_SEA_LOOKS[1]!;
  const seaSize = (area.radius + 80) * 2;
  const seaGeo = new THREE.PlaneGeometry(seaSize, seaSize, 64, 64);
  seaGeo.rotateX(-Math.PI / 2);
  const seaPos = seaGeo.attributes.position;
  const seaBase = new Float32Array(seaPos.array);
  const shallowCol = new THREE.Color(look.shallow);
  const deepCol = new THREE.Color(look.deep);
  const seaColors = new Float32Array(seaPos.count * 3);
  const tmpCol = new THREE.Color();
  for (let i = 0; i < seaPos.count; i++) {
    const lx = seaPos.getX(i), lz = seaPos.getZ(i);
    const d = Math.min(1, Math.hypot(lx, lz) / (area.radius + 40));
    tmpCol.copy(shallowCol).lerp(deepCol, d * d * 0.85 + 0.08);
    seaColors[i * 3] = tmpCol.r;
    seaColors[i * 3 + 1] = tmpCol.g;
    seaColors[i * 3 + 2] = tmpCol.b;
  }
  seaGeo.setAttribute('color', new THREE.BufferAttribute(seaColors, 3));
  const sea = new THREE.Mesh(
    seaGeo,
    new THREE.MeshStandardMaterial({ map: sailSeaTexture(), vertexColors: true, flatShading: true, roughness: 0.5, metalness: 0.08, emissive: 0x0a2e47, emissiveIntensity: 0.55 })
  );
  sea.position.set(area.cx, -0.24, area.cz); // 波頭でも島の砂 (y0.02) を超えない高さ
  group.add(sea);

  // 波紋 (島の周りの波紋と同じ表現を、海にも控えめに散らす。ゆっくり広がって消える)
  const rippleGeo = new THREE.RingGeometry(0.5, 0.72, 20);
  const areaRipples: any[] = [];
  for (let i = 0; i < 14; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xd8f4ff, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
    const ripple = new THREE.Mesh(rippleGeo, mat);
    const a = (i / 14) * Math.PI * 2 + area.id * 0.9 + 0.7;
    const r = 30 + (i % 4) * 27;
    ripple.rotation.x = -Math.PI / 2;
    ripple.position.set(area.cx + Math.cos(a) * r, -0.02, area.cz + Math.sin(a) * r);
    ripple.userData.phase = i * 0.37 + area.id;
    group.add(ripple);
    areaRipples.push(ripple);
  }

  // 雲 (2026/12/06 追加): 柔らかいスプライトを空に散らし、ゆっくり流す
  const areaClouds: any[] = [];
  const cloudTex = sailCloudTexture();
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.8, depthWrite: false });
    const cloud = new THREE.Sprite(mat);
    const a = (i / 4) * Math.PI * 2 + area.id * 1.3;
    const r = 55 + (i % 3) * 34;
    cloud.position.set(area.cx + Math.cos(a) * r, 25 + (i % 3) * 5, area.cz + Math.sin(a) * r);
    cloud.scale.set(30 + (i % 3) * 7, 10 + (i % 2) * 3, 1);
    cloud.userData.drift = 0.5 + (i % 3) * 0.22;
    group.add(cloud);
    areaClouds.push(cloud);
  }
  sailSeaVisuals.push({ areaId: area.id, water: sea, waterBase: seaBase, waterBaseColors: new Float32Array(seaColors), ripples: areaRipples, shoreFoams: [], clouds: areaClouds });

  // 目的地の島々
  SAIL_PORTS.filter(p => p.areaId === area.id).forEach(port => {
    let island: any;
    let deco: any = null;
    if (port.kind === 'spire') {
      island = buildSailSpireIsland(port);
    } else {
      island = buildSailIslandBase(port);
      deco = new THREE.Group();
      decorateSailIslandFor(port, deco);
      deco.scale.setScalar(1.7);
      island.add(deco);
    }
    sailRegisterIslandVisual(port, island, deco);
    island.position.set(port.x, 0, port.z);
    group.add(island);
    // 岸の泡 (2026/12/06 追加): 波が寄せては返す白い輪。伏せた島 (ステージ11) は
    // 島影と一緒に現れるよう島グループの子にする (位置を明かさない)。
    const foam = new THREE.Mesh(
      new THREE.RingGeometry(port.landRadius + 0.9, port.landRadius + 2.4, 30),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    );
    foam.rotation.x = -Math.PI / 2;
    foam.position.y = 0.0;
    foam.userData.phase = port.stageNo * 0.7;
    if (port.kind === 'hidden') {
      island.add(foam);
    } else {
      foam.position.x = port.x;
      foam.position.z = port.z;
      group.add(foam);
    }
    const vis = sailSeaVisuals.find(v => v.areaId === area.id);
    if (vis) vis.shoreFoams.push(foam);
    if (port.kind === 'hidden') {
      sailHiddenIslandGroup = island;
      sailHiddenFogGroup = buildSailHiddenFog(port);
      group.add(sailHiddenFogGroup);
    }
  });

  // 拠点の島の岸の泡 (第1海域のみ)
  if (area.id === 1) {
    const hubFoam = new THREE.Mesh(
      new THREE.RingGeometry(14.6, 16.4, 36),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    );
    hubFoam.rotation.x = -Math.PI / 2;
    hubFoam.position.y = 0.0;
    hubFoam.userData.phase = 0.3;
    group.add(hubFoam);
    const vis = sailSeaVisuals.find(v => v.areaId === area.id);
    if (vis) vis.shoreFoams.push(hubFoam);
  }

  // 岩礁 (2026/12/09: 障害物らしく主岩＋副岩の塊にし、沈み込みを浅くして
  // 水面上の存在感を上げた。副岩は当たり判定の円 (半径 r) の内側に収め、
  // 見た目が判定より外へはみ出さないようにする)
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = sailMat(0x8a8f98);
  SAIL_ROCKS.filter(r => r.areaId === area.id).forEach((rock, i) => {
    const rockGroup = new THREE.Group();
    rockGroup.position.set(rock.x, 0, rock.z);
    const main = new THREE.Mesh(rockGeo, rockMat);
    main.position.set(0, -rock.r * 0.15, 0);
    main.scale.set(rock.r, rock.r * 1.35, rock.r);
    main.rotation.set(i * 1.7, i * 2.3, i * 0.9);
    rockGroup.add(main);
    // 副岩: 中心からの距離＋副岩の半径が r の内側 (最大0.86r) に収まる配置
    const subRocks = [
      { dx: 0.52, dz: 0.18, s: 0.34 },
      { dx: -0.44, dz: -0.30, s: 0.26 },
    ];
    subRocks.forEach((sub, j) => {
      const subR = rock.r * sub.s;
      const mesh = new THREE.Mesh(rockGeo, rockMat);
      mesh.position.set(rock.r * sub.dx, -subR * 0.12, rock.r * sub.dz);
      mesh.scale.set(subR, subR * 1.15, subR);
      mesh.rotation.set(i * 2.1 + j * 1.3, i * 1.1 + j * 2.7, i * 0.7 + j * 1.9);
      rockGroup.add(mesh);
    });
    group.add(rockGroup);
  });
  // 岩の際の泡 (2026/12/13 海っぽさ改善): 岩に波が当たる白い輪。
  // 岸の泡と同じ明滅リストに入れる。当たり判定は変えない。
  {
    const vis = sailSeaVisuals.find(v => v.areaId === area.id);
    SAIL_ROCKS.filter(r => r.areaId === area.id).forEach((rock, i) => {
      const foam = new THREE.Mesh(
        new THREE.RingGeometry(rock.r + 0.4, rock.r + 1.5, 22),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
      );
      foam.rotation.x = -Math.PI / 2;
      foam.position.set(rock.x, 0.0, rock.z);
      foam.userData.phase = i * 0.9 + area.id;
      group.add(foam);
      if (vis) vis.shoreFoams.push(foam);
    });
  }

  // 海域間ゲート (渦巻く光の輪 + 開いたゲートの光の柱 + 閉じたゲートのバリア)
  // 2026/12/07 追加: 水面の輪だけでは遠くから気づけないため、開いたゲートには
  // 光の柱と浮かぶ光の玉、閉じたゲートには灰色のバリアと柱を足し、
  // 行き先ラベルを浮かべて「どこへ行けるか／何で開くか」が分かるようにした。
  SAIL_GATES.filter(gt => gt.areaId === area.id).forEach(gt => {
    const gateGroup = new THREE.Group();
    gateGroup.position.set(gt.x, 0, gt.z);
    // バリアと柱が海域の中心を向くよう、グループごと中心方向へ向ける (輪は回転対称)
    gateGroup.rotation.y = Math.atan2(area.cx - gt.x, area.cz - gt.z);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.4, 4.6, 26), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    gateGroup.add(ring);
    const swirl = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.7, 4),
        new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.9 }));
      const a = (i / 3) * Math.PI * 2;
      arrow.position.set(Math.cos(a) * 4.0, 0.05, Math.sin(a) * 4.0);
      arrow.rotation.x = -Math.PI / 2;
      arrow.rotation.z = -a;
      swirl.add(arrow);
    }
    gateGroup.add(swirl);
    // 開いたゲートの目印: 空へ伸びる光の柱と、その上に浮かぶ光の玉
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0x7fe3ff, transparent: true, opacity: 0.26,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.4, 15, 14, 1, true), pillarMat);
    pillar.position.y = 7.5;
    gateGroup.add(pillar);
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xeafcff, transparent: true, opacity: 0.95 })
    );
    orb.position.y = 6.2;
    gateGroup.add(orb);
    // 閉じたゲートの見た目: 灰色のバリア円盤と両側の柱
    const barrier = new THREE.Group();
    const barrierDisc = new THREE.Mesh(
      new THREE.CircleGeometry(4.3, 24),
      new THREE.MeshBasicMaterial({ color: 0x8a8f98, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })
    );
    barrierDisc.position.y = 3.4;
    barrier.add(barrierDisc);
    [-4.2, 4.2].forEach(px => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5.5, 0.5), sailMat(0x6b7078));
      post.position.set(px, 2.75, 0);
      barrier.add(post);
    });
    gateGroup.add(barrier);
    group.add(gateGroup);
    sailGateVisuals.push({
      def: gt, group: gateGroup, swirl, ringMat, pillar, pillarMat, orb, barrier,
      label: null, labelKey: '', phase: sailGateVisuals.length * 1.37,
    });
  });

  // 2026/12/09 追加(ボスラッシュ20連戦): 謎のゲート(金色の輪+柱+光の柱+光の玉)。
  // ステージ17クリア前は表示しない(表示切り替えは更新ループ側)。
  if (area.id === 4) {
    const gate = (typeof window !== 'undefined' && (window as any).BOSS_RUSH_GATE) || { x: 3000, z: 155 };
    const rushGroup = new THREE.Group();
    rushGroup.position.set(gate.x, 0, gate.z);
    rushGroup.rotation.y = Math.atan2(area.cx - gate.x, area.cz - gate.z);
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, emissive: 0xff9a2a, emissiveIntensity: 0.55, flatShading: true, roughness: 0.45 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.18, 8, 28), goldMat);
    ring.position.y = 2.8;
    rushGroup.add(ring);
    [-2.9, 2.9].forEach(px => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.0, 0.4), goldMat);
      post.position.set(px, 2.5, 0);
      rushGroup.add(post);
    });
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xffd97a, transparent: true, opacity: 0.26,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.4, 15, 14, 1, true), pillarMat);
    pillar.position.y = 7.5;
    rushGroup.add(pillar);
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.95 })
    );
    orb.position.y = 6.4;
    rushGroup.add(orb);
    const waterRing = new THREE.Mesh(
      new THREE.RingGeometry(3.4, 4.6, 26),
      new THREE.MeshBasicMaterial({ color: 0xffd97a, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })
    );
    waterRing.rotation.x = -Math.PI / 2;
    waterRing.position.y = 0.02;
    rushGroup.add(waterRing);
    rushGroup.visible = false;
    group.add(rushGroup);
    sailBossRushGateVisual = { group: rushGroup, ring, pillarMat, orb };

    // 2026/12/10 追加(無限の島): 霧の島(小さい島+回る霧の輪+淡い光の柱+縦穴)。
    // ステージ17クリア前は表示しない(表示切り替えは更新ループ側)。
    const pos = (typeof window !== 'undefined' && (window as any).INFINITE_ISLAND_POS) || { x: 3000, z: -290 };
    const fogGroup = new THREE.Group();
    fogGroup.position.set(pos.x, 0, pos.z);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x2e4a66, flatShading: true, roughness: 0.95 });
    const islandBase = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 9.5, 1.6, 9), rockMat);
    islandBase.position.y = 0.4;
    fogGroup.add(islandBase);
    const islandTop = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 7.0, 1.2, 9), rockMat);
    islandTop.position.y = 1.4;
    fogGroup.add(islandTop);
    const hole = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.6, 0.3, 12),
      new THREE.MeshBasicMaterial({ color: 0x060d18 })
    );
    hole.position.y = 2.05;
    fogGroup.add(hole);
    const fogRing = new THREE.Group();
    [0, 1, 2].forEach(i => {
      const fogBand = new THREE.Mesh(
        new THREE.RingGeometry(4.5 + i * 1.6, 6.4 + i * 1.6, 22),
        new THREE.MeshBasicMaterial({ color: 0xcfe6f5, transparent: true, opacity: 0.30 - i * 0.07, side: THREE.DoubleSide, depthWrite: false })
      );
      fogBand.rotation.x = -Math.PI / 2;
      fogBand.position.y = 2.3 + i * 0.9;
      fogRing.add(fogBand);
    });
    fogGroup.add(fogRing);
    const pillarMat2 = new THREE.MeshBasicMaterial({
      color: 0x9fd4f2, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const pillar2 = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 3.0, 16, 12, 1, true), pillarMat2);
    pillar2.position.y = 9;
    fogGroup.add(pillar2);
    fogGroup.visible = false;
    group.add(fogGroup);
    sailInfiniteIslandVisual = { group: fogGroup, fogRing, pillarMat: pillarMat2 };
  }

  // 渦潮ブースト (回る渦巻き。引きのカメラでも分かる大きさにする)
  SAIL_WHIRLPOOLS.filter(w => w.areaId === area.id).forEach(w => {
    const wgroup = new THREE.Group();
    wgroup.position.set(w.x, 0, w.z);
    const mats: any[] = [];
    const discMat = new THREE.MeshBasicMaterial({ color: 0x1f7fc4, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(SAIL_WHIRLPOOL_RADIUS + 1.2, 24), discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = -0.03;
    wgroup.add(disc);
    mats.push(discMat);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x0d4d80, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    const core = new THREE.Mesh(new THREE.CircleGeometry(1.6, 20), coreMat);
    core.rotation.x = -Math.PI / 2;
    core.position.y = -0.02;
    wgroup.add(core);
    mats.push(coreMat);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xeafcff, transparent: true, opacity: 0.9, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.3, 8, 28), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.05;
    wgroup.add(ring);
    mats.push(ringMat);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.22, 8, 24), ringMat);
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = 0.05;
    wgroup.add(ring2);
    const coneMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false });
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.8, 2.4, 4), coneMat);
      const ang = (i / 3) * Math.PI * 2;
      cone.position.set(Math.cos(ang) * 2.6, 0.1, Math.sin(ang) * 2.6);
      cone.rotation.x = -Math.PI / 2;
      cone.rotation.z = -ang;
      wgroup.add(cone);
    }
    mats.push(coneMat);
    group.add(wgroup);
    sailWhirlpoolVisuals.push({ def: w, group: wgroup, mats });
  });

  // 魚影スポット (波紋と、水面下を泳ぐ魚の影)
  SAIL_FISH_SPOTS.filter(s => s.areaId === area.id).forEach((spot, idx) => {
    const spotGroup = new THREE.Group();
    spotGroup.position.set(spot.x, 0, spot.z);
    const ripples: any[] = [];
    for (let i = 0; i < 2; i++) {
      const rip = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 18),
        new THREE.MeshBasicMaterial({ color: 0xeafcff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
      rip.rotation.x = -Math.PI / 2;
      rip.position.y = -0.03;
      spotGroup.add(rip);
      ripples.push(rip);
    }
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.85, 12),
      new THREE.MeshBasicMaterial({ color: 0x0d3049, transparent: true, opacity: 0.4, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(1.5, 0.6, 1);
    shadow.position.y = -0.08;
    spotGroup.add(shadow);
    group.add(spotGroup);
    sailFishSpotVisuals.push({ def: spot, ripples, shadow, phase: idx * 1.7 + area.id });
  });

  // 漂流物 (木箱と樽。触れると拾える)
  SAIL_DRIFT_SPOTS.filter(d => d.areaId === area.id).forEach(d => {
    const mesh = new THREE.Group();
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), sailMat(0xb5854a));
    crate.position.y = 0.1;
    mesh.add(crate);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.8, 8), sailMat(0x9a6a3a));
    barrel.position.set(0.85, 0.05, 0.3);
    barrel.rotation.z = Math.PI / 2;
    mesh.add(barrel);
    mesh.position.set(d.x, 0, d.z);
    group.add(mesh);
    sailDriftStates.push({ def: d, mesh, taken: false, respawnAt: 0, x: d.x, z: d.z });
  });

  // 敵船 (2026/12/06 追加): 海上に漂う海賊船。触れると通常戦闘が始まる
  SAIL_ENEMY_SHIPS.filter(s => s.areaId === area.id).forEach(def => {
    const mesh = buildSailEnemyShipMesh(!!def.big);
    group.add(mesh);
    const state: SailEnemyShipState = {
      def, mesh, label: null, mode: 'patrol', modeAt: 0, respawnAt: 0,
      immunityUntil: 0, x: def.x, z: def.z, heading: 0, patrolT: 0, chaseSpeedNow: 0, leaveHeading: 0,
      partyIdx: sailPickSeaParty(area.id, Math.random, !!def.big), labelKey: '',
      notice: null, noticeAt: 0,
    };
    sailRefreshEnemyShipLabel(state);
    sailEnemyShips.push(state);
  });

  // 海の巨大生物 (2026/12/08 追加)
  SAIL_GIANTS.filter(g => g.areaId === area.id).forEach(def => {
    const mesh = buildSailGiantMesh(def);
    mesh.position.set(def.homeX, 0, def.homeZ);
    group.add(mesh);
    sailGiants.push({
      def, mesh, x: def.homeX, z: def.homeZ, heading: Math.random() * Math.PI * 2,
      mode: 'wander', modeAt: 0, phase: Math.random() * Math.PI * 2,
      spoutAt: 0, spoutUntilSailTime: 0, spoutStartSailTime: 0, chaseAt: 0, escapeHold: 0, cooldownUntil: 0, lastNow: 0,
    });
  });

  // 海のお宝 (2026/12/08 追加): 金色に光る目印
  SAIL_TREASURES.filter(t => t.areaId === area.id).forEach(def => {
    const g = new THREE.Group();
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xffd35a, emissive: 0xcc8800, emissiveIntensity: 0.7, roughness: 0.3 }));
    orb.position.y = 0.7;
    g.add(orb);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.14, 8, 20),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.8 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.15;
    g.add(ring);
    g.position.set(def.x, 0, def.z);
    // 2026/12/10 追加(お宝地図): 地図を手に入れるまで現地の光は出さない
    g.visible = !sailTreasureCollected(def.id) && sailTreasureMapOwned(def.id);
    group.add(g);
    sailTreasures.push({ def, mesh: g });
  });

  group.visible = false;
  islandScene.add(group);
  return group;
}

/** 巨大生物のモデルを作る (全部プリミティブの組み合わせ) */
function buildSailGiantMesh(def: SailGiantDef): any {
  const g = new THREE.Group();
  if (def.kind === 'whale') {
    const bodyMat = sailMat(0x5a7fa8);
    const bellyMat = sailMat(0xd8e8f2);
    const body = new THREE.Mesh(new THREE.SphereGeometry(3.2, 18, 12), bodyMat);
    body.scale.set(1, 0.62, 2.1);
    body.position.y = -0.5;
    g.add(body);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(2.9, 16, 10), bellyMat);
    belly.scale.set(0.92, 0.5, 1.9);
    belly.position.y = -0.95;
    g.add(belly);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(1.7, 2.6, 4), bodyMat);
    tail.scale.set(1.6, 0.25, 1);
    tail.rotation.x = Math.PI / 2;
    tail.position.set(0, 0.1, 7.2);
    g.add(tail);
    [-1, 1].forEach(side => {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.2, 4), bodyMat);
      fin.scale.set(1, 0.2, 1);
      fin.rotation.z = side * 1.2;
      fin.position.set(side * 3.1, -0.6, -1.2);
      g.add(fin);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), sailMat(0x1a2430));
      eye.position.set(side * 2.2, 0.15, -4.6);
      g.add(eye);
    });
    // 潮吹き (普段は隠す。userData.spout で出し入れする)
    const spout = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.32 - i * 0.03, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xeaf7ff, transparent: true, opacity: 0.85 }));
      drop.position.set((Math.random() - 0.5) * 0.7, i * 0.55, (Math.random() - 0.5) * 0.7);
      spout.add(drop);
    }
    spout.position.set(0, 1.2, -3.4);
    spout.visible = false;
    g.add(spout);
    g.userData.spout = spout;
    g.userData.tail = tail;
  } else if (def.kind === 'jelly') {
    // 2026/12/12 見た目改善(実機指摘「クラゲなの?」): 半球だけでは氷山に見えたため、
    // 傘のふちのフリル・光る芯・水面に広がる触手と波紋・発光の脈動で
    // クラゲだと一目で分かる形にした。出現・挙動・報酬は不変。
    const bellMats = [0x6fd3ff, 0xff9fd0].map(color => new THREE.MeshStandardMaterial({
      color, transparent: true, opacity: 0.52, roughness: 0.25,
      emissive: color, emissiveIntensity: 0.35,
    }));
    const rimMats = [0x38b6e8, 0xff7fb8].map(color => new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.9,
    }));
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff3b8, transparent: true, opacity: 0.95 });
    const tentMats = [0x7fd4f5, 0xffa8cf].map(color => new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.75,
    }));
    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0xbfeaff, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false,
    });
    const jellies: any[] = [];
    for (let i = 0; i < 9; i++) {
      const j = new THREE.Group();
      const r = 1.25 + (i % 3) * 0.5;
      const ci = i % 2;
      // 傘: 水面より上に持ち上げ、少し縦長にしてクラゲの形にする
      const bell = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), bellMats[ci]);
      bell.scale.y = 1.18;
      bell.position.y = 0.12;
      j.add(bell);
      // 傘のふちのフリル (波打つ輪)
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.97, r * 0.13, 8, 28), rimMats[ci]);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.12 - r * 0.3;
      rim.scale.z = 0.55;
      j.add(rim);
      // 光る芯 (傘の透け越しに見える)
      const core = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 12, 10), coreMat);
      core.scale.y = 1.25;
      core.position.y = 0.12 + r * 0.28;
      j.add(core);
      // 傘の模様の斑点
      for (let d = 0; d < 6; d++) {
        const ang = (d / 6) * Math.PI * 2 + i;
        const spot = new THREE.Mesh(new THREE.SphereGeometry(r * 0.1, 8, 6), rimMats[ci]);
        spot.position.set(Math.cos(ang) * r * 0.72, 0.12 + r * 0.62, Math.sin(ang) * r * 0.72);
        j.add(spot);
      }
      // 口腕: 傘の中心から垂れる太い触手 (水面の上まで見える)
      for (let t = 0; t < 4; t++) {
        const ang = (t / 4) * Math.PI * 2 + 0.4;
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.09, r * 0.04, r * 1.15, 6), tentMats[ci]);
        arm.position.set(Math.cos(ang) * r * 0.3, -r * 0.42, Math.sin(ang) * r * 0.3);
        arm.rotation.set(Math.sin(ang) * 0.35, 0, -Math.cos(ang) * 0.35);
        j.add(arm);
      }
      // 触手: 傘のふちから水面に広がって漂う (海面は不透明なので水面上で見せる)
      for (let t = 0; t < 8; t++) {
        const ang = (t / 8) * Math.PI * 2 + i * 0.3;
        const len = r * (1.15 + (t % 3) * 0.3);
        const tent = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.06, r * 0.02, len, 5), tentMats[ci]);
        tent.position.set(Math.cos(ang) * (r + len * 0.32), -r * 0.34, Math.sin(ang) * (r + len * 0.32));
        tent.rotation.set(Math.sin(ang) * 1.02, 0, -Math.cos(ang) * 1.02);
        j.add(tent);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(r * 0.07, 8, 6), rimMats[ci]);
        tip.position.set(Math.cos(ang) * (r + len * 0.78), -r * 0.3, Math.sin(ang) * (r + len * 0.78));
        j.add(tip);
      }
      // 水面の波紋
      const ripple = new THREE.Mesh(new THREE.RingGeometry(r * 1.25, r * 1.45, 32), rippleMat);
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.y = -r * 0.36;
      j.add(ripple);
      const ang = (i / 9) * Math.PI * 2;
      const dist = i === 0 ? 0 : 4.5 + (i % 3) * 2.2;
      j.position.set(Math.cos(ang) * dist, 0.35, Math.sin(ang) * dist);
      j.userData.baseY = 0.35;
      j.userData.phase = i * 0.9;
      j.userData.ripple = ripple;
      j.userData.core = core;
      g.add(j);
      jellies.push(j);
    }
    // 夕方・夜に群れ全体を照らす光 (脈動は更新側)
    const glowLight = new THREE.PointLight(0x7fd4ff, 0, 34);
    glowLight.position.y = 2.2;
    g.add(glowLight);
    g.userData.jellies = jellies;
    g.userData.bellMats = bellMats;
    g.userData.coreMat = coreMat;
    g.userData.glowLight = glowLight;
  } else if (def.kind === 'turtle') {
    const shellMat = sailMat(0x5a7a4a);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(6.5, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), shellMat);
    shell.scale.set(1, 0.55, 1.15);
    shell.position.y = -0.6;
    g.add(shell);
    // 甲羅の上の小さな島
    const sand = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.0, 0.7, 14), sailMat(0xe8d8a8));
    sand.position.y = 2.6;
    g.add(sand);
    const grass = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.2, 0.5, 14), sailMat(0x77b255));
    grass.position.y = 3.1;
    g.add(grass);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 2.2, 7), sailMat(0x8a6a3a));
    trunk.position.set(0.8, 4.3, 0.4);
    trunk.rotation.z = 0.25;
    g.add(trunk);
    for (let i = 0; i < 5; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.4, 4), sailMat(0x4a9a4a));
      const ang = (i / 5) * Math.PI * 2;
      leaf.position.set(0.8 + Math.cos(ang) * 1.0, 5.6, 0.4 + Math.sin(ang) * 1.0);
      leaf.rotation.set(Math.sin(ang) * 1.1, 0, -Math.cos(ang) * 1.1);
      g.add(leaf);
    }
    // 甲羅の島の桟橋 (2026/12/10 追加・実機指摘: 本格的に入りたい)。
    // しっぽ側 (+z) から沖へ板を伸ばし、上陸地点が分かる目印にする
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 4.8), sailMat(0x9a7448));
    pier.position.set(0, 0.15, 9.1);
    g.add(pier);
    [[-0.7, 7.2], [0.7, 7.2], [-0.7, 10.9], [0.7, 10.9]].forEach(([px, pz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 6), sailMat(0x6a4c2c));
      post.position.set(px, -0.3, pz);
      g.add(post);
    });
    // 桟橋の根元のランタン (上陸地点の目印)
    const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.7, 6), sailMat(0x5a4230));
    lampPole.position.set(1.15, 1.6, 6.6);
    g.add(lampPole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd98a }));
    lamp.position.set(1.15, 2.55, 6.6);
    g.add(lamp);
    // 初回報酬の宝箱 (受け取ったら消える。表示は更新側で切り替える)
    const chest = new THREE.Group();
    const chestBox = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.65), sailMat(0x8a5a2b));
    chestBox.position.y = 0.28;
    chest.add(chestBox);
    const chestLid = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.2, 0.7), sailMat(0xa8743a));
    chestLid.position.y = 0.62;
    chest.add(chestLid);
    const chestBand = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.8, 0.72), sailMat(0xf2c14e));
    chestBand.position.y = 0.4;
    chest.add(chestBand);
    chest.position.set(-1.9, 3.35, -1.1);
    chest.rotation.y = 0.5;
    // 受け取り済みで海域に入ったときは最初から出さない(取得包絡を再生しない)
    const turtleFlags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
      : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
    chest.visible = !turtleFlags.giantTurtleLanded;
    chest.userData.turtleChestBaseY = 3.35;
    g.add(chest);
    g.userData.turtleChest = chest;
    const head = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 10), sailMat(0x8aa86a));
    head.position.set(0, 0.2, -8.2);
    g.add(head);
    [-1, 1].forEach(side => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), sailMat(0x1a2430));
      eye.position.set(side * 0.75, 0.55, -8.9);
      g.add(eye);
      [-3.4, 3.6].forEach(fz => {
        const flip = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.8, 4), sailMat(0x6a8a55));
        flip.scale.set(1, 0.18, 1);
        flip.rotation.z = side * 1.35;
        flip.position.set(side * 6.4, -0.7, fz);
        g.add(flip);
      });
    });
  } else {
    // 巨大な影: 水面下の大きな影と背びれだけが見える
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(7.5, 20),
      new THREE.MeshBasicMaterial({ color: 0x0a1420, transparent: true, opacity: 0.55, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(0.8, 1.6, 1);
    shadow.position.y = -0.25;
    g.add(shadow);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.6, 4), sailMat(0x24344a));
    fin.scale.set(0.25, 1, 1);
    fin.rotation.x = -0.35;
    fin.position.set(0, 0.9, -2.5);
    g.add(fin);
    g.userData.fin = fin;
    g.userData.shadowMesh = shadow;
  }
  return g;
}

function buildSailSea(): void {
  if (sailSeaBuilt) return;
  sailSeaBuilt = true;
  SAIL_AREAS.forEach(area => {
    sailAreaGroups.set(area.id, buildSailAreaGroup(area));
  });
  sailRefreshHiddenIsland(true);
}

/** 現在の海域のグループだけを見せる */
function sailApplyAreaVisibility(): void {
  sailAreaGroups.forEach((group, id) => {
    group.visible = sailingActive && id === sailCurrentAreaId;
  });
}

/** 発見ブレンドを目標へ進める (1.4秒で霧が晴れる。発見判定は即時のまま) */
function sailHiddenIslandRevealStep(blend: number, target: number, dt: number): number {
  const step = Math.max(0, dt) / 1.4;
  return target > blend ? Math.min(target, blend + step) : Math.max(target, blend - step);
}

/** ブレンドを見た目へ反映する (霧は薄れて広がり、島は少し浮き上がる) */
function sailApplyHiddenIslandBlend(): void {
  const blend = sailHiddenIslandBlend ?? sailHiddenIslandBlendTarget;
  const eased = blend * blend * (3 - 2 * blend);
  if (sailHiddenIslandGroup) {
    sailHiddenIslandGroup.visible = blend > 0;
    sailHiddenIslandGroup.position.y = -0.35 * (1 - eased);
  }
  if (sailHiddenFogGroup) {
    sailHiddenFogGroup.visible = blend < 1;
    const fogScale = 1 + 0.35 * eased;
    sailHiddenFogGroup.scale.set(fogScale, 1, fogScale);
    sailHiddenFogGroup.traverse((o: any) => {
      if (o && o.material && typeof o.material.opacity === 'number') {
        o.material.opacity = 0.5 * (1 - eased);
      }
    });
  }
}

/**
 * ステージ11の島影と霧の表示を、発見状態に合わせて切り替える。
 * 2026/12/16 修正(モーション点検ループ17): 近づいて発見した瞬間に
 * 霧が二値で消え島が二値で現れていた。発見・上陸判定は即時のまま、
 * 見た目だけ1.4秒で晴らす(構築・出航時の反映は instant で即時)。
 */
function sailRefreshHiddenIsland(instant: boolean = false): void {
  sailHiddenIslandBlendTarget = sailIsStage11Visible() ? 1 : 0;
  if (instant || sailHiddenIslandBlend === null) {
    sailHiddenIslandBlend = sailHiddenIslandBlendTarget;
  }
  sailApplyHiddenIslandBlend();
}

/** 発見ブレンドを進める (updateSailing から stepDt で呼ぶ。停止中は進まない) */
function sailUpdateHiddenIslandReveal(stepDt: number): void {
  if (sailHiddenIslandBlend === null
    || sailHiddenIslandBlend === sailHiddenIslandBlendTarget) return;
  sailHiddenIslandBlend = sailHiddenIslandRevealStep(
    sailHiddenIslandBlend, sailHiddenIslandBlendTarget, stepDt);
  sailApplyHiddenIslandBlend();
}

/** ゲートの見た目を開閉状態に合わせる (開いている=水色で回る、閉じている=灰色で静止) */
/** ゲートの行き先ラベル (敵船ラベルと同じキャンバススプライト方式) */
function sailRefreshGateLabel(v: SailGateVisual): void {
  const toArea = sailAreaById(v.def.toAreaId);
  const open = sailIsAreaOpen(toArea);
  const key = `${toArea.name}:${open ? 'open' : `locked${toArea.unlockStageNo}`}`;
  if (v.label && v.labelKey === key) return;
  v.labelKey = key;
  const canvas = document.createElement('canvas');
  canvas.width = 360; canvas.height = 120;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(24,20,28,0.82)';
    const r = 18;
    ctx.beginPath();
    ctx.moveTo(r, 6); ctx.lineTo(360 - r, 6); ctx.quadraticCurveTo(354, 6, 354, r);
    ctx.lineTo(354, 114 - r); ctx.quadraticCurveTo(354, 114, 360 - r, 114);
    ctx.lineTo(r, 114); ctx.quadraticCurveTo(6, 114, 6, 114 - r);
    ctx.lineTo(6, r); ctx.quadraticCurveTo(6, 6, r, 6);
    ctx.fill();
    ctx.strokeStyle = open ? '#57d8ff' : '#9aa0a8';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const line1 = open ? `${toArea.name}へ` : toArea.name;
    let fontPx = 34;
    ctx.font = `bold ${fontPx}px sans-serif`;
    while (ctx.measureText(line1).width > 330 && fontPx > 20) {
      fontPx -= 2;
      ctx.font = `bold ${fontPx}px sans-serif`;
    }
    ctx.fillText(line1, 180, open ? 62 : 44);
    if (!open) {
      ctx.fillStyle = '#ffd97a';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(`ステージ${toArea.unlockStageNo}で開く`, 180, 86);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  if (!v.label) {
    v.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    v.label.scale.set(5.6, 1.87, 1);
    v.label.position.set(0, 8.4, 0);
    v.group.add(v.label);
  } else {
    if (v.label.material.map) v.label.material.map.dispose();
    v.label.material.map = tex;
    v.label.material.needsUpdate = true;
  }
}

function sailRefreshGateVisuals(): void {
  sailGateVisuals.forEach(v => {
    const open = sailIsAreaOpen(sailAreaById(v.def.toAreaId));
    v.ringMat.color.setHex(open ? 0x9fe8ff : 0x8a8f98);
    v.ringMat.opacity = open ? 0.75 : 0.4;
    // 開いたゲートは光の柱と光の玉、閉じたゲートはバリアを見せる
    if (v.pillar) v.pillar.visible = open;
    if (v.orb) v.orb.visible = open;
    if (v.barrier) v.barrier.visible = !open;
    sailRefreshGateLabel(v);
  });
}

/* ---------------------------------------------------------
   出航・帰港・上陸・海域遷移
--------------------------------------------------------- */
function sailBoat(): any {
  return (typeof islandPort !== 'undefined' && islandPort && islandPort.userData)
    ? islandPort.userData.boat : null;
}

/** オールの姿勢を船へ反映する (models-scenery.ts が付けた boat.userData.oars を回す) */
function sailApplyOarPose(boat: any, phase: number, amp: number): void {
  const oars = boat && boat.userData ? boat.userData.oars : null;
  if (!Array.isArray(oars)) return;
  const stroke = sailOarStroke(phase, amp);
  oars.forEach((oar: any) => {
    if (!oar || !oar.pivot) return;
    oar.pivot.rotation.y = oar.side * stroke.swing;
    oar.pivot.rotation.z = -oar.side * stroke.dip;
  });
}

function sailFadeEl(): any {
  return document.getElementById('opening-fade');
}

/**
 * フェード操作の世代番号。フェードアウトの後始末 (rAF / 保険タイマー) が、
 * 後から始まった新しいフェードインを打ち消さないようにするための印。
 */
let sailFadeSeq = 0;

/** 画面を黒くする (出発カットシーンと同じ opening-fade の作法) */
/** 2026/12/16 修正(モーション点検ループ27): 帰港・ゲート・直接移動・
 * ボスラッシュ/無限入場・上陸の暗転待ち(380/560ms)が実時間だったため、
 * 押した直後に縦持ち/タブ非表示にすると遷移と到着案内が全部ゲート裏で
 * 終わり、戻ったときには別の場所に立っていた。村の出入り(ループ17)と
 * 同じ共通保留タイマーで待ちを消費しない(待ち時間・遷移内容は不変)。
 * 抽出環境(vm)で保留タイマーが無い場合は従来の setTimeout に落ちる。 */
function sailScheduleTransition(fn: () => void, waitMs: number): void {
  // 2026/12/26修正(周DL): 暗転待ちの間にセーブが置き換わったら、
  // 置き換え前の上陸・帰港・ゲート入場・直接移動を置き換え後の
  // 冒険へ成立させない。暗転だけは必ず解除する(待ち時間は不変)。
  const epochAtTransition = typeof sailSaveEpoch !== 'undefined' ? sailSaveEpoch : 0;
  const run = () => {
    if ((typeof sailSaveEpoch !== 'undefined' ? sailSaveEpoch : 0) !== epochAtTransition) {
      sailFadeFromBlack(450);
      return;
    }
    fn();
  };
  const schedule = (window as any).scheduleHeldTimeout as
    ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
  if (typeof schedule === 'function') schedule(run, waitMs);
  else setTimeout(run, waitMs);
}

function sailFadeToBlack(ms: number): void {
  const fadeEl = sailFadeEl();
  if (!fadeEl) return;
  sailFadeSeq++; // 進行中のフェードアウトの後始末を無効化する
  const seq = sailFadeSeq;
  fadeEl.style.display = 'block';
  fadeEl.style.transition = 'none';
  fadeEl.classList.add('hidden'); // 透明な状態から確実に開始する
  void fadeEl.offsetHeight; // 強制リフロー
  fadeEl.style.transition = `opacity ${ms}ms ease`;
  requestAnimationFrame(() => {
    if (seq === sailFadeSeq) fadeEl.classList.remove('hidden'); // 黒くフェードイン
  });
}

/**
 * 黒から戻す。到着遷移の仕様として、暗転は必ず解除されることを保証する:
 * rAF が回らない環境 (タブ非表示・極端な低FPS) でも保険タイマーが
 * hidden を付けて透明へ戻すため、黒画面のまま固まることはない。
 */
function sailFadeFromBlack(ms: number): void {
  const fadeEl = sailFadeEl();
  if (!fadeEl) return;
  sailFadeSeq++;
  const seq = sailFadeSeq;
  fadeEl.style.display = 'block';
  fadeEl.style.transition = 'none';
  fadeEl.classList.remove('hidden');
  void fadeEl.offsetHeight;
  fadeEl.style.transition = `opacity ${ms}ms ease`;
  requestAnimationFrame(() => {
    if (seq === sailFadeSeq) fadeEl.classList.add('hidden');
  });
  // 保険: rAF が発火しなくても、フェード時間+αで必ず透明へ戻す
  setTimeout(() => {
    if (seq === sailFadeSeq) fadeEl.classList.add('hidden');
  }, ms + 250);
}

/**
 * 航行カメラを目標構図へ即座に合わせる。出航時と海域ゲート通過時に使い、
 * 遠くからカメラが飛んでくる遷移を見せない (近いカメラでは特に目立つため)。
 */
function sailSnapCameraToFrame(): void {
  const boat = sailBoat();
  if (!boat || typeof islandCamera === 'undefined' || !islandCamera) return;
  const frame = sailCameraFrame(boat.position.x, boat.position.z, sailCamYaw, islandCamera.aspect, sailCamZoom);
  islandCamera.position.set(frame.x, frame.y, frame.z);
  islandCamera.lookAt(frame.lookX, frame.lookY, frame.lookZ);
  const wantFov = (typeof (window as any).getPortraitFov === 'function')
    ? (window as any).getPortraitFov(frame.fov, islandCamera.aspect)
    : frame.fov;
  if (Math.abs(islandCamera.fov - wantFov) > 0.01) {
    islandCamera.fov = wantFov;
    islandCamera.updateProjectionMatrix();
  }
}

/**
 * 航行モードに入る。ステージ選択の「船で出航する」から呼ばれる。
 * 出航は船の停泊港 (最後に上陸した港) から始まる (2026/12/07)。
 * startStageNo を渡すとその港から始める (海図からの直接移動用)。
 */
/** 現在の海域の船移動BGMを流す (2026/12/08 追加)。同じ曲なら再開しない(playBgm側で判定)。 */
function sailPlayAreaBgm(): void {
  if (typeof playBgm !== 'function' || typeof getSailBgm !== 'function') return;
  // PeriTune の曲は .bin(エンコード済み)で同梱。復号は playBgm 側で行う。
  playBgm(getSailBgm(sailCurrentAreaId));
}

/**
 * 航行用の確認ダイアログを全部閉じる (2026/12/25 周BH)。
 * ダイアログは中央パネルだけで全画面を覆わないため、表示中でも
 * 航行HUDの「港にもどる」「海図」ボタンが押せる。遷移側が
 * sail-treasure / sail-turtle / sail-land-locked を閉じ漏らして
 * おり、島に戻った後・海図の上にダイアログが残って、お宝引き上げを
 * 島から実行できてしまっていた。開くIDを増やしたらここにも足す。
 */
const SAIL_DIALOG_IDS = [
  'sail-land', 'sail-land-locked', 'sail-home',
  'sail-treasure', 'sail-turtle', 'sail-fasttravel',
  // 2026/12/26追加(周CJ): 航行中に sailing.ts の外で開く確認も同じ。
  // 中央パネルの脇から航行HUDが押せるため、帰港・海図・直接移動の
  // 後にも残ると、別の場所からゲート入場・クジラ戦を始められてしまう。
  // 胃袋案内 (emergency-food-buy 等) は閉じると進行フラグが残るため入れない。
  'boss-rush-gate', 'infinite-island-gate',
  'infinite-island-checkpoint', 'field-battle-whale',
];
function sailCloseDialogs(): void {
  if (typeof (window as any).closeConfirmDialog !== 'function') return;
  SAIL_DIALOG_IDS.forEach(id => (window as any).closeConfirmDialog(id));
}

function startSailing(startStageNo?: number): void {
  if (sailingActive || sailTransitioning) return;
  if (!isSailingUnlocked()) {
    if (typeof showToast === 'function') showToast('船移動は ステージ1をクリアすると 解放されるよ');
    return;
  }
  const boat = sailBoat();
  if (!boat) return;
  // 島の桟橋で釣り待機中にメニューから出航しても、釣り状態と
  // カメラの寄りを航行・帰島後へ持ち越さない。
  if (typeof cancelFishing === 'function') cancelFishing();
  if (typeof (window as any).resetIslandFishingCameraFocus === 'function') {
    (window as any).resetIslandFishingCameraFocus();
  }
  // 出航時点で発見記録を進行記録とそろえる (クリア直後の出航でも
  // クリア済みの島が「？？？」にならないように)
  backfillSailVisitedPorts();
  // 出航する港を決める。希望の港 (ステージ選択で選んだ島・直接移動先) が
  // 使えるならそこ、使えない状態 (港でない・未発見・海域が閉じている等)
  // なら停泊港、それも駄目なら拠点の島から始める
  const departureStageNo = sailPickDepartureStageNo(startStageNo, sailShipDockStageNo, sailIsShipDockUsable);
  const departurePort = sailPortByStage(departureStageNo);
  sailShipDockStageNo = departureStageNo;
  // 2026/12/09 追加: 初回出航の案内は出航した時点で役目を終える (セーブにも残す)
  if (!sailDepartedOnce) {
    sailDepartedOnce = true;
    sailHideFirstDepartGuide();
    if (typeof saveGame === 'function') saveGame(false);
  }
  if (typeof closeStageSelectScreen === 'function') closeStageSelectScreen();
  ['takeo-talk-hint','mukimuki-talk-hint','villager-talk-hint'].forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
  const io = document.getElementById('island-overlay');
  if (io) io.style.display = 'flex';

  // 2026/12/08 追加(音): 出航の汽笛 (効果音ラボ「大型船の汽笛」)
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.shipWhistle === 'function') (window as any).SFX.shipWhistle();
  buildSailSea();
  sailCurrentAreaId = departurePort ? departurePort.areaId : 1;
  sailMarkAreaRevealed(sailCurrentAreaId);
  // 2026/12/10 追加(お宝地図): 条件を満たし済みの地図を出航時に付与する
  sailCheckTreasureMapGrants();
  sailRefreshGateVisuals();
  sailRefreshHiddenIsland(true); // 出航時は発見状態を即時反映(晴れる演出は発見時だけ)
  sailApplyAreaVisibility();

  // 船を港 (islandPort の子) から島シーン直下へ移し、ワールド変換を保ったまま
  // 操作対象にする。見た目 (成長段階・パーツ) は同じ船オブジェクトなので
  // 二重管理にならない。帰港時に控えたローカル変換へそのまま戻す。
  sailBoatHome = {
    pos: boat.position.clone(),
    rot: boat.rotation.clone(),
    scale: boat.scale.clone(),
  };
  islandScene.attach(boat);
  // 航行中は船を少し大きく見せる (帰港時に sailBoatHome.scale へ戻る)
  boat.scale.multiplyScalar(SAIL_BOAT_SCALE);
  sailOarPhase = 0;
  sailOarAmp = 0;
  const boatWorld = new THREE.Vector3();
  boat.getWorldPosition(boatWorld);
  SAIL_HOME_DOCK.x = boatWorld.x;
  SAIL_HOME_DOCK.z = boatWorld.z;
  // 船首 (-z ローカル) が沖を向いている状態から、進行方向の規約へ変換する
  sailHeading = boat.rotation.y + Math.PI;
  if (departurePort) {
    // 停泊港から出航する: 船をその港の桟橋の先へ移し、船首は沖向きにする。
    // 船のオブジェクトは拠点の港から移してきたものなので、帰港時の復元
    // (sailBoatHome) はそのまま効く
    const arrival = sailPortArrival(departurePort);
    boat.position.set(arrival.x, 0, arrival.z);
    sailHeading = arrival.heading;
  }
  sailSpeed = 0;
  sailTurnVel = 0;
  sailInputVecX = 0;
  sailInputVecZ = 0;
  sailCamYaw = sailHeading;
  sailTime = 0;
  // 前の航行で積んだ凍結分を持ち越さない(出航直後の猶予等へ誤って上乗せしない)
  sailUiFrozenMs = 0;
  sailWhirlpoolState = sailWhirlpoolInitialState();
  sailBoostFx = 0;
  sailPromptTarget = null;
  sailDeclinedKey = null;
  sailPrevBoatX = null;
  sailPrevBoatZ = null;
  sailActualSpeedEma = 0;
  sailHomeArmed = false; // 港を離れるまでは帰港確認を出さない (出航直後に誤って出ないように)
  // 2026/12/10 追加: 出航した港の上陸確認も、港を離れるまでは出さない
  // (出航直後に「上陸しますか？」と聞かれるのを防ぐ。離れれば通常どおり聞く)
  if (departurePort) sailDeclinedKey = sailPromptKeyFor(departurePort);
  sailResetBigShipPresence(); // 大きな強敵船の気配は出航ごとに初期化する

  // フォグとカメラの遠方は航行用に広げ、終わったら控えた値へ戻す
  if (islandScene.fog) {
    sailSavedFog = { near: islandScene.fog.near, far: islandScene.fog.far };
  }
  sailSavedCamFar = islandCamera.far;
  islandCamera.far = 600;
  islandCamera.updateProjectionMatrix();

  // 航行中は島メニュー (島の別導線) を開けないようにする
  const menuButtons = document.getElementById('island-menu-buttons');
  if (menuButtons) {
    sailMenuButtonsDisplay = menuButtons.style.display;
    menuButtons.style.display = 'none';
  }
  const hud = document.getElementById('sailing-hud');
  if (hud) hud.style.display = 'block';
  // 航行中は「はなす」ボタンを隠し、操作ヒントは出航直後の数秒だけ出す
  sailSetMobileActionHidden(true);
  sailShowHintBriefly();

  // 航行中は主人公を映さない (船だけが主役の画にする)。元の表示状態を控え、
  // 帰港・上陸で endSailingMode が戻す。
  if (typeof islandPlayer !== 'undefined' && islandPlayer) {
    sailSavedHeroVisible = islandPlayer.visible !== false;
    islandPlayer.visible = false;
  }

  // 航跡と船首・船尾の泡を用意する (2026/12/06)
  sailEnsureWake();
  sailWakePoints = [];
  sailWakeLastAt = 0; // sailTime基準に合わせ、出航直後から航跡を出せるようにする
  sailBoostSprayLastAt = -1; // sailTimeは出航で0へ戻るため水しぶきの発生時刻も戻す
  if (sailBowFoamL && sailBowFoamL.parent !== boat) boat.add(sailBowFoamL);
  if (sailBowFoamR && sailBowFoamR.parent !== boat) boat.add(sailBowFoamR);
  if (sailSternFoam && sailSternFoam.parent !== boat) boat.add(sailSternFoam);
  // 倒した敵船は、次の出航までに時間が過ぎていれば再出現させる
  {
    const now0 = performance.now();
    sailEnemyShips.forEach(s => {
      if (s.mode === 'gone' && now0 >= s.respawnAt) s.respawnAt = now0;
      // 出航し直したら追跡は仕切り直す (巡回へ戻る動きから始める)
      if (s.mode === 'chase') s.mode = 'return';
    });
  }

  sailingActive = true;
  sailPlayAreaBgm();
  sailApplyAreaVisibility();
  sailRefreshIslandConcealment();
  sailSnapCameraToFrame(); // 出航の最初の1フレームから船のすぐ後ろの構図にする
  // 出航直後に敵船と接触して即戦闘にならないよう、少しだけ猶予を付ける
  sailEnemyShips.forEach(s => { s.immunityUntil = Math.max(s.immunityUntil, performance.now() + 3000); });
  if (typeof showToast === 'function') {
    showToast(departurePort
      ? `⛵ 「${departurePort.name}」の港から出航！ 島に近づくと上陸できるよ`
      : '⛵ 出航！ 島に近づくと上陸できるよ。港にもどると無料で帰れる');
  }
}

/** 航行モードを終える (船・カメラ・フォグ・HUD をすべて元に戻す) */
function endSailingMode(restoreHeroToPort: boolean): void {
  if (!sailingActive) return;
  sailingActive = false;
  // 航行を終えたら凍結分は捨てる(次の出航の期限へ持ち越さない)
  sailUiFrozenMs = 0;
  // 2026/12/09 修正: 帰港・全滅/リタイアで島へ戻る経路は openIslandOverlay を
  // 通らないため、島のBGMへ切り替わらず船の曲が鳴り続けていた。
  // 島へ戻る終わり方 (restoreHeroToPort) のときだけ島の曲へ戻す
  // (上陸時は setupStage 側がステージの曲を流すのでここでは触らない)。
  if (restoreHeroToPort && typeof playBgm === 'function' && typeof BGM_PATHS !== 'undefined' && BGM_PATHS.island) {
    playBgm(BGM_PATHS.island);
  }
  // 航行中に表示していたダッシュゲージを島に残さない (陸側の更新で再表示される)
  const dashBadge = document.getElementById('dash-stamina-badge');
  if (dashBadge) { dashBadge.style.display = 'none'; dashBadge.dataset.dashing = 'false'; }
  // 海図が開いたまま航行が終わる経路でも、画面に残さない
  if (sailChartOpen) closeSeaChart();
  sailTransitioning = false;
  seaBattlePending = false;
  sailSpeed = 0;
  // 航跡と泡を消す (2026/12/06)
  sailWakePoints = [];
  if (sailWakeMesh) sailWakeMesh.visible = false;
  if (sailBowFoamL) sailBowFoamL.material.opacity = 0;
  if (sailBowFoamR) sailBowFoamR.material.opacity = 0;
  if (sailSternFoam) sailSternFoam.material.opacity = 0;
  // ブースト演出も消す (FOV・スピードライン・水しぶきを航行終了後に残さない)
  sailBoostFx = 0;
  if (sailBoostSpray) sailBoostSpray.visible = false;
  sailApplyBoostSpeedLines();
  sailPromptTarget = null;
  sailDeclinedKey = null;
  sailHomeArmed = false;
  sailTurtleWalkActive = false; // 甲羅の島の歩行状態を残さない (主人公の表示は下で戻す)
  sailUpdatePromptButton(null);
  sailResetBigShipPresence(); // 気配の暗転とセリフを島に残さない
  sailCancelSeaFishing();
  // 航行用の確認ダイアログが開いたままなら閉じる (島に戻った後に残さない)
  sailCloseDialogs();
  sailCurrentAreaId = 1;
  sailApplyAreaVisibility();

  const boat = sailBoat();
  if (boat && sailBoatHome) {
    if (typeof islandPort !== 'undefined' && islandPort) islandPort.add(boat);
    boat.position.copy(sailBoatHome.pos);
    boat.rotation.copy(sailBoatHome.rot);
    boat.scale.copy(sailBoatHome.scale);
    sailApplyOarPose(boat, 0, 0); // 停泊中はオールを休止姿勢に戻す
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
  sailHideHint();
  sailSetMobileActionHidden(false);

  // 主人公の表示を航行前に戻す (帰港・上陸のどちらでも通常表示へ)
  if (typeof islandPlayer !== 'undefined' && islandPlayer && sailSavedHeroVisible !== null) {
    islandPlayer.visible = sailSavedHeroVisible;
  }
  sailSavedHeroVisible = null;

  if (restoreHeroToPort && typeof islandPlayer !== 'undefined' && islandPlayer) {
    islandPlayer.position.set(PORT_POS.x, 0, PORT_POS.z);
    islandPlayer.rotation.y = Math.atan2(-PORT_POS.x, -PORT_POS.z);
  }
  if (typeof followIslandCamera === 'function') followIslandCamera(true);
}

/** 帰港 (無料・無処理)。確認ダイアログと「港にもどる」ボタンの両方から */
function sailReturnToPort(): void {
  // 2026/12/26追加(周CJ): 引き上げ中は帰らない (画面が島に残る。焦点の残った決定キー対策)
  if (!sailingActive || sailTransitioning || seaBattlePending || seaBattleActive || sailSalvageOpen) return;
  // 甲羅の島を歩いている間は、船にもどってから帰る (主人公を置いていかない)
  if (sailTurtleWalkActive) {
    if (typeof showToast === 'function') showToast('桟橋から船にもどってから帰ろう');
    return;
  }
  // 船は拠点の島の港に停泊する (次の出航はここから)
  sailShipDockStageNo = 0;
  if (typeof saveGame === 'function') saveGame(false);
  sailTransitioning = true;
  sailFadeToBlack(350);
  sailScheduleTransition(() => {
    try {
      endSailingMode(true);
    } finally {
      // 2026/12/07 追加(ロード画面の見直し): 帰港も行き先と海の豆知識つきで見せる。
      if (typeof (window as any).showTransitionLoading === 'function'
        && typeof (window as any).hideTransitionLoading === 'function') {
        (window as any).showTransitionLoading('stage', {
          title: '島へ帰る……',
          tipContext: { kind: 'sea' },
        });
        (window as any).hideTransitionLoading();
      }
      // 到着遷移の仕様: 暗転は必ず解除する (例外時も黒画面で固まらない)
      sailFadeFromBlack(450);
    }
    if (typeof showToast === 'function') showToast('港にもどった');
  }, 380);
}

/** 2026/12/10 変更(ユーザーの実機指摘): 新海域の返事3択は外し、到着の一言だけ残す */
function sailMaybeShowNewAreaDialogue(areaId: number): void {
  const flags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
    : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
  const key = 'areaSeen_' + areaId;
  if (flags[key]) return;
  flags[key] = true;
  if (typeof saveGame === 'function') saveGame(false);
  if (typeof showDialogue !== 'function') return;
  const area = sailAreaById(areaId);
  showDialogue([
    { name: area.name, text: `${area.name} に 入った！` },
    
  ]);
}

/** 海域間ゲートを通って隣の海域へ出る (無料・無処理) */
function sailTravelThroughGate(gate: SailGateDef): void {
  if (!sailingActive || sailTransitioning || seaBattlePending || seaBattleActive) return;
  // 海図の行き先がこのゲートだったら、くぐった時点で到着として消す
  if (sailChartTarget && sailChartTarget.kind === 'gate'
    && sailChartTarget.areaId === gate.areaId && sailChartTarget.toAreaId === gate.toAreaId) {
    sailChartTarget = null;
  }
  sailCancelSeaFishing();
  sailTransitioning = true;
  sailFadeToBlack(350);
  sailScheduleTransition(() => {
    let loadingShown = false;
    try {
      sailCurrentAreaId = gate.toAreaId;
      sailPlayAreaBgm();
      sailMarkAreaRevealed(sailCurrentAreaId);
      const boat = sailBoat();
      if (boat) {
        boat.position.set(gate.spawnX, 0, gate.spawnZ);
      }
      sailHeading = gate.spawnHeading;
      sailCamYaw = gate.spawnHeading;
      sailTurnVel = 0;
      sailInputVecX = 0;
      sailInputVecZ = 0;
      sailSpeed = 2;
      sailPromptTarget = null;
      sailDeclinedKey = null;
      sailGateCooldownUntil = performance.now() + 1500;
      sailApplyAreaVisibility();
      sailSnapCameraToFrame(); // 暗転の間にカメラも新しい海域の船の後ろへ移す
    } finally {
      // 2026/12/07 追加(ロード画面の見直し): 海域移動も行き先(海域名)と
      // 海の豆知識つきで見せる。ゲートは解放済みの海域へしか通れないため、
      // 海域名を出してよい。遷移中フラグはロード画面が消え始めるまで保ち、
      // 最低表示の裏で操船・敵船遭遇・ゲート再判定が進まないようにする。
      try {
        if (typeof (window as any).showTransitionLoading === 'function'
          && typeof (window as any).hideTransitionLoading === 'function') {
          (window as any).showTransitionLoading('stage', {
            title: `${sailAreaById(gate.toAreaId).name}へ移動中……`,
            tipContext: { kind: 'sea' },
          });
          loadingShown = true;
          (window as any).hideTransitionLoading(() => {
            sailTransitioning = false;
            if (typeof showToast === 'function') {
              showToast(`🌊 ${sailAreaById(gate.toAreaId).name} に 入った！`);
            }
            sailMaybeShowNewAreaDialogue(gate.toAreaId);
          });
        }
      } catch (e) {
        loadingShown = false;
      }
      // 到着遷移の仕様: 暗転は必ず解除し、遷移中フラグも必ず戻す
      if (!loadingShown) sailTransitioning = false;
      sailFadeFromBlack(450);
    }
    if (!loadingShown && typeof showToast === 'function') {
      showToast(`🌊 ${sailAreaById(gate.toAreaId).name} に 入った！`);
    }
    if (!loadingShown) sailMaybeShowNewAreaDialogue(gate.toAreaId);
  }, 380);
}

/* ---------------------------------------------------------
   港への直接移動 (2026/12/07 追加)
   海図で発見済みの港を選んで直接移動する。未発見の港・未解放海域の
   港・未解放ステージの港へは移動できない (sailCanFastTravelTo)。
   移動は通常の到着遷移と
   同じ暗転の作法を通し、暗転は必ず解除する。敵船戦は発生させない
   (到着直後は敵船に猶予を付ける)。
--------------------------------------------------------- */
/** その港へ直接移動できる状態か (海図ボタンの表示と実行の両方で使う) */
function sailFastTravelEligible(stageNo: number): boolean {
  if (!isSailingUnlocked()) return false;
  backfillSailVisitedPorts();
  return sailCanFastTravelTo(
    stageNo, sailVisitedPorts,
    areaId => sailIsAreaOpen(sailAreaById(areaId)), SAIL_PORTS,
    n => typeof isStageCleared === 'function' && isStageCleared(n)
  );
}

/** 船がすでにその港にいるか (移動しても意味がない状態か) */
function sailIsAtPort(stageNo: number): boolean {
  if (!sailingActive) return sailShipDockStageNo === stageNo;
  const boat = sailBoat();
  if (!boat) return false;
  if (stageNo === 0) {
    return sailCurrentAreaId === 1
      && Math.hypot(boat.position.x - SAIL_HOME_DOCK.x, boat.position.z - SAIL_HOME_DOCK.z) <= SAIL_PROMPT_RADIUS;
  }
  const port = sailPortByStage(stageNo);
  if (!port || port.areaId !== sailCurrentAreaId) return false;
  const dock = sailDockPoint(port);
  return Math.hypot(boat.position.x - dock.x, boat.position.z - dock.z) <= SAIL_PROMPT_RADIUS;
}

/** 海図の「この港へ移動」から呼ばれる。確認ダイアログを挟んで移動する */
function sailFastTravelToPort(stageNo: number): void {
  if (sailTransitioning || seaBattlePending || seaBattleActive) return;
  if (!sailFastTravelEligible(stageNo)) {
    if (typeof showToast === 'function') showToast('まだクリアしていない島へは ワープできないよ。船で行こう');
    return;
  }
  if (sailIsAtPort(stageNo)) {
    if (typeof showToast === 'function') showToast('船は もう この港にいるよ');
    return;
  }
  const port = sailPortByStage(stageNo);
  const name = port ? port.name : '拠点の島';
  openConfirmDialog({
    id: 'sail-fasttravel',
    message: `「${name}」の港へ 移動しますか？`,
    yesLabel: '移動する',
    noLabel: 'やめる',
    onYes: () => { sailDoFastTravel(stageNo); },
    onNo: () => { /* 海図は開いたまま */ },
  });
}

/** 直接移動の実行 (確認済み)。航行中はその場で移し、島にいるときはその港から出航する */
function sailDoFastTravel(stageNo: number): void {
  if (sailTransitioning || seaBattlePending || seaBattleActive) return;
  if (!sailFastTravelEligible(stageNo)) return;
  // 航行中に拠点の島へ戻るのは通常の帰港と同じ扱いにする
  if (sailingActive && stageNo === 0) {
    if (sailChartOpen) closeSeaChart();
    sailReturnToPort();
    return;
  }
  sailCancelSeaFishing();
  sailTransitioning = true;
  sailFadeToBlack(350);
  sailScheduleTransition(() => {
    try {
      if (sailChartOpen) closeSeaChart();
      if (!sailingActive) {
        // 島にいるときは、その港から出航する形で航行モードに入る
        sailTransitioning = false;
        startSailing(stageNo);
        if (sailingActive && typeof saveGame === 'function') saveGame(false);
      } else {
        const port = sailPortByStage(stageNo);
        const boat = sailBoat();
        if (port && boat) {
          const arrival = sailPortArrival(port);
          sailCurrentAreaId = port.areaId;
          sailPlayAreaBgm();
          sailMarkAreaRevealed(sailCurrentAreaId);
          boat.position.set(arrival.x, 0, arrival.z);
          sailHeading = arrival.heading;
          sailCamYaw = arrival.heading;
          sailTurnVel = 0;
          sailInputVecX = 0;
          sailInputVecZ = 0;
          sailSpeed = 0;
          sailPromptTarget = null;
          // 到着直後に上陸確認を自動で開かない (案内ボタンからは開ける。出航直後と同じ扱い)
          sailDeclinedKey = sailPromptKeyFor(port);
          sailGateCooldownUntil = performance.now() + 1500;
          sailWakePoints = [];
          // 到着直後に敵船と接触して即戦闘にならないよう猶予を付ける
          sailEnemyShips.forEach(s => { s.immunityUntil = Math.max(s.immunityUntil, performance.now() + 3000); });
          sailShipDockStageNo = stageNo;
          if (sailChartTarget && sailChartTarget.kind === 'port' && sailChartTarget.stageNo === stageNo) {
            sailChartTarget = null;
          }
          sailApplyAreaVisibility();
          sailSnapCameraToFrame();
          if (typeof saveGame === 'function') saveGame(false);
          if (typeof showToast === 'function') showToast(`「${port.name}」の港に着いた`);
        }
      }
    } finally {
      // 到着遷移の仕様: 暗転は必ず解除し、遷移中フラグも必ず戻す
      sailTransitioning = false;
      sailFadeFromBlack(450);
    }
  }, 380);
}

/** 目的地の setup 関数を引く (メニュー経由の解決と同じ規則) */
function sailResolveSetupFn(port: SailPortDef): any {
  return (window as any)['setupStage' + port.stageNo];
}

/** 上陸してステージに入る。入場処理は island-stage.ts の共通関数で実行する */
/* ---------------------------------------------------------
   謎のゲートへの入場 (2026/12/09 追加: ボスラッシュ20連戦)
   上陸 (sailLandAtPort) と同じ遷移の作法で、暗転して航行を畳み、
   決戦アリーナへ移る。胃袋の門番はステージ入場と同じものを使う。
--------------------------------------------------------- */
function sailEnterBossRushGate(): void {
  if (!sailingActive || sailTransitioning || seaBattlePending || seaBattleActive) return;
  if (typeof (window as any).isBossRushUnlocked !== 'function' || !(window as any).isBossRushUnlocked()) return;
  if (typeof (window as any).prepareStageEntryDeparture === 'function'
    && !(window as any).prepareStageEntryDeparture()) {
    return; // 非常食の会話が出た / 胃袋が空。航行は続く
  }
  if (sailChartTarget && sailChartTarget.kind === 'bossRush') sailChartTarget = null;
  if (typeof saveGame === 'function') saveGame(false);
  sailTransitioning = true;
  sailFadeToBlack(500);
  sailScheduleTransition(() => {
    try {
      if (typeof (window as any).commitStageEntryDeparture === 'function') {
        (window as any).commitStageEntryDeparture({ kind: 'event', stageNo: null });
      }
      endSailingMode(false);
      if (typeof (window as any).consumeActiveMeal === 'function') (window as any).consumeActiveMeal();
      if (typeof (window as any).beginBossRushRun === 'function') (window as any).beginBossRushRun();
    } finally {
      sailFadeFromBlack(450);
    }
  }, 560);
}
(window as any).sailEnterBossRushGate = sailEnterBossRushGate;

/**
 * 2026/12/10 追加(無限の島): 霧の島から30階層へ入る。入場の作法は謎のゲートと同じ
 * (出発の準備→暗転→胃袋を1つ使って挑戦開始)。
 */
function sailEnterInfiniteIsland(startFloor: number): void {
  if (!sailingActive || sailTransitioning || seaBattlePending || seaBattleActive) return;
  if (typeof (window as any).isInfiniteIslandUnlocked !== 'function' || !(window as any).isInfiniteIslandUnlocked()) return;
  if (typeof (window as any).prepareStageEntryDeparture === 'function'
    && !(window as any).prepareStageEntryDeparture()) {
    return; // 非常食の会話が出た / 胃袋が空。航行は続く
  }
  if (sailChartTarget && sailChartTarget.kind === 'infinite') sailChartTarget = null;
  if (typeof saveGame === 'function') saveGame(false);
  sailTransitioning = true;
  sailFadeToBlack(500);
  sailScheduleTransition(() => {
    try {
      if (typeof (window as any).commitStageEntryDeparture === 'function') {
        (window as any).commitStageEntryDeparture({ kind: 'event', stageNo: null });
      }
      endSailingMode(false);
      if (typeof (window as any).consumeActiveMeal === 'function') (window as any).consumeActiveMeal();
      if (typeof (window as any).beginInfiniteIslandRun === 'function') (window as any).beginInfiniteIslandRun(startFloor);
    } finally {
      sailFadeFromBlack(450);
    }
  }, 560);
}
(window as any).sailEnterInfiniteIsland = sailEnterInfiniteIsland;


/** 上陸前にステージ情報(選択画面)を開く。発見登録・停泊・修理はここで確定させる。 */
function sailOpenStageInfoForLanding(port: SailPortDef): void {
  if (!sailingActive || sailTransitioning || seaBattlePending || seaBattleActive) return;
  if (!sailIsPortLandable(port.stageNo)) {
    if (typeof showToast === 'function') showToast(`まだ行けない。${sailLockedPortReason(port.stageNo)}`);
    return;
  }
  const firstDiscovery = !isSailPortVisited(port.stageNo);
  markSailPortVisited(port.stageNo);
  sailShipDockStageNo = port.stageNo;
  if (sailHullHp < SAIL_HULL_MAX) {
    sailHullHp = SAIL_HULL_MAX;
    if (typeof showToast === 'function') showToast('港で船を修理した');
  }
  if (sailChartTarget && sailChartTarget.kind === 'port' && sailChartTarget.stageNo === port.stageNo) {
    sailChartTarget = null;
  }
  // 2026/12/17 追加(実機指摘): 新しい島に着いたら選択画面へ戻って
  // 「○○の島が解放されました」と発表する。島での解放演出と二重に出さない。
  if (firstDiscovery) sailAnnouncedStageReveals.add(port.stageNo);
  if (typeof saveGame === 'function') saveGame(false);
  endSailingMode(true);
  if (typeof (window as any).openStageSelectScreen === 'function') {
    (window as any).openStageSelectScreen(port.stageNo);
  } else if (typeof openIslandOverlay === 'function') {
    openIslandOverlay();
  }
  if (firstDiscovery) {
    if (typeof SFX !== 'undefined' && typeof SFX.fanfare === 'function') SFX.fanfare();
    if (typeof showToast === 'function') showToast(`✨ ${port.name}が解放されました！`);
  }
}
(window as any).sailOpenStageInfoForLanding = sailOpenStageInfoForLanding;

function sailLandAtPort(port: SailPortDef): void {
  if (!sailingActive || sailTransitioning || seaBattlePending || seaBattleActive) return;
  // 2026/12/07 追加: 上陸の門はここで一元化する (順次解放)。
  // プロンプト経由でも直接移動経由でも、未解放の港には入れない。
  // 発見登録より前に止めるので、未解放の島が発見済みになることもない。
  if (!sailIsPortLandable(port.stageNo)) {
    if (typeof showToast === 'function') showToast(`まだ行けない。${sailLockedPortReason(port.stageNo)}`);
    return;
  }
  const setupFn = sailResolveSetupFn(port);
  if (typeof setupFn !== 'function') {
    if (typeof showToast === 'function') showToast('この先は まだ じゅんびちゅう……');
    return;
  }
  // 発見の登録は「島に辿り着いて上陸しようとした」時点で確定させる。
  // 胃袋が空で入場できなくても、島を見つけた事実は残り、次からは
  // ステージ選択 (ファストトラベル) で同じ門番にかかるだけになる。
  // 2026/12/07 追加(ロード画面の見直し): 初回発見の上陸では、ロード画面で
  // 島名を先に明かさないよう、発見登録の前に初回かどうかを控える。
  const firstDiscovery = !isSailPortVisited(port.stageNo);
  markSailPortVisited(port.stageNo);
  // 船はこの港に停泊する (次の出航はこの港から始まる)
  sailShipDockStageNo = port.stageNo;
  // 2026/12/08 追加: 港に上陸したら船を修理する
  if (sailHullHp < SAIL_HULL_MAX) {
    sailHullHp = SAIL_HULL_MAX;
    if (typeof showToast === 'function') showToast('港で船を修理した');
  }
  // 海図の行き先がこの島だったら、上陸で到着として消す
  if (sailChartTarget && sailChartTarget.kind === 'port' && sailChartTarget.stageNo === port.stageNo) {
    sailChartTarget = null;
  }
  if (typeof saveGame === 'function') saveGame(false);

  if (typeof (window as any).prepareStageEntryDeparture === 'function'
    && !(window as any).prepareStageEntryDeparture()) {
    return; // 非常食の会話が出た / 胃袋が空。航行は続くので立て直して上陸し直せる
  }
  sailTransitioning = true;
  sailFadeToBlack(500);
  sailScheduleTransition(() => {
    try {
      if (typeof (window as any).commitStageEntryDeparture === 'function') {
        (window as any).commitStageEntryDeparture({ kind: 'main', stageNo: port.stageNo });
      }
      endSailingMode(false);
      // 食事の消費は遷移の締めで (メニュー経由のカットシーン終了時と同じ位置)
      if (typeof (window as any).consumeActiveMeal === 'function') (window as any).consumeActiveMeal();
      setupFn();
      if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    } finally {
      // 2026/12/07 追加(ロード画面の見直し): セットアップが終わったら、行き先と
      // 海・そのステージの種族に合う豆知識つきのロード画面を見せてから入る。
      // 初回発見の上陸では島名を出さず「？？？」にする(発見の瞬間を先に明かさない)。
      if (typeof (window as any).showTransitionLoading === 'function'
        && typeof (window as any).hideTransitionLoading === 'function') {
        const destInfo = (typeof (window as any).getStageLoadingInfo === 'function')
          ? (window as any).getStageLoadingInfo(port.stageNo) : null;
        const destName = firstDiscovery ? '？？？' : (destInfo ? destInfo.name : '？？？');
        (window as any).showTransitionLoading('stage', {
          title: `${destName}へ移動中……`,
          // 初回発見では種族別の豆知識も出さない(敵の顔ぶれを先に明かさない)。
          tipContext: { kind: 'sea', species: firstDiscovery ? [] : (destInfo ? destInfo.species : []) },
        });
        (window as any).hideTransitionLoading();
      }
      // 到着遷移の仕様: 暗転は必ず解除する。以前はここでフェードを戻しておらず、
      // 上陸後に黒画面のまま固まっていた (2026/12/06 実機報告)。setupFn が
      // 例外を投げても黒画面で固まらないよう、解除は finally で保証する。
      sailFadeFromBlack(450);
    }
  }, 560);
}

/* ---------------------------------------------------------
   確認ダイアログ (上陸・帰港・海上釣り)
--------------------------------------------------------- */
function sailPromptKeyFor(port: SailPortDef | null): string {
  return port ? `port:${port.stageNo}` : 'home';
}

/**
 * 実際の移動速度の平滑化 (純関数)。岸に押し付けられた船は sailSpeed が
 * 残っても実際には動かないため、位置の差分から実速度を測る。
 * テレポート (ゲート遷移など) の一瞬の跳びは上限で抑える。
 */
function sailActualSpeedStep(ema: number, dx: number, dz: number, dt: number): number {
  if (!(dt > 0)) return ema;
  const inst = Math.min(20, Math.hypot(dx, dz) / dt);
  const k = 1 - Math.exp(-dt / 0.25);
  return ema + (inst - ema) * k;
}

/**
 * 確認を出してよい「止まっている」判定 (純関数)。
 * 指令速度が小さいか、実際にほぼ動いていなければ止まっているとみなす。
 * 桟橋へ前進を押し続けた接岸 (指令速度は上限1.6のまま実移動0) でも
 * 確認が出るようにするための判定 (2026/12/10 実機指摘)。
 */
function sailPromptBoatSlow(sailSpeed: number, actualSpeed: number): boolean {
  return Math.min(Math.abs(sailSpeed), actualSpeed) < 0.8;
}

interface SailPromptDecideInput {
  homeEligible: boolean;   // 帰港確認を出してよい (離港済み・範囲内・最寄り)
  homePresent: boolean;    // 拠点の港の範囲内
  portKey: string | null;  // 岸13m以内にいる港のキー (いなければ null)
  fishKey: string | null;  // 魚影のキー (範囲外なら null)
  fishEligible: boolean;   // 魚影が桟橋より近い等の優先条件
  treasureKey: string | null;
  treasurePresent: boolean;
  turtlePresent: boolean;
  declinedKey: string | null;
  presentKeys: string[];   // 範囲内にいる全対象のキー (declined 解除の判定用)
}

/**
 * 確認の対象選び (純関数)。優先順位は 帰港 > お宝 > 海亀 > 魚影 > 港。
 * 「やめる」を選んだ対象は、その対象の範囲を出るまで飛ばすが、他の対象は
 * 妨げない (魚影をやめたあと港の確認が出る)。declined の解除は対象ごとの
 * 範囲離脱で判定する。
 */
function sailPromptDecide(input: SailPromptDecideInput): { chosenKey: string | null; declinedCleared: boolean } {
  const declinedCleared = input.declinedKey === null || !input.presentKeys.includes(input.declinedKey);
  const declined = declinedCleared ? null : input.declinedKey;
  const portPresent = input.portKey !== null;
  const candidates: Array<{ key: string | null; eligible: boolean }> = [
    { key: 'home', eligible: input.homeEligible },
    { key: input.treasureKey, eligible: !input.homeEligible && !portPresent && input.treasurePresent },
    { key: 'turtle', eligible: !input.homeEligible && !portPresent && input.turtlePresent },
    { key: input.fishKey, eligible: !input.homeEligible && input.fishEligible },
    { key: input.portKey, eligible: !input.homeEligible && portPresent },
  ];
  for (const c of candidates) {
    if (c.key !== null && c.eligible && c.key !== declined) {
      return { chosenKey: c.key, declinedCleared };
    }
  }
  return { chosenKey: null, declinedCleared };
}

interface SailPromptEvalInput {
  bx: number; bz: number; areaId: number;
  ports: SailPortDef[];
  stage11Visible: boolean;
  homeDock: { x: number; z: number };
  homeArmed: boolean;
  fishSpots: SailFishSpotDef[];
  fishRadiusMult: number;
  fishCooldownOk: boolean;
  turtle: { x: number; z: number } | null;
  treasures: SailTreasureDef[];  // 取得可能 (未取得・地図あり) のものだけ渡す
  declinedKey: string | null;
}
interface SailPromptEval {
  forceKey: string | null;  // 「やめる」を無視した最優先候補 (案内ボタン用)
  autoKey: string | null;   // 「やめる」を除いた候補 (自動表示用)
  declinedCleared: boolean;
  presentKeys: string[];
  homeDist: number;
  portStageNo: number | null;
  fishKey: string | null;
  treasureId: string | null;
  turtlePresent: boolean;
}

/**
 * 確認の候補評価 (純関数)。船の位置から、範囲内にいる対象と優先順位で
 * 選ばれる候補を返す。上陸確認は岸からの距離 (13m) で判定する
 * (HUD の「あと○m」と同じ物差し。2026/12/10 実機指摘で桟橋の点から変更)。
 */
function sailPromptEvaluate(input: SailPromptEvalInput): SailPromptEval {
  const { bx, bz, areaId } = input;
  let targetDist = Infinity;
  let shorePort: SailPortDef | null = null;
  let shorePortDist = Infinity;
  const presentKeys: string[] = [];
  for (const port of input.ports) {
    if (port.areaId !== areaId) continue;
    if (port.kind === 'hidden' && !input.stage11Visible) continue; // 姿が見えていない島は対象外
    const dock = sailDockPoint(port);
    const d = Math.hypot(bx - dock.x, bz - dock.z);
    if (d < targetDist) targetDist = d;
    const shoreDist = Math.hypot(bx - port.x, bz - port.z) - port.landRadius;
    if (shoreDist < shorePortDist) {
      shorePortDist = shoreDist; shorePort = port;
    }
    if (shoreDist <= SAIL_PROMPT_RADIUS) presentKeys.push(sailPromptKeyFor(port));
  }
  const homeDist = areaId === 1
    ? Math.hypot(bx - input.homeDock.x, bz - input.homeDock.z) : Infinity;
  if (homeDist <= SAIL_PROMPT_RADIUS) presentKeys.push('home');
  const homeEligible = input.homeArmed && homeDist <= SAIL_PROMPT_RADIUS && homeDist <= targetDist;

  let fishSpot: SailFishSpotDef | null = null;
  let fishDist = Infinity;
  if (input.fishCooldownOk) {
    for (const spot of input.fishSpots) {
      if (spot.areaId !== areaId) continue;
      const d = Math.hypot(bx - spot.x, bz - spot.z);
      if (d < fishDist) { fishDist = d; fishSpot = spot; }
    }
  }
  const fishPresent = fishSpot !== null && fishDist <= SAIL_FISH_SPOT_RADIUS * input.fishRadiusMult;
  const fishKey = fishSpot ? `fish:${fishSpot.areaId}:${fishSpot.x}:${fishSpot.z}` : null;
  if (fishPresent && fishKey) presentKeys.push(fishKey);
  const fishEligible = fishPresent && fishDist <= targetDist;

  // 海亀も港と同じく「岸 (甲羅の縁) からの距離」で判定する
  const turtleDist = input.turtle ? Math.hypot(bx - input.turtle.x, bz - input.turtle.z) : Infinity;
  const turtlePresent = input.turtle !== null && sailTurtleShoreDist(turtleDist) <= SAIL_PROMPT_RADIUS;
  if (turtlePresent) presentKeys.push('turtle');

  let treasureDef: SailTreasureDef | null = null;
  let treasureDist = Infinity;
  for (const t of input.treasures) {
    if (t.areaId !== areaId) continue;
    const d = Math.hypot(bx - t.x, bz - t.z);
    if (d < treasureDist) { treasureDist = d; treasureDef = t; }
    if (d <= 13) presentKeys.push(`treasure:${t.id}`);
  }
  const treasurePresent = treasureDef !== null && treasureDist <= 13;
  const treasureKey = treasureDef ? `treasure:${treasureDef.id}` : null;

  const portKey = shorePort !== null && shorePortDist <= SAIL_PROMPT_RADIUS ? sailPromptKeyFor(shorePort) : null;
  const decideInput: SailPromptDecideInput = {
    homeEligible,
    homePresent: homeDist <= SAIL_PROMPT_RADIUS,
    portKey,
    fishKey,
    fishEligible,
    treasureKey,
    treasurePresent,
    turtlePresent,
    declinedKey: input.declinedKey,
    presentKeys,
  };
  const auto = sailPromptDecide(decideInput);
  const force = sailPromptDecide({ ...decideInput, declinedKey: null });
  return {
    forceKey: force.chosenKey,
    autoKey: auto.chosenKey,
    declinedCleared: auto.declinedCleared,
    presentKeys,
    homeDist,
    portStageNo: shorePort ? shorePort.stageNo : null,
    fishKey,
    treasureId: treasureDef ? treasureDef.id : null,
    turtlePresent,
  };
}

/**
 * 確認ダイアログを自動で開いてよいか (純関数)。
 * - 候補がなければ開かない
 * - 操船入力を押している間は開かない (2026/12/10 実機指摘:
 *   変なところを押すと開く。押して岸に押し付けられると船が止まって
 *   見えるため、入力中は自動表示せず案内ボタンに任せる)
 * - 敵船に追われている間は開かない (航行を遮らない)
 * - 船がほぼ止まっているときだけ開く (指令速度か実速度の小さい方)
 */
function sailPromptShouldAutoOpen(input: {
  autoKey: string | null;
  sailSpeed: number;
  actualSpeed: number;
  hasInput: boolean;
  chaseActive: boolean;
}): boolean {
  if (!input.autoKey) return false;
  if (input.hasInput) return false;
  if (input.chaseActive) return false;
  return sailPromptBoatSlow(input.sailSpeed, input.actualSpeed);
}

/** 案内ボタンの表示文字 (候補の種類ごと) */
function sailPromptButtonLabel(key: string): string {
  if (key === 'home') return '⚓ 港にもどる';
  if (key === 'turtle') return '🐢 甲羅の島に上陸';
  if (key.startsWith('treasure:')) return '💎 お宝を引き上げる';
  if (key.startsWith('fish:')) return '🎣 釣りをする';
  return '⚓ 上陸する';
}

/** 今の確認候補の文脈 (案内ボタンとダイアログが使う) */
let sailPromptContext: {
  forceKey: string | null;
  port: SailPortDef | null;
  fishSpot: SailFishSpotDef | null;
  treasureDef: SailTreasureDef | null;
} = { forceKey: null, port: null, fishSpot: null, treasureDef: null };
/** 操船入力が入っているか (updateSailing が毎フレーム更新) */
let sailHasInputNow = false;

/** 案内ボタンの表示を更新する (候補がなければ隠す) */
function sailUpdatePromptButton(key: string | null): void {
  const btn = document.getElementById('btn-sail-action');
  if (!btn) return;
  if (!key) {
    btn.style.display = 'none';
    return;
  }
  btn.style.display = '';
  const label = sailPromptButtonLabel(key);
  if (btn.textContent !== label) btn.textContent = label;
}

/** 釣果カットイン (つれた！) が表示中か (2026/12/26追加・周BW) */
function sailFishCatchModalOpen(): boolean {
  return typeof document !== 'undefined'
    && document.getElementById('fish-catch-modal')?.style.display === 'flex';
}

function sailMaybeShowPrompt(): void {
  if (sailTurtleWalkActive) return; // 甲羅の島を歩いている間は船の確認を出さない (歩行側がボタンを管理)
  if (sailChartOpen) { sailUpdatePromptButton(null); return; } // 海図を開いている間は上陸確認を重ねない
  // 2026/12/26修正(周BW): 釣果カットイン表示中は案内を重ねない。
  // 呼び出し側の blocked 判定 (isIslandMenuOpen 経由) 頼みにせず入口でも止める。
  if (sailFishCatchModalOpen()) { sailUpdatePromptButton(null); return; }
  if (sailTransitioning) { sailUpdatePromptButton(null); return; }
  if (seaFishState !== 'idle') { sailUpdatePromptButton(null); return; } // 釣りの最中は他の確認を出さない
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) { sailUpdatePromptButton(null); return; }
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) { sailUpdatePromptButton(null); return; }
  if (sailSalvageOpen) { sailUpdatePromptButton(null); return; } // お宝引き上げミニゲーム中は他の確認を重ねない
  const boat = sailBoat();
  if (!boat) return;
  const bx = boat.position.x, bz = boat.position.z;

  const turtleState = sailGiants.find(g => g.def.kind === 'turtle' && g.def.areaId === sailCurrentAreaId) || null;
  const evaluated = sailPromptEvaluate({
    bx, bz, areaId: sailCurrentAreaId,
    ports: SAIL_PORTS,
    stage11Visible: sailIsStage11Visible(),
    homeDock: SAIL_HOME_DOCK,
    homeArmed: sailHomeArmed,
    fishSpots: SAIL_FISH_SPOTS,
    fishRadiusMult: typeof (window as any).getShipFishRadiusMult === 'function'
      ? (window as any).getShipFishRadiusMult() : 1,
    fishCooldownOk: performance.now() >= seaFishCooldownUntil,
    turtle: turtleState ? { x: turtleState.x, z: turtleState.z } : null,
    treasures: SAIL_TREASURES.filter(t => !sailTreasureCollected(t.id) && sailTreasureMapOwned(t.id)),
    declinedKey: sailDeclinedKey,
  });
  if (evaluated.homeDist > SAIL_PROMPT_RADIUS + 2) sailHomeArmed = true; // 一度港を離れたら帰港確認が有効になる
  if (evaluated.declinedCleared) sailDeclinedKey = null;

  const shorePort = evaluated.portStageNo !== null ? sailPortByStage(evaluated.portStageNo) : null;
  const fishSpot = evaluated.fishKey
    ? SAIL_FISH_SPOTS.find(s => `fish:${s.areaId}:${s.x}:${s.z}` === evaluated.fishKey) || null
    : null;
  const treasureDef = evaluated.treasureId
    ? SAIL_TREASURES.find(t => t.id === evaluated.treasureId) || null
    : null;
  sailPromptContext = { forceKey: evaluated.forceKey, port: shorePort, fishSpot, treasureDef };

  // 2026/12/10 変更(実機指摘: 変なところを押すと開く): 範囲内ではまず
  // 案内ボタンを出し、ダイアログの自動表示は「入力なしで止まっている」
  // ときだけにする。追われている間は自動表示しない。
  sailUpdatePromptButton(evaluated.forceKey);
  const chaseActive = sailEnemyShips.some(s => s.def.areaId === sailCurrentAreaId && s.mode === 'chase');
  if ((evaluated.autoKey && evaluated.autoKey.startsWith('fish:')) || !sailPromptShouldAutoOpen({
    autoKey: evaluated.autoKey,
    sailSpeed,
    actualSpeed: sailActualSpeedEma,
    hasInput: sailHasInputNow,
    chaseActive,
  })) {
    sailPromptTarget = null;
    return;
  }
  sailShowPromptDialog(evaluated.autoKey!);
}

/** 案内ボタンから確認を開く (明示操作なので「やめる」後でも開ける) */
function sailOpenPromptFromButton(): void {
  if (sailTurtleWalkActive) { sailTurtleReboard(); return; }
  // 2026/12/26追加(周CJ): 敵船接触の演出中も案内を開かない (海戦と二重遷移になる)
  if (!sailingActive || sailTransitioning || sailChartOpen || seaBattlePending || seaBattleActive) return;
  // 2026/12/26修正(周BW): 釣果カットイン表示中は、閉じる決定キーや
  // 焦点の残った案内ボタンから次の釣り・上陸確認を始めない。
  if (sailFishCatchModalOpen()) return;
  if (seaFishState !== 'idle' || sailSalvageOpen) return;
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (!sailPromptContext.forceKey) return;
  if (sailPromptContext.forceKey.startsWith('fish:') && sailPromptContext.fishSpot) {
    const spot = sailPromptContext.fishSpot;
    sailPromptTarget = null;
    sailUpdatePromptButton(null);
    sailRequestSeaFishing(spot);
    return;
  }
  sailShowPromptDialog(sailPromptContext.forceKey);
}

/** 確認ダイアログを開く (自動表示と案内ボタンの共通経路) */
function sailShowPromptDialog(key: string): void {
  const shorePort = sailPromptContext.port;
  const fishSpot = sailPromptContext.fishSpot;
  const treasureDef = sailPromptContext.treasureDef;
  const treasureKey = treasureDef ? `treasure:${treasureDef.id}` : null;
  const fishKey = fishSpot ? `fish:${fishSpot.areaId}:${fishSpot.x}:${fishSpot.z}` : null;
  // 2026/12/09 修正(ゲート確認と同じ系統): ダイアログ表示中は冒頭で return しているため、
  // ここで sailPromptTarget が残っていれば、戦闘割り込み等で外から閉じられた古い待ち状態。
  // そのまま開き直す(以前は return してしまい、離れるまで二度と聞かれなかった)。
  sailPromptTarget = key;
  sailUpdatePromptButton(null);

  if (key === 'home') {
    openConfirmDialog({
      id: 'sail-home',
      message: '港に もどりますか？',
      yesLabel: 'もどる',
      noLabel: 'まだ出る',
      onYes: () => { sailPromptTarget = null; sailReturnToPort(); },
      onNo: () => { sailDeclinedKey = 'home'; sailPromptTarget = null; },
    });
  } else if (key === treasureKey && treasureDef) {
    const tDef: SailTreasureDef = treasureDef;
    openConfirmDialog({
      id: 'sail-treasure',
      message: '海底にお宝の気配！ 引き上げますか？',
      yesLabel: '引き上げる',
      noLabel: 'やめる',
      onYes: () => { sailPromptTarget = null; sailDeclinedKey = `treasure:${tDef.id}`; sailStartSalvage(tDef.id); },
      onNo: () => { sailDeclinedKey = `treasure:${tDef.id}`; sailPromptTarget = null; },
    });
  } else if (key === 'turtle') {
    openConfirmDialog({
      id: 'sail-turtle',
      message: '甲羅の上に 島がある 巨大海亀だ。甲羅の島に 上陸しますか？',
      yesLabel: '上陸する',
      noLabel: 'やめる',
      onYes: () => { sailPromptTarget = null; sailDeclinedKey = 'turtle'; sailLandOnTurtle(); },
      onNo: () => { sailDeclinedKey = 'turtle'; sailPromptTarget = null; },
    });
  } else if (key === fishKey && fishSpot) {
    const spot: SailFishSpotDef = fishSpot;
    sailPromptTarget = null;
    sailRequestSeaFishing(spot);
  } else if (shorePort) {
    const port: SailPortDef = shorePort;
    if (!sailIsPortLandable(port.stageNo)) {
      // 2026/12/07 追加: 未解放の港は上陸させず、島名も明かさず理由だけ伝える
      openConfirmDialog({
        id: 'sail-land-locked',
        message: `？？？の島だ。まだ行けないよ。${sailLockedPortReason(port.stageNo)}`,
        yesLabel: 'わかった',
        noLabel: 'やめる',
        onYes: () => { sailDeclinedKey = sailPromptKeyFor(port); sailPromptTarget = null; },
        onNo: () => { sailDeclinedKey = sailPromptKeyFor(port); sailPromptTarget = null; },
      });
      return;
    }
    const visited = isSailPortVisited(port.stageNo);
    openConfirmDialog({
      id: 'sail-land',
      message: visited ? `「${port.name}」に 上陸しますか？` : `島を見つけた！ 「${port.name}」に 上陸しますか？`,
      yesLabel: '上陸する',
      noLabel: 'やめる',
      // 2026/12/17 変更(実機指摘): 見つけた島もステージ情報を見てから入る。
      // 上陸の準備(発見登録・停泊・修理)だけ済ませ、選択画面をその島で開く。
      onYes: () => { sailPromptTarget = null; sailOpenStageInfoForLanding(port); },
      onNo: () => { sailDeclinedKey = sailPromptKeyFor(port); sailPromptTarget = null; },
    });
  }
}

/* ---------------------------------------------------------
   海上釣り (魚影スポット)
   設計 4.4: 流用は「波紋の表現」と共通部品 (リング判定・在庫・大会記録)
   だけに留め、抽選は場所分岐 (pickSeaFishCatch)、投げ演出は船上用に
   別途用意する。船を動かしながらの釣り (トローリング) は入れない:
   止まる→釣る、の区切りを保ち、待機中・あわせ中は操船入力を止める。
--------------------------------------------------------- */
type SeaFishState = 'idle' | 'waiting' | 'bite';
let seaFishState: SeaFishState = 'idle';
let seaFishSpot: SailFishSpotDef | null = null;
let seaFishAttempt = 0;
let seaFishBiteTimer: number | null = null;
let seaFishPendingCatch: { name: string; sizeCm: number } | null = null;
let seaFishCooldownUntil = 0;
let seaFishBobber: any = null;
let seaFishBobberScale01 = 0; // ウキの出し入れ包絡(0..1)。判定・待ち時間は不変
let seaFishBobberScaleTarget01 = 0;
/** ウキの大きさの寄せ(2026/12/16 追加・モーション点検ループ25)。
 * 投げた瞬間と決着の瞬間に等倍で二値出現・消失していた。0.25秒で寄せる。 */
function seaFishBobberScaleStep(current: number, target: number, dt: number): number {
  const step = Math.max(0, Math.min(dt || 0, 0.1)) / 0.25;
  return target > current ? Math.min(target, current + step) : Math.max(target, current - step);
}
function seaFishBobberVisualScale01(k: number): number {
  const c = Math.max(0, Math.min(1, k));
  return 0.2 + 0.8 * (c * c * (3 - 2 * c));
}
let seaFishTarget = { x: 0, z: 0 };
let seaFishAnim: { fish: any; startAt: number; fromX: number; fromZ: number; caught: { name: string; sizeCm: number } } | null = null;
let seaFishKeyWasDown = false;
const SEA_FISH_JUMP_MS = 850;
// 2026/12/17 追加: 海上釣りでも投げた先のウキへカメラを寄せ、
// 魚が上がる決着から元の航行構図へ戻す。寄り量は島と同じ共通計算で、
// 「画面のゆれ」と reduced-motion に連動する。ズーム設定は基準構図に残す。
const seaFishingCameraTransition = (typeof (window as any).createFishingCameraTransition === 'function')
  ? (window as any).createFishingCameraTransition()
  : { amount: 0, from: 0, to: 0, elapsedMs: 0, durationMs: 1 };
let seaFishingCameraShift = {
  posX: 0, posY: 0, posZ: 0, lookX: 0, lookY: 0, lookZ: 0,
};
function sailBeginSeaFishingCameraFocus(boat: any): void {
  if (!boat || typeof (window as any).fishingCameraShiftFor !== 'function') return;
  const frame = sailCameraFrame(boat.position.x, boat.position.z, sailCamYaw, islandCamera.aspect, sailCamZoom);
  seaFishingCameraShift = (window as any).fishingCameraShiftFor(
    { x: frame.x, y: frame.y, z: frame.z },
    { x: frame.lookX, y: frame.lookY, z: frame.lookZ },
    { x: seaFishTarget.x, y: 0.18, z: seaFishTarget.z },
    0.18,
    0.65,
  );
}
function sailResetSeaFishingCameraFocus(): void {
  if (typeof (window as any).resetFishingCameraTransition === 'function') {
    (window as any).resetFishingCameraTransition(seaFishingCameraTransition);
  } else {
    seaFishingCameraTransition.amount = 0;
    seaFishingCameraTransition.from = 0;
    seaFishingCameraTransition.to = 0;
    seaFishingCameraTransition.elapsedMs = 0;
    seaFishingCameraTransition.durationMs = 1;
  }
  seaFishingCameraShift = { posX: 0, posY: 0, posZ: 0, lookX: 0, lookY: 0, lookZ: 0 };
}

/** つりざおの段階 (island-fishing.ts の let が正。window の鏡は予備) */
function sailFishingRodTier(): number {
  try {
    if (typeof fishingRodTier !== 'undefined') return fishingRodTier;
  } catch (e) { /* 未読み込みなら window 側を見る */ }
  return typeof (window as any).fishingRodTier === 'number' ? (window as any).fishingRodTier : 0;
}

/** 投げられるえさの数 (同上)。2026/12/25修正(周AP): とくせいえさは
 *  通常えさより先に消費される仕様なのに、ここでは通常えさだけを見ており、
 *  とくせいえさだけ持っていると海上釣りが始められなかった(島・迷路と不一致)。 */
function sailFishingBaitCount(): number {
  let normal = 0;
  try {
    if (typeof baitCount !== 'undefined') normal = baitCount;
    else normal = typeof (window as any).baitCount === 'number' ? (window as any).baitCount : 0;
  } catch (e) { /* 未読み込みなら window 側を見る */
    normal = typeof (window as any).baitCount === 'number' ? (window as any).baitCount : 0;
  }
  let premium = 0;
  try {
    if (typeof consumables !== 'undefined') premium = Math.max(0, Math.floor(consumables.premiumBait || 0));
  } catch (e) { /* 消耗品が未読み込みなら通常えさだけで判定する */ }
  return normal + premium;
}

function sailEnsureBobber(): any {
  if (seaFishBobber) return seaFishBobber;
  const g = new THREE.Group();
  const lower = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), sailMat(0xf2f2f2));
  lower.position.y = -0.03;
  g.add(lower);
  const upper = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), sailMat(0xd42a3a));
  upper.position.y = 0.09;
  g.add(upper);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.48, 16),
    new THREE.MeshBasicMaterial({ color: 0xeafcff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.1;
  g.add(ring);
  g.visible = false;
  islandScene.add(g);
  seaFishBobber = g;
  return g;
}

function sailDisposeObject(obj: any): void {
  if (!obj) return;
  obj.traverse((o: any) => {
    if (o.geometry) o.geometry.dispose();
    const materials = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    materials.forEach((m: any) => m && m.dispose && m.dispose());
  });
  if (obj.parent) obj.parent.remove(obj);
}

/** 海上釣りの開始確認 (つりざお/えさが無ければ確認せずトースト案内のみ。迷路の釣りゲートと同じ流儀) */
function sailRequestSeaFishing(spot: SailFishSpotDef): void {
  if (!sailingActive || seaFishState !== 'idle' || sailTransitioning || seaBattlePending || seaBattleActive || sailChartOpen || sailSalvageOpen) return;
  if (sailFishingRodTier() <= 0) {
    if (typeof showToast === 'function') showToast('つりざおを 持っていないよ。島の タケオに 相談してみよう！');
    return;
  }
  if (sailFishingBaitCount() <= 0) {
    if (typeof showToast === 'function') showToast('えさが ない！ どうぐやで えさを 買ってこよう！');
    return;
  }
  seaFishSpot = spot;
  sailStartSeaFishing(); // 確認ダイアログなしでそのまま投げる
}

/** 海上釣りを開始する (えさを1個消費し、船首の先へウキを投げる) */
function sailStartSeaFishing(): void {
  if (!sailingActive || seaFishState !== 'idle' || !seaFishSpot) return;
  if (sailFishingRodTier() <= 0 || sailFishingBaitCount() <= 0) return;
  // 2026/12/25修正(周AP): 船を確認してからえさを消費する。以前は消費の
  // あとで船が無ければ戻っており、投げていないのにえさだけ消えていた。
  const boat = sailBoat();
  if (!boat) return;
  if (typeof (window as any).spendFishingBait === 'function' && !(window as any).spendFishingBait(1)) {
    if (typeof showToast === 'function') showToast('えさが ない！ どうぐやで えさを 買ってこよう！');
    return;
  }
  seaFishState = 'waiting';
  sailSetMobileActionHidden(false); // あわせ入力として「はなす」を戻す
  const attempt = ++seaFishAttempt;
  seaFishTarget = {
    x: boat.position.x + Math.sin(sailHeading) * 4.2,
    z: boat.position.z + Math.cos(sailHeading) * 4.2,
  };
  sailBeginSeaFishingCameraFocus(boat);
  const bobber = sailEnsureBobber();
  bobber.position.set(seaFishTarget.x, 0, seaFishTarget.z);
  seaFishBobberScale01 = 0;
  seaFishBobberScaleTarget01 = 1;
  bobber.scale.setScalar(seaFishBobberVisualScale01(0));
  bobber.visible = true;
  if (typeof (window as any).spawnFishingSplash === 'function') {
    (window as any).spawnFishingSplash(seaFishTarget.x, seaFishTarget.z, 1);
  }
  if (typeof (window as any).playFishSfx === 'function') (window as any).playFishSfx('fishCast');
  if (typeof showToast === 'function') showToast('つりざおを なげた……');
  const tiers = (window as any).FISHING_ROD_TIERS || [];
  const rod = tiers[sailFishingRodTier()] || { waitMin: 1200, waitMax: 3000 };
  const waitMs = rod.waitMin + Math.random() * (rod.waitMax - rod.waitMin);
  scheduleSeaFishingBite(attempt, waitMs);
}

/**
 * アタリまでの待ちを刻む。2026/12/16 修正(モーション点検ループ13):
 * 縦持ち中は待ち時間を消費しない(残り時間を保持して保留する)。
 * 待ち時間そのもの(waitMin〜waitMaxの抽選)は従来どおり。
 */
function scheduleSeaFishingBite(attempt: number, waitMs: number): void {
  let remainingMs = waitMs;
  let lastAt = performance.now();
  const tick = () => {
    if (attempt !== seaFishAttempt || seaFishState !== 'waiting') {
      seaFishBiteTimer = null;
      return;
    }
    const nowAt = performance.now();
    // ループ28: タブ非表示中もアタリ待ちを消費しない(迷路釣りと同じ)
    if (!(window as any).portraitOrientationBlocked
      && !(typeof document !== 'undefined' && document.hidden)) remainingMs -= nowAt - lastAt;
    lastAt = nowAt;
    if (remainingMs <= 0) {
      seaFishBiteTimer = null;
      sailTriggerSeaFishingBite(attempt);
      return;
    }
    seaFishBiteTimer = window.setTimeout(tick, Math.min(remainingMs, 100));
  };
  seaFishBiteTimer = window.setTimeout(tick, Math.min(remainingMs, 100));
}

/** アタリ。安全なタイミング (航行中で、他に何も開いていない) でだけリングを出す */
function sailTriggerSeaFishingBite(attempt: number): void {
  if (attempt !== seaFishAttempt || seaFishState !== 'waiting') return;
  if (!sailingActive) { sailCancelSeaFishing(); return; }
  // ループ36: タブ非表示中もアタリを出さない(待ちの刻み側でも保留するが、
  // 再チェック待ちの間に非表示へ移ると裏でリングと音が出ていた)
  if ((window as any).portraitOrientationBlocked
    || (typeof document !== 'undefined' && document.hidden)
    // 2026/12/25修正(周BH): 海図表示中も保留する (海図の上にリングが重なっていた)
    || sailChartOpen || sailInputBlocked() || sailTransitioning) {
    seaFishBiteTimer = window.setTimeout(() => {
      seaFishBiteTimer = null;
      sailTriggerSeaFishingBite(attempt);
    }, 300);
    return;
  }
  seaFishState = 'bite';
  const tier = sailFishingRodTier();
  seaFishPendingCatch = typeof (window as any).pickSeaFishCatch === 'function'
    ? (window as any).pickSeaFishCatch(tier)
    : (typeof (window as any).pickFishCatch === 'function' ? (window as any).pickFishCatch(tier) : null);
  if (typeof (window as any).playFishSfx === 'function') (window as any).playFishSfx('fishBite');
  const tiers = (window as any).FISHING_ROD_TIERS || [];
  const rod = tiers[tier] || { ringSpinMs: 1300, hitDurationMs: 1700, zoneSizeDeg: 70 };
  if (typeof (window as any).openFishingRingUI === 'function') {
    (window as any).openFishingRingUI(rod, (success: boolean) => sailLandSeaFish(success), seaFishPendingCatch);
  } else {
    sailLandSeaFish(true); // 保険: UI部品が無ければ即成功にして遊びを止めない
  }
}

/** 海上釣りの決着。成功なら魚を在庫へ入れ、船へ跳ねる演出の後にカットインを出す */
function sailLandSeaFish(success: boolean): void {
  if (seaFishState !== 'bite' && seaFishState !== 'waiting') return;
  seaFishState = 'idle';
  if (sailingActive) sailSetMobileActionHidden(true); // 釣りが終わったら航行中の表示に戻す
  seaFishCooldownUntil = performance.now() + 900;
  seaFishBobberScaleTarget01 = 0; // 決着では縮めて消す(クールダウンは従来どおり)
  if (!success) {
    if (typeof (window as any).spawnFishingSplash === 'function') {
      (window as any).spawnFishingSplash(seaFishTarget.x, seaFishTarget.z, 0.7);
    }
    if (typeof showToast === 'function') showToast('……にげられた');
    seaFishPendingCatch = null;
    return;
  }
  const caught = seaFishPendingCatch
    || (typeof (window as any).pickSeaFishCatch === 'function' ? (window as any).pickSeaFishCatch(sailFishingRodTier()) : null);
  seaFishPendingCatch = null;
  if (!caught) return;
  // 在庫の加算とセーブは演出より先に済ませる (演出中に離脱しても魚が消えない)
  // 2026/12/09 修正: レシピ通知は待ち行列経由で結果ダイアログの後に出る。連釣の抽選は海上テーブルで行う
  if (typeof (window as any).addCaughtFishToStock === 'function') (window as any).addCaughtFishToStock(caught, true);
  if (typeof saveGame === 'function') saveGame(false);
  // 魚が水面から船へ跳ねる演出 (作れなければ即カットイン)
  const boat = sailBoat();
  if (boat && typeof (window as any).buildFish3D === 'function') {
    const fish = (window as any).buildFish3D(caught.name);
    if (fish) {
      const len = typeof (window as any).fishWorldLength === 'function' ? (window as any).fishWorldLength(caught.sizeCm) : 1;
      const scale = len / 1.06;
      fish.scale.set(scale, scale, scale);
      fish.position.set(seaFishTarget.x, 0, seaFishTarget.z);
      islandScene.add(fish);
      seaFishAnim = { fish, startAt: performance.now(), fromX: seaFishTarget.x, fromZ: seaFishTarget.z, caught };
      if (typeof (window as any).spawnFishingSplash === 'function') {
        // 2026/12/09 追加: 竿の段階で水しぶきの大きさが変わり、でんせつの竿は虹色の光を添える
        const splashPower = typeof (window as any).getFishingRodSplashPower === 'function' ? (window as any).getFishingRodSplashPower(sailFishingRodTier()) : 1.6;
        (window as any).spawnFishingSplash(seaFishTarget.x, seaFishTarget.z, splashPower);
        if (sailFishingRodTier() >= 3 && typeof (window as any).spawnFishingRainbowSparkle === 'function') {
          (window as any).spawnFishingRainbowSparkle(seaFishTarget.x, seaFishTarget.z);
        }
      }
      if (typeof (window as any).playFishSfx === 'function') (window as any).playFishSfx('fishJump');
      return;
    }
  }
  sailShowSeaFishCutin(caught);
}

function sailShowSeaFishCutin(caught: { name: string; sizeCm: number }): void {
  if (typeof SFX !== 'undefined' && typeof SFX.fanfare === 'function') SFX.fanfare();
  // 2026/12/09 修正: 鮮度の案内は結果ダイアログを閉じた後に出る(showFishCatchCutin 側)
  if (typeof (window as any).showFishCatchCutin === 'function') (window as any).showFishCatchCutin(caught);
}

/** 海上釣りを中断する (帰港・上陸・海域遷移・航行終了の共通の後片付け) */
function sailCancelSeaFishing(): void {
  // 2026/12/25修正(周AP): 中断した投げのとくせいえさ倍率を次へ持ち越さない
  if (typeof (window as any).clearLastCastPremiumBait === 'function') (window as any).clearLastCastPremiumBait();
  seaFishAttempt++;
  if (seaFishBiteTimer !== null) { window.clearTimeout(seaFishBiteTimer); seaFishBiteTimer = null; }
  if (seaFishState === 'bite') {
    if (typeof (window as any).disposeFishingRing === 'function') (window as any).disposeFishingRing();
    const modal = document.getElementById('fishing-ring-modal');
    if (modal) modal.style.display = 'none';
  }
  if (typeof (window as any).hideFishingStartConfirm === 'function') (window as any).hideFishingStartConfirm();
  seaFishState = 'idle';
  if (sailingActive) sailSetMobileActionHidden(true); // 航行が続く場合は隠したままにする
  seaFishPendingCatch = null;
  seaFishSpot = null;
  // 中断は帰港・遷移を伴うため即時に隠す(島側へウキを残さない)
  seaFishBobberScale01 = 0;
  seaFishBobberScaleTarget01 = 0;
  if (seaFishBobber) seaFishBobber.visible = false;
  if (seaFishAnim) {
    sailDisposeObject(seaFishAnim.fish);
    seaFishAnim = null;
    // 2026/12/26修正(周BW): 魚が跳ねる演出の途中で帰港・戦闘・遷移に
    // 中断されると結果ダイアログが出ず、レシピ通知の待ち行列が次の
    // 釣果を閉じるまで残っていた。島側 (cancelFishingAnims) と同じく
    // 中断時に通知を出して片付ける (魚自体は在庫・セーブ済み)。
    if (typeof (window as any).flushFishRecipeNotices === 'function') {
      (window as any).flushFishRecipeNotices();
    }
  }
  // 中断は場面遷移を伴うため、釣りカメラの寄りも残さない
  sailResetSeaFishingCameraFocus();
}

/**
 * 2026/12/26修正(周CZ): セーブ置き換えで冒険が替わったら海釣りも畳む。
 * 航行中は島メニューが隠れるため設定からの復元には現状到達しにくいが、
 * 入口が増えても置き換え前のアタリ・釣果演出・レシピ通知が置き換え後の
 * 冒険で成立しないよう、島釣りと同じ系統で防御する。レシピ通知の
 * 待ち行列は島側のリセットが先に捨てるため、ここでの中断が通知を
 * 出すことはない。クールダウンも置き換え前のものを持ち越さない。
 */
function resetSeaFishingForSaveRestore(): void {
  sailCancelSeaFishing();
  seaFishCooldownUntil = 0;
}
(window as any).resetSeaFishingForSaveRestore = resetSeaFishingForSaveRestore;

/**
 * 2026/12/26修正(周DL): セーブ置き換えで冒険が替わったら船・航行・
 * 海図・港まわりも畳む。航行中は島メニューが隠れるため設定からの
 * 復元には到達しにくいが、海図・海域お知らせ・解放演出は島で開いた
 * まま復元でき、行き先・引き上げ失敗回数・敵船/漂流物の状態は
 * 航行を終えてもメモリに残るため、置き換え前の海域名・島名・
 * 行き先・補助・沈んだ敵船が置き換え後の冒険へ漏れていた。
 * 戦闘の畳みより前に呼ぶこと(海戦の結果控えが残っていると、
 * 戦闘終了処理で大きな強敵船のボーナス等が付いてしまうため)。
 * 発見・停泊港・船体・船パーツ等のセーブ対象は restoreSailingSaveState
 * が置き換え済みのためここでは触らない。数値・報酬・解放条件は不変。
 */
// 周DL: 航行の畳み入口
function resetSailingStateForSaveRestore(): void {
  sailSaveEpoch++;
  const wasSailingOrTransitioning = sailingActive || sailTransitioning;
  // 港・ゲート・クジラ等の確認を全部閉じる(置き換え前の確認で
  // 上陸・入場・直接移動を成立させない)
  sailCloseDialogs();
  // お宝引き上げを閉じ、失敗回数(補助・完璧ボーナス条件)も捨てる
  if (sailSalvageOpen || sailSalvageState) sailSalvageClose(false);
  Object.keys(sailSalvageFailsByTreasure).forEach((id) => {
    delete sailSalvageFailsByTreasure[id];
  });
  // 敵船エンカウント演出・海戦の結果控えを捨てる
  seaBattleActive = false;
  seaBattlePending = false;
  seaBattleShip = null;
  seaBattleOutcome = null;
  sailRestoreSeaBattleContext();
  // 海図を閉じ、行き先・ページ・マーカー・ラベルを持ち越さない
  sailChartTarget = null;
  sailChartPageAreaId = 1;
  sailChartMarkers = [];
  sailChartLabelPlacements = [];
  sailChartLabelCacheKey = '';
  sailChartAnimAreas = new Set();
  sailChartAnimT = 1;
  sailChartShownRevealed = new Set(sailRevealedAreas);
  if (sailChartOpen) closeSeaChart();
  // 海域お知らせ・ステージ解放演出を閉じ、旧海域名・旧島名を残さない。
  // 見張りは置き換え後の状態で張り直す(新しい冒険のお知らせは出す)。
  if (sailAreaNoticeTimer !== null) {
    window.clearInterval(sailAreaNoticeTimer);
    sailAreaNoticeTimer = null;
  }
  sailRevealStopRender();
  if (typeof closeModal === 'function') {
    closeModal('sea-area-notice-modal');
    closeModal('stage-unlock-reveal-modal');
  }
  const noticeTitle = document.getElementById('sea-area-notice-title');
  if (noticeTitle) noticeTitle.textContent = '';
  const noticeBody = document.getElementById('sea-area-notice-body');
  if (noticeBody) noticeBody.innerHTML = '';
  const revealTitle = document.getElementById('stage-unlock-reveal-title');
  if (revealTitle) revealTitle.textContent = '';
  const revealBody = document.getElementById('stage-unlock-reveal-body');
  if (revealBody) revealBody.textContent = '';
  sailEnsureAreaNoticeWatcher();
  // 航行そのものの保留状態を初期へ戻す
  sailPromptTarget = null;
  sailDeclinedKey = null;
  sailHomeArmed = false;
  sailTransitioning = false;
  sailSpeed = 0;
  sailTurnVel = 0;
  sailInputVecX = 0;
  sailInputVecZ = 0;
  sailGateCooldownUntil = 0;
  sailGateToastAt = 0;
  sailWhirlpoolState = sailWhirlpoolInitialState();
  sailBoostFx = 0;
  sailShipDashingNow = false;
  sailTurtleWalkActive = false;
  sailTurtleMooringBlend = null;
  sailSeenEnemyShipToast = false;
  sailStage11Revealed = false;
  sailResetBigShipPresence();
  sailHideHint();
  sailUpdatePromptButton(null);
  // 敵船・漂流物・お宝目印・巨大生物はその航行かぎりの状態のため初期へ
  sailEnemyShips.forEach((ship) => {
    ship.mode = 'patrol';
    ship.respawnAt = 0;
    ship.immunityUntil = 0;
    ship.chaseSpeedNow = 0;
  });
  sailDriftStates.forEach((drift) => {
    drift.taken = false;
    drift.respawnAt = 0;
    drift.exit01 = undefined;
    drift.enter01 = undefined;
  });
  sailTreasures.forEach((treasure) => {
    treasure.exit01 = undefined;
    treasure.enter01 = undefined;
  });
  sailGiants.forEach((giant) => {
    giant.mode = 'wander';
    giant.cooldownUntil = 0;
    giant.escapeHold = 0;
    giant.chaseAt = 0;
  });
  // 海釣りの跳ね演出は、島釣りの畳みより前にここへ来てもレシピ通知を
  // 出さないよう、先に捨ててから航行を畳む(通知行列自体は島側が捨てる)
  if (seaFishAnim) {
    sailDisposeObject(seaFishAnim.fish);
    seaFishAnim = null;
  }
  if (sailingActive) endSailingMode(true);
  sailCurrentAreaId = 1;
  sailApplyAreaVisibility();
  sailRefreshHiddenIsland(true);
  sailRefreshGateVisuals();
  // 暗転解除は遷移・航行中だったときだけ(通常の置き換えで黒フラッシュを出さない)
  if (wasSailingOrTransitioning) sailFadeFromBlack(450);
}
(window as any).resetSailingStateForSaveRestore = resetSailingStateForSaveRestore;

/* ---------------------------------------------------------
   漂流物 (触れると拾える)
--------------------------------------------------------- */
function sailPickupDrift(state: SailDriftState): void {
  state.taken = true;
  state.respawnAt = performance.now() + SAIL_DRIFT_RESPAWN_SEC * 1000;
  // 二値で消さず取得包絡で縮める(再出現時刻・報酬は従来どおり即時確定)。
  // 入り包絡の途中なら大きさが跳ばない位置から退場する(お宝目印と同じ)。
  state.exit01 = typeof state.enter01 === 'number' ? 1 - state.enter01 : 0;
  state.enter01 = undefined;
  if (state.mesh) state.mesh.visible = true;
  const reward = sailRollDriftReward(Math.random(), Math.random());
  if (reward.kind === 'bait') {
    if (typeof (window as any).addFishingBait === 'function') (window as any).addFishingBait(reward.amount);
    if (typeof showToast === 'function') showToast(`漂流物を ひろった！ えさ +${reward.amount}`);
  } else {
    if (typeof (window as any).coins === 'number') (window as any).coins += reward.amount;
    if (typeof showToast === 'function') {
      showToast(reward.kind === 'jackpot'
        ? `漂流物を ひろった！ あたり！ ${reward.amount} コイン`
        : `漂流物を ひろった！ ${reward.amount} コイン`);
    }
  }
  if (typeof SFX !== 'undefined' && typeof SFX.pickup === 'function') SFX.pickup();
  if (typeof saveGame === 'function') saveGame(false);
}

/** 漂流物の再出現と浮き沈み */
function sailUpdateDrifts(now: number, dt: number = 0): void {
  sailDriftStates.forEach(state => {
    if (state.def.areaId !== sailCurrentAreaId || !state.mesh) return;
    if (state.taken) {
      // 取得包絡の間だけ見た目を残す(拾い直し判定は taken で止まったまま)
      if (typeof state.exit01 === 'number') {
        state.exit01 = Math.min(1,
          state.exit01 + Math.min(0.1, Math.max(0, dt)) / SAIL_PICKUP_EXIT_SEC);
        const scale = sailPickupExitScale01(state.exit01);
        state.mesh.scale.setScalar(Math.max(0.001, scale));
        state.mesh.position.set(state.x,
          Math.sin(sailTime * 1.2 + state.x) * 0.08 + (1 - scale) * 0.6, state.z);
        state.mesh.rotation.y = sailTime * 0.15 + state.z;
        if (state.exit01 >= 1) {
          state.exit01 = undefined;
          state.mesh.visible = false;
          state.mesh.scale.setScalar(1);
        }
        return;
      }
      if (now >= state.respawnAt) {
        const area = sailAreaById(state.def.areaId);
        const spot = sailPickDriftRespawn(area, Math.random);
        state.x = spot.x;
        state.z = spot.z;
        state.taken = false;
        // 2026/12/16 修正(モーション点検ループ30): 再出現が等倍で二値出現
        // していた(取得側は包絡済み・お宝目印は入りも包絡済み)。水面下から
        // 浮かび上がる入り包絡にする(再出現時刻・位置・報酬は不変)。
        state.enter01 = 0;
        state.mesh.scale.setScalar(0.001);
        state.mesh.visible = true;
      } else {
        return;
      }
    }
    state.mesh.position.set(state.x, Math.sin(sailTime * 1.2 + state.x) * 0.08, state.z);
    state.mesh.rotation.y = sailTime * 0.15 + state.z;
    if (typeof state.enter01 === 'number') {
      state.enter01 = Math.min(1,
        state.enter01 + Math.min(0.1, Math.max(0, dt)) / SAIL_TREASURE_ENTER_SEC);
      const enterScale = sailTreasureEnterScale01(state.enter01);
      state.mesh.scale.setScalar(Math.max(0.001, enterScale));
      state.mesh.position.y -= (1 - enterScale) * 0.6;
      if (state.enter01 >= 1) {
        state.enter01 = undefined;
        state.mesh.scale.setScalar(1);
      }
    }
  });
}

/* ---------------------------------------------------------
   海の見た目の更新 (2026/12/06 追加): 波・波紋・岸の泡・雲・航跡
--------------------------------------------------------- */
/** 波紋の濃さの包絡。周期の両端で0になり、巻き戻しで跳ばない(周期・広がりは不変) */
function sailRippleOpacity01(frac: number): number {
  const t = ((frac % 1) + 1) % 1;
  const edge = Math.min(1, Math.min(t, 1 - t) / 0.18);
  const eased = edge * edge * (3 - 2 * edge);
  // loop44: 尾が線形で山(0.18)の直後に濃さの速度が跳んでいた。
  // 尾も包絡にし山0.82・中間(0.59で0.41)・周期両端0は不変
  const tail = Math.max(0, Math.min(1, (t - 0.18) / 0.82));
  return 0.82 * (1 - tail * tail * (3 - 2 * tail)) * eased;
}

/**
 * 雲の濃さの端包絡 (2026/12/16 修正・モーション点検ループ55)。
 * 雲は海域の端(cx±(radius+60))で反対側へ回るが、濃さ0.8・
 * 大きさ30〜44のまま二値で消えて現れていた(船が東端にいれば
 * 巻き戻し地点まで最短60で、霧の遠端300〜390の内側で見える)。
 * 端の手前40だけ濃さを包絡で落とし、回った直後も同じ包絡で
 * 戻す(流れる速さ・回る位置・中央部の濃さ0.8は不変)。
 * relX は海域中心からの相対x。
 */
function sailCloudEdgeOpacity01(relX: number, radius: number): number {
  const edge = radius + 60;
  const k = Math.max(0, Math.min(1, (edge - Math.abs(relX)) / 40));
  return k * k * (3 - 2 * k);
}
if (typeof window !== 'undefined') (window as any).sailCloudEdgeOpacity01 = sailCloudEdgeOpacity01;

function sailUpdateSeaVisuals(dt: number): void {
  const vis = sailSeaVisuals.find(v => v.areaId === sailCurrentAreaId);
  if (!vis) return;
  const area = sailAreaById(sailCurrentAreaId);
  // 大きな強敵船の気配で波が荒れる (2026/12/07 追加)
  const look = sailPresenceLook(SAIL_SEA_LOOKS[sailCurrentAreaId] || SAIL_SEA_LOOKS[1]!, sailBigPresence);
  // 水面: 頂点を波で上下させ、波頭を少し明るくする
  const geo = vis.water.geometry;
  const pos = geo.attributes.position;
  const col = geo.attributes.color;
  for (let i = 0; i < pos.count; i++) {
    const lx = vis.waterBase[i * 3]!;
    const lz = vis.waterBase[i * 3 + 2]!;
    const wx = lx + area.cx, wz = lz + area.cz;
    const h = sailWaveHeight(wx, wz, sailTime, look);
    pos.setY(i, h);
    const hNorm = look.waveAmp > 0 ? h / look.waveAmp : 0;
    const bright = 1 + hNorm * 0.3;
    // 波頭の白波ときらめきを白へ寄せる (2026/12/13 海っぽさ改善)
    const white = Math.min(0.75, sailSeaCrestFoam(hNorm) + sailSeaSparkle(wx, wz, sailTime) * 0.5);
    col.setXYZ(i,
      Math.min(1, vis.waterBaseColors[i * 3]! * bright + white * 0.85),
      Math.min(1, vis.waterBaseColors[i * 3 + 1]! * bright + white * 0.92),
      Math.min(1, vis.waterBaseColors[i * 3 + 2]! * bright + white));
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  // 2026/12/16 軽量化: 法線再計算はGPUへ送られていなかったため削除(描画結果は同一)
  // 波模様をゆっくり流す (止まった板に見えないように)
  const seaMap = vis.water.material && vis.water.material.map;
  if (seaMap) {
    seaMap.offset.x = (sailTime * 0.008) % 1;
    seaMap.offset.y = (sailTime * 0.005) % 1;
  }
  // 波紋: ゆっくり広がって薄れる
  vis.ripples.forEach(rip => {
    const frac = (sailTime * 0.22 + rip.userData.phase) % 1;
    const sc = 2.0 + frac * 3.4;
    rip.scale.set(sc, sc, sc);
    // 2026/12/16 修正(モーション点検ループ19): 周期の巻き戻しで濃さが
    // 0→0.24へ跳んでいた。両端で0になる包絡にする(周期・広がりは不変)。
    rip.material.opacity = 0.24 * sailRippleOpacity01(frac) / 0.82;
    rip.position.y = -0.02 + sailWaveHeight(rip.position.x, rip.position.z, sailTime, look) * 0.6;
  });
  // 岸の泡: 寄せては返す明滅
  vis.shoreFoams.forEach(foam => {
    const ph = sailTime * 1.35 + (foam.userData.phase || 0);
    foam.material.opacity = 0.36 + 0.17 * Math.sin(ph);
    const sc = 1 + 0.025 * Math.sin(ph);
    foam.scale.set(sc, sc, sc);
  });
  // 雲: ゆっくり東へ流れ、海域の端で反対側へ回る
  vis.clouds.forEach(cloud => {
    cloud.position.x += (cloud.userData.drift || 0.5) * dt;
    if (cloud.position.x > area.cx + area.radius + 60) cloud.position.x -= (area.radius + 60) * 2;
    // loop55: 端で回る前後の濃さを包絡にし、二値で消えて現れないようにする
    if (cloud.material) {
      cloud.material.opacity = 0.8 * sailCloudEdgeOpacity01(cloud.position.x - area.cx, area.radius);
    }
    // 大きな強敵船の気配で雲も暗くなる (2026/12/07 追加)
    if (cloud.material && cloud.material.color) {
      const p = sailPresenceVisual01(sailBigPresence); // loop42包絡
      cloud.material.color.setRGB(1 - 0.38 * p, 1 - 0.34 * p, 1 - 0.26 * p);
    }
  });
}

/** 航跡のリボンと船首・船尾の泡を更新する */
function sailUpdateWake(now: number): void {
  // 2026/12/08 変更: V字の航跡と泡は実機で不要と言われたので通常航行では表示しない。
  // 2026/12/10 変更(実機指摘): 渦潮ブースト中だけ、加速の見た目として航跡と
  // 船首・船尾の泡を出す。濃さは演出の強さ (sailBoostFx) に比例し、ブーストが
  // 終われば滑らかに消える。通常航行の見た目は従来どおり無航跡。
  const fx = sailBoostFx;
  if (fx <= 0.02) {
    if (sailWakeMesh) sailWakeMesh.visible = false;
    if (sailBowFoamL) sailBowFoamL.visible = false;
    if (sailBowFoamR) sailBowFoamR.visible = false;
    if (sailSternFoam) sailSternFoam.visible = false;
    if (sailWakePoints.length) sailWakePoints = [];
    return;
  }
  const boat = sailBoat();
  if (!boat || !sailWakeMesh) return;
  const speed = Math.abs(sailSpeed);
  // 2026/12/16 修正(モーション点検ループ11): 航跡の年齢を実時間で数えると
  // 会話・メニュー復帰時に全点が一括で寿命切れになっていた。航行時計
  // (sailTime、秒)基準にし、凍結中は年齢も止める。
  void now;
  if (speed > 1.4 && sailTime - sailWakeLastAt > 0.08) {
    sailWakeLastAt = sailTime;
    sailWakePoints.push({ x: boat.position.x, z: boat.position.z, heading: sailHeading, bornAt: sailTime, speed });
    if (sailWakePoints.length > 40) sailWakePoints.shift();
  }
  sailWakePoints = sailWakePoints.filter(p => sailTime - p.bornAt < 2.6);
  const posAttr = sailWakeMesh.geometry.attributes.position;
  const colAttr = sailWakeMesh.geometry.attributes.color;
  const n = sailWakePoints.length;
  for (let i = 0; i < 40; i++) {
    const p = sailWakePoints[Math.min(i, Math.max(0, n - 1))];
    if (!p) { posAttr.setXYZ(i * 2, 0, -5, 0); posAttr.setXYZ(i * 2 + 1, 0, -5, 0); continue; }
    const age = sailTime - p.bornAt;
    const fade = sailBoostWakeFade(age, p.speed, fx);
    const halfW = 0.55 + age * 1.1;
    const px = Math.cos(p.heading), pz = -Math.sin(p.heading);
    posAttr.setXYZ(i * 2, p.x - px * halfW, 0.05, p.z - pz * halfW);
    posAttr.setXYZ(i * 2 + 1, p.x + px * halfW, 0.05, p.z + pz * halfW);
    const c = fade * 0.65;
    colAttr.setXYZ(i * 2, c * 0.85, c * 0.95, c);
    colAttr.setXYZ(i * 2 + 1, c * 0.85, c * 0.95, c);
  }
  posAttr.needsUpdate = true;
  colAttr.needsUpdate = true;
  sailWakeMesh.geometry.setDrawRange(0, Math.max(0, (n - 1) * 6));
  sailWakeMesh.visible = n > 1;
  // 船首・船尾の泡 (船の子なので位置は自動で付いてくる)。ブースト中だけ出す
  const foamBase = Math.max(0, Math.min(1, (speed - 2) / 7)) * fx;
  const pulse = 0.8 + 0.2 * Math.sin(sailTime * 7);
  if (sailBowFoamL) { sailBowFoamL.visible = foamBase > 0.02; sailBowFoamL.material.opacity = foamBase * 0.55 * pulse; }
  if (sailBowFoamR) { sailBowFoamR.visible = foamBase > 0.02; sailBowFoamR.material.opacity = foamBase * 0.55 * (1.6 - pulse); }
  if (sailSternFoam) { sailSternFoam.visible = foamBase > 0.02; sailSternFoam.material.opacity = foamBase * 0.7 * pulse; }
}

/** ブースト中の水しぶきの粒プールを用意する (36粒を再利用する) */
function sailEnsureBoostSpray(): void {
  if (sailBoostSpray) return;
  const N = 36;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  // 粒は丸いしぶきに見えるよう、円形のスプライトを貼る (四角い粒にしない)
  const cvs = document.createElement('canvas');
  cvs.width = 32; cvs.height = 32;
  const cctx = cvs.getContext('2d');
  if (cctx && typeof cctx.createRadialGradient === 'function') {
    const grad = cctx.createRadialGradient(16, 16, 2, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.6, 'rgba(234,247,255,0.85)');
    grad.addColorStop(1, 'rgba(234,247,255,0)');
    cctx.fillStyle = grad;
    cctx.fillRect(0, 0, 32, 32);
  }
  const tex = new THREE.CanvasTexture(cvs);
  sailBoostSpray = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xeaf7ff, size: 0.5, map: tex, transparent: true, opacity: 0, depthWrite: false,
  }));
  sailBoostSpray.frustumCulled = false;
  sailBoostSpray.visible = false;
  sailBoostSprayData = Array.from({ length: N }, () => ({ vx: 0, vy: 0, vz: 0, life: 0 }));
  islandScene.add(sailBoostSpray);
}

/** ブースト中の水しぶきを進める (船首の両脇から後ろへ飛ばす) */
function sailUpdateBoostSpray(dt: number): void {
  sailEnsureBoostSpray();
  if (!sailBoostSpray) return;
  const fx = sailBoostFx;
  const boat = sailBoat();
  // 2026/12/16 修正(モーション点検ループ43): 濃さ0.0425のまま
  // fx=0.05で粒全体が二値消失していた。発生条件(fx>0.05)と濃さ式は
  // 不変で、残った粒だけ濃さ0.00085まで薄れてから畳む。
  if (fx <= 0.001 || !boat) { sailBoostSpray.visible = false; return; }
  sailBoostSpray.visible = true;
  sailBoostSpray.material.opacity = 0.85 * fx;
  const posAttr = sailBoostSpray.geometry.attributes.position;
  const fxv = Math.sin(sailHeading), fzv = Math.cos(sailHeading);
  const sxv = Math.cos(sailHeading), szv = -Math.sin(sailHeading);
  // 少しずつ新しい粒を船首から出す (全粒を毎フレーム出し直さない)。
  // 2026/12/16 修正(モーション点検ループ14): 発生ゲートが実時間基準で、
  // 会話・メニュー・海図の凍結中(dt=0)も粒だけ出し直して船首に溜まっていた。
  // 航行時計 sailTime 基準にし、凍結中は発生も止める(間隔70msは不変)。
  if (fx > 0.05 && dt > 0 && sailTime - sailBoostSprayLastAt > 0.07) {
    sailBoostSprayLastAt = sailTime;
    let spawned = 0;
    for (let i = 0; i < sailBoostSprayData.length && spawned < 3; i++) {
      const d = sailBoostSprayData[i]!;
      if (d.life > 0) continue;
      const side = (spawned % 2 === 0 ? 1 : -1) * (0.55 + Math.random() * 0.25);
      posAttr.setXYZ(i,
        boat.position.x + fxv * 1.5 + sxv * side,
        boat.position.y + 0.25,
        boat.position.z + fzv * 1.5 + szv * side);
      d.vx = -fxv * (1.6 + Math.random() * 1.2) + sxv * side * 1.6;
      d.vz = -fzv * (1.6 + Math.random() * 1.2) + szv * side * 1.6;
      d.vy = 1.5 + Math.random() * 1.1;
      d.life = 0.55 + Math.random() * 0.25;
      spawned++;
    }
  }
  for (let i = 0; i < sailBoostSprayData.length; i++) {
    const d = sailBoostSprayData[i]!;
    if (d.life <= 0) { posAttr.setXYZ(i, 0, -5, 0); continue; }
    d.life -= dt;
    d.vy -= 6.5 * dt;
    posAttr.setXYZ(i,
      posAttr.getX(i) + d.vx * dt,
      Math.max(-4, posAttr.getY(i) + d.vy * dt),
      posAttr.getZ(i) + d.vz * dt);
  }
  posAttr.needsUpdate = true;
}

/** 画面端のスピードラインを演出の強さに合わせる (ブースト中だけ出す) */
function sailApplyBoostSpeedLines(): void {
  const el = document.getElementById('sailing-speed-lines');
  if (!el) return;
  const fx = sailingActive ? sailBoostFx : 0;
  // loop44: fx=0.02で濃さ0.0088〜0.02のまま二値消失していた。
  // 閾値を外し濃さ式のまま0まで薄れる形にする(最大濃さは不変)
  const opacity = fx * (0.72 + 0.28 * Math.sin(sailTime * 9));
  el.style.opacity = String(Math.round(opacity * 100) / 100);
  el.style.transform = `scale(1.18) rotate(${Math.sin(sailTime * 2.2) * 1.6}deg)`;
}

/* ---------------------------------------------------------
   敵船の更新と海上戦闘 (2026/12/06 追加)
--------------------------------------------------------- */

let sailHeroLineHideTimer: { cancel: () => void } | null = null;
/** 主人公のセリフ欄 (航行中専用) を出す。会話ボックスとは別物で、操作は止めない */
function sailShowHeroLine(text: string, speaker = 'あなた'): void {
  const el = document.getElementById('sailing-hero-line');
  const textEl = document.getElementById('sailing-hero-line-text');
  if (!el || !textEl) return;
  const nameEl = el.querySelector('.sail-hero-name');
  if (nameEl) nameEl.textContent = speaker;
  textEl.textContent = text;
  if (sailHeroLineHideTimer) { sailHeroLineHideTimer.cancel(); sailHeroLineHideTimer = null; }
  // 2026/12/16 修正(モーション点検ループ24): display:flexと可視クラスを
  // 同フレームで付けていたため opacity の遷移が始まらず二値出現し、
  // 消す側も display:none 同時でフェードが一度も見えていなかった。
  // 出すときは1フレーム置いてから可視化し、消すときは遷移後に畳む
  // (表示時間・文言は不変。pointer-events:none なので操作は妨げない)。
  const wasHidden = el.style.display === 'none' || !el.classList.contains('sailing-hero-line-visible');
  el.style.display = 'flex';
  if (wasHidden) {
    el.classList.remove('sailing-hero-line-visible');
    requestAnimationFrame(() => {
      // rAF前に隠された場合(タブ非表示を挟む等)は可視化しない
      if (el.style.display !== 'none' && !sailHeroLineHideTimer) {
        el.classList.add('sailing-hero-line-visible');
      }
    });
  }
}

function sailHideHeroLine(): void {
  const el = document.getElementById('sailing-hero-line');
  if (!el) return;
  el.classList.remove('sailing-hero-line-visible');
  if (el.style.display === 'none') return;
  if (sailHeroLineHideTimer) sailHeroLineHideTimer.cancel();
  const fold = () => {
    sailHeroLineHideTimer = null;
    if (!el.classList.contains('sailing-hero-line-visible')) el.style.display = 'none';
  };
  const schedule = (window as any).scheduleHeldTimeout as
    ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
  if (typeof schedule === 'function') {
    sailHeroLineHideTimer = schedule(fold, 360);
  } else {
    const id = window.setTimeout(fold, 360);
    sailHeroLineHideTimer = { cancel: () => window.clearTimeout(id) };
  }
}

/** 気配の暗転ベール (画面の縁が暗くなる) の不透明度を気配の強さに合わせる */
function sailApplyPresenceVeil(): void {
  const opacity = Math.round(sailPresenceVisual01(sailBigPresence) * 40) / 100; // 0〜0.40(loop42包絡)
  if (Math.abs(opacity - sailVeilOpacityShown) < 0.01) return;
  sailVeilOpacityShown = opacity;
  const veil = document.getElementById('sailing-presence-veil');
  if (veil) veil.style.opacity = String(opacity);
}

/** 気配の状態を初期化する (出航・帰港・戦闘開始時) */
function sailResetBigShipPresence(): void {
  sailBigPresence = 0;
  sailBigPresent = false;
  sailBigLineShown = false;
  sailBigLineUntil = 0;
  sailHideHeroLine();
  sailApplyPresenceVeil();
}

/**
 * 大きな強敵船の気配の更新 (2026/12/07 追加)。
 * 近づくと気配の強さが上がって海が荒れ、主人公がセリフで気づく。
 * セリフは1回の接近で1回だけ。離れると雰囲気は戻る。
 */
function sailUpdateBigShipPresence(dt: number, now: number, bx: number, bz: number, holdPosition: boolean = false): void {
  let nearest = Infinity;
  for (const s of sailEnemyShips) {
    // 追跡・帰還中でも気配は伝わる (沈没・離脱・再出現待ちでは伝わらない)
    if (!s.def.big || s.def.areaId !== sailCurrentAreaId) continue;
    if (s.mode !== 'patrol' && s.mode !== 'chase' && s.mode !== 'return') continue;
    nearest = Math.min(nearest, Math.hypot(bx - s.x, bz - s.z));
  }
  sailBigPresent = sailBigShipPresenceTarget(nearest, sailBigPresent);
  if (!sailBigPresent) sailBigLineShown = false;
  const target = sailBigPresent ? 1 : 0;
  const step = dt * 0.7;
  sailBigPresence = target > sailBigPresence
    ? Math.min(target, sailBigPresence + step)
    : Math.max(target, sailBigPresence - step);
  // セリフ: 気配の範囲に入ったら1回だけ。会話・確認・海図と重なる間は待つ
  // 2026/12/16 修正(モーション点検ループ15・横展開): 釣り・海亀歩行等の
  // holdPosition 中も出さない(気配の強さ自体は従来どおり進める)
  if (sailBigPresent && !sailBigLineShown && sailingActive && !seaBattleActive && !seaBattlePending
    && !sailTransitioning && !sailChartOpen && !sailInputBlocked() && !holdPosition) {
    sailBigLineShown = true;
    sailBigLineUntil = now + 3800;
    // 2026/12/10 変更(敵船の表示名): 船の名前とそろえる
    // 2026/12/13 変更(ユーザー要望): 主人公の気づきではなく、桜餅の警告にする。
    // 1回の接近で1回だけ(離れると sailBigLineShown が戻り、再接近で再表示)。操作は止めない。
    const bigShip = sailEnemyShips.find(s => s.def.big && s.def.areaId === sailCurrentAreaId);
    sailShowHeroLine(bigShip
      ? sailCaptainWarningLine(sailEnemyShipDisplayName(bigShip.def))
      : SAIL_BIG_PRESENCE_LINE, SAIL_CAPTAIN_WARNING_SPEAKER);
  }
  if (sailBigLineUntil > 0 && now >= sailBigLineUntil) {
    sailBigLineUntil = 0;
    sailHideHeroLine();
  }
  sailApplyPresenceVeil();
}

/* ---------------------------------------------------------
   巨大生物の更新 (2026/12/08 追加)
   クジラ: 近づくと船の横で並走し、ときどき潮を吹く
   クラゲ: ゆっくり漂い、夕方・夜に光る
   海亀: ゆっくり泳ぐ。近づくと甲羅の島に上陸できる
   影: 近づくと追いかけてくる。ダッシュでまける。捕まると水しぶきで押し出されるだけ
--------------------------------------------------------- */
function sailGiantToastFirst(state: SailGiantState, text: string): void {
  if (!sailGiantMarkSeen(state.def.id)) return;
  // 2026/12/10 追加(お宝地図): でかクジラ初遭遇で t2b の地図
  sailCheckTreasureMapGrants();
  // 2026/12/09 追加(会話選択肢の拡大): 初回遭遇はトーストではなく会話で出し、返事を3トーンで選ぶ
  if (typeof showDialogue !== 'function') {
    if (typeof showToast === 'function') showToast(text);
    return;
  }
  const reactions: Record<string, { title: string; s: [string, string, string]; n: [string, string, string]; f: [string, string, string] }> = {
    whale: { title: 'でかクジラへの へんじ',
      s: ['一緒に泳ごう！', '一緒に泳ごう！', 'でかクジラは、嬉しそうに潮を吹いた。'],
      n: ['こんにちは！', 'こんにちは！', 'でかクジラは、ゆっくりと船の横に付いた。'],
      f: ['潮、かけないでね？', '潮、かけないでね？', 'でかクジラは、いたずらっぽく潮を吹いた。'] },
    jelly: { title: 'クラゲの群れへの へんじ',
      s: ['きれいだね……', 'きれいだね……。', 'クラゲたちは、ふわりと光って答えた。'],
      n: ['こんにちは！', 'こんにちは！', 'クラゲたちは、ゆっくりと漂い続けた。'],
      f: ['刺さないでね？', '刺さないでね？', 'クラゲたちは、遠くでふわりと光った。'] },
    turtle: { title: '巨大海亀への へんじ',
      s: ['甲羅の島、すごい！', '甲羅の島、すごい！', '巨大海亀は、のんびりと泳ぎ続けた。'],
      n: ['こんにちは！', 'こんにちは！', '巨大海亀は、ゆっくりと首を動かした。'],
      f: ['背中、乗ってもいい？', '背中、乗ってもいい？', '巨大海亀は、甲羅の島をこちらへ向けてくれた。'] },
  };
  const r = reactions[state.def.kind];
  if (!r) { if (typeof showToast === 'function') showToast(text); return; }
  const opt = (o: [string, string, string], tone: string) => ({
    label: o[0], tone,
    lines: [{ name: 'あなた', text: o[1] }, o[2]],
  });
  showDialogue([
    { name: state.def.name, text },
    {
      choiceTitle: r.title,
      choicePrompt: 'なんて言う？',
      choice: [opt(r.s, 'serious'), opt(r.n, 'normal'), opt(r.f, 'funny')],
    },
  ]);
}

/**
 * クジラの潮吹きの出入り包絡 (2026/12/16 追加・モーション点検ループ17)。
 * 0.9秒の表示が二値で出て二値で消えていた。開始0.18秒で噴き上がり、
 * 終わり0.3秒でしぼむ形にする(表示時間・間隔の抽選は不変)。
 */
function sailSpoutEnvelope01(ageSec: number, durationSec: number = 0.9): number {
  if (ageSec <= 0 || ageSec >= durationSec) return 0;
  const rise = Math.min(1, ageSec / 0.18);
  const fall = Math.min(1, (durationSec - ageSec) / 0.3);
  const k = Math.min(rise, fall);
  return k * k * (3 - 2 * k);
}

/**
 * 巨大生物の見た目の向きを移動方向へ寄せる(2026/12/16 追加・モーション
 * 点検ループ20)。クジラの並走・影の追跡は heading が目標方向へ即時
 * スナップし、船が回ると体が一瞬で反転していた。移動・速度・判定は
 * heading のまま変えず、表示だけ指数寄せする(初回は即時)。
 */
function sailGiantDisplayHeadingStep(current: number, target: number, dt: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-3 * Math.max(0, dt)));
}
function sailApplyGiantDisplayHeading(st: SailGiantState, dt: number): void {
  if (typeof st.displayHeading !== 'number') st.displayHeading = st.heading;
  st.displayHeading = sailGiantDisplayHeadingStep(st.displayHeading, st.heading, dt);
  st.mesh.rotation.y = st.displayHeading + Math.PI;
}

/**
 * 甲羅の島の初回宝箱の取得包絡(2026/12/16 追加・モーション点検ループ23)。
 * 初上陸の瞬間に chest.visible=false で二値消失していた。報酬・フラグは
 * 即時確定のまま、宝箱だけ持ち上げながら縮めて消す。p=0で等倍・高さ0、
 * p=1で倍率0・持ち上げ最大。両端の速度は0。
 */
const SAIL_TURTLE_CHEST_EXIT_SEC = 0.45;
function sailTurtleChestExitScale01(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  return 1 - c * c * (3 - 2 * c);
}
function sailTurtleChestExitLiftY(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  return c * c * (3 - 2 * c) * 0.7;
}

function sailUpdateGiants(dt: number, now: number, holdPosition: boolean): void {
  const boat = sailBoat();
  if (!boat) return;
  const bx = boat.position.x, bz = boat.position.z;
  const slot = (typeof window.getGameTimeSlot === 'function') ? window.getGameTimeSlot() : 'day';
  for (const st of sailGiants) {
    if (st.def.areaId !== sailCurrentAreaId) continue;
    const dist = Math.hypot(bx - st.x, bz - st.z);
    if (st.def.kind === 'whale') {
      if (dist < 48 && !holdPosition) {
        if (st.mode !== 'escort') {
          st.mode = 'escort';
          sailGiantToastFirst(st, 'でかクジラが 近づいてきた！ 並走してくれている');
        }
        // 船の横 (進行方向の右側) に付く
        const sideX = Math.cos(sailHeading), sideZ = -Math.sin(sailHeading);
        const tx = bx + sideX * 11, tz = bz + sideZ * 11;
        const dx = tx - st.x, dz = tz - st.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.5) {
          const sp = Math.min(14, 4 + d * 0.5);
          st.x += (dx / d) * sp * dt;
          st.z += (dz / d) * sp * dt;
          st.heading = Math.atan2(dx, dz);
        }
        if (now >= st.spoutAt) {
          st.spoutAt = now + 5000 + Math.random() * 4000;
          st.spoutStartSailTime = sailTime;
          st.spoutUntilSailTime = sailTime + 0.9;
        }
      } else {
        st.mode = 'wander';
        st.heading += Math.sin(sailTime * 0.3 + st.phase) * dt * 0.25;
        st.x += Math.sin(st.heading) * 3.2 * dt;
        st.z += Math.cos(st.heading) * 3.2 * dt;
        const hd = Math.hypot(st.x - st.def.homeX, st.z - st.def.homeZ);
        if (hd > 70) st.heading = Math.atan2(st.def.homeX - st.x, st.def.homeZ - st.z);
      }
      const spout = st.mesh.userData.spout;
      if (spout) {
        const spoutK = sailTime < st.spoutUntilSailTime
          ? sailSpoutEnvelope01(sailTime - st.spoutStartSailTime) : 0;
        spout.visible = spoutK > 0.01;
        if (spout.visible) {
          spout.scale.set(0.6 + 0.4 * spoutK, Math.max(0.05, spoutK), 0.6 + 0.4 * spoutK);
          spout.traverse((drop: any) => {
            if (drop && drop.material && typeof drop.material.opacity === 'number') {
              drop.material.opacity = 0.85 * spoutK;
            }
          });
        }
      }
      st.mesh.position.set(st.x, Math.sin(sailTime * 0.9 + st.phase) * 0.35 - 0.2, st.z);
      sailApplyGiantDisplayHeading(st, dt);
      const tail = st.mesh.userData.tail;
      if (tail) tail.rotation.y = Math.sin(sailTime * 2.2 + st.phase) * 0.35;
    } else if (st.def.kind === 'jelly') {
      st.phase += dt * 0.12;
      st.x = st.def.homeX + Math.cos(st.phase) * 16;
      st.z = st.def.homeZ + Math.sin(st.phase) * 16;
      st.mesh.position.set(st.x, 0, st.z);
      // 発光の脈動: 昼も弱く光り、夕方・夜は強く明滅する (夜でも読める形)
      const pulse = 0.5 + 0.5 * Math.sin(sailTime * 2.1 + st.phase * 3);
      const glowBase = slot === 'evening' ? 1.35 : 0.32;
      const glowAmp = slot === 'evening' ? 0.75 : 0.22;
      const bellMats = st.mesh.userData.bellMats || [];
      // 2026/12/16 修正(モーション点検ループ17): 時間帯が変わった瞬間に
      // 灯りだけ二値で跳んでいた(発光は寄せ済み)。同じ寄せでそろえ、
      // 係数もフレームレート依存の dt*3 から指数寄せへ(60fpsでほぼ同値)。
      const glowBlend = 1 - Math.exp(-3 * Math.max(0, dt));
      bellMats.forEach((m: any) => {
        m.emissiveIntensity += ((glowBase + pulse * glowAmp) - m.emissiveIntensity) * glowBlend;
      });
      const coreMat = st.mesh.userData.coreMat;
      if (coreMat) coreMat.opacity = 0.75 + pulse * 0.25;
      const glowLight = st.mesh.userData.glowLight;
      if (glowLight) {
        const glowTarget = slot === 'evening' ? 0.9 + pulse * 1.1 : 0;
        glowLight.intensity += (glowTarget - glowLight.intensity) * glowBlend;
      }
      const jellies = st.mesh.userData.jellies || [];
      jellies.forEach((j: any) => {
        // 傘をすぼめる→浮く、の泳ぎの脈動
        const swim = Math.sin(sailTime * 1.7 + j.userData.phase);
        j.position.y = j.userData.baseY + swim * 0.34;
        const s = 1 + swim * 0.11;
        j.scale.set(s, 2 - s, s);
        const ripple = j.userData.ripple;
        if (ripple) {
          const rs = 1 + (0.5 + 0.5 * Math.sin(sailTime * 1.7 + j.userData.phase - 1.2)) * 0.45;
          ripple.scale.set(rs, rs, 1);
        }
      });
      // 2026/12/16 修正(モーション点検ループ15): 釣り・遷移・海亀歩行等の
      // holdPosition 中は初回会話を開かない(クジラ・巨大影と同じガード)。
      // 距離・報酬は不変で、解除後に範囲内ならその時点で開く。
      if (dist < 30 && !holdPosition) {
        sailGiantToastFirst(st, slot === 'evening'
          ? 'クラゲの群れが 光っている……！'
          : 'クラゲの群れが 漂っている。夕方になると 光るらしい');
      }
    } else if (st.def.kind === 'turtle') {
      // 2026/12/10 変更(実機指摘: 甲羅の島へ本格的に入りたい): 船が近くにいる間と
      // 上陸中は泳ぎを止める (船が置いていかれたり、接岸がぶれたりしない)
      const turtlePaused = sailTurtleWalkActive || dist < 18;
      if (!turtlePaused) {
        st.phase += dt * 0.05;
        const nx = st.def.homeX + Math.cos(st.phase) * 26;
        const nz = st.def.homeZ + Math.sin(st.phase) * 26;
        st.heading = Math.atan2(nx - st.x, nz - st.z);
        st.x = nx; st.z = nz;
      }
      st.mesh.position.set(st.x, Math.sin(sailTime * 0.7 + st.phase) * 0.2, st.z);
      st.mesh.rotation.y = st.heading + Math.PI;
      const chest = st.mesh.userData.turtleChest;
      if (chest) {
        const flags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
          : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
        // 初上陸で受け取った瞬間だけ取得包絡を始める(再訪時は構築時に非表示)
        if (flags.giantTurtleLanded && chest.visible
          && typeof chest.userData.turtleChestExit01 !== 'number') {
          chest.userData.turtleChestExit01 = 0;
        }
        if (typeof chest.userData.turtleChestExit01 === 'number') {
          // メニュー・会話等の停止中(holdPosition)は包絡を消費しない
          chest.userData.turtleChestExit01 = Math.min(1,
            chest.userData.turtleChestExit01
            + (holdPosition ? 0 : Math.min(0.1, Math.max(0, dt))) / SAIL_TURTLE_CHEST_EXIT_SEC);
          const exitP = chest.userData.turtleChestExit01;
          const exitScale = sailTurtleChestExitScale01(exitP);
          chest.scale.setScalar(Math.max(0.001, exitScale));
          chest.position.y = (chest.userData.turtleChestBaseY ?? 3.35)
            + sailTurtleChestExitLiftY(exitP);
          if (exitP >= 1) {
            chest.visible = false;
            chest.scale.setScalar(1);
            chest.position.y = chest.userData.turtleChestBaseY ?? 3.35;
            delete chest.userData.turtleChestExit01;
          }
        } else {
          chest.visible = !flags.giantTurtleLanded;
        }
      }
      // 同上: 甲羅の島を歩いている最中など holdPosition 中は開かない
      if (dist < 34 && !holdPosition) sailGiantToastFirst(st, '甲羅の上に 島がある 巨大海亀だ！ 近づくと 上陸できそう');
    } else {
      // 巨大な影
      // 2026/12/16 修正(モーション点検ループ12): 釣り中・海亀歩行中・
      // メニュー等の holdPosition 中も追跡が進み、捕捉で船が押し出されたり
      // 逃走・諦め判定が消費されたりしていた。追跡開始だけでなく追跡中も
      // 止め、実時間の期限(chaseAt/cooldownUntil)は止まっていた分だけ
      // 繰り延べる(dt=0の停止フレームでも now は進むため実時間差で測る)。
      const shadowFrameMs = st.lastNow > 0 ? Math.max(0, Math.min(100, now - st.lastNow)) : 0;
      st.lastNow = now;
      if (holdPosition) {
        if (st.chaseAt > 0) st.chaseAt += shadowFrameMs;
        if (st.cooldownUntil > now) st.cooldownUntil += shadowFrameMs;
      } else if (st.mode === 'chase') {
        const dx = bx - st.x, dz = bz - st.z;
        const d = Math.hypot(dx, dz) || 1;
        st.x += (dx / d) * SAIL_SHADOW_CHASE_SPEED * dt;
        st.z += (dz / d) * SAIL_SHADOW_CHASE_SPEED * dt;
        st.heading = Math.atan2(dx, dz);
        if (d < 7) {
          // 捕まった: 水しぶきで船が押し出されるだけ (罰なし)
          st.mode = 'cooldown';
          st.cooldownUntil = now + 25000;
          sailSpeed = Math.min(SAIL_MAX_SPEED * 1.6, sailSpeed + 6);
          if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.shipCrash === 'function') (window as any).SFX.shipCrash();
          if (typeof showToast === 'function') showToast('巨大な影が 船の下を くぐった！ 水しぶきで 押し出された');
        } else if (d > 52) {
          st.escapeHold += dt;
          if (st.escapeHold > 4) {
            st.mode = 'cooldown';
            st.cooldownUntil = now + 30000;
            if (sailGiantMarkSeen(st.def.id)) {
              const reward = (typeof (window as any).scaleCoinReward === 'function')
                ? (window as any).scaleCoinReward(1000) : 1000;
              if (typeof window.coins === 'number') window.coins += reward;
              if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
              // 2026/12/09 追加(会話選択肢の拡大): 初回に影をまいたときは会話で喜びの返事を選ぶ
              if (typeof showDialogue === 'function') {
                showDialogue([
                  { name: '巨大な影', text: `影を まいた！ ごほうびに ${reward}コイン もらった` },
                  {
                    choiceTitle: '巨大な影への へんじ',
                    choicePrompt: 'なんて言う？',
                    choice: [
                      { label: '逃げ切った！', tone: 'serious', lines: [
                        { name: 'あなた', text: '逃げ切った！' },
                        '巨大な影は、深みへと消えていった。',
                      ]},
                      { label: 'やったー！', tone: 'normal', lines: [
                        { name: 'あなた', text: 'やったー！' },
                        '海の底で、大きな影がゆっくりと離れていった。',
                      ]},
                      { label: 'もう追いかけてこないでね', tone: 'funny', lines: [
                        { name: 'あなた', text: 'もう追いかけてこないでね。' },
                        '巨大な影は、背びれを一振りして消えた。……また来そうだ。',
                      ]},
                    ],
                  },
                ]);
              } else if (typeof showToast === 'function') showToast(`影を まいた！ ごほうびに ${reward}コイン もらった`);
            } else if (typeof showToast === 'function') {
              showToast('影を まいた！');
            }
            // 2026/12/10 追加(お宝地図): 影を初めてまくと t4a の地図
            sailCheckTreasureMapGrants();
          }
        } else {
          st.escapeHold = 0;
        }
        if (now - st.chaseAt > 35000) {
          st.mode = 'cooldown';
          st.cooldownUntil = now + 20000;
          if (typeof showToast === 'function') showToast('影は あきらめて 深みに 消えた');
        }
      } else {
        st.mode = now < st.cooldownUntil ? 'cooldown' : 'wander';
        st.heading += Math.sin(sailTime * 0.4 + st.phase) * dt * 0.3;
        st.x += Math.sin(st.heading) * 4.5 * dt;
        st.z += Math.cos(st.heading) * 4.5 * dt;
        const hd = Math.hypot(st.x - st.def.homeX, st.z - st.def.homeZ);
        if (hd > 80) st.heading = Math.atan2(st.def.homeX - st.x, st.def.homeZ - st.z);
        if (st.mode === 'wander' && dist < 55 && !holdPosition) {
          st.mode = 'chase';
          st.chaseAt = now;
          st.escapeHold = 0;
          if (typeof showToast === 'function') showToast('巨大な影が 近づいてくる！ ダッシュで まこう');
        }
      }
      st.mesh.position.set(st.x, Math.sin(sailTime * 1.1 + st.phase) * 0.15, st.z);
      sailApplyGiantDisplayHeading(st, dt);
      const fin = st.mesh.userData.fin;
      if (fin) fin.rotation.z = Math.sin(sailTime * 2.6 + st.phase) * 0.12;
    }
  }
}

/** 甲羅の島への上陸報酬 (純関数)。初回だけ宝物、以降は休憩の全回復のみ */
function sailTurtleLandingReward(first: boolean): { coins: number; berries: number; nuts: number; heal: boolean } {
  return first
    ? { coins: 1500, berries: 5, nuts: 5, heal: true }
    : { coins: 0, berries: 0, nuts: 0, heal: true };
}

/** 甲羅の島を歩いている状態 (2026/12/10 追加) */
let sailTurtleWalkActive = false;
let sailTurtleWalkLocal = { lx: 0, lz: 2.6 };
let sailTurtleWalkHeading = 0;
let sailTurtleWalkCamYaw = 0;
let sailTurtleWalkY = 3.35; // 主人公の足元の高さ (地面へ滑らかに寄せる)
// 上陸直後の係留ブレンド(船が係留位置・向きへ瞬間移動しないよう短時間で寄せる)
let sailTurtleMooringBlend: { t: number; fromX: number; fromZ: number; fromHeading: number } | null = null;

function sailTurtleStateNow(): SailGiantState | null {
  return sailGiants.find(g => g.def.kind === 'turtle' && g.def.areaId === sailCurrentAreaId) || null;
}

/**
 * 甲羅の島への上陸 (2026/12/08 追加、2026/12/10 に歩ける島へ整備)。
 * 初回は宝物、以降は休憩で全回復。上陸中は海亀が止まり、船は桟橋に
 * 係留される。桟橋のそばで「船にもどる」ボタンが出る。
 */
function sailLandOnTurtle(): void {
  if (!sailingActive || sailTransitioning || sailTurtleWalkActive || seaBattlePending || seaBattleActive) return;
  const turtle = sailTurtleStateNow();
  const boat = sailBoat();
  if (!turtle || !boat) return;
  const flags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
    : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
  const first = !flags.giantTurtleLanded;
  flags.giantTurtleLanded = true;
  sailGiantMarkSeen('turtle');
  const rewardDef = sailTurtleLandingReward(first);
  if (rewardDef.heal && typeof healPartyFully === 'function') healPartyFully();
  if (first) {
    const reward = (typeof (window as any).scaleCoinReward === 'function')
      ? (window as any).scaleCoinReward(rewardDef.coins) : rewardDef.coins;
    if (typeof window.coins === 'number') window.coins += reward;
    if (typeof window.addCompostBerries === 'function') window.addCompostBerries(rewardDef.berries);
    if (typeof window.addCompostNuts === 'function') window.addCompostNuts(rewardDef.nuts);
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
    if (typeof showToast === 'function') showToast(`甲羅の島に 上陸した！ 宝物 ${reward}コイン と 野いちご・木の実を 見つけた。桟橋から船にもどれるよ`);
  } else {
    if (typeof showToast === 'function') showToast('甲羅の島で ひとやすみした。みかた全員 かんぜんかいふく！ 桟橋から船にもどれるよ');
  }
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.cure === 'function') (window as any).SFX.cure();
  // 2026/12/10 追加(お宝地図): 甲羅の島への初上陸で t3b の地図
  sailCheckTreasureMapGrants();
  // 船を桟橋に係留し、主人公を甲羅の上へ出す。船の位置・向きは
  // sailUpdateTurtleWalkFrame が約0.6秒かけて係留位置へ寄せる
  // (上陸の瞬間に船だけ瞬間移動して見えていた)。判定用の sailHeading は即時確定。
  const anchor = sailTurtleBoatAnchor(turtle.x, turtle.z, turtle.heading);
  sailTurtleMooringBlend = {
    t: 0, fromX: boat.position.x, fromZ: boat.position.z, fromHeading: sailHeading,
  };
  sailHeading = anchor.heading;
  sailCamYaw = anchor.heading;
  sailSpeed = 0;
  sailTurnVel = 0;
  sailInputVecX = 0;
  sailInputVecZ = 0;
  sailTurtleWalkActive = true;
  sailTurtleWalkLocal = { lx: 0, lz: 2.6 };
  sailTurtleWalkHeading = turtle.heading;
  sailTurtleWalkCamYaw = turtle.heading;
  const hero: any = (typeof window !== 'undefined') ? (window as any).islandPlayer : null;
  if (hero) hero.visible = true;
  sailPlaceTurtleWalker(true);
  sailSnapTurtleWalkCamera();
  if (typeof saveGame === 'function') saveGame(false);
}
(window as any).sailLandOnTurtle = sailLandOnTurtle;

/** 甲羅の島から船にもどる */
function sailTurtleReboard(): void {
  if (!sailTurtleWalkActive) return;
  sailTurtleWalkActive = false;
  sailTurtleMooringBlend = null;
  const hero: any = (typeof window !== 'undefined') ? (window as any).islandPlayer : null;
  if (hero) hero.visible = false;
  sailSpeed = 0;
  sailTurnVel = 0;
  sailInputVecX = 0;
  sailInputVecZ = 0;
  sailDeclinedKey = 'turtle'; // すぐ自動で開き直さない (案内ボタンからは再上陸できる)
  sailUpdatePromptButton(null);
  if (typeof showToast === 'function') showToast('船にもどった');
  if (typeof saveGame === 'function') saveGame(false);
}
(window as any).sailTurtleReboard = sailTurtleReboard;

/** 主人公を甲羅の上の歩行位置へ置く。高さは地面 (斜面含む) へ滑らかに寄せる */
function sailPlaceTurtleWalker(snapY = false, dt = 0): void {
  const turtle = sailTurtleStateNow();
  const hero: any = (typeof window !== 'undefined') ? (window as any).islandPlayer : null;
  if (!turtle || !hero) return;
  const p = sailTurtleWorldPos(turtle.x, turtle.z, turtle.heading, sailTurtleWalkLocal.lx, sailTurtleWalkLocal.lz);
  const meshY = turtle.mesh ? turtle.mesh.position.y : 0;
  const groundY = meshY + sailTurtleGroundY(sailTurtleWalkLocal.lx, sailTurtleWalkLocal.lz);
  if (snapY || dt <= 0) sailTurtleWalkY = groundY;
  else sailTurtleWalkY += (groundY - sailTurtleWalkY) * (1 - Math.exp(-10 * dt));
  hero.position.set(p.x, sailTurtleWalkY, p.z);
  hero.rotation.y = sailTurtleWalkHeading;
}

/** 甲羅の島の歩行カメラを即座に合わせる */
function sailSnapTurtleWalkCamera(): void {
  const hero: any = (typeof window !== 'undefined') ? (window as any).islandPlayer : null;
  if (!hero || typeof islandCamera === 'undefined') return;
  const px = hero.position.x, py = hero.position.y, pz = hero.position.z;
  islandCamera.position.set(
    px - Math.sin(sailTurtleWalkCamYaw) * 6.5,
    py + 3.4,
    pz - Math.cos(sailTurtleWalkCamYaw) * 6.5
  );
  islandCamera.lookAt(px, py + 1.2, pz);
}

/**
 * 甲羅の島を歩く1フレーム (updateSailing から呼ばれる)。
 * 船は桟橋に係留したまま、海亀も止まっている。敵船は止めておくので
 * 歩いている間に戦闘は始まらない。
 */
function sailUpdateTurtleWalkFrame(dt: number, now: number, blocked: boolean): void {
  const boat = sailBoat();
  const turtle = sailTurtleStateNow();
  if (!boat || !turtle) { sailTurtleReboard(); return; }
  // 海の見た目と生物は止めたまま更新する (海亀は sailUpdateGiants 側で停止)
  sailUpdateSeaVisuals(dt);
  sailUpdateEnemyShips(dt, now, true);
  sailUpdateGiants(dt, now, true);
  sailUpdateTreasures(dt);
  // 船は桟橋に係留 (海亀が止まっているので位置は変わらない)
  const anchor = sailTurtleBoatAnchor(turtle.x, turtle.z, turtle.heading);
  // 係留中も波の高さと船体の揺れを付ける(高さと傾きが凍って浮く/沈んで見えていた)
  const mooredSway = sailHullSway(sailTime, 0, 0, boat.userData && typeof boat.userData.bobPhase === 'number' ? boat.userData.bobPhase : 0);
  // 係留ブレンド中は上陸前の位置・向きから滑らかに寄せる(表示のみ)
  let dispX = anchor.x, dispZ = anchor.z, dispHeading = anchor.heading;
  if (sailTurtleMooringBlend) {
    const mb = sailTurtleMooringBlend;
    mb.t = Math.min(1, mb.t + Math.max(0, dt) / 0.6);
    const e = mb.t * mb.t * (3 - 2 * mb.t);
    dispX = mb.fromX + (anchor.x - mb.fromX) * e;
    dispZ = mb.fromZ + (anchor.z - mb.fromZ) * e;
    dispHeading = mb.fromHeading + sailAngleDiff(mb.fromHeading, anchor.heading) * e;
    if (mb.t >= 1) sailTurtleMooringBlend = null;
  }
  boat.position.set(dispX,
    sailWaveHeight(dispX, dispZ, sailTime, sailPresenceLook(SAIL_SEA_LOOKS[sailCurrentAreaId] || SAIL_SEA_LOOKS[1]!, sailBigPresence)) * 0.7 + mooredSway.y,
    dispZ);
  boat.rotation.order = 'YXZ';
  boat.rotation.set(mooredSway.pitch, dispHeading - Math.PI, mooredSway.roll);
  sailHeading = anchor.heading;
  // 歩行入力 (航行と同じスティック/キー、画面基準)
  let rawX = 0, rawZ = 0;
  if (!blocked) {
    const joy = typeof (window as any).getJoystickVector === 'function'
      ? (window as any).getJoystickVector() : null;
    if (joy && joy.active) {
      rawX = joy.x; rawZ = joy.y;
    } else if (typeof keys !== 'undefined') {
      if (keys['w'] || keys['arrowup']) rawZ -= 1;
      if (keys['s'] || keys['arrowdown']) rawZ += 1;
      if (keys['a'] || keys['arrowleft']) rawX -= 1;
      if (keys['d'] || keys['arrowright']) rawX += 1;
      const len = Math.hypot(rawX, rawZ);
      if (len > 1) { rawX /= len; rawZ /= len; }
    }
  }
  const mag = Math.hypot(rawX, rawZ);
  const moving = mag > 0.12;
  if (moving) {
    // 2026/12/11 修正(実機動画): カメラの向きは上陸時のまま固定する。
    // 主人公の向きをカメラが追うと画面基準の入力と循環し、丘を回り続けて
    // 桟橋へ降りられなかった。向きを固定すれば押し続けた方向へまっすぐ進む。
    const desired = sailDesiredHeading(rawX, rawZ, sailTurtleWalkCamYaw);
    sailTurtleWalkLocal = sailTurtleWalkStep(
      sailTurtleWalkLocal, turtle.heading, rawX, rawZ, sailTurtleWalkCamYaw, dt);
    // 向きの差は sailAngleDiff(現在, 目標)。逆にすると目標から離れる向きに回り続ける
    const diff = sailAngleDiff(sailTurtleWalkHeading, desired);
    sailTurtleWalkHeading += diff * (1 - Math.exp(-14 * dt));
  }
  sailPlaceTurtleWalker(false, dt);
  const hero: any = (typeof window !== 'undefined') ? (window as any).islandPlayer : null;
  if (hero && typeof (window as any).updateWalkAnimation === 'function') {
    (window as any).updateWalkAnimation(hero, dt, moving);
  }
  if (hero && typeof window.updateCharacterPresentation === 'function') {
    window.updateCharacterPresentation(hero, performance.now());
  }
  // カメラは主人公の後ろから追う
  if (hero && typeof islandCamera !== 'undefined') {
    const px = hero.position.x, py = hero.position.y, pz = hero.position.z;
    const target = new THREE.Vector3(
      px - Math.sin(sailTurtleWalkCamYaw) * 6.5,
      py + 3.4,
      pz - Math.cos(sailTurtleWalkCamYaw) * 6.5
    );
    islandCamera.position.lerp(target, 1 - Math.exp(-6 * dt));
    islandCamera.lookAt(px, py + 1.2, pz);
  }
  // 桟橋のそばで「船にもどる」ボタンを出す
  const btn = document.getElementById('btn-sail-action');
  if (btn) {
    const nearPier = sailTurtleNearPier(sailTurtleWalkLocal.lx, sailTurtleWalkLocal.lz);
    btn.style.display = nearPier ? '' : 'none';
    if (nearPier && btn.textContent !== '⛵ 船にもどる') btn.textContent = '⛵ 船にもどる';
  }
  if (now - sailHudLabelAt > 200) {
    sailHudLabelAt = now;
    sailUpdateHudLabel(boat.position.x, boat.position.z);
  }
}
function sailUpdateTreasures(dt: number = 0): void {
  for (const st of sailTreasures) {
    if (st.def.areaId !== sailCurrentAreaId || !st.mesh.visible) continue;
    st.mesh.position.y = Math.sin(sailTime * 1.8 + st.def.x) * 0.25;
    st.mesh.rotation.y = sailTime * 0.8;
    // 入り包絡(ループ26): 水面下から浮かび上がる。取得包絡と同じ dt で進める
    if (typeof st.enter01 === 'number') {
      st.enter01 = Math.min(1, st.enter01 + Math.min(0.1, Math.max(0, dt)) / SAIL_TREASURE_ENTER_SEC);
      const enterScale = sailTreasureEnterScale01(st.enter01);
      st.mesh.scale.setScalar(Math.max(0.001, enterScale));
      st.mesh.position.y -= (1 - enterScale) * 0.6;
      if (st.enter01 >= 1) {
        st.enter01 = undefined;
        st.mesh.scale.setScalar(1);
      }
    }
    // 取得包絡: 会話中も dt で進める(縦持ち中は呼び出し自体が止まる)
    if (typeof st.exit01 === 'number') {
      st.exit01 = Math.min(1, st.exit01 + Math.min(0.1, Math.max(0, dt)) / SAIL_PICKUP_EXIT_SEC);
      const scale = sailPickupExitScale01(st.exit01);
      st.mesh.scale.setScalar(Math.max(0.001, scale));
      st.mesh.position.y += (1 - scale) * 0.8;
      if (st.exit01 >= 1) {
        st.exit01 = undefined;
        st.mesh.visible = false;
        st.mesh.scale.setScalar(1);
      }
    }
  }
}
(window as any).sailGiantState = () => sailGiants.map(g => ({
  id: g.def.id, mode: g.mode, x: g.x, z: g.z, seen: sailGiantSeen(g.def.id),
}));
// 2026/12/10 追加(気づき表示): 確認用に敵船の状態と「！」の表示を出す
(window as any).sailEnemyShipNoticeState = () => sailEnemyShips.map(s => ({
  areaId: s.def.areaId, mode: s.mode, notice: !!(s.notice && s.notice.visible),
}));

/**
 * 敵船の沈没の沈み込み量(2026/12/16 修正・モーション点検ループ33)。
 * 従来は2.4だけ沈んだ時点で visible=false になり、帆・マスト
 * (通常3.55・大型は1.68倍で約6.0)が水面上に残ったまま二値消失
 * していた。前半は従来の沈み方そのままに、後半で水面下まで
 * 沈み切る(沈没の長さ2.6秒・傾き・再出現時刻は不変)。
 */
function sailEnemyShipSinkY(t: number, big: boolean): number {
  const c = Math.max(0, Math.min(1, t));
  const late = Math.max(0, Math.min(1, (c - 0.5) / 0.5));
  return -2.4 * c - (late * late * (3 - 2 * late)) * (big ? 3.8 : 1.4);
}
/**
 * 捕獲後に去る敵船の大きさ比(ループ33)。従来は6秒経過の瞬間に
 * 等倍のまま二値消失していた。最後の1.2秒だけ遠ざかるように
 * ほぼ0まで寄せる(速度・6秒の退場時刻・再出現時刻は不変)。
 */
function sailEnemyShipLeaveScale01(elapsedSec: number): number {
  const late = Math.max(0, Math.min(1, (elapsedSec - 4.8) / 1.2));
  return Math.max(0.001, 1 - (late * late * (3 - 2 * late)));
}

function sailUpdateEnemyShips(dt: number, now: number, holdPosition: boolean): void {
  const boat = sailBoat();
  if (!boat) return;
  // 2026/12/16 修正(モーション点検ループ14): 会話・確認・メニュー・海図の
  // UI凍結中も、沈没・離脱終了・再出現・「！」拡大だけ実時間で進んでいた
  // (期限の繰り延べは凍結明けに効くため、凍結中は判定が先に進んでいた)。
  // 凍結分を差し引いた時刻で判定し、凍結中は遷移を進めない。遷移・戦闘中は
  // sailUiFrozenMs が積まれないので、従来どおり実時間の期限で進む。
  const shipNow = now - sailUiFrozenMs;
  const bx = boat.position.x, bz = boat.position.z;
  for (const ship of sailEnemyShips) {
    if (ship.def.areaId !== sailCurrentAreaId) continue;
    if (ship.mode === 'patrol' || ship.mode === 'chase' || ship.mode === 'return') {
      // 追跡してよい状態か (猶予中・戦闘中・遷移中・釣り中は追わない)。
      // 接触で戦闘に入る条件もこれと同等 (2026/12/07 追跡追加)
      const canChase = !holdPosition && !seaBattlePending && !seaBattleActive
        && !sailTransitioning && seaFishState === 'idle' && shipNow >= ship.immunityUntil;
      // 巡回点 (追跡・帰還中は patrolT を止めるので、帰還先は離れた地点のまま)
      const [px, pz] = sailEnemyShipPatrolPos(ship.def, ship.patrolT);
      let dist = Math.hypot(bx - ship.x, bz - ship.z);
      if (!holdPosition) {
        const next = sailEnemyShipNextMode(ship.mode, dist, Math.hypot(px - ship.x, pz - ship.z), canChase);
        if (next !== ship.mode) {
          if (next === 'chase' && ship.mode === 'patrol') {
            // 巡回の速さから滑らかに加速する
            ship.chaseSpeedNow = ship.def.patrolR * ship.def.patrolSpeed;
          }
          // 2026/12/10 追加(気づき表示): chase に入った瞬間に「！」と発見音
          if (next === 'chase') {
            ship.noticeAt = shipNow;
            if (sailEnemyNoticeShouldPlay(shipNow, sailEnemyNoticeSoundAt)) {
              sailEnemyNoticeSoundAt = shipNow;
              if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.enemyNotice === 'function') (window as any).SFX.enemyNotice();
            }
          }
          ship.mode = next as SailEnemyShipMode;
          ship.modeAt = shipNow;
        }
      }
      if (ship.mode === 'patrol') {
        if (!holdPosition) ship.patrolT += dt;
        const [x, z, heading] = sailEnemyShipPatrolPos(ship.def, ship.patrolT);
        ship.x = x; ship.z = z; ship.heading = heading;
        ship.chaseSpeedNow = 0;
      } else if (!holdPosition) {
        const weatherMult = typeof (window as any).getWeatherMoveSpeedMult === 'function'
          ? (window as any).getWeatherMoveSpeedMult() : 1;
        const targetSpeed = ship.mode === 'chase'
          ? sailEnemyShipChaseSpeed(weatherMult) : SAIL_ENEMY_SHIP_RETURN_SPEED;
        ship.chaseSpeedNow = sailApproachSpeed(ship.chaseSpeedNow, targetSpeed, SAIL_ENEMY_SHIP_CHASE_ACCEL_TAU, dt);
        const tx = ship.mode === 'chase' ? bx : px;
        const tz = ship.mode === 'chase' ? bz : pz;
        let [nx, nz, nh] = sailEnemyShipSteer(ship.x, ship.z, ship.heading, tx, tz, ship.chaseSpeedNow, SAIL_ENEMY_SHIP_CHASE_TURN_RATE, dt);
        // 陸地 (島・岩礁・閉じたゲート・拠点の島) には入らない。自船と同じ押し出しを使う
        const obstacles: Array<{ x: number; z: number; r: number }> = [];
        if (ship.def.areaId === 1) obstacles.push({ x: 0, z: 0, r: SAIL_HUB_KEEP_OUT });
        SAIL_PORTS.filter(p => p.areaId === ship.def.areaId)
          .forEach(p => obstacles.push({ x: p.x, z: p.z, r: p.landRadius }));
        SAIL_ROCKS.filter(r => r.areaId === ship.def.areaId)
          .forEach(r => obstacles.push({ x: r.x, z: r.z, r: r.r }));
        SAIL_GATES.filter(gt => gt.areaId === ship.def.areaId && !sailIsAreaOpen(sailAreaById(gt.toAreaId)))
          .forEach(gt => obstacles.push({ x: gt.x, z: gt.z, r: 5.0 }));
        [nx, nz] = sailPushOutOfCircles(nx, nz, obstacles, SAIL_ENEMY_SHIP_HULL_RADIUS);
        [nx, nz] = sailClampToArea(nx, nz, sailAreaById(ship.def.areaId));
        ship.x = nx; ship.z = nz; ship.heading = nh;
        if (ship.mode === 'return' && Math.hypot(px - ship.x, pz - ship.z) <= 0.6) {
          ship.x = px; ship.z = pz;
        }
      }
      ship.mesh.position.set(ship.x, Math.sin(sailTime * 1.15 + ship.def.phase) * 0.07, ship.z);
      ship.mesh.rotation.order = 'YXZ'; // ヨー→ピッチ→ロールの順でないと方位で船首の上下が横揺れに化ける
      ship.mesh.rotation.set(
        Math.sin(sailTime * 0.95 + ship.def.phase) * 0.02,
        ship.heading - Math.PI,
        Math.sin(sailTime * 0.8 + ship.def.phase) * 0.035
      );
      dist = Math.hypot(bx - ship.x, bz - ship.z);
      // 2026/12/16 修正(モーション点検ループ15): 初回警告も holdPosition 中は
      // 出さず、既読フラグも立てない(解除後に範囲内ならその時点で出す)
      if (!sailSeenEnemyShipToast && dist < 30 && !holdPosition) {
        sailSeenEnemyShipToast = true;
        if (typeof showToast === 'function') showToast(`⚠ ${sailEnemyShipDisplayName(ship.def)}だ！ 近づくと 戦闘になるよ`);
      }
      const shipRadius = ship.def.big ? SAIL_BIG_SHIP_RADIUS : SAIL_ENEMY_SHIP_RADIUS;
      if (canChase && dist <= shipRadius) {
        startSeaBattle(ship);
        return;
      }
    } else if (ship.mode === 'sinking') {
      const t = Math.min(1, (shipNow - ship.modeAt) / 2600);
      ship.mesh.position.y = sailEnemyShipSinkY(t, !!ship.def.big); // ループ33: 終端は水面下
      ship.mesh.rotation.z = t * 0.55;
      ship.mesh.rotation.x = t * 0.22;
      if (Math.random() < dt * 2 && typeof (window as any).spawnFishingSplash === 'function') {
        (window as any).spawnFishingSplash(ship.x, ship.z, 1.4);
      }
      if (t >= 1) {
        ship.mode = 'gone';
        ship.mesh.visible = false;
        ship.respawnAt = shipNow + SAIL_ENEMY_SHIP_RESPAWN_SEC * 1000;
      }
    } else if (ship.mode === 'leaving') {
      const elapsed = (shipNow - ship.modeAt) / 1000;
      const sp = Math.min(7, 1.5 + elapsed * 1.4);
      // 2026/12/15 修正(夜間点検): 捕獲勝利後の離脱で向きが瞬時に反転していた。
      // 追跡と同じ旋回速度制限で離脱方向へ寄せ、船首の向きへ進む。
      ship.heading = sailTurnToward(ship.heading, ship.leaveHeading, SAIL_ENEMY_SHIP_CHASE_TURN_RATE * dt);
      ship.x += Math.sin(ship.heading) * sp * dt;
      ship.z += Math.cos(ship.heading) * sp * dt;
      // 去る船も陸地・岩礁・閉じたゲートをすり抜けない(chase/returnと同じ押し出し)
      const leaveObstacles: Array<{ x: number; z: number; r: number }> = [];
      if (ship.def.areaId === 1) leaveObstacles.push({ x: 0, z: 0, r: SAIL_HUB_KEEP_OUT });
      SAIL_PORTS.filter(p => p.areaId === ship.def.areaId)
        .forEach(p => leaveObstacles.push({ x: p.x, z: p.z, r: p.landRadius }));
      SAIL_ROCKS.filter(r => r.areaId === ship.def.areaId)
        .forEach(r => leaveObstacles.push({ x: r.x, z: r.z, r: r.r }));
      SAIL_GATES.filter(gt => gt.areaId === ship.def.areaId && !sailIsAreaOpen(sailAreaById(gt.toAreaId)))
        .forEach(gt => leaveObstacles.push({ x: gt.x, z: gt.z, r: 5.0 }));
      [ship.x, ship.z] = sailPushOutOfCircles(ship.x, ship.z, leaveObstacles, SAIL_ENEMY_SHIP_HULL_RADIUS);
      [ship.x, ship.z] = sailClampToArea(ship.x, ship.z, sailAreaById(ship.def.areaId));
      ship.mesh.position.set(ship.x, Math.sin(sailTime * 1.15 + ship.def.phase) * 0.07, ship.z);
      ship.mesh.rotation.order = 'YXZ';
      ship.mesh.rotation.set(0, ship.heading - Math.PI, Math.sin(sailTime * 0.8 + ship.def.phase) * 0.03);
      // ループ33: 退場の瞬間に等倍で消えないよう最後だけ寄せる
      ship.mesh.scale.setScalar((ship.def.big ? 1.68 : 1) * sailEnemyShipLeaveScale01(elapsed));
      if (elapsed > 6) {
        ship.mode = 'gone';
        ship.mesh.visible = false;
        ship.respawnAt = shipNow + SAIL_ENEMY_SHIP_RESPAWN_SEC * 1000;
      }
    } else if (ship.mode === 'gone') {
      if (shipNow >= ship.respawnAt) {
        const area = sailAreaById(ship.def.areaId);
        const others = sailEnemyShips
          .filter(s => s !== ship && s.def.areaId === ship.def.areaId
            && (s.mode === 'patrol' || s.mode === 'chase' || s.mode === 'return'))
          .map(s => ({ x: s.x, z: s.z }));
        const spot = sailPickEnemyShipRespawn(area, Math.random, bx, bz, others, { x: ship.def.x, z: ship.def.z });
        ship.def.x = spot.x;
        ship.def.z = spot.z;
        ship.patrolT = 0;
        // 2026/12/15 修正(夜間点検): 錨の位置に置くと、次の巡回更新で
        // 巡回円の位置へ跳んでいた。再出現直後から巡回位置・向きで置く。
        const [respawnX, respawnZ, respawnHeading] = sailEnemyShipPatrolPos(ship.def, 0);
        ship.x = respawnX;
        ship.z = respawnZ;
        ship.heading = respawnHeading;
        ship.mesh.position.set(respawnX, 0, respawnZ);
        ship.chaseSpeedNow = 0;
        ship.partyIdx = sailPickSeaParty(ship.def.areaId, Math.random, !!ship.def.big);
        sailRefreshEnemyShipLabel(ship);
        ship.mesh.rotation.order = 'YXZ';
        ship.mesh.rotation.set(0, ship.heading - Math.PI, 0);
        ship.mesh.scale.setScalar(ship.def.big ? 1.68 : 1); // ループ33: 退場包絡の縮小を持ち越さない
        ship.mesh.visible = true;
        ship.mode = 'patrol';
        ship.immunityUntil = shipNow + 3000;
      }
    }
    // 2026/12/10 追加(気づき表示): chase 中だけ「！」を出す
    if (!ship.notice && ship.mesh) {
      ship.notice = sailBuildEnemyNoticeMarker(!!ship.def.big);
      ship.mesh.add(ship.notice);
    }
    if (ship.notice) {
      // ループ32: 出入りとも濃さ包絡。dt は停止中0(stepDt)なので
      // 会話・メニュー・縦持ちの間に包絡だけ消費しない。
      const curFade = typeof ship.notice.userData.noticeFade01 === 'number'
        ? ship.notice.userData.noticeFade01 : (ship.notice.visible ? 1 : 0);
      const nextFade = sailEnemyNoticeFadeStep01(curFade, ship.mode === 'chase', dt);
      ship.notice.userData.noticeFade01 = nextFade;
      ship.notice.visible = nextFade > 0;
      if (ship.notice.material) {
        ship.notice.material.opacity = sailEnemyNoticeOpacity01(nextFade);
      }
      if (ship.notice.visible) {
        const s = sailEnemyNoticeScale((shipNow - ship.noticeAt) / 1000) * (ship.def.big ? 2.2 : 1.7);
        ship.notice.scale.set(s, s, 1);
      }
    }
  }
  // 大きな強敵船の気配 (2026/12/07 追加)
  sailUpdateBigShipPresence(dt, shipNow, bx, bz, holdPosition);
}

/** 海上戦闘の戦闘文脈を戻す (ステージ番号・背景フラグ) */
function sailRestoreSeaBattleContext(): void {
  (window as any).__seaBattleBg = false;
  if (seaBattlePrevStageNo !== null && typeof currentStageNo !== 'undefined') {
    currentStageNo = seaBattlePrevStageNo;
  }
  seaBattlePrevStageNo = null;
  if (seaBattlePrevMapMode !== null && typeof currentMapMode !== 'undefined') {
    currentMapMode = seaBattlePrevMapMode;
  }
  seaBattlePrevMapMode = null;
}

/** 戦闘後に航行画面へ戻す (島オーバーレイの再表示とBGM) */
function sailRestoreIslandViewAfterBattle(): void {
  // 2026/12/10 修正: 航行が終わったあと(帰港・上陸・リタイア後)に呼ばれても
  // 島オーバーレイを再表示しない。航行中の戦闘復帰だけが対象。
  if (!sailingActive) return;
  const io = document.getElementById('island-overlay');
  if (io) io.style.display = 'flex';
  // 戦闘終了処理が「フィールドへ戻った」と判断して再表示したフィールド用HUDを、
  // 島表示 (openIslandOverlay) と同じ状態へ隠し直す。モバイル操作系は島でも使うので触らない。
  ['party-panel', 'hud', 'stamina-badge', 'minimap-wrap', 'minimap-zoom-overlay', 'explore-menu-buttons'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  if (typeof resizeIslandCanvas === 'function') resizeIslandCanvas();
  sailPlayAreaBgm();
}

/** 戦闘が始まらなかったとき航行へ戻す (演出中止・開始失敗・見張りタイムアウト共通) */
function sailAbortSeaBattle(): void {
  if (!seaBattleActive) return;
  if ((window as any).battleState) return; // 戦闘が始まっているなら畳まない
  const ship = seaBattleShip;
  seaBattleActive = false;
  seaBattlePending = false;
  seaBattleShip = null;
  seaBattleOutcome = null;
  sailRestoreSeaBattleContext();
  if (sailingActive) {
    sailRestoreIslandViewAfterBattle();
    if (ship) ship.immunityUntil = performance.now() + 5000;
  }
}

/**
 * 敵船との戦闘を始める。戦闘自体は通常戦闘 (triggerEncounter 経由)。
 * 文脈 (代表ステージ・海の背景) を戦闘の間だけ差し替える。島オーバーレイは
 * エンカウント演出の黒フェードが掛かり切った瞬間に隠してメインループを
 * 戦闘分岐へ寄せる (ムキムキマン挑戦と同じ作法)。
 */
function startSeaBattle(ship: SailEnemyShipState): void {
  if (!sailingActive || seaBattleActive || seaBattlePending || sailTransitioning) return;
  const types = (typeof window !== 'undefined' && (window as any).ENEMY_TYPES) ? (window as any).ENEMY_TYPES : [];
  const partyTypes = ship.partyIdx.map(i => types[i]).filter((t: any) => !!t).map((t: any) => sailScaleSeaType(t, ship.def.areaId));
  if (!partyTypes.length) return;
  const repStageNo = sailSeaEnemyRepStage(ship.def.areaId, !!ship.def.big);
  sailHideHeroLine();
  sailBigLineUntil = 0;
  // 2026/12/08 追加(音): 敵船とぶつかる音 (効果音ラボ「船が岩に衝突」)
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.shipCrash === 'function') (window as any).SFX.shipCrash();
  seaBattlePending = true;
  seaBattleActive = true;
  seaBattleShip = ship;
  seaBattleOutcome = null;
  sailCancelSeaFishing();
  sailCloseDialogs();
  sailPromptTarget = null;
  sailUpdatePromptButton(null); // 2026/12/26追加(周CJ): 演出中に案内ボタンを残さない
  sailSpeed = 0;
  sailTurnVel = 0;
  sailInputVecX = 0;
  sailInputVecZ = 0;

  seaBattlePrevStageNo = (typeof currentStageNo !== 'undefined') ? currentStageNo : null;
  seaBattlePrevMapMode = (typeof currentMapMode !== 'undefined') ? currentMapMode : null;
  if (typeof currentStageNo !== 'undefined') currentStageNo = repStageNo;
  (window as any).__seaBattleBg = true;

  const lead = partyTypes[0];
  const hp = (typeof (window as any).scaleEnemyHp === 'function') ? (window as any).scaleEnemyHp(lead.baseHp) : lead.baseHp;
  const enemy: any = {
    type: lead, hp, maxHp: hp, alive: true, isBoss: false, mesh: null,
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
    isSeaEncounter: true, seaParty: partyTypes, seaAreaId: ship.def.areaId,
    isBigSeaShip: !!ship.def.big,
    displayLevel: (typeof rollDisplayLevelForStage === 'function')
      ? rollDisplayLevelForStage(repStageNo, false)
      : 1 + 5 * (repStageNo - 1),
  };

  // 2026/12/07 修正(実機報告「敵船との戦闘になる時一瞬だけマップが表示される」):
  // 島オーバーレイをここで即座に隠すと、エンカウント演出(「！」→黒フェード)の間
  // メインループがフィールド分岐へ入り、航行画面の代わりにマップが一瞬見えてしまう。
  // オーバーレイは黒フェードが掛かり切った瞬間(beforeBattleStart)に隠し、
  // 演出中は航行画面のまま「！」とフェードを見せる。演出が中止されたら航行へ戻す。
  const hideIslandOverlayForBattle = () => {
    const io = document.getElementById('island-overlay');
    if (io) io.style.display = 'none';
  };
  if (typeof (window as any).triggerEncounter === 'function') {
    (window as any).triggerEncounter(enemy, {
      beforeBattleStart: hideIslandOverlayForBattle,
      onAbort: () => sailAbortSeaBattle(),
    });
  } else if (typeof startBattle === 'function') {
    hideIslandOverlayForBattle();
    startBattle(enemy);
  }
  // 保険: 何らかの理由で戦闘が始まらなかったら、航行へ戻す。
  // 低FPS環境では戦闘開始まで時間がかかるため、戦闘状態か戦闘画面が見えたら
  // 見張りを止め、30秒たっても始まらなければ戻す。
  // 2026/12/16 修正(モーション点検ループ28): 30秒の見張りが実時間だった
  // ため、エンカウント演出の直後に縦持ち/タブ非表示で30秒以上置くと、
  // 演出が凍結しているのに「戦闘が始まらなかった」として航行へ戻されて
  // いた。見えている時間だけを数える(30秒・確認間隔は不変)。
  let watchdogVisibleMs = 0;
  let watchdogLastAt = performance.now();
  const watchdog = (): void => {
    if (!seaBattleActive) return;
    const battleOverlay = document.getElementById('battle-overlay');
    const battleVisible = !!battleOverlay && battleOverlay.style.display !== 'none' && battleOverlay.getClientRects().length > 0;
    if ((typeof window !== 'undefined' && (window as any).battleState) || battleVisible) return;
    const nowAt = performance.now();
    if (!(window as any).portraitOrientationBlocked
      && !(typeof document !== 'undefined' && document.hidden)) {
      watchdogVisibleMs += nowAt - watchdogLastAt;
    }
    watchdogLastAt = nowAt;
    if (watchdogVisibleMs < 30000) {
      window.setTimeout(watchdog, 2000);
      return;
    }
    sailAbortSeaBattle();
  };
  window.setTimeout(watchdog, 3000);
}

/** 勝利 (全滅させた / 全員つかまえた) の記録。実際の沈没・離脱は戦闘終了後に行う */
function onSeaBattleVictory(captured: boolean): void {
  if (!seaBattleActive) return;
  seaBattleOutcome = captured ? 'capture' : 'win';
}

/** 逃げ切れたときの記録 */
function onSeaBattleFlee(): void {
  if (!seaBattleActive) return;
  seaBattleOutcome = 'flee';
}

/** 全滅時: 島へ戻る前に航行を畳む (既存の敗北処理に任せる) */
function onSeaBattleWipe(): void {
  if (!seaBattleActive) return;
  seaBattleOutcome = 'wipe';
  seaBattleActive = false;
  seaBattlePending = false;
  seaBattleShip = null;
  // 拠点の島へ戻るので、船の停泊港も拠点の島になる
  sailShipDockStageNo = 0;
  sailRestoreSeaBattleContext();
  endSailingMode(true);
}

/** リタイア時: 島へ戻る前に航行を畳む */
function onSeaBattleRetire(): void {
  if (!seaBattleActive) return;
  seaBattleOutcome = 'retire';
  seaBattleActive = false;
  seaBattlePending = false;
  seaBattleShip = null;
  sailShipDockStageNo = 0;
  sailRestoreSeaBattleContext();
  endSailingMode(true);
}

/**
 * 戦闘終了の共通後処理 (endBattle から呼ばれる)。
 * 文脈を戻し、勝利なら敵船を沈める (捕獲勝利なら離脱させる)、
 * 逃げたなら猶予を付けて航行を再開する。
 */
function onSeaBattleEnd(): void {
  if (!seaBattleActive && !seaBattlePending) return;
  const ship = seaBattleShip;
  const outcome = seaBattleOutcome;
  seaBattleActive = false;
  seaBattlePending = false;
  seaBattleShip = null;
  seaBattleOutcome = null;
  sailRestoreSeaBattleContext();
  if (!sailingActive) return; // 全滅・リタイアは畳み済み
  sailRestoreIslandViewAfterBattle();
  sailSpeed = 0;
  sailTurnVel = 0;
  sailInputVecX = 0;
  sailInputVecZ = 0;
  if (!ship) return;
  const now = performance.now();
  if (outcome === 'win') {
    ship.mode = 'sinking';
    ship.modeAt = now;
    if (ship.def.big) {
      // 大きな強敵船は沈めるとコインが多めに見つかる (2026/12/07 追加)
      const bonus = SAIL_BIG_SHIP_BONUS_COINS[ship.def.areaId] || 0;
      if (bonus > 0 && typeof window !== 'undefined' && typeof (window as any).coins === 'number') {
        (window as any).coins += bonus;
        if (typeof (window as any).updateCurrencyUI === 'function') (window as any).updateCurrencyUI();
      }
      if (typeof showToast === 'function') showToast(`でかい船（${sailEnemyShipDisplayName(ship.def)}）を しずめた！ コイン${bonus}を 見つけた！`);
    } else if (typeof showToast === 'function') {
      showToast(`${sailEnemyShipDisplayName(ship.def)}を しずめた！`);
    }
  } else if (outcome === 'capture') {
    ship.mode = 'leaving';
    ship.modeAt = now;
    const boat = sailBoat();
    ship.leaveHeading = boat
      ? Math.atan2(ship.x - boat.position.x, ship.z - boat.position.z)
      : ship.heading;
    if (typeof showToast === 'function') showToast(`のりこんだ ${sailEnemyShipDisplayName(ship.def)}は さっていった……`);
  } else {
    ship.immunityUntil = now + SAIL_ENEMY_SHIP_IMMUNITY_MS;
  }
}

/* ---------------------------------------------------------
   毎フレーム更新 (updateIslandPlayer から委譲される)
--------------------------------------------------------- */
function sailInputBlocked(): boolean {
  if (sailSalvageOpen) return true; // お宝引き上げミニゲーム中は操船入力を受けない
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return true;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return true;
  if (typeof isIslandMenuOpen === 'function' && isIslandMenuOpen()) return true;
  // 2026/12/07 追加(ロード画面の見直し): ロード画面の最低表示中は操船入力を
  // 受けず、敵船の遭遇判定も止める(裏で進んで二重遷移しないため)。
  if (typeof (window as any).isTransitionLoadingVisible === 'function'
    && (window as any).isTransitionLoadingVisible()) return true;
  return false;
}

/**
 * カメラズームの入力を受けてよい状態か (2026/12/09 追加)。
 * 航行中のみ受け、海図・確認ダイアログ・戦闘・暗転中は受けない
 * (モーダルのスクロールや確認操作を奪わないため)。
 */
function sailCanZoomInput(): boolean {
  return sailingActive && !sailTransitioning && !seaBattlePending && !seaBattleActive
    && !sailChartOpen && !sailInputBlocked();
}

/**
 * 上陸補助: 今いる海域の桟橋・帰港先・魚影のうち、進みたい向き (desired) の
 * 先にあるものへの速度上限を返す (効かない場合は 30)。
 * 上陸できる距離などの判定そのものは変えず、近づくときの速さだけを整えて、
 * 行き過ぎて何度も切り返す事態を減らす。
 */
function sailDockApproachCap(bx: number, bz: number, desired: number): number {
  let cap = 30;
  const consider = (tx: number, tz: number, floor: number) => {
    const dx = tx - bx, dz = tz - bz;
    const dist = Math.hypot(dx, dz);
    if (dist >= SAIL_DOCK_ASSIST_RADIUS || dist < 1e-4) return;
    const angle = Math.abs(sailAngleDiff(desired, Math.atan2(dx, dz)));
    cap = Math.min(cap, sailDockSpeedCap(dist, angle, floor));
  };
  SAIL_PORTS.filter(p => p.areaId === sailCurrentAreaId).forEach(port => {
    if (port.kind === 'hidden' && !sailIsStage11Visible()) return; // 伏せた島へは補助も出さない
    const dock = sailDockPoint(port);
    consider(dock.x, dock.z, SAIL_DOCK_CAP_FLOOR);
  });
  if (sailCurrentAreaId === 1) consider(SAIL_HOME_DOCK.x, SAIL_HOME_DOCK.z, SAIL_DOCK_CAP_FLOOR);
  SAIL_FISH_SPOTS.filter(s => s.areaId === sailCurrentAreaId).forEach(spot => {
    consider(spot.x, spot.z, SAIL_FISH_CAP_FLOOR);
  });
  return cap;
}

/**
 * 縦持ちで止まっていた時間を凍結分へ積む (2026/12/16 追加・
 * モーション点検ループ15)。縦持ち中は main.ts が更新を止めるため
 * updateSailing が呼ばれず、敵船・巨大生物・漂流物等の実時間期限だけが
 * 消費されていた。会話・メニュー停止と同じ sailUiFrozenMs へ積み、
 * 横に戻った最初の更新で期限を一括繰り延べする。
 * 遷移・戦闘中は従来どおり実時間で期限を進めるため積まない。
 */
function sailNotePortraitFrozenMs(ms: number): void {
  if (!sailingActive || sailTransitioning || seaBattlePending || seaBattleActive) return;
  sailUiFrozenMs += Math.max(0, ms);
}

function updateSailing(dt: number): void {
  const boat = sailBoat();
  if (!boat) return;
  const now = performance.now();
  const uiFrozen = sailInputBlocked() || sailChartOpen;
  const blocked = uiFrozen || sailTransitioning || seaBattlePending || seaBattleActive;
  // 会話・確認・メニュー・海図の裏では船を惰性で進めない。速度・旋回・渦潮の
  // 残り時間は保持し、再開した瞬間にそのまま戻す(時間凍結)。遷移・戦闘中も
  // 船の位置と岩・渦潮の副作用は止めるが、実時間の期限は遷移・戦闘の分だけ進める。
  const stepDt = blocked ? 0 : dt;
  if (uiFrozen) {
    sailUiFrozenMs += Math.max(0, dt) * 1000;
  } else if (sailUiFrozenMs > 0) {
    const shiftMs = sailUiFrozenMs;
    sailUiFrozenMs = 0;
    if (sailGateCooldownUntil > 0) sailGateCooldownUntil += shiftMs;
    if (sailGateToastAt > 0) sailGateToastAt += shiftMs;
    if (sailBigLineUntil > 0) sailBigLineUntil += shiftMs; // 警告セリフの表示残りも凍結分だけ繰り延べる
    if (seaFishAnim) seaFishAnim.startAt += shiftMs;
    // 2026/12/16 修正(モーション点検ループ15・横展開): 釣りの再開待ちと
    // 発見音の間引き時刻も同じ凍結分だけ繰り延べる(縦持ち明けに即解けない)
    if (seaFishCooldownUntil > 0) seaFishCooldownUntil += shiftMs;
    if (Number.isFinite(sailEnemyNoticeSoundAt)) sailEnemyNoticeSoundAt += shiftMs;
    for (const drift of sailDriftStates) if (drift.respawnAt > 0) drift.respawnAt += shiftMs;
    for (const ship of sailEnemyShips) {
      if (ship.modeAt > 0) ship.modeAt += shiftMs;
      if (ship.respawnAt > 0) ship.respawnAt += shiftMs;
      if (ship.immunityUntil > 0) ship.immunityUntil += shiftMs;
      if (ship.noticeAt > 0) ship.noticeAt += shiftMs;
    }
    // 2026/12/16 修正(モーション点検ループ11): 巨大生物の実時間期限も
    // 繰り延べる。会話・メニュー・海図の裏で潮吹き間隔・追跡の諦め・
    // クールダウンだけ進み、復帰直後に状態が跳んでいた。
    for (const giant of sailGiants) {
      if (giant.spoutAt > 0) giant.spoutAt += shiftMs;
      if (giant.chaseAt > 0) giant.chaseAt += shiftMs;
      if (giant.cooldownUntil > 0) giant.cooldownUntil += shiftMs;
      // 縦持ち中は更新自体が止まるため前フレーム時刻も同じ分だけずらす
      // (ずらさないと復帰直後の holdPosition で影の期限へ二重に加算される)
      if (giant.lastNow > 0) giant.lastNow += shiftMs;
    }
  }
  sailTime += stepDt;
  const fishingLock = seaFishState !== 'idle';
  // 甲羅の島を歩いている間は操船の代わりに歩行を進める (2026/12/10 追加)
  if (sailTurtleWalkActive) {
    sailHasInputNow = false;
    sailUpdateTurtleWalkFrame(stepDt, now, blocked);
    return;
  }

  // --- 海上釣りの「あわせ」入力 (あわせ中はリングが唯一の入力先) ---
  const fishKeyDown = typeof keys !== 'undefined' && !!(keys['z'] || keys['enter'] || keys[' ']);
  if (seaFishState === 'bite' && fishKeyDown && !seaFishKeyWasDown) {
    try {
      if (typeof fishingRingCtrl !== 'undefined' && fishingRingCtrl) fishingRingCtrl.press();
    } catch (e) { /* リングが無い環境では何もしない */ }
  } else if (seaFishState === 'idle' && fishKeyDown && !seaFishKeyWasDown && !blocked && !sailChartOpen
    && sailPromptContext.forceKey && sailPromptContext.forceKey.startsWith('fish:')) {
    sailOpenPromptFromButton(); // Zキーでも確認なしでそのまま釣る
  }
  seaFishKeyWasDown = fishKeyDown;

  // --- 入力と操船 (釣りの待機中・あわせ中は船を止める) ---
  // スティックはアナログの倒し量・向きをそのまま使い (微調整と細かい進路修正が
  // できるように)、キーボードは従来の8方向入力を使う。どちらも同じ応答カーブと
  // 旋回モデルを通るので、PCとスマホで手触りが揃う。
  // ピンチで視野を変えている間は操船入力を受けない (2本指の動きで船が曲がらないように)。
  // モーダル等で入力が遮断されたらピンチ状態も畳む (指を離した扱いにして残さない)。
  if (blocked || sailChartOpen) sailPinchActive = false;
  let rawX = 0, rawZ = 0, analogInput = false;
  if (!blocked && !sailChartOpen && !fishingLock && !sailPinchActive) {
    const joy = typeof (window as any).getJoystickVector === 'function'
      ? (window as any).getJoystickVector() : null;
    if (joy && joy.active) {
      rawX = joy.x; rawZ = joy.y; analogInput = true;
    } else if (typeof keys !== 'undefined') {
      if (keys['w'] || keys['arrowup']) rawZ -= 1;
      if (keys['s'] || keys['arrowdown']) rawZ += 1;
      if (keys['a'] || keys['arrowleft']) rawX -= 1;
      if (keys['d'] || keys['arrowright']) rawX += 1;
      const len = Math.hypot(rawX, rawZ);
      if (len > 1) { rawX /= len; rawZ /= len; }
    }
  }
  // アナログ入力は平滑化して指のブレを取る。キーボードと入力遮断時は即時に反映する。
  if (analogInput) {
    const k = 1 - Math.exp(-Math.max(0, stepDt) / SAIL_INPUT_SMOOTH_TAU);
    sailInputVecX += (rawX - sailInputVecX) * k;
    sailInputVecZ += (rawZ - sailInputVecZ) * k;
  } else {
    sailInputVecX = rawX;
    sailInputVecZ = rawZ;
  }
  const inputMag = sailApplyDeadzone(Math.hypot(sailInputVecX, sailInputVecZ), SAIL_INPUT_DEADZONE);
  const hasInput = inputMag > 0;
  sailHasInputNow = hasInput;
  if (hasInput && sailTime - sailLastRowSeAt > 0.9) { sailLastRowSeAt = sailTime; if (typeof SFX !== 'undefined' && typeof (SFX as any).rowing === 'function') (SFX as any).rowing(); }
  const weatherMult = typeof (window as any).getWeatherMoveSpeedMult === 'function'
    ? (window as any).getWeatherMoveSpeedMult() : 1;
  // 2026/12/06 追加(Phase 4): 帆パーツの速度倍率 (設計: 帆=航行速度)
  const partsSpeedMult = typeof (window as any).getShipSailSpeedMult === 'function'
    ? (window as any).getShipSailSpeedMult() : 1;
  // 2026/12/08 追加: B/Shift・マウス左ボタンで船もダッシュできる (陸と同じスタミナ)
  const wantsShipDash = !!(typeof keys !== 'undefined' && (keys['shift'] || keys['b'] || (keys as any)['B']))
    || (typeof (window as any).isPointerDashHeld === 'function' && (window as any).isPointerDashHeld());
  const shipDashing = typeof window.updateDashStamina === 'function'
    ? window.updateDashStamina(stepDt, wantsShipDash && hasInput, hasInput, null)
    : wantsShipDash && hasInput;
  sailShipDashingNow = shipDashing;
  // 2026/12/10 追加: 渦潮ブースト (渦に入ると3秒だけ最高速1.6倍。ダッシュと重なる)
  const whirlStep = blocked
    ? { state: sailWhirlpoolState, triggered: null as string | null }
    : sailWhirlpoolStep(sailWhirlpoolState, boat.position.x, boat.position.z, sailCurrentAreaId, sailTime, SAIL_WHIRLPOOLS);
  sailWhirlpoolState = whirlStep.state;
  if (whirlStep.triggered) {
    const wdef = SAIL_WHIRLPOOLS.find(w => w.id === whirlStep.triggered);
    if (wdef && typeof (window as any).spawnFishingSplash === 'function') (window as any).spawnFishingSplash(wdef.x, wdef.z, 2.2);
    if (typeof SFX !== 'undefined' && typeof (SFX as any).whirlBoost === 'function') (SFX as any).whirlBoost();
    if (typeof showToast === 'function') showToast('渦潮に乗った！ 加速！');
  }
  const whirlpoolMult = sailWhirlpoolBoostMult(sailWhirlpoolState, sailTime);
  const maxSpeedNow = SAIL_MAX_SPEED * weatherMult * partsSpeedMult * sailSpeedBoostMult(shipDashing, whirlpoolMult) * sailHullSpeedMult(sailHullHp);
  let targetSpeed = 0;
  let dockBraking = false;
  let alignFactor = 1;
  if (hasInput) {
    // 入力は画面基準 (カメラ相対) で解釈する: 上=前進、左右=画面の左右へ曲がる
    const desired = sailDesiredHeading(sailInputVecX, sailInputVecZ, sailCamYaw);
    // 旋回: 角速度モデルで滑らかに。低速では機敏に、高速では穏やかに回る
    const speedFrac = maxSpeedNow > 0 ? sailSpeed / maxSpeedNow : 0;
    [sailHeading, sailTurnVel] = sailTurnStep(sailHeading, desired, sailTurnVel, speedFrac, stepDt);
    // 速度: 倒し量のカーブ × 向きの合い具合 (大きく曲がるときは自然に減速する)
    alignFactor = sailAlignmentFactor(sailAngleDiff(sailHeading, desired));
    targetSpeed = maxSpeedNow * sailStickSpeedFraction(inputMag) * alignFactor;
    // 上陸補助: 桟橋・魚影へ向かうときだけ、近づくほど速度に上限をかける
    const cap = sailDockApproachCap(boat.position.x, boat.position.z, desired);
    if (cap < targetSpeed) { targetSpeed = cap; dockBraking = true; }
  } else {
    // 入力を離したら旋回は素早く収める (わずかな惰性だけ残して止まりを滑らかに)
    sailHeading += sailTurnVel * stepDt;
    sailTurnVel *= Math.exp(-Math.max(0, stepDt) / 0.06);
    if (Math.abs(sailTurnVel) < 0.01) sailTurnVel = 0;
  }
  // 加速は船らしく緩やかに、減速はそれより速く、入力なしは慣性で滑らせる。
  // 上陸補助の上限へ落とすときだけはしっかり減速して、接岸で止まりやすくする
  const speedTau = !hasInput ? SAIL_SPEED_TAU_COAST
    : (targetSpeed < sailSpeed
      ? (dockBraking ? SAIL_SPEED_TAU_DOCK_BRAKE
        : SAIL_SPEED_TAU_DECEL * (0.35 + 0.65 * alignFactor))
      : SAIL_SPEED_TAU_ACCEL);
  sailSpeed = sailApproachSpeed(sailSpeed, targetSpeed, speedTau, stepDt);

  // オールの漕ぎ: 速度に応じて周期と強さが変わり、水を引く相で小さく前へ滑る
  const speedFracNow = maxSpeedNow > 0 ? sailSpeed / maxSpeedNow : 0;
  const oarAmpTarget = Math.max(0, Math.min(1, sailSpeed / 2.5));
  sailOarAmp += (oarAmpTarget - sailOarAmp) * (1 - Math.exp(-Math.max(0, stepDt) / 0.6));
  sailOarPhase += stepDt * Math.PI * 2 * sailOarFrequency(speedFracNow) * sailOarAmp;
  const surge = 1 + 0.05 * sailOarAmp * Math.sin(sailOarPhase);

  const area = sailAreaById(sailCurrentAreaId);
  if (!blocked && (Math.abs(sailSpeed) > 0.01 || !fishingLock)) {
    let nx = boat.position.x + Math.sin(sailHeading) * sailSpeed * surge * stepDt;
    let nz = boat.position.z + Math.cos(sailHeading) * sailSpeed * surge * stepDt;
    // 障害物 (今の海域の島・岩礁・閉じたゲート・拠点の島) の外へ押し出してから、海域に収める
    const obstacles: Array<{ x: number; z: number; r: number }> = [];
    if (sailCurrentAreaId === 1) obstacles.push({ x: 0, z: 0, r: SAIL_HUB_KEEP_OUT });
    SAIL_PORTS.filter(p => p.areaId === sailCurrentAreaId)
      .forEach(p => obstacles.push({ x: p.x, z: p.z, r: p.landRadius }));
    SAIL_ROCKS.filter(r => r.areaId === sailCurrentAreaId)
      .forEach(r => obstacles.push({ x: r.x, z: r.z, r: r.r }));
    SAIL_GATES.filter(gt => gt.areaId === sailCurrentAreaId && !sailIsAreaOpen(sailAreaById(gt.toAreaId)))
      .forEach(gt => obstacles.push({ x: gt.x, z: gt.z, r: 5.0 }));
    // 敵船 (2026/12/06): すり抜けないよう押し出す (接触距離4.2の方が先に効くので、
    // 実質は逃げた直後の猶予中と戦闘演出中の押し出しになる)
    sailEnemyShips.forEach(s => {
      if (s.def.areaId === sailCurrentAreaId
        && (s.mode === 'patrol' || s.mode === 'chase' || s.mode === 'return')) {
        obstacles.push({ x: s.x, z: s.z, r: 2.4 });
      }
    });
    // 巨大生物 (2026/12/10 追加): 体にめり込まないよう岩と同じ押し出しで止める
    sailGiants.forEach(gst => {
      if (gst.def.areaId !== sailCurrentAreaId) return;
      const ob = sailGiantObstacle(gst.def.kind, gst.x, gst.z);
      if (ob) obstacles.push(ob);
    });
    // 2026/12/08 追加: 岩礁にぶつかったら船体が傷む (速度が速いほど大きい。連打防止に間隔を空ける)
    const rockHit = SAIL_ROCKS.some(r => r.areaId === sailCurrentAreaId
      && Math.hypot(nx - r.x, nz - r.z) < r.r + SAIL_BOAT_RADIUS);
    if (rockHit && sailTime >= sailHullHitCooldownUntil) {
      // 2026/12/10 変更: くじらの船首像は岩の傷みを半分にする (旧: 海流耐性)
      const hullDamageMult = typeof (window as any).getShipHullDamageMult === 'function'
        ? (window as any).getShipHullDamageMult() : 1;
      const dmg = Math.round(sailHullDamageForSpeed(Math.abs(sailSpeed)) * hullDamageMult);
      if (dmg > 0) {
        sailHullHp = Math.max(1, sailHullHp - dmg);
        sailHullHitCooldownUntil = sailTime + 1.5;
        sailSpeed *= 0.35;
        if (typeof SFX !== 'undefined' && typeof (SFX as any).shipCrash === 'function') (SFX as any).shipCrash();
        if (typeof showToast === 'function') showToast(`岩にぶつかった！ 船が傷んだ （船体 ${sailHullHp}%）`);
        sailApplyHullDamageVisual(boat);
        if (typeof saveGame === 'function') saveGame(false);
      }
    }
    [nx, nz] = sailPushOutOfCircles(nx, nz, obstacles, SAIL_BOAT_RADIUS);
    [nx, nz] = sailClampToArea(nx, nz, area);
    boat.position.x = nx;
    boat.position.z = nz;
  }

  // --- 海域間ゲート (開いているゲートに触れたら遷移) ---
  // 2026/12/07 修正: 閉じたゲートは障害物として船を押し返す (中心から6.3以上離れる) ため、
  // 接触距離 (5.5) で判定していた従来の案内トーストは一度も出なかった。
  // 閉じたゲートは少し離れた位置から解放条件を案内する。
  // また、海図などのモーダルで入力が止まっている間は遷移しない。
  let traveled = false;
  if (!blocked && !sailTransitioning && !seaBattlePending && !seaBattleActive && now >= sailGateCooldownUntil) {
    for (const gate of SAIL_GATES.filter(gt => gt.areaId === sailCurrentAreaId)) {
      const d = Math.hypot(boat.position.x - gate.x, boat.position.z - gate.z);
      if (d > SAIL_GATE_RADIUS) continue;
      if (sailIsAreaOpen(sailAreaById(gate.toAreaId))) {
        sailTravelThroughGate(gate);
        traveled = true;
      }
      break;
    }
  }
  // 2026/12/16 修正(モーション点検ループ15・横展開): 釣り中は閉じたゲートの
  // 案内トーストを繰り返し出さない(間引き時刻も消費しない)
  if (!blocked && !fishingLock && !traveled) {
    const near = sailNearestGates(boat.position.x, boat.position.z, sailCurrentAreaId, SAIL_GATES,
      areaId => sailIsAreaOpen(sailAreaById(areaId)));
    if (near.closed && near.closed.dist < SAIL_GATE_NOTICE_RADIUS && now - sailGateToastAt > 4000) {
      sailGateToastAt = now;
      const need = sailAreaById(near.closed.gate.toAreaId).unlockStageNo;
      if (typeof showToast === 'function') {
        showToast(`この先の「${near.closed.gate.label}」は まだ開いていない…… （ステージ${need}を 解放すると 進めるよ）`);
      }
    }
  }

  // --- 謎のゲート (2026/12/09 追加: ボスラッシュ20連戦) ---
  // 近づくと案内、触れると確認ダイアログ(boss-rush.ts が判定する)。
  if (!traveled && typeof (window as any).bossRushGateUpdate === 'function') {
    (window as any).bossRushGateUpdate(boat.position.x, boat.position.z, sailCurrentAreaId,
      blocked || sailTransitioning || seaBattlePending || seaBattleActive);
  }
  // 2026/12/13 追加: フィールド戦闘の試作。でかクジラに近づくと任意で挑める(field-battle.ts)
  if (!traveled && typeof (window as any).fieldBattleWhaleUpdate === 'function') {
    const whaleSt = sailGiants.find(st => st.def.kind === 'whale' && st.def.areaId === sailCurrentAreaId);
    if (whaleSt) {
      (window as any).fieldBattleWhaleUpdate(
        Math.hypot(boat.position.x - whaleSt.x, boat.position.z - whaleSt.z),
        sailCurrentAreaId,
        blocked || sailTransitioning || seaBattlePending || seaBattleActive);
    }
  }
  if (sailBossRushGateVisual) {
    const unlocked = typeof (window as any).isBossRushUnlocked === 'function' && (window as any).isBossRushUnlocked();
    sailBossRushGateVisual.group.visible = unlocked && sailCurrentAreaId === 4;
    if (sailBossRushGateVisual.group.visible) {
      sailBossRushGateVisual.ring.rotation.z += stepDt * 0.8;
      sailBossRushGateVisual.pillarMat.opacity = 0.24 + Math.sin(sailTime * 2.0) * 0.07;
      sailBossRushGateVisual.orb.position.y = 6.4 + Math.sin(sailTime * 1.4) * 0.5;
    }
  }
  // 2026/12/10 追加(無限の島): 霧の島の近接判定と見た目の更新
  if (!traveled && typeof (window as any).infiniteIslandGateUpdate === 'function') {
    (window as any).infiniteIslandGateUpdate(boat.position.x, boat.position.z, sailCurrentAreaId,
      blocked || sailTransitioning || seaBattlePending || seaBattleActive);
  }
  if (sailInfiniteIslandVisual) {
    const unlocked = typeof (window as any).isInfiniteIslandUnlocked === 'function' && (window as any).isInfiniteIslandUnlocked();
    sailInfiniteIslandVisual.group.visible = unlocked && sailCurrentAreaId === 4;
    if (sailInfiniteIslandVisual.group.visible) {
      sailInfiniteIslandVisual.fogRing.rotation.y += stepDt * 0.35;
      sailInfiniteIslandVisual.pillarMat.opacity = 0.15 + Math.sin(sailTime * 1.6) * 0.05;
    }
  }

  // --- ステージ11の発見 (近づくと霧のむこうに島影が現れる) ---
  // 2026/12/16 修正(モーション点検ループ15・横展開): 釣り中は発見トーストを
  // 出さず、発見フラグも立てない(釣りが終わって範囲内ならその時点で出す)
  if (!blocked && !fishingLock && sailCurrentAreaId === 3 && !sailIsStage11Visible()) {
    const p11 = sailPortByStage(11);
    if (p11 && Math.hypot(boat.position.x - p11.x, boat.position.z - p11.z) < 34) {
      sailStage11Revealed = true;
      sailRefreshHiddenIsland();
      if (typeof showToast === 'function') showToast('霧のむこうに、島影が……！');
    }
  }

  sailUpdateHiddenIslandReveal(stepDt); // 発見の霧晴れ(停止中はstepDt=0で止まる)

  // --- 海の見た目と敵船 (2026/12/06) ---
  sailUpdateSeaVisuals(stepDt);
  if (!blocked) sailUpdateWake(now);
  sailUpdateEnemyShips(stepDt, now, blocked || fishingLock);
  sailUpdateGiants(stepDt, now, blocked || fishingLock);
  sailUpdateTreasures(dt);

  // --- 漂流物 (触れたら拾う) ---
  if (!blocked) sailUpdateDrifts(now, stepDt);
  if (!blocked && !traveled) {
    for (const state of sailDriftStates) {
      if (state.taken || state.def.areaId !== sailCurrentAreaId) continue;
      if (Math.hypot(boat.position.x - state.x, boat.position.z - state.z) <= SAIL_DRIFT_RADIUS) {
        sailPickupDrift(state);
        break;
      }
    }
  }

  // --- 見た目のアニメーション (ゲート・渦潮・魚影・ウキ・跳ねる魚) ---
  sailGateVisuals.forEach(v => {
    if (v.def.areaId !== sailCurrentAreaId) return;
    if (sailIsAreaOpen(sailAreaById(v.def.toAreaId))) {
      v.swirl.rotation.y -= stepDt * 1.6;
      // 光の柱はゆっくり明滅し、光の玉は上下に浮かぶ (遠くからでも目印になる)
      if (v.pillarMat) v.pillarMat.opacity = 0.24 + Math.sin(sailTime * 2.0 + v.phase) * 0.07;
      if (v.orb) v.orb.position.y = 6.2 + Math.sin(sailTime * 1.4 + v.phase) * 0.5;
    }
  });
  sailWhirlpoolVisuals.forEach(v => {
    if (v.def.areaId !== sailCurrentAreaId) return;
    v.group.rotation.y -= stepDt * 2.2;
    // クールダウン中は薄く、ブースト発動中は少し大きく見せる。
    // 表示倍率は目標へ滑らかに寄せる(判定・速度倍率は即時切り替えのまま)。
    const cooling = sailTime < (sailWhirlpoolState.cooldownUntil[v.def.id] || 0);
    const boosting = sailWhirlpoolState.insideId === v.def.id && sailTime < sailWhirlpoolState.boostUntil;
    const vv = v as any;
    if (typeof vv._dispOpacityScale !== 'number') vv._dispOpacityScale = cooling ? 0.35 : 1;
    if (typeof vv._dispScale !== 'number') vv._dispScale = boosting ? 1.15 : 1;
    const blend = 1 - Math.exp(-6 * Math.max(0, stepDt));
    vv._dispOpacityScale += ((cooling ? 0.35 : 1) - vv._dispOpacityScale) * blend;
    vv._dispScale += ((boosting ? 1.15 : 1) - vv._dispScale) * blend;
    const opacityScale = vv._dispOpacityScale;
    v.mats[0].opacity = 0.30 * opacityScale;
    v.mats[1].opacity = 0.75 * opacityScale;
    v.mats[2].opacity = 0.8 * opacityScale;
    const sc = vv._dispScale;
    v.group.scale.set(sc, 1, sc);
  });
  sailFishSpotVisuals.forEach(v => {
    if (v.def.areaId !== sailCurrentAreaId) return;
    const period = (seaFishState === 'waiting' && seaFishSpot === v.def) ? 900 : 1900;
    // 周期切替で位相が跳ばないようdt積算する
    const rippleDt = blocked ? 0 : (typeof (v as any)._rippleLastNow === 'number' ? Math.min(100, Math.max(0, now - (v as any)._rippleLastNow)) : 0);
    (v as any)._rippleLastNow = now;
    if (typeof (v as any)._ripplePhase !== 'number') (v as any)._ripplePhase = v.phase;
    (v as any)._ripplePhase = ((v as any)._ripplePhase + rippleDt / period) % 1;
    v.ripples.forEach((rip, i) => {
      const ph = ((v as any)._ripplePhase + i * 0.5) % 1;
      const sc = 0.7 + ph * 1.6;
      rip.scale.set(sc, sc, sc);
      // 同上(魚影の波紋): 巻き戻しの二値出現を包絡で消す
      rip.material.opacity = 0.55 * sailRippleOpacity01(ph) / 0.82;
    });
    v.shadow.position.x = Math.sin(sailTime * 0.7 + v.phase) * 0.9;
    v.shadow.position.z = Math.cos(sailTime * 0.55 + v.phase) * 0.9;
    v.shadow.rotation.z = sailTime * 0.4 + v.phase;
  });
  if (seaFishBobber && seaFishBobber.visible) {
    seaFishBobber.position.y = Math.sin(sailTime * 2.1) * 0.05;
    seaFishBobberScale01 = seaFishBobberScaleStep(
      seaFishBobberScale01, seaFishBobberScaleTarget01, stepDt);
    seaFishBobber.scale.setScalar(seaFishBobberVisualScale01(seaFishBobberScale01));
    if (seaFishBobberScaleTarget01 <= 0 && seaFishBobberScale01 <= 0) {
      seaFishBobber.visible = false;
    }
  }
  if (seaFishAnim && !blocked) {
    const t = (now - seaFishAnim.startAt) / SEA_FISH_JUMP_MS;
    if (t >= 1) {
      const caught = seaFishAnim.caught;
      sailDisposeObject(seaFishAnim.fish);
      seaFishAnim = null;
      sailShowSeaFishCutin(caught);
    } else {
      const f = seaFishAnim.fish;
      f.position.set(
        seaFishAnim.fromX + (boat.position.x - seaFishAnim.fromX) * t,
        Math.sin(t * Math.PI) * 1.8 + 0.1,
        seaFishAnim.fromZ + (boat.position.z - seaFishAnim.fromZ) * t
      );
      f.rotation.z = t * Math.PI * 1.5;
    }
  }

  // --- 船の見た目 (向き・波の揺れ・オールの漕ぎ) ---
  // 2026/12/10 追加: 渦潮ブーストの演出の強さを滑らかに出し入れする
  // (FOV・スピードライン・航跡・水しぶき・振動が共通で使う。数値は不変)
  sailBoostFx = sailBoostFxStep(sailBoostFx,
    sailBoostFxTarget(sailShipDashingNow, sailWhirlpoolBoostMult(sailWhirlpoolState, sailTime) > 1), stepDt);
  const bobPhase = boat.userData && typeof boat.userData.bobPhase === 'number' ? boat.userData.bobPhase : 0;
  const sway = sailHullSway(sailTime, speedFracNow, sailTurnVel, bobPhase);
  // ブースト中は船首を少し上げ、小さく振動させる (設定「ゆれ」の倍率に連動)
  const boostShakeScale = (typeof (window as any).getScreenShakeScale === 'function')
    ? (window as any).getScreenShakeScale() : 1;
  const boostPitch = sailBoostFx * (0.02 + Math.sin(sailTime * 21) * 0.011 * boostShakeScale);
  const boostRoll = sailBoostFx * Math.sin(sailTime * 16.5 + 1) * 0.009 * boostShakeScale;
  // 上下は水面の波 (海の改善) と緩やかな船体の揺れを重ねる
  boat.position.y = sailWaveHeight(boat.position.x, boat.position.z, sailTime, sailPresenceLook(SAIL_SEA_LOOKS[sailCurrentAreaId] || SAIL_SEA_LOOKS[1]!, sailBigPresence)) * 0.7
    + sway.y;
  boat.rotation.order = 'YXZ'; // ヨー→ピッチ→ロールの順でないと方位で船首の上下が横揺れに化ける
  boat.rotation.set(
    sway.pitch + boostPitch,
    sailHeading - Math.PI,
    // 2026/12/08 追加: 船体が傷むほど少し傾く
    sway.roll + boostRoll + (1 - sailHullHp / SAIL_HULL_MAX) * 0.055
  );
  sailUpdateBoostSpray(stepDt);
  sailApplyBoostSpeedLines();
  sailApplyOarPose(boat, sailOarPhase, sailOarAmp);

  // --- 主人公は航行中は表示しない (startSailing で visible=false 済み。
  // 船だけが映る画にするため、甲板への追随配置もしない) ---

  // --- カメラ (船のすぐ後ろ・低い位置から船越しに前方を見る追尾カメラ。
  // スライムもりもり3の航行画面をお手本に、船が画面下部に大きく映る構図。
  // 向きは旋回速度への先読みつきで追い、旋回中も船が中央付近に収まる) ---
  sailCamYaw = sailCamYawStep(sailCamYaw, sailHeading, sailTurnVel, stepDt);
  // ズームは目標へ滑らかに追う (スクロール/ピンチで急に跳ばないように)
  sailCamZoom += (sailCamZoomTarget - sailCamZoom) * (1 - Math.exp(-SAIL_CAM_ZOOM_FOLLOW_RATE * Math.max(0, stepDt)));
  sailCamZoom = sailClampSailZoom(sailCamZoom);
  const camFrame = sailCameraFrame(boat.position.x, boat.position.z, sailCamYaw, islandCamera.aspect, sailCamZoom);
  // 2026/12/17 追加: 海上釣りで投げたらウキ側へ寄せ、魚が上がる決着から戻す。
  // メニュー・遷移・戦闘で航行が止まる間は寄りも進めない。
  const seaFishingCameraActive = seaFishState === 'waiting' || seaFishState === 'bite';
  const seaFishingCameraAmount = (typeof (window as any).stepFishingCameraTransition === 'function')
    ? (window as any).stepFishingCameraTransition(
      seaFishingCameraTransition,
      seaFishingCameraActive,
      blocked ? 0 : dt,
      seaFishingCameraActive ? 900 : 800,
    )
    : 0;
  const camTarget = new THREE.Vector3(
    camFrame.x + seaFishingCameraShift.posX * seaFishingCameraAmount,
    camFrame.y + seaFishingCameraShift.posY * seaFishingCameraAmount,
    camFrame.z + seaFishingCameraShift.posZ * seaFishingCameraAmount,
  );
  islandCamera.position.lerp(camTarget, 1 - Math.exp(-SAIL_CAM_POS_FOLLOW_RATE * stepDt));
  islandCamera.lookAt(
    camFrame.lookX + seaFishingCameraShift.lookX * seaFishingCameraAmount,
    camFrame.lookY + seaFishingCameraShift.lookY * seaFishingCameraAmount,
    camFrame.lookZ + seaFishingCameraShift.lookZ * seaFishingCameraAmount,
  );
  // 2026/12/09 追加: 船ダッシュ中も陸と同じBゲージを船の右上に出す。
  // スタミナ自体は updateDashStamina で陸と共有済みだが、位置合わせ
  // (updateDashGaugeAnchor) を航行中に呼んでおらず、画面中央付近に
  // 固定されたままになっていた。帆柱の分だけ高めを指す。
  if (typeof (window as any).updateDashGaugeAnchor === 'function') {
    (window as any).updateDashGaugeAnchor(boat, islandCamera, 3.2);
  }
  {
    // 2026/12/10 追加: 渦潮ブースト中はFOVを少し広げてスピード感を出す。
    // sailCameraFrame 自体は変えないので、ズーム仕様 (0.7〜2.6倍・ズーム1倍で
    // 従来フレーム一致) はそのまま。演出の強さ0では従来のFOVと完全一致する
    const boostedFov = sailBoostFov(camFrame.fov, sailBoostFx);
    const wantFov = (typeof (window as any).getPortraitFov === 'function')
      ? (window as any).getPortraitFov(boostedFov, islandCamera.aspect)
      : boostedFov;
    if (Math.abs(islandCamera.fov - wantFov) > 0.01) {
      islandCamera.fov = wantFov;
      islandCamera.updateProjectionMatrix();
    }
  }
  // フォグは航行用に広げ直す (天気の更新が島用の値に戻しても、毎フレーム上書きする)
  if (islandScene.fog) {
    // 2026/12/06 追加(Phase 4): つきの船首像は夜 (よる) の視界を広げる
    const nightVision = typeof (window as any).hasShipNightVision === 'function'
      && (window as any).hasShipNightVision()
      && typeof (window as any).getGameTimeSlot === 'function'
      && (window as any).getGameTimeSlot() === 'evening';
    // 2026/12/16 修正(モーション点検ループ20): 時間帯が夕方へ変わった瞬間に
    // 霧の距離が二値で跳び、遠くの島が一斉に現れていた。端の距離は従来
    // どおりで、夜間視界の効きだけ約2秒で寄せる(初回は即時反映)。
    if (sailNightVisionBlend === null) {
      sailNightVisionBlend = nightVision ? 1 : 0;
    } else {
      const target = nightVision ? 1 : 0;
      sailNightVisionBlend += (target - sailNightVisionBlend)
        * (1 - Math.exp(-1.5 * Math.max(0, stepDt)));
      if (Math.abs(target - sailNightVisionBlend) < 0.001) sailNightVisionBlend = target;
    }
    // 大きな強敵船の気配で視界が少し狭まる (2026/12/07 追加)
    const [fogNear, fogFar] = sailSailingFogDistances(sailNightVisionBlend, sailPresenceVisual01(sailBigPresence)); // loop42包絡
    islandScene.fog.near = fogNear;
    islandScene.fog.far = fogFar;
  }

  // --- 確認とHUD ---
  // 2026/12/10 追加(実機指摘: 接岸しても上陸確認が出ない): 実際の移動速度を
  // 測って「止まっている」判定に使う (岸に押し付けられた船も止まった扱い)。
  if (sailPrevBoatX === null || sailPrevBoatZ === null) {
    sailPrevBoatX = boat.position.x;
    sailPrevBoatZ = boat.position.z;
    sailActualSpeedEma = Math.abs(sailSpeed);
  } else {
    sailActualSpeedEma = sailActualSpeedStep(
      sailActualSpeedEma, boat.position.x - sailPrevBoatX, boat.position.z - sailPrevBoatZ, stepDt);
    sailPrevBoatX = boat.position.x;
    sailPrevBoatZ = boat.position.z;
  }
  if (!blocked && !traveled) sailMaybeShowPrompt();
  if (now - sailHudLabelAt > 200) {
    sailHudLabelAt = now;
    sailUpdateHudLabel(boat.position.x, boat.position.z);
  }
}

/**
 * HUDの行き先案内 (2026/12/07 追加): 海図で選んだ行き先を最優先にし、
 * 次につぎの目的 (次の未クリアステージ。2026/12/11 追加)、近い閉じた
 * ゲート、開いたゲートと一番近い島のうち近い方を、画面基準の矢印と
 * 距離で出す。海図の行き先に着いたら arrived を返す。
 */
function sailHudGuidance(
  bx: number, bz: number, camYaw: number, areaId: number,
  target: SailChartTarget | null,
  ports: SailPortDef[],
  gates: SailGateDef[],
  isOpen: (areaId: number) => boolean,
  isVisited: (stageNo: number) => boolean,
  stage11Visible: boolean,
  homeDock: { x: number; z: number },
  // 2026/12/10 追加(段階開示): 入っていない海域の名前は案内でも伏せる
  revealed: (areaId: number) => boolean = () => true,
  // 2026/12/11 追加: つぎの目的 (海図の行き先が無いときの常時表示)
  objective: SailChartTarget | null = null,
  // 2026/12/20追加: 試練ゲート中(ステージ10解放済み・11未解放)の目的ラベル。
  // 海に目的の島が無いため、近い島案内だけに落とさず短く伝える。
  trialObjectiveLabel: string | null = null
): { text: string; arrived: boolean } {
  const arrowTo = (tx: number, tz: number) =>
    sailBearingArrow(sailAngleDiff(camYaw, sailBearingTo(bx, bz, tx, tz)));
  // 海図で選んだ行き先
  if (target) {
    const point = sailChartTargetPoint(target, areaId, ports, gates, homeDock, revealed);
    if (point) {
      const dist = Math.hypot(bx - point.x, bz - point.z);
      const arrived = target.areaId === areaId && dist <= point.arriveRadius;
      const shown = Math.max(0, Math.round(dist - point.shoreAdjust));
      // 上陸確認が出る距離まで来たら「あと○m」を残さず到着として出す
      // (確認ダイアログと距離表示が食い違わないように。2026/12/10)
      if (arrived) return { text: `🧭 ${point.name} に着いた`, arrived };
      return { text: `🧭 ${point.name} ${arrowTo(point.x, point.z)} あと${shown}m`, arrived };
    }
  }
  // つぎの目的 (海図で行き先を選んでいないときの常時表示)
  if (objective) {
    const point = sailChartTargetPoint(objective, areaId, ports, gates, homeDock, revealed);
    if (point) {
      const dist = Math.hypot(bx - point.x, bz - point.z);
      const arrived = objective.areaId === areaId && dist <= point.arriveRadius;
      if (arrived) return { text: `🎯 つぎの目的：${objective.name} に着いたよ`, arrived: false };
      const shown = Math.max(0, Math.round(dist - point.shoreAdjust));
      // 別の海域の目的は、まず次のゲートへの距離を出す (目的名も添える)
      const via = objective.areaId !== areaId ? `・${point.name}へ` : '';
      return { text: `🎯 船に乗って ${objective.name}を${objective.visited ? 'めざそう' : 'さがそう'} ${arrowTo(point.x, point.z)} あと${shown}m${via}`, arrived: false };
    }
  }
  // 試練ゲート中は船で探す島が無い。島にもどって試練に挑む案内を出す
  if (trialObjectiveLabel) {
    return { text: `🎯 つぎの目的：${trialObjectiveLabel}・島にもどって挑戦しよう`, arrived: false };
  }
  const near = sailNearestGates(bx, bz, areaId, gates, isOpen);
  // 近い閉じたゲートは、解放条件つきで知らせる (開いていないことが分かりにくい、への対応)
  if (near.closed && near.closed.dist < 24) {
    const toArea = sailAreaById(near.closed.gate.toAreaId);
    const toName = revealed(toArea.id) ? toArea.name : '次の海';
    return {
      text: `🔒 ${toName}へのゲート ${arrowTo(near.closed.gate.x, near.closed.gate.z)} あと${Math.round(near.closed.dist)}m・ステージ${toArea.unlockStageNo}で開く`,
      arrived: false,
    };
  }
  // 一番近い島 (伏せた島は名前も距離も出さない)
  let best: SailPortDef | null = null;
  let bestDist = Infinity;
  ports.filter(p => p.areaId === areaId).forEach(port => {
    if (port.kind === 'hidden' && !stage11Visible) return;
    const d = Math.hypot(bx - port.x, bz - port.z);
    if (d < bestDist) { bestDist = d; best = port; }
  });
  const islandShoreDist = best ? Math.max(0, bestDist - (best as SailPortDef).landRadius) : Infinity;
  // 開いたゲートの方が島より近ければ、ゲートへの案内を出す
  if (near.open && near.open.dist < islandShoreDist) {
    const toArea = sailAreaById(near.open.gate.toAreaId);
    const toName = revealed(toArea.id) ? toArea.name : '次の海';
    return {
      text: `🌊 ${toName}へのゲート ${arrowTo(near.open.gate.x, near.open.gate.z)} あと${Math.round(near.open.dist)}m`,
      arrived: false,
    };
  }
  if (!best) {
    return { text: `🧭 ${sailAreaById(areaId).name}`, arrived: false };
  }
  const port: SailPortDef = best;
  // 未発見の島は名前を出さない (未解放の島名も明かさないため「？？？の島」にする)
  const shownName = isVisited(port.stageNo) ? port.name : '？？？の島';
  // 上陸確認が出る距離 (岸から SAIL_PROMPT_RADIUS 以内) では距離を出さず
  // 到着として出す (確認ダイアログと「あと○m」が食い違わないように)
  if (islandShoreDist <= SAIL_PROMPT_RADIUS) {
    return { text: `🧭 ${shownName} に着いた`, arrived: false };
  }
  return {
    text: `🧭 ${shownName} ${arrowTo(port.x, port.z)} あと${Math.round(islandShoreDist)}m`,
    arrived: false,
  };
}

/**
 * 海に港が無い目的のラベル (2026/12/23 追加)。
 * 試練ゲート中と、港を持たないステージ17が目的のときは、近い島案内へ
 * 落とさず「島にもどって挑戦しよう」と伝える。解放・クリア判定は
 * ステージ側の定義をそのまま使い、条件そのものは変えない。
 */
function sailIslandObjectiveLabel(): string | null {
  const trialGate = (typeof getTrialGateObjectiveInfo === 'function')
    ? getTrialGateObjectiveInfo() : null;
  if (trialGate) return trialGate.label;
  const cleared17 = typeof isStageCleared === 'function' && isStageCleared(17);
  if (sailIsStageUnlocked(17) && !cleared17) {
    const name = sailStageNameOf(17);
    return name ? `ステージ17「${name}」` : 'ステージ17';
  }
  return null;
}

/** HUDの行き先表示: 海図の行き先／ゲート／一番近い島を、矢印と距離で出す */
function sailUpdateHudLabel(bx: number, bz: number): void {
  // 2026/12/08 追加: 船体が傷んでいるときだけHUDに残量を出す
  const hullLabel = document.getElementById('sailing-hull-label');
  if (hullLabel) {
    hullLabel.style.display = sailHullHp < SAIL_HULL_MAX ? '' : 'none';
    hullLabel.textContent = `船体 ${sailHullHp}%（港で修理できる）`;
  }
  const label = document.getElementById('sailing-dest-label');
  if (!label) return;
  // つぎの目的: 解放・クリアの判定はステージ側の定義をそのまま使う
  const objectiveStageNo = sailNextObjectiveStageNo(
    SAIL_PORT_NOS,
    sailIsStageUnlocked,
    stageNo => typeof isStageCleared === 'function' && isStageCleared(stageNo)
  );
  const objective = sailObjectiveTarget(objectiveStageNo, SAIL_PORTS, isSailPortVisited);
  const guidance = sailHudGuidance(
    bx, bz, sailCamYaw, sailCurrentAreaId, sailChartTarget,
    SAIL_PORTS, SAIL_GATES,
    areaId => sailIsAreaOpen(sailAreaById(areaId)),
    isSailPortVisited,
    sailIsStage11Visible(),
    SAIL_HOME_DOCK,
    sailIsAreaRevealed,
    objective,
    sailIslandObjectiveLabel()
  );
  if (guidance.arrived) sailChartTarget = null;
  // 敵船が近いときは警告を添える (2026/12/06)。追跡中はその旨を出す (2026/12/07)
  const enemyChasing = sailEnemyShips.some(s => s.def.areaId === sailCurrentAreaId && s.mode === 'chase');
  const enemyNear = sailEnemyShips.some(s => s.def.areaId === sailCurrentAreaId
    && (s.mode === 'patrol' || s.mode === 'chase' || s.mode === 'return')
    && Math.hypot(bx - s.x, bz - s.z) < 32);
  const enemyMark = enemyChasing ? ' ・ ⚠ てき船が 追いかけてくる！'
    : (enemyNear ? ' ・ ⚠ てき船が 近い！' : '');
  // 2026/12/06: 前方視界を塞がないよう、名前と距離だけの短い表示にする (敵船の警告は残す)
  label.textContent = `${guidance.text}${enemyMark}`;
}

/* ---------------------------------------------------------
   航行中HUDの出し分け (2026/12/06: 前方視界を塞がないための整理)
   - 操作ヒントは常時表示をやめ、出航直後の数秒だけ出す (最初の数回だけ。
     説明はあそびかたの「船で出かける」にもある)
   - 「はなす」ボタンは航行中は意味がないので隠し、海上釣りの
     あわせ入力として使う間だけ戻す
--------------------------------------------------------- */
const SAIL_HINT_SHOW_MS = 6000;
const SAIL_HINT_MAX_SHOWS = 3;
// 2026/12/09: ズーム操作の案内を足したため、表示回数の記録を新しくして
// 慣れた人にも一度は新しい案内が届くようにする
const SAIL_HINT_COUNT_KEY = 'kuutabi-sail-hint-shown-v2';
let sailHintTimer: { cancel: () => void } | null = null;

function sailSetHintVisible(visible: boolean): void {
  const hint = document.getElementById('sailing-hint');
  if (hint) hint.classList.toggle('sailing-hint-visible', visible);
}

function sailHideHint(): void {
  if (sailHintTimer !== null) { sailHintTimer.cancel(); sailHintTimer = null; }
  sailSetHintVisible(false);
}

/** 出航直後だけ操作ヒントを数秒出す (表示回数は端末に記録し、慣れたら出さない) */
function sailShowHintBriefly(): void {
  sailHideHint();
  let shown = 0;
  try { shown = Number(localStorage.getItem(SAIL_HINT_COUNT_KEY) || 0) || 0; } catch (e) { shown = 0; }
  if (shown >= SAIL_HINT_MAX_SHOWS) return;
  const hint = document.getElementById('sailing-hint');
  if (!hint) return;
  const touch = typeof (window as any).isCoarsePointerDevice === 'function'
    && (window as any).isCoarsePointerDevice();
  hint.textContent = touch
    ? 'スティックで操船 ・ ピンチで視野を変えられる ・ 島に近づくと上陸 ・ 魚影で止まると釣り'
    : 'WASDで操船 ・ スクロールで視野を変えられる ・ 島に近づくと上陸 ・ 魚影で止まると釣り';
  sailSetHintVisible(true);
  try { localStorage.setItem(SAIL_HINT_COUNT_KEY, String(shown + 1)); } catch (e) { /* 保存できなくても表示は続ける */ }
  // 2026/12/16 修正(モーション点検ループ24): 実時間タイマーだと
  // 縦持ち・タブ非表示の間に6秒が消費され、戻ったときには案内が
  // 消えていた(表示回数だけ消費)。共通の保留タイマーで残り時間を
  // 保持する(表示時間6秒・回数は不変)。
  const schedule = (window as any).scheduleHeldTimeout as
    ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
  const hide = () => {
    sailHintTimer = null;
    sailSetHintVisible(false);
  };
  if (typeof schedule === 'function') {
    sailHintTimer = schedule(hide, SAIL_HINT_SHOW_MS);
  } else {
    const id = window.setTimeout(hide, SAIL_HINT_SHOW_MS);
    sailHintTimer = { cancel: () => window.clearTimeout(id) };
  }
}

/** 航行中に意味のない「はなす」ボタンの出し分け (海上釣りのあわせ中だけ出す) */
function sailSetMobileActionHidden(hidden: boolean): void {
  const el = document.getElementById('mobile-action');
  if (el) el.style.display = hidden ? 'none' : '';
}

/** 「船で出航する」ボタンの表示を解放状態に合わせる (ステージ選択を開く時・選択を変えた時に呼ばれる) */
function refreshSailDepartButton(): void {
  const btn = document.getElementById('btn-sail-depart');
  if (!btn) return;
  btn.style.display = isSailingUnlocked() ? '' : 'none';
  // 出航する港をボタンに書いて迷わないようにする。ステージ選択で島を
  // 選んでいればその港、そうでなければ停泊港 (出航の実行と同じ判定)
  backfillSailVisitedPorts();
  const requested = (typeof (window as any).getSailDepartStageNo === 'function')
    ? (window as any).getSailDepartStageNo() : null;
  const departureStageNo = sailPickDepartureStageNo(
    (typeof requested === 'number') ? requested : undefined,
    sailShipDockStageNo, sailIsShipDockUsable);
  const port = sailPortByStage(departureStageNo);
  btn.textContent = port ? `⛵ 船で出航する（${port.name}の港から）` : '⛵ 船で出航する';
  sailUpdateFirstDepartGuide();
}

/**
 * 初めて船に乗る人への案内 (2026/12/09 追加)。
 * 船が解放されてから初回出航までの間、ステージ選択を開いたときに
 * 「船で出航する」ボタンをチュートリアルの指差し+強調で一度だけ案内する。
 * 出航したら sailDepartedOnce が立って二度と出ない。
 * ステージ選択が表示された後でないと指差しの対象が測れないため、
 * 画面表示後にも island-stage.ts から呼ばれる。
 */
function sailUpdateFirstDepartGuide(): void {
  const btn = document.getElementById('btn-sail-depart');
  const show = !!btn && isSailingUnlocked() && !sailDepartedOnce && btn.style.display !== 'none'
    && (btn as HTMLElement).offsetParent !== null;
  if (btn) btn.classList.toggle('sail-depart-guide', show);
  if (show) {
    sailFirstDepartGuideShown = true;
    if (typeof (window as any).updateTakeoTutorialCursor === 'function') {
      (window as any).updateTakeoTutorialCursor({
        tutorialTarget: '#btn-sail-depart',
        tutorialMode: 'press',
        tutorialCursorLabel: '船で出航する',
      });
    }
  } else if (sailFirstDepartGuideShown) {
    sailHideFirstDepartGuide();
  }
}
(window as any).sailUpdateFirstDepartGuide = sailUpdateFirstDepartGuide;

/** 初回出航の案内を消す (ステージ選択を閉じたとき・出航したとき) */
function sailHideFirstDepartGuide(): void {
  const wasShown = sailFirstDepartGuideShown;
  sailFirstDepartGuideShown = false;
  const btn = document.getElementById('btn-sail-depart');
  if (btn) btn.classList.remove('sail-depart-guide');
  // 会話側の指差しを巻き込んで消さないよう、案内を出していたときだけ消す
  if (wasShown && typeof (window as any).hideTakeoTutorialCursor === 'function') {
    (window as any).hideTakeoTutorialCursor();
  }
}
(window as any).sailHideFirstDepartGuide = sailHideFirstDepartGuide;

/* ---------------------------------------------------------
   海域解放のお知らせ (2026/12/07 追加)
   新しい海域が開いた瞬間 (連動ステージの解放) には出さず、島に戻って
   クリア演出・リザルト・会話が終わった「空いた瞬間」にモーダルで知らせる。
   お知らせ済み海域はセーブに残し、二重に出さない。
--------------------------------------------------------- */
function sailPendingAreaNotices(): SailAreaDef[] {
  if (!isSailingFeatureOn()) return [];
  return sailAreasToAnnounce(SAIL_AREAS, sailIsAreaOpen, sailAnnouncedAreas);
}

/* ---------------------------------------------------------
   ステージ解放の演出 (2026/12/07 追加: 解放演出つき順次解放)
   ステージを初めてクリアして次のステージが解放されたら、島で
   落ち着いたタイミングに次の島の外観を見せて
   「○○が解放されました！」と発表する。海域のお知らせと同じ
   見張りで出し、クリア演出・会話・リザルトとは重ならない。
--------------------------------------------------------- */
/** 解放演出を出し終えたステージ番号 (セーブに残す) */
let sailAnnouncedStageReveals: Set<number> = new Set();

/** 解放演出をまだ出していない、解放済みステージの一覧 (小さい順) */
function sailPendingStageReveals(): number[] {
  if (!isSailingFeatureOn()) return [];
  const stages: any[] = (typeof STAGES !== 'undefined' && STAGES) ? STAGES : [];
  return stages
    .filter((s: any) => s.no >= 2 && s.unlocked && !sailAnnouncedStageReveals.has(s.no))
    .map((s: any) => s.no as number)
    .sort((a: number, b: number) => a - b);
}

/** お知らせを出してよい場面か (島にいて、演出・会話・他の画面と重ならないとき) */
function sailCanShowAreaNotice(): boolean {
  if (!isSailingFeatureOn()) return false;
  // 2026/12/16 修正(モーション点検ループ36): 見張りは500ms間隔の
  // 実時間タイマーで、縦持ち・タブ非表示中も回る。ここで止めないと
  // 解放演出・海域お知らせがゲート裏で開き、ファンファーレだけが
  // 裏で鳴って「出し終えた」記録まで付いていた。横・表示に戻ってから出す
  // (出す条件・順序・演出長は不変)。
  if ((window as any).portraitOrientationBlocked) return false;
  if (typeof document !== 'undefined' && document.hidden) return false;
  if (sailingActive || sailTransitioning) return false;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return false;
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return false;
  if ((window as any).pendingStageClearCelebration) return false;
  const celebration = document.getElementById('stage-clear-celebration');
  if (celebration && celebration.classList.contains('show')) return false;
  if (typeof isAnyOverlayVisible === 'function' && isAnyOverlayVisible()) return false;
  const title = document.getElementById('title-screen');
  if (title && getComputedStyle(title).display !== 'none') return false;
  const stageSelect = document.getElementById('stage-select-screen');
  if (stageSelect && getComputedStyle(stageSelect).display !== 'none') return false;
  const battle = document.getElementById('battle-overlay');
  if (battle && getComputedStyle(battle).display !== 'none') return false;
  const io = document.getElementById('island-overlay');
  if (!io || io.style.display === 'none') return false;
  return true;
}

function sailEnsureAreaNoticeWatcher(): void {
  if (sailAreaNoticeTimer !== null) return;
  if (typeof window === 'undefined' || typeof window.setInterval !== 'function') return;
  if (!sailPendingAreaNotices().length && !sailPendingStageReveals().length) return;
  sailAreaNoticeTimer = window.setInterval(sailAreaNoticeTick, 500);
}

function sailAreaNoticeTick(): void {
  // ステージ解放の演出を先に出し、海域のお知らせはそのあとに続ける
  const reveals = sailPendingStageReveals();
  if (reveals.length) {
    if (!sailCanShowAreaNotice()) return;
    if (sailAreaNoticeTimer !== null) { window.clearInterval(sailAreaNoticeTimer); sailAreaNoticeTimer = null; }
    sailShowStageUnlockReveal(reveals[0]!);
    return;
  }
  const pending = sailPendingAreaNotices();
  if (!pending.length) {
    if (sailAreaNoticeTimer !== null) { window.clearInterval(sailAreaNoticeTimer); sailAreaNoticeTimer = null; }
    return;
  }
  if (!sailCanShowAreaNotice()) return;
  if (sailAreaNoticeTimer !== null) { window.clearInterval(sailAreaNoticeTimer); sailAreaNoticeTimer = null; }
  sailShowAreaOpenNotice(pending[0]!);
}

function sailShowAreaOpenNotice(area: SailAreaDef): void {
  sailAnnouncedAreas.add(area.id);
  if (typeof saveGame === 'function') saveGame(false);
  const title = document.getElementById('sea-area-notice-title');
  const body = document.getElementById('sea-area-notice-body');
  const fromArea = sailAreaById(area.id - 1);
  const gate = SAIL_GATES.find(g => g.toAreaId === area.id && g.areaId === area.id - 1);
  const dirWord = gate ? sailCompassWord(gate.x - fromArea.cx, gate.z - fromArea.cz) : '東';
  if (title) title.textContent = '🌊 新しい海域が開いた！';
  if (body) {
    body.innerHTML = `「${area.name}」へ行けるようになったよ。<br>`
      + `港から船で出航して、「${fromArea.name}」の${dirWord}にある光の柱のゲートを目指そう。<br>`
      + '海図で場所を確かめられるよ。';
  }
  if (typeof SFX !== 'undefined' && typeof SFX.fanfare === 'function') SFX.fanfare();
  openModal('sea-area-notice-modal');
}

function sailCloseAreaOpenNotice(): void {
  closeModal('sea-area-notice-modal');
  // 続けて開いた海域があれば、次も知らせる
  sailEnsureAreaNoticeWatcher();
}

/* ---------------------------------------------------------
   ステージ解放の演出: 次の島の外観をゆっくり回して見せる
   島モデルは航行画面の buildSailIslandBase / decorateSailIslandFor
   をそのまま再利用する (新規素材なし)。専用レンダラで描き、
   閉じたらジオメトリを破棄する。約5秒で自動で閉じ、ボタンや
   キャンバスのタップでも閉じられる (スキップ可能)。
--------------------------------------------------------- */
const SAIL_REVEAL_AUTO_CLOSE_MS = 5200;
let sailRevealRenderer: any = null;
let sailRevealScene: any = null;
let sailRevealCamera: any = null;
let sailRevealGroup: any = null;
let sailRevealRaf: number | null = null;
let sailRevealTimer: number | null = null;
let sailRevealAngle = 0;
let sailRevealLastTs = 0;

function sailRevealDisposeGroup(group: any): void {
  if (!group) return;
  group.traverse((o: any) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => {
        if (m.map) m.map.dispose();
        m.dispose();
      });
    }
  });
}

function sailRevealStopRender(): void {
  if (sailRevealRaf !== null) { cancelAnimationFrame(sailRevealRaf); sailRevealRaf = null; }
  if (sailRevealTimer !== null) { window.clearTimeout(sailRevealTimer); sailRevealTimer = null; }
  if (sailRevealScene && sailRevealGroup) sailRevealScene.remove(sailRevealGroup);
  sailRevealDisposeGroup(sailRevealGroup);
  sailRevealGroup = null;
}

function sailRevealFrame(ts: number): void {
  sailRevealRaf = null;
  if (!sailRevealRenderer || !sailRevealScene || !sailRevealCamera || !sailRevealGroup) return;
  // 2026/12/16 修正(モーション点検ループ13・横展開): 縦持ち中は解放演出の
  // 回転を保留する(独自 rAF だけ進んでいた)。
  if ((window as any).portraitOrientationBlocked) {
    sailRevealLastTs = ts;
    sailRevealRaf = requestAnimationFrame(sailRevealFrame);
    return;
  }
  const dt = sailRevealLastTs ? Math.min(0.05, (ts - sailRevealLastTs) / 1000) : 0.016;
  sailRevealLastTs = ts;
  sailRevealAngle += dt * 0.22;
  const r = (sailRevealGroup.userData.orbitRadius as number) || 24;
  const h = (sailRevealGroup.userData.orbitHeight as number) || 11;
  sailRevealCamera.position.set(Math.sin(sailRevealAngle) * r, h, Math.cos(sailRevealAngle) * r);
  sailRevealCamera.lookAt(0, 1.1, 0);
  sailRevealRenderer.render(sailRevealScene, sailRevealCamera);
  sailRevealRaf = requestAnimationFrame(sailRevealFrame);
}

/** 解放演出の島描画を始める。失敗したら false (文字だけの演出に落とす) */
function sailRevealStartRender(port: SailPortDef): boolean {
  const canvas = document.getElementById('stage-unlock-reveal-canvas') as HTMLCanvasElement | null;
  if (!canvas || typeof THREE === 'undefined') return false;
  try {
    if (!sailRevealRenderer) {
      sailRevealRenderer = new THREE.WebGLRenderer({ canvas, antialias: true });
      sailRevealScene = new THREE.Scene();
      sailRevealScene.background = new THREE.Color(0x9fd4e8);
      sailRevealScene.fog = new THREE.Fog(0x9fd4e8, 55, 150);
      sailRevealScene.add(new THREE.HemisphereLight(0xffffff, 0x8ec9e8, 1.15));
      const sun = new THREE.DirectionalLight(0xfff2d8, 0.9);
      sun.position.set(20, 30, 12);
      sailRevealScene.add(sun);
      sailRevealCamera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 400);
    }
    const cssW = canvas.clientWidth || 480;
    const cssH = canvas.clientHeight || Math.round(cssW * 9 / 16);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    sailRevealRenderer.setSize(Math.round(cssW * dpr), Math.round(cssH * dpr), false);
    sailRevealCamera.aspect = cssW / Math.max(1, cssH);
    sailRevealCamera.updateProjectionMatrix();

    const group = new THREE.Group();
    const sea = new THREE.Mesh(
      new THREE.CircleGeometry(port.landRadius * 3.6, 36),
      new THREE.MeshBasicMaterial({ color: 0x2f7fb8 })
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.05;
    group.add(sea);
    const foam = new THREE.Mesh(
      new THREE.RingGeometry(port.landRadius + 0.9, port.landRadius + 2.4, 30),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    );
    foam.rotation.x = -Math.PI / 2;
    foam.position.y = 0.0;
    group.add(foam);
    let island: any;
    if (port.kind === 'spire') {
      island = buildSailSpireIsland(port);
    } else {
      island = buildSailIslandBase(port);
      const deco = new THREE.Group();
      decorateSailIslandFor(port, deco);
      deco.scale.setScalar(1.7);
      island.add(deco);
    }
    group.add(island);
    group.userData.orbitRadius = port.landRadius * 2.3;
    group.userData.orbitHeight = port.landRadius * 1.05;
    sailRevealGroup = group;
    sailRevealScene.add(group);
    sailRevealAngle = 0.7;
    sailRevealLastTs = 0;
    sailRevealRaf = requestAnimationFrame(sailRevealFrame);
    return true;
  } catch (e) {
    sailRevealStopRender();
    return false;
  }
}

function sailShowStageUnlockReveal(stageNo: number): void {
  // 二重に出さないよう、先に「出し終えた」として記録してから開く
  sailAnnouncedStageReveals.add(stageNo);
  if (typeof saveGame === 'function') saveGame(false);
  const port = sailPortByStage(stageNo);
  const name = sailStageNameOf(stageNo) || '？？？';
  const title = document.getElementById('stage-unlock-reveal-title');
  const body = document.getElementById('stage-unlock-reveal-body');
  const canvas = document.getElementById('stage-unlock-reveal-canvas') as HTMLCanvasElement | null;
  if (title) title.textContent = `✨ ${name}が解放されました！`;
  if (body) {
    body.textContent = stageNo === 11
      ? 'あらなみ海のどこかに、霧に包まれた島があるみたい。船で近づいて探してみよう！'
      : port
        ? '新しい島へ行けるようになったよ。港から船で出航して探しに行こう！'
        : stageNo === 10
          ? '証をささげて、試練ステージに挑めるようになったよ。'
          : '新しいステージに挑めるようになったよ。準備を整えて挑もう！';
  }
  openModal('stage-unlock-reveal-modal');
  const rendered = port ? sailRevealStartRender(port) : false;
  if (canvas) canvas.style.display = rendered ? 'block' : 'none';
  if (typeof SFX !== 'undefined' && typeof SFX.fanfare === 'function') SFX.fanfare();
  // 自動で閉じるまでの時間も縦持ち中は消費しない(残り時間を保持する)
  let revealRemainingMs = SAIL_REVEAL_AUTO_CLOSE_MS;
  let revealLastAt = performance.now();
  const revealTick = () => {
    const nowAt = performance.now();
    // ループ28: タブ非表示中も自動で閉じるまでの時間を消費しない
    if (!(window as any).portraitOrientationBlocked
      && !(typeof document !== 'undefined' && document.hidden)) revealRemainingMs -= nowAt - revealLastAt;
    revealLastAt = nowAt;
    if (revealRemainingMs <= 0) {
      sailRevealTimer = null;
      sailCloseStageUnlockReveal();
      return;
    }
    sailRevealTimer = window.setTimeout(revealTick, Math.min(revealRemainingMs, 200));
  };
  sailRevealTimer = window.setTimeout(revealTick, Math.min(revealRemainingMs, 200));
}

function sailCloseStageUnlockReveal(): void {
  sailRevealStopRender();
  closeModal('stage-unlock-reveal-modal');
  // 続けて解放されたステージや開いた海域があれば、次も知らせる
  sailEnsureAreaNoticeWatcher();
}

/** ステージ解放の瞬間に battle-commands.ts から呼ばれる (お知らせの見張りを始める) */
function sailOnStageUnlocked(): void {
  sailEnsureAreaNoticeWatcher();
  sailRefreshIslandConcealment();
}

/* ---------------------------------------------------------
   海図 (2026/12/07 追加)
   4海域を横に並べたパネルで描く。発見済みの島は名前つき、未発見は
   「？」だけ (ステージ11は姿が見えるまで出さない)。島やゲートを
   タップすると航行HUDの行き先になる (自動操船はしない)。
   開いている間は他のモーダルと同じく航行入力が止まり、船は減速して
   止まる。敵船も止まるので、読んでいる間に戦闘が始まることはない。
--------------------------------------------------------- */
function sailChartShipState(): { areaId: number; x: number; z: number } {
  const boat = sailBoat();
  if (sailingActive && boat) {
    return { areaId: sailCurrentAreaId, x: boat.position.x, z: boat.position.z };
  }
  // 航行していないときは、船が停泊している港の位置を出す
  return sailShipDockPoint();
}

function sailChartCssColor(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

function sailChartRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function sailDrawSeaChart(): void {
  const canvas = document.getElementById('sea-chart-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  const cssW = canvas.clientWidth;
  if (cssW <= 0) return;
  // 2026/12/13 変更: 1海域ずつのページ表示。画面の高さに収まる大きさにする
  const cssH = Math.round(Math.max(230, Math.min(cssW * 0.62, (window.innerHeight || 600) * 0.56)));
  canvas.style.height = `${cssH}px`;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  const panels = sailChartLayout(cssW, cssH, sailChartPageAreaId);
  const ship = sailChartShipState();
  // 今いる海域は開けた扱いにする (2026/12/10 段階開示。入場点でも付けているが、
  // 停泊港から開いた場合など経路によらずそろえる)
  sailMarkAreaRevealed(ship.areaId);
  // 海図のマーカーは発見記録の集合から作るので、描く前に進行記録とそろえる
  backfillSailVisitedPorts();
  sailChartMarkers = sailChartBuildMarkers(
    panels, sailVisitedPorts, sailIsStage11Visible(),
    areaId => sailIsAreaOpen(sailAreaById(areaId)), ship,
    stageNo => sailIsStageUnlocked(stageNo),
    id => sailTreasureCollected(id),
    () => typeof (window as any).isBossRushUnlocked === 'function' && (window as any).isBossRushUnlocked(),
    () => typeof (window as any).isInfiniteIslandUnlocked === 'function' && (window as any).isInfiniteIslandUnlocked(),
    sailIsAreaRevealed,
    id => sailTreasureMapOwned(id)
  ).filter(m => m.areaId === sailChartPageAreaId);
  // 2026/12/10 追加(実機指摘: 海図の文字が重なる): ラベル配置を重なり回避で決める。
  // めくる演出の毎フレーム再計算を避けるため、マーカーと大きさが同じ間は使い回す
  {
    const cacheKey = `${cssW}x${cssH}|p${sailChartPageAreaId}|`
      // 船マーカーは6px刻みに丸める (航行中に毎フレーム配置を計算し直さないため)
      + sailChartMarkers.map(m => `${m.kind}${m.stageNo},${m.toAreaId},${m.visited ? 1 : 0},${m.open ? 1 : 0},${m.kind === 'ship' ? Math.round(m.x / 6) : Math.round(m.x)},${m.kind === 'ship' ? Math.round(m.y / 6) : Math.round(m.y)}`).join(';')
      + '|' + SAIL_AREAS.map(a => sailIsAreaRevealed(a.id) ? '1' : '0').join('');
    if (cacheKey !== sailChartLabelCacheKey) {
      sailChartLabelCacheKey = cacheKey;
      sailChartLabelPlacements = sailChartLayoutLabels(
        sailChartBuildLabelItems(sailChartMarkers, panels),
        panels,
        sailChartLabelObstacles(sailChartMarkers, panels, cssW, cssH, sailIsAreaRevealed)
      );
    }
  }
  const seaTints = ['#cdeefb', '#b5e2f6', '#9fd2ee', '#84bce4'];
  const ink = '#3a2a20';
  // 海図らしい見た目 (2026/12/08 変更): 羊皮紙の枠・経緯線・波の模様・島の形・羅針盤
  const sailChartSeeded = (seed: number) => {
    let v = seed * 2654435761 % 4294967296;
    return () => { v = (v * 1664525 + 1013904223) % 4294967296; return v / 4294967296; };
  };
  const drawIslandBlob = (cx: number, cy: number, r: number, seed: number, sand: string, land: string) => {
    const rand = sailChartSeeded(seed);
    const pts: Array<[number, number]> = [];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      const rr = r * (0.78 + rand() * 0.4);
      pts.push([cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr * 0.85]);
    }
    const blobPath = (scale: number) => {
      ctx.beginPath();
      pts.forEach(([px, py], i) => {
        const sx = cx + (px - cx) * scale, sy = cy + (py - cy) * scale;
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.closePath();
    };
    blobPath(1.3);
    ctx.fillStyle = sand;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1;
    ctx.stroke();
    blobPath(1);
    ctx.fillStyle = land;
    ctx.fill();
    ctx.stroke();
    // 木の点
    ctx.fillStyle = 'rgba(30,90,40,0.75)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(cx + (rand() - 0.5) * r, cy + (rand() - 0.5) * r * 0.7, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  // パネル (海域の範囲)
  panels.forEach(panel => {
    const area = sailAreaById(panel.areaId);
    const isCurrent = panel.areaId === ship.areaId;
    const rect = sailChartMapRect(panel);
    sailChartRoundRect(ctx, panel.x, panel.y, panel.w, panel.h, 8);
    ctx.fillStyle = '#f3e5c3';
    ctx.fill();
    ctx.strokeStyle = isCurrent ? '#e8a020' : ink;
    ctx.lineWidth = isCurrent ? 3 : 1.5;
    ctx.stroke();
    // 海の面
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();
    ctx.fillStyle = seaTints[panel.areaId - 1] || '#b5e2f6';
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    // 経緯線
    ctx.strokeStyle = 'rgba(58,42,32,0.14)';
    ctx.lineWidth = 1;
    for (let gx = rect.x + 22; gx < rect.x + rect.w; gx += 26) {
      ctx.beginPath(); ctx.moveTo(gx, rect.y); ctx.lineTo(gx, rect.y + rect.h); ctx.stroke();
    }
    for (let gy = rect.y + 22; gy < rect.y + rect.h; gy += 26) {
      ctx.beginPath(); ctx.moveTo(rect.x, gy); ctx.lineTo(rect.x + rect.w, gy); ctx.stroke();
    }
    // 波の模様
    ctx.strokeStyle = 'rgba(31,127,193,0.35)';
    ctx.lineWidth = 1.4;
    const wrand = sailChartSeeded(panel.areaId * 77);
    for (let i = 0; i < 14; i++) {
      const wx = rect.x + 10 + wrand() * (rect.w - 24);
      const wy = rect.y + 10 + wrand() * (rect.h - 20);
      ctx.beginPath();
      ctx.arc(wx, wy, 4, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(wx + 7, wy, 4, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
    const revealed = sailIsAreaRevealed(area.id);
    if (!revealed) {
      // 2026/12/10 変更(段階開示): 入っていない海域は霧の覆いで島の形も見せない
      ctx.fillStyle = 'rgba(96,106,128,0.72)';
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.strokeStyle = 'rgba(58,42,32,0.3)';
      ctx.lineWidth = 1;
      for (let hx = rect.x - rect.h; hx < rect.x + rect.w; hx += 12) {
        ctx.beginPath(); ctx.moveTo(hx, rect.y + rect.h); ctx.lineTo(hx + rect.h, rect.y); ctx.stroke();
      }
      // 大きな「？」
      ctx.fillStyle = 'rgba(243,229,195,0.85)';
      ctx.font = `bold ${Math.max(28, Math.round(rect.h * 0.34))}px "M PLUS Rounded 1c", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('？', rect.x + rect.w / 2, rect.y + rect.h / 2);
    }
    ctx.restore();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
    // 海域名 (2026/12/10 変更・段階開示): 開けた海域だけ名前を大きく出す。
    // スマホ横持ちでも読めるようパネル幅に合わせて文字を大きくする
    ctx.fillStyle = ink;
    const nameFontPx = Math.max(13, Math.min(20, Math.round(panel.w * 0.11)));
    ctx.font = `bold ${nameFontPx}px "M PLUS Rounded 1c", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(revealed ? area.name : '？', panel.x + panel.w / 2, panel.y + panel.headerH / 2 + 1);
  });
  // ゲート同士を結ぶ破線 (隣の海域へのつながり)
  ctx.strokeStyle = 'rgba(31,127,193,0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 4]);
  SAIL_GATES.forEach(gate => {
    if (gate.toAreaId <= gate.areaId) return;
    const a = sailChartMarkers.find(m => m.kind === 'gate' && m.areaId === gate.areaId && m.toAreaId === gate.toAreaId);
    const b = sailChartMarkers.find(m => m.kind === 'gate' && m.areaId === gate.toAreaId && m.toAreaId === gate.areaId);
    if (!a || !b) return;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  });
  ctx.setLineDash([]);
  const portByNo = (no: number) => SAIL_PORTS.find(p => p.stageNo === no);
  // 航路 (拠点の島から発見済みの港への破線)
  ctx.strokeStyle = 'rgba(58,42,32,0.35)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([3, 4]);
  {
    const home = sailChartMarkers.find(m => m.kind === 'home');
    if (home) {
      sailChartMarkers.filter(m => m.kind === 'port' && m.visited && m.areaId === 1).forEach(m => {
        ctx.beginPath();
        ctx.moveTo(home.x, home.y);
        ctx.lineTo(m.x, m.y);
        ctx.stroke();
      });
    }
  }
  ctx.setLineDash([]);
  // 港 (島の形で描く)
  sailChartMarkers.filter(m => m.kind === 'port').forEach(m => {
    const port = portByNo(m.stageNo);
    if (m.name && port) {
      drawIslandBlob(m.x, m.y, m.r + 2, m.stageNo * 31 + 7,
        sailChartCssColor(port.sandColor), sailChartCssColor(port.landColor));
      // 島名ラベルは重なり回避の配置で後から描く (2026/12/10)
    } else {
      drawIslandBlob(m.x, m.y, m.r + 2, m.stageNo * 31 + 7, '#3a3f4a', '#22262e');
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('？', m.x, m.y + 1);
    }
  });
  // お宝の気配 (！マーク)
  sailChartMarkers.filter(m => m.kind === 'treasure').forEach(m => {
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.fillStyle = '#f39c2c';
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('！', m.x, m.y + 1);
  });
  // 羅針盤 (右下)
  {
    const cx = cssW - 30, cy = cssH - 30, rr = 17;
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(243,229,195,0.92)';
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const len = i % 2 === 0 ? rr - 2 : rr - 7;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
      ctx.strokeStyle = i === 0 ? '#c0392b' : ink;
      ctx.lineWidth = i % 2 === 0 ? 1.6 : 1;
      ctx.stroke();
    }
    ctx.fillStyle = '#c0392b';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('北', cx, cy - rr - 7);
  }
  // 拠点の島
  sailChartMarkers.filter(m => m.kind === 'home').forEach(m => {
    ctx.font = '15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚓', m.x, m.y);
  });
  // 巨大生物の気配
  sailChartMarkers.filter(m => m.kind === 'giant').forEach(m => {
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r + 2.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(31,127,193,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🐋', m.x, m.y + 1);
  });
  // 渦潮ブースト (渦巻きの印)
  sailChartMarkers.filter(m => m.kind === 'whirlpool').forEach(m => {
    ctx.strokeStyle = '#1f7fc1';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, Math.PI * 0.2, Math.PI * 1.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r * 0.55, Math.PI * 1.1, Math.PI * 2.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(m.x, m.y, 1.6, 0, Math.PI * 2);
    ctx.fillStyle = '#1f7fc1';
    ctx.fill();
  });
  // 2026/12/09 追加(ボスラッシュ20連戦): 謎のゲート(金色の輪)
  sailChartMarkers.filter(m => m.kind === 'bossRush').forEach(m => {
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.strokeStyle = '#d9a441';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(m.x, m.y, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe9a8';
    ctx.fill();
  });
  // 2026/12/10 追加(無限の島): 霧の島(青い島+霧の輪)
  sailChartMarkers.filter(m => m.kind === 'infinite').forEach(m => {
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(47,90,130,0.55)';
    ctx.fill();
    ctx.strokeStyle = '#7fc4e8';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(m.x, m.y, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#dff4ff';
    ctx.fill();
  });
  // ゲート
  sailChartMarkers.filter(m => m.kind === 'gate').forEach(m => {
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    if (m.open) {
      ctx.fillStyle = 'rgba(87,216,255,0.35)';
      ctx.fill();
      ctx.strokeStyle = '#1f7fc1';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r - 3.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#57d8ff';
      ctx.lineWidth = 2;
      ctx.stroke();
      // 行き先の向き (東の海域へは右、西へは左)
      const dir = m.toAreaId > m.areaId ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(m.x + dir * 4.5, m.y);
      ctx.lineTo(m.x - dir * 3, m.y - 3.5);
      ctx.lineTo(m.x - dir * 3, m.y + 3.5);
      ctx.closePath();
      ctx.fillStyle = '#1f7fc1';
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(154,160,168,0.4)';
      ctx.fill();
      ctx.strokeStyle = '#6b7078';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔒', m.x, m.y + 1);
    }
    // 行き先ラベルは重なり回避の配置で後から描く (2026/12/10)
  });
  // 未開海域の開き方 (パネルの下部。マーカーと重ならない位置)
  panels.forEach(panel => {
    const area = sailAreaById(panel.areaId);
    if (sailIsAreaRevealed(area.id)) return;
    const rect = sailChartMapRect(panel);
    ctx.font = 'bold 12px "M PLUS Rounded 1c", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    // 2026/12/10 変更(段階開示): 解放済みでも入っていない海域は入ると開く
    const text = sailIsAreaOpen(area) ? 'この海に入ると開く' : `ステージ${area.unlockStageNo}を解放すると開く`;
    ctx.strokeText(text, rect.x + rect.w / 2, rect.y + rect.h - 12);
    ctx.fillStyle = ink;
    ctx.fillText(text, rect.x + rect.w / 2, rect.y + rect.h - 12);
  });
  // 行き先の目印 (金色の輪)
  if (sailChartTarget) {
    const t = sailChartTarget;
    const m = sailChartMarkers.find(mm =>
      (t.kind === 'gate' && mm.kind === 'gate' && mm.areaId === t.areaId && mm.toAreaId === t.toAreaId)
      || (t.kind === 'port' && t.stageNo === 0 && mm.kind === 'home')
      || (t.kind === 'port' && t.stageNo !== 0 && mm.kind === 'port' && mm.stageNo === t.stageNo));
    if (m) {
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r + 5, 0, Math.PI * 2);
      ctx.strokeStyle = '#e8a020';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
  // 自船
  sailChartMarkers.filter(m => m.kind === 'ship').forEach(m => {
    ctx.beginPath();
    ctx.moveTo(m.x, m.y);
    ctx.lineTo(m.x + Math.sin(sailHeading) * 13, m.y + Math.cos(sailHeading) * 13);
    ctx.strokeStyle = '#e8542a';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.font = '17px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⛵', m.x, m.y);
  });
  // 北の向き (右下の隅。海域名と重ならない位置)
  ctx.fillStyle = ink;
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('北 ↑', cssW - 12, cssH - 14);
  // ラベル (2026/12/10 追加・実機指摘): 重なり回避で決めた位置に描く。
  // ずれたラベルはマーカーから引き出し線を引く
  sailChartLabelPlacements.forEach(p => {
    if (!p.leader) return;
    const ex = Math.max(p.x, Math.min(p.x + p.w, p.markerX));
    const ey = Math.max(p.y, Math.min(p.y + p.h, p.markerY));
    const dx = ex - p.markerX, dy = ey - p.markerY;
    const d = Math.hypot(dx, dy) || 1;
    const sx = p.markerX + (dx / d) * (p.markerR + 2);
    const sy = p.markerY + (dy / d) * (p.markerR + 2);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.strokeStyle = 'rgba(58,42,32,0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  });
  sailChartLabelPlacements.forEach(p => {
    ctx.font = `bold ${p.fontPx}px "M PLUS Rounded 1c", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.fillStyle = ink;
    if (p.lines && p.lines.length > 1) {
      const lineH = Math.ceil(p.fontPx * 1.2);
      p.lines.forEach((line, i) => {
        const y = p.cy + (i - (p.lines!.length - 1) / 2) * lineH;
        ctx.strokeText(line, p.cx, y);
        ctx.fillText(line, p.cx, y);
      });
    } else {
      ctx.strokeText(p.text, p.cx, p.cy);
      ctx.fillText(p.text, p.cx, p.cy);
    }
  });
  // めくる演出 (2026/12/10 追加・段階開示): 前回の表示以降に開けた海域は、
  // 霧の覆いが右へ剥がれていく形で開く (openSeaChart が進み具合を進める)
  if (sailChartAnimAreas.size && sailChartAnimT < 1) {
    panels.forEach(panel => {
      if (!sailChartAnimAreas.has(panel.areaId)) return;
      const rect = sailChartMapRect(panel);
      const peelX = rect.x + rect.w * sailChartAnimT;
      ctx.save();
      ctx.beginPath();
      ctx.rect(rect.x, rect.y, rect.w, rect.h);
      ctx.clip();
      ctx.fillStyle = 'rgba(96,106,128,0.72)';
      ctx.fillRect(peelX, rect.y, rect.x + rect.w - peelX, rect.h);
      ctx.strokeStyle = 'rgba(58,42,32,0.3)';
      ctx.lineWidth = 1;
      for (let hx = peelX - rect.h; hx < rect.x + rect.w; hx += 12) {
        ctx.beginPath(); ctx.moveTo(hx, rect.y + rect.h); ctx.lineTo(hx + rect.h, rect.y); ctx.stroke();
      }
      // 剥がれる境目はぼかして光が広がる縁にする (2026/12/18)
      const glow = ctx.createLinearGradient(peelX - 36, 0, peelX + 10, 0);
      glow.addColorStop(0, 'rgba(255,244,200,0)');
      glow.addColorStop(0.75, 'rgba(255,244,200,0.55)');
      glow.addColorStop(1, 'rgba(243,229,195,0.95)');
      ctx.fillStyle = glow;
      ctx.fillRect(peelX - 36, rect.y, 46, rect.h);
      ctx.fillStyle = 'rgba(58,42,32,0.35)';
      ctx.fillRect(peelX + 2, rect.y, 2, rect.h);
      ctx.restore();
    });
  }
  sailUpdateChartFooter();
}

(window as any).getSailChartLabelPlacements = () => sailChartLabelPlacements.map(p => ({ ...p }));
// 確認用フック (敵船の表示名・巨大生物の位置・甲羅の島の歩行状態)
(window as any).getSailEnemyShipLabels = () => sailEnemyShips.map(s => ({
  areaId: s.def.areaId, big: !!s.def.big, name: sailEnemyShipDisplayName(s.def),
  x: s.x, z: s.z, mode: s.mode,
}));
(window as any).getSailGiantStates = () => sailGiants.map(g => ({
  kind: g.def.kind, areaId: g.def.areaId, x: g.x, z: g.z, heading: g.heading,
}));
(window as any).getSailTurtleWalkState = () => ({
  active: sailTurtleWalkActive, lx: sailTurtleWalkLocal.lx, lz: sailTurtleWalkLocal.lz,
  y: sailTurtleWalkY, camYaw: sailTurtleWalkCamYaw,
});

function sailUpdateChartFooter(): void {
  // ページ表示 (2026/12/13): 海域名と前へ・次への有効状態
  const pageLabel = document.getElementById('sea-chart-page-label');
  if (pageLabel) {
    const revealed = sailIsAreaRevealed(sailChartPageAreaId);
    pageLabel.textContent = revealed
      ? `${sailAreaById(sailChartPageAreaId).name}（${sailChartPageAreaId} / ${SAIL_AREAS.length}）`
      : `？（${sailChartPageAreaId} / ${SAIL_AREAS.length}）`;
  }
  const prevBtn = document.getElementById('btn-sea-chart-prev') as HTMLButtonElement | null;
  const nextBtn = document.getElementById('btn-sea-chart-next') as HTMLButtonElement | null;
  if (prevBtn) prevBtn.disabled = sailChartPageAreaId <= 1;
  if (nextBtn) nextBtn.disabled = sailChartPageAreaId >= SAIL_AREAS.length;
  const label = document.getElementById('sea-chart-target-label');
  const clearBtn = document.getElementById('btn-sea-chart-clear') as HTMLButtonElement | null;
  const fastBtn = document.getElementById('btn-sea-chart-fasttravel') as HTMLButtonElement | null;
  const target = sailChartTarget;
  // 直接移動できるのは発見済みの港だけ (未発見の島は矢印の案内のみ)
  const canFast = !!target && target.kind === 'port' && sailFastTravelEligible(target.stageNo);
  if (label) {
    if (!target) {
      label.textContent = '島をタップ：行き先／クリア済みはワープ';
    } else if (target.kind === 'port' && !canFast) {
      label.textContent = `行き先：${target.name}（船で行こう）`;
    } else if (canFast && sailIsAtPort(target.stageNo)) {
      label.textContent = `行き先：${target.name}（この港だよ）`;
    } else {
      label.textContent = `行き先：${target.name}`;
    }
  }
  if (clearBtn) clearBtn.style.display = target ? '' : 'none';
  if (fastBtn) {
    fastBtn.style.display = canFast ? '' : 'none';
    fastBtn.disabled = canFast && sailIsAtPort(target!.stageNo);
  }
}

/**
 * 海図めくり演出の経過を1フレーム進める(純関数)。
 * 2026/12/16 修正(モーション点検ループ36): rAFはタブ非表示中は
 * 回らないため、復帰した最初のフレームでは document.hidden が
 * 既に false で、非表示だった時間ぶん全部が経過に加算され、
 * めくる演出(0.8秒)が一気に終わっていた。1フレームの進みを
 * サルベージ・解放演出と同じ上限50msに抑える(演出長・見た目は不変)。
 */
function sailChartRevealElapsedMs(prevMs: number, deltaMs: number, held: boolean): number {
  const prev = Number.isFinite(prevMs) ? Math.max(0, prevMs) : 0;
  if (held || !Number.isFinite(deltaMs)) return prev;
  return prev + Math.min(50, Math.max(0, deltaMs));
}

function openSeaChart(): void {
  if (!isSailingFeatureOn()) return;
  // 2026/12/26追加(周CJ): 遷移の暗転中・敵船戦の演出/戦闘中・お宝
  // 引き上げ中は開かない。暗転は pointer-events:none のため航行HUDが
  // 押せ、海図が遷移先・戦闘画面の上に残ってしまっていた。
  if (sailTransitioning || seaBattlePending || seaBattleActive || sailSalvageOpen) return;
  if (sailFishCatchModalOpen()) return; // 釣果表示中も重ねない (周BWの横展開)
  if (!isSailingUnlocked()) {
    if (typeof showToast === 'function') showToast('船移動は ステージ1をクリアすると 解放されるよ');
    return;
  }
  sailChartOpen = true;
  // 2026/12/13 変更: いまいる海域のページから開く
  sailChartPageAreaId = sailChartShipState().areaId;
  // 2026/12/08 追加(音): 海図を開く紙の音 (効果音ラボ「紙を広げる」)
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.page === 'function') (window as any).SFX.page();
  // 開いている上陸確認が海図に重ならないよう閉じる (閉じた後は海図を閉じた時点で再度尋ねる)
  sailCloseDialogs();
  // 2026/12/10 追加(お宝地図): 海図を開く前に、条件を満たし済みの地図を付与する
  sailCheckTreasureMapGrants();
  sailPromptTarget = null;
  openModal('sea-chart-modal');
  // めくる演出 (2026/12/10 追加・段階開示): 前回の表示以降に開けた海域があれば、
  // 霧の覆いが剥がれるアニメーション (約0.8秒) で開く
  sailMarkAreaRevealed(sailChartShipState().areaId);
  const newlyRevealed = new Set([...sailRevealedAreas].filter(id => !sailChartShownRevealed.has(id)));
  if (newlyRevealed.size && typeof window.requestAnimationFrame === 'function' && !(typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    sailChartAnimAreas = newlyRevealed;
    sailChartAnimT = 0;
    sailDrawSeaChart();
    // 2026/12/16 修正(モーション点検ループ13・横展開): めくる演出の
    // 経過は縦持ち中は進めない(実時間基準だと裏で終わっていた)。
    let chartElapsedMs = 0;
    let chartLastAt = performance.now();
    const step = () => {
      if (!sailChartOpen) return;
      const nowAt = performance.now();
      // ループ28: タブ非表示を挟むと経過が跳んでめくる演出が終わっていた
      // ループ36: 復帰フレームでは hidden が解けているため、上限50msでも抑える
      chartElapsedMs = sailChartRevealElapsedMs(chartElapsedMs, nowAt - chartLastAt,
        !!(window as any).portraitOrientationBlocked
        || (typeof document !== 'undefined' && document.hidden));
      chartLastAt = nowAt;
      const t = Math.min(1, chartElapsedMs / 260);
      sailChartAnimT = 1 - (1 - t) * (1 - t);
      sailDrawSeaChart();
      if (t < 1) {
        window.requestAnimationFrame(step);
      } else {
        sailChartAnimAreas = new Set();
        sailChartAnimT = 1;
        sailChartShownRevealed = new Set(sailRevealedAreas);
        sailDrawSeaChart();
      }
    };
    window.requestAnimationFrame(step);
  } else {
    sailChartShownRevealed = new Set(sailRevealedAreas);
    sailDrawSeaChart();
  }
  const closeBtn = document.getElementById('btn-sea-chart-close') as HTMLButtonElement | null;
  if (closeBtn) closeBtn.focus();
}

function closeSeaChart(): void {
  sailChartOpen = false;
  // 演出の途中で閉じたら開けた扱いのまま次回は演出なしで出す
  sailChartAnimAreas = new Set();
  sailChartAnimT = 1;
  sailChartShownRevealed = new Set(sailRevealedAreas);
  closeModal('sea-chart-modal');
}

function sailChartCanvasTap(clientX: number, clientY: number): void {
  // 2026/12/26追加(周CJ): 直接移動の確認表示中は裏の海図を操作しない
  // (行き先だけ書き換わって確認文と食い違っていた)
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return;
  const canvas = document.getElementById('sea-chart-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  let best: SailChartMarker | null = null;
  let bestDist = Infinity;
  sailChartMarkers.forEach(m => {
    if (m.kind === 'ship') return;
    const d = Math.hypot(x - m.x, y - m.y);
    if (d <= Math.max(m.r + 8, 20) && d < bestDist) { bestDist = d; best = m; }
  });
  if (!best) return;
  const target = sailChartTargetFromMarker(best);
  if (!target) return;
  // 2026/12/13 変更(ユーザー要望): クリア済みの島をタップしたら
  // そのままワープの確認を出す (行き先の目印+ボタンはゲート等に残す)
  if (target.kind === 'port' && sailFastTravelEligible(target.stageNo)
    && !sailIsAtPort(target.stageNo)) {
    sailChartTarget = target;
    if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
    sailFastTravelToPort(target.stageNo);
    return;
  }
  const same = sailChartTarget
    && sailChartTarget.kind === target.kind
    && sailChartTarget.stageNo === target.stageNo
    && sailChartTarget.toAreaId === target.toAreaId
    && sailChartTarget.areaId === target.areaId;
  sailChartTarget = same ? null : target;
  if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
  if (typeof showToast === 'function') {
    showToast(sailChartTarget ? `行き先：${sailChartTarget.name}` : '行き先を消したよ');
  }
  sailDrawSeaChart();
}

/* ---------------------------------------------------------
   公開API
--------------------------------------------------------- */
function isSailingActive(): boolean { return sailingActive; }

function getSailCurrentAreaId(): number { return sailCurrentAreaId; }

function getSailSeaFishState(): string { return seaFishState; }

/** E2E・デバッグ用: 海のレイアウトと現在地を返す */
function getSailLayout(): any {
  return {
    areas: SAIL_AREAS,
    ports: SAIL_PORTS,
    gates: SAIL_GATES,
    whirlpools: SAIL_WHIRLPOOLS,
    channels: SAIL_CHANNELS,
    fishSpots: SAIL_FISH_SPOTS,
    driftSpots: SAIL_DRIFT_SPOTS,
    currentAreaId: sailCurrentAreaId,
  };
}

(window as any).isSailingActive = isSailingActive;
(window as any).updateSailing = updateSailing;
(window as any).sailNotePortraitFrozenMs = sailNotePortraitFrozenMs;
(window as any).startSailing = startSailing;
(window as any).endSailingMode = endSailingMode;
(window as any).sailReturnToPort = sailReturnToPort;
(window as any).isSailingUnlocked = isSailingUnlocked;
(window as any).hasSailDepartedOnce = hasSailDepartedOnce;
(window as any).isSailDiscoveryBlocked = isSailDiscoveryBlocked;
(window as any).sailIsPortLandable = sailIsPortLandable;
(window as any).sailLockedPortReason = sailLockedPortReason;
(window as any).isSailPortVisited = isSailPortVisited;
(window as any).markSailPortVisited = markSailPortVisited;
(window as any).refreshSailDepartButton = refreshSailDepartButton;
(window as any).getSailingSaveState = getSailingSaveState;
// 2026/12/10 追加(段階開示): 開けた海域の確認用 (検証スクリプトが使う)
(window as any).getSailRevealedAreas = () => Array.from(sailRevealedAreas).sort((a, b) => a - b);
(window as any).restoreSailingSaveState = restoreSailingSaveState;
(window as any).getSailCurrentAreaId = getSailCurrentAreaId;
// 2026/12/07 追加(ロード画面の見直し): 海戦ローディングの行き先表示用。
(window as any).getSailAreaName = (areaId: number): string => sailAreaById(areaId).name;
(window as any).getSailSeaFishState = getSailSeaFishState;
(window as any).getSailLayout = getSailLayout;
(window as any).sailIsAreaOpen = sailIsAreaOpen;
(window as any).sailIsStage11Visible = sailIsStage11Visible;
// 海上戦闘のフック (2026/12/06): 戦闘側から結果を受け取る
(window as any).onSeaBattleVictory = onSeaBattleVictory;
(window as any).onSeaBattleFlee = onSeaBattleFlee;
(window as any).onSeaBattleWipe = onSeaBattleWipe;
(window as any).onSeaBattleRetire = onSeaBattleRetire;
(window as any).onSeaBattleEnd = onSeaBattleEnd;
/** E2E・デバッグ用: 敵船の状態一覧 */
(window as any).getSailEnemyShips = () => sailEnemyShips.map(s => ({
  areaId: s.def.areaId, mode: s.mode, x: s.x, z: s.z, partyIdx: s.partyIdx.slice(), big: !!s.def.big,
}));
/** E2E・デバッグ用: 大きな強敵船の気配の状態 */
(window as any).getSailBigPresence = () => ({
  presence: sailBigPresence, present: sailBigPresent, lineShown: sailBigLineShown,
  lineVisible: (() => { const el = document.getElementById('sailing-hero-line'); return !!el && el.classList.contains('sailing-hero-line-visible'); })(),
  veilOpacity: sailVeilOpacityShown,
});
/** E2E・デバッグ用: 海上戦闘中かどうか */
(window as any).isSeaBattleActive = () => seaBattleActive;
/** E2E・デバッグ用: 航行カメラのズーム (現在の倍率と目標) */
(window as any).getSailCameraZoom = () => ({ current: sailCamZoom, target: sailCamZoomTarget, pinch: sailPinchActive });
// 2026/12/07 追加: 海図と海域解放のお知らせ
(window as any).openSeaChart = openSeaChart;
(window as any).closeSeaChart = closeSeaChart;
(window as any).sailOnStageUnlocked = sailOnStageUnlocked;
/** E2E・デバッグ用: 海図マーカー一覧 (描画とタップ判定の土台)。中身を書き換えられないよう複製を返す */
(window as any).getSailChartMarkers = (): SailChartMarker[] => sailChartMarkers.map(m => ({ ...m }));
(window as any).getSailChartTarget = (): SailChartTarget | null => sailChartTarget;
(window as any).getSailChartPageAreaId = (): number => sailChartPageAreaId;
(window as any).getSailNextObjectiveStageNo = (): number | null => sailNextObjectiveStageNo(
  SAIL_PORT_NOS,
  sailIsStageUnlocked,
  stageNo => typeof isStageCleared === 'function' && isStageCleared(stageNo)
);
/** E2E・デバッグ用: 船の停泊港と直接移動 (2026/12/07 追加) */
(window as any).getSailShipDockStageNo = (): number => sailShipDockStageNo;
(window as any).sailFastTravelToPort = sailFastTravelToPort;
(window as any).getSailBoatState = (): any => {
  const boat = sailBoat();
  return {
    active: sailingActive,
    areaId: sailCurrentAreaId,
    x: boat ? boat.position.x : null,
    z: boat ? boat.position.z : null,
    dockStageNo: sailShipDockStageNo,
    transitioning: sailTransitioning,
    speed: sailSpeed,
    dashing: sailShipDashingNow,
    boostFx: sailBoostFx,
  };
};
(window as any).getSailHudGuidance = (): { text: string; arrived: boolean } => {
  const boat = sailBoat();
  const objectiveStageNo = sailNextObjectiveStageNo(
    SAIL_PORT_NOS,
    sailIsStageUnlocked,
    stageNo => typeof isStageCleared === 'function' && isStageCleared(stageNo)
  );
  return sailHudGuidance(
    boat ? boat.position.x : 0, boat ? boat.position.z : 0,
    sailCamYaw, sailCurrentAreaId, sailChartTarget,
    SAIL_PORTS, SAIL_GATES,
    areaId => sailIsAreaOpen(sailAreaById(areaId)),
    isSailPortVisited, sailIsStage11Visible(), SAIL_HOME_DOCK,
    sailIsAreaRevealed,
    sailObjectiveTarget(objectiveStageNo, SAIL_PORTS, isSailPortVisited),
    sailIslandObjectiveLabel()
  );
};

// 「港にもどる」ボタン (航行中の非常手段。詰み防止のため常時出しておく)
const btnSailReturnEl = document.getElementById('btn-sail-return');
if (btnSailReturnEl) {
  btnSailReturnEl.addEventListener('click', () => {
    if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
    sailReturnToPort();
  });
}

// 上陸などの案内ボタン (2026/12/10 追加): 近づいたときだけ出て、押すと確認が開く
const btnSailActionEl = document.getElementById('btn-sail-action');
if (btnSailActionEl) {
  btnSailActionEl.addEventListener('click', e => {
    e.stopPropagation();
    if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
    sailOpenPromptFromButton();
  });
}

// 2026/12/07 追加: 海図ボタン (航行HUDと島のメニュー) と海域解放のお知らせの配線
const btnSailChartEl = document.getElementById('btn-sail-chart');
if (btnSailChartEl) {
  btnSailChartEl.addEventListener('click', e => {
    e.stopPropagation();
    openSeaChart();
  });
}
const btnOpenSeaChartEl = document.getElementById('btn-open-sea-chart');
if (btnOpenSeaChartEl) {
  btnOpenSeaChartEl.addEventListener('click', e => {
    e.stopPropagation();
    openSeaChart();
  });
}
const seaChartCanvasEl = document.getElementById('sea-chart-canvas');
if (seaChartCanvasEl) {
  seaChartCanvasEl.addEventListener('click', e => {
    e.stopPropagation();
    sailChartCanvasTap((e as MouseEvent).clientX, (e as MouseEvent).clientY);
  });
}
const seaChartModalEl = document.getElementById('sea-chart-modal');
if (seaChartModalEl) {
  seaChartModalEl.addEventListener('click', e => {
    if (e.target === seaChartModalEl) closeSeaChart();
  });
}
const btnSeaChartCloseEl = document.getElementById('btn-sea-chart-close');
if (btnSeaChartCloseEl) {
  btnSeaChartCloseEl.addEventListener('click', e => {
    e.stopPropagation();
    closeSeaChart();
  });
}
const btnSeaChartClearEl = document.getElementById('btn-sea-chart-clear');
if (btnSeaChartClearEl) {
  btnSeaChartClearEl.addEventListener('click', e => {
    e.stopPropagation();
    sailChartTarget = null;
    sailDrawSeaChart();
  });
}
// 2026/12/07 追加: 海図から発見済みの港へ直接移動するボタン
const btnSeaChartFastTravelEl = document.getElementById('btn-sea-chart-fasttravel');
if (btnSeaChartFastTravelEl) {
  btnSeaChartFastTravelEl.addEventListener('click', e => {
    e.stopPropagation();
    if (sailChartTarget && sailChartTarget.kind === 'port') {
      sailFastTravelToPort(sailChartTarget.stageNo);
    }
  });
}
// 2026/12/13 追加: 海図のページめくり (前へ・次へ)
const btnSeaChartPrevEl = document.getElementById('btn-sea-chart-prev');
if (btnSeaChartPrevEl) {
  btnSeaChartPrevEl.addEventListener('click', e => {
    e.stopPropagation();
    if (sailChartPageAreaId > 1) {
      sailChartPageAreaId--;
      if (typeof SFX !== 'undefined' && typeof (SFX as any).page === 'function') (SFX as any).page();
      sailDrawSeaChart();
    }
  });
}
const btnSeaChartNextEl = document.getElementById('btn-sea-chart-next');
if (btnSeaChartNextEl) {
  btnSeaChartNextEl.addEventListener('click', e => {
    e.stopPropagation();
    if (sailChartPageAreaId < SAIL_AREAS.length) {
      sailChartPageAreaId++;
      if (typeof SFX !== 'undefined' && typeof (SFX as any).page === 'function') (SFX as any).page();
      sailDrawSeaChart();
    }
  });
}
const btnSeaNoticeCloseEl = document.getElementById('btn-sea-area-notice-close');
if (btnSeaNoticeCloseEl) {
  btnSeaNoticeCloseEl.addEventListener('click', e => {
    e.stopPropagation();
    sailCloseAreaOpenNotice();
  });
}
const btnSeaNoticeChartEl = document.getElementById('btn-sea-area-notice-chart');
if (btnSeaNoticeChartEl) {
  btnSeaNoticeChartEl.addEventListener('click', e => {
    e.stopPropagation();
    closeModal('sea-area-notice-modal');
    openSeaChart();
  });
}
const seaNoticeModalEl = document.getElementById('sea-area-notice-modal');
if (seaNoticeModalEl) {
  seaNoticeModalEl.addEventListener('click', e => {
    if (e.target === seaNoticeModalEl) sailCloseAreaOpenNotice();
  });
}
const btnStageRevealCloseEl = document.getElementById('btn-stage-unlock-reveal-close');
if (btnStageRevealCloseEl) {
  btnStageRevealCloseEl.addEventListener('click', e => {
    e.stopPropagation();
    sailCloseStageUnlockReveal();
  });
}
const stageRevealCanvasEl = document.getElementById('stage-unlock-reveal-canvas');
if (stageRevealCanvasEl) {
  stageRevealCanvasEl.addEventListener('click', e => {
    e.stopPropagation();
    sailCloseStageUnlockReveal();
  });
}
const stageRevealModalEl = document.getElementById('stage-unlock-reveal-modal');
if (stageRevealModalEl) {
  stageRevealModalEl.addEventListener('click', e => {
    if (e.target === stageRevealModalEl) sailCloseStageUnlockReveal();
  });
}
window.addEventListener('resize', () => {
  if (sailChartOpen) sailDrawSeaChart();
});

// 航行カメラのズーム入力 (2026/12/09 追加): マウススクロールと2本指ピンチ。
// 航行中だけ受け付け、それ以外の画面ではページのスクロール等を邪魔しない。
window.addEventListener('wheel', (e: WheelEvent) => {
  if (!sailCanZoomInput()) return;
  const t = e.target as HTMLElement | null;
  // 2026/12/26修正(周DP): 除外が古い .modal のままで実在する
  // .modal-overlay に当たらず、モーダル上のホイールで航行カメラが
  // ズームしスクロールも奪っていた。実在する画面へそろえる。
  if (t && t.closest && t.closest(
    'input, textarea, select, .modal-overlay, .pvp-overlay, .confirm-panel'
    + ', #dex-new-registration, #market-stall-modal, #village-shop-modal'
    + ', .fridge-practice-overlay, #nutrition-trial-overlay, #battle-menu-panel'
    + ', #sail-salvage-overlay, #ending-overlay, #feast-photo-overlay',
  )) return;
  e.preventDefault();
  sailCamZoomTarget = sailZoomTargetForWheel(sailCamZoomTarget, e.deltaY, e.deltaMode);
}, { passive: false });

function sailPinchDistance(touches: TouchList): number {
  if (touches.length < 2) return 0;
  const a = touches[0]!, b = touches[1]!;
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}
window.addEventListener('touchstart', (e: TouchEvent) => {
  if (!sailCanZoomInput() || e.touches.length !== 2) return;
  sailPinchActive = true;
  sailPinchStartDist = sailPinchDistance(e.touches);
  sailPinchStartTarget = sailCamZoomTarget;
  // ピンチ開始時点で操船の平滑化入力を畳み、指の動きで船が曲がらないようにする
  sailInputVecX = 0;
  sailInputVecZ = 0;
}, { passive: true });
window.addEventListener('touchmove', (e: TouchEvent) => {
  if (!sailPinchActive) return;
  if (!sailCanZoomInput() || e.touches.length !== 2) { sailPinchActive = false; return; }
  e.preventDefault();
  sailCamZoomTarget = sailZoomTargetForPinch(sailPinchStartTarget, sailPinchStartDist, sailPinchDistance(e.touches));
}, { passive: false });
const sailPinchEnd = (e: TouchEvent): void => {
  if (e.touches.length < 2) sailPinchActive = false;
};
window.addEventListener('touchend', sailPinchEnd, { passive: true });
window.addEventListener('touchcancel', sailPinchEnd, { passive: true });
document.addEventListener('keydown', e => {
  if (!sailChartOpen) return;
  // 2026/12/26追加(周CJ): 確認ダイアログ表示中はそちらのキャンセルを
  // 先に効かせる (capture で海図だけ閉じると確認が海図なしで残る)
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return;
  if (e.key === 'Escape' || e.key === 'x' || e.key === 'X') {
    e.preventDefault();
    e.stopPropagation();
    closeSeaChart();
  }
}, true);

// 釣りのリング表示をタップしても「あわせ」になるように (スマホ対策)。
// 島の釣り側のリスナーは島の fishingState を見るので、海上釣りではこちらが受ける。
const fishingRingBoxEl = document.getElementById('fishing-ring-box');
if (fishingRingBoxEl) {
  fishingRingBoxEl.addEventListener('click', () => {
    if (seaFishState !== 'bite') return;
    try {
      if (typeof fishingRingCtrl !== 'undefined' && fishingRingCtrl) fishingRingCtrl.press();
    } catch (e) { /* リングが無い環境では何もしない */ }
  });
}
