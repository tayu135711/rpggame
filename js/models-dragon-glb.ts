/* =========================================================
   models-dragon-glb.ts — ステージ16裏ボス「おこげ龍」のGLBモデル
   (2026/12/13 追加。仕様: 2026-12-13-dragon-glb-spec.md)

   素材: "Low Poly Dragon" by bocdagla
         (https://bocdagla.itch.io/low-poly-dragon), CC BY.
         大きさ・色などの改変あり
   ファイル: images/models/dragon/dragon.glb (骨あり・アニメーション6本)
     Attack / AttackPose / Flying_loop / GroundToFly / Idle_loop /
     Walk_menacing_loop。テクスチャはパレット方式(埋め込み)。

   作法 (models-blocky-hero.ts と同じ):
   - 遅延読み込み(ステージ16のボスの間に入った時点で先読み)。
     読み込み前・失敗時は手組みモデル(龍のひげ飴の精の色替え)で
     その場をしのぎ、読み込めたら外側のGroupの中身だけ差し替える。
     外側Groupの同一性・倍率・位置は戦闘/フィールド側が持つので壊さない。
   - 外側は既存の戦闘モーション(atkAnim等)が動かし、内側の骨は
     AnimationMixer が動かす。待機は Flying_loop(空中でうねる)、
     攻撃は Attack、必殺は AttackPose→Attack の順で見せる。
   - 複数体でも骨が混ざらないよう、SkeletonUtils.clone 相当の
     骨の張り替え複製を自前で行う(vendorにSkeletonUtilsが無いため)。
   - マテリアルは個体ごとにクローンする(色替え・被弾フラッシュ対策)。
   - Mixerの時間は戦闘中は battleNow()(ヒットストップ/スローモーション
     同期)、フィールドでは実時間で進める。
   - 色空間: GLTFLoaderが baseColor テクスチャに sRGB を付ける。
     レンダラーは LinearEncoding のため既存GLB(Blocky)と同じ見え方に
     そろえる。パレットの色にじみ防止に NearestFilter を付ける。
   - 色 (2026/12/13 修正): 「色がない」見え方の主因は、輪郭線の仕上げ
     (enhanceCharacterModel)が骨なし複製を作り、bind pose の黒い塊が
     動く龍の上に残っていたこと。skipCharacterPolish で付けない。
     あわせて素材パレットの大半を占める暗い紫(30,22,60)と一律の橙色の
     自己発光で部位の色分けが潰れていたため、パレットの色ごとに飴らしい
     明るい色へ置き換えたテクスチャを作り、同じ絵を emissiveMap にも
     使って暗い場所でも部位ごとの色が残るようにする(改変。クレジットの
     「色などの改変あり」に含む)。
========================================================= */

const DRAGON_GLB_URL = 'images/models/dragon/dragon.glb';
const DRAGON_TYPE_NAME = 'おこげ龍';
// 戦闘画面での目標身長と横幅上限(おにぎりロードの巨大化と同じ考え方)。
// 通常ボスの決まり(高さ2.35・幅2.15)だと長い胴体が潰れて小さく見えるため、
// 裏ボス専用に大きくする。カメラは battleGiantBossHeight 経由で少し引く。
// 2026/12/15 修正(実機感想): 高さ5.0・幅6.8では横カットで翼がコマンド側まで
// 広がって敵とコマンドを隠していたため、高さ3.4・幅4.6へ縮めた。
// ロックゴーレム(高さ2.6)よりは大きく、おにぎりロード(高さ4.3)より小さい。
// 数値・攻撃時間・当たる瞬間は不変。
const DRAGON_BATTLE_HEIGHT = 3.4;
const DRAGON_BATTLE_SPAN = 4.6;
// 2026/12/15 追加: モデル生成時の正規化高さ(ロックゴーレムの
// STONE_GOLEM_HEIGHT=2.3 と同じ考え方)。素材の素の寸法は高さ約10.4・
// 奥行き約11.5と大きく、正規化しないとレベルアップ/図鑑/編成の撮影
// (party.ts の frameIconCamera、カメラ遠面20)で撮影距離が遠面を超えて
// 龍が写らなかった。味方時・対戦時の倍率クランプでも巨大化していた。
// 生成時に高さ2.3へそろえ、中心を原点に合わせることで、戦闘側は
// DRAGON_BATTLE_HEIGHT への倍率だけで大きさを決められる。
const DRAGON_MODEL_HEIGHT = 2.3;

// 2026/12/16 ユーザー依頼: 羽根のモーションをもっとゆっくりにして威厳を出す。
// クリップごとの再生速度倍率。待機・飛行・歩行・構え・飛び立ちを大きく
// ゆっくりし、速い刻みをなくす。Attack だけは着弾時刻(当たる瞬間)を
// 守るため 1 のまま(構え AttackPose 側を遅くして重さを出す)。
// 周期の目安: Flying_loop 1.67秒→約3.0秒、Idle_loop 5秒→約6.7秒、
// Walk_menacing_loop 1.67秒→約2.2秒(場面側の指定速度にさらに掛かる)。
const DRAGON_MOTION_PACE: Record<string, number> = {
  Flying_loop: 0.55,
  Idle_loop: 0.75,
  Walk_menacing_loop: 0.75,
  GroundToFly: 0.8,
  AttackPose: 0.85,
  Attack: 1,
};
// reduced-motion では常駐ループをさらに落とし、大きな動きを抑える。
const DRAGON_REDUCED_PACE = 0.75;
function dragonReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function dragonClipPace(clipName: string, loop: boolean): number {
  const base = DRAGON_MOTION_PACE[clipName] ?? 1;
  return (loop && dragonReducedMotion()) ? base * DRAGON_REDUCED_PACE : base;
}

// 龍デバフ咆哮の専用モーション時間軸(2026/12/16 追加)。
// 効果適用は battle-ui.ts の wait(850) の後。wait は実時間を
// BATTLE_PACE_MULT(1.15/0.75)倍し battleNow は0.75倍速で進むため、
// battleNow 上の到着時刻は 850×1.15=977.5ms。赤い気配の粒子は
// この時刻に各味方へ到着し、既存のデバフ輪・反応・効果適用と一致する。
// クリップ尺(AttackPose 0.55倍速・900msで待機へ)と効果適用時刻は不変。
const DRAGON_DEBUFF_MOTION = {
  startMs: 0,          // 咆哮開始
  poseMs: 260,         // 構えの山(亀裂)。沈黙は bindPoseMs までゆっくり畳む
  bindPoseMs: 520,
  waveLaunchMs: 300,   // 口元から赤い気配が飛び始める
  clipReturnMs: 900,   // 既存どおり待機クリップへ戻る
  arrivalMs: 977.5,    // 粒子到着=効果適用(wait(850)×1.15)
  endMs: 1250,         // 余韻の終わり(姿勢と粒子が消える)
  particleCap: 16,     // 支援演出の粒子上限内
  particlesPerAlly: 4,
  reducedParticlesPerAlly: 2,
  reducedAmp: 0.45,    // reduced-motion時の翼・頭の振幅
};

