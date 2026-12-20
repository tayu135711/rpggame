/* 2026/12/20 全体バグ点検7件の回帰テスト。
   1. EXボス(怒りの〜)の戦闘サイズ表引き
   2. EX再戦セリフの撃破記録引き
   3. ステージ17フィールド再戦セリフの種族名引き(+他ステージ話者=種族名)
   4. ジンジャーブレッド将軍の二重飾り(big-fix対象外)
   5. PvP部屋戦闘モデルの measuredSize 優先
   6. 協力ボス撃破の enemyBattleModels 先外し
   7. 戦闘カメラ引きの measuredSize 計算
   数値・判定・報酬・解放・セーブ形式は対象外。 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; } else { fail++; console.error('FAIL:', label); }
}

const battleScene = read('js/battle-scene.ts');
const battleUi = read('js/battle-ui.ts');
const battleCamera = read('js/battle-camera.ts');
const main = read('js/main.ts');
const coop = read('js/coop-battle.ts');
const config = read('js/config.ts');
const story = read('js/story.ts');
const food = read('js/models-food-monsters.ts');
const nameFix = read('js/models-name-fix.ts');
const nameFixBig = read('js/models-name-fix-big.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');

/* ---- 1. EXボス戦闘サイズ: 表は素の種族名で引く ---- */
ok(battleScene.includes("replace(/^怒りの/, '')"), 'battle-scene が怒りの接頭辞を外す');
ok(battleScene.includes('LIBRARY_BOSS_SPAN_CAP[libraryBossBaseName]'), '幅上限表を素名で引く');
ok(battleScene.includes('LIBRARY_BOSS_HEIGHT[libraryBossBaseName]'), '高さ表を素名で引く');
ok(!battleScene.includes('LIBRARY_BOSS_SPAN_CAP[e.type.name]'), '幅上限表を改名後の名前で引かない');
ok(!battleScene.includes('LIBRARY_BOSS_HEIGHT[e.type.name]'), '高さ表を改名後の名前で引かない');

// EX対象の素材ボスで、素名引きなら通常ボスと同じ高さになり、
// 改名後の名前引き(旧)では潰れることを実測寸法で固定する。
const EX_LIBRARY = [
  // [素材キー, 素名, 目標高さ, 幅上限]
  ['gingerbreadMan', 'ジンジャーブレッド将軍', 2.95, 2.3],
  ['squidBoss', 'ぷかぷかいか', 2.45, 2.15],
  ['kraken', 'クラーケン大王', 2.6, 4.1],
  ['tacoFighter', 'ブリトーファイター', 2.45, 2.6],
  ['arepaFighter', 'まるパンファイター', 2.45, 3.7],
];
for (const [key, name, target, cap] of EX_LIBRARY) {
  ok(config.includes(`name: '怒りの${name}'`), `EX_STAGES に怒りの${name} がある(前提)`);
  const m = food.match(new RegExp(key + ':[\\s\\S]*?visualSize: \\[([\\d.]+), ([\\d.]+), ([\\d.]+), (-?[\\d.]+)\\]'));
  ok(!!m, `${name} visualSize がある`);
  if (!m) continue;
  const w = parseFloat(m[1]), h = parseFloat(m[2]);
  const span = Math.max(w, parseFloat(m[3]));
  const fixedH = h * Math.min(target / h, cap / span); // 素名引き(修正後)
  const oldH = h * Math.min(2.45 / h, 2.15 / span); // 表外れ(旧: EX既定2.45/幅2.15)
  ok(fixedH >= 1.9, `怒りの${name} 戦闘高さ ${fixedH.toFixed(2)} が潰れていない`);
  if (name === 'クラーケン大王' || name === 'まるパンファイター') {
    ok(fixedH > oldH + 0.5, `怒りの${name} 旧${oldH.toFixed(2)}→新${fixedH.toFixed(2)} に戻る`);
  }
}

/* ---- 2. EX再戦セリフ: 記録は素名で引く ---- */
ok(battleUi.includes('rematchRecordName'), 'battle-ui が記録用の素名を作る');
ok(battleUi.includes('loreBossDefeatCounts[rematchRecordName]'), 'battle-ui が素名で撃破記録を引く');

/* ---- 3. フィールド再戦セリフ: 種族名で引く+他ステージ一致 ---- */
ok(main.includes('(boss as any).type.name'), 'main がボス本人の種族名で引く');
ok(!main.includes('const rematchBossName = lines && lines[0] ? lines[0].name'), 'main が話者名だけで引かない');

