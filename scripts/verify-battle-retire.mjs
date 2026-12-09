// 戦闘リタイアの実画面確認 (2026/12/09 追加)
// 使い方: npm run build のあと node scripts/verify-battle-retire.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'battle-retire');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8977;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
const LOG_FILE = path.join(OUT, 'verify.log');
fs.writeFileSync(LOG_FILE, '');
function logLine(s) { console.log(s); try { fs.appendFileSync(LOG_FILE, s + '\n'); } catch (e) {} }
function check(name, ok, detail) {
  if (ok) { passed++; logLine('  [PASS] ' + name); }
  else { failed++; logLine('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

let browser = null;
try {
  {
    const probe = () => new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false));
      req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    const t0 = Date.now();
    for (;;) {
      if (await probe()) break;
      if (Date.now() - t0 > 60000) throw new Error('配信サーバーが起動しない');
      await sleep(500);
    }
  }
  let page = null;
  const launchPage = async (viewport) => {
    if (browser) { await browser.close().catch(() => {}); browser = null; }
    browser = await chromium.launch({
      executablePath: CHROME,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
    });
    const ctx = await browser.newContext({ viewport });
    page = await ctx.newPage();
    await page.route('**/*.mp3', (route) => route.abort());
    await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
    await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
    await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
    page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 300)));
    page.on('crash', () => logLine('[pagecrash] renderer crashed'));
    return page;
  };
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const evT = (fn, arg, ms = 60000) => Promise.race([
    page.evaluate(fn, arg).catch(() => null),
    sleep(ms).then(() => null),
  ]);
  const shot = async (name) => {
    await Promise.race([
      page.screenshot({ path: path.join(OUT, name) }).catch(() => {}),
      sleep(20000),
    ]);
  };

  const bootToIsland = async () => {
    await page.addInitScript(() => {
      try {
        localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
          renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
        }));
      } catch (e) { /* noop */ }
    });
    for (let attempt = 0; attempt < 3; attempt++) {
      try { await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 }); break; }
      catch (e) { if (attempt === 2) throw e; await sleep(3000); }
    }
    {
      const t0 = Date.now();
      let lastLog = 0;
      for (;;) {
        const st = await evT(() => {
          const tap = document.getElementById('title-tap-start');
          return {
            roster: typeof window.renderPartyRoster,
            enemies: typeof ENEMY_TYPES,
            tap: !!tap && tap.getClientRects().length > 0,
            titleNew: !!document.getElementById('btn-title-new'),
            ready: document.readyState,
          };
        }, null, 30000);
        if (st && st.roster === 'function' && st.enemies !== 'undefined') break;
        if (st && st.tap) await ev(() => document.getElementById('title-tap-start')?.click()).catch(() => {});
        if (Date.now() - lastLog > 30000) { lastLog = Date.now(); logLine(`  [boot] script-wait ${Math.round((Date.now() - t0) / 1000)}s ${JSON.stringify(st)}`); }
        if (Date.now() - t0 > 900000) { await shot('boot-timeout.png'); throw new Error('スクリプト読み込みが終わらない ' + JSON.stringify(st)); }
        await sleep(1000);
      }
    }
    await sleep(1000);
    await ev(() => document.getElementById('btn-title-new')?.click());
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 600000) throw new Error('島で動けるようにならない');
      const s = await evT(() => {
        const g = (n) => { try { return eval(n); } catch (e) { return undefined; } };
        const start = document.getElementById('btn-appearance-start');
        const r = start?.getBoundingClientRect();
        return {
          confirm: window.confirmDialogOpen === true,
          startReady: !!start && !!r && r.width > 0 && getComputedStyle(start).display !== 'none',
          cut: g('openingCutscenePlaying'),
          dlg: g('dialogueOpen') === true,
          island: !!g('islandPlayer'),
          nameModal: (() => { const el = document.getElementById('name-input-modal'); return !!el && (el.classList.contains('show') || getComputedStyle(el).display !== 'none'); })(),
        };
      });
      if (!s) { await sleep(500); continue; }
      if (s.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {}); await sleep(400); continue; }
      if (s.startReady) { await ev(() => document.getElementById('btn-appearance-start')?.click()); await sleep(600); continue; }
      if (s.nameModal) {
        await ev(() => {
          const inp = document.getElementById('name-input-field');
          if (inp) inp.value = 'テスト';
          document.getElementById('btn-name-input-ok')?.click();
        }).catch(() => {});
        await sleep(400); continue;
      }
      if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(300); continue; }
      if (s.island && !s.cut) break;
      await sleep(500);
    }
    await sleep(800);
  };

  const waitCommandReady = async (ms = 180000) => {
    const t0 = Date.now();
    for (;;) {
      const s = await evT(() => {
        const g = (n) => { try { return eval(n); } catch (e) { return undefined; } };
        const b = document.getElementById('btn-normal-atk');
        return {
          dlg: g('dialogueOpen') === true,
          ready: !!b && b.getClientRects().length > 0 && !b.disabled,
          inBattle: !!g('battleState'),
        };
      });
      if (s && !s.dlg && s.ready) return true;
      if (s && s.dlg) await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      if (Date.now() - t0 > ms) return false;
      await sleep(400);
    }
  };

  const measureRetire = () => evT(() => {
    const b = document.getElementById('btn-battle-retire-cmd');
    const acts = document.getElementById('battle-actions');
    const run = document.getElementById('btn-run');
    const r = b?.getBoundingClientRect();
    const ar = acts?.getBoundingClientRect();
    const rr = run?.getBoundingClientRect();
    const overlap = (a, c) => !!a && !!c && a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom;
    const cards = Array.from(document.querySelectorAll('.ally-card, .battle-ally-card')).map((el) => el.getBoundingClientRect());
    return {
      visible: !!r && r.width > 0 && r.height > 0,
      disabled: !!b?.disabled,
      label: b?.textContent?.trim(),
      inViewport: !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      belowRun: !!r && !!rr && r.top >= rr.bottom - 1,
      overlapsCard: cards.some((c) => overlap(r, c)),
      actionsRect: ar ? { w: Math.round(ar.width), h: Math.round(ar.height) } : null,
      rect: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null,
    };
  });

  // ================= PC広画面 =================
  await launchPage({ width: 1280, height: 720 });
  await bootToIsland();
  logLine('PC: 島に到達');

  const coins0 = await evT(() => eval('coins'));
  await evT(() => {
    reloadCurrentStage(1);
    const e = enemies.find((x) => x.alive && !x.isBoss) || enemies.find((x) => x.alive);
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    startBattle(e);
    return e?.type?.name;
  });
  check('PC: 通常戦闘が始まりコマンド選択になる', await waitCommandReady());
  await sleep(800);
  const m1 = await measureRetire();
  logLine('  measure: ' + JSON.stringify(m1));
  check('PC: リタイアボタンが見えて押せる', m1?.visible && !m1.disabled && m1.label === 'リタイア');
  check('PC: リタイアボタンが画面内にある', m1?.inViewport === true);
  check('PC: リタイアボタンが味方カードと重ならない', m1?.overlapsCard === false);
  await shot('retire-pc-battle.png');

  // 戦闘メニュー(テキスト削除後)
  await ev(() => document.getElementById('battle-menu-button')?.click());
  await sleep(500);
  const menuInfo = await evT(() => {
    const p = document.getElementById('battle-menu-panel');
    const r = p?.getBoundingClientRect();
    return {
      open: !!p && p.style.display !== 'none',
      text: p?.textContent || '',
      h: r ? Math.round(r.height) : 0,
    };
  });
  check('PC: 戦闘メニューに長い説明がない', menuInfo?.open && !menuInfo.text.includes('たたかいかた') && !menuInfo.text.includes('コマンドの意味'));
  check('PC: 戦闘メニューにリタイアボタンがある', menuInfo?.text.includes('リタイア'));
  await shot('retire-pc-menu.png');
  await ev(() => document.getElementById('btn-battle-menu-close')?.click());
  await sleep(300);

  // リタイア確認 → やめる
  await ev(() => document.getElementById('btn-battle-retire-cmd')?.click());
  await sleep(500);
  const conf1 = await evT(() => ({
    open: window.confirmDialogOpen === true,
    msg: document.getElementById('generic-confirm-message')?.textContent || '',
    yes: document.getElementById('btn-generic-confirm-yes')?.textContent,
    no: document.getElementById('btn-generic-confirm-no')?.textContent,
  }));
  check('PC: リタイア確認ダイアログが出る', conf1?.open === true && conf1.yes === 'リタイアする');
  check('PC: 確認文に報酬なしが書いてある', conf1?.msg.includes('報酬は もらえません'));
  await shot('retire-pc-confirm.png');
  await ev(() => document.getElementById('btn-generic-confirm-no')?.click());
  await sleep(500);
  check('PC: やめると戦闘が続く', await evT(() => !!eval('battleState')) === true);

  // リタイア実行 → 島へ戻る・コイン不変
  await ev(() => document.getElementById('btn-battle-retire-cmd')?.click());
  await sleep(400);
  await ev(() => document.getElementById('btn-generic-confirm-yes')?.click());
  await sleep(1500);
  const after1 = await evT(() => {
    const o = document.getElementById('island-overlay');
    return {
      battleGone: !eval('battleState'),
      island: !!o && o.style.display !== 'none',
      coins: eval('coins'),
    };
  });
  check('PC: リタイアで戦闘が終わり島へ戻る', after1?.battleGone === true && after1.island === true);
  check('PC: リタイアでコインが減らない', after1?.coins === coins0, `before=${coins0} after=${after1?.coins}`);
  await shot('retire-pc-island.png');

  // ボス戦(逃走不可)でもリタイアできる
  await evT(() => {
    reloadCurrentStage(1);
    let boss = enemies.find((x) => x.isBoss && x.alive);
    if (!boss) {
      const type = ENEMY_TYPES.find((t) => t && t.name === 'バースデーケーキ王') || ENEMY_TYPES[0];
      boss = { type, hp: 500, maxHp: 500, alive: true, isBoss: true, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
    }
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    startBattle(boss);
    return boss.type?.name;
  });
  check('PC: ボス戦が始まる', await waitCommandReady());
  await sleep(800);
  const bossBtns = await evT(() => ({
    runDisabled: document.getElementById('btn-run')?.disabled,
    retireDisabled: document.getElementById('btn-battle-retire-cmd')?.disabled,
  }));
  check('PC: ボス戦では「にげる」が押せない', bossBtns?.runDisabled === true);
  check('PC: ボス戦でもリタイアは押せる', bossBtns?.retireDisabled === false);
  await shot('retire-pc-boss.png');
  await ev(() => document.getElementById('btn-battle-retire-cmd')?.click());
  await sleep(400);
  await ev(() => document.getElementById('btn-generic-confirm-yes')?.click());
  await sleep(1500);
  check('PC: ボス戦リタイアで島へ戻る', await evT(() => !eval('battleState')) === true);

  // 協力(1人挑戦)のリタイア
  await evT(() => { window.CoopBattle._startSolo('easy', 'party'); });
  check('PC: 協力戦闘が始まる', await waitCommandReady(240000));
  await sleep(800);
  const mCoop = await measureRetire();
  check('PC: 協力戦闘でもリタイアが押せる', mCoop?.visible && !mCoop.disabled);
  await shot('retire-pc-coop.png');

  // 2人分の表示で離脱バッジを確認(表示シミュレーション)
  await evT(() => {
    const cb = window.CoopBattle;
    const mk = (name, typeName, el, owner) => cb._snapshot({ name, typeRef: { name: typeName, element: el }, element: el, level: 20, maxHp: 400, hp: 400, atk: 50, maxMp: 30, mp: 30 }, owner);
    const st = cb._initialState('easy', [mk('あかり', 'チョコドロップ', 'dark', 'm1'), mk('ぼたん', 'ドーナツリング', 'fire', 'm2')]);
    cb._setupDisplay(st, 'm1', 'm1');
    const s = cb._session();
    battleState = { enemies: [s.bossEnemy], targetIdx: 0, forkUsesRemaining: 0, faintedEnemies: [] };
    window.battleState = battleState;
    cb._sync();
    if (typeof placeBattleModels === 'function') placeBattleModels();
    if (typeof updateAllyHpList === 'function') updateAllyHpList();
    if (typeof updateEnemyTargetRow === 'function') updateEnemyTargetRow();
  });
  await sleep(800);
  await evT(() => { window.CoopBattle._hostMarkRetired('m2'); });
  await sleep(800);
  const leaveInfo = await evT(() => {
    const cards = Array.from(document.querySelectorAll('.ally-card, .battle-ally-card'));
    return {
      badge: cards.some((c) => c.textContent.includes('離脱')),
      retiredClass: cards.some((c) => c.classList.contains('coop-retired')),
      stillFighting: !!eval('battleState') && !window.CoopBattle._session().state.finished,
    };
  });
  check('PC: 協力で離脱した人のカードに「離脱」が出る', leaveInfo?.badge === true && leaveInfo.retiredClass === true);
  check('PC: 1人離脱しても戦闘は続く', leaveInfo?.stillFighting === true);
  await shot('retire-pc-coop-leave.png');
  // 自分もリタイア → 島へ戻る
  await evT(() => { window.CoopBattle._retireBattle(); });
  await sleep(1500);
  const coopAfter = await evT(() => {
    const o = document.getElementById('island-overlay');
    return { island: !!o && o.style.display !== 'none', coopActive: window.coopBattleActive === true };
  });
  check('PC: 協力リタイアで島へ戻り協力画面が閉じる', coopAfter?.island === true && coopAfter.coopActive === false);
  await shot('retire-pc-coop-island.png');

  // ================= スマホ横持ち =================
  await launchPage({ width: 844, height: 390 });
  await bootToIsland();
  logLine('SP: 島に到達');
  await evT(() => {
    reloadCurrentStage(1);
    const e = enemies.find((x) => x.alive && !x.isBoss) || enemies.find((x) => x.alive);
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    startBattle(e);
  });
  check('SP: 通常戦闘が始まる', await waitCommandReady());
  await sleep(800);
  const mSp = await measureRetire();
  logLine('  measure: ' + JSON.stringify(mSp));
  check('SP: リタイアボタンが見えて押せる', mSp?.visible && !mSp.disabled);
  check('SP: リタイアボタンが画面内にある', mSp?.inViewport === true);
  check('SP: リタイアボタンが味方カードと重ならない', mSp?.overlapsCard === false);
  await shot('retire-sp-battle.png');
  await ev(() => document.getElementById('battle-menu-button')?.click());
  await sleep(500);
  await shot('retire-sp-menu.png');
  await ev(() => document.getElementById('btn-battle-menu-close')?.click());
  await sleep(300);
  await ev(() => document.getElementById('btn-battle-retire-cmd')?.click());
  await sleep(500);
  await shot('retire-sp-confirm.png');
  await ev(() => document.getElementById('btn-generic-confirm-yes')?.click());
  await sleep(1500);
  check('SP: リタイアで島へ戻る', await evT(() => !eval('battleState')) === true);
  await shot('retire-sp-island.png');

  logLine(`\n結果: ${passed} passed / ${failed} failed`);
} catch (err) {
  logLine('[FATAL] ' + String(err && err.stack || err).slice(0, 1000));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed ? 1 : 0);
