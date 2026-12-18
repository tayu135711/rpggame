// test_corridor_reward_boxes_1217.js — 学びの回廊のごほうび箱 (2026/12/17 仕様確定)
// 全問正解したときだけ奥の扉が開いてまっすぐ行くとクリアし、
// 大きい箱・中くらいの箱・小さい箱から1つ選べる。中身は家具、星1〜5装備、
// 星5は約5%で頭・服・足のどれか1品、一番ハズレは金ぴかの「完全な復活の薬」
// (持ち帰れるアイテム。使うと全員復活しHP・MPまんたん。2026/12/17 変更)。
// 2問以下は扉が開かず従来のコイン報酬。節目報酬は無い。
// 星5当選時は光があふれる演出+主人公が驚いて吹っ飛ぶモーション。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const corridor = read('js/island-corridor.ts');
const maze = read('js/maze-generate.ts');
const shop = read('js/island-shop.ts');
const html = read('index.html');
const css = read('css/style.css');
const battle = read('js/battle-commands.ts');
const dex = read('js/island-dex.ts');
const save = read('js/save.ts');

// --- 抽選テーブル ---
const table = corridor.match(/const CORRIDOR_REWARD_TABLE = \{([\s\S]*?)\};/);
check('抽選テーブルがある', !!table);
const num = (key) => {
  const m = table && table[1].match(new RegExp(key + ':\\s*([0-9.]+)'));
  return m ? Number(m[1]) : NaN;
};
const star5 = num('star5Chance');
const furniture = num('furnitureChance');
const equip = num('equipChance');
const fullRevive = num('fullReviveChance');
check('星5は約5%', star5 >= 0.04 && star5 <= 0.06, String(star5));
check('家具・星1〜4装備・完全な復活の薬が入っている',
  furniture > 0 && equip > 0 && fullRevive > 0);
check('確率の合計が1', Math.abs(star5 + furniture + equip + fullRevive - 1) < 1e-9,
  String(star5 + furniture + equip + fullRevive));
const weightsM = table && table[1].match(/equipRarityWeights:\s*\[([0-9, ]+)\]/);
const weights = weightsM ? weightsM[1].split(',').map((s) => Number(s.trim())) : [];
check('星1〜4の重みが4つある', weights.length === 4 && weights.every((w) => w > 0),
  weights.join(','));