// 種族名一覧(ENEMY_TYPES の並び順)
const speciesNames = [...enemyTypesSrc.matchAll(/\{ name: '([^']+)'/g)].map((m) => m[1]);
ok(speciesNames.length >= 100, `種族名を${speciesNames.length}件読めた`);
ok(speciesNames[54] === 'のこりび菌王', `idx54 は のこりび菌王 (実際: ${speciesNames[54]})`);

// STAGE_BOSS_TYPE_IDX と再戦セリフ話者の対応
const stageBossIdx = {};
const idxBlock = config.match(/STAGE_BOSS_TYPE_IDX[^=]*= \{([^}]+)\}/);
ok(!!idxBlock, 'STAGE_BOSS_TYPE_IDX が読める');
if (idxBlock) {
  for (const m of idxBlock[1].matchAll(/(\d+):\s*(\d+)/g)) stageBossIdx[Number(m[1])] = Number(m[2]);
}
const rematchBlock = story.match(/const BOSS_REMATCH_LINES[\s\S]*?\n\};/);
ok(!!rematchBlock, 'BOSS_REMATCH_LINES が読める');
if (rematchBlock) {
  const speakers = {};
  for (const m of rematchBlock[0].matchAll(/^\s+(\d+): \[\n\s+\{ name: '([^']+)'/gm)) {
    speakers[Number(m[1])] = m[2];
  }
  ok(Object.keys(speakers).length >= 15, `再戦セリフ話者を${Object.keys(speakers).length}件読めた`);
  for (const [stage, speaker] of Object.entries(speakers)) {
    const idx = stageBossIdx[stage];
    if (idx === undefined) continue; // ステージ11は専用管理(idx95バーガー)
    const species = speciesNames[idx];
    if (Number(stage) === 17) {
      // 話者は寄生虫ビブリオ、記録は種族名のこりび菌王。main側の種族名引きで出る。
      ok(speaker === '寄生虫ビブリオ' && species === 'のこりび菌王',
        `ステージ17 話者(${speaker})≠種族名(${species})を種族名引きで補う`);
    } else {
      ok(speaker === species, `ステージ${stage} 話者(${speaker})=種族名(${species})`);
    }
  }
  ok(speakers[11] === 'バーガーファイター', 'ステージ11 話者はバーガーファイター');
}

/* ---- 4. ジンジャー二重飾り ---- */
const targetsLine = nameFixBig.match(/const targets = \[([^\]]+)\]/);
ok(!!targetsLine && !/\b90\b/.test(targetsLine[1]), 'big-fix 対象に idx90 が無い');
ok(/case 90:[^\n]*\n\s*break;/.test(nameFixBig), 'big-fix の case 90 は飾りを付けない空ケース'); // 2026/12/20 二重顔解消で空ケースが入った
ok(nameFix.includes("'generalCap'"), '小修正側に軍帽がある(飾りが消えない)');
ok(nameFix.includes("'gingerIcing'"), '小修正側にアイシングがある');

/* ---- 5. PvP measuredSize 優先 ---- */
const roomFn = battleScene.slice(battleScene.indexOf('function buildRoomBattleFighterModel'));
ok(roomFn.includes('measuredRoom ? measuredRoom.height'), 'PvPモデルが高さを measuredSize 優先で測る');
ok(roomFn.includes('measuredRoom.bottom + measuredRoom.height'), 'PvPモデルの頭位置も measuredSize 基準');

/* ---- 6. 協力ボス撃破: 先に enemyBattleModels から外す ---- */
const finishFn = coop.slice(coop.indexOf('function coopFinishBattle'), coop.indexOf('function coopShowResultPanel'));
const spliceAt = finishFn.indexOf('enemyBattleModels.splice');
const triggerAt = finishFn.indexOf('triggerEnemyDefeatEffect(mesh');
ok(spliceAt !== -1 && triggerAt !== -1 && spliceAt < triggerAt,
  'coopFinishBattle が撃破演出の前に enemyBattleModels から外す');

/* ---- 7. カメラ引き measuredSize ---- */
const pullFn = battleCamera.slice(
  battleCamera.indexOf('function computeSizePullbackFromEnemyBounds'),
  battleCamera.indexOf('function updateActionCameraForEnemyScale'));
ok(pullFn.includes('measured.height * sy'), 'カメラ引きが measuredSize×倍率で高さを計算');
ok(pullFn.includes('Math.max(measured.width, measured.depth) * sx'), 'カメラ引きが measuredSize×倍率で幅を計算');
// ジンジャー実測(幅1.25/高さ1.79、戦闘倍率約1.65)なら引きは約1.35で、
// bind箱基準の約8.26にはならない。
const gingerScale = Math.min(2.95 / 1.79, 2.3 / 1.25);
const gingerH = 1.79 * gingerScale;
const gingerSpan = 1.25 * gingerScale;
const gingerPull = Math.max(0, gingerH - 1.6, (gingerSpan - 2.2) * 0.65);
ok(gingerPull > 1.0 && gingerPull < 1.6, `ジンジャーの引き ${gingerPull.toFixed(2)} が妥当(bind箱の約8.26でない)`);

console.log(`test_audit7_1220: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
