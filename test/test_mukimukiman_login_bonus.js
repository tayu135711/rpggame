// ムキムキマンNPC＋ログインボーナス(ムキムキのタケオ・7日目の紹介)のテスト (2026/12/03 追加 cv)
// 実行方法: node test/test_mukimukiman_login_bonus.js
// 重い処理なし。jsdom は使わない。対象の関数・定数を抜き出して動かし、
// あとはソースの静的チェック。ログインボーナス本体は vm で読み込む。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const trainerSrc = fs.readFileSync(path.join(root, 'js', 'models-trainer.ts'), 'utf8');
const storySrc = fs.readFileSync(path.join(root, 'js', 'story.ts'), 'utf8');
const sceneSrc = fs.readFileSync(path.join(root, 'js', 'island-scene.ts'), 'utf8');
const stageSrc = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8');
const decoSrc = fs.readFileSync(path.join(root, 'js', 'island-decoration.ts'), 'utf8');
const bonusSrc = fs.readFileSync(path.join(root, 'js', 'login-bonus.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const packageJson = fs.readFileSync(path.join(root, 'package.json'), 'utf8');

let passed = 0;
function check(name, condition) {
  if (!condition) throw new Error(`FAIL: ${name}`);
  passed++;
  console.log(`  [PASS] ${name}`);
}

// ---------- 抜き出し用ヘルパー ----------
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function extractConst(text, signature, endLine) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === endLine) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

// ---------- THREE のスタブ (モデルの形を記録する) ----------
class Vec {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class Node {
  constructor() {
    this.children = [];
    this.position = new Vec();
    this.rotation = new Vec();
    this.scale = new Vec(1, 1, 1);
    this.userData = {};
    this.visible = true;
  }
  add(child) { this.children.push(child); child.parent = this; return this; }
  traverse(cb) { cb(this); this.children.forEach((c) => (c.traverse ? c.traverse(cb) : cb(c))); }
}
class Mesh extends Node {
  constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; }
}
class Geometry {
  constructor(type, args) { this.type = type; this.args = args; }
  dispose() {}
}
const THREEStub = {
  Group: class extends Node {},
  Mesh,
  MeshStandardMaterial: class { constructor(opts) { this.color = opts?.color; this.type = 'standard'; } },
  MeshBasicMaterial: class { constructor(opts) { this.color = opts?.color; this.type = 'basic'; } },
  SphereGeometry: class extends Geometry { constructor(...a) { super('Sphere', a); } },
  CylinderGeometry: class extends Geometry { constructor(...a) { super('Cylinder', a); } },
  BoxGeometry: class extends Geometry { constructor(...a) { super('Box', a); } },
  TorusGeometry: class extends Geometry { constructor(...a) { super('Torus', a); } },
  CircleGeometry: class extends Geometry { constructor(...a) { super('Circle', a); } },
  RingGeometry: class extends Geometry { constructor(...a) { super('Ring', a); } },
};

function collectMeshes(model) {
  const out = [];
  model.traverse((o) => { if (o.geometry) out.push(o); });
  return out;
}
function evalBuilder(fnSrc, name) {
  const cleaned = fnSrc
    .replace(/opts\?: \{[^}]*\}/, 'opts')
    .replace(/\(blink: boolean\)/, '(blink)');
  return new Function('THREE', `${cleaned}\nreturn ${name};`)(THREEStub);
}

// ---------- 1. ムキムキマンのモデル ----------
const mukimukiSrc = extractFunction(trainerSrc, 'function buildMukimukiManNPC()');
check('buildMukimukiManNPC が定義されている', !!mukimukiSrc);
const buildMukimukiManNPC = evalBuilder(mukimukiSrc, 'buildMukimukiManNPC');
const mukimuki = buildMukimukiManNPC();
check('ムキムキマンの目印(userData.isMukimukiMan)がある', mukimuki.userData.isMukimukiMan === true);
const mukimukiMeshes = collectMeshes(mukimuki);
check('ムキムキマンの肌が赤い(0xc0392b)', mukimukiMeshes.some((m) => m.material && m.material.color === 0xc0392b));
check('ムキムキマンの胴体が白いタンクトップ(0xfffcf5・太い円筒)',
  mukimukiMeshes.some((m) => m.geometry.type === 'Cylinder' && m.geometry.args[0] === 0.60 && m.material.color === 0xfffcf5));
