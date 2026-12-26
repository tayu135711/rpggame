/* =========================================================
   hidden-rooms.ts — 隠し部屋 (2026/12/03 追加 dm: 第16弾)
   ひび割れた壁の後ろにある小さな部屋。ステージごとに1部屋。
   部屋の種類は5種（宝箱／レア敵／回復／ミミック／クイズ）、
   壊す条件は3種（そのまま壊せる／スイッチ2つを押すと開く／番人の敵を倒してから壊せる）。
   前例はステージ2の1階にある「グリッドの外の小さな部屋（金の宝箱＋たいまつ）」で、
   隠し部屋はあの部屋を「ひび割れた壁＋Zで壊す」にしたもの。
   場所はグリッドの外（Plan A）。床は cols*CELL+2 で敷かれているので外側のセルが
   少しはみ出すが、ステージ2の部屋と同じで実機で問題は出ていない。部屋の床は
   念のため床パッチも敷く。
   壊すのは既存の「近づいてZ/Enter」パターン（宝箱・泉・仲良し2人組と同じ）。
   攻撃の見た目は playBlockyHeroClip(model, 'attack-melee-right')＋崩れるかけらでごまかす。
   壊した状態は brokenCrackedWalls（セーブ項目・任意）に保存し、再訪で復活しない。
   ミニマップは壊したあとも壁を表示したまま（スイッチの壁と同じ今の仕様）。
   ステージ12の部屋4〜6はここでは作らない（バグ修正の弾でやる）。
   壁から出る敵を板チョコにする変更もここではやらない（バグ修正の弾でやる）。
   2026/12/13 追加: spawnHiddenRoomCustom（追加の隠し扉）。ステージ12・部屋6の
   回復スポットの行き止まりの蓋壁を置き換え、既存の壁で囲まれた向こう側を
   金の宝箱（★4上限）の隠し部屋にする（実機指摘「見えない扉みたいにしてもいいかも」）。
--------------------------------------------------------- */

type HiddenRoomKind = 'chest' | 'rare' | 'heal' | 'mimic' | 'quiz';
type HiddenRoomCondition = 'direct' | 'switch' | 'defeat';
type HiddenRoomDir = 'N' | 'S' | 'E' | 'W';

/** 隠し部屋があるステージ。イベントは101・102・104だけ（103は市場で迷路ではないため無し） */
const HIDDEN_ROOM_STAGES: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 101, 102, 104];

/** ステージごとの部屋の種類（決定的。数えると宝箱3・レア5・回復4・ミミック3・クイズ4）
 *  2026/12/04 変更: 102は通常迷路のミミックが世界観から浮くため、倉庫の専用敵が出る
 *  「レア」の部屋に変えた（中身はそのステージの雑魚プール＋確定レアシール）。 */
const HIDDEN_ROOM_KIND_BY_STAGE: Record<number, HiddenRoomKind> = {
  1: 'heal', 2: 'rare', 3: 'mimic', 4: 'quiz', 5: 'chest',
  6: 'rare', 7: 'heal', 8: 'mimic', 9: 'quiz', 10: 'chest',
  11: 'rare', 12: 'heal', 13: 'mimic', 14: 'quiz', 15: 'chest',
  16: 'rare', 101: 'heal', 102: 'rare', 104: 'quiz',
};

/** ステージごとの壊す条件（決定的。そのまま7・スイッチ6・番人6） */
const HIDDEN_ROOM_CONDITION_BY_STAGE: Record<number, HiddenRoomCondition> = {
  1: 'direct', 2: 'switch', 3: 'defeat', 4: 'direct', 5: 'switch',
  6: 'defeat', 7: 'direct', 8: 'switch', 9: 'defeat', 10: 'direct',
  11: 'switch', 12: 'defeat', 13: 'direct', 14: 'switch', 15: 'defeat',
  16: 'direct', 101: 'switch', 102: 'defeat', 104: 'direct',
};

/** 部屋の大きさ（1辺）。グリッドの1マス(CELL=4)と同じ大きさにする */
const HIDDEN_ROOM_SIZE = 4;
/** 壁に近づいたとみなす距離（ヒント表示・Zで壊す範囲） */
const HIDDEN_ROOM_BREAK_RANGE = 2.2;
/** クイズの部屋：部屋の中心からこの距離に入るとクイズが開く */
const HIDDEN_ROOM_QUIZ_RANGE = 1.8;
/** スイッチ条件で押すボタンの数 */
const HIDDEN_ROOM_SWITCH_COUNT = 2;
/** ひび割れの色（ダークチョコ。壁ミミックのひび割れと同じ色） */
const HIDDEN_ROOM_CRACK_COLOR = 0x2a1408;
/** 崩れるかけらの色（壁の茶色） */
const HIDDEN_ROOM_DEBRIS_COLOR = 0x8a6d4b;
/** 崩れるかけらの数と寿命 */
const HIDDEN_ROOM_DEBRIS_COUNT = 8;
const HIDDEN_ROOM_DEBRIS_LIFE_MS = 1500; // 落ちて接地してから縮んで消えるまで
/** クイズの報酬（正解時。コインはステージ進行で増える） */
const HIDDEN_ROOM_QUIZ_COIN_BASE = 100;
const HIDDEN_ROOM_QUIZ_COIN_PER_STAGE = 10;

/**
 * 2026/12/14 追加(隠し家具): 隠し部屋が金箱でないステージの隠し報酬家具。
 * 14はクイズ正解の報酬(コイン＋野いちごの代わりに家具1品)、
 * 16はレア敵を倒した報酬。どちらも1回だけ付与する。
 * (13・15・17は隠し金箱の中身固定で付与する。maze-generate.ts 側)
 */
const HIDDEN_FURNITURE_BY_STAGE: Record<number, string> = {
  14: 'kakigorimachine',
  16: 'ameitotrolley',
};

/** 隠し家具を1個だけ付与する。既に持っていれば何もしない。付与したら家具名を返す */
function grantHiddenRoomFurniture(stageNo: number): string | null {
  const key = HIDDEN_FURNITURE_BY_STAGE[stageNo];
  if (!key) return null;
  const w = (typeof window !== 'undefined') ? (window as any) : null;
  if (!w || typeof w.grantDecorationItem !== 'function') return null;
  if (typeof w.getDecorationOwnedCount === 'function' && w.getDecorationOwnedCount(key) > 0) return null;
  if (!w.grantDecorationItem(key, 1)) return null;
  const def = (typeof w.getDecorationItemDef === 'function') ? w.getDecorationItemDef(key) : null;
  return def ? def.label : key;
}

/** 壊したひび割れた壁の記録。セーブ項目（任意・旧セーブ互換）。
 *  1つの部屋につき最大3つのエントリが入る:
 *  - roomId そのもの: 壁を壊した（スイッチで開いた場合もここに入る）
 *  - `${roomId}:cleared`: レア敵／ミミックの部屋の敵を倒した（再訪で再出現しない）
 *  - `${roomId}:quiz`: クイズの部屋の報酬をもらった
 *  openedChestIds / pressedSwitchIds と同じ考え方（clearStageObjects()では消えない）。 */
let brokenCrackedWalls: Set<string> = new Set<string>();

interface HiddenRoom {
  id: string;
  stageNo: number;
  floorIdx: number;
  kind: HiddenRoomKind;
  condition: HiddenRoomCondition;
  broken: boolean;
  /** ひび割れた壁の中心（迷路側から見た位置） */
  wallX: number;
  wallZ: number;
  /** 壁の向き。'x' = 壁がX方向に長い（南北の壁。部屋は北か南）／'z' = 壁がZ方向に長い（東西の壁。部屋は東か西） */
  axis: 'x' | 'z';
  /** 壁から見た部屋の方向 */
  dir: HiddenRoomDir;
  /** 部屋の中心 */
  roomX: number;
  roomZ: number;
  wallHandle: any | null;
  crackGroup: any | null;
  /** defeat条件の番人の敵（迷路側に立つ） */
  guardian: any | null;
  /** rare部屋の敵／mimic部屋の敵 */
  roomEnemy: any | null;
  switchGroupId: string | null;
  quizDone: boolean;
  /** クイズが開いている間は true（フィールドの更新を止める目印） */
  quizOpen: boolean;
  /** クイズを再び開けるのは、部屋から一度出てから（立ちっぱなしで何度も開かないように） */
  quizArmed: boolean;
  /** 102のKenney壁の見た目を隠し済みか */
  kenneyHidden: boolean;
  hintUntil: number;
}

let hiddenRooms: HiddenRoom[] = [];
let hiddenRoomInteractUntil = 0;
// 2026/12/26修正(周BY): 隠し壁もZ押しっぱなし判定だったため、会話・メニューを
// Z保持で閉じると新しい押下なしで壁が壊れていた。宝箱(周AW)と同じ押下エッジにし、
// 探索以外では main.ts がキー状態を同期する(syncHiddenRoomInteractKeyState)。
let hiddenRoomKeyWasDown = false;
function syncHiddenRoomInteractKeyState(down: boolean): void { hiddenRoomKeyWasDown = down; }
if (typeof window !== 'undefined') (window as any).syncHiddenRoomInteractKeyState = syncHiddenRoomInteractKeyState;
let hiddenRoomKenneyCheckUntil = 0;

