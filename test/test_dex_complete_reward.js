/**
 * test/test_dex_complete_reward.js — 全図鑑達成報酬 (2026/12/08 追加)
 * 実行方法: node test/test_dex_complete_reward.js
 *
 * 仕様:
 *  - つかまえられる種(uncatchable を除く)を全部集めたら1回だけ記念報酬を渡す。
 *    報酬は強さではなく、黄金の図鑑台(家具)・お祝いシーン・図鑑の金枠と称号。
 *  - つかまえられない種(菌王3形態・精霊の幻など)や図鑑外の仲間(ムキムキマン)は
 *    コンプリート判定の数に入れない。
 *  - 図鑑画面の「弁当につめた」分母は、つかまえられる種+味方2人(集め切ると満タンに見える)。
 *  - 黄金の図鑑台は店・宝箱からは出ず、家具コンプリート判定にも入れない。
 *
 * テスト方法: js/config.ts の図鑑報酬の塊を抜き出して new Function で動かす
 * (test_qa_sweep_round4_dexmilestone.js と同じ方式)。ENEMY_TYPES は
 * 捕獲可能61種+捕獲不可5種のスタブで置き換える。
 */
const fs = require('fs');
const path = require('path');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const configSrc = read('js/config.ts');
const saveSrc = read('js/save.ts');
const dexSrc = read('js/island-dex.ts');
const decoSrc = read('js/island-decoration.ts');
const shopSrc = read('js/island-shop.ts');
const storySrc = read('js/story.ts');
const scenerySrc = read('js/models-scenery.ts');
const mazeSrc = read('js/maze-stage14-16.ts');
const htmlSrc = read('index.html');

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
const snippet = 'let caughtMonsters = new Set();\n' + slice;
const js = transformSync(path.join(root, 'js/config.ts'), snippet).code;

// 捕獲可能61種 + 捕獲不可5種のスタブ
const enemyTypesStub = [];
for (let i = 1; i <= 61; i++) enemyTypesStub.push({ name: 'つかまえられる' + i });
for (let i = 1; i <= 5; i++) enemyTypesStub.push({ name: 'つかまえられない' + i, uncatchable: true });

function makeHarness(fighters = [], box = []) {
  const storyFlags = {};
  const windowStub = {
    getAllFighters: () => fighters,
    box,
    showToast: (msg) => { windowStub.toasts.push(msg); },
    updatePartyPanel: () => {},
    updateAllyHpList: () => {},
    saveGame: () => { windowStub.saveCalls++; },
    grantDexCompleteFurniture: () => { windowStub.furnitureGrants++; },
    toasts: [], saveCalls: 0, furnitureGrants: 0,
  };
  const api = new Function('window', 'ENEMY_TYPES', 'storyFlags', `${js}\nreturn {
    checkDexMilestones, isDexComplete, getDexCapturableTotal, getDexCaughtCapturableCount, reconcileDexBonuses,
    addCaught: (n) => caughtMonsters.add(n),
    getCompletedAt: () => dexCompletedAt,
    getClaimed: () => [...dexClaimedMilestones].sort((a, b) => a - b),
    getMilestones: () => DEX_MILESTONES.map(m => ({ count: m.count, hp: m.hpBonus || 0, atk: m.atkBonus || 0, speed: m.speedBonusMult || 1, exp: m.expBonusMult || 1, coin: m.coinBonusMult || 1 })),
    getTotals: () => ({ hp: dexHpBonus, atk: dexAtkBonus, speed: dexSpeedBonusMult, exp: dexExpBonusMult, coin: dexCoinBonusMult }),
    setOldSave: (claimed, totals) => {
      dexClaimedMilestones = new Set(claimed);
      dexHpBonus = totals.hp; dexAtkBonus = totals.atk;
      dexSpeedBonusMult = totals.speed; dexExpBonusMult = totals.exp; dexCoinBonusMult = totals.coin;
    },
  };`)(windowStub, enemyTypesStub, storyFlags);
  return { api, windowStub, storyFlags };
}
function catchCapturable(api, n) { for (let i = 1; i <= n; i++) api.addCaught('つかまえられる' + i); }

