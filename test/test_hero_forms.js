/*
  主人公のすがた Phase 0+1 (2026/12/05) + Phase 2/3 (2026/12/06) + キャラそのもの化 (2026/12/06) の回帰テスト
   ・形態レジストリは4形態 (human/slime/golem/ghost) で、全形態が実装済み。
     不正値が保存されていても生成が人間に落ちる (巻き戻し可能な設計)
   ・2026/12/06 作り直し: モンスター形態は「型+色ちがい」ではなく、そのキャラ
     そのものになれる。色ちがいは廃止し、色表は本人の色1色だけ。どんな
     formColor が保存・指定されても生成は本人の色 (モンスター側の定義と同一)
   ・選択UIの文言はキャラ名そのもの (いちごスライム等)。色の選択肢は出ない
   ・スライムモデルは部品契約 (head/headGroup/heroForm/equipTintMaterials) を満たし、
     手足は持たない。目は暗色の球ペアで、共通基盤のまばたき・表情が付く
   ・ゴーレム (Phase 2) は干し柿ゴーレム転用+太い腕2本。装備は頭○/服○/足△金属バンド
   ・おばけ (Phase 3) は大福おばけ転用+内蔵の腕。浮遊し、装備は頭○/服△色とつや/足×
   ・解放条件は元ネタ連動: いちごスライム/干し柿ゴーレム/大福おばけ (進化形を含む) を仲間にしていると解放
   ・装備ポリシー: スライムは頭=そのまま / 服=体の色・つや変化 / 足=見た目なし (効果は付く)
   ・保存・復元 (色ちがい時代の formColor は読み込みで 0 に寄る)・PvP送受信・導線の配線
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const strip = (file, src) => transformSync(file, src).code;

/* ---- 実コードを three.js ごと vm で評価する ---- */
const context = { console, performance, setTimeout, clearTimeout, Math };
context.window = context;
context.self = context;
context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), context, { filename: 'three' });
vm.runInContext(strip('models-common.ts', read('js/models-common.ts')), context, { filename: 'models-common.ts' });
vm.runInContext(strip('models-trainer.ts', read('js/models-trainer.ts')), context, { filename: 'models-trainer.ts' });
const THREE = context.THREE;

/* ---- 1. 形態レジストリと sanitize ---- */
console.log('\n[1] 形態レジストリと保存値の sanitize');
check('レジストリは4形態 (human/slime/golem/ghost)', context.HERO_FORMS.map(f => f.id).join() === 'human,slime,golem,ghost');
check('全形態が実装済み (Phase 2/3 で golem/ghost を追加)', context.HERO_FORMS.filter(f => f.implemented).map(f => f.id).join() === 'human,slime,golem,ghost');
check('解放条件は元ネタ連動 (slime=いちごスライム, golem=干し柿ゴーレム, ghost=大福おばけ)',
  context.HERO_FORMS.find(f => f.id === 'slime').unlockTypeName === 'いちごスライム'
  && context.HERO_FORMS.find(f => f.id === 'golem').unlockTypeName === '干し柿ゴーレム'
  && context.HERO_FORMS.find(f => f.id === 'ghost').unlockTypeName === '大福おばけ');
check('sanitizeHeroForm: 4形態はそのまま、不正値・旧セーブは human',
  ['human', 'slime', 'golem', 'ghost'].every(v => context.sanitizeHeroForm(v) === v)
  && [undefined, null, '', 'dragon', 0, {}].every(v => context.sanitizeHeroForm(v) === 'human'));
check('選択UIの文言はキャラ名そのもの (〜型ではない)',
  context.HERO_FORMS.find(f => f.id === 'human').label === '主人公'
  && context.HERO_FORMS.find(f => f.id === 'slime').label === 'いちごスライム'
  && context.HERO_FORMS.find(f => f.id === 'golem').label === '干し柿ゴーレム'
  && context.HERO_FORMS.find(f => f.id === 'ghost').label === '大福おばけ');
