/*
  最終ボス最終形態「のこりび菌王」の専用モーションのテスト (2026/12/04 追加)
   ・待機モーション: 専用スタイル 'ember'(汎用 flare から格上げ)。深い呼吸+不規則な
     明滅+約10秒に一度の燃え上がり。王冠の炎・ひびの光が揺らぎ、火の粉が舞う
   ・覚醒(userData.phase2)で炎・光・火の粉が強くなり、「ため」中も燃え上がる
   ・技モーション: 攻撃中も炎が止まらない。通常攻撃の傾向は専用プール(跳びかかり中心)。
     必殺技(ブレス)は のこりび菌王だけ誇張され、発射の瞬間に足元で噴火する
   ・覚醒の瞬間: 変身の頂点に噴火を重ねる。最終形態への変化でも噴火する
   ・数値不変: HP・攻撃・必殺技効果・覚醒倍率・形態変化の順序(68→52→53→54)は一切変えていない
  ゲーム本体は起動せず、必要な関数だけ抜き出して作り物(モック)の上で動かす。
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
const uiSrc = read('js/battle-ui.ts');
const modelsSrc = read('js/models-stage14-16.ts');
const typesSrc = read('js/models-enemy-types.ts');
const configSrc = read('js/config.ts');
const between = (src, startMarker, endMarker) => {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a);
  if (a < 0 || b < 0) throw new Error('marker not found: ' + startMarker);
  return src.slice(a, b);
};

/* 偽の時計と rAF。モーションは battleNow() と requestAnimationFrame で進む */
let now = 100000;
const frames = [];
const raf = (fn) => { frames.push(fn); return frames.length; };
const drainAll = () => { let guard = 0; while (frames.length && guard++ < 500) { const f = frames.shift(); f(); } };
const fakeScene = {
  children: [],
  add(o) { this.children.push(o); },
  remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); },
};
const baseCtx = {
  THREE, Math, console,
  window: { battleScene: fakeScene, disposeModel: () => {} },
  battleNow: () => now,
  // 2026/12/15 追随: フレーム間隔の秒数(実物と同じ丸め)
  battleFxStepSeconds: (prevMs, nowMs) => (!(prevMs > 0) || !(nowMs > prevMs)) ? 1 / 60 : Math.min(0.05, (nowMs - prevMs) / 1000),
  requestAnimationFrame: raf,
  markBattleTransient: (o) => { o.userData = o.userData || {}; o.userData.battleTransient = true; return o; },
  disposeBattleTransientNode: (node) => { fakeScene.remove(node); },
  ELEMENT_EFFECT_COLORS: { fire: 0xff5522, water: 0x3fa8ff, nature: 0x4fae4f, dark: 0x8a3fe0, light: 0xffe066 },
};
function runSlice(src, apiNames, extra = {}) {
  const ctx = { ...baseCtx, window: { ...baseCtx.window }, ...extra };
  vm.createContext(ctx);
  vm.runInContext(strip('slice.ts', src) + `\nthis.api = { ${apiNames.join(', ')} };`, ctx);
  return ctx.api;
}

/* ---------------------------------------------------------
   1. モデル側: のこりび菌王だけが炎と光る素材の参照を持つ
--------------------------------------------------------- */
console.log('\n[buildKinKingEmber] モデルの炎の参照');
{
  const ctx = { console, Math };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), ctx);
  vm.runInContext(strip('models.ts', modelsSrc), ctx);
  const ember = ctx.buildKinKingEmber();
  check('のこりび菌王のモデルに王冠の炎が4つある', Array.isArray(ember.userData.emberFlames) && ember.userData.emberFlames.length === 4,
    `flames=${ember.userData.emberFlames && ember.userData.emberFlames.length}`);
  check('光る素材が3つある(炎・ひび・体)。基準の明るさは 0.9 / 1.0 / 0.5',
    Array.isArray(ember.userData.emberGlowMats) && ember.userData.emberGlowMats.length === 3
      && ember.userData.emberGlowMats[0].base === 0.9
      && ember.userData.emberGlowMats[1].base === 1.0
      && ember.userData.emberGlowMats[2].base === 0.5,
    JSON.stringify((ember.userData.emberGlowMats || []).map(e => e.base)));
  const sticky = ctx.buildKinKingSticky();
  const puffy = ctx.buildKinKingPuffy();
  check('ベタベタ・ぷくぷく菌王には炎の参照が無い(のこりび専用)',
    !sticky.userData.emberFlames && !puffy.userData.emberFlames);
}

