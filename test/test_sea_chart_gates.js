/*
  海域解放の目印と海図 (2026/12/07 追加) の回帰テスト
  - 実機フィードバック「新しい海域が開いたことが分かりにくい」への対応
  - お知らせ対象の判定、ゲート案内 (HUD)、海図マーカーの純粋関数を実コードから抜いて検証
  - 未発見の島の名前を出さないこと、ステージ11を伏せることを固定する
  - 配線の静的チェック (モーダル・ボタン・解放フック・あそびかた)
  実行方法: node test/test_sea_chart_gates.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const save = read('js/save.ts');
const battleCommands = read('js/battle-commands.ts');
const islandDex = read('js/island-dex.ts');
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
  extractConst(sailing, 'const SAIL_GATES', '];'),
  extractConst(sailing, 'const SAIL_HOME_DOCK', '};'),
  extractConst(sailing, 'const SAIL_PROMPT_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_GATE_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_GATE_NOTICE_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_GIANTS', '];'),
  extractConst(sailing, 'const SAIL_TREASURES', '];'),
  extractConst(sailing, 'const SAIL_WHIRLPOOLS', '];'),
  ...['sailAreaById', 'sailAngleDiff',
    'sailAreasToAnnounce', 'sailBearingArrow', 'sailBearingTo', 'sailCompassWord',
    'sailNextGateToward', 'sailNearestGates', 'sailChartTargetPoint',
    'sailChartLayout', 'sailChartMapRect', 'sailChartWorldToPanel',
    'sailChartBuildMarkers', 'sailChartTargetFromMarker', 'sailHudGuidance']
    .map((fn) => extractFunction(sailing, fn)),
].join('\n'), {});
const S = (expr) => vm.runInContext(expr, ctx);

/* ================= お知らせ対象の判定 ================= */
check('お知らせ: 開いていて未通知の海域だけが対象',
  S(`sailAreasToAnnounce(SAIL_AREAS, a => a.id <= 2, new Set([1])).map(a => a.id).join(',')`) === '2');
check('お知らせ: 通知済みなら対象なし',
  S(`sailAreasToAnnounce(SAIL_AREAS, a => a.id <= 2, new Set([1, 2])).length`) === 0);
check('お知らせ: 第1海域は最初から開いているので対象外',
  S(`sailAreasToAnnounce(SAIL_AREAS, () => true, new Set()).map(a => a.id).join(',')`) === '2,3,4');
check('お知らせ: 閉じた海域は対象外',
  S(`sailAreasToAnnounce(SAIL_AREAS, a => a.id === 1, new Set([1])).length`) === 0);

/* ================= 方位の矢印と方位の言葉 ================= */
check('矢印: 正面は↑', S('sailBearingArrow(0)') === '↑');
check('矢印: 画面右は→ (操船の画面基準と同じ規約)', S('sailBearingArrow(-Math.PI / 2)') === '→');
check('矢印: 画面左は←', S('sailBearingArrow(Math.PI / 2)') === '←');
check('矢印: 後ろは↓', S('sailBearingArrow(Math.PI)') === '↓');
check('矢印: 右前は↗', S('sailBearingArrow(-Math.PI / 4)') === '↗');
check('矢印: 左後は↙', S('sailBearingArrow(Math.PI * 3 / 4)') === '↙');
check('方位の言葉: 東のゲートは「東」', S('sailCompassWord(126, -24)') === '東');
check('方位の言葉: 北は「北」', S('sailCompassWord(0, -10)') === '北');
check('方位の言葉: 南西は「南西」', S('sailCompassWord(-10, 10)') === '南西');

/* ================= ゲートの連鎖と近接判定 ================= */
check('次のゲート: 1→3 はまず 1→2 のゲート',
  S(`sailNextGateToward(1, 3, SAIL_GATES).toAreaId`) === 2);
check('次のゲート: 4→2 はまず 4→3 のゲート',
  S(`sailNextGateToward(4, 2, SAIL_GATES).toAreaId`) === 3);
