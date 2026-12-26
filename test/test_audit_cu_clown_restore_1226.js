/*
  周CU: ピエロ劇場・ダーツ・おにごっこ追跡 2巡目(セーブ置き換え境界の横展開)
  - 劇場を開いたまま/ダーツを投げた直後/追跡中にセーブ競合控え復元・
    ファイル読み込みで冒険が置き換わったら、置き換え前の報酬・追跡・
    戦闘開始が置き換え後の冒険で成立しないか
  - 確認ダイアログ・会話明け・遅延処理の残留でも同じ境界が効くか
  - 結果表示中に的が回り続け、刺さったダーツと判定区画がずれないか
  - 的の割合40/30/22.5/7.5・時間上限45秒/75秒・強さ・報酬・セーブ形式は不変
  実行方法: node test/test_audit_cu_clown_restore_1226.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const maze = read('js/maze-generate.ts');
const save = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); }
}
function fnBody(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return '';
  let depth = 0; const brace = src.indexOf('{', start);
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  return src.slice(start);
}

console.log('\n[復元時に劇場・遅延・追跡を畳む(実関数)]');
function resetCtx(opts = {}) {
  const faded = [];
  const enemy = { alive: true, mesh: { id: 'chaser' } };
  const elder = { completed: false, promptAnswered: false, mesh: { id: 'elder' } };
  const ctx = {
    window: { nightmareStagingActive: !!opts.staging, scene: { remove() {} } },
    document: { getElementById: () => ({ classList: { remove() {} } }) },
    clownTheaterState: opts.phase ? { phase: opts.phase, elder } : null,
    clownFieldTimers: [{ kind: 'roulette' }],
    nightmareChaseActive: !!opts.chase,
    nightmareChaseEnemy: opts.chase ? enemy : null,
    nightmareChaseElapsed: 30,
    clownTagStartStageNo: 5,
    enemies: opts.chase ? [enemy] : [],
    closeClownTheater() { ctx.clownTheaterState = null; },
    beginEnemyMeshFadeOut: (m) => faded.push(m.id),
    disposeStageGeometry() {},
    nightmareChaseSetVignette() {},
  };
  const loaded = loadActualFunction('js/maze-generate.ts', 'resetClownTheaterForSaveRestore', ctx);
  return { fn: loaded.invoke, ctx: loaded.context, elder, enemy, faded };
}
{
  const c = resetCtx({ phase: 'result', chase: true, staging: true });
  c.fn();
  check('投げた後の劇場は消費済みとして片付ける(再挑戦で回避できない)',
    c.elder.completed === true && c.faded.includes('elder'));
  check('追跡は終了し敵一覧から外れる(置き換え後の冒険で戦闘が始まらない)',
    c.ctx.nightmareChaseActive === false && c.ctx.enemies.length === 0
    && c.ctx.nightmareChaseEnemy === null && c.enemy.alive === false);
  check('遅延処理と悪夢登場の停止旗を残さない',
    c.ctx.clownFieldTimers.length === 0 && c.ctx.window.nightmareStagingActive === false);
}
{
  const c = resetCtx({ phase: 'aim' });
  c.fn();
  check('投げる前の劇場は未消費のまま閉じる(従来どおり再挑戦できる)',
    c.elder.completed === false && c.elder.promptAnswered === true);
}
{
  const c = resetCtx({});
  c.fn();
  check('劇場も追跡も無いときは何も壊さない', c.ctx.clownFieldTimers.length === 0);
}

console.log('\n[残留経路の冒険一致ガード]');
check('劇場は開いた時点の冒険を覚え、置き換わっていたら結果を成立させない',
  maze.includes('openedStoryFlags: clownOpenedStoryFlags()')
  && fnBody(maze, 'finishClownTheater').includes('clownAdventureReplaced(state.openedStoryFlags)'));
check('遅延処理は予約時点の冒険を覚え、置き換わっていたら報酬・登場を成立させない',
  fnBody(maze, 'scheduleClownFieldTimer').includes('clownOpenedStoryFlags()')
  && fnBody(maze, 'updateClownFieldTimers').includes('clownAdventureReplaced(t.openedStoryFlags)'));
check('声かけ確認中に置き換わっていたら劇場を開かない',
  maze.includes('clownAdventureReplaced(offeredStoryFlags)'));
check('会話明けのおにごっこ開始(通常・悪夢とも)は冒険一致も確認する',
  (maze.match(/clownAdventureReplaced\(tagStoryFlags\)/g) || []).length >= 2);
check('セーブ復元の成功経路でピエロ状態を畳む',
  save.includes('resetClownTheaterForSaveRestore')
  && maze.includes('(window as any).resetClownTheaterForSaveRestore = resetClownTheaterForSaveRestore'));

console.log('\n[的の表示と判定・数値の不変]');
check('結果表示中は的を止め、刺さったダーツと判定区画をずらさない',
  maze.includes("state.phase === 'result' ? 0 : 1"));
check('的の割合40/30/22.5/7.5は不変',
  maze.includes('span: 0.40') && maze.includes('span: 0.30')
  && maze.includes('span: 0.225') && maze.includes('span: 0.075'));
check('おにごっこ時間上限45秒/75秒は不変',
  maze.includes('const CLOWN_TAG_TIME_LIMIT = 45;')
  && maze.includes('const NIGHTMARE_CHASE_TIME_LIMIT = 75;'));
check('投げた後のキャンセル不可(周AX)は維持',
  fnBody(maze, 'finishClownTheater').includes("if (!result && state.phase !== 'aim') return;"));
check('package.jsonのtestに登録済み',
  pkg.scripts.test.includes('test_audit_cu_clown_restore_1226.js'));

console.log(`\n結果: PASS ${passed} / FAIL ${failed}`);
process.exit(failed ? 1 : 0);