/* ---------------------------------------------------------
   2. 待機モーション: スタイルの割り当てと、炎・光・火の粉の更新
--------------------------------------------------------- */
console.log('\n[ember 待機] スタイルと炎まわりの更新');
const idleApi = runSlice(
  // spawnEmberEruptionFX が使う経過秒ヘルパーはスライス範囲外(ファイル冒頭)にあるため実物を前置する
  between(fxSrc, 'function battleFxStepSeconds', '/* 総攻撃は')
  + between(fxSrc, 'const BOSS_IDLE_STYLES', 'function updateAttackMotions'),
  ['BOSS_IDLE_STYLES', 'applyBossIdleMotion', 'updateEmberKingFx', 'spawnEmberEruptionFX', 'emberFlicker', 'emberSurge'],
);
check('のこりび菌王の待機は専用スタイル ember', idleApi.BOSS_IDLE_STYLES['のこりび菌王'] === 'ember');
check('溶岩ステーキ王は今まで通り flare(ember は のこりび専用)', idleApi.BOSS_IDLE_STYLES['溶岩ステーキ王'] === 'flare');
check('明滅は 0..1 の範囲で、時間で変化する(単調でない)',
  (() => {
    const vs = new Set();
    for (let t = 0; t < 5; t += 0.11) { const v = idleApi.emberFlicker(t, 3); if (v < 0 || v > 1) return false; vs.add(v.toFixed(2)); }
    return vs.size > 20;
  })());
check('燃え上がり(サージ)は、ほとんどの時間 0 に近く、周期的にだけ大きくなる',
  (() => {
    let peak = 0, quiet = 0;
    for (let t = 0; t < 30; t += 0.05) { const v = idleApi.emberSurge(t, 3); peak = Math.max(peak, v); if (v < 0.05) quiet++; }
    return peak > 0.9 && quiet > 300;
  })());

/** 炎と光る素材を持つ偽メッシュ(THREE の実物で作る) */
function makeEmberMesh(opts = {}) {
  const g = new THREE.Group();
  g.userData.baseScale = 1;
  g.userData.isBoss = true;
  g.userData.bossName = 'のこりび菌王';
  const flames = [];
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 6),
      new THREE.MeshStandardMaterial({ color: 0xff9a2a, emissive: 0xff5a10, emissiveIntensity: 0.9 }));
    g.add(f); flames.push(f);
  }
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffc04a, emissive: 0xff7a1a, emissiveIntensity: 1.0 });
  g.userData.emberFlames = flames;
  g.userData.emberGlowMats = [{ mat: flames[0].material, base: 0.9 }, { mat: glowMat, base: 1.0 }];
  if (opts.phase2) g.userData.phase2 = true;
  if (opts.charge) { g.userData.chargeTremble = 1; g.userData.chargeScale = 1.2; }
  return g;
}
function sampleFx(mesh, seconds, step = 0.05) {
  const flameYs = [], glows = [];
  now = 100000;
  for (let t = 0; t < seconds; t += step) {
    now = 100000 + t * 1000;
    idleApi.updateEmberKingFx(mesh, 0);
    flameYs.push(mesh.userData.emberFlames[0].scale.y);
    glows.push(mesh.userData.emberGlowMats[1].mat.emissiveIntensity);
  }
  return { flameYs, glows };
}
const range = (arr) => Math.max(...arr) - Math.min(...arr);
const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
{
  const m = makeEmberMesh();
  const s = sampleFx(m, 6);
  check('王冠の炎が時間でゆらめく(大きさの幅が0.25以上)', range(s.flameYs) >= 0.25, `幅=${range(s.flameYs).toFixed(3)}`);
  check('ひびの光が明滅する(明るさの幅が0.2以上)し、基準の2倍を超えない',
    range(s.glows) >= 0.2 && Math.max(...s.glows) <= 2.0, `幅=${range(s.glows).toFixed(3)} 最大=${Math.max(...s.glows).toFixed(2)}`);
  check('火の粉プールができる(22個・モデルの子として付く)',
    Array.isArray(m.userData.emberSparks) && m.userData.emberSparks.length === 22
      && !!m.userData.emberSparkGroup && m.userData.emberSparkGroup.parent === m);
  const litNormal = m.userData.emberSparks.filter(sp => sp.m.material.opacity > 0).length;
  check('通常の待機では火の粉は最大14個までしか灯らない', litNormal <= 14, `灯数=${litNormal}`);
}
{
  const mIdle = makeEmberMesh();
  const sIdle = sampleFx(mIdle, 6);
  const mAwake = makeEmberMesh({ phase2: true });
  const sAwake = sampleFx(mAwake, 6);
  check('覚醒後は光の平均が通常より強い(完全体は燃え方が違う)',
    avg(sAwake.glows) > avg(sIdle.glows) * 1.1, `通常=${avg(sIdle.glows).toFixed(2)} 覚醒=${avg(sAwake.glows).toFixed(2)}`);
  const litAwake = mAwake.userData.emberSparks.filter(sp => sp.m.material.opacity > 0).length;
  check('覚醒後は火の粉が14個を超えて舞う', litAwake > 14, `灯数=${litAwake}`);
}
{
  const mIdle = makeEmberMesh();
  const sIdle = sampleFx(mIdle, 3);
  const mCharge = makeEmberMesh({ charge: true });
  const sCharge = sampleFx(mCharge, 3);
  check('必殺技のため中は炎が大きくなる(平均が通常より大きい)',
    avg(sCharge.flameYs) > avg(sIdle.flameYs) * 1.1, `通常=${avg(sIdle.flameYs).toFixed(2)} ため=${avg(sCharge.flameYs).toFixed(2)}`);
}
{
  // 火の粉は上へ昇る: 生まれたての粉は、時間が経つと上にいる
  const m = makeEmberMesh();
  now = 100000; idleApi.updateEmberKingFx(m, 0);
  const sp = m.userData.emberSparks[0];
  sp.life = 0; sp.maxLife = 2; sp.m.position.set(0, 0.3, 0); sp.vy = 0.6; sp.vx = 0; sp.vz = 0;
  now += 500; idleApi.updateEmberKingFx(m, 0);
  check('火の粉は上へ昇っていく', sp.m.position.y > 0.3, `y=${sp.m.position.y.toFixed(3)}`);
  check('炎の参照が無いモデルでは何も起きない(落ちない)',
    (() => { try { idleApi.updateEmberKingFx(new THREE.Group(), 0); return true; } catch (e) { return false; } })());
}