check('次のゲート: 同じ海域は null', S('sailNextGateToward(2, 2, SAIL_GATES)') === null);
check('近いゲート: 開いたものと閉じたものを分ける',
  S(`(() => {
    const r = sailNearestGates(0, 0, 1, SAIL_GATES, id => id === 2);
    return r.open && r.open.gate.toAreaId === 2 && r.closed === null;
  })()`) === true);
check('近いゲート: 閉じたゲートは closed に入る',
  S(`(() => {
    const r = sailNearestGates(1000, 0, 2, SAIL_GATES, id => id === 1);
    return r.closed && r.closed.gate.toAreaId === 3 && r.open && r.open.gate.toAreaId === 1;
  })()`) === true);

/* ================= 海図の行き先解決 ================= */
check('行き先: 別海域の港は次のゲートを案内する',
  S(`(() => {
    const p = sailChartTargetPoint({ kind: 'port', areaId: 2, stageNo: 3, toAreaId: 0, name: 'フルーツパーラーのしま' }, 1, SAIL_PORTS, SAIL_GATES, SAIL_HOME_DOCK);
    return p && p.name === 'うみかぜ海へのゲート' && p.x === 320;
  })()`) === true);
check('行き先: 同じ海域の港は港そのもの (岸までの距離で数える)',
  S(`(() => {
    const p = sailChartTargetPoint({ kind: 'port', areaId: 1, stageNo: 2, toAreaId: 0, name: 'わがしのしま' }, 1, SAIL_PORTS, SAIL_GATES, SAIL_HOME_DOCK);
    return p && p.name === 'わがしのしま' && p.shoreAdjust === 15;
  })()`) === true);
check('行き先: 拠点の島は港の船着き場',
  S(`(() => {
    const p = sailChartTargetPoint({ kind: 'port', areaId: 1, stageNo: 0, toAreaId: 0, name: '拠点の島' }, 1, SAIL_PORTS, SAIL_GATES, SAIL_HOME_DOCK);
    return p && p.x === SAIL_HOME_DOCK.x && p.z === SAIL_HOME_DOCK.z;
  })()`) === true);

/* ================= 海図マーカー ================= */
check('海図: 未解放の港は名前なし、解放済み・発見済みは名前つき',
  S(`(() => {
    const panels = sailChartLayout(800, 240);
    const markers = sailChartBuildMarkers(panels, new Set([1]), false, id => id <= 2, { areaId: 1, x: 0, z: 0 }, n => n <= 1);
    const p1 = markers.find(m => m.kind === 'port' && m.stageNo === 1);
    const p2 = markers.find(m => m.kind === 'port' && m.stageNo === 2);
    // 解放済み未発見 (2) は名前つきでワープできる (2026/12/13)
    const markers2 = sailChartBuildMarkers(panels, new Set([1]), false, id => id <= 2, { areaId: 1, x: 0, z: 0 }, n => n <= 2);
    const p2b = markers2.find(m => m.kind === 'port' && m.stageNo === 2);
    return p1.name === 'ケーキのしま' && p2 && p2.name === null && p2b.name !== null && p2b.visited === false;
  })()`) === true);
check('海図: ステージ11は姿が見えるまで出さない',
  S(`(() => {
    const panels = sailChartLayout(800, 240);
    const hidden = sailChartBuildMarkers(panels, new Set(), false, () => true, { areaId: 1, x: 0, z: 0 });
    const shown = sailChartBuildMarkers(panels, new Set(), true, () => true, { areaId: 1, x: 0, z: 0 }, n => n <= 11);
    return !hidden.some(m => m.stageNo === 11) && shown.some(m => m.stageNo === 11 && m.name !== null);
  })()`) === true);
