// 海の生物ボス「海苔塩ポセイドン」(旧・沈んだ海神ベヒモス)組み込み確認 (2026/12/16、改名2026/12/17)
// Polyfork "The Drowned Behemoth" GLB を無限の島30Fボスの姿・名前差し替えに使う。
// 数値・報酬・解放条件・セーブ形式・攻撃時間・当たる瞬間は現行値のまま。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log('  ok - ' + name); }
  else { fail++; console.log('  NG - ' + name + (detail ? ' (' + detail + ')' : '')); }
};

const model = read('js/models-drowned-behemoth.ts');
const infinite = read('js/infinite-island.ts');
const battleScene = read('js/battle-scene.ts');
const common = read('js/models-common.ts');
const party = read('js/party.ts');
const index = read('index.html');
const sw = read('sw.js');

console.log('[ベヒモスGLBモデル]');
check('GLBファイルが存在し glTF バイナリ', (() => {
  const p = path.join(root, 'images/models/drowned-behemoth/drowned-behemoth.glb');
  if (!fs.existsSync(p)) return false;
  const d = fs.readFileSync(p);
  return d.slice(0, 4).toString() === 'glTF' && d.length > 100000;
})());
check('GLBに Idle/Walk/Run の3クリップ', (() => {
  const d = fs.readFileSync(path.join(root, 'images/models/drowned-behemoth/drowned-behemoth.glb'));
  const ln = d.readUInt32LE(12);
  const j = JSON.parse(d.slice(20, 20 + ln).toString());
  const names = (j.animations || []).map(a => a.name).sort();
  return JSON.stringify(names) === JSON.stringify(['Idle', 'Run', 'Walk'])
    && j.skins && j.skins[0] && j.skins[0].joints.length === 22;
})());
check('先読み・代替モデル・戦闘中差し替えなしの作法',
  model.includes('preloadBehemothGlb') && model.includes('buildBehemothFallback')
  && model.includes('assetFallbackPending = \'behemoth\'') && model.includes('noHeldWeapon'));
check('攻撃=Run・被弾=Walk・待機=Idle の割り当て',
  model.includes("idle: 'Idle', attack: 'Run', hit: 'Walk'"));
check('代替モデルの目は金色', model.includes('0xffc94d'));
check('ミキサー更新が models-common から呼ばれる', common.includes('updateBehemothMixer'));
check('素材到着後の作り直し判定がある', party.includes("pending === 'behemoth'"));
check('index.html / sw.js にスクリプト登録',
  index.includes('js/models-drowned-behemoth.ts') && sw.includes('./js/models-drowned-behemoth.js'));
check('GLB本体はプリキャッシュに入れない', !sw.includes('drowned-behemoth.glb'));

console.log('[無限の島30Fへの配置]');
check('30F表示名は海苔塩ポセイドン', infinite.includes("displayName: '海苔塩ポセイドン'"));
check('技名・必殺説明・召喚名が海苔塩の食べ物テーマ',
  infinite.includes("overrides.moveName = '海苔塩うずしお'")
  && infinite.includes('海苔と塩の大うずしお')
  && infinite.includes("overrides.summonMoveName = '海苔塩の海の幸を よびだす'"));
check('勝利後の会話も食べ物テーマ(冷蔵庫の奥)',
  infinite.includes('海苔塩ポセイドンは、冷蔵庫の奥へしまうように'));
check('旧名セーブ互換: 撃破回数などの名前記録を新名へ寄せる',
  read('js/save.ts').includes("'沈んだ海神ベヒモス': '海苔塩ポセイドン'"));
check('数値は現行値のまま (HP12400・攻撃126)',
  infinite.includes('30: { typeIdx: 80, targetHp: 12400, targetAtk: 126'));
check('build 差し替えとフィールド姿の作り直し',
  infinite.includes('overrides.build = (window as any).buildBehemothModel')
  && infinite.includes('e.assetNormalize = { height: 3.4, span: 5.6, markerScale: 2.3 }'));
check('捕獲不可のまま', infinite.includes('uncatchable: true'));
check('潜行開始時に先読み', infinite.includes('preloadBehemothGlb'));
check('戦闘では横幅上限を広げて大きく見せる',
  battleScene.includes('isBehemoth') && battleScene.includes('isBehemoth ? 4.6'));
check('図鑑の分母を増やさない (ENEMY_TYPES に新種なし)',
  !read('js/models-enemy-types.ts').includes('海苔塩ポセイドン'));


console.log('[必殺技モーション 海苔塩の大うずしお]');
check('必殺技の重ねポーズ(構え→発動→余韻)と渦演出がある',
  model.includes('computeBehemothUltimatePose') && model.includes('spawnBehemothUltimateFx')
  && model.includes('applyBehemothUltimatePose'));
check('攻撃時間1900ms・当たる瞬間0.42は不変',
  model.includes('durationMs: 1900') && model.includes('strikeRatio: 0.42')
  && infinite.includes("overrides.ultimateMotion = 'breath'"));
check('海苔・塩・うずしおの色と粒子上限24',
  model.includes('noriColor: 0x1d3b2a') && model.includes('saltColor: 0xffffff')
  && model.includes('maxParticles: 24'));
check('reduced-motionで振幅を落とす',
  model.includes('prefers-reduced-motion: reduce') && model.includes('reducedMotion ? 0.35 : 1'));
check('代替モデルでも重ね動きが呼ばれる',
  read('js/models-common.ts').includes('isBehemothFallback'));
check('ポーズ計算: 構えで腕が後ろ、発動で振り上げ、余韻で収まる', (() => {
  const m = model.match(/function computeBehemothUltimatePose[\s\S]*?\n}\n\n\/\*\* 海苔/);
  if (!m) return false;
  const src = m[0].replace(/\n\n\/\*\* 海苔$/, '')
    .replace(/\(t: number, reducedMotion: boolean\): \{[\s\S]*?\} \{/, '(t, reducedMotion) {')
    .replace('(p: number)', '(p)');
  const BEHEMOTH_ULTIMATE = { stanceEnd: 0.30, strikeRatio: 0.42 };
  const fn = eval('(' + src.replace('function computeBehemothUltimatePose', 'function') + ')');
  const stance = fn(0.29, false), release = fn(0.42, false), follow = fn(1, false);
  const reduced = fn(0.42, true);
  return stance.phase === 'stance' && stance.armBack > 0.9
    && release.phase === 'follow' && release.armSweep > 0.9
    && Math.abs(follow.armSweep) < 0.05
    && reduced.armSweep < release.armSweep;
})());

console.log('[クレジット同期]');
const credit = '"The Drowned Behemoth" by Polyfork (https://polyfork.dev/asset/the-drowned-behemoth-base), CC BY 4.0';
for (const p of ['LICENSES.md', 'README.md', 'public/README.md', 'js/ending.ts', 'index.html']) {
  check(p + ' にクレジット', read(p).includes(credit));
}
check('LICENSES.md に作者・ライセンス・入手元・確認日',
  read('LICENSES.md').includes('作者：Polyfork')
  && read('LICENSES.md').includes('確認日：2026-12-16（公式ページで、商用可・メッシュファイルは CC BY 4.0、'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
