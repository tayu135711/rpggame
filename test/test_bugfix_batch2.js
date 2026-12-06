// バグ修正の弾・第4弾(ds)のテスト: 中バグ15件(B2・B3・B4・B5・S1・S2・S3・E1・E2・E3・I1・I4・I5・M2・M3)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(label, cond, detail) {
  if (cond) { passed++; console.log('  [PASS] ' + label); }
  else { failed++; console.log('  [FAIL] ' + label + (detail ? ' (' + detail + ')' : '')); }
}
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
function stripTypes(file, code) { return transformSync(path.join(root, file), code).code; }
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function runJsIn(ctx, file, code, ret) {
  const js = stripTypes(file, code);
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}
// 「無いこと」のチェック用: // コメントと /* */ コメントを除く(コメントに名前が残っていてもコードは無い、とするため)
function stripLineComments(s) { return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); }

const battleCmdSrc = read('js/battle-commands.ts');
const battleUiSrc = read('js/battle-ui.ts');
const coopSrc = read('js/battle-coop.ts');
const saveSrc = read('js/save.ts');
const mainSrc = read('js/main.ts');
const shopSrc = read('js/island-shop.ts');
const fusionSrc = read('js/island-fusion.ts');
const eventSrc = read('js/event-stage.ts');
const lifeSrc = read('js/island-life.ts');
const compostSrc = read('js/island-compost.ts');
const mazeSrc = read('js/maze-generate.ts');
const confirmSrc = read('js/confirm-dialog.ts');

(async () => {
// ---------- B2: 召喚された敵の報酬は45% ----------
console.log('--- B2: 召喚された敵の報酬 ---');
{
  const summonSrc = extractFunction(battleUiSrc, 'async function performBossSummonAlly(');
  check('performBossSummonAlly が抜き出せる', !!summonSrc);
  if (summonSrc) {
    check('召喚された敵に経験値45%が付く', /rewardExpMult: 0\.45/.test(summonSrc));
    check('召喚された敵にコイン45%が付く', /rewardCoinMult: 0\.45/.test(summonSrc));
  }
  check('撃破時の経験値計算が rewardExpMult を読む', /rewardExpMult/.test(battleCmdSrc));
  check('撃破時のコイン計算が rewardCoinMult を読む', /rewardCoinMult/.test(battleCmdSrc));
  const captureIdx = battleCmdSrc.indexOf('function executeCapture');
  check('捕獲時の報酬も rewardExpMult / rewardCoinMult を読む',
    battleCmdSrc.indexOf('rewardExpMult', captureIdx) >= 0 && battleCmdSrc.indexOf('rewardCoinMult', captureIdx) >= 0);
}

// ---------- B3: 混乱の自滅で第2形態を飛ばさない ----------
console.log('--- B3: 混乱の自滅と第2形態 ---');
{
  const fnSrc = extractFunction(battleCmdSrc, 'function handleEnemyDefeated(');
  check('handleEnemyDefeated が抜き出せる', !!fnSrc);
  if (fnSrc) {
    check('handleEnemyDefeated の先頭で第2形態をチェックする',
      /maybeTriggerBossPhase2/.test(fnSrc)
      && fnSrc.indexOf('maybeTriggerBossPhase2') < fnSrc.indexOf('defeatHandled'));
    check('復活したら勝利処理を走らせずに止まる',
      /if \(e\.isPhase2\) return;/.test(fnSrc));
  }
}
{
  // 混乱の自滅を再現: ボスが自分を攻撃して倒れたとき、handleEnemyDefeated が
  // 第2形態をチェックし、復活したら経験値・コイン・勝利処理を走らせない。
  const fnSrc = extractFunction(battleCmdSrc, 'function handleEnemyDefeated(');
  const removeMinionsSrc = extractFunction(battleCmdSrc, 'function removeBossSummonedMinions(');
  if (fnSrc && removeMinionsSrc) {
    const makeCtx = (phase2Revives) => {
      const logs = [];
      const victoryCalls = [];
      const ctx = {
        console,
        window: {
          coins: 0,
          maybeTriggerBossPhase2: (e) => {
            // 第2形態の設定があるボスは、とどめで最大HPの50%で復活する(本物と同じ動き)
            if (phase2Revives && e.isBoss && !e.isPhase2) { e.isPhase2 = true; e.alive = true; e.hp = 50; }
          },
          getAllFighters: () => [],
          updateCurrencyUI: () => {},
        },
        battleState: { enemies: [] },
        consumables: { expBoostBattles: 0 },
        log: (m) => logs.push(String(m)),
        removeEnemyFromBattle: (e) => { e.alive = false; return true; },
        runBossVictorySequence: () => victoryCalls.push(true),
      };
      vm.createContext(ctx);
      return { ctx, logs, victoryCalls };
    };
    // ケースA: 第2形態があるボスが混乱で自滅 → 復活して勝利処理は走らない
    {
      const t = makeCtx(true);
      t.ctx.battleState.enemies = [];
      const code = removeMinionsSrc + '\n' + fnSrc;
      const fn = runJsIn(t.ctx, 'js/battle-commands.ts', code, 'handleEnemyDefeated');
      const boss = { isBoss: true, isPhase2: false, hp: 0, maxHp: 100, alive: true, type: { name: '羊羹将軍', baseHp: 428 } };
      t.ctx.battleState.enemies = [boss];
      fn(boss);
      check('第2形態があるボスは自滅しても復活する(HP50%で生き返る)', boss.isPhase2 === true && boss.hp === 50 && boss.alive === true);
      check('第2形態が発動したら勝利処理は走らない', t.victoryCalls.length === 0);
      check('第2形態が発動したら経験値・コインは付かない', t.ctx.window.coins === 0 && (t.ctx.window.lastBattleRewardExp || 0) === 0);
      check('第2形態が発動したら defeatHandled は付かない(本当の撃破でまた通る)', !boss.defeatHandled);
      check('第2形態が発動したら「たおした」ログは出ない', !t.logs.some((m) => m.includes('をたおした')));
    }
    // ケースB: 第2形態が無いボス → ふつうに撃破処理が走る。召喚された敵(45%)の報酬も45%になる。
    {
      const t = makeCtx(false);
      const code = removeMinionsSrc + '\n' + fnSrc;
      const fn = runJsIn(t.ctx, 'js/battle-commands.ts', code, 'handleEnemyDefeated');
      const boss = { isBoss: true, isPhase2: false, hp: 0, maxHp: 100, alive: true, type: { name: 'テストボス', baseHp: 100 }, rewardExpMult: 0.45, rewardCoinMult: 0.45 };
      t.ctx.battleState.enemies = [boss];
      fn(boss);
      check('第2形態が無いボスはふつうに撃破される', boss.defeatHandled === true && t.victoryCalls.length === 1);
      check('召喚された敵(45%)の経験値は45%になる', t.ctx.window.lastBattleRewardExp === 23, `exp=${t.ctx.window.lastBattleRewardExp}`);
      check('召喚された敵(45%)のコインは45%になる', t.ctx.window.lastBattleRewardCoins === 14, `coins=${t.ctx.window.lastBattleRewardCoins}`);
    }
  }
}

// ---------- B4: 怒りの攻撃×1.3が入っていない計算式 ----------
console.log('--- B4: 怒りの攻撃×1.3 ---');
{
  const allOutSrc = extractFunction(battleCmdSrc, 'async function executeAllOutAttack(');
  const ultSrc = extractFunction(battleCmdSrc, 'async function executeBossUltimateSkill(');
  const forkSrc = extractFunction(battleCmdSrc, 'function executeMagicForkAttack(');
  const coopFnSrc = extractFunction(coopSrc, 'function coopPlanDamage(');
  const bossUltSrc = extractFunction(battleUiSrc, 'async function performBossUltimateCore(');
  check('全体攻撃に怒り×1.3が入っている', !!allOutSrc && /\(f\.angerTurns \|\| 0\) > 0\) dmg = Math\.round\(dmg \* \(f\.angerAtkMult \?\? 1\.3\)\)/.test(allOutSrc));
  check('仲間の必殺技に怒り×1.3が入っている(本体＋追撃の2か所)',
    !!ultSrc && (ultSrc.match(/\(fighter\.angerTurns \|\| 0\) > 0\)/g) || []).length >= 2);
  check('魔法のフォークに怒り×1.3が入っている', !!forkSrc && /\(fighter\.angerTurns \|\| 0\) > 0\) dmg = Math\.round\(dmg \* \(fighter\.angerAtkMult \?\? 1\.3\)\)/.test(forkSrc));
  check('連携攻撃に怒り×1.3が入っている', !!coopFnSrc && /\(f\.angerTurns \|\| 0\) > 0\) dmg = Math\.round\(dmg \* \(f\.angerAtkMult \?\? 1\.3\)\)/.test(coopFnSrc));
  check('ボスの必殺技に怒り×1.3が入っている(本体＋追撃の2か所)',
    !!bossUltSrc && (bossUltSrc.match(/\(e\.angerTurns \|\| 0\) > 0\)/g) || []).length >= 2);
  // 連携攻撃の動き: 怒りが無いときとあるときのダメージ比が1.3倍になる
  if (coopFnSrc) {
    const fixedMath = Object.assign(Object.create(Math), { random: () => 0.5 });
    const ctx = {
      console,
      window: {},
      Math: fixedMath,
      COOP_ELEMENT_STAB: 1.0,
      COOP_FINISH_BONUS_RATE: 0.5,
      fighterCritChance: () => 0,
    };
    vm.createContext(ctx);
    const fn = runJsIn(ctx, 'js/battle-coop.ts', coopFnSrc, 'coopPlanDamage');
    const target = { type: { element: 'light' }, defBuffTurns: 0 };
    const calm = fn([{ atk: 100, name: 'テスト', element: 'fire' }], target, 'fire', 1.0);
    const angry = fn([{ atk: 100, name: 'テスト', element: 'fire', angerTurns: 2, angerAtkMult: 1.3 }], target, 'fire', 1.0);
    check('連携攻撃: 怒り無しは攻撃100→103ダメージ', calm.rows[0].dmg === 103, `dmg=${calm.rows[0].dmg}`);
    check('連携攻撃: 怒り有りは攻撃100→134ダメージ(×1.3)', angry.rows[0].dmg === 134, `dmg=${angry.rows[0].dmg}`);
  }
}

