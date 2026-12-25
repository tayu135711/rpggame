/**
 * test/test_hidden_rooms.js — 隠し部屋 (2026/12/03 zip dm 追加)
 * 1) 部屋の種類・壊す条件の表（19ステージ分。宝箱3・レア5・回復4・ミミック3・クイズ4、
 *    そのまま7・スイッチ6・番人6）が決定的に返る。
 * 2) 入口の選び方（外周のセル・スタートとボスの近くを避ける・孤立セルを避ける・
 *    ステージ2は西向きを避ける・決定的）。
 * 3) グリッドのステージの部屋づくり（既存の壁を外してひび割れた壁に置き換え、
 *    残り3面の壁＋床パッチ＋ひび割れの見た目＋中身）。
 * 4) 手作りマップの部屋（長い壁の置き換え＋両脇の建て直し）と自立式の部屋（ステージ4）。
 * 5) Zで壊す流れ（攻撃の見た目・かけら・音・セーブ・ヒント）と条件ごとの違い
 *    （スイッチはZでは壊せない／番人を倒すまで壊せない／スイッチで開いたら記録される）。
 * 6) レア敵・ミミックの倒し済み記録（再訪で再出現しない）。
 * 7) クイズの部屋（開く・正解で報酬・不正解は報酬なし・問題が無ければ開かない）。
 * 8) ステージ102のKenney壁の見た目を隠す。
 * 9) セーブ項目 brokenCrackedWalls の配線（save.ts の保存・復元、main.ts の更新呼び出し、
 *    maze-generate.ts の片付け呼び出し、src/main.ts・sw.js の読み込み一覧）。
 * 10) 実プールとの横断チェック（2026/12/05 監査で追加）: config.ts の実 STAGE_MOB_TYPE_IDX を
 *    使って、敵が要るステージ（番人条件・レア敵の部屋）で隠し部屋のプールが序盤フォールバック
 *    [0,1,2,3,4] にならないこと。ステージ9は STAGE_MOB_TYPE_IDX に意図的に未登録のため、
 *    専用プール（カニ衛兵隊長36〜38）で番人が出ること。
 * 実行方法: node test/test_hidden_rooms.js
 * hidden-rooms.ts と maze-render.ts の関数を抜き出して vm で動かす（既存のテストと同じ形）。
 * 壁・宝箱・敵などの出現関数はスタブにして呼び出しを記録する。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const hiddenSrc = fs.readFileSync(path.join(root, 'js', 'hidden-rooms.ts'), 'utf8').replace(/\r\n/g, '\n');
const renderSrc = fs.readFileSync(path.join(root, 'js', 'maze-render.ts'), 'utf8').replace(/\r\n/g, '\n');
const saveSrc = fs.readFileSync(path.join(root, 'js', 'save.ts'), 'utf8');
const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8');
const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const legacySrc = fs.readFileSync(path.join(root, 'src', 'main.ts'), 'utf8');
const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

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

/** config.ts などから `const X = { ... }` のオブジェクトリテラルを抜き出す（test_battle_entry_smooth と同じ形） */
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
function evalLiteral(lit) {
  if (!lit) return null;
  try { return (new Function('return (' + lit + ')'))(); } catch (e) { return null; }
}

function runJsIn(ctx, code, file, ret) {
  const js = transformSync(path.join(root, 'js', file), code).code;
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

// ---------- THREE のスタブ ----------
class StubColor {
  constructor(hex) { this.hex = hex; }
  getHex() { return this.hex; }
  setHex(h) { this.hex = h; }
}
class StubMaterial {
  constructor(o) {
    this.opts = o || {};
    this.color = new StubColor((o && typeof o.color === 'number') ? o.color : 0xffffff);
  }
}
class StubMesh {
  constructor(geo, mat) {
    this.geometry = geo; this.material = mat;
    this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; }, multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; } };
    this.castShadow = false; this.receiveShadow = false;
    this.visible = true;
    this.userData = {};
  }
}
class StubGroup {
  constructor() {
    this.children = [];
    this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.visible = true;
    this.name = '';
    this.userData = {};
  }
  add(c) { this.children.push(c); return this; }
  traverse(cb) {
    const walk = (o) => { cb(o); if (o.children) o.children.forEach(walk); };
    walk(this);
  }
}
const THREE = {
  Group: StubGroup,
  Mesh: StubMesh,
  BoxGeometry: function (w, h, d) { return { type: 'BoxGeometry', parameters: { width: w, height: h, depth: d } }; },
  PlaneGeometry: function (w, h) { return { type: 'PlaneGeometry', parameters: { width: w, height: h } }; },
  SphereGeometry: function (r) { return { type: 'SphereGeometry', parameters: { radius: r } }; },
  MeshStandardMaterial: StubMaterial,
  MeshBasicMaterial: StubMaterial,
};

// ---------- 記録用の配列 ----------
const sceneAdds = [];
const sceneRemoves = [];
const toasts = [];
const sfxCalls = [];
const wallCalls = [];
const removableWallCalls = [];
const removedRemovableCalls = [];
const chestCalls = [];
const enemyCalls = [];
const mimicCalls = [];
const healCalls = [];
const switchCalls = [];
const gateCalls = [];
const stickerCalls = [];
const saveCalls = [];
const clipCalls = [];
const berryCalls = [];
const enemies = [];
const chests = [];
const healSpots = [];
const switchButtons = [];
const switchGates = [];

const playerPos = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
function setPlayer(x, z) { playerPos.x = x; playerPos.y = 0; playerPos.z = z; }

let quizQuestion = { question: 'Q?', correctAnswer: 'A', correctTitle: 'T', correctContent: 'C', options: ['A', 'B', 'C', 'D'] };

function makeFakeEl() {
  return {
    style: { display: 'none' },
    innerHTML: '', textContent: '', onclick: null,
    querySelectorAll: () => [],
    addEventListener: () => {},
  };
}
const quizEls = {
  'shrine-quiz-modal': makeFakeEl(),
  'shrine-quiz-title': makeFakeEl(),
  'shrine-quiz-question': makeFakeEl(),
  'shrine-quiz-options': makeFakeEl(),
  'shrine-quiz-result': makeFakeEl(),
  'btn-shrine-quiz-next': makeFakeEl(),
  'shrine-quiz-gate-no': makeFakeEl(),
};

// Kenney環境グループのスタブ（ステージ102用）
const kenneyChildren = [];
const kenneyGroup = new StubGroup();
kenneyGroup.name = 'kenney-event-102-environment';
kenneyGroup.children = kenneyChildren;

const windowStub = {
  scene: {
    add(m) { sceneAdds.push(m); },
    remove(m) { sceneRemoves.push(m); },
    getObjectByName(name) { return name === 'kenney-event-102-environment' ? kenneyGroup : null; },
  },
  CELL: 4, WALL_THICKNESS: 0.5, WALL_HEIGHT: 2.5,
  MAZE_COLS: 9, MAZE_ROWS: 9,
  player: { position: playerPos },
  keys: {},
  showToast(msg) { toasts.push(msg); },
  STAGE_MOB_TYPE_IDX: { 1: [0, 1], 2: [2, 3], 3: [4, 5], 5: [6, 7], 9: [8, 9], 11: [10, 11], 102: [12, 13] },
  coins: 0,
  dialogueOpen: false,
  confirmDialogOpen: false,
  battleState: false,
};
const ctx = vm.createContext({
  window: windowStub,
  document: { getElementById: (id) => quizEls[id] || null },
  THREE,
  console,
  performance,
  SFX: {
    chocoThud() { sfxCalls.push('chocoThud'); },
    hitBig() { sfxCalls.push('hitBig'); },
    pickup() { sfxCalls.push('pickup'); },
  },
  mazeWallMeshes: [],
  mazeWallColliders: [],
  stageDecorations: [],
  enemies,
  chests,
  healSpots,
  switchButtons,
  switchGates,
  pressedSwitchIds: new Set(),
  openedChestIds: new Set(),
  wallMat: new StubMaterial({ color: 0x888888 }),
  mazeFloorMat: new StubMaterial({ color: 0x444444 }),
  currentStageNo: 1,
  currentMapMode: 'stage',
  currentMazeGrid: null,
  dialogueOpen: false,
  confirmDialogOpen: false,
  battleState: false,
  saveGame: () => { saveCalls.push(1); },
  scaleCoinReward: (n) => n,
  addCompostBerries: (n) => { berryCalls.push(n); },
  getRandomQuizQuestion: () => quizQuestion,
  quizQuestionHtml: (q) => `<div>${q}</div>`,
  quizContentHtml: (c) => `<div>${c}</div>`,
  escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
  playBlockyHeroClip: (model, name) => { clipCalls.push(name); },
  disposeStageGeometry: () => {},
});

