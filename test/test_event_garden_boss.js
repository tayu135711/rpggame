// 実りのオアシス: 船長(ボス)の登場・再戦まわりの回帰テスト (2026/11/17)
// 倒した直後の1体で、体力0の船長が復活して「1回踏むだけで毎回報酬」になる不具合を防ぐ。
// 2026/12/06 変更(海賊刷新): 「8体撃退で出現・再戦」は廃止。影は来訪時から源泉にいて、
// 倒した訪問の間だけ消え、次の来訪で体力・体力玉とも戻って再戦できる。
// 海賊ゾンビ狩りは船長・クリアの条件ではなくなった(記録・討伐報酬・今日の目標は残る)。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  [PASS] ' + name); }
  catch (e) { failed++; console.log('  [FAIL] ' + name + '\n         ' + e.message); }
}

test('船長の影は撃退数に関係なく来訪時から出現する(狩りは出現条件ではない)', () => {
  const start = src.indexOf('function buildEventGardenBoss');
  const buildSrc = src.slice(start, src.indexOf('\n}\n', start) + 3);
  assert.match(buildSrc, /group\.visible = true;/, '影は最初から表示される');
  assert.doesNotMatch(buildSrc, /piratesDefeated >= 8/, '撃退数で出現を塞がない');
  assert.doesNotMatch(src, /EVENT_GARDEN_BOSS_REMATCH_KILLS/, '再戦に必要な撃退数の定数は廃止');
  assert.doesNotMatch(src, /killsSinceBoss >=/, '再戦カウンターは出現条件に使わない');
});
test('海賊を倒しても、その訪問の間は影は復活しない(倒した直後の復活バグ防止)', () => {
  const start = src.indexOf('function defeatEventGardenFoe');
  const foeSrc = src.slice(start, src.indexOf('\n}\n', start) + 3);
  assert.doesNotMatch(foeSrc, /eventGardenBoss\.visible = true/, '撃破処理の中で影を再表示しない');
  assert.match(foeSrc, /eventGardenProgress\.piratesDefeated \+= 1;/, '撃退数の記録は残る');
  assert.match(foeSrc, /eventGardenProgress\.killsSinceBoss\+\+/, '再戦カウンターは記録として数え続ける');
});
test('再戦の体力は来訪時(setup)に戻り、体力玉は生成時に表示される', () => {
  const setupStart = src.indexOf('function setupEventStageGarden');
  const setupSrc = src.slice(setupStart, src.indexOf('\n}\n', setupStart) + 3);
  assert.match(setupSrc, /eventGardenBossHp = 3;/, '来訪のたびに体力を3へ戻す');
  const start = src.indexOf('function buildEventGardenBoss');
  const buildSrc = src.slice(start, src.indexOf('\n}\n', start) + 3);
  assert.match(buildSrc, /hpOrbs\.push\(orb\)/, '体力玉は生成される(生成時は表示状態)');
});
test('船長を倒したら、再戦までの撃退数を0から数え直す', () => {
  const m = src.match(/function defeatEventGardenBoss\(\): void \{[\s\S]*?\n\}/);
  assert.ok(m);
  assert.match(m[0], /eventGardenProgress\.killsSinceBoss = 0;/);
});
// 2026/12/03 変更(cp): 再戦カウンターはセーブに残す。島を出ても・入り直しても0に戻らない。
// 以前は「島を出る・入り直すときもリセットする」が仕様だったが、8体ためて帰ると無駄になるためやめた。
test('再戦カウントはセーブに残り、島を出る・入り直すときもリセットされない', () => {
  assert.match(src, /killsSinceBoss: Math\.max\(0, Math\.floor\(eventGardenProgress\.killsSinceBoss/);
  assert.match(src, /killsSinceBoss: Math\.max\(0, Math\.floor\(Number\(raw\.killsSinceBoss\)/);
  const leaveStart = src.indexOf('function leaveEventGardenStage');
  const leaveSrc = src.slice(leaveStart, src.indexOf('\n}\n', leaveStart) + 3);
  assert.doesNotMatch(leaveSrc, /eventGardenProgress\.killsSinceBoss = 0;/, '島を出るときにリセットしてはいけない');
  const setupStart = src.indexOf('function setupEventStageGarden');
  const setupSrc = src.slice(setupStart, src.indexOf('\n}\n', setupStart) + 3);
  assert.doesNotMatch(setupSrc, /eventGardenProgress\.killsSinceBoss = 0;/, '入り直すときにリセットしてはいけない');
});
test('撃退数・船長勝利・受け取り済み報酬はセーブに入り、復元時に二重受け取りできない形で読む', () => {
  assert.match(src, /claimedMilestones: Array\.isArray/);
  assert.match(src, /claimedBossMilestones: Array\.isArray/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'js', 'save.ts'), 'utf8'), /restoreEventGardenSaveState\(data\.eventGarden/);
});


// ---- 2026/11/21 追加: 船長の影は「ジャンプ操作が無くても」倒せる(以前は倒せないバグだった) ----
// このゲームにはジャンプ操作が無く、プレイヤーの高さ(py)はいつも0。以前は「py > 0.85」でないと当たらず、
// 船長の影が永遠に倒せなかった(=難破船にも行けなかった)。
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
test('船長の影の判定に「プレイヤーの高さ(ジャンプ)」を条件にしていない', () => {
  assert.ok(!/py\s*>\s*0\.\d+/.test(src), 'event-stage.ts に高さの条件(py > ...)が残っている');
  assert.doesNotMatch(src, /function updateEventGardenBoss\([^)]*py/);
});
// 2026/12/03 変更(cp): 船長の影は当たるたびに逃げる。間隔も変わる(1回目→1.05秒、2回目→1.35秒)。
// 逃げたあとは追いかけてぶつかる必要があるので、テストでは当てるたびに影をプレイヤーのそばへ戻す(追いかけたつもり)。
test('地面にいる(高さ0の)ままぶつかるだけで、船長の影は3回で倒れる', () => {
  const start = src.indexOf('function updateEventGardenBoss');
  const fnSrc = src.slice(start, src.indexOf('\n}\n', start) + 3);
  const hpOrbs = [{ visible: true }, { visible: true }, { visible: true }];
  const log = { defeated: 0, toasts: [] };
  const ctx = {
    eventGardenBoss: { visible: true, position: { x: 0, y: 0, z: 0 }, rotation: { y: 0 }, scale: { set() {} }, children: [], userData: { hpOrbs } },
    eventGardenBossHp: 3, eventGardenBossCooldown: 0, eventGardenBossPromptCooldown: 0, eventGardenTime: 0,
    spawnGardenBurst() {}, updateEventGardenQuestHud() {},
    defeatEventGardenBoss() { log.defeated++; },
    window: { setTimeout: () => 0, showToast: (m) => log.toasts.push(m) },
  };
  vm.createContext(ctx);
  vm.runInContext(transformSync(path.join(__dirname, '..', 'js', 'event-stage.ts'), fnSrc).code, ctx);
  const nearPlayer = () => { ctx.eventGardenBoss.position.x = 0.8; ctx.eventGardenBoss.position.z = 0.6; };
  const step = (dt) => ctx.updateEventGardenBoss(dt, 0.8, 0.6); // 距離1.0(2.15以内)。高さの引数は無い
  step(0.016);
  assert.strictEqual(ctx.eventGardenBossHp, 2, '1回ぶつかると HP 3 → 2');
  assert.ok(log.toasts.some(m => m.includes('逃げた')), '1回当てると影は逃げる');
  nearPlayer();
  step(0.016);
  assert.strictEqual(ctx.eventGardenBossHp, 2, '当たった直後は(1.05秒の間)次が当たらない');
  nearPlayer();
  step(1.1);
  assert.strictEqual(ctx.eventGardenBossHp, 1, '間をおいて2回目で HP 1');
  nearPlayer();
  step(1.1);
  assert.strictEqual(ctx.eventGardenBossHp, 1, '2回目のあとは間隔が長く(1.35秒)、1.1秒では次が当たらない');
  nearPlayer();
  step(1.4);
  assert.strictEqual(ctx.eventGardenBossHp, 0, '3回目で HP 0');
  assert.strictEqual(log.defeated, 1, '倒した処理(defeatEventGardenBoss)が1回だけ呼ばれる');
  assert.ok(hpOrbs.every(o => o.visible === false), '体力玉が全部消える');
  assert.ok(log.toasts.some(m => m.includes('船長の影のHP 2/3')), 'ヒットの表示が出る');
});
test('遠く(2.15より離れている)ではぶつからない', () => {
  const start = src.indexOf('function updateEventGardenBoss');
  const fnSrc = src.slice(start, src.indexOf('\n}\n', start) + 3);
  const ctx = {
    eventGardenBoss: { visible: true, position: { x: 0, y: 0, z: 0 }, rotation: { y: 0 }, scale: { set() {} }, children: [], userData: { hpOrbs: [] } },
    eventGardenBossHp: 3, eventGardenBossCooldown: 0, eventGardenBossPromptCooldown: 0, eventGardenTime: 0,
    spawnGardenBurst() {}, updateEventGardenQuestHud() {}, defeatEventGardenBoss() {}, window: { setTimeout: () => 0, showToast() {} },
  };
  vm.createContext(ctx);
  vm.runInContext(transformSync(path.join(__dirname, '..', 'js', 'event-stage.ts'), fnSrc).code, ctx);
  ctx.updateEventGardenBoss(0.016, 5, 5);
  assert.strictEqual(ctx.eventGardenBossHp, 3);
});
test('説明文に「ジャンプ」を要求する文言が残っていない(ジャンプ操作が無いため)', () => {
  const texts = [src, fs.readFileSync(path.join(__dirname, '..', 'js', 'island-stage.ts'), 'utf8')].join('\n');
  const bad = texts.split('\n').filter(l => /ジャンプ/.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l) && !/isJumpStomp/.test(l));
  assert.deepStrictEqual(bad, [], bad.join('\n'));
});

console.log(`\n船長の再戦テスト: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed ? 1 : 0);