check('ムキムキマンの赤い前掛けがある(0xd43d2aの箱)',
  mukimukiMeshes.some((m) => m.geometry.type === 'Box' && m.geometry.args[0] === 0.55 && m.geometry.args[1] === 0.5 && m.material.color === 0xd43d2a));
check('ムキムキマンのポーチがある(少し濃い赤の箱)',
  mukimukiMeshes.some((m) => m.geometry.type === 'Box' && m.geometry.args[0] === 0.30 && m.geometry.args[1] === 0.20 && m.material.color === 0xa93226));
check('ムキムキマンの口ひげが横に長い(幅0.34の箱)',
  mukimukiMeshes.some((m) => m.geometry.type === 'Box' && m.geometry.args[0] === 0.34 && m.geometry.args[1] === 0.05));
check('ムキムキマンの目は黒(0x221a1a)で、赤い目はない',
  mukimukiMeshes.some((m) => m.material && m.material.type === 'basic' && m.material.color === 0x221a1a)
  && !mukimukiMeshes.some((m) => m.material && m.material.type === 'basic' && (m.material.color === 0xff0000 || m.material.color === 0xff2a2a)));
check('ムキムキマンの腕が太い(半径0.19の円筒)',
  mukimukiMeshes.some((m) => m.geometry.type === 'Cylinder' && m.geometry.args[0] === 0.19 && m.material.color === 0xc0392b));
check('ムキムキマンの肩に筋肉の球がある',
  mukimukiMeshes.some((m) => m.geometry.type === 'Sphere' && m.geometry.args[0] === 0.20 && m.material.color === 0xc0392b));
check('ムキムキマンがレンチを持っている(金属色の部品)',
  mukimukiMeshes.some((m) => m.material && m.material.color === 0xc8c8d0));
check('ムキムキマンにまばたきヘルパーがある', typeof mukimuki.userData.setBlink === 'function');

// ---------- 2. ムキムキ版タケオ ----------
const takeoSrc = extractFunction(trainerSrc, 'function buildTakeoNPC(');
check('buildTakeoNPC が定義されている', !!takeoSrc);
const buildTakeoNPC = evalBuilder(takeoSrc, 'buildTakeoNPC');
const takeoNormal = buildTakeoNPC();
const takeoMuscular = buildTakeoNPC({ muscular: true });
const normalMeshes = collectMeshes(takeoNormal);
const muscularMeshes = collectMeshes(takeoMuscular);
check('ふつうのタケオは腕が細い(半径0.115)・はっぴがオレンジ',
  normalMeshes.some((m) => m.geometry.type === 'Cylinder' && m.geometry.args[0] === 0.115)
  && normalMeshes.some((m) => m.material && m.material.color === 0xd9722c));
check('ムキムキ版タケオは腕が太い(半径0.19)',
  muscularMeshes.some((m) => m.geometry.type === 'Cylinder' && m.geometry.args[0] === 0.19));
check('ムキムキ版タケオは胴体が太い(半径0.60)',
  muscularMeshes.some((m) => m.geometry.type === 'Cylinder' && m.geometry.args[0] === 0.60));
check('ムキムキ版タケオのはっぴが白いタンクトップ風(0xfffcf5)',
  muscularMeshes.some((m) => m.material && m.material.color === 0xfffcf5 && m.geometry.type === 'Cylinder' && m.geometry.args[0] === 0.62));
check('ムキムキ版タケオに肩の筋肉の球がある',
  muscularMeshes.some((m) => m.geometry.type === 'Sphere' && m.geometry.args[0] === 0.17));
check('ムキムキ版タケオの目印(userData.isMuscularTakeo)がある',
  takeoMuscular.userData.isMuscularTakeo === true && takeoNormal.userData.isMuscularTakeo === false);
check('ムキムキ版タケオも帽子と口ひげがある(タケオらしさが残る)',
  muscularMeshes.some((m) => m.geometry.type === 'Cylinder' && m.geometry.args[0] === 0.52)
  && muscularMeshes.some((m) => m.geometry.type === 'Box' && m.geometry.args[0] === 0.22));

// ---------- 3. 会話 (story.ts) ----------
const storyCode = (extractConst(storySrc, 'const STORY', '};') || '')
  .replace('const STORY: Record<string, any> = {', 'const STORY = {');
