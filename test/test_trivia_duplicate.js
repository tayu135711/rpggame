/*
  test/test_trivia_duplicate.js — 捕獲時の豆知識・設定断片の表示場所の回帰テスト

  2026/12/04 追加: 豆知識の重複表示(リザルトに2つ並ぶ・ポップアップでもう一度出る)を直した。
  2026/12/07 変更(豆知識の表示場所): ユーザーの提案で、豆知識は捕獲の発表画面
  (図鑑登録ポップアップ、キャラと名前が出る画面)で見せる形に戻した。
  勝利リザルトでは豆知識を出さず、「この戦闘で新しく開いた設定断片」だけを知らせる。
  新しく開いた断片は、戦闘開始時の解放状態との差分で拾う
  (捕獲で開く分はポップアップ、レベル到達・倒すで開く分はリザルト、食べる分は食べた直後)。

  このテストは test_e2e_smoke.js と同じ jsdom 環境にゲーム全本を読み込み、
  実物の executeCapture / showBattleVictoryResults /
  showDexRegistrationQueueThen / showDexNewRegistration を駆動して、
  - 豆知識が発表画面で1回だけ出ること(リザルトでは出ない)
  - 捕獲で開いた設定断片が発表画面に出ること
  - 倒して開いた設定断片(捕獲できないボス)がリザルトに出ること
  - 食べて開く断片が差分で拾えること
  を確認する。周辺のタイマー・演出・コマンドUI再描画だけをスタブに差し替え、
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
  else { failed++; console.log(`  [FAIL] ${name}${detail !== undefined ? ' => ' + (typeof detail === 'function' ? detail() : detail) : ''}`); }
}

/* ================= 静的チェック: 配線が外れていないこと ================= */
console.log('\n[static] 豆知識・設定断片の表示場所の配線');
{
  const cmd = read('js/battle-commands.ts');
  const bui = read('js/battle-ui.ts');
  const dex = read('js/island-dex.ts');
  const lore = read('js/monster-lore.ts');
  const stomach = read('js/stomach.ts');
  check('捕獲側: リザルト向け豆知識の保留キューは廃止されている',
    !/pendingCaptureKnowledge/.test(cmd) && !/pendingCaptureKnowledge/.test(bui));
  check('戦闘開始時: 設定の解放状態を控える(差分検出の土台)',
    /battleLoreSnapshot = \{\};/.test(bui) && /snapshotLoreUnlocks/.test(bui));
  check('リザルト: 差分で新しく開いた断片を拾い、登録ポップアップ行きは残す',
    /queueNewLoreUnlocks\(nm, battleLoreSnapshot\[nm\]\)/.test(bui) && /popupBoundNames/.test(bui));
  check('リザルト: 豆知識そのものは描画しない',
    !/getMonsterKnowledgeLine/.test(bui) && !/lastBattleKnowledgeShownNames/.test(bui));
  check('発表画面: 豆知識を常に出す(「すでに見せた」控えで消さない)',
    !/knowledgeAlreadyShown/.test(dex) && /getMonsterKnowledgeLine\(type\.name, 'dex'\)/.test(dex));
  check('発表画面: 栄養の行と設定断片の欄がある',
    /この子を食べると/.test(dex) && /dex-new-registration-lore/.test(dex) && /consumeLoreUnlocks\(type\.name\)/.test(dex));
  check('発表画面: 中身が無いときは空の枠を隠す',
    /triviaEl\.style\.display = triviaEl\.textContent\.trim\(\) \? '' : 'none';/.test(dex));
  check('設定側: 差分検出と知らせ待ちの仕組みがある',
    /function snapshotLoreUnlocks/.test(lore) && /function queueNewLoreUnlocks/.test(lore) && /function consumeLoreUnlocks/.test(lore));
  check('食べる場面: 設定の知らせは出さない(図鑑で見る。差分検出と消費だけ行う)',
    /loreBeforeEat/.test(stomach) && !/loreOpenedByEat/.test(stomach) && !/の設定が開いた/.test(stomach));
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

window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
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
  console.log('\n[functional] 捕獲フローで豆知識と設定断片が出る場所');
  check('全スクリプトが読み込める', loadErrors.length === 0, loadErrors.join(' / '));
  await waitFor('ゲーム本体の関数がそろう',
    `typeof executeCapture === 'function' && typeof showBattleVictoryResults === 'function' && typeof showDexRegistrationQueueThen === 'function' && typeof ENEMY_TYPES !== 'undefined' && typeof window.snapshotLoreUnlocks === 'function'`);

  const targetName = '大福おばけ';
  const captureLine = ev(`window.getMonsterKnowledgeLine(${JSON.stringify(targetName)}, 'capture')`);
  check('対象の種族に捕獲時の豆知識がある', typeof captureLine === 'string' && captureLine.length > 0, String(captureLine));
  const marker = String(captureLine).split('。')[0]; // 例: 「豆知識: 団子が固くなる理由」
  const lore1 = ev(`window.getMonsterLore(${JSON.stringify(targetName)})[0]`);
  check('対象の種族に設定断片の1つ目がある', typeof lore1 === 'string' && lore1.length > 0, String(lore1));
  const lore1Marker = String(lore1).slice(0, 12);

  /* 周辺だけスタブに差し替える (捕獲・豆知識・描画は実物) */
  ev(`window.playBentoCaptureCinematic = async () => {};`);
  ev(`setBattleTimeout = (fn, ms) => setTimeout(fn, ms); window.setBattleTimeout = setBattleTimeout;`);
  ev(`battleScopedTimeout = () => 0;`);       // 戦闘終了後の自動遷移は止めて、シームを手で進める
  ev(`updateCommandUI = () => {};`);          // コマンドUIの再描画はこのテストの対象外
  ev(`Math.random = () => 0;`);               // 捕獲判定を必ず成功させる
  ev(`ENEMY_TYPES.find(t => t.name === ${JSON.stringify(targetName)})._dexIconUrl = 'data:,';`);
  ev(`if (typeof TRAINER !== 'undefined' && TRAINER) TRAINER._iconUrl = 'data:,';`);

  /* 戦闘開始時の控えに相当する解放状態を、捕獲の前に取っておく */
  ev(`battleLoreSnapshot = {}; battleLoreSnapshot[${JSON.stringify(targetName)}] = window.snapshotLoreUnlocks(${JSON.stringify(targetName)});`);
  check('捕獲前は設定断片が開いていない',
    ev(`window.getMonsterLoreState(${JSON.stringify(targetName)}).unlocks.every(u => !u)`));

  /* 同じ種族2匹の戦闘を用意して、実物の executeCapture で2匹とも捕獲する */
  ev(`(() => {
    const type = ENEMY_TYPES.find(t => t.name === ${JSON.stringify(targetName)});
    const mk = () => ({ type, hp: 10, maxHp: 50, alive: true, isBoss: false });
    battleState = { enemies: [mk(), mk()], targetIdx: 0, isLockedOn: false, forkUsesRemaining: 2, faintedEnemies: [] };
    captureUsesLeft = 3;
  })()`);
  await ev(`executeCapture()`);
  check('1匹目の捕獲で保留が積まれる',
    ev(`pendingRecruits.length === 1`),
    () => `recruits=${ev('pendingRecruits.length')}`);
  await ev(`executeCapture()`);
  check('2匹とも捕獲できている (保留の仲間は2匹)',
    ev(`pendingRecruits.length === 2`), () => `recruits=${ev('pendingRecruits.length')}`);
  check('図鑑の新規登録キューには種族が1つだけ入る',
    ev(`pendingDexNewRegistrations.length === 1`),
    () => `queue=${ev('pendingDexNewRegistrations.length')}`);
  check('捕獲で設定断片の1つ目が開いた状態になる',
    ev(`window.getMonsterLoreState(${JSON.stringify(targetName)}).unlocks[0] === true`));
  ev(`battleState = null;`);

  /* 勝利リザルト (実物): 豆知識は出ず、登録ポップアップ行きの断片は控えたまま */
  ev(`showBattleVictoryResults(() => {});`);
  const knowledgeEl = document.getElementById('battle-victory-knowledge');
  check('リザルトに豆知識は出ない',
    countOccurrences(knowledgeEl.textContent, marker) === 0,
    () => `text=${knowledgeEl.textContent.trim().slice(0, 60)}`);
  check('リザルトに栄養の行も出ない (発表画面へ移った)',
    !/この子を食べると/.test(knowledgeEl.textContent));
  check('捕獲で開いた断片はポップアップ行きとして控えられている',
    ev(`window.peekLoreUnlocks().some(u => u.name === ${JSON.stringify(targetName)} && u.tier === 0)`),
    () => JSON.stringify(ev(`window.peekLoreUnlocks()`)));

  /* 図鑑登録ポップアップ (実物のキュー経由): 豆知識と設定断片が出る */
  ev(`showDexRegistrationQueueThen(() => {});`);
  const regEl = document.getElementById('dex-new-registration');
  const triviaEl = document.getElementById('dex-new-registration-trivia');
  const loreEl = document.getElementById('dex-new-registration-lore');
  check('登録ポップアップが表示される', regEl.style.display === 'flex', () => `display=${regEl.style.display}`);
  check('発表画面に豆知識が1回だけ出る',
    countOccurrences(triviaEl.textContent, marker) === 1,
    () => `trivia=${triviaEl.textContent.trim().slice(0, 80)}`);
  check('発表画面に栄養の行が出る',
    /この子を食べると/.test(triviaEl.textContent),
    () => `trivia=${triviaEl.textContent.trim().slice(0, 80)}`);
  check('発表画面に新しく開いた設定断片が出る',
    !!loreEl && loreEl.style.display !== 'none' && loreEl.textContent.includes(lore1Marker),
    () => `lore=${loreEl ? loreEl.textContent.trim().slice(0, 80) : '(なし)'}`);
  check('発表画面で控えが消費される',
    ev(`!window.peekLoreUnlocks().some(u => u.name === ${JSON.stringify(targetName)})`),
    () => JSON.stringify(ev(`window.peekLoreUnlocks()`)));
  document.getElementById('btn-dex-new-registration-close').click();

  /* 戦闘を経ない登録 (合成など) でも、発表画面に豆知識が出る */
  ev(`showDexNewRegistration(ENEMY_TYPES.find(t => t.name === ${JSON.stringify(targetName)}));`);
  check('戦闘を経ない登録でも豆知識が出る',
    countOccurrences(triviaEl.textContent, marker) === 1 && triviaEl.style.display !== 'none',
    () => `trivia=${triviaEl.textContent.trim().slice(0, 60)}`);
  document.getElementById('btn-dex-new-registration-close').click();

  /* 倒して開く断片 (捕獲できない種族) はリザルトに出る */
  const bossName = '水しぶきの分身';
  const bossLore1 = ev(`window.getMonsterLore(${JSON.stringify(bossName)})[0]`);
  const bossMarker = String(bossLore1).slice(0, 12);
  ev(`battleLoreSnapshot = {}; battleLoreSnapshot[${JSON.stringify(bossName)}] = window.snapshotLoreUnlocks(${JSON.stringify(bossName)});`);
  check('倒す前はその種族の設定断片が開いていない',
    ev(`window.getMonsterLoreState(${JSON.stringify(bossName)}).unlocks[0] === false`));
  ev(`openedChestIds.add('stage-cleared:5');`);
  ev(`showBattleVictoryResults(() => {});`);
  check('倒して開いた断片がリザルトに出る',
    knowledgeEl.textContent.includes(bossMarker) && /設定が開いた/.test(knowledgeEl.textContent),
    () => `text=${knowledgeEl.textContent.trim().slice(0, 80)}`);
  check('リザルトで控えが消費される',
    ev(`!window.peekLoreUnlocks().some(u => u.name === ${JSON.stringify(bossName)})`),
    () => JSON.stringify(ev(`window.peekLoreUnlocks()`)));

  /* 食べて開く断片 (4つ目) は差分で拾える */
  const eatBefore = ev(`window.snapshotLoreUnlocks(${JSON.stringify(targetName)})`);
  check('食べる前は4つ目の断片が閉じている',
    ev(`window.getMonsterLoreState(${JSON.stringify(targetName)}).unlocks[3] === false`));
  ev(`window.markMonsterEaten(${JSON.stringify(targetName)});`);
  ev(`window.queueNewLoreUnlocks(${JSON.stringify(targetName)}, ${JSON.stringify(eatBefore)});`);
  check('食べると4つ目の断片が知らせ待ちに入る',
    ev(`window.peekLoreUnlocks().some(u => u.name === ${JSON.stringify(targetName)} && u.tier === 3)`),
    () => JSON.stringify(ev(`window.peekLoreUnlocks()`)));
  ev(`window.consumeLoreUnlocks();`);

  /* レベル到達で開く断片 (2つ目・3つ目) も差分で拾える */
  const lvBefore = ev(`window.snapshotLoreUnlocks(${JSON.stringify(targetName)})`);
  ev(`window.recordLoreMaxLevel(${JSON.stringify(targetName)}, 30);`);
  ev(`window.queueNewLoreUnlocks(${JSON.stringify(targetName)}, ${JSON.stringify(lvBefore)});`);
  check('Lv30到達で2つ目と3つ目の断片が知らせ待ちに入る',
    ev(`window.peekLoreUnlocks().filter(u => u.name === ${JSON.stringify(targetName)}).map(u => u.tier).sort().join(',') === '1,2'`),
    () => JSON.stringify(ev(`window.peekLoreUnlocks()`)));
  ev(`window.consumeLoreUnlocks();`);
  check('同じ差分をもう一度取っても二重に積まれない',
    ev(`(window.queueNewLoreUnlocks(${JSON.stringify(targetName)}, window.snapshotLoreUnlocks(${JSON.stringify(targetName)})), window.peekLoreUnlocks().length === 0)`));

  console.log(`\n[trivia-duplicate] ${passed} passed / ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('テスト実行中に例外:', e);
  process.exit(1);
});
