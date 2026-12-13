/*
  船の停泊港と港への直接移動 (2026/12/07 追加) の回帰テスト
  - 実機フィードバック「船の移動元がずっと初期の島からで、遠い海域への移動が毎回大変」への対応
  - 出航は最後に上陸した港から始まること、発見済みの港へだけ直接移動できること、
    旧セーブでは拠点の島から始まること、未解放海域の港へ飛べないことを固定する
  - 純粋関数を実コードから抜いて検証し、配線は静的チェックで固定する
  実行方法: node test/test_sail_fasttravel.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const islandStage = read('js/island-stage.ts');
const indexHtml = read('index.html');
const styleCss = read('css/style.css');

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
  extractConst(sailing, 'const SAIL_PORT_NOS', ';'),
  extractFunction(sailing, 'sailAreaById'),
  extractFunction(sailing, 'sailPortByStage'),
  extractFunction(sailing, 'sailDockPoint'),
  extractFunction(sailing, 'sailNormalizeShipDock'),
  extractFunction(sailing, 'sailPickDepartureStageNo'),
  extractFunction(sailing, 'sailCanFastTravelTo'),
  extractFunction(sailing, 'sailPortArrival'),
].join('\n'), {});

// vm の const 宣言はコンテキストのプロパティにならないので、式で取り出す
const pick = (name) => vm.runInContext(name, ctx);
const SAIL_AREAS = pick('SAIL_AREAS');
const SAIL_PORTS = pick('SAIL_PORTS');
const SAIL_PORT_NOS = pick('SAIL_PORT_NOS');
const sailNormalizeShipDock = pick('sailNormalizeShipDock');
const sailPickDepartureStageNo = pick('sailPickDepartureStageNo');
const sailCanFastTravelTo = pick('sailCanFastTravelTo');
const sailPortArrival = pick('sailPortArrival');
const sailDockPoint = pick('sailDockPoint');
const sailPortByStage = pick('sailPortByStage');

console.log('--- 停泊港のセーブ値の検証 (sailNormalizeShipDock) ---');
check('旧セーブ (shipDock 欠落) は拠点の島 0 になる', sailNormalizeShipDock(undefined, SAIL_PORT_NOS) === 0);
check('null は拠点の島 0 になる', sailNormalizeShipDock(null, SAIL_PORT_NOS) === 0);
check('0 は拠点の島のまま', sailNormalizeShipDock(0, SAIL_PORT_NOS) === 0);
check('実在する港 (8) はそのまま', sailNormalizeShipDock(8, SAIL_PORT_NOS) === 8);
check('港一覧にある番号はそのまま通る (一覧の末尾で確認)',
  sailNormalizeShipDock(SAIL_PORT_NOS[SAIL_PORT_NOS.length - 1], SAIL_PORT_NOS) === SAIL_PORT_NOS[SAIL_PORT_NOS.length - 1]);
check('海に無いステージ (10・17) は拠点の島へ戻す',
  sailNormalizeShipDock(10, SAIL_PORT_NOS) === 0 && sailNormalizeShipDock(17, SAIL_PORT_NOS) === 0);
check('文字列や小数・負数は安全側に倒す',
  sailNormalizeShipDock('8', SAIL_PORT_NOS) === 8
  && sailNormalizeShipDock(8.9, SAIL_PORT_NOS) === 8
  && sailNormalizeShipDock(-3, SAIL_PORT_NOS) === 0
  && sailNormalizeShipDock('x', SAIL_PORT_NOS) === 0);

console.log('--- 直接移動できる港の判定 (sailCanFastTravelTo) ---');
{
  const visited = new Set([1, 2, 3, 8]);
  const open12 = (areaId) => areaId <= 2; // 第3・第4海域は未解放
  check('拠点の島 (0) へは常に対象', sailCanFastTravelTo(0, visited, open12, SAIL_PORTS) === true);
  check('発見済みで海域が開いている港 (3) は対象', sailCanFastTravelTo(3, visited, open12, SAIL_PORTS) === true);
  check('未発見の港 (4) は対象外', sailCanFastTravelTo(4, visited, open12, SAIL_PORTS) === false);
  check('発見済みでも未解放海域の港 (8) は対象外', sailCanFastTravelTo(8, visited, open12, SAIL_PORTS) === false);
  const openAll = () => true;
  check('海域が開けば発見済みの港 (8) は対象', sailCanFastTravelTo(8, visited, openAll, SAIL_PORTS) === true);
  check('発見済み・海域開放でも未解放ステージの港 (8) は対象外',
    sailCanFastTravelTo(8, visited, openAll, SAIL_PORTS, (n) => n <= 7) === false
    && sailCanFastTravelTo(8, visited, openAll, SAIL_PORTS, (n) => n <= 8) === true
    && sailCanFastTravelTo(0, visited, openAll, SAIL_PORTS, () => false) === true);
  // 2026/12/13 変更(ユーザー要望): ワープ条件はそのステージをクリア済みのみ
  check('クリア済みならワープ対象 (4)',
    sailCanFastTravelTo(4, visited, open12, SAIL_PORTS, (n) => n <= 4) === true);
  check('未クリアなら発見済みでもワープ対象外 (8)',
    sailCanFastTravelTo(8, visited, openAll, SAIL_PORTS, (n) => n <= 7) === false);
  check('海図は1海域ずつのページ表示で前へ・次へがある',
    sailing.includes('sailChartPageAreaId')
    && indexHtml.includes('btn-sea-chart-prev')
    && indexHtml.includes('btn-sea-chart-next')
    && indexHtml.includes('sea-chart-page-label'));
  check('クリア済みの島タップでワープ確認を出す配線がある',
    sailing.includes('sailFastTravelEligible(target.stageNo)')
    && sailing.includes('sailFastTravelToPort(target.stageNo)')
    && sailing.includes('isStageCleared(n)')
    && sailing.includes('まだクリアしていない島へはワープできないよ'));
  check('未発見のステージ11は対象外 (発見後は対象)',
    sailCanFastTravelTo(11, visited, openAll, SAIL_PORTS) === false
    && sailCanFastTravelTo(11, new Set([11]), openAll, SAIL_PORTS) === true);
  check('海に無いステージ (10・17・未知) は対象外',
    sailCanFastTravelTo(10, visited, openAll, SAIL_PORTS) === false
    && sailCanFastTravelTo(17, visited, openAll, SAIL_PORTS) === false
    && sailCanFastTravelTo(999, visited, openAll, SAIL_PORTS) === false);
  check('第4海域の港は第4海域が開くまで対象外',
    sailCanFastTravelTo(16, new Set([16]), (id) => id <= 3, SAIL_PORTS) === false
    && sailCanFastTravelTo(16, new Set([16]), openAll, SAIL_PORTS) === true);
}

console.log('--- 到着位置と向き (sailPortArrival) ---');
{
  let okPos = true, okHeading = true, okDist = true;
  SAIL_PORTS.forEach(port => {
    const a = sailPortArrival(port);
    const dock = sailDockPoint(port);
    if (Math.abs(a.x - dock.x) > 1e-9 || Math.abs(a.z - dock.z) > 1e-9) okPos = false;
    // 船首は島の中心から離れる向き (沖向き)。heading のベクトルは (sin, cos)
    const hx = Math.sin(a.heading), hz = Math.cos(a.heading);
    const dot = hx * (a.x - port.x) + hz * (a.z - port.z);
    if (!(dot > 0)) okHeading = false;
    const d = Math.hypot(a.x - port.x, a.z - port.z);
    if (Math.abs(d - (port.landRadius + 2.5)) > 1e-6) okDist = false;
  });
  check('到着位置は桟橋の先 (sailDockPoint) と一致する', okPos);
  check('到着時の船首は沖向き (島の中心から離れる向き)', okHeading);
  check('到着位置は島の当たり判定の外 (landRadius+2.5)', okDist);
  const p8 = sailPortByStage(8);
  check('あらなみ海の港 (8) の到着位置は第3海域の座標にある',
    sailPortArrival(p8).x > 1500 && sailPortArrival(p8).x < 2500);
}

console.log('--- 配線の静的チェック ---');
check('セーブに shipDock が含まれる', /shipDock: sailShipDockStageNo/.test(sailing));
check('復元で shipDock を検証する', /sailShipDockStageNo = sailNormalizeShipDock\(state \? state\.shipDock/.test(sailing));
check('復元で使えない停泊港は拠点の島へ戻す', /if \(!sailIsShipDockUsable\(sailShipDockStageNo\)\) sailShipDockStageNo = 0;/.test(sailing));
check('上陸で停泊港がその港になる', /sailShipDockStageNo = port\.stageNo;/.test(sailing));
check('帰港で停泊港が拠点の島になる', /function sailReturnToPort\(\)[\s\S]{0,400}sailShipDockStageNo = 0;/.test(sailing));
check('全滅・リタイアで停泊港が拠点の島になる',
  /function onSeaBattleWipe\(\)[\s\S]{0,300}sailShipDockStageNo = 0;/.test(sailing)
  && /function onSeaBattleRetire\(\)[\s\S]{0,300}sailShipDockStageNo = 0;/.test(sailing));
check('出航は停泊港から始まる (startSailing が停泊港を使う)',
  /sailPickDepartureStageNo\(startStageNo, sailShipDockStageNo, sailIsShipDockUsable\)/.test(sailing)
  && /sailCurrentAreaId = departurePort \? departurePort\.areaId : 1;/.test(sailing));
check('出航で停泊港がセーブに残る (出航港で sailShipDockStageNo を更新)',
  /const departureStageNo = sailPickDepartureStageNo\(startStageNo, sailShipDockStageNo, sailIsShipDockUsable\);[\s\S]{0,200}sailShipDockStageNo = departureStageNo;/.test(sailing));
check('直接移動は確認ダイアログを挟む', /id: 'sail-fasttravel'/.test(sailing) && /openConfirmDialog\(\{[\s\S]{0,200}sail-fasttravel/.test(sailing));
check('直接移動の到着は暗転を必ず解除する',
  /function sailDoFastTravel[\s\S]{0,2600}sailFadeFromBlack\(450\)/.test(sailing));
check('直接移動の到着直後は敵船に猶予を付ける (即戦闘を防ぐ)',
  /function sailDoFastTravel[\s\S]{0,2600}immunityUntil = Math\.max/.test(sailing));
check('海図の船位置は停泊港を指す (航行していないとき)',
  /return sailShipDockPoint\(\);/.test(sailing));
check('海図フッターが直接移動ボタンを出し分ける',
  /btn-sea-chart-fasttravel/.test(sailing) && /sailFastTravelEligible\(target\.stageNo\)/.test(sailing));
check('出航ボタンに停泊港名が出る', /船で出航する（\$\{port\.name\}の港から）/.test(sailing));
check('index.html に直接移動ボタンがある', indexHtml.includes('id="btn-sea-chart-fasttravel"'));
check('直接移動ボタンのタップ領域が44px以上',
  /#btn-sea-chart-fasttravel \{[^}]*min-height: 44px/.test(styleCss));
check('あそびかたに停泊港と直接移動の説明がある',
  indexHtml.includes('船は、選んでいるステージの港から出航します')
  && indexHtml.includes('海図で見つけた島を選ぶと、その港へ直接移動できます'));
check('E2E用の停泊港APIが公開されている',
  sailing.includes('getSailShipDockStageNo') && sailing.includes('sailFastTravelToPort = sailFastTravelToPort'));

console.log('--- 出航港の決定 (sailPickDepartureStageNo・2026/12/10 実機指摘) ---');
{
  // 使える港 = 発見済みかつ海域が開いている港 (sailIsShipDockUsable の代役)
  const usable = (set) => (n) => n === 0 || set.has(n);
  // 再現手順: ステージ選択でステージ4を選び「船で出航する」→ ステージ4の港から始まる
  check('ステージ4を選択して出航するとステージ4の港から始まる (停泊港が拠点でも)',
    sailPickDepartureStageNo(4, 0, usable(new Set([4]))) === 4);
  check('ステージ4を選択して出航すると停泊港も4になる (出航港がそのまま停泊港)',
    sailPickDepartureStageNo(4, 2, usable(new Set([2, 4]))) === 4);
  // イベントタブ・未選択 (希望なし) は従来どおり停泊港から
  check('希望がなければ停泊港から始まる (イベントタブ選択時)',
    sailPickDepartureStageNo(undefined, 2, usable(new Set([2]))) === 2);
  check('希望がなく停泊港も拠点なら拠点から始まる',
    sailPickDepartureStageNo(undefined, 0, usable(new Set())) === 0);
  // 希望の港が使えないときは壊れず停泊港へ戻る
  check('希望の港が未発見なら停泊港から始まる (発見の順序を壊さない)',
    sailPickDepartureStageNo(4, 2, usable(new Set([2]))) === 2);
  check('希望の港が使えず停泊港も使えなければ拠点から始まる',
    sailPickDepartureStageNo(16, 15, usable(new Set())) === 0);
  check('港でない番号 (10・17・イベント101) を希望しても停泊港へ戻る',
    sailPickDepartureStageNo(10, 3, usable(new Set([3]))) === 3
    && sailPickDepartureStageNo(101, 3, usable(new Set([3]))) === 3);
}

console.log('--- ステージ選択「船で出航する」の配線 (2026/12/10 実機指摘) ---');
check('出航先ステージの決定関数がある (イベントタブ・未選択・未解放は null)',
  /function getSailDepartStageNo\(\): number \| null \{[\s\S]{0,300}if \(selectedEventStage\) return null;[\s\S]{0,200}if \(!selectedStage \|\| !selectedStage\.unlocked\) return null;[\s\S]{0,120}return selectedStage\.no;/.test(islandStage));
check('「船で出航する」が選択中ステージを startSailing へ渡す',
  /const departStageNo = getSailDepartStageNo\(\);[\s\S]{0,200}startSailing\(departStageNo\)/.test(islandStage));
check('希望がないときは引数なしで呼ぶ (停泊港から・従来どおり)',
  /if \(departStageNo !== null\) \(window as any\)\.startSailing\(departStageNo\);[\s\S]{0,80}else \(window as any\)\.startSailing\(\);/.test(islandStage));
check('出航港の決定関数が sailing.ts へ公開されている',
  /\(window as any\)\.getSailDepartStageNo = getSailDepartStageNo;/.test(islandStage));
check('ボタン表示も同じ判定を使う (表示と実際の出航港がずれない)',
  /getSailDepartStageNo\(\)/.test(sailing)
  && /function refreshSailDepartButton\(\)[\s\S]{0,700}sailPickDepartureStageNo\(/.test(sailing));
check('選択・タブ切替でボタン表示が追従する',
  (islandStage.match(/refreshSailDepartButton/g) || []).length >= 4);
check('ステージ入場処理では停泊港を記録しない (出航ボタン側の修正が本丸)',
  !/function commitStageEntryDeparture[\s\S]{0,600}sailShipDockStageNo/.test(islandStage));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
