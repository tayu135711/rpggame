// プレゼント拡張(2026/12/10): ダイヤ・装備・家具・キャラの付与
// 全種類の付与 / 重複装備・家具のコイン変換 / キャラのレベル・進化・パーティ満杯時のボックス行き
// 捕獲不可種の図鑑登録と達成判定が変わらないこと / セーブ失敗時に全部戻ること / 旧payload互換
// 知らないIDが混ざるpayloadは付与も付与済み記録もしないこと(中身が消える事故防止)
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(root, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
const cleanedListStr = scriptListMatch[1].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const legacyScripts = cleanedListStr
  .split(',')
  .map(s => s.trim().replace(/['"]/g, ''))
  .filter(Boolean);

const dom = new JSDOM(indexHtml, {
  url: 'https://tayu135711.github.io/kuutabi/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;

window.performance = performance;
window.Image = class {
  constructor() {
    this.src = '';
    setTimeout(() => { if (this.onload) this.onload(); }, 1);
  }
};
window.HTMLCanvasElement.prototype.getContext = function (type) {
  if (type === '2d') {
    return {
      fillRect() {}, clearRect() {}, strokeRect() {}, drawImage() {}, putImageData() {},
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      createImageData: () => [],
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      measureText: () => ({ width: 10 }),
      save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
      fill() {}, stroke() {}, fillText() {}, strokeText() {}, setTransform() {},
    };
  }
  return null;
};
window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AAAA';
window.matchMedia = (query) => ({
  matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => false,
});
window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
window.scrollTo = () => {};
window.AudioContext = class {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; this.sampleRate = 44100; }
  createOscillator() { const n = { connect: () => n, start() {}, stop() {}, frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: 'sine' }; return n; }
  createGain() { const n = { connect: () => n, gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} } }; return n; }
  createBuffer() { return { getChannelData: () => new Float32Array(8) }; }
  createBufferSource() { const n = { connect: () => n, start() {}, stop() {}, buffer: null }; return n; }
  createBiquadFilter() { const n = { connect: () => n, frequency: { value: 0 }, Q: { value: 0 }, type: 'lowpass' }; return n; }
  resume() { return Promise.resolve(); };
};
window.webkitAudioContext = window.AudioContext;
window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.navigator.vibrate = () => true;

const { transformSync } = require('rolldown/experimental');
const loadErrors = [];
for (const relPath of legacyScripts) {
  const fullPath = path.join(root, relPath);
  if (!fs.existsSync(fullPath)) { loadErrors.push(`${relPath}: ファイルが無い`); continue; }
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try { jsCode = transformSync(fullPath, rawCode).code; }
    catch (e) { loadErrors.push(`${relPath}: transpile失敗 ${e.message}`); continue; }
  }
  try {
    const scriptEl = document.createElement('script');
    scriptEl.textContent = jsCode;
    document.head.appendChild(scriptEl);
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function (opts) {
        return {
          domElement: (opts && opts.canvas) || document.createElement('canvas'),
          setSize: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1,
          setClearColor: () => {}, getClearColor: () => new window.THREE.Color(0),
          getClearAlpha: () => 1, render: () => {}, dispose: () => {},
          shadowMap: { enabled: false }, outputEncoding: 3001,
          capabilities: { isWebGL2: false },
          getSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          getDrawingBufferSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          setRenderTarget: () => {}, getRenderTarget: () => null, clear: () => {}, getContext: () => ({}),
        };
      };
    }
  } catch (err) {
    loadErrors.push(`${relPath}: ${err && err.message}`);
  }
}

let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' => ' + detail : ''}`); }
}
const ev = (code) => window.eval(code);

(async () => {
  check('スクリプト読み込みエラーなし', loadErrors.length === 0, loadErrors.join(' / '));
  const hub = window.OnlineHub;
  check('OnlineHubの拡張APIが公開されている', !!hub && typeof hub.grantPresentDetailed === 'function' && typeof hub.presentEquipCatalog === 'function');

  ev("document.getElementById('title-screen').style.display = 'none'");
  ev('titleScreenOpen = false');
  // 2026/12/16 追随: ゲーム開始後はセーブ読み込み済みが前提(未読み込み保存は禁止)
  ev('window.__kuutabiSaveStateLoaded = true');
  ev('coins = 100; diamonds = 5;');
  ev('claimedPresentIds = new Set(); window.claimedPresentIds = claimedPresentIds;');
  ev('party.length = 0; box.length = 0;');
  ev('playerEquipInventory.length = 0;');
  ev('TRAINER.level = 12;');
  const dexTotalBefore = ev('getDexCapturableTotal()');
  const dexCountBefore = ev('getDexCaughtCapturableCount()');
  check('図鑑の分母は捕獲可能種の数', dexTotalBefore === ev('ENEMY_TYPES.filter(t => !t.uncatchable).length'), String(dexTotalBefore));

  // ---- 全種類の付与 ----
  const catalog = hub.presentEquipCatalog();
  check('装備カタログに効果つき・特技変更・名前つき星5が入る',
    catalog.some(e => e.id === 'manpukuHat') && catalog.some(e => e.id === 'bravePendant') && catalog.some(e => e.name === 'のこりびのマント'),
    catalog.map(e => e.id).join(','));
  const result1 = hub.grantPresentDetailed({
    id: 'px1',
    payload: {
      coins: 50, diamonds: 7,
      items: [{ id: 'potion', qty: 3 }],
      equipment: ['manpukuHat'],
      furniture: ['bench'],
      characters: [{ speciesIdx: 0, level: 10 }],
    },
  });
  check('全種類プレゼントが付与される', result1.granted === true, JSON.stringify(result1));
  check('コインが増える', ev('coins') === 150, String(ev('coins')));
  check('ダイヤが増える', ev('diamonds') === 12, String(ev('diamonds')));
  check('装備が所持品に入る', ev("playerEquipInventory.some(it => it.effectEquipKey === 'manpukuHat')"));
  check('家具が在庫に入る', ev("decorationInventory.bench") === 1, String(ev('decorationInventory.bench')));
  check('キャラがパーティに入る', ev('party.length') === 1 && ev('party[0].typeRef.name') === 'チョコドロップ');
  check('キャラのレベルが指定どおり', ev('party[0].level') === 10, String(ev('party[0].level')));
  check('キャラのHPが満タンで入る', ev('party[0].hp === party[0].maxHp'));
  check('付与結果の表示に全種類が出る',
    result1.parts.some(p => p.includes('ダイヤ')) && result1.parts.some(p => p.includes('まんぷくの帽子'))
    && result1.parts.some(p => p.includes('ベンチ')) && result1.parts.some(p => p.includes('仲間になりました')),
    result1.parts.join(' / '));
  check('図鑑に登録される', ev("caughtMonsters.has('チョコドロップ')"));
  check('捕獲可能種の図鑑数が増える', ev('getDexCaughtCapturableCount()') === dexCountBefore + 1);

  // ---- 重複装備・家具の変換 ----
  const coinsBeforeDup = ev('coins');
  const result2 = hub.grantPresentDetailed({
    id: 'px2',
    payload: { equipment: ['manpukuHat'], furniture: ['bench'] },
  });
  check('重複プレゼントも付与される(変換)', result2.granted === true, JSON.stringify(result2));
  check('重複装備は増えない', ev("playerEquipInventory.filter(it => it.effectEquipKey === 'manpukuHat').length") === 1);
  check('重複家具は増えない', ev('decorationInventory.bench') === 1);
  const expectedConvert = ev("EQUIP_SELL_PRICE_BY_RARITY[5]") + 30; // 星5売却価格 + ベンチ価格30
  check('重複はコインに変換される', ev('coins') === coinsBeforeDup + expectedConvert, `${coinsBeforeDup} -> ${ev('coins')} (期待 +${expectedConvert})`);
  check('変換が表示で分かる', result2.parts.every(p => p.includes('持っていたので')), result2.parts.join(' / '));

  // ---- レベル省略時は主人公レベル / 進化 ----
  const result3 = hub.grantPresentDetailed({
    id: 'px3',
    payload: { characters: [{ speciesIdx: 2 }, { speciesIdx: 0, level: 35 }] },
  });
  check('レベル省略・進化レベル指定が付与される', result3.granted === true, JSON.stringify(result3));
  check('レベル省略時は主人公レベルになる', ev('party[1].level') === 12, String(ev('party[1].level')));
  check('進化条件を満たすと進化済みで渡る', ev('party[2].evolved') === true && ev('party[2].name') === 'ビターチョコドロップ',
    `${ev('party[2].name')} evolved=${ev('party[2].evolved')}`);

  // ---- パーティ満杯時はボックスへ ----
  check('パーティが上限まで埋まっている', ev('party.length') === ev('MAX_PARTY'), String(ev('party.length')));
  const result4 = hub.grantPresentDetailed({
    id: 'px4',
    payload: { characters: [{ speciesIdx: 3, level: 5 }] },
  });
  check('満杯時のキャラ付与が成功する', result4.granted === true);
  check('満杯時はボックスに入る', ev('box.length') === 1 && ev('box[0].typeRef.name') === 'いちごタルト姫');

  // ---- 捕獲不可種(菌王): 図鑑登録されるが達成判定に数えない ----
  const dexCountBeforeKin = ev('getDexCaughtCapturableCount()');
  const kinIdx = ev("ENEMY_TYPES.findIndex(t => t.name === 'のこりび菌王')");
  check('のこりび菌王はidx54', kinIdx === 54, String(kinIdx));
  const result5 = hub.grantPresentDetailed({
    id: 'px5',
    payload: { characters: [{ speciesIdx: kinIdx, level: 40 }] },
  });
  check('菌王が仲間になる', result5.granted === true, JSON.stringify(result5));
  const kin = ev('box[box.length - 1]');
  check('菌王の個体が生成される', kin && kin.typeRef && kin.typeRef.name === 'のこりび菌王');
  check('菌王が図鑑に登録される', ev("caughtMonsters.has('のこりび菌王')"));
  check('捕獲不可種は図鑑達成の数に入らない', ev('getDexCaughtCapturableCount()') === dexCountBeforeKin,
    `${dexCountBeforeKin} -> ${ev('getDexCaughtCapturableCount()')}`);
  check('菌王の味方とくぎが解決できる', (() => {
    const info = ev(`getFighterSkillInfo(box[box.length - 1])`);
    return !!info && typeof info.name === 'string' && info.name.length > 0;
  })(), JSON.stringify(ev('getFighterSkillInfo(box[box.length - 1])')));
  check('菌王の第2のとくぎも解決できる', !!ev('getFighterSecondSkillInfo(box[box.length - 1])'));

  // 全94種が仲間として生成でき、とくぎが解決できる
  // 全98種が仲間として生成でき、とくぎが解決できる
  let allOk = true; let badIdx = -1;
  for (let i = 0; i < ev('ENEMY_TYPES.length'); i++) {
    const f = hub.buildPresentFighter(ev(`ENEMY_TYPES[${i}]`), 20);
    const info = ev(`getFighterSkillInfo(${JSON.stringify({})})`) && null; // placeholder(下で実体を使う)
    window.__testFighter = f;
    const skill = ev('getFighterSkillInfo(window.__testFighter)');
    if (!f || !(f.maxHp > 0) || !(f.atk > 0) || !skill || !skill.name) { allOk = false; badIdx = i; break; }
  }
  check('全94種が仲間として生成でき、とくぎが解決できる', allOk, `badIdx=${badIdx}`);
  check('全98種が仲間として生成でき、とくぎが解決できる', allOk, `badIdx=${badIdx}`);

  // ---- セーブ失敗時は全部戻る ----
  const coinsBeforeFail = ev('coins');
  const partyBeforeFail = ev('party.length');
  const boxBeforeFail = ev('box.length');
  const invBeforeFail = ev('playerEquipInventory.length');
  const realSaveGame = window.saveGame;
  window.saveGame = () => false;
  const resultFail = hub.grantPresentDetailed({
    id: 'pxFail',
    payload: { coins: 999, diamonds: 99, equipment: ['bravePendant'], characters: [{ speciesIdx: 4, level: 9 }] },
  });
  window.saveGame = realSaveGame;
  check('セーブ失敗時は付与されない', resultFail.granted === false);
  check('セーブ失敗でコインが戻る', ev('coins') === coinsBeforeFail, `${coinsBeforeFail} -> ${ev('coins')}`);
  check('セーブ失敗でキャラが戻る', ev('party.length') === partyBeforeFail && ev('box.length') === boxBeforeFail);
  check('セーブ失敗で装備が戻る', ev('playerEquipInventory.length') === invBeforeFail);
  check('セーブ失敗で付与済み記録が入らない', !hub.presentGrantedSet().has('pxFail'));
  check('セーブ失敗で図鑑登録も戻る', !ev("caughtMonsters.has('抹茶ロール')") || ev('getDexCaughtCapturableCount()') === dexCountBeforeKin);
  const resultRetry = hub.grantPresentDetailed({
    id: 'pxFail',
    payload: { coins: 999, diamonds: 99, equipment: ['bravePendant'], characters: [{ speciesIdx: 4, level: 9 }] },
  });
  check('セーブ復旧後は再付与できる', resultRetry.granted === true, JSON.stringify(resultRetry));

  // ---- 知らないIDが混ざるpayloadは付与も記録もしない ----
  const coinsBeforeUnknown = ev('coins');
  const resultUnknown = hub.grantPresentDetailed({
    id: 'pxUnknown',
    payload: { coins: 500, equipment: ['no-such-equip'] },
  });
  check('知らない装備IDでは付与されない', resultUnknown.granted === false);
  check('知らないIDではコインも入らない(中身が消えない)', ev('coins') === coinsBeforeUnknown);
  check('知らないIDでは付与済み記録が入らない', !hub.presentGrantedSet().has('pxUnknown'));
  const resultBadSpecies = hub.grantPresentDetailed({
    id: 'pxBadSpecies',
    payload: { characters: [{ speciesIdx: 999, level: 5 }] },
  });
  check('範囲外の種族idxでは付与されない', resultBadSpecies.granted === false);
  const resultBadLevel = hub.grantPresentDetailed({
    id: 'pxBadLevel',
    payload: { characters: [{ speciesIdx: 0, level: 0 }] },
  });
  check('範囲外のレベルでは付与されない', resultBadLevel.granted === false);

  // ---- 旧payload互換 ----
  const coinsBeforeOld = ev('coins');
  check('旧payload(coins/items)が付与される', hub.grantPresentIfNeeded({ id: 'pxOld', payload: { coins: 33, items: [{ id: 'potion', qty: 1 }] } }) === true);
  check('旧payloadでコインが増える', ev('coins') === coinsBeforeOld + 33);
  check('空payloadは付与されない', hub.grantPresentIfNeeded({ id: 'pxEmpty', payload: {} }) === false);

  // ---- 中身表示 ----
  const parts = hub.presentContentsParts({ diamonds: 3, equipment: ['bravePendant'], furniture: ['trophy'], characters: [{ speciesIdx: 54, level: 40 }] });
  check('中身表示に全種類が出る',
    parts.some(p => p.includes('ダイヤ')) && parts.some(p => p.includes('ゆうきのペンダント'))
    && parts.some(p => p.includes('トロフィー')) && parts.some(p => p.includes('のこりび菌王')),
    parts.join(' / '));

  // ---- セーブ往復: 付与したキャラ・装備・家具がセーブに残る ----
  ev('saveGame(false)');
  const saved = JSON.parse(window.localStorage.getItem('capture_rpg_save_v1'));
  check('セーブにキャラが残る', Array.isArray(saved.party) && saved.party.some(f => f.typeName === 'チョコドロップ'));
  check('セーブに進化済みキャラが残る', saved.party.some(f => f.typeName === 'チョコドロップ' && f.evolved === true));
  check('セーブに装備が残る', Array.isArray(saved.equipInventory) && saved.equipInventory.some(it => it.effectEquipKey === 'manpukuHat'));
  check('セーブに家具が残る', saved.decorationInventory && saved.decorationInventory.bench === 1);
  check('セーブにダイヤが残る', saved.diamonds === ev('diamonds'));
  check('読み込みが成功する', ev('loadGame(false)') === true);
  check('読み込み後もキャラがいる', ev("party.some(f => f.typeRef && f.typeRef.name === 'チョコドロップ')"));

  // ---- タイトル画面経路(セーブJSONへの直接付与) ----
  ev('saveGame(false)');
  ev('titleScreenOpen = true');
  const resultTitle = hub.grantPresentDetailed({
    id: 'pxTitle',
    payload: { diamonds: 4, characters: [{ speciesIdx: 1, level: 15 }] },
  });
  check('タイトル画面でも付与される', resultTitle.granted === true, JSON.stringify(resultTitle));
  const savedTitle = JSON.parse(window.localStorage.getItem('capture_rpg_save_v1'));
  check('タイトル付与でセーブのダイヤが増える', savedTitle.diamonds === ev('diamonds') + 4, `${savedTitle.diamonds} vs ${ev('diamonds')}`);
  check('タイトル付与でセーブにキャラが入る',
    [...(savedTitle.party || []), ...(savedTitle.box || [])].some(f => f.typeName === 'バースデーケーキ王'));
  check('タイトル付与で図鑑登録がセーブに入る', (savedTitle.caughtMonsters || []).includes('バースデーケーキ王'));
  ev('titleScreenOpen = false');
  check('タイトル付与分を読み込める', ev('loadGame(false)') === true);
  check('読み込み後にタイトル付与のキャラがいる',
    ev("[...party, ...box].some(f => f.typeRef && f.typeRef.name === 'バースデーケーキ王')"));

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
