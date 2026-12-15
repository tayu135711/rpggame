// モーション点検ループ33(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const strip = (src) => stripTypeScriptTypes(src);
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '[\\s\\S]*?\\n\\}'));
  return m ? m[0] : null;
}
function loadFns(src, names) {
  const parts = names.map((n) => extractFn(src, n));
  if (parts.some((p) => !p)) return null;
  return new Function(strip(parts.join('\n'))
    + '; return {' + names.join(',') + '};')();
}

const gen = read('js/maze-generate.ts');
const sail = read('js/sailing.ts');
const css = read('css/style.css');

// 1 壁ミミック剥がれ: 高さ2.5の壁が0.35沈んだ姿で二値消失していた
{
  const fns = loadFns(gen, ['wallMimicPeelSinkY']);
  let ok = !!fns;
  if (ok) {
    const y = fns.wallMimicPeelSinkY;
    // 前半は従来(-eased*0.35)どおり、終端は床下(-2.65)
    ok = y(0) === 0 && Math.abs(y(0.5) - (-0.175)) < 1e-9
      && Math.abs(y(1) - (-2.65)) < 1e-9
      && y(-1) === 0 && Math.abs(y(2) - (-2.65)) < 1e-9
      // 壁の上端(2.5)が終端で床下、単調に沈む
      && 2.5 + y(1) < 0
      && y(0.25) > y(0.5) && y(0.5) > y(0.75) && y(0.75) > y(1);
  }
  check('1a 剥がれ沈み込みの数値(前半従来・終端床下)', ok);
  check('1b 剥がれ更新が包絡を使い、長さ・判定は従来どおり',
    gen.includes('m.group.position.y = wallMimicPeelSinkY(p);')
    && gen.includes('(m.peelT ?? 0) + Math.max(0, Math.min(dt, 0.1)) / ENEMY_SPAWN_RISE_SEC')
    && !gen.includes('m.group.position.y = -eased * 0.35;'));
}

// 2 食べ物の雨・着地退場: 横0.6/縦0.1倍の姿で破棄されていた
{
  const fns = loadFns(gen, ['foodRainDropLandScale01']);
  let ok = !!fns;
  if (ok) {
    const sc = fns.foodRainDropLandScale01;
    const mid = sc(0.5), end = sc(1), start = sc(0);
    // 前半は従来の潰れ方(0.5で横0.8/縦0.55)、終端はほぼ0
    ok = start.xz === 1 && start.y === 1
      && Math.abs(mid.xz - 0.8) < 1e-9 && Math.abs(mid.y - 0.55) < 1e-9
      && end.xz === 0.001 && end.y === 0.001;
  }
  check('2a 着地退場の大きさ(前半従来・終端ほぼ0)', ok);
  check('2b 着地退場が包絡を使い、長さ0.3秒は不変',
    gen.includes('const landScale = foodRainDropLandScale01(p);')
    && gen.includes('const FOOD_RAIN_DROP_EXIT_SEC = 0.3;')
    && !gen.includes('exit.mesh.scale.set(1 - p * 0.4'));
}

// 3 敵船の沈没・離脱: 帆が残ったまま/等倍のまま二値消失していた
{
  const fns = loadFns(sail, ['sailEnemyShipSinkY', 'sailEnemyShipLeaveScale01']);
  let ok = !!fns;
  if (ok) {
    const sink = fns.sailEnemyShipSinkY;
    const leave = fns.sailEnemyShipLeaveScale01;
    // 前半は従来(-2.4t)、終端は通常-3.8(旗3.55が水面下)・大型-6.2(約6.0が水面下)
    ok = sink(0, false) === 0 && Math.abs(sink(0.5, false) - (-1.2)) < 1e-9
      && Math.abs(sink(1, false) - (-3.8)) < 1e-9
      && Math.abs(sink(1, true) - (-6.2)) < 1e-9
      && 3.55 + sink(1, false) < 0 && 3.55 * 1.68 + sink(1, true) < 0
      // 離脱は4.8秒まで等倍、6秒でほぼ0
      && leave(0) === 1 && leave(4.8) === 1
      && Math.abs(leave(5.4) - 0.5) < 1e-9 && leave(6) === 0.001;
  }
  check('3a 沈没・離脱包絡の数値(前半従来・終端水面下/ほぼ0)', ok);
  check('3b 沈没・離脱が包絡を使い、再出現で大きさを戻す',
    sail.includes('ship.mesh.position.y = sailEnemyShipSinkY(t, !!ship.def.big);')
    && sail.includes('sailEnemyShipLeaveScale01(elapsed)')
    && sail.includes('ship.mesh.scale.setScalar(ship.def.big ? 1.68 : 1); // ループ33')
    && sail.includes('const t = Math.min(1, (shipNow - ship.modeAt) / 2600);')
    && sail.includes('if (elapsed > 6) {')
    && !sail.includes('ship.mesh.position.y = -t * 2.4;'));
}

// 4 ステージガイド: 会話で隠す側だけ遷移があり、戻りが二値だった
{
  const block = css.slice(css.indexOf('\n#stage-guide-hint {'),
    css.indexOf('\n#stage-guide-hint {') + 700);
  check('4a ガイド本体に不透明度の遷移がある(出し入れ両方寄せる)',
    block.includes('transition: opacity .18s ease;')
    && block.includes('animation: field-badge-in .3s ease-out;'));
  check('4b 会話・ボス会話で隠す規則は従来どおり',
    css.includes('body.dialogue-active #stage-guide-hint')
    && css.includes('body.boss-dialogue-staging #stage-guide-hint'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
