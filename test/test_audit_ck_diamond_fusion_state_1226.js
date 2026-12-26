// 周CK: ダイヤショップ・ジャンケン・ムキムキマン会話/クイズ・食材合成の状態遷移 2巡目 (2026/12/26)
// 数値(価格・景品・回数・合成料金)は変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const shop = read('js/island-shop.ts');
const fusion = read('js/island-fusion.ts');
const voice = read('js/voice.ts');

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); failed++; }
}
function slice(src, from, to) {
  const a = src.indexOf(from); const b = src.indexOf(to, a + 1);
  return a >= 0 && b > a ? src.slice(a, b) : '';
}

// --- 豆知識クイズ実物: ムキムキマン会話(会話内クイズ含む)中は重ねて開かない ---
// 会話ボックスは画面下部だけを覆うため、会話中にクイズタブ→「いどむ」が押せた。
// 残り1回の日に両方へ答えると1日3回を超えて4回目の報酬が出ていた。
function quizCtx(dialogueOpen) {
  const els = {};
  const mk = (id) => (els[id] = {
    id, style: {}, textContent: '', innerHTML: '', dataset: {},
    listeners: {}, onclick: null,
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    querySelectorAll() { return this._btns || []; },
  });
  ['shop-quiz-modal', 'shop-quiz-title', 'shop-quiz-question',
   'shop-quiz-options', 'shop-quiz-result', 'btn-shop-quiz-close'].forEach(mk);
  els['shop-quiz-modal'].style.display = 'none';
  els['shop-quiz-options']._btns = [];
  const state = { toasts: [] };
  const ctx = {
    document: { getElementById: (id) => els[id] || null },
    window: {},
    dialogueOpen,
    isDiamondShopOpen: () => true,
    getRemainingQuizAttempts: () => 1,
    getRandomQuizQuestion: () => ({
      question: 'たんぱく質が多いのはどっち？', options: ['魚', 'ごはん'],
      correctAnswer: '魚', correctTitle: '魚はたんぱく質', correctContent: '',
    }),
    escapeHtml: (s) => String(s),
    showToast: (m) => { state.toasts.push(m); },
  };
  const loaded = loadActualFunction('js/island-shop.ts', 'openShopQuiz', ctx);
  return { fn: loaded.invoke, els, state };
}
{
  const q = quizCtx(true);
  q.fn();
  check('会話中は豆知識クイズを重ねて開かない(回数上限の並行突破防止)',
    q.els['shop-quiz-modal'].style.display === 'none' && q.state.toasts.length === 1,
    `display=${q.els['shop-quiz-modal'].style.display} toasts=${q.state.toasts.length}`);
  const o = quizCtx(false);
  o.fn();
  check('会話が終わっていれば従来どおり出題できる',
    o.els['shop-quiz-modal'].style.display === 'flex');
}

// --- 会話内クイズ実物: 答えた時点で残り0なら数えず報酬も出さない(防御) ---
function chatQuizCtx(remaining) {
  const state = { saves: 0 };
  const ctx = {
    window: {},
    DIAMOND_CHAT_QUIZ_QUESTIONS: [
      { prompt: '魚に多くて、ごはんに少ない栄養はどっち？', correct: 'たんぱく質', wrong: '炭水化物', explain: '魚はたんぱく質が豊富。' },
    ],
    getRemainingQuizAttempts: () => remaining,
    saveGame: () => { state.saves++; },
    Math: Object.assign(Object.create(Math), { random: () => 0 }),
  };
  ctx.dailyQuizCount = 3 - remaining; ctx.baitCount = 0;
  const loaded = loadActualFunction('js/island-shop.ts', 'getDiamondShopChatQuizLines', ctx);
  const lines = loaded.invoke();
  const choice = lines.find((l) => Array.isArray(l.choice));
  const correctOpt = choice.choice.find((o) => o.correct);
  return { correctOpt, state, ctx: loaded.context };
}
{
  const c = chatQuizCtx(0);
  c.correctOpt.onChoose();
  check('残り0で会話クイズに答えても回数・えさが増えない',
    c.ctx.dailyQuizCount === 3 && c.ctx.baitCount === 0,
    `count=${c.ctx.dailyQuizCount} bait=${c.ctx.baitCount}`);
  const o = chatQuizCtx(1);
  o.correctOpt.onChoose();
  check('残りがある正解は従来どおり1回消費・えさ+1・保存',
    o.ctx.dailyQuizCount === 3 && o.ctx.baitCount === 1 && o.state.saves === 1);
}

