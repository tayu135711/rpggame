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
* 15連勝＝ダイヤ5＋称号「ボスラッシュ王者」、EX9連勝＝ダイヤ5＋トロフィー＋称号「試練ラッシュ王者」。
* D. ランダム／EX: ランダムは同じ顔ぶれをシャッフル。EXはEXボス9体だけ。
* EXラッシュはステージ17クリア(またはEXボス撃破の記録)まで解放されない。
* イベント枠は本編の現行ボス(101=船長/102=大佐/103=元帥/104=番人)と一致する。
* (2026/12/05 やり込み監査で修正: 実装当初は104が専用ボス化前の流用先=うに大王で、
* 103が顔ぶれから欠けていた。boss-rush.ts 側を STAGE_BOSS_TYPE_IDX 参照に直し、
* このテストの前提も現行の対応にそろえた)
* (2026/12/04 変更: 試練ステージが FEATURE_FLAGS.exStages=false で到達不能な間は
* 「EXボスを1体たおす」が達成できないため、主条件をステージ17クリアに付け替えた)
* E. 全滅・リタイア・スタミナ: 全滅は記録を残して終了(コイン-20%は既存の全滅処理)。
* リタイアも記録を残して終了。入場で胃袋を1つ使う。0なら入れない。
* F. ボスの生成: spawnBoss/spawnExBossと同じ倍率で、元のENEMY_TYPESは書き換えない。
* ステージ11のおにぎりロードは、本編のspawnStage11Bossと同じ上書きで最終数値
* (HP7150・攻撃58・捕獲基準値420)になる。モーダルは初期状態では非表示。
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
  battleCommandsSrc.includes('ラッシュのボスを弁当につめたら、残りの敵も'));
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
check('B5 家具: トロフィーは宝箱限定(source: chest)で定義されている(2026/12/06 宝箱レア度で移行)',
  decorationSrc.includes("key: 'trophy'") && /key: 'trophy'[^}]*source: 'chest'/.test(decorationSrc) && decorationSrc.includes('buildTrophyProp()'));
