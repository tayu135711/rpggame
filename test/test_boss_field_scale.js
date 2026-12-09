/**
 * test/test_boss_field_scale.js — フィールドのボスを大きくする (2026/12/09 追加)
 *
 * 実行方法: node test/test_boss_field_scale.js
 *
 * 背景: 実機スクリーンショットで、フィールドのボスが通常の敵とあまり
 * 変わらない大きさでボスらしく見えなかった。原因は2つ。
 *  (1) 目標身長2.4が主人公(約1.22)の2倍弱で、通常の敵(素の身長1.2〜1.7)と差が小さかった。
 *  (2) spawnBoss の正規化倍率が、毎フレームの updateCharacterPresentation に
 *      enhance 時点の倍率(1)へ戻されていて実効していなかった
 *      (userData.baseScale を入れていなかったため。巨大ボスのおにぎりロードだけ入っていた)。
 *
 * 確認すること:
 * A. 定数: ボス目標身長3.6・横幅上限3.9、守りボス身長3.1・幅3.5。
 * B. 正規化の実走: 本物の THREE と本物のボスモデル(バースデーケーキ王)で、
 *    素の身長1.57が3.6にそろい、baseScale にも倍率が入ること。
 *    横に広いモデルは幅上限で止まること。守りボスは3.1にそろうこと。
 * C. マーカー追従: 「！」が頭の少し上(ワールド0.55)に置かれ、見た目の大きさが
 *    指定ワールドサイズにそろうこと。
 * D. Lv表示: main.ts が labelHeight を読み、ボス・守りボス・ミミック・板チョコ・
 *    おにぎりの亡霊が labelHeight を持つこと。通常の敵は従来通り1.9。
 * E. 通常の敵の大きさ(1.3指定)と戦闘画面のボスの大きさは変えていないこと。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const configSrc = read('js/config.ts');
const mazeSrc = read('js/maze-generate.ts');
const mainSrc = read('js/main.ts');
const stage11Src = read('js/maze-stage11.ts');
const sceneSrc = read('js/battle-scene.ts');
const stage1Src = read('js/models-stage1.ts');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(` [PASS] ${label}`); passed++; }
  else { console.error(` [FAIL] ${label}${detail ? '\n ' + detail : ''}`); failed++; }
}

// ---- 関数の切り出しと型の除去 (他のテストと同じ方式) ----
function extractFn(src, name) {
  const lines = src.split('\n');
  const startIdx = lines.findIndex(l => l.startsWith('function ' + name + '('));
  if (startIdx === -1) return null;
  let depth = 0, endIdx = -1;
  for (let i = startIdx; i < lines.length; i++) {
    for (const ch of lines[i]) { if (ch === '{') depth++; if (ch === '}') depth--; }
    if (depth === 0 && lines[i].includes('}')) { endIdx = i; break; }
  }
  if (endIdx === -1) return null;
  return lines.slice(startIdx, endIdx + 1).join('\n');
}
function stripTypes(code) {
  return code
    .replace(/: \{[^}]*\} \{/g, ' {')
    .replace(/: \{[^}]*\}/g, '')
    .replace(/: any/g, '')
    .replace(/: number/g, '')
    .replace(/: void/g, '');
}

// ================= A. 定数 =================
console.log('== A. 定数 ==');
check('ボスの目標身長は3.6(従来2.4の1.5倍)', /const FIELD_BOSS_TARGET_HEIGHT = 3\.6/.test(configSrc));
check('ボスの横幅上限は3.9', /const FIELD_BOSS_MAX_SPAN = 3\.9/.test(configSrc));
check('守りボスの目標身長は3.1・横幅上限は3.5', /const FIELD_GUARD_TARGET_HEIGHT = 3\.1/.test(configSrc) && /const FIELD_GUARD_MAX_SPAN = 3\.5/.test(configSrc));
check('定数は window にも出ている', configSrc.includes('window.FIELD_BOSS_MAX_SPAN') && configSrc.includes('window.FIELD_GUARD_TARGET_HEIGHT') && configSrc.includes('window.FIELD_GUARD_MAX_SPAN'));

// ================= B. 正規化の実走 =================
console.log('== B. 正規化の実走 ==');
let fns = null;
try {
  const THREE = require(path.join(root, 'js/vendor/three.min.js'));
  const code = [
    stripTypes(extractFn(mazeSrc, 'normalizeFieldBossMesh') || ''),
    stripTypes(extractFn(mazeSrc, 'placeFieldBossMarker') || ''),
    'return { normalizeFieldBossMesh, placeFieldBossMarker };',
  ].join('\n');
  fns = new Function('THREE', code)(THREE);
  fns.THREE = THREE;
} catch (e) {
  check('正規化の関数を切り出して動かせる', false, String(e));
}
if (fns) {
  const THREE = fns.THREE;
  // 本物のボスモデル(バースデーケーキ王)で確認する
  let cake = null;
  try {
    const buildCakeKing = new Function('THREE', extractFn(stage1Src, 'buildCakeKing') + '; return buildCakeKing;')(THREE);
    cake = buildCakeKing();
  } catch (e) {
    check('バースデーケーキ王のモデルを組み立てられる', false, String(e));
  }
  if (cake) {
    const rawBounds = new THREE.Box3().setFromObject(cake);
    const rawHeight = rawBounds.max.y - rawBounds.min.y;
    check('素の身長は約1.57(変更前の実効身長)', Math.abs(rawHeight - 1.57) < 0.05, `rawHeight=${rawHeight}`);
    const normalized = fns.normalizeFieldBossMesh(cake, 3.6, 3.9);
    check('ボスの身長が3.6にそろう', Math.abs(normalized.height - 3.6) < 0.02, `height=${normalized.height}`);
    check('倍率は約2.29倍(3.6÷1.57)', Math.abs(normalized.scale - 3.6 / rawHeight) < 0.02, `scale=${normalized.scale}`);
    check('userData.baseScale にも倍率が入る(表示に消されない)', cake.userData.baseScale === normalized.scale);
    check('メッシュの倍率も同じ値', cake.scale.x === normalized.scale);
    check('変更前の実効身長(素の身長)から2倍以上大きくなる', normalized.height / rawHeight >= 2.0, `ratio=${normalized.height / rawHeight}`);
  }
  // 横に広いモデルは幅上限で止まる
  {
    const wide = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.0, 1.0));
    body.position.y = 0.5;
    wide.add(body);
    const normalized = fns.normalizeFieldBossMesh(wide, 3.6, 3.9);
    check('横に広いモデルは幅上限3.9で止まる(倍率0.975)', Math.abs(normalized.scale - 3.9 / 4.0) < 0.01, `scale=${normalized.scale}`);
    check('幅で止まったモデルの身長は目標より低い', normalized.height < 3.6, `height=${normalized.height}`);
  }
  // 守りボスは3.1にそろう
  {
    const guard = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.5, 1.2));
    body.position.y = 0.75;
    guard.add(body);
    const normalized = fns.normalizeFieldBossMesh(guard, 3.1, 3.5);
    check('守りボスの身長が3.1にそろう', Math.abs(normalized.height - 3.1) < 0.02, `height=${normalized.height}`);
    check('守りボスの横幅は1マス(4)未満に収まる', 1.2 * normalized.scale < 4, `span=${1.2 * normalized.scale}`);
  }
  // 壊れたモデルでも落ちない
  {
    const empty = new THREE.Group();
    const normalized = fns.normalizeFieldBossMesh(empty, 3.6, 3.9);
    check('空のモデルでも落ちず既定倍率になる', normalized.scale === 2.0 && empty.userData.baseScale === 2.0);
  }

  // ================= C. マーカー追従 =================
  console.log('== C. マーカー追従 ==');
  {
    const marker = { position: { y: 0 }, scale: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } } };
    // 素の頭 topY=1.57、倍率2.293 のボス
    fns.placeFieldBossMarker(marker, 1.57, 2.293, 2.3);
    const worldY = marker.position.y * 2.293;
    const worldSize = marker.scale.x * 2.293;
    check('マーカーは頭の少し上(ワールドで頭+0.55)に置かれる', Math.abs(worldY - (1.57 * 2.293 + 0.55)) < 0.02, `worldY=${worldY}`);
    check('マーカーの見た目の大きさは指定ワールドサイズ(2.3)にそろう', Math.abs(worldSize - 2.3) < 0.02, `worldSize=${worldSize}`);
  }
}

// ================= D. Lv表示の追従 =================
console.log('== D. Lv表示の追従 ==');
check('main.ts のLv表示は labelHeight を読む(無ければ従来通り1.9)',
  mainSrc.includes("typeof e.labelHeight === 'number'") && mainSrc.includes(': 1.9;'));
check('ステージボスは labelHeight を持つ', /labelHeight: fieldBossNormalized\.height \+ 0\.5/.test(mazeSrc));
check('守りボス(standGuard)は labelHeight を持つ', /labelHeight: guardLabelHeight/.test(mazeSrc));
check('ミミック・板チョコは labelHeight を持つ', /labelHeight: mimicNormalized\.height \+ 0\.5/.test(mazeSrc) && /labelHeight: chocoNormalized\.height \+ 0\.5/.test(mazeSrc));
check('おにぎりの亡霊は labelHeight を持つ', /labelHeight: chaseLabelHeight/.test(stage11Src));
check('「！」マーカーはボス・守りボスで頭の上へ置き直される',
  /placeFieldBossMarker\(marker, fieldBossNormalized\.topY, fieldBossNormalized\.scale, 2\.3\)/.test(mazeSrc)
  && /placeFieldBossMarker\(marker, guardMarkerPlace\.topY, guardMarkerPlace\.scale, 2\.0\)/.test(mazeSrc));

// ================= E. 変えていないもの =================
console.log('== E. 変えていないもの ==');
check('通常の敵の倍率指定(1.3)はそのまま', (mazeSrc.match(/mesh\.scale\.set\(1\.3, 1\.3, 1\.3\)/g) || []).length >= 1
  && /if \(standGuard\) \{[\s\S]*?\} else \{\s*mesh\.scale\.set\(1\.3, 1\.3, 1\.3\);/.test(mazeSrc));
check('戦闘画面のボスの目標身長(2.35)はそのまま', /e\.isBoss \? 2\.35/.test(sceneSrc));
check('エンカウント距離は変えていない', mainSrc.includes('distToPlayer < ENCOUNTER_DIST'));
check('ボスの強さの倍率(BOSS_SCALE_MULT等)は変えていない', /const BOSS_SCALE_MULT = 2\.3/.test(configSrc));
check('おにぎりロードの巨大化は戦闘側の定数のまま', /ONIGIRI_LORD_GIANT_HEIGHT/.test(mazeSrc) && /const ONIGIRI_LORD_GIANT_HEIGHT = 4\.3/.test(sceneSrc));

console.log(`\nPassed: ${passed}, Failed: ${failed}`);
process.exit(failed ? 1 : 0);
