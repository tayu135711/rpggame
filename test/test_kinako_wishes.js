/*
  きなこの希望3件(ed)のテスト (2026/12/04 追加、2026/12/08 更新)
   1. きなこNPCの撤去: 島東側の人物要素を外し、レシピ「きなこだんご」はタケオ経由に付け替え
   2. 宴の記念撮影: 最後の食卓のあとにモーダルが出て、集合写真を撮って PNG 保存できる。
      撮影は party.ts の _captureRenderer 流用(新しい WebGLRenderer を作らない)
   3. 仲間同士の掛け合い: セリフプール(汎用12本+専用6ペア)と選択ロジック(実際に動かす)
  ゲーム本体は起動せず、静的チェック+モック上の実行で確認する。
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const count = (src, re) => (src.match(re) || []).length;

/* ================= 1. きなこNPCの撤去 (2026/12/08) ================= */
console.log('\n[1. きなこNPCの撤去]');
const storySrc = read('js/story.ts');
const islandSceneSrc = read('js/island-scene.ts');
const islandStageSrc = read('js/island-stage.ts');
const islandDecoSrc = read('js/island-decoration.ts');
const htmlSrc = read('index.html');
const cssSrc = read('css/style.css');

check('STORY に きなこの会話が無い', !storySrc.includes('kinakoFirstMeet') && !storySrc.includes('kinakoLines'));
check('getKinakoLines が無い', !storySrc.includes('function getKinakoLines'));
check('会話の顔アイコンに きなこ の分岐が無い', !storySrc.includes("speaker === 'きなこ'"));
check('島に KINAKO_POS の配置が無い', !islandSceneSrc.includes('KINAKO_POS'));
check('島のシーンで きなこモデルを置かない', !islandSceneSrc.includes('const kinakoNPC = buildKinakoNPC()'));
check('話しかけ判定・待機アニメが無い',
  !islandSceneSrc.includes('function updateKinakoProximity') && !islandSceneSrc.includes('function updateKinakoIdle'));
check('talkToKinako が無い', !islandSceneSrc.includes('function talkToKinako'));
check('島の毎フレーム更新から呼ばれない', !islandStageSrc.includes('updateKinakoIdle') && !islandStageSrc.includes('updateKinakoProximity'));
check('島の当たり判定に きなこ が無い', !islandStageSrc.includes('KINAKO_POS'));
check('デコの立ち入り禁止に きなこ が無い', !islandDecoSrc.includes('KINAKO_POS'));
check('話しかけヒントの要素が無い', !htmlSrc.includes('id="kinako-talk-hint"'));
check('レシピ「きなこだんご」はタケオに話しかけると教わる',
  storySrc.includes("unlockRecipe('きなこだんご', 'タケオに教わった')") && storySrc.includes('storyFlags.metKinako'));
check('レシピのヒントはタケオを指す', read('js/island-life.ts').includes("hint: 'タケオに 話しかけると 教えてもらえるよ'"));
check('旅のひろい屋は削除され、タケオの用件はさかなをあげるだけになった (2026/12/09)', !read('js/island-discovery.ts').includes('forageNpc') && read('js/island-scene.ts').includes('talkToTakeoErrand') && !read('js/event-stage.ts').includes('HARVEST_TRADES'));
check('広場の街灯は2本に間引かれた', islandSceneSrc.includes('[[-3.8, 3.4], [3.8, -4.6]]'));
check('夜の街灯の二重配置が無い', !read('js/weather-time.ts').includes('ISLAND_STREETLIGHT_POS'));

