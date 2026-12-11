/*
  全図鑑達成お祝いシーンのタイマー誤発火テスト (2026/12/09 夜間点検で確定した不具合の再発防止)
   ・達成済み・未視聴セーブの復元で待機が始まった後、新規ゲームへ切り替えても
     お祝いが誤発火せず、既読フラグが汚染されないこと
   ・通常の流れではお祝いが1回だけ出て、保留フラグが消えること
   ・同型のメニュー解放チュートリアルでも、セーブ切替後に古い予約が発火しないこと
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

const dexSrc = read('js/island-dex.ts');
const tutStart = dexSrc.indexOf('const ISLAND_MENU_UNLOCK_TUTORIALS');
const tutEnd = dexSrc.indexOf('let islandMenuUnlockTutorialTimer');
const code = strip([
  dexSrc.slice(tutStart, tutEnd),
  'let islandMenuUnlockTutorialTimer = null;',
  sliceFn(dexSrc, 'checkIslandMenuUnlockTutorials'),
  'let dexCompleteCelebrationTimer = null;',
  sliceFn(dexSrc, 'checkDexCompleteCelebration'),
  'globalThis.__api = { checkIslandMenuUnlockTutorials, checkDexCompleteCelebration };',
].join('\n'), 'js/island-dex.ts');

function makeEnv() {
  const timers = new Map();
  let nextId = 1;
  const shown = [];
  const shownLines = [];
  const toasts = [];
  const sandbox = {
    console,
    window: { dialogueOpen: false },
    party: [],
    storyFlags: {},
    islandOverlayOpen: false,
    openingCutscenePlaying: false,
    openedChestIds: new Set(),
    STORY: { dexCompleteCelebration: [{ name: 'タケオ', text: 'おめでとう' }], dexCompleteCelebrationTakeoAway: [{ name: 'スイートポテト', text: 'おめでとう' }], islandMenuUnlockDex: [{ name: 'タケオ', text: '図鑑' }] },
    isIslandMenuOpen: () => false,
    getIslandGrowthStageCount: () => 0,
    updateIslandMenuUnlocks: () => {},
    showToast: (m) => toasts.push(m),
    saveGame: () => {},
    // story.ts の showDialogueOnce と同じ振る舞い（既読なら即 onComplete、未読なら表示して既読化）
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
  vm.runInContext(code, sandbox);
  const advanceAll = () => {
    for (let i = 0; i < 50 && timers.size; i++) {
      const [id, t] = [...timers.entries()][0];
      timers.delete(id);
      t.fn();
    }
  };
  return { sandbox, api: sandbox.__api, shown, shownLines, toasts, advanceAll, timers };
}

console.log('\n[お祝い: セーブ切替後に誤発火しない]');
{
  const { sandbox, api, shown, advanceAll } = makeEnv();
  // 達成済み・未視聴セーブを復元（タイトル画面で待機開始）
  sandbox.storyFlags = { dexCompleteCelebrationPending: true };
  sandbox.islandOverlayOpen = false;
  api.checkDexCompleteCelebration();
  advanceAll(); // 待機ループが回る（島でないので再予約）
  // 「はじめから」で新規ゲームへ切替（storyFlags が差し替わる）
  sandbox.storyFlags = {};
  api.checkDexCompleteCelebration(); // 島入場時の呼び出し
  sandbox.islandOverlayOpen = true;
  advanceAll();
  check('新規ゲームでお祝いが表示されない', !shown.includes('seenDexCompleteCelebration'), shown.join(','));
  check('既読フラグが汚染されない', sandbox.storyFlags.seenDexCompleteCelebration !== true);
}

console.log('\n[お祝い: 通常の流れでは1回だけ出る]');
{
  const { sandbox, api, shown, advanceAll } = makeEnv();
  sandbox.storyFlags = { dexCompleteCelebrationPending: true };
  sandbox.islandOverlayOpen = true;
  api.checkDexCompleteCelebration();
  advanceAll();
  check('お祝いが表示される', shown.filter(f => f === 'seenDexCompleteCelebration').length === 1, shown.join(','));
  check('保留フラグが消える', sandbox.storyFlags.dexCompleteCelebrationPending === false);
  api.checkDexCompleteCelebration();
  advanceAll();
  check('二度は表示されない', shown.filter(f => f === 'seenDexCompleteCelebration').length === 1);
}

console.log('\n[お祝い: 会話中は待って、終わってから出る]');
{
  const { sandbox, api, shown, advanceAll } = makeEnv();
  sandbox.storyFlags = { dexCompleteCelebrationPending: true };
  sandbox.islandOverlayOpen = true;
  sandbox.window.dialogueOpen = true;
  api.checkDexCompleteCelebration();
  advanceAll();
  check('会話中は表示されない', shown.length === 0, shown.join(','));
  sandbox.window.dialogueOpen = false;
  api.checkDexCompleteCelebration();
  advanceAll();
  check('会話が終われば表示される', shown.includes('seenDexCompleteCelebration'));
}

console.log('\n[メニュー解放チュートリアル: セーブ切替後に古い予約が発火しない]');
{
  const { sandbox, api, shown, advanceAll } = makeEnv();
  sandbox.storyFlags = {};
  sandbox.openedChestIds = new Set(['tutorial:village1:done']);
  sandbox.islandOverlayOpen = false;
  api.checkIslandMenuUnlockTutorials();
  advanceAll(); // 待機中
  // 新規ゲームへ切替（チュートリアル未完了・図鑑メニュー未解放）
  sandbox.storyFlags = {};
  sandbox.openedChestIds = new Set();
  sandbox.islandOverlayOpen = true;
  advanceAll();
  check('未解放メニューのチュートリアルが表示されない', !shown.includes('seenMenuUnlockDex'), shown.join(','));
  check('既読フラグが汚染されない', sandbox.storyFlags.seenMenuUnlockDex !== true);
}

console.log('\n[メニュー解放チュートリアル: 通常の流れでは出る]');
{
  const { sandbox, api, shown, advanceAll } = makeEnv();
  sandbox.storyFlags = {};
  sandbox.openedChestIds = new Set(['tutorial:village1:done']);
  sandbox.islandOverlayOpen = true;
  api.checkIslandMenuUnlockTutorials();
  advanceAll();
  check('チュートリアルが表示される', shown.includes('seenMenuUnlockDex'), shown.join(','));
}

console.log('\n[タケオ不在時の話者切り替え]');
{
  const { sandbox, api, shownLines, toasts, advanceAll } = makeEnv();
  sandbox.storyFlags = { seenTakeoCurseAftermath: true };
  sandbox.openedChestIds = new Set(['tutorial:village1:done']);
  sandbox.islandOverlayOpen = true;
  api.checkIslandMenuUnlockTutorials();
  advanceAll();
  check('メニュー解放案内はシステム案内になる', shownLines.length === 0
    && toasts.some(m => m.includes('ずかん'))
    && sandbox.storyFlags.seenMenuUnlockDex === true);
}
{
  const { sandbox, api, shownLines, advanceAll } = makeEnv();
  sandbox.storyFlags = { dexCompleteCelebrationPending: true, seenTakeoCurseAftermath: true };
  sandbox.islandOverlayOpen = true;
  api.checkDexCompleteCelebration();
  advanceAll();
  check('図鑑お祝いはタケオ不在用シーンになる', shownLines.length === 1
    && shownLines[0].every(l => l.name === 'スイートポテト'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
