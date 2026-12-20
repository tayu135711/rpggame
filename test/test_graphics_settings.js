/*
  画質設定(js/graphics-settings.ts)と、音量の初期値(js/audio.ts)のテスト (2026/10/16 追加)
   ・「ふつう」が、設定を足す前の描画と同じであること(既存プレイヤーに影響しない)
   ・壊れた保存データでも必ず有効な設定になること
   ・FPS上限が、画面の更新の速さ(60/144/240Hz)に関係なく上限に近い平均になること
   ・配線(HTML・読み込み一覧・FPS上限の呼び出し・移動停止)が抜けていないこと
   ・保存された音量が無い初回起動で、音量が0%にならないこと(2026/10/16に見つけた不具合の再発防止)
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

/* ---- 純粋ロジックを取り出して実行 ---- */
const gfxSrc = read('js/graphics-settings.ts');
const pure = gfxSrc.split('/* <pure> */')[1].split('/* </pure> */')[0];
const code = transformSync('pure.ts', pure).code;
const ctx = {};
vm.createContext(ctx);
vm.runInContext(code + `
  this.api = { GFX_PRESETS, GFX_DEFAULTS, gfxSanitize, gfxDetectPreset, gfxPixelRatioFor, gfxShadowMapSize, gfxBloomScale, gfxShakeScale, gfxFlashScale, gfxHitStopScale, gfxTextSpeedScale, gfxTextSizeScale, gfxCameraDistanceScale, gfxPortraitFov, GFX_PORTRAIT_FOV_MAX, gfxLookStrength, gfxFpsGateStep };`, ctx);
const api = ctx.api;
const J = (v) => JSON.stringify(v);

console.log('\n[graphics-settings] プリセットと既定値');
check('既定値は「ふつう」と同じ(100% / 影ふつう / ブルーム標準 / 雰囲気なし / FPS制限なし)',
  api.GFX_DEFAULTS.renderScale === '1' && api.GFX_DEFAULTS.shadow === 'normal' && api.GFX_DEFAULTS.bloom === 'normal' && api.GFX_DEFAULTS.look === 'off' && api.GFX_DEFAULTS.fpsLimit === 0, J(api.GFX_DEFAULTS));
check('あそびやすさの既定値は、設定を足す前と同じ挙動(ゆれ・ヒットストップ・文字の速さ・大きさ・カメラ距離がすべて倍率1)',
  api.gfxShakeScale(api.GFX_DEFAULTS.shake) === 1 && api.gfxFlashScale(api.GFX_DEFAULTS.flash) === 1 && api.gfxHitStopScale(api.GFX_DEFAULTS.hitStop) === 1 && api.gfxTextSpeedScale(api.GFX_DEFAULTS.textSpeed) === 1
  && api.gfxTextSizeScale(api.GFX_DEFAULTS.textSize) === 1 && api.gfxCameraDistanceScale(api.GFX_DEFAULTS.cameraDistance) === 1);
check('「ふつう」は、設定を足す前の描画と同じ(解像度×1・影1024・ブルーム倍率1・ゆれ倍率1)',
  api.gfxPixelRatioFor(api.GFX_PRESETS.normal.renderScale, 3) === 1 && api.gfxShadowMapSize(api.GFX_PRESETS.normal.shadow) === 1024
  && api.gfxBloomScale(api.GFX_PRESETS.normal.bloom) === 1 && api.gfxShakeScale(api.GFX_DEFAULTS.shake) === 1);
check('「かるい」は「ふつう」より軽い(解像度が低い・影なし・ブルームなし)',
  api.gfxPixelRatioFor(api.GFX_PRESETS.light.renderScale, 1) < 1 && api.gfxShadowMapSize(api.GFX_PRESETS.light.shadow) === 0 && api.gfxBloomScale(api.GFX_PRESETS.light.bloom) === 0);
check('「きれい」は「ふつう」より細かい(解像度が高い・影が大きい)',
  api.gfxPixelRatioFor(api.GFX_PRESETS.high.renderScale, 1) > 1 && api.gfxShadowMapSize(api.GFX_PRESETS.high.shadow) > 1024);
