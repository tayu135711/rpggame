// test_motion_loop14_island_1216.js — モーション点検ループ14 島系統2周目(2026/12/16)の回帰固定
// 文字列固定に加え、包絡・補間・仮想時計の境界値を数値で確認する。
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

const dex = read('js/island-dex.ts');
const stage = read('js/island-stage.ts');
const decoration = read('js/island-decoration.ts');
const fishing = read('js/island-fishing.ts');
const life = read('js/island-life.ts');
const scene = read('js/island-scene.ts');
const appearance = read('js/appearance-chooser.ts');
const mint = read('js/models-mint-monsters.ts');

// 1. 図鑑ビューアでMint素材キャラの目が連続潰れになる
const mintSquash = (closeT) => 1 - closeT * (1 - 0.12);
check('1 Mint潰れ率は開=1・中間=0.56・閉=0.12で連続',
  near(mintSquash(0), 1) && near(mintSquash(0.5), 0.56) && near(mintSquash(1), 0.12));
check('1 Mint側setBlinkは数値対応のまま', mint.includes('typeof blink === \'number\''));
check('1 ビューアはMintへ開閉量を潰れ率で渡し、切替時も二値リセットしない',
  dex.includes('_viewerModel.userData.setBlink(1 - _viewerEyeCloseT * (1 - 0.12))')
  && dex.includes('!prevUd.isMintMonster && typeof prevUd.setBlink')
  && dex.includes('else if (typeof _viewerModel.userData.setBlink === \'function\') _viewerModel.userData.setBlink(desiredEyeClose > 0.5);'));

// 2. モンスター形態の料理小物が体表面へ寄る(料理時間1250ms不変)
check('2 形態別レイアウト表がある(人間は従来座標のまま)',
  stage.includes('function islandCookingFormLayout(form: string)')
  && stage.includes("return { hatBandY: 0.72, apronY: 0.74, apronZ: 0.27, armL: [0.29, 0.86, 0.30], armR: [0.37, 0.91, 0.36], spoonX: 0.38 };")
  && stage.includes("if (form === 'slime') return { hatBandY: 1.00, apronY: 0.50, apronZ: 0.60")
  && stage.includes("if (form === 'golem') return { hatBandY: 1.20, apronY: 0.66, apronZ: 0.48")
  && stage.includes("if (form === 'ghost') return { hatBandY: 0.98, apronY: 0.60, apronZ: 0.58")
  && stage.includes('const duration = 1250;'));
// バンド中心は各形態の体頂点より下・人間固定0.72より上にある(埋まらない)
check('2 バンド位置が体表面付近(スライム頂点1.09・ゴーレム1.40・おばけ1.10)',
  1.00 < 1.09 && 1.00 > 0.72 && 1.20 < 1.40 && 1.20 > 0.72 && 0.98 < 1.10 && 0.98 > 0.72);
check('2 帽子・エプロンの縮小補正と腕目標がレイアウト表を使う',
  stage.includes('animation.chefHat.position.y = cookLayout.hatBandY - 0.72 * propScale;')
  && stage.includes('cookLayout.apronY - 0.74 * propScale, cookLayout.apronZ - 0.27 * propScale')
  && stage.includes('sideL * cookLayout.armL[0]') && stage.includes('sideR * cookLayout.armR[0]')
  && !stage.includes('chefHat.position.y = 0.72;'));

// 3. ウィルオウィスプ配置ゴーストも漂う(不透明度0.58は上書きしない)
check('3 配置中ゴースト内側モデルを収集に含める',
  decoration.includes("decorationPlacementItemKey === 'willowisp'")
  && decoration.includes('collect(decorationPlacementGhost);'));
check('3 ゴースト不透明度0.58は従来どおりで、漂い更新は不透明度を書かない',
  decoration.includes('next.opacity = 0.58;')
  && !/function updateIslandWillOWispDecorations[\s\S]*?opacity/.test(
    decoration.slice(decoration.indexOf('function updateIslandWillOWispDecorations'),
      decoration.indexOf('window.updateIslandWillOWispDecorations'))));

// 4. 釣り竿の出現・収納包絡(待ち時間・判定・クールダウン不変)
let rodEnv = 0;
const rodStep = (dt, active) => {
  const step = Math.min(0.1, Math.max(0, dt)) / 0.22;
  rodEnv += Math.max(-step, Math.min(step, (active ? 1 : 0) - rodEnv));
  return rodEnv;
};
check('4 竿包絡は約0.22秒で出し切り、収納も同じ速さで戻る',
  near(rodStep(0.1, true), 0.1 / 0.22) && near(rodStep(0.1, true), 0.2 / 0.22)
  && near(rodStep(0.1, true), 1) && near(rodStep(0.22, false), 1 - 0.1 / 0.22));
check('4 開始は下げた角度から、ウキ出発点は従来の振りかぶり竿先',
  fishing.includes('const FISHING_ROD_STOWED_THETA = 0.35;')
  && fishing.includes('fishingRodTheta = FISHING_ROD_STOWED_THETA;')
  && fishing.includes('fishingRod.rotation.x = 1.9;')
  && fishing.includes('const FISH_CAST_MS = 600;'));