/* ================= 1b. レシピ「きなこだんご」(実際に動かす) ================= */
console.log('\n[1b. レシピ「きなこだんご」]');
{
  const lifeSrc = read('js/island-life.ts');
  const makeElement = () => ({
    style: { display: '', setProperty() {}, removeProperty() {} },
    dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    offsetWidth: 0, textContent: '', innerHTML: '',
    setAttribute() {}, removeAttribute() {}, addEventListener() {}, querySelectorAll() { return []; },
  });
  const lifeElements = new Map();
  const lifeContext = {
    document: {
      getElementById(id) { if (!lifeElements.has(id)) lifeElements.set(id, makeElement()); return lifeElements.get(id); },
      querySelectorAll() { return []; },
    },
    window: {
      setTimeout(fn) { if (typeof fn === 'function') fn(); return 1; },
      clearTimeout() {},
      getFieldHarvestCounts: () => ({ vegetable: 0, herb: 0, berries: 0, nuts: 0 }),
      consumeFieldHarvest: () => false,
    },
    showToast() {}, saveGame: () => true, openModal() {}, closeModal() {},
    fishFoodCount: 0, fishInventory: {}, fishStock: [],
    consumeOneFish: () => null,
    FISH_SPECIES: [{ name: 'アジ', eatRestore: 1 }],
    getNutrientOfFish: () => 'protein',
    NUTRIENT_NAMES: { protein: 'たんぱく質', vitamin: 'ビタミン', carb: '炭水化物', fat: '脂質', mineral: 'ミネラル' },
  };
  vm.createContext(lifeContext);
  vm.runInContext(transformSync('island-life.ts', lifeSrc).code, lifeContext);
  const life = (expr) => vm.runInContext(expr, lifeContext);
  check('レシピは6つになった', life(`MEAL_RECIPES.length`) === 6);
  const dango = life(`MEAL_RECIPES.find(r => r.name === 'きなこだんご')`);
  check('きなこだんご がある(攻撃1.05・会心0.05・1食・炭水化物)',
    !!dango && dango.atkMult === 1.05 && dango.poisonResist === 0 && dango.critBonus === 0.05 && dango.uses === 1 && dango.nutrient === 'carb',
    JSON.stringify(dango));
  check('既存レシピの並び(0〜4)は変わっていない', life(`MEAL_RECIPES[4].name`) === 'うみのミネラルしる' && life(`MEAL_RECIPES[0].name`) === 'ぽかぽかおべんとう');
  check('はじめは きなこだんご を おぼえていない', life(`isRecipeUnlocked('きなこだんご')`) === false);
  check('解放のヒントがタケオに触れている', String(life(`getRecipeUnlockHint('きなこだんご')`)).includes('タケオ'));
  check('unlockRecipe で おぼえられる(2回目は false)', life(`unlockRecipe('きなこだんご')`) === true
    && life(`isRecipeUnlocked('きなこだんご')`) === true && life(`unlockRecipe('きなこだんご')`) === false);
}

/* ================= 2. 宴の記念撮影 ================= */
console.log('\n[2. 宴の記念撮影]');
const partySrc = read('js/party.ts');
const endingSrc = read('js/ending.ts');
check('party.ts に captureGroupPhotoUrl がある', partySrc.includes('function captureGroupPhotoUrl'));
check('撮影は既存の _captureRenderer を使う', partySrc.includes('_captureRenderer.render(_groupPhotoScene, _groupPhotoCamera)'));
check('party.ts の WebGLRenderer は1つだけ(新規作成なし)', count(partySrc, /new THREE\.WebGLRenderer/g) === 1);
check('window に公開される', partySrc.includes('window.captureGroupPhotoUrl = captureGroupPhotoUrl'));
check('ending.ts に記念撮影モーダルがある', endingSrc.includes('function showFeastGroupPhoto') && endingSrc.includes('みんなで記念撮影'));
check('宴のあとに記念撮影へ進む', endingSrc.includes("showDialogueOnce('finalFeast', getFinalFeastLines(), () => showFeastGroupPhoto(next))"));
check('保存は PNG のダウンロード(kuutabi-group-photo.png)', endingSrc.includes("'kuutabi-group-photo.png'"));
check('記念撮影モーダルのCSSがある', cssSrc.includes('#feast-photo-overlay') && cssSrc.includes('.feast-photo-card'));

