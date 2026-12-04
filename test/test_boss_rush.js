/**
* test/test_boss_rush.js — 第17弾「ボスラッシュ（大）」(2026/12/03 追加)
*
* 実行方法: node test/test_boss_rush.js
*
* 確認すること:
* A. ラッシュの開始・合間の画面: 島メニューから入る。クリア済みボスと連続で戦う。
* 合間の画面で「つぎのボスへ／回復してつぎへ／やめる」を選ぶ。勝利の処理が
* ステージクリアの流れ(金の宝箱・次ステージ解放)に進まない(専用の分岐)。
* B. スコアと記録: 1戦のスコア＝1000＋残りHP%×500−ターン数×20(最低100)。
* ベスト連勝・ベストスコア・挑戦回数・合計勝利・称号・マイルストーンがセーブに残る。
* C. 報酬: マイルストーンは3連勝＝コイン500＋称号「ラッシュ見習い」、
* 5連勝＝トロフィー＋称号「ラッシュ挑戦者」、10連勝＝ダイヤ2＋称号「ラッシュの達人」、
* 15連勝＝ダイヤ5＋称号「ボスラッシュ王者」、EX9連勝＝ダイヤ5＋トロフィー＋称号「EXラッシュ王者」。
* D. ランダム／EX: ランダムは同じ顔ぶれをシャッフル。EXはEXボス9体だけ。
* EXラッシュはEXボスを1体たおすまで解放されない。
* E. 全滅・リタイア・スタミナ: 全滅は記録を残して終了(コイン-20%は既存の全滅処理)。
* リタイアも記録を残して終了。入場でスタミナを1使う。0なら入れない。
* F. ボスの生成: spawnBoss/spawnExBossと同じ倍率で、元のENEMY_TYPESは書き換えない。
* ラッシュのボスを倒す(つかまえる)と残りの敵も消える(分身と同じ扱い)。
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const rushSrc = read('js/boss-rush.ts');
const battleCommandsSrc = read('js/battle-commands.ts');
const battleUiSrc = read('js/battle-ui.ts');
const islandDexSrc = read('js/island-dex.ts');
const islandStageSrc = read('js/island-stage.ts');
const decorationSrc = read('js/island-decoration.ts');
const scenerySrc = read('js/models-scenery.ts');
const saveSrc = read('js/save.ts');
const htmlSrc = read('index.html');
const cssSrc = read('css/style.css');
const mainSrc = read('src/main.ts');
const swSrc = read('sw.js');
const packageSrc = read('package.json');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(` [PASS] ${label}`); passed++; }
  else { console.error(` [FAIL] ${label}${detail ? '\n ' + detail : ''}`); failed++; }
}

// ================= A. 静的チェック: 分岐と配線 =================
check('A1 handleEnemyDefeated: ラッシュの分岐がEXボスより先にある',
  battleCommandsSrc.indexOf('window.runBossRushVictory(e, false)') !== -1 &&
  battleCommandsSrc.indexOf('window.runBossRushVictory(e, false)') < battleCommandsSrc.indexOf('window.runExBossVictorySequence(false'));
check('A2 捕獲成功: ラッシュの分岐がEXボスより先にある',
  battleCommandsSrc.indexOf('window.runBossRushVictory(e, true)') !== -1 &&
  battleCommandsSrc.indexOf('window.runBossRushVictory(e, true)') < battleCommandsSrc.indexOf('window.runExBossVictorySequence(true'));
check('A3 ラッシュのボスを倒したら残りの敵も消える(分身と同じ扱い)',
  battleCommandsSrc.includes('のこりの敵が 消えた！'));
check('A4 捕獲でも残りの敵を消す',
  battleCommandsSrc.includes('ラッシュのボスをつかまえたら、残りの敵も'));
check('A5 startRound: ラッシュのターン数を数えるフックがある',
  battleUiSrc.includes('window.onBossRushRoundStart'));
check('A6 全滅: endBattleの前にラッシュの記録を確定するフックがある',
  battleUiSrc.indexOf('window.onBossRushWipe') !== -1 &&
  battleUiSrc.indexOf('window.onBossRushWipe') < battleUiSrc.indexOf('endBattle();', battleUiSrc.indexOf('window.onBossRushWipe')));
check('A7 リタイア確認: ラッシュの記録を確定するフックがある',
  islandDexSrc.includes('window.onBossRushRetire'));
check('A8 isIslandMenuOpen: ラッシュのモーダルが入っている',
  islandStageSrc.includes("flexOpen('boss-rush-modal')"));
check('A9 boss-rush.ts: ステージクリアの流れを呼ばない',
  !rushSrc.includes('unlockNextStageAndSave') && !rushSrc.includes('spawnChest'));
check('A10 boss-rush.ts: 新しいWebGLコンテキストを作らない',
  !rushSrc.includes('WebGLRenderer'));
check('A11 boss-rush.ts: オートバトル・技の数値変更がない(ボスはコピーして倍率を掛けるだけ)',
  !rushSrc.includes('isAutoBattle') && !rushSrc.includes('ultimateDmgMult') &&
  rushSrc.includes('Object.assign({}, baseType'));

// ================= B. 静的チェック: モーダル・家具・セーブ・配線 =================
check('B1 index.html: 島メニューに「ボスラッシュ」ボタンがある',
  htmlSrc.includes('id="btn-open-boss-rush"') && htmlSrc.includes('ボスラッシュ'));
check('B2 index.html: ラッシュのモーダルがある',
  htmlSrc.includes('id="boss-rush-modal"') && htmlSrc.includes('id="boss-rush-body"') && htmlSrc.includes('id="btn-boss-rush-close"'));
check('B3 css: ラッシュのクラスがある(変数だけを使う)',
  cssSrc.includes('.boss-rush-records') && cssSrc.includes('.boss-rush-between') && cssSrc.includes('.boss-rush-trophy'));
check('B4 css: ラッシュの追加ブロックに生の#hexがない', (() => {
  const start = cssSrc.indexOf('/* 2026/12/03 追加(dn・ボスラッシュ)');
  if (start === -1) return false;
  // ブロックの最後のルール(.boss-rush-best)の閉じかっこまでを切り出す
  const lastRule = cssSrc.indexOf('.boss-rush-best', start);
  if (lastRule === -1) return false;
  const end = cssSrc.indexOf('}', lastRule);
  if (end === -1) return false;
  const block = cssSrc.slice(start, end + 1);
  return !/#[0-9a-fA-F]{3,8}\b/.test(block);
})());
check('B5 家具: トロフィーがラッシュ限定(source: rush)で定義されている',
  decorationSrc.includes("key: 'trophy'") && decorationSrc.includes("source: 'rush'") && decorationSrc.includes('buildTrophyProp()'));
check('B6 家具: トロフィーの入手ヒントがラッシュになっている',
  decorationSrc.includes("case 'rush':") && decorationSrc.includes('ボスラッシュのマイルストーンでもらえるよ'));
check('B7 家具: トロフィーの在庫キーが0で入っている',
  decorationSrc.includes('trophy: 0'));
check('B8 モデル: buildTrophyPropがある(カップ＋取っ手＋星)',
  scenerySrc.includes('function buildTrophyProp()') && scenerySrc.includes('OctahedronGeometry'));
check('B9 セーブ: bossRushの型・保存・復元がある',
  saveSrc.includes('bossRush?:') && saveSrc.includes('getBossRushSaveState') && saveSrc.includes('restoreBossRushSaveState'));
check('B10 src/main.ts: boss-rush.tsがfishing-tournament.tsのあとに入っている',
  mainSrc.indexOf("'js/boss-rush.ts'") !== -1 && mainSrc.indexOf("'js/boss-rush.ts'") > mainSrc.indexOf("'js/fishing-tournament.ts'"));
check('B11 sw.js: boss-rush.jsがfishing-tournament.jsのあとに入っている',
  swSrc.indexOf("'./js/boss-rush.js'") !== -1 && swSrc.indexOf("'./js/boss-rush.js'") > swSrc.indexOf("'./js/fishing-tournament.js'"));
check('B12 package.json: テストチェーンにtest_boss_rush.jsが入っている',
  packageSrc.includes('node test/test_boss_rush.js'));
check('B13 島メニュー: ボスラッシュのボタンはステージ1クリアで開く(おまつり・釣り大会と同じ)',
  islandDexSrc.includes("buttonId: 'btn-open-boss-rush', sectionId: 'play'") &&
  islandDexSrc.includes("btn-open-boss-rush") &&
  islandDexSrc.indexOf("btn-open-boss-rush") > islandDexSrc.indexOf("btn-open-fishing-tournament"));

// ---- 型の除去 (boss-rush.ts のTS構文を、実行できるJSにする) ----
function stripBossRushTypes(code) {
  let out = code;
  // interface ブロックを消す
  out = out.replace(/interface\s+[A-Za-z_$][\w$]*\s*\{[\s\S]*?\n\}/g, '');
  // type エイリアスを消す
  out = out.replace(/^type [A-Za-z_$][\w$]* = .*$/gm, '');
  // bossRushState の複数行の型注釈を消す
  out = out.replace(/let bossRushState: \{[\s\S]*?\} \| null = null;/, 'let bossRushState = null;');
  // ': any | null' の戻り値を消す
  out = out.replace(/\): any \| null \{/g, ') {');
  // 'as any' / 'as const' を消す
  out = out.replace(/\(\s*([A-Za-z_$][\w$]*)\s+as\s+any\s*\)/g, '($1)');
  out = out.replace(/ as any/g, '');
  out = out.replace(/ as const/g, '');
  // 1行のオブジェクト型の戻り値を消す (: { ... } {)
  out = out.replace(/:\s*\{[^}]*\}\s*(?=\{)/g, '');
  // 残りの型注釈を消す(知っている型名だけ。Math・定数・三項演算子は触らない)
  out = out.replace(/:\s*(?:NonNullable<[^>]*>|BossRushMode|BossRushEntry|BossRushSave|BossRushMilestone|string|number|boolean|void|any)(?:\[\])?(?=\s*[,);={])/g, '');
  return out;
}

// ---- 実行環境(スタブ) ----
const toasts = [];
const granted = [];
const startedBattles = [];
const playedBgm = [];
const timeoutDelays = [];
let saveCalls = 0;
let endBattleCalls = 0;

const fighters = [
  { hp: 80, maxHp: 100, mp: 10, maxMp: 20 },
  { hp: 50, maxHp: 100, mp: 5, maxMp: 20 },
];

const els = {};
function makeEl(id) {
  const el = {
    id, style: { display: 'none' }, innerHTML: '',
    handlers: {},
    addEventListener: (ev, fn) => { el.handlers[ev] = fn; },
    click: () => { if (el.handlers.click) el.handlers.click(); },
  };
  return el;
}
function getEl(id) {
  if (!els[id]) els[id] = makeEl(id);
  return els[id];
}

const enemyTypes = [];
for (let i = 0; i < 67; i++) enemyTypes.push({ name: `敵${i}`, baseHp: 100 + i, atk: 10 + i });
enemyTypes[1] = { name: 'ホールケーキ王', baseHp: 100, atk: 20 };
enemyTypes[9] = { name: '羊羹将軍', baseHp: 120, atk: 22 };
enemyTypes[13] = { name: 'マスクメロン将軍', baseHp: 140, atk: 24 };
enemyTypes[23] = { name: 'うに大王', baseHp: 200, atk: 30 };
enemyTypes[59] = { name: 'カビカビ船長', baseHp: 180, atk: 28 };
enemyTypes[64] = { name: 'たな卸し大佐', baseHp: 190, atk: 29 };

const sandbox = {
  console,
  setTimeout: (fn, ms) => { timeoutDelays.push(ms); return fn(); },
  clearTimeout: () => {},
  document: { getElementById: getEl },
  window: {},
  // ゲームの全体変数(ラッシュが読むもの)
  openedChestIds: new Set(['stage-cleared:1', 'stage-cleared:2', 'stage-cleared:3']),
  exStageState: [],
  EX_STAGES: Array.from({ length: 9 }, (_, i) => ({ bossTypeIdx: 1 + i, name: `怒りのボス${i + 1}` })),
  STAGE_BOSS_TYPE_IDX: { 1: 1, 2: 9, 3: 13, 4: 15, 5: 17, 6: 23, 7: 29, 8: 35, 9: 39, 12: 41, 13: 42, 14: 45, 15: 48, 16: 51, 101: 59, 102: 64, 104: 23 },
  EX_STAGE_COLOR_THEMES: [[0x9b1fd6, 0xff2d6b], [0x2d9bff, 0xffd166]],
  BOSS_HP_MULT: 7, BOSS_HP_MULT_STAGE1: 3, BOSS_HP_MULT_STAGE2: 4.5, BOSS_HP_MULT_STAGE3: 5,
  BOSS_ATK_MULT_STAGE1: 1.0, BOSS_SCALE_MULT: 2.3, EX_COLOR_VARIANT_INTENSITY: 0.62,
  STAMINA_COST_STAGE: 1,
  currentStageNo: 1, currentMapMode: 'stage',
  stamina: 3,
  regenStamina: () => {},
  consumeStamina: (n) => { sandbox.stamina -= n; },
  escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
  openModal: (id) => { getEl(id).style.display = 'flex'; },
  closeModal: (id) => { getEl(id).style.display = 'none'; },
  SFX: { cancel: () => {} },
};
sandbox.window.ENEMY_TYPES = enemyTypes;
sandbox.window.getEventGardenSaveState = () => ({ wreckClears: 1, warehouseClears: 0, stationClears: 1 });
sandbox.window.getPlayerFighters = () => fighters;
sandbox.window.showToast = (msg) => { toasts.push(msg); };
sandbox.window.saveGame = () => { saveCalls++; };
sandbox.window.coins = 1000;
sandbox.window.diamonds = 0;
sandbox.window.grantDecorationItem = (key, n) => { granted.push([key, n]); return true; };
sandbox.window.updateCurrencyUI = () => {};
sandbox.window.actuallyStartBattle = (enemy) => { startedBattles.push(enemy); };
sandbox.window.beginBattleWithLoading = (fn) => { fn(); };
sandbox.window.getBossBgm = (stageNo) => `boss${stageNo}`;
sandbox.window.playBgm = (name) => { playedBgm.push(name); };
sandbox.window.endBattle = () => { endBattleCalls++; };
sandbox.window.showPostBattlePopups = (cb) => { if (cb) cb(); };

let stripped = '';
try {
  stripped = stripBossRushTypes(rushSrc);
  vm.createContext(sandbox);
  vm.runInContext(stripped, sandbox);
  check('C0 boss-rush.ts: 型を除いたコードが実行できる', true);
} catch (err) {
  check('C0 boss-rush.ts: 型を除いたコードが実行できる', false, String(err && err.stack || err));
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

const W = sandbox.window;

// ================= C. スコア =================
check('C1 スコア: 残りHP100%・0ターン＝1500',
  W.calcBossRushFightScore(1, 0) === 1500);
check('C2 スコア: 残りHP50%・10ターン＝1050',
  W.calcBossRushFightScore(0.5, 10) === 1050);
check('C3 スコア: 残りHP80%・5ターン＝1300',
  W.calcBossRushFightScore(0.8, 5) === 1300);
check('C4 スコア: どんなに悪くても100はもらえる',
  W.calcBossRushFightScore(0, 100) === 100);
check('C5 スコア: 残りHP100%超え・ターン数マイナスは丸められる',
  W.calcBossRushFightScore(1.2, 0) === 1500 && W.calcBossRushFightScore(0.5, -5) === 1250);

// ================= D. 顔ぶれ・EX解放 =================
const normalRoster = W.getBossRushRoster('normal');
check('D1 通常: クリアしたボスだけ並ぶ(メイン1〜3＋イベント101・104)',
  normalRoster.length === 5 &&
  JSON.stringify(normalRoster.map(e => e.stageNo)) === JSON.stringify([1, 2, 3, 101, 104]));
check('D2 通常: ステージ11はクリアしていないので入らない',
  !normalRoster.some(e => e.stageNo === 11));
check('D3 通常: イベント101はカビカビ船長、104はうに大王',
  normalRoster.find(e => e.stageNo === 101).name === 'カビカビ船長' &&
  normalRoster.find(e => e.stageNo === 104).name === 'うに大王');
const randomRoster = W.getBossRushRoster('random');
check('D4 ランダム: 顔ぶれは同じで、順番だけ変わることがある',
  randomRoster.length === 5 &&
  JSON.stringify(randomRoster.map(e => e.stageNo).sort((a, b) => a - b)) === JSON.stringify([1, 2, 3, 101, 104]));
check('D5 EX: まだEXボスを倒していないので解放されない',
  W.isBossRushExUnlocked() === false);
sandbox.exStageState = [{ cleared: true }];
check('D6 EX: EXボスを1体倒すと解放される',
  W.isBossRushExUnlocked() === true);
const exRoster = W.getBossRushRoster('ex');
check('D7 EX: EXボス9体だけ並ぶ(ステージ順)',
  exRoster.length === 9 && exRoster.every(e => e.isEx) && exRoster[0].exIdx === 0 && exRoster[8].exIdx === 8);
check('D8 EX: EXラッシュのボスはステージ10の文脈で戦う',
  exRoster.every(e => e.stageNo === 10));

// ================= E. ボスの生成 =================
const s1 = W.buildBossRushEnemy({ stageNo: 1, bossTypeIdx: 1, name: 'ホールケーキ王', isEx: false });
check('E1 生成: ステージ1はHP×3・攻撃×1.0',
  s1 && s1.maxHp === 300 && s1.type.atk === 20 && s1.isBoss && s1.isBossRush);
const s2 = W.buildBossRushEnemy({ stageNo: 2, bossTypeIdx: 9, name: '羊羹将軍', isEx: false });
check('E2 生成: ステージ2はHP×4.5',
  s2 && s2.maxHp === Math.round(120 * 4.5));
const s5 = W.buildBossRushEnemy({ stageNo: 5, bossTypeIdx: 17, name: '敵17', isEx: false });
check('E3 生成: ステージ5はHP×7・攻撃×1.6',
  s5 && s5.maxHp === Math.round(117 * 7) && s5.type.atk === Math.round(27 * 1.6));
const ex1 = W.buildBossRushEnemy({ stageNo: 10, bossTypeIdx: 1, name: '怒りのホールケーキ王', isEx: true, exIdx: 0 });
check('E4 生成: EXはHP×7のさらに×1.4で、isExBossと色が付く',
  ex1 && ex1.maxHp === Math.round(100 * 7 * 1.4) && ex1.isExBoss && ex1.colorVariant && ex1.type.name === '怒りのホールケーキ王');
check('E5 生成: 元のENEMY_TYPESは書き換えない(コピーして倍率を掛ける)',
  enemyTypes[1].baseHp === 100 && enemyTypes[1].atk === 20);
check('E6 生成: 知らないボス番号はnull',
  W.buildBossRushEnemy({ stageNo: 1, bossTypeIdx: 999, name: '？？？', isEx: false }) === null);
check('E7 生成: ボスの大きさ(BOSS_SCALE_MULT)が付く',
  s1 && s1.type.battleScale === 2.3);

// ================= F. 合間の回復 =================
fighters[0].hp = 80; fighters[0].mp = 10;
fighters[1].hp = 50; fighters[1].mp = 5;
W.healBossRushParty(0.5);
check('F1 回復: HP・MPが50%回復する(上限を超えない)',
  fighters[0].hp === 100 && fighters[0].mp === 20 && fighters[1].hp === 100 && fighters[1].mp === 15);

// ================= G. 入口の画面 =================
sandbox.exStageState = [];
W.openBossRushModal();
const entryHtml = getEl('boss-rush-body').innerHTML;
check('G1 入口: ベスト記録・3つのモード・トロフィー・称号が出る',
  entryHtml.includes('ベスト連勝') && entryHtml.includes('通常ラッシュ') &&
  entryHtml.includes('ランダムラッシュ') && entryHtml.includes('EXラッシュ') &&
  entryHtml.includes('トロフィー') && entryHtml.includes('称号'));
check('G2 入口: EXが未解放なら「解放されるよ」と出る',
  entryHtml.includes('EXボスを1体たおすと解放されるよ'));
check('G3 入口: 戦えるボスの名前が並ぶ',
  entryHtml.includes('ホールケーキ王') && entryHtml.includes('カビカビ船長'));

// ================= H. 一連の流れ(通常ラッシュで3連勝→やめる) =================
fighters[0].hp = 80; fighters[0].mp = 10;
fighters[1].hp = 50; fighters[1].mp = 5;
W.startBossRush('normal');
check('H1 開始: スタミナを1使う(3→2)',
  sandbox.stamina === 2);
check('H2 開始: 最初のボス(ステージ1)と戦いが始まり、BGMが流れる',
  startedBattles.length === 1 && startedBattles[0].enemyTypeIdx === 1 && playedBgm[0] === 'boss1');
check('H3 開始: 戦闘の文脈がボスのステージになる',
  sandbox.currentStageNo === 1 && sandbox.currentMapMode === 'bossArena');
W.onBossRushRoundStart();
W.onBossRushRoundStart();
W.runBossRushVictory(startedBattles[0], false);
check('H4 勝利: 1連勝・スコア1285(残りHP65%・2ターン)',
  getEl('boss-rush-body').innerHTML.includes('1連勝') &&
  getEl('boss-rush-body').innerHTML.includes('スコア 1285'));
check('H5 勝利: 戦闘が終わって合間の画面になる(つぎはステージ2)',
  getEl('boss-rush-body').innerHTML.includes('つぎは') &&
  getEl('boss-rush-body').innerHTML.includes('羊羹将軍') &&
  endBattleCalls === 1);
// 合間の「回復してつぎへ」を押す
getEl('btn-boss-rush-heal').click();
check('H6 合間: 回復してつぎへ(HP・MPが回復し、ステージ2のボスへ)',
  fighters[0].hp === 100 && fighters[1].hp === 100 &&
  startedBattles.length === 2 && startedBattles[1].enemyTypeIdx === 9 && playedBgm[1] === 'boss2');
W.runBossRushVictory(startedBattles[1], false);
check('H7 勝利: 2連勝・スコア2785(残りHP100%・0ターンで+1500)',
  getEl('boss-rush-body').innerHTML.includes('2連勝') &&
  getEl('boss-rush-body').innerHTML.includes('スコア 2785'));
getEl('btn-boss-rush-next').click();
check('H8 合間: つぎのボスへ(ステージ3のボスへ)',
  startedBattles.length === 3 && startedBattles[2].enemyTypeIdx === 13 && playedBgm[2] === 'boss3');
fighters[0].hp = 60; fighters[1].hp = 40;
for (let i = 0; i < 5; i++) W.onBossRushRoundStart();
W.runBossRushVictory(startedBattles[2], false);
check('H9 勝利: 3連勝でマイルストーン(コイン+500・称号「ラッシュ見習い」)',
  sandbox.window.coins === 1500 &&
  W.getBossRushSaveState().titles.includes('ラッシュ見習い') &&
  W.getBossRushSaveState().claimedMilestones.includes('m3') &&
  toasts.some(t => t.includes('マイルストーン達成')));
check('H10 勝利: 3連勝・スコア3935(残りHP50%・5ターンで+1150)',
  getEl('boss-rush-body').innerHTML.includes('3連勝') &&
  getEl('boss-rush-body').innerHTML.includes('スコア 3935'));
// 合間の「やめる」を押す
getEl('btn-boss-rush-quit').click();
const resultHtml = getEl('boss-rush-body').innerHTML;
check('H11 やめる: 結果の画面が出る(3連勝・スコア3935・ベスト更新)',
  resultHtml.includes('ボスラッシュ終了') && resultHtml.includes('3連勝') &&
  resultHtml.includes('スコア 3935') && resultHtml.includes('ベスト連勝を更新'));
const save1 = W.getBossRushSaveState();
check('H12 やめる: 記録が残る(挑戦1回・合計3勝・ベスト3連勝・ベスト3935)',
  save1.totalRuns === 1 && save1.totalWins === 3 && save1.bestStreak === 3 && save1.bestScore === 3935);
check('H13 やめる: 戦闘前のステージに戻る',
  sandbox.currentStageNo === 1 && sandbox.currentMapMode === 'stage');
check('H14 やめる: もう一度開くと入口の画面になる(途中のラッシュは残らない)',
  (W.openBossRushModal(), getEl('boss-rush-body').innerHTML.includes('ベスト連勝')));

// ================= I. 全滅・リタイア・スタミナ =================
fighters[0].hp = 100; fighters[1].hp = 100;
W.startBossRush('normal');
W.runBossRushVictory(startedBattles[3], false);
check('I1 全滅の前: 1勝してから全滅する',
  getEl('boss-rush-body').innerHTML.includes('1連勝'));
const timeoutCountBefore = timeoutDelays.length;
W.onBossRushWipe();
const save2 = W.getBossRushSaveState();
check('I2 全滅: 記録が残る(挑戦2回・合計4勝・ベストは3連勝のまま)',
  save2.totalRuns === 2 && save2.totalWins === 4 && save2.bestStreak === 3 && save2.bestScore === 3935);
check('I3 全滅: 結果の画面が出る(1連勝・スコア1500)',
  getEl('boss-rush-body').innerHTML.includes('ボスラッシュ終了') &&
  getEl('boss-rush-body').innerHTML.includes('1連勝') &&
  getEl('boss-rush-body').innerHTML.includes('スコア 1500'));
check('I4 全滅: 結果は少し待ってから出る(3秒)',
  timeoutDelays.slice(timeoutCountBefore).includes(3000));
W.startBossRush('normal');
check('I5 リタイアの前: スタミナが0になる(1→0)',
  sandbox.stamina === 0);
const timeoutCountBeforeRetire = timeoutDelays.length;
W.onBossRushRetire();
const save3 = W.getBossRushSaveState();
check('I6 リタイア: 記録が残る(挑戦3回・合計4勝・0連勝でもベストは変わらない)',
  save3.totalRuns === 3 && save3.totalWins === 4 && save3.bestStreak === 3);
check('I7 リタイア: 結果は少し待ってから出る(0.6秒)',
  timeoutDelays.slice(timeoutCountBeforeRetire).includes(600));
const battlesBefore = startedBattles.length;
W.startBossRush('normal');
check('I8 スタミナ0: 入れない(戦いは始まらない)',
  startedBattles.length === battlesBefore &&
  toasts.some(t => t.includes('スタミナが足りない')));

// ================= J. セーブの復元 =================
W.restoreBossRushSaveState({ bestStreak: 5, bestScore: 12345, totalRuns: 3, totalWins: 12, titles: ['ラッシュ見習い'], claimedMilestones: ['m3'] });
const restored = W.getBossRushSaveState();
check('J1 復元: ベスト・称号・マイルストーンが戻る',
  restored.bestStreak === 5 && restored.bestScore === 12345 && restored.totalRuns === 3 &&
  restored.totalWins === 12 && restored.titles[0] === 'ラッシュ見習い' && restored.claimedMilestones[0] === 'm3');
W.restoreBossRushSaveState({});
const empty = W.getBossRushSaveState();
check('J2 復元: 旧セーブ(項目なし)は初期状態になる',
  empty.bestStreak === 0 && empty.bestScore === 0 && empty.totalRuns === 0 &&
  empty.totalWins === 0 && empty.titles.length === 0 && empty.claimedMilestones.length === 0);
W.restoreBossRushSaveState({ bestStreak: -3, bestScore: NaN, titles: 'not-array' });
const guarded = W.getBossRushSaveState();
check('J3 復元: おかしな値は0・空に直される',
  guarded.bestStreak === 0 && guarded.bestScore === 0 && guarded.titles.length === 0);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
