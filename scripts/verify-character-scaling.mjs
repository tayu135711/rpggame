import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'verify-report');

if (!existsSync(OUT)) await mkdir(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const abs = path.join(DIST, p);
    if (!abs.startsWith(DIST)) { res.writeHead(403); res.end('Forbidden'); return; }
    const buf = await readFile(abs);
    const ext = path.extname(abs).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(buf);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});

await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const url = `http://127.0.0.1:${port}/`;

const browser = await chromium.launch({
  channel: 'chromium',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader'],
});

const context = await browser.newContext({
  viewport: { width: 915, height: 412 }, // Pixel 8a landscape
  deviceScaleFactor: 1,
});

const page = await context.newPage();
page.on('console', msg => {
  if (msg.type() === 'error') console.log('  [BROWSER ERROR]', msg.text());
});

await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1000);

try {
  await page.waitForSelector('#boot-loading-screen', { state: 'hidden', timeout: 5000 });
} catch {}

// Start game
await page.evaluate(() => {
  if (typeof startNewGame === 'function') startNewGame();
  else {
    const btn = document.getElementById('btn-new-game');
    if (btn) btn.click();
  }
});
await page.waitForTimeout(1000);

// Choose appearance
await page.evaluate(() => {
  const confirmBtn = document.getElementById('btn-appearance-confirm');
  if (confirmBtn && confirmBtn.offsetParent !== null) confirmBtn.click();
});
await page.waitForTimeout(1500);

// Close dialogue & go to stage 1
await page.evaluate(() => {
  if (typeof closeDialogue === 'function') closeDialogue();
  const dBox = document.getElementById('dialogue-box');
  if (dBox) dBox.classList.remove('active');
  if (typeof reloadCurrentStage === 'function') reloadCurrentStage(1);
});
await page.waitForTimeout(1500);

// 3. Battle (Allies vs Normal Enemy)
console.log('\n--- 3. Measuring Battle (Normal Enemy) ---');
await page.evaluate(() => {
  if (typeof recruitTakeoPermanently === 'function') recruitTakeoPermanently();
  if (typeof addFighter === 'function' && typeof ENEMY_TYPES !== 'undefined') {
    if (ENEMY_TYPES[0]) addFighter(Object.assign({}, ENEMY_TYPES[0], { name: '仲間ドーナツ' }));
    if (ENEMY_TYPES[1]) addFighter(Object.assign({}, ENEMY_TYPES[1], { name: '仲間タルト' }));
  }
  if (typeof spawnEnemy === 'function' && typeof player !== 'undefined') {
    spawnEnemy(player.position.x + 2.5, player.position.z, [0]);
  }
  const e = (typeof enemies !== 'undefined' ? enemies : []).find(x => x.alive && !x.isBoss);
  if (e && typeof startBattle === 'function') {
    startBattle(e);
  }
});
await page.waitForTimeout(1000);

// Complete enter animations
await page.evaluate(() => {
  battleVirtualTime += 1000;
  if (typeof updateAttackMotions === 'function') updateAttackMotions();
  if (typeof renderBattle === 'function') renderBattle();
});
await page.waitForTimeout(300);

const battleNormalStats = await page.evaluate(() => {
  const allies = (typeof allyModels !== 'undefined' ? allyModels : []).map((m, i) => {
    const box = new THREE.Box3().setFromObject(m);
    const height = box.max.y - box.min.y;
    return {
      idx: i,
      name: m.userData?.fighter?.name || (m.userData?.fighter?.isTrainer ? '主人公' : '仲間'),
      isTrainer: !!m.userData?.fighter?.isTrainer,
      scaleX: Math.round(m.scale.x * 1000) / 1000,
      baseScale: Math.round(m.userData?.baseScale * 1000) / 1000,
      visualHeight: Math.round(height * 1000) / 1000,
    };
  });
  const enemyList = (typeof enemyBattleModels !== 'undefined' ? enemyBattleModels : []).map((m, i) => {
    const box = new THREE.Box3().setFromObject(m);
    const height = box.max.y - box.min.y;
    return {
      idx: i,
      name: m.userData?.fighter?.name || '敵',
      scaleX: Math.round(m.scale.x * 1000) / 1000,
      baseScale: Math.round(m.userData?.baseScale * 1000) / 1000,
      visualHeight: Math.round(height * 1000) / 1000,
    };
  });
  return { allies, enemies: enemyList };
});
console.log('Battle (Normal):', JSON.stringify(battleNormalStats, null, 2));

await page.screenshot({ path: path.join(OUT, '3_battle_normal.png') });

// 4. Battle (Boss)
console.log('\n--- 4. Measuring Battle (Boss) ---');
await page.evaluate(() => {
  if (typeof endBattle === 'function') endBattle(true);
  if (typeof closeDialogue === 'function') closeDialogue();
});
await page.waitForTimeout(1000);

await page.evaluate(() => {
  if (typeof spawnBoss === 'function' && typeof player !== 'undefined') {
    spawnBoss(player.position.x + 2, player.position.z, 0);
  }
  const boss = (typeof enemies !== 'undefined' ? enemies : []).find(x => x.alive && x.isBoss);
  if (boss && typeof actuallyStartBattle === 'function') {
    actuallyStartBattle(boss, false);
  } else if (boss && typeof startBattle === 'function') {
    startBattle(boss);
  }
});
await page.waitForTimeout(1000);

await page.evaluate(() => {
  if (typeof closeDialogue === 'function') closeDialogue();
  battleVirtualTime += 1000;
  if (typeof updateAttackMotions === 'function') updateAttackMotions();
  if (typeof renderBattle === 'function') renderBattle();
});
await page.waitForTimeout(300);

const battleBossStats = await page.evaluate(() => {
  const allies = (typeof allyModels !== 'undefined' ? allyModels : []).map((m, i) => {
    const box = new THREE.Box3().setFromObject(m);
    const height = box.max.y - box.min.y;
    return {
      idx: i,
      name: m.userData?.fighter?.name || (m.userData?.fighter?.isTrainer ? '主人公' : '仲間'),
      isTrainer: !!m.userData?.fighter?.isTrainer,
      scaleX: Math.round(m.scale.x * 1000) / 1000,
      baseScale: Math.round(m.userData?.baseScale * 1000) / 1000,
      visualHeight: Math.round(height * 1000) / 1000,
    };
  });
  const enemyList = (typeof enemyBattleModels !== 'undefined' ? enemyBattleModels : []).map((m, i) => {
    const box = new THREE.Box3().setFromObject(m);
    const height = box.max.y - box.min.y;
    return {
      idx: i,
      name: m.userData?.fighter?.name || (m.userData?.fighter?.isBoss ? 'ボス' : '敵'),
      isBoss: !!(m.userData?.fighter?.isBoss || m.userData?.isBoss || true),
      scaleX: Math.round(m.scale.x * 1000) / 1000,
      baseScale: Math.round(m.userData?.baseScale * 1000) / 1000,
      visualHeight: Math.round(height * 1000) / 1000,
    };
  });
  return { allies, enemies: enemyList };
});
console.log('Battle (Boss):', JSON.stringify(battleBossStats, null, 2));

await page.screenshot({ path: path.join(OUT, '4_battle_boss.png') });

console.log('Battle measurement complete!');
await browser.close();
server.close();
