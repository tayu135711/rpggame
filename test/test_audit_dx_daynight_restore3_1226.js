/*
  周DX: 昼夜・日付境界・夜イベント・ログインボーナス・曜日カードの
  状態遷移 3巡目(セーブ置き換え境界+終了後復帰。周BD/BX/CT/DDの続き)
  - 置き換え畳み(resetDailyNoticeStateForSaveRestore)は7日目紹介の
    待ちタイマーを消すのに再判定しておらず、島に居たまま復元すると
    紹介条件の冒険では checkLoginBonus も紹介待ちで止まるため、
    ログインボーナスも紹介も次に島へ入り直すまで出なかった
  - 7日目紹介の待ち(tick)はタイトル画面を見ておらず、島メニューから
    タイトルへ戻っても islandOverlayOpen が立ったままのため、
    タイトル画面の上で紹介会話が発火し既読が消費され得た
    (周BXお知らせキュー・周DD店紹介と同じ系統)
  - 夜宝箱の夕方18〜5時・日付ID、報酬・周期・セーブ形式は不変
  実行方法: node test/test_audit_dx_daynight_restore3_1226.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const loginBonus = read('js/login-bonus.ts');
const save = read('js/save.ts');
const mazeGenerate = read('js/maze-generate.ts');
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

console.log('\n[置き換え畳み: 7日目紹介も置き換え後の冒険で判定し直す]');
function resetCtx() {
  const elements = new Map();
  const state = { loginChecks: 0, weekdayChecks: 0, introChecks: 0, saves: 0 };
  const ctx = {
    window: { stopTakeoVoice() {}, checkEventWeekdayNotice() { state.weekdayChecks++; } },
    document: { getElementById(id) { if (!elements.has(id)) elements.set(id, makeEl()); return elements.get(id); } },
    clearTimeout() {},
    loginBonusFinaleTimer: null,
    loginBonusDay7IntroWatchId: 11,
    dailyNoticeWatchId: 12,
    dailyNoticeQueue: ['login-bonus'],
    dailyNoticeActive: 'daily-card',
    dailyNoticeCardLines: ['きょうは海賊デー！'],
    dailyNoticeCardMarks: [() => {}],
    dailyNoticeCardQueuedDate: '2026-12-26',
    loginBonusOpen: true,
    loginBonusOpenedDate: '2026-12-26',
    saveGame() { state.saves++; },
    checkLoginBonus() { state.loginChecks++; },
    checkLoginBonusDay7Intro() { state.introChecks++; },
  };
  ctx.document.getElementById('login-bonus-modal').style.display = 'flex';
  ctx.document.getElementById('daily-notice-modal').classList.add('show');
  const loaded = loadActualFunction('js/login-bonus.ts', 'resetDailyNoticeStateForSaveRestore', ctx);
  return { fn: loaded.invoke, state, ctx: loaded.context, elements };
}
try {
  const c = resetCtx();
  c.fn();
  check('置き換え前のモーダル・カード・行列・待ちは畳まれる',
    c.ctx.loginBonusOpen === false && c.ctx.dailyNoticeQueue.length === 0
    && c.ctx.dailyNoticeActive === null && c.ctx.loginBonusDay7IntroWatchId === null
    && c.elements.get('login-bonus-modal').style.display === 'none'
    && !c.elements.get('daily-notice-modal').classList.contains('show'));
  check('置き換え後の当日分(ログボ・曜日)を判定し直す',
    c.state.loginChecks === 1 && c.state.weekdayChecks === 1);
  check('7日目紹介も判定し直す(消した待ちを張り直す)',
    c.state.introChecks === 1, `introChecks=${c.state.introChecks}`);
  check('畳み自体は保存しない(置き換え後の記録を書き換えない)', c.state.saves === 0);
} catch (e) { check('resetDailyNoticeStateForSaveRestore 実行', false, e.message); }

console.log('\n[7日目紹介の待ち: タイトル画面の上では発火しない]');
function introCtx(titleOpen) {
  const state = { shown: 0, timers: [] };
  let nextId = 1;
  const ctx = {
    window: {},
    setTimeout(fn, ms) { const id = nextId++; state.timers.push({ id, fn, ms }); return id; },
    clearTimeout() {},
    LOGIN_BONUS_REWARDS: { length: 7 },
    loginBonusClaimedDays: 7,
    loginBonusDay7IntroWatchId: null,
    loginBonusOpen: false,
    islandOverlayOpen: true, // タイトルへ戻っても立ったまま(周BXと同じ前提)
    titleScreenOpen: titleOpen,
    dialogueOpen: false,
    storyFlags: {},
    isIslandMenuOpen: () => false,
    showLoginBonusDay7Intro() { state.shown++; },
  };
  const loaded = loadActualFunction('js/login-bonus.ts', 'checkLoginBonusDay7Intro', ctx);
  return { fn: loaded.invoke, state, ctx: loaded.context };
}
try {
  const onTitle = introCtx(true);
  onTitle.fn();
  check('紹介条件では待ちが張られる', onTitle.state.timers.length === 1);
  onTitle.state.timers[0].fn();
  check('タイトル画面では紹介を出さない(既読を消費しない)',
    onTitle.state.shown === 0, `shown=${onTitle.state.shown}`);
  check('タイトルで止めた待ちは残らない(次回島帰還で判定し直す)',
    onTitle.ctx.loginBonusDay7IntroWatchId === null);

  const onIsland = introCtx(false);
  onIsland.fn();
  onIsland.state.timers[0].fn();
  check('島では従来どおり紹介が出る', onIsland.state.shown === 1);
} catch (e) { check('checkLoginBonusDay7Intro 実行', false, e.message); }

console.log('\n[横展開・不変条件]');
check('共通入口に日替わり案内の畳みが登録されている',
  save.includes('resetDailyNoticeStateForSaveRestore'));
check('夜宝箱は夕方スロット限定・日付入りID(同夜翌日分は再出現しない)',
  mazeGenerate.includes("getGameTimeSlot() !== 'evening'")
  && mazeGenerate.includes('night-chest-${stageNo}-${floorIdx}-${dayKey}'));
check('ログインボーナス報酬表・周期は不変(7日・7日目ダイヤ5+まんたんぐすり)',
  loginBonus.includes("amount: 5, bonusItemKey: 'potionMax'"));
check('package.json の test チェーンに登録されている',
  pkg.scripts.test.includes('test_audit_dx_daynight_restore3_1226.js'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
