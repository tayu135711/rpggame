// 横断点検 (2026/12/05) の回帰テスト
//  ・ボスラッシュの胃袋まわり: 旧称「スタミナ」と「待てば回復する」誤案内を排除し、
//    ステージ出発と同じ案内 (getStomachDepletedHelpMessage) に統一した
//  ・あそびかたの「胃袋と探索」: 満タンでもHPが減っていれば回復のために食べられる
//    実態に合わせて説明を直した
//  ・決定キーの案内表記: タッチ端末では「はなす」ボタン表記に切り替える共通ヘルパー
//    (config.ts) を用意し、フィールド/迷宮の案内文がそれを使うようにした
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
let failed = 0;
function check(name, condition) {
  if (condition) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}

const configSrc = read('js/config.ts');
const bossRushSrc = read('js/boss-rush.ts');
const indexHtml = read('index.html');

/* ---------- 1. 決定キー表示ヘルパーの定義と公開 ---------- */
console.log('\n[1] 決定キーの表示ヘルパー (config.ts)');
check('isCoarsePointerDevice が定義されている', /^function isCoarsePointerDevice\(/m.test(configSrc));
check('interactKeyLabel が定義されている', /^function interactKeyLabel\(/m.test(configSrc));
check('interactPressLabel が定義されている', /^function interactPressLabel\(/m.test(configSrc));
check('interactKeyDeLabel が定義されている', /^function interactKeyDeLabel\(/m.test(configSrc));
check('window に公開されている',
  configSrc.includes('window.interactKeyLabel = interactKeyLabel') &&
  configSrc.includes('window.interactPressLabel = interactPressLabel') &&
  configSrc.includes('window.interactKeyDeLabel = interactKeyDeLabel'));

/* ---------- 2. ヘルパーの実動作 (端末で切り替わる) ---------- */
console.log('\n[2] ヘルパーの実動作');
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
function runHelpers(coarse) {
  const sandbox = {
    window: { matchMedia: (q) => ({ matches: coarse && q.includes('pointer: coarse') }) },
  };
  vm.createContext(sandbox);
  for (const name of ['isCoarsePointerDevice', 'interactKeyLabel', 'interactPressLabel', 'interactKeyDeLabel']) {
    const fnSrc = extractFn(configSrc, name);
    if (!fnSrc) return null;
    vm.runInContext(transformSync('helper.ts', fnSrc).code, sandbox);
  }
  return {
    label: vm.runInContext('interactKeyLabel()', sandbox),
    press: vm.runInContext('interactPressLabel()', sandbox),
    de: vm.runInContext('interactKeyDeLabel()', sandbox),
  };
}
const pc = runHelpers(false);
check('PC判定では Z / Enter / Space', pc && pc.label === 'Z / Enter / Space');
check('PC判定では Zをおして', pc && pc.press === 'Zをおして');
check('PC判定では Zで', pc && pc.de === 'Zで');
const touch = runHelpers(true);
check('タッチ判定では「はなす」ボタン', touch && touch.label === '「はなす」ボタン');
check('タッチ判定では「はなす」ボタンをおして', touch && touch.press === '「はなす」ボタンをおして');
check('タッチ判定では「はなす」ボタンで', touch && touch.de === '「はなす」ボタンで');

/* ---------- 3. 案内文がヘルパーを使う (生のキー表記が残っていない) ---------- */
console.log('\n[3] 案内文のキー表記');
const guidanceFiles = {
  'js/event-stage.ts': ['interactKeyLabel()'],
  'js/island-discovery.ts': ['interactKeyLabel()'],
  'js/island-fishing.ts': ['interactKeyLabel()'],
  'js/island-scene.ts': ['interactKeyLabel()'],
  'js/main.ts': ['interactKeyLabel()'],
  'js/maze-stage10.ts': ['interactKeyLabel()'],
  'js/maze-generate.ts': ['interactPressLabel()', 'interactKeyDeLabel()'],
  'js/maze-stage12.ts': ['interactPressLabel()'],
  'js/maze-stage14-16.ts': ['interactPressLabel()', 'interactKeyLabel()'],
  'js/hidden-rooms.ts': ['interactPressLabel()'],
};
for (const [file, helpers] of Object.entries(guidanceFiles)) {
  const src = read(file);
  for (const h of helpers) check(`${file} が ${h} を使う`, src.includes(h));
}
const eventSrc = read('js/event-stage.ts');
check('オアシスのヒントに生のキー表記が残っていない',
  !eventSrc.includes("'Z / Enter / Space で ") && !eventSrc.includes("text: 'Z / Enter で "));
const mazeGenSrc = read('js/maze-generate.ts');
check('迷宮トーストに生のキー表記が残っていない',
  !mazeGenSrc.includes("'Zをおして ") && !mazeGenSrc.includes("'Zで "));

/* ---------- 4. ボスラッシュの胃袋表記 ---------- */
console.log('\n[4] ボスラッシュの胃袋表記');
check('旧トースト「スタミナが足りない」が無い', !bossRushSrc.includes('スタミナが足りない'));
check('「すこし待ってから来てね」の誤案内が無い', !bossRushSrc.includes('すこし待ってから来てね'));
check('入場ノートが「胃袋を1つ使う」になっている', bossRushSrc.includes('入場で胃袋を1つ使うよ'));
check('不足時はステージ出発と同じ案内を使う', bossRushSrc.includes('getStomachDepletedHelpMessage'));

/* ---------- 5. あそびかたの胃袋説明 ---------- */
console.log('\n[5] あそびかたの胃袋説明');
check('「満タンの時は食べられません」の旧説明が無い', !indexHtml.includes('満タンの時は食べられません'));
check('満タンでも回復のために食べられる説明がある', indexHtml.includes('回復のために食べられます'));

console.log(`\nPassed: ${passed}`);
console.log(`Failed: ${failed}`);
process.exit(failed > 0 ? 1 : 0);
