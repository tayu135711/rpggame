// test_audit_ce_village_npc2_1226.js — 規律全体チェック周CE(2026/12/26)
// 村NPC・子供・住民・店員・港の人々の会話/状態遷移 2巡目:
// 1) ステージ1「食べてみよう」実習の話者が「おばあさん」で、家の中の
//    住人「ケーキ屋のおばあさん」と名前が食い違っていた。顔アイコンは
//    名前ごとに作るため別人の顔になり、話者モデル登録(トークアニメ)も
//    名前で引くため届かなかった。住人の名前へそろえる。
// 2) 決定キー長押し(連射)で会話・選択肢・掲示板クイズが飛ばないこと
//    (config.ts の連射ガード込みの実読み込み順で確認する回帰)。
// 3) 入口村人の選択肢は真面目/普通/面白の3トーン固定・各専用反応・
//    主人公の返事に一人称が無いこと(回帰)。
// 4) 再戦捕獲案内: 子供のクリア前は常時捕獲不可の例外つき、クリア後は
//    その村のボスへの再戦案内であること(回帰)。
// 既知の判断待ち(収穫祭で未解放村名・子供の菌王名・入口クリア後文に
// 選択肢なし・お礼の金の宝箱★5可)は現状のままであることだけ確認する。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const villageSrc = read('js/village-town.ts');
const storySrc = read('js/story.ts');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

// ---- 1) 魚実習の話者名が住人の名前と一致する ----
check('ステージ1の住人はケーキ屋のおばあさん',
  villageSrc.includes("grannyName: 'ケーキ屋のおばあさん'"));
check('魚実習の話者はケーキ屋のおばあさん(別人の顔・トークアニメ不達の解消)',
  villageSrc.includes("{ name: 'ケーキ屋のおばあさん', text: 'おや、その宝箱には")
  && !villageSrc.includes("{ name: 'おばあさん', text: 'おや、その宝箱には"));

// ---- 実DOM: config → story → village-town の実読み込み順 ----
const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), {
  url: 'http://localhost:5173/', runScripts: 'dangerously', pretendToBeVisual: true,
});
const { window } = dom;
window.matchMedia = (q) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} });
window.getTextSpeedScale = () => 0;
window.escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let loadError = '';
for (const f of ['js/config.ts', 'js/story.ts', 'js/village-town.ts']) {
  try {
    const el = window.document.createElement('script');
    el.textContent = transformSync(path.basename(f), read(f)).code;
    window.document.head.appendChild(el);
  } catch (e) { loadError = `${f}: ${e.message}`; break; }
}
check('config/story/village-town が読み込める', !loadError, loadError);
const ev = (code) => window.eval(code);
const key = (k, repeat = false) => window.dispatchEvent(
  new window.KeyboardEvent('keydown', { key: k, repeat, bubbles: true, cancelable: true }));
const textNow = () => window.document.getElementById('dialogue-text').textContent;

// ---- 2) 決定キー長押しで会話が飛ばない ----
ev(`showDialogue([{name:'村の老人',text:'1'},{name:'村の老人',text:'2'},{name:'村の老人',text:'3'}],
  () => { window.__done = (window.__done || 0) + 1; })`);
for (let i = 0; i < 5; i++) key('z', true);
check('長押し連射では会話が進まない', textNow() === '1' && ev('window.dialogueOpen') === true, textNow());
key('z');
check('押し直しで1行だけ進む', textNow() === '2', textNow());
for (let i = 0; i < 5; i++) key('Enter', true);
check('Enter長押しでも飛ばない・閉じない', textNow() === '2' && ev('window.dialogueOpen') === true, textNow());
key('z'); key('z');
check('最後まで送ると閉じて完了が1回', ev('window.dialogueOpen') === false && window.__done === 1,
  `open=${ev('window.dialogueOpen')} done=${window.__done}`);

// 選択肢: 長押しで勝手に選ばず、選んだ後の反応も連射で飛ばない
window.__done = 0;
ev(`showDialogue([{name:'港のおかみさん',text:'a'},
  {choiceTitle:'t', choicePrompt:'p', choice:[
    {label:'真', tone:'serious', lines:[{name:'あなた',text:'真返事'},{name:'港のおかみさん',text:'真反応'}]},
    {label:'普', tone:'normal', lines:[{name:'あなた',text:'普返事'},{name:'港のおかみさん',text:'普反応'}]},
    {label:'面', tone:'funny', lines:[{name:'あなた',text:'面返事'},{name:'港のおかみさん',text:'面反応'}]}]},
  {name:'港のおかみさん',text:'last'}], () => { window.__done = (window.__done || 0) + 1; })`);
key('z');
check('選択肢が開く', ev('window.dialogueChoiceOpen') === true
  && window.document.querySelectorAll('.dialogue-choice-btn').length === 3);
