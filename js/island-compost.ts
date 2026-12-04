interface CompostSaveState {
  growth: number;
  berries: number;
  nuts: number;
  /** 2026/12/04 追加(イベント連動): イベントステージ(101〜104)のクリア報酬でもらえる共通素材「まつりの実り」。
   * おまつりの特別屋台での交換と、畑の限定作物「星くずメロン」の肥料に使う。旧セーブには無いので復元時は0。 */
  festivalFruits: number;
}

let compostGrowth = 0;
let compostBerries = 0;
let compostNuts = 0;
let compostFestivalFruits = 0;

const COMPOST_STAGE_THRESHOLDS = [0, 1, 3, 6, 10];
const COMPOST_STAGE_NAMES = ['土の丘', '草の丘', '花の丘', '実りのしげみ', '木の実の木'];
const compostHill = new THREE.Group();
// 2026/12/03 変更(cr): 畑の場所。旧位置(6.4, 2.8)はヤシの木(5.6, 2.4)の幹と丘が重なるため、
// 木から離れた東側の空き地へ移した。港の桟橋・釣り桟橋の一本道(西側)からは遠い。
const COMPOST_HILL_POS = { x: 7.0, z: 1.2 };
compostHill.position.set(COMPOST_HILL_POS.x, 0, COMPOST_HILL_POS.z);
// 2026/11/16 変更: たい肥の丘はイベントステージ(実りのオアシス)へ移設するため、島(islandScene)へは追加しない
(window as any).compostHill = compostHill;

function getCompostStage(growth: number = compostGrowth): number {
  let stage = 0;
  COMPOST_STAGE_THRESHOLDS.forEach((threshold, index) => {
    if (growth >= threshold) stage = index;
  });
  return stage;
}

/** 畑で育てる作物 (2026/12/03 追加 cr)。readyGrowth は収穫に必要なたひ肥の数 */
interface FieldCropDef { kind: string; name: string; readyGrowth: number; yieldCount: number; yieldName: string; }
const FIELD_CROPS: FieldCropDef[] = [
  { kind: 'vegetable', name: 'やさい', readyGrowth: 3, yieldCount: 3, yieldName: 'やさい' },
  { kind: 'herb', name: 'ハーブ', readyGrowth: 6, yieldCount: 2, yieldName: 'ハーブ' },
  { kind: 'nuts', name: '木の実', readyGrowth: 10, yieldCount: 3, yieldName: '木の実' },
  // 2026/12/04 追加(イベント連動): 限定作物。肥料「まつりの実り」(イベントステージの報酬素材)が
  // ぴったり合う作物で、他の肥料でも育つが +1 ずつ。収穫物は組み合わせ料理の材料になる。
  { kind: 'melon', name: '星くずメロン', readyGrowth: 8, yieldCount: 2, yieldName: '星くずメロン' },
];
let fieldCrop: string | null = null; // 植えている作物の kind。null は何も植えていない
let fieldVegetable = 0; // 収穫した やさいの数(料理Cで材料になる)
let fieldHerb = 0; // 収穫した ハーブの数(同上)
let fieldMelon = 0; // 収穫した 星くずメロンの数(同上。2026/12/04 追加)

/** 肥料の種類と合う作物 (2026/12/03 追加 cs・堆肥C)。合う肥料は たい肥+2、合わない肥料は +1。
 * どの肥料にも合う作物が1つずつあり、どれか1種類だけが強いということにはならない */
type FieldFertilizerKind = 'fish' | 'berry' | 'nuts' | 'festival';
interface FieldFertilizerDef { kind: FieldFertilizerKind; name: string; bestCrop: string; bestCropName: string; }
const FIELD_FERTILIZERS: FieldFertilizerDef[] = [
  { kind: 'fish', name: '期限切れの魚', bestCrop: 'vegetable', bestCropName: 'やさい' },
  { kind: 'berry', name: '野いちご', bestCrop: 'herb', bestCropName: 'ハーブ' },
  { kind: 'nuts', name: '木の実', bestCrop: 'nuts', bestCropName: '木の実' },
  // 2026/12/04 追加(イベント連動): イベント素材「まつりの実り」も肥料になる。限定作物・星くずメロンにぴったり。
  { kind: 'festival', name: 'まつりの実り', bestCrop: 'melon', bestCropName: '星くずメロン' },
];
/** いま育てている作物に入れた肥料の数(表示用。セーブしない。植え替え・収穫・読み込みで0に戻る) */
let fieldFertilizerUsed: Record<FieldFertilizerKind, number> = { fish: 0, berry: 0, nuts: 0, festival: 0 };
/** 仲間の名前を畑モーダルのボタンに入れるときは共通 escapeHtml を使う (2026/12/04 B-1 で共通化。旧 escapeFieldName は廃止) */

