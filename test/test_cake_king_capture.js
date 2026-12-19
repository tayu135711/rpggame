/*
  ボス捕獲(初回不可・再戦可)と図鑑分母の入手可能性・回帰テスト
  (2026/12/09 追加、2026/12/11 に全ボスへ一般化)
  ユーザー指摘「バースデーケーキ王は弁当に詰めれないです」への対応が発端。
  ボスは初回の戦闘では捕獲できず、1回倒したあとの再戦で捕獲できる。
  判定はボス撃破記録(loreBossDefeatCounts)とステージクリア記録の補いで行う。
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

// ---- 1. ボス捕獲ゲート(isBossCaptureLocked / isCurrentEnemyUncatchable)の挙動 ----
{
  const fnCode = [
    extractFunction(battleUi, 'bossDefeatCountForCapture'),
    extractFunction(battleUi, 'isBossSpeciesForCapture'),
    extractFunction(battleUi, 'isBossCaptureLocked'),
    extractFunction(battleUi, 'isCurrentEnemyUncatchable'),
  ].join('\n');
  const BOSS_MAP = { 1: 1, 2: 9, 3: 13, 12: 41, 17: 54 };
  const TYPES = [
    { name: 'チョコドロップ' }, { name: 'バースデーケーキ王' },
    ...Array.from({ length: 7 }, (_, i) => ({ name: 'ダミー' + i })),
    { name: '羊羹将軍' },
    ...Array.from({ length: 3 }, (_, i) => ({ name: 'ダミーB' + i })),
    { name: 'マスクメロン将軍' },
  ];
  const run = (opts, enemy) => {
    const sandbox = {
      window: { currentEnemy: () => enemy },
      currentStageNo: opts.stageNo ?? 1,
      loreBossDefeatCounts: opts.counts || {},
      STAGE_BOSS_TYPE_IDX: BOSS_MAP,
      ENEMY_TYPES: TYPES,
      isStageCleared: (no) => (opts.clearedStages || []).includes(no),
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fnCode + '\n;globalThis.__locked = isBossCaptureLocked; globalThis.__uncatchable = isCurrentEnemyUncatchable;', sandbox);
    return { locked: sandbox.__locked(enemy), uncatchable: sandbox.__uncatchable() };
  };
  const cakeKing = { isBoss: true, enemyTypeIdx: 1, type: { name: 'バースデーケーキ王' } };
  const yokan = { isBoss: true, enemyTypeIdx: 9, type: { name: '羊羹将軍' } };
  // 2026/12/11 変更(入手経路監査): 実配置は isGuardBoss のみ (isBoss 未設定)。
  // 旧フィクスチャは isBoss:true を付けていたため実配置との差を検出できていなかった
  const guard = { isGuardBoss: true, enemyTypeIdx: 36, type: { name: 'カニ衛兵隊長・壱' } };
  const exBoss = { isBoss: true, isExBoss: true, enemyTypeIdx: 9, type: { name: '怒りの羊羹将軍' } };

  check('ステージ1ボス・初回は捕獲不可', run({}, cakeKing).uncatchable === true);
  check('ステージ1ボス・1回倒したあとは捕獲できる', run({ counts: { 'バースデーケーキ王': 1 } }, cakeKing).uncatchable === false);
  check('ステージ1ボス・クリア記録だけでも捕獲できる(旧セーブ補い)', run({ clearedStages: [1] }, cakeKing).uncatchable === false);
  check('他ステージのボスも初回は捕獲不可', run({ stageNo: 2 }, yokan).uncatchable === true);
  check('他ステージのボスも1回倒したあとは捕獲できる', run({ stageNo: 2, counts: { '羊羹将軍': 2 } }, yokan).uncatchable === false);
  check('他ステージのボスもクリア記録で捕獲できる', run({ stageNo: 2, clearedStages: [2] }, yokan).uncatchable === false);
  check('試練(ステージ10)のステージ1ボス再戦は捕獲できる', run({ stageNo: 10, counts: { 'バースデーケーキ王': 1 } }, cakeKing).uncatchable === false);
  check('衛兵ボスも初回は捕獲不可', run({ stageNo: 9 }, guard).locked === true);
  check('衛兵ボスも1回倒したあとは捕獲できる', run({ stageNo: 9, counts: { 'カニ衛兵隊長・壱': 1 } }, guard).locked === false);
  check('衛兵ボスはステージ9クリア記録でも捕獲できる', run({ stageNo: 9, clearedStages: [9] }, guard).locked === false);
  check('板チョコ (isGuardBoss だがボス種ではない) は捕獲ロックの対象外',
    run({ stageNo: 2 }, { isGuardBoss: true, isChocoBar: true, enemyTypeIdx: 67, type: { name: '板チョコ' } }).locked === false);
  check('EXボスは素のボスの撃破記録で捕獲できる', run({ stageNo: 2, counts: { '羊羹将軍': 1 } }, exBoss).locked === false);
  check('常時捕獲不可のボスは再戦案内の対象外(locked=false・uncatchable=true)',
    (() => { const r = run({ stageNo: 17 }, { isBoss: true, enemyTypeIdx: 54, type: { name: 'のこりび菌王', uncatchable: true } }); return r.locked === false && r.uncatchable === true; })());
  check('uncatchable の種は捕獲不可のまま', run({ stageNo: 3 }, { isBoss: false, type: { name: '海の精霊', uncatchable: true } }).uncatchable === true);
  check('光で復活した敵は捕獲不可のまま', run({ stageNo: 3 }, { isBoss: false, revivedByLight: true, type: { name: 'x' } }).uncatchable === true);
  check('トレーナー戦の敵は捕獲不可のまま', run({ stageNo: 3 }, { isBoss: false, isTrainerBattle: true, type: { name: 'x' } }).uncatchable === true);
  check('通常の敵は捕獲できる', run({}, { isBoss: false, type: { name: 'チョコドロップ' } }).uncatchable === false);
}

// ---- 2. 配線(UIを経由しない捕獲実行側の守りと案内) ----
check('捕獲実行側も同じ判定を使う守りになっている',
  /isBossCaptureLocked/.test(battleCommands));
check('常時不可の旧ガードが残っていない',
  !/e\.type\.uncatchable \|\| \(currentStageNo === 1 && e\.isBoss\)/.test(battleCommands));
check('ボタンの説明で再戦捕獲が分かる',
  battleUi.includes('ボスは 1回 たおしたあとの再戦で 弁当につめられるよ'));
check('戦闘開始時に初回ボスの案内が出る',
  battleUi.includes('ボスは まだ 弁当につめられない！ 1回 たおして、もういちど たたかうと つかまえられるよ！'));
check('戦闘開始時に再戦ボスの案内が出る',
  battleUi.includes('このボスは 弁当につめられるよ！ 弱らせて チャンスをねらおう！'));
check('あそびかたにボス捕獲の説明がある',
  read('index.html').includes('ボスは、はじめての戦いでは弁当につめられません。1回たおしたあと、もういちど戦うと弁当につめられるようになります'));
check('図鑑の未捕獲ボスに再戦捕獲の案内がある',
  read('js/island-dex.ts').includes('ボスは 1回 たおしたあとの再戦で 弁当につめられるよ'));
check('村の子供NPCがボス捕獲のルールを知らせる(クリア前・クリア後)',
  (() => {
    const vt = read('js/village-town.ts');
    const pre = (vt.match(/VILLAGE_CHILD_BOSS_CAPTURE(?![_A-Z])/g) || []).length;
    const post = (vt.match(/VILLAGE_CHILD_BOSS_CAPTURE_CLEAR/g) || []).length;
    return vt.includes('ボスはね、はじめての戦いでは 弁当につめられないんだって。1回 たおしてから もういちど 戦うと、つかまえられるように なるんだよ！')
      && vt.includes('ボスを たおしたんだね！ もういちど 戦えば、今度は 弁当につめられるよ！')
      && pre >= 7 && post >= 7; // 定義1+村5件+既定1
  })());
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
  check('敵種は94種', types.length === 94, 'got ' + types.length);
  const capturable = types.map((t, i) => ({ ...t, idx: i })).filter((t) => !t.uncatchable);
  check('捕獲可能な種は78種(図鑑の分母)', capturable.length === 78, 'got ' + capturable.length);
  check('敵種は98種', types.length === 98, 'got ' + types.length);
  const capturable = types.map((t, i) => ({ ...t, idx: i })).filter((t) => !t.uncatchable);
  check('捕獲可能な種は82種(図鑑の分母)', capturable.length === 82, 'got ' + capturable.length);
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
  check('ステージ11のバーガーファイターがボスとして出現する', /spawnBoss\(x, z, 95\)/.test(stage11));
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
