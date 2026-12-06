#!/usr/bin/env node
/* =========================================================
   船移動 Phase 2: 海上釣りだけを切り出した通し確認 (2026/12/06 追加)

   フル版 (e2e-sailing-p2-check.mjs) は低速環境で起動フローが
   不安定なことがあるため、釣りの「アタリ→あわせ→釣果」だけを
   短い手順で確かめる。リングのあわせはページ内監視タイマーで
   針がゾーンに入った瞬間にクリックさせる (実時間で回るため)。
   使い方: npm run build && node scripts/e2e-sailing-p2-fish.mjs
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'sailing-p2-fish');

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
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));

async function waitIslandControllable(timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await page.evaluate(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) {
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}

async function closeLoginBonusIfOpen() {
  const visible = await page.evaluate(() => {
    const m = document.getElementById('login-bonus-modal');
    return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
  });
  if (visible) {
    await page.evaluate(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await sleep(500);
  }
  return visible;
}

try {
  /* ===== 起動 → ステージ1クリア相当の仕込み → 出航 ===== */
  await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#title-tap-start', { state: 'visible', timeout: 300000 }).catch(() => {});
  await page.evaluate(() => { const t = document.getElementById('title-tap-start'); if (t) t.click(); }).catch(() => {});
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 120000 });
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  const bootT0 = Date.now();
  let lastClick = Date.now();
  for (;;) {
    if (Date.now() - bootT0 > 240000) throw new Error('外見選択が出ない');
    const st = await page.evaluate(() => ({
      confirm: window.confirmDialogOpen === true,
      appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
      titleShown: (() => { const t = document.getElementById('title-screen'); return !!t && getComputedStyle(t).display !== 'none'; })(),
    }));
    if (st.appearance) break;
    if (st.confirm) {
      await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
      await sleep(700);
      continue;
    }
    // タイトルに戻ったままなら、もう一度だけ「はじめから」を押してみる
    if (st.titleShown && Date.now() - lastClick > 45000) {
      lastClick = Date.now();
      await page.evaluate(() => document.getElementById('btn-title-new').click());
    }
    await sleep(700);
  }
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  await waitIslandControllable();
  record('boot', true, '新規開始→島に到着');

  await page.evaluate(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no <= 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    saveGame(false);
  });
  await sleep(600);
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#title-tap-start', { state: 'visible', timeout: 300000 }).catch(() => {});
  await page.evaluate(() => { const t = document.getElementById('title-tap-start'); if (t) t.click(); }).catch(() => {});
  await page.waitForSelector('#btn-title-continue', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-title-continue').click());
  await waitIslandControllable();
  await closeLoginBonusIfOpen();
  const rod = await page.evaluate(() => {
    fishingRodTier = 2;
    if (typeof window.addFishingBait === 'function' && window.baitCount < 40) window.addFishingBait(40 - window.baitCount);
    return fishingRodTier;
  }).catch(() => 0);
  record('seed', rod === 2, `つりざお2段階目を仕込み=${rod}`);

  // 港 → ステージ選択 → 出航
  const selT0 = Date.now();
  let away = false;
  let departed = false;
  for (;;) {
    if (Date.now() - selT0 > 240000) throw new Error('ステージ選択が開かない');
    const s = await page.evaluate(() => {
      const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        choice: shown(document.querySelector('.quiz-option-btn')),
        confirmYes: shown(document.getElementById('btn-generic-confirm-yes')),
        selectOpen: shown(document.getElementById('stage-select-screen')),
      };
    });
    if (s.selectOpen) break;
    if (await closeLoginBonusIfOpen()) continue;
    if (s.choice) { await page.evaluate(() => document.querySelector('.quiz-option-btn')?.click()); await sleep(300); continue; }
    if (s.dlg) {
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await page.keyboard.down('z');
      await sleep(60);
      await page.keyboard.up('z');
      await sleep(120);
      continue;
    }
    if (s.confirmYes) { await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click()); await sleep(600); continue; }
    await page.evaluate((a) => {
      islandPlayer.position.set(PORT_POS.x + (a ? 2.6 : 0), 0, PORT_POS.z + (a ? 2.6 : 0));
    }, away);
    away = !away;
    await sleep(1200);
  }
  await page.evaluate(() => document.getElementById('btn-sail-depart').click());
  await sleep(1200);
  departed = await page.evaluate(() => window.isSailingActive ? window.isSailingActive() : false);
  record('depart', departed, '航行開始');

  /* ===== 魚影スポットで釣る ===== */
  // リングの針は実時間で進むが、針の DOM は描画フレームでしか更新されない。
  // この環境 (swiftshader+並行負荷) では描画が 2FPS 程度まで落ち、針が古くなる。
  // 釣りの間だけ描画サイズを落としてフレームレートを稼ぎ、針の遅れを小さくする。
  await page.evaluate(() => {
    if (typeof islandRenderer !== 'undefined' && islandRenderer) {
      islandRenderer.setPixelRatio(1);
      islandRenderer.setSize(160, 100);
    }
  });
  const fishBefore = await page.evaluate(() => ({ fish: window.fishCount, bait: window.baitCount }));
  await page.evaluate(() => {
    const boat = islandPort.userData.boat;
    boat.position.set(-40, boat.position.y, -95);
  });
  await sleep(400);

  async function waitFishPrompt(timeoutMs = 30000) {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > timeoutMs) return false;
      const s = await page.evaluate(() => {
        const msg = document.getElementById('generic-confirm-message');
        const yes = document.getElementById('btn-generic-confirm-yes');
        return { shown: !!yes && yes.getClientRects().length > 0, text: msg ? msg.textContent : '' };
      });
      if (s.shown && s.text.includes('魚影')) return true;
      if (s.shown) {
        await page.evaluate(() => document.getElementById('btn-generic-confirm-no').click());
        await sleep(600);
        continue;
      }
      await sleep(500);
    }
  }

  let promptSeen = false;
  let waitingSeen = false;
  let caught = false;
  for (let attempt = 0; attempt < 8 && !caught; attempt++) {
    const prompted = await waitFishPrompt();
    if (prompted) promptSeen = true;
    if (!prompted) break;
    await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
    await sleep(600);
    const startPanel = await page.evaluate(() => {
      const p = document.getElementById('fishing-start-confirm-panel');
      return !!p && getComputedStyle(p).display !== 'none';
    });
    if (startPanel) {
      await page.evaluate(() => document.getElementById('btn-fishing-start-yes').click());
      await sleep(500);
    }
    if ((await page.evaluate(() => window.getSailSeaFishState())) === 'waiting') waitingSeen = true;
    // あわせの仕掛けは「アタリ前」から置く。この環境では描画が ~1FPS まで落ち、
    // 針の DOM は1フレームで約290度進んでしまうため、針を見て押す方法は使えない。
    // リングの開始時刻は「針要素が初めて見えたフレームのタイムスタンプ」と一致する
    // (timing-ring.ts の startTime は初回 tick の now) ので、rAF でそれを掴み、
    // ゾーン中央に針が来る実時刻を計算して setTimeout でクリックする。
    // 回転速度はゾーン幅から推定する (通常 85度→1600ms / レア魚は幅が狭く速い)。
    await page.evaluate(() => {
      const w = { startTime: null, timer: null };
      window.__e2eRingWatch2 = w;
      const ang = (x, y) => { const a = Math.atan2(y - 54, x - 54) * 180 / Math.PI + 90; return (a % 360 + 360) % 360; };
      const loop = (ts) => {
        if (w.startTime === null) {
          const ptr = document.querySelector('.timing-ring-pointer');
          const zone = document.querySelector('.timing-ring-zone');
          if (ptr && zone) {
            const nums = (zone.getAttribute('d') || '').match(/-?\d+\.?\d*/g).map(Number);
            if (nums.length >= 9) {
              w.startTime = ts;
              const za = ang(nums[0], nums[1]);
              const ze = ang(nums[7], nums[8]);
              let sweep = ze - za; if (sweep <= 0) sweep += 360;
              const duration = sweep > 75 ? 1600 : (sweep >= 60 ? 1354 : 1169);
              const center = za + sweep / 2;
              const pressAt = ts + (center / 360) * duration;
              w.timer = setTimeout(() => {
                const box = document.getElementById('fishing-ring-box');
                if (box) box.click();
              }, Math.max(0, pressAt - performance.now()));
            }
          }
          requestAnimationFrame(loop);
          return;
        }
        if (ts - w.startTime < 5000) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      setTimeout(() => { if (w.timer) clearTimeout(w.timer); }, 30000);
    });
    const biteT0 = Date.now();
    for (;;) {
      if (Date.now() - biteT0 > 45000) break;
      const st = await page.evaluate(() => window.getSailSeaFishState());
      const f = await page.evaluate(() => window.fishCount);
      if (f > fishBefore.fish) { caught = true; break; }
      if (st === 'idle' && Date.now() - biteT0 > 8000) break;
      await sleep(250);
    }
  }
  record('fish-prompt', promptSeen, '魚影スポットで釣りの誘いが出る');
  record('fish-waiting', waitingSeen, '海上釣りが待機状態に入る');
  const fishAfter = await page.evaluate(() => ({ fish: window.fishCount, bait: window.baitCount }));
  record('fish-catch', caught && fishAfter.bait < fishBefore.bait,
    `魚 ${fishBefore.fish}→${fishAfter.fish} / えさ ${fishBefore.bait}→${fishAfter.bait} (消費された)`);
  await page.screenshot({ path: path.join(OUT, 'sea-fishing.png') });
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
  try { await page.screenshot({ path: path.join(OUT, 'fatal.png') }); } catch {}
}

const okCount = results.filter(r => r.ok).length;
console.log(`\n結果: ${okCount}/${results.length} OK`);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
await browser.close();
server.close();
process.exit(results.every(r => r.ok) ? 0 : 1);