check('B6 家具: トロフィーの入手ヒントが金の宝箱になっている',
  decorationSrc.includes("case 'chest': return '金の宝箱から出るよ'"));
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
check('B14 css: #boss-rush-modal は初期状態で非表示(起動直後にタイトル画面へ出ない)',
  /#boss-rush-modal\s*\{\s*display:\s*none/.test(cssSrc));
check('B15 css: #fishing-tournament-modal も初期状態で非表示(同じ作りのモーダル)',
  /#fishing-tournament-modal\s*\{\s*display:\s*none/.test(cssSrc));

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
for (let i = 0; i < 80; i++) enemyTypes.push({ name: `敵${i}`, baseHp: 100 + i, atk: 10 + i });
enemyTypes[1] = { name: 'バースデーケーキ王', baseHp: 100, atk: 20 };
enemyTypes[9] = { name: '羊羹将軍', baseHp: 120, atk: 22 };
enemyTypes[13] = { name: 'マスクメロン将軍', baseHp: 140, atk: 24 };
enemyTypes[23] = { name: 'うに大王', baseHp: 200, atk: 30 };
enemyTypes[59] = { name: 'カビカビ船長', baseHp: 180, atk: 28 };
enemyTypes[64] = { name: 'たな卸し大佐', baseHp: 190, atk: 29 };
enemyTypes[73] = { name: 'ねむたげフランスパン元帥', baseHp: 195, atk: 31 };
enemyTypes[75] = { name: '冷凍庫の番人', baseHp: 205, atk: 32 };
// ステージ11のおにぎりロード: 本物と同じく baseHp/atk は仮値(本編では spawnStage11Boss が上書きする)
enemyTypes[40] = { name: 'おにぎりロード', baseHp: 50, atk: 10 };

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
  STAGE_BOSS_TYPE_IDX: { 1: 1, 2: 9, 3: 13, 4: 15, 5: 17, 6: 23, 7: 29, 8: 35, 9: 39, 12: 41, 13: 42, 14: 45, 15: 48, 16: 51, 101: 59, 102: 64, 103: 73, 104: 75 },
  EX_STAGE_COLOR_THEMES: [[0x9b1fd6, 0xff2d6b], [0x2d9bff, 0xffd166]],
  BOSS_HP_MULT: 7, BOSS_HP_MULT_STAGE1: 3, BOSS_HP_MULT_STAGE2: 4.5, BOSS_HP_MULT_STAGE3: 5,
  STAGE11_BOSS_HP: 7150, STAGE11_BOSS_ATK: 58,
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
sandbox.window.getEventGardenSaveState = () => ({ wreckClears: 1, warehouseClears: 0, marketClears: 1, stationClears: 1 });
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
check('D1 通常: クリアしたボスだけ並ぶ(メイン1〜3＋イベント101・103・104)',
  normalRoster.length === 6 &&
  JSON.stringify(normalRoster.map(e => e.stageNo)) === JSON.stringify([1, 2, 3, 101, 103, 104]));
check('D2 通常: ステージ11はクリアしていないので入らない',
  !normalRoster.some(e => e.stageNo === 11));
sandbox.openedChestIds.add('stage-cleared:11');
const rosterWith11 = W.getBossRushRoster('normal');
check('D2b 通常: ステージ11をクリアするとおにぎりロード(idx40)が入る',
  rosterWith11.some(e => e.stageNo === 11 && e.bossTypeIdx === 40 && e.name === 'おにぎりロード'));
sandbox.openedChestIds.delete('stage-cleared:11');
check('D3 通常: イベント101はカビカビ船長、103は元帥、104は冷凍庫の番人(本編の現行ボス)',
  normalRoster.find(e => e.stageNo === 101).name === 'カビカビ船長' &&
  normalRoster.find(e => e.stageNo === 103).name === 'ねむたげフランスパン元帥' &&
  normalRoster.find(e => e.stageNo === 103).bossTypeIdx === 73 &&
  normalRoster.find(e => e.stageNo === 104).name === '冷凍庫の番人' &&
  normalRoster.find(e => e.stageNo === 104).bossTypeIdx === 75);
const randomRoster = W.getBossRushRoster('random');
check('D4 ランダム: 顔ぶれは同じで、順番だけ変わることがある',
  randomRoster.length === 6 &&
  JSON.stringify(randomRoster.map(e => e.stageNo).sort((a, b) => a - b)) === JSON.stringify([1, 2, 3, 101, 103, 104]));
check('D5 EX: ステージ17未クリア・EXボス未撃破では解放されない',
  W.isBossRushExUnlocked() === false);
sandbox.exStageState = [{ cleared: true }];
check('D6 EX: EXボスを1体倒している記録があれば解放される',
  W.isBossRushExUnlocked() === true);
sandbox.exStageState = [];
sandbox.openedChestIds.add('stage-cleared:16');
check('D6b EX: ステージ16をクリアしただけでは解放されない',
  W.isBossRushExUnlocked() === false);
sandbox.openedChestIds.add('stage-cleared:17');
check('D6c EX: ステージ17をクリアすると解放される',
  W.isBossRushExUnlocked() === true);
sandbox.openedChestIds.delete('stage-cleared:16');
sandbox.openedChestIds.delete('stage-cleared:17');
const exRoster = W.getBossRushRoster('ex');
check('D7 EX: EXボス9体だけ並ぶ(ステージ順)',
  exRoster.length === 9 && exRoster.every(e => e.isEx) && exRoster[0].exIdx === 0 && exRoster[8].exIdx === 8);
check('D8 EX: EXラッシュのボスはステージ10の文脈で戦う',
  exRoster.every(e => e.stageNo === 10));

// ================= E. ボスの生成 =================
const s1 = W.buildBossRushEnemy({ stageNo: 1, bossTypeIdx: 1, name: 'バースデーケーキ王', isEx: false });
check('E1 生成: ステージ1はHP×3・攻撃×1.0',
  s1 && s1.maxHp === 300 && s1.type.atk === 20 && s1.isBoss && s1.isBossRush);
const s2 = W.buildBossRushEnemy({ stageNo: 2, bossTypeIdx: 9, name: '羊羹将軍', isEx: false });
check('E2 生成: ステージ2はHP×4.5',
  s2 && s2.maxHp === Math.round(120 * 4.5));
const s5 = W.buildBossRushEnemy({ stageNo: 5, bossTypeIdx: 17, name: '敵17', isEx: false });
check('E3 生成: ステージ5はHP×7・攻撃×1.6',
  s5 && s5.maxHp === Math.round(117 * 7) && s5.type.atk === Math.round(27 * 1.6));
const ex1 = W.buildBossRushEnemy({ stageNo: 10, bossTypeIdx: 1, name: '怒りのバースデーケーキ王', isEx: true, exIdx: 0 });
check('E4 生成: EXはHP×7のさらに×1.4で、isExBossと色が付く',
  ex1 && ex1.maxHp === Math.round(100 * 7 * 1.4) && ex1.isExBoss && ex1.colorVariant && ex1.type.name === '怒りのバースデーケーキ王');
check('E5 生成: 元のENEMY_TYPESは書き換えない(コピーして倍率を掛ける)',
  enemyTypes[1].baseHp === 100 && enemyTypes[1].atk === 20);
check('E6 生成: 知らないボス番号はnull',
  W.buildBossRushEnemy({ stageNo: 1, bossTypeIdx: 999, name: '？？？', isEx: false }) === null);
check('E7 生成: ボスの大きさ(BOSS_SCALE_MULT)が付く',
  s1 && s1.type.battleScale === 2.3);
const s11 = W.buildBossRushEnemy({ stageNo: 11, bossTypeIdx: 40, name: 'おにぎりロード', isEx: false });
check('E8 生成: ステージ11のおにぎりロードは本編と同じHP7150・攻撃58(仮値50・10への倍率計算ではない)',
  s11 && s11.maxHp === 7150 && s11.hp === 7150 && s11.type.baseHp === 7150 && s11.type.atk === 58);
check('E9 生成: おにぎりロードの捕獲基準値も本編と同じ420、第2形態の復活はmaxHpの50%＝3575になる',
  s11 && s11.type.captureBaseHp === 420 && Math.round(s11.maxHp * 0.5) === 3575);
check('E10 生成: おにぎりロードの上書きでも元のENEMY_TYPESは書き換えない',
  enemyTypes[40].baseHp === 50 && enemyTypes[40].atk === 10);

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
  entryHtml.includes('ランダムラッシュ') && entryHtml.includes('試練ラッシュ') &&
  entryHtml.includes('トロフィー') && entryHtml.includes('称号'));
check('G2 入口: EXが未解放なら解放条件(ステージ17クリア)が出る',
  entryHtml.includes('ステージ17をクリアすると解放されるよ'));
sandbox.openedChestIds.add('stage-cleared:17');
W.openBossRushModal();
const entryHtmlEx = getEl('boss-rush-body').innerHTML;
check('G2b 入口: ステージ17クリア後はEXが解放されて「怒りのボス9体と戦う」が出る',
  entryHtmlEx.includes('怒りのボス9体と戦う') && !entryHtmlEx.includes('ステージ17をクリアすると解放されるよ'));
sandbox.openedChestIds.delete('stage-cleared:17');
check('G3 入口: 戦えるボスの名前が並ぶ',
  entryHtml.includes('バースデーケーキ王') && entryHtml.includes('カビカビ船長'));
check('G4 入口: 合間の回復(3回までHP・MP50%)と全滅時のコイン-20%が、入場前の注意書きで伝わる',
  entryHtml.includes('3回までHP・MPを50%回復') && entryHtml.includes('コイン-20%'));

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
check('I5 リタイアの前: 胃袋が0になる(1→0)',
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
check('I8 胃袋0: 入れない(戦いは始まらない)',
  startedBattles.length === battlesBefore &&
  toasts.some(t => t.includes('胃袋')) &&
  !toasts.some(t => t.includes('スタミナが足りない')));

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
W.restoreBossRushSaveState({ titles: ['EXラッシュ王者'] });
const renamed = W.getBossRushSaveState();
check('J4 復元: 旧称の称号「EXラッシュ王者」は新称「試練ラッシュ王者」に寄せられる',
  renamed.titles.length === 1 && renamed.titles[0] === '試練ラッシュ王者');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
