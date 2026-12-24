// 2026/12/21 実機指摘: ブリトー/まるパン/バーガーファイターの拳モーション。
// 内蔵クリップ1本・腕骨ダミーが原因で殴って見えなかった。骨オーバーレイの
// 突きが各モーションの当たる瞬間で最大になること、必殺が拳になること、
// 攻撃時間・当たる瞬間が従来どおりなことを固定する。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('FAIL', msg); } };

const food = read('js/models-food-monsters.ts');
const battle = read('js/battle-effects.ts');
const types = read('js/models-enemy-types.ts');

// 3体とも骨を保持し、ミキサー後に重ねる
for (const key of ['tacoFighter', 'arepaFighter', 'hamburguerFighter']) {
  ok(food.includes(`key === '${key}'`), `${key} の拳骨保持`);
}
ok(food.includes('applyFighterPunchOverlay(model, elapsedMs)'), 'ミキサー後に重ねる');
ok(food.indexOf('ud.foodMixer.update(dt)') < food.indexOf('applyFighterPunchOverlay(model, elapsedMs)'), '重ねる順序');
ok(food.includes('ud.counterAnim'), 'かばう反撃でも拳');

// 2026/12/24 実機指摘「殴った後がおかしい」: 攻撃終了・中断後に
// 背骨のひねりと両腕が待機姿勢へ戻ること(atkAnim が途中で消えても止まらない)
ok(food.includes('fighterPunchRest'), '待機姿勢の骨向きを控える');
ok(food.includes('function returnFighterPunchPose'), '待機へ戻す処理がある');
ok((food.match(/returnFighterPunchPose\(model, elapsedMs\)/g) || []).length >= 2,
  'atkAnim 無し・範囲外の両方で待機へ戻す');
ok(food.includes('ud.fighterPunchActive = true'), '攻撃中を記録して終了後に戻す');

// ポーズ関数を抽出して数値確認(TS型注釈を落とす)
const m = food.match(/function fighterPunchPose[\s\S]*?\n}\n/);
ok(!!m, 'fighterPunchPose がある');
const js = m[0].replace(/: \{[^}]*\}/, '').replace(/: string|: number|: boolean/g, '');
const fighterPunchPose = new Function(`${js}; return fighterPunchPose;`)();
const cases = [
  // [key, type, bossUlt, strike, lead, double]
  ['tacoFighter', 'slap', false, 0.68, 'right', false],
  ['tacoFighter', 'smash', false, 0.56, 'right', true],
  ['tacoFighter', 'slash', true, 0.5, 'right', true],
  ['arepaFighter', 'smash', false, 0.56, 'left', true],
  ['arepaFighter', 'smash', true, 0.56, 'left', true],
  ['hamburguerFighter', 'roll', false, 0.6, 'right', false],
  ['hamburguerFighter', 'smash', false, 0.56, 'right', true],
];
for (const [key, type, ult, strike, lead, dbl] of cases) {
  const at = fighterPunchPose(key, strike, type, ult, true);
  ok(at.thrust > 0.99, `${key}/${type} 当たる瞬間に突き最大 (${at.thrust})`);
  ok(at.lead === lead, `${key} リード拳 ${lead}`);
  ok(at.doublePunch === dbl, `${key}/${type} 両拳=${dbl}`);
  const before = fighterPunchPose(key, Math.max(0, strike - 0.3), type, ult, true);
  ok(before.thrust < 0.2 && before.windup > 0.5, `${key}/${type} 前は引き (${before.windup}/${before.thrust})`);
  const after = fighterPunchPose(key, 1, type, ult, true);
  ok(after.thrust < 0.01 && after.guard < 0.01, `${key}/${type} 終わりは戻る`);
}
ok(fighterPunchPose('hamburguerFighter', 0.6, 'roll', false, true).uppercut === true, 'バーガーはアッパー');
ok(fighterPunchPose('tacoFighter', 0.68, 'slap', false, true).uppercut === false, 'ブリトーはストレート');

// 必殺は拳。style は従来と同じで攻撃時間・当たる瞬間は不変
ok(/salsafist:\s+\{ style: 'slash'/.test(battle), 'salsafist=slash(1500ms/0.5)');
ok(/panfist:\s+\{ style: 'smash'/.test(battle), 'panfist=smash(1600ms/0.56)');
ok(/burgerfist:\s+\{ style: 'smash'/.test(battle), 'burgerfist=smash(1600ms/0.56)');
ok(types.includes("moveName: 'サルサパンチ', ultimateMotion: 'salsafist'"), 'ブリトー必殺=拳');
ok(types.includes("moveName: 'まるパンパンチ', ultimateMotion: 'panfist'"), 'まるパン必殺=拳');
ok(types.includes("ultimateMotion: 'burgerfist'"), 'バーガー必殺=拳');
// 通常モーション種別は変えていない(攻撃時間・当たる瞬間不変)
ok(battle.includes("'ブリトーファイター': { skillMotion: 'doubleSlap', signatureMotion: 'slap'"), 'ブリトー通常 slap 維持');
ok(battle.includes("'まるパンファイター': { skillMotion: 'doubleSlap', signatureMotion: 'smash'"), 'まるパン通常 smash 維持');
ok(battle.includes("'バーガーファイター': { skillMotion: 'doubleSlap', signatureMotion: 'roll'"), 'バーガー通常 roll 維持');

// 2026/12/24: 見た目と時間保持側の着弾が違うとき、拳の山を着弾へ寄せる。
// 本体と同じ寄せ替え式で進行度を変換し、突き最大が着弾比率で来ること。
{
  ok(battle.includes('visualStrikeRatio') && battle.includes('timingStrikeRatio'),
    'triggerAttackMotionがatkAnimへ見た目/時間保持の山比率を保存');
  ok(food.includes('atk.visualStrikeRatio') && food.includes('atk.timingStrikeRatio'),
    '拳オーバーレイが保存比率で寄せ替える');
  ok(food.includes('strikeOverride = 0.62') && food.includes('strikeOverride === null'),
    'かばう反撃0.62は寄せ替え対象外で不変');
  const remap = (rawT, visual, timing) => rawT < timing
    ? (rawT / timing) * visual
    : visual + ((rawT - timing) / Math.max(0.01, 1 - timing)) * (1 - visual);
  // [見た目type, 見た目の山, 時間保持の着弾]
  const shiftCases = [
    ['doubleSlap', 0.645, 0.56], // doubleSlap+smash
    ['doubleSlap', 0.645, 0.50], // doubleSlap+slash
    ['slap', 0.68, 0.50],       // slap+slash
    ['roll', 0.6, 0.56],        // roll+smash
  ];
  for (const [type, visual, timing] of shiftCases) {
    const at = fighterPunchPose('tacoFighter', remap(timing, visual, timing), type, false, true);
    ok(at.thrust > 0.99, `${type}+着弾${timing} で突き最大 (${at.thrust})`);
    const early = fighterPunchPose('tacoFighter', remap(Math.max(0, timing - 0.3), visual, timing), type, false, true);
    ok(early.thrust < 0.35, `${type}+着弾${timing} の手前ではまだ突き切らない (${early.thrust})`);
    const end = fighterPunchPose('tacoFighter', remap(1, visual, timing), type, false, true);
    ok(end.thrust < 0.01, `${type}+着弾${timing} 終わりは戻る`);
  }
}

console.log(`test_fighter_punch_1221: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