// =========================================================
// A. コンプリート判定と記念報酬の付与
// =========================================================
console.log('\n--- A. コンプリート判定 ---');
{
  const { api, windowStub, storyFlags } = makeHarness();
  check('つかまえられる種の総数は61', api.getDexCapturableTotal() === 61);
  catchCapturable(api, 60);
  api.checkDexMilestones();
  check('60種ではマイルストーンは全部達成する', JSON.stringify(api.getClaimed()) === JSON.stringify([10, 20, 30, 40, 50, 60]));
  check('60種ではまだコンプリートにならない', api.isDexComplete() === false && api.getCompletedAt() === null);
  check('60種では図鑑台は渡らない', windowStub.furnitureGrants === 0);

  api.addCaught('つかまえられる61');
  api.checkDexMilestones();
  check('61種でコンプリートになる', api.isDexComplete() === true);
  check('達成日が YYYY-MM-DD で記録される', /^\d{4}-\d{2}-\d{2}$/.test(api.getCompletedAt() || ''));
  check('黄金の図鑑台が1回渡る', windowStub.furnitureGrants === 1);
  check('お祝いシーンの保留フラグが立つ', storyFlags.dexCompleteCelebrationPending === true);
  check('コンプリートのトーストが出る', windowStub.toasts.some(t => t.includes('ずかんコンプリート')));

  api.checkDexMilestones();
  check('再判定しても図鑑台は二重に渡らない', windowStub.furnitureGrants === 1);
}
{
  const { api } = makeHarness();
  catchCapturable(api, 60);
  for (let i = 1; i <= 5; i++) api.addCaught('つかまえられない' + i);
  api.addCaught('ムキムキマン');
  api.checkDexMilestones();
  check('つかまえられない種と図鑑外の仲間は数に入らない', api.getDexCaughtCapturableCount() === 60 && api.isDexComplete() === false);
}

// =========================================================
// B. 静的ピン(セーブ・表示・入手先の分離)
// =========================================================
console.log('\n--- B. 静的ピン ---');
check('save.ts: dexCompletedAt を保存する', /dexCompletedAt:\s+\(typeof dexCompletedAt === 'string'\)/.test(saveSrc));
check('save.ts: dexCompletedAt を形式チェック付きで読み込む', saveSrc.includes('isValidSaveDateString(data.dexCompletedAt)') && saveSrc.includes(String.raw`/^(\d{4})-(\d{2})-(\d{2})$/`));
check('save.ts: はじめからで達成状態をリセットする', /dexCompletedAt = null;/.test(saveSrc));
check('save.ts: ロード後に図鑑判定を走らせて旧セーブに追いつく', /ロード後に図鑑マイルストーン・コンプリート判定/.test(saveSrc));
check('island-dex: 弁当につめた分母は捕獲可能種のみ(判定と一致)', /const caughtTotal = capturableTotal;/.test(dexSrc));
check('island-dex: 出現停止種は発見分母から外し発見済み旧セーブだけ含める',
  /ENEMY_TYPES\.length - retiredTypes\.length \+ retiredDiscoveredCount \+ extraAllyCount/.test(dexSrc)
  && /dexRetired && !discovered\.has\(type\.name\)/.test(dexSrc));