for (let i = 0; i < 5; i++) key('z', true);
check('長押し連射で選択肢を勝手に選ばない', ev('window.dialogueChoiceOpen') === true && textNow() === 'a', textNow());
key('ArrowDown'); key('z');
check('矢印+決定で選べて反応へ進む', textNow() === '真返事' && ev('window.dialogueChoiceOpen') === false, textNow());
for (let i = 0; i < 5; i++) key('z', true);
check('選んだ直後の長押しで反応行を飛ばさない', textNow() === '真返事' && ev('window.dialogueOpen') === true, textNow());
key('z'); key('z'); key('z');
check('反応を読み切って閉じる', ev('window.dialogueOpen') === false && window.__done === 1,
  `open=${ev('window.dialogueOpen')} done=${window.__done}`);

// 掲示板クイズ: 長押しで答え・とじるが勝手に進まず、閉じたらロックが解ける
ev('vtOpenBoardNutritionQuiz()');
const quizModal = window.document.getElementById('shrine-quiz-modal');
check('掲示板クイズが開いて会話ロックが立つ',
  quizModal.style.display === 'flex' && ev('window.dialogueOpen') === true);
for (let i = 0; i < 5; i++) key('z', true);
check('長押し連射でクイズが進まない',
  quizModal.style.display === 'flex'
  && window.document.getElementById('shrine-quiz-options').style.display !== 'none');
const optBtn = window.document.querySelector('#shrine-quiz-options button[data-idx]');
optBtn.click();
const nextBtn = window.document.getElementById('btn-shrine-quiz-next');
check('答えると結果と「とじる」が出る', nextBtn.style.display !== 'none'
  && window.document.getElementById('shrine-quiz-result').style.display === 'block');
for (let i = 0; i < 5; i++) key('Enter', true);
check('長押し連射でクイズが勝手に閉じない', quizModal.style.display === 'flex');
nextBtn.click();
check('とじるとモーダルと会話ロックが解ける',
  quizModal.style.display === 'none' && ev('window.dialogueOpen') === false
  && !window.document.body.classList.contains('dialogue-active'));

// ---- 3) 入口村人の選択肢(3トーン・専用反応・一人称なし) ----
for (const st of [1, 2, 3, 4, 5, 6, 7, 8]) {
  const lines = ev(`window.STAGE_VILLAGE_DIALOGUES[${st}]`);
  const ch = lines.find((l) => l && Array.isArray(l.choice));
  check(`ステージ${st} 入口村人は真面目/普通/面白の順`,
    !!ch && ch.choice.map((o) => o.tone).join(',') === 'serious,normal,funny');
  const fp = [];
  const reactions = [];
  for (const o of ch.choice) {
    if (/ぼく|わたし|私|僕/.test(o.label)) fp.push(o.label);
    for (const l of o.lines || []) {
      if (l.name === 'あなた' && /ぼく|わたし|私|僕/.test(l.text)) fp.push(l.text);
    }
    reactions.push((o.lines || []).filter((l) => l.name !== 'あなた').map((l) => l.text).join('/'));
  }
  check(`ステージ${st} 主人公の返事に一人称が無い`, fp.length === 0, fp.join(' / '));
  check(`ステージ${st} 3トーンとも専用の反応`, new Set(reactions).size === 3 && reactions.every(Boolean));
}
// 既知: 入口村人のクリア後文に選択肢は無い(現状確認のみ)
check('入口村人のクリア後文は選択肢なしのまま(既知)',
  [1, 2, 3, 4, 5, 6, 7, 8].every((st) =>
    ev(`window.STAGE_VILLAGE_DIALOGUES_CLEAR[${st}]`).every((l) => !Array.isArray(l.choice))));

// ---- 4) 再戦捕獲案内(子供・入口) ----
check('子供のクリア前案内は常時捕獲不可の例外つき(菌王名は既知の判断待ちで現状維持)',
  villageSrc.includes('でも菌王みたいに、つめられない相手も いるんだって')
  && villageSrc.includes('1回 たおしてから もういちど 戦うと、つかまえられるように なるんだよ'));
check('子供のクリア後案内は再戦でつめられる旨',
  villageSrc.includes("const VILLAGE_CHILD_BOSS_CAPTURE_CLEAR = 'ボスを たおしたんだね！ もういちど 戦えば、今度は 弁当につめられるよ！'"));
check('入口1/5のクリア後案内は「もう一度」で再戦捕獲を伝える',
  [1, 5].every((st) => ev(`window.STAGE_VILLAGE_DIALOGUES_CLEAR[${st}]`)
    .some((l) => /もう一度/.test(l.text || '') && /弁当につめられる/.test(l.text || ''))));

// ---- 既知の判断待ちは現状のまま(消さない) ----
check('収穫祭の案内は未解放村名を含む現状のまま(既知)',
  villageSrc.includes('精霊のさとの しずく、りょうしむらの 海の幸を集めてきてね'));
check('村のお礼の金の宝箱はクリア後のみ・ID不変(★5可否は変更しない)',
  villageSrc.includes('spawnChest(spot[0]!, spot[1]!, true, `village-${stageNo}-thanks`)'));
// 店の上限表示と実判定の回帰は周BG/周AIのテストが担う。ここでは村の店の
// 99こ・ツケ上限の文面が残っていることだけ確認する。
check('村の店の99こ上限・ツケ上限の表示が残っている',
  villageSrc.includes('上限99こまで') && villageSrc.includes('ツケ上限'));

console.log(`\n周CE 村NPC2巡目: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
