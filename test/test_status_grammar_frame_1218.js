/** 状態文法＋枠の形 (2026/12/18): 極性・軸・姿勢・枠描画の固定 */
const fs = require('fs'); const path = require('path');
const { stripTypeScriptTypes } = require('node:module');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const sceneSrc = read('js/battle-scene.ts'); const fxSrc = read('js/battle-effects.ts');
const uiSrc = read('js/battle-ui.ts'); const cssSrc = read('css/style.css');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
function segment(src, a, b) { const i = src.indexOf(a); const j = src.indexOf(b, i + 1); return (i >= 0 && j > i) ? src.slice(i, j) : ''; }
const code = segment(sceneSrc, 'function getStatusGrammarState', '\nfunction statusGrammarReduced')
  + segment(sceneSrc, 'function drawStatusFrameCorners', '\nconst statusOverheadTextureCache');
const api = new Function(stripTypeScriptTypes(code) + '\nreturn { getStatusGrammarState, computeStatusGrammarPose, drawStatusFrameCorners };')();
const S = api.getStatusGrammarState, P = api.computeStatusGrammarPose;

check('なし: 極性なし・姿勢は無変化', S({ hp: 10 }).polarity === null && P(S({ hp: 10 }), 1, false).y === 0);
check('攻撃↑: バフ・前へ・開く', (() => { const s = S({ hp: 10, atkBuffTurns: 3 }); const p = P(s, 0, false); return s.polarity === 'buff' && s.atk === 1 && p.z > 0 && p.armSpread > 0 && p.y > 0; })());
check('攻撃↓: デバフ・後ろへ・閉じる', (() => { const s = S({ hp: 10, atkDebuffTurns: 3 }); const p = P(s, 0, false); return s.polarity === 'debuff' && p.z < 0 && p.armSpread < 0; })());
check('防御は倍率の向き: mult<1 有利 / mult>1 不利', S({ hp: 10, defBuffTurns: 2, defBuffMult: 0.7 }).def === 1 && S({ hp: 10, defBuffTurns: 2, defBuffMult: 1.3 }).def === -1);
check('防御↑は左右に広がる', P(S({ hp: 10, defBuffTurns: 2, defBuffMult: 0.7 }), 0, false).scaleX > 1.05);
check('速さは倍率の向きとテンポ', S({ hp: 10, spdBuffTurns: 2, spdBuffMult: 1.3 }).tempo > 1.4 && S({ hp: 10, spdBuffTurns: 2, spdBuffMult: 0.7 }).tempo < 0.7);
check('会心↑: バフ・閃きで伸びる', (() => { const s = S({ hp: 10, critBuffTurns: 2 }); return s.crit === 1 && Math.max(...[0, .5, 1, 1.5].map(t => P(s, t, false).scaleY)) > 1.05; })());
check('挑発: 中立', S({ hp: 10, tauntTurns: 2 }).polarity === 'neutral');
check('おこり: 不利優先・暴れる', (() => { const s = S({ hp: 10, angerTurns: 2 }); return s.polarity === 'debuff' && s.ailment === 'anger' && s.tempo > 1.4; })());
check('両方: 二重枠の極性', S({ hp: 10, atkBuffTurns: 2, dotTurns: 2 }).polarity === 'both');
check('行動不能: 足止め/きぜつ/にらまれ/腐敗', [{ bound: true }, { stunTurns: 1 }, { glareTurns: 1 }, { rotting: true }].every(e => S({ hp: 10, ...e }).unable));
check('残り1ターン: 半分まで戻す', (() => { const a = P(S({ hp: 10, atkBuffTurns: 3 }), 0, false); const b = P(S({ hp: 10, atkBuffTurns: 1 }), 0, false); return S({ hp: 10, atkBuffTurns: 1 }).lastTurn && b.y < a.y && b.y > 0; })());
check('たおれたら消える', S({ hp: 0, atkBuffTurns: 2 }).polarity === null);
check('ぼうぎょ中は枠を出さない(極性なし)', S({ hp: 10, defending: true }).polarity === null);
check('大技予告は危険印として残る', S({ hp: 10, ultimateCharged: true }).danger === true);
check('状態異常の振る舞いが分かれる', (() => {
  const kinds = [{ dotTurns: 2, dotLabel: 'どく' }, { dotTurns: 2, dotLabel: 'やけど' }, { confuseTurns: 2 }, { angerTurns: 2 }, { bound: true }, { rotting: true }]
    .map(e => S({ hp: 10, ...e }).ailment);
  return JSON.stringify(kinds) === JSON.stringify(['poison', 'burn', 'confuse', 'anger', 'bound', 'rot']);
})());
check('reduced: 姿勢は残り振動だけ弱まる', (() => {
  const s = S({ hp: 10, confuseTurns: 2 });
  const full = Math.max(...[0, .3, .6, .9].map(t => Math.abs(P(s, t, false).rotZ)));
  const red = Math.max(...[0, .3, .6, .9].map(t => Math.abs(P(s, t, true).rotZ)));
  const buffRed = P(S({ hp: 10, atkBuffTurns: 2 }), 0, true);
  return red < full && buffRed.y > 0 && buffRed.armSpread > 0;
})());
check('枠の角: 開く/折れる/直角で頂点が逆向き', (() => {
  const pts = (bend) => { const a = []; const ctx = { beginPath() {}, moveTo() {}, lineTo(x, y) { a.push([x, y]); }, stroke() {} };
    api.drawStatusFrameCorners(ctx, 64, 64, 50, bend, '#fff', 10); return a[0]; };
  return pts(10)[0] === 4 && pts(-10)[0] === 24 && pts(0)[0] === 14;
})());
check('配線: 待機(通常/ボス)へ姿勢、頭上へ枠、バッジ中立', fxSrc.includes('applyStatusGrammarPose(mesh, breathPhase)')
  && (fxSrc.match(/applyStatusGrammarPose\(mesh, breathPhase\)/g) || []).length >= 2
  && sceneSrc.includes('syncStatusGrammarVisual(entity, model)')
  && sceneSrc.includes("polarity === 'both'")
  && uiSrc.includes("kind: 'neutral'") && cssSrc.includes('.status-badge-neutral'));
check('数値・判定に触らない(表示関数のみ)', !segment(sceneSrc, 'function getStatusGrammarState', '\nfunction statusGrammarReduced').match(/\.hp\s*=|damage|reward/i));
if (failed) { console.error(`${failed} checks failed`); process.exit(1); }
console.log('all checks passed');