check('island-dex: コンプリートで金枠と称号バナーを出す', /dex-complete-frame/.test(dexSrc) && /図鑑マスター/.test(dexSrc));
check('island-dex: 次のごほうび案内を出す', /つぎのごほうび/.test(dexSrc));
check('island-dex: お祝いシーンの待機判定がある', /function checkDexCompleteCelebration/.test(dexSrc));
check('island-decoration: 黄金の図鑑台は source=dex', /key: 'dexstand'.*source: 'dex'/.test(decoSrc));
// 2026/12/09 変更(迷宮再設計 Phase 1・2): 隠し家具(source='hidden')も宝箱抽選から外す
check('island-decoration: 宝箱抽選から図鑑台を外す',
  /const chestDefs = DECORATION_ITEM_DEFS\.filter\(d => d\.source !== 'dex'\);/.test(decoSrc)
  && /const chestPoolDefs = chestDefs\.filter\(d => d\.source !== 'hidden'/.test(decoSrc));
check('island-decoration: 家具コンプリート判定から図鑑台を外す', /const collectibleDefs = DECORATION_ITEM_DEFS\.filter\(def => def\.source !== 'dex'\);/.test(decoSrc));
check('island-decoration: 図鑑台の付与は二重防止つき', /function grantDexCompleteFurniture/.test(decoSrc) && /hasDecorationKind\('dexstand'\)/.test(decoSrc));
check('island-decoration: 図鑑台の接近判定とジュークボックスがある', /function updateDexStandProximity/.test(decoSrc) && /function buildDexStandTrackList/.test(decoSrc));
check('island-shop: 店売りは source=shop だけに限定', /itemDef\.source !== 'shop'\) return;/.test(shopSrc));
check('models-scenery: 黄金の図鑑台モデルがある', /function buildDexStand\(\)/.test(scenerySrc));
check('maze: ストーリー加入でも図鑑判定が走る', /ストーリー加入でも図鑑の判定/.test(mazeSrc));
check('index.html: 図鑑台モーダルと図鑑バナーがある', /id="dexstand-modal"/.test(htmlSrc) && /id="dex-reward-banner"/.test(htmlSrc));

// =========================================================
// C. お祝いシーンの3トーン選択肢
// =========================================================
console.log('\n--- C. お祝いシーン ---');
{
  const sceneStart = storySrc.indexOf('dexCompleteCelebration:');
  const scene = sceneStart >= 0 ? storySrc.slice(sceneStart, sceneStart + 3000) : '';
  check('STORY.dexCompleteCelebration がある', sceneStart >= 0);
  const tones = [...scene.matchAll(/tone: '(serious|normal|funny)'/g)].map(m => m[1]);
  check('選択肢は真面目/普通/面白の順で3つ', JSON.stringify(tones.slice(0, 3)) === JSON.stringify(['serious', 'normal', 'funny']),
    'tones=' + JSON.stringify(tones));
  check('図鑑台と称号の受け渡しを会話で見せる', scene.includes('黄金の図鑑台') && scene.includes('図鑑マスター'));
}


