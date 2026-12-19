/*
  敵の技モーション: 得意な動き・遠距離の弾(bolt)のテスト (2026/11/19 追加)
   ・敵ごとの「得意な動き」の表: 全68種が有効な動きだけを持ち、名前・属性で傾向が決まる。選び方が正しく配分される
   ・タイミング: bolt の長さと、弾が当たる瞬間(=ダメージが入る瞬間)が決まっている
   ・体の動き: 溜め→撃つ→余韻で、終わったら元の位置・向き・大きさに戻る
   ・弾の演出: 発射口で光が大きくなり、狙った相手に向かって飛び、当たる瞬間に消える。片付けで何も残らない
   ・つなぎ込み: 敵の通常攻撃が表から動きを選び、狙った相手を弾に渡している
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
const THREE = require(path.join(root, 'js/vendor/three.min.js'));

const fxSrc = read('js/battle-effects.ts');
const between = (startMarker, endMarker) => {
  const a = fxSrc.indexOf(startMarker);
  const b = fxSrc.indexOf(endMarker, a);
  if (a < 0 || b < 0) throw new Error('marker not found: ' + startMarker);
  return fxSrc.slice(a, b);
};

/* ---------------------------------------------------------
   1. 得意な動きの表
--------------------------------------------------------- */
console.log('\n[ENEMY_MOTION_RULES] 敵ごとの得意な動き');
// 2026/12/09 変更: 通常攻撃の動きはキャラごとのプロファイル(signatureMotion)で決まる。
// プールの表は系統の傾向として残るので、プロファイルのコードも一緒に読み込む。
const typesSrc = read('js/models-enemy-types.ts');
const enemies = [...typesSrc.matchAll(/\{ name: '([^']+)',\s+color: (0x[0-9a-fA-F]+), build: \w+,\s+baseHp: \d+(?:, captureBaseHp: \d+)?, atk: \d+,[^\n]*?element: '(\w+)'/g)].map(m => ({ name: m[1], color: parseInt(m[2], 16), element: m[3] }));
const profileSrc = between('/* ---------------------------------------------------------\n   キャラごとのモーション・演出プロファイル', 'function triggerAttackMotion');
const poolSrc = between('type EnemyMotionPool', 'window.ENEMY_MOTION_RULES = ENEMY_MOTION_RULES;') + 'window.ENEMY_MOTION_RULES = ENEMY_MOTION_RULES;';
const pctx = {
  window: { ENEMY_TYPES: enemies }, Math, Array, console, THREE,
  ELEMENT_EFFECT_COLORS: { fire: 0xff5522, water: 0x3fa8ff, nature: 0x4fae4f, dark: 0x8a3fe0, light: 0xffe066 },
};
vm.createContext(pctx);
vm.runInContext(strip('pool.ts', profileSrc + '\n' + poolSrc) + '\nthis.api = { getEnemyMotionPool, pickEnemyNormalMotion, pickEnemyAttackVariant, getCharacterMotionProfile, resolveCharacterNormalMotion, ENEMY_MOTION_RULES, ENEMY_MOTION_BY_ELEMENT, ENEMY_MOTION_DEFAULT };', pctx);
const api = pctx.api;
check('敵の定義を94種読み取れている(確認が空振りしていない)', enemies.length === 94, String(enemies.length));

const VALID_MOTIONS = ['spin', 'jump', 'wobble', 'roll', 'normal', 'bolt'];
const allPools = enemies.map(e => ({ e, pool: api.getEnemyMotionPool(e) }));
check('全94種が、有効な動きだけの表を持つ(未知の動きが混ざらない)', allPools.every(({ pool }) => pool.length >= 3 && pool.every(([m, w]) => VALID_MOTIONS.includes(m) && w > 0)));
check('敵の定義を98種読み取れている(確認が空振りしていない)', enemies.length === 98, String(enemies.length));

const VALID_MOTIONS = ['spin', 'jump', 'wobble', 'roll', 'normal', 'bolt'];
const allPools = enemies.map(e => ({ e, pool: api.getEnemyMotionPool(e) }));
check('全98種が、有効な動きだけの表を持つ(未知の動きが混ざらない)', allPools.every(({ pool }) => pool.length >= 3 && pool.every(([m, w]) => VALID_MOTIONS.includes(m) && w > 0)));
const top = (pool) => [...pool].sort((a, b) => b[1] - a[1])[0][0];
const poolOf = (name, element) => api.getEnemyMotionPool({ name, element });
check('おばけ・妖精・精霊・姫などは、光の弾(bolt)が一番出やすい',
  ['チョコドロップ', '大福おばけ', 'ぶどう妖精トリオ', '海の精霊', 'いちごタルト姫', '水しぶきの分身', 'しゃぶしゃぶゆらり', 'ダークモンブラン'].every(n => top(poolOf(n, 'dark')) === 'bolt'));
check('忍者・一太刀は、跳ぶ/回るが中心(弾は撃たない)',
  ['たい焼き忍者', 'ぎょうざ忍者', 'まぐろ一太刀'].every(n => ['jump', 'spin'].includes(top(poolOf(n, 'fire'))) && !poolOf(n, 'fire').some(([m]) => m === 'bolt')));
check('丸いもの・くるくるしたものは、転がる(roll)が一番出やすい',
  ['ドーナツリング', 'みたらし団子三兄弟', 'いくらの大群', 'たこやきボンバー', 'ハンバーグ小僧', 'うでぐるぐるソーセージ', 'くるくるクロワッサン', 'メロンパンぼうや', 'さけにぎり坊や', '抹茶ロール'].every(n => top(poolOf(n, 'fire')) === 'roll'));
check('スライムは、ぷるぷる(wobble)が一番出やすい', top(poolOf('いちごスライム', 'water')) === 'wobble');
check('カニは横ゆれ(wobble)が一番出やすい(カニ衛兵隊長も、将軍の枠より先にカニの枠に入る)',
  ['カニマン', 'ケガ二マン', 'カニ衛兵隊長・壱', 'カニ衛兵隊長・弐', 'カニ衛兵隊長・参'].every(n => top(poolOf(n, 'water')) === 'wobble'));
check('将軍・騎士・兵士などは、どっしり踏み込む(normal)が一番出やすい',
  ['羊羹将軍', 'パイナップル鎧武者', 'マスクメロン将軍', 'プレッツェルの騎士', 'えびフライ兵士', 'ニワトリ番長', 'あんぱん地蔵', 'くいしんぼうバゲット', '大あくびフランスパン将軍', 'マロンライダー'].every(n => top(poolOf(n, 'fire')) === 'normal'));
check('名前が表に無い敵は、属性で傾向が決まる(闇・光は弾が出やすい)', poolOf('ないしょの敵', 'dark') === api.ENEMY_MOTION_BY_ELEMENT.dark && poolOf('ないしょの敵', 'light').some(([m]) => m === 'bolt'));
check('名前も属性も無い敵は、これまでと同じ均等な5種類のランダム', poolOf('ないしょの敵', undefined) === api.ENEMY_MOTION_DEFAULT && api.ENEMY_MOTION_DEFAULT.map(p => p[0]).sort().join() === 'jump,normal,roll,spin,wobble' && api.ENEMY_MOTION_DEFAULT.every(p => p[1] === 2));
check('敵が未指定(null)でも落ちない', api.getEnemyMotionPool(null) === api.ENEMY_MOTION_DEFAULT && VALID_MOTIONS.includes(api.pickEnemyNormalMotion(undefined, 0.5)));
const kinds = new Set(allPools.map(({ pool }) => top(pool)));
check('敵ごとの傾向がちゃんと分かれている(得意な動きが4種類以上に分散)', kinds.size >= 4, [...kinds].join());

console.log('\n[pickEnemyNormalMotion] 選び方(キャラごとの得意な動きに固定)');
const SIGNATURE_MOTIONS = ['spin', 'jump', 'wobble', 'roll', 'normal', 'bolt', 'slap', 'claw', 'headbutt', 'doubleSlap', 'bodyslam', 'slash', 'thrust', 'clamp', 'smash', 'dragonClaw'];
check('同じキャラはいつも同じ動きになる(randに左右されない)',
  api.pickEnemyNormalMotion({ name: 'チョコドロップ', element: 'dark' }, 0) === api.pickEnemyNormalMotion({ name: 'チョコドロップ', element: 'dark' }, 0.999999));
check('チョコドロップ(魔法使い系)の得意な動きは光の弾(bolt)', api.pickEnemyNormalMotion({ name: 'チョコドロップ', element: 'dark' }, 0.5) === 'bolt');
check('範囲外のrandでも落ちない(負・1以上)', SIGNATURE_MOTIONS.includes(api.pickEnemyNormalMotion({ name: 'チョコドロップ' }, -3)) && SIGNATURE_MOTIONS.includes(api.pickEnemyNormalMotion({ name: 'チョコドロップ' }, 7)));
check('全94種の得意な動きが、実在する動きのどれかである',
check('全98種の得意な動きが、実在する動きのどれかである',
  enemies.every(e => SIGNATURE_MOTIONS.includes(api.pickEnemyNormalMotion(e, 0.5))));
check('得意な動きは敵ごとに分かれている(8種類以上に分散)',
  new Set(enemies.map(e => api.pickEnemyNormalMotion(e, 0.5))).size >= 8,
  [...new Set(enemies.map(e => api.pickEnemyNormalMotion(e, 0.5)))].join());
check('カニ衛兵隊長の壱・弐・参は、得意な動きが互いに違う',
  new Set(['カニ衛兵隊長・壱', 'カニ衛兵隊長・弐', 'カニ衛兵隊長・参'].map(n => api.pickEnemyNormalMotion({ name: n, element: 'water' }, 0.5))).size === 3);
check('忍者の得意な動きは跳ぶ/回る(弾は撃たない)',
  ['たい焼き忍者', 'ぎょうざ忍者'].every(n => ['jump', 'spin'].includes(api.pickEnemyNormalMotion({ name: n, element: 'fire' }, 0.5))));
check('敵の通常攻撃の動きは、味方になったときの動きと一致する(プロファイル共通)',
  enemies.every(e => api.pickEnemyNormalMotion(e, 0.5) === api.resolveCharacterNormalMotion({ typeRef: e, name: e.name })));
check('normal のときの打ち分け(爪・平手打ち等)もキャラごとに固定される',
  api.pickEnemyAttackVariant({ name: 'カニマン' }, 'normal', 0) === api.pickEnemyAttackVariant({ name: 'カニマン' }, 'normal', 0.99)
  && api.pickEnemyAttackVariant({ name: 'カニマン' }, 'spin', 0.5) === 'spin');

/* ---------------------------------------------------------
   2. タイミング
--------------------------------------------------------- */
console.log('\n[タイミング] bolt の長さと、弾が当たる瞬間');
const timingSrc = between('const BOLT_MOTION = ', '/** 狙った相手の方向へ斜めに踏み込む動き');
const tctx = { window: {}, Math, console };
vm.createContext(tctx);
vm.runInContext(strip('timing.ts', timingSrc) + '\nthis.api = { BOLT_MOTION, getAttackMotionDuration, getAttackMotionStrikeDelay, getAttackMotionStrikeDelays, getAttackMotionSoundRatio, ATTACK_MOTION_STRIKE_RATIOS };', tctx);
const tm = tctx.api;
check('bolt の長さは1700ms、弾が当たる(ダメージが入る)のは74%の時点=1258ms', tm.getAttackMotionDuration('bolt', true) === 1700 && tm.getAttackMotionStrikeDelay('bolt', true) === 1258);
check('弾を撃つ瞬間(46%)は、当たる瞬間(74%)より前で、飛ぶ時間が十分ある(400ms以上)', tm.BOLT_MOTION.launch < tm.BOLT_MOTION.strike && (tm.BOLT_MOTION.strike - tm.BOLT_MOTION.launch) * tm.BOLT_MOTION.duration >= 400);
const doubleSlapDelays = tm.getAttackMotionStrikeDelays('doubleSlap', true);
check('doubleSlap はモーションの2つの打撃頂点(41.5% / 64.5%)を命中フレームとして返す',
  doubleSlapDelays.length === 2 && doubleSlapDelays[0] === 726 && doubleSlapDelays[1] === 1129);
check('単一命中APIは、連続技なら最後の命中時刻を返す',
  tm.getAttackMotionStrikeDelay('doubleSlap', true) === doubleSlapDelays[1]);
check('攻撃音は開始時ではなく、溜めの後のリリース位置で鳴る',
  tm.getAttackMotionSoundRatio('normal', false) > 0.28 && tm.getAttackMotionSoundRatio('normal', false) < 0.55);
check('表のすべての動きに、長さと当たる瞬間が決まっていて、当たる瞬間は長さの中に収まる',
  VALID_MOTIONS.every(m => { const d = tm.getAttackMotionDuration(m, true), s = tm.getAttackMotionStrikeDelay(m, true); return d > 0 && s > 0 && s < d; }));
check('他の動きの長さは変わっていない(spin 1450 / jump 1350 / breath 1900 / 敵のふつう 1650)',
  tm.getAttackMotionDuration('spin', true) === 1450 && tm.getAttackMotionDuration('jump', true) === 1350 && tm.getAttackMotionDuration('breath', true) === 1900 && tm.getAttackMotionDuration('normal', true) === 1650);

/* ---------------------------------------------------------
   3. 体の動き (updateAttackMotions の bolt の枝を、本物のthree.jsのモデルで動かす)
--------------------------------------------------------- */
console.log('\n[updateAttackMotions] bolt の体の動き');
const animStart = fxSrc.indexOf('function updateAttackMotions() {');
const animEnd = fxSrc.indexOf('\n}\n', animStart) + 3;
const animSrc = fxSrc.slice(animStart, animEnd);
// loop54追随: updateAttackMotionsが常駐表示の寄せ residentBlend を使うようになったため一緒に抽出する
const blendStart = fxSrc.indexOf('function residentBlend(');
const blendEnd = fxSrc.indexOf('\n}\n', blendStart) + 3;
const blendSrc = fxSrc.slice(blendStart, blendEnd);
const clock = { t: 100000 };
let shakes = 0, settles = 0;
const actx = {
  THREE, console, Math, window: {}, performance: { now: () => clock.t },
  allyModels: [], enemyBattleModels: [], defeatingModels: [],
  battleNow: () => clock.t,
  battleFxStepSeconds: (prevMs, nowMs) => (!(prevMs > 0) || !(nowMs > prevMs)) ? 1 / 60 : Math.min(0.05, (nowMs - prevMs) / 1000),
  BOLT_MOTION: tm.BOLT_MOTION,
  getAttackMotionSoundRatio: tm.getAttackMotionSoundRatio,
  triggerCameraShake: () => { shakes++; },
  triggerSettleBounce: () => { settles++; },
  spawnElementEffect: () => {},
  applyVictoryPose: () => {},
  updateCameraShake: () => {},
  battleCameraActionLocked: false,
  SFX: { attack: type => attackSfx.push(type) },
};
const attackSfx = [];
vm.createContext(actx);
vm.runInContext(strip('anim.ts', blendSrc + '\n' + animSrc) + '\nthis.update = updateAttackMotions;', actx);

function makeEnemyMesh() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.2, 0.8), new THREE.MeshBasicMaterial()));
  g.position.set(0.5, 0, -1.2);
  g.userData.baseX = 0.5; g.userData.baseZ = -1.2; g.userData.baseScale = 1;
  g.userData.armL = new THREE.Object3D(); g.userData.armR = new THREE.Object3D();
  return g;
}
const mesh = makeEnemyMesh();
actx.enemyBattleModels.push(mesh);
const DUR = tm.BOLT_MOTION.duration;
mesh.userData.atkAnim = { start: clock.t, duration: DUR, dir: { x: 0, z: 1.45 }, type: 'bolt', baseX: 0.5, baseZ: -1.2, baseY: 0, meta: { element: 'dark' }, isEnemy: true };
const at = (ratio) => { clock.t = mesh.userData.atkAnim ? mesh.userData.atkAnim.start + DUR * ratio : clock.t; actx.update(); };
at(0.3);
check('溜め: のけぞり(rotation.x<0)・少し浮く・少し大きくなる', mesh.rotation.x < -0.1 && mesh.position.y > 0.02 && mesh.scale.x > 1.02, `rot=${mesh.rotation.x} y=${mesh.position.y} s=${mesh.scale.x}`);
check('溜め: 両腕を上げている(腕が大きく回る)', mesh.userData.armL.rotation.x < -0.8 && mesh.userData.armR.rotation.x < -0.8);
check('溜め: 前へ突っ込まない(横にもずれない)', Math.abs(mesh.position.x - 0.5) < 1e-9 && mesh.position.z <= -1.2 + 1e-9);
check('攻撃音は溜め中には鳴らない', attackSfx.length === 0);
const rotBefore = mesh.rotation.x;
at(0.5);
check('撃つ瞬間: 反動で前のめり(のけぞりより前へ傾く)・カメラが少し揺れる', mesh.rotation.x > rotBefore && shakes >= 1, `rot=${mesh.rotation.x} shakes=${shakes}`);
check('攻撃音は発射の瞬間に一度だけ鳴る', attackSfx.length === 1 && attackSfx[0] === 'bolt');
at(0.52); at(0.55);
check('カメラの揺れは1回だけ(撃つたびに何度も揺れない)', shakes === 1, String(shakes));
check('攻撃音が後続フレームで重複しない', attackSfx.length === 1);
at(0.8);
check('余韻: 元の姿勢に向かって戻っていく', Math.abs(mesh.rotation.x) < 0.24 && mesh.position.y === 0);
at(1.0);
check('終了: 位置・向き・大きさがぴったり元に戻り、アニメの状態が消える', mesh.position.x === 0.5 && mesh.position.y === 0 && mesh.position.z === -1.2 && mesh.rotation.x === 0 && mesh.scale.x === 1 && !mesh.userData.atkAnim && settles === 1);

