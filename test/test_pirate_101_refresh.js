/**
* test/test_pirate_101_refresh.js — 海賊イベント(101)の全面刷新＋イベント画面の視界改善 (2026/12/06)
*
* 刷新の要点:
* 1. 「海賊ゾンビ8体撃退で船長が出現」を船長出現の必須条件から外した。
* - 船バトル(大砲台/ステージ選択ボタン)は従来どおり狩りと無関係に船長戦へ直行する。
* - 船長の影は来訪時から源泉にいて、倒した訪問の間だけ消える(再戦は次の来訪)。
* 2. 狩りは副次的な役割(実り・討伐報酬・今日の目標)として残り、進捗データは消さない。
* 3. クリア加算(wreckClears)・ブルーチーズの精の仲間化・報酬/ランクは、
* 船バトルのフィナーレ経路(A2接続済みの runEventWreckFinale)で従来どおり付く。
* 4. 目的表示の主役は船バトル。クエストパネルは「タイトル＋目的1行」の要約が既定で、
* 進み具合・報酬条件・素材説明は「くわしく見る」の中。
* 実行方法: node test/test_pirate_101_refresh.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync} = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const eventSrc = fs.readFileSync(path.join(root, 'js', 'event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
const shipSrc = fs.readFileSync(path.join(root, 'js', 'ship-battle.ts'), 'utf8').replace(/\r\n/g, '\n');
const battleCmdSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8').replace(/\r\n/g, '\n');
const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-stage14-16.ts'), 'utf8').replace(/\r\n/g, '\n');
const stageSrc = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
const bossRushSrc = fs.readFileSync(path.join(root, 'js', 'boss-rush.ts'), 'utf8').replace(/\r\n/g, '\n');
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

// ---------- 1. 船長出現から狩りの必須条件が外れている ----------
console.log('--- 船長出現の条件 ---');
{
const startSrc = extractFunction(shipSrc, 'function startShipBattleEvent101(');
check('船バトルの入口関数が抜き出せる',!!startSrc);
check('船バトル開始に撃退数・影撃破の条件が無い',
!!startSrc &&!/piratesDefeated|bossCleared|killsSinceBoss/.test(startSrc));
const enterSrc = extractFunction(eventSrc, 'function enterEventShipBattle(');
check('大砲台の入口は曜日ゲートのみで、撃退数の条件が無い',
!!enterSrc && /guardEventWeekdayEntrance\(101\)/.test(enterSrc) &&!/piratesDefeated|bossCleared/.test(enterSrc));
const buildSrc = extractFunction(eventSrc, 'function buildEventGardenBoss(');
check('船長の影は来訪時から表示される',!!buildSrc && /group\.visible = true;/.test(buildSrc));
check('影の表示に撃退数の条件が無い',!!buildSrc &&!/piratesDefeated >= 8/.test(buildSrc));
const foeSrc = extractFunction(eventSrc, 'function defeatEventGardenFoe(');
check('海賊を倒しても影は(その訪問では)復活しない',!!foeSrc &&!/eventGardenBoss\.visible = true/.test(foeSrc));
check('出現条件の定数・比較が残っていない',
!/EVENT_GARDEN_BOSS_REMATCH_KILLS/.test(eventSrc) &&!/killsSinceBoss >=/.test(eventSrc));
}

// ---------- 2. 狩りの副次的な役割と記録は残る ----------
console.log('--- 狩りの扱い ---');
{
const foeSrc = extractFunction(eventSrc, 'function defeatEventGardenFoe(');
check('撃退数の記録は残る',!!foeSrc && /eventGardenProgress\.piratesDefeated \+= 1;/.test(foeSrc));
check('討伐マイルストーン(5/15/30/50)は残る', [5, 15, 30, 50].every(n => eventSrc.includes(`count: ${n},`)));
check('今日の目標は残る', /function updateEventGardenDailyGoal\(/.test(eventSrc));
check('再戦カウンターは記録として数え続ける',!!foeSrc && /eventGardenProgress\.killsSinceBoss\+\+/.test(foeSrc));
}

// ---------- 3. クリア加算・仲間化・報酬は従来の正規経路 ----------
console.log('--- フィナーレ経路 ---');
{
check('甲板戦の勝利が runEventWreckFinale に接続されている',
/currentStageNo === 101 && currentMapMode === 'bossArena' && typeof window\.runEventWreckFinale === 'function'/.test(battleCmdSrc));
const finaleSrc = extractFunction(mazeSrc, 'function runEventWreckFinale(');
check('フィナーレが抜き出せる',!!finaleSrc);
check('フィナーレで難破船クリア報酬が付く',!!finaleSrc && /grantEventWreckClearRewards\(\)/.test(finaleSrc));
check('フィナーレでランク報酬が付く',!!finaleSrc && /grantShip101RankRewards\(firstClear\)/.test(finaleSrc));
check('フィナーレでブルーチーズの精が仲間になる',
!!finaleSrc && /grantRecruitByName\('ブルーチーズの精', 'event-wreck-cheese-joined'\)/.test(finaleSrc));
const grantSrc = extractFunction(eventSrc, 'function grantEventChapterRewards(');
check('クリア回数の加算(wreckClears)が報酬関数の表で生きている',
!!grantSrc && /clearsKey: 'wreckClears'/.test(grantSrc) && /progress\[t\.clearsKey\] = \(progress\[t\.clearsKey\] \|\| 0\) \+ 1;/.test(grantSrc));
check('ボスラッシュの参加条件は wreckClears>=1 のまま', /clears\.wreck >= 1/.test(bossRushSrc));
check('倉庫の出現は wreckClears>=1 ＋ 102解放済み (2026/12/06 解放条件の付け直し)', /eventGardenProgress\.wreckClears >= 1 && eventBuildingUnlocked\(102\)\) buildEventWarehouse/.test(eventSrc));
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
check('旧セーブの撃退数がそのまま復元される', saved.piratesDefeated === 23, `piratesDefeated=${saved.piratesDefeated}`);
check('旧セーブの再戦カウンターがそのまま復元される', saved.killsSinceBoss === 5, `killsSinceBoss=${saved.killsSinceBoss}`);
check('旧セーブのクリア回数がそのまま復元される', saved.wreckClears === 2 && saved.bossCleared === true && saved.bossWins === 1);
fns.restoreEventGardenSaveState({});
const empty = fns.getEventGardenSaveState();
check('項目の無いセーブでも壊れない', empty.piratesDefeated === 0 && empty.killsSinceBoss === 0 && empty.wreckClears === 0);
}
}

// ---------- 5. 目的表示は船長の影が主役 (2026/12/06 船バトル撤廃で方針変更) ----------
console.log('--- 目的表示・導線 ---');
{
check('初回案内は v6 キーで、船長の影を主役に案内する',
eventSrc.includes("showDialogueOnce('seenEventStageGardenIntro_v6'") && eventSrc.includes('中央北の源泉にいる「船長の影」'));
check('初回案内は「倒さなくても船長には会える」と伝える', eventSrc.includes('倒さなくても船長には会える'));
check('あそびかたの①は船長の影', eventSrc.includes('①【船長の影'));
check('あそびかたに「8体撃退」の手順が残っていない',!eventSrc.includes('海賊ゾンビを8体'));
check('ステージ詳細の注意書きから「8体目で船長が出現」が消えている',!stageSrc.includes('8体目で船長が出現'));
check('ステージ詳細の説明は船バトルが主役', stageSrc.includes('船バトルでカビカビ船長を倒して、源泉を取り戻そう'));
check('ステージ詳細の目標チップは船バトルの流れ', stageSrc.includes('船バトル → 接舷 → 船長戦'));
check('カードの進捗ラベルに「/8」の条件表示が無い',!/討伐 \$\{progress\.piratesDefeated \|\| 0\}\/8/.test(stageSrc));
check('101の直接カードの説明が船バトル中心', stageSrc.includes('船バトルで船長と決戦！ 難破船の探索もできる'));
}

// ---------- 6. パネルは要約表示が既定 ----------
console.log('--- 視界改善(クエストパネル) ---');
{
const mountSrc = extractFunction(eventSrc, 'function mountEventGardenQuestHud(');
check('パネル生成関数が抜き出せる',!!mountSrc);
if (mountSrc) {
const summaryIdx = mountSrc.indexOf('id="event-garden-quest-summary"');
const detailsIdx = mountSrc.indexOf('<details class="event-garden-quest-details">');
const statusIdx = mountSrc.indexOf('id="event-garden-quest-status"');
check('要約(#event-garden-quest-summary)が詳細より前=常時表示側にある',
summaryIdx >= 0 && detailsIdx > summaryIdx, `summary=${summaryIdx} details=${detailsIdx}`);
check('進み具合(#event-garden-quest-status)は詳細の中にある',
statusIdx > detailsIdx && detailsIdx >= 0, `status=${statusIdx} details=${detailsIdx}`);
check('詳細の見出しが「進み具合」を含む', mountSrc.includes('くわしく見る（進み具合・報酬の条件・素材について）'));
}
check('要約行のスタイルがある', /#event-garden-quest-summary \{/.test(cssSrc));
check('縦持ちのパネル幅は 205px 以下に絞った', /width: min\(205px/.test(cssSrc));

// 要約文の実行テスト: 進行度ごとに1行の目的が返る
const availSrc = extractFunction(eventSrc, 'function isEventShipBattleAvailable(');
const summarySrc = extractFunction(eventSrc, 'function getEventGardenQuestSummary(');
check('要約関数が抜き出せる',!!availSrc &&!!summarySrc);
if (availSrc && summarySrc) {
const baseProgress = {
piratesDefeated: 0, bossCleared: false, bossWins: 0, claimedMilestones: [], claimedBossMilestones: [],
wreckClears: 0, claimedWreckMilestones: [], warehouseClears: 0, claimedWarehouseMilestones: [],
stationClears: 0, claimedStationMilestones: [], marketClears: 0, claimedMarketMilestones: [],
killsSinceBoss: 0, dailyDate: '', dailyDefeats: 0, dailyGoalClaimed: false,
};
const ctx = {
console,
window: { FEATURE_FLAGS: { shipBattle: true}},
isEventStageUnlocked: () => true,
eventGardenProgress: JSON.parse(JSON.stringify(baseProgress)),
eventGardenBoss: null,
eventGardenBossHp: 3,
};
vm.createContext(ctx);
const fns = runJsIn(ctx, availSrc + '\n' + summarySrc, '{ getEventGardenQuestSummary}');
const fresh = fns.getEventGardenQuestSummary();
check('未クリアの要約は船長の影が主役', fresh.includes('船長の影') && !fresh.includes('船バトル'), fresh);
ctx.eventGardenBoss = { visible: true};
ctx.eventGardenBossHp = 2;
const fighting = fns.getEventGardenQuestSummary();
check('影と交戦中は影の残り回数が出る', fighting.includes('あと 2 回'), fighting);
ctx.eventGardenBoss = null;
ctx.eventGardenProgress.wreckClears = 1;
const afterWreck = fns.getEventGardenQuestSummary();
check('難破船クリア後は倉庫を案内する', afterWreck.includes('倉庫'), afterWreck);
ctx.eventGardenProgress.warehouseClears = 1;
ctx.eventGardenProgress.stationClears = 1;
const all = fns.getEventGardenQuestSummary();
check('全章制覇後は周回を案内する', all.includes('全章制覇'), all);
// 船バトル撤廃後: 要約はフラグに関係なく影ルートを案内する
ctx.window.FEATURE_FLAGS.shipBattle = false;
ctx.eventGardenProgress = JSON.parse(JSON.stringify(baseProgress));
const noShip = fns.getEventGardenQuestSummary();
check('要約は船バトルに触れず影ルートを案内する', noShip.includes('船長の影') && !noShip.includes('船バトル'), noShip);
}
}

console.log(failed === 0? '\n全テスト合格': `\n${failed} 件失敗`);
process.exit(failed === 0? 0: 1);
