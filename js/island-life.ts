/* 島で暮らす仲間と料理システム (2026/10/22) */
interface IslandLifeResident { fighter: Fighter; model: any; home: { x: number; z: number }; target: { x: number; z: number }; wait: number; phase: number; }
interface IslandMeal { name: string; description: string; atkMult: number; poisonResist: number; critBonus: number; uses: number; }

const islandResidents: IslandLifeResident[] = [];
let cookedMeals: IslandMeal[] = [];
let activeIslandMeal: IslandMeal | null = null;
const MEAL_RECIPES: IslandMeal[] = [
  { name: 'ぽかぽかおべんとう', description: '攻撃力が20%アップ', atkMult: 1.2, poisonResist: 0, critBonus: 0, uses: 1 },
  { name: 'やさいスープ', description: '食中毒に強くなる', atkMult: 1, poisonResist: 0.5, critBonus: 0, uses: 1 },
  { name: 'キラキラおにぎり', description: '会心率が15%アップ', atkMult: 1, poisonResist: 0, critBonus: 0.15, uses: 1 },
];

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
  for (let i = islandResidents.length - 1; i >= 0; i--) if (!current.includes(islandResidents[i].fighter)) { islandScene.remove(islandResidents[i].model); islandLifeDisposeModel(islandResidents[i].model); islandResidents.splice(i, 1); }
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
function renderCookingModal() {
  const list = document.getElementById('cooking-list'); const status = document.getElementById('cooking-status'); if (!list || !status) return;
  const animation = document.getElementById('cooking-animation');
  const burst = document.getElementById('cooking-burst');
  const result = document.getElementById('cooking-result');
  const speech = document.getElementById('cooking-speech');
  if (animation) { animation.className = ''; animation.style.display = ''; }
  setCookingFlowPhase(1);
  if (burst) burst.className = '';
  if (result) result.textContent = '';
  if (speech) speech.textContent = 'おいしく なーれ！';
  list.style.removeProperty('display');
  status.textContent = `材料: 魚 ${typeof fishFoodCount === 'number' ? fishFoodCount : 0}匹　料理当番: ${typeof party !== 'undefined' ? party.length : 0}体`;
  renderActiveMealStatus();
  list.innerHTML = MEAL_RECIPES.map((r, i) => `<button class="cooking-recipe" data-recipe="${i}"><span class="cooking-recipe-name">🍳 ${r.name}</span><span class="cooking-recipe-desc">${r.description}</span></button>`).join('');
  list.querySelectorAll<HTMLButtonElement>('.cooking-recipe').forEach(b => b.addEventListener('click', () => cookMeal(Number(b.dataset.recipe))));
}
function openCookingModal() { const modal = document.getElementById('cooking-modal'); if (!modal) return; renderCookingModal(); setCookingButtonsDisabled(false); modal.style.display = 'flex'; }
function closeCookingModal() { const modal = document.getElementById('cooking-modal'); if (modal) modal.style.display = 'none'; }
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
  const animation = document.getElementById('cooking-animation');
  if (!a || !b || !c || !potIcon || !animation) return;
  const visuals = ([
    ['🐟', '🥕', '🌿', '🍱'],
    ['🥬', '🥕', '🫧', '🍲'],
    ['🍚', '🌟', '🌸', '🍙'],
  ][index] || ['🐟', '🥕', '✨', '🍳']);
  a.textContent = visuals[0]; b.textContent = visuals[1]; c.textContent = visuals[2];
  potIcon.textContent = visuals[3]; animation.dataset.recipe = String(index);
}
function playCookingAnimation(recipe: IslandMeal, recipeIndex: number, done: () => void) {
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
  list.style.display = 'none'; animation.classList.add('show'); result.textContent = '';
  if (typeof SFX !== 'undefined' && typeof SFX.cursor === 'function') SFX.cursor();
  text.textContent = '食材を いれて……'; if (speech) speech.textContent = 'いっくよー！';
  window.setTimeout(() => { text.textContent = 'まぜまぜ中……'; if (speech) speech.textContent = 'ぐるぐる まぜまぜ！'; animation.classList.add('mixing'); }, 420);
  window.setTimeout(() => { text.textContent = 'いい におい！'; if (speech) speech.textContent = 'わぁ……いい におい！'; burst.classList.add('show'); if (typeof SFX !== 'undefined' && typeof SFX.gacha === 'function') SFX.gacha(); }, 1150);
  window.setTimeout(() => {
    text.textContent = 'できあがり！'; if (speech) speech.textContent = 'できたーっ！'; result.textContent = `${recipe.name}　${recipe.description}`; if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
    animation.classList.add('complete'); setCookingFlowPhase(3);
  }, 1450);
  window.setTimeout(() => { done(); }, 2050);
}
function cookMeal(index: number) {
  if (getCookingMaterialCount() <= 0) { showToast('魚の材料が たりません…'); return; }
  const recipe = MEAL_RECIPES[index]; if (!recipe) return;
  playCookingAnimation(recipe, index, () => {
    if (typeof fishFoodCount === 'number' && fishFoodCount > 0) { fishFoodCount--; if (typeof updateFishUI === 'function') updateFishUI(); }
    const meal = { ...recipe }; cookedMeals.push(meal); activeIslandMeal = meal; (window as any).cookingBuff = meal;
    renderActiveMealStatus();
    showToast(`${meal.name}が できた！ 出発すると おべんとうを食べます`); closeCookingModal(); if (typeof saveGame === 'function') saveGame(false);
  });
}
function consumeActiveMeal() {
  if (!activeIslandMeal) return;
  const meal = activeIslandMeal;
  playMealEatAnimation(meal);
  showToast('おべんとうを ひろげて……', { suspense: true, duration: 550 });
  window.setTimeout(() => showToast('いただきます！', { suspense: true, duration: 500 }), 550);
  window.setTimeout(() => showToast(`${meal.name}を ぱくぱく……`), 1050);
  meal.uses--;
  if (meal.uses <= 0) { cookedMeals = cookedMeals.filter(m => m !== meal); activeIslandMeal = cookedMeals[0] || null; (window as any).cookingBuff = activeIslandMeal; }
  renderActiveMealStatus();
}
function playMealEatAnimation(meal: IslandMeal) {
  const overlay = document.getElementById('meal-eat-animation');
  const caption = document.getElementById('meal-eat-caption');
  if (!overlay || !caption) return;
  overlay.className = 'show'; caption.textContent = `${meal.name}を ひろげて……`;
  window.setTimeout(() => { caption.textContent = 'いただきます！'; overlay.classList.add('bite'); if (typeof SFX !== 'undefined' && typeof SFX.eat === 'function') SFX.eat(); }, 550);
  window.setTimeout(() => { caption.textContent = 'ぱくぱく……おいしい！'; overlay.classList.add('happy'); if (typeof SFX !== 'undefined' && typeof SFX.eat === 'function') SFX.eat(); }, 1050);
  window.setTimeout(() => { caption.textContent = '効果が みんなに とどいた！'; overlay.classList.add('finish'); }, 1500);
  window.setTimeout(() => { overlay.className = ''; }, 2350);
}
function getCookingSaveState() { return { cookedMeals: cookedMeals.map(m => ({ ...m })), activeMealName: activeIslandMeal?.name || null }; }
function restoreCookingSaveState(state: any) {
  cookedMeals = Array.isArray(state?.cookedMeals) ? state.cookedMeals.filter((m: any) => m && typeof m.name === 'string' && typeof m.uses === 'number') : [];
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