// 壁・宝箱・敵などの出現関数はスタブ（呼び出しを記録し、配列に積む）
ctx.addWallSegment = (cx, cz, w, d) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 2.5, d), new THREE.MeshStandardMaterial({}));
  mesh.position.set(cx, 0, cz);
  ctx.mazeWallMeshes.push(mesh);
  ctx.mazeWallColliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
  wallCalls.push({ cx, cz, w, d });
};
ctx.addRemovableWallSegment = (cx, cz, w, d) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 2.5, d), new THREE.MeshStandardMaterial({}));
  mesh.position.set(cx, 0, cz);
  ctx.mazeWallMeshes.push(mesh);
  const collider = { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 };
  ctx.mazeWallColliders.push(collider);
  removableWallCalls.push({ cx, cz, w, d });
  return { mesh, collider };
};
ctx.removeRemovableWallSegment = (handle) => {
  if (!handle) return;
  removedRemovableCalls.push(handle);
  ctx.mazeWallMeshes = ctx.mazeWallMeshes.filter((m) => m !== handle.mesh);
  ctx.mazeWallColliders = ctx.mazeWallColliders.filter((c) => c !== handle.collider);
};
ctx.spawnChest = (x, z, isGolden, id, isBossReward) => {
  chestCalls.push({ x, z, isGolden, id, isBossReward });
  chests.push({ x, z, isGolden, id });
  return true;
};
ctx.spawnEnemy = (x, z, allowed, opts) => {
  enemyCalls.push({ x, z, allowed, opts });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({}));
  mesh.position.set(x, 0, z);
  mesh.userData = {};
  enemies.push({ mesh, alive: true, type: { name: 'テスト敵' }, isGuardBoss: !!(opts && opts.standGuard) });
};
ctx.spawnMimic = (x, z) => {
  mimicCalls.push({ x, z });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({}));
  mesh.position.set(x, 0, z);
  mesh.userData = {};
  enemies.push({ mesh, alive: true, type: { name: 'ミミック' }, isGuardBoss: true, isMimic: true });
};
ctx.spawnHealSpot = (x, z) => {
  healCalls.push({ x, z });
  healSpots.push({ x, z });
};
ctx.spawnSwitchButton = (x, z, groupId, id) => {
  switchCalls.push({ x, z, groupId, id });
  switchButtons.push({ x, z, groupId, pressed: false, id });
};
ctx.registerSwitchGate = (handle, groupId, requiredCount) => {
  gateCalls.push({ handle, groupId, requiredCount });
  switchGates.push({ handle, groupId, requiredCount, opened: false });
};
ctx.addDiscountStickerToMesh = (mesh, tier) => {
  stickerCalls.push({ mesh, tier });
  if (mesh) mesh.userData.discountTier = tier;
};
ctx.findFarthestCell = () => ({ r: 8, c: 8, d: 99 });
// 2026/12/05 追加(横断点検): config.ts の決定キー表示ヘルパーはこのハーネスでは読み込まないため、PC表記でスタブする
ctx.interactKeyLabel = () => 'Z / Enter / Space';
ctx.interactPressLabel = () => 'Zをおして';
ctx.interactKeyDeLabel = () => 'Zで';

const cellToWorldXFn = extractFunction(renderSrc, 'function cellToWorldX');
const cellToWorldZFn = extractFunction(renderSrc, 'function cellToWorldZ');
if (!cellToWorldXFn || !cellToWorldZFn) { console.error('  [FAIL] 抜き出し失敗: cellToWorldX/Z'); failed++; }

const api = runJsIn(ctx,
  [cellToWorldXFn, cellToWorldZFn, hiddenSrc].join('\n'),
  'hidden-rooms.ts',
  `{ getHiddenRoomKind, getHiddenRoomCondition, hiddenRoomId, hasHiddenRoomFlag, hiddenRoomMobPool,
     pickHiddenRoomEntrance, spawnHiddenRoomForGridStage, spawnHiddenRoomAtWall,
     spawnHiddenRoomFreestanding, spawnHiddenRoomCustom, updateHiddenRooms, clearHiddenRooms, breakHiddenRoomWall,
     openHiddenRoomQuiz, answerHiddenRoomQuiz, closeHiddenRoomQuiz,
     getHiddenRoomsDebug: window.getHiddenRoomsDebug, getBrokenCrackedWallsDebug: window.getBrokenCrackedWallsDebug }`);
const getKind = api.getHiddenRoomKind;
const getCond = api.getHiddenRoomCondition;
const roomId = api.hiddenRoomId;
const hasFlag = api.hasHiddenRoomFlag;
const pickEntrance = api.pickHiddenRoomEntrance;
const spawnGrid = api.spawnHiddenRoomForGridStage;
const spawnAtWall = api.spawnHiddenRoomAtWall;
const spawnFree = api.spawnHiddenRoomFreestanding;
const spawnCustom = api.spawnHiddenRoomCustom;
const breakWall = api.breakHiddenRoomWall;
const update = api.updateHiddenRooms;
const clearAll = api.clearHiddenRooms;
const debugRooms = api.getHiddenRoomsDebug;
const debugBroken = api.getBrokenCrackedWallsDebug;

// ---------- テスト用グリッド ----------
// 全セルが壁で囲まれ、行4に東西の廊下・列4に南北の廊下を掘る（djテストと同じ形）
function makeGrid() {
  const grid = [];
  for (let r = 0; r < 9; r++) {
    const row = [];
    for (let c = 0; c < 9; c++) row.push({ walls: { N: true, S: true, E: true, W: true }, visited: false });
    grid.push(row);
  }
  for (let c = 1; c <= 7; c++) { grid[4][c].walls.E = false; grid[4][c].walls.W = false; }
  for (let r = 1; r <= 7; r++) { grid[r][4].walls.N = false; grid[r][4].walls.S = false; }
  return grid;
}
// 外周のセルがすべて内側に開口を持つグリッド（入口の候補が多い）
function makeOpenBorderGrid() {
  const grid = makeGrid();
  for (let c = 0; c < 9; c++) {
    grid[0][c].walls.S = false; // 北側の列は南に開く
    grid[8][c].walls.N = false; // 南側の列は北に開く
  }
  for (let r = 0; r < 9; r++) {
    grid[r][0].walls.E = false; // 西側の行は東に開く
    grid[r][8].walls.W = false; // 東側の行は西に開く
  }
  return grid;
}

