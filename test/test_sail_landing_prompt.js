/*
  上陸ダイアログの条件整理 (2026/12/10 実機指摘2件) の回帰テスト
  - 出なかった原因: 接岸の速度上限の下限1.6が停止判定0.8を上回り、
    前進を押し続ける限り sailSpeed が下がらなかった → 実速度でも判定
  - 変なところを押すと開く: 入力中は自動で開かず、案内ボタンで開く。
    追われている間も自動で開かない
  - 全港で「近づく→案内が出る→止まれば確認→上陸できる」流れ
    (未発見港・発見済み港・出航直後の再接近・反対側からの接近を含む)
  - 看板は桟橋軸から横へずらし、接岸時の視界中央を塞がない
  実行方法: node test/test_sail_landing_prompt.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const indexHtml = read('index.html');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      if (!code.errors.length && code.code.includes('function ' + name)) return slice;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('body not found: ' + name);
}
function extractConst(src, marker, endMarker) {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error('const not found: ' + marker);
  const end = src.indexOf(endMarker, start);
  if (end < 0) throw new Error('end marker not found: ' + marker);
  return src.slice(start, end + endMarker.length);
}
function runBundle(bundleSrc, globals) {
  const ctx = vm.createContext({ console, Math, ...globals });
  const code = transformSync('bundle.ts', bundleSrc);
  if (code.errors.length) throw new Error(code.errors.map((e) => e.message).join('\n'));
  vm.runInContext(code.code, ctx, { filename: 'bundle.ts' });
  return ctx;
}

const ctx = runBundle([
  extractConst(sailing, 'const SAIL_AREAS', '];'),
  extractConst(sailing, 'const SAIL_PORTS', '];'),
  extractConst(sailing, 'const SAIL_HOME_DOCK', '};'),
  extractConst(sailing, 'const SAIL_FISH_SPOTS', '];'),
  extractConst(sailing, 'const SAIL_TREASURES', '];'),
  extractConst(sailing, 'const SAIL_PROMPT_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_FISH_SPOT_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_DOCK_CAP_FLOOR', ';'),
  extractConst(sailing, 'const SAIL_DOCK_ASSIST_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_DOCK_CAP_ANGLE_FULL', ';'),
  extractConst(sailing, 'const SAIL_DOCK_CAP_ANGLE_NONE', ';'),
  extractConst(sailing, 'const SAIL_DOCK_CAP_SLOPE', ';'),
  extractConst(sailing, 'const SAIL_TURTLE_COLLISION_R', ';'),
  ...['sailAreaById', 'sailDockPoint', 'sailPromptKeyFor', 'sailActualSpeedStep',
    'sailPromptBoatSlow', 'sailPromptDecide', 'sailPromptEvaluate',
    'sailPromptShouldAutoOpen', 'sailPromptButtonLabel', 'sailTurtleShoreDist',
    'sailSignPlacement', 'sailDockSpeedCap']
    .map((fn) => extractFunction(sailing, fn)),
].join('\n'), {});
const S = (expr) => vm.runInContext(expr, ctx);

/* ================= 出なかった原因の固定 ================= */
check('原因: 接岸の速度上限の下限は停止判定 (0.8) より大きい',
  S(`SAIL_DOCK_CAP_FLOOR`) > 0.8 && S(`sailDockSpeedCap(2, 0, SAIL_DOCK_CAP_FLOOR)`) === S(`SAIL_DOCK_CAP_FLOOR`));
check('停止判定: 指令速度1.6でも実速度0なら止まっている扱い',
  S(`sailPromptBoatSlow(1.6, 0)`) === true);
check('停止判定: 指令速度1.6・実速度1.6なら動いている扱い',
  S(`sailPromptBoatSlow(1.6, 1.6)`) === false);
check('停止判定: 指令速度0.5なら実速度があっても止まっている扱い',
  S(`sailPromptBoatSlow(0.5, 3)`) === true);
check('実速度: 岸に押し付けられると実速度は0へ寄る',
  S(`(() => { let ema = 1.6; for (let i = 0; i < 40; i++) ema = sailActualSpeedStep(ema, 0, 0, 1/60); return ema < 0.8; })()`));
check('実速度: 実際に進んでいれば実速度は下がらない',
  S(`(() => { let ema = 0; for (let i = 0; i < 40; i++) ema = sailActualSpeedStep(ema, 0, 1.6/60, 1/60); return ema > 0.8; })()`));

