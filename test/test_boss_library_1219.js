/*
  ライブラリ素材ボス8体(2026/12/19)
  モーション付きCC BY 4.0素材をステージ本線ボスへ置き、旧ボスは
  同じステージの中ボス(ボスの間の脇の門番)へ回す。
  ・種族は末尾追加(idx90〜97)。旧ボスの種族・図鑑・セーブ記録は消さない
  ・数値・必殺効果・報酬・解放条件は旧ボスの帯を引き継ぐ
  ・クレジットは LICENSES.md・スタッフロール・README・公開README・
    あそびかた(index.html)の5か所へ同期
  ・丸い球状キャラへの手足追加なし。オートバトルなし
  実行方法: node test/test_boss_library_1219.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const NEW_BOSSES = [
  { stage: 2, idx: 90, name: 'ジンジャーブレッド将軍', evolved: '大将軍ジンジャーブレッド', glb: 'gingerbread-man.glb', oldIdx: 9 },
  { stage: 5, idx: 91, name: 'ぷかぷかいか', evolved: 'よるのぷかぷかいか', glb: 'squid.glb', oldIdx: 17 },
  { stage: 6, idx: 92, name: 'クラーケン大王', evolved: '深海のクラーケン大王', glb: 'kraken.glb', oldIdx: 23 },
  { stage: 7, idx: 93, name: 'ブリトーファイター', evolved: '炎のブリトーファイター', glb: 'taco-fighter.glb', oldIdx: 29 },
  { stage: 8, idx: 94, name: 'まるパンファイター', evolved: '目覚めのまるパンファイター', glb: 'arepa-fighter.glb', oldIdx: 35 },
  { stage: 11, idx: 95, name: 'バーガーファイター', evolved: '黄金バーガーファイター', glb: 'hamburguer-fighter.glb', oldIdx: 40 },
  { stage: 15, idx: 96, name: 'パンプキンナイト', evolved: '黄金パンプキンナイト', glb: 'pumpkin-knight.glb', oldIdx: 48 },
  { stage: 16, idx: 97, name: 'わたあめおばけ', evolved: '虹色わたあめおばけ', glb: 'cute-ghost.glb', oldIdx: 51 },
];
const CREDITS = [
  '"Gingerbread Man" by aimee', '"squid" by carlin.chu', '"The Kraken" by Fabian van Dorst',
  '"Taco Fighter" by Lucluc lucia', '"Arepa V4 Fighter" by Lucluc lucia',
  '"Hamburguer Fighter" by Lucluc lucia', '"Pumpkin Knight" by Skeletal_raven_arts',
  '"Cute Ghost - Animated (Idle, Wave, Scared)" by Arsyuta777',
];

console.log('\n素材ファイルと定義:');
{
  const food = read('js/models-food-monsters.ts');
  let total = 0;
  for (const b of NEW_BOSSES) {
    const p = path.join(root, 'images/models/boss-library', b.glb);
    const size = fs.existsSync(p) ? fs.statSync(p).size : 0;
    total += size;
    check(`${b.name} のGLBがある(${b.glb})`, size > 50000 && size < 1500000, `size=${size}`);
    check(`${b.name} の素材定義と名前対応がある`,
      food.includes(`images/models/boss-library/${b.glb}`) && food.includes(`'${b.name}':`));
  }
  check('8体合計が約4.6MB(軽量化済み)', total > 3000000 && total < 5500000, `total=${total}`);
}

console.log('\n種族と配置:');
{
  const types = read('js/models-enemy-types.ts');
  const config = read('js/config.ts');
  const maze = read('js/maze-generate.ts');
  for (const b of NEW_BOSSES) {
    check(`${b.name}(idx${b.idx})と進化形 ${b.evolved} がある`,
      types.includes(`name: '${b.name}'`) && types.includes(`evolvedName: '${b.evolved}'`));
    if (b.stage !== 11) {
      check(`ステージ${b.stage}の本線ボスが idx${b.idx}`,
        config.includes(`${b.stage}: ${b.idx}`));
    }
    if (b.stage === 5) {
      check('ステージ5の旧ボス海の精霊(idx17)は中ボスとして出現しない(出現停止)',
        !maze.includes('OLD_BOSS_MIDBOSS_IDX: Record<number, number> = { 2: 9, 5: 17') && !config.includes("name: '怒りの海の精霊'")
        && config.includes("{ baseStage: 5, bossTypeIdx: 91, name: '怒りのぷかぷかいか' }"));
    } else {
      check(`ステージ${b.stage}の中ボスは旧ボス idx${b.oldIdx}`,
        maze.includes(`${b.stage}: ${b.oldIdx}`));
    }
  }
  check('ステージ11はバーガーファイター(idx95)を直接配置',
    read('js/maze-stage11.ts').includes('spawnBoss(x, z, 95)'));
  check('中ボス配置ヘルパーがある', maze.includes('function spawnOldBossMidboss(')
    && maze.includes('standGuard: true'));
  check('旧ボスの種族定義は残っている',
    ['羊羹将軍', '海の精霊', 'うに大王', '溶岩ステーキ王', '大あくびフランスパン将軍',
     'おにぎりロード', '高野豆腐将軍', '龍のひげ飴の精']
      .every((n) => types.includes(`name: '${n}'`)));
}

console.log('\n捕獲・報酬・図鑑まわり:');
{
  const battleUi = read('js/battle-ui.ts');
  const maze = read('js/maze-generate.ts');
  check('中ボスの旧ボスとバーガーファイターもボスの種(初回捕獲ロック)',
    battleUi.includes('[9, 17, 23, 29, 35, 48, 51, 95].includes(idx)'));
  check('ボス報酬の解決はステージ11=idx95', maze.includes('stageNo === 11 ? 95'));
  for (const b of NEW_BOSSES) {
    check(`${b.name} の固定ドロップと星5表がある`,
      (maze.match(new RegExp(`'${b.name}':`, 'g')) || []).length >= 2);
    check(`${b.name} の図鑑 lore と知識がある`,
      read('js/monster-lore.ts').includes(`'${b.name}':`)
      && read('js/knowledge.ts').includes(`target: '${b.name}'`));
    check(`${b.name} の鮮度・味方とくぎ・戦闘セリフがある`,
      read('js/config.ts').includes(`'${b.name}':`));
  }
  check('星5プールは品名で重複除去(旧/新で同じ品を二重に引かない)',
    maze.includes('seenStar5Names'));
}

console.log('\nクレジット同期(5か所):');
{
  const files = ['LICENSES.md', 'js/ending.ts', 'index.html', 'README.md', 'public/README.md'];
  for (const f of files) {
    const s = read(f);
    check(`${f} に8件すべてのCC BY 4.0クレジットがある`,
      CREDITS.every((c) => s.includes(c)) && (s.match(/CC BY 4\.0/g) || []).length >= 8);
  }
  const licenses = read('LICENSES.md');
  check('台帳に改変表記(軽量化・頭部修正・FBX変換)がある',
    licenses.includes('頭部') && licenses.includes('FBX'));
}

console.log('\nぷかぷかいか改名と旧名セーブ互換:');
{
  const save = read('js/save.ts');
  check('仲間復元で旧名いか大将→ぷかぷかいかへ寄せる',
    save.includes("'いか大将': 'ぷかぷかいか'")
    && save.includes("'深海のいか大将': 'よるのぷかぷかいか'"));
  check('図鑑・捕獲・撃破記録でも旧名を新名へ寄せる(怒りの形も)',
    save.includes("'怒りのいか大将': '怒りのぷかぷかいか'")
    && save.includes("'怒りの深海のいか大将': '怒りのよるのぷかぷかいか'"));
  const synced = ['js/story.ts', 'js/monster-lore.ts', 'js/knowledge.ts', 'js/config.ts', 'LICENSES.md'];
  check('会話・図鑑・豆知識・クイズ対象・証・台帳は新名に同期',
    synced.every((f) => read(f).includes('ぷかぷかいか') && !read(f).includes('いか大将')));
}

console.log('\n境界の維持:');
{
  const wreck = read('js/models-event-wreck.ts');
  check('フォールバックは手組み丸体(手足を付けない)',
    wreck.includes('buildGingerbreadGeneral') && wreck.includes('buildCottonCandyGhost')
    && wreck.includes('buildMintFallback'));
  check('オートバトルを追加していない',
    !read('js/models-enemy-types.ts').includes('autoBattle')
    && !read('js/maze-generate.ts').includes('spawnOldBossMidboss') === false);
}

// 撃破中も素材クリップを進める(最後のセリフ〜倒れる間の凍結防止)
{
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'main.ts'), 'utf8');
  const loops = mainSrc.match(/defeatingModels \|\| \[\]\) window\.updateCharacterPresentation/g) || [];
  check('通常/部屋戦闘の両ループで撃破中モデルも表示更新する', loops.length === 2, `loops=${loops.length}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