// =========================================================
// D. マイルストーン並び替え(案A)と既存セーブの換算
// =========================================================
console.log('\n--- D. 並び替えと換算 ---');
{
  const { api } = makeHarness();
  const ms = api.getMilestones();
  check('並びは 10:速度 20:経験値 30:HP+50 40:コイン 50:攻撃+8 60:HP+80/攻撃+10',
    ms.length === 6
    && ms[0].count === 10 && ms[0].speed === 1.15
    && ms[1].count === 20 && ms[1].exp === 1.2
    && ms[2].count === 30 && ms[2].hp === 50
    && ms[3].count === 40 && ms[3].coin === 1.3
    && ms[4].count === 50 && ms[4].atk === 8
    && ms[5].count === 60 && ms[5].hp === 80 && ms[5].atk === 10,
    JSON.stringify(ms));
  check('総量は並び替え前と同じ(HP130/攻撃18/速度1.15/経験値1.2/コイン1.3)',
    ms.reduce((a, m) => a + m.hp, 0) === 130 && ms.reduce((a, m) => a + m.atk, 0) === 18);
}
{
  // 旧セーブ: 30種達成済み(旧並び: HP+50/速度/攻撃+8)。新並びでは HP+50/速度/経験値1.2
  const f = { name: '仲間', hp: 100, maxHp: 150, atk: 28 };
  const fainted = { name: '戦闘不能', hp: 0, maxHp: 130, atk: 23 };
  const { api, windowStub } = makeHarness([f], [fainted]);
  api.setOldSave([10, 20, 30], { hp: 50, atk: 8, speed: 1.15, exp: 1, coin: 1 });
  api.reconcileDexBonuses();
  const t = api.getTotals();
  check('換算: 攻撃ボーナスは新並びの総量0になる', t.atk === 0 && t.hp === 50 && t.exp === 1.2 && t.speed === 1.15, JSON.stringify(t));
  check('換算: 仲間の攻撃だけ -8 され HP は変わらない', f.atk === 20 && f.hp === 100 && f.maxHp === 150, JSON.stringify(f));
  check('換算: 戦闘不能は蘇生せず攻撃だけ下がる', fainted.hp === 0 && fainted.atk === 15 && fainted.maxHp === 130, JSON.stringify(fainted));
  check('換算: ボーナスが変わったら知らせるトーストが出る',
    windowStub.toasts.some(m => m.includes('順番が変わりました')), JSON.stringify(windowStub.toasts));
  api.reconcileDexBonuses();
  check('換算: 2回目は何も変わらない', f.atk === 20 && f.hp === 100 && api.getTotals().atk === 0);
  check('換算: 2回目はトーストも出ない',
    windowStub.toasts.filter(m => m.includes('順番が変わりました')).length === 1, JSON.stringify(windowStub.toasts));
}
{
  // 旧セーブ: 10種だけ達成(旧並び HP+50)。新並びの10種は速度のみ
  const f = { name: '仲間', hp: 150, maxHp: 150, atk: 20 };
  const { api } = makeHarness([f], []);
  api.setOldSave([10], { hp: 50, atk: 0, speed: 1, exp: 1, coin: 1 });
  api.reconcileDexBonuses();
  check('換算: HP+50 が外れて最大HP・現在HPとも 100 になる', f.maxHp === 100 && f.hp === 100, JSON.stringify(f));
  check('換算: 速度1.15 が総量に入る', api.getTotals().speed === 1.15 && api.getTotals().hp === 0);
}
{
  // 全達成済みセーブは総量が同じなので何も変わらない
  const f = { name: '仲間', hp: 200, maxHp: 230, atk: 38 };
  const { api } = makeHarness([f], []);
  api.setOldSave([10, 20, 30, 40, 50, 60], { hp: 130, atk: 18, speed: 1.15, exp: 1.2, coin: 1.3 });
  api.reconcileDexBonuses();
  check('換算: 全達成済みはステータス不変', f.hp === 200 && f.maxHp === 230 && f.atk === 38, JSON.stringify(f));
}
{
  // 換算で現在HPが0以下にならない(生きている仲間は最低1)
  const f = { name: '仲間', hp: 30, maxHp: 60, atk: 5 };
  const { api } = makeHarness([f], []);
  api.setOldSave([10], { hp: 50, atk: 0, speed: 1, exp: 1, coin: 1 });
  api.reconcileDexBonuses();
  check('換算: 最大HPは最低1・現在HPも最低1で止まる', f.maxHp === 10 && f.hp === 1, JSON.stringify(f));
}
check('save: ロード時に換算→新規判定の順で走る',
  saveSrc.indexOf('window.reconcileDexBonuses') >= 0
  && saveSrc.indexOf('window.reconcileDexBonuses') < saveSrc.indexOf('window.checkDexMilestones'));
check('save: ファイル復元後にお祝いシーン判定も走る',
  saveSrc.includes('window.checkDexCompleteCelebration'));

// =========================================================
// E. 新種追加後のコンプリート表示(達成済み基準)
// =========================================================
console.log('\n--- E. 新種追加後の表示 ---');
check('island-dex: 金枠とバナーは達成済み(dexCompletedAt)基準で維持する',
  /const achieved = \(typeof dexCompletedAt === 'string' && !!dexCompletedAt\);/.test(dexSrc)
  && /const complete = achieved \|\|/.test(dexSrc));
