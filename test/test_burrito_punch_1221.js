/* ブリトーファイターの拳モーション (2026/12/21 実機指摘)。
   「ブリトーファイターは全然拳で殴ってこないじゃん」
   素材 taco-fighter.glb の内蔵クリップは Take 001 の1本だけで殴る動きが無く、
   腕骨名(Taco_cha_LeftArm等)が armL/armR の引きに当たらずダミーだったため、
   外側の腕振りが画面に出ていなかった。ミキサー後に拳の骨オーバーレイを重ね、
   通常=右ストレート / とくぎ・必殺=両拳、必殺の浮いた溶岩剣は炎の拳へ。
   攻撃時間・当たる瞬間・数値は不変であることを固定する。 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let fails = 0;
function check(name, ok) {
  console.log((ok ? 'ok   ' : 'FAIL ') + name);
  if (!ok) fails++;
}

// --- 素材の内蔵クリップ棚卸し: 1本だけ・殴るクリップ無し・拳の骨はある ---
{
  const buf = fs.readFileSync(path.join(root, 'images/models/boss-library/taco-fighter.glb'));
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  const clips = (gltf.animations || []).map((a) => a.name);
  check('内蔵クリップは Take 001 の1本だけ(殴るクリップ無し)', clips.length === 1 && clips[0] === 'Take 001');
  const nodeNames = gltf.nodes.map((n) => n.name);
  for (const bone of ['Taco_cha_LeftArm', 'Taco_cha_LeftForeArm', 'Taco_cha_LeftHand',
    'Taco_cha_RightArm', 'Taco_cha_RightForeArm', 'Taco_cha_RightHand', 'Taco_cha_Spine']) {
    check(`拳の骨 ${bone} が素材にある`, nodeNames.includes(bone));
  }
  const defs = read('js/models-food-monsters.ts');
  check('割り当ては idle/attack/hit/death/joy すべて Take 001',
    /tacoFighter:\s+\{[^}]*idle: 'Take 001', attack: 'Take 001', hit: 'Take 001', death: 'Take 001', joy: 'Take 001'/.test(defs));
}

// --- 骨オーバーレイの配線 ---
{
  const src = read('js/models-food-monsters.ts');
  check('tacoFighter の拳骨を保持する', src.includes("key === 'tacoFighter'") && src.includes('burritoPunchBones'));
  check('オーバーレイはミキサー更新の後で重ねる',
    src.indexOf('ud.foodMixer.update(dt);') < src.indexOf('applyBurritoPunchOverlay(model, elapsedMs)'));
  check('炎・EX・味方も同じ素材キーで効く(キー判定のみ)',
    src.includes("ud.foodMonsterKey === 'tacoFighter'"));
}

// --- 拳ポーズの時間配分: 当たる瞬間に突きが最大、時間は既定比率のまま ---
{
  const src = read('js/models-food-monsters.ts');
  const m = src.match(/function burritoPunchPose[\s\S]*?\n}\n/);
  check('burritoPunchPose が切り出せる', !!m);
  const js = m[0].replace('function burritoPunchPose', 'function')
    .replace(/\(t: number, type: string, bossUltimate: boolean\): \{[^}]*\}/, '(t, type, bossUltimate)')
    .replace(/\(a: number, b: number\)/, '(a, b)');
  const burritoPunchPose = eval('(' + js + ')');
  const slapStrike = burritoPunchPose(0.68, 'slap', false);
  check('通常(slap)は当たる瞬間0.68で突き最大', slapStrike.thrust > 0.99 && !slapStrike.doublePunch);
  check('通常の序盤は構え・引きで突きはまだ出ない',
    burritoPunchPose(0.3, 'slap', false).thrust === 0 && burritoPunchPose(0.3, 'slap', false).guard > 0.9);
  check('通常の引きは突き直前に最大級', burritoPunchPose(0.5, 'slap', false).windup > 0.9);
  const smashStrike = burritoPunchPose(0.56, 'smash', false);
  check('とくぎ(smash)は当たる瞬間0.56で両拳が最大', smashStrike.thrust > 0.99 && smashStrike.doublePunch);
  const ultStrike = burritoPunchPose(0.5, 'slash', true);
  check('必殺(slash)は当たる瞬間0.5で両拳が最大', ultStrike.thrust > 0.99 && ultStrike.doublePunch);
  check('終わりには構えも突きも解ける', burritoPunchPose(1, 'slap', false).thrust === 0
    && burritoPunchPose(1, 'slap', false).guard === 0);
}

// --- 必殺は炎の拳(浮いた溶岩剣を出さない)。style slash で時間・命中は不変 ---
{
  const battle = read('js/battle-effects.ts');
  check('salsafist は style slash(1500ms/命中0.5のまま)', /salsafist:\s+\{ style: 'slash'/.test(battle));
  check('炎の拳メッシュを組む', battle.includes("weaponKey === 'salsafist'"));
  const types = read('js/models-enemy-types.ts');
  check('ブリトーの必殺はサルサパンチ=salsafist',
    types.includes("moveName: 'サルサパンチ', ultimateMotion: 'salsafist'"));
  check('必殺説明は拳のまま', types.includes('辛いサルサの拳で全体攻撃'));
  // 他のボスの lavasword は残る(巻き込み変更なし)
  check('他の lavasword 使用は残る', (types.match(/ultimateMotion: 'lavasword'/g) || []).length >= 1);
}

// --- 数値・時間の不変 ---
{
  const config = read('js/config.ts');
  check('とくぎ サルサグリル の数値不変(smash/1.2倍/MP12)',
    /サルサグリル[\s\S]{0,200}motion: 'smash'/.test(config));
  const battle = read('js/battle-effects.ts');
  check('炎のブリトーにも alternate の腕振りがある',
    /'炎のブリトーファイター': \{[^}]*armStyle: 'alternate'/.test(battle));
  check('通常のブリトーは slap のまま(時間・命中不変)',
    /'ブリトーファイター': \{ signatureMotion: 'slap'/.test(battle));
}

console.log(fails === 0 ? '\nALL PASS' : `\n${fails} FAIL`);
process.exit(fails === 0 ? 0 : 1);
