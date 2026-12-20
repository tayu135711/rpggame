/*
  会話選択肢パイロット (2026/12/05) の回帰テスト
   ・表示は会話ボックス内 (#dialogue-choice-area)。2026/12/07 に中央モーダル
     (#shrine-quiz-modal) 流用から移した。直前のセリフが文脈として残ること、
     中央モーダルが出ないことも検証する。
   ・基盤: STORY会話の途中に選択肢行を差し込む拡張(DialogueLine の choice 行)。
     選ぶまで advanceDialogue は進まず、選んだ行がキューの先頭に差し込まれ、
     onComplete は分岐後も必ず1回だけ呼ばれる。
   ・パイロット5か所のデータ検証(3トーンの順序・クイズの正解印・反応行)と、
     全分岐を通す実動チェック(①②③は実データで全トーン/正解・不正解を通す)。
   ・⑤ムキムキマンは island-shop.ts のソース検証(状態・回数・報酬の配線)。
   ・旧セーブ互換: セーブ形式に必須項目を足していないこと、静的データに
     実行時関数(onChoose)が混ざっていないこと。
  実DOM(jsdom + 本物の index.html)に story.ts を読み込んで動かす。
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
const document = window.document;

window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.matchMedia = (query) => ({
  matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => false,
});
// 会話の文字送りを即時表示にする(テストを決定的にするため)
window.getTextSpeedScale = () => 0;

const loadErrors = [];
for (const relPath of ['js/story.ts']) {
  const fullPath = path.join(repoRoot, relPath);
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  try { jsCode = transformSync(fullPath, rawCode).code; }
  catch (e) { loadErrors.push(`${relPath}: transpile失敗 ${e.message}`); continue; }
  try {
    const scriptEl = document.createElement('script');
    scriptEl.textContent = jsCode;
    document.head.appendChild(scriptEl);
  } catch (err) {
    loadErrors.push(`${relPath}: ${err && err.message}`);
  }
}

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ev = (code) => window.eval(code);

check('story.ts が読み込める', loadErrors.length === 0, loadErrors.join(' / '));
check('選択肢の基盤関数が公開されている',
  typeof window.isDialogueChoiceLine === 'function' && typeof window.openDialogueChoice === 'function');

/* ---------------- ドライバ ----------------
   2026/12/07 変更: 選択肢は中央モーダル(#shrine-quiz-modal)ではなく
   会話ボックス内(#dialogue-choice-area)に出る形に追随した。 */
