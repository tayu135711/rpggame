/*
  周AP: 釣り・クイズ・豆知識・やること帳の報酬と中断
  - とくせいえさのレア倍率が中断した投げから次の投げへ持ち越されない
  - 海上釣りは通常えさ0でもとくせいえさで開始でき、船が無いときえさを消費しない
  - 報酬付与の途中で保存が走っても受取記録が先に残り二重付与にならない
    (やること帳・隠し部屋クイズ・回廊の箱・ログインボーナス)
  - ログインボーナス周期リセットで7日目紹介が消えない
  - クイズ85件は「？」終わり・答え漏れなし、店クイズは表示できないとき回数を消費しない
  実行方法: node test/test_audit_ap_fishing_quiz_todo_login_1225.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const fishing = read('js/island-fishing.ts');
const maze = read('js/maze-generate.ts');
const sailing = read('js/sailing.ts');
const shop = read('js/island-shop.ts');
const corridor = read('js/island-corridor.ts');
const hidden = read('js/hidden-rooms.ts');
const village = read('js/village-town.ts');
const todo = read('js/island-todo.ts');
const login = read('js/login-bonus.ts');
const knowledge = read('js/knowledge.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
// 関数本体の断片を取り出す(次の同格関数まで)
function slice(src, start, end) {
  const i = src.indexOf(start);
  if (i < 0) return '';
  const j = end ? src.indexOf(end, i + start.length) : -1;
  return src.slice(i, j < 0 ? undefined : j);
}

console.log('\n[釣り: 竿段階・解放条件・重み]');
check('竿2段階目は600コイン+ステージ9、3段階目は2500+ステージ14',
  fishing.includes("price: 600,  unlockStage: 9")
  && fishing.includes("price: 2500, unlockStage: 14"));
check('店表示は同じ価格・条件・付属えさを出す',
  shop.includes('ステージ${rod.unlockStage}クリア後に買えるよ（${rod.price}コイン・えさ${rod.bundledBait}こ 付属）')
  && shop.includes("showToast(`ステージ${rod.unlockStage}クリア後に買えるようになるよ！`)"));
check('レア重みは竿1.5/2.5倍・上限6倍のまま',
  fishing.includes('rareWeightMult: 1.5') && fishing.includes('rareWeightMult: 2.5')
  && fishing.includes('const FISHING_RARE_MULT_CAP = 6;'));
check('えさ購入は上限99こで止まる(表示と購入側で同じ判定)',
  shop.includes('shopPurchaseCapNote(baitCount, BAIT_REFILL_AMOUNT)')
  && shop.includes('const SHOP_ITEM_CAP = 99;'));

console.log('\n[釣り: 中断ととくせいえさ]');
const spend = slice(fishing, 'function spendFishingBait', 'window.spendFishingBait');
check('えさ消費のたびに倍率フラグを上書きする(通常えさで前回の倍率が残らない)',
  spend.includes('lastCastPremiumBait = usePremium > 0;'));
check('中断用の倍率クリアを公開する',
  fishing.includes('window.clearLastCastPremiumBait'));
check('迷路の中断・場面切替で倍率を消す',
  slice(maze, 'function cancelMazeFishing', 'function placeMazeFishingGate').includes('clearLastCastPremiumBait')
  && slice(maze, 'function triggerMazeFishingBite', 'mazeFishingState = \'bite\';').includes('clearLastCastPremiumBait'));
check('海上の中断で倍率を消す',
  slice(sailing, 'function sailCancelSeaFishing', '漂流物').includes('clearLastCastPremiumBait'));
check('島を離れたアタリは竿・ウキごと片付ける',
  slice(fishing, 'function triggerFishingBite', 'function openFishingRingUI').includes('cancelFishing();'));
const sailStart = slice(sailing, 'function sailStartSeaFishing', 'function scheduleSeaFishingBite');
check('海上釣りは船の確認より前にえさを消費しない',
  sailStart.indexOf('const boat = sailBoat();') >= 0
  && sailStart.indexOf('const boat = sailBoat();') < sailStart.indexOf('spendFishingBait'));
check('海上釣りはとくせいえさだけでも開始できる',
  slice(sailing, 'function sailFishingBaitCount', 'function sailEnsureBobber').includes('premiumBait'));
check('桟橋ヒントはとくせいえさの残りも出す',
  fishing.includes('とくせい${premiumBaitCount}こ'));
check('終了後は竿を収納包絡で下げ、向きは海向きのまま待機へ戻る',
  fishing.includes('fishingRodEnv') && fishing.includes('FISHING_ROD_STOWED_THETA')
  && fishing.includes('faceFishingTarget'));
check('島の猫は桟橋脇で水面を向き eat 待機のまま',
  read('js/models-villagers.ts').includes("spot: 'fishing-dock'")
  && read('js/models-villagers.ts').includes("clip: 'eat'"));

console.log('\n[クイズ・豆知識]');
const questions = [...knowledge.matchAll(/quizQuestion: '([^']*)'/g)].map(m => m[1]);
const answers = [...knowledge.matchAll(/quizAnswer: '([^']*)'/g)].map(m => m[1]);
const hints = [...knowledge.matchAll(/quizHint: '([^']*)'/g)].map(m => m[1]);
check('クイズは85件で全て「？」終わり',
  questions.length === 85 && questions.every(q => q.endsWith('？')));
check('問題文・ヒントに答えが漏れていない',
  answers.length === 85 && hints.length === 85
  && answers.every((a, i) => !questions[i].includes(a) && !hints[i].includes(a)));
const shopQuiz = slice(shop, 'function openShopQuiz', 'ムキムキマンの会話内クイズ');
check('店クイズはモーダルを出せるときだけ挑戦回数を消費する',
  shopQuiz.indexOf('if (!modal || !qEl || !optsEl) return;') >= 0
  && shopQuiz.indexOf('if (!modal || !qEl || !optsEl) return;') < shopQuiz.indexOf('dailyQuizCount++'));
check('店クイズの報酬は1回だけ(回答済みガード)',
  shopQuiz.includes('let shopQuizAnswered = false;')
  && shopQuiz.includes('if (shopQuizAnswered) return;'));
check('掲示板クイズは報酬なしで回答は1回だけ',
  village.includes('報酬や数値は無い')
  && slice(village, 'function vtOpenBoardNutritionQuiz', 'interface VillageTarget').includes('let boardQuizAnswered = false;'));
check('回廊クイズの回答は1回だけ',
  slice(corridor, 'function openShrineQuiz', 'function finishShrineQuiz').includes('let shrineQuizAnswered = false;'));
check('隠し部屋クイズの回答は1回だけ',
  slice(hidden, 'function openHiddenRoomQuiz', 'function clearHiddenRooms').includes('let hiddenQuizAnswered = false;'));

console.log('\n[報酬の二重付与防止: 記録を先に残す]');
const claimTodo = slice(todo, 'function claimTodoReward', 'function renderTodoBook');
check('やること帳は受取記録を付与より先に残す',
  claimTodo.indexOf('openedChestIds.add(todoTierClaimKey') >= 0
  && claimTodo.indexOf('openedChestIds.add(todoTierClaimKey') < claimTodo.indexOf('grants.map(applyTodoGrant)'));
const hiddenGrant = slice(hidden, 'function grantHiddenRoomQuizReward', 'function answerHiddenRoomQuiz');
check('隠し部屋クイズは受取記録を付与より先に残す',
  hiddenGrant.indexOf("markHiddenRoomFlag(room.id, ':quiz');") >= 0
  && hiddenGrant.indexOf("markHiddenRoomFlag(room.id, ':quiz');") < hiddenGrant.indexOf('addCompostBerries(1)')
  && hiddenGrant.indexOf("markHiddenRoomFlag(room.id, ':quiz');") < hiddenGrant.indexOf('grantHiddenRoomFurniture'));
const chooseBox = slice(corridor, 'function chooseCorridorRewardBox', 'function playCorridorStar5Effect');
check('回廊の箱は未受取印を消してから付与する(付与時の保存に両方入る)',
  chooseBox.indexOf('clearCorridorRewardPending(shrineStageNo, false);') >= 0
  && chooseBox.indexOf('clearCorridorRewardPending(shrineStageNo, false);') < chooseBox.indexOf('grantCorridorReward(rollCorridorReward())'));
const claimLogin = slice(login, 'function claimLoginBonus', 'function showLoginBonusDay7Intro');
check('ログインボーナスは受取日を付与より先に残す',
  claimLogin.indexOf('loginBonusLastDate = getLoginBonusDate();') >= 0
  && claimLogin.indexOf('loginBonusLastDate = getLoginBonusDate();') < claimLogin.indexOf('applyLoginBonusReward(reward);'));

console.log('\n[やること帳・ログイン・プレゼント]');
check('未解放の目標は解放条件だけを見せ段階を伏せる',
  todo.includes("if (entry.state === 'locked' && !claimed && !claimableTier) return '';"));
check('周期リセット前に7日目紹介の保留印を残す',
  login.includes('loginBonusDay7IntroPending')
  && slice(login, 'function checkLoginBonusDay7Intro', 'const LOGIN_BONUS_TAKEO_VOICE_IDS').includes('loginBonusDay7IntroPending'));
check('7日目紹介はログインボーナス表示中は割り込まない',
  slice(login, 'function checkLoginBonusDay7Intro', 'const LOGIN_BONUS_TAKEO_VOICE_IDS').includes('loginBonusOpen'));
const online = read('js/online-hub.ts');
check('プレゼントは通信中ボタンを止め、付与前に控えを残す',
  online.includes("btn.textContent = '受け取り中……';")
  && online.includes('ONLINE_PRESENT_PENDING_KEY'));

console.log(`\ntest_audit_ap_fishing_quiz_todo_login_1225: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
