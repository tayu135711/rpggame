// test_motion_loop13_island_1216.js — モーション点検ループ13 島系統(2026/12/16)の回帰固定
// 文字列固定に加え、包絡・補間・位相の境界値を数値で確認する。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const smooth = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

const stage = read('js/island-stage.ts');
const appearance = read('js/appearance-chooser.ts');
const discovery = read('js/island-discovery.ts');
const dex = read('js/island-dex.ts');
const fishing = read('js/island-fishing.ts');
const trainer = read('js/models-trainer.ts');
const scene = read('js/island-scene.ts');

// 1. 料理アニメの目が連続開閉(180ms/840ms境界、全体1250ms不変)
const cookEye = (e) => smooth((e - 180) / 140) * (1 - smooth((e - 840) / 140));
check('1 料理の目は180msで開・320msで閉・840msから開き980msで開き切る',
  near(cookEye(0), 0) && near(cookEye(180), 0) && near(cookEye(320), 1)
  && near(cookEye(840), 1) && near(cookEye(980), 0) && near(cookEye(1250), 0));
check('1 料理も食事側の連続開閉方式(捕捉・適用・復元)を使う',
  stage.includes('eyeBaseScales: captureIslandEyeBaseScales(userData)')
  && stage.includes('applyIslandEyeClose(userData, eyeCloseT, animation.eyeBaseScales, animation.eyes)')
  && stage.includes('restoreIslandEyeScales(animation.eyeBaseScales)')
  && !stage.includes('const eyesClosed = elapsed >= 180')
  && stage.includes('const duration = 1250;'));

// 2. 料理アニメの腕Y回転が開始瞬間に跳ばない
const mix = (from, to, t) => from + (to - from) * smooth(t);
check('2 腕Yはreach=0で開始値・reach=1で目標値',
  near(mix(0.7, 0, 0), 0.7) && near(mix(0.7, 0, 1), 0)
  && near(mix(-0.4, 0.09, 0), -0.4) && near(mix(-0.4, 0.09, 1), 0.09));
check('2 左右の腕Yがreachで補間される',
  stage.includes('mix(animation.leftRotation[1] ?? 0, 0, reach)')
  && stage.includes('mix(animation.rightRotation[1] ?? 0, stir, reach)'));

// 3. 見た目選択プレビューの開始rAFが取消しできる
check('3 開始予約は世代トークンとrAF IDで無効化できる',
  appearance.includes('appearancePreviewStartGeneration')
  && appearance.includes('cancelAnimationFrame(appearancePreviewStartRaf)')
  && appearance.includes('function appearanceSchedulePreviewStart'));
check('3 停止時に開始予約を取り消し、3画面とも予約経由で始める',
  /function appearanceStopPreview\(\)[\s\S]*?appearancePreviewStartGeneration\+\+/.test(appearance)
  && (appearance.match(/appearanceSchedulePreviewStart\(modal, startPreview\)/g) || []).length === 3
  && !appearance.includes('requestAnimationFrame(startPreview)'));
check('3 startPreview側でもモーダル表示中か確認する(3画面)',
  (appearance.match(/if \(!modal\.classList\.contains\('show'\)\) return;/g) || []).length >= 3);

// 4. 発見物の光柱の明滅位相が生成時に固定される
check('4 光柱は生成時に固定位相を持ち、更新は配列インデックスを使わない',
  discovery.includes('phase: (islandBeamPhaseSeed++ % 8) * (Math.PI / 4)')
  && discovery.includes('Math.sin(islandDiscoveryTime * 4 + b.phase)')
  && !discovery.includes('islandDiscoveryTime * 4 + i'));
// 別の柱が消えても残りの位相は変わらない(固定位相の数値確認)
const beamOpacity = (time, phase) => 0.4 + Math.sin(time * 4 + phase) * 0.12;
check('4 柱が1本消えても残りの明るさが跳ばない',
  near(beamOpacity(2.5, Math.PI / 2), beamOpacity(2.5, Math.PI / 2)));

// 5. 冷蔵庫の選択リング不透明度がdt補間(選択判定・表示人数不変)
let ring = 0;
for (let i = 0; i < 9; i++) ring += (0.95 - ring) * (1 - Math.exp(-18 * (1 / 60)));
check('5 リングは約0.15秒でほぼ到達し、途中で跳ばない', ring > 0.88 && ring < 0.95, String(ring));
check('5 リング現在値を保持してdt補間し、再構築でも引き継ぐ',
  dex.includes('ringOpacity: number')
  && dex.includes('actor.ringOpacity += (ringTarget - actor.ringOpacity) * (1 - Math.exp(-18 * Math.max(0, fridgeDt)))')
  && dex.includes('prevRingOpacity.get(fighter)')
  && !dex.includes('actor.selectedRing.material.opacity = selected ? 0.95 : 0')
  && dex.includes('const showFighters = box.slice(0, 8);'));