// 抽選ロジックを実際に回して分布を確認する(テーブル値から再構成)
function roll(rng) {
  const parts = ['頭', '服', '足'];
  const r = rng();
  if (r < star5) return { kind: 'star5', part: parts[Math.floor(rng() * 3)] };
  if (r < star5 + furniture) return { kind: 'furniture' };
  if (r < star5 + furniture + equip) {
    const total = weights.reduce((a, b) => a + b, 0);
    let x = rng() * total; let rarity = 1;
    for (let i = 0; i < weights.length; i++) { x -= weights[i]; if (x < 0) { rarity = i + 1; break; } rarity = i + 1; }
    return { kind: 'equip', rarity, part: parts[Math.floor(rng() * 3)] };
  }
  return { kind: 'fullRevive' };
}
let seed = 123456789;
const rng = () => { // mulberry32
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const counts = { star5: 0, furniture: 0, equip: 0, fullRevive: 0 };
const star5Parts = { '頭': 0, '服': 0, '足': 0 };
const equipRarities = { 1: 0, 2: 0, 3: 0, 4: 0 };
const N = 200000;
for (let i = 0; i < N; i++) {
  const r = roll(rng);
  counts[r.kind]++;
  if (r.kind === 'star5') star5Parts[r.part]++;
  if (r.kind === 'equip') equipRarities[r.rarity]++;
}
const rate = (n) => n / N;
check('星5の実測が約5%', rate(counts.star5) > 0.045 && rate(counts.star5) < 0.055,
  rate(counts.star5).toFixed(4));
check('星5は頭・服・足のどれも出る',
  Object.values(star5Parts).every((n) => n > counts.star5 * 0.25),
  JSON.stringify(star5Parts));
check('家具の実測が約30%', rate(counts.furniture) > 0.285 && rate(counts.furniture) < 0.315,
  rate(counts.furniture).toFixed(4));
check('星1〜4装備の実測が約45%で全星が出る',
  rate(counts.equip) > 0.43 && rate(counts.equip) < 0.47
  && Object.values(equipRarities).every((n) => n > 0),
  rate(counts.equip).toFixed(4) + ' ' + JSON.stringify(equipRarities));
check('完全な復活の薬の実測が約20%(抽選率は従来どおり)',
  rate(counts.fullRevive) > 0.185 && rate(counts.fullRevive) < 0.215,
  rate(counts.fullRevive).toFixed(4));

// --- 進行の配線 ---
check('全問正解の結果を閉じると扉へ進む(即退出しない)',
  corridor.includes('beginCorridorRewardDoor();')
  && !/showShrineResult\(true, \(\) => \{\s*exitShrineArena/.test(corridor));
check('2問以下は従来のコイン報酬のまま',
  corridor.includes('const rewardCoins = correctCount * 50;')
  && corridor.includes('箱から選べる報酬は、全問正解したときだけだよ'));
check('節目報酬を足していない',
  !/corridor[\s\S]{0,80}節目報酬として/.test(corridor));
check('扉が開いて箱が3つ並ぶ',
  maze.includes('function openShrineDoor()')
  && maze.includes("size: 'large'") && maze.includes("size: 'medium'")
  && maze.includes("size: 'small'"));
check('まっすぐ進んで箱に近づくと選択が開く',
  maze.includes('corridorRewardPending()')
  && maze.includes('p.position.z <= -7.3')
  && maze.includes('openCorridorRewardBoxes()'));
check('箱選択モーダルに大・中・小の3つがある',
  html.includes('id="corridor-box-modal"')
  && html.includes('data-box-size="large"')
  && html.includes('data-box-size="medium"')
  && html.includes('data-box-size="small"')
  && html.includes('大きい箱') && html.includes('中くらいの箱')
  && html.includes('小さい箱'));
check('箱の大きさで確率は変えない(抽選は1回だけ)',
  corridor.includes('grantCorridorReward(rollCorridorReward())'));

// --- 付与とセーブ互換 ---
check('装備は部位指定で生成して所持リストへ入れる',
  shop.includes('partOverride?: EquipPartKey')
  && corridor.includes('w.createEquipItem(roll.rarity, undefined, roll.part)')
  && corridor.includes('w.playerEquipInventory.push(item)'));
check('家具は既存の抽選・付与経路を使う',
  corridor.includes('w.rollChestFurnitureKey()')
  && corridor.includes('w.grantDecorationItem(key, 1)'));
check('一番ハズレはその場で回復せず金ぴかの薬を持ち帰れる',
  corridor.includes("roll.kind === 'fullRevive'")
  && corridor.includes('consumables.fullRevivePotion = (consumables.fullRevivePotion || 0) + 1')
  && corridor.includes('金ぴかの 完全な復活の薬を てにいれた！')
  && corridor.includes("iconClass: 'golden-potion-icon'")
  && css.includes('.golden-potion-icon')
  && !corridor.includes('healPartyFully()')
  && !corridor.includes('consumables.potion += 1'));
check('説明文が薬の持ち帰りに合っている(旧表記が残っていない)',
  corridor.includes('一番ハズレは、金ぴかの「完全な復活の薬」だよ（持ち帰って使えて')
  && html.includes('一番ハズレは、金ぴかの「完全な復活の薬」だよ（持ち帰って使えて')
  && !corridor.includes('一番ハズレはきずぐすり')
  && !html.includes('一番ハズレはきずぐすり')
  && !corridor.includes('一番ハズレは、みんな完全復活')
  && !html.includes('一番ハズレは、みんな完全復活'));
check('戦闘中にもちものから使えて全員復活+HP・MPまんたん',
  battle.includes('金ぴかの完全な復活の薬')
  && battle.includes('confirmFullRevivePotion')
  && battle.includes('performFullRevivePotion')
  && battle.includes('healPartyFully()')
  && battle.includes('みんな HPもMPも まんたんだった… アイテムは もどってきた！'));
check('戦闘外のもちものからも対象を選ばず使える',
  dex.includes('金ぴかの完全な復活の薬')
  && dex.includes("kind === 'fullRevivePotion'")
  && dex.includes('healPartyFully()')
  && dex.includes('golden-potion-badge'));
check('付与した時点でセーブし、旧セーブでは0個として読める',
  (corridor.match(/saveGame\(false\)/g) || []).length >= 3
  && save.includes('fullRevivePotion: consumables.fullRevivePotion')
  && save.includes('consumables.fullRevivePotion = countOr(c.fullRevivePotion, 0)')
  && !corridor.includes('corridorRewardSave')
  && !corridor.includes('SAVE_VERSION'));

// --- 星5演出 ---
check('星5当選で光の演出が始まる',
  corridor.includes('playCorridorStar5Effect(')
  && html.includes('id="corridor-star5-effect"')
  && css.includes('.corridor-star5-rays')
  && css.includes('.corridor-star5-particles')
  && css.includes('.corridor-star5-caption'));
check('主人公が後ろへ吹っ飛んで着地する',
  corridor.includes('player.position.z = from.z + 2.5 * amp * easeOut')
  && corridor.includes('Math.sin(Math.PI * fly) * 1.55 * amp')
  && corridor.includes('player.rotation.x = from.rotX'));
check('吹っ飛びはゆれ設定・reduced-motionで止めず、光だけフラッシュ倍率で弱める',
  corridor.includes('const amp = 1;')
  && !corridor.includes('w.getScreenShakeScale()')
  && corridor.includes('w.getFlashScale()')
  && corridor.includes('const count = 42;')
  && corridor.includes('const duration = 2100;')
  && css.includes('@media (prefers-reduced-motion: reduce)'));
check('点滅アニメーションは使わない',
  !/corridor-star5[^}]*animation:[^;]*(blink|flash|pulse)/.test(css));
check('演出中は入力を止め、終わってから発表する',
  corridor.includes('playCorridorStar5Effect(() => showCorridorRewardResult(granted))'));
check('場面切替で箱・扉・進行状態を片付ける',
  maze.includes('corridorRewardBoxMeshes = [];')
  && corridor.includes('function resetCorridorRewardState()')
  && corridor.includes('resetCorridorRewardState();'));

console.log(`\n学びの回廊ごほうび箱: ${pass} passed / ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
