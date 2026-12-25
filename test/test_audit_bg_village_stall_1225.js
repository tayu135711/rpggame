// 周BG: 村の店・屋台・イベント103屋台の購入/閉店/中断残留と終了後復帰 (2026/12/25)
// 島の店(周AI)・ダイヤショップ(周AZ)の「閉店後の残留ボタンで購入が成立する」
// 同系統が他の販売経路に残っていないか。価格・上限・解放条件・セーブ形式は不変。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const village = read('js/village-town.ts');
const stall = read('js/maze-stage14-16.ts');
const modal = read('js/modal-manager.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); failed++; }
}
function fnBody(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return '';
  let depth = 0, brace = src.indexOf('{', start);
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  return src.slice(start);
}

// --- 村の店 vtBuy 実物 ---
function vtCtx(open, ware, opts = {}) {
  const state = { saves: 0, renders: [], confirm: null, toasts: [] };
  const ctx = {
    window: {
      potionCreditRoom: opts.creditRoom || (() => 0),
      openConfirmDialog: (o) => { state.confirm = o; return true; },
      recordStageRunItem: () => {},
    },
    vtShopOpen: open,
    vtShopKind: opts.kind || 'item',
    vtStageNo: 1,
    vtShopTheme: {},
    vtWares: () => [ware],
    vtWareStock: opts.stock || (() => null),
    vtRenderShop: (m) => state.renders.push(m || ''),
    openedChestIds: new Set(opts.sold ? ['vshop:1:' + ware.key] : []),
    consumables: { potion: opts.potion || 0 },
    updateCurrencyUI: () => {},
    saveGame: () => { state.saves++; },
    showToast: (m) => state.toasts.push(m),
    SFX: { chest: () => {} },
  };
  ctx.coins = opts.coins ?? 1000;
  const loaded = loadActualFunction('js/village-town.ts', 'vtBuy', ctx);
  return { fn: loaded.invoke, state, ctx: loaded.context };
}
const potionWare = () => ({
  key: 'potion', name: 'きずぐすり', price: 15, once: false,
  give() { this.given = (this.given || 0) + 1; },
});
{
  const w = potionWare();
  const c = vtCtx(false, w);
  c.fn('potion');
  check('村: 閉店後の残留ボタンでは買えない(コイン・品物・保存なし)',
    c.ctx.coins === 1000 && !w.given && c.state.saves === 0, `coins=${c.ctx.coins} given=${w.given}`);
}
{
  const w = potionWare();
  const c = vtCtx(true, w);
  c.fn('potion');
  check('村: 開店中は従来どおり買える(15コイン・保存1回)',
    c.ctx.coins === 985 && w.given === 1 && c.state.saves === 1);
}
{
  // 高い一度だけの品: 確認を開いたまま閉店/場面遷移したら、確認の「買う」で成立しない
  const w = { key: 'best', name: 'とっておき：服', price: 350, once: true, give() { this.given = 1; } };
  const c = vtCtx(true, w, { kind: 'arms' });
  c.fn('best');
  check('村: 高い一度だけの品は確認を挟む', !!c.state.confirm && c.ctx.coins === 1000);
  c.ctx.vtShopOpen = false; // 閉店・場面遷移で店が閉じた
  c.state.confirm.onYes();
  check('村: 閉店後に残った確認の「買う」では成立しない',
    c.ctx.coins === 1000 && !w.given && c.state.saves === 0
    && !c.ctx.openedChestIds.has('vshop:1:best'));
  // 開いたままなら成立し、二度目は売り切れで成立しない
  const w2 = { key: 'best', name: 'とっておき：服', price: 350, once: true, give() { this.given = (this.given || 0) + 1; } };
  const c2 = vtCtx(true, w2, { kind: 'arms' });
  c2.fn('best'); c2.state.confirm.onYes(); c2.state.confirm.onYes();
  check('村: 確認の二重実行でも一度だけの品は1回だけ',
    c2.ctx.coins === 650 && w2.given === 1 && c2.state.saves === 1);
}
{
  const w = potionWare();
  const c = vtCtx(true, w, { stock: () => ({ current: 99, gain: 1 }) });
  c.fn('potion');
  check('村: 99こ所持では買えず上限理由を出す',
    c.ctx.coins === 1000 && !w.given && c.state.renders.some(m => m.includes('上限99こまで（あと0こ）')));
  const w5 = { key: 'potion5', name: 'きずぐすり ×5セット', price: 60, once: false, give() { this.given = 1; } };
  const c5 = vtCtx(true, w5, { stock: () => ({ current: 96, gain: 5 }) });
  c5.fn('potion5');
  check('村: 5こセットは96こでも上限で買えず残り3こと伝える',
    c5.ctx.coins === 1000 && !w5.given && c5.state.renders.some(m => m.includes('あと3こ')));
}
{
  // ツケ: 保持6こ・借金下限-1200の判定は potionCreditRoom(周AIで境界検証済み)。
  // ここでは村がその残り個数を実判定に使うことだけを見る。
  const w = potionWare();
  const c = vtCtx(true, w, { coins: 0, creditRoom: () => 1 });
  c.fn('potion');
  check('村: ツケ残りがあるときだけ借金で買える', c.ctx.coins === -15 && w.given === 1);
  const w2 = potionWare();
  const c2 = vtCtx(true, w2, { coins: 0, creditRoom: () => 0 });
  c2.fn('potion');
  check('村: ツケ上限では買えず理由を出す',
    c2.ctx.coins === 0 && !w2.given && c2.state.renders.some(m => m.includes('ツケの上限')));
  const w3 = { key: 'revive', name: 'ふっかつのくすり', price: 40, once: false, give() { this.given = 1; } };
  const c3 = vtCtx(true, w3, { coins: 0, creditRoom: () => 6 });
  c3.fn('revive');
  check('村: ツケはきずぐすり単品だけ(他商品は対象外)', c3.ctx.coins === 0 && !w3.given);
}
{
  const w = { key: 'best', name: 'とっておき：服', price: 350, once: true, locked: true, give() { this.given = 1; } };
  const c = vtCtx(true, w, { kind: 'arms' });
  c.fn('best');
  check('村: ロック中のとっておきは買えない・確認も開かない',
    c.ctx.coins === 1000 && !w.given && !c.state.confirm);
}