check('色表は本人の色1色だけ (色ちがい廃止)。色はモンスター側の定義と同一',
  context.HERO_SLIME_COLORS.length === 1 && context.HERO_SLIME_COLORS[0].body === 0xff3f5f && context.HERO_SLIME_COLORS[0].cheek === 0xffb0c0
  && context.HERO_GOLEM_COLORS.length === 1 && context.HERO_GOLEM_COLORS[0].body === 0xb5651d && context.HERO_GOLEM_COLORS[0].cheek === 0xf0ead8
  && context.HERO_GHOST_COLORS.length === 1 && context.HERO_GHOST_COLORS[0].body === 0xede0c8 && context.HERO_GHOST_COLORS[0].cheek === 0xffb0c0);
check('sanitizeHeroFormColor: モンスター形態はどんな値でも本人の色 (0) に寄る',
  [0, 1, 2, 5, 99, -1, 'x', undefined].every(v => context.sanitizeHeroFormColor(v, 'slime') === 0)
  && [0, 3, 99].every(v => context.sanitizeHeroFormColor(v, 'golem') === 0)
  && [0, 2, 99].every(v => context.sanitizeHeroFormColor(v, 'ghost') === 0));
check('形態ごとの色表が引ける',
  context.heroFormColors('golem') === context.HERO_GOLEM_COLORS
  && context.heroFormColors('ghost') === context.HERO_GHOST_COLORS
  && context.heroFormColors('slime') === context.HERO_SLIME_COLORS);

/* ---- 2. スライム型モデルの部品契約 ---- */
console.log('\n[2] スライム型モデルの部品契約');
const slime = context.buildSlimeHeroModel({ colorIndex: 0 });
check('heroForm フラグと色インデックスが付く', slime.userData.heroForm === 'slime' && slime.userData.heroFormColorIndex === 0);
check('head / headGroup があり、head は体メッシュ', !!slime.userData.head && !!slime.userData.headGroup && slime.userData.head === slime.userData.slimeBody);
check('手足は持たない (armL/armR/legL/legR が無い)', !slime.userData.armL && !slime.userData.armR && !slime.userData.legL && !slime.userData.legR);
check('服の色替え用に体が equipTintMaterials.main にタグ付けされている',
  !!slime.userData.equipTintMaterials && slime.userData.equipTintMaterials.main === slime.userData.slimeBody.material);
check('足元シャドウと walkPhase がある', !!slime.userData.shadow && typeof slime.userData.walkPhase === 'number');
{
  const box = new THREE.Box3().setFromObject(slime);
  const h = box.max.y - box.min.y;
  check(`全高がスライムの想定範囲 (0.9〜1.5、実測 ${h.toFixed(2)})`, h >= 0.9 && h <= 1.5);
  // 暗色の球ペアの目 (共通基盤の検出条件: 半径 0.025〜0.13、色 <= 0x555555、左右対称)
  const eyes = [];
  slime.traverse(o => {
    if (!o.isMesh || !o.geometry || o.geometry.type !== 'SphereGeometry') return;
    const r = o.geometry.parameters && o.geometry.parameters.radius;
    const hex = o.material && o.material.color && o.material.color.getHex();
    if (typeof r === 'number' && r >= 0.025 && r <= 0.13 && typeof hex === 'number' && hex <= 0x555555) eyes.push(o);
  });
  check('目は暗色の球ペア (まばたき・表情の共通基盤が効く条件)', eyes.length === 2 && Math.abs(eyes[0].position.x + eyes[1].position.x) < 0.01);
}
{
  const other = context.buildSlimeHeroModel({ colorIndex: 3 });
  check('色インデックスを指定しても本人の色のまま (色ちがい廃止)',
    other.userData.slimeBody.material.color.getHex() === 0xff3f5f
    && other.userData.heroFormColorIndex === 0
    && slime.userData.slimeBody.material.color.getHex() === context.HERO_SLIME_COLORS[0].body);
  const fallback = context.buildSlimeHeroModel({ colorIndex: 99 });
  check('範囲外の色インデックスも本人の色に寄る', fallback.userData.heroFormColorIndex === 0);
}

