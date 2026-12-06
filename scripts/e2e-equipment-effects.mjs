#!/usr/bin/env node
/* =========================================================
   装備拡充の実ブラウザ確認 (2026/12/06 追加)

   確認すること:
     - 装備画面に効果つき装備の効果文が出る
     - 戦闘開始時に すばやさバフ (はやてのくつした) がログに出る
     - とくぎパネルに差し替え技 (かぜきり) が出る
     - 攻撃時に ねばねばエプロン のデバフがログに出る
     - 戦闘開始時に まんぷくの帽子 で栄養素が1つ増える (ログ+バッファ)
     - ラウンド終了時に うるおいの首飾り の継続回復がログに出る
   使い方:
     npm run build
     node scripts/e2e-equipment-effects.mjs
   出力: e2e-report/equipment-effects/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'equipment-effects');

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
const pageErrors = [];
page.on('pageerror', (e) => { pageErrors.push(String(e).slice(0, 200)); console.log('  [pageerror]', String(e).slice(0, 200)); });
const ev = (fn, arg) => page.evaluate(fn, arg);
async function shot(name) {
  try { await page.screenshot({ path: path.join(OUT, name), timeout: 15000 }); }
  catch (e) { console.log('  [info] screenshot skipped:', name); }
}
async function drainDialogues(maxRounds = 40) {
  for (let i = 0; i < maxRounds; i++) {
    const open = await ev(() => typeof dialogueOpen !== 'undefined' ? !!dialogueOpen : false).catch(() => false);
    if (!open) return true;
    await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(300);
  }
  return false;
}
const battleLogs = () => ev(() => (window.__e2eBattleLogs || []).join('\n'));
async function waitBattle(timeoutMs = 90000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await ev(() => typeof battleState !== 'undefined' && !!battleState)) return true;
    await drainDialogues(3);
    await sleep(500);
  }
  return false;
}
async function driveBattleUntil(predicate, maxMs = 240000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    if (await predicate()) return true;
    const s = await ev(() => {
      const b = document.getElementById('btn-normal-atk');
      return {
        battle: typeof battleState !== 'undefined' && !!battleState,
        btnReady: !!b && b.offsetParent !== null && !b.disabled,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        victoryClose: (() => { const x = document.getElementById('btn-battle-victory-close'); return !!x && x.offsetParent !== null; })(),
      };
    }).catch(() => null);
    if (!s) { await sleep(600); continue; }
    if (!s.battle) return await predicate();
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
    if (s.victoryClose) { await ev(() => document.getElementById('btn-battle-victory-close')?.click()); await sleep(400); continue; }
    if (s.btnReady) await ev(() => document.getElementById('btn-normal-atk')?.click()).catch(() => {});
    await sleep(700);
  }
  return await predicate();
}
async function finishBattle() {
  await ev(() => { if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach((e) => { e.hp = 1; }); }).catch(() => {});
  return driveBattleUntil(async () => !(await ev(() => typeof battleState !== 'undefined' && !!battleState)), 180000);
}
async function touchEnemy() {
  await ev(() => {
    const e = (typeof enemies !== 'undefined' ? enemies : []).find((x) => x && x.hp > 0 && x.mesh);
    if (e && typeof player !== 'undefined' && player) player.position.set(e.mesh.position.x, 0, e.mesh.position.z);
  }).catch(() => {});
}

/* ===== 1. 新規開始 → 島 ===== */
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 300000 });
// 混雑環境ではタイトル描画が極端に遅いため、表示待ちではなくDOMクリックを繰り返す
for (let i = 0; i < 60; i++) {
  const st = await ev(() => ({
    confirm: window.confirmDialogOpen === true,
    appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
    titleBtn: !!document.getElementById('btn-title-new'),
  })).catch(() => null);
  if (st && st.appearance) break;
  if (st && st.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {}); }
  else if (st && st.titleBtn) { await ev(() => document.getElementById('btn-title-new').click()).catch(() => {}); }
  await sleep(5000);
}
await page.waitForSelector('#btn-appearance-start', { state: 'attached', timeout: 180000 });
await ev(() => document.getElementById('btn-appearance-start').click());
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 300000) throw new Error('島で動けるようにならない');
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
}
await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
record('island-arrival', true, '島に到着');

/* ===== 2. 足場: 効果品を渡して装備 ===== */
const seed = await ev(() => {
  window.__e2eBattleLogs = [];
  window.__battleStatusSink = (msg) => { window.__e2eBattleLogs.push(String(msg).replace(/<[^>]*>/g, '')); };
  const hero = window.getPlayerFighters()[0];
  hero.maxHp = 500; hero.hp = 500;
  const keys = ['windBandana', 'manpukuHat', 'moistNecklace', 'stickyApron', 'windSocks'];
  const items = {};
  keys.forEach((k) => {
    const it = k === 'windBandana' ? window.createSkillChangeEquipItem(k) : window.createEffectEquipItem(k);
    if (it) { window.playerEquipInventory.push(it); items[k] = it; }
  });
  window.equipItem(hero, items.windBandana);
  window.equipItem(hero, items.stickyApron);
  window.equipItem(hero, items.windSocks);
  storyFlags.seenTakeoIslandTutorial = true;
  saveGame(false);
  return {
    ok: keys.every((k) => !!items[k]),
    equips: { head: hero.equips['頭']?.name, body: hero.equips['服']?.name, feet: hero.equips['足']?.name },
    buffer: window.getNutritionBuffer(),
  };
});
record('seed-equipment', seed.ok, JSON.stringify(seed));