check('STORY が抜き出せた', storyCode.length > 1000);
const pickFnSrc = (extractFunction(storySrc, 'function pickRandomStoryLine(') || '')
  .replace('function pickRandomStoryLine(arr: DialogueLine[]): DialogueLine {', 'function pickRandomStoryLine(arr) {')
  .replace('arr[Math.floor(Math.random() * arr.length)]!', 'arr[Math.floor(Math.random() * arr.length)]');
const mukimukiLinesFnSrc = (extractFunction(storySrc, 'function getMukimukiLines(') || '')
  .replace('function getMukimukiLines(): DialogueLine[] | DialogueLine {', 'function getMukimukiLines() {');
const mukimukiIntroFnSrc = (extractFunction(storySrc, 'function getMukimukiIntroLines(') || '')
  .replace('function getMukimukiIntroLines(flags: Record<string, boolean>): { lines: DialogueLine[]; once: boolean } | null {', 'function getMukimukiIntroLines(flags) {');
const storyScope = new Function(`${storyCode}\n${pickFnSrc}\n${mukimukiLinesFnSrc}\n${mukimukiIntroFnSrc}\nreturn { STORY, getMukimukiLines, getMukimukiIntroLines };`)();
const { STORY, getMukimukiLines, getMukimukiIntroLines } = storyScope;
check('タケオの紹介会話があり、1行目がタケオ',
  Array.isArray(STORY.mukimukiIntroTakeo) && STORY.mukimukiIntroTakeo[0].name === 'タケオ'
  && STORY.mukimukiIntroTakeo.some((l) => l.text.includes('ムキムキマン')));
check('タケオが島を離れたあとの自己紹介がある',
  Array.isArray(STORY.mukimukiIntroSelf) && STORY.mukimukiIntroSelf[0].name === 'ムキムキマン');
check('タケオにまだ会っていないときの会話がある',
  Array.isArray(STORY.mukimukiBeforeTakeo) && STORY.mukimukiBeforeTakeo.length >= 1);
check('ムキムキマンの日常会話が3行以上ある',
  Array.isArray(STORY.mukimukiLines) && STORY.mukimukiLines.length >= 3
  && STORY.mukimukiLines.every((lines) => lines[0].name === 'ムキムキマン'));
check('紹介の選び分け: タケオに会っていない→本人だけの軽い紹介(フラグを立てない)',
  (() => { const r = getMukimukiIntroLines({}); return r && r.once === false && r.lines === STORY.mukimukiBeforeTakeo; })());
check('紹介の選び分け: タケオに会ったあと→タケオの紹介(一度だけ)',
  (() => { const r = getMukimukiIntroLines({ metTakeo: true }); return r && r.once === true && r.lines === STORY.mukimukiIntroTakeo; })());
check('紹介の選び分け: タケオが島を離れたあと→本人の自己紹介(一度だけ)',
  (() => { const r = getMukimukiIntroLines({ metTakeo: true, seenTakeoCurseAftermath: true }); return r && r.once === true && r.lines === STORY.mukimukiIntroSelf; })());
check('紹介の選び分け: 紹介済み→null(通常会話へ)',
  getMukimukiIntroLines({ seenMukimukiIntro: true }) === null);
check('通常会話はムキムキマンの1行が返る',
  (() => { const lines = getMukimukiLines(); return Array.isArray(lines) && lines.length === 1 && lines[0].name === 'ムキムキマン'; })());
check('7日目の紹介会話があり、イベントステージを紹介する (オアシス削除後は難破船の話)',
  Array.isArray(STORY.loginBonusDay7Intro) && STORY.loginBonusDay7Intro.length >= 3
  && STORY.loginBonusDay7Intro.every((l) => l.name === 'タケオ')
  && !STORY.loginBonusDay7Intro.some((l) => l.text.includes('オアシス'))
  && STORY.loginBonusDay7Intro.some((l) => l.text.includes('イベント'))
  && STORY.loginBonusDay7Intro.some((l) => l.text.includes('難破船')));

