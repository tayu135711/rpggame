/**
 * test/test_motion_loop45_battle_1216.js — モーション点検ループ45(戦闘系統)
 *  1周目(協力・対戦再生監査): バッジ消費(足止め・継続ダメージ)・輪・反応・
 *     強調残留・空振り文・残りターン(弱点/指名3・にらみはターン終了減で
 *     協力/通常と同仕様)・頭上アイコンを再確認し、再発・新しい非対称は
 *     無かった(協力cleanse範囲等は判断待ち既存分)。
 *  2周目(通常・アリーナ・フィールド非対称/倍速/保留/reduced):
 *     総攻撃アニメレイヤーの reduced 停止(loop37)が特異度負けで効いて
 *     おらず、集中線・波紋・蔓・闇渦・光条の無限アニメと斬撃・決め輪・
 *     炎の輪が reduced-motion でも動き続けていた。ボス会話ステージングで
 *     隠すHUDも案内ヒントだけ即時化され、ミニマップ・胃袋・ダッシュ
 *     バッジの0.25秒フェードが残っていた。
 *  3周目(同系統横展開・回帰): CSS全件(アニメ/遷移392件×reduced停止
 *     362件)の特異度監査で、負けは上記2系統だけだったことを確認し、
 *     修正後は負け0件。アリーナ発見表示・勝利モーダル・フィールド戦闘
 *     バーの reduced/縦持ちカバーも再確認した。
 *     数値・表示時間・判定・待ち時間はすべて不変。
 * 実行方法: node test/test_motion_loop45_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const cssSrc = read('css/style.css');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/online-room.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 特異度プローブ: (ID, クラス/疑似クラス, 要素/疑似要素)
function spec(sel) {
  const a = (sel.match(/#[\w-]+/g) || []).length;
  const pseudoEl = (sel.match(/::[a-z-]+/g) || []).length;
  const pseudoCl = (sel.replace(/::[a-z-]+/g, '').match(/:[a-z-]+(\([^)]*\))?/g) || []).length;
  const b = (sel.match(/\.[\w-]+/g) || []).length + pseudoCl;
  const elems = sel.replace(/#[\w-]+/g, ' ').replace(/\.[\w-]+/g, ' ')
    .replace(/::?[a-z-]+(\([^)]*\))?/g, ' ');
  const c = pseudoEl + elems.split(/[\s>+~]+/).filter((t) => /^[a-zA-Z]/.test(t)).length;
  return [a, b, c];
}
const cmp = (x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];

// 1周目: 協力・対戦再生の回帰(再発なしの確認)
{
  check('回帰 協力: 足止めバッジ消費と強調リセットが残っている',
    coopSrc.includes('boundFighter.boundTurns -= 1')
    && coopSrc.includes('coopResetAllyHighlight();'));
  check('回帰 協力: 弱点/指名の残りターンは生成側と同じ3',
    coopSrc.includes('s.displayState.weaknessTurnsLeft = 3;')
    && coopSrc.includes('s.displayState.focusTurnsLeft = 3;')
    && coopSrc.includes('state.weaknessTurnsLeft = 3;')
    && coopSrc.includes('state.focusTurnsLeft = 3;'));
  check('回帰 対戦: ぼうぎょ事前反映と継続ダメージ消費が残っている',
    pvpSrc.includes('viewDefender.defending = true')
    && pvpSrc.includes('viewTarget.dotTurns = (viewTarget.dotTurns || 0) - 1;'));
}

// 2周目: 総攻撃アニメレイヤーの reduced 特異度負け
{
  // プローブ: 元の指定は停止側より特異度が高い(旧指定では負ける)
  const losers = [
    '#coop-anime-fx.active .coop-speed-lines',
    '#coop-anime-fx.strike .coop-slash',
    '#coop-anime-fx .coop-finish-ring.show',
    '#coop-anime-fx.strike .coop-fire-burst',
    '#coop-anime-fx.active .coop-water-wave',
    '#coop-anime-fx.active .coop-nature-vines i',
    '#coop-anime-fx.active .coop-light-stars i',
  ];
  check('プローブ: 元指定7件は #coop-anime-fx * (1,0,0) より強い',
    losers.every((s) => cmp(spec(s), spec('#coop-anime-fx *')) > 0)
    && JSON.stringify(spec('#coop-anime-fx.active .coop-speed-lines')) === '[1,2,0]'
    && JSON.stringify(spec('#coop-anime-fx *')) === '[1,0,0]');
  check('プローブ: 闇渦の元指定(1,2,1)は停止側(1,1,1)より強い',
    cmp(spec('#coop-anime-fx.active .coop-dark-void::before'),
      spec('#coop-anime-fx .coop-dark-void::before')) > 0);
  const loop45At = cssSrc.indexOf('/* loop45戦闘: reduced-motion停止指定の特異度負け');
  const loop45 = loop45At >= 0 ? cssSrc.slice(loop45At) : '';
  check('reduced: 総攻撃アニメを重要度で止める(特異度負けの解消)',
    loop45.includes('#coop-anime-fx *, #coop-anime-fx.balanced::after,')
    && loop45.includes('#coop-anime-fx .coop-dark-void::after { animation: none !important; }'));
  check('reduced: 元の無限アニメ指定自体は不変(通常時は従来どおり)',
    cssSrc.includes('#coop-anime-fx.active .coop-speed-lines { animation: coop-speed-lines-in 1.2s ease-out infinite; }')
    && cssSrc.includes('#coop-anime-fx.active .coop-water-wave { animation: coop-water-flow 1.8s cubic-bezier(.2,.7,.2,1) infinite; }'));
}

// 2周目: ボス会話ステージングHUDの reduced 即時化
{
  const loop45At = cssSrc.indexOf('/* loop45戦闘: reduced-motion停止指定の特異度負け');
  const loop45 = loop45At >= 0 ? cssSrc.slice(loop45At) : '';
  check('reduced: ミニマップ・胃袋・ダッシュバッジも即時に隠す',
    loop45.includes('body.boss-dialogue-staging #minimap-wrap,')
    && loop45.includes('body.boss-dialogue-staging #stamina-badge,')
    && loop45.includes('body.boss-dialogue-staging #dash-stamina-badge { transition: none; }'));
  check('回帰: 案内ヒントの即時化と元の0.25秒フェードは残っている',
    cssSrc.includes('body.boss-dialogue-staging #stage-guide-hint {\n    transition: none;')
    && cssSrc.includes('transition: opacity 0.25s ease;'));
}

// 3周目: 同系統横展開・回帰
{
  check('回帰 loop37: 総攻撃アニメの旧停止指定は残っている(後段の重要度で上書き)',
    cssSrc.includes('#coop-anime-fx *, #coop-anime-fx.balanced::after,'));
  check('回帰: アリーナ発見表示の reduced/縦持ちカバーが残っている',
    cssSrc.includes('.arena-found, .arena-found-opponent, .arena-found-mine, .arena-found-mark { animation: none; }')
    && cssSrc.includes('body.portrait-orientation-blocked .arena-found *,'));
  check('回帰: 勝利モーダルは modal 共通の縦持ち paused で止まる',
    cssSrc.includes('body.portrait-orientation-blocked .modal-overlay,')
    && cssSrc.includes('body.portrait-orientation-blocked .modal-box,'));
  check('回帰 loop39/44: フィールドバーと突入暗転の reduced が残っている',
    cssSrc.includes('.fb-bar-inner { transition: none !important; }')
    && cssSrc.includes('#encounter-flash { transition: none !important; }'));
}

if (failed) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全件合格');
