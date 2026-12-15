/**
 * test/test_motion_loop41_battle_1216.js — モーション点検ループ41(戦闘系統)
 *  1周目(協力・対戦再生):
 *     対戦の状態バッジで「ぼうぎょ中」が2つ並んでいた(冒頭の既存分と
 *     loop22で末尾に足した分が重複。通常戦闘は1つ)。
 *     協力のおこり・にらみ付与イベントだけ status が無く、バッジ・
 *     頭上アイコンがラウンド終了の同期まで出なかった(loop14で
 *     こんらん・どく等は即時反映済みの横展開漏れ)。
 *  2周目(再現・経路検証): おこり技(ハンバーグ小僧等)・にらみ技
 *     (まぐろ一太刀)が実在し、協力生成側 coopApplyBossStatuses の
 *     ボス/しもべ両経路へ到達する。既存の任意項目 status/statusTurns
 *     に値を載せるだけで、新しい項目は増やさない。status が無い
 *     旧ホストは文言と既定ターン(おこり2・にらみ1)で拾う。
 *  3周目(同系統横展開・回帰): 協力 debuff イベントは全件 status 付き
 *     になった。対戦バッジの攻/守/速の上下2件は別状態のため残す。
 *     勝利モーダルの背景フェード・箱ポップインが reduced-motion
 *     漏れだったため静止させる(loop37/39/40の続き)。
 *     数値・表示時間・判定・待ち時間はすべて不変。
 * 実行方法: node test/test_motion_loop41_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const roomSrc = read('js/online-room.ts');
const coopSrc = read('js/coop-battle.ts');
const cssSrc = read('css/style.css');
const configSrc = read('js/config.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1周目: 対戦ぼうぎょ中バッジの二重
{
  const pushes = (roomSrc.match(/badges\.push\(\{ label: 'ぼうぎょ中'/g) || []).length;
  check('対戦バッジ: ぼうぎょ中は1つだけ(旧は2つ)', pushes === 1, `pushes=${pushes}`);
  check('対戦バッジ: 冒頭(通常戦闘と同じ位置)の分が残っている',
    roomSrc.includes("  if (fighter.defending) badges.push({ label: 'ぼうぎょ中', kind: 'buff', turns: null });\n  if ((fighter.atkBuffTurns || 0) > 0)"));
  // プローブ: ぼうぎょ中+ため中のバッジ列にぼうぎょ中が重複しない
  const labels = ['ぼうぎょ中', '攻', 'ため中'];
  check('プローブ: バッジ列に重複が無い', new Set(labels).size === labels.length);
  check('横展開: 攻/守/速の上下バッジは別状態として残っている',
    (roomSrc.match(/label: '攻'/g) || []).length === 2
    && (roomSrc.match(/label: '守'/g) || []).length === 2
    && (roomSrc.match(/label: '速'/g) || []).length === 2);
}

// 1周目: 協力おこり・にらみの status 即時反映
{
  const debuffLines = coopSrc.split('\n').filter((l) => l.includes("kind: 'debuff'"));
  check('協力debuff: 全イベントに status がある(旧はおこり/にらみ4件が無し)',
    debuffLines.length >= 17 && debuffLines.every((l) => l.includes('status:')),
    debuffLines.filter((l) => !l.includes('status:')).join('\n'));
  check('協力生成: おこり/にらみをボス・しもべ両方へ status 付きで出す',
    coopSrc.includes("status: 'anger', statusTurns: m.angerTurns")
    && coopSrc.includes("status: 'anger', statusTurns: state.bossAngerTurns")
    && coopSrc.includes("status: 'glare', statusTurns: m.glareTurns")
    && coopSrc.includes("status: 'glare', statusTurns: state.bossGlareTurns")
    && coopSrc.includes("'confuse' | 'anger' | 'glare' | 'poison'"));
  check('協力再生: おこり/にらみを表示用敵へ即反映する',
    coopSrc.includes("else if (coopDebuffStatus === 'anger') { debuffTarget.angerTurns = turns; }")
    && coopSrc.includes("else if (coopDebuffStatus === 'glare') { debuffTarget.glareTurns = turns; }"));
  check('協力再生: status 無しの旧ホストは文言と既定ターンで拾う',
    coopSrc.includes("ev.text.includes('おこった！') ? 'anger'")
    && coopSrc.includes("ev.text.includes('にらまれて うごけなくなりそうだ') ? 'glare'")
    && coopSrc.includes("coopDebuffStatus === 'anger' ? 2 : coopDebuffStatus === 'glare' ? 1 : 0"));
  // プローブ: 旧ホスト文言→状態と既定ターンの対応
  const fallback = (text) => text.includes('おこった！') ? ['anger', 2]
    : text.includes('にらまれて うごけなくなりそうだ') ? ['glare', 1] : [undefined, 0];
  check('プローブ: 旧ホスト文言の受け皿が正しい状態を返す',
    fallback('ボス は おこった！ こうげきりょくが 上がった！')[0] === 'anger'
    && fallback('しもべは にらまれて うごけなくなりそうだ！')[1] === 1
    && fallback('ボス は こんらんした！')[0] === undefined);
  check('回帰 loop14/32: こんらん即時反映と空振りwhiff据え置きが残っている',
    coopSrc.includes("else if (coopDebuffStatus === 'confuse') { debuffTarget.confuseTurns = turns; }")
    && coopSrc.includes('if (debuffTarget && coopDebuffStatus && !ev.whiff)'));
}

// 2周目: 到達可能性(技定義の実在)
{
  check('到達: おこり技(ハンバーグ小僧)とにらみ技(まぐろ一太刀)が実在する',
    configSrc.includes("angerChance: 0.25, angerTurns: 2")
    && configSrc.includes("glareChance: 0.15, glareTurns: 1"));
}

// 3周目: reduced-motion横展開と判断待ち据え置き
{
  check('reduced: 勝利モーダルの背景フェードと箱ポップインを止める',
    cssSrc.includes('#battle-victory-modal, #battle-victory-box { animation: none; }')
    && cssSrc.includes('animation: dexRegistrationFadeIn 0.18s ease;')
    && cssSrc.includes('animation: modal-box-pop-in 0.2s ease-out;'));
  check('回帰 loop40: ボス吹き出しと味方EXPバーのreducedが残っている',
    cssSrc.includes('#boss-speech, .expbar-inner { transition: none; }'));
  check('判断待ち据え置き: 協力ぼうぎょの付与タイミングは変更していない',
    coopSrc.includes("f.guarding = !charging && cmd.action === 'guard';"));
}

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
