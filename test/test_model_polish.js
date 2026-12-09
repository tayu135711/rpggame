/*
  キャラのモデルの作り込みテスト (2026/12/03 追加 dg)
   ・たい焼き忍者・大福おばけ・みたらし団子三兄弟の作り込み(焼き目・桜の葉・色分けなど)
   ・大福おばけの目・口と団子の進化形のゴマが体の表面から出ていること(埋もれていないこと)
   ・手足の分別ルール(limbPolicyFor)の分類
   ・モデル内蔵の手足(大福おばけの腕など)に ensureModelArmNodes が重ねて手足を付けないこと
   ・必殺技の間だけ常駐の武器を隠す・戻すこと(剣が2本に見えないこと)
   ・フィールド・図鑑でも手足の方針を適用すること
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

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  // 関数の本体の開き波かっこは、引数リストの閉じかっこより後にある。
  // 引数の型にある `{ name: string }` などは本体の開きではないので、かっこの深さも見る。
  let depth = 0;
  let parens = 0;
  let seenBodyOpen = false;
  let end = start;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    for (const ch of line) {
      if (ch === '(') parens++;
      else if (ch === ')') parens--;
      else if (ch === '{') {
        if (!seenBodyOpen && parens === 0) { seenBodyOpen = true; depth = 1; }
        else if (seenBodyOpen) depth++;
      } else if (ch === '}') {
        if (seenBodyOpen) depth--;
      }
    }
    if (seenBodyOpen && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

/* ---------- vm の用意(本物の THREE でモデルを組み立てる) ---------- */
const ctx = vm.createContext({ console, performance, setTimeout, Math });
ctx.window = ctx;
ctx.self = ctx;
ctx.globalThis = ctx;
vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), ctx);
function loadFile(f) {
  const code = transformSync(path.join(root, f), fs.readFileSync(path.join(root, f), 'utf8'));
  if (code.errors.length) throw new Error(code.errors.map((e) => e.message).join('\n'));
  vm.runInContext(code.code, ctx, { filename: f });
}
loadFile('js/models-common.ts');
loadFile('js/models-stage2-3.ts');
loadFile('js/models-stage9.ts');
loadFile('js/models-stage14-16.ts');

