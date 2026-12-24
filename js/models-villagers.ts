/* ---------------------------------------------------------
   models-villagers.ts — 村人NPCの見た目(2026/11/04 新設)

   これまでは buildVillagerNPC() が「心配顔の老人」を1種類だけ作っていたため、
   村人・おばあさん・子ども・店主がみんな同じ人に見えていた。
   ここでは1つのパラメトリックな組み立て関数に「見た目の設定(VillagerLook)」を渡して、
   人ごとに 体つき / 肌 / 服 / 髪 / 帽子 / ひげ / 持ち物 を変える。

   ・名前つきの村人(村の老人・パン屋のおじいさん等)は、下の VILLAGER_LOOKS の表で個別に決める。
   ・表にない名前(村の住人: ◯◯のおばあさん / ◯◯の子 など)は、名前の言葉(おばあ/子/店主…)から
     体つきを決め、色と小物は名前のハッシュで決める(同じ名前なら必ず同じ見た目になる)。
   ・会話の顔アイコン(story.ts)も同じ buildVillagerNPC({ name }) を使うので、3Dと顔が一致する。
   ・背の高さは config.ts の VILLAGER_HEIGHT_BY_KIND に合わせて自動で正規化する
     (主人公のフィールドサイズ PLAYER_FIELD_SCALE との釣り合いをここで一括管理)。
--------------------------------------------------------- */

type VillagerKind = 'elder' | 'granny' | 'man' | 'woman' | 'child';
type VillagerHat = 'none' | 'hood' | 'headband' | 'baker' | 'kerchief' | 'straw' | 'bun' | 'flower' | 'ribbon';
type VillagerBeard = 'none' | 'white' | 'mustache' | 'stubble';
type VillagerProp = 'none' | 'cane' | 'rod' | 'basket' | 'broom';

interface VillagerLook {
  kind: VillagerKind;
  skin: number;
  robe: number;
  trim: number;
  hair: number | null;       // null=髪なし(つるつる)
  hat: VillagerHat;
  hatColor: number;
  beard: VillagerBeard;
  prop: VillagerProp;
  apron: number | null;      // 前掛けの色(null=なし)
  worried: boolean;          // true=ハの字眉+への字口 / false=おだやかな顔
  soot?: boolean;            // すすで頬が黒い(炭焼き職人)
}

/** 名前つき村人の個別デザイン(書き換えるときはこの表だけを編集すればよい) */
const VILLAGER_LOOKS: Record<string, VillagerLook> = {
  // 元の「心配顔の老人」(頭巾+白ひげ+杖)はこの人に引き継ぐ
  '村の老人':         { kind: 'elder',  skin: 0xd8b088, robe: 0x7a8f6a, trim: 0xe8d29a, hair: 0xe8e8e8, hat: 'hood',     hatColor: 0x7a8f6a, beard: 'white',    prop: 'cane',   apron: null,     worried: true },
  'パン屋のおじいさん': { kind: 'elder',  skin: 0xe8bc94, robe: 0xf4efe4, trim: 0xc98b4a, hair: 0xf2f2f2, hat: 'baker',    hatColor: 0xe6d7b8, beard: 'white',    prop: 'basket', apron: 0xc98b4a, worried: false },
  '先代の修行者':     { kind: 'elder',  skin: 0xc9a07a, robe: 0x33303a, trim: 0xd8c8a0, hair: null,     hat: 'headband', hatColor: 0xd03030, beard: 'white',    prop: 'cane',   apron: null,     worried: false },
  '南国のおばあ':     { kind: 'granny', skin: 0xc99565, robe: 0xe8845a, trim: 0xfff0b0, hair: 0xf0f0f0, hat: 'flower',   hatColor: 0xff6fa0, beard: 'none',     prop: 'basket', apron: null,     worried: false },
  '年老いた漁師':     { kind: 'elder',  skin: 0xb98558, robe: 0x3f6f8f, trim: 0xd8e8f0, hair: 0xe0e0e0, hat: 'straw',    hatColor: 0xe0c070, beard: 'white',    prop: 'rod',    apron: null,     worried: false },
  '港のおかみさん':   { kind: 'woman',  skin: 0xf0c8a0, robe: 0x3a8aa8, trim: 0xe8f4f8, hair: 0x6a3f28, hat: 'kerchief', hatColor: 0xd8505a, beard: 'none',     prop: 'basket', apron: 0xfff6e6, worried: false },
  '炭焼き職人':       { kind: 'man',    skin: 0xc89a78, robe: 0x4a4a52, trim: 0x9a9aa4, hair: 0x2a2428, hat: 'headband', hatColor: 0xf0f0f0, beard: 'stubble',  prop: 'none',   apron: 0x2e2e34, worried: false },
  'わがし屋の女将':   { kind: 'woman',  skin: 0xf0c8a8, robe: 0x6a4a7a, trim: 0xe8c040, hair: 0x5a4a4a, hat: 'bun',      hatColor: 0xe8c040, beard: 'none',     prop: 'basket', apron: 0xfff6f0, worried: false },
};

