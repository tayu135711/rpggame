/**
 * test/test_nutrition_learning.js — 「栄養を学べる」要素の追加分の確認 (2026/12/03 追加)
 * 実行方法: node test/test_nutrition_learning.js   (jsdom が必要。test_coop_attack.js と同じ起動方法で
 * 実際のゲームのスクリプトを全部読み込み、バランスボーナス・弱点の表示と図鑑記録・
 * 図鑑の栄養メモ・村の豆知識・セーブ互換を確かめる)
 *
 * ※ 3D描画そのもの(見た目)は、ここでは確かめられない。確かめるのは
 *    「計算が正しいか」「表示用の文字列や記録が正しく作られるか」まで。
 */

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

// src/main.ts から legacyScripts の一覧を抽出 (コメントを除去)
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) {
  console.error('legacyScripts not found in src/main.ts');
  process.exit(1);
}

const cleanedListStr = scriptListMatch[1].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const legacyScripts = cleanedListStr
  .split(',')
  .map(s => s.trim().replace(/['"]/g, ''))
  .filter(Boolean);

console.log(`Testing boot sequence for ${legacyScripts.length} legacy scripts in jsdom...\n`);

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});

const { window } = dom;

// ブラウザ環境モック
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;

// matchMedia モック
window.matchMedia = (query) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
});

// AudioContext & HTMLMediaElement モック
const mockAudioParam = {
  value: 1,
  setValueAtTime: () => {},
  linearRampToValueAtTime: () => {},
  exponentialRampToValueAtTime: () => {},
};

window.AudioContext = class {
  constructor() { this.destination = {}; this.currentTime = 0; }
  createGain() { return { gain: mockAudioParam, connect: function () { return this; } }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: function () { return this; }, frequency: mockAudioParam }; }
  createBuffer() { return { getChannelData: () => new Float32Array(1) }; }
  createBiquadFilter() { return { type: 'lowpass', frequency: mockAudioParam, connect: function () { return this; } }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: function () { return this; } }; }
};
window.webkitAudioContext = window.AudioContext;

window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};

// Image モック
window.Image = class {
  constructor() {
    this.src = '';
    setTimeout(() => { if (this.onload) this.onload(); }, 1);
  }
};

// Canvas 2D コンテキストの安全なスタブ
const originalGetContext = window.HTMLCanvasElement.prototype.getContext;
window.HTMLCanvasElement.prototype.getContext = function (type, ...args) {
  if (type === '2d') {
    return {
      fillRect: () => {},
      clearRect: () => {},
      strokeRect: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      putImageData: () => {},
      createImageData: () => [],
      setTransform: () => {},
      drawImage: () => {},
      save: () => {},
      fillText: () => {},
      restore: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      stroke: () => {},
      fill: () => {},
      arc: () => {},
      measureText: () => ({ width: 10 }),
      transform: () => {},
      rect: () => {},
      clip: () => {},
    };
  }
  return null;
};

let loadedCount = 0;
let errors = [];

// jsdom内のエラーを捕捉
window.addEventListener('error', (event) => {
  errors.push({ script: 'window.onerror', error: event.error || event.message });
  console.error(`  [WINDOW ERROR] ${event.message}`);
});