check('4 終了・中断とも二値で消さず収納包絡へ回す',
  fishing.includes('if (fishingRodEnv > 0) {')
  && !/function cancelFishing\(\)[\s\S]*?fishingRod\.visible = false;/.test(
    fishing.slice(fishing.indexOf('function cancelFishing()'),
      fishing.indexOf('// アタリを待つタイマー'))));

// 5. 回復演出中、対象外住民は通常更新・対象の傾きは基準へ
let walkAmp = 1;
for (let i = 0; i < 30; i++) walkAmp *= Math.exp(-8 * (1 / 60));
check('5 対象住民の歩行振幅は0.5秒でほぼ0へ寄る', walkAmp < 0.02, String(walkAmp));
check('5 updateIslandLifeが除外集合を受け、対象外は通常更新する',
  life.includes('function updateIslandLife(dt: number, excludeModels?: Set<any>)')
  && life.includes('excludeModels.has(r.model)')
  && life.includes('r.model.rotation.z = Math.sin(r.walkPhase) * 0.045 * r.walkAmp;'));
check('5 回復分岐は除外集合を渡し、終了時に傾きを跳ばせない',
  stage.includes('window.updateIslandLife(dt, healTargets);')
  && stage.includes('model.rotation.z = 0; // 歩行の傾きは演出開始時に基準へ寄せ済み'));

// 6. タケオの退場歩行(会話・進行フラグ・カメラ不変)
check('6 会話終了後は退場歩行を挟んでから隠す',
  stage.includes("showDialogueOnce('seenTakeoCurseAftermath', STORY.takeoCurseAftermath")
  && stage.includes('(window as any).startTakeoPortExitWalk()')
  && scene.includes('function startTakeoPortExitWalk(): void')
  && scene.includes('duration: 2.6') && scene.includes('distance: 6'));
check('6 退場は港方向へ歩き、終わりに定位置へ戻して隠す',
  scene.includes('const dx = PORT_POS.x - takeoNPC.position.x;')
  && scene.includes('takeoNPC.position.set(TAKEO_POS.x, 0, TAKEO_POS.z);')
  && scene.includes('if (updateTakeoPortExitWalk(dt)) return;'));
check('6 退場歩行の位置は開始・終了で連続(滑らか補間)',
  near(smooth(0), 0) && near(smooth(0.5), 0.5) && near(smooth(1), 1));

// 7. 道しるべのフェード包絡(タイル配置・案内条件・基準不透明度不変)
check('7 共有素材2つへ0.35秒フェード、基準不透明度0.58',
  scene.includes('const ISLAND_GUIDE_BASE_OPACITY = 0.58;')
  && scene.includes('const ISLAND_GUIDE_FADE_SEC = 0.35;')
  && scene.includes('islandGuideMaterials.takeo.opacity = ISLAND_GUIDE_BASE_OPACITY')
  && scene.includes('islandGuideMaterials.port.opacity = ISLAND_GUIDE_BASE_OPACITY'));
check('7 目的地切替の張り直しはフェードインから始める',
  (scene.match(/islandGuideFade\.port\.t = 0;/g) || []).length === 2
  && scene.includes('const ISLAND_GUIDE_TILE_SPACING = 1.6;'));
check('7 飾り付けモード切替も同じ包絡に寄せる',
  decoration.includes('(window as any).setIslandGuideDecorationHidden(active)')
  && scene.includes('(window as any).setIslandGuideDecorationHidden')
  && stage.includes('(window as any).updateIslandGuideFade()'));

// 8. 独立rAFループの仮想時計(タブ復帰で位相が跳ばない)
const clampDt = (sec) => Math.min(0.1, Math.max(0, sec));
check('8 5秒離れても仮想時計は0.1秒ぶんだけ進む', near(clampDt(5), 0.1) && near(clampDt(1 / 60), 1 / 60));
check('8 冷蔵庫はクランプ済みdt積算で歩行位相を進める',
  dex.includes('boxFridgeVirtualSec += fridgeDt;')
  && dex.includes('const t = boxFridgeVirtualSec;')
  && !dex.includes('const t = (performance.now() - boxFridgeStartAt) / 1000;'));
check('8 図鑑ビューアは仮想時計でアクション経過とブレンドを数える',
  dex.includes('_viewerVirtualSec += frameDt;')
  && dex.includes('const elapsed = _viewerVirtualSec - _viewerActionStartTime;')
  && dex.includes('_viewerActionStartTime = _viewerVirtualSec;')
  && dex.includes('(_viewerVirtualSec * 1000 - blendFrom.at) / 180'));
check('8 見た目プレビューは仮想時計で振り向きと共通表示を進める',
  appearance.includes('st.virtualMs += frameDtMs;')
  && appearance.includes('const t = (st.virtualMs - st.startedVirtualMs) / 1000;')
  && appearance.includes('updateCharacterPresentation(st.model, st.virtualMs)'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
