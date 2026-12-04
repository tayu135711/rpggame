/**
 * test/test_knowledge_trivia.js — 豆知識の整理 (2026/12/03 追加)
 * 症状: 豆知識バンク(89件)のうち41件が3文以上、3件が100文字超えで、
 *   専門用語(水分活性・浸透圧・マイコトキシン・スフェノパラタイン神経節痛など)が多く、
 *   子どもには分かりにくかった。栄養3件にはゲーム内の注釈文が混ざっていた。
 * 直し方: 書き直し対象を全て2文以内・100文字以内にし、専門用語をやさしい言葉に置き換えた。
 *   栄養の事実(何が何に効くか)とクイズの正解は変えていない。
 *   村の豆知識8件はもともと短く分かりやすかった(29〜44文字・2文以内)ので変更なし。
 * 実行方法: node test/test_knowledge_trivia.js
 * 重い処理なし。知識バンクを抜き出して動かし、あとはソースの静的チェック。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const kbSrc = fs.readFileSync(path.join(root, 'js', 'knowledge.ts'), 'utf8');
const villageSrc = fs.readFileSync(path.join(root, 'js', 'village-town.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

const bankLines = kbSrc.split('\n');
const bankStart = bankLines.findIndex((l) => l.includes('const KNOWLEDGE_BANK'));
const bankEnd = bankLines.findIndex((l, i) => i > bankStart && l === '];');
const bankCode = bankLines.slice(bankStart, bankEnd + 1).join('\n')
  .replace('const KNOWLEDGE_BANK: KnowledgeEntry[] = [', 'const KNOWLEDGE_BANK = [');
const KNOWLEDGE_BANK = new Function(bankCode + '\nreturn KNOWLEDGE_BANK;')();

function sentenceCount(text) {
  return text.split('。').filter((s) => s.trim().length > 0).length;
}

check('豆知識バンクが89件ある', KNOWLEDGE_BANK.length === 89, `件数=${KNOWLEDGE_BANK.length}`);

// ---------- 長さと文数 ----------
const over100 = KNOWLEDGE_BANK.filter((e) => e.content.length > 100);
check('豆知識の本文が全て100文字以内', over100.length === 0,
  over100.map((e) => `${e.id}(${e.content.length})`).join(', '));
const over2 = KNOWLEDGE_BANK.filter((e) => sentenceCount(e.content) > 2);
check('豆知識の本文が全て2文以内', over2.length === 0,
  over2.map((e) => `${e.id}(${sentenceCount(e.content)}文)`).join(', '));
const longQ = KNOWLEDGE_BANK.filter((e) => e.quizQuestion && e.quizQuestion.length > 100);
check('クイズの問題文が全て100文字以内', longQ.length === 0,
  longQ.map((e) => `${e.id}(${e.quizQuestion.length})`).join(', '));

// ---------- ローディングのヒントは特に短く ----------
// (栄養3件は分離の注釈が必要なため80文字まで許す。整理前は最長106文字)
const loadingTips = KNOWLEDGE_BANK.filter((e) => e.usageIdeas.includes('ロード画面tips'));
const longLoad = loadingTips.filter((e) => e.content.length > 80);
check('ローディングのヒントが全て80文字以内', longLoad.length === 0,
  longLoad.map((e) => `${e.id}(${e.content.length})`).join(', '));

// ---------- 分かりにくい専門用語が本文・問題文に残っていない ----------
const banned = ['水分活性', '浸透圧', 'マイコトキシン', 'スフェノパラタイン', 'アスペルギルス',
  'エンテロトキシン', '腸管出血性', '肝膵臓', '菌糸', 'pH', '低温障害', '理論上', '安全係数',
  'チルド追熟', 'バラ凍結', 'アリシン', '胞子', '結晶化', '表面積', 'デンプンの老化', 'ただし、ゲーム内の'];
const bannedHits = [];
KNOWLEDGE_BANK.forEach((e) => {
  banned.forEach((w) => {
    if (e.content.includes(w)) bannedHits.push(`${e.id} content: ${w}`);
    if (e.quizQuestion && e.quizQuestion.includes(w)) bannedHits.push(`${e.id} quizQuestion: ${w}`);
  });
});
check('専門用語が本文・問題文に残っていない', bannedHits.length === 0, bannedHits.join(', '));

// ---------- クイズの問題文に答えが漏れていない(出題プール全件) ----------
const pool = KNOWLEDGE_BANK.filter((e) => e.target && e.content && e.format === 'クイズ');
const leaked = [];
pool.forEach((e) => {
  const q = e.quizQuestion || e.content;
  const mainPart = e.target.split(/[(（]/)[0];
  if (q.includes(e.target) || q.includes(mainPart)) leaked.push(`${e.id}: Q=${q}`);
});
check('出題プールの問題文に答えが漏れていない', leaked.length === 0, leaked.join(', '));

// ---------- 栄養3件はゲーム内の分類と実在の病名を分離する注釈を残す ----------
// (2026/12/03 整理で注釈文を短くしたが、分離そのものは残す。test_suite.js も同じ方針)
const iron = KNOWLEDGE_BANK.find((e) => e.id === 'nutrition-iron-deficiency-anemia');
const vitC = KNOWLEDGE_BANK.find((e) => e.id === 'nutrition-vitamin-c-scurvy');
const vitD = KNOWLEDGE_BANK.find((e) => e.id === 'nutrition-vitamin-d-rickets');
check('鉄の豆知識に「ミネラルは鉄だけじゃない」の注釈がある',
  !!iron && iron.content.includes('ゲームの「ミネラル」は鉄だけじゃない'));
check('ビタミンCの豆知識に「ビタミンはビタミンCだけじゃない」の注釈がある',
  !!vitC && vitC.content.includes('ゲームの「ビタミン」はビタミンCだけじゃない'));
check('ビタミンDの豆知識に「ゲームの栄養だけで病気を決めない」の注釈がある',
  !!vitD && vitD.content.includes('ゲームの栄養だけで病気は決められない'));

// ---------- 村の豆知識8件 ----------
const tipsMatch = villageSrc.match(/const VILLAGE_NUTRITION_TIPS: string\[\] = \[([\s\S]*?)\];/);
const tips = tipsMatch ? (tipsMatch[1].match(/'([^']+)'/g) || []).map((s) => s.replace(/'/g, '')) : [];
check('村の豆知識が8件ある', tips.length === 8, `件数=${tips.length}`);
const longTips = tips.filter((t) => t.length > 50 || sentenceCount(t) > 2);
check('村の豆知識が全て50文字以内・2文以内', longTips.length === 0, longTips.join(', '));
const answersMatch = villageSrc.match(/const VILLAGE_NUTRITION_QUIZ_ANSWERS: string\[\] = \[([\s\S]*?)\];/);
const answers = answersMatch ? (answersMatch[1].match(/'([^']+)'/g) || []).map((s) => s.replace(/'/g, '')) : [];
check('村の豆知識とクイズの正解が8件ずつ対応している', tips.length === 8 && answers.length === 8);
// 1〜5件目は本文に栄養の名前そのものが入っている(正解と対応)
const nutrientMatch = [0, 1, 2, 3, 4].every((i) => tips[i].includes(answers[i]));
check('村の豆知識1〜5件目は本文に正解の栄養名が入っている', nutrientMatch);
check('村の豆知識7件目は冷蔵庫の話で正解は「冷蔵庫での保存」',
  tips[6].includes('冷蔵庫') && answers[6] === '冷蔵庫での保存');
check('村の豆知識8件目は手洗いの話で正解は「手洗い」',
  tips[7].includes('手を洗おう') && answers[7] === '手洗い');

console.log(failed === 0 ? '豆知識の整理: all passed' : `豆知識の整理: ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