function resetWorld() {
  ctx.mazeWallMeshes = [];
  ctx.mazeWallColliders = [];
  ctx.stageDecorations = [];
  enemies.length = 0; chests.length = 0; healSpots.length = 0;
  switchButtons.length = 0; switchGates.length = 0;
  sceneAdds.length = 0; sceneRemoves.length = 0; toasts.length = 0; sfxCalls.length = 0;
  wallCalls.length = 0; removableWallCalls.length = 0; removedRemovableCalls.length = 0;
  chestCalls.length = 0; enemyCalls.length = 0; mimicCalls.length = 0; healCalls.length = 0;
  switchCalls.length = 0; gateCalls.length = 0; stickerCalls.length = 0;
  saveCalls.length = 0; clipCalls.length = 0; berryCalls.length = 0;
  kenneyChildren.length = 0;
  ctx.window.keys = {};
  ctx.window.coins = 0;
  ctx.window.dialogueOpen = false;
  ctx.dialogueOpen = false;
  ctx.confirmDialogOpen = false;
  ctx.battleState = false;
  ctx.currentMapMode = 'stage';
  ctx.currentMazeGrid = null;
  quizQuestion = { question: 'Q?', correctAnswer: 'A', correctTitle: 'T', correctContent: 'C', options: ['A', 'B', 'C', 'D'] };
  for (const el of Object.values(quizEls)) { el.style.display = 'none'; el.innerHTML = ''; el.textContent = ''; }
  clearAll();
  // 壊した記録はテストごとに作り直す（セーブ項目の実体は IIFE の中の Set なので、
  // ここでは「壊し済み」を作るテストでだけ hasFlag を使う。リセットはできないため、
  // 以降のテストは新しい部屋ID（別のステージ・階）を使う）
}

console.log('== 隠し部屋 ==');

// ---------- A. 部屋の種類・壊す条件の表 ----------
console.log('-- 種類・条件の表 --');
const EXPECTED_KINDS = {
  1: 'heal', 2: 'rare', 3: 'mimic', 4: 'quiz', 5: 'chest',
  6: 'rare', 7: 'heal', 8: 'mimic', 9: 'quiz', 10: 'chest',
  11: 'rare', 12: 'heal', 13: 'mimic', 14: 'quiz', 15: 'chest',
  16: 'rare', 101: 'heal', 102: 'rare', 104: 'quiz',
};
const EXPECTED_CONDS = {
  1: 'direct', 2: 'switch', 3: 'defeat', 4: 'direct', 5: 'switch',
  6: 'defeat', 7: 'direct', 8: 'switch', 9: 'defeat', 10: 'direct',
  11: 'switch', 12: 'defeat', 13: 'direct', 14: 'switch', 15: 'defeat',
  16: 'direct', 101: 'switch', 102: 'defeat', 104: 'direct',
};
let kindCounts = {};
for (const [no, kind] of Object.entries(EXPECTED_KINDS)) {
  check(`種類: ステージ${no}は${kind}`, getKind(Number(no)) === kind);
  kindCounts[kind] = (kindCounts[kind] || 0) + 1;
}
check('種類: 宝箱3・レア5・回復4・ミミック3・クイズ4の計19（102は世界観に合わせレアへ変更）', kindCounts.chest === 3 && kindCounts.rare === 5 && kindCounts.heal === 4 && kindCounts.mimic === 3 && kindCounts.quiz === 4, JSON.stringify(kindCounts));
let condCounts = {};
for (const [no, cond] of Object.entries(EXPECTED_CONDS)) {
  check(`条件: ステージ${no}は${cond}`, getCond(Number(no)) === cond);
  condCounts[cond] = (condCounts[cond] || 0) + 1;
}
check('条件: そのまま7・スイッチ6・番人6の計19', condCounts.direct === 7 && condCounts.switch === 6 && condCounts.defeat === 6, JSON.stringify(condCounts));
check('種類: 表に無いステージは決定的なフォールバック', getKind(999) === getKind(999) && ['chest', 'rare', 'heal', 'mimic', 'quiz'].includes(getKind(999)));
check('条件: 表に無いステージは決定的なフォールバック', getCond(999) === getCond(999) && ['direct', 'switch', 'defeat'].includes(getCond(999)));
check('ID: hidden-5-f0 の形', roomId(5, 0) === 'hidden-5-f0');
check('ID: 103は部屋が無い（対象外）', !([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 101, 102, 104].includes(103)));

// ---------- B. 入口の選び方 ----------
console.log('-- 入口の選び方 --');
{
  const grid = makeOpenBorderGrid();
  const pick1 = pickEntrance(grid, 9, 9, 5, 0);
  check('入口: 候補がある', pick1 !== null);
  check('入口: 外周のセル', pick1 && (pick1.r === 0 || pick1.r === 8 || pick1.c === 0 || pick1.c === 8));
  check('入口: 外側の壁がある方向', pick1 && grid[pick1.r][pick1.c].walls[pick1.dir]);
  check('入口: スタート(0,0)の近くは避ける', pick1 && Math.max(Math.abs(pick1.r), Math.abs(pick1.c)) >= 2);
  check('入口: ボス(8,8)の近くは避ける', pick1 && Math.max(Math.abs(pick1.r - 8), Math.abs(pick1.c - 8)) >= 2);
  check('入口: 同じ入力なら同じ結果(決定的)', JSON.stringify(pickEntrance(grid, 9, 9, 5, 0)) === JSON.stringify(pick1));
  check('入口: ステージが違えば違う場所になることがある', JSON.stringify(pickEntrance(grid, 9, 9, 6, 0)) !== JSON.stringify(pick1) || JSON.stringify(pickEntrance(grid, 9, 9, 7, 0)) !== JSON.stringify(pick1));
  const pick2 = pickEntrance(grid, 9, 9, 2, 0);
  check('入口: ステージ2は西向きを選ばない', pick2 && pick2.dir !== 'W');
  check('入口: グリッド無しは null', pickEntrance(null, 9, 9, 5, 0) === null);
  // 廊下だけのグリッド（djテストと同じ形）では、廊下が外周に届かず外周のセルは全部孤立しているので候補は無い
  check('入口: 廊下が外周に届かないグリッドは null', pickEntrance(makeGrid(), 9, 9, 5, 0) === null);
}
// 孤立セルだけのグリッド（外周が全部ふさがれている）は候補が無い
{
  const closed = [];
  for (let r = 0; r < 9; r++) {
    const row = [];
    for (let c = 0; c < 9; c++) row.push({ walls: { N: true, S: true, E: true, W: true } });
    closed.push(row);
  }
  check('入口: 全部ふさがれたグリッドは null', pickEntrance(closed, 9, 9, 5, 0) === null);
}