/* ---------------------------------------------------------
   3b. 被弾方向の反応
--------------------------------------------------------- */
console.log('\n[triggerHitReaction] 攻撃者の方向へ反応する');
const hitFnStart = fxSrc.indexOf('function triggerHitReaction');
const hitFnEnd = fxSrc.indexOf('\nfunction triggerDefendMotion', hitFnStart);
const hitFnSrc = fxSrc.slice(hitFnStart, hitFnEnd);
const hitCtx = {
  window: {
    HAPTICS: { hit: () => {}, bigHit: () => {} },
    setCharacterEmotion: () => {},
  },
  battleNow: () => clock.t,
  battleFxStepSeconds: (prevMs, nowMs) => (!(prevMs > 0) || !(nowMs > prevMs)) ? 1 / 60 : Math.min(0.05, (nowMs - prevMs) / 1000),
  triggerHitEmissiveFlash: () => {},
  triggerHitStop: () => {},
  setBattleSlowMotion: () => {},
  triggerCameraShake: () => {},
  triggerBattleFlash: () => {},
  spawnImpactDust: () => {},
  SFX: { hitByDamage: () => {} },
};
vm.createContext(hitCtx);
vm.runInContext(strip('hit.ts', hitFnSrc) + '\nthis.trigger = triggerHitReaction;', hitCtx);
clock.t = 200000;
const hitSource = new THREE.Group();
hitSource.position.set(1, 0, 0);
const hitTarget = new THREE.Group();
hitTarget.position.set(0, 0, 0);
hitTarget.userData.baseX = 0;
hitTarget.userData.baseZ = 0;
hitTarget.userData.baseScale = 1;
hitCtx.trigger(hitTarget, { sourceMesh: hitSource });
check('ヒット反応は攻撃者から離れる水平方向を保存する',
  hitTarget.userData.hitAnim.directionX === -1 && hitTarget.userData.hitAnim.directionZ === 0);
