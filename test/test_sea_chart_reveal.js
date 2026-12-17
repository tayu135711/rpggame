/*
  海図の段階開示 (2026/12/10 追加) の回帰テスト
  - 開けた海域の補完 (旧セーブ: 発見済み港・解放お知らせ・入った記録から到達済み海域が開く)
  - 未開海域の海図モデルに海域名・島名・マーカーが含まれないこと (名前漏れのデータ固定)
  - 開けた海域では島と名前が出ること、ゲートの行き先名は入るまで伏せること
  - 配線の静的チェック (セーブ保存・復元・めくる演出・海域名の文字サイズ)
  実行方法: node test/test_sea_chart_reveal.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const save = read('js/save.ts');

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
  extractConst(sailing, 'const SAIL_GATE_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_GIANTS', '];'),
  extractConst(sailing, 'const SAIL_TREASURES', '];'),
  extractConst(sailing, 'const SAIL_WHIRLPOOLS', '];'),
  ...['sailAreaById', 'sailCompleteRevealedAreas', 'sailNextGateToward',
    'sailChartTargetPoint', 'sailChartLayout', 'sailChartMapRect',
    'sailChartWorldToPanel', 'sailChartBuildMarkers', 'sailChartTargetFromMarker']
    .map((fn) => extractFunction(sailing, fn)),
].join('\n'), {});
const S = (expr) => vm.runInContext(expr, ctx);

/* ================= 開けた海域の補完 ================= */
check('補完: 何もない旧セーブは第1海域だけ開く',
  S(`[...sailCompleteRevealedAreas(undefined, new Set(), new Set([1]), [], SAIL_PORTS, [1,2,3,4])].join(',')`) === '1');
check('補完: 発見済み港の海域が開く (ステージ3発見で第2海域)',
  S(`[...sailCompleteRevealedAreas(undefined, new Set([1, 2, 3]), new Set([1]), [], SAIL_PORTS, [1,2,3,4])].sort().join(',')`) === '1,2');
check('補完: 解放お知らせ済みの海域が開く',
  S(`[...sailCompleteRevealedAreas(undefined, new Set([1]), new Set([1, 2, 3]), [], SAIL_PORTS, [1,2,3,4])].sort().join(',')`) === '1,2,3');
check('補完: 入った記録 (areaSeen) の海域が開く (上陸しなくても)',
  S(`[...sailCompleteRevealedAreas(undefined, new Set([1]), new Set([1]), [2], SAIL_PORTS, [1,2,3,4])].sort().join(',')`) === '1,2');
check('補完: セーブの revealedAreas はそのまま残る',
  S(`[...sailCompleteRevealedAreas([1, 4], new Set(), new Set([1]), [], SAIL_PORTS, [1,2,3,4])].sort().join(',')`) === '1,4');
check('補完: 不正な値は捨てる',
  S(`[...sailCompleteRevealedAreas([0, 5, 'x', 2.7], new Set(), new Set([1]), [], SAIL_PORTS, [1,2,3,4])].sort().join(',')`) === '1,2');
check('補完: 進行度由来 (クリア済み港が visitedPorts に入る前提) で第3海域まで開く',
  S(`[...sailCompleteRevealedAreas(undefined, new Set([1,2,3,4,5,6,7]), new Set([1,2]), [], SAIL_PORTS, [1,2,3,4])].sort().join(',')`) === '1,2,3');

/* ================= 名前漏れ (海図モデル) ================= */
const buildMarkers = (revealedExpr) => S(`(() => {
  const panels = sailChartLayout(800, 240);
  const markers = sailChartBuildMarkers(panels, new Set([1, 2]), false,
    () => true, { areaId: 1, x: 0, z: 0 },
    () => true, () => false, () => true, () => true,
    ${revealedExpr});
  return markers;
})()`);