const VILLAGER_SKIN_TONES = [0xf6d8bc, 0xf0c8a0, 0xe6b98f, 0xd8b088, 0xc99565, 0xb98558];
const VILLAGER_ROBE_COLORS = [0x7a8f6a, 0x5b82ae, 0xc0675a, 0x8a6aa8, 0xd0a040, 0x4f9a8a, 0xc87a9a, 0x8a7a5a];
const VILLAGER_HAIR_COLORS = [0x2a2024, 0x5a3a26, 0x7a4a2a, 0x3b274a, 0x8a6a3a];

function villagerHash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** 名前から見た目の設定を決める。表にある名前はそのまま、無い名前は言葉と名前のハッシュで作る */
function resolveVillagerLook(name?: string): VillagerLook {
  const key = name || '';
  const preset = VILLAGER_LOOKS[key];
  if (preset) return preset;
  // 名前なし(従来の呼び出し)は、元の「村の老人」と同じ見た目にして互換を保つ
  if (!key) return VILLAGER_LOOKS['村の老人']!;

  const h = villagerHash(key);
  const pick = <T>(arr: T[], shift: number): T => arr[((h >>> shift) % arr.length + arr.length) % arr.length]!;
  let kind: VillagerKind = 'man';
  if (/おばあ|おばば|ばあ|おかみ|女将/.test(key)) kind = /おかみ|女将/.test(key) ? 'woman' : 'granny';
  else if (/じいさん|じい|おじい|老人|長老|網元/.test(key)) kind = 'elder';
  else if (/子|こども|キッズ|わらべ/.test(key)) kind = 'child';
  else if (/娘|むすめ|姉|おねえ|女/.test(key)) kind = 'woman';
  else if (/店主|てんしゅ|主人|おやじ/.test(key)) kind = (h & 1) ? 'man' : 'woman';

  const robe = pick(VILLAGER_ROBE_COLORS, 3);
  const old = kind === 'elder' || kind === 'granny';
  const hairColor = old ? 0xeeeeee : pick(VILLAGER_HAIR_COLORS, 7);
  let hat: VillagerHat = 'none';
  if (kind === 'granny') hat = (h & 4) ? 'bun' : 'kerchief';
  else if (kind === 'elder') hat = (h & 4) ? 'hood' : 'straw';
  else if (kind === 'woman') hat = (h & 4) ? 'kerchief' : 'bun';
  else if (kind === 'child') hat = (h & 4) ? 'ribbon' : 'none';
  else hat = (h & 4) ? 'headband' : 'none';
  return {
    kind,
    skin: pick(VILLAGER_SKIN_TONES, 11),
    robe,
    trim: 0xf2e6c0,
    hair: hairColor,
    hat,
    hatColor: pick(VILLAGER_ROBE_COLORS, 15),
    beard: kind === 'elder' ? ((h & 8) ? 'white' : 'mustache') : 'none',
    prop: kind === 'elder' ? 'cane' : (kind === 'granny' || kind === 'woman') ? ((h & 16) ? 'basket' : 'none') : 'none',
    apron: (kind === 'woman' || kind === 'granny') && (h & 32) ? 0xfff6e6 : null,
    worried: kind === 'elder' && (h & 64) !== 0,
  };
}

/** 体つき(モデル内の設計寸法。最後に VILLAGER_HEIGHT_BY_KIND の高さへ正規化する) */
const VILLAGER_DIMS: Record<VillagerKind, { legH: number; torsoH: number; top: number; bot: number; headR: number; lean: number; armLen: number }> = {
  elder:  { legH: 0.42, torsoH: 0.75, top: 0.38, bot: 0.55, headR: 0.34, lean: 0.08, armLen: 0.50 },
  granny: { legH: 0.38, torsoH: 0.68, top: 0.36, bot: 0.56, headR: 0.33, lean: 0.14, armLen: 0.46 },
  man:    { legH: 0.50, torsoH: 0.80, top: 0.36, bot: 0.46, headR: 0.32, lean: 0.00, armLen: 0.54 },
  woman:  { legH: 0.46, torsoH: 0.80, top: 0.30, bot: 0.52, headR: 0.32, lean: 0.00, armLen: 0.50 },
  child:  { legH: 0.30, torsoH: 0.50, top: 0.28, bot: 0.36, headR: 0.40, lean: 0.00, armLen: 0.34 },
};

