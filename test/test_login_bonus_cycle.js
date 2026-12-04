// ログインボーナス周期制 (2026/12/04 作り替え) のテスト
// 実行方法: node test/test_login_bonus_cycle.js
// login-bonus.ts を vm で読み込み、報酬表・周期の進行・セーブ項目を検証する。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const bonusSrc = fs.readFileSync(path.join(root, 'js', 'login-bonus.ts'), 'utf8');
const saveSrc = fs.readFileSync(path.join(root, 'js', 'save.ts'), 'utf8');
const dexSrc = fs.readFileSync(path.join(root, 'js', 'island-dex.ts'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const packageJson = fs.readFileSync(path.join(root, 'package.json'), 'utf8');

let passed = 0;
function check(name, condition) {
  if (!condition) throw new Error(`FAIL: ${name}`);
  passed++;
  console.log(`  [PASS] ${name}`);
}

// ---------- vm ハーネス (test_mukimukiman_login_bonus.js と同じ流儀) ----------
const makeElement = () => ({
  style: { display: '', setProperty() {}, removeProperty() {} },
  dataset: {},
  classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
  textContent: '',
  innerHTML: '',
  src: '',
  disabled: false,
  setAttribute() {},
  removeAttribute() {},
  addEventListener() {},
  querySelectorAll() { return []; },
});
const elements = new Map();
const timers = [];
const dialogueOnceCalls = [];
const sfxCalls = [];
const ctx = {
  console,
  document: {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, makeElement());
      return elements.get(id);
    },
  },
  window: { setTimeout(fn, delay) { timers.push({ fn, delay }); return timers.length; }, clearTimeout() {} },
  setTimeout(fn, delay) { timers.push({ fn, delay }); return timers.length; },
  clearTimeout() {},
  diamonds: 0,
  coins: 0,
  consumables: { sweetScent: 0, potionMax: 0 },
  SFX: { coin() { sfxCalls.push('coin'); }, victory() { sfxCalls.push('victory'); } },
  updateCurrencyUI() {},
  saveGame() {},
  showDialogueOnce(flag, lines) { dialogueOnceCalls.push({ flag, lines }); },
  STORY: { loginBonusDay7Intro: [{ name: 'タケオ', text: 'オアシスの話だよ' }] },
  storyFlags: { seenTakeoIslandTutorial: true },
  islandOverlayOpen: true,
  dialogueOpen: false,
  isIslandMenuOpen: () => false,
  setShopNpcPortrait() {},
  buildTakeoNPC() { return {}; },
};
ctx.window.window = ctx.window;
vm.createContext(ctx);
vm.runInContext(transformSync('login-bonus.ts', bonusSrc).code, ctx);

const get = (expr) => vm.runInContext(expr, ctx);
const set = (name, value) => vm.runInContext(`${name} = ${JSON.stringify(value)}`, ctx);
const modal = () => elements.get('login-bonus-modal');
const claimButton = () => elements.get('btn-login-bonus-claim');
const PAST = '2000-01-01';

// ---------- 1. 報酬表 ----------
const rewards = get('LOGIN_BONUS_REWARDS');
check('報酬表は7日分', rewards.length === 7);
check('ダイヤの合計は1周期10こ', rewards.filter(r => r.kind === 'diamonds').reduce((s, r) => s + r.amount, 0) === 10);
check('コインの合計は1周期450', rewards.filter(r => r.kind === 'coins').reduce((s, r) => s + r.amount, 0) === 450);
check('4日目は あまい香り(アイテム)で、無駄になるスタミナ枠は無い',
  rewards[3].kind === 'item' && rewards[3].itemKey === 'sweetScent'
  && rewards.every(r => r.kind !== 'stamina' && r.label !== 'スタミナ'));
check('7日目はダイヤ5+まんたんぐすりが目玉',
  rewards[6].kind === 'diamonds' && rewards[6].amount === 5 && rewards[6].bonusItemKey === 'potionMax');

// ---------- 2. 1周期を通して受け取る ----------
set('loginBonusClaimedDays', 0);
set('loginBonusCyclesCompleted', 0);
set('loginBonusLastDate', PAST);
get('openLoginBonus()');
check('モーダルが開く', modal().style.display === 'flex');
check('周期表示が「1周期目」', elements.get('login-bonus-cycle').textContent.includes('1周期目'));
for (let day = 1; day <= 7; day++) {
  set('loginBonusLastDate', PAST); // 翌日になったことにする
  get('claimLoginBonus()');
}
check('1周期で ダイヤ10・コイン450・あまい香り1・まんたんぐすり1 がもらえる',
  ctx.diamonds === 10 && ctx.coins === 450 && ctx.consumables.sweetScent === 1 && ctx.consumables.potionMax === 1);
