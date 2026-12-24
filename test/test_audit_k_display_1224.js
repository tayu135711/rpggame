// 2026/12/24 リリース前チェック周K(表示・文言・装備説明の一致)の回帰固定。
// 数値・判定・報酬・解放・セーブ形式は変えず、表示/文言だけ直した分。
// 実判定の根拠:
// - 協力はスナップショット Fighter の equips が全て null(coop-battle.ts)で
//   装備固有効果が一切効かない。部屋コード対戦(PvP)は別エンジンで装備なし。
// - みんなと対戦(アリーナ)は自編成が実パーティのため、弱点/継続回復/復活/
//   状態異常無効+反撃/攻撃時デバフ/星5部位効果/専用装備は効く。
//   ただし戦闘開始時の装備効果は battle-ui.ts で協力・アリーナとも除外され、
//   栄養総攻撃もアリーナ不可のため栄養の余韻も発動しない。
// - とくぎ変更は協力スナップショット技に含まれ、アリーナ自編成でも効く。
//   除外されるのは部屋コード対戦だけ(getFighterSkillInfoForPvp)。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const config = read('js/config.ts');
const dex = read('js/island-dex.ts');
const main = read('js/main.ts');
const party = read('js/party.ts');
const battleUi = read('js/battle-ui.ts');
const coop = read('js/coop-battle.ts');
const indexHtml = read('index.html');
const pkg = JSON.parse(read('package.json'));

const CP = '（協力・部屋コード対戦では効かない）';
const CAP = '（協力・みんなと対戦・部屋コード対戦では効かない）';

// 実判定側の前提が崩れていないこと
ok(coop.includes("equips: { '頭': null, '服': null, '足': null }"), '協力スナップショットは装備を持ち込まない(前提)');
ok(battleUi.includes('!(enemy as any).isCoopBattle && !(enemy as any).isArenaBattle && typeof window.applyBattleStartEquipEffects'),
  '戦闘開始装備効果は協力・アリーナで除外(前提)');

// 1. アリーナで効く効果は例外を協力・部屋コード対戦に限る
for (const label of ['弱点ダメージが15%上がる', 'ラウンド終了時、最大HPの5%回復する', '戦闘中1回だけ、倒れたときに']) {
  ok(config.includes(label) && config.split(label)[1].slice(0, 120).includes(CP), `${label}…に協力・部屋コード対戦例外`);
}
ok(config.includes(`反撃する${CP}`), '状態異常無効+反撃の例外は協力・部屋コード対戦(みんなと対戦では効く)');
ok(!config.includes('（協力・対戦では効かない）'), '曖昧な「協力・対戦」表記が残っていない');
ok((config.match(new RegExp(CP.replace(/[（）・]/g, '\\$&'), 'g')) || []).length >= 15,
  '固有効果ラベル全体に例外注記が横展開されている');

// 2. アリーナでも効かない効果は3モード例外
ok(config.includes(`栄養の余韻：最初の1回は栄養が減らない${CAP}`), '栄養の余韻はみんなと対戦でも効かない');
ok(config.includes(`つ増える${CAP}`) && config.includes(`%上がる${CAP}`), '戦闘開始効果はみんなと対戦でも効かない');

// 3. とくぎ変更・とげ・クラーケン全体は部屋コード対戦だけ例外
ok(config.includes('部屋コード対戦では効かない）`'), 'とくぎ変更ラベルに部屋コード対戦例外');
ok(party.includes('部屋コード対戦では効かない'), 'とげの反撃説明に部屋コード対戦例外');
ok(config.includes('全体こうげき（部屋コード対戦では単体）'), 'クラーケン全体の例外は部屋コード対戦に特定');
ok(indexHtml.includes('全体こうげきです（部屋コード対戦では単体）'), 'あそびかたも同じ表記');
ok(indexHtml.includes('そうびと推奨Lv'), 'あそびかたにそうび例外と推奨Lvの意味がある');

// 4. 桜餅も装備できる案内(canUseEquipmentと一致)
ok(party.includes('isSweetPotatoAlly'), 'canUseEquipmentは桜餅可(前提)');
ok((dex.match(/そうびできるのは 主人公・タケオ・桜餅だけだよ/g) || []).length === 4,
  '装備不可トースト4か所が桜餅を含む');
ok(!dex.includes('そうびできるのは 主人公と タケオだけだよ'), '旧トーストが残っていない');

// 5. 図鑑推奨Lvの意味注記(改名はしない)
ok(dex.includes('つかまえた時の目安') && dex.includes('強さの目安'), '図鑑推奨Lvに意味注記がある');
ok(dex.includes('推奨Lv ${recommendedLv}'), '図鑑の「推奨Lv」表記自体は変えていない');

// 6. 門前警告: カビ/傷みの言い分けと平均Lvは生存メンバーだけ
ok(main.includes('が かびて弱い') && main.includes('が 傷んで弱い'), '門前警告がカビと傷みを言い分ける');
ok(main.includes('const aliveMembers = members.filter'), '門前警告の平均Lvは生存メンバーだけ');
ok(main.includes('aliveMembers.length'), '平均Lvの分母も生存メンバー');

ok(pkg.scripts.test.includes('test_audit_k_display_1224.js'), 'package.jsonのtestに登録');

console.log(`\n周K表示一致: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