/**
 * 咆哮の種類ごとの姿勢(経過ms→頭・首・翼の加算量)。
 * 飴の亀裂(defDown): 頭を高く上げ翼を大きく広げる。
 * 飴の沈黙(bind): 頭を低く前に出し、翼をゆっくり畳む方向へ寄せる。
 * 逆鱗・登場(awaken): 従来の頭上げに翼の開きを少し足す。
 * wing は左右で符号を反転して加算する量(正=広げる)。
 */
function dragonDebuffPoseAt(kind: string, elapsedMs: number, reducedMotion: boolean = false):
    { k: number; headX: number; neckX: number; wing: number } {
  const M = DRAGON_DEBUFF_MOTION;
  const smooth = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
  const riseMs = kind === 'bind' ? M.bindPoseMs : M.poseMs;
  const k = smooth(elapsedMs / riseMs)
    * (1 - smooth((elapsedMs - M.arrivalMs) / (M.endMs - M.arrivalMs)));
  const amp = (reducedMotion ? M.reducedAmp : 1) * k;
  if (kind === 'bind') return { k, headX: 0.42 * amp, neckX: 0.22 * amp, wing: -0.14 * amp };
  if (kind === 'defDown') return { k, headX: -0.55 * amp, neckX: -0.30 * amp, wing: 0.16 * amp };
  return { k, headX: -0.55 * amp, neckX: -0.30 * amp, wing: 0.12 * amp };
}

// 背骨・胴・尾の遅れ追従(しなり)(2026/12/18 ユーザー依頼)。
// 頭の動き(咆哮・溜め・攻撃・待機の息)を駆動信号にし、首→胸→胴→
// 腰→尾の節ごとに時定数を大きくした低域通過で遅れて追従させる。
// 既存クリップの回転へ小さく加算する補助演出で、クリップ自体・
// 攻撃時間・当たる瞬間・数値は変えない。羽の付け根/中関節には触れない。
// gain の合計は約0.86で、駆動が最大級(咆哮の頭上げ-0.55)でも
// 全節合計の曲がりは約0.47radに収まり、長い胴が折れて見えない。
const DRAGON_SPINE_SEGMENTS: Array<{ name: string; alt: string; tauMs: number; gain: number; swayGain: number }> = [
  { name: 'Body003', alt: 'Body.003', tauMs: 70, gain: 0.06, swayGain: 0 },
  { name: 'Body002', alt: 'Body.002', tauMs: 130, gain: 0.10, swayGain: 0 },
  { name: 'Body', alt: 'Body', tauMs: 210, gain: 0.07, swayGain: 0.01 },
  { name: 'Body001', alt: 'Body.001', tauMs: 290, gain: 0.06, swayGain: 0.02 },
  { name: 'Tail', alt: 'Tail', tauMs: 370, gain: 0.07, swayGain: 0.03 },
  { name: 'Tail001', alt: 'Tail.001', tauMs: 450, gain: 0.08, swayGain: 0.04 },
  { name: 'Tail002', alt: 'Tail.002', tauMs: 530, gain: 0.09, swayGain: 0.05 },
  { name: 'Tail003', alt: 'Tail.003', tauMs: 610, gain: 0.10, swayGain: 0.06 },
  { name: 'Tail004', alt: 'Tail.004', tauMs: 690, gain: 0.11, swayGain: 0.07 },
  { name: 'TailTip', alt: 'Tail.Tip', tauMs: 770, gain: 0.12, swayGain: 0.08 },
];
const DRAGON_SPINE_REDUCED_AMP = 0.35;

/**
 * しなりの駆動信号(頭の前後方向の動き。負=頭上げ/引き、正=前へ出す)。
 * 咆哮・溜めは既存の頭ポーズ量をそのまま使い、攻撃は進行度から
 * 構え(引く)→着弾(前へ出す)の山を作る。何もしていないときは
 * 待機の息(周期約6秒)に合わせた小さなうねりを駆動にする。
 */
function dragonSpineDriveAt(opts: {
  nowMs: number; roaring: boolean; roarHeadX: number; charging: boolean;
  atkType?: string | null; atkProgress?: number | null; hitElapsedMs?: number | null;
  groundIdle?: boolean; defeated?: boolean;
}): number {
  if (opts.defeated) return 0;
  const idle = Math.sin(opts.nowMs / 950) * (opts.groundIdle ? 0.12 : 0.20);
  let drive = idle;
  if (opts.roaring) {
    drive = opts.roarHeadX + idle * 0.3;
  } else if (opts.charging) {
    drive = 0.35 + idle * 0.3;
  } else if (typeof opts.atkProgress === 'number' && opts.atkProgress >= 0 && opts.atkProgress <= 1) {
    const p = opts.atkProgress;
    if (opts.atkType === 'breath') {
      // ブレス: 溜めで引き(-0.35)、着弾0.42付近で前へ出す(+0.40)
      drive = p < 0.42
        ? -0.35 * Math.sin((p / 0.42) * Math.PI * 0.5)
        : 0.40 * Math.sin(((p - 0.42) / 0.58) * Math.PI);
    } else if (opts.atkType === 'dragonClaw') {
      // 爪: 構え0.28まで引き、着弾0.6で前へ出す山
      drive = p < 0.28
        ? -0.25 * Math.sin((p / 0.28) * Math.PI * 0.5)
        : 0.45 * Math.sin(((p - 0.28) / 0.72) * Math.PI);
    } else {
      drive = 0.35 * Math.sin(p * Math.PI);
    }
    drive += idle * 0.2;
  }
  // 被弾ののけぞりは頭が後ろへ引かれる向きに短く重ねる
  if (typeof opts.hitElapsedMs === 'number' && opts.hitElapsedMs >= 0 && opts.hitElapsedMs < 600) {
    drive += -0.35 * Math.exp(-opts.hitElapsedMs / 180);
  }
  return drive;
}

/**
 * 節ごとの遅れ追従を1フレーム進める。states は節ごとの遅れた駆動値で、
 * 時定数 tauMs が大きい節(尾先)ほど遅れてついてくる。
 * 戻り値 offsets は各節の骨へ加算する回転量(rad)。
 */
function dragonSpineStep(states: number[], drive: number, dtMs: number, ampScale: number = 1):
    { states: number[]; offsets: number[] } {
  const nextStates: number[] = [];
  const offsets: number[] = [];
  DRAGON_SPINE_SEGMENTS.forEach((seg, i) => {
    const prev = typeof states[i] === 'number' ? states[i] : 0;
    const alpha = dtMs > 0 ? 1 - Math.exp(-dtMs / seg.tauMs) : 0;
    const state = prev + (drive - prev) * alpha;
    nextStates.push(state);
    offsets.push(state * seg.gain * ampScale);
  });
  return { states: nextStates, offsets };
}

interface DragonGlbAsset {
  scene: any;
  animations: any[];
}

