// test_boss_dialogue_backdrop.js — ボス会話の背景の工夫の固定 (2026/12/15)
// ユーザー要望「もう少し背景とか工夫して」への対応:
// - ステージのテーマ色で光輪・旗の柱・紋様の絨毯・光の粒の舞台セットを置く
// - 暗いテーマ(ステージ11)でも光輪が背景に沈まない明るさを保つ
// - 巨大ボス・スマホ横持ちでもセットが主人公や画面を覆いすぎない
// - 点光源は増やさない。敵リストに入れず、会話終了で全部片付ける
// - 衛兵隊長・タケオの初回会話にも同じ背景が効く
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
const lum = (c) =>
  (0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)) / 255;

const palette = loadActualFunction('js/main.ts', 'bossDialogueBackdropPalette', {}).invoke;
const plan = loadActualFunction('js/main.ts', 'bossDialogueBackdropPlan', {}).invoke;

// ステージ1(ケーキ・ピンク) / 2(和菓子・茶) / 11(深淵・暗い紫) / 9(城・紫)
const s1 = palette(['#ff9fc6', '#ff5f9e']);
const s2 = palette(['#c98a5a', '#8a5a2e']);
const s11 = palette(['#3a1a52', '#0a0612']);
const s9 = palette(['#8a5aa8', '#2a1830']);
check('テーマ色ごとに違う配色になる(ステージの色を活かす)',
  s1.primary !== s2.primary && s2.primary !== s11.primary && s1.glow !== s11.glow,
  `s1=${s1.primary.toString(16)} s2=${s2.primary.toString(16)} s11=${s11.primary.toString(16)}`);
check('暗いテーマでも光輪の色が背景に沈まない明るさを保つ',
  lum(s11.glow) >= 0.65 && lum(s11.primary) >= 0.40 && lum(s9.glow) >= 0.65,
  `s11 glow lum=${lum(s11.glow).toFixed(2)} primary lum=${lum(s11.primary).toFixed(2)}`);
check('明るいテーマは白飛びさせない',
  lum(s1.primary) < 0.85 && lum(s2.primary) < 0.75,
  `s1 lum=${lum(s1.primary).toFixed(2)} s2 lum=${lum(s2.primary).toFixed(2)}`);
const fallback = palette(null);
check('テーマ色が無いステージでも既定の配色で出る',
  Number.isFinite(fallback.primary) && lum(fallback.glow) >= 0.65);
check('壊れた色文字列でも落ちない',
  Number.isFinite(palette(['red', '']).primary));

// 通常ボス(高さ3.6)・PC
const normal = plan({ bossHeight: 3.6, bossSpan: 3.0, separation: 2.9, aspect: 1280 / 720 });
check('通常ボスの光輪はボスを囲む大きさで、頭上へはみ出しすぎない',
  normal.haloRadius > 1.8 && normal.haloY + normal.haloRadius < 3.6 * 1.25,
  `r=${normal.haloRadius.toFixed(2)} top=${(normal.haloY + normal.haloRadius).toFixed(2)}`);
check('旗の柱は主人公の立ち位置を越えない',
  normal.pillarOffset < 2.9 && normal.pillarOffset > 1.2,
  `offset=${normal.pillarOffset.toFixed(2)}`);
check('柱はボスより少し高く、入口らしく立つ',
  normal.pillarHeight > 3.6 && normal.pillarHeight < 4.6,
  `h=${normal.pillarHeight.toFixed(2)}`);

// 巨大ボス(おにぎりロード級)・スマホ横持ち
const giantPhone = plan({ bossHeight: 4.3, bossSpan: 5.5, separation: 3.2, aspect: 740 / 360 });
const giantPc = plan({ bossHeight: 4.3, bossSpan: 5.5, separation: 3.2, aspect: 1280 / 720 });
check('巨大ボスでも柱が主人公に重ならない(間隔で止まる)',
  giantPhone.pillarOffset <= 3.2 * 0.60 + 0.001,
  `offset=${giantPhone.pillarOffset.toFixed(2)}`);
