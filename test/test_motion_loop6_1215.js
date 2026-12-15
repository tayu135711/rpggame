// test_motion_loop6_1215.js — モーション点検ループ6(2026/12/15)の回帰固定
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
// 型注釈を落として単体関数を取り出す(既存テストと同じ簡易方式)
function loadFn(file, name) {
  const src = read(file);
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`not found: ${name}`);
  let depth = 0, end = -1;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
  }
  const code = src.slice(start, end)
    .replace(/\?\s*:\s*[A-Za-z0-9_<>\[\]| ]+(?=[,)])/g, '')
    .replace(/:\s*[A-Za-z0-9_<>\[\]| ]+(?=[,)])/g, '')
    .replace(/\)\s*:\s*[A-Za-z0-9_<>\[\]| ]+\s*\{/, ') {');
  return new Function(`${code}; return ${name};`)();
}

const trainer = read('js/models-trainer.ts');
const stage = read('js/island-stage.ts');
const weather = read('js/weather-time.ts');
const coop = read('js/coop-battle.ts');
const belt = read('js/maze-stage6.ts');
const main = read('js/main.ts');
const effects = read('js/battle-effects.ts');
const ui = read('js/battle-ui.ts');
const common = read('js/models-common.ts');
const dragon = read('js/models-dragon-glb.ts');

// 島
check('息切れで主人公が縦長に伸びない(基準スケール維持)',
  // 2026/12/16 追随(loop13): 息切れの包絡(envelope)が掛かり、開始・終了で跳ばなくなった。基準スケール維持は不変。
  trainer.includes('group.scale.y = baseScaleY * (1 + Math.sin(t * 1.35) * 0.025 * blockyExh.envelope);')
  && trainer.includes('group.scale.y = baseScaleY;')
  && !trainer.includes('group.scale.y = 1 + Math.sin(t * 1.35)'));
check('歩行停止の手足・頭の戻りがフレームレート依存でない',
  trainer.includes('const decay = Math.exp(-13.4 * Math.max(0, dt));')
  && !trainer.includes('u.legL.rotation.x *= 0.8;'));
// 2026/12/16 追随(loop12/13): 目は二値切替から連続開閉へ。開始時の目状態を控え、
// 終了時に復元するので、まばたき開始でも消えず閉じっぱなしにもならない。
check('料理・食事はまばたき開始でも目が消えない/閉じっぱなしにならない',
  (stage.match(/eyes: \{ open: true, blink: false \}/g) || []).length === 2
  && stage.includes('applyIslandEyeClose(userData, eyeCloseT, animation.eyeBaseScales, animation.eyes)')
  && stage.includes('restoreIslandEyeScales(animation.eyeBaseScales)'));
check('出発の乗船歩行は実dtで進む',
  stage.includes('updateWalkAnimation(islandPlayer, boardDt, t < 1)')
  && !stage.includes('updateWalkAnimation(islandPlayer, 0.016'));
check('会話中のムキムキマンと工事モーションが凍らない',
  stage.includes('if (inDialogue) updateMukimukiIdle(dt);'));
check('食事・料理中も背景の住民・NPCが止まらない',
  (stage.match(/window\.updateIslandLife\(dt\)/g) || []).length >= 3);
check('回復で跳ねる住民は近い順で、対象外も呼吸が進む',
  stage.includes('回復で跳ねる住民は配列順ではなく主人公に近い順')
  && stage.includes('回復対象外の住民は') && stage.includes('window.updateIslandLife(dt, healTargets);'));

// 天気・時間帯: 明るさが1時間ごとに跳ばない
const getNightFactor = loadFn('js/weather-time.ts', 'getNightFactor');
check('夜係数は分単位でなめらかに変わる(16:59→17:00で跳ばない)',
  Math.abs(getNightFactor(17) - getNightFactor(16 + 59 / 60)) < 0.01
  && Math.abs(getNightFactor(7) - getNightFactor(6 + 59 / 60)) < 0.01
  && getNightFactor(12) === 0 && getNightFactor(20) === 1);
check('雰囲気は小数時・分単位キーで寄せる(時間帯判定は整数時のまま)',
  weather.includes('function getGameJstHourFloat')
  && weather.includes('const hour = getGameJstHourFloat();')
  && weather.includes('Math.floor(hour * 60)')
  && weather.includes('const h = getGameJstHour(date);'));
check('ホタル・夜の釣り場・街灯が二値で跳ばない',
  weather.includes('islandFireflies.visible = nightFactor > 0.05;')
  && weather.includes('nightFishingSpotMarker.visible = nightFactor > 0.05;')
  && weather.includes('lerpColorHex(0x8a7a5a, 0xffe9a0'));

// 戦闘
const battleFxStepSeconds = loadFn('js/battle-effects.ts', 'battleFxStepSeconds');
check('粒子演出の進みがフレームレート依存でない',
  Math.abs(battleFxStepSeconds(1000, 1000 + 1000 / 60) - 1 / 60) < 1e-9
  && Math.abs(battleFxStepSeconds(1000, 1000 + 1000 / 30) - 1 / 30) < 1e-9
  && Math.abs(battleFxStepSeconds(1000, 1000 + 1000 / 120) - 1 / 120) < 1e-9
  && battleFxStepSeconds(0, 1000) === 1 / 60
  && battleFxStepSeconds(1000, 1000 + 5000) === 0.05);
