/**
 * test/test_silly_mimic.js — あほなミミック (2026/12/03 zip db 追加)
 * 普通のミミックのバリエーション。宝箱を開けると「あ、バレた！」と言って逃げ出す。
 * 1) 出現: ミミックの宝箱のうち決定的に 1/3 があほなミミック(ふつうの宝箱全体では 1/18)。
 *    宝箱の見た目は普通のミミックと同じ(開けるまで分からない)。
 * 2) 逃げる: フィールドではプレイヤーから逃げる敵。9 秒つかまえられなければ
 *    コインをばらまいて自分で逃げていく(戦闘中は逃げない)。
 * 3) 倒す: HP・こうげきは普通のミミックより低く、倒すとコイン 3 倍。
 *    捕獲不可・闇属性は普通のミミックと同じ。戦闘では弱い「あわててかみつく」だけ。
 * 実行方法: node test/test_silly_mimic.js
 * maze-generate.ts / config.ts / models-stage12.ts は関数を抜き出して vm で動かす(既存のテストと同じ形)。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const modelSrc = fs.readFileSync(path.join(root, 'js', 'models-stage12.ts'), 'utf8');
const battleSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
const sceneSrc = fs.readFileSync(path.join(root, 'js', 'battle-scene.ts'), 'utf8');
const renderSrc = fs.readFileSync(path.join(root, 'js', 'maze-render.ts'), 'utf8');
const packageJson = fs.readFileSync(path.join(root, 'package.json'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0;
  let end = start;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    for (const ch of line) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (i > start && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

function runJsIn(ctx, code, file, ret) {
  const js = transformSync(path.join(root, 'js', file), code).code;
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

// ---------- 定数 ----------
console.log('--- 定数 ---');
const num = (re, src) => { const m = src.match(re); return m ? Number(m[1]) : null; };
check('あほなミミックの出現率が 1/18(ミミック全体の 1/3)', num(/const SILLY_MIMIC_ONE_IN\s*=\s*(\d+)/, configSrc) === 18);
check('逃走までの時間が 9 秒', num(/const SILLY_MIMIC_ESCAPE_MS\s*=\s*(\d+)/, configSrc) === 9000);
check('倒したときのコイン倍率が 3 倍', num(/const SILLY_MIMIC_COIN_MULT\s*=\s*(\d+)/, configSrc) === 3);
check('HPが普通のミミックの 40%', num(/const SILLY_MIMIC_HP_RATIO\s*=\s*([\d.]+)/, configSrc) === 0.4);
check('こうげきが普通のミミックの 30%', num(/const SILLY_MIMIC_ATK_RATIO\s*=\s*([\d.]+)/, configSrc) === 0.3);
check('定数が window へ公開されている',
  ['SILLY_MIMIC_ONE_IN', 'SILLY_MIMIC_ESCAPE_MS', 'SILLY_MIMIC_COIN_MULT', 'SILLY_MIMIC_HP_RATIO', 'SILLY_MIMIC_ATK_RATIO']
    .every((n) => configSrc.includes(`window.${n} = ${n}`)));
check('逃走コインの計算ヘルパーがあり window へ公開されている',
  /function getSillyMimicEscapeCoins/.test(configSrc) && configSrc.includes('window.getSillyMimicEscapeCoins'));
check('普通のミミックの出現率(1/6)は変わらず、強さは帯基準(HP中央値×3・こうげき最大×1.6)',
  num(/const MIMIC_CHEST_ONE_IN\s*=\s*(\d+)/, configSrc) === 6
  && num(/const MIMIC_HP_BAND_MULT\s*=\s*([\d.]+)/, configSrc) === 3.0
  && num(/const MIMIC_ATK_BAND_MULT\s*=\s*([\d.]+)/, configSrc) === 1.6);

// ---------- 逃走コイン ----------
console.log('--- 逃走コイン ---');
{
  const ctx = vm.createContext({ Math, console });
  const fn = extractFunction(configSrc, 'function getSillyMimicEscapeCoins');
  const calc = runJsIn(ctx, fn + '\nconst scaleCoinReward = (n) => n;', 'config.ts', 'getSillyMimicEscapeCoins');
  check('ヘルパー: ステージ3の最小は45(30+15+0)', calc(3, () => 0) === 45);
  check('ヘルパー: ステージ3の最大は75(30+15+30)', calc(3, () => 0.999) === 75);
  check('ヘルパー: ステージ11の最小は85(30+55+0)', calc(11, () => 0) === 85);
  check('ヘルパー: ステージ11の最大は115(30+55+30)', calc(11, () => 0.999) === 115);
  check('ヘルパー: ステージは12で頭打ち(ステージ99→90)', calc(99, () => 0) === 90);
  check('ヘルパー: ステージ未指定でも動く(12扱い・90)', calc(null, () => 0) === 90);
}

// ---------- 出現判定 ----------
console.log('--- 出現判定 ---');
{
  const ctx = vm.createContext({ console });
  const sillyFn = extractFunction(mazeSrc, 'function isSillyMimicChestId');
  const mimicFn = extractFunction(mazeSrc, 'function isMimicChestId');
  const consts = '\nconst MIMIC_FIRST_STAGE = 3;\nconst MIMIC_CHEST_ONE_IN = 6;\nconst SILLY_MIMIC_ONE_IN = 18;';
  const isSilly = runJsIn(ctx, sillyFn + consts, 'maze-generate.ts', 'isSillyMimicChestId');
  const isMimic = runJsIn(ctx, mimicFn + consts, 'maze-generate.ts', 'isMimicChestId');
  check('判定: 同じ宝箱は何度調べても同じ結果(決定的)', isSilly('stage5-chest-2-3', 5) === isSilly('stage5-chest-2-3', 5));
  let sillyCount = 0;
  let mimicCount = 0;
  let subsetOk = true;
  for (let s = 3; s <= 11; s++) {
    for (let i = 1; i <= 20; i++) {
      for (let j = 1; j <= 3; j++) {
        const id = `stage${s}-chest-${i}-${j}`;
        if (isSilly(id, s)) { sillyCount++; if (!isMimic(id, s)) subsetOk = false; }
        if (isMimic(id, s)) mimicCount++;
      }
    }
  }
  check('判定: あほなミミックが1つ以上ある(サンプル540箱)', sillyCount > 0, `silly=${sillyCount}`);
  check('判定: あほなミミックは必ずミミックでもある(部分集合)', subsetOk);
  check('判定: あほなミミックはミミックより少ない(1/3くらい)', sillyCount > 0 && mimicCount > sillyCount, `silly=${sillyCount} mimic=${mimicCount}`);
  check('判定: ステージ2では出ない', !isSilly('stage2-chest-1-1', 2) && !isMimic('stage2-chest-1-1', 2));
  check('判定: ステージ12では出ない(専用の偽宝箱のため)', !isSilly('stage12-chest-1-1', 12));
  check('判定: 宝箱らしくないidでは出ない', !isSilly('stage5-chest-x', 5) && !isSilly('stage5-other-1', 5));
  check('判定: id無し・ステージ無しでは出ない', !isSilly(null, 5) && !isSilly('stage5-chest-1-1', null));
}

// ---------- 宝箱の分岐 ----------
console.log('--- 宝箱の分岐 ---');
{
  const spawnChestFn = extractFunction(mazeSrc, 'function spawnChest(');
  check('spawnChest: あほなミミックの判定が普通のミミックより先',
    spawnChestFn.indexOf('isSillyMimicChestId') !== -1
    && spawnChestFn.indexOf('isSillyMimicChestId') < spawnChestFn.indexOf('isMimicChestId'));
  check('spawnChest: ミミック化はブロンズだけ(金・銀・ボスの金は対象外)',
    /rarity === 'bronze' && isSillyMimicChestId/.test(spawnChestFn)
    && /rarity === 'bronze' && isMimicChestId/.test(spawnChestFn));
  const sillyChestFn = extractFunction(mazeSrc, 'function spawnSillyMimicChest');
  check('あほなミミックの宝箱: マーカーが普通のミミックと同じピンク(0xff5b75・見た目で区別できない)',
    sillyChestFn.includes('0xff5b75'));
  check('あほなミミックの宝箱: isMimic と isSillyMimic の両方が立つ',
    sillyChestFn.includes('isMimic: true, isSillyMimic: true'));
  check('あほなミミックの宝箱: 開封済みなら出さない', sillyChestFn.includes('openedChestIds.has(id)'));
}

// ---------- 宝箱を開けたとき ----------
console.log('--- 宝箱を開けたとき ---');
{
  const openFn = extractFunction(mazeSrc, 'function openChest(');
  check('openChest: あほなミミックの分岐がある', openFn.includes('chest.isSillyMimic'));
  check('openChest: セリフは「あ、バレた！」', openFn.includes('あ、バレた'));
  check('openChest: あほなミミックは spawnSillyMimic で出す', openFn.includes('spawnSillyMimic'));
  check('openChest: 会話モーダルではなくトーストで出す(読んでいる間に逃げられないように)', openFn.includes("window.showToast") && openFn.includes('あ、バレた'));
  check('openChest: 普通のミミックのセリフは変わらない', openFn.includes('ギギギ……その宝箱、動いた！？ ミミックだ！'));
  check('openChest: あほなミミックも開封済みとして保存する',
    openFn.indexOf('openedChestIds.add(chest.id)') < openFn.indexOf('chest.isSillyMimic'));
}

// ---------- フィールドの敵 ----------
console.log('--- フィールドの敵 ---');
class StubGroup {
  constructor() {
    this.children = [];
    this.scale = { set: (x, y, z) => { this.scaleVal = [x, y, z]; } };
    this.position = { set: (x, y, z) => { this.posVal = [x, y, z]; } };
    this.rotation = {};
    this.userData = {};
  }
  add(c) { this.children.push(c); }
}
class StubVector3 {
  constructor(x, y, z) { this.x = x || 0; this.y = y || 0; this.z = z || 0; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
{
  const markerCalls = [];
  const escapeCalls = [];
  const spawnRiseCalls = [];
  const enemies = [];
  const ctx = vm.createContext({
    window: {
      buildSillyMimic: () => new StubGroup(),
      getCharacterAccentColor: () => 0xff617a,
      enhanceCharacterModel: () => {},
      scene: { add: () => {} },
    },
    // 2026/12/16 追随(ループ12): 出現せり上がり beginEnemySpawnRise が土煙を
    // 作るため、Mesh 等のスタブも用意する。
    THREE: {
      Group: StubGroup, Vector3: StubVector3,
      Mesh: class { constructor() { this.position = { set: () => {} }; } },
      SphereGeometry: class {}, MeshBasicMaterial: class {},
    },
    Math, console,
    enemies,
    currentStageNo: 3,
    mazeSceneGeneration: 1,
    getMimicStatsForStage: () => ({ hp: 100, atk: 14 }),
    rollDisplayLevelForStage: () => 5,
    buildEnemyAlertMarker: (...args) => { markerCalls.push(args); return { visible: false }; },
    scheduleSillyMimicEscape: (...args) => { escapeCalls.push(args); },
    // 2026/12/16 追随(モーションloop12): spawnSillyMimic が追加出現のせり上がり
    // beginEnemySpawnRise(同じ maze-generate.ts 内の実物)を呼ぶようになった。
    // 実物は THREE の土煙メッシュ生成まで行うため、このハーネスでは呼び出しだけ
    // 記録するモックにする(出現の数値・逃走タイマーの検証は従来どおり)。
    beginEnemySpawnRise: (...args) => { spawnRiseCalls.push(args); },
  });
  const fn = extractFunction(mazeSrc, 'function spawnSillyMimic(');
  // 2026/12/03 追加(dg): spawnSillyMimic は手足の方針を付ける関数(applyFieldLimbPolicy)に
  // 依存しているので、抜き出して実行するときは一緒に抜き出す。
  const applyFn = extractFunction(mazeSrc, 'function applyFieldLimbPolicy');
  // 2026/12/16 マージ統合: ループ13側は実物の beginEnemySpawnRise を一緒に
  // 抜き出していたが、それだと上の記録モックを覆ってしまい呼び出し確認が
  // できない。main側の記録モックで「その敵に付く」ことを確認する形に統一し、
  // 土煙生成用の THREE スタブは残す。
  const spawn = runJsIn(ctx, applyFn + '\n' + fn + '\nconst SILLY_MIMIC_HP_RATIO = 0.4;\nconst SILLY_MIMIC_ATK_RATIO = 0.3;\nconst SILLY_MIMIC_COIN_MULT = 3;', 'maze-generate.ts', 'spawnSillyMimic');
  spawn(2, -3);
  const e = enemies[0];
  check('出現: 敵が1体だけ出る', enemies.length === 1);
  check('出現: 名前が「あほなミミック」', e && e.type.name === 'あほなミミック');
  check('出現: HPは普通のミミックの40%(100→40)', e && e.type.baseHp === 40 && e.hp === 40 && e.maxHp === 40);
  check('出現: こうげきは普通のミミックの30%(14→4)', e && e.type.atk === 4);
  check('出現: 闇属性・捕獲不可は普通のミミックと同じ', e && e.type.element === 'dark' && e.type.uncatchable === true && e.type.catchMod === 0);
  check('出現: ガードボスではない(追跡・逃げの対象になる)', e && e.isGuardBoss === false);
  check('出現: 見つけると逃げる(fleeWhenSpotted)', e && e.fleeWhenSpotted === true);
  check('出現: 逃げ足は値引きシールより遅め(1.15・プレイヤーより遅い)', e && e.fleeSpeedMult === 1.15);
  check('出現: 倒したときのコイン倍率が3倍(rewardCoinMult)', e && e.rewardCoinMult === 3);
  check('出現: isMimic と isSillyMimic の両方が立つ', e && e.isMimic === true && e.isSillyMimic === true);
  check('出現: 技は弱い「あわててかみつく」(dmgMult 0.5)', e && e.type.moveName === 'あわててかみつく'
    && e.type.skillProfile && e.type.skillProfile.name === 'あわててかみつく' && e.type.skillProfile.dmgMult === 0.5);
  check('出現: 頭上に「？」マーカー(水色 0x7dd7ff)', markerCalls.length === 1
    && markerCalls[0][0] === true && markerCalls[0][1] === '?' && markerCalls[0][2] === 0x7dd7ff);
  check('出現: 逃走タイマーが仕掛けられる', escapeCalls.length === 1 && escapeCalls[0][0] === e && escapeCalls[0][1] === 1);
  check('出現: せり上がり演出(beginEnemySpawnRise)がその敵に付く', spawnRiseCalls.length === 1 && spawnRiseCalls[0][0] === e);
}

// ---------- 逃走タイマー ----------
console.log('--- 逃走タイマー ---');
{
  function runEscapeScenario(setup) {
    const timers = [];
    const toasts = [];
    const fadeOutCalls = [];
    const win = {
      coins: 100,
      showToast: (m) => { toasts.push(m); },
      SFX: { coin: () => {} },
      updateCurrencyUI: () => {},
      scene: { remove: () => {} },
      battleState: null,
    };
    const ctx = vm.createContext({
      window: win, Math, console,
      mazeSceneGeneration: 1,
      currentMapMode: 'stage',
      currentStageNo: 3,
      getSillyMimicEscapeCoins: () => 50,
      // 2026/12/16 追随(モーションloop12): 逃走時の消失が即時 scene.remove から
      // beginEnemyMeshFadeOut(同じ maze-generate.ts 内の実物)によるフェードに
      // なった。実物は素材の透明度を触るため、呼び出しだけ記録するモックにする。
      beginEnemyMeshFadeOut: (mesh) => { fadeOutCalls.push(mesh); },
      setTimeout: (cb, ms) => { timers.push({ cb, ms }); return timers.length; },
      // 2026/12/16 追随(ループ13): 逃走タイマーは縦持ち保留付き
      // schedulePortraitHeldTimeout 経由になった。縦持ちでない前提で
      // そのまま setTimeout へ委ね、待ち時間(9000ms)を確認する。
      schedulePortraitHeldTimeout: (cb, ms) => { timers.push({ cb, ms }); return { cancel: () => {} }; },
      // 2026/12/16 マージ統合: ループ13側にも beginEnemyMeshFadeOut の
      // 何もしないモックがあったが、後勝ちで上の記録モックを覆ってしまうため
      // 記録モック側に統一した(フェード退場の確認は上のチェックで行う)。
    });
    const fn = extractFunction(mazeSrc, 'function scheduleSillyMimicEscape');
    const schedule = runJsIn(ctx, fn + '\nconst SILLY_MIMIC_ESCAPE_MS = 9000;', 'maze-generate.ts', 'scheduleSillyMimicEscape');
    const enemy = { alive: true, mesh: { id: 1 } };
    schedule(enemy, 1);
    setup(ctx, win, enemy, timers);
    timers[0].cb();
    return { ctx, win, enemy, timers, toasts, fadeOutCalls };
  }
  {
    const { win, enemy, timers, toasts, fadeOutCalls } = runEscapeScenario(() => {});
    check('逃走: 9秒で逃げる(最初のタイマーは9000ms)', timers[0].ms === 9000);
    check('逃走: 敵が消える(alive=false)', enemy.alive === false);
    check('逃走: メッシュはフェードで消える(beginEnemyMeshFadeOut)', fadeOutCalls.length === 1 && fadeOutCalls[0] === enemy.mesh);
    check('逃走: コインが入る(+50)', win.coins === 150);
    check('逃走: トーストでコイン額が出る', toasts.length === 1 && toasts[0].includes('逃げていった') && toasts[0].includes('コイン +50'));
  }
  {
    const { win, enemy, timers } = runEscapeScenario((ctx, w) => { w.battleState = {}; });
    check('逃走: 戦闘中は逃げない(再確認のタイマーが仕掛かる)', timers.length === 2 && timers[1].ms === 2000 && enemy.alive === true && win.coins === 100);
    const second = timers[1];
    win.battleState = null;
    second.cb();
    check('逃走: 戦闘が終われば逃げる', enemy.alive === false && win.coins === 150);
  }
  {
    const { win, enemy } = runEscapeScenario((ctx, w, en) => { en.alive = false; });
    check('逃走: 倒された後は何もしない', win.coins === 100 && enemy.alive === false);
  }
  {
    const { win } = runEscapeScenario((ctx) => { ctx.mazeSceneGeneration = 2; });
    check('逃走: ステージを離れた後は何もしない', win.coins === 100);
  }
  {
    const { win } = runEscapeScenario((ctx) => { ctx.currentMapMode = 'island'; });
    check('逃走: ステージ以外では何もしない', win.coins === 100);
  }
}

// ---------- マーカー ----------
console.log('--- マーカー ---');
function makeRecordingCtx() {
  const rec = { texts: [] };
  const ctx = {
    clearRect() {}, fillText(t) { rec.texts.push(t); },
    set fillStyle(v) {}, get fillStyle() { return ''; },
    set font(v) {}, get font() { return ''; },
    textAlign: '', textBaseline: '',
  };
  return { ctx, rec };
}
function runMarker(...args) {
  const { ctx, rec } = makeRecordingCtx();
  const made = { canvas: { width: 0, height: 0, getContext: () => ctx }, rec };
  const materials = [];
  const sprites = [];
  class StubSprite {
    constructor(mat) { this.material = mat; this.scale = { set: () => {} }; this.position = {}; this.visible = false; sprites.push(this); }
  }
  class StubSpriteMaterial { constructor(o) { this.opts = o; materials.push(this); } }
  class StubCanvasTexture { constructor(c) { this.canvas = c; } }
  const vctx = vm.createContext({
    document: { createElement: () => made.canvas },
    THREE: { Sprite: StubSprite, SpriteMaterial: StubSpriteMaterial, CanvasTexture: StubCanvasTexture },
    console,
  });
  const fn = extractFunction(mazeSrc, 'function buildEnemyAlertMarker');
  const build = runJsIn(vctx, fn, 'maze-generate.ts', 'buildEnemyAlertMarker');
  const marker = build(...args);
  return { marker, rec, materials };
}
{
  const { rec, materials } = runMarker();
  check('マーカー: 既定は「！」(従来どおり)', rec.texts[0] === '!');
  check('マーカー: 既定の色は赤(0xff2020・従来どおり)', materials[0].opts.color === 0xff2020);
}
{
  const { rec, materials } = runMarker(true);
  check('マーカー: ボスは赤(0xff5050・従来どおり)', rec.texts[0] === '!' && materials[0].opts.color === 0xff5050);
}
{
  const { rec, materials } = runMarker(true, '?', 0x7dd7ff);
  check('マーカー: あほなミミックは「？」の水色', rec.texts[0] === '?' && materials[0].opts.color === 0x7dd7ff);
}

// ---------- モデル ----------
console.log('--- モデル ---');
{
  const fn = extractFunction(modelSrc, 'function buildSillyMimic');
  check('モデル: buildSillyMimic がある', !!fn);
  check('モデル: 宝箱が土台(buildChest)', fn && fn.includes('buildChest()'));
  check('モデル: 口と歯がある(普通のミミックと同じ)', fn && fn.includes('mouth') && fn.includes('tooth'));
  check('モデル: 目がちぐはぐ(左0.11・右0.05)', fn && fn.includes('0.11') && fn.includes('0.05'));
  check('モデル: 舌を出している(ピンク 0xff8fb0)', fn && fn.includes('0xff8fb0') && fn.includes('tongue'));
  check('モデル: 汗マークがある(水色 0x7dd7ff)', fn && fn.includes('0x7dd7ff') && fn.includes('sweat'));
  check('モデル: 普通のミミックの目は左右同じ大きさのまま', (() => {
    const normal = extractFunction(modelSrc, 'function buildStage12Mimic');
    return normal && normal.includes('0.07, 8, 8');
  })());
}

// ---------- 戦闘側(撃破報酬) ----------
console.log('--- 戦闘側 ---');
check('撃破時のログが2か所ともあほなミミック対応(コインをたくさん持っていた)',
  (battleSrc.match(/あほなミミックは コインを たくさん 持っていた/g) || []).length === 2);
check('撃破時のコイン倍率は既存の rewardCoinMult の仕組み(3倍は敵側で指定)',
  battleSrc.includes('(e as any).rewardCoinMult'));
check('BattleEnemy の型に isSillyMimic がある', sceneSrc.includes('isSillyMimic?: boolean'));
check('MazeChest の型に isSillyMimic がある', renderSrc.includes('isSillyMimic?: boolean'));

// ---------- チェーン ----------
console.log('--- チェーン ---');
check('npm test のチェーンに新しいテストが追加されている', packageJson.includes('test/test_silly_mimic.js'));

if (failed > 0) { console.error(`\nあほなミミックのテスト: ${failed}件の失敗`); process.exit(1); }
console.log('\nあほなミミックのテスト: all passed');
