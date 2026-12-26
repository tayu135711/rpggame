/*
  戦闘まわりの修正テスト (2026/10/20 追加)
   ・効果音: 呼び出しているのに本体が無い(=無音になる死んだコード)が無い / 攻撃・会心・属性・フォークの音が定義されている
   ・勝利ポーズ: 全員がカメラへ振り返り、跳ねて腕を上げ、最後は元へ戻る(細かく震えない)
   ・ボス撃破後: 勝利リザルト(レベルアップ画面)を閉じてから島へ戻る / 結果表示中は会話を始めない
   ・タケオ: ストーリー上いない時には戦闘に参戦しない
   ・魔法のフォーク: カメラを動かす演出(ため→追跡→命中→戻り)で、ダメージ表示は命中の瞬間
   ・ロックオン: 敵の大きさに合わせ、総攻撃中も赤色で表示する
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const files = fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.ts'));
const allSrc = files.map(f => [f, read('js/' + f)]);

/* ---- 効果音 ---- */
console.log('\n[audio] 効果音: 呼んでいるのに本体が無い、を無くす');
const audio = read('js/audio.ts');
const sfxStart = audio.indexOf('const SFX');
let depth = 0, i = audio.indexOf('{', sfxStart), j = i;
for (; j < audio.length; j++) { if (audio[j] === '{') depth++; else if (audio[j] === '}') { depth--; if (depth === 0) break; } }
const sfxBody = audio.slice(i + 1, j);
const defined = new Set([...sfxBody.matchAll(/^  ([A-Za-z0-9_]+)\s*\(/gm)].map(m => m[1]));
const used = new Map();
for (const [f, src] of allSrc) {
  if (f === 'audio.ts') continue;
  for (const m of src.matchAll(/SFX(?:\?)?\.([A-Za-z0-9_]+)/g)) { if (!used.has(m[1])) used.set(m[1], f); }
  for (const m of src.matchAll(/SFX\[['"]([A-Za-z0-9_]+)['"]\]/g)) { if (!used.has(m[1])) used.set(m[1], f); }
  for (const m of src.matchAll(/(?:coopSfx|coopElementSfx)\(\s*['"]([A-Za-z0-9_]+)['"]/g)) { if (!used.has(m[1])) used.set(m[1], f); }
}
const missing = [...used.keys()].filter(k => !defined.has(k));
check('コード中で呼ばれている効果音は、すべて audio.ts に本体がある', missing.length === 0, '本体が無い: ' + missing.map(k => `${k}(${used.get(k)})`).join(', '));
['attack', 'critHit', 'elementCast', 'forkCharge', 'forkThrow', 'forkHit', 'pickup', 'select', 'warp'].forEach(k => check(`効果音 ${k} が定義されている`, defined.has(k)));
const eff = read('js/battle-effects.ts');
check('攻撃の振りで SFX.attack が鳴る(連携攻撃・フォーク中は重ねない)', /SFX\.attack\(a\.type\)/.test(eff) && /battleCinematic && window\.battleCinematic\.active/.test(eff));
check('技の属性ごとの音(elementCast)が、技のエフェクトで鳴る', /SFX\.elementCast\(element\)/.test(eff));
// 2026/12/09 修正(バグ漏れ点検): 突撃の打撃音は triggerHitReaction、会心音は
// showDamagePopup 経由で鳴る。以前は coopSfx('hit'/'critHit') を重ねて二重に鳴っていたため、
// 重ね鳴らしが無いこともあわせて固定する(風切り音 thrust は突撃ごとに残る)。
// 2026/12/11 音の仕上げ: 突撃の風切り音は刀音(thrust)ではなく体の風切り音(normal)にそろえた
check('総攻撃: 突撃ごとの風切り音と、会心の音がある', /SFX\.attack\('normal'\)/.test(read('js/battle-coop.ts')) && /triggerHitReaction\(tMesh, \{ big: false, damage: row\.dmg, critical: row\.crit/.test(read('js/battle-coop.ts')) && !/coopSfx\(row\.crit \? 'critHit' : 'hit'\)/.test(read('js/battle-coop.ts')));

/* ---- 勝利ポーズ ---- */
console.log('\n[victory] 勝利ポーズ');
const a = eff.indexOf('const VICTORY_POSE_MS'), b = eff.indexOf('/** 勝利ポーズ中の味方1体に、姿勢を反映する */');
const vctx = {}; vm.createContext(vctx);
vm.runInContext(transformSync('v.ts', eff.slice(a, b)).code + '\nthis.api={computeVictoryPose,VICTORY_POSE_MS,VICTORY_POSE_STAGGER_MS};', vctx);
const V = vctx.api;
const TAU = Math.PI * 2;
const norm = (r) => ((r % TAU) + TAU) % TAU;
const p0 = V.computeVictoryPose(0, 0), pEnd = V.computeVictoryPose(V.VICTORY_POSE_MS, 0), pMid = V.computeVictoryPose(700, 0);
check('始まりは敵のほう(カメラに背中)を向いている', Math.abs(norm(p0.rotY) - Math.PI) < 1e-9 && p0.arm === 0 && p0.y === 0);
check('振り返ったあとはカメラのほうを向く(どちら回りでも)', [0, 1].every(i => { const r = norm(V.computeVictoryPose(400, i).rotY); return r < 1e-6 || Math.abs(r - TAU) < 1e-6; }));
check('回る向きが、味方ごとに交互になる', Math.sign(V.computeVictoryPose(100, 0).rotY - Math.PI) !== Math.sign(V.computeVictoryPose(100, 1).rotY - Math.PI));
check('ジャンプ中は両腕が上がり、体が浮く', pMid.arm > 0.99 && V.computeVictoryPose(530, 0).y > 0.3);
check('終わりは腕が下り、地面に戻る', pEnd.arm < 1e-9 && pEnd.y === 0);
let maxY = 0, rev = 0, prev = null, pv = 0;
for (let t = 0; t <= V.VICTORY_POSE_MS; t += 1000 / 60) {
  const y = V.computeVictoryPose(t, 0).y; maxY = Math.max(maxY, y);
  if (prev !== null) { const d = y - prev; if (Math.abs(d) > 1e-5) { if (pv && Math.sign(d) !== Math.sign(pv)) rev++; pv = d; } }
  prev = y;
}
check(`ジャンプは2回で、細かく震えない (上下の向きの反転 ${rev}回 / 上限6) 高さ最大 ${maxY.toFixed(2)}`, rev <= 6 && maxY > 0.3 && maxY < 0.8);
const ui = read('js/battle-ui.ts');
const commands = read('js/battle-commands.ts');
check('勝利の演出は、旧来の「1人ずつ順番に前へ出す」ではなく全員同時(振り返り・ジャンプ)', /victoryAnim = \{ start, delay: i \* stagger, i, fromX:/.test(ui) && !/scale\.setScalar\(1\.18\)/.test(ui.slice(ui.indexOf('function showVictoryTeamPoseSequence'), ui.indexOf('function showPostBattlePopups'))));
check('勝利ポーズは毎フレームの更新に組み込まれている(updateAttackMotions)', /mesh\.userData\.victoryAnim/.test(eff));

/* ---- ボス撃破後の島への戻り・会話 ---- */
console.log('\n[story] レベルアップ画面がストーリーに流されない');
// 2026/12/09 変更(実機指摘): 宝箱があるボス戦は15秒の自動帰還をやめ、未開封の宝箱が
// 残っている間は見張って戻らない形にした。宝箱が無い場合だけ従来どおりリザルト後に戻る
check('宝箱があるボス戦は見張り方式で、無い場合だけリザルトを閉じてから島へ戻る', /if \(chestSpawned\) scheduleBossChestReturn\(\);/.test(commands) && /else scheduleBossReturn\(1800, true\);/.test(commands) && /function scheduleBossChestReturn\(\)/.test(ui) && /function startBossChestReturnWatch\(\)/.test(ui) && /hasUnopenedBossRewardChest/.test(ui) && /function scheduleBossReturn\(delayMs: number = 15000, deferUntilResults: boolean = false\)/.test(ui));
check('EXボスの宝箱は汎用の島帰還タイマーを使わず、祭壇帰還だけに任せる', /exBossReturnPending/.test(read('js/maze-generate.ts')) && /\!exBossReturnPending/.test(read('js/maze-generate.ts')) && /exBossReturnPending = true/.test(read('js/maze-stage10.ts')));
check('戦闘の終了(endBattle)で、戻りの保留を解除する', /bossReturnAfterResults = false;\n\s+bossChestReturnAfterResults = false;/.test(ui));
const story = read('js/story.ts');
// 2026/12/08 更新(夜間監査でCIチェーンへ取り込み): 待機中は dialogueStartPendingCount で
// 「会話が控えている」状態を数える形になったため、現行の実装に合わせて確認する
// 2026/12/16 追随(loop37): 待ち条件に縦持ち・タブ非表示の保留
// (dialogueHeldForOrientation)が加わった(結果表示中の待ち・300ms再試行は不変)。
check('勝利リザルト・進化演出の表示中は、会話を始めずに待つ', /function isBattleResultUiOpen\(\)/.test(story) && /if \(isBattleResultUiOpen\(\) \|\| \(!dialogueOpen && typeof dialogueHeldForOrientation === 'function' && dialogueHeldForOrientation\(\)\)\) \{[\s\S]*?dialogueStartPendingCount\+\+;[\s\S]*?const startGeneration = dialogueStartGeneration;[\s\S]*?setTimeout\(\(\) => \{[\s\S]*?dialogueStartPendingCount--;[\s\S]*?if \(startGeneration !== dialogueStartGeneration\) return;[\s\S]*?showDialogue\(lines, onComplete\);[\s\S]*?\}, 300\);/.test(story));

/* ---- タケオ ---- */
console.log('\n[takeo] ストーリー上いない時は参戦しない');
check('ステージ4のボスは、呪いの後日談(タケオが島を離れた後)の再戦では参戦しない', /function isTakeoStoryGuestAllowed\(stageNo: number \| null \| undefined, flags: any\)/.test(ui) && /if \(stageNo === 4\) return !flags\.seenTakeoCurseAftermath;/.test(ui));
check('ステージ9のボスは、撃破の会話(タケオが去る)のあとの再戦では参戦しない', /if \(stageNo === 9\) return !flags\.seenBossVictory_stage9;/.test(ui));
check('参戦の条件に takeoWithPartyInStory が使われている(ステージ1の同行は従来どおり)', /takeoAlreadyPermanent && takeoWithPartyInStory\(currentStageNo\)\) \|\| takeoStillTaggingAlongStage1/.test(ui));
check('ステージ12は再会・導入会話のみで、タケオをボス戦へ追加しない', /enemy\.isBoss && \(currentStageNo === 4 \|\| currentStageNo === 9\)/.test(ui));

/* ---- 魔法のフォーク ---- */
console.log('\n[fork] 魔法のフォークの演出');
const cam = read('js/battle-camera.ts');
check('カメラは、compute(経過ms)を持つ演出を直接追従できる', /typeof coopCinematic\.compute === 'function'/.test(cam));
check('フォーク: ため→投てき→命中→余韻の4場面で、カメラを動かす', /FORK_CHARGE_MS = 720/.test(eff) && /const forkCinematic = \{\s+active: true, start, compute: camPose/.test(eff) && /ため|追いかける/.test(eff));
// 2026/12/16 モーション点検loop10: 遅延演出は仮想時計タイマーへ寄せ、
// ダメージ表示はコメント意図どおり命中の瞬間(即settle)で解決する
check('フォーク: ダメージ表示は命中の瞬間に解決し、余韻は続ける', /ダメージ表示は命中の瞬間に出す/.test(eff) && /forkDelay\(T_IMPACT \+ 90/.test(eff) && !/setTimeout\(settle/.test(eff));
check('フォーク: 専用の音(ため・投てき・命中)を鳴らす', ['forkCharge', 'forkThrow', 'forkHit'].every(n => new RegExp(`sfx\\('${n}'\\)`).test(eff)));
check('フォーク: 戦闘が途中で終わっても片付く(同じ戦闘でなければ finish)', /battleAtFork && \(window as any\)\.battleState !== battleAtFork\)\) \{ finish\(\); return; \}/.test(eff));
check('フォーク: ひらがな一文字のガイドと、ゆるい形判定がある', /FINISHER_DRAW_PROMPTS/.test(ui) && /guidePoints/.test(ui) && /shapeMatched/.test(ui));

/* ---- ロックオン ---- */
console.log('\n[lock-on] ロックオン表示');
const scene = read('js/battle-scene.ts');
// 2026/12/03(dv): buildLockOnReticleSprite / makeLockOnTexture は削除済み(空のGroupを返すだけの関数だった)。updateLockOnReticle がレティクルを隠す側に残る
check('ロックオン枠の生成関数は削除済み', !/function buildLockOnReticleSprite\(\)/.test(scene) && !/makeLockOnTexture/.test(scene) && !/buildLockOnReticleSprite/.test(scene));
check('updateLockOnReticle は常にレティクルを非表示にする(総攻撃中も表示しない)', /function updateLockOnReticle\(\)[\s\S]*?lockOnReticle\.visible = false;/.test(scene) && !/lockOnTint/.test(scene) && !/lockOnTint/.test(read('js/battle-coop.ts')));

console.log(`\nbattle actions test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
