/**
 * test/test_enemy_attack_camera.js — 敵の通常攻撃のカメラ (2026/12/03 zip cn 追加)
 * 症状: 敵が攻撃するとき、敵だけがクローズアップされ、攻撃を受ける味方が
 *   カメラの後ろ(画面外)にいて、何をされたか分からなかった。
 * 原因: performEnemyActionCore() が、とくぎかどうか分かる前に focusCameraOnSkill()
 *   で skillFocus に入っていた。着弾の cineCut('row') も体当たり・とくぎのときだけだった。
 * 直し方: 技の抽選をカメラの前に移し、通常攻撃では variant='default' の広い画のままにし、
 *   着弾の row カットは通常攻撃でも出す。とくぎ・のしかかりの挙動は今まで通り。
 * 実行方法: node test/test_enemy_attack_camera.js
 * 重い処理なし。jsdom / rolldown は使わない。ソースの静的チェック。
 * (performEnemyActionCore は async で依存が多いため、丸ごと動かさず静的に確かめる。
 *  既存の test_battle_camera_cuts.js と同じやり方)
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- 関数の抜き出し(行ベース) ----------
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

const core = extractFunction(uiSrc, 'async function performEnemyActionCore(');
check('performEnemyActionCore が見つかる', !!core);
const body = core || '';

// 1. 技の抽選がカメラより前にあること
const skillIdx = body.indexOf('const skill = (Math.random() < skillChance');
const focusIdx = body.indexOf('focusCameraOnSkill');
check('技の抽選が focusCameraOnSkill より前にある', skillIdx !== -1 && focusIdx !== -1 && skillIdx < focusIdx,
  `skill=${skillIdx} focus=${focusIdx}`);
check('のしかかりの抽選もカメラより前にある', body.indexOf('const useBodySlam') !== -1
  && body.indexOf('const useBodySlam') < focusIdx);
check('のしかかりの抽選は1回だけ(後ろで再抽選しない)', (body.match(/const useBodySlam/g) || []).length === 1,
  `const useBodySlam の数=${(body.match(/const useBodySlam/g) || []).length}`);

// 2. クローズアップは とくぎ・のしかかりのときだけ
check('focusCameraOnSkill は (skill || useBodySlam) の条件の中だけ',
  /if \(skill \|\| useBodySlam\)\s*\{[\s\S]{0,400}?focusCameraOnSkill/.test(body),
  'focusCameraOnSkill が条件なしで呼ばれていないか確認');
check('通常攻撃では variant を default(広い画)に戻す',
  /else \{\s*\n\s*battleActionVariant = 'default';/.test(body),
  'skill/useBodySlam でないときの else が無い');
check('とくぎの顔のアップ(face カット)は残っている',
  /if \(skill && typeof window\.cineCut === 'function'\) \{\s*\n\s*window\.cineCut\('face'/.test(body));

// 3. 着弾の row カットは通常攻撃でも出る
check('着弾の row カットに (useBodySlam || skill) のガードが無い',
  !/if \(hitIndex === 0 && \(useBodySlam \|\| skill\)/.test(body),
  '古いガードが残っている');
check('着弾の row カットは hitIndex===0 で cineCut の存在確認つきで出る',
  /if \(hitIndex === 0 && typeof window\.cineCut === 'function' && targetModel\) \{\s*\n\s*window\.cineCut\('row', \{ name: e\.type\.name, motion: 'normal', element: enemyElement, targets: \[targetModel\], soft: true, power: 0\.55, dur: 480, basic: true \}\);/.test(body));
check('row カットは basic:true(設定「なし」/「かんたん」では出ない仕組みが残る)',
  body.includes("basic: true"));

// 4. 終わりのカメラ復帰は今まで通り
const wrapper = extractFunction(uiSrc, 'async function performEnemyAction(');
check('performEnemyAction の finally でカメラを戻す',
  !!wrapper && wrapper.includes("window.cineEnd") && wrapper.includes("battleActionVariant = 'default'"));

// 5. 数値・確率を変えていないこと(抽選の式がそのまま)
check('とくぎの抽選確率が変わっていない', body.includes("const skillChance = (e.isBoss && e.maxHp >= 300) ? 0.12 : 0.3;"));
check('のしかかりの確率 0.45 が変わっていない', body.includes('const useBodySlam = e.type.bodySlam && Math.random() < 0.45;'));
check('ダメージの軽減・倍率はこの関数で触っていない', body.includes('dmg = Math.round(dmg * 1.4); // のしかかりは強力')
  || body.includes('dmg = Math.round(dmg * 1.4);'));

console.log(`敵の攻撃カメラ: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