interface HiddenRoomDebris {
  mesh: any;
  vx: number;
  vy: number;
  vz: number;
  lifeMs: number;
  grounded: boolean;
}
let hiddenRoomDebris: HiddenRoomDebris[] = [];

/**
 * 壁まわりの沈下消失(2026/12/16 追加・モーション点検ループ23)。
 * ひび割れ表示は壁が沈むのにその場で二値消失し、102のKenney壁の
 * 見た目も壊した瞬間に二値で消えていた。判定・記録は即時確定のまま、
 * 見た目だけ壁の沈下(0.45秒・2.65)と同じ形で沈めてから消す。
 * hideOnly=true はKenney壁用(共有素材のため破棄せず隠して高さを戻す)。
 */
const HIDDEN_ROOM_WALL_SINK_SEC = 0.45;
function hiddenRoomWallSinkY(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  return -2.65 * c * c * (3 - 2 * c);
}
interface HiddenRoomSinkExit { mesh: any; baseY: number; t: number; hideOnly: boolean }
let hiddenRoomSinkExits: HiddenRoomSinkExit[] = [];
function beginHiddenRoomSinkExit(mesh: any, hideOnly: boolean): void {
  if (!mesh || !mesh.position) return;
  if (hiddenRoomSinkExits.some((e) => e.mesh === mesh)) return;
  hiddenRoomSinkExits.push({ mesh, baseY: mesh.position.y, t: 0, hideOnly });
}
function updateHiddenRoomSinkExits(dt: number): void {
  if (!hiddenRoomSinkExits.length) return;
  const step = Math.max(0, Math.min(dt || 0, 0.1));
  hiddenRoomSinkExits = hiddenRoomSinkExits.filter((e) => {
    e.t += step / HIDDEN_ROOM_WALL_SINK_SEC;
    const p = Math.min(1, e.t);
    e.mesh.position.y = e.baseY + hiddenRoomWallSinkY(p);
    if (p < 1) return true;
    if (e.hideOnly) {
      e.mesh.visible = false;
      e.mesh.position.y = e.baseY;
    } else {
      if (typeof window !== 'undefined' && window.scene) window.scene.remove(e.mesh);
      if (typeof stageDecorations !== 'undefined') {
        stageDecorations = stageDecorations.filter((obj: any) => obj !== e.mesh);
      }
      if (typeof disposeStageGeometry === 'function') disposeStageGeometry(e.mesh);
    }
    return false;
  });
}

/** 部屋の種類を返す。表に無いステージは決定的なフォールバック（5種を回す） */
function getHiddenRoomKind(stageNo: number): HiddenRoomKind {
  const kind = HIDDEN_ROOM_KIND_BY_STAGE[stageNo];
  if (kind) return kind;
  const kinds: HiddenRoomKind[] = ['chest', 'rare', 'heal', 'mimic', 'quiz'];
  return kinds[((stageNo % 5) + 5) % 5]!;
}

/** 壊す条件を返す。表に無いステージは決定的なフォールバック（3種を回す） */
function getHiddenRoomCondition(stageNo: number): HiddenRoomCondition {
  const cond = HIDDEN_ROOM_CONDITION_BY_STAGE[stageNo];
  if (cond) return cond;
  const conds: HiddenRoomCondition[] = ['direct', 'switch', 'defeat'];
  return conds[((stageNo % 3) + 3) % 3]!;
}

/** 部屋のID（セーブ項目のキーにもなる。1ステージ1部屋なので階数だけ付ける） */
function hiddenRoomId(stageNo: number, floorIdx: number): string {
  return `hidden-${stageNo}-f${floorIdx}`;
}

/** セーブ項目にフラグがあるか（suffix が無ければ「壁を壊した」そのもの） */
function hasHiddenRoomFlag(roomId: string, suffix: '' | ':cleared' | ':quiz' = ''): boolean {
  return brokenCrackedWalls.has(roomId + suffix);
}

/** セーブ項目にフラグを立てる（セーブ自体は呼び出し側で行う） */
function markHiddenRoomFlag(roomId: string, suffix: '' | ':cleared' | ':quiz' = ''): void {
  brokenCrackedWalls.add(roomId + suffix);
}

/** 方向の反対側（壁から見た部屋の方向 ⇔ 壁から見た迷路の方向） */
function hiddenRoomOppositeDir(dir: HiddenRoomDir): HiddenRoomDir {
  if (dir === 'N') return 'S';
  if (dir === 'S') return 'N';
  if (dir === 'E') return 'W';
  return 'E';
}

/** 方向を単位ベクトルに変える（N = zが減る方向） */
function hiddenRoomDirVector(dir: HiddenRoomDir): { dx: number; dz: number } {
  if (dir === 'N') return { dx: 0, dz: -1 };
  if (dir === 'S') return { dx: 0, dz: 1 };
  if (dir === 'E') return { dx: 1, dz: 0 };
  return { dx: -1, dz: 0 };
}

/**
 * 位置で壁セグメントを1つ外す（メッシュ＋当たり判定）。
 * 既存の壁をひび割れた壁に置き換えるときに使う。
 * 点 (x,z) は壁の中心とは限らない（長い壁の途中の1マス分を置き換える場合がある）ので、
 * 当たり判定の矩形に点が含まれるかどうかで探す。
 * ミニマップは今の仕様どおり壁を表示したままにする（スイッチの壁と同じ）。
 * 見つからなければ false を返す（呼び出し側で部屋づくりをやめる）。
 */
function removeWallSegmentAt(x: number, z: number): boolean {
  const colliders = (typeof mazeWallColliders !== 'undefined') ? mazeWallColliders : [];
  const idx = colliders.findIndex((c: any) =>
    x >= c.minX - 0.01 && x <= c.maxX + 0.01 && z >= c.minZ - 0.01 && z <= c.maxZ + 0.01);
  if (idx < 0) return false;
  const c = colliders[idx]!;
  const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
  const meshes = (typeof mazeWallMeshes !== 'undefined') ? mazeWallMeshes : [];
  const mesh = meshes.find((m: any) =>
    m && m.position && Math.abs(m.position.x - cx) < 0.01 && Math.abs(m.position.z - cz) < 0.01);
  if (mesh) {
    if (typeof window !== 'undefined' && window.scene) window.scene.remove(mesh);
    if (typeof mazeWallMeshes !== 'undefined') mazeWallMeshes = mazeWallMeshes.filter((m: any) => m !== mesh);
    // 2026/12/16 修正(モーション点検ループ29): 外した壁のジオメトリが
    // 破棄されず残っていた。取り外し可能壁の片付けと同じくジオメトリ
    // だけ破棄し、共有の壁マテリアルには触らない。
    if (typeof mesh.traverse === 'function') {
      mesh.traverse((obj: any) => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
      });
    }
  }
  colliders.splice(idx, 1);
  return true;
}

/** ひび割れの見た目を作る。ジグザグの細い暗い箱を、壁の両面に付ける（壁ミミックと同じ作り方）。
 *  width は壁の長さ（既定は1マス=4）。短い壁では割れ目の間隔を壁の中に収まるよう縮める。 */
function buildHiddenRoomCracks(axis: 'x' | 'z', width: number = 4): any {
  const group = new THREE.Group();
  const crackMat = new THREE.MeshStandardMaterial({ color: HIDDEN_ROOM_CRACK_COLOR, flatShading: true, roughness: 1, transparent: true, opacity: 0 });
  const wallThick = (typeof window !== 'undefined' && typeof (window as any).WALL_THICKNESS === 'number')
    ? (window as any).WALL_THICKNESS : 0.5;
  const offScale = Math.min(1, Math.max(0.2, width / 4));
  // ジグザグに4本。中央の2本が長く、両端が短い（稲妻のような割れ目）
  const segs = [
    { off: -1.3 * offScale, y: 1.9, len: 0.55, tilt: 0.45 },
    { off: -0.45 * offScale, y: 1.45, len: 0.85, tilt: -0.5 },
    { off: 0.45 * offScale, y: 1.35, len: 0.85, tilt: 0.5 },
    { off: 1.3 * offScale, y: 1.85, len: 0.55, tilt: -0.45 },
  ];
  for (const side of [-1, 1]) {
    for (const s of segs) {
      const crack = new THREE.Mesh(new THREE.BoxGeometry(0.06, s.len, 0.09), crackMat);
      if (axis === 'x') {
        crack.position.set(s.off, s.y, side * (wallThick / 2 + 0.03));
        crack.rotation.z = s.tilt;
      } else {
        crack.position.set(side * (wallThick / 2 + 0.03), s.y, s.off);
        crack.rotation.x = s.tilt;
      }
      group.add(crack);
    }
  }
  group.userData.crackMat = crackMat;
  group.visible = false;
  return group;
}

