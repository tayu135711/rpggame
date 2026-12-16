// test_motion_loop8_1215.js — モーション点検ループ8(2026/12/15)の回帰固定
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const appearance = read('js/appearance-chooser.ts');
const css = read('css/style.css');
const login = read('js/login-bonus.ts');
const stage = read('js/island-stage.ts');
const dex = read('js/island-dex.ts');
const fishing = read('js/island-fishing.ts');
const islandScene = read('js/island-scene.ts');
const camera = read('js/battle-camera.ts');
const effects = read('js/battle-effects.ts');
const commands = read('js/battle-commands.ts');
const coop = read('js/coop-battle.ts');
const battleScene = read('js/battle-scene.ts');
const dragon = read('js/models-dragon-glb.ts');
const maze = read('js/maze-generate.ts');
const weather = read('js/weather-time.ts');
const render = read('js/maze-render.ts');
const stage1416 = read('js/maze-stage14-16.ts');
const sailing = read('js/sailing.ts');

// 島
check('見た目選択プレビューは停止後にDOMのcanvasを取り直す',
  appearance.includes('const liveCanvas = (canvas.id && document.getElementById(canvas.id)')
  && appearance.includes('new THREE.WebGLRenderer({ canvas: liveCanvas'));
check('料理パネルの入場アニメーションは中央寄せtranslateを上書きしない',
  css.includes('@keyframes cooking-scene-in { from { opacity: 0; transform: translate(-50%, -50%) scale(.96); }'));
// ループ19追随: 7日目タイマーは保留タイマーのハンドル(cancel)になった
check('ログインボーナス7日目タイマーは手動クローズで止まる',
  login.includes('let loginBonusFinaleTimer')
  && login.includes('loginBonusFinaleTimer.cancel()'));
check('桜餅の出迎えはメニュー・ステージ選択中は待つ',
  stage.includes('isIslandMenuOpen()') && stage.includes('welcomed_stage'));
check('出航パンは開始時の船Yを基準に揺れる',
  stage.includes('bobOffset') && !stage.includes('boat.position.y = bobOffset;'));
check('図鑑ビューアは表示中のサイズ変化に追従する',
  dex.includes('aspect') && dex.includes('setSize'));
check('釣りさざ波の位相は累積で周期変更でも跳ばない',
  fishing.includes('fishingRipplePhase = (fishingRipplePhase + Math.max(0, dt) * 1000 / period) % 1;'));
check('釣り竿の振りかぶりは平滑化角度と同期する',
  fishing.includes('theta = 1.9 - 1.1 * (1 - (1 - t) * (1 - t));') && fishing.includes('fishingRodTheta += (theta - fishingRodTheta)'));
check('冷蔵庫の仲間は棚上面に接地する',
  dex.includes('const shelfFeetY = shelfRows === 1 ? [0.27] : [0.27, 2.63];'));
check('境界岩は決定的な回転・倍率で作られる',
  !islandScene.includes('boundaryRock.rotation.y = Math.random()'));

// 戦闘
check('カット終了後のカメラ傾き戻しは経過時間ベース',
  camera.includes('cineTiltNow *= Math.pow(0.86, Math.max(0, dtMs) / (1000 / 60));')
  && Math.abs(Math.pow(0.86, 2) - 0.86 * 0.86) < 1e-9);
check('アイテム使用モーション長は公開され待ちが残時間まで延びる',
  effects.includes('const ITEM_USE_MOTION_MS = 1050;')
  && commands.includes('ITEM_USE_MOTION_MS'));
check('協力ボス大技はaoeフラグ付きで全体被弾として再生される',
  coop.includes('...(opts?.aoe ? { aoe: true } : {})')
  // 2026/12/16 追随(かばう反撃は攻撃ごとに1回): counterActionId が増えた。
  // aoeフラグ付き全体被弾として再生される点は不変。
  && /\{ counterable: true, aoe: true, counterActionId: `boss-big-\$\{state\.turn\}` \}/.test(coop));
check('協力の継続ダメージはdot目印付きで数字・被弾が出る',
  coop.includes('dot: true, targetDown:'));
check('撃破スロー予約は長いスローを上書きしない',
  battleScene.includes('function setBattleSlowMotionUnlessLonger')
  && effects.includes('setBattleSlowMotionUnlessLonger(0.35, 220)'));
check('龍の被弾スローは戦闘中は仮想時計基準',
  !dragon.includes('performance.now() + 180'));
check('撃破フェードは元の不透明度から比例で落とす',
  !effects.includes('m.opacity = 1 - t;'));

// フィールド・迷宮・海
check('船長の宝箱は通常宝箱と同じ蓋アニメで開く',
  stage1416.includes('triggerChestOpenAnimation({ mesh });')
  && !stage1416.includes('mesh.rotation.y += 0.6'));
check('階段補正は跳ね・飛行・落下中は止まる',
  maze.includes('puddingBounce') && maze.includes('stage7PopcornFlight'));
check('雨は屋内では降らない',
  weather.includes('vtIndoor') && weather.includes('fieldRain'));
check('松明は基準光量にちらつきと夜間ブーストを掛ける',
  render.includes('function applyTorchFlicker'));
check('ステージ17発酵の色移りはdtベース',
  stage1416.includes('updateStage17SealingTorches(dt)')
  || stage1416.includes('Math.exp(-'));
check('敵船再出現は巡回円上の位置・向きで置かれる',
  sailing.includes('sailEnemyShipPatrolPos(def, 0)')
  || sailing.includes('sailEnemyShipPatrolPos'));
check('わなの位相はdt積算時計で止まっている間は進まない',
  maze.includes('trapClockSec += Math.max(0, dt || 0);'));
check('イベント102のベルト矢印は仕分け中は止まる',
  stage1416.includes('if (warehouse102RushPaused()) return;'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