// 素材パレット(4x4)の色 → おこげ龍の色。
// 2026/12/16 ユーザー決定: 色候補3案からB案「焦げ黒×炎」に固定。
// 焦げ茶黒の胴体に橙の腹と炎色の翼膜・棘、頭部は薄い金。
// 黒い体に赤い飴のひび割れが光る感じで、自己発光は0.64に抑えて
// 陰影と艶(roughness 0.34)を残す。目は金色系で赤くしない。
// 切り替え(localStorage)は決定に伴い除去した。
const DRAGON_COLOR = {
  label: '焦げ黒×炎',
  palette: {
    '30,22,60': [92, 60, 46],      // 胴体・翼の主色(焦げ茶黒)
    '70,120,81': [255, 128, 52],   // 腹・脚まわり(橙)
    '113,193,131': [255, 70, 42],  // 翼膜・棘まわり(炎色)
    '120,74,61': [30, 20, 18],     // 足先(焦げ黒)
    '237,147,122': [255, 216, 124],// 頭部の差し色(薄い金。目は赤くしない)
  } as Record<string, [number, number, number]>,
  emissiveIntensity: 0.64, roughness: 0.34,
  outlineColor: 0x180c08, accentColor: 0xff7a30,
  // 手組みフォールバックの色倍率(GLBのB案と跳ばない焦げ茶黒寄り)
  fallbackTint: [0.55, 0.38, 0.34] as [number, number, number],
  fallbackEmissiveIntensity: 0.4,
};
const DRAGON_PALETTE_RECOLOR = DRAGON_COLOR.palette;
let dragonPaletteTexture: any = null;

/**
 * 素材のパレット画像を色替えしたテクスチャを作る(1回だけ)。
 * 知らない色は明るく持ち上げて残すので、素材が変わっても黒く沈まない。
 * 失敗したら null を返し、元のテクスチャをそのまま使う。
 */
