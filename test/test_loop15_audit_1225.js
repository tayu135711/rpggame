// 2026/12/25 リリース前チェック15周目
const fs = require('fs');
let pass = 0, fail = 0;
function check(name, cond) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const bc = fs.readFileSync('js/battle-commands.ts', 'utf8');
const mm = fs.readFileSync('js/modal-manager.ts', 'utf8');
const be = fs.readFileSync('js/battle-effects.ts', 'utf8');
const mc = fs.readFileSync('js/models-common.ts', 'utf8');
const cam = fs.readFileSync('js/battle-camera.ts', 'utf8');
check('無限・ラッシュ撃破は本線記録外', bc.includes('if ((e as any).isInfiniteBoss || (e as any).isBossRush) return;'));
check('ステージ17未クリアは仮姿題材', mm.includes('stageNo === 17') && mm.includes('pushSpecies(68)'));
check('ステージ11題材補完', mm.includes('stageNo === 11') && mm.includes('pushSpecies(95)'));
check('被弾displayed初期化', be.includes('hitAnim = { displayed: false,'));
check('被弾描画でdisplayed', be.includes('h.displayed = true;'));
check('描画済み被弾は繰り延べない', be.includes('if (pendingHit && pendingHit.displayed) delete mesh.userData.hitAnim;'));
check('本体ワールド箱定義', mc.includes('function modelBodyWorldBox'));
check('本体箱は武器・影・粒を除外', mc.includes('weaponRoot') && mc.includes('statusGrammarVisual') && mc.includes('isSakuramochiBuffAura'));
check('本体箱公開', mc.includes('(window as any).modelBodyWorldBox = modelBodyWorldBox'));
check('構図は本体箱', cam.includes('modelBodyWorldBox(o)'));
const isl = fs.readFileSync('js/island-stage.ts', 'utf8');
check('ジンジャー頭正面', isl.includes("ud.foodMonsterKey === 'gingerbreadMan'") && isl.includes('isGinger ? 6 : 10'));
check('ステージ3はココナッツ', fs.readFileSync('js/config.ts','utf8').includes('ココナッツ大将軍'));
console.log(`loop15 audit: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
