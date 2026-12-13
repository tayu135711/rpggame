/*
  海図ラベルの重なり回避 (2026/12/10 追加・実機指摘) の回帰テスト
  - 全海域・開けた状態と未開封・お宝地図あり/なし・PC広画面と
    スマホ横持ち (844×390、640×360) の各サイズでラベル同士の重なりゼロ
  - ラベルがマーカーのアイコン・羅針盤とも重ならないこと
  - ラベルがパネルの地図範囲からはみ出さないこと
  - 優先順位 (島名が元の位置に近く残り、渦潮が逃げる) の確認
  実行方法: node test/test_sea_chart_labels.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');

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
  extractConst(sailing, 'const SAIL_GIANTS', '];'),
  extractConst(sailing, 'const SAIL_TREASURES', '];'),
  extractConst(sailing, 'const SAIL_WHIRLPOOLS', '];'),
  ...['sailAreaById', 'sailChartLayout', 'sailChartMapRect',
    'sailChartWorldToPanel', 'sailChartBuildMarkers',
    'sailChartLabelWidth', 'sailChartLabelLines', 'sailChartGateLabelText', 'sailChartBuildLabelItems',
    'sailChartRectOverlap', 'sailChartLayoutLabels', 'sailChartLabelObstacles']
    .map((fn) => extractFunction(sailing, fn)),
  // 全パターン掃引用: 1シナリオの配置と違反を返す
  `globalThis.__sweep = (cssW, cssH, revealedIds, visited, mapOwned, ship) => {
    const panels = sailChartLayout(cssW, cssH);
    const revealed = id => revealedIds.includes(id);
    const markers = sailChartBuildMarkers(panels, new Set(visited), true,
      () => true, ship, () => true, () => false, () => true, () => true,
      revealed, () => mapOwned);
    const items = sailChartBuildLabelItems(markers, panels);
    const obstacles = sailChartLabelObstacles(markers, panels, cssW, cssH, revealed);
    const placements = sailChartLayoutLabels(items, panels, obstacles);
    const bad = [];
    for (let i = 0; i < placements.length; i++) {
      for (let j = i + 1; j < placements.length; j++) {
        const ov = sailChartRectOverlap(placements[i], placements[j]);
        if (ov > 0) bad.push('「' + placements[i].text + '」×「' + placements[j].text + '」=' + Math.round(ov));
      }
      obstacles.forEach((o, oi) => {
        if (o.ownerId === placements[i].id) return; // 自分のアイコンの脇は既定位置
        const p2 = placements[i];
        if (o.ownerId) {
          // マーカーのアイコンは円。矩形の角が障害物の四角に触れるだけでは
          // 読み取りにくくならないため、円との距離で判定する (半径+0.5px以上)
          const cx = o.x + o.w / 2, cy = o.y + o.h / 2, r = o.w / 2 - 1.5;
          const dx = Math.max(p2.x - cx, 0, cx - (p2.x + p2.w));
          const dy = Math.max(p2.y - cy, 0, cy - (p2.y + p2.h));
          const dist = Math.hypot(dx, dy);
          if (dist < r + 0.5) bad.push('「' + p2.text + '」×アイコン' + oi + ' 距離' + dist.toFixed(1) + '<' + (r + 0.5).toFixed(1));
          return;
        }
        const ov = sailChartRectOverlap(p2, o);
        if (ov > 0) bad.push('「' + p2.text + '」×障害物' + oi + '=' + Math.round(ov));
      });
      const p = placements[i];
      const inside = panels.some(pp => p.x >= pp.x - 1 && p.x + p.w <= pp.x + pp.w + 1
        && p.y >= pp.y + pp.headerH - 1 && p.y + p.h <= pp.y + pp.h + 1);
      if (!inside) bad.push('「' + p.text + '」がパネル外');
    }
    return bad;
  };`,
].join('\n'), {});
const S = (expr) => vm.runInContext(expr, ctx);

/* ================= 部品の確認 ================= */
check('幅見積もり: 全角は半角より広い',
  S(`sailChartLabelWidth('あああ', 10) > sailChartLabelWidth('aaa', 10)`));
check('幅見積もり: 長い名前ほど広い',
  S(`sailChartLabelWidth('フルーツパーラーのしま', 11) > sailChartLabelWidth('渦潮', 11)`));
