/* 島で暮らす仲間と料理システム (2026/10/22) */
interface IslandLifeResident { fighter: Fighter; model: any; home: { x: number; z: number }; target: { x: number; z: number }; wait: number; phase: number; walkPhase: number; walkAmp: number; baseScale: number; }
interface IslandMeal { name: string; description: string; atkMult: number; poisonResist: number; critBonus: number; uses: number; nutrient?: Nutrient; fishName?: string; comboIngredient?: string; }

const islandResidents: IslandLifeResident[] = [];
// 2026/12/16 追加(モーション点検ループ44): パーティから外れた住民は
// 出現包絡(0.35秒で育つ)の逆向きで縮んでから破棄する。以前は同期の
// 瞬間に等倍のまま二値で消えていた(入りだけ包絡があり非対称だった)。
// 判定・帰属位置・歩行速度は不変で、見た目の縮小だけを足す。
const islandLeavingResidents: { fighter: Fighter; model: any; sx: number; sy: number; sz: number; t: number }[] = [];
let cookedMeals: IslandMeal[] = [];
let activeIslandMeal: IslandMeal | null = null;
// 2026/12/13 追加: 出発前のごはんで「食べない」を選んだ状態。セーブに残す
let mealSkipNext = false;
// 2026/12/13 追加(ユーザー指示): おべんとうは合計99食まで。一気に30個まで作れる
const MEAL_STOCK_CAP = 99;
const MEAL_BULK_MAX = 30;
function getMealStockTotal(): number { return cookedMeals.reduce((sum, m) => sum + Math.max(0, m.uses || 0), 0); }
function getMealStockRoom(): number { return Math.max(0, MEAL_STOCK_CAP - getMealStockTotal()); }
// 2026/11/18 作り直し: 料理はそれぞれ「栄養」を1つ持つ。出発時におべんとうを食べると、その栄養が胃袋に入り、
// 戦闘の総攻撃(連携攻撃)で消費できる。5種類の栄養(炎・水・自然・闇・光)に1つずつ対応している。
const MEAL_RECIPES: IslandMeal[] = [
  { name: 'ぽかぽかおべんとう', description: 'こうげきりょくが20%アップ', atkMult: 1.2, poisonResist: 0, critBonus: 0, uses: 1, nutrient: 'protein' },
  { name: 'やさいスープ', description: '食中毒に強くなる', atkMult: 1, poisonResist: 0.5, critBonus: 0, uses: 1, nutrient: 'vitamin' },
  { name: 'キラキラおにぎり', description: '会心率が7%アップ', atkMult: 1, poisonResist: 0, critBonus: 0.07, uses: 1, nutrient: 'carb' },
  { name: 'バターさかなソテー', description: 'こうげきりょく10%・会心率3%アップ', atkMult: 1.1, poisonResist: 0, critBonus: 0.03, uses: 1, nutrient: 'fat' },
  { name: 'うみのミネラルしる', description: '食中毒に少し強く、こうげきりょく5%アップ', atkMult: 1.05, poisonResist: 0.3, critBonus: 0, uses: 1, nutrient: 'mineral' },
  { name: 'きなこだんご', description: 'こうげきりょく5%・会心率3%アップ', atkMult: 1.05, poisonResist: 0, critBonus: 0.03, uses: 1, nutrient: 'carb' },
];

/** 料理の画像 (2026/12/04 追加)。料理名→画像ファイル名 (images/dishes/ 配下)。
 * プレイヤーが作る/受け取る料理ぜんぶに1枚ずつ用意する (基本レシピ6・組み合わせ4・限定メニュー3)。
 * 対応が無い料理や読み込みに失敗した場合は、画像なしの従来表示にフォールバックする。
 * 画像はプリキャッシュせず、料理の画面を開いたときに必要な分だけ読み込む。 */
const DISH_IMAGE_FILES: Record<string, string> = {
  'ぽかぽかおべんとう': 'pokapoka-bento.webp',
  'やさいスープ': 'yasai-soup.webp',
  'キラキラおにぎり': 'kirakira-onigiri.webp',
  'バターさかなソテー': 'butter-sakana-saute.webp',
  'うみのミネラルしる': 'umi-mineral-shiru.webp',
  'きなこだんご': 'kinako-dango.webp',
  'やさいたっぷりスープ': 'yasai-tappuri-soup.webp',
  'ハーブソテー': 'herb-saute.webp',
  '木の実の炊きこみ': 'kinomi-takikomi.webp',
  '星くずメロンの冷製スープ': 'hoshikuzu-melon-soup.webp',
  'まつりフルコース': 'matsuri-full-course.webp',
  'おまつりやきとり': 'omatsuri-yakitori.webp',
  'まつりのかき氷': 'matsuri-kakigori.webp',
};
/** 料理名から画像パスを引く。対応が無ければ '' (画像なし) */
function getDishImagePath(mealName: string): string {
  const file = DISH_IMAGE_FILES[mealName];
  return file ? `images/dishes/${file}` : '';
}
/** 料理の画像タグ。読み込みに失敗したら自分を消して従来表示に戻す */
function dishImageHtml(mealName: string, className: string): string {
  const path = getDishImagePath(mealName);
  if (!path) return '';
  return `<img class="${className}" src="${path}" alt="${escapeMealText(mealName)}" loading="lazy" onerror="this.remove()">`;
}

/**
 * レシピ集め (2026/12/03 追加・釣り大会)。レシピは最初から全部あるのではなく、集める形。
 * ・ぽかぽかおべんとう … はじめから おぼえている(スタートレシピ)
 * ・やさいスープ … やさいを はじめて手に入れる(どうぐやの購入・付与のどちらでも解放。grantFieldHarvest 経由)
 * ・うみのミネラルしる … タイかヒラメを はじめて釣る
 * ・バターさかなソテー … ブリかマグロ(レア魚)を はじめて釣る
 * ・キラキラおにぎり … 60cm以上の大物を はじめて釣る
 * ・きなこだんご … タケオに話しかけると教わる (2026/12/08: きなこNPC撤去で付け替え)
 * 解放されていないレシピでも、できあがりのおべんとう(限定メニューなど)は
 * そのまま持てる・食べられる(「拾っても大丈夫」)。組み合わせ料理はレシピではなく、
 * いつでも作れる(材料さえあれば)。
 */
interface RecipeUnlockDef { name: string; hint: string; }
const RECIPE_UNLOCKS: RecipeUnlockDef[] = [
  { name: 'ぽかぽかおべんとう', hint: 'はじめから おぼえているよ' },
  { name: 'やさいスープ', hint: 'やさいを はじめて手に入れると おぼえるよ（どうぐやで買えるよ）' },
  { name: 'うみのミネラルしる', hint: 'タイかヒラメを はじめて釣ると おぼえるよ' },
  { name: 'バターさかなソテー', hint: 'ブリかマグロを はじめて釣ると おぼえるよ' },
  { name: 'キラキラおにぎり', hint: '60cm以上の大物を釣ると おぼえるよ' },
  { name: 'きなこだんご', hint: 'タケオに 話しかけると 教えてもらえるよ' },
];
let unlockedRecipes: string[] = ['ぽかぽかおべんとう'];
function isRecipeUnlocked(recipeName: string): boolean {
  return unlockedRecipes.includes(recipeName);
}
function getRecipeUnlockHint(recipeName: string): string {
  const def = RECIPE_UNLOCKS.find(r => r.name === recipeName);
  return def ? def.hint : '';
}
/** レシピをおぼえる。すでに覚えていれば何もしない。成功したらトーストを出す */
function unlockRecipe(recipeName: string, reason?: string): boolean {
  if (!MEAL_RECIPES.some(r => r.name === recipeName)) return false;
  if (unlockedRecipes.includes(recipeName)) return false;
  unlockedRecipes.push(recipeName);
  if (typeof showToast === 'function') {
    showToast(`レシピを おぼえた！「${recipeName}」${reason ? `（${reason}）` : ''} 料理の画面で作れるよ`, { duration: 4200 });
  }
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}
/** 魚を釣ったときのレシピ解放フック(島・迷路・海の釣りから呼ぶ) */
function onFishCaughtForRecipes(fishName: string, sizeCm?: number): void {
  if (fishName === 'タイ' || fishName === 'ヒラメ') unlockRecipe('うみのミネラルしる', 'タイ・ヒラメを釣った');
  if (fishName === 'ブリ' || fishName === 'マグロ') unlockRecipe('バターさかなソテー', 'レアな魚を釣った');
  // 2026/12/07 付け替え(釣り大会撤廃): 旧「大会でトロフィー」→「60cm以上の大物を釣る」
  if (typeof sizeCm === 'number' && sizeCm >= 60) unlockRecipe('キラキラおにぎり', '大物を釣った');
}
(window as any).unlockRecipe = unlockRecipe;
(window as any).isRecipeUnlocked = isRecipeUnlocked;
(window as any).getDishImagePath = getDishImagePath;
(window as any).dishImageHtml = dishImageHtml;
(window as any).onFishCaughtForRecipes = onFishCaughtForRecipes;
let cookingTab: 'make' | 'bento' = 'make';
let cookingAnimationActive = false; // 料理演出中はタブ切替・閉じるを止める(タイマーが後から発火していた)
function getMealNutrientText(meal: IslandMeal): string {
  if (!meal.nutrient) return '';
  const nName = (typeof NUTRIENT_NAMES !== 'undefined' && NUTRIENT_NAMES[meal.nutrient]) || meal.nutrient;
  const el = (typeof NUTRIENT_ALLOUT_ELEMENT !== 'undefined') ? NUTRIENT_ALLOUT_ELEMENT[meal.nutrient] : undefined;
  const elName = el ? ((typeof ELEMENT_NAMES !== 'undefined' && ELEMENT_NAMES[el]) || el) : '';
  return elName ? `${nName} → ${elName}の連携攻撃` : nName;
}
function escapeMealText(v: string): string { return escapeHtml(v); } // 2026/12/04 B-1: 実装は共通 escapeHtml に寄せた (呼び出し側はそのまま)