{
  const markers = buildMarkers('id => id === 1');
  const json = JSON.stringify(markers);
  const areaNames = S(`SAIL_AREAS.filter(a => a.id > 1).map(a => a.name)`);
  const portNames = S(`SAIL_PORTS.filter(p => p.areaId > 1).map(p => p.name)`);
  check('名前漏れ: 第1海域だけ開けた状態では他海域のマーカーが無い',
    markers.every(m => m.areaId === 1), JSON.stringify(markers.map(m => [m.kind, m.areaId])));
  check('名前漏れ: 海図モデルに未開海域の海域名が含まれない',
    areaNames.every(n => !json.includes(n)), areaNames.filter(n => json.includes(n)).join(','));
  check('名前漏れ: 海図モデルに未開海域の島名が含まれない',
    portNames.every(n => !json.includes(n)), portNames.filter(n => json.includes(n)).join(','));
  const gate12 = markers.find(m => m.kind === 'gate' && m.areaId === 1 && m.toAreaId === 2);
  check('名前漏れ: 第2海域へのゲートは出るが名前は伏せる',
    !!gate12 && gate12.name === null && gate12.open === true);
  check('名前漏れ: ゲートの行き先名も伏せる',
    S(`sailChartTargetFromMarker(${JSON.stringify(gate12)}).name`) === '次の海へのゲート');
  check('名前漏れ: HUD案内のゲート名も伏せる',
    S(`sailChartTargetPoint({ kind: 'port', areaId: 2, stageNo: 3, toAreaId: 0, name: '？？？の島' }, 1, SAIL_PORTS, SAIL_GATES, SAIL_HOME_DOCK, id => id === 1).name`) === '次の海へのゲート');
  check('開けた海域: 第1海域の港と拠点と船は出る',
    markers.some(m => m.kind === 'home') && markers.some(m => m.kind === 'ship')
    && markers.some(m => m.kind === 'port' && m.stageNo === 1));
}

{
  const markers = buildMarkers('id => id <= 2');
  check('開けた海域: 第2海域まで開けると第2海域の島が出る',
    markers.some(m => m.kind === 'port' && m.areaId === 2));
  check('開けた海域: 第3・4海域のマーカーはまだ無い',
    markers.every(m => m.areaId <= 2));
  const gate23 = markers.find(m => m.kind === 'gate' && m.areaId === 2 && m.toAreaId === 3);
  check('開けた海域: 第3海域へのゲート名は伏せたまま',
    !!gate23 && gate23.name === null);
  const gate21 = markers.find(m => m.kind === 'gate' && m.areaId === 2 && m.toAreaId === 1);
  check('開けた海域: 開けた海域へのゲート名は出る',
    !!gate21 && gate21.name === 'ひだまり海');
  check('開けた海域: 渦潮・お宝・巨大生物は開けた海域だけ',
    markers.filter(m => ['whirlpool', 'treasure', 'giant'].includes(m.kind)).every(m => m.areaId <= 2)
    && markers.some(m => m.kind === 'whirlpool' && m.areaId === 2));
}

{
  const markers = buildMarkers('() => true');
  check('全開: 謎のゲートと無限の島は第4海域が開けてから',
    markers.some(m => m.kind === 'bossRush') && markers.some(m => m.kind === 'infinite'));
  const markers2 = buildMarkers('id => id <= 3');
  check('全開: 第4海域が未開なら謎のゲートと無限の島は出ない',
    !markers2.some(m => m.kind === 'bossRush') && !markers2.some(m => m.kind === 'infinite'));
}

/* ================= レイアウト (海域名の読みやすさ) ================= */
check('レイアウト: ヘッダーは30px (海域名を大きく)',
  S('sailChartLayout(640, 200)[0].headerH') === 30);

/* ================= 配線の静的チェック ================= */
check('配線: セーブに revealedAreas を保存する',
  sailing.includes('revealedAreas: Array.from(sailRevealedAreas)'));
check('配線: 復元で補完関数を使う',
  sailing.includes('sailRevealedAreas = sailCompleteRevealedAreas('));
check('配線: ゲート通過で開ける',
  sailing.includes('sailMarkAreaRevealed(sailCurrentAreaId);'));
check('配線: 港の発見で開ける',
  /function markSailPortVisited[\s\S]{0,400}sailMarkAreaRevealed\(port\.areaId\)/.test(sailing));
// ループ13: めくる演出の経過は実時間ではなく縦持ち中は進まない積算へ変更(800msは不変)。
check('配線: めくる演出 (約0.26秒・境目ぼかし) がある',
  sailing.includes('chartElapsedMs / 260') && sailing.includes('sailChartAnimAreas'));
check('配線: 未開パネルは「？」表示',
  sailing.includes("ctx.fillText(revealed ? area.name : '？'"));
check('配線: 海域名はパネル幅で文字を大きくする',
  sailing.includes('panel.w * 0.11'));
check('配線: save.ts の型に revealedAreas がある',
  save.includes('revealedAreas?: number[]'));
check('配線: 検証用に開けた海域を公開する',
  sailing.includes('getSailRevealedAreas'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
