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

console.log(`[village-town] ${legacyScripts.length}本のスクリプトを読み込んで、村の動作を確認します...\n`);

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});

const { window } = dom;

// ブラウザ環境モック
// 2026/12/16 追随(loop16): 漂着・出航演出がrAFの時刻引数でdt積算するようになったため、実ブラウザどおり時刻を渡す。
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
// 2026/12/16 追随(loop15/17): jsdom既定は document.hidden=true(prerender)で、
// 縦持ち・タブ非表示で待ちを消費しない保留タイマーが永遠に発火しない。
// このE2Eは表示中のタブを再現するため、表示中であることを明示する。
Object.defineProperty(window.document, 'hidden', { configurable: true, get: () => false });
Object.defineProperty(window.document, 'visibilityState', { configurable: true, get: () => 'visible' });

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
  createGain() { return { gain: mockAudioParam, connect: () => {} }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {}, frequency: mockAudioParam }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {} }; }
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
    return new Proxy({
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
    }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => ({ addColorStop: () => {} }) : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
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


/* =========================================================
   村の刷新(js/village-town.ts)の動作テスト (2026/10/01 追加)
   test_boot_sequence.js と同じ読み込み環境に、ステージ1の村を実際に組み立てて確認する。
========================================================= */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${extra !== undefined ? ' => ' + extra : ''}`); }
}
const ev = (code) => window.eval(code);
/** 条件が満たされるまで状態を読み直して待つ(固定待ちの置き換え)。上限を過ぎたら失敗として投げる */
async function waitUntil(desc, cond, timeoutMs = 15000) {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try { ok = typeof cond === 'string' ? !!ev(cond) : !!(await cond()); } catch (e) { ok = false; }
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`タイムアウト(${desc})`);
    await sleep(80);
  }
}
async function press() {
  ev("window.keys = window.keys || {}; window.keys['z'] = true;");
  ev("updateVillageTown();");
  ev("window.keys['z'] = false;");
  ev("updateVillageTown();");
}
function stand(x, z) { ev(`window.player.position.set(${x}, 0, ${z});`); }
// 実際のゲームは毎フレーム(約16ms)updateVillageTown()を呼ぶ。探索ループが止まっていた直後の誤爆防止(350ms)を
// 抜けるまで、同じように呼び続けてからキーを押す。
async function warm() { for (let i = 0; i < 16; i++) { ev('updateVillageTown();'); await sleep(30); } }
/**
 * 条件が満たされるまでZを押し直す。
 * ゲーム側は更新間隔が120msを超えた状態でキーが押されると誤爆防止で350ms入力を抑止するため、
 * 負荷で warm の間隔が伸びると1回の press が取りこぼされる。間隔を詰めて温め直し、
 * 抑止が解けるのを待って押し直す(2026/12/11 負荷時実行で実際に取りこぼしを観測)。
 */
async function pressUntil(desc, cond, timeoutMs = 20000) {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try { ok = !!ev(cond); } catch (e) { ok = false; }
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`タイムアウト(${desc})`);
    for (let i = 0; i < 20; i++) { ev('updateVillageTown();'); await sleep(10); }
    await press();
    try { ok = !!ev(cond); } catch (e) { ok = false; }
    if (ok) return;
    await sleep(400);
  }
}

(async () => {
  ev('window.startOpeningSequence = function () {};'); // 起動演出は村と無関係。テスト中に世代カウンターを進めないよう無効化
  if (errors.length) { console.log('スクリプト読み込みエラーあり'); errors.forEach(e => console.log('  - ' + e.script + ': ' + (e.error.message || e.error))); process.exit(1); }
  try {
    ev("window.keys = window.keys || {};");
    // jsdomのAudioContextモックは不完全で、効果音を鳴らすとエラーになる(ゲーム本体の不具合ではない)。無音にしておく
    ev("for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }");
    // 各ステージの導入会話(setupStageN後に数百ms遅れて開く)は、開いている間は村の対象が反応しない仕様になったので、テストでは出さない
    ev("window.showDialogueOnce = function () {}; showDialogueOnce = function () {};");
    // 天気・時間帯の雰囲気適用は村の出入りと無関係に空色を上書きする(夜・雨の補正)。
    // 家の中では適用が止まり、外へ出た直後の分境界で初めて適用されると、
    // vtSetIndoor(false) が戻した村の空色が確認前に補正色へ変わって競合する
    // (2026/12/16 CIで「外へ出ると村の空に戻る」だけ失敗。実測でも適用後は
    // 村の空 e8a8c6 が夜色 54455c へ変わる)。ここで固定したいのは村側の
    // 空色の出し入れなので、雰囲気適用は止める(天気自体は test_weather_time.js)。
    ev("window.updateWeatherTime = function () {};");
    ev("setupStage1();");
    ev('dialogueOpen = false; window.dialogueOpen = false;');
    check('ステージ1の村で刷新モジュールが有効になる', ev('vtActive') === true);
    check('村の半径が大きくなっている(壁の外周が14)', ev('mazeWallColliders.some(c => Math.abs(c.minZ + 14) < 0.6 || Math.abs(c.maxZ + 14) < 0.6)'));
    const targets = ev('vtTargets.map(t => t.label)');
    check('対象が11個ある(入口4+店2+出口4+かんばん1)', targets.length === 11, targets.length);
    const ids = ev('chests.map(c => c.id)');
    check('宝箱が3つある(民家A・民家B・ぶきやの裏)', ['village-1-house-a', 'village-1-house-b', 'village-1-back'].every(i => ids.includes(i)), JSON.stringify(ids));
    check('民家Bの宝箱はふつうの宝箱(2026/12/06 宝箱見直しで金から格下げ)', ev("chests.find(c => c.id === 'village-1-house-b').isGolden") === false);
    check('ゲートが残っている', ev('bossGate !== null'));
    check('村の空の色に切り替わる(ステージ1はピンク)', ev('window.scene.background.getHex()') === ev('VILLAGE_LOOK[1].sky') && ev('window.scene.fog.color.getHex()') === ev('VILLAGE_LOOK[1].sky'));
    check('光の強さが島・フィールドと同じ水準に収まっている(まぶしさ対策)', ev('window.hemi.intensity') <= 0.75 && ev('window.sun.intensity') <= 0.6);
    check('迷路の石の床が隠れ、草の地面に差し替わっている', ev('mazeFloorMesh.visible') === false);
    // 2026/12/10 実機指摘: ステージ5の地面が淡い水色で雪や氷のように見えた。
    // 草として読めるよう、緑が青より強く、淡すぎない色であることを固定する
    const s5Ground = ev('VILLAGE_LOOK[5].ground');
    const s5r = (s5Ground >> 16) & 255, s5g = (s5Ground >> 8) & 255, s5b = s5Ground & 255;
    check('ステージ5の地面は草として読める青緑(緑が青より強く淡すぎない)', s5g > s5b + 20 && s5r < 130 && s5g < 200, `rgb(${s5r},${s5g},${s5b})`);
    check('外周の壁4枚は見えないが、当たり判定は残っている', ev('mazeWallMeshes.filter(m => !m.visible).length') === 4 && ev('mazeWallColliders.length') >= 4);
    check('未クリアではお礼の宝箱が無い', !ids.includes('village-1-thanks'), JSON.stringify(ids));
    check('村人が3人以上いる(従来の村人+おばあさん+こども)', ev('villagerNPCs.length') >= 3, ev('villagerNPCs.length'));

    // どうぐやに入る
    const itemDoor = ev("vtTargets.find(t => t.label === 'どうぐやに はいる')");
    stand(itemDoor.x, itemDoor.z);
    const gen0 = ev('window.mazeSceneGeneration');
    await pressUntil('入口で暗転が始まる', 'vtBusy === true');
    check('入口でZを押すと暗転が始まる', ev('vtBusy') === true);
    // 家遷移は240msタイマーのため、固定400ms待ちだと負荷時に遷移前の位置を読む。移動完了を条件で待つ
    await waitUntil('どうぐやの中へ移動する', `vtBusy === false && Math.abs(window.player.position.x - 70) < 3`);
    check('どうぐやの中(x=70付近)へ移動している', Math.abs(ev('window.player.position.x') - 70) < 3, ev('window.player.position.x'));
    check('家の中は暗い背景に切り替わる', ev('window.scene.background.getHex()') === ev('VILLAGE_INDOOR_LOOK.sky'));
    check('移動後は暗転フラグが戻っている', ev('vtBusy') === false);

    // 買い物(どうぐ)
    const itemShop = ev("vtTargets.find(t => t.label === 'どうぐを みる')");
    stand(itemShop.x, itemShop.z + 1.3);
    ev('coins = 1000;');
    const potion0 = ev('consumables.potion');
    await pressUntil('どうぐやの店が開く', 'vtShopOpen === true');
    check('カウンターでZを押すと店の画面が開く', ev('vtShopOpen') === true && window.document.getElementById('village-shop-modal').style.display === 'flex');
    const potionOpen = ev('consumables.potion');
    check('はじめてのどうぐやではサービスで きずぐすり3個(チュートリアル)', potionOpen === potion0 + 3, potionOpen - potion0);
    check('店主のあいさつが村のセリフ表から出る', window.document.getElementById('village-shop-modal').innerHTML.includes('はじめての お客さん'));
    ev("vtBuy('potion');");
    check('きずぐすりを買うと所持数+1・コイン-価格', ev('consumables.potion') === potionOpen + 1 && ev('coins') === 1000 - ev('POTION_PRICE'), ev('coins'));
    ev("vtBuy('potion5');");
    check('5個セットは+5', ev('consumables.potion') === potionOpen + 6);
    ev('coins = 3;'); ev("vtBuy('revive');");
    check('お金が足りない時は買えない', ev('consumables.revive') === 2);
    ev('vtCloseShop();');
    check('店を閉じるとフラグが戻る', ev('vtShopOpen') === false);

    // 外へ出る
    const exit1 = ev("vtTargets.find(t => t.label === 'そとへ でる' && t.x < 80)");
    stand(exit1.x, exit1.z);
    await pressUntil('出口で暗転が始まる', 'vtBusy === true');
    await waitUntil('村の外へ戻る', `vtBusy === false && window.player.position.x < 20`);
    check('出口を使うと村の外(x<20)へ戻る', ev('window.player.position.x') < 20, ev('window.player.position.x'));
    check('外へ出ると村の空に戻る', ev('window.scene.background.getHex()') === ev('VILLAGE_LOOK[1].sky'));

    // ぶきや: 装備は買い切り
    const armsDoor = ev("vtTargets.find(t => t.label === 'ぶきやに はいる')");
    stand(armsDoor.x, armsDoor.z);
    await pressUntil('ぶきやの入口で暗転が始まる', 'vtBusy === true');
    await waitUntil('ぶきやの中へ移動する', `vtBusy === false && window.player.position.x > 50`);
    const armsShop = ev("vtTargets.find(t => t.label === 'そうびを みる')");
    stand(armsShop.x, armsShop.z + 1.3);
    await pressUntil('ぶきやの店が開く', 'vtShopOpen === true');
    check('ぶきやの画面が開く', ev('vtShopOpen') === true && ev("vtShopKind") === 'arms');
    ev('coins = 5000;');
    const inv0 = ev('playerEquipInventory.length');
    ev("vtBuy('head');");
    check('装備を買うと持ち物に1つ増える(星2の頭)', ev('playerEquipInventory.length') === inv0 + 1 && ev('playerEquipInventory[playerEquipInventory.length-1].part') === '頭' && ev('playerEquipInventory[playerEquipInventory.length-1].rarity') === 2);
    check('売り切れ記録がopenedChestIdsに入る(セーブされる)', ev("openedChestIds.has('vshop:1:head')"));
    const coinsAfter = ev('coins');
    ev("vtBuy('head');");
    check('同じ装備は2回買えない', ev('playerEquipInventory.length') === inv0 + 1 && ev('coins') === coinsAfter);
    check('画面に「うりきれ」と出る', window.document.getElementById('village-shop-modal').innerHTML.includes('うりきれ'));
    ev('vtCloseShop();');

    // 宝箱: 開封済みは再生成で復活しない
    ev("openChest(chests.find(c => c.id === 'village-1-back'));");
    // 宝箱の付与は550ms後。固定800ms待ちではなく開封記録が付くまで待つ
    await waitUntil('宝箱の開封記録が付く', `openedChestIds.has('village-1-back')`);
    check('宝箱を開けると開封済みIDに入る', ev("openedChestIds.has('village-1-back')"));
    ev('setupStage1();');
    check('村を作り直しても開けた宝箱は復活しない', !ev('chests.map(c => c.id)').includes('village-1-back') && ev('chests.map(c => c.id)').includes('village-1-house-a'));
    check('作り直し後も売り切れが維持される', ev("openedChestIds.has('vshop:1:head')"));

    // ぶきやの「とっておき」: 未クリアはロック、クリア後に解放
    ev('setupStage1();');
    ev("vtStageNo = 1;");
    const bestBefore = ev("vtWares('arms', vtShopTheme).find(w => w.key === 'best')");
    check('未クリアでは「とっておき」がロックされている', bestBefore.locked === true);
    ev('coins = 99999;'); ev("vtShopKind = 'arms'; vtBuy('best');");
    check('ロック中の商品は買えない', !ev("openedChestIds.has('vshop:1:best')") && ev('coins') === 99999);

    // クリア後の変化: ステージ2の解放(=1のクリア)で、お礼の宝箱・旗・とっておき・セリフが変わる
    const st2 = ev("window.STAGES.find(s => s.no === 2)");
    ev("window.STAGES.find(s => s.no === 2).unlocked = true;");
    check('次のステージが解放済みならクリア済みと判定される', ev('vtIsCleared(1)') === true);
    ev('setupStage1();');
    const idsAfter = ev('chests.map(c => c.id)');
    check('クリア後はお礼の金の宝箱が広場に出る', idsAfter.includes('village-1-thanks') && ev("chests.find(c => c.id === 'village-1-thanks').isGolden") === true, JSON.stringify(idsAfter));
    check('お礼の宝箱は自動帰島(ボス報酬扱い)にならない', !ev("chests.find(c => c.id === 'village-1-thanks').isBossReward"));
    check('クリア後は「とっておき」が解放される', ev("vtShopKind = 'arms'; vtStageNo = 1; vtWares('arms', vtShopTheme).find(w => w.key === 'best').locked") === false);
    const decoBefore = ev('stageDecorations.length');
    ev("vtShopOpen = true; vtBuy('best'); vtShopOpen = false;"); // 周BG: 購入は開店中だけ成立する
    check('クリア後は「とっておき」を買える(星2の服。序盤の段階分けで上限は星2)', ev("openedChestIds.has('vshop:1:best')") && ev("playerEquipInventory[playerEquipInventory.length-1].rarity") === 2);
    ev("openChest(chests.find(c => c.id === 'village-1-thanks'));");
    // 金箱の付与は720ms後。村を作り直す前に開封記録の確定を待つ(付与前に作り直すと判定が競合する)
    await waitUntil('お礼の宝箱の開封記録が付く', `openedChestIds.has('village-1-thanks')`);
    ev('setupStage1();');
    check('開けたお礼の宝箱は村を作り直しても復活しない', !ev('chests.map(c => c.id)').includes('village-1-thanks'));
    ev("window.STAGES.find(s => s.no === 2).unlocked = false;");
    check('未解放に戻すと未クリア判定に戻る', ev('vtIsCleared(1)') === false);

    // クリアの記録: unlockNextStageAndSave()が書く(次のステージが無いステージ13でも判定できる)
    check('ステージ13は最初は未クリア', ev('vtIsCleared(13)') === false);
    ev("currentStageNo = 13; try { unlockNextStageAndSave(); } catch (e) {}");
    check('ボス撃破処理がクリアの記録を書く', ev("openedChestIds.has('stage-cleared:13')") && ev('vtIsCleared(13)') === true);
    ev("openedChestIds.delete('stage-cleared:13');");

    // ステージを離れると村の状態が片付く
    ev('clearStageObjects();');
    check('ステージを離れると村の状態が片付く', ev('vtActive') === false && ev('vtTargets.length') === 0);
    check('ステージを離れると、空・霧が村の色のまま残らない', ev('window.scene.background.getHex()') !== ev('VILLAGE_LOOK[1].sky') && ev('window.scene.fog.color.getHex()') !== ev('VILLAGE_LOOK[1].sky'));

    // 村を作るステージ(1,5,6,12,13)は大きな村、それ以外(2,3,7,8)は従来の小さな入口のまま
    // 対象の数は、ステージ6・13だけ3軒目の民家(houseC)があり、建物1軒で
    // 「はいる」「そとへ でる」の2対象が増えるので 11+2=13個になる
    for (const n of [1, 5, 6, 12, 13]) {
      let err = null;
      try { ev(`setupStage${n}();`); } catch (e) { err = e; }
      const targetCount = (n === 6 || n === 13) ? 13 : 11;
      check(`ステージ${n}は村になる(対象${targetCount}個・村人2人以上)`, !err && ev('vtActive') === true && ev('vtTargets.length') === targetCount && ev('villagerNPCs.length') >= 2, err && err.message);
    }
    for (const n of [2, 3, 7, 8]) {
      let err = null;
      try { ev(`setupStage${n}();`); } catch (e) { err = e; }
      const maxZ = err ? 0 : ev('Math.max(...mazeWallColliders.map(c => Math.max(Math.abs(c.minZ), Math.abs(c.maxZ))))');
      check(`ステージ${n}は小さな入口のまま(村なし・壁は半径6.5・ゲートと村人は残る)`,
        !err && ev('vtActive') === false && maxZ < 8 && ev('bossGate !== null') && ev('villagerNPCs.length') >= 1, err ? err.message : maxZ);
    }

    // ---- ステージ1チュートリアル(初回のみ): やることを終えるまでゲートが開かない ----
    ['tutorial:village1:shop', 'tutorial:village1:done', 'village-1-house-a'].forEach(k => ev(`openedChestIds.delete('${k}');`));
    ev("window.STAGES.find(s => s.no === 2).unlocked = false;");
    ev('setupStage1();');
    const noDlg = () => ev('dialogueOpen = false; window.dialogueOpen = false;');
    noDlg();
    check('チュートリアル中の案内表示が「村を見てまわろう」になる', ev('getVillageTutorialGuide()').includes('村を見てまわろう') && ev('getVillageTutorialGuide()').includes('□'), ev('getVillageTutorialGuide()'));
    check('チュートリアル中はゲートが閉じている', ev('villageGateBlocked()') === true);
    noDlg();
    const pot0 = ev('consumables.potion');
    ev("vtOpenShop('item', VILLAGE_THEMES[1]);");
    check('どうぐやを初めて開くと、きずぐすり3個のサービス', ev('consumables.potion') === pot0 + 3 && ev("openedChestIds.has('tutorial:village1:shop')"));
    ev('vtCloseShop();');
    ev("vtOpenShop('item', VILLAGE_THEMES[1]);"); ev('vtCloseShop();');
    check('サービスは1回だけ', ev('consumables.potion') === pot0 + 3);
    check('宝箱がまだなので、ゲートは閉じたまま', ev('villageGateBlocked()') === true);
    noDlg();
    ev("openChest(chests.find(c => c.id === 'village-1-house-a'));");
    // 付与タイマー(550ms)の完了と、毎フレームの完了記録(vtTutorialTick)の両方を待つ
    await waitUntil('宝箱の付与が完了する', "openedChestIds.has('village-1-house-a')");
    {
      const t0 = Date.now();
      while (!ev("openedChestIds.has('tutorial:village1:done')")) {
        if (Date.now() - t0 > 15000) throw new Error('タイムアウト(チュートリアル完了が記録される)');
        ev('updateVillageTown();');
        await sleep(50);
      }
    }
    check('2つとも終えるとゲートが開く(完了が記録される)', ev('villageGateBlocked()') === false && ev("openedChestIds.has('tutorial:village1:done')"));
    check('完了後の案内は「まずは奥のゲートへ」に戻る', ev('getVillageTutorialGuide()') === 'ステージ1：まずは 奥のゲートへ');
    ev('setupStage1();'); noDlg();
    check('一度終えたら、村に入り直しても制限しない', ev('villageGateBlocked()') === false);
    ev("openedChestIds.delete('tutorial:village1:done'); window.STAGES.find(s => s.no === 2).unlocked = true;");
    ev('setupStage1();'); noDlg();
    check('ステージ1を終えているセーブでは制限しない', ev('villageGateBlocked()') === false);
    ev("window.STAGES.find(s => s.no === 2).unlocked = false;");
    ev("openedChestIds.delete('tutorial:village1:done');");
    ev('setupStage5();'); noDlg();
    check('ステージ5など他の村にはチュートリアル制限がない', ev('villageGateBlocked()') === false);


    // ---- 描画の重さ(スマホ対策): 村が増やす描画メッシュ数と点光源に上限を設ける ----
    const perf = (n) => ev(`(() => {
      const eff = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
      let lights = 0, point = 0;
      window.scene.traverse(o => { if (o.isLight && eff(o)) { lights++; if (o.type === 'PointLight') point++; } });
      let mine = 0;
      const cnt = (o) => o.traverse(c => { if (c.isMesh && eff(c)) mine++; });
      stageDecorations.forEach(cnt); mazeWallMeshes.forEach(cnt);
      return { mine, point };
    })()`);
    ev('openedChestIds.clear(); setupStage1();');
    const pf = perf(1);
    check(`村が増やす描画メッシュが300個以内(家の中の部屋を含む)`, pf.mine <= 300, pf.mine);
    check('ステージ1の村で点光源を増やしていない(描画が重くなるため)', pf.point === 0, pf.point);


    // ---- 地面の見た目: まだら・道・広場は1枚のテクスチャ面で描く(境目のない柔らかい濃淡)。
    //      下地と競合しないよう polygonOffset で順序を固定し、円の面のまだらは残っていない ----
    ev('openedChestIds.clear(); setupStage1();');
    const groundTex = ev(`(() => {
      const out = { overlays: [], circlePatches: 0 };
      stageDecorations.forEach(d => {
        if (d.isInstancedMesh && d.geometry && d.geometry.type === 'CircleGeometry') out.circlePatches++;
        if (d.isMesh && d.material && d.material.map && d.geometry && d.geometry.type === 'PlaneGeometry'
          && d.geometry.parameters && d.geometry.parameters.width === 46) {
          out.overlays.push({ off: d.material.polygonOffset === true, factor: d.material.polygonOffsetFactor, units: d.material.polygonOffsetUnits, transparent: d.material.transparent === true });
        }
      });
      return out;
    })()`);
    check('地面はテクスチャ面1枚で描かれ polygonOffset で下地との競合を防いでいる',
      groundTex.overlays.length === 1 && groundTex.overlays[0].off && groundTex.overlays[0].factor < 0 && groundTex.overlays[0].transparent,
      JSON.stringify(groundTex));
    check('円の面のまだらは残っていない(境目が多角形に見えるため廃止)',
      groundTex.circlePatches === 0, JSON.stringify(groundTex));


    // ---- 会話中はキーを奪わない / 住人の顔アイコン / 表記 ----
    ev('openedChestIds.clear(); setupStage1();');
    ev('dialogueOpen = false; window.dialogueOpen = false;');
    // ゲート前のチュートリアル会話(タケオの制止)がメインループ経由で数えられると、
    // かんばん自体の反応と混ざるため、この確認ではチュートリアル完了状態にしておく
    ev("openedChestIds.add('tutorial:village1:done'); window.keys['z'] = false;");
    ev('window.__sd = 0; showDialogue = function () { window.__sd++; };');
    const board = ev("vtTargets.find(t => t.label === 'かんばんを よむ')");
    stand(board.x, board.z);
    await warm();
    ev('window.__sd = 0;'); // 抑制時間の経過待ち中に起きた無関係な会話呼び出しは数えない
    ev('dialogueOpen = true; window.dialogueOpen = true;');
    await press();
    check('会話が開いている間は、Zを押してもかんばんが反応しない', ev('window.__sd') === 0, ev('window.__sd'));
    ev('dialogueOpen = false; window.dialogueOpen = false;');
    await press();
    check('会話を閉じた直後は、押しっぱなしのZで誤爆しない', ev('window.__sd') === 0, ev('window.__sd'));
    await warm();
    await press();
    check('少し待ってからZを押すと、かんばんが読める', ev('window.__sd') === 1, ev('window.__sd'));
    check('村の住人の名前は共通の村人アイコン対象になる', ev("isVillageTownSpeaker('ケーキ屋のおばあさん')") === true && ev("isVillageTownSpeaker('こども')") === true && ev("isVillageTownSpeaker('タケオ')") === false);
    const allText = JSON.stringify(ev('VILLAGE_STORY'));
    check('セリフ表のステージ名がゲーム内の表記(ケーキのしま・魚介のしま)に合っている', !allText.includes('ケーキの島') && !allText.includes('魚介の島'));


    // ---- お礼の宝箱が、元からある飾りや障害物と重ならない(全ての村・クリア後) ----
    for (const n of [1, 5, 6, 12, 13]) {
      ev(`openedChestIds.clear(); openedChestIds.add('stage-cleared:${n}'); setupStage${n}();`); // クリア済み(次のステージが無いステージ13も含め、記録で判定)
      const gap = ev(`(() => {
        const c = chests.find(x => x.id === 'village-${n}-thanks');
        if (!c) return -1;
        const cx = c.mesh.position.x, cz = c.mesh.position.z;
        let min = 99;
        // 宝箱自身の当たり判定(2026/12/13 追加)は「他の物」ではないので除く
        obstacles.forEach(o => { if (o !== c.obstacle) min = Math.min(min, Math.hypot(o.x - cx, o.z - cz) - o.r); });
        villagerNPCs.forEach(v => { min = Math.min(min, Math.hypot(v.mesh.position.x - cx, v.mesh.position.z - cz)); });
        stageDecorations.forEach(d => {
          if (d === c.mesh || d.isInstancedMesh || (d.isMesh && Math.abs(d.rotation.x + Math.PI / 2) < 0.01)) return;
          let own = false; for (let p = d; p; p = p.parent) if (p === c.mesh) own = true;
          if (!own) min = Math.min(min, Math.hypot(d.position.x - cx, d.position.z - cz));
        });
        return min;
      })()`);
      check(`ステージ${n}(クリア後): お礼の宝箱が他の物と1.0以上離れている`, gap >= 1.0, gap);
    }
    ev("openedChestIds.clear();");


    // ---- 薬の段階: 先の村ほど強い薬が並ぶ / 戦闘での回復量 / セーブ・ロード ----
    const tiers = ev('POTION_TIERS.map(t => ({ key: t.key, heal: t.heal, full: t.full }))');
    check('薬の段階表が4段階で、回復量が弱い順に並んでいる', tiers.length === 4 && tiers[0].heal < tiers[1].heal && tiers[1].heal < tiers[2].heal && tiers[3].full === true, JSON.stringify(tiers));
    check('全ての薬のキーが所持品(consumables)に用意されている', tiers.every(t => typeof ev(`consumables.${t.key}`) === 'number'));
    const itemKeys = (n) => ev(`(() => { vtStageNo = ${n}; return vtWares('item', VILLAGE_THEMES[${n}]).map(w => w.key); })()`);
    const has = (arr, ...ks) => ks.every(k => arr.includes(k));
    const k1 = itemKeys(1), k5 = itemKeys(5), k12 = itemKeys(12), k13 = itemKeys(13);
    check('ステージ1の村: きずぐすりだけ(上位の薬は無い)', has(k1, 'potion') && !has(k1, 'potionM') && !has(k1, 'potionL') && !has(k1, 'potionMax'), JSON.stringify(k1));
    check('ステージ5の村: いいきずぐすりまで', has(k5, 'potion', 'potionM') && !has(k5, 'potionL') && !has(k5, 'potionMax'), JSON.stringify(k5));
    check('ステージ12の村: すごいきずぐすりまで', has(k12, 'potion', 'potionM', 'potionL') && !has(k12, 'potionMax'), JSON.stringify(k12));
    check('ステージ13の村: まんたんぐすりまで全部', has(k13, 'potion', 'potionM', 'potionL', 'potionMax'), JSON.stringify(k13));
    check('MPのくすり・ふっかつのくすりも引き続き並ぶ', has(k13, 'mp', 'revive'));
    check('ふっかつのくすり: ステージ1は基本だけ / 5は いい まで / 12・13は せいなる まで', !has(k1, 'reviveM') && has(k5, 'revive', 'reviveM') && !has(k5, 'reviveMax') && has(k12, 'reviveM', 'reviveMax') && has(k13, 'reviveM', 'reviveMax'), JSON.stringify([k1, k5, k12]));
    check('村の品揃えは、薬のunlockStage以下のステージの村にだけ並ぶ(全ての薬×全ての村)', ev(`(() => {
      const bad = [];
      POTION_TIERS.concat(REVIVE_TIERS).filter(t => t.price > 0).forEach(t => [1, 5, 6, 12, 13].forEach(n => {
        vtStageNo = n;
        const sold = vtWares('item', VILLAGE_THEMES[n]).some(w => w.key === t.key);
        if (sold !== (t.unlockStage <= n)) bad.push(t.key + '@' + n);
      }));
      return bad.length ? bad.join(',') : 'ok';
    })()`) === 'ok');
    // 買うと所持数が増える
    ev("vtShopKind = 'item'; vtStageNo = 13; vtShopTheme = VILLAGE_THEMES[13]; coins = 1000; consumables.potionM = 0; consumables.potionMax = 0; vtShopOpen = true;");
    ev("vtBuy('potionM'); vtBuy('potionMax'); vtShopOpen = false;"); // 周BG: 購入は開店中だけ成立する
    check('いいきずぐすり・まんたんぐすりを買うと所持数が増え、コインが減る', ev('consumables.potionM') === 1 && ev('consumables.potionMax') === 1 && ev('coins') === 1000 - 40 - 180, ev('coins'));
    ev('vtCloseShop();');
    // 戦闘での回復量(純粋な計算)
    check('回復量: いいきずぐすり+110 / すごいきずぐすり+200', ev("calcPotionHeal(POTION_TIERS[1], { hp: 10, maxHp: 300 })") === 110 && ev("calcPotionHeal(POTION_TIERS[2], { hp: 10, maxHp: 300 })") === 200);
    check('回復量: まんたんぐすりは最大HPまでの不足分(満タンなら0)', ev("calcPotionHeal(POTION_TIERS[3], { hp: 70, maxHp: 300 })") === 230 && ev("calcPotionHeal(POTION_TIERS[3], { hp: 300, maxHp: 300 })") === 0);
    // 戦闘中のアイテム画面: 持っている上位の薬だけ行が出る
    ev("consumables.potionM = 2; consumables.potionL = 0; consumables.potionMax = 1;");
    // 実際に使う: 薬を消費して回復量のぶんHPが増える(演出は省略される環境でも、消費と回復は行われる)
    ev(`window.__t = { hp: 20, maxHp: 300, mp: 0, maxMp: 0, name: 'テスト', level: 1 };
        window.getAllFighters = () => [window.__t];
        window.updateAllyHpList = function () {}; window.findModelFor = () => null; window.showAllyModel = function () {};
        window.wait = () => Promise.resolve();`);
    await ev("performPotionHeal(window.__t, POTION_TIERS[1]).then(() => window.__t.hp)").then(hp => check('いいきずぐすりを使うとHPが110増える', hp === 130, hp));
    await ev("performPotionHeal(window.__t, POTION_TIERS[3]).then(() => window.__t.hp)").then(hp => check('まんたんぐすりを使うとHPが最大まで戻る', hp === 300, hp));
    // セーブ → 読み込み
    ev("consumables.potionM = 7; consumables.potionL = 5; consumables.potionMax = 3;");
    const saved = ev("JSON.parse(JSON.stringify(buildSaveData().consumables))");
    check('セーブデータに上位の薬の所持数が入る', saved.potionM === 7 && saved.potionL === 5 && saved.potionMax === 3, JSON.stringify(saved));
    // 実際のbuildSaveData()で書き出し、実際のloadGame()で読み込む(旧セーブも)。
    // loadGame()は薬の復元のあとで3D表示の更新まで行い、この簡易環境ではそこで止まるため、止まっても復元結果を見る
    const rt = ev(`(() => {
      const out = {};
      const load = () => { try { loadGame(false); } catch (e) { out.err = String(e && e.message || e); } };
      consumables.potionM = 7; consumables.potionL = 5; consumables.potionMax = 3;
      const data = JSON.parse(JSON.stringify(buildSaveData()));
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      consumables.potionM = 0; consumables.potionL = 0; consumables.potionMax = 0;
      load();
      out.afterLoad = [consumables.potionM, consumables.potionL, consumables.potionMax];
      delete data.consumables.potionM; delete data.consumables.potionL; delete data.consumables.potionMax;
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      consumables.potionM = 9; consumables.potionL = 9; consumables.potionMax = 9;
      load();
      out.afterOld = [consumables.potionM, consumables.potionL, consumables.potionMax];
      localStorage.removeItem(SAVE_KEY);
      return out;
    })()`);
    check('実際のセーブデータ→ロードで、上位の薬の所持数が戻る', JSON.stringify(rt.afterLoad) === '[7,5,3]', JSON.stringify(rt));
    check('旧セーブ(上位の薬の項目なし)を実際に読むと0個になる(NaNにならない)', JSON.stringify(rt.afterOld) === '[0,0,0]', JSON.stringify(rt));
    ev("consumables.potionM = 0; consumables.potionL = 0; consumables.potionMax = 0;");


    // ---- ふっかつのくすりの段階 / 島のどうぐやの上位の薬 ----
    const rtiers = ev('REVIVE_TIERS.map(t => ({ key: t.key, pct: t.pct, price: t.price }))');
    check('復活薬が3段階で、HP割合が増えていく(50% / 75% / 100%)', rtiers.length === 3 && rtiers[0].pct === 0.5 && rtiers[1].pct === 0.75 && rtiers[2].pct === 1, JSON.stringify(rtiers));
    check('復活薬のキーも所持品に用意されている', rtiers.every(t => typeof ev(`consumables.${t.key}`) === 'number'));
    // 復活の実処理
    ev(`window.__d = { hp: 0, maxHp: 200, mp: 0, maxMp: 0, name: 'テスト', level: 1 };
        window.getAllFighters = () => [window.__d];
        window.updateAllyHpList = function () {}; window.findModelFor = () => null; window.showAllyModel = function () {};
        window.wait = () => Promise.resolve();`);
    for (const [i, expect] of [[0, 100], [1, 150], [2, 200]]) {
      ev('window.__d.hp = 0;');
      const hp = await ev(`performReviveHeal(window.__d, REVIVE_TIERS[${i}]).then(() => window.__d.hp)`);
      check(`復活薬${i + 1}段階目: HP${expect}(最大200の${expect / 2}%)で復活する`, hp === expect, hp);
    }
    // 島のどうぐや: ステージの到達に応じて並ぶ
    const stg = (n, unlocked) => ev(`(() => { const s = window.STAGES.find(x => x.no === ${n}); if (s) s.unlocked = ${unlocked}; return !!s; })()`);
    [5, 12, 13].forEach(n => stg(n, false));
    const rows0 = ev('renderItemShopBuyRows()');
    check('ステージ5に着く前の島のどうぐや: 上位の薬は並ばない', !rows0.includes('いいきずぐすり') && !rows0.includes('いいふっかつのくすり') && rows0.includes('きずぐすり'));
    stg(5, true);
    const rows5 = ev('renderItemShopBuyRows()');
    check('ステージ5に着くと「いいきずぐすり」「いいふっかつのくすり」が並ぶ', rows5.includes('いいきずぐすり') && rows5.includes('いいふっかつのくすり') && !rows5.includes('すごいきずぐすり') && !rows5.includes('せいなる'));
    stg(12, true);
    const rows12 = ev('renderItemShopBuyRows()');
    check('ステージ12に着くと「すごいきずぐすり」「せいなるふっかつのくすり」も並ぶ', rows12.includes('すごいきずぐすり') && rows12.includes('せいなるふっかつのくすり') && !rows12.includes('まんたんぐすり'));
    stg(13, true);
    check('ステージ13に着くと「まんたんぐすり」も並ぶ', ev('renderItemShopBuyRows()').includes('まんたんぐすり'));
    check('回復タブの行が8つ(きずぐすり系4・MP・ふっかつ系3)あり、全て絞り込みの対象(shop-recovery-row)', (ev('renderItemShopBuyRows()').match(/shop-recovery-row/g) || []).length === 8);
    // 島での購入
    ev("coins = 1000; consumables.potionM = 0; consumables.reviveMax = 0; window.shopDialogueEl = window.shopDialogueEl || { textContent: '' }; window.renderItemShopList = function () {}; renderItemShopList = function () {}; window.triggerSweetPotatoReaction = function () {}; triggerSweetPotatoReaction = function () {};");
    ev("buyTierItem('potionM'); buyTierItem('reviveMax');");
    check('島で「いいきずぐすり」と「せいなるふっかつのくすり」を買える(コイン消費・所持数+1)', ev('consumables.potionM') === 1 && ev('consumables.reviveMax') === 1 && ev('coins') === 1000 - 40 - 160, ev('coins'));
    ev("stg = null;");
    [5, 12, 13].forEach(n => stg(n, false));
    ev("coins = 1000; consumables.potionMax = 0; buyTierItem('potionMax');");
    check('まだ着いていないステージの薬は、島でも買えない', ev('consumables.potionMax') === 0 && ev('coins') === 1000);
    // セーブ(復活薬の上位)
    ev("consumables.reviveM = 6; consumables.reviveMax = 2;");
    const sv = ev("JSON.parse(JSON.stringify(buildSaveData().consumables))");
    check('セーブデータに上位の復活薬の所持数が入る', sv.reviveM === 6 && sv.reviveMax === 2, JSON.stringify(sv));
    const rt2 = ev(`(() => {
      const out = {};
      const load = () => { try { loadGame(false); } catch (e) { out.err = String(e && e.message || e); } };
      const data = JSON.parse(JSON.stringify(buildSaveData()));
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      consumables.reviveM = 0; consumables.reviveMax = 0; load();
      out.afterLoad = [consumables.reviveM, consumables.reviveMax];
      delete data.consumables.reviveM; delete data.consumables.reviveMax;
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      consumables.reviveM = 9; consumables.reviveMax = 9; load();
      out.afterOld = [consumables.reviveM, consumables.reviveMax];
      localStorage.removeItem(SAVE_KEY);
      return out;
    })()`);
    check('実際のセーブ→ロードで、上位の復活薬の所持数が戻る', JSON.stringify(rt2.afterLoad) === '[6,2]', JSON.stringify(rt2));
    check('旧セーブ(上位の復活薬の項目なし)を読むと0個になる(NaNにならない)', JSON.stringify(rt2.afterOld) === '[0,0]', JSON.stringify(rt2));
    ev("consumables.reviveM = 0; consumables.reviveMax = 0; consumables.potionM = 0; consumables.potionL = 0; consumables.potionMax = 0;");

    // ---- セリフ表: 全ての村で、必要な行が揃っている ----
    for (const n of [1, 5, 6, 12, 13]) {
      const st = ev(`VILLAGE_STORY[${n}]`);
      const ok = st && st.granny.length >= 3 && st.grannyClear.length >= 1 && st.child.length >= 2 && st.childClear.length >= 1
        && st.board && st.boardClear && st.keeper.item && st.keeper.arms && st.keeper.itemClear && st.keeper.armsClear
        && st.signA && st.signB && st.signA.length <= 6 && st.signB.length <= 6;
      check(`ステージ${n}の村のセリフ表が揃っている(看板は6文字以内)`, !!ok);
    }

    // ---- 村を巡って材料を集める収穫祭イベント ----
    // 周DG: 材料かごは解放済みの村でのみ集められる(セーブ置き換え境界)。
    // 実プレイではステージ5・6の村へ入る時点で解放済みのため、ここでもそろえる
    ev(`openedChestIds.clear();
        openedChestIds.add('stage-cleared:1');
        STAGES.forEach(st => { if (st.no === 5 || st.no === 6) st.unlocked = true; });
        window.showDialogue = function () {};
        showDialogue = window.showDialogue;
        window.showToast = function () {};
        showToast = window.showToast;
        window.saveGame = function () { return true; };
        saveGame = window.saveGame;
        coins = 100;
        setupStage1();
        dialogueOpen = false; window.dialogueOpen = false;`);
    const festivalBoard = () => ev("vtTargets.find(t => t.label === 'かんばんを よむ')");
    festivalBoard().onUse();
    check('ステージ1クリア後、掲示板から収穫祭を始められる', ev("openedChestIds.has('harvest-festival:started')"));
    const cakeBasket = ev("vtTargets.find(t => t.label === 'いちごを あつめる')");
    check('ケーキむらにいちごの材料かごが出る', !!cakeBasket);
    cakeBasket.onUse();
    // かごは二値消失せず持ち上げ+縮小の包絡で消える(取得記録・対象除去は即時)
    check('材料を拾うと進行が記録され、かごが消失包絡に入る',
      ev("openedChestIds.has('harvest-festival:pickup:1')")
      && ev('vtBasketExits.length') === 1
      && !ev("vtTargets.some(t => t.label === 'いちごを あつめる')"));
    ev('vtBasketExits[0].t = 1; vtTickBasketExits();');
    check('包絡が終わるとかごが消える',
      ev("stageDecorations.find(o => o.name === 'harvest-festival-basket-1').visible === false")
      && ev('vtBasketExits.length') === 0);
    ev('setupStage5();');
    const spiritBasket = ev("vtTargets.find(t => t.label === '精霊のしずくを あつめる')");
    check('精霊のさとの村に2つ目の材料かごが出る', !!spiritBasket);
    spiritBasket.onUse();
    ev('setupStage6();');
    const harborBasket = ev("vtTargets.find(t => t.label === '海の幸を あつめる')");
    check('りょうしむらに3つ目の材料かごが出る', !!harborBasket);
    harborBasket.onUse();
    ev('setupStage1();');
    festivalBoard().onUse();
    check('3つ集めて掲示板に戻ると収穫祭が完成し、120コインを受け取る',
      ev("openedChestIds.has('harvest-festival:complete')") && ev('coins') === 220, ev('coins'));
    check('完成後はケーキむらに専用のおまつり飾りが残る',
      ev("stageDecorations.some(o => o.name === 'harvest-festival-arch')"));
    festivalBoard().onUse();
    check('完成報酬は掲示板を再度調べても二重にもらえない', ev('coins') === 220, ev('coins'));
    const festivalSaveKeys = ev("buildSaveData().openedChests.filter(id => id.startsWith('harvest-festival:'))");
    check('開始・材料・完成の状態が既存のセーブ項目に保存される',
      festivalSaveKeys.includes('harvest-festival:started')
      && festivalSaveKeys.includes('harvest-festival:pickup:1')
      && festivalSaveKeys.includes('harvest-festival:pickup:5')
      && festivalSaveKeys.includes('harvest-festival:pickup:6')
      && festivalSaveKeys.includes('harvest-festival:complete'), JSON.stringify(festivalSaveKeys));
  } catch (e) {
    failed++; console.log('  [ERROR] ' + (e && e.stack || e));
  }
  console.log(`\n村の動作テスト: ${passed}件 合格 / ${failed}件 不合格`);
  process.exit(failed ? 1 : 0);
})();
