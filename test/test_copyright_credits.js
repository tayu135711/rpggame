/*
  著作権まわりの表記 (2026/12/08 対応) の回帰テスト
  - スタッフロール(ending.ts)のBGMクレジット
  - あそびかた画面とREADMEの同じ表記
  - Three.js の MIT ライセンス文ファイル
  実行方法: node test/test_copyright_credits.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const ending = read('js/ending.ts');
const indexHtml = read('index.html');
const readme = read('README.md');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' :: ' + detail : ''}`); }
}

console.log('== 著作権表記 ==');

const MUSMUS = 'BGM: MusMus（https://musmus.main.jp）';
const SAKURA = '創作堂さくら紅葉（https://yukizakura.net/）（彼方サーバー・坂田白）';
// ラスボス曲は2026/12/08に自作(Suno)からPeriTuneへ差し替え済みのため、Suno表記は置かない
const LASTBOSS = 'ラスボス曲: 自作(Suno使用)';

check('スタッフロール: MusMus表記', ending.includes(MUSMUS));
check('スタッフロール: さくら紅葉表記', ending.includes(SAKURA));
check('スタッフロール: PeriTune表記', ending.includes('BGM: PeriTune（https://peritune.com/）'));
check('スタッフロール: 旧ラスボス曲の表記が残っていない', !ending.includes(LASTBOSS));
check('あそびかた: MusMus表記', indexHtml.includes(MUSMUS));
check('あそびかた: さくら紅葉表記', indexHtml.includes(SAKURA));
check('あそびかた: PeriTune表記', indexHtml.includes('BGM: PeriTune（https://peritune.com/）'));
check('README: MusMus表記', readme.includes(MUSMUS));
check('README: さくら紅葉表記', readme.includes(SAKURA));
check('README: PeriTune表記', readme.includes('BGM: PeriTune（https://peritune.com/）'));
check('ラスボス曲: PeriTuneの.binで同梱され旧mp3は無い', (() => {
  const config = read('js/config.ts');
  return config.includes("finalBattle: 'audio/final_battle.bin'")
    && fs.existsSync(path.join(root, 'audio/final_battle.bin'))
    && !fs.existsSync(path.join(root, 'audio/final_battle.mp3'));
})());
check('音源: 出どころ不明4曲と未使用2曲が削除されている', (() => {
  // strong_enemy は 2026/12/10 に PeriTune「Fight2」(出どころ確認済み)で同名復活したため対象外
  const gone = ['mid_boss', 'boss2_wagashi', 'desert_line', 'stage_generic2', 'chest_mimic'];
  const config = read('js/config.ts');
  return gone.every((n) => !fs.existsSync(path.join(root, `audio/${n}.mp3`)) && !config.includes(`audio/${n}.`));
})());
check('音源: strong_enemy.bin は PeriTune「Fight2」として台帳に載っている', (() => {
  const ledger = read('docs/music-credits.md');
  return fs.existsSync(path.join(root, 'audio/strong_enemy.bin'))
    && ledger.includes('| strong_enemy.bin | Fight2 | PeriTune |');
})());
check('音源: 使い回し解消3曲がPeriTuneとして台帳に載っている', (() => {
  const ledger = read('docs/music-credits.md');
  return fs.existsSync(path.join(root, 'audio/ending.bin'))
    && fs.existsSync(path.join(root, 'audio/village.bin'))
    && fs.existsSync(path.join(root, 'audio/stage9.bin'))
    && ledger.includes('| ending.bin | PV_Emotional | PeriTune |')
    && ledger.includes('| village.bin | Village_Fete | PeriTune |')
    && ledger.includes('| stage9.bin | Limpid_Water | PeriTune |');
})());
check('音源: BGMは全て .bin で同梱され mp3 が残っていない', (() => {
  const mp3s = fs.readdirSync(path.join(root, 'audio')).filter((f) => f.endsWith('.mp3'));
  const config = read('js/config.ts');
  return mp3s.length === 0 && !/'audio\/[a-z0-9_]+\.mp3'/.test(config);
})());
check('音源: .bin は mp3 の素の形ではない', (() => {
  const head = fs.readFileSync(path.join(root, 'audio/battle.bin')).subarray(0, 3);
  return head.toString('latin1') !== 'ID3' && !(head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
})());
check('画像: 出どころ不明の BB_entrance001.png が削除されている', (() => {
  const scene = read('js/battle-scene.ts');
  return !fs.existsSync(path.join(root, 'images/backgrounds/BB_entrance001.png')) && !scene.includes('BB_entrance001');
})());
check('ステータス画面: 言葉が置き換わっている', (() => {
  const dex = read('js/island-dex.ts');
  return indexHtml.includes('これまでの けいけんち')
    && indexHtml.includes('>MP</span>')
    && !indexHtml.includes('累計Ex.')
    && !indexHtml.includes('>AP</span>')
    && !indexHtml.includes('かいひりつ')
    && !indexHtml.includes('ぞくせい たいせい')
    && dex.includes('しんか済み')
    && !dex.includes('転生')
    && !dex.includes('getDenpaElementResists');
})());
check('セリフ: マロンライダーの言い換えが入っている', (() => {
  const story = read('js/story.ts');
  return story.includes('この財布は拾った俺様の戦利品だ') && !story.includes('俺様のものは俺様の');
})());
check('台帳: docs/music-credits.md があり全曲が載っている', (() => {
  const ledger = read('docs/music-credits.md');
  const config = read('js/config.ts');
  const files = [...new Set([...config.matchAll(/'audio\/([a-z0-9_]+)\.bin'/g)].map((m) => m[1]))];
  return files.length >= 25 && files.every((f) => ledger.includes(`${f}.bin`))
    && ledger.includes('彼方サーバー') && ledger.includes('坂田白') && ledger.includes('watson');
})());
check('Three.js: MITライセンス文ファイルがある', (() => {
  const p = path.join(root, 'js/vendor/LICENSE-three.txt');
  if (!fs.existsSync(p)) return false;
  const text = fs.readFileSync(p, 'utf8');
  return text.includes('The MIT License') && text.includes('Three.js Authors');
})());

console.log(failed === 0 ? '全チェック合格' : `${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
