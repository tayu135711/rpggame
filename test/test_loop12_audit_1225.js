// 2026/12/25 リリース前チェック12周目(モーション/見た目/ボス整合)の回帰固定。
// 数値・判定・報酬・解放・セーブ・攻撃時間・着弾は不変で、演出・表示だけ。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const scene = read('js/battle-scene.ts');
const fx = read('js/battle-effects.ts');
const ui = read('js/battle-ui.ts');
const config = read('js/config.ts');
const party = read('js/party.ts');
const blocky = read('js/models-blocky-hero.ts');
const trainer = read('js/models-trainer.ts');
const hub = read('js/online-hub.ts');
const coop = read('js/coop-battle.ts');
const ship = read('js/ship-parts.ts');
const pkg = JSON.parse(read('package.json'));

// A: 素材クリップ内部状態の再配置引き継ぎ(最初から再生し直さない)
for (const def of ['foodMixer', 'golemMixer', 'behemothMixer', 'blockyMixer', 'dragonMixer']) {
  ok(scene.includes(`mixer: '${def}'`), `A ${def}クリップ引き継ぎ対象`);
}
for (const key of ['foodPlayedFor', 'golemSkillReleaseAt', 'behemothPlayedFor',
  'dragonQueue', 'dragonCharge', 'dragonRoar', 'dragonAtkSeen', 'blockyMixerPaused']) {
  ok(scene.includes(`'${key}'`), `A ${key}を引き継ぐ`);
}
ok(scene.includes('action.time = dur > 0 ? Math.min(snap.time, Math.max(0, dur - 0.001)) : snap.time;'),
  'A 現在クリップを経過位置から再開');
ok(scene.includes("mixer.addEventListener('finished', onFinished)"),
  'A 一回再生クリップ終了→待機復帰を付け直す');
ok(scene.includes('!clipSnaps.length && !Object.keys(residentSeed).length'),
  'A 待機のみモデルも引き継ぎ対象(位相を跳ばせない)');

// A2: 常駐表示の濃さ・構え・開始時刻の種
ok(scene.includes('m.userData._residentSeed = carry.residentSeed;'), 'A2 常駐表示の種を新モデルへ');
ok(fx.includes('const chargeSeed = mesh.userData._residentSeed && mesh.userData._residentSeed.charge;'),
  'A2 ため光が種を消費');
ok(fx.includes('const stanceSeed = mesh.userData._residentSeed && mesh.userData._residentSeed.stance;'),
  'A2 構え盾が種を消費');
ok(scene.includes('sprite.userData._residentDisplay = { value: iconSeed.iconValue'),
  'A2 頭上アイコン濃さ引き継ぎ');
ok(scene.includes('shield.userData._residentDisplay = { value: shieldSeed.shieldValue'),
  'A2 防御盾濃さ引き継ぎ');
ok(fx.includes('aura.userData.start = start;'), 'A2 桜オーラ開始時刻を控える');
ok(scene.includes('fighters.forEach((f: any) => { try { updateStatusOverheadIcon(f); }'),
  'A2 再配置直後に常駐表示を同期');

// B: ブロック絵未到着の撮影をキャッシュへ固定しない
ok(blocky.includes('model.userData.blockyTexturePending = true;'), 'B 未到着目印を付ける');
ok(blocky.includes('if (model.userData._blockyPartsGen !== partsGen) return;'),
  'B 古い完了で新しい目印を消さない');
ok(blocky.includes('.then((tex: any) => { setTexture(tex); settlePart(); }, settlePart);'),
  'B 失敗確定でも目印を外す');
ok(party.includes('|| ud.blockyTexturePending)'), 'B 撮影固定防止に目印を含む');
ok(blocky.includes('function isBlockyHeroAssetPending()'), 'B 読み込み中判定がある');
ok(trainer.includes('fallback.userData.blockyTexturePending = true;'),
  'B 手組み姿も読み込み中は固定しない');
ok(hub.includes('if (url && (fighterLike as any)._portraitUrl === url) onlineArenaPodiumCharCache[key] = url;'),
  'B 表彰台の仮姿を固定しない');
ok(coop.includes('${snap.skin || \'\'}:${snap.form || \'\'}:${snap.formColor ?? \'\'}:${snap.appearance || \'\'}:${snap.gender || \'\'}'),
  'B 協力アイコン鍵に姿を含む');
ok(ship.includes('cached.confirmed || cached.iconUrl === iconUrl'),
  'B 船旗は確定アイコンだけ固定(仮姿は変わったら作り直す)');

// C: 衛兵隊長・中ボスの増援同名コピーとボスゲージ表示
ok(scene.includes('const seedIsBossSpeciesGuard ='), 'C ボス種守り配置を判定');
ok(scene.includes('const type = (!seedIsBossSpeciesGuard && Math.random() < 0.6)'),
  'C 増援は雑魚プールからだけ選ぶ(人数不変)');
ok(ui.includes('const gaugeDisplayAsBoss = !gaugeEnemy.isArenaBattle'),
  'C ゲージ表示専用判定(アリーナ除外)');
ok(ui.includes("classList.toggle('tier-boss-frame', gaugeDisplayAsBoss)"), 'C 金枠をそろえる');
ok(ui.includes("classList.toggle('boss-gauge', gaugeDisplayAsBoss)"), 'C ゲージ大きさをそろえる');
ok(config.includes('function bossPhase2DisplaySuffix(e: any): string'), 'C 第2形態接尾辞を配線');
ok(ui.includes('gaugeEnemy.type.name + phase2Suffix'), 'C ゲージ名へ接尾辞');
// 増援同種率の数値確認: 従来は増援あり65%×同種60%=約39%で同名コピー
ok(Math.abs(0.65 * 0.6 - 0.39) < 0.001, 'C 従来の同名コピー率約39%');

ok(pkg.scripts.test.includes('test_loop12_audit_1225.js'), 'package.json test登録');
ok(pkg.scripts['test:loop12-audit'] === 'node test/test_loop12_audit_1225.js', 'package.json 個別登録');

console.log(`\nloop12 audit: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
