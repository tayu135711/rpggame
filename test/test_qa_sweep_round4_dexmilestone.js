/**
 * test/test_qa_sweep_round4_dexmilestone.js — 全体バグ検査・自律修正 第4周 R4-1
 * 実行方法: node test/test_qa_sweep_round4_dexmilestone.js
 *
 * 修正した不具合(第3周 R3-2 が発見、config.ts は他領域と衝突するため保留していたもの):
 *  図鑑マイルストーンの達成時、戦闘不能の仲間が蘇生する(js/config.ts:2330)。
 *  checkDexMilestones で HP ボーナス付与時に `f.hp += m.hpBonus` を無条件で行うため、
 *  HP 0 の仲間が +50(または +80)されて黙って復活していた。
 *  修正: `f.hp > 0` のときだけ現在HPに加算する。最大HPは全員に付けるのが正しい
 *  (最大HPは上がるが、現在HPは戦闘不能のまま 0 に留める)。
 *  D-Q2(回復が戦闘不能の仲間を蘇生していた)と同じ系統のバグで、他の回復は
 *  すべて生存者のみが正しい。
 * 変えていないもの: 再配布の仕組み(dexClaimedMilestones の .has(m.count) ゲート)、
 * ボーナスの総量(dexHpBonus の計算)、ボーナスの量(+50/+80)、atk ボーナスの付け方。
 *
 * テスト方法: js/config.ts から DEX_MILESTONES〜checkDexMilestones の塊だけを
 * 抜き出して TS 除去し、new Function で動かす。window はスタブ(getAllFighters /
 * box / showToast / saveGame など)。実機での確認は別途(図鑑30種・60種の達成時)。2026/12/09の並び替えでHP+50は30種へ移動。
 */
const fs = require('fs');
const path = require('path');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const configSrc = read('js/config.ts');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// --- config.ts から対象の塊を抜き出す ---
const start = configSrc.indexOf('const DEX_MILESTONES');
const end = configSrc.indexOf('window.checkDexMilestones = checkDexMilestones;');
if (start < 0 || end < 0) throw new Error('checkDexMilestones 周辺が config.ts に見つからない');
const slice = configSrc.slice(start, end + 'window.checkDexMilestones = checkDexMilestones;'.length);
// caughtMonsters はこの塊の外(2272行目)で宣言されているため、テスト用に同名で用意する。
// 2026/12/10 追随: マイルストーン判定が捕獲可能種基準になったため、テスト用の
// ダミー種名(モンスター1..70)に対応する ENEMY_TYPES も用意する(全て捕獲可能)。
const snippet = 'let caughtMonsters = new Set();\nconst ENEMY_TYPES = Array.from({ length: 70 }, (_, i) => ({ name: \'モンスター\' + (i + 1) }));\n' + slice;
const js = transformSync(path.join(root, 'js/config.ts'), snippet).code;

/**
 * 1シナリオ分のハーネスを作る。パーティとボックスの仲間を渡す。
 * @param {Array} party - getAllFighters() が返す仲間(パーティ)
 * @param {Array} box - window.box の仲間
 */
function makeHarness(party, box) {
  const windowStub = {
    getAllFighters: () => party,
    box,
    showToast: (msg) => { windowStub.toasts.push(msg); },
    updatePartyPanel: () => { windowStub.panelCalls++; },
    updateAllyHpList: () => { windowStub.hpListCalls++; },
    saveGame: () => { windowStub.saveCalls++; },
    toasts: [], panelCalls: 0, hpListCalls: 0, saveCalls: 0,
  };
  const api = new Function('window', `${js}\nreturn {
    checkDexMilestones,
    addCaught: (n) => caughtMonsters.add(n),
    caughtCount: () => caughtMonsters.size,
    getDexHpBonus: () => dexHpBonus,
    getDexAtkBonus: () => dexAtkBonus,
    getClaimed: () => [...dexClaimedMilestones].sort((a, b) => a - b),
  };`)(windowStub);
  return { api, windowStub };
}
function fighter(name, hp, maxHp, atk) { return { name, hp, maxHp, atk }; }
function catchN(api, n) { for (let i = 1; i <= n; i++) api.addCaught('モンスター' + i); }

// =========================================================
// A. 静的ピン(修正そのものの回帰防止)
// =========================================================
console.log('\n--- A. 静的ピン ---');
check('HP加算に f.hp > 0 のガードがある',
  /if \(f\.hp > 0\) f\.hp \+= m\.hpBonus!/.test(configSrc));
check('無条件の旧い形 `f.maxHp += m.hpBonus!; f.hp += m.hpBonus!;` が残っていない',
  !/f\.maxHp \+= m\.hpBonus!; f\.hp \+= m\.hpBonus!;/.test(configSrc));
check('最大HPの加算はガード無しで全員に付く(行はそのまま)',
  /f\.maxHp \+= m\.hpBonus!;/.test(configSrc));
