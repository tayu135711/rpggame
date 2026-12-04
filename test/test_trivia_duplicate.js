/*
  test/test_trivia_duplicate.js — 捕獲時の豆知識の重複表示の回帰テスト (2026/12/04 追加)

  症状 (ユーザーの実機スクショで確認):
    大福おばけを捕獲した戦闘のあと、
    1. 勝利リザルトに同じ豆知識のボックスが2つ並んだ
       (同じ種族を1戦闘で2匹捕獲すると、匹数ぶん同じ行が積まれていた)。
    2. 続く図鑑登録ポップアップでも同じ豆知識がもう一度出た
       (リザルトとポップアップの二重表示)。

  直し方:
    - executeCapture: 同じ種族の豆知識は1戦闘で1行だけ積む
      (pendingCaptureKnowledgeNames で種族ごとに重複を防ぐ)。
    - showBattleVictoryResults: リザルトで見せた種族を
      window.lastBattleKnowledgeShownNames に控える。
    - showDexNewRegistration: 控えにある種族は豆知識を繰り返さない
      (登録の知らせだけにする)。キューを出し終えたら控えを消すので、
      合成など戦闘を経ない登録では従来どおり豆知識が出る。

  このテストは test_e2e_smoke.js と同じ jsdom 環境にゲーム全本を読み込み、
  実物の executeCapture / showBattleVictoryResults /
  showDexRegistrationQueueThen / showDexNewRegistration を駆動して、
  豆知識が捕獲フロー全体で1回だけ描画されることを確認する。
  周辺のタイマー・演出・コマンドUI再描画だけをスタブに差し替え、
  捕獲判定・豆知識の生成・描画そのものは実物を使う。捕獲は
  Math.random を固定して必ず成功させる。
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail !== undefined ? ' => ' + detail : ''}`); }
}

/* ================= 静的チェック: 配線が外れていないこと ================= */
console.log('\n[static] 豆知識の重複防止の配線');
{
  const cmd = read('js/battle-commands.ts');
  const bui = read('js/battle-ui.ts');
  const dex = read('js/island-dex.ts');
  check('捕獲側: 種族名の控えリストが宣言されている',
    /let pendingCaptureKnowledgeNames: string\[\] = \[\];/.test(cmd));
  check('捕獲側: 同じ種族の豆知識は2回積まない (includes ガード + 両方 push)',
    /if \(!pendingCaptureKnowledgeNames\.includes\(e\.type\.name\)\) \{\s*pendingCaptureKnowledgeNames\.push\(e\.type\.name\);\s*pendingCaptureKnowledge\.push\(line\);/.test(cmd));
  check('戦闘開始時: 豆知識の保留と種族の控えが両方リセットされる',
    /pendingCaptureKnowledge\.length = 0;[\s\S]{0,300}pendingCaptureKnowledgeNames\.length = 0;/.test(bui));
  check('リザルト: 見せた種族を window.lastBattleKnowledgeShownNames に控える',
    /\(window as any\)\.lastBattleKnowledgeShownNames = \(typeof pendingCaptureKnowledgeNames !== 'undefined'\) \? pendingCaptureKnowledgeNames\.slice\(\) : \[\];/.test(bui));
  check('図鑑登録ポップアップ: 控えにある種族は豆知識を繰り返さない',
    /knowledgeAlreadyShown/.test(dex) && /lastBattleKnowledgeShownNames/.test(dex)
    && /knowledgeAlreadyShown \? '' : \(knowledgeLine/.test(dex));
  check('図鑑登録ポップアップ: 中身が無いときは空の枠を隠す',
    /triviaEl\.style\.display = triviaEl\.textContent\.trim\(\) \? '' : 'none';/.test(dex));
  check('図鑑登録キュー: 出し終えたら控えを消す (合成などの登録に影響させない)',
    /if \(!queue\.length\) \{[\s\S]{0,240}?\(window as any\)\.lastBattleKnowledgeShownNames = \[\];/.test(dex));
}

/* ================= 機能チェック: 実物を駆動する ================= */
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) { console.error('legacyScripts not found in src/main.ts'); process.exit(1); }
const legacyScripts = scriptListMatch[1]
  .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
  .split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
const document = window.document;

window.requestAnimationFrame = (fn) => setTimeout(fn, 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
window.matchMedia = (query) => ({
  matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => false,
});
const mockAudioParam = {
  value: 1, setValueAtTime: () => {},
  linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {},
};
window.AudioContext = class {
  constructor() { this.destination = {}; this.currentTime = 0; this.sampleRate = 44100; this.state = 'running'; }
  resume() { return Promise.resolve(); }
  createGain() { return { gain: mockAudioParam, connect: (n) => n }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: (n) => n, frequency: mockAudioParam, type: 'square' }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: (n) => n, buffer: null }; }
  createBiquadFilter() { return { connect: (n) => n, frequency: mockAudioParam, Q: mockAudioParam, type: 'lowpass' }; }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
};
window.webkitAudioContext = window.AudioContext;
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.Image = class {
  constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); }
};
window.HTMLCanvasElement.prototype.getContext = function (type, ...args) {
  if (type === '2d') {
    return new Proxy({
      fillRect: () => {}, clearRect: () => {}, strokeRect: () => {},
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)), width: w, height: h }),
      putImageData: () => {}, createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)), width: w, height: h }),
      setTransform: () => {}, drawImage: () => {}, save: () => {}, fillText: () => {}, restore: () => {},
      beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {}, stroke: () => {}, fill: () => {},
      arc: () => {}, measureText: () => ({ width: 10 }), transform: () => {}, rect: () => {}, clip: () => {},
    }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => ({ addColorStop: () => {} }) : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
  }
  return null;
};

