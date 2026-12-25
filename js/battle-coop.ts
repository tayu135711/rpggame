/* =========================================================
   battle-coop.ts — 栄養つき総攻撃「連携攻撃」 (2026/10/14 追加。プロトタイプ)
   内容: 食べた栄養(たんぱく質など)があるとき、総攻撃が約7秒の「連携攻撃」になる。
         味方が敵のまわりへ跳んでいって囲み、順番に突撃し、最後は頭上へ集まって
         炎の柱とともに叩きつける。カメラも専用の軌道で動く。
   栄養ごとに炎・自然・闇・光の連携攻撃へ分岐し、柱・バナー・フラッシュの色も属性に合わせる。
   依存: battle-scene.ts(battleNow/battleScene) / battle-camera.ts / battle-effects.ts /
         battle-ui.ts(wait/log) / battle-commands.ts(executeAllOutAttack から呼ばれる) / stomach.ts(栄養)
   読み込み順: battle-commands.ts の後

   【構成】
     1. 動きの計算(純粋関数。時間 t[ms] を渡すと姿勢/カメラ位置を返すだけ。テストしやすいよう副作用なし)
          computeCoopAllyPose / computeCoopCamera
     2. 毎フレームの反映(updateAttackMotions / updateCameraShake から呼ばれるフック)
          applyCoopAllyPose / window.battleCinematic
     3. 演出の部品(バナー・炎の柱)
     4. 進行役 executeCoopAttack(ダメージの確定・イベントの時刻どおりの発火・後片付け)

   【時間】 すべて battleNow()(倍速ボタンに追従する仮想時計)で測る。倍速にすると演出全体が縮む。
   【流れ(通常速度で約7秒)】
        0.0〜0.9  ため      … カメラが低く寄る。味方は炎をまとって膨らむ
        0.9〜2.2  跳躍      … 味方が弧を描いて敵のまわりの輪へ飛んでいく。カメラは横へ回り込む
        2.2〜5.0  乱舞      … 輪になって回りながら、1人ずつ突撃。当たるたびに揺れとフラッシュ
        5.2〜6.1  集結      … 全員が螺旋を描いて敵の頭上へ集まり、炎の柱が立つ。カメラは引いて見上げる
        6.1〜6.3  叩きつけ  … 一斉に落下。フィニッシュのダメージ(全員ぶんの合計の上乗せ)
        6.3〜7.0  着地      … 元の位置へ弧を描いて戻る
========================================================= */

/** 連携攻撃の長さ(演出時間 ms) */
const COOP_DURATION_MS = 7000;
/** フィニッシュ(叩きつけ)の上乗せダメージ: 全員の合計ダメージの何割か。調整用 */
const COOP_FINISH_BONUS_RATE = 0.75;
/** 属性付き総攻撃は、通常攻撃との差を明確にするため自属性補正を強める */
const COOP_ELEMENT_STAB = 1.6;
/** 敵の中心から、味方が囲む輪までの半径 */
const COOP_RING_RADIUS = 1.9;
/** 突撃のとき、敵の中心にどこまで近づくか(半径) */
const COOP_STRIKE_REACH = 0.95;
/** 1人ぶんの突撃にかかる時間 ms */
const COOP_STRIKE_DURATION = 520;
/** 突撃のうち、攻撃が当たる瞬間(0〜1) */
const COOP_STRIKE_IMPACT_AT = 0.45;
/** 連携攻撃のあいだ、味方を等倍より大きく見せる倍率 */
const COOP_ALLY_SCALE_BOOST = 1.18;

/** 各場面の境界(ms) */
const COOP_PHASE = {
  chargeEnd:  900,   // ため → 跳躍
  flyEnd:     2200,  // 跳躍 → 乱舞
  strikeFrom: 2400,  // 最初の突撃の開始
  strikeTo:   5000,  // 最後の突撃の終わり
  gatherFrom: 5200,  // 集結の開始
  gatherEnd:  6100,  // 集結 → 叩きつけ
  slamEnd:    6300,  // 叩きつけ → 着地
  end:        COOP_DURATION_MS,
} as const;

interface CoopCtx {
  /** 狙う敵の中心(xz) */
  cx: number;
  cz: number;
  /** 対象の寸法から決める輪半径・突撃到達・集結高さ・叩きつけ終点高さ(通常対象は従来値) */
  ringRadius?: number;
  strikeReach?: number;
  gatherY?: number;
  slamY?: number;
  /** 大きな敵のときにカメラを引く量(computeSizePullbackFromEnemyBounds) */
  pullback: number;
  /** 栄養から決まる連携攻撃の属性。動きのスタイルにも使う */
  element?: string;
  /** 単体栄養の役割に合わせた動き。コンボは従来の属性モーションを使う。 */
  motionStyle?: string;
}
interface CoopAllyCtx extends CoopCtx {
  /** 何番目の味方か / 参加人数 */
  i: number;
  n: number;
  /** 元の立ち位置と大きさ */
  baseX: number;
  baseZ: number;
  baseScale: number;
}
interface CoopPose { x: number; y: number; z: number; rotY: number; scale: number; /** 前転(宙返り)・傾き。無ければ0 */ rotX?: number; rotZ?: number; }
interface CoopCameraPose { px: number; py: number; pz: number; lx: number; ly: number; lz: number; }

function coopLerp(a: number, b: number, p: number): number { return a + (b - a) * p; }
/**
 * 2026/12/15 修正(夜間バグ探し第2周): 連携攻撃の輪半径1.9・突撃0.95・
 * 集結y=2.7固定では、巨大ボスの体内・頭頂より下へ味方が集まっていた。
 * 対象boundsの半幅/半奥行き/頭頂から決め、通常対象では従来値を保つ。
 */
function coopTargetGeometry(halfWidth: number, halfDepth: number, topY: number): { ringRadius: number; strikeReach: number; gatherY: number; slamY: number } {
  const half = Math.max(0, halfWidth, halfDepth);
  return {
    ringRadius: Math.max(COOP_RING_RADIUS, half + 0.85),
    strikeReach: Math.max(COOP_STRIKE_REACH, half + 0.2),
    gatherY: Math.max(2.7, topY + 0.55),
    slamY: topY <= 2.2 ? 0.25 : Math.max(0.25, topY * 0.75),
  };
}
if (typeof window !== 'undefined') window.coopTargetGeometry = coopTargetGeometry;
function coopClamp01(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v; }
/** 0→1 をなめらかに(両端の速さが0) */
function coopSmooth(x: number): number { const c = x < 0 ? 0 : x > 1 ? 1 : x; return c * c * (3 - 2 * c); }
function coopEaseOut(t: number): number { return 1 - Math.pow(1 - coopClamp01(t), 3); }
function coopEaseIn(t: number): number { const c = coopClamp01(t); return c * c * c; }
function coopEaseInOut(t: number): number {
  const c = coopClamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}
/**
 * 2026/10/16 追加: 勢いよく動き出して、最後は静止で終わる動き。ただし最初は静止から滑らかに加速する。
 * coopEaseOut は最初の1フレームで最大速度(平均の3倍)になるため、場面の頭で「ガクッ」と飛び出して見えた
 * (集結の始まりで味方が9 u/s・カメラが14 u/s で急発進していた)。これは前半に動きを集中させつつ、速度0から立ち上がる。
 */
function coopEaseOutSoft(t: number): number {
  const c = coopClamp01(t);
  const u = 1 - Math.pow(1 - c, 1.6);
  return u * u * (3 - 2 * u);
}
/** 静止から滑らかに加速し、最後は「平均の vEnd 倍」の速さで到達する(3次エルミート)。vEnd=0 なら smoothstep */
function coopHermiteStart0(t: number, vEnd: number): number {
  const c = coopClamp01(t);
  return (3 * c * c - 2 * c * c * c) + vEnd * (c * c * c - c * c);
}
/**
 * 突撃のときの体の傾き(ラジアン)。踏み込みで少し構え(-0.22)、着弾で打ち返して(+方向)、戻る。
 * 以前は構えの開始・着弾・突撃の終わりで値が一瞬で飛んでいた(0→-0.22、-0.22→0、0.34→0)ので、
 * 構えは立ち上がり、着弾は2〜3フレームで切り替え、終わりは0へ収束するようにつないだ。
 */
function coopStrikeLean(q: number, dash: number): number {
  const pre = -0.22 * coopEaseOut(q / 0.2);
  if (q < COOP_STRIKE_IMPACT_AT) return pre;
  const post = 0.34 * (1 - dash) * (1 - coopEaseInOut((q - 0.75) / 0.25));
  return coopLerp(-0.22, post, coopEaseInOut((q - COOP_STRIKE_IMPACT_AT) / 0.08));
}

/** 集結で積み上がる回転の合計(ラジアン)と、叩きつけの間に減速しながら足される回転。速度がつながるよう比で決める */
const COOP_GATHER_SPIN = (COOP_PHASE.gatherEnd - COOP_PHASE.gatherFrom) * 0.012;
const COOP_SLAM_SPIN = COOP_GATHER_SPIN * (COOP_PHASE.slamEnd - COOP_PHASE.gatherEnd) / (COOP_PHASE.gatherEnd - COOP_PHASE.gatherFrom);

/** 角度a→bを、近いほうまわりで補間する(ぐるっと逆回りしない) */
function coopLerpAngle(a: number, b: number, p: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * p;
}

/**
 * i番目の味方が囲む輪の上の角度(+z=カメラ側を0として、+xのほうへ正)。
 * 敵の背中側は敵の体に隠れて見えないので、カメラ側の弧(約±100°)にだけ並べる。
 */
function coopRingAngle(i: number, n: number): number {
  if (n <= 1) return 0;
  const deg = -100 + (200 * i) / (n - 1);
  return (deg * Math.PI) / 180;
}

/** i番目の味方の突撃の開始時刻(ms)。全員ぶんが COOP_PHASE.strikeFrom〜strikeTo に収まるように並べる */
function coopStrikeStart(i: number, n: number): number {
  const span = COOP_PHASE.strikeTo - COOP_PHASE.strikeFrom - COOP_STRIKE_DURATION;
  if (n <= 1) return COOP_PHASE.strikeFrom + span / 2;
  return COOP_PHASE.strikeFrom + (span * i) / (n - 1);
}

/** i番目の突撃で、攻撃が当たる瞬間の時刻(ms) */
function coopStrikeImpactAt(i: number, n: number): number {
  return coopStrikeStart(i, n) + COOP_STRIKE_DURATION * COOP_STRIKE_IMPACT_AT;
}

/**
 * 【動きの計算】 連携攻撃が始まってから t ミリ秒後の、味方1人の姿勢を返す(副作用なし)。
 * 場面の境目で位置が飛ばない(前の場面の最後=次の場面の最初)ように作ってある。
 */