// ---------- B5: 味方の蘇生とくぎが生きている味方のHPを下げる ----------
console.log('--- B5: 蘇生とくぎのHP上書き ---');
{
  const fnSrc = extractFunction(battleCmdSrc, 'async function executeSupportSkill(');
  check('executeSupportSkill が抜き出せる', !!fnSrc);
  if (fnSrc) {
    const makeCtx = (allies) => {
      const logs = [];
      const ctx = {
        console,
        window: { getAllFighters: () => allies },
        battleState: { enemies: [] },
        wait: () => Promise.resolve(),
        findModelFor: () => null,
        updateAllyHpList: () => {},
        logAction: () => {},
        // 2026/12/04 B-1: escapeHtml は runtime-lifecycle.ts の共通関数になったため、ハーネス側でも用意する
        escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
        log: (m) => logs.push(String(m)),
      };
      vm.createContext(ctx);
      return { ctx, logs };
    };
    const skill = { name: 'ふっかつの祈り', role: 'revive', mpCost: 0, revivePct: 0.5, target: 'single', effectElement: 'light' };
    // ケース1: すでに生き返っている味方(A・HP80)を選んでも、HPが下がらない
    {
      const caster = { name: 'つかい手', hp: 100, maxHp: 100, atk: 10, mp: 30, maxMp: 30, element: 'light' };
      const a = { name: 'A', hp: 80, maxHp: 100, atk: 10, mp: 10, maxMp: 30, element: 'fire' };
      const b = { name: 'B', hp: 0, maxHp: 100, atk: 10, mp: 10, maxMp: 30, element: 'water' };
      const t = makeCtx([caster, a, b]);
      const fn = runJsIn(t.ctx, 'js/battle-commands.ts', fnSrc, 'executeSupportSkill');
      await fn(caster, skill, a);
      check('生きている味方を選んでもHPが下がらない(80のまま)', a.hp === 80, `hp=${a.hp}`);
      check('生きている味方を選んだとき、倒れている味方は蘇生されない', b.hp === 0);
      check('生きている味方を選んだとき「たおれている みかたは いなかった」と出る',
        t.logs.some((m) => m.includes('たおれている みかたは いなかった')));
    }
    // ケース2: 倒れている味方(B・HP0)を選ぶと、ふつうに蘇生される
    {
      const caster = { name: 'つかい手', hp: 100, maxHp: 100, atk: 10, mp: 30, maxMp: 30, element: 'light' };
      const a = { name: 'A', hp: 80, maxHp: 100, atk: 10, mp: 10, maxMp: 30, element: 'fire' };
      const b = { name: 'B', hp: 0, maxHp: 100, atk: 10, mp: 10, maxMp: 30, element: 'water' };
      const t = makeCtx([caster, a, b]);
      const fn = runJsIn(t.ctx, 'js/battle-commands.ts', fnSrc, 'executeSupportSkill');
      await fn(caster, skill, b);
      check('倒れている味方を選ぶと蘇生される(0→50)', b.hp === 50, `hp=${b.hp}`);
      check('蘇生で他の味方のHPは変わらない', a.hp === 80);
    }
    // ケース3: 対象を選ばないときは、倒れている味方のうち1体だけ蘇生される
    {
      const caster = { name: 'つかい手', hp: 100, maxHp: 100, atk: 10, mp: 30, maxMp: 30, element: 'light' };
      const a = { name: 'A', hp: 80, maxHp: 100, atk: 10, mp: 10, maxMp: 30, element: 'fire' };
      const b = { name: 'B', hp: 0, maxHp: 100, atk: 10, mp: 10, maxMp: 30, element: 'water' };
      const c = { name: 'C', hp: 0, maxHp: 100, atk: 10, mp: 10, maxMp: 30, element: 'nature' };
      const t = makeCtx([caster, a, b, c]);
      const fn = runJsIn(t.ctx, 'js/battle-commands.ts', fnSrc, 'executeSupportSkill');
      await fn(caster, skill, null);
      check('対象を選ばないときは倒れている1体だけ蘇生される', b.hp === 50 && c.hp === 0, `B=${b.hp} C=${c.hp}`);
    }
  }
}

