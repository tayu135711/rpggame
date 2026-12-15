/*
  敵船戦闘の遷移でマップが一瞬見えないことの統合テスト (2026/12/07 追加)

  ユーザーの実機フィードバック「敵船との戦闘になる時一瞬だけマップが
  表示される」の回帰防止。test_e2e_smoke.js と同じ jsdom 環境にゲーム
  全本を読み込み、実際に航行→敵船接触→戦闘開始→逃走→航行再開までを通す。
  遷移中は1ms間隔で画面状態(島オーバーレイ表示・黒フェード濃度・戦闘画面
  表示・遷移画面・戦闘状態)を記録し、「島オーバーレイが隠れているのに
  黒フェードも戦闘画面も遷移画面も出ていない」= マップが見えるサンプルが
  1件も無いことを確かめる。

  原因と修正の詳細は test_sea_battle_transition.js (関数単位) を参照。
  こちらは本物の startSeaBattle / triggerEncounter / メインループを通す。
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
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
// 実ブラウザの rAF はコールバックへ時刻(performance.now 相当)を渡す。
// 渡さないと、漂着・出航カットシーンのように rAF の時刻引数で dt を
// 積算する演出が now=undefined で進まず止まるため、同じ形で渡す。
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
// 2026/12/16 追随(loop15/17): jsdom既定は document.hidden=true(prerender)で、
// 縦持ち・タブ非表示で待ちを消費しない保留タイマーが永遠に発火しない。
// このE2Eは表示中のタブを再現するため、表示中であることを明示する。
Object.defineProperty(window.document, 'hidden', { configurable: true, get: () => false });
Object.defineProperty(window.document, 'visibilityState', { configurable: true, get: () => 'visible' });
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
  createGain() { return { gain: mockAudioParam, connect: () => {} }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {}, frequency: mockAudioParam }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {} }; }
};
window.webkitAudioContext = window.AudioContext;
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.Image = class {
  constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); }
};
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
const windowErrors = [];
window.addEventListener('error', (event) => {
  windowErrors.push(String(event.message || event.error || ''));
});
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

/* ---------------- ドライバ ---------------- */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ev = (code) => window.eval(code);
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail !== undefined ? ' => ' + detail : ''}`); }
}
async function waitFor(desc, cond, timeoutMs = 60000) {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try { ok = typeof cond === 'string' ? !!ev(cond) : !!(await cond()); } catch (e) { ok = false; }
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`タイムアウト(${desc})`);
    await sleep(150);
  }
}
function clickDialogueChoice() {
  return ev(`(() => {
    const b = document.querySelector('#dialogue-choice-options button[data-idx="0"]')
      || document.querySelector('.dialogue-choice-btn')
      || document.querySelector('#shrine-quiz-options button[data-idx="0"]');
    if (b) { b.click(); return true; }
    return false;
  })()`);
}
async function drainDialogues(timeoutMs = 30000) {
  const t0 = Date.now();
  let quietSince = null;
  while (Date.now() - t0 < timeoutMs) {
    if (ev(`typeof window !== 'undefined' && window.dialogueChoiceOpen === true`)) {
      clickDialogueChoice();
      quietSince = null;
      await sleep(150);
      continue;
    }
    if (ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`)) {
      quietSince = null;
      ev(`advanceDialogue();`);
      await sleep(90);
    } else {
      if (quietSince === null) quietSince = Date.now();
      if (Date.now() - quietSince >= 1000) return true;
      await sleep(120);
    }
  }
  return false;
}
function click(sel) {
  const el = document.querySelector(sel);
  if (!el) throw new Error(`要素が無い: ${sel}`);
  el.click();
  return el;
}
const isShownEl = (el) => !!el && el.style.display !== 'none' && el.style.display !== '';
/** 戦闘後・島のモーダル類を1つ進める。進めたら true (test_e2e_smoke と同じ流儀) */
async function pumpModals() {
  if (ev(`typeof window !== 'undefined' && window.dialogueChoiceOpen === true`)) {
    const clicked = clickDialogueChoice();
    if (clicked) { await sleep(150); return true; }
  }
  if (ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`)) {
    ev(`advanceDialogue();`);
    await sleep(80);
    return true;
  }
  const pairs = [
    ['denpa-status-modal', 'btn-denpa-status-next'],
    ['battle-victory-modal', 'btn-battle-victory-close'],
    ['dex-new-registration', 'btn-dex-new-registration-close'],
    ['loot-reveal-modal', 'btn-loot-reveal-next'],
    ['stage-clear-modal', 'btn-stage-clear-close'],
    ['sea-area-notice-modal', 'btn-sea-area-notice-close'],
    // 2026/12/07 追加(順次解放): ステージ解放の演出も島で出るため閉じる
    ['stage-unlock-reveal-modal', 'btn-stage-unlock-reveal-close'],
  ];
  for (const [modalId, btnId] of pairs) {
    const m = document.getElementById(modalId);
    if (m && m.style.display === 'flex') {
      const btn = document.getElementById(btnId);
      if (btn) { btn.click(); await sleep(120); return true; }
    }
  }
  const loginBonus = document.getElementById('login-bonus-modal');
  if (loginBonus && loginBonus.style.display === 'flex') {
    const claim = document.getElementById('btn-login-bonus-claim');
    if (claim && !claim.disabled) { claim.click(); await sleep(120); }
    const close = document.getElementById('btn-login-bonus-close');
    if (close) { close.click(); await sleep(120); return true; }
  }
  const dailyNotice = document.getElementById('daily-notice-modal');
  if (dailyNotice && dailyNotice.classList.contains('show')) {
    const btn = document.getElementById('btn-daily-notice-ok');
    if (btn) { btn.click(); await sleep(120); return true; }
  }
  const dia = document.getElementById('diamond-confirm-panel');
  if (isShownEl(dia)) {
    const btn = document.getElementById('btn-diamond-confirm-no');
    if (btn) { btn.click(); await sleep(120); return true; }
  }
  if (ev(`!!window.confirmDialogOpen`)) {
    const no = document.getElementById('btn-generic-confirm-no');
    if (no) { no.click(); await sleep(150); return true; }
  }
  return false;
}

/* ---------------- 画面状態サンプラ ---------------- */
const samples = [];
let samplerTimer = null;
function sampleNow() {
  const io = document.getElementById('island-overlay');
  const fl = document.getElementById('encounter-flash');
  const bo = document.getElementById('battle-overlay');
  const st = document.getElementById('scene-transition-screen');
  const ex = document.getElementById('encounter-exclaim');
  let flash = -1;
  try { flash = fl ? Math.round(parseFloat(window.getComputedStyle(fl).opacity) * 100) / 100 : -1; } catch (e) { /* noop */ }
  samples.push([
    Date.now(),
    io ? io.style.display : '?',
    flash,
    bo ? bo.style.display : '?',
    st && st.classList.contains('is-active') ? 1 : 0,
    ev(`(typeof battleState !== 'undefined' && !!battleState) ? 1 : 0`),
    ev(`(typeof window.isSeaBattleActive === 'function' && window.isSeaBattleActive()) ? 1 : 0`),
    ex && ex.classList.contains('show') ? 1 : 0,
  ]);
  if (samples.length > 200000) samples.shift();
}

(async () => {
  const watchdog = setTimeout(() => {
    console.log(`\n[FAIL] 全体タイムアウト`);
    console.log(`結果: ${passed} passed / ${failed + 1} failed`);
    process.exit(1);
  }, 10 * 60 * 1000);
  try {
    check('全スクリプトが読み込みエラーなく起動する', loadErrors.length === 0, loadErrors.slice(0, 3).join(' / '));
    if (loadErrors.length) throw new Error('読み込みエラーがあるため中断');
    ev(`(() => { let s = 20261207 >>> 0; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })()`);
    ev(`window.battleTimeScale = 3;`);
    ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);

    /* ===== 新規開始 → 島 ===== */
    click('#btn-title-new');
    await waitFor('見た目選択が開く', () => {
      const m = document.getElementById('appearance-modal');
      return !!m && m.classList.contains('show');
    }, 20000);
    { const ni=document.getElementById('appearance-name-input'); if(ni && !ni.value) ni.value='テスト'; } click('#btn-appearance-start');
    // 2026/12/16 修正(公開CI失敗の横展開): openingCutscenePlaying は初期値も
    // false で開始前に即成立するため、終了時に同期で開く開始会話まで含めて待つ
    // (smoke版・迷宮Phase2版と同じ形。従来は後段の drainDialogues の
    // タイミングで偶然吸収されていた)。
    await waitFor('島に着く', `typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying === false && typeof islandPlayer !== 'undefined' && !!islandPlayer && typeof dialogueOpen !== 'undefined' && dialogueOpen`, 60000);
    await drainDialogues(30000);
    check('新規開始から島に到着する', true);

    /* ===== ステージ1クリア済み+強いパーティを仕込む ===== */
    ev(`(() => {
      openedChestIds.add('stage-cleared:1');
      STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
      const mk = (idx, lv) => deserializeMonster({
        typeName: ENEMY_TYPES[idx].name,
        evolved: false,
        freshnessElapsedMs: 0,
        hp: 9999, maxHp: 9999, atk: 500, level: lv, exp: 0, rarity: 3,
        mp: 100, maxMp: 100,
        equips: { head: null, body: null, hand: null, foot: null },
      }, () => null);
      party.length = 0;
      party.push(mk(3, 30), mk(10, 30));
      if (typeof hero !== 'undefined' && hero) { hero.lv = 30; hero.maxHp = 9999; hero.hp = 9999; }
      // 戦闘実習チュートリアルは済んだことにする (実習中はボタンが1つしか有効にならない)
      if (typeof window.storyFlags !== 'undefined') {
        window.storyFlags.seenTakeoBattlePractice = true;
        window.storyFlags.seenNutritionTutorial = true;
      }
      coins = 9999;
      saveGame(false);
    })()`);
    check('船移動が解放されている', ev(`window.isSailingUnlocked ? window.isSailingUnlocked() : false`));

    /* ===== 出航 ===== */
    ev(`startSailing()`);
    await waitFor('航行開始', `window.isSailingActive && window.isSailingActive()`, 30000);
    check('航行が始まる', true);
    const ships = ev(`window.getSailEnemyShips ? window.getSailEnemyShips() : []`);
    check('第1海域に敵船がいる', ships.some(s => s.areaId === 1 && s.mode === 'patrol'), JSON.stringify(ships));

    /* ===== サンプリング開始 → 敵船に接触 ===== */
    samplerTimer = setInterval(sampleNow, 1);
    const t0 = Date.now();
    let contacted = false;
    for (;;) {
      const st = ev(`(() => ({
        sea: window.isSeaBattleActive ? window.isSeaBattleActive() : false,
        battle: (typeof battleState !== 'undefined' && !!battleState),
        dlg: (typeof dialogueOpen !== 'undefined' && dialogueOpen),
        confirm: window.confirmDialogOpen === true,
        sailing: window.isSailingActive ? window.isSailingActive() : false,
      }))()`);
      if (st.sea || st.battle) { contacted = true; break; }
      if (Date.now() - t0 > 120000) break;
      // 2026/12/09 修正(夜間点検): 島の出迎えなどの3択が開いたまま進まなくなるため、選択肢を選ぶ
      if (ev(`typeof window !== 'undefined' && window.dialogueChoiceOpen === true`)) { clickDialogueChoice(); await sleep(150); continue; }
      if (st.dlg) { ev(`advanceDialogue();`); await sleep(100); continue; }
      if (st.confirm) { click('#btn-generic-confirm-yes'); await sleep(100); continue; }
      if (!st.sailing) { ev(`startSailing()`); await sleep(300); continue; }
      // 船を一番近い巡回中の敵船の真上に置く (接触判定は本物の updateSailing が行う)
      ev(`(() => {
        const ships = window.getSailEnemyShips().filter(s => s.areaId === 1 && s.mode === 'patrol');
        if (!ships.length) return;
        const boat = islandPort.userData.boat;
        const s = ships[0];
        boat.position.set(s.x, boat.position.y, s.z);
      })()`);
      if (Date.now() - t0 > 120000) break;
      await sleep(200);
    }
    check('敵船に接触して海上戦闘が始まる', contacted);

    /* ===== 戦闘画面到達まで待つ ===== */
    let battleShown = false;
    const tb = Date.now();
    for (;;) {
      const st = ev(`(() => ({
        battle: (typeof battleState !== 'undefined' && !!battleState),
        shown: (() => { const b = document.getElementById('battle-overlay'); return !!b && b.style.display !== 'none' && b.style.display !== ''; })(),
        seaBg: !!window.__seaBattleBg,
      }))()`);
      if (st.battle && st.shown) { battleShown = true; break; }
      if (Date.now() - tb > 120000) break;
      await sleep(200);
    }
    // 背景フラグが立ち、サンプラーが戦闘状態のサンプルを数件記録するまで待つ
    // (固定500msだと負荷時にサンプルが足りないまま解析に入ることがある)
    {
      const t0 = Date.now();
      while (Date.now() - t0 < 10000) {
        const bgOk = ev(`!!window.__seaBattleBg`);
        const battleSamples = samples.filter(s => s[5] === 1).length;
        if (bgOk && battleSamples >= 5) break;
        await sleep(50);
      }
    }
    clearInterval(samplerTimer);
    samplerTimer = null;
    check('戦闘画面に到達する', battleShown);
    check('海の戦闘背景フラグが立つ', ev(`!!window.__seaBattleBg`));

    /* ===== フレーム解析: マップが見えるサンプルが無いこと ===== */
    const seaIdx = samples.findIndex(s => s[6] === 1);
    const battleIdx = samples.findIndex(s => s[5] === 1);
    const exposed = samples.filter(s => s[1] === 'none' && s[2] < 0.99 && (s[3] === 'none' || s[3] === '') && s[4] === 0);
    check('海上戦闘の開始が記録されている', seaIdx >= 0, `samples=${samples.length}`);
    check('戦闘状態の開始が記録されている', battleIdx >= 0);
    check('マップが見えるサンプルが0件', exposed.length === 0,
      exposed.length ? JSON.stringify(exposed.slice(0, 5)) : undefined);
    // 「！」演出中は航行画面が見えたままであること (島オーバーレイ表示中)。
    // 「！」の表示クラスは戦闘画面が出た後もしばらく残るため、戦闘画面も
    // 黒フェードも出ていない「！」サンプルだけを見る。
    const exclaimExposed = samples.filter(s => s[7] === 1 && s[1] === 'none' && s[2] < 0.99 && (s[3] === 'none' || s[3] === '') && s[4] === 0);
    check('「！」演出中に航行画面が消えたままのサンプルが無い', exclaimExposed.length === 0,
      JSON.stringify(exclaimExposed.slice(0, 3)));

    /* ===== 逃走 → 航行再開 ===== */
    let resumed = false;
    const tf = Date.now();
    let lastFleeLog = 0;
    for (;;) {
      const st = ev(`(() => ({
        battle: (typeof battleState !== 'undefined' && !!battleState),
        sailing: window.isSailingActive ? window.isSailingActive() : false,
        io: (() => { const o = document.getElementById('island-overlay'); return o ? o.style.display : '?'; })(),
        resolving: !!window.isBattleResolving,
        dlg: (typeof dialogueOpen !== 'undefined' && dialogueOpen),
        runEnabled: (() => { const b = document.getElementById('btn-run'); return !!b && !b.disabled; })(),
        atkEnabled: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && !b.disabled; })(),
      }))()`);
      if (!st.battle && st.sailing && st.io !== 'none') { resumed = true; break; }
      if (Date.now() - lastFleeLog > 15000) {
        lastFleeLog = Date.now();
        const extra = ev(`(() => {
          const shown = [];
          document.querySelectorAll('[id$="-modal"]').forEach(m => {
            if (m.style.display === 'flex' || m.classList.contains('show')) shown.push(m.id);
          });
          return {
            shown,
            active: (typeof activeFighter !== 'undefined' && activeFighter) ? activeFighter.name : null,
            enemies: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.map(e => e.hp) : null,
            sea: window.isSeaBattleActive ? window.isSeaBattleActive() : null,
            status: (document.getElementById('battle-action-status') || {}).textContent || null,
            queue: (typeof turnQueue !== 'undefined') ? turnQueue.length : null,
            pending: (typeof pendingActions !== 'undefined') ? pendingActions.length : null,
            performing: (typeof isBattlePerforming !== 'undefined') ? isBattlePerforming : null,
            practice: (typeof battleTutorialPracticeActive !== 'undefined') ? battleTutorialPracticeActive : null,
            choice: window.dialogueChoiceOpen === true,
          };
        })()`);
        console.log(`  [flee wait] ${JSON.stringify({ ...st, ...extra, errs: windowErrors.slice(-2) })}`);
      }
      if (await pumpModals()) continue;
      if (st.battle && !st.resolving && st.runEnabled) { click('#btn-run'); await sleep(400); continue; }
      if (st.battle && !st.resolving && st.atkEnabled) { click('#btn-normal-atk'); await sleep(400); continue; }
      if (Date.now() - tf > 240000) break;
      await sleep(300);
    }
    check('逃走後に航行が再開する', resumed);
  } catch (e) {
    failed++;
    console.log(`  [FAIL] 例外: ${e && e.message}`);
  } finally {
    if (samplerTimer) clearInterval(samplerTimer);
    clearTimeout(watchdog);
    console.log(`\n結果: ${passed} passed / ${failed} failed`);
    process.exit(failed ? 1 : 0);
  }
})();
