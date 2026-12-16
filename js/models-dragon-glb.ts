/* =========================================================
   models-dragon-glb.ts — ステージ16裏ボス「飴の大龍」のGLBモデル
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
const DRAGON_TYPE_NAME = '飴の大龍';
// 戦闘画面での目標身長と横幅上限(おにぎりロードの巨大化と同じ考え方)。
// 通常ボスの決まり(高さ2.35・幅2.15)だと長い胴体が潰れて小さく見えるため、
// 裏ボス専用に大きくする。カメラは battleGiantBossHeight 経由で少し引く。
// 2026/12/15 修正(実機感想): 高さ5.0・幅6.8では横カットで翼がコマンド側まで
// 広がって敵とコマンドを隠していたため、高さ3.4・幅4.6へ縮めた。
// ロックチョコゴーレム(高さ2.6)よりは大きく、おにぎりロード(高さ4.3)より小さい。
// 数値・攻撃時間・当たる瞬間は不変。
const DRAGON_BATTLE_HEIGHT = 3.4;
const DRAGON_BATTLE_SPAN = 4.6;
// 2026/12/15 追加: モデル生成時の正規化高さ(ロックチョコゴーレムの
// STONE_GOLEM_HEIGHT=2.3 と同じ考え方)。素材の素の寸法は高さ約10.4・
// 奥行き約11.5と大きく、正規化しないとレベルアップ/図鑑/編成の撮影
// (party.ts の frameIconCamera、カメラ遠面20)で撮影距離が遠面を超えて
// 龍が写らなかった。味方時・対戦時の倍率クランプでも巨大化していた。
// 生成時に高さ2.3へそろえ、中心を原点に合わせることで、戦闘側は
// DRAGON_BATTLE_HEIGHT への倍率だけで大きさを決められる。
const DRAGON_MODEL_HEIGHT = 2.3;

interface DragonGlbAsset {
  scene: any;
  animations: any[];
}

// 素材パレット(4x4)の色 → 飴の大龍の色。
// 2026/12/16 色の作り直し候補3案(ユーザー選択待ち・未公開)。
// 同日に名前「おこげ龍」と黒・赤の方向が決まったため、3案とも黒×赤。
// 旧配色(淡い紫208,152,255+自己発光1.05)は白っぽく平坦で
// 「かっこよくない」との指摘を受けたため、主色を深く濃くし、
// 自己発光を下げて陰影と艶(roughness低下)で飴らしい透明感を出す。
// 切り替えは localStorage 'kuutabi-dragon-color-candidate' = 'a'|'b'|'c'
// (既定'a')。ユーザーが選んだら既定をその案に固定して切り替えを外す。
// どの案も頭部の差し色(目まわり)は金色系で、目は赤くならない。
interface DragonColorCandidate {
  id: string;
  label: string;
  palette: Record<string, [number, number, number]>;
  emissiveIntensity: number;   // emissiveMap使用時。黒を黒く保ちつつ陰影を残す
  roughness: number;           // 下げるほど飴のツヤが出る
  outlineColor: number;
  accentColor: number;
  fallbackTint: [number, number, number]; // 手組みフォールバックの色倍率
  fallbackEmissiveIntensity: number;
}
const DRAGON_COLOR_CANDIDATES: Record<string, DragonColorCandidate> = {
  // A案「黒曜おこげ×深紅」: 黒い胴体に深紅の腹と赤橙の翼膜。
  // 焦げた飴の黒と、中の赤が透ける感じ。暗い背景でも赤と金が輪郭を拾う。
  a: {
    id: 'a', label: '黒曜おこげ×深紅',
    palette: {
      '30,22,60': [70, 54, 78],      // 胴体・翼の主色(黒曜・焦げ黒)
      '70,120,81': [188, 34, 52],    // 腹・脚まわり(深紅)
      '113,193,131': [238, 84, 48],  // 翼膜・棘まわり(赤橙)
      '120,74,61': [20, 16, 24],     // 足先(黒)
      '237,147,122': [255, 198, 96], // 頭部の差し色(金。目は赤くしない)
    },
    emissiveIntensity: 0.66, roughness: 0.3,
    outlineColor: 0x120a10, accentColor: 0xe8483c,
    fallbackTint: [0.42, 0.34, 0.46], fallbackEmissiveIntensity: 0.42,
  },
  // B案「焦げ黒×炎」: 温かい茶黒の胴体に橙の腹と炎色の翼膜。
  // 一番「おこげ」らしく、焼けた飴の香ばしさと熱さが出る案。
  b: {
    id: 'b', label: '焦げ黒×炎',
    palette: {
      '30,22,60': [92, 60, 46],      // 胴体・翼の主色(焦げ茶黒)
      '70,120,81': [255, 128, 52],   // 腹・脚まわり(橙)
      '113,193,131': [255, 70, 42],  // 翼膜・棘まわり(炎色)
      '120,74,61': [30, 20, 18],     // 足先(焦げ黒)
      '237,147,122': [255, 216, 124],// 頭部の差し色(薄い金。目は赤くしない)
    },
    emissiveIntensity: 0.64, roughness: 0.34,
    outlineColor: 0x180c08, accentColor: 0xff7a30,
    fallbackTint: [0.55, 0.38, 0.34], fallbackEmissiveIntensity: 0.4,
  },
  // C案「黒飴×紅玉」: 青みのある黒にルビー色の腹と翼膜。
  // 艶を一番強くし、黒い飴玉のような光沢で高級感を出す案。
  c: {
    id: 'c', label: '黒飴×紅玉',
    palette: {
      '30,22,60': [52, 44, 84],      // 胴体・翼の主色(青みのある黒)
      '70,120,81': [220, 44, 78],    // 腹・脚まわり(ルビー)
      '113,193,131': [164, 28, 60],  // 翼膜・棘まわり(暗いルビー)
      '120,74,61': [16, 14, 28],     // 足先(黒)
      '237,147,122': [255, 208, 112],// 頭部の差し色(金。目は赤くしない)
    },
    emissiveIntensity: 0.68, roughness: 0.24,
    outlineColor: 0x0c0a18, accentColor: 0xd63a5e,
    fallbackTint: [0.36, 0.3, 0.5], fallbackEmissiveIntensity: 0.44,
  },
};
function selectedDragonColorCandidate(): DragonColorCandidate {
  try {
    const saved = typeof localStorage !== 'undefined'
      ? localStorage.getItem('kuutabi-dragon-color-candidate') : null;
    if (saved && DRAGON_COLOR_CANDIDATES[saved]) return DRAGON_COLOR_CANDIDATES[saved];
  } catch (e) { /* 保存が読めなければ既定案 */ }
  return DRAGON_COLOR_CANDIDATES.a;
}
const DRAGON_COLOR_CANDIDATE = selectedDragonColorCandidate();
const DRAGON_PALETTE_RECOLOR = DRAGON_COLOR_CANDIDATE.palette;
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
        dragonGlbAsset = { scene: gltf.scene, animations: gltf.animations || [] };
        // 待っていたモデルへ中身を差し替える。ただし戦闘中は差し替えない
        // (2026/12/13 ユーザー確認: 間に合わなければ最後まで手組みモデルの
        // まま戦う)。戦闘モデルはそのまま残し、次に作るモデルからGLBになる。
        flushDragonPendingModels();
        resolve(dragonGlbAsset);
      }, undefined, () => {
        dragonGlbFailed = true;
        dragonPendingModels.clear();
        resolve(null);
      });
    } catch (e) {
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
    if (!model.userData.battleIdleLife) attachDragonGlb(model);
  });
  dragonPendingModels.clear();
}
if (typeof window !== 'undefined') (window as any).flushDragonPendingModels = flushDragonPendingModels;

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
          // 2026/12/16 色候補: 自己発光は候補ごとの値(0.58〜0.62)。
          // 旧1.05は白っぽく平坦だったため下げ、陰影と艶で立体感を出す。
          // 暗い背景でも部位の色分けが読める範囲に留める。
          if (m.emissiveMap) { m.emissive.setHex(0xffffff); m.emissiveIntensity = DRAGON_COLOR_CANDIDATE.emissiveIntensity; }
          else { m.emissive.setHex(0xc79af2); m.emissiveIntensity = 0.95; }
        }
        if (typeof m.roughness === 'number') m.roughness = DRAGON_COLOR_CANDIDATE.roughness;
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
function attachDragonGlb(model: any): boolean {
  if (!dragonGlbAsset || !model) return false;
  // 手組みフォールバックを外す
  while (model.children.length) model.remove(model.children[0]);
  const inner = cloneDragonScene(dragonGlbAsset.scene);
  // 2026/12/15 修正: 素材の素の寸法(高さ約10.4)のままでは、レベルアップ/
  // 図鑑/編成の撮影でカメラ遠面を超えて写らず、味方時も巨大化していた。
  // ロックチョコゴーレムと同じく生成時に高さ DRAGON_MODEL_HEIGHT へ正規化し、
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
  // 咆哮で頭と首を動かすための骨(Head / Body.003=首)。無ければ演出だけになる
  inner.traverse((node: any) => {
    if (node.isBone && node.name === 'Head') model.userData.dragonHeadBone = node;
    if (node.isBone && node.name === 'Body.003') model.userData.dragonNeckBone = node;
  });
  model.userData.dragonMixer = mixer;
  model.userData.dragonActions = actions;
  model.userData.dragonCurrentClip = '';
  model.userData.dragonFallback = false;
  model.userData.dragonLastBattleNow = null;
  model.userData.dragonLastRealNow = null;
  playDragonClip(model, 'Flying_loop', true);
  // 差し替え後に輪郭・影などの仕上げを掛け直す(enhance済みモデルのみ)
  if (model.userData.characterPresentation && typeof window.enhanceCharacterModel === 'function') {
    try {
      // 手組みモデルの仕上げ(輪郭・足元リング)は中身と一緒に外れているため、
      // 済みフラグを戻して龍の実寸で仕上げ直す
      model.userData.characterPolishApplied = false;
      window.enhanceCharacterModel(model, { outlineColor: DRAGON_COLOR_CANDIDATE.outlineColor, accentColor: DRAGON_COLOR_CANDIDATE.accentColor, accentIntensity: 0.62 });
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
  if (model.userData.dragonCurrentClip === clipName && loop) return;
  const prev = actions[model.userData.dragonCurrentClip];
  next.reset();
  next.timeScale = timeScale;
  next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
  next.clampWhenFinished = !loop;
  next.fadeIn(0.18);
  next.play();
  if (prev && prev !== next) prev.fadeOut(0.18);
  model.userData.dragonCurrentClip = clipName;
  model.userData.dragonClipLoop = loop;
}

/**
 * 飴の大龍のモデルを作る。既存 buildXxx と同じく Group を返す。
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
        // 白い飴の体を候補案の主色に寄せる(GLBと手組みで色が跳ばないように)。
        const tint = DRAGON_COLOR_CANDIDATE.fallbackTint;
        node.material.color.multiply(new THREE.Color(tint[0], tint[1], tint[2]));
        if (node.material.emissive && node.material.emissive.copy) {
          node.material.emissive.copy(node.material.color);
          node.material.emissiveIntensity = DRAGON_COLOR_CANDIDATE.fallbackEmissiveIntensity;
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
  const inBattle = typeof window.battleState !== 'undefined' && !!window.battleState
    && typeof window.battleNow === 'function';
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
    playDragonClip(model, 'Walk_menacing_loop', true, 1.15);
    ud.dragonRoarUntil = nowMs + 1250;
    queue([['AttackPose', false, 0.8, 650], ['Flying_loop', true, 1, 1250]]);
  }
  // 撃破: 歩行を遅く+沈み込み・傾き。待機には戻らない
  if (ud.defeatAnim && ud.dragonDefeatSeen !== ud.defeatAnim) {
    ud.dragonDefeatSeen = ud.defeatAnim;
    ud.dragonDefeated = true;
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
  }
  if (ud.dragonHitSlowUntil && nowMs < ud.dragonHitSlowUntil) dtSec *= 0.15;
  // 咆哮(飴の沈黙/飴の亀裂/逆鱗): AttackPose保持+頭と首+音波代わりの光
  if (ud.dragonRoar && ud.dragonRoarSeen !== ud.dragonRoar) {
    ud.dragonRoarSeen = ud.dragonRoar;
    playDragonClip(model, 'AttackPose', false, 0.55); // 0.42秒を約760msに伸ばして保持
    ud.dragonRoarUntil = nowMs + 900;
    queue([['Flying_loop', true, 1, 900]]);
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
    } else {
      // 通常攻撃「うねる大龍の爪」と、まねる等で使う他のモーション種別:
      // 構え(AttackPose)→攻撃(Attack)→待機。Attackクリップの山(0.51秒)が
      // そのモーションの着弾時刻に来るよう再生速度を決める。
      // spin 1450ms・着弾0.6=870ms。構え300ms + 山0.51/0.89≒570ms(従来どおり)。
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
  // キュー再生
  if (Array.isArray(ud.dragonQueue) && ud.dragonQueue.length) {
    while (ud.dragonQueue.length && nowMs >= ud.dragonQueue[0].at) {
      const q = ud.dragonQueue.shift();
      playDragonClip(model, q.clip, q.loop, q.ts);
    }
  }
  // 1回再生が終わったら待機へ(キュー・撃破・溜め中は除く)
  const current = model.userData.dragonActions?.[model.userData.dragonCurrentClip];
  if (current && !model.userData.dragonClipLoop && !current.isRunning()
      && !(Array.isArray(ud.dragonQueue) && ud.dragonQueue.length) && !ud.dragonDefeated) {
    playDragonClip(model, 'Flying_loop', true, ud.dragonCharging ? 0.55 : 1);
  }
  // 待機の息: 空中で小さく上下。溜め中は高く上がって細かく震える
  if (ud.dragonInner && !ud.dragonDefeated) {
    const breath = Math.sin(nowMs / 620) * 0.07;
    if (ud.dragonCharging) {
      ud.dragonInner.position.y = (typeof ud.dragonBaseY === 'number' ? ud.dragonBaseY : 0.35) + 0.5 + breath + Math.sin(nowMs / 45) * 0.02;
    } else if (model.userData.dragonCurrentClip === 'Flying_loop') {
      ud.dragonInner.position.y = (typeof ud.dragonBaseY === 'number' ? ud.dragonBaseY : 0.35) + breath;
    }
  }
  // Mixerを先に進め、その後に頭・首ポーズを重ねる(クリップの回転で上書きされないため)
  if (dtSec > 0) mixer.update(dtSec);
  // 咆哮・溜めの頭と首: 咆哮は頭を上げ、溜めは頭を引いて炎をためる
  const head = ud.dragonHeadBone; const neck = ud.dragonNeckBone;
  if (head && neck) {
    if (ud.dragonRoarUntil && nowMs < ud.dragonRoarUntil) {
      const k = Math.sin(Math.min(1, (ud.dragonRoarUntil - nowMs) / 900) * Math.PI);
      head.rotation.x = -0.55 * k; neck.rotation.x = -0.3 * k;
    } else if (ud.dragonCharging || (ud.dragonSkillChargeUntil && nowMs < ud.dragonSkillChargeUntil)) {
      // 溜め: 頭と首を引いて細かく震える(必殺の予告・ブレス・支援技共通)
      head.rotation.x = 0.35 + Math.sin(nowMs / 60) * 0.04;
      neck.rotation.x = 0.2;
    } else if (!ud.dragonDefeated) {
      const headDecay = Math.exp(-9.7 * Math.max(0, dtSec)); // 60fpsで従来の0.85倍。FPSで戻りが変わらない
      head.rotation.x *= headDecay; neck.rotation.x *= headDecay;
    }
  }
}

window.buildDragonKingModel = buildDragonKingModel;
window.preloadDragonGlb = preloadDragonGlb;
window.updateDragonMixer = updateDragonMixer;
window.playDragonClip = playDragonClip;
window.DRAGON_TYPE_NAME = DRAGON_TYPE_NAME;
window.DRAGON_BATTLE_HEIGHT = DRAGON_BATTLE_HEIGHT;
window.DRAGON_BATTLE_SPAN = DRAGON_BATTLE_SPAN;
window.DRAGON_MODEL_HEIGHT = DRAGON_MODEL_HEIGHT;
window.DRAGON_COLOR_CANDIDATES = DRAGON_COLOR_CANDIDATES;
window.DRAGON_COLOR_CANDIDATE_ID = DRAGON_COLOR_CANDIDATE.id;
