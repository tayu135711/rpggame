/**
 * test/test_choco_bar.js — 板チョコ (2026/12/03 zip dq 追加)
 * 壁から飛び出す敵がミミックから板チョコになった。
 *  ・モデル buildChocoBar: チョコの板(区切り2列×3段・目・口)。目・口は前面の表面より前に出す。
 *  ・ENEMY_TYPES: 板チョコを追加(末尾・idx 67)。捕獲できる(図鑑に載る)。
 *  ・出現 spawnChocoBar: こうげきはミミックと同じ、HPはミミック式の0.7倍
 *    (2026/12/14 硬さ調整 getChocoBarStatsForStage)。守りボス・壁の敵。
 *  ・仲間まわり: 鮮度・食中毒カテゴリ・栄養・仲間のとくぎ・ホームステージ・手足なし。
 * 実行方法: node test/test_choco_bar.js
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

const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');
const typesSrc = fs.readFileSync(path.join(root, 'js', 'models-enemy-types.ts'), 'utf8').replace(/\r\n/g, '\n');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8').replace(/\r\n/g, '\n');
const freshnessSrc = fs.readFileSync(path.join(root, 'js', 'freshness.ts'), 'utf8').replace(/\r\n/g, '\n');
const stomachSrc = fs.readFileSync(path.join(root, 'js', 'stomach.ts'), 'utf8').replace(/\r\n/g, '\n');
const sceneSrc = fs.readFileSync(path.join(root, 'js', 'battle-scene.ts'), 'utf8').replace(/\r\n/g, '\n');
const modelSrc = fs.readFileSync(path.join(root, 'js', 'models-stage12.ts'), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8').replace(/\r\n/g, '\n');
const commandsSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8').replace(/\r\n/g, '\n');

// 関数の抜き出し。シグネチャ行の最後の `{` が本体の開き(戻り値の型に `{` がある関数でも大丈夫)。
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  const openIdx = lines[start].lastIndexOf('{');
  if (openIdx < 0) return null;
  let depth = 0;
  let end = start;
  for (let i = start; i < lines.length; i++) {
    const line = (i === start) ? lines[i].slice(openIdx) : lines[i];
    for (const ch of line) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

/* ---------- vm (本物の THREE でモデルを組み立てる) ---------- */
const ctx = vm.createContext({ console, performance, setTimeout, Math });
ctx.window = ctx;
ctx.self = ctx;
ctx.globalThis = ctx;
vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), ctx);
function loadCode(code, filename) {
  const out = transformSync(path.join(root, filename), code);
  if (out.errors.length) throw new Error(out.errors.map((e) => e.message).join('\n'));
  vm.runInContext(out.code, ctx, { filename });
}

console.log('== 板チョコ ==');