function computeCoopAllyPose(c: CoopAllyCtx, t: number): CoopPose {
  const P = COOP_PHASE;
  const R = c.ringRadius || COOP_RING_RADIUS;
  const gatherY = c.gatherY || 2.7;
  const slamY = (typeof c.slamY === 'number') ? c.slamY : 0.25;
  const big = COOP_ALLY_SCALE_BOOST;
  const dir = (c.i % 2 === 0) ? 1 : -1;       // 回る向き(交互にして、輪がばらけて見えるようにする)
  const a0 = coopRingAngle(c.i, c.n);
  const ringX = (angle: number, r: number) => c.cx + r * Math.sin(angle);
  const ringZ = (angle: number, r: number) => c.cz + r * Math.cos(angle);
  const facing = (x: number, z: number) => Math.atan2(c.cx - x, c.cz - z); // 敵のほうを向く(モデルは+zが正面)
  const baseFacing = Math.PI;                  // 元の向き(敵側の-zを向く)
  const element = c.element || 'fire';
  const isFire = element === 'fire';
  const isWater = element === 'water';
  const isNature = element === 'nature';
  const isLight = element === 'light';
  const isDark = element === 'dark';
  const motionStyle = c.motionStyle || '';
  const isSmashStyle = motionStyle === 'smash';
  const isHealStyle = motionStyle === 'heal' || motionStyle === 'cleanse';
  // 2026/10/20 修正: 以前は「時刻そのもの」に掛けた細かい揺れ(sin(t*0.025) など)を足していたため、
  //   ・通常速度でも体が小刻みに震え、倍速にすると震えがさらに速くなって「プルプル」して見えた。
  //   すべて「場面の進み具合(0〜1)」で決まるなめらかな動きに置き換えた(倍速にしても全体が縮むだけで、震えない)。
  // 2026/10/20 追加: 5属性それぞれで動きを変えた。
  //   炎=回転斬り / 水=波のように弧を描いて斬り込む / 自然=宙返りして上から飛びかかる /
  //   光=高く舞い上がって斜めに急降下 / 闇=姿を消して横から現れる

  // --- 開始前 ---
  if (t <= 0) {
    return { x: c.baseX, y: 0, z: c.baseZ, rotY: baseFacing, scale: c.baseScale };
  }

  // --- ため: その場で力をためる(上下に1回だけ。場面の終わりでは必ず地面・正面に戻る) ---
  if (t < P.chargeEnd) {
    const p = t / P.chargeEnd;
    const bob = Math.sin(p * Math.PI);          // 0→1→0 を1回だけ
    return {
      x: c.baseX,
      y: (isSmashStyle ? 0.16 : isHealStyle ? 0.42 : isNature ? 0.2 : isLight ? 0.32 : isWater ? 0.06 : isDark ? 0 : 0.1) * bob,
      z: c.baseZ,
      rotY: coopLerpAngle(baseFacing, facing(c.baseX, c.baseZ), coopEaseOut(p)),
      rotZ: isWater ? dir * 0.2 * bob : 0,
      scale: c.baseScale * coopLerp(1, big, coopEaseOut(p)) * (isDark ? 1 - 0.1 * bob : 1),
    };
  }

  // --- 跳躍: 弧を描いて、敵のまわりの輪の上の自分の位置へ ---
  if (t < P.flyEnd) {
    const raw = (t - P.chargeEnd) / (P.flyEnd - P.chargeEnd);
    const p = coopEaseInOut(raw);
    const tx = ringX(a0, R);
    const tz = ringZ(a0, R);
    // 横ぶれは「進行方向に垂直」へ。属性ごとに大きさが違う
    const dx = tx - c.baseX, dz = tz - c.baseZ;
    const len = Math.hypot(dx, dz) || 1;
    const px = -dz / len, pz = dx / len;
    const arc = Math.sin(p * Math.PI);          // 0→1→0
    const hopAbs = Math.abs(Math.sin(p * Math.PI * 2)); // 2回はねる
    // 光は、まず真上へ舞い上がってから、斜めに降りてくる
    const ph = isLight ? coopSmooth((raw - 0.2) / 0.8) : p;
    const lat = isHealStyle ? 0.9 * dir * Math.sin(p * Math.PI * 2) : isWater ? 0.5 * dir * Math.sin(p * Math.PI * 2) : isDark ? 0.7 * dir * arc : 0;
    const x = coopLerp(c.baseX, tx, ph) + px * lat;
    const z = coopLerp(c.baseZ, tz, ph) + pz * lat;
    const y = isSmashStyle ? 2.55 * 4 * p * (1 - p)
      : isHealStyle ? 1.05 * 4 * p * (1 - p)
      : isFire ? 1.7 * 4 * p * (1 - p)
      : isWater ? 0.7 * 4 * p * (1 - p)
      : isNature ? 1.15 * hopAbs
      : isLight ? 2.4 * arc
      : 0.12 * arc;
    return {
      x, y, z,
      rotY: facing(x, z) + (isWater ? -dir * 0.3 * Math.sin(p * Math.PI * 2) : 0),
      rotX: isSmashStyle ? -0.9 * hopAbs : isNature ? -0.5 * hopAbs : 0,
      rotZ: isHealStyle ? -dir * 0.55 * Math.sin(p * Math.PI * 2) : isWater ? -dir * 0.35 * Math.sin(p * Math.PI * 2) : isDark ? dir * 0.3 * arc : 0,
      scale: c.baseScale * big * (isDark ? 1 - 0.25 * arc : 1),
    };
  }

  // --- 乱舞: 輪になってゆっくり回りながら、自分の番で敵へ突撃して戻る ---
  if (t < P.gatherFrom) {
    const phase = (t - P.flyEnd) / (P.gatherFrom - P.flyEnd);
    // 輪全体がゆっくり左右へ揺れる(ゆっくりした1回の動き。細かく震えない)
    const swayAmt = isNature || isWater ? 0.3 : isLight ? 0.18 : 0.24;
    const sway = dir * swayAmt * Math.sin(Math.PI * phase);
    const s0 = coopStrikeStart(c.i, c.n);
    const q = (t - s0) / COOP_STRIKE_DURATION;
    const inStrike = q > 0 && q < 1;
    const qs = inStrike ? q : 0;
    let dash = 0;
    if (inStrike) {
      // 踏み込み: 静止から滑らかに加速し、着弾へ向かって速くなる(以前は最大速度でいきなり飛び出していた)
      dash = q <= COOP_STRIKE_IMPACT_AT
        ? coopHermiteStart0(q / COOP_STRIKE_IMPACT_AT, 1.2)
        : coopEaseInOut(1 - (q - COOP_STRIKE_IMPACT_AT) / (1 - COOP_STRIKE_IMPACT_AT)); // ゆっくり戻る
    }
    // 着弾の瞬間だけ輪の半径を少し超えて敵へ食い込ませ、急停止の反動を作る。
    const impactSnap = (q > COOP_STRIKE_IMPACT_AT && q < COOP_STRIKE_IMPACT_AT + 0.18)
      ? Math.sin(((q - COOP_STRIKE_IMPACT_AT) / 0.18) * Math.PI) : 0;
    // 突撃の間だけ 0→1→0。2乗にして、静止(速さ0)から立ち上がり、静止へ戻る(いきなり動き出さない)
    const sinQ2 = Math.sin(Math.PI * qs) * Math.sin(Math.PI * qs);
    const arcQ = sinQ2 * sinQ2;                 // 4乗: 加速も0から始まり、着弾の前後にぎゅっと集まる
    const turn = coopSmooth(qs);                // 突撃の間に 0→1(1回転ぶん使う)

    // 属性ごとの突撃の動き
    let angleOff = 0, yy = 0.1 * impactSnap, rotXs = 0, rotZs = 0, spin = 0, scaleMul = 1 + 0.08 * impactSnap;
    if (isSmashStyle) {      // 炭水化物: 高く跳んで、体重を乗せてごりごり叩きつける
      yy += 0.62 * arcQ;
      // loop49: -1.35πで止まると突撃終わりに0へ戻る瞬間、姿勢が2.04rad
      // (117°)跳んでいた(自然の宙返りは-2πで同姿勢に戻る)。1回転ぶん
      // 回して同姿勢で終える(突撃の長さ・当たる瞬間・数値は不変)。
      rotXs = -Math.PI * 2 * turn; scaleMul += 0.22 * dash;
    } else if (isHealStyle) { // 脂質/ビタミン: 大きな弧を描く回復の波を味方から敵へ送る
      angleOff = dir * 1.05 * arcQ; yy += 0.36 * arcQ; rotZs = -dir * 0.7 * arcQ; scaleMul += 0.04 * dash;
    } else if (isFire) {     // 回転斬り: まっすぐ踏み込んで、1回転しながら斬る
      yy += 0.35 * dash; spin = Math.PI * 2 * turn; scaleMul += 0.16 * dash;
    } else if (isWater) {    // 波: 横へ大きく弧を描きながら斬り込み、体を傾ける
      angleOff = dir * 0.85 * arcQ; yy += 0.14 * arcQ; rotZs = -dir * 0.5 * arcQ; scaleMul += 0.1 * dash;
    } else if (isNature) {   // 宙返り: 上へ跳んで前転しながら、上から飛びかかる
      yy += 0.95 * arcQ; rotXs = -Math.PI * 2 * turn; scaleMul += 0.06 * dash;
    } else if (isLight) {    // 急降下: 高く舞い上がって、頭を下げて斜めに突き刺さる
      yy += 1.5 * arcQ; rotXs = -0.85 * arcQ; scaleMul += 0.1 * dash;
    } else if (isDark) {     // 影: いったん姿を消し、横へ回り込んで現れて斬る
      angleOff = dir * 1.5 * arcQ; yy += 0.06 * arcQ; rotZs = dir * 0.4 * arcQ;
      const vanish = coopSmooth((qs - 0.04) / 0.12) * (1 - coopSmooth((qs - 0.3) / 0.1));
      scaleMul *= 1 - 0.9 * vanish;
    }

    const angle = a0 + sway + angleOff;
    const r = R - (R - (c.strikeReach || COOP_STRIKE_REACH)) * dash - 0.18 * impactSnap;
    const x = ringX(angle, r);
    const z = ringZ(angle, r);
    // 半径は保ったまま、着弾時だけ横へ切り込み、上下と回転で「自分で殴った」反動を作る。
    const sideStep = (0.12 * dash + 0.08 * impactSnap) * dir;
    const sideX = Math.cos(angle) * sideStep;
    const sideZ = -Math.sin(angle) * sideStep;
    return {
      x: x + sideX,
      y: yy,
      z: z + sideZ,
      rotY: facing(x, z) + (inStrike ? coopStrikeLean(q, dash) : 0) + spin,
      rotX: rotXs,
      rotZ: rotZs,
      scale: c.baseScale * big * scaleMul,
    };
  }

  // --- 集結: 螺旋を描きながら、敵の頭上へ集まる(回転が速くなる) ---
  if (t < P.gatherEnd) {
    const tau = (t - P.gatherFrom) / (P.gatherEnd - P.gatherFrom);
    const p = coopEaseOutSoft(tau);
    const angle = a0 + dir * 1.4 * p;
    const r = coopLerp(R, 0.45, p);
    const x = ringX(angle, r);
    const z = ringZ(angle, r);
    return {
      x, y: gatherY * p, z,
      // 回転は「回転が速くなる」とおり、静止から加速する(tau²)。以前は最初から一定の毎秒12rad(約690°)で回り、乱舞からの切り替わりで跳ねていた
      rotY: facing(x, z) + COOP_GATHER_SPIN * tau * tau,
      scale: c.baseScale * (big + 0.35 * p),
    };
  }

  // --- 叩きつけ: 頭上から一斉に落下 ---
  const slamAngle = a0 + dir * 1.4;
  if (t < P.slamEnd) {
    const lin = (t - P.gatherEnd) / (P.slamEnd - P.gatherEnd);
    const p = coopEaseIn(lin);
    const r = coopLerp(0.45, 0.15, p);
    const x = ringX(slamAngle, r);
    const z = ringZ(slamAngle, r);
    return {
      x, y: coopLerp(gatherY, slamY, p), z,
      // 集結の回転が最大の速さのまま急に止まっていた(約24rad/s→0)。落下しながら減速して止まるようにつなぐ(速度が連続)
      rotY: facing(x, z) + COOP_GATHER_SPIN + COOP_SLAM_SPIN * (1 - (1 - lin) * (1 - lin)),
      scale: c.baseScale * (big + 0.35 - 0.2 * p),
    };
  }

  // --- 着地: 弧を描いて元の位置へ戻る ---
  if (t < P.end) {
    const p = coopEaseOut((t - P.slamEnd) / (P.end - P.slamEnd));
    const sx = ringX(slamAngle, 0.15);
    const sz = ringZ(slamAngle, 0.15);
    const fromRot = facing(sx, sz) + COOP_GATHER_SPIN + COOP_SLAM_SPIN;
    return {
      x: coopLerp(sx, c.baseX, p),
      // 叩きつけの終わり(y=0.25)から始めて、弧を描いて地面へ(場面の境目で高さが飛ばないように0.25を引き継ぐ)
      y: slamY * (1 - p) + 1.1 * Math.sin(p * Math.PI) * (1 - p * 0.2),
      z: coopLerp(sz, c.baseZ, p),
      rotY: coopLerpAngle(fromRot, baseFacing, p),
      scale: c.baseScale * coopLerp(big + 0.15, 1, p),
    };
  }

  return { x: c.baseX, y: 0, z: c.baseZ, rotY: baseFacing, scale: c.baseScale };
}

