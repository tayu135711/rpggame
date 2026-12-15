/**
 * test/test_motion_loop23_battle_1216.js — モーション点検ループ23(戦闘系統)
 * 対象:
 *  1. 協力: 敵側・ターン終了イベント(召喚・継続ダメージ・ボス回復・
 *     ため開始・第2形態・シールド再生・こんらん行動不能・弱点/指名変更等)で
 *     前のイベントの味方強調が残っていた。まねる合図は主役を強調する。
 *     指名先が倒れたら「狙っている」チップをその場で消す。
 *  2. 全経路共通: ダメージ数字の表示時間(アニメーション+削除)が実時間固定で、
 *     2倍速では次の行動の数字と重なって残っていた(カットインと同じく倍速追随)。
 *  3. フィールド戦闘: メッセージ期限が実時間で、タブ非表示中に消費されていた
 *     (戦闘内時計 fbState.time で持つ)。
 * 実行方法: node test/test_motion_loop23_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { stripTypeScriptTypes } = require('node:module');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const coopSrc = read('js/coop-battle.ts');
const sceneSrc = read('js/battle-scene.ts');
const fieldSrc = read('js/field-battle.ts');
const cameraSrc = read('js/battle-camera.ts');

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

// ---------- 1(協力): 味方強調の残留と指名チップ ----------
{
  check('協力強調: リセット用ヘルパーがある',
    coopSrc.includes('function coopResetAllyHighlight()')
    && segment(coopSrc, 'function coopResetAllyHighlight', 'function coopAlive').includes('resetAllAllyPoses'));
  check('通常戦闘: 行動後に定位置へ戻す(対称の根拠)',
    read('js/battle-ui.ts').includes('行動が終わったら定位置へ戻し'));
  check('協力強調: 強調は前に出て大きくなる表示(前提確認)',
    segment(cameraSrc, 'function showAllyModel', 'function highlightAllyModelsForAllOut').includes('highlightFactor = 1.12'));

  const summonSeg = segment(coopSrc, 'async function coopPlaySummon', 'しもべ撃破の見た目');
  check('協力強調: 召喚で前の味方強調を消す', summonSeg.includes('coopResetAllyHighlight()'));
  const dotSeg = segment(coopSrc, 'async function coopPlayDotDamage', 'async function coopPlayEnemyAttack');
  check('協力強調: 継続ダメージで前の味方強調を消す', dotSeg.includes('coopResetAllyHighlight()'));
  const healSeg = segment(coopSrc, 'async function coopPlayHeal', 'async function coopPlaySummon');
  check('協力強調: ボス回復で前の味方強調を消す', healSeg.includes('coopResetAllyHighlight()'));
  const playSeg = segment(coopSrc, 'async function coopPlayEvent', 'async function coopPlayFighterAttack');
  for (const [label, marker] of [
    ['大技バナー', "if (ev.kind === 'boss')"],
    ['しもべ行動不能', "ev.actorKind === 'minion'"],
    ['ボスため開始', 'if (ev.chargeStart)'],
    ['第2形態', 'if (ev.phase2)'],
    ['シールド再生', 'if (ev.shieldRegen'],
  ]) {
    const seg = segment(playSeg, marker, 'await coopWait');
    check(`協力強調: ${label}で前の味方強調を消す`, seg.includes('coopResetAllyHighlight()'), seg.slice(0, 200));
  }
  const genericSeg = playSeg.slice(playSeg.lastIndexOf('coopResetAllyHighlight();'));
  check('協力強調: こんらん行動不能・弱点/指名変更等の結果表示で消す',
    genericSeg.includes('coopLog(ev.text)') && genericSeg.includes('await coopWait(420)'));
  const mimicSeg = segment(playSeg, 'if (ev.mimic)', 'if (ev.fighterChargeStart)');
  check('協力強調: まねる合図は主役を強調する', mimicSeg.includes('showAllyModel(fighter, true)'));
  // 味方が主役のイベントでは消さない(術者強調を効果イベントまで保つ)
  const skillSeg = segment(playSeg, "if (ev.kind === 'skill')", "if (ev.kind === 'attack')");
  const buffSeg = segment(playSeg, "if (ev.kind === 'buff')", "if (ev.kind === 'debuff')");
  check('協力強調: skill/buff再生では術者強調を消さない',
    !skillSeg.includes('coopResetAllyHighlight') && !buffSeg.includes('coopResetAllyHighlight'));

  const infoSeg = segment(coopSrc, 'function coopUpdateInfoBar', 'function coopRenderBossModel');
  check('協力指名: 倒れた・離脱した指名先のチップを出さない',
    infoSeg.includes('focusDisplay.hp > 0') && infoSeg.includes('coopRetired'));
  const downSeg = segment(playSeg, "if (ev.kind === 'down')", '// info系');
  check('協力指名: 倒れた時点で情報バーを更新する', downSeg.includes('coopUpdateInfoBar()'));
  const teleSeg = segment(coopSrc, 'function coopTelegraph', 'interface CoopEvent');
  check('協力指名: 予告文でも倒れた・離脱した指名先を出さない',
    teleSeg.includes('hp > 0') && teleSeg.includes('retired'));
}

// ---------- 2(全経路): ダメージ数字の倍速追随 ----------
{
  const start = sceneSrc.indexOf('const DAMAGE_POPUP_HOLD_MS');
  const end = sceneSrc.indexOf('/** 全体攻撃の結果を', start);
  const src = sceneSrc.slice(start, end);
  const children = [];
  const timers = [];
  const makeEl = () => ({
    className: '', textContent: '', style: {}, children: [],
    appendChild(c) { this.children.push(c); },
    remove() { const i = children.indexOf(this); if (i >= 0) children.splice(i, 1); },
  });
  const ctx = {
    console,
    document: { createElement: () => makeEl() },
    damagePopupContainer: {
      appendChild(el) { children.push(el); },
      querySelectorAll: () => [],
    },
    battleCanvas: null,
    window: { battleTimeScale: 2 },
    setTimeout: (fn, ms) => { timers.push(ms); return timers.length; },
    Date, Math,
  };
  vm.createContext(ctx);
  vm.runInContext(`${stripTypeScriptTypes(src)}\nthis.show = showDamagePopup;`, ctx);

  ctx.show(120, false, false, 'enemy', false);
  check('数字倍速: 2倍速では通常の削除が600ms(従来1200ms)',
    timers[timers.length - 1] === 600, String(timers[timers.length - 1]));
  check('数字倍速: 2倍速ではアニメーションが550ms(従来1100ms)',
    children[children.length - 1].style.animationDuration === '550ms',
    children[children.length - 1].style.animationDuration);
  ctx.show(340, true, false, 'enemy', true, null, false, '', '', true);
  check('数字倍速: 2倍速ではとどめの削除が1200ms(従来2400ms)',
    timers[timers.length - 1] === 1200, String(timers[timers.length - 1]));
  check('数字倍速: 会心の震えも同じ倍率で縮める(1150ms, 125ms)',
    children[children.length - 1].style.animationDuration === '1150ms, 125ms',
    children[children.length - 1].style.animationDuration);

  ctx.window.battleTimeScale = 1;
  ctx.show(80, false, true, 'ally', false);
  check('数字倍速: 1倍速では従来どおり1200ms/1100ms',
    timers[timers.length - 1] === 1200
    && children[children.length - 1].style.animationDuration === '1100ms',
    `${timers[timers.length - 1]} ${children[children.length - 1].style.animationDuration}`);
}

// ---------- 3(フィールド): メッセージ期限は戦闘内時計 ----------
{
  const showSeg = segment(fieldSrc, 'function fbShowMessage', 'function fbBuildWhaleMesh');
  check('フィールド: メッセージ期限は戦闘内時計で持つ',
    showSeg.includes('fbState.time') && !showSeg.includes('performance.now()'));
  const hudSeg = segment(fieldSrc, 'function fbSyncHud', 'function fbSyncMeshes');
  check('フィールド: 期限判定も戦闘内時計で行う',
    hudSeg.includes('fbState.time > fbMessageUntil') && !hudSeg.includes('performance.now() > fbMessageUntil'));
  check('フィールド: 戦闘進行はdt上限で止まる(前提確認)',
    fieldSrc.includes('Math.min(dt, 0.05)'));
}

if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全件合格');