check('再配布のゲート `.has(m.count)` はそのまま',
  /dexClaimedMilestones\.has\(m\.count\)/.test(configSrc));
check('ボーナス総量 dexHpBonus += m.hpBonus はそのまま',
  /dexHpBonus \+= m\.hpBonus;/.test(configSrc));

// =========================================================
// B. 30種マイルストーン(+50): 戦闘不能は蘇生しない
// =========================================================
console.log('\n--- B. 30種マイルストーン(+50) ---');
{
  const alive = fighter('生きている仲間', 30, 100, 20);
  const fainted = fighter('戦闘不能の仲間', 0, 80, 15);
  const boxFainted = fighter('ボックスの戦闘不能', 0, 60, 10);
  const boxAlive = fighter('ボックスの生存者', 50, 70, 12);
  const { api, windowStub } = makeHarness([alive, fainted], [boxFainted, boxAlive]);
  catchN(api, 30);
  api.checkDexMilestones();
  check('生存者の現在HPが +50 される(30 → 80)', alive.hp === 80, `hp=${alive.hp}`);
  check('生存者の最大HPが +50 される(100 → 150)', alive.maxHp === 150, `maxHp=${alive.maxHp}`);
  check('戦闘不能の仲間の現在HPは 0 のまま(蘇生しない)', fainted.hp === 0, `hp=${fainted.hp}`);
  check('戦闘不能の仲間の最大HPだけは +50 される(80 → 130)', fainted.maxHp === 130, `maxHp=${fainted.maxHp}`);
  check('ボックスの戦闘不能も蘇生しない(hp 0 のまま)', boxFainted.hp === 0, `hp=${boxFainted.hp}`);
  check('ボックスの戦闘不能の最大HPだけは +50 される(60 → 110)', boxFainted.maxHp === 110, `maxHp=${boxFainted.maxHp}`);
  check('ボックスの生存者の現在HPが +50 される(50 → 100)', boxAlive.hp === 100, `hp=${boxAlive.hp}`);
  check('ボックスの生存者の最大HPが +50 される(70 → 120)', boxAlive.maxHp === 120, `maxHp=${boxAlive.maxHp}`);
  check('ボーナス総量 dexHpBonus が 50', api.getDexHpBonus() === 50, `dexHpBonus=${api.getDexHpBonus()}`);
  check('10・20・30種マイルストーンが claimed になる', JSON.stringify(api.getClaimed()) === '[10,20,30]');
  check('達成トーストが3回出て最後が30種', windowStub.toasts.length === 3 && /30種/.test(windowStub.toasts[2]), windowStub.toasts.join(' / '));
  check('セーブが呼ばれる(達成時の保存はそのまま)', windowStub.saveCalls === 3, `saveCalls=${windowStub.saveCalls}`);
}

// =========================================================
// C. 60種まで一気に達成(+50/+80、atk+18): 総量は変わらない
// =========================================================
console.log('\n--- C. 60種まで一気に達成 ---');
{
  const alive = fighter('生きている仲間', 100, 100, 20);
  const fainted = fighter('戦闘不能の仲間', 0, 80, 15);
  const { api } = makeHarness([alive, fainted], []);
  catchN(api, 60);
  api.checkDexMilestones();
  check('生存者の現在HPが +130 される(100 → 230)', alive.hp === 230, `hp=${alive.hp}`);
  check('生存者の最大HPが +130 される(100 → 230)', alive.maxHp === 230, `maxHp=${alive.maxHp}`);
  check('戦闘不能の現在HPは 0 のまま(蘇生しない)', fainted.hp === 0, `hp=${fainted.hp}`);
  check('戦闘不能の最大HPだけは +130 される(80 → 210)', fainted.maxHp === 210, `maxHp=${fainted.maxHp}`);
  check('ボーナス総量 dexHpBonus が 130(50+80、変わらない)', api.getDexHpBonus() === 130, `dexHpBonus=${api.getDexHpBonus()}`);
  check('ボーナス総量 dexAtkBonus が 18(8+10、変わらない)', api.getDexAtkBonus() === 18, `dexAtkBonus=${api.getDexAtkBonus()}`);
  check('全6マイルストーンが claimed になる', JSON.stringify(api.getClaimed()) === '[10,20,30,40,50,60]');
  check('戦闘不能の仲間の atk は +18 される(atk は HP と関係なく全員に付く)', fainted.atk === 33, `atk=${fainted.atk}`);
}

