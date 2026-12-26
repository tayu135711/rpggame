/**
 * test/test_quiz_format.js — 豆知識・学びの回廊の「?形式」化 (2026/12/03 zip co 追加、案A+B+C)
 * 2026/12/09 変更(実機指摘): ①問題文が説明文+「この説明は、何についての話でしょう？」の
 *   問いかけ行では「？形式」になっていない、②答えと選択肢にゲームのキャラ名
 *   (チョコドロップ等)が入っている、という指摘で作り直した。
 * 直し方(A): 問題文そのものを現実の食べ物・栄養・保存を直接聞く「？」で終わる文にし、
 *   問いかけ行は廃止する。正解は quizAnswer(現実の言葉)、間違い選択肢は
 *   quizDistractors(正解と同じ仲間の現実の食べ物など3つ)を使う。
 *   target(キャラ名のことがある図鑑照合キー)はクイズに出さない。
 * 直し方(B): 村の掲示板の栄養クイズも、豆知識本文ではなく直接聞く問題文にする。
 * 直し方(C): 仲良し2人組のクイズ(ステージ3・14・イベント102)とタケオの確認クイズも、
 *   ゲームのキャラや数値ではなく現実の食べ物の話にする。
 * 実行方法: node test/test_quiz_format.js
 * 重い処理なし。jsdom / rolldown は使わない。知識バンクと出題関数を抜き出して動かし、
 * あとはソースの静的チェック。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const kbSrc = fs.readFileSync(path.join(root, 'js', 'knowledge.ts'), 'utf8').replace(/\r\n/g, '\n');
const corridorSrc = fs.readFileSync(path.join(root, 'js', 'island-corridor.ts'), 'utf8').replace(/\r\n/g, '\n');
const shopSrc = fs.readFileSync(path.join(root, 'js', 'island-shop.ts'), 'utf8').replace(/\r\n/g, '\n');
const villageSrc = fs.readFileSync(path.join(root, 'js', 'village-town.ts'), 'utf8').replace(/\r\n/g, '\n');
const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');
const storySrc = fs.readFileSync(path.join(root, 'js', 'story.ts'), 'utf8').replace(/\r\n/g, '\n');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8').replace(/\r\n/g, '\n');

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
  .replace(/\]!/g, ']')
  .replace(/\.quizDistractors!/g, '.quizDistractors')
  .replace(/\.quizAnswer!/g, '.quizAnswer')
  .replace(/\.quizHint!/g, '.quizHint')
  .replace(/\.quizQuestion!/g, '.quizQuestion');

const getRandomQuizQuestion = new Function(
  bankCode + '\n' + quizFnCode + '\nreturn getRandomQuizQuestion;',
)();
const KNOWLEDGE_BANK = new Function(bankCode + '\nreturn KNOWLEDGE_BANK;')();

// ---------- 案A: 問題文そのものが「？」形式(問いかけ行なし) ----------
check('問いかけ行の定数と表示が無い', !corridorSrc.includes('const QUIZ_QUESTION_PROMPT') && !corridorSrc.includes('quiz-prompt'));
check('回廊のクイズ表示が問題文のHTMLを出す', corridorSrc.includes('qEl.innerHTML      = quizQuestionHtml(quiz.question);'));
check('ショップのクイズ表示が問題文のHTMLを出す', shopSrc.includes('quizQuestionHtml(quiz.question)'));
check('回廊の先頭コメントが「4択クイズ」になっている(実態と一致)', corridorSrc.includes('鳥居ごとに4択クイズに挑戦する'));
check('問題文の見せ方が共通の関数になっている', corridorSrc.includes('function quizQuestionHtml(question: string)'));

// ---------- 案B: 村の掲示板の栄養クイズ ----------
const answersMatch = villageSrc.match(/const VILLAGE_NUTRITION_QUIZ_ANSWERS: string\[\] = \[([\s\S]*?)\];/);
const answers = answersMatch ? (answersMatch[1].match(/'([^']+)'/g) || []).map((s) => s.replace(/'/g, '')) : [];
check('掲示板クイズの正解が8件ある(豆知識8件と対応)', answers.length === 8, `件数=${answers.length}`);
check('掲示板クイズの正解に5つの栄養の種類が入っている',
  ['たんぱく質', '炭水化物', '脂質', 'ビタミン', 'ミネラル'].every((n) => answers.includes(n)));
check('掲示板クイズの関数がある', villageSrc.includes('function vtOpenBoardNutritionQuiz()'));
const boardQMatch = villageSrc.match(/const VILLAGE_NUTRITION_QUIZ_QUESTIONS: string\[\] = \[([\s\S]*?)\];/);
const boardQuestions = boardQMatch ? (boardQMatch[1].match(/'([^']+)'/g) || []).map((x) => x.replace(/'/g, '')) : [];
check('掲示板クイズの問題文が8件ある', boardQuestions.length === 8, `件数=${boardQuestions.length}`);
check('掲示板クイズの問題文が全て「？」で終わる', boardQuestions.length === 8 && boardQuestions.every((q) => q.endsWith('？')));
check('掲示板クイズは豆知識本文ではなく問題文を出す', villageSrc.includes('VILLAGE_NUTRITION_QUIZ_QUESTIONS[idx]') && !villageSrc.includes('この豆知識は、何についての話でしょう？'));
check('掲示板クイズは3択(正解+間違い2つ。専用選択肢がある問題はそちらを使う)', villageSrc.includes('const options = [answer, wrongs[0]!, wrongs[1]!];') && villageSrc.includes('VILLAGE_NUTRITION_QUIZ_DISTRACTORS[idx]'));
check('掲示板クイズの選択肢は8件の正解の中からのみ組む', villageSrc.includes('VILLAGE_NUTRITION_QUIZ_ANSWERS.filter((_a, i) => i !== idx)'));
check('掲示板クイズの答え合わせで豆知識の本文を出す', villageSrc.includes('quizContentHtml(tip)'));
check('掲示板クイズは回廊のクイズモーダルを流用する', villageSrc.includes("document.getElementById('shrine-quiz-modal')"));
// 周DG: 会話中にセーブが置き換わったらクイズを開かない照合つきで、
// 同じ冒険のままなら会話のあとに栄養クイズが開く
check('掲示板を読むと会話のあとに栄養クイズが開く',
  villageSrc.includes('storyFlags !== boardStoryFlags')
  && villageSrc.includes("if (typeof vtOpenBoardNutritionQuiz === 'function') vtOpenBoardNutritionQuiz();"));
check('掲示板の会話の中に豆知識の文章表示はもう無い(残る vtNextBoardTip は定義とおまつりの掲示板だけ)',
  (villageSrc.match(/vtNextBoardTip/g) || []).length === 2, `出現=${(villageSrc.match(/vtNextBoardTip/g) || []).length}回`);
check('村人の会話は今まで通り文章のまま', villageSrc.includes("return `そうそう、${tip}`;"));
check('おまつりの掲示板(ステージ1・未クリア時)は文章のまま', villageSrc.includes("vtFestivalDialogue('かんばん', ['ステージ1をクリアしたら、収穫祭の準備が始まるみたい。', vtNextBoardTip()]);"));

// ---------- 案C: 死んだ quizQuestion 8件を出題プールに入れる ----------
const deadEight = ['choco-bloom', 'grape-bloom', 'strawberry-slime-no-ripening', 'coconut-shell',
  'pineapple-ripening', 'dango-starch-aging', 'dango-starch-aging-2', 'yokan-survival'];
const pool = KNOWLEDGE_BANK.filter((e) => e.format === 'クイズ' && e.quizQuestion && e.quizAnswer && e.quizDistractors);
check('出題プールが85件ある', pool.length === 85, `件数=${pool.length}`);
const monsterNames = new Set(KNOWLEDGE_BANK.filter((e) => e.category === 'モンスター別').map((e) => e.target));
pool.forEach((entry) => {
  check(`${entry.id} の問題文が「？」で終わる`, entry.quizQuestion.endsWith('？'), `Q=${entry.quizQuestion}`);
  check(`${entry.id} の正解がゲームのキャラ名でない`, !monsterNames.has(entry.quizAnswer), `A=${entry.quizAnswer}`);
  check(`${entry.id} の間違い選択肢が3つでキャラ名を含まない`,
    entry.quizDistractors.length === 3 && entry.quizDistractors.every((d) => !monsterNames.has(d) && d !== entry.quizAnswer),
    `D=${entry.quizDistractors.join('/')}`);
  check(`${entry.id} の問題文に正解がそのまま含まれていない`, !entry.quizQuestion.includes(entry.quizAnswer), `Q=${entry.quizQuestion}`);
  // 2026/12/16 追加(要望): ヒントボタン用に全問へヒントを用意し、答えそのものは漏らさない
  check(`${entry.id} のヒントがある`, !!entry.quizHint && entry.quizHint.length > 0, `H=${entry.quizHint}`);
  check(`${entry.id} のヒントに正解がそのまま含まれていない`,
    !!entry.quizHint && !entry.quizHint.includes(entry.quizAnswer), `H=${entry.quizHint} A=${entry.quizAnswer}`);
});
deadEight.forEach((id) => {
  const entry = KNOWLEDGE_BANK.find((e) => e.id === id);
  check(`${id} が出題プールに入っている`, !!entry && pool.includes(entry));
});
// 出題が実際に回ること(4択・正解を含む・重複なし)
let quizOk = true;
for (let i = 0; i < 30; i++) {
  const q = getRandomQuizQuestion();
  if (!q || q.options.length !== 4 || !q.options.includes(q.correctAnswer) || new Set(q.options).size !== 4) { quizOk = false; break; }
}
check('出題が4択で正解を含み重複がない', quizOk);
// 2026/12/16 追加(要望): 出題結果にヒントが付いてくること(ヒントボタン用)
let hintOk = true;
for (let i = 0; i < 30; i++) {
  const q = getRandomQuizQuestion();
  if (!q || !q.hint || q.hint.includes(q.correctAnswer)) { hintOk = false; break; }
}
check('出題にヒントが付き、答えそのものが漏れていない', hintOk);
check('回廊のクイズにヒントボタンの配線がある',
  corridorSrc.includes("document.getElementById('btn-shrine-quiz-hint')") &&
  corridorSrc.includes('hintEl.textContent = `ヒント：${quiz.hint}`;'));
check('掲示板クイズではヒントボタンを出さない', villageSrc.includes("document.getElementById('btn-shrine-quiz-hint')"));
// 出題結果の選択肢・正解にゲームのキャラ名が混ざらないこと(全問を引くまで回す)
const seenAnswers = new Set();
let noMonsterOption = true;
for (let i = 0; i < 3000 && seenAnswers.size < pool.length; i++) {
  const q = getRandomQuizQuestion();
  if (!q) { noMonsterOption = false; break; }
  seenAnswers.add(q.correctAnswer);
  if (!q.question.endsWith('？') || q.options.some((o) => monsterNames.has(o))) { noMonsterOption = false; break; }
}
check('出題の選択肢と正解にゲームのキャラ名が混ざらない', noMonsterOption);
check('全問が出題されうる', seenAnswers.size === pool.length, `引けた=${seenAnswers.size}/${pool.length}`);

// ---------- 案C2: 会話内クイズも現実の食べ物の話 ----------
check('ステージ3のクイズが果物の追熟の話', mazeSrc.includes("prompt: 'とったあとに甘くならない果物の組み合わせは、どれでしょう？'") && !mazeSrc.includes('酸味は 何%だっけ'));
check('ステージ14のクイズがソフトクリームの安全の話', mazeSrc.includes("prompt: 'ソフトクリームが常温で溶けてしまったら、どうするのが安全でしょう？'"));
check('イベント102のクイズが缶づめの期限の話', mazeSrc.includes("prompt: '缶づめの賞味期限は、何の目安でしょう？'") && !mazeSrc.includes('缶づめ兵の 中身は なに？'));
check('タケオの確認クイズが現実の食べ物の栄養の話', storySrc.includes("choicePrompt: '甘いお菓子に不足しがちな栄養は、どっちだと思う？'"));

// ---------- 2026/12/09 難しさ点検: 紛らわしすぎ・簡単すぎの是正 ----------
const byAnswer = (a) => pool.find((e) => e.quizAnswer === a);
check('ぶどうの選択肢にりんごが無い(りんごも果粉があり紛らわしい)', !byAnswer('ぶどう').quizDistractors.includes('りんご'));
check('ココナッツとパイナップルの問題文が同じ書き出しでない(答えが透けない)',
  byAnswer('ココナッツ').quizQuestion.split('。')[0] !== byAnswer('パイナップル').quizQuestion.split('。')[0]);
check('はなみ団子の問題文に三色の手がかりがある', byAnswer('はなみ団子').quizQuestion.includes('三色'));
check('冷蔵庫の選択肢が冷やす家電でそろっている(電子レンジ・オーブンを含まない)',
  !byAnswer('冷蔵庫').quizDistractors.some((d) => d === '電子レンジ' || d === 'オーブン'));
check('掲示板「バランスのよい食事」に専用の間違い選択肢がある',
  villageSrc.includes('VILLAGE_NUTRITION_QUIZ_DISTRACTORS') && villageSrc.includes("'主食だけの食事'") && villageSrc.includes("'好きなものだけの食事'"));
check('掲示板のビタミンの問題文にミネラルと区別できる手がかりがある', villageSrc.includes('不足すると肌や歯ぐきの調子が悪くなる栄養はどれでしょう？'));
check('ステージ3の会話が答えを直接言っていない', !mazeSrc.includes('とったあとは甘くならぬ'));
check('ステージ14に判断が割れる選択肢がある', mazeSrc.includes("label: '溶けた部分だけ捨てて食べる'") && !mazeSrc.includes("label: '温めて食べる'"));

// ---------- 2026/12/09 答え合わせの整備: 本文が正解の名前を出す ----------
pool.forEach((entry) => {
  const parts = entry.quizAnswer.split('・');
  check(`${entry.id} の答え合わせ本文が正解の名前を出している`,
    parts.every((part) => entry.content.includes(part)), `A=${entry.quizAnswer} 本文=${entry.content}`);
});
const tipsMatch = villageSrc.match(/const VILLAGE_NUTRITION_TIPS: string\[\] = \[([\s\S]*?)\];/);
const tips = tipsMatch ? (tipsMatch[1].match(/'([^']+)'/g) || []).map((x) => x.replace(/'/g, '')) : [];
check('掲示板の豆知識本文が8件ある', tips.length === 8, `件数=${tips.length}`);
check('掲示板ビタミンの答え合わせが問題文の手がかり(肌や歯ぐき)に触れている', (tips[3] || '').includes('肌や歯ぐき'));
check('掲示板バランスの答え合わせが正解の名前を出している', (tips[5] || '').includes('バランスのよい食事'));
check('タケオ確認クイズの問いかけに台本IDがある(録音済み)', storySrc.includes("voice: 'takeo_151'"));
check('選択肢の問いかけ表示で台本IDのボイスを再生する', storySrc.includes('dialogueCurrentVoiceId = (typeof line.voice'));

// ---------- CSS: 問いかけ行は廃止、問題文を強調 ----------
check('問いかけ行のCSSが無い', !cssSrc.includes('.quiz-prompt'));
const questionCss = (cssSrc.match(/\.quiz-question-text \{[^}]*\}/) || [''])[0];
check('問題文のCSSがある', questionCss.length > 0);
check('問題文のCSSに #hex の直書きが無い', !/#[0-9a-fA-F]{3,8}\b/.test(questionCss), questionCss.slice(0, 200));

console.log(failed === 0 ? '豆知識・回廊の?形式化: all passed' : `豆知識・回廊の?形式化: ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