// --- 村の閉店・場面遷移の片付け実物 ---
{
  const els = { 'village-shop-modal': { style: { display: 'flex', opacity: '1' } } };
  const cancelled = [];
  const ctx = {
    document: { getElementById: (id) => els[id] || null },
    window: {
      closeConfirmDialog: (id) => cancelled.push(id),
      scheduleHeldTimeout: () => ({ cancel: () => {} }),
    },
    vtShopOpen: true, vtSuppressUntil: 0,
    performance: { now: () => 1000 },
  };
  const loaded = loadActualFunction('js/village-town.ts', 'vtCloseShop', ctx);
  loaded.invoke();
  check('村: 閉店で購入確認を取り消し、フェード中は入力を受けない',
    cancelled.includes('village-buy-confirm')
    && loaded.context.vtShopOpen === false
    && els['village-shop-modal'].style.pointerEvents === 'none'
    && els['village-shop-modal'].style.opacity === '0');
  check('村: 開店時は入力受付を戻す', fnBody(village, 'vtOpenShop').includes("pointerEvents = 'auto'"));
}
{
  const els = {
    'village-shop-modal': { style: { display: 'flex', opacity: '1' } },
    'village-fade': { style: { opacity: '1' } },
  };
  const cancelled = [];
  const ctx = {
    document: { getElementById: (id) => els[id] || null },
    window: { closeConfirmDialog: (id) => cancelled.push(id), vtPendingKeepers: [1] },
    vtRestoreAtmo: () => {}, vtResetMaterials: () => {}, vtHideHint: () => {},
    vtTutSig: 'x', vtActive: true, vtTargets: [1], vtBasketExits: [1],
    vtBusy: true, vtShopOpen: true,
  };
  const loaded = loadActualFunction('js/village-town.ts', 'resetVillageTown', ctx);
  loaded.invoke();
  check('村: 場面遷移(reset)でも購入確認を取り消し店を畳む',
    cancelled.includes('village-buy-confirm')
    && loaded.context.vtShopOpen === false && loaded.context.vtActive === false
    && els['village-shop-modal'].style.display === 'none'
    && els['village-shop-modal'].style.pointerEvents === 'none');
}
check('村: 店モーダルは共通オーバーレイ走査・焦点範囲に入る',
  modal.includes('#village-shop-modal')
  && fnBody(modal, 'closeAllVisibleOverlays').includes('vtCloseShop'));
check('村: vtCloseShop を共通掃除から呼べるよう公開する',
  village.includes('window.vtCloseShop = vtCloseShop'));

// --- 村の品揃え回帰(未解放先出し・星5) ---
{
  const wares = fnBody(village, 'vtWares');
  check('村: 上位薬は unlockStage 以下の村にだけ並ぶ',
    wares.includes('t.unlockStage <= vtStageNo'));
  check('村: ぶきやは星4止まり(星5を店に置かない)',
    wares.includes('vtStageNo >= 10 ? 4') && wares.includes('Math.min(stageCap'));
}

