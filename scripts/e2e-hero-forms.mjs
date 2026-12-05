#!/usr/bin/env node
/* =========================================================
   主人公の体型バリエーション Phase 2/3 の実ブラウザ通し確認 (2026/12/06 追加)

   目的: ゴーレム型・おばけ型について、実際のブラウザで
     解放 (元ネタを仲間にしている) → 島のみためで変更 → 色を選ぶ →
     装備の見た目ポリシー → 保存 → リロードで復元
   までを通しで確認する。ユニットテスト (test_hero_forms.js) では
   届かない、選択画面の配線と保存・復元の実挙動を見るためのもの。
   使い方:
     npm run build                        (先に dist/ を作る)
     node scripts/e2e-hero-forms.mjs
   出力: e2e-report/hero-forms/ に report.json とスクリーンショット。
   注意: npm test には含めない (ブラウザが必要なため、e2e-ui-sweep.mjs と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'hero-forms');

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
function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail: detail || '' });
  console.log(`  [${cond ? 'PASS' : 'FAIL'}] ${name}${cond ? '' : (detail ? ' — ' + detail : '')}`);
}

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  serviceWorkers: 'block', reducedMotion: 'reduce',
});
await ctx.addInitScript(() => {
  try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 })); } catch (e) { /* noop */ }
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));

/* 導入 (カットシーン+会話) を送り切って島に着くまで待つ */
async function waitForIsland(timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島への到着がタイムアウト');
    const s = await page.evaluate(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : (window.dialogueOpen || false),
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      title: !!document.querySelector('#btn-title-new'),
    }));
    if (s.dlg) {
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && Date.now() - t0 > 4000) break;
    await sleep(400);
  }
  await sleep(1000);
  // ログインボーナス等が開いていたら閉じる
  await page.evaluate(() => {
    const m = document.getElementById('login-bonus-modal');
    if (m && m.offsetParent !== null) {
      const b = document.getElementById('btn-login-bonus-close') || m.querySelector('.btn');
      if (b) b.click();
    }
  }).catch(() => {});
  await sleep(400);
}

async function heroState() {
  return page.evaluate(() => {
    const slots = [];
    let bandTorus = false;
    if (typeof islandPlayer !== 'undefined' && islandPlayer) {
      islandPlayer.traverse(o => {
        if (o.userData && o.userData.equipmentSlot) {
          slots.push(o.userData.equipmentSlot);
          if (o.userData.equipmentSlot === 'boots') o.traverse(c => { if (c.isMesh && c.geometry && c.geometry.type === 'TorusGeometry') bandTorus = true; });
        }
      });
    }
    return {
      form: typeof TRAINER !== 'undefined' ? TRAINER.form : null,
      formColor: typeof TRAINER !== 'undefined' ? TRAINER.formColor : null,
      islandForm: (typeof islandPlayer !== 'undefined' && islandPlayer && islandPlayer.userData) ? (islandPlayer.userData.heroForm || 'human') : null,
      slots, bandTorus,
    };
  });
}