/** 部屋の床パッチ。グリッドの外は床が1マス分しかはみ出していないので、部屋の分だけ敷き足す */
function buildHiddenRoomFloorPatch(roomX: number, roomZ: number): void {
  if (typeof window === 'undefined' || !window.scene) return;
  const floorMat = (typeof mazeFloorMat !== 'undefined') ? mazeFloorMat : null;
  if (!floorMat) return;
  const size = HIDDEN_ROOM_SIZE + 1;
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(size, size), floorMat);
  patch.rotation.x = -Math.PI / 2;
  patch.position.set(roomX, 0.02, roomZ);
  patch.receiveShadow = true;
  window.scene.add(patch);
  if (typeof stageDecorations !== 'undefined') stageDecorations.push(patch);
}

/** 壁を壊したときのかけらを飛ばす（崩れる演出。重力で落ちて600msほどで消える） */
function spawnHiddenRoomDebris(wallX: number, wallZ: number, axis: 'x' | 'z'): void {
  if (typeof window === 'undefined' || !window.scene) return;
  for (let i = 0; i < HIDDEN_ROOM_DEBRIS_COUNT; i++) {
    const s = 0.12 + Math.random() * 0.16;
    // 素材はかけらごとに作る(終了時に個別破棄しても他のかけらに響かない)
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(s, s, s),
      new THREE.MeshStandardMaterial({ color: HIDDEN_ROOM_DEBRIS_COLOR, flatShading: true, roughness: 1 }));
    const along = (Math.random() - 0.5) * 3.2;
    const out = (Math.random() - 0.5) * 1.2;
    mesh.position.set(
      axis === 'x' ? wallX + along : wallX + out,
      0.6 + Math.random() * 1.6,
      axis === 'x' ? wallZ + out : wallZ + along,
    );
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
    window.scene.add(mesh);
    if (typeof stageDecorations !== 'undefined') stageDecorations.push(mesh);
    hiddenRoomDebris.push({
      mesh,
      vx: (Math.random() - 0.5) * 2.4,
      vy: 1.2 + Math.random() * 2.0,
      vz: (Math.random() - 0.5) * 2.4,
      lifeMs: HIDDEN_ROOM_DEBRIS_LIFE_MS,
      grounded: false,
    });
  }
}

/**
 * 2026/12/16 修正(モーション点検ループ43): 接地後のかけらの縮小が
 * 線形で、縮み始めと消える直前に大きさの速度が跳んでいた
 * (0→-2.38/秒→除去)。縮小時間420ms・開始1・中間0.5・終端0.01は
 * 従来どおりで、両端の速度だけ0にする。
 */
function hiddenRoomDebrisScale01(lifeMs: number): number {
  const c = Math.max(0, Math.min(1, lifeMs / 420));
  return Math.max(0.01, c * c * (3 - 2 * c));
}

/** かけらを動かす（updateHiddenRooms から毎フレーム呼ぶ） */
function updateHiddenRoomDebris(dt: number): void {
  if (!hiddenRoomDebris.length) return;
  const stepMs = dt * 1000;
  for (let i = hiddenRoomDebris.length - 1; i >= 0; i--) {
    const d = hiddenRoomDebris[i]!;
    if (!d.grounded) {
      d.vy -= 9.8 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.rotation.x += dt * 3;
      d.mesh.rotation.z += dt * 2;
      if (d.mesh.position.y <= 0.06 && d.vy < 0) {
        // 接地してから縮んで消す(空中で消えない)
        d.mesh.position.y = 0.06;
        d.grounded = true;
        d.lifeMs = Math.min(d.lifeMs, 420);
      }
    } else {
      d.lifeMs -= stepMs;
      const sc = hiddenRoomDebrisScale01(d.lifeMs);
      d.mesh.scale.set(sc, sc, sc);
      d.mesh.position.y = 0.06 * sc;
    }
    if (d.grounded && d.lifeMs <= 0) {
      // 2026/12/16 修正(モーション点検ループ14): シーン除去だけで装飾リストと
      // 形状・素材が残っていた。3点をそろえて片付ける。
      if (typeof window !== 'undefined' && window.scene) window.scene.remove(d.mesh);
      if (typeof stageDecorations !== 'undefined') {
        stageDecorations = stageDecorations.filter((obj: any) => obj !== d.mesh);
      }
      if (typeof disposeStageGeometry === 'function') disposeStageGeometry(d.mesh);
      hiddenRoomDebris.splice(i, 1);
    }
  }
}

/** 隠し部屋専用の敵プールの上書き。
 *  ステージ9のカニ衛兵隊長(idx36〜38)は固定配置専用のため、config.ts の
 *  STAGE_MOB_TYPE_IDX には意図的に登録されていない（図鑑の出現ステージ表示は
 *  MONSTER_HOME_STAGE_EXTRA で補っている）。そのため通常の解決では序盤プール
 *  [0,1,2,3,4] に落ちてしまい、玉座の間の番人がステージ1の敵（ボスの
 *  バースデーケーキ王まで含む）になっていた。登録側の設計は変えず、
 *  隠し部屋の番人・レア敵だけそのステージらしい顔ぶれをここで持つ。 */
const HIDDEN_ROOM_ENEMY_POOL_BY_STAGE: Record<number, number[]> = {
  9: [36, 37, 38], // カニ衛兵隊長・壱/弐/参（ステージ9・玉座の間の番人たち）
};

/** ステージの雑魚プール（敵の種類の番号一覧）。無ければ序盤の5種にフォールバック */
function hiddenRoomMobPool(stageNo: number): number[] {
  const override = HIDDEN_ROOM_ENEMY_POOL_BY_STAGE[stageNo];
  if (override && override.length) return override.slice();
  const pools = (typeof window !== 'undefined') ? (window as any).STAGE_MOB_TYPE_IDX : null;
  const pool = pools ? pools[stageNo] : null;
  return (pool && pool.length) ? pool.slice() : [0, 1, 2, 3, 4];
}

/** 部屋の中身を作る。壊したあとの再訪でも呼ぶ（宝箱は開封済みなら出ない、レア敵／ミミックは倒し済みなら出ない） */
function spawnHiddenRoomContents(room: HiddenRoom): void {
  const x = room.roomX, z = room.roomZ;
  if (room.kind === 'chest') {
    if (typeof spawnChest === 'function') spawnChest(x, z, true, `${room.id}-chest`, false, true); // 壁を壊した瞬間の出現はせり上がり(ループ22統合)
  } else if (room.kind === 'rare') {
    if (hasHiddenRoomFlag(room.id, ':cleared')) return;
    if (typeof spawnEnemy === 'function') {
      const before = (typeof enemies !== 'undefined') ? enemies.length : 0;
      spawnEnemy(x, z, hiddenRoomMobPool(room.stageNo), { standGuard: true });
      const e = (typeof enemies !== 'undefined') ? enemies[enemies.length - 1] : null;
      // 確定レア（半額シール）。通常の出現では standGuard にはシールが付かないので、ここで付ける。
      // 戦闘側は e.isDiscountSticker / e.discountTier を見る（getDiscountStickerExpMult）。
      if (e && before < enemies.length) {
        e.isDiscountSticker = true;
        e.discountTier = '50';
        if (typeof addDiscountStickerToMesh === 'function') addDiscountStickerToMesh(e.mesh, '50');
        room.roomEnemy = e;
      }
    }
  } else if (room.kind === 'heal') {
    if (typeof spawnHealSpot === 'function') spawnHealSpot(x, z);
  } else if (room.kind === 'mimic') {
    if (hasHiddenRoomFlag(room.id, ':cleared')) return;
    if (typeof spawnMimic === 'function') {
      const before = (typeof enemies !== 'undefined') ? enemies.length : 0;
      spawnMimic(x, z);
      const e = (typeof enemies !== 'undefined') ? enemies[enemies.length - 1] : null;
      if (e && before < enemies.length) room.roomEnemy = e;
    }
  }
  // quiz の部屋は中身が無く、入ったときにクイズが開く（updateHiddenRooms 側で見る）
}

