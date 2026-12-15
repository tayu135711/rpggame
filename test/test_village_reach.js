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

console.log(`[village-town] ${legacyScripts.length}本のスクリプトを読み込んで、村の動作を確認します...\n`);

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
   村の到達可能性テスト (2026/10/01 追加)
   全ての村(クリア前・後)と家の中で、プレイヤーの開始位置から 店・家の入口・宝箱・村人・ゲート へ
   実際の当たり判定(障害物0.5 / 壁0.4)のまま歩いてたどり着けるかを、格子状の経路探索で確認する。
   建物や飾りの置き方を変えたあと、「宝箱が障害物の中で取れない」といった事故が無いかを機械的に調べる用。
   最後に「わざと塞いだら検出できるか」の対照実験も行う(検査が素通りになっていないことの確認)。
========================================================= */
const ev = (c) => window.eval(c);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  ev('window.startOpeningSequence = function () {};');
  ev("for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }");
  ev('window.keys = window.keys || {};');
    ev('window.__blocked = (x, z) => collidesWithWalls(x, z, 0.4) || checkCollision(x, z, 0.5);'); // main.tsの移動処理と同じ半径
  const probs = [];
  for (const n of [1, 5, 6, 12, 13]) {
    for (const cleared of [false, true]) {
      // クリア済みは「クリアの記録」で作る(次のステージが無いステージ13でも、お礼の宝箱まで検査できるように)
      ev(`openedChestIds.clear(); ${cleared ? `openedChestIds.add('stage-cleared:${n}');` : ''} setupStage${n}();`);
      const tag = `ステージ${n}${cleared ? '(クリア後)' : ''}`;
      // 小さな格子でBFS。村の中(x<30)を、プレイヤーの開始位置から歩く
      const res = ev(`(() => {
        const sx = window.player.position.x, sz = window.player.position.z;
        const step = 0.3, lim = 14.2, N = Math.round(lim * 2 / step) + 1;
        const idx = (x, z) => [Math.round((x + lim) / step), Math.round((z + lim) / step)];
        const seen = new Uint8Array(N * N);
        const q = []; const [i0, j0] = idx(sx, sz); seen[i0 * N + j0] = 1; q.push([i0, j0]);
        while (q.length) {
          const [i, j] = q.pop();
          for (const [di, dj] of [[1,0],[-1,0],[0,1],[0,-1]]) {
            const a = i + di, b = j + dj;
            if (a < 0 || b < 0 || a >= N || b >= N || seen[a * N + b]) continue;
            const x = a * step - lim, z = b * step - lim;
            if (window.__blocked(x, z)) continue;
            seen[a * N + b] = 1; q.push([a, b]);
          }
        }
        const reach = (x, z, r) => { // 点(x,z)の半径r以内に、到達できる格子点があるか
          for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
            if (!seen[a * N + b]) continue;
            if (Math.hypot(a * step - lim - x, b * step - lim - z) <= r) return true;
          }
          return false;
        };
        const out = { start: [sx, sz], startBlocked: window.__blocked(sx, sz), items: [] };
        vtTargets.filter(t => t.x < 30).forEach(t => out.items.push({ what: 'ターゲット:' + t.label, ok: reach(t.x, t.z, t.r - 0.1) }));
        if (bossGate) out.items.push({ what: 'ゲート', ok: reach(bossGate.x, bossGate.z, 1.9) });
        // 2026/12/10 追加: 階段ゲートは近くまで歩けるだけでは足りず、確認
        // ダイアログの出る上段(高さ2.0以上)まで立てることを見る。
        // ゲート中心から1.9以内だけを見ていたため、丸い村(ステージ5・13)で
        // 踊り場に届かずダイアログが出ない詰みを見逃していた。
        if (bossGate && bossGate.kind === 'stairs') {
          let topOk = false;
          for (let a = 0; a < N && !topOk; a++) for (let b = 0; b < N; b++) {
            if (seen[a * N + b] && typeof window.stairsGateAtTop === 'function'
              && window.stairsGateAtTop(a * step - lim, b * step - lim)) { topOk = true; break; }
          }
          out.items.push({ what: '階段の上段(確認が出る位置)', ok: topOk });
        }
        chests.filter(c => c.mesh.position.x < 30).forEach(c => out.items.push({ what: '宝箱:' + c.id, ok: reach(c.mesh.position.x, c.mesh.position.z, 1.3) }));
        villagerNPCs.filter(v => v.mesh.position.x < 30).forEach((v, k) => out.items.push({ what: '村人' + k + '(' + v.mesh.position.x.toFixed(1) + ',' + v.mesh.position.z.toFixed(1) + ')', ok: reach(v.mesh.position.x, v.mesh.position.z, 1.6) }));
        return out;
      })()`);
      if (res.startBlocked) probs.push(`${tag}: 開始位置が障害物の中 ${res.start}`);
      res.items.filter(i => !i.ok).forEach(i => probs.push(`${tag}: たどり着けない → ${i.what}`));
    }
  }
  // 家の中(店・民家)も、入口から店のカウンター・宝箱・出口・村人へ歩けるか
  ev('openedChestIds.clear(); setupStage1();');
  const interiors = ev(`(() => {
    const out = [];
    const step = 0.25;
    const rooms = [...new Set(vtTargets.filter(t => t.label === 'そとへ でる').map(t => t.x))];
    rooms.forEach(cx => {
      const sx = cx, sz = 1.6, lim = 6;
      const N = Math.round(lim * 2 / step) + 1;
      const seen = new Uint8Array(N * N), q = [];
      const idx = (x, z) => [Math.round((x - cx + lim) / step), Math.round((z + lim) / step)];
      const [i0, j0] = idx(sx, sz); seen[i0 * N + j0] = 1; q.push([i0, j0]);
      while (q.length) {
        const [i, j] = q.pop();
        for (const [di, dj] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= N || b >= N || seen[a * N + b]) continue;
          if (window.__blocked(a * step - lim + cx, b * step - lim)) continue;
          seen[a * N + b] = 1; q.push([a, b]);
        }
      }
      const reach = (x, z, r) => { for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { if (seen[a * N + b] && Math.hypot(a * step - lim + cx - x, b * step - lim - z) <= r) return true; } return false; };
      vtTargets.filter(t => Math.abs(t.x - cx) < 0.1 && t.x > 30).forEach(t => out.push({ room: cx, what: t.label, ok: reach(t.x, t.z, t.r - 0.1) }));
      chests.filter(c => Math.abs(c.mesh.position.x - cx) < 6).forEach(c => out.push({ room: cx, what: '宝箱:' + c.id, ok: reach(c.mesh.position.x, c.mesh.position.z, 1.3) }));
      villagerNPCs.filter(v => Math.abs(v.mesh.position.x - cx) < 6).forEach(v => out.push({ room: cx, what: '室内の人', ok: reach(v.mesh.position.x, v.mesh.position.z, 1.6) }));
    });
    return out;
  })()`);
  interiors.filter(i => !i.ok).forEach(i => probs.push(`家の中(x=${i.room}): たどり着けない → ${i.what}`));

  // 対照実験: ゲートの周りをわざと障害物で囲んだら「たどり着けない」と検出できること
  ev('openedChestIds.clear(); setupStage1();');
  const ctl = ev(`(() => {
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; obstacles.push({ x: bossGate.x + Math.cos(a) * 2.6, z: bossGate.z + Math.sin(a) * 2.6, r: 0.8 }); }
    const sx = window.player.position.x, sz = window.player.position.z, step = 0.3, lim = 14.2, N = Math.round(lim * 2 / step) + 1;
    const seen = new Uint8Array(N * N), q = [[Math.round((sx + lim) / step), Math.round((sz + lim) / step)]];
    seen[q[0][0] * N + q[0][1]] = 1;
    while (q.length) { const [i, j] = q.pop(); for (const [di, dj] of [[1,0],[-1,0],[0,1],[0,-1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= N || b >= N || seen[a * N + b]) continue; if (window.__blocked(a * step - lim, b * step - lim)) continue; seen[a * N + b] = 1; q.push([a, b]); } }
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) if (seen[a * N + b] && Math.hypot(a * step - lim - bossGate.x, b * step - lim - bossGate.z) <= 1.9) return true;
    return false;
  })()`);
  if (ctl !== false) probs.push('対照実験に失敗: ゲートを塞いでも「たどり着ける」と判定された(検査が素通りしている)');
  else console.log('対照実験OK: ゲートをわざと塞ぐと「たどり着けない」と検出できる');
  console.log(`検査した家の中の項目: ${interiors.length}件`);
  console.log(probs.length ? '【問題あり】\n  - ' + probs.join('\n  - ') : '【問題なし】全ての村で、開始位置から店・家・宝箱・村人・ゲートへ歩いてたどり着けます');
  process.exit(probs.length ? 1 : 0);
})();