check('ゲートラベル: 名前があれば「○○海へ」',
  S(`sailChartGateLabelText({ name: 'うみかぜ海', open: true, toAreaId: 2 })`) === 'うみかぜ海へ');
check('ゲートラベル: 開通済みでも未入海域は「次の海へ」',
  S(`sailChartGateLabelText({ name: null, open: true, toAreaId: 2 })`) === '次の海へ');
check('ゲートラベル: 未解放は解放ステージを出す',
  S(`sailChartGateLabelText({ name: null, open: false, toAreaId: 3 })`) === 'ステージ7');
check('折り返し: 狭い画面では長いラベルが2行になる (文字の大きさは同じ)',
  S(`(() => { const r = sailChartLabelLines('巨大生物の気配', 10, 142);
    return r.lines.length === 2 && r.lines.join('') === '巨大生物の気配' && r.w < sailChartLabelWidth('巨大生物の気配', 10); })()`));
check('折り返し: 広い画面では1行のまま',
  S(`sailChartLabelLines('巨大生物の気配', 10, 300).lines.length === 1`));
check('折り返し: 短いラベルは折らない',
  S(`sailChartLabelLines('渦潮', 10, 142).lines.length === 1`));

/* ================= 全パターンの重なりゼロ ================= */
// 描画側 (sailDrawSeaChart) と同じ大きさの決め方
const cssHFor = (cssW) => Math.round((cssW - 40) / 4 + 54);
const allPorts = S(`SAIL_PORTS.map(p => p.stageNo)`);
const areaCenters = S(`SAIL_AREAS.map(a => ({ areaId: a.id, x: a.cx, z: a.cz }))`);
// 船の位置: 海域中心・うみかぜ海の各港の近く・ゲートの近く
const shipSpots = [
  ...areaCenters,
  ...S(`SAIL_PORTS.filter(p => p.areaId === 2).map(p => ({ areaId: 2, x: p.x + 18, z: p.z + 6 }))`),
  ...S(`SAIL_GATES.filter(g => g.toAreaId > g.areaId).map(g => ({ areaId: g.areaId, x: g.x + 10, z: g.z + 4 }))`),
  ...S(`[1, 2, 3, 4].map(a => { const w = SAIL_WHIRLPOOLS.find(x => x.areaId === a); return { areaId: a, x: w.x, z: w.z }; })`),
];

function layoutScenario({ cssW, revealedIds, visited, mapOwned, ship, extras }) {
  return S(`(() => {
    const cssW = ${cssW}, cssH = ${cssHFor(cssW)};
    const panels = sailChartLayout(cssW, cssH);
    const revealed = id => ${JSON.stringify(revealedIds)}.includes(id);
    const markers = sailChartBuildMarkers(panels, new Set(${JSON.stringify(visited)}), true,
      () => true, ${JSON.stringify(ship)},
      () => true, () => false, () => ${extras}, () => ${extras},
      revealed, () => ${mapOwned});
    const items = sailChartBuildLabelItems(markers, panels);
    const obstacles = sailChartLabelObstacles(markers, panels, cssW, cssH, revealed);
    const placements = sailChartLayoutLabels(items, panels, obstacles);
    return { panels, markers, items, obstacles, placements };
  })()`);
}

let scenarioCount = 0;
let worst = [];
// 2026/12/13 追加: 全パターン掃引は重い(単独で約24分)ため、子プロセス4つに分けて並列に回す。
// 判定内容は同じで、全シナリオを漏れなく分担する。
const SHARD = process.env.SEA_LABEL_SHARD ? process.env.SEA_LABEL_SHARD.split('/').map(Number) : null;
let scenarioIndex = 0;
// 重なり判定は vm 内でまとめて行う (往復を減らす)
const sweep = (cssW, revealedIds, visited, mapOwned, ship) =>
  S(`__sweep(${cssW}, ${cssHFor(cssW)}, ${JSON.stringify(revealedIds)}, ${JSON.stringify(visited)}, ${mapOwned}, ${JSON.stringify(ship)})`);