// --- 食材合成実物: 閉店後の残留ボタンでは確認すら開かない(ダイヤ購入と同系統) ---
function fusionCtx(shopOpen) {
  const state = { confirms: 0 };
  const ctx = {
    fusionShopUiReady: true,
    fusionSelectedA: { name: 'A' },
    fusionSelectedB: { name: 'B' },
    FUSION_COST_COINS: 80,
    isFusionShopOpen: () => shopOpen,
    document: { getElementById: () => ({ textContent: '' }) },
    fusionShopDialogueEl: { textContent: '' },
    showToast: () => {},
    openConfirmDialog: () => { state.confirms++; return true; },
  };
  ctx.coins = 500;
  const loaded = loadActualFunction('js/island-fusion.ts', 'executeFusion', ctx);
  return { fn: loaded.invoke, state };
}
{
  const f = fusionCtx(false);
  f.fn();
  check('閉店後の残留ボタンでは合成確認を開かない', f.state.confirms === 0,
    `confirms=${f.state.confirms}`);
  const o = fusionCtx(true);
  o.fn();
  check('開店中は従来どおり合成確認を開く', o.state.confirms === 1);
}

// --- 静的確認 ---
const runFusion = slice(fusion, 'const runFusion', 'if (typeof openConfirmDialog');
const invalidAt = runFusion.indexOf('選択が変わったので');
check('合成の選択変更メッセージは再描画の後に新しい要素へ出す(消えない)',
  invalidAt > 0
  && runFusion.indexOf('renderFusionShopList();') >= 0
  && runFusion.indexOf('renderFusionShopList();') < invalidAt
  && runFusion.includes("getElementById('fusion-shop-result')"),
  runFusion.slice(Math.max(0, invalidAt - 200), invalidAt + 80));
check('合成演出モーダル表示中はキーボード焦点をモーダル内に閉じる',
  fusion.includes("getElementById('fusion-reveal-modal')")
  && /fusion-reveal-modal[\s\S]{0,2000}key === 'tab'/.test(fusion)
  && fusion.includes('btn-fusion-reveal-close'));
check('ジャンケン・クイズの回数と景品が不変(勝ち30・各3回/日・あいこ不算入)',
  shop.includes('const JANKEN_DAILY_LIMIT = 3;')
  && shop.includes('const JANKEN_WIN_COINS = 30;')
  && shop.includes('const QUIZ_DAILY_LIMIT = 3;')
  && (shop.match(/dailyJankenCount\+\+/g) || []).length === 2);
check('消耗品の99個上限判定は表示と購入で共用(栄養の余韻は判断待ちのまま無上限)',
  shop.includes('const SHOP_ITEM_CAP = 99;')
  && !slice(shop, 'function buyNutritionEquip', 'function openDiamondShop').includes('shopPurchaseCapNote'));
const mukimukiVoice = [...voice.matchAll(/^\s+(mukimuki_\w+): (null|\[[^\]]*\]),/gm)];
check('ムキムキマン無音配線は52行すべてnull(録音未着・現状確認のみ)',
  mukimukiVoice.length === 52 && mukimukiVoice.every((m) => m[2] === 'null'),
  `count=${mukimukiVoice.length}`);
check('シャッフルさん・いか商人は復活していない',
  !shop.includes('シャッフルさん') && !fusion.includes('シャッフルさん')
  && !shop.includes('いか商人') && !fusion.includes('いか商人'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