/* ---- 2b. ゴーレム型モデルの部品契約 (Phase 2) ---- */
console.log('\n[2b] ゴーレム型モデルの部品契約');
function darkEyePair(model) {
  const eyes = [];
  model.traverse(o => {
    if (!o.isMesh || !o.geometry || o.geometry.type !== 'SphereGeometry') return;
    const r = o.geometry.parameters && o.geometry.parameters.radius;
    const hex = o.material && o.material.color && o.material.color.getHex();
    if (typeof r === 'number' && r >= 0.025 && r <= 0.13 && typeof hex === 'number' && hex <= 0x555555) eyes.push(o);
  });
  return eyes;
}
const golem = context.buildGolemHeroModel({ colorIndex: 0 });
check('heroForm フラグと色インデックスが付く', golem.userData.heroForm === 'golem' && golem.userData.heroFormColorIndex === 0);
check('head / headGroup があり、head は岩の体メッシュ', !!golem.userData.head && !!golem.userData.headGroup && golem.userData.head === golem.userData.golemBody);
check('太い腕2本 (armL/armR) を持ち、脚は持たない', !!golem.userData.armL && !!golem.userData.armR && !golem.userData.legL && !golem.userData.legR);
check('腕は肩支点のグループで、岩のパーツを2つ以上含む (手続きモーションで回せる)',
  golem.userData.armL.isGroup && golem.userData.armR.isGroup
  && golem.userData.armL.children.filter(c => c.isMesh).length >= 2
  && golem.userData.armR.children.filter(c => c.isMesh).length >= 2);
check('装備ティア用に体 (main) と腕 (alt) が equipTintMaterials にタグ付けされている',
  !!golem.userData.equipTintMaterials && golem.userData.equipTintMaterials.main === golem.userData.golemBody.material
  && !!golem.userData.equipTintMaterials.alt);
check('足元シャドウ・walkPhase・マフラー高さ (equipScarfFrac) がある',
  !!golem.userData.shadow && typeof golem.userData.walkPhase === 'number' && typeof golem.userData.equipScarfFrac === 'number');
{
  const box = new THREE.Box3().setFromObject(golem);
  const h = box.max.y - box.min.y;
  check(`全高がゴーレムの想定範囲 (1.4〜1.95、実測 ${h.toFixed(2)})`, h >= 1.4 && h <= 1.95);
  const eyes = darkEyePair(golem);
  check('目は暗色の球ペア (まばたき・表情の共通基盤が効く条件)', eyes.length === 2 && Math.abs(eyes[0].position.x + eyes[1].position.x) < 0.01);
}
{
  const other = context.buildGolemHeroModel({ colorIndex: 2 });
  check('色インデックスを指定しても本人の色のまま (色ちがい廃止)',
    other.userData.golemBody.material.color.getHex() === 0xb5651d
    && other.userData.heroFormColorIndex === 0
    && golem.userData.golemBody.material.color.getHex() === context.HERO_GOLEM_COLORS[0].body);
  const fallback = context.buildGolemHeroModel({ colorIndex: 99 });
  check('範囲外の色インデックスも本人の色に寄る', fallback.userData.heroFormColorIndex === 0);
}

/* ---- 2c. おばけ型モデルの部品契約 (Phase 3) ---- */
console.log('\n[2c] おばけ型モデルの部品契約');
const ghost = context.buildGhostHeroModel({ colorIndex: 0 });
check('heroForm フラグと色インデックスが付く', ghost.userData.heroForm === 'ghost' && ghost.userData.heroFormColorIndex === 0);
check('head / headGroup があり、head はもちの体メッシュ', !!ghost.userData.head && !!ghost.userData.headGroup && ghost.userData.head === ghost.userData.ghostBody);
check('内蔵の腕 (armL/armR) を持ち、脚は持たない', !!ghost.userData.armL && !!ghost.userData.armR && !ghost.userData.legL && !ghost.userData.legR);
check('浮遊している (体グループが基準の高さに浮いている)',
  ghost.userData.ghostBodyGroup.position.y > 0.05 && ghost.userData.ghostFloatBase === ghost.userData.ghostBodyGroup.position.y);
