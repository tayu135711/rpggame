// test_battle_arena.js — 戦闘の舞台(アリーナ)を立体的にする(D)の確認
// 2026-12-02: (1)中景のアリーナ要素(敵の列の後ろに 3〜5個)、
// (2)地面の薄い石の円形の台、(3)上からの光の筋。
// 既存の空・地面・ライトの色や、遠景の6個は変えないこと。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const sceneSrc = fs.readFileSync(path.join(root, 'js/battle-scene.ts'), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('ok - ' + name); }
  else { fail++; console.log('FAIL - ' + name); }
}

function countOccurrences(text, needle) {
  return text.split(needle).length - 1;
}

/** const 名の直後のオブジェクトリテラルを抜き出して評価する(型注釈は含まない部分だけを抜く) */
function extractObjectLiteral(text, constName) {
  const idx = text.indexOf(constName);
  if (idx < 0) return null;
  const eqIdx = text.indexOf('=', idx);
  if (eqIdx < 0) return null;
  const braceStart = text.indexOf('{', eqIdx);
  if (braceStart < 0) return null;
  let depth = 0;
  for (let i = braceStart; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}') { depth--; if (depth === 0) return text.slice(braceStart, i + 1); }
  }
  return null;
}

/** const 名の直後の配列リテラルを抜き出して評価する */
function extractArrayLiteral(text, constName) {
  const idx = text.indexOf(constName);
  if (idx < 0) return null;
  const eqIdx = text.indexOf('=', idx);
  if (eqIdx < 0) return null;
  const bracketStart = text.indexOf('[', eqIdx);
  if (bracketStart < 0) return null;
  let depth = 0;
  for (let i = bracketStart; i < text.length; i++) {
    if (text[i] === '[') depth++;
    if (text[i] === ']') { depth--; if (depth === 0) return text.slice(bracketStart, i + 1); }
  }
  return null;
}

function evalObjectLiteral(literal) {
  if (!literal) return null;
  try { return (new Function('return (' + literal + ')'))(); }
  catch (e) { return null; }
}

// ---------- 1. 新しい関数がある ----------
check('populateBattleArenaMidground がある', sceneSrc.includes('function populateBattleArenaMidground('));
check('spawnBattleArenaPlatform がある', sceneSrc.includes('function spawnBattleArenaPlatform('));
check('spawnBattleLightShafts がある', sceneSrc.includes('function spawnBattleLightShafts('));
check('populateBattleArenaExtras がある', sceneSrc.includes('function populateBattleArenaExtras('));
check('buildArenaRockWall がある', sceneSrc.includes('function buildArenaRockWall('));
check('buildArenaPillar がある', sceneSrc.includes('function buildArenaPillar('));
check('buildArenaTorii がある', sceneSrc.includes('function buildArenaTorii('));
check('buildArenaCrystal がある', sceneSrc.includes('function buildArenaCrystal('));
check('buildArenaMidgroundElement がある', sceneSrc.includes('function buildArenaMidgroundElement('));
check('arenaMidgroundColors がある', sceneSrc.includes('function arenaMidgroundColors('));

// ---------- 2. 中景の組み合わせの表 ----------
const kindsLiteral = extractObjectLiteral(sceneSrc, 'const BATTLE_ARENA_MIDGROUND_KINDS');
check('中景の組み合わせの表がある', !!kindsLiteral);
const kinds = evalObjectLiteral(kindsLiteral);
check('中景の表が評価できる', !!kinds);
const VALID_KINDS = new Set(['rockWall', 'pillar', 'torii', 'crystal', 'pineTree', 'leafyTree', 'rockCluster', 'cupcake', 'candyCane', 'mushroom']);
if (kinds) {
  for (let st = 1; st <= 13; st++) {
    const list = kinds[st];
    check(`ステージ${st}の中景が 3〜5個`, Array.isArray(list) && list.length >= 3 && list.length <= 5);
    check(`ステージ${st}の中景の種類が全部有効`, Array.isArray(list) && list.every((k) => VALID_KINDS.has(k)));
  }
  check('ステージ1の中景にカップケーキがある', (kinds[1] || []).includes('cupcake'));
  check('ステージ2の中景に鳥居がある', (kinds[2] || []).includes('torii'));
  check('ステージ9の中景が石柱だけ', (kinds[9] || []).length === 3 && (kinds[9] || []).every((k) => k === 'pillar'));
  check('ステージ10の中景に鳥居がある', (kinds[10] || []).includes('torii'));
  check('ステージ12の中景に松とキノコがある', (kinds[12] || []).includes('pineTree') && (kinds[12] || []).includes('mushroom'));
}
const defaultLiteral = extractArrayLiteral(sceneSrc, 'const BATTLE_ARENA_MIDGROUND_DEFAULT');
const defaultKinds = evalObjectLiteral(defaultLiteral);
check('中景の既定の組み合わせがある', Array.isArray(defaultKinds) && defaultKinds.length === 3);

