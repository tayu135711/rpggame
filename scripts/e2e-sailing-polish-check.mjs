#!/usr/bin/env node
/* =========================================================
   船移動の仕上げ確認 (2026/12/06 追加)
   - ステージ選択: 未発見ステージは名前・敵・風景を伏せた「？？？」表示、
     発見済みは従来表示に戻ること
   - 航行中: 主人公が映らず、カメラが低め・水平寄りで船が主役になること
   - 帰港すると主人公の表示が戻ること
   実ブラウザ (playwright-core + swiftshader) で通し確認し、
   スクリーンショットを e2e-report/sailing-polish/ に残す。
   使い方: npm run build && node scripts/e2e-sailing-polish-check.mjs
   npm test には含めない (他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'sailing-polish');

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

async function openStageSelectViaPort(timeoutMs = 180000) {
  const t0 = Date.now();
  let away = false;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) {
      // 高負荷で歩行が間に合わない場合の予備経路: 直接開いて少し待つ
      await page.evaluate(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
      for (let i = 0; i < 30; i++) {
        const opened = await page.evaluate(() => {
          const el = document.getElementById('stage-select-screen');
          return !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
        });
        if (opened) return;
        await sleep(1000);
      }
      throw new Error('ステージ選択が開かない');
    }
    const s = await page.evaluate(() => {
      const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        choice: shown(document.querySelector('.quiz-option-btn')),
        confirmYes: shown(document.getElementById('btn-generic-confirm-yes')),
        selectOpen: shown(document.getElementById('stage-select-screen')),
      };
    });
    if (s.selectOpen) return;
    if (await closeLoginBonusIfOpen()) continue;
    if (s.choice) {
      await page.evaluate(() => document.querySelector('.quiz-option-btn')?.click());
      await sleep(300);
      continue;
    }
    if (s.dlg) {
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(150);
      continue;
    }
    if (s.confirmYes) {
      await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
      await sleep(600);
      continue;
    }
    await page.evaluate((a) => {
      islandPlayer.position.set(PORT_POS.x + (a ? 2.6 : 0), 0, PORT_POS.z + (a ? 2.6 : 0));
    }, away);
    away = !away;
    await sleep(1200);
  }
}

async function selectStageByNo(no) {
  await page.evaluate((n) => {
    const items = [...document.querySelectorAll('#stage-select-screen .stage-list-item')];
    const item = items.find(el => {
      const t = el.querySelector('.stage-item-text');
      return t && t.textContent.trim().startsWith(n + '.');
    });
    if (!item) throw new Error('ステージの行が見つからない: ' + n);
    item.click();
  }, no);
  await sleep(600);
}

try {
  /* ===== 1. 新規開始 → ステージ1クリア済みを仕込んでリロード ===== */
  await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#title-tap-start', { state: 'visible', timeout: 300000 }).catch(() => {});
  await page.evaluate(() => { const t = document.getElementById('title-tap-start'); if (t) t.click(); }).catch(() => {});
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  // 高負荷環境では確認ダイアログの出現が遅れることがあるため、長めに待つ
  for (let i = 0; i < 60; i++) {
    const st = await page.evaluate(() => ({
      confirm: window.confirmDialogOpen === true,
      appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
    }));
    if (st.appearance) break;
    if (st.confirm) {
      await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
      break;
    }
    await sleep(500);
  }
  await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 120000 });
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  await waitIslandControllable();
  await page.evaluate(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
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
  record('boot', true, '新規開始→ステージ1クリア済み状態で島に到着');

  /* ===== 2. ステージ選択: 未発見ステージ2は「？？？」表示 ===== */
  await openStageSelectViaPort();
  await selectStageByNo(2);
  const masked = await page.evaluate(() => {
    const items = [...document.querySelectorAll('#stage-select-screen .stage-list-item')];
    const item2 = items.find(el => (el.querySelector('.stage-item-text')?.textContent || '').trim().startsWith('2.'));
    const preview = document.getElementById('stage-detail-scene-preview');
    return {
      listText: item2 ? item2.querySelector('.stage-item-text').textContent.trim() : '',
      listClass: item2 ? item2.className : '',
      title: document.getElementById('stage-detail-name')?.textContent.trim() || '',
      mapLabel: document.getElementById('stage-preview-map-label')?.textContent.trim() || '',
      enemyText: document.getElementById('stage-preview-enemy-list')?.textContent.trim() || '',
      desc: document.getElementById('stage-detail-desc')?.textContent.trim() || '',
      previewHasImage: !!preview && preview.classList.contains('has-image'),
      lvBadgeShown: (() => { const b = document.getElementById('stage-detail-lv-badge'); return !!b && b.style.display !== 'none'; })(),
    };
  });
  record('masked-list', masked.listText === '2. ？？？' && masked.listClass.includes('undiscovered'),
    `一覧の文言=「${masked.listText}」 class=「${masked.listClass}」`);
  record('masked-detail', masked.title === '2. ？？？' && masked.mapLabel === '？？？' && !masked.previewHasImage && !masked.lvBadgeShown,
    `タイトル=「${masked.title}」 マップ名=「${masked.mapLabel}」 風景画像=${masked.previewHasImage} 推奨Lv表示=${masked.lvBadgeShown}`);
  record('masked-enemies', masked.enemyText.includes('船で見つけると') && !masked.enemyText.includes('大福おばけ') && !masked.enemyText.includes('たい焼き忍者'),
    `敵リスト=「${masked.enemyText}」`);
  record('masked-desc', masked.desc.startsWith('⛵'),
    `説明文=「${masked.desc}」`);
  await page.screenshot({ path: path.join(OUT, 'stage-select-undiscovered.png'), timeout: 120000 });

  /* ===== 3. 発見済みステージ1は従来表示 ===== */
  await selectStageByNo(1);
  const known = await page.evaluate(() => ({
    title: document.getElementById('stage-detail-name')?.textContent.trim() || '',
    enemyText: document.getElementById('stage-preview-enemy-list')?.textContent.trim() || '',
  }));
  record('known-detail', known.title === '1. ケーキのしま' && known.enemyText.includes('チョコドロップ'),
    `タイトル=「${known.title}」 敵リストにチョコドロップ=${known.enemyText.includes('チョコドロップ')}`);
  await page.screenshot({ path: path.join(OUT, 'stage-select-discovered.png'), timeout: 120000 });

  /* ===== 4. 出航: 主人公が映らず、船が主役の低いカメラ ===== */
  await page.evaluate(() => document.getElementById('btn-sail-depart').click());
  await sleep(1500);
  const sailingOn = await page.evaluate(() => ({
    active: window.isSailingActive ? window.isSailingActive() : false,
    heroVisible: typeof islandPlayer !== 'undefined' && islandPlayer ? islandPlayer.visible : null,
  }));
  record('depart', sailingOn.active && sailingOn.heroVisible === false,
    `航行開始=${sailingOn.active} 主人公の表示=${sailingOn.heroVisible} (false=隠れている)`);
  // ヘッドレスは低FPSで実時間あたりの航行距離が短いため、沖へ寄せてから
  // キー操船する (カメラの画角と「船が主役」の収まりを見るための配置)
  await page.evaluate(() => {
    const boat = islandPort.userData.boat;
    boat.position.set(-30, boat.position.y, -10);
  });
  await sleep(600);
  await page.keyboard.down('w');
  await page.keyboard.down('d'); // ケーキのしま方面 (heading ≒ -0.75π)
  await sleep(8000);
  await page.screenshot({ path: path.join(OUT, 'sailing-landscape.png'), timeout: 120000 });
  await page.setViewportSize({ width: 390, height: 844 });
  await sleep(2500);
  await page.screenshot({ path: path.join(OUT, 'sailing-portrait.png'), timeout: 120000 });
  await page.keyboard.up('w');
  await page.keyboard.up('d');
  const heroStillHidden = await page.evaluate(() => islandPlayer.visible);
  record('hero-hidden-while-sailing', heroStillHidden === false, `航行中の主人公表示=${heroStillHidden}`);

  /* ===== 5. 帰港: 主人公の表示が戻る ===== */
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => { const b = document.getElementById('btn-sail-return'); if (b) b.click(); });
  await sleep(800);
  const confirmShown = await page.evaluate(() => {
    const yes = document.getElementById('btn-generic-confirm-yes');
    return !!yes && yes.getClientRects().length > 0;
  });
  if (confirmShown) {
    await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
  }
  await sleep(2500);
  const afterReturn = await page.evaluate(() => ({
    active: window.isSailingActive ? window.isSailingActive() : false,
    heroVisible: typeof islandPlayer !== 'undefined' && islandPlayer ? islandPlayer.visible : null,
  }));
  record('return', !afterReturn.active && afterReturn.heroVisible === true,
    `帰港後の航行=${afterReturn.active} 主人公の表示=${afterReturn.heroVisible} (true=戻った)`);
  await page.screenshot({ path: path.join(OUT, 'after-return.png'), timeout: 120000 });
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
