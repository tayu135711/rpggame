/* 2026/12/23 見た目点検: 実機(Pixel 8a横持ち)での暗さ・見分けの回帰固定。
   - 戦闘の霧はボスまでの距離(約10)でほぼ効かないこと。
     旧既定(6〜14)は距離10で係数0.5となり、素材そのままのボスが
     地平線色へ半分寄って沈んでいた(ステージ1〜10等)。
   - 茶色・暗赤の背景(ステージ2/5/7)は地平線を持ち上げ、
     素材の色を変えずに背景との分離を保つこと。
   - EX・進化形は素材そのままのため姿は通常形と同じ。見分けは
     名前表示(敵チップ・ボス登場カード)が担うことを固定する。 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const readSrc = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
let n = 0;
const check = (name, cond) => { assert(cond, name); n++; };

const scene = readSrc('js/battle-scene.ts');
const start = scene.indexOf('const STAGE_SKY_THEMES');
const end = scene.indexOf('function getStageSkyTheme');
assert(start >= 0 && end > start, 'テーマ表が見つかる');
const block = scene.slice(start, end);
const themes = [];
for (const m of block.matchAll(/^\s+(\d+):\s+\{([^}]+)\}/gm)) {
  const body = m[2];
  if (!body.includes('skyTop')) continue;
  const num = (k) => { const x = body.match(new RegExp(k + ': ([0-9.]+)')); return x ? Number(x[1]) : null; };
  themes.push({ stage: Number(m[1]), fogNear: num('fogNear') ?? 9, fogFar: num('fogFar') ?? 22, body });
}
check('テーマが20件以上ある', themes.length >= 20);
for (const t of themes) {
  const fogAt10 = Math.min(1, Math.max(0, (10 - t.fogNear) / (t.fogFar - t.fogNear)));
  check(`ステージ${t.stage}: 距離10の霧係数が0.1以下(${fogAt10.toFixed(2)})`, fogAt10 <= 0.1);
  check(`ステージ${t.stage}: 霧は遠景演出として残る`, t.fogFar > t.fogNear);
}
check('既定テーマも霧9〜22で沈まない', /STAGE_SKY_THEME_DEFAULT[^}]*fogNear: 9, fogFar: 22/.test(block) && !scene.includes('fogNear ?? 6'));
check('ステージ2の地平線は茶色ボスと分離する明るさ', block.includes("skyHorizon: '#7a4e2a'"));
check('ステージ5の地平線を持ち上げた', block.includes("skyHorizon: '#5a2a8a'"));
check('ステージ7の地平線と光を持ち上げた', block.includes("skyHorizon: '#7a2410'") && block.includes('hemiIntensity: 0.78, sunColor: \'#ff9a5a\', sunIntensity: 0.6'));

// 見分け: 敵チップに名前、EXは「怒りの〜」の名前で出る
const ui = readSrc('js/battle-ui.ts');
check('敵チップに名前表示がある', ui.includes('enemy-target-name'));
check('EX登場カードはEX名で出す', ui.includes('exStage ? exStage.name'));
const config = readSrc('js/config.ts');
check('EX名は怒りの〜で区別される', config.includes("name: '怒りのジンジャーブレッド将軍'"));

console.log(`test_visual_device_1223: ${n}件合格`);
