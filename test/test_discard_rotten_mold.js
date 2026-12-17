// 腐った仲間とカビ系だけに「捨てる」表記を出す仕様の固定テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const dex = fs.readFileSync(path.join(root, 'js/island-dex.ts'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}

check('捨てる判定はかびた仲間・カビ系・くされ/くさり系・消費期限切れだけ',
  dex.includes('function canDiscardFighter')
  && dex.includes('if (fighter.molded) return true;')
  && dex.includes("speciesName.startsWith('カビ')")
  && dex.includes("speciesName.startsWith('くされ')")
  && dex.includes('getFreshnessStatus(fighter) === FRESHNESS_STATUS.SPOILED'));
check('主人公・タケオ・桜餅には出さない',
  dex.includes('fighter.isTrainer || fighter.isGuestNPC')
  && dex.includes("fighter.typeRef?.name === '桜餅'")
  && dex.includes("fighter.typeRef?.name === 'タケオ'"));
check('ボタンは判定を通ったときだけ描かれる(通常の仲間には出ない)',
  dex.includes('const discardBtnHtml = canDiscardFighter(sel)')
  && dex.includes('>捨てる</button>'));
check('パーティ中は先に外す案内だけ出し、捨てない',
  dex.includes('パーティに入っている仲間は、先にパーティからはずしてね'));
check('確認ダイアログを挟み、初期選択は「やめる」',
  dex.includes("id: 'discard-fighter'")
  && dex.includes("yesLabel: '捨てる'")
  && dex.includes("initialFocus: 'no'"));
check('捨てても図鑑記録は消さず報酬も出さない(ボックスから外してセーブするだけ)',
  dex.includes('box.splice(idx, 1);')
  && !dex.includes('markMonsterEaten(sel')
  && dex.includes('図鑑の記録は消さず、報酬も出さない'));
check('専用装備は所持に戻す', dex.includes('detachSignatureEquip(sel)'));
check('package.json の test に組み込まれている',
  pkg.scripts.test.includes('test_discard_rotten_mold.js'));

console.log(`\ntest_discard_rotten_mold: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
