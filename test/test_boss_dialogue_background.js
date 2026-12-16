// test_boss_dialogue_background.js — ボス会話の背景の見直しの固定 (2026/12/15)
// ユーザー感想「ボス会話の背景エフェクトは逆にいらない」への対応:
// - 光輪・旗の柱・紋様の絨毯・光の道・漂う粒・画面端の暗転(舞台セット)を外す
// - 背景そのものの工夫: 背景に壁・装飾が入る側から撮る、寄せて
//   空と地面の空白を減らす、薄くする壁は体を隠すものだけに絞る、
//   門は薄くしない、暗いステージでも沈まないよう既存の光を上げる
// - 2026/12/15 もう一段: 明るさ(環境光×1.55・太陽光×1.35)と寄せを
//   上げ、注視点を下げて足元が会話ボックスに沈まないようにする
// - 点光源は増やさない。敵リストに入れない。会話終了で光と壁を戻す
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const computeShot = loadActualFunction('js/main.ts', 'computeBossDialogueShot', {
  FIELD_CAMERA_BASE_FOV: 45,
}).invoke;
const lightBoost = loadActualFunction('js/main.ts', 'bossDialogueLightBoost', {}).invoke;
const lightIntensity = loadActualFunction('js/main.ts', 'bossDialogueLightIntensity', {
  bossDialogueLightBoost: lightBoost,
}).invoke;
const sideScore = loadActualFunction('js/main.ts', 'bossDialogueSideScore', {}).invoke;