/* ---------------------------------------------------------
   3Dブロックキャラを使う村人 (2026/11/19 追加)
   主人公に選べなくなった見た目(models-blocky-hero.ts の BLOCKY_SKINS のうち BLOCKY_PLAYER_SKINS 以外)を、
   男性の村人・男性の店主に再利用する。女性・おばあさん・子どもは従来のモデルのまま。
   ・ブロックのモデルがまだ読み込めていない/使えないときは、従来の組み立てに戻る(壊れても今までどおり)
   ・名前なし(従来の呼び出し)は従来の「村の老人」のまま
--------------------------------------------------------- */
// 2026/12/19 修正(名前と見た目の不一致): 名前つき男性村人5人は、余った
// ブロック見た目(緑Tシャツの若者・眼帯の海賊・黒い忍者等)が名前と合って
// いなかったため割り当てを外し、VILLAGER_LOOKS の手組み姿(白髪・コック帽・
// エプロン / 頭巾・白ひげ・杖 / 麦わら・白ひげ・釣り竿 / 道着・鉢巻 /
// 煤・前掛け)で出す。男性店主の割り当てだけ残す。
const VILLAGER_BLOCKY_SKINS: Record<string, string> = {};
/** 店主(男性)に、名前のハッシュで割り当てる見た目: スーツの人 / おまわりさん / 緑シャツの青年 */
const VILLAGER_BLOCKY_KEEPER_SKINS = ['q', 'j', 'f'];
(window as any).VILLAGER_BLOCKY_SKIN_IDS = [...Object.values(VILLAGER_BLOCKY_SKINS), ...VILLAGER_BLOCKY_KEEPER_SKINS];

function villagerBlockySkin(name: string | undefined, look: VillagerLook): string | null {
  if (!name) return null;
  const preset = VILLAGER_BLOCKY_SKINS[name];
  if (preset) return preset;
  if (/店主|てんしゅ|主人|おやじ/.test(name) && look.kind === 'man') {
    return VILLAGER_BLOCKY_KEEPER_SKINS[(villagerHash(name) >>> 3) % VILLAGER_BLOCKY_KEEPER_SKINS.length] ?? null;
  }
  return null;
}

/** ブロックキャラの村人を作る。使えないときは null(従来のモデルを使う) */
function buildBlockyVillager(skin: string, kind: VillagerKind): any | null {
  if (typeof window.buildBlockyHeroModel !== 'function') return null;
  const m = window.buildBlockyHeroModel({ skin });
  if (!m) return null;
  // 村人の高さ(config.ts VILLAGER_HEIGHT_BY_KIND)にそろえる
  const heights: any = (typeof VILLAGER_HEIGHT_BY_KIND !== 'undefined') ? VILLAGER_HEIGHT_BY_KIND : (window.VILLAGER_HEIGHT_BY_KIND ?? {});
  const target: number = heights[kind] ?? 1.0;
  const box = new THREE.Box3().setFromObject(m);
  const h = Math.max(0.1, box.max.y - Math.min(0, box.min.y));
  m.scale.setScalar(target / h);
  m.traverse((o: any) => { if (o.isMesh) o.castShadow = true; });
  m.userData.isBlockyVillager = true;
  if (m.userData.blockyMixer) m.userData.blockyMixer.update(0); // 待機の動きの最初の姿勢にしておく(毎フレームの更新が無い場面用)
  return m;
}


/* ---------------------------------------------------------
   Kenney「Mini Characters」/「Cube Pets」(CC0) の置き換え・配置
   (2026/12/16 追加。ユーザーの「今の機能で置き換え、配置できるところ
   おまかせ」+承認による)
   ・女性・おばあさん・子ども・一般の男性村人を Mini Characters へ置き換える。
     名前つき男性/老人と男性店主は従来どおり Blocky Characters のまま。
   ・島のベンチ脇に Cube Pets の猫・犬を配置する(新機能ではなく飾り)。
   ・素材は無料CC0のみ。使わないクリップと TANGENT 属性を除いて軽量化した
     (形・残したクリップは素材のまま。modified)。
     2026/12/17: 猫だけ鼠色の毛を茶トラ色へ塗り替えた(colormap-cat.png)。
   ・読み込み前/失敗時は従来の手組み村人・手組みペットで表示し、
     素材到着後に常駐表示を作り直す(assetFallbackPending)。
     戦闘中は差し替えない(refreshAssetPendingModels 側の既存ガード)。
--------------------------------------------------------- */
const KENNEY_GLB_URLS: Record<string, string> = {
  'female-a': 'images/models/kenney-mini/character-female-a.glb',
  'female-b': 'images/models/kenney-mini/character-female-b.glb',
  'female-c': 'images/models/kenney-mini/character-female-c.glb',
  'female-d': 'images/models/kenney-mini/character-female-d.glb',
  'male-a': 'images/models/kenney-mini/character-male-a.glb',
  'male-b': 'images/models/kenney-mini/character-male-b.glb',
  'cat': 'images/models/kenney-cube-pets/animal-cat.glb',
  'dog': 'images/models/kenney-cube-pets/animal-dog.glb',
};
const kenneyGlbAssets: Record<string, { scene: any; clips: any[]; loading: boolean; failed: boolean }> = {};

