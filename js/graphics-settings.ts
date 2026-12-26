/* =========================================================
   graphics-settings.ts — 画質・処理の重さの設定 (2026/10/16 追加)

   「処理を軽くしたい端末」と「性能の高いPCでもっときれいに遊びたい人」の両方に
   合わせられるよう、鳴潮の設定画面(グラフィックプリセットで一括変更+個別項目)を
   手本にして、次の項目を端末ごとに保存する。

     画質プリセット … かるい / ふつう / きれい (下の4項目を一括で切り替える)
     解像度         … 75% / 100% / 150% / 画面に合わせる
     影             … なし / ふつう / きれい
     まぶしさ(光のにじみ=ブルーム) … なし / よわい / ふつう
     最大FPS        … 30 / 60 / 制限なし(画面の更新に合わせる)
     FPS表示        … オフ / オン
     雰囲気(ビネット・色味) … なし / よわい / ふつう (四隅を少し暗くし、色味を整える。「きれい」でだけ標準で有効)
     画面のゆれ     … なし / よわい / ふつう (戦闘のカメラのゆれ。フィールドの地鳴りも「なし」で止まる)
     画面のフラッシュ … なし / よわい / ふつう (攻撃・必殺技などで画面全体が光る強さ)
     ヒットストップ … なし / よわい / ふつう (着弾の瞬間に演出の時間を止める長さ)
     文字の速さ     … ふつう / はやい / すぐ表示 (会話の主人公のセリフの文字送り)
     文字の大きさ   … ふつう / 大きい / 最大 (会話ウィンドウ)
     カメラの距離   … 近い / ふつう / 遠い (島とフィールドの追従カメラ)

   重要: 「ふつう」は、この設定を足す前の描画と完全に同じ(解像度100%・影1024・ブルームそのまま・
   FPS制限なし)。既存のプレイヤーは何も変わらず、変えたい人だけが変える。

   構成:
     ・<pure> 〜 </pure> の中は画面にも描画にも触らない純粋なロジック(test/test_graphics_settings.js で検証)
     ・applyGraphicsSettings() が、フィールド/島/戦闘の3つの描画に設定を反映する
       (main.ts の末尾から1回呼ばれ、設定を変えるたびにも呼ばれる)
     ・graphicsFrameGate() が main.ts の animate() の先頭でFPS上限と表示を担当する
========================================================= */

/* <pure> */
type GfxRenderScale = '0.75' | '1' | '1.5' | 'native';
type GfxShadow = 'off' | 'normal' | 'high';
type GfxLevel = 'off' | 'weak' | 'normal';
type GfxFpsLimit = 0 | 30 | 60; // 0 = 制限なし(画面の更新に合わせる)
type GfxTextSpeed = 'normal' | 'fast' | 'instant';
type GfxTextSize = 'normal' | 'large' | 'xlarge';
type GfxCameraDistance = 'near' | 'normal' | 'far';

interface GfxSettings {
  renderScale: GfxRenderScale;
  shadow: GfxShadow;
  bloom: GfxLevel;
  look: GfxLevel;
  fpsLimit: GfxFpsLimit;
  showFps: boolean;
  shake: GfxLevel;
  flash: GfxLevel;
  hitStop: GfxLevel;
  cinema: GfxLevel; // 技のカメラ演出(2026/11/15): なし / かんたん(着弾のアップだけ) / ふつう(顔のアップ・横から・着弾+通常こうげきの短いアップ)
  textSpeed: GfxTextSpeed;
  textSize: GfxTextSize;
  cameraDistance: GfxCameraDistance;
}

type GfxPresetId = 'light' | 'normal' | 'high';
type GfxPresetValues = Pick<GfxSettings, 'renderScale' | 'shadow' | 'bloom' | 'look' | 'fpsLimit'>;

const GFX_STORAGE_KEY = 'capture-rpg-graphics-v1';

const GFX_PRESETS: Record<GfxPresetId, GfxPresetValues> = {
  // 処理がおもい端末向け: 解像度を下げ、影とブルーム(いちばん重い後処理)を切る
  light:  { renderScale: '0.75', shadow: 'off',    bloom: 'off',    look: 'off',    fpsLimit: 60 },
  // これまでと同じ見た目・負荷
  normal: { renderScale: '1',    shadow: 'normal', bloom: 'normal', look: 'off',    fpsLimit: 0 },
  // 性能の高いPC向け: 1.5倍の解像度で描いて縮小(ギザギザが減る)+影を細かく+四隅を暗くして色味を整える
  high:   { renderScale: '1.5',  shadow: 'high',   bloom: 'normal', look: 'normal', fpsLimit: 0 },
};

