/**
 * test/test_battle_text_overlay.js — 戦闘中の文字表示の位置と大きさ (2026/12/13)
 * 実機指摘: 「キーンとひめは からみつかれて うごけない！」のような文字が
 * 画面真ん中に出て、肝心の敵が見えなくなる。セリフと攻撃モーションの被りも確認。
 * 修正(表示のみ。数値・判定・モーションは不変):
 * - 結果テキスト(#battle-result-display): 中央48%・最大38px → ステージ下端・最大25px
 * - 技名バナー(#skill-banner): 中央38%・30px → 下端の字幕位置・最大25px
 * - 必殺カットイン(#skill-cutin): 中央54%・高さ208px・2秒 → 下端・最大150px・1.6秒
 * - ボスのセリフ(#boss-speech): 上部中央14%・最大560px・20px → ボスの右側・最大320px・17px(しっぽは左向き)
 *   → 左端はボスから離れすぎ(実機指摘「これ左すぎますせんか？」)のため
 *     少し中央寄り(左15vw・上96px、スマホ横持ちは左36px・上100px・最大260px)へ
 * - 会心スタンプ/栄養完成/回復コールアウト/総攻撃バナーも中央から端へ
 * - ダメージ数字は一段小さくし、頭上からの距離を広げた
 * 実測は scripts/e2e-battle-text-overlay.mjs (PC 1280x720 / スマホ横持ち 740x360)。
 * 実行方法: node test/test_battle_text_overlay.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const css = read('css/style.css');
const scene = read('js/battle-scene.ts');
const ui = read('js/battle-ui.ts');
const coop = read('js/battle-coop.ts');

/* CSSブロックを取り出す(最初の出現) */
function block(sel) {
  const i = css.indexOf(sel + ' {');
  if (i < 0) return '';
  const j = css.indexOf('}', i);
  return css.slice(i, j);
}

