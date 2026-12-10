/**
 * test/test_dex_pending_bonus.js — マイルストーン到達のきっかけになった個体へのボーナス適用 (2026/12/10)
 * 検証:
 *  - 60種目を捕獲した個体(保留中)も、そのマイルストーンのHP+80・攻撃+10を受け取る
 *  - 保留個体が二重に適用されない(パーティ/ボックスと重なっても1回だけ)
 *  - 合体は配置後にマイルストーン判定が走る(合体個体が適用先に入る順序)
 * 実行方法: node test/test_dex_pending_bonus.js
 */
const fs = require('fs');
const path = require('path');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const configSrc = read('js/config.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function sliceFn(src, name) { const s = src.indexOf(`function ${name}`); return src.slice(s, src.indexOf('\n}\n', s) + 3); }
const dexStart = configSrc.indexOf('const DEX_MILESTONES');
const dexEndMarker = 'window.checkDexMilestones = checkDexMilestones;';
const dexSlice = configSrc.slice(dexStart, configSrc.indexOf(dexEndMarker) + dexEndMarker.length);

const snippet = `
let caughtMonsters = new Set();
let storyFlags = {};
${sliceFn(configSrc, 'calcRecruitStats')}
${dexSlice}
globalThis.__api = { calcRecruitStats, checkDexMilestones,
  setCaught: (a) => { caughtMonsters = new Set(a); },
  markCaught: (n) => { caughtMonsters.add(n); },
  setBonusState: (claimed, hp, atk) => { dexClaimedMilestones = new Set(claimed); dexHpBonus = hp; dexAtkBonus = atk; },
  getState: () => ({ claimed: [...dexClaimedMilestones], hp: dexHpBonus, atk: dexAtkBonus }) };
`;
const js = transformSync(path.join(root, 'js/config.ts'), snippet).code;
const ENEMY_TYPES = [];
for (let i = 1; i <= 65; i++) ENEMY_TYPES.push({ name: '種' + i });

function makeWorld() {
  const partyFighter = { name: '既存なかま', hp: 132, maxHp: 165, atk: 24 }; // 素115/16 + HP+50・攻撃+8
  const pending = [];
  const windowStub = {
    getAllFighters: () => [partyFighter],
    box: [],
    getPendingRecruitFighters: () => pending.map((p) => p.fighter),
    showToast: () => {}, updatePartyPanel: () => {}, updateAllyHpList: () => {}, saveGame: () => {},
    grantDexCompleteFurniture: () => {},
    getDecorationBonusApplied: () => ({ hp: 0, atk: 0, mp: 0 }),
  };
  const api = new Function('window', 'ENEMY_TYPES', js + '\nreturn globalThis.__api;')(windowStub, ENEMY_TYPES);
  api.setBonusState([10, 20, 30, 40, 50], 50, 8);
  api.setCaught(Array.from({ length: 59 }, (_, i) => '種' + (i + 1)));
  return { api, partyFighter, pending, windowStub };
}

// 60種目を捕獲: 生成→保留→登録→判定 の順(battle-commands.ts と同じ)
{
  const { api, partyFighter, pending } = makeWorld();
  const stats = api.calcRecruitStats(100, false);
  const captured = { name: '種60', hp: stats.hp, maxHp: stats.maxHp, atk: stats.atk };
  pending.push({ fighter: captured });
  api.markCaught('種60');
  api.checkDexMilestones();
  check('60種マイルストーンが達成される', api.getState().claimed.includes(60));
  check('既存なかまにHP+80・攻撃+10が付く', partyFighter.maxHp === 245 && partyFighter.atk === 34, JSON.stringify(partyFighter));
  check('きっかけになった捕獲個体にもHP+80・攻撃+10が付く', captured.maxHp === 245 && captured.atk === 34, JSON.stringify(captured));
  check('捕獲個体の現在HPも増えた分だけ上がる(蘇生はしない)', captured.hp === stats.hp + 80, `hp=${captured.hp} 生成時=${stats.hp}`);
}

// 二重適用なし: 保留個体がボックスにも入っている異常系でも1回だけ
{
  const { api, pending, windowStub } = makeWorld();
  const stats = api.calcRecruitStats(100, false);
  const captured = { name: '種60', hp: stats.hp, maxHp: stats.maxHp, atk: stats.atk };
  pending.push({ fighter: captured });
  windowStub.box.push(captured);
  api.markCaught('種60');
  api.checkDexMilestones();
  check('保留とボックスに重なっても二重適用されない', captured.maxHp === 245 && captured.atk === 34, JSON.stringify(captured));
}

// 戦闘不能の保留個体は蘇生しない(最大HPだけ増える)
{
  const { api, pending } = makeWorld();
  const stats = api.calcRecruitStats(100, false);
  const captured = { name: '種60', hp: 0, maxHp: stats.maxHp, atk: stats.atk };
  pending.push({ fighter: captured });
  api.markCaught('種60');
  api.checkDexMilestones();
  check('戦闘不能の保留個体は蘇生せず最大HPだけ増える', captured.hp === 0 && captured.maxHp === 245, JSON.stringify(captured));
}

// 合体の順序: 配置(party.push / box.push)の後に checkDexMilestones が走る
{
  const fusionSrc = read('js/island-fusion.ts');
  const placeIdx = fusionSrc.indexOf('party.push(fused)');
  const checkIdx = fusionSrc.indexOf('if (isFirstFusionCatch && typeof checkDexMilestones');
  check('合体は配置後にマイルストーン判定が走る', placeIdx >= 0 && checkIdx > placeIdx, `place=${placeIdx} check=${checkIdx}`);
}

// 窓口の存在
{
  const bcSrc = read('js/battle-commands.ts');
  check('getPendingRecruitFighters が window へ公開されている', bcSrc.includes('window.getPendingRecruitFighters = getPendingRecruitFighters'));
}

console.log(`\n結果: ${failed === 0 ? '全件合格' : failed + '件 不合格'}`);
process.exit(failed === 0 ? 0 : 1);