// ---------- A. モデル buildChocoBar ----------
console.log('-- モデル --');
{
  const fn = extractFunction(modelSrc, 'function buildChocoBar');
  check('モデル: buildChocoBar が models-stage12.ts にある', !!fn);
  loadCode(fn, 'js/models-stage12.ts');
  const g = ctx.buildChocoBar();
  const meshes = [];
  g.traverse((o) => { if (o.geometry) meshes.push(o); });
  const boxes = meshes.filter((m) => m.geometry.type === 'BoxGeometry');
  const spheres = meshes.filter((m) => m.geometry.type === 'SphereGeometry');
  const slab = boxes.find((m) => m.geometry.parameters.width === 1.1 && m.geometry.parameters.height === 1.4 && m.geometry.parameters.depth === 0.32);
  check('モデル: 板本体がある(幅1.1・高さ1.4・厚さ0.32)', !!slab && Math.abs(slab.position.y - 0.7) < 0.001);
  const segs = boxes.filter((m) => m.geometry.parameters.width === 0.44 && m.geometry.parameters.height === 0.34 && m.geometry.parameters.depth === 0.06);
  check('モデル: 区切りのかけらが6つ(2列×3段)', segs.length === 6
    && segs.filter((m) => Math.abs(m.position.x + 0.26) < 0.001).length === 3
    && segs.filter((m) => Math.abs(m.position.x - 0.26) < 0.001).length === 3
    && segs.every((m) => Math.abs(m.position.z - 0.19) < 0.001));
  const eyes = spheres.filter((m) => Math.abs(m.geometry.parameters.radius - 0.09) < 0.001);
  const pupils = spheres.filter((m) => Math.abs(m.geometry.parameters.radius - 0.045) < 0.001);
  check('モデル: 目が2つ(白目)・瞳が2つある', eyes.length === 2 && pupils.length === 2);
  check('モデル: 瞳は白目より前に出ている', pupils.every((p) => eyes.some((e) => Math.abs(e.position.x - p.position.x) < 0.001 && p.position.z > e.position.z)));
  const mouth = boxes.find((m) => m.geometry.parameters.width === 0.3 && m.geometry.parameters.height === 0.06);
  check('モデル: 口がある', !!mouth);
  // 顔のパーツが板の前面(0.16)より前に出ている(埋もれていない)
  const frontZ = (m) => {
    if (m.geometry.type === 'BoxGeometry') return m.position.z + m.geometry.parameters.depth / 2;
    if (m.geometry.type === 'SphereGeometry') return m.position.z + m.geometry.parameters.radius;
    return -999;
  };
  check('モデル: 目・口・区切りは板の前面より前に出ている(埋もれていない)',
    meshes.filter((m) => m !== slab).every((m) => frontZ(m) > 0.16));
  const bounds = new ctx.THREE.Box3().setFromObject(g);
  check('モデル: 全体の高さは約1.4(地面に立っている)', Math.abs((bounds.max.y - bounds.min.y) - 1.4) < 0.05 && Math.abs(bounds.min.y) < 0.05);
}

// ---------- B. ENEMY_TYPES の登録 ----------
console.log('-- 図鑑登録(ENEMY_TYPES) --');
{
  check('登録: ENEMY_TYPES に板チョコがある', typesSrc.includes("name: '板チョコ'"));
  const entryStart = typesSrc.indexOf("name: '板チョコ'");
  const entryEnd = typesSrc.indexOf('},', entryStart);
  const entry = typesSrc.slice(entryStart, entryEnd);
  check('登録: 末尾に追加されている(ムキムキマンの後ろ・idx 67)', typesSrc.indexOf("'ムキムキマン'") < entryStart);
  check('登録: モデルは buildChocoBar', entry.includes('build: buildChocoBar'));
  check('登録: 闇属性', entry.includes("element: 'dark'"));
  check('登録: 捕獲できる(uncatchable が無い)', !entry.includes('uncatchable'));
  check('登録: 捕獲しやすさはふつう(catchMod 1.0)', entry.includes('catchMod: 1.0'));
  check('登録: 仲間になったときの基準値がある(baseHp 60・captureBaseHp 70・atk 9)', entry.includes('baseHp: 60') && entry.includes('captureBaseHp: 70') && entry.includes('atk: 9'));
  check('登録: 通常攻撃名はチョコパンチ', entry.includes("moveName: 'チョコパンチ'"));
  check('登録: 進化はしない(evolvedName が無い)', !entry.includes('evolvedName'));
}