function recolorDragonPalette(sourceMap: any): any {
  if (dragonPaletteTexture) return dragonPaletteTexture;
  try {
    const img = sourceMap && sourceMap.image;
    if (!img || !img.width || !img.height || typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const hit = DRAGON_PALETTE_RECOLOR[`${px[i]},${px[i + 1]},${px[i + 2]}`];
      if (hit) {
        px[i] = hit[0]; px[i + 1] = hit[1]; px[i + 2] = hit[2];
      } else {
        px[i] = Math.min(255, Math.round(px[i] * 2.1 + 44));
        px[i + 1] = Math.min(255, Math.round(px[i + 1] * 2.1 + 44));
        px[i + 2] = Math.min(255, Math.round(px[i + 2] * 2.1 + 44));
      }
    }
    ctx.putImageData(data, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = sourceMap.flipY;
    tex.encoding = sourceMap.encoding;
    tex.wrapS = sourceMap.wrapS;
    tex.wrapT = sourceMap.wrapT;
    tex.magFilter = THREE.NearestFilter; // パレットの色にじみ防止
    tex.minFilter = THREE.NearestFilter; // 遠景でも色が平均化して濁らない
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    dragonPaletteTexture = tex;
    return tex;
  } catch (e) {
    return null;
  }
}

let dragonGlbAsset: DragonGlbAsset | null = null;
let dragonGlbLoadPromise: Promise<DragonGlbAsset | null> | null = null;
let dragonGlbFailed = false;
// 読み込み前に作られたモデル(中身差し替え待ち)
const dragonPendingModels = new Set<any>();

/** GLBを読み込む(1回だけ)。失敗したら null を返し、手組みモデルで続行する。 */
function preloadDragonGlb(): Promise<DragonGlbAsset | null> {
  if (dragonGlbAsset) { flushDragonPendingModels(); return Promise.resolve(dragonGlbAsset); }
  if (dragonGlbFailed) return Promise.resolve(null);
  if (dragonGlbLoadPromise) return dragonGlbLoadPromise;
  dragonGlbLoadPromise = new Promise((resolve) => {
    try {
      const loader = new THREE.GLTFLoader();
      loader.load(DRAGON_GLB_URL, (gltf: any) => {
        // 2026/12/18 修正(GLB読み込み失敗点検): scene の無い壊れた成功応答は
        // 失敗扱いにして手組みモデルのまま続ける。読み込み後の処理に失敗しても、
        // 未処理の例外で固まらず手組み姿で続ける。
        try {
          if (!gltf || !gltf.scene) {
            dragonGlbFailed = true;
            dragonPendingModels.clear();
            resolve(null);
            return;
          }
          dragonGlbAsset = { scene: gltf.scene, animations: gltf.animations || [] };
        } catch (_e) {
          dragonGlbAsset = null;
          dragonGlbFailed = true;
          dragonPendingModels.clear();
          resolve(null);
          return;
        }
        // 待っていたモデルへ中身を差し替える。ただし戦闘中は差し替えない
        // (2026/12/13 ユーザー確認: 間に合わなければ最後まで手組みモデルの
        // まま戦う)。戦闘モデルはそのまま残し、次に作るモデルからGLBになる。
        // 差し替え側の例外で素材自体を使えなくしたり待ち合わせを固めたりしない。
        try { flushDragonPendingModels(); } catch (_e) {
          // 差し替えに失敗した待ちモデルは手組みのまま。素材自体は次回から使える
          dragonPendingModels.clear();
        }
        resolve(dragonGlbAsset);
      }, undefined, () => {
        dragonGlbFailed = true;
        dragonPendingModels.clear();
        resolve(null);
      });
    } catch (e) {
      if (dragonGlbAsset) { resolve(dragonGlbAsset); return; }
      dragonGlbFailed = true;
      dragonPendingModels.clear();
      resolve(null);
    }
  });
  return dragonGlbLoadPromise;
}

/**
 * 読み込み待ちモデルへGLBを取り付ける。戦闘中は一切差し替えない:
 * 戦闘モデル(battleIdleLife付き)は手組みのまま最後まで戦い、
 * フィールドモデルも戦闘が終わるまで待つ。
 */
function flushDragonPendingModels(): void {
  if (!dragonGlbAsset || dragonPendingModels.size === 0) return;
  const inBattle = typeof window.battleState !== 'undefined' && !!window.battleState;
  if (inBattle) return;
  dragonPendingModels.forEach((model) => {
    // 1体の差し替え失敗で残りの差し替えまで止めない(失敗した体は手組み姿のまま)。
    try {
      if (!model.userData.battleIdleLife) attachDragonGlb(model, true); // loop11: 寸法由来の値が古い印を付ける
    } catch (_e) { /* noop */ }
  });
  dragonPendingModels.clear();
}
if (typeof window !== 'undefined') (window as any).flushDragonPendingModels = flushDragonPendingModels;
/** loop11: 龍GLBが届いているか(常駐表示の寸法作り直し判定用) */
function isDragonAssetReady(): boolean { return !!dragonGlbAsset; }
if (typeof window !== 'undefined') (window as any).isDragonAssetReady = isDragonAssetReady;

/**
 * SkeletonUtils.clone 相当: 骨(SkinnedMeshのskeleton)を複製側の骨へ
 * 張り替えて複製する。これをしないと複数体の龍が同じ骨を共有して
 * 1体の動きに全員が引っ張られる。
 */
function cloneDragonScene(source: any): any {
  const clone = source.clone(true);
  const sourceBones: any[] = [];
  const cloneBones: any[] = [];
  source.traverse((node: any) => { if (node.isBone) sourceBones.push(node); });
  clone.traverse((node: any) => { if (node.isBone) cloneBones.push(node); });
  const boneMap = new Map<any, any>();
  sourceBones.forEach((bone, i) => { if (cloneBones[i]) boneMap.set(bone, cloneBones[i]); });
  clone.traverse((node: any) => {
    if (node.isSkinnedMesh && node.skeleton) {
      const bones = node.skeleton.bones.map((b: any) => boneMap.get(b) || b);
      node.bind(new THREE.Skeleton(bones, node.skeleton.boneInverses), node.matrixWorld);
    }
    // マテリアルは個体ごとにクローン(被弾フラッシュ・色替えが他個体へ漏れない)
    if (node.isMesh && node.material) {
      node.material = Array.isArray(node.material)
        ? node.material.map((m: any) => m.clone())
        : node.material.clone();
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((m: any) => {
        if (m.map) {
          // 色替えパレットに差し替える。同じ絵を emissiveMap にも使い、
          // 暗い谷・赤い戦闘背景でも部位ごとの色が読める明るさにする。
          // 一律色の自己発光は色分けを潰すので使わない。
          const recolored = recolorDragonPalette(m.map);
          if (recolored) {
            m.map = recolored;
            if ('emissiveMap' in m) m.emissiveMap = recolored;
          } else {
            m.map = m.map.clone();
            m.map.magFilter = THREE.NearestFilter; // パレットの色にじみ防止
            m.map.minFilter = THREE.NearestFilter;
            m.map.generateMipmaps = false;
            m.map.needsUpdate = true;
          }
        }
        if (m.color) m.color.setHex(0xffffff);
        if (m.emissive) {
          // 2026/12/16 B案固定: 自己発光は0.64。
          // 旧1.05は白っぽく平坦だったため下げ、陰影と艶で立体感を出す。
          // 暗い背景でも部位の色分けが読める範囲に留める。
          if (m.emissiveMap) { m.emissive.setHex(0xffffff); m.emissiveIntensity = DRAGON_COLOR.emissiveIntensity; }
          else { m.emissive.setHex(0x8a3a20); m.emissiveIntensity = DRAGON_COLOR.emissiveIntensity; }
        }
        if (typeof m.roughness === 'number') m.roughness = DRAGON_COLOR.roughness;
        m.flatShading = true;
        m.needsUpdate = true;
      });
      node.castShadow = true;
      node.receiveShadow = true;
      // 輪郭線(enhanceCharacterModel)は骨なし複製で bind pose の黒い塊に
      // なり、動く龍の上に色のない影として残るため付けない
      // (models-food-monsters.ts / models-stone-golem.ts と同じ作法)。
      // これが「ドラゴンに色がない」見え方の主因だった。
      node.userData.skipCharacterPolish = true;
    }
  });
  return clone;
}

/** 読み込み済みGLBを外側Groupへ取り付け、Mixerを用意する。 */
function attachDragonGlb(model: any, swappedAfterFallback: boolean = false): boolean {
  if (!dragonGlbAsset || !model) return false;
  // 2026/12/18 修正(GLB読み込み失敗点検): 複製が成功してから手組み
  // フォールバックを外す。先に外すと複製失敗時に空のモデルが残る。
  const inner = cloneDragonScene(dragonGlbAsset.scene);
  while (model.children.length) model.remove(model.children[0]);
  // 2026/12/15 修正: 素材の素の寸法(高さ約10.4)のままでは、レベルアップ/
  // 図鑑/編成の撮影でカメラ遠面を超えて写らず、味方時も巨大化していた。
  // ロックゴーレムと同じく生成時に高さ DRAGON_MODEL_HEIGHT へ正規化し、
  // 中心を原点へ合わせる。龍は空中でうねる見せ方にするため少し浮かせ、
  // その基準位置を dragonBaseY に覚えて待機の上下ゆれで使う。
  inner.position.set(0, 0, 0);
  const rawBox = new THREE.Box3().setFromObject(inner);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  let dragonBaseY = 0.35;
  if (Number.isFinite(rawSize.y) && rawSize.y > 0.1) {
    const s = DRAGON_MODEL_HEIGHT / rawSize.y;
    inner.scale.multiplyScalar(s);
    const centerX = (rawBox.min.x + rawBox.max.x) / 2;
    const centerZ = (rawBox.min.z + rawBox.max.z) / 2;
    dragonBaseY = -rawBox.min.y * s + 0.35;
    inner.position.set(-centerX * s, dragonBaseY, -centerZ * s);
  } else {
    inner.position.y = dragonBaseY;
  }
  model.userData.dragonBaseY = dragonBaseY;
  model.add(inner);
  const mixer = new THREE.AnimationMixer(inner);
  const actions: Record<string, any> = {};
  dragonGlbAsset.animations.forEach((clip: any) => {
    actions[clip.name] = mixer.clipAction(clip);
  });
  model.userData.dragonInner = inner;
  // 咆哮で頭・首・翼を動かすための骨。無ければ演出だけになる
  // GLTFLoaderは骨名を sanitizeNodeName で整えるため、素材の
  // 'Body.003' / 'Body.002_L' は読み込み後に 'Body003' / 'Body002_L' になる。
  // 従来は首の捕捉が外れて頭・首ポーズ自体が出ていなかったため両表記を見る。
  inner.traverse((node: any) => {
    if (!node.isBone) return;
    if (node.name === 'Head') model.userData.dragonHeadBone = node;
    if (node.name === 'Body003' || node.name === 'Body.003') model.userData.dragonNeckBone = node;
    // 翼の付け根。咆哮で広げる/畳む加算に使う
    if (node.name === 'Body002_L' || node.name === 'Body.002_L') model.userData.dragonWingBoneL = node;
    if (node.name === 'Body002_R' || node.name === 'Body.002_R') model.userData.dragonWingBoneR = node;
    // 翼の中関節。素材クリップの羽ばたきは付け根ではなくこちらが担うため、
    // 咆哮の開きも付け根だけに掛けず、こちらへ分散して膜の折れを防ぐ。
    if (node.name === 'Body002_L005' || node.name === 'Body.002_L.005') model.userData.dragonWingMidBoneL = node;
    if (node.name === 'Body002_R005' || node.name === 'Body.002_R.005') model.userData.dragonWingMidBoneR = node;
    // 背骨・胴・尾の節(しなりの遅れ追従用)。羽の骨には触れない
    const spineSeg = DRAGON_SPINE_SEGMENTS.findIndex((s) => node.name === s.name || node.name === s.alt);
    if (spineSeg >= 0) {
      if (!model.userData.dragonSpineBones) model.userData.dragonSpineBones = [];
      model.userData.dragonSpineBones[spineSeg] = node;
    }
  });
  model.userData.dragonSpineState = DRAGON_SPINE_SEGMENTS.map(() => 0);
  model.userData.dragonSpineSwayState = DRAGON_SPINE_SEGMENTS.map(() => 0);
  model.userData.dragonSpineApplied = null;
  model.userData.dragonMixer = mixer;
  model.userData.dragonActions = actions;
  model.userData.dragonCurrentClip = '';
  model.userData.dragonFallback = false;
  // loop11: 手組み寸法で作られた常駐表示は、素材差し替え後に作り直しが要る。
  // 生成時に素材が既にあった場合は寸法も素材基準なので印を付けない。
  model.userData.dragonDimensionsStale = !!swappedAfterFallback;
  model.userData.dragonLastBattleNow = null;
  model.userData.dragonLastRealNow = null;
  // 2026/12/16 追加(ユーザー決定): 図鑑・島・会話など地上で止まる場面では
  // Idle_loop(地上待機)を全編使う。場面側が生成直後に
  // setDragonGroundIdle(model, true) を付け、GLB到着が遅れた場合も
  // ここでその指定を引き継ぐ。戦闘・フィールド追従・敵は従来どおり
  // Flying_loop(空中待機)。
  if (model.userData.dragonGroundIdle) inner.position.y = dragonBaseY - 0.35;
  playDragonClip(model, model.userData.dragonGroundIdle ? 'Idle_loop' : 'Flying_loop', true);
  mixer.update(0); // 生成直後の1回撮影でも待機姿勢を反映する(2026/12/21)
  // 差し替え後に輪郭・影などの仕上げを掛け直す(enhance済みモデルのみ)
  if (model.userData.characterPresentation && typeof window.enhanceCharacterModel === 'function') {
    try {
      // 手組みモデルの仕上げ(輪郭・足元リング)は中身と一緒に外れているため、
      // 済みフラグを戻して龍の実寸で仕上げ直す
      model.userData.characterPolishApplied = false;
      window.enhanceCharacterModel(model, { outlineColor: DRAGON_COLOR.outlineColor, accentColor: DRAGON_COLOR.accentColor, accentIntensity: 0.62 });
    } catch (e) { /* 仕上げ失敗でも龍自体は出す */ }
  }
  return true;
}

/** クリップを再生する。loop=false は1回だけ再生して待機へ戻る。 */
function playDragonClip(model: any, clipName: string, loop: boolean, timeScale: number = 1): void {
  const actions = model?.userData?.dragonActions;
  const mixer = model?.userData?.dragonMixer;
  if (!actions || !mixer) return;
  const next = actions[clipName];
  if (!next) return;
  const effectiveTimeScale = timeScale * dragonClipPace(clipName, loop);
  if (model.userData.dragonCurrentClip === clipName && loop) {
    // 同じ待機クリップでも速度指定は反映する(溜め中の Flying_loop 0.55倍速が
    // 待機と同じクリップのため従来は効いていなかった)。位相は巻き戻さない。
    next.timeScale = effectiveTimeScale;
    return;
  }
  const prev = actions[model.userData.dragonCurrentClip];
  next.reset();
  next.timeScale = effectiveTimeScale;
  next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
  next.clampWhenFinished = !loop;
  const fadeSec = clipName === 'Attack' ? 0.18 : 0.35; // 攻撃以外はゆっくり重ねて余韻を残す
  next.fadeIn(fadeSec);
  next.play();
  if (prev && prev !== next) prev.fadeOut(fadeSec);
  model.userData.dragonCurrentClip = clipName;
  model.userData.dragonClipLoop = loop;
}

/**
 * 地上待機の指定(2026/12/16 追加・ユーザー決定)。
 * 図鑑ビューア・島の住民・ボス会話・冷蔵庫など、地上で止まっている
 * 場面の龍は Idle_loop(5秒の地上待機)を全編再生する。戦闘中の着地
 * 余韻(Idle_loop短時間→Flying_loop)は従来どおりで、この指定は
 * 戦闘中には効かない(updateDragonMixer が戦闘中は飛行待機へ戻す)。
 * GLB未到着の手組みモデルに付けてもよく、到着時に引き継がれる。
 * 歩行中(Walk_menacing_loop)の島住民などは、止まったときに場面側が
 * Idle_loop を選ぶ。ここでは待機クリップ同士の切り替えだけ行う。
 */
function setDragonGroundIdle(model: any, on: boolean): void {
  if (!model || !model.userData) return;
  model.userData.dragonGroundIdle = !!on;
  // 浮かせ分(+0.35)は生成直後の指定時点で外す/戻す。場面側の接地測定
  // (図鑑・冷蔵庫の bounds 測定)が地上姿勢基準になり、表示後に足が
  // 地面・棚へ沈まない。表示中の切り替えでも updateDragonMixer が
  // 同じ高さへ寄せ続けるため跳ねない。
  const inner = model.userData.dragonInner;
  const baseY = model.userData.dragonBaseY;
  if (inner && typeof baseY === 'number') inner.position.y = on ? baseY - 0.35 : baseY;
  const current = model.userData.dragonCurrentClip;
  if (on && current === 'Flying_loop') {
    playDragonClip(model, 'Idle_loop', true);
  } else if (!on && current === 'Idle_loop' && model.userData.dragonClipLoop) {
    playDragonClip(model, 'Flying_loop', true);
  }
}

/**
 * おこげ龍のモデルを作る。既存 buildXxx と同じく Group を返す。
 * GLB未読み込みの間は手組みモデル(龍のひげ飴の精の深紅色替え)を入れ、
 * 読み込めたら中身を差し替える。読み込み失敗時は手組みのまま。
 */
function buildDragonKingModel(_opts?: any): any {
  const group = new THREE.Group();
  group.userData.isDragonKing = true;
  // 2026/12/13 ユーザー指示: 素材の攻撃モーションがあるので剣などを持たせない
  group.userData.noHeldWeapon = true;
  group.userData.bossSkillChargeKind = 'dragon';
  group.userData.dragonFallback = true;
  // 素材自体の手足と二重にならないよう、自動手足追加を止めるダミーを登録する
  const dummyLimb = () => { const o = new THREE.Object3D(); group.add(o); return o; };
  group.userData.armL = dummyLimb();
  group.userData.armR = dummyLimb();
  group.userData.legL = dummyLimb();
  group.userData.legR = dummyLimb();
  if (dragonGlbAsset) {
    attachDragonGlb(group);
    return group;
  }
  // 手組みフォールバック(龍のひげ飴の精は削除せず、ここでも土台として使う)
  try {
    const beardFn = (globalThis as any).buildDragonBeardCandySpirit;
    const fallback = (typeof beardFn === 'function')
      ? beardFn()
      : new THREE.Group();
    fallback.traverse((node: any) => {
      if (node.isMesh && node.material && node.material.color) {
        node.material = node.material.clone();
        // 白い飴の体をB案の焦げ茶黒に寄せる(GLBと手組みで色が跳ばないように)。
        const tint = DRAGON_COLOR.fallbackTint;
        node.material.color.multiply(new THREE.Color(tint[0], tint[1], tint[2]));
        if (node.material.emissive && node.material.emissive.copy) {
          node.material.emissive.copy(node.material.color);
          node.material.emissiveIntensity = DRAGON_COLOR.fallbackEmissiveIntensity;
        }
      }
    });
    fallback.position.y = 0.3;
    group.add(fallback);
  } catch (e) { /* 空のGroupでも戦闘は続行できる */ }
  if (!dragonGlbFailed) {
    dragonPendingModels.add(group);
    preloadDragonGlb();
  }
  return group;
}

/**
 * Mixerを進める。updateCharacterPresentation(models-common.ts)から呼ばれる。
 * 戦闘中は battleNow() の差分で進めるため、ヒットストップ・
 * スローモーション・倍速に骨の動きも同期する。
 * 攻撃モーション(atkAnim)の開始を見て Attack / 必殺の構えを再生する。
 */
function updateDragonMixer(model: any, _elapsedMs: number): void {
  const mixer = model?.userData?.dragonMixer;
  if (!mixer) return;
  if (model.userData.fainted) { // ひんし中は飛行待機クリップを止める
    model.userData.dragonLastBattleNow = null;
    model.userData.dragonLastRealNow = null;
    return;
  }
  const inBattle = typeof window.battleNow === 'function'
    && ((typeof window.battleState !== 'undefined' && !!window.battleState)
      || !!(window as any).isRoomBattlePresentationActive); // PvP表示中も仮想時計で進める
  let dtSec = 0;
  if (inBattle) {
    const now = window.battleNow();
    const last = model.userData.dragonLastBattleNow;
    model.userData.dragonLastBattleNow = now;
    model.userData.dragonLastRealNow = null;
    if (typeof last === 'number') dtSec = Math.max(0, Math.min(0.25, (now - last) / 1000));
  } else {
    const now = performance.now();
    const last = model.userData.dragonLastRealNow;
    model.userData.dragonLastRealNow = now;
    model.userData.dragonLastBattleNow = null;
    if (typeof last === 'number') dtSec = Math.max(0, Math.min(0.25, (now - last) / 1000));
  }
  // --- 龍モーション(2026/12/13 仕様書: GLB6種すべて使う) ---
  // 登場 Walk→咆哮 / 待機 Flying_loop+息 / 通常 構え→攻撃→止まる /
  // 空中技 GroundToFly→上空Attack→着地Idle / 咆哮・溜め AttackPose+頭と首 /
  // 被弾・撃破はコード側補完。数値・当たる瞬間は変えず再生速度で合わせる。
  const ud = model.userData;
  const nowMs = inBattle ? window.battleNow() : performance.now();
  const queue = (items: Array<[string, boolean, number, number]>) => {
    // [clip, loop, timeScale, delayMs]
    ud.dragonQueue = items.map(([clip, loop, ts, delay]) => ({ clip, loop, ts, at: nowMs + delay }));
  };
  // 登場: 歩み寄る(Walk)→咆哮(AttackPose+頭)→空中待機(Flying_loop)
  if (ud.enterAnim && ud.dragonEnterSeen !== ud.enterAnim) {
    ud.dragonEnterSeen = ud.enterAnim;
    ud.dragonRoarStart = null; ud.dragonRoarKind = 'awaken';
    playDragonClip(model, 'Walk_menacing_loop', true, 1.15);
    ud.dragonRoarUntil = nowMs + 1250;
    queue([['AttackPose', false, 0.8, 650], ['Flying_loop', true, 1, 1250]]);
  }
  // 撃破: 歩行を遅く+沈み込み・傾き。待機には戻らない
  if (ud.defeatAnim && ud.defeatAnim.phase !== 'hold' && ud.dragonDefeatSeen !== ud.defeatAnim) {
    ud.dragonDefeatSeen = ud.defeatAnim;
    ud.dragonDefeated = true;
    ud.dragonRoarStart = null;
    ud.dragonQueue = null;
    playDragonClip(model, 'Walk_menacing_loop', true, 0.4);
  }
  if (ud.dragonDefeated && ud.dragonInner) {
    const t = Math.min(1, ((nowMs - (ud.defeatAnim?.start || nowMs)) / 1600));
    ud.dragonInner.position.y = (typeof ud.dragonBaseY === 'number' ? ud.dragonBaseY : 0.35) - 0.55 * t;
    ud.dragonInner.rotation.z = 0.35 * t;
  }
  // 被弾: 骨の時間を一瞬落とす+のけぞり(外側の被弾処理と重ねる)
  // 2026/12/16 修正(モーション点検): 期限だけ実時間で、ヒットストップ・
  // スロー・倍速とずれていた。他の龍モーションと同じ nowMs
  // (戦闘中は battleNow、戦闘外は実時間)基準にする。長さ180msは不変。
  if (ud.hitAnim && ud.dragonHitSeen !== ud.hitAnim) {
    ud.dragonHitSeen = ud.hitAnim;
    ud.dragonHitSlowUntil = nowMs + 180;
    ud.dragonHitAt = nowMs;
  }
  if (ud.dragonHitSlowUntil && nowMs < ud.dragonHitSlowUntil) dtSec *= 0.15;
  // 咆哮(飴の沈黙/飴の亀裂/逆鱗): AttackPose保持+種類ごとの頭・首・翼。
  // クリップ尺と待機へ戻る900msは従来どおり。姿勢の余韻だけ到着後まで残す。
  if (ud.dragonRoar && ud.dragonRoarSeen !== ud.dragonRoar) {
    ud.dragonRoarSeen = ud.dragonRoar;
    ud.dragonRoarKind = typeof ud.dragonRoar.kind === 'string' ? ud.dragonRoar.kind : 'awaken';
    ud.dragonRoarStart = nowMs;
    playDragonClip(model, 'AttackPose', false, 0.55); // 0.42秒を約760msに伸ばして保持
    ud.dragonRoarUntil = nowMs + DRAGON_DEBUFF_MOTION.clipReturnMs;
    ud.dragonRoarDurationMs = DRAGON_DEBUFF_MOTION.clipReturnMs;
    queue([['Flying_loop', true, 1, DRAGON_DEBUFF_MOTION.clipReturnMs]]);
  }
  // 溜め予告: 空へ舞い上がり(GroundToFly)→上空で炎をためる(Flying_loop遅め+
  // 頭を引いて震える)。味方のターン中ずっと「大技が来る」姿を見せる
  if (ud.dragonCharge && ud.dragonChargeSeen !== ud.dragonCharge) {
    ud.dragonChargeSeen = ud.dragonCharge;
    ud.dragonCharging = true;
    playDragonClip(model, 'GroundToFly', false, 1.1);
    queue([['Flying_loop', true, 0.55, 760]]);
  }
  // 支援技の溜め: AttackPoseで頭を引いて溜め、発動の山で待機へ戻す
  if (ud.bossSkillChargeAnim && ud.dragonSupportChargeSeen !== ud.bossSkillChargeAnim) {
    ud.dragonSupportChargeSeen = ud.bossSkillChargeAnim;
    const totalMs = typeof ud.bossSkillChargeAnim.duration === 'number' ? ud.bossSkillChargeAnim.duration : 1400;
    const chargeMs = Math.min(520, Math.max(320, Math.round(totalMs * 0.34)));
    ud.dragonSkillChargeUntil = nowMs + chargeMs;
    playDragonClip(model, 'AttackPose', false, 0.8);
    queue([['Flying_loop', true, 1, chargeMs]]);
  }
  // 攻撃・とくぎ・必殺の開始検知
  const atk = ud.atkAnim;
  if (atk && ud.dragonAtkSeen !== atk && !ud.dragonDefeated) {
    ud.dragonAtkSeen = atk;
    const durationMs = typeof atk.duration === 'number' && atk.duration > 0 ? atk.duration : 1450;
    if (atk.bossUltimate) {
      // 大技「飴の大渦・天落とし」: 溜め(AttackPose+頭を引く)→上空Attack→着地Idle→待機。
      // 着弾は breath 比率0.42×1900=798ms。溜め300ms+Attackの山0.51/1.02≒500msで合わせる
      ud.dragonCharging = false;
      ud.dragonSkillChargeUntil = nowMs + 300;
      playDragonClip(model, 'AttackPose', false, 1.4);
      queue([['Attack', false, 1.02, 300], ['Idle_loop', false, 2.2, 1500], ['Flying_loop', true, 1, 2100]]);
    } else if (atk.type === 'breath') {
      // ブレス: 溜めながら飛び上がり(GroundToFly+頭を引いて震える)→上空Attack→着地Idle→待機。
      // 着弾798ms = 飛び上がり約380ms + Attackの山0.51/1.22≒418ms(従来どおり)
      ud.dragonSkillChargeUntil = nowMs + 380;
      playDragonClip(model, 'GroundToFly', false, 2.2);
      queue([['Attack', false, 1.22, 380], ['Idle_loop', false, 2.2, 1450], ['Flying_loop', true, 1, 2050]]);
    } else if (atk.type === 'dragonRoar') {
      // 水・自然属性(dragonRoar): 旧jumpと同じ1350ms・着弾0.85=1148ms。
      // AttackPose(咆哮の構え)を着弾まで伸ばして保持し、頭・首を上げる。
      // 爪クリップへは切り替えず、咆哮として読み切れる形にする。
      playDragonClip(model, 'AttackPose', false, 0.36);
      ud.dragonRoarUntil = nowMs + 1148;
      ud.dragonRoarDurationMs = 1148;
      queue([['Flying_loop', true, 1, durationMs + 150]]);
    } else {
      // 通常攻撃「うねる大龍の爪」と、まねる等で使う他のモーション種別:
      // 構え(AttackPose)→攻撃(Attack)→待機。Attackクリップの山(0.51秒)が
      // そのモーションの着弾時刻に来るよう再生速度を決める。
      // dragonClaw 1450ms・着弾0.6=870ms(旧spinと同一)。構え300ms + 山0.51/0.89≒570ms。
      // 2026/12/16: 外側の2回転(spin)をやめ、前脚の爪振り(Attackクリップ)が
      // そのまま見える形にした。回転は大技「飴の大渦」側の見せ方に残る。
      // 跳ぶ・弾などの着弾が遅い技では山も遅らせ、戻りも着弾後まで待つ。
      const strikeMs = (typeof (window as any).getAttackMotionStrikeDelay === 'function')
        ? (window as any).getAttackMotionStrikeDelay(atk.type, true)
        : durationMs * 0.6;
      const strikeSec = strikeMs / 1000;
      playDragonClip(model, 'AttackPose', false, 1.4);
      const ts = Math.max(0.5, Math.min(1.8, 0.51 / Math.max(0.2, strikeSec - 0.3)));
      queue([['Attack', false, ts, 300], ['Flying_loop', true, 1, Math.max(durationMs + 150, strikeMs + 500)]]);
    }
  }
  // 地上待機の場面(図鑑・島・会話等)では、待機へ戻る先を Idle_loop に
  // する。戦闘中は指定があっても従来どおり Flying_loop(着地余韻の
  // Idle_loop→Flying_loop も不変)。
  const groundIdle = !inBattle && !!ud.dragonGroundIdle;
  const defaultIdleClip = groundIdle ? 'Idle_loop' : 'Flying_loop';
  // キュー再生(地上待機では飛行待機への復帰を地上待機へ読み替える)
  if (Array.isArray(ud.dragonQueue) && ud.dragonQueue.length) {
    while (ud.dragonQueue.length && nowMs >= ud.dragonQueue[0].at) {
      const q = ud.dragonQueue.shift();
      const clip = (groundIdle && q.clip === 'Flying_loop') ? 'Idle_loop' : q.clip;
      playDragonClip(model, clip, q.loop, q.ts);
    }
  }
  // 1回再生が終わったら待機へ(キュー・撃破・溜め中は除く)
  const current = model.userData.dragonActions?.[model.userData.dragonCurrentClip];
  if (current && !model.userData.dragonClipLoop && !current.isRunning()
      && !(Array.isArray(ud.dragonQueue) && ud.dragonQueue.length) && !ud.dragonDefeated) {
    playDragonClip(model, defaultIdleClip, true, ud.dragonCharging ? 0.55 : 1);
  }
  // 地上待機の場面で飛行待機のまま残っていたら地上待機へ寄せる
  // (歩行中・キュー待ち・撃破中は場面側/演出側の指定を優先する)
  if (groundIdle && model.userData.dragonCurrentClip === 'Flying_loop'
      && !(Array.isArray(ud.dragonQueue) && ud.dragonQueue.length) && !ud.dragonDefeated) {
    playDragonClip(model, 'Idle_loop', true);
  }
  // 待機の息: 空中で小さく上下。溜め中は高く上がって細かく震える。
  // 地上待機・地上歩行では浮かせ分(+0.35)を外して地面へなめらかに下ろす
  // (Idle_loop は地上の姿勢のため、浮いたままだと足が地面から離れる)。
  if (ud.dragonInner && !ud.dragonDefeated) {
    const breath = Math.sin(nowMs / 950) * 0.10 * (dragonReducedMotion() ? 0.35 : 1); // 大きくゆっくりした上下(周期約6秒)
    const baseY = typeof ud.dragonBaseY === 'number' ? ud.dragonBaseY : 0.35;
    if (ud.dragonCharging) {
      ud.dragonInner.position.y = baseY + 0.5 + breath + Math.sin(nowMs / 110) * 0.012 * (dragonReducedMotion() ? 0.35 : 1);
    } else if (groundIdle && (model.userData.dragonCurrentClip === 'Idle_loop'
        || model.userData.dragonCurrentClip === 'Walk_menacing_loop')) {
      const groundY = baseY - 0.35;
      const k = 1 - Math.exp(-6 * Math.max(0, dtSec));
      ud.dragonInner.position.y += (groundY - ud.dragonInner.position.y) * k;
    } else if (model.userData.dragonCurrentClip === 'Flying_loop') {
      ud.dragonInner.position.y = baseY + breath;
    }
  }
  // Mixerを先に進め、その後に頭・首・翼ポーズを重ねる(クリップの回転で上書きされないため)
  if (dtSec > 0) mixer.update(dtSec);
  // 咆哮の姿勢: 種類で分ける(亀裂=頭高く翼大きく / 沈黙=頭低く翼を畳む)。
  // 登場の咆哮は dragonRoar を経由しないため、残り時間から経過を逆算する。
  const roarElapsed = (typeof ud.dragonRoarStart === 'number')
    ? nowMs - ud.dragonRoarStart
    : (ud.dragonRoarUntil ? DRAGON_DEBUFF_MOTION.endMs - (ud.dragonRoarUntil - nowMs) : Infinity);
  const roaring = roarElapsed >= 0 && roarElapsed < DRAGON_DEBUFF_MOTION.endMs;
  // 咆哮の体の動きは手応えとして残す(reduced-motionで止めるのは画面全体のゆれ/フラッシュだけ)
  const pose = roaring
    ? dragonDebuffPoseAt(ud.dragonRoarKind || 'awaken', roarElapsed, false)
    : { k: 0, headX: 0, neckX: 0, wing: 0 };
  // 翼はクリップ回転へ小さく加算する。Mixerが進んだフレームはクリップが
  // 回転を書き直すので前回分は消えているが、ヒットストップ等でMixerが
  // 止まったフレームでは前回分を引いてから足し、積み上がりを防ぐ。
  const wingL = ud.dragonWingBoneL; const wingR = ud.dragonWingBoneR;
  if (wingL && wingR) {
    const prev = (dtSec > 0 || !ud.dragonWingApplied) ? { l: 0, r: 0, ml: 0, mr: 0 } : ud.dragonWingApplied;
    // 2026/12/17 修正(実機動画指摘「羽モーションが変」):
    // 素材クリップの羽ばたきは中関節(Body.002_L.005)が担い、付け根は
    // 全クリップで不変。従来は付け根へ周期約6.9秒の開閉を重ねていたため、
    // クリップの羽ばたき(約3秒周期)と干渉して翼が折れて見えていた。
    // 待機・飛行・歩行・攻撃・被弾では付け根を動かさず、クリップ本来の
    // 羽ばたきだけにする。咆哮の開き/畳みも量を半分以下にし、付け根6割・
    // 中関節4割へ分散して、翼膜が付け根だけで折れないようにする。
    const offL = pose.wing * 0.6; const offR = -pose.wing * 0.6;
    const midOffL = pose.wing * 0.4; const midOffR = -pose.wing * 0.4;
    wingL.rotation.z += offL - prev.l;
    wingR.rotation.z += offR - prev.r;
    const wingMidL = ud.dragonWingMidBoneL; const wingMidR = ud.dragonWingMidBoneR;
    if (wingMidL && wingMidR) {
      wingMidL.rotation.z += midOffL - (prev.ml || 0);
      wingMidR.rotation.z += midOffR - (prev.mr || 0);
    }
    ud.dragonWingApplied = { l: offL, r: offR, ml: midOffL, mr: midOffR };
  }
  // 咆哮・溜めの頭と首: 咆哮は種類ごとの姿勢、溜めは頭を引いて炎をためる
  const head = ud.dragonHeadBone; const neck = ud.dragonNeckBone;
  if (head && neck) {
    if (roaring) {
      head.rotation.x = pose.headX; neck.rotation.x = pose.neckX;
    } else if (ud.dragonCharging || (ud.dragonSkillChargeUntil && nowMs < ud.dragonSkillChargeUntil)) {
      // 溜め: 頭と首を引いて細かく震える(必殺の予告・ブレス・支援技共通)
      head.rotation.x = 0.35 + Math.sin(nowMs / 120) * 0.025 * (dragonReducedMotion() ? 0.35 : 1);
      neck.rotation.x = 0.2;
    } else if (!ud.dragonDefeated) {
      const headDecay = Math.exp(-9.7 * Math.max(0, dtSec)); // 60fpsで従来の0.85倍。FPSで戻りが変わらない
      head.rotation.x *= headDecay; neck.rotation.x *= headDecay;
    }
  }
  // 背骨・胴・尾のしなり: 頭の動きへ節ごとに遅れて追従する補助加算。
  // Mixerが進んだフレームはクリップが回転を書き直すので前回分は消えており、
  // 止まったフレーム(ヒットストップ等)では前回分を引いて積み上がりを防ぐ
  // (翼の加算と同じ作法)。羽の付け根・中関節には触れない。
  const spineBones = ud.dragonSpineBones;
  if (Array.isArray(spineBones) && spineBones.length) {
    const atkProgress = (atk && typeof atk.start === 'number' && typeof atk.duration === 'number' && atk.duration > 0)
      ? (nowMs - atk.start) / atk.duration : null;
    const drive = dragonSpineDriveAt({
      nowMs,
      roaring,
      roarHeadX: pose.headX,
      charging: !!(ud.dragonCharging || (ud.dragonSkillChargeUntil && nowMs < ud.dragonSkillChargeUntil)),
      atkType: atk ? atk.type : null,
      atkProgress: (atkProgress !== null && atkProgress >= 0 && atkProgress <= 1) ? atkProgress : null,
      hitElapsedMs: typeof ud.dragonHitAt === 'number' ? nowMs - ud.dragonHitAt : null,
      groundIdle,
      defeated: !!ud.dragonDefeated,
    });
    const ampScale = dragonReducedMotion() ? DRAGON_SPINE_REDUCED_AMP : 1; // 2026/12/24 修正: 未定義の reducedMotion 裸参照で龍表示中に毎フレーム例外になっていた
    const stepped = dragonSpineStep(ud.dragonSpineState || [], drive, dtSec * 1000, ampScale);
    ud.dragonSpineState = stepped.states;
    // 尾先の横うねりも同じ遅れで追従させる(待機の息と位相をずらす)
    const swayDrive = Math.sin(nowMs / 950 - 1.1) * (groundIdle ? 0.5 : 1);
    const swayStepped = dragonSpineStep(ud.dragonSpineSwayState || [], swayDrive, dtSec * 1000, ampScale);
    ud.dragonSpineSwayState = swayStepped.states;
    const prevApplied = (dtSec > 0 || !ud.dragonSpineApplied) ? null : ud.dragonSpineApplied;
    const applied: Array<{ x: number; z: number }> = [];
    DRAGON_SPINE_SEGMENTS.forEach((seg, i) => {
      const bone = spineBones[i];
      const offX = stepped.offsets[i];
      const offZ = swayStepped.states[i] * seg.swayGain * ampScale;
      applied.push({ x: offX, z: offZ });
      if (!bone) return;
      bone.rotation.x += offX - (prevApplied ? prevApplied[i].x : 0);
      if (seg.swayGain > 0) bone.rotation.z += offZ - (prevApplied ? prevApplied[i].z : 0);
    });
    ud.dragonSpineApplied = applied;
  }
}

window.buildDragonKingModel = buildDragonKingModel;
window.preloadDragonGlb = preloadDragonGlb;
window.updateDragonMixer = updateDragonMixer;
window.playDragonClip = playDragonClip;
(window as any).setDragonGroundIdle = setDragonGroundIdle;
window.DRAGON_TYPE_NAME = DRAGON_TYPE_NAME;
window.DRAGON_BATTLE_HEIGHT = DRAGON_BATTLE_HEIGHT;
window.DRAGON_BATTLE_SPAN = DRAGON_BATTLE_SPAN;
window.DRAGON_MODEL_HEIGHT = DRAGON_MODEL_HEIGHT;
window.DRAGON_COLOR = DRAGON_COLOR;
window.DRAGON_DEBUFF_MOTION = DRAGON_DEBUFF_MOTION;
(window as any).DRAGON_MOTION_PACE = DRAGON_MOTION_PACE;
(window as any).dragonClipPace = dragonClipPace;
window.dragonDebuffPoseAt = dragonDebuffPoseAt;
(window as any).DRAGON_SPINE_SEGMENTS = DRAGON_SPINE_SEGMENTS;
(window as any).dragonSpineDriveAt = dragonSpineDriveAt;
(window as any).dragonSpineStep = dragonSpineStep;
