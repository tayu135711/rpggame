#!/usr/bin/env node
/* ミニマップとフィールドの一致テスト (2026/12/14 追加)
   ハーネスは test_village_maze_hints.js と同じ jsdom 方式。 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) { console.error('legacyScripts not found'); process.exit(1); }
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

window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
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
window.HTMLCanvasElement.prototype.getContext = function (type) {
  if (type === '2d') {
    return new Proxy({
      fillRect: () => {}, clearRect: () => {}, strokeRect: () => {},
      getImageData: (x, y, w, h) => ({
        data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)),
        width: w, height: h,
      }),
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
if (loadErrors.length) console.error('[load errors]', loadErrors.slice(0, 10));

const ev = (code) => window.eval(code);
const ONLY = process.env.SCENES ? process.env.SCENES.split(',') : null;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// 乱数を固定して再現性を持たせる
ev(`(() => {
  let s = 123456789;
  Math.random = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
})()`);


/* ミニマップとフィールドの一致 (2026/12/14 実機報告「ステージ1でマップと
   フィールドの実態が違う」)。
   - 踏んだマスだけでなく周囲3x3が開く(開けた部屋が軌跡にならない)
   - 壁ミミック(チョコのかべ)の壁がミニマップにも壁として出る
   - 宝箱・出口マーカーの方針(未探索でも出す/隠しは出さない/開封済みは消える)
   - ステージ1のグリッド壁とフィールド壁コライダーが一致する */
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

const WALL_MATCH_FN = `(() => {
  const grid = currentMazeGrid, cols = window.MAZE_COLS, rows = window.MAZE_ROWS, CELL = window.CELL;
  const colliders = mazeWallColliders || [];
  const gateColliders = new Set((switchGates || []).map(g => g.handle && g.handle.collider).filter(Boolean));
  const contains = (rect, x, z) => x > rect.minX + 0.05 && x < rect.maxX - 0.05 && z > rect.minZ + 0.05 && z < rect.maxZ - 0.05;
  const bad = [];
  const edges = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c < cols; c++) {
    edges.push({ key: 'H:' + r + ':' + c,
      isWall: r < rows ? !!grid[r][c].walls.N : !!grid[rows-1][c].walls.S,
      x: (c - (cols-1)/2) * CELL,
      z: r < rows ? (r - (rows-1)/2) * CELL - CELL/2 : (rows-1-(rows-1)/2) * CELL + CELL/2 });
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c <= cols; c++) {
    edges.push({ key: 'V:' + r + ':' + c,
      isWall: c < cols ? !!grid[r][c].walls.W : !!grid[r][cols-1].walls.E,
      x: c < cols ? (c - (cols-1)/2) * CELL - CELL/2 : (cols-1-(cols-1)/2) * CELL + CELL/2,
      z: (r - (rows-1)/2) * CELL });
  }
  for (const e of edges) {
    const hits = colliders.filter(rect => contains(rect, e.x, e.z));
    const nonGate = hits.filter(h => !gateColliders.has(h));
    if (e.isWall && hits.length === 0) bad.push('grid-wall-no-field ' + e.key);
    if (!e.isWall && nonGate.length > 0) bad.push('grid-open-field-wall ' + e.key);
  }
  return JSON.stringify(bad);
})()`;

