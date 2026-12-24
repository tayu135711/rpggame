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

// 2026/12/24 3観点点検: 空の光輪・浮遊光点は霧で消さず、プレビュー霧も9〜22
{
  const landmark = scene.slice(scene.indexOf('function buildBattleSkyLandmark'), scene.indexOf('function buildBattleAltarBackdrop'));
  check('光輪discはfog:false', /CircleGeometry[\s\S]*?fog: false/.test(landmark));
  check('光輪ringはfog:false', /RingGeometry[\s\S]*?fog: false/.test(landmark));
  const wisps = scene.slice(scene.indexOf('function spawnBattleBgWisps'), scene.indexOf('function updateBattleBgWisps'));
  check('ステージ12浮遊光点はfog:false', wisps.includes('SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false })'));
  check('プレビュー経路の霧は9〜22', scene.includes('new THREE.Fog(sky.getHex(), 9, 22)') && !scene.includes('new THREE.Fog(sky.getHex(), 7, 15)'));
}
// 2026/12/24: visualSize実測5体(定義キーとキャラ対応を固定)
{
  const food = readSrc('js/models-food-monsters.ts');
  const cases = [
    ['carrotKnight', 'visualSize: [1.26, 1.55, 1.40, -0.16, 0.06]'],
    ['broccoli', 'visualSize: [1.60, 1.52, 1.33, 0.07]'],
    ['mushnub:', 'visualSize: [1.26, 1.53, 1.25, 0]'],
    ['mushnubEvolved', 'visualSize: [1.01, 1.32, 1.04, 0]'],
    ['mushroomKing', 'visualSize: [1.58, 1.65, 1.00, 0, 0.03]'],
  ];
  for (const [key, vs] of cases) {
    const line = food.split('\n').find((l) => l.includes(key) && l.includes('url:'));
    check(`${key} に ${vs}`, !!line && line.includes(vs));
  }
  check('毒きのこ=mushnub/進化=mushroomKing', food.includes("'毒きのこ': { build: 'mushnub', evolvedBuild: 'mushroomKing' }"));
  check('カビきのこ航海士=mushnubEvolved', food.includes("'カビきのこ航海士': { build: 'mushnubEvolved' }"));
}
// 2026/12/24: 村人セリフは現行ボス(本線/門番/捕獲条件)と一致
{
  const story = readSrc('js/story.ts');
  check('ステージ5はぷかぷかいかが主', story.includes('奥で待ち構えているのは、ぷかぷかいかだよ'));
  check('ステージ5はボス初回不可・再戦可を案内', story.includes('初めての戦いでは弁当につめられない') && story.includes('もう一度挑んだときに初めてつめられる'));
  check('ステージ5の旧捕獲案内が無い', !story.includes('ここに出るものは、弁当につめることはできない') && !story.includes('精霊自身と向き合う頃'));
  check('ステージ2はジンジャーブレッド将軍が本線・羊羹将軍は門番', story.includes('森の奥にはジンジャーブレッド将軍がどっしり構えてる') && story.includes('羊羹将軍はその門番'));
  check('桜餅警告も本線/門番と一致', story.includes('ジンジャーブレッド将軍の手下') && story.includes('門番の羊羹将軍にも気をつけて'));
  check('ステージ6はクラーケン大王が本線・うに大王は門番', story.includes('奥にはクラーケン大王が構えてる。門番のうに大王'));
  check('選択肢ラベルも現行ボス名', story.includes('一匹釣って、クラーケン大王に挑みます！') && story.includes('ぷかぷかいかに認められるよう頑張ります！'));
}

console.log(`test_visual_device_1223: ${n}件合格`);
