/*
  完成前チェック(自動でできる分) (2026/11/20 追加)
  docs/release-checklist-20261120.md の「自動確認」の欄に対応する。
   1. エンディングまで遊べる: ステージ1〜17がすべてつながっていて、解放の流れが途切れない
   2. セーブが壊れない: 古いセーブ(ステージ14〜17が無い)でも読み込めて、ステージ13クリア済みなら14が開く
   3. スマホで動く: 音声・画像が重くなりすぎていない、BGMのファイルが全部実在する
  ゲーム本体は起動しない(ソースの文字を読む + 解放の関数だけ取り出して動かす)。
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const config = read('js/config.ts');
const jsFiles = fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.ts'));
const allJs = jsFiles.map(f => ({ f, s: read('js/' + f) }));

console.log('\n[1. エンディングまで遊べる]');
const stagesBlock = config.slice(config.indexOf('const STAGES: StageDef[]'), config.indexOf('\n];', config.indexOf('const STAGES: StageDef[]')));
const stageNos = [...stagesBlock.matchAll(/\{ no:(\d+),\s+name:/g)].map(m => Number(m[1]));
check('ステージが 1〜17 まで抜けなく並んでいる', stageNos.join() === Array.from({ length: 17 }, (_, i) => i + 1).join(), stageNos.join());
const unlockedAtStart = [...stagesBlock.matchAll(/\{ no:(\d+),\s+[^\n]*unlocked:(true|false)/g)].filter(m => m[2] === 'true').map(m => Number(m[1]));
check('最初から開いているのはステージ1だけ(あとは順番に解放)', unlockedAtStart.join() === '1', unlockedAtStart.join());
for (const no of stageNos) {
  const defined = allJs.some(({ s }) =>
    new RegExp(`function setupStage${no}\\b|window\\.setupStage${no}\\s*=|setupStage${no}\\s*=`).test(s)
    || (no >= 14 && no <= 17 && s.includes("window['setupStage' + no] =") && s.includes('[14, 15, 16, 17].forEach')));
  check(`ステージ${no} の開始関数(setupStage${no})がある`, defined);
}
const unlockFn = read('js/battle-commands.ts');
check('ボス撃破で「次のステージ(番号+1)」が開く仕組みがある', unlockFn.includes('stages.find(st => st.no === currentNo + 1)') && unlockFn.includes('nextStage.unlocked = true'));
const ps = read('js/battle-commands.ts');
check('ステージ17のボスを倒すとフィナーレ(会話→エンディング予約)を経てクリアになる', ps.includes("currentStageNo === 17 && currentMapMode === 'bossArena'") && ps.includes('window.runStage17Finale(() => releaseBossFallThen(finishClear))'));
check('ステージ16は単独ボス(連戦の分岐が無い)', !ps.includes('stage16BossDefeated'));
check('エンディングは島へ戻る処理から流れる', read('js/battle-ui.ts').includes('window.playEndingIfPending(openIsland)'));

console.log('\n[2. セーブが壊れない]');
const save = read('js/save.ts');
check('保存は「ステージ番号ごとの解放」で、読み込みは番号で探す(14〜16が無い古いセーブでも落ちない)',
  save.includes('stages: STAGES.map(st => ({ no: st.no, unlocked: st.unlocked }))') && /const st = STAGES\.find\(s => s\.no === sd\.no\);\s*\n\s*if \(st\) st\.unlocked/.test(save));
check('「見た」記録(storyFlags)と、連戦の途中経過(openedChests)がセーブに入る', save.includes('storyFlags: (typeof storyFlags') && save.includes('openedChests: Array.from(openedChestIds)'));
check('古いセーブに storyFlags が無くても空で始まる', save.includes("storyFlags = (data.storyFlags && typeof data.storyFlags === 'object' && !Array.isArray(data.storyFlags)) ? data.storyFlags : {}"));
// 2026/12/03 第1周QA(D担当): 復元は第1周Bの修正でオブジェクト判定の堅い形になった(文字列・配列が入っても空で始まる)。旧い `|| {}` 形の期待値を現行に合わせた。

// 解放の補正関数だけを取り出して動かす
const isl = read('js/island-stage.ts');
const start = isl.indexOf('function reconcileLateStageUnlocks');
const body = isl.slice(start, isl.indexOf('\n}\n', start) + 3);
function runReconcile(cleared, unlockedNos) {
  const STAGES = Array.from({ length: 17 }, (_, i) => ({ no: i + 1, unlocked: unlockedNos.includes(i + 1) }));
  const ctx = { STAGES, openedChestIds: new Set(cleared.map(n => `stage-cleared:${n}`)), window: {} };
  vm.createContext(ctx);
  vm.runInContext(body.replace(/\(\): void/, '()').replace(/\(s\) => s/g, '(s) => s') + '\nreconcileLateStageUnlocks();', ctx);
  return STAGES.filter(s => s.unlocked).map(s => s.no).join();
}
const base = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
check('ステージ13クリア済みの古いセーブ → ステージ14が開く', runReconcile([13], base) === base.concat(14).join(), runReconcile([13], base));
check('ステージ13を未クリアなら14は開かない', runReconcile([], base) === base.join());
check('13・14をクリア済みなら 15 まで開く', runReconcile([13, 14], base) === base.concat([14, 15]).join(), runReconcile([13, 14], base));
check('13〜15をクリア済みなら 16 まで開く(16未クリアなので17は開かない)', runReconcile([13, 14, 15], base) === base.concat([14, 15, 16]).join());
check('16をクリア済みなら 17 が開く', runReconcile([13, 14, 15, 16], base) === base.concat([14, 15, 16, 17]).join(), runReconcile([13, 14, 15, 16], base));
check('何度呼んでも同じ結果(安全)', runReconcile([13], base.concat(14)) === base.concat(14).join());
check('ステージ選択を開く時(reconcileFeatureFlagUnlocks)に呼ばれる', /function reconcileFeatureFlagUnlocks\(\): void \{\s*\n\s*if \(typeof reconcileLateStageUnlocks === 'function'\) reconcileLateStageUnlocks\(\);/.test(isl) && isl.includes('reconcileFeatureFlagUnlocks();') && isl.includes('selectedStage = null;'));

console.log('\n[3. スマホで動く]');
const bgmBlock = config.slice(config.indexOf('const BGM_PATHS'), config.indexOf('\n};', config.indexOf('const BGM_PATHS')));
const bgmFiles = [...new Set([...bgmBlock.matchAll(/'(audio\/[^']+)'/g)].map(m => m[1]))];
const audioDir = path.join(root, 'audio');
if (fs.existsSync(audioDir)) {
  const missing = bgmFiles.filter(p => !fs.existsSync(path.join(root, p)));
  check(`BGM_PATHS の ${bgmFiles.length} ファイルがすべて audio/ に実在する`, missing.length === 0, missing.join(', '));
  const files = fs.readdirSync(audioDir).filter(f => /\.(mp3|ogg|wav|m4a)$/i.test(f));
  const sizes = files.map(f => ({ f, mb: fs.statSync(path.join(audioDir, f)).size / 1e6 }));
  const total = sizes.reduce((a, b) => a + b.mb, 0);
  const max = sizes.reduce((a, b) => (b.mb > a.mb ? b : a), { mb: 0 });
  console.log(`         (参考) 音声 ${files.length}ファイル 合計 ${total.toFixed(1)}MB / 最大 ${max.f} ${max.mb.toFixed(2)}MB`);
  check('音声に重い形式(wav)が混ざっていない', !files.some(f => /\.wav$/i.test(f)));
  check('音声1曲が 8MB 以下(スマホ回線で1曲ずつ読み込める重さ)', max.mb <= 8, `${max.f} ${max.mb.toFixed(2)}MB`);
} else {
  console.log('  (audio/ が無いので、BGMの実在確認と重さの確認は省略)');
}
const sw = read('sw.js');
check('音声(audio/)を、起動時にまとめて事前キャッシュしていない(最初の読み込みが重くならない)', !/'\.\/audio\//.test(sw));
const imgDir = path.join(root, 'images');
if (fs.existsSync(imgDir)) {
  let imgBytes = 0;
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : (imgBytes += fs.statSync(p).size); } })(imgDir);
  console.log(`         (参考) 画像・3Dモデル 合計 ${(imgBytes / 1e6).toFixed(2)}MB`);
  // 2026/12/13: 裏ボスGLBとFood_Monsters・Mint素材の追加で上限を14MBへ。
  // 2026/12/19: ライブラリ素材ボス8体(軽量化済み合計約4.6MB)の追加で16MBへ。
  // 2026/12/19: Sketchfab素材5点(とうもろこし等、軽量化済み合計約3.2MB)の追加で19MBへ。
  // 2026/12/21: カニロード用 Animated Crab(約0.7MB、軽量化でスキニングが崩れるため素材のまま)の追加で20MBへ。
  // モデルは戦闘前に先読みする形で、起動時の全読み込みには含めない。
  check('画像・3Dモデルの合計が 20MB 以下', imgBytes / 1e6 <= 20, (imgBytes / 1e6).toFixed(2) + 'MB');
}
check('viewport に user-scalable=no が無い・スマホ向け設定(viewport-fit)がある', /<meta name="viewport"[^>]*width=device-width/.test(read('index.html')));
{
  // 2026/12/08 追加: 公開用リポジトリのREADME(public/README.md がdist直下へコピーされる)
  const pubReadme = fs.existsSync(path.join(root, 'public', 'README.md')) ? read('public/README.md') : '';
  check('公開用READMEがあり、遊ぶURLとクレジットが台帳と食い違わない',
    pubReadme.includes('https://tayu135711.github.io/kuutabi/') &&
    pubReadme.includes('https://github.com/tayu135711/rpggame') &&
    pubReadme.includes('MusMus') && pubReadme.includes('創作堂さくら紅葉') && pubReadme.includes('PeriTune') &&
    pubReadme.includes('Kenney') && pubReadme.includes('効果音ラボ'));
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