const GFX_DEFAULTS: GfxSettings = {
  ...GFX_PRESETS.normal,
  showFps: false,
  shake: 'normal',
  flash: 'normal',
  hitStop: 'normal',
  cinema: 'normal',
  textSpeed: 'normal',
  textSize: 'normal',
  cameraDistance: 'normal',
};

const GFX_RENDER_SCALES: GfxRenderScale[] = ['0.75', '1', '1.5', 'native'];
const GFX_SHADOWS: GfxShadow[] = ['off', 'normal', 'high'];
const GFX_LEVELS: GfxLevel[] = ['off', 'weak', 'normal'];
const GFX_FPS_LIMITS: GfxFpsLimit[] = [0, 30, 60];
const GFX_TEXT_SPEEDS: GfxTextSpeed[] = ['normal', 'fast', 'instant'];
const GFX_TEXT_SIZES: GfxTextSize[] = ['normal', 'large', 'xlarge'];
const GFX_CAMERA_DISTANCES: GfxCameraDistance[] = ['near', 'normal', 'far'];

/** 保存データや外部入力を、必ず有効な値だけの設定に直す(壊れた値・古い値は既定値に戻す) */
function gfxSanitize(raw: any): GfxSettings {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const pick = <T,>(list: T[], value: any, fallback: T): T => (list.includes(value) ? value : fallback);
  return {
    renderScale: pick(GFX_RENDER_SCALES, String(src.renderScale), GFX_DEFAULTS.renderScale),
    shadow: pick(GFX_SHADOWS, src.shadow, GFX_DEFAULTS.shadow),
    bloom: pick(GFX_LEVELS, src.bloom, GFX_DEFAULTS.bloom),
    look: pick(GFX_LEVELS, src.look, GFX_DEFAULTS.look),
    fpsLimit: pick(GFX_FPS_LIMITS, Number(src.fpsLimit), GFX_DEFAULTS.fpsLimit),
    showFps: src.showFps === true,
    shake: pick(GFX_LEVELS, src.shake, GFX_DEFAULTS.shake),
    flash: pick(GFX_LEVELS, src.flash, GFX_DEFAULTS.flash),
    hitStop: pick(GFX_LEVELS, src.hitStop, GFX_DEFAULTS.hitStop),
    cinema: pick(GFX_LEVELS, src.cinema, GFX_DEFAULTS.cinema),
    textSpeed: pick(GFX_TEXT_SPEEDS, src.textSpeed, GFX_DEFAULTS.textSpeed),
    textSize: pick(GFX_TEXT_SIZES, src.textSize, GFX_DEFAULTS.textSize),
    cameraDistance: pick(GFX_CAMERA_DISTANCES, src.cameraDistance, GFX_DEFAULTS.cameraDistance),
  };
}

/** 今の4項目がどのプリセットと一致するか。どれとも違えば 'custom' */
function gfxDetectPreset(s: GfxSettings): GfxPresetId | 'custom' {
  const ids = Object.keys(GFX_PRESETS) as GfxPresetId[];
  for (const id of ids) {
    const p = GFX_PRESETS[id];
    if (p.renderScale === s.renderScale && p.shadow === s.shadow && p.bloom === s.bloom && p.look === s.look && p.fpsLimit === s.fpsLimit) return id;
  }
  return 'custom';
}

/** 描画の細かさ。'native' は画面の細かさ(devicePixelRatio)に合わせる(重くなりすぎないよう上限2) */
function gfxPixelRatioFor(scale: GfxRenderScale, devicePixelRatio: number): number {
  if (scale === 'native') return Math.max(1, Math.min(devicePixelRatio || 1, 2));
  return parseFloat(scale);
}

/** 影の解像度。0なら影を落とさない */
function gfxShadowMapSize(level: GfxShadow): number {
  return level === 'off' ? 0 : level === 'high' ? 2048 : 1024;
}

/** ブルームの強さの倍率(off の時は後処理そのものを使わない) */
function gfxBloomScale(level: GfxLevel): number {
  return level === 'weak' ? 0.5 : level === 'normal' ? 1 : 0;
}

