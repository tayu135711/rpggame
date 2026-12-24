// 迷宮厳し目点検 (2026/12/19):
// ・simの装備過大評価を直し、ボス攻撃倍率を意図した水準へ是正したこと
// ・装備id(小数)と復元時の整数化で装備リンクが切れていた不具合の修正
// ・ボスの門の前で準備不足(薬なし/かび/Lv不足)だけを伝える案内
// ・非常食ツケ時の稼ぎ方案内
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const config = read('js/config.ts');
const save = read('js/save.ts');
const main = read('js/main.ts');
const stomach = read('js/stomach.ts');
const sim = read('scripts/sim-enemy-balance.cjs');

let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`); }
}

console.log('--- simの装備過大評価の修正 ---');
check('仲間モンスターへ装備合計を足さない', sim.includes('const eq = { hp: 0, atk: 0, weak: 1.0, regen: 0 }'));
check('主人公だけ装備あり', sim.includes('maxHp: 50 + 4 * (level - 1) + eq.hp'));
check('推奨Lv候補をREC_JSONで上書きできる', sim.includes('process.env.REC_JSON'));

console.log('--- ボス攻撃倍率の是正 ---');
for (const [stage, val] of [[6, '1.20'], [8, '1.28'], [9, '1.38'], [12, '1.45'], [14, '1.70'], [15, '1.60'], [17, '1.15']]) {
  const re = new RegExp(`^\\s*${stage}:\\s*\\{[^}]*bossAtk: ${val.replace('.', '\\.')} \\}`, 'm');
  check(`S${stage} bossAtk=${val}`, re.test(config));
}
// 2026/12/20: S16は必殺追撃込み再測で1.94→1.75へ是正(config.ts参照)。S13は据え置き。
check('S13は据え置き・S16は1.75へ是正', /13: \{[^}]*bossAtk: 2\.00 \}/.test(config) && /16: \{[^}]*bossAtk: 1\.75 \}/.test(config));
check('是正の根拠がconfigに記録されている', config.includes('装備不可の仲間モンスター全員へ装備合計を'));

console.log('--- 装備リンクの小数id修正 ---');
check('findEquipは参照idを整数化して引く', save.includes('it.id === Math.floor(id)'));
check('専用装備も同じく整数化して引く', (save.match(/Math\.floor\(id\)/g) || []).length >= 2);

console.log('--- ボス前の準備不足案内 ---');
check('門の前で準備不足を1回だけ伝える', main.includes('prepWarned') && main.includes('このまま ボスと 戦う？'));
check('回復のくすりなしを伝える', main.includes('回復のくすりが ない'));
check('かびた仲間を名前で伝える', main.includes('が かびて弱い')); // 2026/12/20 短縮(スマホ折り返し対策)
check('推奨Lvとの差を伝える', main.includes('パーティ平均Lv.'));
check('初期選択は引き返す側', main.includes("initialFocus: 'no'"));
check('通常の階段では出さない(ボス門の階段見た目bossAheadだけ対象)', main.includes("const bossAheadGate = gate.kind !== 'stairs' || !!(gate as any).bossAhead;") && main.includes("if (bossAheadGate && (gate.kind !== 'altar' || altarChallenge) && !(gate as any).prepWarned)"));
check('試練の鳥居(解放確認)では出さない', main.includes("gate.kind !== 'altar'"));

console.log('--- 非常食ツケ時の案内 ---');
check('ツケ時に稼ぎ方を伝える', stomach.includes('島のクイズや学びの回廊でもコインを稼げるよ'));
check('非常食の値段は不変', config.includes('const EMERGENCY_FOOD_PRICE = 300;'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
