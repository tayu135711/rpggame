/*
  ステージ9「カニロードの城」構造の機械検証 (2026/12/11 追加、実機報告対応)

  実機報告: 城壁が浮いて見える・つながっていない・床模様と壁の置き方が
  合っていない・プレイヤーが壁の上に立って見える。

  検証項目:
  - ランドマークが壁の外に置かれていない(ステージ9では置かない)
  - 床がアリーナの大きさに合っており、タイルの境目と壁の中心線が一致する
  - 全ての壁メッシュの見た目(bbox)と当たり判定(コライダ)が一致し、床に接地している
  - 仕切り壁は胸壁の高さ(1.7)で、プレイヤーが壁の上に立って見えない
  - 胸壁の凹凸が壁の継ぎ目で連続している(世界座標の周期で決まる)
  - 石柱・松明に当たり判定があり、通り抜けられない
  - 入口→ゲート・紋章・隠し宝箱、アリーナ→敵・回復スポットへ到達でき、壁の外へは出られない
  - 敵・宝箱の数が変わっていない
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const legacyScripts = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/)[1]
  .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
  .split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);

const dom = new JSDOM(htmlContent, { url: 'http://localhost:5173/', runScripts: 'dangerously', pretendToBeVisual: true });
const { window } = dom;
const document = window.document;
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
window.matchMedia = (q) => ({ matches: false, media: q, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false });
const mockAudioParam = { value: 1, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} };
window.AudioContext = class { createGain() { return { gain: mockAudioParam, connect: () => {} }; } createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {} }; } createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {} }; } };
window.webkitAudioContext = window.AudioContext;
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.Image = class { constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); } };
window.HTMLCanvasElement.prototype.getContext = function (type) {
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
  if (!fs.existsSync(fullPath)) { loadErrors.push(`${relPath}: missing`); continue; }
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try { jsCode = transformSync(fullPath, rawCode).code; }
    catch (e) { loadErrors.push(`${relPath}: ${e.message}`); continue; }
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
  } catch (err) { loadErrors.push(`${relPath}: ${err && err.message}`); }
}
const ev = (code) => window.eval(code);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

(async () => {
  const watchdog = setTimeout(() => { console.log(`結果: ${passed} passed / ${failed + 1} failed (全体タイムアウト)`); process.exit(1); }, 10 * 60 * 1000);
  try {
    check('全スクリプトが読み込みエラーなく起動する', loadErrors.length === 0, loadErrors.slice(0, 3).join(' / '));
    ev(`(() => { let s = 20261211 >>> 0; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })()`);
    ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`);
    ev(`(() => { try { loginBonusLastDate = '2999-01-01'; loginBonusDismissedDate = '2999-01-01'; } catch (e) {} })();`);
    document.getElementById('btn-title-new').click();
    await sleep(500);
    const apBtn = document.getElementById('btn-appearance-start');
    { const ni=document.getElementById('appearance-name-input'); if(ni && !ni.value) ni.value='テスト'; } if (apBtn) apBtn.click();
    for (let i = 0; i < 200; i++) {
      if (ev(`typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying === false && typeof islandPlayer !== 'undefined' && !!islandPlayer`)) break;
      await sleep(300);
    }
    ev(`(() => {
      for (let i = 0; i < 30; i++) {
        if (typeof dialogueOpen === 'undefined' || !dialogueOpen) break;
        try { dialogueQueue.length = 0; dialogueOnComplete = null; } catch (e) {}
        if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      }
      STAGES.forEach(s => { if (s.no <= 9) s.unlocked = true; });
      const mk = (typeName) => deserializeMonster({ typeName, level: 50, hp: 4000, maxHp: 4000, atk: 400, mp: 99, maxMp: 99, rarity: 4, exp: 0, evolved: false }, () => null);
      party.push(mk('抹茶ロール'), mk('いちごスライム'), mk('ダークモンブラン'));
      saveGame(false);
    })()`);

    const sceneDump = () => JSON.parse(ev(`(() => {
      const box = (o) => { const b = new THREE.Box3().setFromObject(o); return { minX: +b.min.x.toFixed(2), maxX: +b.max.x.toFixed(2), minY: +b.min.y.toFixed(2), maxY: +b.max.y.toFixed(2), minZ: +b.min.z.toFixed(2), maxZ: +b.max.z.toFixed(2) }; };
      let landmark = null;
      scene.traverse(o => { if (o.userData && o.userData.isStageLandmark) landmark = { x: +o.position.x.toFixed(2), z: +o.position.z.toFixed(2) }; });
      return JSON.stringify({
        walls: mazeWallMeshes.map(m => ({ x: +m.position.x.toFixed(2), z: +m.position.z.toFixed(2), box: box(m) })),
        colliders: mazeWallColliders.map(c => ({ minX: +c.minX.toFixed(2), maxX: +c.maxX.toFixed(2), minZ: +c.minZ.toFixed(2), maxZ: +c.maxZ.toFixed(2) })),
        obstacles: (typeof obstacles !== 'undefined' ? obstacles : []).map(o => ({ x: +o.x.toFixed(2), z: +o.z.toFixed(2), r: +o.r.toFixed(2) })),
        floor: mazeFloorMesh ? { w: mazeFloorMesh.geometry.parameters.width, d: mazeFloorMesh.geometry.parameters.height, x: mazeFloorMesh.position.x, z: mazeFloorMesh.position.z, repX: mazeFloorTexture ? mazeFloorTexture.repeat.x : null, repY: mazeFloorTexture ? mazeFloorTexture.repeat.y : null } : null,
        landmark,
        enemies: enemies.length,
        chests: chests.map(c => c.id),
      });
    })()`));

    const reachCheck = (targets) => JSON.parse(ev(`(() => {
      const R = 0.4, PR = 0.5, step = 0.25;
      const blocked = (x, z) => mazeWallColliders.some(c => x > c.minX - R && x < c.maxX + R && z > c.minZ - R && z < c.maxZ + R)
        || (typeof obstacles !== 'undefined' ? obstacles : []).some(o => Math.hypot(x - o.x, z - o.z) < o.r + PR);
      const key = (x, z) => Math.round(x / step) + ',' + Math.round(z / step);
      const seen = new Set(); const q = [[player.position.x, player.position.z]]; seen.add(key(q[0][0], q[0][1]));
      while (q.length) {
        const [x, z] = q.shift();
        for (const [dx, dz] of [[step,0],[-step,0],[0,step],[0,-step]]) {
          const nx = +(x + dx).toFixed(2), nz = +(z + dz).toFixed(2);
          if (nx < -20 || nx > 20 || nz < -20 || nz > 20) continue;
          const k = key(nx, nz);
          if (seen.has(k) || blocked(nx, nz)) continue;
          seen.add(k); q.push([nx, nz]);
        }
      }
      const out = {};
      for (const [name, x, z, radius] of ${JSON.stringify(targets)}) {
        out[name] = [...seen].some(k => { const [gx, gz] = k.split(',').map(Number); return Math.hypot(gx * step - x, gz * step - z) <= radius; });
      }
      return JSON.stringify(out);
    })()`));

    /* ===== 入口アリーナ ===== */
    ev(`setupStage9();`);
    await sleep(1200);
    const s9 = sceneDump();

    check('ステージ9: ランドマークが壁の外に置かれていない', s9.landmark === null, JSON.stringify(s9.landmark));
    check('ステージ9: 床がアリーナ+隠し部屋の範囲に合っている',
      s9.floor && s9.floor.w === 28 && s9.floor.d === 24 && s9.floor.x === 4,
      JSON.stringify(s9.floor));
    check('ステージ9: 床タイルの境目が壁の中心線(±10・仕切り±2)に一致する', (() => {
      if (!s9.floor) return false;
      const tileX = s9.floor.w / s9.floor.repX, tileZ = s9.floor.d / s9.floor.repY;
      const onBoundary = (v, center, size, tile) => {
        const rel = (v - (center - size / 2)) / tile;
        return Math.abs(rel - Math.round(rel)) < 0.01;
      };
      return onBoundary(-10, s9.floor.x, s9.floor.w, tileX) && onBoundary(10, s9.floor.x, s9.floor.w, tileX)
        && onBoundary(-10, s9.floor.z, s9.floor.d, tileZ) && onBoundary(10, s9.floor.z, s9.floor.d, tileZ)
        && onBoundary(-2, s9.floor.z, s9.floor.d, tileZ) && onBoundary(2, s9.floor.z, s9.floor.d, tileZ);
    })(), JSON.stringify(s9.floor));

    check('ステージ9: 全ての壁が見た目と当たり判定で一致し床に接地している', (() => {
      return s9.walls.every(w => {
        if (Math.abs(w.box.minY) > 0.01) return false;
        return s9.colliders.some(c =>
          Math.abs(c.minX - w.box.minX) < 0.02 && Math.abs(c.maxX - w.box.maxX) < 0.02 &&
          Math.abs(c.minZ - w.box.minZ) < 0.02 && Math.abs(c.maxZ - w.box.maxZ) < 0.02);
      });
    })(), JSON.stringify(s9.walls.filter(w => Math.abs(w.box.minY) > 0.01)));

    const partitions = s9.walls.filter(w => Math.abs(Math.abs(w.z) - 2) < 0.01 && (w.box.maxX - w.box.minX) > 10);
    check('ステージ9: 仕切り壁は胸壁の高さ(1.7)で z=±2 にある',
      partitions.length === 2 && partitions.every(w => Math.abs(w.box.maxY - 1.7) < 0.01),
      JSON.stringify(partitions));
    const outerWalls = s9.walls.filter(w => Math.abs(w.box.maxY - 3.2) < 0.01);
    check('ステージ9: 外壁は従来の高さ(3.2)のまま', outerWalls.length >= 4, `count=${outerWalls.length}`);

    check('ステージ9: 胸壁の凹凸が壁の継ぎ目で連続している', ev(`(() => {
      const topAt = (geo, localX) => {
        const pos = geo.attributes.position;
        let top = -Infinity;
        for (let i = 0; i < pos.count; i++) {
          if (Math.abs(pos.getX(i) - localX) < 0.13) top = Math.max(top, pos.getY(i));
        }
        return top;
      };
      const off = window.mazeWallPatternOffset;
      // 東壁の継ぎ目 z=4.5: セグメントA(中心-2.75・長さ14.5)とB(中心7・長さ5)
      const geoA = window.createMazeWallGeometry(0.5, 3.2, 14.5, off(10, -2.75, 0.5, 14.5));
      const geoB = window.createMazeWallGeometry(0.5, 3.2, 5, off(10, 7, 0.5, 5));
      const aTop = topAt(geoA, -7.25); // z=4.5 側の端
      const bTop = topAt(geoB, 2.5);   // z=4.5 側の端
      // 継ぎ目 z=9.5: セグメントBとスタブ(中心9.75・長さ0.5)
      const geoC = window.createMazeWallGeometry(0.5, 3.2, 0.5, off(10, 9.75, 0.5, 0.5));
      const bTop2 = topAt(geoB, -2.5);
      const cTop = topAt(geoC, 0.25);
      return Math.abs(aTop - bTop) < 0.01 && Math.abs(bTop2 - cTop) < 0.01;
    })()`));

    check('ステージ9: 敵・宝箱の数が変わっていない(入口は隠し部屋の番人1体・宝箱は入室時に出現)',
      s9.enemies === 1 && s9.chests.length === 0, `enemies=${s9.enemies} chests=${JSON.stringify(s9.chests)}`);

    const reach9 = reachCheck([
      ['gate', 0, -6, 0.5],
      ['crest0', 5.1, 4.2, 2.2], ['crest1', -5.1, 0, 2.2], ['crest2', -5.1, -5.1, 2.2],
      ['crestChest', -5.4, 7.2, 0.5],
      ['outsideNW', -15, -15, 0.01], ['outsideSE', 15, 15, 0.01],
    ]);
    check('ステージ9: ゲート・紋章・隠し宝箱へ到達できる',
      reach9.gate && reach9.crest0 && reach9.crest1 && reach9.crest2 && reach9.crestChest, JSON.stringify(reach9));
    check('ステージ9: 壁の外へは出られない', !reach9.outsideNW && !reach9.outsideSE, JSON.stringify(reach9));

    check('ステージ9: 仕切り壁を越えられず、プレイヤーの高さは床のまま', ev(`(() => {
      player.position.set(0, 0, 5);
      for (let i = 0; i < 200; i++) {
        const nz = player.position.z - 0.08;
        if (!collidesWithWalls(player.position.x, nz, 0.4, player.position.x, player.position.z)) player.position.z = nz;
      }
      return player.position.z > 2.25 && player.position.y === 0;
    })()`));

    /* ===== 決戦アリーナ ===== */
    for (const n of [1, 2, 3, 4]) {
      ev(`setupStage9Arena(${n});`);
      await sleep(1200);
      const a = sceneDump();
      check(`ステージ9アリーナ${n}: 床がアリーナに合っている`,
        a.floor && a.floor.w === 22 && a.floor.d === 22 && a.floor.x === 0, JSON.stringify(a.floor));
      check(`ステージ9アリーナ${n}: 敵は1体`, a.enemies === 1, `enemies=${a.enemies}`);
      const pillarObstacles = [[6.48, 6.48], [-6.48, 6.48], [6.48, -6.48], [-6.48, -6.48]]
        .filter(([x, z]) => a.obstacles.some(o => Math.hypot(o.x - x, o.z - z) < 0.3));
      check(`ステージ9アリーナ${n}: 石柱4本に当たり判定がある`, pillarObstacles.length === 4,
        `obstacles=${JSON.stringify(a.obstacles)}`);
      const torchObstacles = a.obstacles.filter(o => Math.abs(Math.hypot(o.x, o.z) - 6.75) < 0.6);
      check(`ステージ9アリーナ${n}: 松明に当たり判定がある`, torchObstacles.length >= 4,
        `obstacles=${JSON.stringify(a.obstacles)}`);
      // 回復スポットの実発動距離は1.8(HEAL_SPOT_TRIGGER_DIST)。中心まで
      // 近づけなくても発動範囲に入れれば到達できている(2026/12/14 追随)。
      const ra = reachCheck([['enemy', 0, -7, 1.0], ['heal', 0, 5, 1.8], ['outside', 12, 12, 0.01]]);
      check(`ステージ9アリーナ${n}: 敵・回復スポットへ到達でき、外へは出られない`,
        ra.enemy && ra.heal && !ra.outside, JSON.stringify(ra));
    }

    clearTimeout(watchdog);
    console.log(`\n結果: ${passed} passed / ${failed} failed`);
    process.exit(failed ? 1 : 0);
  } catch (e) {
    console.log(`\n[FAIL] 例外: ${e && e.message}`);
    console.log(`結果: ${passed} passed / ${failed + 1} failed`);
    process.exit(1);
  }
})();