const loadErrors = [];
for (const relPath of legacyScripts) {
  const fullPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(fullPath)) { loadErrors.push(`${relPath}: ファイルが無い`); continue; }
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try { jsCode = transformSync(fullPath, rawCode).code; }
    catch (e) { loadErrors.push(`${relPath}: transpile失敗 ${e.message}`); continue; }
  }
  try {
    const scriptEl = document.createElement('script');
    scriptEl.textContent = jsCode;
    document.head.appendChild(scriptEl);
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function (opts) {
        return {
          domElement: (opts && opts.canvas) || document.createElement('canvas'),
          setSize: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1,
          setClearColor: () => {}, getClearColor: () => new window.THREE.Color(0),
          getClearAlpha: () => 1, render: () => {}, dispose: () => {},
          shadowMap: { enabled: false }, outputEncoding: 3001,
          capabilities: { isWebGL2: false },
          getSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          getDrawingBufferSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          setRenderTarget: () => {}, getRenderTarget: () => null, clear: () => {}, getContext: () => ({}),
        };
      };
    }
  } catch (err) {
    loadErrors.push(`${relPath}: ${err && err.message}`);
  }
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ev = (code) => window.eval(code);
async function waitFor(desc, cond, timeoutMs = 30000) {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try { ok = !!ev(cond); } catch (e) { ok = false; }
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`タイムアウト(${desc})`);
    await sleep(150);
  }
}
const countOccurrences = (text, marker) => (text || '').split(marker).length - 1;

