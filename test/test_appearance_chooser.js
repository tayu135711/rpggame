/*
  主人公の見た目選択(js/appearance-chooser.ts)と、男の子/女の子の選択のテスト (2026/10/19 追加)
   ・選択肢の純粋ロジック(旧セーブ・壊れた値は ショート/男の子、名前、矢印キーの移動)
   ・モデル: 男の子は従来どおり(スカートなし)、女の子はスカート・長めの髪。ショート/リボンも頭頂部に髪がある
   ・配線: HTML・読み込み一覧・sw.js・保存と読み込み・全てのモデル生成箇所に性別と見た目が渡っている
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const strip = (file, src) => transformSync(file, src).code;

/* ---- 純粋ロジック ---- */
const chooserSrc = read('js/appearance-chooser.ts');
const pure = chooserSrc.split('/* <pure> */')[1].split('/* </pure> */')[0];
const ctx = {};
vm.createContext(ctx);
vm.runInContext(strip('pure.ts', pure) + `
  this.api = { APPEARANCE_GENDERS, APPEARANCE_STYLES, sanitizeTrainerGender, sanitizeTrainerAppearance, appearancePreviewName, appearanceThumbKey, appearanceStepIndex };`, ctx);
const api = ctx.api;

console.log('\n[appearance-chooser] 選択肢と保存値の扱い');
check('性別は おとこのこ/おんなのこ の2つ', api.APPEARANCE_GENDERS.map(g => g.id).join() === 'boy,girl');
check('かみがた・かざりは ショート/キャップ/リボン の3つ(従来のIDのまま)', api.APPEARANCE_STYLES.map(s => s.id).join() === 'short,cap,ribbon');
check('性別の保存値: girl 以外(未設定・旧セーブ・壊れた値)は男の子', ['girl'].every(v => api.sanitizeTrainerGender(v) === 'girl')
  && [undefined, null, '', 'boy', 'GIRL', 1, {}].every(v => api.sanitizeTrainerGender(v) === 'boy'));
check('見た目の保存値: 未設定・壊れた値はショート、cap/ribbon はそのまま',
  api.sanitizeTrainerAppearance('cap') === 'cap' && api.sanitizeTrainerAppearance('ribbon') === 'ribbon'
  && [undefined, null, 'x', 0].every(v => api.sanitizeTrainerAppearance(v) === 'short'));
check('女の子のショートは「ふんわりボブ」、男の子は「すっきりショート」',
  api.appearancePreviewName('girl', 'short') === 'おんなのこ / ふんわりボブ' && api.appearancePreviewName('boy', 'short') === 'おとこのこ / すっきりショート');
check('すべての性別×見た目に、名前と説明がある', api.APPEARANCE_STYLES.every(s => ['boy', 'girl'].every(g => s.title[g] && s.desc[g])));
check('サムネイルのキャッシュキーが、性別×見た目ごとに別', new Set(['boy', 'girl'].flatMap(g => ['short', 'cap', 'ribbon'].map(a => api.appearanceThumbKey(g, a)))).size === 6);
check('矢印キーの移動は端で反対側へ回る', api.appearanceStepIndex(2, 1, 3) === 0 && api.appearanceStepIndex(0, -1, 3) === 2 && api.appearanceStepIndex(1, 1, 3) === 2 && api.appearanceStepIndex(0, 1, 0) === 0);

/* ---- モデル(実際の buildTrainerModel を three.js で組み立てる) ---- */
console.log('\n[models-trainer] 男の子/女の子のモデル');
const THREE = require(path.join(root, 'js/vendor/three.min.js'));
const mctx = { THREE, console, Math };
vm.createContext(mctx);
vm.runInContext(strip('models-trainer.ts', read('js/models-trainer.ts')) + '\nthis.build = buildTrainerModel;', mctx);
const build = mctx.build;
const skirts = (g) => { let n = 0; g.traverse(o => { if (o.geometry && o.geometry.type === 'CylinderGeometry' && o.geometry.parameters.radiusBottom > 0.55) n++; }); return n; };
const meshCount = (g) => { let n = 0; g.traverse(o => { if (o.isMesh) n++; }); return n; };
const hairMeshes = (g) => { let n = 0; g.traverse(o => { if (o.isMesh && o.material && o.material.color && [0x5a3a26, 0x3b274a].includes(o.material.color.getHex())) n++; }); return n; };
check('gender を渡さない(NPCなど従来の呼び出し)は男の子の見た目: スカートなし', skirts(build()) === 0 && skirts(build({ appearance: 'cap' })) === 0);
check('男の子はスカートなし、女の子はスカートあり(どの見た目でも)', ['short', 'cap', 'ribbon'].every(a => skirts(build({ appearance: a, gender: 'boy' })) === 0 && skirts(build({ appearance: a, gender: 'girl' })) === 1));
check('女の子は髪のパーツが男の子より多い(ボブ・毛先)', hairMeshes(build({ appearance: 'short', gender: 'girl' })) > hairMeshes(build({ appearance: 'short', gender: 'boy' })));
check('服を脱いでいても(clothed: false)女の子のモデルが作れる', skirts(build({ clothed: false, appearance: 'ribbon', gender: 'girl' })) === 1);
const capHair = (g) => hairMeshes(g);
check('ショート/リボンは、キャップより頭頂部の髪のパーツが多い(頭頂部が肌色のままにならない)',
  capHair(build({ appearance: 'short', gender: 'boy' })) > capHair(build({ appearance: 'cap', gender: 'boy' }))
  && capHair(build({ appearance: 'ribbon', gender: 'boy' })) > capHair(build({ appearance: 'cap', gender: 'boy' })));
