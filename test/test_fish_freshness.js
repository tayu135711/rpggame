/**
 * test/test_fish_freshness.js — 釣った魚が傷む仕組み・期限の種類・冷蔵庫(ボックス)の仕様・学びの回廊の答え合わせの通し確認 (2026/10/13 追加)
 * 実行方法: node test/test_fish_freshness.js   (jsdom が必要。test_boot_sequence.js と同じ起動方法で
 * 実際のゲームのスクリプトを全部読み込み、セーブ/ロード・食べる・食中毒の発動までを本物のコードで通す)
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

// src/main.ts から legacyScripts の一覧を抽出 (コメントを除去)
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) {
  console.error('legacyScripts not found in src/main.ts');
  process.exit(1);
}

const cleanedListStr = scriptListMatch[1].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const legacyScripts = cleanedListStr
  .split(',')
  .map(s => s.trim().replace(/['"]/g, ''))
  .filter(Boolean);

console.log(`Testing boot sequence for ${legacyScripts.length} legacy scripts in jsdom...\n`);

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});

const { window } = dom;

// ブラウザ環境モック
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;

// matchMedia モック
window.matchMedia = (query) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
});

// AudioContext & HTMLMediaElement モック
const mockAudioParam = {
  value: 1,
  setValueAtTime: () => {},
  linearRampToValueAtTime: () => {},
  exponentialRampToValueAtTime: () => {},
};

window.AudioContext = class {
  constructor() { this.destination = {}; this.currentTime = 0; }
  createGain() { return { gain: mockAudioParam, connect: function () { return this; } }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: function () { return this; }, frequency: mockAudioParam }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: function () { return this; } }; }
};
window.webkitAudioContext = window.AudioContext;

window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};

// Image モック
window.Image = class {
  constructor() {
    this.src = '';
    setTimeout(() => { if (this.onload) this.onload(); }, 1);
  }
};

// Canvas 2D コンテキストの安全なスタブ
const originalGetContext = window.HTMLCanvasElement.prototype.getContext;
window.HTMLCanvasElement.prototype.getContext = function (type, ...args) {
  if (type === '2d') {
    return {
      fillRect: () => {},
      clearRect: () => {},
      strokeRect: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      putImageData: () => {},
      createImageData: () => [],
      setTransform: () => {},
      drawImage: () => {},
      save: () => {},
      fillText: () => {},
      restore: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      stroke: () => {},
      fill: () => {},
      arc: () => {},
      measureText: () => ({ width: 10 }),
      transform: () => {},
      rect: () => {},
      clip: () => {},
    };
  }
  return null;
};

let loadedCount = 0;
let errors = [];

// jsdom内のエラーを捕捉
window.addEventListener('error', (event) => {
  errors.push({ script: 'window.onerror', error: event.error || event.message });
  console.error(`  [WINDOW ERROR] ${event.message}`);
});

for (const relPath of legacyScripts) {
  const fullPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(fullPath)) {
    errors.push({ script: relPath, error: 'File does not exist' });
    console.error(`  [MISSING] ${relPath}`);
    continue;
  }

  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try {
      jsCode = transformSync(fullPath, rawCode).code;
    } catch (e) {
      errors.push({ script: relPath, error: `Transpile error: ${e.message}` });
      console.error(`  [TRANSPILE FAIL] ${relPath}: ${e.message}`);
      continue;
    }
  }

  try {
    const scriptEl = window.document.createElement('script');
    scriptEl.textContent = jsCode;
    window.document.head.appendChild(scriptEl);

    // Three.js 読み込み直後に WebGLRenderer を安全なモックに差し替える
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function(opts) {
        return {
          domElement: (opts && opts.canvas) || window.document.createElement('canvas'),
          setSize: () => {},
          setPixelRatio: () => {},
          getPixelRatio: () => 1,
          setClearColor: () => {},
          getClearColor: () => new window.THREE.Color(0),
          getClearAlpha: () => 1,
          render: () => {},
          dispose: () => {},
          shadowMap: { enabled: false },
          outputEncoding: 3001,
          capabilities: { isWebGL2: false },
          getSize: (target) => {
            if (target) { target.x = 800; target.y = 600; return target; }
            return { width: 800, height: 600 };
          },
          getDrawingBufferSize: (target) => {
            if (target) { target.x = 800; target.y = 600; return target; }
            return { width: 800, height: 600 };
          },
          setRenderTarget: () => {},
          getRenderTarget: () => null,
          clear: () => {},
          getContext: () => ({}),
        };
      };
    }

    loadedCount++;
    
  } catch (err) {
    errors.push({ script: relPath, error: err });
    console.error(`  [RUNTIME ERROR] ${relPath}`);
    console.error(`    ${err.stack || err.message}`);
  }
}


const ev = (code) => window.eval(code);
const out = [];
function check(name, cond, extra) { out.push((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  -> ' + extra : '')); }

// ---- 1. 魚を3匹持って、傷みを進めてセーブ ----
ev(`
  fishStock.length = 0;
  fishStock.push({ name: 'アジ', ageMs: 0, cold: false });
  fishStock.push({ name: 'タイ', ageMs: 0, cold: false });
  fishStock.push({ name: 'マグロ', ageMs: 0, cold: true });
  syncFishCounts();
  fishFoodCount; 
`);
check('syncFishCounts: 合計3 / 種別の数が揃う', ev('fishFoodCount') === 3 && ev('fishInventory["アジ"]') === 1 && ev('fishInventory["タイ"]') === 1);
ev(`fishStock[0].ageMs = 20 * 60000; fishStock[1].ageMs = 5 * 60000; fishStock[2].ageMs = 49 * 60000;`);
const sum = ev('JSON.stringify(getFishFreshnessSummary())');
check('鮮度の内わけ: アジ20分=もうすぐ期限 / タイ5分=新鮮 / マグロ49分=もうすぐ期限(50分で消費期限切れ)',
  JSON.stringify(JSON.parse(sum)) === JSON.stringify({ fresh: 1, expired: 2, spoiled: 0, warm: 2, cold: 1 }), sum);

// 2026/12/16 追随: ゲーム開始後はセーブ読み込み済みが前提(未読み込み保存は禁止)
ev('window.__kuutabiSaveStateLoaded = true');
let saveErr = null;
try { ev('saveGame(false)'); } catch (e) { saveErr = e; }
check('saveGame が例外なく動く', !saveErr, saveErr && saveErr.stack.split('\n').slice(0,3).join(' | '));
const raw = window.localStorage.getItem(ev('SAVE_KEY'));
check('セーブデータが書き出される', !!raw);
let saved = raw ? JSON.parse(raw) : null;
check('セーブに fishStock(3匹・cold/ageMs付き)が入る', saved && Array.isArray(saved.fishStock) && saved.fishStock.length === 3 && saved.fishStock[2].cold === true && saved.fishStock[0].ageMs >= 20 * 60000, saved && JSON.stringify(saved.fishStock));
check('互換: fishInventory / fishFoodCount も引き続き保存される', saved && saved.fishFoodCount === 3 && saved.fishInventory && saved.fishInventory['アジ'] === 1);

// ---- 2. ロードで復元(オフライン経過なし) ----
ev('fishStock.length = 0; syncFishCounts();');
check('リセット後は0匹', ev('fishFoodCount') === 0);
let loadErr = null, loaded = null;
try { loaded = ev('loadGame(false)'); } catch (e) { loadErr = e; }
check('loadGame が例外なく動く', !loadErr, loadErr && loadErr.stack.split('\n').slice(0,4).join(' | '));
check('ロード後に魚3匹が復元される', ev('fishStock.length') === 3 && ev('fishFoodCount') === 3, 'len=' + ev('fishStock.length'));
check('ロード後: アジの傷み・マグロの冷蔵庫フラグが保たれる',
  ev('fishStock.find(f=>f.name==="アジ").ageMs') >= 20 * 60000 && ev('fishStock.find(f=>f.name==="マグロ").cold') === true);
check('ロード後: fishInventory も作り直される', ev('fishInventory["マグロ"]') === 1);

// ---- 3. オフライン経過: 閉じていた30分ぶん傷む(常温の魚は1倍、冷蔵庫は0.1倍) ----
saved.savedAt = Date.now() - 30 * 60000;
window.localStorage.setItem(ev('SAVE_KEY'), JSON.stringify(saved));
const ageBefore = { aji: saved.fishStock[0].ageMs, maguro: saved.fishStock[2].ageMs };
ev('loadGame(false)');
const ajiAge = ev('fishStock.find(f=>f.name==="アジ").ageMs');
const maguroAge = ev('fishStock.find(f=>f.name==="マグロ").ageMs');
const capMs = ev('typeof OFFLINE_DECAY_CAP_MS === "number" ? OFFLINE_DECAY_CAP_MS : -1');
check('オフライン30分: 常温のアジは約+30分(上限=' + capMs + 'ms)', Math.abs((ajiAge - ageBefore.aji) - Math.min(30 * 60000, capMs < 0 ? 1e12 : capMs)) < 5000, 'diff=' + Math.round((ajiAge - ageBefore.aji) / 60000) + '分');
check('オフライン30分: 冷蔵庫のマグロは約+3分(0.1倍)', Math.abs((maguroAge - ageBefore.maguro) - Math.min(30 * 60000, capMs < 0 ? 1e12 : capMs) * 0.1) < 5000, 'diff=' + ((maguroAge - ageBefore.maguro) / 60000).toFixed(1) + '分');

// ---- 4. 旧セーブ(fishStockなし/fishInventoryあり)の移行 ----
const legacy = JSON.parse(raw);
delete legacy.fishStock;
legacy.fishInventory = { 'アジ': 2, 'ブリ': 1 };
legacy.fishFoodCount = 3;
legacy.savedAt = Date.now() - 10 * 3600000; // 10時間放置でも、旧セーブの魚は「いま釣れた」扱い
window.localStorage.setItem(ev('SAVE_KEY'), JSON.stringify(legacy));
ev('fishStock.length = 0; syncFishCounts();');
ev('loadGame(false)');
check('旧セーブ: fishInventory の数だけ魚が復元(アジ2+ブリ1)', ev('fishStock.length') === 3 && ev('fishInventory["アジ"]') === 2 && ev('fishInventory["ブリ"]') === 1);
// 2026/12/03 修正(第2周QA・R2-2): 厳密な ageMs===0 ではなく <5000ms で見る。
// 原因: loadGame は loadNow(=開始時刻)で fishLastTickAt を置き直すが、そのあと
// updateFishUI→getEdibleFishCount→tickFish が loadGame 自身の実行時間ぶん(実測36ms)を
// 進める。魚が生まれる前の時間ぶんの数十msで、傷みの閾値(15分/40分)とは無関係のため
// 「読み込んだ途端に傷んでいない」の仕様は満たしている。10時間放置でも0から、が本質。
// (5000ms はオフライン経過テストと同じ許容幅。10時間分の誤適用なら 36000000ms になる)
check('旧セーブ: 傷みは0から(読み込んだ途端に傷んでいない)', ev('fishStock.every(f => f.ageMs < 5000 && f.cold === false)'), ev('JSON.stringify(fishStock.map(f=>f.ageMs))'));
// さらに古い(fishInventoryも無い)
const ancient = JSON.parse(raw); delete ancient.fishStock; delete ancient.fishInventory; ancient.fishFoodCount = 4;
window.localStorage.setItem(ev('SAVE_KEY'), JSON.stringify(ancient));
ev('loadGame(false)');
check('さらに古いセーブ: fishFoodCount 4 → アジ4匹', ev('fishStock.length') === 4 && ev('fishInventory["アジ"]') === 4);

// ---- 5. 食べる: 新鮮 / もうすぐ期限(安全) / 消費期限切れ(確認+食中毒の抽選) ----
// 2026/12/05以降、結果トーストは食事演出が閉じてから出る。ここで見るのは
// 鮮度ごとの表示文面なので、演出は即時完了させてトーストを同期的に確認する
ev('window.playFighterEatAnimation = (name, nutrient, opts) => { if (opts && opts.onFinish) opts.onFinish(); };');
ev(`
  fishStock.length = 0;
  fishStock.push({ name: 'アジ', ageMs: 0, cold: false });
  fishStock.push({ name: 'アジ', ageMs: 20 * 60000, cold: false });   // もうすぐ期限(15分超)
  fishStock.push({ name: 'アジ', ageMs: 50 * 60000, cold: false });   // 消費期限切れ(40分超)
  fishLastTickAt = Date.now();
  syncFishCounts();
  stamina = 0;
  pendingFoodPoisons.length = 0;
`);
// 食中毒の抽選を確定させて検証する(Math.randomを0に固定 = 抽選があれば必ず「当たり」)
ev('window.__r = Math.random; Math.random = () => 0;');
ev('requestEatFish("FRESH")');
// 2026/12/09 変更: 魚は胃袋(出発回数)を回復しない。栄養(タンパク質)とHP回復だけが入る
check('新鮮な魚: 確認なしで食べる→胃袋は回復せず栄養が入る・食中毒なし', ev('stamina') === 0 && ev('nutrientBuffer.includes("protein")') && ev('pendingFoodPoisons.length') === 0 && ev('fishFoodCount') === 2 && ev('confirmDialogOpen') === false);
ev('stamina = 0; requestEatFish("EXPIRED")');
check('もうすぐ期限の魚: 確認なしで食べられ、必ず当たる設定でも食中毒にならない(まだ安全)',
  ev('confirmDialogOpen') === false && ev('fishFoodCount') === 1 && ev('stamina') === 0 && ev('pendingFoodPoisons.length') === 0,
  'stamina=' + ev('stamina') + ' poisons=' + ev('pendingFoodPoisons.length'));
check('もうすぐ期限の魚を食べた時の表示は「早めに食べて正解」で、においの不穏な前兆は出さない',
  /早めに食べて/.test(ev('document.getElementById("toast").innerHTML')) && !/へんな においが/.test(ev('document.getElementById("toast").innerHTML')));
ev('stamina = 0; requestEatFish("SPOILED")');
check('消費期限切れの魚: 確認ダイアログ(警告文)が出て、まだ食べていない',
  ev('confirmDialogOpen') === true && /消費期限/.test(ev('document.getElementById("generic-confirm-message").textContent')) && ev('fishFoodCount') === 1 && ev('stamina') === 0);
ev('document.getElementById("btn-generic-confirm-no").click()');
check('「やめる」で魚はそのまま残る', ev('confirmDialogOpen') === false && ev('fishFoodCount') === 1);
ev('requestEatFish("SPOILED")');
ev('document.getElementById("btn-generic-confirm-yes").click()');
check('消費期限切れの魚を食べた(必ず当たる設定): 食中毒がキューに積まれ、名前が魚名',
  ev('pendingFoodPoisons.length') === 1 && ev('pendingFoodPoisons[0].severityKey') === 'SPOILED' && ev('pendingFoodPoisons[0].name') === 'アジ');
// 2026/12/03 修正(第2周QA・R2-2): 傷んだ魚の胃袋回復は 0 が仕様(バグ修正の弾で決定。
// stomach.ts:239「傷んだ魚(SPOILED)の胃袋回復は 0 にする」/ test_bugfix_batch1.js §10)。
// 以前の期待(stamina>=1)は変更前の仕様の残り。罰は遅延発動(食中毒キュー)のまま。
check('消費期限切れの魚を食べても胃袋は回復しない(罰は遅延発動)', ev('stamina') === 0 && ev('fishFoodCount') === 0);
ev('Math.random = window.__r;');
// 出発で発動
ev('onDepartForFoodPoison()');
check('次の出発で食中毒が発動する(仲間を食べた時と同じ仕組み)', ev('activeFoodPoison !== null') && /アジ/.test(ev('document.getElementById("toast").innerHTML')), ev('document.getElementById("toast").innerHTML'));

// ---- 6. 傷んだ魚の「すてる」と冷蔵庫 ----
ev(`
  clearActiveFoodPoison(); fishStock.length = 0;
  fishStock.push({ name: 'サバ', ageMs: 0, cold: false });
  fishStock.push({ name: 'サバ', ageMs: 60 * 60000, cold: false }); // 傷んでいる
  fishLastTickAt = Date.now(); syncFishCounts();
`);
check('傷んだ魚は「食べられる魚」に数えない(getEdibleFishCount=1)', ev('getEdibleFishCount()') === 1 && ev('fishFoodCount') === 2);
check('詰み案内: 傷んだ魚だけなら「魚を食べて」と案内しない', (() => { ev('discardSpoiledFish(); fishStock.length = 0; fishStock.push({name:"サバ",ageMs:60*60000,cold:false}); syncFishCounts();');
  ev('box.length = 0;'); const m = ev('getStomachDepletedHelpMessage()'); return !/魚を食べて/.test(m); })(), ev('getStomachDepletedHelpMessage()'));
ev('discardSpoiledFishAndRefresh()');
check('「すてる」で傷んだ魚だけ消える', ev('fishFoodCount') === 0);
ev(`fishStock.push({ name: 'アジ', ageMs: 0, cold: false }); syncFishCounts();`);
ev('putFishInFridgeAndRefresh()');
check('「ぜんぶ入れる」で冷蔵庫に入る', ev('fishStock.every(f => f.cold)'));

// ---- 7. もちもの画面に鮮度ごとの行・冷蔵庫の行が出る ----
ev(`
  fishStock.length = 0;
  fishStock.push({ name: 'アジ', ageMs: 0, cold: true });
  fishStock.push({ name: 'アジ', ageMs: 20 * 60000, cold: false });
  fishStock.push({ name: 'アジ', ageMs: 50 * 60000, cold: false });
  fishLastTickAt = Date.now(); syncFishCounts(); updateInventoryUI();
`);
const invHtml = ev('document.getElementById("inventory-list") ? document.getElementById("inventory-list").innerHTML : ""');
check('もちもの: 魚カードに新鮮/もうすぐ期限/消費期限切れと魚の冷蔵庫が出る', /新鮮/.test(invHtml) && /もうすぐ期限/.test(invHtml) && /消費期限切れ/.test(invHtml) && /魚のれいぞうこ/.test(invHtml) && /fish-inventory-card/.test(invHtml), invHtml.length ? 'len=' + invHtml.length : 'inventory-list が見つからない');

// ---- 8. タケオに渡す ----
ev(`fishStock.length = 0; fishStock.push({ name: 'アジ', ageMs: 50 * 60000, cold: false }); fishLastTickAt = Date.now(); syncFishCounts();`);
check('タケオ用: 傷んだ魚だけなら渡せる魚なし(null)', ev('consumeOneFish("gift")') === null && ev('fishFoodCount') === 1);
ev(`fishStock.push({ name: 'アジ', ageMs: 0, cold: false }); fishStock.push({ name: 'アジ', ageMs: 20 * 60000, cold: false }); syncFishCounts();`);
const g = ev('JSON.stringify(consumeOneFish("gift"))');
check('タケオ用: 古いほう(もうすぐ期限)から先に渡り、傷んだ魚は残る', JSON.parse(g).status === 'EXPIRED' && ev('fishFoodCount') === 2 && ev('fishStock.some(f=>f.ageMs>=50*60000)'), g);

// ---- 9. 冷蔵庫(ボックス)の仲間: 鮮度は回復せず遅れて進む。HP/MPは回復する ----
ev(`
  var __f = { name: 'さけにぎり坊や', typeRef: { name: 'さけにぎり坊や' }, hp: 10, maxHp: 100, mp: 1, maxMp: 20, freshnessElapsedMs: 10 * 60000, lastFreshnessTick: Date.now() - 10 * 60000 };
  box.length = 0; party.length = 0; box.push(__f);
`);
ev('tickFreshness(__f)');
const fe = ev('__f.freshnessElapsedMs');
check('ボックスの仲間: 鮮度は回復せず、0.1倍で進む(10分→約11分)', fe > 10 * 60000 && Math.abs(fe - 11 * 60000) < 3000, (fe / 60000).toFixed(2) + '分');
check('ボックスの仲間: HP/MPは回復する', ev('__f.hp') > 10 && ev('__f.mp') > 1);
ev(`__f.freshnessElapsedMs = 60 * 60000; __f.lastFreshnessTick = Date.now() - 60000; tickFreshness(__f);`);
check('消費期限切れの仲間は、ボックスに入れても新鮮に戻らない', ev('getFreshnessStatus(__f)') === 'SPOILED');

// ---- 10. 仲間: 期限の種類(消費期限型/賞味期限型)ごとの状態・症状・食べた結果 ----
ev(`
  var __mk = (name, minutes) => ({ name, typeRef: { name }, hp: 10, maxHp: 10, mp: 1, maxMp: 1,
    freshnessElapsedMs: minutes * 60000, lastFreshnessTick: Date.now() });
  var __sake = __mk('さけにぎり坊や', 25);        // 消費期限型: もうすぐ期限(20分〜) / 消費期限(50分〜)
  var __youkan = __mk('羊羹将軍', 8 * 60);          // 賞味期限型: 賞味期限(7時間〜) / 傷む(21時間〜)
`);
check('期限の種類: さけにぎり坊や=消費期限型 / 羊羹将軍=賞味期限型', ev('getDeadlineType(__sake)') === 'use' && ev('getDeadlineType(__youkan)') === 'best');
// 2026/12/03 修正(第2周QA・R2-2): 64→65。'板チョコ'(賞味期限型)が dq で追加されたため。
// HEAD時点は 64(33+31)。チョコおばけ→チョコドロップ等の改名は増減なし。
// 2026/12/04 修正(eb): 65→68。寄生虫ビブリオ(賞味期限型)と腐った食べ物2種(消費期限型)が追加されたため。
// 2026/12/04 修正(103・104専用化): 68→74。専用敵6種(消費期限型1+賞味期限型5)が追加されたため。
// 2026/12/14 修正(仲間化): 78→83。龍(賞味)+ゆでたまご・チーズケーキ・アボカド(消費)+クロワッサン(賞味)。ゴーレムは石で対象外。
check('全102種に期限の種類が付いている(消費期限型52+賞味期限型50)',
  ev('Object.values(FRESHNESS_TABLE).length') === 102 && ev('Object.values(FRESHNESS_TABLE).filter(t => t.deadlineType === "use").length') === 52 && ev('Object.values(FRESHNESS_TABLE).filter(t => t.deadlineType === "best").length') === 50);

// -- 消費期限型 --
check('消費期限型(25分): 状態はEXPIRED、呼び名は「もうすぐ期限」', ev('getFreshnessStatus(__sake)') === 'EXPIRED' && ev('getFreshnessLabel(__sake)') === 'もうすぐ期限');
check('消費期限型の「もうすぐ期限」: まだ傷んでいないので品質も落ちず、症状もない',
  ev('getFreshnessEffects(__sake).atkMult') === 1 && ev('getFreshnessEffects(__sake).missChance') === 0 && ev('getFreshnessEffects(__sake).turnFailChance') === 0 && ev('getFreshnessTintHex(__sake)') === null);
ev('window.__r2 = Math.random; Math.random = () => 0;');
const impUse = JSON.parse(ev('JSON.stringify(checkFreshnessImpairment(__sake))'));
check('消費期限型の「もうすぐ期限」: 必ず当たる設定でも行動失敗・命中率低下は起きず、一言も出ない', impUse.failed === false && impUse.missed === false && impUse.flavorText === null, JSON.stringify(impUse));
ev('__sake.freshnessElapsedMs = 60 * 60000; __sake.lastFreshnessTick = Date.now();');
check('消費期限型(60分): 消費期限切れ(SPOILED)になり、魚介は命中率低下の症状が出る', ev('getFreshnessStatus(__sake)') === 'SPOILED' && ev('getFreshnessLabel(__sake)') === '消費期限切れ' && ev('getFreshnessEffects(__sake).missChance') > 0);

// -- 賞味期限型 --
check('賞味期限型(8時間): 状態はEXPIRED、呼び名は「賞味期限切れ」', ev('getFreshnessStatus(__youkan)') === 'EXPIRED' && ev('getFreshnessLabel(__youkan)') === '賞味期限切れ');
check('賞味期限型の賞味期限切れ: 症状は出ず、ATK-10%の品質低下だけ(見た目もくすむ)',
  ev('getFreshnessEffects(__youkan).atkMult') === 0.9 && ev('getFreshnessEffects(__youkan).missChance') === 0 && ev('getFreshnessEffects(__youkan).turnFailChance') === 0 && ev('getFreshnessTintHex(__youkan)') !== null);
const impBest = JSON.parse(ev('JSON.stringify(checkFreshnessImpairment(__youkan))'));
check('賞味期限型の賞味期限切れ: 必ず当たる設定でも行動失敗は起きず、「賞味期限が 切れて…」と一言だけ出る', impBest.failed === false && impBest.missed === false && /賞味期限/.test(impBest.flavorText || ''), JSON.stringify(impBest));
ev('Math.random = window.__r2;');
ev('__youkan.freshnessElapsedMs = 22 * 60 * 60000; __youkan.lastFreshnessTick = Date.now();');
check('賞味期限型(22時間): 傷んでいる(SPOILED)になる。呼び名は「消費期限切れ」ではなく「傷んでいる」', ev('getFreshnessStatus(__youkan)') === 'SPOILED' && ev('getFreshnessLabel(__youkan)') === '傷んでいる');

// -- 食べた時の抽選・表示 --
ev('window.__r3 = Math.random; Math.random = () => 0;');
const eatOnce = (name, minutes) => { ev(`stamina = 0; pendingFoodPoisons.length = 0; box.length = 0; party.length = 0; box.push(__mk(${JSON.stringify(name)}, ${minutes})); performEat(0);`); };
eatOnce('さけにぎり坊や', 25);
check('消費期限型の「もうすぐ期限」を食べても、必ず当たる設定で食中毒にならない', ev('pendingFoodPoisons.length') === 0 && ev('stamina') >= 1 && ev('box.length') === 0);
eatOnce('羊羹将軍', 8 * 60);
check('賞味期限型の賞味期限切れを食べても、必ず当たる設定で食中毒にならない', ev('pendingFoodPoisons.length') === 0 && ev('stamina') >= 1);
eatOnce('さけにぎり坊や', 700);
check('消費期限切れの仲間を食べたら、必ず当たる設定で食中毒がキューに積まれる', ev('pendingFoodPoisons.length') === 1 && ev('pendingFoodPoisons[0].severityKey') === 'SPOILED');
eatOnce('羊羹将軍', 22 * 60);
check('賞味期限型でも「傷んでいる」状態を食べたら食中毒の抽選に入る', ev('pendingFoodPoisons.length') === 1);
ev('Math.random = window.__r3;');

// -- 期限の表示(残り時間) --
ev(`
  box.length = 0; party.length = 0;
  var __a = __mk('さけにぎり坊や', 10);   // 消費期限まで 50-10 = 40分
  party.push(__a);
`);
check('期限の表示: パーティ在籍中「消費期限まで あと40分」', ev('getFreshnessDeadlineText(__a)') === '消費期限まで あと40分', ev('getFreshnessDeadlineText(__a)'));
ev('party.length = 0; box.push(__a); __a.lastFreshnessTick = Date.now();');
check('期限の表示: ボックス(冷蔵庫)に入れると進みが0.1倍なので「あと6時間40分(冷蔵中)」に延びる', ev('getFreshnessDeadlineText(__a)') === '消費期限まで あと6時間40分（冷蔵中）', ev('getFreshnessDeadlineText(__a)'));
ev('box.length = 0; var __y = __mk("羊羹将軍", 60); party.push(__y);');
check('期限の表示: 賞味期限型は「賞味期限まで あと6時間」(7時間-1時間)', ev('getFreshnessDeadlineText(__y)') === '賞味期限まで あと6時間', ev('getFreshnessDeadlineText(__y)'));
ev('__y.freshnessElapsedMs = 8 * 60 * 60000; __y.lastFreshnessTick = Date.now();');
check('期限の表示: 賞味期限切れは「食べても安全・味は落ちる」と出る', /食べても安全/.test(ev('getFreshnessDeadlineText(__y)')), ev('getFreshnessDeadlineText(__y)'));
ev('__a.freshnessElapsedMs = 60 * 60000; __a.lastFreshnessTick = Date.now(); party.length = 0; party.push(__a);');
check('期限の表示: 消費期限切れは「食べると危険」と出る', /食べると危険/.test(ev('getFreshnessDeadlineText(__a)')));
check('期限の長さの書式: 59分→「59分」/ 61分→「1時間1分」/ 2時間→「2時間」/ 100時間超→「100時間以上」',
  ev('formatDeadlineDuration(59*60000)') === '59分' && ev('formatDeadlineDuration(61*60000)') === '1時間1分' && ev('formatDeadlineDuration(120*60000)') === '2時間' && ev('formatDeadlineDuration(101*3600000)') === '100時間以上');

// -- パーティ/ボックスのカードに出る --
ev(`party.length = 0; box.length = 0; box.push(__mk('さけにぎり坊や', 10));`);
ev('window.__icon = getFighterIconUrl; getFighterIconUrl = () => "";'); // 合成した仲間はモデルが無いのでアイコンだけ空にする
ev('renderBoxRoster()');
ev('getFighterIconUrl = window.__icon;');
// 2026/12/18 変更(冷蔵庫仕様): 冷蔵庫では「あと○日」を出さず、期限探しと確認状態を出す
{
  const boxHtml = ev('document.getElementById("party-roster").innerHTML');
  check('ボックスでは「あと○日」を出さず期限探し・確認状態が出る',
    boxHtml.includes('期限をさがす') && /期限は未確認|期限を確認済み/.test(boxHtml)
    && !/消費期限まで あと/.test(boxHtml));
}

// -- 魚: いちばん近い消費期限 --
ev(`
  fishStock.length = 0;
  fishStock.push({ name: 'アジ', ageMs: 10 * 60000, cold: false });   // 40-10 = 30分
  fishStock.push({ name: 'アジ', ageMs: 0, cold: true });            // 40分 / 0.1 = 400分
  fishStock.push({ name: 'アジ', ageMs: 50 * 60000, cold: false });  // 消費期限切れは数えない
  fishLastTickAt = Date.now(); syncFishCounts();
`);
const near = JSON.parse(ev('JSON.stringify(getNearestFishDeadline())'));
check('魚: いちばん消費期限が近い魚は、常温の10分たったアジ(あと30分)。傷んだ魚は数えない', near && near.name === 'アジ' && near.cold === false && Math.abs(near.remainingMs - 30 * 60000) < 3000, JSON.stringify(near));
ev('updateInventoryUI()');
check('もちもの: 「魚の消費期限」の行に いちばん近い期限が出る', /魚の消費期限/.test(ev('document.getElementById("inventory-list").innerHTML')) && /あと30分/.test(ev('document.getElementById("inventory-list").innerHTML')));
ev('fishStock.length = 0; fishStock.push({ name: "アジ", ageMs: 0, cold: true }); fishLastTickAt = Date.now(); syncFishCounts();');
check('魚: 冷蔵庫の魚は期限が10倍に伸びる(アジ40分→400分=6時間40分)', Math.abs(JSON.parse(ev('JSON.stringify(getNearestFishDeadline())')).remainingMs - 400 * 60000) < 3000);

// ---- 11. 学びの回廊: 答え合わせに豆知識の本文が出る / ボックスのガイドの一言 ----
ev('initShrineQuizzes(1);');
const quizInfo = JSON.parse(ev('JSON.stringify({ n: shrineQuizzes.length, c: shrineQuizzes[0].correctContent, a: shrineQuizzes[0].correctAnswer, opts: shrineQuizzes[0].options })'));
check('回廊のクイズに豆知識の本文(correctContent)が入っている', quizInfo.n >= 1 && typeof quizInfo.c === 'string' && quizInfo.c.length > 10, JSON.stringify(quizInfo).slice(0, 120));
const clickOption = (answerText) => ev(`(() => { const b = [...document.querySelectorAll('#shrine-quiz-options button[data-idx]')].find(x => x.textContent === ${JSON.stringify(answerText)}); b.click(); })()`);
ev('openShrineQuiz(0);');
clickOption(quizInfo.a);
const okText = ev('document.getElementById("shrine-quiz-result").textContent');
check('正解のとき: 「せいかい！」に続けて豆知識の本文が表示される', /せいかい/.test(okText) && okText.includes(quizInfo.c), okText.slice(0, 120));
ev('document.getElementById("btn-shrine-quiz-next").click();');
const quizInfo2 = JSON.parse(ev('JSON.stringify({ c: shrineQuizzes[1].correctContent, a: shrineQuizzes[1].correctAnswer, opts: shrineQuizzes[1].options })'));
ev('openShrineQuiz(1);');
clickOption(quizInfo2.opts.find(o => o !== quizInfo2.a));
const ngText = ev('document.getElementById("shrine-quiz-result").textContent');
check('不正解のとき: 正解と、豆知識の本文が表示される', /ざんねん/.test(ngText) && ngText.includes(quizInfo2.a) && ngText.includes(quizInfo2.c), ngText.slice(0, 120));

out.forEach(line => console.log('  [' + line.slice(0, 4) + '] ' + line.slice(5)));
const failed = out.filter(x => x.startsWith('FAIL')).length;
console.log(`\n魚の鮮度の通しテスト: ${out.length - failed}件 合格 / ${failed}件 不合格`);
if (errors.length) { console.log('LOAD ERRORS:', errors.map(e => e.script + ': ' + (e.error.message || e.error))); }
process.exit(failed > 0 || errors.length > 0 ? 1 : 0);
