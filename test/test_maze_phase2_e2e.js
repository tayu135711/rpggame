/*
  E2E通しプレイテスト: 迷宮再設計 Phase 2 編 (2026/12/09 追加)
  test_e2e_lategame.js と同じ jsdom ハーネスで、ステージ2・3を
  1階 → 2階 → ボス撃破 → 帰還まで通し、Phase 2 の仕掛けを実操作で確かめる:

    ステージ2: 水門で水を抜く → 池底の金の宝箱ともち兵隊 → 水を戻す →
      炭水化物の栄養の扉 → 池底のひび割れ石 → 2階(橋のずれ・回復スポット・
      池底ショートカット・竹の影の落とし穴 → 竹の行灯) → ボス撃破 → 帰還
    ステージ3: 色の順番パズル(間違いリセット → 正順で開く) → ビタミンの
      栄養の扉とフルーツの棚 → ゼリーの床 → 偽の部屋の棚 → メロンの木 →
      2階(扉のずれ・ショートカット・回復スポット) → ボス撃破 → 帰還

  到達状態はフィクスチャ(ステージ1クリア済み・強い仲間3体)で用意し、
  仕掛けの操作はテレポート+Zキーという実操作の組み合わせで通す。
  ダメージ計算・勝敗判定・解放判定はすべて実物を使う。乱数は種を固定する。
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

console.log(`[e2e-lategame] ${legacyScripts.length}本のスクリプトを読み込んで、中盤〜終盤を通しで遊びます...\n`);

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
// Canvas 2D: お絵かき解析が読む getImageData は、要求サイズぶんのバッファを返す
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
  else {
    failed++;
    // 2026/12/08 修正(夜間監査): detail が関数の場合は評価して出す(関数ソースの表示を防ぐ)
    let d = '';
    try { d = (typeof detail === 'function') ? detail() : detail; } catch (e) { d = '(detail取得失敗)'; }
    console.log(`  [FAIL] ${name}${d !== undefined && d !== '' ? ' => ' + d : ''}`);
  }
}
function dumpState() {
  try {
    return ev(`(() => { try {
      return JSON.stringify({
        stage: (typeof currentStageNo !== 'undefined') ? currentStageNo : null,
        mode: (typeof currentMapMode !== 'undefined') ? currentMapMode : null,
        floor: (typeof stage1Floor !== 'undefined') ? stage1Floor : null,
        battle: (typeof battleState !== 'undefined' && battleState) ? 'in' : 'out',
        resolving: !!window.isBattleResolving,
        dialogue: (typeof dialogueOpen !== 'undefined') ? dialogueOpen : null,
        island: (document.getElementById('island-overlay') || {}).style ? document.getElementById('island-overlay').style.display : null,
        coins: (typeof coins !== 'undefined') ? coins : null,
        diamonds: (typeof diamonds !== 'undefined') ? diamonds : null,
        proofs: (typeof stageProofs !== 'undefined') ? stageProofs : null,
        party: (typeof party !== 'undefined') ? party.length : null,
        allyHps: (typeof window.getPlayerFighters === 'function') ? window.getPlayerFighters().map(f => f.name + ':' + Math.max(0, Math.ceil(f.hp)) + '/' + f.maxHp) : null,
        enemyHp: (typeof window.currentEnemy === 'function' && window.currentEnemy()) ? (window.currentEnemy().hp + '/' + window.currentEnemy().maxHp) : null,
        potions: (typeof consumables !== 'undefined') ? { potion: consumables.potion || 0, revive: consumables.revive || 0 } : null,
        islandOpenStack: (typeof window.__e2eIslandOpenStack === 'string') ? window.__e2eIslandOpenStack.slice(0, 400) : null,
        portAnswered: (typeof portPromptAnswered !== 'undefined') ? portPromptAnswered : null,
        confirmOpen: (typeof confirmDialogOpen !== 'undefined') ? confirmDialogOpen : null,
        stageSelectOpen: (typeof stageSelectOpen !== 'undefined') ? stageSelectOpen : null,
        islandPos: (typeof islandPlayer !== 'undefined' && islandPlayer) ? [Math.round(islandPlayer.position.x * 10) / 10, Math.round(islandPlayer.position.z * 10) / 10] : null,
      });
    } catch (e) { return 'dump失敗: ' + e.message; } })()`);
  } catch (e) { return '(状態取得不可)'; }
}
async function waitFor(desc, cond, timeoutMs = 45000) {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try { ok = typeof cond === 'string' ? !!ev(cond) : !!(await cond()); } catch (e) { ok = false; }
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`タイムアウト(${desc}) 状態=${dumpState()}`);
    await sleep(150);
  }
}
/** 会話が開いていたら最後まで読み進める。遅れて開く会話(数百ms後の予約表示)も
 * 拾えるよう、「会話が閉じた状態が1秒続く」まで見届ける */
