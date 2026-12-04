const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const stageSource = fs.readFileSync(path.join(__dirname, '..', 'js/maze-stage14-16.ts'), 'utf8');
const mazeSource = fs.readFileSync(path.join(__dirname, '..', 'js/maze-generate.ts'), 'utf8');
const calculateDrift = loadActualFunction(
  'js/maze-stage14-16.ts',
  'calculateLateStageEventDrift',
).invoke;
const drift = (...args) => JSON.stringify(calculateDrift(...args));

// 2026/12/04 変更(海賊ステージ作り替え): 101の大波は「甲板だけ・入口(南)へ押し流す」に
// 仕様変更したため、101の検証も新しい仕様に合わせた(102〜104は従来どおり)。
assert.strictEqual(drift(101, 0, 20, 13999, []), '{"dx":0,"dz":0}', '船の波が来る前は流されない');
assert.strictEqual(drift(101, 0, 20, 14000, []), '{"dx":0,"dz":3}', '大波は甲板のプレイヤーを入口(南)へ押し流す');
assert.strictEqual(drift(101, 0, 0, 14000, []), '{"dx":0,"dz":0}', '船室・宝物庫では大波に流されない');
assert.strictEqual(drift(101, -10, 19, 14000, [{ x: -10, z: 19, r: 2.8 }]), '{"dx":0,"dz":0}', '安全地帯(マストの陰)では流されない');
assert.strictEqual(drift(101, 0, 20, 38000, []), '{"dx":0,"dz":3}', '次の波も同じく入口へ押し流す(向きは変わらない)');

const belts = [{ x: 0, z: 0, dx: 1, dz: 0 }];
assert.strictEqual(drift(102, 1, 0, 0, belts), '{"dx":1.2,"dz":0}', '倉庫ベルトは近くのプレイヤーを矢印方向へ運ぶ');
assert.strictEqual(drift(102, 2, 0, 0, belts), '{"dx":0,"dz":0}', '倉庫ベルトの外では流されない');

const vents = [{ x: 0, z: 0 }];
assert.strictEqual(drift(103, 2, 0, 7200, vents), '{"dx":1.35,"dz":0}', '熱風の時間帯は噴出口から離れる向きに押す');
assert.strictEqual(drift(103, 2, 0, 7199, vents), '{"dx":0,"dz":0}', '予告期間中は熱風を噴かない');

const gravity = [{ x: 0, z: 0 }];
assert.strictEqual(drift(104, 2, 0, 0, gravity), '{"dx":0,"dz":0.85}', '重力異常は中心の周りへ回す');
assert.strictEqual(drift(104, 4, 0, 0, gravity), '{"dx":0,"dz":0}', '重力異常の範囲外では影響しない');
assert(stageSource.includes('function disposeLateStageEventMechanic()')
  && /function clearStageObjects\(\): void \{[\s\S]*?disposeLateStageEventMechanic/.test(mazeSource),
  'ステージ切替時にギミック用マテリアルと状態を破棄する');

console.log('Event stage gimmick tests passed: wave, conveyor, heat gust, and gravity drift.');