// ---------- 3. 中景の配置(敵の列の後ろ、遠景の前) ----------
// 敵の列は z=-2.2〜-2.9、遠景は dist 9〜13(z≈-10.5〜-14.5)。中景はその間(z=-4.2〜-6.2)。
check('中景の z が -4.9〜-6.9(敵の後列より奥)', sceneSrc.includes('let z = -4.9 - random() * 2.0;'));
check('龍(16)の中景は中央を空けて奥へ逃がす', sceneSrc.includes('stageNo === 16') && sceneSrc.includes('z = -6.4 - random() * 1.2;'));
check('中景の x が -3.1〜3.1 に広がる', sceneSrc.includes('-3.1 + (6.2 * i) / (count - 1)'));
check('中景は遠景とは別の乱数の種を使う', sceneSrc.includes('createBattleBackgroundRandom(stageNo + 1000)'));
check('中景は影を落とさない', (() => {
  const fn = sceneSrc.slice(sceneSrc.indexOf('function populateBattleArenaMidground('));
  const body = fn.slice(0, fn.indexOf('\n}\n') + 3);
  return body.includes('o.castShadow = false; o.receiveShadow = false;');
})());
check('中景は battleBgGroup に入る', (() => {
  const fn = sceneSrc.slice(sceneSrc.indexOf('function populateBattleArenaMidground('));
  const body = fn.slice(0, fn.indexOf('\n}\n') + 3);
  return body.includes('battleBgGroup.add(obj);');
})());
check('中景の大きさは遠景の 1.5〜2倍くらい(木・岩 1.8〜2.0、カップケーキ 2.4)', sceneSrc.includes('pineTree: 2.0') && sceneSrc.includes('cupcake: 2.4') && sceneSrc.includes('rockCluster: 1.8'));

// ---------- 4. 地面の台 ----------
check('台は半径 3.5・高さ 0.06 の円柱', sceneSrc.includes('new THREE.CylinderGeometry(3.5, 3.6, 0.06, 48)'));
check('台は味方と敵の列の中間(z=-1.3)に置く', sceneSrc.includes('platform.position.set(0, 0.03, -1.3)'));
check('台の色は地面より少し濃い(0.82倍)', sceneSrc.includes('base.multiplyScalar(0.82)'));
check('台の縁のリングは無い(2026/12/16 足元の輪っか全削除)', !sceneSrc.includes('new THREE.TorusGeometry(3.5, 0.035, 8, 48)'));
check('台は battleBgGroup に入る', (() => {
  const fn = sceneSrc.slice(sceneSrc.indexOf('function spawnBattleArenaPlatform('));
  const body = fn.slice(0, fn.indexOf('\n}\n') + 3);
  return body.includes('battleBgGroup.add(platform);');
})());
check('台は STAGE_BG_IMAGES のステージでも不透明で置く(条件分岐なし)', (() => {
  const fn = sceneSrc.slice(sceneSrc.indexOf('function spawnBattleArenaPlatform('));
  const body = fn.slice(0, fn.indexOf('\n}\n') + 3);
  return !body.includes('STAGE_BG_IMAGES') && !body.includes('bgImageUrl');
})());