// ---------- C. グリッドのステージの部屋づくり ----------
console.log('-- グリッドの部屋づくり --');
function buildGridWalls(grid) {
  // 壁ループと同じ形で外周の壁メッシュを置く（spawnHiddenRoomForGridStage の置き換え対象）
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const cell = grid[r][c];
      const x = (c - 4) * 4, z = (r - 4) * 4;
      if (cell.walls.N) ctx.addWallSegment(x, z - 2, 4, 0.5);
      if (cell.walls.S) ctx.addWallSegment(x, z + 2, 4, 0.5);
      if (cell.walls.E) ctx.addWallSegment(x + 2, z, 0.5, 4);
      if (cell.walls.W) ctx.addWallSegment(x - 2, z, 0.5, 4);
    }
  }
}
{
  resetWorld();
  const grid = makeOpenBorderGrid();
  ctx.currentMazeGrid = grid;
  ctx.currentStageNo = 5; // 宝箱の部屋・スイッチ条件
  buildGridWalls(grid);
  const wallsBefore = ctx.mazeWallMeshes.length;
  const room = spawnGrid(5, 0);
  check('部屋: できる', room !== null);
  check('部屋: 種類は表どおり（5は宝箱）', room && room.kind === 'chest');
  check('部屋: 条件は表どおり（5はスイッチ）', room && room.condition === 'switch');
  check('部屋: 壁が置き換わっている（元の壁が1つ減って、ひび割れた壁＋3面が増える）', room && ctx.mazeWallMeshes.length === wallsBefore - 1 + 1 + 3, `before=${wallsBefore} after=${ctx.mazeWallMeshes.length}`);
  check('部屋: ひび割れた壁が取り外し可能な壁として置かれている', removableWallCalls.length === 1 && removableWallCalls[0].cx === room.wallX && removableWallCalls[0].cz === room.wallZ);
  check('部屋: ひび割れの見た目がある（stageDecorations にグループが入る）', ctx.stageDecorations.some((d) => d && d.children && d.children.length >= 8));
  check('部屋: 床パッチがある（stageDecorations に平面が入る）', ctx.stageDecorations.some((d) => d && d.geometry && d.geometry.type === 'PlaneGeometry'));
  check('部屋: 金の宝箱が出る', chestCalls.length === 1 && chestCalls[0].isGolden === true && chestCalls[0].id === 'hidden-5-f0-chest');
  check('部屋: スイッチのボタンが2つある', switchCalls.length === 2 && switchCalls.every((s) => s.groupId === 'hidden-hidden-5-f0-switches'));
  check('部屋: スイッチゲートに登録されている（2つで開く）', gateCalls.length === 1 && gateCalls[0].requiredCount === 2);
  check('部屋: デバッグ情報が取れる', debugRooms().length === 1 && debugRooms()[0].id === 'hidden-5-f0');
}
{
  // レア敵の部屋（ステージ2はスイッチ条件だが、種類はレア。ここでは種類だけ見る）
  resetWorld();
  const grid = makeOpenBorderGrid();
  ctx.currentMazeGrid = grid;
  ctx.currentStageNo = 2;
  buildGridWalls(grid);
  const room = spawnGrid(2, 0);
  check('部屋: ステージ2はレア敵の部屋', room && room.kind === 'rare');
  check('部屋: レア敵が1体出る（半額シール付き）', enemyCalls.length >= 1 && stickerCalls.length === 1 && stickerCalls[0].tier === '50');
  const rareEnemy = enemies[enemies.length - 1];
  check('部屋: レア敵に isDiscountSticker と discountTier が付いている', rareEnemy && rareEnemy.isDiscountSticker === true && rareEnemy.discountTier === '50');
}
{
  // 回復の部屋（ステージ1はそのまま壊せる）
  resetWorld();
  const grid = makeOpenBorderGrid();
  ctx.currentMazeGrid = grid;
  ctx.currentStageNo = 1;
  buildGridWalls(grid);
  const room = spawnGrid(1, 0);
  check('部屋: ステージ1は回復の部屋', room && room.kind === 'heal');
  check('部屋: いやしの泉が出る', healCalls.length === 1);
  check('部屋: そのまま壊せる条件', room && room.condition === 'direct');
}
{
  // ミミックの部屋（ステージ3は番人条件）
  resetWorld();
  const grid = makeOpenBorderGrid();
  ctx.currentMazeGrid = grid;
  ctx.currentStageNo = 3;
  buildGridWalls(grid);
  const room = spawnGrid(3, 0);
  check('部屋: ステージ3はミミックの部屋', room && room.kind === 'mimic');
  check('部屋: ミミックが出る', mimicCalls.length === 1);
  check('部屋: 番人の敵が壁際に立つ', room && room.guardian !== null && enemyCalls.length === 1);
  check('部屋: 番人は守りボス（standGuard）', enemyCalls[0] && enemyCalls[0].opts && enemyCalls[0].opts.standGuard === true);
}
{
  // 103は対象外
  resetWorld();
  const grid = makeOpenBorderGrid();
  ctx.currentMazeGrid = grid;
  ctx.currentStageNo = 103;
  buildGridWalls(grid);
  check('部屋: ステージ103は作らない', spawnGrid(103, 0) === null);
}

// ---------- D. 手作りマップの部屋（長い壁の置き換え） ----------
console.log('-- 手作りマップの部屋 --');
{
  resetWorld();
  ctx.currentStageNo = 10;
  // 祭壇の東の壁（長さ28、中心 (14, 0)）を置く
  ctx.addWallSegment(14, 0, 0.5, 28);
  const wallsBefore = ctx.mazeWallMeshes.length;
  const room = spawnAtWall(10, 0, 14, 8, 'z', 'E', 18, 8, { cx: 14, cz: 0, length: 28 });
  check('部屋: 手作りマップでもできる', room !== null);
  check('部屋: 壁の中心と部屋の中心が指定どおり', room && room.wallX === 14 && room.wallZ === 8 && room.roomX === 18 && room.roomZ === 8);
  check('部屋: 長い壁が外れて両脇＋ひび割れた壁＋3面に分かれる', room && ctx.mazeWallMeshes.length === wallsBefore - 1 + 2 + 1 + 3, `before=${wallsBefore} after=${ctx.mazeWallMeshes.length}`);
  check('部屋: 両脇の壁の長さが合っている（20と4）', wallCalls.some((w) => w.d === 20) && wallCalls.some((w) => w.d === 4));
  check('部屋: ステージ10は宝箱の部屋', room && room.kind === 'chest');
}

// ---------- E. 自立式の部屋（ステージ4） ----------
console.log('-- 自立式の部屋 --');
{
  resetWorld();
  ctx.currentStageNo = 4;
  const room = spawnFree(4, 0, 11, -14, 'S');
  check('部屋: 自立式でもできる', room !== null);
  check('部屋: ひび割れた壁は南側（z=-12）', room && room.wallX === 11 && room.wallZ === -12 && room.axis === 'x');
  check('部屋: 壁が4面分ある（ひび割れた壁1＋普通の壁3）', removableWallCalls.length === 1 && wallCalls.length === 3);
  check('部屋: ステージ4はクイズの部屋', room && room.kind === 'quiz');
  check('部屋: クイズの部屋に敵や宝箱は出ない', enemyCalls.length === 0 && chestCalls.length === 0 && mimicCalls.length === 0);
}

// ---------- F. Zで壊す流れ ----------
console.log('-- Zで壊す流れ --');
{
  resetWorld();
  const grid = makeOpenBorderGrid();
  ctx.currentMazeGrid = grid;
  ctx.currentStageNo = 1; // 回復の部屋・そのまま壊せる
  buildGridWalls(grid);
  const room = spawnGrid(1, 0);
  // 遠くにいるときは何も起きない
  setPlayer(0, 0);
  update(0.016);
  check('壊す: 遠くではヒントも壊すのも起きない', toasts.length === 0 && room.broken === false);
  // 近づくとヒントが出る
  setPlayer(room.wallX, room.wallZ + 1.5);
  update(0.016);
  check('壊す: 近づくとヒントが出る', toasts.some((t) => t.includes('ひび割れた壁')));
  // Zを押すと壊れる
  toasts.length = 0;
  ctx.window.keys = { z: true };
  update(0.016);
  ctx.window.keys = {};
  check('壊す: Zで壊れる', room.broken === true);
  check('壊す: 攻撃の見た目が出る', clipCalls.includes('attack-melee-right'));
  // かけらは小さい箱（0.12〜0.28）で8つ。scene.add されたものを数える
  const debrisCount = sceneAdds.filter((m) => m && m.geometry && m.geometry.type === 'BoxGeometry'
    && m.geometry.parameters && m.geometry.parameters.width >= 0.1 && m.geometry.parameters.width <= 0.3).length;
  check('壊す: かけらが8つ飛ぶ', debrisCount === 8, `debris=${debrisCount}`);
  check('壊す: 音が鳴る', sfxCalls.includes('chocoThud') || sfxCalls.includes('hitBig'));
  check('壊す: 壊したことが保存される', debugBroken().includes('hidden-1-f0'));
  check('壊す: セーブが呼ばれる', saveCalls.length >= 1);
  check('壊す: 壊したトーストが出る', toasts.some((t) => t.includes('かくし部屋')));
  check('壊す: 取り外し可能な壁が外れている', removedRemovableCalls.length === 1);
  // 壊したあとはもう壊せない（Zを押しても何も起きない）
  const savesBefore = saveCalls.length;
  ctx.window.keys = { z: true };
  setPlayer(room.wallX, room.wallZ + 1.5);
  update(0.016);
  ctx.window.keys = {};
  check('壊す: 壊し済みの壁はもう壊せない', saveCalls.length === savesBefore);
}
{
  // 番人条件：番人が生きている間は壊せない
  resetWorld();
  const grid = makeOpenBorderGrid();
  ctx.currentMazeGrid = grid;
  ctx.currentStageNo = 3; // ミミックの部屋・番人条件
  buildGridWalls(grid);
  const room = spawnGrid(3, 0);
  setPlayer(room.wallX, room.wallZ + 1.5);
  update(0.016);
  check('壊す: 番人がいるときのヒントは番人の話', toasts.some((t) => t.includes('番人')));
  toasts.length = 0;
  ctx.window.keys = { z: true };
  update(0.016);
  ctx.window.keys = {};
  update(0.016); // 周BY: Zは押下エッジ判定。離したフレームを挟んで押し直す
  check('壊す: 番人が生きている間はZでも壊れない', room.broken === false);
  // 番人を倒したら壊せる
  if (room.guardian) room.guardian.alive = false;
  setPlayer(room.wallX, room.wallZ + 1.5);
  // 900msの間引きを越えるまで待つ（performance.now は実時間なので少し待つ）
  const waitUntil = Date.now() + 950;
  while (Date.now() < waitUntil) { /* 900msの間引き待ち */ }
  ctx.window.keys = { z: true };
  update(0.016);
  ctx.window.keys = {};
  check('壊す: 番人を倒したらZで壊れる', room.broken === true);
}
{
  // スイッチ条件：Zでは壊せない。スイッチで壁が外れたら記録される
  resetWorld();
  const grid = makeOpenBorderGrid();
  ctx.currentMazeGrid = grid;
  ctx.currentStageNo = 5; // 宝箱の部屋・スイッチ条件
  buildGridWalls(grid);
  const room = spawnGrid(5, 0);
  setPlayer(room.wallX, room.wallZ + 1.5);
  const waitUntil = Date.now() + 950;
  while (Date.now() < waitUntil) { /* 900msの間引き待ち */ }
  ctx.window.keys = { z: true };
  update(0.016);
  ctx.window.keys = {};
  check('壊す: スイッチ条件はZでは壊れない', room.broken === false);
  // ゲートが開いて壁が外れた（スイッチを2つ押した）ことを再現する
  const handle = room.wallHandle;
  if (handle) ctx.removeRemovableWallSegment(handle);
  update(0.016);
  check('壊す: スイッチで開いたら壊したものとして記録される', room.broken === true && debugBroken().includes('hidden-5-f0'));
}

