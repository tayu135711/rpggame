/**
 * test/test_motion_loop54_battle_1216.js — モーション点検ループ54(戦闘系統)
 *  1周目(協力・対戦再生の非対称): バッジ・輪・反応・強調残留・空振り文・
 *     残りターン消費は新しい非対称なし。対象拡大(1.06倍)がチップ押下で
 *     だけ付きキャンバス押下のロックでは付かない非対称を発見し、ロック
 *     状態からの同期へそろえた。頭上アイコン・防御盾の二値出現/消去も発見。
 *  2周目(通常/アリーナ/フィールド・倍速・保留・reduced・パーツ境界):
 *     常駐表示の入り切りを数値走査し、次の跳びを修正した。数値・攻撃長・
 *     当たる瞬間・判定・カメラはすべて従来どおり(寄せは仮想時計基準で
 *     倍速・ヒットストップ・縦持ち保留では止まり、着弾までに寄せ切る)。
 *     - 強調拡大1.12/1.18倍・前進0.22/0.55、対象拡大1.06倍、
 *       コマンド前進0.14・振幅1.35倍・前傾0.02→0.06が二値
 *     - ボス溜め拡大1.14/1.20倍の戻りと体の震え0.03/0.02が二値
 *     - 支援・受け側反応・勝利・復活・入場が強調拡大を落として跳ぶ
 *     - のこりび菌王の熱量(攻撃/必殺/ためで最大+32%)と火の粉14↔22個が二値
 *     - 頭上アイコン・防御盾の出現/消去/切替が二値
 *     - HUD: 味方カード地色/影/濃さ、HPバー低HP色、敵チップ枠/影、
 *       アリーナ残り時間の警告色、協力スタンプ吹き出しが二値
 *  3周目(同系統横展開・回帰): 一回性バーストの出現は衝撃として据え置き、
 *     フィールド戦闘の弱点/潮吹き/予告包絡と被弾点滅(意図的)は連続/意図
 *     どおり。loop50着弾包絡・51本体境界・52パーツ姿勢・53常駐包絡の
 *     再発なしを確認。
 * 実行方法: node test/test_motion_loop54_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const fxSrc = read('js/battle-effects.ts');
const camSrc = read('js/battle-camera.ts');
const uiSrc = read('js/battle-ui.ts');
const sceneSrc = read('js/battle-scene.ts');
const cssSrc = read('css/style.css');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
// residentBlend と同じ寄せ: 残りは exp(-rate*t)
const remain = (rate, sec) => Math.exp(-rate * sec);

// 強調・対象・コマンド: 開始で跳ばず、着弾(約0.8秒)までに従来値
{
  check('強調: 1フレーム目18%だけ寄り、250msで95%・着弾までに1.12/1.18倍へ寄せ切る',
    near(1 - remain(12, 1 / 60), 0.18126924692201818, 1e-12)
    && remain(12, 0.25) < 0.05 && remain(12, 0.8) < 0.0001
    && near(1 + 0.12 * (1 - remain(12, 10)), 1.12)
    && fxSrc.includes("residentBlend(mesh, '_highlightFactorValue',")
    && !camSrc.includes('m.scale.set(highlightScale, highlightScale, highlightScale);'));
  check('対象拡大: 待機中だけ1.06倍を目標にし、攻撃へ移ると着弾までに消える',
    near(1 + 0.06 * (1 - remain(12, 10)), 1.06)
    && 0.06 * remain(12, 0.8) < 0.00001
    && fxSrc.includes('(mesh.userData.isTargeted && idleOnly) ? 1 : 0, 12)')
    && !fxSrc.includes('const targetScale = mesh.userData.isTargeted ? 1.06 : 1;')
    && !uiSrc.includes('m.scale.set(scaleVal, scaleVal, scaleVal);'));
  check('対象拡大の同期: チップ/キャンバスどちらのロックでも付き、未ロックでは付かない',
    // 2026/12/25 周W: 決着済みモデルへは付け直さないガードが先頭に付いた
    uiSrc.includes('m.userData.isTargeted = !m.userData.battleEndSettled')
    && uiSrc.includes('state.enemies.length > 1')
    && uiSrc.includes('!!(state as any).isLockedOn && i === state.targetIdx;'));
  check('コマンド: 前進0.14・振幅1.35倍・前傾0.06へ寄せ、解除も寄せて戻す',
    near(-0.14 * (1 - remain(12, 10)), -0.14)
    && near(1 + 0.35 * (1 - remain(12, 10)), 1.35)
    && near(0.02 + 0.04 * (1 - remain(12, 10)), 0.06)
    && fxSrc.includes('const activeBoost = isAllyIdle ? 1 + 0.35 * commandBlend : 1.0;')
    && !camSrc.includes("m.position.z = (m.userData.baseZ ?? (window.ALLY_BATTLE_Z ?? 0.2)) - 0.14;"));
}

// ボス溜め・震え・重ね演出の基準
{
  check('ボス溜め: 拡大の戻りは430msで残り0.01%未満、震えも寄せて入る',
    0.2 * remain(18, 0.43) < 0.0001 && remain(10, 0.3) < 0.05
    && fxSrc.includes("residentBlend(mesh, '_chargeFactor',")
    && fxSrc.includes("residentBlend(mesh, '_chargeTrembleBlend', mesh.userData.chargeTremble ? 1 : 0, 10)")
    && !fxSrc.includes('applyBossIdleMotion(mesh, baseScale * (mesh.userData.chargeScale || 1) * targetScale'));
  check('重ね演出: 支援・反応・勝利・復活・入場が常駐拡大を基準に含める',
    fxSrc.includes('mesh.userData.baseScale * residentFactor')
    && (fxSrc.match(/residentScaleFactor\(mesh\)/g) || []).length >= 5
    && fxSrc.includes('const s = (ea.from + (ea.to - ea.from) * ease) * residentFactor;'));
}

// のこりび菌王
{
  check('菌王: 熱量+32%の入り切りと火の粉14↔22個を寄せる(旧は二値)',
    remain(10, 0.3) < 0.05 && remain(8, 0.4) < 0.05
    && fxSrc.includes('mesh.userData._emberHeat')
    && fxSrc.includes('mat.opacity = 0.95 * fadeIn * fadeOut * s.fade;')
    && !fxSrc.includes('if (i >= active) { if (mat) mat.opacity = 0; return; }'));
}

// 頭上アイコン・防御盾
{
  check('頭上アイコン/防御盾: 濃さと大きさを寄せ、消去は薄れてから破棄する',
    remain(14, 0.2) < 0.07
    && sceneSrc.includes('function animateResidentDisplay(')
    && sceneSrc.includes('animateResidentDisplay(existing, 0, applyIconEnv(existing)')
    && sceneSrc.includes('animateResidentDisplay(shield, 1, applyShieldEnv(shield))')
    && sceneSrc.includes('transparent: true,'));
  check('頭上アイコン/防御盾: 戦闘が変わったら寄せを止めて片付ける(残留なし)',
    sceneSrc.includes("if (battleAt && (window as any).battleState !== battleAt)"));
}

// HUD CSS
{
  check('HUD: カード・HPバー・チップ・残り時間の色/影/濃さに遷移がある',
    cssSrc.includes('transition: transform 0.15s, border-color 0.15s, opacity 0.25s, background-color 0.15s, box-shadow 0.15s, filter 0.25s;')
    && cssSrc.includes('transition: width 0.3s, background-color 0.25s;')
    && cssSrc.includes('transition: opacity 0.15s, transform 0.15s, border-color 0.15s, box-shadow 0.15s;')
    && cssSrc.includes('transition: color .25s ease, border-color .25s ease;'));
  check('協力スタンプ: 入りを寄せ、reduced停止と縦持ちpausedの両方に列挙がある',
    cssSrc.includes('animation: field-badge-in .18s ease-out;')
    && cssSrc.includes('.coop-stamp-bubble { animation: none; }')
    && cssSrc.includes('body.portrait-orientation-blocked .coop-stamp-bubble,')
    && cssSrc.includes('.arena-timer-chip { transition: none; }'));
  const open = (cssSrc.match(/\{/g) || []).length;
  const close = (cssSrc.match(/\}/g) || []).length;
  check('CSS括弧数が一致する', open === close, `${open} vs ${close}`);
}

// 3周目: 回帰
check('回帰 loop50/51/52/53: 着弾包絡・本体境界・パーツ姿勢・常駐包絡が残っている',
  fxSrc.includes('const antiE = anti * anti * (1 - punch);')
  && fxSrc.includes('const phaseBlend = (t0: number, width: number): number => {')
  && fxSrc.includes('mesh.userData._chargePartBlend = chargeBlend;')
  && fxSrc.includes('commandTurnRing.visible = false;')
  && fxSrc.includes('const reviveStartFactor ='));

if (failed) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