actx.allyModels.push(hitTarget);
clock.t = 200088;
actx.update();
check('攻撃者が横にいるとき、被弾モデルも横へノックバックする', hitTarget.position.x < 0, String(hitTarget.position.x));
actx.allyModels.pop();

/* ---------------------------------------------------------
   4. 弾の演出 (spawnBoltProjectileFX)
--------------------------------------------------------- */
console.log('\n[spawnBoltProjectileFX] 弾の演出');
// 弾の演出が使う経過秒ヘルパーはスライス範囲外(ファイル冒頭)にあるため実物を読み込む
const battleFxStepSeconds = vm.runInNewContext(
  strip('fx-step.ts', between('function battleFxStepSeconds', '/* 総攻撃は')) + '\nbattleFxStepSeconds;',
  { window: {} },
);
const fxFnStart = fxSrc.indexOf('function spawnBoltProjectileFX');
const fxFnEnd = fxSrc.indexOf('window.spawnBoltProjectileFX', fxFnStart);
const fxFnSrc = fxSrc.slice(fxFnStart, fxFnEnd);
const scene = new THREE.Scene();
const raf = [];
let castSfx = [];
const fctx = {
  THREE, console, Math, Infinity, battleFxStepSeconds, window: { battleScene: scene },
  ELEMENT_EFFECT_COLORS: { fire: 0xff5522, water: 0x3fa8ff, nature: 0x4fae4f, dark: 0x8a3fe0, light: 0xffe066 },
  BOLT_MOTION: tm.BOLT_MOTION,
  battleNow: () => clock.t,
  battleFxStepSeconds: (prevMs, nowMs) => (!(prevMs > 0) || !(nowMs > prevMs)) ? 1 / 60 : Math.min(0.05, (nowMs - prevMs) / 1000),
  markBattleTransient: (n) => { n.userData = n.userData || {}; n.userData.battleTransient = true; return n; },
  SFX: { elementCast: (el) => castSfx.push(el) },
  requestAnimationFrame: (fn) => { raf.push(fn); },
};
vm.createContext(fctx);
vm.runInContext(strip('fx.ts', fxFnSrc) + '\nthis.spawn = spawnBoltProjectileFX;', fctx);
const stepFx = () => { const fns = raf.splice(0); fns.forEach(f => f()); };