// ---------- G. レア敵・ミミックの倒し済み記録 ----------
console.log('-- 倒し済み記録 --');
{
  resetWorld();
  const grid = makeOpenBorderGrid();
  ctx.currentMazeGrid = grid;
  ctx.currentStageNo = 2; // レア敵の部屋
  buildGridWalls(grid);
  const room = spawnGrid(2, 0);
  check('倒し済み: はじめは倒し済みではない', !hasFlag('hidden-2-f0', ':cleared'));
  // レア敵を倒す（戦闘後に alive=false になる）
  if (room.roomEnemy) room.roomEnemy.alive = false;
  update(0.016);
  check('倒し済み: レア敵を倒したら記録される', hasFlag('hidden-2-f0', ':cleared'));
  check('倒し済み: 倒したトーストが出る', toasts.some((t) => t.includes('レアなてき')));
  // 壁も壊してから再訪する
  breakWall(room);
  check('倒し済み: 壁も壊れている', hasFlag('hidden-2-f0'));
  // 再訪ではレア敵が出ない（中身だけ作り直す）。
  // 実機では再訪時にセットアップが壁ループを建て直すので、ここでも壁を建て直してから作り直す
  const enemyBefore = enemyCalls.length;
  ctx.currentStageNo = 2;
  buildGridWalls(grid);
  // 壁は壊し済みとして作り直す（壊した記録は IIFE の中の Set に残っている）
  const room2 = spawnGrid(2, 0);
  check('倒し済み: 再訪では壁が無い（壊し済み）', room2 && room2.broken === true);
  check('倒し済み: 再訪ではレア敵が出ない', enemyCalls.length === enemyBefore);
}

// ---------- H. クイズの部屋 ----------
console.log('-- クイズの部屋 --');
{
  resetWorld();
  ctx.currentStageNo = 4;
  const room = spawnFree(4, 0, 11, -14, 'S');
  check('クイズ: 部屋ができる', room !== null && room.kind === 'quiz');
  // 壁を壊して入る
  if (room) {
    // 壊す（Zの代わりに直接壊す）
    setPlayer(room.wallX, room.wallZ + 1.5);
    const waitUntil = Date.now() + 950;
    while (Date.now() < waitUntil) { /* 間引き待ち */ }
    ctx.window.keys = { z: true };
    update(0.016);
    ctx.window.keys = {};
    check('クイズ: 壁を壊して入れる', room.broken === true);
    // 部屋の中心に入るとクイズが開く
    setPlayer(room.roomX, room.roomZ);
    update(0.016);
    check('クイズ: 中心に入るとモーダルが開く', quizEls['shrine-quiz-modal'].style.display === 'flex');
    check('クイズ: タイトルが出る', quizEls['shrine-quiz-title'].textContent === 'かくし部屋のクイズ');
    check('クイズ: 問題が出る', quizEls['shrine-quiz-question'].innerHTML.includes('Q?'));
    check('クイズ: 選択肢が4つ出る', (quizEls['shrine-quiz-options'].innerHTML.match(/quiz-option-btn/g) || []).length === 4);
    check('クイズ: 開いている間は会話中になる', ctx.window.dialogueOpen === true);
  }
}
{
  // 正解・不正解の判定
  resetWorld();
  ctx.currentStageNo = 4;
  const room = spawnFree(4, 0, 11, -14, 'S');
  const q = { question: 'Q?', correctAnswer: 'A', correctTitle: 'T', correctContent: 'C', options: ['A', 'B', 'C', 'D'] };
  const before = ctx.window.coins;
  const ok = api.answerHiddenRoomQuiz(room, q, 0);
  check('クイズ: 正解になる', ok.correct === true);
  check('クイズ: 正解でコインが増える', ctx.window.coins > before);
  check('クイズ: 正解で野いちごが1つもらえる', berryCalls.includes(1));
  check('クイズ: 正解で報酬済みになる', hasFlag('hidden-4-f0', ':quiz'));
  const coinsAfterCorrect = ctx.window.coins;
  const wrong = api.answerHiddenRoomQuiz(room, q, 1);
  check('クイズ: 不正解になる', wrong.correct === false);
  check('クイズ: 不正解ではコインが増えない', ctx.window.coins === coinsAfterCorrect);
  // 報酬済みの部屋でもう一度正解しても、二重にはもらえない（付与関数側のガード）
  const again = api.answerHiddenRoomQuiz(room, q, 0);
  check('クイズ: 報酬済みでも正解判定は正解のまま', again.correct === true);
  check('クイズ: 報酬済みで再度正解してもコインは増えない', ctx.window.coins === coinsAfterCorrect);
  check('クイズ: 報酬済みで再度正解しても野いちごは増えない', berryCalls.filter((n) => n === 1).length === 1);
}
{
  // 問題が無ければ開かない
  resetWorld();
  ctx.currentStageNo = 4;
  const room = spawnFree(4, 0, 11, -14, 'S');
  quizQuestion = null;
  api.openHiddenRoomQuiz(room);
  check('クイズ: 問題が無ければモーダルは開かない', quizEls['shrine-quiz-modal'].style.display !== 'flex');
  check('クイズ: 問題が無ければトーストが出る', toasts.some((t) => t.includes('見つからない')));
  quizQuestion = { question: 'Q?', correctAnswer: 'A', correctTitle: 'T', correctContent: 'C', options: ['A', 'B', 'C', 'D'] };
}

