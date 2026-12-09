// ストーリー見直しのテスト: 改名の取り残し・最終ボスの扱い・削除された仕様への言及・
// 句読点と口調の崩れがないこと。テキスト中心の検査(数値は触らない)。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
// コメントを除く(コメント中の古い名前に引っかからないため)
function stripComments(s) { return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); }
function countOcc(s, sub) { return (s.match(new RegExp(sub.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length; }
function listJsFiles() {
  return fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.ts')).map(f => 'js/' + f);
}

// =========================================================
// 1) 改名の取り残し
// =========================================================
console.log('--- 1) 改名の取り残し ---');
{
  // 2026/12/04 ステージ1の独自性リライトで改名(チョコおばけ→チョコドロップ、
  // ホールケーキ王→バースデーケーキ王)。旧名は save.ts の移行用エイリアス
  // (TYPE_NAME_ALIASES)の中だけに残るのが意図通り。それ以外に出たら取り残し。
  const oldNames = ['チョコおばけ', 'ビターチョコおばけ', 'ホールケーキ王', 'ホールケーキ大王'];
  let other = 0; const where = [];
  for (const f of listJsFiles()) {
    if (f === 'js/save.ts') continue;
    const src = stripComments(read(f));
    for (const oldName of oldNames) {
      const n = countOcc(src, oldName);
      if (n) { other += n; where.push(`${f}:${oldName}:${n}`); }
    }
  }
  for (const oldName of oldNames) {
    const n = countOcc(read('index.html'), oldName);
    if (n) { other += n; where.push(`index.html:${oldName}:${n}`); }
  }
  check('ステージ1の旧名(チョコおばけ・ホールケーキ王ほか)は移行用エイリアス以外に無い', other === 0, where.join(', '));
  const save = stripComments(read('js/save.ts'));
  check('save.ts の移行用エイリアスにステージ1の旧名がある',
    save.includes("'チョコおばけ': 'チョコドロップ'") && save.includes("'ビターチョコおばけ': 'ビターチョコドロップ'") &&
    save.includes("'ホールケーキ王': 'バースデーケーキ王'") && save.includes("'ホールケーキ大王': 'バースデーケーキ大王'"));
}
{
  // 仲良しペアのチョコドロップは、改名後も敵と同じ名前のまま。
  // 改名ギャグの会話(ペアの会話ブロック内に7回)が残っていること。
  const mg = read('js/maze-generate.ts');
  const n = countOcc(mg, 'チョコドロップ');
  const first = mg.indexOf('チョコドロップ');
  const last = mg.lastIndexOf('チョコドロップ');
  const block = mg.slice(first, last + 100);
  check('チョコドロップ はペアの会話ブロック内に7回だけ(改名ギャグ)', n === 7 && block.includes('ドーナツリング') && block.includes('チョコ・おばけ'), `件数=${n}`);
}
{
  // 黒蜜の記憶喰らい は save.ts の移行用マップ2か所だけ(仲間の復元用
  // TYPE_NAME_ALIASES と、図鑑などの名前セット用 RENAMED_MONSTER_NAMES。
  // 2026/12/04 セーブ互換性総点検で名前セット側にも対応表が要ることが分かり追加)。
  const files = listJsFiles();
  let other = 0; const where = [];
  for (const f of files) {
    if (f === 'js/save.ts') continue;
    const n = countOcc(stripComments(read(f)), '黒蜜の記憶喰らい');
    if (n) { other += n; where.push(`${f}:${n}`); }
  }
  check('黒蜜の記憶喰らい は移行用エイリアス以外に無い', other === 0, where.join(', '));
  const save = stripComments(read('js/save.ts'));
  check('save.ts の移行用エイリアスが残っている', countOcc(save, '黒蜜の記憶喰らい') === 2 && save.includes("TYPE_NAME_ALIASES") && save.includes("RENAMED_MONSTER_NAMES"));
  const story = read('js/story.ts');
  check('ステージ13の会話は ダークモンブラン', story.includes('stage13BossIntro') && story.includes('ダークモンブラン') && story.includes('stage13DarkMontBlancReunion'));
}
{
  const village = read('js/story.ts');
  check('村の会話(ステージ1)も バースデーケーキ王', village.includes('バースデーケーキ王とかいう大きなケーキの怪物'));
}

// =========================================================
// 2) 最終ボスの扱い(最後は のこりび菌王。龍のひげ飴の精は1戦目)
// =========================================================
console.log('--- 2) 最終ボスの扱い ---');
{
  const maze = read('js/maze-stage14-16.ts');
  check('ステージ16に連戦(STAGE16_BOSS_CHAIN)はもう無い(ボスは龍のひげ飴の精だけ)', !maze.includes('STAGE16_BOSS_CHAIN'));
  const cfg = read('js/config.ts');
  const fm = cfg.match(/KIN_KING_FORM_TYPE_IDX[^=]*=\s*\[([^\]]+)\]/);
  const forms = fm ? fm[1].split(',').map(s => Number(s.trim())) : [];
  const types = read('js/models-enemy-types.ts');
  const names = [...types.matchAll(/\n  \{ name: '([^']+)'/g)].map(x => x[1]);
  check('菌王の形態変化の最後は のこりび菌王(idx54)', forms[forms.length - 1] === 54 && names[54] === 'のこりび菌王', `forms=${forms.join()}`);
}
{
  const story = read('js/story.ts');
  const s = story.indexOf('stage16FinalVictory');
  const sec = s >= 0 ? story.slice(s, s + 2000) : '';
  check('stage16FinalVictory は のこりび菌王', sec.includes('のこりび菌王'));
  const bad = story.split('\n').filter(l => l.includes('龍のひげ飴の精') && l.includes('最終ボス'));
  check('龍のひげ飴の精 を最終ボス扱いしていない', bad.length === 0, bad.join(' / '));
}
{
  const ending = read('js/ending.ts');
  check('エンディングも最後の1体を のこりび菌王 としている', ending.includes('のこりび菌王'));
  const cfg = read('js/config.ts');
  const bgm = cfg.slice(cfg.indexOf('const BOSS_BGM_BY_TYPE_IDX'), cfg.indexOf('const BOSS_BGM_BY_TYPE_IDX') + 200);
  check('最終ボス専用曲は idx54(のこりび菌王)', bgm.includes('54:'));
  const types = read('js/models-enemy-types.ts');
  check('ENEMY_TYPES に のこりび菌王 がある', types.includes("{ name: 'のこりび菌王'"));
  const speech = cfg.slice(cfg.indexOf('BOSS_SPEECH_LINES'), cfg.indexOf('BOSS_SPEECH_LINES') + 8000);
  check('BOSS_SPEECH_LINES に のこりび菌王 のキーがある', speech.includes("'のこりび菌王'"));
}

// =========================================================
// 3) 削除された仕様への言及
// =========================================================
console.log('--- 3) 削除された仕様への言及 ---');
{
  const files = listJsFiles();
  let total = 0; const where = [];
  for (const f of files) {
    const n = countOcc(read(f), 'ガチャ機');
    if (n) { total += n; where.push(`${f}:${n}`); }
  }
  check('存在しない ガチャ機 への言及が無い', total === 0, where.join(', '));
}
{
  const files = listJsFiles();
  let total = 0; const where = [];
  for (const f of files) {
    const src = read(f);
    const n = countOcc(src, 'ガチャが まわせる') + countOcc(src, 'ガチャが回せる');
    if (n) { total += n; where.push(`${f}:${n}`); }
  }
  check('存在しないガチャ解放の文言が無い', total === 0, where.join(', '));
}
{
  const corridor = read('js/island-corridor.ts');
  check('回廊の説明はコイン報酬になっている', corridor.includes('コインが もらえるよ'));
  check('回廊の報酬コードはコイン(全問正解120・1問以上正解で正解数×30、0問は報酬なし・クリア扱いなし)', corridor.includes('coins += 120') && corridor.includes('correctCount * 30') && corridor.includes('correctCount >= 1') && !corridor.includes('Math.max(30, correctCount * 30)'));
  const town = read('js/village-town.ts');
  check('村の子の回廊ヒントもコイン報酬になっている', town.includes('クイズに挑戦すると、コインがもらえるらしいよ'));
}

// =========================================================
// 4) 句読点・口調
// =========================================================
console.log('--- 4) 句読点・口調 ---');
{
  const story = read('js/story.ts');
  const bad = story.split('\n').filter(l => l.includes("text: '") && l.includes('..'));
  check('セリフに半角 .. / ... が無い(……を使う)', bad.length === 0, bad.slice(0, 3).join(' / '));
}
{
  const story = read('js/story.ts');
  const bad = story.split('\n').filter(l => l.includes("name: 'タケオ'") && l.includes('わし'));
  check('タケオのセリフに わし が無い(おれ/俺に統一)', bad.length === 0, bad.join(' / '));
}

// =========================================================
// 5) 新しい要素の会話の整合性(存在ガード)
// =========================================================
console.log('--- 5) 新しい要素の会話の整合性 ---');
{
  // 2026/12/09 変更(ボスラッシュ20連戦): 旧ボスラッシュは撤廃のまま20連戦として復活
  check('ボスラッシュ20連戦の実装ファイルがある', fs.existsSync(path.join(root, 'js/boss-rush.ts')));
  check('隠し部屋の実装ファイルがある', fs.existsSync(path.join(root, 'js/hidden-rooms.ts')));
  check('天気・時間帯の実装ファイルがある', fs.existsSync(path.join(root, 'js/weather-time.ts')));
  const story = read('js/story.ts');
  check('ムキムキマンの会話がある', story.includes('ムキムキマン'));
  check('ログインボーナス7日目の紹介会話がある', story.includes('loginBonusDay7Intro'));
  const scene = read('js/island-scene.ts');
  check('ムキムキマンの配置がある(船の近く)', scene.includes('MUKIMUKI_POS'));
}

// =========================================================
// 6) dz: 宴のダークモンブランは仲間条件付き・stage5の言い回し
// =========================================================
console.log('--- 6) dz: 宴の条件付き登場・stage5の言い回し ---');
{
  const story = read('js/story.ts');
  check('stage5BossVictory に「そんなあなたに」が無い', !story.includes('そんなあなたに力を授けます'));
  const s = story.indexOf('stage5BossVictory');
  const sec = s >= 0 ? story.slice(s, s + 1200) : '';
  check('stage5BossVictory は「だから、あなたに力を授けます。」になっている', sec.includes('だから、あなたに力を授けます'));
  check('stage5BossVictory の意味は変わらない(力を授ける)', sec.includes('力を授けます'));
}
{
  const ending = read('js/ending.ts');
  check('ending.ts が宴の台本を仲間条件で組み立てる(getFinalFeastLines)', ending.includes('getFinalFeastLines'));
  check('宴の条件判定は getOwnedCompanionNames(捕獲済み＋パーティ＋ボックス)を使う', ending.includes('getOwnedCompanionNames') && ending.includes("has('ダークモンブラン')"));
  check('仲間でない時は ダークモンブラン の行だけ抜く(filter)', ending.includes("name === 'ダークモンブラン'"));
  check('宴は今も showDialogueOnce(finalFeast) で流す', ending.includes("showDialogueOnce('finalFeast'"));
}
{
  // 台本そのものは残す(仲間にしていれば出る)。抜くのは実行時の組み立てだけ。
  const story = read('js/story.ts');
  const i = story.indexOf('  finalFeast: [');
  const block = i >= 0 ? story.slice(i, story.indexOf('\n  ],', i)) : '';
  check('台本 finalFeast に ダークモンブラン の行が残っている(仲間なら出る)', block.includes("name: 'ダークモンブラン'"));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