/**
 * 【カメラの軌道】 連携攻撃が始まってから t ミリ秒後の、カメラの位置と見る先を返す(副作用なし)。
 * 敵の中心(cx,cz)のまわりを、カメラ側(+z)の弧だけで回る(背中側まで回ると、背景の端が見えてしまうため)。
 *   位置 = (cx + r·sinθ, y, cz + r·cosθ) / θ=0 が正面
 */
function computeCoopCamera(c: CoopCtx, t: number): CoopCameraPose {
  const P = COOP_PHASE;
  const pb = c.pullback;
  // 2026/12/15 修正(残り点検): 巨大対象では引くだけで注視高さが固定のため
  // 龍・おにぎりロードの頭頂が切れていた。引き量に応じて注視点も上げる。
  const lookLift = Math.min(0.6, pb * 0.3);
  const orbit = (theta: number, r: number, y: number, ly: number, lzOffset: number = 0): CoopCameraPose => ({
    px: c.cx + (r + pb) * Math.sin(theta),
    py: y + pb * 0.5,
    pz: c.cz + (r + pb) * Math.cos(theta),
    lx: c.cx, ly: ly + lookLift, lz: c.cz + lzOffset,
  });
  const SWING = 0.75; // 横へ回り込む最大の角度(約43°)

  // ため: 低めの位置からゆっくり寄っていく
  if (t < P.chargeEnd) {
    const p = coopEaseOut(t / P.chargeEnd);
    return orbit(0, coopLerp(6.4, 5.0, p), coopLerp(2.3, 1.45, p), 1.2, coopLerp(0.5, 0.2, p));
  }
  // 跳躍: 味方が飛んでいくのを追って、横へ回り込む
  if (t < P.flyEnd) {
    const p = coopEaseInOut((t - P.chargeEnd) / (P.flyEnd - P.chargeEnd));
    return orbit(coopLerp(0, -SWING, p), coopLerp(5.0, 4.6, p), coopLerp(1.45, 1.9, p), 1.2, coopLerp(0.2, 0, p));
  }
  // 乱舞: 輪のまわりを、左から右へ半周するように回る(突撃のたびに近づいて、また戻る)
  if (t < P.gatherFrom) {
    const p = (t - P.flyEnd) / (P.gatherFrom - P.flyEnd);
    const wob = Math.sin(p * Math.PI);
    // 乱舞中は着弾のたびに、カメラが一瞬だけ寄って少し振れる。
    // 正確な人数を知らない純粋関数なので、攻撃列と重なる800ms周期の拍で表現する。
    const phaseEnvelope = Math.sin(Math.PI * p);
    const beat = Math.max(0, Math.sin((t - P.flyEnd - 200) * Math.PI / 800)) * phaseEnvelope;
    const element = c.element || 'fire';
    // 2026/10/20 修正: 時刻そのものに掛けた細かい揺れ(sin(t*0.018))を、場面の進み具合に合わせたゆっくりした1回の揺れへ。
    // 倍速にしてもカメラが震えない。属性ごとに、味方の動き(跳ぶ・舞い上がる)を追う高さを変える。
    const elementSway = element === 'water' ? 0.05 : element === 'dark' ? 0.04 : element === 'light' ? 0.03 : 0.035;
    const camLift = element === 'light' ? 0.55 : element === 'nature' ? 0.28 : element === 'dark' ? -0.22 : 0;
    const lookLift = element === 'light' ? 0.55 : element === 'nature' ? 0.3 : element === 'dark' ? -0.1 : 0;
    return orbit(
      coopLerp(-SWING, SWING, coopEaseInOut(p)) + elementSway * Math.sin(p * Math.PI * 2) + 0.06 * beat,
      4.6 - 0.5 * wob - 0.72 * beat,
      1.9 - 0.45 * wob + 0.16 * beat + camLift * phaseEnvelope,
      1.2 + 0.12 * beat + lookLift * phaseEnvelope,
      element === 'dark' ? -0.08 * beat : 0,
    );
  }
  // 集結: 引きながら、真ん中へ戻る。見上げる角度になり、頭上に集まる味方と炎の柱を映す
  const gatherLookY = Math.max(2.3, (c.gatherY || 2.7) - 0.4);
  if (t < P.gatherEnd) {
    const p = coopEaseOutSoft((t - P.gatherFrom) / (P.gatherEnd - P.gatherFrom));
    return orbit(coopLerp(SWING, 0, p), coopLerp(4.6, 6.4, p), coopLerp(1.9, 0.75, p), coopLerp(1.2, gatherLookY, p));
  }
  // 叩きつけ: 一瞬だけ寄って、落下を追う
  if (t < P.slamEnd) {
    const p = coopEaseOutSoft((t - P.gatherEnd) / (P.slamEnd - P.gatherEnd));
    return orbit(0, coopLerp(6.4, 5.2, p), coopLerp(0.75, 1.0, p), coopLerp(gatherLookY, 1.0, p));
  }
  // 着地: 通常のワイドな位置へ静かに戻る
  const p = coopEaseInOut((t - P.slamEnd) / (P.end - P.slamEnd));
  return orbit(0, coopLerp(5.2, 6.0, p), coopLerp(1.0, 2.5, p), 1.0);
}

window.computeCoopAllyPose = computeCoopAllyPose;
window.computeCoopCamera = computeCoopCamera;
window.coopStrikeImpactAt = coopStrikeImpactAt;

/* ---------------------------------------------------------
   毎フレームの反映 (updateAttackMotions / updateCameraShake から呼ばれる)
--------------------------------------------------------- */

/** 味方モデル1体に、連携攻撃の姿勢を反映する。終わったら元の位置・向き・大きさに戻して片付ける */
function applyCoopAllyPose(mesh: BattleObject3DLike): void {
  const a = mesh.userData.coopAnim as { start: number; ctx: CoopAllyCtx } | undefined;
  if (!a) return;
  const t = battleNow() - a.start;
  if (t >= COOP_PHASE.end) {
    finishCoopAllyMesh(mesh);
    return;
  }
  const pose = computeCoopAllyPose(a.ctx, t);
  mesh.position.set(pose.x, pose.y, pose.z);
  mesh.rotation.y = pose.rotY;
  mesh.rotation.x = pose.rotX || 0;
  mesh.rotation.z = pose.rotZ || 0;
  mesh.scale.set(pose.scale, pose.scale, pose.scale);
}
window.applyCoopAllyPose = applyCoopAllyPose;

/** 連携攻撃を終えた味方モデルを、待機の姿勢(元の位置・向き・大きさ)に戻す */
function finishCoopAllyMesh(mesh: BattleObject3DLike): void {
  const a = mesh.userData.coopAnim as { ctx: CoopAllyCtx } | undefined;
  if (a) {
    mesh.position.set(a.ctx.baseX, 0, a.ctx.baseZ);
    mesh.scale.set(a.ctx.baseScale, a.ctx.baseScale, a.ctx.baseScale);
  }
  mesh.rotation.y = Math.PI;
  mesh.rotation.x = 0;
  mesh.rotation.z = 0;
  delete mesh.userData.coopAnim;
  // 連携中に倒れた味方は直立へ戻さず、ひんし姿勢で定位置に残す
  if (mesh.userData.fainted) {
    if (typeof (window as any).applyFaintFinalPose === 'function') (window as any).applyFaintFinalPose(mesh);
    return;
  }
  if (typeof triggerSettleBounce === 'function') triggerSettleBounce(mesh, 1.2);
}

/* ---------------------------------------------------------
   演出の部品: バナー・炎の柱
--------------------------------------------------------- */