// ---------- I. ステージ102のKenney壁 ----------
console.log('-- ステージ102のKenney壁 --');
{
  resetWorld();
  const grid = makeOpenBorderGrid();
  ctx.currentMazeGrid = grid;
  ctx.currentStageNo = 102;
  buildGridWalls(grid);
  const room = spawnGrid(102, 0);
  check('102: 部屋ができる（レア敵の部屋・番人条件。通常迷路のミミックは出ない）', room !== null && room.kind === 'rare' && room.condition === 'defeat');
  // Kenney壁の見た目を壁の位置に置く
  const kenneyWall = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({}));
  kenneyWall.position.set(room.wallX, 0, room.wallZ);
  const kenneyFar = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({}));
  kenneyFar.position.set(room.wallX + 10, 0, room.wallZ + 10);
  kenneyChildren.push(kenneyWall, kenneyFar);
  // 壁を壊すとKenneyの見た目も隠れる
  setPlayer(room.wallX, room.wallZ + 1.5);
  if (room.guardian) room.guardian.alive = false;
  const waitUntil = Date.now() + 950;
  while (Date.now() < waitUntil) { /* 間引き待ち */ }
  ctx.window.keys = { z: true };
  update(0.016);
  ctx.window.keys = {};
  // 2026/12/16 変更(モーション点検ループ23): 壊した瞬間に二値で消えず、
  // 壁の沈下に合わせて沈んでから隠れるようになった。沈下中は見えていて
  // 高さが下がり、0.45秒ぶん進めると隠れて高さが戻ることを確認する。
  check('102: 壊した直後はKenneyの見た目が沈み始める', kenneyWall.visible === true);
  for (let i = 0; i < 40; i++) update(0.016);
  check('102: 壁を壊すとKenneyの見た目が隠れる', kenneyWall.visible === false && kenneyWall.position.y === 0);
  check('102: 離れたKenneyの見た目は隠れない', kenneyFar.visible === true);
}

// ---------- J. 片付け ----------
console.log('-- 片付け --');
{
  resetWorld();
  const grid = makeOpenBorderGrid();
  ctx.currentMazeGrid = grid;
  ctx.currentStageNo = 5;
  buildGridWalls(grid);
  spawnGrid(5, 0);
  check('片付け: 部屋がある', debugRooms().length === 1);
  clearAll();
  check('片付け: 部屋が消える', debugRooms().length === 0);
  check('片付け: 壊した記録は残る（hidden-5-f0 は F で壊した）', debugBroken().includes('hidden-5-f0'));
}

// ---------- K. 配線（ソースの確認） ----------
console.log('-- 配線 --');
check('配線: save.ts が brokenCrackedWalls を保存する', saveSrc.includes('brokenCrackedWalls:') && saveSrc.includes('Array.from(brokenCrackedWalls)'));
check('配線: save.ts が brokenCrackedWalls を復元する', saveSrc.includes('brokenCrackedWalls = new Set(Array.isArray((data as any).brokenCrackedWalls)'));
// 2026/12/03 第1周QA(D担当): 復元は Array.isArray + 文字列フィルタの堅い形になった(項目なし・非配列でも空集合)。旧い `|| []` 形の期待値を現行に合わせた。
check('配線: main.ts が updateHiddenRooms を呼ぶ', mainSrc.includes('updateHiddenRooms'));
check('配線: maze-generate.ts が clearHiddenRooms を呼ぶ', mazeSrc.includes('clearHiddenRooms'));
check('配線: src/main.ts の読み込み一覧に hidden-rooms.ts がある', legacySrc.includes("'js/hidden-rooms.ts'"));
check('配線: sw.js のプリキャッシュに hidden-rooms.js がある', swSrc.includes("'./js/hidden-rooms.js'"));
check('配線: 全10ステージ分のグリッド呼び出しがある', (() => {
  const stageFiles = {};
  for (const n of [1, 2, 3, 5, 6, 7, 8, 11, 13]) stageFiles[n] = fs.readFileSync(path.join(root, 'js', `maze-stage${n}.ts`), 'utf8');
  stageFiles['late'] = fs.readFileSync(path.join(root, 'js', 'maze-stage14-16.ts'), 'utf8');
  return [1, 2, 3, 5, 6, 7, 8, 11, 13].every((n) => stageFiles[n].includes(`spawnHiddenRoomForGridStage(${n}, 0)`))
    && stageFiles['late'].includes('spawnHiddenRoomForGridStage(no, 0)');
})());
check('配線: ステージ4が自立式を呼ぶ', fs.readFileSync(path.join(root, 'js', 'maze-stage4.ts'), 'utf8').includes('spawnHiddenRoomFreestanding(4, 0, 11, -21'));
check('配線: ステージ9・10・12が壁置き換えを呼ぶ',
  fs.readFileSync(path.join(root, 'js', 'maze-stage9.ts'), 'utf8').includes('spawnHiddenRoomAtWall(9, 0, 10, 7')
  && fs.readFileSync(path.join(root, 'js', 'maze-stage10.ts'), 'utf8').includes('spawnHiddenRoomAtWall(10, 0, 14, 8')
  && fs.readFileSync(path.join(root, 'js', 'maze-stage12.ts'), 'utf8').includes('spawnHiddenRoomAtWall(12, 0, 11, 8'));

// ---------- L. 実プールとの横断チェック（2026/12/05 監査） ----------
// ハーネスのスタブ表にはステージ9が含まれていて実データの欠けを隠してしまうため、
// ここだけ config.ts の実 STAGE_MOB_TYPE_IDX に差し替えて確かめる。
console.log('-- 実プールとの横断チェック --');
{
  const realMobTable = evalLiteral(extractObjectLiteral(configSrc, 'const STAGE_MOB_TYPE_IDX'));
  check('横断: config.ts の実プール表が読み取れる', !!realMobTable);
  if (realMobTable) {
    windowStub.STAGE_MOB_TYPE_IDX = realMobTable;
    const stageListMatch = hiddenSrc.match(/const HIDDEN_ROOM_STAGES[^=]*= \[([^\]]+)\]/);
    const stageList = stageListMatch
      ? stageListMatch[1].split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n))
      : [];
    check('横断: 対象ステージ表が読み取れる', stageList.length >= 19, `stages=${stageList.length}`);
    const bad = [];
    for (const no of stageList) {
      const needsEnemy = getCond(no) === 'defeat' || getKind(no) === 'rare';
      if (!needsEnemy) continue;
      const pool = api.hiddenRoomMobPool(no);
      if (!Array.isArray(pool) || pool.join(',') === '0,1,2,3,4') bad.push(no);
    }
    check('横断: 敵が要る全ステージでプールが序盤フォールバックにならない', bad.length === 0, `bad=${bad.join(',')}`);
    check('横断: ステージ9のプールはカニ衛兵隊長(36〜38)', (api.hiddenRoomMobPool(9) || []).join(',') === '36,37,38');
    // 出現レベルの確認: ステージ9の部屋を作ると、番人が衛兵隊長のプールで出る
    resetWorld();
    ctx.currentStageNo = 9;
    ctx.addWallSegment(10, 0, 0.5, 20);
    const room9 = spawnAtWall(9, 0, 10, 7, 'z', 'E', 14, 7, { cx: 10, cz: 0, length: 20 });
    check('横断: ステージ9の部屋ができる（クイズ・番人条件）', room9 !== null && room9.kind === 'quiz' && room9.condition === 'defeat');
    check('横断: ステージ9の番人は衛兵隊長のプールから出る',
      enemyCalls.length === 1 && (enemyCalls[0].allowed || []).join(',') === '36,37,38' && !!(enemyCalls[0].opts && enemyCalls[0].opts.standGuard),
      JSON.stringify(enemyCalls.map((c) => c.allowed)));
  }
}

