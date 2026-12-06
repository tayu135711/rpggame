#!/usr/bin/env node
/* =========================================================
   船移動の操作性改善の確認 (2026/12/06 追加)
   - キーボード操船: 加速して最高速付近まで出ること、旋回が行き過ぎずに収まること
   - スティック操船: アナログの倒し量で速度が変わること (半倒し=中速、全倒し=高速、
     離すと減速すること)。getJoystickVector の公開も確認する
   - 上陸補助: 桟橋へ向かうと近づくほど減速し、上陸確認が出て上陸できること
   - スマホ横持ち (844x390) で航行HUDとスティックが画面に収まること
   実ブラウザ (playwright-core + swiftshader) で通し確認し、
   スクリーンショットを e2e-report/sailing-controls/ に残す。
   使い方: npm run build && node scripts/e2e-sailing-controls-check.mjs
   npm test には含めない (他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'sailing-controls');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(DIST, p));
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// ナビゲーションと競合した evaluate は、読み込み完了を待って再試行する
async function safeEval(fn, arg) {
  for (let i = 0; i < 20; i++) {
    try { return await page.evaluate(fn, arg); }
    catch (e) {
      if (!String(e).includes('Execution context was destroyed') && !String(e).includes('navigation')) throw e;
      await page.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {});
      await sleep(1000);
    }
  }
  return page.evaluate(fn, arg);
}
const results = [];
function record(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));

async function waitIslandControllable(timeoutMs = 600000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await safeEval(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) {
      await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}

async function closeLoginBonusIfOpen() {
  const visible = await safeEval(() => {
    const m = document.getElementById('login-bonus-modal');
    return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
  });
  if (visible) {
    await safeEval(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await sleep(500);
  }
  // ログインボーナスの後に今日のお知らせカードが出る (新タイトル導線)
  for (let i = 0; i < 10; i++) {
    const notice = await safeEval(() => {
      const m = document.getElementById('daily-notice-modal');
      return !!m && m.classList.contains('show');
    });
    if (!notice) break;
    await safeEval(() => { const b = document.getElementById('btn-daily-notice-close'); if (b) b.click(); });
    await sleep(500);
  }
  return visible;
}

// 会話・選択肢が開いていたら進めて閉じる (出航直後の航行案内などが操船を塞ぐため)
async function dismissDialogues(timeoutMs = 90000) {
  const t0 = Date.now();
  for (;;) {
    const s = await safeEval(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      choice: !!document.querySelector('.quiz-option-btn')?.getClientRects().length,
      confirm: window.confirmDialogOpen === true,
    }));
    if (!s.dlg && !s.choice && !s.confirm) return;
    if (Date.now() - t0 > timeoutMs) throw new Error('会話が閉じない');
    if (s.choice) {
      await safeEval(() => document.querySelector('.quiz-option-btn')?.click());
    } else if (s.dlg) {
      await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    } else if (s.confirm) {
      await safeEval(() => { const b = document.getElementById('btn-generic-confirm-no'); if (b) b.click(); });
    }
    await sleep(250);
  }
}

async function sailState() {
  return safeEval(() => ({
    active: window.isSailingActive ? window.isSailingActive() : false,
    heading: typeof sailHeading !== 'undefined' ? sailHeading : null,
    speed: typeof sailSpeed !== 'undefined' ? sailSpeed : null,
    turnVel: typeof sailTurnVel !== 'undefined' ? sailTurnVel : null,
    camYaw: typeof sailCamYaw !== 'undefined' ? sailCamYaw : null,
    x: islandPort && islandPort.userData.boat ? islandPort.userData.boat.position.x : null,
    z: islandPort && islandPort.userData.boat ? islandPort.userData.boat.position.z : null,
  }));
}

async function waitSail(pred, timeoutMs, label) {
  const t0 = Date.now();
  let last = null;
  for (;;) {
    last = await sailState();
    if (pred(last)) return last;
    if (Date.now() - t0 > timeoutMs) throw new Error(`${label} が時間内に満たされない: ${JSON.stringify(last)}`);
    // 待ちの間に会話が開いたら進めておく (操船が塞がれないように)。
    // 確認ダイアログ (帰港確認など) は「まだ出る」側で閉じる (上陸確認は
    // 接岸フェーズが自前で扱うので、ここで閉じても問題ない)。
    const dlg = await safeEval(() => (typeof dialogueOpen !== 'undefined' ? dialogueOpen : false));
    if (dlg) await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    const confirm = await safeEval(() => window.confirmDialogOpen === true);
    if (confirm) await safeEval(() => { const b = document.getElementById('btn-generic-confirm-no'); if (b) b.click(); });
    await sleep(400);
  }
}

const angDiff = (a, b) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};

try {
  /* ===== 1. 新規開始 → ステージ1クリア済みを仕込んでリロード ===== */
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
  // 高負荷環境では表示アニメーションが遅れるため、要素の存在と状態を
  // ポーリングで待ち、クリックは DOM 経由で行う (表示待ちで詰まらないように)
  const waitFor = async (fn, timeoutMs, label) => {
    const t0 = Date.now();
    for (;;) {
      const v = await safeEval(fn);
      if (v) return v;
      if (Date.now() - t0 > timeoutMs) throw new Error(`${label} が時間内に現れない`);
      await sleep(600);
    }
  };
  // 新タイトル導線: 「タップしてスタート」→メニューを開いてからボタンを押す
  const openTitleMenu = async () => {
    const t0 = Date.now();
    for (;;) {
      const st = await safeEval(() => {
        const tap = document.getElementById('title-tap-start');
        const scr = document.getElementById('title-screen');
        return {
          menuOpen: !!scr && scr.classList.contains('title-menu-open'),
          tapShown: !!tap && getComputedStyle(tap).display !== 'none',
        };
      });
      if (st && st.menuOpen) return;
      if (st && st.tapShown) await safeEval(() => document.getElementById('title-tap-start').click());
      if (Date.now() - t0 > 900000) throw new Error('タイトルメニューが開かない');
      await sleep(800);
    }
  };
  await openTitleMenu();
  await waitFor(() => !!document.getElementById('btn-title-new'), 300000, 'タイトルの新規ボタン');
  {
    const t0 = Date.now();
    let lastClick = 0;
    for (;;) {
      const st = await safeEval(() => ({
        confirm: window.confirmDialogOpen === true,
        appearance: !!document.getElementById('appearance-modal')?.classList.contains('show'),
        title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : false,
      }));
      if (st.appearance) break;
      if (Date.now() - t0 > 900000) throw new Error('見た目選択モーダル が時間内に現れない');
      if (st.confirm) {
        await safeEval(() => document.getElementById('btn-generic-confirm-yes')?.click());
        lastClick = Date.now();
      } else if (Date.now() - lastClick > 60000) {
        await openTitleMenu();
        await safeEval(() => document.getElementById('btn-title-new')?.click());
        lastClick = Date.now();
      }
      await sleep(800);
    }
  }
  await safeEval(() => document.getElementById('btn-appearance-start')?.click());
  await waitIslandControllable();
  await safeEval(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.sailingIntroSeen = true;
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    saveGame(false);
  });
  await sleep(600);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 300000 });
  await openTitleMenu();
  await waitFor(() => !!document.getElementById('btn-title-continue'), 600000, 'タイトルのつづきボタン');
  {
    const t0 = Date.now();
    let lastClick = 0;
    for (;;) {
      const title = await safeEval(() => (typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : true));
      if (!title) break;
      if (Date.now() - t0 > 900000) throw new Error('つづきからでタイトルが閉じない');
      if (Date.now() - lastClick > 60000) {
        await openTitleMenu();
        await safeEval(() => document.getElementById('btn-title-continue')?.click());
        lastClick = Date.now();
      }
      await sleep(800);
    }
  }
  await waitIslandControllable();
  await closeLoginBonusIfOpen();
  record('boot', true, '新規開始→ステージ1クリア済み状態で島に到着');

  /* ===== 2. 出航 ===== */
  await safeEval(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await waitFor(() => {
    const b = document.getElementById('btn-sail-depart');
    return !!b && b.getClientRects().length > 0;
  }, 300000, '出航ボタン');
  await safeEval(() => document.getElementById('btn-sail-depart').click());
  await waitSail(s => s.active, 300000, '航行開始');
  await dismissDialogues();
  record('depart', true, '出航した');

  /* ===== 3. キーボード操船: 加速と旋回の収まり =====
     入力は画面基準 (カメラ相対): 北向き (方位π) で右 (d) を押すと画面右 = 東へ曲がる */
  await safeEval(() => {
    const boat = islandPort.userData.boat;
    boat.position.set(-45, boat.position.y, -25);
    sailHeading = Math.PI; sailCamYaw = sailHeading; sailTurnVel = 0; sailSpeed = 0;
  });
  await sleep(600);
  await page.keyboard.down('d'); // 画面右へ旋回 → 東 (方位π/2) へ
  // 離した後の惰性 (turnVel×τ≒0.18) を見込んで離す (低fpsでも窓を飛び越えない)
  {
    const t0 = Date.now();
    for (;;) {
      const s = await sailState();
      const predicted = angDiff(s.heading + s.turnVel * 0.18, Math.PI / 2);
      console.log(`  [trace-east] heading=${s.heading.toFixed(3)} turnVel=${s.turnVel.toFixed(3)} camYaw=${s.camYaw.toFixed(3)} speed=${s.speed.toFixed(2)} predicted=${predicted.toFixed(3)}`);
      if (predicted >= -0.02) break; // angDiff は (目標-現在) なので 0 へ下から近づく
      if (Date.now() - t0 > 300000) throw new Error(`東へ旋回 が時間内に満たされない: ${JSON.stringify(s)}`);
      await sleep(100);
    }
  }
  await page.keyboard.up('d');
  // カメラが方位に追いついてから前進する (画面基準の前進はカメラ方位へ向かうため)
  await waitSail(s => Math.abs(s.turnVel) < 0.05 && Math.abs(angDiff(s.camYaw, s.heading)) < 0.06, 300000, 'カメラ追従の収まり');
  await page.keyboard.down('w'); // 前進で加速 (画面基準の前進は方位を保つ)
  {
    const t0 = Date.now();
    for (;;) {
      const s = await sailState();
      console.log(`  [trace-w] heading=${s.heading.toFixed(3)} turnVel=${s.turnVel.toFixed(3)} camYaw=${s.camYaw.toFixed(3)} speed=${s.speed.toFixed(2)}`);
      if (s.speed > 8 && Math.abs(angDiff(s.heading, Math.PI / 2)) < 0.2) break;
      if (Date.now() - t0 > 300000) throw new Error(`東向きに加速 が時間内に満たされない: ${JSON.stringify(s)}`);
      await sleep(500);
    }
  }
  const east = await sailState();
  record('kb-accel', east.speed > 8, `東向きの速度=${east.speed.toFixed(2)} (最高速付近まで出る)`);
  // 画面左へ切り替えて北へ戻し、行き過ぎずに収まるかを見る
  await page.keyboard.up('w');
  await page.keyboard.down('a'); // 画面左へ旋回 → 北 (方位π) へ
  // 画面基準では押し続けると回り続けるため、北へ向いたら離して収まりを見る
  let maxOvershoot = 0, settled = false, released = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 300000) {
    const s = await sailState();
    const d = angDiff(s.heading, Math.PI);
    // 惰性で止まる予測点 (heading + turnVel×τ) が北に達したら離す (d は 目標-現在)
    if (!released && d - s.turnVel * 0.18 <= 0) { await page.keyboard.up('a'); released = true; }
    if (released && d < 0) maxOvershoot = Math.max(maxOvershoot, -d); // 離した後に π を越えた分
    if (released && Math.abs(s.turnVel) < 0.05) { settled = Math.abs(d) < 0.15; break; }
    await sleep(100);
  }
  if (!released) await page.keyboard.up('a');
  record('kb-turn-settle', settled && maxOvershoot < 0.15,
    `北向きへ収束=${settled} 行き過ぎ=${(maxOvershoot * 180 / Math.PI).toFixed(1)}度`);
  await page.screenshot({ path: path.join(OUT, 'sailing-keyboard.png'), timeout: 120000 });

  /* ===== 4. スティック操船: アナログの倒し量で速度が変わる ===== */
  const joyPublished = await safeEval(() => typeof window.getJoystickVector === 'function');
  record('joy-published', joyPublished, `getJoystickVector の公開=${joyPublished}`);
  const stickDrag = async (dxPx, dyPx) => {
    await safeEval(([dx, dy]) => {
      const base = document.getElementById('joystick-base');
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      const mk = (type, x, y) => new TouchEvent(type, {
        bubbles: true, cancelable: true,
        changedTouches: [new Touch({ identifier: 7, target: base, clientX: x, clientY: y })],
      });
      base.dispatchEvent(mk('touchstart', cx, cy));
      base.dispatchEvent(mk('touchmove', cx + dx, cy + dy));
    }, [dxPx, dyPx]);
  };
  const stickRelease = async () => {
    await safeEval(() => {
      const base = document.getElementById('joystick-base');
      const rect = base.getBoundingClientRect();
      base.dispatchEvent(new TouchEvent('touchend', {
        bubbles: true, cancelable: true,
        changedTouches: [new Touch({ identifier: 7, target: base, clientX: rect.left, clientY: rect.top })],
      }));
    });
  };
  await stickDrag(0, -20); // 前進へ半倒し (20/42 ≒ 0.48)
  const joyVec = await safeEval(() => window.getJoystickVector());
  record('joy-vector', joyVec.active && Math.abs(joyVec.y + 20 / 42) < 0.03,
    `ベクトル=(${joyVec.x.toFixed(3)}, ${joyVec.y.toFixed(3)}) active=${joyVec.active}`);
  const half = await waitSail(s => s.speed > 2.0 && s.speed < 5.2 && Math.abs(angDiff(s.heading, Math.PI)) < 0.3, 180000, '半倒しで中速');
  record('joy-half-speed', half.speed > 2.0 && half.speed < 5.2, `半倒しの速度=${half.speed.toFixed(2)} (中速で安定)`);
  await stickDrag(0, -42); // 前進へ全倒し
  const full = await waitSail(s => s.speed > 8, 180000, '全倒しで高速');
  record('joy-full-speed', full.speed > 8, `全倒しの速度=${full.speed.toFixed(2)}`);
  await stickRelease();
  const joyAfter = await safeEval(() => window.getJoystickVector());
  const stopped = await waitSail(s => s.speed < 0.6, 300000, '離して減速');
  record('joy-release', !joyAfter.active && stopped.speed < 0.6,
    `離した後の active=${joyAfter.active} 速度=${stopped.speed.toFixed(2)}`);
  await page.screenshot({ path: path.join(OUT, 'sailing-stick.png'), timeout: 120000 });

  /* ===== 5. スマホ横持ち (844x390) でHUDとスティックが収まる ===== */
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(2000);
  const landscape = await safeEval(() => {
    const vis = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
    const inView = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
    };
    return {
      hud: vis(document.getElementById('sailing-hud')),
      dest: vis(document.getElementById('sailing-dest-label')),
      stick: vis(document.getElementById('joystick-base')),
      stickInView: inView(document.getElementById('joystick-base')),
      retBtn: vis(document.getElementById('btn-sail-return')),
    };
  });
  record('landscape-phone', landscape.hud && landscape.dest && landscape.stick && landscape.stickInView && landscape.retBtn,
    `HUD=${landscape.hud} 行き先=${landscape.dest} スティック表示=${landscape.stick} 画面内=${landscape.stickInView} 帰港ボタン=${landscape.retBtn}`);
  await page.screenshot({ path: path.join(OUT, 'sailing-landscape-phone.png'), timeout: 120000 });
  await page.setViewportSize({ width: 1280, height: 800 });
  await sleep(1000);

  /* ===== 6. 上陸補助: 桟橋へ減速しながら寄って上陸できる ===== */
  const dock = await safeEval(() => {
    const port = SAIL_PORTS.find(p => p.stageNo === 1);
    const d = sailDockPoint(port);
    const boat = islandPort.userData.boat;
    boat.position.set(d.x + 18, boat.position.y, d.z); // 桟橋の東18に配置
    sailHeading = -Math.PI / 2; // 西向き (桟橋方向)
    sailCamYaw = sailHeading;
    sailSpeed = 0;
    return { x: d.x, z: d.z };
  });
  await page.keyboard.down('w'); // 前進 (西向き) で桟橋を目指す
  let promptSpeed = null, promptShown = false;
  const t1 = Date.now();
  while (Date.now() - t1 < 240000) {
    const s = await sailState();
    const shown = await safeEval(() => {
      const yes = document.getElementById('btn-generic-confirm-yes');
      const msg = document.querySelector('#generic-confirm-modal .confirm-message, #generic-confirm-message');
      return {
        yes: !!yes && yes.getClientRects().length > 0,
        text: msg ? msg.textContent : '',
      };
    });
    if (shown.yes && shown.text.includes('上陸')) { promptShown = true; promptSpeed = s.speed; break; }
    if (!s.active) break;
    await sleep(300);
  }
  record('dock-prompt', promptShown, `上陸確認の表示=${promptShown} その時点の速度=${promptSpeed === null ? '?' : promptSpeed.toFixed(2)}`);
  record('dock-slowed', promptSpeed !== null && promptSpeed < 7.5,
    `確認が出た時点の速度=${promptSpeed === null ? '?' : promptSpeed.toFixed(2)} (補助で減速している)`);
  await page.keyboard.up('w');
  await page.screenshot({ path: path.join(OUT, 'docking-prompt.png'), timeout: 120000 });
  if (promptShown) {
    await safeEval(() => document.getElementById('btn-generic-confirm-yes').click());
    const landed = await waitSail(s => !s.active, 120000, '上陸して航行終了').catch(() => null);
    record('landed', !!landed, `上陸後の航行=${landed ? landed.active : '不明'} (false=ステージへ入った)`);
  } else {
    record('landed', false, '上陸確認が出なかったため上陸できず');
  }
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
  try { await page.screenshot({ path: path.join(OUT, 'fatal.png'), timeout: 120000 }); } catch {}
}

const okCount = results.filter(r => r.ok).length;
console.log(`\n結果: ${okCount}/${results.length} OK`);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
await browser.close();
server.close();
process.exit(results.every(r => r.ok) ? 0 : 1);
