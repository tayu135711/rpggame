// 総攻撃の威力測定+シミュレーション (2026-12-11)
// 現行 ALL_OUT_DAMAGE_MULT=0.42 と調整後 1.0 を比較する。
// - 1撃ごとのダメージ(通常攻撃 vs 総攻撃の1撃)
// - 合計 vs 雑魚HP(最小/中央/最大)・ボスHP
// - 1回の総攻撃で倒し切る割合(モンテカルロ)
// - 戦闘シミュレーション(通常攻撃のみ vs 毎ターン総攻撃): 勝率・平均ターン数
// - 連携攻撃(栄養)の合計と通常総攻撃との順序
// 実行: node scripts/measure-allout-power.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { transformSync } from 'rolldown/experimental';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlContent = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(root, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
const legacyScripts = scriptListMatch[1].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
  .split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);

const dom = new JSDOM(htmlContent, { url: 'http://localhost:5173/', runScripts: 'dangerously', pretendToBeVisual: true });
const { window } = dom;
window.requestAnimationFrame = (fn) => setTimeout(fn, 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.matchMedia = (query) => ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false });
const mockAudioParam = { value: 1, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} };
window.AudioContext = class {
  constructor() { this.destination = {}; this.currentTime = 0; }
  createGain() { return { gain: mockAudioParam, connect: function () { return this; } }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: function () { return this; }, frequency: mockAudioParam }; }
  createBuffer() { return { getChannelData: () => new Float32Array(1) }; }
  createBiquadFilter() { return { type: 'lowpass', frequency: mockAudioParam, connect: function () { return this; } }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: function () { return this; } }; };
};
window.webkitAudioContext = window.AudioContext;
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.Image = class { constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); } };
window.HTMLCanvasElement.prototype.getContext = function (type) {
  if (type === '2d') return { fillRect: () => {}, clearRect: () => {}, strokeRect: () => {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData: () => {}, createImageData: () => [], setTransform: () => {}, drawImage: () => {}, save: () => {}, fillText: () => {}, restore: () => {}, beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {}, stroke: () => {}, fill: () => {}, arc: () => {}, measureText: () => ({ width: 10 }), transform: () => {}, rect: () => {}, clip: () => {} };
  return null;
};
for (const relPath of legacyScripts) {
  const fullPath = path.join(root, relPath);
  if (!fs.existsSync(fullPath)) continue;
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try { jsCode = transformSync(fullPath, rawCode).code; } catch (e) { continue; }
  }
  try {
    const scriptEl = window.document.createElement('script');
    scriptEl.textContent = jsCode;
    window.document.head.appendChild(scriptEl);
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function (opts) {
        return { domElement: (opts && opts.canvas) || window.document.createElement('canvas'), setSize: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1, setClearColor: () => {}, getClearColor: () => new window.THREE.Color(0), getClearAlpha: () => 1, render: () => {}, dispose: () => {}, shadowMap: { enabled: false }, outputEncoding: 3001, capabilities: { isWebGL2: false }, getSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; }, getDrawingBufferSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; }, setRenderTarget: () => {}, getRenderTarget: () => null, clear: () => {}, getContext: () => ({}) };
      };
    }
  } catch (err) { /* 起動時エラーは対象外 */ }
}

const ev = (code) => window.eval(code);
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
function bandRarity(stage) { return stage <= 4 ? 2 : stage <= 12 ? 3 : 4; }
function bossHpMult(stage) {
  if (stage === 1) return ev('BOSS_HP_MULT_STAGE1');
  if (stage === 2) return ev('BOSS_HP_MULT_STAGE2');
  if (stage === 3) return ev('BOSS_HP_MULT_STAGE3');
  if (stage === 4) return ev('BOSS_HP_MULT_STAGE4');
  return ev('BOSS_HP_MULT');
}