// ---------- 4. 配置 (island-scene.ts / island-stage.ts / island-decoration.ts) ----------
const posMatch = sceneSrc.match(/const MUKIMUKI_POS = \{ x: ([-\d.]+), z: ([-\d.]+) \}/);
check('MUKIMUKI_POS が定義されている', !!posMatch);
const mukimukiPos = { x: parseFloat(posMatch[1]), z: parseFloat(posMatch[2]) };
const portMatch = sceneSrc.match(/const PORT_POS = \{ x: ([-\d.]+), z: ([-\d.]+) \}/);
const portPos = { x: parseFloat(portMatch[1]), z: parseFloat(portMatch[2]) };
const mukimukiRadius = Math.hypot(mukimukiPos.x, mukimukiPos.z);
check('ムキムキマンはフェーズAの可動半径8.5の内側にいる(最初から話しかけられる)',
  mukimukiRadius < 8.5);
const portLen = Math.hypot(portPos.x, portPos.z);
const portUnit = { x: portPos.x / portLen, z: portPos.z / portLen };
const laneDistance = Math.abs(mukimukiPos.x * portUnit.z - mukimukiPos.z * portUnit.x);
check('ムキムキマンは桟橋レーン(幅±0.9)にかかっていない',
  laneDistance > 0.9);
const mukimukiDeg = (Math.atan2(mukimukiPos.x, mukimukiPos.z) * 180 / Math.PI + 360) % 360;
check('ムキムキマンは境界岩の「あき」(港190〜216°)の中にいる',
  mukimukiDeg >= 190 && mukimukiDeg <= 216);
check('ムキムキマンは広場(島の中心・プレイヤー側)を向いている(MUKIMUKI_ROT_Y が中心方向)',
  sceneSrc.includes('Math.atan2(0 - MUKIMUKI_POS.x, 0 - MUKIMUKI_POS.z)'));
check('ムキムキマンが islandScene に追加されている',
  sceneSrc.includes('islandScene.add(mukimukiNPC)'));
check('ムキムキマンはタケオより一回り大きい',
  sceneSrc.includes('takeoIslandScale * 1.15'));
check('ムキムキマンの当たり判定が islandObstacles にある',
  stageSrc.includes('MUKIMUKI_POS.x, z: MUKIMUKI_POS.z, r: 0.6'));
// 固定建物への登録。位置定数は別ファイル定義なので、初期化前参照で
// 落ちないよう未定義時の退避座標つきで参照する形になっている
check('ムキムキマンがデコレの固定建物に登録されている',
  /MUKIMUKI_POS[^]*?radius: 0\.9/.test(decoSrc.split('DECORATION_FIXED_BUILDINGS')[1].slice(0, 900)));
check('毎フレームの待機アニメと話しかけ判定が呼ばれる',
  stageSrc.includes('updateMukimukiIdle(dt)') && stageSrc.includes('updateMukimukiProximity()'));
check('ムキムキマンの会話ヒント要素がある(index.html)',
  html.includes('id="mukimuki-talk-hint"'));