interface FieldSaveState { crop: string | null; vegetable: number; herb: number; melon: number; }

/** たい肥の丘(畑)を島のシーンに置く (2026/12/03 追加 cr)。二重追加しない */
function mountCompostHillToIsland(): void {
  if (typeof islandScene !== 'undefined' && islandScene && !(compostHill as any).parent) {
    islandScene.add(compostHill);
  }
  if (typeof (window as any).registerIslandDynamicObstacle === 'function') {
    (window as any).registerIslandDynamicObstacle('compost-field', COMPOST_HILL_POS.x, COMPOST_HILL_POS.z, 1.0);
  }
}

/** 期限切れの魚の数 (2026/12/03 追加 cr)。肥料に使える分だけ数える */
function countSpoiledFish(): number {
  if (typeof tickFish === 'function') tickFish();
  if (typeof fishStock === 'undefined' || !Array.isArray(fishStock)) return 0;
  if (typeof getFishFreshnessStatus !== 'function' || typeof FRESHNESS_STATUS === 'undefined') return 0;
  let n = 0;
  for (const f of fishStock) {
    if (getFishFreshnessStatus(f) === FRESHNESS_STATUS.SPOILED) n++;
  }
  return n;
}

/** 畑に作物を植える (2026/12/03 追加 cr)。種は無料。たい肥の数はそのまま引き継ぐ */
function plantFieldCrop(kind: string): void {
  const crop = FIELD_CROPS.find(c => c.kind === kind);
  if (!crop) return;
  if (fieldCrop) { showToast('もう育てている作物があるよ'); return; }
  fieldCrop = kind;
  fieldFertilizerUsed = { fish: 0, berry: 0, nuts: 0, festival: 0 };
  renderFieldModal();
  if (typeof saveGame === 'function') saveGame(false);
  showToast(`${crop.name}を植えたよ！ 肥料を入れて育てよう`);
}

/** 畑に肥料を入れる (2026/12/03 追加 cr、2026/12/03 変更 cs・堆肥C)。
 * 肥料の種類で育ち方が変わる。育てている作物に合う肥料は たい肥+2、合わない肥料は +1。
 * 肥料は期限切れの魚・野いちご・木の実の3種類。 */
function addFieldFertilizer(kind: FieldFertilizerKind): void {
  if (!fieldCrop) { showToast('まず作物を植えよう'); return; }
  const crop = FIELD_CROPS.find(c => c.kind === fieldCrop);
  if (!crop) return;
  if (compostGrowth >= crop.readyGrowth) { showToast('もう収穫できるよ！ 先に収穫しよう'); return; }
  const def = FIELD_FERTILIZERS.find(f => f.kind === kind);
  if (!def) return;
  if (kind === 'fish') {
    if (countSpoiledFish() <= 0) { showToast('期限切れの魚が ないよ'); return; }
    const used = (typeof consumeOneFish === 'function')
      ? consumeOneFish('eat', (typeof FRESHNESS_STATUS !== 'undefined' ? FRESHNESS_STATUS.SPOILED : undefined))
      : null;
    if (!used) { showToast('期限切れの魚が ないよ'); return; }
  } else if (kind === 'berry') {
    if (compostBerries <= 0) { showToast('野いちごが ないよ'); return; }
    compostBerries--;
  } else if (kind === 'festival') {
    // 2026/12/04 追加(イベント連動): イベント素材「まつりの実り」を肥料にする。
    if (compostFestivalFruits <= 0) { showToast('まつりの実りが ないよ（イベントステージのクリア報酬だよ）'); return; }
    compostFestivalFruits--;
  } else {
    if (compostNuts <= 0) { showToast('木の実が ないよ'); return; }
    compostNuts--;
  }
  const matched = def.bestCrop === fieldCrop;
  const gain = matched ? 2 : 1;
  compostGrowth += gain;
  fieldFertilizerUsed[kind]++;
  updateCompostHillAppearance();
  renderFieldModal();
  if (typeof SFX !== 'undefined' && typeof SFX.save === 'function') SFX.save();
  if (typeof saveGame === 'function') saveGame(false);
  showToast(matched ? `${def.name}は ${crop.name}にぴったり！ たい肥 +${gain}こ` : `肥料を入れたよ！ たい肥 +${gain}こ`);
}