const attacker = makeEnemyMesh();
// 2026/12/09 追加: 弾の発射口の向きは陣営で決まるので、敵として登録しておく
fctx.window.enemyBattleModels = [attacker];
const victim = new THREE.Group(); victim.position.set(-1.4, 0, 1.8);
clock.t = 500000;
const t0 = clock.t;
fctx.spawn(attacker, victim, 'dark');
const orbOf = () => scene.children.find(c => c.userData && c.userData.battleTransient && c.children.length === 2);
const orb = orbOf();
check('発射口に光の玉が現れ(小さいところから)、敵の前・胸の高さにある', !!orb && orb.scale.x < 0.2 && orb.position.y > 0.5 && orb.position.z > attacker.userData.baseZ);
check('弾と尾の2つの一時演出が、戦闘シーンに追加されている(戦闘終了の片付け対象)', scene.children.filter(c => c.userData && c.userData.battleTransient).length === 2);
clock.t = t0 + DUR * 0.3; stepFx();
check('溜めのあいだ、光の玉が大きくなる', orb.scale.x > 0.5, String(orb.scale.x));
check('溜めのあいだは、まだ発射口にいて(動いていない)、発射音も鳴っていない', Math.abs(orb.position.x - 0.5) < 1e-6 && castSfx.length === 0);
clock.t = t0 + DUR * 0.46 + 5; stepFx();
check('撃つ瞬間に、属性の発射音が1回鳴る', castSfx.length === 1 && castSfx[0] === 'dark');
clock.t = t0 + DUR * 0.6; stepFx();
const mid = { x: orb.position.x, z: orb.position.z };
check('飛行中: 発射口と相手のあいだにいる(相手の方向へ進んでいる)', mid.x < 0.5 && mid.x > -1.4 && mid.z > -0.7 && mid.z < 1.8, JSON.stringify(mid));
check('飛行中: 光の粒の尾を引いている', scene.children.some(c => c.userData && c.userData.battleTransient && c.children.length > 0 && c.children.length !== 2) || scene.children.length >= 2);
clock.t = t0 + DUR * 0.73; stepFx();
check('当たる直前: 相手のすぐ近く(1以内)まで来ている', Math.hypot(orb.position.x - (-1.4), orb.position.z - 1.8) < 1.0, `d=${Math.hypot(orb.position.x + 1.4, orb.position.z - 1.8)}`);
check('発射音は撃つ瞬間の1回だけ(飛行中に鳴り続けない)', castSfx.length === 1);
clock.t = t0 + DUR * 0.74 + 100; stepFx(); stepFx();
check('当たった後は、弾も尾も戦闘シーンから消えている(何も残らない)', scene.children.filter(c => c.userData && c.userData.battleTransient).length === 0, String(scene.children.length));
check('消えたあと、アニメの更新が回り続けない(予約が空)', raf.length === 0, String(raf.length));