/** ひび割れた壁と部屋の3面の壁を建て、条件の仕掛け（スイッチ／番人）と中身を作る。共通の本体 */
function buildHiddenRoom(room: HiddenRoom, opts: {
  /** 置き換える既存の壁（中心＋長さ）。null なら自立式（既存の壁は外さない） */
  existingWall: { cx: number; cz: number; length: number } | null;
  freestanding: boolean;
  /** ひび割れた壁の長さ（既定は1マス分）。手作りマップの短い壁を丸ごと置き換えるときに使う */
  wallLength?: number;
  /** 部屋の残り3面の壁と床パッチを作らない（既存の壁で囲まれた場所を部屋にするとき） */
  skipRoomWalls?: boolean;
}): HiddenRoom | null {
  const cell = (typeof window !== 'undefined' && typeof (window as any).CELL === 'number') ? (window as any).CELL : 4;
  const wallThick = (typeof window !== 'undefined' && typeof (window as any).WALL_THICKNESS === 'number') ? (window as any).WALL_THICKNESS : 0.5;
  const wallLength = (typeof opts.wallLength === 'number' && opts.wallLength > 0) ? opts.wallLength : cell;
  const wallW = room.axis === 'x' ? wallLength : wallThick;
  const wallD = room.axis === 'x' ? wallThick : wallLength;

  // 1. 既存の壁を外して、残りの部分を両脇に建て直す（自立式のステージ4はこの手順が無い）。
  // すき間は壁の中心とは限らない（手作りマップの長い壁の途中に作る）ので、
  // 壁の端からすき間の端までを測って両脇の長さを出す。
  if (!opts.freestanding && opts.existingWall !== null) {
    if (!removeWallSegmentAt(room.wallX, room.wallZ)) return null;
    const gapHalf = wallLength / 2;
    const totalHalf = opts.existingWall.length / 2;
    const dirV = hiddenRoomDirVector(room.dir);
    // 壁に沿った方向（部屋の方向と垂直）。沿った方向の座標だけを見る
    const alongX = Math.abs(dirV.dx) < 0.5;
    const wallCenterAlong = alongX ? opts.existingWall.cx : opts.existingWall.cz;
    const gapCenterAlong = alongX ? room.wallX : room.wallZ;
    const wallStart = wallCenterAlong - totalHalf;
    const wallEnd = wallCenterAlong + totalHalf;
    const gapStart = gapCenterAlong - gapHalf;
    const gapEnd = gapCenterAlong + gapHalf;
    const flanks: { centerAlong: number; len: number }[] = [
      { centerAlong: (wallStart + gapStart) / 2, len: gapStart - wallStart },
      { centerAlong: (gapEnd + wallEnd) / 2, len: wallEnd - gapEnd },
    ];
    for (const f of flanks) {
      if (f.len <= 0.05) continue;
      const flankCx = alongX ? f.centerAlong : room.wallX;
      const flankCz = alongX ? room.wallZ : f.centerAlong;
      const flankW = room.axis === 'x' ? f.len : wallThick;
      const flankD = room.axis === 'x' ? wallThick : f.len;
      if (typeof addWallSegment === 'function') addWallSegment(flankCx, flankCz, flankW, flankD);
    }
  }

  // 2. ひび割れた壁（壊す前だけ建てる。壊し済みなら開いたままにする）
  if (!room.broken) {
    if (typeof addRemovableWallSegment === 'function') {
      room.wallHandle = addRemovableWallSegment(room.wallX, room.wallZ, wallW, wallD);
    }
    room.crackGroup = buildHiddenRoomCracks(room.axis, wallLength);
    room.crackGroup.position.set(room.wallX, 0, room.wallZ);
    if (typeof window !== 'undefined' && window.scene) window.scene.add(room.crackGroup);
    if (typeof stageDecorations !== 'undefined') stageDecorations.push(room.crackGroup);
  }

  // 3. 部屋の残り3面の壁（既存の壁で囲まれた場所を使う場合は作らない）
  const half = HIDDEN_ROOM_SIZE / 2;
  const dv = hiddenRoomDirVector(room.dir);
  // 部屋の中心から見て、壁と反対側・両脇の3面
  const backX = room.roomX + dv.dx * half;
  const backZ = room.roomZ + dv.dz * half;
  const sideDx = Math.abs(dv.dx) < 0.5 ? 1 : 0;
  const sideDz = Math.abs(dv.dz) < 0.5 ? 1 : 0;
  // 2026/12/12 修正(実機指摘・壁の穴): 脇壁は部屋の大きさ分ではなく、
  // 入口の壁面から奥の壁まで延ばす。手作りマップ(9・10・12)は部屋の中心が
  // 壁から4離れているため、長さ4の脇壁では本体の壁まで届かず幅2のすき間が
  // 残り、壊したあと脇壁の端を回り込んで部屋外の帯へ出られた。
  // グリッド型・自立式は入口から奥までちょうど部屋の大きさ分なので不変。
  const entranceAlong = dv.dx !== 0 ? room.wallX : room.wallZ;
  const backAlong = dv.dx !== 0 ? backX : backZ;
  const sideLen = Math.abs(backAlong - entranceAlong) || HIDDEN_ROOM_SIZE;
  const sideCenterAlong = (entranceAlong + backAlong) / 2;
  const sideCenterX = dv.dx !== 0 ? sideCenterAlong : room.roomX;
  const sideCenterZ = dv.dz !== 0 ? sideCenterAlong : room.roomZ;
  const walls: { x: number; z: number; w: number; d: number }[] = [
    // 奥の壁（ひび割れた壁の反対側）
    { x: backX, z: backZ, w: room.axis === 'x' ? HIDDEN_ROOM_SIZE : wallThick, d: room.axis === 'x' ? wallThick : HIDDEN_ROOM_SIZE },
    // 両脇の壁（入口の壁面から奥の壁まで）
    { x: sideCenterX - sideDx * half, z: sideCenterZ - sideDz * half, w: room.axis === 'x' ? wallThick : sideLen, d: room.axis === 'x' ? sideLen : wallThick },
    { x: sideCenterX + sideDx * half, z: sideCenterZ + sideDz * half, w: room.axis === 'x' ? wallThick : sideLen, d: room.axis === 'x' ? sideLen : wallThick },
  ];
  if (!opts.skipRoomWalls) {
    if (typeof addWallSegment === 'function') {
      for (const w of walls) addWallSegment(w.x, w.z, w.w, w.d);
    }

    // 4. 床パッチ
    buildHiddenRoomFloorPatch(room.roomX, room.roomZ);
  }

  // 5. 壊す条件の仕掛け（壊し済みの部屋にはもう要らない）
  if (!room.broken) {
    if (room.condition === 'switch') {
      const groupId = `hidden-${room.id}-switches`;
      room.switchGroupId = groupId;
      // ボタンは迷路側の壁際に2つ。壁に沿って±1.6、迷路側へ1.6の位置（入口のマスの中）
      const mazeDir = hiddenRoomOppositeDir(room.dir);
      const mv = hiddenRoomDirVector(mazeDir);
      const along = { dx: Math.abs(dv.dx) < 0.5 ? 1 : 0, dz: Math.abs(dv.dz) < 0.5 ? 1 : 0 };
      for (let i = 0; i < HIDDEN_ROOM_SWITCH_COUNT; i++) {
        const s = i === 0 ? -1.6 : 1.6;
        const bx = room.wallX + along.dx * s + mv.dx * 1.6;
        const bz = room.wallZ + along.dz * s + mv.dz * 1.6;
        if (typeof spawnSwitchButton === 'function') {
          spawnSwitchButton(bx, bz, groupId, `${room.id}-switch-${i + 1}`);
        }
      }
      // 既存のスイッチゲートの仕組みに乗せる。2つとも押されると壁が自動で外れる
      // （ステージ2の金の宝箱の部屋と同じ。開いたことは updateHiddenRooms で検知して記録する）
      if (room.wallHandle && typeof registerSwitchGate === 'function') {
        registerSwitchGate(room.wallHandle, groupId, HIDDEN_ROOM_SWITCH_COUNT);
      }
    } else if (room.condition === 'defeat') {
      // 番人の敵を迷路側の壁際に立てる（入口のマスの中）
      const mazeDir = hiddenRoomOppositeDir(room.dir);
      const mv = hiddenRoomDirVector(mazeDir);
      if (typeof spawnEnemy === 'function') {
        const before = (typeof enemies !== 'undefined') ? enemies.length : 0;
        spawnEnemy(room.wallX + mv.dx * 1.5, room.wallZ + mv.dz * 1.5, hiddenRoomMobPool(room.stageNo), { standGuard: true });
        const e = (typeof enemies !== 'undefined') ? enemies[enemies.length - 1] : null;
        if (e && before < enemies.length) room.guardian = e;
      }
    }
  }

  // 6. 中身
  spawnHiddenRoomContents(room);
  // 壊し済みの部屋（再訪時）は、クイズの部屋なら入ったときにすぐクイズが開くようにする
  if (room.broken) room.quizArmed = true;
  hiddenRooms.push(room);
  return room;
}

/**
 * グリッドの外周から入口を選ぶ（決定的。シード付き乱数を消費しない）。
 * スタート・ボスのマスとその周辺（チェビシェフ距離2未満）は避ける。
 * 孤立したセル（開口が無い）は避ける。ステージ2は西側にスイッチの部屋があるので西向きは避ける。
 */
