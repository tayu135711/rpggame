// test_motion_loop28_island_1216.js — モーション点検ループ28 島系統(2026/12/16)の回帰固定
// 1. 合成演出「まぜまぜ中……」: left:50%トースト用の toast-suspense-pulse
//    (translateX(-50%)入り)を流用しており、flex中央配置の文が文字幅の
//    半分だけ左へずれていた。拡大率1.07・周期0.4秒は同じ専用版にする。
// 2. 飾り付け選択リング: 入りは包絡済みだったが、選択解除・配置開始の
//    瞬間に最大不透明度0.95から二値消失していた。目標値へdtで寄せて
//    消し、同じ対象の再選択では現在の濃さから戻す(判定・パルス不変)。
// 3. 飾り付け編集UI(ツールバー/家具ピッカー/配置パネル/ガイド): 入りが
//    二値出現だった。filterのみの field-badge-in .2s で寄せ、中央配置の
//    translateX(-50%) は壊さない。縦持ちpausedにも登録する。
// 4. 島の海面波紋: sin包絡の両端で明るさの速度が最大のまま反転していた。
//    両端15%に速度0の包絡を掛ける(周期・最大0.2・中点・15%時点は不変)。
// 5. CSS一回限り演出の縦持ちpaused漏れ: パーティ詳細バー(0.24秒)・
//    ステータスモーダル(0.25秒)・見出しポップ(0.5秒)。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const decoration = read('js/island-decoration.ts');
const scene = read('js/island-scene.ts');
const css = read('css/style.css');
const smooth = (v) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); };

// 1. 合成テキストの左ずれ
{
  const block = css.slice(css.indexOf('#fusion-reveal-suspense-text {'),
    css.indexOf('#fusion-reveal-suspense-text {') + 600);
  check('1 合成テキストは専用パルスを使う',
    block.includes('animation: fusion-suspense-pulse 0.4s ease-in-out infinite;')
    && !block.includes('animation: toast-suspense-pulse'));
  check('1 専用キーフレームに translateX(-50%) が無い',
    css.includes('@keyframes fusion-suspense-pulse {\n  0%, 100% { transform: scale(1); }\n  50%      { transform: scale(1.07); }\n}'));
  check('1 トースト側のパルスは不変',
    css.includes('@keyframes toast-suspense-pulse {\n  0%, 100% { transform: translateX(-50%) scale(1); }')
    && css.includes('animation: toast-suspense-pulse 0.35s ease-in-out infinite;'));
}

// 2. 選択リングの消える側
{
  check('2 消滅目標値を持ち、モード内では即時に消さない',
    decoration.includes('let decorationSelectionRingEnvTarget = 0;')
    && decoration.includes('if (!decorationModeActive || decorationSelectionRingEnv <= 0) {')
    && decoration.includes('decorationSelectionRingEnvTarget = 0;')
    && decoration.includes('decorationSelectionRingEnvTarget = 1;'));
  check('2 包絡は目標値へdtで寄せ、尽きたら消す',
    decoration.includes('decorationSelectionRingEnv !== decorationSelectionRingEnvTarget')
    && decoration.includes('Math.min(envStep, decorationSelectionRingEnvTarget - decorationSelectionRingEnv)')
    && decoration.includes('if (decorationSelectionRingEnv <= 0 && decorationSelectionRingEnvTarget === 0) {'));
  check('2 消える途中も最後の大きさでパルスを続ける',
    decoration.includes('decorationSelectionRing.scale.setScalar(decorationSelectionRingBaseScale * pulse);'));
  check('2 数値: 0.18秒・基準不透明度0.95/0.16は不変、1フレームの跳びは0.023以下',
    decoration.includes('const DECORATION_ENV_SECONDS = 0.18;')
    && decoration.includes('ring.userData.baseOpacity = 0.95;')
    && decoration.includes('disc.userData.baseOpacity = 0.16;')
    && 0.95 * (smooth(1) - smooth(1 - 1 / 60 / 0.18)) < 0.023);
}

// 3. 飾り付け編集UIの入りとpaused
{
  const count = (css.match(/animation: field-badge-in \.2s ease-out;/g) || []).length;
  check('3 編集UI4面に入り包絡(.2秒)', count >= 4, 'count=' + count);
  for (const sel of ['.decoration-editor-toolbar', '.decoration-picker-panel',
    '.decoration-placement-panel', '.decoration-guide']) {
    check('3 縦持ちpaused: ' + sel,
      css.includes('body.portrait-orientation-blocked ' + sel));
  }
}

// 4. 海面波紋の両端包絡
{
  check('4 波紋の両端15%に包絡',
    scene.includes('* rippleSmooth(progress / 0.15) * rippleSmooth((1 - progress) / 0.15);'));
  const neu = (p) => 0.2 * Math.sin(p * Math.PI) * smooth(p / 0.15) * smooth((1 - p) / 0.15);
  const old = (p) => 0.2 * Math.sin(p * Math.PI);
  check('4 数値: 中点0.2・15%時点は従来同一・両端速度はほぼ0',
    Math.abs(neu(0.5) - 0.2) < 1e-9
    && Math.abs(neu(0.15) - old(0.15)) < 1e-9
    && Math.abs(neu(0.85) - old(0.85)) < 1e-9
    && Math.abs((neu(1) - neu(0.99)) / 0.01) < 0.01
    && Math.abs((old(1) - old(0.99)) / 0.01) > 0.6);
}

// 5. paused漏れ(パーティ詳細・ステータス)
{
  for (const sel of ['.denpa-tab-party .denpa-detail-bar',
    '#denpa-status-modal', '.denpa-levelup-headline']) {
    check('5 縦持ちpaused: ' + sel,
      css.includes('body.portrait-orientation-blocked ' + sel));
  }
  check('5 演出長は不変(0.24/0.25/0.5秒)',
    css.includes('animation: party-detail-slide-in .24s cubic-bezier(.2,.75,.2,1) both;')
    && css.includes('animation: denpa-modal-fadein 0.25s ease-out;')
    && css.includes('animation: denpa-levelup-pop 0.5s cubic-bezier(0.18, 1.4, 0.4, 1);'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
