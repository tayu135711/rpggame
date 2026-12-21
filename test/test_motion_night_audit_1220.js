/* 夜のバグ点検・戦闘モーション/ボスサイズ/会話構図/見た目記号 2026/12/20
   数値・判定・報酬・解放・セーブ形式・攻撃時間・当たる瞬間は不変。 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; } else { fail++; console.log('NG:', msg); } }

const scene = read('js/battle-scene.ts');
const effects = read('js/battle-effects.ts');
const camera = read('js/battle-camera.ts');
const config = read('js/config.ts');
const main = read('js/main.ts');
const css = read('css/style.css');
const small = read('js/models-name-fix.ts');
const big = read('js/models-name-fix-big.ts');
const common = read('js/models-common.ts');

/* 戦闘モーション */
ok(scene.includes('if (realDt > 250) realDt = 0;'), '戦闘外・復帰で仮想時計が跳ばない');
ok(effects.includes('function battleFxStillAlive'), '対戦でもFXが継続する判定がある');
ok((effects.match(/battleFxStillAlive\(startState\)/g) || []).length === 4, '柱・軌跡・発光・斬撃の4件が対戦対応');
ok(effects.includes('const attackStrikeRatioFor'), '陣営込み着弾比率ヘルパーがある');
ok((effects.match(/\(ATTACK_MOTION_STRIKE_RATIOS as any\)\[a\.type\]/g) || []).length === 1, 'normal直接引きは桜餅の分岐済み1件だけ');
ok(effects.includes('normal_enemy: 0.72'), '敵通常の着弾0.72は不変');
ok(effects.includes('normal_ally:  0.55'), '味方通常の着弾0.55は不変');

/* ボスサイズ・会話構図 */
ok(css.includes('body.boss-dialogue-staging #map-enemy-labels'), '会話中はLvラベルを隠す');
ok(scene.includes('1.65 / (measuredAlly.width * crowdScale)'), '味方横広ボスに横幅上限');
ok(config.includes('const rawH = measured ? measured.height'), 'companionScaleForが実測優先');
ok(camera.includes('const measuredT = targetMesh.userData'), 'コマンドカメラが実測優先');
ok(effects.includes('const measured = (targetMesh as any).userData'), '斬撃弧が実測優先');
ok(main.includes('function bossDialogueChoiceLookLift'), '選択肢表示中の注視点下げがある');
ok(main.includes('viewShot.lookY += st.choiceLift'), '選択肢の持ち上げを構図へ反映');

/* 見た目記号 */
ok(big.includes('const b = nameFixBox(model);'), 'big側の箱がオーラ・記号除外+実測優先');
ok(!/case 1:[\s\S]{0,300}p\.crown/.test(big), 'ケーキ王に王冠を重ねない');
ok(!big.includes('p.crabParts('), 'カニ系に爪・脚・目を重ねない');
ok(!/case 40:[\s\S]{0,300}p\.crown/.test(big), 'おにぎりロードにbig王冠を重ねない');
ok(small.includes('40: (g, b, ev) => { if (ev) nameFixGold(g, b, false); }'), 'おにぎり黄金は王冠なし');
ok(small.includes('preserveBossEyeColor) return'), '保護印の目を染めない');
ok(!common.includes('addDeterminedFaceParts'), '決意顔の後付けがない');
ok(common.includes('!sphereEyePairs.length) { // 夜点検'), '円板の目を球の目と二重にしない');
ok(small.includes('ダークモンブランのピンクの目'), 'ピンクの目保護が残る');

console.log(`test_motion_night_audit_1220: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
