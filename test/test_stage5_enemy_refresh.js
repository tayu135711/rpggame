/**
 * test/test_stage5_enemy_refresh.js — ステージ5の敵刷新 (2026/12/07 追加)
 * 直す前: ステージ5(海の精霊の修行の場)の通常敵は水しぶきの分身1種だけで単調だった
 *   (フィールド出現・増援・トレーナー・隠し部屋の守りがすべて同じ1種)。
 * 直し方: 海と精霊の修行の場に合う既存種族5種(ぶどう妖精トリオ・カニマン・
 *   さけにぎり坊や・いくらの大群・いちごスライム)を加えて6種にし、目玉の
 *   水しぶきの分身はフィールド出現で重み3倍(37.5%)に残した。敵の数値・レベル帯・
 *   ボス(海の精霊)は変えていない。プール平均は旧(HP80/攻撃15/経験値40)とほぼ同じ帯。
 * 実行方法: node test/test_stage5_enemy_refresh.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const stage5Src = fs.readFileSync(path.join(root, 'js', 'maze-stage5.ts'), 'utf8');
const enemyTypesSrc = fs.readFileSync(path.join(root, 'js', 'models-enemy-types.ts'), 'utf8');
const loreSrc = fs.readFileSync(path.join(root, 'js', 'monster-lore.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ENEMY_TYPES を出現順に抜き出す(インデックス = 配列の並び)
function parseEnemyTypes(src) {
  const start = src.indexOf('const ENEMY_TYPES');
  const body = src.slice(start);
  const entries = [];
  const re = /\{\s*name:\s*'([^']+)'/g;
  let m;
  const starts = [];
  while ((m = re.exec(body)) !== null) starts.push({ name: m[1], at: m.index });
  for (let i = 0; i < starts.length; i++) {
    const chunk = body.slice(starts[i].at, i + 1 < starts.length ? starts[i + 1].at : starts[i].at + 1200);
    const hp = /baseHp:\s*(\d+)/.exec(chunk);
    const atk = /\batk:\s*(\d+)/.exec(chunk);
    entries.push({
      name: starts[i].name,
      baseHp: hp ? Number(hp[1]) : null,
      atk: atk ? Number(atk[1]) : null,
      uncatchable: /uncatchable:\s*true/.test(chunk),
      bodySlam: /bodySlam:\s*true/.test(chunk),
    });
  }
  return entries;
}

function parsePool(src, label) {
  const m = new RegExp(label + '\\s*:\\s*\\[([^\\]]+)\\]').exec(src)
    || new RegExp(label + '[^=]*=\\s*\\[([^\\]]+)\\]').exec(src);
  if (!m) return null;
  return m[1].split(',').map(s => Number(s.trim())).filter(n => Number.isFinite(n));
}

const types = parseEnemyTypes(enemyTypesSrc);
check('ENEMY_TYPES が102種そろっている', types.length === 102, `count=${types.length}`);

const mobPool = parsePool(configSrc, '5');
check('STAGE_MOB_TYPE_IDX[5] が6種 [16,12,14,18,22,10]',
  JSON.stringify(mobPool) === JSON.stringify([16, 12, 14, 18, 22, 10]), JSON.stringify(mobPool));

const fieldPool = parsePool(stage5Src, 'STAGE5_ENEMY_POOL');
check('STAGE5_ENEMY_POOL が重み付き [16,16,16,12,14,18,22,10]',
  JSON.stringify(fieldPool) === JSON.stringify([16, 16, 16, 12, 14, 18, 22, 10]), JSON.stringify(fieldPool));

check('フィールド出現と増援プールの顔ぶれが一致する',
  JSON.stringify([...new Set(fieldPool)].sort((a, b) => a - b)) === JSON.stringify([...mobPool].sort((a, b) => a - b)));

check('1階・2階とも STAGE5_ENEMY_POOL で出現する([16] 直書きが残っていない)',
  (stage5Src.match(/spawnEnemy\(cellToWorldX\(c\), cellToWorldZ\(r\), STAGE5_ENEMY_POOL\)/g) || []).length === 2
  && !/spawnEnemy\([^)]*\[16\]\)/.test(stage5Src));

const expectedNames = {
  16: '水しぶきの分身', 12: 'ぶどう妖精トリオ', 14: 'カニマン',
  18: 'さけにぎり坊や', 22: 'いくらの大群', 10: 'いちごスライム',
};
check('プールの種族が想定どおり',
  mobPool.every(idx => types[idx] && types[idx].name === expectedNames[idx]),
  mobPool.map(idx => `${idx}:${types[idx] && types[idx].name}`).join(', '));

check('目玉の水しぶきの分身がプール先頭で、フィールド出現率は37.5%',
  mobPool[0] === 16 && fieldPool.filter(i => i === 16).length / fieldPool.length === 0.375);

function avg(pool, key) {
  return pool.reduce((s, idx) => s + types[idx][key], 0) / pool.length;
}
const fieldHp = avg(fieldPool, 'baseHp'), fieldAtk = avg(fieldPool, 'atk');
const mobHp = avg(mobPool, 'baseHp'), mobAtk = avg(mobPool, 'atk');
check(`フィールド出現の平均が旧帯(HP80/攻撃15)の±5%以内 (HP${fieldHp.toFixed(1)}/攻撃${fieldAtk.toFixed(2)})`,
  Math.abs(fieldHp - 80) / 80 <= 0.05 && Math.abs(fieldAtk - 15) / 15 <= 0.05);
check(`増援プールの平均が旧帯の±5%以内 (HP${mobHp.toFixed(1)}/攻撃${mobAtk.toFixed(2)})`,
  Math.abs(mobHp - 80) / 80 <= 0.05 && Math.abs(mobAtk - 15) / 15 <= 0.05);
check(`経験値(baseHp×0.5)の平均が旧(40)の±5%以内 (${(fieldHp * 0.5).toFixed(1)})`,
  Math.abs(fieldHp * 0.5 - 40) / 40 <= 0.05);

// 種族の数値が変わっていないこと(この刷新では数値を触らない)
const expectedStats = { 16: [80, 15], 12: [70, 14], 14: [72, 14], 18: [92, 17], 22: [96, 16], 10: [65, 12] };
check('6種のステータス(baseHp/atk)が従来値のまま',
  mobPool.every(idx => types[idx].baseHp === expectedStats[idx][0] && types[idx].atk === expectedStats[idx][1]),
  mobPool.map(idx => `${idx}:${types[idx].baseHp}/${types[idx].atk}`).join(', '));

check('ボス級(bodySlam)がプールに混ざっていない', mobPool.every(idx => !types[idx].bodySlam));
check('捕獲不可は水しぶきの分身だけ(追加5種は弁当につめられる)',
  mobPool.every(idx => (idx === 16) === types[idx].uncatchable));

const bossMatch = /STAGE_BOSS_TYPE_IDX[^=]*=\s*\{([^}]+)\}/.exec(configSrc);
const boss5 = bossMatch ? /\b5:\s*(\d+)/.exec(bossMatch[1]) : null;
check('ステージ5のボスはぷかぷかいか(idx91)、海の精霊(idx17)は種族記録だけ残り出現しない',
  boss5 && Number(boss5[1]) === 91 && types[91].name === 'ぷかぷかいか' && types[17].name === '海の精霊');

// レベル帯: base=1+5×(5-1)=21, minLv=round(21×0.85)=18, maxLv=round((21+11)×1.15)=37
const baseStage1 = Number(/CAPTURE_LEVEL_BASE_STAGE1\s*=\s*(\d+)/.exec(configSrc)[1]);
const perStage = Number(/CAPTURE_LEVEL_PER_STAGE\s*=\s*(\d+)/.exec(configSrc)[1]);
const bossBonus = Number(/CAPTURE_LEVEL_BOSS_BONUS\s*=\s*(\d+)/.exec(configSrc)[1]);
const base5 = baseStage1 + perStage * (5 - 1);
check('ステージ5のレベル帯が従来どおり(推奨21・18〜37)',
  base5 === 21 && Math.round(base5 * 0.85) === 18 && Math.round((base5 + bossBonus) * 1.15) === 37,
  `base=${base5}`);

check('6種とも図鑑設定がそろっている',
  mobPool.every(idx => loreSrc.includes(`'${types[idx].name}'`)),
  mobPool.filter(idx => !loreSrc.includes(`'${types[idx].name}'`)).map(idx => types[idx].name).join(', '));

console.log(failed === 0 ? '\n結果: 全合格' : `\n結果: ${failed}件失敗`);
process.exit(failed === 0 ? 0 : 1);
