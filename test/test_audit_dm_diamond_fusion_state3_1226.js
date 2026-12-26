// 周DM: ダイヤショップ・ジャンケン・ムキムキマン会話/クイズ・食材合成の状態遷移 3巡目 (2026/12/26)
// 数値(価格・景品・回数・合成料金)・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const shop = read('js/island-shop.ts');
const fusion = read('js/island-fusion.ts');
const save = read('js/save.ts');

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); failed++; }
}
function slice(src, from, to) {
  const a = src.indexOf(from); const b = src.indexOf(to, a + 1);
  return a >= 0 && b > a ? src.slice(a, b) : '';
}

// --- ジャンケン実物: ムキムキマン会話(紹介・会話内クイズ)中は勝負を成立させない ---
// 会話ボックスは画面下部だけを覆うため、会話中にジャンケンタブの手が押せた。
// 周CKで豆知識クイズは会話中ブロック済みだが、ジャンケン・購入・合成は素通りで、
// 会話送りの決定キーと確認ダイアログの決定が同じキーで二重に走り得た。
function jankenCtx(dialogueOpen) {
  const state = { saves: 0, renders: 0, toasts: [] };
  const ctx = {
    window: {},
    dialogueOpen,
    isDiamondShopOpen: () => true,
    getRemainingJankenAttempts: () => 3,
    JANKEN_HANDS: [
      { id: 'rock', label: 'グー', beats: 'scissors' },
      { id: 'scissors', label: 'チョキ', beats: 'paper' },
      { id: 'paper', label: 'パー', beats: 'rock' },
    ],
    JANKEN_WIN_COINS: 30,
    renderDiamondShopList: () => { state.renders++; },
    saveGame: () => { state.saves++; },
    showToast: (m) => { state.toasts.push(m); },
    updateCurrencyUI: () => {},
    Math: Object.assign(Object.create(Math), { random: () => 0.5 }), // 相手チョキ=勝ち
  };
  ctx.coins = 100; ctx.dailyJankenCount = 0; ctx.mukimukiJankenResultHtml = '';
  const loaded = loadActualFunction('js/island-shop.ts', 'playMukimukiJanken', ctx);
  return { fn: loaded.invoke, state, ctx: loaded.context };
}
{
  const j = jankenCtx(true);
  j.fn('rock');
  check('会話中はジャンケンを成立させない(回数・コイン・保存なし)',
    j.ctx.dailyJankenCount === 0 && j.ctx.coins === 100 && j.state.saves === 0,
    `count=${j.ctx.dailyJankenCount} coins=${j.ctx.coins} saves=${j.state.saves}`);
  const o = jankenCtx(false);
  o.fn('rock');
  check('会話が終わっていれば従来どおり勝ちで1回消費・コイン+30',
    o.ctx.dailyJankenCount === 1 && o.ctx.coins === 130 && o.state.saves === 1,
    `count=${o.ctx.dailyJankenCount} coins=${o.ctx.coins}`);
}

// --- ダイヤ購入確認実物: 会話中は確認を開かず、確認中に会話が始まっても買わない ---
function confirmCtx(dialogueOpen) {
  const state = { confirms: 0, bought: 0, toasts: [], onYes: null };
  const ctx = {
    dialogueOpen,
    openConfirmDialog: (opts) => { state.confirms++; state.onYes = opts.onYes; return true; },
    showToast: (m) => { state.toasts.push(m); },
  };
  const loaded = loadActualFunction('js/island-shop.ts', 'confirmDiamondPurchase', ctx);
  return { fn: loaded.invoke, state, ctx: loaded.context };
}
{
  const c = confirmCtx(true);
  c.fn('買いますか？', '買う', () => { c.state.bought++; });
  check('会話中はダイヤ購入確認を開かない', c.state.confirms === 0 && c.state.bought === 0,
    `confirms=${c.state.confirms}`);
  const o = confirmCtx(false);
  o.fn('買いますか？', '買う', () => { o.state.bought++; });
  check('会話が終わっていれば従来どおり購入確認を開く', o.state.confirms === 1);
  o.ctx.dialogueOpen = true; // 確認表示中に会話が割り込んだ場合
  o.state.onYes();
  check('確認中に会話が始まっていたら購入を成立させない', o.state.bought === 0,
    `bought=${o.state.bought}`);
}

// --- 合成実物: 会話中は合成確認を開かない ---
function fusionCtx(dialogueOpen) {
  const state = { confirms: 0, toasts: [] };
  const ctx = {
    dialogueOpen,
    fusionShopUiReady: true,
    fusionSelectedA: { name: 'A' },
    fusionSelectedB: { name: 'B' },
    FUSION_COST_COINS: 80,
    isFusionShopOpen: () => true,
    isFusionShopUnlocked: () => true,
    document: { getElementById: () => ({ textContent: '' }) },
    fusionShopDialogueEl: { textContent: '' },
    showToast: (m) => { state.toasts.push(m); },
    openConfirmDialog: () => { state.confirms++; return true; },
  };
  ctx.coins = 500;
  const loaded = loadActualFunction('js/island-fusion.ts', 'executeFusion', ctx);
  return { fn: loaded.invoke, state };
}
{
  const f = fusionCtx(true);
  f.fn();
  check('会話中は合成確認を開かない(素材・コイン消費なし)', f.state.confirms === 0,
    `confirms=${f.state.confirms}`);
  const o = fusionCtx(false);
  o.fn();
  check('会話が終わっていれば従来どおり合成確認を開く', o.state.confirms === 1);
}

