/*
  ムキムキマン残件 (2026/12/19) の回帰テスト
  - ダイヤショップのジャンケン(勝てば小さな景品・負けても損なし・1日3回)
  - ムキムキマンのボイス配線(録音が届くまで無音)
  実行方法: node test/test_mukimuki_janken_1219.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const shop = read('js/island-shop.ts');
const save = read('js/save.ts');
const voice = read('js/voice.ts');
const scene = read('js/island-scene.ts');
const story = read('js/story.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('== ムキムキマン ジャンケン・ボイス配線 ==');

check('ジャンケンタブがある', shop.includes("id=\"btn-diamond-shop-tab-janken\""));
check('グー・チョキ・パーのボタンがある', shop.includes('btn-janken-${h.id}')
  && shop.includes("{ id: 'rock', label: 'グー'") && shop.includes("{ id: 'paper', label: 'パー'"));
check('1日3回まで', shop.includes('const JANKEN_DAILY_LIMIT = 3;'));
check('勝ち景品はコイン30(ダイヤは増えない)', shop.includes('const JANKEN_WIN_COINS = 30;')
  && !/playMukimukiJanken[\s\S]{0,1200}diamonds \+=/.test(shop));
check('あいこは回数を数えない', (() => {
  const draw = shop.indexOf("voice('mukimuki_janken_draw')");
  const before = shop.slice(Math.max(0, draw - 400), draw);
  return draw > 0 && !before.includes('dailyJankenCount++');
})());
check('勝ち・負けで回数を数える', (shop.match(/dailyJankenCount\+\+/g) || []).length === 2);
check('ジャンケン回数がセーブに入る', save.includes('dailyJankenCount') && save.includes('dailyJankenDayKey'));
check('旧セーブでも読める任意項目', save.includes('dailyJankenCount?: number;'));

['mukimuki_janken_01', 'mukimuki_janken_win', 'mukimuki_janken_lose', 'mukimuki_janken_draw',
 'mukimuki_welcome_01', 'mukimuki_sendoff_01', 'mukimuki_clear_01', 'mukimuki_ship_01', 'mukimuki_island_01',
].forEach((id) => {
  check(`${id} は無音配線済み`, voice.includes(`${id}: null,`));
});
check('ムキムキマンの置き場所は audio/voice/mukimuki/', voice.includes("MUKIMUKI_VOICE_BASE_PATH = 'audio/voice/mukimuki/'"));
check('船・島拡張の案内にボイスIDが付く', scene.includes("voice: 'mukimuki_ship_01'") && scene.includes("voice: 'mukimuki_island_01'"));
check('出迎え・見送り・クリア後のセリフがある', story.includes("voice: 'mukimuki_welcome_01'")
  && story.includes("voice: 'mukimuki_sendoff_01'") && story.includes("voice: 'mukimuki_clear_01'"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