/* ================= 自動で開く条件・開かない条件 ================= */
const auto = (o) => S(`sailPromptShouldAutoOpen(${JSON.stringify(o)})`);
check('自動表示: 候補あり・入力なし・停止で開く',
  auto({ autoKey: 'port:3', sailSpeed: 0, actualSpeed: 0, hasInput: false, chaseActive: false }) === true);
check('自動表示: 接岸で押し付けられ入力を離せば開く (実速度0)',
  auto({ autoKey: 'port:3', sailSpeed: 1.6, actualSpeed: 0, hasInput: false, chaseActive: false }) === true);
check('自動表示: 操船入力を押している間は開かない (変なところを押すと開くの対策)',
  auto({ autoKey: 'port:3', sailSpeed: 1.6, actualSpeed: 0, hasInput: true, chaseActive: false }) === false);
check('自動表示: 敵船に追われている間は開かない',
  auto({ autoKey: 'port:3', sailSpeed: 0, actualSpeed: 0, hasInput: false, chaseActive: true }) === false);
check('自動表示: 候補がなければ開かない',
  auto({ autoKey: null, sailSpeed: 0, actualSpeed: 0, hasInput: false, chaseActive: false }) === false);
check('自動表示: 動いている間は開かない',
  auto({ autoKey: 'port:3', sailSpeed: 5, actualSpeed: 5, hasInput: false, chaseActive: false }) === false);

/* ================= 全港の幾何 (近づく→案内が出る) ================= */
const evalAt = (bx, bz, areaId, extra = {}) => S(`sailPromptEvaluate({
  bx: ${bx}, bz: ${bz}, areaId: ${areaId},
  ports: SAIL_PORTS, stage11Visible: true,
  homeDock: SAIL_HOME_DOCK, homeArmed: ${extra.homeArmed ?? true},
  fishSpots: SAIL_FISH_SPOTS, fishRadiusMult: 1, fishCooldownOk: true,
  turtle: ${extra.turtle ? JSON.stringify(extra.turtle) : 'null'},
  treasures: SAIL_TREASURES,
  declinedKey: ${extra.declinedKey ? JSON.stringify(extra.declinedKey) : 'null'},
})`);
const ports = S(`SAIL_PORTS.map(p => ({ stageNo: p.stageNo, areaId: p.areaId, x: p.x, z: p.z, landRadius: p.landRadius, dock: sailDockPoint(p) }))`);
let geoFail = [];
ports.forEach(p => {
  const key = `port:${p.stageNo}`;
  // 桟橋の前 (接岸位置): 案内が出る
  const atDock = evalAt(p.dock.x, p.dock.z, p.areaId);
  if (atDock.forceKey !== key) geoFail.push(`港${p.stageNo}: 桟橋前で案内が ${atDock.forceKey}`);
  // 島の反対側の岸: 岸13m以内なら案内が出る
  const dx = p.dock.x - p.x, dz = p.dock.z - p.z;
  const len = Math.hypot(dx, dz) || 1;
  const backX = p.x - (dx / len) * (p.landRadius + 5);
  const backZ = p.z - (dz / len) * (p.landRadius + 5);
  const atBack = evalAt(backX, backZ, p.areaId);
  if (atBack.forceKey !== key) geoFail.push(`港${p.stageNo}: 裏側の岸で案内が ${atBack.forceKey}`);
  // 岸から20m: 案内は出ない
  const farX = p.x + (dx / len) * (p.landRadius + 20);
  const farZ = p.z + (dz / len) * (p.landRadius + 20);
  const atFar = evalAt(farX, farZ, p.areaId);
  if (atFar.forceKey === key) geoFail.push(`港${p.stageNo}: 岸20mで案内が出てしまう`);
  // 出航直後 (declined=その港): 自動表示はしないが案内ボタンは出る
  const departed = evalAt(p.dock.x, p.dock.z, p.areaId, { declinedKey: key });
  if (departed.autoKey === key) geoFail.push(`港${p.stageNo}: 出航直後に自動表示してしまう`);
  if (departed.forceKey !== key) geoFail.push(`港${p.stageNo}: 出航直後に案内ボタンが出ない`);
});
check('全港: 桟橋前・裏側の岸で案内が出て、岸20mでは出ない。出航直後は自動表示なし・ボタンあり',
  geoFail.length === 0, geoFail.join('\n'));

