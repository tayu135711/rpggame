/*
  捕獲の流れ先が捕獲不可のときの表示・回帰テスト (2026/12/10 追加)
  ユーザー決定: 弁当につめるで対象が倒れて捕獲できない敵へ流れたとき、
  行動が消えるだけの現状を直し「捕獲できなかった」旨のログを表示する。
  捕獲回数は減らさない現行仕様は維持し、自動振り替えはしない。
  executeCapture / resolveCommandTarget は実関数を抜き出して動かす。
  実行方法: node test/test_capture_flow_log.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const cmdSrc = read('js/battle-commands.ts');
const sceneSrc = read('js/battle-scene.ts');
const uiSrc = read('js/battle-ui.ts');
const pvpSrc = read('js/online-room.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  let start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  if (src.slice(Math.max(0, start - 6), start) === 'async ') start -= 6;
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
      if (!code.errors || code.errors.length === 0) return code.code;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('extract failed: ' + name);
}

const captureCode = extractFunction(cmdSrc, 'executeCapture');
const currentEnemyCode = extractFunction(sceneSrc, 'function currentEnemy'.slice(9));
const resolveCode = extractFunction(sceneSrc, 'resolveCommandTarget');

function makeEnemy(name, opts) {
  const o = opts || {};
  return Object.assign({
    hp: 50, maxHp: 100, isBoss: false,
    type: { name, baseHp: 50, color: 0xffffff, element: 'fire', catchMod: 1 },
  }, o);
}

function makeSandbox(enemies, targetIdx, opts) {
  const o = opts || {};
  const logs = [];
  const sandbox = {
    console,
    __rand: typeof o.rand === 'number' ? o.rand : 0.99,
    battleState: { enemies, targetIdx },
    captureUsesLeft: 3,
    currentStageNo: typeof o.stageNo === 'number' ? o.stageNo : 5,
    isStageCleared: () => !!o.stageCleared,
    consumables: { sweetScent: 0, catchInsurance: 0, catchInsuranceGold: 0, expBoostBattles: 0, expBoostGoldBattles: 0 },
    pendingRecruits: [],
    pendingBattleDrops: [],
    pendingDexNewRegistrations: [],
    log: (msg) => logs.push(String(msg)),
    updateCommandUI: () => {},
    wait: () => Promise.resolve(),
    removeEnemyFromBattle: () => false,
    removeBossSummonedMinions: () => {},
    runBossVictorySequence: () => {},
    markEventBattleVictory: () => {},
    battleScopedTimeout: () => {},
    showPostBattlePopups: () => {},
    endBattle: () => {},
    confirmDiamondPrompt: () => Promise.resolve(false),
    window: { coins: 0 },
  };
  sandbox.window.currentEnemy = () => sandbox.currentEnemy();
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext('Math.random = () => __rand;', sandbox);
  vm.runInContext(currentEnemyCode + '\n' + resolveCode + '\n' + captureCode +
    '\n;globalThis.__capture = executeCapture; globalThis.__resolve = resolveCommandTarget;', sandbox);
  return { sandbox, logs };
}

(async () => {
  // ---- 1. 対象が倒れて捕獲不可の敵へ流れた → ログ表示・回数は減らない ----
  {
    const dead = makeEnemy('いちごスライム', { hp: 0 });
    const blocked = makeEnemy('カビもち', {});
    blocked.type.uncatchable = true;
    const { sandbox, logs } = makeSandbox([dead, blocked], 1);
    await sandbox.__capture(false, dead);
    check('流れ先が捕獲不可なら理由ログが出る',
      logs.some((l) => l.includes('いちごスライムは たおれてしまった！') && l.includes('カビもち は 弁当につめられない')),
      'logs=' + JSON.stringify(logs));
    check('流れ先が捕獲不可なら捕獲回数は減らない', sandbox.captureUsesLeft === 3,
      'captureUsesLeft=' + sandbox.captureUsesLeft);
    check('流れ先が捕獲不可なら弁当箱は投げない',
      !logs.some((l) => l.includes('おべんとう箱をなげた')));
  }

  // ---- 2. 対象が倒れて捕獲可能な敵へ流れた → 通常どおり捕獲判定 ----
  {
    const dead = makeEnemy('いちごスライム', { hp: 0 });
    const catchable = makeEnemy('プリンスライム', {});
    const { sandbox, logs } = makeSandbox([dead, catchable], 1, { rand: 0.99 });
    await sandbox.__capture(false, dead);
    check('流れ先が捕獲可能なら弁当箱を投げる',
      logs.some((l) => l.includes('おべんとう箱をなげた')), 'logs=' + JSON.stringify(logs));
    check('流れ先が捕獲可能なら捕獲回数が1減る', sandbox.captureUsesLeft === 2,
      'captureUsesLeft=' + sandbox.captureUsesLeft);
    check('流れ先が捕獲可能なら捕獲不可ログは出ない',
      !logs.some((l) => l.includes('弁当につめられない…')));
  }

  // ---- 3. 直接捕獲不可の敵を選んだ場合(保険経路) → 理由ログが出て回数は減らない ----
  // 2026/12/14 変更(リリース前点検): UI無効化の漏れで押せてしまったとき無言で
  // ターンだけ消えていたため、直接選択でも理由ログを出す形に変えた。
  {
    const blocked = makeEnemy('カビもち', {});
    blocked.type.uncatchable = true;
    const { sandbox, logs } = makeSandbox([blocked], 0);
    await sandbox.__capture(false, blocked);
    check('直接捕獲不可なら理由ログが出る',
      logs.some((l) => l.includes('カビもち は 弁当につめられない…！')),
      'logs=' + JSON.stringify(logs));
    check('直接捕獲不可なら捕獲回数は減らない', sandbox.captureUsesLeft === 3);
  }

  // ---- 4. 控えた対象が捕獲されて消えた(HP>0だが不在) → 「もう いない」ログ ----
  {
    const gone = makeEnemy('いちごスライム', { hp: 30 });
    const blocked = makeEnemy('カビもち', { revivedByLight: true });
    const { sandbox, logs } = makeSandbox([blocked], 0);
    await sandbox.__capture(false, gone);
    check('対象が消えていたら「もう いない」ログが出る',
      logs.some((l) => l.includes('いちごスライムは もう いない！') && l.includes('弁当につめられない')),
      'logs=' + JSON.stringify(logs));
    check('対象が消えた場合も捕獲回数は減らない', sandbox.captureUsesLeft === 3);
  }

  // ---- 5. ステージ1ボス初回へ流れた → ログ表示 ----
  {
    const dead = makeEnemy('いちごスライム', { hp: 0 });
    const cakeKing = makeEnemy('バースデーケーキ王', { isBoss: true });
    const { sandbox, logs } = makeSandbox([dead, cakeKing], 1, { stageNo: 1, stageCleared: false });
    await sandbox.__capture(false, dead);
    check('ステージ1ボス初回へ流れたら理由ログが出る',
      logs.some((l) => l.includes('バースデーケーキ王 は 弁当につめられない')),
      'logs=' + JSON.stringify(logs));
    check('ステージ1ボス初回へ流れたら捕獲回数は減らない', sandbox.captureUsesLeft === 3);
  }

  // ---- 6. 保険の再投擲: 対象が倒れていて流れ先が捕獲不可 → ログ表示・回数は減らない ----
  {
    const dead = makeEnemy('プリンスライム', { hp: 0 });
    const bossRush = makeEnemy('バースデーケーキ王', { isBoss: true, isBossRush: true });
    const { sandbox, logs } = makeSandbox([dead, bossRush], 1);
    await sandbox.__capture(true, dead);
    check('保険の再投擲で流れ先が捕獲不可なら理由ログが出る',
      logs.some((l) => l.includes('プリンスライムは たおれてしまった！') && l.includes('弁当につめられない')),
      'logs=' + JSON.stringify(logs));
    check('保険の再投擲で流れ先が捕獲不可なら回数は減らない', sandbox.captureUsesLeft === 3);
  }

  // ---- 7. 通常の捕獲成功は従来どおり ----
  {
    const target = makeEnemy('プリンスライム', { hp: 10 });
    const { sandbox, logs } = makeSandbox([target], 0, { rand: 0 });
    await sandbox.__capture(false, target);
    check('捕獲成功時は成功ログが出る',
      logs.some((l) => l.includes('やった！ プリンスライム を弁当につめた！')),
      'logs=' + JSON.stringify(logs));
    check('捕獲成功時は捕獲回数が1減る', sandbox.captureUsesLeft === 2);
    check('捕獲成功時は保留リストに積まれる', sandbox.pendingRecruits.length === 1);
  }

  // ---- 8. 静的チェック: ガード判定は回数消費より前、流れ判定つき ----
  {
    const capFn = cmdSrc.slice(cmdSrc.indexOf('async function executeCapture'));
    const blockedIdx = capFn.indexOf('if (captureBlocked)');
    const decrementIdx = capFn.indexOf('captureUsesLeft = Math.max(0, captureUsesLeft - 1)');
    check('捕獲不可ガードは捕獲回数を減らす前に判定する',
      blockedIdx >= 0 && decrementIdx > blockedIdx);
    check('流れ判定は控えた対象と解決先の不一致で行う',
      capFn.includes('const flowedFrom = (lockedTarget && lockedTarget !== e) ? lockedTarget : null;'));
    check('自動振り替えはしない(ガード後の再解決なし)',
      (capFn.match(/resolveCommandTarget\(/g) || []).length === 1);
  }

  // ---- 9. 同系統: 協力・アリーナ・PvPに捕獲経路がないこと ----
  {
    check('協力では捕獲ボタンが無効化されている',
      uiSrc.includes("btnCapture.title = '協力バトルでは つかえないよ'"));
    check('アリーナでは捕獲ボタンが無効化されている',
      uiSrc.includes("btnCapture.title = 'みんなと対戦では つかえないよ'"));
    check('PvPでは btn-capture が未使用コマンド扱い',
      /PVP_UNUSED_COMMAND_IDS = \[[^\]]*'btn-capture'/.test(pvpSrc));
    check('保険の再投擲は同じ相手へ投げ直す(流れなし)',
      cmdSrc.includes('await executeCapture(true, e);'));
  }

  console.log(`\ntest_capture_flow_log: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
