// 総攻撃の実効ダメージ測定 (2026-12-10)
// ゲーム本体を jsdom で読み込み、ステージ帯ごとに
// 「推奨Lvパーティ4体の総攻撃合計ダメージ」と「そのステージの雑魚HP」を実測する。
// 実行: node scripts/measure-allout-damage.mjs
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
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: function () { return this; } }; }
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

// 装備レア度の帯 (PR #120 の段階分けに合わせる): S1-4=★2, S5-8=★3, S9-12=★3(★4約14%), S13-17=★4
function bandRarity(stage) { return stage <= 4 ? 2 : stage <= 12 ? 3 : 4; }

const rows = [];
for (let stage = 1; stage <= 17; stage++) {
  if (stage === 10) continue; // 試練の祭壇は進行順に入らない
  const info = ev(`getStageLevelInfo(${stage})`);
  const recLv = info.recommended;
  // 雑魚HP: そのステージの出現プール
  const poolIdx = ev(`(STAGE_MOB_TYPE_IDX[${stage}] || [])`);
  const mobHps = poolIdx.map((idx) => {
    const t = ev(`ENEMY_TYPES[${idx}]`);
    return t ? ev(`scaleEnemyHp(${t.baseHp})`) : 0;
  }).filter((v) => v > 0);
  const bossIdx = ev(`STAGE_BOSS_TYPE_IDX[${stage}]`);
  const bossHp = (typeof bossIdx === 'number') ? ev(`Math.round(ENEMY_TYPES[${bossIdx}].baseHp * BOSS_HP_MULT)`) : null;

  // パーティ4体の攻撃力モデル:
  // 捕獲直後 atk = calcRecruitStats(captureBaseHp).atk、レベル成長 +1.5/Lv(平均)、
  // 装備 = 帯レア度の3部位合計。捕獲レベルは calcCaptureLevel。
  // 種族は「そのステージと1つ前のステージのプール」の中央値 captureBaseHp を使う。
  const prevPool = stage > 1 ? ev(`(STAGE_MOB_TYPE_IDX[${stage - 1}] || [])`) : [];
  const allyPool = [...poolIdx, ...prevPool];
  const captureBases = allyPool.map((idx) => {
    const t = ev(`ENEMY_TYPES[${idx}]`);
    return t ? (t.captureBaseHp ?? t.baseHp) : 0;
  }).filter((v) => v > 0);
  const medCaptureBase = median(captureBases);
  const captureLv = ev(`calcCaptureLevel(null, false, ${stage})`);
  const recruitAtk = ev(`calcRecruitStats(${medCaptureBase}, false).atk`);
  const rarity = bandRarity(stage);
  const equipAtk = ev(`getEquipStat('頭', ${rarity}).atk + getEquipStat('服', ${rarity}).atk + getEquipStat('足', ${rarity}).atk`);
  const growth = Math.max(0, (recLv - captureLv)) * 1.5;
  const atkPerFighter = recruitAtk + growth + equipAtk;
  // 総攻撃: 1人ぶん = atk + rand*5 (期待値 +2.5)。会心は素では0%(バフのみ)なので期待値に含めない。
  const allOutPerFighter = atkPerFighter + 2.5;
  const allOutTotal4 = allOutPerFighter * 4;
  const medMobHp = median(mobHps);
  rows.push({
    stage, recLv, captureLv, medCaptureBase, recruitAtk, growth: Math.round(growth * 10) / 10, equipAtk,
    atkPerFighter: Math.round(atkPerFighter * 10) / 10,
    allOutTotal4: Math.round(allOutTotal4),
    mobHpMin: Math.min(...mobHps), mobHpMed: medMobHp, mobHpMax: Math.max(...mobHps),
    ratioMed: Math.round((allOutTotal4 / medMobHp) * 100),
    ratioMin: Math.round((allOutTotal4 / Math.max(...mobHps)) * 100),
    ratioMax: Math.round((allOutTotal4 / Math.min(...mobHps)) * 100),
    bossHp, bossRatio: bossHp ? Math.round((allOutTotal4 / bossHp) * 1000) / 10 : null,
  });
}