// --- 合成候補実物: 加入したムキムキマンは材料に選べない ---
// タケオ・桜餅・お絵かき仲間と同じ理由(恒久加入フラグ mukimukiJoined が残るのに
// 本人だけ消え、再加入もできなくなる)。店主本人が材料になる矛盾も防ぐ。
{
  const mukimuki = { name: 'ムキムキマン', isMukimukiAlly: true };
  const normal = { name: 'おにぎり' };
  const ctx = { party: [mukimuki, normal], box: [{ name: 'タケオ', isTakeoAlly: true }] };
  const loaded = loadActualFunction('js/island-fusion.ts', 'getFusionCandidates', ctx);
  const candidates = loaded.invoke();
  check('加入したムキムキマンは合成候補に出ない(通常の仲間は従来どおり)',
    candidates.length === 1 && candidates[0] === normal,
    `candidates=${candidates.map((c) => c.name).join(',')}`);
  check('合成の説明文もムキムキマン除外と一致する',
    fusion.includes('タケオ・桜餅・ムキムキマン・お絵かきの仲間は 合成できないよ'));
  const runFusion = slice(fusion, 'const runFusion', 'if (typeof openConfirmDialog');
  check('合成確定時の再検証でもムキムキマンを弾く',
    runFusion.includes('!f.isMukimukiAlly'));
}

// --- 未解放ガード: 説明会話の終了処理や残留確認から未解放の店を開けない ---
// 合成屋の説明会話は終了処理で入店確認を出す。会話中にセーブ置き換えで
// 未解放の冒険へ替わると、畳み処理の後で確認が開き、未解放でも入店できた。
{
  const diamondConfirm = slice(shop, 'function showDiamondShopConfirm()', 'function hideDiamondShopConfirm()');
  const diamondOpen = slice(shop, 'function openDiamondShop()', 'function closeDiamondShop()');
  check('ダイヤショップ入店確認・入店は未解放では開かない',
    diamondConfirm.includes('isDiamondShopUnlocked') && diamondOpen.includes('isDiamondShopUnlocked'));
  const fusionConfirm = slice(fusion, 'function showFusionShopConfirm()', 'function hideFusionShopConfirm()');
  const fusionOpen = slice(fusion, 'function openFusionShop()', 'function closeFusionShop()');
  check('食材合成屋入店確認・入店は未解放では開かない',
    fusionConfirm.includes('isFusionShopUnlocked') && fusionOpen.includes('isFusionShopUnlocked'));
}

// --- 豆知識クイズ実物: 答えた時点で残り0なら数えず報酬も出さない(会話クイズと同系統) ---
function beanQuizCtx(remainingAtAnswer) {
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
  const btns = [0, 1].map((i) => ({
    dataset: { idx: String(i) }, listeners: {},
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
  }));
  els['shop-quiz-options']._btns = btns;
  const state = { saves: 0, remaining: 1 };
  const ctx = {
    document: { getElementById: (id) => els[id] || null },
    window: {},
    dialogueOpen: false,
    isDiamondShopOpen: () => true,
    getRemainingQuizAttempts: () => state.remaining,
    getRandomQuizQuestion: () => ({
      question: 'たんぱく質が多いのはどっち？', options: ['魚', 'ごはん'],
      correctAnswer: '魚', correctTitle: '魚はたんぱく質', correctContent: '',
    }),
    quizContentHtml: () => '',
    shopQuizContentHtml: () => '',
    escapeHtml: (s) => String(s),
    showToast: () => {},
    saveGame: () => { state.saves++; },
    updateCurrencyUI: () => {},
    Math: Object.assign(Object.create(Math), { random: () => 0 }), // コイン報酬側
  };
  ctx.dailyQuizCount = 2; ctx.coins = 100; ctx.baitCount = 0;
  const loaded = loadActualFunction('js/island-shop.ts', 'openShopQuiz', ctx);
  loaded.invoke();
  state.remaining = remainingAtAnswer; // 出題後に別の入口で使い切った状態
  return { btns, els, state, ctx: loaded.context };
}
{
  const q = beanQuizCtx(0);
  q.btns[0].listeners.click();
  check('残り0で豆知識クイズに答えても回数・報酬が増えない',
    q.ctx.dailyQuizCount === 2 && q.ctx.coins === 100 && q.ctx.baitCount === 0,
    `count=${q.ctx.dailyQuizCount} coins=${q.ctx.coins} bait=${q.ctx.baitCount}`);
  const o = beanQuizCtx(1);
  o.btns[0].listeners.click();
  check('残りがある正解は従来どおり1回消費・報酬・保存',
    o.ctx.dailyQuizCount === 3 && o.ctx.coins === 115 && o.state.saves === 1,
    `count=${o.ctx.dailyQuizCount} coins=${o.ctx.coins} saves=${o.state.saves}`);
}

// --- 静的確認: 共通入口にダイヤ・合成の畳みが含まれ、数値が不変 ---
check('共通入口 resetTransientStateForSaveReplacement にダイヤ・合成の畳みが含まれる',
  save.includes('resetDiamondShopForSaveRestore') && save.includes('resetFusionShopForSaveRestore'));
check('ジャンケン・クイズの回数と景品が不変(勝ち30・各3回/日)',
  shop.includes('const JANKEN_DAILY_LIMIT = 3;')
  && shop.includes('const JANKEN_WIN_COINS = 30;')
  && shop.includes('const QUIZ_DAILY_LIMIT = 3;'));
check('合成料金が不変', fusion.includes('FUSION_COST_COINS'));
check('栄養の余韻装備は判断待ちのまま無上限(変更なし)',
  !slice(shop, 'function buyNutritionEquip', 'function openDiamondShop').includes('shopPurchaseCapNote'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
