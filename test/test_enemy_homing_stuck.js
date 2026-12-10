/*
  敵の帰巣の詰み検知テスト (2026/12/09 夜間点検で確定した不具合の再発防止)
   ・帰巣中にホーム距離が数秒間縮まらなければ、ホームを現在位置へ再設定して
     通常徘徊に戻ること（壁へ無期限に押し続けない）
   ・進捗がある間は打ち切らないこと
   ・帰巣が始まるたびに進捗監視がリセットされること
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const strip = (code, name = 'x.ts') => transformSync(path.join(root, name), code).code;
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  return src.slice(s, src.indexOf('\n}\n', s) + 3);
}

const main = read('js/main.ts');
check('進捗監視ヘルパー updateEnemyHomeProgress がある', main.includes('function updateEnemyHomeProgress'));
check('帰巣ループから進捗監視が呼ばれている', /updateEnemyHomeProgress\(e, homeDistNow, dt\)/.test(main));

const code = strip([
  'const ENEMY_HOME_RADIUS = 3.4;',
  ...(main.includes('ENEMY_HOME_STUCK_SECONDS')
    ? [main.slice(main.indexOf('const ENEMY_HOME_STUCK_SECONDS'), main.indexOf(';', main.indexOf('const ENEMY_HOME_STUCK_SECONDS')) + 1)]
    : []),
  sliceFn(main, 'pickEnemyWanderTarget'),
  ...(main.includes('function updateEnemyHomeProgress') ? [sliceFn(main, 'updateEnemyHomeProgress')] : []),
  'globalThis.__api = { pickEnemyWanderTarget, updateEnemyHomeProgress: (typeof updateEnemyHomeProgress === "function") ? updateEnemyHomeProgress : null };',
].join('\n'), 'js/main.ts');

const sandbox = { console, Math };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const { pickEnemyWanderTarget, updateEnemyHomeProgress } = sandbox.__api;

function makeEnemy(x, z, homeX, homeZ) {
  return {
    mesh: { position: { x, z } },
    homeX, homeZ,
    returningHome: false,
    wanderTimer: 0,
    homePathTimer: 0,
    homePath: [],
    wanderTarget: { x: 0, z: 0, set(nx, _y, nz) { this.x = nx; this.z = nz; } },
  };
}

if (updateEnemyHomeProgress) {
  console.log('\n[詰み検知: 距離が縮まらなければ打ち切る]');
  {
    const e = makeEnemy(10, 0, 0, 0);
    pickEnemyWanderTarget(e);
    check('帰巣モードに入る', e.returningHome === true);
    let gaveUp = false;
    for (let i = 0; i < 100 && !gaveUp; i++) gaveUp = updateEnemyHomeProgress(e, 10, 0.1); // 壁に阻まれ距離不変
    check('数秒で打ち切る', gaveUp === true);
    check('ホームが現在位置へ再設定される', e.homeX === 10 && e.homeZ === 0, `${e.homeX},${e.homeZ}`);
    check('帰巣モードが終わる', e.returningHome === false);
    pickEnemyWanderTarget(e);
    check('通常徘徊に戻る（新しいホームの近くを選ぶ）',
      e.returningHome === false && Math.hypot(e.wanderTarget.x - 10, e.wanderTarget.z - 0) <= 3.4);
  }

  console.log('\n[進捗がある間は打ち切らない]');
  {
    const e = makeEnemy(20, 0, 0, 0);
    pickEnemyWanderTarget(e);
    let gaveUp = false;
    let dist = 20;
    for (let i = 0; i < 200; i++) { dist -= 0.05; if (updateEnemyHomeProgress(e, dist, 0.1)) { gaveUp = true; break; } }
    check('少しずつ近づいていれば打ち切らない', gaveUp === false);
    check('ホームは元のまま', e.homeX === 0 && e.homeZ === 0);
  }

  console.log('\n[進捗が途切れたらそこから数える]');
  {
    const e = makeEnemy(10, 0, 0, 0);
    pickEnemyWanderTarget(e);
    updateEnemyHomeProgress(e, 10, 0.1);
    updateEnemyHomeProgress(e, 9, 0.1); // 進捗あり
    let gaveUpAt = -1;
    for (let i = 0; i < 100; i++) { if (updateEnemyHomeProgress(e, 9, 0.1)) { gaveUpAt = i; break; } }
    check('進捗停止から数秒で打ち切る', gaveUpAt >= 0 && gaveUpAt < 60, String(gaveUpAt));
  }

  console.log('\n[帰巣中の選び直しで監視がリセットされない]');
  {
    // 2026/12/10 追加(再点検): 徘徊ループは2〜5秒ごとに選び直すため、
    // 選び直しのたびに監視をリセットすると壁張り付きの打ち切りが遅れていた
    const e = makeEnemy(10, 0, 0, 0);
    pickEnemyWanderTarget(e);
    let gaveUpAt = -1;
    for (let i = 0; i < 200; i++) {
      if (i % 20 === 19) pickEnemyWanderTarget(e); // 2秒ごとに選び直し
      if (updateEnemyHomeProgress(e, 10, 0.1)) { gaveUpAt = i; break; }
    }
    check('選び直しを繰り返しても約4秒で打ち切る', gaveUpAt >= 35 && gaveUpAt <= 50, String(gaveUpAt));
  }

  console.log('\n[帰巣の再開で監視がリセットされる]');
  {
    const e = makeEnemy(10, 0, 0, 0);
    pickEnemyWanderTarget(e);
    for (let i = 0; i < 30; i++) updateEnemyHomeProgress(e, 10, 0.1); // 3秒詰みかけ
    e.mesh.position.x = 30; // 追跡で遠くへ離れた想定
    pickEnemyWanderTarget(e); // 帰巣を選び直す
    let gaveUp = false;
    for (let i = 0; i < 30; i++) { if (updateEnemyHomeProgress(e, 30, 0.1)) gaveUp = true; }
    check('選び直し直後はすぐ打ち切らない', gaveUp === false);
  }
} else {
  check('updateEnemyHomeProgress が存在する', false);
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