// パーティモデル(推奨Lv・育てたパーティ): 4ステージ前に捕獲して育成、図鑑・家具ボーナス概算
function partyModel(stage) {
  const info = ev(`getStageLevelInfo(${stage})`);
  const recLv = info.recommended;
  const capStage = Math.max(1, stage - 4);
  const capPool = ev(`(STAGE_MOB_TYPE_IDX[${capStage}] || [])`);
  const capBases = capPool.map((idx) => { const t = ev(`ENEMY_TYPES[${idx}]`); return t ? (t.captureBaseHp ?? t.baseHp) : 0; }).filter((v) => v > 0);
  const medBase = median(capBases);
  const capLv = ev(`calcCaptureLevel(null, false, ${capStage})`);
  const recruit = ev(`calcRecruitStats(${medBase}, false)`);
  const rarity = bandRarity(stage);
  const equipAtk = ev(`getEquipStat('頭', ${rarity}).atk + getEquipStat('服', ${rarity}).atk + getEquipStat('足', ${rarity}).atk`);
  const equipHp = ev(`getEquipStat('頭', ${rarity}).hp + getEquipStat('服', ${rarity}).hp + getEquipStat('足', ${rarity}).hp`);
  const dexAtk = stage >= 14 ? 18 : stage >= 10 ? 8 : 0;
  const dexHp = stage >= 14 ? 60 : stage >= 10 ? 30 : 0;
  const decoAtk = stage >= 9 ? 5 : stage >= 5 ? 3 : 0;
  const decoHp = stage >= 9 ? 20 : stage >= 5 ? 10 : 0;
  const lvGain = Math.max(0, recLv - capLv);
  const atk = recruit.atk + lvGain * 1.5 + equipAtk + dexAtk + decoAtk;
  const hp = recruit.maxHp + lvGain * 4 + equipHp + dexHp + decoHp;
  return { recLv, capLv, medBase, atk, hp };
}

function stageEnemies(stage) {
  const poolIdx = ev(`(STAGE_MOB_TYPE_IDX[${stage}] || [])`);
  const mobs = poolIdx.map((idx) => {
    const t = ev(`ENEMY_TYPES[${idx}]`);
    return t ? { name: t.name, hp: ev(`scaleEnemyHp(${t.baseHp})`), atk: t.atk, element: t.element } : null;
  }).filter(Boolean);
  const bossIdx = ev(`STAGE_BOSS_TYPE_IDX[${stage}]`);
  let boss = null;
  if (typeof bossIdx === 'number') {
    const t = ev(`ENEMY_TYPES[${bossIdx}]`);
    if (t) {
      let hp;
      if (stage === 11) hp = 6000; // おにぎりロード固定HP
      else if (stage === 17) hp = 11404; // 菌王 全形態+覚醒復活の合計(実測値)
      else hp = Math.round(t.baseHp * bossHpMult(stage));
      const atkMult = stage === 1 ? 1.0 : 1.6;
      boss = { name: t.name, hp, atk: Math.round(t.atk * atkMult), element: t.element };
    }
  }
  return { mobs, boss };
}

// ===== Part 1: 1撃と合計の実測 =====
console.log('===== Part 1: 1撃ごとのダメージと合計(期待値) =====');
console.log('stage | 推奨Lv | 1人atk | 通常攻撃1撃 | 総攻撃1撃(0.42) | 総攻撃1撃(1.0) | 合計4体(0.42) | 合計4体(1.0) | 雑魚HP中央 | 合計/中央(0.42) | 合計/中央(1.0) | 雑魚HP最大 | 合計/最大(1.0) | ボスHP | 合計/ボス(0.42) | 合計/ボス(1.0)');
const part1 = [];
for (let stage = 1; stage <= 17; stage++) {
  if (stage === 10) continue;
  const p = partyModel(stage);
  const { mobs, boss } = stageEnemies(stage);
  const normalHit = p.atk + 2.5;
  const hit042 = Math.max(1, Math.round(normalHit * 0.42));
  const hit100 = Math.max(1, Math.round(normalHit * 1.0));
  const tot042 = hit042 * 4;
  const tot100 = hit100 * 4;
  const mobMed = median(mobs.map(m => m.hp));
  const mobMax = Math.max(...mobs.map(m => m.hp));
  part1.push({ stage, p, normalHit, hit042, hit100, tot042, tot100, mobMed, mobMax, boss, mobs });
  console.log(`${stage} | ${p.recLv} | ${Math.round(p.atk * 10) / 10} | ${Math.round(normalHit)} | ${hit042} | ${hit100} | ${tot042} | ${tot100} | ${mobMed} | ${Math.round(tot042 / mobMed * 100)}% | ${Math.round(tot100 / mobMed * 100)}% | ${mobMax} | ${Math.round(tot100 / mobMax * 100)}% | ${boss ? boss.hp : '-'} | ${boss ? Math.round(tot042 / boss.hp * 1000) / 10 + '%' : '-'} | ${boss ? Math.round(tot100 / boss.hp * 1000) / 10 + '%' : '-'}`);
}

