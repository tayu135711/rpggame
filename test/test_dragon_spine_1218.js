/* おこげ龍の背骨・胴・尾の遅れ追従(しなり)(2026/12/18、ユーザー依頼)
   - 頭の動きへ首→胸→胴→腰→尾の節ごとに遅れて追従する
   - 既存クリップへ補助加算のみ。羽の付け根/中関節・咆哮の羽広げ
     (付け根6割・中関節4割)・攻撃時間・当たる瞬間は変えない */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok: ' + name); }
  else { fail++; console.log('  NG: ' + name + (detail ? ' :: ' + detail : '')); }
}

const dragon = read('js/models-dragon-glb.ts');
const effects = read('js/battle-effects.ts');

console.log('--- 節の構成 ---');
const segSrc = dragon.match(/const DRAGON_SPINE_SEGMENTS[^=]*= \[([\s\S]*?)\];/);
const segs = segSrc ? [...segSrc[1].matchAll(/name: '([^']+)', alt: '([^']+)', tauMs: ([0-9]+), gain: ([0-9.]+), swayGain: ([0-9.]+)/g)]
  .map((m) => ({ name: m[1], alt: m[2], tauMs: Number(m[3]), gain: Number(m[4]), swayGain: Number(m[5]) })) : [];
check('節は首→胸→胴→腰→尾先の10節', segs.length === 10
  && segs[0].name === 'Body003' && segs[1].name === 'Body002' && segs[2].name === 'Body'
  && segs[3].name === 'Body001' && segs[4].name === 'Tail' && segs[9].name === 'TailTip',
  JSON.stringify(segs.map((s) => s.name)));
check('時定数は尾先ほど大きく遅れる(単調増加)',
  segs.every((s, i) => i === 0 || s.tauMs > segs[i - 1].tauMs));
check('gain合計は約0.86で全節合計の曲がりが折れにならない',
  Math.abs(segs.reduce((a, s) => a + s.gain, 0) - 0.86) < 0.001
  && 0.55 * segs.reduce((a, s) => a + s.gain, 0) < 0.5);
check('羽の骨は節に含まれない',
  segs.every((s) => !s.name.includes('_L') && !s.name.includes('_R')));

console.log('--- 遅れ追従の数値プローブ ---');
// dragonSpineStep と同じ式で、駆動を段差で入れたときの追従を測る
function step(states, drive, dtMs, amp = 1) {
  return segs.map((seg, i) => {
    const alpha = dtMs > 0 ? 1 - Math.exp(-dtMs / seg.tauMs) : 0;
    return (states[i] || 0) + (drive - (states[i] || 0)) * alpha;
  });
}
let states = segs.map(() => 0);
for (let t = 0; t < 300; t += 16.7) states = step(states, -0.55, 16.7);
check('咆哮300ms時点では首が最も進み尾先はまだ遅れている',
  states[0] < states[4] && states[4] < states[9] && states[9] > -0.3,
  JSON.stringify(states.map((v) => v.toFixed(3))));
for (let t = 300; t < 4000; t += 16.7) states = step(states, -0.55, 16.7);
check('保持し続ければ全節が駆動へ収束する',
  states.every((v) => Math.abs(v + 0.55) < 0.01));
const frozen = step(states, 0.4, 0);
check('dt=0(ヒットストップ)では状態が進まない',
  frozen.every((v, i) => v === states[i]));
check('実装側も同じ低域通過の式を使う',
  dragon.includes('const alpha = dtMs > 0 ? 1 - Math.exp(-dtMs / seg.tauMs) : 0;'));

console.log('--- 駆動信号 ---');
check('咆哮は既存の頭ポーズ量、溜めは頭引き0.35を駆動にする',
  dragon.includes('drive = opts.roarHeadX + idle * 0.3;')
  && dragon.includes('drive = 0.35 + idle * 0.3;'));
check('爪は構えで引き着弾0.6で前へ出す山、ブレスは着弾0.42で前へ出す',
  dragon.includes("opts.atkType === 'dragonClaw'") && dragon.includes('p < 0.28')
  && dragon.includes("opts.atkType === 'breath'") && dragon.includes('p < 0.42'));
check('待機は息(周期約6秒)の小さなうねり、撃破時は駆動0',
  dragon.includes('Math.sin(opts.nowMs / 950)') && dragon.includes('if (opts.defeated) return 0;'));
check('被弾ののけぞりを短く重ねる',
  dragon.includes('-0.35 * Math.exp(-opts.hitElapsedMs / 180)'));
check('reduced-motionでは振幅0.35倍',
  dragon.includes('const DRAGON_SPINE_REDUCED_AMP = 0.35;')
  && dragon.includes('dragonReducedMotion() ? DRAGON_SPINE_REDUCED_AMP : 1'));

console.log('--- 加算の作法・不変条件 ---');
check('骨を捕捉しMixer更新後に加算、止まったフレームでは前回分を引く',
  dragon.includes('model.userData.dragonSpineBones[spineSeg] = node;')
  && dragon.includes('bone.rotation.x += offX - (prevApplied ? prevApplied[i].x : 0);')
  && dragon.includes('dragonSpineApplied'));
check('羽は付け根6割・中関節4割のまま、付け根周期開閉は無い',
  dragon.includes('const offL = pose.wing * 0.6;') && dragon.includes('const midOffL = pose.wing * 0.4;')
  && !dragon.includes('wingSway'));
check('攻撃時間・当たる瞬間は不変(dragonClaw 1450/0.6、dragonRoar 1350/0.85)',
  effects.includes("if (type === 'spin' || type === 'dragonClaw') return 1450;")
  && effects.includes('dragonClaw: 0.6') && effects.includes('dragonRoar: 0.85'));
check('クリップ速度は不変(Flying 0.55 / Attack 1)',
  dragon.includes('Flying_loop: 0.55') && dragon.includes('Attack: 1,'));

console.log(`\n結果: ${pass}件合格 / ${fail}件失敗`);
process.exit(fail ? 1 : 0);