check('雰囲気(ビネット・色味)は、「ふつう」「かるい」では無効、「きれい」でだけ有効',
  api.GFX_PRESETS.light.look === 'off' && api.GFX_PRESETS.normal.look === 'off' && api.GFX_PRESETS.high.look === 'normal');
check('雰囲気の強さは、なし=0、よわい<ふつう(ビネットも色味も)',
  api.gfxLookStrength('off').vignette === 0 && api.gfxLookStrength('off').grade === 0
  && api.gfxLookStrength('weak').vignette > 0 && api.gfxLookStrength('weak').vignette < api.gfxLookStrength('normal').vignette
  && api.gfxLookStrength('weak').grade < api.gfxLookStrength('normal').grade);
check('四隅の暗さは控えめ(最大でも40%まで)で、画面が暗くなりすぎない', api.gfxLookStrength('normal').vignette <= 0.4);
check('文字・カメラ・ヒットストップの倍率が想定どおり',
  api.gfxTextSpeedScale('fast') < 1 && api.gfxTextSpeedScale('fast') > 0 && api.gfxTextSpeedScale('instant') === 0
  && api.gfxTextSizeScale('large') === 1.2 && api.gfxTextSizeScale('xlarge') === 1.4
  && api.gfxCameraDistanceScale('near') < 1 && api.gfxCameraDistanceScale('far') > 1
  && api.gfxHitStopScale('off') === 0 && api.gfxHitStopScale('weak') === 0.5);
check('プリセットを選ぶと、そのプリセットとして判定される', ['light', 'normal', 'high'].every(id => api.gfxDetectPreset({ ...api.GFX_DEFAULTS, ...api.GFX_PRESETS[id] }) === id));
check('1項目でも変えると「カスタム」になる', api.gfxDetectPreset({ ...api.GFX_DEFAULTS, shadow: 'off' }) === 'custom');
check('FPS表示・画面のゆれは、プリセットの判定に影響しない',
  api.gfxDetectPreset({ ...api.GFX_DEFAULTS, showFps: true, shake: 'off' }) === 'normal');
check('「画面に合わせる」は画面の細かさに合わせ、上限2・下限1', api.gfxPixelRatioFor('native', 3) === 2 && api.gfxPixelRatioFor('native', 1.25) === 1.25 && api.gfxPixelRatioFor('native', 0) === 1);

console.log('\n[graphics-settings] 壊れた保存データ');
const D = api.GFX_DEFAULTS;
check('保存データが無い/壊れている場合は既定値', [null, undefined, 'abc', 42, [], {}].every(v => J(api.gfxSanitize(v)) === J(D)));
check('範囲外・型違いの値は、その項目だけ既定値に戻る',
  J(api.gfxSanitize({ renderScale: '9', shadow: 'ultra', bloom: 3, fpsLimit: 144, showFps: 'yes', shake: null })) === J(D));
{
  const all = { renderScale: '1.5', shadow: 'high', bloom: 'weak', look: 'weak', fpsLimit: 30, showFps: true, shake: 'off', flash: 'weak', hitStop: 'weak', cinema: 'weak', textSpeed: 'instant', textSize: 'xlarge', cameraDistance: 'far' };
  check('正しい値は保持される(すべての項目)', J(api.gfxSanitize(all)) === J(all));
}
check('設定を足す前の保存データ(新しい項目が無い)を読んでも、新しい項目は既定値で埋まる',
  J(api.gfxSanitize({ renderScale: '0.75', shadow: 'off', bloom: 'off', fpsLimit: 60, showFps: false, shake: 'normal' }))
  === J({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 60, showFps: false, shake: 'normal', flash: 'normal', hitStop: 'normal', cinema: 'normal', textSpeed: 'normal', textSize: 'normal', cameraDistance: 'normal' }));
check('保存データの fpsLimit が文字列の "60" でも読める', api.gfxSanitize({ fpsLimit: '60' }).fpsLimit === 60);