for (const relPath of legacyScripts) {
  const fullPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(fullPath)) {
    errors.push({ script: relPath, error: 'File does not exist' });
    console.error(`  [MISSING] ${relPath}`);
    continue;
  }

  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try {
      jsCode = transformSync(fullPath, rawCode).code;
    } catch (e) {
      errors.push({ script: relPath, error: `Transpile error: ${e.message}` });
      console.error(`  [TRANSPILE FAIL] ${relPath}: ${e.message}`);
      continue;
    }
  }

  try {
    const scriptEl = window.document.createElement('script');
    scriptEl.textContent = jsCode;
    window.document.head.appendChild(scriptEl);

    // Three.js 読み込み直後に WebGLRenderer を安全なモックに差し替える
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function(opts) {
        return {
          domElement: (opts && opts.canvas) || window.document.createElement('canvas'),
          setSize: () => {},
          setPixelRatio: () => {},
          getPixelRatio: () => 1,
          setClearColor: () => {},
          getClearColor: () => new window.THREE.Color(0),
          getClearAlpha: () => 1,
          render: () => {},
          dispose: () => {},
          shadowMap: { enabled: false },
          outputEncoding: 3001,
          capabilities: { isWebGL2: false },
          getSize: (target) => {
            if (target) { target.x = 800; target.y = 600; return target; }
            return { width: 800, height: 600 };
          },
          getDrawingBufferSize: (target) => {
            if (target) { target.x = 800; target.y = 600; return target; }
            return { width: 800, height: 600 };
          },
          setRenderTarget: () => {},
          getRenderTarget: () => null,
          clear: () => {},
          getContext: () => ({}),
        };
      };
    }

    loadedCount++;
    
  } catch (err) {
    errors.push({ script: relPath, error: err });
    console.error(`  [RUNTIME ERROR] ${relPath}`);
    console.error(`    ${err.stack || err.message}`);
  }
}



