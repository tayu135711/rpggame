/* =========================================================
   models-mint-monsters.ts — Mint 無料3Dモデル素材(CC0 1.0)の
   仲間・敵モデル 2026/12/13 追加

   方針:
   ・既存キャラの見た目置換に加え、2026/12/14にMint素材4点の新種
     (ゆでたまごぼうや・チーズケーキの精・バタークロワッサンぼうや・
     アボカドの精)を追加した。新種は飾りで既存キャラと差別化する。
     図鑑は65種→71種(龍・ゴーレム・Mint4種の仲間化)。
   ・素材は骨もアニメーションも無い静止モデルなので、目・口・頬を
     こちらで付けてモンスターらしくする。手足は付けない。
   ・モデル生成は同期のまま。読み込み済みなら素材モデル、
     まだなら従来の手組みモデルを返す。戦闘中に差し替えない。
     読み込み失敗時も手組みモデルのまま最後まで戦う。
   ・先読みは戦闘の事前生成(prewarm)が生成関数を呼ぶ時点で始まる。
   ・動きは外側の既存戦闘モーションだけを使う
     (接近・伸び縮み・当たる瞬間・攻撃の長さは不変)。
   配置: images/models/mint/*.glb(テクスチャを1024pxへ縮小済み。
   2026/12/13 容量対策で法線・UVを量子化し、索引を16bit化した)
   入手元: https://mint.gg/free-3d-models/category/food
   クレジット: 3D models by Mint (CC0)
========================================================= */

interface MintMonsterDef {
  url: string;
  height: number;   // 手組みモデルとそろえる目標高さ
  squashX: number;  // 横幅の調整(戦闘画面で横に広がりすぎないように)
  squashZ: number;  // 奥行きの調整(薄い素材は厚く、深い素材は浅く)
  rotY?: number;    // 正面(+z)へ向けるための回転
}

const MINT_MONSTER_DEFS: Record<string, MintMonsterDef> = {
  egg:        { url: 'images/models/mint/egg.glb',        height: 1.2,  squashX: 0.85, squashZ: 1.8 },
  cheesecake: { url: 'images/models/mint/cheesecake.glb', height: 1.35, squashX: 0.78, squashZ: 0.62, rotY: -Math.PI / 2 },
  croissant:  { url: 'images/models/mint/croissant.glb',  height: 1.15, squashX: 0.85, squashZ: 0.9 },
  avocado:    { url: 'images/models/mint/avocado.glb',    height: 1.55, squashX: 1.0,  squashZ: 0.9 },
};

/** 置き換え表: キャラ名 → 素材キー。進化形は同じ素材にオーラを足して差別化する */
const MINT_MONSTER_BY_NAME: Record<string, { build?: string; evolvedBuild?: string; variant?: string }> = {
  '期限切れ卵兵': { build: 'egg' },
  'バースデーケーキ王': { build: 'cheesecake', evolvedBuild: 'cheesecake' },
  'くるくるクロワッサン': { build: 'croissant', evolvedBuild: 'croissant' },
  // 2026/12/17: マスクメロン将軍はアボカド素材姿が名前と合わないため対応付けを外し、
  // 手組みの網目メロンへ戻した(ユーザー指示)。アボカド素材はアボカドの精だけに使う。
  // 2026/12/14 追加: Mint素材4点の新種。variant:'new' で飾りを変えて差別化する
  'ゆでたまごぼうや': { build: 'egg', variant: 'new' },
  'チーズケーキの精': { build: 'cheesecake', variant: 'new' },
  'バタークロワッサンぼうや': { build: 'croissant', variant: 'new' },
  'アボカドの精': { build: 'avocado', variant: 'new' },
};

const mintMonsterAssets: Record<string, { scene: any; loading: boolean; failed: boolean; promise: Promise<boolean> | null }> = {};