// ---------- 5. ログインボーナス (vm で login-bonus.ts を読む) ----------
const makeElement = () => ({
  style: { display: '', setProperty() {}, removeProperty() {} },
  dataset: {},
  classList: {
    add() {}, remove() {}, toggle() {}, contains() { return false; },
  },
  textContent: '',
  innerHTML: '',
  src: '',
  disabled: false,
  setAttribute() {},
  removeAttribute() {},
  addEventListener() {},
  querySelectorAll() { return []; },
});
const bonusElements = new Map();
const timers = [];
let timerId = 0;
const dialogueOnceCalls = [];
const saveGameCalls = [];
const portraitCalls = [];
const takeoBuildCalls = [];
const bonusContext = {
  console,
  document: {
    getElementById(id) {
      if (!bonusElements.has(id)) bonusElements.set(id, makeElement());
      return bonusElements.get(id);
    },
  },
  window: {
    setTimeout(fn, delay) { const id = ++timerId; timers.push({ id, fn, delay }); return id; },
    clearTimeout() {},
  },
  setTimeout(fn, delay) { const id = ++timerId; timers.push({ id, fn, delay }); return id; },
  clearTimeout() {},
  diamonds: 0,
  coins: 0,
  stamina: 0,
  MAX_STAMINA: 10,
  updateCurrencyUI() {},
  updateStaminaUI() {},
  saveGame() { saveGameCalls.push(1); },
  showDialogueOnce(flag, lines) { dialogueOnceCalls.push({ flag, lines }); },
  STORY: { loginBonusDay7Intro: [{ name: 'タケオ', text: 'オアシスの話だよ' }] },
  storyFlags: {},
  islandOverlayOpen: true,
  dialogueOpen: false,
  isIslandMenuOpen: () => false,
  setShopNpcPortrait(imgId, cacheKey, buildModelFn) {
    portraitCalls.push({ imgId, cacheKey });
    const model = buildModelFn();
    return model;
  },
  buildTakeoNPC(opts) { takeoBuildCalls.push(opts); return { muscular: !!opts?.muscular }; },
};
bonusContext.window.getPortraitIconUrl = undefined;
vm.createContext(bonusContext);
const bonusJs = transformSync('login-bonus.ts', bonusSrc).code;
vm.runInContext(bonusJs, bonusContext);
const bonus = {
  getRewards: () => vm.runInContext('LOGIN_BONUS_REWARDS', bonusContext),
  getClaimed: () => vm.runInContext('loginBonusClaimedDays', bonusContext),
  setClaimed: (n) => vm.runInContext(`loginBonusClaimedDays = ${n}`, bonusContext),
  setLastDate: (s) => vm.runInContext(`loginBonusLastDate = ${JSON.stringify(s)}`, bonusContext),
  open: () => vm.runInContext('openLoginBonus()', bonusContext),
  claim: () => vm.runInContext('claimLoginBonus()', bonusContext),
  checkDay7: () => vm.runInContext('checkLoginBonusDay7Intro()', bonusContext),
  close: () => vm.runInContext('closeLoginBonus()', bonusContext),
  modal: () => bonusElements.get('login-bonus-modal'),
  line: () => bonusElements.get('login-bonus-takeo-line'),
};
check('報酬表は7日分で、7日目はダイヤ5のまま',
  bonus.getRewards().length === 7
  && bonus.getRewards()[6].kind === 'diamonds' && bonus.getRewards()[6].amount === 5
  && bonus.getRewards()[0].kind === 'diamonds' && bonus.getRewards()[0].amount === 1);
check('モーダルを開くとムキムキのタケオのポートレートが載る',
  (() => {
    bonus.setClaimed(0); bonus.setLastDate('');
    portraitCalls.length = 0; takeoBuildCalls.length = 0;
    bonus.open();
    return portraitCalls.length === 1
      && portraitCalls[0].imgId === 'login-bonus-takeo-img'
      && portraitCalls[0].cacheKey === 'takeo-muscular'
      && takeoBuildCalls.length === 1 && takeoBuildCalls[0].muscular === true;
  })());
check('タケオの一言が出る。次が7日目なら予告になる',
  (() => {
    bonus.setClaimed(5); bonus.open();
    const normal = bonus.line().textContent;
    bonus.setClaimed(6); bonus.open();
    const before7 = bonus.line().textContent;
    return normal.includes('筋肉') && before7.includes('7日目');
  })());
check('7日目を受け取るとダイヤ5がもらえて、少しあとに紹介会話が流れる',
  (() => {
    bonus.setClaimed(6); bonus.setLastDate('');
    dialogueOnceCalls.length = 0; saveGameCalls.length = 0; timers.length = 0;
    bonusContext.diamonds = 0;
    bonus.open();
    bonus.claim();
    const claimed = bonus.getClaimed() === 7 && bonusContext.diamonds === 5;
    const timer = timers.find((t) => t.delay === 1200);
    if (!timer) return false;
    timer.fn();
    return claimed
      && bonus.modal().style.display === 'none'
      && dialogueOnceCalls.length === 1
      && dialogueOnceCalls[0].flag === 'seenLoginBonusDay7Intro'
      && dialogueOnceCalls[0].lines === bonusContext.STORY.loginBonusDay7Intro;
  })());
check('7日目以外を受け取っても紹介会話は流れない',
  (() => {
    bonus.setClaimed(2); bonus.setLastDate('');
    dialogueOnceCalls.length = 0; timers.length = 0;
    bonus.open();
    bonus.claim();
    return dialogueOnceCalls.length === 0 && !timers.some((t) => t.delay === 1200);
  })());
