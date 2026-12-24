// 2026/12/25 周AD: 新規セーブ序盤(ステージ1〜3)とココナッツ大将軍の回帰固定。
// 数値・判定・報酬量・解放条件・セーブ形式は不変。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const commands = read('js/battle-commands.ts');
const ui = read('js/battle-ui.ts');
const story = read('js/story.ts');
const config = read('js/config.ts');
const index = read('index.html');
const village = read('js/village-town.ts');
const pkg = JSON.parse(read('package.json'));
const css = read('css/style.css');
const appearance = read('js/appearance-chooser.ts');

// A: ボス撃破・捕獲では経験値付与より前にココナッツ化を解く
//    (離脱中の味方が「みかた全員」表示に反して経験値を逃さない)
const defeatFn = commands.slice(commands.indexOf('function handleEnemyDefeated'));
ok(defeatFn.indexOf("releaseCoconutTakeover(e, 'boss')") > -1
  && defeatFn.indexOf("releaseCoconutTakeover(e, 'boss')") < defeatFn.indexOf('window.gainExp(f, gainedExp)'),
  'A 撃破: 復帰が経験値付与より前');
const captureAt = commands.indexOf('ボス捕獲時も経験値付与・保存より前に');
ok(captureAt > -1
  && commands.indexOf("releaseCoconutTakeover(e, 'boss')", captureAt) < commands.indexOf('window.gainExp(f, gainedExp)', captureAt),
  'A 捕獲: 復帰が経験値付与より前');
ok((commands.match(/releaseCoconutTakeover\(e, 'boss'\)/g) || []).length === 2,
  'A 撃破・捕獲の復帰は各1回だけ(二重付与なし)');

// B: 離脱中(ココナッツ化・腐敗)は足止め回数を消費しない(タイマー凍結)
for (const fnName of ['function nextActor(): void {', 'function arenaTimeoutGuard(): void {']) {
  const fn = ui.slice(ui.indexOf(fnName));
  ok(fn.indexOf('if ((f as any).rotting)') > -1
    && fn.indexOf('if ((f as any).rotting)') < fn.indexOf('if (f.bound)'),
    `B ${fnName.split('(')[0].replace('function ', '')}: 離脱判定が足止めより前`);
}

// C: ステージ3の島名は正式名で統一(会話・図鑑引用)
ok(!story.includes('フルーツしまの誇り') && (story.match(/フルーツパーラーのしまの誇り/g) || []).length === 2,
  'C ココナッツ大将軍の台詞・引用がフルーツパーラーのしま');
ok(config.includes("name:'フルーツパーラーのしま'"), 'C ステージ選択の正式名と一致');

// D: 旧名マスクメロンはセーブ互換以外に残らない
const save = read('js/save.ts');
ok(!story.includes('マスクメロン') && !index.includes('マスクメロン') && !config.includes('マスクメロン将軍'),
  'D プレイヤー表示に旧名なし');
ok(save.includes("'マスクメロン将軍': 'ココナッツ大将軍'"), 'D 旧名セーブ互換は維持');

// E: 捕獲案内の一致(あそびかた・村の子供NPC)
ok(index.includes('ボスは、はじめての戦いでは弁当につめられません。1回たおしたあと、もういちど戦うと弁当につめられるようになります'),
  'E あそびかた: 初回不可・再戦可');
ok(village.includes('ボスはね、はじめての戦いでは 弁当につめられないんだって。1回 たおしてから もういちど 戦うと'),
  'E 村の子供NPC: 初回不可・再戦可');
ok(index.includes('ステージ3のココナッツ大将軍は、HPが0になると第2形態になって目が濃い赤く睨みます'),
  'E あそびかた: 第2形態とココナッツ化の対処');

// F: 主人公選択がPC 1280x720で一画面に収まる詰めCSS
ok(css.includes('@media (min-height: 521px) and (max-height: 820px)')
  && css.includes('.appearance-skin .appearance-choice-thumb { height: 52px; }'),
  'F 高さ521〜820pxで主人公選択を詰める');
ok(css.includes('#appearance-options.skin-grid { grid-template-columns: repeat(6, 1fr); gap: 5px; }')
  && css.includes('#appearance-form-options { grid-template-columns: repeat(4, 1fr); gap: 5px; }'),
  'F スマホ横740x360です がた4列1行・一画面');

ok((appearance.match(/currentEl\.textContent = `選択中：/g) || []).length >= 2,
  'F 初期表示でも選択中テキストが出る');

// G: package.json に登録されている
ok((pkg.scripts.test || '').includes('test_audit_ad_early_coconut_1225.js'), 'G npm test に登録');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
