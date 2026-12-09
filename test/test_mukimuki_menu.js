/*
  ムキムキマンの用件メニュー (2026/12/09 実機指摘) の回帰テスト
  - 話しかけたらまず用件を選ぶ選択式にする (タケオのようじメニューと同じ形)
  - 島の拡張の提案は「島を広げる」を選んだときだけ出す
  - 船のカスタマイズは選んだらすぐ開く
  - 挑戦は用件として残し、到達できなくならない
  - 用件が何も無い序盤は日常セリフだけ出す
  - 島の拡張の条件・費用、船カスタマイズの中身は変えない
  実行方法: node test/test_mukimuki_menu.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const scene = read('js/island-scene.ts');
const shipParts = read('js/ship-parts.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function fnBody(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return '';
  const brace = src.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return src.slice(start);
}

console.log('[静的チェック]');
const talk = fnBody(scene, 'talkToMukimukiMan');
const menu = fnBody(scene, 'showMukimukiErrandMenu');
check('話しかけると用件メニューへ進む', /showMukimukiErrandMenu\(\);/.test(talk));
check('話しかけた直後に拡張の提案を出さない', !/showMukimukiExpansionOffer/.test(talk));
check('メニューは会話ボックス内の選択肢', /choiceTitle: 'ムキムキマンへの ようじ'/.test(menu));
check('船カスタマイズは選んだらすぐ開く入口を使う', /openShipPartsFromMenu/.test(menu));
check('島の拡張は選んだときだけ提案へ進む', /offerExpansionIfAvailable\(\)/.test(menu));
check('挑戦は用件として残る', menu.includes('ムキムキマンに挑戦する'));
check('やめるがある', menu.includes("label: 'やめる'"));
check('船の入口は初回だけ紹介を挟む', /if \(!shipPartsSeenIntro\) \{ offerShipPartsAfterTalk/.test(shipParts));
check('このテストが npm test に入っている',
  (pkg.scripts.test || '').includes('test/test_mukimuki_menu.js'));

console.log('\n[メニューシミュレーション]');
const dialogues = [];
const actions = [];
const sandbox = {
  console,
  window: {
    canOpenShipParts: () => true,
    openShipPartsFromMenu: () => actions.push('ship'),
  },
  storyFlags: { seenMukimukiIntro: true, seenMukimukiProteinHint: true },
  STORY: {},
  showDialogue: (lines, onDone) => { dialogues.push({ lines, onDone }); },
  showDialogueOnce: () => {},
  getMukimukiIntroLines: () => null,
  hasMukimukimanCompanion: () => false,
  hasAllProteinCompanions: () => true,
  getMissingProteinCompanions: () => [],
  getMukimukiLines: () => ({ name: 'ムキムキマン', text: '日常セリフ' }),
  getMukimukiJoinedLines: () => ({ name: 'ムキムキマン', text: '加入セリフ' }),
  isIslandExpansionDAvailable: () => true,
  isIslandExpansionDPurchased: () => false,
  isIslandExpansionEAvailable: () => false,
  isIslandExpansionEPurchased: () => false,
  isIslandExpansionFAvailable: () => false,
  isIslandExpansionFPurchased: () => false,
  showMukimukiExpansionOffer: () => actions.push('expansionD'),
  showMukimukiExpansionOfferE: () => actions.push('expansionE'),
  showMukimukiExpansionOfferF: () => actions.push('expansionF'),
  showMukimukiChallengeOffer: () => actions.push('challenge'),
};
vm.createContext(sandbox);
vm.runInContext(transformSync('s.ts',
  fnBody(scene, 'talkToMukimukiMan') + '\n' + fnBody(scene, 'offerExpansionIfAvailable')
  + '\n' + fnBody(scene, 'hasPurchasableIslandExpansion') + '\n' + menu).code, sandbox);

function choose(label) {
  const d = dialogues[dialogues.length - 1];
  const ch = d.lines.find((l) => l.choice);
  const entry = ch.choice.find((c) => c.label === label);
  if (entry && entry.onChoose) entry.onChoose();
  if (d.onDone) d.onDone();
}
function menuLabels() {
  const d = dialogues[dialogues.length - 1];
  const ch = d.lines.find((l) => l.choice);
  return ch ? ch.choice.map((c) => c.label) : [];
}

sandbox.talkToMukimukiMan();
check('用件が並ぶ (船・島・挑戦・やめる)',
  JSON.stringify(menuLabels()) === JSON.stringify(['船をカスタマイズする', '島を広げる', 'ムキムキマンに挑戦する', 'やめる']),
  menuLabels().join(','));
check('メニュー表示だけでは何も開かない', actions.length === 0);
choose('船をカスタマイズする');
check('船を選ぶとカスタマイズが開く', actions.join(',') === 'ship');

dialogues.length = 0; actions.length = 0;
sandbox.talkToMukimukiMan();
choose('島を広げる');
check('島を選ぶと拡張Dの提案へ進む', actions.join(',') === 'expansionD');

dialogues.length = 0; actions.length = 0;
sandbox.talkToMukimukiMan();
choose('ムキムキマンに挑戦する');
check('挑戦を選ぶと挑戦の案内へ進む', actions.join(',') === 'challenge');

dialogues.length = 0; actions.length = 0;
sandbox.talkToMukimukiMan();
choose('やめる');
check('やめるでは何も開かない', actions.length === 0);

dialogues.length = 0; actions.length = 0;
sandbox.window.canOpenShipParts = () => false;
sandbox.isIslandExpansionDAvailable = () => false;
sandbox.hasAllProteinCompanions = () => false;
sandbox.talkToMukimukiMan();
check('用件が無い序盤は日常セリフだけ',
  dialogues.length === 1 && !dialogues[0].lines.some((l) => l.choice)
  && dialogues[0].lines[0].text === '日常セリフ');

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