function pickHiddenRoomEntrance(grid: any[][] | null, cols: number, rows: number, stageNo: number, floorIdx: number): { r: number; c: number; dir: HiddenRoomDir } | null {
  if (!grid || cols <= 0 || rows <= 0) return null;
  const boss = (typeof findFarthestCell === 'function') ? findFarthestCell(grid, cols, rows) : { r: rows - 1, c: cols - 1 };
  const candidates: { r: number; c: number; dir: HiddenRoomDir }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const row = grid[r];
      const cell = row ? row[c] : null;
      if (!cell || !cell.walls) continue;
      let dir: HiddenRoomDir | null = null;
      if (r === 0 && cell.walls.N) dir = 'N';
      else if (r === rows - 1 && cell.walls.S) dir = 'S';
      else if (c === 0 && cell.walls.W) dir = 'W';
      else if (c === cols - 1 && cell.walls.E) dir = 'E';
      if (!dir) continue;
      // ステージ2の西側にはスイッチの部屋があるので、部屋が重ならないよう西向きは避ける
      if (stageNo === 2 && dir === 'W') continue;
      if (Math.max(Math.abs(r - 0), Math.abs(c - 0)) < 2) continue;
      if (Math.max(Math.abs(r - boss.r), Math.abs(c - boss.c)) < 2) continue;
      const hasOpening = !cell.walls.N || !cell.walls.S || !cell.walls.E || !cell.walls.W;
      if (!hasOpening) continue;
      // 2026/12/09 追加(Phase 0): 配置台帳で確保済みのセル(宝箱・敵など)は入口にしない
      const ledger = (typeof window !== 'undefined' && typeof (window as any).getPlacementLedger === 'function')
        ? (window as any).getPlacementLedger() : null;
      if (ledger && ledger.isClaimed(r, c)) continue;
      // 2026/12/14 修正(最後の全点検): 102のベルトセルを隠し入口にすると、
      // 番人の敵がベルト帯の上に立つため入口候補から外す。
      if (stageNo === 102 && typeof window !== 'undefined'
        && (window as any).warehouse102BeltCellKeys instanceof Set
        && (window as any).warehouse102BeltCellKeys.has(`${r},${c}`)) continue;
      candidates.push({ r, c, dir });
    }
  }
  if (!candidates.length) return null;
  // 2026/12/14 追加(ステージ16「移動はトロッコだけ」): ホームから歩いて
  // 届く外周セルが指定されていれば、その中から選ぶ(隠しへ到達できる保証)。
  if (stageNo === 16 && typeof window !== 'undefined'
    && Array.isArray((window as any).stage16HiddenPreferredKeys)) {
    const preferred = new Set<string>((window as any).stage16HiddenPreferredKeys);
    const near = candidates.filter(cd => preferred.has(`${cd.r},${cd.c}`));
    if (near.length) {
      const saltNear = stageNo * 7 + floorIdx * 3;
      return near[saltNear % near.length]!;
    }
    // 2026/12/14 修正(最後の全点検): ホーム近くの外周セルが全部線路の
    // セルだと優先候補が空になる。その場合も、ホームから徒歩範囲の
    // 中だけで届く入口(線路沿いの外周セルを含む)から選ぶ。
    if (typeof (window as any).stage16WalkReachableKeysForGrid === 'function') {
      const cellConst = typeof window.CELL === 'number' ? window.CELL : 5;
      const reachable = (window as any).stage16WalkReachableKeysForGrid(
        grid, cols, rows, boss, cellConst, true) as Set<string>;
      const walkable = candidates.filter(cd => reachable.has(`${cd.r},${cd.c}`));
      if (walkable.length) {
        const saltWalk = stageNo * 7 + floorIdx * 3;
        return walkable[saltWalk % walkable.length]!;
      }
    }
  }
  const salt = stageNo * 7 + floorIdx * 3;
  return candidates[salt % candidates.length]!;
}

/**
 * グリッドのあるステージの隠し部屋。setupStageNFloor1() の最後から呼ぶ。
 * 入口は外周のセルから決定的に1つ選ぶ。壁はそのセルの外側の壁（1マス分）を置き換える。
 */
function spawnHiddenRoomForGridStage(stageNo: number, floorIdx: number): HiddenRoom | null {
  if (!HIDDEN_ROOM_STAGES.includes(stageNo)) return null;
  const grid = (typeof currentMazeGrid !== 'undefined') ? currentMazeGrid : null;
  const cols = (typeof window !== 'undefined' && typeof (window as any).MAZE_COLS === 'number') ? (window as any).MAZE_COLS : 9;
  const rows = (typeof window !== 'undefined' && typeof (window as any).MAZE_ROWS === 'number') ? (window as any).MAZE_ROWS : 9;
  const cell = (typeof window !== 'undefined' && typeof (window as any).CELL === 'number') ? (window as any).CELL : 4;
  const pick = pickHiddenRoomEntrance(grid, cols, rows, stageNo, floorIdx);
  if (!pick) return null;
  // 2026/12/09 追加(Phase 0): 入口セルを配置台帳に記録し、後の配置と重ならないようにする
  const ledger = (typeof window !== 'undefined' && typeof (window as any).getPlacementLedger === 'function')
    ? (window as any).getPlacementLedger() : null;
  if (ledger) ledger.claim(pick.r, pick.c, 'hidden-room');
  const cx = (typeof cellToWorldX === 'function') ? cellToWorldX(pick.c) : (pick.c - (cols - 1) / 2) * cell;
  const cz = (typeof cellToWorldZ === 'function') ? cellToWorldZ(pick.r) : (pick.r - (rows - 1) / 2) * cell;
  const dv = hiddenRoomDirVector(pick.dir);
  const wallX = cx + dv.dx * (cell / 2);
  const wallZ = cz + dv.dz * (cell / 2);
  const roomX = cx + dv.dx * (cell / 2 + HIDDEN_ROOM_SIZE / 2);
  const roomZ = cz + dv.dz * (cell / 2 + HIDDEN_ROOM_SIZE / 2);
  const axis: 'x' | 'z' = (pick.dir === 'N' || pick.dir === 'S') ? 'x' : 'z';
  const id = hiddenRoomId(stageNo, floorIdx);
  const room: HiddenRoom = {
    id, stageNo, floorIdx,
    kind: getHiddenRoomKind(stageNo),
    condition: getHiddenRoomCondition(stageNo),
    broken: hasHiddenRoomFlag(id),
    wallX, wallZ, axis, dir: pick.dir, roomX, roomZ,
    wallHandle: null, crackGroup: null, guardian: null, roomEnemy: null,
    switchGroupId: null,
    quizDone: hasHiddenRoomFlag(id, ':quiz'),
    quizOpen: false, quizArmed: false, kenneyHidden: false, hintUntil: 0,
  };
  return buildHiddenRoom(room, { existingWall: { cx: wallX, cz: wallZ, length: cell }, freestanding: false });
}

/**
 * 手作りマップの隠し部屋。既存の長い壁の1マス分をひび割れた壁に置き換える。
 * wallX/wallZ は置き換える場所（すき間の中心）、axis は壁の向き、dir は壁から見た部屋の方向、
 * roomX/roomZ は部屋の中心、existingWall は置き換える壁全体の中心と長さ。
 */
function spawnHiddenRoomAtWall(stageNo: number, floorIdx: number, wallX: number, wallZ: number, axis: 'x' | 'z', dir: HiddenRoomDir, roomX: number, roomZ: number, existingWall: { cx: number; cz: number; length: number }): HiddenRoom | null {
  if (!HIDDEN_ROOM_STAGES.includes(stageNo)) return null;
  const id = hiddenRoomId(stageNo, floorIdx);
  const room: HiddenRoom = {
    id, stageNo, floorIdx,
    kind: getHiddenRoomKind(stageNo),
    condition: getHiddenRoomCondition(stageNo),
    broken: hasHiddenRoomFlag(id),
    wallX, wallZ, axis, dir, roomX, roomZ,
    wallHandle: null, crackGroup: null, guardian: null, roomEnemy: null,
    switchGroupId: null,
    quizDone: hasHiddenRoomFlag(id, ':quiz'),
    quizOpen: false, quizArmed: false, kenneyHidden: false, hintUntil: 0,
  };
  return buildHiddenRoom(room, { existingWall, freestanding: false });
}

/**
 * 自立式の隠し部屋（ステージ4専用。壁が無い海のステージなので、部屋自体を4面の壁で建てる）。
 * faceDir はひび割れた壁がある側（プレイヤーが近づく側）。
 */
function spawnHiddenRoomFreestanding(stageNo: number, floorIdx: number, roomX: number, roomZ: number, faceDir: HiddenRoomDir): HiddenRoom | null {
  if (!HIDDEN_ROOM_STAGES.includes(stageNo)) return null;
  const dv = hiddenRoomDirVector(faceDir);
  const half = HIDDEN_ROOM_SIZE / 2;
  const wallX = roomX + dv.dx * half;
  const wallZ = roomZ + dv.dz * half;
  const axis: 'x' | 'z' = (faceDir === 'N' || faceDir === 'S') ? 'x' : 'z';
  const id = hiddenRoomId(stageNo, floorIdx);
  const room: HiddenRoom = {
    id, stageNo, floorIdx,
    kind: getHiddenRoomKind(stageNo),
    condition: getHiddenRoomCondition(stageNo),
    broken: hasHiddenRoomFlag(id),
    // dir は他とそろえて「壁から見た部屋の方向」。faceDir は壁がある側なので反対向き。
    // 以前は faceDir のまま渡していたため奥の壁がひび割れた壁側に重なり、
    // 反対側が開いて壊さずに入れた(2026/12/12 実機指摘・壁の穴)。
    wallX, wallZ, axis, dir: hiddenRoomOppositeDir(faceDir), roomX, roomZ,
    wallHandle: null, crackGroup: null, guardian: null, roomEnemy: null,
    switchGroupId: null,
    quizDone: hasHiddenRoomFlag(id, ':quiz'),
    quizOpen: false, quizArmed: false, kenneyHidden: false, hintUntil: 0,
  };
  return buildHiddenRoom(room, { existingWall: null, freestanding: true });
}

