/*
  進化した戦闘の勝利リザルト表示テスト (2026/12/09 夜間点検で確定した不具合の再発防止)
   ・進化ブースト込みの最大HP/こうげきが、リザルトの変化後値（hpAfter/atkAfter）に反映されること
   ・変化前→変化後の差と増加分（hpGrow/atkGrow）が一致すること
   ・進化しないレベルアップでも従来どおり一致すること
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const strip = (code, name = 'x.ts') => transformSync(path.join(root, name), code).code;
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  return src.slice(s, src.indexOf('\n}\n', s) + 3);
}

const party = read('js/party.ts');
const code = strip([
  'let levelUpResultsQueue = [];',
  sliceFn(party, 'mpMaxForLevel'),
  sliceFn(party, 'gainExp'),
  'globalThis.__api = { gainExp, getQueue: () => levelUpResultsQueue };',
].join('\n'), 'js/party.ts');

function makeEnv() {
  const sandbox = {
    console,
    Math: Object.assign(Object.create(Math), { random: () => 0 }), // hpGrow=3, atkGrow=1 に固定
    window: {},
    document: { getElementById: () => null },
    MAX_LEVEL: 100,
    EVOLVE_LEVEL: 30,
    calcNextExp: () => 10,
    escapeHtml: (s) => String(s),
    showToast: () => {},
    showStatChangeOverlay: () => {},
    getFighterIconUrl: () => 'icon.png',
    refreshFieldFollowerModel: () => {},
    log: () => {},
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.__api;
}

function makeFighter(over = {}) {
  return Object.assign({
    name: 'テスト', level: 29, exp: 0, hp: 100, maxHp: 100, atk: 50,
    mp: 30, maxMp: 30, evolved: false, isTrainer: false,
    typeRef: { name: 'テスト', evolvedBuild: () => ({}), evolvedName: 'テスト進化' },
  }, over);
}

console.log('\n[進化した戦闘: 変化後値に進化ブーストが含まれる]');
{
  const api = makeEnv();
  const f = makeFighter();
  api.gainExp(f, 10); // Lv29→30 で進化
  const [r] = api.getQueue();
  check('進化している', f.evolved === true && r.evolved === true);
  // レベルアップ +3/+1 → 進化ブースト round(103*0.3)=31 / round(51*0.3)=15
  check('最大HPの変化後値が進化後の値', r.hpAfter === f.maxHp && r.hpAfter === 134,
    `hpAfter=${r.hpAfter} maxHp=${f.maxHp}`);
  check('こうげきの変化後値が進化後の値', r.atkAfter === f.atk && r.atkAfter === 66,
    `atkAfter=${r.atkAfter} atk=${f.atk}`);
  check('最大HP: 変化前→変化後の差 = 増加分', r.hpAfter - r.hpBefore === r.hpGrow,
    `${r.hpBefore}→${r.hpAfter} (+${r.hpGrow})`);
  check('こうげき: 変化前→変化後の差 = 増加分', r.atkAfter - r.atkBefore === r.atkGrow,
    `${r.atkBefore}→${r.atkAfter} (+${r.atkGrow})`);
}

console.log('\n[進化しないレベルアップ: 従来どおり一致する]');
{
  const api = makeEnv();
  const f = makeFighter({ level: 10, typeRef: { name: 'テスト' } });
  api.gainExp(f, 10);
  const [r] = api.getQueue();
  check('進化していない', f.evolved === false);
  check('最大HP: 差 = 増加分', r.hpAfter - r.hpBefore === r.hpGrow && r.hpAfter === f.maxHp);
  check('こうげき: 差 = 増加分', r.atkAfter - r.atkBefore === r.atkGrow && r.atkAfter === f.atk);
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