check('すでに7日受け取り済みのセーブでも、次に島へ戻ったときに一度だけ紹介が出る',
  (() => {
    bonus.setClaimed(7);
    bonusContext.storyFlags = {};
    bonus.close(); // 周AP: 表示中は紹介が待つので、閉じた状態で判定する
    dialogueOnceCalls.length = 0; timers.length = 0;
    bonus.checkDay7();
    const watcher = timers.find((t) => t.delay === 900);
    if (!watcher) return false;
    watcher.fn();
    const shownOnce = dialogueOnceCalls.length === 1 && dialogueOnceCalls[0].flag === 'seenLoginBonusDay7Intro';
    // 紹介済みにしたら、もう追いかけ紹介は出ない
    bonusContext.storyFlags.seenLoginBonusDay7Intro = true;
    timers.length = 0;
    bonus.checkDay7();
    return shownOnce && timers.length === 0;
  })());
check('会話中は紹介を待って、終わってから流す',
  (() => {
    bonus.setClaimed(7);
    bonusContext.storyFlags = {};
    bonus.close();
    bonusContext.dialogueOpen = true;
    dialogueOnceCalls.length = 0; timers.length = 0;
    bonus.checkDay7();
    const watcher = timers.find((t) => t.delay === 900);
    if (!watcher) return false;
    watcher.fn();
    const waited = dialogueOnceCalls.length === 0 && timers.some((t) => t.delay === 500);
    bonusContext.dialogueOpen = false;
    const retry = timers.find((t) => t.delay === 500);
    if (!retry) return false;
    retry.fn();
    return waited && dialogueOnceCalls.length === 1;
  })());
check('7日分すべて受け取り済みならログインボーナスは開かない',
  (() => {
    bonus.setClaimed(7);
    bonus.modal().style.display = 'none';
    bonus.open();
    return bonus.modal().style.display === 'none';
  })());

// ---------- 6. イベントタブのNEWバッジ ----------
check('イベントタブにNEWバッジの要素がある(index.html)',
  html.includes('id="tab-stage-event-new"'));
check('タブを開いたらバッジを消すフラグを立てる',
  stageSrc.includes('seenEventTabAfterLogin7 = true'));
check('バッジの表示を決める関数があり、ステージ選択を開くときに呼ばれる',
  stageSrc.includes('function refreshEventTabLoginBadge()')
  && stageSrc.includes('refreshEventTabLoginBadge();'));
check('バッジは7日目受け取り済みで、タブをまだ開いていないときだけ出す',
  stageSrc.includes('loginBonusClaimedDays >= 7') && stageSrc.includes('!storyFlags.seenEventTabAfterLogin7'));

// ---------- 7. CSS・HTML・テストチェーン ----------
function ruleBlock(selector) {
  const idx = css.indexOf(selector);
  if (idx < 0) return '';
  const end = css.indexOf('}', idx);
  return css.slice(idx, end + 1);
}
check('新しいCSSに #hex の直書きが無い(ポートレート・バッジ・ヒント)',
  !/#[0-9a-fA-F]{3,8}\b/.test(ruleBlock('#login-bonus-portrait'))
  && !/#[0-9a-fA-F]{3,8}\b/.test(ruleBlock('.stage-tab-new-badge'))
  && !/#[0-9a-fA-F]{3,8}\b/.test(ruleBlock('#login-bonus-takeo-img'))
  && !/#[0-9a-fA-F]{3,8}\b/.test(ruleBlock('#login-bonus-takeo-line')));
check('ムキムキマンの会話ヒントがタケオと同じ見た目になる (2026/12/08: きなこ撤去に伴い共有から外した)',
  css.includes('#takeo-talk-hint, #mukimuki-talk-hint {') && !css.includes('#kinako-talk-hint'));
check('会話中はムキムキマンのヒントも隠れる',
  css.includes('body.dialogue-active #mukimuki-talk-hint'));
check('NEWバッジが変数の色を使っている',
  ruleBlock('.stage-tab-new-badge').includes('var(--gold)'));
check('ログインボーナスのモーダルにポートレート枠がある',
  html.includes('id="login-bonus-portrait"') && html.includes('id="login-bonus-takeo-img"') && html.includes('id="login-bonus-takeo-line"'));
check('npm test のチェーンに新しいテストが追加されている',
  packageJson.includes('node test/test_mukimukiman_login_bonus.js'));

console.log(`\nムキムキマン＋ログインボーナスのテスト: all passed (${passed} checks)`);
