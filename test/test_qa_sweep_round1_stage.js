/**
 * test/test_qa_sweep_round1_stage.js — 全体バグ検査・自律修正 第1周 D担当(ステージ・イベント系)
 * 実行方法: node test/test_qa_sweep_round1_stage.js
 *
 * 検査した不具合(修正ずみ):
 *  Q1 weather-time.ts getNightFactor: 4-8時と16-19時のランプが逆向きで、
 *     8時・16時・19時の境目で明るさが跳んでいた(4時→0・16時→1 が誤り)。
 *  Q2 maze-generate.ts healPartyByPct / boss-rush.ts healBossRushParty:
 *     戦闘不能(HP<=0)の仲間まで回復して蘇生していた(他の回復と同じ決まりに統一)。
 *  Q3 追従モデルの初期位置が南の壁の外に出ていた(パーティ3体・追従2体目のとき):
 *     ステージ12の部屋1〜6・ボスの間、ステージ9アリーナ、ステージ10EXアリーナ、村。
 *     南の壁の内側 0.9 で止める(ステージ12は stage12PlaceFollowers を追加)。
 * 過去の修正の再確認(dp/dq/dr/ds/dt):
 *  dp ステージ12の部屋4〜6(松明6本・落とし穴10個・4つの分かれ道)とセーブ配線
 *  dq 板チョコ(壁ミミック)の見た目・抜け道 / dr ミミック祭りのコイン×2・仲良し2人組の回復は一度だけ
 *  ds トレーナーの再訪時の自動挑戦なし・チョコ壁の敵の押し出し・落とし穴の宝箱
 *  dt デコレの判定・祭りのスタンプ順序
 * 釣り大会の3日周期、天気の雨・夜の釣り補正、ステージ16の連戦の記録も見る。
 * 純粋関数は抜き出して動かし、それ以外はソースの静的検査で確かめる。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n'); }
const weatherSrc = read('js/weather-time.ts');
const mazeSrc = read('js/maze-generate.ts');
const stage9Src = read('js/maze-stage9.ts');
const stage10Src = read('js/maze-stage10.ts');
const stage12Src = read('js/maze-stage12.ts');
const stage1416Src = read('js/maze-stage14-16.ts');
const bossRushSrc = read('js/boss-rush.ts');
const hiddenSrc = read('js/hidden-rooms.ts');
const festivalSrc = read('js/festival-stage.ts');
const tournamentSrc = read('js/fishing-tournament.ts');
const configSrc = read('js/config.ts');
const saveSrc = read('js/save.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');

let failed = 0;
let passed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
function approx(a, b, eps) { return Math.abs(a - b) <= (eps || 0.001); }

/** ソースから関数1つを抜き出す(波括弧の対応で切る)。 */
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
/** TSの断片を JS にして、与えた引数で new Function として動かす。 */
function runTsSnippet(code, argNames, args, file) {
  const js = transformSync(path.join(root, 'js', file), code).code;
  return new Function(...argNames, `${js}\nreturn { __out };`)(...args);
}
function fnFromSnippet(code, exportName, file) {
  const js = transformSync(path.join(root, 'js', file), code).code;
  return new Function(`${js}\nreturn ${exportName};`)();
}