// 画面上の位置を簡易投影で求める(横: -1..1、縦: 0=上端 1=下端)
function project(shot, x, y, z, aspect) {
  const fx = shot.lookX - shot.camX, fy = shot.lookY - shot.camY, fz = shot.lookZ - shot.camZ;
  const fl = Math.hypot(fx, fy, fz);
  const f = [fx / fl, fy / fl, fz / fl];
  let r = [f[2], 0, -f[0]];
  const rl = Math.hypot(r[0], r[1], r[2]) || 1;
  r = r.map((v) => -v / rl);
  const u = [
    r[1] * f[2] - r[2] * f[1],
    r[2] * f[0] - r[0] * f[2],
    r[0] * f[1] - r[1] * f[0],
  ];
  const d = [x - shot.camX, y - shot.camY, z - shot.camZ];
  const depth = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  const tanHalf = Math.tan((45 * Math.PI / 180) / 2);
  return {
    x: (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / (depth * tanHalf * aspect),
    y: 0.5 - (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / (depth * tanHalf) / 2,
    depth,
  };
}

// 通常の門(ボス高さ3.6・PC): PR #436(距離約7.6)からもう一段寄せて、
// 背景の空白が減る。寄せた分、注視点を下げて足元を持ち上げる
const shot = computeShot({
  bossX: 0, bossZ: -1.35, playerX: 0, playerZ: 1.35,
  bossHeight: 3.6, bossSpan: 3.0, aspect: 1280 / 720, sideSign: 1,
});
const bossTop = project(shot, 0, 3.6, -1.35, 1280 / 720);
const bossFeet = project(shot, 0, 0, -1.35, 1280 / 720);
const playerScreen = project(shot, 0, 0.65, 1.35, 1280 / 720);
check('もう一段寄せてボスを大きく映す(空と地面の空白を減らす)',
  shot.distance < 7.0 && bossFeet.y - bossTop.y > 0.55,
  `dist=${shot.distance.toFixed(2)} bossH=${(bossFeet.y - bossTop.y).toFixed(2)}`);
check('寄せてもボスの全身が会話ボックスの上に入る',
  bossTop.y > 0.01 && bossFeet.y < 0.75,
  `top.y=${bossTop.y.toFixed(2)} feet.y=${bossFeet.y.toFixed(2)}`);
// 2026/12/16: 構図を主人公の真後ろ視点・少し上からに変えたので期待値も合わせる
check('主人公の真後ろからボスと向かい合う構図を保つ',
  Math.abs(playerScreen.x) < 0.05 && Math.abs(playerScreen.x) < 0.95,
  `player.x=${playerScreen.x.toFixed(2)}`);
check('カメラは少し上から(見下ろしすぎない)',
  Math.atan2(shot.camY - shot.lookY, shot.distance) > 8 * Math.PI / 180
    && Math.atan2(shot.camY - shot.lookY, shot.distance) < 20 * Math.PI / 180
    && shot.camY > 2.4 && shot.camY < 3.2,
  `camY=${shot.camY.toFixed(2)} angle=${(Math.atan2(shot.camY - shot.lookY, shot.distance) * 180 / Math.PI).toFixed(1)}deg`);

// 通常の門・スマホ横持ち: 寄せても足元が会話ボックス(上端は画面の
// 約0.63)に沈みすぎない(PR #436は距離約9.9・足元約0.65)
const phone = computeShot({
  bossX: 0, bossZ: -1.35, playerX: 0, playerZ: 1.35,
  bossHeight: 3.6, bossSpan: 3.0, aspect: 740 / 360, sideSign: 1,
});
const phoneTop = project(phone, 0, 3.6, -1.35, 740 / 360);
const phoneFeet = project(phone, 0, 0, -1.35, 740 / 360);
check('スマホ横持ちでも寄せて、足元が会話ボックスに沈みすぎない',
  phone.distance < 9.4 && phoneTop.y > 0.05 && phoneFeet.y < 0.66,
  `dist=${phone.distance.toFixed(2)} top.y=${phoneTop.y.toFixed(2)} feet.y=${phoneFeet.y.toFixed(2)}`);

// 巨大ボス・スマホ横持ちでも全身が入る
const giant = computeShot({
  bossX: 0, bossZ: -1.35, playerX: 0, playerZ: 1.85,
  bossHeight: 4.3, bossSpan: 5.5, aspect: 740 / 360, sideSign: 1,
});
const giantTop = project(giant, 0, 4.3, -1.35, 740 / 360);
const giantFeet = project(giant, 0, 0, -1.35, 740 / 360);
check('巨大ボスはスマホ横持ちでも全身が会話ボックスの上に入る',
  giant.distance > shot.distance && giant.distance < 11.2
    && giantTop.y > 0.05 && giantFeet.y < 0.66,
  `dist=${giant.distance.toFixed(2)} top.y=${giantTop.y.toFixed(2)} feet.y=${giantFeet.y.toFixed(2)}`);

// ステージ11のおにぎりロード (高さ4.3・最大幅7.6)・740x360。
// 通常の会話ボックスは名前行+2行で約123.6px、下余白24pxのため上端は
// 画面の約0.590に来て足元約0.629を隠す。短い横画面のボス会話だけ
// 余白を詰めたCSSでは上端が約0.696になり、足元が隠れない。
const stage11 = computeShot({
  bossX: 0, bossZ: -1.6, playerX: 0, playerZ: 1.6,
  bossHeight: 4.3, bossSpan: 7.6, aspect: 740 / 360, sideSign: 1,
});
const stage11Top = project(stage11, 0, 4.3, -1.6, 740 / 360);
const stage11Feet = project(stage11, 0, 0, -1.6, 740 / 360);
const compactDialogueTop = (360 - 12 - (28 + 4 + 14 * 1.55 * 2 + 22)) / 360;
check('ステージ11巨大ボスの足元は短い横画面用の会話ボックスより上にある',
  stage11Top.y > 0.05 && stage11Feet.y < compactDialogueTop,
  `top.y=${stage11Top.y.toFixed(3)} feet.y=${stage11Feet.y.toFixed(3)} boxTop=${compactDialogueTop.toFixed(3)}`);

// ステージ9衛兵(離れた二人): 主人公が画面端へ押し出されない
const guard = computeShot({
  bossX: 0, bossZ: -7, playerX: 0, playerZ: 7,
  bossHeight: 3.1, bossSpan: 3.5, aspect: 1280 / 720, sideSign: 1,
});
const guardScreen = project(guard, 0, 1.55, -7, 1280 / 720);
const guardPlayer = project(guard, 0, 0.65, 7, 1280 / 720);
check('衛兵会話では両者が画面端に寄りすぎない(背景ごと収まる)',
  Math.abs(guardScreen.x) < 0.9 && Math.abs(guardPlayer.x) < 0.9
    && guardScreen.depth > guardPlayer.depth && guard.distance < 15.2,
  `dist=${guard.distance.toFixed(2)} guard.x=${guardScreen.x.toFixed(2)} player.x=${guardPlayer.x.toFixed(2)}`);

// 明るさ: blend 0で等倍、1でPR #436(環境光×1.30・太陽光×1.18)から
// もう一段上げる。明るいステージ(環境光の最大0.9)でも白飛びさせない
const boost0 = lightBoost(0);
const boost1 = lightBoost(1);
check('会話の明るさは等倍からもう一段上げる(白飛びはさせない)',
  boost0.hemi === 1 && boost0.sun === 1
    && boost1.hemi > 1.45 && boost1.hemi < 1.65
    && boost1.sun > 1.25 && boost1.sun < 1.45 && boost1.sun < boost1.hemi
    && 0.9 * boost1.hemi < 1.45,
  `hemi x${boost1.hemi.toFixed(2)} sun x${boost1.sun.toFixed(2)}`);
check('明るさの倍率は範囲外の入力でも破綻しない',
  lightBoost(-1).hemi === 1 && lightBoost(2).hemi === boost1.hemi);
// 夜間・暗いステージ(元の環境光0.40)は倍率だけでは沈むため下限まで
// 持ち上げ、明るいステージ(環境光0.90)は上限で止めて白飛びさせない
const darkLight = lightIntensity(0.40, 0.20, 1);
const brightLight = lightIntensity(0.90, 0.55, 1);
const restoredLight = lightIntensity(0.40, 0.20, 0);
check('暗いステージは下限まで明るくし、明るいステージは白飛びさせない',
  darkLight.hemi >= 0.92 && darkLight.sun >= 0.42
    && brightLight.hemi <= 1.40 && brightLight.sun <= 0.75
    && restoredLight.hemi === 0.40 && restoredLight.sun === 0.20,
  `dark hemi=${darkLight.hemi.toFixed(2)} sun=${darkLight.sun.toFixed(2)} bright hemi=${brightLight.hemi.toFixed(2)} sun=${brightLight.sun.toFixed(2)}`);

// カメラの側選び: 背景に壁がある側を優先し、遮る壁が多い側を避ける
check('背景に壁・装飾が入る側から撮る',
  sideScore({ foregroundWalls: 2, backgroundWalls: 12, heroLeft: false })
    > sideScore({ foregroundWalls: 2, backgroundWalls: 2, heroLeft: true }));
check('カメラと二人の間を遮る壁が多い側は避ける',
  sideScore({ foregroundWalls: 0, backgroundWalls: 6, heroLeft: false })
    > sideScore({ foregroundWalls: 6, backgroundWalls: 6, heroLeft: true }));
check('同条件なら主人公左・ボス右になる側を選ぶ',
  sideScore({ foregroundWalls: 2, backgroundWalls: 6, heroLeft: true })
    > sideScore({ foregroundWalls: 2, backgroundWalls: 6, heroLeft: false }));

const main = read('js/main.ts');
const stage9 = read('js/maze-stage9.ts');
const css = read('css/style.css');

// 舞台セットが残っていないこと
check('光輪・旗の柱・絨毯・光の粒の舞台セットは無い',
  !main.includes('buildBossDialogueBackdrop')
    && !main.includes('boss-dialogue-backdrop')
    && !main.includes('backdropHalo')
    && !main.includes('backdropParticles'));
check('画面端の暗転は無い',
  !main.includes('boss-dialogue-vignette') && !css.includes('#boss-dialogue-vignette')
    && !css.includes('--boss-dialogue-tint'));
check('衛兵隊長・タケオの会話にも舞台セット用の指定は無い',
  !stage9.includes('stageNo: 9'));

// 背景そのものの工夫
check('カメラの側は背景の壁の量で選ぶ',
  main.includes('bossDialogueSideWallCounts(')
    && main.includes('bossDialogueSideScore({ ...countsPlus, heroLeft: true })'));
check('ボスの門は薄くしない(背景の主役を残す)',
  main.includes('w !== gateMesh'));
check('薄くする壁は二人の体を隠すものだけに絞る',
  main.includes('for (const off of [-0.28, 0, 0.28])')
    && !main.includes('for (const off of [-0.5, 0, 0.5])'));
check('会話の間だけ既存の光を上げ、終わったら戻す',
  main.includes('st.lightSaved = { hemi: hemi.intensity, sun: sun.intensity }')
    && main.includes('bossDialogueLightIntensity(st.lightSaved.hemi, st.lightSaved.sun, e)')
    && main.includes('hemi.intensity = st.lightSaved.hemi;'));
check('短い横画面のボス会話だけ会話ボックスの余白を詰める',
  css.includes('@media (orientation: landscape) and (max-height: 500px)')
    && css.includes('body.boss-dialogue-staging #dialogue-box')
    && css.includes('min-height: 76px')
    && css.includes('body.boss-dialogue-staging #dialogue-portrait')
    && css.includes('width: 28px'));
check('点光源を増やさない(演出の範囲に PointLight を作らない)',
  !/function startBossDialogueStaging[\s\S]*?PointLight/.test(
    main.slice(main.indexOf('function computeBossDialogueShot'),
      main.indexOf('function updateCamera'))));
check('演出モデルは敵リストに入れない(接触・エンカウントなし)',
  !/startBossGateDialogueStaging[\s\S]{0,3000}?enemies\.push/.test(main));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