function islandLifeRandomTarget(home: { x: number; z: number }) {
  // 2026/12/24 修正(リリース前チェック6周目): 目標地点が噴水・ベンチ等の
  // 障害物の中に入り、住民が通り抜けていた。主人公と同じ判定で避ける。
  const collides = (window as any).collidesWithIslandObstacles;
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2; const r = 1.2 + Math.random() * 3.2;
    const t = { x: home.x + Math.cos(a) * r, z: home.z + Math.sin(a) * r };
    if (typeof collides !== 'function' || !collides(t.x, t.z, 0.3)) return t;
  }
  return { x: home.x, z: home.z };
}
function islandLifeBuildModel(fighter: Fighter): any | null {
  const ref: any = fighter.typeRef; if (!ref) return null;
  const build = fighter.evolved && ref.evolvedBuild ? ref.evolvedBuild : ref.build;
  if (typeof build !== 'function') return null;
  const model = build({ ally: true });
  // 2026/12/16 追加(ユーザー決定): 島は地上場面。おこげ龍は飛行待機
  // ではなく、止まっている間は Idle_loop(地上待機)を全編使う。
  if (typeof (window as any).setDragonGroundIdle === 'function') (window as any).setDragonGroundIdle(model, true);
  if (typeof attachEquipmentVisuals === 'function') attachEquipmentVisuals(model, fighter);
  // 2026/11/04 調整: config.ts の ISLAND_RESIDENT_SCALE を使う
  // 2026/11/04 変更: 一律倍率をやめ、素の高さに応じてゆるくそろえる(config.ts companionScaleFor)。測れないときだけ ISLAND_RESIDENT_SCALE を使う
  const s = typeof companionScaleFor === 'function' ? companionScaleFor(model, 'island') : (typeof ISLAND_RESIDENT_SCALE !== 'undefined' ? ISLAND_RESIDENT_SCALE : 0.48);
  model.scale.set(s, s, s); return model;
}
// 2026/12/16 修正(モーション点検ループ40): material.dispose() は
// テクスチャを解放しない。お絵かき仲間の絵(map/emissiveMap)や桜餅の
// 道明寺の粒感(bumpMap)はモデルを作るたび新規生成されるため、装備・
// 進化で住民を作り直すたび常駐の島レンダラーにGPUテクスチャが残って
// いた。形状・素材・テクスチャを集めてから破棄する(同一モデル内の
// 共有は二重破棄しない。接地影など他モデルと共有するテクスチャは
// 破棄しても画像が残るため次回描画で再アップロードされる)
function islandLifeDisposeModel(model: any) {
  if (!model) return;
  const geometries = new Set<any>();
  const materials = new Set<any>();
  const textures = new Set<any>();
  model.traverse((obj: any) => {
    if (obj.geometry) geometries.add(obj.geometry);
    if (!obj.material) return;
    (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((m: any) => {
      if (!m) return;
      materials.add(m);
      Object.values(m).forEach((value: any) => {
        if (value && value.isTexture) textures.add(value);
      });
    });
  });
  geometries.forEach((geometry: any) => geometry.dispose?.());
  textures.forEach((texture: any) => texture.dispose?.());
  materials.forEach((material: any) => material.dispose?.());
}
function islandResidentVisualKey(fighter: Fighter): string {
  const eq = fighter.equips || ({} as any);
  const itemKey = (it: any) => it ? `${it.name || ''}:${it.rarity || it.star || ''}` : '';
  return `${fighter.evolved ? 'evo' : 'base'}|${itemKey(eq['頭'])}|${itemKey(eq['服'])}|${itemKey(eq['足'])}`;
}
function syncIslandResidents() {
  const current = (typeof party !== 'undefined' ? party : []).slice(0, 12);
  for (let i = islandResidents.length - 1; i >= 0; i--) { const resident = islandResidents[i]!; if (!current.includes(resident.fighter)) { islandLeavingResidents.push({ fighter: resident.fighter, model: resident.model, sx: resident.model.scale.x, sy: resident.model.scale.y, sz: resident.model.scale.z, t: 0 }); islandResidents.splice(i, 1); } }
  // 縮小中に同じ仲間が戻ってきたら、古い姿はその場で片付けて二重にしない
  for (let i = islandLeavingResidents.length - 1; i >= 0; i--) { const leaving = islandLeavingResidents[i]!; if (current.includes(leaving.fighter)) { islandScene.remove(leaving.model); islandLifeDisposeModel(leaving.model); islandLeavingResidents.splice(i, 1); } }
  current.forEach((fighter: Fighter, index: number) => {
    const visualKey = islandResidentVisualKey(fighter);
    const existing = islandResidents.find(r => r.fighter === fighter);
    if (existing) {
      // 2026/12/15 夜間点検: 進化・装備変更後も島住民が古い姿のまま歩いていた
      // 2026/12/16 修正(実機指摘「この卵と島の卵が違う」): 素材読み込み前に
      // 作られた住民は、素材が届いた後も手組み姿のまま歩き続け、カード・
      // 図鑑・戦闘の素材姿と食い違っていた。素材到着でも作り直す。
      const assetReady = typeof (window as any).assetFallbackNowReady === 'function'
        && (window as any).assetFallbackNowReady(existing.model);
      if ((existing as any).visualKey === visualKey && !assetReady) return;
      const model = islandLifeBuildModel(fighter); if (!model) return;
      model.position.copy(existing.model.position);
      model.rotation.y = existing.model.rotation.y;
      islandScene.remove(existing.model); islandLifeDisposeModel(existing.model);
      islandScene.add(model);
      existing.model = model;
      (existing as any).visualKey = visualKey;
      existing.baseScale = model.scale.x || 1;
      if (assetReady && (existing as any).spawnT >= 0.35) {
        // 素材到着の差し替えで住民が一度消えないよう、出現包絡は再生しない
        (existing as any).spawnT = 0.35;
        model.scale.setScalar(existing.baseScale);
      } else {
        // 進化・装備変更の姿が等倍でポップしないよう出現包絡を再生する
        (existing as any).spawnT = 0;
        model.scale.setScalar(Math.max(0.001, existing.baseScale * 0.001));
      }
      return;
    }
    const model = islandLifeBuildModel(fighter); if (!model) return;
    // 既存住民と同じ帰属位置を割り当てない(入替後に徘徊範囲が重なる)
    const usedHomes = new Set(islandResidents.map(r => `${r.home.x.toFixed(2)},${r.home.z.toFixed(2)}`));
    let slot = index;
    for (let s = 0; s < 12; s++) {
      const cand = { x: -3.4 + (s % 4) * 2.2, z: 2.6 + Math.floor(s / 4) * 1.5 };
      if (!usedHomes.has(`${cand.x.toFixed(2)},${cand.z.toFixed(2)}`)) { slot = s; break; }
    }
    const home = { x: -3.4 + (slot % 4) * 2.2, z: 2.6 + Math.floor(slot / 4) * 1.5 };
    model.position.set(home.x,
      (typeof (window as any).getIslandGroundHeightAt === 'function')
        ? (window as any).getIslandGroundHeightAt(home.x, home.z) : 0, home.z); model.rotation.y = Math.random() * Math.PI * 2; islandScene.add(model);
    // 新規住民が等倍でポップしないよう、出現包絡(spawnT)で育てる。
    // メニュー中はupdateIslandLifeが止まるため、閉じた直後から育つ。
    const residentBaseScale = model.scale.x || 1;
    model.scale.setScalar(Math.max(0.001, residentBaseScale * 0.001));
    islandResidents.push({ fighter, model, home, target: islandLifeRandomTarget(home), wait: Math.random() * 2, phase: Math.random() * 10, walkPhase: Math.random() * Math.PI * 2, walkAmp: 0, baseScale: residentBaseScale, visualKey, spawnT: 0 } as any);
  });
}
(window as any).getIslandResidentModels = () => { syncIslandResidents(); return islandResidents.map(r => r.model); };
// 住民の待機上下動・共通表示の仮想時計(2026/12/16 追加・モーション点検
// ループ16)。updateIslandLife(dt) のdt積算でだけ進む。以前は
// performance.now() の絶対位相だったため、メニュー・会話で住民更新が
// 止まる間に位相だけ進み、再開瞬間に上下動・呼吸・素材クリップが跳んだ。
// 初期値を実時刻に合わせ、共通表示の位相が従来とずれないようにする。
// performance が無い抽出環境(vmのトップレベル)でも落ちないようガードする。
// ブラウザでは従来どおり performance.now() が初期値(位相は不変)。
let islandLifeVirtualMs = (typeof performance !== 'undefined' && typeof performance.now === 'function')
  ? performance.now() : Date.now();
function updateIslandLife(dt: number, excludeModels?: Set<any>) {
  syncIslandResidents();
  // 外れた住民の縮小(出現と同じ0.35秒・両端速度0の包絡)。終わったら
  // シーンから外して形状・素材・テクスチャを破棄する(破棄漏れなし)
  for (let i = islandLeavingResidents.length - 1; i >= 0; i--) {
    const leaving = islandLeavingResidents[i]!;
    leaving.t += Math.min(0.1, Math.max(0, dt));
    const u = Math.min(1, leaving.t / 0.35);
    const env = Math.max(0.001, 1 - u * u * (3 - 2 * u));
    leaving.model.scale.set(leaving.sx * env, leaving.sy * env, leaving.sz * env);
    if (u >= 1) {
      islandScene.remove(leaving.model);
      islandLifeDisposeModel(leaving.model);
      islandLeavingResidents.splice(i, 1);
    }
  }
  islandLifeVirtualMs += Math.min(0.1, Math.max(0, dt)) * 1000;
  const now = islandLifeVirtualMs;
  if (typeof (window as any).updateKenneyIslandPets === 'function') {
    (window as any).updateKenneyIslandPets(now);
  }
  // 2026/12/16 追加: 島でも素材到着後の常駐表示(村人・店主等)を作り直す
  if (typeof (window as any).refreshAssetPendingModels === 'function') {
    (window as any).refreshAssetPendingModels();
  }
  islandResidents.forEach(r => {
    // 2026/12/16 修正(モーション点検ループ14): 回復演出の対象住民は
    // 演出側が姿勢を決めるため通常更新から外す。ただし歩行の傾きだけは
    // 開始時に基準(0)へ寄せ、演出中も終了時も傾きが跳ばないようにする。
    // 対象外の住民は通常どおり歩行・待機を続ける(歩行姿勢で凍らない)。
    // 出現包絡(0.35秒で等倍)。既存住民(spawnT未設定)は等倍のまま
    const spawnRaw = Math.min(1, (((r as any).spawnT ?? 0.35) + Math.max(0, dt)) / 0.35);
    (r as any).spawnT = spawnRaw * 0.35;
    const spawnEnv = Math.max(0.001, spawnRaw * spawnRaw * (3 - 2 * spawnRaw));
    if (excludeModels && excludeModels.has(r.model)) {
      r.walkAmp *= Math.exp(-8 * Math.max(0, dt));
      r.model.rotation.z = Math.sin(r.walkPhase) * 0.045 * r.walkAmp;
      const ebs = r.baseScale || r.model.scale.x || 1;
      if (spawnRaw < 1) r.model.scale.setScalar(ebs * spawnEnv);
      return;
    }
    r.wait -= dt;
    const dx = r.target.x - r.model.position.x;
    const dz = r.target.z - r.model.position.z;
    const d = Math.hypot(dx, dz);
    let moving = false;
    if (r.wait <= 0) {
      if (d < 0.15) { r.target = islandLifeRandomTarget(r.home); r.wait = 0.7 + Math.random() * 2.5; }
      else {
        moving = true;
        const step = Math.min(d, 0.45 * dt);
        // 2026/12/24 修正(6周目): 経路上の障害物を通り抜けないよう、
        // 主人公と同じ判定で軸ごとに滑らせる。両軸塞がれたら目標を引き直す。
        const collides = (window as any).collidesWithIslandObstacles;
        const curX = r.model.position.x, curZ = r.model.position.z;
        const nextX = curX + dx / d * step, nextZ = curZ + dz / d * step;
        if (typeof collides !== 'function' || !collides(nextX, nextZ, 0.3, curX, curZ)) {
          r.model.position.x = nextX; r.model.position.z = nextZ;
        } else if (!collides(nextX, curZ, 0.3, curX, curZ)) {
          r.model.position.x = nextX;
        } else if (!collides(curX, nextZ, 0.3, curX, curZ)) {
          r.model.position.z = nextZ;
        } else {
          r.target = islandLifeRandomTarget(r.home); r.wait = 0.7 + Math.random() * 2.5; moving = false;
        }
        // 2026/12/15 修正(モーション点検): 向きを瞬時に切り替えず、進行方向へなめらかに寄せる。
        // 歩行位相は移動距離で進め、足が滑って見えないようにする。
        const targetRotY = Math.atan2(dx, dz);
        let diff = targetRotY - r.model.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        r.model.rotation.y += diff * (1 - Math.exp(-7.5 * dt));
        r.walkPhase += step * 9;
      }
    }
    // 歩いている間だけ弾み、止まると基準姿勢へなめらかに戻る。
    // 以前は sin の上下動で半分の時間だけ地面へ沈んでいたため、上下動は 0 以上にする。
    r.walkAmp += ((moving ? 1 : 0) - r.walkAmp) * (1 - Math.exp(-8 * dt));
    const idleBob = (0.5 + 0.5 * Math.sin(now / 390 + r.phase)) * 0.018 * (1 - r.walkAmp);
    const walkBob = Math.abs(Math.sin(r.walkPhase)) * 0.05 * r.walkAmp;
    // 2026/12/24 修正: 広場・草地の表面高さを基準にし、足元が沈まないようにする。
    const groundY = (typeof (window as any).getIslandGroundHeightAt === 'function')
      ? (window as any).getIslandGroundHeightAt(r.model.position.x, r.model.position.z) : 0;
    r.model.position.y = groundY + idleBob + walkBob;
    const squash = Math.sin(r.walkPhase * 2) * 0.035 * r.walkAmp;
    const bs = r.baseScale || r.model.scale.x || 1;
    r.model.scale.set(bs * (1 - squash) * spawnEnv, bs * (1 + squash) * spawnEnv, bs * (1 - squash) * spawnEnv);
    r.model.rotation.z = Math.sin(r.walkPhase) * 0.045 * r.walkAmp;
    // おこげ龍の島住民は地上クリップで使い分ける: 徘徊中は歩行、
    // 止まっている間は Idle_loop(地上待機)を全編。住民の移動は
    // 0.45m/s の散歩なので歩行クリップは遅めに再生する。
    // 同じクリップの再指定は playDragonClip 側で無視される。
    if ((r.model.userData || {}).dragonMixer && typeof (window as any).playDragonClip === 'function') {
      (window as any).playDragonClip(r.model, moving ? 'Walk_menacing_loop' : 'Idle_loop', true, moving ? 0.55 : 1);
    }
    // 素材モデル(GLB)の待機・歩行クリップを進める(進めないと骨アニメが固まる)
    if (typeof window.updateCharacterPresentation === 'function') window.updateCharacterPresentation(r.model, now);
    // 手足があるモデルだけ、既存の腕・脚を交互に振る。手足は付け足さない。
    // 素材クリップの骨はミキサーが決めるため上書きしない。
    const ud = r.model.userData || {};
    const hasAssetMixer = !!(ud.foodMixer || ud.golemMixer || ud.dragonMixer || ud.blockyMixer);
    if (!ud.islandLifeLimbBase) {
      ud.islandLifeLimbBase = {
        armL: ud.armL ? ud.armL.rotation.x : 0,
        armR: ud.armR ? ud.armR.rotation.x : 0,
        legL: ud.legL ? ud.legL.rotation.x : 0,
        legR: ud.legR ? ud.legR.rotation.x : 0,
      };
    }
    const swing = Math.sin(r.walkPhase) * 0.5 * r.walkAmp;
    if (!hasAssetMixer) {
      if (ud.armL) ud.armL.rotation.x = ud.islandLifeLimbBase.armL + swing;
      if (ud.armR) ud.armR.rotation.x = ud.islandLifeLimbBase.armR - swing;
      if (ud.legL) ud.legL.rotation.x = ud.islandLifeLimbBase.legL - swing;
      if (ud.legR) ud.legR.rotation.x = ud.islandLifeLimbBase.legR + swing;
    }
  });
}
function getCookingMaterialCount() { return typeof fishFoodCount === 'number' ? fishFoodCount : 0; }
/** 魚の在庫の内訳 (2026/12/03 追加 cr)。魚種ごとに数を並べる */
function getCookingFishBreakdownText(): string {
  const total = getCookingMaterialCount();
  if (total <= 0) return '魚 0匹';
  const inventory = (typeof fishInventory !== 'undefined' && fishInventory) ? fishInventory : {};
  const parts = (typeof FISH_SPECIES !== 'undefined' ? FISH_SPECIES : [])
    .filter((s: any) => (inventory[s.name] || 0) > 0)
    .map((s: any) => `${s.name}×${inventory[s.name]}`);
  return parts.length > 0 ? `魚 ${total}匹（${parts.join('・')}）` : `魚 ${total}匹`;
}
/** 料理の素材の表示。つながりが見えるようにする */
function getFieldHarvestText(): string {
  const c = (typeof (window as any).getFieldHarvestCounts === 'function')
    ? (window as any).getFieldHarvestCounts()
    : { vegetable: 0, herb: 0, berries: 0, nuts: 0 };
  return `料理の素材： やさい×${c.vegetable}・ハーブ×${c.herb}・野いちご×${c.berries}・木の実×${c.nuts}・星くずメロン×${c.melon || 0}`;
}
/* 2026/12/04 削除(実機指摘): 島メニューの「料理・おべんとう」ボタンに出ていた
   状態バッジ(未作成/準備中)は、「未作成」が未実装の意味に読めて製品版の
   メニューにふさわしくないため撤去した。料理自体は実装済みで、おべんとうの
   状態は料理モーダル内(おべんとうタブの「つぎに食べる」表示)で確認できる。
   renderActiveMealStatus() と #island-meal-status も一緒に削除済み */
function setCookingFlowPhase(phase: number) {
  const flow = document.getElementById('cooking-flow');
  if (!flow) return;
  flow.dataset.phase = String(phase);
}
function setCookingTab(tab: 'make' | 'bento') {
  if (cookingAnimationActive) return;
  const changed = cookingTab !== tab; // loop53島: タブ切替の二値出現を寄せる
  cookingTab = tab;
  renderCookingModal(undefined, changed);
  setCookingButtonsDisabled(false);
}
// loop52島: 料理の段(レシピ→魚→個数/素材)が替わったときだけ一覧を.18秒で入れる。
// 開く・失敗で戻るときは付けない(一覧要素は使い回すため再始動を挟む。タブ切替はloop53島で対象に追加)
function markCookingListStepped(list: HTMLElement): void {
  // loop57島: 一覧要素は使い回すため、段替え(レシピ→魚→個数/素材・もどる・タブ切替)でも
  // 前の段のスクロール位置が残り(短い段ではclampされ)先頭の選択肢が隠れていた。
  // 段が替わったときだけ先頭から出す(おべんとう選択の位置保持loop56は段替えでないため不変)
  list.scrollTop = 0;
  const status = document.getElementById('cooking-status');
  [list, status].forEach(el => {
    if (!el) return;
    el.classList.remove('just-stepped');
    void el.offsetWidth;
    el.classList.add('just-stepped');
  });
}
function renderCookingModal(justSelectedBentoIndex?: number, justStepped = false) { // loop50島: 選んだ段だけ印を付ける
  cookingPendingRecipe = null;
  cookingPendingComboFish = null;
  const list = document.getElementById('cooking-list'); const status = document.getElementById('cooking-status'); if (!list || !status) return;
  const prevCookingScrollTop = justSelectedBentoIndex !== undefined ? list.scrollTop : 0; // loop56島
  const animation = document.getElementById('cooking-animation');
  const burst = document.getElementById('cooking-burst');
  const result = document.getElementById('cooking-result');
  const speech = document.getElementById('cooking-speech');
  if (animation) { animation.className = ''; animation.style.display = ''; }
  const resultImg = document.getElementById('cooking-result-img') as HTMLImageElement | null;
  if (resultImg) { resultImg.removeAttribute('src'); resultImg.style.display = 'none'; }
  document.getElementById('cooking-modal')?.classList.remove('is-cooking-scene');
  setCookingFlowPhase(1);
  if (burst) burst.className = '';
  if (result) result.textContent = '';
  if (speech) speech.textContent = 'おいしく なーれ！';
  list.style.removeProperty('display');
  document.querySelectorAll<HTMLButtonElement>('#cooking-tabs .cooking-tab').forEach(t => {
    const on = t.dataset.tab === cookingTab; t.classList.toggle('active', on); t.setAttribute('aria-selected', String(on));
  });
  const flow = document.getElementById('cooking-flow'); if (flow) flow.style.display = cookingTab === 'make' ? '' : 'none';
  const bentoTabCount = document.getElementById('cooking-tab-bento-count'); if (bentoTabCount) bentoTabCount.textContent = String(getMealStockTotal());
  if (cookingTab === 'bento') {
    status.textContent = cookedMeals.length > 0 ? `もっているおべんとう ${getMealStockTotal()}食（上限${MEAL_STOCK_CAP}食） 出発すると「食べる」ぶんに ✓` : 'まだ おべんとうが ないよ';
    list.innerHTML = cookedMeals.length === 0
      ? '<div class="cooking-empty">「つくる」で 魚をつかって おべんとうを作ろう。<br>食べると 栄養が胃袋に入って、戦闘の総攻撃で使えるよ。</div>'
      : cookedMeals.map((m, i) => { const img = dishImageHtml(m.name, 'cooking-dish-img'); return `<button class="cooking-bento${m === activeIslandMeal ? ' is-next' : ''}${i === justSelectedBentoIndex ? ' just-selected' : ''}${img ? ' has-dish-img' : ''}" data-bento="${i}" aria-pressed="${m === activeIslandMeal}">${img}<span class="cooking-recipe-body"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>${escapeMealText(m.fishName ? `${m.fishName}の${m.name}` : m.name)}${m === activeIslandMeal ? '<b class="cooking-next-tag">つぎに食べる</b>' : ''}</span><span class="cooking-recipe-desc">${escapeMealText(m.description)} のこり ${m.uses}食</span>${m.nutrient ? `<span class="cooking-recipe-nutrient nutrition-${escapeMealText(m.nutrient)}">${escapeMealText(getMealNutrientText(m))}</span>` : ''}</span></button>`; }).join('');
    list.querySelectorAll<HTMLButtonElement>('.cooking-bento').forEach(b => b.addEventListener('click', () => {
      const meal = cookedMeals[Number(b.dataset.bento)]; if (!meal) return;
      activeIslandMeal = meal; mealSkipNext = false; (window as any).cookingBuff = meal; renderCookingModal(Number(b.dataset.bento));
    }));
    if (justStepped) markCookingListStepped(list); // loop53島: おべんとうタブへの切替も入れる(早期returnで漏れていた)
    // loop56島: おべんとう選択の再描画で一覧のスクロールが先頭へ戻っていたため保つ
    if (justSelectedBentoIndex !== undefined) list.scrollTop = prevCookingScrollTop;
    return;
  }
  status.textContent = `① レシピをえらんでね　材料： ${getCookingFishBreakdownText()}（1品につき1匹） ${getFieldHarvestText()}`;
  // 2026/12/03 変更(料理B・レシピ集め): まだおぼえていないレシピは「？？？」で出し、
  // おぼえ方(ヒント)を出す。押すとヒントをトーストで伝える(作れない)。
  // 2026/12/09 修正(実機指摘「押しても反応しない」): 以前はレシピカードへ
  // クリック処理を付けた後で innerHTML へ追記して組み合わせボタンを足して
  // いたため、innerHTML の再解析でカード側の処理が全部消えていた。
  // 組み合わせボタンまで含めて1回の innerHTML で組み立ててから処理を付ける。
  list.innerHTML = MEAL_RECIPES.map((r, i) => {
    const unlocked = isRecipeUnlocked(r.name);
    if (!unlocked) {
      const hint = getRecipeUnlockHint(r.name);
      return `<button class="cooking-recipe cooking-recipe-locked" data-recipe-locked="${i}"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>？？？のおべんとう</span><span class="cooking-recipe-desc">${escapeMealText(hint)}</span></button>`;
    }
    const img = dishImageHtml(r.name, 'cooking-dish-img');
    return `<button class="cooking-recipe${img ? ' has-dish-img' : ''}" data-recipe="${i}">${img}<span class="cooking-recipe-body"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>${r.name}</span><span class="cooking-recipe-desc">${r.description}</span>${r.nutrient ? `<span class="cooking-recipe-nutrient nutrition-${escapeMealText(r.nutrient)}">${escapeMealText(getMealNutrientText(r))}</span>` : ''}</span></button>`;
  }).join('')
  // 基本レシピとは別の「組み合わせでつくる」入口。魚1匹＋素材1つで作る
  + `<button class="cooking-recipe cooking-combo-btn" data-combo="1"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>組み合わせでつくる</span><span class="cooking-recipe-desc">魚1匹＋素材1つで、栄養と効果が決まるよ</span></button>`;
  list.querySelectorAll<HTMLButtonElement>('.cooking-recipe[data-recipe]').forEach(b => b.addEventListener('click', () => chooseCookingFish(Number(b.dataset.recipe))));
  list.querySelectorAll<HTMLButtonElement>('.cooking-recipe-locked').forEach(b => b.addEventListener('click', () => {
    const recipe = MEAL_RECIPES[Number(b.dataset.recipeLocked)];
    if (!recipe) return;
    if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
    showToast(`「${recipe.name}」は まだ おぼえていないよ。${getRecipeUnlockHint(recipe.name)}`, { duration: 4200 });
  }));
  list.querySelectorAll<HTMLButtonElement>('.cooking-combo-btn').forEach(b => b.addEventListener('click', () => {
    if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
    renderCookingComboFishPicker();
  }));
  if (justStepped) markCookingListStepped(list);
}
function openCookingModal() {
  cookingTab = 'make';
  const modal = document.getElementById('cooking-modal');
  if (!modal) return;
  playScreenTransition('cooking', () => {
    renderCookingModal();
    setCookingButtonsDisabled(false);
    openModal('cooking-modal');
    modal.classList.remove('is-entering');
    void modal.offsetWidth;
    modal.classList.add('is-entering');
    // 2026/12/16 修正(モーション点検ループ29): 入り終わりに is-entering を外すと、
    // 箱の animation が汎用モーダルの modal-box-pop-in へ戻って頭から再生され、
    // 開いて0.9秒後に箱が一度消えてポップし直していた。クラスは付けたままにし、
    // 次回オープン時の外す→リフロー→付けるで再生する(入り0.72秒は不変)
  }, { tipContext: { kind: 'cooking' } });
}
function closeCookingModal() { closeModal('cooking-modal'); }
function setCookingButtonsDisabled(disabled: boolean) {
  const noMaterial = getCookingMaterialCount() <= 0;
  document.querySelectorAll<HTMLButtonElement>('.cooking-recipe').forEach(b => { b.disabled = disabled || noMaterial; });
  const close = document.getElementById('btn-cooking-close') as HTMLButtonElement | null;
  if (close) close.disabled = disabled;
  document.querySelectorAll<HTMLButtonElement>('#cooking-tabs .cooking-tab').forEach(t => { t.disabled = disabled; });
}
function setCookingDishVisual(index: number, fishName?: string | null, custom?: string[]) {
  const a = document.getElementById('cooking-ingredient-a');
  const b = document.getElementById('cooking-ingredient-b');
  const c = document.getElementById('cooking-ingredient-c');
  const potIcon = document.getElementById('cooking-pot-icon');
  const pot = document.getElementById('cooking-pot');
  const animation = document.getElementById('cooking-animation');
  if (!a || !b || !c || !potIcon || !pot || !animation) return;
  const visuals = custom || ([
    ['魚', '根菜', '香草', 'おむすび'],
    ['葉もの', '根菜', 'だし', 'スープ'],
    ['ごはん', '木の実', '花の香り', '炊きこみ'],
    ['魚', 'バター', '香草', 'ソテー'],
    ['魚', '海藻', 'だし', 'しるもの'],
  ][index] || ['魚', '根菜', '香草', '煮込み']);
  // 2026/12/03 追加(cr): 使う魚の種類が分かるときは、材料ラベルの「魚」をその魚種にする
  if (fishName && visuals[0] === '魚') visuals[0] = fishName;
  a.textContent = visuals[0] ?? null; b.textContent = visuals[1] ?? null; c.textContent = visuals[2] ?? null;
  pot.dataset.dish = visuals[3] ?? '';
  potIcon.setAttribute('aria-label', `${visuals[3]}の鍋`);
  animation.dataset.recipe = String(index);
}
/** 縦持ち・タブ非表示中は料理演出の待ちを消費しない(演出長・報酬は不変) */
function scheduleCookingHeldTimeout(fn: () => void, waitMs: number): { cancel: () => void } {
  const schedule = (window as any).scheduleHeldTimeout;
  if (typeof schedule === 'function') return schedule(fn, waitMs);
  const id = window.setTimeout(fn, waitMs);
  return { cancel: () => window.clearTimeout(id) };
}
function playCookingAnimation(recipe: IslandMeal, recipeIndex: number, fishName: string | null, done: () => void, customVisuals?: string[]) {
  const modal = document.getElementById('cooking-modal');
  const animation = document.getElementById('cooking-animation');
  const list = document.getElementById('cooking-list');
  const text = document.getElementById('cooking-animation-text');
  const result = document.getElementById('cooking-result');
  const burst = document.getElementById('cooking-burst');
  const speech = document.getElementById('cooking-speech');
  if (!animation || !list || !text || !result || !burst) { done(); return; }
  cookingAnimationActive = true;
  setCookingButtonsDisabled(true);
  setCookingFlowPhase(2);
  setCookingDishVisual(recipeIndex, fishName, customVisuals);
  const resultImg = document.getElementById('cooking-result-img') as HTMLImageElement | null;
  if (resultImg) { resultImg.removeAttribute('src'); resultImg.style.display = 'none'; resultImg.onerror = () => { resultImg.style.display = 'none'; }; }
  list.style.display = 'none';
  modal?.classList.add('is-cooking-scene');
  animation.classList.add('show');
  window.playIslandPlayerCookingAnimation?.();
  result.textContent = '';
  if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
  text.textContent = '食材を いれて……'; if (speech) speech.textContent = 'いっくよー！';
  scheduleCookingHeldTimeout(() => { text.textContent = 'まぜまぜ中……'; if (speech) speech.textContent = 'ぐるぐる まぜまぜ！'; animation.classList.add('mixing'); }, 250);
  scheduleCookingHeldTimeout(() => { text.textContent = 'いい におい！'; if (speech) speech.textContent = 'わぁ……いい におい！'; burst.classList.add('show'); if (typeof SFX !== 'undefined' && typeof SFX.fanfare === 'function') SFX.fanfare(); }, 600);
  scheduleCookingHeldTimeout(() => {
    text.textContent = 'できあがり！'; if (speech) speech.textContent = 'できたーっ！'; result.textContent = `${recipe.name}　${recipe.description}`; if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
    // 2026/12/04 追加: できあがりに料理の画像も出す (対応画像が無い料理はテキストのみ)
    if (resultImg) { const p = getDishImagePath(recipe.name); if (p) { resultImg.src = p; resultImg.alt = recipe.name; resultImg.style.display = ''; } }
    animation.classList.add('complete'); setCookingFlowPhase(3);
  }, 900);
  scheduleCookingHeldTimeout(() => {
    cookingAnimationActive = false;
    done();
  }, 1250);
}
/** 魚種ごとの料理ボーナス (2026/12/03 追加 cr)。
 * 魚の栄養がレシピの栄養と合うと効果が一段強くなる。レアな魚(回復量3以上)は2食分できる。
 * 既存5レシピの基本の効果は変えない。 */
interface FishCookingBonus { atkMult: number; poisonResist: number; critBonus: number; uses: number; notes: string[]; }
function getFishCookingBonus(recipe: IslandMeal, speciesName: string): FishCookingBonus {
  const bonus: FishCookingBonus = { atkMult: recipe.atkMult, poisonResist: recipe.poisonResist, critBonus: recipe.critBonus, uses: 1, notes: [] };
  const fishNutrient = (typeof getNutrientOfFish === 'function') ? getNutrientOfFish(speciesName) : null;
  if (recipe.nutrient && fishNutrient && fishNutrient === recipe.nutrient) {
    if (recipe.atkMult > 1) bonus.atkMult = Math.round((recipe.atkMult + 0.1) * 100) / 100;
    if (recipe.critBonus > 0) bonus.critBonus = Math.round((recipe.critBonus + 0.03) * 100) / 100; // 2026/12/13 確率標準B: 魚料理+5pt→+3pt (最大7+3=10%)
    if (recipe.poisonResist > 0) bonus.poisonResist = Math.round((recipe.poisonResist + 0.2) * 100) / 100;
    bonus.notes.push(`${speciesName}の力で効果アップ`);
  }
  const species = (typeof FISH_SPECIES !== 'undefined') ? FISH_SPECIES.find((s: any) => s.name === speciesName) : undefined;
  if (species && species.eatRestore >= 3) {
    bonus.uses = 2;
    bonus.notes.push(`${speciesName}入りで2食分`);
  }
  return bonus;
}

/** 魚種に合わせた出来上がりを作る (2026/12/03 追加 cr)。基本の効果はレシピのまま、魚の分だけ強くなる */
function buildCookedMeal(recipe: IslandMeal, speciesName: string): IslandMeal {
  const bonus = getFishCookingBonus(recipe, speciesName);
  const desc = bonus.notes.length > 0 ? `${recipe.description}（${bonus.notes.join('・')}）` : recipe.description;
  return { ...recipe, atkMult: bonus.atkMult, poisonResist: bonus.poisonResist, critBonus: bonus.critBonus, uses: bonus.uses, description: desc, fishName: speciesName };
}

/** 組み合わせ料理の材料 (2026/12/03 追加 cs・料理C)。
 * 材料の栄養が料理の栄養になる。材料ごとの効果は1つずつ。
 * やさいは合う魚がいない代わりに2食分できる(やさいたっぷり)。 */
interface ComboIngredientDef { kind: string; name: string; nutrient: Nutrient; effectText: string; }
const COMBO_INGREDIENTS: ComboIngredientDef[] = [
  { kind: 'vegetable', name: 'やさい', nutrient: 'vitamin', effectText: '食中毒確率-20%' },
  { kind: 'herb', name: 'ハーブ', nutrient: 'mineral', effectText: '会心率+2%' },
  { kind: 'nuts', name: '木の実', nutrient: 'fat', effectText: 'こうげきりょく+5%' },
  // どうぐやで買える高級素材。甘さ(糖分=炭水化物)が栄養になり、効果は強めの攻撃力+10%。
  { kind: 'melon', name: '星くずメロン', nutrient: 'carb', effectText: 'こうげきりょく+10%' },
];
/** 組み合わせ料理の名前 (2026/12/03 追加 ct)。材料ごとに名前を付け、魚種はおべんとう一覧で前に付く
 * (例: 「タイのやさいたっぷりスープ」「ブリのハーブソテー」)。基本5レシピの名前とは重ならないようにする */
const COMBO_MEAL_NAMES: Record<string, string> = {
  vegetable: 'やさいたっぷりスープ',
  herb: 'ハーブソテー',
  nuts: '木の実の炊きこみ',
  melon: '星くずメロンの冷製スープ',
};
function getComboMealName(ingredientKind: string): string {
  return COMBO_MEAL_NAMES[ingredientKind] || '組み合わせ料理';
}
interface ComboMealCalc { nutrient: Nutrient; atkMult: number; poisonResist: number; critBonus: number; uses: number; matched: boolean; ingredientName: string; }
/** 組み合わせ料理のできあがりを計算する (2026/12/03 追加 cs・料理C)。
 * ベースは攻撃×1.05・食中毒確率-10%・会心+1% (2026/12/13 確率標準B)。材料の効果を足す。
 * 魚の栄養と材料の栄養が合うと材料の効果が2倍になる（相性ぴったり）。
 * やさいは2食分、レアな魚（回復量3以上）も2食分。基本レシピの効果は変えない */
function computeComboMeal(fishName: string, ingredientKind: string): ComboMealCalc | null {
  const def = COMBO_INGREDIENTS.find(c => c.kind === ingredientKind);
  if (!def) return null;
  const fishNutrient = (typeof getNutrientOfFish === 'function') ? getNutrientOfFish(fishName) : null;
  const matched = !!fishNutrient && fishNutrient === def.nutrient;
  let atkMult = 1.05;
  let poisonResist = 0.1;
  let critBonus = 0.01;
  // 2026/12/03 修正(バグ修正の弾・I4): やさいも相性が合うと2倍になる。
  // 旧: やさいだけ matched を使わず、毒耐性+0.2のままだった(ハーブ・木の実は相性で2倍)。
  if (def.kind === 'vegetable') poisonResist = Math.round((poisonResist + (matched ? 0.4 : 0.2)) * 100) / 100;
  if (def.kind === 'herb') critBonus = Math.round((critBonus + (matched ? 0.05 : 0.02)) * 100) / 100; // 確率標準B: 最大1+5=6%
  if (def.kind === 'nuts') atkMult = Math.round((atkMult + (matched ? 0.1 : 0.05)) * 100) / 100;
  // 2026/12/04 追加(イベント連動): 星くずメロンは攻撃力+10%(相性ぴったりで+20%)。
  if (def.kind === 'melon') atkMult = Math.round((atkMult + (matched ? 0.2 : 0.1)) * 100) / 100;
  const species = (typeof FISH_SPECIES !== 'undefined') ? FISH_SPECIES.find((s: any) => s.name === fishName) : undefined;
  const uses = (def.kind === 'vegetable' || (species && species.eatRestore >= 3)) ? 2 : 1;
  return { nutrient: def.nutrient, atkMult, poisonResist, critBonus, uses, matched, ingredientName: def.name };
}
/** 組み合わせ料理のできあがりプレビュー (2026/12/03 追加 cs・料理C)。作る前に栄養と効果が分かる */
function getComboPreviewText(fishName: string, ingredientKind: string): string {
  const calc = computeComboMeal(fishName, ingredientKind);
  if (!calc) return '';
  const nutrientText = (typeof NUTRIENT_NAMES !== 'undefined' && NUTRIENT_NAMES[calc.nutrient]) || calc.nutrient;
  const parts = [`${nutrientText}`, `攻撃×${calc.atkMult}`, `食中毒確率-${Math.round(calc.poisonResist * 100)}%`, `会心率+${Math.round(calc.critBonus * 100)}%`, `${calc.uses}食分`];
  return `できあがり： ${parts.join('・')}${calc.matched ? '（相性ぴったり！）' : ''}`;
}
/** 組み合わせ料理を作る (2026/12/03 追加 cs・料理C、2026/12/03 変更 ct: 材料ごとに名前を付ける)。
 * 名前は材料で決まり、魚種はおべんとう一覧で前に付く(例: 「タイのハーブソテー」)。基本レシピの名前は変えない */
function buildComboMeal(fishName: string, ingredientKind: string): IslandMeal | null {
  const calc = computeComboMeal(fishName, ingredientKind);
  if (!calc) return null;
  const desc = `${calc.ingredientName}入り。攻撃×${calc.atkMult}・食中毒確率-${Math.round(calc.poisonResist * 100)}%・会心率+${Math.round(calc.critBonus * 100)}%${calc.matched ? '（相性ぴったり！）' : ''}`;
  return {
    name: getComboMealName(ingredientKind),
    description: desc,
    atkMult: calc.atkMult, poisonResist: calc.poisonResist, critBonus: calc.critBonus,
    uses: calc.uses, nutrient: calc.nutrient, fishName, comboIngredient: ingredientKind,
  };
}

let cookingPendingRecipe: number | null = null;
let cookingPendingComboFish: string | null = null;

/** 2026/12/03 追加(バグ修正の弾・I3): 料理に使える魚(傷んでいないもの)の匹数。
 * 期限切れ(SPOILED)の魚は料理に使えない(FRESH・EXPIRED のみ)。 */
function getCookableFishCountForSpecies(name: string, fallback: number): number {
  const summaryFor = (typeof getFishFreshnessSummaryForSpecies === 'function')
    ? getFishFreshnessSummaryForSpecies
    : (typeof (window as any).getFishFreshnessSummaryForSpecies === 'function' ? (window as any).getFishFreshnessSummaryForSpecies : null);
  if (!summaryFor) return fallback;
  const sum = summaryFor(name);
  return sum ? (sum.fresh + sum.expired) : fallback;
}

/** 2026/12/03 追加(バグ修正の弾・I3): 料理用に魚を1匹取る。新鮮なもの→もうすぐ期限のものの順。
 * 期限切れ(SPOILED)の魚は取らない。取れなければ null。 */
function consumeCookableFish(speciesName: string): any | null {
  if (typeof consumeOneFish !== 'function') return null;
  if (typeof FRESHNESS_STATUS === 'undefined') return consumeOneFish('eat', undefined, speciesName);
  return consumeOneFish('eat', FRESHNESS_STATUS.FRESH, speciesName)
    || consumeOneFish('eat', FRESHNESS_STATUS.EXPIRED, speciesName);
}

/** 料理に使う魚の種類をえらぶ (2026/12/03 追加 cr)。在庫のある魚種だけ並べる */
function renderCookingFishPicker(recipeIndex: number): void {
  const list = document.getElementById('cooking-list'); const status = document.getElementById('cooking-status'); if (!list || !status) return;
  const recipe = MEAL_RECIPES[recipeIndex]; if (!recipe) return;
  cookingPendingRecipe = recipeIndex;
  if (typeof syncFishCounts === 'function') syncFishCounts();
  const inventory = (typeof fishInventory !== 'undefined' && fishInventory) ? fishInventory : {};
  // 2026/12/03 変更(バグ修正の弾・I3): 傷んだ魚しかない魚種は出さない。使える匹数を表示する。
  const species = (typeof FISH_SPECIES !== 'undefined' ? FISH_SPECIES : [])
    .filter((s: any) => (inventory[s.name] || 0) > 0)
    .map((s: any) => ({ s, usable: getCookableFishCountForSpecies(s.name, inventory[s.name] || 0) }))
    .filter((e: any) => e.usable > 0);
  status.textContent = species.length === 0
    ? `「${recipe.name}」に使う魚がないよ（傷んだ魚は料理に使えないよ）`
    : `② 「${recipe.name}」に使う魚をえらんでね（1匹つかうよ）`;
  list.innerHTML = species.map(({ s, usable }: any) => {
    const bonus = getFishCookingBonus(recipe, s.name);
    const preview = bonus.notes.length > 0 ? bonus.notes.join('・') : 'いつもどおり';
    const nutrient = (typeof getNutrientOfFish === 'function') ? getNutrientOfFish(s.name) : '';
    const nutrientText = nutrient && (typeof NUTRIENT_NAMES !== 'undefined') ? NUTRIENT_NAMES[nutrient] : '';
    return `<button class="cooking-recipe cooking-fish-pick" data-fish="${escapeMealText(s.name)}"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>${escapeMealText(s.name)} ×${usable}</span><span class="cooking-recipe-desc">${nutrientText ? nutrientText + '・' : ''}${preview}</span></button>`;
  }).join('') + `<button class="cooking-recipe cooking-fish-back" data-fish-back="1"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>もどる</span><span class="cooking-recipe-desc">レシピをえらび直す</span></button>`;
  markCookingListStepped(list);
  list.querySelectorAll<HTMLButtonElement>('.cooking-fish-pick').forEach(b => b.addEventListener('click', () => {
    const name = b.dataset.fish; if (!name) return;
    renderCookingQuantityPicker(recipeIndex, name);
  }));
  list.querySelectorAll<HTMLButtonElement>('.cooking-fish-back').forEach(b => b.addEventListener('click', () => {
    cookingPendingRecipe = null;
    renderCookingModal(undefined, true);
  }));
}

function chooseCookingFish(index: number): void {
  if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
  if (getCookingMaterialCount() <= 0) { showToast('魚の材料が たりません……'); return; }
  const recipe = MEAL_RECIPES[index]; if (!recipe) return;
  renderCookingFishPicker(index);
}

// 2026/12/13 追加(ユーザー指示): 一気に30個まで作れる。個数は魚の在庫と上限99食で制限
function renderCookingQuantityPicker(recipeIndex: number, speciesName: string): void {
  const list = document.getElementById('cooking-list'); const status = document.getElementById('cooking-status'); if (!list || !status) return;
  const recipe = MEAL_RECIPES[recipeIndex]; if (!recipe) return;
  if (typeof syncFishCounts === 'function') syncFishCounts();
  const inventory = (typeof fishInventory !== 'undefined' && fishInventory) ? fishInventory : {};
  const usable = getCookableFishCountForSpecies(speciesName, inventory[speciesName] || 0);
  const perMeal = getFishCookingBonus(recipe, speciesName).uses;
  const maxByStock = Math.floor(getMealStockRoom() / perMeal);
  const maxCount = Math.max(0, Math.min(MEAL_BULK_MAX, usable, maxByStock));
  status.textContent = maxCount <= 0
    ? (getMealStockRoom() < perMeal ? `おべんとうがいっぱいだよ（上限${MEAL_STOCK_CAP}食）` : `「${speciesName}」がたりないよ`)
    : `③ 「${recipe.name}」をいくつ作る？（${speciesName} ×${usable}、1個で${perMeal}食分）`;
  const options = [1, 5, 10, 30].filter(n => n <= maxCount);
  if (maxCount > 0 && !options.includes(maxCount)) options.push(maxCount);
  list.innerHTML = options.map(n =>
    `<button class="cooking-recipe cooking-qty-pick" data-qty="${n}"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>${n}個つくる</span><span class="cooking-recipe-desc">${speciesName}を${n}匹つかって ${n * perMeal}食分</span></button>`
  ).join('') + `<button class="cooking-recipe cooking-fish-back" data-qty-back="1"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>もどる</span><span class="cooking-recipe-desc">魚をえらび直す</span></button>`;
  markCookingListStepped(list);
  list.querySelectorAll<HTMLButtonElement>('.cooking-qty-pick').forEach(b => b.addEventListener('click', () => {
    cookMealWithFish(recipeIndex, speciesName, Number(b.dataset.qty) || 1);
  }));
  list.querySelectorAll<HTMLButtonElement>('.cooking-fish-back').forEach(b => b.addEventListener('click', () => renderCookingFishPicker(recipeIndex)));
}

function cookMealWithFish(index: number, speciesName: string, count = 1): void {
  const recipe = MEAL_RECIPES[index]; if (!recipe) return;
  playCookingAnimation(recipe, index, speciesName, () => {
    // 2026/11/26 修正: fishFoodCount は fishStock から作る「数だけの写し」(island-fishing.ts)。
    // 以前は fishFoodCount-- だけで在庫(fishStock)を減らしておらず、次に魚を釣る・食べる・ロードして
    // syncFishCounts() が走ると、料理に使ったはずの魚が復活していた。在庫から1匹取り出して消費する。
    // 2026/12/03 変更(cr): えらんだ魚種の1匹を消費する。
    let consumedName: string | null = null;
    let cookedCount = 0;
    const perMealUses = getFishCookingBonus(recipe, speciesName).uses;
    for (let i = 0; i < count; i++) {
      if (getMealStockRoom() < perMealUses) break;
      let name: string | null = null;
      if (typeof consumeCookableFish === 'function') {
        const consumed = consumeCookableFish(speciesName);
        if (consumed) name = consumed.name;
      } else if (typeof fishFoodCount === 'number' && fishFoodCount > 0) {
        fishFoodCount--;
        name = speciesName;
      }
      if (!name) break;
      consumedName = name; cookedCount++;
      const meal = buildCookedMeal(recipe, name);
      const existing = cookedMeals.find(m => m.name === meal.name && m.fishName === meal.fishName && m.description === meal.description);
      if (existing) existing.uses += meal.uses; else cookedMeals.push(meal);
      activeIslandMeal = existing || meal;
    }
    if (!consumedName || cookedCount === 0) { showToast('魚が なくなってしまった……'); renderCookingModal(); return; }
    mealSkipNext = false;
    (window as any).cookingBuff = activeIslandMeal;
    if (typeof updateFishUI === 'function') updateFishUI();
    showToast(`${recipe.name}が ${cookedCount}個 できた！ 出発すると おべんとうを食べます`); closeCookingModal(); if (typeof saveGame === 'function') saveGame(false);
  });
}

/** 組み合わせ料理に使う魚をえらぶ (2026/12/03 追加 cs・料理C)。在庫のある魚種だけ並べる */
function renderCookingComboFishPicker(): void {
  const list = document.getElementById('cooking-list'); const status = document.getElementById('cooking-status'); if (!list || !status) return;
  cookingPendingComboFish = null;
  if (typeof syncFishCounts === 'function') syncFishCounts();
  const inventory = (typeof fishInventory !== 'undefined' && fishInventory) ? fishInventory : {};
  // 2026/12/03 変更(バグ修正の弾・I3): 傷んだ魚しかない魚種は出さない。使える匹数を表示する。
  const species = (typeof FISH_SPECIES !== 'undefined' ? FISH_SPECIES : [])
    .filter((s: any) => (inventory[s.name] || 0) > 0)
    .map((s: any) => ({ s, usable: getCookableFishCountForSpecies(s.name, inventory[s.name] || 0) }))
    .filter((e: any) => e.usable > 0);
  status.textContent = species.length === 0
    ? '組み合わせ料理に使う魚がないよ（傷んだ魚は料理に使えないよ）'
    : '組み合わせ料理に使う魚をえらんでね（魚1匹＋素材1つ）';
  list.innerHTML = species.map(({ s, usable }: any) => {
    const nutrient = (typeof getNutrientOfFish === 'function') ? getNutrientOfFish(s.name) : '';
    const nutrientText = nutrient && (typeof NUTRIENT_NAMES !== 'undefined') ? NUTRIENT_NAMES[nutrient] : '';
    return `<button class="cooking-recipe cooking-fish-pick" data-fish="${escapeMealText(s.name)}"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>${escapeMealText(s.name)} ×${usable}</span><span class="cooking-recipe-desc">${nutrientText ? nutrientText + '・' : ''}つぎに材料をえらぶよ</span></button>`;
  }).join('') + `<button class="cooking-recipe cooking-fish-back" data-fish-back="1"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>もどる</span><span class="cooking-recipe-desc">レシピをえらび直す</span></button>`;
  markCookingListStepped(list);
  list.querySelectorAll<HTMLButtonElement>('.cooking-fish-pick').forEach(b => b.addEventListener('click', () => {
    const name = b.dataset.fish; if (!name) return;
    renderCookingComboIngredientPicker(name);
  }));
  list.querySelectorAll<HTMLButtonElement>('.cooking-fish-back').forEach(b => b.addEventListener('click', () => {
    cookingPendingComboFish = null;
    renderCookingModal(undefined, true);
  }));
}

/** 組み合わせ料理に合わせる素材をえらぶ (2026/12/03 追加 cs・料理C)。
 * ボタンにできあがり（栄養と効果）が書いてあり、作る前に分かる */
function renderCookingComboIngredientPicker(fishName: string): void {
  const list = document.getElementById('cooking-list'); const status = document.getElementById('cooking-status'); if (!list || !status) return;
  cookingPendingComboFish = fishName;
  const counts = (typeof (window as any).getFieldHarvestCounts === 'function')
    ? (window as any).getFieldHarvestCounts()
    : { vegetable: 0, herb: 0, berries: 0, nuts: 0 };
  const stock: Record<string, number> = { vegetable: counts.vegetable || 0, herb: counts.herb || 0, nuts: counts.nuts || 0, melon: counts.melon || 0 };
  const fishNutrient = (typeof getNutrientOfFish === 'function') ? getNutrientOfFish(fishName) : '';
  const fishNutrientText = fishNutrient && (typeof NUTRIENT_NAMES !== 'undefined') ? NUTRIENT_NAMES[fishNutrient] : '';
  status.textContent = `「${fishName}」に合わせる素材をえらんでね。ボタンに できあがりが書いてあるよ`;
  list.innerHTML = `<div class="cooking-combo-preview">つかう魚： ${escapeMealText(fishName)}${fishNutrientText ? `（${fishNutrientText}）` : ''}</div>` +
    COMBO_INGREDIENTS.map(c => {
      const preview = getComboPreviewText(fishName, c.kind);
      const img = dishImageHtml(getComboMealName(c.kind), 'cooking-dish-img');
      return `<button class="cooking-recipe cooking-combo-ingredient${img ? ' has-dish-img' : ''}" data-ingredient="${c.kind}" ${stock[c.kind] > 0 ? '' : 'disabled'}>${img}<span class="cooking-recipe-body"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>${c.name} ×${stock[c.kind]}</span><span class="cooking-recipe-desc">${preview}</span></span></button>`;
    }).join('') + `<button class="cooking-recipe cooking-fish-back" data-combo-back="1"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>もどる</span><span class="cooking-recipe-desc">魚をえらび直す</span></button>`;
  markCookingListStepped(list);
  list.querySelectorAll<HTMLButtonElement>('.cooking-combo-ingredient').forEach(b => b.addEventListener('click', () => {
    const kind = b.dataset.ingredient; if (!kind) return;
    cookComboMeal(fishName, kind);
  }));
  list.querySelectorAll<HTMLButtonElement>('.cooking-fish-back').forEach(b => b.addEventListener('click', () => {
    renderCookingComboFishPicker();
  }));
}

/** 組み合わせ料理を作る (2026/12/03 追加 cs・料理C)。魚1匹＋素材1つを消費する */
function cookComboMeal(fishName: string, ingredientKind: string): void {
  const meal = buildComboMeal(fishName, ingredientKind);
  if (!meal) { renderCookingModal(); return; }
  const ingredient = COMBO_INGREDIENTS.find(c => c.kind === ingredientKind);
  if (!ingredient) { renderCookingModal(); return; }
  playCookingAnimation(meal, -1, fishName, () => {
    // 材料の在庫は作る直前に確かめてから、魚→材料の順に消費する
    const counts = (typeof (window as any).getFieldHarvestCounts === 'function')
      ? (window as any).getFieldHarvestCounts()
      : { vegetable: 0, herb: 0, berries: 0, nuts: 0 };
    if (!counts || (counts[ingredientKind] || 0) <= 0) { showToast(`${ingredient.name}が なくなってしまった……`); renderCookingModal(); return; }
    // 上限チェックは消費前に(消費してから弾くと魚と素材だけ消える)
    if (getMealStockRoom() < meal.uses) { showToast(`おべんとうがいっぱいだよ（上限${MEAL_STOCK_CAP}食）`); renderCookingModal(); return; }
    let consumedName: string | null = null;
    // 2026/12/03 変更(バグ修正の弾・I3): 傷んだ魚は料理に使わない(consumeCookableFish)。
    if (typeof consumeCookableFish === 'function') {
      const consumed = consumeCookableFish(fishName);
      if (consumed) consumedName = consumed.name;
    } else if (typeof fishFoodCount === 'number' && fishFoodCount > 0) {
      fishFoodCount--;
      consumedName = fishName;
    }
    if (!consumedName) { showToast('魚が なくなってしまった……'); renderCookingModal(); return; }
    const ingredientOk = (typeof (window as any).consumeFieldHarvest === 'function')
      ? (window as any).consumeFieldHarvest(ingredientKind)
      : false;
    if (!ingredientOk) { showToast(`${ingredient.name}が なくなってしまった……`); renderCookingModal(); return; }
    if (typeof updateFishUI === 'function') updateFishUI();
    const existingCombo = cookedMeals.find(m => m.name === meal.name && m.fishName === meal.fishName && m.description === meal.description);
    if (existingCombo) existingCombo.uses += meal.uses; else cookedMeals.push(meal);
    activeIslandMeal = existingCombo || meal; mealSkipNext = false; (window as any).cookingBuff = activeIslandMeal;
    showToast(`${meal.name}が できた！ 出発すると おべんとうを食べます`); closeCookingModal(); if (typeof saveGame === 'function') saveGame(false);
    // 2026/12/10 変更(ユーザーの実機指摘): 料理の成功/失敗の返事3択は外し、桜餅の一言だけ残す
    const comboCalc = computeComboMeal(fishName, ingredientKind);
    const matched = !!(comboCalc && comboCalc.matched);
    if (typeof showDialogue === 'function') {
      if (matched) {
        showDialogue([
          { name: '桜餅', expression: 'joy', text: `相性ぴったり！ ${meal.name}、とってもおいしそう！` },
          
        ]);
      } else {
        showDialogue([
          { name: '桜餅', expression: 'troubled', text: `できたけど……${meal.name}、相性は いまいちかも。` },
          
        ]);
      }
    }
  }, [fishName, ingredient.name, 'しお', meal.name]);
}
function consumeActiveMeal() {
  if (mealSkipNext || !activeIslandMeal) return;
  const meal = activeIslandMeal;
  playMealEatAnimation(meal);
  // おべんとうの栄養を胃袋へ入れる(総攻撃で消費できる)
  if (meal.nutrient && typeof addNutrient === 'function') addNutrient(meal.nutrient);
  meal.uses--;
  if (typeof showToast === 'function') showToast(`おべんとう「${meal.fishName ? meal.fishName + 'の' : ''}${meal.name}」を食べた！ のこり${Math.max(0, meal.uses)}食`);
  if (meal.uses <= 0) { cookedMeals = cookedMeals.filter(m => m !== meal); activeIslandMeal = cookedMeals[0] || null; (window as any).cookingBuff = activeIslandMeal; }
}
function playMealEatAnimation(meal: IslandMeal) {
  // 2026/12/03 追加(釣り大会): 出発時のおべんとうは、パーティの仲間といっしょに食べる。
  // 仲間の名前を渡して、みんなで囲んで食べる演出にする(魚・仲間を食べるときは従来どおり一人)。
  const companions = (typeof party !== 'undefined' ? party : [])
    .filter((f: Fighter) => f && !f.isTrainer)
    .map((f: Fighter) => f.name);
  if (typeof window.playFighterEatAnimation === 'function') {
    // 仲間がいれば「みんなで食べる」演出、いなければ従来どおり一人で食べる
    if (companions.length > 0) {
      window.playFighterEatAnimation(meal.name, meal.description, { together: true, companions });
    } else {
      window.playFighterEatAnimation(meal.name, meal.description);
    }
  } else if (typeof SFX !== 'undefined' && typeof SFX.eat === 'function') {
    SFX.eat();
  }
}
function getCookingSaveState() { return { cookedMeals: cookedMeals.map(m => ({ ...m })), activeMealName: activeIslandMeal?.name || null, activeMealFishName: activeIslandMeal?.fishName || null, unlockedRecipes: [...unlockedRecipes], noMeal: mealSkipNext }; }
/** できあがりのおべんとうを1つ追加する。
 * 新しいおべんとうが「つぎに食べる」になる(料理で作ったときと同じ)。
 * 所持分は cookedMeals に効果インライン保存されるため、旧おまつり限定メニューもそのまま使える。 */
function addCookedMeal(meal: IslandMeal): void {
  if (!meal || typeof meal.name !== 'string' || typeof meal.uses !== 'number') return;
  const capped = { ...meal, uses: Math.min(meal.uses, getMealStockRoom()) };
  if (capped.uses <= 0) return;
  cookedMeals.push(capped);
  activeIslandMeal = cookedMeals[cookedMeals.length - 1]!;
  mealSkipNext = false;
  (window as any).cookingBuff = activeIslandMeal;
  if (typeof saveGame === 'function') saveGame(false);
}
function restoreCookingSaveState(state: any) {
  // 2026/12/15 修正(セーブ夜間点検): 栄養IDは既知のものだけを許可し、個数・効果値を
  // 範囲内へ丸める。未検証の nutrient がクラス名へ入りHTML注入になる経路と、
  // 所持上限(合計99食)を素通りする経路を塞ぐ。
  const knownNutrients = ['protein', 'carb', 'fat', 'vitamin', 'mineral'];
  const clampMeal = (v: any, fallback: number, min: number, max: number) =>
    Math.max(min, Math.min(max, (typeof v === 'number' && Number.isFinite(v)) ? v : fallback));
  let mealStockLeft = MEAL_STOCK_CAP;
  cookedMeals = (Array.isArray(state?.cookedMeals) ? state.cookedMeals.slice(0, 200) : [])
    .filter((m: any) => m && typeof m.name === 'string' && m.name && typeof m.uses === 'number' && Number.isFinite(m.uses) && m.uses > 0)
    .map((m: any): IslandMeal => {
      const uses = Math.min(mealStockLeft, Math.floor(m.uses));
      mealStockLeft -= uses;
      return {
        name: m.name.slice(0, 60),
        description: (typeof m.description === 'string') ? m.description.slice(0, 200) : '',
        atkMult: clampMeal(m.atkMult, 1, 0.5, 2),
        poisonResist: clampMeal(m.poisonResist, 0, 0, 0.9),
        critBonus: clampMeal(m.critBonus, 0, 0, 0.5),
        uses,
        ...(knownNutrients.includes(m.nutrient) ? { nutrient: m.nutrient as Nutrient } : {}),
        ...(typeof m.fishName === 'string' && m.fishName ? { fishName: m.fishName.slice(0, 60) } : {}),
        ...(typeof m.comboIngredient === 'string' && m.comboIngredient ? { comboIngredient: m.comboIngredient.slice(0, 60) } : {}),
      };
    })
    .filter((m: IslandMeal) => m.uses > 0);
  // 栄養を持たない旧セーブのおべんとうは、同じ名前のレシピから栄養を補う
  cookedMeals.forEach((m: IslandMeal) => { if (!m.nutrient) { const r = MEAL_RECIPES.find(x => x.name === m.name); if (r) m.nutrient = r.nutrient; } });
  // 2026/12/03 追加(料理B・レシピ集め): おぼえたレシピを復元する。
  // レシピ集めより前の旧セーブ(項目なし)は、作ったことがあるレシピ＋スタートレシピを
  // おぼえている扱いにする(急に全部作れなくなるのを防ぐ)。
  if (Array.isArray(state?.unlockedRecipes)) {
    unlockedRecipes = state.unlockedRecipes.filter((n: any) => typeof n === 'string' && MEAL_RECIPES.some(r => r.name === n));
    if (!unlockedRecipes.includes('ぽかぽかおべんとう')) unlockedRecipes.unshift('ぽかぽかおべんとう');
  } else {
    unlockedRecipes = ['ぽかぽかおべんとう'];
    cookedMeals.forEach((m: IslandMeal) => {
      if (MEAL_RECIPES.some(r => r.name === m.name) && !unlockedRecipes.includes(m.name)) unlockedRecipes.push(m.name);
    });
  }
  // 2026/12/03 修正(小バグ): 「つぎに食べるもの」は名前だけでなく魚種でも区別する。
  // 同じ名前のおべんとう(魚違いの組み合わせ料理など)が2つあると、名前だけでは
  // 先頭のものが復元されて間違っていた。旧セーブ(魚種なし)は名前だけで復元する。
  activeIslandMeal = cookedMeals.find(m => m.name === state?.activeMealName && (m.fishName || null) === (state?.activeMealFishName || null))
    || cookedMeals.find(m => m.name === state?.activeMealName) || cookedMeals[0] || null;
  mealSkipNext = state?.noMeal === true;
  (window as any).cookingBuff = mealSkipNext ? null : activeIslandMeal;
}
// 2026/12/13 追加: ステージ選択の「ごはん」ボタンと出発前のごはん専用画面
function refreshMealSelectButton(): void {
  const btn = document.getElementById('btn-open-meal-select');
  if (!btn) return;
  btn.textContent = (!mealSkipNext && activeIslandMeal)
    ? `🍱 ごはん：${activeIslandMeal.fishName ? activeIslandMeal.fishName + 'の' : ''}${activeIslandMeal.name}`
    : '🍱 ごはん：なし';
}
function renderMealSelectModal(justSelectedMeal?: number | 'skip'): void { // loop51島: 選んだ段だけ印を付ける(loop50料理側の横展開漏れ)
  const list = document.getElementById('meal-select-list');
  const status = document.getElementById('meal-select-status');
  if (!list || !status) return;
  // loop56島: ごはん選択の再描画で一覧のスクロールが先頭へ戻っていたため保つ(開くときは付けない)
  const prevMealScrollTop = justSelectedMeal !== undefined ? list.scrollTop : 0;
  status.textContent = cookedMeals.length > 0
    ? `出発すると食べるおべんとうをえらんでね（もっているのは ${getMealStockTotal()}食）`
    : 'おべんとうがないよ。島の「料理・おべんとう」で作れるよ。';
  list.innerHTML = cookedMeals.map((m, i) => {
    const img = dishImageHtml(m.name, 'cooking-dish-img');
    const selected = !mealSkipNext && m === activeIslandMeal;
    return `<button class="cooking-bento${selected ? ' is-next' : ''}${i === justSelectedMeal ? ' just-selected' : ''}${img ? ' has-dish-img' : ''}" data-meal="${i}" aria-pressed="${selected}">${img}<span class="cooking-recipe-body"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>${escapeMealText(m.fishName ? `${m.fishName}の${m.name}` : m.name)}${selected ? '<b class="cooking-next-tag">つぎに食べる</b>' : ''}</span><span class="cooking-recipe-desc">${escapeMealText(m.description)} のこり ${m.uses}食</span>${m.nutrient ? `<span class="cooking-recipe-nutrient nutrition-${escapeMealText(m.nutrient)}">${escapeMealText(getMealNutrientText(m))}</span>` : ''}</span></button>`;
  }).join('')
  + `<button class="cooking-bento${mealSkipNext ? ' is-next' : ''}${justSelectedMeal === 'skip' ? ' just-selected' : ''}" data-meal-skip="1" aria-pressed="${mealSkipNext}"><span class="cooking-recipe-body"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>食べない${mealSkipNext ? '<b class="cooking-next-tag">つぎは食べない</b>' : ''}</span><span class="cooking-recipe-desc">おべんとうを温存して出発する</span></span></button>`;
  list.querySelectorAll<HTMLButtonElement>('[data-meal]').forEach(b => b.addEventListener('click', () => {
    const meal = cookedMeals[Number(b.dataset.meal)]; if (!meal) return;
    activeIslandMeal = meal; mealSkipNext = false; (window as any).cookingBuff = meal;
    renderMealSelectModal(Number(b.dataset.meal)); refreshMealSelectButton();
    if (typeof saveGame === 'function') saveGame(false);
  }));
  list.querySelectorAll<HTMLButtonElement>('[data-meal-skip]').forEach(b => b.addEventListener('click', () => {
    mealSkipNext = true; (window as any).cookingBuff = null;
    renderMealSelectModal('skip'); refreshMealSelectButton();
    if (typeof saveGame === 'function') saveGame(false);
  }));
  if (justSelectedMeal !== undefined) list.scrollTop = prevMealScrollTop; // loop56島
}
function openMealSelectModal(): void {
  renderMealSelectModal();
  openModal('meal-select-modal');
}
document.getElementById('btn-open-meal-select')?.addEventListener('click', openMealSelectModal);
document.getElementById('btn-meal-select-close')?.addEventListener('click', () => closeModal('meal-select-modal'));
(window as any).refreshMealSelectButton = refreshMealSelectButton;
document.getElementById('btn-open-cooking')?.addEventListener('click', openCookingModal);
document.getElementById('btn-cooking-close')?.addEventListener('click', closeCookingModal);
(window as any).updateIslandLife = updateIslandLife;
(window as any).openCookingModal = openCookingModal;
(window as any).addCookedMeal = addCookedMeal;
// 2026/12/03 削除(E-08): 旧エクスポート(現在の食事を返すもの)は呼び出し0件の
// 死んだエクスポートだったため削除。現在の食事は window.cookingBuff で読む (同ファイル内で同期済み)。
(window as any).consumeActiveMeal = consumeActiveMeal;
(window as any).getCookingSaveState = getCookingSaveState;
(window as any).restoreCookingSaveState = restoreCookingSaveState;