// 戦闘が途中で終わって、一時演出が片付けられた場合: 弾の更新は止まり、エラーにならない
const scene2 = new THREE.Scene(); fctx.window.battleScene = scene2;
clock.t = 900000; const u0 = clock.t;
fctx.spawn(attacker, victim, 'water');
scene2.children.slice().forEach(c => scene2.remove(c)); // 片付け(clearBattleTransientEffects 相当)
clock.t = u0 + 400; let threw = false; try { stepFx(); } catch (e) { threw = true; }
check('戦闘が途中で終わって片付けられても、エラーにならず、更新も止まる', !threw && raf.length === 0);
fctx.window.battleScene = scene;
// 相手が分からないとき: まっすぐ前へ撃つ(エラーにならない)
const scene3 = new THREE.Scene(); fctx.window.battleScene = scene3;
clock.t = 1300000; const w0 = clock.t;
let threw2 = false; try { fctx.spawn(attacker, null, 'fire'); clock.t = w0 + DUR * 0.7; stepFx(); } catch (e) { threw2 = true; }
const orb3 = scene3.children.find(c => c.children.length === 2);
check('狙う相手が分からないときも落ちず、まっすぐ前(+z)へ飛ぶ', !threw2 && !!orb3 && orb3.position.z > attacker.userData.baseZ + 0.5);
check('バトルシーンが無いとき(シーン未準備)は何もせず落ちない', (() => { fctx.window.battleScene = undefined; try { fctx.spawn(attacker, victim, 'dark'); return true; } catch (e) { return false; } })());

