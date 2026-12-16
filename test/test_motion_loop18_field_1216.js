// モーション点検ループ18(フィールド系統)の回帰テスト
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
const gen = read('js/maze-generate.ts');
const s3 = read('js/maze-stage3.ts');
const s7 = read('js/maze-stage7.ts');
const css = read('css/style.css');

function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '[\\s\\S]*?\\n\\}'));
  return m ? m[0] : null;
}

// 1 壁ミミックの目は開く550msの両端で膨らみ・しぼむ(周期・開く長さ不変)
{
  const fn = extractFn(gen, 'wallMimicEyeScale01');
  let ok = !!fn;
  if (ok) {
    const scale = new Function(
      'const WALL_MIMIC_EYE_PERIOD_MS = 4000; const WALL_MIMIC_EYE_OPEN_MS = 550;'
      + strip(fn) + '; return wallMimicEyeScale01;')();
    ok = scale(0, 0) === 0
      && scale(275, 0) === 1          // 中盤は全開
      && scale(550, 0) === 0          // 閉じる瞬間は0
      && scale(1000, 0) === 0         // 閉じている間は0
      && scale(60, 0) > 0 && scale(60, 0) < 1
      && scale(490, 0) > 0 && scale(490, 0) < 1;
    // 全周期で跳ばない(1ms刻み)
    let prev = scale(0, 0);
    for (let t = 1; t <= 4000; t++) {
      const k = scale(t, 0);
      if (Math.abs(k - prev) > 0.02) ok = false;
      prev = k;
    }
  }
  check('1 壁ミミックの目の開閉包絡は連続(数値、周期不変)', ok
    && gen.includes('const WALL_MIMIC_EYE_PERIOD_MS = 4000;')
    && gen.includes('const WALL_MIMIC_EYE_OPEN_MS = 550;')
    && gen.includes('eye.visible = eyeScale > 0.02;')
    && !gen.includes('for (const eye of m.eyes) eye.visible = open && !m.popped;'));
}

// 2 落とし穴の穴は落下の最初の45%で広がる(3系統共通、落下時間不変)
{
  const fn = extractFn(gen, 'pitfallHoleOpen01');
  let ok = !!fn;
  if (ok) {
    const open01 = new Function(strip(fn) + '; return pitfallHoleOpen01;')();
    // loop56追随: 開始の割れ目0.15の二値出現へ最初の10%だけ包絡を
    // 掛けたため開始は0(t01>=0.1・終端1は従来どおり)
    ok = open01(0) === 0
      && open01(0.45) === 1
      && open01(1) === 1
      && open01(-1) === 0
      && open01(0.225) > 0.15 && open01(0.225) < 1;
    let prev = open01(0);
    for (let t = 0.001; t <= 1; t += 0.001) {
      const k = open01(t);
      if (k < prev || k - prev > 0.01) ok = false;
      prev = k;
    }
  }
  check('2 穴の開き具合は連続で単調(数値)', ok
    && gen.includes('fs.pitfall.hole.scale.set(k, 1, k);')
    && gen.includes('(pit as any).hole.scale.set(k, k, 1);')
    && s3.includes('stage3RipeFall.floor.hole.scale.set(k, 1, k);')
    // 落下時間の定数は従来どおり
    && gen.includes('const PITFALL_FALL_MS = 600;')
    && gen.includes('pit.fallT += dt / 0.55;')
    && s3.includes('stage3RipeFall.t / 0.55'));
}

// 3 ポップコーンのふくらみは弾ける0.8秒の両端で膨らみ・しぼむ
{
  const fn = extractFn(s7, 'stage7PopcornPuffScale01');
  let ok = !!fn;
  if (ok) {
    const scale = new Function(
      'const STAGE7_POPCORN_PERIOD = 4; const STAGE7_POPCORN_POP_AT = 3.2;'
      + strip(fn) + '; return stage7PopcornPuffScale01;')();
    ok = Math.abs(scale(0) - 0.4) < 1e-9
      && scale(0.4) === 1
      && Math.abs(scale(0.8) - 0.4) < 1e-9
      && scale(0.075) > 0.4 && scale(0.075) < 1;
    let prev = scale(0);
    for (let t = 0.001; t <= 0.8; t += 0.001) {
      const k = scale(t);
      if (Math.abs(k - prev) > 0.02) ok = false;
      prev = k;
    }
  }
  check('3 ふくらみの包絡は連続(数値、周期・飛行判定不変)', ok
    && s7.includes('const STAGE7_POPCORN_PERIOD: number = 4;')
    && s7.includes('const STAGE7_POPCORN_POP_AT: number = 3.2;')
    && s7.includes('puff.scale.setScalar(stage7PopcornPuffScale01(popPh - STAGE7_POPCORN_POP_AT));')
    // loop57: 粒の入りは純粋関数化し開始0.4の二値出現を包絡化した
    && s7.includes('const kernelIn = stage7PopcornKernelIn01(ph);')
    && s7.includes('if (dist < 1.3 && stage7PopcornCooldown <= 0)'));
}

// 4 追跡ビネットは入りだけフェードする(脈動は不変)
check('4 追跡ビネットの入りフェード(CSS)',
  css.includes('chase-vignette-in 0.45s ease-out')
  && css.includes('@keyframes chase-vignette-in')
  && css.includes('animation: chase-vignette-pulse 1.1s ease-in-out infinite,'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
