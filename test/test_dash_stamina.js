/*
  Bダッシュのスタミナ(config.ts の updateDashStamina)の回帰テスト (2026/11/27 追加)

  見つかった問題と、このテストで守るもの:
   ・スタミナが切れたあとにBを押し続けると、1フレーム回復するたびにダッシュが成立し、すぐ切れる、を毎フレーム
     繰り返していた(8秒間で約250回の切り替わり。移動速度が1.0倍と1.45倍でちらつき、ゲージも点滅し、
     息切れ演出も約50回やり直されていた)。
   ・修正後は、息切れしたら一定量(DASH_STAMINA_RESUME)まで回復するまでダッシュできない。
   ・その代わり、息切れ演出(triggerDashExhaustion)が出なくならないこと(ロックがかかるたびに1回)。
   ・普通の使い方(短く走る・休む・また走る)は今までどおり。

  実行方法: node test/test_dash_stamina.js (実際の config.ts の該当部分を取り出して実行する)
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const src = fs.readFileSync(path.join(__dirname, '..', 'js/config.ts'), 'utf8').replace(/\r\n/g, '\n');
const a = src.indexOf('const DASH_STAMINA_MAX');
const b = src.indexOf('window.updateDashStamina = updateDashStamina;');
if (a < 0 || b < 0) throw new Error('config.ts からダッシュのスタミナ処理を取り出せません');
const code = transformSync('config-dash.ts', src.slice(a, b)).code;

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
function make() {
  const state = { exhaustions: 0 };
  const ctx = { document: { getElementById: () => null, querySelectorAll: () => [] }, window: { triggerDashExhaustion: () => { state.exhaustions++; } } };
  vm.createContext(ctx);
  vm.runInContext(code + '\nthis.update = updateDashStamina; this.get = () => dashStamina; this.resume = (typeof DASH_STAMINA_RESUME === "number") ? DASH_STAMINA_RESUME : 0;', ctx);
  return { update: ctx.update, get: ctx.get, resume: ctx.resume, state };
}
const dt = 1 / 60;

// 1) Bを8秒押しっぱなし: 切り替わりが少なく、息切れ演出が毎フレームやり直されない
{
  const d = make(); const frames = [];
  for (let f = 0; f < 60 * 8; f++) frames.push(d.update(dt, true, true));
  let flips = 0; for (let i = 1; i < frames.length; i++) if (frames[i] !== frames[i - 1]) flips++;
  check('Bを8秒押しっぱなしでも、ダッシュ成立/不成立の切り替わりは少ない(修正前は約250回)', flips <= 12, `切り替わり ${flips} 回`);
  check('息切れ演出は、息切れするたびに1回だけ(毎フレームやり直さない)', d.state.exhaustions >= 1 && d.state.exhaustions <= 4, `発動 ${d.state.exhaustions} 回`);
  const firstEmpty = frames.indexOf(false);
  const after = frames.slice(firstEmpty, firstEmpty + 30);
  check('息切れ直後の0.5秒は、Bを押し続けていてもダッシュに戻らない(歩き)', firstEmpty > 0 && after.every((x) => x === false));
}
// 2) 息切れのあと、離して休めば、回復してまた走れる
{
  const d = make();
  for (let f = 0; f < 60 * 4; f++) d.update(dt, true, true); // 息切れさせる
  for (let f = 0; f < 60 * 1.3; f++) d.update(dt, false, false); // 離して休む
  let n = 0; for (let f = 0; f < 30; f++) if (d.update(dt, true, true)) n++;
  check('息切れのあと、Bを離して休んで回復すれば、またダッシュできる', d.get() > 0 && n === 30, `成立 ${n}/30`);
}
// 3) 普通の使い方は今までどおり
{
  const d = make(); let n = 0;
  for (let f = 0; f < 90; f++) if (d.update(dt, true, true)) n++;
  check('1.5秒の短いダッシュは、最初から最後まで途切れず、息切れ演出も出ない', n === 90 && d.state.exhaustions === 0, `成立 ${n}/90, 演出 ${d.state.exhaustions}`);
  for (let f = 0; f < 60; f++) d.update(dt, false, false);
  let again = 0; for (let f = 0; f < 30; f++) if (d.update(dt, true, true)) again++;
  check('休んだあとは、すぐまたダッシュできる', again === 30, `成立 ${again}/30`);
}
// 4) 止まっている・押していないときはダッシュにならず、回復する
{
  const d = make();
  for (let f = 0; f < 60 * 2; f++) d.update(dt, true, true);
  const before = d.get();
  const stoppedDash = d.update(dt, true, false); // Bを押していても止まっているときは「ダッシュ中」ではない
  for (let f = 0; f < 60; f++) d.update(dt, false, false);
  check('止まっているときは、Bを押していてもダッシュ扱いにならず、スタミナが回復する', stoppedDash === false && d.get() > before, `前 ${before.toFixed(1)} → 後 ${d.get().toFixed(1)}`);
}
// 5) ソースの確認
check('息切れの再開しきい値(DASH_STAMINA_RESUME)が定義されている', d_ok());
function d_ok() { const d = make(); return d.resume > 0 && d.resume < 100; }

// 2026/12/08 追加: マウス左ボタンでもダッシュできる・チュートリアルで案内する
const configSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'config.ts'), 'utf8');
const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'main.ts'), 'utf8');
const islandStageSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-stage.ts'), 'utf8');
const storySrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'story.ts'), 'utf8');
check('マウス左ボタンの押しっぱなしでダッシュ判定になる', configSrc.includes('isPointerDashHeld') && configSrc.includes("document.addEventListener('pointerdown'"));
// 周DP: 除外は実在する .modal-overlay / #joystick-base へそろえた
check('ボタンや会話の上ではダッシュにならない', configSrc.includes("'button, a, input, select, textarea, [data-no-dash]'") && configSrc.includes('.modal-overlay, .pvp-overlay, .confirm-panel, #dialogue-box') && configSrc.includes('#joystick-base'));
check('フィールド移動がマウスダッシュを見る', mainSrc.includes('isPointerDashHeld()'));
check('島の移動がマウスダッシュを見る', islandStageSrc.includes('isPointerDashHeld()'));
check('チュートリアルでBキーとマウス左ボタンのダッシュを案内する', storySrc.includes('ダッシュは Bキー（ShiftでもOK）か、マウスの左ボタンを押しながら移動だよ'));
check('タッチ端末向けにダッシュ案内を読み替える', storySrc.includes('画面を押しながらスティックで移動'));
// 2026/12/08 追加: 島プレビュー(ジオラマ)の立体感
check('ジオラマに影があり、色は本編と同じトーンマッピング無し', islandStageSrc.includes('renderer.shadowMap.enabled = true') && islandStageSrc.includes('NoToneMapping') && !islandStageSrc.includes('ACESFilmicToneMapping'));
check('ジオラマに島の土台と海がある', islandStageSrc.includes('islandBase') && islandStageSrc.includes('const sea ='));

console.log(`\nダッシュのスタミナ: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