check('服の色替え用に体が equipTintMaterials.main にタグ付けされている',
  !!ghost.userData.equipTintMaterials && ghost.userData.equipTintMaterials.main === ghost.userData.ghostBody.material);
check('つまみ・桜の葉は帽子のアンカー算出から除外されている',
  (() => { let ok = false; ghost.traverse(o => { if (o.userData && o.userData.isFoodHeroAccessory) ok = true; }); return ok; })());
{
  const box = new THREE.Box3().setFromObject(ghost);
  const h = box.max.y - box.min.y;
  check(`全高がおばけの想定範囲 (1.0〜1.6、実測 ${h.toFixed(2)})`, h >= 1.0 && h <= 1.6);
  const eyes = darkEyePair(ghost);
  check('目は暗色の球ペア (まばたき・表情の共通基盤が効く条件)', eyes.length === 2 && Math.abs(eyes[0].position.x + eyes[1].position.x) < 0.01);
}
{
  const other = context.buildGhostHeroModel({ colorIndex: 1 });
  check('色インデックスを指定しても本人の色のまま (色ちがい廃止)',
    other.userData.ghostBody.material.color.getHex() === 0xede0c8
    && other.userData.heroFormColorIndex === 0
    && ghost.userData.ghostBody.material.color.getHex() === context.HERO_GHOST_COLORS[0].body);
  const fallback = context.buildGhostHeroModel({ colorIndex: 99 });
  check('範囲外の色インデックスも本人の色に寄る', fallback.userData.heroFormColorIndex === 0);
}

/* ---- 3. 生成入口 buildHeroModel の分岐 ---- */
console.log('\n[3] buildHeroModel の形態分岐');
check('form=slime でいちごスライム本人が生成される (formColor は無視される)', (() => { const m = context.buildHeroModel({ form: 'slime', formColor: 1, equips: { '頭': null, '服': null, '足': null } }); return m.userData.heroForm === 'slime' && m.userData.heroFormColorIndex === 0 && m.userData.slimeBody.material.color.getHex() === 0xff3f5f; })());
check('form=golem で干し柿ゴーレム本人が生成される (Phase 2、formColor は無視される)', (() => { const m = context.buildHeroModel({ form: 'golem', formColor: 2, equips: { '頭': null, '服': null, '足': null } }); return m.userData.heroForm === 'golem' && m.userData.heroFormColorIndex === 0 && m.userData.golemBody.material.color.getHex() === 0xb5651d && !!m.userData.armR; })());
check('form=ghost で大福おばけ本人が生成される (Phase 3、formColor は無視される)', (() => { const m = context.buildHeroModel({ form: 'ghost', formColor: 1, equips: { '頭': null, '服': null, '足': null } }); return m.userData.heroForm === 'ghost' && m.userData.heroFormColorIndex === 0 && m.userData.ghostBody.material.color.getHex() === 0xede0c8 && !!m.userData.armR; })());
['dragon', undefined].forEach(form => {
  const m = context.buildHeroModel({ form, equips: { '頭': null, '服': null, '足': null } });
  check(`form=${String(form)} (不正値) は人間型に落ちる (手足のある従来モデル)`,
    !m.userData.heroForm && !!m.userData.legL && !!m.userData.armR);
});
check('form 未設定 (旧セーブ相当) は人間型', (() => { const m = context.buildHeroModel({ equips: { '頭': null, '服': null, '足': null } }); return !m.userData.heroForm && !!m.userData.legL; })());
check('人間型は従来と変わらない (setBlink・headGroup 等の契約が従来どおり)',
  (() => { const m = context.buildHeroModel({ form: 'human', equips: { '頭': null, '服': null, '足': null } }); return typeof m.userData.setBlink === 'function' && !!m.userData.headGroup && !!m.userData.openEyes; })());