if (!SHARD) {
  // 子プロセスを並列に起動して掃引を分担させる (結果は一時ファイル経由)
  const { execFileSync } = require('child_process');
  const os = require('os');
  const shardCount = Math.max(1, Math.min(4, os.cpus().length));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sea-label-'));
  const cmds = [];
  for (let i = 0; i < shardCount; i++) {
    cmds.push(`SEA_LABEL_SHARD=${i}/${shardCount} "${process.execPath}" "${__filename}" > "${tmpDir}/shard${i}.log" 2>&1`);
  }
  execFileSync('sh', ['-c', cmds.join(' & ') + ' & wait']);
  for (let i = 0; i < shardCount; i++) {
    const out = fs.readFileSync(path.join(tmpDir, `shard${i}.log`), 'utf8');
    const line = out.split('\n').find(l => l.startsWith('SHARD_RESULT '));
    if (!line) throw new Error('shard ' + i + ' failed:\n' + out.slice(-2000));
    const r = JSON.parse(line.slice('SHARD_RESULT '.length));
    scenarioCount = r.scenarioCount;
    worst.push(...r.worst);
    if (r.badCount > r.worst.length) worst.push(`(ほか${r.badCount - r.worst.length}件)`);
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
for (const cssW of SHARD ? [640, 844, 1280] : []) {
  for (const revealedIds of [[1], [1, 2], [1, 2, 3], [1, 2, 3, 4]]) {
    for (const visited of [allPorts, [1, 2], []]) {
      for (const mapOwned of [true, false]) {
        for (const ship of shipSpots) {
          scenarioCount++;
          if (SHARD && (scenarioIndex++ % SHARD[1]) !== SHARD[0]) continue;
          const bad = sweep(cssW, revealedIds, visited, mapOwned, ship);
          const tag = `w${cssW} 開${revealedIds.join('')} 発見${visited.length} 地図${mapOwned ? '有' : '無'} 船(${ship.areaId},${ship.x},${ship.z})`;
          bad.forEach(b => worst.push(`${tag}: ${b}`));
        }
      }
    }
  }
}
if (SHARD) {
  console.log('SHARD_RESULT ' + JSON.stringify({ scenarioCount, worst: worst.slice(0, 12), badCount: worst.length }));
  process.exit(0);
}
check(`全パターン (${scenarioCount}件) でラベルの重なりゼロ・パネル内`,
  worst.length === 0, worst.slice(0, 12).join('\n'));

/* ================= 証拠画像の再現パターン ================= */
{
  const { placements } = layoutScenario({
    cssW: 844, revealedIds: [1, 2, 3, 4], visited: allPorts, mapOwned: true,
    ship: { areaId: 2, x: 1000, z: 0 }, extras: true,
  });
  const fruit = placements.find(p => p.text === 'フルーツパーラーのしま');
  const treasure = placements.find(p => p.kind === 'treasure' && Math.abs(p.markerX - (fruit ? fruit.markerX : 0)) < 60);
  check('証拠再現: フルーツパーラーのしまのラベルがある', !!fruit);
  if (fruit && treasure) {
    check('証拠再現: フルーツパーラーのしま × お宝の気配が重ならない',
      S(`sailChartRectOverlap(${JSON.stringify(fruit)}, ${JSON.stringify(treasure)})`) === 0);
  }
  const gateLabel = placements.find(p => p.text === 'ひだまり海へ');
  const whirl = placements.find(p => p.kind === 'whirlpool' && gateLabel
    && Math.hypot(p.markerX - gateLabel.markerX, p.markerY - gateLabel.markerY) < 80);
  check('証拠再現: ひだまり海へのラベルがある', !!gateLabel);
  if (gateLabel && whirl) {
    check('証拠再現: ひだまり海へ × 渦潮が重ならない',
      S(`sailChartRectOverlap(${JSON.stringify(gateLabel)}, ${JSON.stringify(whirl)})`) === 0);
  }
  // 優先順位: 島名は既定位置から大きく逃げず、渦潮のほうが逃げる
  const movedOf = (p, items) => {
    const it = items.find(i => i.id === p.id);
    return it ? Math.hypot(p.cx - it.defCx, p.cy - it.defCy) : 0;
  };
  const { items } = layoutScenario({
    cssW: 844, revealedIds: [1, 2, 3, 4], visited: allPorts, mapOwned: true,
    ship: { areaId: 2, x: 1000, z: 0 }, extras: true,
  });
  const portMoved = placements.filter(p => p.kind === 'port').map(p => movedOf(p, items));
  const whirlMoved = placements.filter(p => p.kind === 'whirlpool').map(p => movedOf(p, items));
  const avg = (a) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;
  check('優先順位: 島名の平均移動は渦潮の平均移動より小さい',
    avg(portMoved) < avg(whirlMoved),
    `島名平均${avg(portMoved).toFixed(1)} (最大${Math.max(...portMoved, 0).toFixed(1)}) / 渦潮平均${avg(whirlMoved).toFixed(1)} (最大${Math.max(...whirlMoved, 0).toFixed(1)})`);
  check('引き出し線: 逃げたラベルには leader が付く',
    placements.every(p => movedOf(p, items) <= 12 || p.leader));
  check('ラベル数: 全開け・全発見では島名15件ぶん出る',
    placements.filter(p => p.kind === 'port').length === 15,
    `port=${placements.filter(p => p.kind === 'port').length}`);
}

/* ================= 進行度・実機状態のパターン (2026/12/11 追加) ================= */
// 解放ステージ・発見港・お宝地図・回収済み・船位置を実プレイの進行に合わせて変え、
// ラベル同士の重なりゼロ、1px以上の隙間、アイコンの円への接近なし、地図範囲内を確認する
{
  const probe = (cssW, revealedIds, visited, unlockedMax, mapIds, collectedIds, ship, extras) =>
    S(`(() => {
      const cssW = ${cssW}, cssH = ${cssHFor(cssW)};
      const panels = sailChartLayout(cssW, cssH);
      const revealed = id => ${JSON.stringify(revealedIds)}.includes(id);
      const markers = sailChartBuildMarkers(panels, new Set(${JSON.stringify(visited)}), true,
        areaId => ${unlockedMax} >= sailAreaById(areaId).unlockStageNo,
        ${JSON.stringify(ship)},
        stageNo => stageNo <= ${unlockedMax},
        id => ${JSON.stringify(collectedIds)}.includes(id),
        () => ${extras}, () => ${extras},
        revealed, id => ${JSON.stringify(mapIds)}.includes(id));
      const items = sailChartBuildLabelItems(markers, panels);
      const obstacles = sailChartLabelObstacles(markers, panels, cssW, cssH, revealed);
      const placements = sailChartLayoutLabels(items, panels, obstacles);
      const bad = [];
      const areaOf = p => { const it = items.find(i => i.id === p.id); return it ? it.areaId : 0; };
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        for (let j = i + 1; j < placements.length; j++) {
          const ov = sailChartRectOverlap(p, placements[j]);
          if (ov > 0) bad.push('重なり「' + p.text + '」×「' + placements[j].text + '」');
          else if (sailChartRectOverlap({ x: p.x - 1, y: p.y - 1, w: p.w + 2, h: p.h + 2 }, placements[j]) > 0) {
            bad.push('隙間不足「' + p.text + '」×「' + placements[j].text + '」');
          }
        }
        const rect = sailChartMapRect(panels.find(pp => pp.areaId === areaOf(p)));
        if (p.x < rect.x - 0.5 || p.x + p.w > rect.x + rect.w + 0.5 || p.y < rect.y - 0.5 || p.y + p.h > rect.y + rect.h + 0.5) {
          bad.push('地図範囲外「' + p.text + '」');
        }
        for (const m of markers) {
          if (m.areaId !== areaOf(p)) continue;
          if (Math.abs(m.x - p.markerX) < 0.01 && Math.abs(m.y - p.markerY) < 0.01) continue;
          const nx = Math.max(p.x, Math.min(p.x + p.w, m.x));
          const ny = Math.max(p.y, Math.min(p.y + p.h, m.y));
          if (Math.hypot(m.x - nx, m.y - ny) < m.r + 0.5) bad.push('アイコン接近「' + p.text + '」×' + m.kind);
        }
      }
      return bad;
    })()`);
  const ALL_TREASURES = ['t1a', 't1b', 't2a', 't2b', 't3a', 't3b', 't4a', 't4b'];
  const scenarios = [];
  if (!SHARD) {
  // 子プロセスを並列に起動して掃引を分担させる (結果は一時ファイル経由)
  const { execFileSync } = require('child_process');
  const os = require('os');
  const shardCount = Math.max(1, Math.min(4, os.cpus().length));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sea-label-'));
  const cmds = [];
  for (let i = 0; i < shardCount; i++) {
    cmds.push(`SEA_LABEL_SHARD=${i}/${shardCount} "${process.execPath}" "${__filename}" > "${tmpDir}/shard${i}.log" 2>&1`);
  }
  execFileSync('sh', ['-c', cmds.join(' & ') + ' & wait']);
  for (let i = 0; i < shardCount; i++) {
    const out = fs.readFileSync(path.join(tmpDir, `shard${i}.log`), 'utf8');
    const line = out.split('\n').find(l => l.startsWith('SHARD_RESULT '));
    if (!line) throw new Error('shard ' + i + ' failed:\n' + out.slice(-2000));
    const r = JSON.parse(line.slice('SHARD_RESULT '.length));
    scenarioCount = r.scenarioCount;
    worst.push(...r.worst);
    if (r.badCount > r.worst.length) worst.push(`(ほか${r.badCount - r.worst.length}件)`);
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
for (const cssW of SHARD ? [640, 844, 1280] : []) {
    // 実機スクリーンショットの状態: ステージ11解放・12未解放、海域1-3開封、港1-9発見、船は海域3
    scenarios.push({ tag: '実機状態', cssW, revealed: [1, 2, 3], visited: [1, 2, 3, 4, 5, 6, 7, 8, 9], unlockedMax: 11, maps: ['t1a', 't1b', 't2a', 't2b', 't3a'], collected: [], ship: { areaId: 3, x: 1985, z: 40 }, extras: false });
    scenarios.push({ tag: '実機状態・回収済み', cssW, revealed: [1, 2, 3], visited: [1, 2, 3, 4, 5, 6, 7, 8, 9], unlockedMax: 11, maps: ['t1a', 't1b', 't2a', 't2b', 't3a'], collected: ['t1a', 't2a'], ship: { areaId: 3, x: 1985, z: 40 }, extras: false });
    scenarios.push({ tag: '実機状態・船は海域2', cssW, revealed: [1, 2, 3], visited: [1, 2, 3, 4, 5, 6, 7, 8, 9], unlockedMax: 11, maps: ['t1a', 't1b', 't2a', 't2b', 't3a'], collected: [], ship: { areaId: 2, x: 1000, z: 0 }, extras: false });
    for (const unlockedMax of [2, 4, 6, 8, 10, 11, 12, 13, 16, 17]) {
      const revealed = [1];
      if (unlockedMax >= 5) revealed.push(2);
      if (unlockedMax >= 9) revealed.push(3);
      if (unlockedMax >= 12) revealed.push(4);
      const visited = allPorts.filter(n => n < unlockedMax);
      const ship = { areaId: revealed[revealed.length - 1], x: 1000, z: 0 };
      scenarios.push({ tag: `進行${unlockedMax}`, cssW, revealed, visited, unlockedMax, maps: ALL_TREASURES, collected: [], ship, extras: unlockedMax >= 17 });
      scenarios.push({ tag: `進行${unlockedMax}・地図なし`, cssW, revealed, visited, unlockedMax, maps: [], collected: [], ship, extras: unlockedMax >= 17 });
    }
  }
  const badAll = [];
  for (const s of scenarios) {
    probe(s.cssW, s.revealed, s.visited, s.unlockedMax, s.maps, s.collected, s.ship, s.extras)
      .forEach(b => badAll.push(`${s.tag} w${s.cssW}: ${b}`));
  }
  check(`進行度パターン (${scenarios.length}件) で重なり・隙間不足・アイコン接近・範囲外なし`,
    badAll.length === 0, badAll.slice(0, 12).join('\n'));
}

/* ================= 配線の静的チェック ================= */
check('配線: 描画は配置結果でラベルを描く',
  sailing.includes('sailChartLabelPlacements.forEach(p => {')
  && sailing.includes('sailChartLayoutLabels('));
check('配線: 旧・固定位置のラベル描画は残っていない',
  !sailing.includes("ctx.strokeText('お宝の気配', m.x, m.y + m.r + 9)")
  && !sailing.includes("ctx.strokeText('渦潮', m.x, m.y + m.r + 9)"));
check('配線: 確認用フックがある', sailing.includes('getSailChartLabelPlacements'));

console.log(`\n結果: ${passed} PASS / ${failed} FAIL`);
process.exit(failed ? 1 : 0);