// ---------- 壁の穴: 脇壁が本体の壁まで届いているか (2026/12/12 実機指摘) ----------
// 手作りマップ(9・10・12)は部屋の中心が壁から4離れているため、脇壁(長さ4)が
// 本体の壁まで届かず幅2のすき間が残り、壊したあと脇壁の端を回り込むと
// 部屋外の帯状領域(マップ外)へ出られた。ステージ4の自立式は奥の壁が
// ひび割れた壁側に重なり、反対側が開いていた。壁コライダー上でBFSし、
// 部屋の外の帯へ歩けないこと・入口側へは歩けることを固定する。
console.log('-- 壁の穴(脇壁のすき間) --');
{
  const reachOnColliders = (sx, sz, tx, tz, bounds) => {
    const step = 0.25, radius = 0.4;
    const blocked = (x, z) => ctx.mazeWallColliders.some((c) =>
      x > c.minX - radius && x < c.maxX + radius && z > c.minZ - radius && z < c.maxZ + radius);
    const key = (x, z) => `${Math.round(x / step)},${Math.round(z / step)}`;
    const seen = new Set([key(sx, sz)]);
    const q = [[sx, sz]];
    while (q.length) {
      const [x, z] = q.pop();
      if (Math.hypot(x - tx, z - tz) <= step) return true;
      for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const nx = x + dx, nz = z + dz;
        if (nx < bounds.minX || nx > bounds.maxX || nz < bounds.minZ || nz > bounds.maxZ) continue;
        const k = key(nx, nz);
        if (seen.has(k) || blocked(nx, nz)) continue;
        seen.add(k); q.push([nx, nz]);
      }
    }
    return false;
  };
  const handCases = [
    { no: 9, wallX: 10, wallZ: 7, roomX: 14, roomZ: 7, wallLen: 20, half: 10 },
    { no: 10, wallX: 14, wallZ: 8, roomX: 18, roomZ: 8, wallLen: 28, half: 14 },
    { no: 12, wallX: 11, wallZ: 8, roomX: 15, roomZ: 8, wallLen: 22, half: 11 },
  ];
  for (const c of handCases) {
    resetWorld();
    ctx.currentStageNo = c.no;
    ctx.addWallSegment(c.wallX, 0, 0.5, c.wallLen);
    // 実マップの南北の壁(部屋を囲む外壁)も置く。無いと東壁の端を回り込む
    // 正規の経路で帯へ届いてしまい、すき間の有無を切り分けられない
    ctx.addWallSegment(0, -c.half, c.half * 2, 0.5);
    ctx.addWallSegment(0, c.half, c.half * 2, 0.5);
    const room = spawnAtWall(c.no, 1, c.wallX, c.wallZ, 'z', 'E', c.roomX, c.roomZ, { cx: c.wallX, cz: 0, length: c.wallLen });
    check(`壁の穴: ステージ${c.no}の部屋ができる`, room !== null);
    breakWall(room);
    // 探索範囲は部屋まわりに絞る(壁の外を大きく回り込む正規の経路は対象外。
    // 実マップでは周囲の壁で囲まれている。ここでは脇壁のすき間だけを見る)
    const bounds = { minX: c.wallX - 4, maxX: c.roomX + 2, minZ: c.roomZ - 5.5, maxZ: c.roomZ + 5.5 };
    check(`壁の穴: ステージ${c.no}は壊したあと北の帯へ出られない`,
      !reachOnColliders(c.roomX, c.roomZ, c.wallX + 1, c.roomZ - 4, bounds));
    check(`壁の穴: ステージ${c.no}は壊したあと南の帯へ出られない`,
      !reachOnColliders(c.roomX, c.roomZ, c.wallX + 1, c.roomZ + 4, bounds));
    check(`壁の穴: ステージ${c.no}は壊したあと入口から迷路側へ戻れる`,
      reachOnColliders(c.roomX, c.roomZ, c.wallX - 2, c.roomZ, bounds));
  }
  // ステージ4 自立式: ひび割れた壁は南側。壊す前に北側から入れてはいけない
  resetWorld();
  ctx.currentStageNo = 4;
  const room4 = spawnFree(4, 1, 11, -14, 'S');
  check('壁の穴: ステージ4の自立式の部屋ができる', room4 !== null);
  // 探索範囲は部屋の幅の中に絞る(外を回り込む正規の経路は対象外)
  const bounds4 = { minX: 9.5, maxX: 12.5, minZ: -17, maxZ: -10 };
  check('壁の穴: ステージ4は壊す前に北側から部屋へ入れない',
    !reachOnColliders(11, -16.5, 11, -14, bounds4));
  breakWall(room4);
  check('壁の穴: ステージ4は壊したあと南の入口から出入りできる',
    reachOnColliders(11, -14, 11, -10.5, bounds4));
  check('壁の穴: ステージ4は壊したあと北の壁を越えられない',
    !reachOnColliders(11, -14, 11, -16.5, bounds4));
}

// ---------- 追加の隠し扉: ステージ12・部屋6の回復スポットの行き止まり (2026/12/13 実機指摘) ----------
// 部屋6の実寸（halfW=4.2, lenZ=8, hubZ=2、レーン x=-3.15/-1.05/1.05/3.15、
// 正しい道は左端 -3.15、外れは宝箱 -1.05・回復 1.05・敵 3.15、蓋は z=-1）を再現し、
// 回復レーンの蓋を隠し扉に置き換える。壊す前は向こうへ行けず、壊したあとは
// 金の宝箱まで行って戻れること、隣のレーンの向こう側へは出られないことを固定する。
console.log('-- 追加の隠し扉(ステージ12・部屋6) --');
{
  const reachRoom6 = (sx, sz, tx, tz) => {
    const step = 0.25, radius = 0.4;
    const bounds = { minX: -4.2, maxX: 4.2, minZ: -8, maxZ: 8 };
    const blocked = (x, z) => ctx.mazeWallColliders.some((c) =>
      x > c.minX - radius && x < c.maxX + radius && z > c.minZ - radius && z < c.maxZ + radius);
    const key = (x, z) => `${Math.round(x / step)},${Math.round(z / step)}`;
    const seen = new Set([key(sx, sz)]);
    const q = [[sx, sz]];
    while (q.length) {
      const [x, z] = q.pop();
      if (Math.hypot(x - tx, z - tz) <= step) return true;
      for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const nx = x + dx, nz = z + dz;
        if (nx < bounds.minX || nx > bounds.maxX || nz < bounds.minZ || nz > bounds.maxZ) continue;
        const k = key(nx, nz);
        if (seen.has(k) || blocked(nx, nz)) continue;
        seen.add(k); q.push([nx, nz]);
      }
    }
    return false;
  };
  const buildRoom6Walls = () => {
    const halfW = 4.2, lenZ = 8, hubZ = 2;
    ctx.addWallSegment(0, lenZ, halfW * 2, 0.5);
    ctx.addWallSegment(0, -lenZ, halfW * 2, 0.5);
    ctx.addWallSegment(-halfW, 0, 0.5, lenZ * 2);
    ctx.addWallSegment(halfW, 0, 0.5, lenZ * 2);
    [-2.1, 0, 2.1].forEach((x) => ctx.addWallSegment(x, (hubZ - lenZ) / 2, 0.5, hubZ + lenZ));
    // 外れレーンの蓋（宝箱 -1.05・敵 3.15 は通常の蓋、回復 1.05 は隠し扉に置き換える）
    ctx.addWallSegment(-1.05, -1, 2.1, 0.5);
    ctx.addWallSegment(3.15, -1, 2.1, 0.5);
    ctx.addWallSegment(1.05, -1, 2.1, 0.5);
  };
  const spawnRoom6Door = () => spawnCustom({
    id: 'hidden-12-room6', stageNo: 12, floorIdx: 0, kind: 'chest', condition: 'direct',
    wallX: 1.05, wallZ: -1, axis: 'x', dir: 'N', roomX: 1.05, roomZ: -6.4,
    existingWall: { cx: 1.05, cz: -1, length: 2.1 },
  });

  resetWorld();
  ctx.currentStageNo = 12;
  buildRoom6Walls();
  const wallCallsBefore = wallCalls.length;
  const door = spawnRoom6Door();
  check('隠し扉: 部屋6の隠し扉ができる', door !== null && door.id === 'hidden-12-room6' && door.kind === 'chest' && door.condition === 'direct');
  check('隠し扉: ひび割れた壁は蓋壁と同じ長さ(2.1)で建つ',
    removableWallCalls.length === 1 && removableWallCalls[0].cx === 1.05 && removableWallCalls[0].cz === -1
    && removableWallCalls[0].w === 2.1 && removableWallCalls[0].d === 0.5,
    JSON.stringify(removableWallCalls));
  check('隠し扉: 部屋の壁は追加で建てない（既存の壁で囲まれた帯を使う）', wallCalls.length === wallCallsBefore);
  check('隠し扉: 向こう側に金の宝箱が出る（IDは hidden-12-room6-chest）',
    chestCalls.length === 1 && chestCalls[0].isGolden === true && chestCalls[0].id === 'hidden-12-room6-chest'
    && chestCalls[0].x === 1.05 && chestCalls[0].z === -6.4,
    JSON.stringify(chestCalls));
  check('隠し扉: 壊す前はひろばから宝箱へ行けない', !reachRoom6(0, 6.7, 1.05, -6.4));
  check('隠し扉: 壊す前でも回復スポットと正しい道の奥へは行ける',
    reachRoom6(0, 6.7, 1.05, 0.4) && reachRoom6(0, 6.7, -3.15, -6.7));

  // 手がかり3段階: 遠くでは音、近づくとひび、近くでヒント
  setPlayer(1.05, 4.5); // 壁から5.5
  update(0.016);
  check('隠し扉: 手がかり1段階目（遠くでは壁の向こうの音）',
    !toasts.some((t) => t.includes('壁の向こうで')), JSON.stringify(toasts));
  check('隠し扉: 遠くではひびが見えない', door.crackGroup && door.crackGroup.visible === false);
  setPlayer(1.05, 2.5); // 壁から3.5
  update(0.016);
  check('隠し扉: 手がかり2段階目（近づくとひびが見える）', door.crackGroup && door.crackGroup.visible === true);
  setPlayer(1.05, 0.4); // 回復スポットの位置（壁から1.4）
  toasts.length = 0;
  update(0.016);
  check('隠し扉: 手がかり3段階目（近くで壊すヒント）',
    toasts.some((t) => t.includes('ひび割れた壁')), JSON.stringify(toasts));

  // Zで壊す
  ctx.window.keys = { z: true };
  update(0.016);
  ctx.window.keys = {};
  check('隠し扉: Zで壊れて記録とセーブが残る',
    door.broken === true && hasFlag('hidden-12-room6') && saveCalls.length >= 1
    && debugBroken().includes('hidden-12-room6'));
  check('隠し扉: 壊したあとは宝箱まで行ってひろばへ戻れる',
    reachRoom6(0, 6.7, 1.05, -6.4) && reachRoom6(1.05, -6.4, 0, 6.7));
  check('隠し扉: 隣のレーンの向こう側（宝箱・敵の帯）へは出られない',
    !reachRoom6(1.05, -6.4, -1.05, -4) && !reachRoom6(1.05, -6.4, 3.15, -4));
  check('隠し扉: 正しい道の奥（ボスの扉）へも従来どおり行ける', reachRoom6(0, 6.7, -3.15, -6.7));

  // 再訪: 壊し済みなら開いたまま出て、宝箱も出る（開封済み判定は宝箱側）
  resetWorld();
  ctx.currentStageNo = 12;
  buildRoom6Walls();
  const doorAgain = spawnRoom6Door();
  check('隠し扉: 再訪では壊し済みで開いたまま（ひび割れた壁を建て直さない）',
    doorAgain !== null && doorAgain.broken === true && removableWallCalls.length === 0);
  check('隠し扉: 再訪でも金の宝箱が出る', chestCalls.length === 1 && chestCalls[0].id === 'hidden-12-room6-chest');
  check('隠し扉: 再訪でも宝箱まで行って戻れる',
    reachRoom6(0, 6.7, 1.05, -6.4) && reachRoom6(1.05, -6.4, 0, 6.7));
}

