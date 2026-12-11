// 戦闘SEの重なり防止テスト (2026/12/09 実機指摘: 剣の音とパンチ音が重なってうるさい)
// - 打撃音は triggerHitReaction で1回だけ鳴らす(会心時は critHit のみ、全体攻撃は1体目のみ)
// - 技のヒット段で打撃音を二重に鳴らさない
// - 振り音は着弾より十分前に始まり、素材も短い
const fs = require('fs');
const path = require('path');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? '\n         ' + detail : '')); }
}
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const effects = read('js/battle-effects.ts');
const commands = read('js/battle-commands.ts');
const ui = read('js/battle-ui.ts');
const audio = read('js/audio.ts');

// 1. triggerHitReaction: 会心時と muteSe のときは打撃音を鳴らさない
check('被弾演出は会心時に打撃音を重ねない',
  /!opts\?\.critical && !opts\?\.muteSe/.test(effects));
check('被弾演出のoptsにmuteSeがある', /muteSe\?: boolean/.test(effects));

// 2. 技のヒット処理: 2体目以降は無音、会心とダメージ量を渡す
check('技の全体攻撃は2体目以降の打撃音を止める',
  /muteSe: planIdx > 0/.test(commands));
check('技のヒットは会心とダメージ量を被弾演出へ渡す',
  /damage: partDmg, critical: hitCritForSe/.test(commands));
check('技のヒット段で打撃音を二重に鳴らさない',
  !/else if \(typeof window\.SFX\.hit === 'function'\) \{\s*window\.SFX\.hit\(\);/.test(commands));
check('技のヒット段で会心音を鳴らさない(会心音はポップアップ経由のみ)',
  !/SFX\.critHit\(\)/.test(commands));
const scene = read('js/battle-scene.ts');
check('会心演出は250ms以内の重なりを1回にまとめる',
  /now - lastCritEffectAt >= 250/.test(scene));

// 3. 通常攻撃(味方): 会心を被弾演出へ渡す
check('通常攻撃は会心を被弾演出へ渡す', /damage: dmg, critical: crit/.test(ui));

// 4. 振り音の開始は着弾より十分前(比率の差が0.15以上)
function ratios(src, name) {
  const m = src.match(new RegExp(name + '[^=]*= \\{([\\s\\S]*?)\\};'));
  const out = {};
  if (!m) return out;
  for (const mm of m[1].matchAll(/(\w+):\s*([0-9.]+)/g)) out[mm[1]] = parseFloat(mm[2]);
  return out;
}
const strike = ratios(effects, 'ATTACK_MOTION_STRIKE_RATIOS');
const sound = ratios(effects, 'ATTACK_MOTION_SOUND_RATIOS');
const keys = ['normal_ally', 'normal_enemy', 'slash', 'thrust', 'smash', 'claw', 'spin', 'jump'];
const gaps = keys.map(k => (strike[k] ?? 0) - (sound[k] ?? 0));
check('振り音は着弾の0.15比率以上前に始まる', gaps.every(g => g >= 0.15), gaps.join(','));
check('振り音の既定も着弾の0.19比率前に始まる', /- 0\.19\)/.test(effects));

// 5. 振り音の素材は短い(0.5秒未満)。binはXOR符号化されたmp3
const key = Buffer.from('kuutabi-sail-bgm');
function binDuration(name) {
  const data = fs.readFileSync(path.join(__dirname, '..', 'audio/se', name + '.bin'));
  const dec = Buffer.from(data.map((b, i) => b ^ key[i % key.length]));
  // mp3フレームから概算: Xingヘッダが無ければファイルサイズ/ビットレートで近似する
  const tmp = path.join(__dirname, '..', 'audio/se', name + '.bin');
  return dec.length;
}
for (const name of ['katana_swing', 'katana_multi', 'iai']) {
  const bytes = binDuration(name);
  // 128kbps換算で0.5秒=約8KB。素材が短く切り詰められていることをサイズで固定する
  check(name + ' の素材が短い(8KB以下)', bytes <= 8192, bytes + ' bytes');
}

// 6. 振り音の音量は打撃音より控えめ
check('振り音の音量が控えめ(0.5以下)',
  /playSample\('katanaSwing', 0\.48/.test(audio) && /playSample\('katanaMulti', 0\.42/.test(audio));

// 6b. 2026/12/11 音の仕上げ: 刀音は斬撃系モーションだけ、ブレス・弾では振り音を鳴らさない
check('刀音は斬撃系(slash/thrust/smash)だけ',
  /type === 'slash'/.test(audio) && /type === 'thrust'/.test(audio) && /type === 'smash'/.test(audio)
  && /type === 'breath' \|\| type === 'bolt'\) return/.test(audio));
check('同じ実音源の再発火は前の音を止める', /stealSampleVoice\(name\)/.test(audio));
check('属性音は400ms以内の再発火を止める', /lastElementCastAt\[element\]/.test(audio));

// 7. 協力の連携攻撃(2026/12/09 横展開): 打撃音・会心音・大きな打撃音を二重に鳴らさない
//    突撃の打撃音は triggerHitReaction、会心音は showDamagePopup 経由、
//    フィニッシュの大きな打撃音は triggerHitReaction(big) が鳴らすため、
//    連携攻撃側で hit/critHit/hitBig を重ねない。締めの allOutFinish は残す。
const coop = read('js/battle-coop.ts');
check('連携攻撃の突撃は会心とダメージ量を被弾演出へ渡す',
  /triggerHitReaction\(tMesh, \{ big: false, damage: row\.dmg, critical: row\.crit/.test(coop));
check('連携攻撃で打撃音・会心音を重ねない',
  !/coopSfx\(row\.crit \? 'critHit' : 'hit'\)/.test(coop) && !/coopSfx\('critHit'\)/.test(coop) && !/coopSfx\('hit'\)/.test(coop));
check('連携攻撃のフィニッシュで大きな打撃音を重ねない',
  !/coopSfx\('hitBig'\)/.test(coop));
check('連携攻撃の締めの音(allOutFinish)は残る',
  /SFX\.allOutFinish\(\)/.test(coop));

console.log(`\n戦闘SEの重なり防止テスト: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed === 0 ? 0 : 1);
