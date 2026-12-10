/*
  食べる確認ダイアログの表示を絞る (2026/12/09 実機指摘) の回帰テスト
  - 表示は「胃袋の増え分」と「伸びるステータス」だけにする
  - Lv・全員HP回復・栄養・新鮮ボーナス・鮮度・期限の残り時間は出さない
  - 胃袋は実際の増え分と食い違わない (満タンなら増えない旨を出す)
  - 安全に関わる警告 (消費期限切れ・賞味期限切れ) と「もとにはもどせません」は残す
  - 食べる効果自体は変えない
  実行方法: node test/test_eat_confirm_simple.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const stomach = fs.readFileSync(path.join(root, 'js/stomach.ts'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function fnBody(name) {
  const start = stomach.indexOf('function ' + name + '(');
  if (start < 0) return '';
  const brace = stomach.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < stomach.length; i++) {
    if (stomach[i] === '{') depth++;
    else if (stomach[i] === '}') { depth--; if (depth === 0) return stomach.slice(start, i + 1); }
  }
  return stomach.slice(start);
}

console.log('[静的チェック]');
const open = fnBody('openEatConfirm');
check('openEatConfirm がある', open.length > 0);
check('胃袋は実際の増え分で出す', /const stomachGain = after - before;/.test(open) && /胃袋 \+\$\{stomachGain\}/.test(open));
check('満タンでは増えない旨を出す', /胃袋は満タン（増えないよ）/.test(open));
check('伸びるステータスを出す', /伸びるステータス：あなたの \$\{EAT_STAT_NAMES\[eatBonus\]\}/.test(open));
check('Lv・HP回復・栄養・鮮度の表示を出さない',
  !/全員HP回復/.test(open) && !/栄養：/.test(open) && !/鮮度：/.test(open) && !/Lv\.\$\{fighter\.level/.test(open));
check('新鮮ボーナスの表示を出さない', !/qualityPreview/.test(open));
check('期限の残り時間の細部を出さない', !/deadlineText/.test(open));
check('「もとにはもどせません」は残る', /一度食べると、もとにはもどせません/.test(open));
check('消費期限切れの安全警告は残る', /消費期限が 切れているよ。ほんとうに 食べて だいじょうぶ？/.test(open));
check('このテストが npm test に入っている',
  (pkg.scripts.test || '').includes('test/test_eat_confirm_simple.js'));

console.log('\n[表示シミュレーション (jsdom)]');
const dom = new JSDOM(`<!DOCTYPE html><body>
  <div id="eat-confirm-panel" style="display:none">
    <div id="eat-confirm-title"></div>
    <div id="eat-confirm-stats"></div>
    <div id="eat-confirm-desc"></div>
    <div id="eat-confirm-skip-row"><input type="checkbox" id="eat-confirm-skip"></div>
    <button id="btn-eat-yes"></button>
    <button id="btn-eat-no"></button>
  </div>
</body>`);
const doc = dom.window.document;
const sandbox = {
  console,
  window: dom.window,
  document: doc,
  box: [{ name: 'ドーナツリング', level: 4 }],
  stamina: 2,
  MAX_STAMINA: 3,
  FRESHNESS_STATUS: { FRESH: 'fresh', EXPIRED: 'expired', SPOILED: 'spoiled' },
  EAT_STAT_NAMES: { mp: 'MP', atk: 'こうげき' },
  getEatStomachRestore: () => 1,
  getNutrientOfFighter: () => 'fat',
  getEatStatOfFighter: () => 'mp',
  getDeadlineType: () => 'use',
  eatConfirmOpen: false,
  eatConfirmIndex: -1,
  eatConfirmTitleEl: doc.getElementById('eat-confirm-title'),
  eatConfirmStatsEl: doc.getElementById('eat-confirm-stats'),
  eatConfirmDescEl: doc.getElementById('eat-confirm-desc'),
  eatConfirmPanelEl: doc.getElementById('eat-confirm-panel'),
  eatConfirmSkipRow: doc.getElementById('eat-confirm-skip-row'),
  eatConfirmSkipBox: doc.getElementById('eat-confirm-skip'),
  btnEatYes: doc.getElementById('btn-eat-yes'),
  btnEatNo: doc.getElementById('btn-eat-no'),
};
vm.createContext(sandbox);
vm.runInContext(transformSync('eat.ts', fnBody('openEatConfirm')).code, sandbox);
const statsText = () => doc.getElementById('eat-confirm-stats').textContent;
const descText = () => doc.getElementById('eat-confirm-desc').textContent;

sandbox.openEatConfirm(0, 'fresh', false);
check('初期フォーカスは「やめる」側（誤タップ点検 2026/12/10）', doc.activeElement === doc.getElementById('btn-eat-no'));
check('タイトルはキャラ名のまま', doc.getElementById('eat-confirm-title').textContent === 'ドーナツリング を 食べますか？');
check('胃袋 +1 が出る', statsText().includes('胃袋 +1'), statsText());
check('伸びるステータスが出る', statsText().includes('伸びるステータス：あなたの MP'), statsText());
check('余分な情報が出ない',
  !/Lv\.|全員HP回復|栄養：|鮮度|新鮮ボーナス|消費期限まで/.test(statsText() + descText()),
  statsText() + ' / ' + descText());
check('説明は「もとにはもどせません」だけ', descText() === '一度食べると、もとにはもどせません', descText());
check('「今日はもう表示しない」は残る', doc.getElementById('eat-confirm-skip-row').style.display === 'flex');

sandbox.stamina = 3;
sandbox.openEatConfirm(0, 'fresh', false);
check('満タンでは「胃袋は満タン（増えないよ）」', statsText().includes('胃袋は満タン（増えないよ）'), statsText());

sandbox.stamina = 1;
sandbox.openEatConfirm(0, 'spoiled', true);
check('傷んでいる場合は伸びるステータスなし', statsText().includes('伸びるステータス：なし'), statsText());
check('消費期限切れの警告が出る', descText().includes('消費期限が 切れているよ'), descText());
check('消費期限切れでは「今日はもう表示しない」を隠す', doc.getElementById('eat-confirm-skip-row').style.display === 'none');

sandbox.getDeadlineType = () => 'best';
sandbox.openEatConfirm(0, 'expired', false);
check('賞味期限切れの安全の一言が残る', descText().includes('味は 落ちているけど 食べても だいじょうぶ'), descText());

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