function loadKenneyGlbAsset(key: string): void {
  const url = KENNEY_GLB_URLS[key];
  if (!url) return;
  let slot = kenneyGlbAssets[key];
  if (!slot) slot = kenneyGlbAssets[key] = { scene: null, clips: [], loading: false, failed: false };
  if (slot.scene || slot.loading || slot.failed) return;
  if (typeof THREE === 'undefined' || typeof (THREE as any).GLTFLoader !== 'function') { slot.failed = true; return; }
  slot.loading = true;
  try {
    new (THREE as any).GLTFLoader().load(url,
      (gltf: any) => {
        // 2026/12/18 修正(GLB読み込み失敗点検): scene の無い壊れた成功応答は
        // 失敗扱いにして手組み姿で続け、読み込みを繰り返さない。
        // 読み込み後の処理に失敗しても、未処理の例外で固まらず手組み姿で続ける。
        try {
          if (!gltf || !gltf.scene) { slot!.failed = true; slot!.loading = false; return; }
          slot!.scene = gltf.scene; slot!.clips = gltf.animations || []; slot!.loading = false;
        } catch (_e) {
          slot!.scene = null; slot!.clips = [];
          slot!.failed = true; slot!.loading = false;
          return;
        }
        // 差し替え側の例外で読み込み完了処理自体を落とさない(手組み姿のまま続く)。
        // 素材自体は届いているので捨てず、表示の作り直しは次の機会に任せる。
        try { refreshKenneyIslandPets(); } catch (_e) { /* noop */ }
        // 会話中など島/村人更新が止まっている間でも、到着時点で常駐表示を
        // 素材姿へそろえる(戦闘中は refresh 側のガードで差し替えない)。
        try {
          if (typeof (window as any).refreshAssetPendingModels === 'function') {
            (window as any).refreshAssetPendingModels();
          }
        } catch (_e) { /* noop */ }
      },
      undefined,
      () => { slot!.failed = true; slot!.loading = false; });
  } catch (_e) { slot.failed = true; slot.loading = false; }
}
function isKenneyMiniAssetReady(key: string): boolean {
  const slot = kenneyGlbAssets[key];
  return !!(slot && slot.scene);
}

/** 骨つきモデルを骨ごと複製する(models-food-monsters.ts と同じ方式) */
function cloneKenneyGlbScene(scene: any): any {
  const clone = scene.clone(true);
  const srcBones: any[] = []; const dstBones: any[] = [];
  scene.traverse((o: any) => { if (o && o.isBone) srcBones.push(o); });
  clone.traverse((o: any) => { if (o && o.isBone) dstBones.push(o); });
  const boneMap = new Map<any, any>();
  srcBones.forEach((bone: any, i: number) => { if (dstBones[i]) boneMap.set(bone, dstBones[i]); });
  clone.traverse((o: any) => {
    if (o && o.isSkinnedMesh && o.skeleton) {
      const bones = o.skeleton.bones.map((b: any) => boneMap.get(b) || b);
      o.bind(new THREE.Skeleton(bones, o.skeleton.boneInverses), o.matrixWorld);
    }
    if (o && o.isMesh && o.material) {
      o.material = Array.isArray(o.material) ? o.material.map((m: any) => m.clone()) : o.material.clone();
      o.castShadow = true;
      o.receiveShadow = true;
      o.userData.skipCharacterPolish = true; // 輪郭線の骨なし複製で塊になるため付けない
    }
  });
  return clone;
}

/** 素材モデルを作る。未読み込み/失敗時は null(呼び出し側が手組みを使う) */
function buildKenneyGlbModel(key: string, targetHeight: number, clipName: string): any | null {
  const slot = kenneyGlbAssets[key];
  if (!slot || !slot.scene) { loadKenneyGlbAsset(key); return null; }
  const root = cloneKenneyGlbScene(slot.scene);
  const box = new THREE.Box3().setFromObject(root);
  const rawH = box.max.y - box.min.y;
  if (Number.isFinite(rawH) && rawH > 0.05) {
    const s = targetHeight / rawH;
    root.scale.multiplyScalar(s);
    root.position.y = -box.min.y * s;
    root.position.x = -(box.min.x + box.max.x) / 2 * s;
    root.position.z = -(box.min.z + box.max.z) / 2 * s;
  }
  const g = new THREE.Group();
  g.add(root);
  const mixer = new THREE.AnimationMixer(root);
  const actions: Record<string, any> = {};
  slot.clips.forEach((clip: any) => { actions[clip.name] = mixer.clipAction(clip); });
  g.userData.kenneyMixer = mixer;
  g.userData.kenneyActions = actions;
  g.userData.kenneyKey = key;
  const action = actions[clipName] || actions['idle'];
  if (action) { action.setLoop(THREE.LoopRepeat, Infinity); action.play(); g.userData.kenneyCurrent = action; }
  mixer.update(0); // 待機の最初の姿勢にしておく(毎フレーム更新が無い場面用)
  // 2026/12/24: female-a だけ待機姿勢で足元が約6.7%沈む(bind箱で正規化するため)。
  // 他5体は沈まないので、この素材だけ持ち上げる。
  if (key === 'female-a') root.position.y += targetHeight * 0.067;
  return g;
}

