/**
 * test/test_allout_power.js — 総攻撃の威力(倍率)の回帰チェック (2026/12/11 仕様変更)
 * 仕様(ユーザー要望「普通総攻撃の威力を普通の攻撃並みに」):
 * - 通常総攻撃の1撃は通常攻撃と同水準(ALL_OUT_DAMAGE_MULT=1.0)。
 * - 連携攻撃の基礎倍率は COOP_ALL_OUT_BASE_MULT=0.5 に分ける。
 *   標準ケース(単発1.25・等倍)で通常総攻撃の約1.75倍になり、順序(連携が強い)を保つ。
 *   共通のまま1.0にするとフルコース弱点が序盤ボスを1回で倒し切るため分けた
 *   (実測 scripts/measure-allout-power.mjs: 1.0共通でS2ボス比177%・S6ボス比123%、
 *    0.5では88%・61%)。
 * - 終了条件(対象が倒れたら終了)は test_allout_end_on_kill.js で固定する。
 * 実行方法: node test/test_allout_power.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const config = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const commands = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
const coop = fs.readFileSync(path.join(root, 'js', 'battle-coop.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function constValue(src, name) {
  const m = src.match(new RegExp(`const ${name} = ([0-9.]+)`));
  return m ? parseFloat(m[1]) : null;
}

const allOutMult = constValue(config, 'ALL_OUT_DAMAGE_MULT');
const coopBase = constValue(config, 'COOP_ALL_OUT_BASE_MULT');
const stab = constValue(coop, 'COOP_ELEMENT_STAB');
const finishRate = constValue(coop, 'COOP_FINISH_BONUS_RATE');

check('ALL_OUT_DAMAGE_MULT は 1.0(1撃=通常攻撃)', allOutMult === 1.0, 'value=' + allOutMult);
check('COOP_ALL_OUT_BASE_MULT は 0.5', coopBase === 0.5, 'value=' + coopBase);
check('通常総攻撃は ALL_OUT_DAMAGE_MULT を使う', /ALL_OUT_DAMAGE_MULT/.test(commands));
check('連携攻撃は COOP_ALL_OUT_BASE_MULT を使う', /COOP_ALL_OUT_BASE_MULT/.test(coop));
check('連携攻撃は ALL_OUT_DAMAGE_MULT を直接使わない', !/ALL_OUT_DAMAGE_MULT/.test(coop.replace(/COOP_ALL_OUT_BASE_MULT/g, '')));
check('config が両倍率を window へ公開する',
  /ALL_OUT_DAMAGE_MULT = ALL_OUT_DAMAGE_MULT/.test(config) && /COOP_ALL_OUT_BASE_MULT = COOP_ALL_OUT_BASE_MULT/.test(config));

// 強さの順序: 連携合計 ÷ 通常総攻撃合計 = 基礎倍率 × 相性 × 自属性 × コンボ倍率 × (1+フィニッシュ率)
function coopRatio(affinity, comboMult) {
  return coopBase * affinity * stab * Math.min(2.5, comboMult) * (1 + finishRate) / allOutMult;
}
const stdRatio = coopRatio(1.0, 1.25); // 単発(たんぱく質1.25)・等倍
check('連携・標準ケース(単発1.25等倍)は通常総攻撃より強い(1.5倍以上)', stdRatio >= 1.5, 'ratio=' + stdRatio);
const comboRatio = coopRatio(1.0, 1.60); // コンボ(筋力チャージ1.60)・等倍
check('連携・コンボ(1.60等倍)は通常総攻撃より強い(2倍以上)', comboRatio >= 2.0, 'ratio=' + comboRatio);
// フルコース弱点(2.00・相性1.5)の合計が、共通1.0の場合の半分以下に抑えられていること
const fullWeakRatio = coopRatio(1.5, 2.00);
const fullWeakShared = 1.0 * 1.5 * stab * 2.0 * (1 + finishRate) / allOutMult;
check('連携・フルコース弱点は共通1.0の場合の半分以下(序盤ボスの1回倒し切り回避)',
  fullWeakRatio <= fullWeakShared / 2, `ratio=${fullWeakRatio} shared=${fullWeakShared}`);
// 最弱ケース(脂質単発0.78・相性不利0.5)は回復メインの設計のため通常総攻撃未満でよいが、
// 標準ケースとの順序が崩れないよう、弱点相性(1.5)では通常総攻撃を上回ること
check('連携・最弱ケースでも弱点相性なら通常総攻撃を上回る', coopRatio(1.5, 0.78) > 1.0,
  'ratio=' + coopRatio(1.5, 0.78));

console.log(`総攻撃威力チェック: ${failed ? failed + ' failed' : 'all passed'}`);
process.exit(failed ? 1 : 0);