// ===== Part 2: 連携攻撃との順序 =====
// coop合計 = (Σ 1人ぶん×affinity×stab(1.6)×comboMult) × 1.75(フィニッシュ+75%)
// 代表ケース: 単発1.25(等倍) / コンボ1.60(等倍) / フルコース2.00(弱点1.5) / フルコース2.00(等倍)
console.log('\n===== Part 2: 連携攻撃の合計と順序(代表ステージ) =====');
console.log('stage | 通常総攻撃合計(0.42→1.0) | 連携・単発1.25等倍(0.42→1.0) | 連携・コンボ1.60等倍 | 連携・フルコース2.00等倍 | 連携・フルコース2.00弱点1.5 | ボスHP | フルコース弱点/ボス(1.0)');
function coopTotal(baseTotal, affinity, comboMult) {
  const sum = baseTotal * affinity * 1.6 * Math.min(2.5, comboMult);
  return Math.round(sum * 1.75);
}
for (const r of part1) {
  if (![2, 6, 9, 11, 13, 15, 17].includes(r.stage)) continue;
  const single042 = coopTotal(r.tot042, 1.0, 1.25), single100 = coopTotal(r.tot100, 1.0, 1.25);
  const combo100 = coopTotal(r.tot100, 1.0, 1.60);
  const full100 = coopTotal(r.tot100, 1.0, 2.00);
  const fullWeak100 = coopTotal(r.tot100, 1.5, 2.00);
  console.log(`${r.stage} | ${r.tot042}→${r.tot100} | ${single042}→${single100} | ${combo100} | ${full100} | ${fullWeak100} | ${r.boss ? r.boss.hp : '-'} | ${r.boss ? Math.round(fullWeak100 / r.boss.hp * 100) + '%' : '-'}`);
}
console.log('順序の確認: 連携/通常総攻撃の比は基礎倍率によらず一定(単発等倍=3.5倍、コンボ等倍=4.48倍、フルコース等倍=5.6倍、フルコース弱点=8.4倍)。基礎倍率を上げても順序は崩れない。');

// ===== Part 3: 倒し切る割合(モンテカルロ) =====
console.log('\n===== Part 3: 1回の総攻撃で倒し切る割合(2000試行、乱数・終了条件込み) =====');
console.log('stage | 対象 | 0.42 | 1.0');
function killProb(atk, mult, targetHp, trials = 2000) {
  let kills = 0;
  for (let i = 0; i < trials; i++) {
    let hp = targetHp;
    for (let f = 0; f < 4 && hp > 0; f++) {
      hp -= Math.max(1, Math.round((atk + Math.random() * 5) * mult));
    }
    if (hp <= 0) kills++;
  }
  return Math.round(kills / trials * 1000) / 10;
}
for (const r of part1) {
  if (![2, 6, 9, 11, 13, 15, 17].includes(r.stage)) continue;
  console.log(`${r.stage} | 雑魚中央HP${r.mobMed} | ${killProb(r.p.atk, 0.42, r.mobMed)}% | ${killProb(r.p.atk, 1.0, r.mobMed)}%`);
  console.log(`${r.stage} | 雑魚最大HP${r.mobMax} | ${killProb(r.p.atk, 0.42, r.mobMax)}% | ${killProb(r.p.atk, 1.0, r.mobMax)}%`);
  if (r.boss) console.log(`${r.stage} | ボスHP${r.boss.hp} | ${killProb(r.p.atk, 0.42, r.boss.hp)}% | ${killProb(r.p.atk, 1.0, r.boss.hp)}%`);
}

