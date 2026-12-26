/* =========================================================
   island.js — 島シーン・ガチャ・パーティ編成 UI
   依存: THREE, config.js, models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types), party.js
   読み込み順: config.js → models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types) → maze-*.js → party.js → island.js
========================================================= */

/* ---------------------------------------------------------
   通貨
   2026/12/04 変更(ユーザーの指示): ダイヤ・コインの初期値はどちらも0。
   既存セーブの所持量はロード時にそのまま復元される(ここは新規開始時点の値だけ)。
--------------------------------------------------------- */
var diamonds = 0;
var coins    = 0;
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
const islandCanvas   = document.getElementById('island-canvas')!;
const islandScene    = new THREE.Scene();
const islandCamera   = new THREE.PerspectiveCamera(45, 1, 0.1, 60);
const islandRenderer = new THREE.WebGLRenderer({ canvas: islandCanvas, antialias: true, alpha: true });
// 2026/12/03 追加: WebGLコンテキストロスト対策。スマホで失われると描画が止まって白い画面に
// なる(例外が出ないのでエラーバウンダリにも引っかからない)。lost で preventDefault しないと
// 復旧できないので必ず呼ぶ。メッセージの表示と復旧は runtime-lifecycle.ts の共通処理へ。
if (typeof (window as any).gameRuntime !== 'undefined') {
  islandCanvas.addEventListener('webglcontextlost', (e: Event) => {
    e.preventDefault();
    if (typeof (window as any).gameRuntime.handleWebglContextLost === 'function') (window as any).gameRuntime.handleWebglContextLost('島');
  });
  islandCanvas.addEventListener('webglcontextrestored', () => {
    if (typeof (window as any).gameRuntime.handleWebglContextRestored === 'function') (window as any).gameRuntime.handleWebglContextRestored();
  });
  // 2026/12/03 追加(cu): 生きているコンテキストの台帳へ登録(ロスト時の数表示用)。
  if (typeof (window as any).gameRuntime.registerWebglContext === 'function') (window as any).gameRuntime.registerWebglContext('島', islandCanvas);
}
// 2026/09/30 修正(根本原因): 「島が白っぽくて見づらい」問題の正体は光の強さではなく色の出力設定だった。
// このゲームの色(0x6bc96b等)は「画面にそのまま出したい色」として書かれているが、
//  ① 各マテリアルでACESトーンマッピングがかかる(彩度を落とす)
//  ② さらにブルームの最終描画(UnrealBloomPass.basic = MeshBasicMaterial)でも
//     ACESトーンマッピング+sRGB変換(ガンマ)が二重にかかる
// ため、実測で 灰色(128)→195 / 緑(107,201,107)→(195,208,193) とパステル化していた。
// トーンマッピングを外し、出力もリニアにして「書いた色がそのまま出る」ようにした
// (実測: 同じ単色パネルが 128 / (107,201,107) / (199,186,149) とぴったり一致)。
// 明るさは下のislandHemi/islandSunの強さで決める(トーンマッピングでは調整しない)。
islandRenderer.outputEncoding = THREE.LinearEncoding;
islandRenderer.toneMapping = THREE.NoToneMapping;
islandRenderer.toneMappingExposure = 1.0;
// 2026/09/11 追加: battle-scene.tsと同じ理由(モデル側は既にcastShadow=true済みなのに
// レンダラー側でshadowMapが有効化されていなかった)で、村の広場にも影を追加。
// 草地(islandGrass)の半径13.4がフェーズC時点の最大範囲なので、フラスタムはそれに合わせる。
islandRenderer.shadowMap.enabled = true;
islandRenderer.shadowMap.type = THREE.PCFSoftShadowMap;

// 2026/09/11 追加: 戦闘シーンと同じ理由でブルームを追加(フィールド探索には既にあるのに
// 村シーンには無かった見た目の差を埋める)。
// 2026/09/14 修正: フィールド(main.ts)・戦闘(battle-scene.ts)と同じ0.6/0.35/0.82の値を
// そのまま流用していたが、これは「昼のフィールドで空の輝度(約0.77)より上・マーカーより下」
// という昼専用の調整値だった。島は夜シーンで、街灯の球体+足元の光だまりデカールが
// 画面内に何個も同時に映る構図のため、同じ閾値でも1個ずつは正しく光っているつもりが
// 面積として重なり合い、画面のほとんどが真っ白に飽和して見えていたと考えられる
// (プレイヤー報告: 「島の光がまぶしすぎる」)。strengthを下げ、thresholdを上げて
// 過飽和を抑える方向に調整。数値は実機未確認のため、見て強すぎ/弱すぎればここを再調整すること。
const islandComposer = new THREE.EffectComposer(islandRenderer);
islandComposer.addPass(new THREE.RenderPass(islandScene, islandCamera));
const islandBloomPass = new THREE.UnrealBloomPass(
  new THREE.Vector2(400, 400),
  0.3,   // strength (0.6→0.3)
  0.3,   // radius (0.35→0.3)
  0.9,   // threshold (0.82→0.9)
);
islandComposer.addPass(islandBloomPass);
// 2026/09/30 追加: ブルームの最終描画用マテリアルのトーンマッピングも明示的に切っておく
// (上の「根本原因」コメント②)。今はrenderer側がNoToneMappingなので実質同じ結果になるが、
// 将来トーンマッピングを戻したときに、ブルーム側だけ二重にかかって白っぽくなる再発を防ぐ保険。
if (islandBloomPass.basic) {
  islandBloomPass.basic.toneMapped = false;
  islandBloomPass.basic.needsUpdate = true;
}
window.islandComposer = islandComposer;

// 2026/08/02 修正: オープニング演出(嵐→晴れ)で明暗を操作できるよう変数に格納
// 2026/09/28 修正: 「島がまぶしい」という報告を受け、この「晴れ」到達点の色・強さを
// 全体的に少し落とした(空の色0xeaf6ff→0xbfe0f5、太陽光0xfff3d0→0xffe9b8、
// hemi強度0.8→0.62、太陽強度0.5→0.45)。island-stage.tsのオープニング演出
// (嵐→晴れ)側のCLEAR_*定数も、同じ値に合わせて変更してある。
// 2026/09/30 修正: トーンマッピング廃止に合わせて強さを再設定。
// 上向きの面の合計 ≒ 空色×0.78 + 太陽×0.48×cos ≒ 1.0〜1.2 で「書いた色」に近く、
// 白飛びも黒つぶれもしない明るさ。地面側の光(groundColor)は、影側の面が
// 真っ青に沈まないよう、彩度の高い青(0x2f6fae)から中立寄りの灰青に変えた。
// 2026/12/02 変更: 島は拠点なので、暖かい午後の雰囲気にする(見た目・演出)。
// 空は暖かいクリーム色、地面からの反射も暖かい茶系にし、太陽も暖かい金色にする。
// 影を柔らかくするため、半球光を少し強く・太陽光を少し弱くして、明暗の差を小さくした。
// (PCFSoftShadowMap はそのまま。影の形は変えず、明暗の差だけで柔らかく見せる)
// 遠くまで見通せるよう、フォグはごく薄く(near 45・far 120)だけ入れる。
const islandHemi = new THREE.HemisphereLight(0xffe3b3, 0x9a7a5a, 0.78);
islandScene.add(islandHemi);
// 空(3Dで描画されていない範囲)がキャンバスの透過を通して背景ページの色(#bfe3ff、
// グラデーション無しの単色)にそのまま抜けてしまい、そこが「白っぽく眩しい」平面に
// 見えていたため、hemi光の空色と揃えた色を明示的に設定する (2026/09/28 追加)
islandScene.background = islandHemi.color.clone();
// 2026/12/02 追加: ごく薄いフォグ。遠くの海の端が暖かい空にほんのり溶けて、
// 遠くまで見通せる島の広がりが出る。near 45・far 120 で、島の建物(半径13.4)にはほぼ掛からない。
islandScene.fog = new THREE.Fog(0xffe3b3, 45, 120);
const islandSun = new THREE.DirectionalLight(0xffd9a0, 0.48);
islandSun.position.set(-7, 11, 5); // 2026/12/02 変更: 午後の太陽は西から低めに(影が東へ長く伸びる)
islandSun.castShadow = true;
islandSun.shadow.mapSize.set(1024, 1024);
// 島のカメラ追従時に街灯・建物の影が細かく点滅しないようにする。
islandSun.shadow.normalBias = 0.025;
islandSun.shadow.bias = -0.00015;
islandSun.shadow.camera.left = -14.5; islandSun.shadow.camera.right = 14.5;
islandSun.shadow.camera.top  =  14.5; islandSun.shadow.camera.bottom = -14.5;
islandSun.shadow.camera.near = 0.5; islandSun.shadow.camera.far = 30;
islandScene.add(islandSun);

// 水面 (広場の外周を囲む)
const water = new THREE.Mesh(
  new THREE.CircleGeometry(26, 32),
  new THREE.MeshStandardMaterial({ color: 0x3fa8e0, roughness: 1, transparent: true, opacity: 0.92 })
);
water.rotation.x = -Math.PI / 2;
water.position.y = -0.08;
islandScene.add(water);

/* ---------------------------------------------------------
   海面の微細な波紋
   島の外周にごく控えめな波紋を流し、静止画のように見える水面へ
   小さな環境アニメーションを加える。描画負荷を抑えるため少数の
   RingGeometryだけを使い、既存の島レンダラー・画質設定をそのまま利用。
--------------------------------------------------------- */
const islandOceanRipples: Array<{ mesh: any; phase: number; radius: number; angle: number; speed: number; band: number }> = [];
const islandRippleGeometry = new THREE.RingGeometry(0.12, 0.18, 20);
const islandRippleMaterial = new THREE.MeshBasicMaterial({
  color: 0xc5efff,
  transparent: true,
  opacity: 0.18,
  depthWrite: false,
  side: THREE.DoubleSide,
});
for (let i = 0; i < 7; i++) {
  // 2026/12/03 修正: 波紋ごとにマテリアルを複製する。以前は7枚全てが1つのマテリアルを
  // 共有していたため、updateIslandAtmosphere が個別に書く opacity が最後の1枚の値で
  // 全枚上書きされ、波紋が全部同じ明滅になっていた(釣り場の周りの水面も同調して見えた)。
  const mesh = new THREE.Mesh(islandRippleGeometry, islandRippleMaterial.clone());
  const angle = (i / 7) * Math.PI * 2 + 0.24;
  const radius = 15.2 + (i % 3) * 2.25;
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(Math.cos(angle) * radius, -0.052, Math.sin(angle) * radius);
  mesh.renderOrder = 2;
  mesh.scale.setScalar(0.65 + (i % 2) * 0.18);
  islandScene.add(mesh);
  islandOceanRipples.push({ mesh, phase: (i / 7) * Math.PI * 2, radius, angle, speed: 0.34 + (i % 3) * 0.045, band: (i % 3) });
}
let islandAtmosphereTime = 0;
function updateIslandAtmosphere(dt: number): void {
  islandAtmosphereTime += Math.min(Math.max(dt, 0), 0.05);
  islandOceanRipples.forEach((ripple) => {
    const phase = (islandAtmosphereTime * ripple.speed + ripple.phase) % (Math.PI * 2);
    const progress = (phase / (Math.PI * 2));
    const scale = 0.55 + progress * 1.75;
    ripple.mesh.scale.setScalar(scale);
    // 2026/12/16 修正(モーション点検ループ28): sin包絡は周期の両端で
    // 明るさの速度が最大のまま反転していた(釣り場の波紋・ループ27と同系統)。
    // 両端15%に速度0の包絡を掛ける(周期・最大0.2・中点・15%時点は不変)
    const rippleSmooth = (v: number) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); };
    ripple.mesh.material.opacity = 0.2 * Math.sin(progress * Math.PI)
      * rippleSmooth(progress / 0.15) * rippleSmooth((1 - progress) / 0.15);
    // 波紋は海岸線の外側をゆっくり漂い、島の周囲に奥行きをつくる。
    const drift = Math.sin(islandAtmosphereTime * 0.11 + ripple.phase) * 0.18;
    ripple.mesh.position.x = Math.cos(ripple.angle) * (ripple.radius + drift);
    ripple.mesh.position.z = Math.sin(ripple.angle) * (ripple.radius + drift);
  });
  updateIslandOcclusionFade(dt);
}
(window as any).updateIslandAtmosphere = updateIslandAtmosphere;

/* ---------------------------------------------------------
   遮蔽フェード (2026/12/04 追加)
   島のカメラはプレイヤーの南・上方から見下ろすため、プレイヤーの
   手前(南側)に背の高い小道具があると、プレイヤーが隠れて見えなくなる。
   そこで「カメラ→プレイヤーの視線を遮っている間だけ、その小道具を
   半透明にする」仕組みを入れる。見た目だけの処理で、当たり判定・
   セーブ・ゲーム状態には一切触らない。
   対象は「プレイヤー(頭頂まで約1.6)と同程度以上の高さがあり、単体で
   視界を遮りうる小道具」だけに絞る:
     - 島の街灯(高さ約1.97)・ヤシの木(約2.05×scale)
     - 拡張帯(E・F)のヤシの木・パラソル(生成時に登録される)
     - デコレの一部(ISLAND_OCCLUSION_DECOR_PROFILES にある種類だけ)
   対象外: 建物・デコ部屋・噴水などの建造物、NPC、
   低くて体が隠れない物(ベンチ・花だん・岩・茂み・木箱など)、
   元から透けて見える物(干し網=ワイヤーフレーム、ウィルオウィスプ=
   半透明の浮遊光)。広くて低い物まで対象にすると、近くを通るたびに
   点滅して見えるため「高さ」で線を引いている。
--------------------------------------------------------- */
const ISLAND_OCCLUSION_FADE_OPACITY = 0.35; // 遮蔽中の不透明度(消さずに輪郭が残る半透明)
const ISLAND_OCCLUSION_FADE_SPEED = 5;      // フェード量(0→1)を1秒で進める量
const ISLAND_OCCLUSION_TARGET_Y = 0.85;     // 視線の終点とするプレイヤーの高さ(胸〜頭)

/** デコレ家具のうち遮蔽フェードの対象にする種類と、判定用の半径・高さ(モデルの実寸から設定) */
const ISLAND_OCCLUSION_DECOR_PROFILES: Record<string, { radius: number; height: number }> = {
  lamppost:  { radius: 0.30, height: 1.97 }, // がいとう(島の街灯と同じモデル)
  lantern:   { radius: 0.42, height: 1.49 }, // とうろう(石灯籠)
  parasol:   { radius: 0.70, height: 1.77 }, // パラソル席(傘が大きく広がる)
  palmtree:  { radius: 0.55, height: 2.05 }, // ヤシの木(scale 1 のとき)
  candycane: { radius: 0.22, height: 1.19 }, // キャンディケーン(細いので半径は小さく)
  cupcake:   { radius: 0.38, height: 1.05 }, // カップケーキ
  trophy:    { radius: 0.40, height: 1.18 }, // トロフィー
};

/**
 * カメラ→プレイヤーへの視線(線分)が、地面に立つ小道具の「縦軸の円柱」
 * (中心軸・半径 radius・高さ height)を通るかどうかを判定する純粋関数。
 * 視線は斜め下向きなので、根元の射影だけでは最接近点がずれる。
 * 「XZ平面で軸へ最接近する点」「上端への射影」「根元への射影」の
 * 3候補で視線と軸線分の最接近距離を評価し、その最小値で判定する。
 * テストから直接呼べるよう、数値だけを受け取る形にしてある。
 */
function islandOccluderBlocksView(
  camX: number, camY: number, camZ: number,
  targetX: number, targetY: number, targetZ: number,
  objX: number, objY: number, objZ: number,
  radius: number, height: number
): boolean {
  const dx = targetX - camX, dy = targetY - camY, dz = targetZ - camZ;
  const lenSq = dx * dx + dy * dy + dz * dz;
  if (lenSq < 1e-6) return false;
  // まずXZ平面での射影位置で「カメラとプレイヤーの間にあるか」を門番する。
  // プレイヤーより奥(またはカメラより手前)にある物は、近くても対象にしない。
  const lenSqXZ = dx * dx + dz * dz;
  if (lenSqXZ < 1e-6) return false;
  const tXZRaw = ((objX - camX) * dx + (objZ - camZ) * dz) / lenSqXZ;
  if (tXZRaw <= 0.01 || tXZRaw >= 0.99) return false;
  const clampT = (t: number) => Math.max(0, Math.min(1, t));
  const distSqAt = (t: number): number => {
    const qx = camX + dx * t, qy = camY + dy * t, qz = camZ + dz * t;
    const axisY = Math.max(objY, Math.min(objY + height, qy));
    const ex = qx - objX, ey = qy - axisY, ez = qz - objZ;
    return ex * ex + ey * ey + ez * ez;
  };
  const tTop = clampT(((objX - camX) * dx + (objY + height - camY) * dy + (objZ - camZ) * dz) / lenSq);
  const tBase = clampT(((objX - camX) * dx + (objY - camY) * dy + (objZ - camZ) * dz) / lenSq);
  const best = Math.min(distSqAt(clampT(tXZRaw)), distSqAt(tTop), distSqAt(tBase));
  return best < radius * radius;
}

/** フェード量(0=通常, 1=半透明)を1フレーム分だけ目標へ寄せる純粋関数 */
function islandOcclusionStepLevel(level: number, blocking: boolean, dt: number): number {
  const step = ISLAND_OCCLUSION_FADE_SPEED * Math.max(0, Math.min(dt, 0.05));
  if (blocking) return Math.min(1, level + step);
  return Math.max(0, level - step);
}

interface IslandOccluderFadeState {
  level: number;
  mats: Array<{ mat: any; baseOpacity: number; baseTransparent: boolean }>;
}

/**
 * 小道具グループの全マテリアルを複製し、フェード専用に差し替える(初回だけ)。
 * モデル生成側のマテリアルは原則オブジェクトごとに新規生成されるが、万一
 * 他のオブジェクトと共有されていても、複製した側だけを触るので他は透けない。
 * グループ内で共有されているマテリアルは、複製も1つにまとめて差し替える。
 */
function prepareIslandOccluderFade(root: any): IslandOccluderFadeState {
  const existing = root.userData.__islandOcclFade as IslandOccluderFadeState | undefined;
  if (existing) return existing;
  const state: IslandOccluderFadeState = { level: 0, mats: [] };
  const clones = new Map<any, any>();
  const swap = (mat: any) => {
    if (!clones.has(mat)) {
      const clone = mat.clone();
      clones.set(mat, clone);
      state.mats.push({ mat: clone, baseOpacity: clone.opacity, baseTransparent: !!clone.transparent });
    }
    return clones.get(mat);
  };
  root.traverse((child: any) => {
    if (!child.material) return;
    child.material = Array.isArray(child.material) ? child.material.map(swap) : swap(child.material);
  });
  root.userData.__islandOcclFade = state;
  return state;
}

