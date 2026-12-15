/**
 * test/test_buff_overwrite.js — バフ/デバフの重ねがけ「強い方を残す」(2026/12/10 数値監査)
 *
 * 旧: 単純上書き。弱いバフ(攻撃1.25)が強いバフ(1.45)を下げ、挑発の自己防御(0.45)が
 *     防御バフ(0.78)で上書きされて被ダメージが増え、弱い攻撃デバフ(0.8)が強い
 *     攻撃デバフ(0.45)を上書きして敵が強くなっていた。
 * 新: mergeBuffMultState / mergeSharedBuffMultState (config.ts) で強い方を残し、
 *     持続ターンは長い方を取る。協力戦闘のデバフ側に既にあった意味へ全経路をそろえた。
 *     防御・すばやさの共有枠は、逆向き同士(バフ⇔デバフ)だけ従来どおり後勝ち。
 *
 * 確認すること:
 * 1) ヘルパーの単体挙動(強い方を残す/ターン最大/逆向き後勝ち/未付与時はそのまま)
 * 2) 戦闘ログ相当のダメージ実測: 重ねがけ後も強い方の倍率でダメージが出る
 * 3) 全付与箇所(通常・敵・必殺・協力・対戦)がヘルパー経由になっている(静的確認)
 * 4) リセット・打ち消し・腐敗(菌王)の特殊経路は従来どおり直接代入のまま
 *
 * 実行方法: node test/test_buff_overwrite.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');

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

const mergeSrc = extractFunction(configSrc, 'function mergeBuffMultState(');
const sharedSrc = extractFunction(configSrc, 'function mergeSharedBuffMultState(');
check('config.ts に mergeBuffMultState がある', !!mergeSrc);
check('config.ts に mergeSharedBuffMultState がある', !!sharedSrc);

const ctx = vm.createContext({ console });
vm.runInContext(transformSync(path.join(root, 'js', 'config.ts'), mergeSrc + '\n' + sharedSrc).code
  + '\nglobalThis.mergeBuffMultState = mergeBuffMultState; globalThis.mergeSharedBuffMultState = mergeSharedBuffMultState;', ctx);
const merge = ctx.mergeBuffMultState;
const mergeShared = ctx.mergeSharedBuffMultState;

// --- 1) ヘルパーの単体挙動 ---
console.log('--- ヘルパー単体 ---');
let r = merge(1.45, 3, 1.25, 3, 'higher');
check('攻撃バフ1.45の後に1.25を重ねても1.45が残る', r.mult === 1.45 && r.turns === 3, JSON.stringify(r));
r = merge(1.25, 3, 1.45, 2, 'higher');
check('攻撃バフ1.25の後に1.45を重ねると1.45・ターンは長い方(3)', r.mult === 1.45 && r.turns === 3, JSON.stringify(r));
r = merge(1, 0, 1.3, 3, 'higher');
check('バフ無し(ターン0)へはそのまま付く', r.mult === 1.3 && r.turns === 3, JSON.stringify(r));
r = merge(undefined, undefined, 1.3, 3, 'higher');
check('未初期化(undefined)へはそのまま付く', r.mult === 1.3 && r.turns === 3, JSON.stringify(r));
r = merge(0.25, 2, 0.18, 3, 'higher');
check('会心バフ0.25の後に0.18を重ねても0.25が残る', r.mult === 0.25 && r.turns === 3, JSON.stringify(r));
r = merge(0.45, 2, 0.8, 2, 'lower');
check('攻撃デバフ0.45の後に0.8を重ねても0.45が残る', r.mult === 0.45 && r.turns === 2, JSON.stringify(r));
r = merge(0.8, 2, 0.45, 2, 'lower');
check('攻撃デバフ0.8の後に0.45を重ねると0.45になる', r.mult === 0.45, JSON.stringify(r));
r = mergeShared(0.45, 3, 0.78, 3);
check('挑発の自己防御0.45の後に防御バフ0.78を重ねても0.45が残る', r.mult === 0.45, JSON.stringify(r));
r = mergeShared(0.78, 3, 0.65, 2);
check('防御バフ0.78の後に0.65を重ねると0.65・ターンは長い方(3)', r.mult === 0.65 && r.turns === 3, JSON.stringify(r));
r = mergeShared(1.4, 2, 1.15, 2);
check('防御デバフ1.4の後に1.15を重ねても1.4が残る', r.mult === 1.4, JSON.stringify(r));
r = mergeShared(1.3, 3, 1.3, 3);
check('すばやさバフ同値の重ねがけはそのまま', r.mult === 1.3 && r.turns === 3, JSON.stringify(r));
r = mergeShared(0.65, 3, 1.4, 2);
check('防御バフ0.65への防御デバフ1.4は後勝ち(従来どおり打ち消し合う)', r.mult === 1.4 && r.turns === 2, JSON.stringify(r));
r = mergeShared(1.4, 2, 0.65, 3);
check('防御デバフ1.4への防御バフ0.65も後勝ち', r.mult === 0.65 && r.turns === 3, JSON.stringify(r));
r = mergeShared(1.3, 3, 0.6, 2);
check('すばやさバフ1.3へのすばやさデバフ0.6は後勝ち', r.mult === 0.6 && r.turns === 2, JSON.stringify(r));
r = mergeShared(1, 0, 0.7, 3);
check('共有枠が空(ターン0)ならそのまま付く', r.mult === 0.7 && r.turns === 3, JSON.stringify(r));

// --- 2) 戦闘ログ相当のダメージ実測 ---
console.log('--- ダメージ実測 (atk=60, 基礎62.5) ---');
const base = 62.5;
const oldDmg = Math.round(base * 1.25); // 旧: 1.45の後に1.25で上書き
const merged = merge(1.45, 3, 1.25, 3, 'higher');
const newDmg = Math.round(base * merged.mult);
check(`攻撃バフ重ねがけ後のダメージが強い方で出る (旧${oldDmg} → 新${newDmg})`, newDmg === 91 && oldDmg === 78);
const oldTaken = Math.round(100 * 0.78); // 旧: 挑発0.45が防御バフ0.78で上書き
const mergedDef = mergeShared(0.45, 3, 0.78, 3);
const newTaken = Math.round(100 * mergedDef.mult);
check(`挑発中の被ダメージが自己防御のまま (旧${oldTaken} → 新${newTaken})`, newTaken === 45 && oldTaken === 78);
const oldEnemy = Math.round(100 * 0.8); // 旧: 攻撃デバフ0.45が0.8で上書き
const mergedDown = merge(0.45, 2, 0.8, 2, 'lower');
const newEnemy = Math.round(100 * mergedDown.mult);
check(`攻撃デバフ重ねがけ後の敵ダメージが強い方のまま (旧${oldEnemy} → 新${newEnemy})`, newEnemy === 45 && oldEnemy === 80);

// --- 3) 全付与箇所がヘルパー経由 (静的確認) ---
console.log('--- 付与箇所の静的確認 ---');
const files = ['battle-commands.ts', 'battle-ui.ts', 'battle-coop.ts', 'coop-battle.ts', 'pvp-battle.ts'];
for (const f of files) {
  const src = fs.readFileSync(path.join(root, 'js', f), 'utf8');
  const direct = [...src.matchAll(/\.(atkBuffMult|defBuffMult|spdBuffMult|critBuffPct|atkDebuffMult) *= *([^\n;]+)/g)]
    // sf./post. は戦闘状態の復元、state.boss/minion./ev.statusMult は権威stateを表示用敵へ映すだけの表示ミラー、
    // mult(/coopClampNum( は受信stateの検証で有限範囲へ丸めるだけで、
    // どちらもバフ付与ではないため対象外(付与はヘルパー経由のまま)
    .filter((m) => !/^(1|0|m\.mult|mm\.mult|merged\w*\.mult|next|nextD|sf\.|post\.|state\.boss|minion\.|ev\.statusMult|mult\(|coopClampNum\(|src\.)/.test(m[2].trim()))
    .filter((m) => !m[2].includes('KIN_KING_ROT'));
  check(`${f}: ヘルパーを通らない直接上書きが無い`, direct.length === 0,
    direct.map((m) => m[0].trim()).join(' / '));
  check(`${f}: ヘルパーを使っている`, /merge(Buff|SharedBuff)MultState\(/.test(src));
}

// --- 4) 特殊経路は従来どおり ---
console.log('--- 特殊経路 ---');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8');
check('菌王の腐敗は従来どおり直接代入(解除と対の特殊経路)', uiSrc.includes('KIN_KING_ROT_ATK_BUFF'));
const coopSrc = fs.readFileSync(path.join(root, 'js', 'battle-coop.ts'), 'utf8');
check('協力のデバフ「強い方を残す」実装が残っている', coopSrc.includes('既存より強い方'));
const cmdSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
check('打ち消し(dispel)は従来どおり0に戻す', /t\.atkBuffTurns = 0; t\.atkBuffMult = 1;/.test(cmdSrc));

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed > 0 ? 1 : 0);
