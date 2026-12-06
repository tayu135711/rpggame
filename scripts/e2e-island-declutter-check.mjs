#!/usr/bin/env node
/* =========================================================
   島の初期配置の整理(間引き)の確認 (2026/12/06 追加)

   目的: 島の初期配置(施設/装飾)の物数を数え、整理前後で
         比較できる形で残すこと。あわせて、整理後も施設・NPC・
         港が残り、歩行と噴水の当たり判定が従来どおりである
         ことを確認する。
   使い方:
     npm run build
     E2E_PHASE=before node scripts/e2e-island-declutter-check.mjs
     (整理後に E2E_PHASE=after で再実行)
   出力: e2e-report/island-declutter/<phase>/ に
         スクリーンショットと report.json。
   注意: npm test には含めない(ブラウザが必要なため)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const PHASE = process.env.E2E_PHASE || 'after';
const OUT = path.join(ROOT, 'e2e-report', 'island-declutter', PHASE);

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
const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const rows = [];
const record = (id, ok, detail) => { rows.push({ id, ok, detail }); console.log(`${ok ? '[OK]' : '[NG]'} ${id}: ${detail}`); };

async function ev(page, fn, arg) {
  let lastErr;
  for (let i = 0; i < 8; i++) {
    try {
      // evaluate 自体がメインスレッドの飽和で無期限に止まることがあるため、45秒で打ち切る
      return await Promise.race([
        page.evaluate(fn, arg),
        sleep(45000).then(() => { throw new Error('evaluate timeout'); }),
      ]);
    }
    catch (e) { lastErr = e; await sleep(600); }
  }
  throw lastErr;
}

async function waitVisible(page, selector, timeoutMs = 180000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const ok = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return !!el && el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden';
    }, selector).catch(() => false);
    if (ok) return true;
    await sleep(500);
  }
  throw new Error(`表示待ちタイムアウト: ${selector}`);
}

async function waitIslandControllable(page) {
  const t0 = Date.now();
  let lastLog = 0;
  for (;;) {
    if (Date.now() - t0 > 1200000) throw new Error('導入が20分たっても終わらない');
    const s = await ev(page, () => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : (window.dialogueOpen || false),
      confirm: window.confirmDialogOpen === true,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    })).catch(() => ({ cut: true, dlg: false, confirm: false, island: false, overlay: false }));
    if (Date.now() - lastLog > 30000) {
      lastLog = Date.now();
      console.log(`  [導入待ち ${Math.round((Date.now() - t0) / 1000)}s] cut=${s.cut} dlg=${s.dlg} confirm=${s.confirm} island=${s.island} overlay=${s.overlay}`);
    }
    if (s.confirm) {
      await ev(page, () => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
      await sleep(300);
      continue;
    }
    if (s.dlg) {
      // 1回の往復で複数行進める(混雑環境では往復自体が遅いため)
      await ev(page, () => { if (typeof window.advanceDialogue === 'function') { for (let i = 0; i < 6; i++) window.advanceDialogue(); } }).catch(() => {});
      await sleep(150);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(1200);
}

/* 島到着直後のお知らせ(ログインボーナス→今日のお知らせカード)をすべて閉じる。
   カードが開いている間は移動入力が効かないため、歩行確認の前に必ず閉じ切る。 */
