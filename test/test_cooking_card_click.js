/*
  料理カードが押しても反応しない不具合 (2026/12/09 実機指摘) の回帰テスト
  - 原因: レシピカードへクリック処理を付けた後で list.innerHTML += で
    組み合わせボタンを足していたため、innerHTML の再解析でカード側の
    処理が全部消えていた
  - 修正: 組み合わせボタンまで含めて1回の innerHTML で組み立ててから
    処理を付ける。押した反応としてカーソル音と :active 表示も付けた
  実行方法: node test/test_cooking_card_click.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const life = fs.readFileSync(path.join(root, 'js/island-life.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('[静的チェック]');
const renderStart = life.indexOf('function renderCookingModal(') // loop52: 引数追加後も拾える形に;
const renderEnd = life.indexOf('function openCookingModal()');
const renderBody = life.slice(renderStart, renderEnd);
check('料理一覧の組み立てで innerHTML += を使っていない',
  !/list\.innerHTML \+=/.test(renderBody));
const comboIdx = renderBody.indexOf('cooking-combo-btn');
const recipeListenerIdx = renderBody.indexOf("'.cooking-recipe[data-recipe]'");
check('組み合わせボタンが1回の innerHTML 組み立てに含まれる',
  comboIdx > 0 && recipeListenerIdx > comboIdx,
  `combo=${comboIdx} listener=${recipeListenerIdx}`);
check('カード・未解放・組み合わせの3種とも処理を付ける',
  /data-recipe\]'\)\.forEach/.test(renderBody)
  && /cooking-recipe-locked'\)\.forEach/.test(renderBody)
  && /cooking-combo-btn'\)\.forEach/.test(renderBody));
check('カードを押すとカーソル音が鳴る (押した反応)',
  /function chooseCookingFish\(index: number\): void \{\s*\n\s*if \(typeof SFX/.test(life));
check('押したときの見た目の反応がある (:active)',
  /\.cooking-recipe:active \{[^}]*transform: scale\(0\.985\)/.test(css));
check('このテストが npm test に入っている',
  (pkg.scripts.test || '').includes('test/test_cooking_card_click.js'));

console.log('\n[クリック動作 (jsdom)]');
function extractFn(name) {
  const start = life.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const brace = life.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < life.length; i++) {
    if (life[i] === '{') depth++;
    else if (life[i] === '}') { depth--; if (depth === 0) return life.slice(start, i + 1); }
  }
  throw new Error('extract failed: ' + name);
}

const dom = new JSDOM(`<!DOCTYPE html><body>
  <div id="cooking-modal">
    <div id="cooking-flow"></div>
    <div id="cooking-tabs"><button class="cooking-tab" data-tab="make"></button><button class="cooking-tab" data-tab="bento"></button></div>
    <span id="cooking-tab-bento-count"></span>
    <div id="cooking-status"></div>
    <div id="cooking-list"></div>
    <div id="cooking-animation"></div>
    <div id="cooking-burst"></div>
    <div id="cooking-result"></div>
    <div id="cooking-speech"></div>
    <img id="cooking-result-img">
  </div>
</body>`);
const calls = { fish: [], combo: 0, toast: [], cursor: 0 };
const sandbox = {
  console,
  window: dom.window,
  document: dom.window.document,
  MEAL_RECIPES: [
    { name: 'ぽかぽかおべんとう', description: '攻撃力が20%アップ', nutrient: 'protein' },
    { name: 'ひみつのおべんとう', description: 'まだ見ぬ味', nutrient: '' },
    { name: 'きなこだんご', description: '攻撃力5%・会心率5%アップ', nutrient: 'carb' },
  ],
  cookedMeals: [],
  cookingTab: 'make',
  cookingPendingRecipe: null,
  cookingPendingComboFish: null,
  activeIslandMeal: null,
  mealSkipNext: false,
  MEAL_STOCK_CAP: 99,
  getMealStockTotal: () => 0,
  isRecipeUnlocked: (name) => name !== 'ひみつのおべんとう',
  getRecipeUnlockHint: () => '大物を釣ると おぼえるよ',
  dishImageHtml: () => '',
  escapeMealText: (t) => String(t),
  getMealNutrientText: () => '栄養',
  getCookingFishBreakdownText: () => '魚 4匹',
  getFieldHarvestText: () => '料理の素材: やさい×1',
  chooseCookingFish: (i) => calls.fish.push(i),
  renderCookingComboFishPicker: () => { calls.combo++; },
  showToast: (msg) => calls.toast.push(msg),
  SFX: { cursor: () => { calls.cursor++; } },
};
sandbox.window.SFX = sandbox.SFX;
vm.createContext(sandbox);
const code = transformSync('cooking.ts', [
  extractFn('setCookingFlowPhase'),
  extractFn('renderCookingModal'),
].join('\n')).code;
vm.runInContext(code, sandbox);
sandbox.renderCookingModal();

const doc = dom.window.document;
const recipeBtn = doc.querySelector('.cooking-recipe[data-recipe="2"]');
check('レシピカードが並ぶ', !!recipeBtn);
recipeBtn.click();
check('カードを押すと魚えらびへ進む (chooseCookingFish が呼ばれる)',
  calls.fish.length === 1 && calls.fish[0] === 2, JSON.stringify(calls.fish));
const lockedBtn = doc.querySelector('.cooking-recipe-locked');
check('未解放カードが並ぶ', !!lockedBtn);
lockedBtn.click();
check('未解放カードを押すとヒントが出る',
  calls.toast.length === 1 && calls.toast[0].includes('まだ おぼえていないよ'), JSON.stringify(calls.toast));
const comboBtn = doc.querySelector('.cooking-combo-btn');
check('組み合わせボタンが並ぶ', !!comboBtn);
comboBtn.click();
check('組み合わせボタンを押すと魚えらびへ進む', calls.combo === 1);

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
