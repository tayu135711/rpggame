/**
 * test/test_stage17_refresh.js — ステージ17刷新「発酵の参道」(2026/12/13)
 * 1) 発酵の進み: 封印の松明の点火数で0→1。色は腐敗(緑)→発酵(暖色)へ移り、
 *    胞子の濃さは収まり、光は少し明るくなる。点光源は増やさない。
 * 2) 石像の回想会話: 3択(真面目/普通/面白)、主人公の一人称なし、
 *    全部読むと限定会話。読まなくても進行に影響なし。
 * 3) 通常宝箱1つ(道脇)＋隠し1か所(台座の陰のひび割れ壁、金箱は★4上限)。
 * 4) 静的ピン: 案内文、松明の順番点火は不変、粒子はPoints 1つ、
 *    隠し壁の3分割、到達可能性の要所(宝箱・隠し入口)が登録されている。
 * 実行方法: node test/test_stage17_refresh.js
 */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const src = read('js/maze-stage14-16.ts');
const storySrc = read('js/story.ts');
const generateSrc = read('js/maze-generate.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

const progress = loadActualFunction('js/maze-stage14-16.ts', 'stage17FermentationProgress').invoke;
const lerp = loadActualFunction('js/maze-stage14-16.ts', 'stage17LerpColor').invoke;
const palette = loadActualFunction('js/maze-stage14-16.ts', 'stage17FermentationPalette', {
  stage17LerpColor: lerp,
}).invoke;
const torchInRange = loadActualFunction('js/maze-stage14-16.ts', 'stage17TorchInLightRange').invoke;
const statueDialogue = loadActualFunction('js/maze-stage14-16.ts', 'stage17StatueDialogue').invoke;
const allRead = loadActualFunction('js/maze-stage14-16.ts', 'stage17StatuesAllRead').invoke;
const isStarCappedChestId = loadActualFunction('js/maze-generate.ts', 'isStarCappedChestId', {
  window: {}, EVENT_UNLOCK_GOLD_CHEST_IDS: [],
}).invoke;
const capChestEquipRarity = loadActualFunction('js/maze-generate.ts', 'capChestEquipRarity', {
  window: {}, isStarCappedChestId,
}).invoke;

// ---- 発酵の進み ----
check('発酵の進み: 未点火は0、全点火は1', progress(0, 16) === 0 && progress(16, 16) === 1);
check('発酵の進み: 半分点火は0.5', progress(8, 16) === 0.5);
check('発酵の進み: 範囲外は0〜1に収まる', progress(-1, 16) === 0 && progress(99, 16) === 1 && progress(1, 0) === 0);
const p0 = palette(0), pHalf = palette(0.5), p1 = palette(1);
check('色: 腐敗(緑)から発酵(暖色)へ移る(海の赤成分が増え緑成分が減る)',
  ((p1.sea >> 16) & 255) > ((p0.sea >> 16) & 255)
  && ((pHalf.sea >> 16) & 255) > ((p0.sea >> 16) & 255)
  && ((p1.sea >> 16) & 255) > ((pHalf.sea >> 16) & 255));
check('胞子: 発酵が進むと濃さが収まる', p0.sporeOpacity > pHalf.sporeOpacity && pHalf.sporeOpacity > p1.sporeOpacity);
check('光: 発酵が進むと少し明るくなる(点光源は増やさない)',
  p1.hemi > p0.hemi && p1.sun > p0.sun && p0.hemi === 0.76 && p0.sun === 0.4);
check('色の混ぜ方: 端点は元の色そのまま', lerp(0x112233, 0x445566, 0) === 0x112233 && lerp(0x112233, 0x445566, 1) === 0x445566);

// ---- 石像の回想会話 ----
const statueLabels = [];
const statueMemories = [];
for (let idx = 0; idx < 15; idx++) {
  const lines = statueDialogue('テストボス', idx);
  const choice = lines.find((l) => l && Array.isArray(l.choice));
  check(`石像${idx + 1}: 3択が真面目/普通/面白の順`,
    !!choice && choice.choice.length === 3
    && choice.choice.map((c) => c.tone).join(',') === 'serious,normal,funny');
  const heroLines = [];
  for (const l of lines) {
    if (l && l.name === 'あなた') heroLines.push(l.text);
    if (l && Array.isArray(l.choice)) for (const c of l.choice) {
      for (const cl of c.lines) if (cl.name === 'あなた') heroLines.push(cl.text);
    }
  }
  check(`石像${idx + 1}: 主人公の一人称(ぼく/わたし)が無い`,
    heroLines.length > 0 && heroLines.every((t) => !/ぼく|わたし/.test(t)), heroLines.join('/'));
  check(`石像${idx + 1}: 台座にボス名が刻まれている`, String(lines[0]).includes('テストボス'));
  if (choice) statueLabels.push(...choice.choice.map((c) => c.label));
  statueMemories.push(String(lines[0]));
}
check('石像15体: 選択肢ラベル45件がすべて石像ごとに違う',
  statueLabels.length === 45 && new Set(statueLabels).size === 45);
check('石像15体: 回想文も石像ごとに違う',
  new Set(statueMemories).size === 15);
// 2026/12/24 点検: ステージ11バーガーファイターの石像が抜けていた。
// ステージ10は証の祭壇(ボスなし)なので、歴代ボスは1〜9・11〜16の15体。
check('石像: ステージ11バーガーファイター(idx95)が並びに入る',
  src.includes('const bossStages = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16];')
  && src.includes('const idx = stageNo === 11 ? 95'));
check('石像: ステージ3の回想はココナッツ大将軍(メロンの文が残っていない)',
  statueMemories[2].includes('ヤシの木の将軍')
  && !statueMemories.join('').includes('メロン'));
check('石像: ステージ11の回想はバーガーファイターの拳',
  statueMemories[9].includes('バンズ') && statueMemories[9].includes('拳'));
check('石像: 既読フラグ番号は従来維持(新規は15番・12以降はずらさない)',
  src.includes('const flagIndex = stageNo === 11 ? bossStages.length - 1 : (stageNo > 11 ? i - 1 : i);'));
// 薄い会話選択肢3か所は外し、セリフ自体は残す(2026/12/14 全ステージ点検)
const stage7Src = read('js/maze-stage7.ts');
const stage8Src = read('js/maze-stage8.ts');
check('薄い選択肢: ステージ7「鉄板テーブル」は選択肢なし・セリフあり',
  !stage7Src.includes("choiceTitle: '冷蔵室の奥のメモ'")
  && stage7Src.includes('鉄板テーブルを見つけた！ 島に飾れる家具だ。'));
check('薄い選択肢: ステージ8「焼き色の棚」は選択肢なし・セリフあり',
  !stage8Src.includes("choiceTitle: '焼き色の棚'")
  && stage8Src.includes('棚にパンが3つ並んでいる。うすい色、きつね色、こんがり色。'));
check('薄い選択肢: ステージ8「窯の置物」は選択肢なし・セリフあり',
  !stage8Src.includes("choiceTitle: '窯の置物のメモ'")
  && stage8Src.includes('窯の置物を見つけた！ 島に飾れる家具だ。'));
check('全部読んだ判定', allRead(15, 15) === true && allRead(14, 15) === false && allRead(0, 0) === false);
check('全部読んだときの限定会話がある', storySrc.includes('stage17StatueAllRead: ['));
check('石像の既読は storyFlags に保存される', src.includes('stage17StatueRead${flagIndex + 1}'));

// ---- 宝箱と隠し ----
check('隠しの金箱は★4上限の対象(hidden-17-road-chest)',
  isStarCappedChestId('hidden-17-road-chest') === true
  && capChestEquipRarity('hidden-17-road-chest', 5) === 4);
check('通常宝箱は★4上限の対象ではない(本線の箱として通常抽選)',
  isStarCappedChestId('stage17-road-chest') === false);
check('隠しは spawnHiddenRoomCustom で金箱(kind chest・direct)',
  src.includes("kind: 'chest', condition: 'direct'") && src.includes('id: STAGE17_HIDDEN_ID'));
check('通常宝箱を道脇に置く', src.includes('spawnChest(STAGE17_CHEST_POS.x, STAGE17_CHEST_POS.z, false, STAGE17_CHEST_ID)'));

// ---- 静的ピン ----
check('案内文が発酵の参道を指す', src.includes('発酵の参道：封印の松明を灯すと、腐敗が発酵に変わっていく'));
check('入場会話に発酵と石像の説明がある', storySrc.includes('腐敗の気配が少しずつ発酵の香りに変わっていく'));
// 2026/12/18 絞る案2: 次に灯る一本だけ燻らせるため break ではなく
// nextTorch(未点火の先頭)だけが点火判定を受ける形に変わった。順番は不変。
check('松明は順番にしか灯らない(現行維持)',
  src.includes('const nextTorch = stage17SealingTorches.find((t) => !t.lit)')
  && /if \(entry === nextTorch\) \{[\s\S]*?if \(stage17TorchInLightRange\(dx, dz\)\) lightStage17SealingTorch\(entry\);/.test(src));
// 2026/12/14 見直し: 松明は x=±3.8。旧半径3.6では道の真ん中を歩いても
// 1本も灯らず発酵が始まらなかった。真ん中(横距離3.8)で灯り、
// 次の対(縦に8先)は先回りして灯らないこと。
check('松明: 道の真ん中を歩くと灯る(横距離3.8)',
  torchInRange(3.8, 0) === true && torchInRange(-3.8, 1.5) === true);
check('松明: 次の対は先回りして灯らない(縦8先・入口の5手前)',
  torchInRange(3.8, 8) === false && torchInRange(3.8, 5) === false);
check('松明: 柱に当たり判定が付く(通り抜け防止。候補登録では隙間判定で弾かれた)',
  src.includes('obstacles.push({ x, z, r: 0.25 });'));
// 2026/12/16 追随: 点火フェード(fade 0→1)が掛かる形になった。フェード完了後は従来どおり1.3倍基準
check('松明: 点火で大きくした炎(1.3倍)がゆらぎで戻らない',
  src.includes('const s = 1.3 * fade * (1 + flick * 0.12); u.flameOuter.scale.set(s, 1.3 * fade * (1 + flick * 0.18), s);'));
check('胞子はPoints 1つ・点光源なし',
  src.includes('new THREE.Points(geo, mat)') && !/buildStage17SporePoints[\s\S]*?PointLight[\s\S]*?spawnStage17StatueSecret/.test(src));
check('東の壁は隠し入口で3分割される', src.includes('東の壁は隠し部屋の入口(石像の台座の陰)で3つに分ける'));
check('到達可能性の要所に宝箱と隠し入口が入っている',
  src.includes('{ x: STAGE17_CHEST_POS.x + 1.4, z: STAGE17_CHEST_POS.z }')
  && src.includes('{ x: halfW - 1.6, z: hiddenZ }'));
check('半分点火で発酵のトーストが出る', src.includes('腐敗のにおいが、発酵の香りに変わってきた'));
check('決戦の間には発酵の演出を持ち込まない', src.includes('発酵の演出も決戦の間には持ち込まない'));
check('確認用の getStage17Debug がある', src.includes('window.getStage17Debug = getStage17Debug')
  || src.includes('(window as any).getStage17Debug = getStage17Debug'));
check('敵の配置は現行維持(くされおにぎり/くさりたまご/プール)',
  src.includes('spawnEnemy(0, 17, [rottenOnigiri]') && src.includes('spawnEnemy(0, 1, [rottenEgg]'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