/** フェード量をマテリアルへ反映する。通常状態(level 0)では元の透明設定へ完全に戻す */
function applyIslandOccluderFade(state: IslandOccluderFadeState): void {
  // 2026/12/16 修正(モーション点検ループ26): 線形だとフェード開始・終了の
  // 瞬間に不透明度の速度が跳んでいた。両端で速度0になる包絡に寄せる
  // (所要0.2秒・通常1・遮蔽中0.35・中点0.675は不変)
  const easedLevel = state.level * state.level * (3 - 2 * state.level);
  const factor = 1 - easedLevel * (1 - ISLAND_OCCLUSION_FADE_OPACITY);
  state.mats.forEach(({ mat, baseOpacity, baseTransparent }) => {
    mat.opacity = baseOpacity * factor;
    mat.transparent = state.level > 0 ? true : baseTransparent;
  });
}

interface IslandOccluderTarget { root: any; radius: number; height: number; }
const islandOccluderScratch: IslandOccluderTarget[] = [];

/** 遮蔽フェードの対象を毎フレーム集め直す(設置・撤去・移動にそのまま追従する) */
function collectIslandOccluders(out: IslandOccluderTarget[]): void {
  out.length = 0;
  // 島の常設小道具(デコモードで移動もできる街灯・ヤシの木)
  if (typeof islandLamps !== 'undefined') {
    islandLamps.forEach(lamp => out.push({ root: lamp, radius: 0.30, height: 1.97 }));
  }
  if (typeof islandTrees !== 'undefined') {
    islandTrees.forEach(tree => {
      const s = tree.scale && tree.scale.y ? tree.scale.y : 1;
      out.push({ root: tree, radius: 0.55 * s, height: 2.05 * s });
    });
  }
  // 拡張帯(E・F)の背の高い小道具は、生成時に islandExpansionTallProps へ登録される
  if (typeof islandExpansionTallProps !== 'undefined') {
    islandExpansionTallProps.forEach(p => out.push(p));
  }
  // デコレ(固定スポット・じゆう配置)。対象プロファイルのある種類だけを拾う
  if (typeof decorationPlacedMeshes !== 'undefined' && typeof placedDecorations !== 'undefined') {
    Object.keys(decorationPlacedMeshes).forEach(slotId => {
      const profile = ISLAND_OCCLUSION_DECOR_PROFILES[placedDecorations[slotId] || ''];
      const mesh = decorationPlacedMeshes[slotId];
      if (profile && mesh) out.push({ root: mesh, radius: profile.radius, height: profile.height });
    });
  }
  if (typeof decorationFreeMeshes !== 'undefined' && typeof freeDecorations !== 'undefined') {
    freeDecorations.forEach(rec => {
      const profile = ISLAND_OCCLUSION_DECOR_PROFILES[rec.itemKey];
      const mesh = decorationFreeMeshes[rec.id];
      if (profile && mesh) out.push({ root: mesh, radius: profile.radius, height: profile.height });
    });
  }
}

/**
 * 遮蔽フェードの毎フレーム更新。updateIslandAtmosphere から呼ばれる
 * (島が描画されるフレームでは必ず通り、カメラの状態を問わず動く)。
 */
function updateIslandOcclusionFade(dt: number): void {
  if (typeof islandPlayer === 'undefined' || !islandPlayer) return;
  const cam = islandCamera.position;
  const px = islandPlayer.position.x, pz = islandPlayer.position.z;
  const targetY = islandPlayer.position.y + ISLAND_OCCLUSION_TARGET_Y;
  // デコモード中は編集の邪魔にならないよう、遮蔽とみなさず全て元へ戻す方向にだけ進める
  const editing = (typeof decorationModeActive !== 'undefined') && !!decorationModeActive;
  collectIslandOccluders(islandOccluderScratch);
  islandOccluderScratch.forEach(entry => {
    const root = entry.root;
    if (!root || !root.parent) return; // シーンから外れている物は触らない
    // カメラは常にプレイヤーの周囲にいるため、遠い物は距離で先にふるい落とす
    const dxp = root.position.x - px, dzp = root.position.z - pz;
    let blocking = false;
    if (!editing && dxp * dxp + dzp * dzp < 100) {
      blocking = islandOccluderBlocksView(
        cam.x, cam.y, cam.z,
        px, targetY, pz,
        root.position.x, root.position.y, root.position.z,
        entry.radius, entry.height
      );
    }
    const state = root.userData.__islandOcclFade as IslandOccluderFadeState | undefined;
    if (!blocking && (!state || state.level <= 0)) return; // 通常状態の物は触らない(複製もしない)
    const st = state || prepareIslandOccluderFade(root);
    const next = islandOcclusionStepLevel(st.level, blocking, dt);
    if (next !== st.level) {
      st.level = next;
      applyIslandOccluderFade(st);
    }
  });
}

// 砂浜
// 2026/09/28 修正: 「島がまぶしい」対策で、明るい光の下でも白飛びしにくいよう少し濃くした(0xf0d89a→0xdfc17a)
const sand = new THREE.Mesh(
  new THREE.CylinderGeometry(14.2, 14.5, 0.3, 32),
  new THREE.MeshStandardMaterial({ color: 0xdfc17a, roughness: 1 })
);
sand.position.y = -0.16; // 表面がy=0になる高さ
sand.receiveShadow = true;
islandScene.add(sand);

// 草地
const islandGrass = new THREE.Mesh(
  new THREE.CylinderGeometry(13.4, 13.7, 0.28, 32),
  new THREE.MeshStandardMaterial({ color: 0x6bc96b, roughness: 1 })
);
islandGrass.position.y = -0.11; // 砂浜よりわずかに高くZファイティング回避
islandGrass.receiveShadow = true;
islandScene.add(islandGrass);
// 島の草は実機指摘（気持ち悪い）で外し、フィールドへ移した（js/field-grass.ts）。

// 広場 (石畳。ガチャ/パーティの建物と噴水を囲む中央エリア)
// ※ 以前は草地の表面(y=0.03)とぴったり同じ高さでZファイティング(ちらつき)していたため、
//    明確に浮かせて重なりを解消 (2026/07/25 修正)
// 2026/09/28 修正: 「島がまぶしい」対策で少し濃くした(0xdcd0b4→0xc7ba95)
const islandPlaza = new THREE.Mesh(
  new THREE.CylinderGeometry(6.6, 6.7, 0.06, 28),
  new THREE.MeshStandardMaterial({ color: 0xc7ba95, roughness: 0.95 })
);
islandPlaza.position.y = 0.02;
islandPlaza.receiveShadow = true; // 2026/12/24 修正: 広場だけ影を受けていなかった
islandScene.add(islandPlaza);

// 2026/12/24 追加: 島の地面表面の高さ(広場0.05/草地0.03/砂浜-0.01)。
// 住民・主人公の足元が表面へ沈まないよう、基準Yに使う。
function islandSurfaceHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r <= 6.6) return 0.05;
  if (r <= 13.4) return 0.03;
  if (r <= 14.2) return -0.01;
  return 0;
}
(window as any).islandSurfaceHeightAt = islandSurfaceHeightAt;

// 噴水 (広場中央)
const islandFountain = buildIslandFountain();
islandScene.add(islandFountain);

// ガチャの建物 (向かって左。2026/07/27 修正: 大きすぎたので縮小)
// 2026/08/13 修正: 誰も入れない書き割りだった問題への対応で「食材合成屋」として再利用する。
const islandShop = buildShopBuilding();
islandShop.scale.set(0.72, 0.72, 0.72);
islandShop.position.set(-6.5, 0, -2.6);
islandShop.rotation.y = 0.35;
islandScene.add(islandShop);
// ロック演出用に元のマテリアル色を保持しておく (2026/08/13 追加: 他の建物と同様に解放前は灰色にくすませる)
const islandShopOriginalColors: any[] = [];
islandShop.traverse((child: any) => {
  if (child.material && child.material.color) {
    islandShopOriginalColors.push({ mat: child.material, hex: child.material.color.getHex() });
  }
});

