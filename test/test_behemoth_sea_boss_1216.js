// 海の生物ボス「沈んだ海神ベヒモス」組み込み確認 (2026/12/16)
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
check('30F表示名は沈んだ海神ベヒモス', infinite.includes("displayName: '沈んだ海神ベヒモス'"));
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
  !read('js/models-enemy-types.ts').includes('沈んだ海神ベヒモス'));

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
