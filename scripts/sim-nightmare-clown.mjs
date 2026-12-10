#!/usr/bin/env node
/* 悪夢のポップコーンピエロの強さ検証 (2026/12/10 ユーザー決定)
   目標: その帯の適正パーティ(推奨Lv・★3中心・準備なし)では勝率が低く、
   しっかり準備(★4・攻撃低下・回復)すれば勝てる水準。
   帯の雑魚プールから HP=中央値×H、こうげき=最大×A の候補を比べる。
   戦闘モデル: 味方4人。通常=atk+U(0,5)×相性、技=通常×1.755(MP9、MP回復6/ターン相当で
   技は2ターンに1回まで)、敵=atk×0.75×U(0.8,1.2)、技(35%)は×1.5。
   敵はランダムな味方を狙う(30%でHP最少を狙う)。準備ありは攻撃低下0.7を2〜4ターン維持し、
   HP40%以下の味方を回復薬(最大HP50%)で回復する(3回まで)。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const configSrc = fs.readFileSync(path.join(root, 'js/config.ts'), 'utf8');
const typesSrc = fs.readFileSync(path.join(root, 'js/models-enemy-types.ts'), 'utf8');
const types = [];
for (const m of typesSrc.matchAll(/name:\s*'([^']+)'[^}]{0,300}?baseHp:\s*(\d+)[^}]{0,200}?atk:\s*(\d+)/g)) {
  const cap = m[0].match(/captureBaseHp:\s*(\d+)/);
  types.push({ name: m[1], baseHp: +m[2], captureBaseHp: cap ? +cap[1] : Math.round(+m[2] * 0.9), atk: +m[3] });
}
const pools = {};
const poolBlock = configSrc.match(/const STAGE_MOB_TYPE_IDX[^=]*=\s*\{([\s\S]*?)\n\};/)[1];
for (const m of poolBlock.matchAll(/(\d+):\s*\[([\d,\s]+)\]/g)) pools[+m[1]] = m[2].split(',').map((s) => +s.trim()).filter(Number.isFinite);
const RECO = { 3: 15, 6: 28, 11: 58, 12: 60, 17: 90 };
const recoLv = (s) => RECO[s] ?? (1 + 5 * (s - 1));
const median = (a) => { const b = [...a].sort((x, y) => x - y); const mid = Math.floor(b.length / 2); return b.length % 2 ? b[mid] : (b[mid - 1] + b[mid]) / 2; };
let seed = 1234567;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

function party(stageNo, prepared) {
  const lv = recoLv(stageNo);
  const pool = pools[stageNo].map((i) => types[i]).filter(Boolean);
  const atk0 = median(pool.map((t) => (5 + t.captureBaseHp / 9) * 1.3));
  const equipAtk = prepared ? 14 : 8; // ★4中心 / ★3中心の装備分
  const atk = atk0 + 1.5 * (lv - 1) + equipAtk;
  const maxHp = median(pool.map((t) => t.captureBaseHp * 1.495)) + 4 * (lv - 1) + (prepared ? 40 : 20);
  return Array.from({ length: 4 }, () => ({ atk, hp: maxHp, maxHp, mp: 40, alive: true }));
}

const BOSS_IDX = { 5: 17, 9: 39, 12: 41, 17: 54 };
function fight(stageNo, H, A, prepared) {
  const boss = types[BOSS_IDX[stageNo]];
  const foe = { hp: Math.round(boss.baseHp * 7.7 * H), atk: Math.round(boss.atk * 1.6 * A) };
  const allies = party(stageNo, prepared);
  let potions = prepared ? 3 : 0;
  let debuffTurns = 0;
  for (let turn = 1; turn <= 30; turn++) {
    // 味方行動
    for (const a of allies) {
      if (!a.alive || foe.hp <= 0) continue;
      const hurt = allies.filter((x) => x.alive && x.hp < x.maxHp * 0.4);
      if (prepared && potions > 0 && hurt.length > 0 && a === allies[0]) {
        const t = hurt.sort((x, y) => x.hp - y.hp)[0];
        t.hp = Math.min(t.maxHp, t.hp + t.maxHp * 0.5); potions--; continue;
      }
      if (prepared && debuffTurns <= 0 && a === allies[1] && rnd() < 0.8) { debuffTurns = 3; continue; }
      const useSkill = a.mp >= 9 && rnd() < 0.5;
      if (useSkill) a.mp -= 9;
      const dmg = (a.atk + rnd() * 5) * 1.05 * (useSkill ? 1.755 : 1);
      foe.hp -= dmg;
    }
    if (foe.hp <= 0) return { win: true, turns: turn };
    // 敵行動: 40%で全体技(0.9倍×全員)、それ以外は単体攻撃
    if (rnd() < 0.4) {
      for (const t of allies.filter((x) => x.alive)) {
        t.hp -= foe.atk * 0.75 * (0.8 + rnd() * 0.4) * 0.9 * (debuffTurns > 0 ? 0.7 : 1);
        if (t.hp <= 0) t.alive = false;
      }
    } else {
      const alive = allies.filter((x) => x.alive);
      const target = rnd() < 0.3 ? alive.sort((x, y) => x.hp - y.hp)[0] : alive[Math.floor(rnd() * alive.length)];
      target.hp -= foe.atk * 0.75 * (0.8 + rnd() * 0.4) * (debuffTurns > 0 ? 0.7 : 1);
      if (target.hp <= 0) target.alive = false;
    }
    if (debuffTurns > 0) debuffTurns--;
    allies.forEach((a) => { a.mp = Math.min(60, a.mp + 6); });
    if (allies.every((a) => !a.alive)) return { win: false, turns: turn };
  }
  return { win: false, turns: 30 };
}

for (const [H, A] of [[1.8, 2.2], [2.2, 2.4], [2.6, 2.6], [2.2, 2.8]]) {
  const rows = [];
  for (const s of [5, 9, 12, 17]) {
    let wu = 0, wp = 0, tu = 0;
    const N = 3000;
    for (let i = 0; i < N; i++) { const r = fight(s, H, A, false); if (r.win) { wu++; tu += r.turns; } }
    for (let i = 0; i < N; i++) { const r = fight(s, H, A, true); if (r.win) wp++; }
    rows.push(`S${s}: 準備なし ${(wu / N * 100).toFixed(1)}% (勝ち平均${wu ? (tu / wu).toFixed(1) : '-'}ターン) / 準備あり ${(wp / N * 100).toFixed(1)}%`);
  }
  console.log(`H=${H} A=${A}\n  ` + rows.join('\n  '));
}