/** 素材を読み込む(1体につき1回だけ)。終わるまでは buildMintMonsterModel が null を返す */
function loadMintMonsterAsset(key: string): Promise<boolean> {
  const def = MINT_MONSTER_DEFS[key];
  if (!def) return Promise.resolve(false);
  let slot = mintMonsterAssets[key];
  if (!slot) slot = mintMonsterAssets[key] = { scene: null, loading: false, failed: false, promise: null };
  if (slot.scene) return Promise.resolve(true);
  if (slot.promise) return slot.promise;
  if (slot.failed) return Promise.resolve(false);
  if (typeof THREE === 'undefined' || typeof (THREE as any).GLTFLoader !== 'function') {
    slot.failed = true;
    return Promise.resolve(false);
  }
  slot.loading = true;
  slot.promise = new Promise<boolean>((resolve) => {
    try {
      const loader = new (THREE as any).GLTFLoader();
      loader.load(
        def.url,
        (gltf: any) => {
          // 2026/12/18 修正(GLB読み込み失敗点検): scene の無い壊れた成功応答は
          // 成功扱いにせず、手組み姿のまま続ける。読み込み後の処理に失敗しても、
          // 未処理の例外で固まらず手組み姿で続ける。
          try {
            if (!gltf || !gltf.scene) { slot!.failed = true; slot!.loading = false; resolve(false); return; }
            slot!.scene = gltf.scene;
            slot!.loading = false;
            resolve(true);
          } catch (_e) {
            slot!.scene = null;
            slot!.failed = true; slot!.loading = false;
            resolve(false);
          }
        },
        undefined,
        () => { slot!.failed = true; slot!.loading = false; resolve(false); },
      );
    } catch (_e) {
      slot!.failed = true; slot!.loading = false;
      resolve(false);
    }
  });
  return slot.promise;
}

/** 素材が読み込み済みか(島住民・追従など常駐モデルの作り直し判定用) */
function isMintMonsterAssetReady(key: string): boolean {
  const slot = mintMonsterAssets[key];
  return !!(slot && slot.scene);
}

const MINT_EYE_MAT = () => new THREE.MeshBasicMaterial({ color: 0x241a20 });
const MINT_HIGHLIGHT_MAT = () => new THREE.MeshBasicMaterial({ color: 0xffffff });
const MINT_CHEEK_MAT = () => new THREE.MeshBasicMaterial({ color: 0xff9db4, transparent: true, opacity: 0.85 });
const MINT_MOUTH_MAT = (color: number) => new THREE.MeshBasicMaterial({ color });

/** 黒目+ハイライトの目を1つ作る。まばたき用に userData.mintEye を付ける */
function makeMintEye(r: number): any {
  const eye = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16), MINT_EYE_MAT());
  ball.scale.set(0.82, 1.15, 0.45);
  ball.userData.skipCharacterPolish = true;
  eye.add(ball);
  const hi = new THREE.Mesh(new THREE.SphereGeometry(r * 0.34, 12, 10), MINT_HIGHLIGHT_MAT());
  hi.position.set(r * 0.3, r * 0.42, r * 0.42);
  hi.userData.skipCharacterPolish = true;
  eye.add(hi);
  eye.userData.mintEye = true;
  return eye;
}

/** 笑い口(下半分の弧)を作る */
function makeMintMouth(r: number, color: number): any {
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.22, 10, 24, Math.PI), MINT_MOUTH_MAT(color));
  mouth.rotation.z = Math.PI; // 下半分の弧 = 笑い口
  mouth.userData.skipCharacterPolish = true;
  mouth.userData.mintMouth = true;
  return mouth;
}

/** 小さいω口(∪の弧2つ)。2026/12/19 ユーザー依頼の決意顔 */
function makeMintOmegaMouth(r: number, color: number): any {
  const mouth = new THREE.Group();
  [-1, 1].forEach((side) => {
    const arc = new THREE.Mesh(
      new THREE.TorusGeometry(r, r * 0.34, 8, 16, Math.PI), MINT_MOUTH_MAT(color));
    arc.rotation.z = Math.PI;
    arc.position.x = side * r * 0.95;
    arc.userData.skipCharacterPolish = true;
    arc.userData.mintMouth = true;
    mouth.add(arc);
  });
  mouth.userData.mintMouth = true;
  return mouth;
}

function makeMintCheek(r: number): any {
  const cheek = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), MINT_CHEEK_MAT());
  cheek.scale.set(1.25, 0.7, 0.3);
  cheek.userData.skipCharacterPolish = true;
  return cheek;
}

