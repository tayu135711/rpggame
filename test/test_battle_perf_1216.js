// 戦闘まわりの軽量化 (2026/12/16) の回帰テスト
// 見た目・数値・判定は変えず、確実に無駄な処理だけを止めたことの固定:
//  ・戦闘中は不透明な戦闘画面に覆われるフィールドの描画/カメラ/影走査を止める
//  ・戦闘中は見えない雨・ホタル等の天気更新を止める
//  ・オーバーレイ全走査の重複呼び出しを外す
//  ・毎フレームの結合配列・DOM書き直し・指数計算・粒子座標書き直しを省く
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
let failed = 0;
function check(name, condition) {
  if (condition) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}

const mainSrc = read('js/main.ts');
const fxSrc = read('js/battle-effects.ts');
const stage1416Src = read('js/maze-stage14-16.ts');
const storySrc = read('js/story.ts');
const cssSrc = read('css/style.css');

console.log('\n[1] 戦闘中のフィールド二重描画の停止 (main.ts)');
check('戦闘画面は不透明で画面全体を覆う前提が保たれている',
  /#battle-overlay \{ background: rgb\(13,23,32\); \}/.test(cssSrc)
  && /#battle-overlay \{\s*\n\s*position: fixed;\s*\n\s*inset: 0;/.test(cssSrc));
check('mainSceneVisible が戦闘中を除外する',
  /const mainSceneVisible = !roomBattleActive && !\(window as any\)\.battleState && !islandVisible/.test(mainSrc));
check('フィールドカメラ・影・描画は見えているときだけ',
  /if \(mainSceneVisible\) \{\s*\n\s*updateCamera\(dt\);\s*\n\s*updateFieldShadowMapState\(\);\s*\n\s*composer\.render\(\);\s*\n\s*\}/.test(mainSrc));
check('animate 内に無条件の updateCamera() が残っていない',
  !/^\s{2}updateCamera\(dt\);$/m.test(mainSrc));
check('戦闘描画そのものは従来どおり毎フレーム行う',
  (mainSrc.match(/battleComposer\.render\(\);/g) || []).length >= 2);

console.log('\n[2] 見えない天気・粒子更新の停止');
check('天気更新は戦闘中・ルーム戦闘中だけ止める',
  /if \(!\(window as any\)\.battleState && !\(window as any\)\.isRoomBattlePresentationActive\s*\n\s*&& typeof window\.updateWeatherTime === 'function'\) window\.updateWeatherTime\(dt\);/.test(mainSrc));
check('ステージ14の霧は visualDt=0 で書き直さない',
  /if \(visualDt > 0 && stage14MistPoints && stage14MistParticles\.length\)/.test(stage1416Src));
check('ステージ14の鮮度判定は霧の停止後も残っている',
  stage1416Src.includes('__stage14FreshnessMult = stage14ZoneFreshnessMult(zone)'));
check('ステージ15は visualDt=0 で丸ごと止まる',
  /if \(!\(visualDt > 0\)\) return;\s*\n\s*if \(stage15SandPoints/.test(stage1416Src));
check('ステージ15の湿砂の目標色を使い回す',
  stage1416Src.includes('stage15WetColorDried') && stage1416Src.includes('stage15WetColorWet')
  && !stage1416Src.includes('new THREE.Color(state.dried'));

console.log('\n[3] 毎フレームの重複・確保・書き直しの削減');
const syncStart = mainSrc.indexOf('function syncFieldUiBlocked()');
const syncEnd = mainSrc.indexOf('\n}\n', syncStart);
const syncBody = mainSrc.slice(syncStart, syncEnd);
check('syncFieldUiBlocked がオーバーレイ走査を二重に呼ばない',
  syncStart >= 0 && !syncBody.includes('const anyOverlayOpen')
  && syncBody.includes('isFieldMenuOpen()'));
check('isFieldMenuOpen 側にはオーバーレイ走査が残っている',
  /function isFieldMenuOpen\(\) \{[\s\S]{0,900}isAnyOverlayVisible\(\)/.test(mainSrc));
check('戦闘モデルの表示更新で結合配列を作らない',
  !mainSrc.includes('[...(window.allyModels || []), ...(window.enemyBattleModels || [])]'));
check('Lvラベルは隠れたあと書き直さない',
  mainSrc.includes("if (label.style.display !== 'none') label.style.display = 'none';"));
check('updateAttackMotions は作業用配列を使い回す',
  fxSrc.includes('self._scratch || (self._scratch = [])')
  && fxSrc.includes('self._scratch.length = 0;')
  && !fxSrc.includes('const all = [...allyModels, ...enemyBattleModels.filter(Boolean), ...defeatingModels.filter(Boolean)];'));
check('攻撃アニメ有無の判定で結合配列を作らない',
  fxSrc.includes('allyModels.some(hasAtkAnim) || enemyBattleModels.some(hasAtkAnim)'));
check('会話話者フェードが無い間は配列コピーをしない',
  storySrc.includes('dialogueTalkFadeOuts.length ? dialogueTalkFadeOuts.slice() : dialogueTalkFadeOuts'));

console.log('\n[4] residentBlend の寄せ切り早期終了 (実働確認)');
{
  const start = fxSrc.indexOf('function residentBlend(');
  const end = fxSrc.indexOf('function residentScaleFactor(');
  const fnSrc = fxSrc.slice(start, end)
    .replace('function residentBlend(mesh: any, key: string, target: number, rate: number = 12, initial: number = 0): number',
      'function residentBlend(mesh, key, target, rate = 12, initial = 0)');
  let nowMs = 1000;
  const sandbox = {
    battleNow: () => nowMs,
    battleFxStepSeconds: (prev, now) => (now > prev ? Math.min(0.05, (now - prev) / 1000) : 0),
  };
  vm.createContext(sandbox);
  vm.runInContext(fnSrc + '\nthis.residentBlend = residentBlend;', sandbox);
  const mesh = { userData: { _x: 1, _xPrevMs: 900 } };
  check('寄せ切り後は目標そのものを返す', sandbox.residentBlend(mesh, '_x', 1, 12, 1) === 1);
  check('寄せ切り後も時刻だけは記録される', mesh.userData._xPrevMs === 1000);
  nowMs = 1016;
  const next = sandbox.residentBlend(mesh, '_x', 2, 12, 1);
  const expected = 1 + (2 - 1) * (1 - Math.exp(-12 * 0.016));
  check('目標が変われば従来どおり指数で寄せる', Math.abs(next - expected) < 1e-9);
  check('モデルが無い場合は目標を返す', sandbox.residentBlend(null, '_x', 3) === 3);
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
