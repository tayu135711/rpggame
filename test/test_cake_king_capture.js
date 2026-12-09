/*
  バースデーケーキ王の捕獲と図鑑分母の入手可能性・回帰テスト (2026/12/09 追加)
  ユーザー指摘「バースデーケ王は弁当に詰めれないです」への対応。
  ステージ1のボスはデータ上は捕獲可能で図鑑の分母に入っているのに、
  戦闘側で常時捕獲不可になっており、全図鑑達成ができなかった。
  修正: 初回クリア前だけ捕獲不可(倒して物語を進める)、クリア後の再戦では捕獲できる。
  あわせて、図鑑の分母(uncatchable を除く全種)すべてに入手経路があることを固定する。
  実行方法: node test/test_cake_king_capture.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');
const configSrc = read('js/config.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    const between = src.slice(closeParen + 1, brace).trim();
    if (/[:<]\s*$/.test(between)) continue;
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      return code.code;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('extract failed: ' + name);
}

// ---- 1. isCurrentEnemyUncatchable の挙動 ----
{
  const fnCode = extractFunction(battleUi, 'isCurrentEnemyUncatchable');
  const run = (stageNo, cleared, enemy) => {
    const sandbox = {
      window: { currentEnemy: () => enemy },
      currentStageNo: stageNo,
      isStageCleared: (no) => !!cleared && no === 1,
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fnCode + '\n;globalThis.__f = isCurrentEnemyUncatchable;', sandbox);
    return sandbox.__f();
  };
  const cakeKing = { isBoss: true, type: { name: 'バースデーケーキ王' } };
  check('ステージ1ボス・初回クリア前は捕獲不可', run(1, false, cakeKing) === true);
  check('ステージ1ボス・クリア後の再戦は捕獲できる', run(1, true, cakeKing) === false);
  check('他ステージのボスは捕獲できる', run(2, false, { isBoss: true, type: { name: '羊羹将軍' } }) === false);
  check('試練(ステージ10)のステージ1ボス再戦は捕獲できる', run(10, false, cakeKing) === false);
  check('uncatchable の種は捕獲不可のまま', run(3, true, { isBoss: false, type: { name: '海の精霊', uncatchable: true } }) === true);
  check('光で復活した敵は捕獲不可のまま', run(3, true, { isBoss: false, revivedByLight: true, type: { name: 'x' } }) === true);
  check('トレーナー戦の敵は捕獲不可のまま', run(3, true, { isBoss: false, isTrainerBattle: true, type: { name: 'x' } }) === true);
  check('通常の敵は捕獲できる', run(1, false, { isBoss: false, type: { name: 'チョコドロップ' } }) === false);
}

// ---- 2. 配線(UIを経由しない捕獲実行側の守りとボタン説明) ----
check('捕獲実行側もクリア後再戦を許す守りになっている',
  /stage1BossFirstClear/.test(battleCommands) && /isStageCleared\(1\)/.test(battleCommands));
check('常時不可の旧ガードが残っていない',
  !/e\.type\.uncatchable \|\| \(currentStageNo === 1 && e\.isBoss\)/.test(battleCommands));
check('ボタンの説明で再戦捕獲が分かる',
  battleUi.includes('ステージ1のボスは クリア後の再戦で 弁当につめられるよ'));
check('ボス捕獲の成功率補正は現行どおり残っている',
  /BOSS_CATCH_PENALTY/.test(battleCommands) && /e\.isBoss \|\| \(e as any\)\.isGuardBoss/.test(battleCommands));

// ---- 3. 図鑑分母の入手可能性監査 ----
{
  const parts = enemyTypesSrc.split(/\n\s*\{ name: '/).slice(1);
  const types = parts.map((p) => {
    const name = p.split("'")[0];
    const head = p.slice(0, 600);
    const cm = /catchMod: ([\d.]+)/.exec(head);
    return { name, uncatchable: /uncatchable: true/.test(head), catchMod: cm ? parseFloat(cm[1]) : null };
  });
  check('敵種は81種', types.length === 81, 'got ' + types.length);
  const capturable = types.map((t, i) => ({ ...t, idx: i })).filter((t) => !t.uncatchable);
  check('捕獲可能な種は65種(図鑑の分母)', capturable.length === 65, 'got ' + capturable.length);
  check('バースデーケーキ王は捕獲可能種に入っている',
    capturable.some((t) => t.name === 'バースデーケーキ王'));
  check('捕獲可能種は全て catchMod > 0(成功率が0にならない)',
    capturable.every((t) => typeof t.catchMod === 'number' && t.catchMod > 0),
    capturable.filter((t) => !(t.catchMod > 0)).map((t) => t.name).join(','));

  const poolBlock = /STAGE_MOB_TYPE_IDX[^=]*=\s*\{([\s\S]*?)\n\};/.exec(configSrc)[1];
  const sources = new Set();
  for (const m of poolBlock.matchAll(/(\d+):\s*\[([\d,\s]+)\]/g)) {
    for (const x of m[2].split(',')) if (x.trim()) sources.add(parseInt(x, 10));
  }
  const bossMap = /STAGE_BOSS_TYPE_IDX[^=]*=\s*\{([^}]*)\}/.exec(configSrc)[1];
  for (const m of bossMap.matchAll(/(\d+):\s*(\d+)/g)) sources.add(parseInt(m[2], 10));
  const extraMap = /MONSTER_HOME_STAGE_EXTRA[^=]*=\s*\{([^}]*)\}/.exec(configSrc)[1];
  for (const m of extraMap.matchAll(/(\d+):\s*(\d+)/g)) sources.add(parseInt(m[1], 10));

  const noSource = capturable.filter((t) => !sources.has(t.idx));
  check('捕獲可能種は全て出現表(雑魚プール/ボス/固定配置)にある',
    noSource.length === 0, noSource.map((t) => t.idx + ':' + t.name).join(', '));

  // 固定配置(EXTRA)の捕獲可能種は、具体的な入手経路がコードにあること
  const stage9 = read('js/maze-stage9.ts');
  const stage11 = read('js/maze-stage11.ts');
  const mazeGen = read('js/maze-generate.ts');
  const grants = read('js/maze-stage14-16.ts') + read('js/event-stage.ts');
  check('ステージ9の衛兵隊長3種が出現する',
    /spawnEnemy\(0, enemyZ, \[36\]/.test(stage9) && /spawnEnemy\(0, enemyZ, \[37\]/.test(stage9) && /spawnEnemy\(0, enemyZ, \[38\]/.test(stage9));
  check('捕獲でステージ9の次のゲートが開く配線がある',
    /onArenaEnemyCleared/.test(battleUi) && /showPostBattlePopups/.test(battleUi));
  check('ステージ11のおにぎりロードがボスとして出現する', /spawnBoss\(x, z, 40\)/.test(stage11));
  check('板チョコは壁ミミックとして出現し捕獲できる',
    /function spawnChocoBar/.test(mazeGen) && /ミミックと違い捕獲できる/.test(mazeGen));
  for (const spirit of ['麹の精', 'ブルーチーズの精', '梅干しの精', 'マカロンの精', 'シャーベットの精']) {
    check(`${spirit} は物語/イベント加入で入手できる`,
      new RegExp(`grantRecruitByName\\('${spirit}'`).test(grants));
  }
  check('物語加入でも図鑑登録と達成判定が走る',
    /markMonsterCaught\(type\.name\)/.test(grants) && /checkDexMilestones\(\)/.test(grants));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