check('island-decoration: 図鑑台の案内は現在の総数を断定しない',
  !/つかまえられる \$\{total\}種を ぜんぶ集めた/.test(decoSrc));
{
  const bStart = dexSrc.indexOf("const bannerEl = document.getElementById('dex-reward-banner');");
  const bEnd = dexSrc.indexOf('if (dexFilterBarEl)');
  check('island-dex: バナー判定の塊が見つかる', bStart >= 0 && bEnd > bStart);
  const bannerJs = transformSync(path.join(root, 'js/island-dex.ts'), dexSrc.slice(bStart, bEnd)).code;
  function runBanner({ dexCompletedAt, caughtCapturable, capturableTotal, caughtSize, claimed }) {
    const bannerEl = { innerHTML: '' };
    const frameClasses = new Set();
    const dexBoxEl = { classList: { toggle: (c, on) => { if (on) frameClasses.add(c); else frameClasses.delete(c); } } };
    const documentStub = { getElementById: (id) => (id === 'dex-reward-banner' ? bannerEl : null) };
    const milestonesStub = [{ count: 10, label: 'テスト報酬' }];
    const caughtSet = new Set(Array.from({ length: caughtSize }, (_, i) => 's' + i));
    new Function('document', 'dexBoxEl', 'getDexCaughtCapturableCount', 'capturableTotal', 'caught', 'dexCompletedAt', 'DEX_MILESTONES', 'dexClaimedMilestones', bannerJs)(
      documentStub, dexBoxEl, () => caughtCapturable, capturableTotal, caughtSet, dexCompletedAt, milestonesStub, new Set(claimed));
    return { html: bannerEl.innerHTML, frame: frameClasses.has('dex-complete-frame') };
  }
  // 旧分母で達成済み・新種追加後 64/65: 称号と金枠は消えない
  const a = runBanner({ dexCompletedAt: '2026-12-09', caughtCapturable: 64, capturableTotal: 65, caughtSize: 64, claimed: [10] });
  check('達成済み+新種未捕獲でも金枠が出る', a.frame === true, a.html);
  check('達成済み+新種未捕獲でも称号バナーと達成日が出る', a.html.includes('図鑑マスター') && a.html.includes('達成日 2026-12-09'), a.html);
  check('達成済みでは「あと○種」の行が出ない', !a.html.includes('あと') && !a.html.includes('つぎのごほうび'), a.html);
  // 未達成・途中: 次のごほうび行
  const b = runBanner({ dexCompletedAt: null, caughtCapturable: 5, capturableTotal: 65, caughtSize: 5, claimed: [] });
  check('未達成では金枠が出ない', b.frame === false, b.html);
  check('未達成では次のごほうび行が出る', b.html.includes('つぎのごほうび') && b.html.includes('あと 5種'), b.html);
  // 未達成・マイルストーン全部達成済みでコンプリート直前
  const c = runBanner({ dexCompletedAt: null, caughtCapturable: 64, capturableTotal: 65, caughtSize: 64, claimed: [10] });
  check('未達成の直前では「あと1種でコンプリート」が出る', c.html.includes('あと 1種で ずかんコンプリート'), c.html);
  // 全種捕獲: バナーが出る(達成日の記録前でも)
  const d = runBanner({ dexCompletedAt: null, caughtCapturable: 65, capturableTotal: 65, caughtSize: 65, claimed: [10] });
  check('全種捕獲では金枠と称号バナーが出る', d.frame === true && d.html.includes('図鑑マスター'), d.html);
  // 再達成後も達成日は初回のまま
  const e = runBanner({ dexCompletedAt: '2026-12-09', caughtCapturable: 65, capturableTotal: 65, caughtSize: 65, claimed: [10] });
  check('再達成後も初回達成日でバナーが出る', e.frame === true && e.html.includes('達成日 2026-12-09'), e.html);
}

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
