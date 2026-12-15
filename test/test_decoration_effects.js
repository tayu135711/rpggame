/*
  家具の効果 (2026/12/09 追加) の回帰テスト
   ・島に置いている家具の種類ごとに、なかま全員へ小さなボーナスが付く
   ・同じ種類を複数置いても1回だけ。全28種を置いた合計は HP+55/攻撃+9/MP+17
   ・黄金の図鑑台は記念品なので強さの効果は付けない
   ・置く/しまうで差分だけが反映され、現在HPはダメージ量を保つ(最大値を超えない)
   ・反映済み合計はセーブの任意項目に控え、読み込みで二重に足さない
  実DOM(jsdom + 本物の index.html)に island-decoration.ts を読み込んで動かす。
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8');
const htmlContent = read('index.html');

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
const document = window.document;
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.matchMedia = (query) => ({
  matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => false,
});
window.THREE = { Group: class { add() {} } };

const loadErrors = [];
{
  // island-scene.ts 側の定数(このテストでは読み込まない)の代わり
  const stubEl = document.createElement('script');
  stubEl.textContent = 'var TAKEO_POS = { x: 0, z: 0 }; var PORT_POS = { x: 0, z: 0 };';
  document.head.appendChild(stubEl);
  const fullPath = path.join(repoRoot, 'js/island-decoration.ts');
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  const result = transformSync(fullPath, rawCode);
  if (result.errors.length > 0) loadErrors.push(result.errors.map(e => e.message).join('\n'));
  else {
    const scriptEl = document.createElement('script');
    scriptEl.textContent = result.code;
    document.head.appendChild(scriptEl);
  }
}

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const ev = (code) => window.eval(code);

check('island-decoration.ts が最後まで読み込める', loadErrors.length === 0
  && typeof window.teleportToDecorationSlot === 'function', loadErrors.join(' / '));
check('家具効果の関数が公開されている',
  typeof window.computeDecorationBonuses === 'function'
  && typeof window.reconcileDecorationBonuses === 'function'
  && typeof window.getDecorationBonusApplied === 'function');

console.log('\n[家具ごとの効果と合計]');
const allKeys = ev(`DECORATION_ITEM_DEFS.map(d => d.key)`);
const noEffectKeys = ev(`DECORATION_ITEM_DEFS.filter(d => !d.effect).map(d => d.key)`);
check('効果が無いのは黄金の図鑑台だけ', JSON.stringify(noEffectKeys) === JSON.stringify(['dexstand']),
  `実際=${JSON.stringify(noEffectKeys)}`);
const totals = ev(`window.computeDecorationBonuses(${JSON.stringify(allKeys)})`);
// 2026/12/09 変更(迷宮再設計 Phase 3): 隠し家具4種(精霊のランプMP+3・船の舵輪攻撃+1・
// 鉄板テーブルHP+5・窯の置物HP+3)を追加し34種。合計上限はHP70/攻撃12/MP25へ引き上げた。
// 2026/12/10 変更(無限の島): 制覇報酬の深海の記念碑(HP+3・攻撃+1・MP+2)を追加し35種。
// 全置き合計は上限(HP70/攻撃12/MP25)内に収まるため上限は据え置く。
// 2026/12/14 変更(隠し家具): ステージ13〜17の隠し家具5種(HP+6・攻撃+1・MP+4)を追加し39種。
// 生の合計は HP+76/攻撃+11/MP+28 で、HPとMPは上限(HP70/MP25)で止まる。
check('全39種を置いた合計は HP+70/攻撃+11/MP+25(上限で止まる)',
  totals.hp === 70 && totals.atk === 11 && totals.mp === 25, `実際=${JSON.stringify(totals)}`);
check('合計は図鑑ボーナス合計(HP+130/攻撃+18)より小さい', totals.hp < 130 && totals.atk < 18);
const starterTotals = ev(`window.computeDecorationBonuses(DECORATION_ITEM_DEFS.filter(d => d.starter).map(d => d.key))`);
check('最初の7種を全部置いた合計は HP+16/攻撃+1/MP+5',
  starterTotals.hp === 16 && starterTotals.atk === 1 && starterTotals.mp === 5,
  `実際=${JSON.stringify(starterTotals)}`);
const dupTotals = ev(`window.computeDecorationBonuses(['bench', 'bench', 'bench', 'flowerbed', 'flowerbed'])`);
check('同じ種類を複数置いても1回だけ数える', dupTotals.hp === 5 && dupTotals.mp === 2,
  `実際=${JSON.stringify(dupTotals)}`);
const capTotals = ev(`(() => {
  DECORATION_ITEM_DEFS.push({ key: 'testhuge', label: 'テスト', build: () => null, icon: '', price: 0, theme: '自然', source: 'shop', starter: false, effect: { hp: 999, atk: 999, mp: 999 } });
  const t = window.computeDecorationBonuses(['testhuge']);
  DECORATION_ITEM_DEFS.pop();
  return t;
})()`);
check('合計上限(HP70/攻撃12/MP25)で止まる',
  capTotals.hp === 70 && capTotals.atk === 12 && capTotals.mp === 25, `実際=${JSON.stringify(capTotals)}`);
check('効果の表示文(ベンチ)', ev(`window.getDecorationEffectText(window.getDecorationItemDef('bench'))`) === '最大HP+5');
check('効果の表示文(黄金の図鑑台は記念品)',
  ev(`window.getDecorationEffectText(window.getDecorationItemDef('dexstand'))`).includes('記念品'));
check('合計の表示文', ev(`window.getDecorationBonusSummaryText({ hp: 18, atk: 1, mp: 5 })`) === '最大HP+18・こうげき+1・最大MP+5');

console.log('\n[配置からの反映(置く・しまう)]');
const hero = { name: '主人公', hp: 40, maxHp: 50, atk: 9, mp: 10, maxMp: 30 };
const ally = { name: '倒れた仲間', hp: 0, maxHp: 60, atk: 12, mp: 5, maxMp: 30 };
const boxed = { name: 'ボックスの仲間', hp: 20, maxHp: 40, atk: 8, mp: 28, maxMp: 30 };
window.getPlayerFighters = () => [hero, ally];
window.box = [boxed];
window.updatePartyPanel = () => {};
window.updateAllyHpList = () => {};

ev(`placedDecorations = { decoB1: 'bench', decoB2: 'bench' }; freeDecorations = [{ id: 'free-1', itemKey: 'bench', x: 0, z: 0, rotation: 0 }, { id: 'free-2', itemKey: 'flowerbed', x: 1, z: 1, rotation: 0 }];`);
const placedKinds = ev(`window.getPlacedDecorationKinds()`);
check('固定スポットとじゆう配置の両方を種類で数える',
  JSON.stringify([...placedKinds].sort()) === JSON.stringify(['bench', 'flowerbed']),
  `実際=${JSON.stringify(placedKinds)}`);

ev(`placedDecorations = { decoB1: 'bench', decoB2: 'cottage', decoB3: 'cupcake' }; freeDecorations = [{ id: 'free-1', itemKey: 'flowerbed', x: 0, z: 0, rotation: 0 }];`);
check('置いた直後の反映が走る', ev(`window.reconcileDecorationBonuses()`) === true);
check('主人公: 最大HP+11・現在HPも+11(ダメージ量を保つ)', hero.maxHp === 61 && hero.hp === 51,
  `hp=${hero.hp}/${hero.maxHp}`);
check('主人公: こうげき+2・最大MP+2・現在MPも+2', hero.atk === 11 && hero.maxMp === 32 && hero.mp === 12,
  `atk=${hero.atk} mp=${hero.mp}/${hero.maxMp}`);
check('倒れた仲間: 最大HPだけ増えてHPは0のまま', ally.maxHp === 71 && ally.hp === 0,
  `hp=${ally.hp}/${ally.maxHp}`);
check('ボックスの仲間にも効く', boxed.maxHp === 51 && boxed.hp === 31 && boxed.maxMp === 32 && boxed.mp === 30,
  `hp=${boxed.hp}/${boxed.maxHp} mp=${boxed.mp}/${boxed.maxMp}`);
check('もう一度反映しても二重に足さない',
  ev(`window.reconcileDecorationBonuses()`) === false && hero.maxHp === 61 && hero.atk === 11);

ev(`delete placedDecorations.decoB2;`); // デコ部屋(HP+6)をしまう
check('しまうと差分だけ減る', ev(`window.reconcileDecorationBonuses()`) === true
  && hero.maxHp === 55 && hero.hp === 45, `hp=${hero.hp}/${hero.maxHp}`);
hero.hp = hero.maxHp; // 満タンにしてから残りをしまう
ev(`placedDecorations = {}; freeDecorations = [];`);
check('全部しまうと元の値に戻る', ev(`window.reconcileDecorationBonuses()`) === true
  && hero.maxHp === 50 && hero.atk === 9 && hero.maxMp === 30,
  `hp=${hero.hp}/${hero.maxHp} atk=${hero.atk} mp=${hero.mp}/${hero.maxMp}`);
check('しまったあと現在HPが最大値を超えない', hero.hp === 50 && boxed.hp === 20 && boxed.maxHp === 40,
  `hero=${hero.hp}/${hero.maxHp} box=${boxed.hp}/${boxed.maxHp}`);
check('MPは最大値に収まる', hero.mp <= hero.maxMp && boxed.mp <= boxed.maxMp,
  `hero=${hero.mp}/${hero.maxMp} box=${boxed.mp}/${boxed.maxMp}`);

console.log('\n[セーブ・読み込みとの整合]');
ev(`placedDecorations = { decoB1: 'bench' }; freeDecorations = [];`);
ev(`window.reconcileDecorationBonuses()`);
const applied = ev(`window.getDecorationBonusApplied()`);
check('反映済み合計が控えられる', applied.hp === 5 && applied.atk === 0 && applied.mp === 0,
  `実際=${JSON.stringify(applied)}`);
// 読み込み再現: ステータスは反映済みのまま、控えだけを戻して合わせ直しても二重にならない
const hpBefore = hero.maxHp;
ev(`window.setDecorationBonusApplied(5, 0, 0)`);
check('控えを戻して合わせ直しても二重に足さない',
  ev(`window.reconcileDecorationBonuses()`) === false && hero.maxHp === hpBefore);
// 旧セーブ再現: 控えが0でステータスにも入っていない状態から、一度だけ反映する
hero.maxHp = 50; hero.hp = 40;
ev(`window.setDecorationBonusApplied(0, 0, 0)`);
check('旧セーブ(控えなし)では配置から一度だけ反映する',
  ev(`window.reconcileDecorationBonuses()`) === true && hero.maxHp === 55 && hero.hp === 45,
  `hp=${hero.hp}/${hero.maxHp}`);

console.log('\n[配線の固定(ソース点検)]');
const decoSrc = read('js/island-decoration.ts');
const saveSrc = read('js/save.ts');
const configSrc = read('js/config.ts');
check('置く・しまう・移動・再構築で反映が呼ばれる',
  (decoSrc.match(/reconcileDecorationBonuses\(\);/g) || []).length >= 8,
  `実際=${(decoSrc.match(/reconcileDecorationBonuses\(\);/g) || []).length}`);
check('ピッカーに効果と合計の表示がある',
  decoSrc.includes('置いている家具の効果：') && decoSrc.includes('getDecorationEffectText(def)'));
check('セーブの控えは任意項目(旧セーブ互換)',
  saveSrc.includes('decoHpBonusApplied?:') && saveSrc.includes('decoAtkBonusApplied?:') && saveSrc.includes('decoMpBonusApplied?:'));
check('保存時に控えが書き出される', saveSrc.includes('decoHpBonusApplied: (typeof (window as any).getDecorationBonusApplied'));
check('読み込み時に控えを戻す', saveSrc.includes('setDecorationBonusApplied('));
check('新規開始で控えをリセットする', saveSrc.includes('resetDecorationBonusApplied'));
check('新規なかまの計算に家具ボーナスが乗る', configSrc.includes('getDecorationBonusApplied'));
check('最大MPの計算に家具ボーナスが乗る', /function calcMaxMp[\s\S]*?getDecorationBonusApplied/.test(configSrc));

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
