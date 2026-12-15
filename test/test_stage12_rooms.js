/**
 * test/test_stage12_rooms.js — ステージ12の部屋4〜6 (2026/12/03 zip dp 追加)
 * 1) 部屋4: 松明6本のパズル(STAGE12_TORCH_ORDER_ROOM4)。部屋1と同じ仕組み。
 *    順番は入口の石板に彫ってあり、読み返せる。
 * 2) 部屋5: 崩れる床・幅広(STAGE12_PITFALL_TRAPS_ROOM5、罠10個)。部屋2と同じ仕組み。
 * 3) 部屋6: 4つの分かれ道(config.tsの設計メモどおり)。正しい道はseedのハッシュで決まる。
 *    外れの3本には宝箱・回復スポット・敵が1つずつ。
 * 4) 流れ: 部屋3→部屋4→部屋5→部屋6→ボスの間。
 * 5) 解いた部屋の記録 stage12SolvedRooms をセーブ・復元する。
 * 実行方法: node test/test_stage12_rooms.js
 * maze-stage12.ts / config.ts は関数を抜き出して vm で動かす(既存のテストと同じ形)。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const stage12Src = fs.readFileSync(path.join(root, 'js', 'maze-stage12.ts'), 'utf8').replace(/\r\n/g, '\n');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8');
const saveSrc = fs.readFileSync(path.join(root, 'js', 'save.ts'), 'utf8');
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
const orderMatch = configSrc.match(/const STAGE12_TORCH_ORDER_ROOM4[^=]*=\s*(\[[^\]]*\])/);
const room4Order = orderMatch ? JSON.parse(orderMatch[1].replace(/'/g, '"')) : null;
check('部屋4の松明の順番は6本(N・SW・E・W・S・NE)', Array.isArray(room4Order)
  && room4Order.length === 6
  && JSON.stringify(room4Order) === JSON.stringify(['N', 'SW', 'E', 'W', 'S', 'NE']));
check('部屋4の順番に重複が無い(6方向すべて違う)', Array.isArray(room4Order) && new Set(room4Order).size === 6);

const room5Block = configSrc.slice(configSrc.indexOf('const STAGE12_PITFALL_TRAPS_ROOM5'));
const room5Traps = [...room5Block.matchAll(/\{\s*x:\s*(-?[\d.]+),\s*z:\s*(-?[\d.]+),\s*r:\s*([\d.]+)\s*\}/g)]
  .map(m => ({ x: Number(m[1]), z: Number(m[2]), r: Number(m[3]) }));
check('部屋5の罠は10個', room5Traps.length === 10, `実際は ${room5Traps.length} 個`);
check('部屋5の罠はすべて回廊の中にある(|x|<=3.5, |z|<=12)',
  room5Traps.length === 10 && room5Traps.every(t => Math.abs(t.x) <= 3.5 && Math.abs(t.z) <= 12));
check('部屋5の罠の半径はすべて0.85', room5Traps.length === 10 && room5Traps.every(t => t.r === 0.85));
check('部屋5の回廊は幅広・長い(halfW 3.5・lenZ 12)',
  /const halfW = 3\.5, lenZ = 12;/.test(stage12Src));

// ---------- 松明パズルの順番判定（純粋関数） ----------
console.log('--- 部屋4: 松明パズルの判定 ---');
const orderFnSrc = extractFunction(stage12Src, 'function stage12CheckTorchOrder');
check('順番判定の純粋関数がある', !!orderFnSrc);
const ctx = vm.createContext({ console });
const checkOrder = runJsIn(ctx, orderFnSrc, 'maze-stage12.ts', 'stage12CheckTorchOrder');
if (checkOrder && room4Order) {
  let next = 0; let result = '';
  for (const dir of room4Order) { const r = checkOrder(room4Order, next, dir); next = r.next; result = r.result; }
  check('正しい順番で全部灯すと solved になる', result === 'solved' && next === 6, `result=${result} next=${next}`);
  const firstWrong = checkOrder(room4Order, 0, 'E');
  check('最初から間違えると wrong・最初からやり直し', firstWrong.result === 'wrong' && firstWrong.next === 0);
  const mid = checkOrder(room4Order, 0, 'N');
  check('1本目が正しいと ok・次へ進む', mid.result === 'ok' && mid.next === 1);
  const midWrong = checkOrder(room4Order, 1, 'E');
  check('2本目を間違えると wrong・最初からやり直し', midWrong.result === 'wrong' && midWrong.next === 0);
  const fifth = checkOrder(room4Order, 4, 'S');
  check('5本目が正しいと ok・次は6本目', fifth.result === 'ok' && fifth.next === 5);
  const notInOrder = checkOrder(room4Order, 0, 'NW');
  check('順番に無い方角は wrong', notInOrder.result === 'wrong' && notInOrder.next === 0);
} else {
  check('順番判定の実行(定数・関数の読み込み)', false, 'order または関数が読めなかった');
}

// ---------- 落とし穴の当たり判定（純粋関数） ----------
console.log('--- 部屋5: 落とし穴の判定 ---');
const trapFnSrc = extractFunction(stage12Src, 'function stage12FindPitfallTrap');
check('罠の当たり判定の純粋関数がある', !!trapFnSrc);
const findTrap = runJsIn(ctx, trapFnSrc, 'maze-stage12.ts', 'stage12FindPitfallTrap');
if (findTrap && room5Traps.length === 10) {
  const t0 = room5Traps[0];
  check('罠の真上は踏んだことになる', findTrap(room5Traps, t0.x, t0.z) === t0);
  check('罠から離れた場所は踏んでいない', findTrap(room5Traps, 0, 11) === null);
  check('罠の半径ぎりぎり外側は踏んでいない',
    findTrap(room5Traps, t0.x + t0.r + 0.01, t0.z) === null);
  check('罠の半径ぎりぎり内側は踏んだことになる',
    findTrap(room5Traps, t0.x + t0.r - 0.01, t0.z) === t0);
  // 部屋2の罠でも同じ関数が使えること(共通化の確認)
  const room2Block = configSrc.slice(configSrc.indexOf('const STAGE12_PITFALL_TRAPS:'), configSrc.indexOf('const STAGE12_PITFALL_TRAPS_ROOM5'));
  const room2Traps = [...room2Block.matchAll(/\{\s*x:\s*(-?[\d.]+),\s*z:\s*(-?[\d.]+),\s*r:\s*([\d.]+)\s*\}/g)]
    .map(m => ({ x: Number(m[1]), z: Number(m[2]), r: Number(m[3]) }));
  check('部屋2の罠(8個)でも同じ判定が使える', room2Traps.length === 8 && findTrap(room2Traps, room2Traps[0].x, room2Traps[0].z) === room2Traps[0]);
} else {
  check('罠判定の実行(定数・関数の読み込み)', false, 'traps または関数が読めなかった');
}

// ---------- 部屋6: 正しい道の決め方（純粋関数） ----------
console.log('--- 部屋6: 4つの分かれ道 ---');
const laneFnSrc = extractFunction(stage12Src, 'function stage12Room6CorrectLaneFor');
check('正しい道を決める純粋関数がある', !!laneFnSrc);
const laneFor = runJsIn(ctx, laneFnSrc, 'maze-stage12.ts', 'stage12Room6CorrectLaneFor');
if (laneFor) {
  const lane = laneFor(1200550);
  check('部屋6の正しい道は 0〜3 のレーン番号', Number.isInteger(lane) && lane >= 0 && lane <= 3, `lane=${lane}`);
  check('同じseedならいつも同じ道(決定的)', laneFor(1200550) === lane && laneFor(1200550) === lane);
  check('seedが違っても 0〜3 の範囲に収まる', [0, 1, 2, 3, 999, 1200400].every(s => { const l = laneFor(s); return Number.isInteger(l) && l >= 0 && l <= 3; }));
} else {
  check('正しい道の実行(関数の読み込み)', false, '関数が読めなかった');
}
const lanesMatch = stage12Src.match(/const STAGE12_ROOM6_LANES = \[([^\]]*)\]/);
const lanes = lanesMatch ? lanesMatch[1].split(',').map(s => Number(s.trim())) : [];
check('部屋6のレーンは4本', lanes.length === 4 && lanes.every(n => Number.isFinite(n)), `lanes=${JSON.stringify(lanes)}`);
check('部屋6のレーンは左右対称(中央2本・外側2本)', lanes.length === 4 && lanes[0] === -lanes[3] && lanes[1] === -lanes[2]);

// ---------- 部屋のつながり ----------
console.log('--- 部屋のつながり ---');
check('部屋1〜6のセットアップ関数がある',
  ['setupStage12Room1', 'setupStage12Room2', 'setupStage12Room3', 'setupStage12Room4', 'setupStage12Room5', 'setupStage12Room6']
    .every(fn => stage12Src.includes(`function ${fn}()`)));
check('部屋3の扉は部屋4へつながる(直接ボスの間へは行かない)',
  /nextAction: \(\) => setupStage12Room4\(\),/.test(stage12Src)
  && !/setupStage12Room3[\s\S]{0,3000}nextAction: \(\) => setupStage12BossArena\(\),/.test(stage12Src));
check('部屋4の扉は部屋5へつながる', /nextAction: \(\) => setupStage12Room5\(\),/.test(stage12Src));
check('部屋5の扉は部屋6へつながる', /nextAction: \(\) => setupStage12Room6\(\),/.test(stage12Src));
check('部屋6の扉だけがボスの間へつながる',
  /nextAction: \(\) => setupStage12BossArena\(\),/.test(stage12Src)
  && (stage12Src.match(/nextAction: \(\) => setupStage12BossArena\(\),/g) || []).length === 1);
check('部屋4は STAGE12_TORCH_ORDER_ROOM4 を使う', stage12Src.includes('stage12CheckTorchOrder(STAGE12_TORCH_ORDER_ROOM4'));
check('部屋5は STAGE12_PITFALL_TRAPS_ROOM5 を使う', stage12Src.includes('stage12FindPitfallTrap(STAGE12_PITFALL_TRAPS_ROOM5'));
check('部屋6は正しい道をハッシュで決める', stage12Src.includes('stage12Room6CorrectLaneFor(STAGE12_ROOM6_SEED)'));
check('部屋6の外れ道には宝箱・回復スポット・敵が1つずつある',
  stage12Src.includes("spawnChest(l.x, deadEndZ + 1.4, false, 'stage12-room6-chest')")
  && stage12Src.includes('spawnHealSpot(l.x, deadEndZ + 1.4)')
  && stage12Src.includes('spawnEnemy(l.x, deadEndZ + 1.4, STAGE_MOB_TYPE_IDX[12])'));
check('部屋6の外れ道は蓋でふさいである', stage12Src.includes('addWallSegment(l.x, deadEndZ, 2.1, WALL_THICKNESS)'));
check('部屋6の回復スポットの行き止まりは隠し扉になっている',
  stage12Src.includes('spawnHiddenRoomCustom({')
  && stage12Src.includes("id: 'hidden-12-room6'")
  && stage12Src.includes("kind: 'chest'")
  && stage12Src.includes("condition: 'direct'"));
check('部屋6の隠し扉は回復レーンの蓋壁を置き換える（宝箱・敵レーンの蓋は通常の壁）',
  stage12Src.includes("const healLane = wrongLanes[wrongRewards.indexOf('heal')];")
  && stage12Src.includes('if (healLane && l.x === healLane.x) return;'));
check('部屋6の正しい道には人魂が連なっている', stage12Src.includes('spawnStage12Wisp(correctX, 0.5 - i * 2.5)'));
check('部屋5の出口の近くに宝箱がある', stage12Src.includes("spawnChest(2.8, -10.5, false, 'stage12-room5-chest')"));

// ---------- 毎フレーム処理の配線 ----------
console.log('--- 毎フレーム処理の配線 ---');
check('部屋4の松明パズル関数が定義されている', stage12Src.includes('function updateStage12Room4TorchPuzzle()'));
check('部屋5の落とし穴関数が定義されている', stage12Src.includes('function updateStage12Room5Pitfall(dt = 0.016)'));
check('main.ts が部屋4の松明パズルを毎フレーム呼んでいる',
  /if \(typeof updateStage12Room4TorchPuzzle === 'function'\) updateStage12Room4TorchPuzzle\(\);/.test(mainSrc));
check('main.ts が部屋5の落とし穴を毎フレーム呼んでいる',
  /if \(typeof updateStage12Room5Pitfall === 'function'\) updateStage12Room5Pitfall\(dt\);/.test(mainSrc));
check('部屋4の更新は room4 のときだけ動く', /function updateStage12Room4TorchPuzzle\(\) \{[\s\S]{0,200}stage12ActiveRoom !== 'room4'/.test(stage12Src));
check('部屋5の更新は room5 のときだけ動く', /function updateStage12Room5Pitfall\(dt = 0\.016\) \{[\s\S]{0,200}stage12ActiveRoom !== 'room5'/.test(stage12Src));
check('部屋4の間違いは部屋1と同じ罰則(全消灯＋ばけもの2体)',
  stage12Src.includes('stage12LightTorchRoom4') && /function stage12LightTorchRoom4[\s\S]{0,2500}spawnEnemy\(-2, 0, \[0, 6\]\)/.test(stage12Src)
  && /function stage12LightTorchRoom4[\s\S]{0,2500}spawnEnemy\(2, 0, \[0, 6\]\)/.test(stage12Src));

// ---------- 石板（順番の読み返し） ----------
console.log('--- 部屋4: 石板 ---');
check('部屋4の入口に石板がある', stage12Src.includes("buildSignboard('古い文字'"));
const insMatch = stage12Src.match(/const STAGE12_ROOM4_INSCRIPTION_POS = \{ x: ([\d.]+), z: ([\d.]+) \}/);
const sPosMatch = stage12Src.match(/S:  \{ x: ([-\d.]+),    z: ([\d.]+) \},/);
if (insMatch && sPosMatch) {
  const dx = Number(insMatch[1]) - Number(sPosMatch[1]);
  const dz = Number(insMatch[2]) - Number(sPosMatch[2]);
  const d = Math.hypot(dx, dz);
  check('石板と南の松明は調べる範囲が重ならない(3.4以上離れている)', d >= 3.4, `距離=${d.toFixed(2)}`);
} else {
  check('石板と南の松明の距離(座標の読み込み)', false, '座標が読めなかった');
}
check('石板はZで順番を読み返せる', stage12Src.includes('showDialogue(STAGE12_ROOM4_ORDER_LINES)'));
check('石板の順番は初回の会話と同じ文面', stage12Src.includes('...STAGE12_ROOM4_ORDER_LINES,'));

// ---------- 解いた部屋のセーブ・復元 ----------
console.log('--- 解いた部屋のセーブ・復元 ---');
check('解いた部屋の記録 Set がある', stage12Src.includes('let stage12SolvedRooms: Set<string> = new Set();'));
check('解いた部屋を記録する関数がある', stage12Src.includes('function stage12MarkRoomSolved(room: string)'));
check('部屋1〜6すべてに解いた記録がある',
  ['room1', 'room2', 'room3', 'room4', 'room5', 'room6']
    .every(r => stage12Src.includes(`stage12MarkRoomSolved('${r}')`)));
check('セーブに解いた部屋を書き出す', saveSrc.includes('stage12SolvedRooms: (typeof stage12SolvedRooms'));
check('ロードで解いた部屋を復元する', saveSrc.includes('stage12SolvedRooms = new Set(Array.isArray((data as any).stage12SolvedRooms)'));
check('旧セーブ(項目なし)でも空で始まる', saveSrc.includes("Array.isArray((data as any).stage12SolvedRooms)") && saveSrc.includes('stage12SolvedRooms = new Set(Array.isArray((data as any).stage12SolvedRooms) ? (data as any).stage12SolvedRooms.filter((x: unknown) => typeof x === \'string\') : [])'));
// 2026/12/03 第1周QA(D担当): 復元は Array.isArray + 文字列フィルタの堅い形になった(項目なし・非配列でも空集合)。旧い `|| []` 形の期待値を現行に合わせた。

// ---------- その他 ----------
console.log('--- その他 ---');
check('部屋4〜6のseedが部屋1〜3・ボスと重ならない',
  ['1200450', '1200500', '1200550'].every(s => stage12Src.includes(s))
  && new Set(['1200100', '1200200', '1200300', '1200350', '1200400', '1200450', '1200500', '1200550']).size === 8);
check('部屋4〜6の初回会話が一度だけ流れる(showDialogueOnce)',
  ['stage12-room4-intro', 'stage12-room5-intro', 'stage12-room6-intro']
    .every(k => stage12Src.includes(`showDialogueOnce('${k}'`)));
check('テストが npm test のチェーンに入っている', packageJson.includes('node test/test_stage12_rooms.js'));
// 2026/12/14 最終点検: 部屋2だけ沼地リセットが無く、再セットアップで重複していた
{
  const room2 = stage12Src.slice(stage12Src.indexOf('function setupStage12Room2'), stage12Src.indexOf('function setupStage12Room3'));
  check('部屋2: 沼地ゾーンをリセットしてから置く', room2.includes('stage12BogZones = [];'));
}

console.log(`ステージ12の部屋4〜6テスト: ${failed === 0 ? '全チェック合格' : failed + '件失敗'}`);
process.exitCode = failed ? 1 : 0;