/** 野いちごを1つ使う (2026/12/03 追加・釣り大会)。プレゼント用。足りなければ false */
function spendCompostBerries(n = 1): boolean {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return true;
  if (compostBerries < count) return false;
  compostBerries -= count;
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}
window.spendCompostBerries = spendCompostBerries;

/** 野いちごを増やす (2026/12/03 追加 de・仲良し2人組のごほうび用)。0以下は無視する */
function addCompostBerries(n = 1): void {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return;
  compostBerries += count;
  if (typeof saveGame === 'function') saveGame(false);
}
window.addCompostBerries = addCompostBerries;

/** まつりの実りを増やす (2026/12/04 追加・イベント連動)。イベントステージのクリア報酬と
 * おまつりのスタンプ報酬から呼ぶ。0以下は無視する */
function addFestivalFruits(n = 1): void {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return;
  compostFestivalFruits += count;
  if (typeof saveGame === 'function') saveGame(false);
}
window.addFestivalFruits = addFestivalFruits;

/** まつりの実りを使う (2026/12/04 追加・イベント連動)。特別屋台の交換用。足りなければ false */
function spendFestivalFruits(n = 1): boolean {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return true;
  if (compostFestivalFruits < count) return false;
  compostFestivalFruits -= count;
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}
window.spendFestivalFruits = spendFestivalFruits;

/** まつりの実りの所持数 (2026/12/04 追加・イベント連動)。表示用 */
function getFestivalFruitCount(): number {
  return compostFestivalFruits;
}
window.getFestivalFruitCount = getFestivalFruitCount;

/** 木の実を1つ使う (2026/12/03 追加・釣り大会)。プレゼント用。足りなければ false */
function spendCompostNuts(n = 1): boolean {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return true;
  if (compostNuts < count) return false;
  compostNuts -= count;
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}
window.spendCompostNuts = spendCompostNuts;

/** 畑の作物を収穫する (2026/12/03 追加 cr)。収穫したら必要なたい肥だけ引いて、また植えられる */
function harvestFieldCrop(): void {
  const crop = FIELD_CROPS.find(c => c.kind === fieldCrop);
  if (!crop) { showToast('植えている作物が ないよ'); return; }
  if (compostGrowth < crop.readyGrowth) {
    showToast(`まだ育っているよ（たい肥 ${compostGrowth}こ / ${crop.readyGrowth}こ）`);
    return;
  }
  if (crop.kind === 'vegetable') fieldVegetable += crop.yieldCount;
  else if (crop.kind === 'herb') fieldHerb += crop.yieldCount;
  else if (crop.kind === 'melon') fieldMelon += crop.yieldCount;
  else if (crop.kind === 'nuts') compostNuts += crop.yieldCount;
  fieldCrop = null;
  // 2026/12/03 修正(小バグ): 収穫で余ったたい肥を捨てない。必要な分だけ引く。
  // 以前は 0 に戻していたため、必要量を超えて入れたぶんが消えていた。
  compostGrowth = Math.max(0, compostGrowth - crop.readyGrowth);
  fieldFertilizerUsed = { fish: 0, berry: 0, nuts: 0, festival: 0 };
  updateCompostHillAppearance();
  renderFieldModal();
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
  if (typeof saveGame === 'function') saveGame(false);
  // 2026/12/03 追加(料理B): はじめて収穫したら、やさいスープのレシピをおぼえる
  if (typeof window.unlockRecipe === 'function') window.unlockRecipe('やさいスープ', 'はじめての収穫');
  showToast(`${crop.yieldName}を ${crop.yieldCount}こ収穫したよ！ 料理の画面で見られるよ`);
  // 2026/12/04 追加(イベント連動): 星くずメロンを収穫したら、メロンの豆知識も添える(食べる・学ぶの軸)。
  if (crop.kind === 'melon' && typeof (window as any).getMonsterKnowledgeLine === 'function') {
    const line = (window as any).getMonsterKnowledgeLine('星くずメロン', 'dex');
    if (line) showToast(line);
  }
}

