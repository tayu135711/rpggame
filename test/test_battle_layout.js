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

console.log(`[battle-layout] ${legacyScripts.length}本のスクリプトを読み込んで、戦闘画面の整理(重なり・ボーナス表示・ログ)を確認します...\n`);

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});

const { window } = dom;

// ブラウザ環境モック
window.requestAnimationFrame = (fn) => setTimeout(fn, 16);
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
  createGain() { return { gain: mockAudioParam, connect: () => {} }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {}, frequency: mockAudioParam }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {} }; }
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
    return new Proxy({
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
    }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => ({ addColorStop: () => {} }) : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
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



/* =========================================================
   戦闘画面の整理(重なり・ボーナス表示・ログ・味方の立ち位置)のテスト (2026/10/07 追加)
   jsdomには画面の広さ(レイアウト)が無いので、重なりは「部品の入れ方」と「CSSの書き方」で確かめる。
========================================================= */
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${extra !== undefined ? ' => ' + extra : ''}`); }
}
const ev = (code) => window.eval(code);
const doc = window.document;
const css = fs.readFileSync(path.join(repoRoot, 'css/style.css'), 'utf8');

(async () => {
  ev('window.startOpeningSequence = function () {};');
  if (errors.length) { console.log('スクリプト読み込みエラーあり'); process.exit(1); }
  try {
    console.log('\n--- 敵カードの並び(「候補」札=敵の行動予告は2026/10/07に撤去済み) ---');
    const stack = doc.getElementById('enemy-target-stack');
    // 2026/10/08 更新: 以前は「ターゲット行と候補札が1つの縦枠に入る」ことを確かめていたが、候補札は撤去されたので
    // 「ターゲット行が枠に入っている」「候補札がHTMLに残っていない(復活して重なりが再発しない)」に変えた
    check('ターゲット行が、縦並びの枠(#enemy-target-stack)に入っている', !!stack && stack.contains(doc.getElementById('enemy-target-row')));
    check('撤去済みの「候補」札(#enemy-intent-row)が、index.htmlに残っていない', !doc.getElementById('enemy-intent-row'));
    const ruleOf = (sel) => { const m = css.match(new RegExp('(^|\\n)' + sel.replace(/[#.]/g, '\\$&') + '\\s*\\{[^}]*\\}')); return m ? m[0] : ''; };
    check('撤去済みの「候補」札のCSSは、表示されない(display:none)ままになっている', /display\s*:\s*none/.test(ruleOf('#enemy-intent-row')), ruleOf('#enemy-intent-row'));
    check('ターゲット行も固定位置ではない', !/position\s*:\s*absolute/.test(ruleOf('#enemy-target-row')), ruleOf('#enemy-target-row'));
    check('枠が縦並び(flex-direction:column)で、間にすき間(gap)がある', /flex-direction\s*:\s*column/.test(ruleOf('#enemy-target-stack')) && /gap\s*:\s*\d+px/.test(ruleOf('#enemy-target-stack')));
    check('「候補」札の位置を個別に指定する古い top 指定が、どこにも残っていない', !/#enemy-intent-row\s*\{[^}]*\btop\s*:/.test(css));

    // 複数の敵: 本物の関数で行を作って、枠の中に出ること
    ev(`window.battleState = { enemies: [
        { type: { name: 'ドーナツリング' }, hp: 10, maxHp: 20 },
        { type: { name: 'もりのぬし', bodySlam: true }, hp: 30, maxHp: 30 } ], targetIdx: 0 };
        battleState = window.battleState;`);
    ev('updateEnemyTargetRow(); updateEnemyIntentPreview();');
    check('敵が複数のとき、ターゲット行に敵の数ぶんのカードが出る', stack.querySelectorAll('#enemy-target-row .enemy-target-chip').length === 2);
    check('撤去済みの「候補」札は、敵が複数いても出てこない', doc.querySelectorAll('.enemy-intent-chip').length === 0);
    ev('battleState = null; window.battleState = null;');

    console.log('\n--- 右上のボタン ---');
    const html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
    const ctl = html.match(/<div id="battle-speed-controls"[^>]*>/)[0];
    check('オート/倍速は、全画面ボタン(右14px+幅40px)より左に置かれている(right が 54px 以上)', /right:\s*calc\(max\(14px,[^)]*\)\)\s*\+\s*(\d+)px/.test(ctl) && Number(ctl.match(/\+\s*(\d+)px/)[1]) >= 40, ctl);
    check('全画面ボタンは従来どおり右上14px・幅40px(オート/倍速の避ける基準が変わっていない)', /#btn-fullscreen-toggle\s*\{[^}]*right:\s*max\(14px[^}]*width:\s*40px/.test(css));

    console.log('\n--- ボーナス表示(+0%) ---');
    check('index.htmlに、中身の無い「+0%」の固定表示が残っていない', !/battle-bonus-chip">[^<]*\+0%/.test(html));
    ev('currentStageNo = 1;');
    const chips = () => Array.from(doc.querySelectorAll('#battle-top-bonus .battle-bonus-chip')).map(e => e.textContent);
    ev('dexExpBonusMult = 1;'); ev('updateBattleHeader();');
    check('ボーナスが無いときは、ステージ名だけ(「+0%」を出さない)', chips().length === 1 && !chips().join('').includes('+0%'), JSON.stringify(chips()));
    ev('dexExpBonusMult = 1.2;'); ev('updateBattleHeader();');
    check('図鑑ボーナスで経験値1.2倍のときは、「けいけんち +20%」が出る', chips().includes('けいけんち +20%'), JSON.stringify(chips()));
    check('ゴールド/ドロップは(効果が無いので)出さない', !chips().join('').includes('ゴールド') && !chips().join('').includes('ドロップ'));
    ev('dexExpBonusMult = 1;');

    console.log('\n--- 戦闘ログ ---');
    ev('(function(){ const h = document.getElementById("battle-log-history"); if (h) h.innerHTML = ""; for (let i = 1; i <= 8; i++) log("ログ" + i); })();');
    const hist = doc.getElementById('battle-log-history');
    // 2026/10/08 更新: テキストログを復活させた(3Dの数値だけでは何が起きたか分からないため)。履歴は直近4行。
    // 2026/10/13 更新: 総攻撃(最大4人+合計)を1人1行で出すため、保持は6行に増やした。表示はmax-height:112pxで切る。
    check('履歴は直近6行だけ残る(8行流しても6行)', hist.children.length === 6, hist.children.length);
    check('いちばん上(新しい順)は最後に流した行', hist.firstElementChild.textContent === 'ログ8', hist.firstElementChild.textContent);
    check('履歴の高さ上限が4行ぶんに収まる(max-height 112px 以下)', Number((ruleOf('#battle-log-history').match(/max-height:\s*(\d+)px/) || [])[1]) <= 112, ruleOf('#battle-log-history'));
    check('履歴パネルは表示される(display:none になっていない。2026/10/07の撤廃を戻した回帰防止)', !/display\s*:\s*none/.test(ruleOf('#battle-log-history')), ruleOf('#battle-log-history'));
    check('履歴パネルはボタン操作をじゃましない(pointer-events:none)', /pointer-events\s*:\s*none/.test(ruleOf('#battle-log-history')));
    check('画面中央の一行バナー(#battle-log)は出さない(履歴パネルに一本化)', /display\s*:\s*none/.test(ruleOf('#battle-log')), ruleOf('#battle-log'));

    console.log('\n--- 味方の立ち位置 ---');
    check('立ち位置の定数 ALLY_BATTLE_Z があり、手前すぎない(0.5以下)', ev('ALLY_BATTLE_Z') <= 0.5, ev('ALLY_BATTLE_Z'));
    check('window.ALLY_BATTLE_Z にも同じ値が出ている(他ファイルが使う)', ev('window.ALLY_BATTLE_Z') === ev('ALLY_BATTLE_Z'));
    const sceneSrc = fs.readFileSync(path.join(repoRoot, 'js/battle-scene.ts'), 'utf8');
    check('味方の配置は定数を使っている(1.4直書きが残っていない)', /const pz = ALLY_BATTLE_Z;/.test(sceneSrc) && !/const pz = 1\.4/.test(sceneSrc));
    const fxSrc = fs.readFileSync(path.join(repoRoot, 'js/battle-effects.ts'), 'utf8');
    check('敵の遠距離攻撃の狙い位置も、定数を使っている(味方へ向かうとき)', /aimingAtAllies \? \(window\.ALLY_BATTLE_Z \?\? 0\.2\)/.test(fxSrc));
  } catch (e) {
    failed++; console.log('  [ERROR] ' + (e && e.stack || e));
  }
  console.log(`\n戦闘画面の整理テスト: ${passed}件 合格 / ${failed}件 不合格`);
  process.exit(failed ? 1 : 0);
})();