/** 総攻撃の文字(「そうこうげき！」)。見た目は style を直接指定(CSSファイルに依存しない) */
function showCoopBanner(title: string, sub: string, color: string): void {
  removeCoopBanner();
  const el = document.createElement('div');
  el.id = 'coop-banner';
  // 2026/12/07 縮小(ユーザー報告「総攻撃のUIが画面を占める」): 全幅・特大文字をやめ、
  // 文字幅ぶんだけの帯を小さく出す。敵と味方の見え方を邪魔しない大きさにする。
  // 2026/12/13 変更(実機指摘): 上部中央(敵HPゲージと重なる)から下部の字幕位置へ移し、
  // 中心は右下のコマンド群を避けた空きの真ん中に寄せる。文字も一段小さくした。
  const coopBannerLeft = (typeof innerHeight === 'number' && typeof innerWidth === 'number' && innerHeight > innerWidth)
    ? '50%'
    : (typeof innerHeight === 'number' && innerHeight <= 520)
      ? 'calc((100vw - 246px) / 2)' : 'calc((100vw - 302px) / 2)';
  // loop42: 入りの遷移だけ倍速に追随せず、2倍速でも0.18/0.28秒のまま
  // ポップしていた(消え側と表示時間はloop28で追随済み。1倍速は従来どおり)。
  const bannerScale = (typeof window.battleTimeScale === 'number' && window.battleTimeScale > 0)
    ? window.battleTimeScale : 1;
  el.style.cssText = `position:fixed; left:${coopBannerLeft}; bottom:calc(17vh + 54px); max-width:min(700px, calc(100vw - 318px)); text-align:center; z-index:60; pointer-events:none;`
    + `opacity:0; transform:translateX(-50%) scale(1.3); transition:opacity ${0.18 / bannerScale}s ease-out, transform ${0.28 / bannerScale}s cubic-bezier(.2,1.4,.4,1);`
    + 'font-weight:900; letter-spacing:0.06em; color:#fff;'
    + `text-shadow: 0 0 8px ${color}, 0 0 16px ${color}, 2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000;`;
  const t = document.createElement('div');
  t.style.cssText = 'font-size:clamp(18px, 4.2vw, 28px); line-height:1.1;';
  t.textContent = title;
  const s = document.createElement('div');
  s.style.cssText = 'font-size:clamp(11px, 2.2vw, 13px); margin-top:3px;';
  s.textContent = sub;
  el.appendChild(t);
  el.appendChild(s);
  document.body.appendChild(el);
  // 次のフレームで表示状態にして、transition(ぽんと出る)を発火させる
  requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'translateX(-50%) scale(1)'; });
  // 宣言バナーは短く出す意図(栄養完成演出と違いフィニッシュまで残さない)。
  // 連携攻撃が倍速で先に終わる場合は cleanup の removeCoopBanner が消す。
  // loop28: 表示時間も倍速に合わせ、縦持ちゲート裏では消費しない
  // (ダメージ数字・カットインと同じ考え方。1倍速では従来どおり)。
  const bannerHeld = (window as any).portraitHeldTimeout;
  const bannerTimer = (fn: () => void, ms: number) => {
    if (typeof bannerHeld === 'function') bannerHeld(fn, ms / bannerScale);
    else setTimeout(fn, ms / bannerScale);
  };
  bannerTimer(() => { el.style.transition = `opacity ${0.5 / bannerScale}s ease-in`; el.style.opacity = '0'; }, 1400);
  bannerTimer(() => el.remove(), 2000);
}

/** バランス総攻撃だけに出す短い栄養完成演出。文字と3枠だけで、既存のカットインを重くしない。 */
function showBalancedNutritionBurst(): void {
  const stage = document.getElementById('battle-stage-wrap');
  if (!stage) return;
  document.getElementById('balanced-nutrition-burst')?.remove();
  const nutrientLabels: Record<string, string> = { protein: 'た', carb: '炭', fat: '脂', vitamin: 'ビ', mineral: 'ミ' };
  const currentBuffer = typeof (window as any).getNutritionBuffer === 'function'
    ? (window as any).getNutritionBuffer() as string[]
    : [];
  const slotLabels = currentBuffer.slice(-3).map((n) => nutrientLabels[n] || '?');
  const el = document.createElement('div');
  el.id = 'balanced-nutrition-burst';
  el.innerHTML = `<strong>栄養バランス完成！</strong><div class="balanced-nutrition-slots">${slotLabels.map((label) => `<span>${label}</span>`).join('')}</div><small>みんなの力が ひとつになる！</small>`;
  stage.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  // 2026/12/16 修正(モーション点検loop14): 実時間1250/2300msで砕けて
  // 消えていたため、仮想時計6200msのフィニッシュ前に消え、フィニッシュの
  // shatter が不発だった。削除は連携攻撃の後片付け(cleanup)へ寄せ、
  // 砕けるのはフィニッシュの shatterBalancedNutritionBurst だけにする。
  // 倍速でも仮想時計の進行とずれない。
}

function shatterBalancedNutritionBurst(): void {
  document.getElementById('balanced-nutrition-burst')?.classList.add('shatter');
}

function removeBalancedNutritionBurst(): void {
  document.getElementById('balanced-nutrition-burst')?.remove();
}

/** 総攻撃専用のアニメ演出レイヤー。3D画面の上に集中線と斬撃軌跡を重ねる。 */
function ensureCoopAnimeFx(color: string, element: string = 'fire', balanced: boolean = false): HTMLElement | null {
  const stage = document.getElementById('battle-stage-wrap');
  if (!stage) return null;
  let fx = document.getElementById('coop-anime-fx') as HTMLElement | null;
  if (!fx) {
    fx = document.createElement('div');
    fx.id = 'coop-anime-fx';
    fx.innerHTML = '<div class="coop-speed-lines"></div><div class="coop-slash slash-a"></div><div class="coop-slash slash-b"></div><div class="coop-slash slash-c"></div><div class="coop-fire-bursts"><i class="coop-fire-burst"></i><i class="coop-fire-burst"></i><i class="coop-fire-burst"></i></div><div class="coop-water-waves"><i class="coop-water-wave"></i><i class="coop-water-wave"></i><i class="coop-water-wave"></i></div><div class="coop-nature-vines"><i></i><i></i><i></i><i></i></div><div class="coop-dark-void"><i></i><i></i><i></i></div><div class="coop-light-stars"><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="coop-finish-ring"></div>';
    stage.appendChild(fx);
  }
  fx.style.setProperty('--coop-color', color);
  fx.classList.remove('element-fire', 'element-water', 'element-nature', 'element-dark', 'element-light');
  fx.classList.add(`element-${element}`);
  fx.classList.toggle('balanced', balanced);
  fx.classList.add('active');
  return fx;
}

function pulseCoopAnimeFx(color: string, finisher: boolean = false, balanced: boolean = false, element: string = 'fire'): void {
  const fx = ensureCoopAnimeFx(color, element, balanced);
  if (!fx) return;
  fx.classList.remove('strike');
  void fx.offsetWidth;
  fx.classList.add('strike');
  fx.classList.toggle('finisher', finisher);
  if (finisher) {
    const ring = fx.querySelector('.coop-finish-ring');
    if (ring) {
      ring.classList.remove('show');
      void (ring as HTMLElement).offsetWidth;
      ring.classList.add('show');
    }
  }
}

function removeCoopAnimeFx(): void {
  const fx = document.getElementById('coop-anime-fx');
  if (fx) fx.remove();
}

function removeCoopBanner(): void {
  const old = document.getElementById('coop-banner');
  if (old) old.remove();
}

/**
 * 敵の足元に立つ炎の柱。集結の開始(5.2秒)に伸び始め、叩きつけ(6.2秒)でふくらんで弾け、7秒で消える。
 * 既存のエフェクトと同じ「使い捨てGroupを自前のrAFループでアニメして最後に破棄する」方式。
 * 戻り値の関数を呼ぶと、途中でも即座に片付ける(戦闘が途中で終わったとき用)。
 */
function spawnCoopFirePillar(cx: number, cz: number, startAt: number, element: string = 'fire'): () => void {
  const bScene = window.battleScene;
  if (!bScene || typeof THREE === 'undefined') return () => {};
  const palette: Record<string, { outer: number; core: number }> = {
    fire: { outer: 0xff5a14, core: 0xffd070 }, nature: { outer: 0x35b85a, core: 0xc7ff82 },
    dark: { outer: 0x7b35c9, core: 0xe0a0ff }, light: { outer: 0xffc928, core: 0xffffd0 },
    water: { outer: 0x208fe8, core: 0xa8efff },
  };
  const colors = (palette[element] || palette.fire)!;
  const group: BattleObject3DLike = (typeof markBattleTransient === 'function')
    ? markBattleTransient(new THREE.Group())
    : new THREE.Group();
  const outerMat = new THREE.MeshBasicMaterial({
    color: colors.outer, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: colors.core, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const outer: BattleObject3DLike = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.8, 5, 18, 1, true), outerMat);
  const core: BattleObject3DLike = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, 5.2, 14, 1, true), coreMat);
  outer.position.y = 2.5;
  core.position.y = 2.6;
  group.add(outer);
  group.add(core);
  group.position.set(cx, 0, cz);
  group.scale.set(1, 0.02, 1);
  bScene.add(group);

  // loop57: 戦闘終了ガードがなく、仮想時計が止まると rAF が残り続けていた
  // (片付けは呼び出し側 cleanup の dispose 頼み)。同じ戦闘でなければ止める。
  const battleAtPillar = (window as any).battleState;
  let alive = true;
  const dispose = () => {
    if (!alive) return;
    alive = false;
    try {
      bScene.remove(group);
      if (typeof window.disposeModel === 'function') window.disposeModel(group);
    } catch (e) { /* noop */ }
  };
  (function animate() {
    if (!alive) return;
    if (battleAtPillar && (window as any).battleState !== battleAtPillar) { dispose(); return; }
    const t = battleNow() - startAt;
    if (t >= COOP_PHASE.end - COOP_PHASE.gatherFrom) { dispose(); return; }
    const grow = coopEaseOut(t / (COOP_PHASE.gatherEnd - COOP_PHASE.gatherFrom));        // 立ち上がる
    const burstT = (t - (COOP_PHASE.gatherEnd - COOP_PHASE.gatherFrom)) / 700;            // 叩きつけ以降
    if (burstT < 0) {
      // loop49: 横の揺れが叩きつけ直前で0.076残り、弾ける側の等倍へ
      // 1フレームで跳んでいた。立ち上がりの終わりに向けて揺れを消す。
      const pillarWobble = 0.08 * Math.sin(t * 0.03) * (1 - grow);
      group.scale.set(1 + pillarWobble, Math.max(0.02, grow), 1 + pillarWobble);
      outerMat.opacity = 0.7 * grow;
      coreMat.opacity = 0.9 * grow;
    } else {
      const b = coopClamp01(burstT);
      group.scale.set(1 + 1.8 * b, 1 + 0.25 * b, 1 + 1.8 * b);   // 横へ弾ける
      outerMat.opacity = 0.7 * (1 - b);
      coreMat.opacity = 0.9 * (1 - b);
    }
    requestAnimationFrame(animate);
  })();
  return dispose;
}

