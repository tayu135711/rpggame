// タイトル作り込み (2026/12/06) のテスト
// 実行方法: node test/test_title_screen.js
// スプラッシュ/タップしてスタート/読み込みステータス/お知らせの順次表示/
// ローディングのLOADING表示を検証する。お知らせキューは login-bonus.ts を
// vm で読み込んで実走させる。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const srcMain = fs.readFileSync(path.join(root, 'src', 'main.ts'), 'utf8');
const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8');
const islandStageSrc = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8');
const modalSrc = fs.readFileSync(path.join(root, 'js', 'modal-manager.ts'), 'utf8');
const bonusSrc = fs.readFileSync(path.join(root, 'js', 'login-bonus.ts'), 'utf8');
const weatherSrc = fs.readFileSync(path.join(root, 'js', 'weather-time.ts'), 'utf8');
const confirmSrc = fs.readFileSync(path.join(root, 'js', 'confirm-dialog.ts'), 'utf8');
const cloudSrc = fs.readFileSync(path.join(root, 'js', 'cloud-save.ts'), 'utf8');
const saveSrc = fs.readFileSync(path.join(root, 'js', 'save.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- 1. スプラッシュ ----------
console.log('[1] スプラッシュ');
check('ロゴが1字ずつ組み上がる要素がある',
  html.includes('<div id="boot-loading-logo" class="display"><span>く</span><span>う</span><span>た</span><span>び</span></div>'));
check('食べ物キャラが集まる要素がある',
  html.includes('boot-splash-foods') && html.includes('boot-food-rice') && html.includes('boot-food-cake'));
check('読み込みステータスの表示先がある',
  html.includes('id="boot-loading-status"') && html.includes('ゲームに必要なデータを確認しています'));
check('スキップ案内がある', html.includes('id="boot-splash-skip-hint"'));
check('ロゴ文字のアニメーションがある', css.includes('@keyframes boot-logo-letter'));
check('キャラの跳ねるアニメーションがある', css.includes('@keyframes boot-food-hop'));
check('スキップで演出を早送りできる', css.includes('.boot-splash-skip') && srcMain.includes("classList.add('boot-splash-skip')"));
check('演出は読み込みと並行し、残りだけ待つ', srcMain.includes('SPLASH_DURATION_MS') && srcMain.includes('splashRemaining'));
check('スプラッシュは豆知識が読み切れる長さ(2600ms)', srcMain.includes('const SPLASH_DURATION_MS = 2600;'));
check('起動画面に豆知識カードと島の景色がある', html.includes('id="boot-loading-tip-card"') && html.includes('class="loading-ground"'));
check('豆知識カードは読み込み途中で中身が入る', srcMain.includes('fillBootTip') && srcMain.includes('getLoadingTip'));
check('ステータスは実進捗の％を表示する', srcMain.includes('ゲームに必要なデータを確認しています ${percent}%'));

// ---------- 2. タイトル画面 ----------
console.log('[2] タイトル画面');
check('タップしてスタートがある', html.includes('id="title-tap-start"') && html.includes('タップしてスタート'));
check('タップでメニューを開く配線がある',
  mainSrc.includes('function openTitleMenu()') && mainSrc.includes("classList.add('title-menu-open')"));
check('メニューが開く前はボタンが操作できない',
  css.includes('#title-screen:not(.title-menu-open) #title-menu') && css.includes('opacity: 0; pointer-events: none')
  && mainSrc.includes('b.tabIndex = -1'));
check('キーボードでもメニューを開ける', mainSrc.includes("e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowUp'"));
check('既存の入口(つづきから/はじめから/設定)が残っている',
  html.includes('id="btn-title-continue"') && html.includes('id="btn-title-new"') && html.includes('id="btn-title-settings"'));
// 2026/12/08 E: 右上入口(⚙設定/📢お知らせ/ポスター/プレゼント)と左下メニューの整理
check('右上入口が縦に連なる',
  html.includes('id="title-icon-rail"')
  && html.indexOf('id="btn-title-settings"') < html.indexOf('id="btn-title-announce"')
  && html.indexOf('id="btn-title-announce"') < html.indexOf('id="btn-title-feedback"')
  && html.indexOf('id="btn-title-feedback"') < html.indexOf('id="btn-title-presents"'));
check('右上入口に小さい文字ラベルとバッジがある',
  html.includes('title-icon-label') && html.includes('id="title-announce-badge"') && html.includes('id="title-present-badge"'));
check('ご意見箱入口はポスター(SVG)、プレゼント入口は箱(SVG)',
  html.includes('<svg viewBox="0 0 24 24"') && (html.match(/<svg viewBox="0 0 24 24"/g) || []).length >= 2);
check('左下メニューは「つづきから」と「はじめから」だけ',
  !html.includes('title-online-row')
  && html.indexOf('id="btn-title-settings"') < html.indexOf('id="title-menu"'));
check('右上入口はメニュー表示前から押せる層にある',
  css.includes('#title-icon-rail') && !css.includes('#title-screen:not(.title-menu-open) #title-icon-rail'));
check('セーブなしは「つづきから」を非表示にする出し分けがある',
  mainSrc.includes('function refreshTitleSaveButtons()') && mainSrc.includes('btnTitleContinue.hidden = !hasSave')
  && css.includes('#title-screen .title-btn[hidden] { display: none; }'));
check('セーブありは「はじめから」を副(小さく)にする',
  mainSrc.includes("classList.toggle('title-btn-sub', hasSave)") && css.includes('.title-btn.title-btn-sub'));
check('矢印キー操作が非表示ボタンに止まらない',
  mainSrc.includes('!b.disabled && !b.hidden'));
check('はじめから確認に消える進行と「やめる」初期フォーカスがある',
  mainSrc.includes('describeCurrentSaveProgress') && mainSrc.includes("initialFocus: 'no'")
  && mainSrc.includes('keyboardFollowsFocus: true'));
check('確認ダイアログの決定キーがフォーカス側に従う方式がある',
  confirmSrc.includes('keyboardFollowsFocus') && confirmSrc.includes('confirmDialogKeyboardFollowsFocus'));
check('はじめから後にクラウド旧セーブが復活しない守りがある',
  cloudSrc.includes('cloudSuppressAdoptAfterDelete') && cloudSrc.includes('onLocalSaveDeleted')
  && saveSrc.includes('onLocalSaveDeleted'));
check('読み込みステータスの表示先と更新がある',
  html.includes('id="title-load-status"') && mainSrc.includes('function updateTitleLoadStatus()')
  && mainSrc.includes('ゲームのデータを読み込んでいます ${progress.percent}%'));
check('読み込み完了で「準備ができました！」を出す', mainSrc.includes('準備ができました！'));
check('進捗の公開APIがある', srcMain.includes('getGameScriptLoadProgress'));
check('バージョン表記とコピーライト表記がある',
  html.includes('title-bottom-bar') && html.includes('ver. 1.0') && html.includes('© 2026 kuutabi'));
check('キービジュアルは島全景の引き画(半径連動+パン)',
  islandStageSrc.includes('getCurrentIslandRadius') && islandStageSrc.includes('panX') && islandStageSrc.includes('camZ'));
check('タイトル全体を暗くする幕(黒いモヤ)が残っていない',
  !css.includes('rgba(5, 19, 29, .82)') && !css.includes('rgba(4, 15, 23, .72)')
  && !css.includes('rgba(4,16,26,.55)') && !css.includes('rgba(5,20,32,.62)')
  && css.includes('rgba(5, 19, 29, .34)'));
check('タイトルでは夜でも島が昼の明るさで見える',
  weatherSrc.includes('function isTitlePreviewActive()')
  && /const hour = titlePreview \? 12 : getGameJstHour(Float)?\(\)/.test(weatherSrc)
  && weatherSrc.includes("const weather = titlePreview ? 'sunny' : getTodayWeather()"));
check('お知らせカードの幕は他モーダルより薄い',
  css.includes('#daily-notice-modal { display: none; background: rgba(5,13,19,.40);'));

// ---------- 3. ローディング画面 ----------
console.log('[3] ローディング画面');
check('LOADING表示がある', html.includes('id="scene-transition-loading"') && html.includes('LOADING'));
check('LOADINGのドットが点滅する', css.includes('@keyframes loading-dot-blink'));
check('起動待ち(start)は実進捗を出す',
  modalSrc.includes('startTransitionProgressLoop') && modalSrc.includes('ゲームのデータを読み込んでいます ${shownPct}%'));
check('料理の遷移でも豆知識を出す(文脈別選択)',
  modalSrc.includes('getLoadingTipForContext') && modalSrc.includes("cooking: { title: '料理のじゅんび中'"));
check('進捗表示先がある', html.includes('id="scene-transition-progress"'));

// ---------- 4. お知らせキュー (実走) ----------
console.log('[4] お知らせの順次表示');
check('今日のお知らせカードがある',
  html.includes('id="daily-notice-modal"') && html.includes('今日のお知らせ')
  && html.includes('id="btn-daily-notice-close"') && html.includes('id="btn-daily-notice-ok"'));
check('キューの配線がある',
  bonusSrc.includes('function enqueueDailyNotice(') && bonusSrc.includes('function pumpDailyNoticeQueue()')
  && bonusSrc.includes('function queueDailyNoticeCardLine(') && bonusSrc.includes("finishDailyNotice('login-bonus')"));
check('checkLoginBonus はキューへ積む', bonusSrc.includes("enqueueDailyNotice('login-bonus')"));

const makeElement = () => {
  const classes = new Set();
  return {
    style: { display: '', setProperty() {}, removeProperty() {} },
    dataset: {},
    classList: {
      add(...names) { names.forEach(n => classes.add(n)); },
      remove(...names) { names.forEach(n => classes.delete(n)); },
      toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
    textContent: '',
    innerHTML: '',
    src: '',
    disabled: false,
    setAttribute() {},
    removeAttribute() {},
    addEventListener() {},
    querySelectorAll() { return []; },
    _classes: classes,
  };
};
const elements = new Map();
const timers = [];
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
  SFX: { coin() { sfxCalls.push('coin'); }, victory() { sfxCalls.push('victory'); }, menu() { sfxCalls.push('menu'); } },
  updateCurrencyUI() {},
  saveGame() {},
  showDialogueOnce() {},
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
const bonusModal = () => elements.get('login-bonus-modal');
const cardModal = () => elements.get('daily-notice-modal');
const cardBody = () => elements.get('daily-notice-body');
const PAST = '2000-01-01';

// ログインボーナスが先に出て、カードはそのあと
set('loginBonusLastDate', PAST);
set('loginBonusDismissedDate', PAST);
set('loginBonusClaimedDays', 0);
get('checkLoginBonus()');
check('キュー: ログインボーナスが最初に開く', bonusModal().style.display === 'flex');
let cardMarked = 0;
get(`queueDailyNoticeCardLine('きょうは釣り大会の日！', () => { globalThis.__cardMarked = (globalThis.__cardMarked || 0) + 1; })`);
check('キュー: ログインボーナス表示中はカードが出ない', !cardModal()._classes.has('show'));
check('キュー: 積んだだけでは記録されない', get('globalThis.__cardMarked || 0') === 0);
get('closeLoginBonus()');
check('キュー: ログインボーナスを閉じるとカードが出る', cardModal()._classes.has('show'));
check('キュー: カードに文面が入る', cardBody().innerHTML.includes('釣り大会の日'));
check('キュー: 表示した瞬間に記録される', get('globalThis.__cardMarked || 0') === 1);
get('closeDailyNoticeCard()');
check('キュー: カードを閉じられる', !cardModal()._classes.has('show'));

// 会話中は待つ
set('loginBonusLastDate', PAST);
set('loginBonusDismissedDate', PAST);
ctx.dialogueOpen = true;
get('checkLoginBonus()');
check('キュー: 会話中はログインボーナスを出さない', bonusModal().style.display !== 'flex');
ctx.dialogueOpen = false;
const pumpTimer = timers.filter(t => t.delay === 500).pop();
check('キュー: 待ちのポーリングが張られている', !!pumpTimer);
if (pumpTimer) pumpTimer.fn();
check('キュー: 会話が終わると表示される', bonusModal().style.display === 'flex');
get('closeLoginBonus()');

// 島を離れている間は出さない
set('loginBonusLastDate', PAST);
set('loginBonusDismissedDate', PAST);
ctx.islandOverlayOpen = false;
get('checkLoginBonus()');
check('キュー: 島を離れている間は出さない', bonusModal().style.display !== 'flex');
ctx.islandOverlayOpen = true;
const pumpTimer2 = timers.filter(t => t.delay === 500).pop();
if (pumpTimer2) pumpTimer2.fn();
check('キュー: 島に戻ると表示される', bonusModal().style.display === 'flex');
get('closeLoginBonus()');

// 航行中は出さない (操船入力を遮断しない。島へ戻ると出る)
set('loginBonusLastDate', PAST);
set('loginBonusDismissedDate', PAST);
ctx.window.isSailingActive = () => true;
get('checkLoginBonus()');
check('キュー: 航行中はログインボーナスを出さない', bonusModal().style.display !== 'flex');
ctx.window.isSailingActive = () => false;
const pumpTimer3 = timers.filter(t => t.delay === 500).pop();
if (pumpTimer3) pumpTimer3.fn();
check('キュー: 上陸すると表示される', bonusModal().style.display === 'flex');
get('closeLoginBonus()');

// ---------- ロゴ(食パンの帆の船、2026/12/10 ユーザー選択) ----------
// 2026/12/10 変更: ロゴ画像はタイトル画面には表示しない(ユーザー実機指摘。LINE等の共有用とアイコン用に残す)
check('ロゴ: タイトルにロゴ画像を表示しない', !html.includes('id="title-logo-img"'));
check('ロゴ: ロゴ画像のCSSが残っていない', !css.includes('#title-logo-img'));
check('ロゴ: 共有用OGP画像がロゴを指す', html.includes('property="og:image"') && html.includes('icons/icon-512.png'));
for (const f of ['icon-512.png', 'icon-192.png', 'icon-512-maskable.png', 'icon-192-maskable.png', 'apple-touch-icon.png']) {
  const p1 = path.join(root, 'icons', f);
  const p2 = path.join(root, 'public', 'icons', f);
  const ok = fs.existsSync(p1) && fs.existsSync(p2)
    && fs.readFileSync(p1).equals(fs.readFileSync(p2))
    && fs.statSync(p1).size > 10000;
  check(`ロゴ: ${f} が両置き場で一致する`, ok);
}
const png512 = fs.readFileSync(path.join(root, 'icons', 'icon-512.png'));
check('ロゴ: icon-512 は512x512 PNG', png512.readUInt32BE(16) === 512 && png512.readUInt32BE(20) === 512);

if (failed > 0) {
  console.error(`\n結果: ${failed} 件失敗`);
  process.exit(1);
}
console.log('\n結果: 全件合格');
