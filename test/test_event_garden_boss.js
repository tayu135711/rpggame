// 実りのオアシス: 船長(ボス)の再戦まわりの回帰テスト (2026/11/17)
// 倒した直後の1体で、体力0の船長が復活して「1回踏むだけで毎回報酬」になる不具合を防ぐ。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  [PASS] ' + name); }
  catch (e) { failed++; console.log('  [FAIL] ' + name + '\n         ' + e.message); }
}

test('船長の再戦は「倒してから海賊ゾンビ8体」で登場し、体力と体力玉を戻す', () => {
  assert.match(src, /EVENT_GARDEN_BOSS_REMATCH_KILLS = 8/);
  assert.match(src, /eventGardenKillsSinceBoss >= EVENT_GARDEN_BOSS_REMATCH_KILLS/);
  const m = src.match(/const appears = [\s\S]*?eventGardenBoss\.visible = true;/);
  assert.ok(m, '登場処理が見つからない');
  assert.match(m[0], /eventGardenBossHp = 3;/, '登場のたびに体力を3へ戻す');
  assert.match(m[0], /hpOrbs[\s\S]*orb\.visible = true/, '体力玉も表示し直す');
});
test('船長を倒したら、再戦までの撃退数を0から数え直す', () => {
  const m = src.match(/function defeatEventGardenBoss\(\): void \{[\s\S]*?\n\}/);
  assert.ok(m);
  assert.match(m[0], /eventGardenKillsSinceBoss = 0;/);
});
test('島を出る・入り直すときも、再戦カウントをリセットする', () => {
  assert.ok((src.match(/eventGardenKillsSinceBoss = 0;/g) || []).length >= 3);
});
test('撃退数・船長勝利・受け取り済み報酬はセーブに入り、復元時に二重受け取りできない形で読む', () => {
  assert.match(src, /claimedMilestones: Array\.isArray/);
  assert.match(src, /claimedBossMilestones: Array\.isArray/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'js', 'save.ts'), 'utf8'), /restoreEventGardenSaveState\(data\.eventGarden/);
});

console.log(`\n船長の再戦テスト: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed ? 1 : 0);
