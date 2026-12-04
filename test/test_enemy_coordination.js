// 実りのオアシス：敵同士の連携攻撃テスト
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('  [PASS] ' + name); } catch (e) { failed++; console.log('  [FAIL] ' + name + '\n         ' + e.message); } }

test('回り込み地点はプレイヤーの左右に分かれる', () => {
  const start = src.indexOf('function getEventGardenFlankPoint(');
  const end = src.indexOf('\n}\n', start) + 2;
  assert.ok(start >= 0 && end > start, '回り込み地点関数が見つからない');
  const code = src.slice(start, end)
    .replace(/\): \{ x: number; z: number \}/, ')')
    .replace(/: number/g, '');
  const context = {};
  vm.runInNewContext(code + '\nthis.fn = getEventGardenFlankPoint;', context);
  const left = context.fn(0, 0, 0, -10, -1);
  const right = context.fn(0, 0, 0, -10, 1);
  assert.ok(left.x * right.x < 0, '左右の回り込み位置が分離していない');
  assert.ok(Math.abs(Math.hypot(left.x, left.z) - 5.2) < 1e-8);
});

test('正面攻撃の予告中に別個体を連携役へ割り当てる', () => {
  assert.match(src, /const coordinatingLeader = eventGardenFoes\.find\(f => f\.alive && f\.m === 1/);
  assert.match(src, /const flankers = eventGardenFoes\.filter\(f => f\.alive && f !== coordinatingLeader && f\.m === 0 && f\.coordinationCooldown <= 0 && !f\.flees\)/);
  assert.match(src, /flanker\.m = 3/);
});

test('連携役は側面へ移動してから短い予告を経て突進する', () => {
  assert.match(src, /else if \(f\.m === 3\)/);
  assert.match(src, /const flankStep = Math\.min\(flankDist, 4\.2 \* frameDt\)/);
  assert.match(src, /f\.tm = Math\.max\(0\.28, f\.windupDuration \* 0\.72\)/);
  assert.match(src, /f\.dashPattern = 0; \/\/ 挟み込み役は軌道を読みやすい直線攻撃/);
});

test('同時に回り込む敵はリーダー1体につき最大1体で、再連携に待ち時間がある', () => {
  assert.match(src, /flanker\.coordinationCooldown = 5\.0/);
  assert.match(src, /coordinatingLeader\.coordinationCooldown = 5\.0/);
  assert.match(src, /f\.coordinationCooldown = Math\.max\(0/);
});

test('連携クールダウン中の敵は次の回り込み役に再選出されない', () => {
  assert.match(src, /const flankers = eventGardenFoes\.filter\(f => f\.alive && f !== coordinatingLeader && f\.m === 0 && f\.coordinationCooldown <= 0 && !f\.flees\)/);
});

test('連携中の敵は色と向きで回り込み状態を識別できる', () => {
  assert.match(src, /f\.m === 3 \? 0x35c9d0/);
  assert.match(src, /f\.m === 3 \? Math\.atan2\(f\.flankX - f\.x, f\.flankZ - f\.z\)/);
});

console.log(`\n敵連携攻撃テスト: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed ? 1 : 0);
