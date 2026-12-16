// test_battle_loop6_1216.js — 戦闘点検loop6 (2026/12/16) 確実な不具合11件+表示1件
// 1 BGM復元で曲別ゲイン/ループ点が失われる
// 2 かばう役が全体技途中で倒れると集約分・追加効果が消える (敵必殺/味方必殺/龍ブレス/龍まねる/アリーナ全体技)
//    方針: 集約分はその場でかばう役本人へ当て、倒れた時点で集約を打ち切り以降は各自が受ける。
//    追加効果は実際に直接当たった生存者へ。totalDmgは実際に当たった分だけ。
// 3 逃走失敗で処理済み多ターン足止めが二重消費
// 4 総攻撃参加者がラウンド途中で足止めされると二重損失
// 5 回復・バフ技でも敵かばうログ・演出が出る
// 6 まねる技の選択リストでMP0表示
// 7 協力リタイア状態が再戦に持ち越される
// 8 アリーナリタイア確定後もラウンド/タイマーが止まらず復元済みHP・MPが減る
// 9 PvPため攻撃で保存対象が倒れていると提出対象でなく先頭生存者へ当たる
// 10 PvPコマンド丸めで最初の不正コマンドが後続有効コマンドを塞ぐ
// 11 アリーナ最大MP0相手でMP回復上限999
// 12 龍束縛咆哮の候補抽出で選ばれない無効装備者にもはね返しログ
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const audio = read('js/audio.ts');
const bc = read('js/battle-commands.ts');
const bu = read('js/battle-ui.ts');
const coop = read('js/coop-battle.ts');
const hub = read('js/online-hub.ts');
const scene = read('js/battle-scene.ts');

// 1. BGM論理パス保持
check('1 現在曲の論理パスを保持する変数がある', audio.includes('let currentBgmLogicalSrc'));
check('1 getCurrentBgmSrc はBlob URLでなく論理パスを返す',
  /function getCurrentBgmSrc\(\): string \| null \{[\s\S]*?currentBgmLogicalSrc[\s\S]*?\n\}/.test(audio)
  && !/function getCurrentBgmSrc\(\): string \| null \{\n\s+const el = getBgmEl\(\);\n\s+return el \? el\.getAttribute\('data-src'\) : null;\n\}/.test(audio));
check('1 playEncodedBgm が論理パスを記録する', /function playEncodedBgm[\s\S]*?currentBgmLogicalSrc = path;/.test(audio));
check('1 Blob URL直接指定でもキャッシュから論理パスを引く', audio.includes('encodedBgmBlobCache') && /for \(const \[logicalPath, blobUrl\] of encodedBgmBlobCache\)/.test(audio));

