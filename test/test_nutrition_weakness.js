/**
 * test/test_nutrition_weakness.js — 弱点の決め方の統一 (2026/12/03 追加)
 * 実行方法: node test/test_nutrition_weakness.js   (jsdom が必要。test_nutrition_learning.js と
 * 同じ起動方法で実際のゲームのスクリプトを全部読み込む)
 *
 * 確かめること:
 *  - 弱点が「その食べ物に不足しがちな栄養 = 弱点」の原則どおりに決まること
 *    (種類ごと・個別指定・属性フォールバック・全敵の分布)
 *  - 弱点の数値(追加ダメージ率)が変わっていないこと
 *  - 説明フェーズ(STORY.weaknessExplainer)が1回だけ出る仕組みになっていること
 *  - 図鑑の栄養メモに、発見済みは理由が、未発見はヒント(栄養名は伏せる)が出ること
 *
 * ※ 3D描画そのもの(見た目)は、ここでは確かめられない。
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
const fsx = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');

// 新しい原則の期待値(テスト側でも独立に持つ。実装と同じ表を写すのではなく、
// 「不足しがちな栄養」という決め方そのものを、ここに仕様として書く)
const EXPECTED_BY_CATEGORY = { dairy: 'protein', fruit: 'protein', seafood: 'carb', meat: 'vitamin', bread: 'mineral' };
const EXPECTED_SPECIFIC = {
  'おにぎりロード': 'protein', 'マロンライダー': 'protein', 'ダークモンブラン': 'protein',
  'カビカビ船長': 'mineral', 'たな卸し大佐': 'vitamin', 'キーンとひめ': 'vitamin',
  '高野豆腐将軍': 'vitamin', '龍のひげ飴の精': 'mineral',
  'ベタベタ菌王': 'carb', 'ぷくぷく菌王': 'fat', 'のこりび菌王': 'mineral',
  '寄生虫ビブリオ': 'protein', // 2026/12/04(eb): 菌王の仮の姿。形態ごとに弱点が回る(protein→carb→fat→mineral)
  'ロックチョコゴーレム': 'vitamin', // 2026/12/14: 石の体は種類表に入れず、酸に弱い理屈で個別指定
  'バーガーファイター': 'protein', 'わたあめおばけ': 'mineral', // 2026/12/19: 種類表に入れないため個別指定
};
const EXPECTED_BY_ELEMENT = { fire: 'mineral', nature: 'protein', water: 'fat', dark: 'carb' };
const NUTRIENT_NAMES_FOR_TEST = { protein: 'たんぱく質', carb: '炭水化物', fat: '脂質', vitamin: 'ビタミン', mineral: 'ミネラル' };

const weakOf = (e) => ev(`getEnemyNutrientWeakness(${JSON.stringify(e)})`);
const infoOf = (e) => ev(`getEnemyWeaknessInfo(${JSON.stringify(e)})`);

// ======== 1. 種類ごとの弱点(全ての実在の敵で確認) ========
check('種類表に載っている敵は全員、種類の原則どおりの弱点になる', (() => {
  const types = ev('ENEMY_TYPES');
  const categorized = types.filter(t => ev(`getFoodCategory({ name: ${JSON.stringify(t.name)} })`) !== null);
  if (categorized.length < 30) return false; // 種類表の敵が想定数いることの確認も兼ねる
  return categorized.every(t => {
    const cat = ev(`getFoodCategory({ name: ${JSON.stringify(t.name)} })`);
    return weakOf(t) === EXPECTED_BY_CATEGORY[cat];
  });
})(), ev('ENEMY_TYPES.filter(t => getFoodCategory({ name: t.name })).length') + '種が種類表の対象');
check('種類ごとの代表: 羊羹将軍(お菓子)=タンパク質 / マスクメロン将軍(果物)=タンパク質 / うに大王(魚介)=炭水化物 / 溶岩ステーキ王(肉)=ビタミン / 大あくびフランスパン将軍(パン)=ミネラル',
  weakOf({ name: '羊羹将軍', element: 'dark' }) === 'protein'
  && weakOf({ name: 'マスクメロン将軍', element: 'nature' }) === 'protein'
  && weakOf({ name: 'うに大王', element: 'water' }) === 'carb'
  && weakOf({ name: '溶岩ステーキ王', element: 'fire' }) === 'vitamin'
  && weakOf({ name: '大あくびフランスパン将軍', element: 'fire' }) === 'mineral');
check('type に種類が直接入っている場合も、種類で決まる(肉=ビタミン / 魚介=炭水化物)',
  weakOf({ name: 'ないしょの敵', element: 'light', foodCategory: 'meat' }) === 'vitamin'
  && weakOf({ name: 'ないしょの敵', element: 'light', foodCategory: 'seafood' }) === 'carb');

// ======== 2. 個別指定と属性フォールバック ========
check('個別指定は原則どおり(おにぎりロード=タンパク質 / 菌王は段階ごとに 炭水化物→脂質→ミネラル 等)',
  Object.entries(EXPECTED_SPECIFIC).every(([name, n]) => {
    const t = ev(`ENEMY_TYPES.find(t => t.name === ${JSON.stringify(name)})`);
    return t && weakOf(t) === n;
  }));
check('種類も個別指定も無い敵は、属性で決まる(炎=ミネラル / 自然=タンパク質 / 水=脂質 / 闇=炭水化物 / その他=ビタミン)',
  weakOf({ name: 'ないしょの敵', element: 'fire' }) === 'mineral'
  && weakOf({ name: 'ないしょの敵', element: 'nature' }) === 'protein'
  && weakOf({ name: 'ないしょの敵', element: 'water' }) === 'fat'
  && weakOf({ name: 'ないしょの敵', element: 'dark' }) === 'carb'
  && weakOf({ name: 'ないしょの敵', element: 'light' }) === 'vitamin');
check('全ての敵の弱点が、期待値表(個別→種類→属性)の組み立てと一致する', (() => {
  const types = ev('ENEMY_TYPES');
  return types.every(t => {
    let expected;
    if (EXPECTED_SPECIFIC[t.name]) expected = EXPECTED_SPECIFIC[t.name];
    else {
      const cat = ev(`getFoodCategory({ name: ${JSON.stringify(t.name)} })`);
      if (cat) expected = EXPECTED_BY_CATEGORY[cat];
      else expected = EXPECTED_BY_ELEMENT[t.element] || 'vitamin';
    }
    return weakOf(t) === expected;
  });
})());
check('分布: 5種類の栄養がすべて弱点として出て、最大でも全体の半分を超えない', (() => {
  const types = ev('ENEMY_TYPES');
  const dist = {};
  types.forEach(t => { const w = weakOf(t); dist[w] = (dist[w] || 0) + 1; });
  return Object.keys(dist).length === 5 && Math.max(...Object.values(dist)) <= Math.ceil(types.length * 0.5);
})(), JSON.stringify(ev('ENEMY_TYPES.reduce((d, t) => { const w = getEnemyNutrientWeakness(t); d[w] = (d[w] || 0) + 1; return d; }, {})')));
check('敵が未指定(null)でも落ちず、炭水化物になる', ev('getEnemyNutrientWeakness(null)') === 'carb');

// ======== 3. 弱点の数値は変えていない ========
check('弱点の追加ダメージ率は今まで通り +25%', ev('NUTRIENT_WEAKNESS_BONUS_RATE') === 0.25);
check('弱点の効果文も今まで通り(ダメージ+25%＆足止め/攻撃力ダウン)', ev('WEAKNESS_EFFECT_TEXT').includes('ダメージ+25%'));

// ======== 4. 理由とヒント ========
check('getEnemyWeaknessInfo が window に公開され、弱点・理由・ヒントを返す', (() => {
  const info = infoOf({ name: 'マスクメロン将軍', element: 'nature' });
  return info && info.nutrient === 'protein' && info.reason.includes('果物') && info.reason.includes('たんぱく質') && typeof info.hint === 'string' && info.hint.length > 0;
})());
check('全ての敵に理由があり、getEnemyNutrientWeakness と一致する', (() => {
  const types = ev('ENEMY_TYPES');
  return types.every(t => {
    const info = infoOf(t);
    return info && info.nutrient === weakOf(t) && typeof info.reason === 'string' && info.reason.length > 0;
  });
})());
check('ヒントは、弱点の栄養の名前そのものを含まない(働きだけで伝える)', (() => {
  const types = ev('ENEMY_TYPES');
  return types.every(t => {
    const info = infoOf(t);
    return info && !info.hint.includes(NUTRIENT_NAMES_FOR_TEST[info.nutrient]);
  });
})());

// ======== 5. 図鑑の栄養メモ: 理由とヒントの表示 ========
ev('discoveredMonsters.add("カニマン"); caughtMonsters.add("カニマン"); discoveredMonsters.add("マスクメロン将軍"); caughtMonsters.add("マスクメロン将軍");');
const kaniType = 'ENEMY_TYPES.find(t => t.name === "カニマン")';
const melonType = 'ENEMY_TYPES.find(t => t.name === "マスクメロン将軍")';
check('未発見のメモ: ヒントが出て、弱点の栄養名は伏せてある', (() => {
  const h = ev(`buildDexNutritionMemoHtml(${kaniType})`);
  return h.includes('まだ見つけていない') && h.includes('ヒント：') && h.includes('魚介は') && !h.includes('弱点の栄養：');
})());
check('発見済みのメモ: 弱点の栄養と理由が出る', (() => {
  ev('markWeaknessDiscovered("マスクメロン将軍");');
  const h = ev(`buildDexNutritionMemoHtml(${melonType})`);
  return h.includes('弱点の栄養：') && h.includes('たんぱく質') && h.includes('果物はたんぱく質がほとんど入っていない');
})());

// ======== 6. 説明フェーズ ========
check('説明フェーズの会話がある(2行)', (() => {
  const lines = ev('STORY.weaknessExplainer');
  return Array.isArray(lines) && lines.length === 2;
})());
check('説明の内容: 会話＋初回弱点ヒット時のトーストで、不足しがちな栄養が弱点であること、具体例、図鑑で確認できる案内がそろう', (() => {
  // 2026/12/04 の作り替えで、説明は会話(2行)と weaknessHitTip(初回ヒット時のトースト)に分かれた。
  // 合わせて従来どおりの内容がそろうことと、トーストが実際に stomach.ts から呼ばれることを見る。
  const tip = ev('STORY.weaknessHitTip');
  const text = ev('STORY.weaknessExplainer').map(l => l.text).join('') + (typeof tip === 'string' ? tip : '');
  return text.includes('不足しがち') && text.includes('タンパク質') && text.includes('炭水化物') && text.includes('ずかん') && text.includes('理由')
    && fsx('js/stomach.ts').includes('weaknessHitTip');
})());
check('説明フェーズは、ステージ1・1階の匂いの会話の直後につながっている', (() => {
  const src = fsx('js/maze-stage1.ts');
  const smellIdx = src.indexOf("showDialogueOnce('seenStage1FloorOneSmell'");
  const explIdx = src.indexOf("showDialogueOnce('seenWeaknessExplainer'");
  return smellIdx !== -1 && explIdx !== -1 && explIdx > smellIdx;
})());
check('説明フェーズは1回だけ出る(showDialogueOnce: 2回呼んでも表示は1回、完了は毎回呼ばれる)', (() => {
  ev('delete storyFlags.seenWeaknessExplainer;');
  ev('window.__dlgShown = 0; window.showDialogue = (lines, cb) => { window.__dlgShown++; if (cb) cb(); };');
  let completed = 0;
  ev('showDialogueOnce("seenWeaknessExplainer", STORY.weaknessExplainer, () => { window.__dlgDone = (window.__dlgDone || 0) + 1; });');
  ev('showDialogueOnce("seenWeaknessExplainer", STORY.weaknessExplainer, () => { window.__dlgDone = (window.__dlgDone || 0) + 1; });');
  completed = ev('window.__dlgDone');
  return ev('window.__dlgShown') === 1 && completed === 2 && ev('storyFlags.seenWeaknessExplainer') === true;
})());

out.forEach(line => console.log('  [' + line.slice(0, 4) + '] ' + line.slice(5)));
const failed = out.filter(x => x.startsWith('FAIL')).length;
console.log(`\n栄養の弱点のテスト: ${out.length - failed}件 合格 / ${failed}件 不合格`);
if (errors.length) { console.log('LOAD ERRORS:', errors.map(e => e.script + ': ' + (e.error.message || e.error))); }
process.exit(failed > 0 || errors.length > 0 ? 1 : 0);

})().catch(e => { console.error('TEST CRASH', e && e.stack || e); process.exit(2); });