/* ---- 4. 解放条件 ---- */
console.log('\n[4] 解放条件 (元ネタを仲間にしているか)');
context.ENEMY_TYPES = [{ name: 'いちごスライム', evolvedName: '完熟いちごスライム' }, { name: '大福おばけ', evolvedName: '黒蜜大福おばけ' }, { name: '干し柿ゴーレム', evolvedName: null }];
context.party = [];
context.box = [];
check('人間型は常に解放', context.isHeroFormUnlocked('human') === true);
check('仲間がいなければスライム型は未解放', context.isHeroFormUnlocked('slime') === false);
context.party = [{ typeRef: { name: 'いちごスライム' } }];
check('いちごスライムを仲間にするとスライム型が解放', context.isHeroFormUnlocked('slime') === true);
context.party = [];
context.box = [{ typeName: '完熟いちごスライム' }];
check('進化形をボックスに持っていても解放 (既存プレイヤーの救済)', context.isHeroFormUnlocked('slime') === true);
context.box = [{ typeRef: { name: '大福おばけ' } }];
check('大福おばけを仲間にするとおばけ型が解放 (Phase 3)', context.isHeroFormUnlocked('ghost') === true);
check('干し柿ゴーレムがいなければゴーレム型は未解放', context.isHeroFormUnlocked('golem') === false);
context.party = [{ typeRef: { name: '干し柿ゴーレム' } }];
check('干し柿ゴーレムを仲間にするとゴーレム型が解放 (Phase 2)', context.isHeroFormUnlocked('golem') === true);
context.party = [];
context.box = [];

/* ---- 5. 装備ポリシー (実挙動) ---- */
console.log('\n[5] 装備ポリシー (スライム型: 頭○ / 服△色とつや / 足×)');
{
  const model = context.buildSlimeHeroModel({ colorIndex: 0 });
  const fighter = { isTrainer: true, form: 'slime', equips: { '頭': { rarity: 3, name: 'てつのぼうし' }, '服': { rarity: 3, name: 'てつのよろい' }, '足': { rarity: 3, name: 'てつのブーツ' } } };
  const roughBefore = model.userData.slimeBody.material.roughness;
  context.attachEquipmentVisuals(model, fighter);
  const slots = [];
  model.traverse(o => { if (o.userData && o.userData.equipmentSlot) slots.push(o.userData.equipmentSlot); });
  check('頭装備のメッシュは付く', slots.includes('hat'), `slots=${slots.join(',')}`);
  check('服のメッシュ (マフラー) は付かない', !slots.includes('scarf'), `slots=${slots.join(',')}`);
  check('足のメッシュ (ブーツ) は付かない', !slots.includes('boots'), `slots=${slots.join(',')}`);
  check('服の代わりに体のつやが増す (roughness が下がる)', model.userData.slimeBody.material.roughness < roughBefore);
}
{
  const model = context.buildSlimeHeroModel({ colorIndex: 0 });
  const fighter = { isTrainer: true, form: 'slime', equips: { '頭': { rarity: 5, name: '金のぼうし' }, '服': { rarity: 5, name: '金のよろい' }, '足': { rarity: 5, name: '金のブーツ' } } };
  context.attachEquipmentVisuals(model, fighter);
  let aura = false;
  model.traverse(o => { if (o.geometry && o.geometry.type === 'TorusGeometry' && o.position.y < 0.2) aura = true; });
  check('★5 のオーラリングはスライム型でも付く', aura || !!model.userData.equipTierAuraAdded);
}
/* ---- 5b. 装備ポリシー: ゴーレム型 (Phase 2) ---- */
console.log('\n[5b] 装備ポリシー (ゴーレム型: 頭○ / 服○ / 足△金属バンド)');
{
  const model = context.buildGolemHeroModel({ colorIndex: 0 });
  const fighter = { isTrainer: true, form: 'golem', equips: { '頭': { rarity: 3, name: 'てつのぼうし' }, '服': { rarity: 3, name: 'てつのよろい' }, '足': { rarity: 3, name: 'てつのブーツ' } } };
  const bodyColorBefore = model.userData.golemBody.material.color.getHex();
  context.attachEquipmentVisuals(model, fighter);
  const slots = [];
  let bandHasTorus = false;
  model.traverse(o => {
    if (o.userData && o.userData.equipmentSlot) {
      slots.push(o.userData.equipmentSlot);
      if (o.userData.equipmentSlot === 'boots') {
        o.traverse(c => { if (c.isMesh && c.geometry && c.geometry.type === 'TorusGeometry') bandHasTorus = true; });
      }
    }
  });
  check('頭装備のメッシュは付く', slots.includes('hat'), `slots=${slots.join(',')}`);
  check('服のメッシュ (マフラー/マント) は付く', slots.includes('scarf'), `slots=${slots.join(',')}`);
  check('足はブーツではなく金属バンド (トーラス) で付く', slots.includes('boots') && bandHasTorus, `slots=${slots.join(',')}`);
  check('装備ティアで岩の体の色が変わる (equipTintMaterials.main)',
    model.userData.golemBody.material.color.getHex() !== bodyColorBefore);
}
{
  const model = context.buildGolemHeroModel({ colorIndex: 0 });
  const fighter = { isTrainer: true, form: 'golem', equips: { '頭': { rarity: 5, name: '金のぼうし' }, '服': { rarity: 5, name: '金のよろい' }, '足': { rarity: 5, name: '金のブーツ' } } };
  context.attachEquipmentVisuals(model, fighter);
  check('★5 のオーラリングはゴーレム型でも付く', !!model.userData.equipTierAuraAdded);
}

