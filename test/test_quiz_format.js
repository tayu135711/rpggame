/**
 * test/test_quiz_format.js — 豆知識・学びの回廊の「?形式」化 (2026/12/03 zip co 追加、案A+B+C)
 * 症状: ①回廊とダイヤショップのクイズは形はクイズだが問題文が「。」の説明文で、
 *   「この説明は、何についての話?」という問いかけが画面に出ていなかった。
 *   ②村の掲示板と村人の栄養の豆知識8件はクイズではなく文章の表示だけだった。
 *   ③quizQuestion を持つ8件が format が「クイズ」でないため出題プールに入らず、死んだデータになっていた。
 * 直し方(A): 回廊・ショップのクイズ表示に問いかけ行を常時表示する(表示だけの追加)。
 * 直し方(B): 村の掲示板だけ栄養クイズ化する(本文をヒントに3択で栄養の種類を選ぶ)。
 *   村人の会話は今まで通り文章のまま。おまつりの掲示板(ステージ1・未クリア時)も文章のまま。
 * 直し方(C): 死んだ8件の format を「クイズ」にして出題プールに入れる。
 *   入れる前に8件それぞれ問題文に正解が含まれていないことを確認済み(答え漏れなし)。
 * 実行方法: node test/test_quiz_format.js
 * 重い処理なし。jsdom / rolldown は使わない。知識バンクと出題関数を抜き出して動かし、
 * あとはソースの静的チェック。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const kbSrc = fs.readFileSync(path.join(root, 'js', 'knowledge.ts'), 'utf8');
const corridorSrc = fs.readFileSync(path.join(root, 'js', 'island-corridor.ts'), 'utf8');
const shopSrc = fs.readFileSync(path.join(root, 'js', 'island-shop.ts'), 'utf8');
const villageSrc = fs.readFileSync(path.join(root, 'js', 'village-town.ts'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- 知識バンクと出題関数を抜き出して動かす ----------
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

const bankLines = kbSrc.split('\n');
const bankStart = bankLines.findIndex((l) => l.includes('const KNOWLEDGE_BANK'));
const bankEnd = bankLines.findIndex((l, i) => i > bankStart && l === '];');
const bankCode = bankLines.slice(bankStart, bankEnd + 1).join('\n')
  .replace('const KNOWLEDGE_BANK: KnowledgeEntry[] = [', 'const KNOWLEDGE_BANK = [');

const quizFnSrc = extractFunction(kbSrc, 'function getRandomQuizQuestion(');
check('getRandomQuizQuestion が見つかる', !!quizFnSrc);
const quizFnCode = (quizFnSrc || '')
  .replace('function getRandomQuizQuestion(excludeTitles: Set<string> | null = null): QuizQuestion | null {', 'function getRandomQuizQuestion(excludeTitles = null) {')
  .replace(/\]!/g, ']');

const getRandomQuizQuestion = new Function(
  bankCode + '\n' + quizFnCode + '\nreturn getRandomQuizQuestion;',
)();
const KNOWLEDGE_BANK = new Function(bankCode + '\nreturn KNOWLEDGE_BANK;')();

// ---------- 案A: 回廊・ショップの問いかけ行 ----------
check('問いかけ行の文言が「この説明は、何についての話でしょう?」', corridorSrc.includes("const QUIZ_QUESTION_PROMPT = 'この説明は、何についての話でしょう？';"));
check('回廊のクイズ表示が問いかけ行つきのHTMLを出す', corridorSrc.includes('qEl.innerHTML      = quizQuestionHtml(quiz.question);'));
check('ショップのクイズ表示が問いかけ行つきのHTMLを出す', shopSrc.includes('quizQuestionHtml(quiz.question)'));
check('回廊の先頭コメントが「4択クイズ」になっている(実態と一致)', corridorSrc.includes('鳥居ごとに4択クイズに挑戦する'));
check('問いかけ行の見せ方が共通の関数になっている', corridorSrc.includes('function quizQuestionHtml(question: string)'));

// ---------- 案B: 村の掲示板の栄養クイズ ----------
const answersMatch = villageSrc.match(/const VILLAGE_NUTRITION_QUIZ_ANSWERS: string\[\] = \[([\s\S]*?)\];/);
const answers = answersMatch ? (answersMatch[1].match(/'([^']+)'/g) || []).map((s) => s.replace(/'/g, '')) : [];
check('掲示板クイズの正解が8件ある(豆知識8件と対応)', answers.length === 8, `件数=${answers.length}`);
check('掲示板クイズの正解に5つの栄養の種類が入っている',
  ['たんぱく質', '炭水化物', '脂質', 'ビタミン', 'ミネラル'].every((n) => answers.includes(n)));
check('掲示板クイズの関数がある', villageSrc.includes('function vtOpenBoardNutritionQuiz()'));
check('掲示板クイズは3択(正解+他の正解から2つ)', villageSrc.includes('const options = [answer, others[0]!, others[1]!];'));
check('掲示板クイズの選択肢は8件の正解の中からのみ組む', villageSrc.includes('VILLAGE_NUTRITION_QUIZ_ANSWERS.filter((_a, i) => i !== idx)'));
check('掲示板クイズの答え合わせで豆知識の本文を出す', villageSrc.includes('quizContentHtml(tip)'));
check('掲示板クイズは回廊のクイズモーダルを流用する', villageSrc.includes("document.getElementById('shrine-quiz-modal')"));
check('掲示板を読むと会話のあとに栄養クイズが開く', villageSrc.includes("]), () => { if (typeof vtOpenBoardNutritionQuiz === 'function') vtOpenBoardNutritionQuiz(); });"));
check('掲示板の会話の中に豆知識の文章表示はもう無い(残る vtNextBoardTip は定義とおまつりの掲示板だけ)',
  (villageSrc.match(/vtNextBoardTip/g) || []).length === 2, `出現=${(villageSrc.match(/vtNextBoardTip/g) || []).length}回`);
check('村人の会話は今まで通り文章のまま', villageSrc.includes("return `そうそう、${tip}`;"));
check('おまつりの掲示板(ステージ1・未クリア時)は文章のまま', villageSrc.includes("vtFestivalDialogue('かんばん', ['ステージ1をクリアしたら、収穫祭の準備が始まるみたい。', vtNextBoardTip()]);"));

// ---------- 案C: 死んだ quizQuestion 8件を出題プールに入れる ----------
const deadEight = ['choco-bloom', 'grape-bloom', 'strawberry-slime-no-ripening', 'melon-ripening',
  'pineapple-ripening', 'dango-starch-aging', 'dango-starch-aging-2', 'yokan-survival'];
const pool = KNOWLEDGE_BANK.filter((e) => e.target && e.content && e.format === 'クイズ');
check('出題プールが19件から27件に増えている', pool.length === 27, `件数=${pool.length}`);
deadEight.forEach((id) => {
  const entry = KNOWLEDGE_BANK.find((e) => e.id === id);
  check(`${id} が出題プールに入っている`, !!entry && entry.format === 'クイズ' && pool.includes(entry));
  const q = (entry && entry.quizQuestion) || '';
  const target = (entry && entry.target) || '';
  // 答え漏れ: 問題文に正解(target)全体も、その主要部分も含まれていないこと
  const mainPart = target.split(/[(（]/)[0];
  check(`${id} の問題文に答えが含まれていない`, q.length > 0 && !q.includes(target) && !q.includes(mainPart), `Q=${q}`);
});
// 出題が実際に回ること(4択・正解を含む・重複なし)
let quizOk = true;
for (let i = 0; i < 30; i++) {
  const q = getRandomQuizQuestion();
  if (!q || q.options.length !== 4 || !q.options.includes(q.correctAnswer) || new Set(q.options).size !== 4) { quizOk = false; break; }
}
check('出題が4択で正解を含み重複がない', quizOk);

// ---------- 新しいCSSに #hex の直書きが無い ----------
const promptCss = (cssSrc.match(/\.quiz-prompt \{[\s\S]*?\}/) || [''])[0];
check('問いかけ行のCSSがある', promptCss.length > 0);
check('新しいCSSに #hex の直書きが無い', !/#[0-9a-fA-F]{3,8}\b/.test(promptCss), promptCss.slice(0, 200));

console.log(failed === 0 ? '豆知識・回廊の?形式化: all passed' : `豆知識・回廊の?形式化: ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