function getFieldSaveState(): FieldSaveState {
  return { crop: fieldCrop, vegetable: fieldVegetable, herb: fieldHerb, melon: fieldMelon };
}

function restoreFieldSaveState(state: Partial<FieldSaveState> | null | undefined): void {
  const kind = (typeof state?.crop === 'string') ? state.crop : null;
  fieldCrop = FIELD_CROPS.some(c => c.kind === kind) ? kind : null;
  fieldVegetable = Math.max(0, Math.floor(Number(state?.vegetable) || 0));
  fieldHerb = Math.max(0, Math.floor(Number(state?.herb) || 0));
  // 2026/12/04 追加(イベント連動): 星くずメロンの在庫。旧セーブには無いので0。
  fieldMelon = Math.max(0, Math.floor(Number(state?.melon) || 0));
  fieldFertilizerUsed = { fish: 0, berry: 0, nuts: 0, festival: 0 };
  // 2026/12/03 変更(小バグ・畑の余りたい肥): 作物なしでもたい肥を0に戻さない。
  // 以前は「肥料>0・作物なしは迂回ルートでしか起きない」として0に戻していたが、
  // 収穫で余ったたい肥(必要な分だけ引いた残り)も作物なしで残るようになったため、
  // ここで0に戻すと余りがロードで消えてしまう。迂回ルート自体はバグ修正の弾・I5で
  // 塞いである(肥料を増やす3経路はすべて作物ありのときだけ)ので、0戻しは不要。
  // 旧セーブに迂回でたまった肥料が残っていても、一度きりのぶんで増え続けることはない。
  renderFieldModal();
}

/** いま作物を植えているかどうか (2026/12/03 追加(バグ修正の弾・I5)。
 * 海賊・おまつりの肥料ボーナスが、作物の有無を見るときに使う) */
function isFieldCropPlanted(): boolean {
  return !!fieldCrop;
}

/** 畑の収穫物を料理の材料として1つ使う (2026/12/03 追加 cs・料理C)。足りなければ false */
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

/** 作物の栄養 (2026/12/03 追加 ct)。組み合わせ料理の材料の栄養(island-life.ts の COMBO_INGREDIENTS)と同じ対応。
 * 畑で育てる作物と、おまつりで「わたす」栄養の相性を見るときに使う */
const FIELD_CROP_NUTRIENTS: Record<string, Nutrient> = { vegetable: 'vitamin', herb: 'mineral', nuts: 'fat', melon: 'carb' };

/** 畑の収穫物を直接もらう (2026/12/03 追加 ct・海賊C/おまつりC)。
 * オアシスの交換や海賊の報酬、おまつりの実り交換から呼ぶ。畑で育てなくても材料が手に入る。
 * 'nuts' のときは木の実の財布に入る(畑で収穫したときと同じ扱い)。0以下は無視する */
function grantFieldHarvest(kind: 'vegetable' | 'herb' | 'nuts' | 'melon', n: number): void {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return;
  if (kind === 'vegetable') fieldVegetable += count;
  else if (kind === 'herb') fieldHerb += count;
  else if (kind === 'melon') fieldMelon += count;
  else compostNuts += count;
  if (typeof saveGame === 'function') saveGame(false);
}

/** いま育てている作物の情報 (2026/12/03 追加 ct・おまつりC)。
 * おまつりで「わたす」栄養と畑の作物の相性を見るときに使う。植えていないときは null */
function getFieldCropInfo(): { kind: string; name: string; nutrient: Nutrient } | null {
  const crop = FIELD_CROPS.find(c => c.kind === fieldCrop);
  if (!crop) return null;
  return { kind: crop.kind, name: crop.name, nutrient: FIELD_CROP_NUTRIENTS[crop.kind] || 'vitamin' };
}

/** たい肥を増やす (2026/12/03 追加 ct・おまつりC)。
 * おまつりで「わたす」栄養が畑の作物の栄養と合ったときのごほうび。丘の見た目も更新する */
function addCompostGrowth(n: number): void {
  const count = Math.max(0, Math.floor(n));
  if (count <= 0) return;
  // 2026/12/03 修正(バグ修正の弾・I5): 作物を植えていないときは肥料をためない。
  // addFieldFertilizer() にはガードがあるが、ここは迂回していたので、あとで植えると即収穫になっていた。
  if (!fieldCrop) return;
  compostGrowth += count;
  updateCompostHillAppearance();
  if (typeof saveGame === 'function') saveGame(false);
}