/** Mini Characters / Cube Pets のミキサーを進める(村人待機・島更新から呼ぶ) */
function updateKenneyGlbMixer(model: any, elapsedMs: number): void {
  const ud = model && model.userData;
  if (!ud || !ud.kenneyMixer) return;
  const last = (typeof ud.kenneyLastMs === 'number') ? ud.kenneyLastMs : elapsedMs;
  ud.kenneyLastMs = elapsedMs;
  const dt = Math.min(0.1, Math.max(0, (elapsedMs - last) / 1000));
  if (dt > 0) ud.kenneyMixer.update(dt);
}

// 2026/12/19 修正(名前と見た目の不一致): わがし屋の女将は Mini Characters
// の子供姿が女将の年齢感と合わないため割り当てを外し、髪を結い上げた
// 着物+エプロンの手組み姿で出す。
const VILLAGER_MINI_NAMED: Record<string, string> = {
  '南国のおばあ': 'female-d',
  '港のおかみさん': 'female-b',
};
/** Mini Characters を使う村人の見た目キー。使わない村人は null */
function villagerMiniKey(name: string | undefined, look: VillagerLook): string | null {
  if (!name) return null;
  const named = VILLAGER_MINI_NAMED[name];
  if (named) return named;
  const h = villagerHash(name);
  if (look.kind === 'woman' || look.kind === 'granny' || look.kind === 'child') {
    return ['female-a', 'female-b', 'female-c', 'female-d'][(h >>> 5) % 4] ?? null;
  }
  if (look.kind === 'man') return ((h >>> 5) % 2) ? 'male-a' : 'male-b';
  return null; // 老人は従来どおり(白ひげ・頭巾の手組み / 名前つきは Blocky)
}
function buildMiniVillager(key: string, kind: VillagerKind, name: string): any | null {
  const heights: any = (typeof VILLAGER_HEIGHT_BY_KIND !== 'undefined') ? VILLAGER_HEIGHT_BY_KIND : (window.VILLAGER_HEIGHT_BY_KIND ?? {});
  const m = buildKenneyGlbModel(key, heights[kind] ?? 1.0, 'idle');
  if (!m) return null;
  m.userData.isKenneyMiniVillager = true;
  m.userData.villagerKind = kind;
  m.userData.villagerName = name;
  return m;
}

/* 島の Cube Pets(猫=釣り桟橋の付け根で食べる動き / 犬=ベンチ脇で踊る動き)。
   2026/12/17 変更(ユーザー依頼「猫を別のところで」): 猫は魚のおこぼれを待つ
   釣り桟橋の付け根脇へ移した。桟橋レーン(幅±0.9)の外側で、通路はふさがない。
   素材到着前は手組みの簡易ペットを置き、到着後に中身だけ替える。
   読み込み失敗時は手組みのまま(壊れても今までどおり)。 */
const kenneyIslandPets: { holder: any; key: string; height: number; clip: string }[] = [];
function buildKenneyPetFallback(key: string): any {
  const g = new THREE.Group();
  const bodyColor = key === 'cat' ? 0xe8a860 : 0xb08968;
  const mat = new THREE.MeshStandardMaterial({ color: bodyColor, flatShading: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.44), mat);
  body.position.y = 0.24; body.castShadow = true; g.add(body);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 0.3), mat);
  head.position.set(0, 0.48, 0.3); head.castShadow = true; g.add(head);
  [-0.09, 0.09].forEach((x) => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.12, 4), mat);
    ear.position.set(x, 0.68, 0.3); g.add(ear);
  });
  return g;
}
function refreshKenneyIslandPets(): void {
  kenneyIslandPets.forEach((pet) => {
    if (pet.holder.userData.kenneyKey) return; // 既に素材姿
    const fresh = buildKenneyGlbModel(pet.key, pet.height, pet.clip);
    if (!fresh) return;
    pet.holder.children.slice().forEach((c: any) => pet.holder.remove(c));
    pet.holder.add(fresh);
    pet.holder.userData.kenneyKey = pet.key;
    pet.holder.userData.kenneyMixer = fresh.userData.kenneyMixer;
    pet.holder.userData.kenneyActions = fresh.userData.kenneyActions;
    pet.holder.userData.kenneyCurrent = fresh.userData.kenneyCurrent;
    delete pet.holder.userData.kenneyLastMs;
  });
}
function placeKenneyIslandPets(scene: any): void {
  if (!scene || kenneyIslandPets.length) return;
  const spots: { key: string; spot: string; x: number; y: number; z: number; rotY: number; height: number; clip: string }[] = [
    // 猫: 釣り桟橋の付け根(-9.5, 8.5)の脇。レーン中心線から約1.35離し、
    // 桟橋の先(水面)のほうを向いて魚のおこぼれを待つ姿にする。
    { key: 'cat', spot: 'fishing-dock', x: -8.6, y: 0.03, z: 9.55, rotY: -1.1, height: 0.46, clip: 'eat' },
    { key: 'dog', spot: 'bench', x: 1.6, y: 0, z: 5.1, rotY: 0.45, height: 0.52, clip: 'dance' },
  ];
  spots.forEach((spot) => {
    const holder = new THREE.Group();
    holder.position.set(spot.x, spot.y, spot.z);
    holder.rotation.y = spot.rotY;
    holder.add(buildKenneyPetFallback(spot.key));
    holder.userData.isKenneyCubePet = true;
    holder.userData.kenneyPetKey = spot.key;
    holder.userData.kenneyPetSpot = spot.spot;
    scene.add(holder);
    kenneyIslandPets.push({ holder, key: spot.key, height: spot.height, clip: spot.clip });
    loadKenneyGlbAsset(spot.key);
  });
  refreshKenneyIslandPets();
}
function updateKenneyIslandPets(elapsedMs: number): void {
  kenneyIslandPets.forEach((pet) => updateKenneyGlbMixer(pet.holder, elapsedMs));
}
(window as any).isKenneyMiniAssetReady = isKenneyMiniAssetReady;
(window as any).updateKenneyGlbMixer = updateKenneyGlbMixer;
(window as any).placeKenneyIslandPets = placeKenneyIslandPets;
(window as any).updateKenneyIslandPets = updateKenneyIslandPets;
(window as any).KENNEY_GLB_URLS = KENNEY_GLB_URLS;