(async () => {
  console.log('\n[functional] 捕獲フローで豆知識が1回だけ出ること');
  check('全スクリプトが読み込める', loadErrors.length === 0, loadErrors.join(' / '));
  await waitFor('ゲーム本体の関数がそろう',
    `typeof executeCapture === 'function' && typeof showBattleVictoryResults === 'function' && typeof showDexRegistrationQueueThen === 'function' && typeof ENEMY_TYPES !== 'undefined'`);

  const targetName = '大福おばけ';
  const captureLine = ev(`window.getMonsterKnowledgeLine(${JSON.stringify(targetName)}, 'capture')`);
  check('対象の種族に捕獲時の豆知識がある', typeof captureLine === 'string' && captureLine.length > 0, String(captureLine));
  const marker = String(captureLine).split('。')[0]; // 例: 「豆知識: デンプンの老化」

  /* 周辺だけスタブに差し替える (捕獲・豆知識・描画は実物) */
  ev(`window.playBentoCaptureCinematic = async () => {};`);
  ev(`setBattleTimeout = (fn, ms) => setTimeout(fn, ms); window.setBattleTimeout = setBattleTimeout;`);
  ev(`battleScopedTimeout = () => 0;`);       // 戦闘終了後の自動遷移は止めて、シームを手で進める
  ev(`updateCommandUI = () => {};`);          // コマンドUIの再描画はこのテストの対象外
  ev(`Math.random = () => 0;`);               // 捕獲判定を必ず成功させる
  ev(`ENEMY_TYPES.find(t => t.name === ${JSON.stringify(targetName)})._dexIconUrl = 'data:,';`);
  ev(`if (typeof TRAINER !== 'undefined' && TRAINER) TRAINER._iconUrl = 'data:,';`);

  /* 同じ種族2匹の戦闘を用意して、実物の executeCapture で2匹とも捕獲する */
  ev(`(() => {
    const type = ENEMY_TYPES.find(t => t.name === ${JSON.stringify(targetName)});
    const mk = () => ({ type, hp: 10, maxHp: 50, alive: true, isBoss: false });
    battleState = { enemies: [mk(), mk()], targetIdx: 0, isLockedOn: false, forkUsesRemaining: 2, faintedEnemies: [] };
    captureUsesLeft = 3;
  })()`);
  await ev(`executeCapture()`);
  check('1匹目の捕獲で保留が積まれる',
    ev(`pendingRecruits.length === 1 && pendingCaptureKnowledge.length === 1`),
    () => `recruits=${ev('pendingRecruits.length')} knowledge=${ev('pendingCaptureKnowledge.length')}`);
  await ev(`executeCapture()`);
  check('2匹とも捕獲できている (保留の仲間は2匹)',
    ev(`pendingRecruits.length === 2`), () => `recruits=${ev('pendingRecruits.length')}`);
  check('同じ種族の豆知識は1行だけ (匹数ぶん積まれない)',
    ev(`pendingCaptureKnowledge.length === 1 && pendingCaptureKnowledgeNames.length === 1 && pendingCaptureKnowledgeNames[0] === ${JSON.stringify(targetName)}`),
    () => `knowledge=${ev('pendingCaptureKnowledge.length')} names=${ev('JSON.stringify(pendingCaptureKnowledgeNames)')}`);
  check('図鑑の新規登録キューには種族が1つだけ入る',
    ev(`pendingDexNewRegistrations.length === 1`),
    () => `queue=${ev('pendingDexNewRegistrations.length')}`);
  ev(`battleState = null;`);

  /* 勝利リザルト (実物): 豆知識ボックスは1つだけ */
  ev(`showBattleVictoryResults(() => {});`);
  const knowledgeEl = document.getElementById('battle-victory-knowledge');
  check('リザルトに豆知識ボックスが1つだけ描画される',
    knowledgeEl.querySelectorAll('.battle-victory-knowledge-line').length === 1,
    () => `lines=${knowledgeEl.querySelectorAll('.battle-victory-knowledge-line').length}`);
  check('リザルト内の豆知識の出現は1回だけ',
    countOccurrences(knowledgeEl.textContent, marker) === 1,
    () => `count=${countOccurrences(knowledgeEl.textContent, marker)}`);
  check('栄養の説明 (この子を食べると…) は残っている',
    /この子を食べると/.test(knowledgeEl.textContent));
  check('見せた種族が控えに残る',
    ev(`Array.isArray(window.lastBattleKnowledgeShownNames) && window.lastBattleKnowledgeShownNames.length === 1 && window.lastBattleKnowledgeShownNames[0] === ${JSON.stringify(targetName)}`),
    () => JSON.stringify(ev(`window.lastBattleKnowledgeShownNames`)));

  /* 図鑑登録ポップアップ (実物のキュー経由): 同じ豆知識は繰り返さない */
  ev(`showDexRegistrationQueueThen(() => {});`);
  const regEl = document.getElementById('dex-new-registration');
  const triviaEl = document.getElementById('dex-new-registration-trivia');
  check('登録ポップアップが表示される', regEl.style.display === 'flex', () => `display=${regEl.style.display}`);
  check('登録ポップアップで豆知識を繰り返さない',
    countOccurrences(triviaEl.textContent, marker) === 0,
    () => `trivia=${triviaEl.textContent.trim().slice(0, 60)}`);
  document.getElementById('btn-dex-new-registration-close').click();
  check('キューを出し終えたら控えが消える',
    ev(`Array.isArray(window.lastBattleKnowledgeShownNames) && window.lastBattleKnowledgeShownNames.length === 0`),
    () => JSON.stringify(ev(`window.lastBattleKnowledgeShownNames`)));

  /* 戦闘を経ない登録 (合成など) では、従来どおり豆知識が出る */
  ev(`showDexNewRegistration(ENEMY_TYPES.find(t => t.name === ${JSON.stringify(targetName)}));`);
  check('戦闘を経ない登録では豆知識が出る',
    countOccurrences(triviaEl.textContent, marker) === 1 && triviaEl.style.display !== 'none',
    () => `trivia=${triviaEl.textContent.trim().slice(0, 60)}`);
  document.getElementById('btn-dex-new-registration-close').click();

  console.log(`\n[trivia-duplicate] ${passed} passed / ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('テスト実行中に例外:', e);
  process.exit(1);
});
