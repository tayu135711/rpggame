// 通常画面のUI統一点検 (2026/12/11 P1)
//   対象: 店・料理・図鑑・パーティ/そうび・島エディタ・設定・ステージ選択
//   PC 1280×900 / スマホ横持ち 740×360 で開き、
//   とじるの固定・横はみ出し・文字のはみ出し・小さいボタン・重なりを実測する
// 使い方: npm run build のあと node scripts/e2e-ui-audit-normal.mjs <出力先>
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'ui-audit-normal');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8975;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let browser = null;
const report = {};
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
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1', '--js-flags=--max-old-space-size=512', '--disable-extensions', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 160)));
  let browserDead = false;
  const ev = (fn, arg) => Promise.race([
    page.evaluate(fn, arg).catch((e) => {
      if (String(e).includes('has been closed') || String(e).includes('crashed')) browserDead = true;
      console.log('[eval-error] ' + String(e).slice(0, 160)); return null;
    }),
    sleep(300000).then(() => null),
  ]);

  const saveDump = JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  await page.addInitScript((dump) => {
    for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
    }
  }, saveDump);

  await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  {
    let tries = 0;
    for (;;) {
      const ready = await ev(() => typeof openCookingModal === 'function' && typeof openDexModal === 'function' && typeof openItemShop === 'function' && typeof openStageSelectScreen === 'function');
      if (ready) break;
      if (browserDead) throw new Error('ブラウザが終了した');
      if (++tries > 200) throw new Error('ゲームが読み込めない');
      if (tries % 10 === 0) console.log('[load] waiting tries=' + tries);
      await sleep(1500);
    }
    console.log('[load] ready');
  }
  // タイトル画面を消してから測る(島への遷移は重く、画面計測には不要)
  await ev(() => {
    const t = document.getElementById('title-screen');
    if (t) t.style.display = 'none';
    document.body.classList.remove('title-screen-active');
    const b = document.getElementById('boot-loading-screen');
    if (b) b.style.display = 'none';
  });
  // 3D描画ループを止めてCPUを空ける(レイアウト計測には不要)。撮影時だけ一瞬戻す
  await ev(() => { window.__origRaf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = () => 0; });
  await sleep(1500);

  const cdp = await ctx.newCDPSession(page);
  const shot = async (name, rootSel) => {
    try {
      await ev(() => { if (window.__origRaf) window.requestAnimationFrame = window.__origRaf; document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) {} }); document.querySelectorAll('canvas').forEach((c) => { c.dataset.prevDisplay = c.style.display; c.style.display = 'none'; }); document.body.style.background = '#e8d9b0'; });
      await sleep(4000);
      const { data } = await Promise.race([
        cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: false }),
        sleep(120000).then(() => { throw new Error('capture timeout'); }),
      ]);
      fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'));
      await ev(() => { document.querySelectorAll('canvas').forEach((c) => { c.style.display = c.dataset.prevDisplay || ''; }); });
    } catch (e) { console.log('  [shot-skip] ' + name + ': ' + String(e).slice(0, 120)); }
    await ev(() => { window.requestAnimationFrame = () => 0; });
  };

  // 画面の実測: とじる固定・横はみ出し・文字はみ出し・小さいボタン・重なり
  const audit = (rootSel) => ev((sel) => {
    document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) {} });
    const rootEl = document.querySelector(sel);
    if (!rootEl) return { error: 'root not found: ' + sel };
    const vw = window.innerWidth, vh = window.innerHeight;
    const csCache = new Map();
    const csOf = (el) => { let cs = csCache.get(el); if (!cs) { cs = getComputedStyle(el); csCache.set(el, cs); } return cs; };
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const cs = csOf(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05;
    };
    const inHScroll = (el) => {
      for (let p = el.parentElement; p && p !== rootEl.parentElement; p = p.parentElement) {
        const ox = csOf(p).overflowX;
        if (ox === 'auto' || ox === 'scroll') return true;
      }
      return false;
    };
    const label = (el) => {
      const t = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
      return (el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className || '').split(' ')[0]) + (t ? '「' + t + '」' : '');
    };
    const out = { closeFixed: null, hOverflow: [], textClip: [], smallButtons: [], covered: [], docHOverflow: document.documentElement.scrollWidth > vw + 1 };
    // とじるボタン: テキストまたは aria-label に「とじる/閉じる/×」を含むボタン
    const btns = Array.from(rootEl.querySelectorAll('button, [role="button"], a'));
    const closeBtn = btns.find((b) => visible(b) && (/とじる|閉じる|もどる|でる|おわる/.test(b.textContent || '') || /とじる|閉じる|close/i.test(b.getAttribute('aria-label') || '') || (b.textContent || '').trim() === '×'));
    if (closeBtn) {
      const before = closeBtn.getBoundingClientRect();
      // 本文を一番下までスクロールしても「とじる」が画面内に残るか
      const scrollers = Array.from(rootEl.querySelectorAll('*')).filter((el) => el.scrollHeight > el.clientHeight + 4 && /(auto|scroll)/.test(csOf(el).overflowY));
      scrollers.forEach((el) => { el.scrollTop = el.scrollHeight; });
      const after = closeBtn.getBoundingClientRect();
      const cx = after.left + after.width / 2, cy = after.top + after.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      const hitOk = hit && (hit === closeBtn || closeBtn.contains(hit));
      out.closeFixed = {
        label: label(closeBtn),
        inViewBefore: before.top >= -1 && before.bottom <= vh + 1 && before.left >= -1 && before.right <= vw + 1,
        inViewAfterScroll: after.top >= -1 && after.bottom <= vh + 1 && after.left >= -1 && after.right <= vw + 1,
        hitOk: !!hitOk,
        scrollers: scrollers.length,
      };
      scrollers.forEach((el) => { el.scrollTop = 0; });
    }
    // 横はみ出し
    rootEl.querySelectorAll('*').forEach((el) => {
      if (!visible(el) || inHScroll(el)) return;
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1.5 || r.left < -1.5) out.hOverflow.push({ el: label(el), left: Math.round(r.left), right: Math.round(r.right) });
    });
    // 文字のはみ出し(横スクロールで読めるものは除く)
    rootEl.querySelectorAll('*').forEach((el) => {
      if (!visible(el) || inHScroll(el)) return;
      if (el.children.length > 0 && el.tagName !== 'BUTTON') return;
      const cs = csOf(el);
      if (cs.textOverflow === 'ellipsis') return;
      if (el.scrollWidth > el.clientWidth + 3 && el.clientWidth > 0) {
        out.textClip.push({ el: label(el), sw: el.scrollWidth, cw: el.clientWidth });
      }
    });
    // 小さいボタンと重なり(中心が他の要素に覆われている)
    btns.forEach((b) => {
      if (!visible(b)) return;
      const r = b.getBoundingClientRect();
      if (r.height < 34 || r.width < 34) out.smallButtons.push({ el: label(b), w: Math.round(r.width), h: Math.round(r.height) });
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (cx < 0 || cy < 0 || cx > vw || cy > vh) return;
      // スクロール枠で切り取られた部分(中心が枠の外)は重なりとして数えない
      for (let p = b.parentElement; p && p !== rootEl.parentElement; p = p.parentElement) {
        const cs = csOf(p);
        if (/(auto|scroll|hidden)/.test(cs.overflowY) || /(auto|scroll|hidden)/.test(cs.overflowX)) {
          const pr = p.getBoundingClientRect();
          if (cx < pr.left || cx > pr.right || cy < pr.top || cy > pr.bottom) return;
        }
      }
      const hit = document.elementFromPoint(cx, cy);
      if (hit && hit !== b && !b.contains(hit) && !hit.contains(b)) out.covered.push({ el: label(b), by: label(hit) });
    });
    out.hOverflow = out.hOverflow.slice(0, 12);
    out.textClip = out.textClip.slice(0, 12);
    out.smallButtons = out.smallButtons.slice(0, 12);
    out.covered = out.covered.slice(0, 12);
    return out;
  }, rootSel);

  const hideAll = () => ev(() => {
    document.querySelectorAll('.modal-overlay').forEach((m) => { m.style.display = 'none'; m.classList.remove('show'); });
    ['shop-screen', 'diamond-shop-screen', 'fusion-shop-screen', 'stage-select-screen', 'ex-stage-select-screen', 'cooking-modal', 'party-modal', 'dex-modal', 'inventory-modal'].forEach((id) => {
      const el = document.getElementById(id); if (el) el.style.display = 'none';
    });
    if (typeof setDecorationMode === 'function') { try { setDecorationMode(false); } catch (e) {} }
    if (typeof closeIslandOverlay === 'function') { try { closeIslandOverlay(); } catch (e) {} }
  });

  const screens = [
    { key: 'shop', root: '#shop-screen', open: () => { if (typeof openItemShop === 'function') openItemShop(); } },
    { key: 'cooking', root: '#cooking-modal', open: () => { if (typeof openCookingModal === 'function') openCookingModal(); } },
    { key: 'dex', root: '#dex-modal', open: () => { if (typeof openDexModal === 'function') openDexModal(); } },
    { key: 'party', root: '#party-modal', open: () => { document.getElementById('btn-open-party')?.click(); } },
    { key: 'party-equip', root: '#party-modal', open: () => { document.getElementById('btn-open-party')?.click(); document.getElementById('party-tab-equip')?.click(); } },
    { key: 'settings', root: '#audio-settings-modal', open: () => { const m = document.getElementById('audio-settings-modal'); if (m) m.style.display = ''; if (typeof gfxOpenSettings === 'function') gfxOpenSettings(); } },
    { key: 'stage-select', root: '#stage-select-screen', open: () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); } },
    { key: 'island-editor', root: '#decoration-editor-toolbar', open: () => { if (typeof openIslandOverlay === 'function') openIslandOverlay(); if (typeof setDecorationMode === 'function') setDecorationMode(true); } },
  ];

  const only = (process.env.AUDIT_ONLY || '').split(',').filter(Boolean);
  const vps = [{ name: 'pc', width: 1280, height: 720 }, { name: 'phone', width: 740, height: 360 }].filter((v) => !process.env.AUDIT_VP || v.name === process.env.AUDIT_VP);
  for (const vp of vps) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(1000);
    report[vp.name] = {};
    for (const s of screens.filter((x) => !only.length || only.includes(x.key))) {
      console.log(`== ${vp.name} ${s.key} ==`);
      await ev(s.open);
      await sleep(s.key === 'island-editor' ? 4000 : 3500);
      // 開いた直後の案内会話は計測の邪魔になるので閉じ切る
      for (let i = 0; i < 20; i++) {
        const dlg = await ev(() => typeof dialogueOpen !== 'undefined' ? dialogueOpen : false);
        if (!dlg) break;
        await ev(() => {
          const c = document.querySelector('.dialogue-choice-btn');
          if (c && c.getClientRects().length) { c.click(); return; }
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
        });
        await sleep(250);
      }
      await shot(`${vp.name}-${s.key}`, s.root);
      const res = await audit(s.root);
      report[vp.name][s.key] = res;
      console.log(JSON.stringify(res));
      if (s.key === 'island-editor') {
        await ev(() => { document.getElementById('btn-decoration-editor-pick')?.click(); });
        await sleep(1000);
        await shot(`${vp.name}-island-editor-picker`, '#decoration-picker-panel');
        const res2 = await audit('#decoration-picker-panel');
        report[vp.name]['island-editor-picker'] = res2;
        console.log(JSON.stringify(res2));
      }
      fs.writeFileSync(path.join(OUT, 'audit.json'), JSON.stringify(report, null, 1));
      await hideAll();
      await sleep(400);
    }
  }
  fs.writeFileSync(path.join(OUT, 'audit.json'), JSON.stringify(report, null, 1));
  console.log('AUDIT DONE');
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
