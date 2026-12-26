/*
  周CT: 昼夜・日付境界・夜イベントの状態遷移 2巡目
  (セーブ置き換え境界の横展開。周BD/BX/CP/CRの続き)
  - ログインボーナス/曜日カードを開いたまま・待ち行列を持ったまま
    セーブ競合控え復元・ファイル読み込みで冒険が置き換わったら、
    置き換え前のモーダル・カード・行列で置き換え後の冒険の当日分を
    受け取ったり「あとで」記録を付けたりしないか。置き換え後の冒険の
    当日分はその冒険の記録で判定し直されるか
  - ダイヤショップ(豆知識クイズ・ジャンケン)を開いたまま置き換わったら
    畳まれ、置き換え前の出題・確認で置き換え後の回数・報酬が成立しないか
  - 夜の島の発見物(月明かりの魚影)など島の発見物の取得済み集合が
    置き換え前の冒険のまま残り、置き換え後の冒険で拾えなくならないか
  - 回数上限・報酬量・解放条件・セーブ形式は不変
  実行方法: node test/test_audit_ct_daynight_restore_1226.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const loginBonus = read('js/login-bonus.ts');
const islandShop = read('js/island-shop.ts');
const discovery = read('js/island-discovery.ts');
const save = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); }
}
const makeEl = () => {
  const classes = new Set();
  return {
    style: { display: '' }, textContent: '', innerHTML: '',
    classList: {
      add: (...n) => n.forEach(x => classes.add(x)),
      remove: (...n) => n.forEach(x => classes.delete(x)),
      contains: (n) => classes.has(n),
    },
    setAttribute(k, v) { this[k] = v; },
  };
};

console.log('\n[ログインボーナス/曜日カード: 置き換えで畳み、当日分を判定し直す]');
function loginCtx() {
  const elements = new Map();
  const state = { saves: 0, loginChecks: 0, weekdayChecks: 0, finaleCancelled: 0, clearedTimers: [] };
  const ctx = {
    window: { stopTakeoVoice() {}, checkEventWeekdayNotice() { state.weekdayChecks++; } },
    document: { getElementById(id) { if (!elements.has(id)) elements.set(id, makeEl()); return elements.get(id); } },
    clearTimeout(id) { state.clearedTimers.push(id); },
    loginBonusFinaleTimer: { cancel() { state.finaleCancelled++; } },
    loginBonusDay7IntroWatchId: 11,
    dailyNoticeWatchId: 12,
    dailyNoticeQueue: ['daily-card'],
    dailyNoticeActive: 'login-bonus',
    dailyNoticeCardLines: ['きょうは海賊デー！'],
    dailyNoticeCardMarks: [() => { state.marked = true; }],
    dailyNoticeCardQueuedDate: '2026-12-26',
    loginBonusOpen: true,
    loginBonusOpenedDate: '2026-12-26',
    // 置き換え後の冒険の記録(まだ「あとで」を押していない)
    loginBonusDismissedDate: '',
    saveGame() { state.saves++; },
    checkLoginBonus() { state.loginChecks++; },
    checkLoginBonusDay7Intro() { /* 周DX: 置き換え後の7日目紹介の判定し直し */ },
  };
  ctx.document.getElementById('login-bonus-modal').style.display = 'flex';
  const card = ctx.document.getElementById('daily-notice-modal');
  card.classList.add('show');
  const loaded = loadActualFunction('js/login-bonus.ts', 'resetDailyNoticeStateForSaveRestore', ctx);
  return { fn: loaded.invoke, state, ctx: loaded.context, elements };
}
try {
  const c = loginCtx();
  c.fn();
  check('置き換え前のログインボーナスは閉じ、開いた日の記録も残らない',
    c.ctx.loginBonusOpen === false && c.ctx.loginBonusOpenedDate === ''
    && c.elements.get('login-bonus-modal').style.display === 'none');
  check('置き換え前の曜日カード・待ち行列・記録付けは畳まれる',
    c.ctx.dailyNoticeQueue.length === 0 && c.ctx.dailyNoticeActive === null
    && c.ctx.dailyNoticeCardLines.length === 0 && c.ctx.dailyNoticeCardMarks.length === 0
    && c.ctx.dailyNoticeCardQueuedDate === '' && !c.state.marked
    && !c.elements.get('daily-notice-modal').classList.contains('show'));
  check('置き換え後の冒険の「あとで」記録を勝手に付けず、保存もしない',
    c.ctx.loginBonusDismissedDate === '' && c.state.saves === 0);
  check('7日目遅延クローズ・紹介待ち・行列待ちのタイマーは止まる',
    c.state.finaleCancelled === 1 && c.ctx.loginBonusFinaleTimer === null
    && c.ctx.loginBonusDay7IntroWatchId === null && c.ctx.dailyNoticeWatchId === null
    && c.state.clearedTimers.length === 2);
  check('置き換え後の冒険の当日分(ログイン/曜日)を判定し直す',
    c.state.loginChecks === 1 && c.state.weekdayChecks === 1);
} catch (e) {
  check('resetDailyNoticeStateForSaveRestore が存在する', false, String(e && e.message || e));
}
check('復元処理が日替わり案内の畳みを呼ぶ',
  save.includes('resetDailyNoticeStateForSaveRestore'));