/* ---- 5c. 装備ポリシー: おばけ型 (Phase 3) ---- */
console.log('\n[5c] 装備ポリシー (おばけ型: 頭○ / 服△色とつや / 足×)');
{
  const model = context.buildGhostHeroModel({ colorIndex: 0 });
  const fighter = { isTrainer: true, form: 'ghost', equips: { '頭': { rarity: 3, name: 'てつのぼうし' }, '服': { rarity: 3, name: 'てつのよろい' }, '足': { rarity: 3, name: 'てつのブーツ' } } };
  const roughBefore = model.userData.ghostBody.material.roughness;
  context.attachEquipmentVisuals(model, fighter);
  const slots = [];
  model.traverse(o => { if (o.userData && o.userData.equipmentSlot) slots.push(o.userData.equipmentSlot); });
  check('頭装備のメッシュは付く', slots.includes('hat'), `slots=${slots.join(',')}`);
  check('服のメッシュ (マフラー) は付かない', !slots.includes('scarf'), `slots=${slots.join(',')}`);
  check('足のメッシュ (ブーツ) は付かない', !slots.includes('boots'), `slots=${slots.join(',')}`);
  check('服の代わりに体のつやが増す (roughness が下がる)', model.userData.ghostBody.material.roughness < roughBefore);
}

console.log('\n[6] 装備画面のみため注記');
context.getBlockyEquipLookLabel = (part, rarity) => (part === '服' ? '制服' : '');
check('スライム型の足は「見た目はそのまま (こうかは ちゃんと つくよ)」の注記',
  context.getHeroFormEquipLookLabel('足', 3, { isTrainer: true, form: 'slime' }).includes('こうかは ちゃんと つくよ'));
check('スライム型の服は「色とつやがかわる」注記', context.getHeroFormEquipLookLabel('服', 3, { isTrainer: true, form: 'slime' }).includes('つや'));
check('スライム型の頭は特別な注記なし (帽子がそのまま乗る)', context.getHeroFormEquipLookLabel('頭', 3, { isTrainer: true, form: 'slime' }) === '');
check('ゴーレム型の足は「金属のバンドがつく」注記', context.getHeroFormEquipLookLabel('足', 3, { isTrainer: true, form: 'golem' }).includes('バンド'));
check('ゴーレム型の頭・服は特別な注記なし (メッシュがそのまま付く)',
  context.getHeroFormEquipLookLabel('頭', 3, { isTrainer: true, form: 'golem' }) === ''
  && context.getHeroFormEquipLookLabel('服', 3, { isTrainer: true, form: 'golem' }) === '');
check('おばけ型の足は「見た目はそのまま (こうかは ちゃんと つくよ)」の注記',
  context.getHeroFormEquipLookLabel('足', 3, { isTrainer: true, form: 'ghost' }).includes('こうかは ちゃんと つくよ'));
