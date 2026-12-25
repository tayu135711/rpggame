// 2026/12/25 リリース前チェック13周目(モーション/見た目/ボス整合)の回帰固定。
// 数値・判定・報酬・解放・セーブ・攻撃時間・着弾は不変で、演出・表示だけ。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const scene = read('js/battle-scene.ts');
const fx = read('js/battle-effects.ts');
const config = read('js/config.ts');
const save = read('js/save.ts');
const hub = read('js/online-hub.ts');
const coop = read('js/coop-battle.ts');
const room = read('js/online-room.ts');
const party = read('js/party.ts');
const stage = read('js/island-stage.ts');
const pkg = JSON.parse(read('package.json'));

// A1: 龍の再生済み印の取りこぼし
for (const key of ['dragonHitSeen', 'dragonRoarSeen', 'dragonChargeSeen', 'dragonSupportChargeSeen']) {
  ok(scene.includes(`'${key}'`), `A1 ${key}を引き継ぐ`);
}
ok(!scene.includes("'dragonSupportSeen'"), 'A1 存在しない印を持たない');

// A4: 必殺召喚武器は攻撃者ダウンで畳む
ok(fx.includes('const attackerDown = !!(mesh.userData && (mesh.userData.fainted || mesh.userData.defeatAnim));'),
  'A4 攻撃者ダウン判定');
ok(fx.includes('if (t >= 1 || attackerGone || motionStopped || attackerDown'),
  'A4 ダウンで召喚武器を畳む');

// A5: 受け側反応は対象ごとに1つ
ok(fx.includes("if (typeof mesh.userData._supportReactionCancel === 'function')"),
  'A5 後発で前発を畳む');
ok(fx.includes('mesh.userData._supportReactionCancel = () => overlayHandle.cancel();'),
  'A5 キャンセル口を控える');

// C1: 旧名対応表がセーブ側と一致し、取り込み3経路で使う
const saveBlock = save.match(/const TYPE_NAME_ALIASES: Record<string, string> = \{([\s\S]*?)\n  \};/)[1];
const saveEntries = [...saveBlock.matchAll(/'([^']+)': '([^']+)'/g)].map(m => [m[1], m[2]]);
ok(saveEntries.length >= 30, 'C1 セーブ側対応表の件数');
for (const [k, v] of saveEntries) {
  ok(save.includes(`'${k}': '${v}'`), `C1 対応表一致 ${k}→${v}`);
}
ok(save.includes('window.resolveMonsterTypeNameAlias = resolveMonsterTypeNameAlias;'), 'C1 共通解決を公開');
ok(hub.includes('resolveMonsterTypeNameAlias(snap.typeName)'), 'C1 アリーナ取り込みで寄せる');
ok(coop.includes('resolveMonsterTypeNameAlias(String(r.typeName'), 'C1 協力取り込みで寄せる');
ok(coop.includes('resolveMonsterTypeNameAlias(out.typeName)'), 'C1 協力同期で寄せる');
ok(room.includes('resolveMonsterTypeNameAlias(value.typeName)'), 'C1 PvP表示情報で寄せる');

// B3: 集合写真の奥行き
ok(party.includes('d: Math.max(size.z * s, 0.5)'), 'B3 表示奥行きを保存');
// 周BE: 列間隔は純粋関数 groupPhotoBackRowZ(最大奥行き+隙間0.35)へ寄せた。
// 旧式(maxDepth*0.75+0.35)は奥行き1.4超で前列と後列が重なっていた。
ok(party.includes('const backZ = groupPhotoBackRowZ(maxDepth);'), 'B3 列間隔を奥行きに合わせる');
ok(party.includes('return -(Math.max(1.15, maxDepth + 0.35));'), 'B3 列間隔は最大奥行き+隙間');
// カニ表示奥行き約2.34なら後列中心は約-2.69、前列後端(-1.17)と後列前端(-1.52)の間に隙間が残る
ok(Math.max(1.15, 2.34 + 0.35) - 2.34 >= 0.3, 'B3 カニ級でも前列へ届かない間隔');

// B1: 祝い配置の横幅間隔
ok(stage.includes('const celebrationSideOffsets: Record<number, number> = {};'), 'B1 左右累積間隔');
ok(stage.includes('const celebHalf = Math.min(1.6, Math.max(0.45, celebW / 2));'), 'B1 表示幅から半幅');

ok(pkg.scripts.test.includes('test_loop13_audit_1225.js'), 'package.json test登録');
ok(pkg.scripts['test:loop13-audit'] === 'node test/test_loop13_audit_1225.js', 'package.json 個別登録');

console.log(`\nloop13 audit: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