/** 戦闘のカメラのゆれの倍率 */
function gfxShakeScale(level: GfxLevel): number {
  return level === 'weak' ? 0.5 : level === 'normal' ? 1 : 0;
}

/**
 * 画面全体のフラッシュ(攻撃・必殺技などで画面が一瞬光る演出)の強さの倍率。
 * 総攻撃のように連続して光ると、目が疲れる・まぶしいという人がいるので、弱める/切れるようにする。
 */
function gfxFlashScale(level: GfxLevel): number {
  return level === 'weak' ? 0.5 : level === 'normal' ? 1 : 0;
}

/** ヒットストップ(着弾で時間を止める長さ)の倍率 */
function gfxHitStopScale(level: GfxLevel): number {
  return level === 'weak' ? 0.5 : level === 'normal' ? 1 : 0;
}

/** 文字送りの間隔の倍率。0 は「1文字ずつ出さず、すぐ全部表示」 */
function gfxTextSpeedScale(speed: GfxTextSpeed): number {
  return speed === 'fast' ? 0.45 : speed === 'instant' ? 0 : 1;
}

/** 会話ウィンドウの文字の大きさの倍率 */
function gfxTextSizeScale(size: GfxTextSize): number {
  return size === 'large' ? 1.2 : size === 'xlarge' ? 1.4 : 1;
}

/** 島・フィールドの追従カメラの距離の倍率 */
function gfxCameraDistanceScale(distance: GfxCameraDistance): number {
  return distance === 'near' ? 0.85 : distance === 'far' ? 1.2 : 1;
}

/** 縦画面で広げる画角(FOV)の上限。これ以上広げると魚眼のように歪んで見える */
const GFX_PORTRAIT_FOV_MAX = 78;

/**
 * 画面の縦横比に合わせた実効FOV(縦方向の画角)。
 * 2026/12/05 追加(実機報告): FOVを固定したまま aspect だけ変えると、縦画面では
 * 水平視野が極端に狭くなる(FOV45・aspect 0.46 では水平約22°。横画面では約79°)。
 * そのため縦画面では「カメラの距離」を遠いにしても寄って見え、フィールドでは
 * キャラが画面外へ出やすく、戦闘では端の敵が半分切れていた。
 * aspect >= 1 では基準FOVのまま(横画面の見た目は変えない)。aspect < 1 では
 * 「正方形画面(aspect=1)のときの水平視野」と同じになるよう縦FOVを広げ、
 * 歪みが出る手前の GFX_PORTRAIT_FOV_MAX で頭打ちにする。
 */
function gfxPortraitFov(baseFov: number, aspect: number): number {
  if (!isFinite(baseFov) || baseFov <= 0) return baseFov;
  if (!isFinite(aspect) || aspect <= 0 || aspect >= 1) return baseFov;
  const halfTan = Math.tan((baseFov * Math.PI / 180) / 2) / aspect;
  const widened = Math.atan(halfTan) * 2 * 180 / Math.PI;
  return Math.min(GFX_PORTRAIT_FOV_MAX, Math.max(baseFov, widened));
}

/** 雰囲気(ビネット=四隅の暗さ / 色味の整え方)の強さ。off は両方0(後処理を使わない) */
function gfxLookStrength(level: GfxLevel): { vignette: number; grade: number } {
  return level === 'weak' ? { vignette: 0.16, grade: 0.5 } : level === 'normal' ? { vignette: 0.3, grade: 1 } : { vignette: 0, grade: 0 };
}

/**
 * FPS上限のための「この描画フレームを飛ばすか」の判定。
 * 単純に「前回から一定時間たつまで飛ばす」にすると、144Hzの画面で上限60にした時に
 * 画面の更新の倍数にずれて約48fpsまで落ちてしまう。次に描いてよい時刻(nextAt)を一定間隔ずつ
 * 進める方式にして、平均がちゃんと上限に近づくようにしている。
 */
