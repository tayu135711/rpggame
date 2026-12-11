/**
 * test/test_20261023_fixes.js — 2026/10/23 の修正の回帰テスト
 * 実行方法: node test/test_20261023_fixes.js
 *
 * 対象: 装備名の増殖の自動修復(星2/4/5) / 島のカメラ追従 / 会話中のHUD非表示 / EXボスの宝箱→祭壇へ戻る /
 *       EXボスの色違い / ミミックの早期登場 / ステージ11・12の明るさ / ボスのセリフ / 見晴らし台の階段 /
 *       EX選択画面の鍵つきステージ / 祭壇の案内パネル
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); console.log(`  [PASS] ${name}`); passed++; }
  catch (err) { console.error(`  [FAIL] ${name}\n         ${err.message}`); failed++; }
}
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n');

/** config.ts の `const NAME ... = { ... };`(オブジェクトリテラル)を実際に評価して取り出す */
function evalConfigObject(name) {
  const src = read('js/config.ts');
  const start = src.indexOf(`const ${name}`);
  assert.ok(start >= 0, `${name} が config.ts に無い`);
  const open = src.indexOf('= {', start) + 2;
  let depth = 0, end = -1;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
  }
  return new Function(`return (${src.slice(open, end + 1)});`)();
}

console.log('=== 2026/10/23 fixes ===\n');

// ---------------------------------------------------------
console.log('--- 装備名の増殖バグ(足の「ブーツ」)の自動修復 ---');
const EQUIP_PART_NAMES = { '頭': 'ヘッドギア', '服': 'ブルージャケット', '足': 'ブーツ' };
const DISPLAY = evalConfigObject('EQUIP_PART_DISPLAY_NAMES');
const getEquipPartDisplayName = (part, rarity) => (DISPLAY[part] && DISPLAY[part][rarity]) || EQUIP_PART_NAMES[part];
const repair = (name, part, rarity) =>
  loadActualFunction('js/config.ts', 'repairEquipNameRepeat', { EQUIP_PART_NAMES, getEquipPartDisplayName }).invoke(name, part, rarity);

test('config.ts の足の新名は星2/4/5が「ブーツ」で終わる(増殖の原因)。星1/3は終わらない', () => {
  assert.ok(DISPLAY['足'][2].endsWith('ブーツ') && DISPLAY['足'][4].endsWith('ブーツ') && DISPLAY['足'][5].endsWith('ブーツ'));
  assert.ok(!DISPLAY['足'][1].endsWith('ブーツ') && !DISPLAY['足'][3].endsWith('ブーツ'));
});
test('星2: ブロンズバックルショートバックルショート…ブーツ → ブロンズバックルショートブーツ(スクショで出ていた名前)', () => {
  const broken = 'ブロンズ' + 'バックルショート'.repeat(9) + 'ブーツ';
  assert.strictEqual(repair(broken, '足', 2), 'ブロンズバックルショートブーツ');
});
test('星4: ゴールドトリムロングが何回増えていても1回に戻る(以前の修復では直らなかった)', () => {
  assert.strictEqual(repair('きんの' + 'ゴールドトリムロング'.repeat(4) + 'ブーツ', '足', 4), 'きんのゴールドトリムロングブーツ');
});
test('星5: ウイングが何回増えていても1回に戻る(以前の修復では直らなかった)', () => {
  assert.strictEqual(repair('でんせつの' + 'ウイング'.repeat(3) + 'ブーツ', '足', 5), 'でんせつのウイングブーツ');
});
test('正規の名前は変えない: 接頭語が新名の頭と同じ「ゴールド」+「ゴールドトリムロングブーツ」など', () => {
  assert.strictEqual(repair('ゴールドゴールドトリムロングブーツ', '足', 4), 'ゴールドゴールドトリムロングブーツ');
  assert.strictEqual(repair('ブロンズバックルショートブーツ', '足', 2), 'ブロンズバックルショートブーツ');
  assert.strictEqual(repair('かがやくアイアングリーブ', '足', 3), 'かがやくアイアングリーブ');
  assert.strictEqual(repair('ふつうのヘッドギア', '頭', 1), 'ふつうのヘッドギア');
});
test('save.ts は読み込み時に repairEquipNameRepeat を使い、直した後に旧名の置き換えへ進む', () => {
  const save = read('js/save.ts');
  const iRepair = save.indexOf('repairEquipNameRepeat(loaded.name, part, rarity)');
  const iLegacy = save.indexOf('endsWith(LEGACY_BODY_EQUIP_SUFFIX)');
  assert.ok(iRepair > 0 && iLegacy > iRepair, '修復 → 旧名変換 の順であること');
});

// ---------------------------------------------------------
console.log('\n--- 島のカメラ追従(会話中に海しか映らない) ---');
test('カメラ追従は followIslandCamera() に切り出され、会話/メニュー中の早期returnの前でも呼ばれる', () => {
  const s = read('js/island-stage.ts');
  assert.ok(/function followIslandCamera\(snap: boolean = false\)/.test(s));
  const menuBranch = s.slice(s.indexOf('isIslandMenuOpen()'), s.indexOf('let dx = 0, dz = 0;'));
  assert.ok(menuBranch.includes('followIslandCamera();') && menuBranch.indexOf('followIslandCamera();') < menuBranch.lastIndexOf('return;'));
});
test('島を開いた瞬間(openIslandOverlay)に、プレイヤーを置いた直後カメラも即座に合わせる', () => {
  const s = read('js/island-stage.ts');
  const open = s.slice(s.indexOf('function openIslandOverlay()'));
  assert.ok(open.indexOf('islandPlayer.position.set(0, 0, 3.6)') < open.indexOf('followIslandCamera(true)'));
});