// ---------- C. 出現 spawnChocoBar ----------
console.log('-- 出現 --');
{
  check('出現: spawnChocoBar が maze-generate.ts にある', /function spawnChocoBar\(x: number, z: number\)/.test(mazeSrc));
  // 2026/12/13 変更: 出現位置は壁の面からプレイヤー側へずらす(自分の壁に引っかからないため)
  check('出現: 壁の飛び出しは spawnChocoBar を呼ぶ', mazeSrc.includes('spawnChocoBar(sx, sz)'));
  check('出現: 壁の飛び出しはもう spawnMimic を呼ばない', !mazeSrc.includes('spawnMimic(m.x, m.z)'));
  check('出現: ミミックと同じ強さの式を使う(getMimicStatsForStage)', /function spawnChocoBar[\s\S]*?getMimicStatsForStage\(currentStageNo\)/.test(mazeSrc));
  // 2026/12/14 硬さ調整: HPはミミック式の0.7倍、報酬基準はミミック式のまま
  check('出現: 板チョコ専用の式を使う(getChocoBarStatsForStage)', /function spawnChocoBar[\s\S]*?getChocoBarStatsForStage\(currentStageNo\)/.test(mazeSrc));
  check('出現: 経験値・コイン基準はミミック式HPで固定(rewardBaseHp)', mazeSrc.includes('rewardBaseHp: mimicStats.rewardHp'));
  check('出現: ENEMY_TYPES から板チョコを引く', mazeSrc.includes("ENEMY_TYPES.find((t: any) => t && t.name === '板チョコ')"));
  check('出現: 守りボス(isGuardBoss)で壁の敵(isChocoBar)', /function spawnChocoBar[\s\S]*?isGuardBoss: true, isChocoBar: true/.test(mazeSrc));
  // 2026/12/13 変更: 即戦闘ではなく追ってくる形になったため文言も追跡に合わせた
  check('出現: 飛び出すときのトーストが板チョコ＋追跡', mazeSrc.includes('かべに化けた 板チョコが 追ってくる！'));
  check('出現: 倒したときのトーストが板チョコ＋抜け道', mazeSrc.includes('板チョコを たおした！ 抜け道が ひらけた！'));
}

// ---------- D. 出現の実行テスト(vm) ----------
console.log('-- 出現の実行 --');
{
  const spawnFn = extractFunction(mazeSrc, 'function spawnChocoBar');
  check('実行: spawnChocoBar を抜き出せた', !!spawnFn);
  const sceneAdds = [];
  ctx.scene = { add(m) { sceneAdds.push(m); } };
  ctx.getCharacterAccentColor = () => 0xff617a;
  ctx.enhanceCharacterModel = () => {};
  ctx.applyFieldLimbPolicy = () => {};
  ctx.buildEnemyAlertMarker = () => { const g = new ctx.THREE.Group(); g.visible = true; return g; };
  ctx.rollDisplayLevelForStage = () => 1;
  // getMimicStatsForStage の帯基準(HP=帯中央値×3、こうげき=帯最大×1.6)をステージ2で再現する
  // ステージ2の帯: HP出現値 75/84/87 の中央値84×3=252、こうげき最大11×1.6=18
  ctx.getMimicStatsForStage = () => ({ hp: 252, atk: 18, rewardHp: 252 });
  // 2026/12/14 硬さ調整: HPだけ0.7倍(252→176)、こうげきは同じ
  ctx.getChocoBarStatsForStage = () => ({ hp: 176, atk: 18 });
  ctx.ENEMY_TYPES = [{
    name: '板チョコ', color: 0x6b3a1f, build: ctx.buildChocoBar, baseHp: 60, captureBaseHp: 54, atk: 9,
    catchMod: 1.0, element: 'dark', fleeResistance: 0.3, moveName: 'チョコパンチ',
  }];
  ctx.enemies = [];
  ctx.currentStageNo = 2;
  // 2026/12/09 追加: 守りボスの大きさ正規化の助け関数も一緒に読み込む
  loadCode(extractFunction(mazeSrc, 'function normalizeFieldBossMesh'), 'js/maze-generate.ts');
  loadCode(extractFunction(mazeSrc, 'function placeFieldBossMarker'), 'js/maze-generate.ts');
  loadCode(spawnFn, 'js/maze-generate.ts');
  ctx.spawnChocoBar(0, 0);
  const e = ctx.enemies[0];
  check('実行: 板チョコが1体出る', ctx.enemies.length === 1 && e && e.type.name === '板チョコ');
  check('実行: ステージ2はHP176(ミミック252の0.7倍)・こうげき18', e && e.hp === 176 && e.maxHp === 176 && e.type.atk === 18);
  check('実行: 経験値・コイン基準はミミック式の252のまま', e && e.type.rewardBaseHp === 252);
  check('実行: 守りボス(isGuardBoss)で壁の敵(isChocoBar)', e && e.isGuardBoss === true && e.isChocoBar === true);
  check('実行: 捕獲できる(uncatchable が無い)', e && !e.type.uncatchable);
  check('実行: 闇属性・捕獲しやすさ1.0', e && e.type.element === 'dark' && e.type.catchMod === 1.0);
  check('実行: モデルは板チョコ(板＋区切り＋目＋口)', e && e.mesh && e.mesh.children.length >= 12);
  check('実行: 頭上にマーカーが付いている', e && e.mesh.children.some((c) => c.visible === true));
  // 予備の型: ENEMY_TYPES に無くても出る(捕獲できる)
  ctx.ENEMY_TYPES = [];
  ctx.enemies = [];
  ctx.spawnChocoBar(5, 5);
  const e2 = ctx.enemies[0];
  check('実行: ENEMY_TYPES に無くても板チョコが出る(予備の型)', e2 && e2.type.name === '板チョコ' && !e2.type.uncatchable);
}