function runJsIn(code, file, ret) {
  const js = transformSync(path.join(root, 'js', file), code).code;
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

function countPolishParts(model, tag) {
  let n = 0;
  model.traverse((o) => { if (o.userData && o.userData.polishPart === tag) n++; });
  return n;
}

/* ---------- 1) たい焼き忍者の作り込み ---------- */
console.log('--- 1) たい焼き忍者の作り込み ---');
{
  const taiyaki = ctx.buildTaiyakiNinja();
  check('たい焼き忍者に焼き目の格子がある(前後8本)', countPolishParts(taiyaki, 'taiyaki-grill') === 8);
  check('たい焼き忍者に口がある', countPolishParts(taiyaki, 'taiyaki-mouth') === 1);
  check('たい焼き忍者に腹びれが2枚ある', countPolishParts(taiyaki, 'taiyaki-fin') === 2);
  const evo = ctx.buildTaiyakiNinjaEvolved();
  check('特上たい焼き忍者は作り込みを引き継ぐ(格子・口・腹びれ)',
    countPolishParts(evo, 'taiyaki-grill') === 8
    && countPolishParts(evo, 'taiyaki-mouth') === 1
    && countPolishParts(evo, 'taiyaki-fin') === 2);
  check('特上たい焼き忍者に金の手裏剣がある', countPolishParts(evo, 'taiyaki-gold-shuriken') === 1);
}

/* ---------- 2) 大福おばけの作り込み ---------- */
console.log('--- 2) 大福おばけの作り込み ---');
{
  const daifuku = ctx.buildDaifukuGhost();
  check('大福おばけに桜の葉がある', countPolishParts(daifuku, 'daifuku-leaf') === 1);
  check('大福おばけにほっぺがある(2つ)', countPolishParts(daifuku, 'daifuku-cheek') === 2);
  check('大福おばけにもちのしわがある', countPolishParts(daifuku, 'daifuku-fold') === 1);
  check('大福おばけにきなこ粉が10個ある', countPolishParts(daifuku, 'daifuku-kinako') === 10);
  // 2026/12/09 変更: 丸い球状のキャラは手足なし(ユーザー指示)。内蔵の腕は外した。
  check('大福おばけに内蔵の腕が無い(丸い球状は手足なし)',
    !daifuku.userData.armL && !daifuku.userData.armR);
  const evo = ctx.buildDaifukuGhostEvolved();
  check('黒蜜大福おばけは作り込みを引き継ぐ(桜の葉・ほっぺ・しわ)',
    countPolishParts(evo, 'daifuku-leaf') === 1
    && countPolishParts(evo, 'daifuku-cheek') === 2
    && countPolishParts(evo, 'daifuku-fold') === 1);
  check('黒蜜大福おばけに金粉がある(4つ)', countPolishParts(evo, 'daifuku-gold-powder') === 4);

  // 目・口が体の表面から出ていること(楕円体: 中心(0,0.55,0)、半径(0.609,0.551,0.609))。
  // 以前は目が z=0.52・口が z=0.54 で、体の表面(約0.59)より内側にあって見えなかった。
  const normDist = (p) => {
    const dx = p.x / 0.609, dy = (p.y - 0.55) / 0.551, dz = p.z / 0.609;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  };
  let eyesVisible = true, eyesFound = 0;
  daifuku.traverse((o) => {
    if (o.isMesh && Math.abs(o.position.y - 0.58) < 0.01 && Math.abs(Math.abs(o.position.x) - 0.15) < 0.01) {
      eyesFound++;
      if (normDist(o.position) + 0.045 / 0.609 < 1) eyesVisible = false;
    }
  });
  check('大福おばけの目が2つあり、体の表面から出ている(埋もれていない)',
    eyesFound === 2 && eyesVisible);
  let mouthVisible = false;
  daifuku.traverse((o) => {
    if (o.isMesh && o.geometry && o.geometry.type === 'TorusGeometry'
      && Math.abs(o.geometry.parameters.radius - 0.06) < 0.001) {
      if (normDist(o.position) > 1) mouthVisible = true;
    }
  });
  check('大福おばけの口が体の表面から出ている(埋もれていない)', mouthVisible);
}

/* ---------- 3) みたらし団子三兄弟の作り込み ---------- */
console.log('--- 3) みたらし団子三兄弟の作り込み ---');
{
  const dango = ctx.buildMitarashiDangoTrio();
  check('みたらし団子三兄弟の団子が3つある', countPolishParts(dango, 'dango-ball') === 3);
  const ballColors = new Set();
  dango.traverse((o) => {
    if (o.userData && o.userData.polishPart === 'dango-ball') ballColors.add(o.material.color.getHex());
  });
  check('みたらし団子三兄弟の団子の色が3色に分かれている', ballColors.size === 3);
  check('みたらし団子三兄弟にタレの垂れがある', countPolishParts(dango, 'dango-drip') === 1);
  check('みたらし団子三兄弟の串の先がとがっている', countPolishParts(dango, 'dango-skewer-tip') === 1);
  const evo = ctx.buildMitarashiDangoTrioEvolved();
  check('団子の進化形は作り込みを引き継ぐ(団子3つ・タレの垂れ・串の先)',
    countPolishParts(evo, 'dango-ball') === 3
    && countPolishParts(evo, 'dango-drip') === 1
    && countPolishParts(evo, 'dango-skewer-tip') === 1);
  check('団子の進化形にゴマが12個ある', countPolishParts(evo, 'dango-sesame') === 12);
  check('団子の進化形に桜の花がある(花びら5枚)', countPolishParts(evo, 'dango-blossom') === 5);
  // ゴマが団子の表面から出ていること(以前は中心から0.28の位置で、団子(半径0.32)の中に埋もれていた)。
  let sesameVisible = true;
  evo.traverse((o) => {
    if (o.userData && o.userData.polishPart === 'dango-sesame') {
      const cy = [0.32, 0.72, 1.12].reduce((best, y) =>
        (Math.abs(o.position.y - y) < Math.abs(o.position.y - best) ? y : best), 0.32);
      const dist = Math.sqrt(o.position.x * o.position.x
        + (o.position.y - cy) * (o.position.y - cy) + o.position.z * o.position.z);
      if (dist + 0.018 < 0.32) sesameVisible = false;
    }
  });
  check('団子の進化形のゴマが団子の表面から出ている(埋もれていない)', sesameVisible);
}

/* ---------- 4) 手足の分別ルール ---------- */
console.log('--- 4) 手足の分別ルール ---');
{
  const sceneSrc = fs.readFileSync(path.join(root, 'js/battle-scene.ts'), 'utf8');
  const limbFn = extractFunction(sceneSrc, 'function limbPolicyFor');
  check('limbPolicyFor がある', !!limbFn);
  const limbPolicyFor = runJsIn(limbFn, 'battle-scene.ts', 'limbPolicyFor');
  check('いくらは手足なし(絶対)', limbPolicyFor('いくらの大群') === 'none');
  check('金いくらの大群も手足なし(進化形も同じ)', limbPolicyFor('金いくらの大群') === 'none');
  check('うに大王は手足なし', limbPolicyFor('うに大王') === 'none');
  check('ドーナツリングは手足なし', limbPolicyFor('ドーナツリング') === 'none');
  check('みたらし団子は手足なし', limbPolicyFor('みたらし団子三兄弟') === 'none');
  check('分身は手足なし', limbPolicyFor('水しぶきの分身') === 'none');
  check('するめんは手足なし(触手が脚がわり)', limbPolicyFor('するめん') === 'none');
  // 2026/12/09 変更: 丸い球状のキャラは手足なし(ユーザー指示)
  check('大福おばけは手足なし(丸い球状)', limbPolicyFor('大福おばけ') === 'none');
  check('いちごスライムは手足なし(スライムの玉)', limbPolicyFor('いちごスライム') === 'none');
  check('ぶどう妖精トリオは手足なし(ぶどうの玉。羽は残る)', limbPolicyFor('ぶどう妖精トリオ') === 'none');
  check('チョコドロップは手足なし(丸い球状)', limbPolicyFor('チョコドロップ') === 'none');
  check('もりのぬしは手足なし(丸い球状)', limbPolicyFor('もりのぬし') === 'none');
  check('海の精霊は腕だけ(精霊)', limbPolicyFor('海の精霊') === 'arms');
  check('たい焼き忍者は腕と脚(忍者)', limbPolicyFor('たい焼き忍者') === 'both');
  check('羊羹将軍は腕と脚(将軍)', limbPolicyFor('羊羹将軍') === 'both');
  check('カニマンは腕と脚', limbPolicyFor('カニマン') === 'both');
}

/* ---------- 5) 内蔵の手足に重ねて付けない ---------- */
console.log('--- 5) 内蔵の手足に重ねて付けない ---');
{
  const sceneSrc = fs.readFileSync(path.join(root, 'js/battle-scene.ts'), 'utf8');
  const depSigs = ['function limbPolicyFor', 'function extractModelTintColor',
    'function buildMiniWeaponMesh', 'function buildMiniSwordMesh', 'function buildMiniHammerMesh',
    'function buildMiniSpearMesh', 'function buildMiniStaffMesh', 'function buildMiniScissorsMesh',
    'function ensureModelArmNodes'];
  const depFns = depSigs.map((sig) => extractFunction(sceneSrc, sig));
  check('ensureModelArmNodes と依存する関数が全部ある', depFns.every(Boolean));
  const ensureModelArmNodes = runJsIn(depFns.join('\n'), 'battle-scene.ts', 'ensureModelArmNodes');

  const daifuku = ctx.buildDaifukuGhost();
  const beforeD = daifuku.children.length;
  ensureModelArmNodes(daifuku, { name: '大福おばけ' });
  // 2026/12/09 変更: 大福おばけは手足なし方針のため、後付けの手足も付かない
  check('大福おばけには手足が後付けされない(丸い球状は手足なし)',
    daifuku.children.length === beforeD);
  check('大福おばけの userData.armL/armR は未設定のまま',
    !daifuku.userData.armL && !daifuku.userData.armR);

  const taiyaki = ctx.buildTaiyakiNinja();
  const beforeT = taiyaki.children.length;
  ensureModelArmNodes(taiyaki, { name: 'たい焼き忍者' });
  check('たい焼き忍者に腕2・脚2が付く', taiyaki.children.length === beforeT + 4);
  check('たい焼き忍者の userData に armL/armR/legL/legR が付く',
    !!taiyaki.userData.armL && !!taiyaki.userData.armR
    && !!taiyaki.userData.legL && !!taiyaki.userData.legR);

  const pineapple = ctx.buildPineappleWarrior();
  const beforeP = pineapple.children.length;
  ensureModelArmNodes(pineapple, { name: 'パイナップル鎧武者' });
  check('パイナップル鎧武者は脚が内蔵なので腕だけ2本付く',
    pineapple.children.length === beforeP + 2);
  check('パイナップル鎧武者の脚は内蔵のまま(付け直さない)',
    !!pineapple.userData.legL && !!pineapple.userData.legR);

  const melon = ctx.buildMelonGeneral();
  const beforeM = melon.children.length;
  ensureModelArmNodes(melon, { name: 'マスクメロン将軍' });
  check('マスクメロン将軍は脚が内蔵なので腕だけ2本付く',
    melon.children.length === beforeM + 2);

  const guard = ctx.buildCrabGuardOne();
  const beforeG = guard.children.length;
  ensureModelArmNodes(guard, { name: 'カニ衛兵隊長・壱' });
  check('カニ衛兵隊長は脚が内蔵なので腕だけ2本付く',
    guard.children.length === beforeG + 2);
  check('カニ衛兵隊長の脚が userData に登録されている',
    !!guard.userData.legL && !!guard.userData.legR);

  const lord = ctx.buildCrabLord();
  check('カニロードの脚が userData に登録されている',
    !!lord.userData.legL && !!lord.userData.legR);

  const surumen = ctx.buildSurumen();
  const beforeS = surumen.children.length;
  ensureModelArmNodes(surumen, { name: 'するめん' });
  check('するめんは触手が脚がわりなので何も付かない',
    surumen.children.length === beforeS);
}

/* ---------- 6) 必殺技の間だけ常駐の武器を隠す ---------- */
console.log('--- 6) 必殺技の間だけ常駐の武器を隠す ---');
{
  const effectsSrc = fs.readFileSync(path.join(root, 'js/battle-effects.ts'), 'utf8');
  const hideFn = extractFunction(effectsSrc, 'function hideHeldWeaponForUltimate');
  const restoreFn = extractFunction(effectsSrc, 'function restoreHeldWeaponAfterUltimate');
  check('武器を隠す・戻す関数がある', !!hideFn && !!restoreFn);
  const hide = runJsIn(hideFn, 'battle-effects.ts', 'hideHeldWeaponForUltimate');
  const restore = runJsIn(restoreFn, 'battle-effects.ts', 'restoreHeldWeaponAfterUltimate');

  const weapon = { visible: true };
  const mesh = { userData: { weaponMesh: weapon } };
  hide(mesh);
  check('必殺技の間は常駐の武器が隠れる', weapon.visible === false);
  restore(mesh);
  check('必殺技が終わったら常駐の武器が戻る', weapon.visible === true);
  hide(mesh); hide(mesh);
  restore(mesh);
  check('必殺技が重なった場合は1回戻してもまだ隠れたまま', weapon.visible === false);
  restore(mesh);
  check('重なった分だけ戻したら見えるようになる', weapon.visible === true);
  const meshNoWeapon = { userData: {} };
  hide(meshNoWeapon);
  restore(meshNoWeapon);
  check('武器を持たないキャラは何もしない(投げない)', true);

  const fxFn = extractFunction(effectsSrc, 'function spawnUltimateWeaponFX');
  check('spawnUltimateWeaponFX が始まりに常駐の武器を隠す',
    !!fxFn && fxFn.includes('hideHeldWeaponForUltimate(mesh)'));
  check('spawnUltimateWeaponFX が終わりに常駐の武器を戻す',
    !!fxFn && fxFn.includes('restoreHeldWeaponAfterUltimate(mesh)'));
}

/* ---------- 7) フィールド・図鑑でも手足の方針を適用する ---------- */
console.log('--- 7) フィールド・図鑑でも手足の方針を適用する ---');
{
  const sceneSrc = fs.readFileSync(path.join(root, 'js/battle-scene.ts'), 'utf8');
  check('limbPolicyFor と ensureModelArmNodes を window に公開している',
    sceneSrc.includes('window.limbPolicyFor = limbPolicyFor')
    && sceneSrc.includes('window.ensureModelArmNodes = ensureModelArmNodes'));

  const mazeSrc = fs.readFileSync(path.join(root, 'js/maze-generate.ts'), 'utf8');
  check('フィールド用の方針適用ヘルパーがある', mazeSrc.includes('function applyFieldLimbPolicy'));
  // 署名は開きかっこまで含める(spawnBossGate / spawnMimicChest に当たらないように)。
  const fieldFns = ['function spawnEnemy(', 'function spawnBoss(', 'function spawnMimic(',
    'function spawnSillyMimic(', 'function spawnTakeoEnemy(', 'function spawnMonsterConvoNPCs('];
  for (const sig of fieldFns) {
    const fn = extractFunction(mazeSrc, sig);
    check(`${sig.replace('function ', '').replace('(', '')} で手足の方針を適用する`,
      !!fn && fn.includes('applyFieldLimbPolicy'));
  }

  const dexSrc = fs.readFileSync(path.join(root, 'js/island-dex.ts'), 'utf8');
  const viewerFn = extractFunction(dexSrc, 'function openDex3DViewer');
  check('図鑑の3Dビューアで手足の方針を適用する',
    !!viewerFn && viewerFn.includes('ensureModelArmNodes'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
