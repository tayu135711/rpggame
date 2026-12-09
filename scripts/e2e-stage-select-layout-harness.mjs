// ステージ選択画面のレイアウトだけを軽く確認するハーネス (2026/12/09)
//   ゲーム本体の起動 (3D・音声) を止め、ビルド済みHTML/CSSのステージ選択画面に
//   実データ相当の文字を入れて、PC幅とスマホ横持ちで測る。
//   ジオラマ画像そのものは scripts/e2e-stage-select-preview.mjs (実ゲーム) 側で確認する。
// 使い方: npm run build のあと node scripts/e2e-stage-select-layout-harness.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'stage-select-preview-harness');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8997;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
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
    for (;;) { if (await probe()) break; if (Date.now() - t0 > 60000) throw new Error('配信サーバーが起動しない'); await sleep(500); }
    const html = await new Promise((resolve) => { http.get(BASE, (res) => { let d = ''; res.on('data', (c) => d += c); res.on('end', () => resolve(d)); }).on('error', () => resolve('')); });
    if (!html.includes('stage-preview-depart-info')) throw new Error('配信内容が自分のビルドではない (ポート競合の可能性)');
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--renderer-process-limit=1', '--js-flags=--max-old-space-size=192', '--disable-extensions', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 160)));
  // ゲーム本体のJSは止める (レイアウト確認に不要で、環境負荷も避ける)
  await page.route('**/*.js', (route) => route.abort());
  await page.route('**/*.bin', (route) => route.abort());
  await page.route('**/*.mp3', (route) => route.abort());
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(1200);

  await page.evaluate(() => {
    document.querySelectorAll('body > *').forEach((el) => { el.style.display = 'none'; });
    const screen = document.getElementById('stage-select-screen');
    screen.style.display = 'block';
    // 一覧 (実物相当)
    const grid = document.getElementById('stage-select-grid');
    const stages = [[1, 'ケーキのしま', true], [2, 'わがしのしま', false], [3, 'フルーツパーラーのしま', false], [4, 'カニ軍団のしま', false], [5, '海の精霊の修行の場', false], [6, '魚介のしま', false]];
    grid.innerHTML = stages.map(([no, name, sel]) => `<div class="stage-list-item ${sel ? 'selected current' : 'current'}"><div class="stage-item-check current-check">${no}</div><div class="stage-item-text">${no}. ${name}</div></div>`).join('');
    // プレビュー背景 (ジオラマの代わりにグラデーション。配置確認用)
    const prev = document.getElementById('stage-detail-scene-preview');
    prev.style.background = 'linear-gradient(160deg, #ffd9a0, #ff9d76 55%, #b5654a)';
    prev.innerHTML = '<span>島の探索風景</span>';
    const art = document.getElementById('stage-preview-art'); if (art) art.style.display = 'none';
    document.getElementById('stage-detail-name').textContent = '1. ケーキのしま';
    document.getElementById('stage-detail-stamina-cost').textContent = '1';
    document.getElementById('stage-detail-lv-badge').textContent = '推奨 Lv.1';
    document.getElementById('stage-preview-map-label').textContent = 'ケーキの小道';
    document.getElementById('stage-preview-enemy-list').innerHTML = [['チョコドロップ', '代表敵'], ['いちごタルト姫', '代表敵'], ['ドーナツリング', '道中にも出現'], ['抹茶ロール', '道中にも出現']].map(([n, r], i) => `<span class="stage-preview-enemy-chip ${i < 2 ? 'featured' : ''}"><strong>${n}</strong><small>${r}</small></span>`).join('');
    document.getElementById('stage-detail-desc').textContent = 'あまい かおりがする、さいしょのステージ。ふわふわの クリームと いちごの かおりに つつまれた 小道を すすんで、たからばこを さがしてみよう。まずは 道を おぼえながら、のんびり たんけんの 練習だよ';
    document.getElementById('stage-detail-monsterlv').textContent = '登場モンスター: Lv.1〜3';
    document.getElementById('stage-detail-discovery').innerHTML = '<div class="stage-discovery-label">この島で出会うかも</div><div class="stage-discovery-mood">ふわふわ甘い香り</div><div class="stage-discovery-foods"><span>ケーキ</span><span>クリーム</span><span>いちご</span></div><div class="stage-discovery-hint">甘い食材が、どんな力になるか試してみよう！</div>';
    document.getElementById('stage-detail-discovery').className = 'stage-discovery has-preview';
    document.getElementById('stage-detail-caution').textContent = '探索の特徴：まずは道を覚えながら、宝箱を探してみよう';
    const readiness = document.getElementById('stage-detail-readiness');
    readiness.className = 'stage-detail-readiness ready';
    readiness.innerHTML = '<strong>出発前チェック (平均Lv.1)</strong><span>✓ 準備完了！</span><span class="readiness-nutrition empty">栄養：出発前に食べると総攻撃が変わるよ</span>';
    readiness.style.display = 'flex';
    const party = document.getElementById('stage-detail-party');
    party.innerHTML = ['#ffd34d', '#ff8fab', '#8fd0ff', '#b5e48c', '#e0aaff'].map((c) => `<div class="stage-detail-party-slot" style="background:${c}"></div>`).join('') + '<div class="stage-detail-party-slot empty"></div>';
    party.style.display = 'flex';
    const wrap = document.getElementById('stage-detail-party-wrap');
    if (wrap) wrap.style.display = 'flex';
  });
  await sleep(600);

  const shot = async (name) => {
    try { await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 60000, animations: 'disabled' }); }
    catch (e) { console.log('  [shot-skip] ' + name + ': ' + String(e).slice(0, 120)); }
  };
  const measureAll = () => page.evaluate(() => {
    const rect = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) }; };
    const desc = document.getElementById('stage-detail-desc');
    const cs = getComputedStyle(desc);
    const lines = Math.round((desc.getBoundingClientRect().height - 16) / parseFloat(cs.lineHeight));
    const body = rect('#stage-preview-body'); const footer = rect('#stage-preview-footer');
    const readiness = document.getElementById('stage-detail-readiness');
    return {
      hero: rect('#stage-preview-hero'), desc: rect('#stage-detail-desc'), lines,
      body, footer, gap: body && footer ? footer.y - body.bottom : null,
      depart: rect('#btn-depart'), vh: window.innerHeight,
      readinessH: readiness ? Math.round(readiness.getBoundingClientRect().height) : 0,
      partySlots: document.querySelectorAll('#stage-detail-party .stage-detail-party-slot').length,
      partyLastRight: (() => { const slots = document.querySelectorAll('#stage-detail-party .stage-detail-party-slot'); if (!slots.length) return null; const r = slots[slots.length - 1].getBoundingClientRect(); return Math.round(r.right); })(),
      partyFirstW: (() => { const slot = document.querySelector('#stage-detail-party .stage-detail-party-slot'); return slot ? Math.round(slot.getBoundingClientRect().width) : 0; })(),
      actionsLeft: (() => { const el = document.getElementById('stage-preview-actions'); return el ? Math.round(el.getBoundingClientRect().left) : null; })(),
      descVisibleAboveFooter: (() => { const d = document.getElementById('stage-detail-desc'); const f = document.getElementById('stage-preview-footer'); if (!d || !f) return null; const dr = d.getBoundingClientRect(); const fr = f.getBoundingClientRect(); return Math.round(Math.max(0, Math.min(dr.bottom, fr.top) - dr.top)); })(),
      previewLabelBottom: (() => { const el = document.querySelector('#stage-detail-scene-preview span'); return el ? Math.round(el.getBoundingClientRect().bottom) : null; })(),
      titlePlateTop: (() => { const el = document.getElementById('stage-preview-title-plate'); return el ? Math.round(el.getBoundingClientRect().top) : null; })(),
      chipLastRight: (() => { const chips = document.querySelectorAll('.stage-preview-enemy-chip'); if (!chips.length) return null; return Math.round(chips[chips.length - 1].getBoundingClientRect().right); })(),
      enemiesRight: (() => { const el = document.getElementById('stage-preview-enemies'); return el ? Math.round(el.getBoundingClientRect().right) : null; })(),
      enemies: rect('#stage-preview-enemies'),
      overlapFooterHero: (() => { const h = rect('#stage-preview-hero'); return h && footer ? h.bottom > footer.y : null; })(),
    };
  });

  async function runViewport(vp) {
    console.log(`\n== ${vp.name} (${vp.width}×${vp.height}) ==`);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(700);
    const m = await measureAll();
    console.log('  [measure] ' + JSON.stringify(m));
    await shot(vp.name);
    const isPc = vp.width >= 1024;
    check(`${vp.name} プレビューが高い`, m.hero && m.hero.h >= (isPc ? 225 : 58), JSON.stringify(m.hero));
    if (isPc) check(`${vp.name} プレビューが旧215pxより高い`, m.hero && m.hero.h > 215, JSON.stringify(m.hero));
    check(`${vp.name} 説明が2〜4行`, m.lines >= 2 && m.lines <= 4, 'lines=' + m.lines);
    check(`${vp.name} 出発ボタンが画面内`, m.depart && m.depart.bottom <= m.vh - 4 && m.depart.h >= 40, JSON.stringify(m.depart));
    check(`${vp.name} 出発前チェックが見える`, m.readinessH > 0, 'h=' + m.readinessH);
    check(`${vp.name} パーティ枠が出る`, m.partySlots >= 5, 'slots=' + m.partySlots);
    check(`${vp.name} パーティ枠が出発ボタンに重ならない`, m.partyLastRight !== null && m.actionsLeft !== null && m.partyLastRight <= m.actionsLeft - 4 && m.partyFirstW >= 18, `lastRight=${m.partyLastRight} actionsLeft=${m.actionsLeft} slotW=${m.partyFirstW}`);
    if (!isPc) check(`${vp.name} 説明が初期表示で2行見える`, m.descVisibleAboveFooter >= 32, 'visible=' + m.descVisibleAboveFooter);
    check(`${vp.name} 風景ラベルとステージ名が重ならない`, m.previewLabelBottom !== null && m.titlePlateTop !== null && m.previewLabelBottom <= m.titlePlateTop + 1, `labelBottom=${m.previewLabelBottom} titleTop=${m.titlePlateTop}`);
    check(`${vp.name} 出現チップが枠内に収まる`, m.chipLastRight !== null && m.enemiesRight !== null && m.chipLastRight <= m.enemiesRight - 2, `chipRight=${m.chipLastRight} enemiesRight=${m.enemiesRight}`);
    check(`${vp.name} 本文とフッターの空白が小さい`, m.gap !== null && m.gap <= 30, 'gap=' + m.gap);
    check(`${vp.name} プレビューとフッターが重ならない`, m.overlapFooterHero === false, '');
  }

  await runViewport({ name: 'pc1280', width: 1280, height: 720 });
  await page.evaluate(() => { const d = document.getElementById('stage-select-extra-details'); if (d) d.setAttribute('open', ''); });
  await sleep(500);
  await shot('pc1280-details-open');
  {
    const m = await measureAll();
    console.log('  [measure details-open] ' + JSON.stringify(m));
    check('詳細を開いても出発ボタンが画面内', m.depart && m.depart.bottom <= m.vh + 2, JSON.stringify(m.depart));
    check('詳細を開いてもプレビューが残る', m.hero && m.hero.h >= 150, JSON.stringify(m.hero));
  }
  await page.evaluate(() => { const d = document.getElementById('stage-select-extra-details'); if (d) d.removeAttribute('open'); });
  await runViewport({ name: 'pc1920', width: 1920, height: 1080 });
  await runViewport({ name: 'phone844', width: 844, height: 390 });
  await runViewport({ name: 'phone740', width: 740, height: 360 });

  // 試練・船ボタンも出る後半の状態 (下部バーが最も混むケース)
  await page.evaluate(() => {
    const ex = document.getElementById('btn-open-ex-stage-select');
    if (ex) ex.style.display = 'block';
    const sail = document.getElementById('btn-sail-depart');
    if (sail) { sail.style.display = ''; sail.textContent = '⛵ 船で出航する（フルーツパーラーのしまの港から）'; }
    const pane = document.getElementById('stage-detail-pane');
    if (pane) pane.scrollTop = 0;
  });
  await sleep(500);
  for (const vp of [{ name: 'pc1280-buttons', width: 1280, height: 720 }, { name: 'phone740-buttons', width: 740, height: 360 }]) {
    console.log(`\n== ${vp.name} (${vp.width}×${vp.height}) ==`);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(700);
    const m = await measureAll();
    console.log('  [measure] ' + JSON.stringify(m));
    await shot(vp.name);
    check(`${vp.name} 出発ボタンが画面内`, m.depart && m.depart.bottom <= m.vh - 4 && m.depart.h >= 40, JSON.stringify(m.depart));
    check(`${vp.name} プレビューが残る`, m.hero && m.hero.h >= (vp.width >= 1024 ? 170 : 40), JSON.stringify(m.hero));
    check(`${vp.name} パーティ枠が読める大きさ`, m.partyFirstW >= 18, 'slotW=' + m.partyFirstW);
    check(`${vp.name} 説明が初期表示で2行見える`, m.descVisibleAboveFooter >= 32, 'visible=' + m.descVisibleAboveFooter);
  }

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  console.log('スクリーンショット: ' + OUT);
  process.exitCode = failed > 0 ? 1 : 0;
} catch (e) {
  console.error('[fatal] ' + String(e && e.stack || e).slice(0, 600));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