/* ---------------------------------------------------------
   進行役
--------------------------------------------------------- */

/** 狙う敵: いま狙っている敵(ロックオン/選択中)。生きていなければ最初の生存者 */
function coopPickTarget(lockedTarget: BattleEnemy | null = null): BattleEnemy | null {
  if (!battleState || !battleState.enemies) return null;
  if (lockedTarget && lockedTarget.hp > 0 && battleState.enemies.includes(lockedTarget)) return lockedTarget;
  const alive = battleState.enemies.filter((en: BattleEnemy) => en.hp > 0);
  if (alive.length === 0) return null;
  const cur = (typeof window.currentEnemy === 'function') ? window.currentEnemy() : null;
  return (cur && cur.hp > 0) ? cur : alive[0]!;
}

interface CoopHitRow {
  fighter: Fighter;
  dmg: number;
  crit: boolean;
  /** 傷んだ仲間の症状などで、攻撃が出せなかった/それた */
  blocked: boolean;
  note: string;
}

/**
 * 全員ぶんのダメージを、演出を始める前にまとめて確定させる(途中で敵が倒れても、
 * 合計や内訳がぶれないように)。1人ぶんの式は通常の総攻撃と同じで、属性の相性と自属性ボーナスを掛ける。
 */
function coopPlanDamage(fighters: Fighter[], target: BattleEnemy, element: string, comboMult: number = 1.0): { rows: CoopHitRow[]; sum: number; finisher: number; affinity: number } {
  const enemyElement = target.type.element || 'light';
  const affinityMap = window.ELEMENT_AFFINITY ? window.ELEMENT_AFFINITY[element] : null;
  const affinity = (affinityMap && typeof affinityMap[enemyElement] === 'number') ? affinityMap[enemyElement] : 1.0;
  const stab = COOP_ELEMENT_STAB;
  // 2026/12/08 修正(夜間監査): 下限1.0が単発栄養の弱体設計(fat単発0.78等)を
  // 切り上げて消していたため、下限は安全弁の0.1だけにする
  const cappedComboMult = Math.min(2.50, Math.max(0.1, comboMult));

  const rows: CoopHitRow[] = fighters.map((f) => {
    // 2026/12/13 修正(夜のバグ確認): 実行前に倒れた参加者・腐敗中の参加者は
    // 連携攻撃で攻撃しない。通常総攻撃は PR #281 で倒れた参加者を除いたが、
    // 連携攻撃のダメージ計算には同じ除外が無く、倒れた仲間のダメージが
    // そのまま入っていた。腐敗は通常の行動も実行されない (resolveRound)。
    if (f.hp <= 0) {
      return { fighter: f, dmg: 0, crit: false, blocked: true, note: 'たおれているので 参加できない' };
    }
    if ((f as any).rotting) {
      return { fighter: f, dmg: 0, crit: false, blocked: true, note: '腐敗して うごけない' };
    }
    // 2026/12/16 修正(判断待ち対応): こんらん・おこり・ため・足止めも連携攻撃に参加しない
    if (typeof (window as any).canJoinAllOut === 'function' && !(window as any).canJoinAllOut(f)) {
      return { fighter: f, dmg: 0, crit: false, blocked: true, note: 'うごけなくて 参加できない' };
    }
    const impairment = (typeof window.checkFreshnessImpairment === 'function') ? window.checkFreshnessImpairment(f) : null;
    if (impairment && (impairment.failed || impairment.missed)) {
      return { fighter: f, dmg: 0, crit: false, blocked: true, note: impairment.reasonText || 'ふらふらで うまく うごけない' };
    }
    // 2026/12/10 追加(総攻撃の強さ調整): 1人ぶんに基礎倍率を掛ける。
    // 2026/12/11 変更: 通常総攻撃(1.0)とは分け、連携攻撃専用の COOP_ALL_OUT_BASE_MULT(0.5)を
    // 使う。共通のまま1.0にするとフルコース弱点が序盤ボスを1回で倒し切る水準になるためで、
    // 0.5でも属性相性・自属性・コンボ倍率・フィニッシュが乗るため通常総攻撃より明確に強い
    // (標準ケースで約1.75倍。config.ts の実測コメント参照)。
    const allOutMult = (typeof (window as any).COOP_ALL_OUT_BASE_MULT === 'number') ? (window as any).COOP_ALL_OUT_BASE_MULT : 0.5;
    let dmg = Math.max(1, Math.round((f.atk + Math.random() * 5) * allOutMult));
    if ((f.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (f.atkDebuffMult ?? 1));
    if ((f.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (f.atkBuffMult ?? 1));
    if (typeof window.getFreshnessAtkMult === 'function') dmg = Math.round(dmg * window.getFreshnessAtkMult(f));
    if (typeof window.getPartyFormationBonusMult === 'function') dmg = Math.round(dmg * window.getPartyFormationBonusMult(f));
    dmg = Math.round(dmg * affinity * stab * cappedComboMult);
    const crit = Math.random() < fighterCritChance(f);
    if (crit) dmg = Math.round(dmg * 1.7);
    if ((target.defBuffTurns || 0) > 0) dmg = Math.round(dmg * (target.defBuffMult ?? 1));
    return { fighter: f, dmg: Math.max(1, dmg), crit, blocked: false, note: '' };
  });
  const sum = rows.reduce((acc, r) => acc + r.dmg, 0);
  const finisher = sum > 0 ? Math.max(1, Math.round(sum * COOP_FINISH_BONUS_RATE)) : 0;
  return { rows, sum, finisher, affinity };
}

/**
 * 連携攻撃の実効倍率。プランの dmgMult に、バランスボーナス(胃袋の栄養の種類数による上乗せ)を掛ける。
 * ボーナスは 0 以上しか無いので、実効倍率がプランの倍率を下回ることはない。
 * 最終的な丸めは coopPlanDamage 内の上限(2.50)が担う。
 */
function coopEffectiveComboMult(comboPlan: any, balanced: boolean): number {
  const base = (comboPlan && typeof comboPlan.dmgMult === 'number') ? comboPlan.dmgMult : (balanced ? 1.20 : 1.00);
  const rate = (comboPlan && typeof comboPlan.balanceBonusRate === 'number' && comboPlan.balanceBonusRate > 0)
    ? comboPlan.balanceBonusRate : 0;
  return base * (1 + rate);
}

/** 連携攻撃のあいだ、時刻 ms(開始からの演出時間)になるまで待つ。戦闘が終わっていたら false */
async function coopWaitUntil(start: number, ms: number): Promise<boolean> {
  while (battleState && (battleNow() - start) < ms) {
    await wait(16);
  }
  return !!battleState;
}

function coopSfx(name: string): void {
  const sfx = window.SFX as Record<string, unknown> | undefined;
  if (sfx && typeof sfx[name] === 'function') (sfx[name] as () => void)();
}
function coopElementSfx(name: string, element: string): void {
  // 属性ごとに既存の短いSEを使い分け、連携攻撃の属性が音でも伝わるようにする。
  if (name === 'skillReady') {
    if (element === 'water') { coopSfx('heal'); return; }
    if (element === 'nature') { coopSfx('chargeUp'); return; }
    if (element === 'dark') { coopSfx('chargeUp'); return; }
  }
  coopSfx(name);
}

/**
 * 栄養つき総攻撃(連携攻撃)の実行。executeAllOutAttack から、栄養があるときだけ呼ばれる。
 * 狙うのは「いま狙っている敵」1体への集中攻撃(演出の輪を作るため)。
 */

/* ---------------------------------------------------------
   コンボ効果の適用 (第2段階 2026/11/18 追加)
   演出のフィニッシュ(叩きつけ)後に呼び出す。
   - 敵の攻撃力ダウン: Math.min で既存効果より強い方だけ残す(既存のとくぎには影響なし)
   - 敵の防御力ダウン: 同様に Math.min(※味方・敵で向きが異なる点に注意)
   - 味方攻撃力UP / 防御UP: バフターン上書き
   - 全体HP回復
   - 弱体解除 (atkDebuff / bound をリセット)
   - 弱点ヒット: 弱点栄養と一致したときダメージを強化し、ザコ足止め / ボス攻撃ダウン
   turns パラメータがない場合は 2T をデフォルトとする。
   【注意】味方 defBuffMult 0.8 = 被ダメ20%減 / 敵 defBuffMult 1.15 = 被ダメ15%増 で向きが反対。
--------------------------------------------------------- */
function applyNutrientComboEffects(
  comboPlan: any,
  fighters: Fighter[],
  target: BattleEnemy,
  baseSum: number
): { weaknessHit: boolean; bonusDmg: number; toastMsg: string } {
  if (!comboPlan) return { weaknessHit: false, bonusDmg: 0, toastMsg: '' };

  const turns = (comboPlan.turns != null) ? comboPlan.turns : 2;
  const msgs: string[] = [];

  // --- 味方へのバフ ---
  if (comboPlan.atkBuff) {
    fighters.forEach((f: Fighter) => {
      if (f.hp <= 0) return;
      // 2026/12/02 追加(技ログ): バフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
      const mergedCoopAtkBuff = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(f.atkBuffMult, f.atkBuffTurns, comboPlan.atkBuff, turns, 'higher') : { mult: comboPlan.atkBuff, turns };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(f.name, comboPlan.name, 'atk', f.atkBuffMult, mergedCoopAtkBuff.mult, mergedCoopAtkBuff.turns);
      f.atkBuffMult = mergedCoopAtkBuff.mult;
      f.atkBuffTurns = mergedCoopAtkBuff.turns;
    });
    msgs.push(`味方のこうげきりょくUP(${turns}T)`);
  }
  if (comboPlan.defBuff) {
    fighters.forEach((f: Fighter) => {
      if (f.hp <= 0) return;
      // 2026/12/02 追加(技ログ): バフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
      const mergedCoopDefBuff = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(f.defBuffMult, f.defBuffTurns, comboPlan.defBuff, turns) : { mult: comboPlan.defBuff, turns };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(f.name, comboPlan.name, 'def', f.defBuffMult, mergedCoopDefBuff.mult, mergedCoopDefBuff.turns);
      f.defBuffMult = mergedCoopDefBuff.mult;
      f.defBuffTurns = mergedCoopDefBuff.turns;
    });
    msgs.push(turns === 1 ? '被ダメ半減（1T）' : `味方の防御UP(${turns}T)`);
  }

  // --- 弱体解除 ---
  if (comboPlan.cleanse) {
    fighters.forEach((f: Fighter) => {
      if (f.hp <= 0) return;
      f.atkDebuffMult = 1;
      f.atkDebuffTurns = 0;
      (f as any).bound = false;
      (f as any).boundTurns = 0;
    });
    msgs.push('弱体解除！');
  }

  // --- HP回復 ---
  if (comboPlan.healPct && comboPlan.healPct > 0) {
    fighters.forEach((f: Fighter) => {
      if (f.hp <= 0) return;
      const amount = Math.max(1, Math.round(f.maxHp * comboPlan.healPct));
      const hpBefore = f.hp;
      f.hp = Math.min(f.maxHp, f.hp + amount);
      // 2026/12/02 追加(技ログ): 実際に回復した分だけ数える。OFFなら何もしない。
      if (typeof window !== 'undefined' && typeof window.skillLogRecordHeal === 'function') window.skillLogRecordHeal(f.name, f.name, f.hp - hpBefore, { skill: comboPlan.name });
    });
    msgs.push(`全体HP${Math.round(comboPlan.healPct * 100)}%回復`);
    if (typeof updatePartyPanel === 'function') updatePartyPanel();
  }

  // --- 敵へのデバフ ---
  // 2026/12/10 仕様変更: 対象が倒れている場合は敵側の効果(デバフ・弱点ボーナス)を
  // 付けない。味方へのバフ・回復・弱体解除はコンボの報酬としてそのまま適用する。
  const targetAlive = target.hp > 0;
  // 2026/12/14 修正(朝までのバグ見つけ): 栄養連携のデバフだけステージ12以降の
  // デバフ無効ボスに効いていた。敵デバフ・弱点追加効果は無効判定を通す
  // (味方バフ・回復・弱点ボーナスダメージ自体は従来どおり)。
  const comboDebuffImmune = typeof (window as any).isDebuffImmuneTarget === 'function' && (window as any).isDebuffImmuneTarget(target);
  if (targetAlive && comboPlan.atkDebuff && !comboDebuffImmune) {
    // 既存より強い方(=値が小さい方)だけ残す。既存のとくぎには影響しない。
    const cur = target.atkDebuffMult ?? 1;
    const next = Math.min(cur, comboPlan.atkDebuff);
    // 2026/12/02 追加(技ログ): 実際に強くなったときだけ数える。OFFなら何もしない。
    if (next < cur && typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(target.type.name, comboPlan.name, 'atkDown', cur, next, turns);
    target.atkDebuffMult = next;
    target.atkDebuffTurns = Math.max(target.atkDebuffTurns ?? 0, turns);
    msgs.push(`てきのこうげきりょくダウン（${turns}T）`);
  }
  if (targetAlive && comboPlan.defDebuff && !comboDebuffImmune) {
    // 敵の defBuffMult は 1.15 などで「大きいほど被ダメが増える」(味方と逆)
    // 大きい方を残す(強いデバフを維持する)
    const cur = target.defBuffMult ?? 1;
    const next = Math.max(cur, comboPlan.defDebuff);
    // 2026/12/02 追加(技ログ): 実際に強くなったときだけ数える。OFFなら何もしない。
    if (next > cur && typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(target.type.name, comboPlan.name, 'defDown', cur, next, turns);
    target.defBuffMult = next;
    target.defBuffTurns = Math.max(target.defBuffTurns ?? 0, turns);
    msgs.push(`てきのぼうぎょりょくダウン（${turns}T）`);
  }

  // --- 弱点ヒット判定 ---
  let weaknessHit = false;
  let bonusDmg = 0;
  if (typeof (window as any).getEnemyNutrientWeakness === 'function') {
    const weak: string = (window as any).getEnemyNutrientWeakness(target.type);
    const spent: string[] = comboPlan.nutrientsToSpend || [];
    if (weak && spent.includes(weak)) {
      // 図鑑の栄養メモ用: この敵の弱点をついたことを記録する(初めてのときだけセーブもする)
      // 対象が倒れていても「弱点をついた」事実は記録する(ボーナスダメージだけ付けない)。
      if (typeof window.markWeaknessDiscovered === 'function') {
        if (window.markWeaknessDiscovered(target.type.name) && typeof window.saveGame === 'function') {
          window.saveGame(false);
        }
      }
      if (!targetAlive) {
        // 対象死亡で打ち切った場合は弱点ボーナス・足止めを付けない
      } else {
      weaknessHit = true;
      // 弱点ボーナス: 合計ダメージの25%を追加 (割合は stomach.ts の NUTRIENT_WEAKNESS_BONUS_RATE)
      bonusDmg = Math.max(1, Math.round(baseSum * NUTRIENT_WEAKNESS_BONUS_RATE));
      target.hp -= bonusDmg;
      // 2026/12/02 追加(技ログ): 弱点ヒットの追加ダメージを数える。OFFなら何もしない。
      if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') window.skillLogRecordHit('連携攻撃', target.type.name, bonusDmg, { skill: (comboPlan.name || '連携攻撃') + '（弱点ヒット）' });
      // 2026/11/19 修正: 以前は「protein」など内部名がそのまま表示されていた。何が起きたかを日本語で具体的に出す。
      const weakNameJa = NUTRIENT_NAMES[weak as Nutrient] || weak;
      let weakExtra = '';

      // ザコ: 足止め / ボス: 攻撃力ダウン20%(デバフ無効ボスには付けない)
      if (comboDebuffImmune) {
        // 追加効果なし(ボーナスダメージのみ)
      } else if (target.isBoss) {
        const curD = target.atkDebuffMult ?? 1;
        const nextD = Math.min(curD, 0.80);
        // 2026/12/02 追加(技ログ): 実際に強くなったときだけ数える。OFFなら何もしない。
        if (nextD < curD && typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(target.type.name, comboPlan.name, 'atkDown', curD, nextD, 2);
        target.atkDebuffMult = nextD;
        target.atkDebuffTurns = Math.max(target.atkDebuffTurns ?? 0, 2);
        weakExtra = '＆てきのこうげきりょくダウン（2T）';
      } else {
        (target as any).bound = true;
        weakExtra = '＆てきを足止め！';
      }
      msgs.push(`💥弱点ヒット！ ${weakNameJa}が刺さって +${bonusDmg}ダメージ${weakExtra}`);
      // 2026/12/04 追加(段階1・案4): 初めて弱点を突いた瞬間に、弱点説明の残りを一度だけ出す。
      // 中身はトースト表示で、ターン進行は止めない(stomach.ts の maybeShowWeaknessHitTip)。
      if (typeof window !== 'undefined' && typeof (window as any).maybeShowWeaknessHitTip === 'function') {
        (window as any).maybeShowWeaknessHitTip();
      }
      }
    }
  }

  const toastMsg = msgs.join(' / ');
  return { weaknessHit, bonusDmg, toastMsg };
}
window.applyNutrientComboEffects = applyNutrientComboEffects;

async function executeCoopAttack(fighters: Fighter[], nutrient: Nutrient, balanced: boolean = false, comboPlan?: any, lockedTarget: BattleEnemy | null = null): Promise<void> {
  const element = NUTRIENT_ALLOUT_ELEMENT[nutrient];
  let target = coopPickTarget(lockedTarget);
  // 2026/12/14 修正(リリース前点検): 連携攻撃もアリーナ敵のかばうを素通り
  // していた。開始時に1回だけ対象を寄せ、かばった分は coverMult で軽減する。
  let coopCovered = false;
  let coopCoverer: BattleEnemy | null = null;
  let coopCoveredFrom: BattleEnemy | null = null;
  if (target && typeof window.resolveEnemyCoverTarget === 'function') {
    // 飛び出し・閃光は最初の着弾まで遅らせる(開始時に出すと着弾前に終わる)
    const cov = window.resolveEnemyCoverTarget(target, { deferVisual: true });
    if (cov.target) { target = cov.target; coopCovered = cov.covered; coopCoverer = cov.coverer || null; coopCoveredFrom = cov.coveredFrom || null; }
  }
  let tMesh = target ? ((typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(target) : target.mesh) : null;
  const meshes: (BattleObject3DLike | null)[] = fighters.map((f) => findModelFor(f) || null);
  // 演出に必要なもの(属性・敵・敵のモデル・味方のモデル)が揃っていなければ、いつもの総攻撃にする
  if (!element || !target || !tMesh || meshes.every((m) => !m)) {
    // 特殊総攻撃の準備不足で通常総攻撃へ戻る場合も、最初のロック対象を維持する。
    await executeAllOutAttack(fighters, false, null, target || lockedTarget);
    return;
  }

  // 2026/12/03 追加(cn): 連携攻撃のあいだはロックオン扱いにする(開始時に立て、終了時に元へ戻す)。
  // 「ロック中」表示が targetIdx だけで決まっていたため、表示と実態がずれていた。
  // 総攻撃の進行中フラグもここで立てる(executeAllOutAttack 経由では既に立っているが、
  // 直接呼ばれたときもターゲット変更のガードが効くようにする)。
  const coopPrevLockedOn = battleState ? !!battleState.isLockedOn : false;
  // 2026/12/07 修正: 終了時にロック対象(targetIdx)も開始時点へ戻すため、開始時の敵を控える
  const coopStartEnemy: BattleEnemy | null = battleState ? (battleState.enemies[battleState.targetIdx] || null) : null;
  if (battleState) battleState.isLockedOn = true;
  (window as any).isAllOutAttackInProgress = true;

  // 2026/11/18 変更(消費制 & コンボ対応):
  // コンボプランがある場合はその消費栄養リストを消費し、無ければ単発1つ消費する。
  if (comboPlan && Array.isArray(comboPlan.nutrientsToSpend) && comboPlan.nutrientsToSpend.length > 0) {
    if (typeof consumeNutrient === 'function') {
      comboPlan.nutrientsToSpend.forEach((n: Nutrient) => consumeNutrient(n));
    }
  } else if (typeof consumeNutrient === 'function') {
    consumeNutrient(nutrient);
  }
  const elementName = (window.ELEMENT_NAMES && window.ELEMENT_NAMES[element]) || element;
  const nutrientName = balanced ? 'バランス' : NUTRIENT_NAMES[nutrient];

  updateAllyHpList();
  battleActionVariant = 'wide';
  battleCameraActionLocked = true;
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  if (typeof window.resetAllAllyPoses === 'function') window.resetAllAllyPoses();

  const targetIdxNow = battleState!.enemies.indexOf(target);
  if (targetIdxNow !== -1) battleState!.targetIdx = targetIdxNow;

  const comboMult = coopEffectiveComboMult(comboPlan, balanced);
  const plan = coopPlanDamage(fighters, target, element, comboMult);
  if (coopCovered) {
    const coverMult = ((target as any).coverMult as number) ?? 0.7;
    plan.rows.forEach((row) => { if (!row.blocked && row.dmg > 0) row.dmg = Math.max(1, Math.round(row.dmg * coverMult)); });
    if (plan.finisher > 0) plan.finisher = Math.max(1, Math.round(plan.finisher * coverMult));
  }
  const n = fighters.length;
  let cx = (tMesh.userData.baseX !== undefined) ? tMesh.userData.baseX : tMesh.position.x;
  let cz = (tMesh.userData.baseZ !== undefined) ? tMesh.userData.baseZ : tMesh.position.z;
  const pullback = (typeof window.computeSizePullbackFromEnemyBounds === 'function') ? window.computeSizePullbackFromEnemyBounds() : 0;
  let targetBox: any = null;
  try { targetBox = new THREE.Box3().setFromObject(tMesh); } catch (err) { targetBox = null; }
  const coopGeo = (!targetBox || targetBox.isEmpty())
    ? coopTargetGeometry(0, 0, 0)
    : coopTargetGeometry((targetBox.max.x - targetBox.min.x) / 2, (targetBox.max.z - targetBox.min.z) / 2, targetBox.max.y);
  const ctx: CoopCtx = { cx, cz, pullback, element, motionStyle: (!balanced && comboPlan?.kind === 'single') ? comboPlan.motionStyle : undefined, ...coopGeo };

  const isCombo = comboPlan && comboPlan.kind !== 'single';
  // 2026/12/02 追加(技ログ): 連携攻撃の開始を控える。OFFなら何もしない。
  if (typeof window !== 'undefined' && typeof window.skillLogCoopStart === 'function') window.skillLogCoopStart(isCombo ? comboPlan.name : '連携攻撃', comboPlan);
  if (isCombo) {
    log(`<b>そうこうげき！ 【${escapeHtml(comboPlan.name)}】発動！ （${comboPlan.desc}）</b>`);
  } else {
    log(`<b>そうこうげき！ ${nutrientName}の力で ${elementName}の 連携攻撃！</b>`);
  }

  const start = battleNow();
  // 味方の動き
  meshes.forEach((m, i) => {
    if (!m) return;
    // 参加できない(ひんし・腐敗・ふらふら)味方は飛ばさない。通常総攻撃とそろえる
    if (plan.rows[i] && plan.rows[i].blocked) return;
    const baseScale = m.userData.baseScale || 0.6;
    const baseX = (m.userData.baseX !== undefined) ? m.userData.baseX : m.position.x;
    const baseZ = (m.userData.baseZ !== undefined) ? m.userData.baseZ : m.position.z;
    // loop22: 競合モーションを消してから連携へ(終了後の蘇り防止)
    if (typeof window.cancelOverlayMotionsForMesh === 'function') window.cancelOverlayMotionsForMesh(m);
    if (typeof window.clearCompetingAnimsForDown === 'function') window.clearCompetingAnimsForDown(m);
    else delete m.userData.atkAnim;
    if (typeof window.resetMotionParts === 'function') window.resetMotionParts(m);
    // 攻撃途中で総攻撃へ移っても桜餅の怒表情・腕・花・葉が残らないように戻す
    if (m.userData.isSakuramochi && typeof window.resetSakuramochiParts === 'function') {
      window.resetSakuramochiParts(m);
      if (typeof m.userData.setExpression === 'function') m.userData.setExpression('joy');
    }
    m.userData.coopAnim = { start, ctx: { ...ctx, i, n, baseX, baseZ, baseScale } as CoopAllyCtx };
  });
  // カメラの動き(updateCameraShake が毎フレームこれを見て、位置を決める)
  window.battleCinematic = {
    active: true, start, ctx,
    pos: new THREE.Vector3(), look: new THREE.Vector3(),
  };
  let disposePillar = spawnCoopFirePillar(cx, cz, start + COOP_PHASE.gatherFrom, element);

  const cleanup = () => {
    meshes.forEach((m) => { if (m && m.userData.coopAnim) finishCoopAllyMesh(m); });
    if (window.battleCinematic) window.battleCinematic.active = false;
    window.battleCinematic = null;
    removeCoopBanner();
    removeCoopAnimeFx();
    removeBalancedNutritionBurst();
    disposePillar();
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
    // 2026/12/03 追加(cn): ロック状態を連携攻撃の開始前に戻す(戦闘が終わっていたら何もしない)。
    if (battleState) battleState.isLockedOn = coopPrevLockedOn;
    // 2026/12/07 修正: ロック対象(targetIdx)も開始時点へ戻す。開始時の敵が倒れていたら
    // 次の生存敵へ移し、ロック状態は保つ(通常総攻撃の restorePlayerLock と同じ扱い。2026/12/10)。
    if (battleState && coopStartEnemy) {
      if (coopStartEnemy.hp > 0 && battleState.enemies.indexOf(coopStartEnemy) !== -1) {
        battleState.targetIdx = battleState.enemies.indexOf(coopStartEnemy);
      } else {
        const nextAlive = battleState.enemies.find((en: BattleEnemy) => en.hp > 0);
        if (nextAlive) {
          battleState.targetIdx = battleState.enemies.indexOf(nextAlive);
          // 2026/12/10 修正: 移った先の敵がそのまま固定対象になるため、ロック状態を保つ
          battleState.isLockedOn = true;
        } else {
          battleState.isLockedOn = false;
        }
      }
    }
  };

  // 2026/12/10 仕様変更(ユーザー決定): 的が途中で倒れたら次の敵へ乗り換えず、
  // 連携攻撃はそこで終了する(通常総攻撃と同じ終了条件)。残りの突撃と
  // フィニッシュのダメージは行わない。実際に与えたダメージだけを合計に数える。
  // (2026/12/03 の「複数敵のときだけ生存者へ乗り換える」はこの仕様で置き換えた)
  let appliedSum = 0;
  let appliedFinisher = 0;
  let coopEndedByKill = false;
  // 2026/12/11 追加(とどめのダメージ数字): 撃破処理は演出終了後(7秒後)のため、
  // 乱舞の途中で倒すととどめの数字が倒れる瞬間の1〜3秒前に消えてしまう。
  // とどめのダメージを控えておき、撃破処理の直前に再表示して必ず読めるようにする。
  let coopKillingBlowDmg = 0;
  let coopKillingBlowCrit = false;
  const coopTargetAlive = (): boolean => !!target && target.hp > 0;
  // loop10: 途中の撃で第2形態のモデル差し替えが走ると、残りの撃の反応・
  // 数字・エフェクトが旧モデルへ出ていた。撃ごとに再解決する。
  const refreshCoopMeshes = (): void => {
    if (target && typeof window.enemyMeshFor === 'function') {
      tMesh = window.enemyMeshFor(target) || tMesh;
    }
    fighters.forEach((f, i) => {
      const m = (typeof findModelFor === 'function') ? findModelFor(f) : null;
      if (m) meshes[i] = m;
    });
  };

  // --- 時刻どおりに起こす出来事 ---
  const events: { at: number; run: () => void }[] = [];
  const elementColors: Record<string, string> = { fire: '#ff8a28', nature: '#63d86d', dark: '#b67cff', light: '#ffe36b', water: '#64c9ff' };
  const elementColor = (elementColors[element] || elementColors.fire)!;
  const flashOrange = (peak: number) => { if (typeof window.triggerBattleFlash === 'function') window.triggerBattleFlash(elementColor, peak); };
  const shake = (mag: number) => { if (typeof window.triggerCameraShake === 'function') window.triggerCameraShake(mag); };

  // ため: 技名のバナーと、全員が炎をまとう
  events.push({ at: 0, run: () => {
    const bannerTitle = isCombo ? `${comboPlan.name}！` : (balanced ? 'バランス総攻撃！' : 'そうこうげき！');
    const bannerSub = isCombo ? `${comboPlan.desc} ── ${elementName}の連携攻撃` : `${nutrientName}の力 ── ${elementName}の連携攻撃`;
    const bannerColor = isCombo ? (comboPlan.kind === 'full_course' ? '#ffd34e' : '#ff7a36') : (balanced ? '#ffd34e' : elementColor);
    showCoopBanner(bannerTitle, bannerSub, bannerColor);
    ensureCoopAnimeFx(balanced ? '#ffd34e' : elementColor, element, balanced);
    if (balanced) showBalancedNutritionBurst();
    if (typeof window.triggerSkillBurst === 'function') window.triggerSkillBurst(element);
    coopElementSfx('skillReady', element);
  } });
  [0, 280, 560].forEach((at) => events.push({ at, run: () => {
    meshes.forEach((m) => { if (m && typeof window.spawnElementEffect === 'function') window.spawnElementEffect(m, element, { skill: true, offsetY: 0.3, sourceMesh: m }); });
  } }));
  // 跳躍の合図
  events.push({ at: COOP_PHASE.chargeEnd, run: () => {
    flashOrange(0.25);
    pulseCoopAnimeFx(balanced ? '#ffd34e' : elementColor, false, balanced, element);
    coopElementSfx('chargeUp', element);
  } });

  if (coopCovered && coopCoverer) {
    events.push({ at: coopStrikeImpactAt(0, fighters.length), run: () => {
      const coverMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(coopCoverer) : coopCoverer!.mesh;
      const coveredMesh = coopCoveredFrom ? ((typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(coopCoveredFrom) : coopCoveredFrom.mesh) : null;
      if (coverMesh && typeof window.flashStanceShield === 'function') window.flashStanceShield(coverMesh);
      if (coverMesh && typeof window.playCoverStepMotion === 'function') window.playCoverStepMotion(coverMesh, coveredMesh);
    } });
  }

  // 乱舞: 1人ずつの突撃。踏み込みの風切り音 → 当たる瞬間にダメージを入れる
  plan.rows.forEach((row, i) => {
    // 2026/12/11 修正(音の仕上げ): 突撃は全員が刀音(thrust)だったため、体の動きの風切り音にそろえた
    // 2026/12/16 修正: 前の突撃で的が倒れていたら、残りの突撃音も出さない
    // (ダメージは止まっていたが、音だけ残って当たっているように聞こえていた)。
    // 2026/12/17 修正(夜間点検): 参加できない・途中で倒れた参加者は
    // 突撃音も出さない(ダメージだけ止まって音が残っていた)。
    events.push({ at: coopStrikeStart(i, n) + 40, run: () => { if (!coopTargetAlive()) { coopEndedByKill = true; return; } if (row.blocked || row.fighter.hp <= 0) return; if (window.SFX && typeof window.SFX.attack === 'function') window.SFX.attack('normal'); } });
    events.push({ at: coopStrikeImpactAt(i, n), run: () => {
      // 2026/12/10 仕様変更: 前の突撃で的が倒れていたら、乗り換えずにここで終了する。
      if (!coopTargetAlive()) { coopEndedByKill = true; return; }
      if (row.blocked) {
        log(`<span style="color:#a08a3a;">${escapeHtml(row.fighter.name)} は ${row.note}</span>`);
        return;
      }
      // 2026/12/17 修正(夜間点検): 計画後に倒れた参加者は攻撃しない。
      // 通常総攻撃は1人ごとに生存を見ていたが、連携攻撃は計画時の
      // ダメージをそのまま当てていた(とげ反撃等で途中で倒れた場合)。
      if (row.fighter.hp <= 0) {
        log(`<span style="color:#a08a3a;">${escapeHtml(row.fighter.name)} は たおれているので 参加できない</span>`);
        return;
      }
      refreshCoopMeshes();
      target.hp -= row.dmg;
      appliedSum += row.dmg;
      // 2026/12/02 追加(技ログ): 連携攻撃は logDamage を通らないので、ここで技ごとに数える。OFFなら何もしない。
      if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') window.skillLogRecordHit(row.fighter.name, target.type.name, row.dmg, { crit: row.crit, skill: (comboPlan && comboPlan.name) || '連携攻撃' });
      if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(tMesh, { big: false, damage: row.dmg, critical: row.crit, weakness: plan.affinity > 1.0, sourceMesh: meshes[i] || null });
      if (typeof window.spawnElementEffect === 'function') window.spawnElementEffect(tMesh, element, { skill: true, sourceMesh: meshes[i] || null });
      if (target.hp <= 0) { coopKillingBlowDmg = row.dmg; coopKillingBlowCrit = row.crit; }
      if (typeof window.showDamagePopup === 'function') window.showDamagePopup(row.dmg, plan.affinity > 1.0, false, 'enemy', row.crit, tMesh, false, plan.affinity > 1.0 ? 'weak' : '', '', target.hp <= 0);
      shake(0.14);
      // 2026/12/14 修正(リリース前点検): 連携攻撃にとげ反撃・反撃の構えが
      // 未配線だった(仕様コメントは連携攻撃でも発動と明記)。1撃ごとに判定する。
      if (typeof window.maybeUrchinThornCounterOnEnemyHit === 'function') window.maybeUrchinThornCounterOnEnemyHit(target, row.fighter);
      if (typeof window.maybeEnemyCounterStanceAttack === 'function') window.maybeEnemyCounterStanceAttack(target, row.fighter);
      flashOrange(0.28);
      pulseCoopAnimeFx(balanced ? '#ffd34e' : elementColor, false, balanced, element);
      // 2026/12/09 修正(音の重なり・横展開): 打撃音は triggerHitReaction(通常)と
      // showDamagePopup 経由の会心音(会心時)で既に鳴っている。ここで hit/critHit を
      // 重ねると二重に鳴るため鳴らさない(通常戦闘の総攻撃と同じ形)。
      updateHpBar();
    } });
  });

  // 集結: 炎の柱が立つ
  // 2026/12/16 修正: 乱舞で的が倒れていたら集結の閃光・音・属性エフェクトも出さない
  // (フィニッシュのダメージは止まっていたが、倒れた的への演出だけ残っていた)。
  events.push({ at: COOP_PHASE.gatherFrom, run: () => {
    if (!coopTargetAlive()) { coopEndedByKill = true; disposePillar(); return; }
    flashOrange(0.3);
    pulseCoopAnimeFx(balanced ? '#ffd34e' : elementColor, false, balanced, element);
    coopElementSfx('skillReady', element);
  } });
  [0, 300, 600].forEach((d) => events.push({ at: COOP_PHASE.gatherFrom + d, run: () => {
    if (!coopTargetAlive()) { coopEndedByKill = true; return; }
    refreshCoopMeshes();
    if (typeof window.spawnElementEffect === 'function') window.spawnElementEffect(tMesh, element, { skill: true, offsetY: 0.2, sourceMesh: meshes[0] || null });
  } }));

  // 叩きつけ: フィニッシュ
  events.push({ at: COOP_PHASE.gatherEnd + 100, run: () => {
    // 2026/12/10 仕様変更: 乱舞で的が倒れていたら、フィニッシュは行わない(乗り換えない)。
    if (!coopTargetAlive()) { coopEndedByKill = true; return; }
    if (balanced) shatterBalancedNutritionBurst();
    // 2026/12/17 修正(夜間点検): 参加者全員が途中で倒れていたら
    // フィニッシュも出さない(倒れた参加者だけの締めになっていた)。
    const finisherAlive = plan.rows.some((row) => !row.blocked && row.fighter.hp > 0);
    refreshCoopMeshes();
    if (plan.finisher > 0 && finisherAlive) {
      target.hp -= plan.finisher;
      appliedFinisher = plan.finisher;
      if (target.hp <= 0) { coopKillingBlowDmg = plan.finisher; coopKillingBlowCrit = false; }
      if (typeof window.showDamagePopup === 'function') window.showDamagePopup(plan.finisher, true, false, 'enemy', false, tMesh, false, '', '', target.hp <= 0);
      updateHpBar();
    }
    if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(tMesh, { big: true, sourceMesh: meshes[0] || null });
    for (let k = 0; k < 3; k++) {
      if (typeof window.spawnElementEffect === 'function') window.spawnElementEffect(tMesh, element, { skill: true, offsetY: 0.15 + k * 0.25, sourceMesh: meshes[0] || null });
    }
    if (typeof window.triggerShockwave === 'function') window.triggerShockwave();
    shake(0.45);
    if (typeof window.triggerBattleFlash === 'function') window.triggerBattleFlash(elementColor, 0.85);
    pulseCoopAnimeFx(balanced ? '#ffd34e' : elementColor, true, balanced, element);
    // 2026/12/09 修正(音の重なり・横展開): 大きな打撃音は triggerHitReaction(big)が
    // 既に鳴らしているため、ここでは重ねない。締めの allOutFinish だけ鳴らす。
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.allOutFinish === 'function') window.SFX.allOutFinish();
  } });

  events.sort((a, b) => a.at - b.at);
  for (const ev of events) {
    if (!(await coopWaitUntil(start, ev.at))) { cleanup(); (window as any).isAllOutAttackInProgress = false; return; }
    ev.run();
  }
  if (!(await coopWaitUntil(start, COOP_PHASE.end))) { cleanup(); (window as any).isAllOutAttackInProgress = false; return; }
  cleanup();

  // --- 後片付けと結果 ---
  // コンボ効果(バフ/デバフ/回復/弱点) を演出終了後に適用する
  let bonusDmg = 0;
  let weaknessHit = false;
  // 2026/11/19 修正: 以前はコンボのときだけ呼んでいたため、単発の連携攻撃で弱点の栄養を使っても
  // 弱点ヒットが起きなかった(画面には「弱点で大ダメージ」と出ていたのに)。単発でも弱点判定をする。
  if (coopEndedByKill) log('対象を たおした！ れんけいこうげきは ここまで！');
  if (comboPlan && typeof applyNutrientComboEffects === 'function') {
    // 2026/12/10 仕様変更: 弱点ボーナスの土台は「実際に与えたダメージ」にする
    // (対象死亡で打ち切った分は数えない)。
    const fx = applyNutrientComboEffects(comboPlan, fighters, target, appliedSum + appliedFinisher);
    bonusDmg = fx.bonusDmg;
    weaknessHit = fx.weaknessHit;
    if (fx.toastMsg && typeof window.showToast === 'function') {
      window.showToast(fx.toastMsg);
    }
    // 2026/12/09 追加(迫力): げんきブースト(攻撃UP)が掛かった味方全員に、
    // そのキャラの色の輪と光を出して「強くなった」ことが見えるようにする
    if (comboPlan.atkBuff) {
      try {
        fighters.forEach((f: Fighter, i: number) => {
          const m = meshes[i];
          if (!m || f.hp <= 0) return;
          if (typeof (window as any).spawnImpactBurstFX === 'function') (window as any).spawnImpactBurstFX(m, { element: 'light', big: true, sourceMesh: m });
          if (typeof (window as any).spawnSupportSkillEffect === 'function') (window as any).spawnSupportSkillEffect(m, 'light', 'buff');
        });
        if (typeof window.triggerBattleFlash === 'function') window.triggerBattleFlash('#ffd36b', 0.35);
      } catch (e) { /* 演出失敗時も処理は継続 */ }
    }
    if (bonusDmg > 0) {
      if (target.hp <= 0) { coopKillingBlowDmg = bonusDmg; coopKillingBlowCrit = false; }
      if (typeof window.showDamagePopup === 'function') window.showDamagePopup(bonusDmg, true, false, 'enemy', false, tMesh, false, '', '', target.hp <= 0);
      updateHpBar();
    }
    // 弱点ヒットの瞬間に「弱点！」の演出表示を出す(ダメージ数字と同じ見せ方。文章は出さない)
    if (weaknessHit && typeof window.showDamagePopup === 'function') {
      window.showDamagePopup('弱点！', true, false, 'enemy', false, tMesh, false, 'weak');
    }
    updateAllyHpList();
  }

  // 2026/12/10 仕様変更: 合計は実際に与えたダメージだけを数える(打ち切り分は含めない)。
  const total = appliedSum + appliedFinisher + bonusDmg;
  const affinityText = plan.affinity > 1.0 ? '（こうかばつぐん）' : plan.affinity < 1.0 ? '（いまひとつ）' : '';
  const weaknessText = weaknessHit ? ` 【💥弱点ヒット！ +${bonusDmg}】` : '';
  if (typeof window.setBattleActionStatus === 'function') {
    window.setBattleActionStatus(`<b>なかまみんなで攻撃！：合計 ${total} ダメージ</b>${affinityText}${weaknessText}`, 'result');
  }

  if (!battleState) { (window as any).isAllOutAttackInProgress = false; return; }
  // 2026/12/11 追加(とどめのダメージ数字): 倒れる瞬間に、控えておいたとどめの
  // ダメージを大きく再表示する(前のとどめ数字は showDamagePopup 側で置き換わる)。
  if (target.hp <= 0 && coopKillingBlowDmg > 0 && typeof window.showDamagePopup === 'function') {
    window.showDamagePopup(coopKillingBlowDmg, true, false, 'enemy', coopKillingBlowCrit, tMesh, false, '', '', true);
  }
  if (target.hp <= 0) handleEnemyDefeated(target);
  // 2026/12/04 追加(全面点検): 演出中に的が倒れて生存者へ乗り換えた場合、乗り換え前の的は
  // 上の対象から外れ、撃破処理(報酬・除去・勝利判定)が呼ばれないまま HP負数で
  // battleState.enemies に残り続けていた。その状態では残りの敵を全て倒しても勝利に
  // ならず、ラウンド側も「生きている敵がいない」ため行動が実行されず、戦闘が永遠に
  // 終わらない詰み状態になる。演出の終わりに、倒れた敵が残っていれば全て処理する。
  if (battleState) {
    for (const e of [...battleState.enemies]) {
      if (!battleState) break;
      if (e.hp <= 0 && !(e as any).defeatHandled) handleEnemyDefeated(e);
    }
  }
  if (!battleState || battleState.enemies.length === 0) {
    await wait(200);
  }
  (window as any).isAllOutAttackInProgress = false;
}

window.executeCoopAttack = executeCoopAttack;