/**
 * 追加の隠し扉（2026/12/13 追加・実機指摘）。
 * ステージごとの隠し部屋（1ステージ1部屋）とは別に、手作りマップの
 * 行き止まりの壁をひび割れた壁に置き換えて、既存の壁で囲まれた
 * 向こう側を隠し部屋にする。手がかりは既存と同じ3段階
 * （遠くでは音→近づくとひび→Zで壊す）。ID・種類・条件は呼び出し側が決める。
 * 宝箱のIDは `${id}-chest` になり、isStarCappedChestId の対象（★4上限）。
 */
function spawnHiddenRoomCustom(opts: {
  id: string;
  stageNo: number;
  floorIdx: number;
  kind: HiddenRoomKind;
  condition: HiddenRoomCondition;
  wallX: number;
  wallZ: number;
  axis: 'x' | 'z';
  dir: HiddenRoomDir;
  roomX: number;
  roomZ: number;
  /** 置き換える既存の壁（中心＋長さ）。ひび割れた壁はこの長さで建てる */
  existingWall: { cx: number; cz: number; length: number };
}): HiddenRoom | null {
  const room: HiddenRoom = {
    id: opts.id, stageNo: opts.stageNo, floorIdx: opts.floorIdx,
    kind: opts.kind,
    condition: opts.condition,
    broken: hasHiddenRoomFlag(opts.id),
    wallX: opts.wallX, wallZ: opts.wallZ, axis: opts.axis, dir: opts.dir,
    roomX: opts.roomX, roomZ: opts.roomZ,
    wallHandle: null, crackGroup: null, guardian: null, roomEnemy: null,
    switchGroupId: null,
    quizDone: hasHiddenRoomFlag(opts.id, ':quiz'),
    quizOpen: false, quizArmed: false, kenneyHidden: false, hintUntil: 0,
  };
  return buildHiddenRoom(room, {
    existingWall: opts.existingWall,
    freestanding: false,
    wallLength: opts.existingWall.length,
    skipRoomWalls: true,
  });
}

/** 壁を壊す（Zで壊す場合と、スイッチで開いた場合の共通の後始末） */
function markHiddenRoomBroken(room: HiddenRoom, opts: { silent?: boolean } = {}): void {
  if (room.broken) return;
  room.broken = true;
  // クイズの部屋は、壊した直後に入ったときにすぐクイズが開くようにする
  room.quizArmed = true;
  // ひび割れ表示は壁と一緒に沈める(followers)。壁が既に外れている
  // スイッチ経路などでは単独で沈めて消す。どちらも判定は即時確定。
  const crackGroup = room.crackGroup;
  room.crackGroup = null;
  const wallMeshes = (typeof mazeWallMeshes !== 'undefined' && Array.isArray(mazeWallMeshes))
    ? mazeWallMeshes : [];
  const crackFollowsWall = !!(crackGroup && room.wallHandle
    && wallMeshes.includes(room.wallHandle.mesh));
  if (room.wallHandle && typeof removeRemovableWallSegment === 'function') {
    removeRemovableWallSegment(room.wallHandle,
      crackFollowsWall ? { followers: [crackGroup] } : {});
    room.wallHandle = null;
  }
  if (crackGroup && !crackFollowsWall) beginHiddenRoomSinkExit(crackGroup, false);
  markHiddenRoomFlag(room.id);
  if (typeof saveGame === 'function') saveGame(false);
  if (room.stageNo === 102) hideHiddenRoomKenneyWall(room, true);
  if (!opts.silent && typeof window !== 'undefined' && typeof window.showToast === 'function') {
    window.showToast('ひび割れた壁を壊した！ かくし部屋だ！');
  }
}

/** 壁を壊す（Zで壊すときの演出つき。攻撃の見た目＋かけら＋音） */
function breakHiddenRoomWall(room: HiddenRoom): void {
  if (room.broken) return;
  if (typeof window !== 'undefined' && window.player && typeof playBlockyHeroClip === 'function') {
    playBlockyHeroClip(window.player, 'attack-melee-right');
  }
  spawnHiddenRoomDebris(room.wallX, room.wallZ, room.axis);
  if (typeof SFX !== 'undefined' && typeof (SFX as any).chocoThud === 'function') (SFX as any).chocoThud();
  else if (typeof SFX !== 'undefined' && typeof (SFX as any).hitBig === 'function') (SFX as any).hitBig();
  markHiddenRoomBroken(room);
}

/**
 * ステージ102のKenney壁の見た目を隠す。
 * 壁の見た目は wall-low.glb のクローンで、非同期に読み込まれるため、
 * 壊した瞬間にまだ無い場合がある。その場合は updateHiddenRooms 側で
 * 1秒ごとに探し直して、見つけたら隠す（kenneyHidden で1回だけ）。
 * 位置で見分ける（壁の位置にある子だけが壁の見た目。床タイルはマスの中心なので当たらない）。
 */
function hideHiddenRoomKenneyWall(room: HiddenRoom, animate: boolean = false): void {
  if (room.kenneyHidden) return;
  const scene = (typeof window !== 'undefined') ? window.scene : null;
  if (!scene || typeof scene.getObjectByName !== 'function') return;
  const group = scene.getObjectByName('kenney-event-102-environment');
  if (!group || !group.children) return;
  let found = false;
  for (const child of group.children) {
    if (!child || !child.position) continue;
    if (Math.abs(child.position.x - room.wallX) < 0.6 && Math.abs(child.position.z - room.wallZ) < 0.6) {
      // 壊した瞬間だけ沈めて消す。再訪・非同期読み込み後の後始末は
      // 従来どおり即時に隠す(入室のたびに壁が崩れて見えないように)。
      if (animate) beginHiddenRoomSinkExit(child, true);
      else child.visible = false;
      found = true;
    }
  }
  if (found) room.kenneyHidden = true;
}

/** 壁が今すぐ壊せるか（条件を満たしているか） */
function isHiddenRoomBreakable(room: HiddenRoom): boolean {
  if (room.broken) return false;
  if (room.condition === 'direct') return true;
  if (room.condition === 'switch') {
    // スイッチの場合は壁がゲートとして自動で外れるので、ここでは壊せない（update側で開いたことを検知する）
    return false;
  }
  // defeat: 番人を倒したら壊せる
  return !!room.guardian && room.guardian.alive === false;
}

/** 壁の近くで出すヒントの文言（条件ごとに変える） */
function hiddenRoomHintText(room: HiddenRoom): string {
  if (room.condition === 'switch') {
    const pressed = (typeof switchButtons !== 'undefined')
      ? switchButtons.filter((b: any) => b.groupId === room.switchGroupId && b.pressed).length : 0;
    return pressed >= HIDDEN_ROOM_SWITCH_COUNT
      ? `ひび割れた壁がある…… ${interactPressLabel()} 壊す`
      : `ひび割れた壁がある…… ボタンを ${HIDDEN_ROOM_SWITCH_COUNT - pressed}つ おすと 開きそうだ`;
  }
  if (room.condition === 'defeat') {
    return (room.guardian && room.guardian.alive !== false)
      ? 'ひび割れた壁がある…… 番人を 倒してから 壊せそうだ'
      : `ひび割れた壁がある…… ${interactPressLabel()} 壊す`;
  }
  return `ひび割れた壁がある…… ${interactPressLabel()} 壊す`;
}

/**
 * 毎フレーム呼ぶ（main.ts のフィールド探索の分岐から）。
 * - 壁の近くでヒントを出す／Zで壊す
 * - スイッチで開いた壁を検知して記録する
 * - レア敵／ミミックを倒したら「倒し済み」を記録する
 * - クイズの部屋に入ったらクイズを開く
 * ステージ10は currentMapMode が 'altar' なので、'stage' と 'altar' の両方で動く。
 */