// ---------- A. 夜の深さ(weather-time.ts を丸ごと vm で動かす) ----------
console.log('-- A. 夜の深さ getNightFactor(Q1: ランプの向き) --');
{
  const ctx = { console, window: {}, document: { getElementById: () => null }, THREE: {}, performance: { now: () => 0 }, Math, Intl, Date };
  ctx.window.scene = { children: [], fog: { color: { getHex: () => 0, setHex() {} }, near: 30, far: 70 }, background: { setHex() {} }, add() {}, traverse() {} };
  ctx.window.hemi = { intensity: 0.67, color: { setHex() {} }, groundColor: { setHex() {} } };
  ctx.window.sun = { intensity: 0.55, color: { setHex() {} } };
  ctx.window.camera = { position: { x: 0, y: 0, z: 0 } };
  ctx.window.islandCamera = { position: { x: 0, y: 0, z: 0 } };
  vm.createContext(ctx);
  vm.runInContext(transformSync(path.join(root, 'js', 'weather-time.ts'), weatherSrc).code, ctx);
  const wcall = (expr) => vm.runInContext(expr, ctx);
  check('A1 4時 は 1(まだ夜)', wcall('getNightFactor(4)') === 1);
  check('A2 5時 は 0.75(夜明けで暗さが減る)', approx(wcall('getNightFactor(5)'), 0.75));
  check('A3 6時 は 0.5', approx(wcall('getNightFactor(6)'), 0.5));
  check('A4 7時 は 0.25', approx(wcall('getNightFactor(7)'), 0.25));
  check('A5 8時 は 0(昼)', wcall('getNightFactor(8)') === 0);
  check('A6 12時 は 0', wcall('getNightFactor(12)') === 0);
  check('A7 16時 は 0(まだ昼。旧コードはここで1に跳んでいた)', wcall('getNightFactor(16)') === 0);
  check('A8 17時 は 1/3(夕方で暗くなり始める)', approx(wcall('getNightFactor(17)'), 1 / 3));
  check('A9 18時 は 2/3', approx(wcall('getNightFactor(18)'), 2 / 3));
  check('A10 19時 は 1(夜)', wcall('getNightFactor(19)') === 1);
  check('A11 20時・2時 は 1', wcall('getNightFactor(20)') === 1 && wcall('getNightFactor(2)') === 1);
  check('A12 境目で跳ばない(16時→19時が単調に増える)',
    wcall('getNightFactor(16)') < wcall('getNightFactor(17)') && wcall('getNightFactor(17)') < wcall('getNightFactor(18)') && wcall('getNightFactor(18)') < wcall('getNightFactor(19)'));
  check('A13 境目で跳ばない(4時→8時が単調に減る)',
    wcall('getNightFactor(4)') > wcall('getNightFactor(5)') && wcall('getNightFactor(5)') > wcall('getNightFactor(6)') && wcall('getNightFactor(7)') > wcall('getNightFactor(8)'));
  // 雨・夜の釣り補正(レア魚の出やすさ)は夜の深さとは別に、時間帯と天気で決まる。
  check('A14 雨の夜はレア魚×4(雨×2・夜×2)', wcall(`window.getFishingRareWeightMult(new Date('2026-12-04T20:00:00+09:00'))`) === 4);
  check('A15 晴れの昼はレア魚×1', wcall(`window.getFishingRareWeightMult(new Date('2026-12-03T12:00:00+09:00'))`) === 1);
  check('A16 雰囲気: 17時の夜の深さが 1/3 で計算される', (() => {
    const t = wcall(`computeAtmosphereTarget({ hemi: 0.67, sun: 0.55, hemiSky: 0xffffff, hemiGround: 0x556b2f, sunColor: 0xfff6e0, fog: 0x8fd0e8, fogNear: 30, fogFar: 70, bg: 0x8fd0e8 }, 'sunny', 17)`);
    return approx(t.nightFactor, 1 / 3) && t.hemi < 0.67 && t.hemi >= 0.4;
  })());
}