/* ---------------------------------------------------------
   4c. ボス武器の命中を本体モーションへ同期
--------------------------------------------------------- */
console.log('\n[spawnUltimateWeaponFX] ボス武器の命中同期');
const weaponStart = fxSrc.indexOf('function spawnUltimateWeaponFX');
const weaponEnd = fxSrc.indexOf('\n}\n', weaponStart) + 3;
const weaponSrc = fxSrc.slice(weaponStart, weaponEnd);
// 2026/12/03 追加(dg): spawnUltimateWeaponFX は必殺技の間だけ常駐の武器を隠す関数
// (hideHeldWeaponForUltimate / restoreHeldWeaponAfterUltimate)に依存しているので、
// 抜き出して実行するときは一緒に抜き出す。
const hideStart = fxSrc.indexOf('function hideHeldWeaponForUltimate');
const hideEnd = fxSrc.indexOf('\n}\n', hideStart) + 3;
const hideSrc = fxSrc.slice(hideStart, hideEnd);
const restoreStart = fxSrc.indexOf('function restoreHeldWeaponAfterUltimate');
const restoreEnd = fxSrc.indexOf('\n}\n', restoreStart) + 3;
const restoreSrc = fxSrc.slice(restoreStart, restoreEnd);
const weaponScene = new THREE.Scene();
const weaponRaf = [];
const weaponHits = [];
const weaponBoss = new THREE.Group();
weaponBoss.position.set(0, 0, -1);
weaponBoss.userData.baseX = 0;
weaponBoss.userData.baseZ = -1;
// 2026/12/03 追加(dg): 常駐の武器を持っているボス(右手のミニ剣)を再現する。
const heldWeapon = new THREE.Group();
weaponBoss.userData.weaponMesh = heldWeapon;
const weaponClock = { t: 0 };
const weaponCtx = {
  THREE, Math, window: { enemyBattleModels: [weaponBoss] },
  ULTIMATE_WEAPON_CONFIGS: { testHammer: { style: 'smash', color: 0xffffff }, testSlash: { style: 'slash', color: 0xc8e0a0 } },
  battleScene: weaponScene,
  battleNow: () => weaponClock.t,
  battleFxStepSeconds: (prevMs, nowMs) => (!(prevMs > 0) || !(nowMs > prevMs)) ? 1 / 60 : Math.min(0.05, (nowMs - prevMs) / 1000),
  getAttackMotionDuration: tm.getAttackMotionDuration,
  getAttackMotionStrikeDelay: tm.getAttackMotionStrikeDelay,
  buildUltimateWeaponMesh: () => new THREE.Group(),
  markBattleTransient: node => { node.userData.battleTransient = true; return node; },
  spawnElementEffect: () => {},
  easeOutBack: t => t,
  easeInCubic: t => t * t * t,
  easeOutCubic: t => 1 - Math.pow(1 - t, 3),
  triggerShockwave: () => weaponHits.push('shockwave'),
  triggerCameraShake: () => weaponHits.push('shake'),
  triggerBattleFlash: () => weaponHits.push('flash'),
  disposeModel: () => {},
  requestAnimationFrame: fn => weaponRaf.push(fn),
};
vm.createContext(weaponCtx);
vm.runInContext(strip('weapon.ts', hideSrc + '\n' + restoreSrc + '\n' + weaponSrc) + '\nthis.spawn = spawnUltimateWeaponFX;', weaponCtx);
weaponClock.t = 200000;
weaponCtx.spawn(weaponBoss, 'testHammer', { x: 0, z: 1 });
// 2026/12/03 追加(dg): 必殺技の演出中は常駐の武器が隠れていて、2本に見えない。
check('必殺技の演出中は常駐の武器が隠れている', heldWeapon.visible === false);
const hammer = weaponScene.children[0];
const stepWeapon = ms => {
  weaponClock.t = 200000 + ms;
  weaponRaf.splice(0).forEach(fn => fn());
};
stepWeapon(tm.getAttackMotionStrikeDelay('smash', true) - 16);
check('本体の命中フレームより前に、武器の衝撃が先走らない', !hammer.userData.hit && weaponHits.length === 0);
stepWeapon(tm.getAttackMotionStrikeDelay('smash', true));
check('ハンマーの衝撃・カメラ・フラッシュが本体の命中比率(56%)で同時に発生する',
  hammer.userData.hit && hammer.userData.hitAt === 0.56 && weaponHits.join() === 'shockwave,shake,flash',
  JSON.stringify({ hitAt: hammer.userData.hitAt, weaponHits }));
stepWeapon(tm.getAttackMotionDuration('smash', true) + 16);
check('必殺技の演出が終わったら常駐の武器が戻っている', heldWeapon.visible === true);
// 追撃・通常攻撃の剣振り: 武器が踏み込む体に追従し、体の前に出て、軌跡の弧が見える
weaponClock.t = 300000;
weaponBoss.position.set(0, 0, -1);
weaponCtx.spawn(weaponBoss, 'testSlash', { x: 0, z: 1 });
const slashGroup = weaponScene.children.find(c => c !== heldWeapon && c.geometry === undefined);
const slashArc = weaponScene.children.find(c => c.geometry && c.geometry.type === 'RingGeometry');
const stepSlash = ms => { weaponClock.t = 300000 + ms; weaponRaf.splice(0).forEach(fn => fn()); };
weaponBoss.position.set(0.8, 0, 0.6); // 本体が相手の前まで踏み込んだ状態
stepSlash(tm.getAttackMotionStrikeDelay('slash', true));
check('剣が踏み込んだ体に追従して体の前に出る', !!slashGroup && slashGroup.position.x > 0.8 && slashGroup.position.z > weaponBoss.position.z + 0.5,
  slashGroup ? JSON.stringify({ x: slashGroup.position.x, z: slashGroup.position.z, bossZ: weaponBoss.position.z }) : 'no group');
check('斬撃の軌跡の弧が命中時に見える', !!slashArc && slashArc.visible && slashArc.material.opacity > 0.3,
  slashArc ? 'opacity=' + slashArc.material.opacity : 'no arc');
stepSlash(tm.getAttackMotionDuration('slash', true) + 16);
check('剣と軌跡は演出終了で片付く', !weaponScene.children.includes(slashGroup) && !weaponScene.children.includes(slashArc));

