// 周AZ: ダイヤショップ・ジャンケン・ムキムキマン会話/クイズの中断 (2026/12/25)
// 価格・景品・回数等の数値は変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const shop = read('js/island-shop.ts');
const config = read('js/config.ts');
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

// --- 豆知識クイズ実物: 出題では消費せず、回答で1回だけ消費する ---
function quizCtx(shopOpen) {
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
  const optBtns = [0, 1].map((i) => ({
    dataset: { idx: String(i) }, listeners: {},
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
  }));
  els['shop-quiz-options']._btns = optBtns;
  const state = { saves: 0, renders: 0 };
  const ctx = {
    document: { getElementById: (id) => els[id] || null },
    window: {},
    isDiamondShopOpen: () => shopOpen,
    getRemainingQuizAttempts: () => 3,
    getRandomQuizQuestion: () => ({
      question: 'たんぱく質が多いのはどっち？', options: ['魚', 'ごはん'],
      correctAnswer: '魚', correctTitle: '魚はたんぱく質', correctContent: '',
    }),
    escapeHtml: (s) => String(s),
    shopQuizContentHtml: () => '',
    showToast: () => {},
    updateCurrencyUI: () => {},
    renderDiamondShopList: () => { state.renders++; },
    saveGame: () => { state.saves++; },
    SFX: { quizCorrect: () => {}, quizWrong: () => {} },
    Math: Object.assign(Object.create(Math), { random: () => 0 }), // 報酬はコイン側
  };
  ctx.dailyQuizCount = 0; ctx.coins = 0; ctx.baitCount = 0;
  const loaded = loadActualFunction('js/island-shop.ts', 'openShopQuiz', ctx);
  return { fn: loaded.invoke, els, optBtns, state, ctx: loaded.context };
}
{
  const q = quizCtx(true);
  q.fn();
  check('出題しただけでは回数を消費しない(中断で消えない)',
    q.ctx.dailyQuizCount === 0 && q.state.saves === 0 && q.els['shop-quiz-modal'].style.display === 'flex');
  q.fn(); // 出題中の再実行
  check('出題中に重ねて開いても問題が差し替わらない・消費しない',
    q.ctx.dailyQuizCount === 0 && q.state.saves === 0);
  q.optBtns[0].listeners.click(); // 正解
  check('答えた時点で1回消費し報酬と一緒に保存する',
    q.ctx.dailyQuizCount === 1 && q.ctx.coins === 15 && q.state.saves === 1);
  q.optBtns[0].listeners.click(); q.optBtns[1].listeners.click();
  check('回答の二重クリックで回数・報酬が増えない',
    q.ctx.dailyQuizCount === 1 && q.ctx.coins === 15 && q.state.saves === 1);
}
{
  const q = quizCtx(false);
  q.fn();
  check('閉店後の残留ボタンでは出題しない',
    q.els['shop-quiz-modal'].style.display === 'none' && q.ctx.dailyQuizCount === 0);
}

// --- ジャンケン実物: 閉店後は景品が出ず、開店中は勝ちでコイン30・1回消費 ---
function jankenCtx(shopOpen, random) {
  const state = { saves: 0 };
  const ctx = {
    window: {},
    isDiamondShopOpen: () => shopOpen,
    getRemainingJankenAttempts: () => 3,
    JANKEN_HANDS: [
      { id: 'rock', label: 'グー', beats: 'scissors' },
      { id: 'scissors', label: 'チョキ', beats: 'paper' },
      { id: 'paper', label: 'パー', beats: 'rock' },
    ],
    JANKEN_WIN_COINS: 30,
    mukimukiJankenResultHtml: '',
    updateCurrencyUI: () => {},
    renderDiamondShopList: () => {},
    saveGame: () => { state.saves++; },
    SFX: { quizCorrect: () => {} },
    Math: Object.assign(Object.create(Math), { random: () => random }),
  };
  ctx.dailyJankenCount = 0; ctx.coins = 0;
  const loaded = loadActualFunction('js/island-shop.ts', 'playMukimukiJanken', ctx);
  return { fn: loaded.invoke, state, ctx: loaded.context };
}
{
  const j = jankenCtx(false, 0.5); // 相手チョキ=勝ちになる乱数でも
  j.fn('rock');
  check('閉店後の残留ボタンではジャンケン景品が出ない',
    j.ctx.coins === 0 && j.ctx.dailyJankenCount === 0 && j.state.saves === 0);
  const w = jankenCtx(true, 0.5);
  w.fn('rock');
  check('開店中の勝ちはコイン+30・回数1・保存1回(数値不変)',
    w.ctx.coins === 30 && w.ctx.dailyJankenCount === 1 && w.state.saves === 1);
  const d = jankenCtx(true, 0); // 相手グー=あいこ
  d.fn('rock');
  check('あいこは回数を数えず景品も出ない',
    d.ctx.coins === 0 && d.ctx.dailyJankenCount === 0);
}

