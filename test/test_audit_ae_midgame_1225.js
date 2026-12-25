// test_audit_ae_midgame_1225.js — 周AE: ステージ4〜9中盤の進行・ボス門前・解放発表 (2026/12/25)
// 表示・案内だけの修正を固定する。数値・判定・報酬・解放条件・セーブ形式は不変。
// 実行方法: node test/test_audit_ae_midgame_1225.js
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const cfg = read('js/config.ts');
const sail = read('js/sailing.ts');
const idx = read('index.html');
const main = read('js/main.ts');
const story = read('js/story.ts');
const types = read('js/models-enemy-types.ts');

// A: ステージ8の名前は STAGES「パン屋さんのしま」が正。港・階段・図鑑設定もそろえる
ok(cfg.includes("name:'パン屋さんのしま'"), 'A STAGES名はパン屋さんのしま');
ok(sail.includes("{ stageNo: 8,  name: 'パン屋さんのしま',"), 'A 港名がSTAGES名と一致(看板・上陸/解放発表)');
ok(read('js/maze-stage8.ts').includes("'パン屋さんのしま 2かいへの かいだんだ'"), 'A 階段説明が一致');
ok(read('js/monster-lore.ts').includes("'パン屋さんのしまで、"), 'A 図鑑設定が一致');
// 港名とSTAGES名の全ステージ一致(4〜9含む全港)
{
  const stageNames = {};
  for (const m of cfg.matchAll(/\{ no:(\d+),\s+name:'([^']+)'/g)) stageNames[Number(m[1])] = m[2];
  let allMatch = true;
  for (const m of sail.matchAll(/\{ stageNo: (\d+),\s+name: '([^']+)'/g)) {
    if (stageNames[Number(m[1])] !== m[2]) { allMatch = false; console.log(`    mismatch stage${m[1]}: port=${m[2]} stages=${stageNames[Number(m[1])]}`); }
  }
  ok(allMatch, 'A 全港名がSTAGES名と一致');
}

// B: ステージ5ボス門も他の中盤ボスと同じく門前でボス名を出す
ok(read('js/maze-stage5.ts').includes("label: 'ぷかぷかいかが 待ちうけている……！ すすみますか？'"), 'B S5門前にボス名');
for (const [file, name] of [['js/maze-stage4.ts', 'ケガ二マン'], ['js/maze-stage6.ts', 'クラーケン大王'],
  ['js/maze-stage7.ts', 'ブリトーファイター'], ['js/maze-stage8.ts', 'まるパンファイター'], ['js/maze-stage9.ts', 'カニロード']]) {
  ok(read(file).includes(`${name}が 待ちうけている`), `B ${name}の門前表示が残る`);
}

// C: ファイター必殺セリフは必殺表示名(moveName)を叫ぶ。とくぎ名と取り違えない
ok(types.includes("moveName: 'サルサパンチ'") && cfg.includes("ultimate: ['サルサパンチ！！"), 'C ブリトー必殺セリフ=サルサパンチ');
ok(types.includes("moveName: 'まるパンパンチ'") && cfg.includes("ultimate: ['まるパンパンチ！！ まとめて 眠れ！！']"), 'C まるパン必殺セリフ=まるパンパンチ+ねむけ(ultimateEffect sleep)');
ok(types.includes("ultimateEffect: 'sleep'"), 'C まるパン必殺効果はねむけのまま');
ok(cfg.includes("skill: ['まるパン大爆発で こんらんしな！']"), 'C まるパンとくぎセリフ=こんらん(confuseChance)');
ok(cfg.includes("confuseChance: 0.18"), 'C まるパンとくぎ効果はこんらんのまま');
// 横展開: わたあめも同じ取り違えだった
ok(types.includes("moveName: 'わたあめまとい'") && cfg.includes("ultimate: ['わたあめまとい！！"), 'C わたあめ必殺セリフ=わたあめまとい(横展開)');
// 拳のみ(武器召喚はボス必殺だけ・ファイターは拳)
ok(read('js/battle-effects.ts').includes("weaponKey === 'salsafist' || weaponKey === 'panfist' || weaponKey === 'burgerfist'"), 'C ファイター必殺は拳メッシュのまま');

// D: あそびかた表示と実判定の一致
ok(idx.includes('その港へ直接移動できます（停泊できる港はクリアした島の港です。見つけただけ・未クリアの島へは船で行きます）'), // 2026/12/25 周AL: main側のあそびかた文面更新(意味は同じ)に追随
  'D 直接移動はクリア済みのみ(sailFastTravelEligible=isStageCleared)');
ok(sail.includes('n => typeof isStageCleared === \'function\' && isStageCleared(n)'), 'D 実判定はクリア済みのみのまま');
ok(idx.includes('銀は回復薬・多めのコイン・装備、金は家具・装備・コインなどの景品'),
  'D 宝箱説明が抽選カテゴリ(銀装備・金コイン含む)と一致');
ok(idx.includes('1つの宝箱から出るのは1品だけです'), 'D 一宝箱一景品の説明が残る');
ok(cfg.includes('const SILVER_CHEST_LOOT_WEIGHTS = { item: 45, coin: 35, equip: 20 };'), 'D 銀の重み不変');
ok(cfg.includes('const GOLDEN_CHEST_LOOT_WEIGHTS = { furniture: 55, equip: 25, special: 15, coin: 5 };'), 'D 金の重み不変');

// E: 門前警告のパーティ不足(実関数)。S4〜11で戦える仲間0人のときだけ1行
function runGate({ stageNo = 6, party = [], consumables = { potion: 3, revive: 1 } } = {}) {
  const dialogs = [];
  const gate = { kind: 'boss', label: 'ボスの間へ すすみますか？', desc: 'この先に入ると、たおすまで もどれません', nextAction: () => {} };
  const fn = loadActualFunction('js/main.ts', 'showGateConfirm', {
    bossGate: gate,
    currentStageNo: stageNo,
    TRAINER: { name: '主人公', level: 30, hp: 100 },
    party,
    storyFlags: {},
    takeoRecruited: false,
    isStageCleared: () => false,
    getStageLevelInfo: () => ({ recommended: 30 }),
    openConfirmDialog: (opts) => { dialogs.push(opts); return true; },
    window: {
      consumables,
      isFoodPoisonActive: () => false,
      getFreshnessStatus: () => 'FRESH',
      isBossSpeciesForCapture: () => false,
      getFighterSkillInfo: (f) => f.skillProfile || null,
      getFighterSecondSkillInfo: () => null,
      isStage12TakeoGuestAllowed: () => false,
    },
  }).invoke;
  fn();
  return dialogs;
}
const PARTY_LINE = '👥 パーティに仲間が いない';
for (const stageNo of [4, 5, 6, 7, 8, 9, 11]) {
  const d = runGate({ stageNo }).find((x) => x.id === 'boss-gate-prep-warning');
  ok(!!d && d.message.includes(PARTY_LINE) && d.initialFocus === 'no', `E S${stageNo} 仲間0人で門前警告(初期選択は引き返す)`);
}
{
  const dialogs = runGate({ stageNo: 6, party: [{ name: '仲間', level: 30, hp: 50 }] });
  ok(!dialogs.some((x) => x.message.includes(PARTY_LINE)), 'E 仲間がいれば出ない');
  const fainted = runGate({ stageNo: 8, party: [{ name: '仲間', level: 30, hp: 0 }] })
    .find((x) => x.id === 'boss-gate-prep-warning');
  ok(!!fainted && fainted.message.includes(PARTY_LINE), 'E 全員ひんしでも不足として伝える');
  for (const stageNo of [1, 3]) {
    ok(!runGate({ stageNo }).some((x) => x.message.includes(PARTY_LINE)), `E S${stageNo} 序盤では出さない`);
  }
  // 12以降は編成門番(ボス級/回復役)が伝えるため重ねない
  ok(!runGate({ stageNo: 12 }).some((x) => x.message.includes(PARTY_LINE)), 'E S12では編成門番に任せ重ねない');
  // 食中毒警告が先・準備不足はそのあと(順序不変)
  ok(main.indexOf('boss-gate-food-poison-warning') < main.indexOf('boss-gate-prep-warning'), 'E 食中毒警告→準備不足の順序不変');
}

// F: 中盤の不変条件(解放順・再戦2行・捕獲案内・クラーケン全体・終了後)
ok(cfg.includes('const STAGE_BOSS_TYPE_IDX: Record<number, number> = { 1: 1, 2: 90, 3: 13, 4: 15, 5: 91, 6: 92, 7: 93, 8: 94, 9: 39,'),
  'F S4〜9ボス対応不変(ケガ二マン/ぷかぷかいか/クラーケン/ブリトー/まるパン/カニロード)');
for (const no of [4, 5, 6, 7, 8, 9]) {
  const block = story.split(`\n  ${no}: [`)[1];
  ok(!!block && block.split('],')[0].split('\n').filter((l) => l.includes('text:')).length === 2, `F S${no} 再戦セリフは短い2行`);
}
ok(cfg.includes("const ALL_ATTACKS_AOE_DESC = 'とくせい「全攻撃全体」：こうげき・とくぎ・必殺のすべてが全体こうげき（部屋コード対戦では単体）'"),
  'F クラーケン全攻撃全体・部屋コード単体の表示不変');
ok(read('js/battle-ui.ts').includes('ボスは まだ 弁当につめられない！ 1回 たおして、もういちど たたかうと つかまえられるよ！'),
  'F 捕獲案内(初回不可・再戦可)が残る');
ok(read('js/battle-commands.ts').includes('releaseBossFallThen'), 'F 撃破会話→倒れる→黒い靄の経路が残る');
ok(sail.includes('sailPendingStageReveals') && sail.includes('が解放されました！'), 'F 初回クリア時の次島発表経路が残る');
ok(sail.includes('if (!visited.has(port.stageNo) && !stageUnlocked(port.stageNo)) return;'), 'F 未解放・未発見港は海図に出さない');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