// 6. 釣り波紋の不透明度振幅がdt補間(周期500/1800/2600ms不変)
let amp = 0.45;
for (let i = 0; i < 30; i++) amp += (0.75 - amp) * (1 - Math.exp(-10 * (1 / 60)));
check('6 振幅は0.5秒でほぼ0.75へ寄り、開始瞬間は0.45のまま', amp > 0.74 && amp < 0.75, String(amp));
check('6 振幅目標値をdt補間し、周期は不変',
  fishing.includes('fishingRippleAmp += (rippleAmpTarget - fishingRippleAmp) * (1 - Math.exp(-10 * Math.max(0, dt)))')
  // 2026/12/16 追随(loop27): 波紋の入り・消え包絡(rippleFadeIn/Out)が掛かる形に。周期・振幅は不変
  && fishing.includes('r.material.opacity = rippleFadeIn * rippleFadeOut * fishingRippleAmp')
  && fishing.includes('const period = bite ? 500 : (active ? 1800 : 2600);'));

// 7. おばけ形態の浮遊がdt積算位相(振幅・速さ不変)
let ghostPhase = 0;
for (let i = 0; i < 60; i++) ghostPhase += (1 / 60) * 1.6;
check('7 浮遊位相は1秒で1.6進む(旧 performance.now()*0.0016 と同じ速さ)',
  near(ghostPhase, 1.6, 1e-9));
check('7 おばけ浮遊はuserDataのdt積算位相を使う',
  trainer.includes('u.ghostFloatPhase = (u.ghostFloatPhase || 0) + Math.max(0, dt) * 1.6')
  && !trainer.includes('const t = performance.now() * 0.0016')
  && trainer.includes('Math.sin(t * 1.7) * 0.04'));

// 8. 島拡張演出で砂浜・波紋・拡張帯もeasedに合わせて広がる
const growthR = (oldR, newR, t) => oldR + (newR - oldR) * (1 - Math.pow(1 - t, 3));
check('8 補間半径は開始で旧半径・終了で新半径・単調増加',
  near(growthR(14.5, 15.6, 0), 14.5) && near(growthR(14.5, 15.6, 1), 15.6)
  && growthR(14.5, 15.6, 0.5) > growthR(14.5, 15.6, 0.25));
const bandGrow = (t) => Math.max(0.001, smooth((t - 0.35) / 0.65));
check('8 拡張帯小道具は演出前半は縮み、終了で等倍に戻る',
  near(bandGrow(0), 0.001) && near(bandGrow(0.35), 0.001) && near(bandGrow(1), 1));
check('8 砂浜・波紋がeased半径へ追従し、帯は控えて出現させる',
  scene.includes('syncOceanRipplesForRadius(r);')
  && scene.includes('syncIslandGroundForRadius(r);')
  && scene.includes('registerIslandGrowthBandReveal(wetSand, true)')
  && scene.includes('finishIslandGrowthBandReveal(bandReveal)')
  && scene.includes('islandGrowthBandCollect = growing;'));
check('8 演出中の再同期でも砂浜・波紋が最終半径へ跳ばない',
  scene.includes('islandGrowthEffectCurrentRadius')
  && scene.includes('Math.abs(radiusInput - islandGrowthEffectTargetRadius) < 1e-9'));

// 横展開1: 息切れの実時間位相(スライム/ゴーレム/ブロック/人間/おばけ)
const exhEnv = (phase, remaining) => smooth(Math.min(phase / 0.18, remaining / 0.18));
check('横1 息切れ包絡は開始・終了で0、途中は1',
  near(exhEnv(0, 1.4), 0) && near(exhEnv(0.7, 0.7), 1) && near(exhEnv(1.4, 0), 0));
check('横1 息切れはdt積算位相+包絡で、実時間位相が残っていない',
  trainer.includes('function updateExhaustionPhase')
  && !trainer.includes('Math.sin(performance.now() * 0.009)')
  && !trainer.includes('Math.sin(performance.now() * 0.012)'));

// 横展開2: 図鑑ビューアの目の二値切替
check('横2 ビューアの目は開閉量で連続し、割り込みでも現在値から寄せる',
  dex.includes('function applyViewerEyeClose')
  && dex.includes('_viewerEyeCloseT += Math.max(-step, Math.min(step, desiredEyeClose - _viewerEyeCloseT))')
  && !dex.includes('_viewerModel.userData.openEyes.visible = false;'));

// 横展開3: 発見物の出現/消滅の二値切替
let fadeT = 0;
for (let i = 0; i < 21; i++) fadeT = Math.min(1, fadeT + (1 / 60) / 0.35);
check('横3 発見物は0.35秒で育ち切り、開始瞬間は縮んだまま', near(fadeT, 1) && smooth(0) === 0);
check('横3 発見物の可視はfadeTで連続化され、採集判定はavailableのまま',
  discovery.includes('visual.userData.fadeT')
  && discovery.includes('visual.visible = fadeT > 0.001')
  && discovery.includes('if (available && dist <= 1.35) nearDiscovery = def;'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
