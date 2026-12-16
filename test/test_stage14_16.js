/*
  ステージ14〜16(最終章)の登録チェック (2026/11/20 追加)
   ・STAGES / ボスの番号 / 雑魚の出現表 / 弱点 / 鮮度 / BGM / 島のプレビュー が、敵の名前とずれていない
   ・BGMのファイルが audio/ に実在する
   ・読み込み一覧(src/main.ts・index.html・tsconfig・sw.js)に迷路ファイルが登録されている
   ・迷路ファイルのテーマ表の敵の名前が、実在する敵と一致する
  どれも「ソースの文字を読むだけ」の確認なので、ゲーム本体は起動しない。
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

const config = read('js/config.ts');
const typesSrc = read('js/models-enemy-types.ts');
const stomach = read('js/stomach.ts');
const island = read('js/island-stage.ts');
const maze = read('js/maze-stage14-16.ts');

// 敵の名前を並び順どおりに読む(配列の番号 = ENEMY_TYPES のインデックス)
const body = typesSrc.slice(typesSrc.indexOf('const ENEMY_TYPES'));
const names = [...body.matchAll(/\n  \{ name: '([^']+)'/g)].map(m => m[1]);
const NEW = ['いちごかき氷の精', 'ソフトクリームスライム', 'キーンとひめ', '干し柿ゴーレム', 'するめん', '高野豆腐将軍', '杏仁豆腐の精', '小籠包ボム', '龍のひげ飴の精'];

console.log('\n[敵の登録] idx 43〜51');
check('ENEMY_TYPES の43〜51番が設計どおりの9体', NEW.every((n, i) => names[43 + i] === n), names.slice(43, 52).join(','));
check('敵の名前に重複がない', new Set(names).size === names.length);

console.log('\n[ステージの登録]');
for (const no of [14, 15, 16]) {
  check(`STAGES にステージ${no}があり、最初は未解放`, new RegExp(`\\{ no:${no},[^\\n]*unlocked:false`).test(config));
  check(`ステージ${no}のビジュアル設定がある`, new RegExp(`stageNo: ${no}, signature:`).test(config));
}
const sigs = [...config.matchAll(/stageNo: \d+, signature: '([^']+)'/g)].map(m => m[1]);
check('ビジュアル識別子が全ステージで重複しない', new Set(sigs).size === sigs.length);

const bossMap = Object.fromEntries([...config.match(/const STAGE_BOSS_TYPE_IDX[^\n]*\{([^}]*)\}/)[1].matchAll(/(\d+):\s*(\d+)/g)].map(m => [m[1], Number(m[2])]));
check('ステージ14のボス = キーンとひめ', names[bossMap[14]] === 'キーンとひめ', String(bossMap[14]));
check('ステージ15のボス = 高野豆腐将軍', names[bossMap[15]] === '高野豆腐将軍', String(bossMap[15]));
check('ステージ16のボス = 龍のひげ飴の精', names[bossMap[16]] === '龍のひげ飴の精', String(bossMap[16]));

const mobBlock = config.slice(config.indexOf('const STAGE_MOB_TYPE_IDX'));
const mobOf = (no) => (mobBlock.match(new RegExp(`\\n  ${no}: \\[([^\\]]*)\\]`)) || [, ''])[1].split(',').map(s => names[Number(s.trim())]);
check('ステージ14の雑魚 = 冷たい甘味+冷蔵庫の残り物5種', mobOf(14).join() === 'いちごかき氷の精,ソフトクリームスライム,期限切れ缶づめ兵,カビみかん砲手,期限切れおべんとう兵', mobOf(14).join());
check('ステージ15の雑魚 = 干し物+保存食5種', mobOf(15).join() === '干し柿ゴーレム,するめん,期限切れ卵兵,カビハム見張り,プレッツェルの騎士', mobOf(15).join());
check('ステージ16の雑魚 = 専用2種+飴・甘味4種', mobOf(16).join() === '杏仁豆腐の精,小籠包ボム,キャンディツイスト,カビもち甲板員', mobOf(16).join());

console.log('\n[弱点・鮮度・セリフ]');
for (const n of ['キーンとひめ', '高野豆腐将軍', '龍のひげ飴の精']) {
  check(`${n} の弱点が個別に決まっている`, stomach.includes(`'${n}': `));
  check(`${n} のボスのセリフがある`, new RegExp(`\\n  '${n}': \\{\\n    attack:`).test(config));
}
for (const n of NEW) check(`${n} の鮮度(賞味期限)の設定がある`, new RegExp(`'${n}':\\s+\\{ deadlineType`).test(config));

console.log('\n[BGM]');
for (const key of ['stage14', 'boss14', 'stage15', 'boss15', 'stage16', 'boss16', 'stage17', 'boss17']) {
  const m = config.match(new RegExp(`\\n  ${key}:\\s+'(audio/[^']+)'`));
  check(`${key} のBGMが設定されている`, !!m);
  if (m) check(`${key} のBGMファイル(${m[1]})が実在する`, fs.existsSync(path.join(root, m[1])));
}

console.log('\n[島のプレビュー]');
for (const no of [14, 15, 16]) {
  check(`ステージ${no}のプレビュー用モンスター・群れ・カメラがある`,
    new RegExp(`\\n  ${no}: \\[\\d+, \\d+\\],`).test(island) && new RegExp(`\\n  ${no}: \\[\\d+, \\d+, \\d+\\],`).test(island) && new RegExp(`\\n  ${no}: \\{\\n    camPos`).test(island));
}

console.log('\n[迷路ファイルの登録]');
check('src/main.ts の読み込み一覧に maze-stage14-16.ts', read('src/main.ts').includes("'js/maze-stage14-16.ts'"));
check('index.html に maze-stage14-16.ts と models-stage14-16.ts', read('index.html').includes('js/maze-stage14-16.ts') && read('index.html').includes('js/models-stage14-16.ts'));
check('tsconfig.json に maze-stage14-16.ts', read('tsconfig.json').includes('js/maze-stage14-16.ts'));
check('sw.js のプリキャッシュに maze-stage14-16', read('sw.js').includes("./js/maze-stage14-16.js"));
check('setupStage14〜17 と Floor1 が window に公開されている',
  maze.includes("window['setupStage' + no] =") && maze.includes("window['setupStage' + no + 'Floor1'] =") && maze.includes('[14, 15, 16, 17].forEach'));

console.log('\n[迷路のテーマ表]');
for (const no of [14, 15, 16]) {
  const blk = maze.slice(maze.indexOf(`\n  ${no}: {`), maze.indexOf('\n  },', maze.indexOf(`\n  ${no}: {`)));
  const boss = (blk.match(/bossName: '([^']+)'/) || [])[1];
  const mobs = [...(blk.match(/mobNames: \[([^\]]*)\]/) || [, ''])[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  check(`ステージ${no}: ボス名(${boss})が実在し、STAGE_BOSS_TYPE_IDX と一致`, names.includes(boss) && names[bossMap[no]] === boss);
  check(`ステージ${no}: 雑魚名が実在し、出現表と一致`, mobs.length >= 4 && mobs.every(n => names.includes(n)) && mobs.join() === mobOf(no).join(), mobs.join());
}


console.log('\n[ステージ17の菌王: 形態変化 + 麹の精]');
const KIN = ['ベタベタ菌王', 'ぷくぷく菌王', 'のこりび菌王'];
check('ENEMY_TYPES の52〜55番が 菌王3段階 + 麹の精', KIN.every((n, i) => names[52 + i] === n) && names[55] === '麹の精', names.slice(52, 56).join(','));
check('敵は全部で87種(寄生虫ビブリオ・腐った食べ物2種+103・104・105の専用7種+Mint新種4種を含む)', names.length === 87, String(names.length));
for (const n of KIN) {
  const blk = typesSrc.slice(typesSrc.indexOf(`{ name: '${n}'`), typesSrc.indexOf(`{ name: '${n}'`) + 600);
  check(`${n} はつかまえられない(uncatchable)`, /uncatchable: true/.test(blk));
  check(`${n} の弱点が個別に決まっている`, stomach.includes(`'${n}': `));
  check(`${n} のボスのセリフがある`, new RegExp(`\\n  '${n}': \\{\\n    attack:`).test(config));
  check(`${n} の鮮度の設定がある`, new RegExp(`'${n}':\\s+\\{ deadlineType`).test(config));
}
check('菌王の弱点が段階ごとに変わる(炭水化物→脂質→ミネラル)',
  stomach.includes("'ベタベタ菌王': { nutrient: 'carb'") && stomach.includes("'ぷくぷく菌王': { nutrient: 'fat'") && stomach.includes("'のこりび菌王': { nutrient: 'mineral'"));
check('麹の精の鮮度の設定がある', /'麹の精':\s+\{ deadlineType/.test(config));
check('図鑑の出現ステージに 52〜55・68〜70 = ステージ17', /MONSTER_HOME_STAGE_EXTRA[^\n]*52: 17, 53: 17, 54: 17, 55: 17/.test(config) && /MONSTER_HOME_STAGE_EXTRA[^\n]*68: 17, 69: 17, 70: 17/.test(config));
check('ステージ16に連戦(STAGE16_BOSS_CHAIN)はもう無い', !maze.includes('STAGE16_BOSS_CHAIN'));
const formMatch = config.match(/KIN_KING_FORM_TYPE_IDX[^=]*=\s*\[([^\]]+)\]/);
const formIdxList = formMatch ? formMatch[1].split(',').map(s => Number(s.trim())) : [];
check('菌王の形態の順番 = 寄生虫(仮の姿) → 菌王①②③', formIdxList.join() === '68,52,53,54' && names[68] === '寄生虫ビブリオ' && KIN.every((n, i) => names[formIdxList[i + 1]] === n), formIdxList.join());
const bc = read('js/battle-commands.ts');
check('battle-commands.ts がステージ17のフィナーレを呼んでいる(会話→クリア)',
  bc.includes("currentStageNo === 17 && currentMapMode === 'bossArena'") && bc.includes('window.runStage17Finale(finishClearWithFall)')); // 2026/12/16: 締め会話後に倒れてからクリアする形へ変更
check('フィナーレの関数が window に公開されている(連戦の関数は無い)',
  ['runStage17Finale', 'grantKojiSprite'].every(f => maze.includes(`window.${f} = ${f};`))
  && !maze.includes('window.stage16BossDefeated') && !maze.includes('window.spawnStage16NextBoss'));
const models = read('js/models-stage14-16.ts');
for (const f of ['buildKinKingSticky', 'buildKinKingPuffy', 'buildKinKingEmber', 'buildKojiSprite']) {
  check(`${f} が定義され、敵の定義で使われている`, models.includes(`function ${f}(`) && typesSrc.includes(`build: ${f}`));
}
const story = read('js/story.ts');
for (const key of ['stage14Intro', 'stage14FloorIntro', 'stage14BossIntro', 'stage14BossVictory',
                   'stage15Intro', 'stage15FloorIntro', 'stage15BossIntro', 'stage15BossVictory',
                   'stage16Intro', 'stage16FloorIntro', 'stage16BossIntro', 'stage16BossVictory',
                   'stage16KinPhase1', 'stage16KinPhase2', 'stage16KinPhase3', 'stage16FinalVictory']) {
  check(`ストーリー ${key} がある`, new RegExp(`\\n  ${key}: \\[`).test(story));
}
check('形態変化の会話キー(stage17FormChange1〜3)が story にあり、変身処理が使っている',
  ['stage17FormChange1', 'stage17FormChange2', 'stage17FormChange3'].every(k => new RegExp(`\\n  ${k}: \\[`).test(story))
  && read('js/battle-effects.ts').includes('stage17FormChange'));

// 2026/12/13 追加(ステージ13〜16の重さ対策): 散布飾りとボスの間の輪の光るキノコは
// 点光源なし(withLight:false)。点光源の数は前方描画では全ピクセルの計算量に直結し、
// 実測でステージ13〜16の1階は点光源27〜35個(ステージ1の1階は15個)だった。
console.log('\n[点光源の削減]');
const scenery = read('js/models-scenery.ts');
check('buildGlowMushroomClusterProp が withLight オプションで点光源を付け外しできる',
  scenery.includes('opts.withLight !== false'));
const maze13 = read('js/maze-stage13.ts');
check('ステージ13の散布キノコとボスの間の輪は点光源なし',
  (maze13.match(/buildGlowMushroomClusterProp\([^)]*withLight: false/g) || []).length >= 2);
check('ステージ14〜16・17の散布キノコとボスの間の輪は点光源なし',
  (maze.match(/buildGlowMushroomClusterProp\([^)]*withLight: false/g) || []).length >= 4);

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