check('スマホ横持ちは光輪と粒を控えめにする',
  giantPhone.haloRadius <= giantPc.haloRadius
    && giantPhone.particleCount < giantPc.particleCount,
  `phone r=${giantPhone.haloRadius.toFixed(2)} pc r=${giantPc.haloRadius.toFixed(2)}`);

// 衛兵会話(離れている): 柱はボスの幅で決まり、遠くへ飛ばない
const guard = plan({ bossHeight: 3.1, bossSpan: 3.5, separation: 14, aspect: 1280 / 720 });
check('衛兵会話でも柱は衛兵の脇に立つ(主人公側へ寄らない)',
  guard.pillarOffset < 3.0, `offset=${guard.pillarOffset.toFixed(2)}`);
// タケオ(小さい相手)でもセットが破綻しない
const takeo = plan({ bossHeight: 1.8, bossSpan: 1.2, separation: 14, aspect: 1280 / 720 });
check('タケオの会話でも光輪・柱が本人に合った大きさになる',
  takeo.haloRadius >= 1.25 && takeo.pillarHeight >= 2.0 && takeo.carpetRadius >= 1.5,
  `r=${takeo.haloRadius.toFixed(2)} pillar=${takeo.pillarHeight.toFixed(2)}`);

const main = read('js/main.ts');
const stage9 = read('js/maze-stage9.ts');
const css = read('css/style.css');

check('会話開始で背景セットを置き、壁フェードの後に作る(セット自体は薄くしない)',
  main.indexOf('fadeBossDialogueWalls(st);') >= 0
    && main.indexOf('buildBossDialogueBackdrop(st,') > main.indexOf('fadeBossDialogueWalls(st);'));
check('背景セットはテーマ色(STAGE_THEME_COLORS)から配色を作る',
  main.includes('STAGE_THEME_COLORS') && main.includes('bossDialogueBackdropPalette('));
check('門前会話はステージ番号を渡す(そのステージの色になる)',
  /startBossGateDialogueStaging[\s\S]{0,4000}?stageNo,\n  \}\);/.test(main));
check('衛兵隊長・タケオの会話にも背景セットが効く(ステージ9の色)',
  (stage9.match(/stageNo: 9/g) || []).length === 2);
check('点光源を増やさない(発光素材と粒子だけ)',
  !/buildBossDialogueBackdrop[\s\S]*?PointLight/.test(
    main.slice(main.indexOf('function buildBossDialogueBackdrop'),
      main.indexOf('function updateBossDialogueBackdrop')))
    && main.includes('MeshBasicMaterial') && main.includes('THREE.Points'));
check('背景セットは敵リストに入れない(接触・エンカウントなし)',
  !/buildBossDialogueBackdrop[\s\S]{0,9000}?enemies\.push/.test(main));
check('会話終了で背景セットを破棄する(場面切替・戦闘開始でも残らない)',
  main.includes('disposeBossDialogueBackdrop(st);')
    && /function disposeBossDialogueBackdrop[\s\S]{0,1200}?geometry\.dispose/.test(main));
check('背景セットは会話カメラの寄せに合わせてフェードし、光輪と粒が動く',
  main.includes('updateBossDialogueBackdrop(st, e, now);')
    && main.includes('backdropHalo.rotation.z'));
check('画面端の暗転は会話ボックスより背面で、操作を邪魔しない',
  css.includes('#boss-dialogue-vignette')
    && /#boss-dialogue-vignette \{[^}]*pointer-events: none/.test(css)
    && /#boss-dialogue-vignette \{[^}]*z-index: calc\(var\(--z-hud\) \+ 2\)/.test(css)
    && css.includes('body.boss-dialogue-staging #boss-dialogue-vignette'));
check('暗転にテーマ色を渡す',
  main.includes("setProperty('--boss-dialogue-tint'") && css.includes('var(--boss-dialogue-tint'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
