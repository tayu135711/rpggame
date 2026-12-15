/*
  ステージ9 衛兵3戦の会話追加の機械検証 (2026/12/11 追加、ユーザー決定)

  背景: カニ衛兵隊長・壱/弐/参の3戦は通常戦扱いで会話が無く、
  「カニロード以前のストーリーが起きていない」の正体だった。
  入場時の一言(壱=制止、弐=焦り、参=忠誠と不安)と勝利後の一言で
  「カニロードが操られている」伏線を進める会話を追加した。

  検証項目:
  - 3戦それぞれで入場会話が発火し、既読フラグが立つ
  - 勝利フック(onArenaEnemyCleared)で勝利会話が発火し、会話の後に次のゲートが出る
  - 一度だけ: 再入場・再勝利では会話が出ず、ゲートは即出る
  - 戦闘の扱いが不変: 衛兵は isGuardBoss のまま、逃走不可、捕獲ロック対象の種のまま
  - 追加したセリフに主人公の一人称(ぼく/わたし)が無い(主人公のセリフ自体が無い)
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const legacyScripts = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/)[1]
  .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
  .split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);

const dom = new JSDOM(htmlContent, { url: 'http://localhost:5173/', runScripts: 'dangerously', pretendToBeVisual: true });
const { window } = dom;
const document = window.document;
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
window.matchMedia = (q) => ({ matches: false, media: q, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false });
const mockAudioParam = { value: 1, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} };
window.AudioContext = class { createGain() { return { gain: mockAudioParam, connect: () => {} }; } createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {} }; } createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {} }; } };
window.webkitAudioContext = window.AudioContext;
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.Image = class { constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); } };
window.HTMLCanvasElement.prototype.getContext = function (type) {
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
  if (!fs.existsSync(fullPath)) { loadErrors.push(`${relPath}: missing`); continue; }
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try { jsCode = transformSync(fullPath, rawCode).code; }
    catch (e) { loadErrors.push(`${relPath}: ${e.message}`); continue; }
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
  } catch (err) { loadErrors.push(`${relPath}: ${err && err.message}`); }
}
const ev = (code) => window.eval(code);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}


async function drainDialogues() {
  for (let i = 0; i < 80; i++) {
    const btn = document.querySelector('#dialogue-choice-options .dialogue-choice-btn');
    if (btn) { btn.click(); await sleep(120); continue; }
    if (!ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`)) return;
    ev(`advanceDialogue();`);
    await sleep(120);
  }
}
const flag = (k) => ev(`!!(typeof storyFlags !== 'undefined' && storyFlags['${k}'])`);

const dialogueIsOpen = () => ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`);
const guardFieldEnemy = () => ev(`(() => {
  const g = (typeof enemies !== 'undefined' ? enemies : []).find(e => e && e.isGuardBoss);
  return g ? { typeIdx: g.typeIdx, isGuardBoss: !!g.isGuardBoss, name: g.type && g.type.name } : null;
})()`);
const gateLabel = () => ev(`(() => {
  const g = (typeof bossGate !== 'undefined' && bossGate) ? bossGate : null;
  return g ? (g.label || g.promptLabel || '') : '';
})()`);

(async () => {
  check('全スクリプトが読み込みエラーなく起動する', loadErrors.length === 0, loadErrors.slice(0, 3).join(' / '));
  ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);
  ev(`(() => { try { loginBonusLastDate = '2999-01-01'; loginBonusDismissedDate = '2999-01-01'; } catch (e) {} })();`);
  document.getElementById('btn-title-new').click();
  await sleep(500);
  const apBtn = document.getElementById('btn-appearance-start');
  { const ni=document.getElementById('appearance-name-input'); if(ni && !ni.value) ni.value='テスト'; } if (apBtn) apBtn.click();
  for (let i = 0; i < 200; i++) {
    if (ev(`typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying === false && typeof islandPlayer !== 'undefined' && !!islandPlayer`)) break;
    await sleep(300);
  }
  await drainDialogues();

  const guardNames = { 1: 'カニ衛兵隊長・壱', 2: 'カニ衛兵隊長・弐', 3: 'カニ衛兵隊長・参' };
  const nextGateNames = { 1: 'カニ衛兵隊長・弐', 2: 'カニ衛兵隊長・参', 3: 'タケオ' };

  for (const n of [1, 2, 3]) {
    // ---- 入場会話 ----
    ev(`setupStage9Arena(${n});`);
    await sleep(800);
    check(`衛兵${n}: 入場会話が開く`, dialogueIsOpen());
    await drainDialogues();
    check(`衛兵${n}: 入場会話のフラグが立つ`, flag(`stage9-guard${n}-intro`));

    // ---- 戦闘の扱いが不変 ----
    const g = guardFieldEnemy();
    check(`衛兵${n}: フィールドに衛兵がいる`, !!g, JSON.stringify(g));
    if (g) {
      check(`衛兵${n}: 種は${guardNames[n]}のまま`, g.name === guardNames[n], JSON.stringify(g));
      check(`衛兵${n}: isGuardBoss のまま`, g.isGuardBoss === true);
    }
    check(`衛兵${n}: 逃走不可のまま`,
      ev(`(() => { const keep = (typeof battleState !== 'undefined') ? battleState : null;
        battleState = { enemies: [{ hp: 10, isGuardBoss: true }] };
        const r = (typeof battleFleeBlocked === 'function') ? battleFleeBlocked() : false;
        battleState = keep; return r; })()`));
    check(`衛兵${n}: 捕獲ロック対象の種のまま(初回捕獲不可・再戦可の現行ルール)`,
      ev(`(() => typeof isBossSpeciesForCapture === 'function'
        && isBossSpeciesForCapture({ isGuardBoss: true, typeIdx: ${35 + n}, type: ENEMY_TYPES[${35 + n}] }))()`));

    // ---- 勝利会話 → 次のゲート ----
    ev(`if (typeof window.onArenaEnemyCleared === 'function') { const cb = window.onArenaEnemyCleared; window.onArenaEnemyCleared = null; cb(); }`);
    await sleep(400);
    check(`衛兵${n}: 勝利会話が開く`, dialogueIsOpen());
    await drainDialogues();
    check(`衛兵${n}: 勝利会話のフラグが立つ`, flag(`stage9-guard${n}-win`));
    check(`衛兵${n}: 勝利会話の後に次のゲート(${nextGateNames[n]})が出る`,
      gateLabel().includes(nextGateNames[n]), gateLabel());

    // ---- 一度だけ: 再入場・再勝利では会話が出ない ----
    ev(`setupStage9Arena(${n});`);
    await sleep(800);
    check(`衛兵${n}: 再入場では入場会話が出ない`, !dialogueIsOpen());
    ev(`if (typeof window.onArenaEnemyCleared === 'function') { const cb = window.onArenaEnemyCleared; window.onArenaEnemyCleared = null; cb(); }`);
    await sleep(400);
    check(`衛兵${n}: 再勝利では勝利会話が出ずゲートが即出る`,
      !dialogueIsOpen() && gateLabel().includes(nextGateNames[n]), gateLabel());
  }

  // ---- セリフの文面(ソース確認) ----
  const stage9Src = fs.readFileSync(path.join(repoRoot, 'js/maze-stage9.ts'), 'utf8');
  check('入場・勝利のキーがテンプレートで配線されている',
    stage9Src.includes('stage9-guard${n}-intro') && stage9Src.includes('stage9-guard${n}-win'));
  check('伏線: 参の勝利で「もう自分じゃない」まで進む', stage9Src.includes('もう 自分じゃない'));
  check('伏線: 弐の勝利で「前はこんな命令」まで進む', stage9Src.includes('前は こんな命令'));
  const guardBlock = stage9Src.slice(stage9Src.indexOf('guardIntroLines'), stage9Src.indexOf('stage9-takeo-join'));
  check('追加したセリフに主人公の一人称(ぼく/わたし)が無い', !/ぼく|わたし/.test(guardBlock));
  check('紋章の由来の一言が配線されている', stage9Src.includes('stage9-crest-done'));

  console.log(`\n結果: ${passed} passed / ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('ERR', e); process.exit(1); });
