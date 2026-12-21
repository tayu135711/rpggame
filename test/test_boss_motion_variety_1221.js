/*
  ボス戦闘モーションの種類分けテスト (2026/12/21)
  ユーザー要望「戦闘モーションいっぱいあって本当にボスと戦ってるのがいい」。
  ・ultimateMotion を持つ全ボスで 通常 / とくぎ / 必殺 の動きが分かれる
    (通常=得意な動き、とくぎ=キャラ別skillMotion、必殺=ultimateのstyle)
  ・ファイター系は拳のみ(slash/thrust/bolt にしない)
  ・EX(怒りの〜)でも素の名前の専用動きを引く
  ・敵側の通常/とくぎでは武器召喚を出さず、攻撃時間・当たる瞬間は
    timingMotion で従来のstyleの値を保持する(ソース固定)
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
const between = (a, b) => {
  const i = fxSrc.indexOf(a); const j = fxSrc.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error('marker not found: ' + a);
  return fxSrc.slice(i, j);
};

// ボス一覧(ultimateMotion を持つ種)と進化形
const typesSrc = read('js/models-enemy-types.ts');
const bosses = [];
for (const chunk of typesSrc.split("{ name: '").slice(1)) {
  const name = chunk.split("'")[0];
  const head = chunk.split('evolvedName')[0];
  const ult = head.match(/ultimateMotion: '(\w+)'/);
  if (!ult) continue;
  const evo = chunk.match(/evolvedName: '([^']+)'/);
  const el = head.match(/element: '(\w+)'/);
  bosses.push({ name, ultimateMotion: ult[1], element: el ? el[1] : 'light', evolvedName: evo ? evo[1] : null });
}
check('ボス(ultimateMotion持ち)を39種読み取れている', bosses.length === 39, String(bosses.length));

// ULTIMATE_WEAPON_CONFIGS の style 表をソースから取る
const configs = {};
for (const m of fxSrc.matchAll(/^\s{2}(\w+):\s+\{ style: '(\w+)'/gm)) configs[m[1]] = { style: m[2] };

const profileSrc = between('/* ---------------------------------------------------------\n   キャラごとのモーション・演出プロファイル', 'function triggerAttackMotion');
const ctx = {
  window: { ENEMY_TYPES: bosses }, Math, Array, console, THREE,
  ELEMENT_EFFECT_COLORS: { fire: 0xff5522, water: 0x3fa8ff, nature: 0x4fae4f, dark: 0x8a3fe0, light: 0xffe066 },
  ULTIMATE_WEAPON_CONFIGS: configs,
};
vm.createContext(ctx);
vm.runInContext(strip('profile.ts', profileSrc)
  + '\nthis.api = { getCharacterMotionProfile, resolveBossActionMotion };', ctx);
const api = ctx.api;

const forms = [];
for (const b of bosses) {
  forms.push(b);
  if (b.evolvedName) forms.push({ ...b, name: b.evolvedName });
}
let distinct3 = 0; const notDistinct = [];
for (const f of forms) {
  const n = api.resolveBossActionMotion(f, 'normal');
  const s = api.resolveBossActionMotion(f, 'skill');
  const u = api.resolveBossActionMotion(f, 'ultimate');
  if (new Set([n, s, u]).size === 3) distinct3++;
  else notDistinct.push(`${f.name}: ${n}/${s}/${u}`);
  if (s === n) notDistinct.push(`${f.name}: とくぎ=通常 (${s})`);
}
check(`全形態(${forms.length})でとくぎが通常と違う`, !notDistinct.some(x => x.includes('とくぎ=通常')), notDistinct.join(', '));
check(`通常/とくぎ/必殺が3種類に分かれる形態が大半(${distinct3}/${forms.length})`,
  distinct3 >= forms.length - 8, notDistinct.join(', '));

// ライブラリボス8体は3種類すべて分かれる
const library = ['ジンジャーブレッド将軍', 'ぷかぷかいか', 'クラーケン大王', 'ブリトーファイター',
  'まるパンファイター', 'バーガーファイター', 'パンプキンナイト', 'わたあめおばけ'];
for (const name of library) {
  const b = bosses.find(x => x.name === name);
  const motions = ['normal', 'skill', 'ultimate'].map(a => api.resolveBossActionMotion(b, a));
  check(`${name}: 通常/とくぎ/必殺が3種類 (${motions.join('/')})`, new Set(motions).size === 3);
}
// ファイター系は拳のみ
for (const name of ['ブリトーファイター', '炎のブリトーファイター', 'まるパンファイター', '目覚めのまるパンファイター', 'バーガーファイター', '黄金バーガーファイター']) {
  const f = forms.find(x => x.name === name);
  const motions = ['normal', 'skill'].map(a => api.resolveBossActionMotion(f, a));
  check(`${name}: 通常/とくぎが拳系 (${motions.join('/')})`,
    motions.every(m => !['slash', 'thrust', 'bolt'].includes(m)));
}
// EX は素の名前の動きを引く
const burrito = bosses.find(x => x.name === 'ブリトーファイター');
check('EX(怒りのブリトーファイター)が素の名前と同じ動き',
  api.resolveBossActionMotion({ ...burrito, name: '怒りのブリトーファイター' }, 'skill')
    === api.resolveBossActionMotion(burrito, 'skill'));

// ソース固定: 敵の通常/とくぎで武器召喚を出さず、時間は timingMotion 保持
const uiSrc = read('js/battle-ui.ts');
const branch = uiSrc.slice(uiSrc.indexOf("e.type.ultimateMotion !== 'breath'"), uiSrc.indexOf('} else if (useBodySlam)'));
check('敵ボスの通常/とくぎ分岐に武器召喚が無い', !branch.includes('spawnUltimateWeaponFX'));
check('敵ボスの通常/とくぎは resolveBossActionMotion + timingMotion 保持',
  branch.includes('resolveBossActionMotion') && branch.includes('timingMotion: motionUsed'));
check('triggerAttackMotion が timingMotion で長さを決める',
  fxSrc.includes('getAttackMotionDuration(timingType, isEnemyAttacker)'));
check('姿勢の時間を着弾へ寄せる処理がある', fxSrc.includes('timingStrike') && fxSrc.includes('visualStrike'));
const cmdSrc = read('js/battle-commands.ts');
check('味方ボスのとくぎもキャラ別skillMotion+時間保持',
  cmdSrc.includes("resolveBossActionMotion(fighter.typeRef, 'skill')")
  && cmdSrc.includes('timingMotion: bossSkillMotion ? elementMotion : undefined'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