// ===== Part 4: 戦闘シミュレーション =====
// 敵の攻撃: atk+rand*5 をランダムな生存味方へ。味方は通常攻撃 or 総攻撃。
// 戦略A: 全員通常攻撃(対象は最前列の生存敵、倒れたら次へ流れる)
// 戦略B: 毎ターン総攻撃(対象が倒れたら終了、余った味方は攻撃しない)
console.log('\n===== Part 4: 戦闘シミュレーション(300試行) =====');
function simBattle(party, enemies, strategy, mult) {
  const allies = party.map(a => ({ ...a }));
  const foes = enemies.map(e => ({ ...e }));
  let turns = 0;
  while (turns < 60) {
    turns++;
    // 味方フェーズ
    if (strategy === 'allout') {
      const target = foes.find(e => e.hp > 0);
      if (!target) break;
      for (const a of allies) {
        if (a.hp <= 0) continue;
        if (target.hp <= 0) break; // 終了条件
        target.hp -= Math.max(1, Math.round((a.atk + Math.random() * 5) * mult));
      }
    } else {
      for (const a of allies) {
        if (a.hp <= 0) continue;
        const target = foes.find(e => e.hp > 0);
        if (!target) break;
        target.hp -= Math.max(1, Math.round(a.atk + Math.random() * 5));
      }
    }
    if (foes.every(e => e.hp <= 0)) return { win: true, turns };
    // 敵フェーズ
    for (const e of foes) {
      if (e.hp <= 0) continue;
      const alive = allies.filter(a => a.hp > 0);
      if (!alive.length) break;
      const t = alive[Math.floor(Math.random() * alive.length)];
      t.hp -= Math.max(1, Math.round(e.atk + Math.random() * 5));
    }
    if (allies.every(a => a.hp <= 0)) return { win: false, turns };
  }
  return { win: foes.every(e => e.hp <= 0), turns };
}
function simSet(stage, foeKind) {
  const r = part1.find(x => x.stage === stage);
  const party = Array.from({ length: 4 }, () => ({ atk: r.p.atk, hp: r.p.hp }));
  let foes;
  if (foeKind === 'boss') foes = [{ hp: r.boss.hp, atk: r.boss.atk }];
  else {
    const med = r.mobs[Math.floor(r.mobs.length / 2)] || r.mobs[0];
    foes = Array.from({ length: 3 }, () => ({ hp: r.mobMed, atk: med.atk }));
  }
  const out = {};
  for (const [name, strategy, mult] of [['通常攻撃のみ', 'normal', 1.0], ['総攻撃0.42', 'allout', 0.42], ['総攻撃1.0', 'allout', 1.0]]) {
    let wins = 0, turnSum = 0;
    const N = 300;
    for (let i = 0; i < N; i++) {
      const res = simBattle(party, foes, strategy, mult);
      if (res.win) { wins++; turnSum += res.turns; }
    }
    out[name] = { winRate: Math.round(wins / N * 1000) / 10, avgTurns: wins ? Math.round(turnSum / wins * 10) / 10 : null };
  }
  return out;
}
for (const stage of [2, 6, 11, 15, 17]) {
  const mobRes = simSet(stage, 'mob');
  console.log(`S${stage} 雑魚3体: 通常攻撃のみ 勝率${mobRes['通常攻撃のみ'].winRate}% 平均${mobRes['通常攻撃のみ'].avgTurns}T / 総攻撃0.42 勝率${mobRes['総攻撃0.42'].winRate}% 平均${mobRes['総攻撃0.42'].avgTurns}T / 総攻撃1.0 勝率${mobRes['総攻撃1.0'].winRate}% 平均${mobRes['総攻撃1.0'].avgTurns}T`);
  const r = part1.find(x => x.stage === stage);
  if (r.boss) {
    const bossRes = simSet(stage, 'boss');
    console.log(`S${stage} ボス: 通常攻撃のみ 勝率${bossRes['通常攻撃のみ'].winRate}% 平均${bossRes['通常攻撃のみ'].avgTurns}T / 総攻撃0.42 勝率${bossRes['総攻撃0.42'].winRate}% 平均${bossRes['総攻撃0.42'].avgTurns}T / 総攻撃1.0 勝率${bossRes['総攻撃1.0'].winRate}% 平均${bossRes['総攻撃1.0'].avgTurns}T`);
  }
}