// ブレス必殺は薙ぎ払い版 (spawnBreathSweepFX) が本番経路。旧ビーム版は削除済み
check('旧ビーム版 spawnBreathBeamFX は削除済み', !fxSrc.includes('function spawnBreathBeamFX'));
const breathStart = fxSrc.indexOf('function spawnBreathSweepFX');
// 関数自体の閉じ括弧(行頭の「}」)で切り出す。
const breathEnd = fxSrc.indexOf('\n}\n', breathStart) + 3;
// 2026/12/15: 発射口は breathMuzzlePosition(龍は頭の骨、他は従来位置)に
// 共通化されたため、切り出しにその関数も含める。
const muzzleStart = fxSrc.indexOf('function breathMuzzlePosition');
const muzzleEnd = fxSrc.indexOf('\n}\n', muzzleStart) + 3;
const breathSrc = fxSrc.slice(muzzleStart, muzzleEnd) + fxSrc.slice(breathStart, breathEnd);
check('spawnBreathSweepFX を抜き出せた', breathStart >= 0 && breathSrc.includes('spawnBreathSweepFX'));
const breathScene = new THREE.Scene();
const breathRaf = [];
const breathShakes = [];
const breathBoss = new THREE.Group();
breathBoss.userData.baseX = 0;
breathBoss.userData.baseZ = -1;
const breathTargets = [-2, 0, 2].map((x) => { const g = new THREE.Group(); g.position.set(x, 0, 2); return g; });
const breathCtx = {
  THREE, Math,
  window: { triggerCameraShake: (v) => breathShakes.push(v) },
  ELEMENT_EFFECT_COLORS: { nature: 0x4fae4f },
  battleScene: breathScene,
  battleNow: () => weaponClock.t,
  battleFxStepSeconds: (prevMs, nowMs) => (!(prevMs > 0) || !(nowMs > prevMs)) ? 1 / 60 : Math.min(0.05, (nowMs - prevMs) / 1000),
  markBattleTransient: node => { node.userData.battleTransient = true; return node; },
  disposeModel: () => {},
  requestAnimationFrame: fn => breathRaf.push(fn),
};
vm.createContext(breathCtx);
vm.runInContext(strip('breath.ts', breathSrc) + '\nthis.spawn = spawnBreathSweepFX;', breathCtx);
weaponClock.t = 500000;
breathCtx.spawn(breathBoss, 'nature', breathTargets, 280, { x: 0, z: 1 });
const breathGroup = breathScene.children[0];
check('breath の薙ぎ払いが戦闘シーンに出る', !!breathGroup && breathGroup.userData.battleTransient === true);
check('breath の発射で画面が揺れる', breathShakes.length === 1);
const breathHeadWorldX = () => {
  breathGroup.updateMatrixWorld(true);
  const head = breathGroup.children.find(c => c.geometry && c.geometry.type === 'SphereGeometry');
  const v = new THREE.Vector3();
  head.getWorldPosition(v);
  return v.x;
};
const stepBreath = ms => {
  weaponClock.t = 500000 + ms;
  breathRaf.splice(0).forEach(fn => fn());
};
stepBreath(0);
const breathXStart = breathHeadWorldX();
stepBreath(560); // 3人ぶんの薙ぎ払い (2区間×280ms) が終わる時刻
const breathXEnd = breathHeadWorldX();
check('breath の先端が列を左から右へ薙ぎ払う', breathXStart < -1 && breathXEnd > 1,
  `start=${breathXStart} end=${breathXEnd}`);
stepBreath(760); // 薙ぎ払い560ms + 残り200ms で消える
check('breath の演出は終了で片付く', !breathScene.children.includes(breathGroup));
// 2026/12/15: 龍のビームは頭の骨(口元)から出る。他のキャラは従来位置。
vm.runInContext('this.muzzle = breathMuzzlePosition;', breathCtx);
const dragonMesh = new THREE.Group();
dragonMesh.position.set(0, 0, -2.9);
dragonMesh.scale.set(1.48, 1.48, 1.48);
dragonMesh.userData.isDragonKing = true;
dragonMesh.userData.baseX = 0; dragonMesh.userData.baseZ = -2.9;
const headBone = new THREE.Object3D();
headBone.position.set(0, 1.9, 0.9);
dragonMesh.add(headBone);
dragonMesh.userData.dragonHeadBone = headBone;
dragonMesh.updateMatrixWorld(true);
const dragonMuzzle = breathCtx.muzzle(dragonMesh, { x: 0, z: 1 }, true);
check('龍の発射口は頭の骨の位置+正面(胴体の下・高さ1.05固定ではない)',
  dragonMuzzle.y > 2.5 && dragonMuzzle.z > -1.2,
  JSON.stringify(dragonMuzzle));
const normalMuzzle = breathCtx.muzzle(breathBoss, { x: 0, z: 1 }, true);
check('通常ボスの発射口は従来どおり(中心・高さ1.05)',
  normalMuzzle.x === 0 && normalMuzzle.y === 1.05 && Math.abs(normalMuzzle.z - (-0.3)) < 0.001,
  JSON.stringify(normalMuzzle));