// アイテムショップの建物 (向かって右。桜餅の店として復活させる)
const islandHouse = buildHouseBuilding();
islandHouse.scale.set(0.72, 0.72, 0.72);
islandHouse.position.set(6.5, 0, -2.6);
islandHouse.rotation.y = -0.35;
islandScene.add(islandHouse);
// ロック演出用に元のマテリアル色を保持しておく
const islandHouseOriginalColors: any[] = [];
islandHouse.traverse((child: any) => {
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
const islandDiamondShopOriginalColors: any[] = [];
islandDiamondShop.traverse((child: any) => {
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
  // 2026/09/01 追加: 未解放の建物は「灰色にくすませる」だけでなく、建物そのものを
  // 島に見せないようにする(アイランド計画: 解放前の建物は表示しない方針)。
  islandDiamondShop.visible = unlocked;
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
  islandShop.visible = unlocked;
}
refreshFusionShopLockVisual();

/** ステージ2をクリア済みか (どうぐやの解放条件) */
function isItemShopUnlocked() {
  // 2026/09/01 修正(重要バグ): STAGES[n].unlocked は「そのステージに挑戦できる」フラグであり、
  // ステージ1クリア時点で既に stage2.unlocked=true になる(=クリア前から解放条件を満たしてしまう)。
  // 「ステージ2をクリア済みか」を正しく判定するには、他の店(食材合成屋・ダイヤショップ)と同じく
  // 次のステージ(no===3)が解放されているかで見る必要がある。
  const st = STAGES.find(s => s.no === 3);
  return !!(st && st.unlocked);
}

/** どうぐやの見た目を解放状況に合わせて更新する (未解放時は灰色にくすませる) */
function refreshItemShopLockVisual() {
  if (!islandHouseOriginalColors.length) return;
  const unlocked = isItemShopUnlocked();
  islandHouseOriginalColors.forEach(({ mat, hex }) => {
    mat.color.setHex(unlocked ? hex : 0x8a8378);
  });
  islandHouse.visible = unlocked;
}
refreshItemShopLockVisual();

// 街灯 (広場の対角2か所)。2026/12/08: 四隅4本から2本に間引いた
// (実機指摘「街灯も重なっていますし、こんななくていいかも」)。
// 夜の街灯(weather-time.ts)との二重配置も解消した。
const islandLamps: any[] = [];
[[-3.8, 3.4], [3.8, -4.6]].forEach(([x, z]) => {
  const lamp = buildLamppost();
  lamp.position.set(x, 0, z);
  islandScene.add(lamp);
  islandLamps.push(lamp);
});

// 広場のベンチ。主人公の出現場所近くが家具で詰まらないよう、常設は1台に絞る。
const islandBenches: any[] = [];
[[2.6, 4.2, -0.15]].forEach(([x, z, rot]) => {
  const bench = buildBench();
  bench.position.set(x, 0, z);
  bench.rotation.y = rot;
  islandScene.add(bench);
  islandBenches.push(bench);
});
// 2026/12/16 追加: Kenney「Cube Pets」(CC0)の猫・犬を配置する。
// 2026/12/17 変更: 猫は釣り桟橋の付け根脇、犬はベンチ脇(models-villagers.ts)。
// 素材到着前は手組みの簡易ペット、到着後に中身だけ素材姿へ替わる。
if (typeof (window as any).placeKenneyIslandPets === 'function') {
  (window as any).placeKenneyIslandPets(islandScene);
}

// ヤシの木 (草地の外周に散らす)
// 2026/08/11 修正: [6.4,-2.8]と[-6.6,-2.4]が、それぞれどうぐや(6.5,-2.6)と
// ガチャの建物(-6.5,-2.6)からの距離が約0.22しかなく、建物モデルに木がめり込んで
// 表示されていたため、建物と重ならない位置まで外側へ離した。
// 2026/12/06 整理: ユーザーの実機評価「島マップの初期にものがいっぱい置かれすぎてる」
// を受け、6本→3本に間引き、広場の内側ではなく外周寄り(半径約7.9)へ寄せた。
// 座標の根拠(いずれもフェーズAの可動半径8.5の内側):
//   [4.5, 6.5]  発見ポイント「浜辺の天然塩」(6.7,4.2)から約3.1、デコスポットdecoB1から約1.9
//   [2.0, -7.6] 発見ポイント「朝露ハーブ」(4.9,-7.0)から約3.0、ダイヤショップ(0,-6.6)から約2.2
//   [-8.0, -0.7] 食材合成屋(-6.5,-2.6)から約2.4、発見ポイント「月明かりの魚影」(-8.2,2.5)から約3.2
// 港の通路(約203°)・釣り桟橋の通路(約312°)にもかからない。
const islandTreeSpots = [
  [4.5, 6.5], [2.0, -7.6], [-8.0, -0.7],
];
const islandTrees: any[] = [];
islandTreeSpots.forEach(([x, z]) => {
  const tree = buildPalmTree(x!, z!, 0.9 + Math.random() * 0.3);
  tree.position.set(x!, 0, z!);
  islandScene.add(tree);
  islandTrees.push(tree);
});

// 2026/09/19: 島の密度を上げる目的で常設していた花壇・パラソル・灯籠などは撤去。
// デコレーションモードのアイテムと同じ見た目の小道具を自動配置していたため、
// プレイヤーが「自分で置いていない家具が勝手に置かれた」と受け取りやすかった。
// 島の飾りは、デコレーションの配置状態(placedDecorations)だけが管理する。

// 2026/09/01 追加(バグ修正): ISLAND_RADIUS(可動範囲=8.5)に対して草地の見た目半径が
// 13.4〜13.7もあり、「歩けそうに見えるのに透明な壁で止まる」という報告があったため、
// 実際に歩ける範囲の外周に岩を並べて境界を目に見える形にする。
// 港(約203°)・釣り桟橋(約312°)の方向だけは桟橋で外へ通り抜けられる必要があるため、
// その付近(ISLAND_BOUNDARY_GAPS)には岩を置かず開けておく。
//
// 2026/09/01 追加(段階解放対応): 島の可動範囲がステージ進行でフェーズA→B→Cと
// 広がるようになったため、境界岩リングも「読み込み時に一度だけ生成」ではなく、
// フェーズが切り替わるたびに古い岩を撤去して新しい半径で作り直せる形にする。
// 2026/10/08 変更: 港を約347°→約203°へ移したので、「あき」も2か所に分けた。
//   ・釣り桟橋(約312°): 300〜326°(以前は港の方角も含めて290〜360°を丸ごと開けていた)
//   ・港(約203°): 190〜216°(通路の両脇に来る岩を外すため)
// 2026/12/06 整理: 岩の間隔を14°→21°に広げ、大きさも少し小さくした(22個→16個)。
// 21°刻みでは港の通路(約203°)の両脇は189°と210°で、210°はあきの中、189°は通路中心から
// 約2.1離れて通路(幅±0.9)にかからない。釣り桟橋(約312°)も294°と315°で、315°はあきの中、
// 294°は約2.7離れる。境界が見える役割は保ちつつ、岩の輪の圧迫感を減らす。
// どちらも「その方角の桟橋で外へ通り抜けられる」ための開口なので、港/釣り桟橋を動かしたら必ず合わせること
// (test_suite.js に、港の角度があきの中に入っているかの回帰テストがある)。
const ISLAND_BOUNDARY_GAPS: Array<{ from: number; to: number }> = [
  { from: 300, to: 326 }, // 釣り桟橋
  { from: 190, to: 216 }, // 港
];
function isInIslandBoundaryGap(deg: number): boolean {
  return ISLAND_BOUNDARY_GAPS.some(g => deg >= g.from && deg <= g.to);
}
let islandBoundaryRocks: any[] = []; // 現在配置中の境界岩(撤去用に参照を保持)
let islandBoundaryRockAngles: number[] = [];
let islandBoundaryRockRadius: number | null = null; // 岩がいま置かれている半径(拡張演出の追従用)
let islandGrowthEffectTargetRadius: number | null = null; // 拡張演出が岩を運んでいる先の半径

// 2026/12/15 修正(モーション点検): 岩の見た目(内部の回転・全体の回転・倍率)は
// index 基準の決定的な乱数で決める。作り直しても同じ岩は同じ見た目になる。
function boundaryRockSeededRandom(index: number): () => number {
  let seed = ((index + 1) * 2654435761) >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

interface IslandMovableDecorationSaveState {
  // 2026/12/25 修正(周T): 「まわす」で変えた向きも保存する(任意項目。
  // 向きが無い旧セーブは初期の向きで読む)。位置だけ保存していたため、
  // 再読み込みで向きが初期へ戻り、控え復元では前の向きが残っていた。
  fountain?: { x: number; z: number; rotationY?: number };
  boundaryRockAngles?: number[];
  boundaryRockRotations?: number[];
  props?: Record<string, { x: number; z: number; rotationY?: number }>;
}

function buildBoundaryRocks(radius: number): void {
  const boundaryRadius = radius + 0.15; // 可動範囲のすぐ外側
  // 配置角度を先に確定する(保存された角度があればそれを使う)
  const angles: number[] = [];
  // 2026/12/06 整理: 間隔14°→21°(上記の理由。test_suite.js がこの刻みを読み取って通路の安全を検査する)
  for (let deg = 0; deg < 360; deg += 21) {
    if (isInIslandBoundaryGap(deg)) continue;
    const savedAngle = islandBoundaryRockAngles[angles.length];
    const angle: number = typeof savedAngle === 'number' && Number.isFinite(savedAngle) ? savedAngle : deg;
    islandBoundaryRockAngles[angles.length] = angle;
    angles.push(angle);
  }

  // 2026/12/15 修正(モーション点検): 岩の数が合っていれば作り直さず、位置だけ
  // 合わせる。島へ帰るたびの同期(openIslandOverlay)で岩が作り直され、
  // ランダムな回転・倍率で見た目が変わっていた。半径が変わったときも
  // 同じ岩を移すだけなので、拡張前後で岩の個性が保たれる。
  if (islandBoundaryRocks.length === angles.length && angles.length > 0) {
    // 拡張演出が岩を運んでいる最中に島へ戻って同期されても、岩を先に跳ばせない
    // (演出の完了時に新半径へ置き直される)
    if (islandGrowthEffectTargetRadius !== null
      && Math.abs(radius - islandGrowthEffectTargetRadius) < 1e-9
      && islandBoundaryRockRadius !== radius) {
      return;
    }
    islandBoundaryRocks.forEach((rock, index) => {
      const rad = angles[index]! * Math.PI / 180;
      rock.position.set(Math.sin(rad) * boundaryRadius, 0, Math.cos(rad) * boundaryRadius);
    });
    islandBoundaryRockRadius = radius;
    return;
  }

  // 数が合わないときだけ作り直す(初回生成など)
  // 2026/09/02 修正: 島の広がり方が「大きな2回のジャンプ」から「毎ステージクリアで
  // 少しずつ」に変わり、この再生成の回数が生涯2回→最大12回まで増えたため、
  // battle-scene.tsのdisposeModel()と同じ要領でジオメトリ/マテリアルもきちんと
  // 破棄するようにする(以前はscene.remove()だけで、GPUリソースの解放漏れがあった)。
  islandBoundaryRocks.forEach(rock => {
    islandScene.remove(rock);
    if (typeof disposeModel === 'function') {
      disposeModel(rock);
    } else {
      rock.traverse((o: any) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((mat: any) => mat.dispose());
        }
      });
    }
  });
  islandBoundaryRocks = [];

  angles.forEach((angle, rockIndex) => {
    const rad = angle * Math.PI / 180;
    const bx = Math.sin(rad) * boundaryRadius;
    const bz = Math.cos(rad) * boundaryRadius;
    const seededRandom = boundaryRockSeededRandom(rockIndex);
    const boundaryRock = buildRockClusterProp(0x8a8a86, seededRandom);
    boundaryRock.position.set(bx, 0, bz);
    boundaryRock.rotation.y = seededRandom() * Math.PI * 2;
    const rs = 0.32 + seededRandom() * 0.14; // 2026/12/06 整理: 0.36〜0.54 → 0.32〜0.46 に少し小さく
    boundaryRock.scale.set(rs, rs, rs);
    islandScene.add(boundaryRock);
    islandBoundaryRocks.push(boundaryRock);
  });
  islandBoundaryRockRadius = radius;
}
buildBoundaryRocks(getCurrentIslandRadius());

function getIslandMovableDecorationTargets(): Array<{ id: string; label: string; x: number; z: number; radius: number; rotationY: number }> {
  return [
    // 2026/11/18 修正: 衝突半径を20〜30%スリム化し、島の移動ストレスを軽減。
    // 2026/12/25 修正(周T): デコの undo が向きも戻せるよう rotationY を返す。
    { id: 'fountain', label: '噴水', x: islandFountain.position.x, z: islandFountain.position.z, radius: 1.55, rotationY: islandFountain.rotation.y },
    ...islandLamps.map((lamp, index) => ({
      id: `lamp-${index}`,
      label: '街灯',
      x: lamp.position.x,
      z: lamp.position.z,
      radius: 0.32,
      rotationY: lamp.rotation.y,
    })),
    ...islandBenches.map((bench, index) => ({
      id: `bench-${index}`,
      label: 'ベンチ',
      x: bench.position.x,
      z: bench.position.z,
      radius: 0.60,
      rotationY: bench.rotation.y,
    })),
    ...islandTrees.map((tree, index) => ({
      id: `tree-${index}`,
      label: 'ヤシの木',
      x: tree.position.x,
      z: tree.position.z,
      radius: 0.52,
      rotationY: tree.rotation.y,
    })),
    ...islandBoundaryRocks.map((rock, index) => ({
      id: `boundary-rock-${index}`,
      label: '外周の岩',
      x: rock.position.x,
      z: rock.position.z,
      radius: 0.45,
      rotationY: rock.rotation.y,
    })),
  ];
}

function getIslandMovableDecorationMesh(id: string): any {
  if (id === 'fountain') return islandFountain;
  const propMatch = id.match(/^(lamp|bench|tree)-(\d+)$/);
  if (propMatch) {
    const props = propMatch[1] === 'lamp' ? islandLamps : propMatch[1] === 'bench' ? islandBenches : islandTrees;
    return props[Number(propMatch[2])] || null;
  }
  const rockMatch = id.match(/^boundary-rock-(\d+)$/);
  if (rockMatch) return islandBoundaryRocks[Number(rockMatch[1])] || null;
  return null;
}
window.getIslandMovableDecorationMesh = getIslandMovableDecorationMesh;

function moveIslandDecoration(id: string, x: number, z: number, rotationY?: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (id === 'fountain') {
    islandFountain.position.set(x, 0, z);
    if (typeof rotationY === 'number' && Number.isFinite(rotationY)) islandFountain.rotation.y = rotationY;
    if (typeof window.registerIslandDynamicObstacle === 'function') {
      window.registerIslandDynamicObstacle('island-fountain', x, z, 1.55);
    }
    return true;
  }
  const propMatch = id.match(/^(lamp|bench|tree)-(\d+)$/);
  if (propMatch) {
    const [, type, indexText] = propMatch;
    const index = Number(indexText);
    const props = type === 'lamp' ? islandLamps : type === 'bench' ? islandBenches : islandTrees;
    const prop = props[index];
    if (!prop) return false;
    prop.position.set(x, 0, z);
    if (typeof rotationY === 'number' && Number.isFinite(rotationY)) prop.rotation.y = rotationY;
    const radius = type === 'lamp' ? 0.32 : type === 'bench' ? 0.60 : 0.52;
    if (typeof window.registerIslandDynamicObstacle === 'function') {
      window.registerIslandDynamicObstacle(`island-decoration:${id}`, x, z, radius);
    }
    return true;
  }
  const match = id.match(/^boundary-rock-(\d+)$/);
  if (!match) return false;
  const index = Number(match[1]);
  const rock = islandBoundaryRocks[index];
  if (!rock) return false;
  const angle = Math.atan2(x, z) * 180 / Math.PI;
  islandBoundaryRockAngles[index] = (angle + 360) % 360;
  const radius = getCurrentIslandRadius() + 0.15;
  const radians = islandBoundaryRockAngles[index] * Math.PI / 180;
  rock.position.set(Math.sin(radians) * radius, 0, Math.cos(radians) * radius);
  if (typeof rotationY === 'number' && Number.isFinite(rotationY)) rock.rotation.y = rotationY;
  islandBoundaryRockRadius = getCurrentIslandRadius();
  return true;
}

// 2026/12/14 追加(夜間点検): 可動家具の初期位置。項目が無い旧セーブの
// 読み込みや新しい冒険では、前のセーブで動かした位置が残らないよう
// ここへ戻す(restoreIslandMovableDecorationSaveState が使う)。
const ISLAND_MOVABLE_DEFAULTS = {
  // 2026/12/25 修正(周T): 初期の向きも控える(向きなし旧セーブ・新しい
  // 冒険で、前のセーブの向きが残らないようにするため)。
  fountain: { x: islandFountain.position.x, z: islandFountain.position.z, rotationY: islandFountain.rotation.y },
  boundaryRockAngles: [...islandBoundaryRockAngles],
  boundaryRockRotations: islandBoundaryRocks.map((rock) => rock.rotation.y),
  props: Object.fromEntries([
    ...islandLamps.map((o, i) => [`lamp-${i}`, { x: o.position.x, z: o.position.z, rotationY: o.rotation.y }]),
    ...islandBenches.map((o, i) => [`bench-${i}`, { x: o.position.x, z: o.position.z, rotationY: o.rotation.y }]),
    ...islandTrees.map((o, i) => [`tree-${i}`, { x: o.position.x, z: o.position.z, rotationY: o.rotation.y }]),
  ]) as Record<string, { x: number; z: number; rotationY: number }>,
};

function getIslandMovableDecorationSaveState(): IslandMovableDecorationSaveState {
  const props: Record<string, { x: number; z: number; rotationY: number }> = {};
  const savePropLocations = (prefix: string, objects: any[]) => objects.forEach((object, index) => {
    props[`${prefix}-${index}`] = { x: object.position.x, z: object.position.z, rotationY: object.rotation.y };
  });
  savePropLocations('lamp', islandLamps);
  savePropLocations('bench', islandBenches);
  savePropLocations('tree', islandTrees);
  return {
    fountain: { x: islandFountain.position.x, z: islandFountain.position.z, rotationY: islandFountain.rotation.y },
    boundaryRockAngles: [...islandBoundaryRockAngles],
    boundaryRockRotations: islandBoundaryRocks.map((rock) => rock.rotation.y),
    props,
  };
}

function restoreIslandMovableDecorationSaveState(state: IslandMovableDecorationSaveState | null | undefined): void {
  // 2026/12/14 修正(夜間点検): 項目が無い・欠けている場合は初期位置へ戻す。
  // 以前は何もしないため、項目の無い旧セーブを読み込んだときや新しい冒険で、
  // 前のセーブで動かした噴水・街灯・ベンチ・木・境界岩の位置が残り、
  // 次のセーブで新しい冒険の記録として書き出されていた。
  // 2026/12/25 修正(周T): 向きも復元する。保存に向きが無い・壊れている
  // 場合は初期の向きへ寄せ、前のセーブの向きを残さない。
  const fountain = state?.fountain;
  if (fountain && Number.isFinite(fountain.x) && Number.isFinite(fountain.z)) {
    islandFountain.position.set(fountain.x, 0, fountain.z);
    islandFountain.rotation.y = Number.isFinite(fountain.rotationY)
      ? fountain.rotationY! : ISLAND_MOVABLE_DEFAULTS.fountain.rotationY;
  } else {
    islandFountain.position.set(ISLAND_MOVABLE_DEFAULTS.fountain.x, 0, ISLAND_MOVABLE_DEFAULTS.fountain.z);
    islandFountain.rotation.y = ISLAND_MOVABLE_DEFAULTS.fountain.rotationY;
  }
  const applyProp = (id: string, position: { x: number; z: number; rotationY?: number } | undefined) => {
    const match = id.match(/^(lamp|bench|tree)-(\d+)$/);
    if (!match || !position || !Number.isFinite(position.x) || !Number.isFinite(position.z)) return;
    const props = match[1] === 'lamp' ? islandLamps : match[1] === 'bench' ? islandBenches : islandTrees;
    const prop = props[Number(match[2])];
    if (!prop) return;
    prop.position.set(position.x, 0, position.z);
    // 向きが無い記録(旧セーブ)では、直前に当てた初期の向きを保つ
    if (Number.isFinite(position.rotationY)) prop.rotation.y = position.rotationY;
  };
  // まず全て初期位置へ戻し、保存されている分だけ上書きする
  Object.entries(ISLAND_MOVABLE_DEFAULTS.props).forEach(([id, position]) => applyProp(id, position));
  if (state?.props) {
    Object.entries(state.props).forEach(([id, position]) => applyProp(id, position));
  }
  if (Array.isArray(state?.boundaryRockAngles) && state.boundaryRockAngles.length > 0) {
    // 2026/12/15 修正(セーブ夜間点検): 角度配列が巨大だと岩の生成で固まるため上限で切る
    islandBoundaryRockAngles = state.boundaryRockAngles
      .slice(0, 128)
      .filter(angle => Number.isFinite(angle))
      .map(angle => ((angle % 360) + 360) % 360);
    buildBoundaryRocks(getCurrentIslandRadius());
  } else {
    islandBoundaryRockAngles = [...ISLAND_MOVABLE_DEFAULTS.boundaryRockAngles];
    buildBoundaryRocks(getCurrentIslandRadius());
  }
  // 2026/12/25 修正(周T): 境界岩の向きも復元する。岩の数が合っていると
  // buildBoundaryRocks は作り直さないため、向きなし復元でも前の向きが
  // 残っていた。保存が無い・壊れている岩は初期の向きへ寄せる。
  islandBoundaryRocks.forEach((rock, index) => {
    const saved = Array.isArray(state?.boundaryRockRotations)
      ? state.boundaryRockRotations[index] : undefined;
    if (Number.isFinite(saved)) {
      rock.rotation.y = saved as number;
    } else if (Number.isFinite(ISLAND_MOVABLE_DEFAULTS.boundaryRockRotations[index])) {
      rock.rotation.y = ISLAND_MOVABLE_DEFAULTS.boundaryRockRotations[index]!;
    }
  });
  if (typeof window.registerIslandDynamicObstacle === 'function') {
    window.registerIslandDynamicObstacle('island-fountain', islandFountain.position.x, islandFountain.position.z, 1.55);
    getIslandMovableDecorationTargets().filter(target => /^(lamp|bench|tree)-/.test(target.id))
      .forEach(target => window.registerIslandDynamicObstacle(`island-decoration:${target.id}`, target.x, target.z, target.radius));
  }
}
window.getIslandMovableDecorationTargets = getIslandMovableDecorationTargets;
window.moveIslandDecoration = moveIslandDecoration;
window.getIslandMovableDecorationSaveState = getIslandMovableDecorationSaveState;
window.restoreIslandMovableDecorationSaveState = restoreIslandMovableDecorationSaveState;
window.registerIslandDynamicObstacle?.('island-fountain', islandFountain.position.x, islandFountain.position.z, 1.55);

/**
 * フェーズC(ステージ13解放=ポストゲーム)の最終エリア。感謝の広場を、
 * 境界岩と同じ帯(半径13.4付近)の、デコレーションスロット(island-decoration.tsが使う
 * 60°/150°/222°)と重ならない位置に配置する。一度作ったら撤去しない(ポストゲームなので後戻りしない)。
 * 見晴らし台は2026/12/11に撤去した(ユーザーの決定。家具のみはらし台とあわせて撤去)。
 */
let phaseCLandmarksBuilt = false;
function buildPhaseCLandmarksIfNeeded(radius: number): void {
  // 2026/12/14 撤去(ユーザー決定): ありがとう広場はなくした
  if (phaseCLandmarksBuilt || radius < ISLAND_RADIUS_PHASE_C) return;
  phaseCLandmarksBuilt = true;
}

/**
 * 2026/12/03 追加(島の拡張E・F): 広がった帯を「島らしい浜辺」にするための配置表。
 * 角度は x=sin, z=cos 基準。港のあき(190〜216°)・釣り桟橋のあき(300〜326°)と、
 * 固定デコスポット・建物・ランドマークと重ならない角度を選んである。
 * kind: palm=ヤシの木 / rock=岩 / shell=貝殻 / starfish=ヒトデ / tidepool=潮だまり /
 *       parasol=ビーチパラソル / sign=看板(textに表示する文字)。
 * Eは「南の浜辺」(半径14.5〜15.6)、Fは「夕日の入り江」(半径15.6〜16.8)。
 */
interface ExpansionBandProp { kind: string; deg: number; radius: number; text?: string; }
const EXPANSION_E_BAND_PROPS: ExpansionBandProp[] = [
  { kind: 'palm', deg: 330, radius: 15.1 }, // 2026/12/14: ありがとうひろばの看板とヒトデ(340度)と重ならない位置へ
  { kind: 'palm', deg: 120, radius: 15.1 },
  { kind: 'palm', deg: 230, radius: 15.1 },
  { kind: 'rock', deg: 50, radius: 15.2 },
  { kind: 'rock', deg: 140, radius: 15.2 },
  { kind: 'rock', deg: 262, radius: 15.2 },
  { kind: 'shell', deg: 5, radius: 15.1 },
  { kind: 'shell', deg: 85, radius: 15.1 },
  { kind: 'shell', deg: 145, radius: 15.1 },
  { kind: 'shell', deg: 275, radius: 15.1 },
  { kind: 'starfish', deg: 40, radius: 15.0 },
  { kind: 'starfish', deg: 352, radius: 15.0 }, // 2026/12/14: ヤシの木(338°)と近すぎたためずらした
  { kind: 'tidepool', deg: 95, radius: 15.0 },
  { kind: 'tidepool', deg: 240, radius: 15.0 },
  { kind: 'sign', deg: 60, radius: 14.9, text: '南の浜辺' },
];
const EXPANSION_F_BAND_PROPS: ExpansionBandProp[] = [
  { kind: 'parasol', deg: 255, radius: 16.2 },
  { kind: 'palm', deg: 150, radius: 16.3 },
  { kind: 'palm', deg: 275, radius: 16.3 },
  { kind: 'rock', deg: 30, radius: 16.3 },
  { kind: 'rock', deg: 125, radius: 16.3 },
  { kind: 'shell', deg: 80, radius: 16.3 },
  { kind: 'shell', deg: 185, radius: 16.3 },
  { kind: 'shell', deg: 220, radius: 16.3 },
  { kind: 'shell', deg: 335, radius: 16.3 },
  { kind: 'starfish', deg: 100, radius: 16.2 },
  { kind: 'starfish', deg: 170, radius: 16.2 },
  { kind: 'tidepool', deg: 70, radius: 16.2 },
  { kind: 'tidepool', deg: 270, radius: 16.2 },
  { kind: 'sign', deg: 0, radius: 16.2, text: '夕日の入り江' },
];
// 立ち入り禁止にする帯の小道具の当たり判定半径(ヤシの木は島の既存の木と同じ0.52)。
const EXPANSION_BAND_OBSTACLE_RADII: Record<string, number> = {
  palm: 0.52, rock: 0.45, parasol: 1.05, sign: 0.3,
};
// 2026/12/04 追加: 遮蔽フェード(プレイヤーが隠れたら半透明)の対象として登録する帯小道具。
// 背の高さと大きさが対象条件を満たすのはヤシの木とパラソルだけ(岩・貝殻・看板などは低い)。
const islandExpansionTallProps: Array<{ root: any; radius: number; height: number }> = [];
let expansionEBandBuilt = false;
let expansionFBandBuilt = false;

function bandPropPos(deg: number, radius: number): { x: number; z: number } {
  const rad = deg * Math.PI / 180;
  return { x: Math.sin(rad) * radius, z: Math.cos(rad) * radius };
}

/**
 * 2026/12/03 追加(島の拡張E・F): 帯の小道具を1つ作る。ヤシの木・岩・パラソルは
 * 既存のビルダーを流用し、貝殻・ヒトデ・潮だまりは models-scenery.ts の新ビルダーを使う。
 * 看板は柱2本+プレートの組。立体物だけ当たり判定を付ける(貝殻・ヒトデ・潮だまりは踏める)。
 */
function buildExpansionBandProp(prop: ExpansionBandProp, keyPrefix: string, index: number): any {
  const { x, z } = bandPropPos(prop.deg, prop.radius);
  let mesh: any = null;
  if (prop.kind === 'palm') {
    mesh = buildPalmTree(x, z, 0.9 + ((prop.deg % 5) * 0.06));
  } else if (prop.kind === 'rock') {
    mesh = buildRockClusterProp();
    mesh.position.set(x, 0, z);
    mesh.rotation.y = (prop.deg * Math.PI / 180) * 3;
  } else if (prop.kind === 'shell') {
    mesh = buildShellProp();
    mesh.position.set(x, 0, z);
    mesh.rotation.y = prop.deg * Math.PI / 180;
  } else if (prop.kind === 'starfish') {
    mesh = buildStarfishProp();
    mesh.position.set(x, 0, z);
    mesh.rotation.y = prop.deg * Math.PI / 180;
  } else if (prop.kind === 'tidepool') {
    mesh = buildTidePoolProp();
    mesh.position.set(x, 0, z);
  } else if (prop.kind === 'parasol') {
    mesh = buildParasolTable(0xff8c42);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = (prop.deg * Math.PI / 180) + Math.PI;
  } else if (prop.kind === 'sign') {
    const g = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({ color: 0x8a6238, flatShading: true });
    [-0.4, 0.4].forEach(px => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.6, 6), postMat);
      post.position.set(px, 0.3, 0);
      g.add(post);
    });
    const plate = buildSignboard(prop.text || '浜辺');
    plate.position.y = 0.75;
    g.add(plate);
    g.position.set(x, 0, z);
    g.rotation.y = (prop.deg * Math.PI / 180) + Math.PI; // 島の中心を向く
    mesh = g;
  }
  if (!mesh) return null;
  islandScene.add(mesh);
  // 2026/12/04 追加: 背の高い帯小道具(ヤシの木・パラソル)は遮蔽フェードの対象に登録する
  if (prop.kind === 'palm') {
    const s = mesh.scale && mesh.scale.y ? mesh.scale.y : 1;
    islandExpansionTallProps.push({ root: mesh, radius: 0.55 * s, height: 2.05 * s });
  } else if (prop.kind === 'parasol') {
    islandExpansionTallProps.push({ root: mesh, radius: 0.70, height: 1.77 });
  }
  const obstacleRadius = EXPANSION_BAND_OBSTACLE_RADII[prop.kind];
  if (typeof obstacleRadius === 'number' && typeof window.registerIslandDynamicObstacle === 'function') {
    window.registerIslandDynamicObstacle(`${keyPrefix}-${prop.kind}-${index}`, x, z, obstacleRadius);
  }
  return mesh;
}