try {
  /* ---- 新規ゲームで島まで進める ---- */
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 30000 });
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  await waitForIsland();
  check('新規ゲームで島に到着 (人間型)', (await heroState()).islandForm === 'human');

  /* ---- 元ネタをボックスに入れて解放状態にする ---- */
  const seed = await page.evaluate(() => {
    const failed = [];
    const make = (name) => {
      const t = ENEMY_TYPES.find(x => x.name === name);
      if (!t) { failed.push(name + ' not found'); return null; }
      if (typeof deserializeMonster === 'function') {
        const m = deserializeMonster({ typeName: name, hp: 60, maxHp: 60, atk: 12, level: 10, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
        if (m) return m;
      }
      return { name: t.name, isTrainer: false, element: t.element || 'light', typeRef: t, level: 10, exp: 0, hp: 60, maxHp: 60, atk: 12, rarity: 3, equips: { '頭': null, '服': null, '足': null }, mp: 30, maxMp: 30, skillProfile: t.skillProfile || null };
    };
    ['干し柿ゴーレム', '大福おばけ'].forEach(n => { const m = make(n); if (m) box.push(m); });
    return {
      failed,
      golemUnlocked: typeof isHeroFormUnlocked === 'function' ? isHeroFormUnlocked('golem') : null,
      ghostUnlocked: typeof isHeroFormUnlocked === 'function' ? isHeroFormUnlocked('ghost') : null,
    };
  });
  check('元ネタを仲間にするとゴーレム型・おばけ型が解放される', seed.golemUnlocked === true && seed.ghostUnlocked === true, JSON.stringify(seed));

  const FORMS = [
    { id: 'golem', color: 2, colorCount: 6, label: 'ゴーレム型' },
    { id: 'ghost', color: 1, colorCount: 4, label: 'おばけ型' },
  ];
  for (const f of FORMS) {
    console.log(`\n--- ${f.label} ---`);
    /* 島メニューと同じ入口 (openAppearanceChooser) から変更する */
    await page.evaluate(() => { if (typeof window.openAppearanceChooser === 'function') window.openAppearanceChooser(() => {}, { fromIsland: true }); });
    await page.waitForSelector('#appearance-modal.show', { state: 'visible', timeout: 15000 });
    await sleep(600);
    const formBtns = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#appearance-form-options [data-form]')).map(b => ({ form: b.dataset.form, disabled: b.disabled })));
    check(`${f.label}: 形態ボタンが解放済みで並ぶ`, formBtns.some(b => b.form === f.id && !b.disabled), JSON.stringify(formBtns));
    await page.evaluate((id) => {
      const b = document.querySelector(`#appearance-form-options [data-form="${id}"]`);
      if (b) b.click();
    }, f.id);
    await sleep(1200);
    const colorCount = await page.evaluate(() => document.querySelectorAll('#appearance-options [data-color]').length);
    check(`${f.label}: 色の選択肢が ${f.colorCount} 色並ぶ`, colorCount === f.colorCount, `actual=${colorCount}`);
    await page.screenshot({ path: path.join(OUT, `chooser-${f.id}.png`) });
    await page.evaluate((i) => {
      const b = document.querySelector(`#appearance-options [data-color="${i}"]`);
      if (b) b.click();
    }, f.color);
    await sleep(800);
    await page.evaluate(() => document.getElementById('btn-appearance-start').click());
    await sleep(1200);
    let st = await heroState();
    check(`${f.label}: 変更が TRAINER と島のモデルに反映される`, st.form === f.id && st.formColor === f.color && st.islandForm === f.id, JSON.stringify(st));

    /* 装備の見た目ポリシーを実モデルで確認 */
    await page.evaluate(() => {
      TRAINER.equips = { '頭': { rarity: 3, name: 'てつのぼうし' }, '服': { rarity: 3, name: 'てつのよろい' }, '足': { rarity: 3, name: 'てつのブーツ' } };
      if (typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();
    });
    await sleep(1500);
    st = await heroState();
    if (f.id === 'golem') {
      check('ゴーレム型の装備: 帽子○ / マント○ / 足は金属バンド',
        st.slots.includes('hat') && st.slots.includes('scarf') && st.slots.includes('boots') && st.bandTorus, JSON.stringify(st));
    } else {
      check('おばけ型の装備: 帽子○ / 服・足のメッシュなし',
        st.slots.includes('hat') && !st.slots.includes('scarf') && !st.slots.includes('boots'), JSON.stringify(st));
    }
    await page.screenshot({ path: path.join(OUT, `island-${f.id}.png`) });
    await page.evaluate(() => {
      TRAINER.equips = { '頭': null, '服': null, '足': null };
      if (typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();
      if (typeof window.saveGame === 'function') window.saveGame(false);
    });
    await sleep(800);

    /* 保存内容の確認 */
    const saved = await page.evaluate(() => {
      try {
        const raw = localStorage.getItem('capture_rpg_save_v1');
        const data = raw ? JSON.parse(raw) : null;
        return data && data.trainer ? { form: data.trainer.form, formColor: data.trainer.formColor } : null;
      } catch (e) { return null; }
    });
    check(`${f.label}: セーブデータに form/formColor が保存される`, !!saved && saved.form === f.id && saved.formColor === f.color, JSON.stringify(saved));

    /* リロード → つづきから で復元 */
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#btn-title-continue', { state: 'visible', timeout: 60000 });
    await page.evaluate(() => document.getElementById('btn-title-continue').click());
    await waitForIsland();
    st = await heroState();
    check(`${f.label}: リロード後に形態と色が復元される`, st.form === f.id && st.formColor === f.color && st.islandForm === f.id, JSON.stringify(st));
    await page.screenshot({ path: path.join(OUT, `restored-${f.id}.png`) });
  }
} catch (e) {
  check('通し確認が完走する', false, String(e && e.message || e).slice(0, 300));
  try { await page.screenshot({ path: path.join(OUT, 'error.png') }); } catch { /* noop */ }
}

const failed = results.filter(r => !r.ok);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
console.log(`\nhero forms browser check: ${results.length - failed.length} passed, ${failed.length} failed`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