function gfxFpsGateStep(state: { nextAt: number }, nowMs: number, limit: number): boolean {
  if (!limit || limit <= 0) {
    state.nextAt = nowMs;
    return false; // 制限なし: 飛ばさない
  }
  const interval = 1000 / limit;
  if (nowMs < state.nextAt - 1) return true; // まだ早い: 飛ばす(1msは時計の誤差の余裕)
  // 描く。次の時刻は一定間隔ぶん進める。遅れが2フレーム分を超えたら追いつこうとせず今に合わせ直す
  state.nextAt = (nowMs - state.nextAt > interval * 2) ? nowMs + interval : state.nextAt + interval;
  return false;
}
/* </pure> */

/* ---------------------------------------------------------
   現在の設定(端末ごとに localStorage へ保存)
--------------------------------------------------------- */
function gfxLoadSettings(): GfxSettings {
  try {
    const raw = localStorage.getItem(GFX_STORAGE_KEY);
    return gfxSanitize(raw ? JSON.parse(raw) : null);
  } catch (err) {
    return gfxSanitize(null);
  }
}

function gfxSaveSettings(): void {
  try { localStorage.setItem(GFX_STORAGE_KEY, JSON.stringify(gfxSettings)); } catch (err) { /* 保存できなくても今回は反映する */ }
}

let gfxSettings: GfxSettings = gfxLoadSettings();
let gfxApplied = false; // main.ts の末尾の初回適用が終わるまで、設定変更を実際の描画へは反映しない
const gfxGateState = { nextAt: 0 };

/* ---------------------------------------------------------
   描画への反映
--------------------------------------------------------- */
interface GfxTarget {
  name: string;
  renderer: any;
  composer: any;
  sun: any;
  bloom: any;
  resize: () => void;
}

/** フィールド(main.ts)・島・戦闘の、3つの「レンダラー+ブルーム」の組。呼ぶ時点で3つとも作られていること */
function gfxTargets(): GfxTarget[] {
  return [
    {
      name: 'field', renderer, composer, sun, bloom: bloomPass,
      resize: () => { renderer.setSize(window.innerWidth, window.innerHeight); composer.setSize(window.innerWidth, window.innerHeight); },
    },
    { name: 'island', renderer: islandRenderer, composer: islandComposer, sun: islandSun, bloom: islandBloomPass, resize: () => resizeIslandCanvas() },
    { name: 'battle', renderer: battleRenderer, composer: battleComposer, sun: battleSun, bloom: battleBloomPass, resize: () => resizeBattleCanvas() },
  ];
}

/**
 * 雰囲気(ビネット+色味)の後処理シェーダー。ブルームの後に1枚だけ足す。
 *  ・ビネット: 画面の四隅を少し暗くして、中央(主人公や敵)に目が行くようにする
 *  ・色味: 彩度・コントラストをほんの少し上げ、明るい所をわずかに暖色、暗い所をわずかに寒色へ寄せる
 * 色を変える処理なので「なし」が標準。無効の時は後処理の列に加えない(最初から作らない)ので、今までと完全に同じ描画になる。
 */