/* ---------------------------------------------------------
   3. 噴火の演出
--------------------------------------------------------- */
console.log('\n[spawnEmberEruptionFX] 噴火の演出');
{
  fakeScene.children.length = 0; frames.length = 0;
  const m = makeEmberMesh(); m.position.set(1, 0, -2);
  now = 100000;
  idleApi.spawnEmberEruptionFX(m, {});
  check('噴火のグループが戦闘シーンに出る', fakeScene.children.length === 1, `children=${fakeScene.children.length}`);
  const grp = fakeScene.children[0];
  check('噴火の中身は 火柱2+輪1+火の粉26', !!grp && grp.children.length === 29, `children=${grp && grp.children.length}`);
  now = 100000 + 400; drainAll();
  check('途中で火柱が伸びている(大きさが変わる)', grp.children[0].scale.y > 0.5, `scaleY=${grp.children[0].scale.y.toFixed(2)}`);
  now = 100000 + 900; drainAll();
  check('終わったら片付く(シーンに残らない)', fakeScene.children.length === 0, `children=${fakeScene.children.length}`);
  fakeScene.children.length = 0; frames.length = 0;
  now = 100000;
  idleApi.spawnEmberEruptionFX(m, { awakened: true });
  const grp2 = fakeScene.children[0];
  check('覚醒版は火の粉が多い(40個)', !!grp2 && grp2.children.length === 43, `children=${grp2 && grp2.children.length}`);
  now = 100000 + 1200; drainAll();
  check('覚醒版も終わったら片付く', fakeScene.children.length === 0);
}

/* ---------------------------------------------------------
   4. 技モーションの配線(ソース確認)
--------------------------------------------------------- */
console.log('\n[技モーション] 配線とタイミング不変');
const trigSrc = between(fxSrc, 'function triggerAttackMotion', '/* ---');
check('triggerAttackMotion が のこりび菌王の必殺技に emberUltimate の合図を付ける',
  /bossName === 'のこりび菌王'/.test(trigSrc) && /emberUltimate = true/.test(trigSrc) && /emberAwakened = !!mesh\.userData\.phase2/.test(trigSrc));
const breathSrc = between(fxSrc, "} else if (a.type === 'breath') {", "} else if (a.type === 'bolt') {");
check('ブレスの動きは のこりび菌王の必殺技だけ誇張される(ultBoost は emberUltimate のときだけ)',
  /const ultBoost = a\.emberUltimate \? 1 : 0;/.test(breathSrc));