// 拡張演出中に新しく作られた帯(湿った砂・小道具)の出現を演出へ合わせるための控え。
// 同期の時点で最終形で出すと、輪・岩が広がる前に帯だけ瞬時に現れていた。
interface IslandGrowthBandReveal { obj: any; baseScale: { x: number; y: number; z: number }; wetSand: boolean; }
let islandGrowthBandCollect = false;
let islandGrowthBandReveal: IslandGrowthBandReveal[] = [];
let islandGrowthEffectCurrentRadius: number | null = null;
function registerIslandGrowthBandReveal(obj: any, wetSand = false): void {
  if (!islandGrowthBandCollect || !obj) return;
  const baseScale = { x: obj.scale.x, y: obj.scale.y, z: obj.scale.z };
  islandGrowthBandReveal.push({ obj, baseScale, wetSand });
  if (wetSand) {
    obj.material.transparent = true;
    obj.material.opacity = 0;
  } else {
    obj.scale.set(baseScale.x * 0.001, baseScale.y * 0.001, baseScale.z * 0.001);
  }
}
function finishIslandGrowthBandReveal(reveal: IslandGrowthBandReveal[]): void {
  reveal.forEach(({ obj, baseScale, wetSand }) => {
    obj.scale.set(baseScale.x, baseScale.y, baseScale.z);
    if (wetSand) { obj.material.opacity = 1; obj.material.transparent = false; }
  });
}

/**
 * 2026/12/03 追加(島の拡張E): 南の浜辺を作る。拡張Eの購入時と、購入済みセーブの
 * ロード時に一度だけ呼ばれる(冪等)。湿った砂のリング(14.5〜15.6)で新しい帯が
 * 浜辺だと分かるようにし、ヤシの木・岩・貝殻・ヒトデ・潮だまり・看板を置く。
 */
function buildExpansionEBandIfNeeded(): void {
  if (expansionEBandBuilt) return;
  if (typeof getIslandExpansionLevel !== 'function' || getIslandExpansionLevel() < 2) return;
  expansionEBandBuilt = true;
  const wetSand = new THREE.Mesh(
    new THREE.RingGeometry(14.5, 15.6, 48),
    new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 1 })
  );
  wetSand.rotation.x = -Math.PI / 2;
  wetSand.position.y = 0.005;
  wetSand.receiveShadow = true;
  islandScene.add(wetSand);
  registerIslandGrowthBandReveal(wetSand, true);
  EXPANSION_E_BAND_PROPS.forEach((prop, i) => registerIslandGrowthBandReveal(buildExpansionBandProp(prop, 'expansion-e', i)));
}

/**
 * 2026/12/03 追加(島の拡張F): 夕日の入り江を作る。拡張Fの購入時と、購入済みセーブの
 * ロード時に一度だけ呼ばれる(冪等)。湿った砂のリング(15.6〜16.8)に、パラソル・
 * ヤシの木・岩・貝殻・ヒトデ・潮だまり・看板を置く。
 */
function buildExpansionFBandIfNeeded(): void {
  if (expansionFBandBuilt) return;
  if (typeof getIslandExpansionLevel !== 'function' || getIslandExpansionLevel() < 3) return;
  expansionFBandBuilt = true;
  const wetSand = new THREE.Mesh(
    new THREE.RingGeometry(15.6, 16.8, 48),
    new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 1 })
  );
  wetSand.rotation.x = -Math.PI / 2;
  wetSand.position.y = 0.006;
  wetSand.receiveShadow = true;
  islandScene.add(wetSand);
  registerIslandGrowthBandReveal(wetSand, true);
  EXPANSION_F_BAND_PROPS.forEach((prop, i) => registerIslandGrowthBandReveal(buildExpansionBandProp(prop, 'expansion-f', i)));
}

/**
 * 境界岩・感謝の広場・桟橋の食い込み位置など、「見た目」だけを現在の半径に
 * 同期させる関数。報酬の付与は行わないので、セーブロード時など何度呼んでも安全。
 */
/**
 * 島が広がった瞬間の演出 (2026/09/03 追加)。
 * 「毎ステージクリアで少しずつ広がる」ようにしたものの、1回あたりの伸び幅が
 * 0.4ユニット前後と小さく、トースト文言だけでは変化に気づきにくいとの指摘を受けて追加。
 * 金色の輪が旧の境界から新しい境界まで外へ広がり、輪に沿ってきらめく粒が追従する。
 * 既存のbattle-effects.tsの「スキル演出の輪」と同じ、自前のrequestAnimationFrameループで
 * 完結する使い切りエフェクト(このシーンの通常の毎フレーム更新には組み込まない)。
 */
let islandGrowthEffectGeneration = 0;
function playIslandGrowthEffect(oldRadius: number, newRadius: number): void {
  if (!(newRadius > oldRadius + 0.01)) return; // 変化がほぼ無いなら演出しない
  const generation = ++islandGrowthEffectGeneration;
  islandGrowthEffectTargetRadius = newRadius;
  islandGrowthEffectCurrentRadius = oldRadius;
  const bandReveal = islandGrowthBandReveal;
  islandGrowthBandReveal = [];
  const disposeFn = (typeof disposeModel === 'function') ? disposeModel : null;
  const disposeObj = (o: any) => {
    if (disposeFn) { disposeFn(o); return; }
    o.traverse((c: any) => {
      if (c.geometry) c.geometry.dispose();
      if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach((m: any) => m.dispose());
    });
  };

  // 広がっていく金色の輪(旧境界のすぐ内側〜外側の幅を持たせ、新境界までスケールで広げる)
  const ringGeo = new THREE.RingGeometry(oldRadius - 0.25, oldRadius + 0.25, 64);
  // 出現瞬間に不透明度0.55でポップしないよう0で作り、更新側で上げる
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0, side: THREE.DoubleSide });
  const ring: any = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  islandScene.add(ring);

  // 輪に沿って旧境界から新境界へ飛んでいくきらめく粒(釣り桟橋・港のすき間は避ける)
  const sparkles: any[] = [];
  const SPARKLE_COUNT = 24;
  for (let i = 0; i < SPARKLE_COUNT; i++) {
    const deg = (i / SPARKLE_COUNT) * 360;
    if (isInIslandBoundaryGap(deg)) continue;
    const rad = deg * Math.PI / 180;
    const sparkle: any = new THREE.Mesh(
      new THREE.SphereGeometry(0.06 + Math.random() * 0.04, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0 })
    );
    sparkle.userData.rad = rad;
    // 2026/12/15 修正(モーション点検): 初期Yは更新式の t=0 の値と一致させる
    // (以前はランダムな初期Yから更新式の値へ跳んでいた)
    sparkle.position.set(Math.sin(rad) * oldRadius, 0.3 + Math.sin(rad) * 0.15, Math.cos(rad) * oldRadius);
    islandScene.add(sparkle);
    sparkles.push(sparkle);
  }

  const DURATION = 1600;
  const scaleTarget = newRadius / oldRadius;
  // 2026/12/16 修正(モーション点検ループ16): 経過は実時間でなくrAFの
  // dt積算(縦持ち中は0・タブ復帰は100msまで)。以前は縦持ち・タブ非表示の
  // 間に1600msが消費され、戻った瞬間に輪・粒・拡張帯が最終形へ跳んでいた。
  let growthElapsedMs = 0;
  let growthLastAt = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  (function animateGrowth() {
    const growthNowAt = performance.now();
    growthElapsedMs += (window as any).isPortraitOrientationBlocked?.()
      ? 0 : Math.min(100, Math.max(0, growthNowAt - growthLastAt));
    growthLastAt = growthNowAt;
    if (generation !== islandGrowthEffectGeneration) {
      // 新しい拡張演出に追い越されたら、この輪と粒だけ片付けて岩は触らない。
      // 帯の小道具は縮んだまま残らないよう最終形へ戻す
      finishIslandGrowthBandReveal(bandReveal);
      islandScene.remove(ring);
      disposeObj(ring);
      sparkles.forEach(sp => { islandScene.remove(sp); disposeObj(sp); });
      return;
    }
    const t = Math.min(1, growthElapsedMs / DURATION);
    const eased = 1 - Math.pow(1 - t, 3); // ease-out(勢いよく広がって、ふわっと止まる)
    const s = 1 + (scaleTarget - 1) * eased;
    ring.scale.set(s, s, 1);
    // 出現側も短い包絡を掛ける(最大0.55/0.9・1600ms・半径は不変)
    const growthFadeInRaw = Math.min(1, t / 0.15);
    const growthFadeIn = growthFadeInRaw * growthFadeInRaw * (3 - 2 * growthFadeInRaw);
    // 消える側も両端速度0の包絡(ループ27。線形だと消え切りで速度が跳んだ。
    // 1600ms・最大0.55・中点0.275は不変)
    const growthFadeOutRaw = Math.max(0, Math.min(1, 1 - t));
    const growthFadeOut = growthFadeOutRaw * growthFadeOutRaw * (3 - 2 * growthFadeOutRaw);
    ring.material.opacity = 0.55 * growthFadeOut * growthFadeIn;
    const r = oldRadius + (newRadius - oldRadius) * eased;
    // 2026/12/15 修正(モーション点検): 境界岩も輪に合わせて外へ移す。
    // 以前は同期の時点で岩だけ新半径へ跳び、輪が後から追いかけていた。
    islandBoundaryRocks.forEach((rock, index) => {
      const angle = islandBoundaryRockAngles[index];
      if (typeof angle !== 'number' || !Number.isFinite(angle)) return;
      const rad = angle * Math.PI / 180;
      rock.position.set(Math.sin(rad) * (r + 0.15), 0, Math.cos(rad) * (r + 0.15));
    });
    islandBoundaryRockRadius = r;
    // 砂浜scale・波紋半径も輪と同じeased半径へ合わせる(同期時点で最終形へ跳ばない)。
    // 半径・購入条件・当たり判定は不変で、見た目の半径だけを補間する。
    islandGrowthEffectCurrentRadius = r;
    syncOceanRipplesForRadius(r);
    syncIslandGroundForRadius(r);
    // 拡張帯は輪が近づいてから育て、湿った砂はフェードインする
    const bandRaw = Math.max(0, Math.min(1, (t - 0.35) / 0.65));
    const bandGrow = Math.max(0.001, bandRaw * bandRaw * (3 - 2 * bandRaw));
    const wetRaw = Math.max(0, Math.min(1, (t - 0.2) / 0.8));
    const wetOpacity = wetRaw * wetRaw * (3 - 2 * wetRaw);
    bandReveal.forEach(({ obj, baseScale, wetSand }) => {
      if (wetSand) obj.material.opacity = wetOpacity;
      else obj.scale.set(baseScale.x * bandGrow, baseScale.y * bandGrow, baseScale.z * bandGrow);
    });
    sparkles.forEach(sp => {
      sp.position.x = Math.sin(sp.userData.rad) * r;
      sp.position.z = Math.cos(sp.userData.rad) * r;
      sp.position.y = 0.3 + Math.sin(t * Math.PI * 3 + sp.userData.rad) * 0.15;
      sp.material.opacity = 0.9 * growthFadeOut * growthFadeIn;
    });
    if (t >= 1) {
      islandGrowthEffectTargetRadius = null;
      islandGrowthEffectCurrentRadius = null;
      syncOceanRipplesForRadius(newRadius);
      syncIslandGroundForRadius(newRadius);
      finishIslandGrowthBandReveal(bandReveal);
      buildBoundaryRocks(newRadius); // 岩を新半径へ正確に置き直す(作り直しはしない)
      islandScene.remove(ring);
      disposeObj(ring);
      sparkles.forEach(sp => { islandScene.remove(sp); disposeObj(sp); });
      return;
    }
    requestAnimationFrame(animateGrowth);
  })();
}

function syncIslandBoundaryVisuals(radiusInput: number, rockRadius?: number): void {
  // 拡張演出の最中に島へ戻って同期されても、砂浜・波紋を最終半径へ跳ばせない
  // (岩と同じく演出中の現在半径を使う。演出完了時に最終半径へ置き直される)
  const radius = (islandGrowthEffectTargetRadius !== null
    && islandGrowthEffectCurrentRadius !== null
    && Math.abs(radiusInput - islandGrowthEffectTargetRadius) < 1e-9)
    ? islandGrowthEffectCurrentRadius : radiusInput;
  buildBoundaryRocks(typeof rockRadius === 'number' ? rockRadius : radiusInput);
  buildPhaseCLandmarksIfNeeded(radiusInput);
  buildExpansionEBandIfNeeded();
  buildExpansionFBandIfNeeded();
  syncOceanRipplesForRadius(radius);
  syncIslandGroundForRadius(radius);
  if (typeof updateDockApproachPoints === 'function') updateDockApproachPoints();
  if (typeof window.syncDecorationSlotsVisibility === 'function') window.syncDecorationSlotsVisibility();
}
window.syncIslandBoundaryVisuals = syncIslandBoundaryVisuals;

/**
 * 2026/12/03 追加(島の拡張E・F): 島が広がると波紋が砂浜の下に隠れてしまうため、
 * 波紋の基準半径を島の半径に追従させる(砂浜の外側+1.2を起点に3つの帯)。
 * updateIslandAtmosphere() は ripple.radius を基準に漂わせるので、ここで書き換えるだけ。
 */
function syncOceanRipplesForRadius(radius: number): void {
  islandOceanRipples.forEach((ripple) => {
    ripple.radius = radius + 1.2 + ripple.band * 2.25;
  });
}

/**
 * 2026/12/03 追加(島の拡張D): 半径に応じて地面と影の範囲を広げる。
 * 砂浜の上面半径は14.2のため、拡張D(半径14.5)では歩ける範囲が砂浜の端を越えて
 * しまう。砂浜を広げて地面が途切れないようにする。草地は13.4のまま
 * (新しい外側は浜辺の見た目になる)。影カメラも境界岩(半径+0.15)が範囲外に
 * ならないよう広げる(フェーズCまでは従来の14.5のまま。拡張Eでは17.6、拡張Fでは18.8になる)。
 */
function syncIslandGroundForRadius(radius: number): void {
  const sandScale = Math.max(1, (radius + 0.8) / 14.2);
  sand.scale.set(sandScale, 1, sandScale);
  const shadowHalf = Math.max(14.5, radius + 2);
  islandSun.shadow.camera.left = -shadowHalf;
  islandSun.shadow.camera.right = shadowHalf;
  islandSun.shadow.camera.top = shadowHalf;
  islandSun.shadow.camera.bottom = -shadowHalf;
  islandSun.shadow.camera.updateProjectionMatrix();
}

/**
 * 島の可動範囲フェーズが切り替わった「その瞬間」に呼ぶ。見た目の同期に加えて、
 * デコレーション報酬の付与(island-decoration.ts側、フェーズ到達時の1回だけ)も行う。
 * unlockNextStageAndSave()(battle-commands.ts)からステージ解放の直後に呼ばれる想定。
 * セーブロード時にはこちらではなくsyncIslandBoundaryVisuals()を使うこと(報酬の二重付与を防ぐため)。
 *
 * 2026/09/03 修正: 広がる演出(playIslandGrowthEffect)のために、呼び出し元(battle-commands.ts)
 * が解放前に控えておいた旧半径を受け取れるようにした。省略時は演出なしで見た目の同期のみ行う
 * (セーブロード直後などに毎回演出が出るのは煩わしいため、意図的にオプショナルにしてある)。
 */
function refreshIslandBoundary(oldRadius?: number): void {
  const radius = getCurrentIslandRadius();
  // 2026/12/15 修正(モーション点検): 広がる場合は岩を旧半径に置いたままにし、
  // 成長演出の輪に合わせて移す(岩だけ先に跳ばない)。演出が無い場合は即同期。
  const growing = typeof oldRadius === 'number' && radius > oldRadius + 0.01;
  // 広がる場合は、この同期で新しく作られる拡張帯を控えて演出側で出現させる
  islandGrowthBandCollect = growing;
  syncIslandBoundaryVisuals(radius, growing ? oldRadius : undefined);
  islandGrowthBandCollect = false;
  if (typeof oldRadius === 'number') {
    playIslandGrowthEffect(oldRadius, radius);
  }
  // 2026/09/01 追加: デコレーションスポットの解放・報酬付与はisland-decoration.ts側で担当。
  // このタイミング(=フェーズが実際に切り替わった直後)でだけ呼ばれるので、報酬の二重付与は起きない。
  if (typeof window.onIslandPhaseChanged === 'function') window.onIslandPhaseChanged(radius);
}
window.refreshIslandBoundary = refreshIslandBoundary;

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
// 2026/10/08 変更: 港を島の手前(南)から「左奥(北西)」へ移した。
// 理由: 島の画面ではカメラが主人公の手前(南側)にあるため、手前(南)の港だと船がカメラの後ろに
//       隠れて島の画面で一度も見えなかった(船が見えるのは出航演出だけ)。左奥なら、広場から
//       奥に向かって歩く正面に桟橋と船が見える。ヒント文「左奥の 船」とも一致する。
// 配置の根拠(角度は x=sin, z=cos 基準で約203°):
//   ・外周の岩の並び(21°刻み)の189°と210°の間(岩の「あき」は ISLAND_BOUNDARY_GAPS で確保)
//   ・歩ける通路(幅±0.9)が、ガチャ・ダイヤショップの建物の当たり判定と、デコの置き場所に重ならない
//     (デコ置き場所decoC3は 210°→222° に少しずらした。island-decoration.ts参照)
//   ・島の中心から港までの距離は従来どおり約12.3(桟橋・歩ける通路・出航演出は全てここから計算される)
const PORT_POS = { x: -4.8, z: -11.3 };
const islandPort = buildPortDock();
islandPort.position.set(PORT_POS.x, 0, PORT_POS.z);
// 2026/10/08 修正(船が草地の上に置かれていた不具合): buildPortDock()の桟橋・船はローカル-z方向へ
// 伸びる作りなので、-zがワールドの「沖(島の中心→PORT_POS方向)」を向くのが正しい。
// 以前は末尾に + Math.PI が付いていて、桟橋と船が島の内側(草地の上)へ伸びていた
// (釣り桟橋や isOnPortDock の歩ける範囲=沖側に+3.5 とも食い違っていた)。
islandPort.rotation.y = Math.atan2(-PORT_POS.x, -PORT_POS.z);
islandScene.add(islandPort);