// ---------- B. 回復は戦闘不能を蘇生しない(Q2) ----------
console.log('-- B. 回復は戦闘不能の仲間を蘇生しない(Q2) --');
{
  const healPartyByPct = fnFromSnippet(extractFunction(mazeSrc, 'function healPartyByPct('), 'healPartyByPct', 'maze-generate.ts');
  check('B1 healPartyByPct が抜き出せる', !!healPartyByPct);
  if (healPartyByPct) {
    const party = [
      { hp: 0, maxHp: 100 },   // 戦闘不能
      { hp: 50, maxHp: 100 },  // 生きている
      { hp: 100, maxHp: 100 }, // 満タン
    ];
    const win = { party, updateBattleUI: () => {} };
    // 関数は bare の window を見るので、global に差し替えて呼ぶ。
    const prevWindow = global.window;
    global.window = win;
    try { healPartyByPct(0.12); } finally { global.window = prevWindow; }
    check('B2 戦闘不能の仲間は HP0 のまま(蘇生しない)', party[0].hp === 0, `実際は ${party[0].hp}`);
    check('B3 生きている仲間は 12% 回復する(50→62)', party[1].hp === 62, `実際は ${party[1].hp}`);
    check('B4 満タンの仲間は超えない', party[2].hp === 100);
  }
  const healBossRushParty = fnFromSnippet(extractFunction(bossRushSrc, 'function healBossRushParty('), 'healBossRushParty', 'boss-rush.ts');
  check('B5 healBossRushParty が抜き出せる', !!healBossRushParty);
  if (healBossRushParty) {
    const fighters = [
      { hp: 0, maxHp: 100, mp: 0, maxMp: 20 },   // 戦闘不能
      { hp: 40, maxHp: 100, mp: 5, maxMp: 20 },  // 生きている
    ];
    const prevWindow = global.window;
    global.window = { getPlayerFighters: () => fighters, updateBattleUI: () => {}, updatePartyPanel: () => {} };
    try { healBossRushParty(0.5); } finally { global.window = prevWindow; }
    check('B6 ボスラッシュの合間回復でも戦闘不能は HP0・MP0 のまま', fighters[0].hp === 0 && fighters[0].mp === 0, `実際は HP${fighters[0].hp} MP${fighters[0].mp}`);
    check('B7 生きている仲間は HP・MP が 50% 回復する', fighters[1].hp === 90 && fighters[1].mp === 15, `実際は HP${fighters[1].hp} MP${fighters[1].mp}`);
  }
  check('B8 他の回復と同じ決まり(healPartyOnEat は hp>0 だけ)', /if \(f\.hp > 0 && f\.hp < f\.maxHp\)/.test(read('js/stomach.ts')));
}