check('発射の瞬間に噴火が出る(ダメージのタイミング strikeAt は従来のまま)',
  /a\.emberUltimate && !a\.emberEruptionDone/.test(breathSrc)
    && /spawnEmberEruptionFX\(mesh, \{ awakened: !!a\.emberAwakened \}\)/.test(breathSrc)
    && /ATTACK_MOTION_STRIKE_RATIOS\['breath'\] \?\? 0\.42/.test(breathSrc));
check('ブレスの着弾比率と長さは不変(0.42 / 1900ms)',
  /breath: 0\.42/.test(fxSrc) && /if \(type === 'breath'\)\s+return 1900;/.test(fxSrc));
check('攻撃中も炎が止まらない(updateAttackMotions の末尾フック)',
  /ea\.emberUltimate \? 0\.8 : 0\.35/.test(fxSrc));
{
  const poolApi = runSlice(
    between(fxSrc, 'type EnemyMotionPool', 'window.ENEMY_MOTION_RULES = ENEMY_MOTION_RULES;') + 'window.ENEMY_MOTION_RULES = ENEMY_MOTION_RULES;',
    ['getEnemyMotionPool', 'pickEnemyNormalMotion'],
  );
  const emberPool = poolApi.getEnemyMotionPool({ name: 'のこりび菌王', element: 'fire' });
  check('のこりび菌王の通常攻撃は専用プール(跳びかかり中心・弾なし)',
    emberPool.some(p => p[0] === 'jump' && p[1] === 3) && !emberPool.some(p => p[0] === 'bolt'),
    JSON.stringify(emberPool));
  const stickyPool = poolApi.getEnemyMotionPool({ name: 'ベタベタ菌王', element: 'dark' });
  check('ベタベタ菌王の通常攻撃プールは従来通り(闇属性プール)',
    stickyPool.some(p => p[0] === 'bolt' && p[1] === 3), JSON.stringify(stickyPool));
}

/* ---------------------------------------------------------
   5. 覚醒・形態変化の配線(ソース確認)
--------------------------------------------------------- */
console.log('\n[覚醒・形態変化] 演出の配線');
const phase2Src = between(fxSrc, 'function maybeTriggerBossPhase2', 'function isKinKingRotUser');
check('覚醒でモデルに phase2 の印が付く(待機モーションが覚醒後を判別できる)',
  /mesh\.userData\.phase2 = true;/.test(phase2Src));
check('のこりび菌王の覚醒では、変身の頂点に噴火を重ねる',
  /enemyTypeIdx as number\) === 54/.test(phase2Src) && /spawnEmberEruptionFX\(m2, \{ awakened: true \}\)/.test(phase2Src));
const formSrc = between(fxSrc, 'function maybeTransformKinKingForm', '/* ---');
check('最終形態への変化でも噴火が出る',
  /nextIdx === 54/.test(formSrc) && /spawnEmberEruptionFX\(formMesh, \{ awakened: false \}\)/.test(formSrc));
check('分身の出現フラッシュは のこりび菌王だけ炎色',
  /e\.type\.name === 'のこりび菌王' \? '#ff5a1a' : '#7c4fae'/.test(uiSrc));

/* ---------------------------------------------------------
   6. 数値不変(演出だけの変更であること)
--------------------------------------------------------- */
console.log('\n[数値不変] ダメージ・HP・形態変化は変えていない');
{
  const i = typesSrc.indexOf("{ name: 'のこりび菌王'");
  const entry = typesSrc.slice(i, i + 800);
  check('のこりび菌王の基礎数値は不変(HP600・攻撃44・必殺技は やけど)',
    /baseHp: 600/.test(entry) && /atk: 44/.test(entry) && /ultimateEffect: 'burn'/.test(entry)
      && /ultimateMotion: 'breath'/.test(entry));
  const p54 = between(configSrc, '54: { // のこりび菌王', '\n  },');
  check('覚醒の設定(大きさ1.22倍・攻撃1.35倍・技名「業火のこりび・大噴火」)',
    /scaleMult: 1\.22/.test(p54) && /atkMult: 1\.35/.test(p54) && p54.includes('業火のこりび・大噴火'));
  check('形態変化の順序は不変(68→52→53→54)',
    /KIN_KING_FORM_TYPE_IDX: number\[\] = \[68, 52, 53, 54\]/.test(configSrc));
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