/**
 * 2026/12/04 追加(段階5): 船の見た目を現在の拡張レベルに合わせる。
 * 拡張レベルはセーブ対象の変数(islandExpansionLevel)から導くので、
 * セーブに新しい項目は足さない。島の構築時・セーブ読み込み時
 * (save.ts の loadGame から window 経由で呼ばれる)・拡張の購入直後に呼ばれる。
 */
function refreshBoatGrowth(): void {
  const boat = (islandPort && islandPort.userData) ? islandPort.userData.boat : null;
  if (!boat || typeof applyBoatGrowthTier !== 'function') return;
  const level = (typeof getIslandExpansionLevel === 'function') ? getIslandExpansionLevel() : 0;
  applyBoatGrowthTier(boat, level);
  // 2026/12/06 追加(船移動 Phase 4): パーツは成長のあとに付け直す (順序固定。
  // 成長グループとパーツグループは別レイヤーなので消し合わない)
  if (typeof refreshShipParts === 'function') refreshShipParts();
}
window.refreshBoatGrowth = refreshBoatGrowth;
refreshBoatGrowth();

// 2026/08/16 修正: 上記と同じ理由で港の石灯籠も削除(デコレーションシステム導入まで保留)。

// 島プレイヤー (広場を向いてスタート)
// 2026/08/06 修正: 「服」を装備していなければ裸で表示し、帽子・マフラーも反映する。
// 2026/12/05 変更: 生成は buildHeroModel(形態の生成入口)に集約。TRAINER.form で形態が切り替わる
const islandPlayer = buildHeroModel(TRAINER);
if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(islandPlayer, { outlineColor: 0x2a2040, accentColor: 0x86c9ff, accentIntensity: 0.28 });
if (typeof attachEquipmentVisuals === 'function') attachEquipmentVisuals(islandPlayer, TRAINER);
// 2026/10/30 調整: config.ts の定数 PLAYER_ISLAND_SCALE を使い、baseScaleを確実に同期
const islandScale = typeof PLAYER_ISLAND_SCALE !== 'undefined' ? PLAYER_ISLAND_SCALE : (window.PLAYER_ISLAND_SCALE ?? 0.62);
islandPlayer.scale.set(islandScale, islandScale, islandScale);
islandPlayer.userData.baseScale = islandScale;
if (islandPlayer.userData.characterPresentation) {
  if (!islandPlayer.userData.characterPresentation.baseScale) {
    islandPlayer.userData.characterPresentation.baseScale = new THREE.Vector3();
  }
  islandPlayer.userData.characterPresentation.baseScale.set(islandScale, islandScale, islandScale);
}
islandPlayer.position.set(0, 0, 3.6);
islandPlayer.rotation.y = Math.PI;
islandScene.add(islandPlayer);
window.islandPlayer = islandPlayer; // 2026/10/30 追加: main.ts/window.player と同様に他スクリプトから参照できるよう公開

/* ---------------------------------------------------------
   タケオさん (島の案内役NPC。2026/07/26 追加。将来ボスになる予定)
--------------------------------------------------------- */
const takeoNPC = buildTakeoNPC();
if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(takeoNPC, { outlineColor: 0x2d2030 });
// 2026/10/29 調整: 主人公の縮小に合わせて0.42から0.28に縮小
// 2026/11/04 調整: config.ts の ISLAND_TAKEO_SCALE(主人公と同じ倍率)を使う
const takeoIslandScale = typeof ISLAND_TAKEO_SCALE !== 'undefined' ? ISLAND_TAKEO_SCALE : (window.ISLAND_TAKEO_SCALE ?? 0.36);
takeoNPC.scale.set(takeoIslandScale, takeoIslandScale, takeoIslandScale);
const TAKEO_POS = { x: -3.6, z: 7.2 };
takeoNPC.position.set(TAKEO_POS.x, 0, TAKEO_POS.z);
takeoNPC.rotation.y = Math.PI * 0.3;
islandScene.add(takeoNPC);
(window as any).getDialogueSpeakerModel = (speaker: string) => speaker === 'タケオ' ? takeoNPC : null;

/* ---------------------------------------------------------
   ムキムキマン (船の整備士NPC。2026/12/03 追加)
   桟橋の脇、港への通り道のそばに最初からいる。タケオが紹介する。
   座標の根拠: 港方向(約203°)の桟橋レーンから1.5ほど横にずらし、
   レーン上(幅±0.9)にはかからず、フェーズAの可動半径8.5の内側(8.18)に入る。
   境界岩の「あき」(港190〜216°)の中なので岩とも重ならない。
--------------------------------------------------------- */
const MUKIMUKI_POS = { x: -1.7, z: -8.0 };
// 2026/12/04 変更: 当初は港(船)の方を向かせていたが、広場から近づくプレイヤーに
// 背中しか見えないため、ユーザーの要望で島の中心(広場・プレイヤー側)を向くようにした。
const MUKIMUKI_ROT_Y = Math.atan2(0 - MUKIMUKI_POS.x, 0 - MUKIMUKI_POS.z);
const mukimukiNPC = buildMukimukiManNPC();
if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(mukimukiNPC, { outlineColor: 0x2d2030 });
// タケオより一回り大きく見せる(筋肉質な体格の表現)
const mukimukiIslandScale = takeoIslandScale * 1.15;
mukimukiNPC.scale.set(mukimukiIslandScale, mukimukiIslandScale, mukimukiIslandScale);
mukimukiNPC.position.set(MUKIMUKI_POS.x, 0, MUKIMUKI_POS.z);
mukimukiNPC.rotation.y = MUKIMUKI_ROT_Y;
islandScene.add(mukimukiNPC);

/* ---------------------------------------------------------
   きなこ (島の隠しNPC) は 2026/12/08 に撤去した。
   ユーザーの実機指摘「島の右側のきなこや人の要素なくしていい」による。
   レシピ「きなこだんご」の入手はタケオへの話しかけに移した (story.ts getTakeoLines)。
--------------------------------------------------------- */

/* ---------------------------------------------------------
   チュートリアル導線 (2026/08/17 追加)
   初心者が「次にどこへ行けばよいか」を見失わないよう、タケオと船への
   足元の道しるべを表示する。ゲーム進行を止めるものではなく、既存の建物や
   NPCを隠さない低い位置のマーカーだけで構成する。
--------------------------------------------------------- */
const islandGuideGroup = new THREE.Group();
islandScene.add(islandGuideGroup);
const islandGuideMaterials = {
  takeo: new THREE.MeshBasicMaterial({ color: 0xffd45a, transparent: true, opacity: 0.58 }),
  port:  new THREE.MeshBasicMaterial({ color: 0x82e6c0, transparent: true, opacity: 0.58 }),
};
const islandGuidePaths = { takeo: new THREE.Group(), port: new THREE.Group() };
const islandGuideTargets = { takeo: new THREE.Group(), port: new THREE.Group() };
islandGuideGroup.add(islandGuidePaths.takeo, islandGuidePaths.port, islandGuideTargets.takeo, islandGuideTargets.port);

// 2026/12/16 追加(モーション点検ループ14): 道しるべのフェード包絡。
// 共有素材2つ(takeo/port)の不透明度へ短いフェードを掛け、目的地切替・
// 表示切替・飾り付けモード開始/終了で二値出現や瞬間移動に見えないように
// する。タイル配置・案内条件・基準不透明度0.58は不変。包絡が尽きるまで
// visible を保ち、尽きたら消す。
const ISLAND_GUIDE_BASE_OPACITY = 0.58;
const ISLAND_GUIDE_FADE_SEC = 0.35;
const islandGuideFade = {
  takeo: { t: 0, target: 0 },
  port: { t: 0, target: 0 },
  group: { t: 1, target: 1 },
};
let islandGuideFadeLastMs = 0;
function updateIslandGuideFade(): void {
  const nowMs = performance.now();
  // 縦持ち中はフェードを進めない(ゲート裏で消え切り、横復帰で二値消失に見えた)
  const dt = islandGuideFadeLastMs && !(window as any).isPortraitOrientationBlocked?.()
    ? Math.min(0.05, Math.max(0, (nowMs - islandGuideFadeLastMs) / 1000)) : 0;
  islandGuideFadeLastMs = nowMs;
  const step = dt / ISLAND_GUIDE_FADE_SEC;
  for (const key of ['takeo', 'port', 'group'] as const) {
    const f = islandGuideFade[key];
    f.t += Math.max(-step, Math.min(step, f.target - f.t));
  }
  const smooth01 = (v: number) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); };
  const groupE = smooth01(islandGuideFade.group.t);
  islandGuideMaterials.takeo.opacity = ISLAND_GUIDE_BASE_OPACITY * smooth01(islandGuideFade.takeo.t) * groupE;
  islandGuideMaterials.port.opacity = ISLAND_GUIDE_BASE_OPACITY * smooth01(islandGuideFade.port.t) * groupE;
  islandGuideGroup.visible = islandGuideFade.group.t > 0.001;
  const takeoShown = islandGuideFade.takeo.t > 0.001;
  const portShown = islandGuideFade.port.t > 0.001;
  islandGuidePaths.takeo.visible = takeoShown;
  islandGuideTargets.takeo.visible = takeoShown;
  islandGuidePaths.port.visible = portShown;
  islandGuideTargets.port.visible = portShown;
}
(window as any).updateIslandGuideFade = updateIslandGuideFade;
// 飾り付けモード開始/終了時の案内グループ切替も同じ包絡に寄せる
(window as any).setIslandGuideDecorationHidden = (hidden: boolean) => {
  islandGuideFade.group.target = hidden ? 0 : 1;
  updateIslandGuideFade();
};

// 道しるべの形状・素材は共有し、タイル自体もグループ内で再利用する。
// 以前は毎フレーム全タイルを作り直し、プレイヤー位置から目的地までの距離を
// 均等割りしていたため、歩くたびに全タイルの間隔が再配分されて配置が跳んでいた。
// 今は目的地が変わったときだけ、開始位置から一定間隔(1.6)で張り直す。
const islandGuideTileGeometry = new THREE.CylinderGeometry(0.24, 0.28, 0.035, 8);
const islandGuideRingGeometry = new THREE.RingGeometry(0.72, 0.82, 24);
const islandGuideBeaconGeometry = new THREE.ConeGeometry(0.18, 0.42, 6);
const ISLAND_GUIDE_TILE_SPACING = 1.6;
function addIslandGuidePath(group: any, from: any, to: any, material: any) {
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  // 一定間隔で置く(距離で再配分しない)。目的地に近すぎる場合はタイル無しで
  // リングとビーコンだけが案内する
  const count = Math.floor(distance / ISLAND_GUIDE_TILE_SPACING);
  while (group.children.length < count) {
    group.add(new THREE.Mesh(islandGuideTileGeometry, material));
  }
  while (group.children.length > count) {
    // 形状・素材は共有物なので破棄せず、グループから外すだけ
    group.remove(group.children[group.children.length - 1]);
  }
  if (distance <= 0) return;
  const dirX = (to.x - from.x) / distance;
  const dirZ = (to.z - from.z) / distance;
  for (let i = 0; i < count; i++) {
    const tile = group.children[i];
    tile.material = material;
    const d = ISLAND_GUIDE_TILE_SPACING * (i + 1);
    tile.position.set(from.x + dirX * d, 0.055, from.z + dirZ * d);
  }
}

function addIslandGuideTarget(group: any, pos: any, material: any) {
  // リングとビーコンも作り直さず再利用する(目的地変更時のみ位置を移す)
  while (group.children.length < 2) {
    group.add(new THREE.Mesh(
      group.children.length === 0 ? islandGuideRingGeometry : islandGuideBeaconGeometry, material));
  }
  const ring = group.children[0];
  const beacon = group.children[1];
  ring.material = material;
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(pos.x, 0.07, pos.z);
  beacon.material = material;
  beacon.rotation.set(0, 0, 0);
  beacon.position.set(pos.x, 0.38, pos.z);
}

addIslandGuidePath(islandGuidePaths.takeo, { x: 0, z: 3.6 }, TAKEO_POS, islandGuideMaterials.takeo);
addIslandGuidePath(islandGuidePaths.port, TAKEO_POS, PORT_POS, islandGuideMaterials.port);
addIslandGuideTarget(islandGuideTargets.takeo, TAKEO_POS, islandGuideMaterials.takeo);
addIslandGuideTarget(islandGuideTargets.port, PORT_POS, islandGuideMaterials.port);

const islandGuideHintEl = document.getElementById('island-guide-hint')!;

/* ---------------------------------------------------------
   島チュートリアル実習ツアー (2026/08/17 全面改訂)
   短い操作説明の後、合成屋→どうぐや→釣り場→船 の順に実際に歩かせ、
   到着するたびその場だけの短い説明を挟む。座標定数(FUSION_SHOP_POS等)は
   このファイルの後方で定義されるため、必ず関数の中で参照して遅延評価する。
--------------------------------------------------------- */
let islandTutorialWaypoints: any[] | null = null;   // ツアー中のみ配列。それ以外は null
let islandTutorialStepIndex = -1;
let islandTutorialAwaitingDialogue = false; // 到着時ダイアログ表示中の多重発火防止
// 道しるべを最後に張った目的地のキー。refreshIslandTutorialGuide は毎フレーム
// 呼ばれるが、キーが変わったとき(目的地変更・ツアー開始・ツアー終了)だけ張り直す
let islandGuideBuiltKey = 'static';
let islandTutorialTourGeneration = 0;