function updateHiddenRooms(dt: number = 0.016): void {
  updateHiddenRoomDebris(dt);
  updateHiddenRoomSinkExits(dt);
  const mode = (typeof currentMapMode !== 'undefined') ? currentMapMode : 'stage';
  if (mode !== 'stage' && mode !== 'altar') return;
  if (!hiddenRooms.length) return;
  if (typeof window !== 'undefined' && window.dialogueOpen) return;
  if (typeof window !== 'undefined' && window.confirmDialogOpen) return;
  if (typeof window !== 'undefined' && window.battleState) return;
  const player = (typeof window !== 'undefined') ? window.player : null;
  const keys = (typeof window !== 'undefined' && window.keys) ? window.keys : {};
  if (!player || !player.position) return;
  const hiddenRoomJustPressed = !!(keys['z'] || keys['enter']) && !hiddenRoomKeyWasDown;
  hiddenRoomKeyWasDown = !!(keys['z'] || keys['enter']);
  const now = performance.now();

  // 102: 壊し済みの部屋のKenney壁の見た目を、1秒ごとに探して隠す（非同期読み込み対策）
  if (now > hiddenRoomKenneyCheckUntil) {
    hiddenRoomKenneyCheckUntil = now + 1000;
    for (const room of hiddenRooms) {
      if (room.stageNo === 102 && room.broken) hideHiddenRoomKenneyWall(room);
    }
  }

  for (const room of hiddenRooms) {
    // レア敵／ミミックを倒したら「倒し済み」を記録する（再訪で再出現しない）
    if ((room.kind === 'rare' || room.kind === 'mimic') && room.roomEnemy && room.roomEnemy.alive === false
      && !hasHiddenRoomFlag(room.id, ':cleared')) {
      markHiddenRoomFlag(room.id, ':cleared');
      // 2026/12/14 追加(隠し家具): 家具が報酬のステージ(16)は倒したときに家具1品を渡す
      const furnitureLabel = grantHiddenRoomFurniture(room.stageNo);
      if (typeof saveGame === 'function') saveGame(false);
      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast(furnitureLabel
          ? `レアなてきを倒した！ 家具「${furnitureLabel}」を もらった！ 島に かざれるよ`
          : (room.kind === 'rare' ? 'レアなてきを倒した！' : 'ミミックを倒した！'));
      }
    }

    if (room.broken) {
      // 2026/12/14 追加(隠し家具): 家具追加前にクイズ正解・レア敵撃破済みのセーブでも、
      // 部屋に入れば家具を受け取れるようにする(未所持のときだけ・1回だけ)。
      if (HIDDEN_FURNITURE_BY_STAGE[room.stageNo]
        && (hasHiddenRoomFlag(room.id, ':quiz') || hasHiddenRoomFlag(room.id, ':cleared'))) {
        const distCenter = Math.hypot(player.position.x - room.roomX, player.position.z - room.roomZ);
        if (distCenter < HIDDEN_ROOM_QUIZ_RANGE) {
          const label = grantHiddenRoomFurniture(room.stageNo);
          if (label) {
            if (typeof saveGame === 'function') saveGame(false);
            if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
              window.showToast(`家具「${label}」を もらった！ 島に かざれるよ`);
            }
          }
        }
      }
      // クイズの部屋：入ったらクイズを開く（一度出てからでないと再び開かない）
      if (room.kind === 'quiz' && !room.quizDone && !room.quizOpen) {
        const distCenter = Math.hypot(player.position.x - room.roomX, player.position.z - room.roomZ);
        if (distCenter > 3) room.quizArmed = true;
        if (room.quizArmed && distCenter < HIDDEN_ROOM_QUIZ_RANGE) {
          room.quizArmed = false;
          openHiddenRoomQuiz(room);
          return;
        }
      }
      continue;
    }

    // スイッチで壁が外れていたら（ゲートが開いたら）、壊したものとして記録する
    if (room.condition === 'switch' && room.wallHandle) {
      const meshes = (typeof mazeWallMeshes !== 'undefined') ? mazeWallMeshes : [];
      const stillThere = meshes.includes(room.wallHandle.mesh);
      if (!stillThere) {
        room.wallHandle = null;
        markHiddenRoomBroken(room, { silent: true });
        continue;
      }
    }

    // 2026/12/09 追加(迷宮再設計 Phase 2): 手がかりを3段階にする。
    // 遠くでは壁の向こうの音だけが聞こえ、近づくとひびが見え、Zで壊す。
    const dist = Math.hypot(player.position.x - room.wallX, player.position.z - room.wallZ);
    if (room.crackGroup) {
      // 近づくにつれてひびが濃くなる(5の位置で二値表示しない)
      const fade = Math.max(0, Math.min(1, (5 - dist) / 1.6));
      const eased = fade * fade * (3 - 2 * fade);
      room.crackGroup.visible = eased > 0.02;
      const mat = room.crackGroup.userData && room.crackGroup.userData.crackMat;
      if (mat) mat.opacity = eased;
    }
    // 2026/12/16: 「壁の向こうから音」の手がかり表示は外した
    // 壁の近くでのヒントとZ破壊
    if (dist > HIDDEN_ROOM_BREAK_RANGE) continue;
    if (hiddenRoomJustPressed && now > hiddenRoomInteractUntil) {
      if (isHiddenRoomBreakable(room)) {
        hiddenRoomInteractUntil = now + 900;
        breakHiddenRoomWall(room);
        return;
      }
      // 壊せない条件のときは、Zを押しても900msの間引きだけする（連打でヒントが埋もれないように）
      hiddenRoomInteractUntil = now + 900;
    }
    if (now > room.hintUntil) {
      room.hintUntil = now + 2200;
      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast(hiddenRoomHintText(room));
      }
    }
  }
}

/** クイズの報酬を渡す（正解時のみ。コイン＋野いちご1つ）
 *  報酬は1部屋につき1回だけ。UI側はボタンの once 制御と選択肢の非表示で守っているが、
 *  付与関数そのものにもガードを置く（2026/12/05 追加コンテンツ監査で追加）。 */
function grantHiddenRoomQuizReward(room: HiddenRoom): void {
  if (room.quizDone || hasHiddenRoomFlag(room.id, ':quiz')) return;
  // 2026/12/25修正(周AP): 受取記録を付与より先に残す。野いちご付与
  // (addCompostBerries)や家具の節目判定は途中で保存するため、記録が
  // 後だとその保存に「報酬あり・未受取」が入り、二重付与の余地があった。
  markHiddenRoomFlag(room.id, ':quiz');
  room.quizDone = true;
  // 2026/12/14 追加(隠し家具): 家具が報酬のステージ(14)は、コイン＋野いちごの
  // 代わりに家具1品だけを渡す(一宝箱一景品と同じ考え方)。
  if (HIDDEN_FURNITURE_BY_STAGE[room.stageNo]) {
    const label = grantHiddenRoomFurniture(room.stageNo);
    if (typeof saveGame === 'function') saveGame(false);
    if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
      window.showToast(label
        ? `クイズに せいかい！ 家具「${label}」を もらった！ 島に かざれるよ`
        : 'クイズに せいかい！');
    }
    return;
  }
  const coins = (typeof scaleCoinReward === 'function')
    ? scaleCoinReward(HIDDEN_ROOM_QUIZ_COIN_BASE + room.stageNo * HIDDEN_ROOM_QUIZ_COIN_PER_STAGE)
    : HIDDEN_ROOM_QUIZ_COIN_BASE + room.stageNo * HIDDEN_ROOM_QUIZ_COIN_PER_STAGE;
  if (typeof window !== 'undefined' && typeof (window as any).coins === 'number') (window as any).coins += coins;
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(coins);
  if (typeof addCompostBerries === 'function') addCompostBerries(1);
  if (typeof saveGame === 'function') saveGame(false);
  if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
    window.showToast(`クイズに せいかい！ コイン ${coins}と 野いちごを もらった！`);
  }
}

/** クイズの答えを判定して結果を返す（クリックのハンドラから呼ぶ。テストしやすいよう分離） */
function answerHiddenRoomQuiz(room: HiddenRoom, q: any, pickedIdx: number): { correct: boolean } {
  if (!q || !Array.isArray(q.options)) return { correct: false };
  const picked = q.options[pickedIdx];
  const correct = picked === q.correctAnswer;
  if (correct) grantHiddenRoomQuizReward(room);
  return { correct };
}

/**
 * 2026/12/26修正(周DA): セーブ置き換えで隠し部屋クイズを畳む。
 * 共有モーダル(shrine-quiz-modal)は回廊・ペア返事も使うため、隠し部屋の
 * クイズが開いているときだけ閉じる。受取済み印は置き換え後の記録で
 * 引き直し、古い冒険の印で置き換え後の部屋を塞がない。再挑戦は
 * 部屋を出て入り直してから(quizArmed は落とす)。
 */
function resetHiddenRoomStateForSaveRestore(): void {
  let quizWasOpen = false;
  for (const room of hiddenRooms) {
    if (room.quizOpen) quizWasOpen = true;
    room.quizOpen = false;
    room.quizArmed = false;
    room.quizDone = hasHiddenRoomFlag(room.id, ':quiz');
  }
  if (quizWasOpen) {
    const modal = (typeof document !== 'undefined') ? document.getElementById('shrine-quiz-modal') : null;
    if (modal) modal.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    if (typeof window !== 'undefined') window.dialogueOpen = false;
  }
}

/** クイズのモーダルを閉じる */
function closeHiddenRoomQuiz(room: HiddenRoom): void {
  const modal = (typeof document !== 'undefined') ? document.getElementById('shrine-quiz-modal') : null;
  if (modal) modal.style.display = 'none';
  room.quizOpen = false;
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
  if (typeof window !== 'undefined') window.dialogueOpen = false;
}

/**
 * クイズの部屋のクイズを開く（神社クイズのモーダルを流用。openPairReplyChoice と同じ作り）。
 * 問題は豆知識バンクのクイズ（getRandomQuizQuestion）から1問。
 * 正解なら報酬、不正解なら正解と豆知識を見せて、部屋を出て入り直すと再挑戦できる。
 */
