/*
  戦闘画面の見た目の品質に関する回帰テスト (2026/10/16 追加)
   ・戦闘の地面が白飛びしない明るさか(全ステージの戦闘画面を実ブラウザで測ったところ、ステージ1だけが突出していた)
   ・着弾の土ぼこりが、見えなくなる原因(体の中に隠れる・地面に上書きされる・地面と同じ色)を踏んでいないか
*/
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('\n[battle] 戦闘の地面の明るさ(白飛び防止)');
const scene = read('js/battle-scene.ts');
const table = scene.split('const STAGE_SKY_THEMES')[1].split('\n};')[0];
const themes = [...table.matchAll(/^\s*(\d+):\s*\{([^\n]*)\},?\s*\/\/?/gm)].map(m => {
  const body = m[2];
  const get = (k) => (body.match(new RegExp(`${k}:\\s*'?([#\\w.]+)'?`)) || [])[1];
  return { stage: Number(m[1]), ground: get('groundInner'), hemi: parseFloat(get('hemiIntensity')), sun: parseFloat(get('sunIntensity')) };
});
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * ((n >> 16) & 255) / 255 + 0.7152 * ((n >> 8) & 255) / 255 + 0.0722 * (n & 255) / 255; };
check('ステージ別の照明テーマを読み取れる(12ステージ以上)', themes.length >= 12 && themes.every(t => /^#[0-9a-f]{6}$/i.test(t.ground) && t.hemi > 0 && t.sun > 0), `読み取れた数: ${themes.length}`);
// 地面の明るさ × 光の合計(環境光+太陽)が 1 を大きく超えると、地面が真っ白に飛ぶ。
// 実測: ステージ1は旧設定で 1.19 → 画面の10.4%がほぼ白。他のステージは最大でも 1.13 で、白飛びは0.2%以下だった。
const LIMIT = 1.15;
themes.forEach(t => {
  const v = lum(t.ground) * (t.hemi + t.sun);
  check(`ステージ${t.stage}: 地面の明るさ×光の合計が ${LIMIT} 以下(${v.toFixed(2)})`, v <= LIMIT);
});

console.log('\n[battle] 着弾の土ぼこり');
const fx = read('js/battle-effects.ts');
const dust = fx.split('function spawnImpactDust')[1].split('\nfunction triggerHitReaction')[0];
check('被弾演出(triggerHitReaction)から呼ばれ、強い攻撃ほど量が増える', /spawnImpactDust\(mesh, big \? 1\.5 : 1\)/.test(fx));
check('地面(半透明)に上書きされないよう、描画順(renderOrder)を指定している', /renderOrder = 12/.test(dust));
check('体の中に隠れないよう、モデルの大きさ(Box3)を測って足元の外周から出している', /new THREE\.Box3\(\)\.setFromObject\(mesh\)/.test(dust) && /footprint \* 0\.9/.test(dust));
check('ヒットストップ・スローモーションに連動するよう、演出の仮想時計(battleNow)で動かす', /battleNow\(\)/.test(dust));
check('戦闘が終わったら自動で片付く(markBattleTransient)・終わったら取り除く', /markBattleTransient\(new THREE\.Group\(\), true\)/.test(dust) && /bScene\.remove\(group\)/.test(dust));
check('光りすぎないよう、不透明度の最大が0.6以下', /opacity = 0\.6 \* /.test(dust));
const color = fx.split('function getBattleDustColor')[1].split('\n}\n')[0];
check('地面と同じ色にならない(明るい地面では暗く、暗い地面では明るく)', /luminance > 0\.5/.test(color) && /multiplyScalar\(0\.55\)/.test(color) && /lerp\(new THREE\.Color\(0xffffff\), 0\.5\)/.test(color));
check('「かるい」画質では量が半分になる(getEffectDensity)', /getEffectDensity/.test(dust) && /window\.getEffectDensity = \(\): number => \(gfxDetectPreset\(gfxSettings\) === 'light' \? 0\.5 : 1\)/.test(read('js/graphics-settings.ts')));

console.log('\n=====================================');
console.log(`Total: ${passed + failed}, Passed: ${passed}, Failed: ${failed}`);
console.log('=====================================');
process.exit(failed ? 1 : 0);