/**
 * 素材ごとに目・口・頬を付ける。座標は正規化後
 * (高さ=def.height、足元 y=0、正面 +z、中心 x/z=0)のモデル座標。
 * 手足は付けない。
 */
function addMintMonsterFace(g: any, key: string, w: number, h: number, d: number, variant?: string): any[] {
  const eyes: any[] = [];
  const put = (obj: any, x: number, y: number, z: number) => { obj.position.set(x, y, z); g.add(obj); return obj; };
  if (key === 'egg') {
    // ゆで卵2つ並び。半分ごとに顔を付ける(目は白身、黄身に口)
    // 2026/12/16 修正(実機指摘「見た目と違う可能性」): 顔のzが体の表面より
    // 前にあり、横から見ると目・口・頬が体から浮いて見えていた。
    // 卵の上部は細るため、目・頬・口をそれぞれ表面近くへ寄せる。
    [-1, 1].forEach((side) => {
      const cx = side * w * 0.25;
      [-1, 1].forEach((es) => {
        eyes.push(put(makeMintEye(0.062), cx + es * w * 0.085, h * 0.7, d * 0.38));
      });
      put(makeMintMouth(0.075, 0x8a5a1e), cx, h * 0.36, d * 0.54);
      put(makeMintCheek(0.05), cx + side * w * 0.13, h * 0.54, d * 0.42);
    });
    if (variant !== 'new') {
      // 期限切れ卵兵: ゆでたまごぼうやと見分けが付くよう、手組み版にあった
      // 期限切れスタンプとりりしい眉を付ける(手足・盾は付けない)。
      const browMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, flatShading: true });
      [-1, 1].forEach((side) => {
        const cx = side * w * 0.25;
        [-1, 1].forEach((es) => {
          const brow = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.028, 0.028), browMat);
          brow.position.set(cx + es * w * 0.085, h * 0.79, d * 0.34);
          brow.rotation.z = -es * 0.45;
          brow.userData.skipCharacterPolish = true;
          brow.userData.mintProp = 'eggGuardBrow';
          g.add(brow);
        });
      });
      if (typeof addExpiredStamps === 'function') {
        const before = g.children.length;
        addExpiredStamps(g, [[-w * 0.25, h * 0.9, d * 0.26, 0.085]]);
        g.children.slice(before).forEach((o: any) => { o.userData.skipCharacterPolish = true; o.userData.mintProp = 'expiredStamp'; });
      }
    }
  } else if (key === 'cheesecake') {
    // 前面のクリーム面に顔。王冠はバースデーケーキ王の目印
    // 2026/12/17 修正(実機指摘「目が離れていませんかね」): 横に広い前面に対して
    // 目が±0.2w・頬が±0.33wと離れすぎ、頬は体の外へはみ出して浮いて見えた。
    // 目を±0.14w、頬を±0.26wへ寄せる(大きさ・高さ・口は不変)。
    [-1, 1].forEach((side) => {
      eyes.push(put(makeMintEye(0.105), side * w * 0.14, h * 0.58, d * 0.54));
      put(makeMintCheek(0.07), side * w * 0.26, h * 0.42, d * 0.52);
    });
    put(makeMintMouth(0.09, 0x7a3b2e), 0, h * 0.44, d * 0.56);
    if (variant === 'new') {
      // チーズケーキの精: 王冠ではなくいちごを頭にのせる(ケーキ王と差別化)
      const berry = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xe84a5f, roughness: 0.45 }));
      berry.scale.set(1, 1.15, 1);
      berry.position.set(0, h * 1.04, -d * 0.05);
      berry.userData.skipCharacterPolish = true;
      berry.userData.mintProp = 'strawberry';
      g.add(berry);
      return eyes;
    }
    const crown = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.35, metalness: 0.55 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.13, 20, 1, true), gold);
    band.userData.skipCharacterPolish = true;
    crown.add(band);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 8), gold);
      spike.position.set(Math.sin(a) * 0.2, 0.13, Math.cos(a) * 0.2);
      spike.userData.skipCharacterPolish = true;
      crown.add(spike);
    }
    crown.position.set(0, h * 1.02, -d * 0.08);
    crown.rotation.z = 0.1;
    crown.userData.mintProp = 'crown';
    g.add(crown);
  } else if (key === 'croissant') {
    [-1, 1].forEach((side) => {
      eyes.push(put(makeMintEye(0.1), side * w * 0.17, h * 0.6, d * 0.42));
      put(makeMintCheek(0.065), side * w * 0.3, h * 0.44, d * 0.38);
    });
    put(makeMintMouth(0.085, 0x7a4322), 0, h * 0.46, d * 0.47);
  } else if (key === 'avocado') {
    // 種の上に目、目の下・種の上に小さいω口
    // 2026/12/17 修正(全キャラ顔点検): 目が±0.22wと離れて種の端に乗り、
    // 頬が±0.32wで体の輪郭の外へはみ出して浮いて見えた(ケーキ王と同系統)。
    // 目を±0.17w、頬を±0.25wへ寄せる。
    // 2026/12/19 ユーザー依頼: 参考のアボカドのように、種の下側の
    // 笑い口をやめ、目の下に小さいω口を置く(怒り眉は共通仕上げが足す)。
    [-1, 1].forEach((side) => {
      eyes.push(put(makeMintEye(0.09), side * w * 0.17, h * 0.7, d * 0.36));
      put(makeMintCheek(0.06), side * w * 0.25, h * 0.56, d * 0.36);
    });
    put(makeMintOmegaMouth(0.032, 0x3a2a1a), 0, h * 0.575, d * 0.42);
  }
  if (variant === 'new' && key !== 'cheesecake') {
    // 新種の目印: 頭の飾り(ゆでたまご=星、クロワッサン=バター、アボカド=葉っぱ)
    const prop = key === 'egg'
      ? new THREE.Mesh(new THREE.OctahedronGeometry(0.11),
          new THREE.MeshStandardMaterial({ color: 0xffd85a, roughness: 0.3, metalness: 0.4, flatShading: true }))
      : key === 'croissant'
        ? new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.22),
            new THREE.MeshStandardMaterial({ color: 0xffe28a, roughness: 0.5, flatShading: true }))
        : new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8),
            new THREE.MeshStandardMaterial({ color: 0x3f8f3a, roughness: 0.6, flatShading: true }));
    if (key === 'avocado') prop.scale.set(1.4, 0.45, 0.8);
    prop.position.set(0, h * 1.03, 0);
    prop.rotation.z = 0.25;
    prop.userData.skipCharacterPolish = true;
    prop.userData.mintProp = key === 'egg' ? 'star' : key === 'croissant' ? 'butter' : 'leaf';
    g.add(prop);
  }
  return eyes;
}