// --- 103屋台 buyMarketStallItem 実物 ---
function stallCtx(open, opts = {}) {
  const state = { saves: 0, renders: 0, toasts: [] };
  const items = [
    { id: 'potion', name: 'きずぐすり', basePrice: () => 15, grant() { this.given = (this.given || 0) + 1; return '買った'; } },
    { id: 'bait', name: 'えさ ×5', basePrice: () => 30, grant() { this.given = (this.given || 0) + 1; return '買った'; } },
  ];
  const ctx = {
    window: {
      showToast: (m) => state.toasts.push(m),
      potionCreditRoom: opts.creditRoom || (() => 0),
    },
    marketStallOpen: open,
    MARKET_STALL_ITEMS: items,
    marketStallPrice: (base) => (opts.discount ? Math.max(1, Math.ceil(base / 2)) : base),
    consumables: { potion: opts.potion || 0 },
    baitCount: opts.bait ?? 0,
    BAIT_REFILL_AMOUNT: 5,
    renderMarketStallModal: () => { state.renders++; },
    updateCurrencyUI: () => {},
    saveGame: () => { state.saves++; },
    SFX: { coin: () => {} },
  };
  ctx.coins = opts.coins ?? 1000;
  const loaded = loadActualFunction('js/maze-stage14-16.ts', 'buyMarketStallItem', ctx);
  return { fn: loaded.invoke, state, ctx: loaded.context, items };
}
{
  const c = stallCtx(false);
  c.fn('potion');
  check('屋台: 閉店後の残留ボタンでは買えない',
    c.ctx.coins === 1000 && !c.items[0].given && c.state.saves === 0);
  const o = stallCtx(true);
  o.fn('potion');
  check('屋台: 開店中は従来どおり買える', o.ctx.coins === 985 && o.items[0].given === 1 && o.state.saves === 1);
  const cap = stallCtx(true, { potion: 99 });
  cap.fn('potion');
  check('屋台: 99こ所持では買えない', cap.ctx.coins === 1000 && !cap.items[0].given);
  const bait = stallCtx(true, { bait: 95 });
  bait.fn('bait');
  check('屋台: えさ5こセットは95こでも上限99で買えない',
    bait.ctx.coins === 1000 && !bait.items[1].given);
  // 半額8コインのツケ下限: 購入後-1200ちょうどは可、超えたら不可
  const room = (ctx) => (cur, price) => Math.min(Math.max(0, 6 - cur),
    Math.max(0, Math.floor((ctx.coins - (-1200)) / Math.max(1, price))));
  const credit = stallCtx(true, { coins: -1192, discount: true });
  credit.ctx.window.potionCreditRoom = room(credit.ctx);
  credit.fn('potion');
  check('屋台: 半額ツケで購入後-1200ちょうどは買える',
    credit.ctx.coins === -1200 && credit.items[0].given === 1);
  const over = stallCtx(true, { coins: -1193, discount: true });
  over.ctx.window.potionCreditRoom = room(over.ctx);
  over.fn('potion');
  check('屋台: 半額ツケでも借金下限を超えたら買えない',
    over.ctx.coins === -1193 && !over.items[0].given);
}

// --- 103屋台 値引き交渉クイズ実物 ---
{
  const mk = (open) => {
    const state = { saves: 0, renders: 0 };
    const ctx = {
      window: {},
      marketStallOpen: open,
      marketStallDiscount: false, marketStallHaggleUsed: false, marketStallQuiz: null,
      getRandomQuizQuestion: () => ({
        question: '？', options: ['魚', 'ごはん'], correctAnswer: '魚',
        correctTitle: '魚', correctContent: '',
      }),
      renderMarketStallModal: () => { state.renders++; },
      saveGame: () => { state.saves++; },
      SFX: { levelUp: () => {}, captureFail: () => {} },
    };
    const start = loadActualFunction('js/maze-stage14-16.ts', 'startMarketStallHaggle', ctx);
    const answer = loadActualFunction('js/maze-stage14-16.ts', 'answerMarketStallQuiz', start.context);
    return { start: start.invoke, answer: answer.invoke, state, ctx: start.context, actx: answer.context };
  };
  const closed = mk(false);
  closed.start();
  check('屋台: 閉店後の残留ボタンでは値引き交渉を始めない(1フロア1回を消費しない)',
    closed.ctx.marketStallHaggleUsed === false && !closed.ctx.marketStallQuiz);
  const c = mk(true);
  c.start();
  check('屋台: 開店中の交渉開始で出題する', c.ctx.marketStallHaggleUsed === true && !!c.ctx.marketStallQuiz);
  // 抽出ローダーは関数ごとに文脈を分けるため、開始側の状態を回答側へ写す
  c.actx.marketStallQuiz = c.ctx.marketStallQuiz;
  c.actx.marketStallHaggleUsed = c.ctx.marketStallHaggleUsed;
  c.actx.marketStallOpen = false;
  c.answer({ textContent: '魚' });
  check('屋台: 閉店後に残った選択肢では値引きが成立しない',
    c.actx.marketStallDiscount === false && c.actx.marketStallQuiz.answered === false && c.state.saves === 0);
  c.actx.marketStallOpen = true;
  c.answer({ textContent: '魚' });
  c.answer({ textContent: '魚' });
  check('屋台: 開店中の正解で半額・二重回答で保存が増えない',
    c.actx.marketStallDiscount === true && c.state.saves === 1);
}

