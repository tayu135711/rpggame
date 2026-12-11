/**
* test/test_pirate_101_refresh.js — 海賊イベント(101)の全面刷新＋イベント画面の視界改善 (2026/12/06)
*
* 刷新の要点:
* 1. 「海賊ゾンビ8体撃退で船長が出現」を船長出現の必須条件から外した。
* - 船長の影は来訪時から源泉にいて、倒した訪問の間だけ消える(再戦は次の来訪)。
* 2. 狩りは副次的な役割(実り・討伐報酬・今日の目標)として残り、進捗データは消さない。
* 3. クリア加算(wreckClears)・ブルーチーズの精の仲間化・報酬/ランクは、
* 難破船のフィナーレ経路(runEventWreckFinale)で従来どおり付く。
* 4. 目的表示の主役は源泉の船長の影。クエストパネルは「タイトル＋目的1行」の要約が既定で、
* 進み具合・報酬条件・素材説明は「くわしく見る」の中。
* 5. 船バトルは2026/12/06に撤廃済み。モジュールと入口(大砲台/ステージ選択ボタン)が
* 残っていないこともここで確認する。
* 実行方法: node test/test_pirate_101_refresh.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync} = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const eventSrc = fs.readFileSync(path.join(root, 'js', 'event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
const battleCmdSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8').replace(/\r\n/g, '\n');
const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-stage14-16.ts'), 'utf8').replace(/\r\n/g, '\n');
const stageSrc = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8').replace(/\r\n/g, '\n');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
if (ok) console.log(` [PASS] ${label}`);
else { console.error(` [FAIL] ${label}${detail? '\n ' + detail: ''}`); failed++;}
}

function extractFunction(text, signature) {
const lines = text.split('\n');
const start = lines.findIndex((l) => l.includes(signature));
if (start < 0) return null;
let end = start;
for (let i = start + 1; i < lines.length; i++) {
if (lines[i] === '}') { end = i; break;}
}
return lines.slice(start, end + 1).join('\n');
}

function runJsIn(ctx, code, ret) {
const js = transformSync(path.join(root, 'js', 'event-stage.ts'), code).code;
return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

// ---------- 1. オアシス削除: 影・狩りの仕組みは無い (2026/12/07) ----------
console.log('--- オアシス削除 ---');
{
check('船バトルのモジュールが撤廃されている',
!fs.existsSync(path.join(root, 'js', 'ship-battle.ts')));
check('船バトルの入口(大砲台)が残っていない',
!/enterEventShipBattle|buildEventShipBattleStand|大砲台/.test(eventSrc));
check('船長の影の生成・撃破の仕組みは削除されている',
!/buildEventGardenBoss|defeatEventGardenFoe|defeatEventGardenBoss/.test(eventSrc));
check('出現条件の定数・比較が残っていない',
!/EVENT_GARDEN_BOSS_REMATCH_KILLS/.test(eventSrc) &&!/killsSinceBoss >=/.test(eventSrc));
}

// ---------- 2. 狩りの報酬はイベント章の報酬へ付け替えた ----------
console.log('--- 報酬の付け替え ---');
{
check('討伐マイルストーン表は削除されている', !eventSrc.includes('PIRATE_MILESTONES'));
check('今日の目標は削除されている', !/function updateEventGardenDailyGoal\(/.test(eventSrc));
check('イベント章の報酬表が残っている', eventSrc.includes('grantEventChapterRewards') && eventSrc.includes('berries: 6, nuts: 5'));
}

// ---------- 3. クリア加算・仲間化・報酬は従来の正規経路 ----------
console.log('--- フィナーレ経路 ---');
{
check('難破船の船長戦の勝利が runEventWreckFinale に接続されている',
/currentStageNo === 101 && currentMapMode === 'bossArena' && typeof window\.runEventWreckFinale === 'function'/.test(battleCmdSrc));
check('船バトル経由の分岐が戦闘コードに残っていない',
!/isShipBattleDeckBattle|shipBattleDeck/.test(battleCmdSrc));
const finaleSrc = extractFunction(mazeSrc, 'function runEventWreckFinale(');
check('フィナーレが抜き出せる',!!finaleSrc);
check('フィナーレで難破船クリア報酬が付く',!!finaleSrc && /grantEventWreckClearRewards\(\)/.test(finaleSrc));
check('フィナーレでランク報酬が付く',!!finaleSrc && /grantShip101RankRewards\(firstClear\)/.test(finaleSrc));
check('フィナーレでブルーチーズの精が仲間になる',
!!finaleSrc && /grantRecruitByName\('ブルーチーズの精', 'event-wreck-cheese-joined'\)/.test(finaleSrc));
const grantSrc = extractFunction(eventSrc, 'function grantEventChapterRewards(');
check('クリア回数の加算(wreckClears)が報酬関数の表で生きている',
!!grantSrc && /clearsKey: 'wreckClears'/.test(grantSrc) && /progress\[t\.clearsKey\] = \(progress\[t\.clearsKey\] \|\| 0\) \+ 1;/.test(grantSrc));
check('101のボスは STAGE_BOSS_TYPE_IDX でカビカビ船長(idx59)', /101: 59/.test(configSrc));
check('102の解放は相当ステージ(11)クリア連動で、入口建物は無い', stageSrc.includes('cleared(11)') && !eventSrc.includes('buildEventWarehouse'));
}

// ---------- 4. 旧セーブの狩り進捗が壊れない ----------
console.log('--- セーブ互換 ---');
{
const restoreSrc = extractFunction(eventSrc, 'function restoreEventGardenSaveState(');
const getSrc = extractFunction(eventSrc, 'function getEventGardenSaveState(');
check('セーブ・復元関数が抜き出せる',!!restoreSrc &&!!getSrc);
if (restoreSrc && getSrc) {
const ctx = { console, window: {}};
vm.createContext(ctx);
const code = 'let eventGardenProgress = {};\nfunction updateEventGardenQuestHud(){}\n'
+ restoreSrc + '\n' + getSrc;
const fns = runJsIn(ctx, code, '{ restoreEventGardenSaveState, getEventGardenSaveState}');
fns.restoreEventGardenSaveState({ piratesDefeated: 23, killsSinceBoss: 5, wreckClears: 2, bossCleared: true, bossWins: 1});
const saved = fns.getEventGardenSaveState();
check('旧セーブのオアシス項目は捨てられる', saved.piratesDefeated === undefined && saved.killsSinceBoss === undefined && saved.bossWins === undefined);
check('旧セーブのクリア回数と bossCleared はそのまま復元される', saved.wreckClears === 2 && saved.bossCleared === true);
fns.restoreEventGardenSaveState({});
const empty = fns.getEventGardenSaveState();
check('項目の無いセーブでも壊れない', empty.wreckClears === 0 && empty.bossCleared === false);
}
}

// ---------- 5. 目的表示・導線はイベントタブ中心 (2026/12/07) ----------
console.log('--- 目的表示・導線 ---');
{
check('初回案内 (オアシス来訪時) は削除されている', !eventSrc.includes('seenEventStageGardenIntro'));
check('あそびかたに船長の影の手順が残っていない', !eventSrc.includes('【船長の影'));
check('あそびかたに「8体撃退」の手順が残っていない',!eventSrc.includes('海賊ゾンビを8体'));
check('ステージ詳細の注意書きから「8体目で船長が出現」が消えている',!stageSrc.includes('8体目で船長が出現'));
check('ステージ詳細の説明は難破船が主役', stageSrc.includes('カビ海賊の難破船を探索して、船長を倒そう'));
check('ステージ詳細に影の目標チップが残っていない', !stageSrc.includes('影は体当たりで3回攻撃'));
check('カードの進捗ラベルに「/8」の条件表示が無い',!/討伐 \$\{progress\.piratesDefeated \|\| 0\}\/8/.test(stageSrc));
check('101の直接カードの説明が難破船中心', stageSrc.includes('カビ海賊の難破船を探索して、船長を倒そう'));
check('ステージ選択に船バトルへの言及が残っていない',!/船バトル|大砲台/.test(stageSrc));
check('イベントタブに案内カードの入口はない', !stageSrc.includes('event-guide-item') && !stageSrc.includes('openEventGuideCard'));
}

// ---------- 6. オアシスのクエストパネルは削除 (2026/12/07) ----------
console.log('--- クエストパネル削除 ---');
{
check('クエストパネルの生成・要約関数は削除されている',
!/mountEventGardenQuestHud|getEventGardenQuestSummary/.test(eventSrc));
check('案内カード一式は削除されている (2026/12/11 死にコード整理)',
!/getEventGuideEntries|openEventGuideCard|checkEventGuideCard/.test(eventSrc));
}

console.log(failed === 0? '\n全テスト合格': `\n${failed} 件失敗`);
process.exit(failed === 0? 0: 1);