function buildIslandTutorialWaypoints() {
  // 2026/08/17 修正: 合成屋(ステージ7解放)・どうぐや(ステージ2解放)は序盤では
  // まだ使えず、近づくと別途「〇〇クリアで解放されるよ」トーストも出て説明が
  // 二重になるため、実習ツアーからは外す。今すぐ使える場所だけを案内する。
  return [
    {
      id: 'fishing', // 2026/12/09 追加: ステップ完了時にタケオがつりざおをプレゼントする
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
  // 同じ目的地でツアーをやり直しても開始位置から張り直せるよう世代を進める
  islandTutorialTourGeneration += 1;
  showToast('実習スタート！ 道しるべをたどって 施設を回ってみよう');
  refreshIslandTutorialGuide();
}
window.startIslandTutorialTour = startIslandTutorialTour;

/**
 * 2026/12/25修正(周AT): 実習ツアーのメモリ状態を捨てる。
 * 「はじめから」やセーブ置き換え(ファイル読み込み・控え復元)で冒険が
 * 切り替わっても、前の冒険のツアー(目的地・到着待ち・出発制限)が
 * 残っていた。捨てた後は、新しい冒険の状態で maybeResumeIslandTutorialTour
 * が必要なら張り直す(島を開くとき/復元直後に島にいる場合)。
 */
function resetIslandTutorialTour(): void {
  islandTutorialWaypoints = null;
  islandTutorialStepIndex = -1;
  islandTutorialAwaitingDialogue = false;
  islandTutorialTourGeneration += 1; // 道しるべを張り直させる
  refreshIslandTutorialGuide();
}
window.resetIslandTutorialTour = resetIslandTutorialTour;

function currentIslandTutorialWaypoint() {
  if (!islandTutorialWaypoints) return null;
  if (islandTutorialStepIndex < 0 || islandTutorialStepIndex >= islandTutorialWaypoints.length) return null;
  return islandTutorialWaypoints[islandTutorialStepIndex];
}

function isIslandTutorialReadyToDepart(): boolean {
  return !islandTutorialWaypoints && !islandTutorialAwaitingDialogue;
}
window.isIslandTutorialReadyToDepart = isIslandTutorialReadyToDepart;

/**
 * 2026/12/05 追加(FTUE監査): ツアーの復帰。
 * ツアーの進行状態(islandTutorialWaypoints)はメモリ上にしか無く、説明会話の
 * 完了フラグ(seenTakeoIslandTutorial)だけがセーブされる。そのため、ツアーの
 * 途中でリロード/タブを閉じると、続きからはツアーが二度と始まらず、出発も
 * 自由にできてしまううえ、港で一度だけ発火する「最初の仲間お絵かきイベント」
 * (updateIslandTutorialPractice の港ステップ内)も永久に発生しなくなっていた。
 * 島を開くたびに「説明は済んだが、まだ仲間を描いておらず、パーティも空」と
 * いう状態ならツアーを最初からやり直して、港のお絵かきまで辿り直せるようにする。
 */
function maybeResumeIslandTutorialTour(): void {
  if (islandTutorialWaypoints) return; // ツアー進行中は触らない
  if (typeof storyFlags === 'undefined') return;
  if (!storyFlags.seenTakeoIslandTutorial || storyFlags.drawnFirstAlly) return;
  if (typeof party !== 'undefined' && party.length > 0) return; // すでに仲間がいるなら最初の1体イベントは不要
  startIslandTutorialTour();
}
window.maybeResumeIslandTutorialTour = maybeResumeIslandTutorialTour;

function updateIslandTutorialPractice() {
  const wp = currentIslandTutorialWaypoint();
  if (!wp || islandTutorialAwaitingDialogue) return;
  const dist = Math.hypot(islandPlayer.position.x - wp.pos.x, islandPlayer.position.z - wp.pos.z);
  if (dist > wp.radius) return;

  islandTutorialAwaitingDialogue = true;
  const lines = wp.getLines ? wp.getLines() : null;
  if (wp.isPort) portPromptAnswered = true; // 到着直後に出発確認が割り込まないようにする
  // 2026/12/26修正(周CP): 到着会話中にセーブ置き換え・はじめからで
  // ツアーが畳まれたら、置き換え前の到着処理(竿プレゼント・お絵かき
  // 導入・ステップ進行)を置き換え後の冒険へ持ち込まない
  const tourGeneration = islandTutorialTourGeneration;

  const finishStep = () => {
    if (tourGeneration !== islandTutorialTourGeneration) return;
    islandTutorialAwaitingDialogue = false;
    if (wp.isPort) {
      // 港はツアーの最終目的地。ここからは既存の「出発ボタンを押す」実演に引き継ぐ。
      islandTutorialWaypoints = null;
      islandTutorialStepIndex = -1;
      portPromptAnswered = false;
      if (islandGuideHintEl) {
        islandGuideHintEl.textContent = `船の前で ${interactKeyLabel()} を押してみよう`;
        islandGuideHintEl.classList.add('show'); // 2026/12/11: 初出発までの案内として表示する
      }
    } else if (wp.id === 'fishing'
        && typeof storyFlags !== 'undefined' && !storyFlags.takeoRodGifted
        && typeof window.grantTakeoRodGift === 'function') {
      // 2026/12/09 追加(ユーザー決定): つり場の説明が終わったら、タケオが最初の
      // つりざおをプレゼントする。すでに竿を持っている場合は会話なしで受け取り済みにする。
      const advanceAfterGift = () => {
        islandTutorialAwaitingDialogue = false;
        islandTutorialStepIndex += 1;
        refreshIslandTutorialGuide();
      };
      const rodTierNow = (typeof fishingRodTier === 'number') ? fishingRodTier : 0;
      const giftLines = (typeof window.getTakeoRodGiftLines === 'function') ? window.getTakeoRodGiftLines() : null;
      if (rodTierNow <= 0 && typeof showDialogue === 'function' && giftLines && giftLines.length > 0) {
        islandTutorialAwaitingDialogue = true; // プレゼント会話の間、到着判定を止める
        showDialogue(giftLines, () => {
          if (tourGeneration !== islandTutorialTourGeneration) return;
          window.grantTakeoRodGift();
          advanceAfterGift();
        });
      } else {
        window.grantTakeoRodGift();
        advanceAfterGift();
      }
      return;
    } else {
      islandTutorialStepIndex += 1;
    }
    refreshIslandTutorialGuide();

    // 2026/09/25 追加: 港に着いた直後、まだ仲間が一匹もいなければ、タケオが
    // 「自分だけの仲間を描いてみよう」と誘うイベントを一度だけ挟む(character-draw.ts)。
    if (wp.isPort
        && typeof storyFlags !== 'undefined' && !storyFlags.drawnFirstAlly
        && typeof party !== 'undefined' && party.length === 0
        && typeof STORY !== 'undefined' && STORY.takeoDrawAllyIntro
        && typeof showDialogue === 'function'
        && typeof startCharacterDrawEvent === 'function') {
      showDialogue(STORY.takeoDrawAllyIntro, () => {
        if (tourGeneration !== islandTutorialTourGeneration) return;
        // 導入(はじめての仲間)は戻るなしの現行どおり(2026/12/10 ユーザー決定)。
        // 描いて加入したときだけ drawnFirstAlly が立つ
        startCharacterDrawEvent(() => {
          storyFlags.drawnFirstAlly = true;
          if (typeof saveGame === 'function') saveGame(false);
        }, () => {
          // 2026/12/25修正(周AY): 加入と同じセーブにフラグを乗せる。誕生リビールや
          // 会話の途中でリロードすると、仲間だけ加入済みでフラグ未使用のセーブが残り、
          // おえかき小屋でもう1体描けてしまっていた(小屋側のチャージと同じ扱い)
          storyFlags.drawnFirstAlly = true;
        }, undefined, false);
      });
    }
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
  islandGuideFade.takeo.target = takeoGuideVisible ? 1 : 0;

  const wp = currentIslandTutorialWaypoint();
  // 2026/12/11 追加(最初の15分点検): 目的地案内はチュートリアル中(タケオの説明前・
  // 実習ツアー中・最初の仲間を描くまで・初出発まで)だけ表示する。通常プレイでは
  // 従来どおり出さない(2026/10/27の非表示方針は通常時に維持)。
  const drawnFirstAlly = typeof storyFlags !== 'undefined' && !!storyFlags.drawnFirstAlly;
  // sailDepartedOnce は sailing.ts の let でこのファイルより後に読み込まれるため、
  // 直接参照せず window 経由の関数で読む(TDZ回避)。ただし sailDepartedOnce は
  // 海の船移動で出航した時だけ立つため、ステージ選択から初出発した人や
  // sailing 項目の無い旧セーブでは立たない。島の案内では「初出発済み」を
  // 出発演出を見たこと/ステージ1クリアでも判定し、通常プレイで案内が残らないようにする。
  const sailDepartedOnce = typeof (window as any).hasSailDepartedOnce === 'function' && !!(window as any).hasSailDepartedOnce();
  const stageDepartureDone = (typeof storyFlags !== 'undefined' && !!storyFlags.departureCutsceneSeen)
    || (typeof (window as any).isStageCleared === 'function' && !!(window as any).isStageCleared(1));
  const departedOnce = sailDepartedOnce || stageDepartureDone;
  const guideHintVisible = !!wp || !tutorialFinished || !drawnFirstAlly || !departedOnce;
  if (islandGuideHintEl) islandGuideHintEl.classList.toggle('show', guideHintVisible);
  if (wp) {
    // 目的地が変わったときだけ、その時点のプレイヤー位置から張り直す。
    // 歩行中はタイルを動かさないので配置が跳ばない
    const guideKey = `wp:${islandTutorialTourGeneration}:${islandTutorialStepIndex}:${wp.pos.x},${wp.pos.z}`;
    if (islandGuideBuiltKey !== guideKey) {
      islandGuideBuiltKey = guideKey;
      addIslandGuidePath(islandGuidePaths.port, { x: islandPlayer.position.x, z: islandPlayer.position.z }, wp.pos, islandGuideMaterials.port);
      addIslandGuideTarget(islandGuideTargets.port, wp.pos, islandGuideMaterials.port);
      islandGuideFade.port.t = 0; // 張り直した道はフェードインで出す(瞬間移動に見せない)
    }
    islandGuideFade.port.target = 1;
    if (islandGuideHintEl && islandGuideHintEl.textContent !== wp.hint) islandGuideHintEl.textContent = wp.hint;
  } else {
    // ツアー終了後はタケオ→船の固定道しるべへ戻す(ツアー中の張り替えが残らない)
    if (islandGuideBuiltKey !== 'static') {
      islandGuideBuiltKey = 'static';
      addIslandGuidePath(islandGuidePaths.port, TAKEO_POS, PORT_POS, islandGuideMaterials.port);
      addIslandGuideTarget(islandGuideTargets.port, PORT_POS, islandGuideMaterials.port);
      islandGuideFade.port.t = 0; // 固定道しるべへ戻すときもフェードイン
    }
    islandGuideFade.port.target = tutorialFinished ? 1 : 0;
    if (islandGuideHintEl) {
      // 2026/12/25修正(周AT): 実習ツアー完了直後に finishStep が出した
      // 「船の前で押してみよう」が、直後のこの再描画で目的地案内に
      // 上書きされて一度も見えなかった。船のそばでは押し方を出し、
      // 離れたら目的地案内へ戻す(判定・解放条件は不変)。
      const nearPort = Math.hypot(islandPlayer.position.x - PORT_POS.x,
        islandPlayer.position.z - PORT_POS.z) <= 2.8;
      const hintText = tutorialFinished
        ? (nearPort && !departedOnce
          ? `船の前で ${interactKeyLabel()} を押してみよう`
          : 'つぎの目的地：左奥の 船（ステージ選択）')
        : 'まずは 黄色い道しるべをたどって タケオへ';
      if (islandGuideHintEl.textContent !== hintText) islandGuideHintEl.textContent = hintText;
    }
  }
  updateIslandGuideFade();
}
refreshIslandTutorialGuide();

let takeoIdleTime = 0;
let takeoBlinkTimer = 3.5;
let takeoBlinkRemaining = 0;

/** 会話・メニューで待機更新が止まる前に、島NPCの目を開ける */
function openIslandNpcEyes(skipMukimuki: boolean = false): void {
  takeoBlinkRemaining = 0;
  if (typeof takeoNPC !== 'undefined' && typeof takeoNPC.userData?.setBlink === 'function') takeoNPC.userData.setBlink(false);
  // 会話中はムキムキマンの待機(まばたき含む)が進むため、開け直すと1フレームで消える
  if (skipMukimuki) return;
  mukimukiBlinkRemaining = 0;
  if (typeof mukimukiNPC !== 'undefined' && typeof mukimukiNPC.userData?.setBlink === 'function') mukimukiNPC.userData.setBlink(false);
}
(window as any).openIslandNpcEyes = openIslandNpcEyes;

// 2026/12/16 追加(モーション点検ループ14): ステージ4クリア後の会話で
// 「港へ向かった」と言ったタケオが、その場に立ったまま会話終了の瞬間に
// 消えていた。会話終了後に港方向へ短い退場歩行を挟んでから隠す。
// カメラ・会話・進行フラグの意味は変えない(フラグは従来どおり会話終了で立つ)。
let takeoPortExitWalk: {
  t: number; duration: number; fromX: number; fromZ: number;
  dirX: number; dirZ: number; distance: number;
  armLx: number; armRx: number; legLx: number; legRx: number;
} | null = null;
function startTakeoPortExitWalk(): void {
  const dx = PORT_POS.x - takeoNPC.position.x;
  const dz = PORT_POS.z - takeoNPC.position.z;
  const len = Math.hypot(dx, dz) || 1;
  const ud = takeoNPC.userData || {};
  takeoPortExitWalk = {
    t: 0, duration: 2.6,
    fromX: takeoNPC.position.x, fromZ: takeoNPC.position.z,
    dirX: dx / len, dirZ: dz / len, distance: 6,
    armLx: ud.armL ? ud.armL.rotation.x : 0,
    armRx: ud.armR ? ud.armR.rotation.x : 0,
    legLx: ud.legL ? ud.legL.rotation.x : 0,
    legRx: ud.legR ? ud.legR.rotation.x : 0,
  };
  takeoNPC.visible = true;
}
(window as any).startTakeoPortExitWalk = startTakeoPortExitWalk;
(window as any).isTakeoPortExitWalking = () => !!takeoPortExitWalk;
function updateTakeoPortExitWalk(dt: number): boolean {
  const walk = takeoPortExitWalk;
  if (!walk) return false;
  walk.t += Math.min(0.1, Math.max(0, dt));
  const u = Math.min(1, walk.t / walk.duration);
  const eased = u * u * (3 - 2 * u); // 出だしと止まり際をなめらかに
  const dist = walk.distance * eased;
  takeoNPC.position.x = walk.fromX + walk.dirX * dist;
  takeoNPC.position.z = walk.fromZ + walk.dirZ * dist;
  const stride = Math.sin(dist * 4.2);
  const amp = Math.sin(Math.PI * u); // 歩き始め・終わりで振幅を絞る
  takeoNPC.position.y = Math.abs(Math.sin(dist * 4.2)) * 0.04 * amp;
  const targetYaw = Math.atan2(walk.dirX, walk.dirZ);
  let yawDiff = targetYaw - takeoNPC.rotation.y;
  yawDiff = Math.atan2(Math.sin(yawDiff), Math.cos(yawDiff));
  takeoNPC.rotation.y += yawDiff * (1 - Math.exp(-6 * Math.max(0, dt)));
  const ud = takeoNPC.userData || {};
  if (ud.armL) ud.armL.rotation.x = walk.armLx + stride * 0.45 * amp;
  if (ud.armR) ud.armR.rotation.x = walk.armRx - stride * 0.45 * amp;
  if (ud.legL) ud.legL.rotation.x = walk.legLx - stride * 0.5 * amp;
  if (ud.legR) ud.legR.rotation.x = walk.legRx + stride * 0.5 * amp;
  if (u >= 1) {
    takeoPortExitWalk = null;
    takeoNPC.visible = false;
    // 次に姿が戻る経路(セーブ復元等)でも定位置から出るよう戻しておく
    takeoNPC.position.set(TAKEO_POS.x, 0, TAKEO_POS.z);
    takeoNPC.rotation.y = Math.PI * 0.3;
    if (ud.armL) ud.armL.rotation.x = walk.armLx;
    if (ud.armR) ud.armR.rotation.x = walk.armRx;
    if (ud.legL) ud.legL.rotation.x = walk.legLx;
    if (ud.legR) ud.legR.rotation.x = walk.legRx;
  }
  return true;
}

/**
 * 2026/12/25修正(周AM): 島NPCも村人・トレーナーと同じく、話しかけたら
 * 主人公と向かい合い、会話が終わったら元の向きの待機へ戻る。
 * 以前はタケオ/ムキムキマンとも待機の固定向きのままで、背中側から
 * 話しかけると背を向けたまま会話していた。向きだけを寄せ、会話内容・
 * 判定・報酬は変えない。話しかけ向きは近接判定が talkFaceYaw に記録する。
 */
function blendIslandNpcYaw(current: number, target: number, dt: number): number {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * (1 - Math.exp(-8 * Math.max(0, dt)));
}
function islandNpcTalkTargetYaw(npc: any): number | null {
  if (!(typeof dialogueOpen !== 'undefined' && dialogueOpen)) return null;
  const yaw = npc && npc.userData ? npc.userData.talkFaceYaw : undefined;
  return typeof yaw === 'number' ? yaw : null;
}
function updateIslandNpcTalkFacing(dt: number): void {
  const talking = typeof dialogueOpen !== 'undefined' && dialogueOpen;
  for (const npc of [takeoNPC, mukimukiNPC, islandPlayer]) {
    if (!npc || !npc.userData) continue;
    // タケオの港への退場歩行中は、歩行側が向きを決める(戻しと競合させない)
    if (npc === takeoNPC && typeof (window as any).isTakeoPortExitWalking === 'function'
      && (window as any).isTakeoPortExitWalking()) continue;
    if (!talking) {
      // 終了後の記録は次の会話へ持ち越さない。NPCは元の向きへ戻す
      // (メニュー表示中で待機アニメが止まっていても、話しかけた向きのまま固まらない)
      const hadTalkYaw = typeof npc.userData.talkFaceYaw === 'number';
      delete npc.userData.talkFaceYaw;
      if (hadTalkYaw && npc !== islandPlayer) npc.userData.talkReturnHome = true;
      if (npc.userData.talkReturnHome) {
        const homeYaw = npc === takeoNPC ? Math.PI * 0.3 : MUKIMUKI_ROT_Y;
        npc.rotation.y = blendIslandNpcYaw(npc.rotation.y, homeYaw, dt);
        const diff = Math.abs(Math.atan2(
          Math.sin(homeYaw - npc.rotation.y), Math.cos(homeYaw - npc.rotation.y)));
        if (diff < 0.02) delete npc.userData.talkReturnHome;
      }
      continue;
    }
    delete npc.userData.talkReturnHome;
    const yaw = islandNpcTalkTargetYaw(npc);
    if (yaw !== null) npc.rotation.y = blendIslandNpcYaw(npc.rotation.y, yaw, dt);
  }
}
(window as any).updateIslandNpcTalkFacing = updateIslandNpcTalkFacing;

/** タケオさんの待機アニメ (落ち着いた呼吸 + まばたき + 頷き + 腕のゆらめき) */
function updateTakeoIdle(dt: number) {
  if (updateTakeoPortExitWalk(dt)) return; // 退場歩行中は待機に戻さない
  if (typeof storyFlags !== 'undefined' && storyFlags.seenTakeoCurseAftermath) {
    // 2026/12/17 修正: セーブ読み込み前に島を開いた経路では表示が残るため、ここでも隠す
    // (退場歩行中は上の分岐で処理済みなので、初回の退場は止まらない)
    takeoNPC.visible = false;
    return; // 出かけていて島にいない
  }
  takeoIdleTime += dt;
  const ud = takeoNPC.userData;

  // 1. まばたきタイマー制御
  if (takeoBlinkRemaining > 0) {
    takeoBlinkRemaining -= dt;
    if (takeoBlinkRemaining <= 0) {
      if (typeof ud.setBlink === 'function') ud.setBlink(false);
    }
  } else {
    takeoBlinkTimer -= dt;
    if (takeoBlinkTimer <= 0) {
      if (typeof ud.setBlink === 'function') ud.setBlink(true);
      takeoBlinkRemaining = 0.15;
      takeoBlinkTimer = 3.0 + Math.random() * 3.0; // 次のまばたきまで3.0〜6.0秒
    }
  }

  // 2. 呼吸バウンスと体の向き(会話中は主人公、終了後は元の向きへ寄せる。周AM)
  takeoNPC.position.y = (0.5 + 0.5 * Math.sin(takeoIdleTime * 1.5)) * 0.025; // 地面へ沈まない呼吸の上下動
  takeoNPC.rotation.y = blendIslandNpcYaw(takeoNPC.rotation.y,
    islandNpcTalkTargetYaw(takeoNPC) ?? (Math.PI * 0.3 + Math.sin(takeoIdleTime * 0.4) * 0.05), dt);

  // 3. 頭部の頷き・首の動き (headGroup)
  if (ud.headGroup) {
    ud.headGroup.rotation.x = Math.sin(takeoIdleTime * 1.5) * 0.03 + (Math.max(0, Math.sin(takeoIdleTime * 0.5) - 0.8) / 0.2) * 0.08;
    ud.headGroup.rotation.y = Math.sin(takeoIdleTime * 0.6) * 0.06;
  }

  // 4. 腕の自然な動き
  if (ud.armR) {
    ud.armR.rotation.x = Math.sin(takeoIdleTime * 1.5) * 0.12;
  }
  if (ud.armL) {
    ud.armL.rotation.x = Math.cos(takeoIdleTime * 1.2) * 0.06;
  }
}

/**
 * 島の話しかけヒントの出し入れ(2026/12/16 追加・モーション点検ループ27)。
 * 入りは field-badge-in で寄せ済みだったが、離れた瞬間は display 切替で
 * 二値消失していた(村人ヒントのループ26と同じ系統)。display は残し、
 * 不透明度と visibility の遷移(.18秒)で出し入れする(判定・文言は不変)。
 * 初回表示だけ display 切替で入り包絡が再生され、以後は遷移が担う。
 */
function setIslandTalkHintVisible(el: HTMLElement | null, visible: boolean): void {
  if (!el) return;
  if (visible) {
    el.style.display = 'block';
    el.style.opacity = '1';
    el.style.visibility = 'visible';
  } else if (el.style.display !== 'none') {
    el.style.opacity = '0';
    el.style.visibility = 'hidden';
  }
}
(window as any).setIslandTalkHintVisible = setIslandTalkHintVisible;

let takeoCooldownUntil = 0;
let takeoInteractKeyWasDown = false;
const takeoTalkHintEl = document.getElementById('takeo-talk-hint')!;
// 2026/12/05 追加(FTUE監査): index.htmlの静的文面はPC向けキー表記のままなので、
// 端末に合わせて書き換える(タッチ端末では「はなす」ボタンが決定操作になる)。
if (takeoTalkHintEl && typeof interactKeyLabel === 'function') takeoTalkHintEl.textContent = `${interactKeyLabel()} で 話す`;

/**
 * 近づいたら「Z / Enter / Space で話す」ヒントを表示し、キーを押した瞬間だけ話しかける。
 * (2026/07/27 修正: 以前は近づくだけで自動的に話しかけてしまい、通り過ぎるだけで
 *  何度も会話が始まってしまっていたため、決定キー入力式に変更した。
 *  さらに、押しっぱなしで連続発火しないようエッジ検出にし、ヒントもトースト連打ではなく
 *  常設のヒント表示に変更した)
 */
function updateTakeoProximity() {
  if (typeof storyFlags !== 'undefined' && storyFlags.seenTakeoCurseAftermath) {
    setIslandTalkHintVisible(takeoTalkHintEl, false);
    return; // 出かけていて島にいない
  }
  const dist = Math.hypot(
    islandPlayer.position.x - TAKEO_POS.x,
    islandPlayer.position.z - TAKEO_POS.z
  );
  // 2026/12/05 変更(FTUE監査): 向き判定を撤廃し、距離だけで反応する。
  // 以前は「タケオの方を向いている時だけ」(2026/08/01)だったが、近づいても
  // ヒント自体が出ず、初見では「反応しない」理由が分からなかった。店・港では
  // 同じ理由で向き判定を撤廃済み(2026/09/15)で、話しかけるには決定キーの
  // 明示入力が要るため、通りすがりの誤発火も起きない。島NPC3人も揃える。
  const near = dist <= 1.7;
  // スマホの「はなす」ボタンは data-key="z" を送るので、z/Enter/Spaceのどれでも反応するようにする
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);

  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
    setIslandTalkHintVisible(takeoTalkHintEl, false);
    takeoInteractKeyWasDown = keyDown; // 会話中の入力は「押しっぱなし」として無視する
    return;
  }

  setIslandTalkHintVisible(takeoTalkHintEl, near && !shouldHideIslandTalkHints());

  const justPressed = keyDown && !takeoInteractKeyWasDown;
  takeoInteractKeyWasDown = keyDown;

  if (!near || !justPressed) return;
  if (isAnyIslandConfirmOpen()) return; // 2026/08/11 追加: 他の確認ダイアログと重ねて出さない
  if (performance.now() < takeoCooldownUntil) return;
  takeoCooldownUntil = performance.now() + 800;
  // 周AM: 会話の間は向かい合う(村人と同じ作法。終了後は待機の向きへ戻る)
  takeoNPC.userData.talkFaceYaw = Math.atan2(islandPlayer.position.x - TAKEO_POS.x, islandPlayer.position.z - TAKEO_POS.z);
  islandPlayer.userData.talkFaceYaw = Math.atan2(TAKEO_POS.x - islandPlayer.position.x, TAKEO_POS.z - islandPlayer.position.z);

  // 初回はまずタケオとの正式な初対面を済ませてから、島と戦闘の操作チュートリアルへ進む。
  // 先にチュートリアルを出すと metTakeo が立たないまま実習ツアーが始まり、船の前で
  // 「まずタケオに話を聞こう」と止まって、プレイヤーがタケオのところへ戻る必要があった。
  // showDialogue() 中はメインループ側で島の移動が止まり、ロック幕が他UIへのクリックも遮断する。
  if (typeof showTakeoIslandTutorial === 'function'
      && typeof storyFlags !== 'undefined'
      && !storyFlags.metTakeo
      && typeof getTakeoLines === 'function'
      && typeof showDialogue === 'function') {
    showDialogue(getTakeoLines(), () => { showTakeoIslandTutorial(); });
    return;
  }
  if (typeof showTakeoIslandTutorial === 'function' && showTakeoIslandTutorial()) return;

  // 魚を持っている場合は、話しかけると自動的に1匹渡す(好感度が貯まる)。
  // タケオの正式加入はステージ12クリア報酬に変更したため、魚渡しだけでは加入しない。
  // 2026/10/13 変更: 渡せるのは傷んでいない魚だけ(傷んだ魚は渡さない)。古いほうから先に渡す。
  const takeoNotRecruited = !(typeof takeoRecruited !== 'undefined' && takeoRecruited);
  const giftableFishCount = (typeof getEdibleFishCount === 'function')
    ? getEdibleFishCount()
    : (typeof fishFoodCount !== 'undefined' ? fishFoodCount : 0);
  if (giftableFishCount > 0 && takeoNotRecruited) {
    // 2026/10/13 変更: 種別在庫(fishStock)から消費し、魚種ごとの好感度増加量を使う
    let bonus = 1; // フォールバック
    let giftedName = '魚';
    if (typeof consumeOneFish === 'function') {
      const consumed = consumeOneFish('gift');
      if (consumed) {
        bonus     = consumed.affinityBonus;
        giftedName = consumed.name;
      }
    } else {
      fishFoodCount -= 1;
      window.fishFoodCount = fishFoodCount;
    }
    takeoAffinity = (typeof takeoAffinity === 'number' ? takeoAffinity : 0) + bonus;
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
      // 2026/10/13 追加: レア魚(bonus>=2)の時は魚名を伝えてサプライズ感を出す
      const giftLines = getTakeoFishGiftLines(takeoAffinity, bonus >= 2 ? giftedName : undefined);
      // 2026/12/05 追加(会話選択肢パイロット④): 反応会話の前に「渡し方の返事」を
      // 3トーンで選ぶ選択肢を差し込む。好感度の増え方はどの返事でも同じ。
      const choiceLines = (typeof STORY !== 'undefined' && STORY.takeoFishGiftChoice)
        ? STORY.takeoFishGiftChoice : [];
      showDialogue(choiceLines.concat(giftLines));
    }
    if (typeof saveGame === 'function') saveGame(false);
    return;
  }

  // 2026/10/13 追加: 持っている魚がぜんぶ傷んでいる時に話しかけたら、一度だけ教えてくれる。
  // (毎回これだけだと他の会話が聞けなくなるので、見たあとは通常の会話に戻る)
  if (takeoNotRecruited && typeof fishFoodCount !== 'undefined' && fishFoodCount > 0
      && typeof storyFlags !== 'undefined' && !storyFlags.seenTakeoSpoiledFish
      && typeof showDialogue === 'function') {
    storyFlags.seenTakeoSpoiledFish = true;
    showDialogue([
      { name: 'タケオ', voice: 'takeo_041', text: 'おっ、魚か？……って、それ、もう傷んでるぞ。においで分かる。' },
      { name: 'タケオ', voice: 'takeo_042', text: 'さすがに俺でも腹を壊す。釣ったら冷蔵庫に入れて、早めに食べるのがコツだ。' },
    ]);
    if (typeof saveGame === 'function') saveGame(false);
    return;
  }

  if (typeof getTakeoLines === 'function' && typeof showDialogue === 'function') {
    // 2026/12/08: 旅のひろい屋の削除に伴い、タケオへのようじは通常会話の後に
    // 続けて受け付ける (2026/12/09: 実りの交換とイベントの説明は削除)。
    showDialogue(getTakeoLines(), () => {
      if (typeof (window as any).talkToTakeoErrand === 'function') (window as any).talkToTakeoErrand();
    });
  }
}