async function drainDialogues(timeoutMs = 30000) {
  const t0 = Date.now();
  let quietSince = null;
  while (Date.now() - t0 < timeoutMs) {
    // 戦闘後モーダル(図鑑登録・レベルアップ・勝利リザルト等)が残っていたら先に捌く
    // (汎用確認は閉じない: 港の出発確認など、文脈側で答えるべき確認が開いている場合がある)
    if (await pumpBattleModals({ dismissConfirm: false })) { quietSince = null; continue; }
    // 金の宝箱の発表中や遷移ロード中は会話が「開始待ち」で控えている(開いてはいない)。
    // その間に「静か」と判定して抜けると、後から開いた会話が捌かれず後段の判定を汚す
    // (smoke版のガードを移植。予約は350〜400ms後＋ロード中は再試行するため、
    // 静止1秒だけではタイマーの発火遅れをすり抜けることがある)
    if (ev(`(typeof isDialogueStartPending === 'function' && isDialogueStartPending()) || !!(document.getElementById('golden-chest-fx') && document.getElementById('golden-chest-fx').classList.contains('show')) || (typeof isTransitionLoadingVisible === 'function' && isTransitionLoadingVisible())`)) {
      quietSince = null;
      await sleep(120);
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
/** Zキーを1回押す(近接インタラクト用) */
async function pressZ(holdMs = 170) {
  ev(`window.keys['z'] = true;`);
  await sleep(holdMs);
  ev(`window.keys['z'] = false;`);
  await sleep(90);
}
function click(sel) {
  const el = document.querySelector(sel);
  if (!el) throw new Error(`要素が無い: ${sel}`);
  el.click();
  return el;
}
const isShown = (el) => !!el && el.style.display !== 'none' && el.style.display !== '';

/** 戦闘の今の状態をまとめて取る */
function battleSnap() {
  return ev(`(() => {
    const bs = (typeof battleState !== 'undefined') ? battleState : null;
    const enemy = (bs && typeof window.currentEnemy === 'function') ? window.currentEnemy() : null;
    return {
      inBattle: !!bs,
      resolving: !!window.isBattleResolving,
      dialogue: (typeof dialogueOpen !== 'undefined') && dialogueOpen,
      practice: (typeof battleTutorialPracticeActive !== 'undefined') && battleTutorialPracticeActive,
      allOutPractice: (typeof window.isNutritionAllOutPracticeActive === 'function') && window.isNutritionAllOutPracticeActive(),
      activeName: (typeof activeFighter !== 'undefined' && activeFighter) ? activeFighter.name : null,
      activeIsTrainer: !!(typeof activeFighter !== 'undefined' && activeFighter && activeFighter.isTrainer),
      enemyHpPct: (enemy && enemy.maxHp) ? Math.max(0, enemy.hp / enemy.maxHp) : null,
      enemiesAlive: bs && bs.enemies ? bs.enemies.filter(e => e.alive && e.hp > 0).length : 0,
      pendingRecruits: (typeof pendingRecruits !== 'undefined') ? pendingRecruits.length : 0,
      captureUses: (typeof captureUsesLeft !== 'undefined') ? captureUsesLeft : null,
      allyMinHpPct: (() => { const fs = (typeof window.getPlayerFighters === 'function') ? window.getPlayerFighters().filter(f => f.hp > 0) : []; return fs.length ? Math.min(...fs.map(f => f.hp / f.maxHp)) : null; })(),
      potions: (typeof consumables !== 'undefined') ? (consumables.potion || 0) : 0,
    };
  })()`);
}

/** 戦闘中のモーダル類(会話・レベルアップ・勝利リザルト)を1つ進める。進めたら true。
 *  opts.dismissConfirm=false のときは汎用確認を閉じない(ゲート確認を待つ場面用) */
async function pumpBattleModals(opts = {}) {
  // 2026/12/05 追加: 会話の選択肢(3トーン返事・確認クイズ等)が出ていたら先頭の選択肢を選ぶ。
  // 選択肢表示中は advanceDialogue が進まないため、これが無いと会話が止まったままになる。
  if (ev(`typeof window !== 'undefined' && window.dialogueChoiceOpen === true`)) {
    const clicked = ev(`(() => { const b = document.querySelector('#dialogue-choice-options button[data-idx="0"]'); if (b) { b.click(); return true; } return false; })()`);
    if (clicked) { await sleep(150); return true; }
  }
  if (ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`)) {
    ev(`advanceDialogue();`);
    await sleep(80);
    return true;
  }
  const denpa = document.getElementById('denpa-status-modal');
  if (isShown(denpa) && denpa.style.display === 'flex') {
    const btn = document.getElementById('btn-denpa-status-next');
    if (btn) { btn.click(); await sleep(120); return true; }
  }
  const vic = document.getElementById('battle-victory-modal');
  if (isShown(vic) && vic.style.display === 'flex') {
    const btn = document.getElementById('btn-battle-victory-close');
    if (btn) { btn.click(); await sleep(120); return true; }
  }
  // 捕獲成功時の図鑑・新規登録モーダル
  const dexNew = document.getElementById('dex-new-registration');
  if (dexNew && dexNew.style.display === 'flex') {
    const btn = document.getElementById('btn-dex-new-registration-close');
    if (btn) { btn.click(); await sleep(120); return true; }
  }
  // 島への帰還直後に開くログインボーナス(受け取って閉じるのが実プレイの動き)
  const loginBonus = document.getElementById('login-bonus-modal');
  if (loginBonus && loginBonus.style.display === 'flex') {
    const claim = document.getElementById('btn-login-bonus-claim');
    if (claim && !claim.disabled) { claim.click(); await sleep(120); }
    const close = document.getElementById('btn-login-bonus-close');
    if (close) { close.click(); await sleep(120); return true; }
  }
  // 2026/12/06 追加(タイトル作り込み): 今日のお知らせカード(曜日イベント・釣り大会)も
  // ログインボーナスの次にポップアップで出る。閉じてから出発するのが実プレイの動き。
  const dailyNotice = document.getElementById('daily-notice-modal');
  if (dailyNotice && dailyNotice.classList.contains('show')) {
    const btn = document.getElementById('btn-daily-notice-ok');
    if (btn) { btn.click(); await sleep(120); return true; }
  }
  // 2026/12/07 追加(海域解放の目印): 新しい海域が開いたお知らせも島で出る。
  // 閉じてから出発するのが実プレイの動き。
  const seaNotice = document.getElementById('sea-area-notice-modal');
  if (seaNotice && seaNotice.style.display === 'flex') {
    const btn = document.getElementById('btn-sea-area-notice-close');
    if (btn) { btn.click(); await sleep(120); return true; }
  }
  // 2026/12/07 追加(順次解放): ステージ解放の演出も島で出る。開いている間は
  // 港の近接プロンプトが止まるため、閉じてから出発するのが実プレイの動き。
  const unlockReveal = document.getElementById('stage-unlock-reveal-modal');
  if (unlockReveal && unlockReveal.style.display === 'flex') {
    const btn = document.getElementById('btn-stage-unlock-reveal-close');
    if (btn) { btn.click(); await sleep(120); return true; }
  }
  // ボス報酬の宝箱→戦利品リビール→ステージクリア画面(閉じると帰還タイマーが再予約される)
  const lootReveal = document.getElementById('loot-reveal-modal');
  if (lootReveal && lootReveal.style.display === 'flex') {
    const btn = document.getElementById('btn-loot-reveal-next');
    if (btn) { btn.click(); await sleep(120); return true; }
  }
  const stageClear = document.getElementById('stage-clear-modal');
  if (stageClear && stageClear.style.display === 'flex') {
    const btn = document.getElementById('btn-stage-clear-close');
    if (btn) { btn.click(); await sleep(120); return true; }
  }
  // 捕獲失敗時のダイヤ確認(「もういっかい！」)は使わない
  const dia = document.getElementById('diamond-confirm-panel');
  if (isShown(dia)) {
    const btn = document.getElementById('btn-diamond-confirm-no');
    if (btn) { btn.click(); await sleep(120); return true; }
  }
  // 戦闘中にフィールド側の確認が残っていたら「いいえ」で閉じる(通常は戦闘開始時に閉じられる)
  if (opts.dismissConfirm !== false && await dismissFieldConfirm()) return true;
  return false;
}

/** フィールドの近接確認(回廊・泉など)が開いていたら「いいえ」で閉じる(実プレイでもそうする) */
async function dismissFieldConfirm() {
  if (ev(`!!window.confirmDialogOpen`)) {
    const no = document.getElementById('btn-generic-confirm-no');
    if (no) { no.click(); await sleep(150); return true; }
  }
  return false;
}

/** 戦闘が始まるまで待つ。途中で近接確認が出たら「いいえ」で閉じ、戦闘後モーダルも捌いてエンカウントを進める */
async function waitForBattleStart(label, timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (ev(`typeof battleState !== 'undefined' && !!battleState`)) return;
    await pumpBattleModals();
    await dismissFieldConfirm();
    await sleep(150);
  }
  throw new Error(`タイムアウト(${label}) 状態=${dumpState()}`);
}

/** ゲートの確認が出るまで待つ。途中でエンカウントしたら戦闘を片付けて待ち直す */
async function waitForGateConfirm(label, timeoutMs = 30000) {
  let deadline = Date.now() + timeoutMs;
  let lastNudge = 0;
  while (Date.now() < deadline) {
    // 偽の出口も同じ文面の確認を出すため、「確認が開いている」だけでは
    // 本物のゲート確認と取り違える(はいを押すと入口へ戻される)。
    // 本物のゲートが開いた印(bossGate.promptOpen)で判別し、
    // 別の確認は「やめる」で閉じて待ち直す。
    if (ev(`typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`)) {
      if (ev(`typeof bossGate !== 'undefined' && bossGate && bossGate.promptOpen === true`)) return;
      click('#btn-generic-confirm-no');
      await sleep(200);
      continue;
    }
    if (ev(`typeof battleState !== 'undefined' && !!battleState`)) {
      // 戦闘時間は待ち予算から除外する(戦闘で予算を使い切って誤タイムアウトしない)
      const battleStart = Date.now();
      await driveBattle(() => '#btn-normal-atk', 120000);
      await drainDialogues(8000);
      deadline += Date.now() - battleStart;
      continue;
    }
    await pumpBattleModals({ dismissConfirm: false });
    // 2026/12/08 修正(夜間監査): 一回限りの nudge を状態ベースの自己回復ループに変更。
    // 島オーバーレイ残留・promptAnswered 残り・踊り場外れのどれでも、数秒ごとに
    // 正規APIで閉じ直し→離れて→ゲート前へ置き直すを繰り返して回復する。
    if (Date.now() - lastNudge > 4000) {
      lastNudge = Date.now();
      ev(`(() => {
        const io = document.getElementById('island-overlay');
        if (io && io.style.display && io.style.display !== 'none' && typeof currentMapMode !== 'undefined' && currentMapMode === 'stage') {
          if (typeof closeIslandOverlay === 'function') closeIslandOverlay(); else io.style.display = 'none';
        }
      })();`);
      // 退避先が偽の出口の近く(発火距離2.0)だと罠の確認が開いてしまうため、
      // 偽の出口から離れた候補を選ぶ
      ev(`(() => {
        const gx = bossGate.x, gz = bossGate.z;
        const cands = [[gx - 9, gz - 9], [gx + 9, gz - 9], [gx - 9, gz + 9], [gx + 9, gz + 9], [gx, gz + 12]];
        const fes = (typeof fakeExits !== 'undefined' && Array.isArray(fakeExits)) ? fakeExits.filter(f => !f.used) : [];
        const spot = cands.find(([x, z]) => fes.every(f => Math.hypot(x - f.x, z - f.z) > 4)) || cands[0];
        player.position.set(spot[0], 0, spot[1]);
      })();`);
      ev(`(() => { const io = document.getElementById('island-overlay'); if (io && typeof currentMapMode !== 'undefined' && currentMapMode === 'stage') io.style.display = 'none'; })();`);
      await sleep(700);
      ev(`player.position.set(bossGate.x, 0, bossGate.z - (bossGate.kind === 'stairs' ? 1.0 : 0));`); // 階段は踊り場
    }
    await sleep(150);
  }
  throw new Error(`タイムアウト(${label}) 状態=${dumpState()} 詳細=${ev(`(() => {
    const disp = (id) => { const el = document.getElementById(id); return el ? (el.style.display || '(class)') : '(なし)'; };
    return JSON.stringify({
      gate: (typeof bossGate !== 'undefined' && bossGate) ? { x: bossGate.x, z: bossGate.z, kind: bossGate.kind, triggered: bossGate.triggered, promptOpen: bossGate.promptOpen, promptAnswered: bossGate.promptAnswered } : null,
      confirmWin: !!window.confirmDialogOpen,
      panel: disp('generic-confirm-panel'),
      msg: (document.getElementById('generic-confirm-message') || {}).textContent || null,
      fieldMenu: (typeof isFieldMenuOpen === 'function') ? isFieldMenuOpen() : null,
      shownModals: (() => { const ids = ['party-modal','dex-modal','dex-new-registration','battle-victory-modal','inventory-modal','village-shop-modal','fish-catch-modal','evolution-modal','dex-viewer-modal','help-modal','shrine-quiz-modal','shrine-result-modal','loot-reveal-modal','chest-loot-modal','stage-clear-modal','denpa-status-modal','nutrition-note-modal','appearance-modal','fishing-ring-modal']; const out = {}; for (const id of ids) { const el = document.getElementById(id); if (el && el.style.display && el.style.display !== 'none') out[id] = el.style.display; } return out; })(),
      minimap: (typeof minimapZoomOpen !== 'undefined') ? minimapZoomOpen : null,
      eat: (typeof eatConfirmOpen !== 'undefined') ? eatConfirmOpen : null,
      ppos: { x: Math.round(player.position.x * 10) / 10, z: Math.round(player.position.z * 10) / 10 },
      mode: (typeof currentMapMode !== 'undefined') ? currentMapMode : null,
    });
  })()`)}
`);
}

/**
 * 戦闘を1つ、終わるまで操作する。
 * plan(snap) はコマンド選択のたびに呼ばれ、押すボタンのセレクタを返す
 * ('#btn-normal-atk' / '#btn-defend' / '#btn-capture' / '#btn-skill' / '#btn-item')。
 * 実習中は実習の対象ボタンだけが有効になるので、plan より実習を優先する。
 */
async function driveBattle(plan, timeoutMs = 300000) {
  const t0 = Date.now();
  let sawBattle = false;
  while (Date.now() - t0 < timeoutMs) {
    const snap = battleSnap();
    if (snap.inBattle) sawBattle = true;
    if (await pumpBattleModals()) continue;
    if (!snap.inBattle) {
      if (sawBattle) { await sleep(400); return battleSnap(); }
      await sleep(150);
      continue;
    }
    if (snap.resolving) { await sleep(150); continue; }

    // とくぎパネルが開いていたら「つかう」(対象選択が出たら最初の対象)
    const skillPanel = document.getElementById('skill-panel');
    if (isShown(skillPanel)) {
      const useBtn = document.getElementById('btn-skill-use');
      if (useBtn && !useBtn.disabled) { useBtn.click(); await sleep(150); continue; }
    }
    // アイテム/技の対象選択が開いていたら最初の対象を選ぶ
    const itemPanel = document.getElementById('item-panel');
    if (isShown(itemPanel)) {
      const targetBtn = itemPanel.querySelector('button[data-idx], button[data-skill-target]');
      if (targetBtn) { targetBtn.click(); await sleep(150); continue; }
      const potionBtn = document.getElementById('btn-use-potion');
      if (potionBtn && !potionBtn.disabled) { potionBtn.click(); await sleep(150); continue; }
      const closeBtn = document.getElementById('btn-item-close');
      if (closeBtn) { closeBtn.click(); await sleep(120); continue; }
    }
    // 栄養の誘導実習中は、特殊必殺技だけが押せる
    if (snap.allOutPractice) {
      const btn = document.getElementById('btn-nutrition-all-out');
      if (btn) { btn.click(); await sleep(200); continue; }
    }
    // コマンド選択: 実習中は有効な実習ボタンを、通常時は plan の指定を押す
    const cmdSelectors = ['#btn-normal-atk', '#btn-skill', '#btn-item', '#btn-defend', '#btn-capture'];
    let acted = false;
    if (snap.practice) {
      for (const sel of ['#btn-normal-atk', '#btn-skill', '#btn-item', '#btn-defend']) {
        const btn = document.querySelector(sel);
        if (btn && !btn.disabled) { btn.click(); acted = true; break; }
      }
    } else {
      const sel = plan(snap);
      const btn = sel && document.querySelector(sel);
      if (btn && !btn.disabled) { btn.click(); acted = true; }
    }
    if (!acted) await sleep(150);
    else await sleep(120);
  }
  throw new Error(`戦闘が時間内に終わらない 状態=${dumpState()} 詳細=${ev(`(() => {
    const btn = (id) => { const b = document.getElementById(id); return b ? { dis: !!b.disabled, disp: b.style.display } : null; };
    return JSON.stringify({
      active: (typeof activeFighter !== 'undefined' && activeFighter) ? activeFighter.name : null,
      practice: (typeof battleTutorialPracticeActive !== 'undefined') ? battleTutorialPracticeActive : null,
      step: (typeof battleTutorialStepIndex !== 'undefined') ? battleTutorialStepIndex : null,
      allOutPractice: (typeof window.isNutritionAllOutPracticeActive === 'function') ? window.isNutritionAllOutPracticeActive() : null,
      btnNutritionAllOut: btn('btn-nutrition-all-out'),
      btnNormalAllOut: btn('btn-normal-all-out'),
      btnAtk: btn('btn-normal-atk'), btnSkill: btn('btn-skill'), btnItem: btn('btn-item'), btnDefend: btn('btn-defend'), btnCapture: btn('btn-capture'),
      enemy: (typeof window.currentEnemy === 'function' && window.currentEnemy()) ? { hp: window.currentEnemy().hp, maxHp: window.currentEnemy().maxHp } : null,
      enemiesInState: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.map(e => ({ hp: e.hp, alive: e.alive, handled: !!e.defeatHandled })) : null,
      timers: (typeof activeBattleTimeouts !== 'undefined') ? activeBattleTimeouts.length : null,
      status: (document.getElementById('battle-action-status') || {}).textContent || null,
    });
  })()`)}
`);
}


/* ---------------- 追加ヘルパー(中盤〜終盤編) ---------------- */
/** 宝箱の戦利品モーダルが開いていたら閉じる。進めたら true */
async function pumpLateModals() {
  const loot = document.getElementById('chest-loot-modal');
  if (loot && loot.style.display !== 'none' && loot.style.display !== '') {
    const btn = document.getElementById('btn-chest-loot-close');
    if (btn) { btn.click(); await sleep(150); return true; }
  }
  return false;
}

/** 条件が満たされるまで、戦闘後モーダル・会話・宝箱モーダルを捌きながら待つ */
async function settleUntil(desc, cond, timeoutMs = 60000) {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try { ok = typeof cond === 'string' ? !!ev(cond) : !!(await cond()); } catch (e) { ok = false; }
    if (ok) return true;
    if (Date.now() - t0 > timeoutMs) throw new Error(`タイムアウト(${desc}) 状態=${dumpState()}`);
    if (await pumpBattleModals()) continue;
    if (await pumpLateModals()) continue;
    await sleep(150);
  }
}

/** いま鳴っているBGM(アクティブなスロットの data-src) */
function currentBgmSrc() {
  return ev(`(() => {
    const slot = (typeof bgmActiveSlot !== 'undefined') ? bgmActiveSlot : 1;
    const el = document.getElementById(slot === 1 ? 'bgm-player' : 'bgm-player-2');
    return el ? el.getAttribute('data-src') : null;
  })()`);
}

/** セーブ往復で比べる状態のスナップショット */
function snapshotState() {
  return ev(`(() => ({
    coins, diamonds, stageProofs,
    unlocked: STAGES.filter(s => s.unlocked).map(s => s.no).join(','),
    clearedRecords: [...openedChestIds].filter(id => id.startsWith('stage-cleared:')).sort().join(','),
    exCleared: exStageState.map(s => s.cleared ? 1 : 0).join(''),
    exUnlocked: exStageState.map(s => s.unlocked ? 1 : 0).join(''),
    partyNames: party.map(f => f.name).join(','),
    boxNames: box.map(f => f.name).join(','),
    endingSeen: !!storyFlags.endingSeen,
    loreBossDefeats: JSON.stringify(typeof loreBossDefeatCounts !== 'undefined' ? loreBossDefeatCounts : {}),
  }))()`);
}

/** 島にいる間に save→(値を壊して)→load して、状態が往復で保たれることを確かめる */
function roundTrip(label) {
  const before = snapshotState();
  ev(`saveGame(false);`);
  ev(`coins = -1; diamonds = -1; stageProofs = -1; storyFlags.endingSeen = false;`);
  const loaded = ev(`loadGame(false);`);
  const after = snapshotState();
  check(`${label}: セーブ→読み直しで状態が往復する`,
    loaded === true && JSON.stringify(before) === JSON.stringify(after),
    `before=${JSON.stringify(before)} after=${JSON.stringify(after)}`);
  // 主人公のステータスはセーブ対象外(レベルから再計算される)ため、整えた条件を戻す
  buffTrainer();
}

/** 主人公を終盤戦闘に耐えるステータスに整える(テスト側の条件整え) */
function buffTrainer() {
  ev(`TRAINER.maxHp = 4000; TRAINER.hp = 4000; TRAINER.atk = 400; TRAINER.maxMp = 99; TRAINER.mp = 99;`);
}

/** パーティ全員を全回復させる(フィクスチャ間の条件整え) */
function healPartyFull() {
  ev(`party.forEach(f => { f.hp = f.maxHp; if (typeof f.mp === 'number') f.mp = f.maxMp; }); TRAINER.hp = TRAINER.maxHp; TRAINER.mp = TRAINER.maxMp;`);
}

/** 港から指定ステージへ出発する(序盤編の departToStage と同じ実操作) */
async function departToStage(stageNo) {
  ev(`stamina = MAX_STAMINA;`);
  await drainDialogues(8000);
  // 港から離れて戻る(近接プロンプトの再表示条件を実プレイ同様に満たす)。
  // 退避先はタケオから遠い場所にする(近づくと島チュートリアルが始まってしまうため)
  ev(`islandPlayer.position.set(15, 0, 15);`);
  await sleep(600);
  ev(`islandPlayer.position.set(PORT_POS.x, 0, PORT_POS.z);`);
  // 2026/12/06 追加(船移動 Phase 1): ステージ1クリア後は港でムキムキマンの
  // 航行案内 (一度だけ) が先に出ることがある。読み切ってから出発確認を待つ。
  await drainDialogues(20000);
  // 2026/12/16 追随: 島案内の遅延表示でスポーンへ戻されることがあるため、
  // 出発確認が出るまで港へ寄せ直す(実プレイで歩き直すのと同じ)。
  // 2026/12/17 修正(公開runの間欠失敗): 港確認に答えた後は「離れるまで
  // 再度たずねない」状態(portPromptAnswered)が残り、離れた判定は島の
  // 更新が回っている間しか拾えない。帰還直後のお祝い演出・会話の間に
  // 離れて戻ると取りこぼして二度と出なくなるため、確認が出るまで
  // 実プレイ同様に「離れて戻る」を繰り返す。
  await waitFor('港の出発確認が出る', async () => {
    if (ev(`typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`)) return true;
    if (ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`)) { await drainDialogues(8000); return false; }
    ev(`islandPlayer.position.set(15, 0, 15);`);
    await sleep(500);
    if (ev(`typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`)) return true;
    ev(`islandPlayer.position.set(PORT_POS.x, 0, PORT_POS.z);`);
    await sleep(500);
    return ev(`typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`);
  }, 45000);
  // 2026/12/17追随: 船解放後は港確認の「はい」が直接出航になったため、
  // ステージ選択へ進むときは3つ目の「ステージをえらぶ」を押す。
  const portAlt = document.getElementById('btn-generic-confirm-alt');
  if (portAlt && portAlt.style.display !== 'none' && portAlt.textContent.includes('ステージをえらぶ')) portAlt.click();
  else click('#btn-generic-confirm-yes');
  await waitFor('ステージ選択画面が出る', () => isShown(document.getElementById('stage-select-screen')), 20000);
  const items = [...document.querySelectorAll('#stage-select-screen .stage-list-item')];
  const item = items.find(el => (el.querySelector('.stage-item-text')?.textContent || '').trim().startsWith(stageNo + '.'));
  if (!item) throw new Error(`ステージ${stageNo}の項目が無い (項目数=${items.length})`);
  item.click();
  await sleep(250);
  // 2026/12/06 追加(船移動 Phase 1): 未発見の島はメニューから出発できない
  // (発見ゲート)。このドライバは「船で発見済みのプレイヤー」として進める
  ev(`if (window.markSailPortVisited) window.markSailPortVisited(${stageNo});`);
  click('#btn-depart');
  // 2026/12/10 追加(会話選択肢の拡大への追随): 初回出発時は見送り会話が先に
  // 流れるため、ステージに入るまで会話送り・選択肢クリックを続ける
  // (序盤編 departToStage と同じ形)。
  {
    const t0 = Date.now();
    let entered = false;
    while (Date.now() - t0 < 90000) {
      if (ev(`typeof currentStageNo !== 'undefined' && currentStageNo === ${stageNo}`)) { entered = true; break; }
      // fieldSettle と同じ捌き方にする(汎用確認や遅れて出るモーダルを残すと
      // 入場後の移動入力が止まるため)
      if (await pumpBattleModals()) continue;
      if (await pumpLateModals()) continue;
      if (ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`)) { ev(`advanceDialogue();`); await sleep(120); continue; }
      await sleep(200);
    }
    if (!entered) throw new Error(`タイムアウト(ステージ${stageNo}に入る) 状態=${JSON.stringify(dumpState())}`);
  }
}

/** 探索中メニューの「島にもどる」で島へ帰る(実操作) */
async function retireToIsland(label = '島へ戻る') {
  click('#btn-retire');
  await waitFor('リタイア確認が出る', `typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`, 15000);
  click('#btn-generic-confirm-yes');
  await waitFor(label, () => isShown(document.getElementById('island-overlay')), 30000);
  await drainDialogues(10000);
}


/* ---------------- Phase 2 用ドライバ ---------------- */
function teleport(x, z) {
  ev(`player.position.set(${x}, 0, ${z});`);
}
/** 戦闘が始まっていたら倒し、会話・モーダルを捌きながら条件を待つ */
async function fieldSettle(desc, cond, timeoutMs = 90000) {
  let deadline = Date.now() + timeoutMs;
  for (;;) {
    let ok = false;
    try { ok = typeof cond === 'string' ? !!ev(cond) : !!(await cond()); } catch (e) { ok = false; }
    if (ok) return true;
    if (Date.now() > deadline) throw new Error(`タイムアウト(${desc}) 状態=${dumpState()}`);
    if (ev(`typeof battleState !== 'undefined' && !!battleState`)) {
      // 戦闘時間は待ち予算から除外する(戦闘で予算を使い切って誤タイムアウトしない)
      const battleStart = Date.now();
      await driveBattle(() => '#btn-normal-atk', 180000);
      deadline += Date.now() - battleStart;
      continue;
    }
    if (await pumpBattleModals()) continue;
    if (await pumpLateModals()) continue;
    await sleep(150);
  }
}
/** 座標へ移動してZを押す */
async function pressZAt(x, z) {
  teleport(x, z);
  await sleep(350);
  await pressZ();
  await sleep(250);
}
/** 条件が満たされるまで、座標へ移動してZを押し直す (戦闘が割り込んだら倒して再試行) */
async function pressZUntil(x, z, cond, desc, timeoutMs = 90000) {
  let deadline = Date.now() + timeoutMs;
  for (;;) {
    let ok = false;
    try { ok = !!ev(cond); } catch (e) { ok = false; }
    if (ok) return true;
    if (Date.now() > deadline) throw new Error(`タイムアウト(${desc}) 状態=${dumpState()}`);
    if (ev(`typeof battleState !== 'undefined' && !!battleState`)) {
      // 戦闘時間は待ち予算から除外する(戦闘で予算を使い切って誤タイムアウトしない)
      const battleStart = Date.now();
      await driveBattle(() => '#btn-normal-atk', 180000);
      deadline += Date.now() - battleStart;
      continue;
    }
    if (await pumpBattleModals()) continue;
    if (await pumpLateModals()) continue;
    await pressZAt(x, z);
  }
}
/**
 * 隠し落とし穴に落ちて小部屋へ入るまで待つ。
 * 調べる操作の最中に落下が完了していることがあるため、中心への移動は
 * 「まだ落ちていない」ことを同じ ev の中で確認してから行う
 * (落ちたあとに中心へ戻すと、落とし穴は無効化されたまま再武装されず
 *  永遠に落ちられなくなる)。判定は着地点そのものへの到達で見る。
 */
async function fallIntoPitfall(pitId, desc, timeoutMs = 60000) {
  let deadline = Date.now() + timeoutMs;
  for (;;) {
    const st = ev(`(() => {
      const pit = (typeof hiddenPitfalls !== 'undefined') ? hiddenPitfalls.find(p => p.id === '${pitId}') : null;
      if (!pit) return null;
      const dLand = Math.hypot(player.position.x - pit.landingX, player.position.z - pit.landingZ);
      const dPit = Math.hypot(player.position.x - pit.x, player.position.z - pit.z);
      return { x: pit.x, z: pit.z, armed: pit.armed, falling: pit.fallT >= 0, dLand, dPit };
    })()`);
    if (!st) throw new Error(`落とし穴が無い: ${pitId}`);
    if (st.dLand < 2.5) return true; // 小部屋の着地点に居る = 落下完了
    if (Date.now() > deadline) throw new Error(`タイムアウト(${desc}) 状態=${dumpState()} pit=${JSON.stringify(st)}`);
    if (ev(`typeof battleState !== 'undefined' && !!battleState`)) {
      // 戦闘時間は待ち予算から除外する(戦闘で予算を使い切って誤タイムアウトしない)
      const battleStart = Date.now();
      await driveBattle(() => '#btn-normal-atk', 180000);
      deadline += Date.now() - battleStart;
      continue;
    }
    if (await pumpBattleModals()) continue;
    if (await pumpLateModals()) continue;
    if (!st.falling) {
      if (st.armed && st.dPit >= 1.1) {
        teleport(st.x, st.z); // 判定範囲へ入る
      } else if (!st.armed && st.dPit <= 3) {
        // 無効化されたまま中心近くに居ると再武装されない。一度離れて再武装させる
        teleport(st.x + 4, st.z);
      }
    }
    await sleep(150);
  }
}
/** 宝箱をIDで開ける */
async function openChestById(id) {
  const pos = ev(`(() => { const c = chests.find(c => c.id === '${id}'); return c ? { x: c.mesh.position.x, z: c.mesh.position.z } : null; })()`);
  if (!pos) throw new Error(`宝箱が無い: ${id}`);
  // 宝箱はZの押し始め(エッジ)で開くため、負荷でフレームが遅れると1回の押下を取りこぼす。
  // 開くまで押し直す (pressZUntil は戦闘・モーダル割り込みも処理する)
  await pressZUntil(pos.x, pos.z + 0.8, `openedChestIds.has('${id}')`, `宝箱 ${id} が開く`, 60000);
}
/** 階段ゲートで次の階へ進む */
async function goStairs(nextFloorExpr) {
  // 確認の「はい」を取りこぼすと遷移が始まらず60秒タイムアウトになるため、
  // 次の階へ進むまで「ゲート前へ置き直す→確認→はい」を繰り返す
  for (let attempt = 0; attempt < 3; attempt++) {
    const g = ev(`({ x: bossGate.x, z: bossGate.z })`);
    teleport(g.x, g.z + 1.6);
    await waitForGateConfirm('階段の確認が出る', 30000);
    click('#btn-generic-confirm-yes');
    try {
      await fieldSettle('次の階へ進む', nextFloorExpr, attempt === 2 ? 60000 : 20000);
      await drainDialogues(12000);
      return;
    } catch (e) {
      if (attempt === 2) throw e;
      await drainDialogues(8000);
    }
  }
}
/** ボスゲートからボス戦に入って勝つ */
async function winBossBattle() {
  // 2026/12/11 修正: ゲート確認の前後で近くのフィールド敵に触れて通常戦闘が始まることがある
  // (実プレイでも起きる。勝ってから入り直すのが通常の流れ)。ボスの間(bossArena)に入れたことを
  // 確認できるまで入り直す。以前は battleState の有無だけで「入れた」とみなしていたため、
  // フィールド戦闘に勝ったあとクリア記録待ちでタイムアウトする間欠失敗があった。
  let enteredArena = false;
  for (let attempt = 0; attempt < 5 && !enteredArena; attempt++) {
    const g = ev(`({ x: bossGate.x, z: bossGate.z })`);
    // 確認プロンプトの判定範囲から一度離れて、出し直せる状態に戻す
    teleport(g.x, g.z + 4);
    await sleep(300);
    teleport(g.x, g.z + 1.6);
    await waitForGateConfirm('ボスの確認が出る', 30000);
    click('#btn-generic-confirm-yes');
    try {
      await fieldSettle('ボスの間に入る', `currentMapMode === 'bossArena'`, 25000);
      enteredArena = true;
    } catch (e) {
      // フィールド戦闘が割り込んだ場合は勝ってから入り直す。
      // 戦闘が始まらなかった場合(エンカウント演出が場面変化で中止された等)も入り直す。
      if (ev(`typeof battleState !== 'undefined' && !!battleState`)) {
        await driveBattle(() => '#btn-normal-atk', 300000);
        await fieldSettle('割り込み戦闘が終わる', `typeof battleState === 'undefined' || !battleState`, 90000);
      }
      continue;
    }
  }
  if (!enteredArena) throw new Error('ボスの間に入れない 状態=' + dumpState());
  await drainDialogues(15000);
  // ボスに近づくと戦闘が始まる
  if (!ev(`typeof battleState !== 'undefined' && !!battleState`)) {
    ev(`(() => { const b = enemies.find(e => e.isBoss) || enemies[0]; if (b) player.position.set(b.mesh.position.x, 0, b.mesh.position.z + 0.8); })()`);
  }
  await waitForBattleStart('ボス戦が始まる', 60000);
  // ボス戦であることを敵編成で確認する(フィールド戦闘と取り違えない)
  if (!ev(`typeof battleState !== 'undefined' && !!battleState && battleState.enemies.some(e => e.isBoss)`)) {
    throw new Error('ボス戦になっていない 状態=' + dumpState());
  }
  await driveBattle(() => '#btn-normal-atk', 300000);
  await fieldSettle('ボス戦が終わる', `typeof battleState === 'undefined' || !battleState`, 90000);
}
/** ボス報酬の宝箱を開けて島へ帰る */
async function openBossRewardAndReturn(stageNo) {
  await fieldSettle('ボス報酬の宝箱が出る',
    `chests.some(c => c.id === 'stage${stageNo}-boss-reward-chest' || (c.isBossReward && !c.opened))`, 60000);
  const pos = ev(`(() => { const c = chests.find(c => c.isBossReward && !c.opened) || chests.find(c => c.id === 'stage${stageNo}-boss-reward-chest'); return c ? { x: c.mesh.position.x, z: c.mesh.position.z, id: c.id } : null; })()`);
  if (pos) {
    // 宝箱はZの押し始め(エッジ)で開くため、負荷でフレームが遅れると1回の押下を取りこぼす。
    // 通常宝箱(openChestById)と同じく、開くまで押し直す
    await pressZUntil(pos.x, pos.z + 0.8, `openedChestIds.has('${pos.id}')`, 'ボス報酬を開ける', 60000);
  }
  // クリア帰還が自動で進まなければ探索メニューから帰る
  const returned = await Promise.race([
    (async () => { await waitFor('島へ帰る', () => isShown(document.getElementById('island-overlay')), 25000); return true; })(),
    (async () => { await sleep(25000); return false; })(),
  ]).catch(() => false);
  if (!returned) await retireToIsland();
  await drainDialogues(10000);
}

/* ---------------- 通しプレイ本体(Phase 2) ---------------- */
(async () => {
  const watchdog = setTimeout(() => {
    console.log(`\n[FAIL] 全体タイムアウト 状態=${dumpState()}`);
    console.log(`結果: ${passed} passed / ${failed + 1} failed`);
    process.exit(1);
  }, 15 * 60 * 1000);

  try {
    check('全スクリプトが読み込みエラーなく起動する', loadErrors.length === 0, loadErrors.slice(0, 3).join(' / '));
    if (loadErrors.length) throw new Error('読み込みエラーがあるため中断');

    ev(`(() => { let s = 20261209 >>> 0; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })()`);
    ev(`window.battleTimeScale = 4;`);
    ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);
    // ログインボーナスは遠未来日付で抑制する。今日の日付だと実行中にJST深夜0時を
    // 跨いだときモーダルがキューに入って後段の判定を崩す(判定は単調ガードのため遠未来でよい)
    ev(`(() => { try { loginBonusLastDate = '2999-01-01'; loginBonusDismissedDate = '2999-01-01'; } catch (e) {} })();`);

    console.log('\n[タイトル → 新規開始 → 島]');
    click('#btn-title-new');
    await waitFor('見た目選択が開く', () => {
      const m = document.getElementById('appearance-modal');
      return !!m && m.classList.contains('show');
    }, 20000);
    { const ni=document.getElementById('appearance-name-input'); if(ni && !ni.value) ni.value='テスト'; } click('#btn-appearance-start');
    // 2026/12/16 修正(公開CI失敗): openingCutscenePlaying は初期値も false で
    // islandPlayer も開始前から居るため、従来の待ちはカットシーン開始前に
    // 即成立していた(実測: 開始クリック後9msで通過)。その後の drainDialogues は
    // 演出中(会話なし)が1秒続いて抜け、港へ置いた位置も演出に上書きされ、
    // 出発確認待ちの最中に開始会話(キュー13行)が開いて誰も送らずタイムアウトした。
    // smoke版と同じく、カットシーン終了時に同期で開く開始会話が始まったことまで
    // 含めて待ってから読み切る。
    await waitFor('漂着カットシーンが終わる', `typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying === false && typeof islandPlayer !== 'undefined' && !!islandPlayer && typeof dialogueOpen !== 'undefined' && dialogueOpen`, 60000);
    await drainDialogues(30000);
    check('島に着く', true, dumpState());

    console.log('\n[フィクスチャ: ステージ1クリア済み・炭水化物とビタミンの仲間]');
    ev(`(() => {
      openedChestIds.add('stage-cleared:1');
      STAGES.forEach(s => { if (s.no <= 3) s.unlocked = true; });
      storyFlags.metTakeo = true;
      storyFlags.seenTakeoIslandTutorial = true;
      storyFlags.drawnFirstAlly = true;
      coins = 500;
      const mk = (typeName, hp, atk) => deserializeMonster(
        { typeName, level: 30, hp, maxHp: hp, atk, mp: 99, maxMp: 99, rarity: 4, exp: 0, evolved: false },
        () => null);
      const a = mk('抹茶ロール', 3000, 300);
      const b = mk('いちごスライム', 3000, 300);
      const c = mk('ダークモンブラン', 3000, 300);
      if (!a || !b || !c) throw new Error('仲間フィクスチャの生成に失敗');
      party.push(a, b, c);
      if (typeof updatePartyPanel === 'function') updatePartyPanel();
      saveGame(false);
    })()`);
    buffTrainer();
    check('フィクスチャ: 仲間3体(抹茶ロール・いちごスライム・ダークモンブラン)',
      ev(`party.length === 3`), ev(`party.map(f => f.name).join(',')`));
    check('フィクスチャ: パーティの栄養素に炭水化物とビタミンがある',
      ev(`(() => { const ns = currentPartyNutrients(); return ns.includes('carb') && ns.includes('vitamin'); })()`),
      ev(`currentPartyNutrients().join(',')`));

    /* ===== ステージ2 ===== */
    console.log('\n[ステージ2: わがしのしま]');
    await departToStage(2);
    await fieldSettle('ステージ2の村に着く', `typeof currentStageNo !== 'undefined' && currentStageNo === 2`, 60000);
    ev(`setupStage2Floor1();`);
    await fieldSettle('ステージ2・1階に入る', `currentStageNo === 2 && currentMapMode === 'stage' && stage2Floor === 1`, 60000);
    await drainDialogues(15000);
    check('ステージ2・1階: 敵は8体以上(サプライズ分を含む)', ev(`enemies.length >= 8`), ev(`'enemies=' + enemies.length`));
    check('ステージ2・1階: 池底の金の宝箱は水の下で見えない',
      ev(`(() => { const c = chests.find(c => c.id === 'stage2-f1-switch-treasure'); return !!c && c.mesh.visible === false; })()`));

    const wg = ev(`({ x: stage2WatergatePos.x, z: stage2WatergatePos.z })`);
    await pressZUntil(wg.x, wg.z + 0.9, `stage2WaterDrained === true`, '水が抜ける');
    // 2026/12/16 追随: 水位・金箱は判定即時・見た目だけ約1.1秒補間になったため、
    // 補間が終わって見えるようになるまで待ってから確認する
    await fieldSettle('水門: 水が抜けて金の宝箱が見える',
      `(() => { const c = chests.find(c => c.id === 'stage2-f1-switch-treasure'); return !!c && c.mesh.visible === true; })()`, 15000);
    check('水門: 水を抜くと池底の金の宝箱が見える',
      ev(`(() => { const c = chests.find(c => c.id === 'stage2-f1-switch-treasure'); return !!c && c.mesh.visible === true; })()`));
    check('水門: 水を抜くと池底からもち兵隊が起き上がる',
      ev(`enemies.some(e => e.type && e.type.name === 'もち兵隊')`),
      ev(`enemies.map(e => e.type && e.type.name).join(',')`));

    await pressZUntil(wg.x, wg.z + 0.9, `stage2WaterDrained === false`, '水が戻る');
    // 2026/12/16 追随: 同上。水が戻る補間の完了(金箱が沈んで見えなくなる)まで待つ
    await fieldSettle('水門: 水が戻って金の宝箱が見えなくなる',
      `(() => { const c = chests.find(c => c.id === 'stage2-f1-switch-treasure'); return !!c && c.mesh.visible === false; })()`, 15000);
    check('水門: 水を戻すと金の宝箱は見えなくなる',
      ev(`(() => { const c = chests.find(c => c.id === 'stage2-f1-switch-treasure'); return !!c && c.mesh.visible === false; })()`));

    await pressZUntil(wg.x, wg.z + 0.9, `stage2WaterDrained === true`, '水が抜ける(2回目)');
    await openChestById('stage2-f1-switch-treasure');
    check('池底の金の宝箱を開けた(ID維持)', ev(`openedChestIds.has('stage2-f1-switch-treasure')`));

    // 池底のひび割れ石 (浅い隠し)
    const stone = ev(`(() => { const s = crackedSecrets.find(s => s.id === 'stage2-f1-pond-stone'); return s ? { x: s.x, z: s.z } : null; })()`);
    check('隠し(浅): 池底のひび割れ石がある', !!stone);
    if (stone) {
      await pressZUntil(stone.x, stone.z, `chests.some(c => c.id === 'stage2-f1-secret-pond')`, '石の下から宝箱が出る');
      await openChestById('stage2-f1-secret-pond');
      check('隠し(浅): 池底の宝箱を開けた', ev(`openedChestIds.has('stage2-f1-secret-pond')`));
    }

    // 炭水化物の栄養の扉 (西の部屋)
    const door2 = ev(`(() => { const d = nutritionDoors.find(d => d.id === 'stage2-f1-nutrition-door'); return d ? { x: d.x, z: d.z } : null; })()`);
    check('栄養の扉: ステージ2・1階にある', !!door2);
    if (door2) {
      await pressZUntil(door2.x + 1.2, door2.z, `!!storyFlags['stage2-f1-nutrition-door']`, '栄養の扉が開く');
      await drainDialogues(10000);
      await openChestById('stage2-f1-secret-nutrition');
      check('栄養の扉: 向こうの銀の宝箱を開けた', ev(`openedChestIds.has('stage2-f1-secret-nutrition')`));
    }

    await goStairs(`stage2Floor === 2`);
    check('ステージ2・2階: 敵は10体以上(もち兵隊の襲撃分を含む)',
      ev(`enemies.length >= 10`), ev(`'enemies=' + enemies.length`));
    check('ステージ2・2階: 回復スポットがある', ev(`healSpots.length >= 1`));
    check('ステージ2・2階: 濡れた床(橋)がある', ev(`jellyRects.some(r => r.kind === 'wet')`));

    // 池底ショートカット
    const sc2 = ev(`(() => { const b = switchButtons.find(b => b.groupId === 'stage2-f2-shortcut'); return b ? { x: b.x, z: b.z } : null; })()`);
    check('改変2: 池底ショートカットのスイッチがある', !!sc2);
    if (sc2) {
      await pressZUntil(sc2.x, sc2.z, `pressedSwitchIds.has('stage2-f2-shortcut-switch')`, 'ショートカットが開く');
      check('改変2: スイッチで池底の近道が開いた',
        ev(`switchGates.some(g => g.groupId === 'stage2-f2-shortcut' && g.opened)`));
    }

    // 深い隠し: 竹の影 → 落とし穴 → 栄養の扉 → 竹の行灯
    const bamboo = ev(`(() => { const s = crackedSecrets.find(s => s.id === 'stage2-f2-bamboo-shadow'); return s ? { x: s.x, z: s.z } : null; })()`);
    check('隠し(深): 竹の影がある', !!bamboo);
    if (bamboo) {
      await pressZUntil(bamboo.x, bamboo.z, `!!storyFlags['stage2-f2-bamboo-shadow']`, '竹の影を調べた');
      await fallIntoPitfall('stage2-f2-bamboo-pitfall', '落とし穴に落ちる');
      check('隠し(深): 落とし穴の先の小部屋に落ちた', true, dumpState());
      const door2f2 = ev(`(() => { const d = nutritionDoors.find(d => d.id === 'stage2-f2-nutrition-door'); return d ? { x: d.x, z: d.z } : null; })()`);
      if (door2f2) {
        await pressZUntil(door2f2.x, door2f2.z - 1.2, `!!storyFlags['stage2-f2-nutrition-door']`, '栄養の扉が開く(2階)');
        await drainDialogues(12000);
        check('隠し(深): 竹の行灯を手に入れた', ev(`decorationInventory.bamboolantern >= 1`),
          ev(`'bamboolantern=' + decorationInventory.bamboolantern`));
      }
      const ladder = ev(`(() => { const l = returnLadders[0]; return l ? { x: l.x, z: l.z } : null; })()`);
      if (ladder) {
        await pressZUntil(ladder.x, ladder.z, `Math.abs(player.position.z - ${bamboo.z}) < 3`, 'はしごで戻る');
        check('隠し(深): はしごで2階に戻れた', true, dumpState());
      }
    }

    healPartyFull();
    await winBossBattle();
    // 戦闘終了を代理条件にせず、クリア記録そのものが書かれるまで待つ
    await fieldSettle('ステージ2: クリア記録', `openedChestIds.has('stage-cleared:2')`, 60000);
    check('ステージ2: ボスを倒してクリア記録が残る', ev(`openedChestIds.has('stage-cleared:2')`), dumpState());
    await openBossRewardAndReturn(2);
    check('ステージ2: 島へ帰還した', ev(`typeof currentStageNo === 'undefined' || currentStageNo !== 2 || currentMapMode === 'island'`) || isShown(document.getElementById('island-overlay')), dumpState());
    healPartyFull();

    /* ===== ステージ3 ===== */
    console.log('\n[ステージ3: フルーツパーラーのしま]');
    // ステージ2クリアで解放されたステージ3を、船で発見済みの状態にして出発する
    ev(`STAGES.forEach(s => { if (s.no <= 3) s.unlocked = true; }); if (window.markSailPortVisited) window.markSailPortVisited(3);`);
    await departToStage(3);
    await fieldSettle('ステージ3の村に着く', `typeof currentStageNo !== 'undefined' && currentStageNo === 3`, 60000);
    ev(`setupStage3Floor1();`);
    await fieldSettle('ステージ3・1階に入る', `currentStageNo === 3 && currentMapMode === 'stage' && stage3Floor === 1`, 60000);
    await drainDialogues(15000);
    check('ステージ3・1階: 敵は8体以上(サプライズ分を含む)', ev(`enemies.length >= 8`), ev(`'enemies=' + enemies.length`));

    // 壁際の操作反転(2026/12/09 実機報告): 南端でカメラがプレイヤーを追い越して
    // 視点が反転しないこと、壁へ押し続けても入力と逆向きに動かないことを確かめる
    {
      const southSpot = ev(`(() => {
        const g = currentMazeGrid;
        for (let c = 0; c < g[0].length; c++) {
          const cell = g[g.length - 1][c];
          if (!cell || !cell.walls || !cell.walls.S) continue;
          const x = cellToWorldX(c);
          for (const dz of [2.2, 1.8, 1.4, 1.0]) {
            const z = cellToWorldZ(g.length - 1) + dz;
            // 北へ1.0進める場所だけ選ぶ(北も壁の行き止まりポケットでは
            // Wで動けず、入力どおりかの判定にならないため)
            if (!collidesWithWalls(x, z, 0.4) && !checkCollision(x, z, 0.5, x, z)
              && !collidesWithWalls(x, z - 1.0, 0.4)
              // 2026/12/17追随: 北側に装飾・宝箱等の当たり判定がある場所では
              // Wを押しても進めず、入力どおりかの判定にならないため除外する
              && !checkCollision(x, z - 0.5, 0.5, x, z - 0.5)
              && !checkCollision(x, z - 1.0, 0.5, x, z - 1.0)) return { x, z };
          }
        }
        return null;
      })()`);
      check('壁際操作: 南端に立てる場所がある', !!southSpot, JSON.stringify(southSpot));
      if (southSpot) {
        ev(`player.position.set(${southSpot.x}, player.position.y, ${southSpot.z});`);
        await sleep(400);
        await drainDialogues(8000);
        ev(`(() => {
          window.__camMinDiff = Infinity;
          window.__camSamples = 0;
          window.__camOn = true;
          const loop = () => {
            if (window.__camOn) {
              window.__camSamples++;
              window.__camMinDiff = Math.min(window.__camMinDiff, camera.position.z - player.position.z);
            }
            requestAnimationFrame(loop);
          };
          requestAnimationFrame(loop);
          window.keys['s'] = true;
        })()`);
        // 固定時間ではなく、十分なサンプル数が取れるまで押し続ける(負荷でフレームが遅れると
        // 固定3.5秒ではサンプルが十数件しか取れず、判定の根拠が薄くなるため)
        {
          const t0 = Date.now();
          while (ev(`window.__camSamples`) < 30 && Date.now() - t0 < 15000) await sleep(150);
        }
        ev(`window.keys['s'] = false;`);
        await sleep(200);
        const minDiff = ev(`window.__camMinDiff`);
        // フレーム欠落時にサンプル0件のまま空虚に合格しないよう、測れた回数も確認する
        check('壁際操作: カメラのサンプルが十分に取れている(S保持中)', ev(`window.__camSamples`) >= 20, `サンプル=${ev(`window.__camSamples`)}`);
        check('壁際操作: 南壁へ押し続けてもカメラが北へ回らない(視点反転なし)',
          typeof minDiff === 'number' && minDiff > 1.5, `最小z差=${minDiff}`);
        const zBeforeW = ev(`player.position.z`);
        // 南壁へ押し続ける間に敵と当たって戦闘・会話が始まっていることがあるため、
        // 北上は「動くまで押し直す」形にして、途中の会話も送る
        let zAfterW = zBeforeW;
        for (let attempt = 0; attempt < 4 && !(zAfterW < zBeforeW - 0.5); attempt++) {
          // 戦闘が始まっていると移動キーが効かないため、先に倒してから押し直す
          // (2026/12/10: CIで敵接触→戦闘のまま4回とも動けず失敗したため)
          if (ev(`typeof battleState !== 'undefined' && !!battleState`)) {
            await driveBattle(() => '#btn-normal-atk', 180000);
          }
          await drainDialogues(8000);
          // 2026/12/17追随: 南端の近接確認が開くと移動入力が止まるため、
          // 実プレイで「やめる」を選ぶのと同じく閉じてから北上する
          await dismissFieldConfirm();
          if (attempt > 0) {
            ev(`player.position.set(${southSpot.x}, player.position.y, ${southSpot.z});`);
            await sleep(300);
            await drainDialogues(8000);
            await dismissFieldConfirm();
          }
          ev(`window.__camMinDiff = Infinity; window.__camSamples = 0; window.keys['w'] = true;`);
          {
            const t0 = Date.now();
            while (ev(`window.__camSamples`) < 30 && Date.now() - t0 < 12000) {
              if (ev(`!!window.confirmDialogOpen`)) await dismissFieldConfirm();
              await sleep(150);
            }
          }
          ev(`window.keys['w'] = false;`);
          zAfterW = ev(`player.position.z`);
        }
        ev(`window.__camOn = false;`);
        const minDiffW = ev(`window.__camMinDiff`);
        check('壁際操作: カメラのサンプルが十分に取れている(W北上中)', ev(`window.__camSamples`) >= 20, `サンプル=${ev(`window.__camSamples`)}`);
        check('壁際操作: Wで北へ動く(入力どおり)', zAfterW < zBeforeW - 0.5, `z ${zBeforeW} -> ${zAfterW} spot=${JSON.stringify(southSpot)} state=${ev(`JSON.stringify({pos:[player.position.x,player.position.z],dialogue:typeof dialogueOpen!=='undefined'&&dialogueOpen,confirm:!!window.confirmDialogOpen,battle:typeof battleState!=='undefined'&&!!battleState,lock:!!window.fieldEventLock,keys:{w:!!window.keys.w,s:!!window.keys.s},mode:typeof currentMapMode!=='undefined'?currentMapMode:null,stage:typeof currentStageNo!=='undefined'?currentStageNo:null,collideNorth:checkCollision(player.position.x,player.position.z-0.5,0.5,player.position.x,player.position.z-0.5),wallNorth:collidesWithWalls(player.position.x,player.position.z-0.5,0.4),trap:typeof window.isPlayerTrapStunned==='function'&&window.isPlayerTrapStunned(),chest:!!(player.userData&&player.userData.chestOpenAnim),pit:!!window.surprisePitfallFalling})`)}`);
        check('壁際操作: 北上中もカメラは南側のまま', typeof minDiffW === 'number' && minDiffW > 0, `最小z差=${minDiffW}`);
        await drainDialogues(8000);
      }
    }

    // 色の順番パズル
    const buttons = ev(`switchButtons.filter(b => b.groupId === 'stage3-f1-fruit-colors').map(b => ({ id: b.id, x: b.x, z: b.z })).sort((a, b) => a.id.localeCompare(b.id))`);
    check('色の順番パズル: ボタンが3つある', buttons.length === 3, JSON.stringify(buttons));
    if (buttons.length === 3) {
      // まず きいろ(2番目) を押す → リセットされる。
      // 押し自体を取りこぼすと「何も押されていない」状態でも下のcheckが合格してしまうため、
      // リセットの合図(トースト「順番がちがうみたい……」)が出るまで押し直して待つ
      await pressZUntil(buttons[1].x, buttons[1].z,
        `(document.getElementById('toast') || {}).innerHTML?.includes('順番がちがう')`,
        '間違い押しのリセット合図が出る', 60000);
      check('色の順番パズル: 順番を間違えるとリセットされる',
        ev(`![...pressedSwitchIds].some(id => id.startsWith('stage3-f1-fruit-color-'))`),
        ev(`[...pressedSwitchIds].join(',')`));
      await pressZUntil(buttons[0].x, buttons[0].z, `[...pressedSwitchIds].some(id => id.startsWith('stage3-f1-fruit-color-0-'))`, 'あか が押される');
      await pressZUntil(buttons[1].x, buttons[1].z, `[...pressedSwitchIds].some(id => id.startsWith('stage3-f1-fruit-color-1-'))`, 'きいろ が押される');
      await pressZUntil(buttons[2].x, buttons[2].z, `[...pressedSwitchIds].filter(id => id.startsWith('stage3-f1-fruit-color-')).length === 3`, 'みどり で完成する');
      check('色の順番パズル: 正しい順番でパーラーの門が開く',
        ev(`switchGates.some(g => g.groupId === 'stage3-f1-fruit-colors' && g.opened)`));
    }

    // ビタミンの栄養の扉とフルーツの棚
    const door3 = ev(`(() => { const d = nutritionDoors.find(d => d.id === 'stage3-f1-nutrition-door'); return d ? { x: d.x, z: d.z } : null; })()`);
    check('栄養の扉: ステージ3・1階にある', !!door3);
    if (door3) {
      await pressZUntil(door3.x, door3.z + 1.2, `!!storyFlags['stage3-f1-nutrition-door']`, '栄養の扉が開く');
      await drainDialogues(12000);
      check('深い隠し: フルーツの棚を手に入れた', ev(`decorationInventory.fruitshelf >= 1`),
        ev(`'fruitshelf=' + decorationInventory.fruitshelf`));
      await openChestById('stage3-f1-fruit-parlor');
      check('パーラーの金の宝箱を開けた(ID維持)', ev(`openedChestIds.has('stage3-f1-fruit-parlor')`));
    }

    // ゼリーの床
    const jelly = ev(`(() => { const r = jellyRects.find(r => r.kind === 'jelly'); return r ? { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ } : null; })()`);
    check('ゼリーの床: ステージ3・1階にある', !!jelly);
    if (jelly) {
      const cx = (jelly.minX + jelly.maxX) / 2;
      const cz = (jelly.minZ + jelly.maxZ) / 2;
      const horizontal = (jelly.maxX - jelly.minX) > (jelly.maxZ - jelly.minZ);
      // 固定2.6秒の保持だと負荷時にフレーム不足で滑り切らず、離した後は二度と条件を満たさない。
      // また移動はカメラ相対のため、向きによっては壁に当たって3以上滑れない。
      // 3以上滑るまで押し続け、滑れなければ別の向きのキーで試す(4方向で全方位を覆う)。
      // 途中でモーダル・戦闘が割り込んだら捌いてから中心へ置き直す
      const slideKeys = horizontal ? ['d', 'a', 's', 'w'] : ['s', 'w', 'd', 'a'];
      let slid = false;
      for (const key of slideKeys) {
        if (slid) break;
        for (let attempt = 0; attempt < 2 && !slid; attempt++) {
          teleport(cx, cz);
          await sleep(300);
          await drainDialogues(8000);
          ev(`window.keys['${key}'] = true;`);
          const t0 = Date.now();
          while (Date.now() - t0 < 8000) {
            slid = ev(`Math.abs(player.position.x - ${cx}) > 3 || Math.abs(player.position.z - ${cz}) > 3`);
            if (slid) break;
            if (ev(`typeof battleState !== 'undefined' && !!battleState`)) break;
            if (await pumpBattleModals()) continue;
            if (await pumpLateModals()) continue;
            await sleep(150);
          }
          ev(`window.keys['${key}'] = false;`);
          if (ev(`typeof battleState !== 'undefined' && !!battleState`)) {
            await driveBattle(() => '#btn-normal-atk', 180000);
          }
        }
      }
      await fieldSettle('ゼリーで滑る', `(() => {
        const dx = Math.abs(player.position.x - ${cx});
        const dz = Math.abs(player.position.z - ${cz});
        return dx > 3 || dz > 3;
      })()`, 30000);
      check('ゼリーの床: 滑って移動した', true, dumpState());
    }

    // 偽の部屋
    const fake = ev(`stage3FakeRoom ? { x: stage3FakeRoom.x, z: stage3FakeRoom.z } : null`);
    check('偽の部屋: 仕掛けがある', !!fake);
    if (fake) {
      teleport(fake.x, fake.z);
      await fieldSettle('棚が倒れる', `stage3FakeRoom && stage3FakeRoom.triggered === true`, 30000);
      check('偽の部屋: 入ると棚が倒れて入口がふさがった', true);
      await pressZUntil(fake.x, fake.z, `stage3FakeRoom && stage3FakeRoom.shelfOpened === true`, '棚を押す');
      check('偽の部屋: 棚を押すと近道が開いた', true);
    }

    // メロンの木 (浅い隠し)
    const melon = ev(`(() => { const s = crackedSecrets.find(s => s.id === 'stage3-f1-melon-tree'); return s ? { x: s.x, z: s.z } : null; })()`);
    check('隠し(浅): メロンの木がある', !!melon);
    if (melon) {
      await pressZUntil(melon.x, melon.z, `chests.some(c => c.id === 'stage3-f1-secret-melon')`, '宝箱が落ちる');
      await openChestById('stage3-f1-secret-melon');
      check('隠し(浅): メロンの木の宝箱を開けた', ev(`openedChestIds.has('stage3-f1-secret-melon')`));
    }

    await goStairs(`stage3Floor === 2`);
    check('ステージ3・2階: 敵は10体以上(サプライズ分を含む)', ev(`enemies.length >= 10`), ev(`'enemies=' + enemies.length`));
    check('ステージ3・2階: 回復スポットがある', ev(`healSpots.length >= 1`));
    const sc3 = ev(`(() => { const b = switchButtons.find(b => b.groupId === 'stage3-f2-shortcut'); return b ? { x: b.x, z: b.z } : null; })()`);
    check('改変2: ショートカットのスイッチがある', !!sc3);
    if (sc3) {
      await pressZUntil(sc3.x, sc3.z, `pressedSwitchIds.has('stage3-f2-shortcut-switch')`, 'ショートカットが開く');
      check('改変2: スイッチで近道が開いた',
        ev(`switchGates.some(g => g.groupId === 'stage3-f2-shortcut' && g.opened)`));
    }

    healPartyFull();
    await winBossBattle();
    // 戦闘終了を代理条件にせず、クリア記録そのものが書かれるまで待つ
    await fieldSettle('ステージ3: クリア記録', `openedChestIds.has('stage-cleared:3')`, 60000);
    check('ステージ3: ボスを倒してクリア記録が残る', ev(`openedChestIds.has('stage-cleared:3')`), dumpState());
    await openBossRewardAndReturn(3);
    check('ステージ3: 島へ帰還した', isShown(document.getElementById('island-overlay')), dumpState());

    roundTrip('Phase 2 通しプレイ後');

    clearTimeout(watchdog);
    console.log(`\n結果: ${passed} passed / ${failed} failed`);
    process.exit(failed ? 1 : 0);
  } catch (e) {
    clearTimeout(watchdog);
    console.log(`\n[FAIL] 例外: ${e.message}`);
    console.log(`結果: ${passed} passed / ${failed + 1} failed`);
    process.exit(1);
  }
})();