/* ---------------------------------------------------------
   4b. 近接攻撃の向き直し (triggerAttackMotion)
--------------------------------------------------------- */
console.log('\n[triggerAttackMotion] 近接攻撃は、狙った相手の方向へ斜めに踏み込む');
const trigStart = fxSrc.indexOf('/** 狙った相手の方向へ斜めに踏み込む動き');
const trigEnd = fxSrc.indexOf('/* ---------------------------------------------------------\n   遠距離の弾の攻撃「bolt」の弾の演出');
const trigSrc = fxSrc.slice(trigStart, trigEnd);
let boltSpawns = 0;
const enemyMeshes = [];
const tctx2 = {
  THREE, console, Math, performance: { now: () => 0 },
  window: { enemyBattleModels: enemyMeshes, ENEMY_TYPES: enemies },
  ELEMENT_EFFECT_COLORS: { fire: 0xff5522, water: 0x3fa8ff, nature: 0x4fae4f, dark: 0x8a3fe0, light: 0xffe066 },
  battleNow: () => 0, battleFxStepSeconds: (prevMs, nowMs) => (!(prevMs > 0) || !(nowMs > prevMs)) ? 1 / 60 : Math.min(0.05, (nowMs - prevMs) / 1000), battleActionVariant: 'default',
  battleFxStepSeconds: (prevMs, nowMs) => (!(prevMs > 0) || !(nowMs > prevMs)) ? 1 / 60 : Math.min(0.05, (nowMs - prevMs) / 1000),
  BOLT_MOTION: tm.BOLT_MOTION,
  getAttackMotionDuration: tm.getAttackMotionDuration,
  spawnBoltProjectileFX: () => { boltSpawns++; },
  spawnDashTrailFX: () => {},
};
vm.createContext(tctx2);
vm.runInContext(strip('trig.ts', trigSrc) + '\nthis.trigger = triggerAttackMotion; this.AIMABLE = ENEMY_AIMABLE_MOTIONS;', tctx2);
const foe = makeEnemyMesh(); enemyMeshes.push(foe);        // 敵: (0.5, -1.2)
const ally = new THREE.Group(); ally.position.set(-1.4, 0, 1.8); // 味方: 左前
const allyRight = new THREE.Group(); allyRight.position.set(2.2, 0, 1.8);
const dirOf = (m, type, target, attacker = foe) => { delete attacker.userData.atkAnim; tctx2.trigger(attacker, { x: 0, z: 1 }, type, { element: 'fire', targetMesh: target }); return attacker.userData.atkAnim.dir; };
check('近接系の動きは、5種類(ふつう/回る/跳ぶ/ゆれる/転がる)だけが対象', tctx2.AIMABLE.slice().sort().join() === 'jump,normal,roll,spin,wobble');
let d = dirOf(foe, 'roll', ally);
check('左前の味方を狙うと、左(-x)へ斜めに踏み込む(前進の大きさは今までと同じ1.45)', d.x < 0 && Math.abs(d.z - 1.45) < 1e-9, JSON.stringify(d));
d = dirOf(foe, 'roll', allyRight);
check('右前の味方を狙うと、右(+x)へ斜めに踏み込む', d.x > 0, JSON.stringify(d));
const farLeft = new THREE.Group(); farLeft.position.set(-9, 0, 1.8);
d = dirOf(foe, 'jump', farLeft);
check('横へのずれは、前進の半分までで頭打ち(隣の味方に突き抜けない)', Math.abs(d.x) <= 1.45 * 0.5 + 1e-9 && Math.abs(Math.abs(d.x) - 0.725) < 1e-9, JSON.stringify(d));
const ahead = new THREE.Group(); ahead.position.set(0.5, 0, 1.8);
d = dirOf(foe, 'normal', ahead);
check('真正面の味方を狙うと、横にずれず今までどおり', Math.abs(d.x) < 1e-9 && Math.abs(d.z - 1.45) < 1e-9);
check('5種類の近接系の動きすべてで向きが効く', ['normal', 'spin', 'jump', 'wobble', 'roll'].every(t => dirOf(foe, t, ally).x < 0));
const behind = new THREE.Group(); behind.position.set(-1.4, 0, -1.0);
d = dirOf(foe, 'roll', behind);
check('相手が敵より後ろ・ほぼ同じ奥行き(toZ<=0.5)のときは、ずらさず今までどおり(ゼロ割や急な横滑りを避ける)', d.x === 0 && Math.abs(d.z - 1.45) < 1e-9);
d = dirOf(foe, 'roll', null);
check('狙う相手が分からないときは、今までどおりまっすぐ前', d.x === 0 && d.z > 1.4);
d = dirOf(foe, 'slash', ally);
check('武器の動き(slash)も、狙った相手の方向へ斜めに踏み込む(武器持ちの通常攻撃のため)', d.x < 0 && Math.abs(d.z - 1.45) < 1e-9, JSON.stringify(d));
d = dirOf(foe, 'bodyslam', ally);
check('体当たり(bodyslam)も、今までどおり', d.x === 0);
const alliedAttacker = new THREE.Group(); alliedAttacker.position.set(0, 0, 2); alliedAttacker.userData.baseX = 0; alliedAttacker.userData.baseZ = 2;
d = dirOf(alliedAttacker, 'roll', ally, alliedAttacker);
check('味方の攻撃は、向きを変えない(この変更は敵の攻撃だけ)', d.x === 0 && d.z === 1);
boltSpawns = 0; dirOf(foe, 'bolt', ally);
check('bolt のときは、弾の演出が呼ばれる(向きは弾が相手へ飛ぶので、体の向きは変えない)', boltSpawns === 1 && foe.userData.atkAnim.dir.x === 0);

/* ---------------------------------------------------------
   5. つなぎ込み
--------------------------------------------------------- */
console.log('\n[配線] 敵の通常攻撃・カメラ・窓公開');
const uiSrc = read('js/battle-ui.ts');
check('敵の通常攻撃は、表から動きを選び、狙った相手(targetModel)を弾に渡している',
  /window\.pickEnemyNormalMotion\(e\.type, rand\)/.test(uiSrc) && /\{ element: e\.type \? e\.type\.element : null, targetMesh: targetModel, explosion: explosionFlag \}/.test(uiSrc));
check('表が使えない場合は、従来どおりの均等なランダムに戻る(保険)', /rand < 0\.2 \? 'spin' : rand < 0\.4 \? 'jump' : rand < 0\.6 \? 'wobble' : rand < 0\.8 \? 'roll' : 'normal'/.test(uiSrc));
check('ダメージが入る瞬間は、これまでどおり getAttackMotionStrikeDelay(動きごとの当たる瞬間)で決まる', /getAttackMotionStrikeDelay\(motionUsed, true\)/.test(uiSrc));
check('bolt のときカメラは「引き(wide)」で、弾が飛ぶ様子が見える', /case 'bolt': return 'wide';/.test(read('js/battle-camera.ts')));
check('triggerAttackMotion は、bolt のときだけ弾の演出を始め、失敗してもダメージ処理を止めない', /if \(type === 'bolt'\) \{\n\s*try \{ spawnBoltProjectileFX\(mesh, \(meta && meta\.targetMesh\) \|\| null, \(meta && meta\.element\) \|\| 'light'\); \} catch \(e\)/.test(fxSrc));
check('window に spawnBoltProjectileFX / pickEnemyNormalMotion / getEnemyMotionPool / ENEMY_MOTION_RULES が公開されている',
  ['spawnBoltProjectileFX', 'pickEnemyNormalMotion', 'getEnemyMotionPool', 'ENEMY_MOTION_RULES'].every(n => new RegExp(`window\\.${n} = ${n};`).test(fxSrc)));

console.log(`\nenemy motion test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