/**
 * 村人NPCを作る。
 * @param opts.name 話し手の名前(表にあれば個別デザイン。無ければ言葉とハッシュで決まる)。省略時は従来の「村の老人」
 */
function buildVillagerNPC(opts?: { name?: string }) {
  const look = resolveVillagerLook(opts && opts.name);
  const blockySkin = villagerBlockySkin(opts && opts.name, look);
  if (blockySkin) {
    const blockyNpc = buildBlockyVillager(blockySkin, look.kind);
    if (blockyNpc) return blockyNpc;
  }
  // 2026/12/16 追加: 女性・おばあさん・子ども・一般の男性は
  // Kenney「Mini Characters」(CC0)へ置き換える。未読み込み時は
  // 従来の手組み姿で出し、素材到着後に常駐表示を作り直す。
  const miniKey = blockySkin ? null : villagerMiniKey(opts && opts.name, look);
  if (miniKey) {
    const miniNpc = buildMiniVillager(miniKey, look.kind, (opts && opts.name) || '');
    if (miniNpc) return miniNpc;
  }
  const d = VILLAGER_DIMS[look.kind];
  const mat = (color: number) => new THREE.MeshStandardMaterial({ color, flatShading: true });
  const skin = mat(look.skin), robe = mat(look.robe), trim = mat(look.trim);
  const legMat = mat(look.kind === 'man' || look.kind === 'child' ? 0x5a4a3a : look.robe);

  const g = new THREE.Group();
  const body = new THREE.Group(); // この中に体を作り、最後に高さをそろえるため縮尺を掛ける
  g.add(body);
  const add = (m: any) => { body.add(m); return m; };
  const shadowed = (m: any) => { m.castShadow = true; return m; };

  // 脚
  const legL = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, d.legH, 8), legMat));
  legL.position.set(-0.15, d.legH / 2, 0); add(legL);
  const legR = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, d.legH, 8), legMat));
  legR.position.set(0.15, d.legH / 2, 0); add(legR);

  // 胴(裾広がりの衣)
  const torsoY = d.legH + d.torsoH / 2;
  const torso = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(d.top, d.bot, d.torsoH, 10), robe));
  torso.position.y = torsoY; torso.rotation.x = d.lean; add(torso);
  const midR = (d.top + d.bot) / 2;
  // 2026/12/20: 首の輪に見える帯は除去

  // 前掛け
  if (look.apron != null) {
    // 2026/12/03 修正(R3-2): 胴は裾広がりの円すい(上が細い)なので、まっすぐな前掛けは
    // 下半分が胴に埋まっていた(前面が胴の表面より内側)。円すいの傾きに合わせて
    // 前掛けも傾け、胴の表面の少し外側に置く(上下どちらも約0.01だけ浮く)。
    const apronY = d.legH + d.torsoH * 0.42;
    const torsoRAt = (y: number) => d.bot + (d.top - d.bot) * ((y - d.legH) / d.torsoH);
    const ap = new THREE.Mesh(new THREE.BoxGeometry(midR * 1.05, d.torsoH * 0.62, 0.05), mat(look.apron));
    // 前面(中心+厚み半分0.025)が胴の表面より0.012だけ外に出る位置。中心 = 表面 - 0.025 + 0.012。
    ap.position.set(0, apronY, torsoRAt(apronY) - 0.025 + 0.012);
    ap.rotation.x = d.lean - Math.atan2(d.bot - d.top, d.torsoH); add(ap);
  }

  // 腕
  const armY = d.legH + d.torsoH * 0.5;
  [-1, 1].forEach(s => {
    const arm = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, d.armLen, 8), skin));
    arm.position.set(s * (midR - 0.02), armY, 0.05); arm.rotation.z = -s * 0.35; add(arm);
  });

  // 頭と顔
  const hr = d.headR, headY = d.legH + d.torsoH + hr * 0.7, fs = hr / 0.34;
  const head = shadowed(new THREE.Mesh(new THREE.SphereGeometry(hr, 14, 12), skin));
  head.position.y = headY; add(head);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const eyeR = look.kind === 'child' ? 0.05 * fs : 0.035 * fs;
  [-0.12, 0.12].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 8, 8), eyeMat);
    eye.position.set(ex * fs, headY + 0.02 * fs, hr * 0.91); add(eye);
  });
  // 眉(心配顔はハの字、それ以外は平ら)
  // 2026/12/03 修正(R3-2): z=hr*0.82 だと子どもの眉が頭の球に埋まっていた(前面が表面より内側)。
  // hr*0.86 に出して、どの体つきでも表面から約0.014だけ出るようにする。
  const browMat = new THREE.MeshStandardMaterial({ color: look.hair != null && (look.kind === 'elder' || look.kind === 'granny') ? 0xd8d8d8 : (look.hair ?? 0x8a8a8a) });
  [-0.13, 0.13].forEach((ex, i) => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.14 * fs, 0.03 * fs, 0.04), browMat);
    brow.position.set(ex * fs, headY + 0.10 * fs, hr * 0.86);
    brow.rotation.z = look.worried ? (i === 0 ? -0.3 : 0.3) : (i === 0 ? -0.05 : 0.05);
    add(brow);
  });
  // 口(心配=への字 / ほか=にっこり)
  // 2026/12/03 修正(R3-2): z=hr*0.88 だとトーラスの管の前面が頭の球の表面より内側で、
  // 口がほぼ全部埋まっていた(心配顔は下の弧の先だけ、笑顔は全部見えない)。hr*0.98 に出す。
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.05 * fs, 0.012, 6, 10, Math.PI), new THREE.MeshBasicMaterial({ color: 0x8a5a4a }));
  mouth.position.set(0, headY - (look.worried ? 0.09 : 0.06) * fs, hr * 0.98);
  if (!look.worried) mouth.rotation.z = Math.PI;
  add(mouth);
  if (look.kind === 'child' || look.kind === 'woman' || look.kind === 'granny') {
    const blush = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.55 });
    [-0.2, 0.2].forEach(bx => {
      const b = new THREE.Mesh(new THREE.CircleGeometry(0.05 * fs, 10), blush);
      b.position.set(bx * fs, headY - 0.04 * fs, hr * 0.9); add(b);
    });
  }
  if (look.soot) {
    const sootMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a, transparent: true, opacity: 0.5 });
    [-0.17, 0.17].forEach(bx => {
      const b = new THREE.Mesh(new THREE.CircleGeometry(0.07 * fs, 10), sootMat);
      b.position.set(bx * fs, headY - 0.05 * fs, hr * 0.91); add(b);
    });
  }

  // 髪(後ろ寄りに少しずらした半球。顔は隠さない)
  if (look.hair != null && look.hat !== 'hood') {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(hr * 1.06, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(look.hair));
    hair.position.set(0, headY + 0.03, -0.04); hair.rotation.x = -0.25; add(hair);
  }

  // ひげ
  if (look.beard === 'white' || look.beard === 'stubble') {
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.16 * fs, 0.28 * fs, 8), mat(look.beard === 'white' ? 0xf0f0f0 : 0x5a4a40));
    beard.position.set(0, headY - 0.2 * fs, hr * 0.59); beard.rotation.x = 0.3;
    if (look.beard === 'stubble') beard.scale.set(0.8, 0.45, 0.6);
    add(beard);
  } else if (look.beard === 'mustache') {
    [-1, 1].forEach(s => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.13 * fs, 0.04 * fs, 0.05), mat(0xf0f0f0));
      m.position.set(s * 0.07 * fs, headY - 0.045 * fs, hr * 0.93); m.rotation.z = s * -0.25; add(m);
    });
  }

  // 帽子・かぶりもの
  const hatMat = mat(look.hatColor);
  const topY = headY + hr;
  if (look.hat === 'hood') {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(hr * 1.09, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), hatMat);
    hood.position.y = headY + 0.06; add(hood);
  } else if (look.hat === 'headband') {
    const hb = new THREE.Mesh(new THREE.TorusGeometry(hr * 0.98, 0.04, 6, 18), hatMat);
    hb.position.y = headY + 0.13 * fs; hb.rotation.x = Math.PI / 2; add(hb);
    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.06), hatMat);
    knot.position.set(0.08, headY + 0.13 * fs, -hr * 0.98); add(knot);
  } else if (look.hat === 'baker') {
    const brimBand = new THREE.Mesh(new THREE.CylinderGeometry(hr * 0.78, hr * 0.8, 0.08, 12), hatMat);
    brimBand.position.y = topY - 0.02; add(brimBand);
    const puff = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.78, 12, 10), hatMat);
    puff.position.y = topY + 0.16; puff.scale.set(1, 0.85, 1); add(puff);
  } else if (look.hat === 'kerchief') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(hr * 1.08, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), hatMat);
    cap.position.set(0, headY + 0.04, -0.02); cap.rotation.x = -0.15; add(cap);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), hatMat);
    knot.position.set(0, headY + 0.05, -hr * 1.05); add(knot);
  } else if (look.hat === 'straw') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(hr * 1.7, hr * 1.7, 0.04, 16), hatMat);
    brim.position.y = topY - 0.04; add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(hr * 0.75, hr * 0.85, 0.2, 12), hatMat);
    crown.position.y = topY + 0.07; add(crown);
    const ribbonBand = new THREE.Mesh(new THREE.CylinderGeometry(hr * 0.86, hr * 0.86, 0.05, 12), mat(0xb03030));
    ribbonBand.position.y = topY - 0.01; add(ribbonBand);
  } else if (look.hat === 'bun') {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.42, 10, 8), look.hair != null ? mat(look.hair) : hatMat);
    bun.position.set(0, topY - 0.02, -hr * 0.45); add(bun);
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), hatMat);
    pin.position.set(hr * 0.35, topY - 0.03, -hr * 0.4); add(pin);
  } else if (look.hat === 'flower') {
    // 髪の横に南国の花
    // 2026/12/03 修正(R3-2): 花びらの z=hr*0.35 だと一番下の花びらが頭の球に埋まっていた
    // (頭の横は球が張り出しているため)。hr*0.52 に出して、3枚とも表面から出るようにする。
    // 中心の金色も同じだけ前に出す(花びらの上に乗る位置は変わらない)。
    ([[0.0, 0.0], [0.09, -0.07], [-0.02, -0.11]] as [number, number][]).forEach(([ox, oy]) => {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), hatMat);
      f.position.set(hr * 0.78 + ox, headY + hr * 0.45 + oy, hr * 0.52); add(f);
    });
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), mat(0xffe060));
    center.position.set(hr * 0.78, headY + hr * 0.45, hr * 0.52 + 0.06); add(center);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.4, 10, 8), mat(look.hair ?? 0xf0f0f0));
    bun.position.set(0, topY - 0.03, -hr * 0.5); add(bun);
  } else if (look.hat === 'ribbon') {
    [-1, 1].forEach(s => {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.18, 6), hatMat);
      wing.position.set(s * 0.1, topY + 0.02, 0.02); wing.rotation.z = s * -Math.PI / 2; add(wing);
    });
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), hatMat);
    knot.position.set(0, topY + 0.02, 0.02); add(knot);
  }

  // ---- ここまでで「持ち物を除く体」が完成。高さを目標にそろえる ----
  const heights: any = (typeof VILLAGER_HEIGHT_BY_KIND !== 'undefined') ? VILLAGER_HEIGHT_BY_KIND : (window.VILLAGER_HEIGHT_BY_KIND ?? {});
  const targetH: number = heights[look.kind] ?? 1.0;
  const box = new THREE.Box3().setFromObject(body);
  const rawH = Math.max(0.1, box.max.y - Math.min(0, box.min.y));
  const k = targetH / rawH;

  // 持ち物(体の高さの計算には含めない。縮尺は体と同じ k を掛ける)
  if (look.prop === 'cane') {
    const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6), mat(0x6a4a2a));
    cane.position.set(midR + 0.02, 0.45, 0.12); // 手に密着 add(cane);
  } else if (look.prop === 'rod') {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.025, 1.5, 6), mat(0x6a4a2a));
    rod.position.set(midR + 0.15, armY + 0.4, 0.28); // 手に密着 rod.rotation.set(0.9, 0, -0.35); add(rod);
  } else if (look.prop === 'basket') {
    const bk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.2, 10), mat(0xb08040));
    bk.position.set(-midR - 0.03, armY - 0.2, 0.22); // 手に密着 add(bk);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 6, 12, Math.PI), mat(0x8a6030));
    handle.position.set(-midR - 0.03, armY - 0.1, 0.22); add(handle);
  } else if (look.prop === 'broom') {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 6), mat(0x6a4a2a));
    stick.position.set(midR + 0.1, 0.55, 0.2); add(stick);
    const bristle = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 8), mat(0xc8a050));
    bristle.position.set(midR + 0.1, 0.1, 0.2); bristle.rotation.x = Math.PI; add(bristle);
  }

  body.scale.set(k, k, k);

  g.userData.legL = legL;
  g.userData.legR = legR;
  g.userData.villagerKind = look.kind;
  g.userData.villagerName = (opts && opts.name) || '';
  // ブロック素材を使うはずの村人/店主が読み込み前で手組み姿になったら、
  // 素材到着後に作り直せるよう目印を付ける(顔アイコンも固定しない)
  if (blockySkin) g.userData.assetFallbackPending = 'blocky';
  else if (miniKey) g.userData.assetFallbackPending = 'kenney-mini:' + miniKey;
  return g;
}
window.buildVillagerNPC = buildVillagerNPC;
window.resolveVillagerLook = resolveVillagerLook;
window.VILLAGER_LOOKS = VILLAGER_LOOKS;
