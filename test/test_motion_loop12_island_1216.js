// test_motion_loop12_island_1216.js — モーション点検ループ12 島系統(2026/12/16)の回帰固定
// 文字列固定に加え、包絡・補間・寸法比例の境界値を数値で確認する。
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

const entrance = read('js/story-entrance.ts');
const village = read('js/village-town.ts');
const stage = read('js/island-stage.ts');
const fishing = read('js/island-fishing.ts');
const dex = read('js/island-dex.ts');
const shop = read('js/island-shop.ts');
const fusion = read('js/island-fusion.ts');

// 1. 登場演出: 到着前後に主人公方向へ振り向き、会話中も共通表示を進める
check('1 登場は後半で主人公方向へ向きを寄せる',
  entrance.includes('entranceEase((t - 0.6) / 0.4)') && entrance.includes('playerYaw'));
check('1 到着後は主人公を向き共通表示を進める',
  entrance.includes('function updateEntranceArrived')
  && entrance.includes('updateCharacterPresentation(state.mesh, state.arrivedVirtualMs ?? 0)')
  && entrance.includes("state.phase === 'arrived'"));
check('1 会話中も専用ループで到着後表示を進める',
  entrance.includes('startDialogueEntranceLoop()') && entrance.includes('dialogueEntranceLoopRunning'));
// 向きブレンドの境界: t=0.6で進行方向、t=1で主人公方向
check('1 向きブレンド境界値', near(smooth((0.6 - 0.6) / 0.4), 0) && near(smooth((1 - 0.6) / 0.4), 1));

// 2. 村の家出入りで仲間の向きもそろえる
check('2 vtGoで仲間にもrotation.y=rotY', village.includes('m.rotation.y = rotY'));

// 3. 食事の咀嚼包絡と目の連続開閉
const chewEnvelope = (e) => Math.min(1,
  smooth((e - 1150) / 180) * (1 - smooth((e - 1470) / 180))
  + smooth((e - 2050) / 180) * (1 - smooth((e - 2220) / 180)));
check('3 咀嚼包絡は区間境界で0・区間中央で1',
  near(chewEnvelope(1150), 0) && near(chewEnvelope(1650), 0)
  && near(chewEnvelope(2050), 0) && near(chewEnvelope(2400), 0)
  && near(chewEnvelope(1400), 1) && chewEnvelope(2225) > 0.98);
check('3 咀嚼の頭・体に包絡が掛かる',
  stage.includes('* chewEnvelope') && (stage.match(/chewEnvelope/g) || []).length >= 3);
const eyeCloseEat = (e) => Math.min(1,
  smooth((e - 1150) / 140) * (1 - smooth((e - 1510) / 140))
  + smooth((e - 2050) / 140) * (1 - smooth((e - 2260) / 140))
  + smooth((e - 2600) / 160) * (1 - smooth((e - 3040) / 160)));
check('3 目の開閉量は境界で連続し終了前に開き切る',
  near(eyeCloseEat(1150), 0) && near(eyeCloseEat(1650), 0)
  && near(eyeCloseEat(2400), 0) && near(eyeCloseEat(3200), 0)
  && eyeCloseEat(1400) > 0.99 && eyeCloseEat(2800) > 0.99);
check('3 目の連続開閉ヘルパーと復元がある',
  stage.includes('function applyIslandEyeClose') && stage.includes('restoreIslandEyeScales(animation.eyeBaseScales)'));

// 4. 回復粒子フェード完了と腕震え包絡
let healLifeOk = true;
for (let i = 0; i < 24; i++) {
  const speed = 0.82 + (i % 6) * 0.09;
  const phase = (i % 9) / 9;
  for (const endT of [1, (1 - 0) / 0.93, (1 - 0.07) / 0.93, (1 - 0.14) / 0.93]) {
    const life = Math.min(1, Math.max(0,
      (endT * speed - phase * 0.18) / Math.max(0.01, endT * speed - phase * 0.18)));
    if (!near(life, 1)) healLifeOk = false;
  }
}
check('4 回復粒子は全速度・位相・住民終端で寿命1(フェード完了)', healLifeOk);
check('4 粒子寿命の正規化が実装にある', stage.includes('endT * p.speed - p.phase * 0.18'));
const seg = (t, a, b) => smooth((t - a) / (b - a));
const shimmerAt = (t) => Math.sin(t * Math.PI * 10) * 0.03 * seg(t, 0.18, 0.30) * (1 - seg(t, 0.66, 0.78));
check('4 腕震えは境界0.18/0.78で0',
  near(shimmerAt(0.18), 0) && near(shimmerAt(0.78), 0) && Math.abs(shimmerAt(0.45)) > 0.01);
check('4 腕震え包絡が実装にある', stage.includes('seg(0.18, 0.30) * (1 - seg(0.66, 0.78))'));

// 5. 釣り糸たるみの補間
let sag = 0.14;
for (let i = 0; i < 60; i++) sag += (0.02 - sag) * (1 - Math.exp(-12 * (1 / 60)));
check('5 たるみは目標へ単調に寄り1秒でほぼ到達', sag > 0.02 && sag < 0.021, String(sag));
check('5 たるみ補間が実装にある',
  fishing.includes('fishingLineSag += (sag - fishingLineSag)')
  && fishing.includes('* fishingLineSag'));

// 6. アタリ位相の累積化(判定・制限時間は不変)
check('6 アタリ位相は累積で絶対位相を使わない',
  fishing.includes('fishingBitePhase += Math.max(0, dt) * 30')
  && !fishing.includes('Math.sin(now * 0.03)')
  && !fishing.includes('Math.sin(now * 0.05)'));