check('海図: 未解放ステージの港は黒く伏せて名前なし・未開海域のゲート名は伏せる',
  S(`(() => {
    const panels = sailChartLayout(800, 240);
    const markers = sailChartBuildMarkers(panels, new Set([1]), false, id => id <= 1, { areaId: 1, x: 0, z: 0 }, no => no <= 2);
    const hasLocked = markers.some(m => m.kind === 'port' && m.stageNo >= 3);
    const g12 = markers.find(m => m.kind === 'gate' && m.areaId === 1 && m.toAreaId === 2);
    return hasLocked && markers.filter(m => m.kind === 'port' && m.stageNo >= 3).every(m => m.name === null) && markers.some(m => m.kind === 'port' && m.stageNo === 2) && g12.name === null;
  })()`) === true);
check('海図: 巨大生物の気配は開いている海域だけ出る',
  S(`(() => {
    const panels = sailChartLayout(800, 240);
    const markers = sailChartBuildMarkers(panels, new Set(), false, id => id <= 2, { areaId: 1, x: 0, z: 0 });
    const giants = markers.filter(m => m.kind === 'giant');
    return giants.length === 2 && giants.every(m => m.name === '巨大生物の気配')
      && sailChartTargetFromMarker(giants[0]) === null;
  })()`) === true);
check('海図: 渦潮は開いている海域だけ出て行き先にはならない (2026/12/10)',
  S(`(() => {
    const panels = sailChartLayout(800, 240);
    const markers = sailChartBuildMarkers(panels, new Set(), false, id => id <= 2, { areaId: 1, x: 0, z: 0 });
    const whirls = markers.filter(m => m.kind === 'whirlpool');
    return whirls.length === 6 && whirls.every(m => m.name === '渦潮' && m.areaId <= 2)
      && sailChartTargetFromMarker(whirls[0]) === null;
  })()`) === true);
check('海図: お宝の！は開いている海域の未取得分だけ出る',
  S(`(() => {
    const panels = sailChartLayout(800, 240);
    const markers = sailChartBuildMarkers(panels, new Set(), false, id => id <= 2, { areaId: 1, x: 0, z: 0 }, () => true, id => id === 't1a');
    const treasures = markers.filter(m => m.kind === 'treasure');
    return treasures.length === 3 && treasures.every(m => m.name === 'お宝の気配' && m.areaId <= 2)
      && sailChartTargetFromMarker(treasures[0]) === null;
  })()`) === true);
check('海図: ゲートの開閉が入る',
  S(`(() => {
    const panels = sailChartLayout(800, 240);
    const markers = sailChartBuildMarkers(panels, new Set(), false, id => id <= 2, { areaId: 1, x: 0, z: 0 });
    const g12 = markers.find(m => m.kind === 'gate' && m.areaId === 1 && m.toAreaId === 2);
    const g23 = markers.find(m => m.kind === 'gate' && m.areaId === 2 && m.toAreaId === 3);
    return g12.open === true && g23.open === false;
  })()`) === true);
check('海図: マーカーはパネルの中にある',
  S(`(() => {
    const panels = sailChartLayout(800, 240);
    const markers = sailChartBuildMarkers(panels, new Set(), true, () => true, { areaId: 1, x: 0, z: 0 });
    return markers.every(m => {
      const p = panels.find(pp => pp.areaId === m.areaId);
      return m.x >= p.x && m.x <= p.x + p.w && m.y >= p.y && m.y <= p.y + p.h;
    });
  })()`) === true);
check('海図: ？の島をタップしても名前は出ない',
  S(`(() => {
    const t = sailChartTargetFromMarker({ kind: 'port', areaId: 2, stageNo: 5, toAreaId: 0, name: null, visited: false, open: false, x: 0, y: 0, r: 8 });
    return t && t.name === '？？？の島';
  })()`) === true);
check('海図: 船マーカーは行き先にできない',
  S(`sailChartTargetFromMarker({ kind: 'ship', areaId: 1, stageNo: 0, toAreaId: 0, name: null, visited: false, open: false, x: 0, y: 0, r: 10 })`) === null);