function makeEndingWorld(withPhoto) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window;
  const calls = { closed: 0, feastLines: null, photoMembers: null };
  win.storyFlags = {};
  win.saveGame = () => {};
  win.playBgm = () => {};
  win.BGM_PATHS = { title: 'audio/title.mp3', island: 'audio/island.mp3' };
  win.STORY = { finalFeast: [
    { name: 'タケオ', text: '宴だ！' },
    { name: 'ダークモンブラン', text: 'ふふ、悪くないわ。' },
  ] };
  win.showDialogueOnce = (flag, lines, cb) => { calls.feastLines = lines; win.storyFlags[flag] = true; if (cb) cb(); };
  win.getOwnedCompanionNames = () => new Set(['カニマン']); // ダークモンブランは仲間にしていない
  if (withPhoto) {
    win.getAllFighters = () => [{ isTrainer: true, name: 'あなた' }, { name: 'カニマン' }];
    win.captureGroupPhotoUrl = (members) => { calls.photoMembers = members; return 'data:image/png;base64,TESTPHOTO'; };
  }
  const f = path.join(root, 'js/ending.ts');
  win.eval(transformSync(f, fs.readFileSync(f, 'utf8')).code);
  return { win, calls, doc: win.document };
}
{
  const { win, calls, doc } = makeEndingWorld(true);
  win.queueEnding();
  const handled = win.playEndingIfPending(() => { calls.closed++; });
  check('宴→記念撮影の流れが動く', handled === true);
  check('宴の台本は仲間にしていないダークモンブランが抜ける(dzと整合)', Array.isArray(calls.feastLines) && calls.feastLines.length === 1 && calls.feastLines[0].name === 'タケオ');
  const ov = doc.getElementById('feast-photo-overlay');
  check('記念撮影モーダルが出る', !!ov);
  check('閉じるまでは次へ進まない', calls.closed === 0);
  const photoBtn = ov.querySelector('.feast-photo-btn');
  check('「みんなで記念撮影」ボタンがある', !!photoBtn && photoBtn.textContent.includes('みんなで記念撮影'));
  photoBtn.click();
  check('撮影に渡るのは主人公+パーティ仲間(getAllFighters)', Array.isArray(calls.photoMembers) && calls.photoMembers.length === 2);
  const img = ov.querySelector('.feast-photo-img');
  check('写真が表示される', img && img.getAttribute('src') === 'data:image/png;base64,TESTPHOTO' && img.style.display === 'block');
  const save = ov.querySelector('.feast-photo-save');
  check('保存リンクは PNG ダウンロード', save && save.getAttribute('href') === 'data:image/png;base64,TESTPHOTO' && save.getAttribute('download') === 'kuutabi-group-photo.png');
  ov.querySelector('.feast-photo-close').click();
  check('とじると撮影モーダルが消え、スタッフロールへ進む', !doc.getElementById('feast-photo-overlay') && !!doc.getElementById('ending-overlay') && calls.closed === 0);
  doc.querySelector('.ending-skip').click();
  check('スタッフロールを閉じると、最後の処理が1回だけ呼ばれる', calls.closed === 1);
}
{
  const { win, calls, doc } = makeEndingWorld(false);
  win.queueEnding();
  win.playEndingIfPending(() => { calls.closed++; });
  check('撮影の仕組みが無い環境では、撮影モーダルを出さずにスタッフロールへ進む', !doc.getElementById('feast-photo-overlay') && !!doc.getElementById('ending-overlay'));
  doc.querySelector('.ending-skip').click();
  check('その場合も最後の処理は1回だけ呼ばれる', calls.closed === 1);
}