check('属性・回復・復活・噴出・おにぎり雨・フォーク粒子が経過秒で進む',
  effects.includes('const stepSec = battleFxStepSeconds(prevFxAt, fxNow);')
  && effects.includes('const stepSec = battleFxStepSeconds(prevHealAt, healNow);')
  && effects.includes('const beamStep = battleFxStepSeconds(prevBeamAt, beamNow) * 60;')
  && effects.includes('const stepSec = battleFxStepSeconds(prevEruptionAt, eruptionNow);')
  && effects.includes('const stepSec = battleFxStepSeconds(prevRainAt, rainNow);')
  && effects.includes('const forkStep = battleFxStepSeconds(prevForkAt, forkNow) * 60;')
  && !effects.includes('p.position.x += p.userData.vel.x * 0.016;'));
check('コマンド選択中の顔向きがフレームレート依存でない',
  common.includes('model.rotation.y += diff * (1 - Math.exp(-10.5 * dtSec));')
  && !common.includes('model.rotation.y += diff * 0.16;'));
check('味方待機の脚戻り・龍の首戻りが経過時間基準',
  effects.includes('const legDecay = Math.exp(-13.4 * battleFxStepSeconds(idlePrevMs, idleNowMs));')
  && dragon.includes('const headDecay = Math.exp(-9.7 * Math.max(0, dtSec));'));
check('勝利ポーズ後に主人公素材クリップが再開する',
  ui.includes('if (m.userData.isBlockyHero) m.userData.blockyMixerPaused = false;'));

// 協力: ボス・しもべの状態異常が持続表示される
const coopApplyBossStatusToDisplay = loadFn('js/coop-battle.ts', 'coopApplyBossStatusToDisplay');
const coopApplyMinionStatusToDisplay = loadFn('js/coop-battle.ts', 'coopApplyMinionStatusToDisplay');
{
  const boss = {};
  coopApplyBossStatusToDisplay(boss, {
    bossAtkDebuffMult: 0.8, bossAtkDebuffTurns: 2,
    bossDefDebuffMult: 1.25, bossDefDebuffTurns: 3,
    bossSpdMult: 0.7, bossSpdTurns: 2,
    bossDotTurns: 2, bossDotLabel: 'やけど', bossConfuseTurns: 1,
  });
  check('協力ボスの状態が表示用敵へ映る',
    boss.atkDebuffTurns === 2 && boss.defBuffMult === 1.25 && boss.defBuffTurns === 3
    && boss.spdBuffMult === 0.7 && boss.spdBuffTurns === 2
    && boss.dotTurns === 2 && boss.dotLabel === 'やけど' && boss.confuseTurns === 1
    && boss.bound === false);
  const boss2 = {};
  coopApplyBossStatusToDisplay(boss2, {});
  check('協力ボスの状態が切れたら表示も消える',
    boss2.atkDebuffTurns === 0 && boss2.defBuffTurns === 0 && boss2.dotTurns === 0 && boss2.confuseTurns === 0);
  const minion = {};
  coopApplyMinionStatusToDisplay(minion, {
    atkDebuffMult: 0.8, atkDebuffTurns: 2, defDebuffMult: 1.3, defDebuffTurns: 2,
    spdDebuffMult: 0.6, spdDebuffTurns: 2, dotTurns: 3, dotLabel: 'どく',
    confuseTurns: 2, boundTurns: 1,
  });
  check('協力しもべの状態(足止め含む)が表示用敵へ映る',
    minion.atkDebuffTurns === 2 && minion.defBuffMult === 1.3 && minion.spdBuffTurns === 2
    && minion.dotTurns === 3 && minion.confuseTurns === 2 && minion.bound === true && minion.boundTurns === 1);
  check('協力の生成・同期の両方で状態を映す',
    coop.includes('coopApplyBossStatusToDisplay(enemy, state);')
    && coop.includes('coopApplyMinionStatusToDisplay(enemy, minion);')
    && coop.includes('coopApplyBossStatusToDisplay(s.bossEnemy, state);'));
}

// フィールド
const stage6BeltStripeOffset = loadFn('js/maze-stage6.ts', 'stage6BeltStripeOffset');
check('ベルト反転の瞬間に筋が跳ばない(位相は向き込み積算)',
  Math.abs(stage6BeltStripeOffset(0, 1.5, 1, 4) - stage6BeltStripeOffset(0, 1.5, -1, 4)) < 1e-9
  && belt.includes('stage6BeltStripePhase += dt * STAGE6_BELT_SPEED * 0.6 * stage6BeltDirSign;'));
check('ベルト反転時計はdt積算(会話・戦闘中に進まない)',
  belt.includes('stage6BeltElapsedMs += Math.max(0, dt) * 1000;')
  && belt.includes('const elapsed = stage6BeltElapsedMs;')
  && !belt.includes('const elapsed = now - stage6BeltStartAt;'));
check('ボス会話で仲間の素材クリップが進み高さも合う',
  main.includes('素材クリップの仲間も滑る間・会話中に凍らせない')
  && main.includes('f.mesh.position.y = f.fromY + ((f.markY ?? f.fromY) - f.fromY) * slide;'));

// 数値の約束
check('桜餅の攻撃1150ms・当たる瞬間0.625が不変',
  effects.includes('1150') && effects.includes('0.625'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
