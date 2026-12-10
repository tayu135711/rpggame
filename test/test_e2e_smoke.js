/*
  E2Eスモークテスト (2026/12/04 追加)
  「新規セーブから序盤を実際に通して遊ぶ」通しプレイの自動テスト。

  これまでの監査・テストは、関数を抜き出してモックの上で確かめる静的検証が
  中心で、「タイトル→新規開始→島→出発→探索→戦闘→クリア→帰還」という
  実際の操作列を通す検証が薄かった。このテストは test_boot_sequence.js /
  test_village_town.js と同じ jsdom 環境にゲーム全本を読み込み、本物の
  ボタン・関数・遷移を使って序盤を通しで進める:

    タイトル → はじめから → 見た目選択 → 漂着カットシーン → 島
    → タケオの島チュートリアル(実習ツアー: つり場→港)
    → お絵かきイベントで最初の仲間を作る
    → 港から出発 → ステージ1の村チュートリアル(どうぐや+宝箱+魚の実習)
    → 1階: チュートリアル戦(実習4ステップ+栄養の特殊必殺技)で勝利
    → 1階: 通常戦で捕獲を試み、仲間にする
    → 2階 → ボスの間: バースデーケーキ王を撃破
    → クリア処理(ステージ2解放・ダイヤ+1・証+1) → 金の宝箱 → 島へ帰還
    → セーブ→再読み込みで状態が往復すること
    → ステージ2へ出発できること

  描画とタイミングは既存テストの流儀でスタブ/実時間待ちにし、見るのは
  ゲームロジックの正しさ(状態遷移・報酬・解放・セーブ往復)。
  戦闘は勝敗が決まるよう条件を整える(戦闘速度を上げる、敵のHPを見て
  捕獲タイミングを決める)が、ダメージ計算・勝敗判定・捕獲判定は実物を使う。
  乱数は種を固定するが、敵の徘徊や演出が実時間で乱数を消費するため、
  捕獲判定に届く乱数の並びは実行ごとにずれる。そこで捕獲は次の2段構えで
  決定化する(どちらもゲーム本体・捕獲確率・捕獲処理は実物のまま):
    1. 捕獲判定の乱数だけをテスト側で成功側に固定する。Math.random を包み、
       「直接の呼び出し元が executeCapture」の呼び出しだけ 0 を返す
       (確率計算・仲間生成・図鑑記録はすべて実物を通る)。
    2. 削り役のタケオ(ゲストNPC・AIが通常攻撃のみ)の攻撃力を捕獲戦闘の
       あいだだけ小さくし、一撃で捕獲の窓(HP55%以下)を飛び越えて倒す
       事故を構造的に無くす。捕獲が済んだら攻撃力は元に戻す。
  以前は「タケオの削り+主人公が毎ターン試行+最大4戦の再試行」だけに頼って
  おり、投げが1回も発生しない戦闘や全投げ失敗が重なると落ちていた
  (GitHub Actions でも実際に1回失敗した)。
  村チュートリアルの操作も、固定秒の sleep では遅れて開いた会話にキーが
  食われて店が開かない事故があったため、状態を見て押し直す方式にしている。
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

console.log(`[e2e-smoke] ${legacyScripts.length}本のスクリプトを読み込んで、新規セーブから序盤を通しで遊びます...\n`);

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
// Canvas 2D: お絵かき解析が読む getImageData は、要求サイズぶんのバッファを返す。
// お絵かき実習では window.__e2eDrawnInk を立てて、描いたインクがある状態として返す
// (完成ゲートがインク量を見るため。実ブラウザでは描画がそのままピクセルになる)。
window.HTMLCanvasElement.prototype.getContext = function (type, ...args) {
  if (type === '2d') {
    return new Proxy({
      fillRect: () => {}, clearRect: () => {}, strokeRect: () => {},
      getImageData: (x, y, w, h) => {
        const data = new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4));
        if (window.__e2eDrawnInk) {
          for (let i = 0; i + 3 < data.length; i += 4) { data[i] = 200; data[i + 1] = 54; data[i + 2] = 26; data[i + 3] = 255; }
        }
        return { data, width: w, height: h };
      },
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
    // 金の宝箱の発表中は会話が「開始待ち」で控えている(開いてはいない)。
    // その間に「静か」と判定して抜けると、後から開いた会話が捌かれず帰還が止まる
    if (ev(`(typeof isDialogueStartPending === 'function' && isDialogueStartPending()) || !!(document.getElementById('golden-chest-fx') && document.getElementById('golden-chest-fx').classList.contains('show'))`)) {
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
      revives: (typeof consumables !== 'undefined') ? (consumables.revive || 0) : 0,
      allyDown: (typeof window.getPlayerFighters === 'function') ? window.getPlayerFighters().some(f => f.hp <= 0) : false,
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
async function waitForBattleStart(label, timeoutMs = 30000, opts = {}) {
  const t0 = Date.now();
  let lastPin = 0;
  while (Date.now() - t0 < timeoutMs) {
    if (ev(`typeof battleState !== 'undefined' && !!battleState`)) return;
    // 2026/12/09 修正: 全滅したまま待つと戦闘は始まらない。30秒待たずに
    // 回復可能な失敗として即座に返し、呼び出し側で回復して再試行できるようにする
    // (捕獲戦で全滅→次attemptが死んだまま戦闘待ちに入るフレーク対策)。
    if (ev(`typeof getAllFighters === 'function' && getAllFighters().length > 0 && getAllFighters().every(f => f.hp <= 0)`)) {
      throw new Error(`PARTY_WIPED(${label}) 状態=${dumpState()}`);
    }
    // 2026/12/09 修正: 敵へ一度だけテレポートして待つと、戦闘直後の猶予(3秒)の間に
    // 敵が徘徊・帰宅(PR #59のホーム徘徊+帰宅リーシュ)や逃走でエンカウント距離(1.6)の
    // 外へ出てしまい、止まったままのプレイヤーに二度と接触せずタイムアウトする
    // フレークがあった (HP満タンでも再発)。実プレイで敵を追いかけるのと同じく、
    // 待ちの間は最寄りの生きている敵の現在位置へ置き直し続けて接触を保つ。
    // 島オーバーレイが残っていたら waitForGateConfirm と同じく閉じ直す。
    if (opts.pinToEnemy && Date.now() - lastPin > 800) {
      lastPin = Date.now();
      ev(`(() => {
        const io = document.getElementById('island-overlay');
        if (io && io.style.display && io.style.display !== 'none' && typeof currentMapMode !== 'undefined' && currentMapMode === 'stage') {
          if (typeof closeIslandOverlay === 'function') closeIslandOverlay(); else io.style.display = 'none';
        }
        if (typeof enemies !== 'undefined' && typeof player !== 'undefined') {
          let best = null, bestD = Infinity;
          for (const e of enemies) {
            if (!e.alive) continue;
            const d = Math.hypot(e.mesh.position.x - player.position.x, e.mesh.position.z - player.position.z);
            if (d < bestD) { bestD = d; best = e; }
          }
          if (best) player.position.set(best.mesh.position.x, 0, best.mesh.position.z);
        }
      })();`);
    }
    await pumpBattleModals();
    await dismissFieldConfirm();
    await sleep(150);
  }
  throw new Error(`タイムアウト(${label}) 状態=${dumpState()}`);
}

/** テスト用の全回復(戦闘をまたいだ消耗で全滅フレークにならないよう、各戦闘前に整える) */
function healAllForTest() {
  ev(`(() => {
    const all = (typeof getAllFighters === 'function') ? getAllFighters() : [];
    all.forEach(f => { f.hp = f.maxHp; if (typeof f.maxMp === 'number') f.mp = f.maxMp; });
    if (typeof updatePartyPanel === 'function') updatePartyPanel();
  })()`);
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
      ev(`player.position.set(bossGate.x, 0, bossGate.z - (bossGate.kind === 'stairs' ? 1.0 : 0));`);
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
      // 2026/12/08 修正(夜間監査): 対象選択では最低HP%の味方を選ぶ(先頭固定をやめる)。
      // 候補の並びは openItemTargetSelect と同じ「getAllFighters の生存者(蘇生時は倒れた味方)」順。
      const targetBtns = itemPanel.querySelectorAll('button[data-idx]');
      if (targetBtns.length) {
        const bestIdx = ev(`(() => {
          const fs = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
          const title = (document.getElementById('item-panel-title') || {}).textContent || '';
          const isRevive = title.includes('ふっかつ');
          const cands = fs.filter(f => isRevive ? f.hp <= 0 : f.hp > 0);
          if (!cands.length) return 0;
          let bi = 0, bp = Infinity;
          cands.forEach((f, i) => { const p = f.hp / f.maxHp; if (p < bp) { bp = p; bi = i; } });
          return bi;
        })()`);
        const tb = itemPanel.querySelector(`button[data-idx="${bestIdx}"]`) || targetBtns[0];
        tb.click(); await sleep(150); continue;
      }
      const skillTargetBtn = itemPanel.querySelector('button[data-skill-target]');
      if (skillTargetBtn) { skillTargetBtn.click(); await sleep(150); continue; }
      // 倒れた味方がいれば蘇生を優先する
      const reviveBtn = document.getElementById('btn-use-revive');
      if (snap.allyDown && reviveBtn && !reviveBtn.disabled) { reviveBtn.click(); await sleep(150); continue; }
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

/* ---------------- 通しプレイ本体 ---------------- */
(async () => {
  // 全体の保険: どこかで詰まったら状態を出して落とす
  // 2026/12/06: 並行作業で混雑した環境ではタイマー駆動の戦闘演出が伸び、
  // 進行しているのに9分で切れることがあった。詰まり検出が目的なので
  // lategame と同じ15分に広げる。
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

    // テスト側の条件整え: 乱数の種を固定し、戦闘演出を速くする(ゲーム側の倍速設定)
    ev(`(() => { let s = 20261204 >>> 0; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })()`);
    ev(`window.battleTimeScale = 3;`);
    // jsdomのAudioContextモックは不完全で効果音でエラーになるため無音にする(村テストと同じ流儀)
    ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);
    // 2026/12/08 修正(夜間監査): ログインボーナスの受け取り競合でダイヤ絶対値チェックが
    // 崩れるため、今日分は受け取り済みにして決定的にする(1日目はダイヤ+1)。
    // ログインボーナスは遠未来日付で抑制する。今日の日付だと実行中にJST深夜0時を
    // 跨いだときモーダルがキューに入って後段の判定を崩す(判定は単調ガードのため遠未来でよい)
    ev(`(() => { try { loginBonusLastDate = '2999-01-01'; loginBonusDismissedDate = '2999-01-01'; } catch (e) {} })();`);
    // 島オーバーレイ再表示の発火元を特定できるよう、呼び出しスタックを記録する
    ev(`(() => { try {
      const orig = window.openIslandOverlay;
      if (typeof orig === 'function') window.openIslandOverlay = function () { window.__e2eIslandOpenStack = new Error().stack || ''; return orig.apply(this, arguments); };
    } catch (e) {} })();`);

    /* ===== タイトル → 新規開始 → 見た目選択 ===== */
    console.log('\n[タイトル → 新規開始]');
    check('タイトル画面が出ている', !!document.getElementById('btn-title-new'));
    check('セーブが無いので「つづきから」は無効', document.getElementById('btn-title-continue').disabled === true);
    click('#btn-title-new');
    await waitFor('見た目選択が開く', () => {
      const m = document.getElementById('appearance-modal');
      return !!m && m.classList.contains('show');
    }, 20000);
    check('「はじめから」で見た目選択が開く', true);
    click('#btn-appearance-start');

    /* ===== 漂着カットシーン → 島 ===== */
    console.log('\n[漂着 → 島]');
    // 2026/12/09 修正: openingCutscenePlaying は初期値も false のため、カットシーン開始が
    // 読み込み表示の遅延で遅れると「終了」待ちが開始前に成立してしまう。カットシーン終了時に
    // 同期で開くオープニング会話が始まったことまで含めて待つ。
    await waitFor('漂着カットシーンが終わる', `typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying === false && typeof islandPlayer !== 'undefined' && !!islandPlayer && typeof dialogueOpen !== 'undefined' && dialogueOpen`, 60000);
    check('漂着カットシーンを経て島に着く', true);
    await drainDialogues(30000); // オープニング会話
    check('島のオープニング会話が終わる', true);
    check('初期所持金はコイン0・ダイヤ0・証0',
      ev(`coins === 0 && diamonds === 0 && stageProofs === 0`),
      ev('`coins=${coins} diamonds=${diamonds} proofs=${stageProofs}`'));
    check('味方は主人公だけ(仲間0人)',
      ev(`getPlayerFighters().length === 1 && party.length === 0`),
      ev('`fighters=${getPlayerFighters().length} party=${party.length}`'));
    check('解放されているのはステージ1だけ',
      ev(`STAGES.find(s => s.no === 1).unlocked === true && STAGES.find(s => s.no === 2).unlocked === false`));

    /* ===== 島の基本操作: メニューとパーティ確認 ===== */
    console.log('\n[島: メニューとパーティ]');
    click('#btn-island-menu-toggle');
    await waitFor('島メニューが開く', () => document.getElementById('island-menu-dropdown-panel').classList.contains('open'), 10000);
    check('島メニューが開く', document.getElementById('island-menu-dropdown-panel').classList.contains('open'));
    click('#btn-open-party');
    await waitFor('パーティ画面が開く', () => document.getElementById('party-modal').style.display === 'flex', 10000);
    check('パーティ画面が開く', document.getElementById('party-modal').style.display === 'flex');
    click('#btn-party-close');
    await waitFor('パーティ画面が閉じる', () => document.getElementById('party-modal').style.display !== 'flex', 10000);
    check('パーティ画面が閉じる', document.getElementById('party-modal').style.display !== 'flex');

    /* ===== タケオの島チュートリアル(実習ツアー) ===== */
    console.log('\n[島チュートリアル: タケオ→つり場→港]');
    ev(`(() => { const p = TAKEO_POS; islandPlayer.position.set(p.x - 0.4, 0, p.z - 1.2); islandPlayer.rotation.y = Math.atan2(p.x - islandPlayer.position.x, p.z - islandPlayer.position.z); })()`);
    for (let attempt = 0; attempt < 5 && !ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`); attempt++) {
      await pressZ();
      await sleep(300);
    }
    await waitFor('タケオとの会話が始まる', `typeof dialogueOpen !== 'undefined' && dialogueOpen`, 15000);
    await drainDialogues(45000); // 初対面→島チュートリアルの説明
    check('タケオの説明が終わり、実習ツアーが始まる',
      ev(`storyFlags.metTakeo === true && storyFlags.seenTakeoIslandTutorial === true && window.isIslandTutorialReadyToDepart() === false`),
      dumpState());
    // ウェイポイント1: つり場
    ev(`islandPlayer.position.set(FISHING_POS.x, 0, FISHING_POS.z);`);
    await waitFor('つり場の説明が始まる', `typeof dialogueOpen !== 'undefined' && dialogueOpen`, 20000);
    await drainDialogues(30000);
    check('つり場の実習が終わる', true);
    // ウェイポイント2: 港(ツアー最終。到着後に「仲間を描こう」の誘いが入る)
    ev(`islandPlayer.position.set(PORT_POS.x, 0, PORT_POS.z);`);
    await waitFor('港の説明が始まる', `typeof dialogueOpen !== 'undefined' && dialogueOpen`, 20000);
    await drainDialogues(30000);
    await waitFor('お絵かきイベントが開くか、ツアーが完了する', () => {
      const m = document.getElementById('ally-draw-modal');
      return (m && m.classList.contains('show')) || ev(`window.isIslandTutorialReadyToDepart()`);
    }, 30000);

    /* ===== お絵かきイベント: 最初の仲間 ===== */
    console.log('\n[お絵かき: 最初の仲間]');
    const drawModal = document.getElementById('ally-draw-modal');
    if (drawModal && drawModal.classList.contains('show')) {
      const canvas = document.getElementById('ally-draw-canvas');
      // jsdomでは表示サイズが0になるため、実ブラウザ相当のキャンバスサイズにしておく
      canvas.width = 300;
      canvas.height = 200;
      const fire = (type, x, y) => canvas.dispatchEvent(new window.MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
      fire('pointerdown', 10, 10);
      for (let x = 20; x <= 320; x += 12) fire('pointermove', x, 10 + (x % 40));
      fire('pointerup', 320, 30);
      window.__e2eDrawnInk = true; // 描いた線がピクセルとして残っている状態にする
      const nameInput = document.getElementById('ally-draw-name-input');
      if (nameInput) nameInput.value = 'テストまる';
      click('#btn-ally-draw-done');
      await waitFor('誕生演出が終わり、加入後の会話が始まる', `typeof dialogueOpen !== 'undefined' && dialogueOpen`, 30000);
      await drainDialogues(30000);
      check('描いた仲間がパーティに入る',
        ev(`storyFlags.drawnFirstAlly === true && party.length === 1 && party[0].name === 'テストまる'`),
        'party=' + ev('JSON.stringify(party.map(f => f.name))'));
    } else {
      check('お絵かきイベントが開く', false, 'モーダルが開かなかった');
    }
    check('実習ツアーが完了し、出発できる状態になる', ev(`window.isIslandTutorialReadyToDepart() === true`), dumpState());

    /* ===== 港から出発 → ステージ1 ===== */
    console.log('\n[出発 → ステージ1]');
    const departToStage = async (stageNo) => {
      // 2026/12/08 変更: 未発見の島はステージ選択にも出ないため、先に発見済みにする
      // (このドライバは「船で発見済みのプレイヤー」として進める前提)
      ev(`if (window.markSailPortVisited) window.markSailPortVisited(${stageNo});`);
      // いったん港から離れて戻る(近接プロンプトの再表示条件を実プレイ同様に満たす)。
      // 固定600msだと負荷時に「離れた」判定のフレームが来ないまま戻ってしまい、
      // プロンプトが再表示されないことがある。フレームで離脱を確認し、
      // 確認が出なければ離脱→接近をやり直す。
      let confirmShown = false;
      for (let attempt = 0; attempt < 4 && !confirmShown; attempt++) {
        ev(`islandPlayer.position.set(TAKEO_POS.x, 0, TAKEO_POS.z);`);
        await waitFrames(5);
        ev(`islandPlayer.position.set(PORT_POS.x, 0, PORT_POS.z);`);
        // 2026/12/06 追加(船移動 Phase 1): ステージ1クリア後は港でムキムキマンの
        // 航行案内 (一度だけ) が先に出る。読み切ってから出発確認を待つ。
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
      const idx = ev(`STAGES.filter(s => s.unlocked).findIndex(s => s.no === ${stageNo})`);
      if (!items[idx]) throw new Error(`ステージ${stageNo}の項目が無い (項目数=${items.length})`);
      items[idx].click();
      await waitFor('ステージが選択される', `typeof selectedStage !== 'undefined' && selectedStage && selectedStage.no === ${stageNo}`, 10000);
      click('#btn-depart');
      // 2026/12/09 追加(会話選択肢の拡大): 初回出発時は見送り会話が先に流れるので、
      // 会話を送りながらステージに入るまで待つ
      {
        const t0 = Date.now();
        let entered = false;
        while (Date.now() - t0 < 60000) {
          if (ev(`typeof currentStageNo !== 'undefined' && currentStageNo === ${stageNo} && (typeof currentMapMode !== 'undefined' && currentMapMode === 'stage')`)) { entered = true; break; }
          if (await pumpBattleModals({ dismissConfirm: false })) continue;
          if (ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`)) { ev(`advanceDialogue();`); await sleep(120); continue; }
          await sleep(200);
        }
        if (!entered) throw new Error(`タイムアウト(ステージ${stageNo}に入る) 状態=${JSON.stringify(dumpState())}`);
      }
    };
    await departToStage(1);
    check('ステージ1の村に入る', ev(`vtActive === true`), dumpState());
    await drainDialogues(20000); // 村の導入会話

    /* ===== 村チュートリアル: どうぐや → 宝箱(魚の実習) ===== */
    console.log('\n[村チュートリアル]');
    const vtPress = async () => {
      // 村テストと同じ流儀: 探索ループが止まっていた直後の入力抑制(350ms)を
      // 抜けるまで updateVillageTown を回し続けてからキーを押す
      for (let i = 0; i < 24; i++) { ev(`updateVillageTown();`); await sleep(25); }
      // 環境負荷で update 間隔が120msを超えると抑制が再武装され、回し続けても
      // 抜けられない。押す直前に抑制を外す (ドア入場の確認が目的のため)。
      ev(`updateVillageTown(); vtSuppressUntil = 0; window.keys['z'] = true; updateVillageTown(); window.keys['z'] = false; updateVillageTown();`);
      // ドア遷移の暗転(vtBusy)が始まったら終わるまで状態を読み直して待つ。
      // 固定650msだと負荷時に遷移前の位置を読むことがある。
      {
        const t0 = Date.now();
        while (Date.now() - t0 < 10000) {
          if (ev(`typeof vtShopOpen !== 'undefined' && vtShopOpen`)) break;
          if (ev(`typeof vtBusy !== 'undefined' && vtBusy`)) {
            while (ev(`typeof vtBusy !== 'undefined' && vtBusy`) && Date.now() - t0 < 10000) await sleep(25);
            break;
          }
          if (Date.now() - t0 > 2000) break; // 暗転が始まらなかった(押し損ね)。呼び側の再試行に任せる
          await sleep(25);
        }
      }
    };
    const vtStand = (t, dz = 0) => ev(`player.position.set(${t.x}, 0, ${t.z + dz});`);
    // 状態ベースの村インタラクト(フレーク対策): 固定秒の sleep だけだと、
    // 遅れて開いた会話にZキーが食われて対象が発火しないことがある
    // (実際に「どうぐやが開かない→チュートリアル未完了→ゲートで詰む」が発生した)。
    // 「会話が開いていたら送る / 閉じていたら対象の前でキーを押し直す」を、
    // 目的の状態になるまで繰り返す。
    const vtInteractUntil = async (condExpr, getTarget, dz = 0, timeoutMs = 30000) => {
      const t0 = Date.now();
      for (;;) {
        if (ev(condExpr)) return true;
        if (Date.now() - t0 > timeoutMs) return ev(condExpr);
        if (ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`)) {
          ev(`advanceDialogue();`);
          await sleep(150);
          continue;
        }
        const t = getTarget();
        if (!t) { await sleep(200); continue; }
        vtStand(t, dz);
        await vtPress();
      }
    };
    // どうぐやに入る
    await vtInteractUntil(`player.position.x > 40`,
      () => ev(`vtTargets.find(t => t.label === 'どうぐやに はいる')`));
    check('どうぐやの中に入る', ev(`window.player.position.x > 40`), () => `x=${ev('player.position.x')}`);
    await vtInteractUntil(`typeof vtShopOpen !== 'undefined' && vtShopOpen === true`,
      () => ev(`vtTargets.find(t => t.label === 'どうぐを みる')`), 1.3);
    check('どうぐやを開くと初回サービスできずぐすり+3',
      ev(`vtShopOpen === true && consumables.potion >= 3 && openedChestIds.has('tutorial:village1:shop')`),
      () => `potion=${ev('consumables.potion')}`);
    ev(`vtCloseShop();`);
    // 外へ出る
    await vtInteractUntil(`player.position.x < 40`,
      () => ev(`vtTargets.find(t => t.label === 'そとへ でる' && t.x < 80)`));
    check('村の外へ戻る', ev(`window.player.position.x < 40`), () => `x=${ev('player.position.x')}`);
    // おばあさんの家(民家A)に入って宝箱を開ける。
    // 入口は店以外の家が複数あるので、入った先と宝箱の距離で民家Aを特定する
    const chestAPos = ev(`(() => { const c = chests.find(c => c.id === 'village-1-house-a'); return c ? { x: c.mesh.position.x, z: c.mesh.position.z } : null; })()`);
    if (!chestAPos) throw new Error('民家Aの宝箱が無い');
    const houseDoors = ev(`vtTargets.filter(t => t.label.includes('はいる') && !t.label.includes('どうぐや') && !t.label.includes('ぶきや'))`);
    let enteredHouseA = false;
    for (const hd of houseDoors) {
      // 1回押しで入れたことにせず、室内へ移るまで押し直す(押し損ね対策)
      await vtInteractUntil(`player.position.x > 40`, () => hd);
      const d = ev(`Math.hypot(player.position.x - ${chestAPos.x}, player.position.z - ${chestAPos.z})`);
      if (d < 25) { enteredHouseA = true; break; }
      await vtInteractUntil(`player.position.x < 40`,
        () => ev(`vtTargets.find(t => t.label === 'そとへ でる')`));
    }
    check('おばあさんの家(民家A)に入る', enteredHouseA, dumpState());
    ev(`openChest(chests.find(c => c.id === 'village-1-house-a'));`);
    await waitFor('宝箱が開く', `openedChestIds.has('village-1-house-a')`, 10000);
    check('宝箱を開ける', ev(`openedChestIds.has('village-1-house-a')`), dumpState());
    // 魚の実習は宝箱の会話が閉じてから状態機械で始まる。完了フラグが立つまで会話を捌き続ける
    {
      const deadline = Date.now() + 60000;
      while (!ev(`!!(window.storyFlags && window.storyFlags.tutorialFishPracticeDone)`) && Date.now() < deadline) {
        await drainDialogues(6000);
        await sleep(200);
      }
    }
    check('魚の実習で胃袋にタンパク質が入る',
      ev(`getNutritionBuffer().includes('protein') && storyFlags.tutorialFishPracticeDone === true`),
      () => ev(`JSON.stringify(getNutritionBuffer())`));
    // チュートリアル完了フラグが立つまで会話を捌きながら待つ
    // (villageGateBlocked() は未完了時にタケオの会話を始める副作用があるので、
    //  ポーリングでは直接フラグを見る。完了処理は毎フレームの vtTutorialTick が行う)
    {
      const deadline = Date.now() + 30000;
      while (!ev(`openedChestIds.has('tutorial:village1:done')`) && Date.now() < deadline) {
        await drainDialogues(4000);
        await sleep(200);
      }
    }
    check('村チュートリアルが完了し、ゲートが開く', ev(`villageGateBlocked() === false && openedChestIds.has('tutorial:village1:done')`));
    // 家を出る
    const exit2 = ev(`vtTargets.find(t => t.label === 'そとへ でる')`);
    if (exit2) {
      await vtInteractUntil(`player.position.x < 40`,
        () => ev(`vtTargets.find(t => t.label === 'そとへ でる')`));
    }

    /* ===== ゲート → 1階 ===== */
    console.log('\n[1階へ]');
    await drainDialogues(15000); // 残っている会話があるとゲート確認が出ないので先に捌く
    // 2026/12/08 変更: 階段ゲートの確認は踊り場(z-1.0)で出るため、踊り場へ立たせる
    ev(`player.position.set(bossGate.x, 0, bossGate.z - 1.0);`);
    await passGateUntil(`typeof stage1Floor !== 'undefined' && stage1Floor === 1 && enemies.length >= 5`, '1階に入る');
    check('1階に入り、敵が配置される', true, dumpState());
    await drainDialogues(30000); // 匂いの会話→弱点の説明
    // 2026/12/09 追加(迷宮再設計 Phase 1): スポンジの回廊の川・橋スイッチと空っぽ宝箱
    check('1階にチョコの川と橋スイッチがある',
      ev(`chocoRivers.length === 2 && switchButtons.some(b => b.groupId === 'stage1-f1-bridge')`), dumpState());
    // プリンの床: 南へ跳ねると壁の向こうの水たまり(6,4)へ着地する
    check('1階にプリンの床がある', ev(`puddingFloors.length >= 1`), dumpState());
    ev(`(() => { const pf = puddingFloors[0]; player.position.set(pf.x, 0, pf.z); })()`);
    ev(`window.triggerPuddingBounce(0, 1)`);
    // 跳んでいる最中に会話が開くと跳ねが止まるので、会話を捌きながら着地を待つ
    for (let i = 0; i < 200; i++) {
      if (ev(`(() => { const pf = puddingFloors[0]; return Math.abs(player.position.x - pf.x) < 1.5 && Math.abs(player.position.z - (pf.z + 2.8)) < 1.5 && player.position.y === 0; })()`)) break;
      await pumpBattleModals({ dismissConfirm: false });
      await sleep(150);
    }
    check('プリンの床で南の水たまりへ跳ねる',
      ev(`(() => { const pf = puddingFloors[0]; return Math.abs(player.position.x - pf.x) < 1.5 && Math.abs(player.position.z - (pf.z + 2.8)) < 1.5 && player.position.y === 0; })()`),
      () => ev(`JSON.stringify({ px: player.position.x, pz: player.position.z, py: player.position.y })`));
    await drainDialogues(10000);
    ev(`player.position.set(cellToWorldX(0), 0, cellToWorldZ(0))`);
    for (let attempt = 0; attempt < 3; attempt++) {
      if (ev(`enemies.some(e => e.isTutorialEnemy)`)) break;
      ev(`(() => { const s = stageSecrets.find(s => s.kind === 'emptyChest' && !s.resolved); if (s) player.position.set(s.x, 0, s.z + 1.0); })()`);
      await pressZ();
      await drainDialogues(20000); // 空っぽ宝箱の会話(3トーン選択肢)
    }
    check('空っぽ宝箱からチュートリアル敵が出る', ev(`enemies.some(e => e.isTutorialEnemy)`),
      () => ev(`JSON.stringify({ secrets: stageSecrets.map(s => s.kind + ':' + s.resolved), seen: !!(window.storyFlags && window.storyFlags.seenStage1EmptyChest), px: player.position.x, pz: player.position.z })`));

    /* ===== 戦闘1: チュートリアル戦 ===== */
    console.log('\n[戦闘1: チュートリアル戦]');
    const coinsBeforeBattle1 = ev(`coins`);
    ev(`(() => { const e = enemies.find(e => e.isTutorialEnemy) || enemies[0]; player.position.set(e.mesh.position.x, 0, e.mesh.position.z); })()`);
    await waitForBattleStart('チュートリアル戦が始まる', 30000);
    // 回帰チェック: ゲート確認が開いた直後のエンカウントでも、確認が戦闘に残らないこと
    check('戦闘開始時に確認ダイアログが残っていない', ev(`!window.confirmDialogOpen`), dumpState());
    await driveBattle(() => '#btn-normal-atk');
    check('最初の戦闘に勝つ(実習つき)',
      ev(`(typeof battleState === 'undefined' || !battleState) && storyFlags.seenTakeoBattlePractice === true`),
      dumpState());
    check('戦闘の報酬でコインが増える', ev(`coins > ${coinsBeforeBattle1}`), () => `coins=${coinsBeforeBattle1}->${ev('coins')}`);
    await drainDialogues(15000);

    /* ===== 戦闘2: 捕獲 ===== */
    console.log('\n[戦闘2: 捕獲]');
    // 捕獲判定の乱数だけを成功側に固定するラッパを入れる(この区間だけ)。
    // 直接の呼び出し元フレームが executeCapture の Math.random だけ 0 を返し、
    // それ以外(ダメージ・AI・演出・レアリティ抽選)は通常の種つき乱数に流す。
    // 呼び出し元で判定するのは、捕獲演出(お弁当箱シネマティック)中の乱数が
    // 非同期スタック経由で executeCapture を「祖先に」含んでしまうため
    // (単純な includes 判定だと演出の乱数まで固定されてしまう)。
    ev(`(() => {
      const base = Math.random;
      window.__e2eCapturePinBase = base;
      window.__e2eCapturePinCount = 0;
      Math.random = () => {
        const frames = ((new Error().stack) || '').split('\\n');
        // frames[0]=Error, frames[1]=このラッパ自身, frames[2]=直接の呼び出し元
        if (frames[2] && frames[2].includes('executeCapture')) {
          window.__e2eCapturePinCount++;
          return 0;
        }
        return base();
      };
    })()`);
    let capturedName = null;
    for (let attempt = 0; attempt < 4 && !capturedName; attempt++) {
      // 2026/12/09 修正: 前のattemptで全滅して島へ戻されていたら、ステージ1・1階へ
      // 入り直してから試行する(島のまま敵座標へ飛ばしても戦闘が始まらず、
      // 残りのattemptが全てタイムアウトするフレーク対策)。
      if (ev(`typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage'`)) {
        healAllForTest();
        await drainDialogues(10000);
        await departToStage(1);
        await drainDialogues(15000);
        ev(`player.position.set(bossGate.x, 0, bossGate.z - 1.0);`);
        await passGateUntil(`typeof stage1Floor !== 'undefined' && stage1Floor === 1 && enemies.length >= 5`, '1階に入り直す');
        await drainDialogues(15000);
      }
      const target = ev(`(() => {
        const alive = enemies.filter(e => e.alive);
        if (!alive.length) return null;
        // 他の敵から一番離れた敵を選ぶ(合流して複数戦闘になりにくい)
        let best = null, bestScore = -1;
        for (const e of alive) {
          let nearest = Infinity;
          for (const o of alive) { if (o !== e) nearest = Math.min(nearest, Math.hypot(e.mesh.position.x - o.mesh.position.x, e.mesh.position.z - o.mesh.position.z)); }
          if (nearest > bestScore) { bestScore = nearest; best = e; }
        }
        return { x: best.mesh.position.x, z: best.mesh.position.z, name: best.type.name };
      })()`);
      if (!target) break;
      const beforeCounts = ev(`(() => { const m = {}; [...party, ...box].forEach(f => { m[f.name] = (m[f.name] || 0) + 1; }); return m; })()`);
      const usesBefore = ev(`(typeof captureUsesLeft !== 'undefined') ? captureUsesLeft : null`);
      // 2026/12/09 修正: 前の戦闘の消耗を持ち越すと全滅して次の戦闘が始まらない
      // フレークになるため、attemptごとに全回復してからエンカウントする。
      healAllForTest();
      ev(`player.position.set(${target.x}, 0, ${target.z});`);
      try {
        // 2026/12/09 修正: 敵の徘徊・帰宅・逃走で接触が切れないよう、待ちの間は敵へ追随する
        await waitForBattleStart('捕獲用の戦闘が始まる', 30000, { pinToEnemy: true });
      } catch (e) {
        // 全滅・戦闘不発は回復して次のattemptで再試行する(最後のattemptだけ失敗にする)
        if (attempt >= 3) throw e;
        healAllForTest();
        await drainDialogues(8000);
        continue;
      }
      // 削り役のタケオ(ゲストNPC)の攻撃力を小さくし、一撃で捕獲の窓
      // (HP55%以下)を飛び越えて倒す事故を無くす。1階の敵は最大HP42以上で
      // 窓の下限は23HPあり、弱めたタケオの最大ダメージ(会心でも約12)は
      // それに届かない。元の攻撃力は控えておき、捕獲が済んだら戻す。
      ev(`if (typeof takeoFighter !== 'undefined' && takeoFighter) {
        window.__e2eTakeoOrigAtk = takeoFighter.atk;
        takeoFighter.atk = 2;
      }`);
      await driveBattle((snap) => {
        if (snap.pendingRecruits > 0) {
          // 捕獲済みなら、タケオの攻撃力を戻して残りの敵を片付ける
          ev(`if (typeof takeoFighter !== 'undefined' && takeoFighter && typeof window.__e2eTakeoOrigAtk === 'number') takeoFighter.atk = window.__e2eTakeoOrigAtk;`);
          return '#btn-defend'; // 捕獲済みなら終わるまで守る
        }
        if (!snap.activeIsTrainer) return '#btn-defend'; // 仲間は守って余計なダメージを入れない
        // 2026/12/09 修正: 味方が倒れていたら蘇生する(全滅→島帰還フレーク対策)。
        if (snap.allyDown && snap.revives > 0) return '#btn-item';
        // 2026/12/09 修正: 捕獲回数が尽きたら守り続けて全滅する前に通常攻撃で
        // 戦闘を終わらせ、次のattemptへ回す(守りっぱなしの全滅フレーク対策)。
        if (snap.captureUses === 0) return '#btn-normal-atk';
        if (snap.enemyHpPct !== null && snap.enemyHpPct <= 0.55) {
          // 弱ったら捕獲(タケオの追撃で倒れる前に毎ターン試す)
          return '#btn-capture';
        }
        // 2026/12/09 修正: 削り待ちのあいだにHPが危なくなったら回復薬を使う。
        if (snap.allyMinHpPct !== null && snap.allyMinHpPct < 0.4 && snap.potions > 0) return '#btn-item';
        // 主人公は攻撃しない: 主人公+タケオの2人分だと1ラウンドで窓(55%以下)を
        // 飛び越えて倒してしまうことがあるため、削りはタケオ1人に任せ、
        // 主人公の判断タイミングで確実に窓の中にいるようにする
        return '#btn-defend';
      });
      // 戦闘前後で増えた味方がいれば、それが捕獲した仲間
      capturedName = ev(`(() => { const m = ${JSON.stringify(beforeCounts)}; const all = [...party, ...box]; for (const f of all) { if (f.isTrainer) continue; if ((m[f.name] || 0) > 0) { m[f.name]--; continue; } return f.name; } return null; })()`);
      console.log(`  [捕獲 ${attempt + 1}回目] 対象=${target.name} 捕獲の残り回数 ${usesBefore}->${ev(`(typeof captureUsesLeft !== 'undefined') ? captureUsesLeft : null`)} 結果=${capturedName || 'なし'}`);
      if (!capturedName) await drainDialogues(10000);
    }
    check('敵を捕獲して仲間(またはボックス)に入る', !!capturedName,
      `captured=${capturedName} pin発動=${ev(`window.__e2eCapturePinCount || 0`)}回`);
    check('捕獲が図鑑側の記録にも残る',
      !!capturedName && ev(`typeof caughtMonsters !== 'undefined' ? caughtMonsters.has(${JSON.stringify(capturedName)}) : discoveredMonsters.has(${JSON.stringify(capturedName)})`));
    // 捕獲区間が終わったので乱数の固定を解除し、通常の種つき乱数に戻す
    ev(`if (window.__e2eCapturePinBase) { Math.random = window.__e2eCapturePinBase; window.__e2eCapturePinBase = null; }`);

    /* ===== 2階 → ボスの間 → ボス戦 ===== */
    console.log('\n[2階 → ボス戦]');
    ev(`player.position.set(bossGate.x, 0, bossGate.z - 1.0);`); // 階段の踊り場
    await passGateUntil(`typeof stage1Floor !== 'undefined' && stage1Floor === 2`, '2階に入る');
    await drainDialogues(20000);
    // 2026/12/09 追加(迷宮再設計 Phase 1): 2階の回復スポットと近道スイッチ
    check('2階に回復スポットと近道スイッチがある',
      ev(`healSpots.length >= 1 && switchButtons.some(b => b.groupId === 'stage1-f2-shortcut')`), dumpState());
    ev(`player.position.set(bossGate.x, 0, bossGate.z);`);
    await passGateUntil(`typeof currentMapMode !== 'undefined' && currentMapMode === 'bossArena' && enemies.some(e => e.isBoss)`, 'ボスの間に入る');
    check('ボスの間に入り、バースデーケーキ王がいる',
      ev(`enemies.find(e => e.isBoss).type.name === 'バースデーケーキ王'`),
      () => `boss=${ev(`enemies.find(e => e.isBoss)?.type?.name || '(なし)'`)}`);
    // 2026/12/08 修正(夜間監査): 捕獲戦の消耗でボス戦が確率的に全滅していたため、
    // ボス戦直前に全回復と薬の補充をして条件を整える(テスト側の条件整え)。
    ev(`(() => {
      if (typeof window.getPlayerFighters === 'function') window.getPlayerFighters().forEach(f => { f.hp = f.maxHp; if (typeof f.maxMp === 'number') f.mp = f.maxMp; });
      if (typeof consumables !== 'undefined') { consumables.potion = (consumables.potion || 0) + 10; consumables.revive = (consumables.revive || 0) + 3; }
    })()`);
    ev(`(() => { const b = enemies.find(e => e.isBoss); player.position.set(b.mesh.position.x, 0, b.mesh.position.z); })()`);
    await waitForBattleStart('ボス戦が始まる', 60000);
    // 倒れた味方がいれば蘇生、HPが減っていれば回復薬を実UIのアイテム経路で使う
    await driveBattle((snap) => {
      if (snap.allyDown && snap.revives > 0) return '#btn-item';
      if (snap.allyMinHpPct !== null && snap.allyMinHpPct <= 0.50 && snap.potions > 0) return '#btn-item';
      return '#btn-normal-atk';
    }, 420000);
    check('ボスを倒す(全滅ではない)',
      ev(`(typeof battleState === 'undefined' || !battleState) && !(document.getElementById('game-over-overlay')?.classList.contains('show')) && window.getPlayerFighters().some(f => f.hp > 0)`),
      dumpState());
    await drainDialogues(45000); // 勝利会話→クリア処理

    /* ===== クリア処理 → 金の宝箱 → 島へ帰還 ===== */
    console.log('\n[クリア処理 → 帰還]');
    await waitFor('クリア処理が走る', `STAGES.find(s => s.no === 2).unlocked === true`, 30000);
    check('ステージ2が解放される', true);
    check('初回クリアでダイヤ+1・証+1',
      ev(`diamonds === 1 && stageProofs === 1 && openedChestIds.has('stage-cleared:1')`),
      () => `diamonds=${ev('diamonds')} proofs=${ev('stageProofs')}`);
    // ボス報酬の宝箱を開ける(帰還タイマーが来る前に)
    // 2026/12/06 宝箱レア度: ボスの金の宝箱は初回クリア=証のみ、再戦=装備1品
    // (一宝箱には一景品)。この通しプレイは初回なので証が増え、装備は増えない。
    const goldChest = ev(`(() => { const c = chests.find(c => c.isGolden && !c.opened); return c ? { x: c.mesh.position.x, z: c.mesh.position.z } : null; })()`);
    if (goldChest) {
      const equipBeforeChest = ev(`playerEquipInventory.length`);
      const storyBeforeChest = ev(`storyItems.size`);
      ev(`player.position.set(${goldChest.x}, 0, ${goldChest.z + 0.8});`);
      // 押し損ね・会話に食われる場合に備え、宝箱が開くまで押し直す
      for (let attempt = 0; attempt < 5 && !ev(`chests.some(c => c.isGolden && c.opened)`); attempt++) {
        await pressZ();
        await drainDialogues(5000);
      }
      await waitFor('金の宝箱が開く', `chests.some(c => c.isGolden && c.opened)`, 15000);
      await drainDialogues(15000);
      check('ボスの金の宝箱は初回=証のみで装備は増えない(一宝箱には一景品)',
        ev(`storyItems.size === ${storyBeforeChest} + 1 && playerEquipInventory.length === ${equipBeforeChest} && chests.some(c => c.isGolden && c.opened)`),
        () => `equip=${equipBeforeChest}->${ev('playerEquipInventory.length')} story=${storyBeforeChest}->${ev('storyItems.size')}`);
    } else {
      check('金の宝箱が出ている', false, 'ボス報酬の宝箱が見つからない');
    }
    await waitFor('島へ戻る', () => isShown(document.getElementById('island-overlay')), 60000);
    check('ボス撃破後に島へ帰還する', true, dumpState());
    await drainDialogues(20000);

    /* ===== セーブ → 再読み込みの往復 ===== */
    console.log('\n[セーブ往復]');
    const snapshot = ev(`(() => ({
      coins, diamonds, stageProofs,
      stage2: STAGES.find(s => s.no === 2).unlocked,
      partyNames: party.map(f => f.name).join(','),
      boxNames: box.map(f => f.name).join(','),
      openedCount: openedChestIds.size,
    }))()`);
    ev(`saveGame(false);`);
    ev(`coins = 0; diamonds = 0; stageProofs = 0;`); // 読み込みで戻ることを確かめるため壊す
    const loaded = ev(`loadGame(false);`);
    check('セーブを読み直すと状態が往復で保たれる',
      loaded === true && ev(`coins`) === snapshot.coins && ev(`diamonds`) === snapshot.diamonds
        && ev(`stageProofs`) === snapshot.stageProofs
        && ev(`STAGES.find(s => s.no === 2).unlocked`) === snapshot.stage2
        && ev(`party.map(f => f.name).join(',')`) === snapshot.partyNames
        && ev(`box.map(f => f.name).join(',')`) === snapshot.boxNames
        && ev(`openedChestIds.size`) === snapshot.openedCount,
      JSON.stringify(snapshot));
    await drainDialogues(15000);

    /* ===== ステージ2へ出発できる ===== */
    console.log('\n[ステージ2へ出発]');
    try {
      await departToStage(2);
    } catch (e) {
      // 港プロンプトが出ない場合の診断(島側の内部状態)
      console.log('[診断:島]', ev(`JSON.stringify({
        stageSelectOpen: typeof stageSelectOpen !== 'undefined' ? stageSelectOpen : '(不明)',
        portPromptAnswered: typeof portPromptAnswered !== 'undefined' ? portPromptAnswered : '(不明)',
        confirmOpen: typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : '(不明)',
        dialogueOpen: typeof dialogueOpen !== 'undefined' ? dialogueOpen : '(不明)',
        fieldMenu: typeof isFieldMenuOpen === 'function' ? isFieldMenuOpen() : '(不明)',
        islandMenuOpen: typeof isIslandMenuOpen === 'function' ? isIslandMenuOpen() : '(不明)',
        openingCutscene: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : '(不明)',
        decorationMode: typeof decorationModeActive !== 'undefined' ? decorationModeActive : '(不明)',
        eatAnim: typeof islandPlayerEatAnimation !== 'undefined' ? !!islandPlayerEatAnimation : '(不明)',
        cookingAnim: typeof islandPlayerCookingAnimation !== 'undefined' ? !!islandPlayerCookingAnimation : '(不明)',
        fishingState: typeof fishingState !== 'undefined' ? fishingState : '(不明)',
        extraModals: (() => { const o = {}; ['todo-modal','fusion-reveal-modal','shop-quiz-modal','stage-select-screen','ex-stage-select-screen','shop-screen','diamond-shop-screen','fusion-shop-screen'].forEach(id => { const e = document.getElementById(id); if (e) o[id] = e.style.display; }); o['menu-dropdown-open'] = !!document.getElementById('island-menu-dropdown-panel')?.classList.contains('open'); o['audio-settings-show'] = !!document.getElementById('audio-settings-modal')?.classList.contains('show'); o['decorationPreview'] = typeof decorationPreviewActive !== 'undefined' ? decorationPreviewActive : '(不明)'; o['decorationPicker'] = typeof decorationPickerOpen !== 'undefined' ? decorationPickerOpen : '(不明)'; o['fishingStartConfirm'] = typeof fishingStartConfirmOpen !== 'undefined' ? fishingStartConfirmOpen : '(不明)'; return o; })(),
        metTakeo: typeof storyFlags !== 'undefined' ? !!storyFlags.metTakeo : '(不明)',
        playerPos: typeof islandPlayer !== 'undefined' ? [Math.round(islandPlayer.position.x * 10) / 10, Math.round(islandPlayer.position.z * 10) / 10] : '(不明)',
        portPos: typeof PORT_POS !== 'undefined' ? [PORT_POS.x, PORT_POS.z] : '(不明)',
      })`));
      throw e;
    }
    check('ステージ2へ出発できる', ev(`currentStageNo === 2`), dumpState());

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