(async () => {

const ev = (code) => window.eval(code);
const out = [];
function check(name, cond, extra) { out.push((cond? 'PASS ': 'FAIL ') + name + (extra? ' -> ' + extra: ''));}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const fsx = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

// ======== 1. バランスボーナスの計算 ========
check('ボーナス: 栄養が空なら 0', ev('getNutritionBalanceBonusRate([])') === 0);
check('ボーナス: 1種類だけなら 0(同じ栄養を重ねても付かない)',
ev('getNutritionBalanceBonusRate(["protein"])') === 0 && ev('getNutritionBalanceBonusRate(["protein","protein"])') === 0);
check('ボーナス: 2種類そろうと +5%',
near(ev('getNutritionBalanceBonusRate(["protein","carb"])'), 0.05)
&& near(ev('getNutritionBalanceBonusRate(["protein","protein","carb"])'), 0.05));
check('ボーナス: 3種類そろうと +10%', near(ev('getNutritionBalanceBonusRate(["protein","carb","vitamin"])'), 0.10));
check('ボーナス: 上限は +10% を超えない', ev('getNutritionBalanceBonusRate(["protein","carb","vitamin","mineral","fat"])') <= 0.10);
check('ボーナス: 知らない値・null は無視され、負にもならない',
ev('getNutritionBalanceBonusRate(["ばなな", null, "protein"])') === 0);

// プランにはボーナス率が別枠で乗り、dmgMult 自体は今まで通り(既存テストの期待値を壊さない)
ev('nutrientBuffer.length = 0; clearNutrientSelection(); addNutrient("carb"); addNutrient("protein");');
check('未選択プラン: dmgMult は単発表のまま(1.25)、ボーナス率は +5%',
(() => { const p = ev('getNutrientComboPlan()'); return near(p.dmgMult, 1.25) && near(p.balanceBonusRate, 0.05);})());
ev('toggleNutrientSlotSelection(0); toggleNutrientSlotSelection(1);');
check('2つ選択(筋力チャージ): dmgMult は 1.60 のまま、ボーナス率は +5%',
(() => { const p = ev('getNutrientComboPlan()'); return near(p.dmgMult, 1.60) && near(p.balanceBonusRate, 0.05);})());
ev('clearNutrientSelection(); nutrientBuffer.length = 0; addNutrient("protein"); addNutrient("protein"); toggleNutrientSlotSelection(0); toggleNutrientSlotSelection(1);');
check('ダブル(同じ栄養2つ): dmgMult は 1.50 のまま、ボーナス率は 0',
(() => { const p = ev('getNutrientComboPlan()'); return near(p.dmgMult, 1.50) && p.balanceBonusRate === 0;})());
ev('clearNutrientSelection(); nutrientBuffer.length = 0; addNutrient("protein"); addNutrient("carb"); addNutrient("vitamin"); toggleNutrientSlotSelection(0); toggleNutrientSlotSelection(1); toggleNutrientSlotSelection(2);');
check('フルコース(3種類): dmgMult は 2.00 のまま、ボーナス率は +10%',
(() => { const p = ev('getNutrientComboPlan()'); return near(p.dmgMult, 2.00) && near(p.balanceBonusRate, 0.10);})());
ev('clearNutrientSelection(); nutrientBuffer.length = 0;');

// 実効倍率: ボーナスは上乗せのみで、プランの倍率を下回らない
check('実効倍率: ボーナスありは dmgMult × (1 + 率) になる',
near(ev('coopEffectiveComboMult({ dmgMult: 1.60, balanceBonusRate: 0.05}, false)'), 1.68)
&& near(ev('coopEffectiveComboMult({ dmgMult: 2.00, balanceBonusRate: 0.10}, false)'), 2.20));
check('実効倍率: フルコース+最大ボーナスでも 2.20 で、既存の上限 2.50 の内側',
ev('coopEffectiveComboMult({ dmgMult: 2.00, balanceBonusRate: 0.10}, false)') < 2.50);
check('実効倍率: ボーナス欄が無いプランは今まで通り(下がる調整が無い)',
ev('coopEffectiveComboMult({ dmgMult: 1.25}, false)') === 1.25
&& ev('coopEffectiveComboMult(null, true)') === 1.20
&& ev('coopEffectiveComboMult({ dmgMult: 1.0, balanceBonusRate: 0}, false)') === 1.0);
check('ダメージ計算側の上限(2.50)は今まで通り効く', (() => {
ev('fighterCritChance = () => 0; window.__r2 = Math.random; Math.random = () => 0.5;');
const fighters = [{ name: 'a', atk: 10, hp: 50, maxHp: 50, mp: 1, maxMp: 1, element: 'light', typeRef: { name: 'a'}, atkBuffTurns: 0, atkDebuffTurns: 0}];
const target = { hp: 9999, maxHp: 9999, type: { name: 't', element: 'light'}, defBuffTurns: 0};
const a = ev(`coopPlanDamage(${JSON.stringify(fighters)}, ${JSON.stringify(target)}, 'fire', 99)`);
const b = ev(`coopPlanDamage(${JSON.stringify(fighters)}, ${JSON.stringify(target)}, 'fire', 2.50)`);
ev('Math.random = window.__r2;');
return JSON.stringify(a.rows.map(r => r.dmg)) === JSON.stringify(b.rows.map(r => r.dmg));
})());

// ======== 2. ボーナスの見せ方(戦闘中ではなく、おなか・栄養の画面で見える) ========
check('栄養カルテ: 2種類そろうと「連携ボーナス +5%」が出る', (() => {
ev('nutrientBuffer.length = 0; addNutrient("protein"); addNutrient("carb"); updateNutritionStatusUI();');
return ev('document.getElementById("nutrition-status-panel").innerHTML').includes('連携ボーナス +5%');
})());
check('栄養カルテ: ボーナスが無い状態では出ない', (() => {
ev('nutrientBuffer.length = 0; updateNutritionStatusUI();');
return!ev('document.getElementById("nutrition-status-panel").innerHTML').includes('連携ボーナス');
})());
check('栄養メモ画面: ボーナスのルールと現在値(+10%)が出る', (() => {
ev('nutrientBuffer.length = 0; addNutrient("protein"); addNutrient("carb"); addNutrient("vitamin"); openNutritionNotes();');
const html = ev('document.getElementById("nutrition-note-list").innerHTML');
ev('closeNutritionNotes(); nutrientBuffer.length = 0;');
return html.includes('バランスボーナス') && html.includes('2種類そろうと連携攻撃 +5%') && html.includes('+10%');
})());

// ======== 3. 図鑑の栄養メモ(段階的に開く) ========
check('栄養メモデータ: 羊羹将軍は炭水化物で、連携での役割と体での働きがある', (() => {
const d = ev('getDexNutrientMemoData("羊羹将軍")');
return d && d.nutrient === 'carb' && d.nutrientName === '炭水化物' && d.roleText.length > 0 && d.bodyRoleText.includes('エネルギー源');
})());
check('栄養の割り当て表は名前引きに切り出されても、食べたときの栄養は今まで通り',
ev('getNutrientOfMonsterName("羊羹将軍")') === 'carb' && ev('getNutrientOfMonsterName("ニワトリ番長")') === 'protein'
// ダークモンブランは dw で復元された仲間・敵のため、割り当て表に載っている(脂質)。
// 載っていない名前は null のまま。
&& ev('getNutrientOfMonsterName("ダークモンブラン")') === 'fat'
&& ev('getNutrientOfMonsterName("そんなモンスターはいない")') === null);
ev('discoveredMonsters.add("羊羹将軍"); caughtMonsters.add("羊羹将軍");');
const youkanType = 'ENEMY_TYPES.find(t => t.name === "羊羹将軍")';
check('捕獲した段階のメモ: 主な栄養と連携での役割が出る', (() => {
const h = ev(`buildDexNutritionMemoHtml(${youkanType})`);
return h.includes('栄養メモ') && h.includes('炭水化物') && h.includes('連携攻撃での役割');
})());
check('捕獲した段階のメモ: 体での働きはまだ出ず、「食べると開く」案内が出る', (() => {
const h = ev(`buildDexNutritionMemoHtml(${youkanType})`);
return!h.includes('からだでの働き') && h.includes('食べると、もっとくわしいメモが開くよ');
})());
check('弱点が未発見のうちは、弱点の栄養名は伏せてある', (() => {
const h = ev(`buildDexNutritionMemoHtml(${youkanType})`);
return h.includes('まだ見つけていない') &&!h.includes('弱点の栄養：');
})());
check('食べると種族が記録され、メモに体での働きが開く', (() => {
ev(`var __mkEat = (name, minutes) => ({ name, typeRef: { name}, hp: 10, maxHp: 10, mp: 1, maxMp: 1, freshnessElapsedMs: minutes * 60000, lastFreshnessTick: Date.now()});`);
ev('box.length = 0; party.length = 0; nutrientBuffer.length = 0; box.push(__mkEat("羊羹将軍", 5)); performEat(0);');
const recorded = ev('hasEatenMonster("羊羹将軍")') === true;
const h = ev(`buildDexNutritionMemoHtml(${youkanType})`);
return recorded && h.includes('からだでの働き') && h.includes('エネルギー源');
})());
check('弱点を発見すると、メモに弱点の栄養(たんぱく質)と理由が出る', (() => {
ev('markWeaknessDiscovered("羊羹将軍");');
const h = ev(`buildDexNutritionMemoHtml(${youkanType})`);
return h.includes('弱点の栄養') && h.includes('たんぱく質') && h.includes('不足しがち');
})());
check('栄養メモは捕獲済みの本文にだけ足されている(未捕獲の表示は今まで通り)', (() => {
const src = fsx('js/island-dex.ts');
const calls = src.split('buildDexNutritionMemoHtml(type)').length - 1;
return calls === 1 && src.indexOf('buildDexNutritionMemoHtml(type)') > src.indexOf('これまでに');
})());

// ======== 4. 村の掲示板と村人の豆知識 ========
check('豆知識は8件あり、栄養の話と食の安全の話の両方を含む',
ev('VILLAGE_NUTRITION_TIPS.length') === 8
&& ev('VILLAGE_NUTRITION_TIPS.some(t => t.includes("たんぱく質"))')
&& ev('VILLAGE_NUTRITION_TIPS.some(t => t.includes("手を洗おう"))')
&& ev('VILLAGE_NUTRITION_TIPS.some(t => t.includes("冷蔵庫"))'));
check('掲示板の豆知識は、読むたびに順番に変わる', (() => {
const a = ev('vtNextBoardTip()');
const b = ev('vtNextBoardTip()');
return a!== b && a.includes('') && b.includes('');
})());
check('村人の豆知識は村ごとに決まっていて、おばあさんと子どもで違い、毎回同じ',
ev('vtVillagerTip(1, "granny")')!== ev('vtVillagerTip(1, "child")')
&& ev('vtVillagerTip(1, "granny")') === ev('vtVillagerTip(1, "granny")'));
check('掲示板・子ども・おばあさんの会話に豆知識が足されている', (() => {
const src = fsx('js/village-town.ts');
// 周DG: 住民セリフは話しかけた時点判定のため stageNoAtBuild を使う
return /vtNextBoardTip\(\)/.test(src) && src.includes("vtVillagerTip(stageNo, 'child')") && src.includes("vtVillagerTip(stageNoAtBuild, 'granny')");
})());
check('既存の掲示板ヒントと村人の会話データは変えていない', (() => {
const src = fsx('js/village-town.ts');
return src.includes('どの家にも 入れるよ') && ev('VILLAGE_STORY[1].granny.length') >= 3 && ev('VILLAGE_STORY[1].child.length') >= 2;
})());

// ======== 5. 弱点ヒット: 記録されること ========
check('弱点の栄養で連携すると弱点ヒットになり、図鑑に記録される', (() => {
ev(`var __tgt1 = { hp: 500, maxHp: 500, type: { name: 'ダークモンブラン', element: 'dark'}, defBuffTurns: 0, atkDebuffTurns: 0};`);
const fx = ev(`applyNutrientComboEffects({ name: 'テスト連携', nutrientsToSpend: ['protein'], kind: 'single'}, [], __tgt1, 100)`);
return fx.weaknessHit === true && fx.bonusDmg === 25 && ev('isWeaknessDiscovered("ダークモンブラン")') === true;
})());
check('弱点でない栄養では、弱点ヒットにも記録にもならない', (() => {
ev(`var __tgt2 = { hp: 500, maxHp: 500, type: { name: '毒きのこ', element: 'nature'}, defBuffTurns: 0, atkDebuffTurns: 0};`);
const fx = ev(`applyNutrientComboEffects({ name: 'テスト連携', nutrientsToSpend: ['carb'], kind: 'single'}, [], __tgt2, 100)`);
return fx.weaknessHit === false && ev('isWeaknessDiscovered("毒きのこ")') === false;
})());

// ======== 6. 弱点ヒット: 実際の連携攻撃で「弱点！」表示が出ること ========
ev(`
var __clock = { t: 100000};
battleNow = () => __clock.t;
wait = (ms) => { __clock.t += Math.max(1, ms * 0.6); return Promise.resolve();};
var __logs = [];
window.__battleStatusSink = (m) => { __logs.push(String(m));};
updateAllyHpList = () => {}; updateHpBar = () => {};
var __defeated = [];
handleEnemyDefeated = (e) => { __defeated.push(e);};
var __events = { popups: [], hits: [], flashes: 0, shakes: 0, effects: 0, shock: 0};
window.showDamagePopup = (d, big, h, side, crit) => __events.popups.push({ d, big, crit});
window.triggerHitReaction = (m, o) => __events.hits.push(o && o.big);
window.triggerBattleFlash = () => { __events.flashes++;};
window.triggerCameraShake = () => { __events.shakes++;};
window.spawnElementEffect = () => { __events.effects++;};
window.triggerShockwave = () => { __events.shock++;};
window.triggerSkillBurst = () => {};
window.triggerSettleBounce = () => {};
triggerSettleBounce = () => {};
`);
ev(`
var __mesh = (x, z, scale) => ({ position: { x, y: 0, z, set(a, b, c) { this.x = a; this.y = b; this.z = c;}},
rotation: { x: 0, y: Math.PI}, scale: { x: scale, y: scale, z: scale, set(a, b, c) { this.x = a; this.y = b; this.z = c;}},
userData: { baseX: x, baseZ: z, baseScale: scale}});
var __F = (name, atk) => ({ name, atk, hp: 50, maxHp: 50, mp: 5, maxMp: 5, element: 'light', typeRef: { name}, atkBuffTurns: 0, atkDebuffTurns: 0});
var __fighters = [__F('主人公', 20), __F('にく', 12), __F('さかな', 10)];
var __meshes = __fighters.map((f, i) => __mesh(-1.5 + i * 1.5, 0.2, 0.6));
var __enemy = { hp: 1000, maxHp: 1000, type: { name: 'テスト敵', element: 'nature'}, defBuffTurns: 0};
var __enemyMesh = __mesh(0.4, -2.2, 1);
battleState = { enemies: [__enemy], targetIdx: 0, isLockedOn: false};
window.currentEnemy = () => __enemy;
window.enemyMeshFor = () => __enemyMesh;
findModelFor = (f) => __meshes[__fighters.indexOf(f)] || null;
window.findModelFor = findModelFor;
fighterCritChance = () => 0;
window.checkFreshnessImpairment = () => null;
window.getFreshnessAtkMult = () => 1;
window.computeSizePullbackFromEnemyBounds = () => 0;
window.battleScene = { add() {}, remove() {}};
`);
// テスト敵(自然属性)の弱点は たんぱく質。たんぱく質の連携で弱点ヒットになるはず
ev('__enemy.hp = 1000; __events.popups.length = 0; nutrientBuffer.length = 0; clearNutrientSelection(); addNutrient("protein"); __clock.t = 100000;');
await ev('executeAllOutAttack(__fighters)');
check('連携攻撃で弱点を突くと「弱点！」の演出表示が出る',
ev('__events.popups.some(p => p.d === "弱点！" && p.big === true)'), ev('JSON.stringify(__events.popups)').slice(0, 200));
check('実際の戦闘でも、弱点の発見が図鑑の記録に入る', ev('isWeaknessDiscovered("テスト敵")') === true);
check('「弱点！」表示は showDamagePopup の追加クラス(weak)で出すようになっている', (() => {
const coop = fsx('js/battle-coop.ts');
const scene = fsx('js/battle-scene.ts');
const css = fsx('css/style.css');
return coop.includes("'弱点！'") && scene.includes('extraClass') && css.includes('.damage-popup.weak');
})());

// ======== 7. セーブ: 新しい記録が残り、旧セーブでも壊れない ========
// 2026/12/16 追随: ゲーム開始後はセーブ読み込み済みが前提(未読み込み保存は禁止)
ev('window.__kuutabiSaveStateLoaded = true');
ev('markWeaknessDiscovered("セーブ確認モンスター"); markMonsterEaten("セーブ確認モンスター"); saveGame(false);');
const savedN = JSON.parse(window.localStorage.getItem(ev('SAVE_KEY')));
check('セーブに弱点の発見と食べた記録が入る',
Array.isArray(savedN.discoveredWeaknesses) && savedN.discoveredWeaknesses.includes('セーブ確認モンスター')
&& Array.isArray(savedN.eatenMonsters) && savedN.eatenMonsters.includes('セーブ確認モンスター'));
ev('discoveredWeaknesses.clear(); eatenMonsters.clear(); loadGame(false);');
check('ロードで記録が復元される',
ev('isWeaknessDiscovered("セーブ確認モンスター")') === true && ev('hasEatenMonster("セーブ確認モンスター")') === true);
delete savedN.discoveredWeaknesses;
delete savedN.eatenMonsters;
window.localStorage.setItem(ev('SAVE_KEY'), JSON.stringify(savedN));
ev('loadGame(false);');
check('旧セーブ(新しい項目なし)でも壊れず、記録は空で始まる',
ev('discoveredWeaknesses.size') === 0 && ev('eatenMonsters.size') === 0);

out.forEach(line => console.log(' [' + line.slice(0, 4) + '] ' + line.slice(5)));
const failed = out.filter(x => x.startsWith('FAIL')).length;
console.log(`\n栄養学習のテスト: ${out.length - failed}件 合格 / ${failed}件 不合格`);
if (errors.length) { console.log('LOAD ERRORS:', errors.map(e => e.script + ': ' + (e.error.message || e.error)));}
process.exit(failed > 0 || errors.length > 0? 1: 0);

})().catch(e => { console.error('TEST CRASH', e && e.stack || e); process.exit(2);});
