/* 島で暮らす仲間と料理システム (2026/10/22) */
interface IslandLifeResident { fighter: Fighter; model: any; home: { x: number; z: number }; target: { x: number; z: number }; wait: number; phase: number; }
interface IslandMeal { name: string; description: string; atkMult: number; poisonResist: number; critBonus: number; uses: number; nutrient?: Nutrient; }

const islandResidents: IslandLifeResident[] = [];
let cookedMeals: IslandMeal[] = [];
let activeIslandMeal: IslandMeal | null = null;
// 2026/11/18 作り直し: 料理はそれぞれ「栄養」を1つ持つ。出発時におべんとうを食べると、その栄養が胃袋に入り、
// 戦闘の総攻撃(連携攻撃)で消費できる。5種類の栄養(炎・水・自然・闇・光)に1つずつ対応している。
const MEAL_RECIPES: IslandMeal[] = [
  { name: 'ぽかぽかおべんとう', description: '攻撃力が20%アップ', atkMult: 1.2, poisonResist: 0, critBonus: 0, uses: 1, nutrient: 'protein' },
  { name: 'やさいスープ', description: '食中毒に強くなる', atkMult: 1, poisonResist: 0.5, critBonus: 0, uses: 1, nutrient: 'vitamin' },
  { name: 'キラキラおにぎり', description: '会心率が15%アップ', atkMult: 1, poisonResist: 0, critBonus: 0.15, uses: 1, nutrient: 'carb' },
  { name: 'バターさかなソテー', description: '攻撃力10%・会心率5%アップ', atkMult: 1.1, poisonResist: 0, critBonus: 0.05, uses: 1, nutrient: 'fat' },
  { name: 'うみのミネラルしる', description: '食中毒に少し強く、攻撃力5%アップ', atkMult: 1.05, poisonResist: 0.3, critBonus: 0, uses: 1, nutrient: 'mineral' },
];
let cookingTab: 'make' | 'bento' = 'make';
function getMealNutrientText(meal: IslandMeal): string {
  if (!meal.nutrient) return '';
  const nName = (typeof NUTRIENT_NAMES !== 'undefined' && NUTRIENT_NAMES[meal.nutrient]) || meal.nutrient;
  const el = (typeof NUTRIENT_ALLOUT_ELEMENT !== 'undefined') ? NUTRIENT_ALLOUT_ELEMENT[meal.nutrient] : undefined;
  const elName = el ? ((typeof ELEMENT_NAMES !== 'undefined' && ELEMENT_NAMES[el]) || el) : '';
  return elName ? `${nName} → ${elName}の連携攻撃` : nName;
}
function escapeMealText(v: string): string { return v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c)); }

