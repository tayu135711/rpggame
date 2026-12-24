/*
  バフ・回復のモーションとボスのモーション・待機モーションのテスト (2026/12/03 第14弾 di 追加)
   ・支援モーションの役割ごとの大きさ: バフは両腕を上げて大きく跳ぶ、回復は1回転、
     復活がいちばん大きく跳ぶ、デバフは後ろに下がって右腕を突き出す。終わったら元の姿勢に戻る
   ・受ける側の反応: 回復・バフ・復活・デバフを受けた側も跳ねる
   ・リング演出: 2重のリング+回復・復活は光の粒が舞う。役割ごとの色が違う
   ・ボスの「ため」: 1.20倍まで大きくなり、体が震え、足元に属性色の光の輪が脈打つ
   ・ボスの待機モーション: 種類ごとに動きが大きく、ボスごとに個性が出る
   ・いやしの泉: 両腕を前に出す(胴体を突き抜けない)。腕の動きの詳細は test_heal_spring_motion.js で見る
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

// 演出スライスが使う経過秒ヘルパーはスライス範囲外(ファイル冒頭)にあるため実物を読み込む
const battleFxStepSeconds = vm.runInNewContext(
  strip('fx-step.ts', between('function battleFxStepSeconds', '/* 総攻撃は')) + '\nbattleFxStepSeconds;',
  { window: {} },
);
// 2026/12/16 追随(loop15): ため輪がモデル実寸(battleModelWorldMetrics)で寸法を決めるようになったため実物を渡す
const battleModelWorldMetrics = vm.runInNewContext(
  strip('fx-metrics.ts', between('function battleModelWorldMetrics', 'interface BossEntranceProfile')) + '\nbattleModelWorldMetrics;',
  { window: {} },
);

/* 偽の時計と rAF。モーションは battleNow() と requestAnimationFrame で進む */
let now = 100000;
const frames = [];
const raf = (fn) => { frames.push(fn); return frames.length; };
const drainOne = () => { const f = frames.shift(); if (f) f(); };
const fakeScene = {
  children: [],
  add(o) { this.children.push(o); },
  remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); },
};
let heroClip = '';
const baseCtx = {
  THREE, Math, console, battleFxStepSeconds, battleModelWorldMetrics,
  window: {
    battleScene: fakeScene,
    playBlockyHeroClip: (_m, clip) => { heroClip = clip; },
    disposeModel: () => {},
  },
  battleNow: () => now,
  // 2026/12/15 追随(loop8): 粒子ステップ化で battleFxStepSeconds を使うようになった。実物と同じ式を渡す。
  battleFxStepSeconds: (prevMs, nowMs) => (!(prevMs > 0) || !(nowMs > prevMs)) ? 1 / 60 : Math.min(0.05, (nowMs - prevMs) / 1000),
  requestAnimationFrame: raf,
  markBattleTransient: (o) => { o.userData = o.userData || {}; o.userData.battleTransient = true; return o; },
  ELEMENT_EFFECT_COLORS: { fire: 0xff5522, water: 0x3fa8ff, nature: 0x4fae4f, dark: 0x8a3fe0, light: 0xffe066 },
};
function runSlice(src, apiNames) {
  const ctx = { ...baseCtx, window: { ...baseCtx.window } };
  vm.createContext(ctx);
  vm.runInContext(strip('slice.ts', src) + `\nthis.api = { ${apiNames.join(', ')} };`, ctx);
  ctx.api.__ctx = ctx;
  return ctx.api;
}