let mukimukiIdleTime = 0;
let mukimukiBlinkTimer = 3.5;
let mukimukiBlinkRemaining = 0;
// 2026/12/03 追加(島の拡張D): 工事中のハンマー振り(右手のレンチを振り下ろす)。
let mukimukiHammeringUntil = 0;
let mukimukiHammeringStartedAt = 0;
// 工事モーションの仮想時計(2026/12/16 追加・モーション点検ループ16)。
// updateMukimukiIdle(dt) のdt積算でだけ進む。以前は performance.now() の
// 実時間で数えていたため、縦持ち・メニュー凍結で待機更新が止まる間に
// 工事時間(3000/3500/4000ms)が消費され、戻った瞬間に腕が待機姿勢へ跳んだ。
// 初期値を実時刻に合わせ、開始・終了の比較が従来とずれないようにする。
let mukimukiHammerVirtualMs = (typeof performance !== 'undefined' ? performance.now() : Date.now());
function startMukimukiHammering(durationMs: number): void {
  mukimukiHammeringStartedAt = (typeof mukimukiHammerVirtualMs === 'number')
    ? mukimukiHammerVirtualMs : performance.now();
  mukimukiHammeringUntil = mukimukiHammeringStartedAt + Math.max(0, durationMs);
}

/** ムキムキマンの待機アニメ (タケオと同じ形: 呼吸 + まばたき + 頷き + 腕のゆらめき) */
function updateMukimukiIdle(dt: number) {
  mukimukiIdleTime += dt;
  mukimukiHammerVirtualMs += Math.min(0.1, Math.max(0, dt)) * 1000;
  const ud = mukimukiNPC.userData;

  // 1. まばたきタイマー制御
  if (mukimukiBlinkRemaining > 0) {
    mukimukiBlinkRemaining -= dt;
    if (mukimukiBlinkRemaining <= 0) {
      if (typeof ud.setBlink === 'function') ud.setBlink(false);
    }
  } else {
    mukimukiBlinkTimer -= dt;
    if (mukimukiBlinkTimer <= 0) {
      if (typeof ud.setBlink === 'function') ud.setBlink(true);
      mukimukiBlinkRemaining = 0.15;
      mukimukiBlinkTimer = 3.0 + Math.random() * 3.0;
    }
  }

  // 2026/12/03 追加(島の拡張D): 工事中は右手のレンチを振り下ろすように大きく振る。
  // 通常の待機アニメはその間お休みする。
  const hammerNow = mukimukiHammerVirtualMs; // 実時間でなくdt積算の仮想時計
  if (hammerNow < mukimukiHammeringUntil) {
    // 開始・終了の瞬間に腕が跳ばないよう、待機姿勢と0.25秒でブレンドする。
    // 位相も工事開始から数え、頭の頷きは工事中も止めない。
    const hammerElapsed = Math.max(0, (hammerNow - mukimukiHammeringStartedAt) / 1000);
    const hammerRemain = Math.max(0, (mukimukiHammeringUntil - hammerNow) / 1000);
    const hammerBlend = Math.min(1, hammerElapsed / 0.25, hammerRemain / 0.25);
    const idleArmR = Math.sin(mukimukiIdleTime * 1.5) * 0.12;
    const idleArmL = Math.cos(mukimukiIdleTime * 1.2) * 0.06;
    if (ud.armR) ud.armR.rotation.x = idleArmR + ((-1.4 + Math.sin(hammerElapsed * 16) * 0.8) - idleArmR) * hammerBlend;
    if (ud.armL) ud.armL.rotation.x = idleArmL + (0.3 - idleArmL) * hammerBlend;
    const idleY = (0.5 + 0.5 * Math.sin(mukimukiIdleTime * 1.5)) * 0.025;
    mukimukiNPC.position.y = idleY + (Math.abs(Math.sin(hammerElapsed * 16)) * 0.05 - idleY) * hammerBlend;
    // 工事中でも会話中は主人公を向く(周AM)。それ以外は従来の向きへ寄せる
    mukimukiNPC.rotation.y = blendIslandNpcYaw(mukimukiNPC.rotation.y,
      islandNpcTalkTargetYaw(mukimukiNPC)
        ?? (MUKIMUKI_ROT_Y + Math.sin(mukimukiIdleTime * 0.4) * 0.05 * (1 - hammerBlend)), dt);
    if (ud.headGroup) {
      ud.headGroup.rotation.x = Math.sin(mukimukiIdleTime * 1.5) * 0.03 + (Math.max(0, Math.sin(mukimukiIdleTime * 0.5) - 0.8) / 0.2) * 0.08;
      ud.headGroup.rotation.y = Math.sin(mukimukiIdleTime * 0.6) * 0.06;
    }
    return;
  }

  // 2. 呼吸バウンスと体の向き (会話中は主人公、終了後は広場の方へ戻る。周AM)
  mukimukiNPC.position.y = (0.5 + 0.5 * Math.sin(mukimukiIdleTime * 1.5)) * 0.025; // 地面へ沈まない呼吸の上下動
  mukimukiNPC.rotation.y = blendIslandNpcYaw(mukimukiNPC.rotation.y,
    islandNpcTalkTargetYaw(mukimukiNPC) ?? (MUKIMUKI_ROT_Y + Math.sin(mukimukiIdleTime * 0.4) * 0.05), dt);

  // 3. 頭部の頷き・首の動き
  if (ud.headGroup) {
    ud.headGroup.rotation.x = Math.sin(mukimukiIdleTime * 1.5) * 0.03 + (Math.max(0, Math.sin(mukimukiIdleTime * 0.5) - 0.8) / 0.2) * 0.08;
    ud.headGroup.rotation.y = Math.sin(mukimukiIdleTime * 0.6) * 0.06;
  }

  // 4. 腕の自然な動き (右手のレンチも一緒にゆれる)
  if (ud.armR) {
    ud.armR.rotation.x = Math.sin(mukimukiIdleTime * 1.5) * 0.12;
  }
  if (ud.armL) {
    ud.armL.rotation.x = Math.cos(mukimukiIdleTime * 1.2) * 0.06;
  }
}

let mukimukiCooldownUntil = 0;
let mukimukiInteractKeyWasDown = false;
const mukimukiTalkHintEl = document.getElementById('mukimuki-talk-hint')!;
if (mukimukiTalkHintEl && typeof interactKeyLabel === 'function') mukimukiTalkHintEl.textContent = `${interactKeyLabel()} で 話す`;

/**
 * ムキムキマンへの近接判定+入力処理。updateTakeoProximity()と同じ設計
 * (距離+エッジ検出)。話しかけると初回はタケオの紹介会話が一度だけ流れる。
 */
function updateMukimukiProximity() {
  const dist = Math.hypot(
    islandPlayer.position.x - MUKIMUKI_POS.x,
    islandPlayer.position.z - MUKIMUKI_POS.z
  );
  const near = dist <= 1.7; // 2026/12/05 変更(FTUE監査): タケオと同じく向き判定を撤廃
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);

  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
    setIslandTalkHintVisible(mukimukiTalkHintEl, false);
    mukimukiInteractKeyWasDown = keyDown;
    return;
  }

  setIslandTalkHintVisible(mukimukiTalkHintEl, near && !shouldHideIslandTalkHints());

  const justPressed = keyDown && !mukimukiInteractKeyWasDown;
  mukimukiInteractKeyWasDown = keyDown;

  if (!near || !justPressed) return;
  if (isAnyIslandConfirmOpen()) return; // 他の確認ダイアログと重ねて出さない
  if (performance.now() < mukimukiCooldownUntil) return;
  mukimukiCooldownUntil = performance.now() + 800;
  // 周AM: 会話の間は向かい合う(村人と同じ作法。終了後は待機の向きへ戻る)
  mukimukiNPC.userData.talkFaceYaw = Math.atan2(islandPlayer.position.x - MUKIMUKI_POS.x, islandPlayer.position.z - MUKIMUKI_POS.z);
  islandPlayer.userData.talkFaceYaw = Math.atan2(MUKIMUKI_POS.x - islandPlayer.position.x, MUKIMUKI_POS.z - islandPlayer.position.z);

  talkToMukimukiMan();
}

// きなこの待機アニメ・近接判定・会話は 2026/12/08 のNPC撤去で削除した。

/** ムキムキマンに話しかけたときの会話。初回はタケオの紹介(一度だけ)が流れる */
function talkToMukimukiMan(): void {
  if (typeof showDialogue !== 'function' || typeof storyFlags === 'undefined' || typeof STORY === 'undefined') return;
  if (!storyFlags.seenMukimukiIntro) {
    const intro = (typeof getMukimukiIntroLines === 'function') ? getMukimukiIntroLines(storyFlags) : null;
    if (intro) {
      if (intro.once && typeof showDialogueOnce === 'function') {
        showDialogueOnce('seenMukimukiIntro', intro.lines);
      } else if (typeof showDialogueOnce === 'function') {
        // 2026/12/03 修正(小バグ): タケオに会う前の自己紹介も一度だけ。別フラグを立てる。
        // seenMukimukiIntro は立てないので、タケオに会ったあとの紹介は今まで通り流れる。
        showDialogueOnce('seenMukimukiBeforeTakeo', intro.lines);
      } else {
        showDialogue(intro.lines);
      }
      return;
    }
  }
  // 2026/12/09 変更(実機指摘): 話しかけたらまず用件を選ぶ選択式にする
  // (タケオのようじメニューと同じ形)。島の拡張の提案は「島を広げる」を
  // 選んだときだけ出し、船のカスタマイズは選んだらすぐ開く。
  // 仲間化の挑戦も用件の1つとして出す (到達できなくならないように)。
  if (typeof getMissingProteinCompanions === 'function' && typeof showDialogueOnce === 'function'
    && !storyFlags.seenMukimukiProteinHint
    && !(typeof hasMukimukimanCompanion === 'function' && hasMukimukimanCompanion())
    && !(typeof hasAllProteinCompanions === 'function' && hasAllProteinCompanions())) {
    const missing = getMissingProteinCompanions();
    const lines = ((STORY && STORY.mukimukiProteinHint) || []).map((l: any) => ({
      name: l.name, text: String(l.text).replace('%MISSING%', missing.join('・') || 'たんぱく質の仲間'),
    }));
    if (lines.length) { showDialogueOnce('seenMukimukiProteinHint', lines); return; }
  }
  showMukimukiErrandMenu();
}

/**
 * 2026/12/04 追加(段階5): 買える島の拡張があれば、その案内を出して true を返す。
 * 案内は D→E→F の順にしか出ない。2026/12/09 に用件メニューから呼ぶ形へ移した。
 */
function offerExpansionIfAvailable(): boolean {
  // 2026/12/03 追加(島の拡張D): ステージ3クリア後・未購入なら拡張の案内を出す。
  if (typeof isIslandExpansionDAvailable === 'function' && typeof isIslandExpansionDPurchased === 'function'
    && isIslandExpansionDAvailable() && !isIslandExpansionDPurchased()) {
    showMukimukiExpansionOffer();
    return true;
  }
  // 2026/12/03 追加(島の拡張E・F): Dの次はE、Eの次はF。順番にしか買えない
  // (Eは拡張レベル2、Fは拡張レベル3なので、D未購入ではEの案内は出ない)。
  if (typeof isIslandExpansionEAvailable === 'function' && typeof isIslandExpansionEPurchased === 'function'
    && isIslandExpansionEAvailable() && !isIslandExpansionEPurchased()) {
    showMukimukiExpansionOfferE();
    return true;
  }
  if (typeof isIslandExpansionFAvailable === 'function' && typeof isIslandExpansionFPurchased === 'function'
    && isIslandExpansionFAvailable() && !isIslandExpansionFPurchased()) {
    showMukimukiExpansionOfferF();
    return true;
  }
  return false;
}