/* ================= HUDの行き先案内 ================= */
const guidanceBase = (extra) => S(`sailHudGuidance(${extra})`);
check('HUD: 海図の行き先が最優先で、矢印と距離が出る',
  (() => {
    const g = guidanceBase(`0, 0, 0, 1,
      { kind: 'port', areaId: 1, stageNo: 2, toAreaId: 0, name: 'わがしのしま' },
      SAIL_PORTS, SAIL_GATES, id => id <= 2, no => no === 2, false, SAIL_HOME_DOCK`);
    return g.text.includes('わがしのしま') && /[↑↗→↘↓↙←↖]/.test(g.text) && g.text.includes('あと') && g.arrived === false;
  })());
check('HUD: 行き先に着いたら arrived',
  (() => {
    const g = guidanceBase(`146, -110, 0, 1,
      { kind: 'port', areaId: 1, stageNo: 2, toAreaId: 0, name: 'わがしのしま' },
      SAIL_PORTS, SAIL_GATES, id => id <= 2, () => true, false, SAIL_HOME_DOCK`);
    return g.arrived === true;
  })());
// 2026/12/10 実機指摘: 上陸確認は岸から13mで出る。HUDの「あと○m」と
// 到着表示が確認の出る距離と一致することを固定する (港2: 中心(146,-122)・半径15)
check('HUD: 岸から13mで到着表示になり「あと○m」が残らない (海図の行き先)',
  (() => {
    const g = guidanceBase(`174, -122, 0, 1,
      { kind: 'port', areaId: 1, stageNo: 2, toAreaId: 0, name: 'わがしのしま' },
      SAIL_PORTS, SAIL_GATES, id => id <= 2, () => true, false, SAIL_HOME_DOCK`);
    return g.arrived === true && g.text.includes('に着いた') && !g.text.includes('あと');
  })());
check('HUD: 岸から14mでは「あと14m」で未到着 (海図の行き先)',
  (() => {
    const g = guidanceBase(`175, -122, 0, 1,
      { kind: 'port', areaId: 1, stageNo: 2, toAreaId: 0, name: 'わがしのしま' },
      SAIL_PORTS, SAIL_GATES, id => id <= 2, () => true, false, SAIL_HOME_DOCK`);
    return g.arrived === false && g.text.includes('あと14m');
  })());
check('HUD: 岸から13mで到着表示になる (行き先なし・一番近い島)',
  (() => {
    const g = guidanceBase(`174, -122, 0, 1, null,
      SAIL_PORTS, SAIL_GATES, id => id <= 2, () => true, false, SAIL_HOME_DOCK`);
    return g.text.includes('わがしのしま') && g.text.includes('に着いた') && !g.text.includes('あと');
  })());
check('HUD: 岸から20mでは「あと20m」が出る (行き先なし)',
  (() => {
    const g = guidanceBase(`181, -122, 0, 1, null,
      SAIL_PORTS, SAIL_GATES, id => id <= 2, () => true, false, SAIL_HOME_DOCK`);
    return g.text.includes('あと20m');
  })());
check('HUD: 近い閉じたゲートは解放条件つきで知らせる',
  (() => {
    // ゲート 2→3 (1320,27) の手前 20m
    const g = guidanceBase(`1300, 27, 0, 2, null,
      SAIL_PORTS, SAIL_GATES, id => id <= 2, () => true, false, SAIL_HOME_DOCK`);
    return g.text.includes('🔒') && g.text.includes('あらなみ海へのゲート') && g.text.includes('ステージ7で開く');
  })());
check('HUD: 開いたゲートの方が島より近ければゲート案内',
  (() => {
    // ゲート 1→2 (320,-41) の近く。最寄りの島 (わがしのしま 146,-122) より近い
    const g = guidanceBase(`304, -41, 0, 1, null,
      SAIL_PORTS, SAIL_GATES, id => id <= 2, () => true, false, SAIL_HOME_DOCK`);
    return g.text.includes('🌊') && g.text.includes('うみかぜ海へのゲート');
  })());