// ---------- S1: 壊れたセーブで「つづきから」を選ぶと島に入ってしまう ----------
console.log('--- S1: 壊れたセーブの「つづきから」 ---');
check('タイトル画面の「つづきから」は loadGame() の返り値を見る',
  /const loaded = loadGame\(false\);/.test(mainSrc) && /if \(!loaded\)/.test(mainSrc));
check('読み込みに失敗したらバックアップからの復元を案内する',
  /tryRestoreSaveBackup/.test(mainSrc));
check('読み込み失敗中はセーブしないフラグがある', /let saveLoadFailed = false;/.test(saveSrc));
check('saveGame() は読み込み失敗中は何も書かずに false を返す',
  /if \(saveLoadFailed\) return false;/.test(saveSrc));
check('読み込み成功でフラグが解除される', /saveLoadFailed = false;/.test(saveSrc));
check('tryRestoreSaveBackup がある', /function tryRestoreSaveBackup\(\)/.test(saveSrc));
check('バックアップが無いときは「よめませんでした」と伝える',
  /セーブデータを よめませんでした/.test(saveSrc));
check('バックアップがあるときは確認ダイアログで復元を聞く',
  /id: 'restore-save-backup'/.test(saveSrc));
{
  // tryRestoreSaveBackup の動き: バックアップがあれば確認を出し、「ふっきする」で復元する
  const fnSrc = extractFunction(saveSrc, 'function tryRestoreSaveBackup(');
  check('tryRestoreSaveBackup が抜き出せる', !!fnSrc);
  if (fnSrc) {
    const codeWithBackup = 'const SAVE_KEY = \'capture_rpg_save_v1\';\n'
      + 'const store = { \'capture_rpg_save_v1_backup\': \'BACKUP_JSON\' };\n'
      + 'const localStorage = { getItem: function(k){ return store[k] || null; }, setItem: function(k,v){ store[k]=v; }, removeItem: function(k){ delete store[k]; } };\n'
      + 'const toasts = [];\nfunction showToast(m){ toasts.push(m); }\n'
      + 'const confirms = [];\nfunction openConfirmDialog(opts){ confirms.push(opts); return true; }\n'
      + 'const restored = [];\nfunction restoreSaveContent(content, msg){ restored.push([content, msg]); }\n'
      + fnSrc + '\n'
      + 'const r = tryRestoreSaveBackup();\n'
      + 'const confirmCount = confirms.length;\n'
      + 'const confirmId = confirms.length ? confirms[0].id : null;\n'
      + 'if (confirms.length) confirms[0].onYes();\n'
      + 'const restoredContent = restored.length ? restored[0][0] : null;\n';
    const ctx1 = { console, window: {} };
    vm.createContext(ctx1);
    const res1 = runJsIn(ctx1, 'js/save.ts', codeWithBackup, '{ r, confirmCount, confirmId, restoredContent, toasts }');
    check('バックアップがあるときは確認ダイアログが出る', res1.confirmCount === 1 && res1.confirmId === 'restore-save-backup');
    check('「ふっきする」を選ぶとバックアップの内容で復元される', res1.restoredContent === 'BACKUP_JSON');
    const codeNoBackup = 'const SAVE_KEY = \'capture_rpg_save_v1\';\n'
      + 'const store = {};\n'
      + 'const localStorage = { getItem: function(k){ return store[k] || null; }, setItem: function(k,v){ store[k]=v; }, removeItem: function(k){ delete store[k]; } };\n'
      + 'const toasts = [];\nfunction showToast(m){ toasts.push(m); }\n'
      + 'const confirms = [];\nfunction openConfirmDialog(opts){ confirms.push(opts); return true; }\n'
      + 'const restored = [];\nfunction restoreSaveContent(content, msg){ restored.push([content, msg]); }\n'
      + fnSrc + '\n'
      + 'const r = tryRestoreSaveBackup();\n';
    const ctx2 = { console, window: {} };
    vm.createContext(ctx2);
    const res2 = runJsIn(ctx2, 'js/save.ts', codeNoBackup, '{ r, confirmCount: confirms.length, toasts }');
    check('バックアップが無いときは確認は出ず、トーストだけ出る',
      res2.confirmCount === 0 && res2.toasts.some((m) => m.includes('よめませんでした')));
  }
  // saveGame のフラグの動き: 読み込み失敗中は書かない
  const saveGameSrc = extractFunction(saveSrc, 'function saveGame(');
  check('saveGame が抜き出せる', !!saveGameSrc);
  if (saveGameSrc) {
    const code = 'const SAVE_KEY = \'capture_rpg_save_v1\';\n'
      + 'let saveLoadFailed = false;\n'
      + 'const writes = [];\n'
      + 'const localStorage = { getItem: function(){ return \'OLD\'; }, setItem: function(k,v){ writes.push(k); } };\n'
      + 'function buildSaveData(){ return { version: 3 }; }\n'
      + 'function updateSaveMeta(){}\n'
      + 'function showToast(){}\n'
      + 'const SFX = { save: function(){} };\n'
      + saveGameSrc + '\n'
      + 'const okBefore = saveGame(false);\n'
      + 'const writesBefore = writes.length;\n'
      + 'saveLoadFailed = true;\n'
      + 'const blocked = saveGame(false);\n'
      + 'const writesAfter = writes.length;\n';
    const ctx = { console, window: {} };
    vm.createContext(ctx);
    const res = runJsIn(ctx, 'js/save.ts', code, '{ okBefore, writesBefore, blocked, writesAfter }');
    check('ふつうのときはセーブできる', res.okBefore === true && res.writesBefore > 0);
    check('読み込み失敗中はセーブせず false を返す', res.blocked === false && res.writesAfter === res.writesBefore);
  }
}

