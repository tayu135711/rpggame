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

console.log(`[tutorial-cursor] ${legacyScripts.length}本のスクリプトを読み込んで、チュートリアルの指アイコンを確認します...\n`);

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
   チュートリアルの指アイコン(光る枠+指+ラベル)の動作テスト (2026/10/02 追加)
   jsdomには画面の広さ(レイアウト)が無いので、対象ボタンの位置と指の大きさは、テストの中で決めた値に差し替えて確かめる。
========================================================= */
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${extra !== undefined ? ' => ' + extra : ''}`); }
}
const ev = (code) => window.eval(code);
const doc = window.document;

(async () => {
  ev('window.startOpeningSequence = function () {};');
  if (errors.length) { console.log('スクリプト読み込みエラーあり'); process.exit(1); }
  try {
    const cursor = doc.getElementById('takeo-tutorial-cursor');
    const ring = doc.getElementById('takeo-tutorial-ring');
    const label = doc.getElementById('takeo-tutorial-cursor-label');
    const prog = doc.getElementById('takeo-tutorial-cursor-progress');
    const hand = doc.getElementById('takeo-tutorial-cursor-hand');
    check('index.htmlに 枠・指・ラベル・進み具合 の部品がそろっている', !!(cursor && ring && label && prog && hand));
    check('指が本物の形(SVG)になっている(三角形のCSS飾りではない)', !!hand.querySelector('svg path'));

    // 対象ボタンを作り、画面上の位置と大きさを決める(jsdomは全部0になるため差し替える)
    window.innerWidth = 360; window.innerHeight = 700;
    const btn = doc.createElement('button'); btn.id = 'tt-target'; doc.body.appendChild(btn);
    Object.defineProperty(btn, 'offsetParent', { get: () => doc.body });
    const setRect = (l, t, w, h) => { btn.getBoundingClientRect = () => ({ left: l, top: t, width: w, height: h, right: l + w, bottom: t + h }); };
    Object.defineProperty(cursor, 'offsetWidth', { get: () => 220 });
    Object.defineProperty(cursor, 'offsetHeight', { get: () => cursor.classList.contains('look') ? 40 : 100 });

    // 1) 押す場面: 画面の下のほうのボタン → 指は上に置いて下向き
    setRect(100, 600, 120, 40);
    window.updateTakeoTutorialCursor({ tutorialTarget: '#tt-target', tutorialCursorLabel: 'こうげき', tutorialMode: 'press', tutorialProgress: '1/3' });
    check('対象を囲む光る枠が出て、ボタンより少し大きい', ring.classList.contains('active') && ring.style.left === '95px' && ring.style.top === '595px' && ring.style.width === '130px' && ring.style.height === '50px', `${ring.style.left},${ring.style.top},${ring.style.width},${ring.style.height}`);
    check('押す場面のラベルは「クリック！「こうげき」」(PC)', label.textContent === 'クリック！「こうげき」', label.textContent);
    check('進み具合「1/3」が出る', prog.textContent === '1/3' && prog.classList.contains('show'));
    check('押す場面では指が出る(lookでない)', !cursor.classList.contains('look'));
    check('下のほうのボタンなので、指は上に置いて下向き(above)', cursor.classList.contains('above'));
    check('指の置き場所: ボタンの真上(top = 600 - 10 - 100)', cursor.style.top === '490px', cursor.style.top);
    check('指の先が、ボタンの中央を向く(--hand-x)', cursor.style.getPropertyValue('--hand-x') === '90px' && cursor.style.left === '50px', `${cursor.style.left} / ${cursor.style.getPropertyValue('--hand-x')}`);

    // 2) スマホ: ラベルが「タップ」になる
    window.matchMedia = () => ({ matches: true });
    window.updateTakeoTutorialCursor({ tutorialTarget: '#tt-target', tutorialCursorLabel: 'アイテム', tutorialMode: 'press', tutorialProgress: '2/3' });
    check('タッチ端末のラベルは「タップ！「アイテム」」', label.textContent === 'タップ！「アイテム」', label.textContent);
    delete window.matchMedia;

    // 3) 画面の上のほうのボタン → 指は下に置いて上向き
    setRect(100, 100, 120, 40);
    window.updateTakeoTutorialCursor({ tutorialTarget: '#tt-target', tutorialCursorLabel: 'ぼうぎょ', tutorialMode: 'press', tutorialProgress: '3/3' });
    check('上のほうのボタンなので、指は下に置いて上向き(aboveなし)', !cursor.classList.contains('above') && cursor.style.top === '150px', `${cursor.className} / ${cursor.style.top}`);

    // 4) 左端・右端でも画面の外にはみ出さない
    setRect(4, 100, 40, 40);
    window.updateTakeoTutorialCursor({ tutorialTarget: '#tt-target', tutorialCursorLabel: 'x', tutorialMode: 'press' });
    check('左端のボタンでも、指とラベルが画面の左にはみ出さない', parseFloat(cursor.style.left) >= 8, cursor.style.left);
    setRect(330, 100, 28, 40);
    window.updateTakeoTutorialCursor({ tutorialTarget: '#tt-target', tutorialCursorLabel: 'x', tutorialMode: 'press' });
    check('右端のボタンでも、右にはみ出さない', parseFloat(cursor.style.left) + 220 <= 360 - 8 + 0.01, cursor.style.left);
    check('進み具合を渡さないときは、進み具合の部品が隠れる', !prog.classList.contains('show'));

    // 5) 見るだけの場面: 指なし・「見てね：…」
    setRect(250, 20, 100, 30);
    window.updateTakeoTutorialCursor({ tutorialTarget: '#tt-target', tutorialCursorLabel: '胃袋の残り' });
    check('見るだけの場面は指を出さない(look)', cursor.classList.contains('look'));
    check('見るだけの場面のラベルは「見てね：胃袋の残り」で、「タップ」と言わない', label.textContent === '見てね：胃袋の残り', label.textContent);
    check('見るだけの場面でも対象は光る枠で囲まれる', ring.classList.contains('active'));

    // 6) 画面サイズが変わったら置き直す
    setRect(100, 600, 120, 40);
    window.updateTakeoTutorialCursor({ tutorialTarget: '#tt-target', tutorialCursorLabel: 'こうげき', tutorialMode: 'press', tutorialProgress: '1/3' });
    const leftBefore = cursor.style.left;
    window.innerWidth = 300; setRect(60, 600, 120, 40);
    window.dispatchEvent(new window.Event('resize'));
    check('画面サイズが変わると、指と枠が新しい位置に置き直される', ring.style.left === '55px' && cursor.style.left !== leftBefore, `${ring.style.left} / ${cursor.style.left}`);
    window.innerWidth = 360;

    // 7) 対象が見つからない・隠れているときは何も出さない / 隠す処理
    btn.remove();
    window.updateTakeoTutorialCursor({ tutorialTarget: '#tt-target', tutorialCursorLabel: 'x', tutorialMode: 'press' });
    check('対象が無いときは、指も枠も出さない', !cursor.classList.contains('active') && !ring.classList.contains('active'));
    doc.body.appendChild(btn);
    setRect(100, 600, 120, 40);
    window.updateTakeoTutorialCursor({ tutorialTarget: '#tt-target', tutorialCursorLabel: 'x', tutorialMode: 'press' });
    window.hideTakeoTutorialCursor();
    check('hideで、指も枠も消える', !cursor.classList.contains('active') && !ring.classList.contains('active'));

    // 8) 戦闘の練習の3ステップが、新しい形で呼ばれる
    check('戦闘の練習の4ステップのラベルが、コマンド名(こうげき/とくぎ/アイテム/ぼうぎょ)になっている(2026/10/08: とくぎを追加)', ev('BATTLE_TUTORIAL_STEPS.map(s => s.label).join(",")') === 'こうげき,とくぎ,アイテム,ぼうぎょ', ev('BATTLE_TUTORIAL_STEPS.map(s => s.label).join(",")'));
    ev('window.__calls = []; window.updateTakeoTutorialCursor = function (l) { window.__calls.push(l); };');
    for (const id of ['btn-normal-atk', 'btn-skill', 'btn-item', 'btn-defend']) { if (!doc.getElementById(id)) { const b = doc.createElement('button'); b.id = id; doc.body.appendChild(b); } }
    ev('startBattleTutorialPractice();');
    const c0 = ev('window.__calls[0]');
    check('実習1/4: 「押す」モードで、進み具合「1/4」を渡す', c0 && c0.tutorialMode === 'press' && c0.tutorialProgress === '1/4' && c0.tutorialCursorLabel === 'こうげき', JSON.stringify(c0));
    check('実習のヒント表示に「実習 1/4：」が入る', doc.getElementById('battle-tutorial-hint').textContent.startsWith('実習 1/4：'), doc.getElementById('battle-tutorial-hint').textContent);
    ev("advanceBattleTutorialStep('#btn-normal-atk');");
    const c1 = ev('window.__calls[1]');
    check('実習2/4: 「とくぎ」を指す', c1 && c1.tutorialProgress === '2/4' && c1.tutorialCursorLabel === 'とくぎ' && c1.tutorialTarget === '#btn-skill', JSON.stringify(c1));
    ev("advanceBattleTutorialStep('#btn-skill');");
    const c2 = ev('window.__calls[2]');
    check('実習3/4: 「アイテム」を指す', c2 && c2.tutorialProgress === '3/4' && c2.tutorialCursorLabel === 'アイテム', JSON.stringify(c2));
    ev("advanceBattleTutorialStep('#btn-item');");
    const c3 = ev('window.__calls[3]');
    check('実習4/4: 「ぼうぎょ」を指す', c3 && c3.tutorialProgress === '4/4' && c3.tutorialCursorLabel === 'ぼうぎょ', JSON.stringify(c3));
  } catch (e) {
    failed++; console.log('  [ERROR] ' + (e && e.stack || e));
  }
  console.log(`\n指アイコンの動作テスト: ${passed}件 合格 / ${failed}件 不合格`);
  process.exit(failed ? 1 : 0);
})();
