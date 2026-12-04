/*
イベント102「忘れられた倉庫」棚卸しベルトの回帰テスト (2026/12/04 追加)

承認済み設計案で作り替えた倉庫のベルトギミックを、test_event101_ship.js と
同じ jsdom 環境にゲーム全本を読み込んで通しで確認する:
→ 荷物の内訳(実り2・コイン1・くすり1・期限切れ1の5個)
→ ベルトレーンの探索(通路に沿った帯・入口側→奥向き)
→ レーン型ドリフト(帯の中だけ・速さ2.4)
→ setupStage102Floor1 でフロアに入る(ベルト2本以内・荷物5個・ガイド表示)
→ 荷物がベルトを流れて下流にたまる
→ 荷物を全部調べる(報酬・期限切れは専用敵・完了ボーナス・ガイド更新)
→ ボスの間(たな卸し大佐)とクリア処理(倉庫報酬+梅干しの精)
→ 隠し部屋は「レア敵」の部屋(通常迷路のミミックは出ない)

描画はモック、戦闘そのものは行わない(構造と状態遷移のテスト)。
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) { console.error('legacyScripts not found in src/main.ts'); process.exit(1); }
const legacyScripts = scriptListMatch[1]
  .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
  .split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);

console.log(`[event102-belt] ${legacyScripts.length}本のスクリプトを読み込んで、倉庫の棚卸しベルトを通しで確認します...\n`);

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
const document = window.document;

window.requestAnimationFrame = (fn) => setTimeout(fn, 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
window.matchMedia = (query) => ({
  matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => false,
});
const mockAudioParam = {
  value: 1, setValueAtTime: () => {},
  linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {},
};
window.AudioContext = class {
  createGain() { return { gain: mockAudioParam, connect: () => {} }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {}, frequency: mockAudioParam }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {} }; }
};
window.webkitAudioContext = window.AudioContext;
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.Image = class {
  constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); }
};
window.HTMLCanvasElement.prototype.getContext = function (type, ...args) {
  if (type === '2d') {
    return new Proxy({
      fillRect: () => {}, clearRect: () => {}, strokeRect: () => {},
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)), width: w, height: h }),
      putImageData: () => {}, createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)), width: w, height: h }),
      setTransform: () => {}, drawImage: () => {}, save: () => {}, fillText: () => {}, restore: () => {},
      beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {}, stroke: () => {}, fill: () => {},
      arc: () => {}, measureText: () => ({ width: 10 }), transform: () => {}, rect: () => {}, clip: () => {},
    }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => ({ addColorStop: () => {} }) : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
  }
  return null;
};

const loadErrors = [];
for (const relPath of legacyScripts) {
  const fullPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(fullPath)) { loadErrors.push(`${relPath}: ファイルが無い`); continue; }
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try { jsCode = transformSync(fullPath, rawCode).code; }
    catch (e) { loadErrors.push(`${relPath}: transpile失敗 ${e.message}`); continue; }
  }
  try {
    const scriptEl = document.createElement('script');
    scriptEl.textContent = jsCode;
    document.head.appendChild(scriptEl);
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function (opts) {
        return {
          domElement: (opts && opts.canvas) || document.createElement('canvas'),
          setSize: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1,
          setClearColor: () => {}, getClearColor: () => new window.THREE.Color(0),
          getClearAlpha: () => 1, render: () => {}, dispose: () => {},
          shadowMap: { enabled: false }, outputEncoding: 3001,
          capabilities: { isWebGL2: false },
          getSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          getDrawingBufferSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          setRenderTarget: () => {}, getRenderTarget: () => null, clear: () => {}, getContext: () => ({}),
        };
      };
    }
  } catch (err) {
    loadErrors.push(`${relPath}: ${err && err.message}`);
  }
}

/* ---------------- ドライバ ---------------- */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const ev = (code) => window.eval(code);
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail !== undefined ? ' => ' + detail : ''}`); }
}
/** Zキーを押した状態で102の更新を1フレーム回す(荷物を調べる)。クールダウンは毎回リセット */
function pressZAndUpdate() {
  ev(`lateStageInteractCooldownUntil = 0;`);
  ev(`window.keys['z'] = true;`);
  ev(`updateLateStageEventMechanic(0.016);`);
  ev(`window.keys['z'] = false;`);
}

(async () => {
  try {
    check('スクリプトが全て読み込める', loadErrors.length === 0, loadErrors.join(' / '));
    await sleep(300);
    ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);
    ev(`storyFlags.stage102FloorIntro = true; storyFlags.stage102FinalVictory = true;`);
    ev(`encounterGraceUntil = performance.now() + 600000;`);
    ev(`window.__toasts = []; window.showToast = (m) => { window.__toasts.push(String(m)); };`);
    ev(`window.__dialogues = []; window.showDialogue = (lines, cb) => { window.__dialogues.push(lines); if (cb) cb(); };`);

    console.log('\n[荷物の内訳とレーン探索(純粋関数)]');
    {
      const kinds = ev(`warehouse102CargoPlan()`);
      const count = (k) => kinds.filter(x => x === k).length;
      check('荷物は5個(実り2・コイン1・くすり1・期限切れ1)',
        kinds.length === 5 && count('berry') === 1 && count('nut') === 1 && count('coin') === 1
        && count('spoiled') === 1 && (count('potion') + count('mpPotion')) === 1,
        JSON.stringify(kinds));
      const runs = ev(`(() => {
        const grid = [];
        for (let r = 0; r < 6; r++) { const row = []; for (let c = 0; c < 6; c++) row.push({ walls: { N: false, S: false, E: false, W: false } }); grid.push(row); }
        return findWarehouse102BeltRuns(grid, 6, 6).map(run => ({ h: run.horizontal, n: run.cells.length, cells: run.cells.map(cell => cell.r + ',' + cell.c) }));
      })()`);
      check('開けた地形ではレーンが2本見つかる', runs.length === 2, JSON.stringify(runs));
      const allCells = runs.flatMap(r => r.cells);
      check('2本のレーンはセルが重ならない', new Set(allCells).size === allCells.length, JSON.stringify(allCells));
      check('レーンは2セル以上のまっすぐな通路', runs.every(r => r.n >= 2));
    }

    console.log('\n[レーン型ドリフト]');
    {
      const lane = [{ x: 0, z: 0, dx: 1, dz: 0, halfLen: 10, halfWid: 1.7 }];
      check('帯の中では流れ方向へ2.4で運ばれる',
        ev(`JSON.stringify(calculateLateStageEventDrift(102, 5, 1.5, 0, ${JSON.stringify(lane)}))`) === '{"dx":2.4,"dz":0}');
      check('帯の横にはみ出すと流されない',
        ev(`JSON.stringify(calculateLateStageEventDrift(102, 5, 2.5, 0, ${JSON.stringify(lane)}))`) === '{"dx":0,"dz":0}');
      check('帯の終端より先では流されない',
        ev(`JSON.stringify(calculateLateStageEventDrift(102, 11, 0, 0, ${JSON.stringify(lane)}))`) === '{"dx":0,"dz":0}');
      check('従来の円形ゾーン(予備)は今までどおり1.2',
        ev(`JSON.stringify(calculateLateStageEventDrift(102, 1, 0, 0, [{ x: 0, z: 0, dx: 1, dz: 0 }]))`) === '{"dx":1.2,"dz":0}');
    }

    console.log('\n[フロアへの入場]');
    ev(`setupStage102Floor1();`);
    await sleep(250);
    check('ステージ102のフロアに入る', ev(`currentStageNo === 102 && currentMapMode === 'stage'`),
      ev(`JSON.stringify({ s: currentStageNo, m: currentMapMode })`));
    check('ベルトが1〜2本ある', ev(`warehouse102Belts.length >= 1 && warehouse102Belts.length <= 2`),
      ev(`String(warehouse102Belts.length)`));
    check('ドリフトゾーンは全てレーン(帯)になっている',
      ev(`lateStageDriftZones.length === warehouse102Belts.length && lateStageDriftZones.every(z => typeof z.halfLen === 'number')`));
    check('荷物は5個・未処理', ev(`warehouse102CargoList.length === 5 && warehouse102Total === 5 && warehouse102Processed === 0`),
      ev(`JSON.stringify({ n: warehouse102CargoList.length, t: warehouse102Total, p: warehouse102Processed })`));
    check('ガイドに残りの荷物数が出る',
      (document.getElementById('stage-guide-hint')?.textContent || '').includes('あと 5 こ'),
      document.getElementById('stage-guide-hint')?.textContent);
    {
      // ベルトの中心に立つと、流れの向きへ押される
      const drift = ev(`(() => {
        const b = warehouse102Belts[0];
        player.position.set(b.cx, 0, b.cz);
        const d = window.getLateStageEventDrift();
        return { mag: Math.hypot(d.dx, d.dz), dot: d.dx * b.dx + d.dz * b.dz };
      })()`);
      check('ベルトの上では流れ方向へ2.4のドリフト', Math.abs(drift.mag - 2.4) < 0.001 && drift.dot > 2.3, JSON.stringify(drift));
      const noDrift = ev(`(() => {
        for (let gx = -20; gx <= 20; gx += 2) for (let gz = -25; gz <= 25; gz += 2) {
          player.position.set(gx, 0, gz);
          const d = window.getLateStageEventDrift();
          if (Math.hypot(d.dx, d.dz) === 0) return { x: gx, z: gz, mag: 0 };
        }
        return { mag: -1 };
      })()`);
      check('ベルトの外ではドリフトしない(帯が床全体を覆っていない)', noDrift.mag === 0, JSON.stringify(noDrift));
    }

    console.log('\n[荷物が流れる]');
    {
      const before = ev(`warehouse102CargoList.map(c => c.dist)`);
      ev(`updateWarehouse102Belts(1.0);`);
      const after = ev(`warehouse102CargoList.map(c => c.dist)`);
      check('荷物はベルトの速さで下流へ進む(止まっているもの以外)',
        after.every((d, i) => d >= before[i]) && after.some((d, i) => d > before[i]),
        JSON.stringify({ before, after }));
      ev(`updateWarehouse102Belts(60);`);
      const settled = ev(`warehouse102CargoList.map(c => ({ dist: c.dist, travel: c.belt.travel }))`);
      check('荷物は下流端を超えずに止まる', settled.every(s => s.dist <= s.travel - 0.7 + 0.001), JSON.stringify(settled));
    }

    console.log('\n[荷物を全部調べる]');
    {
      const coins0 = ev(`coins`);
      const compost0 = ev(`window.getCompostSaveState()`);
      const potions0 = ev(`consumables.potion + consumables.mpPotion`);
      const potionMax0 = ev(`consumables.potionMax || 0`);
      const enemies0 = ev(`enemies.length`);
      for (let attempt = 0; attempt < 8 && ev(`warehouse102Processed`) < 5; attempt++) {
        ev(`(() => {
          const c = warehouse102CargoList.find(x => !x.opened);
          if (c) player.position.set(c.mesh.position.x, 0, c.mesh.position.z);
        })()`);
        pressZAndUpdate();
      }
      check('荷物を5個すべて処理した', ev(`warehouse102Processed === 5`), ev(`String(warehouse102Processed)`));
      check('実りが増えた(野いちご+2・木の実+2)',
        ev(`window.getCompostSaveState().berries`) === compost0.berries + 2
        && ev(`window.getCompostSaveState().nuts`) === compost0.nuts + 2,
        JSON.stringify(ev(`window.getCompostSaveState()`)));
      check('くすりが1個増えた', ev(`consumables.potion + consumables.mpPotion`) === potions0 + 1);
      const coins1 = ev(`coins`);
      check('コインが増えた(荷物100〜160 + 完了ボーナス300)', coins1 - coins0 >= 400 && coins1 - coins0 <= 460,
        `${coins0} -> ${coins1}`);
      check('完了ボーナスでまんたんぐすり+1', (ev(`consumables.potionMax || 0`)) === potionMax0 + 1);
      check('期限切れの荷物から倉庫の専用敵が1体出た',
        ev(`enemies.length`) === enemies0 + 1
        && ev(`['期限切れ缶づめ兵', '期限切れおべんとう兵', '期限切れ卵兵'].includes(enemies[enemies.length - 1].type.name)`),
        ev(`enemies.length ? enemies[enemies.length - 1].type.name : 'なし'`));
      check('ガイドが「棚卸し完了」に変わる',
        (document.getElementById('stage-guide-hint')?.textContent || '').includes('棚卸し完了'),
        document.getElementById('stage-guide-hint')?.textContent);
      check('完了の会話が出た', ev(`window.__dialogues.flat().some(l => String(l.text || '').includes('棚卸し完了ボーナス'))`),
        ev(`JSON.stringify(window.__dialogues.flat().map(l => l.text))`));
      // 調べ直しはできない
      const processedBefore = ev(`warehouse102Processed`);
      pressZAndUpdate();
      check('開けた荷物は二重に処理できない', ev(`warehouse102Processed`) === processedBefore);
    }

    console.log('\n[ボスの間とクリア処理]');
    ev(`setupLateStageBossArena(102);`);
    await sleep(250);
    check('ボスの間に入る', ev(`currentMapMode === 'bossArena'`), ev(`String(currentMapMode)`));
    check('ボスはたな卸し大佐', ev(`enemies.some(e => e.isBoss && e.type.name === 'たな卸し大佐')`),
      ev(`JSON.stringify(enemies.map(e => e.type.name))`));
    const clears0 = ev(`eventGardenProgress.warehouseClears`);
    ev(`window.__next = 0; runEventWarehouseFinale(() => { window.__next++; });`);
    await sleep(150);
    check('クリア処理(next)が1回呼ばれる', ev(`window.__next === 1`));
    check('倉庫のクリア回数が増える', ev(`eventGardenProgress.warehouseClears`) === clears0 + 1);
    check('梅干しの精が仲間になる', ev(`pendingRecruits.some(r => r.fighter && r.fighter.name === '梅干しの精')`));

    console.log('\n[隠し部屋: ミミックは出ない]');
    check('102の隠し部屋は「レア敵」の部屋', ev(`getHiddenRoomKind(102) === 'rare'`),
      ev(`typeof getHiddenRoomKind === 'function' ? getHiddenRoomKind(102) : '関数なし'`));

    console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
    process.exit(failed ? 1 : 0);
  } catch (err) {
    console.error('テスト実行中にエラー:', err);
    process.exit(1);
  }
})();
