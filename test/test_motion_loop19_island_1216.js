// test_motion_loop19_island_1216.js — モーション点検ループ19 島系統(2026/12/16)の回帰固定
// 飾り付け選択リング/配置フットプリント/ゴーストと島住民の二値出現へ
// 出現包絡を掛け、ログインボーナス7日目の遅延クローズと合成・料理の
// CSS一回限り演出を縦持ちゲート裏で消費しないようにした修正を、
// 数値モデルと文字列で固定する。判定・基準不透明度・演出長・数値は不変。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const deco = read('js/island-decoration.ts');
const life = read('js/island-life.ts');
const login = read('js/login-bonus.ts');
const css = read('css/style.css');

// 0. 包絡モデル: t=0で0、包絡終了後は基準値そのまま、単調増加
{
  const smooth = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
  check('0 包絡はt=0で0・t=1で1', smooth(0) === 0 && smooth(1) === 1);
  check('0 リング不透明度は包絡後0.95/0.16', 0.95 * smooth(1) === 0.95 && 0.16 * smooth(1) === 0.16);
  check('0 フットプリントは包絡後0.3/0.95', 0.3 * smooth(1) === 0.3 && 0.95 * smooth(1) === 0.95);
  const ghostK = (t) => 0.92 + 0.08 * smooth(t);
  check('0 ゴースト拡大は0.92倍→等倍', Math.abs(ghostK(0) - 0.92) < 1e-9 && Math.abs(ghostK(1) - 1) < 1e-9);
  const spawn = (sec) => { const r = Math.min(1, sec / 0.35); return Math.max(0.001, r * r * (3 - 2 * r)); };
  check('0 住民出現は0秒でほぼ0・0.35秒で等倍', spawn(0) === 0.001 && spawn(0.35) === 1 && spawn(1) === 1);
  check('0 住民出現は単調増加', spawn(0.1) < spawn(0.2) && spawn(0.2) < spawn(0.3));
}

// 1. 選択リング: 不透明度0で作り、選択切替で包絡を再生、基準値不変
check('1 選択リングは出現包絡つき、基準0.95/0.16不変',
  deco.includes('const DECORATION_ENV_SECONDS = 0.18;')
  && deco.includes('ring.userData.baseOpacity = 0.95;')
  && deco.includes('disc.userData.baseOpacity = 0.16;')
  && deco.includes('if (ringKey !== decorationSelectionRingKey)')
  && deco.includes('decorationSelectionRingEnv = 0;')
  && !deco.includes('opacity: 0.95, side: THREE.DoubleSide, depthWrite: false })\n  );\n  ring.rotation.x = -Math.PI / 2;\n  ring.position.y = 0.055;\n  group.add(ring);'));

// 2. 配置フットプリント/ゴースト: 包絡つき、基準値・判定不変
check('2 フットプリントは出現包絡つき、基準0.3/0.95不変',
  deco.includes('disc.userData.baseOpacity = 0.3;')
  && deco.includes('ring.userData.baseOpacity = 0.95;')
  && deco.includes('dot.userData.baseOpacity = 0.95;')
  && deco.includes('decorationPlacementEnv = 0;')
  && deco.includes('applyDecorationPlacementEnv();'));
check('2 ゴーストは0.92倍→等倍の拡大包絡(非均一スケール保持)',
  deco.includes('const k = 0.92 + 0.08 * e;')
  && deco.includes('decorationPlacementGhostBaseScale.y * k')
  && deco.includes('decorationPlacementGhostBaseScale.z * k'));
check('2 包絡はdtで進む(縦持ち・メニューで進まない)',
  // 2026/12/16 追随(loop28): 選択リングは消える側も目標値へdtで寄せる形に。0.18秒は不変
  deco.includes('const envStep = Math.max(0, delta) / DECORATION_ENV_SECONDS;')
  && deco.includes('decorationSelectionRingEnvTarget - decorationSelectionRingEnv')
  && deco.includes('decorationPlacementEnv + Math.max(0, delta) / DECORATION_ENV_SECONDS'));

// 3. 島住民: 新規・姿切替で出現包絡、既存住民は等倍のまま
check('3 住民の新規出現と姿切替に出現包絡',
  life.includes('spawnT: 0')
  && life.includes('(existing as any).spawnT = 0;')
  && life.includes('const spawnRaw = Math.min(1, (((r as any).spawnT ?? 0.35) + Math.max(0, dt)) / 0.35);')
  && life.includes('bs * (1 - squash) * spawnEnv'));
check('3 回復演出の除外住民も包絡が進む',
  life.includes('if (spawnRaw < 1) r.model.scale.setScalar(ebs * spawnEnv);'));

// 4. ログインボーナス7日目: 保留タイマーで1200msを消費しない、手動クローズで取消
check('4 7日目遅延クローズは保留タイマー、1200ms不変',
  login.includes('const scheduleFinale = (window as any).scheduleHeldTimeout')
  && login.includes('scheduleFinale(finaleFn, 1200)')
  && login.includes('loginBonusFinaleTimer.cancel()')
  && !login.includes('loginBonusFinaleTimer = setTimeout('));

// 5. 合成・料理のCSS一回限り演出は縦持ちゲート中一時停止
check('5 合成・料理CSS演出は縦持ち中paused',
  css.includes('body.portrait-orientation-blocked #fusion-reveal-modal *')
  && css.includes('body.portrait-orientation-blocked #cooking-animation *')
  && css.includes('animation-play-state: paused !important;')
  && css.includes('#fusion-reveal-icon-a { animation: fusion-mix-converge-a 1.1s'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