function islandLifeRandomTarget(home: { x: number; z: number }) { const a = Math.random() * Math.PI * 2; const r = 1.2 + Math.random() * 3.2; return { x: home.x + Math.cos(a) * r, z: home.z + Math.sin(a) * r }; }
function islandLifeBuildModel(fighter: Fighter): any | null {
  const ref: any = fighter.typeRef; if (!ref) return null;
  const build = fighter.evolved && ref.evolvedBuild ? ref.evolvedBuild : ref.build;
  if (typeof build !== 'function') return null;
  const model = build({ ally: true });
  // 2026/11/04 調整: config.ts の ISLAND_RESIDENT_SCALE を使う
  // 2026/11/04 変更: 一律倍率をやめ、素の高さに応じてゆるくそろえる(config.ts companionScaleFor)。測れないときだけ ISLAND_RESIDENT_SCALE を使う
  const s = typeof companionScaleFor === 'function' ? companionScaleFor(model, 'island') : (typeof ISLAND_RESIDENT_SCALE !== 'undefined' ? ISLAND_RESIDENT_SCALE : 0.48);
  model.scale.set(s, s, s); return model;
}
function islandLifeDisposeModel(model: any) { model?.traverse((obj: any) => { if (obj.geometry) obj.geometry.dispose(); if (obj.material) (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((m: any) => m.dispose?.()); }); }
function syncIslandResidents() {
  const current = (typeof party !== 'undefined' ? party : []).slice(0, 12);
  for (let i = islandResidents.length - 1; i >= 0; i--) { const resident = islandResidents[i]!; if (!current.includes(resident.fighter)) { islandScene.remove(resident.model); islandLifeDisposeModel(resident.model); islandResidents.splice(i, 1); } }
  current.forEach((fighter: Fighter, index: number) => {
    if (islandResidents.some(r => r.fighter === fighter)) return;
    const model = islandLifeBuildModel(fighter); if (!model) return;
    const home = { x: -3.4 + (index % 4) * 2.2, z: 2.6 + Math.floor(index / 4) * 1.5 };
    model.position.set(home.x, 0, home.z); model.rotation.y = Math.random() * Math.PI * 2; islandScene.add(model);
    islandResidents.push({ fighter, model, home, target: islandLifeRandomTarget(home), wait: Math.random() * 2, phase: Math.random() * 10 });
  });
}
function updateIslandLife(dt: number) {
  syncIslandResidents(); const now = performance.now();
  islandResidents.forEach(r => { r.wait -= dt; const dx = r.target.x - r.model.position.x; const dz = r.target.z - r.model.position.z; const d = Math.hypot(dx, dz);
    if (r.wait <= 0) { if (d < 0.15) { r.target = islandLifeRandomTarget(r.home); r.wait = 0.7 + Math.random() * 2.5; } else { r.model.position.x += dx / d * 0.45 * dt; r.model.position.z += dz / d * 0.45 * dt; r.model.rotation.y = Math.atan2(dx, dz); } }
    r.model.position.y = Math.sin(now / 390 + r.phase) * 0.045;
  });
}
function getCookingMaterialCount() { return typeof fishFoodCount === 'number' ? fishFoodCount : 0; }
function renderActiveMealStatus() {
  const status = document.getElementById('island-meal-status');
  if (!status) return;
  if (!activeIslandMeal) {
    status.textContent = '未作成';
    status.className = 'island-menu-badge';
    status.removeAttribute('title');
    return;
  }
  status.textContent = `準備中 ${activeIslandMeal.uses}食`;
  status.className = 'island-menu-badge ready';
  status.title = `${activeIslandMeal.name}：${activeIslandMeal.description}`;
}
function setCookingFlowPhase(phase: number) {
  const flow = document.getElementById('cooking-flow');
  if (!flow) return;
  flow.dataset.phase = String(phase);
}
function setCookingTab(tab: 'make' | 'bento') {
  cookingTab = tab;
  renderCookingModal();
  setCookingButtonsDisabled(false);
}
function renderCookingModal() {
  const list = document.getElementById('cooking-list'); const status = document.getElementById('cooking-status'); if (!list || !status) return;
  const animation = document.getElementById('cooking-animation');
  const burst = document.getElementById('cooking-burst');
  const result = document.getElementById('cooking-result');
  const speech = document.getElementById('cooking-speech');
  if (animation) { animation.className = ''; animation.style.display = ''; }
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
  const bentoTabCount = document.getElementById('cooking-tab-bento-count'); if (bentoTabCount) bentoTabCount.textContent = String(cookedMeals.length);
  renderActiveMealStatus();
  if (cookingTab === 'bento') {
    status.textContent = cookedMeals.length > 0 ? `もっているおべんとう ${cookedMeals.length}こ　出発すると「食べる」ぶんに ✓` : 'まだ おべんとうが ないよ';
    list.innerHTML = cookedMeals.length === 0
      ? '<div class="cooking-empty">「つくる」で 魚をつかって おべんとうを作ろう。<br>食べると 栄養が胃袋に入って、戦闘の総攻撃で使えるよ。</div>'
      : cookedMeals.map((m, i) => `<button class="cooking-bento${m === activeIslandMeal ? ' is-next' : ''}" data-bento="${i}" aria-pressed="${m === activeIslandMeal}"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>${escapeMealText(m.name)}${m === activeIslandMeal ? '<b class="cooking-next-tag">つぎに食べる</b>' : ''}</span><span class="cooking-recipe-desc">${escapeMealText(m.description)}　のこり ${m.uses}食</span>${m.nutrient ? `<span class="cooking-recipe-nutrient nutrition-${m.nutrient}">${escapeMealText(getMealNutrientText(m))}</span>` : ''}</button>`).join('');
    list.querySelectorAll<HTMLButtonElement>('.cooking-bento').forEach(b => b.addEventListener('click', () => {
      const meal = cookedMeals[Number(b.dataset.bento)]; if (!meal) return;
      activeIslandMeal = meal; (window as any).cookingBuff = meal; renderCookingModal();
    }));
    return;
  }
  status.textContent = `材料: 魚 ${typeof fishFoodCount === 'number' ? fishFoodCount : 0}匹（1品につき1匹）　料理当番: ${typeof party !== 'undefined' ? party.length : 0}体`;
  list.innerHTML = MEAL_RECIPES.map((r, i) => `<button class="cooking-recipe" data-recipe="${i}"><span class="cooking-recipe-name"><span class="cooking-recipe-mark" aria-hidden="true"></span>${r.name}</span><span class="cooking-recipe-desc">${r.description}</span>${r.nutrient ? `<span class="cooking-recipe-nutrient nutrition-${r.nutrient}">${escapeMealText(getMealNutrientText(r))}</span>` : ''}</button>`).join('');
  list.querySelectorAll<HTMLButtonElement>('.cooking-recipe').forEach(b => b.addEventListener('click', () => cookMeal(Number(b.dataset.recipe))));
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
    window.setTimeout(() => modal.classList.remove('is-entering'), 900);
  });
}
function closeCookingModal() { closeModal('cooking-modal'); }
function setCookingButtonsDisabled(disabled: boolean) {
  const noMaterial = getCookingMaterialCount() <= 0;
  document.querySelectorAll<HTMLButtonElement>('.cooking-recipe').forEach(b => { b.disabled = disabled || noMaterial; });
  const close = document.getElementById('btn-cooking-close') as HTMLButtonElement | null;
  if (close) close.disabled = disabled;
}
function setCookingDishVisual(index: number) {
  const a = document.getElementById('cooking-ingredient-a');
  const b = document.getElementById('cooking-ingredient-b');
  const c = document.getElementById('cooking-ingredient-c');
  const potIcon = document.getElementById('cooking-pot-icon');
  const pot = document.getElementById('cooking-pot');
  const animation = document.getElementById('cooking-animation');
  if (!a || !b || !c || !potIcon || !pot || !animation) return;
  const visuals = ([
    ['魚', '根菜', '香草', 'おむすび'],
    ['葉もの', '根菜', 'だし', 'スープ'],
    ['ごはん', '木の実', '花の香り', '炊きこみ'],
  ][index] || ['魚', '根菜', '香草', '煮込み']);
  a.textContent = visuals[0] ?? null; b.textContent = visuals[1] ?? null; c.textContent = visuals[2] ?? null;
  pot.dataset.dish = visuals[3] ?? '';
  potIcon.setAttribute('aria-label', `${visuals[3]}の鍋`);
  animation.dataset.recipe = String(index);
}
function playCookingAnimation(recipe: IslandMeal, recipeIndex: number, done: () => void) {
  const modal = document.getElementById('cooking-modal');
  const animation = document.getElementById('cooking-animation');
  const list = document.getElementById('cooking-list');
  const text = document.getElementById('cooking-animation-text');
  const result = document.getElementById('cooking-result');
  const burst = document.getElementById('cooking-burst');
  const speech = document.getElementById('cooking-speech');
  if (!animation || !list || !text || !result || !burst) { done(); return; }
  setCookingButtonsDisabled(true);
  setCookingFlowPhase(2);
  setCookingDishVisual(recipeIndex);
  list.style.display = 'none';
  modal?.classList.add('is-cooking-scene');
  animation.classList.add('show');
  window.playIslandPlayerCookingAnimation?.();
  result.textContent = '';
  if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
  text.textContent = '食材を いれて……'; if (speech) speech.textContent = 'いっくよー！';
  window.setTimeout(() => { text.textContent = 'まぜまぜ中……'; if (speech) speech.textContent = 'ぐるぐる まぜまぜ！'; animation.classList.add('mixing'); }, 650);
  window.setTimeout(() => { text.textContent = 'いい におい！'; if (speech) speech.textContent = 'わぁ……いい におい！'; burst.classList.add('show'); if (typeof SFX !== 'undefined' && typeof SFX.gacha === 'function') SFX.gacha(); }, 1900);
  window.setTimeout(() => {
    text.textContent = 'できあがり！'; if (speech) speech.textContent = 'できたーっ！'; result.textContent = `${recipe.name}　${recipe.description}`; if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
    animation.classList.add('complete'); setCookingFlowPhase(3);
  }, 2750);
  window.setTimeout(() => {
    done();
  }, 3800);
}
function cookMeal(index: number) {
  if (getCookingMaterialCount() <= 0) { showToast('魚の材料が たりません…'); return; }
  const recipe = MEAL_RECIPES[index]; if (!recipe) return;
  playCookingAnimation(recipe, index, () => {
    // 2026/11/26 修正: fishFoodCount は fishStock から作る「数だけの写し」(island-fishing.ts)。
    // 以前は fishFoodCount-- だけで在庫(fishStock)を減らしておらず、次に魚を釣る・食べる・ロードして
    // syncFishCounts() が走ると、料理に使ったはずの魚が復活していた。在庫から1匹取り出して消費する。
    if (typeof consumeOneFish === 'function') {
      consumeOneFish('eat');
    } else if (typeof fishFoodCount === 'number' && fishFoodCount > 0) {
      fishFoodCount--; // 保険(在庫の部品が読み込まれていない環境)
    }
    if (typeof updateFishUI === 'function') updateFishUI();
    const meal = { ...recipe }; cookedMeals.push(meal); activeIslandMeal = meal; (window as any).cookingBuff = meal;
    renderActiveMealStatus();
    showToast(`${meal.name}が できた！ 出発すると おべんとうを食べます`); closeCookingModal(); if (typeof saveGame === 'function') saveGame(false);
  });
}
function consumeActiveMeal() {
  if (!activeIslandMeal) return;
  const meal = activeIslandMeal;
  playMealEatAnimation(meal);
  // おべんとうの栄養を胃袋へ入れる(総攻撃で消費できる)
  if (meal.nutrient && typeof addNutrient === 'function') addNutrient(meal.nutrient);
  meal.uses--;
  if (meal.uses <= 0) { cookedMeals = cookedMeals.filter(m => m !== meal); activeIslandMeal = cookedMeals[0] || null; (window as any).cookingBuff = activeIslandMeal; }
  renderActiveMealStatus();
}
function playMealEatAnimation(meal: IslandMeal) {
  if (typeof window.playFighterEatAnimation === 'function') {
    window.playFighterEatAnimation(meal.name, meal.description);
  } else if (typeof SFX !== 'undefined' && typeof SFX.eat === 'function') {
    SFX.eat();
  }
}
function getCookingSaveState() { return { cookedMeals: cookedMeals.map(m => ({ ...m })), activeMealName: activeIslandMeal?.name || null }; }
function restoreCookingSaveState(state: any) {
  cookedMeals = Array.isArray(state?.cookedMeals) ? state.cookedMeals.filter((m: any) => m && typeof m.name === 'string' && typeof m.uses === 'number') : [];
  // 栄養を持たない旧セーブのおべんとうは、同じ名前のレシピから栄養を補う
  cookedMeals.forEach((m: IslandMeal) => { if (!m.nutrient) { const r = MEAL_RECIPES.find(x => x.name === m.name); if (r) m.nutrient = r.nutrient; } });
  activeIslandMeal = cookedMeals.find(m => m.name === state?.activeMealName) || cookedMeals[0] || null;
  (window as any).cookingBuff = activeIslandMeal;
  renderActiveMealStatus();
}
document.getElementById('btn-open-cooking')?.addEventListener('click', openCookingModal);
document.getElementById('btn-cooking-close')?.addEventListener('click', closeCookingModal);
(window as any).updateIslandLife = updateIslandLife;
(window as any).openCookingModal = openCookingModal;
(window as any).getActiveIslandMeal = () => activeIslandMeal;
(window as any).consumeActiveMeal = consumeActiveMeal;
(window as any).getCookingSaveState = getCookingSaveState;
(window as any).restoreCookingSaveState = restoreCookingSaveState;
renderActiveMealStatus();
