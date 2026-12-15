/**
 * test/test_weather_time.js — 天気と時間帯(大) (2026/12/03 zip dk 追加)
 * 1) ゲーム内時計: Asia/Tokyo の時刻から 朝(5-10)・昼(10-18)・夜(18-5) を決める。
 * 2) 天気: 日付のハッシュで決める(1日中同じ)。雨20%・くもり30%・晴れ50%。
 * 3) 雰囲気: 夜は暗くなるが下限あり(hemi 0.52・sun 0.3)。雨・くもりでも少し暗くなる。
 * 4) 天気の効果: 晴れ=移動1.05倍、くもり=移動0.95倍・敵の視界0.8倍、雨=移動0.9倍・視界0.9倍・釣りがしやすい。
 * 5) 夜だけの内容: 闇属性の敵が出やすい、夜の釣り場(レアな魚が出やすい)、夜の宝箱(ふつうの宝箱。2026/12/06 格下げ)、ホタル+街灯。
 * 6) 時刻の統一: 島の発見物も Asia/Tokyo に統一。
 * 実行方法: node test/test_weather_time.js
 * weather-time.ts を丸ごと vm で動かす(純粋関数はそのまま、描画まわりは THREE のスタブで)。
 * maze-generate.ts / island-fishing.ts / island-discovery.ts からは関数を抜き出して vm で動かす。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const weatherSrc = fs.readFileSync(path.join(root, 'js', 'weather-time.ts'), 'utf8').replace(/\r\n/g, '\n');
const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');
const renderSrc = fs.readFileSync(path.join(root, 'js', 'maze-render.ts'), 'utf8').replace(/\r\n/g, '\n');
const fishingSrc = fs.readFileSync(path.join(root, 'js', 'island-fishing.ts'), 'utf8').replace(/\r\n/g, '\n');
const discoverySrc = fs.readFileSync(path.join(root, 'js', 'island-discovery.ts'), 'utf8').replace(/\r\n/g, '\n');
const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8').replace(/\r\n/g, '\n');
const islandStageSrc = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
const mainTsSrc = fs.readFileSync(path.join(root, 'src', 'main.ts'), 'utf8');
const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const packageJson = fs.readFileSync(path.join(root, 'package.json'), 'utf8');

let failed = 0;
let passed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
function approx(a, b, eps) { return Math.abs(a - b) <= (eps || 0.001); }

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

function stripTs(code, file) {
  return transformSync(path.join(root, 'js', file), code).code;
}

// ---------- THREE のスタブ ----------
class StubColor {
  constructor(hex) { this.hex = hex; }
  getHex() { return this.hex; }
  setHex(h) { this.hex = h; }
}
class StubBufferAttribute {
  constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.needsUpdate = false; }
}
class StubBufferGeometry {
  constructor() { this.attrs = {}; }
  setAttribute(name, attr) { this.attrs[name] = attr; }
  getAttribute(name) { return this.attrs[name]; }
}
class StubMaterial {
  constructor(o) {
    o = o || {};
    this.color = new StubColor(typeof o.color === 'number' ? o.color : 0xffffff);
    this.opacity = (typeof o.opacity === 'number') ? o.opacity : 1;
    this.transparent = !!o.transparent;
    this.size = o.size;
    this.depthWrite = o.depthWrite;
  }
}
class StubMesh {
  constructor(geo, mat) {
    this.geometry = geo; this.material = mat;
    this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.rotation = { x: 0, y: 0, z: 0 };
    this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.castShadow = false; this.visible = true; this.userData = {};
  }
}
class StubPoints {
  constructor(geo, mat) {
    this.geometry = geo; this.material = mat;
    this.visible = true; this.frustumCulled = true; this.userData = {};
  }
}
class StubGroup {
  constructor() {
    this.children = [];
    this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.rotation = { x: 0, y: 0, z: 0 };
    this.scale = { x: 1, y: 1, z: 1 };
    this.visible = true; this.userData = {};
  }
  add(child) { this.children.push(child); return this; }
}
function makeSceneStub() {
  const scene = {
    children: [],
    fog: { color: new StubColor(0x8fd0e8), near: 30, far: 70 },
    background: new StubColor(0x8fd0e8),
    add(obj) { this.children.push(obj); return this; },
    traverse(fn) {
      const walk = (o) => { fn(o); if (o.children) o.children.forEach(walk); };
      this.children.forEach(walk);
    },
  };
  return scene;
}
const THREEStub = {
  BufferGeometry: StubBufferGeometry,
  BufferAttribute: StubBufferAttribute,
  PointsMaterial: StubMaterial,
  Points: StubPoints,
  Mesh: StubMesh,
  Group: StubGroup,
  MeshStandardMaterial: StubMaterial,
  MeshBasicMaterial: StubMaterial,
  CylinderGeometry: class { constructor() { this.args = Array.from(arguments); } },
  ConeGeometry: class { constructor() { this.args = Array.from(arguments); } },
  SphereGeometry: class { constructor() { this.args = Array.from(arguments); } },
  Color: StubColor,
};

// ---------- weather-time.ts を丸ごと vm で動かす ----------
const weatherEl = { textContent: '' };
const ctx = {
  console,
  window: {},
  document: { getElementById: (id) => (id === 'island-weather-line' ? weatherEl : null) },
  THREE: THREEStub,
  performance: { now: () => 0 },
  Math,
  Intl,
  Date,
};
ctx.window.scene = makeSceneStub();
ctx.window.hemi = { intensity: 0.67, color: new StubColor(0xffffff), groundColor: new StubColor(0x556b2f) };
ctx.window.sun = { intensity: 0.55, color: new StubColor(0xfff6e0) };
ctx.window.camera = { position: { x: 0, y: 0, z: 0 } };
ctx.window.islandCamera = { position: { x: 0, y: 0, z: 0 } };
vm.createContext(ctx);
vm.runInContext(stripTs(weatherSrc, 'weather-time.ts'), ctx);
function wcall(expr) { return vm.runInContext(expr, ctx); }
// 時刻・天気をテスト用に固定する(モジュール内の関数を上書き)。
function setClock(hour, weather) {
  vm.runInContext(`getGameJstHour = () => ${hour}; getGameJstHourFloat = () => ${hour}; getTodayWeather = () => '${weather}';`, ctx);
}

console.log('-- JSTの時刻・日付 --');
check('JSTの時: 00:00Z は 9時', wcall(`getGameJstHour(new Date('2026-12-03T00:00:00Z'))`) === 9);
check('JSTの時: 15:00Z は 0時', wcall(`getGameJstHour(new Date('2026-12-02T15:00:00Z'))`) === 0);
check('JSTの時: 14:59Z は 23時', wcall(`getGameJstHour(new Date('2026-12-03T14:59:00Z'))`) === 23);
check('JSTの時: +09:00表記の 3時 は 3時', wcall(`getGameJstHour(new Date('2026-12-03T03:00:00+09:00'))`) === 3);
check('JSTの日付: 15:00Z は翌日の日付', wcall(`getGameDayKey(new Date('2026-12-02T15:00:00Z'))`) === '2026-12-03');
check('JSTの日付: 14:00Z は同じ日の日付', wcall(`getGameDayKey(new Date('2026-12-03T14:00:00Z'))`) === '2026-12-03');
check('JSTの日付: 2027-01-01 00:30 JST は 2027-01-01', wcall(`getGameDayKey(new Date('2027-01-01T00:30:00+09:00'))`) === '2027-01-01');

console.log('-- 時間帯の切り替え --');
check('朝: 5時 は morning', wcall(`getGameTimeSlot(new Date('2026-12-03T05:00:00+09:00'))`) === 'morning');
check('朝: 9時59分 は morning', wcall(`getGameTimeSlot(new Date('2026-12-03T09:59:00+09:00'))`) === 'morning');
check('昼: 10時 は day', wcall(`getGameTimeSlot(new Date('2026-12-03T10:00:00+09:00'))`) === 'day');
check('昼: 17時59分 は day', wcall(`getGameTimeSlot(new Date('2026-12-03T17:59:00+09:00'))`) === 'day');
check('夜: 18時 は evening', wcall(`getGameTimeSlot(new Date('2026-12-03T18:00:00+09:00'))`) === 'evening');
check('夜: 4時59分 は evening', wcall(`getGameTimeSlot(new Date('2026-12-03T04:59:00+09:00'))`) === 'evening');
check('夜: 0時 は evening', wcall(`getGameTimeSlot(new Date('2026-12-03T00:00:00+09:00'))`) === 'evening');
check('夜: 23時 は evening', wcall(`getGameTimeSlot(new Date('2026-12-03T23:00:00+09:00'))`) === 'evening');

console.log('-- 天気の決め方(日付のハッシュ) --');
check('天気: 同じ日は同じ天気', wcall(`getTodayWeather(new Date('2026-12-03T12:00:00+09:00'))`) === wcall(`getTodayWeather(new Date('2026-12-03T20:00:00+09:00'))`));
check('天気: 2026-12-03 は はれ', wcall(`getTodayWeather(new Date('2026-12-03T12:00:00+09:00'))`) === 'sunny');
check('天気: 2026-12-04 は あめ', wcall(`getTodayWeather(new Date('2026-12-04T12:00:00+09:00'))`) === 'rainy');
check('天気: 30日間で2種類以上の天気がでる', (() => {
  const kinds = new Set();
  for (let i = 0; i < 30; i++) kinds.add(wcall(`getTodayWeather(new Date(Date.UTC(2026, 11, ${1 + i}) + 12 * 3600 * 1000))`));
  return kinds.size >= 2;
})());
check('天気: 1年間の分布が 雨15-25%・くもり25-35%・晴れ45-55%', (() => {
  const counts = { sunny: 0, cloudy: 0, rainy: 0 };
  for (let i = 0; i < 365; i++) {
    const d = new Date(Date.UTC(2026, 0, 1) + i * 86400000);
    counts[wcall(`getTodayWeather(new Date(${d.getTime()}))`)]++;
  }
  return counts.rainy >= 55 && counts.rainy <= 92 && counts.cloudy >= 91 && counts.cloudy <= 128 && counts.sunny >= 164 && counts.sunny <= 201;
})());

console.log('-- 夜の深さ・朝の暖かさ --');
check('夜の深さ: 20時 は 1', wcall('getNightFactor(20)') === 1);
check('夜の深さ: 2時 は 1', wcall('getNightFactor(2)') === 1);
check('夜の深さ: 12時 は 0', wcall('getNightFactor(12)') === 0);
check('夜の深さ: 6時 は 0.5', approx(wcall('getNightFactor(6)'), 0.5));
check('夜の深さ: 17時 は 1/3', approx(wcall('getNightFactor(17)'), 1 / 3));
check('夜の深さ: 4時 は 1', wcall('getNightFactor(4)') === 1);
check('夜の深さ: 8時 は 0', wcall('getNightFactor(8)') === 0);
// 2026/12/03 修正(第1周QA): 4-8時と16-19時のランプが逆向きだった。境目で跳ばないことも見る。
check('夜の深さ: 5時 は 0.75', approx(wcall('getNightFactor(5)'), 0.75));
check('夜の深さ: 7時 は 0.25', approx(wcall('getNightFactor(7)'), 0.25));
check('夜の深さ: 16時 は 0', wcall('getNightFactor(16)') === 0);
check('夜の深さ: 18時 は 2/3', approx(wcall('getNightFactor(18)'), 2 / 3));
check('夜の深さ: 19時 は 1', wcall('getNightFactor(19)') === 1);
check('朝の暖かさ: 6時 は 0.5', approx(wcall('getMorningFactor(6)'), 0.5));
check('朝の暖かさ: 8時 は 0.5', approx(wcall('getMorningFactor(8)'), 0.5));
check('朝の暖かさ: 12時 は 0', wcall('getMorningFactor(12)') === 0);

console.log('-- 雰囲気の計算(純粋関数) --');
const baseExpr = `{ hemi: 0.67, sun: 0.55, hemiSky: 0xffffff, hemiGround: 0x556b2f, sunColor: 0xfff6e0, fog: 0x8fd0e8, fogNear: 30, fogFar: 70, bg: 0x8fd0e8 }`;
check('雰囲気: 昼・晴れ は元と変わらない', (() => {
  const t = wcall(`computeAtmosphereTarget(${baseExpr}, 'sunny', 12)`);
  return approx(t.hemi, 0.67) && approx(t.sun, 0.55) && t.fog === 0x8fd0e8 && t.nightFactor === 0;
})());
check('雰囲気: 夜 は hemi×0.68・sun×0.64(夕方の暗さ緩和)', (() => {
  const t = wcall(`computeAtmosphereTarget(${baseExpr}, 'sunny', 22)`);
  return approx(t.hemi, 0.52) && approx(t.sun, 0.55 * 0.64) && t.nightFactor === 1; // hemiは下限0.52
})());
check('雰囲気: 夜 は霧の色が紺色に寄る', (() => {
  const t = wcall(`computeAtmosphereTarget(${baseExpr}, 'sunny', 22)`);
  return t.fog !== 0x8fd0e8 && t.bg !== 0x8fd0e8;
})());
check('雰囲気: 暗いステージでも下限がある(hemi 0.52・sun 0.3)', (() => {
  const dark = `{ hemi: 0.5, sun: 0.3, hemiSky: 0xffffff, hemiGround: 0x556b2f, sunColor: 0xfff6e0, fog: 0x8fd0e8, fogNear: 30, fogFar: 70, bg: 0x8fd0e8 }`;
  const t = wcall(`computeAtmosphereTarget(${dark}, 'sunny', 22)`);
  return t.hemi === 0.52 && t.sun === 0.3;
})());
check('雰囲気: 雨の日 は昼でも暗くなる', (() => {
  const t = wcall(`computeAtmosphereTarget(${baseExpr}, 'rainy', 12)`);
  return t.hemi < 0.67 && t.sun < 0.55 && t.fogNear < 30;
})());
check('雰囲気: くもり は hemi×0.9・sun×0.75', (() => {
  const t = wcall(`computeAtmosphereTarget(${baseExpr}, 'cloudy', 12)`);
  return approx(t.hemi, 0.67 * 0.9) && approx(t.sun, 0.55 * 0.75);
})());
check('雰囲気: 朝 は太陽の色が暖色に寄る', (() => {
  const t = wcall(`computeAtmosphereTarget(${baseExpr}, 'sunny', 7)`);
  return t.sunColor !== 0xfff6e0;
})());
check('色の補間: 黒と白の中間は 0x808080', wcall('lerpColorHex(0x000000, 0xffffff, 0.5)') === 0x808080);
check('色の補間: t=0 は元の色', wcall('lerpColorHex(0x123456, 0xabcdef, 0)') === 0x123456);

console.log('-- 天気の効果 --');
check('移動速度: 晴れ は 1.05倍', wcall(`getWeatherMoveSpeedMult('sunny')`) === 1.05);
check('移動速度: くもり は 0.95倍', wcall(`getWeatherMoveSpeedMult('cloudy')`) === 0.95);
check('移動速度: 雨 は 0.9倍', wcall(`getWeatherMoveSpeedMult('rainy')`) === 0.9);
check('敵の視界: 晴れ は 1倍', wcall(`getWeatherVisionMult('sunny')`) === 1);
check('敵の視界: くもり は 0.8倍', wcall(`getWeatherVisionMult('cloudy')`) === 0.8);
check('敵の視界: 雨 は 0.9倍', wcall(`getWeatherVisionMult('rainy')`) === 0.9);
check('レアな魚: 晴れの昼 は 1倍', wcall(`getFishingRareWeightMult(new Date('2026-12-03T12:00:00+09:00'))`) === 1);
check('レアな魚: 雨の昼 は 2倍', wcall(`getFishingRareWeightMult(new Date('2026-12-04T12:00:00+09:00'))`) === 2);
check('レアな魚: 晴れの夜 は 2倍', wcall(`getFishingRareWeightMult(new Date('2026-12-03T20:00:00+09:00'))`) === 2);
check('レアな魚: 雨の夜 は 4倍', wcall(`getFishingRareWeightMult(new Date('2026-12-04T20:00:00+09:00'))`) === 4);

console.log('-- フィールドの雰囲気の適用 --');
setClock(22, 'sunny');
wcall('applyFieldAtmosphere()');
check('フィールド: 夜 は hemi・sun が暗くなる', approx(ctx.window.hemi.intensity, 0.52) && approx(ctx.window.sun.intensity, 0.55 * 0.64));
check('フィールド: 夜 は霧の色が変わる', ctx.window.scene.fog.color.getHex() !== 0x8fd0e8);
check('フィールド: 同じキーでは2回目は変わらない', (() => {
  ctx.window.hemi.intensity = 9;
  wcall('applyFieldAtmosphere()');
  return ctx.window.hemi.intensity === 9; // キーが同じなので上書きされない
})());
check('フィールド: シーンが切り替わると元を取り直す', (() => {
  ctx.mazeSceneGeneration = 2;
  ctx.window.hemi.intensity = 0.9; // ステージ11のような暗いステージの元の明るさ
  ctx.window.sun.intensity = 0.48;
  ctx.window.scene.fog.color.setHex(0x1a1a2e);
  wcall('applyFieldAtmosphere()');
  return approx(ctx.window.hemi.intensity, 0.9 * 0.68) && approx(ctx.window.sun.intensity, 0.48 * 0.64);
})());
check('フィールド: 下限を下回らない(元の hemi 0.5 → 0.52)', (() => {
  ctx.mazeSceneGeneration = 3;
  ctx.window.hemi.intensity = 0.5;
  ctx.window.sun.intensity = 0.3;
  wcall('applyFieldAtmosphere()');
  return ctx.window.hemi.intensity === 0.52 && ctx.window.sun.intensity === 0.3;
})());
check('フィールド: 元を捨てると次は今の値から取り直す', (() => {
  wcall('invalidateFieldAtmosphereBase()');
  ctx.window.hemi.intensity = 0.67;
  ctx.window.sun.intensity = 0.55;
  wcall('applyFieldAtmosphere()');
  return approx(ctx.window.hemi.intensity, 0.52);
})());
check('夜の明かり: PointLight が夜だけ明るくなる', (() => {
  const light = { isPointLight: true, intensity: 1, userData: {} };
  ctx.window.scene.add(light);
  setClock(12, 'sunny');
  ctx.mazeSceneGeneration = 4;
  wcall('applyFieldAtmosphere()');
  const dayIntensity = light.intensity;
  setClock(22, 'sunny');
  wcall('applyFieldAtmosphere()');
  return approx(dayIntensity, 1) && approx(light.intensity, 1.35);
})());
check('夜の明かり: 消えている明かりは起こさない', (() => {
  const light = { isPointLight: true, intensity: 0, userData: {} };
  ctx.window.scene.add(light);
  setClock(22, 'sunny');
  ctx.mazeSceneGeneration = 5;
  wcall('applyFieldAtmosphere()');
  return light.intensity === 0;
})());

console.log('-- 雨 --');
setClock(12, 'rainy');
ctx.islandScene = makeSceneStub(); // 島のシーンも用意しておく(後の島の節で作り直す)
wcall('setRainVisible(true)');
check('雨: 雨の日はフィールドと島の両方に雨粒が出る', !!wcall('fieldRain') && !!wcall('islandRain') && wcall('fieldRain.visible') === true && wcall('islandRain.visible') === true);
check('雨: 雨粒は 500個', wcall(`fieldRain.geometry.getAttribute('position').array.length`) === 500 * 3);
check('雨: 雨粒は範囲の中にある', (() => {
  const arr = wcall(`fieldRain.geometry.getAttribute('position').array`);
  for (let i = 0; i < 500; i++) {
    if (Math.abs(arr[i * 3]) > 17 || arr[i * 3 + 1] < 0 || arr[i * 3 + 1] > 16 || Math.abs(arr[i * 3 + 2]) > 17) return false;
  }
  return true;
})());
check('雨: 雨粒は下へ落ちる', (() => {
  const arr = wcall(`fieldRain.geometry.getAttribute('position').array`);
  arr[1] = 10;
  wcall('updateRainPoints(fieldRain, window.camera, 0.5)');
  return approx(arr[1], 10 - 7, 0.01);
})());
check('雨: 下まで落ちた粒は上に戻る', (() => {
  const arr = wcall(`fieldRain.geometry.getAttribute('position').array`);
  arr[1] = 0.5;
  wcall('updateRainPoints(fieldRain, window.camera, 1)');
  return arr[1] >= 0 && arr[1] <= 16;
})());
wcall('setRainVisible(false)');
check('雨: 晴れの日は雨粒が隠れる', wcall('fieldRain.visible') === false && wcall('islandRain.visible') === false);

console.log('-- 島の雰囲気・街灯・ホタル・夜の釣り場 --');
ctx.islandScene = makeSceneStub();
ctx.islandScene.fog = { color: new StubColor(0xa8d8e8), near: 45, far: 120 };
ctx.islandScene.background = new StubColor(0x87b5d6);
ctx.islandHemi = { intensity: 0.67, color: new StubColor(0xffe3b3), groundColor: new StubColor(0x9a7a5a) };
ctx.islandSun = { intensity: 0.55, color: new StubColor(0xffd9a0) };
ctx.openingCutscenePlaying = false;
ctx.islandObstacles = [];
ctx.DECORATION_FIXED_BUILDINGS = [];
ctx.FISHING_DOCK_END = { x: -13.5, z: 12.0 };
// 2026/12/08: 夜の街灯は island-scene.ts の広場の街灯と二重配置だったため撤去した。
// mountIslandStreetlights は何も置かない(街灯は island-scene.ts 側の2本に一本化)。
wcall('mountIslandStreetlights()');
check('街灯: 二重配置はしない(何も置かない)', ctx.islandScene.children.length === 0);
check('街灯: 当たり判定にも登録しない', ctx.islandObstacles.length === 0 && ctx.DECORATION_FIXED_BUILDINGS.length === 0);
check('街灯: 2回目も増えない', (() => { wcall('mountIslandStreetlights()'); return ctx.islandObstacles.length === 0; })());
setClock(22, 'sunny');
wcall('applyIslandAtmosphere()');
check('島: 夜 は hemi・sun が暗くなる', approx(ctx.islandHemi.intensity, 0.52) && approx(ctx.islandSun.intensity, 0.55 * 0.64));
check('街灯: 夜の更新でも落ちない(玉は無い)', wcall('islandStreetlightGlows.length') === 0);
setClock(12, 'sunny');
wcall('applyIslandAtmosphere()');
check('街灯: 昼の更新でも落ちない', wcall('islandStreetlightGlows.length') === 0);
check('島: オープニングカットシーン中は雰囲気を触らない', (() => {
  ctx.openingCutscenePlaying = true;
  ctx.islandHemi.intensity = 0.67;
  wcall('applyIslandAtmosphere()');
  ctx.openingCutscenePlaying = false;
  return ctx.islandHemi.intensity === 0.67;
})());
check('島: タイトル表示中は夜・雨でも昼の明るさになる', (() => {
  ctx.titleScreenOpen = true;
  setClock(22, 'rainy');
  wcall('applyIslandAtmosphere()');
  const day = approx(ctx.islandHemi.intensity, 0.67) && approx(ctx.islandSun.intensity, 0.55)
    && ctx.islandScene.background.getHex() === 0x87b5d6
    && wcall('islandStreetlightGlows.length') === 0;
  return day;
})());
check('島: タイトルを閉じると実時刻の雰囲気に戻る', (() => {
  ctx.titleScreenOpen = false;
  setClock(22, 'sunny');
  wcall('applyIslandAtmosphere()');
  return approx(ctx.islandHemi.intensity, 0.52) && approx(ctx.islandSun.intensity, 0.55 * 0.64);
})());
wcall('mountIslandFireflies()');
check('ホタル: 24匹いる', wcall('islandFireflies.geometry.getAttribute(\'position\').array.length') === 24 * 3);
check('ホタル: 昼は見えない', (() => { wcall('updateFireflies(0.1, 0)'); return wcall('islandFireflies.visible') === false; })());
check('ホタル: 夜は見える', (() => { wcall('updateFireflies(0.1, 1)'); return wcall('islandFireflies.visible') === true; })());
check('ホタル: 夜はふわふわ動く', (() => {
  const arr = wcall('islandFireflies.geometry.getAttribute(\'position\').array');
  const y0 = arr[1];
  wcall('updateFireflies(0.5, 1)');
  return arr[1] !== y0;
})());
wcall('mountNightFishingSpot()');
check('夜の釣り場: 桟橋の先にマーカーがある', (() => {
  const m = wcall('nightFishingSpotMarker');
  return !!m && m.position.x === -13.5 && m.position.z === 12.0;
})());
check('夜の釣り場: 昼は見えない', (() => { wcall('updateNightFishingSpot(0.1, 0)'); return wcall('nightFishingSpotMarker.visible') === false; })());
check('夜の釣り場: 夜は見える', (() => { wcall('updateNightFishingSpot(0.1, 1)'); return wcall('nightFishingSpotMarker.visible') === true; })());
check('夜の釣り場: 旧判定関数 isNightFishingSpotActive は削除済み', wcall('typeof isNightFishingSpotActive') === 'undefined');
check('夜の釣り場: 夕方から薄く出て夜に濃くなる(二値で跳ばない)', (() => {
  wcall('updateNightFishingSpot(0.1, 0.04)');
  const beforeDusk = wcall('nightFishingSpotMarker.visible');
  wcall('updateNightFishingSpot(0.1, 0.25)');
  const duskOpacity = wcall('nightFishingSpotMarker.material.opacity');
  wcall('updateNightFishingSpot(0.1, 1)');
  const nightOpacity = wcall('nightFishingSpotMarker.material.opacity');
  return beforeDusk === false && wcall('nightFishingSpotMarker.visible') === true
    && duskOpacity > 0 && duskOpacity < nightOpacity;
})());

console.log('-- 天気・時間帯の常時表示は廃止(2026/12/06) --');
check('天気の表示: 表示関数 renderIslandWeatherLine が無い', wcall('typeof renderIslandWeatherLine') === 'undefined');
check('天気の表示: 毎フレーム更新しても表示要素へ書き込まない', (() => {
  setClock(12, 'cloudy');
  wcall('updateWeatherTime(0.016)');
  return weatherEl.textContent === '';
})());
check('天気の効果は残る: くもりは移動0.95倍・視界0.8倍', (() => {
  setClock(12, 'cloudy');
  return wcall('getWeatherMoveSpeedMult()') === 0.95 && wcall('getWeatherVisionMult()') === 0.8;
})());
check('天気の効果は残る: 雨は移動0.9倍・視界0.9倍', (() => {
  setClock(12, 'rainy');
  return wcall('getWeatherMoveSpeedMult()') === 0.9 && wcall('getWeatherVisionMult()') === 0.9;
})());
check('天気の効果は残る: 晴れは移動1.05倍', (() => {
  setClock(12, 'sunny');
  return wcall('getWeatherMoveSpeedMult()') === 1.05;
})());

console.log('-- 天気・時間帯による敵の置き換え --');
{
  const subSrc = extractFunction(mazeSrc, 'function weatherSubstituteEnemyPool');
  if (!subSrc) { check('置き換え: weatherSubstituteEnemyPool が定義されている', false); }
  else {
    const subCtx = {
      console, Math,
      window: { ENEMY_TYPES: [
        { name: 'アジ', element: 'water' },
        { name: 'チョコドロップ', element: 'dark' },
        { name: 'ドーナツリング', element: 'fire' },
        { name: 'いちごタルト姫', element: 'water' },
      ] },
      getTodayWeather: () => 'sunny',
      getGameTimeSlot: () => 'day',
    };
    vm.createContext(subCtx);
    vm.runInContext(stripTs(subSrc, 'maze-generate.ts'), subCtx);
    const run = (expr) => vm.runInContext(expr, subCtx);
    check('置き換え: 晴れの昼 はプールが変わらない', JSON.stringify(run('weatherSubstituteEnemyPool([0, 1, 2])')) === JSON.stringify([0, 1, 2]));
    check('置き換え: 雨の日は水属性に置き換わる(30%の抽選に当たったとき)', (() => {
      subCtx.getTodayWeather = () => 'rainy';
      subCtx.Math = Object.create(Math); subCtx.Math.random = () => 0.1;
      const out = run('weatherSubstituteEnemyPool([0, 1, 2])');
      return out.length === 1 && (out[0] === 0 || out[0] === 3);
    })());
    check('置き換え: 雨の日でも抽選に外れれば変わらない', (() => {
      subCtx.Math = Object.create(Math); subCtx.Math.random = () => 0.5;
      return JSON.stringify(run('weatherSubstituteEnemyPool([0, 1, 2])')) === JSON.stringify([0, 1, 2]);
    })());
    check('置き換え: 夜は闇属性に置き換わる', (() => {
      subCtx.getTodayWeather = () => 'sunny';
      subCtx.getGameTimeSlot = () => 'evening';
      subCtx.Math = Object.create(Math); subCtx.Math.random = () => 0.1;
      const out = run('weatherSubstituteEnemyPool([0, 1, 2])');
      return out.length === 1 && out[0] === 1;
    })());
    check('置き換え: 対象の属性がいなければ変わらない', (() => {
      subCtx.getTodayWeather = () => 'rainy';
      subCtx.Math = Object.create(Math); subCtx.Math.random = () => 0.1;
      return JSON.stringify(run('weatherSubstituteEnemyPool([1, 2])')) === JSON.stringify([1, 2]);
    })());
    check('置き換え: 空のプールは空のまま', JSON.stringify(run('weatherSubstituteEnemyPool([])')) === JSON.stringify([]));
    check('置き換え: プール外の敵は出ない(後半の敵が序盤に出ない)', (() => {
      subCtx.getTodayWeather = () => 'rainy';
      subCtx.Math = Object.create(Math); subCtx.Math.random = () => 0.1;
      const out = run('weatherSubstituteEnemyPool([2])');
      return JSON.stringify(out) === JSON.stringify([2]); // 水属性がいないので変わらない
    })());
  }
}

console.log('-- 夜だけの宝箱 --');
{
  const nightSrc = extractFunction(mazeSrc, 'function spawnNightChestForStage');
  const pickSrc = extractFunction(mazeSrc, 'function surprisePick');
  const floorSrc = extractFunction(mazeSrc, 'function surpriseFloorIdxFromLabel');
  if (!nightSrc || !pickSrc || !floorSrc) {
    check('夜宝箱: spawnNightChestForStage が定義されている', false);
  } else {
    const calls = [];
    const toasts = [];
    const nightCtx = {
      console, Math,
      window: { MAZE_COLS: 15, MAZE_ROWS: 15, showToast: (t) => toasts.push(t) },
      currentStageNo: 2,
      SURPRISE_STAGES: [2, 3, 5, 6, 7, 8, 11, 13, 14, 15, 16],
      getGameTimeSlot: () => 'evening',
      getGameDayKey: () => '2026-12-03',
      findFarthestCell: () => ({ r: 10, c: 10 }),
      findSurpriseDeadEnds: () => [{ r: 3, c: 4 }, { r: 6, c: 2 }],
      spawnChest: (x, z, isGolden, id) => { calls.push({ x, z, isGolden, id }); return true; },
      cellToWorldX: (c) => c * 5,
      cellToWorldZ: (r) => r * 5,
    };
    vm.createContext(nightCtx);
    vm.runInContext(stripTs(floorSrc, 'maze-generate.ts'), nightCtx);
    vm.runInContext(stripTs(pickSrc, 'maze-generate.ts'), nightCtx);
    vm.runInContext(stripTs(nightSrc, 'maze-generate.ts'), nightCtx);
    const run = (expr) => vm.runInContext(expr, nightCtx);
    const grid = Array.from({ length: 15 }, () => Array.from({ length: 15 }, () => ({ walls: {} })));
    nightCtx.grid = grid;
    run('spawnNightChestForStage(grid, 0, 0, "ステージ2 (1かい)")');
    check('夜宝箱: 夜はふつうの宝箱が1つ置かれる(2026/12/06 宝箱見直しで金から格下げ)', calls.length === 1 && calls[0].isGolden === false);
    check('夜宝箱: IDは夜・ステージ・階・日付入り', calls.length === 1 && calls[0].id === 'night-chest-2-0-2026-12-03');
    check('夜宝箱: 置いたらトーストが出る', toasts.some((t) => t.includes('夜だけの宝箱')));
    check('夜宝箱: 昼は置かれない', (() => {
      calls.length = 0; toasts.length = 0;
      nightCtx.getGameTimeSlot = () => 'day';
      run('spawnNightChestForStage(grid, 0, 0, "ステージ2 (1かい)")');
      return calls.length === 0;
    })());
    check('夜宝箱: ステージ1には置かれない', (() => {
      calls.length = 0;
      nightCtx.getGameTimeSlot = () => 'evening';
      nightCtx.currentStageNo = 1;
      run('spawnNightChestForStage(grid, 0, 0, "ステージ1")');
      nightCtx.currentStageNo = 2;
      return calls.length === 0;
    })());
    check('夜宝箱: イベントステージには置かれない', (() => {
      calls.length = 0;
      nightCtx.currentStageNo = 101;
      run('spawnNightChestForStage(grid, 0, 0, "ステージ101")');
      nightCtx.currentStageNo = 2;
      return calls.length === 0;
    })());
    check('夜宝箱: 開封済みなら置かれない(トーストも出ない)', (() => {
      calls.length = 0; toasts.length = 0;
      nightCtx.spawnChest = () => false;
      run('spawnNightChestForStage(grid, 0, 0, "ステージ2 (1かい)")');
      return calls.length === 0 && toasts.length === 0;
    })());
  }
}

console.log('-- 釣りの天気・夜の効果 --');
{
  const ringSrc = extractFunction(fishingSrc, 'function getFishingRingParams');
  const ratiosSrc = (() => {
    const start = fishingSrc.indexOf('const FISHING_RARE_RING_RATIOS');
    const end = fishingSrc.indexOf('};', start) + 2;
    return fishingSrc.slice(start, end);
  })();
  if (!ringSrc || !ratiosSrc) {
    check('釣り: getFishingRingParams が定義されている', false);
  } else {
    const ringCtx = { console, Math, window: { getTodayWeather: () => 'sunny' } };
    vm.createContext(ringCtx);
    vm.runInContext(stripTs(ratiosSrc, 'island-fishing.ts'), ringCtx);
    vm.runInContext(stripTs(ringSrc, 'island-fishing.ts'), ringCtx);
    const run = (expr) => vm.runInContext(expr, ringCtx);
    const rod = { ringSpinMs: 1300, hitDurationMs: 1700, zoneSizeDeg: 70 };
    ringCtx.rod = rod;
    check('釣り: 晴れ は猶予が変わらない', run('getFishingRingParams(rod, null).hitDurationMs') === 1700);
    check('釣り: 雨 はヒットの猶予が1.25倍', (() => {
      ringCtx.window.getTodayWeather = () => 'rainy';
      return run('getFishingRingParams(rod, null).hitDurationMs') === Math.round(1700 * 1.25);
    })());
    check('釣り: 雨でもレア魚の針の速さは変わらない', (() => {
      const p = run('getFishingRingParams(rod, "マグロ")');
      return p.ringSpinMs === Math.round(1300 * (950 / 1300));
    })());
  }
  // pickFishCatch: Math.random を固定して、同じ乱数でも天気で魚種が変わることを見る
  const fishStart = fishingSrc.indexOf('const FISH_SPECIES = [');
  const fishEnd = fishingSrc.indexOf('];', fishStart) + 2;
  const fishSrc = fishingSrc.slice(fishStart, fishEnd);
  const pickSrc2 = extractFunction(fishingSrc, 'function pickFishCatch');
  if (!fishSrc || !pickSrc2) {
    check('釣り: pickFishCatch が定義されている', false);
  } else {
    const fishCtx = {
      console,
      Math: Object.create(Math),
      window: { getFishingRareWeightMult: () => 1 },
      MINUTE_MS: 60000,
    };
    fishCtx.Math.random = () => 0.9;
    vm.createContext(fishCtx);
    vm.runInContext(stripTs(fishSrc, 'island-fishing.ts'), fishCtx);
    vm.runInContext(stripTs(pickSrc2, 'island-fishing.ts'), fishCtx);
    const run = (expr) => vm.runInContext(expr, fishCtx);
    check('釣り: 晴れの昼は同じ乱数でヒラメ', run('pickFishCatch(1).name') === 'ヒラメ');
    check('釣り: 雨の日は同じ乱数でブリ(レアが出やすい)', (() => {
      fishCtx.window.getFishingRareWeightMult = () => 2;
      return run('pickFishCatch(1).name') === 'ブリ';
    })());
  }
}

console.log('-- 島の発見物の時刻の統一 --');
{
  const slotSrc = extractFunction(discoverySrc, 'function islandDiscoveryTimeSlot');
  if (!slotSrc) {
    check('発見物: islandDiscoveryTimeSlot が定義されている', false);
  } else {
    const dCtx = {
      console,
      window: { getGameJstHour: () => 7 },
      Date: class { getHours() { return 12; } },
    };
    vm.createContext(dCtx);
    vm.runInContext(stripTs(slotSrc, 'island-discovery.ts'), dCtx);
    const run = (expr) => vm.runInContext(expr, dCtx);
    check('発見物: JSTの7時 は day(朝の拾い物は撤去済み。JSTを使う)', run('islandDiscoveryTimeSlot()') === 'day');
    check('発見物: JSTの12時 は day', (() => { dCtx.window.getGameJstHour = () => 12; return run('islandDiscoveryTimeSlot()') === 'day'; })());
    check('発見物: JSTの21時 は evening', (() => { dCtx.window.getGameJstHour = () => 21; return run('islandDiscoveryTimeSlot()') === 'evening'; })());
    check('発見物: JSTの4時 は evening', (() => { dCtx.window.getGameJstHour = () => 4; return run('islandDiscoveryTimeSlot()') === 'evening'; })());
    check('発見物: JSTが無ければ端末の時刻にフォールバック', (() => {
      delete dCtx.window.getGameJstHour;
      return run('islandDiscoveryTimeSlot()') === 'day'; // Dateスタブは12時
    })());
  }
}

console.log('-- フック・読み込み・表示(ソース確認) --');
check('フック: main.ts の animate から毎フレーム更新する', mainSrc.includes('updateWeatherTime(dt)'));
check('フック: resetFieldAtmosphere で元の雰囲気を捨てる', mainSrc.includes('invalidateFieldAtmosphereBase'));
check('フック: フィールドの移動速度に天気を掛ける', mainSrc.includes('getWeatherMoveSpeedMult'));
check('フック: 敵の視界に天気を掛ける', mainSrc.includes('getWeatherVisionMult'));
check('フック: 島の移動速度に天気を掛ける', islandStageSrc.includes('getWeatherMoveSpeedMult'));
check('フック: 島を開くときに街灯・ホタル・夜の釣り場を置く',
  islandStageSrc.includes('mountIslandStreetlights') && islandStageSrc.includes('mountIslandFireflies') && islandStageSrc.includes('mountNightFishingSpot'));
check('フック: resetExploration から夜の宝箱を置く', renderSrc.includes('spawnNightChestForStage(grid, startR, startC, stageLabel, hotspots)'));
check('フック: spawnEnemy で天気の置き換えをする', mazeSrc.includes('weatherSubstituteEnemyPool(allowedIndices)'));
check('フック: 島の発見物が JST を使う', discoverySrc.includes('getGameJstHour'));
check('読み込み: legacyScripts に weather-time.ts がある', mainTsSrc.includes("'js/weather-time.ts'"));
check('読み込み: sw.js のプリキャッシュに weather-time.js がある', swSrc.includes("'./js/weather-time.js'"));
check('読み込み: weather-time.ts が island-scene.ts より先に読まれる',
  mainTsSrc.indexOf("'js/weather-time.ts'") < mainTsSrc.indexOf("'js/island-scene.ts'"));
check('表示: index.html に天気の表示欄がない(2026/12/06 廃止)', !indexHtml.includes('id="island-weather-line"'));
check('表示: 天気ピルのCSSルールがない', !cssSrc.includes('#island-weather-line {') && !cssSrc.includes('#island-weather-line:empty'));
check('表示: weather-time.ts に天気表示の描画コードがない', !weatherSrc.includes('renderIslandWeatherLine') && !weatherSrc.includes('island-weather-line'));
check('テスト: package.json のチェーンに新規テストがある', packageJson.includes('test/test_weather_time.js'));

console.log(`\n${passed} passed, ${failed} failed`);
console.log(failed === 0 ? '全チェック合格' : `失敗: ${failed}件`);
process.exit(failed === 0 ? 0 : 1);