const GFX_LOOK_SHADER = {
  uniforms: { tDiffuse: { value: null }, uVignette: { value: 0 }, uGrade: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: [
    'uniform sampler2D tDiffuse; uniform float uVignette; uniform float uGrade; varying vec2 vUv;',
    'void main() {',
    '  vec4 c = texture2D(tDiffuse, vUv);',
    '  vec3 col = c.rgb;',
    '  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));',
    '  col = mix(vec3(luma), col, 1.0 + 0.10 * uGrade);',
    '  col = (col - 0.5) * (1.0 + 0.06 * uGrade) + 0.5;',
    '  col += vec3(0.012, 0.004, -0.010) * uGrade * smoothstep(0.4, 1.0, luma);',
    '  col += vec3(-0.008, 0.0, 0.012) * uGrade * (1.0 - smoothstep(0.0, 0.4, luma));',
    '  vec2 d = (vUv - 0.5) * vec2(1.0, 0.9);',
    '  float v = smoothstep(0.35, 0.95, length(d) * 1.25);',
    '  col *= 1.0 - uVignette * v;',
    '  gl_FragColor = vec4(col, c.a);',
    '}',
  ].join('\n'),
};

/**
 * ブルームも雰囲気も「なし」の時は、後処理(ブルームの何枚もの重ねがけ)を丸ごと使わず、
 * ブルームを足す前と同じ直接の描画(renderer.render)に切り替える。
 * 2026/09/30 にトーンマッピング/出力をリニアに統一済みなので、見た目の色は変わらない。
 * composer.render を差し替えるだけなので、呼び出し側(main.ts等)は変更不要。
 * (ブルームだけ「なし」で雰囲気を使う場合は、ブルームの段だけを無効にして後処理の列で描く)
 */
function gfxWrapComposerOnce(target: GfxTarget): void {
  const comp = target.composer;
  if (comp.__gfxWrapped) return;
  comp.__gfxWrapped = true;
  const original = comp.render.bind(comp);
  comp.render = function (deltaTime?: number) {
    if (gfxSettings.bloom === 'off' && gfxSettings.look === 'off') {
      const renderPass = comp.passes && comp.passes[0];
      if (renderPass && renderPass.scene && renderPass.camera) {
        target.renderer.render(renderPass.scene, renderPass.camera);
        return;
      }
    }
    original(deltaTime);
  };
}

function applyGraphicsSettings(): void {
  const s = gfxSettings;
  const ratio = gfxPixelRatioFor(s.renderScale, window.devicePixelRatio || 1);
  const shadowSize = gfxShadowMapSize(s.shadow);
  const bloomScale = gfxBloomScale(s.bloom);
  const look = gfxLookStrength(s.look);

  for (const t of gfxTargets()) {
    gfxWrapComposerOnce(t);

    // 解像度: レンダラーとコンポーザー(ブルームの作業用画面)の両方を同じ倍率にして、サイズを張り直す
    if (t.renderer.getPixelRatio() !== ratio) {
      t.renderer.setPixelRatio(ratio);
      t.composer._pixelRatio = ratio;
      t.resize();
    }

    // 影: 光(太陽)が影を落とすかどうか、影の細かさ(解像度)
    if (t.sun) {
      t.sun.castShadow = shadowSize > 0;
      if (shadowSize > 0 && t.sun.shadow.mapSize.x !== shadowSize) {
        t.sun.shadow.mapSize.set(shadowSize, shadowSize);
        if (t.sun.shadow.map) { t.sun.shadow.map.dispose(); t.sun.shadow.map = null; } // 次の描画で新しい大きさで作り直す
      }
      // 2026/12/05 追加: 影マップの更新を止めている場面 (フィールドの停止状態・
      // 島のデコモード) で設定が変わると、破棄した影マップが再描画されず影が
      // 消えたままになる。次の描画で1回だけ描き直すよう印を付ける
      // (毎フレーム更新している場面では needsUpdate は無視されるので無害)。
      if (t.renderer && t.renderer.shadowMap && t.renderer.shadowMap.enabled) {
        t.renderer.shadowMap.needsUpdate = true;
      }
    }

    // ブルームの強さ(元の強さは最初に覚えておく)。なしの場合は gfxWrapComposerOnce 側で後処理ごと飛ばす
    if (t.bloom) {
      if (t.bloom.__gfxBaseStrength === undefined) t.bloom.__gfxBaseStrength = t.bloom.strength;
      if (bloomScale > 0) t.bloom.strength = t.bloom.__gfxBaseStrength * bloomScale;
      t.bloom.enabled = bloomScale > 0; // 雰囲気だけ使う時は、ブルームの段だけ飛ばす
    }

    // 雰囲気(ビネット+色味): 必要になった時に初めて後処理の列へ加える(「なし」のままなら今までと完全に同じ列)
    if (!t.composer.__gfxLookPass && look.vignette > 0) {
      const pass = new THREE.ShaderPass(GFX_LOOK_SHADER);
      t.composer.addPass(pass);
      t.composer.__gfxLookPass = pass;
    }
    const lookPass = t.composer.__gfxLookPass;
    if (lookPass) {
      lookPass.enabled = look.vignette > 0;
      lookPass.uniforms.uVignette.value = look.vignette;
      lookPass.uniforms.uGrade.value = look.grade;
    }
  }

  gfxApplied = true;
  gfxUpdateFpsVisibility();
}

/* ---------------------------------------------------------
   FPS上限・FPS表示 (main.ts の animate() の先頭から毎フレーム呼ぶ)
   戻り値 true = このフレームは描かずに飛ばす
--------------------------------------------------------- */
let gfxFpsEl: HTMLElement | null = null;
let gfxFpsFrames = 0;
let gfxFpsWindowStart = 0;

function gfxUpdateFpsVisibility(): void {
  if (!gfxFpsEl) {
    gfxFpsEl = document.createElement('div');
    gfxFpsEl.id = 'gfx-fps';
    gfxFpsEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(gfxFpsEl);
  }
  gfxFpsEl.style.display = gfxSettings.showFps ? 'block' : 'none';
  gfxFpsFrames = 0;
  gfxFpsWindowStart = performance.now();
}

function graphicsFrameGate(): boolean {
  const now = performance.now();
  if (gfxFpsGateStep(gfxGateState, now, gfxSettings.fpsLimit)) return true;
  if (gfxSettings.showFps && gfxFpsEl) {
    gfxFpsFrames++;
    const elapsed = now - gfxFpsWindowStart;
    if (elapsed >= 500) {
      gfxFpsEl.textContent = `${Math.round(gfxFpsFrames * 1000 / elapsed)} FPS`;
      gfxFpsFrames = 0;
      gfxFpsWindowStart = now;
    }
  }
  return false;
}

/* ---------------------------------------------------------
   設定画面(#audio-settings-modal。タイトルの「設定」と島のメニューの「設定」で共通)
--------------------------------------------------------- */
const GFX_PRESET_LABELS: Record<GfxPresetId | 'custom', string> = {
  light: 'かるい', normal: 'ふつう', high: 'きれい', custom: 'カスタム（個別に調整中）',
};

function gfxRefreshSettingsUi(): void {
  const s = gfxSettings;
  const current = gfxDetectPreset(s);
  document.querySelectorAll<HTMLButtonElement>('[data-gfx-preset]').forEach(btn => {
    const on = btn.dataset.gfxPreset === current;
    btn.classList.toggle('selected', on);
    btn.setAttribute('aria-pressed', String(on));
  });
  const note = document.getElementById('gfx-preset-note');
  if (note) note.textContent = `いまの画質： ${GFX_PRESET_LABELS[current]}`;
  document.querySelectorAll<HTMLElement>('.gfx-seg[data-gfx-key]').forEach(group => {
    const key = group.dataset.gfxKey as keyof GfxSettings;
    const value = String((s as any)[key]);
    group.querySelectorAll<HTMLButtonElement>('button[data-value]').forEach(btn => {
      const on = btn.dataset.value === value;
      btn.classList.toggle('selected', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  });
}

/** 描画に関係なく、CSSだけで反映できる設定(会話ウィンドウの文字の大きさ) */
function gfxApplyUiSettings(): void {
  document.documentElement.style.setProperty('--gfx-text-scale', String(gfxTextSizeScale(gfxSettings.textSize)));
}

function gfxChangeSettings(patch: Partial<GfxSettings>): void {
  gfxSettings = gfxSanitize({ ...gfxSettings, ...patch });
  gfxSaveSettings();
  gfxApplyUiSettings();
  if (gfxApplied) {
    try { applyGraphicsSettings(); } catch (err) { console.warn('[graphics-settings] 反映に失敗しました', err); }
  }
  gfxRefreshSettingsUi();
}

// 2026/12/13 追加: 設定を「あそびかた設定」と「セーブ」の2タブに分ける (一画面一機能)
function gfxSetSettingsTab(tab: string, justSwitched = false): void { // loop56島: 実際に替わったときだけ印を付ける
  document.querySelectorAll<HTMLButtonElement>('#settings-tabs .cooking-tab').forEach(t => {
    const on = t.dataset.settingsTab === tab;
    t.classList.toggle('active', on); t.setAttribute('aria-selected', String(on));
  });
  document.querySelectorAll<HTMLElement>('[data-settings-panel]').forEach(p => {
    const show = p.dataset.settingsPanel === tab;
    p.style.display = show ? '' : 'none';
    p.classList.remove('just-switched');
    if (show && justSwitched) { void p.offsetWidth; p.classList.add('just-switched'); }
  });
  const scroll = document.querySelector<HTMLElement>('#audio-settings-box .settings-scroll');
  if (scroll) scroll.scrollTop = 0;
}

let gfxSettingsPreviouslyFocused: HTMLElement | null = null;

function gfxOpenSettings(): void {
  const modal = document.getElementById('audio-settings-modal');
  if (!modal) return;
  // 2026/12/20 夜のバグ点検: Tabで後ろのタイトルボタンへフォーカスが
  // 抜けて押せてしまった。開いたら中へフォーカスを移し、閉じたら戻す。
  const active = document.activeElement as HTMLElement | null;
  if (active && active !== document.body && !modal.contains(active)) {
    gfxSettingsPreviouslyFocused = active;
  }
  gfxSetSettingsTab('play');
  gfxRefreshSettingsUi();
  // 2026/12/15 修正(セーブ夜間点検): 表示名の取得は設定画面を開いたときだけにする
  const cs = (window as any).CloudSave;
  // タイトルの設定アイコンから直接開いた場合も発行・練習ボタンが効くよう配線する(1回だけ)
  if (cs && typeof cs.wireSettings === 'function') cs.wireSettings();
  // 2026/12/19 追加(セーブ点検): セーブの状態表示は開くたびに描き直す
  // (別タブや再読み込み後の変化を取りこぼさない)。
  if (cs && typeof cs.renderSettings === 'function') cs.renderSettings();
  if (cs && typeof cs.refreshDisplayName === 'function') cs.refreshDisplayName();
  // 2026/12/19 追加: 「もうひとつの続きに戻す」入口は開くたびに控えの有無を見直す
  if (typeof (window as any).refreshConflictBackupEntry === 'function') (window as any).refreshConflictBackupEntry();
  // 2026/12/20 全体バグ点検: 折りたたみを開いたまま閉じると、次に
  // 開いたときも開いたままでタブがスクロール必須になっていた。
  // 開くたびに折りたたみを閉じて、スクロールなしの状態から始める。
  modal.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open'));
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');
  document.querySelector<HTMLButtonElement>('#settings-tabs .cooking-tab.active')?.focus();
}

function gfxCloseSettings(): void {
  const modal = document.getElementById('audio-settings-modal');
  if (!modal) return;
  modal.classList.remove('show');
  modal.setAttribute('aria-hidden', 'true');
  // 2026/12/25修正(周AT): 設定の中でセーブが増減しても、閉じボタン以外の
  // 経路(Esc・外側タップ)ではタイトルの「つづきから」表示が古いままだった。
  // 閉じ処理を一本化したここで、どの経路でも出し分けを合わせ直す。
  if (typeof (window as any).refreshTitleSaveButtons === 'function') (window as any).refreshTitleSaveButtons();
  const prev = gfxSettingsPreviouslyFocused;
  gfxSettingsPreviouslyFocused = null;
  // 2026/12/26修正(周DN点検): 島メニューから開いた場合、戻り先の
  // 「設定」ボタンは閉じたドロップダウンの中(visibility:hidden)で、
  // focus() が効かず焦点が body へ落ちていた。メニューのトグルへ戻す。
  const closedPanel = prev && typeof prev.closest === 'function'
    ? prev.closest('#island-menu-dropdown-panel') : null;
  if (closedPanel && !closedPanel.classList.contains('open')) {
    document.getElementById('btn-island-menu-toggle')?.focus();
  } else if (prev && document.contains(prev)
    && typeof prev.focus === 'function') {
    prev.focus();
  }
}

function gfxInitSettingsUi(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-gfx-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = GFX_PRESETS[btn.dataset.gfxPreset as GfxPresetId];
      if (preset) gfxChangeSettings(preset);
    });
  });
  document.querySelectorAll<HTMLElement>('.gfx-seg[data-gfx-key]').forEach(group => {
    const key = group.dataset.gfxKey as keyof GfxSettings;
    group.querySelectorAll<HTMLButtonElement>('button[data-value]').forEach(btn => {
      btn.addEventListener('click', () => {
        const raw = btn.dataset.value as string;
        const value = (key === 'showFps') ? raw === 'true' : raw;
        gfxChangeSettings({ [key]: value } as Partial<GfxSettings>);
      });
    });
  });
  // 島のメニュー(プルダウン)の「設定」
  // (イベントは止めない: プルダウンが「メニュー内のボタンを押したら閉じる」処理を、そのまま働かせる)
  document.getElementById('btn-open-settings')?.addEventListener('click', () => gfxOpenSettings());
  document.querySelectorAll<HTMLButtonElement>('#settings-tabs .cooking-tab').forEach(t => {
    t.addEventListener('click', () => gfxSetSettingsTab(t.dataset.settingsTab || 'play', !t.classList.contains('active'))); // loop56島: 同じタブの再押しでは付けない
  });
  // Escで閉じる / 外側(暗い部分)をタップで閉じる
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' && event.key !== 'Tab') return;
    const modal = document.getElementById('audio-settings-modal');
    if (!modal?.classList.contains('show')) return;
    // 2026/12/20 全体バグ点検: 引き継ぎ等のダイアログが手前にある
    // ときにEscapeで後ろの設定だけが閉じていた。手前のダイアログが
    // ある間は設定を閉じない(手前側のEscape処理に任せる)。
    const front = [...document.querySelectorAll('body > .modal-overlay')]
      .some((el) => el.id !== 'audio-settings-modal'
        && getComputedStyle(el).display !== 'none')
      || !!(window as any).confirmDialogOpen;
    if (front) return;
    if (event.key === 'Escape') { gfxCloseSettings(); return; }
    // 2026/12/20 夜のバグ点検: Tabで後ろのタイトルボタンへフォーカスが
    // 抜けて押せてしまった。設定の中だけで循環させる。
    const focusables = [...modal.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), summary, [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.getClientRects().length > 0 || el === document.activeElement);
    if (!focusables.length) return;
    const idx = focusables.indexOf(document.activeElement as HTMLElement);
    event.preventDefault();
    const next = event.shiftKey
      ? focusables[idx <= 0 ? focusables.length - 1 : idx - 1]
      : focusables[idx < 0 || idx === focusables.length - 1 ? 0 : idx + 1];
    if (next) next.focus();
  });
  document.getElementById('audio-settings-modal')?.addEventListener('click', (event) => {
    if (event.target === event.currentTarget) gfxCloseSettings();
  });
  gfxRefreshSettingsUi();
}