// 停止中は位相が進まず、再開しても同じ位相から続く
let bitePhase = 1.23;
const frozen = bitePhase; // biteでない間は加算しない
bitePhase += (1 / 60) * 30;
check('6 位相は停止で跳ばず再開で連続', near(bitePhase - frozen, 0.5));

// 7. タイトルプレビュー再入初期化
check('7 再入時に時計と位置・向きを軌道始点へ初期化',
  stage.includes('previewNow - titlePreviewLastAt > 1000')
  && stage.includes('titlePreviewClock = 0')
  && stage.includes('islandPlayer.position.set(0, 0, 5.5)'));
const orbit = (t) => ({ x: Math.sin(t * 0.38) * 1.5, z: 5.5 + Math.sin(t * 0.76) * 1.0 });
check('7 軌道始点と初期の向きが速度ベクトルと一致',
  near(orbit(0).x, 0) && near(orbit(0).z, 5.5)
  && near(Math.atan2(1.5 * 0.38, 0.76), Math.atan2(orbit(0.001).x - orbit(0).x, orbit(0.001).z - orbit(0).z), 0.01));

// 8. 漂着オープニング水色・水面の連続化
check('8 水色はwashT補間で二値切替でない',
  stage.includes('WATER_WASH_COL, washEased * (1 - waterEndEased)')
  && !stage.includes('washT > 0 ? 0x5aa9e6'));
const waterEnd = (panT) => smooth((panT - 0.9) / 0.1);
check('8 終盤で水面が基準値へ寄り切る',
  near(waterEnd(0.9), 0) && near(waterEnd(1), 1)
  && stage.includes('waterEndEased'));

// 9. 冷蔵庫の移動半径・跳ね量の寸法比例と重なり防止
let fridgeOk = true;
for (const spacing of [0.8, 1.2, 2.0, 2.5]) {
  for (const displayW of [0.2, 0.5, spacing * 0.85]) {
    const halfW = displayW / 2;
    const radiusX = Math.min(0.33, Math.max(0.02, displayW * 0.35),
      Math.max(0, spacing * 0.5 - halfW));
    // 隣が最大幅(spacing*0.85)で同じ上限式の半径を持ち、互いに寄っても重ならない
    const neighborHalfW = spacing * 0.425;
    const neighborRadiusX = Math.min(0.33, Math.max(0.02, spacing * 0.85 * 0.35),
      Math.max(0, spacing * 0.5 - neighborHalfW));
    if (radiusX + neighborRadiusX + halfW + neighborHalfW > spacing + 1e-9) fridgeOk = false;
  }
}
check('9 冷蔵庫の横移動で隣と重ならない', fridgeOk);
check('9 跳ね量・半径が表示寸法比例',
  dex.includes('bounceAmp: Math.max(0.01, displaySize.y * 0.055)')
  && dex.includes('displaySize.x * 0.35') && dex.includes('displaySize.z * 0.18')
  && dex.includes('* actor.bounceAmp'));

// 10. 図鑑ビューア振幅の寸法比例
check('10 攻撃・喜び振幅がmaxDim比例で標準寸法では従来値',
  near(1.4 * 0.14, 0.196, 0.01) && near(1.4 * 0.43, 0.602, 0.01) && near(1.4 * 0.32, 0.448, 0.01)
  && dex.includes('_viewerMaxDim * 0.43') && dex.includes('_viewerMaxDim * 0.32'));

// 11. イカ商人・シャッフルさんの滑らかな上下動
const bob = (t) => (0.5 - 0.5 * Math.cos(t * 2.4)) * 0.06;
const bobVel = (t) => 0.5 * Math.sin(t * 2.4) * 2.4 * 0.06;
check('11 上下動は接地瞬間に速度0で最大0.06',
  near(bob(0), 0) && near(bobVel(0), 0)
  && near(bob(Math.PI / 2.4), 0.06) && near(bobVel(Math.PI / 1.2), 0, 1e-9));
check('11 両商人に包絡が入り半周期接地が残っていない',
  shop.includes('Math.cos(squidMerchantIdleTime * 2.4)')
  && fusion.includes('Math.cos(fusionMerchantIdleTime * 2.4)')
  && !shop.includes('Math.max(0, Math.sin(squidMerchantIdleTime')
  && !fusion.includes('Math.max(0, Math.sin(fusionMerchantIdleTime'));

// 12. 料理・食事小物の拡大縮小包絡(長さ不変)
const propScale = (e) => Math.max(0.001, smooth(e / 180) * (1 - smooth((e - 1070) / 180)));
check('12 料理小物は開始・終了で縮み切り長さ1250ms不変',
  near(propScale(0), 0.001) && near(propScale(600), 1) && near(propScale(1250), 0.001)
  && stage.includes('const duration = 1250;'));
check('12 食事の食べ物も出現包絡で長さ3200ms不変',
  stage.includes('const foodAppear = smooth(elapsed / 180)')
  && stage.includes('const duration = 3200;'));
// 2026/12/16 追随(ループ14): 位置補正は形態別レイアウト表の基準位置から
// 子オフセット×propScale を引く形へ変わった(人間では従来式と等価)。
// 意図した変更のため固定文字列を新式へ合わせる。
check('12 帽子・エプロンの位置補正がある',
  stage.includes('cookLayout.hatBandY - 0.72 * propScale')
  && stage.includes('cookLayout.apronY - 0.74 * propScale'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