check('おばけ型の服は「色とつやがかわる」注記', context.getHeroFormEquipLookLabel('服', 3, { isTrainer: true, form: 'ghost' }).includes('つや'));
check('おばけ型の頭は特別な注記なし (帽子がそのまま乗る)', context.getHeroFormEquipLookLabel('頭', 3, { isTrainer: true, form: 'ghost' }) === '');
check('人間型は従来の Blocky みためラベルに委譲', context.getHeroFormEquipLookLabel('服', 3, { isTrainer: true, form: 'human' }) === '制服');

/* ---- 7. 歩行分岐 ---- */
console.log('\n[7] スライム型の歩行 (上下動+スカッシュ)');
{
  const model = context.buildSlimeHeroModel({ colorIndex: 0 });
  // 2026/12/16 追随: 歩行は実変位駆動。位置を実際に動かしてから呼ぶ
  context.updateWalkAnimation(model, 0.1, false);
  model.position.x += 0.48; context.updateWalkAnimation(model, 0.1, true);
  model.position.x += 0.48; context.updateWalkAnimation(model, 0.1, true);
  check('移動中は体がスカッシュし、グループが上下する',
    model.userData.slimeBody.scale.y !== 0.85 || model.userData.slimeBodyGroup.position.y !== 0);
  for (let i = 0; i < 30; i++) context.updateWalkAnimation(model, 0.1, false);
  check('静止すると基準の形に戻る',
    Math.abs(model.userData.slimeBody.scale.y - 0.85) < 0.02 && Math.abs(model.userData.slimeBodyGroup.position.y) < 0.02);
}

/* ---- 7b. ゴーレム型・おばけ型の歩行分岐 ---- */
console.log('\n[7b] ゴーレム型の歩行 (重い上下動+腕の振り) / おばけ型の歩行 (浮遊)');
{
  const model = context.buildGolemHeroModel({ colorIndex: 0 });
  context.updateWalkAnimation(model, 0.1, false); // 基準位置を記録(実変位駆動への追随)
  for (let i = 0; i < 6; i++) { model.position.x += 0.48; context.updateWalkAnimation(model, 0.1, true); }
  check('移動中は体が沈み、腕が振れる',
    model.userData.golemBodyGroup.position.y !== 0 || model.userData.armL.rotation.x !== 0 || model.userData.armR.rotation.x !== 0);
  check('移動中はわずかに前傾する', model.userData.golemBodyGroup.rotation.x > 0);
  for (let i = 0; i < 40; i++) context.updateWalkAnimation(model, 0.1, false);
  check('静止すると姿勢が戻る',
    Math.abs(model.userData.golemBodyGroup.position.y) < 0.02 && Math.abs(model.userData.golemBodyGroup.rotation.x) < 0.02
    && Math.abs(model.userData.armL.rotation.x) < 0.02);
}
{
  const model = context.buildGhostHeroModel({ colorIndex: 0 });
  context.updateWalkAnimation(model, 0.1, false);
  check('静止していても浮いたまま (体グループが地面に落ちない)', model.userData.ghostBodyGroup.position.y > 0.05);
  model.position.x += 0.48; context.updateWalkAnimation(model, 0.1, true);
  model.position.x += 0.48; context.updateWalkAnimation(model, 0.1, true);
  check('移動中も浮遊を保ち、腕が基準角度のまわりに付いている',
    model.userData.ghostBodyGroup.position.y > 0.05
    && Math.abs(model.userData.armL.rotation.z - 0.5) < 0.2 && Math.abs(model.userData.armR.rotation.z + 0.5) < 0.2);
}

/* ---- 8. 配線 (保存・PvP・導線・選択画面) ---- */
console.log('\n[8] 配線');
const save = read('js/save.ts');
check('保存: trainer の form/formColor を書き出す (モンスター形態の formColor は 0 で書き出す)',
  /const trainerForm = \['human', 'slime', 'golem', 'ghost'\]\.includes\(f\.form \|\| ''\)/.test(save)
  && /formColor: trainerFormColor/.test(save) && /: 0;/.test(save));