console.log('\n[graphics-settings] FPS上限(画面の更新の速さごとの平均FPS)');
function avgFps(hz, limit) {
  const st = { nextAt: 0 }; let n = 0; const step = 1000 / hz;
  for (let t = 0; t < 4000; t += step) if (!api.gfxFpsGateStep(st, t, limit)) n++;
  return n / 4;
}
check('制限なしは、画面の更新ごとに毎回描く(144Hz → 約144)', Math.abs(avgFps(144, 0) - 144) <= 1);
check('60Hzの画面で上限60 → 約60(間引かない)', Math.abs(avgFps(60, 60) - 60) <= 1);
check('60Hzの画面で上限30 → 約30', Math.abs(avgFps(60, 30) - 30) <= 1);
check('144Hzの画面で上限60 → 約60(前回からの経過だけで判定すると約48に落ちる)', Math.abs(avgFps(144, 60) - 60) <= 2, `実測: ${avgFps(144, 60)}`);
check('240Hzの画面で上限60 → 約60', Math.abs(avgFps(240, 60) - 60) <= 2);
{
  const st = { nextAt: 0 }; api.gfxFpsGateStep(st, 0, 30);
  api.gfxFpsGateStep(st, 5000, 30); // 5秒止まった後(タブを開き直した等)
  check('長く止まった後に、遅れを取り戻そうとして連続で描かない', api.gfxFpsGateStep(st, 5001, 30) === true);
}

