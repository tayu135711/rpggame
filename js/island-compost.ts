/* ---------------------------------------------------------
   island-compost.ts — 素材ストックと丘の景色 (2026/12/06 作り直し)
   「あそぶ・つくる」削減で畑(作付け・肥料・収穫)とおまつりを削除したため、
   このファイルは素材の在庫だけを持つ:
   - 野いちご・木の実 (compost) … 鮮度プレゼント・料理・イベント報酬・
     トレーナー戦・クイズ・101の付与が使う現役の在庫
   - やさい・ハーブ・星くずメロン (field) … 組み合わせ料理の材料。
     入手はどうぐやでの購入とイベント等の付与(grantFieldHarvest)
   丘の景色は保存済みの growth 段階のまま固定表示する(成長は増えない)。
   growth は旧セーブで丘が初期化されないようセーブに残す。
   ファイル名は互換のため island-compost.ts のまま。
--------------------------------------------------------- */
interface CompostSaveState {
  growth: number;
  berries: number;
  nuts: number;
  /** 旧セーブ読み捨て用 (2026/12/06): まつりの実り。読み込み時に
   * save.ts が 1個=30コインへ一回だけ換金し、ここには残らない。 */
  festivalFruits?: number;
}

let compostGrowth = 0;
let compostBerries = 0;
let compostNuts = 0;

const COMPOST_STAGE_THRESHOLDS = [0, 1, 3, 6, 10];
const COMPOST_STAGE_NAMES = ['土の丘', '草の丘', '花の丘', '実りのしげみ', '木の実の木'];
const compostHill = new THREE.Group();
// 丘の場所。旧位置(6.4, 2.8)はヤシの木(5.6, 2.4)の幹と丘が重なるため、
// 木から離れた東側の空き地へ移した。港の桟橋・釣り桟橋の一本道(西側)からは遠い。
const COMPOST_HILL_POS = { x: 7.0, z: 1.2 };
compostHill.position.set(COMPOST_HILL_POS.x, 0, COMPOST_HILL_POS.z);
(window as any).compostHill = compostHill;

function getCompostStage(growth: number = compostGrowth): number {
  let stage = 0;
  COMPOST_STAGE_THRESHOLDS.forEach((threshold, index) => {
    if (growth >= threshold) stage = index;
  });
  return stage;
}

let fieldVegetable = 0; // やさいの在庫(組み合わせ料理の材料)
let fieldHerb = 0; // ハーブの在庫(同上)
let fieldMelon = 0; // 星くずメロンの在庫(同上)

interface FieldSaveState {
  vegetable: number;
  herb: number;
  melon: number;
  /** 旧セーブ読み捨て用 (2026/12/06): 畑で育てていた作物。復元時は無視する。 */
  crop?: string | null;
}

/** 丘を島のシーンに置く。二重追加しない */
function mountCompostHillToIsland(): void {
  if (typeof islandScene !== 'undefined' && islandScene && !(compostHill as any).parent) {
    islandScene.add(compostHill);
  }
  if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
    (window as any).registerIslandDynamicObstacle('compost-field', COMPOST_HILL_POS.x, COMPOST_HILL_POS.z, 1.0);
  }
}

/** 野いちごを使う。プレゼント用。足りなければ false */
function spendCompostBerries(n = 1): boolean {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return true;
  if (compostBerries < count) return false;
  compostBerries -= count;
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}
window.spendCompostBerries = spendCompostBerries;

/** 野いちごを増やす。0以下は無視する */
function addCompostBerries(n = 1): void {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return;
  compostBerries += count;
  if (typeof saveGame === 'function') saveGame(false);
}
window.addCompostBerries = addCompostBerries;

/** 木の実を使う。プレゼント用。足りなければ false */
function spendCompostNuts(n = 1): boolean {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return true;
  if (compostNuts < count) return false;
  compostNuts -= count;
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}
window.spendCompostNuts = spendCompostNuts;