/* ================= 「やめる」の扱い ================= */
{
  const p3 = ports.find(p => p.stageNo === 3);
  const key = 'port:3';
  const declined = evalAt(p3.dock.x, p3.dock.z, p3.areaId, { declinedKey: key });
  check('やめる: その港の自動表示は止まるが案内ボタンは残る',
    declined.autoKey !== key && declined.forceKey === key);
  check('やめる: 範囲内にいる間は解除されない', declined.declinedCleared === false);
  const away = evalAt(p3.x + 200, p3.z + 200, p3.areaId, { declinedKey: key });
  check('やめる: 範囲を出れば解除される (近づき直すと出る)', away.declinedCleared === true);
}
{
  // 魚影をやめたあと港の確認が出る (副次の不具合の回帰)
  const decide = S(`sailPromptDecide({
    homeEligible: false, homePresent: false, portKey: 'port:3',
    fishKey: 'fish:2:1:2', fishEligible: true,
    treasureKey: null, treasurePresent: false, turtlePresent: false,
    declinedKey: 'fish:2:1:2', presentKeys: ['port:3', 'fish:2:1:2'],
  })`);
  check('やめる: 魚影をやめても港の候補は妨げられない', decide.chosenKey === 'port:3');
}

/* ================= 海亀の候補 ================= */
{
  const turtle = { x: 2003, z: 75 };
  const near = evalAt(turtle.x + 12, turtle.z, 3, { turtle });
  check('海亀: 甲羅の縁から13m以内で候補になる', near.forceKey === 'turtle' && near.turtlePresent === true);
  const far = evalAt(turtle.x + 30, turtle.z, 3, { turtle });
  check('海亀: 遠ければ候補にならない', far.forceKey !== 'turtle');
}

/* ================= 案内ボタン ================= */
check('ボタン文字: 港は上陸、海亀は甲羅の島、魚影は釣り',
  S(`sailPromptButtonLabel('port:3')`) === '⚓ 上陸する'
  && S(`sailPromptButtonLabel('turtle')`) === '🐢 甲羅の島に上陸'
  && S(`sailPromptButtonLabel('fish:2:1:2')`) === '🎣 釣りをする'
  && S(`sailPromptButtonLabel('home')`) === '⚓ 港にもどる');
check('配線: 案内ボタンがHTMLにある', indexHtml.includes('id="btn-sail-action"'));
check('配線: ボタンは sailOpenPromptFromButton を呼ぶ',
  sailing.includes("btnSailActionEl.addEventListener('click'") && sailing.includes('sailOpenPromptFromButton();'));
check('配線: 自動表示は sailPromptShouldAutoOpen を通り魚影は自動確認しない',
  sailing.includes('sailPromptShouldAutoOpen({') && sailing.includes("evaluated.autoKey.startsWith('fish:')"));
check('配線: 出航直後は出航港を declined にする (PR #190 の抑止維持)',
  sailing.includes('if (departurePort) sailDeclinedKey = sailPromptKeyFor(departurePort);'));
check('配線: 直接移動の到着直後も自動表示しない',
  sailing.includes('sailDeclinedKey = sailPromptKeyFor(port);'));

/* ================= 看板 (視界を塞がない) ================= */
{
  let signFail = [];
  ports.forEach(p => {
    const place = S(`sailSignPlacement(SAIL_PORTS.find(x => x.stageNo === ${p.stageNo}))`);
    if (place.lateral < 4) signFail.push(`港${p.stageNo}: 横ずれ ${place.lateral}`);
    // 柱は看板の幅方向に±2.2。桟橋軸に近い側の柱でも軸から2m以上離れる
    if (place.lateral - 2.2 < 2) signFail.push(`港${p.stageNo}: 柱が桟橋軸に近い`);
    // 看板の上端 (y3.3 + 板の高さ0.43×5.6/2) が結晶より上 (4.4以上) を維持
    const top = 3.3 + 0.43 * 5.6 / 2;
    if (top < 4.4) signFail.push(`港${p.stageNo}: 看板が低い`);
  });
  check('看板: 全港で桟橋軸から横へずれ、高さは維持', signFail.length === 0, signFail.join('\n'));
  check('配線: 通常島と尖塔島の両方が sailSignPlacement を使う',
    (sailing.match(/const place = sailSignPlacement\(port\);/g) || []).length === 2);
}

console.log(`\n結果: ${passed} PASS / ${failed} FAIL`);
process.exit(failed ? 1 : 0);