// ---------- E. 仲間まわりの表 ----------
console.log('-- 仲間まわりの表 --');
{
  check('鮮度: FRESHNESS_TABLE に板チョコがある(賞味期限タイプ)', /'板チョコ':\s*\{\s*deadlineType: 'best'/.test(configSrc));
  check('仲間のとくぎ: ALLY_SKILL_PROFILES に背水チョコレートパンチがある', /'板チョコ':\s*\{\s*role: 'attack', name: '背水チョコレートパンチ', desperate: true, mpCost: 7/.test(configSrc));
  check('ホームステージ: 図鑑の出現ステージは2', /67: 2/.test(configSrc));
  check('食中毒カテゴリ: 板チョコは乳製品', freshnessSrc.includes("'板チョコ': FOOD_CATEGORY.DAIRY"));
  check('栄養: 板チョコを食べると脂質', stomachSrc.includes("'板チョコ': 'fat'"));
  check('弱点: 乳製品なので弱点はタンパク質(チョコドロップと同じ)', stomachSrc.includes("dairy:   { nutrient: 'protein'"));
  check('手足: 板チョコは手足なし(limbPolicyFor)', /\|板チョコ\|/.test(sceneSrc) && /おこげ龍\|ロックチョコゴーレム\|もち兵隊\/\.test\(n\)\) return 'none'/.test(sceneSrc));
}

// ---------- F. 図鑑の流れ ----------
console.log('-- 図鑑の流れ --');
{
  check('図鑑: 戦闘で出会うと発見登録される(markMonsterDiscovered)', uiSrc.includes('markMonsterDiscovered(e.type.name)'));
  // 2026/12/11 統一: EXボス捕獲は素の種族名で登録するため capturedType 経由になった(通常捕獲は e.type と同じ)
  check('図鑑: 捕獲すると捕獲登録される(markMonsterCaught)', commandsSrc.includes('markMonsterCaught(capturedType.name)'));
  check('図鑑: 図鑑の一覧は ENEMY_TYPES から作る(板チョコが載る)', fs.readFileSync(path.join(root, 'js', 'island-dex.ts'), 'utf8').includes('ENEMY_TYPES.map((type, idx)'));
}

// ---------- G. 手足の方針(実行) ----------
console.log('-- 手足の方針(実行) --');
{
  const fn = extractFunction(sceneSrc, 'function limbPolicyFor');
  check('手足: limbPolicyFor を抜き出せた', !!fn);
  loadCode(fn, 'js/battle-scene.ts');
  check('手足: 板チョコは手足なし', ctx.limbPolicyFor('板チョコ') === 'none');
  check('手足: ミミックは今まで通り手足あり(both)', ctx.limbPolicyFor('ミミック') === 'both');
  check('手足: いくらの大群は今まで通り手足なし', ctx.limbPolicyFor('いくらの大群') === 'none');
}

console.log(`板チョコテスト: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
