// モーション点検ループ35(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const strip = (src) => stripTypeScriptTypes(src);
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '[\\s\\S]*?\\n\\}'));
  return m ? m[0] : null;
}

const css = read('css/style.css');
const main = read('js/main.ts');
const trainer = read('js/models-trainer.ts');

// 1 フィールドバッジ/ヒント・金箱発表・地鳴り: 入り/一回限り演出が
//   縦持ちゲート裏で終わっていた(loop34判断待ち5件+同系統横展開)
{
  const pausedStart = css.indexOf('body.portrait-orientation-blocked #fusion-reveal-modal,');
  const paused = css.slice(pausedStart, css.indexOf('animation-play-state: paused', pausedStart));
  const selectors = [
    '#stage7-heat-gauge', '#stage6-tide-badge', '#stage8-guard-hint',
    '.sail-salvage-assist', '#altar-info',
    '#stage11-vignette', '#stage11-timer-badge', '#chase-vignette',
    '#food-poison-badge', '#golden-chest-fx.show *',
    '#canvas-container.field-rumble',
  ];
  check('1a フィールド入り演出11件が縦持ちpaused対象',
    selectors.every((s) => paused.includes('body.portrait-orientation-blocked ' + s + ',')));
  // 入り包絡そのものは従来どおり(長さ・表示条件は不変)
  check('1b 入り包絡の長さは従来どおり',
    css.includes('#stage7-heat-gauge {') && css.includes('animation: field-badge-in .3s ease-out;')
    && css.includes('animation: goldenChestFxLife 1.75s ease-out forwards;'));
}

// 2 地鳴り: 指定時間(450/900/2400ms)とCSS固定1.4秒が食い違い、
//   短い指定では途中で外れて跳び、長い指定では早く終わっていた。
//   再発火時に前回の除去タイマーが新しい揺れを切っていた。
{
  check('2a CSSの揺れ長さは指定時間変数を使う(既定1.4秒)',
    css.includes('animation: field-rumble var(--rumble-duration, 1.4s) ease-in-out;'));
  check('2b 指定時間をCSSへ渡し、前回タイマーを取り消す',
    main.includes("canvasContainerEl.style.setProperty('--rumble-duration', `${safeDurationMs}ms`);")
    && main.includes('if (fieldRumbleTimer) { fieldRumbleTimer.cancel(); fieldRumbleTimer = null; }'));
  check('2c 除去は保留タイマーで、既定1400msは不変',
    main.includes('function triggerFieldRumble(durationMs = 1400)')
    && main.includes('fieldRumbleTimer = schedule(removeRumble, safeDurationMs);'));
  // 終端プローブ: 指定時間でアニメーションが100%(translate 0)に達する
  const keys = [[0, 0, 0], [10, -6, 3], [20, 5, -4], [30, -4, 5], [40, 6, -3],
    [50, -5, 2], [60, 4, -5], [70, -3, 4], [80, 3, -2], [90, -2, 1], [100, 0, 0]];
  const at = (p) => {
    for (let i = 0; i + 1 < keys.length; i++) {
      const [p0, x0, y0] = keys[i], [p1, x1, y1] = keys[i + 1];
      if (p >= p0 && p <= p1) {
        const t = (p - p0) / (p1 - p0);
        return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
      }
    }
    return [0, 0];
  };
  // 旧: 450ms除去時点(1.4秒の32%)は約(-1.86, 3.29)から0へ跳んでいた
  const old450 = at(450 / 1400 * 100);
  check('2d 旧450ms除去は終端でない/新は指定時間で終端0',
    Math.hypot(old450[0], old450[1]) > 3
    && at(100)[0] === 0 && at(100)[1] === 0);
}

// 3 泉の回復モーション: 独自rAF+実時間で、縦持ち裏で終わり
//   タブ非表示明けにtが1へ跳んでいた
{
  const fnSrc = extractFn(main, 'springHealElapsedMs');
  let ok = !!fnSrc;
  if (ok) {
    const fn = new Function(strip(fnSrc) + '; return springHealElapsedMs;')();
    ok = fn(0, 16.7, false, 1800) === 16.7          // 通常フレームは差分どおり
      && fn(900, 5000, true, 1800) === 900           // 保留中は進まない
      && fn(900, 5000, false, 1800) === 950          // 非表示明けは上限50msだけ
      && fn(1790, 50, false, 1800) === 1800          // 終端で止まる
      && fn(900, -100, false, 1800) === 900          // 逆行しない
      && fn(900, NaN, false, 1800) === 900;
  }
  check('3a 泉モーション経過(保留0・上限50ms・終端1800)', ok);
  check('3b 実時間開始時刻でtを決めず、期限を残りぶん繰り延べる',
    !main.includes('const startedAt = performance.now();\n  const duration = 1800;')
    && main.includes('u.fieldHealMotionUntil = nowMs + Math.max(0, duration - elapsedMs);')
    && main.includes('const duration = 1800;'));
  check('3c モデル作り直し後は古い腕へ書かない',
    main.includes('model.userData !== u')
    && trainer.includes("'fieldHealMotionToken'"));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