// --- 購入実物: 閉店後は買えず、開店中は従来どおり ---
function buyCtx(shopOpen) {
  const state = { saves: 0 };
  const consumables = { sweetScent: 0 };
  const ctx = {
    isDiamondShopOpen: () => shopOpen,
    shopPurchaseCapNote: () => '',
    DIAMOND_SWEET_SCENT_PRICE: 5,
    consumables,
    showToast: () => {},
    diamondShopDialogueEl: { textContent: '' },
    updateCurrencyUI: () => {},
    renderDiamondShopList: () => {},
    saveGame: () => { state.saves++; },
    SFX: { coin: () => {} },
  };
  ctx.diamonds = 10;
  const loaded = loadActualFunction('js/island-shop.ts', 'buySweetScent', ctx);
  return { fn: loaded.invoke, state, consumables, ctx: loaded.context };
}
{
  const b = buyCtx(false);
  b.fn();
  check('閉店後の残留ボタンではあまい香りを買えない',
    b.ctx.diamonds === 10 && b.consumables.sweetScent === 0 && b.state.saves === 0);
  const o = buyCtx(true);
  o.fn();
  check('開店中の購入はダイヤ5消費・1回ぶん・保存(価格不変)',
    o.ctx.diamonds === 5 && o.consumables.sweetScent === 1 && o.state.saves === 1);
}
check('ダイヤ商品6種すべて開店中ガード付き',
  (shop.match(/isDiamondShopOpen\(\)\) return; \/\/ 周AZ: 閉店後の残留ボタンでは買えない/g) || []).length === 6);

// --- 静的確認: 焦点・閉店・会話クイズ・数値・ボイス ---
const trap = slice(shop, '豆知識クイズ表示中はキーボード焦点', 'ムキムキマンの会話内クイズ');
check('クイズ表示中はTab/矢印がモーダル内を循環し決定キーは焦点の選択肢だけ',
  trap.includes("key === 'tab'") && trap.includes('btns.includes(focused)')
  && trap.includes('e.stopPropagation()'));
const closeShop = slice(shop, 'function closeDiamondShop', 'btnDiamondShopExit.addEventListener');
check('閉店時に購入確認と豆知識クイズの両方を閉じる',
  closeShop.includes("closeConfirmDialog('diamond-shop-buy')")
  && closeShop.includes("getElementById('shop-quiz-modal')")
  && closeShop.includes("shopQuizModal.style.display = 'none'"));
const chatQuiz = slice(shop, 'function getDiamondShopChatQuizLines', 'function maybeOfferDiamondShopChatQuiz');
const decline = chatQuiz.slice(chatQuiz.indexOf("label: 'また今度'"));
check('会話クイズを断ったら声かけ日を保存する(再読み込みで再提示しない)',
  decline.includes('onChoose') && decline.includes('saveGame(false)')
  && !decline.includes('dailyQuizCount'));
check('価格・倍率・戦数の数値が不変',
  config.includes('const DIAMOND_NUTRITION_EQUIP_PRICE = 20;')
  && config.includes('const DIAMOND_EXP_BOOST_PRICE       = 5;')
  && config.includes('const DIAMOND_SWEET_SCENT_PRICE    = 5;')
  && config.includes('const EXP_BOOST_MULT = 2;')
  && config.includes('const EXP_BOOST_BATTLES = 3;')
  && config.includes('const DIAMOND_EXP_BOOST_GOLD_PRICE = 8;')
  && config.includes('const EXP_BOOST_GOLD_BATTLES = 5;')
  && config.includes('const DIAMOND_CATCH_INSURANCE_GOLD_PRICE = 5;')
  && config.includes('const DIAMOND_CATCH_INSURANCE_PRICE  = 3;')
  && shop.includes('const JANKEN_DAILY_LIMIT = 3;')
  && shop.includes('const JANKEN_WIN_COINS = 30;')
  && shop.includes('const QUIZ_DAILY_LIMIT = 3;'));
const mukimukiVoice = [...voice.matchAll(/^\s+(mukimuki_\w+): (null|\[[^\]]*\]),/gm)];
check('ムキムキマン無音配線は52行すべてnull(録音未着)',
  mukimukiVoice.length === 52 && mukimukiVoice.every((m) => m[2] === 'null'),
  `count=${mukimukiVoice.length}`);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