console.log('\n[ダイヤショップ: クイズ/ジャンケンを開いたまま置き換えたら畳む]');
function diamondCtx(screenDisplay) {
  const elements = new Map();
  const state = { closedConfirms: [], shopClosed: 0 };
  const ctx = {
    window: {},
    document: { getElementById(id) { if (!elements.has(id)) elements.set(id, makeEl()); return elements.get(id); } },
    diamondShopUiReady: true,
    diamondShopScreenEl: { style: { display: screenDisplay } },
    mukimukiJankenResultHtml: 'あなたの勝ち！ コイン +30',
    closeConfirmDialog(id) { state.closedConfirms.push(id); },
    closeDiamondShop() {
      state.shopClosed++;
      ctx.diamondShopScreenEl.style.display = 'none';
      const quiz = ctx.document.getElementById('shop-quiz-modal');
      quiz.style.display = 'none';
    },
  };
  ctx.document.getElementById('shop-quiz-modal').style.display = 'flex';
  const loaded = loadActualFunction('js/island-shop.ts', 'resetDiamondShopForSaveRestore', ctx);
  return { fn: loaded.invoke, state, ctx: loaded.context, elements };
}
try {
  const c = diamondCtx('block');
  c.fn();
  check('開店中なら閉店経路で畳む(クイズモーダル・購入確認も閉じる)',
    c.state.shopClosed === 1 && c.ctx.diamondShopScreenEl.style.display === 'none'
    && c.elements.get('shop-quiz-modal').style.display === 'none');
  check('入店確認も取り消し、ジャンケン結果を持ち越さない',
    c.state.closedConfirms.includes('diamond-shop') && c.ctx.mukimukiJankenResultHtml === '');
  const c2 = diamondCtx('none');
  c2.fn();
  check('閉店後でも残ったクイズ・購入確認は畳む',
    c2.state.shopClosed === 0
    && c2.elements.get('shop-quiz-modal').style.display === 'none'
    && c2.state.closedConfirms.includes('diamond-shop-buy'));
} catch (e) {
  check('resetDiamondShopForSaveRestore が存在する', false, String(e && e.message || e));
}
check('復元処理がダイヤショップの畳みを呼ぶ',
  save.includes('resetDiamondShopForSaveRestore'));
check('回帰: クイズの答えはモーダル表示中だけ成立する(周CP)',
  islandShop.includes("if (modal.style.display !== 'flex') return;"));
check('回帰: ジャンケン・出題は開店中だけ成立する(周AZ)',
  (islandShop.match(/isDiamondShopOpen\(\)/g) || []).length >= 3);

console.log('\n[島の発見物: 取得済み集合を置き換え前の冒険から持ち越さない]');
try {
  const collected = new Set(['eveningMoonfish', 'shoreSalt']);
  let hintHidden = 0;
  const loaded = loadActualFunction('js/island-discovery.ts', 'resetIslandDiscoveryForSaveRestore', {
    window: {},
    islandDiscoveryCollected: collected,
    hideIslandDiscoveryHint() { hintHidden++; },
  });
  loaded.invoke();
  check('取得済み集合が空に戻り、案内も消える(判定は置き換え後の storyFlags が正)',
    collected.size === 0 && hintHidden === 1);
} catch (e) {
  check('resetIslandDiscoveryForSaveRestore が存在する', false, String(e && e.message || e));
}
check('復元処理が島の発見物の畳みを呼ぶ',
  save.includes('resetIslandDiscoveryForSaveRestore'));
check('回帰: 発見物の可否は storyFlags の記録でも判定する',
  discovery.includes('storyFlags[islandDiscoveryFlag(def)]'));
check('回帰: 夜の発見物は夜だけ出る(18時〜5時)',
  discovery.includes("time: 'evening'") && discovery.includes('hour >= 18 || hour < 5'));

console.log('\n[日付記録そのものは置き換え後の冒険のものを読む(回帰)]');
check('ログイン受取日・「あとで」日は読み込みで置き換わる',
  save.includes('loginBonusLastDate = saveDateOrEmpty(data.loginBonusLastDate)')
  && save.includes('loginBonusDismissedDate = saveDateOrEmpty(data.loginBonusDismissedDate)'));
check('クイズ/ジャンケンの回数・日付は読み込みで置き換わる',
  save.includes('dailyQuizDayKey = saveDateOrEmpty(data.dailyQuizDayKey)')
  && save.includes('dailyJankenDayKey = saveDateOrEmpty(data.dailyJankenDayKey)'));
check('回数上限・報酬は不変(クイズ3回・ジャンケン3回・勝ち30コイン)',
  islandShop.includes('const QUIZ_DAILY_LIMIT = 3;')
  && islandShop.includes('const JANKEN_DAILY_LIMIT = 3;')
  && islandShop.includes('const JANKEN_WIN_COINS = 30;'));
check('ログインボーナスは1日1回・時計を戻しても再取得できない(回帰)',
  loginBonus.includes('getLoginBonusDate() <= loginBonusLastDate'));
check('新規テストが package.json の test に登録されている',
  JSON.stringify(pkg).includes('test_audit_ct_daynight_restore_1226.js'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
