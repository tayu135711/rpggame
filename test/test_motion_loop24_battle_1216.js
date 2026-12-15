/**
 * test/test_motion_loop24_battle_1216.js — モーション点検ループ24(戦闘系統)
 * 対象:
 *  1. 全経路共通: 技名バナー(0.85秒)・光条バースト(0.6秒)・衝撃波(0.55秒)の
 *     CSSアニメーションが実時間固定で、2倍速では次の行動へ残っていた
 *     (loop23のダメージ数字・カットインと同じく倍速追随)。
 *  2. 協力: 自傷・ボス大技(全体)・敵単体攻撃の再生で強調した味方が、
 *     次のイベントまで前に出たまま残っていた(味方攻撃・とげ再生は戻していた)。
 * 実行方法: node test/test_motion_loop24_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { stripTypeScriptTypes } = require('node:module');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const coopSrc = read('js/coop-battle.ts');
const sceneSrc = read('js/battle-scene.ts');
const cssSrc = read('css/style.css');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
function segment(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = endMarker ? src.indexOf(endMarker, a + 1) : -1;
  return (a >= 0 && b > a) ? src.slice(a, b) : '';
}

// ---------- 1(全経路): バナー・光条・衝撃波の倍速追随 ----------
{
  // CSS側の基準値(1倍速で従来どおりであることの前提)
  check('基準値: バナー0.85秒・光条0.6秒がCSSにある',
    cssSrc.includes('animation: skill-banner-pop 0.85s')
    && cssSrc.includes('animation: skill-burst-flash 0.6s'));

  const start = sceneSrc.indexOf('const shockwaveEl');
  const end = sceneSrc.indexOf('/* ---------------------------------------------------------\n   演出: とくぎ専用カットイン', start);
  const src = sceneSrc.slice(start, end);
  // 2026/12/16 追随(loop37): バナー消去の世代ガードで dataset と
  // フォールバックの setTimeout を使うようになったため、モック要素に
  // dataset を、抽出環境に setTimeout を持たせる(倍速の確認は不変)。
  const makeEl = () => ({
    style: { setProperty() {} }, textContent: '', offsetWidth: 0, dataset: {},
    classList: { add() {}, remove() {} },
  });
  const els = {
    'battle-shockwave': makeEl(),
    'skill-banner': makeEl(),
    'skill-banner-text': makeEl(),
    'skill-burst': makeEl(),
    'battle-result-display': null,
  };
  const ctx = {
    console, setTimeout,
    document: { getElementById: (id) => els[id] ?? null },
    window: { battleTimeScale: 2, ELEMENT_EFFECT_COLORS: {} },
  };
  vm.createContext(ctx);
  vm.runInContext(`${stripTypeScriptTypes(src)}\nthis.banner = showSkillBanner; this.burst = triggerSkillBurst; this.shock = triggerShockwave;`, ctx);

  ctx.banner('テスト技', 'fire');
  check('バナー倍速: 2倍速では425ms(従来850ms)',
    els['skill-banner'].style.animationDuration === '425ms',
    els['skill-banner'].style.animationDuration);
  ctx.burst('fire');
  check('光条倍速: 2倍速では300ms(従来600ms)',
    els['skill-burst'].style.animationDuration === '300ms',
    els['skill-burst'].style.animationDuration);
  ctx.shock();
  check('衝撃波倍速: 2倍速では275ms(従来550ms)',
    els['battle-shockwave'].style.animation === 'shockwave-burst 275ms ease-out forwards',
    els['battle-shockwave'].style.animation);

  ctx.window.battleTimeScale = 1;
  ctx.banner('テスト技', 'fire');
  ctx.burst('fire');
  ctx.shock();
  check('1倍速では従来どおり850/600/550ms',
    els['skill-banner'].style.animationDuration === '850ms'
    && els['skill-burst'].style.animationDuration === '600ms'
    && els['battle-shockwave'].style.animation === 'shockwave-burst 550ms ease-out forwards',
    `${els['skill-banner'].style.animationDuration} ${els['skill-burst'].style.animationDuration} ${els['battle-shockwave'].style.animation}`);

  ctx.window.battleTimeScale = 0;
  ctx.banner('テスト技', 'fire');
  check('倍速が不正値なら1倍速として扱う',
    els['skill-banner'].style.animationDuration === '850ms',
    els['skill-banner'].style.animationDuration);
}

// ---------- 2(協力): 強調の戻し漏れ ----------
{
  const selfSeg = segment(coopSrc, 'if (ev.selfDamage', 'とげの反撃は通常戦闘では');
  check('協力強調: 自傷の再生後に定位置へ戻す', selfSeg.includes('coopResetAllyHighlight()'));
  const thornSeg = segment(coopSrc, "if (ev.skillName === 'とげの反撃')", 'const fighter = coopFighterAt(ev.actorIndex);');
  check('協力強調: とげ再生は従来どおり戻す(前提確認)', thornSeg.includes('resetAllAllyPoses'));
  const bigSeg = segment(coopSrc, 'async function coopPlayBossBigAttack', 'async function coopPlayDotDamage');
  check('協力強調: ボス大技の再生後に全員の強調を戻す',
    bigSeg.includes('coopResetAllyHighlight()')
    && bigSeg.lastIndexOf('coopResetAllyHighlight()') > bigSeg.lastIndexOf('await coopWait'));
  const enemySeg = segment(coopSrc, 'async function coopPlayEnemyAttack', 'async function coopPlayHeal');
  check('協力強調: 敵単体攻撃の再生後に受けた味方の強調を戻す',
    enemySeg.includes('coopResetAllyHighlight()')
    && enemySeg.lastIndexOf('coopResetAllyHighlight()') > enemySeg.lastIndexOf('await coopWait'));
  // 味方が主役のイベントでは消さない(loop23の線引きを壊していない)
  const playSeg = segment(coopSrc, 'async function coopPlayEvent', 'async function coopPlayFighterAttack');
  const skillSeg = segment(playSeg, "if (ev.kind === 'skill')", "if (ev.kind === 'attack')");
  const buffSeg = segment(playSeg, "if (ev.kind === 'buff')", "if (ev.kind === 'debuff')");
  check('協力強調: skill/buff再生では術者強調を消さない(loop23維持)',
    !skillSeg.includes('coopResetAllyHighlight') && !buffSeg.includes('coopResetAllyHighlight'));
}

if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全件合格');
