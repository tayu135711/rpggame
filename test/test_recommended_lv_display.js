// 推奨Lv表示の実測合わせ (2026/12/07 通しプレイ検証):
// ・式の基準値(敵レベル・捕獲レベルと共有)は変えず、表示する推奨Lvだけを上書きする
// ・ステージ3: 11→15 / 6: 26→28 / 11: 51→61 / 17: 81→87。その他は式のまま
// ・イベント(99・101〜104)の推奨Lvと登場Lv帯は実レベル帯のまま変わらない
// ・minLv/maxLv(実際の敵レベル帯)と calcCaptureLevel は不変
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const config = fs.readFileSync(path.join(root, 'js/config.ts'), 'utf8');

let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ` (${detail})` : ''}`);
  }
}

const base1 = Number(config.match(/CAPTURE_LEVEL_BASE_STAGE1\s*=\s*(\d+)/)?.[1]);
const per = Number(config.match(/CAPTURE_LEVEL_PER_STAGE\s*=\s*(\d+)/)?.[1]);
const bonus = Number(config.match(/CAPTURE_LEVEL_BOSS_BONUS\s*=\s*(\d+)/)?.[1]);
const formula = stage => base1 + per * (stage - 1);

// 上書き表をソースから読む
const tableSrc = config.match(/const STAGE_RECOMMENDED_LV_DISPLAY[^=]*=\s*\{([\s\S]*?)\};/)?.[1] ?? '';
const overrides = {};
for (const m of tableSrc.matchAll(/(\d+)\s*:\s*(\d+)/g)) overrides[Number(m[1])] = Number(m[2]);

console.log('--- 上書き表 ---');
check('上書きはステージ3・6・11・12・13・17だけ', JSON.stringify(Object.keys(overrides).map(Number).sort((a, b) => a - b)) === JSON.stringify([3, 6, 11, 12, 13, 17]),
  JSON.stringify(overrides));
check('ステージ3は15', overrides[3] === 15);
check('ステージ6は28', overrides[6] === 28);
check('ステージ11は58 (2026/12/07 弱体化に合わせた推定)', overrides[11] === 58);
// 2026/12/10: マロンライダー第2形態(復活100%)の追加で12は60、菌王の復活100%化で17は90
check('ステージ12は65・13は66 (2026/12/14 終盤ボス威力引き上げに合わせたシミュレーション値)', overrides[12] === 65 && overrides[13] === 66);
check('ステージ17は90 (復活100%化に合わせたシミュレーション値)', overrides[17] === 90);

console.log('--- getStageLevelInfo の組み込み ---');
check('表示上書きを stageNo で引く', config.includes('STAGE_RECOMMENDED_LV_DISPLAY[stageNo]'));
check('recommended は上書き優先', config.includes('let recommended = Math.max(1, displayRecommended ?? base)'));
check('minLv は式のまま', config.includes('minLv:       Math.max(1, Math.round(base * 0.85))'));
check('maxLv は式のまま', config.includes('maxLv:       Math.max(1, Math.round(bossBase * 1.15))'));
check('上書き表は表示関数と window 公開以外で使われていない',
  (config.match(/STAGE_RECOMMENDED_LV_DISPLAY/g) ?? []).length === 6); // 定義・コメント内言及・参照(表示+単調フロア)・window公開(2回)
check('推奨Lvは前のメインステージを下回らない(単調フロア)', config.includes('recommended = Math.max(recommended, STAGE_RECOMMENDED_LV_DISPLAY[prev] ?? prevBase)'));

console.log('--- メイン17ステージの表示値 ---');
const expectedMain = { 1: 1, 2: 6, 3: 15, 4: 16, 5: 21, 6: 28, 7: 31, 8: 36, 9: 41, 10: 46, 11: 58, 12: 65, 13: 66, 14: 66, 15: 71, 16: 76, 17: 90 }; // 12は第2形態追加で60、17は復活100%化で90 (2026/12/10)
let mainOk = true;
let floorSoFar = 0;
for (let no = 1; no <= 17; no++) {
  let got = overrides[no] ?? formula(no);
  if (no !== 10) { got = Math.max(got, floorSoFar); floorSoFar = got; }
  if (got !== expectedMain[no]) { mainOk = false; console.log(`    stage${no}: got ${got}, want ${expectedMain[no]}`); }
}
check('メインの推奨Lvが実測合わせの値になる', mainOk);

console.log('--- イベント・オアシスは不変 ---');
const alias = { 99: 9, 101: 9, 102: 11, 103: 8, 104: 12 };
const expectedEvent = { 99: [41, 35, 60], 101: [41, 35, 60], 102: [51, 43, 71], 103: [36, 31, 54], 104: [56, 48, 77] };
let eventOk = true;
for (const no of [99, 101, 102, 103, 104]) {
  const base = formula(alias[no]);
  const got = [base, Math.round(base * 0.85), Math.round((base + bonus) * 1.15)];
  if (JSON.stringify(got) !== JSON.stringify(expectedEvent[no])) { eventOk = false; console.log(`    ${no}: got ${got}, want ${expectedEvent[no]}`); }
  if (overrides[no] != null) { eventOk = false; console.log(`    ${no}: 上書きが混入している`); }
}
check('イベントの推奨・登場Lv帯が実レベル帯のまま', eventOk);

console.log('--- 難易度曲線の整合(検証関数の条件を再現) ---');
let curveOk = true;
let prev = 0;
for (let no = 1; no <= 17; no++) {
  if (no === 10 || no === 11) continue; // validateStageDifficultyCurve と同じ除外
  const rec = overrides[no] ?? formula(no);
  const minLv = Math.round(formula(no) * 0.85);
  const maxLv = Math.round((formula(no) + bonus) * 1.15);
  if (rec < prev) { curveOk = false; console.log(`    stage${no}: 推奨${rec}が前${prev}より低い`); }
  if (minLv > rec || rec > maxLv) { curveOk = false; console.log(`    stage${no}: 推奨${rec}が帯${minLv}-${maxLv}の外`); }
  prev = rec;
}
check('推奨Lvが単調で登場Lv帯の中にある(10・11除く)', curveOk);

console.log('--- 機械的な計算は不変 ---');
check('calcCaptureLevel は式のまま', config.includes('let level = CAPTURE_LEVEL_BASE_STAGE1 + CAPTURE_LEVEL_PER_STAGE * (stage - 1);'));
check('式の定数が変わっていない', base1 === 1 && per === 5 && bonus === 11);

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