gfxApplyUiSettings();
gfxInitSettingsUi();

// 2026/12/18 変更(ユーザー依頼): 動きを減らす設定(prefers-reduced-motion)の
// 線引きをそろえる。止めるのは画面全体のゆれと大きなフラッシュだけで、
// 当たったキャラの反応・倒れる動き・攻撃モーションなど手応えになる動きは残す。
// ゆれ/フラッシュはこの倍率を必ず経由するので、ここで0にすれば戦闘・
// フィールド地鳴り・ゲームオーバー・学びの回廊の星5の光まで一括で止まる。
function gfxPrefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (err) { return false; }
}
window.gfxPrefersReducedMotion = gfxPrefersReducedMotion;
// battle-camera.ts の triggerCameraShake から使う「ゆれの倍率」
window.getScreenShakeScale = (): number => (gfxPrefersReducedMotion() ? 0 : gfxShakeScale(gfxSettings.shake));
// battle-scene.ts の triggerHitStop / story.ts の文字送り / island-stage.ts・main.ts の追従カメラから使う倍率
window.getHitStopScale = (): number => gfxHitStopScale(gfxSettings.hitStop);
window.getFlashScale = (): number => (gfxPrefersReducedMotion() ? 0 : gfxFlashScale(gfxSettings.flash));
// battle-camera.ts の cineCut から使う「技のカメラ演出」の強さ(off / weak / normal)
window.getCinemaLevel = (): GfxLevel => gfxSettings.cinema;
// battle-effects.ts の着弾の土ぼこりなど、細かい演出の量(「かるい」では半分)
window.getEffectDensity = (): number => (gfxDetectPreset(gfxSettings) === 'light' ? 0.5 : 1);
window.getTextSpeedScale = (): number => gfxTextSpeedScale(gfxSettings.textSpeed);
window.getCameraDistanceScale = (): number => gfxCameraDistanceScale(gfxSettings.cameraDistance);
// main.ts / island-stage.ts / battle-scene.ts の各カメラから使う「縦画面で水平視野を確保するFOV補正」
window.getPortraitFov = (baseFov: number, aspect: number): number => gfxPortraitFov(baseFov, aspect);
window.applyGraphicsSettings = applyGraphicsSettings;
// 2026/12/25修正(周AA): タイトルの「設定」も島メニューと同じ開閉処理を
// 通すため公開する(タブ初期化・折りたたみ閉じ・フォーカス戻し・
// セーブ表示の描き直しを入口ごとに食い違わせない)。
window.gfxOpenSettings = gfxOpenSettings;
window.gfxCloseSettings = gfxCloseSettings;
window.graphicsFrameGate = graphicsFrameGate;
