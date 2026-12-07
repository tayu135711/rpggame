/* =========================================================
   戦闘まわりの見た目3件の回帰テスト (2026/12/07 追加)

   実機報告:
   1. 攻撃力↑の頭上アイコン(🔺)が大きく浮いて見えた
      → アイコンのワールド寸法が小さいこと・頭のすぐ上にあることを固定する
   2. 味方が画面端で切れた / ステージ11のボスが暗くて見えなかった
      → コマンドカメラで味方の列全体が横に収まること、
        ステージ11の戦闘ライトが「ボスが見える」明るさ以上であることを固定する
   (3. タケオの顔はモデル描画の目視確認で扱うため、ここでは数値の固定のみ)
   ========================================================= */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const readSrc = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

/* ---------- 1. 頭上アイコンの寸法と位置 ---------- */
const sceneSrc = readSrc('js/battle-scene.ts');
const sizeMatch = sceneSrc.match(/STATUS_OVERHEAD_ICON_WORLD_SIZE\s*=\s*([\d.]+)/);
const gapMatch = sceneSrc.match(/STATUS_OVERHEAD_ICON_CENTER_GAP\s*=\s*([\d.]+)/);
assert(sizeMatch && gapMatch, '頭上アイコンの寸法定数が見つかる');
const ICON_WORLD_SIZE = Number(sizeMatch[1]);
const ICON_CENTER_GAP = Number(gapMatch[1]);
// 旧仕様はワールド0.5で、味方(高さ1前後)の半分近くあり宙に浮く図形に見えた
assert(ICON_WORLD_SIZE <= 0.3, `頭上アイコンはワールド0.3以下(現在 ${ICON_WORLD_SIZE})`);
assert(ICON_CENTER_GAP - ICON_WORLD_SIZE / 2 <= 0.12, 'アイコン下端と頭の隙間は0.12以下(頭のすぐ上)');

const iconLayout = loadActualFunction('js/battle-scene.ts', 'computeStatusOverheadIconLayout', {
  STATUS_OVERHEAD_ICON_WORLD_SIZE: ICON_WORLD_SIZE,
  STATUS_OVERHEAD_ICON_CENTER_GAP: ICON_CENTER_GAP,
}).invoke;

for (const base of [0.52, 0.68, 0.8, 1.4, 2.4]) {
  const topY = 1.1;
  const { scale, y } = iconLayout(base, topY);
  const worldSize = scale * base;
  const gap = (y - topY) * base - worldSize / 2;
  assert(Math.abs(worldSize - ICON_WORLD_SIZE) < 1e-9, `base=${base}: ワールド寸法が一定(${worldSize})`);
  assert(gap > 0.02 && gap < 0.12, `base=${base}: 頭との隙間が小さい(${gap.toFixed(3)})`);
}

/* ---------- 2a. コマンドカメラで味方の列が収まる ---------- */
const horizontalTan = loadActualFunction('js/battle-camera.ts', 'battleHorizontalTan').invoke;
const rowExtentOf = loadActualFunction('js/battle-camera.ts', 'battleAllyRowExtent').invoke;
const requiredDistance = loadActualFunction('js/battle-camera.ts', 'battleRequiredAllyPlaneDistance', {
  battleHorizontalTan: horizontalTan,
}).invoke;
const frameCommand = loadActualFunction('js/battle-camera.ts', 'calculateBattleCommandCameraTargets', {
  NORMAL_ENEMY_HEIGHT_BASELINE: 1.6,
  NORMAL_ENEMY_SPAN_BASELINE: 2.2,
  battleRequiredAllyPlaneDistance: requiredDistance,
  battleHorizontalTan: horizontalTan,
}).invoke;

assert.strictEqual(rowExtentOf(1), 1.0, '味方1人の列の広がりは1.0(張り出すパーツ込み)');
assert(Math.abs(rowExtentOf(5) - 2.84) < 1e-9, '味方5人の列の広がりは2.84');
assert(rowExtentOf(6) > rowExtentOf(5) && rowExtentOf(5) > rowExtentOf(4), '人数が増えるほど列は広がる');

/** カメラ位置と注視点から、点 p の画面横位置(NDC x)を透視投影で求める */
function projectNdcX(frame, aspect, p) {
  const C = frame.position, L = frame.look;
  const f = [L.x - C.x, L.y - C.y, L.z - C.z];
  const fl = Math.hypot(...f); f[0] /= fl; f[1] /= fl; f[2] /= fl;
  // right = normalize(cross(forward, up(0,1,0)))
  const r = [f[1] * 0 - f[2] * 1, f[2] * 0 - f[0] * 0, f[0] * 1 - f[1] * 0];
  const rl = Math.hypot(...r); r[0] /= rl; r[1] /= rl; r[2] /= rl;
  const v = [p.x - C.x, p.y - C.y, p.z - C.z];
  const dotR = v[0] * r[0] + v[1] * r[1] + v[2] * r[2];
  const dotF = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
  return dotR / (dotF * horizontalTan(aspect));
}

