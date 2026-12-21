/**
 * test/test_wataame_dark_1219.js — わたあめおばけ中心ずれ・深海系/真夜中系の暗さ 2026/12/19
 * 実測(単体描画+スキニング頂点):
 *  - わたあめおばけの実体が中心 z+1.10・足元 y+0.94 ずれていた
 *    (bind pose の箱は中心・足元に合っているため、ルート骨だけ戻す)
 *  - 深海のクラーケン大王は暗い画素率0.711、真夜中のダークモンブランは
 *    平均輝度0.357で体が沈んでいたため、色倍率と発光を持ち上げた
 * 数値・報酬・解放条件・セーブ形式には触らない。
 * 実行方法: node test/test_wataame_dark_1219.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

console.log('== わたあめ中心ずれ・深海/真夜中の暗さ ==');

/* ---------- わたあめおばけ: ルート骨オフセット ---------- */
{
  const src = read('js/models-food-monsters.ts');
  check('cuteGhost に skinOffset がある', /cuteGhost:[\s\S]*?skinOffset: \[0, -0\.94, -1\.10\]/.test(src));
  check('skinOffset はルート骨(_rootJoint)を動かす', src.includes("getObjectByName('_rootJoint')"));
  check('skinOffset は親の回転・倍率を割り戻して適用する',
    src.includes('getWorldQuaternion') && src.includes('getWorldScale'));
  check('わたあめおばけの素材対応付けは不変',
    src.includes("'わたあめおばけ': { build: 'cuteGhost', evolvedBuild: 'cuteGhost' }"));
}

/* ---------- 深海系・真夜中系の明るさ(vmで色調整を実行) ---------- */
const ctx = vm.createContext({ console, performance, setTimeout, Math });
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), ctx);
function loadCode(code, filename) {
  const out = transformSync(path.join(root, filename), code);
  if (out.errors.length) throw new Error(out.errors.map((e) => e.message).join('\n'));
  vm.runInContext(out.code, ctx, { filename });
}
vm.runInContext(`
  function dummyBuild(bodyColor) {
    return function () {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10),
        new THREE.MeshStandardMaterial({ color: bodyColor }));
      body.position.y = 0.55;
      g.add(body);
      const pinkEye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xff5c8a }));
      pinkEye.position.set(0.16, 0.66, 0.46);
      g.add(pinkEye);
      return g;
    };
  }
  window.ENEMY_TYPES = [];
  for (let i = 0; i < 102; i++) {
    window.ENEMY_TYPES.push({ name: 'dummy' + i, build: dummyBuild(0xcf8a2a), evolvedBuild: dummyBuild(0xcf8a2a) });
  }
`, ctx);
loadCode(read('js/models-name-fix.ts'), 'js/models-name-fix.ts');

function bodyMatOf(model) {
  let m = null;
  model.traverse((o) => {
    if (!m && o.isMesh && o.geometry && o.geometry.type === 'SphereGeometry' && o.geometry.parameters.radius === 0.5) m = o.material;
  });
  return m;
}
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
// 発光込みの見かけ輝度(材質色+emissive×強度)
const apparent = (m) => lum(m.color) + (m.emissive ? lum(m.emissive) * (m.emissiveIntensity || 0) : 0);

// 旧設定の見かけ輝度(ダミー体 0xcf8a2a へ旧深海/旧真夜中を当てた値)を下回らない
{
  const deepIdx = [17, 23]; // 91/92はGLB素材そのまま(2026/12/21)
  deepIdx.forEach((idx) => {
    const n = bodyMatOf(ctx.ENEMY_TYPES[idx].build());
    const e = bodyMatOf(ctx.ENEMY_TYPES[idx].evolvedBuild());
    check(`深海系 idx${idx}: 青寄りのまま`, (e.color.b / Math.max(0.01, n.color.b)) > (e.color.r / n.color.r) && e.color.r < n.color.r,
      `normal=${n.color.getHexString()} evolved=${e.color.getHexString()}`);
    check(`深海系 idx${idx}: 発光込みで旧設定より明るい`, apparent(e) > 0.40,
      `apparent=${apparent(e).toFixed(3)}`);
  });
  // 2026/12/21: クラーケン等のGLB素材は素材そのまま(深海色を足さない)
  const kraken = bodyMatOf(ctx.ENEMY_TYPES[92].evolvedBuild());
  const krakenNormal = bodyMatOf(ctx.ENEMY_TYPES[92].build());
  check('深海のクラーケン: 素材そのまま(色を足さない)',
    kraken.color.getHex() === krakenNormal.color.getHex(),
    `normal=${krakenNormal.color.getHexString()} evolved=${kraken.color.getHexString()}`);

  const mid = bodyMatOf(ctx.ENEMY_TYPES[42].evolvedBuild());
  const normal = bodyMatOf(ctx.ENEMY_TYPES[42].build());
  check('真夜中のダークモンブラン: 通常より暗いが発光込みで沈まない',
    mid.color.r < normal.color.r && mid.color.g < normal.color.g && apparent(mid) > 0.28,
    `normal=${normal.color.getHexString()} midnight=${mid.color.getHexString()} apparent=${apparent(mid).toFixed(3)}`);
  let pink = false;
  ctx.ENEMY_TYPES[42].evolvedBuild().traverse((o) => {
    if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0xff5c8a) pink = true;
  });
  check('真夜中のダークモンブラン: ピンクの目(0xff5c8a)が残る', pink);
}

/* ---------- 戦闘UI・ショップの厳し目評価で直した分 ---------- */
{
  const battleUi = read('js/battle-ui.ts');
  check('にげられない戦闘ではボタン内にも理由が出る',
    battleUi.includes("runLabel.textContent = 'にげられない'"));
  check('弁当につめる残り0回の理由が出る',
    battleUi.includes('弁当につめる回数が のこっていないよ'));
  const shop = read('js/island-shop.ts');
  check('買う個数は個数・確認画面でだけ出る',
    shop.includes("itemShopScreen === 'confirm'") && shop.includes('買う個数'));
  const nameFix = read('js/models-name-fix.ts');
  check('わたあめは素材そのまま(綿の後付けなし、2026/12/21)', !nameFix.includes('fluffSpots'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