console.log('stage | 推奨Lv | 捕獲Lv | 種族基準HP中央 | 捕獲atk | 成長 | 装備atk | 1人atk | 総攻撃合計(4体) | 雑魚HP(最小/中央/最大) | 合計÷中央HP% | 合計÷最大HP% | 合計÷最小HP% | ボスHP | ボス比%');
for (const r of rows) {
  console.log(`${r.stage} | ${r.recLv} | ${r.captureLv} | ${r.medCaptureBase} | ${r.recruitAtk} | ${r.growth} | ${r.equipAtk} | ${r.atkPerFighter} | ${r.allOutTotal4} | ${r.mobHpMin}/${r.mobHpMed}/${r.mobHpMax} | ${r.ratioMed}% | ${r.ratioMin}% | ${r.ratioMax}% | ${r.bossHp} | ${r.bossRatio}%`);
}

// モデルB: 育てたパーティ(4ステージ前に捕獲して推奨Lvまで育成+図鑑ボーナス+家具の一部)
// 実プレイでは仲間は捕獲したまま育つため、モデルA(同ステージ捕獲)より攻撃力が高い。
console.log('\nモデルB(育てたパーティ): stage | 1人atk | 総攻撃合計 | 合計÷中央HP% | 合計÷最大HP%');
const rowsB = [];
for (let stage = 1; stage <= 17; stage++) {
  if (stage === 10) continue;
  const info = ev(`getStageLevelInfo(${stage})`);
  const recLv = info.recommended;
  const capStage = Math.max(1, stage - 4);
  const capPool = ev(`(STAGE_MOB_TYPE_IDX[${capStage}] || [])`);
  const capBases = capPool.map((idx) => { const t = ev(`ENEMY_TYPES[${idx}]`); return t ? (t.captureBaseHp ?? t.baseHp) : 0; }).filter((v) => v > 0);
  const medBase = median(capBases);
  const capLv = ev(`calcCaptureLevel(null, false, ${capStage})`);
  const recruitAtk = ev(`calcRecruitStats(${medBase}, false).atk`);
  const rarity = bandRarity(stage);
  const equipAtk = ev(`getEquipStat('頭', ${rarity}).atk + getEquipStat('服', ${rarity}).atk + getEquipStat('足', ${rarity}).atk`);
  // 図鑑ボーナス攻撃: 50種で+8、60種でさらに+10 (進行に応じて概算)。家具は全置き+9の半分程度を想定。
  const dexAtk = stage >= 14 ? 18 : stage >= 10 ? 8 : 0;
  const decoAtk = stage >= 9 ? 5 : stage >= 5 ? 3 : 0;
  const atk = recruitAtk + Math.max(0, recLv - capLv) * 1.5 + equipAtk + dexAtk + decoAtk;
  const total = (atk + 2.5) * 4;
  const poolIdx = ev(`(STAGE_MOB_TYPE_IDX[${stage}] || [])`);
  const mobHps = poolIdx.map((idx) => { const t = ev(`ENEMY_TYPES[${idx}]`); return t ? ev(`scaleEnemyHp(${t.baseHp})`) : 0; }).filter((v) => v > 0);
  const med = median(mobHps);
  rowsB.push({ stage, atk: Math.round(atk * 10) / 10, total: Math.round(total), ratioMed: Math.round((total / med) * 100), ratioMaxHp: Math.round((total / Math.max(...mobHps)) * 100) });
  console.log(`${stage} | ${Math.round(atk * 10) / 10} | ${Math.round(total)} | ${Math.round((total / med) * 100)}% | ${Math.round((total / Math.max(...mobHps)) * 100)}%`);
}
console.log('帯ごとの中央値(モデルB):');
for (const [a, b] of [[1, 4], [5, 8], [9, 12], [13, 16], [17, 17]]) {
  const rs = rowsB.filter((r) => r.stage >= a && r.stage <= b);
  console.log(`S${a}-${b}: ${rs.map((r) => r.ratioMed + '%').join(', ')} (帯中央 ${median(rs.map((r) => r.ratioMed))}%)`);
}

// 帯ごとの集計
const bands = [[1, 4], [5, 8], [9, 12], [13, 16], [17, 17]];
console.log('\n帯ごとの中央値(合計÷雑魚HP中央):');
for (const [a, b] of bands) {
  const rs = rows.filter((r) => r.stage >= a && r.stage <= b);
  console.log(`S${a}-${b}: ${rs.map((r) => r.ratioMed + '%').join(', ')} (帯中央 ${median(rs.map((r) => r.ratioMed))}%)`);
}
process.exit(0);