/* ===== 3. 装備画面に効果文が出る ===== */
await ev(() => window.openEquipManager(0));
await sleep(1200);
await ev(() => window.selectEquipPart(0, '服'));
await sleep(600);
const equipScreenBody = await ev(() => document.body.innerText);
await ev(() => window.selectEquipPart(0, '足'));
await sleep(600);
const equipScreenFeet = await ev(() => document.body.innerText);
record('equip-screen-effect-label',
  equipScreenBody.includes('こうげき時50%で、敵のこうげき力を3ターン25%下げる')
  && equipScreenFeet.includes('戦闘開始時、すばやさが3ターン20%上がる'),
  '装備画面に ねばねばエプロン / はやてのくつした の効果文');
await shot('01-equip-screen.png');
await ev(() => { if (typeof window.renderPartyRoster === 'function') window.renderPartyRoster(); });
await sleep(600);

/* ===== 4. ステージ1で戦闘1: すばやさバフ + とくぎ差し替え + デバフ ===== */
await ev(() => { closeIslandOverlay(); reloadCurrentStage(1); });
await sleep(2500);
await drainDialogues();
await touchEnemy();
const battle1 = await waitBattle();
record('battle1-start', battle1, 'ステージ1で戦闘開始');
await sleep(2500);
await drainDialogues();
const logs1 = await battleLogs();
record('battle1-spd-buff-log', logs1.includes('はやてのくつした') && logs1.includes('すばやくなった'),
  '戦闘開始ログ: はやてのくつした');
await shot('02-battle1-start.png');
// とくぎパネルにかぜきりが出る
await ev(() => document.getElementById('btn-skill')?.click());
await sleep(1200);
const skillText = await ev(() => document.body.innerText);
record('battle1-skill-replaced', skillText.includes('かぜきり'), 'とくぎパネルに かぜきり');
await shot('03-skill-panel.png');
await ev(() => { const b = document.getElementById('btn-skill-close') || document.querySelector('#skill-panel .btn-close'); if (b) b.click(); });
await sleep(600);
// 敵をタフにして、デバフが付くまで通常攻撃を続ける
await ev(() => { if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach((e) => { e.hp = 9999; e.maxHp = 9999; e.atk = 1; }); });
const debuffOk = await driveBattleUntil(async () => {
  const logs = await battleLogs();
  return logs.includes('ねばねばエプロン') && logs.includes('さがった');
}, 300000);
record('battle1-debuff-log', debuffOk, '攻撃時デバフのログ: ねばねばエプロン');
await shot('04-battle1-debuff.png');
await finishBattle();

/* ===== 5. 戦闘2: まんぷくの帽子で栄養素+1 ===== */
const bufferBefore = await ev(() => window.getNutritionBuffer().length);
await ev(() => {
  const hero = window.getPlayerFighters()[0];
  const hat = window.playerEquipInventory.find((it) => it.effectEquipKey === 'manpukuHat');
  window.equipItem(hero, hat);
  window.__e2eBattleLogs = [];
});
await touchEnemy();
const battle2 = await waitBattle();
record('battle2-start', battle2, '戦闘2開始');
await sleep(2500);
await drainDialogues();
const logs2 = await battleLogs();
const bufferAfter = await ev(() => window.getNutritionBuffer().length);
record('battle2-nutrient-log', logs2.includes('まんぷくの帽子') && logs2.includes('増えた'),
  '戦闘開始ログ: まんぷくの帽子');
record('battle2-nutrient-buffer', bufferAfter === Math.min(3, bufferBefore + 1),
  `栄養バッファ ${bufferBefore} → ${bufferAfter}`);
await shot('05-battle2-nutrient.png');
await finishBattle();

/* ===== 6. 戦闘3: うるおいの首飾りの継続回復 ===== */
await ev(() => {
  const hero = window.getPlayerFighters()[0];
  const necklace = window.playerEquipInventory.find((it) => it.effectEquipKey === 'moistNecklace');
  window.equipItem(hero, necklace);
  hero.hp = 100;
  window.__e2eBattleLogs = [];
});
await touchEnemy();
const battle3 = await waitBattle();
record('battle3-start', battle3, '戦闘3開始');
await ev(() => { if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach((e) => { e.hp = 9999; e.maxHp = 9999; e.atk = 1; }); });
const regenOk = await driveBattleUntil(async () => {
  const logs = await battleLogs();
  return logs.includes('うるおいの首飾り') && logs.includes('回復した');
}, 300000);
record('battle3-regen-log', regenOk, 'ラウンド終了の継続回復ログ: うるおいの首飾り');
await shot('06-battle3-regen.png');
await finishBattle();

record('page-errors', pageErrors.length === 0, pageErrors.length ? pageErrors.join(' / ') : 'ページエラーなし');

const failed = results.filter(r => !r.ok);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, pageErrors }, null, 2));
console.log(`\n装備拡充 E2E: ${results.length - failed.length}/${results.length} OK`);
await browser.close();
server.close();
process.exit(failed.length > 0 ? 1 : 0);
