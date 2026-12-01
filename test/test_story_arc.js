/*
  ストーリーの筋のテスト (2026/11/30 追加)
   ・主人公の「記憶喪失」設定をやめた(うまいもの探しの旅の途中で難破した旅人)ので、台本に前提が残っていない
   ・主人公(あなた)の一人称「ぼく」「わたし」が無い(見た目が男女どちらでも自然に読める)
   ・ステージ14〜16の各ボスに「その守り方を信じる理由」があり、16の導入で海の底の気配とつながる
   ・最後の食卓で、タケオの疼きの決着と旅の目的の回収が出る
*/
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'js/story.ts'), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
// STORY の { key: [ ... ], } を、キーごとに切り出す
const body = src.slice(src.indexOf('const STORY'));
const keys = [...body.matchAll(/^ {2}(\w+): \[/gm)];
const block = (k) => {
  const i = keys.findIndex(m => m[1] === k);
  if (i < 0) return '';
  return body.slice(keys[i].index, i + 1 < keys.length ? keys[i + 1].index : body.length);
};
const heroLines = [...body.matchAll(/name: 'あなた', text: '([^']*)'/g)].map(m => m[1]);

console.log('\n[記憶喪失の設定をやめた]');
check('冒頭が、うまいもの探しの旅の途中での難破になっている', block('opening').includes('うまいものを求めて') && !block('opening').includes('だれ……'));
check('タケオとの初対面に、記憶喪失の前提が残っていない', !/思い出せない|記憶のない/.test(block('takeoFirstMeeting')));
check('主人公のセリフに「だれ……？」「思い出せない」が残っていない', !heroLines.some(t => /だれ……|思い出せ/.test(t)));

console.log('\n[主人公の一人称]');
const withPronoun = heroLines.filter(t => /ぼく|わたし/.test(t));
check('主人公(あなた)のセリフに「ぼく」「わたし」が無い', withPronoun.length === 0, withPronoun.join(' / '));

console.log('\n[ステージ14〜16の厚み]');
check('14: キーンとひめが「凍らせた理由(守りたかった)」を話す', block('stage14BossIntro').includes('傷んでしまった') && block('stage14BossIntro').includes('凍らせたのよ'));
check('15: 高野豆腐将軍が「水を断った理由(仲間を失った)」を話す', block('stage15BossIntro').includes('黒い霧') && block('stage15BossIntro').includes('水を断った'));
check('16: 導入で、封印のゆるみ=海の底の気配=島の異変がつながり、タケオの声にも触れる', (() => {
  const b = block('stage16Intro');
  return b.includes('海の底') && b.includes('傷みやすく') && b.includes('タケオ');
})());
check('16: 龍のひげ飴の精が「ひとりで支えてきた重さ」を話す', block('stage16BossIntro').includes('ひとりきり'));
check('16: 最後の勝利のあと、島の異変(気配)が消える描写がある', block('stage16FinalVictory').includes('すうっと消えていった'));

console.log('\n[最後の食卓]');
const feast = block('finalFeast');
check('タケオの疼きが止んだことが語られる', feast.includes('胸の奥が疼いてた') && feast.includes('ぴたりと止んでる'));
check('旅の目的(うまいものを探して)が、みんなで食べるごはんで回収される', feast.includes('うまいものを探して') && feast.includes('みんなで食べる'));

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