/**
 * 素材モデルを作る。使えないときは null(= 従来の手組みモデルを使う)。
 * 高さは素材ごとの目標値にそろえ、足元を y=0 に置く。正面は +z(手組みと同じ)。
 */
function buildMintMonsterModel(key: string, variant?: string): any | null {
  const def = MINT_MONSTER_DEFS[key];
  if (!def) return null;
  const slot = mintMonsterAssets[key];
  if (!slot || !slot.scene) {
    loadMintMonsterAsset(key); // 先読み開始。今回は手組みモデルのまま(戦闘中に差し替えない)
    return null;
  }
  const root = slot.scene.clone(true);
  root.traverse((o: any) => {
    // 色の変更(鮮度の色づけなど)が他の個体へ移らないよう、材質は1体ごとに複製する
    if (o && o.isMesh && o.material) {
      o.material = Array.isArray(o.material) ? o.material.map((m: any) => m.clone()) : o.material.clone();
      o.castShadow = true;
      o.receiveShadow = true;
      // 輪郭線(enhanceCharacterModel)は素材の細部を潰すため付けない
      o.userData.skipCharacterPolish = true;
    }
  });
  const inner = new THREE.Group();
  if (def.rotY) root.rotation.y = def.rotY;
  inner.add(root);
  const rawBox = new THREE.Box3().setFromObject(inner);
  const rawHeight = rawBox.max.y - rawBox.min.y;
  const rawWidth = rawBox.max.x - rawBox.min.x;
  const rawDepth = rawBox.max.z - rawBox.min.z;
  let w = 1, h = def.height, d = 1;
  if (Number.isFinite(rawHeight) && rawHeight > 0.1) {
    const s = def.height / rawHeight;
    inner.scale.set(s * def.squashX, s, s * def.squashZ);
    inner.position.y = -rawBox.min.y * s;
    inner.position.x = -(rawBox.min.x + rawBox.max.x) / 2 * s * def.squashX;
    inner.position.z = -(rawBox.min.z + rawBox.max.z) / 2 * s * def.squashZ;
    w = rawWidth * s * def.squashX;
    d = rawDepth * s * def.squashZ;
  }
  const g = new THREE.Group();
  g.add(inner);
  g.userData.isMintMonster = true;
  g.userData.mintMonsterKey = key;
  const eyes = addMintMonsterFace(g, key, w, h, d, variant);
  g.userData.mintEyes = eyes;
  // まばたき・表情の潰れ率を受け取る。true=まばたき(0.12)、数値=その倍率で
  // 目全体(黒目+白ハイライト)を潰す。共通表示(models-common.ts)が呼ぶ。
  g.userData.setBlink = (blink: boolean | number) => {
    const squash = typeof blink === 'number' ? blink : blink ? 0.12 : 1;
    eyes.forEach((eye: any) => { eye.scale.y = squash; });
  };
  // 手足の自動追加(ensureModelArmNodes)を防ぐ。素材に手足は付けない。
  const dummy = () => { const o = new THREE.Object3D(); g.add(o); return o; };
  g.userData.armL = dummy();
  g.userData.armR = dummy();
  g.userData.legL = dummy();
  g.userData.legR = dummy();
  const head = new THREE.Object3D();
  head.position.set(0, h * 0.85, 0);
  g.add(head);
  g.userData.head = head;
  g.userData.headGroup = head;
  return g;
}