/** 買える島の拡張があるか (用件メニューの出し分け用) */
function hasPurchasableIslandExpansion(): boolean {
  const d = typeof isIslandExpansionDAvailable === 'function' && typeof isIslandExpansionDPurchased === 'function'
    && isIslandExpansionDAvailable() && !isIslandExpansionDPurchased();
  const e = typeof isIslandExpansionEAvailable === 'function' && typeof isIslandExpansionEPurchased === 'function'
    && isIslandExpansionEAvailable() && !isIslandExpansionEPurchased();
  const f = typeof isIslandExpansionFAvailable === 'function' && typeof isIslandExpansionFPurchased === 'function'
    && isIslandExpansionFAvailable() && !isIslandExpansionFPurchased();
  return !!(d || e || f);
}

/**
 * 2026/12/09 追加(実機指摘): ムキムキマンへのようじメニュー。
 * タケオのようじメニューと同じ、会話ボックス内の選択肢で用件を選ぶ。
 * 使える用件だけを並べ、選んだ用件の画面・提案をそのまま開く。
 * 用件が何も無いとき (序盤) は、いつもの日常セリフだけを出す。
 */
function showMukimukiErrandMenu(): void {
  if (typeof showDialogue !== 'function') return;
  const joined = typeof hasMukimukimanCompanion === 'function' && hasMukimukimanCompanion();
  const greetingRaw = joined
    ? ((typeof getMukimukiJoinedLines === 'function') ? getMukimukiJoinedLines() : null)
    : ((typeof getMukimukiLines === 'function') ? getMukimukiLines() : null);
  const greeting = Array.isArray(greetingRaw) ? greetingRaw : (greetingRaw ? [greetingRaw] : [{ name: 'ムキムキマン', voice: 'mukimuki_errand_01', text: 'おう！ どうした？' }]);

  let pendingAction: (() => void) | null = null;
  const choices: any[] = [];
  if (typeof (window as any).canOpenShipParts === 'function' && (window as any).canOpenShipParts()) {
    choices.push({
      label: '船をカスタマイズする',
      lines: [{ name: 'ムキムキマン', voice: 'mukimuki_ship_01', text: 'おう！ 船の整備なら任せろ！ ピカピカにしておくぞ！' }],
      onChoose: () => { pendingAction = () => { (window as any).openShipPartsFromMenu(); }; },
    });
  }
  if (hasPurchasableIslandExpansion()) {
    choices.push({
      label: '島を広げる',
      lines: [{ name: 'ムキムキマン', voice: 'mukimuki_island_01', text: '島を広げる話だな！ ワクワクするな！' }],
      onChoose: () => { pendingAction = () => { offerExpansionIfAvailable(); }; },
    });
  }
  if (!joined && typeof hasAllProteinCompanions === 'function' && hasAllProteinCompanions()) {
    choices.push({
      label: 'ムキムキマンに挑戦する',
      lines: [{ name: 'ムキムキマン', voice: 'mukimuki_errand_02', text: 'ほう、挑戦か！ いいぜ！' }],
      onChoose: () => { pendingAction = () => { showMukimukiChallengeOffer(); }; },
    });
  }
  if (!choices.length) {
    showDialogue(greeting);
    return;
  }
  choices.push({
    label: 'やめる',
    lines: [{ name: 'ムキムキマン', voice: 'mukimuki_errand_03', text: 'おう、また声をかけてくれ' }],
  });
  showDialogue([
    ...greeting,
    {
      choiceTitle: 'ムキムキマンへの ようじ',
      choicePrompt: 'どうする？',
      choice: choices,
    },
  ], () => { if (pendingAction) pendingAction(); });
}

/**
 * 2026/12/03 追加(da): ムキムキマンへの挑戦の案内。セリフ→確認ダイアログ→挑戦開始。
 * 仲間は連れて行けない(1対1)。負けても何度でも挑める。
 */
function showMukimukiChallengeOffer(): void {
  showDialogue(STORY.mukimukiChallengeOffer, () => {
    if (typeof openConfirmDialog === 'function') {
      openConfirmDialog({
        message: 'ムキムキマンと1対1で勝負する？ 仲間は連れて行けないよ。勝てばムキムキマンが仲間になる！',
        yesLabel: '勝負する',
        noLabel: 'やめる',
        onYes: () => { startMukimukiChallenge(); },
      });
    }
  });
}

/**
 * 2026/12/03 追加(da): 挑戦用のムキムキマン(BattleEnemy)を作る。
 * TRAINER の強さに合わせる: HP は主人公の最大HPの3倍、攻撃力は主人公の1.1倍(最低12)。
 * (主人公ひとりでの戦いなので、ボス戦の通常の倍率(BOSS_HP_MULT等)は使わない)
 */
function buildMukimukiChallengeEnemy(): BattleEnemy | null {
  const types = (typeof ENEMY_TYPES !== 'undefined') ? ENEMY_TYPES : null;
  const type = types ? types.find((t: any) => t && t.name === 'ムキムキマン') : null;
  if (!type || typeof TRAINER === 'undefined') return null;
  const scaledHp = Math.max(50, Math.round(TRAINER.maxHp * 3));
  const scaledAtk = Math.max(12, Math.round(TRAINER.atk * 1.1));
  const scaledType = Object.assign({}, type, { baseHp: scaledHp, atk: scaledAtk });
  return {
    type: scaledType, hp: scaledHp, maxHp: scaledHp, alive: true, isBoss: true, mesh: null,
    isMukimukiChallenge: true, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
  } as BattleEnemy;
}
window.buildMukimukiChallengeEnemy = buildMukimukiChallengeEnemy;

/** 2026/12/03 追加(da): 挑戦開始。パーティを主人公だけにして1対1のボス戦に入る。 */
function startMukimukiChallenge(): void {
  if (typeof hasAllProteinCompanions === 'function' && !hasAllProteinCompanions()) return;
  if (typeof hasMukimukimanCompanion === 'function' && hasMukimukimanCompanion()) return;
  const enemy = buildMukimukiChallengeEnemy();
  if (!enemy) {
    if (typeof showToast === 'function') showToast('挑戦の準備ができなかったよ');
    return;
  }
  if (typeof beginMukimukiChallengeParty === 'function') beginMukimukiChallengeParty();
  showDialogue(STORY.mukimukiChallengeStart, () => {
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    // 2026/12/04 追加(BGM監査): 挑戦はボス扱いの1対1戦闘だが、BGMの切り替えが無く
    // 島の曲が戦闘中も流れ続けていた。強敵戦の曲(strongEnemy)へ切り替える。
    // 終了後は勝利・敗北どちらの流れでも島を開く処理で島の曲へ戻る。
    if (typeof playBgm === 'function' && typeof BGM_PATHS !== 'undefined') playBgm(BGM_PATHS.strongEnemy);
    if (typeof beginBattleWithLoading === 'function') beginBattleWithLoading(() => { if (typeof actuallyStartBattle === 'function') actuallyStartBattle(enemy); });
    else if (typeof actuallyStartBattle === 'function') actuallyStartBattle(enemy);
  });
}
window.startMukimukiChallenge = startMukimukiChallenge;

/**
 * 2026/12/03 追加(島の拡張D): ムキムキマンから島の拡張Dの案内を出す。
 * 案内のセリフ→(お金が足りなければその旨)→確認ダイアログ→購入、の流れ。
 * 価格と所持金は確認ダイアログの文面に入れる。
 */
function showMukimukiExpansionOffer(): void {
  const price = (typeof ISLAND_EXPANSION_D_PRICE !== 'undefined') ? ISLAND_EXPANSION_D_PRICE : 2000;
  const coinsNow = (typeof coins === 'number') ? coins : 0;
  showDialogue(STORY.mukimukiExpansionOffer, () => {
    if (coinsNow < price) {
      showDialogue([
        { name: 'ムキムキマン', text: `……おっと、今の所持金は ${coinsNow}コイン だな。${price}コイン 貯まったら、また声をかけてくれ！` },
      ]);
      return;
    }
    if (typeof openConfirmDialog === 'function') {
      openConfirmDialog({
        message: `島の拡張Dを ${price}コイン で買う？ 島の半径が広がって、デコスポットが3か所増えるよ！（所持金： ${coinsNow}コイン）`,
        yesLabel: '広げる',
        noLabel: 'やめる',
        initialFocus: 'no',
        keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 取り返しのつかない確認は「やめる」側を初期選択にし、決定キーもフォーカス側を実行する
        onYes: () => { buyIslandExpansionD(); },
      });
    }
  });
}

/**
 * 2026/12/03 追加(島の拡張D): 拡張Dの購入処理。コインを引いてレベルを1にし、
 * 工事の演出(レンチを振り下ろす＋セリフ)のあと、島の境界を広げる。
 */
function buyIslandExpansionD(): void {
  const price = (typeof ISLAND_EXPANSION_D_PRICE !== 'undefined') ? ISLAND_EXPANSION_D_PRICE : 2000;
  if (typeof getIslandExpansionLevel === 'function' && getIslandExpansionLevel() >= 1) return; // すでに購入済み
  if (typeof coins !== 'number' || coins < price) {
    if (typeof showToast === 'function') showToast('コインが足りないよ');
    return;
  }
  const oldRadius = (typeof getCurrentIslandRadius === 'function') ? getCurrentIslandRadius() : 13.4;
  coins -= price;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
  // 2026/12/03 修正(小バグ): コイン表示も更新する。以前は島のコイン表示が古いままだった。
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  if (typeof setIslandExpansionLevel === 'function') setIslandExpansionLevel(1);
  if (typeof refreshBoatGrowth === 'function') refreshBoatGrowth(); // 2026/12/04 追加(段階5): 船もその場で育てる
  if (typeof window.saveGame === 'function') window.saveGame(false);
  if (typeof updateStageSelectHud === 'function') updateStageSelectHud();
  startMukimukiHammering(3000);
  showDialogue(STORY.mukimukiExpansionBuilding, () => {
    if (typeof refreshIslandBoundary === 'function') refreshIslandBoundary(oldRadius);
    if (typeof showToast === 'function') showToast('島が広がった！ 新しいデコスポットができたよ');
    showDialogue(STORY.mukimukiExpansionDone);
  });
}
window.buyIslandExpansionD = buyIslandExpansionD;
window.showMukimukiExpansionOffer = showMukimukiExpansionOffer;

/**
 * 2026/12/03 追加(島の拡張E): 南の浜辺。ムキムキマンから島の拡張Eの案内を出す。
 * Dと同じ流れ(案内のセリフ→確認ダイアログ→購入)。セリフはここに直書きする
 * (story.ts は別作業中のため触らない)。
 */
function showMukimukiExpansionOfferE(): void {
  const price = (typeof ISLAND_EXPANSION_E_PRICE !== 'undefined') ? ISLAND_EXPANSION_E_PRICE : 5000;
  const coinsNow = (typeof coins === 'number') ? coins : 0;
  showDialogue([
    { name: 'ムキムキマン', text: 'おう！ ちょうどいいところに来たな。島をもっと広げたくないか？' },
    { name: 'ムキムキマン', text: '今度は南の浜辺だ！ 5000コイン で島を広げて、ヤシの木の生えた浜辺を作ってやるぜ！ 新しいデコスポットも増えるぞ！' },
  ], () => {
    if (coinsNow < price) {
      showDialogue([
        { name: 'ムキムキマン', text: `……おっと、今の所持金は ${coinsNow}コイン だな。${price}コイン 貯まったら、また声をかけてくれ！` },
      ]);
      return;
    }
    if (typeof openConfirmDialog === 'function') {
      openConfirmDialog({
        message: `島の拡張Eを ${price}コイン で買う？ 島の半径が広がって、南の浜辺とデコスポットが3か所増えるよ！（所持金： ${coinsNow}コイン）`,
        yesLabel: '広げる',
        noLabel: 'やめる',
        initialFocus: 'no',
        keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 取り返しのつかない確認は「やめる」側を初期選択にし、決定キーもフォーカス側を実行する
        onYes: () => { buyIslandExpansionE(); },
      });
    }
  });
}

/**
 * 2026/12/03 追加(島の拡張E): 拡張Eの購入処理。コインを引いてレベルを2にし、
 * 工事の演出(レンチを振り下ろす＋セリフ)のあと、島の境界を広げる。
 * Dを買っていないと買えない(順番購入)。
 */
function buyIslandExpansionE(): void {
  const price = (typeof ISLAND_EXPANSION_E_PRICE !== 'undefined') ? ISLAND_EXPANSION_E_PRICE : 5000;
  if (typeof getIslandExpansionLevel === 'function' && getIslandExpansionLevel() >= 2) return; // すでに購入済み
  if (typeof getIslandExpansionLevel === 'function' && getIslandExpansionLevel() < 1) return; // Dを買っていないと買えない
  if (typeof coins !== 'number' || coins < price) {
    if (typeof showToast === 'function') showToast('コインが足りないよ');
    return;
  }
  const oldRadius = (typeof getCurrentIslandRadius === 'function') ? getCurrentIslandRadius() : 14.5;
  coins -= price;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  if (typeof setIslandExpansionLevel === 'function') setIslandExpansionLevel(2);
  if (typeof refreshBoatGrowth === 'function') refreshBoatGrowth(); // 2026/12/04 追加(段階5): 船もその場で育てる
  if (typeof window.saveGame === 'function') window.saveGame(false);
  if (typeof updateStageSelectHud === 'function') updateStageSelectHud();
  startMukimukiHammering(3500);
  showDialogue(STORY.mukimukiExpansionBuilding, () => {
    if (typeof refreshIslandBoundary === 'function') refreshIslandBoundary(oldRadius);
    if (typeof showToast === 'function') showToast('島が広がった！ 南の浜辺ができたよ');
    showDialogue([
      { name: 'ムキムキマン', voice: 'mukimuki_expansion_02', text: '完成だ！ 南の浜辺ができたぞ！' },
      { name: 'ムキムキマン', text: 'ヤシの木と貝殻の浜辺に、新しいデコスポットが3か所できた。好きな家具を置いてみな！' },
      { name: 'ムキムキマン', text: '船の方も整備しといたぜ。船首にランタンを吊るして、樽と木箱を積んどいた。夜の出発も安心だ！' },
    ]);
  });
}
window.buyIslandExpansionE = buyIslandExpansionE;
window.showMukimukiExpansionOfferE = showMukimukiExpansionOfferE;

/**
 * 2026/12/03 追加(島の拡張F): 夕日の入り江。ムキムキマンから島の拡張Fの案内を出す。
 * Eと同じ流れ(案内のセリフ→確認ダイアログ→購入)。セリフはここに直書きする。
 */
function showMukimukiExpansionOfferF(): void {
  const price = (typeof ISLAND_EXPANSION_F_PRICE !== 'undefined') ? ISLAND_EXPANSION_F_PRICE : 10000;
  const coinsNow = (typeof coins === 'number') ? coins : 0;
  showDialogue([
    { name: 'ムキムキマン', text: 'おう！ いよいよ最後の工事だな。島の北側に、夕日の入り江を作ってやるぜ！' },
    { name: 'ムキムキマン', text: '10000コイン で島をいちばん広くできる。パラソルつきの浜辺と、新しいデコスポットが3か所ついてくるぞ！' },
  ], () => {
    if (coinsNow < price) {
      showDialogue([
        { name: 'ムキムキマン', text: `……おっと、今の所持金は ${coinsNow}コイン だな。${price}コイン 貯まったら、また声をかけてくれ！` },
      ]);
      return;
    }
    if (typeof openConfirmDialog === 'function') {
      openConfirmDialog({
        message: `島の拡張Fを ${price}コイン で買う？ 島が最大まで広がって、夕日の入り江とデコスポットが3か所増えるよ！（所持金： ${coinsNow}コイン）`,
        yesLabel: '広げる',
        noLabel: 'やめる',
        initialFocus: 'no',
        keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 取り返しのつかない確認は「やめる」側を初期選択にし、決定キーもフォーカス側を実行する
        onYes: () => { buyIslandExpansionF(); },
      });
    }
  });
}

/**
 * 2026/12/03 追加(島の拡張F): 拡張Fの購入処理。コインを引いてレベルを3にし、
 * 工事の演出(レンチを振り下ろす＋セリフ)のあと、島の境界を広げる。
 * Eを買っていないと買えない(順番購入)。
 */
function buyIslandExpansionF(): void {
  const price = (typeof ISLAND_EXPANSION_F_PRICE !== 'undefined') ? ISLAND_EXPANSION_F_PRICE : 10000;
  if (typeof getIslandExpansionLevel === 'function' && getIslandExpansionLevel() >= 3) return; // すでに購入済み
  if (typeof getIslandExpansionLevel === 'function' && getIslandExpansionLevel() < 2) return; // Eを買っていないと買えない
  if (typeof coins !== 'number' || coins < price) {
    if (typeof showToast === 'function') showToast('コインが足りないよ');
    return;
  }
  const oldRadius = (typeof getCurrentIslandRadius === 'function') ? getCurrentIslandRadius() : 15.6;
  coins -= price;
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  if (typeof setIslandExpansionLevel === 'function') setIslandExpansionLevel(3);
  if (typeof refreshBoatGrowth === 'function') refreshBoatGrowth(); // 2026/12/04 追加(段階5): 船もその場で育てる
  if (typeof window.saveGame === 'function') window.saveGame(false);
  if (typeof updateStageSelectHud === 'function') updateStageSelectHud();
  startMukimukiHammering(4000);
  showDialogue(STORY.mukimukiExpansionBuilding, () => {
    if (typeof refreshIslandBoundary === 'function') refreshIslandBoundary(oldRadius);
    if (typeof showToast === 'function') showToast('島が広がった！ 夕日の入り江ができたよ');
    showDialogue([
      { name: 'ムキムキマン', voice: 'mukimuki_expansion_03', text: '完成だ！ これで島は最大だ！' },
      { name: 'ムキムキマン', text: '北の入り江にパラソルを立てといた。夕日をながめながら、ゆっくりしてくれ！' },
      { name: 'ムキムキマン', text: '船も仕上げといたぞ。小さな船室と第2の帆を付けたんだ。これでうちの船も一人前だな！' },
    ]);
  });
}
window.buyIslandExpansionF = buyIslandExpansionF;
window.showMukimukiExpansionOfferF = showMukimukiExpansionOfferF;

let portIdleTime = 0;
/** 船がゆらゆら浮かぶ待機アニメ */
function updatePortIdle(dt: number) {
  portIdleTime += dt;
  const boat = islandPort.userData.boat;
  if (!boat) return;
  boat.position.y = Math.sin(portIdleTime * 1.3 + boat.userData.bobPhase) * 0.06;
  boat.rotation.z = Math.sin(portIdleTime * 0.9 + boat.userData.bobPhase) * 0.035;
}
