/* ---------------------------------------------------------
   island-compost.ts — 素材ストックと丘の景色 (2026/12/06 作り直し)
   「あそぶ・つくる」削減で畑(作付け・肥料・収穫)とおまつりを削除したため、
   このファイルは素材の在庫だけを持つ:
   - 野いちご・木の実 (compost) … 鮮度プレゼント・料理・イベント報酬・
     トレーナー戦・クイズ・101の付与が使う現役の在庫
   - やさい・ハーブ・星くずメロン (field) … 組み合わせ料理の材料。
     入手はどうぐやでの購入とイベント等の付与(grantFieldHarvest)
   堆肥の丘は2026/12/08に要素ごと削除済み。growth 等の旧項目は読み捨てる。
   ファイル名は互換のため island-compost.ts のまま。
--------------------------------------------------------- */
interface CompostSaveState {
  berries: number;
  nuts: number;
  /** 旧セーブ読み捨て用 (2026/12/06): まつりの実り。読み込み時に
   * save.ts が 1個=30コインへ一回だけ換金し、ここには残らない。 */
  festivalFruits?: number;
}

let compostBerries = 0;
let compostNuts = 0;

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
  // 2026/12/11 追加(獲得台帳): 入場中の獲得として記録する
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('berries', '野いちご', count, '🍓');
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

/** 素材を直接もらう。イベント報酬・どうぐやの購入から呼ぶ (2026/12/09: 実りの交換は削除)。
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
  // 2026/12/11 追加(獲得台帳): 素材の獲得を入場中の獲得として記録する
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') {
    const harvestLabels: Record<string, { label: string; icon: string }> = {
      vegetable: { label: 'やさい', icon: '🥬' },
      herb: { label: 'ハーブ', icon: '🌿' },
      melon: { label: '星くずメロン', icon: '🍈' },
      nuts: { label: '木の実', icon: '🌰' },
    };
    const def = harvestLabels[kind];
    if (def) (window as any).recordStageRunItem(`harvest:${kind}`, def.label, count, def.icon);
  }
  if (kind === 'vegetable' && typeof window.unlockRecipe === 'function') {
    window.unlockRecipe('やさいスープ', 'やさいを手に入れた');
  }
  if (typeof saveGame === 'function') saveGame(false);
}

/** 素材の在庫数。料理の画面などで見せる */
function getFieldHarvestCounts(): { vegetable: number; herb: number; berries: number; nuts: number; melon: number } {
  return { vegetable: fieldVegetable, herb: fieldHerb, berries: compostBerries, nuts: compostNuts, melon: fieldMelon };
}

function getCompostSaveState(): CompostSaveState {
  return { berries: compostBerries, nuts: compostNuts };
}

function restoreCompostSaveState(state: Partial<CompostSaveState> | null | undefined): void {
  // 旧セーブの growth(丘の成長)と festivalFruits(まつりの実り)はここでは読まない。
  // festivalFruits の換金は save.ts のマイグレーションが一回だけ行う。
  compostBerries = Math.max(0, Math.floor(Number(state?.berries) || 0));
  compostNuts = Math.max(0, Math.floor(Number(state?.nuts) || 0));
}

window.getCompostSaveState = getCompostSaveState;
window.restoreCompostSaveState = restoreCompostSaveState;
window.consumeFieldHarvest = consumeFieldHarvest;
window.grantFieldHarvest = grantFieldHarvest;
window.getFieldSaveState = getFieldSaveState;
window.restoreFieldSaveState = restoreFieldSaveState;
window.getFieldHarvestCounts = getFieldHarvestCounts;