// ---------- 5. 光の筋 ----------
const shaftLiteral = extractObjectLiteral(sceneSrc, 'const BATTLE_LIGHT_SHAFT_CONFIG');
check('光の筋のステージごとの設定がある', !!shaftLiteral);
const shaftCfg = evalObjectLiteral(shaftLiteral);
check('光の筋の設定が評価できる', !!shaftCfg);
if (shaftCfg) {
  [7, 10, 11, 12].forEach((st) => {
    check(`ステージ${st}の光の筋は目立つ(3本以上・不透明度 0.12以上)`, shaftCfg[st] && shaftCfg[st].count >= 3 && shaftCfg[st].opacity >= 0.12);
  });
}
const shaftDefaultLiteral = extractObjectLiteral(sceneSrc, 'const BATTLE_LIGHT_SHAFT_DEFAULT');
const shaftDefault = evalObjectLiteral(shaftDefaultLiteral);
check('光の筋の既定は 2本・不透明度 0.07', shaftDefault && shaftDefault.count === 2 && shaftDefault.opacity === 0.07);
check('光の筋は半透明の細長い平面', sceneSrc.includes('new THREE.PlaneGeometry(width, 5.5)') && sceneSrc.includes('transparent: true'));
check('光の筋は斜めに傾ける', sceneSrc.includes('shaft.rotation.z = 0.3 + random() * 0.15;'));
check('光の筋は battleBgGroup に入る', (() => {
  const fn = sceneSrc.slice(sceneSrc.indexOf('function spawnBattleLightShafts('));
  const body = fn.slice(0, fn.indexOf('\n}\n') + 3);
  return body.includes('battleBgGroup.add(shaft);');
})());

// ---------- 6. 呼び出し(両方の経路) ----------
check('populateBattleArenaExtras が 2か所から呼ばれる(画像経路と通常経路)', countOccurrences(sceneSrc, 'populateBattleArenaExtras(currentStage);') === 2);
check('populateBattleArenaExtras が中景・台・光の筋をまとめて呼ぶ', (() => {
  const fn = sceneSrc.slice(sceneSrc.indexOf('function populateBattleArenaExtras('));
  const body = fn.slice(0, fn.indexOf('\n}\n') + 3);
  return body.includes('populateBattleArenaMidground(stageNo);') && body.includes('spawnBattleArenaPlatform(stageNo);') && body.includes('spawnBattleLightShafts(stageNo);');
})());
check('画像経路でもアリーナ要素を置く', (() => {
  const fn = sceneSrc.slice(sceneSrc.indexOf('function updateBattleBackground('));
  // 2026/12/03 修正: 背景キャッシュのヒット側にも battleBgImageToken++ が入ったため、
  // 「最初の battleBgImageToken++ まで」という切り出しでは画像経路に届かなくなった。
  // 画像経路そのもの(applyBattleBgImage の呼び出し〜直後の return)を切り出して確認する。
  const imgStart = fn.indexOf('applyBattleBgImage(currentStage, bgImageUrl);');
  if (imgStart < 0) return false;
  const imgPath = fn.slice(imgStart, fn.indexOf('return;', imgStart));
  return imgPath.includes('populateBattleArenaExtras(currentStage);');
})());

// ---------- 7. 既存の空・地面・ライト・遠景は変わっていない ----------
// STAGE_SKY_THEMES の色を spot check
check('ステージ1の空の色が変わっていない', sceneSrc.includes("1:  { skyTop: '#ffd9ec', skyHorizon: '#ff5f9e'"));
check('ステージ7の地面の色が変わっていない', sceneSrc.includes("groundInner: '#7a2a12', groundOuter: '#2a0e08'"));
check('ステージ11の地面の不透明度が変わっていない', sceneSrc.includes('groundOpacity: 0.15'));
check('getStageSkyTheme が残っている', sceneSrc.includes('function getStageSkyTheme(stageNo: number): StageSkyTheme'));
check('populateBattleBgDecorations が残っている(遠景 6個・dist 9〜13)', sceneSrc.includes('const count = 6;') && sceneSrc.includes('const dist  = 9 + random() * 4;'));
check('applyBattleBgImage が残っている', sceneSrc.includes('function applyBattleBgImage('));
check('buildBattleSkyLandmark が残っている', sceneSrc.includes('function buildBattleSkyLandmark('));
check('浮遊光点(spawnBattleBgWisps)が残っている', sceneSrc.includes('function spawnBattleBgWisps('));
check('中景の色は STAGE_SKY_THEMES から取る', sceneSrc.includes('const theme = getStageSkyTheme(stageNo);') && sceneSrc.includes('function arenaMidgroundColors('));