const allyZ = -0.1;
for (const allyCount of [1, 2, 3, 4, 5, 6]) {
  const extent = rowExtentOf(allyCount);
  const spacing = Math.min(1.05, 4.6 / allyCount);
  const rowHalf = ((allyCount - 1) / 2) * spacing;
  // 端のキャラの外側の点: 体の端(0.5)と、釣り竿のような張り出し(0.98)
  const edgePoints = [
    { x: -(rowHalf + 0.5), y: 0.9 }, { x: rowHalf + 0.5, y: 0.9 },
    { x: -(rowHalf + 0.98), y: 1.2 }, { x: rowHalf + 0.98, y: 1.2 },
    { x: -extent, y: 0.9 }, { x: extent, y: 0.9 },
  ];
  for (const aspect of [1.33, 1.6, 1.78, 2.16, 2.22, 4.22]) {
    for (let i = 0; i < allyCount; i++) {
      const allyX = (i - (allyCount - 1) / 2) * spacing;
      for (const enemy of [
        { x: 0, y: 0.8, z: -2.5, h: 1.6, span: 1.8 },    // 通常の敵(中央)
        { x: -1.1, y: 0.8, z: -3.4, h: 1.6, span: 1.8 }, // 複数敵の左を狙う
        { x: 1.1, y: 0.8, z: -3.4, h: 1.6, span: 1.8 },  // 複数敵の右を狙う
        { x: 0, y: 1.2, z: -3.3, h: 2.35, span: 2.15 },  // ボス(カニロード級)
      ]) {
        const frame = frameCommand(allyX, allyZ, enemy.x, enemy.y, enemy.z, enemy.h, enemy.span, extent, aspect);
        for (const p of edgePoints) {
          const ndc = projectNdcX(frame, aspect, { x: p.x, y: p.y, z: allyZ });
          assert(Math.abs(ndc) <= 1.0,
            `味方${allyCount}人 aspect=${aspect} actor=${allyX.toFixed(2)} enemyX=${enemy.x} edgeX=${p.x.toFixed(2)}: 画面内(ndc=${ndc.toFixed(2)})`);
        }
      }
    }
  }
}

// 味方1人・通常の敵では、肩越しの画のまま大きくは変わらない(少しだけ引く)
const ordinary = frameCommand(0, -0.1, 0, 0.8, -2.5, 1.6, 1.8);
assert(ordinary.position.z >= 1.75 && ordinary.position.z <= 2.6, `通常の敵・味方1人では距離が大きく変わらない(z=${ordinary.position.z.toFixed(2)})`);
assert(ordinary.position.x > 0.7, '肩越しの横位置も従来どおり');

/* ---------- 2b. ステージ11の戦闘ライトが「ボスが見える」明るさ ---------- */
function parseTheme(src, stageNo) {
  const tableStart = src.indexOf('const STAGE_SKY_THEMES');
  assert(tableStart >= 0, 'STAGE_SKY_THEMES が見つかる');
  const m = src.slice(tableStart).match(new RegExp(`\\n\\s*${stageNo}:\\s*\\{([^}]*)\\}`));
  assert(m, `ステージ${stageNo}のテーマが見つかる`);
  const body = m[1];
  const get = (key) => {
    const mm = body.match(new RegExp(`${key}:\\s*('([^']*)'|[\\d.]+)`));
    assert(mm, `ステージ${stageNo}の ${key} が見つかる`);
    return mm[2] !== undefined ? mm[2] : Number(mm[1]);
  };
  return {
    skyTop: get('skyTop'), skyHorizon: get('skyHorizon'),
    hemiSky: get('hemiSky'), hemiGround: get('hemiGround'), hemiIntensity: get('hemiIntensity'),
    sunColor: get('sunColor'), sunIntensity: get('sunIntensity'),
    groundOpacity: body.includes('groundOpacity') ? get('groundOpacity') : 0.9,
    fogNear: body.includes('fogNear') ? get('fogNear') : 6,
    fogFar: body.includes('fogFar') ? get('fogFar') : 14,
  };
}
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}
function effectiveLight(theme) {
  return theme.hemiIntensity * luminance(theme.hemiSky) + theme.sunIntensity * luminance(theme.sunColor);
}

const theme11 = parseTheme(sceneSrc, 11);
const theme5 = parseTheme(sceneSrc, 5);
const light11 = effectiveLight(theme11);
const light5 = effectiveLight(theme5);
// 旧仕様は約0.10で、ボスがほぼシルエットでしか見えなかった
assert(light11 >= 0.45, `ステージ11の実効光量が0.45以上(現在 ${light11.toFixed(2)})`);
assert(light11 < light5, `ステージ11はステージ5より暗いまま(11=${light11.toFixed(2)}, 5=${light5.toFixed(2)})`);
// 深淵の個性(漆黒の空・闇の地面)は変えない
assert.strictEqual(theme11.skyTop, '#120a1a', 'ステージ11の空の色は変えない');
assert.strictEqual(theme11.skyHorizon, '#2a1040', 'ステージ11の地平線の色は変えない');
assert.strictEqual(theme11.groundOpacity, 0.15, 'ステージ11の地面の不透明度は変えない');
// 霧: 待機/行動カメラからボスまでの距離(約9〜10)で霧がほぼ効かないこと。
// 既定の霧(6〜14)では約4割がほぼ黒の霧色へ寄り、光を上げてもシルエットに戻っていた。
const fogFactorAt = (theme, dist) => Math.min(1, Math.max(0, (dist - theme.fogNear) / (theme.fogFar - theme.fogNear)));
assert(fogFactorAt(theme11, 10) <= 0.05, `ステージ11は距離10で霧がほぼ効かない(係数 ${fogFactorAt(theme11, 10).toFixed(2)})`);
assert(theme11.fogFar > theme11.fogNear, 'ステージ11の霧は遠景の演出として残る');

console.log('test_battle_visuals_framing: OK');