// ---------------------------------------------------------
console.log('\n--- 会話中のHUD非表示(dialogue-active) ---');
test('story.ts が会話の開始/終了で body.dialogue-active を付け外しする(以前はCSSだけで動いていなかった)', () => {
  const s = read('js/story.ts');
  assert.ok(s.includes("classList.add('dialogue-active')") && s.includes("classList.remove('dialogue-active')"));
  assert.ok(s.includes("classList.toggle('dialogue-active', !(typeof line === 'object' && !!line.tutorialTarget))"), 'チュートリアルで部品を指す行では隠さない');
});
test('CSSの dialogue-active が指すIDは、すべて index.html に実在する(存在しないIDを指していた)', () => {
  const css = read('css/style.css'), html = read('index.html');
  const ids = [...css.matchAll(/body\.dialogue-active #([a-z0-9-]+)/g)].map(m => m[1]);
  assert.ok(ids.length >= 8);
  ids.forEach(id => assert.ok(html.includes(`id="${id}"`), `#${id} が index.html に無い`));
});

// ---------------------------------------------------------
console.log('\n--- EXボスの宝箱 → 祭壇へ戻る ---');
test('宝箱のポップアップを閉じたらEXは祭壇へ戻す(通常ボスの島帰還タイマーとは混ぜない)', () => {
  const g = read('js/maze-generate.ts');
  assert.ok(/!exBossReturnPending && typeof window\.scheduleBossReturn/.test(g));
  assert.ok(/exBossReturnPending && typeof \(window as any\)\.scheduleAltarReturn === 'function'/.test(g));
  assert.ok(g.includes('(window as any).scheduleAltarReturn(1200)'));
});
test('撃破の瞬間からの固定15秒タイマーは無くなり、保険は3分。宝箱が無いときはリザルトを閉じてから戻る', () => {
  const s = read('js/maze-stage10.ts');
  assert.ok(!s.includes('scheduleAltarReturn(chestSpawned ? 15000'));
  assert.ok(s.includes('scheduleAltarReturn(180000)'));
  assert.ok(/showPostBattlePopups\(\(\) => \{ endBattle\(\); scheduleAltarReturn\(800\); \}\)/.test(s));
});

// ---------------------------------------------------------
console.log('\n--- EXボスの色違い ---');
test('EXボスの色の混ぜ具合は通常の色違い(0.28)よりずっと強い', () => {
  const c = read('js/config.ts');
  const m = c.match(/const EX_COLOR_VARIANT_INTENSITY = ([0-9.]+);/);
  assert.ok(m && parseFloat(m[1]) >= 0.5, 'EX_COLOR_VARIANT_INTENSITY が弱い');
});
test('フィールドのEXボスにも戦闘用モデルにも、同じ強さ(intensity)が渡る', () => {
  const s10 = read('js/maze-stage10.ts'), bs = read('js/battle-scene.ts');
  assert.ok(s10.includes('intensity: exIntensity') && s10.includes('applyColorVariantToMesh(e.mesh, theme[0], theme[1], exIntensity)'));
  assert.ok(bs.includes('e.colorVariant.emissiveHex, e.colorVariant.intensity)'));
});
test('強い色づけでも輪郭線(characterOutline)は染めない', () => {
  assert.ok(read('js/maze-generate.ts').includes('intensity > 0.4 && child.userData?.characterOutline'));
});

// ---------------------------------------------------------
console.log('\n--- ミミックの早期登場 ---');
const mimicCtx = { MIMIC_FIRST_STAGE: 3, MIMIC_CHEST_ONE_IN: 6 };
const isMimicFn = loadActualFunction('js/maze-generate.ts', 'isMimicChestId', mimicCtx);
const isMimic = (id, stage) => isMimicFn.invoke(id, stage);
test('ステージ1〜2とステージ12(専用の偽宝箱あり)では、ふつうの宝箱はミミックにならない', () => {
  for (let r = 0; r < 20; r++) for (let c = 0; c < 20; c++) {
    assert.strictEqual(isMimic(`stage1-f1-chest-${r}-${c}`, 1), false);
    assert.strictEqual(isMimic(`stage2-f1-chest-${r}-${c}`, 2), false);
    assert.strictEqual(isMimic(`stage12-f1-chest-${r}-${c}`, 12), false);
  }
});
test('奥の固定宝箱・金の宝箱の箱・隠し宝箱などは、どのステージでもミミックにならない', () => {
  ['stage3-f2-fixed-chest', 'stage6-tide-niche-chest', 'stage2-f1-switch-treasure', 'secret-3'].forEach(id => {
    assert.strictEqual(isMimic(id, 6), false, id);
  });
});
test('ステージ3以降は約1/6がミミックになり、同じ箱は何度でも同じ結果(読み込み直しで変わらない)', () => {
  let hits = 0, total = 0;
  for (let r = 0; r < 20; r++) for (let c = 0; c < 20; c++) {
    const id = `stage5-f1-chest-${r}-${c}`;
    const a = isMimic(id, 5), b = isMimic(id, 5);
    assert.strictEqual(a, b);
    total++; if (a) hits++;
  }
  const ratio = hits / total;
  assert.ok(ratio > 0.08 && ratio < 0.28, `ミミック率 ${ratio}`);
  assert.strictEqual(isMimic('stage4-chest-0', 3), isMimic('stage4-chest-0', 3));
});
test('ミミックの強さ: 帯の雑魚3体分のHP・帯最大こうげき×1.6(2026/12/10「弱すぎる」指摘で調整)', () => {
  const env = {
    STAGE_MOB_TYPE_IDX: { 3: [10, 11, 12], 5: [16, 12, 14, 18, 22, 10], 12: [5, 27, 33, 34] },
    ENEMY_TYPES: [
      ...Array.from({ length: 35 }, () => ({ baseHp: 10, atk: 1 })),
    ],
    scaleEnemyHp: (h) => Math.round(h * 1.5),
    MIMIC_HP_BAND_MULT: 3.0, MIMIC_ATK_BAND_MULT: 1.6,
  };
  const set = (i, baseHp, atk) => { env.ENEMY_TYPES[i] = { baseHp, atk }; };
  set(5, 64, 10); set(10, 65, 12); set(11, 74, 15); set(12, 70, 14); set(14, 72, 14);
  set(16, 80, 15); set(18, 92, 17); set(22, 96, 16); set(27, 108, 19); set(33, 124, 23); set(34, 132, 22);
  const mimicStatsFn = loadActualFunction('js/config.ts', 'getMimicStatsForStage', env);
  const stats = (s) => mimicStatsFn.invoke(s);
  // ステージ5: 帯HP中央値114×3=342、帯最大こうげき17×1.6=27(旧式は122/18で雑魚1体分だった)
  assert.strictEqual(stats(5).hp, 342); assert.strictEqual(stats(5).atk, 27);
  // ステージ12: 中央値174×3=522、最大23×1.6=37
  assert.strictEqual(stats(12).hp, 522); assert.strictEqual(stats(12).atk, 37);
  assert.ok(stats(3).hp < stats(5).hp && stats(5).hp < stats(12).hp);
  assert.ok(stats(3).atk < stats(12).atk);
  // 帯データが無いときは旧式に落とす(ステージ17まで延長)
  const fallbackFn = loadActualFunction('js/config.ts', 'getMimicStatsForStage', {});
  const fallback = (s) => fallbackFn.invoke(s);
  assert.strictEqual(fallback(17).hp, 273); assert.strictEqual(fallback(17).atk, 42);
  assert.ok(read('js/maze-generate.ts').includes('baseHp: mimicStats.hp, atk: mimicStats.atk'));
  // 金・銀・ボス報酬の箱はミミック化しない(従来どおりブロンズだけ)
  assert.ok(read('js/maze-generate.ts').includes("if (rarity === 'bronze' && isMimicChestId(id, currentStageNo)) { spawnMimicChest(x, z, id); return true; }"));
});
test('spawnChest が、ミミック対象の箱を spawnMimicChest へ回す(ブロンズだけ。銀・金・ボス報酬は除く)', () => {
  assert.ok(read('js/maze-generate.ts').includes("if (rarity === 'bronze' && isMimicChestId(id, currentStageNo)) { spawnMimicChest(x, z, id); return true; }"));
});

// ---------------------------------------------------------
console.log('\n--- ステージ11・12の明るさ ---');
test('ステージ11/12は以前より明るい(霧が遠い・ライトが強い)が、白飛びライン1.4は超えない', () => {
  const s11 = read('js/maze-stage11.ts'), s12 = read('js/maze-stage12.ts');
  const lights = (src) => [parseFloat(src.match(/hemi\.intensity = ([0-9.]+);/)[1]), parseFloat(src.match(/sun\.intensity\s*=\s*([0-9.]+);/)[1])];
  const [h11, u11] = lights(s11), [h12, u12] = lights(s12);
  assert.ok(h11 >= 0.85 && h12 >= 0.85, 'ライトが戻って暗くなっていない');
  assert.ok(h11 + u11 <= 1.4 && h12 + u12 <= 1.4);
  assert.ok(/scene\.fog\.far\s*=\s*28;/.test(s11) && /scene\.fog\.far\s*=\s*36;/.test(s12));
});
test('ステージ11の画面中央ビネットは、見える範囲が広がり、端も真っ黒にしない', () => {
  const css = read('css/style.css');
  const block = css.slice(css.indexOf('#stage11-vignette {'), css.indexOf('#stage11-vignette {') + 700);
  assert.ok(block.includes('rgba(0,0,0,0) 30%') && block.includes('rgba(0,0,0,0.78) 75%'));
});

// ---------------------------------------------------------
console.log('\n--- ボスのセリフ ---');
test('BOSS_SPEECH_LINES: default と、EX1〜9のもとのボス全員の台詞(通常・必殺技)がある', () => {
  const lines = evalConfigObject('BOSS_SPEECH_LINES');
  ['attack', 'skill', 'ultimate'].forEach(k => assert.ok(Array.isArray(lines.default[k]) && lines.default[k].length >= 2, `default.${k}`));
  const ex = read('js/config.ts').match(/const EX_STAGES: ExStageDef\[\] = \[([\s\S]*?)\];/)[1];
  [...ex.matchAll(/name: '怒りの([^']+)'/g)].map(m => m[1]).forEach(name => {
    assert.ok(lines[name], `${name} の台詞が無い`);
    assert.ok(lines[name].attack.length >= 1 && lines[name].ultimate.length >= 1, `${name} の attack/ultimate`);
  });
});
test('pickBossSpeechLine: 「怒りの」を外して引き、台詞が無い名前はdefaultにフォールバックする', () => {
  const table = evalConfigObject('BOSS_SPEECH_LINES');
  const pick = (name, kind) => loadActualFunction('js/battle-scene.ts', 'pickBossSpeechLine', { BOSS_SPEECH_LINES: table }).invoke(name, kind);
  assert.ok(table['羊羹将軍'].ultimate.includes(pick('怒りの羊羹将軍', 'ultimate')));
  assert.ok(table.default.attack.includes(pick('ぜんぜん知らないボス', 'attack')));
});
test('ボス以外はしゃべらない / 戦闘が終わったらふきだしを消す / 必殺技はカットインと同時、通常こうげきは約半分', () => {
  const bs = read('js/battle-scene.ts'), ui = read('js/battle-ui.ts'), fx = read('js/battle-effects.ts');
  assert.ok(bs.includes('if (!e || !(e.isBoss || e.isGuardBoss || e.isExBoss)) return;'));
  assert.ok(ui.includes("window.showBossSpeech(e, 'ultimate', 1, 2300)"));
  assert.ok(ui.includes("window.showBossSpeech(e, skill ? 'skill' : 'attack', skill ? 1 : 0.5)"));
  assert.ok(/function endBattle\(\): void \{[\s\S]{0,200}window\.hideBossSpeech\(\)/.test(ui));
  assert.ok(fx.includes("'boss-speech'"));
});
test('ふきだしは 技名バナー(38%)・カットイン(54%)より上の14%に出る', () => {
  const css = read('css/style.css');
  const block = css.slice(css.indexOf('#boss-speech {'), css.indexOf('#boss-speech {') + 300);
  assert.ok(/top: 14%;/.test(block) && /pointer-events: none;/.test(css.slice(css.indexOf('#boss-speech {'), css.indexOf('#boss-speech.show')) ));
});

// ---------------------------------------------------------
console.log('\n--- 見晴らし台の階段・食べた力のカード ---');
test('見晴らし台の階段は島側(+z)にあり、上端が床の縁(z=1.35・床上面y=1.21)に届く。手前の手すりは入口を空けてある', () => {
  const m = read('js/models-scenery.ts');
  assert.ok(m.includes('stair.position.set(0, 0.565, 2.3);') && m.includes('stair.rotation.x = 0.544;'));
  // 板(長さ2.22・傾き0.544rad)の上端: 中心 + (長さ/2)·(sin→高さ, cos→手前)
  const L = 2.22, th = 0.544, cy = 0.565, cz = 2.3, half = 0.06;
  const topY = cy + (L / 2) * Math.sin(th) + half * Math.cos(th);
  const topZ = cz - (L / 2) * Math.cos(th);
  assert.ok(Math.abs(topY - 1.21) < 0.06, `上端の高さ ${topY}`);
  assert.ok(Math.abs(topZ - 1.35) < 0.1, `上端の位置 ${topZ}`);
  assert.ok(m.includes('railFrontL') && m.includes('railFrontR') && !m.includes('railFront.position'));
});
test('食べた力のカード(stat-change-overlay)は、島では画面上の看板・ヒントの下に出る', () => {
  const p = read('js/party.ts');
  assert.ok(p.includes("['island-title', 'island-hint', 'island-guide-hint']") && p.includes('hudBottom + 14'));
});

// ---------------------------------------------------------
console.log('\n--- EXステージ選択・祭壇の案内 ---');
test('島のEXステージ選択画面は鍵のかかったステージも並べる(以前は解放済みだけで、証をささげる操作に届かなかった)', () => {
  const s = read('js/island-stage.ts');
  const fn = s.slice(s.indexOf('function renderExStageSelectGrid()'), s.indexOf('function selectExStage('));
  assert.ok(!/!st\.unlocked\) return;/.test(fn), '解放済みだけ表示に戻っている');
  assert.ok(fn.includes('ex-stage-locked-tile') && fn.includes("'？？？'"), '鍵つきタイルでボス名を伏せている');
});
test('証が足りないときは、どうすれば手に入るかを案内する', () => {
  assert.ok(read('js/island-stage.ts').includes('証が たりないよ（いま ${stageProofs}こ）。ステージを クリアすると 証が もらえる'));
});
test('祭壇の案内パネル: もっている証・近づいた鳥居の状態・Zで起きること。会話中/確認ダイアログ中・祭壇を出たら消える', () => {
  const s = read('js/maze-stage10.ts');
  assert.ok(s.includes('function updateAltarInfoPanel(nearIdx: number | null)'));
  assert.ok(s.includes('updateAltarInfoPanel(nearIdx);'));
  assert.ok(/currentMapMode !== 'altar' \|\| !altarGates\.length\) \{ hideAltarInfoPanel\(\); return; \}/.test(s));
  assert.ok(s.includes('dialogueOpen) { hideAltarInfoPanel(); return; }') && s.includes('confirmDialogOpen) { hideAltarInfoPanel(); return; }'));
  assert.ok(read('css/style.css').includes('#altar-info {'));
});


