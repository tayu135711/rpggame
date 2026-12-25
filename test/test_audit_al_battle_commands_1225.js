// test_audit_al_battle_commands_1225.js — リリース前チェック周AL(2026/12/25)
// 戦闘コマンド・とくぎ・必殺・捕獲・逃走の表示と実判定の照合で見つけた3件:
//  1. 総攻撃ボタンの理由表示(仲間がたりない/協力では不可)が、ラベル span の
//     後ろにある常時非表示の栄養バッジ span(#all-out-nutrient)へ書かれて
//     ボタンに出ていなかった(setCmdLabel の span:last-child)。
//  2. お絵かき味方「カラフル・エール」は atkBuff+critBuff なのに説明が
//     「味方全員を2ターン応援する」だけで効果が分からなかった(2経路)。
//  3. trueDamage(防御無視)必殺のケガ二マン・冷凍庫の番人は、味方版の
//     説明に「守りを貫く」が無く、通常の全体攻撃に見えた。
// 数値・判定・報酬・解放条件・セーブ形式は変えない(表示文言のみ)。
// 食中毒中のため・総攻撃がランダム化しない件と、捕獲後リタイアで記録・
// 報酬が残る件は判断待ちとして分け、ここでは変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const battleUi = read('js/battle-ui.ts');
const characterDraw = read('js/character-draw.ts');
const enemyTypes = read('js/models-enemy-types.ts');
const indexHtml = read('index.html');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}

// ---- 1. setCmdLabel は栄養バッジではなくラベル span へ書く(実関数) ----
function fakeSpan(id, className, text) {
  return {
    id: id || '',
    textContent: text || '',
    classList: { contains: (c) => (className || '').split(' ').includes(c) },
  };
}
function fakeButton(spans) {
  const attrs = {};
  return {
    spans,
    title: '',
    querySelectorAll: (sel) => (sel === 'span' ? spans : []),
    querySelector: () => spans[spans.length - 1] || null,
    setAttribute: (k, v) => { attrs[k] = v; },
    removeAttribute: (k) => { delete attrs[k]; },
    attrs,
  };
}
{
  const setCmdLabel = loadActualFunction('js/battle-ui.ts', 'setCmdLabel', {}).invoke;
  // 総攻撃ボタン実構造(index.html): icon / 総攻撃 / #all-out-nutrient(非表示)
  const icon = fakeSpan('', 'cmd-icon icon-allout');
  const label = fakeSpan('', '', '総攻撃');
  const badge = fakeSpan('all-out-nutrient', '', '');
  const btn = fakeButton([icon, label, badge]);
  setCmdLabel(btn, '総攻撃', '仲間がたりない');
  check('総攻撃: 理由がラベルに出る', label.textContent === '総攻撃・仲間がたりない', label.textContent);
  check('総攻撃: 栄養バッジは書き換えない', badge.textContent === '', badge.textContent);
  check('総攻撃: aria-label にも理由', btn.attrs['aria-label'] === '総攻撃（仲間がたりない）', btn.attrs['aria-label']);
  setCmdLabel(btn, '総攻撃', '');
  check('総攻撃: 理由なしでラベルへ戻る', label.textContent === '総攻撃' && !btn.attrs['aria-label'], label.textContent);
  setCmdLabel(btn, '総攻撃', '協力では不可');
  check('総攻撃: 協力不可もラベルに出る', label.textContent === '総攻撃・協力では不可', label.textContent);

  // 同系統: こうげき/アイテム/もどる(icon+label)も従来どおり
  for (const [name, reason] of [['こうげき', ''], ['全体攻撃', ''], ['アイテム', '協力では不可'], ['もどる', '戻す行動なし']]) {
    const ic = fakeSpan('', 'cmd-icon');
    const lb = fakeSpan('', '', name);
    const b = fakeButton([ic, lb]);
    setCmdLabel(b, name, reason);
    check(`${name}: ラベル表示`, lb.textContent === (reason ? `${name}・${reason}` : name), lb.textContent);
  }
  check('index.html: 総攻撃ボタンに栄養バッジ span がある前提', indexHtml.includes('id="all-out-nutrient"'));
  check('setCmdLabel: span:last-child へ戻っていない', !/querySelector\('span:last-child'\)/.test(battleUi.slice(battleUi.indexOf('function setCmdLabel'), battleUi.indexOf('function setCmdLabel') + 1200)));
}

// ---- 2. カラフル・エールの説明が atkBuff+critBuff と一致(2経路) ----
{
  const hits = characterDraw.match(/name: 'カラフル・エール'[^}]*desc: '([^']*)'/g) || [];
  check('カラフル・エール定義は2経路', hits.length === 2, String(hits.length));
  check('カラフル・エール: こうげきりょくと会心率を明記',
    hits.every((h) => h.includes('こうげきりょく') && h.includes('会心率') && h.includes('2ターン')),
    hits.join(' / '));
  check('カラフル・エール: 数値は不変(1.18/+0.06/2ターン/MP10)',
    (characterDraw.match(/atkBuffMult: 1\.18, critBuffPct: 0\.06,\s*\n?\s*buffTurns: 2, target: 'all', mpCost: 10/g) || []).length === 2);
}

// ---- 3. trueDamage 必殺の説明に「守りを貫く」 ----
{
  check('ケガ二マン: 味方版説明に守りを貫く',
    enemyTypes.includes("allyUltimateDesc: '守りを貫くハサミでてき全員を押しつぶす（威力1.3倍）'"));
  check('冷凍庫の番人: 味方版説明に守りを貫く',
    enemyTypes.includes("allyUltimateDesc: '守りを貫く冷気で全体攻撃（威力1.55倍）'"));
  check('trueDamage の種はこの2体だけ(横展開確認)',
    (enemyTypes.match(/ultimateEffect: 'trueDamage'/g) || []).length === 2);
}

// ---- 回帰: 捕獲・逃走・食中毒の表示と判定の入口が残っている ----
{
  check('捕獲: ボス初回は再戦案内', battleUi.includes("'再戦でつめられる'"));
  check('逃走: 成功率をボタンに出す', battleUi.includes('にげる 約${fleePct}%'));
  check('食中毒: 例外(にげる・どうぐ・総攻撃・ため)をログで明示',
    battleUi.includes('にげる・どうぐ・総攻撃・ためた技の発動は 乱れない。つかまえるは できない'));
  check('package.json に本テストが登録されている',
    pkg.scripts.test.includes('test_audit_al_battle_commands_1225.js'));
}

console.log(`\ntest_audit_al_battle_commands_1225: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
