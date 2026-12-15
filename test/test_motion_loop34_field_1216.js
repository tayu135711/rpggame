// モーション点検ループ34(フィールド系統)の回帰テスト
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

const village = read('js/village-town.ts');
const gen = read('js/maze-generate.ts');
const css = read('css/style.css');

// 1 村・収穫祭かご退場: 実時間差分で、停止明けに上限0.1秒分が一気に進んでいた
{
  const fns = loadFns(village, ['vtBasketExitStepDt']);
  let ok = !!fns;
  if (ok) {
    const dt = fns.vtBasketExitStepDt;
    // 初回0・通常フレームは差分どおり・停止中(環境時計不変)は0・上限0.1
    ok = dt(null, 10) === 0
      && Math.abs(dt(10, 10 + 1 / 60) - 1 / 60) < 1e-9
      && dt(10, 10) === 0
      && dt(10, 9) === 0
      && dt(10, 11) === 0.1
      && dt(10, NaN) === 0;
  }
  check('1a かご退場の進み(環境時計差分・停止中0・上限0.1)', ok);
  check('1b かご退場が環境時計基準で、長さ0.35秒は不変',
    village.includes("(window as any).fieldEnvTimeSec()")
    && village.includes('const VT_BASKET_EXIT_SEC = 0.35;')
    && !village.includes('vtBasketExitLastAt'));
}

// 2 ステージ11ビネット・残り時間バッジ・食中毒バッジ: 入り包絡が無く二値出現していた
{
  const vignette = css.slice(css.indexOf('\n#stage11-vignette {'),
    css.indexOf('\n#stage11-vignette {') + 800);
  const timer = css.slice(css.indexOf('\n#stage11-timer-badge {'),
    css.indexOf('\n#stage11-timer-badge {') + 500);
  const poison = css.slice(css.indexOf('\n#food-poison-badge {'),
    css.indexOf('\n#food-poison-badge {') + 700);
  check('2a ステージ11ビネットに入り包絡がある(暗さは従来どおり)',
    vignette.includes('animation: field-badge-in .45s ease-out;')
    && vignette.includes('rgba(0,0,0,0.78) 75%'));
  check('2b 残り時間バッジに入り包絡がある(色遷移は従来どおり)',
    timer.includes('animation: field-badge-in .3s ease-out;')
    && css.includes('#stage11-timer-badge { transition: color .3s ease; }'));
  check('2c 食中毒バッジは脈動と入り包絡を重ねる',
    poison.includes('animation: foodPoisonPulse 1.1s ease-in-out infinite, field-badge-in .3s ease-out;'));
}

// 3 金の宝箱ショーケースの名前ラベル: 付けた直後1フレームだけ不透明度1だった
{
  check('3a ラベル初期不透明度は0で、更新側の包絡が濃さを決める',
    gen.includes('opacity: 0, depthWrite: false }));\n    label.position.set(0, 0.52, 0);')
    && gen.includes('sc.labelSprite.material.opacity = k * labelFade;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
