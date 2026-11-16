// 装備の能力の見直し(部位ごとの得意な能力)と、装備変更画面の見やすさのテスト (2026/11/14)
//  ・あたま=こうげき型 / からだ=たいりょく型 / あし=バランス型。合計の強さは基本値とほぼ同じ
//  ・レア度が上がるほど、どの部位も強くなる
//  ・新しく作る装備(宝箱・ガチャ・お店)は getEquipStat を使う。持っている装備は自分の数値を持つので変わらない
//  ・装備変更画面に、「いまより」の差・みため・部位の特徴が出る
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

const cfg = read('js/config.ts');
const a = cfg.indexOf('const EQUIP_STAT_BY_RARITY');
const endMarker = 'window.EQUIP_PART_TRAIT_LABELS = EQUIP_PART_TRAIT_LABELS;';
const b = cfg.indexOf(endMarker);
assert(a >= 0 && b > a, 'config.ts に装備の数値の部分が見つかる');
const out = transformSync('equip-stats.ts', cfg.slice(a, b + endMarker.length));
if (out.errors.length) throw new Error(out.errors.map(e => e.message).join('\n'));
const context = { console, Math };
context.window = context;
vm.createContext(context);
vm.runInContext(out.code + '\n;globalThis.__base = EQUIP_STAT_BY_RARITY; globalThis.__bias = EQUIP_PART_STAT_BIAS;', context);
const stat = context.getEquipStat;
const parts = ['頭', '服', '足'];
const rarities = [1, 2, 3, 4, 5];

// 1. 部位の特徴
rarities.forEach(r => {
  const h = stat('頭', r), body = stat('服', r), legs = stat('足', r);
  assert(h.atk >= legs.atk && legs.atk >= body.atk, `レア度${r}: 攻撃力は あたま ≧ あし ≧ からだ`);
  assert(body.hp >= legs.hp && legs.hp >= h.hp, `レア度${r}: HPは からだ ≧ あし ≧ あたま`);
  if (r >= 2) {
    assert(h.atk > body.atk, `レア度${r}: あたまの攻撃力は、からだより高い(特徴が数値に出る)`);
    assert(body.hp > h.hp, `レア度${r}: からだのHPは、あたまより高い(特徴が数値に出る)`);
  }
  assert.deepStrictEqual(JSON.parse(JSON.stringify(legs)), JSON.parse(JSON.stringify(context.__base[r])), `レア度${r}: あし(バランス型)は基本値のまま`);
});

// 2. 強さの合計は基本値とほぼ同じ。HPと攻撃力は価値が違うので、元の表の比率(HP 2.5 = 攻撃力 1)で換算して比べる。
//    低いレア度は整数の丸めで少しずれるため、許す幅を広げている(レア度1〜2は±25%、3以上は±10%)
const HP_PER_ATK = 2.5;
const value = s => s.hp / HP_PER_ATK + s.atk;
parts.forEach(p => rarities.forEach(r => {
  const base = context.__base[r], s = stat(p, r);
  const ratio = value(s) / value(base);
  const tolerance = r <= 2 ? 0.25 : 0.10;
  assert(Math.abs(ratio - 1) <= tolerance, `${p}のレア度${r}: 強さが基本値の±${tolerance * 100}%以内(${ratio.toFixed(2)})`);
  assert(Number.isInteger(s.hp) && Number.isInteger(s.atk) && s.hp >= 1 && s.atk >= 1, `${p}のレア度${r}: 整数で1以上`);
}));

// 3. レア度が上がるほど強い(各部位・HPも攻撃も、下がらない。強さの合計は必ず上がる)
parts.forEach(p => {
  for (let r = 2; r <= 5; r++) {
    const lo = stat(p, r - 1), hi = stat(p, r);
    assert(hi.hp >= lo.hp && hi.atk >= lo.atk, `${p}: レア度${r}はレア度${r - 1}より弱くならない`);
    assert(value(hi) > value(lo), `${p}: レア度${r}は強さの合計でレア度${r - 1}より強い`);
  }
});

// 4. 新しく作る装備は getEquipStat を使う(宝箱・ガチャ・お店)。数値の元表を直接使わない
assert(/const bonus = getEquipStat\(part, rarity\)/.test(read('js/island-shop.ts')), 'createEquipItem(宝箱・ガチャ)は getEquipStat を使う');
assert(/const bonus = getEquipStat\(part, rarity\)/.test(read('js/village-town.ts')), 'お店の装備(vtMakeEquip)も getEquipStat を使う');
assert(!/EQUIP_STAT_BY_RARITY\[/.test(read('js/island-shop.ts') + read('js/village-town.ts')), '元表を直接引かない');
// 持っている装備は、自分の数値(hpBonus/atkBonus)で付け外しされる = 数値の見直しで変わらない
const party = read('js/party.ts');
assert(/fighter\.maxHp \+= item\.hpBonus;/.test(party) && /fighter\.atk \+= item\.atkBonus;/.test(party), '装備の付け外しは、アイテム自身の数値を使う');

// 5. 装備変更画面
const dex = read('js/island-dex.ts');
assert(dex.includes('いまより HP') && dex.includes('equipDiffHtml(item.hpBonus - currentHp)') && dex.includes('equipDiffHtml(item.atkBonus - currentAtk)'), '一覧の各装備に「いまより」の差が出る');
assert(dex.includes('getBlockyEquipLookLabel(item.part, item.rarity)') && dex.includes('みため:'), '服・足の装備に「みため」の名前が出る');
assert(dex.includes('EQUIP_PART_TRAIT_LABELS[equipmentSelectedPart]'), '部位の見出しに得意な能力(こうげき型など)が出る');
const css = read('css/style.css');
['.equip-trait', '.equip-vs', '.equip-look', '.equip-sub'].forEach(sel => assert(css.includes(sel), `${sel} のCSSがある`));

assert(dex.includes('<div class="equip-sub">'), '「いまより」「みため」「特殊効果」は2段目に出す(名前と数値の行を詰めない)');
console.log('Equipment stats tests passed: part traits, power budget, rarity order, wiring, UI.');