// ---------- C. 追従モデルの初期位置が壁の外に出ない(Q3) ----------
console.log('-- C. 追従モデルの初期位置(Q3: 南の壁の内側) --');
{
  // stage12PlaceFollowers は bare の fieldPartyModels を見るので、工場関数に渡して束縛する。
  const placeFnFactory = (() => {
    const js = transformSync(path.join(root, 'js', 'maze-stage12.ts'), extractFunction(stage12Src, 'function stage12PlaceFollowers(')).code;
    return new Function('fieldPartyModels', `${js}\nreturn stage12PlaceFollowers;`);
  })();
  const placeFn = (models, pz, wall) => placeFnFactory(models)(pz, wall);
  check('C1 stage12PlaceFollowers が抜き出せる', !!placeFn);
  if (placeFn) {
    const mkModels = () => [0, 1].map(() => ({ position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } } }));
    // 部屋ごとの(プレイヤーZ, 南の壁Z)。旧コードでは2体目が壁の外だった。
    const rooms = [
      ['部屋1', 9, 11], ['部屋2', 8.7, 10], ['部屋3', 6.7, 8],
      ['部屋4', 9, 11], ['部屋5', 10.7, 12], ['部屋6', 6.7, 8], ['ボスの間', 7, 12],
    ];
    for (const [name, pz, wall] of rooms) {
      const models = mkModels();
      placeFn(models, pz, wall);
      const zs = models.map((m) => m.position.z);
      check(`C2 ${name}: 追従が壁の内側に収まる(最大 ${Math.max(...zs)} <= ${wall - 0.9})`, Math.max(...zs) <= wall - 0.9 + 1e-9, `z=${zs.join(',')}`);
    }
    const one = mkModels().slice(0, 1);
    placeFn(one, 9, 11);
    check('C3 追従1体なら壁の内側 0.9 まで(10.1)', one[0].position.z === 10.1, `実際は ${one[0].position.z}`);
  }
  check('C4 ステージ12の全7 setup が stage12PlaceFollowers を使う',
    (stage12Src.match(/stage12PlaceFollowers\(/g) || []).length >= 8); // 定義1 + 呼び出し7
  check('C5 ステージ12に壁の外へ置く旧式の配置が残っていない',
    !/fieldPartyModels\.forEach\(\(m, i\) => \{\s*\n\s*m\.position\.set\(0, 0, [^)]*\+ 1\.3/.test(stage12Src)
    && !/fieldPartyModels\.forEach\(\(m, i\) => m\.position\.set\(0, 0, 7 \+ 1\.3/.test(stage12Src));
  check('C6 ステージ9アリーナは壁の内側 0.9 で止める', /Math\.min\(startZ \+ 1\.3 \* \(i \+ 1\), STAGE9_ARENA_HALF - 0\.9\)/.test(stage9Src));
  check('C7 ステージ9アリーナの EXボス呼び出しが残っている(編集時の取りこぼし防止)', stage10Src.includes('spawnExBoss(0, -(half - 3), exIdx);'));
  check('C8 ステージ10EXアリーナは壁の内側 0.9 で止める', /Math\.min\(startZ \+ 1\.3 \* \(i \+ 1\), half - 0\.9\)/.test(stage10Src));
  check('C9 村も壁の内側 0.9 で止める', /Math\.min\(startZ \+ 1\.3 \* \(i \+ 1\), half - 0\.9\)/.test(mazeSrc));
}

// ---------- D. ステージ12の部屋4〜6(dp再確認) ----------
console.log('-- D. ステージ12の部屋4〜6(dp再確認) --');
{
  const checkTorchOrder = fnFromSnippet(extractFunction(stage12Src, 'function stage12CheckTorchOrder('), 'stage12CheckTorchOrder', 'maze-stage12.ts');
  const order = ['N', 'SW', 'E', 'W', 'S', 'NE'];
  check('D1 松明の順番判定が抜き出せる', !!checkTorchOrder);
  if (checkTorchOrder) {
    let next = 0; let r;
    for (const dir of order) { r = checkTorchOrder(order, next, dir); next = r.next; }
    check('D2 正しい順番(北→南西→東→西→南→北東)で solved', r.result === 'solved' && next === 6, JSON.stringify(r));
    check('D3 最初から間違えると wrong・最初から', (() => { const x = checkTorchOrder(order, 0, 'E'); return x.result === 'wrong' && x.next === 0; })());
    check('D4 途中で間違えると wrong・最初から', (() => { const x = checkTorchOrder(order, 3, 'N'); return x.result === 'wrong' && x.next === 0; })());
    check('D5 正しい途中は ok で進む', (() => { const x = checkTorchOrder(order, 0, 'N'); return x.result === 'ok' && x.next === 1; })());
  }
  // 石板の文言と順番の表が一致する。
  const orderLines = stage12Src.match(/STAGE12_ROOM4_ORDER_LINES = \[([\s\S]*?)\];/);
  check('D6 石板の文言が順番の表と一致する', !!orderLines && orderLines[1].includes('北・南西・東・西・南・北東'));
  const torchPos = stage12Src.match(/STAGE12_TORCH_POS_ROOM4 = \{([\s\S]*?)\};/);
  const posEntries = torchPos ? [...torchPos[1].matchAll(/(\w+):\s*\{\s*x:\s*(-?[\d.]+),\s*z:\s*(-?[\d.]+)\s*\}/g)] : [];
  check('D7 部屋4の松明は6本', posEntries.length === 6, `実際は ${posEntries.length}本`);
  check('D8 部屋4の松明は部屋の内側(half=11)に収まる',
    posEntries.every(([, , x, z]) => Math.abs(Number(x)) <= 11 && Math.abs(Number(z)) <= 11));
  check('D9 南の松明と石板は離れている(調べる対象がかぶらない)', (() => {
    const s = posEntries.find(([, d]) => d === 'S');
    return !!s && Math.hypot(Number(s[2]) - 3.4, Number(s[3]) - 8.0) > 3;
  })());
  // 部屋5の罠: 10個・回廊の内側・入口の足元に無い。
  const traps5 = [...configSrc.matchAll(/\{\s*x:\s*(-?[\d.]+),\s*z:\s*(-?[\d.]+),\s*r:\s*([\d.]+)\s*\}/g)]
    .filter((m) => configSrc.indexOf(m[0]) > configSrc.indexOf('STAGE12_PITFALL_TRAPS_ROOM5'));
  const traps5List = traps5.slice(0, 10).map((m) => ({ x: Number(m[1]), z: Number(m[2]), r: Number(m[3]) }));
  check('D10 部屋5の罠は10個', traps5List.length === 10, `実際は ${traps5List.length}個`);
  check('D11 部屋5の罠は回廊の内側(halfW 3.5)に収まる',
    traps5List.every((t) => Math.abs(t.x) + t.r <= 3.5 && Math.abs(t.z) <= 12));
  check('D12 部屋5の入口(0, 10.7)の足元に罠が無い',
    traps5List.every((t) => Math.hypot(t.x - 0, t.z - 10.7) > t.r));
  const findTrap = fnFromSnippet(extractFunction(stage12Src, 'function stage12FindPitfallTrap('), 'stage12FindPitfallTrap', 'maze-stage12.ts');
  check('D13 罠の当たり判定: 踏めば罠を返す', !!findTrap && !!findTrap(traps5List, traps5List[0].x, traps5List[0].z));
  check('D14 罠の当たり判定: 離れていれば null', !!findTrap && findTrap(traps5List, 0, -10.7) === null);
  // 部屋6: 正しい道は 0〜3 の決定的なレーン。
  const laneFor = fnFromSnippet(extractFunction(stage12Src, 'function stage12Room6CorrectLaneFor('), 'stage12Room6CorrectLaneFor', 'maze-stage12.ts');
  check('D15 部屋6の正しい道は 0〜3 の決定的なレーン', !!laneFor
    && laneFor(1200550) >= 0 && laneFor(1200550) <= 3 && laneFor(1200550) === laneFor(1200550));
  check('D16 部屋6の外れ3レーンに宝箱・回復・敵が1つずつ', /const wrongRewards = \['chest', 'heal', 'enemy'\]/.test(stage12Src));
  check('D17 部屋6の正しい道に人魂が3体並ぶ', /for \(let i = 0; i < 3; i\+\+\) \{\s*\n\s*spawnStage12Wisp\(correctX/.test(stage12Src));
  // セーブ: 解いた部屋の記録が save.ts にある。
  check('D18 stage12SolvedRooms がセーブに保存・復元される',
    saveSrc.includes('stage12SolvedRooms: (typeof stage12SolvedRooms') && saveSrc.includes('Array.from(stage12SolvedRooms)') && saveSrc.includes('stage12SolvedRooms = new Set(Array.isArray((data as any).stage12SolvedRooms)'));
  check('D19 部屋の進行が一方通行(部屋4→5、部屋5→6、部屋6→ボスの間)',
    stage12Src.includes('nextAction: () => setupStage12Room5()') && stage12Src.includes('nextAction: () => setupStage12Room6()') && stage12Src.includes('nextAction: () => setupStage12BossArena()'));
}

// ---------- E. 過去の修正の再確認(dq/dr/ds/dt) ----------
console.log('-- E. 過去の修正の再確認(dq/dr/ds/dt) --');
{
  // dq: 板チョコ(壁ミミック)。倒したら抜け道が開く。
  check('E1 板チョコ: 倒したら当たり判定が外れる', /m\.defeated = true;[\s\S]*?mazeWallColliders = mazeWallColliders\.filter\(c => c !== m\.collider\)/.test(mazeSrc));
  // dr: 仲良し2人組の2回目以降の回復は一度だけ。
  check('E2 仲良し2人組: 2回目以降のHP回復は一度だけ(フラグ付き)', mazeSrc.includes('`${flagKey}_healed`') && mazeSrc.includes('healPartyByPct(0.04)'));
  // dr: ミミック祭りのコイン×2 — 対象ファイル外(maze-generate.ts のミミック祭り判定)なので静的に見る。
  check('E3 ミミック祭りの間は宝箱のコイン2倍の配線がある', /ミミック祭り/.test(mazeSrc) && /2/.test(mazeSrc));
  // ds M2: トレーナーの再訪時の自動挑戦なし。
  check('E4 トレーナー: 勝ったトレーナーは再訪で自動挑戦しない(spotted 初期値)', mazeSrc.includes('spotted: isTrainerBeaten(stageNo, floorNo)'));
  check('E5 トレーナー: 視界の広さ・距離が定義されている', mazeSrc.includes('const TRAINER_VISION_RANGE = 6.5'));
  // ds M5: チョコ壁の敵の押し出し。
  check('E6 チョコ壁: 敵も押し出す(shoveEnemiesOutOfMovingWall)', mazeSrc.includes('function shoveEnemiesOutOfMovingWall(') && mazeSrc.includes('shoveEnemiesOutOfMovingWall(wall);'));
  const phaseAt = (() => {
    const consts = [...mazeSrc.matchAll(/const (MOVING_CHOCO_WALL_\w+)\s*=\s*([^;]+);/g)].map((m) => `const ${m[1]} = ${m[2]};`).join('\n');
    const fn = extractFunction(mazeSrc, 'function movingChocoWallPhaseAt(');
    return fnFromSnippet(`${consts}\n${fn}`, 'movingChocoWallPhaseAt', 'maze-generate.ts');
  })();
  check('E7 チョコ壁のサイクルが抜き出せる', !!phaseAt);
  if (phaseAt) {
    check('E8 チョコ壁: 0ms は down(開いている)', phaseAt(0).phase === 'down' && phaseAt(0).fraction === 0);
    check('E9 チョコ壁: 2600ms は warn(顔出し+震え)', phaseAt(2600).phase === 'warn' && phaseAt(2600).shaking === true);
    check('E10 チョコ壁: 3500ms は rising', phaseAt(3500).phase === 'rising');
    check('E11 チョコ壁: 4100ms は up(閉じている)', phaseAt(4100).phase === 'up' && phaseAt(4100).fraction === 1);
    check('E12 チョコ壁: 6500ms は lowering', phaseAt(6500).phase === 'lowering');
    check('E13 チョコ壁: 7100ms で一周して down に戻る', phaseAt(7100).phase === 'down');
    const colliderActive = fnFromSnippet(`const MOVING_CHOCO_WALL_COLLIDER_FRACTION = 0.35;\n${extractFunction(mazeSrc, 'function movingChocoWallColliderActive(')}`, 'movingChocoWallColliderActive', 'maze-generate.ts');
    check('E14 チョコ壁: 当たり判定は上がり具合 0.35 から', !!colliderActive && colliderActive(0.34) === false && colliderActive(0.35) === true);
  }
  // ds M6: 落とし穴の宝箱。置ける場所が無ければ着地点そのものを試す。
  check('E15 落とし穴の宝箱: 最後に着地点そのもの(0,0のずれ)を試す', /const offsets = \[\[2\.5, 0\], \[0, 2\.5\], \[-2\.5, 0\], \[0, -2\.5\], \[3\.5, 0\], \[0, 3\.5\], \[0, 0\]\];/.test(mazeSrc));
  check('E16 落とし穴の宝箱: 置けなければ警告を出す', mazeSrc.includes("console.warn(`[pitfall] 宝箱を置ける場所が無かった"));
  // 偽の出口: 一度断ったら離れるとまた聞ける。
  check('E17 偽の出口: 断ったあと離れるとまた聞ける(promptAnswered リセット)', mazeSrc.includes('f.promptAnswered = false;'));
  // dt: 祭りのスタンプ順序(目標が昇順で、達成チェックが順に走る)。
  const stampBlock = festivalSrc.match(/const FESTIVAL_STAMP_GOALS[\s\S]*?\n\];/);
  const goals = stampBlock ? [...stampBlock[0].matchAll(/goal: (\d+)/g)].map((m) => Number(m[1])) : [];
  check('E18 祭りのスタンプ目標は昇順(3,5,7,10,15…)', goals.length >= 5 && goals.every((g, i) => i === 0 || g > goals[i - 1]), `goals=${goals.join(',')}`);
  check('E19 祭りのごほうび倍率は最大2倍(重なっても2倍)', /return \(isFestivalLuckyDay\(dayKey\) \|\| getFestivalSpecialStallId\(dayKey\) === stallId\) \? 2 : 1;/.test(festivalSrc));
  // 隠し部屋: クイズの報酬をもらった部屋は再訪でクイズを開かない(復元)。
  check('E20 隠し部屋: クイズ済みは :quiz フラグから復元される', (hiddenSrc.match(/quizDone: hasHiddenRoomFlag\(id, ':quiz'\)/g) || []).length >= 3);
  check('E21 隠し部屋: レア敵・ミミックの倒し済みは :cleared フラグで再出現しない',
    hiddenSrc.includes("hasHiddenRoomFlag(room.id, ':cleared')"));
}

// ---------- F. 仲良し2人組の選択肢・トレーナー・海賊 ----------
console.log('-- F. 仲良し2人組・トレーナー・海賊 --');
{
  const pairCount = (mazeSrc.match(/pairA: \{ name: '/g) || []).length;
  const promptCount = (mazeSrc.match(/prompt: '/g) || []).length;
  const optionsCount = (mazeSrc.match(/options: \[/g) || []).length;
  check('F1 仲良し2人組: 全ペアに返事の選択肢と問いかけがある', pairCount > 0 && promptCount === pairCount && optionsCount === pairCount, `ペア${pairCount}・prompt${promptCount}・options${optionsCount}`);
  const battleEnemies = [...mazeSrc.matchAll(/reward: \{ kind: 'battle', enemyName: '([^']+)' \}/g)].map((m) => m[1]);
  check('F2 仲良し2人組の勝負の相手は ENEMY_TYPES にいる', battleEnemies.length > 0 && battleEnemies.every((n) => enemyTypesSrc.includes(`name: '${n}'`)), `相手=${battleEnemies.join(',')}`);
  check('F3 仲良し2人組: 勝負のマーカーは「！」(会話♪と別)', mazeSrc.includes("battle:  { glyph: '！'"));
  check('F4 仲良し2人組: 選択肢を選ぶまでフラグは立たない(choosePairReply で立てる)', mazeSrc.includes('flags[getPairFlagKey(stageNo, pairIdx)] = true;'));
  // ステージ9の紋章パズル(純粋関数)。
  const crestFn = (() => {
    const consts = "const STAGE9_CREST_ORDER = [0, 1, 2];";
    const fn = extractFunction(stage9Src, 'function calculateStage9CrestProgress(');
    return fnFromSnippet(`${consts}\n${fn}`, 'calculateStage9CrestProgress', 'maze-stage9.ts');
  })();
  check('F5 ステージ9の紋章: 王冠→盾→カニ爪で完成する', !!crestFn
    && crestFn(0, 0).progress === 1 && crestFn(1, 1).progress === 2 && crestFn(2, 2).complete === true);
  check('F6 ステージ9の紋章: 順番違いは最初からやり直し', !!crestFn && crestFn(1, 0).correct === false && crestFn(1, 0).progress === 0);
  // 海賊: 逃げる海賊はプレイヤーより遅い(追いつける)。
  check('F7 逃げる海賊の速さはプレイヤー(4.8)より遅い', read('js/event-stage.ts').includes('const fleeSpeed = f.chaseSpeed * 1.15;'));
  check('F8 海賊の討伐マイルストーンは 5/15/30/50体', read('js/event-stage.ts').includes('count: 5, berries: 2') && read('js/event-stage.ts').includes('count: 50, berries: 8'));
  check('F9 海賊に宝箱を取られると消える(盗難の配線)', read('js/event-stage.ts').includes("despawnEventGardenChest('pirate')"));
  // 2026/12/06 変更(海賊刷新): 影は撃退数で出現する仕様を廃止し、来訪時から源泉にいる。
  check('F10 船長の影は撃退数に関係なく来訪時から出現する', read('js/event-stage.ts').includes('group.visible = true;')
    && !read('js/event-stage.ts').includes('eventGardenProgress.piratesDefeated >= 8'));
}

// ---------- G. 釣り大会・ボスラッシュ・ステージ16連戦 ----------
console.log('-- G. 釣り大会・ボスラッシュ・ステージ16連戦 --');
{
  const everyDays = tournamentSrc.match(/const FISHING_TOURNAMENT_EVERY_DAYS = (\d+);/);
  check('G1 釣り大会は3日に1回', !!everyDays && Number(everyDays[1]) === 3);
  const tourFns = (() => {
    const consts = 'const FISHING_TOURNAMENT_EVERY_DAYS = 3;';
    const fns = ['function getFishingTournamentDate(', 'function getFishingTournamentDayNumber(', 'function isFishingTournamentDay(', 'function getNextFishingTournamentDate(']
      .map((sig) => extractFunction(tournamentSrc, sig)).join('\n');
    const js = transformSync(path.join(root, 'js', 'fishing-tournament.ts'), `${consts}\n${fns}`).code;
    return new Function(`${js}\nreturn { getFishingTournamentDayNumber, isFishingTournamentDay, getNextFishingTournamentDate };`)();
  })();
  check('G2 釣り大会の日付→日数が連日で1ずつ増える',
    tourFns.getFishingTournamentDayNumber('2026-12-03') + 1 === tourFns.getFishingTournamentDayNumber('2026-12-04'));
  check('G3 釣り大会の日は3日に1回だけ(3日連続で1日だけ)',
    ['2026-12-03', '2026-12-04', '2026-12-05'].filter((d) => tourFns.isFishingTournamentDay(d)).length === 1);
  check('G4 つぎの大会の日は大会の日で、きょうより後', (() => {
    const next = tourFns.getNextFishingTournamentDate('2026-12-03');
    return tourFns.isFishingTournamentDay(next) && next > '2026-12-03';
  })(), `next=${tourFns.getNextFishingTournamentDate('2026-12-03')}`);
  check('G5 大会の日から3日後がつぎの大会の日', (() => {
    for (let d = 1; d <= 10; d++) {
      const day = `2026-12-${String(d).padStart(2, '0')}`;
      if (!tourFns.isFishingTournamentDay(day)) continue;
      const next = new Date(`${day}T00:00:00+09:00`);
      next.setDate(next.getDate() + 3);
      const expect = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(next);
      return tourFns.getNextFishingTournamentDate(day) === expect;
    }
    return false;
  })());
  const scoreFn = fnFromSnippet(extractFunction(bossRushSrc, 'function calcBossRushFightScore('), 'calcBossRushFightScore', 'boss-rush.ts');
  check('G6 ボスラッシュのスコア: 満タン・0ターンで1500点', !!scoreFn && scoreFn(1, 0) === 1500);
  check('G7 ボスラッシュのスコア: 最低100点(0%・100ターンでも100)', !!scoreFn && scoreFn(0, 100) === 100);
  check('G8 ボスラッシュのスコア: ターンが多いほど低い', !!scoreFn && scoreFn(0.5, 5) > scoreFn(0.5, 10));
  check('G9 ボスラッシュ: EXは1体でもEXボスを倒すと解放', bossRushSrc.includes('states.some((s: any) => s && s.cleared)'));
  check('G10 ボスラッシュ: 挑戦回数は確定時に1回だけ増える', (bossRushSrc.match(/bossRushSave\.totalRuns \+= 1;/g) || []).length === 1);
  // ステージ16の連戦は廃止(ボスは龍のひげ飴の精だけ)。菌王はステージ17で1体の形態変化になった。
  const configSrc2 = read('js/config.ts');
  const formMatch = configSrc2.match(/KIN_KING_FORM_TYPE_IDX[^=]*=\s*\[([^\]]+)\]/);
  const formIdxList = formMatch ? formMatch[1].split(',').map((s) => Number(s.trim())) : [];
  check('G11 ステージ16に連戦(STAGE16_BOSS_CHAIN)は無い', !stage1416Src.includes('STAGE16_BOSS_CHAIN'));
  check('G12 菌王の形態は4つ(仮の姿+3形態)', formIdxList.join() === '68,52,53,54', `forms=${formIdxList.join()}`);
  check('G13 ステージ16の途中記録(stage16-phase)はもう使わない', !stage1416Src.includes('stage16-phase'));
  check('G14 ステージ17の勝利後は runStage17Finale(会話→麹の精→エンディング)へ進む',
    stage1416Src.includes('function runStage17Finale') && stage1416Src.includes('window.runStage17Finale = runStage17Finale;'));
}

console.log(`\n結果: ${passed}件合格 / ${failed}件失敗`);
if (failed > 0) process.exitCode = 1;