// 2. かばう集約: その場で本人へ当て、倒れたら以降は各自
check('2 敵ボス必殺: 集約分をその場でかばう役へ当てる', bu.includes('ultCoverer.hp = Math.max(0, ultCoverer.hp - coveredDmg);'));
check('2 敵ボス必殺: 集約表示は倒れていても消えない(再減算しない)',
  /if \(ultCoverer && ultCoverPending > 0\) \{/.test(bu) && !bu.includes('ultCoverer.hp = Math.max(0, ultCoverer.hp - ultCoverPending)'));
check('2 敵ボス必殺: 追加効果は直接当たった生存者へ', bu.includes('ultDirectTargets') && /const survivors = ultDirectTargets\.filter/.test(bu));
check('2 味方必殺: かばう役生存確認+その場で当てる',
  bc.includes('ultEnemyCoverer.hp > 0') && bc.includes('ultEnemyCoverer.hp -= coveredDmg;'));
check('2 味方必殺: 集約表示は倒れていても消えない(再減算しない)',
  /if \(ultEnemyCoverer && ultCoverPending > 0\) \{/.test(bc) && !bc.includes('ultEnemyCoverer.hp -= ultCoverPending'));
check('2 味方必殺: 追加効果は直接当たった生存者へ', bc.includes('ultEnemyDirectTargets'));
check('2 龍ブレス: 集約分をその場でかばう役へ当てる', bu.includes('breathCoverer.hp = Math.max(0, breathCoverer.hp - coveredDmg);'));
check('2 龍ブレス: 集約表示は倒れていても消えない', /if \(breathCoverer && breathCoverExtra > 0\) \{/.test(bu));
check('2 龍まねる: かばう役生存確認+その場で当てる',
  /mimicCoverer && t !== mimicCoverer && mimicCoverer\.hp > 0/.test(bu)
  && bu.includes('mimicCoverer.hp = Math.max(0, mimicCoverer.hp - coveredDmg);'));
check('2 龍まねる: 集約表示は倒れていても消えない', /if \(mimicCoverer && mimicCoverExtra > 0\) \{/.test(bu));
check('2 アリーナ全体技: 集約分をその場でかばう役へ当てる', bu.includes('arenaAoeCoverer!.hp = Math.max(0, arenaAoeCoverer!.hp - coveredDmg);'));
check('2 アリーナ全体技: 集約表示は倒れていても消えない(再減算しない)',
  bu.includes('arenaFlushCoverPending') && !bu.includes('applyDamageToFighter(arenaAoeCoverer, arenaCoverPending'));

// 3. 逃走失敗の足止め二重消費
check('3 逃走時に未処理の味方を控える', bc.includes('fleeUnprocessed'));
check('3 逃走失敗の足止め消費は未処理だけ', /fleeUnprocessed\.includes\(f\)/.test(bc));

// 4. 総攻撃実行時除外の足止め消費
check('4 総攻撃実行時に足止め参加者はそのラウンド分を消費する',
  /executeAllOutAttack[\s\S]*?allOutBoundExcluded/.test(bc) && bc.includes('allOutBoundExcluded.forEach'));

// 5. 支援技のかばう誤表示
check('5 デバフ効果を持つ技だけ敵かばうを解決する', bc.includes('hasEnemyDebuffEffect') && /hasEnemyDebuffEffect && debuffEnemy/.test(bc));

// 6. まねるMP表示
check('6 まねるMP計算をパネル本体と共通化する', bc.includes('mimicMpCostFor'));
check('6 選択リストは記録なしでMP - と出す', /MP \$\{cost === null \? '-' : cost\}/.test(bc));

// 7. 協力リタイア持ち越し
check('7 戦闘開始でretiredOwnersを空にする',
  /function coopEnterBattleScreen\(\): void \{[\s\S]*?s\.retiredOwners = new Set\(\);/.test(coop));
check('7 ロビー復帰でもretiredOwnersを空にする', coop.includes('coopSession.retiredOwners = new Set();'));

// 8. アリーナリタイア確定後の停止と復元順序
check('8 結果確定時に実行を止める口がある', bu.includes('haltArenaBattleExecution'));
check('8 時間切れ処理は確定後・停止後に走らない',
  /function arenaTimeoutGuard\(\): void \{\n\s+if \(!battleState \|\| arenaBattleHalted/.test(bu));
check('8 ラウンド実行は停止後に次の行動へ進まない', bu.includes('if (arenaBattleHalted) break;'));
check('8 敗北確定時に停止してから復元は終了直前',
  (() => {
    const seg = hub.slice(hub.indexOf('onArenaBattleDefeat'));
    const haltAt = seg.indexOf('haltArenaBattleExecution');
    const restoreAt = seg.indexOf('onlineRestoreArenaPreBattle()');
    return haltAt >= 0 && restoreAt > haltAt;
  })());

// 11. アリーナ最大MP0
check('11 arenaMaxMpが数値なら0でも上限にする',
  /typeof \(t as any\)\.arenaMaxMp === 'number'\) \? Math\.max\(0, \(t as any\)\.arenaMaxMp\) : 999/.test(bu));
check('11 未設定のarenaMaxMpは0に化けさせない', scene.includes("arenaMaxMp: (typeof member.arenaMaxMp === 'number') ? member.arenaMaxMp : undefined"));

// 12. 龍束縛咆哮の候補抽出ログ
check('12 候補抽出は無音判定を使う(はね返しログを出さない)',
  /const pool = alive\.filter\(\(f: Fighter\) => !\(f as any\)\.bound && !\(typeof window\.isEquipStatusGuarded/.test(bu));

// 9・10. PvP実ロジック
try {
  const { transformSync } = require('rolldown/experimental');
  const ctx = {
    console, window: {},
    ELEMENT_AFFINITY: { fire: {}, water: {}, nature: {}, dark: {}, light: {} },
    SKILL_ATTACK_POWER_BONUS: 1, ELEMENT_ATK_STAB: 1, DEFEND_DAMAGE_REDUCTION: 0.5,
    skillMpCostForLevel: (b) => b,
  };
  vm.createContext(ctx);
  vm.runInContext(transformSync('pvp-battle.ts', read('js/pvp-battle.ts')).code + '\nthis.api={resolvePvpRound};', ctx);
  const F = (name, over = {}) => ({ name, level: 1, element: 'nature', hp: 1000, maxHp: 1000, mp: 50, maxMp: 50, atk: 10, spd: 10, critChance: 0, skills: [], ...over });
  const charge = { id: 'ch', name: 'ため技', element: 'nature', dmgMult: 1, critChance: 0, mpCost: 5, baseMpCost: 5, role: 'attack', targetMode: 'enemy', chargeMult: 2.8 };

  // 9a 保存対象がラウンド開始時点で倒れている→提出対象へ
  let st = { round: 2, parent: { name: 'p', fighters: [F('ため役', { spd: 99, skills: [charge], chargingSkillId: 'ch', chargeTargetIdx: 0 })] },
    child: { name: 'c', fighters: [F('倒れた保存対象', { hp: 0 }), F('先頭生存者'), F('提出対象')] } };
  let r = ctx.api.resolvePvpRound(st,
    [{ fighterIdx: 0, type: 'skill', targetIdx: 2, skillId: 'ch' }],
    [{ fighterIdx: 1, type: 'defend' }, { fighterIdx: 2, type: 'defend' }], 123);
  check('9 保存対象が倒れていれば提出対象へ当たる',
    r.state.child.fighters[2].hp < 1000 && r.state.child.fighters[1].hp === 1000,
    JSON.stringify(r.state.child.fighters.map((f) => f.hp)));

  // 9b 保存対象が発動ラウンド中に倒れた→先頭生存者へ(現行維持)
  st = { round: 2, parent: { name: 'p', fighters: [F('先手', { spd: 99, atk: 9999 }), F('ため役', { spd: 1, skills: [charge], chargingSkillId: 'ch', chargeTargetIdx: 1 })] },
    child: { name: 'c', fighters: [F('先頭生存者'), F('保存対象', { hp: 10, maxHp: 10 }), F('提出対象')] } };
  r = ctx.api.resolvePvpRound(st,
    [{ fighterIdx: 0, type: 'attack', targetIdx: 1 }, { fighterIdx: 1, type: 'skill', targetIdx: 2, skillId: 'ch' }],
    [{ fighterIdx: 0, type: 'defend' }, { fighterIdx: 1, type: 'defend' }, { fighterIdx: 2, type: 'defend' }], 123);
  check('9 ラウンド中に倒れた場合は先頭生存者へ振り替える(現行維持)',
    r.state.child.fighters[0].hp < 1000 && r.state.child.fighters[2].hp === 1000,
    JSON.stringify(r.state.child.fighters.map((f) => f.hp)));

  // 10 最初の不正コマンドが後続有効コマンドを塞がない
  st = { round: 1, parent: { name: 'p', fighters: [F('a', { spd: 99 })] },
    child: { name: 'c', fighters: [F('x'), F('y')] } };
  r = ctx.api.resolvePvpRound(st,
    [{ fighterIdx: 0, type: 'attack', targetIdx: 99 }, { fighterIdx: 0, type: 'attack', targetIdx: 1 }],
    [{ fighterIdx: 0, type: 'defend' }, { fighterIdx: 1, type: 'defend' }], 7);
  check('10 不正コマンドの後の有効コマンドが採用される',
    r.state.child.fighters[1].hp < 1000 && r.state.child.fighters[0].hp === 1000,
    JSON.stringify(r.state.child.fighters.map((f) => f.hp)));

  // 10b 最初の有効コマンドが採用され、後続重複は無視される(現行維持)
  st = { round: 1, parent: { name: 'p', fighters: [F('a', { spd: 99 })] },
    child: { name: 'c', fighters: [F('x'), F('y')] } };
  r = ctx.api.resolvePvpRound(st,
    [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }, { fighterIdx: 0, type: 'attack', targetIdx: 1 }],
    [{ fighterIdx: 0, type: 'defend' }, { fighterIdx: 1, type: 'defend' }], 7);
  check('10 最初の有効コマンドが採用される(現行維持)',
    r.state.child.fighters[0].hp < 1000 && r.state.child.fighters[1].hp === 1000,
    JSON.stringify(r.state.child.fighters.map((f) => f.hp)));
} catch (e) {
  check('9・10 PvP実ロジック実行', false, String(e && e.stack || e));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
