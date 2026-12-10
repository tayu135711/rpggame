#!/usr/bin/env node
/* ミミックの強さ検証 (2026/12/10「ミミック弱すぎる」指摘)
   帯の雑魚プール(STAGE_MOB_TYPE_IDX)と種族値(ENEMY_TYPES)を実ソースから読み、
   旧式(HP=60+12.5×ステージ・こうげき=8+2×ステージ、12で頭打ち)と
   新式(HP=帯HP中央値×3・こうげき=帯最大×1.6)を比べる。
   パーティモデル: 推奨Lvの4人。味方こうげき=(5+captureBaseHp/9)×1.3+1.5×(Lv-1)、
   最大HP=captureBaseHp×1.495+4×(Lv-1)(代表種族の中央値)。通常攻撃=atk+U(0,5)、
   技は通常×1.755で2人分を想定(技ミックス)。敵ダメージ=atk×0.75×U(0.8,1.2)、
   ミミックの技かみつきは×1.25。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const configSrc = fs.readFileSync(path.join(root, 'js/config.ts'), 'utf8');
const typesSrc = fs.readFileSync(path.join(root, 'js/models-enemy-types.ts'), 'utf8');

// 種族値: name/baseHp/captureBaseHp/atk を順序どおりに拾う
const types = [];
for (const m of typesSrc.matchAll(/name:\s*'([^']+)'[^}]{0,300}?baseHp:\s*(\d+)[^}]{0,200}?atk:\s*(\d+)/g)) {
  const cap = m[0].match(/captureBaseHp:\s*(\d+)/);
  types.push({ name: m[1], baseHp: +m[2], captureBaseHp: cap ? +cap[1] : Math.round(+m[2] * 0.9), atk: +m[3] });
}
// 帯プール
const pools = {};
const poolBlock = configSrc.match(/const STAGE_MOB_TYPE_IDX[^=]*=\s*\{([\s\S]*?)\n\};/)[1];
for (const m of poolBlock.matchAll(/(\d+):\s*\[([\d,\s]+)\]/g)) {
  pools[+m[1]] = m[2].split(',').map((s) => +s.trim()).filter((n) => Number.isFinite(n));
}
const RECO = { 3: 15, 6: 28, 11: 58, 12: 60, 17: 90 };
const recoLv = (s) => RECO[s] ?? (1 + 5 * (s - 1));
const median = (a) => { const b = [...a].sort((x, y) => x - y); const mid = Math.floor(b.length / 2); return b.length % 2 ? b[mid] : (b[mid - 1] + b[mid]) / 2; };
const scaleHp = (h) => Math.round(h * 1.5);

function partyModel(stageNo) {
  const lv = recoLv(stageNo);
  const pool = pools[stageNo].map((i) => types[i]).filter(Boolean);
  const atk0 = median(pool.map((t) => (5 + t.captureBaseHp / 9) * 1.3));
  const atk = atk0 + 1.5 * (lv - 1);
  const maxHp = median(pool.map((t) => t.captureBaseHp * 1.495)) + 4 * (lv - 1);
  const normal = atk + 2.5;
  const dps = normal * 2 + normal * 1.755 * 2; // 通常2人+技2人
  return { lv, atk, maxHp, dps };
}

console.log('stage | Lv | 帯HP中央値 | 旧ミミック HP/atk → 倒すまで(ターン) | 新ミミック HP/atk → 倒すまで | 新:1ターンの被ダメ(技込み最大)・味方HP比');
for (const s of [3, 5, 6, 9, 12, 14, 17]) {
  const pool = pools[s].map((i) => types[i]).filter(Boolean);
  const medHp = median(pool.map((t) => scaleHp(t.baseHp)));
  const topAtk = Math.max(...pool.map((t) => t.atk));
  const old = { hp: Math.round(60 + 12.5 * Math.min(12, s)), atk: 8 + 2 * Math.min(12, s) };
  const neu = { hp: Math.round(medHp * 3.0), atk: Math.round(topAtk * 1.6) };
  const p = partyModel(s);
  const turns = (hp) => (hp / p.dps).toFixed(1);
  const dmgMax = neu.atk * 0.75 * 1.2 * 1.25; // 技かみつき・乱数上限
  const pct = ((dmgMax / p.maxHp) * 100).toFixed(0);
  console.log(`S${s} | Lv${p.lv} | ${medHp} | ${old.hp}/${old.atk} → ${turns(old.hp)} | ${neu.hp}/${neu.atk} → ${turns(neu.hp)} | ${dmgMax.toFixed(0)} (${pct}%)`);
}