console.log('\n[graphics-settings] 配線');
const html = read('index.html'), mainTs = read('js/main.ts'), srcMain = read('src/main.ts'), sw = read('sw.js'), stage = read('js/island-stage.ts'), cam = read('js/battle-camera.ts');
check('設定画面に、プリセット3つと個別項目(画質6+あそびやすさ6)のボタンがある',
  (html.match(/data-gfx-preset="/g) || []).length === 3
  && ['renderScale', 'shadow', 'bloom', 'look', 'fpsLimit', 'showFps', 'shake', 'flash', 'hitStop', 'cinema', 'textSpeed', 'textSize', 'cameraDistance'].every(k => html.includes(`data-gfx-key="${k}"`)));
check('設定画面の個別項目の選択肢が、保存データの有効な値と一致している',
  ['off', 'weak', 'normal'].every(v => ['bloom', 'look', 'shake', 'flash', 'hitStop', 'cinema'].every(k => new RegExp(`data-gfx-key="${k}"[^]*?data-value="${v}"`).test(html)))
  && ['normal', 'fast', 'instant'].every(v => new RegExp(`data-gfx-key="textSpeed"[^]*?data-value="${v}"`).test(html))
  && ['normal', 'large', 'xlarge'].every(v => new RegExp(`data-gfx-key="textSize"[^]*?data-value="${v}"`).test(html))
  && ['near', 'normal', 'far'].every(v => new RegExp(`data-gfx-key="cameraDistance"[^]*?data-value="${v}"`).test(html)));
check('島のメニューに「設定」ボタンがある', /id="btn-open-settings"/.test(html));
check('main.ts の animate() がFPS上限(graphicsFrameGate)を呼び、起動前に初回適用している',
  /graphicsFrameGate\(\)\) return;/.test(mainTs) && /applyGraphicsSettings\(\)[\s\S]{0,600}?animate\(\);/.test(mainTs));
check('読み込み一覧(src/main.ts)とsw.jsのプリキャッシュに登録され、初回適用は全本完了後に入口が行う(後読み分割)',
  srcMain.indexOf("'js/graphics-settings.ts'") > srcMain.indexOf("'js/main.ts'")
  && sw.includes("'./js/graphics-settings.js'")
  && /applyGraphicsSettings/.test(srcMain)
  && /typeof window\.applyGraphicsSettings === 'function'/.test(mainTs));
check('設定画面が開いている間は島を歩けない(isIslandMenuOpen)', /audio-settings-modal'\)\?\.classList\.contains\('show'\)/.test(stage));
check('戦闘のカメラのゆれに「画面のゆれ」の倍率が掛かっている', /getScreenShakeScale/.test(cam));
check('画面全体のフラッシュ(戦闘・島のモーダル)に「画面のフラッシュ」の倍率が掛かり、なしなら光らない',
  /peak \*= \(typeof window\.getFlashScale === 'function'\)/.test(cam) && /peak \*= \(typeof window\.getFlashScale === 'function'\)/.test(mainTs) && /if \(peak <= 0\.005\) return;/.test(cam));
check('「画面のゆれ」がなしなら、フィールドの地鳴り(triggerFieldRumble)も止まる', /getScreenShakeScale\(\) === 0\) return;/.test(mainTs));
const story = read('js/story.ts'), fx = read('js/battle-effects.ts'), bscene = read('js/battle-scene.ts');
check('会話の文字送りに「文字の速さ」の倍率が掛かり、「すぐ表示」でも主人公の声は流れる',
  /getTextSpeedScale/.test(story) && /getDialogueTypingDelay\(nextChar, prevChar\) \* typingSpeedScale/.test(story) && /if \(isProtagonistLine\) speakDialogueLine/.test(story));
check('島とフィールドの追従カメラに「カメラの距離」の倍率が掛かっている', /getCameraDistanceScale/.test(stage) && /getCameraDistanceScale/.test(mainTs));

console.log('\n[graphics-settings] 縦画面のFOV補正 (2026/12/05 実機報告: 縦画面で寄って見え、戦闘で端の敵が切れた)');
check('横画面(aspect>=1)では基準FOVのまま(見た目を変えない)',
  api.gfxPortraitFov(45, 1) === 45 && api.gfxPortraitFov(45, 2.16) === 45 && api.gfxPortraitFov(42, 1.5) === 42);
check('壊れた縦横比(0・負・NaN)では基準FOVのまま',
  api.gfxPortraitFov(45, 0) === 45 && api.gfxPortraitFov(45, -1) === 45 && api.gfxPortraitFov(45, NaN) === 45);
check('縦画面(390x844相当)ではFOVが広がり、上限78°で頭打ちになる',
  api.gfxPortraitFov(45, 390 / 844) === api.GFX_PORTRAIT_FOV_MAX && api.gfxPortraitFov(42, 390 / 844) === api.GFX_PORTRAIT_FOV_MAX);
check('縦画面でも緩やかな比率(0.75)では上限未満の穏やかな補正になる',
  api.gfxPortraitFov(45, 0.75) > 45 && api.gfxPortraitFov(45, 0.75) < api.GFX_PORTRAIT_FOV_MAX);
check('縦画面の水平視野は、正方形画面の水平視野に近づく(補正前より大幅に広い)',
  (() => { const hFov = (fov, a) => 2 * Math.atan(Math.tan(fov * Math.PI / 360) * a) * 180 / Math.PI;
    const before = hFov(45, 390 / 844), after = hFov(api.gfxPortraitFov(45, 390 / 844), 390 / 844), square = hFov(45, 1);
    return before < 25 && after > square * 0.85 && after <= square; })());
check('縦画面のFOV補正が、フィールド・島・戦闘の3カメラすべてに配線されている',
  /getPortraitFov/.test(mainTs) && /getPortraitFov/.test(stage) && /getPortraitFov/.test(bscene));
check('戦闘カメラは、演出が画角を握っている間は基準FOVを差し替えない',
  /battleBaseFovApplied/.test(bscene) && /Math\.abs\(battleCamera\.fov - battleBaseFovApplied\)/.test(bscene));
check('会話の文字の大きさ(--gfx-text-scale)がCSSに反映される', /#dialogue-text \{ font-size: calc\(14px \* var\(--gfx-text-scale, 1\)\)/.test(read('css/style.css')));
check('ヒットストップは triggerHitStop を通す(通常/強い=55/90ms、会心150ms、撃破110ms)',
  /crit \? 150 : weak \? 110 : big \? 90 : 55/.test(fx) && /triggerHitStop\(hitStopMs\)/.test(fx) && /triggerHitStop\(150\)/.test(cam) && /triggerHitStop\(110\)/.test(fx) && !/setBattleSlowMotion\(0\.04/.test(fx));
check('triggerHitStop は、より長いスローモーション(ボス撃破など)を短く上書きしない', /if \(battleSlowMoUntilReal > now \+ ms\) return;/.test(bscene));
check('雰囲気の後処理は、必要になるまで後処理の列に加えない(「なし」なら今までと同じ列)', /!t\.composer\.__gfxLookPass && look\.vignette > 0/.test(gfxSrc));
check('ブルームも雰囲気もなしの時だけ、後処理を使わない直接描画に切り替える', /gfxSettings\.bloom === 'off' && gfxSettings\.look === 'off'/.test(gfxSrc));
check('設定画面のボックスが画面の高さからはみ出さない(余白ぶんを引いた上限)', /#audio-settings-box \{ max-height: calc\(min\(920px, 92vh\) - 52px\)/.test(read('css/style.css')));

check('低高さの横画面では設定モーダルを画面いっぱいまで広げ、見出しを詰めて項目の表示高さを確保する(スマホ横持ち点検)',
  /@media \(max-height: 520px\) \{[\s\S]*?#audio-settings-box \{ max-height: calc\(100dvh - 16px\); padding: 10px 16px 12px; \}[\s\S]*?#audio-settings-box \.appearance-kicker \{ display: none; \}/.test(read('css/style.css')));
check('低高さのあそぶタブでcinemaの「ふつう」が絞られず文字がはみ出さない幅配分になっている(740x360で5pxはみ出しの回帰防止)',
  /\.gfx-seg\[data-gfx-key="cinema"\] button:nth-child\(1\) \{ flex: 0\.7; \}/.test(read('css/style.css'))
  && /\.gfx-seg\[data-gfx-key="cinema"\] button:nth-child\(2\) \{ flex: 1\.3; \}/.test(read('css/style.css'))
  && /\.gfx-seg\[data-gfx-key="cinema"\] button:nth-child\(3\) \{ flex: 1; \}/.test(read('css/style.css'))
  && /\.settings-grid \.gfx-row \{ grid-template-columns: 56px minmax\(0, 1fr\);/.test(read('css/style.css'))
  && /\.gfx-seg\[data-gfx-key="textSpeed"\] button:nth-child\(3\) \{ flex: 1\.32; \}/.test(read('css/style.css')));
check('低高さでも設定タブ・とじる・引き継ぎの折りたたみ見出しはタップ対象40px以上を維持する',
  /#settings-tabs \.cooking-tab \{ min-height: 40px;/.test(read('css/style.css'))
  && /#audio-settings-box > \.audio-settings-close \{ min-height: 40px;/.test(read('css/style.css'))
  && /#cloud-settings-section summary, #file-backup-details summary \{\s*min-height: 40px;/.test(read('css/style.css')));

console.log('\n[audio] 保存された音量が無い初回起動');
const audioSrc = read('js/audio.ts');
const fn = audioSrc.match(/function readStoredAudioVolume[\s\S]*?\n\}/)[0];
const read1 = (stored) => {
  const c = { localStorage: { getItem: (k) => (k in stored ? stored[k] : null) } };
  vm.createContext(c);
  vm.runInContext(transformSync('v.ts', fn).code + '; this.out = (k, f) => readStoredAudioVolume(k, f);', c);
  return c.out;
};
check('保存値が無い時は既定値(音楽0.4 / 効果音0.5)になり、0%で始まらない', read1({})('capture-rpg-bgm-volume', 0.4) === 0.4 && read1({})('capture-rpg-sfx-volume', 0.5) === 0.5);
check('空文字の時も既定値', read1({ a: '' })('a', 0.4) === 0.4);
check('本人が0%にした場合(保存値 "0")は0のまま尊重される', read1({ a: '0' })('a', 0.4) === 0);
check('保存された値はそのまま使われ、0〜1に収まる', read1({ a: '0.3' })('a', 0.4) === 0.3 && read1({ a: '7' })('a', 0.4) === 1 && read1({ a: '-2' })('a', 0.4) === 0);
check('数値でない保存値は既定値', read1({ a: 'abc' })('a', 0.4) === 0.4);

console.log('\n=====================================');
console.log(`Total: ${passed + failed}, Passed: ${passed}, Failed: ${failed}`);
console.log('=====================================');
process.exit(failed ? 1 : 0);
