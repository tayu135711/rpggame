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
  else { failed++; console.log(`  [FAIL] ${name}${detail !== undefined ? ' => ' + detail : ''}`); }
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
        party: (typeof party !== 'undefined') ? party.length : null,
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
    const clicked = ev(`(() => { const b = document.querySelector('#shrine-quiz-options button[data-idx="0"]'); if (b) { b.click(); return true; } return false; })()`);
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
  const t0 = Date.now();
  let nudged = false;
  while (Date.now() - t0 < timeoutMs) {
    if (ev(`typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`)) return;
    if (ev(`typeof battleState !== 'undefined' && !!battleState`)) {
      await driveBattle(() => '#btn-normal-atk', 120000);
      await drainDialogues(8000);
      continue;
    }
    await pumpBattleModals({ dismissConfirm: false });
    if (!nudged && Date.now() - t0 > 5000) {
      // 「いいえ」で答えた直後など promptAnswered が残っている場合は、離れて戻る
      nudged = true;
      ev(`player.position.set(bossGate.x - 9, 0, bossGate.z - 9);`);
      await sleep(700);
      ev(`player.position.set(bossGate.x, 0, bossGate.z);`);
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

/* ---------------- 通しプレイ本体 ---------------- */

/* ===== ステージ5の敵出現の実機相当確認 (2026/12/07) ===== */
(async () => {
  const watchdog = setTimeout(() => { console.log('[FAIL] 全体タイムアウト'); process.exit(1); }, 10 * 60 * 1000);
  try {
    check('全スクリプトが読み込みエラーなく起動する', loadErrors.length === 0, loadErrors.slice(0, 3).join(' / '));
    if (loadErrors.length) throw new Error('読み込みエラーがあるため中断');
    ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);
    click('#btn-title-new');
    await waitFor('見た目選択が開く', () => {
      const m = document.getElementById('appearance-modal');
      return !!m && m.classList.contains('show');
    }, 30000);
    click('#btn-appearance-start');
    await waitFor('島に着く', `typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying === false && typeof islandPlayer !== 'undefined' && !!islandPlayer`, 90000);
    await drainDialogues(30000);
    check('島に到達した', true);

    ev(`setupStage5Floor1();`);
    await sleep(500);
    const f1 = ev(`enemies.filter(e => e && e.type).map(e => e.type.name)`);
    const f1Kinds = [...new Set(f1)];
    console.log(`  1階: ${f1.length}体 / ${f1Kinds.length}種: ${f1.join(', ')}`);
    check('1階に3種以上の敵が出る', f1Kinds.length >= 3, f1Kinds.join(','));

    // 敵に接触したときの入口(triggerEncounter)で戦闘に入り、編成(増援込み)を確認する
    ev(`(() => { const t = enemies.find(e => e && e.type && e.mesh); if (t && window.player) window.player.position.set(t.mesh.position.x, 0, t.mesh.position.z); if (t) triggerEncounter(t); })()`);
    await waitFor('戦闘に入る', `typeof battleState !== 'undefined' && !!battleState`, 60000);
    const battleNames = ev(`battleState.enemies.map(e => e.type.name)`);
    console.log(`  戦闘編成: ${battleNames.join(', ')}`);
    check('戦闘編成が組まれる', battleNames.length >= 1, battleNames.join(','));
    ev(`if (typeof window.endBattle === 'function') window.endBattle();`);
    await sleep(800);

    ev(`setupStage5Floor2();`);
    await sleep(500);
    const f2 = ev(`enemies.filter(e => e && e.type).map(e => e.type.name)`);
    const f2Kinds = [...new Set(f2)];
    console.log(`  2階: ${f2.length}体 / ${f2Kinds.length}種: ${f2.join(', ')}`);
    check('2階に3種以上の敵が出る', f2Kinds.length >= 3, f2Kinds.join(','));

    const allKinds = [...new Set([...f1Kinds, ...f2Kinds])];
    check('1階+2階で4種以上が出る', allKinds.length >= 4, allKinds.join(','));
    check('目玉の水しぶきの分身が出る', allKinds.includes('水しぶきの分身'));
    const added = ['ぶどう妖精トリオ', 'カニマン', 'さけにぎり坊や', 'いくらの大群', 'いちごスライム'];
    check('追加種族のうち2種以上がフィールドに出る', added.filter(n => allKinds.includes(n)).length >= 2,
      added.filter(n => allKinds.includes(n)).join(','));

    console.log(`\n結果: ${passed} passed / ${failed} failed`);
    clearTimeout(watchdog);
    process.exit(failed === 0 ? 0 : 1);
  } catch (e) {
    console.log(`[FAIL] 例外: ${e && e.message} 状態=${dumpState()}`);
    console.log(`結果: ${passed} passed / ${failed + 1} failed`);
    process.exit(1);
  }
})();