check('各モデルに、歩き・まばたきに必要な参照がある(女の子も同じ)', ['boy', 'girl'].every(g => { const m = build({ gender: g }); return m.userData.headGroup && m.userData.legL && m.userData.armR && typeof m.userData.setBlink === 'function'; }));
check('メッシュ数が極端に増えていない(女の子でも+30以内)', meshCount(build({ gender: 'girl' })) - meshCount(build({ gender: 'boy' })) <= 30);

/* ---- 配線 ---- */
console.log('\n[配線] 読み込み・HTML・保存・モデル生成箇所');
const mainTs = read('src/main.ts');
const list = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/)[1].replace(/\/\/.*$/gm, '');
const order = [...list.matchAll(/'([^']+)'/g)].map(m => m[1]);
check('legacyScripts に js/appearance-chooser.ts があり、models-trainer・party・audio の後(後読み分割で main.ts より後ろ、呼び出しは関所経由)',
  order.includes('js/appearance-chooser.ts') && order.indexOf('js/appearance-chooser.ts') > order.indexOf('js/party.ts')
  && order.indexOf('js/appearance-chooser.ts') > order.indexOf('js/models-trainer.ts') && order.indexOf('js/appearance-chooser.ts') > order.indexOf('js/audio.ts')
  && order.indexOf('js/appearance-chooser.ts') > order.indexOf('js/main.ts')
  && /waitForFullGameScripts\(startNewGameConfirmed\)/.test(read('js/main.ts')));
check('sw.js のプリキャッシュに js/appearance-chooser.js がある', /'\.\/js\/appearance-chooser\.js'/.test(read('sw.js')));
const html = read('index.html');
check('index.html に、プレビュー・性別・かみがたの入れ物と開始ボタンがある',
  ['appearance-preview-canvas', 'appearance-preview-fallback', 'appearance-preview-name', 'appearance-gender-options', 'appearance-options', 'btn-appearance-start'].every(id => html.includes(`id="${id}"`)));
const mainJs = read('js/main.ts');
check('main.ts から古い選択処理を取り除いている(appearance-chooser.ts に一本化)', !/^\s*function openAppearanceChooser/m.test(mainJs) && /openAppearanceChooser\(/.test(mainJs));
check('main.ts の主人公(フィールド)は buildHeroModel(TRAINER) で作る(形態の生成入口に集約)', /const player = buildHeroModel\(TRAINER\);/.test(mainJs));
check('島の主人公・戦闘・パーティのアイコン・会話の顔のすべてが buildHeroModel 経由で、内部で gender と appearance を渡している',
  /const islandPlayer = buildHeroModel\(TRAINER\);/.test(read('js/island-scene.ts'))
  && /buildHeroModel\(f\)/.test(read('js/battle-scene.ts'))
  && /buildTrainerVisualModel\(fighter\)/.test(read('js/party.ts'))
  && /buildHeroModel\(trainerObj\)/.test(read('js/story.ts'))
  && /buildTrainerModel\(\{ clothed, hatless, bootless, appearance, gender \}\)/.test(read('js/story.ts')) // フォールバック従来式も残っている
  && /appearance: fighter\?\.appearance,\s*\n\s*gender: fighter\?\.gender,/.test(read('js/models-trainer.ts'))); // buildHeroModel 内部の従来生成が appearance/gender を渡す
check('会話の顔のキャッシュキーに見た目と性別が入っている(切り替えても古い顔が出ない)', /'-' \+ \(appearance \|\| 'short'\) \+ '-' \+ \(gender === 'girl'/.test(read('js/story.ts')));
const save = read('js/save.ts');
check('保存: gender を書き出し、読み込みでは girl 以外(旧セーブ)を男の子にする',
  /gender: f\.gender === 'girl' \? 'girl' as const : 'boy' as const/.test(save) && /TRAINER\.gender = data\.trainer\.gender === 'girl' \? 'girl' : 'boy'/.test(save));
check('TRAINER の初期値は男の子', /appearance: 'short',\n  gender: 'boy',/.test(read('js/party.ts')));
const trainerSrc = read('js/models-trainer.ts');
check('rebuildTrainerVisual(装備の付け替え)でも gender を引き継ぐ', /appearance: fighter\?\.appearance,\n    gender: fighter\?\.gender,/.test(trainerSrc));

console.log(`\nappearance chooser test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