// ---------- 8. 味方・敵の列・カメラは変えていない ----------
check('味方の z 位置は変わっていない', sceneSrc.includes('const ALLY_BATTLE_Z = -0.1;'));
check('敵の列は新しい位置(単体 z=-2.9)', sceneSrc.includes('if (count <= 1) return [{ x: 0, z: -2.9 }];'));
check('STAGE_BG_IMAGES は空(2026/12/08 出どころ不明の画像を削除)', sceneSrc.includes('const STAGE_BG_IMAGES: Record<number, string> = {};') && !sceneSrc.includes('BB_entrance001'));

// ---------- 9. 実行チェック: 要素ビルダーをスタブ付きで動かす ----------
// THREE の最小スタブ
class StubV3 {
  constructor(x, y, z) { this.x = x || 0; this.y = y || 0; this.z = z || 0; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class StubColor {
  constructor(v) { this.v = typeof v === 'string' ? parseInt(v.replace('#', ''), 16) : (v || 0); }
  getHex() { return this.v; }
  multiplyScalar(s) { this.v = Math.round(this.v * s); return this; }
}
class StubMesh {
  constructor(geo, mat) { this.geometry = geo; this.material = mat; this.position = new StubV3(); this.rotation = new StubV3(); this.scale = new StubV3(1, 1, 1); this.castShadow = false; this.receiveShadow = false; }
}
class StubGroup {
  constructor() { this.children = []; this.position = new StubV3(); this.rotation = new StubV3(); this.scale = new StubV3(1, 1, 1); }
  add(o) { this.children.push(o); return this; }
  traverse(fn) { fn(this); this.children.forEach((c) => { if (c.traverse) c.traverse(fn); else fn(c); }); }
}
const StubTHREE = {
  Group: StubGroup, Mesh: StubMesh, Color: StubColor, Vector3: StubV3,
  BoxGeometry: class { constructor(...a) { this.a = a; } },
  CylinderGeometry: class { constructor(...a) { this.a = a; } },
  OctahedronGeometry: class { constructor(...a) { this.a = a; } },
  PlaneGeometry: class { constructor(...a) { this.a = a; } },
  TorusGeometry: class { constructor(...a) { this.a = a; } },
  MeshStandardMaterial: class { constructor(o) { this.o = o; } },
  MeshBasicMaterial: class { constructor(o) { this.o = o; } },
};

/** 関数を抜き出し、シグネチャの型注釈だけを剥がして new Function で動かせる形にする */
function extractRunnableFunction(text, signature, params) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  const body = lines.slice(start, end + 1).join('\n');
  // 引数リストの閉じかっこを見つけ、そのあとの戻り値の型注釈を飛ばして、本体の開始 { を探す
  const parenStart = body.indexOf('(');
  let depth = 0, parenEnd = -1;
  for (let i = parenStart; i < body.length; i++) {
    if (body[i] === '(') depth++;
    if (body[i] === ')') { depth--; if (depth === 0) { parenEnd = i; break; } }
  }
  if (parenEnd < 0) return null;
  let i = parenEnd + 1;
  while (body[i] === ' ' || body[i] === '\n' || body[i] === '\t') i++;
  if (body[i] === ':') {
    i++;
    while (body[i] === ' ' || body[i] === '\n' || body[i] === '\t') i++;
    if (body[i] === '{') {
      // インラインのオブジェクト型注釈を飛ばす
      let d = 0;
      for (; i < body.length; i++) {
        if (body[i] === '{') d++;
        if (body[i] === '}') { d--; if (d === 0) { i++; break; } }
      }
    } else {
      // 単純な型名(StageSkyTheme / any / () => number など)を飛ばす
      while (body[i] !== '{' && i < body.length) i++;
    }
  }
  const braceIdx = body.indexOf('{', i);
  if (braceIdx < 0) return null;
  const fnName = signature.replace('function ', '').replace('(', '');
  const rest = body.slice(braceIdx);
  return 'function ' + fnName + '(' + params + ') ' + rest;
}

function runFunction(fnText, argNames, args) {
  const fn = new Function(...argNames, fnText + '\nreturn ' + fnText.match(/function (\w+)/)[1] + ';');
  return fn(...args);
}

const rockWallFn = extractRunnableFunction(sceneSrc, 'function buildArenaRockWall(', 'colorHex');
const pillarFn = extractRunnableFunction(sceneSrc, 'function buildArenaPillar(', 'colorHex');
const toriiFn = extractRunnableFunction(sceneSrc, 'function buildArenaTorii(', 'colorHex');
const crystalFn = extractRunnableFunction(sceneSrc, 'function buildArenaCrystal(', 'colorHex');
check('岩壁ビルダーを動かせる', !!rockWallFn && !!pillarFn && !!toriiFn && !!crystalFn);
if (rockWallFn && pillarFn && toriiFn && crystalFn) {
  const wall = runFunction(rockWallFn, ['THREE'], [StubTHREE])(0x888888);
  check('岩壁は 3個の箱からなる', wall && wall.children.length === 3);
  const pillar = runFunction(pillarFn, ['THREE'], [StubTHREE])(0xd8d0c0);
  check('石柱は 3個のパーツからなる(台座・柱・柱頭)', pillar && pillar.children.length === 3);
  const torii = runFunction(toriiFn, ['THREE'], [StubTHREE])(0xc8402a);
  check('鳥居は 4個のパーツからなる(柱2本・横木2本)', torii && torii.children.length === 4);
  const crystal = runFunction(crystalFn, ['THREE'], [StubTHREE])(0xff7a2a);
  check('結晶は 2個の八面体からなる', crystal && crystal.children.length === 2);
  check('結晶は光る(Emissive 付き)', crystal && crystal.children[0] && crystal.children[0].material && crystal.children[0].material.o && crystal.children[0].material.o.emissive === 0xff7a2a);
}

// 中景の色の決定を動かす(getStageSkyTheme + 表を引数で渡す)
const skyThemes = evalObjectLiteral(extractObjectLiteral(sceneSrc, 'const STAGE_SKY_THEMES'));
const skyDefault = evalObjectLiteral(extractObjectLiteral(sceneSrc, 'const STAGE_SKY_THEME_DEFAULT'));
const skyThemeFn = extractRunnableFunction(sceneSrc, 'function getStageSkyTheme(', 'stageNo');
check('getStageSkyTheme を動かせる', !!skyThemeFn && !!skyThemes && !!skyDefault);
if (skyThemeFn && skyThemes && skyDefault) {
  const getTheme = runFunction(skyThemeFn, ['STAGE_SKY_THEMES', 'STAGE_SKY_THEME_DEFAULT'], [skyThemes, skyDefault]);
  check('ステージ7の地面の色が取れる', getTheme(7).groundInner === '#7a2a12');
  check('表に無いステージは既定のテーマになる', getTheme(99).groundInner === '#e8ecef');
  check('イベント105にも専用テーマがある(既定の灰色に落ちない)', getTheme(105).groundInner === '#bfe0d2');
  check('イベント101〜105の中景と光輪色がある',
    [101,102,103,104,105].every(n => sceneSrc.includes(n + ': [')) && sceneSrc.includes('105: 0xbdeeff'));
  const colorsFn = extractRunnableFunction(sceneSrc, 'function arenaMidgroundColors(', 'stageNo');
  check('arenaMidgroundColors を動かせる', !!colorsFn);
  if (colorsFn) {
    const getColors = runFunction(colorsFn, ['getStageSkyTheme'], [getTheme]);
    check('ステージ7の結晶は燃える橙', getColors(7).crystal === 0xff7a2a);
    check('ステージ11の結晶は明るい紫', getColors(11).crystal === 0x9a6ae8);
    check('ステージ2の木は松の色', getColors(2).leaf === 0x3a6a2e);
    check('ステージ5の結晶は紫', getColors(5).crystal === 0xb48ae8);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
