/*
  周BX: ログインボーナス・日替わり案内・お知らせ/プレゼント受取の境界 2巡目
   ・23:59に開いて翌日0:01に「あとで」で閉じても、翌日の自動表示が消えない
   ・会話待ちの間に日付をまたいだ曜日カードは古い文面を出さず、今日の分を判定し直す
   ・同じプレゼントへ再描画後の別ボタンから並行POSTしない
   ・お知らせ応答が画面を閉じた後に来ても既読にせず、未読バッジを保つ
   ・古い一覧描画の応答が新しい一覧を上書きしない(世代管理の配線確認)
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  const start = src.lastIndexOf('\n', s) + 1;
  let depth = 0, i = src.indexOf('{', s);
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) break; }
  }
  return src.slice(start, i + 1);
}

// ---------- ログインボーナス / お知らせキュー ----------
const bonusSrc = read('js/login-bonus.ts');
const makeEl = () => {
  const classes = new Set();
  return {
    style: { display: '' }, dataset: {}, textContent: '', innerHTML: '', disabled: false,
    classList: {
      add: (...n) => n.forEach(x => classes.add(x)),
      remove: (...n) => n.forEach(x => classes.delete(x)),
      contains: (n) => classes.has(n),
    },
    setAttribute() {}, removeAttribute() {}, addEventListener() {}, _classes: classes,
  };
};
const elements = new Map();
const timers = [];
let nowMs = Date.parse('2026-12-25T23:59:00+09:00');
class FakeDate extends Date {
  constructor(...a) { super(...(a.length ? a : [nowMs])); }
  static now() { return nowMs; }
}
const ctx = {
  console, Date: FakeDate,
  document: { getElementById(id) { if (!elements.has(id)) elements.set(id, makeEl()); return elements.get(id); } },
  window: {},
  setTimeout(fn, delay) { timers.push({ fn, delay }); return timers.length; },
  clearTimeout() {},
  diamonds: 0, coins: 0, consumables: { sweetScent: 0, potionMax: 0 },
  SFX: { coin() {}, victory() {}, menu() {} },
  updateCurrencyUI() {}, saveGame() {}, showDialogueOnce() {},
  STORY: { loginBonusDay7Intro: [] },
  storyFlags: { seenTakeoIslandTutorial: true },
  islandOverlayOpen: true, dialogueOpen: false, isIslandMenuOpen: () => false,
  setShopNpcPortrait() {}, buildTakeoNPC: () => ({}),
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(transformSync('login-bonus.ts', bonusSrc).code, ctx);
const get = (expr) => vm.runInContext(expr, ctx);

console.log('[ログインボーナス: 日付境界をまたいで閉じる]');
get(`loginBonusLastDate = '2026-12-24'; loginBonusDismissedDate = ''; loginBonusClaimedDays = 1;`);
get('checkLoginBonus()');
check('12/25 23:59に開く', elements.get('login-bonus-modal').style.display === 'flex');
nowMs = Date.parse('2026-12-26T00:01:00+09:00');
get('closeLoginBonus()');
check('「あとで」の記録は開いた日(12/25)', get('loginBonusDismissedDate') === '2026-12-25',
  String(get('loginBonusDismissedDate')));
get('checkLoginBonus()');
check('翌日(12/26)の自動表示が消えない', elements.get('login-bonus-modal').style.display === 'flex');
get('closeLoginBonus()');
check('同日に開いて閉じれば同日が記録される', get('loginBonusDismissedDate') === '2026-12-26');
get('checkLoginBonus()');
check('同じ日は再表示しない(従来どおり)', elements.get('login-bonus-modal').style.display !== 'flex');

console.log('[曜日カード: 会話待ちで日付をまたぐ]');
nowMs = Date.parse('2026-12-25T23:59:30+09:00');
ctx.dialogueOpen = true;
let weekdayRechecks = 0;
ctx.checkEventWeekdayNotice = () => { weekdayRechecks++; };
get(`globalThis.__marked = ''; queueDailyNoticeCardLine('きょうは前日の催し！', () => { globalThis.__marked = '2026-12-25'; });`);
nowMs = Date.parse('2026-12-26T00:02:00+09:00');
ctx.dialogueOpen = false;
const pumpTimer = timers.filter(t => t.delay === 500).pop();
if (pumpTimer) pumpTimer.fn();
check('古い文面のカードを出さない', !elements.get('daily-notice-modal')._classes.has('show'));
check('前日付の記録を付けない', get('globalThis.__marked') === '');
check('今日の分を判定し直す', weekdayRechecks === 1, String(weekdayRechecks));
// 同日なら従来どおり出る
get(`queueDailyNoticeCardLine('きょうは当日の催し！', () => { globalThis.__marked = '2026-12-26'; });`);
check('同日のカードは出る', elements.get('daily-notice-modal')._classes.has('show')
  && elements.get('daily-notice-body').innerHTML.includes('当日の催し'));
check('表示した瞬間に記録される', get('globalThis.__marked') === '2026-12-26');
get('closeDailyNoticeCard()');

console.log('[キュー: タイトル画面・セーブ切替の残留]');
nowMs = Date.parse('2026-12-27T10:00:00+09:00');
get(`loginBonusLastDate = '2026-12-26'; loginBonusDismissedDate = ''; loginBonusClaimedDays = 2;`);
ctx.titleScreenOpen = true;
get('checkLoginBonus()');
check('タイトル画面の上では開かない', elements.get('login-bonus-modal').style.display !== 'flex');
ctx.titleScreenOpen = false;
ctx.storyFlags = {}; // はじめから直後(チュートリアル未完了)へ替わった想定
const pumpTimer2 = timers.filter(t => t.delay === 500).pop();
if (pumpTimer2) pumpTimer2.fn();
check('チュートリアル未完了のセーブでは開かない', elements.get('login-bonus-modal').style.display !== 'flex');
ctx.storyFlags = { seenTakeoIslandTutorial: true };
get('checkLoginBonus()');
check('条件を満たすセーブでは次の到着判定で開く', elements.get('login-bonus-modal').style.display === 'flex');
get('closeLoginBonus()');
// 前のセーブの曜日文面が未解放セーブへ漏れない
ctx.getEventWeekdayNoticeText = () => null;
get(`globalThis.__marked = ''; queueDailyNoticeCardLine('きょうは海賊デー！ イベント「難破船」が開いてるよ', () => { globalThis.__marked = 'x'; });`);
check('未解放セーブでは前の文面を出さない', !elements.get('daily-notice-modal')._classes.has('show'));
check('未解放セーブへ記録も付けない', get('globalThis.__marked') === '');
ctx.getEventWeekdayNoticeText = () => 'きょうは日曜！ イベントが全部開いてるよ';
get(`queueDailyNoticeCardLine('古い文面', () => { globalThis.__marked = '2026-12-27'; });`);
check('現在のセーブの文面に差し替える', elements.get('daily-notice-body').innerHTML.includes('日曜')
  && !elements.get('daily-notice-body').innerHTML.includes('古い文面'));
get('closeDailyNoticeCard()');
delete ctx.getEventWeekdayNoticeText;

// ---------- プレゼント並行受取 / お知らせ既読 ----------
const hub = read('js/online-hub.ts');
async function main() {
  console.log('[プレゼント: 同じIDへの並行受取]');
  {
    let posts = 0;
    const releases = [];
    const code = transformSync('online-hub.ts', [
      'const onlinePresentClaimingIds = new Set();',
      "const ONLINE_PRESENT_PENDING_KEY = 'pending';",
      sliceFn(hub, 'onlineClaimPresent'),
      'globalThis.__api = { onlineClaimPresent };',
    ].join('\n')).code;
    const store = new Map();
    const sandbox = {
      console,
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      },
      window: {}, showToast() {},
      onlineApi: async () => {
        posts++;
        await new Promise(r => releases.push(r));
        return { status: 200, body: { payloadJson: JSON.stringify({ coins: 100 }) } };
      },
      onlinePresentAlreadyGranted: () => false,
      onlineGrantPresentDetailed: () => ({ granted: true, parts: ['コイン 100'] }),
      onlinePresentReceivedToast: () => '受け取りました',
      onlineProcessPendingPresentGrants() {}, onlineRerenderPresentsIfOpen() {},
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox);
    const btn = () => ({ disabled: false, textContent: '受け取る', setAttribute() {}, removeAttribute() {} });
    const p1 = sandbox.__api.onlineClaimPresent({ id: 'p1' }, btn());
    const p2 = sandbox.__api.onlineClaimPresent({ id: 'p1' }, btn()); // 再描画後の別ボタン想定
    await new Promise(r => setTimeout(r, 10));
    check('並行POSTは1件だけ', posts === 1, String(posts));
    releases.forEach(r => r());
    await Promise.allSettled([p1, p2]);
    // 通信が終われば再試行できる(恒久に止まらない)
    const p3 = sandbox.__api.onlineClaimPresent({ id: 'p1' }, btn());
    await new Promise(r => setTimeout(r, 10));
    check('完了後は再試行できる', posts === 2, String(posts));
    releases.forEach(r => r());
    await Promise.allSettled([p3]);
  }

  console.log('[お知らせ: 閉じた後に来た応答で既読にしない]');
  {
    const code = transformSync('online-hub.ts', [
      "const ONLINE_READ_KEY = 'read';",
      'let onlineAnnouncementsRenderGen = 0;',
      'const onlineFeatureEls = { announcements: { hidden: false } };',
      // onlineAnnouncementItems は引数の型注釈に波括弧があり切り出しにくいため同等の stub
      'function onlineAnnouncementItems(result) { const raw = result.body && Array.isArray(result.body.announcements) ? result.body.announcements : null; return raw ? raw.filter((i) => i && typeof i === "object") : null; }',
      sliceFn(hub, 'onlineFormatDate'),
      sliceFn(hub, 'onlineRenderAnnouncements'),
      'globalThis.__api = { onlineRenderAnnouncements, onlineFeatureEls };',
    ].join('\n')).code;
    const readStore = new Map();
    let badge = null;
    let resolveApi;
    const mkEl = () => ({
      children: [], className: '', textContent: '', isConnected: true,
      append(...c) { this.children.push(...c); }, setAttribute() {},
    });
    const sandbox = {
      console, window: {},
      document: { createElement: () => mkEl(), getElementById: () => null },
      onlineFeatureEl2: (t, c, txt) => { const e = mkEl(); e.className = c; e.textContent = txt || ''; return e; },
      onlineStateCard: () => mkEl(),
      onlineAnnouncementImageUrl: () => '',
      onlineLoadAnnouncementImage: async () => {},
      onlineApi: () => new Promise(r => { resolveApi = r; }),
      onlineLoadJsonSet: (k) => new Set(readStore.has(k) ? JSON.parse(readStore.get(k)) : []),
      onlineSaveJsonSet: (k, s) => readStore.set(k, JSON.stringify([...s])),
      onlineUpdateBadges: (v) => { badge = v; },
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox);
    const renderPromise = sandbox.__api.onlineRenderAnnouncements(mkEl());
    sandbox.__api.onlineFeatureEls.announcements.hidden = true; // 応答前に閉じた
    resolveApi({ status: 200, body: { announcements: [{ id: 'a1', title: '題', body: '本文' }] } });
    await renderPromise;
    check('見ていないお知らせを既読にしない', !readStore.has('read'), String(readStore.get('read')));
    check('未読バッジは残る', badge === true, String(badge));
  }

  console.log('[一覧描画の世代管理(配線)]');
  check('お知らせ描画は世代を確認する', hub.includes('renderGen !== onlineAnnouncementsRenderGen'));
  check('プレゼント描画は世代を確認する', hub.includes('renderGen !== onlinePresentsRenderGen'));
  check('プレゼント受取はID単位で通信中を記録する',
    hub.includes('onlinePresentClaimingIds.add(claimId)')
    && hub.includes('onlinePresentClaimingIds.delete(claimId)'));

  console.log(`\n結果: ${passed} 件合格 / ${failed} 件失敗`);
  if (failed > 0) process.exit(1);
}
main().catch((err) => { console.error(err); process.exit(1); });
