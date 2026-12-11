/*
  島の紹介タイマーの誤発火テスト (2026/12/09 夜間点検で確定した不具合の再発防止)
   ・店紹介(checkShopRevealEvents): 店が解放されたセーブで待機が始まった後、
     店が未解放の別セーブへ切り替えても紹介会話が出ず、既読フラグが汚染されないこと
   ・ログインボーナス7日目紹介(checkLoginBonusDay7Intro): 7日目受取済みセーブで
     待機が始まった後、未到達の別セーブへ切り替えても紹介が出ないこと
   ・どちらも通常の流れでは1回だけ出ること
  お祝いシーン(test_dex_celebration_timer.js)と同じ型の不具合。
  scripts.test に登録済み(CIで実行される)。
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
const strip = (code, name = 'x.ts') => transformSync(path.join(root, name), code).code;
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  return src.slice(s, src.indexOf('\n}\n', s) + 3);
}

// ---- 店紹介 ----
const islandSrc = read('js/island-stage.ts');
const shopStart = islandSrc.indexOf('const SHOP_REVEALS');
const shopEnd = islandSrc.indexOf('function checkShopRevealEvents');
const shopCode = strip([
  islandSrc.slice(shopStart, shopEnd),
  sliceFn(islandSrc, 'checkShopRevealEvents'),
  'globalThis.__api = { checkShopRevealEvents };',
].join('\n'), 'js/island-stage.ts');

function makeShopEnv() {
  const timers = new Map();
  let nextId = 1;
  const shown = [];
  const sandbox = {
    console,
    window: {},
    document: { getElementById: () => null },
    storyFlags: {},
    STAGES: [{ no: 1, unlocked: true }, { no: 3, unlocked: true }],
    islandOverlayOpen: false,
    openingCutscenePlaying: false,
    dialogueOpen: false,
    isIslandMenuOpen: () => false,
    isStageClearPresentationOpen: () => false,
    isItemShopUnlocked: () => false,
    isDiamondShopUnlocked: () => false,
    isFusionShopUnlocked: () => false,
    getShopRevealLines: (id) => [{ name: 'タケオ', text: id }],
    showDialogueOnce: (flagKey, lines, onComplete) => {
      if (sandbox.storyFlags[flagKey]) { if (onComplete) onComplete(); return; }
      shown.push(flagKey);
      sandbox.storyFlags[flagKey] = true;
      if (onComplete) onComplete();
    },
    setTimeout: (fn, ms) => { const id = nextId++; timers.set(id, { fn, ms }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
  };
  vm.createContext(sandbox);
  vm.runInContext(shopCode, sandbox);
  const advanceAll = () => {
    for (let i = 0; i < 50 && timers.size; i++) {
      const [id, t] = [...timers.entries()][0];
      timers.delete(id);
      t.fn();
    }
  };
  return { sandbox, api: sandbox.__api, shown, advanceAll, timers };
}

console.log('\n[店紹介: セーブ切替後に誤発火しない]');
{
  const { sandbox, api, shown, advanceAll } = makeShopEnv();
  // 店が解放されたセーブで島入場（紹介の待機が始まる）
  sandbox.isItemShopUnlocked = () => true;
  sandbox.islandOverlayOpen = false;
  api.checkShopRevealEvents();
  advanceAll(); // 島でないので待機終了（次回入場で再判定される）
  // 会話中で待機させた状態で、店が未解放の新規ゲームへ切替
  sandbox.islandOverlayOpen = true;
  sandbox.dialogueOpen = true;
  api.checkShopRevealEvents();
  sandbox.storyFlags = {};
  sandbox.isItemShopUnlocked = () => false;
  sandbox.dialogueOpen = false;
  api.checkShopRevealEvents(); // 島入場時の呼び出し（紹介する店が無い）
  advanceAll();
  check('未解放の店の紹介が表示されない', shown.length === 0, shown.join(','));
  check('既読フラグが汚染されない', sandbox.storyFlags.seenShopReveal_itemShop !== true);
}

console.log('\n[店紹介: 通常の流れでは1回だけ出る]');
{
  const { sandbox, api, shown, advanceAll } = makeShopEnv();
  sandbox.isItemShopUnlocked = () => true;
  sandbox.islandOverlayOpen = true;
  api.checkShopRevealEvents();
  advanceAll();
  check('紹介が表示される', shown.filter(f => f === 'seenShopReveal_itemShop').length === 1, shown.join(','));
  api.checkShopRevealEvents();
  advanceAll();
  check('二度は表示されない', shown.filter(f => f === 'seenShopReveal_itemShop').length === 1);
}

console.log('\n[店紹介: 待機中に進みすぎたセーブへ替わったら黙って既読になる]');
{
  const { sandbox, api, shown, advanceAll } = makeShopEnv();
  sandbox.isItemShopUnlocked = () => true;
  sandbox.islandOverlayOpen = true;
  sandbox.dialogueOpen = true;
  api.checkShopRevealEvents();
  // 店を前から知っているセーブ（到達ステージが先）へ切替
  sandbox.storyFlags = {};
  sandbox.STAGES = [{ no: 1, unlocked: true }, { no: 10, unlocked: true }];
  sandbox.dialogueOpen = false;
  advanceAll(); // 表示直前の再確認で選び直し、古い店は紹介しない
  check('古い店の紹介が表示されない', shown.length === 0, shown.join(','));
  check('黙って既読になる', sandbox.storyFlags.seenShopReveal_itemShop === true);
}

// ---- ログインボーナス7日目紹介 ----
const bonusSrc = read('js/login-bonus.ts');
const bonusCode = strip([
  'const LOGIN_BONUS_REWARDS = [1,2,3,4,5,6,7];',
  'let loginBonusClaimedDays = 0;',
  sliceFn(bonusSrc, 'showLoginBonusDay7Intro'),
  'let loginBonusDay7IntroWatchId = null;',
  sliceFn(bonusSrc, 'checkLoginBonusDay7Intro'),
  'globalThis.__api = { checkLoginBonusDay7Intro, setClaimedDays: (n) => { loginBonusClaimedDays = n; } };',
].join('\n'), 'js/login-bonus.ts');

function makeBonusEnv() {
  const timers = new Map();
  let nextId = 1;
  const shown = [];
  const shownLines = [];
  const toasts = [];
  const sandbox = {
    console,
    window: {},
    party: [],
    storyFlags: {},
    STORY: { loginBonusDay7Intro: [{ name: 'タケオ', text: '7日目' }] },
    islandOverlayOpen: false,
    dialogueOpen: false,
    isIslandMenuOpen: () => false,
    showToast: (m) => toasts.push(m),
    saveGame: () => {},
    showDialogueOnce: (flagKey, lines, onComplete) => {
      if (sandbox.storyFlags[flagKey]) { if (onComplete) onComplete(); return; }
      shown.push(flagKey);
      shownLines.push(lines);
      sandbox.storyFlags[flagKey] = true;
      if (onComplete) onComplete();
    },
    setTimeout: (fn, ms) => { const id = nextId++; timers.set(id, { fn, ms }); return id; },
    clearTimeout: (id) => { timers.delete(id); },
  };
  vm.createContext(sandbox);
  vm.runInContext(bonusCode, sandbox);
  const advanceAll = () => {
    for (let i = 0; i < 50 && timers.size; i++) {
      const [id, t] = [...timers.entries()][0];
      timers.delete(id);
      t.fn();
    }
  };
  return { sandbox, api: sandbox.__api, shown, shownLines, toasts, advanceAll, timers };
}

console.log('\n[7日目紹介: セーブ切替後に誤発火しない]');
{
  const { sandbox, api, shown, advanceAll } = makeBonusEnv();
  api.setClaimedDays(7);
  sandbox.islandOverlayOpen = true;
  sandbox.dialogueOpen = true;
  api.checkLoginBonusDay7Intro();
  // 新規ゲームへ切替（受取日数0・フラグなし）
  api.setClaimedDays(0);
  sandbox.storyFlags = {};
  sandbox.dialogueOpen = false;
  api.checkLoginBonusDay7Intro(); // 島入場時の呼び出し（条件を満たさない）
  advanceAll();
  check('7日目未到達のセーブで紹介が表示されない', shown.length === 0, shown.join(','));
  check('既読フラグが汚染されない', sandbox.storyFlags.seenLoginBonusDay7Intro !== true);
}

console.log('\n[7日目紹介: 表示直前の再確認でも止まる]');
{
  const { sandbox, api, shown, advanceAll } = makeBonusEnv();
  api.setClaimedDays(7);
  sandbox.islandOverlayOpen = true;
  sandbox.dialogueOpen = true;
  api.checkLoginBonusDay7Intro();
  api.setClaimedDays(0);
  sandbox.storyFlags = {};
  sandbox.dialogueOpen = false;
  advanceAll(); // check を呼ばなくても、表示直前の再確認で止まる
  check('紹介が表示されない', shown.length === 0, shown.join(','));
  check('既読フラグが汚染されない', sandbox.storyFlags.seenLoginBonusDay7Intro !== true);
}

console.log('\n[7日目紹介: 通常の流れでは1回だけ出る]');
{
  const { sandbox, api, shown, advanceAll } = makeBonusEnv();
  api.setClaimedDays(7);
  sandbox.islandOverlayOpen = true;
  api.checkLoginBonusDay7Intro();
  advanceAll();
  check('紹介が表示される', shown.filter(f => f === 'seenLoginBonusDay7Intro').length === 1, shown.join(','));
  api.checkLoginBonusDay7Intro();
  advanceAll();
  check('二度は表示されない', shown.filter(f => f === 'seenLoginBonusDay7Intro').length === 1);
}

console.log('\n[7日目紹介: タケオ不在時はシステム案内になる]');
{
  const { sandbox, api, shownLines, toasts, advanceAll } = makeBonusEnv();
  api.setClaimedDays(7);
  sandbox.islandOverlayOpen = true;
  sandbox.storyFlags.seenTakeoCurseAftermath = true;
  api.checkLoginBonusDay7Intro();
  advanceAll();
  check('タケオ不在時は会話を出さずシステム案内になる', shownLines.length === 0
    && toasts.some(m => m.includes('イベントステージ'))
    && sandbox.storyFlags.seenLoginBonusDay7Intro === true);
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
