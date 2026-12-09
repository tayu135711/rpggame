// 合体の説明に「プレゼントで育てた分は引き継がれない」旨が出ることを固定する (2026/12/09 追加)
// 合体で生まれた仲間は素材のプレゼント育成を引き継がない仕様のため、合体前に読める場所で伝える。
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  PASS: ${name}`); }
  else { fail++; console.log(`  FAIL: ${name} ${detail}`); }
}
function read(p) { return fs.readFileSync(path.join(__dirname, '..', p), 'utf8'); }

const NOTE = 'プレゼントで 育てた分は 引き継がれない';
const NOTE_VARIANT = 'プレゼントで 育てた分も 引き継がれない';

const fusionSrc = read('js/island-fusion.ts');
check('合体画面の説明に育成が引き継がれない旨がある',
  fusionSrc.includes(NOTE) && fusionSrc.includes('shop-item-desc'));

const storySrc = read('js/story.ts');
check('シャッフルさんの初回説明に育成が引き継がれない旨がある',
  storySrc.includes('プレゼントで 育てた分も 引き継がれないからね！'));
check('解放時の説明会話（タケオ）に育成が引き継がれない旨がある',
  /takeo_054[^\n]*プレゼントで 育てた分も 引き継がれない/.test(storySrc));
check('解放時の説明会話（スイートポテト）に育成が引き継がれない旨がある',
  storySrc.includes('プレゼントで 育てた分も 引き継がれないんだって。'));

const voiceSrc = read('js/voice.ts');
check('文言が変わった takeo_054 は再録音まで無音の集合に入っている',
  /TAKEO_VOICE_RENAMED_SILENT_IDS[^;]*'takeo_054'/.test(voiceSrc));

console.log(`\ntest_fusion_growth_note: ${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