/** 期限切れの仲間を畑の肥料にする (2026/12/03 追加 cs・堆肥C)。
 * おまつりの「おすそわけ」(スタンプ＋栄養)とは別の使い道で、畑のモーダルからだけ選べる。
 * ボックスのボタンやおすそわけの挙動は触らない。仲間1体で たい肥+2。
 * (旧 compostBoxMember(+1ルート)は 2026/12/03 に削除。肥料にする経路はこれ1つだけ) */
function addFieldCompanionFertilizer(boxIndex: number): void {
  // 2026/12/03 修正(バグ修正の弾・I5): 作物を植えていないときは肥料にしない。
  // 確認を出す前に弾く(確認のあとで植えていないことが分かると、仲間を失うだけになるため)。
  if (!fieldCrop) {
    showToast('まず作物を植えよう');
    return;
  }
  const fighter = (typeof box !== 'undefined' && Array.isArray(box)) ? box[boxIndex] : undefined;
  if (!fighter || !isCompostEligible(fighter)) {
    showToast('たい肥にできるのは 消費期限が切れた仲間だけだよ');
    if (typeof renderBoxRoster === 'function') renderBoxRoster();
    return;
  }
  const name = fighter.name;
  openConfirmDialog({
    message: `${name}を たい肥にして、丘を育てる？ この仲間はボックスからいなくなるよ。たい肥+2こになるよ。`,
    yesLabel: 'たい肥にする',
    noLabel: 'やめる',
    onYes: () => {
      const currentIndex = box.indexOf(fighter);
      if (currentIndex < 0 || !isCompostEligible(fighter)) {
        showToast('この仲間は もう たい肥にできないよ');
        return;
      }
      // 2026/12/03 修正(バグ修正の弾・I5): 実行時にも作物の有無を見る(念のため)。
      if (!fieldCrop) {
        showToast('まず作物を植えよう');
        return;
      }
      box.splice(currentIndex, 1);
      compostGrowth += 2;
      const stage = getCompostStage();
      if (stage >= 2) compostBerries++;
      if (stage >= 3) compostNuts++;
      updateCompostHillAppearance();
      renderFieldModal();
      showToast(`${name}が丘の栄養になった！ たい肥+2こ`);
      if (typeof SFX !== 'undefined') SFX.save?.();
      if (typeof saveGame === 'function' && !saveGame(false)) {
        showToast('丘は育ったけれど、セーブに しっぱいしました…');
      }
      if (typeof renderBoxRoster === 'function') renderBoxRoster();
    },
  });
}

/** 畑の収穫物の数 (2026/12/03 追加 cr)。料理の画面で「畑の収穫物」として見せる */
function getFieldHarvestCounts(): { vegetable: number; herb: number; berries: number; nuts: number; melon: number; festivalFruits: number } {
  return { vegetable: fieldVegetable, herb: fieldHerb, berries: compostBerries, nuts: compostNuts, melon: fieldMelon, festivalFruits: compostFestivalFruits };
}

function isCompostUnlocked(): boolean {
  // 2026/11/09 調整: ゲーム開始直後は不要な土山で島を狭く見せないよう、ステージ1クリア(島拡張)で開放
  if (typeof getIslandGrowthStageCount === 'function' && getIslandGrowthStageCount() < 1) {
    return false;
  }
  return true;
}