// ---------------------------------------------------------
console.log('\n--- 祭壇の刷新(案B): 鳥居をボスごとの見た目・額つきに ---');
const s10src = read('js/maze-stage10.ts');
const arcPos = (i, n) => loadActualFunction('js/maze-stage10.ts', 'altarGatePositionFor', {
  ALTAR_ARC_CENTER: { x: 0, z: parseFloat(s10src.match(/const ALTAR_ARC_CENTER = \{ x: 0, z: ([0-9.]+) \}/)[1]) }, ALTAR_ARC_RADIUS: parseFloat(s10src.match(/const ALTAR_ARC_RADIUS = ([0-9.]+)/)[1]), ALTAR_ARC_HALF_SPAN: 75 * Math.PI / 180,
}).invoke(i, n);
test('鳥居9本は半円に並び、隣どうしが重ならない(鳥居の幅3.2より間隔が広い)。以前は幅5.2を間隔3で並べて重なっていた', () => {
  const ps = Array.from({ length: 9 }, (_, i) => arcPos(i, 9));
  for (let i = 1; i < 9; i++) {
    const gap = Math.hypot(ps[i].x - ps[i - 1].x, ps[i].z - ps[i - 1].z);
    assert.ok(gap >= 3.4, `間隔 ${gap}`);
  }
  ps.forEach(p => assert.ok(Math.abs(p.x) <= 12 && p.z > -9 && p.z < 6, `部屋の中に収まる (${p.x}, ${p.z})`));
});
test('鳥居は円の中心(プレイヤー側)を向く。本殿(z=-10)の手前に並ぶ', () => {
  const p = arcPos(0, 9);
  const cz = parseFloat(s10src.match(/const ALTAR_ARC_CENTER = \{ x: 0, z: ([0-9.]+) \}/)[1]);
  const dx = 0 - p.x, dz = cz - p.z, len = Math.hypot(dx, dz);
  assert.ok(Math.abs(Math.sin(p.facing) - dx / len) < 1e-6 && Math.abs(Math.cos(p.facing) - dz / len) < 1e-6);
  assert.ok(Math.max(...Array.from({ length: 9 }, (_, i) => arcPos(i, 9).z)) <= 6, '部屋の手前の壁(z≈12)や主人公の開始位置より奥に並ぶ');
  assert.ok(Math.min(...Array.from({ length: 9 }, (_, i) => arcPos(i, 9).z)) > -8, '本殿の前面(z≈-8)にぶつからない');
});
test('鳥居の3つの状態: 未解放=？？？の額+黒いシルエット+鍵 / 解放済み=ボス名+いどめる+色違い / クリア済み=クリアずみ+金の星', () => {
  const fn = s10src.slice(s10src.indexOf('function buildAltarExGate('), s10src.indexOf('function animateAltarGates('));
  assert.ok(fn.includes("'？？？'") && fn.includes("'いどめる！'") && fn.includes("'クリアずみ ✔'"));
  assert.ok(/if \(!unlocked\) \{[\s\S]*?TorusGeometry/.test(fn), '鍵は未解放だけ');
  assert.ok(/if \(cleared\) \{[\s\S]*?OctahedronGeometry/.test(fn), '星はクリア済みだけ');
  const boss = s10src.slice(s10src.indexOf('function buildAltarGateBoss('), s10src.indexOf('function buildAltarExGate('));
  assert.ok(boss.includes('applyColorVariantToMesh(mesh, 0x101018, 0x000000, 0.95)'), '未解放は真っ黒');
  assert.ok(boss.includes('EX_COLOR_VARIANT_INTENSITY'), '解放後はEXの色違い(戦闘と同じ強さ)');
  assert.ok(boss.includes('1.7 / Math.max(0.01, size.y)'), 'どのボスも同じ高さにそろえる');
});
test('近くの鳥居は「いちばん近い1本(2.0以内)」を選ぶ。鳥居の絵を毎フレーム動かす', () => {
  assert.ok(s10src.includes('let nearDist = 2.0;') && s10src.includes('if (dist < nearDist) { nearDist = dist; nearIdx = gate.exIdx; }'));
  assert.ok(/function updateAltarGateProximity\(\) \{[\s\S]{0,200}animateAltarGates\(\);/.test(s10src));
});
test('導入の説明は新しいキー(stage10-intro-v2)で、順番(鳥居→証→Z→宝箱→ステージ11)が分かる。本殿には進み具合の額がある', () => {
  assert.ok(s10src.includes("showDialogueOnce('stage10-intro-v2'") && !s10src.includes("showDialogueOnce('stage10-intro',"));
  const intro = s10src.slice(s10src.indexOf("showDialogueOnce('stage10-intro-v2'"), s10src.indexOf("showDialogueOnce('stage10-intro-v2'") + 900);
  // 2026/12/11 短縮: 導入は3行で、順番(鳥居→Z→証→宝箱→ステージ11)が分かる形に保つ
  ['鳥居は', '証を 1つ ささげる', 'interactKeyLabel()', '金の宝箱', 'ステージ11'].forEach(k => assert.ok(intro.includes(k), k));
  assert.ok(s10src.includes("'本殿'") && s10src.includes('doorMat.emissive.setHex(0xffc34d)'));
});
test('案内パネルの「もくひょう」行: 強化ボスを何体たおすとステージ11が開くか(進み具合つき)', () => {
  const goal = loadActualFunction('js/maze-stage10.ts', 'getAltarGoalText', {
    EX_STAGES_NEEDED_FOR_STAGE11: 7, exStageState: [{ cleared: true }, { cleared: true }, { cleared: false }], STAGES: [{ no: 11, unlocked: false }],
  }).invoke();
  assert.ok(goal.includes('7体') && goal.includes('2/7') && goal.includes('ステージ11'));
  const opened = loadActualFunction('js/maze-stage10.ts', 'getAltarGoalText', {
    EX_STAGES_NEEDED_FOR_STAGE11: 7, exStageState: [], STAGES: [{ no: 11, unlocked: true }],
  }).invoke();
  assert.ok(opened.includes('ひらいている'));
});

// ---------------------------------------------------------
console.log('\n--- 見晴らし台に役割を持たせる(島の採集ポイントを光の柱で教える) ---');
const discSrc = read('js/island-discovery.ts');
const defsSrc = discSrc.slice(discSrc.indexOf('const ISLAND_DISCOVERIES'), discSrc.indexOf('const islandDiscoveryGroup'));
const DEFS = new Function(`return (${defsSrc.slice(defsSrc.indexOf('= [') + 2, defsSrc.lastIndexOf('];') + 1)});`)();
function survey(slot, { collected = [], questAccepted = false } = {}) {
  const ctx = {
    ISLAND_DISCOVERIES: DEFS, islandDiscoveryCollected: new Set(collected), storyFlags: { islandForageQuestAccepted: questAccepted },
    islandDiscoveryTimeSlot: () => slot, isIslandDiscoveryReachable: () => true,
    islandDiscoveryFlag: (d) => `foundIslandDiscovery_${d.id}`,
  };
  ctx.isIslandDiscoveryAvailable = (d) => loadActualFunction('js/island-discovery.ts', 'isIslandDiscoveryAvailable', ctx).invoke(d);
  return loadActualFunction('js/island-discovery.ts', 'surveyIslandDiscoveries', ctx).invoke();
}
const ids = (arr) => Array.from(arr).map(d => d.id).sort().join(',');
test('見わたすと、いま拾えるものと「朝/夜になると現れるもの」に分かれる(依頼を受ける前の木の実は出さない)', () => {
  assert.strictEqual(ids(survey('day').now), 'shoreSalt');
  assert.strictEqual(ids(survey('day').later), 'eveningMoonfish,morningHerb');
  assert.strictEqual(ids(survey('morning').now), 'morningHerb,shoreSalt');
  assert.strictEqual(ids(survey('morning').later), 'eveningMoonfish');
  assert.ok(ids(survey('day', { questAccepted: true }).now).includes('hillBerry'));
});
test('ひろい終わったものは数えない。ぜんぶ拾い終わったら now も later も空', () => {
  assert.strictEqual(ids(survey('day', { collected: ['shoreSalt'] }).now), '');
  const all = survey('day', { collected: DEFS.map(d => d.id), questAccepted: true });
  assert.strictEqual(all.now.length + all.later.length, 0);
});
test('見晴らし台を開くと、会話を出し、拾えるものの数だけ光の柱を立てる(同じ場所で押し直すと前の柱は片付く)', () => {
  const made = [], dialogues = [];
  const THREE = {
    Mesh: function (g, m) { this.geometry = g; this.material = m; this.position = { set() {} }; },
    CylinderGeometry: function () {}, MeshBasicMaterial: function (o) { Object.assign(this, o); }, DoubleSide: 2,
  };
  const group = { add: (m) => made.push(m), remove: (m) => made.splice(made.indexOf(m), 1) };
  const lookoutBeams = [];
  const ctx = {
    THREE, islandDiscoveryGroup: group, lookoutBeams, LOOKOUT_BEAM_SECONDS: 20,
    surveyIslandDiscoveries: () => survey('morning'), showDialogue: (lines) => dialogues.push(lines),
    clearLookoutBeams: () => { while (lookoutBeams.length) group.remove(lookoutBeams.pop().mesh); },
  };
  ctx.createIslandBeam = (...a) => loadActualFunction('js/island-discovery.ts', 'createIslandBeam', ctx).invoke(...a);
  loadActualFunction('js/island-discovery.ts', 'openLookoutSurvey', ctx).invoke();
  assert.strictEqual(lookoutBeams.length, 2, 'shoreSalt と morningHerb');
  assert.strictEqual(made.length, 2);
  assert.ok(dialogues[0][1].text.includes('2か所'));
  loadActualFunction('js/island-discovery.ts', 'openLookoutSurvey', ctx).invoke();
  assert.strictEqual(made.length, 2, '押し直しても柱は増えない');
});
test('見晴らし台の階段の下に立つと反応する(階段の先端x≈-9.55が、反応する円の中に入る)。採集ポイントが近い時はそちらが優先', () => {
  const m = discSrc.match(/LOOKOUT_STAIR_POS = \{ x: (-?[0-9.]+), z: (-?[0-9.]+) \}/);
  const r = parseFloat(discSrc.match(/LOOKOUT_TRIGGER_RADIUS = ([0-9.]+)/)[1]);
  const stairBaseX = -12.8 + (2.3 + (2.22 / 2) * Math.cos(0.544)); // 見晴らし台(x=-12.8)・ローカル+z=ワールド+x・階段の下の端
  assert.ok(Math.abs(parseFloat(m[1]) - stairBaseX) <= r && Math.abs(parseFloat(m[2])) <= r);
  const eve = DEFS.find(d => d.id === 'eveningMoonfish').pos; // 見晴らし台のそばの採集ポイント
  assert.ok(Math.hypot(eve.x - parseFloat(m[1]), eve.z - parseFloat(m[2])) > r + 1.35, '2つの反応円が重ならない');
  assert.ok(discSrc.includes('const nearLookout = !nearDiscovery && !handledPress && isLookoutBuilt()'));
});
test('光の柱は時間が来る/拾われると消える。見晴らし台はステージ13解放後(phaseCLandmarksBuilt)にだけ反応する', () => {
  assert.ok(discSrc.includes('b.left <= 0 || (!!b.def && !isIslandDiscoveryAvailable(b.def))'));
  assert.ok(/if \(b\.kind !== 'lookout'\) continue;/.test(discSrc), '見晴らし台を押し直しても、店を知らせる柱は消さない');
  assert.ok(/function isLookoutBuilt\(\): boolean \{\s*return typeof phaseCLandmarksBuilt !== 'undefined' && !!phaseCLandmarksBuilt;/.test(discSrc));
});


// ---------------------------------------------------------
console.log('\n--- 店の解放の紹介(光の柱+会話。タケオが島を離れたあとはスイートポテト) ---');
const storySrc = read('js/story.ts'), islandSrc = read('js/island-stage.ts');
const SHOP_TEXT = new Function(`return (${storySrc.slice(storySrc.indexOf('= {', storySrc.indexOf('const SHOP_REVEAL_TEXT')) + 2, storySrc.indexOf('/** 店の紹介会話を返す。')).trim().replace(/;\s*$/, '')});`)();
const revealLines = (id, takeoAway) => loadActualFunction('js/story.ts', 'getShopRevealLines', { SHOP_REVEAL_TEXT: SHOP_TEXT, storyFlags: { seenTakeoCurseAftermath: takeoAway } }).invoke(id);
test('話し手: タケオが島にいる間はタケオ、離れたあと(seenTakeoCurseAftermath)はスイートポテト。1つの紹介で話し手が混ざらない', () => {
  ['itemShop', 'diamondShop', 'fusionShop'].forEach(id => {
    const a = Array.from(revealLines(id, false)), b = Array.from(revealLines(id, true));
    assert.ok(a.length >= 2 && b.length === a.length, id);
    assert.ok(a.every(l => l.name === 'タケオ') && b.every(l => l.name === 'スイートポテト'), id);
  });
  assert.strictEqual(Array.from(revealLines('unknownShop', false)).length, 0);
});
test('説明は店の実際の中身と合っている(どうぐや=回復薬・釣り・かざり・装備を売る / ダイヤショップ=もういっかい！ / 食材合成屋=近づいたら詳しく)', () => {
  // 2026/12/06 変更(タケオのボイス): takeo側は { text, voice } 形式になったため、本文を取り出してから比べる
  const entryText = (e) => (typeof e === 'string' ? e : e.text);
  const all = (id) => ['takeo', 'sweet'].map(k => SHOP_TEXT[id][k].map(entryText).join('')).join('');
  ['回復薬', '釣りの道具', '島のかざり', '売る'].forEach(k => assert.ok(all('itemShop').includes(k), k));
  ['ダイヤ', 'もういっかい！', '弁当につめる'].forEach(k => assert.ok(all('diamondShop').includes(k), k));
  ['食材合成屋', '近づいたら'].forEach(k => assert.ok(all('fusionShop').includes(k), k));
  assert.ok(entryText(SHOP_TEXT.itemShop.takeo[0]).includes('右手') && entryText(SHOP_TEXT.fusionShop.takeo[0]).includes('左手') && entryText(SHOP_TEXT.diamondShop.takeo[0]).includes('奥'), '方角が建物の位置と合っている');
});
const REVEALS = new Function(`return (${islandSrc.slice(islandSrc.indexOf('= [', islandSrc.indexOf('const SHOP_REVEALS')) + 2, islandSrc.indexOf('let shopRevealWatchId')).trim().replace(/;\s*$/, '')});`)();
test('光の柱の位置は、島の建物の位置と同じ(どうぐや・ダイヤショップ・食材合成屋)', () => {
  const sc = read('js/island-scene.ts'), shop = read('js/island-shop.ts'), fus = read('js/island-fusion.ts');
  assert.ok(sc.includes('islandHouse.position.set(6.5, 0, -2.6)') && sc.includes('islandDiamondShop.position.set(0, 0, -6.6)') && fus.includes('FUSION_SHOP_POS = { x: -6.5, z: -2.6 }'));
  const by = Object.fromEntries(REVEALS.map(r => [r.id, r.pos]));
  assert.deepStrictEqual([by.itemShop.x, by.itemShop.z, by.diamondShop.x, by.diamondShop.z, by.fusionShop.x, by.fusionShop.z], [6.5, -2.6, 0, -6.6, -6.5, -2.6]);
});
/** 島を開いた直後の判定を、疑似の時計・疑似のセーブデータで再現する */
function runReveal({ unlockedNos, flags = {}, menuOpen = false }) {
  const queued = [], beams = [], shown = [];
  const storyFlags = Object.assign({}, flags);
  const STAGES = Array.from({ length: 13 }, (_, i) => ({ no: i + 1, unlocked: unlockedNos.includes(i + 1) }));
  const ctx = {
    storyFlags, STAGES, SHOP_REVEALS: REVEALS, islandOverlayOpen: true, openingCutscenePlaying: false,
    isIslandMenuOpen: () => menuOpen, shopRevealWatchId: null,
    setTimeout: (fn) => { queued.push(fn); return queued.length; }, clearTimeout: () => {},
    window: { spawnIslandShopBeam: (x, z, c) => beams.push({ x, z, c }) },
    isItemShopUnlocked: () => STAGES[2].unlocked, isDiamondShopUnlocked: () => STAGES[4].unlocked, isFusionShopUnlocked: () => STAGES[7].unlocked,
    getShopRevealLines: (id) => revealLines(id, !!storyFlags.seenTakeoCurseAftermath),
    showDialogueOnce: (flag, lines, cb) => { shown.push({ flag, name: lines[0].name }); storyFlags[flag] = true; if (cb) cb(); },
  };
  ctx.isShopRevealStale = (r) => loadActualFunction('js/island-stage.ts', 'isShopRevealStale', ctx).invoke(r);
  ctx.isShopUnlockedForReveal = (id) => loadActualFunction('js/island-stage.ts', 'isShopUnlockedForReveal', ctx).invoke(id);
  ctx.checkShopRevealEvents = () => loadActualFunction('js/island-stage.ts', 'checkShopRevealEvents', ctx).invoke();
  ctx.checkShopRevealEvents();
  for (let i = 0; i < queued.length && i < 20; i++) queued[i]();
  return { beams, shown, storyFlags, waiting: queued.length };
}
test('ステージ2クリア直後: どうぐやの柱が立ち、タケオが紹介する(1回だけ)', () => {
  const r = runReveal({ unlockedNos: [1, 2, 3] });
  assert.deepStrictEqual(r.shown.map(x => `${x.flag}:${x.name}`), ['seenShopReveal_itemShop:タケオ']);
  assert.strictEqual(r.beams.length, 1); assert.strictEqual(r.beams[0].x, 6.5);
  const again = runReveal({ unlockedNos: [1, 2, 3], flags: { seenShopReveal_itemShop: true } });
  assert.strictEqual(again.shown.length, 0); assert.strictEqual(again.beams.length, 0);
});
test('ステージ4クリア直後(タケオが島を離れた直後): ダイヤショップはスイートポテトが紹介する', () => {
  const r = runReveal({ unlockedNos: [1, 2, 3, 4, 5], flags: { seenShopReveal_itemShop: true, seenTakeoCurseAftermath: true } });
  assert.deepStrictEqual(r.shown.map(x => `${x.flag}:${x.name}`), ['seenShopReveal_diamondShop:スイートポテト']);
  assert.strictEqual(r.beams[0].z, -6.6);
});
test('ステージ7クリア直後: 食材合成屋もスイートポテト(既存の食材合成屋の説明と同じ話し手)', () => {
  const r = runReveal({ unlockedNos: [1, 2, 3, 4, 5, 6, 7, 8], flags: { seenShopReveal_itemShop: true, seenShopReveal_diamondShop: true, seenTakeoCurseAftermath: true } });
  assert.deepStrictEqual(r.shown.map(x => `${x.flag}:${x.name}`), ['seenShopReveal_fusionShop:スイートポテト']);
});
test('先まで進んでいる既存のセーブでは、店を前から知っているので出さず、黙って「見た」ことにする', () => {
  const r = runReveal({ unlockedNos: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], flags: { seenTakeoCurseAftermath: true } });
  assert.strictEqual(r.shown.length, 0); assert.strictEqual(r.beams.length, 0);
  assert.ok(r.storyFlags.seenShopReveal_itemShop && r.storyFlags.seenShopReveal_diamondShop && r.storyFlags.seenShopReveal_fusionShop);
  const visited = runReveal({ unlockedNos: [1, 2, 3, 4, 5, 6, 7, 8], flags: { seenFusionShopExplain: true, seenShopReveal_itemShop: true, seenShopReveal_diamondShop: true } });
  assert.strictEqual(visited.shown.length, 0, '食材合成屋の説明を見た人には出さない');
});
test('会話・メニューが開いている間は待つ(会話は同時に2つ流すと上書きされるため)。まだ解放前なら何もしない', () => {
  const r = runReveal({ unlockedNos: [1, 2, 3], menuOpen: true });
  assert.strictEqual(r.shown.length, 0); assert.strictEqual(r.beams.length, 0);
  assert.strictEqual(runReveal({ unlockedNos: [1, 2] }).waiting, 0);
  assert.ok(/checkStage4AftermathEvent\(\);\s*checkStage5AftermathEvent\(\);\s*checkStage9EndingEvent\(\);\s*checkShopRevealEvents\(\);/.test(islandSrc), '既存の後日談イベントの後に呼ぶ');
});


// ---------------------------------------------------------
console.log('\n--- ダイヤショップ・食材合成屋のUIを、どうぐやにそろえる ---');
const shopSrc = read('js/island-shop.ts'), fusionSrc = read('js/island-fusion.ts'), cssAll = read('css/style.css');
test('ダイヤショップ: どうぐやと同じ「タブ → 所持金 → 見出し(shop-section-title) → 行」。入るたびに「買う」タブから始まる', () => {
  const fn = shopSrc.slice(shopSrc.indexOf('function renderDiamondShopList()'), shopSrc.indexOf('function buyCatchInsurance()'));
  assert.ok(fn.includes('class="shop-tab-bar"') && fn.includes('btn-diamond-shop-tab-buy') && fn.includes('btn-diamond-shop-tab-quiz'));
  // 2026/12/09 変更(実機指摘): 所持ダイヤは小さい帯から、タブの上の大きな表示へ
  assert.ok(fn.includes('diamond-wallet-bar') && fn.includes('shop-item-row shop-section-title'));
  assert.ok(!fn.includes('shop-category-heading'), '古い見出し(青い線)は使わない');
  assert.ok(fn.includes('renderShopQuizRow()') && fn.includes("diamondShopTab = 'quiz'"));
  // 2026/12/09 変更(店の品揃えパワーアップ): 入店時に新入荷の判定(markShopAssortmentSeen)が
  // 間に入るため、隣接ではなく openDiamondShop の中にあることだけを見る
  const openFn = shopSrc.slice(shopSrc.indexOf('function openDiamondShop()'), shopSrc.indexOf('function openDiamondShop()') + 2000);
  assert.ok(openFn.includes("diamondShopTab = 'buy';") && openFn.includes('renderDiamondShopList();'), 'openDiamondShop で買うタブに戻す');
});
test('どうぐやの購入ボタン(renderPurchaseButton)を、他の店からも使えるよう window に公開している', () => {
  assert.ok(shopSrc.includes('window.renderPurchaseButton = renderPurchaseButton;'));
});
/** 食材合成屋の一覧を、疑似の画面・疑似のデータで組み立てて、出来上がったHTMLを返す */
function renderFusion({ coins, selected }) {
  const cands = ['ドーナツリング', 'いちごタルト姫', '抹茶ロール'].map((name, i) => ({ name, level: 5 + i, rarity: 2 }));
  const el = { innerHTML: '', querySelectorAll: () => [] };
  const ctx = {
    fusionShopUiReady: true, fusionShopListEl: el, getFusionCandidates: () => cands, fusionCandidates: [], FUSION_COST_COINS: 80,
    fusionSelectedA: selected >= 1 ? cands[0] : null, fusionSelectedB: selected >= 2 ? cands[1] : null,
    coins, diamonds: 0, getFighterIconUrl: () => 'icon.png', renderFusionSlotHtml: (f, label) => `<div class="fusion-slot">${label}:${f ? f.name : '-'}</div>`,
    document: { getElementById: () => null }, SFX: undefined, executeFusion: () => {},
  };
  ctx.window = { renderPurchaseButton: (...a) => loadActualFunction('js/island-shop.ts', 'renderPurchaseButton', ctx).invoke(...a) };
  loadActualFunction('js/island-fusion.ts', 'renderFusionShopList', ctx).invoke();
  return el.innerHTML;
}
test('食材合成屋: 並びは「所持コイン → 選んだ2体(A+B) → ごうせいするボタン → 仲間の一覧」。ボタンが一覧より先に見える', () => {
  const html = renderFusion({ coins: 500, selected: 2 });
  const at = (k) => html.indexOf(k);
  assert.ok(at('shop-wallet-note') >= 0 && at('shop-wallet-note') < at('fusion-slots-row'));
  assert.ok(at('fusion-slots-row') < at('btn-fusion-execute') && at('btn-fusion-execute') < at('class="fusion-grid"'));
  assert.ok(html.includes('所持コイン：<strong>500</strong>'));
});
test('食材合成屋: 2体そろうまではボタンは押せず「仲間を2体えらんでね」。そろって、コインが足りていれば料金つきで押せる', () => {
  const none = renderFusion({ coins: 500, selected: 1 });
  assert.ok(/id="btn-fusion-execute" disabled>仲間を2体えらんでね</.test(none));
  const ok = renderFusion({ coins: 500, selected: 2 });
  assert.ok(ok.includes('ごうせいする（80コイン）') && !/id="btn-fusion-execute"[^>]*disabled/.test(ok));
});
test('食材合成屋: コインが足りないときは、どうぐやと同じ「（コイン不足）」で押せない', () => {
  const html = renderFusion({ coins: 10, selected: 2 });
  assert.ok(html.includes('（コイン不足）') && /id="btn-fusion-execute"[^>]*disabled/.test(html));
});
test('食材合成屋: 説明が間延びして見えなくなっていた原因(縦並びにした1枚の行)と、文字化けしやすい丸数字を使わない', () => {
  const fn = fusionSrc.slice(fusionSrc.indexOf('function renderFusionShopList()'), fusionSrc.indexOf('function consumeFighterForFusion'));
  assert.ok(!fn.includes('flex-direction:column') && !fn.includes('fusion-shop-summary'));
  assert.ok(!/[①②③]/.test(fn));
});
test('食材合成屋のパネルは、スロット・ボタン・一覧が入る高さがある(以前は30〜46vhで、ボタンが画面外に出ていた)', () => {
  const m = cssAll.match(/#fusion-shop-list-panel \{ max-height: min\((\d+)vh, (\d+)px\); \}/);
  assert.ok(m && parseInt(m[1]) >= 50 && parseInt(m[2]) >= 480);
});


test('祭壇では、アーチ全体が見えるようカメラを引く(1.4倍以上)。開始位置はアーチの中心(z=7)のすぐ奥。明るさは白飛びライン1.4以内', () => {
  const m = read('js/main.ts').match(/currentMapMode === 'altar'\) \? ([0-9.]+) : 1;/);
  assert.ok(m && parseFloat(m[1]) >= 1.4, '祭壇のカメラの引き');
  assert.ok(/player\.position\.set\(0, 0, 5\);/.test(s10src));
  const lights = s10src.slice(s10src.indexOf('function setAltarAtmosphere()'), s10src.indexOf('function setExArenaAtmosphere()'));
  const h = parseFloat(lights.match(/hemi\.intensity = ([0-9.]+);/)[1]), u = parseFloat(lights.match(/sun\.intensity\s*=\s*([0-9.]+);/)[1]);
  assert.ok(h >= 0.85 && h + u <= 1.4, `祭壇の明るさ ${h}+${u}`);
});
test('鍵をあけた瞬間の光の輪: 解放処理から呼ばれ、毎フレームの更新で進んで、終わったらシーンから片付ける(メモリを残さない)', () => {
  assert.ok(/refreshAltarGateVisual\(exIdx\);\s*playAltarGateUnlockEffect\(exIdx\);/.test(s10src));
  const fn = s10src.slice(s10src.indexOf('function animateAltarGates()'), s10src.indexOf('/** 鳥居1本を'));
  assert.ok(fn.includes('altarUnlockEffects.splice(i, 1)') && fn.includes('scene.remove(e.mesh)') && fn.includes('geometry.dispose()') && fn.includes('material.dispose()'));
  assert.ok(s10src.includes('g.userData.beam = beam;') && fn.includes('ud.beam.material.opacity'));
});


test('光の輪が残るバグ: 鍵をあけた直後にアリーナへ入っても、祭壇を作り直しても、輪は片付く(実際に動かして見つけた不具合)', () => {
  const removed = [], disposed = [];
  const effects = [1, 2, 3].map(i => ({ mesh: { geometry: { dispose: () => disposed.push('g' + i) }, material: { dispose: () => disposed.push('m' + i) }, id: i } }));
  const ctx = { altarUnlockEffects: effects, scene: { remove: (m) => removed.push(m.id) } };
  loadActualFunction('js/maze-stage10.ts', 'clearAltarUnlockEffects', ctx).invoke();
  assert.strictEqual(effects.length, 0); assert.strictEqual(removed.length, 3); assert.strictEqual(disposed.length, 6);
  const enter = s10src.slice(s10src.indexOf('function enterExArena('), s10src.indexOf('function enterExArena(') + 400);
  assert.ok(enter.includes('clearAltarUnlockEffects();'));
  assert.ok(/function setupStage10\(\) \{\s*clearAltarUnlockEffects\(\);/.test(s10src));
});


test('エラー画面: ブラウザの無害な通知「ResizeObserver loop…」では出さない(実際に動かして見つけた)。本物の実行時エラーは今までどおり出す', () => {
  const m = read('js/main.ts');
  const listener = m.slice(m.indexOf("window.addEventListener('error'"), m.indexOf("window.addEventListener('unhandledrejection'"));
  assert.ok(/if \(\/ResizeObserver loop\/i\.test\(e\.message \|\| ''\)\) return;/.test(listener));
  assert.ok(listener.indexOf('ResizeObserver loop') < listener.indexOf('showErrorRecovery(e.message'), '無視の判定が先');
  const re = /ResizeObserver loop/i;
  assert.ok(re.test('ResizeObserver loop completed with undelivered notifications.') && re.test('ResizeObserver loop limit exceeded'));
  assert.ok(!re.test("Cannot read properties of undefined (reading 'x')"));
});

console.log(`\n=====================================\nTotal: ${passed + failed}, Passed: ${passed}, Failed: ${failed}\n=====================================\n`);
process.exit(failed ? 1 : 0);
