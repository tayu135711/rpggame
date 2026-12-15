// モーション点検ループ25(フィールド系統)の回帰テスト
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
function loadFn(src, name) {
  const fnSrc = extractFn(src, name);
  return fnSrc ? new Function(strip(fnSrc) + '; return ' + name + ';')() : null;
}

const mg = read('js/maze-generate.ts');
const sail = read('js/sailing.ts');
const inf = read('js/infinite-island.ts');
const css = read('css/style.css');

// 1 お菓子の家: 終端倍率は従来どおり0.88^口数、包絡は両端で速度0
{
  const scale = loadFn(mg, 'candyHouseGroupScale01');
  const ease = loadFn(mg, 'candyHouseBiteEase01');
  let ok = !!scale && !!ease;
  if (ok) {
    ok = scale(0) === 1
      && Math.abs(scale(1) - 0.88) < 1e-12
      && Math.abs(scale(2) - 0.7744) < 1e-12
      && ease(0) === 0 && ease(1) === 1 && ease(0.5) === 0.5
      && ease(-1) === 0 && ease(2) === 1;
  }
  check('1 お菓子の家の終端倍率と包絡(数値)', ok
    && mg.includes('const CANDY_HOUSE_BITE_SEC = 0.35;')
    && mg.includes('updateCandyHouseBiteAnims(dt);')
    && !mg.includes('house.group.scale.multiplyScalar(0.88)')
    // 判定は即時のまま: 栄養付与と回数は包絡より前
    && mg.indexOf("grantSurpriseNutrient(nutrient, 'お菓子の壁を食べた！')")
      < mg.indexOf('house.biteAnim = {'));
}

// 2 食べ物の雨: 入り包絡0.35→1(0.25秒)、取得・着地は退場包絡へ
{
  const inScale = loadFn(mg, 'foodRainDropInScale01');
  const exitEase = loadFn(mg, 'foodRainDropExitEase01');
  let ok = !!inScale && !!exitEase;
  if (ok) {
    ok = inScale(0) === 0.35
      && Math.abs(inScale(0.125) - 0.675) < 1e-12
      && inScale(0.25) === 1 && inScale(10) === 1
      && exitEase(0) === 0 && exitEase(1) === 1;
  }
  check('2 食べ物の雨の入り・退場包絡(数値)', ok
    && mg.includes('const FOOD_RAIN_DROP_EXIT_SEC = 0.3;')
    && mg.includes("removeFoodRainDrop(i, 'collect');")
    && mg.includes("removeFoodRainDrop(i, 'land');")
    && mg.includes('updateFoodRainDropExits(dt);')
    // 落下・取得の数値は不変
    && mg.includes('const FOOD_RAIN_FALL_SPEED = 4;')
    && mg.includes('drop.y -= FOOD_RAIN_FALL_SPEED * dt;'));
}

// 3 海上釣りウキ: 0.25秒で出し入れし、中断だけ即時非表示
{
  const step = loadFn(sail, 'seaFishBobberScaleStep');
  const visual = loadFn(sail, 'seaFishBobberVisualScale01');
  let ok = !!step && !!visual;
  if (ok) {
    let cur = 0;
    for (let i = 0; i < 15; i++) cur = step(cur, 1, 1 / 60); // 0.25秒で到達
    ok = Math.abs(cur - 1) < 1e-9
      && step(1, 0, 1 / 60) < 1
      && step(0.5, 1, 0) === 0.5 // 凍結中(stepDt=0)は進まない
      && step(0, 1, 10) === 0.4 // 大きなdtでも0.1秒分まで
      && visual(0) === 0.2 && visual(1) === 1;
  }
  check('3 海上ウキの出し入れ包絡(数値)', ok
    && sail.includes('seaFishBobberScaleTarget01 = 1;')
    && sail.includes('seaFishBobberScaleTarget01 = 0; // 決着では縮めて消す')
    && sail.includes('seaFishBobberScale01, seaFishBobberScaleTarget01, stepDt'));
}

// 4 無限の島表示: 消える側もフェードし、表示文は即時
{
  check('4 無限の島表示の消え側フェード', 
    inf.includes("el.style.opacity = '0';")
    && inf.includes("el.style.visibility = 'hidden';")
    && inf.includes("el.style.visibility = 'visible';")
    && css.includes('transition: opacity .25s ease, visibility .25s ease;')
    && css.includes('#infinite-island-indicator { animation: field-badge-in .3s ease-out;'));
}

// 5 回帰: 過去ループの包絡が残っている(壁ミミック目・途中出現・水しぶき)
{
  check('5 過去ループの包絡が残っている',
    mg.includes('function wallMimicEyeScale01')
    && mg.includes('beginEnemySpawnRise(mimicEnemy);')
    && sail.includes('sailSalvageSplashUntil = sailSalvageSwayMs + 650;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