console.log('\n[1. 結果テキストは下端に小さく]');
{
  const b = block('#battle-result-display');
  check('下端(bottom:10px)に置く', /bottom: 10px;/.test(b), b);
  check('中央(top:48%)に戻っていない', !/top: 48%;/.test(b));
  check('中心はコマンド群を避けた空きの真ん中', /left: calc\(\(100% - 302px\) \/ 2\);/.test(b));
  check('スマホ横持ちは逃げ場246pxに合わせる',
    css.includes('#battle-result-display { left: calc((100% - 246px) / 2); max-width: calc(100% - 262px); bottom: 8px; }'));
  const span = block('#battle-result-display span');
  check('文字は最大21px(通常)', /font-size: clamp\(16px, 2\.5vw, 21px\);/.test(span), span);
  check('会心・ボスセリフでも最大25px',
    /#battle-result-display\[data-kind="crit"\] span \{ font-size: clamp\(19px, 3vw, 25px\);/.test(css)
    && /#battle-result-display\[data-kind="bossline"\] span \{ font-size: clamp\(19px, 3vw, 25px\);/.test(css));
  check('表示は1.15秒・bosslineは2.5秒のまま',
    /battle-result-pop 1\.15s/.test(css)
    && /#battle-result-display\[data-kind="bossline"\]\.show \{\s*animation-duration: 2\.5s;/.test(css));
  check('同じ文は行動ステータスにも残る(log→setBattleActionStatus)',
    /function log\(msg: string\): void \{\s*setBattleActionStatus\(msg,/.test(ui));
  check('状態異常の行も結果テキストに出る(情報は消さない)',
    /からみつかれて/.test(ui) && /showBattleResultCentered\(plain, kind\)/.test(ui));
}

console.log('\n[2. 技名バナーは下端の字幕位置に小さく]');
{
  const b = block('#skill-banner');
  check('下端(bottom:60px)に置く', /bottom: 60px;/.test(b), b);
  check('中央(top:38%)に戻っていない', !/top: 38%;/.test(b));
  check('文字は最大25px', /font-size: clamp\(19px, 3\.2vw, 25px\);/.test(block('#skill-banner span')));
  check('表示時間0.85秒は不変', /skill-banner-pop 0\.85s/.test(css));
}

console.log('\n[3. 必殺カットインは下端・小さく・短く]');
{
  const b = block('#skill-cutin');
  check('下端(bottom:12px)に置く', /bottom: 12px;/.test(b), b);
  check('中央(top:54%)に戻っていない', !/top: 54%;/.test(b));
  check('幅はコマンド群を避けた空きまで', /width: calc\(100% - 302px\);/.test(b));
  check('大きい版の高さは最大150px', /#skill-cutin\.big \{\s*height: clamp\(104px, 24vh, 150px\);/.test(css));
  check('大きい版の表示は1.6秒(CSS)', /#skill-cutin\.big\.show \{\s*animation-duration: 1\.6s;/.test(css));
  check('大きい版の表示は1600ms(JSも一致)', /const cutinDurMs = \(big \? 1600 : 1050\)/.test(scene));
  check('スマホ横持ちは帯をさらに低くする(通常64px/大きい版80px)',
    /#skill-cutin \{ width: calc\(100% - 246px\); bottom: 8px; height: 64px; \}/.test(css) &&
    /#skill-cutin\.big \{ height: 80px; \}/.test(css));
}

console.log('\n[4. ボスのセリフはボスの右側に小さく]');
{
  const b = block('#boss-speech');
  check('ボスの右側(top:128px / left:clamp(300px, 66vw, 880px))に置く',
    /top: 128px;/.test(b) && /left: clamp\(300px, 66vw, 880px\);/.test(b), b);
  check('左側(top:96px / left:clamp(80px, 15vw, 220px))に戻っていない',
    !/top: 96px;/.test(b) && !/left: clamp\(80px, 15vw, 220px\);/.test(b));
  check('上部中央(top:14% / left:50%)に戻っていない', !/top: 14%;/.test(b) && !/left: 50%;/.test(b));
  check('幅は最大320px', /max-width: min\(320px, 31vw\);/.test(b));
  check('しっぽは左向きにボスを指す',
    /#boss-speech::after \{[\s\S]{0,300}left: -14px;[\s\S]{0,300}border-right: 14px solid/.test(css));
  check('文字は17px', /\.boss-speech-text \{ display: block; font-size: 17px;/.test(css));
  check('スマホ横持ちはtop:56px・left:64vw・最大240px(ボスの右側)',
    /@media \(orientation: landscape\) and \(max-height: 520px\) \{[\s\S]{0,300}#boss-speech \{ top: 56px; left: 64vw; max-width: min\(240px, 33vw\); \}/.test(css));
  check('クリックは素通り(pointer-events:none)', /pointer-events: none;/.test(b));
}

console.log('\n[5. その他の中央表示も端へ]');
{
  const crit = block('#crit-stamp');
  check('会心スタンプは下端寄り(bottom:116px)・最大28px',
    /bottom: 116px;/.test(crit) && /font-size: clamp\(22px, 3\.6vw, 28px\);/.test(crit), crit);
  const burst = block('#balanced-nutrition-burst');
  check('栄養完成は左端(top:132px / left:12px)',
    /top: 132px;/.test(burst) && /left: 12px;/.test(burst), burst);
  check('回復コールアウトは左端(top:132px / left:12px)',
    /\.battle-resource-callout \{ top: 132px; left: 12px;/.test(css));
  check('総攻撃バナーは下部の字幕位置・最大28px',
    /bottom:calc\(17vh \+ 54px\)/.test(coop) && /font-size:clamp\(18px, 4\.2vw, 28px\)/.test(coop));
  check('総攻撃バナーが上部中央(top:9%)に戻っていない', !/top:9%/.test(coop));
}

console.log('\n[6. ダメージ数字は一段小さく・頭上から離す]');
{
  check('通常30px / 大40px / 弱点38px / 会心46px',
    /\.damage-popup \{\s*position: absolute;\s*font-family: 'Mochiy Pop One', sans-serif;\s*font-size: 30px;/.test(css)
    && /\.damage-popup\.big \{\s*font-size: 40px;/.test(css)
    && /\.damage-popup\.weak \{\s*font-size: 38px;/.test(css)
    && /\.damage-popup\.crit \{\s*font-size: 46px;/.test(css));
  // 2026/12/16 追随(loop12・37621b05): 味方1.35/敵1.55の固定値では大きなボスで数字が
  // 体の中に出るため、モデル実寸(battleModelWorldMetrics の height)+余白0.38 に変わった。
  check('頭上位置はモデル実寸+余白0.38(固定1.35/1.55に戻っていない)',
    /battleModelWorldMetrics\(anchor\)/.test(scene)
    && /worldPos\.y \+= headHeight \+ 0\.38;/.test(scene)
    && !/worldPos\.y \+= side === 'ally' \? 1\.35 : 1\.55;/.test(scene));
  check('とどめの保持表示(2.3秒)は不変', /\.damage-popup\.killing-blow \{\s*animation: damage-float-killing 2\.3s/.test(css));
}

console.log(failed === 0 ? '\n結果: 全て合格' : `\n結果: ${failed}件 不合格`);
process.exit(failed === 0 ? 0 : 1);