const rot = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } });
const makeMesh = (opts = {}) => ({
  id: opts.id ?? 7,
  position: { x: 0, y: 0, z: 0 },
  rotation: rot(),
  scale: { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
  userData: {
    baseScale: 1,
    isBoss: !!opts.isBoss,
    bossName: opts.bossName || '',
    armL: opts.arms ? { rotation: rot() } : undefined,
    armR: opts.arms ? { rotation: rot() } : undefined,
    legL: opts.legs ? { rotation: rot() } : undefined,
    legR: opts.legs ? { rotation: rot() } : undefined,
    isBlockyHero: !!opts.hero,
  },
});

/* ---------------------------------------------------------
   1. 役割ごとのモーションの表(関数の中にある)
--------------------------------------------------------- */
console.log('\n[triggerSupportSkillMotion] 役割ごとの大きさ(表)');
const fnSrc = between('function triggerSupportSkillMotion', 'function triggerSupportTargetReaction');
check('5つの役割(バフ・挑発・回復・復活・デバフ)の表がある',
  ['buff:', 'taunt:', 'heal:', 'revive:', 'debuff:'].every((r) => fnSrc.includes(r)));
check('期間は構え→発動→拡散→余韻が読める長さ(バフ・回復 1750ms、挑発・デバフ 1650ms、復活 2050ms)',
  /buff: \{ duration: 1750,/.test(fnSrc) && /taunt: \{ duration: 1650,/.test(fnSrc)
    && /heal: \{ duration: 1750,/.test(fnSrc) && /debuff: \{ duration: 1650,/.test(fnSrc)
    && /revive: \{ duration: 2050,/.test(fnSrc));
check('長さの表と getSupportSkillMotionDuration が一致する',
  fxSrc.includes("const durations: Record<string, number> = { buff: 1750, taunt: 1650, heal: 1750, revive: 2050, debuff: 1650 };"));
check('桜餅は専用のほくほくモーション(supportStyle: hokuhoku)',
  fxSrc.includes("supportStyle: 'hokuhoku'") && fnSrc.includes('isHokuhoku'));
check('桜餅全体バフは SAKURAMOCHI_BUFF_MOTION に設定値を切り出し、総尺1950ms・粒子16個以内',
  fxSrc.includes('const SAKURAMOCHI_BUFF_MOTION')
    && /durationMs: 1950/.test(fxSrc)
    && /steamCount: 6, grainCount: 10/.test(fxSrc)
    && fnSrc.includes('sakuraVariant'));
check('復活がいちばん大きく跳ぶ(0.46)。バフ(0.34)も回復(0.26)より大きい',
  /revive: \{[^}]*hop: 0\.46/.test(fnSrc) && /buff: \{[^}]*hop: 0\.34/.test(fnSrc)
    && /heal: \{[^}]*hop: 0\.26/.test(fnSrc));
check('バフは前に出る(0.42)。デバフだけ後ろに下がる(-0.26)し、身を引くように沈む(hopがマイナス)',
  /buff: \{[^}]*forward: 0\.42/.test(fnSrc) && /debuff: \{[^}]*forward: -0\.26/.test(fnSrc)
    && /debuff: \{[^}]*hop: -0\.06/.test(fnSrc));
check('回復は1回転(2π)、復活は半回転(π)。バフ・挑発・デバフは回らない',
  /heal: \{[^}]*spin: Math\.PI \* 2/.test(fnSrc) && /revive: \{[^}]*spin: Math\.PI,/.test(fnSrc)
    && /buff: \{[^}]*spin: 0,/.test(fnSrc) && /taunt: \{[^}]*spin: 0,/.test(fnSrc)
    && /debuff: \{[^}]*spin: 0,/.test(fnSrc));
check('どの役割も両腕を上げる(armRaise > 0)。挑発は腕をいちばん広げる',
  /buff: \{[^}]*armRaise: 1\.25/.test(fnSrc) && /taunt: \{[^}]*armSpread: 0\.65/.test(fnSrc)
    && /buff: \{[^}]*armSpread: 0\.35/.test(fnSrc));
const motionApi = runSlice(
  between('const SAKURAMOCHI_BUFF_MOTION', 'function triggerItemUseMotion'),
  ['SAKURAMOCHI_BUFF_MOTION', 'triggerSupportSkillMotion', 'triggerSupportTargetReaction'],
);

/* ---------------------------------------------------------
   2. 支援モーションの動き(本物の動きを偽のモデルで動かす)
--------------------------------------------------------- */
console.log('\n[triggerSupportSkillMotion] 役割ごとの動き');
const approx = (a, b, eps = 0.02) => Math.abs(a - b) < eps;
// モーションを呼んで、指定した時刻まで1フレーム進める
function runMotion(role, mesh, atMs, skillName) {
  frames.length = 0;
  now = 100000;
  motionApi.triggerSupportSkillMotion(mesh, role, skillName);
  now = 100000 + atMs;
  drainOne();
}
let m = makeMesh({ arms: true });
runMotion('buff', m, 735); // 1750msの42%=発動の山
check('バフ: 中間で大きく跳ぶ(高さ0.34)し、前に出る(0.42)',
  approx(m.position.y, 0.34) && approx(m.position.z, 0.42), `y=${m.position.y} z=${m.position.z}`);
check('バフ: 中間で両腕を上げる(前に1.25)',
  approx(m.userData.armL.rotation.x, -1.25) && approx(m.userData.armR.rotation.x, -1.25),
  `armL.x=${m.userData.armL.rotation.x} armR.x=${m.userData.armR.rotation.x}`);
m = makeMesh({ arms: true });
runMotion('buff', m, 1750);
check('バフ: 終わったら位置・向き・腕が元に戻る',
  m.position.x === 0 && m.position.y === 0 && m.position.z === 0
    && m.rotation.y === 0 && m.rotation.z === 0
    && m.userData.armL.rotation.x === 0 && m.userData.armR.rotation.x === 0);

m = makeMesh({ arms: true });
runMotion('heal', m, 875);
check('回復: 中間で半回転している(向きがπだけ変わる)',
  approx(m.rotation.y, Math.PI), `rotY=${m.rotation.y}`);
m = makeMesh({ arms: true });
runMotion('heal', m, 735); // 1750msの42%=発動の山
check('回復: 発動の山で両手を前に出す(腕が前に1.0)',
  approx(m.userData.armL.rotation.x, -1.0) && approx(m.userData.armR.rotation.x, -1.0));
m = makeMesh({ arms: true });
runMotion('heal', m, 1750);
check('回復: 1回転しても終わったら向きが元に戻る', m.rotation.y === 0 && m.position.y === 0);

m = makeMesh({ arms: true });
runMotion('revive', m, 861); // 2050msの42%=発動の山
check('復活: 中間でいちばん大きく跳ぶ(高さ0.46)',
  approx(m.position.y, 0.46), `y=${m.position.y}`);
m = makeMesh({ arms: true });
runMotion('revive', m, 2050);
check('復活: 終わったら位置・向きが元に戻る', m.position.y === 0 && m.rotation.y === 0);

m = makeMesh({ arms: true });
runMotion('debuff', m, 693); // 1650msの42%=発動の山
check('デバフ: 中間で後ろに下がり(-0.26)、身を引くように沈む(yがマイナス)',
  approx(m.position.z, -0.26) && m.position.y < 0, `z=${m.position.z} y=${m.position.y}`);
check('デバフ: 右腕だけ前に突き出し(前に1.2)、左腕は後ろに引く',
  approx(m.userData.armR.rotation.x, -1.2) && m.userData.armL.rotation.x > 0,
  `armR.x=${m.userData.armR.rotation.x} armL.x=${m.userData.armL.rotation.x}`);

m = makeMesh({ arms: true });
runMotion('taunt', m, 693); // 1650msの42%=発動の山
// 手続きモデルは armL が -x 側なので、外向きは左-・右+(勝利ポーズと統一)
check('挑発: 腕をバフより広げる(左右に0.65)',
  approx(m.userData.armL.rotation.z, -0.65) && approx(m.userData.armR.rotation.z, 0.65),
  `armL.z=${m.userData.armL.rotation.z} armR.z=${m.userData.armR.rotation.z}`);

m = makeMesh({ arms: true, hero: true });
heroClip = '';
runMotion('buff', m, 735);
check('主人公(ブロックヒーロー)は「うなずく」クリップを流し、腕は手で上げない',
  heroClip === 'emote-yes' && m.userData.armL.rotation.x === 0 && m.userData.armR.rotation.x === 0);

check('モデルが無くても落ちない', (() => { try { motionApi.triggerSupportSkillMotion(null, 'buff'); return true; } catch (e) { return false; } })());
const bareMesh = { position: { y: 0 }, rotation: { y: Math.PI, z: 0 } };
runMotion('heal', bareMesh, 1750);
check('腕ノードの無いモデルでも、回復のあと向きが元に戻る', bareMesh.rotation.y === Math.PI);

/* ---------------------------------------------------------
   2b. 桜餅専用「ほくほく」モーション
--------------------------------------------------------- */
console.log('\n[ほくほく] 桜餅専用モーション');
{
  const part = (x = 0, y = 0, z = 0, scale = 1) => ({
    position: { x, y, z, set(nx, ny, nz) { this.x = nx; this.y = ny; this.z = nz; } },
    rotation: rot(),
    scale: { x: scale, y: scale, z: scale, set(nx, ny, nz) { this.x = nx; this.y = ny; this.z = nz; } },
    visible: true,
  });
  const makeSweet = () => {
    const sweet = makeMesh({ arms: true });
    sweet.userData.characterMotionProfile = { name: '桜餅', supportStyle: 'hokuhoku' };
    sweet.userData.headGroup = { rotation: rot() };
    sweet.userData.pochette = part(0.478, 0.325, 0.358, 1.3);
    sweet.userData.flowerGroup = part(-0.3, 0.52, 0.2);
    sweet.userData.flowerPetals = [{ rotation: rot(), userData: { baseRotationX: -0.34 } }];
    sweet.userData.sakuraLeafMesh = part();
    sweet.userData.sakuraLeafOutline = part();
    sweet.userData.leafVeinGroup = part();
    sweet.userData.pochetteParts = {
      folds: [part(0.04, 0.112, 0), part(-0.04, 0.112, 0)],
      cordRing: part(0, 0.082, 0),
      cordKnot: part(0, 0.08, 0.04),
      cordEnds: [part(0.04, 0.04, 0.05)],
    };
    sweet.userData.expression = 'normal';
    sweet.userData.setExpression = (name) => { sweet.userData.expression = name; };
    return sweet;
  };
  const sweet = makeSweet();
  runMotion('buff', sweet, 350); // crouchEnd(441ms)手前の溜め
  check('桜餅バフ: 構えで潰れて沈み、横に膨らむ', sweet.position.y < -0.03 && sweet.scale.x > 1.05 && sweet.scale.y < 0.92,
    `y=${sweet.position.y} sx=${sweet.scale.x} sy=${sweet.scale.y}`);
  const sweet2 = makeSweet();
  runMotion('buff', sweet2, 1071);
  const buffPeakY = sweet2.position.y; // peakEnd(0.549)付近=巾着と花の山
  check('桜餅バフ: 山で跳ね上がり、喜び表情になる',
    sweet2.position.y > 0.2 && sweet2.userData.expression === 'joy',
    `y=${sweet2.position.y} expression=${sweet2.userData.expression}`);
  check('桜餅バフ: 影で読めるよう両腕を大きく上げて開く(Y字)',
    sweet2.userData.armL.rotation.x < -1.8 && sweet2.userData.armR.rotation.x < -1.6
      && sweet2.userData.armL.rotation.z < -0.6 && sweet2.userData.armR.rotation.z > 0.6,
    `armL=${sweet2.userData.armL.rotation.x},${sweet2.userData.armL.rotation.z} armR=${sweet2.userData.armR.rotation.x},${sweet2.userData.armR.rotation.z}`);
  check('桜餅バフ: 巾着が主役として大きくなり、口の寄せ布が開く',
    sweet2.userData.pochette.scale.x > 1.45
      && Math.abs(sweet2.userData.pochetteParts.folds[0].position.x) > 0.055,
    `pouchScale=${sweet2.userData.pochette.scale.x} foldX=${sweet2.userData.pochetteParts.folds[0].position.x}`);
  check('桜餅バフ: 塩漬けの花が開き、葉スカートが蒸気で広がる',
    sweet2.userData.flowerGroup.scale.x > 1.1
      && sweet2.userData.flowerPetals[0].rotation.x > 0
      && sweet2.userData.sakuraLeafMesh.scale.x > 1.02,
    `flower=${sweet2.userData.flowerGroup.scale.x} leaf=${sweet2.userData.sakuraLeafMesh.scale.x}`);
  now = 100000 + 1950;
  drainOne();
  check('桜餅バフ: 1950msで位置・大きさ・表情・巾着・花・葉が元に戻る',
    sweet2.position.y === 0 && sweet2.scale.x === 1 && sweet2.scale.y === 1
      && sweet2.userData.expression === 'normal'
      && Math.abs(sweet2.userData.pochette.scale.x - 1.3) < 0.0001
      && sweet2.userData.flowerGroup.scale.x === 1
      && Math.abs(sweet2.userData.flowerPetals[0].rotation.x + 0.34) < 0.0001
      && sweet2.userData.sakuraLeafMesh.scale.x === 1,
    `y=${sweet2.position.y} expression=${sweet2.userData.expression} pouch=${sweet2.userData.pochette.scale.x}`);
  // 2026/12/18: 25%表示の影でも技が読めるよう、回復・複合は別の体の形にする
  const sweetHeal = makeSweet();
  runMotion('heal', sweetHeal, 1071, 'やさしいお茶会');
  check('桜餅回復: 跳ねず前へ倒れて両腕を低く差し出す(バフと影が違う)',
    sweetHeal.position.y < 0.05 && sweetHeal.rotation.x > 0.2
      && sweetHeal.userData.armL.rotation.x < -0.9 && sweetHeal.userData.armL.rotation.x > -1.6
      && Math.abs(sweetHeal.userData.armL.rotation.z) < 0.5,
    `y=${sweetHeal.position.y} rotX=${sweetHeal.rotation.x} armL=${sweetHeal.userData.armL.rotation.x},${sweetHeal.userData.armL.rotation.z}`);
  const sweetGuard = makeSweet();
  runMotion('buff', sweetGuard, 1071, 'ほくほくガード');
  check('桜餅複合: 低く沈んで横へ広がり、腕を体の前で構える(台形)',
    sweetGuard.position.y < 0.05 && sweetGuard.scale.x > 1.15 && sweetGuard.scale.y < 0.93
      && sweetGuard.userData.armL.rotation.z > 0.3 && sweetGuard.userData.armR.rotation.z < -0.3,
    `y=${sweetGuard.position.y} sx=${sweetGuard.scale.x} sy=${sweetGuard.scale.y} armLz=${sweetGuard.userData.armL.rotation.z} armRz=${sweetGuard.userData.armR.rotation.z}`);
  check('桜餅: バフは回復・複合よりはっきり高く跳ねる',
    buffPeakY > sweetHeal.position.y + 0.25
      && buffPeakY > sweetGuard.position.y + 0.25,
    `buffY=${buffPeakY} healY=${sweetHeal.position.y} guardY=${sweetGuard.position.y}`);
}

/* ---------------------------------------------------------
   3. 受ける側の反応
--------------------------------------------------------- */
console.log('\n[triggerSupportTargetReaction] 受ける側の反応');
function runReaction(role, mesh, atMs) {
  frames.length = 0;
  now = 100000;
  motionApi.triggerSupportTargetReaction(mesh, role);
  now = 100000 + atMs;
  drainOne();
}
m = makeMesh();
runReaction('heal', m, 550); // 反応1100msの中間
check('回復を受ける側は跳ねる(高さ0.18)', approx(m.position.y, 0.18), `y=${m.position.y}`);
m = makeMesh();
runReaction('heal', m, 1100);
check('回復の反応は終わったら元の高さに戻る', m.position.y === 0);
m = makeMesh();
runReaction('revive', m, 550);
check('復活の反応は回復より大きく跳ぶ(0.22)', approx(m.position.y, 0.22), `y=${m.position.y}`);
m = makeMesh();
runReaction('buff', m, 550);
check('バフの反応も跳ねる(0.14)', approx(m.position.y, 0.14), `y=${m.position.y}`);
check('反応はモデルが無くても落ちない', (() => { try { motionApi.triggerSupportTargetReaction(null, 'buff'); return true; } catch (e) { return false; } })());

/* ---------------------------------------------------------
   4. リング演出
--------------------------------------------------------- */
console.log('\n[spawnSupportSkillEffect] リング演出');
const effectApi = runSlice(
  between('const SAKURAMOCHI_BUFF_MOTION', 'function triggerSupportSkillMotion')
    + between('function spawnSupportSkillEffect', '/* ---------------------------------------------------------\n   演出: 入場ズームイン'),
  ['spawnSupportSkillEffect', 'triggerSakuramochiBuffEffect', 'syncSakuramochiBuffAura'],
);
function runEffect(role) {
  fakeScene.children.length = 0;
  frames.length = 0;
  now = 100000;
  effectApi.spawnSupportSkillEffect(makeMesh(), 'fire', role);
  return fakeScene.children[0];
}
let g = runEffect('buff');
check('バフ: リング2重+光の粒8つ(子が10つ)',
  g && g.children.length === 10, `children=${g ? g.children.length : 'none'}`);
check('バフのリングは金色(0xffd24a)', g && g.children[0].material.color.getHex() === 0xffd24a);
g = runEffect('heal');
check('回復: 光の粒も舞う(リング2つ+粒8つ=子が10つ)',
  g && g.children.length === 10, `children=${g ? g.children.length : 'none'}`);
check('回復のリングは水色(0x5be0ff)', g && g.children[0].material.color.getHex() === 0x5be0ff);
g = runEffect('debuff');
check('デバフのリングは紫色(0x9a55df)', g && g.children[0].material.color.getHex() === 0x9a55df);
g = runEffect('revive');
check('復活: 光の粒も舞う(子が10つ)', g && g.children.length === 10);
now = 100000 + 700;
drainOne();
check('リングは広がる(中間で大きさが1より大きい)', g.scale.x > 1, `scale=${g.scale.x}`);
now = 100000 + 2050;
drainOne();
check('モーションの長さでリングが消えて何も残らない', fakeScene.children.length === 0);

console.log('\n[triggerSakuramochiBuffEffect] 巾着の甘い粒と持続表示');
{
  fakeScene.children.length = 0;
  frames.length = 0;
  now = 100000;
  const caster = makeMesh();
  caster.position = new THREE.Vector3(0, 0, 0);
  effectApi.__ctx.window.allyModels = [caster];
  effectApi.triggerSakuramochiBuffEffect(caster);
  const effectGroup = fakeScene.children[0];
  const steam = effectGroup ? effectGroup.children.filter((o) => o.userData.isSakuramochiSteam) : [];
  const grains = effectGroup ? effectGroup.children.filter((o) => o.userData.isSakuramochiGrain) : [];
  check('桜餅バフ演出: 蒸気6個+甘い粒10個=16個で上限内',
    effectGroup && effectGroup.children.length === 16 && steam.length === 6 && grains.length === 10,
    `children=${effectGroup ? effectGroup.children.length : 'none'} steam=${steam.length} grains=${grains.length}`);
  now = 100000 + 700;
  drainOne();
  check('桜餅バフ演出: 粒が巾着側から味方へ弧を描いて進む',
    grains.some((o) => o.position.y > 0.7), `maxY=${Math.max(...grains.map((o) => o.position.y))}`);
  now = 100000 + 1100;
  drainOne();
  check('桜餅バフ演出: 終わったら何も残らない', fakeScene.children.length === 0);

  const fighter = { hp: 10, sakuramochiBuffTurns: 2, atkBuffTurns: 2, critBuffTurns: 2 };
  const allyModel = new THREE.Group();
  allyModel.userData.fighter = fighter;
  allyModel.userData.baseScale = 1;
  effectApi.__ctx.window.allyModels = [allyModel];
  frames.length = 0;
  now = 100000;
  effectApi.syncSakuramochiBuffAura(fighter);
  const aura = allyModel.userData.sakuramochiBuffAura;
  // 2026/12/16 変更: 足元の金の輪は削除し、桜粒2つだけ残る
  check('桜餅バフ持続中: 桜粒2つの表示が出る(足元の輪は無い)',
    !!aura && aura.children.length === 2 && allyModel.children.includes(aura)
    && aura.children.every((o) => o.userData.isSakuramochiAuraPetal));
  fighter.sakuramochiBuffTurns = 0;
  effectApi.syncSakuramochiBuffAura(fighter);
  // loop53: 終了は220ms薄れてから消える(二値消滅の包絡化)
  now = 100000 + 220;
  drainOne();
  check('桜餅バフ終了: 持続表示が消える',
    !allyModel.userData.sakuramochiBuffAura && !allyModel.children.includes(aura));
  frames.length = 0;
}

/* ---------------------------------------------------------
   5. ボスの「ため」の光
--------------------------------------------------------- */
console.log('\n[spawnBossChargeGlow] ため の光');
const glowApi = runSlice(
  // 2026/12/16 追随(loop15): ため輪の寸法決定 bossChargeGlowLayout も一緒に抽出する
  between('function bossChargeGlowLayout', '/** 支援技専用モーション。攻撃モーションを流用せず、役割ごとに姿勢を変える。'),
  ['spawnBossChargeGlow'],
);
fakeScene.children.length = 0;
frames.length = 0;
now = 100000;
const bossMesh = makeMesh();
glowApi.spawnBossChargeGlow(bossMesh, 'fire');
// 2026/12/16 変更: 足元の輪は削除。咆哮モーション判定の記録だけ残る
check('ための光: 足元の輪は出ない', fakeScene.children.length === 0);
check('ための光: bossChargeGlowAt の記録は残る',
  bossMesh.userData.bossChargeGlowAt === 100000);
check('ため中はモデルが無くても落ちない', (() => { try { glowApi.spawnBossChargeGlow(null, 'fire'); return true; } catch (e) { return false; } })());

/* ---------------------------------------------------------
   6. ボスの待機モーション
--------------------------------------------------------- */
console.log('\n[applyBossIdleMotion] ボスの待機モーション');
const idleApi = runSlice(
  between('const BOSS_IDLE_STYLES', 'function updateAttackMotions'),
  ['BOSS_IDLE_STYLES', 'applyBossIdleMotion'],
);
const STYLES = idleApi.BOSS_IDLE_STYLES;
check('ボスの待機の種類がある(10種類)',
  new Set(Object.values(STYLES)).size === 10, [...new Set(Object.values(STYLES))].join());
check('主なボスの待機の種類が決まっている',
  STYLES['バースデーケーキ王'] === 'stomp' && STYLES['カニロード'] === 'snap'
    && STYLES['海の精霊'] === 'float' && STYLES['溶岩ステーキ王'] === 'flare'
    && STYLES['ココナッツ大将軍'] === 'sway' // 2026/12/24 ヤシ姿は足が無いので踏み鳴らさず揺れる && STYLES['マロンライダー'] === 'gallop'
    && STYLES['カビカビ船長'] === 'wobble' && STYLES['うに大王'] === 'turn'
    && STYLES['おにぎりロード'] === 'lord'
    && STYLES['のこりび菌王'] === 'ember'); // 2026/12/04: 最終形態は専用の ember(溶岩ステーキ王の flare とは別)
// 1種類の待機を、呼吸の位相を少しずつ進めながら動かして、動きの幅を測る
function sampleIdle(kind, tremble, from, to, step) {
  const mesh = makeMesh({ arms: true, legs: true, isBoss: true, bossName: 'テストボス' });
  mesh.userData.chargeTremble = tremble ? 1 : 0;
  const ys = [], rotZs = [], rotYs = [], scaleXs = [], scaleYs = [], armXs = [];
  for (let ph = from; ph <= to; ph += step) {
    idleApi.applyBossIdleMotion(mesh, 1, ph, kind);
    ys.push(mesh.position.y); rotZs.push(mesh.rotation.z); rotYs.push(mesh.rotation.y);
    scaleXs.push(mesh.scale.x); scaleYs.push(mesh.scale.y);
    armXs.push(mesh.userData.armL.rotation.x);
  }
  const range = (arr) => Math.max(...arr) - Math.min(...arr);
  return { y: range(ys), rotZ: range(rotZs), rotY: range(rotYs), scaleX: range(scaleXs), scaleY: range(scaleYs), armX: range(armXs) };
}
const sStomp = sampleIdle('stomp', false, 0, 7, 0.05);
check('stomp: 重くドスンと跳ねる(上下の幅が0.12以上)', sStomp.y >= 0.12, `y幅=${sStomp.y.toFixed(3)}`);
const sFloat = sampleIdle('float', false, 0, 7, 0.05);
check('float: ふわふわ浮く(上下の幅が0.15以上)', sFloat.y >= 0.15, `y幅=${sFloat.y.toFixed(3)}`);
const sFlare = sampleIdle('flare', false, 0, 7, 0.05);
check('flare: メラメラと震える(体の伸び縮みの幅が0.08以上)', sFlare.scaleX >= 0.08, `scaleX幅=${sFlare.scaleX.toFixed(3)}`);
const sSnap = sampleIdle('snap', false, 0, 7, 0.05);
check('snap: ハサミ・腕を大きく動かす(腕の振り幅が2.0以上)', sSnap.armX >= 2.0, `腕幅=${sSnap.armX.toFixed(3)}`);
const sSway = sampleIdle('sway', false, 0, 7, 0.05);
check('sway: 大きく左右に揺れる(傾きの幅が0.3以上)', sSway.rotZ >= 0.3, `rotZ幅=${sSway.rotZ.toFixed(3)}`);
const sGallop = sampleIdle('gallop', false, 0, 7, 0.05);
check('gallop: パカパカと2拍子で跳ねる(上下の幅が0.12以上)', sGallop.y >= 0.12, `y幅=${sGallop.y.toFixed(3)}`);
const sWobble = sampleIdle('wobble', false, 0, 7, 0.05);
check('wobble: ふらふらとよろける(傾きの幅が0.18以上)', sWobble.rotZ >= 0.18, `rotZ幅=${sWobble.rotZ.toFixed(3)}`);
const sTurn = sampleIdle('turn', false, 0, 7, 0.05);
check('turn: 向きを大きく変えてとげを見せる(向きの幅が1.5以上)', sTurn.rotY >= 1.5, `rotY幅=${sTurn.rotY.toFixed(3)}`);
const sLord = sampleIdle('lord', false, 0, 7, 0.05);
check('lord: 巨体の呼吸で胸が大きくふくらむ(縦の伸び縮みの幅が0.06以上)', sLord.scaleY >= 0.06, `scaleY幅=${sLord.scaleY.toFixed(3)}`);
const sEmber = sampleIdle('ember', false, 0, 14, 0.05);
check('ember: のこりびの明滅で体が不規則に伸び縮みする(横の伸び縮みの幅が0.05以上)',
  sEmber.scaleX >= 0.05, `scaleX幅=${sEmber.scaleX.toFixed(3)}`);
check('ember: 燃え上がりで縦にも大きく伸びる(縦の伸び縮みの幅が0.08以上)',
  sEmber.scaleY >= 0.08, `scaleY幅=${sEmber.scaleY.toFixed(3)}`);
check('ember: flare(その場の震え)とは動きが違う(燃え上がりで体が持ち上がる量が大きい)',
  sEmber.y > sFlare.y + 0.03, `ember y幅=${sEmber.y.toFixed(3)} flare y幅=${sFlare.y.toFixed(3)}`);
check('種類ごとに動きが違う(turnは向きだけ、swayは傾きだけが大きい)',
  sTurn.rotY > sSway.rotY && sSway.rotZ > sTurn.rotZ,
  `turn rotY=${sTurn.rotY.toFixed(2)} rotZ=${sTurn.rotZ.toFixed(2)} / sway rotY=${sSway.rotY.toFixed(2)} rotZ=${sSway.rotZ.toFixed(2)}`);
// ための震え: 同じ位相で震えあり・なしを比べて、震えだけの差が出るか見る
const plain = sampleIdle('stomp', false, 0, 0.5, 0.002);
const trem = sampleIdle('stomp', true, 0, 0.5, 0.002);
check('ための震え: chargeTremble が立っていると傾きの幅が大きくなる',
  trem.rotZ > plain.rotZ + 0.01, `震えなし=${plain.rotZ.toFixed(3)} 震えあり=${trem.rotZ.toFixed(3)}`);

/* ---------------------------------------------------------
   7. ボスの「ため」(battle-ui.ts の中身)
--------------------------------------------------------- */
console.log('\n[performBossUltimateCore] ための大きさ');
const uiSrc = read('js/battle-ui.ts');
check('ためでボスが1.20倍まで大きくなる(従来の1.08倍より大きい)',
  /chargeScale = 1 \+ 0\.2 \* eased/.test(uiSrc));
check('ための間、ボスが震える合図(chargeTremble)が立つ',
  /chargeTremble = 1/.test(uiSrc));
check('ための終わり(3か所)で震えが消える',
  (uiSrc.match(/chargeTremble = 0/g) || []).length >= 3, `消す場所=${(uiSrc.match(/chargeTremble = 0/g) || []).length}`);
check('ための光(spawnBossChargeGlow)をためと一緒に呼ぶ',
  /spawnBossChargeGlow\(mesh, bossElement2\)/.test(uiSrc));

/* ---------------------------------------------------------
   8. いやしの泉(main.ts の中身)
--------------------------------------------------------- */
console.log('\n[playSpringHealMotion] 泉の腕の向き');
const mainSrc = read('js/main.ts');
// 2026/12/06: 手の向きの修正で、開始姿勢へ固定角を足す形から、左右対称な正準姿勢
// (前へ -1.35・外へ 0.20・手のひら上向き)へ寄せる形に変わった。角度の詳細は
// test_spring_heal_motion.js で検証する。ここでは配線と旧固定符号の不在を見る。
check('泉の回復は両腕を前に上げる正準姿勢へ寄せる',
  /computeSpringHealArmQuaternion\(side, usePalmTwist, shimmerArm\)/.test(mainSrc) && /qAxis\(1, 0, 0, -1\.35\)/.test(mainSrc));
check('泉の回復で腕が体を突き抜ける向き(±2.45)が残っていない',
  !/2\.45 \* lift/.test(mainSrc));
check('泉の回復は腕のある側で外向きを決める(固定符号が残っていない)',
  /armOutwardSign\(u\.armL\)/.test(mainSrc) && !/leftBase\.z \+ 0\.28/.test(mainSrc) && !/rightBase\.z - 0\.28/.test(mainSrc));

/* ---------------------------------------------------------
   9. リリース前点検: 待機・共通表示が支援モーションを上書きしない
--------------------------------------------------------- */
console.log('\n[overlay motion] 待機との競合防止');
check('支援技・受け側反応・アイテム使用が overlayMotionCount を数える',
  // loop12: 数える入口は startOverlayMotion に一元化(内部で begin/end を呼ぶ)
  (fxSrc.match(/startOverlayMotion\(mesh/g) || []).length >= 3
  && fxSrc.includes('beginOverlayMotion(mesh);')
  && fxSrc.includes('endOverlayMotion(mesh);'));
check('待機ループは overlay モーション中は上書きしない',
  /overlayMotionCount > 0[\s\S]{0,120}sakuramochiBuffMotionActive/.test(fxSrc));
const commonSrc = read('js/models-common.ts');
check('共通表示処理の busy に勝利・桜餅バフ・overlay が入る',
  /victoryAnim/.test(commonSrc) && /sakuramochiBuffMotionActive/.test(commonSrc)
  && /overlayMotionCount/.test(commonSrc));
check('被弾の hurt を驚へ写さない(悲から驚への割り込み防止)',
  !/emotion === 'hurt' \? 'surprised'/.test(commonSrc));
check('総攻撃(normal)の桜餅ポーズは味方0.55に合わせる',
  /a\.type === 'normal' \? \(a\.isEnemy \? ATTACK_MOTION_STRIKE_RATIOS\.normal_enemy : ATTACK_MOTION_STRIKE_RATIOS\.normal_ally\)/.test(fxSrc));
check('バフ中は花を開いたままにする印がある',
  /sakuramochiBuffFlowerOpen/.test(fxSrc));
check('味方が倒れている間は悲を保持し続ける',
  /sakuramochiAllyDownSeen[\s\S]{0,400}setExpressionFor\('sad', 60 \* 60 \* 1000\)/.test(fxSrc));
const shopSrc = read('js/island-shop.ts');
check('店の花は基準回転へ差分を足す(絶対値で傾きを消さない)',
  /flowerBase\.z \+ Math\.sin/.test(shopSrc)
  && !/flowerGroup\.rotation\.z = Math\.sin/.test(shopSrc)
  && !/flowerGroup\.rotation\.x = 0;/.test(shopSrc));

check('第2形態 colorIntensity:0 では再着色しない(龍・石ゴーレム同色)',
  /cfg\.colorIntensity !== 0/.test(fxSrc) && !/cfg\.colorIntensity \|\| 0\.5/.test(fxSrc));
check('ため光の粒は上限26を超えない',
  /g\.particles\.length <= 24/.test(fxSrc));
check('ボス待機でも重ね演出を更新する',
  (fxSrc.match(/updateChargeGlowForMesh\(mesh\)/g) || []).length >= 2);
const stage45 = read('js/models-stage4-5.ts');
const stage9 = read('js/models-stage9.ts');
const stage1 = read('js/models-stage1.ts');
check('ケガ二マン・カニ衛兵・毒きのこは敵時金色・味方時落ち着いた目色',
  /opts\.ally \? 0x2a1a10 : 0xffc94d/.test(stage45)
  && /opts\.ally \? 0x2a2a2a : 0xffc94d/.test(stage9)
  && /opts\.ally \? 0x2a1a10 : 0xffc94d/.test(stage1));
check('★5オーラは色替えタグの無い仲間にも付く',
  /色替えタグの無い仲間モンスターにも出す/.test(commonSrc));
const endingSrc = read('js/ending.ts');
check('スタッフロールに modified 表記がある',
  /Quaternius \(CC0\), modified/.test(endingSrc) && /Mint \(CC0\), modified/.test(endingSrc));

// 2026/12/14 夜間点検の回帰
check('撃破・ひんしでため光と構え盾を消す',
  fxSrc.includes('mesh.userData.defeatAnim || mesh.userData.fainted')
  && fxSrc.includes('setChargeGlow(mesh, false)') && fxSrc.includes('setStanceGlow(mesh, null)'));
check('かばうは着弾まで保持する長さ', fxSrc.includes('duration: 1750'));
check('桜餅バフは汎用の光粒を重ねない', fxSrc.includes('opts.sparkles === false'));
check('花びらFXはbolt着弾とdoubleSlap両打撃に出す',
  fxSrc.includes('BOLT_MOTION.strike') && fxSrc.includes('[0.415, 0.645]'));
check('バフオーラrAFはモデル破棄で止まる', fxSrc.includes('current.includes(model)'));
check('桜餅に共通輪郭・目ハイライトを重ねない',
  commonSrc.includes('model.userData?.isSakuramochi) return;'));
check('桜餅待機を共通呼吸で上書きしない', commonSrc.includes('sakuraDedicatedIdle'));
check('店外表情も自動で通常へ戻る', shopSrc.includes('ud.setExpressionFor(name)'));

console.log(`\nPassed: ${passed}, Failed: ${failed}`);
process.exit(failed ? 1 : 0);