function getFieldSaveState(): FieldSaveState {
  return { vegetable: fieldVegetable, herb: fieldHerb, melon: fieldMelon };
}

function restoreFieldSaveState(state: Partial<FieldSaveState> | null | undefined): void {
  // 旧セーブの crop(育てていた作物)は読み捨てる。在庫だけ保つ。
  fieldVegetable = Math.max(0, Math.floor(Number(state?.vegetable) || 0));
  fieldHerb = Math.max(0, Math.floor(Number(state?.herb) || 0));
  fieldMelon = Math.max(0, Math.floor(Number(state?.melon) || 0));
}

/** 素材を料理の材料として1つ使う。足りなければ false */
function consumeFieldHarvest(kind: 'vegetable' | 'herb' | 'nuts' | 'melon'): boolean {
  if (kind === 'vegetable') {
    if (fieldVegetable <= 0) return false;
    fieldVegetable--;
  } else if (kind === 'herb') {
    if (fieldHerb <= 0) return false;
    fieldHerb--;
  } else if (kind === 'melon') {
    if (fieldMelon <= 0) return false;
    fieldMelon--;
  } else {
    if (compostNuts <= 0) return false;
    compostNuts--;
  }
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}

/** 素材を直接もらう。オアシスの交換・海賊の報酬・どうぐやの購入から呼ぶ。
 * 'nuts' のときは木の実の財布に入る。0以下は無視する。
 * やさいを手に入れたら、やさいスープのレシピをおぼえる
 * (2026/12/06 付け替え: 旧「畑で初めて収穫」→「やさいを初めて手に入れたとき」。
 * unlockRecipe 側で二重解放を防ぐので、入手のたびに呼んでよい) */
function grantFieldHarvest(kind: 'vegetable' | 'herb' | 'nuts' | 'melon', n: number): void {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return;
  if (kind === 'vegetable') fieldVegetable += count;
  else if (kind === 'herb') fieldHerb += count;
  else if (kind === 'melon') fieldMelon += count;
  else compostNuts += count;
  if (kind === 'vegetable' && typeof window.unlockRecipe === 'function') {
    window.unlockRecipe('やさいスープ', 'やさいを手に入れた');
  }
  if (typeof saveGame === 'function') saveGame(false);
}

/** 素材の在庫数。料理の画面などで見せる */
function getFieldHarvestCounts(): { vegetable: number; herb: number; berries: number; nuts: number; melon: number } {
  return { vegetable: fieldVegetable, herb: fieldHerb, berries: compostBerries, nuts: compostNuts, melon: fieldMelon };
}

function isCompostUnlocked(): boolean {
  // ゲーム開始直後は不要な土山で島を狭く見せないよう、ステージ1クリア(島拡張)で開放
  if (typeof getIslandGrowthStageCount === 'function' && getIslandGrowthStageCount() < 1) {
    return false;
  }
  return true;
}

function disposeCompostHillContents(): void {
  while (compostHill.children.length) {
    const child = compostHill.children[0];
    compostHill.remove(child);
    child.traverse((object: any) => {
      object.geometry?.dispose?.();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material: any) => material?.dispose?.());
    });
  }
}

function addCompostMesh(geometry: any, color: number, x: number, y: number, z: number): void {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 1 }));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  compostHill.add(mesh);
}