// =========================================================
// D. 再配布されない(2回目の呼び出しで何も変わらない)
// =========================================================
console.log('\n--- D. 再配布されない ---');
{
  const alive = fighter('生きている仲間', 30, 100, 20);
  const fainted = fighter('戦闘不能の仲間', 0, 80, 15);
  const { api, windowStub } = makeHarness([alive, fainted], []);
  catchN(api, 30);
  api.checkDexMilestones();
  const afterFirst = { hp: alive.hp, maxHp: alive.maxHp, fHp: fainted.hp, fMaxHp: fainted.maxHp, bonus: api.getDexHpBonus(), toasts: windowStub.toasts.length, saves: windowStub.saveCalls };
  api.checkDexMilestones();
  check('2回目で生存者の HP が変わらない', alive.hp === afterFirst.hp, `hp=${alive.hp}`);
  check('2回目で生存者の最大HPが変わらない', alive.maxHp === afterFirst.maxHp, `maxHp=${alive.maxHp}`);
  check('2回目で戦闘不能の HP が変わらない(0 のまま)', fainted.hp === 0 && fainted.hp === afterFirst.fHp, `hp=${fainted.hp}`);
  check('2回目で戦闘不能の最大HPが変わらない', fainted.maxHp === afterFirst.fMaxHp, `maxHp=${fainted.maxHp}`);
  check('2回目で dexHpBonus が変わらない', api.getDexHpBonus() === afterFirst.bonus, `dexHpBonus=${api.getDexHpBonus()}`);
  check('2回目でトースト・セーブが増えない', windowStub.toasts.length === afterFirst.toasts && windowStub.saveCalls === afterFirst.saves,
    `toasts=${windowStub.toasts.length} saves=${windowStub.saveCalls}`);
  // さらに捕獲を進めて 50種に到達したときは、そのぶんだけ新たに付与される
  catchN(api, 50);
  api.checkDexMilestones();
  check('50種到達で生存者の HP は変わらない(50種は atk ボーナスのみ、hpBonus 無し)', alive.hp === 80, `hp=${alive.hp}`);
  check('50種到達で生存者の atk が +8 される(20 → 28)', alive.atk === 28, `atk=${alive.atk}`);
  check('50種到達でも戦闘不能は 0 のまま', fainted.hp === 0, `hp=${fainted.hp}`);
  check('50種到達で dexHpBonus は 50 のまま(50種は atk ボーナスのみ)', api.getDexHpBonus() === 50, `dexHpBonus=${api.getDexHpBonus()}`);
  check('50種到達で dexAtkBonus が 8 になる', api.getDexAtkBonus() === 8, `dexAtkBonus=${api.getDexAtkBonus()}`);
}

// =========================================================
// E. 境界条件
// =========================================================
console.log('\n--- E. 境界条件 ---');
{
  // 9種では何も起きない
  const a = fighter('仲間', 30, 100, 20);
  const h1 = makeHarness([a], []);
  catchN(h1.api, 9);
  h1.api.checkDexMilestones();
  check('9種ではボーナスが付かない', a.hp === 30 && a.maxHp === 100 && h1.api.getDexHpBonus() === 0 && h1.windowStub.toasts.length === 0,
    `hp=${a.hp} maxHp=${a.maxHp} bonus=${h1.api.getDexHpBonus()}`);
}
{
  // HP が負の仲間(通常は 0 で止まるはずだが、万一負でも加算しない)
  const neg = fighter('HPが負の仲間', -5, 80, 15);
  const h2 = makeHarness([neg], []);
  catchN(h2.api, 30);
  h2.api.checkDexMilestones();
  check('HP が負の仲間も加算されない(-5 のまま)', neg.hp === -5, `hp=${neg.hp}`);
  check('HP が負の仲間の最大HPだけは +50 される', neg.maxHp === 130, `maxHp=${neg.maxHp}`);
}
{
  // 満タンの生存者は満タンのまま(+50 で HP も最大HPも +50)
  const full = fighter('満タンの仲間', 100, 100, 20);
  const h3 = makeHarness([full], []);
  catchN(h3.api, 30);
  h3.api.checkDexMilestones();
  check('満タンの生存者は 150/150 になる', full.hp === 150 && full.maxHp === 150, `hp=${full.hp} maxHp=${full.maxHp}`);
}
{
  // パーティ・ボックスが空でも落ちない
  const h4 = makeHarness([], []);
  catchN(h4.api, 30);
  let threw = false;
  try { h4.api.checkDexMilestones(); } catch (e) { threw = true; }
  check('仲間が0体でも落ちず、ボーナス総量だけ進む', !threw && h4.api.getDexHpBonus() === 50, `bonus=${h4.api.getDexHpBonus()}`);
}
{
  // getAllFighters / box が無い環境でも落ちない(ガードはそのまま)
  const windowStub = { showToast: () => {}, saveGame: () => {} };
  const api = new Function('window', `${js}\nreturn { checkDexMilestones, addCaught: (n) => caughtMonsters.add(n), getDexHpBonus: () => dexHpBonus };`)(windowStub);
  for (let i = 1; i <= 30; i++) api.addCaught('モンスター' + i);
  let threw = false;
  try { api.checkDexMilestones(); } catch (e) { threw = true; }
  check('getAllFighters・box が無くても落ちない', !threw && api.getDexHpBonus() === 50, `bonus=${api.getDexHpBonus()}`);
}

console.log('\n=====================================');
console.log(`Total: ${passed + failed}, Passed: ${passed}, Failed: ${failed}`);
if (failed > 0) process.exit(1);