check('復元: 不正値・旧セーブは human / 0 に落とす',
  /TRAINER\.form = \['human', 'slime', 'golem', 'ghost'\]\.includes\(data\.trainer\.form \|\| ''\) \? data\.trainer\.form : 'human'/.test(save)
  && /TRAINER\.formColor =/.test(save));
check('復元: 色ちがい時代の formColor はモンスター形態では 0 に寄せる (本人の色に戻る)',
  /TRAINER\.formColor = TRAINER\.form === 'human'/.test(save));
check('リセット時の初期値にも form/formColor がある', /form: 'human', formColor: 0/.test(save));
const party = read('js/party.ts');
check('TRAINER の初期値は人間型', /form: 'human',\s*\n\s*formColor: 0,/.test(party));
check('パーティ側の生成は buildTrainerVisualModel に集約され、内部で buildHeroModel を使う',
  (party.match(/buildTrainerVisualModel\(fighter\)/g) || []).length >= 3 && /buildHeroModel/.test(party));
const pvp = read('js/pvp-battle.ts');
check('PvP: 記述子に form を載せ、formColor はモンスター形態では 0 に寄せて送る',
  /form: fighter\.form/.test(pvp) && /formColor: \(!fighter\.form \|\| fighter\.form === 'human'\) \? fighter\.formColor : 0/.test(pvp));
const online = read('js/online-room.ts');
check('PvP: 受信側は form をホワイトリスト検証し、不正値は human に落とす (エラーにしない)',
  /\['human', 'slime', 'golem', 'ghost'\]\.includes\(value\.form\)/.test(online) && /: 'human';/.test(online));
check('PvP: 受信側はモンスター形態の formColor を何が届いても 0 に寄せる',
  /const formColor = form === 'human'/.test(online));
const battleScene = read('js/battle-scene.ts');
check('戦闘・部屋対戦の主人公生成が buildHeroModel 経由', /buildHeroModel\(f\)/.test(battleScene) && /buildHeroModel\(trainer\)/.test(battleScene));
const story = read('js/story.ts');
check('会話の顔は buildHeroModel 経由で、キャッシュキーに form が入る', /buildHeroModel\(trainerObj\)/.test(story) && /formKey/.test(story));
const html = read('index.html');
check('島メニューに「みため」ボタンがあり、選択画面にすがたの入れ物がある',
  html.includes('id="btn-open-appearance"') && html.includes('id="appearance-form-options"')
  && html.includes('id="appearance-form-label">すがた<'));
const dex = read('js/island-dex.ts');
check('島メニュー: みためボタンの解放ルールとクリック配線がある',
  /btn-open-appearance/.test(dex) && /openAppearanceChooser/.test(dex) && /fromIsland: true/.test(dex));
check('装備画面にみため表示は出ない', !/みため：/.test(dex));
const chooser = read('js/appearance-chooser.ts');
check('選択画面: すがたの選択行とモンスター形態の専用フローがある',
  /renderAppearanceFormOptions/.test(chooser) && /openMonsterFormChooser/.test(chooser) && /appearancePreviewForm/.test(chooser));
check('選択画面: 色の選択肢は出ない (色ちがい廃止。旧フローは残っていない)',
  !/data-color/.test(chooser) && !/openSlimeFormChooser/.test(chooser) && !/openHeroColorFormChooser/.test(chooser));
check('選択画面: プレビューは3種本人のモデルで作る',
  /buildSlimeHeroModel/.test(chooser) && /buildGolemHeroModel/.test(chooser) && /buildGhostHeroModel/.test(chooser)
  && /monsterFormThumbUrl/.test(chooser));
const modelsCommon = read('js/models-common.ts');
check('装備: ゴーレム型の足バンド生成と、おばけ型のメッシュ抑制が配線されている',
  /createGolemFootBandMesh/.test(modelsCommon) && /isGhostHero/.test(modelsCommon) && /isGolemHero/.test(modelsCommon));
check('選択画面: 未解放の形態はロック表示 (解放条件の文言つき)', /なかまにすると/.test(chooser));
const commands = read('js/battle-commands.ts');
check('仲間化の直後に形態の解放チェックが走る', /checkHeroFormUnlocks/.test(commands));

console.log(`\nhero forms test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
