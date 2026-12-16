/**
 * test/test_cover_evolution_counter.js — かばうの進化前後仕様 (2026/12/14)
 * 進化前(カニマン)は反撃なしでかばうだけ、進化後(ビッグクロー・カニマン)は
 * かばう+反撃。進化しないボス級(カニ衛兵隊長・壱/ロックチョコゴーレム)は
 * 完成形として反撃付きのまま。表示(desc/あそびかた/バッジ)と判定の一致も固定する。
 * 実行方法: node test/test_cover_evolution_counter.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function stripTypes(relFile) {
  const filename = path.join(ROOT, relFile);
  const result = transformSync(filename, fs.readFileSync(filename, 'utf8'));
  if (result.errors.length > 0) throw new Error(`${relFile} の型除去に失敗`);
  return result.code;
}
function extractConstDecl(source, name) {
  const re = new RegExp(`const\\s+${name}\\b`);
  const m = re.exec(source);
  if (!m) throw new Error(`const ${name} が見つからない`);
  const start = m.index;
  let i = source.indexOf('=', start);
  let depth = 0, quote = null, esc = false, lineC = false, blockC = false;
  for (; i < source.length; i++) {
    const ch = source[i], nx = source[i + 1];
    if (lineC) { if (ch === '\n') lineC = false; continue; }
    if (blockC) { if (ch === '*' && nx === '/') { blockC = false; i++; } continue; }
    if (quote) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === quote) quote = null; continue; }
    if (ch === '/' && nx === '/') { lineC = true; i++; continue; }
    if (ch === '/' && nx === '*') { blockC = true; i++; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{' || ch === '[' || ch === '(') depth++;
    if (ch === '}' || ch === ']' || ch === ')') depth--;
    if (ch === ';' && depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`const ${name} の終端が見つからない`);
}
function evalDecls(source, names) {
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  const code = names.map((n) => extractConstDecl(source, n)).join('\n');
  vm.runInContext(`${code}\n;globalThis.__out = { ${names.join(', ')} };`, ctx);
  return ctx.__out;
}

const CFG = evalDecls(stripTypes('js/config.ts'),
  ['ALLY_SKILL_PROFILES', 'EVOLVED_SKILL_PROFILES', 'EVOLUTION_ALLOWED_NAMES']);

// 進化前: かばうだけ・反撃なし。説明にも反撃と書かない(表示と判定の一致)
const pre = CFG.ALLY_SKILL_PROFILES['カニマン'];
assert.equal(pre.coverTurns, 2, '進化前カニマンのかばうは2ターン');
assert.equal(pre.coverMult, 0.7, '進化前カニマンのかばう軽減は0.7');
assert.ok(!pre.counterTurns, '進化前カニマンのかばうに反撃は付かない');
assert.ok(!/反撃/.test(pre.desc), '進化前の説明に反撃と書かれていない');

// 進化後: かばう+反撃(持続はかばうと同じ3ターン、倍率は既存のかばう+反撃と同じ0.7)
const post = CFG.EVOLVED_SKILL_PROFILES['ビッグクロー・カニマン'];
assert.equal(post.coverTurns, 3, '進化後ビッグクローのかばうは3ターン');
assert.equal(post.coverMult, 0.65, '進化後ビッグクローのかばう軽減は0.65');
assert.equal(post.counterTurns, 3, '進化後ビッグクローのかばうに反撃3ターンが付く');
assert.equal(post.counterMult, 0.7, '進化後の反撃倍率は0.7');
assert.match(post.desc, /反撃/, '進化後の説明に反撃が書かれている');
assert.ok(CFG.EVOLUTION_ALLOWED_NAMES.has('カニマン'), 'カニマンは進化対象');

// 進化しないボス級は完成形として反撃付きのまま(対象外として維持)
for (const name of ['カニ衛兵隊長・壱', 'ロックチョコゴーレム']) {
  const skill = CFG.ALLY_SKILL_PROFILES[name];
  assert.ok(skill.coverTurns > 0, `${name} はかばう持ち`);
  assert.ok(skill.counterTurns > 0, `${name} は進化しない完成形として反撃付きのまま`);
  assert.match(skill.desc, /反撃/, `${name} の説明に反撃が書かれている`);
  assert.ok(!CFG.EVOLUTION_ALLOWED_NAMES.has(name), `${name} は進化対象ではない`);
}

// かばう持ちはこの4種だけ(増えたら進化前後の扱いを決めること)
const coverHolders = [
  ...Object.entries(CFG.ALLY_SKILL_PROFILES),
  ...Object.entries(CFG.EVOLVED_SKILL_PROFILES),
].filter(([, s]) => s.coverTurns).map(([n]) => n).sort();
assert.deepEqual(coverHolders,
  ['カニマン', 'カニ衛兵隊長・壱', 'ロックチョコゴーレム', 'ビッグクロー・カニマン'].sort(),
  'かばう持ちは4種だけ');

// 配線: 通常戦闘・協力・対戦・アリーナ敵のいずれも counterTurns を構えへ反映する
const battleCommands = read('js/battle-commands.ts');
const coopBattle = read('js/coop-battle.ts');
const pvpBattle = read('js/pvp-battle.ts');
const battleUi = read('js/battle-ui.ts');
assert.match(battleCommands, /fighter\.counterStanceTurns = skill\.counterTurns/,
  '通常戦闘で反撃の構えが付く');
assert.match(coopBattle, /f\.counterStanceTurns = skill\.counterTurns/,
  '協力で反撃の構えが付く');
assert.match(coopBattle, /counterTurns: skill\.counterTurns, counterMult: skill\.counterMult/,
  '協力スナップショットに反撃が含まれる(進化後の技がそのまま渡る)');
assert.match(pvpBattle, /actor\.counterStanceTurns = skill\.counterTurns/,
  '対戦で反撃の構えが付く');
assert.match(battleUi, /\(e as any\)\.counterStanceTurns = skill\.counterTurns/,
  'アリーナ敵でも反撃の構えが付く(敵側かばうは現行維持)');

// 表示: かばう中・反撃中のバッジが別々に出る(反撃なしの進化前はかばうだけ出る)
assert.match(battleUi, /label: 'かばう'/, 'かばうバッジがある');
assert.match(battleUi, /label: '反撃の構え'/, '反撃の構えバッジがある');

// あそびかた: 進化前は反撃なし・進化後は反撃付きと明記
const indexHtml = read('index.html');
assert.match(indexHtml, /カニマンのかばうは進化前は反撃なしで、進化後のビッグクロー・カニマンになると受けたこうげきに反撃もします/,
  'あそびかたに進化前後の違いが書かれている');

console.log('cover evolution counter tests passed');