// ---------- S2: loadGame() に全体の try/catch が無い ----------
console.log('--- S2: loadGame() の try/catch と検証 ---');
{
  const fnSrc = extractFunction(saveSrc, 'function isValidSaveData(');
  check('isValidSaveData が抜き出せる', !!fnSrc);
  if (fnSrc) {
    const ctx = { console, window: {} };
    vm.createContext(ctx);
    const v = runJsIn(ctx, 'js/save.ts', fnSrc, 'isValidSaveData');
    check('正しいセーブは通る', v({ version: 3, coins: 100, party: [] }) === true);
    check('トレーナーだけのセーブも通る', v({ trainer: { name: 'あなた' } }) === true);
    check('null は弾く', v(null) === false);
    check('配列は弾く', v([1, 2]) === false);
    check('何も無いものは弾く', v({}) === false);
    check('バージョンが文字列は弾く', v({ version: '3' }) === false);
    check('バージョンが0は弾く', v({ version: 0 }) === false);
    check('コインが文字列は弾く', v({ version: 3, coins: '100' }) === false);
    check('パーティが配列でないものは弾く', v({ version: 3, party: {} }) === false);
    check('トレーナーが配列でないものは弾く', v({ version: 3, trainer: 'x' }) === false);
  }
  check('loadGame() は JSON.parse の失敗でフラグを立てる',
    /セーブデータの読み込みに失敗しました[\s\S]*?saveLoadFailed = true;/.test(saveSrc));
  check('loadGame() は isValidSaveData で形を検証する',
    /if \(!isValidSaveData\(data\)\) \{\s*\n\s*saveLoadFailed = true;/.test(saveSrc));
  check('loadGame() は適用全体を try/catch で囲む',
    /適用全体を try\/catch/.test(saveSrc) && /セーブデータの適用に失敗しました/.test(saveSrc));
  check('インポートは isValidSaveData で検証する(旧来の弱いチェックは無い)',
    /if \(!isValidSaveData\(data\)\)/.test(saveSrc)
    && !/!data\.trainer && !data\.party && !data\.coins/.test(saveSrc));
}

// ---------- S3: 別のセーブを読み込むと前のセーブの進捗が残る ----------
console.log('--- S3: 別のセーブの読み込みで進捗を初期化 ---');
{
  const loadStart = saveSrc.indexOf('function loadGame(');
  const loadSrc = saveSrc.slice(loadStart, saveSrc.indexOf('\n}\n', loadStart) + 3);
  check('読み込み前にステージ解放を初期値に戻す(ステージ1だけ解放)',
    /STAGES\.forEach\(s => \{ s\.unlocked = \(s\.no === 1\); \}\)/.test(loadSrc));
  check('読み込み前に通貨を0に戻す', /coins = 0; diamonds = 0; stageProofs = 0;/.test(loadSrc));
  check('読み込み前に消費アイテムを初期値に戻す', /consumables = \{ potion: 4, revive: 2/.test(loadSrc));
  check('読み込み前にデコの在庫を0に戻す', /Object\.keys\(decorationInventory\)\.forEach/.test(loadSrc));
  check('読み込み前に置いたデコを空に戻す', /placedDecorations = \{\}/.test(loadSrc));
  check('セーブにトレーナーが無ければ主人公を初期値に戻す',
    /if \(!data\.trainer && typeof TRAINER !== 'undefined'\)/.test(loadSrc));
}

// ---------- E1: レア食材ガチャ(ダイヤ10)の表示と中身が違う ----------
console.log('--- E1: レア食材ガチャ ---');
{
  const fnSrc = extractFunction(shopSrc, 'function buyRareFoodGacha(');
  check('buyRareFoodGacha が抜き出せる', !!fnSrc);
  if (fnSrc) {
    check('ガチャの仲間は必ずボックス(冷蔵庫)に届く', /if \(typeof box !== 'undefined'\) box\.push\(fighter\);/.test(fnSrc));
    check('ガチャの仲間は直接パーティに入らない', !/party\.push\(fighter\)/.test(fnSrc));
    check('レア度がステータスに反映される(★4=×1.1、★5=×1.25)',
      /rarity >= 5 \? 1\.25 : rarity >= 4 \? 1\.1 : 1/.test(fnSrc));
    check('プールは出現ステージが分かる種族だけにする', /if \(home == null\) return false;/.test(fnSrc));
    check('プールは解放済みステージの種族だけにする', /getMonsterHomeStage/.test(fnSrc) && /isStageReleasedForGacha/.test(fnSrc));
    check('初めての種族なら図鑑のマイルストーンを見る', /checkDexMilestones/.test(fnSrc));
    check('説明文に「★が高いほど強いよ」と書いてある', /★が高いほど強いよ/.test(shopSrc));
  }
  // ガチャの動き: パーティに空きがあってもボックスに届き、未解放ステージの種族は出ない
  {
    const fnSrc2 = extractFunction(shopSrc, 'function buyRareFoodGacha(');
    if (fnSrc2) {
      const makeCtx = (rollRarity) => {
        let dexCalled = false;
        const ctx = {
          console,
          window: {
            rollRarityWithFloor: () => rollRarity,
            calcRecruitStats: (baseHp) => ({ maxHp: Math.round(baseHp * 1.15), hp: Math.round(baseHp * 1.15 * 0.8), atk: Math.round(5 + baseHp / 9) }),
            calcMaxMp: () => 30,
            initFreshness: () => {},
            markMonsterCaught: () => true,
            checkDexMilestones: () => { dexCalled = true; },
          },
          diamondShopUiReady: true,
          DIAMOND_RARE_FOOD_GACHA_PRICE: 10,
          diamonds: 20,
          STAGE_BOSS_TYPE_IDX: { 16: 3 },
          ENEMY_TYPES: [
            { name: 'ステージ1の仲間', color: 0xff0000, baseHp: 50, captureBaseHp: 45, element: 'fire' },
            { name: 'ステージ16の仲間', color: 0x00ff00, baseHp: 200, captureBaseHp: 180, element: 'water' },
            { name: 'つかまえられない', color: 0x0000ff, baseHp: 60, captureBaseHp: 54, element: 'nature', uncatchable: true },
            { name: 'ボス', color: 0xffff00, baseHp: 500, captureBaseHp: 450, element: 'dark' },
          ],
          STAGES: [{ no: 1, unlocked: true }, { no: 16, unlocked: false }],
          getMonsterHomeStage: (idx) => [1, 16, 1, 16][idx],
          isEventStageUnlocked: () => false,
          TRAINER: { level: 5 },
          party: [{ name: 'パーティの仲間', level: 5 }],
          box: [],
          diamondShopDialogueEl: { textContent: '' },
          updatePartyPanel: () => {},
          updateCurrencyUI: () => {},
          showToast: () => {},
          saveGame: () => true,
          renderDiamondShopList: () => {},
        };
        vm.createContext(ctx);
        return { ctx, isDexCalled: () => dexCalled };
      };
      // ★5のとき: ボックスに届き、HP・攻撃が1.25倍になる
      {
        const t = makeCtx(5);
        const fn = runJsIn(t.ctx, 'js/island-shop.ts', fnSrc2, 'buyRareFoodGacha');
        fn();
        check('パーティに空きがあってもボックスに届く', t.ctx.box.length === 1 && t.ctx.party.length === 1, `box=${t.ctx.box.length} party=${t.ctx.party.length}`);
        check('出るのは解放済みステージの種族だけ(ステージ1)', t.ctx.box[0] && t.ctx.box[0].name === 'ステージ1の仲間', `name=${t.ctx.box[0] && t.ctx.box[0].name}`);
        check('★5はHPが1.25倍になる', t.ctx.box[0].maxHp === 65, `maxHp=${t.ctx.box[0].maxHp}`);
        check('★5は攻撃が1.25倍になる', t.ctx.box[0].atk === 13, `atk=${t.ctx.box[0].atk}`);
        check('★5はレア度5で記録される', t.ctx.box[0].rarity === 5);
        check('初めての種族なら図鑑のマイルストーンを見る', t.isDexCalled());
        check('ダイヤが10減る', t.ctx.diamonds === 10, `diamonds=${t.ctx.diamonds}`);
      }
      // ★3のとき: 倍率は付かない
      {
        const t = makeCtx(3);
        const fn = runJsIn(t.ctx, 'js/island-shop.ts', fnSrc2, 'buyRareFoodGacha');
        fn();
        check('★3はHP・攻撃そのまま', t.ctx.box[0].maxHp === 52 && t.ctx.box[0].atk === 10, `maxHp=${t.ctx.box[0].maxHp} atk=${t.ctx.box[0].atk}`);
      }
    }
  }
}

// ---------- E2: プレミアムそうびガチャ(ダイヤ20)に確認ダイアログが無い ----------
console.log('--- E2: プレミアムそうびガチャの確認 ---');
{
  const pullIdx = fusionSrc.indexOf("btn-gacha-pull");
  const pullBlock = fusionSrc.slice(pullIdx, fusionSrc.indexOf('function executeEquipGachaPull'));
  check('「ひく」ボタンは確認ダイアログを挟んでから引く',
    /confirmDiamondPurchase/.test(pullBlock) && /executeEquipGachaPull/.test(pullBlock));
  check('確認の文面にダイヤ20こと書いてある',
    /プレミアムそうびガチャを ダイヤ\$\{GACHA_COST_PREMIUM_EQUIP\}こで ひきますか？/.test(pullBlock));
  check('ダイヤが足りないときは確認を出さずに止まる',
    /ダイヤが たりない/.test(pullBlock));
}

// ---------- E3: 合成に確認ダイアログが無い ----------
console.log('--- E3: 合成の確認 ---');
{
  const fnSrc = extractFunction(fusionSrc, 'function executeFusion(');
  check('executeFusion が抜き出せる', !!fnSrc);
  if (fnSrc) {
    check('合成は確認ダイアログを挟む', /id: 'fusion-execute'/.test(fnSrc));
    check('確認の文面に2体の名前と80コインが入る',
      /合成しますか？/.test(fnSrc) && /FUSION_COST_COINS/.test(fnSrc));
    check('確認の「がっせいする」でだけ実行される', /onYes: runFusion/.test(fnSrc));
    check('確認を出す前にコイン・仲間を消費しない(消費は runFusion の中だけ)',
      fnSrc.indexOf('const runFusion') >= 0
      && fnSrc.slice(fnSrc.indexOf('const runFusion'), fnSrc.indexOf('openConfirmDialog({')).includes('coins -= FUSION_COST_COINS'));
  }
  // 合成の動き: 確認が出るまでは何も消費せず、「がっせいする」で初めて消費される
  if (fnSrc) {
    const ctx = {
      console,
      window: {
        calcRecruitStats: (baseHp) => ({ maxHp: Math.round(baseHp * 1.15), hp: Math.round(baseHp * 1.15 * 0.8), atk: Math.round(5 + baseHp / 9) }),
      },
      document: { getElementById: () => ({ textContent: '' }) },
      fusionShopUiReady: true,
      fusionSelectedA: { name: 'A', rarity: 2 },
      fusionSelectedB: { name: 'B', rarity: 2 },
      coins: 100,
      FUSION_COST_COINS: 80,
      currentStageNo: 2,
      party: [],
      box: [],
      MAX_PARTY: 3,
      fusionShopDialogueEl: { textContent: '' },
      consumeFighterForFusion: () => { ctx.consumeCalls++; },
      consumeCalls: 0,
      pickFusionResultType: () => ({ name: '合成結果', color: 0x123456, baseHp: 100, captureBaseHp: 90, element: 'fire' }),
      calcCaptureLevel: () => 5,
      mpMaxForLevel: () => 30,
      initFreshness: () => {},
      markMonsterCaught: () => false,
      checkDexMilestones: () => {},
      addFieldFollower: () => {},
      updatePartyPanel: () => {},
      updateCurrencyUI: () => {},
      renderFusionShopList: () => {},
      finalizeFusionResult: () => { ctx.finalizeCalls++; },
      finalizeCalls: 0,
      confirmCalls: [],
      openConfirmDialog: (opts) => { ctx.confirmCalls.push(opts); return true; },
    };
    vm.createContext(ctx);
    const fn = runJsIn(ctx, 'js/island-fusion.ts', fnSrc, 'executeFusion');
    fn();
    check('確認が出るまではコインが減らない', ctx.coins === 100, `coins=${ctx.coins}`);
    check('確認が出るまでは仲間を消費しない', ctx.consumeCalls === 0);
    check('確認が出るまでは結果が出ない', ctx.finalizeCalls === 0);
    check('確認ダイアログが出る', ctx.confirmCalls.length === 1);
    check('確認の文面に2体の名前が入る',
      ctx.confirmCalls[0].message.includes('A') && ctx.confirmCalls[0].message.includes('B'));
    ctx.confirmCalls[0].onYes();
    check('「がっせいする」でコインが80減る', ctx.coins === 20, `coins=${ctx.coins}`);
    check('「がっせいする」で仲間2体を消費する', ctx.consumeCalls === 2);
    check('「がっせいする」で結果が出る', ctx.finalizeCalls === 1);
  }
}

// ---------- I1: 船長の影の再戦カウンターがセーブされない ----------
console.log('--- I1: 船長の影の再戦カウンター ---');
check('モジュール変数のカウンターは無くなっている',
  !/let eventGardenKillsSinceBoss/.test(stripLineComments(eventSrc)));
check('再戦カウンターは進捗フィールドで数える',
  /eventGardenProgress\.killsSinceBoss\+\+/.test(eventSrc));
// 2026/12/06 変更(海賊刷新): カウンターは記録専用になり、登場条件からは外れた。
// I1 の本題(セーブされる進捗フィールドで数える・倒したら0に戻る)はそのまま担保する。
check('再戦カウンターは登場条件に使われていない(記録専用)',
  !/eventGardenProgress\.killsSinceBoss >=/.test(eventSrc));
check('船長を倒したら進捗フィールドを0に戻す',
  /eventGardenProgress\.killsSinceBoss = 0;/.test(eventSrc));
{
  // 船長を倒したらカウンターが0に戻る(セーブされる進捗フィールドのほう)
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  const bossSrc = extractFunction(eventSrc, 'function defeatEventGardenBoss(');
  const growthSrc = extractFunction(eventSrc, 'function addEventGardenGrowth(');
  const milestonesMatch = eventSrc.match(/const CAPTAIN_MILESTONES[^=]*= \[[\s\S]*?\n\];/);
  check('船長の撃破関数が抜き出せる', !!scaleSrc && !!bossSrc && !!growthSrc);
  if (scaleSrc && bossSrc) {
    const toasts = [];
    const ctx = {
      console,
      window: {
        coins: 0,
        getCompostSaveState: () => ({ berries: 0, nuts: 0, growth: 0 }),
        restoreCompostSaveState: () => {},
        grantFieldHarvest: () => {},
        updateCurrencyUI: () => {},
        saveGame: () => true,
        showToast: (m) => toasts.push(m),
      },
      eventGardenProgress: { bossCleared: false, bossWins: 0, claimedBossMilestones: [], killsSinceBoss: 7 },
      eventGardenBoss: { visible: true, position: { x: 0, z: 0 } },
      consumables: { potion: 0, mpPotion: 0, revive: 0 },
      updateEventGardenQuestHud: () => {},
      spawnGardenBurst: () => {},
    };
    vm.createContext(ctx);
    // 2026/12/03 追加(バグ修正の弾・I5): defeatEventGardenBoss は addEventGardenGrowth も呼ぶので、一緒に抜き出す
    const code = (milestonesMatch ? milestonesMatch[0] + '\n' : '') + (growthSrc || '') + '\n' + scaleSrc + '\n' + bossSrc;
    const fn = runJsIn(ctx, 'js/event-stage.ts', code, 'defeatEventGardenBoss');
    fn();
    check('船長を倒したら再戦カウンターが0に戻る', ctx.eventGardenProgress.killsSinceBoss === 0, `killsSinceBoss=${ctx.eventGardenProgress.killsSinceBoss}`);
  }
}

// ---------- I4: 組み合わせ料理で、やさいだけ相性ボーナスが付かない ----------
console.log('--- I4: 組み合わせ料理のやさいの相性ボーナス ---');
{
  const comboMatch = lifeSrc.match(/const COMBO_INGREDIENTS: ComboIngredientDef\[\] = \[[\s\S]*?\n\];/);
  const fnSrc = extractFunction(lifeSrc, 'function computeComboMeal(');
  check('computeComboMeal が抜き出せる', !!comboMatch && !!fnSrc);
  if (comboMatch && fnSrc) {
    const ctx = {
      console,
      window: {},
      getNutrientOfFish: (name) => ({ 'タイ': 'vitamin', 'ヒラメ': 'mineral', 'マグロ': 'fat', 'サバ': 'protein' }[name] || 'protein'),
      FISH_SPECIES: [{ name: 'タイ', eatRestore: 3 }, { name: 'ヒラメ', eatRestore: 2 }, { name: 'マグロ', eatRestore: 4 }, { name: 'サバ', eatRestore: 2 }],
    };
    vm.createContext(ctx);
    const fn = runJsIn(ctx, 'js/island-life.ts', comboMatch[0] + '\n' + fnSrc, 'computeComboMeal');
    const vegMatch = fn('タイ', 'vegetable');
    check('やさい: 相性が合うと毒耐性+0.4になる', vegMatch.matched === true && vegMatch.poisonResist === 0.5, `poisonResist=${vegMatch.poisonResist}`);
    const vegNoMatch = fn('サバ', 'vegetable');
    check('やさい: 相性が合わないときは毒耐性+0.2のまま', vegMatch.matched === true && vegNoMatch.matched === false && vegNoMatch.poisonResist === 0.3, `poisonResist=${vegNoMatch.poisonResist}`);
    const herbMatch = fn('ヒラメ', 'herb');
    check('ハーブ: 相性が合うと会心率+10%(変わらず)', herbMatch.matched === true && herbMatch.critBonus === 0.12, `critBonus=${herbMatch.critBonus}`);
    const nutsMatch = fn('マグロ', 'nuts');
    check('木の実: 相性が合うと攻撃×1.15(変わらず)', nutsMatch.matched === true && nutsMatch.atkMult === 1.15, `atkMult=${nutsMatch.atkMult}`);
    const nutsNoMatch = fn('サバ', 'nuts');
    check('木の実: 相性が合わないときは攻撃×1.10(変わらず)', nutsNoMatch.matched === false && nutsNoMatch.atkMult === 1.1, `atkMult=${nutsNoMatch.atkMult}`);
  }
}

// ---------- I5: 作物を植えていないのに肥料がたまる ----------
console.log('--- I5: 作物を植えていないときの肥料 ---');
{
  const addGrowthSrc = extractFunction(compostSrc, 'function addCompostGrowth(');
  const companionSrc = extractFunction(compostSrc, 'function addFieldCompanionFertilizer(');
  const restoreFieldSrc = extractFunction(compostSrc, 'function restoreFieldSaveState(');
  const cropsMatch = compostSrc.match(/const FIELD_CROPS: FieldCropDef\[\] = \[[\s\S]*?\n\];/);
  check('addCompostGrowth が抜き出せる', !!addGrowthSrc);
  check('addFieldCompanionFertilizer が抜き出せる', !!companionSrc);
  check('restoreFieldSaveState が抜き出せる', !!restoreFieldSrc);
  if (addGrowthSrc) {
    // おまつりのボーナス(addCompostGrowth)は、作物を植えていないときはたまらない
    const code = 'let fieldCrop = null;\nlet compostGrowth = 0;\n'
      + 'function updateCompostHillAppearance(){}\nfunction saveGame(){ return true; }\n'
      + addGrowthSrc + '\n'
      + 'addCompostGrowth(2);\nconst noCrop = compostGrowth;\n'
      + 'fieldCrop = "vegetable";\naddCompostGrowth(2);\nconst withCrop = compostGrowth;\n';
    const ctx = { console, window: {} };
    vm.createContext(ctx);
    const r = runJsIn(ctx, 'js/island-compost.ts', code, '{ noCrop, withCrop }');
    check('作物を植えていないとき、おまつりの肥料ボーナスはたまらない', r.noCrop === 0, `growth=${r.noCrop}`);
    check('作物を植えているときは、おまつりの肥料ボーナスがたまる', r.withCrop === 2, `growth=${r.withCrop}`);
  }
  if (companionSrc) {
    // 仲間の肥料化は、作物を植えていないときは確認も出さない
    const code = 'let fieldCrop = null;\nlet compostGrowth = 0;\n'
      + 'const box = [{ name: "かびた仲間" }];\n'
      + 'const toasts = [];\nfunction showToast(m){ toasts.push(m); }\n'
      + 'const confirms = [];\nfunction openConfirmDialog(opts){ confirms.push(opts); return true; }\n'
      + 'function isCompostEligible(){ return true; }\n'
      + 'function renderBoxRoster(){}\nfunction getCompostStage(){ return 1; }\n'
      + 'function updateCompostHillAppearance(){}\nfunction renderFieldModal(){}\nfunction saveGame(){ return true; }\n'
      + companionSrc + '\n'
      + 'addFieldCompanionFertilizer(0);\n'
      + 'const noCropToasts = toasts.slice();\nconst noCropConfirms = confirms.length;\nconst noCropGrowth = compostGrowth;\n'
      + 'fieldCrop = "vegetable";\naddFieldCompanionFertilizer(0);\n'
      + 'const withCropConfirms = confirms.length;\n'
      + 'if (confirms.length) confirms[0].onYes();\n'
      + 'const boxLen = box.length;\nconst withCropGrowth = compostGrowth;\n';
    const ctx = { console, window: {} };
    vm.createContext(ctx);
    const r = runJsIn(ctx, 'js/island-compost.ts', code, '{ noCropToasts, noCropConfirms, noCropGrowth, withCropConfirms, boxLen, withCropGrowth }');
    check('作物を植えていないとき、仲間の肥料化は「まず作物を植えよう」と言って止まる',
      r.noCropToasts.some((m) => m.includes('まず作物を植えよう')) && r.noCropConfirms === 0 && r.noCropGrowth === 0);
    check('作物を植えているときは、仲間の肥料化の確認が出る', r.withCropConfirms === 1);
    check('確認で「たい肥にする」を選ぶと仲間が肥料になる(たい肥+2)', r.boxLen === 0 && r.withCropGrowth === 2, `box=${r.boxLen} growth=${r.withCropGrowth}`);
  }
  if (restoreFieldSrc && cropsMatch) {
    // 2026/12/03 変更(小バグ・畑の余りたい肥): 作物を植えていないセーブでも、ロードで肥料は残る。
    // 以前は「肥料>0・作物なしは迂回ルート」として0に戻していたが、収穫で余ったたい肥
    // (必要な分だけ引いた残り)も作物なしで残るようになったため、0戻しはやめた。
    // 迂回ルート自体はバグ修正の弾・I5で塞いである。
    const code = 'let fieldCrop = null;\nlet fieldVegetable = 0;\nlet fieldHerb = 0;\n'
      + 'let fieldFertilizerUsed = { fish: 0, berry: 0, nuts: 0 };\nlet compostGrowth = 5;\n'
      + 'function renderFieldModal(){}\n'
      + cropsMatch[0] + '\n' + restoreFieldSrc + '\n'
      + 'restoreFieldSaveState({ crop: null });\nconst noCropGrowth = compostGrowth;\n'
      + 'compostGrowth = 3;\nrestoreFieldSaveState({ crop: "vegetable" });\n'
      + 'const withCropGrowth = compostGrowth;\nconst cropAfter = fieldCrop;\n';
    const ctx = { console, window: {} };
    vm.createContext(ctx);
    const r = runJsIn(ctx, 'js/island-compost.ts', code, '{ noCropGrowth, withCropGrowth, cropAfter }');
    check('作物を植えていないセーブでも、ロードで肥料が残る(収穫の余り)', r.noCropGrowth === 5, `growth=${r.noCropGrowth}`);
    check('作物を植えているセーブは、ロードで肥料が残る', r.withCropGrowth === 3 && r.cropAfter === 'vegetable', `growth=${r.withCropGrowth}`);
  }
  // 海賊・おまつりの肥料ボーナスも、作物を植えていないときは増えない
  {
    const fnSrc = extractFunction(eventSrc, 'function addEventGardenGrowth(');
    check('addEventGardenGrowth が抜き出せる', !!fnSrc);
    if (fnSrc) {
      const run = (planted) => {
        const ctx = { console, window: { isFieldCropPlanted: () => planted } };
        vm.createContext(ctx);
        const fn = runJsIn(ctx, 'js/event-stage.ts', fnSrc, 'addEventGardenGrowth');
        const st = { berries: 0, nuts: 0, growth: 0 };
        fn(st, 2);
        return st.growth;
      };
      check('作物を植えていないとき、海賊の肥料ボーナスは増えない', run(false) === 0);
      check('作物を植えているとき、海賊の肥料ボーナスは増える', run(true) === 2);
      const ctx = { console, window: {} };
      vm.createContext(ctx);
      const fn = runJsIn(ctx, 'js/event-stage.ts', fnSrc, 'addEventGardenGrowth');
      const st = { berries: 0, nuts: 0, growth: 0 };
      fn(st, 1);
      check('判定関数が無いときは旧どおり増やす', st.growth === 1);
    }
    check('海賊の肥料ボーナスは全部ヘルパー経由になっている',
      // compostState.growth += はヘルパー本体の1か所だけ。呼び出しは8か所。
      (stripLineComments(eventSrc).match(/compostState\.growth \+=/g) || []).length === 1
      && (stripLineComments(eventSrc).match(/compostState\.growth\+\+/g) || []).length === 0
      && (eventSrc.match(/addEventGardenGrowth\(compostState, /g) || []).length === 8);
    check('仲間の肥料化の行は作物を植えていないときは出ない',
      /function renderFieldCompanionHtml[\s\S]*?if \(!fieldCrop\) return '';/.test(compostSrc));
    check('畑の作物があるかどうかを聞けるヘルパーがある',
      /function isFieldCropPlanted/.test(compostSrc) && /window\.isFieldCropPlanted = isFieldCropPlanted;/.test(compostSrc));
  }
}

// ---------- M2: トレーナーの視界の自動挑戦が、再訪でまた発動する ----------
console.log('--- M2: トレーナーの再訪時の自動挑戦 ---');
{
  const fnSrc = extractFunction(mazeSrc, 'function spawnTrainerAt(');
  check('spawnTrainerAt が抜き出せる', !!fnSrc);
  if (fnSrc) {
    check('一度勝ったトレーナーは spotted=true で生まれる',
      /spotted: isTrainerBeaten\(stageNo, floorNo\)/.test(fnSrc));
    check('勝っていないトレーナーは spotted=false で生まれる(初期値は勝敗で決まる)',
      !/spotted: false/.test(fnSrc));
  }
  check('視界に入ったときの自動挑戦は spotted を見る(変わらず)',
    /!t\.spotted/.test(mazeSrc));
}

// ---------- M3: 確認ダイアログの上書き競合 ----------
console.log('--- M3: 確認ダイアログの上書き競合 ---');
check('openConfirmDialog は開けたかどうかを返す(boolean)',
  /function openConfirmDialog\(opts: ConfirmDialogOptions\): boolean/.test(confirmSrc));
check('すでに開いているときは false を返して開かない',
  /if \(confirmDialogOpen\) return false;/.test(confirmSrc));
check('開けたときは true を返す', /return true;\n\}/.test(confirmSrc));
check('ボスの扉は開けたときだけ promptOpen を立てる',
  /const opened = openConfirmDialog\(\{[\s\S]*?if \(opened\) gate\.promptOpen = true;/.test(mainSrc));
// 2026/12/03(dv): 宝箱の確認ダイアログ(showChestConfirm)は削除済み。宝箱は確認なしで直接開くので promptOpen は無い
check('宝箱は確認ダイアログを使わない(promptOpen も無い)',
  !/chest\.promptOpen/.test(mainSrc) && !/showChestConfirm/.test(mainSrc));
check('いやしの泉は開けたときだけ promptOpen を立てる',
  /if \(opened\) spot\.promptOpen = true;/.test(mainSrc));
check('偽の出口は開けたときだけ promptOpen を立てる',
  /if \(opened\) f\.promptOpen = true;/.test(mazeSrc));
check('謎の老人は開けたときだけ promptOpen を立てる',
  /if \(opened\) elder\.promptOpen = true;/.test(mazeSrc));
check('学びの回廊の入口は開けたときだけ promptOpen を立てる',
  /if \(opened\) c\.promptOpen = true;/.test(mazeSrc));
{
  const allPromptOpen = (stripLineComments(mainSrc) + '\n' + stripLineComments(mazeSrc)).match(/.*promptOpen = true.*/g) || [];
  // 2026/12/03(dv): 宝箱の分は showChestConfirm の削除で無くなったので 6→5か所
  check('promptOpen = true は全部「開けたときだけ」になっている(5か所)',
    allPromptOpen.length === 5 && allPromptOpen.every((line) => /if \(opened\)/.test(line)),
    `found=${allPromptOpen.length}`);
}
{
  // 確認ダイアログの動き: 開いている最中に2つ目を開こうとしても、最初の内容は上書きされない
  const openSrc = extractFunction(confirmSrc, 'function openConfirmDialog(');
  const closeSrc = extractFunction(confirmSrc, 'function closeConfirmDialog(');
  check('openConfirmDialog / closeConfirmDialog が抜き出せる', !!openSrc && !!closeSrc);
  if (openSrc && closeSrc) {
    const code = 'const panel = { style: { display: "none" } };\n'
      + 'const msgEl = { textContent: "" };\n'
      + 'const yesBtn = { textContent: "", focus: function(){} };\n'
      + 'const noBtn = { textContent: "", focus: function(){} };\n'
      + 'const document = { getElementById: function(id){ return {"generic-confirm-panel": panel, "generic-confirm-message": msgEl, "btn-generic-confirm-yes": yesBtn, "btn-generic-confirm-no": noBtn}[id] || null; } };\n'
      + 'const SFX = { menu: function(){} };\n'
      + 'let confirmDialogOpen = false;\n'
      + 'let confirmDialogCurrentId = null;\n'
      + 'let confirmDialogYesCallback = null;\n'
      + 'let confirmDialogNoCallback = null;\n'
      + 'const confirmDialogPanel = document.getElementById("generic-confirm-panel");\n'
      + 'const confirmDialogMessageEl = document.getElementById("generic-confirm-message");\n'
      + 'const btnConfirmDialogYes = document.getElementById("btn-generic-confirm-yes");\n'
      + 'const btnConfirmDialogNo = document.getElementById("btn-generic-confirm-no");\n'
      + openSrc + '\n' + closeSrc + '\n'
      + 'const first = openConfirmDialog({ message: "最初の確認", onYes: function(){} });\n'
      + 'const firstMsg = msgEl.textContent;\n'
      + 'const second = openConfirmDialog({ message: "二番目の確認", onYes: function(){} });\n'
      + 'const secondMsg = msgEl.textContent;\n'
      + 'closeConfirmDialog();\n'
      + 'const third = openConfirmDialog({ message: "三番目の確認", onYes: function(){} });\n'
      + 'const thirdMsg = msgEl.textContent;\n';
    const ctx = { console, window: { confirmDialogOpen: false } };
    vm.createContext(ctx);
    const r = runJsIn(ctx, 'js/confirm-dialog.ts', code, '{ first, firstMsg, second, secondMsg, third, thirdMsg, panelDisplay: panel.style.display, windowOpen: window.confirmDialogOpen }');
    check('1つ目のダイアログは開ける(true)', r.first === true);
    check('1つ目の文面が表示される', r.firstMsg === '最初の確認');
    check('開いている最中の2つ目は開けない(false)', r.second === false);
    check('2つ目を開こうとしても1つ目の文面は上書きされない', r.secondMsg === '最初の確認');
    check('閉じたあとはまた開ける(true)', r.third === true);
    check('閉じたあとに開いた文面が表示される', r.thirdMsg === '三番目の確認');
    check('開いたあとはパネルが表示され、windowにも開いていることが分かる',
      r.panelDisplay === 'block' && r.windowOpen === true);
  }
}

// ---------- npm test のチェーン ----------
console.log('--- npm test のチェーン ---');
const pkgSrc = read('package.json');
check('npm test のチェーンにこのテストが追加されている', pkgSrc.includes('test_bugfix_batch2.js'));

console.log(`\nバグ修正の弾・第4弾のテスト: ${passed}件 合格 / ${failed}件 不合格`);
if (failed > 0) process.exit(1);
})();
