#!/usr/bin/env node
/* =========================================================
   UI重なり2件の実ブラウザ確認 (2026/12/07 実機報告)
   1. ステージクリア結果の表示中に帰還会話が始まらないこと
      (結果を閉じたら会話が始まること)
   2. 勝利リザルトの豆知識が多いとき、PC横画面・844x390・740x360 で
      上部が切れず、内部スクロールで全部読めて閉じるボタンが押せること
   使い方:
     npm run build
     node scripts/e2e-ui-overlap-clear-trivia.mjs
   出力: e2e-report/ui-overlap/
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'ui-overlap');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp' };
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
  results.push({ id, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}

const fullChrome = `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || (existsSync(fullChrome) ? fullChrome : undefined),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 0.5, serviceWorkers: 'block' });
const page = await context.newPage();
page.on('pageerror', e => console.log('  [pageerror]', String(e).slice(0, 220)));

async function closeLoginBonusIfOpen() {
  for (let i = 0; i < 12; i++) {
    const target = await page.evaluate(() => {
      const visible = (id) => {
        const m = document.getElementById(id);
        return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
      };
      if (visible('login-bonus-modal')) return 'btn-login-bonus-close';
      if (visible('daily-notice-modal')) return 'btn-daily-notice-ok';
      return null;
    }).catch(() => null);
    if (!target) break;
    await page.evaluate((id) => document.getElementById(id)?.click(), target);
    await sleep(600);
  }
}

async function bootToIsland() {
  console.log('  [boot] goto title');
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 300000 });
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  for (let i = 0; i < 720; i++) {
    const st = await page.evaluate(() => {
      const start = document.getElementById('btn-appearance-start');
      const rect = start?.getBoundingClientRect();
      return {
        confirm: window.confirmDialogOpen === true,
        startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none',
      };
    });
    if (st.startReady) break;
    if (st.confirm) await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click());
    await sleep(500);
  }
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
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
  await sleep(900);
  await closeLoginBonusIfOpen();
  await page.evaluate(() => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
  });
  console.log('  [boot] island ready');
}

function rectOf(id) {
  return page.evaluate((elId) => {
    const el = document.getElementById(elId);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
  }, id);
}

function hitTest(id) {
  return page.evaluate((elId) => {
    const el = document.getElementById(elId);
    if (!el) return { ok: false, hit: 'missing' };
    const r = el.getBoundingClientRect();
    const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    return { ok: !!hit && (hit === el || el.contains(hit)), hit: hit ? `${hit.tagName}#${hit.id}` : 'none', cx, cy };
  }, id);
}

async function victoryScenario(label, shotName) {
  await page.evaluate(() => {
    // 豆知識3件+ドロップ1件+パーティ5行で、実機スクリーンショットより長くする
    pendingCaptureKnowledge.length = 0;
    pendingCaptureKnowledge.push(
      'チョコドロップを つかまえた！ チョコは カカオの実から作られ、エネルギー源として運動の前にも向いています。\n栄養：糖質・脂質・ポリフェノール',
      'いちごスライムを つかまえた！ いちごはビタミンCが多く、風邪の予防や肌の健康を助けます。\n栄養：ビタミンC・葉酸・食物繊維',
      'おにぎりロードを つかまえた！ ごはんは糖質が中心で、脳と体を動かす燃料になります。\n栄養：糖質・ビタミンB1',
    );
    pendingCaptureKnowledgeNames.length = 0;
    pendingBattleDrops.length = 0;
    pendingBattleDrops.push('チョコドロップは「カカオのかけら」を持っていた！');
    window.lastBattleRewardExp = 120;
    window.lastBattleRewardCoins = 45;
    levelUpResultsQueue = [];
    const base = (typeof party !== 'undefined' && party[0]) ? party[0] : TRAINER;
    window.__savedPartyLength = party.length;
    for (let i = 0; i < 4; i++) party.push({ ...base, name: `${base.name}${i + 2}`, level: (base.level || 5) + i, exp: 10 + i });
    window.__victoryClosed = 0;
    showBattleVictoryResults(() => { window.__victoryClosed++; });
  });
  await sleep(900);
  const vp = page.viewportSize();
  const box = await rectOf('battle-victory-box');
  const btn = await rectOf('btn-battle-victory-close');
  const hit = await hitTest('btn-battle-victory-close');
  const scrollInfo = await page.evaluate(() => {
    const sc = document.getElementById('battle-victory-scroll');
    const title = document.querySelector('#battle-victory-box .modal-title');
    return {
      scrollH: sc.scrollHeight, clientH: sc.clientHeight, scrollTop: sc.scrollTop,
      titleTop: title.getBoundingClientRect().top,
      knowledgeTop: document.getElementById('battle-victory-knowledge').getBoundingClientRect().top,
      scrollTopEdge: sc.getBoundingClientRect().top,
    };
  });
  await page.screenshot({ path: path.join(OUT, shotName), timeout: 180000, animations: 'disabled' });
  record(`victory-${label}-box-in-view`, box && box.y >= -1 && box.bottom <= vp.height + 1 && box.x >= -1 && box.right <= vp.width + 1,
    `box y=${Math.round(box?.y)} bottom=${Math.round(box?.bottom)} viewport h=${vp.height}`);
  record(`victory-${label}-title-visible`, scrollInfo.titleTop >= 0 && Math.abs(scrollInfo.knowledgeTop - scrollInfo.scrollTopEdge) < 4,
    `titleTop=${Math.round(scrollInfo.titleTop)} knowledgeTop=${Math.round(scrollInfo.knowledgeTop)} scrollTopEdge=${Math.round(scrollInfo.scrollTopEdge)}`);
  record(`victory-${label}-button-hittable`, btn && btn.bottom <= vp.height + 1 && hit.ok,
    `btn bottom=${Math.round(btn?.bottom)} hit=${hit.hit}`);
  record(`victory-${label}-scrollable`, scrollInfo.scrollH > scrollInfo.clientH,
    `scrollH=${scrollInfo.scrollH} clientH=${scrollInfo.clientH}`);

  // 一番下までスクロールして最後の行が見えること
  const bottomInfo = await page.evaluate(() => {
    const sc = document.getElementById('battle-victory-scroll');
    sc.scrollTop = sc.scrollHeight;
    const rows = document.querySelectorAll('.battle-victory-row');
    const last = rows[rows.length - 1];
    const sr = sc.getBoundingClientRect();
    const lr = last.getBoundingClientRect();
    return { lastBottom: lr.bottom, scrollBottom: sr.bottom, lastTop: lr.top, scrollTopEdge: sr.top, rows: rows.length };
  });
  await sleep(300);
  await page.screenshot({ path: path.join(OUT, shotName.replace('.png', '-bottom.png')), timeout: 180000, animations: 'disabled' });
  record(`victory-${label}-last-row-reachable`, bottomInfo.lastBottom <= bottomInfo.scrollBottom + 2 && bottomInfo.lastTop >= bottomInfo.scrollTopEdge - 2,
    `rows=${bottomInfo.rows} lastBottom=${Math.round(bottomInfo.lastBottom)} scrollBottom=${Math.round(bottomInfo.scrollBottom)}`);

  await page.click('#btn-battle-victory-close', { force: true, timeout: 60000 });
  await sleep(500);
  const closed = await page.evaluate(() => ({
    display: document.getElementById('battle-victory-modal').style.display,
    closedCount: window.__victoryClosed,
  }));
  record(`victory-${label}-close-works`, closed.display === 'none' && closed.closedCount >= 1,
    `display=${closed.display} onDone=${closed.closedCount}`);
  await page.evaluate(() => { party.length = window.__savedPartyLength; });
}

async function clearScenario(label, shotPrefix) {
  await page.evaluate(() => {
    const s3 = STAGES.find(s => s.no === 3);
    if (s3) { s3.cleared = true; s3.unlocked = true; }
    delete storyFlags.seenShopReveal_itemShop;
    window.pendingStageClearCelebration = {
      stageNo: 3,
      stageName: 'わがしのしま',
      loot: [{ label: '羊羹将軍のしるし', icon: '🏅' }],
      hadChest: true,
    };
    // 実機の競合順序: 店紹介の確認(900msタイマー)が先に走り、CLEAR!!一幕(700ms)が続く
    checkShopRevealEvents();
    playStageClearCelebrationIfPending();
  });
  // 結果モーダルが出るまで待つ
  let resultOpen = false;
  for (let i = 0; i < 80; i++) {
    resultOpen = await page.evaluate(() => document.getElementById('stage-clear-modal').style.display === 'flex');
    if (resultOpen) break;
    await sleep(250);
  }
  record(`clear-${label}-result-open`, resultOpen, 'stage-clear-modal display=flex');
  await sleep(400);
  // 結果表示中に会話が始まらないことを継続監視する
  let dialogueDuringResult = false;
  for (let i = 0; i < 10; i++) {
    const s = await page.evaluate(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      dlgDisplay: document.getElementById('dialogue-box')?.style.display,
      result: document.getElementById('stage-clear-modal').style.display,
    }));
    if (s.result === 'flex' && (s.dlg || s.dlgDisplay === 'block')) dialogueDuringResult = true;
    await sleep(250);
  }
  record(`clear-${label}-no-dialogue-during-result`, !dialogueDuringResult, `dialogueDuringResult=${dialogueDuringResult}`);
  const vp = page.viewportSize();
  const box = await rectOf('stage-clear-box');
  const hit = await hitTest('btn-stage-clear-close');
  await page.screenshot({ path: path.join(OUT, `${shotPrefix}-result.png`), timeout: 180000, animations: 'disabled' });
  record(`clear-${label}-button-visible-hittable`, box && box.bottom <= vp.height + 1 && hit.ok,
    `box bottom=${Math.round(box?.bottom)} viewport h=${vp.height} hit=${hit.hit}`);

  await page.click('#btn-stage-clear-close', { force: true, timeout: 60000 });
  // 結果を閉じたら店紹介の会話が始まること (スクリーンショットの「売ることも」の行まで送る)
  let dialogueAfter = null;
  let foundSellLine = false;
  for (let i = 0; i < 40; i++) {
    dialogueAfter = await page.evaluate(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      text: document.getElementById('dialogue-text')?.textContent || '',
      result: document.getElementById('stage-clear-modal').style.display,
    }));
    if (dialogueAfter.dlg && dialogueAfter.text.includes('売ることも')) { foundSellLine = true; break; }
    if (dialogueAfter.dlg) {
      // 実タップと同じ経路: タイピング中は行を出し切り、もう一度で次の行へ進む
      await page.click('#dialogue-box', { force: true, timeout: 30000 }).catch(() => {});
    }
    await sleep(350);
  }
  await page.screenshot({ path: path.join(OUT, `${shotPrefix}-dialogue-after.png`), timeout: 180000, animations: 'disabled' });
  record(`clear-${label}-dialogue-after-close`, foundSellLine && dialogueAfter.result !== 'flex',
    `foundSellLine=${foundSellLine} text=${(dialogueAfter?.text || '').slice(0, 40)}`);
  // 会話を送って閉じる
  for (let i = 0; i < 30; i++) {
    const open = await page.evaluate(() => typeof dialogueOpen !== 'undefined' ? dialogueOpen : false);
    if (!open) break;
    await page.click('#dialogue-box', { force: true, timeout: 30000 }).catch(() => {});
    await sleep(250);
  }
  const after = await page.evaluate(() => ({
    dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    seen: !!storyFlags.seenShopReveal_itemShop,
  }));
  record(`clear-${label}-dialogue-completes`, !after.dlg && after.seen, `dlg=${after.dlg} seenShopReveal_itemShop=${after.seen}`);
}

try {
  await bootToIsland();

  await victoryScenario('pc', 'victory-pc.png');
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(600);
  await victoryScenario('844x390', 'victory-844x390.png');
  await page.setViewportSize({ width: 740, height: 360 });
  await sleep(600);
  await victoryScenario('740x360', 'victory-740x360.png');

  await page.setViewportSize({ width: 1280, height: 720 });
  await sleep(600);
  await clearScenario('pc', 'clear-pc');
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(600);
  await clearScenario('844x390', 'clear-844x390');
} catch (e) {
  record('fatal', false, String(e && e.stack ? e.stack : e).slice(0, 500));
  try { await page.screenshot({ path: path.join(OUT, 'fatal.png'), timeout: 60000, animations: 'disabled' }); } catch {}
}

const failed = results.filter(r => !r.ok);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, failed: failed.length }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed. report: e2e-report/ui-overlap/report.json`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
