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

function makeHarness() {
  const storyFlags = {};
  const windowStub = {
    getAllFighters: () => [],
    box: [],
    showToast: (msg) => { windowStub.toasts.push(msg); },
    updatePartyPanel: () => {},
    updateAllyHpList: () => {},
    saveGame: () => { windowStub.saveCalls++; },
    grantDexCompleteFurniture: () => { windowStub.furnitureGrants++; },
    toasts: [], saveCalls: 0, furnitureGrants: 0,
  };
  const api = new Function('window', 'ENEMY_TYPES', 'storyFlags', `${js}\nreturn {
    checkDexMilestones, isDexComplete, getDexCapturableTotal, getDexCaughtCapturableCount,
    addCaught: (n) => caughtMonsters.add(n),
    getCompletedAt: () => dexCompletedAt,
    getClaimed: () => [...dexClaimedMilestones].sort((a, b) => a - b),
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
check('save.ts: dexCompletedAt を形式チェック付きで読み込む', /\/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\/\.test\(data\.dexCompletedAt\)/.test(saveSrc));
check('save.ts: はじめからで達成状態をリセットする', /dexCompletedAt = null;/.test(saveSrc));
check('save.ts: ロード後に図鑑判定を走らせて旧セーブに追いつく', /ロード後に図鑑マイルストーン・コンプリート判定/.test(saveSrc));
check('island-dex: 弁当につめた分母は捕獲可能種+味方', /const caughtTotal = capturableTotal \+ extraAllyCount;/.test(dexSrc));
check('island-dex: コンプリートで金枠と称号バナーを出す', /dex-complete-frame/.test(dexSrc) && /図鑑マスター/.test(dexSrc));
check('island-dex: 次のごほうび案内を出す', /つぎのごほうび/.test(dexSrc));
check('island-dex: お祝いシーンの待機判定がある', /function checkDexCompleteCelebration/.test(dexSrc));
check('island-decoration: 黄金の図鑑台は source=dex', /key: 'dexstand'.*source: 'dex'/.test(decoSrc));
check('island-decoration: 宝箱抽選から図鑑台を外す', /const chestDefs = DECORATION_ITEM_DEFS\.filter\(d => d\.source !== 'dex'\);/.test(decoSrc));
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

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
