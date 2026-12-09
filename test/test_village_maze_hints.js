/*
  村で迷宮のヒントが誤発火しないことの回帰テスト (2026/12/09 追加)

  背景: ステージ1は村マップから始まるが、村でも currentMapMode='stage'・
  currentStageNo=1・stage1Floor=1 を満たすため、村でプレイヤーが迷宮座標
  cellToWorldX(4), cellToWorldZ(3) の近く(階段・看板のあたり)へ行くと
  橋ヒント会話が村で開いてしまっていた(ユーザーの実機報告)。
  ステージ3のデジャヴ表示も、タイマー初期値0のため村で即発火していた。

  検証項目:
  - ステージ1の村では橋ヒント・ろうそくヒントが発火しない
  - ステージ1の迷宮1階では橋ヒント・ろうそくヒントが従来どおり発火する
  - 迷宮から村へ戻ったあともヒントが発火しない
  - ステージ3の村ではデジャヴ表示が発火せず、迷宮1階では発火する

  実行方法: node test/test_village_maze_hints.js
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) { console.error('legacyScripts not found in src/main.ts'); process.exit(1); }
const legacyScripts = scriptListMatch[1]
  .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
  .split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
const document = window.document;

window.requestAnimationFrame = (fn) => setTimeout(fn, 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
window.matchMedia = (query) => ({
  matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => false,
});
const mockAudioParam = {
  value: 1, setValueAtTime: () => {},
  linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {},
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
window.Image = class {
  constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); }
};
window.HTMLCanvasElement.prototype.getContext = function (type, ...args) {
  if (type === '2d') {
    return new Proxy({
      fillRect: () => {}, clearRect: () => {}, strokeRect: () => {},
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)), width: w, height: h }),
      putImageData: () => {}, createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)), width: w, height: h }),
      setTransform: () => {}, drawImage: () => {}, save: () => {}, fillText: () => {}, restore: () => {},
      beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {}, stroke: () => {}, fill: () => {},
      arc: () => {}, measureText: () => ({ width: 10 }), transform: () => {}, rect: () => {}, clip: () => {},
    }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => ({ addColorStop: () => {} }) : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
  }
  return null;
};

const loadErrors = [];
for (const relPath of legacyScripts) {
  const fullPath = path.join(repoRoot, relPath);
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

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ev = (code) => window.eval(code);
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

async function drainDialogues() {
  // 会話を読み進めつつ、「会話が閉じた状態が1秒続く」まで見届ける。
  // 遅れて開く会話(村チュートリアル・階のにおい等、数百ms後の予約表示)を
  // 拾い損ねると、無関係の会話が開いた状態で判定してしまうため。
  const t0 = Date.now();
  let quietSince = null;
  while (Date.now() - t0 < 30000) {
    const busy = ev(`(typeof dialogueOpen !== 'undefined' && dialogueOpen) || (typeof isDialogueStartPending === 'function' && isDialogueStartPending())`);
    if (busy) {
      quietSince = null;
      // 選択肢つきの会話は advanceDialogue では進まないため、先頭の選択肢を選ぶ
      const clicked = ev(`(() => { const b = document.querySelector('.dialogue-choice-btn'); if (b) { b.click(); return true; } return false; })()`);
      if (!clicked && ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`)) ev(`advanceDialogue();`);
      await sleep(90);
    } else {
      if (quietSince === null) quietSince = Date.now();
      if (Date.now() - quietSince >= 1000) return;
      await sleep(120);
    }
  }
}

(async () => {
  for (let i = 0; i < 100; i++) {
    if (ev(`typeof setupStage1 === 'function' && typeof scene !== 'undefined' && !!scene && typeof window.player !== 'undefined' && !!window.player`)) break;
    await sleep(200);
  }
  check('ゲームが読み込める', loadErrors.length === 0, loadErrors.slice(0, 3).join(' / '));
  // jsdomのAudioContextモックは不完全で効果音でエラーになるため無音にする(e2eスモークと同じ流儀)
  ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);

  /* ---- ステージ1: 村ではヒントが発火しない ---- */
  ev(`setupStage1();`);
  await sleep(300);
  await drainDialogues();
  check('ステージ1の村に入れている', ev(`isCurrentVillage === true && currentStageNo === 1 && stage1Floor === 1`));

  const villageBridge = ev(`(() => {
    storyFlags.seenStage1BridgeHint = false;
    storyFlags.seenStage1CandleHint = false;
    stage1HintCooldownUntil = 0;
    window.player.position.set(cellToWorldX(4), 0, cellToWorldZ(3));
    updateStage1FieldObjects();
    return JSON.stringify({ dialogue: !!dialogueOpen, bridge: !!storyFlags.seenStage1BridgeHint, candle: !!storyFlags.seenStage1CandleHint });
  })()`);
  const vb = JSON.parse(villageBridge);
  check('村で橋ヒントの発火地点に立っても会話が開かない', vb.dialogue === false && vb.bridge === false, villageBridge);
  await drainDialogues();

  const villageCandle = ev(`(() => {
    storyFlags.seenStage1CandleHint = false;
    stage1HintCooldownUntil = 0;
    const cell = SPONGE_CANDLE_CELLS[0];
    window.player.position.set(cellToWorldX(cell.c), 0, cellToWorldZ(cell.r));
    updateStage1FieldObjects();
    return JSON.stringify({ dialogue: !!dialogueOpen, candle: !!storyFlags.seenStage1CandleHint });
  })()`);
  const vc = JSON.parse(villageCandle);
  check('村でろうそくヒントの発火地点に立っても会話が開かない', vc.dialogue === false && vc.candle === false, villageCandle);
  await drainDialogues();

  /* ---- ステージ1: 迷宮1階ではヒントが発火する ---- */
  ev(`setupStage1Floor1();`);
  await sleep(300);
  await drainDialogues();
  check('迷宮1階に入れている', ev(`isCurrentVillage === false && stage1Floor === 1`));

  const mazeBridge = ev(`(() => {
    storyFlags.seenStage1BridgeHint = false;
    storyFlags.seenStage1CandleHint = false;
    stage1HintCooldownUntil = 0;
    window.player.position.set(cellToWorldX(4), 0, cellToWorldZ(3));
    updateStage1FieldObjects();
    return JSON.stringify({ dialogue: !!dialogueOpen, bridge: !!storyFlags.seenStage1BridgeHint });
  })()`);
  const mb = JSON.parse(mazeBridge);
  check('迷宮1階で橋ヒントが発火する', mb.dialogue === true || mb.bridge === true, mazeBridge);
  await drainDialogues();

  const mazeCandle = ev(`(() => {
    storyFlags.seenStage1CandleHint = false;
    stage1HintCooldownUntil = 0;
    const cell = SPONGE_CANDLE_CELLS[0];
    window.player.position.set(cellToWorldX(cell.c), 0, cellToWorldZ(cell.r));
    updateStage1FieldObjects();
    return JSON.stringify({ dialogue: !!dialogueOpen, candle: !!storyFlags.seenStage1CandleHint });
  })()`);
  const mc = JSON.parse(mazeCandle);
  check('迷宮1階でろうそくヒントが発火する', mc.dialogue === true || mc.candle === true, mazeCandle);
  await drainDialogues();

  /* ---- 迷宮から村へ戻っても発火しない ---- */
  ev(`setupStage1();`);
  await sleep(300);
  await drainDialogues();
  const backVillage = ev(`(() => {
    storyFlags.seenStage1BridgeHint = false;
    storyFlags.seenStage1CandleHint = false;
    stage1HintCooldownUntil = 0;
    window.player.position.set(cellToWorldX(4), 0, cellToWorldZ(3));
    updateStage1FieldObjects();
    return JSON.stringify({ dialogue: !!dialogueOpen, bridge: !!storyFlags.seenStage1BridgeHint });
  })()`);
  const bv = JSON.parse(backVillage);
  check('迷宮から村へ戻ったあとも橋ヒントが発火しない', bv.dialogue === false && bv.bridge === false, backVillage);
  await drainDialogues();

  /* ---- ステージ3: デジャヴ表示 ---- */
  ev(`setupStage3();`);
  await sleep(300);
  await drainDialogues();
  const villageDejavu = ev(`(() => {
    stage3DejavuShownF1 = false;
    stage3DejavuTimerStart = 0;
    updateStage3Dejavu();
    return JSON.stringify({ shown: stage3DejavuShownF1, village: isCurrentVillage });
  })()`);
  const vd = JSON.parse(villageDejavu);
  check('ステージ3の村でデジャヴ表示が発火しない', vd.shown === false, villageDejavu);

  ev(`setupStage3Floor1();`);
  await sleep(300);
  await drainDialogues();
  const mazeDejavu = ev(`(() => {
    stage3DejavuShownF1 = false;
    stage3DejavuTimerStart = 0;
    updateStage3Dejavu();
    return JSON.stringify({ shown: stage3DejavuShownF1, village: isCurrentVillage, dialogue: !!dialogueOpen });
  })()`);
  const md = JSON.parse(mazeDejavu);
  check('ステージ3の迷宮1階でデジャヴ表示が発火する', md.shown === true, mazeDejavu);
  await drainDialogues();

  /* ---- 村ではチョコの川の流れ判定も発火しない (2026/12/09 追加報告) ---- */
  ev(`setupStage1();`);
  await sleep(300);
  await drainDialogues();
  const villageRiver = ev(`(() => {
    const drift = (typeof getChocoRiverDriftAt === 'function') ? getChocoRiverDriftAt(0, -4) : 'no-fn';
    return JSON.stringify({ rivers: (typeof chocoRivers !== 'undefined' ? chocoRivers.length : -1), drift });
  })()`);
  const vr = JSON.parse(villageRiver);
  check('村ではチョコの川が存在せず流れ判定も発火しない', vr.rivers === 0 && vr.drift === null, villageRiver);

  /* ---- ステージ12: 村では落とし穴が発火しない ---- */
  ev(`setupStage12();`);
  await sleep(300);
  await drainDialogues();
  const villagePitfall = ev(`(() => {
    const traps = (typeof STAGE12_PITFALL_TRAPS !== 'undefined') ? STAGE12_PITFALL_TRAPS : [];
    let placed = false;
    if (traps.length) {
      const t = traps[0];
      const cx = (t.minX !== undefined) ? (t.minX + t.maxX) / 2 : t.x;
      const cz = (t.minZ !== undefined) ? (t.minZ + t.maxZ) / 2 : t.z;
      if (typeof cx === 'number' && typeof cz === 'number') { window.player.position.set(cx, 0, cz); placed = true; }
    }
    const before = window.player.position.x + ',' + window.player.position.z;
    updateStage12Pitfall();
    updateStage12Room5Pitfall();
    const after = window.player.position.x + ',' + window.player.position.z;
    return JSON.stringify({ room: stage12ActiveRoom, active: stage12PitfallActive, placed, moved: before !== after });
  })()`);
  const vp = JSON.parse(villagePitfall);
  check('ステージ12の村では落とし穴が発火しない', vp.room === null && vp.active === false && vp.moved === false, villagePitfall);

  /* ---- ミニマップ: サイズ・ゲート壁・川マス (2026/12/09 実機報告) ---- */
  ev(`setupStage1Floor1();`);
  await sleep(300);
  await drainDialogues();
  const minimapData = ev(`(() => {
    const gates = (typeof minimapGateWallRects === 'function') ? minimapGateWallRects() : [];
    const riverKeys = (typeof minimapRiverCellKeys === 'function') ? [...minimapRiverCellKeys()] : [];
    return JSON.stringify({
      cols: window.MAZE_COLS, rows: window.MAZE_ROWS,
      gridRows: currentMazeGrid ? currentMazeGrid.length : -1,
      gridCols: currentMazeGrid && currentMazeGrid[0] ? currentMazeGrid[0].length : -1,
      expRows: exploredCells.length,
      expCols: exploredCells[0] ? exploredCells[0].length : -1,
      gateCount: gates.length,
      riverHas05: riverKeys.includes('0,5'),
      riverHas65: riverKeys.includes('6,5'),
      riverHas35: riverKeys.includes('3,5'),
    });
  })()`);
  const mm = JSON.parse(minimapData);
  check('ミニマップの元データが11x7の新レイアウトである',
    mm.cols === 11 && mm.rows === 7 && mm.gridRows === 7 && mm.gridCols === 11 && mm.expRows === 7 && mm.expCols === 11, minimapData);
  check('ミニマップに橋ゲート等の壁が描かれる(開いていないゲートが3枚)',
    mm.gateCount === 3, minimapData);
  check('ミニマップの川マスが川区間と一致し橋マスを含まない',
    mm.riverHas05 === true && mm.riverHas65 === true && mm.riverHas35 === false, minimapData);

  const gateAfterPress = ev(`(() => {
    const btn = switchButtons.find(b => b.id === 'stage1-f1-bridge-switch');
    if (btn) pressSwitchButton(btn);
    const gates = (typeof minimapGateWallRects === 'function') ? minimapGateWallRects() : [];
    return JSON.stringify({ found: !!btn, gateCount: gates.length });
  })()`);
  const gap = JSON.parse(gateAfterPress);
  check('橋スイッチを押すとミニマップの橋ゲート壁が消える(深い隠しの1枚だけ残る)',
    gap.found === true && gap.gateCount === 1, gateAfterPress);
  await drainDialogues();

  /* ---- カメラ: 迷宮の南端でもマップの外に出ない ---- */
  const camSouth = ev(`(() => {
    window.player.position.set(cellToWorldX(0), 0, cellToWorldZ(6));
    updateCamera();
    return JSON.stringify({ camZ: camera.position.z, camX: camera.position.x, pz: window.player.position.z });
  })()`);
  const cs = JSON.parse(camSouth);
  // 2026/12/09 修正: 南壁に張り付くと「迷宮内側に収める」と「カメラがプレイヤーを
  // 追い越さない(視点反転防止)」が両立しないため、反転防止を優先する。
  // カメラはプレイヤーの南側に最小距離2.2を保ち、縮んだ分は高さで補う。
  check('南端でもカメラがプレイヤーを追い越さず最小距離を保つ(視点反転防止)',
    cs.camZ > cs.pz && cs.camZ <= cs.pz + 2.2 + 1e-6, camSouth);

  const camCenter = ev(`(() => {
    window.player.position.set(0, 0, 0);
    updateCamera();
    return JSON.stringify({ camX: camera.position.x, camY: camera.position.y, camZ: camera.position.z });
  })()`);
  const cc = JSON.parse(camCenter);
  check('迷宮の内側ではカメラ追従が従来どおり(オフセット0,9,7)',
    Math.abs(cc.camX) < 1e-6 && Math.abs(cc.camY - 9) < 1e-6 && Math.abs(cc.camZ - 7) < 1e-6, camCenter);

  /* ---- 壁ジオメトリ: フロスティングの波は設計範囲内(歪みでない) ---- */
  const wallGeo = ev(`(() => {
    if (typeof applyMazeVisualTheme === 'function') applyMazeVisualTheme(1);
    const geo = createMazeWallGeometry(4, 2.5, 0.5);
    const pos = geo.attributes.position;
    let maxY = -Infinity, minTopY = Infinity, hasNaN = false;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (!Number.isFinite(y)) hasNaN = true;
      if (y > maxY) maxY = y;
      if (y > 1.5 && y < minTopY) minTopY = y;
    }
    return JSON.stringify({ maxY, minTopY, hasNaN });
  })()`);
  const wg = JSON.parse(wallGeo);
  check('壁の上端の波が設計範囲内(最大2.5・谷は1.9前後・NaNなし)',
    wg.hasNaN === false && wg.maxY <= 2.5 + 1e-6 && wg.minTopY > 1.85 && wg.minTopY < 2.1, wallGeo);

  /* ---- ミニマップ: 宝箱・出口の印は未探索でも出る (2026/12/09 ユーザー要望) ---- */
  ev(`setupStage1Floor1();`);
  await sleep(300);
  await drainDialogues();
  const markersUnexplored = ev(`(() => {
    // 全マス未探索に戻してから印の一覧を見る
    exploredCells = exploredCells.map(row => row.map(() => false));
    const markers = minimapChestMarkers();
    const ids = markers.map(m => m.id);
    const exit = minimapExitMarker();
    return JSON.stringify({
      ids,
      hasEmpty: markers.some(m => m.r === 0 && m.c === 2),
      hasSecret: ids.includes('stage1-f1-riverbank-secret'),
      hasDeep: ids.includes('stage1-f1-cream-sofa'),
      normalCount: ids.filter(id => /^stage1-f1-chest-/.test(id || '')).length,
      exit,
    });
  })()`);
  const mu = JSON.parse(markersUnexplored);
  check('未探索でも通常の宝箱の印が出る',
    mu.normalCount >= 1 && mu.hasEmpty === true, markersUnexplored);
  check('隠し宝箱(滝壺の秘密・深い隠しのソファ)は印が出ない',
    mu.hasSecret === false && mu.hasDeep === false, markersUnexplored);
  check('未探索でも出口(階段)の印が出る',
    !!mu.exit && mu.exit.r === 0 && mu.exit.c === 10 && mu.exit.kind === 'stairs', markersUnexplored);

  const markersOpened = ev(`(() => {
    const target = chests.find(ch => /^stage1-f1-chest-/.test(ch.id || ''));
    const before = minimapChestMarkers().some(m => m.id === target.id);
    target.opened = true;
    const after = minimapChestMarkers().some(m => m.id === target.id);
    return JSON.stringify({ id: target.id, before, after });
  })()`);
  const mo = JSON.parse(markersOpened);
  check('開封した宝箱の印は消える', mo.before === true && mo.after === false, markersOpened);

  const hiddenClass = ev(`(() => JSON.stringify({
    secret: isMinimapHiddenChest('stage1-f1-riverbank-secret'),
    hiddenRoom: isMinimapHiddenChest('hidden-3-f0-chest'),
    night: isMinimapHiddenChest('night-chest-2-0-20261209'),
    deep: isMinimapHiddenChest('stage1-f1-cream-sofa'),
    normal: isMinimapHiddenChest('stage1-f1-chest-2-3'),
    switchTreasure: isMinimapHiddenChest('stage2-f1-switch-treasure'),
    bossReward: isMinimapHiddenChest('stage1-boss-reward-chest'),
    eventChest: isMinimapHiddenChest('stage101-cabin-chest'),
  }))()`);
  const hc = JSON.parse(hiddenClass);
  check('隠し判定: 秘密・隠し部屋・夜・深い隠しは隠し、通常・宝物庫・ボス報酬・イベントは通常',
    hc.secret === true && hc.hiddenRoom === true && hc.night === true && hc.deep === true
    && hc.normal === false && hc.switchTreasure === false && hc.bossReward === false && hc.eventChest === false, hiddenClass);

  /* ---- ミニマップ: プレイヤー矢印の向き (2026/12/09 実機報告: 南北反転) ---- */
  const arrowDirs = ev(`(() => {
    // playerAngle = atan2(dx, dz): 北(-z)=π / 南(+z)=0 / 東(+x)=π/2 / 西(-x)=-π/2
    // 上向き矢印の先端 (0,-1) を canvas 回転した向き (sinθ, -cosθ) で判定する
    const tip = (playerAngleRad) => {
      const th = minimapArrowRotation(playerAngleRad);
      return [Math.round(Math.sin(th) * 100) / 100, Math.round(-Math.cos(th) * 100) / 100];
    };
    return JSON.stringify({
      north: tip(Math.PI), south: tip(0), east: tip(Math.PI / 2), west: tip(-Math.PI / 2),
      northEast: tip(Math.PI * 0.75),
    });
  })()`);
  const ad = JSON.parse(arrowDirs);
  check('矢印の向き: 北=上・南=下・東=右・西=左',
    ad.north[0] === 0 && ad.north[1] === -1
    && ad.south[0] === 0 && ad.south[1] === 1
    && ad.east[0] === 1 && ad.east[1] === 0
    && ad.west[0] === -1 && ad.west[1] === 0, arrowDirs);
  check('矢印の向き: 北東は右上',
    ad.northEast[0] > 0.7 && ad.northEast[1] < -0.7, arrowDirs);
  check('ミニマップ描画が矢印回転ヘルパーを使う(拡大マップも同じ描画経路)',
    ev(`drawMinimapOn.toString().includes('minimapArrowRotation')`) === true);

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('テスト失敗:', e); process.exit(1); });