/** 丘の景色を、保存済みの growth 段階で描く (2026/12/06: 成長の増加は止め、段階は固定) */
function updateCompostHillAppearance(): void {
  disposeCompostHillContents();
  compostHill.visible = isCompostUnlocked();
  if (!compostHill.visible) return;
  const stage = getCompostStage();
  const mound = new THREE.Mesh(
    new THREE.SphereGeometry(0.9, 14, 8),
    new THREE.MeshStandardMaterial({ color: stage === 0 ? 0x8a6743 : 0x71533b, roughness: 1 }),
  );
  mound.scale.set(1.25, 0.38, 0.9);
  mound.position.y = 0.12;
  mound.receiveShadow = true;
  compostHill.add(mound);
  // 丘を囲む素朴な木の杭
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 1.6 - 0.8;
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.045, 0.32, 6),
      new THREE.MeshStandardMaterial({ color: 0x7c5a3c, roughness: 0.9 })
    );
    post.position.set(Math.cos(angle) * 1.15, 0.15, Math.sin(angle) * 0.92);
    post.castShadow = true;
    compostHill.add(post);
  }

  if (stage >= 1) {
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2;
      addCompostMesh(
        new THREE.ConeGeometry(0.07, 0.28 + (i % 3) * 0.04, 5),
        0x4c9a49,
        Math.cos(angle) * 0.62,
        0.28,
        Math.sin(angle) * 0.45,
      );
    }
  }

  if (stage >= 2) {
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      const flower = new THREE.Group();
      flower.position.set(Math.cos(angle) * 0.52, 0.33, Math.sin(angle) * 0.38);
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.022, 0.18, 5),
        new THREE.MeshStandardMaterial({ color: 0x3f7d3c }),
      );
      stem.position.y = 0.08;
      flower.add(stem);
      const bloom = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 8, 6),
        new THREE.MeshStandardMaterial({ color: i % 2 ? 0xffc857 : 0xf58fba }),
      );
      bloom.position.y = 0.19;
      flower.add(bloom);
      compostHill.add(flower);
    }
  }

  if (stage >= 3) {
    addCompostMesh(new THREE.SphereGeometry(0.12, 8, 6), 0xe8756d, -0.38, 0.42, 0.04);
    addCompostMesh(new THREE.SphereGeometry(0.12, 8, 6), 0xd95159, 0.28, 0.43, -0.2);
  }

  if (stage >= 4) {
    addCompostMesh(new THREE.CylinderGeometry(0.11, 0.16, 1.05, 7), 0x80522e, 0, 0.82, -0.03);
    addCompostMesh(new THREE.SphereGeometry(0.63, 10, 8), 0x4a8f48, 0, 1.48, -0.03);
    addCompostMesh(new THREE.SphereGeometry(0.1, 8, 6), 0xe9aa38, -0.34, 1.5, 0.35);
    addCompostMesh(new THREE.SphereGeometry(0.1, 8, 6), 0xe9aa38, 0.31, 1.62, 0.25);
    addCompostMesh(new THREE.SphereGeometry(0.1, 8, 6), 0xe9aa38, 0.05, 1.27, 0.55);
  }
}

function getCompostSaveState(): CompostSaveState {
  return { growth: compostGrowth, berries: compostBerries, nuts: compostNuts };
}

function restoreCompostSaveState(state: Partial<CompostSaveState> | null | undefined): void {
  compostGrowth = Math.max(0, Math.floor(Number(state?.growth) || 0));
  compostBerries = Math.max(0, Math.floor(Number(state?.berries) || 0));
  compostNuts = Math.max(0, Math.floor(Number(state?.nuts) || 0));
  // 旧セーブの festivalFruits(まつりの実り)はここでは読まない。
  // 換金は save.ts のマイグレーションが一回だけ行う。
  updateCompostHillAppearance();
}

updateCompostHillAppearance();
mountCompostHillToIsland();
window.getCompostSaveState = getCompostSaveState;
window.restoreCompostSaveState = restoreCompostSaveState;
window.updateCompostHillAppearance = updateCompostHillAppearance;
window.consumeFieldHarvest = consumeFieldHarvest;
window.grantFieldHarvest = grantFieldHarvest;
window.getFieldSaveState = getFieldSaveState;
window.restoreFieldSaveState = restoreFieldSaveState;
window.getFieldHarvestCounts = getFieldHarvestCounts;
window.mountCompostHillToIsland = mountCompostHillToIsland;
(window as any).compostHill = compostHill;
