
// 2026/12/25 周AG: 図鑑・あそびかた・README・クレジットの表示一致と旧名残り。
// 数値・判定・報酬・解放条件・セーブ形式は不変。文面と台帳の一致だけを固定する。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const index = read('index.html');
const ending = read('js/ending.ts');
const readme = read('README.md');
const publicReadme = read('public/README.md');
const licenses = read('LICENSES.md');
const music = read('docs/music-credits.md');
const pkg = JSON.parse(read('package.json'));

// A: あそびかたのクレジット欄は1つだけ、素材ボスと食品GLBの両方を含む
//    (従来は2欄に分かれ、片方はボス素材8件、もう片方は食品GLB11件が欠けていた)
ok((index.match(/<strong>クレジット<\/strong>/g) || []).length === 1, 'A あそびかたのクレジット欄は1つ');
const helpCredit = index.slice(index.indexOf('<strong>クレジット</strong>'));
for (const name of ['Gingerbread Man', 'The Kraken', 'Taco Fighter', 'Arepa V4 Fighter',
  'Hamburguer Fighter', 'Pumpkin Knight', 'Cute Ghost', 'Animated Crab',
  'watermelin', 'Kawaiicecream', 'Taiyaki', 'Dango', 'dorayaki', 'Castella Cake',
  'Cartoon Corn', 'Cool Broccoli', 'Cute Cat in Cute Banana', 'Carrot Crusader',
  'ChickenAndEgg', 'Palm Tree', 'Low Poly Dragon', 'Stone Golem', 'Drowned Behemoth']) {
  ok(helpCredit.includes(name), `A あそびかたに ${name} のクレジット`);
}

// B: 整備士モデル(AquaMea)は全表示面に載り、正式ライセンス未確認と明記する
//    (自作ともCC0とも書かない)
for (const [label, text] of [['あそびかた', index], ['スタッフロール', ending],
  ['README', readme], ['公開用README', publicReadme], ['LICENSES', licenses]]) {
  ok(text.includes('AquaMea') && text.includes('正式なライセンス名は未確認'),
    `B ${label}にAquaMeaと未確認表記`);
}

// C: ココナッツ大将軍とおこげ龍のクレジット文言は決定済みのまま全表示面で一致
for (const [label, text] of [['あそびかた', index], ['スタッフロール', ending],
  ['README', readme], ['公開用README', publicReadme]]) {
  ok(text.includes('"Palm Tree" by Polyfork (https://polyfork.dev/asset/palm-tree-a307da), CC BY 4.0'),
    `C ${label}にPalm Treeクレジット`);
  ok(text.includes('"Low Poly Dragon" by bocdagla (https://bocdagla.itch.io/low-poly-dragon), CC BY. 大きさ・色などの改変あり'),
    `C ${label}に龍クレジット(バージョン表記なし)`);
}

// D: LICENSESのBGM節が音楽台帳の実数と一致(PeriTune18・音楽の卵7を含む)
const counts = {};
for (const line of music.split('\n')) {
  const m = line.match(/^\| [a-z0-9_]+\.bin \| [^|]+\| [^|]+\| ([^|]+) \|/);
  if (m) counts[m[1].trim()] = (counts[m[1].trim()] || 0) + 1;
}
ok(counts['MusMus'] === 17 && counts['創作堂さくら紅葉'] === 5
  && counts['PeriTune'] === 18 && counts['音楽の卵'] === 7,
  `D 音楽台帳の実数 MusMus17/さくら5/PeriTune18/音楽の卵7 (${JSON.stringify(counts)})`);
ok(licenses.includes('PeriTune（18曲）') && licenses.includes('音楽の卵（takai、7曲）')
  && licenses.includes('BGM: 音楽の卵（https://ontama-m.com/）（takai）'),
  'D LICENSESのBGM節が実数と一致');
ok(!licenses.includes('Kenney 3Dモデル5キット') && licenses.includes('Kenney 3Dモデル7キット'),
  'D LICENSESのKenney見出し重複なし');

// E: Quaterniusの範囲表記(えびにぎり等も含む)がREADME2面で一致
for (const [label, text] of [['README', readme], ['公開用README', publicReadme]]) {
  ok(text.includes('Food_Monsters、えびにぎり・にぎり・パン'), `E ${label}のQuaternius範囲`);
}

// F: 旧名・撤去済み店主がプレイヤー向け文面に残っていない(セーブ互換の別名表は対象外)
for (const [label, text] of [['あそびかた', index], ['スタッフロール', ending],
  ['README', readme], ['公開用README', publicReadme]]) {
  ok(!/シャッフルさん|いか商人|マスクメロン|ロックチョコゴーレム/.test(text),
    `F ${label}に旧名残りなし`);
}

// G: このテストがpackage.jsonに登録されている
ok((pkg.scripts['test:audit-ag'] || '').includes('test_audit_ag_credits_1225.js')
  && pkg.scripts.test.includes('test_audit_ag_credits_1225.js'), 'G package.json登録');

// H: BGMクレジット接頭辞は全表示面で「BGM: 配布元名」に統一(2026-12-25素材点検)
for (const [label, text] of [['あそびかた', index], ['スタッフロール', ending],
  ['README', readme], ['公開用README', publicReadme], ['LICENSES', licenses]]) {
  for (const name of ['MusMus', '創作堂さくら紅葉', 'PeriTune', '音楽の卵']) {
    ok(text.includes('BGM: ' + name), `H ${label}のBGM接頭辞 ${name}`);
  }
}

// I: Quaterniusは証拠水準を分ける(Food_Monsters=CC0根拠あり、
//    えびにぎり群=申告CC0・入手元キットと同梱License.txt未確認で不明)
ok(licenses.includes('本パックは同梱License.txtと配布ページの両方でCC0の根拠がある'),
  'I LICENSESにFood_MonstersのCC0根拠');
ok(licenses.includes('入手元キットと') && licenses.includes('同梱License.txt未確認のため、CC0ともQALとも確定できず'),
  'I LICENSESにえびにぎり群の未確認明記');

console.log(`\n周AGクレジット一致: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