/**
 * ENEMY_TYPES の生成関数を素材モデルへ差し替える。
 * 読み込みが間に合わない・失敗したときは元の手組み生成関数へ戻る。
 * 進化形は同じ素材にオーラを足して差別化する。
 */
function installMintMonsterModels(): void {
  const types: any[] = (typeof ENEMY_TYPES !== 'undefined' && Array.isArray(ENEMY_TYPES)) ? ENEMY_TYPES : [];
  types.forEach((t: any) => {
    const swap = t && MINT_MONSTER_BY_NAME[t.name];
    if (!swap) return;
    if (swap.build && typeof t.build === 'function' && !t.build.__mintMonster) {
      const original = t.build;
      const key = swap.build;
      const variant = swap.variant;
      const wrapped = function (this: any, ...args: any[]) {
        const model = buildMintMonsterModel(key, variant);
        if (model) return model;
        const fallback = original.apply(this, args);
        // 2026/12/16 追加: 素材読み込み前の手組み姿で撮ったカード画像を
        // キャッシュに固定しないための目印(party.ts が見る)。
        if (fallback && fallback.userData) fallback.userData.assetFallbackPending = 'mint:' + key;
        return fallback;
      };
      (wrapped as any).__mintMonster = key;
      t.build = wrapped;
    }
    if (swap.evolvedBuild && typeof t.evolvedBuild === 'function' && !t.evolvedBuild.__mintMonster) {
      const original = t.evolvedBuild;
      const key = swap.evolvedBuild;
      const wrapped = function (this: any, ...args: any[]) {
        const model = buildMintMonsterModel(key);
        if (!model) {
          const fallback = original.apply(this, args);
          if (fallback && fallback.userData) fallback.userData.assetFallbackPending = 'mint:' + key;
          return fallback;
        }
        if (typeof addAuraRing === 'function') addAuraRing(model, 0xffd9a0, 0.02, 0.85);
        return model;
      };
      (wrapped as any).__mintMonster = key;
      t.evolvedBuild = wrapped;
    }
  });
}

(window as any).MINT_MONSTER_DEFS = MINT_MONSTER_DEFS;
(window as any).MINT_MONSTER_BY_NAME = MINT_MONSTER_BY_NAME;
(window as any).loadMintMonsterAsset = loadMintMonsterAsset;
(window as any).isMintMonsterAssetReady = isMintMonsterAssetReady;
(window as any).buildMintMonsterModel = buildMintMonsterModel;
(window as any).installMintMonsterModels = installMintMonsterModels;
installMintMonsterModels();