// --- 103屋台ラッシュ 残留実物 ---
{
  const mkRush = (open) => {
    const rush = {
      state: 'running', phase: 'choice', quiz: null, served: 0, correct: 0,
      sales: 0, combo: 0, bestCombo: 0, crowdBoost: false, haggleUsed: false,
      feedback: '', phaseTimer: 0,
      current: { label: '客', nutrient: 'protein', items: [{ name: 'さけにぎり' }] },
    };
    const ctx = {
      window: {},
      marketStallOpen: open,
      market103Rush: rush,
      market103ItemNutrient: () => 'protein',
      market103Sfx: () => {},
      renderMarket103Rush: () => {},
      refreshMarket103RushGuide: () => {},
      MARKET103_SALE_BASE: 80, MARKET103_COMBO_BONUS_PER: 8, MARKET103_COMBO_BONUS_CAP: 10,
      MARKET103_FEEDBACK_SEC: 0.85, MARKET103_FEEDBACK_SEC_BOOST: 0.5,
      NUTRIENT_NAMES: { protein: 'たんぱく質' },
    };
    const serve = loadActualFunction('js/maze-stage14-16.ts', 'serveMarket103Item', ctx);
    const quiz = loadActualFunction('js/maze-stage14-16.ts', 'answerMarket103RushQuiz', serve.context);
    return { serve: serve.invoke, quiz: quiz.invoke, rush, ctx: serve.context };
  };
  const closed = mkRush(false);
  closed.serve(0);
  check('ラッシュ: モーダルを閉じた後は品物を渡せない(時計停止中に売上だけ進まない)',
    closed.rush.served === 0 && closed.rush.sales === 0);
  const c = mkRush(true);
  c.serve(0); c.serve(0);
  check('ラッシュ: 開店中の正解で売上+80・二重押しで増えない',
    c.rush.served === 1 && c.rush.sales === 80 && c.rush.combo === 1);
  const q = mkRush(false);
  q.rush.quiz = { options: ['魚'], correctAnswer: '魚', correctTitle: '魚' };
  q.quiz(0);
  check('ラッシュ: 閉じた後は交渉クイズに答えられない',
    q.rush.haggleUsed === false && q.rush.served === 0 && !!q.rush.quiz);
}
{
  // 買い物中(state=done)に場面が片付いても屋台モーダルが次の場面に残らない
  const modalEl = { style: { display: 'flex', opacity: '1', pointerEvents: 'auto' } };
  const ctx = {
    document: { getElementById: () => modalEl },
    window: {},
    market103Rush: { state: 'done' },
    marketStallOpen: true,
    marketStallDiscount: true, marketStallHaggleUsed: true,
    marketStallQuiz: { answered: false },
    marketStallInteract: {}, marketStallVendor: {},
    freshMarket103Rush: () => ({ state: 'idle' }),
    market103SetDialogueOpen: () => {},
  };
  const loaded = loadActualFunction('js/maze-stage14-16.ts', 'clearMarket103Rush', ctx);
  loaded.invoke();
  check('屋台: 買い物中の場面片付けでもモーダル・割引・クイズが残らない',
    loaded.context.marketStallOpen === false
    && modalEl.style.display === 'none' && modalEl.style.pointerEvents === 'none'
    && loaded.context.marketStallDiscount === false
    && loaded.context.marketStallQuiz === null);
}
check('屋台: 会話終了後の開店は103の場面にいる間だけ',
  fnBody(stall, 'openMarketStallIntro').includes('currentStageNo')
  && fnBody(stall, 'openMarket103RushIntro').includes('currentStageNo'));

// --- 終了後復帰(向き・姿勢・ロック)の根拠 ---
check('村: 店主は待機更新に登録され完全静止しない・閉店で抑制を張る',
  village.includes('idleOnly: true') && fnBody(village, 'vtCloseShop').includes('vtSuppressUntil'));
check('屋台: 店主の待機上下動は環境時計基準で場面切替で参照を消す',
  stall.includes('updateMarketStallVendorIdle') && fnBody(stall, 'clearMarket103Rush').includes('marketStallVendor = null'));

check('package.json に周BGテストが登録されている',
  (pkg.scripts.test || '').includes('test_audit_bg_village_stall_1225.js')
  && pkg.scripts['test:audit-bg'] === 'node test/test_audit_bg_village_stall_1225.js');

console.log(`\n周BG 村の店・屋台残留: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