function openHiddenRoomQuiz(room: HiddenRoom): void {
  const q = (typeof getRandomQuizQuestion === 'function')
    ? getRandomQuizQuestion()
    : ((typeof window !== 'undefined' && typeof (window as any).getRandomQuizQuestion === 'function')
      ? (window as any).getRandomQuizQuestion() : null);
  const modal = (typeof document !== 'undefined') ? document.getElementById('shrine-quiz-modal') : null;
  const titleEl = (typeof document !== 'undefined') ? document.getElementById('shrine-quiz-title') : null;
  const qEl = (typeof document !== 'undefined') ? document.getElementById('shrine-quiz-question') : null;
  const optsEl = (typeof document !== 'undefined') ? document.getElementById('shrine-quiz-options') : null;
  const resultEl = (typeof document !== 'undefined') ? document.getElementById('shrine-quiz-result') : null;
  const nextBtn = (typeof document !== 'undefined') ? document.getElementById('btn-shrine-quiz-next') : null;
  const gateNoEl = (typeof document !== 'undefined') ? document.getElementById('shrine-quiz-gate-no') : null;
  if (!q || !modal || !titleEl || !qEl || !optsEl) {
    if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
      window.showToast('クイズが 見つからない……');
    }
    return;
  }
  room.quizOpen = true;
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = true;
  if (typeof window !== 'undefined') window.dialogueOpen = true;
  if (gateNoEl) gateNoEl.innerHTML = '';
  titleEl.textContent = 'かくし部屋のクイズ';
  qEl.style.display = ''; // 周S: 回廊クイズが消した問題文表示を戻す
  if (typeof updateVillagerHint === 'function') updateVillagerHint(false);
  const escape = (typeof escapeHtml === 'function')
    ? escapeHtml
    : (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const qHtml = (typeof quizQuestionHtml === 'function') ? quizQuestionHtml(q.question) : escape(q.question);
  qEl.innerHTML = qHtml;
  if (resultEl) resultEl.style.display = 'none';
  if (nextBtn) nextBtn.style.display = 'none';
  // 2026/12/20 追加(案C): 学びの回廊と同じく、問題の前に豆知識本文（答え伏せ字）を出す
  const triviaEl = (typeof document !== 'undefined') ? document.getElementById('shrine-quiz-trivia') : null;
  if (triviaEl) {
    // 周BQ: 複合形の答え(塩・砂糖など)は各部分も伏せる(回廊と共通の関数)
    const masked = (typeof (window as any).maskQuizAnswerInContent === 'function')
      ? (window as any).maskQuizAnswerInContent(q.correctContent || '', q.correctAnswer || '')
      : String(q.correctContent || '').split(String(q.correctAnswer || '')).join('○○');
    const maskedHtml = (typeof quizContentHtml === 'function') ? quizContentHtml(masked) : escape(masked);
    triviaEl.innerHTML = `<span style="color:var(--green); font-size:12px;">まめちしき</span>${maskedHtml}`;
    triviaEl.style.display = 'block';
  }
  // 2026/12/16 追加(要望): 学びの回廊と同じ豆知識クイズなので、ヒントボタンも出す
  const hintBtn = (typeof document !== 'undefined') ? document.getElementById('btn-shrine-quiz-hint') : null;
  const hintEl = (typeof document !== 'undefined') ? document.getElementById('shrine-quiz-hint') : null;
  if (hintBtn && hintEl) {
    hintEl.style.display = 'none';
    hintEl.textContent = '';
    hintBtn.style.display = q.hint ? 'block' : 'none';
    hintBtn.onclick = () => {
      hintEl.textContent = `ヒント：${q.hint}`;
      hintEl.style.display = 'block';
      hintBtn.style.display = 'none';
    };
  }
  optsEl.style.display = 'grid';
  optsEl.innerHTML = (q.options || []).map((opt: any, i: number) =>
    `<button class="btn quiz-option-btn" data-idx="${i}">${escape(opt)}</button>`).join('');
  modal.style.display = 'flex';
  // 2026/12/25修正(周AP): 答え合わせは1回だけ(結果表示が後勝ちで替わらない)
  let hiddenQuizAnswered = false;
  // 2026/12/26修正(周DA): 出題時点の記録集合を覚え、セーブ置き換えで
  // 集合が替わっていたら答え合わせ・報酬付与を成立させずに畳む。
  const offeredBrokenCrackedWalls = brokenCrackedWalls;
  optsEl.querySelectorAll('button[data-idx]').forEach((btn: any) => {
    btn.addEventListener('click', () => {
      if (hiddenQuizAnswered) return;
      // 2026/12/26修正(周CP): 閉じた後の残留選択肢で報酬を成立させない
      if (modal.style.display !== 'flex') return;
      if (brokenCrackedWalls !== offeredBrokenCrackedWalls) { closeHiddenRoomQuiz(room); return; }
      hiddenQuizAnswered = true;
      const idx = Number(btn.dataset.idx);
      const { correct } = answerHiddenRoomQuiz(room, q, idx);
      // 2026/12/09 効果音見直し: かくし部屋クイズにも答え合わせの音を付けた
      if (typeof SFX !== 'undefined' && typeof (SFX as any).quizCorrect === 'function') {
        if (correct) (SFX as any).quizCorrect(); else (SFX as any).quizWrong();
      }
      optsEl.style.display = 'none';
      // 2026/12/16 追加(要望): 答えたらヒントボタンとヒント表示を隠す
      const hintBtnEl = (typeof document !== 'undefined') ? document.getElementById('btn-shrine-quiz-hint') : null;
      const hintTextEl = (typeof document !== 'undefined') ? document.getElementById('shrine-quiz-hint') : null;
      if (hintBtnEl) hintBtnEl.style.display = 'none';
      if (hintTextEl) hintTextEl.style.display = 'none';
      const triviaTextEl = (typeof document !== 'undefined') ? document.getElementById('shrine-quiz-trivia') : null;
      if (triviaTextEl) triviaTextEl.style.display = 'none';
      const contentHtml = (typeof quizContentHtml === 'function') ? quizContentHtml(q.correctContent) : escape(q.correctContent || '');
      if (resultEl) {
        resultEl.style.display = 'block';
        resultEl.innerHTML = correct
          ? `せいかい！ 「${escape(q.correctAnswer)}」だよ。${contentHtml}`
          : `ざんねん…… せいかいは「${escape(q.correctAnswer)}」だよ。${contentHtml}`;
      }
      if (nextBtn) {
        nextBtn.style.display = 'block';
        nextBtn.textContent = 'とじる';
        nextBtn.onclick = () => closeHiddenRoomQuiz(room);
      }
    }, { once: true });
  });
}

/** ステージを出るときの片付け（clearStageObjects から呼ぶ。壊した記録は残る） */
function clearHiddenRooms(): void {
  hiddenRooms = [];
  hiddenRoomDebris = [];
  // loop53: 沈下退場の参照も場面ごと捨てる(メッシュ自体は装飾リスト側で
  // 破棄される。残すと次の場面で破棄済みメッシュを動かし続けていた)
  hiddenRoomSinkExits = [];
  hiddenRoomInteractUntil = 0;
  hiddenRoomKenneyCheckUntil = 0;
}

(window as any).hiddenRoomMobPool = hiddenRoomMobPool;
(window as any).getHiddenRoomKind = getHiddenRoomKind;
(window as any).getHiddenRoomCondition = getHiddenRoomCondition;
(window as any).hiddenRoomId = hiddenRoomId;
(window as any).hasHiddenRoomFlag = hasHiddenRoomFlag;
(window as any).markHiddenRoomFlag = markHiddenRoomFlag;
(window as any).pickHiddenRoomEntrance = pickHiddenRoomEntrance;
(window as any).spawnHiddenRoomForGridStage = spawnHiddenRoomForGridStage;
(window as any).spawnHiddenRoomAtWall = spawnHiddenRoomAtWall;
(window as any).spawnHiddenRoomFreestanding = spawnHiddenRoomFreestanding;
(window as any).spawnHiddenRoomCustom = spawnHiddenRoomCustom;
(window as any).updateHiddenRooms = updateHiddenRooms;
(window as any).clearHiddenRooms = clearHiddenRooms;
(window as any).breakHiddenRoomWall = breakHiddenRoomWall;
(window as any).resetHiddenRoomStateForSaveRestore = resetHiddenRoomStateForSaveRestore;
(window as any).openHiddenRoomQuiz = openHiddenRoomQuiz;
(window as any).answerHiddenRoomQuiz = answerHiddenRoomQuiz;
(window as any).getHiddenRoomsDebug = () => hiddenRooms.map((r) => ({
  id: r.id, kind: r.kind, condition: r.condition, broken: r.broken,
  wallX: r.wallX, wallZ: r.wallZ, roomX: r.roomX, roomZ: r.roomZ,
}));
(window as any).getBrokenCrackedWallsDebug = () => Array.from(brokenCrackedWalls);
