// モーション点検ループ49(フィールド系統)の回帰テスト
// 対象: 追従の寄せ係数のfps依存、104カプセル退場のY・回転速度の跳び、
// ボス会話の遮る壁の濃さ・霧の二値跳び。
// いずれも演出長・終端値・判定・報酬・構図は不変。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
function extractFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) return null;
  let j = src.indexOf('{\n', i), d = 0, k = j;
  for (; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (!d) break; }
  }
  return src.slice(i, k + 1);
}
function loadFns(file, names) {
  const src = read(file);
  const parts = names.map((n) => extractFn(src, n));
  if (parts.some((p) => !p)) return null;
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(stripTypeScriptTypes(parts.join('\n'))
    + '\nthis.fns = { ' + names.join(', ') + ' };', ctx);
  return ctx.fns;
}
const near = (a, b, eps = 1e-12) => Math.abs(a - b) < eps;

// 1 追従の寄せ係数(抽出実行)
//   修正前: min(1, dt*rate) で0.3秒後の残りがfpsで変わっていた
//   (rate10: 30fps 0.0260/60fps 0.0376/120fps 0.0436)
{
  const fns = loadFns('js/party.ts', ['followerDampK']);
  let ok = !!fns;
  if (ok) {
    const k = fns.followerDampK;
    const remain = (rate, fps, sec) =>
      Math.pow(1 - k(rate, 1 / fps), Math.round(sec * fps));
    ok = k(10, 0) === 0 && k(10, -1) === 0
      // 60fps時の係数は従来どおり rate/60
      && near(k(10, 1 / 60), 10 / 60, 1e-15)
      && near(k(7.5, 1 / 60), 7.5 / 60, 1e-15)
      // 0.3秒後の残りがfpsによらず60fps時の値に一致する
      && near(remain(10, 30, 0.3), remain(10, 60, 0.3), 1e-12)
      && near(remain(10, 120, 0.3), remain(10, 60, 0.3), 1e-12)
      && near(remain(7.5, 30, 0.3), remain(7.5, 60, 0.3), 1e-12)
      && near(remain(10, 60, 0.3), 0.0376, 0.0001); // 従来60fpsの収束
  }
  const party = read('js/party.ts');
  check('1 追従の寄せはfpsによらない(60fps係数・速さ・間隔不変)', ok
    && party.includes('followerDampK(c.speedSmooth, dt)')
    && party.includes('followerDampK(FIELD_FOLLOW_MOTION.turnRate, dt)')
    && party.includes('followerDampK(10, dt || 0.016)')
    && !party.includes('Math.min(1, dt * c.speedSmooth)')
    && !party.includes('Math.min(1, dt * FIELD_FOLLOW_MOTION.turnRate)'));
}

// 2 104カプセル退場の高さ・回転速度(抽出実行)
//   修正前: 浮遊±0.15の途中で回収すると高さが最大0.15跳び、
//   回転速度が待機0.7rad/秒から6rad/秒へ二値で跳んでいた
{
  const fns = loadFns('js/maze-stage14-16.ts',
    ['lateStageExitEase01', 'lateStageCapsuleExitY', 'lateStageCapsuleExitSpinRate']);
  let ok = !!fns;
  if (ok) {
    const y = fns.lateStageCapsuleExitY;
    const spin = fns.lateStageCapsuleExitSpinRate;
    ok = near(y(1.7, 0.15, 0), 1.85) // 入りは回収時の高さそのまま(旧1.7へ跳び)
      && near(y(1.7, -0.15, 0), 1.55)
      && near(y(1.7, 0.15, 1), 2.4) // 終端 baseY+0.7 は不変
      && near(y(1.7, -0.15, 1), 2.4)
      && near(y(1.7, 0, 0.5), 2.05) // ずれ無しの中間は従来値
      && near(spin(0), 0.7) // 入りは待機の回転速度(旧6へ跳び)
      && near(spin(1), 6)
      && near(spin(0.5), 3.35);
  }
  const s = read('js/maze-stage14-16.ts');
  check('2 104カプセル退場は高さ・回転が跳ばない(0.4秒・終端・報酬不変)', ok
    && s.includes('cap.interact.exitBobY =')
    && s.includes('lateStageCapsuleExitY(it.baseY,')
    && s.includes('dt * lateStageCapsuleExitSpinRate(it.exitT)')
    && !s.includes('it.mesh.rotation.y += dt * 6;'));
}

// 3 ボス会話の遮る壁の濃さ・霧(抽出実行)
//   修正前: 会話開始の瞬間に壁の濃さが1→0.16、霧が遠い値へ二値で跳んでいた
{
  const fns = loadFns('js/main.ts',
    ['bossDialogueWallOpacity01', 'bossDialogueFogValue']);
  let ok = !!fns;
  if (ok) {
    const op = fns.bossDialogueWallOpacity01;
    const fog = fns.bossDialogueFogValue;
    ok = op(1, 0) === 1 && near(op(1, 1), 0.16) && near(op(1, 0.5), 0.58)
      && op(0.8, 0) === 0.8 && near(op(0.8, 1), 0.16)
      && fog(10, 30, 0) === 10 && fog(10, 30, 1) === 30
      && fog(10, 30, 0.5) === 20
      && fog(40, 40, 0.5) === 40; // 目標が元の値以下なら不変
  }
  const main = read('js/main.ts');
  check('3 ボス会話の壁・霧はblendで寄せる(850/700ms・構図・終端不変)', ok
    && main.includes('entry.faded.opacity = bossDialogueWallOpacity01(entry.opacity, e);')
    && main.includes('bossDialogueFogValue(st.fogSaved.near, st.fogSaved.targetNear, e)')
    && main.includes('bossDialogueFogValue(st.fogSaved.far, st.fogSaved.targetFar, e)')
    && !main.includes('fadedMat.opacity = 0.16;')
    && !main.includes('window.scene.fog.near = Math.max(st.fogSaved.near'));
}

// 4 過去ループの再発確認(loop48の泉の震え・金宝箱浮遊の包絡)
{
  const main = read('js/main.ts');
  const gen = read('js/maze-generate.ts');
  check('4 loop48の包絡修正が残っている',
    main.includes('const shimmer = springHealShimmer(t);')
    && gen.includes('const bob = goldenChestFloatBob(floatT);'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
