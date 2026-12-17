// test_motion_loop21_island_1216.js — モーション点検ループ21 島系統(2026/12/16)の回帰固定
// 1. 図鑑ビューア首かしげ: 割り込み切替・終了フレーム飛びで頭が即時リセットされず、
//    現在値から速度制限で基準へ戻る(2026/12/17「まばたき」ボタン削除後は目標0固定)。
// 2. 図鑑新規登録: キュー連続表示でもフェードイン(0.35秒)が頭から再生される。
// 3. お絵かき誕生リビール: 早期タップ終了でアイコン/終了タイマーを取り消し、
//    閉じた後に捕獲成功音が鳴らない(250ms・表示時間は不変)。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const dex = read('js/island-dex.ts');
const draw = read('js/character-draw.ts');
const css = read('css/style.css');

// 0. 数値モデル: 速度制限3rad/sは首かしげ最大傾き速度(0.2*2π/0.7≈1.80)より速く通常動作不変
check('0 速度制限>首かしげ最大速度', 3 > 0.2 * Math.PI * 2 / 0.7);
check('0 割り込み最大傾き0.2は約67msで連続復帰', Math.abs(0.2 / 3 - 0.0667) < 0.001);

// 1. 首かしげ現在値と速度制限
check('1 現在値を持つ', dex.includes('let _viewerHeadTiltZ = 0;'));
check('1 開くたび現在値を初期化', dex.includes('_viewerHeadTiltZ = 0;\n  _viewerModel = config.buildFn'));
{
  const seg = dex.slice(dex.indexOf('function setViewerAction'), dex.indexOf('function spawnViewerHeartEffect'));
  check('1 切替時に頭を即時リセットしない',
    !seg.includes('setSakuramochiHeadTilt(0, 0)') && !seg.includes('headGroup.rotation.z = _viewerHeadBaseZ;'));
}
check('1 「まばたき」ボタン削除後は目標傾き0固定で残った傾きだけ戻す',
  !dex.includes('btn-viewer-blink') && dex.includes('let desiredHeadTiltZ = 0;')
  && !dex.includes('desiredHeadTiltZ = Math.sin'));
check('1 速度制限で寄せる', dex.includes('const tiltStep = Math.max(0, frameDt) * 3;')
  && dex.includes('_viewerHeadTiltZ += Math.max(-tiltStep, Math.min(tiltStep, desiredHeadTiltZ - _viewerHeadTiltZ));'));
check('1 桜餅は補正入口経由', dex.includes('hud.setSakuramochiHeadTilt(0, _viewerHeadTiltZ)'));
check('1 素材モデルの頭ボーンは上書きしない',
  dex.includes('!hud.foodMixer && !hud.golemMixer && !hud.dragonMixer')
  && dex.includes('hud.headGroup.rotation.z = _viewerHeadBaseZ + _viewerHeadTiltZ;'));

// 2. 図鑑新規登録フェード再始動
{
  const seg = dex.slice(dex.indexOf('function showDexNewRegistration'));
  const body = seg.slice(0, seg.indexOf('\n}\n'));
  const noneAt = body.indexOf("el.style.animation = 'none';");
  const reflowAt = body.indexOf('void el.offsetWidth;');
  const restoreAt = body.indexOf("el.style.animation = '';");
  const flexAt = body.indexOf("el.style.display = 'flex';");
  check('2 animation none→reflow→復元→表示の順',
    noneAt >= 0 && reflowAt > noneAt && restoreAt > reflowAt && flexAt > restoreAt);
}
check('2 フェード長0.35秒不変', css.includes('animation: dexRegistrationFadeIn 0.35s ease;'));

// 3. お絵かき誕生リビールのタイマー取消
check('3 アイコンタイマーを保持(250ms不変)',
  draw.includes('const iconTimer = scheduleDrawHeldTimeout(() => {') && draw.includes('}, 250);'));
check('3 終了タイマーを保持', draw.includes('finishTimer = scheduleDrawHeldTimeout(finishReveal, revealDurationMs);'));
{
  const seg = draw.slice(draw.indexOf('const finishReveal'));
  const body = seg.slice(0, seg.indexOf('revealEl.addEventListener'));
  check('3 終了時に両タイマーを取り消す',
    body.includes('iconTimer.cancel();') && body.includes('if (finishTimer) finishTimer.cancel();'));
  check('3 取消はonDoneより前', body.indexOf('iconTimer.cancel();') < body.indexOf('onDone();'));
}
check('3 表示時間の下限・上限不変',
  draw.includes('Math.max(3600, Math.min(7000, 3600 + revealTextLength * 18))'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