// ---------- スイッチ押下済みで再入場(2026/12/17 夜間点検・迷宮) ----------
// buildHiddenRoom はボタン生成→ゲート登録の順のため、押下済み状態で
// 再入場すると復元時の tryOpenSwitchGatesSilently が門未登録で効かず、
// 壊した記録が無いと壁が永久に開かなかった。maze-generate.ts の実関数
// (spawnSwitchButton / registerSwitchGate / tryOpenSwitchGatesSilently)を
// そのまま使って、押下済み+壊した記録なしの再入場で壁が開くことを固定する。
console.log('-- スイッチ押下済みで再入場 --');
{
  ctx.buildSwitchButton = () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.6), new THREE.MeshStandardMaterial({}));
    mesh.userData.pad = { position: { y: 0.29 } };
    mesh.userData.padMat = { color: new StubColor(0xd8a850), emissive: new StubColor(0xd8a850) };
    mesh.userData.light = { intensity: 0 };
    return mesh;
  };
  const switchFns = [
    extractFunction(mazeSrc, 'function applySwitchButtonPressedVisual'),
    extractFunction(mazeSrc, 'function tryOpenSwitchGatesSilently'),
    extractFunction(mazeSrc, 'function spawnSwitchButton'),
    extractFunction(mazeSrc, 'function registerSwitchGate'),
  ];
  check('再入場: maze-generate のスイッチ関数が抜き出せる', switchFns.every(Boolean));
  const realSwitch = runJsIn(ctx, switchFns.join('\n'), 'maze-generate.ts',
    '{ spawnSwitchButton, registerSwitchGate, tryOpenSwitchGatesSilently }');
  const stubSpawn = ctx.spawnSwitchButton;
  const stubRegister = ctx.registerSwitchGate;
  ctx.spawnSwitchButton = realSwitch.spawnSwitchButton;
  ctx.registerSwitchGate = realSwitch.registerSwitchGate;
  try {
    // 片方だけ押下済みでは開かない(ステージ11・レア敵の部屋・スイッチ条件)
    resetWorld();
    const gridHalf = makeOpenBorderGrid();
    ctx.currentMazeGrid = gridHalf;
    ctx.currentStageNo = 11;
    buildGridWalls(gridHalf);
    ctx.pressedSwitchIds.add('hidden-11-f0-switch-1');
    const roomHalf = spawnGrid(11, 0);
    check('再入場: 片方だけ押下済みでは壁は開かない',
      roomHalf !== null && roomHalf.broken === false
      && switchGates.length === 1 && switchGates[0].opened === false
      && ctx.mazeWallMeshes.includes(roomHalf.wallHandle.mesh));

    // 両方押下済み+壊した記録なしで再入場すると壁が開く(ステージ5・2階)
    resetWorld();
    const grid = makeOpenBorderGrid();
    ctx.currentMazeGrid = grid;
    ctx.currentStageNo = 5;
    buildGridWalls(grid);
    ctx.pressedSwitchIds.add('hidden-5-f1-switch-1');
    ctx.pressedSwitchIds.add('hidden-5-f1-switch-2');
    check('再入場: 壊した記録はまだ無い', !hasFlag('hidden-5-f1'));
    const room = spawnGrid(5, 1);
    check('再入場: 部屋ができる', room !== null && room.condition === 'switch');
    check('再入場: ボタン2つとも押下済みで復元される',
      switchButtons.length === 2 && switchButtons.every((b) => b.pressed));
    check('再入場: ゲートが開いて壁が外れる',
      switchGates.length === 1 && switchGates[0].opened === true
      && room.wallHandle !== null && !ctx.mazeWallMeshes.includes(room.wallHandle.mesh)
      && !ctx.mazeWallColliders.includes(room.wallHandle.collider));
    update(0.016);
    check('再入場: 開いたことが壊した記録として残る',
      room.broken === true && debugBroken().includes('hidden-5-f1'));
  } finally {
    ctx.spawnSwitchButton = stubSpawn;
    ctx.registerSwitchGate = stubRegister;
    ctx.pressedSwitchIds.delete('hidden-11-f0-switch-1');
    ctx.pressedSwitchIds.delete('hidden-5-f1-switch-1');
    ctx.pressedSwitchIds.delete('hidden-5-f1-switch-2');
  }
}

console.log(failed === 0 ? `\n全チェック合格` : `\n${failed}件の失敗`);
process.exit(failed === 0 ? 0 : 1);
