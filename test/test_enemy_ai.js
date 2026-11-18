// 実りのオアシス: 海賊ゾンビ追跡・予告・直線突進AIの回帰テスト
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  [PASS] ' + name); }
  catch (e) { failed++; console.log('  [FAIL] ' + name + '\n         ' + e.message); }
}
test('敵AIに突進方向と移動済み距離の状態がある', () => {
  assert.match(src, /dashX: number/);
  assert.match(src, /dashZ: number/);
  assert.match(src, /dashTravelled: number/);
});
test('攻撃予告の開始時にプレイヤー方向を固定して突進距離をリセットする', () => {
  const m = src.match(/if \(dist <= f\.attackRange && f\.tm <= 0\) \{[\s\S]*?f\.tm = f\.windupDuration;/);
  assert.ok(m, '予告開始処理がない');
  assert.match(m[0], /f\.dashX = dx \* inv/);
  assert.match(m[0], /f\.dashZ = dz \* inv/);
  assert.match(m[0], /f\.dashTravelled = 0/);
});
test('突進中はプレイヤーを再追尾せず、固定方向へ最大5.7だけ進む', () => {
  const m = src.match(/else if \(f\.m === 2\) \{[\s\S]*?\n    \}/);
  assert.ok(m, '突進移動処理がない');
  assert.match(m[0], /f\.dashX \* step/);
  assert.match(m[0], /f\.dashZ \* step/);
  assert.match(m[0], /maxDistance - f\.dashTravelled/);
  assert.doesNotMatch(m[0], /dx\s*\/\s*dist|dz\s*\/\s*dist/);
  assert.match(src, /f\.m === 2 \? Math\.atan2\(f\.dashX, f\.dashZ\)/, '突進中のモデル向きも固定方向に合わせる');
});
test('敵ごとに直線・蛇行・短距離高速の3パターンを選択する', () => {
  assert.match(src, /dashPattern: number/);
  assert.match(src, /\(f\.archetype \+ f\.spawnCount - 1\) % 3/);
  assert.match(src, /f\.dashPattern === 1/);
  assert.match(src, /Math\.sin\(progress \* Math\.PI \* 2\.2\)/);
  assert.match(src, /f\.dashPattern === 2 \? 4\.2 : 5\.7/);
  assert.match(src, /f\.dashPattern === 2 \? 10\.5 : 8\.4/);
});
test('攻撃予告は個体別の時間、突進は0.68秒で終了する', () => {
  assert.match(src, /f\.tm = f\.windupDuration/);
  assert.match(src, /f\.tm = 0\.68/);
});
test('突進中は敵モデルの向きが固定方向を維持する', () => {
  assert.match(src, /if \(f\.m === 2\) f\.g\.rotation\.y = Math\.atan2\(f\.dashX, f\.dashZ\)/);
});
test('接触判定は移動後の座標から計算する', () => {
  assert.match(src, /const contactDistance = Math\.hypot\(px - f\.x, pz - f\.z\)/);
  assert.match(src, /if \(contactDistance < 1\.35\)/);
});
test('大きなフレーム時間による瞬間移動を抑える', () => {
  assert.match(src, /const frameDt = Math\.min\(Math\.max\(dt, 0\), 0\.05\)/);
});
test('敵ごとに4種類の戦闘気質と間合い・予備動作・隙が設定される', () => {
  assert.match(src, /archetype: number/);
  assert.match(src, /0:猛追型, 1:狡猾型, 2:短気型, 3:重装型/);
  assert.match(src, /f\.attackRange = \[10\.5, 8\.8, 12\.0, 9\.6\]/);
  assert.match(src, /f\.windupDuration = \[0\.58, 0\.88, 0\.42, 1\.05\]/);
  assert.match(src, /f\.recoveryDuration = \[0\.82, 1\.12, 1\.48, 1\.72\]/);
  assert.match(src, /f\.chaseSpeed = \[3\.15, 2\.55, 3\.65, 2\.25\]/);
});
test('性格ごとに警告色・震え・突進性能が変化する', () => {
  assert.match(src, /const warningColors = \[0xff3030, 0xffb52e, 0xff4d75, 0x9b7cff\]/);
  assert.match(src, /const shakeAmount = \[0\.14, 0\.09, 0\.19, 0\.06\]/);
  assert.match(src, /f\.archetype === 3 \? 0\.88/);
  assert.match(src, /f\.archetype === 2 \? 1\.16/);
});
test('再スポーン時に突進状態を初期化する', () => {
  const m = src.match(/function spawnEventGardenFoe\([\s\S]*?\n\}/);
  assert.ok(m);
  assert.match(m[0], /f\.dashX = 0/);
  assert.match(m[0], /f\.dashZ = 0/);
  assert.match(m[0], /f\.dashTravelled = 0/);
  assert.match(m[0], /f\.dashPattern = 0/);
  assert.match(m[0], /f\.dashSide = 1/);
});
console.log(`\n敵AIテスト: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed ? 1 : 0);
