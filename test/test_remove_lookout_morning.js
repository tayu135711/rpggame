/*
  みはらし台と朝の拾い物の撤去 (2026/12/11 ユーザーの決定) の回帰テスト
  - 家具のみはらし台は定義から消え、店・宝箱抽選・図鑑の家具一覧に出ない
  - 固定のみはらし台と島を見わたす案内は撤去され、感謝の広場と店の光の柱は残る
  - 朝の拾い物(朝露ハーブ)は撤去され、夜の拾い物は残る
  - 旧セーブのみはらし台は v5→v6 移行で取り除かれ、1個120コインで返金される
    (移行の実働は test_save_version_guard の v5 ケースでも固定する)
  実行方法: node test/test_remove_lookout_morning.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const decoration = read('js/island-decoration.ts');
const discovery = read('js/island-discovery.ts');
const scene = read('js/island-scene.ts');
const shop = read('js/island-shop.ts');
const dex = read('js/island-dex.ts');
const save = read('js/save.ts');
const config = read('js/config.ts');
const indexHtml = read('index.html');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

/* ---- 家具の定義 ---- */
const defsSrc = decoration.slice(decoration.indexOf('const DECORATION_ITEM_DEFS'), decoration.indexOf('const DECORATION_THEME_ORDER'));
check('家具の定義にみはらし台が無い', !defsSrc.includes("key: 'lookout'") && !defsSrc.includes('みはらし台'));
check('家具は39種類(みはらし台の撤去後34種＋隠し家具5種)', (defsSrc.match(/key: '/g) || []).length === 39,
  `count=${(defsSrc.match(/key: '/g) || []).length}`);
check('所持数の初期値にもみはらし台が無い', !/lookout: 0/.test(decoration));
check('歩行障害物の半径表にもみはらし台が無い', !/lookout: 1\.2/.test(decoration));

/* ---- 店・宝箱・図鑑への波及 ---- */
check('宝箱の家具抽選は定義から作られる(みはらし台は出ない)',
  decoration.includes('const chestDefs = DECORATION_ITEM_DEFS.filter(d => d.source !== \'dex\');')
  && decoration.includes('function rollChestFurnitureKey()'));
check('どうぐやの家具は定義から並べられる(みはらし台は並ばない)',
  shop.includes('DECORATION_ITEM_DEFS') && !shop.includes("'lookout'"));
check('図鑑の家具一覧は定義から作られる',
  dex.includes('getDecorationInventorySummary') && decoration.includes('function getDecorationInventorySummary')
  && !dex.includes("'lookout'"));
check('家具コンプリート判定は定義から数える(撤去分で到達不能にならない)',
  decoration.includes('const collectibleDefs = DECORATION_ITEM_DEFS.filter(def => def.source !== \'dex\');'));
check('あそびかた等にみはらし台の表示が無い', !indexHtml.includes('みはらし台') && !indexHtml.includes('見晴らし台'));

/* ---- 固定のみはらし台と案内 ---- */
check('フェーズCのランドマークは撤去済み(感謝の広場も2026/12/14に撤去)',
  scene.includes('function buildPhaseCLandmarksIfNeeded') && !scene.includes('buildGratitudePlaza()')
  && !scene.includes('buildLookoutPlatform()'));
check('島を見わたす案内は撤去され、店を知らせる光の柱は残る',
  !discovery.includes('function openLookoutSurvey') && !discovery.includes('島を見わたす')
  && discovery.includes('function spawnIslandShopBeam'));
check('自由配置の避け場所からも見晴らし台が外れている',
  !decoration.includes('Math.sin(270 * Math.PI / 180) * 12.8'));

/* ---- 朝の拾い物 ---- */
check('朝露ハーブの定義が無い', !discovery.includes("id: 'morningHerb'") && !discovery.includes("time: 'morning'"));
check('夜の拾い物は残る', discovery.includes("id: 'eveningMoonfish'") && discovery.includes("time: 'evening'"));
check('時間帯判定は昼/夜だけ', discovery.includes("function islandDiscoveryTimeSlot(): 'day' | 'evening'")
  && !discovery.includes("return 'morning'"));
check('朝の拾い物への案内文が無い', !discovery.includes('朝（5〜10時）') && !indexHtml.includes('朝露ハーブ'));

/* ---- セーブの移行と読み込み ---- */
check('SAVE_VERSION は 7', /const SAVE_VERSION = 7;/.test(config));
check('v5→v6 移行でみはらし台を取り除き返金する',
  save.includes('const LOOKOUT_REFUND_COINS = 120;')
  && save.includes('delete (data.decorationInventory as any).lookout;')
  && save.includes("data.freeDecorations.filter((rec: any) => rec && rec.itemKey !== 'lookout')")
  && save.includes('data.coins = (data.coins || 0) + lookoutCount * LOOKOUT_REFUND_COINS;'));
check('移行で朝露ハーブの取得フラグも取り除く',
  save.includes('delete (data.storyFlags as any).foundIslandDiscovery_morningHerb;'));
check('読み込み側でも撤去済みの家具を拾わない(二重の守り)',
  save.includes("if (k === 'lookout') continue;")
  && save.includes("typeof v === 'string' && v !== 'lookout'")
  && save.includes("rec.itemKey !== 'lookout'"));
check('返金があったらプレイヤーへ伝える',
  save.includes('みはらし台は かたづけたよ。') && save.includes('lookoutRemovalRefundCoins'));
check('家具の効果は置いてある種類から毎回計算される(撤去で自動で外れる)',
  decoration.includes('function computeDecorationBonuses') && decoration.includes('function getPlacedDecorationKinds')
  && decoration.includes('if (getDecorationItemDef(k)) kinds.add(k);'));

console.log(`test_remove_lookout_morning: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