check('HUD: 島の方が近ければ島案内 (発見済みの島は名前つき)',
  (() => {
    // ケーキのしま (-136,-99) の近く、発見済み
    const g = guidanceBase(`-126, -99, 0, 1, null,
      SAIL_PORTS, SAIL_GATES, id => id <= 2, no => no === 1, false, SAIL_HOME_DOCK`);
    return g.text.includes('ケーキのしま') && !g.text.includes('ゲート');
  })());
check('HUD: 未発見の島は名前を出さず「？？？の島」になる (2026/12/07 順次解放)',
  (() => {
    // ケーキのしま (-80,-58) の近く、未発見
    const g = guidanceBase(`-70, -58, 0, 1, null,
      SAIL_PORTS, SAIL_GATES, id => id <= 2, () => false, false, SAIL_HOME_DOCK`);
    return g.text.includes('？？？の島') && !g.text.includes('ケーキのしま');
  })());
check('HUD: ステージ11は姿が見えるまで案内に出ない',
  (() => {
    // ステージ11 (2096,54) のすぐそばでも、伏せている間は最寄り案内に出ない
    const g = guidanceBase(`2096, 40, 0, 3, null,
      SAIL_PORTS, SAIL_GATES, () => true, no => no !== 11, false, SAIL_HOME_DOCK`);
    return !g.text.includes('？？？') && !g.text.includes('2096');
  })());

/* ================= 配線の静的チェック ================= */
check('配線: 海図モーダルとキャンバスがある',
  indexHtml.includes('id="sea-chart-modal"') && indexHtml.includes('id="sea-chart-canvas"'));
check('配線: 海域解放のお知らせモーダルがある',
  indexHtml.includes('id="sea-area-notice-modal"') && indexHtml.includes('id="btn-sea-area-notice-chart"'));
check('配線: 航行HUDに海図ボタンがある', indexHtml.includes('id="btn-sail-chart"'));
check('配線: 島メニューに海図ボタンがある', indexHtml.includes('id="btn-open-sea-chart"'));
check('配線: 島メニューの解放条件に海図が登録されている',
  islandDex.includes("buttonId: 'btn-open-sea-chart', sectionId: 'common'"));
check('配線: ステージ解放で sailOnStageUnlocked が呼ばれる',
  battleCommands.includes('sailOnStageUnlocked'));
check('配線: セーブに announcedAreas がある', save.includes('announcedAreas?: number[]'));
check('配線: はじめからで船移動の状態も戻す',
  save.includes('restoreSailingSaveState({})'));
check('配線: sailing.ts が openSeaChart を公開している',
  sailing.includes('(window as any).openSeaChart = openSeaChart'));
check('配線: 開いたゲートの光の柱と閉じたゲートのバリアがある',
  sailing.includes('CylinderGeometry(1.5, 2.4, 15') && sailing.includes('CircleGeometry(4.3, 24)'));
check('配線: 閉じたゲートの案内は押し返されない距離で出す',
  sailing.includes('SAIL_GATE_NOTICE_RADIUS'));
check('配線: 海図のCSSがある', styleCss.includes('#sea-chart-box') && styleCss.includes('#btn-sail-chart'));
check('配線: あそびかたに海図とゲートの説明がある',
  indexHtml.includes('海図（メニューと航行中のボタン）') && indexHtml.includes('光の柱のゲート'));
check('配線: 海図を開いている間は上陸確認を出さない',
  /function sailMaybeShowPrompt\(\): void \{[\s\S]{0,200}if \(sailChartOpen\) \{ sailUpdatePromptButton\(null\); return; \}/.test(sailing));
check('配線: 海図を開くときに開いている上陸確認を閉じる',
  sailing.includes("closeConfirmDialog('sail-land')") && sailing.includes('sailPromptTarget = null;\n  openModal('));

console.log(`\n海域の目印と海図: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
