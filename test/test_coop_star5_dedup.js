/*
  協力ボスの星5重複付与の修正テスト (2026/12/11)
   ・星5は未所持を優先し、所持済みの星5は再び付与されないこと
   ・3種とも所持済みならコイン5000に置換され、装備は増えないこと
   ・付与を繰り返しても同じ星5が二重に付与されないこと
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
  let depth = 0, started = false;
  for (let i = s; i < src.length; i++) {
    if (src[i] === '{') { depth++; started = true; }
    else if (src[i] === '}') { depth--; if (started && depth === 0) return src.slice(s, i + 1); }
  }
  throw new Error('関数の終わりが見つからない: ' + name);
}

const coop = read('js/coop-battle.ts');
const code = strip([
  sliceFn(coop, 'coopGrantStar5Equip'),
  'globalThis.__api = { coopGrantStar5Equip };',
].join('\n'), 'js/coop-battle.ts');

const DEFS = {
  manpukuHat: { name: 'まんぷくの帽子' },
  moistNecklace: { name: 'うるおいの首飾り' },
  stickyApron: { name: 'ねばねばエプロン' },
};
function makeSandbox(ownedNames) {
  const sandbox = {
    console,
    window: {
      coins: 100,
      playerEquipInventory: ownedNames.map((n) => ({ name: n })),
      getEffectEquipDef: (k) => DEFS[k] || null,
      createEffectEquipItem: (k) => (DEFS[k] ? { name: DEFS[k].name, effectEquipKey: k } : null),
      ownsEquipNamed: (name) => sandbox.window.playerEquipInventory.some((it) => it.name === name),
    },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox;
}

console.log('\n[協力星5の重複防止]');
{
  const sb = makeSandbox([]);
  const line = sb.__api.coopGrantStar5Equip();
  check('未所持なら星5が付与される', /^★5装備「.+」を手に入れた！$/.test(line || '') && sb.window.playerEquipInventory.length === 1 && sb.window.coins === 100, String(line));
}
{
  // 2種所持済みなら残りの1種だけが出る(30回試しても所持済みは出ない)
  const sb = makeSandbox(['まんぷくの帽子', 'うるおいの首飾り']);
  let ok = true;
  for (let i = 0; i < 30; i++) {
    const line = sb.__api.coopGrantStar5Equip();
    if (line !== '★5装備「ねばねばエプロン」を手に入れた！') { ok = false; break; }
    sb.window.playerEquipInventory.pop(); // 次の試行のため付与分を戻す
  }
  check('所持済みの星5は抽選に入らない', ok);
}
{
  const sb = makeSandbox(['まんぷくの帽子', 'うるおいの首飾り', 'ねばねばエプロン']);
  const line = sb.__api.coopGrantStar5Equip();
  check('全種所持済みはコイン5000置換', (line || '').includes('コイン 5000') && sb.window.coins === 5100 && sb.window.playerEquipInventory.length === 3, String(line));
}
{
  // 付与を繰り返すと3種が1つずつそろい、4回目からはコイン置換になる(二重付与なし)
  const sb = makeSandbox([]);
  const lines = [];
  for (let i = 0; i < 5; i++) lines.push(sb.__api.coopGrantStar5Equip());
  const names = sb.window.playerEquipInventory.map((it) => it.name);
  check('繰り返しても同じ星5は二重に付与されない', names.length === 3 && new Set(names).size === 3, names.join(','));
  check('そろった後はコイン置換になる', lines.slice(3).every((l) => (l || '').includes('コイン 5000')) && sb.window.coins === 100 + 5000 * 2, lines.join(' / '));
}
check('呼び出し側は結果行をそのまま出す', coop.includes('const equipLine = coopGrantStar5Equip();') && coop.includes('if (equipLine) lines.push(equipLine);'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
