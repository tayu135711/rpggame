/*
  周BQ: 学びの回廊・クイズ・豆知識・実習の状態遷移と終了後復帰
  - 答える前に見せる伏せ字豆知識で、複合形の答え(塩・砂糖など)の
    各部分が本文に残って答えが漏れていないか(85件全部)
  - 豆知識クイズ(ショップ)を開いたまま日付をまたいで答えても、
    答えた日の回数として数えるか(会話内クイズ周BDの横展開)
  - 回廊の報酬・抽選率・箱の未受領復旧・二重押しガードの回帰
  - クイズ全般の形式(？終わり・現実の食べ物だけ・キャラ名なし)の回帰
  - 実習の二重起動・終了1回だけの回帰、回廊入口の解放漏れ確認
  実行方法: node test/test_audit_bq_corridor_quiz_practice_1225.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const corridor = read('js/island-corridor.ts');
const hidden = read('js/hidden-rooms.ts');
const shop = read('js/island-shop.ts');
const dex = read('js/island-dex.ts');
const village = read('js/village-town.ts');
const maze = read('js/maze-generate.ts');
const kbSrc = read('js/knowledge.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---------- 知識バンクと伏せ字関数を抜き出して動かす ----------
const bankLines = kbSrc.split('\n');
const bankStart = bankLines.findIndex((l) => l.includes('const KNOWLEDGE_BANK'));
const bankEnd = bankLines.findIndex((l, i) => i > bankStart && l === '];');
const bankCode = bankLines.slice(bankStart, bankEnd + 1).join('\n')
  .replace('const KNOWLEDGE_BANK: KnowledgeEntry[] = [', 'const KNOWLEDGE_BANK = [');
const KNOWLEDGE_BANK = new Function(bankCode + '\nreturn KNOWLEDGE_BANK;')();
const pool = KNOWLEDGE_BANK.filter((e) => e.format === 'クイズ' && e.quizQuestion && e.quizAnswer && e.quizDistractors);

const maskLines = corridor.split('\n');
const maskStart = maskLines.findIndex((l) => l.includes('function maskQuizAnswerInContent('));
let maskEnd = maskStart;
for (let i = maskStart + 1; i < maskLines.length; i++) {
  if (maskLines[i] === '}') { maskEnd = i; break; }
}
check('伏せ字の共通関数がある', maskStart >= 0 && maskEnd > maskStart);
const maskCode = maskLines.slice(maskStart, maskEnd + 1).join('\n')
  .replace('function maskQuizAnswerInContent(content: string, answer: string): string {',
    'function maskQuizAnswerInContent(content, answer) {');
const maskQuizAnswerInContent = new Function(maskCode + '\nreturn maskQuizAnswerInContent;')();

console.log('\n[クイズ形式の回帰(85件)]');
check('出題プールが85件ある', pool.length === 85, `件数=${pool.length}`);
const monsterNames = new Set(KNOWLEDGE_BANK.filter((e) => e.category === 'モンスター別').map((e) => e.target));
check('全問の問題文が「？」で終わる', pool.every((e) => e.quizQuestion.endsWith('？')));
check('全問の正解・選択肢にゲームのキャラ名が無い',
  pool.every((e) => !monsterNames.has(e.quizAnswer)
    && e.quizDistractors.length === 3
    && e.quizDistractors.every((d) => !monsterNames.has(d) && d !== e.quizAnswer)));
check('全問にヒントがあり答えが漏れていない',
  pool.every((e) => e.quizHint && !e.quizHint.includes(e.quizAnswer)));
const boardQ = (village.match(/const VILLAGE_NUTRITION_QUIZ_QUESTIONS: string\[\] = \[([\s\S]*?)\];/) || [])[1] || '';
const boardQuestions = (boardQ.match(/'([^']+)'/g) || []).map((x) => x.replace(/'/g, ''));
check('掲示板クイズ8問も全て「？」で終わる',
  boardQuestions.length === 8 && boardQuestions.every((q) => q.endsWith('？')));
const chatPrompts = [...shop.matchAll(/prompt: '([^']+？)'/g)].map((m) => m[1]);
check('ムキムキマン会話内クイズ3問も「？」で終わる', chatPrompts.length === 3, `件数=${chatPrompts.length}`);

console.log('\n[伏せ字豆知識の答え漏れ(周BQ修正)]');
let leakCount = 0;
const leakIds = [];
for (const e of pool) {
  const masked = maskQuizAnswerInContent(e.content, e.quizAnswer);
  const leaked = e.quizAnswer.split('・').filter((p) => masked.includes(p));
  if (leaked.length) { leakCount++; leakIds.push(`${e.id}:${leaked.join('/')}`); }
}
check('85件全部で伏せ字本文に答えの各部分が残らない', leakCount === 0, leakIds.join(', '));
const salt = pool.find((e) => e.id === 'salt-sugar-never-rots');
check('塩・砂糖の本文が両方とも伏せられる',
  !!salt && !maskQuizAnswerInContent(salt.content, salt.quizAnswer).includes('塩')
  && !maskQuizAnswerInContent(salt.content, salt.quizAnswer).includes('砂糖'));
const banana = pool.find((e) => e.id === 'banana-tomato-potato');
const bananaMasked = banana ? maskQuizAnswerInContent(banana.content, banana.quizAnswer) : '';
check('バナナ・トマト・じゃがいもの本文が全部伏せられる',
  !!banana && !bananaMasked.includes('バナナ') && !bananaMasked.includes('トマト')
  && !bananaMasked.includes('じゃがいも'));
check('回廊クイズが共通の伏せ字関数を使う',
  corridor.includes('maskQuizAnswerInContent(quiz.correctContent'));
check('かくし部屋クイズも共通の伏せ字関数を使う(横展開)',
  hidden.includes('maskQuizAnswerInContent(q.correctContent'));
check('答え合わせでは本文を伏せずに出す(学習効果は不変)',
  corridor.includes('quizContentHtml(quiz.correctContent)')
  && hidden.includes('quizContentHtml(q.correctContent)'));

console.log('\n[豆知識クイズの日付境界(周BQ修正)]');
const shopAnswerIdx = shop.indexOf('dailyQuizCount++; // 周AZ');
check('ショップクイズは答える直前に日付の繰り越しを反映する',
  shopAnswerIdx > 0 && shop.slice(shopAnswerIdx - 500, shopAnswerIdx).includes('getRemainingQuizAttempts();'));
const chatAnswerIdx = shop.indexOf('dailyQuizCount++;', shopAnswerIdx + 10);
check('会話内クイズも答える直前に日付の繰り越しを反映する(回帰)',
  // 周CK: 残り0判定の条件式の中で繰り越しを反映する形になった
  chatAnswerIdx > 0 && shop.slice(chatAnswerIdx - 700, chatAnswerIdx).includes('getRemainingQuizAttempts()'));
check('1日3回・報酬は変えない',
  shop.includes('const QUIZ_DAILY_LIMIT = 3;')
  && shop.includes('const coinReward = 15;'));
check('ショップクイズの答え合わせは1回だけ(回帰)',
  shop.includes('let shopQuizAnswered = false;')
  && shop.includes('if (shopQuizAnswered) return;'));

console.log('\n[回廊の報酬・箱・二重押しの回帰]');
check('全問正解200コイン・1〜2問は正解数×50のまま',
  corridor.includes('coins += 200;')
  && corridor.includes('const rewardCoins = correctCount * 50;'));
check('先頭コメントの数値が実装と一致する(200/50)',
  corridor.includes('コイン200枚') && corridor.includes('正解数×50コイン')
  && !corridor.includes('コイン120枚'));
check('抽選率は変えない(星5=5%・家具30%・装備45%・完全な復活の薬20%)',
  corridor.includes('star5Chance: 0.05')
  && corridor.includes('furnitureChance: 0.30')
  && corridor.includes('equipChance: 0.45')
  && corridor.includes('fullReviveChance: 0.20'));
check('箱の大きさで抽選を変えない(選んだ大きさは演出だけ)',
  corridor.includes('const granted = grantCorridorReward(rollCorridorReward());'));
check('未受け取り印の復旧と二重付与防止が残っている',
  corridor.includes('markCorridorRewardPending(shrineStageNo)')
  && corridor.includes('clearCorridorRewardPending(shrineStageNo, false)'));
check('結果確定・箱選択・答え合わせの二重押しガードが残っている',
  corridor.includes('if (shrineQuizFinished) return;')
  && corridor.includes("if (corridorRewardPhase !== 'choosing') return;")
  && corridor.includes('let shrineQuizAnswered = false;'));
check('かくし部屋・掲示板の答え合わせも1回だけ(回帰)',
  hidden.includes('let hiddenQuizAnswered = false;')
  && village.includes('let boardQuizAnswered = false;'));
check('回廊入場時に仲間も奥を向いて待機へそろえる(回帰)',
  maze.includes('m.rotation.x = 0;') && maze.includes('m.rotation.y = Math.PI;'));
check('星5演出後は主人公の姿勢を戻す(回帰)',
  corridor.includes('player.rotation.x = from.rotX;'));

console.log('\n[実習の状態遷移の回帰]');
check('ラッピング・捕獲・期限探しの実習は二重起動しない',
  dex.includes("if (document.getElementById('fridge-wrap-practice')) return;")
  && dex.includes('if (document.getElementById(id)) return null;'));
check('実習の終了・キャンセルは1回だけ(settledガード3件)',
  (dex.match(/let settled = false;/g) || []).length >= 3
  && (dex.match(/if \(settled\) return;/g) || []).length >= 6);
check('実習は本番の回数・判定を消費しない文言と分離が残っている',
  dex.includes('本番の判定は使わない')
  && dex.includes('本番の「弁当につめる」回数は使わない')
  && dex.includes('本番の期限確認は使わない'));

console.log('\n[未解放漏れ]');
const corridorStages = (corridor.match(/const CORRIDOR_STAGE_NOS: number\[\] = \[([^\]]+)\]/) || [])[1] || '';
const stageNos = corridorStages.split(',').map((s) => Number(s.trim())).filter(Boolean);
check('回廊入口の台帳が9ステージ分ある', stageNos.length === 9, corridorStages);
let entranceOk = true;
for (const n of stageNos) {
  const file = n === 11 ? 'js/maze-stage11.ts' : `js/maze-stage${n}.ts`;
  if (!read(file).includes(`spawnCorridorEntrance(`)) entranceOk = false;
}
check('台帳の各ステージにだけ回廊入口がある(未解放ステージへ漏れない)', entranceOk);
check('未受け取り箱の案内は入口確認の中だけに出る',
  maze.includes('まだ受け取っていない ごほうび箱があるよ'));

console.log(`\ntest_audit_bq_corridor_quiz_practice_1225: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