async function closeAnnouncements(page) {
  const t0 = Date.now();
  while (Date.now() - t0 < 180000) {
    const st = await ev(page, () => {
      const shown = (id) => { const m = document.getElementById(id); return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none'); };
      return {
        login: shown('login-bonus-modal'),
        notice: shown('daily-notice-modal') || !!document.querySelector('#daily-notice-modal.show, .daily-notice-card'),
        anyModal: !!document.querySelector('.modal-overlay.show'),
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      };
    }).catch(() => ({ login: false, notice: false, anyModal: false, dlg: false }));
    if (!st.login && !st.notice && !st.anyModal && !st.dlg) return;
    if (st.login) await ev(page, () => { const b = document.querySelector('#btn-login-bonus-close, #login-bonus-modal .btn'); if (b) b.click(); }).catch(() => {});
    if (st.notice) await ev(page, () => { const b = document.querySelector('#btn-daily-notice-ok, #btn-daily-notice-close, #daily-notice-modal .btn'); if (b) b.click(); }).catch(() => {});
    if (st.dlg) await ev(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(700);
  }
}

/* 島の初期配置の物数を数える。施設と装飾・小物を分けて返す。 */
const CENSUS_JS = () => {
  const out = {};
  const len = (v) => (typeof v !== 'undefined' && Array.isArray(v)) ? v.length : null;
  out.lamps = len(islandLamps);
  out.benches = len(islandBenches);
  out.trees = len(islandTrees);
  out.boundaryRocks = len(islandBoundaryRocks);
  out.treePositions = (typeof islandTrees !== 'undefined') ? islandTrees.map(t => [Math.round(t.position.x * 10) / 10, Math.round(t.position.z * 10) / 10]) : null;
  out.sceneChildren = (typeof islandScene !== 'undefined') ? islandScene.children.length : null;
  out.buildings = {
    fusion: (typeof islandShop !== 'undefined') ? { exists: true, visible: !!islandShop.visible } : { exists: false },
    itemShop: (typeof islandHouse !== 'undefined') ? { exists: true, visible: !!islandHouse.visible } : { exists: false },
    diamondShop: (typeof islandDiamondShop !== 'undefined') ? { exists: true, visible: !!islandDiamondShop.visible } : { exists: false },
  };
  out.fountain = (typeof islandFountain !== 'undefined') ? { exists: true, x: islandFountain.position.x, z: islandFountain.position.z } : { exists: false };
  out.port = (typeof islandPort !== 'undefined') ? { exists: true, boat: !!(islandPort.userData && islandPort.userData.boat) } : { exists: false };
  out.npcs = {
    takeo: typeof takeoNPC !== 'undefined',
    mukimuki: typeof mukimukiNPC !== 'undefined',
    kinako: typeof kinakoNPC !== 'undefined',
  };
  out.islandRadius = (typeof getCurrentIslandRadius === 'function') ? getCurrentIslandRadius() : null;
  // 可動範囲の内側にある常設小道具(噴水・街灯・ベンチ・木)の数 = 歩行エリアの密度
  if (typeof getIslandMovableDecorationTargets === 'function' && out.islandRadius) {
    const targets = getIslandMovableDecorationTargets();
    out.movableTargetsTotal = targets.length;
    out.propsInsideWalkable = targets.filter(t => Math.hypot(t.x, t.z) < out.islandRadius - 0.3 && !t.id.startsWith('boundary-rock')).length;
  }
  // 描画コール数(1フレーム描画してから読む)
  try {
    if (typeof islandComposer !== 'undefined') islandComposer.render();
    else if (typeof islandRenderer !== 'undefined') islandRenderer.render(islandScene, islandCamera);
    out.drawCalls = islandRenderer.info.render.calls;
    out.triangles = islandRenderer.info.render.triangles;
  } catch (e) { out.drawCalls = null; }
  return out;
};

/* 混雑環境では撮影が30秒で終わらないことがあるため、長めのタイムアウト+再試行で撮る。
   撮れなくても計測・歩行確認は続ける(失敗は記録に残す)。 */
async function shot(page, vpName, fileName, id) {
  for (let i = 0; i < 3; i++) {
    try {
      await page.screenshot({ path: path.join(OUT, fileName), timeout: 120000 });
      record(id, true, `${fileName} を撮影`);
      return true;
    } catch (e) {
      if (i === 2) record(id, false, `撮影失敗: ${String(e && e.message || e).slice(0, 120)}`);
      await sleep(1500);
    }
  }
  return false;
}

const ALL_VIEWPORTS = [
  { name: 'pc', width: 1280, height: 720 },
  { name: 'phone', width: 844, height: 390 },
];
const VIEWPORTS = ALL_VIEWPORTS.filter(v => !process.env.E2E_ONLY || v.name === process.env.E2E_ONLY);
const census = {};

for (const vp of VIEWPORTS) {
  console.log(`== ${vp.name} (${vp.width}x${vp.height}) phase=${PHASE} 開始 ==`);
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await context.newPage();
  page.on('pageerror', (e) => record(`${vp.name}-pageerror`, false, String(e && e.message || e).slice(0, 160)));
  try {
    await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 120000 });
    // タイトル(キービジュアル=島の引き画)を撮る。スプラッシュはタップで飛ばす。
    await waitVisible(page, '#title-tap-start').catch(() => {});
    await sleep(2500);
    await shot(page, vp.name, `${vp.name}-01-title.png`, `${vp.name}-title-shot`);
    // 島シーンは読み込み時点で構築済みなので、タイトル時点でも物数を数えられる。
    // 島入場が混雑で遅れても計測だけは確保できるよう、先に数えて書き出す。
    const c0 = await ev(page, CENSUS_JS).catch(() => null);
    if (c0) {
      census[vp.name] = c0;
      await writeFile(path.join(OUT, `census-${vp.name}.json`), JSON.stringify(c0, null, 2));
      record(`${vp.name}-census-title`, true, `街灯${c0.lamps} ベンチ${c0.benches} 木${c0.trees} 境界岩${c0.boundaryRocks} 歩行内小道具${c0.propsInsideWalkable} 描画コール${c0.drawCalls}`);
    }
    // メニューを開いて「はじめから」。
    // 混雑環境ではクリックのアクショナビリティ判定が通らないことがあるため、
    // 全スクリプト読み込み完了を待ってからキー入力(Enter)でメニューを開く。
    {
      const t0 = Date.now();
      for (;;) {
        if (Date.now() - t0 > 300000) throw new Error('ゲームの読み込みが終わらない');
        const loaded = await ev(page, () => typeof window.isGameFullyLoaded === 'function' ? window.isGameFullyLoaded() : true).catch(() => false);
        if (loaded) break;
        await sleep(1000);
      }
    }
    {
      const t0 = Date.now();
      let opened = false;
      while (Date.now() - t0 < 180000 && !opened) {
        await page.keyboard.press('Enter').catch(() => {});
        await sleep(800);
        opened = await ev(page, () => document.getElementById('title-screen')?.classList.contains('title-menu-open') === true).catch(() => false);
        if (!opened) await ev(page, () => document.getElementById('title-tap-start')?.click()).catch(() => {});
      }
      if (!opened) throw new Error('タイトルメニューが開かない');
    }
    await ev(page, () => document.getElementById('btn-title-new').click());
    {
      // セーブ削除の確認が出る場合は「はい」で進める。見た目選択が出るまで待つ。
      const t0 = Date.now();
      let shown = false;
      while (Date.now() - t0 < 240000 && !shown) {
        const st = await ev(page, () => ({
          confirm: window.confirmDialogOpen === true,
          startVisible: (() => { const b = document.getElementById('btn-appearance-start'); return !!b && b.offsetParent !== null; })(),
        })).catch(() => ({ confirm: false, startVisible: false }));
        if (st.startVisible) { shown = true; break; }
        if (st.confirm) await ev(page, () => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
        await sleep(600);
      }
      if (!shown) throw new Error('見た目選択が開かない');
    }
    await ev(page, () => document.getElementById('btn-appearance-start').click());
    await waitIslandControllable(page);
    await closeAnnouncements(page);
    await sleep(800);
    await shot(page, vp.name, `${vp.name}-02-island-spawn.png`, `${vp.name}-island-shot`);

    const c = await ev(page, CENSUS_JS);
    census[vp.name] = c;
    record(`${vp.name}-census`, true, `街灯${c.lamps} ベンチ${c.benches} 木${c.trees} 境界岩${c.boundaryRocks} 歩行内小道具${c.propsInsideWalkable} 描画コール${c.drawCalls}`);
    record(`${vp.name}-facilities`, !!(c.fountain.exists && c.port.exists && c.port.boat && c.buildings.fusion.exists && c.buildings.itemShop.exists && c.buildings.diamondShop.exists),
      `噴水=${c.fountain.exists} 港=${c.port.exists}(船=${c.port.boat}) 建物3棟=${c.buildings.fusion.exists && c.buildings.itemShop.exists && c.buildings.diamondShop.exists}`);
    record(`${vp.name}-npcs`, !!(c.npcs.takeo && c.npcs.mukimuki && c.npcs.kinako), `タケオ=${c.npcs.takeo} ムキムキマン=${c.npcs.mukimuki} きなこ=${c.npcs.kinako}`);

    // 歩行テスト: 北(噴水方向)へ歩いて当たり判定で止まること、南へ戻れること。
    // 低速環境では移動がフレーム数に比例して遅くなるため、固定時間ではなく
    // 「目標の移動量に達するまで押し続ける」方式にする。
    const getPos = () => ev(page, () => ({ x: islandPlayer.position.x, z: islandPlayer.position.z }));
    const pos0 = await getPos();
    await page.keyboard.down('ArrowUp');
    let pos1 = pos0;
    {
      const t0 = Date.now();
      while (Date.now() - t0 < 150000) {
        await sleep(700);
        pos1 = await getPos();
        const d = Math.hypot(pos1.x - c.fountain.x, pos1.z - c.fountain.z);
        if (pos1.z < pos0.z - 0.8 && d < 2.3) break; // 噴水の手前まで来た
      }
    }
    await page.keyboard.up('ArrowUp');
    await sleep(300);
    pos1 = await getPos();
    const distFountain = Math.hypot(pos1.x - c.fountain.x, pos1.z - c.fountain.z);
    record(`${vp.name}-walk-north`, pos1.z < pos0.z - 0.8, `z ${pos0.z.toFixed(2)} -> ${pos1.z.toFixed(2)}`);
    record(`${vp.name}-fountain-collision`, distFountain >= 1.2 && distFountain < 2.6, `噴水中心からの距離 ${distFountain.toFixed(2)} (噴水の手前で止まり、半径1.55の内側に入っていない)`);
    await shot(page, vp.name, `${vp.name}-03-island-plaza.png`, `${vp.name}-plaza-shot`);
    await page.keyboard.down('ArrowDown');
    let pos2 = pos1;
    {
      const t0 = Date.now();
      while (Date.now() - t0 < 120000) {
        await sleep(700);
        pos2 = await getPos();
        if (pos2.z > pos1.z + 0.8) break;
      }
    }
    await page.keyboard.up('ArrowDown');
    await sleep(300);
    pos2 = await getPos();
    record(`${vp.name}-walk-south`, pos2.z > pos1.z + 0.8, `z ${pos1.z.toFixed(2)} -> ${pos2.z.toFixed(2)}`);
  } catch (e) {
    record(`${vp.name}-flow`, false, String(e && e.message || e).slice(0, 300));
    await page.screenshot({ path: path.join(OUT, `${vp.name}-99-error.png`), timeout: 60000 }).catch(() => {});
  } finally {
    await context.close().catch(() => {});
  }
}

await browser.close().catch(() => {});
server.close();

const failed = rows.filter(r => !r.ok);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ phase: PHASE, census, rows }, null, 2));
console.log(`\n== 結果: ${rows.length - failed.length}/${rows.length} 合格 (phase=${PHASE}) ==`);
if (failed.length) { console.log('失敗:', failed.map(f => f.id).join(', ')); process.exit(1); }
