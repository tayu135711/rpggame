/* 戦闘まわり夜間点検 (2026/12/17)
   - メニュー経由リタイアがラウンド実行中でも通る
   - waitタイマー消去で非同期が止まる
   - 食あたりでフォーク回数が返らない
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

async function main() {
  console.log('\n[メニュー経由リタイアはラウンド実行中に通らない]');
  {
    let dialogs = 0; const toasts = [];
    const req = loadActualFunction('js/battle-ui.ts', 'requestBattleRetire', {
      battleRetireInProgress: false,
      battleRetireKind: () => 'normal',
      battleRetireBlockedByDecidedOutcome: () => false,
      window: { isBattleResolving: true, showToast: (m) => toasts.push(m) },
      openConfirmDialog: () => { dialogs++; },
    });
    req.invoke();
    check('通常戦闘のラウンド実行中は確認ダイアログを開かない', dialogs === 0, `dialogs=${dialogs}`);
    check('実行中であることが分かる案内を出す', toasts.some((m) => /行動中/.test(m)), toasts.join('|'));

    let coopDialogs = 0;
    const coopReq = loadActualFunction('js/battle-ui.ts', 'requestBattleRetire', {
      battleRetireInProgress: false,
      battleRetireKind: () => 'coop',
      battleRetireBlockedByDecidedOutcome: () => false,
      window: { isBattleResolving: true, showToast: () => {} },
      openConfirmDialog: () => { coopDialogs++; },
    });
    coopReq.invoke();
    check('協力は再生中でも離脱できる従来仕様を保つ', coopDialogs === 1);

    const dex = read('js/island-dex.ts');
    const retireFn = dex.slice(dex.indexOf('function openRetireConfirmDialog'), dex.indexOf('if (retireBtn)'));
    check('探索メニューのリタイアも戦闘中は戦闘用リタイアへ回す',
      /window\.battleState[\s\S]{0,200}requestBattleRetire/.test(retireFn));
  }

  console.log('\n[waitタイマーを消しても非同期が止まらない]');
  {
    const ui = read('js/battle-ui.ts');
    const start = ui.indexOf('const activeBattleTimeouts');
    const end = ui.indexOf('window.clearAllBattleTimeouts = clearAllBattleTimeouts;') + 'window.clearAllBattleTimeouts = clearAllBattleTimeouts;'.length;
    const waitStart = ui.indexOf('function wait(ms: number)');
    const waitEnd = ui.indexOf('\n}\n', waitStart) + 3;
    const segment = ui.slice(start, end) + '\nconst BATTLE_PACE_MULT = 1;\n' + ui.slice(waitStart, waitEnd)
      + '\nthis.__api = { wait, clearAllBattleTimeouts, setBattleTimeout };';
    const timers = new Map(); let nextId = 1;
    const win = {
      battleTimeScale: 1,
      setTimeout: (fn, ms) => { const id = nextId++; timers.set(id, { fn, ms }); return id; },
      clearTimeout: (id) => { timers.delete(id); },
    };
    const ctx = { window: win, setTimeout: win.setTimeout, clearTimeout: win.clearTimeout, console };
    vm.createContext(ctx);
    vm.runInContext(transformSync('battle-ui.ts', segment).code, ctx);
    let resolved = false;
    const p = ctx.__api.wait(1000).then(() => { resolved = true; });
    ctx.__api.clearAllBattleTimeouts();
    await Promise.race([p, new Promise((r) => setTimeout(r, 100))]);
    check('clearAllBattleTimeouts で wait が解決する', resolved === true);
    check('消去後に戦闘タイマーが残らない', timers.size === 0, `timers=${timers.size}`);

    // 通常のタイマー発火でも解決し、二重解決で壊れない
    let resolved2 = false;
    const p2 = ctx.__api.wait(10).then(() => { resolved2 = true; });
    for (const [id, t] of [...timers.entries()]) { timers.delete(id); t.fn(); }
    await p2;
    ctx.__api.clearAllBattleTimeouts();
    check('通常発火でも wait が解決する', resolved2 === true);
  }

  console.log('\n[食あたりでフォーク回数が返る]');
  {
    const battleState = { enemies: [{ hp: 100, type: { name: 'ザコ' } }], forkUsesRemaining: 1 };
    const fork = loadActualFunction('js/battle-commands.ts', 'executeMagicForkAttack', {
      battleState,
      window: {
        checkFreshnessImpairment: () => ({ failed: true, reasonText: '食あたりで うごけない！' }),
        showAllyModel: () => {},
      },
      resolveCommandTarget: () => battleState.enemies[0],
      escapeHtml: (s) => String(s),
      log: () => {},
      wait: async () => {},
    });
    await fork.invoke({ name: '主人公', atk: 10 }, battleState.enemies[0]);
    check('食あたりで不発なら使用回数が1戻る', battleState.forkUsesRemaining === 2,
      `forkUsesRemaining=${battleState.forkUsesRemaining}`);

    const noTargetState = { enemies: [], forkUsesRemaining: 1 };
    const fork2 = loadActualFunction('js/battle-commands.ts', 'executeMagicForkAttack', {
      battleState: noTargetState,
      window: { checkFreshnessImpairment: () => null, showAllyModel: () => {} },
      resolveCommandTarget: () => null,
      escapeHtml: (s) => String(s),
      log: () => {},
      wait: async () => {},
    });
    await fork2.invoke({ name: '主人公', atk: 10 }, null);
    check('対象がいなくて不発でも使用回数が1戻る', noTargetState.forkUsesRemaining === 2,
      `forkUsesRemaining=${noTargetState.forkUsesRemaining}`);

    const cmd = read('js/battle-commands.ts');
    const support = cmd.slice(cmd.indexOf('async function executeSupportSkill'), cmd.indexOf('async function executeSkillAttack'));
    check('支援技の食あたりではフォーク回数を増やさない', !support.includes('forkUsesRemaining'));
  }

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