(async () => {
  // ステージ1・1階
  ev(`setupStage1Floor1();`);
  await sleep(300);
  try { ev(`if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof closeDialogue === 'function') closeDialogue();`); } catch (e) {}

  const reveal = JSON.parse(ev(`(() => {
    exploredCells = exploredCells.map(row => row.map(() => false));
    window.player.position.set(cellToWorldX(2), 0, cellToWorldZ(2));
    updateExploration();
    const at = (r, c) => !!(exploredCells[r] && exploredCells[r][c]);
    let count = 0;
    for (const row of exploredCells) for (const v of row) if (v) count++;
    return JSON.stringify({
      center: at(2, 2), north: at(1, 2), south: at(3, 2), west: at(2, 1), east: at(2, 3),
      diagSolid: at(1, 3), diagSolid2: at(3, 1), far: at(6, 10), far2: at(0, 10), count,
    });
  })()`));
  check('周囲3x3マスが開く(開けた部屋が1マス幅の軌跡にならない)',
    reveal.center && reveal.north && reveal.south && reveal.west && reveal.east
    && reveal.diagSolid && reveal.diagSolid2 && reveal.count === 9, JSON.stringify(reveal));
  check('遠くのマスは開かない(じわじわ開放のまま)',
    reveal.far === false && reveal.far2 === false, JSON.stringify(reveal));

  const markers = JSON.parse(ev(`(() => {
    exploredCells = exploredCells.map(row => row.map(() => false));
    const ms = minimapChestMarkers();
    const exit = minimapExitMarker();
    return JSON.stringify({
      ids: ms.map(m => m.id), exit,
      hasEmpty: ms.some(m => m.id === 'stage1-f1-empty-chest'),
      hasSecret: ms.some(m => m.id === 'stage1-f1-riverbank-secret'),
      hasDeep: ms.some(m => m.id === 'stage1-f1-cream-sofa'),
    });
  })()`));
  check('宝箱マーカー: 通常・空っぽは未探索でも出て、隠しは出ない',
    markers.hasEmpty === true && markers.hasSecret === false && markers.hasDeep === false
    && markers.ids.length >= 3, JSON.stringify(markers));
  check('出口マーカー: 階段(0,10)が未探索でも出る',
    !!markers.exit && markers.exit.r === 0 && markers.exit.c === 10 && markers.exit.kind === 'stairs',
    JSON.stringify(markers));

  const badF1 = JSON.parse(ev(WALL_MATCH_FN));
  check('ステージ1・1階: グリッド壁とフィールド壁が一致する(ゲート除く)',
    badF1.length === 0, JSON.stringify(badF1));

  check('開口の無いマスは壁色で塗る描画になっている',
    ev(`drawMinimapOn.toString().includes('#8a7a5f')`) === true);
  // ループ38追随: 矢印はマス中心吸着をやめ連続座標(minimapPlayerPoint)で
  // 描くようになった。グリッド外を端へ寄せるクランプは同関数側にある
  check('グリッド外(隠し部屋)でもプレイヤー矢印を端に寄せる描画になっている',
    ev(`drawMinimapOn.toString().includes('minimapPlayerPoint')`)
    && ev(`minimapPlayerPoint.toString().includes('Math.min(cols - 1')`) === true);

  // ステージ1・2階
  ev(`setupStage1Floor2();`);
  await sleep(300);
  try { ev(`if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof closeDialogue === 'function') closeDialogue();`); } catch (e) {}
  const badF2 = JSON.parse(ev(WALL_MATCH_FN));
  check('ステージ1・2階: グリッド壁とフィールド壁が一致する(ゲート除く)',
    badF2.length === 0, JSON.stringify(badF2));

  // 壁ミミックの壁がミニマップに出る(ステージ13で実在確認)
  ev(`setupStage13Floor1();`);
  await sleep(300);
  try { ev(`if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof closeDialogue === 'function') closeDialogue();`); } catch (e) {}
  const mimic = JSON.parse(ev(`(() => {
    const ms = (typeof wallMimics !== 'undefined') ? wallMimics : [];
    const rects = minimapGateWallRects();
    const m = ms[0] || null;
    const included = !!(m && rects.some(r => r === m.collider));
    let afterPop = null;
    if (m) { m.popped = true; afterPop = minimapGateWallRects().some(r => r === m.collider); m.popped = false; }
    return JSON.stringify({ count: ms.length, included, afterPop });
  })()`));
  check('壁ミミックの壁がミニマップの壁矩形に含まれる(通れる表示にしない)',
    mimic.count >= 1 && mimic.included === true, JSON.stringify(mimic));
  check('剥がれたあとは壁矩形から外れる(抜け道が開く表示になる)',
    mimic.afterPop === false, JSON.stringify(mimic));


  /* ===== 2026/12/14 全ステージ点検の横展開 =====
     追従キャラが壁の外・中に置かれないことと、門・壁のミニマップ表示。 */
  const closeDlg = () => { try { ev(`if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof closeDialogue === 'function') closeDialogue();`); } catch (e) {} };
  ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);
  ev(`fieldPartyModels.length = 0; for (let i = 0; i < 3; i++) fieldPartyModels.push(new THREE.Group());`);
  const followerPos = () => JSON.parse(ev(`JSON.stringify(fieldPartyModels.map(m => ({ x: +m.position.x.toFixed(2), z: +m.position.z.toFixed(2) })))`));
  const inWall = (pos) => JSON.parse(ev(`JSON.stringify(${JSON.stringify(pos)}.map(p =>
    (mazeWallColliders || []).some(c => p.x > c.minX && p.x < c.maxX && p.z > c.minZ && p.z < c.maxZ)))`));

  // ステージ11入口: 北西の角セル。壁の中・外に出ない
  ev(`setupStage11();`); await sleep(300); closeDlg();
  let pos = followerPos();
  check('ステージ11入口: 追従3体が壁の中・外に出ない',
    pos.length === 3 && inWall(pos).every(v => !v)
    && pos.every(p => Math.abs(p.x - pos[1].x) <= 0.71), JSON.stringify(pos));
  // 亡霊に捕まった時も同じ
  ev(`onStage11GhostCaught();`); await sleep(100); closeDlg();
  pos = followerPos();
  check('ステージ11亡霊捕獲時: 追従3体が壁の中・外に出ない',
    inWall(pos).every(v => !v), JSON.stringify(pos));

  // ステージ9入口: 南壁(z=10)の内側
  ev(`setupStage9();`); await sleep(300); closeDlg();
  pos = followerPos();
  check('ステージ9入口: 追従3体が南壁の内側にいる',
    pos.every(p => p.z < 10) && inWall(pos).every(v => !v), JSON.stringify(pos));

  // ステージ10祭壇: 主人公(z=5)のすぐ後ろ
  ev(`setupStage10();`); await sleep(300); closeDlg();
  pos = followerPos();
  check('ステージ10祭壇: 追従3体が主人公の後ろ(z=6.3〜8.9)にいる',
    pos.every(p => p.z >= 6.3 && p.z <= 8.9), JSON.stringify(pos));

  // 神社の回廊: 南壁(z=15)の内側
  ev(`setupShrineArena(1);`); await sleep(300); closeDlg();
  pos = followerPos();
  check('神社の回廊: 追従3体が南壁の内側にいる',
    pos.every(p => p.z < 15) && inWall(pos).every(v => !v), JSON.stringify(pos));

  // ミニマップ: ステージ2の池の周囲壁
  ev(`setupStage2Floor1();`); await sleep(300); closeDlg();
  const s2 = JSON.parse(ev(`(() => {
    const rects = minimapGateWallRects();
    const handles = [...stage2PondPerimeterHandles, ...stage2BridgeGateHandles];
    return JSON.stringify({ handles: handles.length,
      included: handles.filter(h => rects.includes(h.collider)).length });
  })()`));
  check('ステージ2: 池の周囲壁・橋の出入口がミニマップの壁矩形に含まれる',
    s2.handles > 0 && s2.included === s2.handles, JSON.stringify(s2));

  // ステージ3へ移るとステージ2の壁は出ない(残留防止)
  ev(`setupStage3Floor1();`); await sleep(300); closeDlg();
  const stale = JSON.parse(ev(`(() => {
    const rects = minimapGateWallRects();
    const handles = [...stage2PondPerimeterHandles, ...stage2BridgeGateHandles];
    return JSON.stringify({ leaked: handles.filter(h => rects.includes(h.collider)).length,
      fakeRoom: !!stage3FakeRoom });
  })()`));
  check('別ステージでは前のステージの壁がミニマップに出ない', stale.leaked === 0, JSON.stringify(stale));
  // 偽の部屋の棚が倒れた後は入口壁が出る
  if (stale.fakeRoom) {
    const fake = JSON.parse(ev(`(() => {
      stage3FakeRoom.entryHandle = addRemovableWallSegment(stage3FakeRoom.entryCx, stage3FakeRoom.entryCz, stage3FakeRoom.entryW, stage3FakeRoom.entryD);
      const included = minimapGateWallRects().includes(stage3FakeRoom.entryHandle.collider);
      return JSON.stringify({ included });
    })()`));
    check('ステージ3: 倒れた棚の入口壁がミニマップに出る', fake.included === true, JSON.stringify(fake));
  }

  // ステージ5: 光のゲート・光の壁
  ev(`setupStage5Floor1();`); await sleep(300); closeDlg();
  const s5 = JSON.parse(ev(`(() => {
    const rects = minimapGateWallRects();
    const closed = spiritLightGates.filter(g => !g.open);
    const solid = spiritLightWalls.filter(w => w.solid);
    return JSON.stringify({
      gates: closed.length, gatesIn: closed.filter(g => g.handle && rects.includes(g.handle.collider)).length,
      walls: solid.length, wallsIn: solid.filter(w => rects.includes(w.collider)).length });
  })()`));
  check('ステージ5: 閉じた光のゲート・光の壁がミニマップに出る',
    (s5.gates === 0 || s5.gatesIn === s5.gates) && (s5.walls === 0 || s5.wallsIn === s5.walls)
    && (s5.gates + s5.walls) > 0, JSON.stringify(s5));

  // ステージ6・2階: 金の皿門
  ev(`setupStage6Floor2();`); await sleep(300); closeDlg();
  const s6 = JSON.parse(ev(`(() => {
    const rects = minimapGateWallRects();
    return JSON.stringify({ hasGate: !!stage6GoldGateHandle,
      included: !!(stage6GoldGateHandle && rects.includes(stage6GoldGateHandle.collider)) });
  })()`));
  check('ステージ6: 金の皿門がミニマップに出る', s6.hasGate && s6.included, JSON.stringify(s6));

  // ステージ8: 発酵で閉じている近道の壁
  ev(`setupStage8Floor1();`); await sleep(300); closeDlg();
  const s8 = JSON.parse(ev(`(() => {
    const rects = minimapGateWallRects();
    const closed = stage8Ferment ? stage8Ferment.edges.filter(e => e.handle) : [];
    return JSON.stringify({ closed: closed.length,
      included: closed.filter(e => rects.includes(e.handle.collider)).length });
  })()`));
  check('ステージ8: 発酵で閉じた近道の壁がミニマップに出る',
    s8.closed > 0 && s8.included === s8.closed, JSON.stringify(s8));

  // ステージ15: 埋蔵箱は掘る前から宝箱マーカーに出て、隠し金箱は出ない
  // (2026/12/14 ステージ15見直し。掘る前は kind='dialogue' の砂の山のため
  //  マーカーに出ていなかった)
  ev(`setupStage15Floor1();`); await sleep(300); closeDlg();
  const s15 = JSON.parse(ev(`(() => {
    const ms = minimapChestMarkers();
    const debug = window.getStage15Debug();
    return JSON.stringify({
      markers: ms,
      chestCell: debug.chestCell,
      buried: ms.some(m => m.id === 'stage15-buried-chest'
        && debug.chestCell && m.r === debug.chestCell.r && m.c === debug.chestCell.c),
      hidden: ms.some(m => m.id === 'hidden-15-f0-chest'),
    });
  })()`));
  check('ステージ15: 埋蔵箱が掘る前にミニマップへ出る', s15.buried === true, JSON.stringify(s15));
  check('ステージ15: 隠し金箱はミニマップに出ない', s15.hidden === false, JSON.stringify(s15));

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('テスト失敗:', e); process.exit(1); });
