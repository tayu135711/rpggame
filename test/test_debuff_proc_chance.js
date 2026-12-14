/**
 * test/test_debuff_proc_chance.js — 阻害系とくぎの付与確率 (2026/12/10 ユーザー決定)
 *
 * 方針:
 * - 攻撃もできる阻害系 (ダメージ+状態異常・拘束・デバフ) は付与確率を低めにする
 *   (足止め25%・攻撃低下40%・状態異常15〜25%。必殺は対象ごと35%・拘束40%)。
 * - デバフ付与だけの技 (ダメージなし) は単体85%・全体70〜75%・足止め85% (2026/12/13 確率標準B)。
 * - 敵側も同じ SkillDef / 同じ判定を使うため、味方だけ弱くならない。
 * - 説明文に確率を書く (「○%の確率で〜」、確定なら「必ず」)。
 *
 * 確認すること:
 * 1) 実関数 rollDebuffHit / rollUltimateDebuff / rollUltimateBind が設定値どおりに判定する
 * 2) 各技の hitRate / 状態異常確率と desc の % が一致する
 * 3) 味方必殺・敵必殺・協力の付与経路が確率判定を通り、外れたら「きかなかった！」を出す
 * 4) ダメージ量・MP消費・倍率は変えていない (代表技の数値が従来どおり)
 *
 * 実行方法: node test/test_debuff_proc_chance.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const commandsSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
const battleUiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8');
const coopSrc = fs.readFileSync(path.join(root, 'js', 'coop-battle.ts'), 'utf8');
const pvpSrc = fs.readFileSync(path.join(root, 'js', 'pvp-battle.ts'), 'utf8');
const drawSrc = fs.readFileSync(path.join(root, 'js', 'character-draw.ts'), 'utf8');
const enemyTypesSrc = fs.readFileSync(path.join(root, 'js', 'models-enemy-types.ts'), 'utf8');

let failed = 0;
let passed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0;
  let seenBrace = false;
  let end = start;
  for (let i = start; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') { depth++; seenBrace = true; }
      if (ch === '}') depth--;
    }
    end = i;
    if (seenBrace && depth === 0) break;
  }
  return lines.slice(start, end + 1).join('\n');
}

// --- 1) 実関数の判定 ---
console.log('--- 実関数の判定 ---');
const rollSrc = extractFunction(configSrc, 'function rollDebuffHit(');
const ultDebuffSrc = extractFunction(configSrc, 'function rollUltimateDebuff(');
const ultBindSrc = extractFunction(configSrc, 'function rollUltimateBind(');
check('config.ts に rollDebuffHit がある', !!rollSrc);
check('config.ts に rollUltimateDebuff がある', !!ultDebuffSrc);
check('config.ts に rollUltimateBind がある', !!ultBindSrc);
check('ULTIMATE_DEBUFF_CHANCE = 0.35', /const ULTIMATE_DEBUFF_CHANCE = 0\.35;/.test(configSrc));
check('ULTIMATE_BIND_CHANCE = 0.4', /const ULTIMATE_BIND_CHANCE = 0\.4;/.test(configSrc));

const ctx = vm.createContext({ console });
vm.runInContext(transformSync(path.join(root, 'js', 'config.ts'),
  'const ULTIMATE_DEBUFF_CHANCE = 0.35;\nconst ULTIMATE_BIND_CHANCE = 0.4;\n' + rollSrc + '\n' + ultDebuffSrc + '\n' + ultBindSrc).code
  + '\nglobalThis.rollDebuffHit = rollDebuffHit; globalThis.rollUltimateDebuff = rollUltimateDebuff; globalThis.rollUltimateBind = rollUltimateBind;', ctx);

// 決定的な乱数で境界を確認する (roll < rate)
check('hitRate 0.25: 0.24 は成功', ctx.rollDebuffHit({ hitRate: 0.25 }, () => 0.24) === true);
check('hitRate 0.25: 0.25 は失敗', ctx.rollDebuffHit({ hitRate: 0.25 }, () => 0.25) === false);
check('hitRate 0.4: 0.39 は成功', ctx.rollDebuffHit({ hitRate: 0.4 }, () => 0.39) === true);
check('hitRate 0.4: 0.4 は失敗', ctx.rollDebuffHit({ hitRate: 0.4 }, () => 0.4) === false);
check('hitRate 0.85: 0.84 は成功', ctx.rollDebuffHit({ hitRate: 0.85 }, () => 0.84) === true);
check('hitRate 0.85: 0.85 は失敗', ctx.rollDebuffHit({ hitRate: 0.85 }, () => 0.85) === false);
check('hitRate 未設定は必中 (0.999 でも成功)', ctx.rollDebuffHit({}, () => 0.999) === true);
check('必殺デバフ 0.35: 0.34 成功 / 0.35 失敗', ctx.rollUltimateDebuff(() => 0.34) === true && ctx.rollUltimateDebuff(() => 0.35) === false);
check('必殺拘束 0.4: 0.39 成功 / 0.4 失敗', ctx.rollUltimateBind(() => 0.39) === true && ctx.rollUltimateBind(() => 0.4) === false);

// 統計でも設定値どおりになること (ログ検証相当)
function seededRate(fn, n) {
  let seed = 123456789;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let hit = 0;
  for (let i = 0; i < n; i++) if (fn(rnd)) hit++;
  return hit / n;
}
const r25 = seededRate((r) => ctx.rollDebuffHit({ hitRate: 0.25 }, r), 20000);
check('統計: hitRate 0.25 は約25%', r25 > 0.23 && r25 < 0.27, String(r25));
const r85 = seededRate((r) => ctx.rollDebuffHit({ hitRate: 0.85 }, r), 20000);
check('統計: hitRate 0.85 は約85%', r85 > 0.83 && r85 < 0.87, String(r85));
const rUlt = seededRate((r) => ctx.rollUltimateDebuff(r), 20000);
check('統計: 必殺デバフは約35%', rUlt > 0.32 && rUlt < 0.38, String(rUlt));

// --- 2) 技の確率と説明文 ---
console.log('--- 技の確率と説明文 ---');
function skillLine(src, name) {
  const lines = src.split('\n');
  const idx = lines.findIndex((l) => l.includes(`name: '${name}'`));
  if (idx < 0) return '';
  return lines.slice(idx, idx + 5).join('\n');
}
function expectSkill(src, name, patterns, label) {
  const line = skillLine(src, name);
  check(`${label} (${name}) の定義がある`, !!line);
  patterns.forEach((p) => check(`${label} (${name}): ${p}`, line.includes(p), line.trim().slice(0, 200)));
}
// ダメージ+阻害 (低め)
expectSkill(configSrc, '大物一本釣り', ['hitRate: 0.25', '25%の確率で 足止め', 'dmgMult: 1.5', 'mpCost: 12'], '攻撃+足止め25%');
expectSkill(configSrc, 'かぜきり', ['hitRate: 0.6', '60%の確率で てきのこうげきりょくを', 'dmgMult: 2.2', 'mpCost: 11'], '攻撃+攻撃低下60% (星5特技変更・異次元強化の例外)');
expectSkill(configSrc, '大トロいっせん', ['glareChance: 0.15', '15%の確率で にらんで', 'dmgMult: 1.4', 'mpCost: 11'], '攻撃+にらみ15%');
expectSkill(configSrc, 'からあげ大旋回', ['angerChance: 0.22', '22%の確率で おこらせる', 'dmgMult: 1.18', 'mpCost: 12'], '攻撃+おこり22%');
expectSkill(configSrc, 'さかなダンス', ['confuseChance: 0.40', '40%の確率で こんらん', 'dmgMult: 2.1', 'mpCost: 12'], '攻撃+こんらん40% (星5特技変更・異次元強化の例外)');
// 阻害のみ・単体 (85%)
expectSkill(configSrc, 'のろいのことば', ['hitRate: 0.85', '85%の確率で てきの こうげきりょくを', 'mpCost: 9'], '阻害のみ85%');
expectSkill(configSrc, 'もちもちバインド', ['hitRate: 0.85', '85%の確率で てき1体を 2ターン', 'mpCost: 7'], '阻害のみ足止め85%');
expectSkill(configSrc, 'なみだのオニオンソース', ['hitRate: 0.85', '85%の確率で てき1体の', 'angerChance: 0.25', 'mpCost: 8'], '阻害のみ85%+おこり25%');
// 阻害のみ・全体 (75% / 70%)
expectSkill(configSrc, 'にんにく煙幕・大', ['hitRate: 0.75', '75%の確率で てき全員の', 'poisonChance: 0.25', 'mpCost: 10'], '阻害のみ全体75%+どく25%');
expectSkill(configSrc, '静かな大祈り', ['hitRate: 0.75', '75%の確率で てき全員の', 'poisonChance: 0.2', 'mpCost: 12'], '阻害のみ全体75%+どく20%');
expectSkill(configSrc, '極上パリッと煙幕', ['hitRate: 0.7', '70%の確率で てき全員のこうげきりょくを', 'mpCost: 13'], '阻害のみ全体70%');
expectSkill(configSrc, '期限切れのにおい', ['hitRate: 0.75', '75%の確率で てき全員の すばやさを', 'confuseChance: 0.15', 'mpCost: 10'], '阻害のみ全体75%+こんらん15%');
expectSkill(configSrc, '深海の威圧', ['hitRate: 0.75', '75%の確率で てき全員の ぼうぎょりょくを', 'mpCost: 11'], '阻害のみ全体75%');
// お絵かき・協力
check('からみつきラクガキは85%+説明文', drawSrc.includes("name: 'からみつきラクガキ', bindTarget: true, hitRate: 0.85") && drawSrc.includes('85%の確率でてき1体の動きを止める'));
check('にじみラクガキは85%+説明文', drawSrc.includes("name: 'にじみラクガキ', atkDebuffMult: 0.75, debuffTurns: 2, hitRate: 0.85") && drawSrc.includes('85%の確率でてき1体のこうげきりょくを'));
check('カビまみれは85%+説明文', coopSrc.includes("name: 'カビまみれ', atkDebuffMult: 0.6, debuffTurns: 3, hitRate: 0.85") && coopSrc.includes('85%の確率で てき1体の'));
// 必殺の説明文に確率がある
const ultDescs = enemyTypesSrc.split('\n').filter((l) => l.includes('ultimateDesc:'));
const debuffUltLines = enemyTypesSrc.split('\n').filter((l, i, arr) => {
  const prev = arr.slice(Math.max(0, i - 3), i).join('\n');
  return l.includes('ultimateDesc:') && /ultimateEffect: '(debuff|defDown|spdDown|poison|burn|bind|dispel)'/.test(prev);
});
check('阻害系必殺の説明文が15件ある(2026/12/13 裏ボス飴の大龍のやけどを追加)', debuffUltLines.length === 15, String(debuffUltLines.length));
check('阻害系必殺の説明文すべてに % がある', debuffUltLines.every((l) => l.includes('%の確率で')), debuffUltLines.filter((l) => !l.includes('%の確率で')).join('\n'));
check('拘束必殺の説明文は40%', debuffUltLines.filter((l) => l.includes('からめと')).every((l) => l.includes('40%の確率で')));
check('ねむり必殺の説明文に確率がある', ultDescs.some((l) => l.includes('28%の確率で ねむけ')) && ultDescs.some((l) => l.includes('35%の確率で まばゆさ')));
check('こんらん追加必殺の説明文に確率がある', ultDescs.some((l) => l.includes('28%の確率で こんらん')) && ultDescs.some((l) => l.includes('35%の確率で こんらん')));
check('おこり追加必殺の説明文に確率がある', ultDescs.some((l) => l.includes('35%の確率で おこらせる')) && ultDescs.some((l) => l.includes('28%の確率で おこらせる')));

// --- 3) 付与経路の判定 ---
console.log('--- 付与経路 ---');
check('味方必殺が rollUltimateDebuff で判定する', commandsSrc.includes('window.rollUltimateDebuff'));
check('味方必殺が rollUltimateBind で判定する', commandsSrc.includes('window.rollUltimateBind'));
check('味方必殺の外れに「きかなかった！」が出る', (commandsSrc.match(/には きかなかった！/g) || []).length >= 6);
check('敵必殺が rollUltimateDebuff で判定する', battleUiSrc.includes('window.rollUltimateDebuff'));
check('敵必殺が rollUltimateBind で判定する', battleUiSrc.includes('window.rollUltimateBind'));
check('敵必殺の外れに「きかなかった！」が出る', (battleUiSrc.match(/には きかなかった！/g) || []).length >= 6);
check('協力の攻撃+足止めが hitRate で判定する', coopSrc.includes('Math.random() < (skill.hitRate ?? 1)'));
check('協力のデバフ役が hitRate で判定する', coopSrc.includes('const coopDebuffHit = Math.random() < (skill.hitRate ?? 1);'));
check('協力の外れに「きかなかった！」が出る', (coopSrc.match(/には きかなかった！/g) || []).length >= 2);
check('PvP が hitRate で判定する (従来どおり)', pvpSrc.includes('hitRate'));
check('通常の味方・敵経路が rollDebuffHit を使う (従来どおり)', commandsSrc.includes('rollDebuffHit') && battleUiSrc.includes('rollDebuffHit'));
// バフは対象外 (確定のまま): バフ技に hitRate を付けていない
const buffLines = configSrc.split('\n').filter((l) => l.includes("role: 'buff'"));
check('バフ技に hitRate は付いていない', buffLines.every((l) => !l.includes('hitRate')), buffLines.filter((l) => l.includes('hitRate')).join('\n'));

console.log(`\n結果: ${passed} 件成功 / ${failed} 件失敗`);
if (failed > 0) process.exit(1);
