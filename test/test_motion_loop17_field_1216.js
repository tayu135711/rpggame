// モーション点検ループ17(フィールド系統)の回帰テスト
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
const s12 = read('js/maze-stage12.ts');
const sailing = read('js/sailing.ts');

function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '[\\s\\S]*?\\n\\}'));
  return m ? m[0] : null;
}

// 1 落下は初速0から加速する(落下時間・最終深度は不変、4か所共通)
{
  const fn = extractFn(gen, 'pitfallFallEase01');
  let ok = !!fn;
  if (ok) {
    const ease = new Function(strip(fn) + '; return pitfallFallEase01;')();
    ok = ease(0) === 0 && ease(1) === 1
      && ease(0.5) === 0.25              // 中間では深度の1/4(等速なら1/2)
      && ease(-1) === 0 && ease(2) === 1 // 範囲外はクランプ
      // 初速が跳ばない: 最初の1フレーム(1/36≒600msの1/36)の沈みは等速の1/36未満
      && ease(1 / 36) < (1 / 36) / 10;
  }
  check('1 落下カーブは二乗で初速0(数値)', ok
    && gen.includes('player.position.y = -pitfallFallEase01(fs.t / PITFALL_FALL_MS) * 2.4;')
    && gen.includes('player.position.y = -2.2 * pitfallFallEase01(pit.fallT);')
    && s3.includes('player.position.y = -2.2 * pitfallFallEase01(stage3RipeFall.t / 0.55);')
    && s12.includes('player.position.y = fall.startY - pitfallFallEase01(fall.t) * 0.48;')
    // 落下時間の定数は従来どおり
    && gen.includes('const PITFALL_FALL_MS = 600;'));
}

// 2 金の宝箱の宝石は0から膨らんで出る(せり上がり時間・最終の大きさ不変)
// loop42追随: loop41で線形clamp01が包絡smooth01へ変わったのに
// この固定文字列だけ古いままだった(土台時点で失敗していた)
check('2 宝石はせり上がりの最初の1/3で膨らむ',
  gen.includes('(0.35 + 0.65 * smooth01(riseT * 1.6)) * smooth01(riseT * 3)')
  && gen.includes('const RISE_MS = 1000;'));

// 3 ステージ7の湯気噴き出し・炭の煙は出た瞬間に二値出現しない
// loop42追随: 入りが線形で両端速度が跳んでいたため包絡ヘルパーへ移した
// (0.15秒・寿命・終端は不変。包絡の数値は loop42 テストで見る)
check('3 湯気・煙は最初の0.15秒で濃さと大きさを寄せる(寿命不変)',
  s7.includes('const burstIn = stage7PuffIn01(s.t);')
  && s7.includes('Math.max(0, 0.6 - s.t * 0.55) * burstIn')
  && s7.includes('const smokeIn = stage7PuffIn01(s.t);')
  && s7.includes('Math.max(0, 0.55 - s.t * 0.45) * smokeIn')
  && s7.includes('if (s.t > 1.1)') && s7.includes('if (s.t > 1.3)'));

// 4 クジラの潮吹きは噴き上がってしぼむ(表示0.9秒・間隔抽選は不変)
{
  const fn = extractFn(sailing, 'sailSpoutEnvelope01');
  let ok = !!fn;
  if (ok) {
    const env = new Function(strip(fn) + '; return sailSpoutEnvelope01;')();
    ok = env(0) === 0 && env(0.9) === 0 && env(-1) === 0 && env(2) === 0
      && env(0.45) === 1                       // 中盤は全開
      && env(0.09) > 0 && env(0.09) < 1        // 噴き上がり途中
      && env(0.75) > 0 && env(0.75) < 1;       // しぼみ途中
    // 全区間で跳ばない(1ms刻み)
    let prev = env(0);
    for (let t = 0.001; t <= 0.9; t += 0.001) {
      const k = env(t);
      if (Math.abs(k - prev) > 0.02) ok = false;
      prev = k;
    }
  }
  check('4 潮吹き包絡は連続(数値、表示時間不変)', ok
    && sailing.includes('st.spoutUntilSailTime = sailTime + 0.9;')
    && sailing.includes('spout.visible = spoutK > 0.01;')
    && !sailing.includes('spout.visible = sailTime < st.spoutUntilSailTime;'));
}

// 5 クラゲの灯りは時間帯切替で二値に跳ばない(発光と同じ寄せ)
check('5 クラゲの灯りは指数寄せでそろえる',
  sailing.includes('const glowBlend = 1 - Math.exp(-3 * Math.max(0, dt));')
  && sailing.includes('glowLight.intensity += (glowTarget - glowLight.intensity) * glowBlend;')
  && !sailing.includes("glowLight.intensity = slot === 'evening'"));

// 6 ステージ11発見は霧が1.4秒で晴れる(発見・上陸判定は即時、出航時は即時反映)
{
  const fn = extractFn(sailing, 'sailHiddenIslandRevealStep');
  let ok = !!fn;
  if (ok) {
    const step = new Function(strip(fn) + '; return sailHiddenIslandRevealStep;')();
    ok = step(0, 1, 0) === 0
      && Math.abs(step(0, 1, 0.7) - 0.5) < 1e-9
      && step(0, 1, 1.4) === 1
      && step(0.9, 1, 10) === 1      // 行き過ぎない
      && step(1, 0, 0.7) === 0.5;    // 逆向きも同じ速さ
  }
  check('6 発見ブレンドは1.4秒で進む(数値)', ok
    && sailing.includes('sailRefreshHiddenIsland(true);') // 構築・出航は即時
    && sailing.includes('sailUpdateHiddenIslandReveal(stepDt);')
    && sailing.includes('o.material.opacity = 0.5 * (1 - eased);')
    && sailing.includes('sailHiddenIslandGroup.position.y = -0.35 * (1 - eased);')
    // 発見判定そのものは従来どおり即時(距離34・フラグ)
    && sailing.includes('Math.hypot(boat.position.x - p11.x, boat.position.z - p11.z) < 34'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