/* ================= 3. 仲間同士の掛け合い ================= */
console.log('\n[3. 仲間同士の掛け合い]');
const dexSrc = read('js/island-dex.ts');
check('汎用の掛け合いプールがある', dexSrc.includes('COMPANION_BANTER_GENERIC'));
check('専用の掛け合いプールがある', dexSrc.includes('COMPANION_BANTER_SPECIALS'));
{
  const gStart = dexSrc.indexOf('const COMPANION_BANTER_GENERIC');
  const gEnd = dexSrc.indexOf('];', gStart);
  const genericBlock = dexSrc.slice(gStart, gEnd);
  check('汎用セリフは10〜15本', count(genericBlock, /\{ a: '/g) >= 10 && count(genericBlock, /\{ a: '/g) <= 15, `${count(genericBlock, /\{ a: '/g)}本`);
  const sStart = dexSrc.indexOf('const COMPANION_BANTER_SPECIALS');
  const sOpen = dexSrc.indexOf('[', dexSrc.indexOf('=', sStart));
  let sDepth = 0; let sEnd = sOpen;
  for (; sEnd < dexSrc.length; sEnd++) {
    if (dexSrc[sEnd] === '[') sDepth++;
    else if (dexSrc[sEnd] === ']') { sDepth--; if (sDepth === 0) break; }
  }
  const specialBlock = dexSrc.slice(sOpen, sEnd + 1);
  check('専用ペアは4組以上', count(specialBlock, /\{ pair: \[/g) >= 4, `${count(specialBlock, /\{ pair: \[/g)}組`);
  check('専用ペアに たい焼き忍者×大福おばけ(あんこ論争)がある', specialBlock.includes("'たい焼き忍者', '大福おばけ'"));
  check('専用ペアに ダークモンブラン×バースデーケーキ王 がある', specialBlock.includes("'ダークモンブラン', 'バースデーケーキ王'"));
}
check('パーティ画面とボックス画面の両方から呼ばれる', count(dexSrc, /maybeShowCompanionBanter\(\);/g) >= 2);
check('表示先の要素がある', htmlSrc.includes('id="party-banter"'));
check('掛け合いのCSSがある', cssSrc.includes('.party-banter'));
check('頻度の抑制(確率・最小間隔)がある', dexSrc.includes('COMPANION_BANTER_CHANCE') && dexSrc.includes('COMPANION_BANTER_MIN_INTERVAL_MS'));
{
  // 選択ロジックを実際に動かす: 型を剥がしたソースから、データと関数を切り出して評価する
  const stripped = transformSync('island-dex.ts', dexSrc).code;
  const sliceDecl = (marker, closer) => {
    const s = stripped.indexOf(marker);
    if (s < 0) throw new Error('not found: ' + marker);
    const e = stripped.indexOf(closer, s);
    return stripped.slice(s, e + closer.length);
  };
  const sliceFn = (name) => {
    const s = stripped.search(new RegExp(`function\\s+${name}\\s*\\(`));
    if (s < 0) throw new Error('not found: ' + name);
    let depth = 0; let i = stripped.indexOf('{', s);
    for (; i < stripped.length; i++) {
      if (stripped[i] === '{') depth++;
      else if (stripped[i] === '}') { depth--; if (depth === 0) break; }
    }
    return stripped.slice(s, i + 1);
  };
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext([
    sliceDecl('const COMPANION_BANTER_GENERIC', '];'),
    sliceDecl('const COMPANION_BANTER_SPECIALS', '];'),
    sliceFn('companionBanterBaseName'),
    sliceFn('pickCompanionBanter'),
    'this.__pick = pickCompanionBanter; this.__generic = COMPANION_BANTER_GENERIC; this.__specials = COMPANION_BANTER_SPECIALS;',
  ].join('\n'), ctx);
  const fighter = (name) => ({ name, typeRef: { name } });
  check('プールの実数: 汎用12本・専用6組', ctx.__generic.length === 12 && ctx.__specials.length === 6, `汎用${ctx.__generic.length}・専用${ctx.__specials.length}`);
  check('仲間が1人だけでは掛け合いは起きない', ctx.__pick([fighter('カニマン')], () => 0) === null);
  check('主人公だけでは掛け合いは起きない', ctx.__pick([{ name: 'あなた', isTrainer: true, typeRef: { name: 'あなた' } }, { name: 'あなた2', isTrainer: true, typeRef: { name: 'あなた2' } }], () => 0) === null);
  const special = ctx.__pick([fighter('たい焼き忍者'), fighter('大福おばけ')], () => 0);
  check('専用ペアがいれば専用セリフが選べる', !!special && special.aName === 'たい焼き忍者' && special.aText.includes('こしあん'), JSON.stringify(special));
  const seqRng = (vals) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };
  const generic = ctx.__pick([fighter('カニマン'), fighter('さけにぎり坊や')], seqRng([0, 0.99, 0]));
  check('汎用セリフは名前が差し込まれ、{A}/{B} が残らない',
    !!generic && !generic.aText.includes('{') && !generic.bText.includes('{') && generic.aName !== generic.bName,
    JSON.stringify(generic));
  const evolved = ctx.__pick([{ name: '特上たい焼き忍者', typeRef: { name: 'たい焼き忍者' } }, fighter('大福おばけ')], () => 0);
  check('進化した仲間も種族名(typeRef.name)で専用ペアに一致する', !!evolved && evolved.aName === 'たい焼き忍者');
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
