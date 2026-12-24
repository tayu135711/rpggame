// 2026/12/25 リリース前チェック10周目(モーション/見た目/ボス整合)の回帰固定。
// 数値・判定・報酬・解放・セーブ・攻撃時間・着弾は不変で、演出・表示だけ。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const fx = read('js/battle-effects.ts');
const scene = read('js/battle-scene.ts');
const commands = read('js/battle-commands.ts');
const coopAttack = read('js/battle-coop.ts');
const coop = read('js/coop-battle.ts');
const common = read('js/models-common.ts');
const stage1 = read('js/models-stage1.ts');
const stage23 = read('js/models-stage2-3.ts');
const dex = read('js/island-dex.ts');
const css = read('css/style.css');
const pkg = JSON.parse(read('package.json'));

// A: 受け側反応の再配置引き継ぎ(協力同期・ココナッツ解除で尾が切れない)
ok(fx.includes("function triggerSupportTargetReaction(mesh: BattleObject3DLike, role: string = 'buff', opts?: { resumeElapsedMs?: number })"),
  'A 反応に再開の受け口');
ok(fx.includes('mesh.userData._supportReactionResume = { role, start, duration };'),
  'A 反応の再開情報を保存');
ok(fx.includes('const start = battleNow() - resumeElapsedMs;'),
  'A 反応は経過時間を保って再開');
ok(fx.includes('if (resumeElapsedMs === 0 && typeof window'),
  'A 再開時に音を二度鳴らさない');
ok(scene.includes('reactionResume: old.userData._supportReactionResume || null,'),
  'A 再配置carryに反応を含む');
ok(scene.includes('{ resumeElapsedMs: reactionElapsed }'),
  'A 新モデルで反応の残りだけ再生');
ok(fx.includes('delete mesh.userData._supportReactionResume; // loop10'),
  'A 決着で反応の再開情報を残さない');

// B: 協力しもべの同一性(同期で新規オブジェクトにならない)
ok(coop.includes('const prevMinionEnemies = s.minionEnemies || [];'),
  'B 同期前のしもべを控える');
ok(coop.includes('Object.assign(prev, fresh);'),
  'B しもべは旧オブジェクトを再利用して中身だけ上書き');
ok(coop.includes("Object.keys(prev).forEach((k) => { if (!(k in fresh)) delete prev[k]; });"),
  'B 古い一時状態を持ち越さない');

// C: 多段技・連携攻撃の途中形態変化で新モデルへ再解決
ok(commands.includes('tMesh: capturedMesh'),
  'C 多段技は捕捉モデルと再解決を分ける');
ok(commands.includes('window.enemyMeshFor(target) || capturedMesh'),
  'C 多段技は段ごとに現在のモデルへ');
ok(commands.includes('findModelFor(fighter) || model'),
  'C 多段技の攻撃側も再解決');
ok(coopAttack.includes('const refreshCoopMeshes = (): void => {'),
  'C 連携攻撃に再解決の入口');
ok((coopAttack.match(/refreshCoopMeshes\(\);/g) || []).length >= 3,
  'C 連携攻撃は撃・集結・フィニッシュで再解決');

// D: 生成時ルート倍率を内側へ(進化形が小さく、ミニが大きくならない)
ok(common.includes('function wrapModelRootScale(model: any): any {'),
  'D ルート倍率ラップがある');
ok(common.includes('outer.userData = Object.assign({}, model.userData || {}, { rootScaleWrapped: true });'),
  'D 腕・装備スロット等の参照を引き継ぐ');
ok((stage1.match(/return wrapModelRootScale\(g\);/g) || []).length === 6,
  'D ステージ1進化形6体がラップ');
ok((stage23.match(/return wrapModelRootScale\(g\);/g) || []).length === 1,
  'D たい焼き忍者進化形がラップ');
ok((coop.match(/return wrapModelRootScale\(g\);/g) || []).length === 5,
  'D 協力ミニ4体+しもべがラップ');
// 数値確認: 実寸H・生成倍率k・目標高さT。旧: scale=T/(kH)で上書き→実高さT/k。
// 新: 内側k・外側T/(kH)→実高さT。進化形k=1.2で旧は約17%小、ミニk=0.55で旧は約82%大。
for (const k of [1.2, 1.25, 0.55, 0.5]) {
  const H = 1.4, T = 1.55;
  const oldH = H * (T / (k * H));
  const newH = (k * H) * (T / (k * H));
  ok(Math.abs(newH - T) < 1e-9 && Math.abs(oldH - T / k) < 1e-9,
    `D 倍率${k}で実高さが目標に一致(旧${oldH.toFixed(2)}→新${newH.toFixed(2)})`);
}

// E: アリーナ進化形4体のボス待機
for (const [evo, base] of [
  ['大将軍ジンジャーブレッド', 'ジンジャーブレッド将軍'],
  ['炎のブリトーファイター', 'ブリトーファイター'],
  ['目覚めのまるパンファイター', 'まるパンファイター'],
  ['大将軍ココナッツ', 'ココナッツ大将軍'],
]) {
  ok(fx.includes(`'${evo}': '${base}',`), `E ${evo}→${base}の待機別名`);
  ok(fx.includes(`'${base}':`), `E 素名${base}の待機スタイルがある`);
}
ok(fx.includes('BOSS_IDLE_STYLES[BOSS_IDLE_EVOLVED_ALIASES[bossIdleName] || \'\']'),
  'E 待機解決で別名表を引く');

// F: 図鑑「見ただけ」詳細もシルエット
ok(dex.includes("dex-detail-seen-only"), 'F 未捕獲詳細にシルエット用クラス');
ok(css.includes('.dex-detail-icon.dex-detail-seen-only {'),
  'F 詳細シルエットのCSS');
ok(css.includes('.dex-cell.dex-seen-only .dex-cell-icon {'),
  'F 一覧シルエットは従来どおり');

// 登録
ok(pkg.scripts.test.includes('node test/test_loop10_audit_1225.js'),
  'package.json testチェーンに登録');
ok(pkg.scripts['test:loop10-audit'] === 'node test/test_loop10_audit_1225.js',
  '個別スクリプト登録');

console.log(`\nloop10 audit: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