const dialogueText = () => (document.getElementById('dialogue-text') || {}).textContent || '';
const choiceShown = () => document.getElementById('dialogue-choice-area').style.display === 'block';
const quizModalShown = () => document.getElementById('shrine-quiz-modal').style.display === 'flex';
const choicePromptText = () => (document.getElementById('dialogue-choice-prompt') || {}).textContent || '';
const choiceTitleText = () => (document.getElementById('dialogue-choice-title') || {}).textContent || '';
const optionLabels = () => [...document.querySelectorAll('#dialogue-choice-options button')].map(b => b.textContent);
function clickOption(i) {
  const btn = document.querySelector(`#dialogue-choice-options button[data-idx="${i}"]`);
  if (!btn) throw new Error(`選択肢ボタンが無い: idx=${i}`);
  btn.click();
}
async function waitFor(cond, desc, timeoutMs = 5000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (cond()) return;
    await sleep(40);
  }
  throw new Error(`タイムアウト: ${desc}`);
}
/** 会話を開始し、最初の行が出るまで待つ。onComplete の回数は window.__cbCount に数える */
async function startDialogue(linesExpr) {
  ev(`window.__cbCount = 0;`);
  ev(`showDialogue(${linesExpr}, () => { window.__cbCount++; });`);
  await waitFor(() => ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`), '会話が開く');
  // 描画はrAF代用(16ms)に依存し得るため、固定30msではなく最初の行(または選択肢)が出るまで待つ
  await waitFor(() => dialogueText().length > 0 || window.dialogueChoiceOpen === true || !ev(`dialogueOpen`), '最初の行が出る');
}
/** 選択肢が出るまで読み進める(最大40行) */
async function advanceUntilChoice() {
  for (let i = 0; i < 40; i++) {
    if (window.dialogueChoiceOpen === true) return true;
    if (!ev(`dialogueOpen`)) return false;
    ev(`advanceDialogue();`);
    await sleep(20);
  }
  return window.dialogueChoiceOpen === true;
}
/** 会話が終わるまで読み進める(選択肢は先頭を選ぶ) */
async function drainDialogue() {
  for (let i = 0; i < 80; i++) {
    if (window.dialogueChoiceOpen === true) { clickOption(0); await sleep(20); continue; }
    if (!ev(`dialogueOpen`)) return true;
    ev(`advanceDialogue();`);
    await sleep(20);
  }
  return !ev(`dialogueOpen`);
}

const TONE_ORDER = ['serious', 'normal', 'funny'];
function choiceLineOf(lines) {
  return (lines || []).find(l => window.isDialogueChoiceLine(l));
}
function checkToneChoice(name, lines) {
  const cl = choiceLineOf(lines);
  check(`${name}: 選択肢行がある`, !!cl);
  if (!cl) return null;
  check(`${name}: 選択肢は3つ`, cl.choice.length === 3, `実際=${cl.choice.length}`);
  check(`${name}: トーン順が 真面目→普通→面白`,
    JSON.stringify(cl.choice.map(o => o.tone)) === JSON.stringify(TONE_ORDER),
    `実際=${JSON.stringify(cl.choice.map(o => o.tone))}`);
  check(`${name}: 全選択肢に反応行がある`,
    cl.choice.every(o => Array.isArray(o.lines) && o.lines.length > 0 && o.lines.every(l => typeof l.text === 'string' && l.text.length > 0)));
  check(`${name}: 静的データに onChoose が無い(セーブ互換)`,
    cl.choice.every(o => typeof o.onChoose !== 'function'));
  return cl;
}
// 2026/12/09 追加(会話選択肢の拡大): 配列内の3トーン選択肢を全部点検する。
// クイズ型(correct付き)は対象外。反応行は文字列行も許す。
function dialogueLineText(l) { return typeof l === 'string' ? l : ((l && l.text) || ''); }
function checkAllToneChoices(name, lines) {
  const cls = (lines || []).filter(l => window.isDialogueChoiceLine(l));
  let count = 0;
  cls.forEach((cl, idx) => {
    if (cl.choice.some(o => o.correct)) return;
    count++;
    check(`${name}[${idx}]: 選択肢は3つ`, cl.choice.length === 3, `実際=${cl.choice.length}`);
    check(`${name}[${idx}]: トーン順が 真面目→普通→面白`,
      JSON.stringify(cl.choice.map(o => o.tone)) === JSON.stringify(TONE_ORDER),
      `実際=${JSON.stringify(cl.choice.map(o => o.tone))}`);
    check(`${name}[${idx}]: 全選択肢に反応行がある`,
      cl.choice.every(o => Array.isArray(o.lines) && o.lines.length > 0
        && o.lines.every(l => dialogueLineText(l).length > 0)));
    check(`${name}[${idx}]: 静的データに onChoose が無い(セーブ互換)`,
      cl.choice.every(o => typeof o.onChoose !== 'function'));
  });
  return count;
}
// story.ts の外にある場面(船・宝箱・料理など)は、タイトル直後のトーン順をソースで点検する
function checkSourceToneChoice(name, relPath, title) {
  const src = fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
  const at = src.indexOf(title);
  check(`${name}: 選択肢タイトルがある`, at >= 0, `title=${title}`);
  if (at < 0) return;
  const seg = src.slice(at, at + 3000);
  const tones = [...seg.matchAll(/tone: '(serious|normal|funny)'/g)].slice(0, 3).map(m => m[1]);
  const optTones = [...seg.matchAll(/opt\(r\.[snf], '(serious|normal|funny)'\)/g)].map(m => m[1]);
  const found = tones.length === 3 ? tones : optTones;
  check(`${name}: トーン順が 真面目→普通→面白`,
    JSON.stringify(found) === JSON.stringify(TONE_ORDER), `実際=${JSON.stringify(found)}`);
  check(`${name}: あなたの返事行がある`, seg.includes("name: 'あなた'"));
}

(async () => {
  console.log('\n[基盤: 3トーン全分岐が進み、onComplete が1回だけ呼ばれる]');
  for (let toneIdx = 0; toneIdx < 3; toneIdx++) {
    const linesExpr = `[
      { name: '村の老人', text: '頼みを聞いてくれんか。' },
      { choiceTitle: 'テスト', choicePrompt: 'なんて返事する？', choice: [
        { label: '真面目な返事', tone: 'serious', lines: [{ name: '村の老人', text: '反応:真面目' }] },
        { label: '普通の返事', tone: 'normal', lines: [{ name: '村の老人', text: '反応:普通' }] },
        { label: '面白い返事', tone: 'funny', lines: [{ name: '村の老人', text: '反応:面白' }] },
      ]},
      { name: '村の老人', text: 'では頼んだぞ。' },
    ]`;
    await startDialogue(linesExpr);
    check(`分岐${toneIdx}: 1行目が出る`, dialogueText().includes('頼みを聞いてくれんか'));
    ev(`advanceDialogue();`);
    await waitFor(() => window.dialogueChoiceOpen === true && choiceShown(), '選択肢が出る');
    check(`分岐${toneIdx}: 会話ボックス内に選択肢が出る`, window.dialogueChoiceOpen === true && choiceShown());
    check(`分岐${toneIdx}: 中央のクイズモーダルは出ない`, !quizModalShown());
    check(`分岐${toneIdx}: 直前のセリフが文脈として残る`, dialogueText().includes('頼みを聞いてくれんか'), `実際=${dialogueText()}`);
    check(`分岐${toneIdx}: 問いかけが出る`, choicePromptText().includes('なんて返事する？') && choiceTitleText().includes('テスト'),
      `title=${choiceTitleText()} prompt=${choicePromptText()}`);
    check(`分岐${toneIdx}: ボタンは3つ・順序どおり`,
      JSON.stringify(optionLabels()) === JSON.stringify(['真面目な返事', '普通の返事', '面白い返事']),
      `実際=${JSON.stringify(optionLabels())}`);
    // 選択肢表示中は advanceDialogue で進まないこと(観測窓の間ずっと不変であることを見る)
    ev(`advanceDialogue();`);
    for (let i = 0; i < 10; i++) {
      if (!(window.dialogueChoiceOpen === true && ev(`window.__cbCount`) === 0)) break;
      await sleep(30);
    }
    check(`分岐${toneIdx}: 表示中は会話が進まない`, window.dialogueChoiceOpen === true && ev(`window.__cbCount`) === 0);
    clickOption(toneIdx);
    const expected = ['反応:真面目', '反応:普通', '反応:面白'][toneIdx];
    await waitFor(() => dialogueText().includes(expected), '選んだ反応行が出る');
    check(`分岐${toneIdx}: 選んだ反応行が差し込まれる`, dialogueText().includes(expected), `実際=${dialogueText()}`);
    check(`分岐${toneIdx}: 選択肢領域が閉じる`, !choiceShown() && window.dialogueChoiceOpen === false);
    ev(`advanceDialogue();`);
    await waitFor(() => dialogueText().includes('では頼んだぞ'), '選択肢の後の行が出る');
    check(`分岐${toneIdx}: 選択肢の後の行へ続く`, dialogueText().includes('では頼んだぞ'));
    ev(`advanceDialogue();`);
    await waitFor(() => !ev(`dialogueOpen`) && ev(`window.__cbCount`) === 1, '会話が閉じて onComplete が1回');
    check(`分岐${toneIdx}: 会話が閉じて onComplete が1回`, !ev(`dialogueOpen`) && ev(`window.__cbCount`) === 1,
      `cbCount=${ev(`window.__cbCount`)}`);
  }

  console.log('\n[基盤: 選択肢の中の選択肢行は読み飛ばす(深さ1段まで)]');
  await startDialogue(`[
    { choice: [
      { label: '外側', lines: [
        { name: 'タケオ', text: '外側の反応' },
        { choice: [{ label: '内側', lines: [{ name: 'タケオ', text: '内側の反応' }] }] },
        { name: 'タケオ', text: '外側の続き' },
      ]},
    ]},
  ]`);
  check('外側の選択肢が出る', await advanceUntilChoice());
  clickOption(0);
  await waitFor(() => dialogueText().includes('外側の反応'), '外側の反応が出る');
  check('外側の反応が出る', dialogueText().includes('外側の反応'));
  ev(`advanceDialogue();`);
  await waitFor(() => dialogueText().includes('外側の続き'), '外側の続きが出る');
  check('内側の選択肢は出ずに続きへ進む', window.dialogueChoiceOpen !== true && dialogueText().includes('外側の続き'),
    `実際=${dialogueText()}`);
  check('最後まで進んで onComplete が1回', await drainDialogue() && ev(`window.__cbCount`) === 1);

  console.log('\n[パイロット①: ステージ1・村の老人の聞き返し]');
  const village1 = ev(`window.STAGE_VILLAGE_DIALOGUES[1]`);
  const vChoice = checkToneChoice('①村の老人', village1);
  check('①: 選択肢行は会話の最後(返事で締める)', village1[village1.length - 1] === vChoice);
  for (let toneIdx = 0; toneIdx < 3; toneIdx++) {
    await startDialogue(`window.STAGE_VILLAGE_DIALOGUES[1]`);
    check(`①分岐${toneIdx}: 選択肢にたどり着く`, await advanceUntilChoice());
    clickOption(toneIdx);
    const expectedFirst = vChoice.choice[toneIdx].lines[0].text;
    await waitFor(() => dialogueText().includes(expectedFirst), 'そのトーンの返事が出る');
    check(`①分岐${toneIdx}: そのトーンの返事が出る`, dialogueText().includes(expectedFirst), `実際=${dialogueText()}`);
    check(`①分岐${toneIdx}: 最後まで進んで onComplete が1回`, await drainDialogue() && ev(`window.__cbCount`) === 1);
  }

  console.log('\n[パイロット②: 弱点説明の確認クイズ]');
  check('②: weaknessExplainer 本体は2行のまま(変更しない)',
    ev(`window.STORY.weaknessExplainer.filter(l => typeof l === 'object' && l.name).length`) === 2);
  const quizLines = ev(`window.STORY.weaknessExplainerQuiz`);
  const qChoice = choiceLineOf(quizLines);
  check('②: クイズの選択肢行がある', !!qChoice);
  check('②: 正解印(correct)は「たんぱく質」だけに付いている',
    !!qChoice && qChoice.choice.filter(o => o.correct).length === 1
      && qChoice.choice.find(o => o.correct).label === 'たんぱく質');
  // 正解経路
  await startDialogue(`window.STORY.weaknessExplainer.concat(window.STORY.weaknessExplainerQuiz)`);
  check('②正解: クイズにたどり着く', await advanceUntilChoice());
  clickOption(optionLabels().indexOf('たんぱく質'));
  await waitFor(() => dialogueText().includes('その通り'), '「その通り」の反応が出る');
  check('②正解: 「その通り」の反応が出る', dialogueText().includes('その通り'), `実際=${dialogueText()}`);
  check('②正解: 最後まで進んで onComplete が1回', await drainDialogue() && ev(`window.__cbCount`) === 1);
  // 不正解経路
  await startDialogue(`window.STORY.weaknessExplainer.concat(window.STORY.weaknessExplainerQuiz)`);
  check('②不正解: クイズにたどり着く', await advanceUntilChoice());
  clickOption(optionLabels().indexOf('炭水化物'));
  await waitFor(() => dialogueText().includes('逆だ逆だ') && dialogueText().includes('タンパク質'), '正解を教える反応が出る');
  check('②不正解: 正解を教える反応が出る', dialogueText().includes('逆だ逆だ') && dialogueText().includes('タンパク質'),
    `実際=${dialogueText()}`);
  check('②不正解: 最後まで進んで onComplete が1回', await drainDialogue() && ev(`window.__cbCount`) === 1);

  console.log('\n[パイロット③: バースデーケーキ王登場時の返事]');
  const bossIntro = ev(`window.STORY.stage1BossIntro`);
  const bChoice = checkToneChoice('③ケーキ王', bossIntro);
  const bIdx = bossIntro.indexOf(bChoice);
  check('③: 選択肢の後にも会話が続く(タケオの注意で戦闘へ)', bIdx >= 0 && bIdx < bossIntro.length - 1
    && bossIntro[bossIntro.length - 1].name === 'タケオ');
  for (let toneIdx = 0; toneIdx < 3; toneIdx++) {
    await startDialogue(`window.STORY.stage1BossIntro`);
    check(`③分岐${toneIdx}: 選択肢にたどり着く`, await advanceUntilChoice());
    clickOption(toneIdx);
    const expectedFirst = bChoice.choice[toneIdx].lines[0].text;
    await waitFor(() => dialogueText().includes(expectedFirst), 'そのトーンの返事が出る');
    check(`③分岐${toneIdx}: そのトーンの返事が出る`, dialogueText().includes(expectedFirst), `実際=${dialogueText()}`);
    check(`③分岐${toneIdx}: 最後まで進んで onComplete が1回`, await drainDialogue() && ev(`window.__cbCount`) === 1);
  }

  console.log('\n[パイロット④: タケオへの魚の贈り物]');
  const giftChoice = ev(`window.STORY.takeoFishGiftChoice`);
  check('④: 最初はタケオの気づきの行', !!giftChoice && giftChoice[0].name === 'タケオ');
  checkToneChoice('④魚の贈り物', giftChoice);
  await startDialogue(`window.STORY.takeoFishGiftChoice.concat([{ name: 'タケオ', text: 'お、魚か！ありがとよ。' }])`);
  check('④: 選択肢にたどり着く', await advanceUntilChoice());
  clickOption(2); // 面白トーン
  await waitFor(() => dialogueText().includes('特大サイズですよ'), '面白トーンの反応が出る');
  check('④: 面白トーンの反応が出る', dialogueText().includes('特大サイズですよ'));
  check('④: 反応の後に通常の贈り物会話へ続く', await (async () => {
    // 反応行を読み進めて通常の贈り物会話の行が出るまで、行の変化を条件で待ちながら進める
    for (let i = 0; i < 10 && !dialogueText().includes('お、魚か！ありがとよ。'); i++) {
      const before = dialogueText();
      ev(`advanceDialogue();`);
      await waitFor(() => dialogueText() !== before || !ev(`dialogueOpen`), '次の行へ進む');
    }
    return dialogueText().includes('お、魚か！ありがとよ。');
  })());
  check('④: 最後まで進んで onComplete が1回', await drainDialogue() && ev(`window.__cbCount`) === 1);

  console.log('\n[パイロット⑤: ムキムキマンの会話内クイズ(ソース検証)]');
  const shopSrc = fs.readFileSync(path.join(repoRoot, 'js/island-shop.ts'), 'utf8');
  const builderBlock = shopSrc.slice(shopSrc.indexOf('function getDiamondShopChatQuizLines'), shopSrc.indexOf('function maybeOfferDiamondShopChatQuiz'));
  check('⑤: 会話内クイズの組み立て関数がある', builderBlock.length > 0);
  check('⑤: 問題表が3問ある', (shopSrc.match(/prompt: '魚に多くて|prompt: '野菜や果物に多くて|prompt: 'お豆腐に多くて/g) || []).length === 3);
  check('⑤: 正解と不正解が食い違っていない',
    [...shopSrc.matchAll(/correct: '([^']+)', wrong: '([^']+)'/g)].every(m => m[1] !== m[2]));
  check('⑤: 答えると挑戦回数を1回消費する(豆知識クイズと共用)', builderBlock.includes('dailyQuizCount++'));
  check('⑤: 正解の報酬は えさ+1(ホワイトリスト範囲内)', builderBlock.includes('baitCount += 1'));
  check('⑤: 「また今度」は回数を消費しない', builderBlock.includes("label: 'また今度'")
    && !builderBlock.slice(builderBlock.indexOf("label: 'また今度'")).includes('dailyQuizCount'));
  check('⑤: 出題は1日1回(storyFlags の任意項目に日付キーを残す)',
    shopSrc.includes('squidChatQuizOfferedDay') && shopSrc.includes('getGameDayKey'));
  check('⑤: 初回紹介済みのときだけ、入店時に声をかける',
    shopSrc.includes('seenDiamondShopMerchantIntro') && /maybeOfferDiamondShopChatQuiz\(\);/.test(shopSrc));

  console.log('\n[拡大分(2026/12/09): STORY・村人・試練ボスの全点検]');
  let sweptChoices = 0;
  for (const [key, lines] of Object.entries(window.STORY || {})) {
    if (Array.isArray(lines)) sweptChoices += checkAllToneChoices(`STORY.${key}`, lines);
  }
  for (const [stage, lines] of Object.entries(window.STAGE_VILLAGE_DIALOGUES || {})) {
    sweptChoices += checkAllToneChoices(`村人ステージ${stage}`, lines);
  }
  check('拡大分の3トーン選択肢が40か所以上ある', sweptChoices >= 40, `実際=${sweptChoices}`);
  const intro105 = ev(`window.getBossIntroLines(105)`);
  check('イベント105: あおカニ大王の登場会話が返る',
    Array.isArray(intro105) && intro105.some(l => l && l.name === 'あおカニ大王'));
  checkAllToneChoices('イベント105ボス登場', intro105);
  const feast = ev(`window.STORY.finalFeast`);
  const feastChoice = choiceLineOf(feast);
  const feastChoiceIdx = feast.indexOf(feastChoice);
  const feastItadakimasuIdx = feast.findIndex(l => dialogueLineText(l).includes('いただきます'));
  check('エンディング直前: 選択肢が「いただきます」の前にある',
    feastChoiceIdx >= 0 && feastItadakimasuIdx > feastChoiceIdx,
    `choice=${feastChoiceIdx} itadakimasu=${feastItadakimasuIdx}`);
  ev(`window.EX_STAGES = [{ name: 'テスト試練ボス' }];`);
  const exLines = ev(`window.getExBossIntroLines(0)`);
  check('試練ボス: 登場会話が組み立てられる',
    Array.isArray(exLines) && exLines.some(l => l && l.name === 'テスト試練ボス'));
  checkAllToneChoices('試練ボス登場', exLines);

  console.log('\n[拡大分(2026/12/09): story.ts の外の場面(ソース点検)]');
  for (const trainerName of ['ミキ', 'ジンタ', 'ケン', 'ユイ', 'タク', 'サキ', 'リュウ', 'ナナ', 'ジン', 'アヤ', 'ダイ', 'ミオ', 'ソウ', 'リン', 'ハル', 'カイ', 'モモ', 'レイ']) {
    checkSourceToneChoice(`トレーナー${trainerName}勝利後`, 'js/maze-generate.ts', `トレーナーの${trainerName}への へんじ`);
  }
  // 2026/12/10 削除(ユーザーの実機指摘): 反応が薄く流れを止めるだけの返事3択を外した。
  check('金の宝箱の返事3択が無い', !fs.readFileSync(path.join(repoRoot, 'js/maze-generate.ts'), 'utf8').includes('金の宝箱への へんじ'));
  checkSourceToneChoice('タケオ用事の完了', 'js/event-stage.ts', 'タケオへの へんじ');
  checkSourceToneChoice('タケオの頼み', 'js/event-stage.ts', 'タケオの たのみへの へんじ');
  checkSourceToneChoice('でかクジラ初回遭遇', 'js/sailing.ts', 'でかクジラへの へんじ');
  checkSourceToneChoice('クラゲ初回遭遇', 'js/sailing.ts', 'クラゲの群れへの へんじ');
  checkSourceToneChoice('巨大海亀初回遭遇', 'js/sailing.ts', '巨大海亀への へんじ');
  checkSourceToneChoice('巨大な影をまいた', 'js/sailing.ts', '巨大な影への へんじ');
  check('海のお宝の返事3択が無い', !fs.readFileSync(path.join(repoRoot, 'js/sailing.ts'), 'utf8').includes('海のお宝への へんじ'));
  check('新しい海域の返事3択が無い', !fs.readFileSync(path.join(repoRoot, 'js/sailing.ts'), 'utf8').includes("area.name + 'への へんじ'"));
  // 2026/12/10 削除(ユーザーの実機指摘): 捕獲直後の桜餅の反応会話+3択は廃止。図鑑登録カードは残る。
  check('捕獲直後の反応会話が無い', !fs.readFileSync(path.join(repoRoot, 'js/battle-commands.ts'), 'utf8').includes('新しい仲間だね'));
  check('料理の成功/失敗の返事3択が無い', !fs.readFileSync(path.join(repoRoot, 'js/island-life.ts'), 'utf8').includes('料理の成功への へんじ') && !fs.readFileSync(path.join(repoRoot, 'js/island-life.ts'), 'utf8').includes('料理の失敗への へんじ'));
  check('図鑑台初調べの返事3択が無い', !fs.readFileSync(path.join(repoRoot, 'js/island-decoration.ts'), 'utf8').includes('図鑑台への へんじ'));
  check('家具初置きの返事3択が無い', !fs.readFileSync(path.join(repoRoot, 'js/island-decoration.ts'), 'utf8').includes('家具への へんじ'));
  // 2026/12/10 削除(ユーザーの実機指摘「会話はあってもいいけど選択肢はいらない」):
  // 島の出迎え・出発の見送りはセリフだけにし、返事の3択を外した
  check('島の出迎え・見送りの返事3択が無い', !fs.readFileSync(path.join(repoRoot, 'js/island-stage.ts'), 'utf8').includes('桜餅への へんじ'));
  check('島の出迎えのセリフは残る', fs.readFileSync(path.join(repoRoot, 'js/island-stage.ts'), 'utf8').includes('おかえりなさい！ 無事でよかった。'));
  check('出発の見送りのセリフは残る', fs.readFileSync(path.join(repoRoot, 'js/island-stage.ts'), 'utf8').includes('行ってらっしゃい！ 気をつけてね。'));
  const islandStageSrc = fs.readFileSync(path.join(repoRoot, 'js/island-stage.ts'), 'utf8');
  check('島の出迎え: ステージごとの記録フラグがある', islandStageSrc.includes('welcomed_stage'));
  check('出発の見送り: ステージごとの記録フラグがある', islandStageSrc.includes('sendoff_stage'));
  checkSourceToneChoice('みんなと対戦の入口', 'js/online-hub.ts', 'みんなと対戦への へんじ');
  checkSourceToneChoice('協力ボスの入口', 'js/online-hub.ts', '協力ボスへの へんじ');

  console.log('\n[会話ボックス内表示の固定: DOM配置・CSS・ボイス・開始時リセット]');
  check('選択肢領域は会話ボックスの中にある',
    document.getElementById('dialogue-box').contains(document.getElementById('dialogue-choice-area')));
  const cssSrc = fs.readFileSync(path.join(repoRoot, 'css/style.css'), 'utf8');
  const btnBlocks = cssSrc.match(/\.btn \{[^}]*\}/g) || [];
  const choiceBtnBlock = (cssSrc.match(/\.dialogue-choice-btn \{[^}]*\}/) || [''])[0];
  check('選択肢ボタン(.btn)の最小高さは44px以上',
    btnBlocks.some(b => /min-height:\s*44px/.test(b)) && !/min-height:\s*(?:[0-3]?\d|4[0-3])px/.test(choiceBtnBlock),
    btnBlocks.join(' ').slice(0, 120));
  const choiceOpenBlock = (cssSrc.match(/#dialogue-box\.choice-open \{[^}]*\}/) || [''])[0];
  check('選択肢表示中はボックスが画面内に収まる(max-height+内部スクロール)',
    /max-height:\s*min\(46dvh/.test(choiceOpenBlock) && /overflow-y:\s*auto/.test(choiceOpenBlock), choiceOpenBlock);
  check('選択肢ボタンのスタイルが定義されている', /\.dialogue-choice-btn \{/.test(cssSrc));

  // タケオのボイスと競合しない: 選択肢が出る時点で前の行のボイスを止め、
  // 選択中は再生しない。選んだ反応行のボイスは通常どおり再生する
  ev(`window.__voicePlay = 0; window.__voiceStop = 0;
      window.playTakeoVoice = () => { window.__voicePlay++; };
      window.stopTakeoVoice = () => { window.__voiceStop++; };`);
  await startDialogue(`[
    { name: 'タケオ', text: 'ボイス付きの行', voice: 'takeo_001' },
    { choiceTitle: 'テスト', choicePrompt: 'なんて返事する？', choice: [
      { label: '返事', lines: [{ name: 'タケオ', text: '反応行', voice: 'takeo_002' }] },
    ]},
  ]`);
  check('ボイス付き行で再生が呼ばれる', ev(`window.__voicePlay`) === 1, `実際=${ev(`window.__voicePlay`)}`);
  const stopBeforeChoice = ev(`window.__voiceStop`);
  check('選択肢にたどり着く(ボイス確認)', await advanceUntilChoice());
  check('選択肢が出る時点でボイスが止まる', ev(`window.__voiceStop`) > stopBeforeChoice,
    `stop=${ev(`window.__voiceStop`)} (前=${stopBeforeChoice})`);
  check('選択中はボイスを再生しない', ev(`window.__voicePlay`) === 1, `実際=${ev(`window.__voicePlay`)}`);
  clickOption(0);
  await waitFor(() => ev(`window.__voicePlay`) === 2, '反応行のボイスが再生される');
  check('反応行のボイスは再生される', ev(`window.__voicePlay`) === 2, `実際=${ev(`window.__voicePlay`)}`);
  check('最後まで進んで onComplete が1回(ボイス確認)', await drainDialogue() && ev(`window.__cbCount`) === 1);

  // 新規開始時のリセット: 選択肢状態が残っていても会話が送れる
  ev(`dialogueChoiceOpen = true; document.getElementById('dialogue-choice-area').style.display = 'block';`);
  await startDialogue(`[{ name: 'タケオ', text: '通常の行' }]`);
  check('開始時に選択肢状態がリセットされる',
    window.dialogueChoiceOpen === false && !choiceShown() && dialogueText().includes('通常の行'),
    `choiceOpen=${window.dialogueChoiceOpen} text=${dialogueText()}`);
  check('リセット後の会話が最後まで進む', await drainDialogue() && ev(`window.__cbCount`) === 1);

  console.log('\n[旧セーブ互換]');
  const saveSrc = fs.readFileSync(path.join(repoRoot, 'js/save.ts'), 'utf8');
  check('セーブ形式に選択肢の必須項目を足していない', !saveSrc.includes('dialogueChoice'));
  check('①〜④の静的データに実行時関数が混ざっていない',
    [village1, quizLines, bossIntro, giftChoice].every(lines =>
      (lines || []).every(l => !window.isDialogueChoiceLine(l)
        || l.choice.every(o => typeof o.onChoose !== 'function'))));

  console.log('\n[会話ボックスの画面内収まり]');
  // 2026/12/11 実機指摘: ボス戦の会話ボックスが左端で切れた。中央寄せは
  // transform ではなく独立した translate プロパティで持ち、出現アニメ
  // (dialogue-box-pop-in / boss-talk-open / .modal-box の ui-modal-pop)が
  // transform を上書きしても中央寄せが外れない形に固定する。
  const dlgCssSrc = fs.readFileSync(path.join(repoRoot, 'css/style.css'), 'utf8');
  const dlgRule = dlgCssSrc.slice(dlgCssSrc.indexOf('#dialogue-box {'), dlgCssSrc.indexOf('#dialogue-box {') + 700);
  check('会話ボックスは translate プロパティで中央寄せする', dlgRule.includes('translate: -50% 0;'));
  check('会話ボックスの幅は画面幅から余白を引いた上限つき', dlgRule.includes('width: min(680px, calc(100vw - 24px));'));
  const popKeyframes = dlgCssSrc.slice(dlgCssSrc.indexOf('@keyframes dialogue-box-pop-in'), dlgCssSrc.indexOf('@keyframes dialogue-box-pop-in') + 220);
  check('出現アニメは中央寄せ(translateX)を持たない', !popKeyframes.includes('translateX'));
  const bossKeyframes = dlgCssSrc.slice(dlgCssSrc.indexOf('@keyframes boss-talk-open'), dlgCssSrc.indexOf('@keyframes boss-talk-open') + 260);
  check('ボス会話アニメも中央寄せ(translateX)を持たない', !bossKeyframes.includes('translateX'));
  check('PC広画面でも幅は画面幅から余白を引いた上限つき', dlgCssSrc.includes('#dialogue-box { width: min(920px, calc(100vw - 32px));'));

  console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
  process.exit(failed ? 1 : 0);
})().catch(e => {
  console.error('テスト実行エラー:', e);
  process.exit(1);
});
