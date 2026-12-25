// 2026/12/25 リリース前チェック周AU(状態異常・バフ/デバフ・食中毒・カビの表示と実判定)。
// 数値・確率・持続ターン・報酬・解放・セーブ形式は変えず、表示と判定の食い違いだけ直した分。
const fs = require('fs');
const path = require('path');
const { stripTypeScriptTypes } = require('node:module');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const scene = read('js/battle-scene.ts');
const ui = read('js/battle-ui.ts');
const commands = read('js/battle-commands.ts');
const online = read('js/online-room.ts');
const pvp = read('js/pvp-battle.ts');
const pkg = JSON.parse(read('package.json'));

// 実関数を抜き出して状態文法・頭上アイコンの実挙動で固定する
function segment(src, a, b) { const i = src.indexOf(a); const j = src.indexOf(b, i + 1); return (i >= 0 && j > i) ? src.slice(i, j) : ''; }
const code = segment(scene, 'function getStatusOverheadEmoji', '\n/* ---')
  + segment(scene, 'function getStatusGrammarState', '\nfunction statusGrammarReduced');
const api = new Function(stripTypeScriptTypes(code) + '\nreturn { getStatusGrammarState, getStatusOverheadEmoji };')();
const S = api.getStatusGrammarState, E = api.getStatusOverheadEmoji;

// 1. 反撃の構え・かばう: バッジだけでなく姿勢文法(バフ枠)と頭上アイコンにも出る
ok(S({ hp: 10, counterStanceTurns: 2 }).polarity === 'buff', '反撃の構えはバフ極性(開く枠)');
ok(S({ hp: 10, coverTurns: 2 }).polarity === 'buff', 'かばうはバフ極性(開く枠)');
ok(E({ hp: 10, counterStanceTurns: 2 }) === '↩️', '反撃の構えの頭上アイコンはバッジと同じ↩️');
ok(E({ hp: 10, coverTurns: 2 }) === '🛡️', 'かばうの頭上アイコンはバッジと同じ🛡️');
ok(S({ hp: 10, counterStanceTurns: 1 }).lastTurn === true, '反撃の構え残り1ターンは半戻し対象');
ok(S({ hp: 0, coverTurns: 2 }).polarity === null, 'たおれたら構えの枠も消える');
// 既存の極性が壊れていないこと(回帰)
ok(S({ hp: 10, tauntTurns: 2 }).polarity === 'neutral', '挑発は中立のまま');
ok(S({ hp: 10, coverTurns: 2, dotTurns: 2, dotLabel: 'どく' }).polarity === 'both', 'かばう+どくは二重枠');
ok(S({ hp: 10, glareTurns: 1 }).lastTurn === true, 'にらみ残り1ターンも半戻し対象(周AU)');

// 2. 部屋コード対戦の挑発バッジは通常戦闘・状態文法と同じ中立(白・直角)
ok(online.includes("label: '挑発中', kind: 'neutral'"), 'PvP挑発バッジは中立');
ok(online.includes("b.kind === 'neutral' ? '--white'"), 'PvP中立バッジの色は通常戦闘と同じ白');
ok(online.includes("kind: 'buff' | 'debuff' | 'neutral'"), 'PvPバッジ型に中立がある');

// 3. ココナッツ化で離脱中は継続ダメージも凍結(攻撃ダウン・バフ側とそろえる)
const dotBlock = segment(ui, '味方にかかった毒/やけど(継続ダメージ)のターン経過', '効果つき装備の継続回復');
ok(dotBlock.includes('if ((f as any).coconutTaken) return;'), '離脱中の味方はどく/やけどで削れず残りターンも止まる');
ok(dotBlock.includes('if ((f as any).rotting) return;'), '腐敗中の継続ダメージ停止はそのまま');

// 4. 浄化(cleanse)の「解けた」判定は残りターン>0のときだけ(古い倍率で誤報しない)
ok(ui.includes("((t.defBuffTurns || 0) > 0 && (t.defBuffMult ?? 1) > 1)"), 'アリーナ敵cleanseの防御ダウン判定に残りターン条件');
ok(pvp.includes("if ((target.spdBuffTurns || 0) > 0 && (target.spdBuffMult ?? 1) < 1)"), 'PvP cleanseのすばやさ判定に残りターン条件');
ok(commands.includes('(f as any).boundSticky = false; changed = true;'), '味方cleanseでねばりも消える');

// 5. 戦闘終了リセット: 味方側にもにらみ・きぜつ・ねばり(敵側とそろえる)
const fighterReset = segment(ui, 'function resetFighterBattleStatus', 'window.resetFighterBattleStatus');
ok(fighterReset.includes('(f as any).glareTurns = 0') && fighterReset.includes('(f as any).stunTurns = 0')
  && fighterReset.includes('(f as any).boundSticky = false'), '味方リセットでにらみ・きぜつ・ねばりを消す');

// 6. 食中毒は逃げ道なし(2026/12/25 kani判断)、カビの感染判定は現行のまま
ok(ui.includes('どうぐも 乱れる。にげる・リタイア・総攻撃・つかまえるは できない。ためた技も 乱れる'), '食中毒ログは逃げ道なし表記(2026/12/25 kani判断)');
const fridge = read('js/fridge.ts');
ok(fridge.includes('function spreadFridgeMold'), 'カビ感染の判定は現行のまま(判断待ちは変えない)');

ok(pkg.scripts.test.includes('test_audit_au_status_1225.js'), 'package.jsonのtestに登録');

console.log(`\n周AU状態異常・バフ/デバフ: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