// ===== Part 5: 連携攻撃の基礎倍率の候補比較 =====
// 通常総攻撃=1.0固定。連携側の基礎倍率候補ごとに:
// (a) 最弱ケース(脂質単発0.78・相性不利0.5)の合計÷通常総攻撃合計
// (b) 標準ケース(単発1.25・等倍)の比
// (c) フルコース弱点(2.00・相性1.5)のボスHP比(代表ステージ)
console.log('\n===== Part 5: 連携攻撃の基礎倍率候補の比較 =====');
console.log('連携基礎倍率 | 最弱ケース比 | 標準ケース比 | フルコース弱点 S2ボス比 | S6 | S9 | S13 | S17 | 現行連携(0.42)比');
for (const base of [0.42, 0.5, 0.6, 0.7, 1.0]) {
  const weakRatio = base * 0.5 * 1.6 * 0.78 * 1.75;
  const stdRatio = base * 1.0 * 1.6 * 1.25 * 1.75;
  const fullWeak = (stage) => {
    const r = part1.find(x => x.stage === stage);
    return Math.round(r.tot100 * base * 1.5 * 1.6 * 2.0 * 1.75 / r.boss.hp * 100);
  };
  console.log(`${base} | ${Math.round(weakRatio * 100) / 100}倍 | ${Math.round(stdRatio * 100) / 100}倍 | ${fullWeak(2)}% | ${fullWeak(6)}% | ${fullWeak(9)}% | ${fullWeak(13)}% | ${fullWeak(17)}% | ${Math.round(base / 0.42 * 100) / 100}倍`);
}

// ===== Part 6: 連携攻撃を使ったボス戦シミュレーション =====
// 1ターン目に連携攻撃(フルコース弱点)を1回使い、以降は総攻撃1.0。連携基礎倍率0.42/0.6/1.0で比較。
console.log('\n===== Part 6: ボス戦で連携攻撃(フルコース弱点)を1回使った場合 =====');
function simBossWithCoop(stage, coopBase) {
  const r = part1.find(x => x.stage === stage);
  const party = Array.from({ length: 4 }, () => ({ atk: r.p.atk, hp: r.p.hp }));
  let wins = 0, turnSum = 0;
  const N = 300;
  for (let i = 0; i < N; i++) {
    const allies = party.map(a => ({ ...a }));
    let bossHp = r.boss.hp;
    let turns = 0, win = false;
    while (turns < 60) {
      turns++;
      if (turns === 1) {
        // 連携攻撃: 1人ぶん×相性1.5×stab1.6×combo2.0、合計+フィニッシュ75%
        let sum = 0;
        for (const a of allies) {
          if (a.hp <= 0) continue;
          sum += Math.max(1, Math.round((a.atk + Math.random() * 5) * coopBase * 1.5 * 1.6 * 2.0));
        }
        bossHp -= sum + Math.round(sum * 0.75);
      } else {
        for (const a of allies) {
          if (a.hp <= 0 || bossHp <= 0) continue;
          bossHp -= Math.max(1, Math.round((a.atk + Math.random() * 5) * 1.0));
        }
      }
      if (bossHp <= 0) { win = true; break; }
      const alive = allies.filter(a => a.hp > 0);
      if (!alive.length) break;
      const t = alive[Math.floor(Math.random() * alive.length)];
      t.hp -= Math.max(1, Math.round(r.boss.atk + Math.random() * 5));
      if (allies.every(a => a.hp <= 0)) break;
    }
    if (win) { wins++; turnSum += turns; }
  }
  return { winRate: Math.round(wins / N * 1000) / 10, avgTurns: wins ? Math.round(turnSum / wins * 10) / 10 : null };
}
for (const stage of [2, 6, 9, 13, 17]) {
  const parts = [0.42, 0.6, 1.0].map(b => { const s = simBossWithCoop(stage, b); return `連携基礎${b}: 勝率${s.winRate}% 平均${s.avgTurns}T`; });
  console.log(`S${stage} ボス: ${parts.join(' / ')}`);
}
process.exit(0);
