/**
 * test/test_dark_montblanc.js — ステージ13ボス置き換え (2026/12/02 追加)
 * 旧「黒蜜の記憶喰らい」(羊羹将軍と見た目が同じ) → 新「ダークモンブラン」
 * (桜餅の対抗馬・地雷系・専用モデル)
 *
 * 実行方法: node test/test_dark_montblanc.js
 * 重い処理なし。rolldown / jsdom は使わない。ソース文字列だけを読む静的チェック。
 * 実機での確認手順は別途:
 *   1. npm run dev → http://localhost:5173/character-check.html を開き、
 *      「ダークモンブラン」と「真夜中のダークモンブラン」がいるのを確認
 *   2. ステージ13のボス戦に入り、見た目・会話・待機モーションを確認
 *   3. 図鑑でダークモンブランの説明が出るのを確認
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const typesSrc = read('js/models-enemy-types.ts');
const modelSrc = read('js/models-stage14-16.ts');
const configSrc = read('js/config.ts');
const storySrc = read('js/story.ts');
const effectsSrc = read('js/battle-effects.ts');
const knowledgeSrc = read('js/knowledge.ts');
const stomachSrc = read('js/stomach.ts');
const stageSrc = read('js/island-stage.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// --- 1. ENEMY_TYPES idx42 がダークモンブラン ---
const entry = typesSrc.match(/\{\s*name: 'ダークモンブラン'[^}]*?\n    evolvedName: '([^']+)', evolvedBuild: (\w+) \}/s);
check('idx42 の名前がダークモンブラン', !!entry);
check('専用モデル buildDarkMontBlanc を使う', /build: buildDarkMontBlanc,/.test(typesSrc));
check('進化名は 真夜中のダークモンブラン', entry && entry[1] === '真夜中のダークモンブラン');
check('進化モデル buildDarkMontBlancEvolved を使う', entry && entry[2] === 'buildDarkMontBlancEvolved');
check('羊羹将軍のモデルを使っていない', !/name: 'ダークモンブラン'[^}]*buildYokanGeneral/s.test(typesSrc));
check('HP480・攻撃39・闇属性は難易度曲線の決定(2026/12/03: 420/37→480/39)。captureBaseHp は 0.9倍の既定に合わせて 378→432', /name: 'ダークモンブラン', color: 0x3a1f2e, build: buildDarkMontBlanc, baseHp: 480, captureBaseHp: 432, atk: 39, catchMod: 0\.4, element: 'dark'/.test(typesSrc));
check('必殺技は吸い取る(lifesteal)のまま', /name: 'ダークモンブラン'[\s\S]{0,600}ultimateEffect: 'lifesteal'/.test(typesSrc));
check('通常技の名前がダーク・スワール', /moveName: 'ダーク・スワール'/.test(typesSrc));
check('ステージ13のボスは idx42 のまま', /13:\s*42/.test(read('js/battle-scene.ts')) || /13: \[42, 32\]/.test(stageSrc));

// --- 2. 旧ボスの名前が残っていないか (コメントの「旧〜」だけ許す) ---
for (const [file, src] of [['config.ts', configSrc], ['story.ts', storySrc], ['models-enemy-types.ts', typesSrc],
    ['knowledge.ts', knowledgeSrc], ['stomach.ts', stomachSrc], ['island-stage.ts', stageSrc], ['battle-effects.ts', effectsSrc]]) {
  const bad = src.split('\n').filter((line) => line.includes('黒蜜の記憶喰らい') && !line.includes('旧'));
  check(`${file} に旧ボスの名前が残っていない`, bad.length === 0, bad.join('\n'));
  const bad2 = src.split('\n').filter((line) => line.includes('終幕の記憶喰らい') && !line.includes('旧'));
  check(`${file} に旧進化名が残っていない`, bad2.length === 0, bad2.join('\n'));
}

// --- 3. モデルの中身 ---
check('buildDarkMontBlanc が models-stage14-16.ts にある', /function buildDarkMontBlanc\(/.test(modelSrc));
check('buildDarkMontBlancEvolved がある', /function buildDarkMontBlancEvolved\(/.test(modelSrc));
check('目はピンク(0xff5c8a)で、赤い目(0xff3020)は使っていない', /0xff5c8a/.test(modelSrc) && !/0xff3020/.test(modelSrc.split('function buildDarkMontBlanc')[1].split('function buildDarkMontBlancEvolved')[0]));
check('モンブランクリームの渦巻きがある', /渦巻き/.test(modelSrc) && /swirl/.test(modelSrc));
check('黒リボンとハートの髪留めがある', /黒リボン/.test(modelSrc) && /ハートの髪留め/.test(modelSrc));
check('フリルのドレスがある', /フリル/.test(modelSrc));
check('進化はオーラの輪+ティアラ', /addAuraRing\(g, 0xff5c8a/.test(modelSrc) && /ティアラ/.test(modelSrc));
const modelPart = modelSrc.slice(modelSrc.indexOf('function buildDarkMontBlanc'));
const braces = (modelPart.match(/{/g) || []).length - (modelPart.match(/}/g) || []).length;
check('モデルの波かっこが閉じている', braces === 0, `差 ${braces}`);

// --- 4. 会話・演出・図鑑 ---
check('ボス戦の会話がダークモンブラン', (storySrc.match(/name: 'ダークモンブラン'/g) || []).length >= 4);
check('会話に「甘さ勝負」がある(対抗馬の設定)', /甘さ勝負/.test(storySrc));
check('待機モーションは float のまま', /'ダークモンブラン': 'float'/.test(effectsSrc));
check('登場の字幕がダークモンブラン', /13: \{ caption: '記憶の夕焼けに、ダークモンブランが立つ'/.test(effectsSrc));
// 分類表の caster 行そのものを見る。単に 'caster' で割ると、分類より前に
// casterPos のような変数名が増えたときに別の場所を見てしまう
check('攻撃モーションの分類にモンブラン',
  /label: 'caster',\s+match: \/[^/]*モンブラン/.test(effectsSrc));
check('ボスの戦闘セリフがある', /'ダークモンブラン': \{\n    attack:/.test(configSrc));
check('図鑑の豆知識がある', /target: 'ダークモンブラン'/.test(knowledgeSrc) && /モンブランは山の名前/.test(knowledgeSrc));
check('鮮度の表にダークモンブラン', /'ダークモンブラン':\s+\{ deadlineType/.test(configSrc));
check('胃袋の弱点はタンパク質(甘いものはタンパク質が不足しがち)', /'ダークモンブラン': \{ nutrient: 'protein'/.test(stomachSrc));

// --- 5. 手足の分別 (腕も足もつく) ---
const sceneSrc = read('js/battle-scene.ts');
const limbFn = sceneSrc.match(/function limbPolicyFor[\s\S]*?\n}/);
const limbJs = limbFn[0].replace(/\(name: string\)/, '(name)').replace(/: 'both' \| 'arms' \| 'none'/, '');
const limbPolicyFor = new Function(limbJs + '\nreturn limbPolicyFor;')();
check('ダークモンブランは腕も足もつく', limbPolicyFor('ダークモンブラン') === 'both');
check('進化も腕も足もつく', limbPolicyFor('真夜中のダークモンブラン') === 'both');

console.log(failed === 0 ? '\n全てパス' : `\n${failed}件 失敗`);
process.exit(failed === 0 ? 0 : 1);
