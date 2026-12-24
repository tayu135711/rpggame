/**
 * test/test_defend_shield_stable_1216.js — 防御盾が待機モーションと一緒に動く問題
 * 対象: 防御盾(ぼうぎょ)をシーン直下に置き、待機の上下動・揺れ・回転・伸縮を
 *       受けないこと / かばう・反撃構え盾も待機のずれを差し引くこと /
 *       意図した移動(かばう飛び出し等)には付いていくこと / 片付け漏れが無いこと
 * 実行方法: node test/test_defend_shield_stable_1216.js
 */
const fs = require('fs');
const path = require('path');
const { stripTypeScriptTypes } = require('node:module');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const sceneSrc = read('js/battle-scene.ts');
const fxSrc = read('js/battle-effects.ts');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/pvp-battle.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
function segment(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = endMarker ? src.indexOf(endMarker, a + 1) : -1;
  return (a >= 0 && b > a) ? src.slice(a, b) : '';
}
function evalSegment(code, params, args, returnExpr) {
  const stripped = stripTypeScriptTypes(code);
  return new Function(...params, stripped + `\nreturn ${returnExpr};`)(...args);
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// ---------- 1. 防御盾の配置計算(ワールド座標) ----------
const layouts = evalSegment(
  segment(sceneSrc, 'const STATUS_OVERHEAD_ICON_WORLD_SIZE', '\n/**\n * 対象の状態を読み取り'),
  ['window', 'allyModels'], [{}, []],
  '({ computeDefendFrontShieldLayout, applyDefendFrontShieldLayout, defendShieldAnchorForModel })');
function mkNode() {
  return {
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    scale: { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    rotation: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    userData: {},
  };
}
function mkModel(rotY) {
  return {
    position: { x: 1, y: 0, z: -0.1 },
    userData: {
      baseScale: 0.8, baseRotationY: rotY, defendShieldFrontR: 0.5,
      _residentScaleFactor: 1, _shieldIdleDeviation: null,
    },
  };
}
{
  // 味方(向きπ): 盾は相手側(-z)に、待機の上下動・横揺れでは動かない
  const model = mkModel(Math.PI);
  const shield = mkNode();
  layouts.applyDefendFrontShieldLayout(model, shield);
  const rest = { ...shield.position };
  check('味方の盾は正面(-z)に前面+0.26で立つ',
    near(rest.x, 1, 1e-9) && near(rest.y, 0.02) && near(rest.z, -0.1 - (0.5 * 0.8 + 0.26)),
    JSON.stringify(rest));
  // 待機モーション: 本体が上下・横へずれ、盾の基準点は差し引かれて不動
  model.position.x += 0.06; model.position.y += 0.24; model.position.z += 0.09;
  model.userData._shieldIdleDeviation = { x: 0.06, y: 0.24, z: 0.09 };
  layouts.applyDefendFrontShieldLayout(model, shield);
  check('待機の上下動・揺れでは盾が動かない',
    near(shield.position.x, rest.x, 1e-9) && near(shield.position.y, rest.y, 1e-9)
    && near(shield.position.z, rest.z, 1e-9),
    JSON.stringify(shield.position));
  check('盾の向きは直立で基準の向きのまま(待機の傾き・回転を受けない)',
    shield.rotation.x === 0 && near(shield.rotation.y, Math.PI) && shield.rotation.z === 0);
  // かばう飛び出し等の意図した移動: ずれの記録が無い分だけ盾も付いていく
  model.position.x += 1.2; model.position.y += 0.3;
  layouts.applyDefendFrontShieldLayout(model, shield);
  check('意図した移動(かばう飛び出し)には盾も付いていく',
    near(shield.position.x, rest.x + 1.2, 1e-9) && near(shield.position.y, rest.y + 0.3, 1e-9),
    JSON.stringify(shield.position));
  // 常駐倍率(強調・溜め拡大)では従来どおり盾も大きくなる
  model.userData._residentScaleFactor = 1.18;
  layouts.applyDefendFrontShieldLayout(model, shield);
  check('常駐倍率ぶんは盾も拡大する(従来の見え方)',
    near(shield.scale.x, 1.18) && near(shield.position.y, rest.y + 0.3 + 0.02 * 0.18, 1e-9));
}
{
  // 敵(向き0): 盾は味方側(+z)に立つ
  const model = mkModel(0);
  model.position.z = -2.9;
  const shield = mkNode();
  layouts.applyDefendFrontShieldLayout(model, shield);
  check('敵の盾は正面(+z)に立つ',
    near(shield.position.x, 1, 1e-9) && near(shield.position.z, -2.9 + (0.5 * 0.8 + 0.26))
    && shield.rotation.y === 0,
    JSON.stringify(shield.position));
  const layout = layouts.computeDefendFrontShieldLayout(2, 0.4, 1);
  check('大きなモデルでも盾のワールド寸法と前面の隙間は一定',
    near(layout.scale, 1) && near(layout.frontDist - 0.4 * 2, 0.26) && near(layout.y, 0.02));
}

// ---------- 2. かばう・反撃構え盾の基準点 ----------
const shieldAnchorPosition = evalSegment(
  segment(fxSrc, 'function shieldAnchorPosition', '\nfunction updateStanceGlowForMesh'),
  ['window'], [{}], 'shieldAnchorPosition');
{
  const mesh = { position: { x: 2.06, y: 0.24, z: 0.0 }, userData: { _shieldIdleDeviation: { x: 0.06, y: 0.24, z: 0.1 } } };
  const a = shieldAnchorPosition(mesh);
  check('構え盾の基準点は待機のずれを差し引く',
    near(a.x, 2) && near(a.y, 0) && near(a.z, -0.1), JSON.stringify(a));
  mesh.userData._shieldIdleDeviation = null;
  const b = shieldAnchorPosition(mesh);
  check('待機以外では本体位置そのまま(意図した移動に付いていく)',
    near(b.x, 2.06) && near(b.y, 0.24) && near(b.z, 0));
}

// ---------- 3. 配線・片付け・横断確認 ----------
check('防御盾はシーン直下に置き、戦闘終了の片付け対象にする',
  sceneSrc.includes('battleScene.add(shield)')
  && sceneSrc.includes('shield.userData.battleTransient = true')
  && !sceneSrc.includes('model.add(shield)'));
check('防御盾は毎フレーム位置を合わせ直す(消去フェード中も含む)',
  fxSrc.includes('syncDefendFrontShields()')
  && sceneSrc.includes('defendFrontShieldNodes.forEach'));
check('モデル再生成・戦闘終了で防御盾を残さない',
  sceneSrc.includes('removeDefendFrontShieldNode(m.userData.defendFrontShield)')
  && sceneSrc.includes('defendFrontShieldNodes.forEach((shield: any) => {') && sceneSrc.includes('removeDefendFrontShieldNode(shield);'));
check('待機のずれは待機姿勢の確定時点で記録し、毎フレーム記録し直す',
  (fxSrc.match(/_shieldIdleDeviation = \{ x: mesh\.position\.x - bx/g) || []).length >= 2
  && fxSrc.includes('mesh.userData._shieldIdleDeviation = null;'));
check('構え盾は出現中・消去フェード中とも基準点に置く',
  (fxSrc.match(/shieldAnchorPosition\(mesh\)/g) || []).length >= 2
  && !fxSrc.includes('existing.group.position.copy(mesh.position)'));
check('協力・対戦のぼうぎょはバッジ表示で、構え盾は共通経路を使う',
  coopSrc.includes('fighter.defending = true')
  && pvpSrc.includes('fighter.defending = true')
  && fxSrc.includes('function updateStanceGlowForMesh'));

if (failed) { console.error(`防御盾の安定表示: ${failed} failed`); process.exit(1); }
console.log('防御盾の安定表示: all passed');