check('7日目で周期完了が記録される', get('loginBonusClaimedDays') === 7 && get('loginBonusCyclesCompleted') === 1);
check('7日目は victory の音、通常日は coin の音',
  sfxCalls.filter(s => s === 'victory').length === 1 && sfxCalls.filter(s => s === 'coin').length === 6);
const introTimer = timers.find(t => t.delay === 1200);
check('7日目の受け取り後に閉じるタイマーがセットされる', !!introTimer);
introTimer.fn();
check('1周期目の達成時だけ紹介会話が流れる',
  dialogueOnceCalls.length === 1 && dialogueOnceCalls[0].flag === 'seenLoginBonusDay7Intro');
ctx.storyFlags.seenLoginBonusDay7Intro = true; // 実物では showDialogueOnce が流れた時点でフラグが立つ

// ---------- 3. 同じ日は二重に受け取れない / 開かない ----------
modal().style.display = 'none';
get('openLoginBonus()');
check('受け取り済みの日は自動表示で開かない', modal().style.display === 'none');
get('openLoginBonus(true)');
check('手動表示では見るだけモードで開ける', modal().style.display === 'flex' && claimButton().disabled === true);

// ---------- 4. 翌日になると次の周期が始まる ----------
set('loginBonusLastDate', PAST);
set('loginBonusDismissedDate', PAST);
get('checkLoginBonus()');
check('翌日の島表示で2周期目が始まる(claimedDaysが0に戻る)',
  modal().style.display === 'flex' && get('loginBonusClaimedDays') === 0);
check('周期表示が「2周期目」', elements.get('login-bonus-cycle').textContent.includes('2周期目'));
set('loginBonusLastDate', PAST);
get('claimLoginBonus()');
check('2周期目の1日目も受け取れる', ctx.diamonds === 11 && get('loginBonusClaimedDays') === 1);

// ---------- 5. 2周期目の7日目では紹介は流れない ----------
set('loginBonusClaimedDays', 6);
set('loginBonusLastDate', PAST);
timers.length = 0;
get('openLoginBonus()');
get('claimLoginBonus()');
check('2周期目の完了が記録される', get('loginBonusCyclesCompleted') === 2);
const t2 = timers.find(t => t.delay === 1200);
if (t2) t2.fn();
check('紹介会話は2周期目では流れない', dialogueOnceCalls.length === 1);

// ---------- 6. 紹介がまだの旧セーブでは、新周期より紹介が先 ----------
// (checkLoginBonusDay7Intro が claimedDays>=7 を条件に動くため、
//  ここで周期を進めてしまうと紹介の条件が消えてしまう)
set('loginBonusClaimedDays', 7);
set('loginBonusLastDate', PAST);
set('loginBonusDismissedDate', PAST);
ctx.storyFlags = { seenTakeoIslandTutorial: true };
modal().style.display = 'none';
get('checkLoginBonus()');
check('紹介がまだなら自動表示は待つ', modal().style.display === 'none');
ctx.storyFlags = { seenTakeoIslandTutorial: true, seenLoginBonusDay7Intro: true };
get('checkLoginBonus()');
check('紹介済みなら次の周期が始まる', modal().style.display === 'flex' && get('loginBonusClaimedDays') === 0);

// ---------- 7. セーブ・導線の静的チェック ----------
check('セーブに loginBonusCyclesCompleted の項目がある(型・保存・復元)',
  saveSrc.includes('loginBonusCyclesCompleted?: number')
  && saveSrc.includes('loginBonusCyclesCompleted: (typeof loginBonusCyclesCompleted')
  && saveSrc.includes('loginBonusCyclesCompleted = Math.max(0, Math.floor(numOr(data.loginBonusCyclesCompleted, 0)))'));
check('旧セーブ移行: claimedDays=7・周期記録なしは「1周期完了」になる',
  saveSrc.includes('loginBonusCyclesCompleted === 0') && saveSrc.includes('loginBonusCyclesCompleted = 1'));
check('島メニューにログインボーナスのボタンがある',
  html.includes('id="btn-open-login-bonus"') && html.includes('id="login-bonus-cycle"'));
check('島メニューの解放条件に登録されている',
  dexSrc.includes("buttonId: 'btn-open-login-bonus', sectionId: 'common'"));
check('npm test のチェーンに新しいテストが追加されている',
  packageJson.includes('node test/test_login_bonus_cycle.js'));

console.log(`\nログインボーナス周期制のテスト: all passed (${passed} checks)`);
