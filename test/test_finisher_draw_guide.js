/*
  魔法のフォーク「なぞり」案内線の字形テスト (2026/12/11 追加、2026/12/17「の」→「ん」変更)
   ・案内線が字形に合う経路になっている(分かりにくい「の」はなぞりやすい「ん」へ変更)
   ・案内線は点を通るなめらかな曲線で描かれる(直線つなぎの多角形にならない)
   ・判定の許容幅・成功条件・ボーナス倍率は従来どおり(案内線の修正で難易度を変えない)
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

const ui = read('js/battle-ui.ts');
const start = ui.indexOf('const FINISHER_DRAW_PROMPTS');
const body = ui.slice(start, ui.indexOf('] as const;', start));
const prompts = [...body.matchAll(/char: '(.)', points: \[(.*)\] \}/g)].map(m => ({
  char: m[1],
  points: [...m[2].matchAll(/\[([\d.]+), ([\d.]+)\]/g)].map(p => [parseFloat(p[1]), parseFloat(p[2])]),
}));

console.log('\n[finisher-guide] 案内線の字形');
check('なぞり対象は7文字(く・し・つ・へ・て・ん・ろ)',
  prompts.map(p => p.char).join('') === 'くしつへてんろ',
  '実際: ' + prompts.map(p => p.char).join(''));
check('全文字で点が6つ以上ある(曲線を形づくるのに足りる)',
  prompts.every(p => p.points.length >= 6),
  prompts.map(p => `${p.char}:${p.points.length}`).join(' '));
check('全ての点が枠の内側(0.15〜0.85)にある',
  prompts.every(p => p.points.every(([x, y]) => x >= 0.15 && x <= 0.85 && y >= 0.15 && y <= 0.85)));

// 線分同士の交差判定(「の」の渦巻きは外側の線と内側の線が交差する)
function segIntersect(a, b, c, d) {
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}
function selfIntersects(points) {
  for (let i = 0; i + 1 < points.length; i++) {
    for (let j = i + 2; j + 1 < points.length; j++) {
      if (segIntersect(points[i], points[i + 1], points[j], points[j + 1])) return true;
    }
  }
  return false;
}
// 中心のまわりを何回転するか(渦巻きは1回転を超えて巻き込む)
function windingTurns(points) {
  const cx = points.reduce((s, p) => s + p[0], 0) / points.length;
  const cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a1 = Math.atan2(points[i - 1][1] - cy, points[i - 1][0] - cx);
    const a2 = Math.atan2(points[i][1] - cy, points[i][0] - cx);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    total += d;
  }
  return Math.abs(total) / (2 * Math.PI);
}
const nn = prompts.find(p => p.char === 'ん');
check('「ん」は上から左下へ斜めに下り、下で曲がって右上へはねる',
  !!nn && nn.points[0][1] < 0.25 && nn.points[0][0] > 0.5
  && Math.min(...nn.points.map(q => q[0])) < 0.4
  && Math.max(...nn.points.map(q => q[1])) > 0.7
  && nn.points[nn.points.length - 1][0] > 0.65
  && nn.points[nn.points.length - 1][1] < 0.55,
  nn ? `始点=${nn.points[0]} 終点=${nn.points[nn.points.length - 1]}` : '「ん」が無い');
check('なぞり対象に「の」は含まれない(字形が分かりにくいため外した)',
  !prompts.some(p => p.char === 'の'));
check('「ろ」は斜め線の先(左寄り)から下の輪へ戻り、左下で終わる(3の横線にしない)',
  (() => {
    const p = prompts.find(x => x.char === 'ろ');
    if (!p) return false;
    const tipIdx = p.points.findIndex((q, i) => i >= 3 && q[0] < 0.35 && q[1] > 0.5 && q[1] < 0.65);
    const end = p.points[p.points.length - 1];
    return tipIdx >= 3 && p.points[tipIdx + 1][0] > p.points[tipIdx][0]
      && p.points[tipIdx + 1][1] < p.points[tipIdx][1]
      && end[0] < 0.4 && end[1] > 0.65;
  })());
check('「て」は横棒の右端から左下へ曲がり、右上へはねて終わる',
  (() => {
    const p = prompts.find(x => x.char === 'て');
    if (!p) return false;
    const end = p.points[p.points.length - 1];
    const bottom = Math.max(...p.points.map(q => q[1]));
    return p.points[2][0] > 0.65 && bottom > 0.7 && end[0] > 0.65 && end[1] < bottom - 0.1;
  })());
check('全文字で線が交差しない(一筆の字形どおり)',
  prompts.every(p => !selfIntersects(p.points)),
  prompts.filter(p => selfIntersects(p.points)).map(p => p.char).join(' '));

// 始点→終点の向きが字形と合う(筆順の入口と出口)
const dirOf = (p) => {
  const [sx, sy] = p.points[0], [ex, ey] = p.points[p.points.length - 1];
  return { dx: ex - sx, dy: ey - sy };
};
check('「し」は上から下へ進み、最後は右上へはねる',
  (() => { const p = prompts.find(x => x.char === 'し'); const d = dirOf(p); return d.dy > 0.3 && p.points[p.points.length - 1][1] < p.points[p.points.length - 2][1]; })());
check('「つ」は左上から始まり、左下で終わる(開いた輪)',
  (() => { const p = prompts.find(x => x.char === 'つ'); return p.points[0][0] < 0.4 && p.points[p.points.length - 1][0] < 0.4 && p.points[p.points.length - 1][1] > 0.6; })());
check('「へ」は左下→山→右下の形',
  (() => { const p = prompts.find(x => x.char === 'へ'); const top = Math.min(...p.points.map(q => q[1])); return p.points[0][1] > 0.6 && p.points[p.points.length - 1][1] > 0.6 && top < 0.35; })());

check('なぞりキャンバスはスマホ横持ちの高さでも画面内に収まる(高さ基準の上限あり)',
  /#finisher-draw-canvas \{[^}]*width: min\(82%, 360px, 62vh\)/.test(read('css/style.css')));

console.log('\n[finisher-guide] 描画と判定の配線');
check('案内線は曲線(bezierCurveTo)で描かれ、直線つなぎ(lineTo)が残っていない',
  /guidePoints\.forEach/.test(ui) && /ctx\.bezierCurveTo\(cp1x, cp1y, cp2x, cp2y, p\.x, p\.y\)/.test(ui)
  && !/guidePoints\.forEach\(\(p, i\) => i === 0 \? ctx\.moveTo\(p\.x, p\.y\) : ctx\.lineTo\(p\.x, p\.y\)\)/.test(ui));
check('判定のアンカー・始終点・ガイド長は案内線と同じ guidePoints から来ている',
  /const guidePoints = prompt\.points\.map/.test(ui)
  && /guidePoints\.filter\(p => nearestGuideDistance\(p\) <= guideRadius\)/.test(ui)
  && /const startGuide = guidePoints\[0\]/.test(ui)
  && /guideLength \+= Math\.hypot\(guidePoints\[i\]/.test(ui));
check('判定の許容幅・成功条件は従来どおり(半径0.22・通過率0.55/0.8・長さ0.45)',
  /Math\.min\(canvas!\.width, canvas!\.height\) \* 0\.22/.test(ui)
  && /anchorHitRatio >= 0\.55 && \(endpointHit \|\| anchorHitRatio >= 0\.8\)/.test(ui)
  && /drawnLength >= guideLength \* 0\.45/.test(ui)
  && /anchorHitRatio >= 0\.8 && endpointHit/.test(ui));
check('ボーナス倍率は従来どおり(1.0 / 1.15 / 1.4)',
  /bonusMult: 1\.0/.test(ui) && /bonusMult: 1\.15/.test(ui) && /bonusMult: 1\.4/.test(ui));

console.log(`\n結果: ${passed} PASS / ${failed} FAIL`);
process.exit(failed ? 1 : 0);
