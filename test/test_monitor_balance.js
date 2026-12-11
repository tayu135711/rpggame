/*
  監視監査(バランス・境界条件)への対応テスト (2026/12/09 追加)
  ・ボス複数回攻撃(案B)が実装されていることの確認
  ・S11ボスの報酬が baseHp=6000 連動で跳ねない(rewardBaseHp で切り分け)
  ・S4ボスのHP倍率の段差緩和(6.5)と雑魚プール3種化
  ・ログインボーナス/豆知識クイズの日付ピンポン対策(単調ガード)
  ・BGMループ継ぎ目の無音ギャップ対策(ループポイント表と制御)
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

const uiSrc = read('js/battle-ui.ts');
const cmdSrc = read('js/battle-commands.ts');
const cfgSrc = read('js/config.ts');
const genSrc = read('js/maze-generate.ts');
const s11Src = read('js/maze-stage11.ts');
const s4Src = read('js/maze-stage4.ts');
const loginSrc = read('js/login-bonus.ts');
const shopSrc = read('js/island-shop.ts');
const audioSrc = read('js/audio.ts');

// 1. ボス複数回攻撃(案B)
check('ボス複数回攻撃の計画関数がある', uiSrc.includes('function bossMultiAttackPlan'));
check('序盤2回×75%・中盤3回×55%・後半3回×60%・菌王4回×50%', /count: 2, mult: 0\.75/.test(uiSrc) && /count: 3, mult: 0\.55/.test(uiSrc) && /count: 3, mult: 0\.6/.test(uiSrc) && /count: 4, mult: 0\.5/.test(uiSrc));
check('追撃が行動リストに積まれる', uiSrc.includes('bossMultiAttackPlan(e)') && uiSrc.includes('performBossFollowUp(e, mult)'));

// 2. S11ボス報酬
check('S11ボスに rewardBaseHp: 2926(380×7.7)がある', s11Src.includes('rewardBaseHp: 2926'));
check('報酬EXPは rewardBaseHp を優先する(2か所)', (cmdSrc.match(/rewardBaseHp === 'number'\) \? e\.type\.rewardBaseHp : e\.type\.baseHp\) \* 0\.5/g) || []).length === 2);
check('報酬コインは rewardBaseHp を優先する(2か所)', (cmdSrc.match(/rewardBaseHp === 'number'\) \? e\.type\.rewardBaseHp : e\.type\.baseHp\) \* 0\.3/g) || []).length === 2);
const s11Exp = Math.round(2926 * 0.5);
const s9Exp = Math.round(340 * 7.7 * 0.5);
const s12Exp = Math.round(420 * 7.7 * 0.5);
check('S11ボスEXPがS9とS12のあいだに収まる', s11Exp > s9Exp && s11Exp < s12Exp, `S9=${s9Exp} S11=${s11Exp} S12=${s12Exp}`);

// 3. S4ボス倍率とプール
check('BOSS_HP_MULT_STAGE4 = 6.5 がある', cfgSrc.includes('const BOSS_HP_MULT_STAGE4 = 6.5;'));
check('spawnBoss がステージ4で専用倍率を使う', genSrc.includes('currentStageNo === 4 ? bossHpMultStage4'));
const s4Hp = Math.round(100 * 6.5);
const s3Hp = Math.round(140 * 5);
const s5Hp = Math.round(104 * 7.7);
check('S4ボスHPがS3とS5の近傍に収まる(段差緩和)', s4Hp > s3Hp * 0.8 && s4Hp < s5Hp, `S3=${s3Hp} S4=${s4Hp} S5=${s5Hp}`);
check('S4雑魚プールが3種', /4: \[14, 11, 12\],/.test(cfgSrc));
check('S4の配置も3種を回す', s4Src.includes('const stage4MobPool = [14, 11, 12];') && s4Src.includes('stage4MobPool[i % stage4MobPool.length]'));

// 4. 日付ピンポン対策
check('ログインボーナスに単調ガード関数がある', loginSrc.includes('function isLoginBonusClaimedForToday()') && loginSrc.includes('getLoginBonusDate() <= loginBonusLastDate'));
check('受け取り・自動表示・手動表示の3か所が単調ガードを使う', (loginSrc.match(/isLoginBonusClaimedForToday\(\)/g) || []).length >= 4);
check('旧来の等値判定が残っていない', !loginSrc.includes('loginBonusLastDate === getLoginBonusDate()'));
check('豆知識クイズは日付が前進したときだけリセットする', shopSrc.includes("dailyQuizDayKey === '' || todayKey > dailyQuizDayKey"));
check('イカ商人クイズの再提示も時計戻しで復活しない', shopSrc.includes("squidChatQuizOfferedDay || '') >= todayKey"));

// 5. BGMループポイント
check('BGM_LOOP_POINTS 表がある', audioSrc.includes('const BGM_LOOP_POINTS'));
const loopEntries = [...audioSrc.matchAll(/'([a-z0-9_]+\.bin)': \{ start: ([\d.]+), end: ([\d.]+) \}/g)];
// 2026/12/11 音の仕上げ: 無音再測で stage_clear のループ点を追加し22曲分になった
// 2026/12/11 しんかい封印海域BGM: Depthborn (sail_area4.bin) のループ点を追加し23曲分になった
check('ループポイントが23曲分ある', loopEntries.length === 23, String(loopEntries.length));
check('stage_clear の継ぎ目(頭0.104秒・末尾0.380秒)が対象に入っている', audioSrc.includes("'stage_clear.bin': { start: 0.104, end: 10.570 }"));
check('sail_area4 (Depthborn) の継ぎ目(頭0.382秒・末尾117.963秒)が対象に入っている', audioSrc.includes("'sail_area4.bin': { start: 0.382, end: 117.963 }"));
check('全ループポイントで start < end', loopEntries.every(m => Number(m[2]) < Number(m[3])));
check('battle の継ぎ目(約2.1秒)が対象に入っている', audioSrc.includes("'battle.bin': { start: 0.297, end: 211.267 }"));
check('ループポイント適用時は el.loop=false で制御する', audioSrc.includes('el.loop = false; // 継ぎ目は watcher / ended ハンドラで制御する'));
check('rAF watcher と ended ハンドラがある', audioSrc.includes('requestAnimationFrame(tick)') && audioSrc.includes("el.addEventListener('ended'"));
check('復号経路からループキーが渡る', audioSrc.includes("playBgm(url, loop, fadeMs, path.split('/').pop() || '');"));

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
