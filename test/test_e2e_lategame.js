/*
  E2E通しプレイテスト: 中盤〜終盤編 (2026/12/04 追加)
  test_e2e_smoke.js(序盤編)の続編。同じ jsdom 環境にゲーム全本を読み込み、
  本物のボタン・関数・遷移を使って、中盤〜終盤の主要フローを通しで進める:

    (フィクスチャ: ステージ9クリア済み・試練6つクリア済み・強い仲間3体)
    → セーブ往復
    → ステージ10(試練の祭壇): 鳥居で証を払って試練7を解放 → アリーナで
      怒りの溶岩ステーキ王を撃破 → cleared記録・金の宝箱 → 祭壇へ帰還
      → 7つクリアでステージ11が解放されること
    → 島へ帰還 → セーブ往復
    → 図鑑設定のボス撃破記録: 試練ボスの撃破が loreBossDefeatCounts に残り、
      セーブ往復でも保たれること(ボスラッシュ撤廃後の付け替え確認)
    (フィクスチャ: ステージ16クリア済みまで進んだ状態)
    → セーブ往復
    → ステージ17: 村 → 決戦ロード → 決戦の間 → 最終戦(菌王の4形態変化
      68→52→53→54 + 覚醒=第2形態復活)を実物の戦闘処理で撃破
      → フィナーレ会話・麹の精の加入・stage-cleared:17
      → 島へ戻る時にエンディングが流れ endingSeen が立つ
    → セーブ往復

  到達状態は「ゲーム自身の状態構築」(openedChestIds へのクリア記録、
  deserializeMonster での仲間生成、saveGame)で作るフィクスチャで用意し、
  そこから先は実操作・実遷移で通す。戦闘は勝敗が決まるよう味方の
  ステータスを整えるが、ダメージ計算・形態変化・復活・勝敗判定・
  解放判定はすべて実物を使う。乱数は種を固定する。
  ハーネスとドライバ(driveBattle 等)は test_e2e_smoke.js と同じもの。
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

window.__rafCount = 0;
window.requestAnimationFrame = (fn) => setTimeout(() => { window.__rafCount++; fn(); }, 16);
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
  // 固定時間で離すと、負荷でフレーム間隔が伸びたときに1フレームも
  // サンプリングされず押し損ねる。保持時間とフレーム数の両方を満たすまで押す。
  const c0 = ev(`window.__rafCount || 0`);
  const t0 = Date.now();
  ev(`window.keys['z'] = true;`);
  while ((ev(`window.__rafCount || 0`) < c0 + 3 || Date.now() - t0 < holdMs) && Date.now() - t0 < 10000) await sleep(10);
  ev(`window.keys['z'] = false;`);
  const c1 = ev(`window.__rafCount || 0`);
  const t1 = Date.now();
  while (ev(`window.__rafCount || 0`) < c1 + 1 && Date.now() - t1 < 10000) await sleep(10);
  await sleep(90);
}
/** ゲームループのフレームが n 回進むまで待つ(固定時間待ちの置き換え) */
async function waitFrames(n, timeoutMs = 10000) {
  const c0 = ev(`window.__rafCount || 0`);
  const t0 = Date.now();
  while (ev(`window.__rafCount || 0`) < c0 + n && Date.now() - t0 < timeoutMs) await sleep(10);
}
/** 確認ダイアログが出るまでZを押し直す(押し損ね対策) */
async function pressZUntilConfirm(desc) {
  for (let attempt = 0; attempt < 5 && !ev(`typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`); attempt++) {
    await pressZ();
    await sleep(300);
  }
  await waitFor(desc, `typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`, 20000);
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
/** ゲートの「はい」を押して遷移が完了するまで再挑戦する。
 *  遷移直前(300ms待ち〜2フレーム譲り)に戦闘が割り込むと、ゲーム側は
 *  ゲートを再挑戦可能に戻して確認を開き直す。その確認を汎用モーダル捌きが
 *  「やめる」で閉じると promptAnswered が残り、二度と開かなくなって詰むため、
 *  遷移完了の条件が満たされるまで「戦闘を倒す→ゲート確認に はい」を繰り返す。 */
async function passGateUntil(condExpr, desc, timeoutMs = 120000) {
  let deadline = Date.now() + timeoutMs;
  for (;;) {
    let ok = false;
    try { ok = !!ev(condExpr); } catch (e) { ok = false; }
    if (ok) return;
    if (Date.now() > deadline) throw new Error(`タイムアウト(${desc}) 状態=${dumpState()}`);
    if (ev(`typeof battleState !== 'undefined' && !!battleState`)) {
      // 戦闘を倒す時間は遷移待ちの予算に数えない(負荷下では戦闘だけで予算を使い切るため)
      const battleStart = Date.now();
      await driveBattle(() => '#btn-normal-atk', 180000);
      await drainDialogues(8000);
      deadline += Date.now() - battleStart;
      continue;
    }
    if (ev(`typeof bossGate !== 'undefined' && bossGate && bossGate.promptOpen === true`)) {
      click('#btn-generic-confirm-yes');
      await sleep(600);
      continue;
    }
    if (ev(`typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`)) {
      click('#btn-generic-confirm-no');
      await sleep(200);
      continue;
    }
    if (ev(`typeof bossGate !== 'undefined' && bossGate && bossGate.triggered === true`)) {
      await sleep(200); // 遷移処理中。割り込まない
      continue;
    }
    await waitForGateConfirm(desc, 30000);
  }
}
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
  // 戦闘の進行はフレーム駆動の演出で進むため、負荷下では壁時計の固定予算を
  // 超えても正常に進行していることがある。固定予算で切る代わりに、
  // 「戦闘状態が進んでいるか」で見張る: 状態が変わるか、戦闘タイマーが
  // 残っている(解決チェーンが生きている)あいだは進行中とみなし、
  // 90秒まったく進まない場合だけ詰まりとして落とす。総時間の上限は3倍まで。
  let lastProgressAt = Date.now();
  let lastSig = '';
  while (Date.now() - t0 < timeoutMs * 3) {
    const snap = battleSnap();
    if (snap.inBattle) sawBattle = true;
    if (sawBattle) {
      const prog = ev(`(() => ({
        status: (document.getElementById('battle-action-status') || {}).textContent || '',
        timers: (typeof activeBattleTimeouts !== 'undefined') ? activeBattleTimeouts.length : 0,
        allyHp: (typeof window.getPlayerFighters === 'function') ? window.getPlayerFighters().reduce((s, f) => s + Math.max(0, f.hp), 0) : 0,
        enemyHp: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.reduce((s, e) => s + Math.max(0, e.hp), 0) : 0,
      }))()`);
      const sig = [snap.resolving, snap.activeName, snap.enemiesAlive, snap.pendingRecruits, snap.captureUses, snap.potions, prog.status, prog.allyHp, prog.enemyHp].join('|');
      if (sig !== lastSig || prog.timers > 0) { lastSig = sig; lastProgressAt = Date.now(); }
      if (Date.now() - lastProgressAt > 90000) break;
    } else if (Date.now() - t0 > timeoutMs) {
      break;
    }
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
  // 固定600msだと負荷時に「離れた」判定のフレームが来ないまま戻ってしまい、
  // プロンプトが再表示されないことがある。フレームで離脱を確認し、
  // 確認が出なければ離脱→接近をやり直す。
  let confirmShown = false;
  for (let attempt = 0; attempt < 4 && !confirmShown; attempt++) {
    ev(`islandPlayer.position.set(15, 0, 15);`);
    await waitFrames(5);
    ev(`islandPlayer.position.set(PORT_POS.x, 0, PORT_POS.z);`);
    // 2026/12/06 追加(船移動 Phase 1): ステージ1クリア後は港でムキムキマンの
    // 航行案内 (一度だけ) が先に出ることがある。読み切ってから出発確認を待つ。
    await drainDialogues(20000);
    const t0 = Date.now();
    while (Date.now() - t0 < 10000) {
      if (ev(`typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`)) { confirmShown = true; break; }
      await sleep(150);
    }
  }
  if (!confirmShown) throw new Error(`タイムアウト(港の出発確認が出る) 状態=${dumpState()}`);
  click('#btn-generic-confirm-yes');
  await waitFor('ステージ選択画面が出る', () => isShown(document.getElementById('stage-select-screen')), 20000);
  const items = [...document.querySelectorAll('#stage-select-screen .stage-list-item')];
  const item = items.find(el => (el.querySelector('.stage-item-text')?.textContent || '').trim().startsWith(stageNo + '.'));
  if (!item) throw new Error(`ステージ${stageNo}の項目が無い (項目数=${items.length})`);
  item.click();
  await waitFor('ステージが選択される', `typeof selectedStage !== 'undefined' && selectedStage && selectedStage.no === ${stageNo}`, 10000);
  // 2026/12/06 追加(船移動 Phase 1): 未発見の島はメニューから出発できない
  // (発見ゲート)。このドライバは「船で発見済みのプレイヤー」として進める
  ev(`if (window.markSailPortVisited) window.markSailPortVisited(${stageNo});`);
  click('#btn-depart');
  // 2026/12/09 追加(会話選択肢の拡大): 初回出発時は見送り会話が先に流れる。
  // 2026/12/10 変更: 会話を読み切るだけでなく、ステージに入るまで会話送り・
  // 選択肢クリックを続ける(序盤編 departToStage と同じ形。読み切り後に遅れて
  // 開く会話があると入場待ちが詰まるため)。
  {
    const t0 = Date.now();
    let entered = false;
    while (Date.now() - t0 < 90000) {
      if (ev(`typeof currentStageNo !== 'undefined' && currentStageNo === ${stageNo}`)) { entered = true; break; }
      if (await pumpBattleModals({ dismissConfirm: false })) continue;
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

/* ---------------- 通しプレイ本体(中盤〜終盤) ---------------- */
(async () => {
  // 全体の保険は壁時計の固定上限でなく「進行が止まったか」で見張る。
  // 負荷下では進行していても15分を超えることがあるため、合格数と
  // ゲーム状態の署名が5分変わらない場合だけ詰まりとして落とす
  // (総時間の上限は60分)。
  const watchdogStart = Date.now();
  let watchdogLastProgressAt = Date.now();
  let watchdogLastSig = '';
  const watchdog = setInterval(() => {
    let sig = '';
    try { sig = `${passed}|${failed}|${dumpState()}`; } catch (e) { sig = `${passed}|${failed}`; }
    if (sig !== watchdogLastSig) { watchdogLastSig = sig; watchdogLastProgressAt = Date.now(); }
    if (Date.now() - watchdogLastProgressAt > 5 * 60 * 1000 || Date.now() - watchdogStart > 60 * 60 * 1000) {
      console.log(`\n[FAIL] 全体タイムアウト 状態=${dumpState()}`);
      console.log(`結果: ${passed} passed / ${failed + 1} failed`);
      process.exit(1);
    }
  }, 30000);

  try {
    check('全スクリプトが読み込みエラーなく起動する', loadErrors.length === 0, loadErrors.slice(0, 3).join(' / '));
    if (loadErrors.length) throw new Error('読み込みエラーがあるため中断');

    ev(`(() => { let s = 20261205 >>> 0; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })()`);
    ev(`window.battleTimeScale = 4;`);
    ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);
    // 2026/12/08 修正(夜間監査): ログインボーナスの受け取り競合を避けるため今日分を受け取り済みにする
    // ログインボーナスは遠未来日付で抑制する。今日の日付だと実行中にJST深夜0時を
    // 跨いだときモーダルがキューに入って後段の判定を崩す(判定は単調ガードのため遠未来でよい)
    ev(`(() => { try { loginBonusLastDate = '2999-01-01'; loginBonusDismissedDate = '2999-01-01'; } catch (e) {} })();`);
    ev(`(() => { try {
      const orig = window.openIslandOverlay;
      if (typeof orig === 'function') window.openIslandOverlay = function () { window.__e2eIslandOpenStack = new Error().stack || ''; return orig.apply(this, arguments); };
    } catch (e) {} })();`);

    /* ===== タイトル → 新規開始 → 島(序盤編と同じ入口) ===== */
    console.log('\n[タイトル → 新規開始 → 島]');
    click('#btn-title-new');
    await waitFor('見た目選択が開く', () => {
      const m = document.getElementById('appearance-modal');
      return !!m && m.classList.contains('show');
    }, 20000);
    click('#btn-appearance-start');
    await waitFor('漂着カットシーンが終わる', `typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying === false && typeof islandPlayer !== 'undefined' && !!islandPlayer`, 60000);
    await drainDialogues(30000);
    check('島に着く', true, dumpState());

    /* ===== フィクスチャA: ステージ9クリア済み・試練6つクリア済み ===== */
    console.log('\n[フィクスチャA: 中盤到達状態を作る]');
    ev(`(() => {
      for (let n = 1; n <= 9; n++) openedChestIds.add('stage-cleared:' + n);
      STAGES.forEach(s => { if (s.no <= 10) s.unlocked = true; });
      // 島チュートリアルは当然終わっている到達状態(タケオ未会話だと港で止められる)
      storyFlags.metTakeo = true;
      storyFlags.seenTakeoIslandTutorial = true;
      storyFlags.drawnFirstAlly = true;
      stageProofs = 3;
      coins = 500;
      exStageState.forEach((st, i) => { if (i < 6) { st.unlocked = true; st.cleared = true; } });
      const mk = (typeName, hp, atk) => deserializeMonster(
        { typeName, level: 50, hp, maxHp: hp, atk, mp: 99, maxMp: 99, rarity: 4, exp: 0, evolved: false },
        () => null);
      const a = mk('ダークモンブラン', 4000, 400);
      const b = mk('カニロード', 4000, 400);
      const c = mk('うに大王', 4000, 400);
      if (!a || !b || !c) throw new Error('仲間フィクスチャの生成に失敗');
      party.push(a, b, c);
      if (typeof updatePartyPanel === 'function') updatePartyPanel();
      saveGame(false);
    })()`);
    buffTrainer();
    check('フィクスチャ: 強い仲間3体がパーティに入る',
      ev(`party.length === 3 && party.every(f => f.maxHp === 4000)`),
      ev(`party.map(f => f.name + ':' + f.maxHp).join(',')`));
    check('フィクスチャ: ステージ10まで解放・ステージ11は未解放',
      ev(`STAGES.find(s => s.no === 10).unlocked === true && STAGES.find(s => s.no === 11).unlocked === false`));
    check('フィクスチャ: 試練は6つクリア済み・証は3こ',
      ev(`exStageState.filter(s => s.cleared).length === 6 && stageProofs === 3`),
      ev('`cleared=${exStageState.filter(s => s.cleared).length} proofs=${stageProofs}`'));
    roundTrip('試練フィクスチャ');
    await drainDialogues(10000);

    /* ===== 試練: 祭壇で証を払って解放 → 挑戦 → 撃破 ===== */
    console.log('\n[試練: ステージ10 祭壇]');
    await departToStage(10);
    await waitFor('祭壇に着く', `typeof currentStageNo !== 'undefined' && currentStageNo === 10 && currentMapMode === 'altar'`, 60000);
    check('ステージ10(試練の祭壇)に着く', true, dumpState());
    await drainDialogues(45000); // 神様の導入＋作法の説明

    const proofsBeforeTrial = ev(`stageProofs`);
    const diamondsBeforeTrial = ev(`diamonds`);
    // 鳥居7(試練7=怒りの溶岩ステーキ王)の前に立って調べる
    const gate6 = ev(`({ x: altarGates[6].x, z: altarGates[6].z })`);
    ev(`player.position.set(${gate6.x}, 0, ${gate6.z});`);
    await waitFrames(3); // 近接対象の登録フレームを待つ
    await pressZUntilConfirm('解放の確認が出る');
    click('#btn-generic-confirm-yes');
    await waitFor('試練7が解放される', `stageProofs === ${proofsBeforeTrial} - 1 && exStageState[6].unlocked === true`, 10000);
    check('証を1つ払って試練7が解放される',
      ev(`stageProofs === ${proofsBeforeTrial} - 1 && exStageState[6].unlocked === true && exStageState[6].cleared === false`),
      ev('`proofs=${stageProofs} unlocked=${exStageState[6].unlocked}`'));
    // もう一度調べて挑戦する
    await pressZUntilConfirm('挑戦の確認が出る');
    click('#btn-generic-confirm-yes');
    await waitFor('試練アリーナに入る', `currentMapMode === 'bossArena' && enemies.some(e => e.isExBoss)`, 30000);
    check('試練アリーナに入る', true, dumpState());
    await drainDialogues(15000); // 神様の一言
    check('試練ボスは怒りの溶岩ステーキ王',
      ev(`enemies.find(e => e.isExBoss).type.name === '怒りの溶岩ステーキ王'`),
      () => `boss=${ev(`enemies.find(e => e.isExBoss)?.type?.name || '(なし)'`)}`);
    ev(`(() => { const b = enemies.find(e => e.isExBoss); player.position.set(b.mesh.position.x, 0, b.mesh.position.z); })()`);
    await waitForBattleStart('試練ボス戦が始まる', 30000);
    await driveBattle(() => '#btn-normal-atk', 300000);
    check('試練ボスを倒して cleared が記録される',
      ev(`exStageState[6].cleared === true`), dumpState());
    check('7つクリアでステージ11が解放される',
      ev(`STAGES.find(s => s.no === 11).unlocked === true`));
    check('試練の撃破ではダイヤ・証は増えない(解放はされる)',
      ev(`diamonds === ${diamondsBeforeTrial} && stageProofs === ${proofsBeforeTrial} - 1`),
      ev('`diamonds=${diamonds} proofs=${stageProofs}`'));
    // 金の宝箱を開けて祭壇へ戻る
    await settleUntil('戦闘後のポップアップが片付く', `typeof battleState === 'undefined' || !battleState`, 60000);
    const exChest = ev(`(() => { const c = chests.find(c => c.isGolden && !c.opened); return c ? { x: c.mesh.position.x, z: c.mesh.position.z } : null; })()`);
    check('試練の金の宝箱が出ている', !!exChest);
    if (exChest) {
      const equipBeforeChest = ev(`playerEquipInventory.length`);
      ev(`player.position.set(${exChest.x}, 0, ${exChest.z + 0.8});`);
      // 押し損ね・会話に食われる場合に備え、宝箱が開くまで押し直す
      for (let attempt = 0; attempt < 5 && !ev(`openedChestIds.has('stage10-ex6-boss-reward-chest')`); attempt++) {
        await pressZ();
        await drainDialogues(5000);
      }
      await settleUntil('祭壇へ戻る', `currentMapMode === 'altar'`, 120000);
      // 宝箱の実物は帰還時に片付くので、開封の証拠は永続する openedChestIds で見る
      // 2026/12/06 宝箱見直し: ボス報酬は「証＋戦利品1品(装備)」で、コインは出ない
      check('ボス報酬の宝箱を開けて戦利品(装備)が増える',
        ev(`playerEquipInventory.length > ${equipBeforeChest} && openedChestIds.has('stage10-ex6-boss-reward-chest')`),
        'equip=' + equipBeforeChest + '->' + ev(`playerEquipInventory.length`) + ' opened=' + ev(`openedChestIds.has('stage10-ex6-boss-reward-chest')`));
    }
    check('試練ボス撃破後に祭壇へ戻る', ev(`currentMapMode === 'altar'`), dumpState());
    await drainDialogues(15000);

    /* ===== 島へ帰還 → セーブ往復 ===== */
    console.log('\n[帰還 → セーブ往復]');
    await retireToIsland('祭壇から島へ戻る');
    check('島へ戻る', true, dumpState());
    roundTrip('試練クリア後');
    await drainDialogues(10000);

    /* ===== 図鑑設定: ボス撃破記録(ボスラッシュ撤廃後の付け替え) ===== */
    console.log('\n[図鑑設定: ボス撃破記録]');
    check('島メニューにボスラッシュのボタンが無い', !document.getElementById('btn-open-boss-rush'));
    check('試練ボス(怒りの溶岩ステーキ王)の撃破が素の種族名で記録される',
      ev(`loreBossDefeatCounts['溶岩ステーキ王'] === 1`),
      () => JSON.stringify(ev(`loreBossDefeatCounts`)));
    check('「怒りの」付きの名前では記録されない',
      ev(`!('怒りの溶岩ステーキ王' in loreBossDefeatCounts)`));
    roundTrip('ボス撃破記録');
    check('セーブ往復後もボス撃破記録が残る',
      ev(`loreBossDefeatCounts['溶岩ステーキ王'] === 1`),
      () => JSON.stringify(ev(`loreBossDefeatCounts`)));
    check('海の精霊の設定2はまだ開いていない(通算2回が必要)',
      ev(`window.getMonsterLoreState('海の精霊').unlocks[1] === false`));
    await drainDialogues(10000);

    /* ===== フィクスチャB: ステージ16クリア済みまで進んだ状態 ===== */
    console.log('\n[フィクスチャB: 終盤到達状態を作る]');
    ev(`(() => {
      for (let n = 11; n <= 16; n++) openedChestIds.add('stage-cleared:' + n);
      STAGES.forEach(s => { if (s.no <= 17) s.unlocked = true; });
      saveGame(false);
    })()`);
    healPartyFull();
    check('フィクスチャ: ステージ17が解放されている',
      ev(`STAGES.find(s => s.no === 17).unlocked === true && openedChestIds.has('stage-cleared:16')`));
    roundTrip('最終戦フィクスチャ');
    healPartyFull();
    await drainDialogues(10000);

    /* ===== ステージ17: 村 → 決戦ロード → 決戦の間 ===== */
    console.log('\n[ステージ17: 最終決戦の間]');
    await departToStage(17);
    await waitFor('ステージ17の村に入る', `typeof currentStageNo !== 'undefined' && currentStageNo === 17`, 60000);
    check('ステージ17に入る', true, dumpState());
    await drainDialogues(30000); // stage17Intro
    ev(`player.position.set(bossGate.x, 0, bossGate.z - (bossGate.kind === 'stairs' ? 1.0 : 0));`);
    await passGateUntil(`currentMapMode === 'stage' && enemies.length > 0 && typeof bossGate !== 'undefined' && bossGate && bossGate.kind === 'boss'`, '決戦ロードに入る');
    check('決戦ロード(一本道)に入る', true, dumpState());
    await drainDialogues(20000); // stage17FloorIntro
    ev(`player.position.set(bossGate.x, 0, bossGate.z - (bossGate.kind === 'stairs' ? 1.0 : 0));`);
    await passGateUntil(`currentMapMode === 'bossArena' && enemies.some(e => e.isBoss)`, '決戦の間に入る');
    check('決戦の間に入り、仮の姿(寄生虫ビブリオ)がいる',
      ev(`enemies.find(e => e.isBoss).enemyTypeIdx === 68`),
      () => `bossIdx=${ev(`enemies.find(e => e.isBoss)?.enemyTypeIdx`)}`);
    await drainDialogues(20000); // stage17BossIntro

    /* ===== 最終戦: 4形態+覚醒を実物の戦闘処理で通す ===== */
    console.log('\n[最終戦: 菌王の形態変化と覚醒]');
    ev(`(() => { const b = enemies.find(e => e.isBoss); player.position.set(b.mesh.position.x, 0, b.mesh.position.z); })()`);
    await waitForBattleStart('最終戦が始まる', 60000);
    const finalResult = await (async () => {
      const t0 = Date.now();
      const formsSeen = [];
      let sawPhase2 = false;
      let sawBattle = false;
      while (Date.now() - t0 < 600000) {
        const bossInfo = ev(`(() => {
          const bs = (typeof battleState !== 'undefined') ? battleState : null;
          if (!bs) return null;
          const b = bs.enemies.find(e => e.isBoss);
          if (!b) return null;
          return { idx: b.enemyTypeIdx, phase2: !!b.isPhase2 };
        })()`);
        if (bossInfo) {
          sawBattle = true;
          if (formsSeen[formsSeen.length - 1] !== bossInfo.idx) formsSeen.push(bossInfo.idx);
          if (bossInfo.phase2) sawPhase2 = true;
          // 召喚された取り巻きが対象になっている間は、ボスへ対象を付け替える
          // (チップを押すのと同じ targetIdx の変更。解決中は触らない)
          if (!ev(`!!window.isBattleResolving`)) {
            ev(`(() => { const bs = battleState; if (!bs) return; const bi = bs.enemies.findIndex(e => e.isBoss && e.alive && e.hp > 0); const cur = bs.enemies[bs.targetIdx]; if (bi >= 0 && (!cur || !cur.isBoss)) bs.targetIdx = bi; })()`);
          }
        }
        if (await pumpBattleModals()) continue;
        if (await pumpLateModals()) continue;
        const snap = battleSnap();
        if (!snap.inBattle) {
          if (sawBattle) { await sleep(400); return { formsSeen, sawPhase2 }; }
          await sleep(150);
          continue;
        }
        if (snap.resolving) { await sleep(150); continue; }
        const btn = document.querySelector('#btn-normal-atk');
        if (btn && !btn.disabled) { btn.click(); await sleep(120); }
        else await sleep(150);
      }
      throw new Error(`最終戦が時間内に終わらない 状態=${dumpState()} 形態=${formsSeen.join('>')} phase2=${sawPhase2}`);
    })();
    check('菌王の形態変化を実物で通す(寄生虫→ベタベタ→ぷくぷく→のこりび)',
      JSON.stringify(finalResult.formsSeen) === JSON.stringify([68, 52, 53, 54]),
      `forms=${finalResult.formsSeen.join('>')}`);
    check('のこりび菌王の覚醒(第2形態・HP50%復活)が発動する', finalResult.sawPhase2 === true);

    /* ===== フィナーレ → エンディング → 島 ===== */
    console.log('\n[フィナーレ → エンディング]');
    await settleUntil('フィナーレ会話と戦闘後処理が進む', `openedChestIds.has('stage-cleared:17')`, 120000);
    check('ステージ17のクリアが記録される', true);
    await settleUntil('麹の精が仲間に加わる',
      `[...party, ...box].some(f => f.name === '麹の精')`, 120000);
    check('麹の精が仲間になる', true,
      ev(`[...party, ...box].map(f => f.name).join(',')`));
    // 金の宝箱 → 帰還 → 最後の食卓 → 記念撮影 → エンディング → 島、までを捌く
    const backToIsland = await (async () => {
      const t0 = Date.now();
      let chestTries = 0;
      while (Date.now() - t0 < 240000) {
        if (isShown(document.getElementById('island-overlay'))) return true;
        const ending = document.getElementById('ending-overlay');
        if (ending) {
          const skip = ending.querySelector('.ending-skip');
          if (skip) { skip.click(); await sleep(500); continue; }
        }
        const photo = document.getElementById('feast-photo-overlay');
        if (photo) {
          const close = photo.querySelector('.feast-photo-close');
          if (close) { close.click(); await sleep(300); continue; }
        }
        if (await pumpBattleModals()) continue;
        if (await pumpLateModals()) continue;
        if (ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`)) { ev(`advanceDialogue();`); await sleep(90); continue; }
        // 宝箱は開くまで押し直す(1回押しで開けたことにしない)
        if (chestTries < 8 && ev(`typeof currentMapMode !== 'undefined' && currentMapMode === 'bossArena' && typeof chests !== 'undefined' && chests.some(c => c.isGolden && !c.opened)`)) {
          chestTries++;
          const c = ev(`(() => { const g = chests.find(c => c.isGolden && !c.opened); return { x: g.mesh.position.x, z: g.mesh.position.z }; })()`);
          ev(`player.position.set(${c.x}, 0, ${c.z + 0.8});`);
          await waitFrames(2);
          await pressZ();
          await sleep(800);
          continue;
        }
        await sleep(200);
      }
      return false;
    })();
    check('エンディングが流れて endingSeen が立つ',
      ev(`storyFlags.endingSeen === true`), dumpState());
    check('エンディング後に島へ戻れる', backToIsland === true, dumpState());
    await drainDialogues(15000);
    check('最終ボス撃破が のこりび菌王 として記録される(形態変化の最終形態)',
      ev(`loreBossDefeatCounts['のこりび菌王'] === 1`),
      () => JSON.stringify(ev(`loreBossDefeatCounts`)));
    check('ステージ17クリアでムキムキマンの設定2が開く',
      ev(`window.getMonsterLoreState('ムキムキマン').unlocks[1] === true`));
    check('のこりび菌王1回では菌王チェーンの設定2はまだ開かない(もう1回必要)',
      ev(`window.getMonsterLoreState('ベタベタ菌王').unlocks[1] === false`));
    roundTrip('エンディング後');
    await drainDialogues(10000);

    check('通しプレイ中に window エラーが出ていない', windowErrors.length === 0, windowErrors.slice(0, 3).join(' / '));
  } catch (err) {
    failed++;
    console.log(`\n  [FAIL] 途中で中断: ${err.message}\n${err.stack || ''}`);
  } finally {
    clearInterval(watchdog);
    console.log(`\n結果: ${passed} passed / ${failed} failed`);
    process.exit(failed > 0 ? 1 : 0);
  }
})();