function isCompostEligible(fighter: Fighter | null | undefined): fighter is Fighter {
  return !!fighter
    && box.includes(fighter)
    && !party.includes(fighter)
    && !fighter.isTrainer
    && !fighter.isGuestNPC
    && !fighter.isDrawnAlly
    && typeof isFreshnessTarget === 'function'
    && isFreshnessTarget(fighter)
    && getDeadlineType(fighter) === 'use'
    && getFreshnessStatus(fighter) === FRESHNESS_STATUS.SPOILED;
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
  // たい肥場を囲む素朴な木の杭 (菜園・たい肥場らしさを演出)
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

function renderFieldModal(): void {
  const modal = document.getElementById('field-modal');
  if (!modal) return;
  const stage = getCompostStage();
  const status = document.getElementById('field-stage');
  const progress = document.getElementById('field-progress');
  const progressTrack = document.querySelector<HTMLElement>('.field-progress-track');
  const next = document.getElementById('field-next');
  const cropEl = document.getElementById('field-crop');
  const fertEl = document.getElementById('field-fertilizer');
  const stock = document.getElementById('field-stock');
  if (status) status.textContent = `${COMPOST_STAGE_NAMES[stage]}　たい肥 ${compostGrowth}こ`;
  if (progress) {
    const start = COMPOST_STAGE_THRESHOLDS[stage] ?? 0;
    const end = COMPOST_STAGE_THRESHOLDS[stage + 1];
    const percentage = end === undefined ? 100 : Math.round(((compostGrowth - start) / (end - start)) * 100);
    progress.textContent = end === undefined
      ? '丘は すっかり育ったよ。たい肥をつづけると 木の実が手に入るよ。'
      : `つぎの成長まで あと${Math.max(0, end - compostGrowth)}こ`;
    if (progressTrack) {
      progressTrack.setAttribute('aria-valuenow', String(percentage));
      progressTrack.style.setProperty('--progress', `${percentage}%`);
    }
  }
  if (next) next.textContent = stage >= 4 ? '木の実の木が実っているよ' : `つぎは「${COMPOST_STAGE_NAMES[stage + 1]}」に育つよ`;
  const crop = FIELD_CROPS.find(c => c.kind === fieldCrop);
  if (cropEl) {
    if (!crop) {
      cropEl.innerHTML = '<div class="field-hint">何も植えていないよ。育てる作物をえらんでね。</div>' +
        FIELD_CROPS.map(c => `<button class="btn field-plant-btn" onclick="plantFieldCrop('${c.kind}')">${c.name}を植える（たい肥${c.readyGrowth}こで収穫）</button>`).join('');
    } else {
      const ready = compostGrowth >= crop.readyGrowth;
      cropEl.innerHTML = `<div class="field-hint">${crop.name}を育てているよ（たい肥 ${compostGrowth}こ / ${crop.readyGrowth}こ）</div>` +
        (ready
          ? `<button class="btn field-harvest-btn" onclick="harvestFieldCrop()">${crop.yieldName}を ${crop.yieldCount}こ収穫する</button>`
          : `<button class="btn" disabled>あと${crop.readyGrowth - compostGrowth}この肥料で収穫できるよ</button>`);
    }
  }
  if (fertEl) {
    const spoiled = countSpoiledFish();
    const canFeed = !!crop && compostGrowth < crop.readyGrowth;
    const hint = !crop ? 'まず作物を植えよう' : (compostGrowth >= crop.readyGrowth ? '収穫できるよ！ 先に収穫しよう' : '肥料の種類で育ち方が変わるよ。合う肥料は たい肥+2、合わない肥料は +1。');
    const stocks: Record<FieldFertilizerKind, number> = { fish: spoiled, berry: compostBerries, nuts: compostNuts, festival: compostFestivalFruits };
    const stockText: Record<FieldFertilizerKind, string> = { fish: `あと${spoiled}匹`, berry: `${compostBerries}こ`, nuts: `${compostNuts}こ`, festival: `${compostFestivalFruits}こ` };
    fertEl.innerHTML = `<div class="field-hint">${hint}</div>` +
      `<div class="field-match-note">魚→やさい・野いちご→ハーブ・木の実→木の実・まつりの実り→星くずメロンが育ちやすいよ</div>` +
      (crop ? `<div class="field-hint">いま入れた肥料: 魚${fieldFertilizerUsed.fish}・野いちご${fieldFertilizerUsed.berry}・木の実${fieldFertilizerUsed.nuts}・まつりの実り${fieldFertilizerUsed.festival}</div>` : '') +
      FIELD_FERTILIZERS.map(f => `<button class="btn field-fertilizer-btn" ${canFeed && stocks[f.kind] > 0 ? '' : 'disabled'} onclick="addFieldFertilizer('${f.kind}')">${f.name}を入れる（${stockText[f.kind]}）</button>`).join('') +
      renderFieldCompanionHtml();
  }
  if (stock) stock.textContent = `野いちご ${compostBerries}こ　木の実 ${compostNuts}こ　やさい ${fieldVegetable}こ　ハーブ ${fieldHerb}こ　星くずメロン ${fieldMelon}こ　まつりの実り ${compostFestivalFruits}こ`;
}

/** 畑のモーダルに出す、期限切れの仲間の肥料化の行 (2026/12/03 追加 cs・堆肥C)。
 * おまつりの「おすそわけ」とは別ルート。対象がいないときは出さない */
function renderFieldCompanionHtml(): string {
  // 2026/12/03 修正(バグ修正の弾・I5): 作物を植えていないときは、肥料化の行を出さない。
  if (!fieldCrop) return '';
  if (typeof box === 'undefined' || !Array.isArray(box)) return '';
  const targets = box.map((f, i) => ({ f, i })).filter(({ f }) => {
    try { return isCompostEligible(f); } catch (e) { return false; }
  });
  if (targets.length === 0) return '';
  return '<div class="field-hint">期限切れの仲間も肥料にできるよ（たい肥+2。おすそわけとは別だよ）</div>' +
    targets.map(({ f, i }) => `<button class="btn field-fertilizer-btn" onclick="addFieldCompanionFertilizer(${i})">${escapeHtml(f.name)}を たい肥にする</button>`).join('');
}

function openFieldModal(): void {
  const modal = document.getElementById('field-modal');
  if (!modal) return;
  playScreenTransition('compost', () => {
    renderFieldModal();
    modal.style.display = 'flex';
    modal.classList.remove('is-entering');
    void modal.offsetWidth;
    modal.classList.add('is-entering');
    window.setTimeout(() => modal.classList.remove('is-entering'), 1100);
  });
}

function getCompostSaveState(): CompostSaveState {
  return { growth: compostGrowth, berries: compostBerries, nuts: compostNuts, festivalFruits: compostFestivalFruits };
}

function restoreCompostSaveState(state: Partial<CompostSaveState> | null | undefined): void {
  compostGrowth = Math.max(0, Math.floor(Number(state?.growth) || 0));
  compostBerries = Math.max(0, Math.floor(Number(state?.berries) || 0));
  compostNuts = Math.max(0, Math.floor(Number(state?.nuts) || 0));
  // 2026/12/04 追加(イベント連動): まつりの実り。旧セーブには無いので0。
  compostFestivalFruits = Math.max(0, Math.floor(Number(state?.festivalFruits) || 0));
  updateCompostHillAppearance();
  renderFieldModal();
}

updateCompostHillAppearance();
mountCompostHillToIsland();
document.getElementById('btn-open-field')?.addEventListener('click', openFieldModal);
document.getElementById('btn-field-close')?.addEventListener('click', () => {
  const modal = document.getElementById('field-modal');
  if (modal) {
    modal.classList.remove('is-entering');
    modal.style.display = 'none';
  }
});
// 2026/12/03 整理(E-06/Q-04): window.isCompostEligible にはまずこの関数を入れる。
// 読み込み順で後の festival-stage.ts が、条件は同一で typeof ガード付きの防御版
// (isFestivalShareEligible) で上書きするのが意図した姿。内部の判定はこの関数を使い続ける。
window.isCompostEligible = isCompostEligible;
// 2026/12/03 削除(小バグ・整理): 旧 compostBoxMember(+1ルート)は消した。
// window.compostBoxMember はおまつり版(shareBoxMemberToFestival、festival-stage.ts)が担う。
window.getCompostSaveState = getCompostSaveState;
window.restoreCompostSaveState = restoreCompostSaveState;
window.updateCompostHillAppearance = updateCompostHillAppearance;
window.openFieldModal = openFieldModal;
window.openCompostModal = openFieldModal; // 旧名の互換。開けなかった旧モーダルの代わりに畑を開く
window.plantFieldCrop = plantFieldCrop;
window.addFieldFertilizer = addFieldFertilizer;
window.consumeFieldHarvest = consumeFieldHarvest;
window.grantFieldHarvest = grantFieldHarvest;
window.getFieldCropInfo = getFieldCropInfo;
window.isFieldCropPlanted = isFieldCropPlanted;
window.addCompostGrowth = addCompostGrowth;
window.addFieldCompanionFertilizer = addFieldCompanionFertilizer;
window.harvestFieldCrop = harvestFieldCrop;
window.getFieldSaveState = getFieldSaveState;
window.restoreFieldSaveState = restoreFieldSaveState;
window.getFieldHarvestCounts = getFieldHarvestCounts;
window.mountCompostHillToIsland = mountCompostHillToIsland;
(window as any).compostHill = compostHill;
