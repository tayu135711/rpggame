/* ==================================================   main.js — メインシーン初期化・プレイヤー制御・メインループ
   依存: 全JSファイル
   読み込み順: config.js → models-common/trainer/blocky-hero/villagers/scenery → party.js → island一式 → main.js → models-stage*.js・maze-*.js(後読み) → battle-*.js(後読み)
   ※2026/12/04 後読み分割(第2段): ステージ用モデルと迷路一式は main.js の後ろ(後読み)に移った。タイトル表示中は未ロードで、島へ入る操作は関所(waitForFullGameScripts)が全本の完了を待つ。
========================================================= */

/* ---------------------------------------------------------
   タッチデバイス判定 (2026/08/13 追加・重大バグ対応)
   #mobile-controls(ジョイスティック)の表示条件が従来
   `(hover:none) and (pointer:coarse)` のCSSメディアクエリだけに頼っていたため、
   端末/ブラウザによってはこの判定が正しく効かず、スマホなのにジョイスティックが
   display:none のままで一切操作できない不具合があった。
   ここで ontouchstart / maxTouchPoints から直接タッチ対応を判定し、<html>に
   .is-touch-device クラスを付与する。CSS側(style.css)はこのクラスと
   従来のメディアクエリの両方をORで見るので、どちらか一方が真であれば
   確実にジョイスティックが表示されるようになる。 */
if (('ontouchstart' in window) || (navigator.maxTouchPoints > 0)) {
  document.documentElement.classList.add('is-touch-device');
}

/* ---------------------------------------------------------
   メインシーン (フィールド)
--------------------------------------------------------- */
const container = document.getElementById('canvas-container')!;
const scene     = new THREE.Scene();
scene.background = new THREE.Color(0x8fd0e8);
scene.fog        = new THREE.Fog(0x8fd0e8, 30, 70);
// 2026/08/28 追加: maze-generate.ts等30ファイル以上が window.scene 経由でこの
// sceneを参照している(壁・迷路床の追加もこの経路)。8/25の型付けでconst化した際に
// windowへの書き込みが漏れており、window.sceneが常にundefinedになって迷路の壁・床が
// 一切scene.add()されないバグを引き起こしていた。他のwindow参照グローバルと同様、
// 宣言直後に明示的にwindowへも公開する。
window.scene = scene;

/** フィールドカメラの基準FOV(横画面ではこの値のまま。縦画面の補正は gfxPortraitFov) */
const FIELD_CAMERA_BASE_FOV = 45;
const camera = new THREE.PerspectiveCamera(FIELD_CAMERA_BASE_FOV, window.innerWidth / window.innerHeight, 0.1, 200);
// 2026/12/08 修正(夜間監査): フィールドの雨(weather-time.ts の getRainCamera)が
// window.camera を読むため、scene と同じく明示的に公開する(未公開だと雨が追従しない)
(window as any).camera = camera;

const renderer = new THREE.WebGLRenderer({ antialias: true });
// 2026/12/03 追加: WebGLコンテキストロスト対策。スマホで失われると描画が止まって白い画面に
// なる(例外が出ないのでエラーバウンダリにも引っかからない)。lost で preventDefault しないと
// 復旧できないので必ず呼ぶ。メッセージの表示と復旧は runtime-lifecycle.ts の共通処理へ。
if (typeof (window as any).gameRuntime !== 'undefined') {
  renderer.domElement.addEventListener('webglcontextlost', (e: Event) => {
    e.preventDefault();
    if (typeof (window as any).gameRuntime.handleWebglContextLost === 'function') (window as any).gameRuntime.handleWebglContextLost('フィールド');
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    if (typeof (window as any).gameRuntime.handleWebglContextRestored === 'function') (window as any).gameRuntime.handleWebglContextRestored();
  });
  // 2026/12/03 追加(cu): 生きているコンテキストの台帳へ登録(ロスト時の数表示用)。
  if (typeof (window as any).gameRuntime.registerWebglContext === 'function') (window as any).gameRuntime.registerWebglContext('フィールド', renderer.domElement);
}
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
// 2026/09/30 修正: 「白っぽくて見づらい」の根本対応(島は同日に修正済み。island-scene.ts参照)。
// ACESトーンマッピング+sRGB出力+ブルーム最終描画での二重適用により、実測で灰色(128)の床が
// どんな光でも152〜218にほぼ固定されていた(暗いステージも明るいステージも同じ白っぽさ)。
// トーンマッピングをやめ、リニア出力にして「書いた色・決めた光の強さ」がそのまま出るようにした。
// 各ステージの光の強さ(hemi/sun)は、それに合わせて再設定(旧値は各行のコメントに残してある)。
renderer.outputEncoding = THREE.LinearEncoding;
renderer.toneMapping = THREE.NoToneMapping;
renderer.toneMappingExposure = 1.0;
container.appendChild(renderer.domElement);

/* ---------------------------------------------------------
   ポストプロセス(ブルーム)
   捕獲マーカー・炎などの明るい"発光"素材だけをふわっと光らせる。
   閾値を高めにして、空や地面などの中間輝度までは光らないよう絞っている。
--------------------------------------------------------- */
const composer = new THREE.EffectComposer(renderer);
composer.addPass(new THREE.RenderPass(scene, camera));
const bloomPass = new THREE.UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.28,  // strength — 2026/10/07 修正: 0.6→0.28(光りすぎ・白飛び対策)
  0.25,  // radius  — 2026/10/07 修正: 0.35→0.25(にじみの広がりも抑える)
  0.92   // threshold — 2026/10/07 修正: 0.82→0.92(ほぼ自己発光素材だけが光る)
);
composer.addPass(bloomPass);
bloomPass.basic.toneMapped = false; // ブルーム最終描画でのトーンマッピング二重適用を止める(上記参照)
bloomPass.basic.needsUpdate = true;

/* ---------------------------------------------------------
   ライティング
--------------------------------------------------------- */
const hemi = new THREE.HemisphereLight(0xffffff, 0x556b2f, 0.67); // 旧: 0.9(2026/09/30 色出力の見直しに合わせて再設定)
scene.add(hemi);
window.hemi = hemi; // 2026/08/28 追加: maze-generate.ts等の雰囲気演出がwindow.hemi参照のため

const sun = new THREE.DirectionalLight(0xfff6e0, 0.55); // 旧: 0.9
sun.position.set(15, 25, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
// カメラ移動中に影の境界がちらつく(shadow acne / shadow shimmering)のを抑える。
// biasだけに頼ると地面から影が浮くため、法線方向の補正を主に使う。
sun.shadow.normalBias = 0.025;
sun.shadow.bias = -0.00015;
// 2026/09/09 修正(ダンジョン探索刷新 Phase2): 従来は全ステージ9x9固定(最大でも±22.5)を
// 前提に±30で足りていたが、ステージ別サイズ可変化でステージ6を15x5(X方向最大±37.5)に
// 広げたため、影のフラスタムが足りず通路の奥だけ影が消える箇所ができていた。±40へ拡張。
sun.shadow.camera.left   = -40; sun.shadow.camera.right  = 40;
sun.shadow.camera.top    =  40; sun.shadow.camera.bottom = -40;
scene.add(sun);
window.sun = sun; // 2026/08/28 追加: maze-generate.ts等の雰囲気演出がwindow.sun参照のため

/** 迷路(暗い洞窟)の雰囲気から、明るい屋外の雰囲気に戻す */
function resetFieldAtmosphere() {
  scene.fog.color.setHex(0x8fd0e8);
  scene.fog.near = 30;
  scene.fog.far  = 70;
  scene.background.setHex(0x8fd0e8);
  hemi.intensity = 0.67;
  sun.intensity  = 0.55; // 旧: hemi 0.9 / sun 0.9
  // 2026/12/25 修正(周BD・昼夜境界): 光の色も既定へ戻す。夜の色味が残ったまま
  // 次の場面で雰囲気の「元」として取り直され、昼でも夜色が戻らなかった。
  if (hemi.color) hemi.color.setHex(0xffffff);
  if (hemi.groundColor) hemi.groundColor.setHex(0x556b2f);
  if (sun.color) sun.color.setHex(0xfff6e0);
  // 2026/12/03 追加(dk): 雰囲気の「元」を捨てる。次の更新で初期値から取り直す。
  if (typeof window.invalidateFieldAtmosphereBase === 'function') window.invalidateFieldAtmosphereBase();
}

/* ---------------------------------------------------------
   地面
--------------------------------------------------------- */
const groundGeo = new THREE.PlaneGeometry(70, 70, 20, 20);
const groundMat = new THREE.MeshStandardMaterial({ color: 0x6b5d4f, flatShading: true });
const ground    = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x  = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

/* ---------------------------------------------------------
   プレイヤー (トレーナーモデル)
   2026/08/06 修正: 「服」を装備していなければ裸で表示する。頭・服の
   見た目(帽子・マフラー)もフィールド上にちゃんと反映する。
--------------------------------------------------------- */
// 2026/12/05 変更: 生成は buildHeroModel(形態の生成入口)に集約。TRAINER.form で形態が切り替わる
const player = buildHeroModel(TRAINER);
if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(player, { outlineColor: 0x2a2040, accentColor: 0x86c9ff, accentIntensity: 0.32 });
if (typeof attachEquipmentVisuals === 'function') attachEquipmentVisuals(player, TRAINER);
player.position.set(0, 0, 0);
// 2026/10/30 調整: config.ts の定数 PLAYER_FIELD_SCALE を使い、呼吸アニメーション同期用の baseScale を明示
const fieldScale = typeof PLAYER_FIELD_SCALE !== 'undefined' ? PLAYER_FIELD_SCALE : (window.PLAYER_FIELD_SCALE ?? 0.55);
player.scale.set(fieldScale, fieldScale, fieldScale);
player.userData.baseScale = fieldScale;
if (player.userData.characterPresentation) {
  if (!player.userData.characterPresentation.baseScale) {
    player.userData.characterPresentation.baseScale = new THREE.Vector3();
  }
  player.userData.characterPresentation.baseScale.set(fieldScale, fieldScale, fieldScale);
}
scene.add(player);
window.player = player; // 2026/08/28 追加: maze-generate.ts等11ファイルがwindow.player参照のため

/**
 * 「服」の装備/解除をフィールド上の見た目にすぐ反映する (2026/08/06 追加)。
 * party.js の equipItem/unequipItem から window.refreshPlayerFieldModel() として呼ばれる。
 */
window.refreshPlayerFieldModel = function refreshPlayerFieldModel() {
  if (typeof rebuildTrainerVisual !== 'function') return;
  rebuildTrainerVisual(player, TRAINER);
  if (typeof islandPlayer !== 'undefined') rebuildTrainerVisual(islandPlayer, TRAINER);
};

let playerAngle = 0;
let smoothFieldMoveX = 0;
let smoothFieldMoveZ = 0;
let lastFieldFootstepAt = 0; // 2026/09/16 追加: 足音の間引き用タイマー(島側と対の実装)
let fieldUiBlockedMs = 0; // 会話・メニュー等でフィールドが止まっていた実時間(敵タイマーの繰り延べ用)

/* ---------------------------------------------------------
   キー入力
--------------------------------------------------------- */
const keys: Record<string, boolean> = {};
window.keys = keys; // 2026/08/28 追加: maze-generate.ts等がwindow.keys参照のため(「しらべる」等が反応しないバグの原因だった)

/* ---------------------------------------------------------
   インタラクトキー(Z / Enter / Space)の押下ラッチ (2026/12/05 追加)
   近接判定(updateTakeoProximity等)は毎フレーム keys[] を見てエッジ検出する
   方式のため、押して離すまでが1フレームより短いと(低FPS端末での速いタップ、
   FPS制限でフレームが間引かれる場合など)、押下がどのフレームにも観測されず
   取りこぼされていた。そこでインタラクトキーに限っては「離す」処理を遅延
   させる: 押下がまだどのフレームにも観測されていないうちに離された場合、
   keys[k] は true のまま保持し、そのフレームの終わりに settleInteractKeyLatch()
   が呼ばれるまでは落とさない。これにより消費側(justPressed判定)は従来どおり
   keys[] を見るだけで、短い押下でもちょうど1回だけエッジが立つ。
   長押しは従来どおり(観測済みの離しは即座に反映され、消費側のエッジ検出で
   1回だけ発火する)。移動・ダッシュ等の「押している間」系のキーは対象外。
--------------------------------------------------------- */
const INTERACT_LATCH_KEYS = ['z', 'enter', ' '];
// interactKeyUnseen[k]: 最後の押下が、まだどのフレームにも観測されていない
// interactKeyReleasePending[k]: 未観測のまま離されたため、観測後のフレーム末尾まで keys[k]=true を保つ
const interactKeyUnseen: Record<string, boolean> = {};
const interactKeyReleasePending: Record<string, boolean> = {};

function isInteractLatchKey(k: string): boolean {
  return INTERACT_LATCH_KEYS.indexOf(k) >= 0;
}

function latchInteractKeyPress(k: string): void {
  keys[k] = true;
  interactKeyUnseen[k] = true;
  interactKeyReleasePending[k] = false; // 押し直したら保留中の離しは取り消す
}

function latchInteractKeyRelease(k: string): void {
  if (interactKeyUnseen[k]) {
    // まだ観測されていない押下: ここで落とすと取りこぼすので、観測されるまで保持する
    interactKeyReleasePending[k] = true;
  } else {
    keys[k] = false;
    interactKeyReleasePending[k] = false;
  }
}

// フレームの終わり(animate()の末尾)で呼ぶ。そのフレームで消費側が観測した
// ことにするため、未観測フラグを下ろし、保留中の離しがあればここで落とす。
function settleInteractKeyLatch(): void {
  for (const k of INTERACT_LATCH_KEYS) {
    if (interactKeyReleasePending[k] && interactKeyUnseen[k]) {
      keys[k] = false;
      interactKeyReleasePending[k] = false;
    }
    interactKeyUnseen[k] = false;
  }
}

function clearInteractKeyLatch(): void {
  for (const k of INTERACT_LATCH_KEYS) {
    interactKeyUnseen[k] = false;
    interactKeyReleasePending[k] = false;
  }
}

window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (isInteractLatchKey(k)) {
    // キーリピート(長押し中の自動連射)は新たな押下として扱わない
    if (!e.repeat) latchInteractKeyPress(k);
    else keys[k] = true;
  } else {
    keys[k] = true;
  }
});
window.addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  if (isInteractLatchKey(k)) latchInteractKeyRelease(k);
  else keys[k] = false;
});
// 2026/10/22 追加: Alt+Tab・別ウィンドウ・通知などでkeyupが届かないと、
// Shift/BのダッシュやWASD/Zが押しっぱなしになる。フォーカスが戻る前に
// 入力状態を全消去し、探索再開時に古いキー状態を持ち越さないようにする。
function clearStuckInputKeys(): void {
  Object.keys(keys).forEach(key => { keys[key] = false; });
  clearInteractKeyLatch(); // 2026/12/05 追加: 押下ラッチの状態も一緒に消し、保持中の離しが残らないようにする
}
window.addEventListener('blur', clearStuckInputKeys);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') clearStuckInputKeys();
});

/* ---------------------------------------------------------
   スマホ向け仮想ジョイスティック
   (2026/07/26 十字キーとして追加 / 2026/08/13 アナログジョイスティックに変更)
   ベース円の中心からのドラッグ角度・距離を8方向に量子化し、
   従来と同じkeys['w'/'a'/'s'/'d']へ変換する。移動ロジック側(main.js/island.js)は
   このkeysオブジェクトしか見ていないので、一切変更しなくて済む。
--------------------------------------------------------- */
(function setupVirtualJoystick() {
  const baseEl  = document.getElementById('joystick-base');
  const stickEl = document.getElementById('joystick-stick');
  if (!baseEl || !stickEl) return;
  const base: HTMLElement = baseEl;
  const stick: HTMLElement = stickEl;

  const DIRS = ['w', 'a', 's', 'd'];
  const MAX_RADIUS  = 42;  // ベース半分弱までスティックが動ける範囲(px)
  const DEAD_ZONE   = 10;  // これより中心に近い間はどの方向にも倒していない扱い
  let activeTouchId: number | null = null;

  // 2026/12/06 追加: 船移動のアナログ操船用に、倒し量つきのベクトルも公開する。
  // x/y は -1〜1 (右・下がプラス、長さは最大1)。島・フィールドの移動は
  // 従来どおり keys だけを見るので、この公開で挙動は変わらない。
  const joyVec = { x: 0, y: 0, active: false };
  (window as any).getJoystickVector = () => joyVec;

  function clearDirs() { DIRS.forEach(k => { keys[k] = false; }); }

  function applyVector(dx: number, dy: number) {
    const dist = Math.hypot(dx, dy);
    if (dist < DEAD_ZONE) { clearDirs(); return; }
    // 8方向に量子化: 角度からw/a/s/dの組み合わせ(斜めは2つ同時にtrue)を決める
    const angle = Math.atan2(dy, dx); // -PI..PI, 0=右, 下方向がプラス
    const dir8  = Math.round(angle / (Math.PI / 4)) & 7; // 0..7, 45度刻み
    const map = [
      ['d'],           // 0:  右
      ['d', 's'],      // 1:  右下
      ['s'],           // 2:  下
      ['a', 's'],      // 3:  左下
      ['a'],           // 4:  左
      ['a', 'w'],      // 5:  左上
      ['w'],           // 6:  上
      ['w', 'd'],      // 7:  右上
    ][dir8];
    if (!map) return;
    clearDirs();
    map.forEach(k => { keys[k] = true; });
  }

  function moveStick(clientX: number, clientY: number) {
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top  + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RADIUS) { dx = dx / dist * MAX_RADIUS; dy = dy / dist * MAX_RADIUS; }
    stick.style.transform = `translate(${dx}px, ${dy}px)`;
    joyVec.x = dx / MAX_RADIUS;
    joyVec.y = dy / MAX_RADIUS;
    joyVec.active = true;
    applyVector(dx, dy);
  }

  function resetStick() {
    stick.style.transform = 'translate(0px, 0px)';
    joyVec.x = 0;
    joyVec.y = 0;
    joyVec.active = false;
    clearDirs();
    base.classList.remove('active');
    activeTouchId = null;
  }

  base.addEventListener('touchstart', (e) => {
    e.preventDefault();
    const t = e.changedTouches[0];
    if (!t) return;
    activeTouchId = t.identifier;
    base.classList.add('active');
    moveStick(t.clientX, t.clientY);
  }, { passive: false });

  base.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === activeTouchId) moveStick(t.clientX, t.clientY);
    }
  }, { passive: false });

  const endTouch = (e: TouchEvent) => {
    for (const t of e.changedTouches) {
      if (t.identifier === activeTouchId) resetStick();
    }
  };
  base.addEventListener('touchend',    endTouch, { passive: false });
  base.addEventListener('touchcancel', endTouch, { passive: false });

  // マウス操作(デスクトップでの動作確認用)にも対応
  let mouseDown = false;
  base.addEventListener('mousedown', (e) => { mouseDown = true; base.classList.add('active'); moveStick(e.clientX, e.clientY); });
  window.addEventListener('mousemove', (e) => {
    if (!mouseDown) return;
    // 2026/12/25修正(周AA): 窓の外で離して戻ると mouseup を取りこぼし、
    // ボタンを押していないのにスティックが付いてきていた。
    if ((e.buttons & 1) === 0) { mouseDown = false; resetStick(); return; }
    moveStick(e.clientX, e.clientY);
  });
  window.addEventListener('mouseup',   () => { if (mouseDown) { mouseDown = false; resetStick(); } });
  // 2026/12/25修正(周AA): blur/非表示では keys だけ消えてスティックの
  // 倒し量(joyVec)と見た目が残り、戻った直後に船が勝手に曲がっていた。
  // 入力の終了状態として待機へ戻す(押し直せば再開できる)。
  const resetStickOnAway = () => { mouseDown = false; resetStick(); };
  window.addEventListener('blur', resetStickOnAway);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') resetStickOnAway();
  });
})();

/* スマホ向け「はなす」ボタン: タッチ/マウスどちらでもkeys['z']を操作する
   2026/12/05 変更: 「はなす」(z)はインタラクトキーなので押下ラッチ経由にし、
   1フレームより短いタップでも取りこぼさないようにする。デコ回転ボタン(a/d)は
   「押している間」系なので従来どおり直接操作する。 */
document.querySelectorAll('.action-btn').forEach(btn => {
  const key = (btn as HTMLElement).dataset.key;
  if (!key) return;
  const press   = (e: Event) => { e.preventDefault(); if (isInteractLatchKey(key)) latchInteractKeyPress(key); else keys[key] = true; };
  const release = (e: Event) => { e.preventDefault(); if (isInteractLatchKey(key)) latchInteractKeyRelease(key); else keys[key] = false; };
  btn.addEventListener('touchstart', press,   { passive: false });
  btn.addEventListener('touchend',   release, { passive: false });
  btn.addEventListener('touchcancel', release, { passive: false });
  btn.addEventListener('mousedown', press);
  btn.addEventListener('mouseup',   release);
  btn.addEventListener('mouseleave', release);
});

/* ---------------------------------------------------------
   スマホ向け操作ヒント文言の差し替え (2026/08/11 追加 / 2026/08/13 ジョイスティック表記に更新)
   タッチ端末では「WASD / 矢印キー」という表記自体が誤りで紛らわしいため、
   画面下のジョイスティックを使う旨に差し替える。対象: フィールドのHUDと島のヒント。
--------------------------------------------------------- */
if (document.documentElement.classList.contains('is-touch-device') ||
    (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches)) {
  const fieldHud = document.getElementById('hud');
  if (fieldHud) {
    fieldHud.innerHTML = '画面下のスティックで いどう<br>てきシンボルに近づくとエンカウント';
  }
  const islandHintEl = document.getElementById('island-hint');
  if (islandHintEl) {
    islandHintEl.textContent = '画面下のスティックで あるける';
  }
}

/* ---------------------------------------------------------
   ウィンドウリサイズ
--------------------------------------------------------- */
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  // 2026/12/05 追加(実機報告): 縦画面ではFOV45固定だと水平視野が約22°しかなく、
  // 「カメラの距離」を遠いにしても寄って見え、キャラが画面外へ出やすかった。
  // 縦画面だけFOVを広げて水平視野を確保する(補正の計算は graphics-settings.ts)。
  camera.fov = (typeof window.getPortraitFov === 'function') ? window.getPortraitFov(FIELD_CAMERA_BASE_FOV, camera.aspect) : FIELD_CAMERA_BASE_FOV;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  // 2026/12/04 変更(後読み分割): battle-scene.ts は後読みのため、タイトル表示直後
  // (まだ読み込み中)にリサイズされると resizeBattleCanvas が未定義のことがある。
  // window 経由で存在確認してから呼ぶ(読み込み後は従来どおり呼ばれる)。
  if (typeof window.resizeBattleCanvas === 'function') window.resizeBattleCanvas();
  resizeIslandCanvas();
});

/* ---------------------------------------------------------
   常時全画面 (2026/12/08 ユーザー指示: 切替ボタンは廃止)
   「タップしてスタート」で全画面化し、全画面が解除されたら
   次のタップ/キーで再び全画面化する。入力欄にフォーカスが
   ある間は再要求しない(ご意見箱などの入力を邪魔しないため)。
   requestFullscreen 非対応環境(iPhone Safari等)では何も起きない。
--------------------------------------------------------- */
let gameFullscreenWanted = false;
let gameFullscreenHintShown = false;

function requestGameFullscreen(): void {
  try {
    const el = document.documentElement as any;
    if (!el || typeof el.requestFullscreen !== 'function') return;
    if (document.fullscreenElement) return;
    const p = el.requestFullscreen();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (err) { /* 全画面化できなくてもゲームは続ける */ }
}

/** タイトルの最初の操作で全画面化を始める(openTitleMenu から呼ぶ)。 */
function armGameFullscreen(): void {
  gameFullscreenWanted = true;
  requestGameFullscreen();
}

function isTextInputFocused(): boolean {
  const a = document.activeElement as HTMLElement | null;
  if (!a) return false;
  const tag = a.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || a.isContentEditable === true;
}

// 2026/12/11 修正(実機報告): ゲーム画面の文字が長押し・ドラッグで選択され、
// 青く塗られて見た目が崩れるため、入力欄以外では選択開始と長押しメニューを止める。
function isEditableSelectionTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return false;
  const editable = el.closest('textarea, [contenteditable="true"], [contenteditable=""]');
  if (editable) return true;
  const input = el.closest('input') as HTMLInputElement | null;
  if (!input) return false;
  const type = (input.type || 'text').toLowerCase();
  return ['', 'text', 'search', 'url', 'tel', 'email', 'password', 'number'].includes(type);
}
function preventGameTextSelection(e: Event): void {
  if (!isEditableSelectionTarget(e.target)) e.preventDefault();
}
document.addEventListener('selectstart', preventGameTextSelection, true);
document.addEventListener('dragstart', preventGameTextSelection, true);
document.addEventListener('contextmenu', preventGameTextSelection, true);

function reenterGameFullscreenIfNeeded(): void {
  if (!gameFullscreenWanted) return;
  if (document.fullscreenElement) return;
  if (isTextInputFocused()) return;
  requestGameFullscreen();
}
document.addEventListener('pointerdown', (e: PointerEvent) => {
  // タイトル右上入口を最初に押した場合も、全画面化の開始として扱う
  if (!gameFullscreenWanted) {
    const target = e.target as HTMLElement | null;
    if (target && target.closest && target.closest('#title-icon-rail')) {
      armGameFullscreen();
      return;
    }
    return;
  }
  reenterGameFullscreenIfNeeded();
}, true);
document.addEventListener('keydown', reenterGameFullscreenIfNeeded, true);

document.addEventListener('fullscreenchange', () => {
  // キャンバスの再計算は既存の resize 経路に任せる(フィールド/島/戦闘すべて)。
  // 縦持ちゲート(orientation-hint)はCSSの向き判定なので影響を受けない。
  try { window.dispatchEvent(new Event('resize')); } catch (err) { /* noop */ }
  if (!document.fullscreenElement && gameFullscreenWanted && !gameFullscreenHintShown) {
    gameFullscreenHintShown = true;
    if (typeof showToast === 'function') showToast('タップで全画面に戻ります');
  }
});

/* ---------------------------------------------------------
   カメラ追従 (フィールド見下ろし)
--------------------------------------------------------- */
// ステージの空気がカメラからも伝わるよう、要所だけ視点を変える。
// 移動や迷路生成は共通のままなので、既存ステージの攻略感を壊さず差を出せる。
const STAGE_CAMERA_OFFSETS: Record<number, { x: number; y: number; z: number }> = {
  5:  { x:  0.0, y:  9.8, z: 7.2 }, // 精霊：見晴らしよく中央で安定した見下ろし視点
  6:  { x:  0.0, y:  8.2, z: 6.4 }, // 魚介
  7:  { x:  0.0, y:  7.2, z: 5.1 }, // 焼肉：熱気の近い視点
  9:  { x:  0.0, y: 10.8, z: 8.0 }, // 城：少し引いて全体を見せる
  12: { x:  0.0, y: 10.0, z: 7.7 }, // 森
  13: { x:  0.0, y:  8.8, z: 6.3 }, // 記憶
};
const _camOffset = new THREE.Vector3();
let trolleyPullBackSmooth = 1; // 2026/12/14: トロッコ乗車時のカメラの引きをなめらかに変える
const _camTarget = new THREE.Vector3();
const _camLook = new THREE.Vector3();
// 2026/12/14 追加(カクカク再指摘): トロッコ乗車中だけ、カメラ位置を
// 速度つきのバネで追従させる。剛体追従のままだと、フレーム落ちや
// 線路の角での小さな速度変化がそのまま画面の揺れになる。目標の
// 速度も見込むので、等速走行では遅れず、跳ねだけが丸まる。
const _camSmoothPos = new THREE.Vector3();
const _camSmoothVel = new THREE.Vector3();
const _camPrevTarget = new THREE.Vector3();
// 2026/12/16 追加(トロッコ視点かくかく再々指摘): 注視点も同じバネで
// 追従させる。カメラ位置だけ丸めても、注視点が主人公位置へ直接
// 張り付くため、フレーム間隔のばらつきが視線の跳ねとして残っていた
// (実測: 間隔ばらつき60fpsで視線角速度の跳ね p99 6.63→2.93 deg/s)。
const _camSmoothLook = new THREE.Vector3();
const _camSmoothLookVel = new THREE.Vector3();
const _camPrevLookTarget = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _camTargetVel = new THREE.Vector3();
const _camLookTargetVel = new THREE.Vector3();
let camSmoothActive = false;
let camPrevUpdateAt = 0;
// 2026/12/17 追加: 迷路の釣りゲートで投げたら目印側へ寄せ、
// 決着・中断・解決後は元のフィールド構図へ戻す。寄り量は島・海上と
// 同じ共通計算で、「画面のゆれ」と reduced-motion に連動する。
const mazeFishingCameraTransition = (typeof (window as any).createFishingCameraTransition === 'function')
  ? (window as any).createFishingCameraTransition()
  : { amount: 0, from: 0, to: 0, elapsedMs: 0, durationMs: 1 };
let mazeFishingCameraShift = {
  posX: 0, posY: 0, posZ: 0, lookX: 0, lookY: 0, lookZ: 0,
};
let mazeFishingCameraWasActive = false;
function resetMazeFishingCameraFocus(): void {
  if (typeof (window as any).resetFishingCameraTransition === 'function') {
    (window as any).resetFishingCameraTransition(mazeFishingCameraTransition);
  } else {
    mazeFishingCameraTransition.amount = 0;
    mazeFishingCameraTransition.from = 0;
    mazeFishingCameraTransition.to = 0;
    mazeFishingCameraTransition.elapsedMs = 0;
    mazeFishingCameraTransition.durationMs = 1;
  }
  mazeFishingCameraShift = { posX: 0, posY: 0, posZ: 0, lookX: 0, lookY: 0, lookZ: 0 };
  mazeFishingCameraWasActive = false;
}
if (typeof window !== 'undefined') {
  (window as any).resetMazeFishingCameraFocus = resetMazeFishingCameraFocus;
}
// トロッコ用カメラバネの1フレーム分。目標速度を見込む臨界減衰で、
// 等速走行では遅れず、速度の跳ねだけが丸まる。積分は小さい刻みに
// 分ける: 1フレームを丸ごと積分すると、低FPS・間隔ばらつき時に
// バネの効き方がフレームごとに変わって視点が跳ねる(実測: 30fpsで
// カメラ速度の跳ね max 9.53→5.35 m/s)。pos/vel/target/targetVel は
// {x,y,z} を持つものなら何でもよい(テストから数値で確かめるため)。
function trolleyCameraSpringStep(pos: any, vel: any, target: any, targetVel: any, dt: number, substeps: number) {
  if (!(dt > 0)) return;
  const omega = 2 * Math.PI * 1.7;
  const stiffness = omega * omega;
  const damping = 2 * omega;
  const steps = Math.max(1, Math.floor(substeps) || 1);
  const stepDt = dt / steps;
  for (let i = 0; i < steps; i++) {
    for (const axis of ['x', 'y', 'z']) {
      const accel = (target[axis] - pos[axis]) * stiffness
        + (targetVel[axis] - vel[axis]) * damping;
      vel[axis] += accel * stepDt;
      pos[axis] += vel[axis] * stepDt;
    }
  }
}
/* ---------------------------------------------------------
   迷宮カメラの範囲クランプ (2026/12/09 追加・実機報告対応)
   迷宮の南端などではカメラがマップの外まで出て、壁の裏側が画面を
   占め、主人公が隠れ、マップ外の空白が大きく映っていたため、カメラ
   位置を迷宮の内側に収める。ただし単純にクランプすると、南端で
   カメラがプレイヤーを追い越して視点が180度反転し、操作が逆向きに
   見える(実機報告「壁に近づくと操作反転する」)。そのため、カメラは
   常にプレイヤーの南側に最小距離を保ち、横方向のオフセットの符号も
   保つ。縮んだ分の距離は高さで補い、南の壁に主人公が隠れないように
   する。
--------------------------------------------------------- */
const MAZE_CAMERA_MIN_Z_OFFSET = 2.2;
const MAZE_CAMERA_MIN_X_OFFSET = 1.2;
function clampMazeCameraTarget(
  target: { x: number; y: number; z: number },
  playerPos: { x: number; z: number },
  camOffset: { x: number; z: number },
  halfX: number,
  halfZ: number,
): { x: number; y: number; z: number } {
  let x = Math.max(-halfX, Math.min(halfX, target.x));
  let z = Math.max(-halfZ, Math.min(halfZ, target.z));
  let y = target.y;
  // カメラがプレイヤーを追い越さない(南側に最小距離を保つ)
  const minZ = playerPos.z + MAZE_CAMERA_MIN_Z_OFFSET;
  if (z < minZ) z = minZ;
  // 2026/12/14 修正(カクカク再指摘): 以前は最小距離の条件に入った瞬間に
  // 高さの補い分(最大で約6.8)が一気に入り、カメラが1フレームで
  // 跳ね上がっていた(実測でカメラ位置が6.76跳ぶ)。縮んだ距離の分だけ
  // 少しずつ高さで補う形にして、境界でも連続に変える。
  const shrinkZ = (playerPos.z + camOffset.z) - z;
  if (shrinkZ > 0) y += shrinkZ * 1.0;
  // 横方向のオフセットの符号を保つ(ステージ別の斜め視点が反転しない)。
  // 2026/12/16 修正(トロッコ視点かくかく再指摘): 微小な横オフセット
  // (乗車中の揺れ±0.02など)でも符号保持が効き、目標xが主人公±1.2へ
  // 切り替わって高さも約0.72跳んでいた。斜め視点と呼べる大きさの
  // ときだけ符号を保つ(通常の見下ろしは横オフセット0のまま)。
  if (camOffset.x > 0.3) {
    const minX = playerPos.x + MAZE_CAMERA_MIN_X_OFFSET;
    if (x < minX) { y += (minX - x) * 0.6; x = minX; }
  } else if (camOffset.x < -0.3) {
    const maxX = playerPos.x - MAZE_CAMERA_MIN_X_OFFSET;
    if (x > maxX) { y += (x - maxX) * 0.6; x = maxX; }
  }
  return { x, y, z };
}
if (typeof window !== 'undefined') (window as any).clampMazeCameraTarget = clampMazeCameraTarget;

/**
 * |sin| の接地尖点を丸める (2026/12/16 追加・モーション点検ループ58)。
 * 謎の老人(loop57)と同じ作法で、|sin| が0.25未満の間だけ包絡を
 * 掛けて接地の速度を0へ寄せる。0.25以上・山1・周期は従来式と一致。
 */
function fieldSoftAbsSin01(phase: number): number {
  const v = Math.abs(Math.sin(phase));
  if (v >= 0.25) return v;
  const e = v / 0.25;
  return v * (e * e * (3 - 2 * e));
}
if (typeof window !== 'undefined') (window as any).fieldSoftAbsSin01 = fieldSoftAbsSin01;

/* ---------------------------------------------------------
   ボスのフィールド会話の演出 (2026/12/15 追加)
   門の前で会話が始まっても、ボス本体は門の向こう(ボスの間)にしか
   おらず、主人公と門と会話ボックスだけが見えていた。会話の間だけ
   ボス本体を門の前に立たせ、主人公と向かい合う姿を、見下ろしでは
   ない目線の高さの横構図で映す。会話内容・選択肢・戦闘数値・
   解放条件は変えない。確認ダイアログの間も構図を保ち、「いいえ」
   ならカメラを戻しながらボスは消え、「はい」ならボスの間へ進む
   (場面切替の clearStageObjects が片付ける)。
--------------------------------------------------------- */
interface BossDialogueShot {
  axisX: number; axisZ: number;       // ボス→主人公の向き(単位ベクトル)
  bossX: number; bossZ: number;
  playerX: number; playerZ: number;
  camX: number; camY: number; camZ: number;
  lookX: number; lookY: number; lookZ: number;
  distance: number;
}

/**
 * 向かい合う二人を横から映す構図を計算する(純粋関数・テスト対象)。
 * axis はボスから主人公への向き。カメラはその軸の横(sideSign 側)に置き、
 * 主人公側へ少し寄せて斜め前から見る(両者の顔の向きが読める)。
 * 距離は「ボスの全身が会話ボックスの上に入る」高さ条件と
 * 「二人の間隔が画面幅に入る」横条件の大きい方で決める。
 */
function computeBossDialogueShot(opts: {
  bossX: number; bossZ: number; playerX: number; playerZ: number;
  bossHeight: number; bossSpan: number; aspect: number; sideSign: number;
}): BossDialogueShot {
  let axisX = opts.playerX - opts.bossX;
  let axisZ = opts.playerZ - opts.bossZ;
  const axisLen = Math.hypot(axisX, axisZ) || 1;
  axisX /= axisLen; axisZ /= axisLen;
  const separation = axisLen;
  // 横方向(軸を90度回した向き)。南から近づく通常の門では東側が +1 で、
  // 主人公が画面左・ボスが画面右になる。
  const sideX = axisZ * (opts.sideSign >= 0 ? 1 : -1);
  const sideZ = -axisX * (opts.sideSign >= 0 ? 1 : -1);
  const midX = (opts.bossX + opts.playerX) / 2;
  const midZ = (opts.bossZ + opts.playerZ) / 2;
  const tanHalfFov = Math.tan((FIELD_CAMERA_BASE_FOV * Math.PI / 180) / 2);
  const aspect = Math.max(1.2, opts.aspect || 1.78);
  // 会話ボックスが画面下を占める分、ボスの全身は画面高さの約6割に収める。
  // スマホ横持ちは会話ボックスの占有率が高いので、さらに引く。
  // 2026/12/15 背景の見直し: 以前より少し寄せて、空と手前の地面の空白を
  // 減らし、門・壁・模様のある地面が背景に入る大きさにする。
  // 同日もう一段寄せた(通常PCの距離 約7.6→約6.8)。寄せた分、注視点と
  // カメラを少し下げて二人を持ち上げ、足元が会話ボックスに沈まない
  // ようにする(巨大ボス・スマホ横持ちでも下半身が隠れすぎない)。
  // 画面比で段差を作らない。狭い横画面ほど会話ボックス占有率が
  // 低い分だけ寄せ、広い横画面では連続に引く。
  const heightFill = 0.64 - 0.165 * Math.max(0, Math.min(1, (aspect - 1.85) / 0.3));
  const distByHeight = opts.bossHeight / (2 * tanHalfFov * heightFill);
  // 注視点をボス寄りにずらす分と、主人公側へ寄せたカメラで主人公が
  // 近く大きく映る分を見込んで、間隔の0.55倍で横幅を確保する
  // (横幅が決める巨大ボス・離れた衛兵ももう一段寄せる)
  const distByWidth = (separation * 0.55 + opts.bossSpan / 2 + 0.75) / (tanHalfFov * aspect * 0.95);
  const distance = Math.max(4.6, Math.min(16.5, Math.max(distByHeight, distByWidth)));
  const lookY = Math.max(0.84, Math.min(1.42, opts.bossHeight * 0.29));
  // 離れた二人(ステージ9衛兵など)は、主人公側への寄せとボス寄りの注視で
  // 主人公が画面端へ押し出されていた。間隔が大きいほど寄せを弱め、
  // アリーナの松明や旗といった背景ごと両者を画面内に収める。
  // 2026/12/19 厳格評価: 真後ろ一直線だと主人公の背中がボス中心を
  // 塞ぎ、小さい/細いボスが消える。背景側に選んだ横方向へ肩越し分だけ
  // ずらし、主人公は前景の肩、ボスは顔と全身が読める位置へ分ける。
  // 離れた衛兵会話では角度だけで足りるため、ずらしを少し弱める。
  const wide = Math.max(0, Math.min(1, (separation - 4) / 6));
  const shoulderOff = Math.max(0.95, Math.min(1.75,
    (1.16 + opts.bossSpan * 0.15) * (1 - wide * 0.22)));
  return {
    axisX, axisZ,
    bossX: opts.bossX, bossZ: opts.bossZ,
    playerX: opts.playerX, playerZ: opts.playerZ,
    // 主人公の肩越し三人称。真後ろではなく横へずらすことで、
    // 背景(門・壁・地面)は保ったままボスの顔を背中から外す。
    camX: opts.playerX + axisX * distance * 0.62 + sideX * shoulderOff,
    camY: lookY + 1.95,
    camZ: opts.playerZ + axisZ * distance * 0.62 + sideZ * shoulderOff,
    // 注視点はボス中心からカメラと反対へ少し外し、ボスを画面中央寄り、
    // 主人公の肩を前景の端へ置く。
    lookX: opts.bossX - sideX * 0.22,
    lookY,
    lookZ: opts.bossZ - sideZ * 0.22,
    distance,
  };
}
if (typeof window !== 'undefined') (window as any).computeBossDialogueShot = computeBossDialogueShot;

/**
 * 会話の間だけ既存の光を上げる倍率(純粋関数・テスト対象)。
 * 舞台セットは置かず、暗いステージでも二人と背景の門・壁・地面が
 * 沈まないよう、環境光を中心に明るくする。点光源は増やさない。
 * 2026/12/15 もう一段上げた(環境光×1.30→×1.55、太陽光×1.18→×1.35)。
 * 明るいステージ(環境光の最大0.9)でも×1.55で約1.40にとどめ、白飛び
 * させない。blend 0 で等倍、1 で最大。退場の blend 減少で自然に元へ戻る。
 */
function bossDialogueLightBoost(blend: number): { hemi: number; sun: number } {
  const e = Math.max(0, Math.min(1, blend || 0));
  return { hemi: 1 + 0.55 * e, sun: 1 + 0.35 * e };
}
if (typeof window !== 'undefined') (window as any).bossDialogueLightBoost = bossDialogueLightBoost;

/**
 * 会話中の光の強さそのもの(純粋関数・テスト対象)。夜間や暗いステージは
 * 元の光が低く、倍率だけでは二人と背景が沈んだままになるため、会話の
 * 間だけ下限(環境光0.92・太陽光0.42)まで持ち上げる。明るいステージは
 * 上限(環境光1.40・太陽光0.75)で止めて白飛びさせず、元の光より
 * 暗くはしない。blend 0 で元の強さ、退場で自然に元へ戻る。
 */
function bossDialogueLightIntensity(
  savedHemi: number, savedSun: number, blend: number,
): { hemi: number; sun: number } {
  const e = Math.max(0, Math.min(1, blend || 0));
  const boost = bossDialogueLightBoost(1);
  const hemiTarget = Math.max(savedHemi,
    Math.min(Math.max(savedHemi * boost.hemi, 0.92), 1.40));
  const sunTarget = Math.max(savedSun,
    Math.min(Math.max(savedSun * boost.sun, 0.42), 0.75));
  return {
    hemi: savedHemi + (hemiTarget - savedHemi) * e,
    sun: savedSun + (sunTarget - savedSun) * e,
  };
}
if (typeof window !== 'undefined') (window as any).bossDialogueLightIntensity = bossDialogueLightIntensity;

/**
 * カメラを置く横方向の良さ(純粋関数・テスト対象)。
 * 背景そのものを見せるため、カメラの反対側に壁や装飾があって
 * 背景が門・壁・奥行きになる側を優先し、カメラと二人の間を
 * 遮る壁が多い側は避ける。同点に近い場合は主人公が画面左・
 * ボスが画面右になる側(+1)を選ぶ。
 */
function bossDialogueSideScore(opts: {
  foregroundWalls: number; backgroundWalls: number; heroLeft: boolean;
}): number {
  return opts.backgroundWalls * 1.0
    - opts.foregroundWalls * 1.6
    + (opts.heroLeft ? 2.0 : 0);
}
if (typeof window !== 'undefined') (window as any).bossDialogueSideScore = bossDialogueSideScore;

/**
 * プレイヤーが喋るときの構図(純粋関数・テスト対象、2026/12/17 追加)。
 * ボスの上後方から主人公を見る三人称視点。舞台セットは置かず、
 * 背景は門・壁・地面そのもの(ボス発話の構図と同じ)。
 * 2026/12/20 厳し目再評価: 従来はカメラがボスに近すぎ(back最大1.75)、
 * 全ボスで背中・頭が右前景に大きく切れて画面の約半分を塞いでいた。
 * 同日再採点でも背中が右約40%・頭頂切れが残ったため、さらに引き・
 * 横へずらし・高さを下げて、ボスの箱占有を約3〜4割に抑え、主人公が
 * 中央で読める構図にした。門や壁が視線に
 * 入る分は既存の壁フェード(fadeBossDialogueWalls、両視点対象)が
 * 薄くする。ボス発話側の構図は変えていない。
 */
function computeBossDialoguePlayerShot(opts: {
  bossX: number; bossZ: number; playerX: number; playerZ: number;
  bossHeight: number; bossSpan: number; aspect: number; sideSign: number;
}): BossDialogueShot {
  let axisX = opts.playerX - opts.bossX;
  let axisZ = opts.playerZ - opts.bossZ;
  const axisLen = Math.hypot(axisX, axisZ) || 1;
  axisX /= axisLen; axisZ /= axisLen;
  const sign = opts.sideSign >= 0 ? 1 : -1;
  const sideX = axisZ * sign;
  const sideZ = -axisX * sign;
  // 狭いPC横画面ほど横の余白が少ないため、少し引いて頭の縁を収める。
  const aspectPull = Math.max(1, Math.min(1.18, 2.05 / Math.max(1.2, opts.aspect || 1.78)));
  // 離れた二人(衛兵会話)は主人公が遠くて小さくなりすぎるため、
  // 間隔が大きいほど後方への引きを弱める(横ずらしは肩越し維持のため
  // 弱め方は控えめ)。通常の門(間隔約3)では弱めない。
  const wide = Math.max(0, Math.min(1, (axisLen - 3.5) / 6));
  // 2026/12/20 監視係判断: 細いボス(ステージ2 span2.51・5 span2.19)は
  // 箱占有が小さくても背の高さで大きく見え、スマホ横持ち(aspect約2.06)
  // ではステージ2・5・16(高さ3.24〜3.6)の背中が上端近くまで占めた。
  // spanが小さいほど・背が高いほど・画面が横に長いほど追加で引き、
  // 背中が上端で切れない形にする。主人公は画面高さの1割以上を保つ
  // (幾何テストで固定)。横に広く低いボスは従来どおり。
  const narrow = Math.max(0, Math.min(1, (3.2 - opts.bossSpan) / 1.2));
  const tall = Math.max(0, Math.min(1, (opts.bossHeight - 2.9) / 0.8));
  // 横に広いボス(クラーケン span5.6等)は既に十分引いており、追加で
  // 引くと主人公が小さくなりすぎるため、span4.2以下だけに効かせる。
  const phone = Math.max(0, Math.min(1, ((opts.aspect || 1.78) - 1.85) / 0.25))
    * Math.max(0, Math.min(1, (4.2 - opts.bossSpan) / 0.6));
  // ボス後方への引き: 2.9〜5.2 → 3.4〜6.0(2026/12/20 再々採点対応)。
  // 細いボス(ステージ2・5・16)でも背中が右前景を大きく占めたため、
  // 下限を上げて全ボスで占有をさらに減らす。
  const back = Math.max(3.4, Math.min(6.0, (2.7 + opts.bossSpan * 0.55) * aspectPull))
    * (1 + narrow * 0.55 + phone * (0.10 + tall * 0.22)) * (1 - wide * 0.55);
  // 横ずらし: 3.7〜8.4 → 4.4〜9.2。ボスを前景の肩として画面右へ寄せ、
  // 主人公を中央寄りに残す。壁・門に視線が入る分は既存の壁フェード
  // (両視点対象)が薄くする。
  const sideOff = Math.max(4.4, Math.min(9.8, (2.6 + opts.bossSpan * 1.18) * aspectPull))
    * (1 + narrow * 0.38 + phone * (0.06 + tall * 0.14)) * (1 - wide * 0.4);
  const camX = opts.bossX - axisX * back + sideX * sideOff;
  const camZ = opts.bossZ - axisZ * back + sideZ * sideOff;
  // 高さ: 「身長+2.05(4.2〜6.2)」→「身長+1.25(3.3〜5.3)」。
  // 高すぎると見下ろしになってボスの頭頂が画面上部を覆うため下げ、
  // 注視点を少し上げて(1.05→1.28)頭頂を画面内に収める。
  const camY = Math.max(3.0, Math.min(5.0, opts.bossHeight + 0.85));
  // 注視点は主人公の胸元から、カメラ横ずらしと反対側へ少し外す。
  // これでボスの背中が画面右端寄りへ寄り、占有が減る(主人公は
  // 中央から少し右で読める)。離れた衛兵会話では弱める。
  const lookSide = 0.85 * (1 - wide * 0.5);
  const lookX = opts.playerX - axisX * 0.35 - sideX * lookSide;
  const lookZ = opts.playerZ - axisZ * 0.35 - sideZ * lookSide;
  const lookY = 1.28;
  return {
    axisX, axisZ,
    bossX: opts.bossX, bossZ: opts.bossZ,
    playerX: opts.playerX, playerZ: opts.playerZ,
    camX, camY, camZ,
    lookX, lookY, lookZ,
    distance: Math.hypot(camX - opts.playerX, camZ - opts.playerZ),
  };
}
if (typeof window !== 'undefined') (window as any).computeBossDialoguePlayerShot = computeBossDialoguePlayerShot;

/**
 * 話者から視点を決める(純粋関数・テスト対象、2026/12/17 追加)。
 * ボス発話=主人公の真後ろ('boss')、プレイヤー発話と返事の選択中=
 * ボスの少し上後方('player')。地の文(話者なし)は直前の視点を保ち、
 * タケオ等その他の話者はボス側の構図で両者を見せる。
 */
/**
 * 選択肢表示中の注視点の下げ量(純粋関数・テスト対象、2026/12/20 夜点検)。
 * スマホ横持ち740x360では選択肢ボックス上端が主人公の頭頂より上にあり、
 * 主人公が全身隠れていた。横長画面のときだけ注視点を下げて主人公を
 * 画面上方へ持ち上げる。PCではボックスが足元より下なので変えない。
 */
function bossDialogueChoiceLookLift(aspect: number, choiceOpen: boolean): number {
  if (!choiceOpen) return 0;
  const phone = Math.max(0, Math.min(1, ((aspect || 1.78) - 1.85) / 0.2));
  return -0.65 * phone;
}
if (typeof window !== 'undefined') (window as any).bossDialogueChoiceLookLift = bossDialogueChoiceLookLift;

function bossDialogueViewTarget(
  speaker: string, choiceOpen: boolean, prev: 'boss' | 'player',
): 'boss' | 'player' {
  if (choiceOpen) return 'player';
  if (!speaker) return prev;
  if (speaker === 'あなた' || speaker === '主人公' || speaker === 'あなた（主人公）') return 'player';
  return 'boss';
}
if (typeof window !== 'undefined') (window as any).bossDialogueViewTarget = bossDialogueViewTarget;

/**
 * 視点切り替えの長さ(純粋関数・テスト対象、2026/12/17 追加)。
 * 画面のゆれ設定と reduced-motion に連動し、切っている場合は
 * 短く静かに切り替える(跳ばせないため完全な瞬間移動にはしない)。
 */
function bossDialogueViewDurationMs(shakeScale: number, reducedMotion: boolean): number {
  if (reducedMotion || !(shakeScale > 0)) return 140;
  if (shakeScale < 1) return 380;
  return 680;
}
if (typeof window !== 'undefined') (window as any).bossDialogueViewDurationMs = bossDialogueViewDurationMs;

/**
 * 2つの構図の間を横へ膨らむ弧でつなぐ(純粋関数・テスト対象)。
 * 直線で結ぶとカメラが二人の体を通り抜けるため、途中は横へ逃がして
 * 回り込む。t=0/1 では両端の構図に一致する。arcScale はゆれ設定連動
 * (0 でも体の真上を通らない最小限の膨らみは残す)。
 */
function bossDialogueViewShotAt(
  bossShot: BossDialogueShot, playerShot: BossDialogueShot, t: number, arcScale: number,
): { camX: number; camY: number; camZ: number; lookX: number; lookY: number; lookZ: number } {
  const p = Math.max(0, Math.min(1, t));
  const arc = Math.sin(Math.PI * p) * (0.7 + 1.5 * Math.max(0, Math.min(1, arcScale)));
  const sideX = bossShot.axisZ;
  const sideZ = -bossShot.axisX;
  return {
    camX: bossShot.camX + (playerShot.camX - bossShot.camX) * p + sideX * arc,
    camY: bossShot.camY + (playerShot.camY - bossShot.camY) * p + Math.sin(Math.PI * p) * 0.35,
    camZ: bossShot.camZ + (playerShot.camZ - bossShot.camZ) * p + sideZ * arc,
    lookX: bossShot.lookX + (playerShot.lookX - bossShot.lookX) * p,
    lookY: bossShot.lookY + (playerShot.lookY - bossShot.lookY) * p,
    lookZ: bossShot.lookZ + (playerShot.lookZ - bossShot.lookZ) * p,
  };
}
if (typeof window !== 'undefined') (window as any).bossDialogueViewShotAt = bossDialogueViewShotAt;

interface BossDialogueStagingState {
  active: boolean;
  phase: 'in' | 'hold' | 'out';
  mesh: any;
  name: string;
  owned: boolean; // true=演出用に作ったモデル(片付けで破棄) / false=既存の敵モデル(衛兵)
  height: number;
  span: number;
  shot: BossDialogueShot;
  // 2026/12/17 追加: 話者で切り替える視点。shot=ボス発話(主人公の真後ろ)、
  // playerShot=プレイヤー発話(ボスの少し上後方)。viewT 0..1 で弧を描いて移る
  playerShot: BossDialogueShot;
  view: 'boss' | 'player';
  viewT: number;
  viewFromT: number;
  viewStartedAt: number;
  viewDurationMs: number;
  choiceLift: number; // 選択肢表示中の注視点下げ量(なめらかに寄せる)
  fadedWallObjs: any[];
  blend: number;
  phaseStartedAt: number;
  closedSince: number; // 会話も確認も閉じている状態が始まった時刻(安全弁)
  playerFrom: { x: number; y: number; z: number; rot: number };
  playerMark: { x: number; y: number; z: number; rot: number } | null;
  bossRotFrom: number;
  bossRotTo: number;
  fadedWalls: { mesh: any; original: any; faded: any; opacity: number }[];
  // 会話の間だけ隠す、ボスの立ち位置と重なる装飾(101の船長フィギュア等)
  hiddenDecorations: { obj: any; visible: boolean }[];
  fadeMaterials: { mat: any; opacity: number; transparent: boolean }[];
  registryEntry: any;
  fogSaved: { near: number; far: number; targetNear: number; targetFar: number } | null;
  followers: { mesh: any; fromX: number; fromZ: number; fromY: number; markX: number; markZ: number; markY: number; rot: number; fromRot: number }[];
  // 会話の間だけ少し明るくする前の、環境光・太陽光の強さ(終わったら戻す)
  lightSaved: { hemi: number; sun: number } | null;
}
let bossDialogueStaging: BossDialogueStagingState | null = null;

function bossDialogueEase(t: number): number {
  const p = Math.max(0, Math.min(1, t));
  return p * p * (3 - 2 * p);
}
function bossDialogueAngleLerp(from: number, to: number, t: number): number {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * t;
}
/**
 * 遮る壁の濃さと霧の距離を会話カメラの blend へ追従させる
 * (2026/12/16 修正・モーション点検ループ49)。従来は会話開始の瞬間に
 * 壁の濃さが元の値から0.16へ、霧が遠い値へ二値で跳び、終了時も
 * 二値で戻っていた。光量(bossDialogueLightIntensity)と同じく
 * blend の両端で元の値・会話中の値に一致させる
 * (入り850ms・退場700ms・構図・終端の濃さ/霧は不変)。
 */
function bossDialogueWallOpacity01(originalOpacity: number, blend: number): number {
  const e = Math.max(0, Math.min(1, blend));
  return originalOpacity + (0.16 - originalOpacity) * e;
}
function bossDialogueFogValue(saved: number, target: number, blend: number): number {
  const e = Math.max(0, Math.min(1, blend));
  return saved + (target - saved) * e;
}

/**
 * 縦持ちゲート・タブ非表示で止まっていた分だけ、実時間(performance.now)
 * 基準で進むフィールド演出の開始/期限を繰り延べる
 * (2026/12/16 追加・モーション点検ループ39)。
 * ボス会話カメラの入り(850ms)/退場(700ms)は phaseStartedAt からの
 * 経過で blend を決めるため、途中で縦持ち/非表示を挟むと横復帰の
 * 瞬間に blend が 0.14→1(退場は 0.80→0)へ跳んでカメラと主人公が
 * 瞬間移動していた。宝箱の喜びモーション(start 基準・1850ms)と
 * ダッシュ息切れ(dashExhaustionUntil 基準・1400ms)も同じく裏で
 * 終わり切り、復帰時に山場を飛ばして姿勢が二値で戻っていた。
 * 止まっていた分だけ時刻をずらし、続きから再生する
 * (演出長・構図・数値は不変。会話・メニュー中は従来どおり進める)。
 */
function noteFieldMotionFrozenMs(frozenMs: number): void {
  if (!(frozenMs > 0)) return;
  const st = bossDialogueStaging;
  if (st) {
    st.phaseStartedAt += frozenMs;
    if (st.closedSince) st.closedSince += frozenMs;
    if ((st as any).lastSlideAt) (st as any).lastSlideAt += frozenMs;
    if (st.viewStartedAt) st.viewStartedAt += frozenMs;
  }
  const models = [
    (typeof player !== 'undefined' ? player : null),
    (typeof window !== 'undefined' ? (window as any).islandPlayer : null),
  ];
  for (const model of new Set(models)) {
    const u = model && model.userData;
    if (!u) continue;
    if (u.chestOpenAnim && typeof u.chestOpenAnim.start === 'number') {
      u.chestOpenAnim.start += frozenMs;
    }
    if (typeof u.dashExhaustionUntil === 'number' && u.dashExhaustionUntil > 0) {
      u.dashExhaustionUntil += frozenMs;
    }
    if (typeof u.foodPoisonSufferUntil === 'number' && u.foodPoisonSufferUntil > 0) {
      u.foodPoisonSufferUntil += frozenMs;
    }
  }
  // 迷宮釣りのキャスト期限(放物線側は保留済み)も同じ分だけ繰り延べる
  if (typeof window !== 'undefined'
    && typeof (window as any).noteMazeFishingFrozenMs === 'function') {
    (window as any).noteMazeFishingFrozenMs(frozenMs);
  }
}
if (typeof window !== 'undefined') (window as any).noteFieldMotionFrozenMs = noteFieldMotionFrozenMs;

/**
 * カメラ候補の横方向について、遮る壁(前景)と背景になる壁・装飾の
 * 量を数える。背景は二人の向こう側(カメラと反対)を、ボス寄り・
 * 中央・主人公寄りの3列で数える。背景に壁がある側から撮ると、
 * 空や場外の素っ気ない地面ではなく、ステージの壁と奥行きが映る。
 */
function bossDialogueSideWallCounts(
  bossX: number, bossZ: number, playerX: number, playerZ: number,
  axisX: number, axisZ: number, sideX: number, sideZ: number,
): { foregroundWalls: number; backgroundWalls: number } {
  if (typeof collidesWithWalls !== 'function') return { foregroundWalls: 0, backgroundWalls: 0 };
  const midX = (bossX + playerX) / 2;
  const midZ = (bossZ + playerZ) / 2;
  let foregroundWalls = 0;
  for (let d = 1.5; d <= 8; d += 0.75) {
    if (collidesWithWalls(midX + sideX * d, midZ + sideZ * d, 0.3)) foregroundWalls++;
  }
  let backgroundWalls = 0;
  const separation = Math.hypot(playerX - bossX, playerZ - bossZ);
  const columns = [-separation / 2, 0, separation / 2];
  for (const along of columns) {
    for (let d = 1.5; d <= 7.5; d += 0.75) {
      const x = midX + axisX * along - sideX * d;
      const z = midZ + axisZ * along - sideZ * d;
      if (collidesWithWalls(x, z, 0.3)) backgroundWalls++;
    }
  }
  return { foregroundWalls, backgroundWalls };
}

/** 主人公の立ち位置として使えるか(壁・障害物・立入禁止に重ならない) */
function bossDialogueStandable(x: number, z: number): boolean {
  if (typeof collidesWithWalls === 'function' && collidesWithWalls(x, z, 0.4)) return false;
  if (typeof checkCollision === 'function' && checkCollision(x, z, 0.5)) return false;
  if (typeof isFieldPositionAllowed === 'function' && !isFieldPositionAllowed(x, z)) return false;
  return true;
}

/**
 * カメラと二人の間にある壁だけを薄くする。横構図では通路の壁が
 * 必ず視線に入るため。素材は共有(wallMat)なので、対象メッシュだけ
 * 複製素材へ差し替えて、終わったら元へ戻す。
 */
function fadeBossDialogueWalls(st: BossDialogueStagingState, shot: BossDialogueShot = st.shot): void {
  const wallMeshes = (typeof mazeWallMeshes !== 'undefined' && Array.isArray(mazeWallMeshes)) ? mazeWallMeshes : [];
  const decorations = (typeof stageDecorations !== 'undefined' && Array.isArray(stageDecorations)) ? stageDecorations : [];
  // ボスの門は背景の主役なので薄くしない(門の前で話していることが分かる)
  const gateMesh = (typeof bossGate !== 'undefined' && bossGate) ? bossGate.mesh : null;
  const walls = [...wallMeshes, ...decorations].filter((w: any) => w && w !== gateMesh);
  if (!walls.length) return;
  const camPos = new THREE.Vector3(shot.camX, shot.camY, shot.camZ);
  // 薄くするのは二人の体を実際に隠す壁だけにする(2026/12/15 背景の
  // 見直し)。以前は体の左右へ広く視線を通していたため、背景側の壁まで
  // 薄くなって素っ気ない幽霊のような壁が残っていた。視線はボスの
  // 中心寄りと主人公の体に絞り、まわりの壁・装飾はそのまま背景に残す。
  const sideX = shot.axisZ;
  const sideZ = -shot.axisX;
  const targets: any[] = [];
  for (const off of [-0.28, 0, 0.28]) {
    for (const h of [0.25, 0.75]) {
      targets.push(new THREE.Vector3(
        shot.bossX + sideX * st.span * off, st.height * h,
        shot.bossZ + sideZ * st.span * off));
    }
  }
  for (const off of [-0.35, 0, 0.35]) {
    targets.push(new THREE.Vector3(
      shot.playerX + sideX * off, 0.9, shot.playerZ + sideZ * off));
  }
  const faded = new Set<any>();
  for (const target of targets) {
    const dir = target.clone().sub(camPos);
    const dist = dir.length();
    if (dist < 0.01) continue;
    dir.normalize();
    const ray = new THREE.Raycaster(camPos, dir, 0.1, dist - 0.4);
    if (typeof camera !== 'undefined' && camera) (ray as any).camera = camera;
    try {
      for (const hit of ray.intersectObjects(walls.filter((w: any) => w && w.parent), true)) {
        let obj = hit.object;
        while (obj && walls.indexOf(obj) < 0) obj = obj.parent;
        if (obj && !faded.has(obj)) faded.add(obj);
      }
    } catch (e) { /* 外接箱判定で補う */ }
    // 2026/12/15 追加: カスタム形状の壁はレイキャストで当たらない場合が
    // あった(ステージ11で壁が二人を隠した)。壁の外接箱と視線の交差でも
    // 判定し、視線を遮る壁を確実に薄くする。
    const line = new THREE.Ray(camPos, dir);
    for (const wall of walls) {
      if (!wall || !wall.parent || faded.has(wall)) continue;
      try {
        const box = new THREE.Box3().setFromObject(wall);
        if (box.isEmpty()) continue;
        // 大きな装飾グループの外接箱は視線と交差しやすく、背景まで
        // まとめて薄くなってしまう。外接箱判定は壁らしい大きさの
        // ものだけに使い、大きいものはレイキャストの結果だけに任せる
        const size = box.getSize(new THREE.Vector3());
        if (Math.max(size.x, size.y, size.z) > 9) continue;
        box.expandByScalar(0.05);
        const hitPoint = line.intersectBox(box, new THREE.Vector3());
        if (hitPoint && hitPoint.distanceTo(camPos) < dist - 0.4) faded.add(wall);
      } catch (e) { /* 判定できなくても会話は続ける */ }
    }
  }
  faded.forEach((obj: any) => {
    // 2つの視点で同じ壁を二重に差し替えない(戻すときに素材が迷子になる)
    if (st.fadedWallObjs.includes(obj)) return;
    st.fadedWallObjs.push(obj);
    const meshes: any[] = [];
    if (obj && typeof obj.traverse === 'function') obj.traverse((child: any) => { if (child && child.material) meshes.push(child); });
    else if (obj && obj.material) meshes.push(obj);
    for (const mesh of meshes) {
      try {
        const original = mesh.material;
        const fadedMat = original && typeof original.clone === 'function' ? original.clone() : original;
        if (fadedMat && fadedMat !== original) {
          const opacity = typeof original.opacity === 'number' ? original.opacity : 1;
          fadedMat.transparent = true;
          // ループ49: 開始瞬間に0.16へ跳ばさず、blendで寄せる(入りは元の濃さ)
          fadedMat.opacity = bossDialogueWallOpacity01(opacity, 0);
          fadedMat.depthWrite = false;
          mesh.material = fadedMat;
          st.fadedWalls.push({ mesh, original, faded: fadedMat, opacity });
        }
      } catch (e) { /* 薄くできなくても会話は続ける */ }
    }
  });
}

function restoreBossDialogueWalls(st: BossDialogueStagingState): void {
  for (const entry of st.fadedWalls) {
    try {
      if (entry.mesh && entry.mesh.material === entry.faded) entry.mesh.material = entry.original;
      if (entry.faded && typeof entry.faded.dispose === 'function') entry.faded.dispose();
    } catch (e) { /* noop */ }
  }
  st.fadedWalls = [];
  st.fadedWallObjs = [];
}

/** 演出モデルの素材を複製して、出現・退場のフェードに使える形にする */
function prepareBossDialogueFade(st: BossDialogueStagingState): void {
  if (!st.owned || !st.mesh || typeof st.mesh.traverse !== 'function') return;
  st.mesh.traverse((child: any) => {
    if (!child || !child.material) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    const cloned = mats.map((mat: any) => {
      if (!mat || typeof mat.clone !== 'function') return mat;
      const copy = mat.clone();
      st.fadeMaterials.push({
        mat: copy,
        opacity: typeof copy.opacity === 'number' ? copy.opacity : 1,
        transparent: !!copy.transparent,
      });
      copy.transparent = true;
      copy.opacity = 0;
      return copy;
    });
    child.material = Array.isArray(child.material) ? cloned : cloned[0];
  });
}
function applyBossDialogueFade(st: BossDialogueStagingState, alpha: number): void {
  for (const entry of st.fadeMaterials) {
    entry.mat.opacity = entry.opacity * alpha;
    entry.mat.transparent = alpha < 1 ? true : entry.transparent;
  }
}

/**
 * 会話演出を始める共通入口。mesh はボス(または衛兵)本体。
 * playerMark があれば主人公はそこへ滑らかに下がってボスと向かい合う。
 */
function startBossDialogueStaging(opts: {
  mesh: any; name: string; height: number; span: number; owned: boolean;
  bossX: number; bossZ: number;
  playerMark?: { x: number; z: number } | null;
  speakerNames?: string[];
}): boolean {
  if (!opts.mesh || typeof player === 'undefined' || !player) return false;
  if (bossDialogueStaging) endBossDialogueStaging(true);
  const playerTargetX = opts.playerMark ? opts.playerMark.x : player.position.x;
  const playerTargetZ = opts.playerMark ? opts.playerMark.z : player.position.z;
  // カメラを置く横方向は、遮る壁が少なく、反対側の背景にステージの
  // 壁や装飾が入る側を選ぶ(背景そのものを見せる。同点に近い場合は
  // 主人公が画面左・ボスが画面右になる側)
  let axisX = playerTargetX - opts.bossX;
  let axisZ = playerTargetZ - opts.bossZ;
  const axisLen = Math.hypot(axisX, axisZ) || 1;
  axisX /= axisLen; axisZ /= axisLen;
  const countsPlus = bossDialogueSideWallCounts(
    opts.bossX, opts.bossZ, playerTargetX, playerTargetZ, axisX, axisZ, axisZ, -axisX);
  const countsMinus = bossDialogueSideWallCounts(
    opts.bossX, opts.bossZ, playerTargetX, playerTargetZ, axisX, axisZ, -axisZ, axisX);
  const scorePlus = bossDialogueSideScore({ ...countsPlus, heroLeft: true });
  const scoreMinus = bossDialogueSideScore({ ...countsMinus, heroLeft: false });
  const sideSign = scoreMinus > scorePlus ? -1 : 1;
  const shot = computeBossDialogueShot({
    bossX: opts.bossX, bossZ: opts.bossZ,
    playerX: playerTargetX, playerZ: playerTargetZ,
    bossHeight: opts.height, bossSpan: opts.span,
    aspect: camera.aspect, sideSign,
  });
  const playerShot = computeBossDialoguePlayerShot({
    bossX: opts.bossX, bossZ: opts.bossZ,
    playerX: playerTargetX, playerZ: playerTargetZ,
    bossHeight: opts.height, bossSpan: opts.span,
    aspect: camera.aspect, sideSign,
  });
  const st: BossDialogueStagingState = {
    active: true,
    phase: 'in',
    mesh: opts.mesh,
    name: opts.name,
    owned: opts.owned,
    height: opts.height,
    span: opts.span,
    shot,
    playerShot,
    view: 'boss',
    viewT: 0,
    viewFromT: 0,
    viewStartedAt: 0,
    viewDurationMs: 680,
    choiceLift: 0,
    fadedWallObjs: [],
    blend: 0,
    phaseStartedAt: performance.now(),
    closedSince: 0,
    playerFrom: { x: player.position.x, y: player.position.y, z: player.position.z, rot: player.rotation.y },
    // 立ち位置の指定が無くても、その場でボスの方を向く(衛兵会話など)
    // 2026/12/16 修正(モーション点検ループ11): 主人公だけYが補間されず、
    // 橋・階段の上から平地の立ち位置へ滑ると浮く/沈んでいた。仲間と
    // 同じく立ち位置の地面高さ(stairsHeightAt)へ補間する。
    playerMark: {
      x: playerTargetX, z: playerTargetZ,
      y: (typeof (window as any).stairsHeightAt === 'function')
        ? (window as any).stairsHeightAt(playerTargetX, playerTargetZ) : player.position.y,
      rot: Math.atan2(opts.bossX - playerTargetX, opts.bossZ - playerTargetZ),
    },
    bossRotFrom: opts.mesh.rotation.y || 0,
    bossRotTo: Math.atan2(playerTargetX - opts.bossX, playerTargetZ - opts.bossZ),
    fadedWalls: [],
    hiddenDecorations: [],
    fadeMaterials: [],
    registryEntry: null,
    fogSaved: null,
    followers: [],
    lightSaved: null,
  };
  bossDialogueStaging = st;
  (window as any).__bossDialogueStaging = st;
  if (typeof document !== 'undefined' && document.body) document.body.classList.add('boss-dialogue-staging');
  opts.mesh.position.x = opts.bossX;
  opts.mesh.position.z = opts.bossZ;
  if (st.owned) {
    opts.mesh.position.y = 0;
    if (window.scene && opts.mesh.parent !== window.scene) window.scene.add(opts.mesh);
    prepareBossDialogueFade(st);
    // 2026/12/16 修正(ステージ13〜17点検): 門の前にボス本人の飾りが
    // 立っている場面(101 宝物庫の船長フィギュア)では、演出モデルと
    // 飾りが重なって二重に見えていた。立ち位置と重なる装飾だけを
    // 会話の間隠し、終わったら戻す(門そのものは背景なので隠さない)。
    const gateMesh = (typeof bossGate !== 'undefined' && bossGate) ? bossGate.mesh : null;
    const decorations = (typeof stageDecorations !== 'undefined' && Array.isArray(stageDecorations))
      ? stageDecorations : [];
    for (const obj of decorations) {
      if (!obj || obj === gateMesh || obj === opts.mesh || obj.visible === false) continue;
      if (obj.isPoints || obj.isLine || !obj.position) continue;
      if (Math.hypot(obj.position.x - opts.bossX, obj.position.z - opts.bossZ) < 1.2) {
        st.hiddenDecorations.push({ obj, visible: obj.visible !== false });
        obj.visible = false;
      }
    }
  }
  // 話している行でボス本体が小さく跳ねるよう、話者として登録する
  // 2026/12/26修正(周CQ): speakerNames は会話の全話者名のため、主人公・
  // タケオ・桜餅の行でもボスが喋る姿勢になっていた。味方の名前は
  // ボスの別名として登録しない(ボス本人の表記ゆれだけ残す)。
  const allySpeakerNames = ['あなた', '主人公', 'あなた（主人公）', 'タケオ', '桜餅'];
  const names = Array.from(new Set([opts.name, ...(opts.speakerNames || [])]
    .filter((n) => !!n && !allySpeakerNames.includes(n))));
  const registry = ((window as any).dialogueSpeakerRegistry ||= []);
  st.registryEntry = { mesh: opts.mesh, names };
  registry.push(st.registryEntry);
  // 追従する仲間も主人公の後ろへ一緒に下がり、ボスの前に取り残されないようにする
  if (opts.playerMark && typeof fieldPartyModels !== 'undefined' && Array.isArray(fieldPartyModels)) {
    fieldPartyModels.forEach((m: any, i: number) => {
      if (!m || m.visible === false) return;
      const back = 1.15 * (i + 1);
      const sideOff = (i - (fieldPartyModels.length - 1) / 2) * 0.85;
      let markX = playerTargetX + axisX * back + axisZ * sideOff;
      let markZ = playerTargetZ + axisZ * back - axisX * sideOff;
      if (!bossDialogueStandable(markX, markZ)) {
        // 2026/12/16 修正(モーション点検ループ11): 立ち位置が壁で対象外に
        // なった仲間は会話後に追従ワープで跳んでいた。近い代替位置
        // (手前・横ずらし)を探して会話中から一緒に寄せる。どこも立て
        // ない場合だけ従来どおり対象外にする。
        let foundAlt = false;
        const altBacks = [back, back * 0.7, 0.9, 0.6];
        const altSides = [sideOff, 0, sideOff + 0.85, sideOff - 0.85, sideOff + 1.7, sideOff - 1.7];
        outer: for (const ab of altBacks) {
          for (const as of altSides) {
            const tx = playerTargetX + axisX * ab + axisZ * as;
            const tz = playerTargetZ + axisZ * ab - axisX * as;
            if (bossDialogueStandable(tx, tz)) { markX = tx; markZ = tz; foundAlt = true; break outer; }
          }
        }
        if (!foundAlt) return;
      }
      st.followers.push({
        mesh: m, fromX: m.position.x, fromZ: m.position.z, fromY: m.position.y,
        markX, markZ,
        markY: (typeof (window as any).stairsHeightAt === 'function') ? (window as any).stairsHeightAt(markX, markZ) : m.position.y,
        rot: Math.atan2(opts.bossX - markX, opts.bossZ - markZ),
        fromRot: m.rotation.y,
      });
    });
  }
  fadeBossDialogueWalls(st);
  // プレイヤー発話の視点(ボスの少し上後方)でも壁に遮られないよう、
  // そちらの視線で遮る壁も同じく薄くする(門そのものは背景なので除く)
  fadeBossDialogueWalls(st, playerShot);
  // 背景そのものを見せるため、舞台セットは置かない(2026/12/15 ユーザー
  // 「ボス会話の背景エフェクトは逆にいらない」)。代わりに、暗いステージでも
  // 二人と背景の壁・門・地面が沈まないよう、会話の間だけ既存の環境光と
  // 太陽光を少し上げ、終わったら元へ戻す(点光源は増やさない)。
  if (typeof hemi !== 'undefined' && hemi && typeof sun !== 'undefined' && sun) {
    st.lightSaved = { hemi: hemi.intensity, sun: sun.intensity };
  }
  // 横構図は通常より遠くから見るため、会話の間だけ霧を遠ざけて
  // 二人が霧に沈まないようにする(終わったら元へ戻す)
  if (window.scene && window.scene.fog) {
    // ループ49: 開始瞬間に霧を遠ざけず、目標だけ控えてblendで寄せる
    st.fogSaved = {
      near: window.scene.fog.near, far: window.scene.fog.far,
      targetNear: Math.max(window.scene.fog.near, Math.max(shot.distance, playerShot.distance) * 0.9),
      targetFar: Math.max(window.scene.fog.far, Math.max(shot.distance, playerShot.distance) * 2.4),
    };
  }
  return true;
}
if (typeof window !== 'undefined') (window as any).startBossDialogueStaging = startBossDialogueStaging;

/**
 * ボスのいるフィールドの中でボスと会話する演出を始める。
 * 2026/12/17 変更(ユーザー指示): 会話はゲートの前では始めない。
 * ゲートに入ってボスのフィールドへ移動し、ボスに近づいたところで
 * 本物のボスと向かい合って話し、終わったら戦闘に入る。
 * 主人公は近づいた向きのまま、ボスから少し離れた立ち位置へ寄る。
 */
function startBossArenaDialogueStaging(enemy: any, speakerNames?: string[]): boolean {
  if (!enemy || !enemy.mesh || typeof player === 'undefined' || !player) return false;
  const bossX = enemy.mesh.position.x;
  const bossZ = enemy.mesh.position.z;
  let height = 3.6;
  let span = 3.9;
  try {
    // 素材ボスは待機中の実測寸法を優先する。bind pose箱は腕の広がりや
    // 頭上マーカーを含み、実寸とずれてカメラ距離・横ずらしを誤らせる。
    const measured = enemy.mesh.userData && enemy.mesh.userData.measuredSize;
    const meshScale = Math.abs(enemy.mesh.scale && enemy.mesh.scale.y) || 1;
    if (measured && Number.isFinite(measured.height) && measured.height > 0.1) {
      height = measured.height * meshScale;
      span = Math.max(measured.width || 0, measured.depth || 0) * meshScale;
    } else {
      // 2026/12/24 修正(リリース前チェック3周目): 頭上「！」マーカー(Sprite)は
      // Box3に含まれ、高さが約1.7水増しされてカメラが余分に引いていた。
      // Spriteを除いたメッシュだけの箱を測る。
      const bounds = new THREE.Box3();
      enemy.mesh.traverse((obj: any) => {
        if (obj && obj.isMesh && obj.geometry) bounds.expandByObject(obj);
      });
      const size = bounds.getSize(new THREE.Vector3());
      if (Number.isFinite(size.y) && size.y > 0.5) height = size.y;
      const measuredSpan = Math.max(size.x, size.z);
      if (Number.isFinite(measuredSpan) && measuredSpan > 0.5) span = measuredSpan;
    }
  } catch (e) { /* 測れなければ通常ボスの大きさで構図を作る */ }
  const gap = Math.max(2.4, Math.min(3.2, 2.2 + span * 0.22));
  const rawDx = player.position.x - bossX;
  const rawDz = player.position.z - bossZ;
  const rawLen = Math.hypot(rawDx, rawDz) || 1;
  // 近づいた向きを優先し、立てる場所が無ければ近い順に4方向を試す
  const axes = [
    { dx: rawDx / rawLen, dz: rawDz / rawLen },
    { dx: 0, dz: 1 }, { dx: 1, dz: 0 }, { dx: -1, dz: 0 }, { dx: 0, dz: -1 },
  ].sort((a, b) => (b.dx * rawDx + b.dz * rawDz) - (a.dx * rawDx + a.dz * rawDz));
  let markX = player.position.x;
  let markZ = player.position.z;
  for (const axis of axes) {
    let found: { x: number; z: number } | null = null;
    for (let d = gap; d >= 1.9; d -= 0.25) {
      const tx = bossX + axis.dx * d, tz = bossZ + axis.dz * d;
      if (bossDialogueStandable(tx, tz)) { found = { x: tx, z: tz }; break; }
    }
    if (found) { markX = found.x; markZ = found.z; break; }
  }
  return startBossDialogueStaging({
    mesh: enemy.mesh,
    name: (enemy.type && enemy.type.name) || enemy.baseTypeName || '',
    height, span, owned: false,
    bossX, bossZ,
    playerMark: { x: markX, z: markZ },
    speakerNames,
  });
}
if (typeof window !== 'undefined') (window as any).startBossArenaDialogueStaging = startBossArenaDialogueStaging;

/**
 * ボスのフィールドで、ボスに近づいたら導入会話を始める。
 * ゲートの前では会話を始めない(2026/12/17 ユーザー指示)。
 * 会話が終わったらそのまま戦闘に入る。初回だけ出す既読フラグは
 * 戦闘側と共通なので、戦闘開始時に会話が繰り返されることはない。
 * 裏ボス・EXボス・無限の島のボスは対象外で、従来どおり戦闘側の
 * 導入会話に任せる(ステージのボス本人と一致するときだけ出す)。
 */
function updateBossArenaIntroDialogue(): void {
  // ステージ9のボスの間だけ currentMapMode が 'stage' のままなので、
  // 場面名ではなく「ステージのボス本人が敵として立っていること」で判定する。
  // 迷宮の2階ではボス本人はまだ立っていないため、ゲート前では出ない。
  if (typeof currentMapMode === 'undefined'
    || (currentMapMode !== 'bossArena' && currentMapMode !== 'stage')) return;
  if (typeof battleState !== 'undefined' && battleState) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return;
  if (typeof encounterLocked !== 'undefined' && encounterLocked) return;
  if (typeof currentStageNo !== 'number') return;
  // 2026/12/17 追加(ユーザー要望): 初回会話を見たあとでも、一度倒したボスへの
  // 再戦では各ボス専用の短い再戦セリフを挟む。倒していない相手には出さない。
  const introSeen = typeof storyFlags !== 'undefined' && !!storyFlags[`seenBossIntro_stage${currentStageNo}`];
  if (typeof (window as any).getBossIntroLines !== 'function') return;
  if (typeof (window as any).showDialogueOnce !== 'function') return;
  const bossIdx = (typeof (window as any).bossDialogueTypeIdxForStage === 'function')
    ? (window as any).bossDialogueTypeIdxForStage(currentStageNo) : null;
  if (bossIdx === null) return;
  const boss = (typeof enemies !== 'undefined' && Array.isArray(enemies))
    ? enemies.find((e: any) => e && e.alive && e.isBoss && e.enemyTypeIdx === bossIdx && e.mesh
      && !e.isBossRush && !e.isInfiniteBoss && !e.isExBoss)
    : null;
  if (!boss || (boss as any).arenaIntroDialogueStarted) return;
  const dist = Math.hypot(player.position.x - boss.mesh.position.x, player.position.z - boss.mesh.position.z);
  if (dist >= 4.8) return;
  let lines = introSeen
    ? (typeof (window as any).getBossRematchLines === 'function'
      ? (window as any).getBossRematchLines(currentStageNo) : null)
    : (window as any).getBossIntroLines(currentStageNo);
  if (introSeen) {
    // 2026/12/20 修正(全体バグ点検): 撃破記録は種族名で入るため、話者名
    // (ステージ17は「寄生虫ビブリオ」)ではなくボス本人の種族名
    // (「のこりび菌王」)で引く。話者名で引くと再戦セリフが出なかった。
    const rematchBossNameRaw = ((boss as any).type && (boss as any).type.name)
      || (lines && lines[0] ? lines[0].name : '');
    // 2026/12/24 修正: ステージ17の配置名は仮の姿「寄生虫ビブリオ」だが
    // 撃破記録は最終形態「のこりび菌王」で入るため、記録名へ寄せる。
    const rematchBossName = rematchBossNameRaw === '寄生虫ビブリオ' ? 'のこりび菌王' : rematchBossNameRaw;
    const defeatCount = (typeof loreBossDefeatCounts !== 'undefined' && loreBossDefeatCounts)
      ? (loreBossDefeatCounts[String(rematchBossName).replace(/^怒りの/, '')] || 0) : 0;
    if (defeatCount < 1) return;
    if (typeof (window as any).getBossRematchLines === 'function') {
      lines = (window as any).getBossRematchLines(currentStageNo, defeatCount) || lines;
    }
  }
  // タケオ不在時はタケオのセリフを出さない
  if (lines && typeof storyFlags !== 'undefined' && storyFlags.seenTakeoCurseAftermath
    && !(typeof party !== 'undefined' && Array.isArray(party) && party.some((f: any) => f && (f.isTakeoAlly || f.name === 'タケオ')))) {
    lines = lines.filter((l: any) => l && l.name !== 'タケオ');
  }
  if (!lines || !lines.length) return;
  (boss as any).arenaIntroDialogueStarted = true;
  const speakerNames = lines
    .filter((l: any) => l && typeof l.name === 'string' && l.name)
    .map((l: any) => l.name);
  startBossArenaDialogueStaging(boss, speakerNames);
  const afterDialogue = () => {
    // 会話が終わったらそのまま戦闘へ。カメラは退場の動きで戻りながら
    // エンカウントの暗転へつながる。
    if (typeof triggerEncounter === 'function') triggerEncounter(boss);
  };
  if (introSeen) {
    // 再戦セリフは毎回出す(既読フラグは初回会話のものなので触らない)。
    // 戦闘側で繰り返さないよう、出したステージを覚えておく。
    (window as any).__rematchLineShownForStage = currentStageNo;
    (window as any).showDialogue(lines, afterDialogue);
  } else {
    // 2026/12/18 追加(ボス登場カード): フィールドで初回会話を見た直後は、
    // 戦闘側では既読扱いになるため、登場カードを初回(長く)出す印を立てる。
    (window as any).__bossCardFirstTimeStage = currentStageNo;
    (window as any).showDialogueOnce(`seenBossIntro_stage${currentStageNo}`, lines, afterDialogue);
  }
}
if (typeof window !== 'undefined') (window as any).updateBossArenaIntroDialogue = updateBossArenaIntroDialogue;

/** 会話演出を終わらせる。immediate ならその場で片付ける(場面切替・戦闘開始) */
function endBossDialogueStaging(immediate: boolean = false): void {
  const st = bossDialogueStaging;
  if (!st) return;
  if (!immediate && st.phase !== 'out') {
    st.phase = 'out';
    st.phaseStartedAt = performance.now();
    return;
  }
  if (!immediate) return; // 退場中は updateCamera が片付ける
  restoreBossDialogueWalls(st);
  for (const entry of st.hiddenDecorations) {
    if (entry.obj) entry.obj.visible = entry.visible;
  }
  st.hiddenDecorations = [];
  if (st.lightSaved) {
    if (typeof hemi !== 'undefined' && hemi) hemi.intensity = st.lightSaved.hemi;
    if (typeof sun !== 'undefined' && sun) sun.intensity = st.lightSaved.sun;
    st.lightSaved = null;
  }
  if (st.fogSaved && window.scene && window.scene.fog) {
    window.scene.fog.near = st.fogSaved.near;
    window.scene.fog.far = st.fogSaved.far;
    st.fogSaved = null;
  }
  const registry = (window as any).dialogueSpeakerRegistry;
  if (Array.isArray(registry) && st.registryEntry) {
    (window as any).dialogueSpeakerRegistry = registry.filter((entry: any) => entry !== st.registryEntry);
  }
  if (st.mesh && typeof (window as any).restoreDialogueSpeakerPose === 'function') (window as any).restoreDialogueSpeakerPose(st.mesh);
  else if (st.mesh && st.mesh.userData) delete st.mesh.userData.dialogueTalkAnim;
  if (st.owned && st.mesh) {
    if (window.scene) window.scene.remove(st.mesh);
    if (typeof disposeStageGeometry === 'function') disposeStageGeometry(st.mesh);
  }
  st.active = false;
  if (typeof document !== 'undefined' && document.body) document.body.classList.remove('boss-dialogue-staging');
  bossDialogueStaging = null;
  (window as any).__bossDialogueStaging = null;
}
if (typeof window !== 'undefined') (window as any).endBossDialogueStaging = endBossDialogueStaging;

/**
 * 2026/12/26修正(周DU): セーブ置き換え(競合控え復元・ファイル読み込み・
 * はじめから・つづきから)で冒険が置き換わったら、ボス会話系
 * (フィールド導入・戦闘導入・勝利/フィナーレ)と門前警告・門前確認も
 * 畳む。周CWは選択肢だけ、周CX/DIは戦闘と結果画面を畳んだが、会話
 * そのものは残り、置き換え後に送ると終了処理(戦闘開始・宝箱出現・
 * クリア記録の再確定・加入・ゲート遷移)が置き換え後の冒険で成立
 * し得た。勝利記録自体は勝利確定時点で保存済み(周BK/CQ)で、ここで
 * 消えるのは表示と続きだけ。宝箱は再戦で取り直せる既知の扱いのまま。
 * 通常会話は周CWの判断どおり畳まない(ボス会話の印があるときだけ)。
 * 話者の姿勢は closeDialogueForSaveRestore が待機へ戻し、会話カメラ・
 * 壁・霧・光は endBossDialogueStaging(true) が戻す。
 */
function resetBossDialogueStateForSaveRestore(): void {
  const w = window as any;
  const dialogueBox = typeof document !== 'undefined'
    ? document.getElementById('dialogue-box') : null;
  const bossTalkOpen = !!(dialogueBox && dialogueBox.classList
    && dialogueBox.classList.contains('boss-talk'));
  if (bossDialogueStaging || bossTalkOpen
    || w.bossIntroSequenceActive || w.__bossVictorySequenceActive) {
    if (typeof w.closeDialogueForSaveRestore === 'function') {
      w.closeDialogueForSaveRestore();
    }
  }
  if (dialogueBox && dialogueBox.classList) dialogueBox.classList.remove('boss-talk');
  w.onDialogueLineShown = undefined;
  if (bossDialogueStaging) endBossDialogueStaging(true);
  // 門前警告・門前確認は「はい」の続き(警告済み印・ゲート遷移)を
  // 置き換え後の冒険で成立させない。無関係な確認はid一致でのみ閉じる。
  if (typeof w.closeConfirmDialog === 'function') {
    w.closeConfirmDialog('boss-gate-food-poison-warning');
    w.closeConfirmDialog('boss-gate-prep-warning');
    w.closeConfirmDialog('boss-gate-confirm');
  }
  if (typeof bossGate !== 'undefined' && bossGate) bossGate.promptOpen = false;
  w.bossIntroSequenceActive = false;
  w.__bossVictorySequenceActive = false;
  w.__rematchLineShownForStage = null;
  w.__bossCardFirstTimeStage = null;
}
if (typeof window !== 'undefined') (window as any).resetBossDialogueStateForSaveRestore = resetBossDialogueStateForSaveRestore;

/**
 * 会話カメラの毎フレーム更新。updateCamera の通常計算のあとに呼び、
 * 通常の見下ろし位置と会話構図を blend で混ぜる。
 */
function applyBossDialogueCamera(normalPos: any, normalLook: any): boolean {
  const st = bossDialogueStaging;
  if (!st) return false;
  const now = performance.now();
  // 戦闘が始まったら会話カメラは残さない
  if (typeof battleState !== 'undefined' && battleState) {
    endBossDialogueStaging(true);
    return false;
  }
  const dialogueIsOpen = typeof dialogueOpen !== 'undefined' && dialogueOpen;
  const confirmIsOpen = typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen;
  if (st.phase === 'in') {
    const t = (now - st.phaseStartedAt) / 850;
    st.blend = bossDialogueEase(t);
    if (t >= 1) { st.phase = 'hold'; st.blend = 1; }
  } else if (st.phase === 'hold') {
    st.blend = 1;
    // 会話も確認も閉じたままなら、置き去りにせずカメラを戻す(安全弁)
    if (!dialogueIsOpen && !confirmIsOpen) {
      if (!st.closedSince) st.closedSince = now;
      else if (now - st.closedSince > 1200) endBossDialogueStaging(false);
    } else {
      st.closedSince = 0;
    }
  } else {
    const t = (now - st.phaseStartedAt) / 700;
    st.blend = 1 - bossDialogueEase(t);
    if (t >= 1) {
      endBossDialogueStaging(true);
      return false;
    }
  }
  const e = st.blend;
  // 主人公は立ち位置へ滑らかに下がり、ボスの方を向く
  if (st.playerMark && typeof player !== 'undefined' && player) {
    const slide = st.phase === 'out' ? 1 : e;
    player.position.x = st.playerFrom.x + (st.playerMark.x - st.playerFrom.x) * slide;
    player.position.y = st.playerFrom.y + (st.playerMark.y - st.playerFrom.y) * slide;
    player.position.z = st.playerFrom.z + (st.playerMark.z - st.playerFrom.z) * slide;
    player.rotation.y = bossDialogueAngleLerp(st.playerFrom.rot, st.playerMark.rot, slide);
    // 立ち位置へ滑る間は歩行ポーズを付ける(脚・腕が止まったまま滑っていた)
    const slideDt = Math.min(0.1, Math.max(0.001, (now - ((st as any).lastSlideAt || now)) / 1000));
    (st as any).lastSlideAt = now;
    const slideDelta = Math.abs(slide - ((st as any).prevSlide ?? slide));
    (st as any).prevSlide = slide;
    const playerSlideDist = Math.hypot(st.playerMark.x - st.playerFrom.x, st.playerMark.z - st.playerFrom.z) * slideDelta;
    if (typeof updateWalkAnimation === 'function') updateWalkAnimation(player, slideDt, playerSlideDist > 0.0005);
    for (const f of st.followers) {
      if (!f.mesh) continue;
      f.mesh.position.x = f.fromX + (f.markX - f.fromX) * slide;
      f.mesh.position.z = f.fromZ + (f.markZ - f.fromZ) * slide;
      // 階段上の高さ・歩行の弾みを平地の立ち位置へ持ち越さない
      f.mesh.position.y = f.fromY + ((f.markY ?? f.fromY) - f.fromY) * slide;
      f.mesh.rotation.y = bossDialogueAngleLerp(f.fromRot, f.rot, slide); // 向きが初フレームで跳ばない
      const fSlideDist = Math.hypot(f.markX - f.fromX, f.markZ - f.fromZ) * slideDelta;
      if (typeof (window as any).updateFollowerWalkMotion === 'function') {
        (window as any).updateFollowerWalkMotion(f.mesh, slideDt, fSlideDist);
      }
      // 素材クリップの仲間も滑る間・会話中に凍らせない(主人公・ボスと同じ)
      if (typeof window.updateCharacterPresentation === 'function') {
        window.updateCharacterPresentation(f.mesh, now);
      }
    }
  }
  if (st.mesh) {
    st.mesh.rotation.y = bossDialogueAngleLerp(st.bossRotFrom, st.bossRotTo, st.phase === 'out' ? 1 : e);
    // 待機の呼吸アニメーション(フィールドの敵と同じ)
    if (typeof window.updateCharacterPresentation === 'function') {
      window.updateCharacterPresentation(st.mesh, now);
    }
  }
  if (st.owned) applyBossDialogueFade(st, e);
  // ループ49: 遮る壁の濃さと霧もblendへ追従させる(開始・終了の二値跳び解消)
  for (const entry of st.fadedWalls) {
    if (entry.faded) entry.faded.opacity = bossDialogueWallOpacity01(entry.opacity, e);
  }
  if (st.fogSaved && window.scene && window.scene.fog) {
    window.scene.fog.near = bossDialogueFogValue(st.fogSaved.near, st.fogSaved.targetNear, e);
    window.scene.fog.far = bossDialogueFogValue(st.fogSaved.far, st.fogSaved.targetFar, e);
  }
  if (st.lightSaved) {
    const light = bossDialogueLightIntensity(st.lightSaved.hemi, st.lightSaved.sun, e);
    if (typeof hemi !== 'undefined' && hemi) hemi.intensity = light.hemi;
    if (typeof sun !== 'undefined' && sun) sun.intensity = light.sun;
  }
  // 2026/12/17 追加: 話者で視点を切り替える。ボス発話は主人公の真後ろ、
  // プレイヤー発話・返事の選択中はボスの少し上後方。確認ダイアログ中は
  // 直前の視点を保つ。ゆれ設定/reduced-motion で切り替えを短く静かにする。
  if (dialogueIsOpen && st.phase !== 'out') {
    const speakerEl = typeof document !== 'undefined' ? document.getElementById('dialogue-name') : null;
    const speaker = speakerEl ? (speakerEl.textContent || '').trim() : '';
    const choiceOpen = !!(window as any).dialogueChoiceOpen;
    const target = bossDialogueViewTarget(speaker, choiceOpen, st.view);
    if (target !== st.view) {
      st.view = target;
      st.viewFromT = st.viewT;
      st.viewStartedAt = now;
      const shakeScale = (typeof window.getScreenShakeScale === 'function') ? window.getScreenShakeScale() : 1;
      const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      st.viewDurationMs = bossDialogueViewDurationMs(shakeScale, reduced);
    }
  }
  {
    const targetT = st.view === 'player' ? 1 : 0;
    if (st.viewStartedAt > 0 && st.viewT !== targetT) {
      const p = bossDialogueEase((now - st.viewStartedAt) / Math.max(1, st.viewDurationMs));
      st.viewT = st.viewFromT + (targetT - st.viewFromT) * p;
      if (p >= 1) st.viewT = targetT;
    } else if (st.viewStartedAt === 0) {
      st.viewT = targetT;
    }
  }
  const shakeForArc = (typeof window.getScreenShakeScale === 'function') ? window.getScreenShakeScale() : 1;
  const viewShot = bossDialogueViewShotAt(st.shot, st.playerShot, st.viewT, shakeForArc);
  // 選択肢ボックスに主人公が隠れないよう注視点を下げる(横長画面のみ)
  const choiceLiftTarget = bossDialogueChoiceLookLift(camera.aspect, !!(window as any).dialogueChoiceOpen) * st.viewT;
  st.choiceLift += (choiceLiftTarget - st.choiceLift) * 0.14;
  viewShot.lookY += st.choiceLift;
  camera.position.set(
    normalPos.x + (viewShot.camX - normalPos.x) * e,
    normalPos.y + (viewShot.camY - normalPos.y) * e,
    normalPos.z + (viewShot.camZ - normalPos.z) * e,
  );
  _camLook.set(
    normalLook.x + (viewShot.lookX - normalLook.x) * e,
    normalLook.y + (viewShot.lookY - normalLook.y) * e,
    normalLook.z + (viewShot.lookZ - normalLook.z) * e,
  );
  camera.lookAt(_camLook);
  return true;
}

function updateCamera(frameDt?: number) {
  // 2026/12/05 追加: 縦画面のFOV補正はここでも毎フレーム確かめる。
  // graphics-settings.ts は後読みのため、起動直後は補正関数が無く、リサイズも
  // 来ない端末では補正が効かないままになっていた(実測で確認)。aspect は resize
  // ハンドラが保つので、ここでは「今の aspect に対する補正値と違うときだけ」直す。
  if (typeof window.getPortraitFov === 'function') {
    const wantFov = window.getPortraitFov(FIELD_CAMERA_BASE_FOV, camera.aspect);
    if (Math.abs(camera.fov - wantFov) > 0.01) {
      camera.fov = wantFov;
      camera.updateProjectionMatrix();
    }
  }
  // 2026/10/16 追加: 設定の「カメラの距離」(近い=0.85 / ふつう=1 / 遠い=1.2)
  const camDistanceScale = (typeof window.getCameraDistanceScale === 'function') ? window.getCameraDistanceScale() : 1;
  // 2026/10/23 追加: 祭壇(ステージ10のハブ)では少し引いて、半円に並んだ鳥居と額がまとめて見えるようにする
  const altarPullBack = (typeof currentMapMode !== 'undefined' && currentMapMode === 'altar') ? 1.8 : 1;
  // 2026/12/13 追加(ステージ16刷新): トロッコ乗車中は少し引いて先の線路を見せる
  // 2026/12/14 修正(かくかく対策): 乗降で引きが瞬時に切り替わっていたため、
  // 目標値へなめらかに寄せる(フレーム間隔が取れない場合は小さく進める)。
  const trolleyPullBackTarget = (window as any).stage16TrolleyRiding ? 1.28 : 1;
  // 2026/12/14 修正: フレームごとの固定割合だと、FPSで寄る速さが変わる。
  // 経過時間で寄せる(低FPSでも同じ時間で引きが変わる)。
  const camNowMs = performance.now();
  // 2026/12/16 修正(トロッコ視点かくかく再々指摘): カメラの経過時間は
  // 主人公移動と同じフレーム時間(animate の dt)を使う。以前は
  // updateCamera 呼び出し間隔を実時刻で測っていたため、フレーム内の
  // 処理時間のばらつきがそのままカメラdtのばらつきになり、主人公の
  // 移動量と食い違って視点が跳ねていた(実測: 間隔ばらつき60fpsで
  // カメラ速度の跳ね p99 4.08→1.01 m/s)。引数なしの呼び出しだけ
  // 従来の実時刻計測へ落とす。
  const camDt = (typeof frameDt === 'number' && Number.isFinite(frameDt))
    ? Math.max(0, Math.min(0.05, frameDt))
    : (camPrevUpdateAt > 0
      ? Math.max(0, Math.min(0.05, (camNowMs - camPrevUpdateAt) / 1000)) : 1 / 60);
  camPrevUpdateAt = camNowMs;
  trolleyPullBackSmooth += (trolleyPullBackTarget - trolleyPullBackSmooth)
    * (1 - Math.exp(-3.6 * camDt));
  if (Math.abs(trolleyPullBackTarget - trolleyPullBackSmooth) < 0.002) {
    trolleyPullBackSmooth = trolleyPullBackTarget;
  }
  const trolleyPullBack = trolleyPullBackSmooth;
  const stageOffset = typeof currentStageNo === 'number' ? STAGE_CAMERA_OFFSETS[currentStageNo] : null;
  // 2026/12/09 修正: 毎フレームの Vector3 生成をやめ、使い回しの作業用ベクトルで計算する
  _camOffset.set(stageOffset?.x ?? 0, stageOffset?.y ?? 9, stageOffset?.z ?? 7)
    .multiplyScalar(camDistanceScale * altarPullBack * trolleyPullBack);
  // 2026/12/13 追加(ステージ16刷新): 乗車中の小さな揺れ(設定の「画面のゆれ」に連動)
  // 2026/12/16 修正(トロッコ視点かくかく再指摘): 揺れを _camOffset へ
  // 足すと、迷宮クランプの横オフセット符号保持が揺れの符号反転ごとに
  // 効いて、カメラ目標が主人公の左右±1.2・高さ+約0.72へ切り替わり、
  // バネがそれを追って視点が大きく左右へ振れていた(実測で1フレーム
  // 最大約1.1m移動)。揺れは見た目だけのものなので、クランプとバネの
  // 後でカメラ位置へだけ足す(振幅・速さ・設定連動は従来どおり)。
  let trolleyShakeX = 0;
  let trolleyShakeY = 0;
  if ((window as any).stage16TrolleyRiding) {
    const shakeScale = (typeof window.getScreenShakeScale === 'function') ? window.getScreenShakeScale() : 1;
    if (shakeScale > 0) {
      const t = performance.now() / 1000;
      // 2026/12/14 修正(かくかく対策): 高周波の揺れ(23Hz/17Hz)が
      // かくかく感の一因だったため、弱くゆっくりにする。
      // 上下は絶対値だと折り返しで速度が跳ねるため、正弦のままにする。
      trolleyShakeX = Math.sin(t * 8) * 0.02 * shakeScale;
      trolleyShakeY = Math.sin(t * 6) * 0.018 * shakeScale;
    }
  }
  _camTarget.copy(player.position).add(_camOffset);
  _camLookTarget.copy(player.position);
  _camLookTarget.y += 0.6;
  // 2026/12/17 追加: 迷路の釣りゲートで投げたら目印側へ寄せ、決着後は戻す。
  // 移動量は投げた瞬間の通常構図で固定し、中断して歩き出しても
  // 目印へ引っ張られない。迷宮クランプはこの後で従来どおり効かせる。
  const mazeFishingFocus = (typeof (window as any).getMazeFishingCameraFocus === 'function')
    ? (window as any).getMazeFishingCameraFocus() : null;
  const mazeFishingCameraActive = !!(mazeFishingFocus && mazeFishingFocus.active);
  if (mazeFishingCameraActive && !mazeFishingCameraWasActive && mazeFishingFocus
    && typeof (window as any).fishingCameraShiftFor === 'function') {
    mazeFishingCameraShift = (window as any).fishingCameraShiftFor(
      _camTarget, _camLookTarget, mazeFishingFocus, 0.12, 0.5);
  }
  mazeFishingCameraWasActive = mazeFishingCameraActive;
  const mazeFishingCameraAmount = (typeof (window as any).stepFishingCameraTransition === 'function')
    ? (window as any).stepFishingCameraTransition(
      mazeFishingCameraTransition,
      mazeFishingCameraActive,
      camDt,
      mazeFishingCameraActive ? 850 : 900,
    )
    : 0;
  _camTarget.x += mazeFishingCameraShift.posX * mazeFishingCameraAmount;
  _camTarget.y += mazeFishingCameraShift.posY * mazeFishingCameraAmount;
  _camTarget.z += mazeFishingCameraShift.posZ * mazeFishingCameraAmount;
  _camLookTarget.x += mazeFishingCameraShift.lookX * mazeFishingCameraAmount;
  _camLookTarget.y += mazeFishingCameraShift.lookY * mazeFishingCameraAmount;
  _camLookTarget.z += mazeFishingCameraShift.lookZ * mazeFishingCameraAmount;
  // 食中毒発動時の「画面が揺れる」演出 (2026/08/01 追加)
  if (typeof getFoodPoisonShakeOffset === 'function') {
    const shake = getFoodPoisonShakeOffset();
    _camTarget.x += shake.x;
    _camTarget.y += shake.y;
  }
  // 2026/12/09 追加(実機報告): グリッド迷宮(ミニマップ表示中)ではカメラ位置を
  // 迷宮の内側に収める。村・島・手作りマップ(ステージ4等)には効かせない。
  // クランプでカメラがプレイヤーを追い越すと視点が反転するため、反転防止つきの
  // clampMazeCameraTarget を使う。
  if (typeof currentMapMode !== 'undefined' && currentMapMode === 'stage'
    && !(typeof isCurrentVillage !== 'undefined' && isCurrentVillage)
    && typeof minimapWrapEl !== 'undefined' && minimapWrapEl && minimapWrapEl.style.display !== 'none'
    && typeof currentMazeGrid !== 'undefined' && currentMazeGrid) {
    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 0;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 0;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    if (cols > 0 && rows > 0 && currentMazeGrid.length === rows && currentMazeGrid[0] && currentMazeGrid[0].length === cols) {
      const clamped = clampMazeCameraTarget(
        _camTarget,
        player.position,
        _camOffset,
        cols * cellConst / 2 - 0.8,
        rows * cellConst / 2 - 0.8,
      );
      _camTarget.set(clamped.x, clamped.y, clamped.z);
    }
  }
  // フィールド移動中の追従遅れによる画面の揺れをなくし、常に一定の視点で追従する。
  // トロッコ乗車中だけは速度つきのバネで追従し、フレーム落ちや角での
  // 小さな速度変化が画面の揺れにならないようにする(等速では遅れない)。
  if ((window as any).stage16TrolleyRiding) {
    if (!camSmoothActive) {
      _camSmoothPos.copy(_camTarget);
      _camSmoothVel.set(0, 0, 0);
      _camPrevTarget.copy(_camTarget);
      _camSmoothLook.copy(_camLookTarget);
      _camSmoothLookVel.set(0, 0, 0);
      _camPrevLookTarget.copy(_camLookTarget);
      camSmoothActive = true;
    }
    if (camDt > 0) {
      // 目標の速度を見込む(等速走行で遅れが出ないように)。
      // 位置は4刻みで積分し、注視点も同じバネで追従させる。
      _camTargetVel.copy(_camTarget).sub(_camPrevTarget).divideScalar(camDt);
      trolleyCameraSpringStep(_camSmoothPos, _camSmoothVel, _camTarget, _camTargetVel, camDt, 4);
      _camPrevTarget.copy(_camTarget);
      _camLookTargetVel.copy(_camLookTarget).sub(_camPrevLookTarget).divideScalar(camDt);
      trolleyCameraSpringStep(_camSmoothLook, _camSmoothLookVel, _camLookTarget, _camLookTargetVel, camDt, 1);
      _camPrevLookTarget.copy(_camLookTarget);
    }
    // camDt=0 のフレームでも剛体位置へ戻さない(戻すと視点が跳ぶ)
    camera.position.copy(_camSmoothPos);
    _camLook.copy(_camSmoothLook);
  } else {
    camSmoothActive = false;
    camera.position.copy(_camTarget);
    _camLook.copy(_camLookTarget);
  }
  // 2026/12/15 追加(ボスのフィールド会話): 会話中は見下ろしから、
  // 主人公とボスが向かい合う目線の高さの構図へ寄せる
  if (applyBossDialogueCamera(camera.position, _camLook)) return;
  // トロッコの揺れは最後にカメラ位置へだけ足す(クランプ・バネへ入れない)
  camera.position.x += trolleyShakeX;
  camera.position.y += trolleyShakeY;
  camera.lookAt(_camLook);
}

/* ---------------------------------------------------------
   丸型障害物との衝突判定 (現状は装飾岩のみ使用)
--------------------------------------------------------- */
function checkCollision(x: number, z: number, radius: number, fromX?: number, fromZ?: number) {
  for (const o of obstacles) {
    // 2026/12/16 軽量化: 遠い障害物は二乗距離で先に除き、hypotは当たった
    // ときだけ計算する。判定結果は従来と同一(距離<半径 ⇔ 二乗距離<半径^2)。
    const dx = x - o.x, dz = z - o.z;
    const reach = radius + o.r;
    if (dx * dx + dz * dz >= reach * reach) continue;
    const dist = Math.hypot(dx, dz);
    if (dist < reach) {
      // 2026/11/25 追加(詰み防止): すでに輪の内側にいる(出現・ワープ・押し出しなどで入ってしまった)ときは、
      // 外へ向かう動きだけは許す。以前は内側から出る動きまで止めて、その場から動けなくなった。
      if (typeof fromX === 'number' && typeof fromZ === 'number' && dist > Math.hypot(fromX - o.x, fromZ - o.z) + 1e-6) continue;
      return true;
    }
  }
  return false;
}

/* ---------------------------------------------------------
   めり込み状態からの脱出救済 (2026/12/12 追加: 詰み防止)
   「移動で入れる場所は、移動で出られる」不変条件の最後の保証。
   壁・丸障害物にめり込んだ状態(跳躍やワープの着地、壁の出現などで
   起こりうる)で、入力しても0.5秒間まったく動けないときだけ、
   めり込みが深くならない経路で最も近い立てる場所へ戻す。
   立てる場所で壁を押し続けている通常の操作では発動しない。
--------------------------------------------------------- */
let fieldWedgeTimer = 0;
/* ---------------------------------------------------------
   めり込み押し出し (2026/12/12 追加: 詰み不具合4の修正)
   壁セグメントの端点や角をまたいだ位置では、壁と丸障害物の
   「深くならない動きだけ許す」救済同士が競合し、全方向の
   移動が拒否されるデッドロックが起きた。移動判定の救済に
   頼らず、めり込んでいる間は毎フレーム最小の押し出しで
   めり込み自体を解消する。立てる場所(めり込みなし)では
   何もしないので通常の壁押し・操作感には影響しない。
--------------------------------------------------------- */
function fieldPenetrationPush(x: number, z: number): { px: number; pz: number; pen: number } {
  let px = 0, pz = 0, pen = 0;
  for (const w of mazeWallColliders) {
    const depth = wallPenetrationDepth(w, x, z, 0.4);
    if (depth <= 0) continue;
    pen = Math.max(pen, depth);
    const cx = Math.max(w.minX, Math.min(x, w.maxX));
    const cz = Math.max(w.minZ, Math.min(z, w.maxZ));
    const dx = x - cx, dz = z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 > 0) {
      const d = Math.sqrt(d2);
      px += (dx / d) * depth;
      pz += (dz / d) * depth;
    } else {
      // 箱の中: いちばん近い面の外へ押し出す
      const west = x - w.minX, east = w.maxX - x, north = z - w.minZ, south = w.maxZ - z;
      const m = Math.min(west, east, north, south);
      if (m === west) px -= west + 0.4;
      else if (m === east) px += east + 0.4;
      else if (m === north) pz -= north + 0.4;
      else pz += south + 0.4;
    }
  }
  for (const o of obstacles) {
    const reach = 0.5 + o.r;
    const dx = x - o.x, dz = z - o.z;
    const dist = Math.hypot(dx, dz);
    if (dist >= reach) continue;
    pen = Math.max(pen, reach - dist);
    if (dist > 1e-6) {
      px += (dx / dist) * (reach - dist);
      pz += (dz / dist) * (reach - dist);
    } else {
      pz -= reach;
    }
  }
  return { px, pz, pen };
}
function depenetrateFieldPosition(): boolean {
  const p = (typeof player !== 'undefined' && player) ? player : (window as any).player;
  if (!p) return false;
  let moved = false;
  // 壁・障害物ごとに順に押し出す(合計ベクトルだと角で打ち消し合って
  // 止まるため)。1つ押し出すたびに次の判定は新しい位置で行う。
  const applyPush = (px: number, pz: number): boolean => {
    const len = Math.hypot(px, pz);
    if (len < 1e-6) return false;
    const scale = Math.min(1, 0.25 / len);
    let nx = p.position.x + px * scale;
    let nz = p.position.z + pz * scale;
    if (!isFieldPositionAllowed(nx, nz)) {
      nx = p.position.x + px * scale * 0.5;
      nz = p.position.z + pz * scale * 0.5;
      if (!isFieldPositionAllowed(nx, nz)) return false;
    }
    p.position.x = nx;
    p.position.z = nz;
    moved = true;
    return true;
  };
  for (let iter = 0; iter < 12; iter++) {
    let anyPen = false;
    for (const w of mazeWallColliders) {
      const x = p.position.x, z = p.position.z;
      const depth = wallPenetrationDepth(w, x, z, 0.4);
      if (depth <= 0) continue;
      anyPen = true;
      const cx = Math.max(w.minX, Math.min(x, w.maxX));
      const cz = Math.max(w.minZ, Math.min(z, w.maxZ));
      const dx = x - cx, dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 > 0) {
        const d = Math.sqrt(d2);
        applyPush((dx / d) * (depth + 0.01), (dz / d) * (depth + 0.01));
      } else {
        const west = x - w.minX, east = w.maxX - x, north = z - w.minZ, south = w.maxZ - z;
        const m = Math.min(west, east, north, south);
        if (m === west) applyPush(-(west + 0.41), 0);
        else if (m === east) applyPush(east + 0.41, 0);
        else if (m === north) applyPush(0, -(north + 0.41));
        else applyPush(0, south + 0.41);
      }
    }
    for (const o of obstacles) {
      const x = p.position.x, z = p.position.z;
      const reach = 0.5 + o.r;
      const dx = x - o.x, dz = z - o.z;
      const dist = Math.hypot(dx, dz);
      if (dist >= reach) continue;
      anyPen = true;
      if (dist > 1e-6) applyPush((dx / dist) * (reach - dist + 0.01), (dz / dist) * (reach - dist + 0.01));
      else applyPush(0, -reach);
    }
    if (!anyPen) break;
  }
  return moved;
}
function recoverFieldWedgeIfNeeded(dt: number, movingInput: boolean, movedDist: number): boolean {
  if (!movingInput || movedDist > 0.001) { fieldWedgeTimer = 0; return false; }
  fieldWedgeTimer += dt;
  if (fieldWedgeTimer < 0.5) return false;
  fieldWedgeTimer = 0;
  const p = (typeof player !== 'undefined' && player) ? player : (window as any).player;
  if (!p) return false;
  const standable = (x: number, z: number): boolean =>
    isFieldPositionAllowed(x, z) && !checkCollision(x, z, 0.5) && !collidesWithWalls(x, z, 0.4);
  const sx = p.position.x, sz = p.position.z;
  // 2026/12/12 修正(詰み不具合5再発型): めり込んでいなくても、移動先の
  // 重なり判定と滑りの接触条件の組み合わせで全方向が止まる状態が
  // ありえた。立てるかどうかではなく「実際に動ける方向があるか」で
  // 判定する。動ける方向が1つでもあれば通常の壁押しなので発動しない。
  const canMoveSomewhere = (x: number, z: number): boolean => {
    for (const step of [0.08, 0.02]) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const l = Math.hypot(dx, dz);
        const mx = (dx / l) * step, mz = (dz / l) * step;
        let nx2 = x, nz2 = z;
        if (isFieldPositionAllowed(nx2 + mx, nz2) && !checkCollision(nx2 + mx, nz2, 0.5, nx2, nz2) && !collidesWithWalls(nx2 + mx, nz2, 0.4, nx2, nz2)) nx2 += mx;
        if (isFieldPositionAllowed(nx2, nz2 + mz) && !checkCollision(nx2, nz2 + mz, 0.5, nx2, nz2) && !collidesWithWalls(nx2, nz2 + mz, 0.4, nx2, nz2)) nz2 += mz;
        if (nx2 === x && nz2 === z && mx !== 0 && mz !== 0) {
          const diagX = x + mx, diagZ = z + mz;
          if (isFieldPositionAllowed(diagX, diagZ) && !checkCollision(diagX, diagZ, 0.5, x, z) && !collidesWithWalls(diagX, diagZ, 0.4, x, z)) { nx2 = diagX; nz2 = diagZ; }
        }
        if (Math.hypot(nx2 - x, nz2 - z) > 0.001) return true;
      }
    }
    return false;
  };
  // めり込んでいる場合は従来どおり救済する。立てる場合は、全方向
  // 止まる状態のときだけ救済する(通常の壁押しでは発動しない)。
  if (standable(sx, sz) && canMoveSomewhere(sx, sz)) return false;
  // 2026/12/12 修正(詰み不具合4): 直線で「深くならない」経路だけでは
  // 壁の角をまたいだ位置から出られないことがあった。格子探索で
  // めり込みが開始時よりほぼ深くならない範囲をたどり、最も近い
  // 立てる場所へ戻す。戻り先は「立てる」だけでなく「実際に動ける」
  // 場所にする(全方向停止の再発防止)。
  const penAt = (x: number, z: number): number => fieldPenetrationPush(x, z).pen;
  const startPen = penAt(sx, sz);
  // 立てるが全方向止まるシールでは、壁と障害物の隙間(主人公より狭い)を
  // 通る経路しか無いことがある。壁の箱の中心に入る深さ(0.4以上)には
  // 届かない範囲で、隙間を通る救済を許す(壁抜けにはならない)。
  const penAllowance = standable(sx, sz) ? 0.35 : startPen + 0.1;
  const STEP = 0.1, R = 3.0;
  const n = Math.floor((R * 2) / STEP) + 1;
  const ox = sx - R, oz = sz - R;
  const idx = (i: number, j: number) => j * n + i;
  const seen = new Uint8Array(n * n);
  const queue = new Int32Array(n * n);
  let qh = 0, qt = 0;
  const si = Math.round((sx - ox) / STEP), sj = Math.round((sz - oz) / STEP);
  seen[idx(si, sj)] = 1;
  queue[qt++] = idx(si, sj);
  while (qh < qt) {
    const cur = queue[qh++] as number;
    const ci = cur % n, cj = Math.floor(cur / n);
    const cx = ox + ci * STEP, cz = oz + cj * STEP;
    if (cur !== idx(si, sj) && standable(cx, cz) && canMoveSomewhere(cx, cz)) {
      p.position.x = cx;
      p.position.z = cz;
      return true;
    }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
      const nk = idx(ni, nj);
      if (seen[nk]) continue;
      const nx2 = ox + ni * STEP, nz2 = oz + nj * STEP;
      if (!isFieldPositionAllowed(nx2, nz2)) continue;
      if (penAt(nx2, nz2) > penAllowance) continue;
      seen[nk] = 1;
      queue[qt++] = nk;
    }
  }
  return false;
}

function isFieldPositionAllowed(x: number, z: number): boolean {
  const isStage4Map = currentStageNo === 4 && currentMapMode === 'stage';
  const isStage4Safe = (window as any).isStage4SafePosition;
  return !isStage4Map || typeof isStage4Safe !== 'function' || isStage4Safe(x, z);
}

/* ---------------------------------------------------------
   探索中メニュー(パーティ・ずかん・リタイア確認・ミニマップ拡大など)が
   開いているかどうかの判定 (2026/08/06 追加)。
   開いている間はプレイヤー移動・敵AI・彷徨/追跡などフィールドの時間を止める。
--------------------------------------------------------- */
function isFieldMenuOpen() {
  const flexOpen = (id: string) => document.getElementById(id)?.style.display === 'flex';
  return (
    isAnyModalOpen() ||
    // 2026/12/05 追加(状態の組み合わせ対策): 見えているオーバーレイ全般を DOM から
    // 検出する (modal-manager.ts の isAnyOverlayVisible)。下のID列挙は .modal-overlay
    // でない要素 (村の店・釣りリング等) とフラグ系のためのもので、列挙漏れがあっても
    // .modal-overlay 系はこのスキャンが拾うので「見えているのに時間が止まらない」が
    // 構造的に起きない。列挙側は記録として残す。
    (typeof isAnyOverlayVisible === 'function' && isAnyOverlayVisible()) ||
    flexOpen('party-modal') ||
    flexOpen('dex-modal') ||
    flexOpen('dex-new-registration') ||
    flexOpen('battle-victory-modal') ||
    flexOpen('inventory-modal') ||
    flexOpen('village-shop-modal') || // 2026/10/01 追加: 村のお店の購入画面
    // 2026/08/14 追加(重要バグ): 迷路内の釣りゲート(ステージ6)で「あわせ」の
    // タイミングリング(fishing-ring-modal)が出ている間もここに入れ忘れていたため、
    // 敵の徘徊・エンカウント判定が止まらず、リング操作中に敵とぶつかって強制的に
    // 戦闘へ突入し釣りが中断されるバグがあった。
    // (fishing-ring-modalはflex表示ではなくblock表示のため個別に判定する)
    document.getElementById('fishing-ring-modal')?.style.display === 'block' ||
    window.confirmDialogOpen ||
    (typeof minimapZoomOpen      !== 'undefined' && minimapZoomOpen) ||
    (typeof eatConfirmOpen       !== 'undefined' && eatConfirmOpen) ||
    // 2026/09/24 追加: 他にも裏で敵が動いてしまう判定漏れモーダルをすべて追加
    flexOpen('fish-catch-modal') ||
    flexOpen('evolution-modal') ||
    flexOpen('dex-viewer-modal') ||
    flexOpen('help-modal') ||
    flexOpen('shrine-quiz-modal') ||
    flexOpen('shrine-result-modal') ||
    flexOpen('loot-reveal-modal') ||
    flexOpen('chest-loot-modal') ||
    flexOpen('stage-clear-modal') ||
    // 2026/12/03 追加(C残り2): 3モーダルとも表示中はフィールドの時間を止める。
    // denpa-status-modal はパーティ/図鑑モーダルの上に開くため、既に止まっている場合が
    // ほとんどだが、図鑑を閉じたあとに残っている経路でも止まるよう直接入れる。
    // nutrition-note-modal は胃袋パネル(戦闘中・島)から開く。appearance-modal は
    // ゲーム開始時の見た目選択で、フィールドが動いていないときの開示だが、念のため入れる。
    flexOpen('denpa-status-modal') ||
    flexOpen('nutrition-note-modal') ||
    flexOpen('appearance-modal')
  );
}

/* ---------------------------------------------------------
   モーダル/メニュー表示中は、フィールド操作系UIを隠す (2026/12/04 追加・実機指摘)
   #mobile-controls / #mobile-action は z-index:25 で #island-overlay(20) より
   手前に描かれるため、島メニューのパネルを開いてもスティックとはなすボタンが
   パネルの「セーブ」「復元」の上に重なって見えていた(縦持ち実機スクショ)。
   開閉箇所ごとに個別対応すると漏れるので、既存の「メニューが開いているか」
   判定(isFieldMenuOpen / isIslandMenuOpen + モーダル全般)を毎フレーム見て、
   body.field-ui-blocked を付け外しする(付け外しは状態が変わったときだけ)。
   隠し方は style.css 側の body.field-ui-blocked ルール(opacity/visibility/
   pointer-events)。各所が inline style で display を付け外しする既存の仕組み
   (店・戦闘・ステージ選択)とは干渉しないよう、display は触らない。
--------------------------------------------------------- */
let fieldUiBlocked = false;
function syncFieldUiBlocked() {
  // 2026/12/05 変更: オーバーレイの可視判定は modal-manager.ts の
  // isAnyOverlayVisible() に一本化した (旧: ここで .modal-overlay を自前スキャン)。
  // PvPルーム (.pvp-overlay) も対象に含まれるようになった。
  const islandMenuFn = (window as any).isIslandMenuOpen;
  // 2026/12/16 軽量化: isFieldMenuOpen() が内部で isAnyOverlayVisible() を
  // 含むため、ここで別に呼ぶとオーバーレイ全走査が毎フレーム2回走っていた。
  // 判定結果は同じなので重複分だけ外す。
  const blocked =
    (window as any).fieldBattleActive === true ||
    isFieldMenuOpen() ||
    (typeof islandMenuFn === 'function' && islandMenuFn()) ||
    document.getElementById('stage-select-screen')?.style.display === 'block' ||
    document.getElementById('ex-stage-select-screen')?.style.display === 'block';
  if (blocked !== fieldUiBlocked) {
    fieldUiBlocked = blocked;
    document.body.classList.toggle('field-ui-blocked', blocked);
  }
}

/* ---------------------------------------------------------
   縦持ちゲート (#orientation-hint) (2026/12/06 決定: 縦持ちは廃止)
   表示は CSS の (orientation: portrait) が担い、JSが止まっていても
   全画面案内だけは出る。ここでは入力とゲーム更新を止めるための状態を同期する。
   - 縦持ちの間は閉じられない。タップ・自動消去では解除しない
   - 横向きに戻るとゲートが外れ、同じ場面・同じ状態から再開する
   - 向きが切り替わるたびに入力状態を消し、回転直後に勝手に歩き出さない
--------------------------------------------------------- */
let portraitOrientationBlocked = false;
// 2026/12/25修正(周AA): 縦持ち案内へフォーカスを移す前の場所を控え、
// 横に戻したらそこへ戻す。従来は案内(aria-hidden)へフォーカスが残り、
// 確認で「いいえ」へ移していた選択が初期選択へ倒れたり、設定/メニューの
// 続きをキーボードで操作できなくなったりしていた。
let portraitPreviouslyFocused: HTMLElement | null = null;
function isPortraitOrientationNow(): boolean {
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(orientation: portrait)').matches;
  }
  return window.innerHeight > window.innerWidth;
}
function syncPortraitOrientationGate(): void {
  const blocked = isPortraitOrientationNow();
  const hint = document.getElementById('orientation-hint');
  const changed = blocked !== portraitOrientationBlocked;
  portraitOrientationBlocked = blocked;
  (window as any).portraitOrientationBlocked = blocked;
  document.body.classList.toggle('portrait-orientation-blocked', blocked);
  if (hint) hint.setAttribute('aria-hidden', blocked ? 'false' : 'true');
  if (changed) {
    clearStuckInputKeys();
    if (blocked && hint) {
      const active = document.activeElement as HTMLElement | null;
      portraitPreviouslyFocused = (active && active !== document.body && active !== hint) ? active : null;
      try { hint.focus({ preventScroll: true }); } catch { hint.focus(); }
    } else if (!blocked) {
      const prev = portraitPreviouslyFocused;
      portraitPreviouslyFocused = null;
      // 縦持ちの間に場面が変わって戻り先が消えていたら無理に戻さない
      // (非表示要素への focus はブラウザ側でも無効になる)。
      if (prev && document.contains(prev) && typeof prev.focus === 'function'
        && !(prev as HTMLButtonElement).disabled) {
        try { prev.focus({ preventScroll: true }); } catch { prev.focus(); }
      }
    }
    syncFieldUiBlocked();
  }
}
function setupOrientationHint(): void {
  const blockKeyboardInput = (event: KeyboardEvent) => {
    if (!portraitOrientationBlocked) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  // capture で先に止めるため、戦闘・会話・タイトル等の個別 keydown へ届かない。
  // タッチ/マウスは全画面ゲート自体が最前面で受けるので背後のボタンへ届かない。
  window.addEventListener('keydown', blockKeyboardInput, true);
  window.addEventListener('keyup', blockKeyboardInput, true);
  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(orientation: portrait)');
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', syncPortraitOrientationGate);
    else if (typeof (mq as any).addListener === 'function') (mq as any).addListener(syncPortraitOrientationGate);
  }
  window.addEventListener('resize', syncPortraitOrientationGate);
  window.addEventListener('orientationchange', syncPortraitOrientationGate);
  syncPortraitOrientationGate();
}
(window as any).isPortraitOrientationBlocked = () => portraitOrientationBlocked;
setupOrientationHint();

/* ---------------------------------------------------------
   メインアニメーションループ
--------------------------------------------------------- */
const clock = new THREE.Clock();
let lastAnimateAtMs = 0; // 前フレームの実時刻(タブ非表示の空白検出用)

function animate() {
  requestAnimationFrame(animate);
  // 2026/10/16 追加: 設定の「最大FPS」で飛ばすフレームかどうか、FPS表示の更新(graphics-settings.ts)
  if (typeof window.graphicsFrameGate === 'function' && window.graphicsFrameGate()) return;
  const dt = Math.min(clock.getDelta(), 0.05);
  // 2026/12/16 修正(モーション点検ループ29): タブ非表示中は rAF が止まり、
  // 復帰フレームの dt は上限0.05秒に切られるため、実時間期限(壁ミミックの
  // 溜め・突進の保険・戦闘直後の猶予・航行の敵船等の期限・寄生虫登場)
  // だけが非表示中に消費されていた(縦持ち・会話・メニュー分は繰り延べ済み
  // だったが非表示分が抜けていた)。フレーム間隔が250msを超えたら、
  // dt で進めた分を除く空白を同じ繰り延べへ積む(期限の長さは不変。
  // タイトル・戦闘中はフィールド期限が無いので積まない)。
  {
    const nowAtMs = performance.now();
    const gapMs = lastAnimateAtMs > 0 ? nowAtMs - lastAnimateAtMs : 0;
    lastAnimateAtMs = nowAtMs;
    if (gapMs > 250 && !titleScreenOpen && !battleState) {
      const frozenMs = gapMs - Math.max(0, dt) * 1000;
      if (frozenMs > 0) {
        fieldUiBlockedMs += frozenMs;
        // loop39: ボス会話カメラ・宝箱喜び・息切れの実時間基準も同じ空白分だけ繰り延べる
        noteFieldMotionFrozenMs(frozenMs);
        if (typeof (window as any).sailNotePortraitFrozenMs === 'function') {
          (window as any).sailNotePortraitFrozenMs(frozenMs);
        }
        if (typeof (window as any).parasiteNotePortraitFrozenMs === 'function') {
          (window as any).parasiteNotePortraitFrozenMs(frozenMs);
        }
      }
    }
  }
  if (portraitOrientationBlocked) {
    // 縦持ち中はゲーム更新を止める。clock の差分はここで消費済みなので、
    // 横に戻した瞬間に大きな dt が入って場面が跳ぶことはない。
    // 2026/12/16 修正(モーション点検ループ13): 縦持ち中の経過も会話・
    // メニュー停止と同じ繰り延べへ積む。積まないとフィールド敵の実時間
    // タイマー(突進の保険・壁ミミックの溜め・戦闘直後の猶予)だけが
    // 縦持ち中に消費され、横に戻した瞬間に期限切れになっていた。
    fieldUiBlockedMs += Math.max(0, dt) * 1000;
    // loop39: ボス会話カメラ・宝箱喜び・息切れの実時間基準も縦持ち分だけ繰り延べる
    noteFieldMotionFrozenMs(Math.max(0, dt) * 1000);
    // 2026/12/16 修正(モーション点検ループ15): 航行中も同じく縦持ち分を
    // 凍結分へ積む(敵船・巨大生物・漂流物の期限が裏で消費されない)。
    // 遷移・戦闘中は航行側で積まず、従来どおり実時間で進める。
    if (typeof (window as any).sailNotePortraitFrozenMs === 'function') {
      (window as any).sailNotePortraitFrozenMs(Math.max(0, dt) * 1000);
    }
    // 2026/12/16 修正(モーション点検ループ21): 寄生虫の登場(実時間・会話同期)も
    // 縦持ち分を繰り延べ、横に戻した瞬間に跳ばないようにする。
    if (typeof (window as any).parasiteNotePortraitFrozenMs === 'function') {
      (window as any).parasiteNotePortraitFrozenMs(Math.max(0, dt) * 1000);
    }
    clearStuckInputKeys();
    settleInteractKeyLatch();
    return;
  }
  if (typeof window.updateDialogueSpeakerAnimation === 'function') window.updateDialogueSpeakerAnimation(performance.now());
  // 2026/12/04 追加(ec): 寄生虫のストーリー登場のうごめき更新(登場中だけ動く)
  if (typeof window.updateParasiteAppearances === 'function') window.updateParasiteAppearances(performance.now());
  // 2026/12/03 追加(dk): 天気と時間帯の更新(島・迷宮の明るさ・雨・ホタル)。タイトル画面でも動く。
  // 2026/12/16 軽量化: 戦闘中は不透明な戦闘画面に覆われてフィールド・島の
  // 雨(各500粒)もホタルも見えないのに、毎フレーム座標更新とGPUへの
  // 再アップロードが走っていた。戦闘中だけ止める(雨の濃さ・位相は
  // 戦闘終了後そのまま続き、時間帯の明るさは復帰直後の確認で追いつく)。
  if (!(window as any).battleState && !(window as any).isRoomBattlePresentationActive
      && typeof window.updateWeatherTime === 'function') window.updateWeatherTime(dt);

  // 2026/12/13 追加: フィールド戦闘の試作中は専用更新だけを回し、島・航行・通常戦闘を止める
  if ((window as any).fieldBattleActive === true && typeof (window as any).updateFieldBattle === 'function') {
    (window as any).updateFieldBattle(dt);
    settleInteractKeyLatch();
    return;
  }
  if (titleScreenOpen) {
    // タイトル画面表示中は入力を受け付けず、島マップと歩く主人公を背景として映す
    if (typeof (window as any).updateTitleIslandPreview === 'function') (window as any).updateTitleIslandPreview(dt);
    if (typeof window.updateIslandAtmosphere === 'function') window.updateIslandAtmosphere(dt);
    // 2026/12/16 追加(モーション点検ループ13): ウィルオウィスプ家具を漂わせる
    if (typeof (window as any).updateIslandWillOWispDecorations === 'function') (window as any).updateIslandWillOWispDecorations(dt);
    // 2026/09/11 修正: ブルーム追加に伴い、直接のrenderer.render()ではなくcomposer経由に変更。
    window.islandComposer?.render();
    // 2026/12/05 追加: タイトル画面にはインタラクトの消費側がいないため、ここで
    // ラッチを消費して落とし、ゲーム開始時に古い押下が残らないようにする
    settleInteractKeyLatch();
    return;
  }

  // 2026/12/04 追加: モーダル/メニュー表示中はフィールド操作系UIを隠す(body.field-ui-blocked)
  syncFieldUiBlocked();

  const roomBattleActive = (window as any).isRoomBattlePresentationActive === true;
  // 2026/12/10 修正(島オーバーレイ残留の根治): 島分岐の判定は表示スタイルだけでなく
  // islandOverlayOpen(島にいるかどうかの正)も要求する。古いタイマーや店の閉じ処理が
  // display を書き戻しても、島を出たあとはフィールド更新が止まらない。
  const islandFlagOpen = typeof islandOverlayOpen === 'undefined' || islandOverlayOpen;
  const islandVisible = !roomBattleActive && islandFlagOpen && document.getElementById('island-overlay')?.style.display !== 'none';
  const shopVisible   = document.getElementById('shop-screen')?.style.display === 'block';
  // 2026/08/02 修正: ダイヤショップ画面がこの分岐に登録されておらず、開いても何も描画されない
  // (真っ暗な画面になる)バグがあったため追加。
  const diamondShopVisible = document.getElementById('diamond-shop-screen')?.style.display === 'block';
  // 2026/08/13 追加: 食材合成屋画面もここに登録しないと開いても真っ暗になる
  const fusionShopVisible = document.getElementById('fusion-shop-screen')?.style.display === 'block';
  // フィールド敵の実時間タイマー(突進の保険・壁ミミックの溜め・戦闘直後の猶予・逃走後の再追跡猶予)が
  // 会話・確認・メニュー中に消費されないよう、止まっていた分だけ期限を繰り延べる。
  {
    const fieldUiBlocked = !roomBattleActive && !islandVisible && !shopVisible && !diamondShopVisible && !fusionShopVisible
      && !battleState && ((typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) || dialogueOpen
        || (typeof fishingStartConfirmOpen !== 'undefined' && fishingStartConfirmOpen)
        || (typeof stageSelectOpen !== 'undefined' && stageSelectOpen)
        || (typeof (window as any).nightmareStagingActive !== 'undefined' && (window as any).nightmareStagingActive)
        || isFieldMenuOpen());
    if (fieldUiBlocked) {
      fieldUiBlockedMs += Math.max(0, dt) * 1000;
    } else if (roomBattleActive || islandVisible || shopVisible || diamondShopVisible || fusionShopVisible || battleState) {
      fieldUiBlockedMs = 0; // 場面が変わったら古い繰り延べは捨てる(新しい猶予へ足さない)
    } else if (fieldUiBlockedMs > 0) {
      const shiftMs = fieldUiBlockedMs;
      fieldUiBlockedMs = 0;
      if (typeof encounterGraceUntil === 'number' && encounterGraceUntil > 0) encounterGraceUntil += shiftMs;
      if (typeof enemies !== 'undefined' && Array.isArray(enemies)) {
        // 会話NPC・祭壇・石像・村人など常駐表示も素材到着で姿をそろえる
    if (typeof (window as any).refreshAssetPendingModels === 'function') {
      (window as any).refreshAssetPendingModels();
    }
    for (const e of enemies) {
          if (typeof e.chargeStartedAt === 'number' && e.chargeStartedAt > 0) e.chargeStartedAt += shiftMs;
          if (typeof e.chaseStartAt === 'number' && e.chaseStartAt > 0) e.chaseStartAt += shiftMs;
          // 2026/12/26修正(周CF): 逃走後の再追跡猶予だけ繰り延べから
          // 漏れ、逃げた直後にメニューを開くと閉じた瞬間に猶予が消えて
          // いた(エンカウント猶予と同じ長さで付く決まりなのに食い違う)。
          if (typeof e.fleeGraceUntil === 'number' && e.fleeGraceUntil > 0) e.fleeGraceUntil += shiftMs;
        }
      }
    }
  }
  // 2026/12/11 修正: ステージ7の熱ゲージは場面分岐の外で毎フレーム判定する。
  // フィールド分岐の中だけで呼んでいたため、島へ戻ったあとも表示が残っていた。
  if (typeof updateStage7HeatGauge === 'function') updateStage7HeatGauge();
  // 2026/12/14 修正(最終全点検): ステージ8のボス接近警告も場面分岐の外で
  // 毎フレーム判定する。フィールド分岐の中だけでは、ボス戦や島帰還の
  // あとも警告が残っていた (関数側でステージ8・2階だけに絞る)。
  if (typeof updateStage8GuardHint === 'function') updateStage8GuardHint();
  // 2026/12/13 追加(ステージ14刷新): 冷蔵庫の温度帯は会話中も鮮度に効くため、
  // 場面分岐の外で毎フレーム判定する(関数側でステージ14・迷路内だけに絞る)。
  // 2026/12/16 修正(モーション点検ループ14): 霧・砂・足場などの見た目まで
  // 場面分岐外で進み、会話・メニュー・戦闘中も環境演出だけ動いていた。
  // 鮮度倍率の判定は分岐外に残し、見た目用の dt はフィールド探索中だけ渡す。
  const fieldVisualActive = !roomBattleActive && !islandVisible && !shopVisible
    && !diamondShopVisible && !fusionShopVisible && !battleState
    && !(typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) && !dialogueOpen
    && !(typeof fishingStartConfirmOpen !== 'undefined' && fishingStartConfirmOpen)
    && !(typeof stageSelectOpen !== 'undefined' && stageSelectOpen)
    && !(typeof (window as any).nightmareStagingActive !== 'undefined' && (window as any).nightmareStagingActive)
    && !isFieldMenuOpen();
  // 2026/12/25修正(周AW): 宝箱のZ押しっぱなし判定は探索分岐でしか更新されず、
  // 会話・確認・メニュー・戦闘をZ押しっぱなしで閉じると、近くの宝箱が
  // 新しい押下なしで開いていた。探索以外ではキー状態だけ同期する。
  if (!fieldVisualActive) {
    chestInteractKeyWasDown = !!(keys['z'] || keys['enter'] || keys[' ']);
    // 周BY: スイッチ・栄養の扉・ひび割れ・ステージ秘密・隠し壁も同じく同期する
    const mazeKeyDown = !!(keys['z'] || keys['enter']);
    if (typeof (window as any).syncMazeInteractKeyState === 'function') (window as any).syncMazeInteractKeyState(mazeKeyDown);
    if (typeof (window as any).syncHiddenRoomInteractKeyState === 'function') (window as any).syncHiddenRoomInteractKeyState(mazeKeyDown);
  }
  const fieldVisualDt = fieldVisualActive ? dt : 0;
  if (typeof (window as any).updateStage14Fridge === 'function') (window as any).updateStage14Fridge(dt, fieldVisualDt);
  // 2026/12/13 追加(ステージ15刷新): 干し足場の浮沈と砂粒子も場面分岐の外で進める
  // (関数側でステージ15・迷路内だけに絞る。見た目は上の fieldVisualDt で凍結する)。
  if (typeof (window as any).updateStage15DryYard === 'function') (window as any).updateStage15DryYard(dt, fieldVisualDt);
  // 2026/12/03 追加: フィールド探索中は、戦闘の先読み(そのステージで出る敵と今の味方の
  // モデル事前生成+シェーダーの事前コンパイル)を済ませておく。エンカウントの瞬間に
  // 重い処理が来ないようにするため。先読み側でステージごとに1回だけ実行される。
  if (!roomBattleActive && !islandVisible && !shopVisible && !diamondShopVisible && !fusionShopVisible
      && typeof (window as any).prewarmBattleForStage === 'function') {
    (window as any).prewarmBattleForStage(currentStageNo || 1);
  }
  if (roomBattleActive) {
    if (typeof updateBattleClock === 'function') updateBattleClock();
    updateAttackMotions();
    if (typeof updateLockOnReticle === 'function') updateLockOnReticle();
    if (typeof window.updateCharacterPresentation === 'function') {
      // 2026/12/16 軽量化: 毎フレーム結合配列を作らず、時刻も1回だけ取る
      const presentationNowMs = performance.now();
      for (const model of window.allyModels || []) window.updateCharacterPresentation(model, presentationNowMs);
      for (const model of window.enemyBattleModels || []) window.updateCharacterPresentation(model, presentationNowMs);
      // 撃破中モデルは enemyBattleModels から外れるため、ここで進めないと
      // 素材キャラの待機/死亡クリップが最後のセリフ中から凍結する。
      for (const model of (window as any).defeatingModels || []) window.updateCharacterPresentation(model, presentationNowMs);
    }
    battleComposer.render();

  } else if (islandVisible) {
    // 島マップ
    if (typeof window.updateIslandPlayer === 'function') window.updateIslandPlayer(dt);
    if (typeof window.updateIslandAtmosphere === 'function') window.updateIslandAtmosphere(dt);
    if (typeof (window as any).updateIslandWillOWispDecorations === 'function') (window as any).updateIslandWillOWispDecorations(dt);
    // 2026/09/11 修正: ブルーム追加に伴い、直接のrenderer.render()ではなくcomposer経由に変更。
    window.islandComposer?.render();

  } else if (shopVisible) {
    // どうぐや (2026/07/27 追加: 画面遷移した専用シーン)
    if (typeof window.updateSweetPotatoIdle === 'function') window.updateSweetPotatoIdle(dt);
    window.shopRenderer?.render(window.shopScene, window.shopCamera);

  } else if (diamondShopVisible) {
    // ダイヤショップ (2026/08/02 追加: どうぐやと同じ構造の専用シーン)
    if (typeof window.updateMukimukiShopIdle === 'function') window.updateMukimukiShopIdle(dt);
    window.diamondShopRenderer?.render(window.diamondShopScene, window.diamondShopCamera);

  } else if (fusionShopVisible) {
    // 食材合成屋 (2026/08/13 追加: どうぐや/ダイヤショップと同じ構造の専用シーン)
    if (typeof window.updateMukimukiShopIdle === 'function') window.updateMukimukiShopIdle(dt);
    window.fusionShopRenderer?.render(window.fusionShopScene, window.fusionShopCamera);

  } else if (!battleState && ((typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) || dialogueOpen || (typeof fishingStartConfirmOpen !== 'undefined' && fishingStartConfirmOpen) || (typeof stageSelectOpen !== 'undefined' && stageSelectOpen) || (typeof (window as any).nightmareStagingActive !== 'undefined' && (window as any).nightmareStagingActive) || isFieldMenuOpen())) {
    // 2026/12/04 追加(全面点検): 戦闘中(battleState あり)はこの「操作停止」分岐に入らない。
    // フィールド側の確認ダイアログ等が開いたまま戦闘が始まる競合が残っていた場合でも、
    // 戦闘分岐(仮想時計・モーション更新)が止まって演出が永遠に終わらなくなる事態を防ぐ。
    // 通常は actuallyStartBattle 側で確認を閉じるので、ここは保険。
    // ゲート/宝箱/回復スポット/会話/ステージ選択/探索中メニュー(パーティ・ずかん等)の表示中は操作を止める(演出・カメラはそのまま)
    // 2026/09/01 修正: 宝箱・回復スポット確認は汎用ConfirmDialog(confirm-dialog.ts)のconfirmDialogOpenに統合された
    // 2026/12/15 夜間点検: 宝箱の喜び演出が報酬会話で凍結し、会話後に山場を飛ばして
    // 瞬時に戻っていた。操作は止めたまま、宝箱と主人公の表示だけ進める。
    // 2026/12/24修正(周L終了後状態): 宝箱演出は報酬会話中は進めるが、
    // メニュー・確認・ステージ選択の裏では進めない。周Iでメニュー中も
    // 進むようになり、開封直後にメニューを開くと金箱ショーケースと
    // 主人公の喜びが裏で終わり切り、閉じたときには宝箱ごと消えていた。
    // 喜びは実時間基準のため、止めた分だけ開始時刻を繰り延べる。
    const chestPresentationHeld = typeof (window as any).chestPresentationHeldByMenu === 'function'
      && (window as any).chestPresentationHeldByMenu();
    if (!chestPresentationHeld) {
      if (typeof updateChestAnimations === 'function') updateChestAnimations(dt);
      // 2026/12/24修正(周I終了後状態): 金箱ショーケースも蓋・喜びと
      // 同じく会話中に進める(金箱だけ凍結していた)。
      if (typeof (window as any).updateGoldenChestShowcase === 'function') (window as any).updateGoldenChestShowcase(dt);
    } else if (typeof player !== 'undefined' && player?.userData?.chestOpenAnim
      && typeof player.userData.chestOpenAnim.start === 'number') {
      player.userData.chestOpenAnim.start += Math.max(0, dt) * 1000;
    }
    // 2026/12/16 追加(モーション点検ループ14): ステージ5暗転の復帰・石像発光は
    // 会話が開いた直後に始まるため、表示の寄せだけ会話中も進める(判定は止めたまま)。
    if (typeof (window as any).updateStage5SpiritLightVisuals === 'function') (window as any).updateStage5SpiritLightVisuals(dt);
    // 2026/12/16 追加(モーション点検ループ13): 記憶の扉板の沈下も会話中に進める
    if (typeof (window as any).updateStage13MemoryDoorPanelAnim === 'function') (window as any).updateStage13MemoryDoorPanelAnim(dt);
    // 2026/12/16 修正(モーション点検ループ11): 市場103の屋台モーダルは
    // 共通オーバーレイ検出に載せてフィールド時間を止める。ただし屋台
    // ラッシュの制限時間はモーダル中も進める設計なので、ラッシュ時計
    // だけを分離してここで進める(敵・移動・他のギミックは止めたまま)。
    if (typeof (window as any).updateMarket103RushClock === 'function') (window as any).updateMarket103RushClock(dt);
    // 話しかけ向きだけは会話中も進める(終了後に急に回らないように)
    if (typeof updateVillagerIdle === 'function') updateVillagerIdle(dt);
    if (typeof updateMazeTrainers === 'function') updateMazeTrainers(dt);
    // 周S: 村人/村の近接もキー同期とヒント消しだけ進める(関数側で
    // 会話/確認/メニュー中は発火しないよう止める)。閉じた瞬間の
    // 押しっぱなし再発火と、モーダル上へのヒント残留を防ぐ。
    if (typeof updateVillagerProximity === 'function') updateVillagerProximity();
    if (typeof updateVillageTown === 'function') updateVillageTown();
    // 2026/12/16 追加(モーション点検ループ12): 悪夢ピエロの登場演出は
    // nightmareStagingActive 自体がこの停止分岐に入るため、ここでも
    // タイマーを進める(メニュー・会話・戦闘中は関数側で保留する)。
    // ルーレット等は同じ関数側の保留判定で止まったままになる。
    if (typeof (window as any).updateClownFieldTimers === 'function') (window as any).updateClownFieldTimers(dt);
    // 2026/12/24修正(周I終了後状態): 歩きながら話しかけ・ゲート確認・
    // メニューを開くと主人公と仲間が歩行姿勢のまま静止していた。
    // 位置・判定は止めたまま、待機姿勢への復帰と表示だけ進める。
    // ボス会話の滑り込みは後段の updateCamera が上書きする。
    if (typeof player !== 'undefined' && player) {
      if (typeof updateWalkAnimation === 'function') updateWalkAnimation(player, dt, false);
      // 入場・会話で外から向きを変えられた分をミニマップ用変数へ取り込む
      // (宝箱の喜びでカメラを向いている間は基準の向きを保つ)
      if (!(player.userData && player.userData.chestOpenAnim)
        && typeof player.rotation?.y === 'number') {
        playerAngle = player.rotation.y;
        window.playerAngle = playerAngle;
      }
    }
    if (typeof (window as any).updateFieldFollowersIdle === 'function') {
      (window as any).updateFieldFollowersIdle(dt);
    }
    if (typeof window.updateCharacterPresentation === 'function' && typeof player !== 'undefined' && player) {
      window.updateCharacterPresentation(player, performance.now());
    }

  } else if (!battleState) {
    // フィールド探索
    // 環境アニメーション(松明・水面・湯気等)の積算時計はここでのみ進める。
    // 会話・メニュー・戦闘の間は止まり、復帰時に位相が跳ばない。
    if (typeof (window as any).advanceFieldEnvTime === 'function') (window as any).advanceFieldEnvTime(dt);
    if (typeof regenStamina === 'function') regenStamina();
    if (typeof updateChestAnimations === 'function') updateChestAnimations(dt);
    if (typeof window.updateLateStageEventMechanic === 'function') window.updateLateStageEventMechanic(dt);
    if (typeof (window as any).updateStage4RopeBridge === 'function') (window as any).updateStage4RopeBridge(dt);
    if (typeof window.updateStage9CrestPuzzle === 'function') window.updateStage9CrestPuzzle(dt);
    // 食中毒システム (2026/08/01 追加): このelse-if節自体が「戦闘中でない」場合にしか
    // 実行されないので、戦闘中は自然にtickが呼ばれず、発動が持ち越される
    if (typeof tickFoodPoisonEffect === 'function') tickFoodPoisonEffect(dt * 1000);
    let dx = 0, dz = 0;
    if (keys['w'] || keys['arrowup'])    dz -= 1;
    if (keys['s'] || keys['arrowdown'])  dz += 1;
    if (keys['a'] || keys['arrowleft'])  dx -= 1;
    if (keys['d'] || keys['arrowright']) dx += 1;

    let desiredDx = dx, desiredDz = dz;
    // 2026/12/07 追加(ステージ2もち兵隊): 突進イベント中はプレイヤーの移動だけを止める。
    // 敵AIとカメラは止めない(突進の動きを見せるため)。解除は戦闘開始時(triggerEncounter)と
    // 場面切替時(各ステージのセットアップ冒頭)に行う。
    if ((window as any).fieldEventLock) {
      desiredDx = 0; desiredDz = 0;
      smoothFieldMoveX = 0; smoothFieldMoveZ = 0;
    }
    // 2026/12/13 追加(ステージ16刷新): トロッコ乗車中は徒歩の移動を止める
    // (位置は updateStage16Trolley が線路に沿って進める。操作はブレーキ・
    // 分岐の進路選択・停車中の降車と発車だけ)
    if ((window as any).stage16TrolleyRiding) {
      desiredDx = 0; desiredDz = 0;
      smoothFieldMoveX = 0; smoothFieldMoveZ = 0;
    }
    // 宝箱演出中は移動を止める(演出が向きを決めるため、向いたまま横へ滑っていた)
    if (player && player.userData && player.userData.chestOpenAnim) {
      desiredDx = 0; desiredDz = 0;
      smoothFieldMoveX = 0; smoothFieldMoveZ = 0;
    }
    // 癒しの泉の回復モーション中も移動を止める(腕を上げたまま脚が止まって滑っていた)
    if (player && player.userData && player.userData.fieldHealMotionUntil > performance.now()) {
      desiredDx = 0; desiredDz = 0;
      smoothFieldMoveX = 0; smoothFieldMoveZ = 0;
    }
    // 落とし穴の落下中も移動を止める(歩行のまま穴から離れて沈んでいた)。
    // 驚き落とし穴・隠し落とし穴・ステージ3熟れた床・ステージ12落とし穴が共通フラグを立てる。
    if ((window as any).surprisePitfallFalling) {
      desiredDx = 0; desiredDz = 0;
      smoothFieldMoveX = 0; smoothFieldMoveZ = 0;
    }
    if (desiredDx !== 0 || desiredDz !== 0) {
      if (typeof applyFoodPoisonMovementJitter === 'function') {
        const jittered = applyFoodPoisonMovementJitter(desiredDx, desiredDz);
        desiredDx = jittered.dx; desiredDz = jittered.dz;
      }
      const len = Math.hypot(desiredDx, desiredDz);
      desiredDx /= len; desiredDz /= len;
    }
    const moveBlend = 1 - Math.exp(-14 * dt);
    smoothFieldMoveX += (desiredDx - smoothFieldMoveX) * moveBlend;
    smoothFieldMoveZ += (desiredDz - smoothFieldMoveZ) * moveBlend;
    dx = smoothFieldMoveX;
    dz = smoothFieldMoveZ;
    // 2026/12/09 追加(わな): とげ・杵で硬直中は入力で動けない
    if (typeof (window as any).isPlayerTrapStunned === 'function' && (window as any).isPlayerTrapStunned()) {
      dx = 0;
      dz = 0;
    }
    const movingInput = Math.hypot(dx, dz) > 0.001;
    const eventDrift = typeof window.getLateStageEventDrift === 'function'
      ? window.getLateStageEventDrift()
      : { dx: 0, dz: 0 };
    const stage4Drift = typeof (window as any).getStage4RopeBridgeDrift === 'function'
      ? (window as any).getStage4RopeBridgeDrift()
      : { dx: 0, dz: 0 };
    // 2026/12/16 変更(わなノックバック第2弾): 炭酸ふきだしの旧・押し戻し
    // ドリフトは撤去し、吹き出し中に近づくとノックバックで吹き飛ぶ形へ置き換えた
    // 2026/12/16 追加(わなノックバック): とげ・杵に当たった吹き飛びも
    // ドリフトとして通常移動判定 (軸別・0.1刻み) を通す。壁・宝箱で
    // 止まる/滑り、硬直中は入力が止まるため吹き飛びだけが効く。
    const trapKnockbackVel = typeof (window as any).advanceTrapKnockback === 'function'
      ? (window as any).advanceTrapKnockback(dt)
      : { x: 0, z: 0 };
    const driftX = eventDrift.dx + stage4Drift.dx + trapKnockbackVel.x;
    const driftZ = eventDrift.dz + stage4Drift.dz + trapKnockbackVel.z;
    // 会話・入場などで外から向きを変えられたら、移動とミニマップの向き変数へ取り込む
    // (取り込まないと移動開始時に古い向きへ跳ねてから回り直し、ミニマップもずれていた)
    if (player && typeof player.rotation?.y === 'number'
      && Math.abs(Math.atan2(Math.sin(player.rotation.y - playerAngle), Math.cos(player.rotation.y - playerAngle))) > 0.001
      && !(player.userData && player.userData.chestOpenAnim)) {
      playerAngle = player.rotation.y;
      window.playerAngle = playerAngle;
    }
    // 2026/12/25 修正(周AN): ゼリー/濡れ/氷床の滑りは入力を離しても
    // 床を出るか壁に当たるまで続ける。移動ロック(トロッコ・宝箱演出・
    // 回復・落下・突進イベント)中は従来どおり止める。
    const fieldMoveLocked = !!((window as any).fieldEventLock
      || (window as any).stage16TrolleyRiding
      || (window as any).surprisePitfallFalling
      || (player && player.userData && (player.userData.chestOpenAnim
        || player.userData.fieldHealMotionUntil > performance.now())));
    const jellySliding = !fieldMoveLocked && !!player
      && typeof (window as any).isJellySliding === 'function'
      && (window as any).isJellySliding(player.position.x, player.position.z);
    let slideFacingX = 0;
    let slideFacingZ = 0;
    const hasMovement = movingInput || jellySliding || Math.hypot(driftX, driftZ) > 0.01;
    if (hasMovement) {
      const stage12SpeedMult = (typeof getStage12MovementSpeedMult === 'function') ? getStage12MovementSpeedMult() : 1;
      // 2026/09/24 追加: 図鑑コンプリート報酬の歩行速度アップ(dexSpeedBonusMult)を反映
      const dexSpeedMult = (typeof dexSpeedBonusMult === 'number') ? dexSpeedBonusMult : 1;
      // 2026/10/07 追加: Bダッシュ(Shift/Bキーで1.45倍速ダッシュ)
      const wantsDash = !!(keys['shift'] || keys['b'] || (keys as any)['B'] || (typeof (window as any).isPointerDashHeld === 'function' && (window as any).isPointerDashHeld()));
      // 2026/12/09 追加(わな): はちみつ粘着床の上ではダッシュできない
      const onHoneyTrap = typeof (window as any).isOnHoneyTrap === 'function'
        && (window as any).isOnHoneyTrap(player.position.x, player.position.z);
      const isDashing = typeof window.updateDashStamina === 'function'
        ? window.updateDashStamina(dt, wantsDash && movingInput && !onHoneyTrap, movingInput, player)
        : wantsDash && movingInput && !onHoneyTrap;
      // 2026/12/17: 倍率は1フレームで跳ばさずなめらかに寄せる(定常1.45・スタミナ判定は不変)
      const dashMult = typeof window.dashSpeedMultiplier === 'function'
        ? window.dashSpeedMultiplier(dt, isDashing) : (isDashing ? 1.45 : 1.0);
      // 2026/12/03 追加(dk): 天気による移動速度(晴れ=1.05倍、くもり=0.95倍、雨=0.9倍)。
      const weatherMoveMult = (typeof window.getWeatherMoveSpeedMult === 'function') ? window.getWeatherMoveSpeedMult() : 1;
      // 2026/12/09 追加(わな): はちみつ粘着床の上では移動速度が半分
      const trapMoveMult = typeof (window as any).getTrapMoveSpeedMult === 'function'
        ? (window as any).getTrapMoveSpeedMult(player.position.x, player.position.z) : 1;
      // 2026/12/13 追加(ステージ15刷新): 日陰の湿った砂では足が沈んで遅くなる。
      // 日よけを開けて干し上がれば通常どおり(関数側でステージ15・迷路内だけに絞る)。
      const stage15MoveMult = typeof (window as any).getStage15MoveSpeedMult === 'function'
        ? (window as any).getStage15MoveSpeedMult(player.position.x, player.position.z) : 1;
      const moveSpeed = PLAYER_SPEED * stage12SpeedMult * dexSpeedMult * dashMult * weatherMoveMult * trapMoveMult * stage15MoveMult;
      let velX = dx * moveSpeed + driftX;
      let velZ = dz * moveSpeed + driftZ;
      // 2026/12/09 追加(チョコの川): 川の中では移動ベクトルの上流成分を
      // 打ち消し、ダッシュでも上流へ進めないようにする。川へ入る直前の
      // 移動でも効くよう、現在位置と移動先の両方で川を判定する。
      // 下流への運搬は updateSurpriseElements 側のドリフトが従来どおり行う。
      if (typeof (window as any).getChocoRiverDriftAt === 'function' && typeof (window as any).chocoRiverRemoveUpstreamComponent === 'function') {
        const riverDrift = (window as any).getChocoRiverDriftAt(player.position.x, player.position.z)
          ?? (window as any).getChocoRiverDriftAt(player.position.x + velX * dt, player.position.z + velZ * dt);
        if (riverDrift) {
          const adjusted = (window as any).chocoRiverRemoveUpstreamComponent(velX, velZ, riverDrift);
          velX = adjusted.x; velZ = adjusted.z;
        }
      }
      // 2026/12/09 追加(迷宮再設計 Phase 3・ステージ6): 回転寿司のベルトの
      // 帯の中では逆向きに歩けない(チョコの川と同じ上流成分の打ち消し)。
      // 運搬は updateStage6Belt 側のドリフトが行う。
      if (typeof (window as any).getStage6BeltDriftAt === 'function' && typeof (window as any).chocoRiverRemoveUpstreamComponent === 'function') {
        const beltDrift = (window as any).getStage6BeltDriftAt(player.position.x, player.position.z)
          ?? (window as any).getStage6BeltDriftAt(player.position.x + velX * dt, player.position.z + velZ * dt);
        if (beltDrift) {
          const adjusted = (window as any).chocoRiverRemoveUpstreamComponent(velX, velZ, beltDrift);
          velX = adjusted.x; velZ = adjusted.z;
        }
      }
      // 2026/12/09 追加(迷宮再設計 Phase 2): ゼリーの床の上では滑り方向の
      // 速度に置き換わり、入力では止まれない (終了判定は updateJellyFloors 側)。
      if (typeof (window as any).getJellySlideVelocity === 'function') {
        const jellyVel = (window as any).getJellySlideVelocity(player.position.x, player.position.z, velX, velZ, dt);
        velX = jellyVel.x; velZ = jellyVel.z;
        // 滑り中は入力方向ではなく滑る向きを向く(逆入力で後ろ向きに
        // 滑り、止まったあとも逆を向いたままになっていた)
        if (typeof (window as any).isJellySliding === 'function'
          && (window as any).isJellySliding(player.position.x, player.position.z)) {
          slideFacingX = velX;
          slideFacingZ = velZ;
        }
      }
      // わな・ギミックのノックバックは driftX/driftZ 側で加算済み
      const moveX = velX * dt;
      const moveZ = velZ * dt;
      // 2026/08/12 修正: 島マップと同じ問題で、X/Zをまとめて1回だけ判定していたため、
      // 岩やコンテナ・壁の角に斜めに接触すると移動が完全にキャンセルされ、
      // すべるように避けられず操作性が悪かった。X軸・Z軸を別々に判定し、
      // 片方だけでも進めるならその分だけ進めるようにする。
      let nx = player.position.x;
      let nz = player.position.z;
      const prevX = nx, prevZ = nz;
      // 2026/12/12 修正(詰み不具合4): 1フレームの移動を0.1刻みに分ける。
      // 大きな歩幅のまま判定すると壁の角を飛び越えてめり込み位置へ
      // 入り込むことがあるため、刻んで判定して食い込み自体を防ぐ。
      const subSteps = Math.max(1, Math.ceil(Math.max(Math.abs(moveX), Math.abs(moveZ)) / 0.1));
      const subX = moveX / subSteps, subZ = moveZ / subSteps;
      // 2026/12/14 追加(ステージ16「移動はトロッコだけ」): 徒歩は
      // ホーム周辺のプラットフォーム内だけ。範囲外にいる場合は戻れるよう
      // 止めない(判定関数側で保証)。
      const stage16WalkOk = (tx: number, tz: number, fx: number, fz: number) => (
        typeof (window as any).isStage16WalkAllowed !== 'function'
        || (window as any).isStage16WalkAllowed(tx, tz, fx, fz)
      );
      for (let s = 0; s < subSteps; s++) {
        const fromX = nx, fromZ = nz;
        const tryX = nx + subX;
        if (!checkCollision(tryX, nz, 0.5, nx, nz) && !collidesWithWalls(tryX, nz, 0.4, nx, nz)
          && stage16WalkOk(tryX, nz, nx, nz)) {
          nx = tryX;
        }
        const tryZ = nz + subZ;
        if (!checkCollision(nx, tryZ, 0.5, nx, nz) && !collidesWithWalls(nx, tryZ, 0.4, nx, nz)
          && stage16WalkOk(nx, tryZ, nx, nz)) {
          nz = tryZ;
        }
        // 2026/12/12 追加(詰み不具合5再発型): 軸ごとの移動が両方とも
        // 拒否されても、斜めの移動先自体は空いていることがある
        // (壁の角と障害物の組み合わせで軸成分だけが当たる)。その場合は
        // 斜めの移動先をまとめて判定し、進めるなら進む。
        if (nx === fromX && nz === fromZ && subX !== 0 && subZ !== 0) {
          const diagX = fromX + subX, diagZ = fromZ + subZ;
          if (!checkCollision(diagX, diagZ, 0.5, fromX, fromZ) && !collidesWithWalls(diagX, diagZ, 0.4, fromX, fromZ)
            && stage16WalkOk(diagX, diagZ, fromX, fromZ)) {
            nx = diagX;
            nz = diagZ;
          }
        }
      }
      player.position.x = nx;
      player.position.z = nz;
      // 2026/12/12 追加(詰み不具合4): めり込んだ状態は毎フレーム押し出して解消する
      depenetrateFieldPosition();
      nx = player.position.x;
      nz = player.position.z;
      // 2026/12/12 追加(詰み防止): めり込み状態で入力しても動けない場合の脱出救済
      recoverFieldWedgeIfNeeded(dt, movingInput, Math.hypot(nx - prevX, nz - prevZ));
      if (movingInput || slideFacingX !== 0 || slideFacingZ !== 0) {
        const targetAngle = (slideFacingX !== 0 || slideFacingZ !== 0)
          ? Math.atan2(slideFacingX, slideFacingZ)
          : Math.atan2(dx, dz);
        let angleDelta = targetAngle - playerAngle;
        while (angleDelta > Math.PI) angleDelta -= Math.PI * 2;
        while (angleDelta < -Math.PI) angleDelta += Math.PI * 2;
        playerAngle += angleDelta * (1 - Math.exp(-18 * dt));
        player.rotation.y = playerAngle;
        window.playerAngle = playerAngle; // 2026/09/24 修正: maze-render.tsのミニマップがwindow.playerAngleを参照するため同期する
      }
      // 2026/09/16 追加: 「足音が無い」との指摘を受けて追加(島側と同じ間引き方式)。
      if (nx !== prevX || nz !== prevZ) {
        const nowMs = performance.now();
        const footstepInterval = isDashing ? 190 : 280;
        if (nowMs - lastFieldFootstepAt > footstepInterval) {
          lastFieldFootstepAt = nowMs;
          if (typeof SFX !== 'undefined' && typeof SFX.footstep === 'function') SFX.footstep();
        }
      }
    }
    if (!hasMovement && typeof window.updateDashStamina === 'function') window.updateDashStamina(dt, false, false);
    if (!hasMovement && typeof window.dashSpeedMultiplier === 'function') window.dashSpeedMultiplier(dt, false);
    // 2026/12/12 追加(詰み不具合4): 入力が無くても、動く壁などが
    // 食い込んできた場合は押し出して解消する(立てる場所では何もしない)
    if (!hasMovement) depenetrateFieldPosition();
    // 滑り・チョコ川・ベルトで運ばれている間も待機姿勢のまま滑らない
    // (運搬はこの後の更新で位置が動く。壁で止まれば実変位判定で待機へ戻る)
    const carriedByFlow = !!player && !fieldMoveLocked && (
      jellySliding || slideFacingX !== 0 || slideFacingZ !== 0
      || (typeof (window as any).getChocoRiverDriftAt === 'function'
        && !!(window as any).getChocoRiverDriftAt(player.position.x, player.position.z))
      || (typeof (window as any).getStage6BeltDriftAt === 'function'
        && !!(window as any).getStage6BeltDriftAt(player.position.x, player.position.z)));
    updateWalkAnimation(player, dt, carriedByFlow
      || Math.hypot(dx * PLAYER_SPEED + driftX, dz * PLAYER_SPEED + driftZ) > 0.05);
    if (typeof window.updateCharacterPresentation === 'function') window.updateCharacterPresentation(player, performance.now());
    if (typeof window.updateDashGaugeAnchor === 'function') window.updateDashGaugeAnchor(player, camera);
    updateFieldFollowers(dt);
    updateTorches();
    if (typeof updateMazeWarpZones === 'function') updateMazeWarpZones(dt);
    updateSeaStageFloor();
    // 2026/12/03 追加: ステージ2の池・ステージ6の川の水面の揺れ
    if (typeof updateMazeWaterSurfaces === 'function') updateMazeWaterSurfaces();
    updateHealSpots(dt);
    updateHealSpotTrigger();
    // 2026/12/03 追加(dh): 動くチョコ壁の更新(会話・メニュー表示中はこの分岐に入らないので自然に止まる)
    if (typeof updateMovingChocolateWalls === 'function') updateMovingChocolateWalls(dt);
    // 2026/12/03 追加(dj): 驚き要素5つの更新(会話・メニュー表示中はこの分岐に入らないので自然に止まる)
    if (typeof updateSurpriseElements === 'function') updateSurpriseElements(dt);
    // 2026/12/09 追加(迷宮再設計 Phase 1): ステージ1の橋・ろうそく・ヒント会話の更新
    if (typeof updateStage1FieldObjects === 'function') updateStage1FieldObjects(dt);
    if (typeof updatePuddingFloors === 'function') updatePuddingFloors(dt);
    if (typeof window.updateMysteryElderTrigger === 'function') window.updateMysteryElderTrigger(dt);
    // 2026/12/16 追加(モーション点検ループ12): ピエロのルーレット/悪夢登場、
    // 取り外し壁の沈下/せり上がり、金の宝箱ショーケースはメインループの
    // dt積算で進める(会話・メニュー・戦闘・縦持ちではこの分岐に入らず止まる。
    // 悪夢登場だけは停止分岐でも進める。そちらで updateClownFieldTimers を呼ぶ)
    if (typeof (window as any).updateClownFieldTimers === 'function') (window as any).updateClownFieldTimers(dt);
    if (typeof (window as any).updateRemovableWallAnims === 'function') (window as any).updateRemovableWallAnims(dt);
    if (typeof (window as any).updateGoldenChestShowcase === 'function') (window as any).updateGoldenChestShowcase(dt);
    if (typeof (window as any).updateEnemyMeshFades === 'function') (window as any).updateEnemyMeshFades(dt);
    // 学びの回廊の入口(2026/08/04 追加)
    if (typeof updateCorridorEntrances === 'function') updateCorridorEntrances();
    if (typeof updateCorridorEntranceProximity === 'function') updateCorridorEntranceProximity();
    if (typeof updateShrineGateProximity === 'function') updateShrineGateProximity();
    if (typeof updateAltarGateProximity === 'function') updateAltarGateProximity(dt);
    // 2026/12/10 追加(無限の島): 帰還の門の近接判定と進行表示
    if (typeof (window as any).infiniteIslandUpdate === 'function') (window as any).infiniteIslandUpdate();
    if (typeof updateVillagerIdle === 'function') updateVillagerIdle(dt);
    if (typeof updateVillagerProximity === 'function') updateVillagerProximity();
    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(視界チェック・「！」・Z話しかけ)
    if (typeof updateMazeTrainers === 'function') updateMazeTrainers(dt);
    if (typeof updateVillageTown === 'function') updateVillageTown(); // 2026/10/01 追加: 村の刷新(建物の出入り・お店)
    // 2026/12/09 追加(迷宮再設計 Phase 3): ステージ8の発酵・食べられる壁・窯の判定
    if (typeof updateStage8Field === 'function') updateStage8Field(dt);
    // 2026/12/09 追加(迷宮再設計 Phase 3): ステージ7の網・ポップコーン・火柱の更新
    if (typeof updateStage7Gimmicks === 'function') updateStage7Gimmicks(dt);
    if (typeof updateStage6Tide === 'function') updateStage6Tide(dt);
    // 2026/12/09 追加(迷宮再設計 Phase 3): ステージ6のベルト・金の皿の門・滝・漂流瓶
    if (typeof updateStage6Belt === 'function') updateStage6Belt(dt);
    // 2026/12/09 追加(迷宮再設計 Phase 3): ステージ5の光運びの毎フレーム判定
    if (typeof (window as any).updateStage5SpiritLight === 'function') (window as any).updateStage5SpiritLight(dt);
    // 会話キャラクターの歩み寄り/退場演出 (2026/08/14 追加)
    if (typeof updateDialogueEntrance === 'function') updateDialogueEntrance(dt);
    // 2026/07/27 修正(重要バグ): 隠し要素(Zキーで調べる宝箱・モンスター)の
    // 更新関数がどこからも呼ばれておらず、機能していなかった。ここで呼び出す。
    if (typeof updateStageInteractables === 'function') updateStageInteractables(dt);
    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁のヒント・Z破壊・クイズ）
    if (typeof updateHiddenRooms === 'function') updateHiddenRooms(dt);
    if (typeof updateSwitchButtons === 'function') updateSwitchButtons(dt);
    // 2026/12/09 追加(迷宮再設計 Phase 2): 栄養の扉・ひび割れの隠し・
    // 落とし穴の隠し・ゼリーの床の毎フレーム判定
    if (typeof (window as any).updateNutritionDoors === 'function') (window as any).updateNutritionDoors();
    if (typeof (window as any).updateCrackedSecrets === 'function') (window as any).updateCrackedSecrets(dt);
    if (typeof (window as any).updateHiddenPitfalls === 'function') (window as any).updateHiddenPitfalls(dt);
    if (typeof (window as any).updateJellyFloors === 'function') (window as any).updateJellyFloors(dt);
    // 2026/12/09 追加: わな4種の毎フレーム判定
    if (typeof (window as any).updateMazeTraps === 'function') (window as any).updateMazeTraps(dt);
    if (typeof (window as any).updateStage2Watergate === 'function') (window as any).updateStage2Watergate(dt);
    if (typeof (window as any).updateStage3FakeRoom === 'function') (window as any).updateStage3FakeRoom();
    if (typeof (window as any).updateStage3RipeFloors === 'function') (window as any).updateStage3RipeFloors(dt);
    // ステージ11「消えゆく灯り」ギミック (2026/08/12 追加)
    if (typeof updateStage11Darkness === 'function') updateStage11Darkness(dt);
    // 2026/12/13 追加(ステージ13刷新): 焼きいもの香りの粒子の更新
    if (typeof (window as any).updateStage13Scent === 'function') (window as any).updateStage13Scent(dt);
    // 2026/12/13 追加(ステージ16刷新): 飴の線路のトロッコの更新
    // (会話・メニュー表示中はこの分岐に入らないので自然に止まる)
    if (typeof (window as any).updateStage16Trolley === 'function') (window as any).updateStage16Trolley(dt);
    if (typeof updateStage11LightOfferings === 'function') updateStage11LightOfferings(dt);
    if (typeof (window as any).updateStage11Chase === 'function') (window as any).updateStage11Chase(dt);
    if (typeof (window as any).updateNightmareClownChase === 'function') (window as any).updateNightmareClownChase(dt);
    // ステージ12「不気味な森」ギミック (2026/08/15 追加。手作りダンジョンの部屋固有処理)
    if (typeof updateStage12TorchPuzzle === 'function') updateStage12TorchPuzzle();
    if (typeof updateStage12Pitfall === 'function') updateStage12Pitfall(dt);
    // 2026/12/02 追加: 部屋4(松明6本)・部屋5(崩れる床・幅広)の毎フレーム処理
    if (typeof updateStage12Room4TorchPuzzle === 'function') updateStage12Room4TorchPuzzle();
    if (typeof updateStage12Room5Pitfall === 'function') updateStage12Room5Pitfall(dt);
    if (typeof updateStage12BogAnimations === 'function') updateStage12BogAnimations(dt);
    // 2026/08/16 追加: 装飾の人魂(will-o-wisp)を漂わせる
    // 2026/12/24 修正(周O): ステージ12を離れた後は破棄済みの人魂を動かさない
    if (typeof updateWillOWisps === 'function' && typeof stage12Wisps !== 'undefined' && stage12Wisps.length
      && typeof currentStageNo !== 'undefined' && currentStageNo === 12) {
      updateWillOWisps(stage12Wisps, dt);
    }
    updateExploration();

    if (typeof (window as any).updateStairsStepUp === 'function') (window as any).updateStairsStepUp(dt);
    // 2026/12/09 追加(実機報告の再発防止): ダイアログが開いていないのに promptOpen だけ
    // 残っている場合は古い待ち状態として戻す(戦闘割り込み等で外から閉じられた場合の保険)。
    if (bossGate && bossGate.promptOpen && !(window as any).confirmDialogOpen) bossGate.promptOpen = false;
    // 2026/12/13追加: 赤いゲートの出現演出(ゴゴゴとせり上がる)を進める
    // 2026/12/16 修正(モーション点検ループ12): 実時間ではなくdt積算で進める
    if (typeof (window as any).updateBossGateAppearance === 'function') (window as any).updateBossGateAppearance(dt);
    // 2026/12/13追加(裏ボス): 赤いゲートはボスの間(bossArena)の中に出るため、
    // その場合だけ bossArena でも近接確認を出す
    if (((currentMapMode === 'stage') || (currentMapMode === 'bossArena' && bossGate && (bossGate.kind === 'hidden' || bossGate.kind === 'dragon')))
        && bossGate && bossGate.x !== null && bossGate.z !== null && !bossGate.triggered && !bossGate.promptOpen && !bossGate.appearing) {
      const gate = bossGate;
      const gateX = gate.x;
      const gateZ = gate.z;
      if (gateX === null || gateZ === null) return;
      const gateDist = Math.hypot(player.position.x - gateX, player.position.z - gateZ);
      // 2026/12/08 変更: 階段ゲートは登りきった踊り場でだけ確認を出す
      // (以前は階段の下に立っただけで出ていた)。ボスゲートは従来どおり距離で出す。
      // 2026/12/10 修正: 判定を座標の閾値(北へ0.6以上)から「階段の上段
      // (高さ2.0以上)に立っていること」へ変えた。丸い村(ステージ5・13)では
      // 外周の壁が近く閾値を満たす場所が無く、ダイアログが永遠に出なかった。
      const stairsAtTop = gate.kind !== 'stairs'
        || (typeof (window as any).stairsGateAtTop === 'function'
          && (window as any).stairsGateAtTop(player.position.x, player.position.z));
      if (gateDist < 2.0 && stairsAtTop && !gate.promptAnswered) {
        // 2026/10/01 追加: ステージ1の村のチュートリアル中は、やることを終えるまでゲートが開かない(village-town.ts)。
        // 閉じている間はタケオが理由を話し、離れるまで再度は出さない
        if (typeof window.villageGateBlocked === 'function' && window.villageGateBlocked()) gate.promptAnswered = true;
        // 2026/12/06 追加(曜日イベント Phase 2): 倉庫(102)は棚卸しラッシュが終わるまで事務室の扉が開かない。
        // 理由の会話は warehouse102GateBlocked 側が出し、離れるまで再度は出さない(村と同じ扱い)。
        else if (typeof (window as any).warehouse102GateBlocked === 'function' && (window as any).warehouse102GateBlocked()) gate.promptAnswered = true;
        // 2026/12/06 追加(曜日イベント Phase 4): 市場(103)は屋台ラッシュ、ステーション(104)は
        // カプセル集めが終わるまでボスの扉が開かない。理由の会話は各 Blocked 側が出す(102と同じ扱い)。
        else if (typeof (window as any).market103GateBlocked === 'function' && (window as any).market103GateBlocked()) gate.promptAnswered = true;
        else if (typeof (window as any).station104GateBlocked === 'function' && (window as any).station104GateBlocked()) gate.promptAnswered = true;
        // 2026/12/07 追加(ステージ2もち兵隊): もち兵隊に勝つまでボスの間へ通れない。
        // 理由の会話は stage2MochiGateBlocked 側が出し、離れるまで再度は出さない(他と同じ扱い)。
        else if (typeof (window as any).stage2MochiGateBlocked === 'function' && (window as any).stage2MochiGateBlocked()) gate.promptAnswered = true;
        // 2026/12/13追加: 金の宝箱を開ける前は赤いゲートに入れない(中身の取り逃し防止)。
        // 宝箱を開けたら promptAnswered が戻り、近づけば確認が出る。
        else if (typeof gate.entryBlocked === 'function' && gate.entryBlocked()) {
          gate.promptAnswered = true;
          if (typeof window.showToast === 'function') {
            window.showToast(gate.entryBlockedMessage || 'まだ すすめないようだ', { duration: 3600 });
          }
        }
        else showGateConfirm();
      } else if (gate.promptAnswered && (gateDist > 3.2 || (gate.kind === 'stairs' && ((player.position.z - gateZ) > 1.6 || Math.abs(player.position.x - gateX) > 1.6)))) {
        gate.promptAnswered = false; // 十分離れたら再度たずねられるようにする
        // 2026/12/20修正: 離れている間に薬を使い切る/かびる等で準備が変わるため、
        // 門前警告・食中毒警告の「警告済み」も一緒に戻し、再接近で今の状態を伝える
        (gate as any).prepWarned = false;
        (gate as any).foodPoisonWarned = false;
      }
    }

    // ボスのフィールドでボスに近づいたら導入会話(ゲート前では出さない)
    updateBossArenaIntroDialogue();

    // 敵のAI (彺徨 + 追跡 + エンカウント)
    const WANDER_SPEED = 0.72;  // ターン制の間合いを壊さない緩やかな徘徊
    const CHASE_SPEED  = 1.65;  // 視界に入った時だけ、ゆっくり追跡

    for (const e of enemies) {
      if (!e.alive) continue;
      // 素材が届いたらフィールド姿を素材姿へそろえる(戦闘・カードと一致させる)
      if (typeof (window as any).refreshFieldEnemyAssetModel === 'function') {
        (window as any).refreshFieldEnemyAssetModel(e);
      }

      // 2026/12/09 追加(敵の離れすぎ対策): ホーム未設定の敵(spawnEnemy以外の生成経路)は
      // 初回AIで現在位置をホームにする(配置直後なので配置位置と一致する)。
      if (typeof e.homeX !== 'number' || typeof e.homeZ !== 'number') {
        e.homeX = e.mesh.position.x;
        e.homeZ = e.mesh.position.z;
      }

      const distToPlayer = Math.hypot(
        player.position.x - e.mesh.position.x,
        player.position.z - e.mesh.position.z
      );
      // 敵の正面の視界 cone + 壁チェック。壁越し・背後からは追跡しない。
      // 2026/12/05 性能対策: 毎フレーム敵ごとに Vector3 を3個確保していたのを、
      // 成分ごとの計算に置き換えた (facing・正規化した toPlayer の内積と等価)。
      const toPx = player.position.x - e.mesh.position.x;
      const toPz = player.position.z - e.mesh.position.z;
      const dirLen = Math.sqrt(toPx * toPx + toPz * toPz);
      const inVisionCone = dirLen > 0.01 &&
        (Math.sin(e.mesh.rotation.y) * toPx + Math.cos(e.mesh.rotation.y) * toPz) / dirLen >= (e.visionAngle || Math.cos(Math.PI * 0.34));
      // 2026/12/03 追加(dk): 天気による敵の視界(くもり=0.8倍、雨=0.9倍)。見つかりにくくなる。
      const weatherVisionMult = (typeof window.getWeatherVisionMult === 'function') ? window.getWeatherVisionMult() : 1;
      // 2026/12/09 追加(迷宮再設計 Phase 3): ステージ5で精霊の光を持つと敵の感知範囲が少し広がる
      const spiritVisionMult = (typeof (window as any).getStage5SpiritVisionMult === 'function') ? (window as any).getStage5SpiritVisionMult() : 1;
      const inFleeGrace = typeof e.fleeGraceUntil === 'number' && performance.now() < e.fleeGraceUntil;
      const canSeePlayer = !e.isGuardBoss && !inFleeGrace && !(e as any).onStage6Plate && dirLen <= (e.visionRange ?? 8.5) * weatherVisionMult * spiritVisionMult && inVisionCone && isLineOfSightClear(
        e.mesh.position.x, e.mesh.position.z, player.position.x, player.position.z
      );
      // 一度見つけた敵は、視界から少し外れても近距離だけ追跡を維持する。
      const isFleeing = !!e.fleeWhenSpotted && canSeePlayer && dirLen < 6.5;
      // 2026/12/03 追加(値引きシール見直し): 値引きシールの敵を初めて見つけたときだけ説明を出す。
      // トーストで出す(会話モーダルだと読んでいる間に逃げられてしまうため)。種類ごとに1回ずつ。
      // フラグは storyFlags に残す(旧セーブでも未設定→未表示として扱うので互換あり)。
      if (e.isDiscountSticker && canSeePlayer && typeof window.showToast === 'function'
        && typeof storyFlags !== 'undefined') {
        const stickerFlag = e.discountTier === '50' ? 'seenHalfPriceSticker' : 'seenDiscountSticker';
        if (!storyFlags[stickerFlag]) {
          storyFlags[stickerFlag] = true;
          if (typeof window.saveGame === 'function') window.saveGame(false);
          window.showToast(e.discountTier === '50'
            ? '半額シールのてきだ！ 経験値がさらにたくさんもらえる超レアなてきだよ！ 弁当につめると★5確定だけど、すぐに逃げるから気をつけて！'
            : '値引きシールのてきは、経験値がたくさんもらえるレアなてきだよ！ 弁当につめると★5確定だけど、すぐに逃げるから気をつけて！',
            { duration: 5200 });
        }
      }
      const isChasing = !inFleeGrace && !isFleeing && (canSeePlayer || (e.wasChasing && dirLen < 3.6 && isLineOfSightClear(
        e.mesh.position.x, e.mesh.position.z, player.position.x, player.position.z
      )));

      // 追跡モードの記憶が切り替わったときに「！」マーカーを切り替える
      if (isChasing !== e.wasChasing) {
        e.wasChasing = isChasing;
        // 追跡開始: マーカーを赤い山に(最終表示は視線判定で決める)
        e.alertMarkerOn = isChasing;
        // ループ31: 消える側も濃さを寄せるため、薄れる間は赤のままにする
        // (旧: 終了瞬間に黄色へ替えて即隠していたので黄色は見えていなかった)
        if (isChasing && e.mesh.userData.chaseMarker) {
          e.mesh.userData.chaseMarker.material.color.setHex(0xff2020);
        }
      }

      if (e.chargeToPlayer) {
        // === 突進イベント (2026/12/07 追加: ステージ2もち兵隊) ===
        // 視界判定なしでプレイヤーへ一直線に駆け寄る。接触判定は下の共通処理が担う。
        // 壁に引っかかって届かない場合の保険として、一定時間で強制的に戦闘へ入る。
        const CHARGE_SPEED = 6.8;
        const dirX = player.position.x - e.mesh.position.x;
        const dirZ = player.position.z - e.mesh.position.z;
        const dirLen = Math.sqrt(dirX * dirX + dirZ * dirZ);
        if (dirLen > 0.1) {
          const ndx = dirX / dirLen;
          const ndz = dirZ / dirLen;
          const enx = e.mesh.position.x + ndx * CHARGE_SPEED * dt;
          const enz = e.mesh.position.z + ndz * CHARGE_SPEED * dt;
          if (!collidesWithWalls(enx, enz, 0.65) && isFieldPositionAllowed(enx, enz)) {
            e.mesh.position.x = enx;
            e.mesh.position.z = enz;
          } else {
            const side = Math.random() < 0.5 ? 1 : -1;
            const ex2 = e.mesh.position.x + (-ndz) * side * CHARGE_SPEED * dt;
            const ez2 = e.mesh.position.z + ndx * side * CHARGE_SPEED * dt;
            if (!collidesWithWalls(ex2, ez2, 0.65) && isFieldPositionAllowed(ex2, ez2)) {
              e.mesh.position.x = ex2;
              e.mesh.position.z = ez2;
            }
          }
          // 2026/12/14 修正(同系統点検): 追跡・徘徊で向きが瞬時に
          // 切り替わっていたため、目標の向きへなめらかに寄せる。
          {
            const targetAngle = Math.atan2(ndx, ndz);
            let diff = targetAngle - e.mesh.rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            e.mesh.rotation.y += diff * (1 - Math.exp(-10 * dt));
          }
        }
        e.alertMarkerOn = true;
        if (e.mesh.userData.chaseMarker) {
          e.mesh.userData.chaseMarker.material.color.setHex(0xff2020);
        }
        if (e.chargeStartedAt && performance.now() - e.chargeStartedAt > 4500) {
          // 届かないまま時間が過ぎたら、その場で戦闘を始める(イベントが止まらないための保険)
          e.chargeToPlayer = false;
          triggerEncounter(e);
        }
      } else if (e.chaseEvent || e.stage7Lured) {
        // === 追跡イベント (2026/12/08 追加: ステージ11「おにぎりの亡霊」) ===
        // 2026/12/10 追加: ステージ7の網で寄せた敵(stage7Lured)も同じ追跡の動きを使う。
        // ただし寄せた敵は通常の雑魚なので、戦闘の逃走判定(chaseEvent)には含めない。
        // 迷路の壁を考慮した最短経路(BFS)でプレイヤーを追う。戦闘直後の猶予中は止まる。
        // 2026/12/13 追加: 壁ミミック(板チョコ)は chaseEventSpeed で逃げ切れない速さを
        // 指定し、chaseStartAt までの溜めの間は動かない(姿が出ても即戦闘にしない)。
        // 指定が無い亡霊・寄せた敵は従来どおり4.35。
        // 2026/12/18 変更(ユーザー依頼): ピエロおにごっこはプレイヤーと
        // 同じ基本速度にする。ダッシュは逃げる側の手段として残す。
        const CHASE_EVENT_SPEED = e.clownTag
          ? PLAYER_SPEED
          : (typeof e.chaseEventSpeed === 'number') ? e.chaseEventSpeed : 4.35;
        e.alertMarkerOn = true;
        if (e.mesh.userData.chaseMarker) {
          e.mesh.userData.chaseMarker.material.color.setHex(0xff2020);
        }
        if (performance.now() > encounterGraceUntil
          && !(typeof e.chaseStartAt === 'number' && performance.now() < e.chaseStartAt)) {
          e.chasePathTimer = ((e.chasePathTimer as number) || 0) - dt;
          const grid = (typeof currentMazeGrid !== 'undefined') ? currentMazeGrid : null;
          if (((e.chasePathTimer as number) || 0) <= 0 && grid && typeof mazeFindPath === 'function') {
            e.chasePathTimer = 0.4;
            const from = worldToCell(e.mesh.position.x, e.mesh.position.z);
            const to = worldToCell(player.position.x, player.position.z);
            e.chasePath = mazeFindPath(grid, from.r, from.c, to.r, to.c);
          }
          let targetX = player.position.x;
          let targetZ = player.position.z;
          if (Array.isArray(e.chasePath) && e.chasePath.length > 0) {
            const next = e.chasePath[0];
            targetX = cellToWorldX(next.c);
            targetZ = cellToWorldZ(next.r);
            if (Math.hypot(targetX - e.mesh.position.x, targetZ - e.mesh.position.z) < 0.5) {
              e.chasePath.shift();
              if (e.chasePath.length > 0) {
                targetX = cellToWorldX(e.chasePath[0].c);
                targetZ = cellToWorldZ(e.chasePath[0].r);
              }
            }
          }
          const dirX = targetX - e.mesh.position.x;
          const dirZ = targetZ - e.mesh.position.z;
          const dirLen = Math.sqrt(dirX * dirX + dirZ * dirZ);
          if (dirLen > 0.05) {
            const ndx = dirX / dirLen;
            const ndz = dirZ / dirLen;
            const enx = e.mesh.position.x + ndx * CHASE_EVENT_SPEED * dt;
            const enz = e.mesh.position.z + ndz * CHASE_EVENT_SPEED * dt;
            if (!collidesWithWalls(enx, enz, 0.65) && isFieldPositionAllowed(enx, enz)) {
              e.mesh.position.x = enx;
              e.mesh.position.z = enz;
            } else if (Array.isArray(e.chasePath)) {
              e.chasePath = []; // 経路が塞がれたら次回計算し直す
              e.chasePathTimer = 0;
            }
            // 2026/12/14 修正(同系統点検): 追跡・徘徊で向きが瞬時に
          // 切り替わっていたため、目標の向きへなめらかに寄せる。
          {
            const targetAngle = Math.atan2(ndx, ndz);
            let diff = targetAngle - e.mesh.rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            e.mesh.rotation.y += diff * (1 - Math.exp(-10 * dt));
          }
          }
          // 2026/12/13 追加(壁ミミックの詰み保険): 板チョコが壁などに阻まれて
          // プレイヤーへ近づけない状態が4秒続いたら、その場で戦闘を始める
          // (突進イベントの保険と同じ考え方)。近づけている間は数え直すので、
          // 開けた場所で追跡が長引いても発動しない。亡霊・ピエロ・寄せた敵は対象外。
          if (e.isChocoBar) {
            const distNow = Math.hypot(player.position.x - e.mesh.position.x, player.position.z - e.mesh.position.z);
            if (typeof e.chaseBestDist !== 'number' || distNow < e.chaseBestDist - 0.1) {
              e.chaseBestDist = distNow;
              e.chaseStuckSec = 0;
            } else {
              const stuckSec = ((e.chaseStuckSec as number) || 0) + dt;
              e.chaseStuckSec = stuckSec;
              if (stuckSec > 4) {
                e.chaseStuckSec = 0;
                triggerEncounter(e);
              }
            }
          }
        } else {
          // 2026/12/25 修正(周AX): 猶予中も向きだけ主人公へ追い続ける。
          // 以前は出現直後の溜め・戦闘から逃げた直後の猶予の間、移動と
          // 一緒に向きも止まり、ピエロが背中を向けたまま静止していた
          // (逃走直後は pushEnemyAway で背を向けた姿勢のままだった)。
          // 位置・速度・エンカウント猶予は不変。
          const graceTargetAngle = Math.atan2(
            player.position.x - e.mesh.position.x,
            player.position.z - e.mesh.position.z);
          let graceDiff = graceTargetAngle - e.mesh.rotation.y;
          graceDiff = Math.atan2(Math.sin(graceDiff), Math.cos(graceDiff));
          e.mesh.rotation.y += graceDiff * (1 - Math.exp(-10 * Math.max(0, dt)));
        }
      } else if (isChasing) {
        // === 追跡モード: プレイヤーに向かって突進 ===
        e.wanderTimer = 0; // 彺徨タイマーリセット
        // 2026/08/03 追加: 敵ごとのスピード差(chaseSpeedMult)を反映
        const speedMult = e.chaseSpeedMult || 1;
        // 2026/12/05 性能対策: Vector3 の確保をやめ、成分計算に置き換えた (正規化した dir と等価)
        const dirX = player.position.x - e.mesh.position.x;
        const dirZ = player.position.z - e.mesh.position.z;
        const dirLen = Math.sqrt(dirX * dirX + dirZ * dirZ);
        if (dirLen > 0.1) {
          const ndx = dirX / dirLen;
          const ndz = dirZ / dirLen;
          const enx = e.mesh.position.x + ndx * CHASE_SPEED * speedMult * dt;
          const enz = e.mesh.position.z + ndz * CHASE_SPEED * speedMult * dt;
          if (!collidesWithWalls(enx, enz, 0.65) && isFieldPositionAllowed(enx, enz) && isLineOfSightClear(
            enx, enz, player.position.x, player.position.z
          )) {
            e.mesh.position.x = enx;
            e.mesh.position.z = enz;
          } else {
            // 壁に当たったとき: 少し横に逃げて持って再追跡 (perp = (-ndz, ndx))
            const side = Math.random() < 0.5 ? 1 : -1;
            const ex2  = e.mesh.position.x + (-ndz) * side * CHASE_SPEED * speedMult * dt;
            const ez2  = e.mesh.position.z + ndx * side * CHASE_SPEED * speedMult * dt;
          if (!collidesWithWalls(ex2, ez2, 0.65) && isFieldPositionAllowed(ex2, ez2) && isLineOfSightClear(
            ex2, ez2, player.position.x, player.position.z
          )) {
              e.mesh.position.x = ex2;
              e.mesh.position.z = ez2;
            }
          }
          // 2026/12/14 修正(同系統点検): 追跡・徘徊で向きが瞬時に
          // 切り替わっていたため、目標の向きへなめらかに寄せる。
          {
            const targetAngle = Math.atan2(ndx, ndz);
            let diff = targetAngle - e.mesh.rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            e.mesh.rotation.y += diff * (1 - Math.exp(-10 * dt));
          }
        }
      } else if (!e.isGuardBoss && !(e as any).onStage6Plate) { // 皿敵はベルトが位置・向きを決める
        // === 彺徨モード: 配置位置(ホーム)のまわりを徘徊し、離れすぎたら戻る ===
        // 2026/12/09 変更(敵の離れすぎ対策): 現在位置中心のランダムウォークをやめ、
        // pickEnemyWanderTarget でホーム中心の徘徊先を選ぶ。追跡・逃走で離れた敵は
        // 帰宅モードで配置位置へ戻るため、同種の敵が壁を挟んで散らばらない。
        e.wanderTimer -= dt;
        if (isFleeing) {
          e.wanderTimer = 0;
          e.returningHome = false;
        } else if (e.wanderTimer <= 0) {
          e.wanderTimer = 2 + Math.random() * 3;
          pickEnemyWanderTarget(e);
        }
        // 帰宅中は迷路の経路(BFS)で壁を回り込んで戻る。経路が無い場面では直進+横逃げ。
        let targetX = e.wanderTarget.x;
        let targetZ = e.wanderTarget.z;
        if (!isFleeing && e.returningHome) {
          // homeX/homeZ はループ冒頭で必ず初期化済み
          const homeX = e.homeX as number;
          const homeZ = e.homeZ as number;
          const homeDistNow = Math.hypot(e.mesh.position.x - homeX, e.mesh.position.z - homeZ);
          if (homeDistNow < 0.6) {
            e.returningHome = false;
            e.wanderTimer = 0; // 帰宅完了 → 次フレームでホーム近くの徘徊先を選ぶ
          } else if (updateEnemyHomeProgress(e, homeDistNow, dt)) {
            // 詰みで帰巣を打ち切った。このフレームはその場に留まり、
            // 次フレームで新しいホーム近くの徘徊先を選ぶ
            targetX = e.mesh.position.x;
            targetZ = e.mesh.position.z;
          } else {
            const grid = (typeof currentMazeGrid !== 'undefined') ? currentMazeGrid : null;
            if (grid && typeof mazeFindPath === 'function' && typeof worldToCell === 'function') {
              e.homePathTimer = ((e.homePathTimer as number) || 0) - dt;
              if (((e.homePathTimer as number) || 0) <= 0) {
                e.homePathTimer = 0.4;
                const from = worldToCell(e.mesh.position.x, e.mesh.position.z);
                const to = worldToCell(homeX, homeZ);
                e.homePath = mazeFindPath(grid, from.r, from.c, to.r, to.c);
              }
              if (Array.isArray(e.homePath) && e.homePath.length > 0) {
                const next = e.homePath[0]!;
                targetX = cellToWorldX(next.c);
                targetZ = cellToWorldZ(next.r);
                if (Math.hypot(targetX - e.mesh.position.x, targetZ - e.mesh.position.z) < 0.5) {
                  e.homePath.shift();
                  if (e.homePath.length > 0) {
                    targetX = cellToWorldX(e.homePath[0]!.c);
                    targetZ = cellToWorldZ(e.homePath[0]!.r);
                  }
                }
              }
            }
          }
        }
        // 2026/12/05 性能対策: Vector3 の確保をやめ、成分計算に置き換えた (正規化した dir と等価)
        const dirX = isFleeing ? e.mesh.position.x - player.position.x : targetX - e.mesh.position.x;
        const dirZ = isFleeing ? e.mesh.position.z - player.position.z : targetZ - e.mesh.position.z;
        const dirLen = Math.sqrt(dirX * dirX + dirZ * dirZ);
        if (dirLen > 0.1) {
          const ndx = dirX / dirLen;
          const ndz = dirZ / dirLen;
          const moveSpeed = isFleeing ? WANDER_SPEED * 1.55 * (e.fleeSpeedMult || 1)
            : (e.returningHome ? WANDER_SPEED * 1.5 : WANDER_SPEED);
          const enx = e.mesh.position.x + ndx * moveSpeed * dt;
          const enz = e.mesh.position.z + ndz * moveSpeed * dt;
          if (!collidesWithWalls(enx, enz, 0.65) && isFieldPositionAllowed(enx, enz)) {
            e.mesh.position.x = enx;
            e.mesh.position.z = enz;
          } else if (!isFleeing && e.returningHome) {
            // 帰宅中の壁衝突: 経路を引き直し、横へ逃げて回り込む(壁に張り付かない)
            e.homePath = [];
            e.homePathTimer = 0;
            const side = Math.random() < 0.5 ? 1 : -1;
            const ex2 = e.mesh.position.x + (-ndz) * side * moveSpeed * dt;
            const ez2 = e.mesh.position.z + ndx * side * moveSpeed * dt;
            if (!collidesWithWalls(ex2, ez2, 0.65) && isFieldPositionAllowed(ex2, ez2)) {
              e.mesh.position.x = ex2;
              e.mesh.position.z = ez2;
            }
          } else {
            e.wanderTimer = 0; // 壁衝突 → 次フレームで新目標を選択
          }
          // 2026/12/14 修正(同系統点検): 追跡・徘徊で向きが瞬時に
          // 切り替わっていたため、目標の向きへなめらかに寄せる。
          {
            const targetAngle = Math.atan2(ndx, ndz);
            let diff = targetAngle - e.mesh.rotation.y;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            e.mesh.rotation.y += diff * (1 - Math.exp(-10 * dt));
          }
        }
      }

      // 敷波浮遊 (Y軍バウンス)。突進中は跳ねながら駆け寄る動きにする(2026/12/07)
      // 2026/12/15 修正(モーション点検): 通常時は sin の上下動で半分の時間だけ
      // 地面へ沈んでいた。移動距離で位相を進める歩行の弾みにし、止まっている
      // 間は小さな呼吸の上下動だけにする。既存の腕・脚だけを交互に振る。
      {
        const eud = e.mesh.userData || (e.mesh.userData = {});
        if (!eud.fieldWalk) {
          eud.fieldWalk = { x: e.mesh.position.x, z: e.mesh.position.z, phase: e.mesh.id, amp: 0 };
          eud.fieldWalkLimbBase = {
            armL: eud.armL ? eud.armL.rotation.x : 0,
            armR: eud.armR ? eud.armR.rotation.x : 0,
            legL: eud.legL ? eud.legL.rotation.x : 0,
            legR: eud.legR ? eud.legR.rotation.x : 0,
          };
        }
        const fw = eud.fieldWalk;
        const movedDist = Math.hypot(e.mesh.position.x - fw.x, e.mesh.position.z - fw.z);
        fw.x = e.mesh.position.x; fw.z = e.mesh.position.z;
        fw.phase += movedDist * 3.2;
        fw.amp += ((movedDist > 0.001 ? 1 : 0) - fw.amp) * (1 - Math.exp(-8 * dt));
        // 2026/12/16 修正(モーション点検ループ12): 待機・突進の上下動を
        // 実時間位相で決めると、会話・メニュー・戦闘の停止から復帰した
        // 瞬間に位相が跳んだ。フィールド環境時計(dt積算)で見る。
        // 周期は従来どおり(待機400ms/rad・突進95ms/rad)。
        const envSec = (typeof (window as any).fieldEnvTimeSec === 'function')
          ? (window as any).fieldEnvTimeSec() : performance.now() / 1000;
        // loop58: 突進の上下動は chargeToPlayer の切替で二値に入り
        // (待機最大0.03→突進最大0.24へ1フレームで跳ぶ)、|sin| の
        // 接地でも速度が跳んでいた。入り/出を包絡で寄せ、接地は
        // fieldSoftAbsSin01 で丸める(山・周期・速度・判定は不変)。
        if (typeof fw.chargeAmp !== 'number') fw.chargeAmp = e.chargeToPlayer ? 1 : 0;
        fw.chargeAmp += ((e.chargeToPlayer ? 1 : 0) - fw.chargeAmp)
          * (1 - Math.exp(-8 * Math.max(0, dt)));
        const chargeBob = fieldSoftAbsSin01(envSec * (1000 / 95) + e.mesh.id) * 0.24;
        const idleBob = (0.5 + 0.5 * Math.sin(envSec * 2.5 + e.mesh.id)) * 0.03 * (1 - fw.amp);
        const walkBob = fieldSoftAbsSin01(fw.phase) * 0.09 * fw.amp;
        // 2026/12/16 修正(モーション点検ループ11): 橋・階段・干し足場の
        // 高さを無視して敵が板へ沈んでいた。主人公と同じ stairsHeightAt を
        // 使い、ステージ6の皿(0.185)とは高い方を取る。高さの切り替わりで
        // 跳ばないよう平滑化する(速度・当たり判定・エンカウントは不変)。
        const stairGroundY = (typeof (window as any).stairsHeightAt === 'function')
          ? (window as any).stairsHeightAt(e.mesh.position.x, e.mesh.position.z) : 0;
        const groundTargetY = Math.max(stairGroundY, (e as any).onStage6Plate ? 0.185 : 0);
        if (typeof fw.groundY !== 'number') fw.groundY = groundTargetY;
        fw.groundY += (groundTargetY - fw.groundY) * (1 - Math.exp(-10 * Math.max(0, dt)));
        const chargeK = fw.chargeAmp * fw.chargeAmp * (3 - 2 * fw.chargeAmp);
        e.mesh.position.y = fw.groundY
          + (idleBob + walkBob) * (1 - chargeK) + chargeBob * chargeK;
        const swing = Math.sin(fw.phase) * 0.5 * fw.amp;
        const base = eud.fieldWalkLimbBase;
        const hasAssetClip = !!(eud.foodMixer || eud.golemMixer || eud.dragonMixer);
        if (hasAssetClip) {
          // 素材敵は移動中も待機クリップのまま滑っていた。歩行/待機クリップを切り替え、
          // 骨である腕・脚を手続き振りで上書きしない
          const clipState = fw.amp > 0.15 ? 'walk' : 'idle';
          if (eud._fieldClipState !== clipState) {
            eud._fieldClipState = clipState;
            if (eud.foodMixer && typeof (window as any).playFoodMonsterClip === 'function') (window as any).playFoodMonsterClip(e.mesh, clipState);
            else if (eud.golemMixer && typeof (window as any).playStoneGolemClip === 'function') (window as any).playStoneGolemClip(e.mesh, clipState);
            else if (eud.dragonMixer && typeof (window as any).playDragonClip === 'function') (window as any).playDragonClip(e.mesh, clipState === 'walk' ? 'Walk_menacing_loop' : 'Flying_loop', true, 1);
          }
        } else {
          if (eud.armL) eud.armL.rotation.x = base.armL + swing;
          if (eud.armR) eud.armR.rotation.x = base.armR - swing;
          if (eud.legL) eud.legL.rotation.x = base.legL - swing;
          if (eud.legR) eud.legR.rotation.x = base.legR + swing;
        }
      }
      // 2026/12/16 追加(モーション点検ループ12): 追加出現した敵の
      // せり上がり/土煙を進める(表示更新より前に基準倍率を寄せる)
      if (typeof (window as any).updateEnemySpawnRise === 'function') (window as any).updateEnemySpawnRise(e, dt);
      if (typeof window.updateCharacterPresentation === 'function') window.updateCharacterPresentation(e.mesh, performance.now());

      // エンカウント判定 (戦闘終了直後の猶予中は発生しない)
      // 2026/12/03 追加(dj): 落とし穴で落下中はエンカウントしない(落下の遷移を壊さないため)
      // 2026/12/13 追加: 壁ミミックの溜め(chaseStartAt)中は接触しても戦闘にならない
      // 2026/12/26修正(周BY): 宝箱の開封モーション中に敵が接触すると、報酬会話が
      // 戦闘画面に重なっていた(ミミックは記録だけ残って消える経路もあった)。
      // モーションが終わるまでエンカウントを待つ(敵はその場に残るので戦闘自体は起きる)。
      if (distToPlayer < ENCOUNTER_DIST && performance.now() > encounterGraceUntil && !(window as any).surprisePitfallFalling
        && !(player.userData && player.userData.chestOpenAnim)
        && !(window as any).stage16TrolleyRiding
        && !(typeof e.chaseStartAt === 'number' && performance.now() < e.chaseStartAt)) {
        // 2026/10/07 追加: 敵の背後から接触した場合に「先制こうげきチャンス！」
        const enemyRotY = e.mesh.rotation.y || 0;
        const enemyForwardX = Math.sin(enemyRotY);
        const enemyForwardZ = Math.cos(enemyRotY);
        const toPlayerX = player.position.x - e.mesh.position.x;
        const toPlayerZ = player.position.z - e.mesh.position.z;
        const dot = enemyForwardX * toPlayerX + enemyForwardZ * toPlayerZ;
        // 敵の前方とプレイヤーの位置ベクトルの内積が負なら背後から接触
        // 2026/12/11 追加: ステージ11の亡霊(ghostReturnOnCatch)は捕まると戦闘ではなく
        // 振り出しへ戻される。ピエロ・寄せた敵は従来どおり戦闘になる。
        if (e.ghostReturnOnCatch && typeof (window as any).onStage11GhostCaught === 'function') {
          (window as any).onStage11GhostCaught();
        } else {
          window.isPreemptiveStrike = !e.isBoss && dot < -0.3;
          triggerEncounter(e);
        }
      }
    }

    // マップ探索中のモンスターLv表示 (2026/08/15追加・仕様会議④)
    if (typeof updateEnemyLevelLabels === 'function') updateEnemyLevelLabels(dt);

    // 宝箱: 確認ダイアログを挟まず、近づいてZ/Enter/Spaceを押すだけで開ける。
    // マウスへ手を伸ばさなくても探索を続けられるよう、通常箱も特別箱も同じ操作に統一する。
    if (typeof confirmDialogOpen === 'undefined' || !confirmDialogOpen) {
      const chestKeyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
      const chestJustPressed = chestKeyDown && !chestInteractKeyWasDown;
      chestInteractKeyWasDown = chestKeyDown;
      for (const chest of chests) {
        if (chest.opened) continue;
        const cd = Math.hypot(
          player.position.x - chest.mesh.position.x,
          player.position.z - chest.mesh.position.z
        );
        if (cd < 1.4) {
          // 2026/12/25修正(周AW): 開封の喜びモーション中は移動が止まるのに
          // 次の宝箱だけ開けられ、向き・姿勢の基準が途中姿勢で上書きされた。
          // モーション終了後の向き・待機復帰を守るため、終わるまで開けない。
          if (chestJustPressed && !(player.userData && player.userData.chestOpenAnim)) {
            openChest(chest);
            break;
          }
          if (performance.now() > chestHintUntil) {
            chestHintUntil = performance.now() + 1800;
            if (typeof showToast === 'function') showToast(`${interactKeyLabel()}で あける`);
          }
        }
      }
    }

  } else {
    // バトル中: 探索中のLvラベルは全て隠す
    // 2026/12/16 軽量化: 隠れたあとも毎フレームDOMへ書き直さない
    for (const label of mapEnemyLabelPool) {
      if (label.style.display !== 'none') label.style.display = 'none';
    }
    // 2026/09 追加: スローモーション用の仮想時計(battle-scene.ts)を進める。
    // この呼び出しはバトル中の分岐にしかないため、フィールド探索側の
    // 挙動・タイミングには一切影響しない。
    if (typeof updateBattleClock === 'function') updateBattleClock();
    updateAttackMotions();
    if (typeof updateLockOnReticle === 'function') updateLockOnReticle();
    if (typeof window.updateCharacterPresentation === 'function') {
      // 2026/12/16 軽量化: 毎フレーム結合配列を作らず、時刻も1回だけ取る
      const presentationNowMs = performance.now();
      for (const model of window.allyModels || []) window.updateCharacterPresentation(model, presentationNowMs);
      for (const model of window.enemyBattleModels || []) window.updateCharacterPresentation(model, presentationNowMs);
      // 撃破中モデルは enemyBattleModels から外れるため、ここで進めないと
      // 素材キャラの待機/死亡クリップが最後のセリフ中から凍結する。
      for (const model of (window as any).defeatingModels || []) window.updateCharacterPresentation(model, presentationNowMs);
    }
    // 2026/09/11 修正: ブルーム追加に伴い、直接のrenderer.render()ではなくcomposer経由に変更。
    battleComposer.render();
  }

  // 2026/09/18 修正(重大バグ): updateMazeFishingGate()は元々「探索中(フィールド)」の
  // 分岐内だけで呼ばれていたが、2026/08/14にisFieldMenuOpen()へ
  // fishing-ring-modal(あわせ中のリング)のdisplay判定が追加されたことで、
  // リングが表示されている間(=まさにZキーで「あわせ」を行いたい瞬間)は
  // isFieldMenuOpen()がtrueになり、上のif/else if連鎖が「操作を止める」側の
  // 分岐に入ってしまい、updateMazeFishingGate()自体が呼ばれず、Zキー判定
  // (justPressed)が一切実行されなくなっていた。関数内部で既に
  // dialogueOpen/confirmDialogOpen/fishingStartConfirmOpen/battleStateを
  // 自前でガードしているため、ここで分岐の外に出して毎フレーム呼ぶことで解決する。
  if (!roomBattleActive && !islandVisible && !shopVisible && !diamondShopVisible && !fusionShopVisible) {
    if (typeof updateMazeFishingGate === 'function') updateMazeFishingGate();
  }

  // 島・ショップ・戦闘画面では専用Rendererだけを描画する。
  // 以前は見えていないフィールド用のcomposerまで毎フレーム動かしており、
  // bloom + 3D描画が二重に走って島マップやショップが重くなっていた。
  // 2026/12/16 軽量化: 戦闘画面(#battle-overlay)は不透明で画面全体を覆う
  // のに、戦闘中もフィールドの描画・影キャスター走査(60フレームごと)・
  // フィールドカメラ更新が裏で走り続けていた。戦闘中も同じ扱いにして
  // 止める。戦闘終了の次フレームでカメラ更新→描画の順に再開するので、
  // 戻った画面の見え方は変わらない(カメラは主人公位置から毎回決まる)。
  const mainSceneVisible = !roomBattleActive && !(window as any).battleState && !islandVisible && !shopVisible && !diamondShopVisible && !fusionShopVisible;
  if (mainSceneVisible) {
    updateCamera(dt);
    updateFieldShadowMapState();
    composer.render();
  }
  // 2026/12/05 追加: インタラクトキーの押下ラッチをこのフレームで観測済みにし、
  // 保留中の離し(1フレームより短い押下)があればここで落とす。消費側の近接判定は
  // すべてこの呼び出しより前に走るため、短い押下でも1回だけエッジが立つ。
  // FPS制限でフレームが間引かれた場合はこの呼び出し自体が走らないので、
  // ラッチは次の実フレームまで保持される(取りこぼし防止)。
  settleInteractKeyLatch();
}

/* ---------------------------------------------------------
   フィールドの影マップ更新制御 (2026/12/05 追加)
   影マップの中身は「太陽の位置」と「影を落とす物の位置」だけで決まる。
   カメラの移動や、時間帯・天気による光の強さ・色の変化では変わらない
   (太陽の位置は全シーンとも初期化時に固定で、時間帯では動かない)。
   フィールド探索中はプレイヤー・敵 (毎フレーム上下に浮遊する)・仕掛けが
   動くので描き直しが要るが、2フレームに1回の間引きで足りる(下の
   2026/12/09 の間引き参照)。一方、会話・確認ダイアログ・ステージ選択・
   フィールドメニューの表示中と戦闘中は、上の分岐でフィールド側の更新が
   止まり、影を落とす物が動かない。そこで影マップの再描画を止めて
   使い回し、その場面に入った最初の1回とステージ生成が変わったとき
   だけ描き直す (影の形・濃さ・範囲は一切変えない)。
   停止中も動き続ける例外があり、その間は通常更新に戻す:
     ・寄生虫のストーリー登場 (フィールドにいる間、揺れ・出没を続ける)
     ・迷宮の釣りゲートのマーカー (分岐の外で毎フレーム上下する)
   会話中の話者の小さな跳ね (上下±3.5cm) は影マップの1テクセル
   (約7.8cm) 未満なので、影の見た目には出ない。
--------------------------------------------------------- */
let fieldShadowFrozen = false;
let fieldShadowFreezeGeneration: number | null = null;
/* ---------------------------------------------------------
   影キャスターの間引きと影マップ更新の間引き (2026/12/09 追加)
   実機報告「迷宮1階で歩くとカクカクする」の切り分けで、探索中の
   描画コストの大半が影マップの毎フレーム再描画だった(ステージ1の
   1階で影パス約480ドローコールに対し本描画は約86。影を落とす
   メッシュ501個のうち約半数は半径0.2未満の小物や高さ0.12未満の
   床飾りで、影マップの1テクセル(約7.8cm)に対して影が数テクセル
   以下にしかならず見た目に出ない)。そこで:
   ・ステージ生成のたびに、見た目に出ない小さい/平らなキャスターの
     castShadow を外す(キャラ本体・敵・味方の配下は除く)。
   ・探索中は影マップを2フレームに1回だけ描き直す(動く影の遅れは
     最大1フレーム分で、歩行速度でも影のずれは数cm程度)。
   影の形・濃さ・範囲とゲームの数値・仕様は変えない。
--------------------------------------------------------- */
let fieldShadowCulledGeneration: number | null = null;
let fieldShadowFrameCount = 0;
const _shadowCullScale = new THREE.Vector3();
function cullTinyFieldShadowCasters(): void {
  const keepRoots = new Set<any>();
  if (typeof player !== 'undefined' && player) keepRoots.add(player);
  if (typeof enemies !== 'undefined' && Array.isArray(enemies)) {
    for (const e of enemies) if (e && e.mesh) keepRoots.add(e.mesh);
  }
  if (typeof fieldPartyModels !== 'undefined' && Array.isArray(fieldPartyModels)) {
    for (const m of fieldPartyModels) if (m) keepRoots.add(m);
  }
  const rootOf = (o: any): any => {
    let cur: any = o;
    while (cur) {
      if (keepRoots.has(cur)) return cur;
      cur = cur.parent;
    }
    return null;
  };
  // キャラ配下は後でまとめて判定する(小さい部品だけでできたキャラの
  // 影が丸ごと消えないよう、キャラごとに大きい部品を必ず残すため)
  const keptParts = new Map<any, { mesh: any; r: number }[]>();
  scene.traverse((o: any) => {
    const mesh = o;
    if (!mesh.isMesh || !mesh.castShadow || !mesh.geometry) return;
    // 2026/12/16 軽量化: 一度判定したメッシュは印を付けて、60フレームごとの
    // 再走査で世界スケール計算と親辿りを繰り返さない。新しく現れた
    // メッシュ(敵の出現・ゲート等)は印が無いので従来どおり判定される。
    if (mesh.userData && mesh.userData.__shadowCullChecked) return;
    const geo = mesh.geometry;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    if (!geo.boundingBox) geo.computeBoundingBox();
    if (!geo.boundingSphere || !geo.boundingBox) return;
    mesh.getWorldScale(_shadowCullScale);
    const r = geo.boundingSphere.radius * Math.max(_shadowCullScale.x, _shadowCullScale.y, _shadowCullScale.z);
    const h = (geo.boundingBox.max.y - geo.boundingBox.min.y) * _shadowCullScale.y;
    const root = rootOf(mesh);
    if (root) {
      const list = keptParts.get(root) || [];
      list.push({ mesh, r });
      keptParts.set(root, list);
      return;
    }
    if (mesh.userData) mesh.userData.__shadowCullChecked = true;
    if (r < 0.2 || h < 0.12) mesh.castShadow = false;
  });
  // キャラ配下は体の影を残すため、目・頬などのごく小さい部品だけ外す。
  // ただしキャラごとに大きい部品5つは必ず残し、影が消えないようにする
  for (const list of keptParts.values()) {
    list.sort((a, b) => b.r - a.r);
    for (let i = 0; i < list.length; i++) {
      const part = list[i];
      if (!part) continue;
      if (part.mesh.userData) part.mesh.userData.__shadowCullChecked = true;
      if (i >= 5 && part.r < 0.12) part.mesh.castShadow = false;
    }
  }
}
function updateFieldShadowMapState(): void {
  const generation = (typeof mazeSceneGeneration === 'number') ? mazeSceneGeneration : null;
  fieldShadowFrameCount++;
  // ステージ生成はフレームをまたいで段階的に進むことがあるため、
  // 生成直後だけでなく定期的にも間引きをかけ直す(対象は外した分だけ
  // 減っていくので、走査はすぐ軽くなる)
  if (generation !== fieldShadowCulledGeneration || fieldShadowFrameCount % 60 === 0) {
    cullTinyFieldShadowCasters();
    fieldShadowCulledGeneration = generation;
  }
  // 探索分岐に入らない条件 (=フィールドの更新が止まる条件) と同じ式で判定する
  const castersStopped = !!battleState
    || ((typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen)
      || dialogueOpen
      || (typeof fishingStartConfirmOpen !== 'undefined' && fishingStartConfirmOpen)
      || (typeof stageSelectOpen !== 'undefined' && stageSelectOpen)
      || isFieldMenuOpen());
  const parasiteActive = typeof (window as any).hasFieldParasiteAppearance === 'function'
    && (window as any).hasFieldParasiteAppearance();
  const fishingGateActive = typeof (window as any).isMazeFishingGateActive === 'function'
    && (window as any).isMazeFishingGateActive();
  if (!castersStopped || parasiteActive || fishingGateActive) {
    // 探索中は2フレームに1回だけ影を描き直す(凍結からの復帰と
    // ステージ生成直後はその場で1回描き直す)
    renderer.shadowMap.autoUpdate = false;
    if (fieldShadowFrozen || generation !== fieldShadowFreezeGeneration || fieldShadowFrameCount % 2 === 0) {
      renderer.shadowMap.needsUpdate = true;
    }
    fieldShadowFrozen = false;
    fieldShadowFreezeGeneration = generation;
    return;
  }
  if (!fieldShadowFrozen) {
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    fieldShadowFrozen = true;
    fieldShadowFreezeGeneration = generation;
  } else if (generation !== fieldShadowFreezeGeneration) {
    renderer.shadowMap.needsUpdate = true;
    fieldShadowFreezeGeneration = generation;
  }
}

/* ---------------------------------------------------------
   エンカウント演出: 「！」ポップ → 黒フェードアウト → バトル開始 → フェードイン
   (2026/08/15修正・仕様会議④: 旧仕様は0.12秒フラッシュ+0.12秒後に即切り替えで
   ほぼ一瞬だった。「てれてれてれ…ジャジャーン」のような溜めのある演出にしたい、
   との要望を受けて、「！」ポップ→ゆっくり暗転→バトル開始(暗転中に裏で切り替え)
   →フェードインの4段階に作り直した)
--------------------------------------------------------- */
const encounterFlashEl   = document.getElementById('encounter-flash');
const encounterExclaimEl = document.getElementById('encounter-exclaim');
let encounterLocked = false; // エンカウント連発防止フラグ

/**
 * 2026/12/09 追加(敵の離れすぎ対策): 徘徊先は配置位置(ホーム)のまわりだけから選ぶ。
 * 以前は現在位置中心のランダムウォークだったため、時間が経つほど敵が迷宮中へ
 * 散らばり、同種の敵同士が壁を挟んで離れたり、配置設計(台帳の間隔)が崩れていた。
 * ホームから離れすぎていたら帰宅モード(returningHome)にして、配置位置へ戻す。
 */
const ENEMY_HOME_RADIUS = 3.4; // ホームからこの距離までを徘徊範囲とする(1セル=4)
const ENEMY_HOME_STUCK_SECONDS = 4; // 帰巣でこの秒数ホーム距離が縮まらなければ詰みとみなす
function pickEnemyWanderTarget(e: any): void {
  if (typeof e.homeX !== 'number' || typeof e.homeZ !== 'number') {
    e.homeX = e.mesh.position.x;
    e.homeZ = e.mesh.position.z;
  }
  const dist = Math.hypot(e.mesh.position.x - e.homeX, e.mesh.position.z - e.homeZ);
  if (dist > ENEMY_HOME_RADIUS) {
    e.wanderTarget.set(e.homeX, 0, e.homeZ);
    e.homePathTimer = 0;
    // 2026/12/10 修正(再点検): 進捗監視のリセットは「帰巣に入った瞬間」と
    // 「追跡などでホームから大きく離れ直したとき」だけにする。帰巣中の
    // 選び直し(2〜5秒ごと)で毎回リセットすると、壁に張り付いた敵の
    // 打ち切り(4秒)が選び直しのたびに振り出しに戻り大幅に遅れていた。
    if (!e.returningHome || typeof e.homeBestDist !== 'number' || dist > e.homeBestDist + ENEMY_HOME_RADIUS) {
      e.homeBestDist = dist;
      e.homeStuckTimer = 0;
    }
    e.returningHome = true;
    return;
  }
  e.returningHome = false;
  const ang = Math.random() * Math.PI * 2;
  const rad = Math.random() * ENEMY_HOME_RADIUS * 0.85;
  e.wanderTarget.set(e.homeX + Math.cos(ang) * rad, 0, e.homeZ + Math.sin(ang) * rad);
}

/**
 * 帰巣の進捗監視 (2026/12/09 夜間点検で追加)。
 * BFS経路が無い場面では直進+横逃げだけになるため、経路が塞がれると
 * 壁へ無期限に押し続けていた。ホーム距離が ENEMY_HOME_STUCK_SECONDS 秒
 * 縮まらなければ詰みとみなし、ホームを現在位置へ再設定して通常徘徊へ戻す。
 * @returns 詰みで帰巣を打ち切ったなら true
 */
function updateEnemyHomeProgress(e: any, homeDistNow: number, dt: number): boolean {
  if (typeof e.homeBestDist !== 'number' || homeDistNow < e.homeBestDist - 0.05) {
    e.homeBestDist = homeDistNow;
    e.homeStuckTimer = 0;
    return false;
  }
  e.homeStuckTimer = ((e.homeStuckTimer as number) || 0) + dt;
  if (e.homeStuckTimer < ENEMY_HOME_STUCK_SECONDS) return false;
  e.homeX = e.mesh.position.x;
  e.homeZ = e.mesh.position.z;
  e.returningHome = false;
  e.homePath = [];
  e.homeBestDist = undefined;
  e.homeStuckTimer = 0;
  e.wanderTimer = 0; // 次フレームで新しいホーム近くの徘徊先を選ぶ
  return true;
}

// 2026/12/07 追加(敵船戦闘の遷移修正): hooks は演出の前後で呼び出し側の
// 画面切替を差し込むための任意コールバック。
// - beforeBattleStart: 黒フェードが掛かり切った直後、startBattle の直前に呼ばれる。
//   敵船戦闘ではここで島オーバーレイを隠す (演出中に隠すとメインループが
//   フィールド分岐へ入り、航行画面の代わりにマップが一瞬見えてしまうため)。
// - onAbort: 場面切替ガードで演出ごと中止したときと、startBattle が例外で
//   失敗したときに呼ばれる。呼び出し側は戦闘前の状態へ戻す。
function triggerEncounter(e: any, hooks?: { beforeBattleStart?: () => void; onAbort?: () => void }) {
  if (encounterLocked) return;
  encounterLocked = true;
  // 2026/12/16 修正(モーション点検ループ37): 演出の待ち(260/460/160ms)が
  // 実時間だったため、接触直後に縦持ち・タブ非表示にすると「！」・暗転・
  // 戦闘開始が全部ゲート裏で終わり、戻ったときには戦闘が始まっていた。
  // 共通の保留タイマーで残り時間を保持する(待ち時間・順序は不変)。
  // 抽出環境(vm)で保留タイマーが無い場合は従来の setTimeout に落ちる。
  const scheduleEncounter = (fn: () => void, waitMs: number): void => {
    const schedule = (window as any).scheduleHeldTimeout as
      ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
    if (typeof schedule === 'function') schedule(fn, waitMs);
    else setTimeout(fn, waitMs);
  };
  const callHook = (fn?: () => void) => {
    if (!fn) return;
    try { fn(); } catch (err) { console.error('エンカウント演出フック失敗：', err); }
  };

  // 2026/12/04 追加(判断バッチ): 場面の世代(mazeSceneGeneration)を控える。
  // 演出タイマー(260ms+460ms)の間にゲート移動・場面切替が起きると、切り替わった先の
  // 場面で古い敵との戦闘が始まってしまうため、発火時に世代が変わっていたら開始しない。
  // (maze-generate.ts の chestGeneration / biteGeneration と同じ既存パターン)
  const encounterGeneration = (typeof mazeSceneGeneration === 'number') ? mazeSceneGeneration : null;
  const encounterSceneChanged = () => encounterGeneration !== null
    && typeof mazeSceneGeneration === 'number' && mazeSceneGeneration !== encounterGeneration;

  // 2026/12/07 変更(ステージ2もち兵隊): イベント敵のフラグは接触時ではなく勝利時に立てる
  // (battle-commands.ts の markEventBattleVictory)。強制戦闘イベントでは
  // 逃走・全滅したら再び発生し、勝ったら再発生しない、という扱いにするため。
  // 突進イベントの敵は、戦闘が始まった時点で突進を終え、入力ロックも解く。
  if (e?.eventStoryKey) {
    enemies.forEach((fe: any) => {
      if (fe && fe.eventStoryKey === e.eventStoryKey) {
        fe.chargeToPlayer = false;
        // 2026/12/25 修正(周AN): 戦闘にならなかった同行敵も突進終了後の
        // 姿勢に戻す。「！」を残すと逃げた後も追われているように見えた。
        if (fe !== e) {
          fe.alertMarkerOn = false;
          fe.wasChasing = false;
        }
      }
    });
  }
  if ((window as any).fieldEventLock) (window as any).fieldEventLock = false;

  if (typeof SFX !== 'undefined' && SFX.encounterJingle) SFX.encounterJingle();

  // ① 「てれてれてれ…」に相当する予備動作:「！」を弾ませてポップ
  if (encounterExclaimEl) {
    encounterExclaimEl.classList.remove('show');
    // リフローを挟んでアニメーションを再トリガー
    void encounterExclaimEl.offsetWidth;
    encounterExclaimEl.classList.add('show');
  }

  // ② 少し間を置いてから、ゆっくり黒フェードアウト(「ジャジャーン」)
  scheduleEncounter(() => {
    // 2026/12/04 追加(判断バッチ): 場面が切り替わっていたら演出ごと中止する
    if (encounterSceneChanged()) { encounterLocked = false; callHook(hooks?.onAbort); return; }
    if (encounterFlashEl) {
      encounterFlashEl.style.transition = 'opacity 0.42s ease-in';
      encounterFlashEl.style.opacity = '1';
    }

    // ③ 画面が黒い間にバトルへ切り替え
    scheduleEncounter(() => {
      // 2026/12/04 追加(判断バッチ): 世代ガード。場面が変わっていたら戦闘を開始せず、
      // 黒フェードを戻してロックだけ解除する(ゲート確認等と戦闘開始が重なるのを防ぐ)。
      if (encounterSceneChanged()) {
        if (encounterFlashEl) {
          encounterFlashEl.style.transition = 'opacity 0.3s ease-out';
          encounterFlashEl.style.opacity = '0';
        }
        encounterLocked = false;
        callHook(hooks?.onAbort);
        return;
      }
      // 2026/08/04 修正(バグ): startBattle(e)の中で例外が起きると、直後の
      // encounterLocked = false が実行されずロックされたままになり、以降ずっと
      // モンスターにぶつかっても戦闘が始まらなくなる不具合があった。
      // try/finally で「何が起きても必ずロックを解除する」ようにして再発を防ぐ。
      try {
        // 黒フェードが掛かり切ったこの瞬間に、呼び出し側の画面切替を行う
        // (敵船戦闘: 島オーバーレイを隠す)。startBattle より前に済ませる。
        callHook(hooks?.beforeBattleStart);
        startBattle(e);
      } catch (err) {
        console.error('startBattle失敗：', err);
        callHook(hooks?.onAbort);
      } finally {
        // ④ 黒い状態を少し保ってから、バトル画面へフェードイン
        scheduleEncounter(() => {
          if (encounterFlashEl) {
            encounterFlashEl.style.transition = 'opacity 0.5s ease-out';
            encounterFlashEl.style.opacity = '0';
          }
          encounterLocked = false;
        }, 160);
      }
    }, 460);
  }, 260);
}
window.triggerEncounter = triggerEncounter;

/* ---------------------------------------------------------
   マップ探索中: モンスター頭上のLv表示ラベル (2026/08/15追加・仕様会議④)
   3D座標をスクリーン座標へ投影し、DOMラベルを敵の数だけプールして使い回す。
   色分け: プレイヤーより高Lv=赤文字、低Lv=青文字、同Lv=無色
--------------------------------------------------------- */
const mapEnemyLabelsEl = document.getElementById('map-enemy-labels');
const mapEnemyLabelPool: HTMLElement[] = []; // 使い回し用のDOM要素プール

/**
 * 汎用の画面フラッシュ(2026/08/15追加・仕様会議⑩)
 * バトル中専用のtriggerBattleFlash()と違い、島の各種モーダル(ガチャなど)からも
 * 呼べる、戦闘に依存しない軽量なフラッシュ演出。
 */
const screenFlashGlobalEl = document.getElementById('screen-flash-global');
function triggerScreenFlashGlobal(color = '#ffffff', peak = 0.45) {
  if (!screenFlashGlobalEl) return;
  // 2026/10/16 追加: 設定の「画面のフラッシュ」(なし=0 / よわい=0.5 / ふつう=1)
  peak *= (typeof window.getFlashScale === 'function') ? window.getFlashScale() : 1;
  if (peak <= 0.005) return;
  screenFlashGlobalEl.style.background = color;
  screenFlashGlobalEl.style.transition = 'none';
  screenFlashGlobalEl.style.opacity = String(peak);
  requestAnimationFrame(() => {
    screenFlashGlobalEl.style.transition = 'opacity 0.5s ease-out';
    screenFlashGlobalEl.style.opacity = '0';
  });
}

/**
 * フィールド/島画面用の軽量な画面揺れ(地鳴り)演出 (2026/08/16 追加)。
 * triggerBattleFlash/triggerScreenFlashGlobal と同じ発想で、戦闘中の
 * triggerCameraShake()とは別に、探索中でも呼べる軽量版として用意した。
 * #canvas-containerにCSSアニメーションクラスを一時的に付け外しする方式。
 */
const canvasContainerEl = document.getElementById('canvas-container');
let fieldRumbleTimer: { cancel: () => void } | null = null;
function triggerFieldRumble(durationMs = 1400) {
  if (!canvasContainerEl) return;
  // 2026/10/16 追加: 設定の「画面のゆれ」が「なし」なら、フィールドの地鳴りも止める(今までは戦闘のゆれだけが対象だった)
  if (typeof window.getScreenShakeScale === 'function' && window.getScreenShakeScale() === 0) return;
  const shakeScale = (typeof window.getScreenShakeScale === 'function') ? window.getScreenShakeScale() : 1;
  // 2026/12/10 修正(設定の効き点検): 「よわい」でも最大の揺れのままだったので、振幅にも倍率を掛ける
  canvasContainerEl.style.setProperty('--rumble-scale', String(shakeScale));
  // 2026/12/16 修正(モーション点検ループ35): 指定時間はクラス除去だけに
  // 使われCSSは固定1.4秒だったため、450/900ms指定では揺れ途中で外れて
  // 画面が跳び、2400ms指定では1秒早く揺れ終わっていた。CSS側の長さにも
  // 指定時間を渡し終端(0)で終わらせる。再発火時は前回の除去タイマーを
  // 取り消す(赤ゲート出現2400ms→完了450msで前回分が新しい揺れを
  // 途中で切っていた)。除去は縦持ち・タブ非表示で保留する共通
  // タイマーにし、CSSのpausedとそろえる(揺れの長さ・振幅は不変)。
  const safeDurationMs = Math.max(1, durationMs || 1400);
  canvasContainerEl.style.setProperty('--rumble-duration', `${safeDurationMs}ms`);
  if (fieldRumbleTimer) { fieldRumbleTimer.cancel(); fieldRumbleTimer = null; }
  canvasContainerEl.classList.remove('field-rumble');
  void canvasContainerEl.offsetWidth; // reflow: アニメーションを確実に再スタートさせる
  canvasContainerEl.classList.add('field-rumble');
  const removeRumble = () => {
    canvasContainerEl.classList.remove('field-rumble');
    fieldRumbleTimer = null;
  };
  const schedule = (window as any).scheduleHeldTimeout as
    ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
  if (typeof schedule === 'function') fieldRumbleTimer = schedule(removeRumble, safeDurationMs);
  else setTimeout(removeRumble, safeDurationMs);
}
(window as any).triggerFieldRumble = triggerFieldRumble;

function getPlayerReferenceLevel() {
  // 現在のパーティの平均Lvを「プレイヤーのLv」の目安として使う
  if (!party || party.length === 0) return 1;
  const total = party.reduce((sum, f) => sum + (f.level || 1), 0);
  return total / party.length;
}

// 2026/12/05 性能対策: 投影用の使い回しベクトル (updateEnemyLevelLabels 専用)
const enemyLabelProjV = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;

/**
 * プレイヤーから敵への視線が壁で遮られていないか (2026/12/09 追加)。
 * 迷宮の中ではグリッドのセル間視線判定を使い、プレイヤーと敵のセルが
 * 変わったときだけ再判定する(毎フレーム全敵に重い判定をしない)。
 * 迷宮の外(島・船など)では従来の壁AABB判定にフォールバックする。
 */
function isEnemyVisibleFromPlayer(
  e: any,
  playerCell: { r: number; c: number } | null,
  dynamicWallRects?: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>,
): boolean {
  const grid = (typeof currentMazeGrid !== 'undefined') ? currentMazeGrid : null;
  const inMaze = typeof currentMapMode !== 'undefined' && currentMapMode === 'stage'
    && !(typeof isCurrentVillage !== 'undefined' && isCurrentVillage) && !!grid && !!playerCell;
  if (inMaze && typeof (window as any).mazeGridLineOfSightClear === 'function') {
    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const clampCell = (cell: { r: number; c: number }) => ({
      r: Math.max(0, Math.min(rows - 1, cell.r)),
      c: Math.max(0, Math.min(cols - 1, cell.c)),
    });
    const pc = clampCell(playerCell!);
    const ec = clampCell(worldToCell(e.mesh.position.x, e.mesh.position.z));
    const losKey = `${pc.r},${pc.c}|${ec.r},${ec.c}`;
    if (e.__losKey !== losKey) {
      e.__losKey = losKey;
      e.__losClear = (window as any).mazeGridLineOfSightClear(grid, cols, rows, pc.r, pc.c, ec.r, ec.c);
    }
    if (!e.__losClear) return false;
    // 2026/12/25 修正(周AN): グリッドの辺が開いていても、スイッチゲート・
    // 壁ミミック・動くチョコ壁など後付けの壁で塞がれている場合は壁越し。
    // ミニマップが壁として描く矩形一覧を共用し、表示と一致させる
    // (開閉で変わるためセル単位のキャッシュには入れず毎回見る)。
    if (dynamicWallRects && dynamicWallRects.length
      && typeof player !== 'undefined' && player
      && typeof lineIntersectsAABB === 'function') {
      for (const rect of dynamicWallRects) {
        if (lineIntersectsAABB(
          player.position.x, player.position.z,
          e.mesh.position.x, e.mesh.position.z,
          rect.minX, rect.maxX, rect.minZ, rect.maxZ,
        )) return false;
      }
    }
    return true;
  }
  if (typeof isLineOfSightClear === 'function' && typeof player !== 'undefined' && player) {
    return isLineOfSightClear(player.position.x, player.position.z, e.mesh.position.x, e.mesh.position.z);
  }
  return true;
}

/**
 * Lvラベルの濃さ包絡を1フレーム進める(2026/12/16 追加・モーション
 * 点検ループ38)。「！」マーカーはループ31で濃さ包絡になったのに、
 * Lvラベルだけ壁の角で視線が切れた瞬間に二値で出入りしていた。
 * 判定(視線・表示希望)は即時のまま、濃さだけマーカーと同じ
 * 約0.18秒で寄せる。終端は0/1ちょうどで、残り濃さは残らない。
 */
const ENEMY_LABEL_FADE_SEC = 0.18;
function enemyLabelFadeStep01(cur: number, wantVisible: boolean, dt: number): number {
  const from = Number.isFinite(cur) ? Math.max(0, Math.min(1, cur)) : 0;
  const target = wantVisible ? 1 : 0;
  const step = Math.max(0, Math.min(dt || 0, 0.1)) / ENEMY_LABEL_FADE_SEC;
  return target > from ? Math.min(target, from + step) : Math.max(target, from - step);
}
if (typeof window !== 'undefined') (window as any).enemyLabelFadeStep01 = enemyLabelFadeStep01;

function updateEnemyLevelLabels(dt: number = 0.016) {
  if (!mapEnemyLabelsEl) return;
  const w = renderer.domElement.clientWidth  || window.innerWidth;
  const h = renderer.domElement.clientHeight || window.innerHeight;
  const playerLv = getPlayerReferenceLevel();
  // 2026/12/09 追加: 壁越しの敵にはLvラベルと「！」を出さない。
  // プレイヤーのセルは1回だけ求め、敵ごとの視線判定はセル変化時のみ行う。
  const playerCell = (typeof player !== 'undefined' && player && typeof worldToCell === 'function')
    ? worldToCell(player.position.x, player.position.z) : null;
  const dynamicWallRects = (typeof (window as any).minimapGateWallRects === 'function')
    ? (window as any).minimapGateWallRects() : [];

  let shown = 0;
  for (const e of enemies) {
    // ループ38: 消える側も最後の位置・文言で薄めるため、倒れた敵も
    // 濃さが残っている間だけ描く(判定・文言・色分けは従来どおり)
    if ((!e.alive || !e.mesh) && !(typeof e.__labelFade01 === 'number' && e.__labelFade01 > 0)) continue;
    let wantLabel = false;
    if (e.alive && e.mesh) {
      const losClear = isEnemyVisibleFromPlayer(e, playerCell, dynamicWallRects);
      const labelVisible = typeof (window as any).shouldShowEnemyFieldLabel === 'function'
        ? (window as any).shouldShowEnemyFieldLabel(e, losClear)
        : losClear;
      // 「！」マーカーの最終表示(表示希望 × 視線・ミミック判定)。
      // ループ31: 判定は即時のまま、濃さだけ包絡で寄せる(二値ポップ解消)
      const marker = e.mesh.userData ? e.mesh.userData.chaseMarker : null;
      if (marker) {
        const markerVisible = labelVisible && !!e.alertMarkerOn;
        if (typeof (window as any).updateAlertMarkerFade === 'function') {
          (window as any).updateAlertMarkerFade(marker, markerVisible, dt);
        } else if (marker.visible !== markerVisible) {
          marker.visible = markerVisible;
        }
      }
      if (labelVisible && typeof e.displayLevel === 'number') {
        // カメラ前方にいるかどうか(背後のラベルが画面端に貼り付くのを防ぐ)
        // 2026/12/09 変更: ボス級は頭の高さ(labelHeight)に合わせてラベルを出す。通常の敵は従来通り1.9。
        const labelY = (typeof e.labelHeight === 'number' && Number.isFinite(e.labelHeight)) ? e.labelHeight : 1.9;
        const v = enemyLabelProjV ? enemyLabelProjV.set(e.mesh.position.x, e.mesh.position.y + labelY, e.mesh.position.z) : new THREE.Vector3(e.mesh.position.x, e.mesh.position.y + labelY, e.mesh.position.z);
        v.project(camera);
        if (v.z <= 1) {
          wantLabel = true;
          e.__labelLeftPx = Math.round((v.x * 0.5 + 0.5) * w);
          e.__labelTopPx = Math.round((-v.y * 0.5 + 0.5) * h);
          e.__labelText = `Lv.${e.displayLevel}`;
          e.__labelClass = e.displayLevel > playerLv + 0.4 ? 'lv-higher' : e.displayLevel < playerLv - 0.4 ? 'lv-lower' : '';
        }
      }
    }
    e.__labelFade01 = enemyLabelFadeStep01(
      typeof e.__labelFade01 === 'number' ? e.__labelFade01 : 0, wantLabel, dt);
    const fade = e.__labelFade01 as number;
    if (fade <= 0.01 || typeof e.__labelLeftPx !== 'number') continue;

    let label = mapEnemyLabelPool[shown];
    if (!label) {
      label = document.createElement('div');
      label.className = 'map-enemy-lv-label';
      mapEnemyLabelsEl.appendChild(label);
      mapEnemyLabelPool.push(label);
    }
    // 2026/12/05 性能対策: 整数ピクセル・文言・クラスが前フレームと同じなら
    // DOM への書き込みを省く (毎フレーム全ラベル書き換えによる再計算を避ける)。
    const leftPx = e.__labelLeftPx as number;
    const topPx = e.__labelTopPx as number;
    const lvText = e.__labelText as string;
    const lvClass = e.__labelClass as string;
    const writeKey = `${leftPx}|${topPx}|${lvText}|${lvClass}`;
    const labelAny = label as any;
    if (labelAny.__perfKey !== writeKey) {
      labelAny.__perfKey = writeKey;
      label.style.display = 'block';
      label.style.left = `${leftPx}px`;
      label.style.top = `${topPx}px`;
      if (label.textContent !== lvText) label.textContent = lvText;
      label.classList.remove('lv-higher', 'lv-lower');
      if (lvClass) label.classList.add(lvClass);
    } else if (label.style.display !== 'block') {
      label.style.display = 'block';
    }
    // 濃さはマーカーと同じ滑らかさ(smoothstep)。変化が小さい間は書かない
    const opacity = Math.round(fade * fade * (3 - 2 * fade) * 100) / 100;
    if (labelAny.__opacityKey !== opacity) {
      labelAny.__opacityKey = opacity;
      label.style.opacity = String(opacity);
    }
    shown++;
  }
  // 余ったプール要素は非表示に
  for (let i = shown; i < mapEnemyLabelPool.length; i++) {
    mapEnemyLabelPool[i]!.style.display = 'none';
  }
}

/**
 * 「にげる」成功時に、その敵をプレイヤーから引き離す (2026/07/24 追加)
 * 戦闘終了直後にすぐ同じ敵とまたエンカウントしてしまう問題への対応。
 * 追跡状態もリセットするので、しばらくは追ってこない。
 */
function pushEnemyAway(enemy: any) {
  if (!enemy || !enemy.mesh) return;
  const dx  = enemy.mesh.position.x - player.position.x;
  const dz  = enemy.mesh.position.z - player.position.z;
  const len = Math.hypot(dx, dz) || 1;
  const nx  = enemy.mesh.position.x + (dx / len) * FLEE_PUSHBACK_DIST;
  const nz  = enemy.mesh.position.z + (dz / len) * FLEE_PUSHBACK_DIST;
  if (!collidesWithWalls(nx, nz, 0.65)) {
    enemy.mesh.position.x = nx;
    enemy.mesh.position.z = nz;
  }
  // 2026/12/24修正(周P): 引き離しても主人公を向いたままだと、視界内なので
  // 次のフレームで即追跡へ戻っていた。背を向けて待機姿勢へ戻し、徘徊先も
  // 現在地に置く。戦闘終了直後のエンカウント猶予と同じ間だけ再追跡しない。
  enemy.mesh.rotation.y = Math.atan2(dx, dz);
  enemy.wasChasing  = false;
  enemy.returningHome = false;
  enemy.wanderTimer = 1.5 + Math.random(); // すぐには新しい徘徊行動を始めない
  if (enemy.wanderTarget && typeof enemy.wanderTarget.set === 'function') {
    enemy.wanderTarget.set(enemy.mesh.position.x, 0, enemy.mesh.position.z);
  } else if (enemy.wanderTarget) {
    enemy.wanderTarget.x = enemy.mesh.position.x;
    enemy.wanderTarget.z = enemy.mesh.position.z;
  }
  const fleeGraceMs = typeof window.ENCOUNTER_GRACE_MS === 'number' ? window.ENCOUNTER_GRACE_MS : 1400;
  enemy.fleeGraceUntil = performance.now() + fleeGraceMs;
  enemy.alertMarkerOn = false;
  // ループ31: 「！」は即時に隠さず、探索再開後の包絡で薄める
}

/* ---------------------------------------------------------
   ボスの間ゲート確認ダイアログ (2026/07/24 追加)
   以前は門に近づくと自動でボスの間に遷移していたが、
   「戻れません」という重要な選択を無警告で確定させてしまうのは
   親切でないため、はい/いいえを選べるようにした。
   2026/09/03 修正: 汎用ConfirmDialog(confirm-dialog.ts)に移行。
   window同期を手動で書く必要がなくなったので、その分の同期漏れバグが構造的に無くなる。
--------------------------------------------------------- */
function showGateConfirm() {
  if (!bossGate) return;
  const gate = bossGate;
  // 2026/12/16 追加(既定案承認): 食中毒中はボス戦も例外なしのため、
  // 会話の前に警告して引き返せるようにする。
  // 2026/12/20修正: S12ボス門・S9衛兵門は見た目が階段(kind:'stairs')のため
  // 門前警告が一切出ていなかった。bossAhead の階段門もボス門として扱う
  const bossAheadGate = gate.kind !== 'stairs' || !!(gate as any).bossAhead;
  // 2026/12/20修正: 試練の鳥居は「解放だけ」のとき戦闘にならないため食中毒警告を出さない
  // (挑戦時は従来どおり)。非戦闘ゲートは他に通常階段(bossAheadなし)だけで、そちらは
  // bossAheadGate=false で既に対象外。
  const altarUnlockOnly = gate.kind === 'altar' && (gate as any).altarAction === 'unlock';
  if (bossAheadGate && !altarUnlockOnly && !(gate as any).foodPoisonWarned
    && typeof (window as any).isFoodPoisonActive === 'function' && (window as any).isFoodPoisonActive()) {
    const opened = openConfirmDialog({
      id: 'boss-gate-food-poison-warning',
      message: '食中毒のまま ボスと 戦うと、コマンドが ランダムになり、3ターン以内に 勝てないと ゲームオーバーだよ。\nそれでも すすむ？（島へ戻れば 食中毒は 治るよ）',
      yesLabel: 'すすむ',
      noLabel: '引き返す',
      initialFocus: 'no',
      // 2026/12/20修正: 近づくと出る警告のため、決定キー(Enter/Z/Space)も
      // 初期選択の「引き返す」を実行する(誤爆でボス戦へ進まない)
      keyboardFollowsFocus: true,
      onYes: () => {
        (gate as any).foodPoisonWarned = true;
        gate.promptOpen = false;
        showGateConfirm();
      },
      onNo: () => {
        gate.promptAnswered = true;
        gate.promptOpen = false;
      },
    });
    if (opened) gate.promptOpen = true;
    return;
  }
  // 2026/12/19 追加(迷宮厳し目点検): 準備不足のままボスへ入って全滅を繰り返す
  // 経路が通しプレイで多発した(薬0・かび見落とし・推奨Lv未満)。出発前チェック欄は
  // 復活させず、ボスの門の前で「今足りていないもの」だけを1回伝えて引き返せるようにする。
  // 足りているときは何も出さない。数値・判定・報酬は変えない案内だけの追加。
  // 2026/12/24修正(周B): 試練の鳥居は解放だけのとき対象外のまま、挑戦のときは
  // 準備不足警告を出す。推奨Lv等の基準はステージ10ではなく素のステージ
  // (altarBaseStage。EX詳細表示の推奨Lvと同じ基準)を使う。島のEX選択から
  // 挑む経路も同じ警告を通す(skipFinalConfirmで最終確認だけ省く)。
  const altarChallenge = gate.kind === 'altar' && (gate as any).altarAction === 'challenge';
  const prepStageNo = (altarChallenge && typeof (gate as any).altarBaseStage === 'number')
    ? (gate as any).altarBaseStage as number
    : (typeof currentStageNo === 'number' ? currentStageNo : null);
  if (bossAheadGate && (gate.kind !== 'altar' || altarChallenge) && !(gate as any).prepWarned) {
    const w = window as any;
    // 2026/12/26修正(周BT): イベント(101〜105)は相当ステージ(STAGE_LEVEL_ALIAS)
    // 基準で推奨Lvを表示しているのに、門前警告の平均Lv・仲間不足はメイン
    // 1〜17だけが対象で、イベントのボス門では何も伝わらなかった。表示と同じ
    // 相当ステージで判定する(数値・判定の強さ・報酬は不変、案内だけ)。
    const prepAliasStageNo = prepStageNo === null ? null
      : (((window as any).STAGE_LEVEL_ALIAS || {})[prepStageNo] ?? prepStageNo);
    const bag = (typeof w.consumables === 'object' && w.consumables) ? w.consumables : {};
    const healItems = ['potion', 'potionM', 'potionL', 'potionMax', 'fullRevivePotion']
      .reduce((sum, key) => sum + (typeof bag[key] === 'number' ? bag[key] : 0), 0);
    // 完全な復活の薬は復活もできるため復活側にも数える(これだけ所持で誤警告しない)
    const reviveItems = ['revive', 'reviveM', 'reviveMax', 'fullRevivePotion']
      .reduce((sum, key) => sum + (typeof bag[key] === 'number' ? bag[key] : 0), 0);
    const members: any[] = [typeof TRAINER !== 'undefined' ? TRAINER : null,
      ...(typeof party !== 'undefined' && Array.isArray(party) ? party : [])].filter(Boolean);
    const molded = members.filter((f) => f.molded
      || (typeof w.getFreshnessStatus === 'function' && w.getFreshnessStatus(f) === 'SPOILED'));
    const lacks: string[] = [];
    const noRevive = reviveItems <= 0 && prepStageNo !== null && prepStageNo >= 6;
    if (healItems <= 0 && noRevive) lacks.push('💊 回復と ふっかつのくすりが ない');
    else if (healItems <= 0) lacks.push('💊 回復のくすりが ない');
    else if (noRevive) lacks.push('✨ ふっかつのくすりが ない');
    // 2026/12/23 追加(S17門前案内): 菌王は4形態+覚醒回復の長丁場で、
    // sim実測でも回復薬6個と12個で勝率に差が出た。0個のときは上の
    // 既存行だけで重複させず、1〜11個のときだけ多めの持参を1行伝える。
    // 12個以上・他ステージでは出さない。数値・判定は変えない案内だけ。
    if (!altarChallenge && prepStageNo === 17
      && healItems >= 1 && healItems < 12) {
      lacks.push('💊 菌王は長丁場。回復薬は多めが安心');
    }
    // 2026/12/20 短縮(スマホ横持ち740x360で「る）」だけ折り返していた)
    // 2026/12/24修正(周K): SPOILED(期限切れで傷んでいる)だけの子まで
    // 「かびて」と出していた。カビ感染(molded)と傷みを言い分ける。
    const moldedOnly = molded.filter((f) => f.molded);
    const spoiledOnly = molded.filter((f) => !f.molded);
    if (moldedOnly.length > 0) lacks.push(`🍄 ${moldedOnly.map((f) => f.name).join('・')}が かびて弱い`);
    // 2026/12/25追加(周AE): 中盤(ステージ4〜11)は仲間前提の強さだが、パーティに
    // 戦える仲間が1人もいないまま門をくぐっても何も伝わらなかった。12以降は
    // 編成門番(ボス級/回復役)が同じ不足を伝えるため重ねない。案内だけ・判定不変。
    const alivePartyCount = (typeof party !== 'undefined' && Array.isArray(party) ? party : [])
      .filter((f: any) => typeof f.hp !== 'number' || f.hp > 0).length;
    // 周BT: イベント104(相当12)は編成門番の対象外のため、仲間0人のときだけ
    // ここで伝える(ボス級/回復役の要否まではイベントでは断定しない)。
    if (prepAliasStageNo !== null && prepAliasStageNo >= 4
      && (prepAliasStageNo <= 11
        || (prepStageNo !== null && prepStageNo >= 101 && prepStageNo <= 105))
      && alivePartyCount === 0) {
      lacks.push('👥 パーティに仲間が いない');
    }
    if (spoiledOnly.length > 0) lacks.push(`🍄 ${spoiledOnly.map((f) => f.name).join('・')}が 傷んで弱い`);
    // 2026/12/24修正(周K): 平均Lvは戦える(HP>0)メンバーだけで数える。
    // 倒れた高Lv仲間を入れると平均が上がり、不足警告が出なかった。
    const aliveMembers = members.filter((f) => typeof f.hp !== 'number' || f.hp > 0);
    if (prepStageNo !== null
      && ((prepStageNo >= 1 && prepStageNo <= 17)
        || (prepStageNo >= 101 && prepStageNo <= 105))
      && typeof getStageLevelInfo === 'function' && aliveMembers.length > 0) {
      const rec = getStageLevelInfo(prepStageNo).recommended;
      const avgLv = aliveMembers.reduce((sum, f) => sum + (f.level || 1), 0) / aliveMembers.length;
      if (avgLv < rec - 5) lacks.push(`⭐ パーティ平均Lv.${Math.floor(avgLv)}（推奨Lv.${rec}）`);
    }
    // 2026/12/20 追加(採点対応・終盤編成門番の明示): sim実測ではS12以降、通常編成
    // (雑魚捕獲中心)は推奨Lvでも勝率が低く、ボス捕獲1体+回復役の中間編成が事実上
    // 必須(S15は中間でも73%、回復なしは終盤0〜10%)。成長式は変えず、足りていない
    // 編成だけを門前で1行伝えて「引き返す→編成を見直す」行動に直結させる。
    // 足りていれば出ない。ボス級判定は既存の bodySlam(捕獲ボス)と
    // isBossSpeciesForCapture、回復役は実技解決(getFighterSkillInfo/第2とくぎ)を使う。
    if (!altarChallenge && prepStageNo !== null && prepStageNo >= 12 && prepStageNo <= 17) {
      const companions: any[] = (typeof party !== 'undefined' && Array.isArray(party)) ? [...party] : [];
      // 2026/12/20修正: ボス戦にゲスト参戦する仲間は party 外のため、参戦するのに
      // 「ボス級/回復役がいない」と誤警告していた。戦闘側(battle-ui.ts)と同じ条件で数える。
      // S12初回: タケオが支援参戦(おべんとう回復+とくぎ)。S13: 桜餅がゲスト参戦(バフ役)。
      if (prepStageNo === 12 && typeof w.isStage12TakeoGuestAllowed === 'function'
        && w.isStage12TakeoGuestAllowed({ isBoss: true }, 12,
          (typeof storyFlags !== 'undefined' ? storyFlags : {}),
          (typeof isStageCleared === 'function' ? isStageCleared(12) : false),
          (typeof takeoRecruited !== 'undefined' && takeoRecruited))) {
        companions.push({ name: 'タケオ', isTakeoAlly: true, guestSupport: true,
          skillProfile: { role: 'attack', name: '一本釣りスラッシュ' } });
      }
      if (prepStageNo === 13 && !companions.some((f: any) => f.isSweetPotatoAlly)) {
        companions.push({ name: '桜餅', isSweetPotatoAlly: true,
          skillProfile: { role: 'buff', name: 'みんな応援！' } });
      }
      const isStrongAlly = (f: any) => !!(f.isTakeoAlly || f.isSweetPotatoAlly || f.isMukimukiAlly
        || (f.typeRef && f.typeRef.bodySlam)
        || (typeof w.isBossSpeciesForCapture === 'function'
          && w.isBossSpeciesForCapture({ type: { name: (f.typeRef && f.typeRef.name) || f.typeName || f.name } })));
      const isHealer = (f: any) => {
        if (f.guestSupport) return true;
        try {
          const skills = [
            typeof w.getFighterSkillInfo === 'function' ? w.getFighterSkillInfo(f) : f.skillProfile,
            typeof w.getFighterSecondSkillInfo === 'function' ? w.getFighterSecondSkillInfo(f) : null,
          ];
          return skills.some((s: any) => s && (s.role === 'heal' || (typeof s.healPct === 'number' && s.healPct >= 0.3)));
        } catch { return !!(f.skillProfile && f.skillProfile.role === 'heal'); }
      };
      // 2026/12/20修正: 倒れている(HP0)仲間はボス級/回復役として数えない。
      // ゲスト参戦の仮オブジェクトはHP未設定のため、そのまま数える。
      const aliveCompanions = companions.filter((f: any) => typeof f.hp !== 'number' || f.hp > 0);
      const noStrong = !aliveCompanions.some(isStrongAlly);
      const noHealer = !aliveCompanions.some(isHealer);
      if (noStrong && noHealer) lacks.push('👑 ボス級の仲間と 回復役が いない');
      else if (noStrong) lacks.push('👑 ボス級の仲間が いない（再戦で捕まえよう）');
      else if (noHealer) lacks.push('💚 回復とくぎの仲間が いない');
    }
    if (lacks.length > 0) {
      const opened = openConfirmDialog({
        id: 'boss-gate-prep-warning',
        message: `このまま ボスと 戦う？\n${lacks.join('\n')}`,
        yesLabel: 'すすむ',
        noLabel: '引き返す',
        initialFocus: 'no',
        // 2026/12/20修正: 食中毒警告と同じく、決定キーも「引き返す」を実行する
        keyboardFollowsFocus: true,
        onYes: () => {
          (gate as any).prepWarned = true;
          gate.promptOpen = false;
          showGateConfirm();
        },
        onNo: () => {
          gate.promptAnswered = true;
          gate.promptOpen = false;
        },
      });
      if (opened) gate.promptOpen = true;
      return;
    }
    (gate as any).prepWarned = true;
  }
  // 2026/12/24追加(周B): 島のEX選択は「いどむ」を押した時点で意思表示済みのため、
  // 警告(食中毒・準備不足)を通ったら最終確認を重ねずそのまま挑戦へ進む。
  // 警告で引き返した場合はここへ来ないので、選択画面は開いたまま残る。
  if ((gate as any).skipFinalConfirm) {
    gate.triggered = true;
    gate.promptOpen = false;
    if (typeof gate.nextAction === 'function') gate.nextAction();
    return;
  }
  // 2026/12/17 変更(ユーザー指示): ゲートの前ではボス会話を始めない。
  // ここでは確認ダイアログだけを出し、「はい」でボスのいるフィールドへ
  // 移動してから、ボスに近づいたところで会話する
  // (updateBossArenaIntroDialogue)。会話のあとそのまま戦闘に入る。
  // 2026/12/03 修正(バグ修正の弾・M3): 開けたときだけ promptOpen を立てる。
  // 旧: 開く前に立てていたので、他のダイアログが開いているときに上書きされて
  // promptOpen がずっと true のままになり、扉をロックすることがあった。
  const opened = openConfirmDialog({
    // 2026/12/26修正(周DU): セーブ置き換えの畳みからidで閉じられるようにする
    id: 'boss-gate-confirm',
    message: (gate.label || 'ボスの間へ すすみますか？') + '\n' + (gate.desc || 'この先に入ると、たおすまで もどれません'),
    warning: (gate as any).warning,
    onYes: () => {
      const action = gate.nextAction;
      gate.triggered = true;
      // 2026/08/01 修正(バグ): ゲート遷移の待機中(300ms)にモンスターに接触されると
      // battleState が立ってしまい action() がスキップされ、かつ triggered=true が
      // 残るため二度とダイアログが出ず詰み状態になっていた。
      // 遷移が完了するまでエンカウントを一時的にロックして競合を防ぐ。
      encounterLocked = true;
      gate.promptOpen = false;
      // 2026/12/26修正(周DH): エンカウント遷移と同じ場面世代ガード。
      // 遷移待ち(300ms・縦持ち/非表示で保留)の間に場面が切り替わったら
      // (島帰還・セーブ置き換えの畳み等)、古いゲートの遷移を後から
      // 発火させない。ゲート自体は場面ごと捨てられるため戻しは不要。
      const gateGeneration = (typeof mazeSceneGeneration === 'number') ? mazeSceneGeneration : null;
      const gateSceneChanged = () => gateGeneration !== null
        && typeof mazeSceneGeneration === 'number' && mazeSceneGeneration !== gateGeneration;
      // 2026/12/03 追加(dc): 階段のときは「2かいへ のぼる…」ローディングを出す。
      // 2かいのセットアップは同期的に重いので、表示→rAF×2で描画→実行→非表示の流れにする。
      // ボスの間は従来どおり(ローディングなし)。
      const isStairs = gate.kind === 'stairs';
      const hideStairsLoading = () => {
        if (isStairs && typeof window.hideTransitionLoading === 'function') window.hideTransitionLoading();
      };
      if (isStairs && typeof window.showTransitionLoading === 'function') {
        // 2026/12/07 追加(ロード画面の見直し): 行き先(ステージ名)と、そのステージの
        // 種族に合う豆知識を出す。
        const stairInfo = (typeof (window as any).getStageLoadingInfo === 'function' && typeof currentStageNo === 'number')
          ? (window as any).getStageLoadingInfo(currentStageNo) : null;
        window.showTransitionLoading('stairs', stairInfo
          ? { destination: stairInfo.name, tipContext: { kind: 'stairs', species: stairInfo.species } }
          : undefined);
      }
      // 2026/08/17 追加(バグ対策・たくあんたく報告): ステージ12ボスの間で、ボスモデルの
      // 生成コード側の不具合(存在しないThree.jsコンストラクタの呼び出し)が原因で
      // action()の途中で例外が発生し、それ以降の処理(ボス配置など)が実行されずに
      // 「何もいない部屋」のまま操作だけはできてしまう、という詰み状態が起きていた。
      // 個別の原因(models-stage12.js側)は直したが、同種の不具合が今後どこかで
      // 再発した場合にも「静かに詰む」のではなく、必ずプレイヤーに気づける形で
      // 安全に島へ戻せるよう、ここでも保険としてtry/catchを掛けておく。
      const runGateAction = () => {
        if (gateSceneChanged()) { hideStairsLoading(); return; }
        // 2026/12/09 追加: 遷移の直前に戦闘が始まっていたら遷移せず、ゲートを再挑戦可能に戻す
        if (battleState) {
          gate.triggered = false;
          gate.promptAnswered = false;
          hideStairsLoading();
          return;
        }
        if (typeof action !== 'function') { hideStairsLoading(); return; }
        try {
          action();
        } catch (err) {
          console.error('ボスの間セットアップ失敗：', err);
          gate.triggered = false;
          gate.promptAnswered = false;
          showToast('……何かが おかしい。安全な場所まで もどります。');
          if (typeof openIslandOverlay === 'function') openIslandOverlay();
        } finally {
          hideStairsLoading();
        }
      };
      // 2026/12/16 修正(モーション点検ループ37): ゲート遷移の待ち(300ms)が
      // 実時間だったため、はいを押した直後に縦持ち・タブ非表示にすると
      // ボスの間・2階への遷移がゲート裏で終わっていた。共通の保留
      // タイマーで残り時間を保持する(待ち時間・遷移内容は不変)。
      const scheduleGate = (fn: () => void, waitMs: number): void => {
        const schedule = (window as any).scheduleHeldTimeout as
          ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
        if (typeof schedule === 'function') schedule(fn, waitMs);
        else setTimeout(fn, waitMs);
      };
      scheduleGate(() => {
        if (gateSceneChanged()) {
          // 周DH: 場面が切り替わっていたら古いゲート遷移は発火しない
          encounterLocked = false;
          hideStairsLoading();
          return;
        }
        if (battleState) {
          // 万が一タイミングの隙間で戦闘が始まっていた場合はリセットして再挑戦可能にする
          gate.triggered = false;
          gate.promptAnswered = false;
          encounterLocked = false;
          hideStairsLoading();
          return;
        }
        encounterLocked = false;
        // 階段は重いセットアップの前に1フレーム譲ってローディングを描画させる。
        if (isStairs && typeof window.afterTwoFrames === 'function') {
          window.afterTwoFrames(runGateAction);
        } else {
          runGateAction();
        }
      }, 300);
    },
    onNo: () => {
      gate.promptAnswered = true; // 離れるまでは再度たずねない
      gate.promptOpen = false;
      // 2026/12/15 追加(ボスのフィールド会話): 進まないなら、カメラを
      // 通常の見下ろしへ戻しながら門前のボスを消す
      endBossDialogueStaging(false);
    },
  });
  if (opened) gate.promptOpen = true;
  else if (bossDialogueStaging && !(typeof dialogueOpen !== 'undefined' && dialogueOpen)) {
    // 確認が開けなかった場合は会話演出を置き去りにしない
    endBossDialogueStaging(false);
  }
}

/* ---------------------------------------------------------
/* ---------------------------------------------------------
   いやしのいずみで回復するか確認するダイアログ (2026/08/14 追加)
   これまでは近づくだけで自動的に全回復していたが、宝箱と同じパターンで
   「回復しますか？」を選べるようにする。
   2026/09/01 修正: 汎用ConfirmDialog(confirm-dialog.ts)に移行。
--------------------------------------------------------- */
let pendingHealSpot: any = null;

// 2026/12/06 修正(癒しの泉の手の向き): 腕が体のどちら側にあるかで「外向き」の符号を決める。
// ブロッキー主人公は armL が +x 側、手続きモデル(人間・ゴーレム・おばけ)は armL が -x 側に
// あり、固定符号の z 回転では片方の系統で手が内側へ寄ってしまう。親座標系での
// arm.position.x の符号がそのまま外向きの符号になる。
function armOutwardSign(arm: any): number {
  return arm && arm.position && arm.position.x < 0 ? -1 : 1;
}
window.armOutwardSign = armOutwardSign;

// 癒しの泉で回復を受ける姿勢の腕クォータニオン(ピーク姿勢。純関数でテスト可能)。
// 合成順: 前へ上げる(pitch -1.35) * 外へ開く(spread) * 手のひらを上に向けるねじり(twist)。
// 手続き人間の手は親指が内側・前側に付いているため、ねじりなしでは手のひらが上を向いても
// 親指が内側に残る(解剖学的にありえない向き)。±90° ねじることで手のひらが上・親指が外になる。
// ブロッキーは素の合成で手のひら(前面)が上・親指側が外になるのでねじりは不要。
function computeSpringHealArmQuaternion(sideSign: number, usePalmTwist: boolean, shimmer: number): { x: number; y: number; z: number; w: number } {
  const qAxis = (ax: number, ay: number, az: number, angle: number) => {
    const s = Math.sin(angle / 2);
    return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(angle / 2) };
  };
  const qMul = (a: { x: number; y: number; z: number; w: number }, b: { x: number; y: number; z: number; w: number }) => ({
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  });
  const pitch = qAxis(1, 0, 0, -1.35);
  const spread = qAxis(0, 0, 1, sideSign * 0.2 + shimmer);
  const twist = qAxis(0, 1, 0, usePalmTwist ? sideSign * Math.PI / 2 : 0);
  return qMul(qMul(pitch, spread), twist);
}
window.computeSpringHealArmQuaternion = computeSpringHealArmQuaternion;

/** 泉モーションの経過(ms)。保留中は進めず、1フレームの進みは50msまで。 */
function springHealElapsedMs(elapsedMs: number, deltaMs: number, held: boolean, durationMs: number): number {
  if (held || !Number.isFinite(deltaMs)) return Math.max(0, Math.min(durationMs, elapsedMs));
  return Math.max(0, Math.min(durationMs, elapsedMs + Math.max(0, Math.min(50, deltaMs))));
}
if (typeof window !== 'undefined') (window as any).springHealElapsedMs = springHealElapsedMs;

/**
 * 泉モーション中の腕の震え (2026/12/16 修正・モーション点検ループ48)。
 * 従来は窓 t∈(0.2, 0.78) の端で sin の位相が 0 にならず、震えの値
 * そのものが t=0.2 で 0→+0.0333rad、t=0.78 で -0.0317rad→0 へ
 * 1フレームで跳んでいた。窓の両端 0.08 ぶんに包絡を掛けて寄せる
 * (中央部 0.28〜0.70・振幅0.035・周波数・長さ1800ms・回復量は不変)。
 */
function springHealShimmer(t: number): number {
  if (!(t > 0.2 && t < 0.78)) return 0;
  const edge = Math.min((t - 0.2) / 0.08, (0.78 - t) / 0.08, 1);
  const env = edge * edge * (3 - 2 * edge);
  return Math.sin(t * Math.PI * 12) * 0.035 * env;
}
if (typeof window !== 'undefined') (window as any).springHealShimmer = springHealShimmer;

function playSpringHealMotion(): void {
  const model = window.player;
  const u = model && model.userData;
  if (!u) return;
  if (!u.armL || !u.armR) {
    if (u.isBlockyHero && typeof window.playBlockyHeroClip === 'function') {
      window.playBlockyHeroClip(model, 'interact-right');
    }
    return;
  }

  // 2026/12/06 修正(癒しの泉の手の向き): 開始時点の腕の角度(歩行の振りの途中など)を
  // そのまま土台にすると、左右で高さの違う手になる。開始姿勢はクォータニオンで保持し、
  // 左右対称なピーク姿勢へ lift で寄せることで、ピークでは必ず左右対称になる。
  const leftBaseQ = u.armL.quaternion.clone();
  const rightBaseQ = u.armR.quaternion.clone();
  const leftSide = armOutwardSign(u.armL);
  const rightSide = armOutwardSign(u.armR);
  // 手続き人間(heroForm なし・非ブロッキー)だけ手のひらのねじりが要る
  const usePalmTwist = !u.isBlockyHero && !u.heroForm;
  const bodyBaseZ = model.rotation.z;
  const duration = 1800;
  // 2026/12/16 修正(モーション点検ループ35): 独自rAF+実時間で進めて
  // いたため、縦持ちゲート裏では最後まで終わり、タブ非表示明けは
  // tが一気に1へ跳んで腕が基準姿勢へ戻っていた。経過はフレーム差分の
  // 積算(1フレーム上限50ms。メインループのdt上限と同じ)にし、
  // 縦持ち・非表示中は進めない。移動ロックの期限も残り時間ぶん
  // 繰り延べ、復帰後に腕を上げたまま歩ける状態を作らない
  // (モーションの長さ1800ms・姿勢・回復量は不変)。
  let elapsedMs = 0;
  let lastAtMs = performance.now();
  const motionToken = {};
  u.fieldHealMotionToken = motionToken;
  u.fieldHealMotionUntil = lastAtMs + duration;
  if (u.isBlockyHero) u.blockyMixerPaused = true;

  const animate = () => {
    // モデル作り直しでuserDataが差し替わったら、古い腕へ書き続けない
    if (u.fieldHealMotionToken !== motionToken || model.userData !== u) return;
    const nowMs = performance.now();
    const held = !!(window as any).portraitOrientationBlocked
      || (typeof document !== 'undefined' && document.hidden);
    elapsedMs = springHealElapsedMs(elapsedMs, nowMs - lastAtMs, held, duration);
    lastAtMs = nowMs;
    u.fieldHealMotionUntil = nowMs + Math.max(0, duration - elapsedMs);
    const t = Math.min(1, elapsedMs / duration);
    const smooth = (value: number) => value * value * (3 - 2 * value);
    const lift = t < 0.28 ? smooth(t / 0.28) : t < 0.72 ? 1 : 1 - smooth((t - 0.72) / 0.28);
    const shimmer = springHealShimmer(t);
    // 2026/12/03(第14弾 di): 両腕を前に出す形に直した。以前は z を左右に ±2.45(約140°)回して
    // いたので、腕が胴体を突き抜けて食い込んでいた。
    // 2026/12/06 修正(癒しの泉の手の向き): 固定符号(左+0.28・右-0.28)では手続きモデル
    // (armL が -x 側)で手が内側へ寄り、-1.15 の上げ角では手が水平より下に垂れて
    // 「手の向きがおかしい」見え方になっていた。ピーク姿勢を左右対称な正準姿勢
    // (前へ -1.35・外へ 0.20・手のひら上向き)にして、開始姿勢から寄せる形に変えた。
    // 前へ上げる向きの符号は、料理の「さし出す」動き(island-stage.ts)や
    // ムキムキマンの金づち振り(island-scene.ts)と同じ向き。
    const applyArm = (arm: any, baseQ: any, side: number, shimmerArm: number) => {
      const target = computeSpringHealArmQuaternion(side, usePalmTwist, shimmerArm);
      arm.quaternion.copy(baseQ).slerp(new THREE.Quaternion(target.x, target.y, target.z, target.w), lift);
    };
    applyArm(u.armL, leftBaseQ, leftSide, shimmer);
    applyArm(u.armR, rightBaseQ, rightSide, -shimmer);
    model.rotation.z = bodyBaseZ + Math.sin(t * Math.PI) * 0.035;

    if (t >= 1) {
      u.armL.quaternion.copy(leftBaseQ);
      u.armR.quaternion.copy(rightBaseQ);
      model.rotation.z = bodyBaseZ;
      u.fieldHealMotionUntil = 0;
      u.fieldHealMotionToken = null;
      if (u.isBlockyHero) u.blockyMixerPaused = false;
      return;
    }
    requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);
}

function showHealSpotConfirm(spot: any) {
  pendingHealSpot = spot;
  // 2026/12/03 修正(バグ修正の弾・M3): 開けたときだけ promptOpen を立てる(扉と同じ理由)。
  const opened = openConfirmDialog({
    // 2026/12/16 修正(ステージ1〜6点検): 使うと泉が消えてその挑戦では
    // もう使えないことを、選ぶ前に分かるようにする(回復量は不変)。
    message: 'いやしのいずみで やすんで みかた全員のHP/MPを 回復しますか？\nやすむと 泉は消えて、この挑戦では もう使えないよ',
    yesLabel: 'やすむ',
    noLabel: 'やめる',
    onYes: () => {
      const s = pendingHealSpot;
      pendingHealSpot = null;
      if (s) {
        s.promptOpen = false;
        s.promptAnswered = true;
        if (typeof window !== 'undefined') (window as any).markHealSpringUsed?.();
        const healed = healPartyFully();
        playSpringHealMotion();
        showToast(healed ? 'いやしのいずみで やすんだ！ なかまが ぜんかいふくした！' : 'いやしのいずみで やすんだ！');
      }
    },
    onNo: () => {
      if (pendingHealSpot) {
        pendingHealSpot.promptOpen = false;
        pendingHealSpot.promptAnswered = true; // 離れるまでは再度たずねない
      }
      pendingHealSpot = null;
    },
  });
  if (opened) spot.promptOpen = true;
}

/* ---------------------------------------------------------
   タイトル画面 (2026/07/26 追加)
   「はじめから」「つづきから」を選ぶまでゲームを開始しない。
   セーブデータが無い場合は「つづきから」を押せないようにする。
--------------------------------------------------------- */
let titleScreenOpen = true;
const titleScreenEl   = document.getElementById('title-screen');
const btnTitleNew      = document.getElementById('btn-title-new') as HTMLButtonElement | null;
const btnTitleContinue = document.getElementById('btn-title-continue') as HTMLButtonElement | null;
const titleTipEl       = document.getElementById('title-tip');

// 2026/10/19: 主人公の見た目選択(openAppearanceChooser)は js/appearance-chooser.ts へ移した(性別選択+3Dプレビューつきに刷新)。
declare function openAppearanceChooser(onDone: () => void): void;

const settingsBtn = document.getElementById('btn-title-settings');
/* ---------------------------------------------------------
   読み込み中オーバーレイ (2026/12/09 追加)
   重い同期処理の前に表示し、実際に描画されるまで待ってから処理を始める。
   表示中は下の操作を受け付けない(連打防止)。失敗経路でも必ず消す。
--------------------------------------------------------- */
let loadingOverlayCount = 0;
function showLoadingOverlay(text = '読み込み中……'): void {
  loadingOverlayCount++;
  const el = document.getElementById('loading-overlay');
  if (!el) return;
  const textEl = document.getElementById('loading-overlay-text');
  if (textEl) textEl.textContent = text;
  el.classList.add('show');
  el.setAttribute('aria-hidden', 'false');
}
function hideLoadingOverlay(): void {
  loadingOverlayCount = Math.max(0, loadingOverlayCount - 1);
  if (loadingOverlayCount > 0) return;
  const el = document.getElementById('loading-overlay');
  if (!el) return;
  el.classList.remove('show');
  el.setAttribute('aria-hidden', 'true');
}
function isLoadingOverlayVisible(): boolean {
  return loadingOverlayCount > 0;
}
async function withLoadingOverlay<T>(text: string, fn: () => Promise<T> | T): Promise<T> {
  showLoadingOverlay(text);
  // オーバーレイが実際に描画されるまで待つ(2フレーム)。同じフレームで重い処理を
  // 始めると、表示される前に画面が固まって見えるため。
  // 2026/12/09: rAFが止まる環境(非表示タブ等)で読み込みが始まらなくならないよう、
  // 150msのタイムアウトと早い方で進める。
  await Promise.race([
    new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    new Promise<void>(resolve => setTimeout(resolve, 150)),
  ]);
  try {
    return await fn();
  } finally {
    hideLoadingOverlay();
  }
}
(window as any).showLoadingOverlay = showLoadingOverlay;
(window as any).hideLoadingOverlay = hideLoadingOverlay;
(window as any).withLoadingOverlay = withLoadingOverlay;
(window as any).isLoadingOverlayVisible = isLoadingOverlayVisible;

const settingsModal = document.getElementById('audio-settings-modal');
// 2026/12/25修正(周AA): タイトルの「設定」だけ共通処理を通らず、前回閉じた
// ときのタブ・折りたたみ・フォーカス・セーブ表示がそのまま残っていた
// (740x300でスクロール必須のまま開く等)。島メニューと同じ
// gfxOpenSettings/gfxCloseSettings を通す。後読みがまだの間だけ従来表示。
settingsBtn?.addEventListener('click', () => {
  if (typeof (window as any).gfxOpenSettings === 'function') (window as any).gfxOpenSettings();
  else { settingsModal?.classList.add('show'); settingsModal?.setAttribute('aria-hidden', 'false'); }
});
document.getElementById('btn-audio-settings-close')?.addEventListener('click', () => {
  if (typeof (window as any).gfxCloseSettings === 'function') (window as any).gfxCloseSettings();
  else { settingsModal?.classList.remove('show'); settingsModal?.setAttribute('aria-hidden', 'true'); }
  if (titleScreenOpen) refreshTitleSaveButtons();
});

/* ---------------------------------------------------------
   タップしてスタート → メニュー (2026/12/06 追加・タイトル作り込み)
   商業ゲームのタイトル画面をお手本に、表示直後はロゴと
   「タップしてスタート」だけを見せ、タップ/キーでメニューを開く。
   既存の入口(つづきから/はじめから/設定)とキーボード操作はそのまま。
--------------------------------------------------------- */
let titleMenuOpen = false;
// メニューを開く前はボタンへキーボードフォーカスが入らないようにする
document.querySelectorAll<HTMLButtonElement>('#title-menu .title-btn').forEach(b => { b.tabIndex = -1; });

/**
 * セーブの有無でタイトルメニューを出し分ける (2026/12/08 ユーザー指定)。
 * セーブが無い初回は「はじめから」だけ(「つづきから」は非表示)。
 * セーブがある場合は「つづきから」を主(大きく)、「はじめから」を副(小さく控えめ)にする。
 */
function refreshTitleSaveButtons(): boolean {
  const hasSave = typeof hasSaveData === 'function' && hasSaveData();
  if (btnTitleContinue) {
    btnTitleContinue.hidden = !hasSave;
    btnTitleContinue.disabled = !hasSave;
    btnTitleContinue.tabIndex = hasSave && titleMenuOpen ? 0 : -1;
    btnTitleContinue.classList.toggle('title-btn-primary', hasSave);
    btnTitleContinue.classList.toggle('title-btn-secondary', !hasSave);
  }
  if (btnTitleNew) {
    btnTitleNew.classList.toggle('title-btn-primary', !hasSave);
    btnTitleNew.classList.toggle('title-btn-secondary', hasSave);
    btnTitleNew.classList.toggle('title-btn-sub', hasSave);
  }
  return hasSave;
}
refreshTitleSaveButtons();
// 2026/12/09 追加: ファイル読み込み(save.ts)成功時にタイトル側からも呼べるよう公開する
(window as any).refreshTitleSaveButtons = refreshTitleSaveButtons;
// 右上入口(お知らせ等)は「タップしてスタート」の前から押せるよう、配線とバッジ取得を先に始める
try {
  if ((window as any).OnlineHub) (window as any).OnlineHub.wireMenuButton();
} catch (err) { /* noop */ }
function openTitleMenu() {
  if (!titleScreenOpen || titleMenuOpen) return;
  titleMenuOpen = true;
  // 「タップしてスタート」の操作で常時全画面を始める(2026/12/08 ユーザー指示)
  armGameFullscreen();
  // 2026/12/08 追加(フェーズ3): タイトルメニューを開いた時点でクラウドセーブを初期化する
  try {
    const cs = (window as any).CloudSave;
    if (cs) { cs.wireSettings(); void cs.init(); }
    if ((window as any).OnlineHub) (window as any).OnlineHub.wireMenuButton();
  } catch (err) { /* noop */ }
  titleScreenEl?.classList.add('title-menu-open');
  // セーブの出し分けを最新化し、表示中のボタンだけフォーカス可能にする
  const hasSave = refreshTitleSaveButtons();
  document.querySelectorAll<HTMLButtonElement>('#title-menu .title-btn').forEach(b => {
    b.tabIndex = (!b.hidden && !b.disabled) ? 0 : -1;
  });
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
  // キーボード派のために、開いたら主ボタン(セーブあり=つづきから / なし=はじめから)へフォーカスを移す
  const first = hasSave ? btnTitleContinue : btnTitleNew;
  first?.focus();
}
const titleTapStartEl = document.getElementById('title-tap-start');
titleTapStartEl?.addEventListener('click', openTitleMenu);
titleTapStartEl?.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTitleMenu(); }
});
// 画面のどこをタップしてもメニューを開く(ボタン類の操作は除く)
titleScreenEl?.addEventListener('pointerdown', (e: PointerEvent) => {
  if (titleMenuOpen) return;
  const target = e.target as HTMLElement | null;
  if (target && target.closest('button, .modal-overlay')) return;
  openTitleMenu();
});
document.addEventListener('keydown', (e: KeyboardEvent) => {
  if (!titleScreenOpen || titleMenuOpen) return;
  if (window.confirmDialogOpen) return;
  // 2026/12/24修正(周D): 会話が手前にある間は後ろのタイトルを開かない
  if ((window as any).dialogueOpen) return;
  if (document.querySelector('.modal-overlay.show, .modal-overlay[aria-hidden="false"]')) return;
  if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    openTitleMenu();
  }
});

/* ---------------------------------------------------------
   タイトル下部の読み込みステータス (2026/12/06 追加・タイトル作り込み)
   後読みスクリプトの実進捗を「ゲームのデータを読み込んでいます 68%」と
   表示し、そろったら「準備ができました！」を出して消える。
--------------------------------------------------------- */
const titleLoadStatusEl = document.getElementById('title-load-status');
let titleLoadStatusTimer: number | null = null;
// loop32島: 「準備ができました！」の消去予約。縦持ち・タブ非表示で
// 1500msを消費したり、閉じて開き直した新しい表示を古い予約が
// 早く消したりしないよう、保留タイマー＋取消可能にする(1500ms不変)
let titleLoadStatusHideCancel: (() => void) | null = null;
function cancelTitleLoadStatusHide(): void {
  if (titleLoadStatusHideCancel) { titleLoadStatusHideCancel(); titleLoadStatusHideCancel = null; }
}
function updateTitleLoadStatus() {
  if (!titleLoadStatusEl) return;
  const w = window as any;
  const progress = (typeof w.getGameScriptLoadProgress === 'function') ? w.getGameScriptLoadProgress() : null;
  const fullyLoaded = typeof w.isGameFullyLoaded === 'function' && w.isGameFullyLoaded();
  if (fullyLoaded || (progress && progress.percent >= 100)) {
    titleLoadStatusEl.textContent = '準備ができました！';
    if (titleLoadStatusTimer !== null) { clearInterval(titleLoadStatusTimer); titleLoadStatusTimer = null; }
    if (!titleLoadStatusHideCancel) {
      const hide = () => {
        titleLoadStatusHideCancel = null;
        titleLoadStatusEl.classList.add('title-load-done');
      };
      const scheduleHeld = (window as any).scheduleHeldTimeout as
        ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
      if (typeof scheduleHeld === 'function') {
        const handle = scheduleHeld(hide, 1500);
        titleLoadStatusHideCancel = () => handle.cancel();
      } else {
        const id = window.setTimeout(hide, 1500);
        titleLoadStatusHideCancel = () => window.clearTimeout(id);
      }
    }
    return;
  }
  if (progress) {
    titleLoadStatusEl.textContent = `ゲームのデータを読み込んでいます ${progress.percent}%`;
  }
}
if (titleLoadStatusEl) {
  updateTitleLoadStatus();
  titleLoadStatusTimer = window.setInterval(updateTitleLoadStatus, 200);
}

// 2026/11/11 追加: タイトル画面を ↑↓ で選び Enter で決められるようにする(ゲームらしい操作感)。
// モーダル(設定・見た目選択・確認ダイアログ)が開いている間は何もしない。
document.addEventListener('keydown', (e: KeyboardEvent) => {
  if (!titleScreenOpen || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  // 2026/12/06 追加(タイトル作り込み): メニューが開く前の矢印キーは「メニューを開く」側で処理する
  if (!titleMenuOpen) return;
  if (window.confirmDialogOpen) return;
  // 2026/12/24修正(周D): 会話選択肢の矢印操作で後ろのタイトル選択を動かさない
  if ((window as any).dialogueOpen) return;
  if (document.querySelector('.modal-overlay.show, .modal-overlay[aria-hidden="false"]')) return;
  // 非表示(セーブなし時の「つづきから」)には止まらない
  const items = Array.from(document.querySelectorAll<HTMLButtonElement>('#title-menu .title-btn')).filter(b => !b.disabled && !b.hidden);
  if (!items.length) return;
  const cur = items.indexOf(document.activeElement as HTMLButtonElement);
  const next = cur < 0 ? (e.key === 'ArrowDown' ? 0 : items.length - 1)
    : (cur + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
  e.preventDefault();
  items[next]!.focus();
  if (typeof SFX !== 'undefined' && typeof SFX.select === 'function') SFX.select();
});

function refreshTitleTip() {
  if (!titleTipEl || typeof getLoadingTip !== 'function') return;
  const tip = getLoadingTip();
  if (!tip) return;
  titleTipEl.textContent = `豆知識： ${tip.title} — ${tip.content}`;
}

if (typeof playBgm === 'function') playBgm(BGM_PATHS.title);
refreshTitleTip();

// 2026/12/04 追加(BGM監査): 起動直後の playBgm は、ブラウザの自動再生ポリシーで
// ブロックされることがある(特にスマホ)。その場合タイトル画面が無音のままになるため、
// 最初のユーザー操作(タップ/キー)のタイミングで、タイトル表示中かつBGMが止まっている
// ときだけ鳴らし直す。タイトルを閉じた後は一切関与しない(戦闘中の静寂演出などを邪魔しない)。
const retryTitleBgmOnFirstGesture = () => {
  window.removeEventListener('pointerdown', retryTitleBgmOnFirstGesture);
  window.removeEventListener('keydown', retryTitleBgmOnFirstGesture);
  if (!titleScreenOpen || typeof playBgm !== 'function') return;
  const el1 = document.getElementById('bgm-player') as HTMLAudioElement | null;
  const el2 = document.getElementById('bgm-player-2') as HTMLAudioElement | null;
  const anyPlaying = (!!el1 && !el1.paused) || (!!el2 && !el2.paused);
  if (!anyPlaying) playBgm(BGM_PATHS.title);
};
window.addEventListener('pointerdown', retryTitleBgmOnFirstGesture);
window.addEventListener('keydown', retryTitleBgmOnFirstGesture);

refreshTitleSaveButtons();

// 2026/10/19 修正: セーブデータが無い初回起動でも、タイトル画面(メニュー・設定・豆知識)を必ず表示する。
// 以前は起動0.7秒後に見た目選択が自動で開き、タイトルを飛ばしていた。
// 初回は「つづきから」が無効になるだけで、「はじめから」を押すと見た目選択→漂着の導入へ進む。

function closeTitleScreen() {
  titleScreenOpen = false;
  // 2026/12/09 追加(フェーズ5追加APIの点検): ゲーム開始時点で、受け取り済み
  // プレゼントの未付与分(セーブが無くてタイトルで付与できなかった分)を付与する。
  try { if ((window as any).OnlineHub) (window as any).OnlineHub.processPendingGrants(); } catch (err) { /* noop */ }
  // 2026/12/06 追加(タイトル作り込み): 読み込みステータスのポーリングを止める
  if (titleLoadStatusTimer !== null) { clearInterval(titleLoadStatusTimer); titleLoadStatusTimer = null; }
  cancelTitleLoadStatusHide(); // loop32島: 開き直し後の表示を古い消去予約で消さない
  if (titleScreenEl) titleScreenEl.style.display = 'none';
  // 2026/08/11 修正: タイトル画面の半透明背景から島メニュー/dpad等が
  // 透けて見えていたバグ対応。ゲーム開始まではbodyにこのクラスを付けて
  // 該当UIを完全に隠す(display:none)。
  document.body.classList.remove('title-screen-active');
}

/**
 * タイトル画面を再表示する (2026/12/09 追加・島メニュー「タイトルに戻る」)。
 * closeTitleScreen の逆操作。セーブの出し分け・読み込み表示・タイトルBGMを
 * そろえ直し、「つづきから」でそのまま島へ戻れる状態にする。
 * タイトルメニューは開いたまま戻す(closeTitleScreen は titleMenuOpen を
 * 落とさないため、通常はそのまま見える)。万一閉じていたら開き直す。
 */
function reopenTitleScreen(): void {
  titleScreenOpen = true;
  titleTransitionStarted = false; // 周AT: タイトルへ戻ったら遷移の再入防止を解く
  if (titleScreenEl) {
    titleScreenEl.style.display = '';
    // loop46島: 島から戻る瞬間にタイトルが二値で出ていたため、
    // モーダルと同じ.18秒フェードで入る(初回起動・表示条件は不変)
    titleScreenEl.classList.remove('title-reopen-fade');
    void titleScreenEl.offsetWidth;
    titleScreenEl.classList.add('title-reopen-fade');
  }
  document.body.classList.add('title-screen-active');
  // 読み込み表示: closeTitleScreen で止めたポーリングを再開し、
  // 読み込み済みなら「準備ができました！」を出してから消える通常の流れに戻す
  if (titleLoadStatusEl) {
    cancelTitleLoadStatusHide(); // loop32島: 前回表示の消去予約を持ち越さない
    titleLoadStatusEl.classList.remove('title-load-done');
    updateTitleLoadStatus();
    if (titleLoadStatusTimer === null) {
      titleLoadStatusTimer = window.setInterval(updateTitleLoadStatus, 200);
    }
  }
  if (!titleMenuOpen) {
    openTitleMenu();
  } else {
    const hasSave = refreshTitleSaveButtons();
    document.querySelectorAll<HTMLButtonElement>('#title-menu .title-btn').forEach(b => {
      b.tabIndex = (!b.hidden && !b.disabled) ? 0 : -1;
    });
    (hasSave ? btnTitleContinue : btnTitleNew)?.focus();
  }
  refreshTitleTip();
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.title);
}

// 2026/12/09 追加: 島メニュー「タイトルに戻る」。誤タップ防止に確認を挟み、
// セーブに成功したときだけタイトルへ移る(失敗したら島に留まって知らせる)。
// 島メニューは島でしか開けないため、戦闘中・航行中の遷移はここでは扱わない。
document.getElementById('btn-return-title')?.addEventListener('click', () => {
  if (titleScreenOpen) return;
  if (typeof openConfirmDialog !== 'function') return;
  openConfirmDialog({
    message: 'セーブしてタイトルに戻りますか？',
    yesLabel: 'タイトルに戻る',
    noLabel: 'やめる',
    initialFocus: 'no',
    keyboardFollowsFocus: true,
    onYes: () => {
      const saved = typeof saveGame === 'function' ? saveGame(false) : false;
      if (!saved) {
        if (typeof showToast === 'function') showToast('セーブできませんでした。タイトルに戻るのをやめました。');
        return;
      }
      // メニューパネルと開いているモーダル・デコモードを残さない
      document.getElementById('island-menu-dropdown-panel')?.classList.remove('open');
      document.getElementById('btn-island-menu-toggle')?.classList.remove('open');
      try { if (typeof (window as any).setDecorationMode === 'function') (window as any).setDecorationMode(false); } catch (err) { /* noop */ }
      try { if (typeof (window as any).closeAllVisibleOverlays === 'function') (window as any).closeAllVisibleOverlays(); } catch (err) { /* noop */ }
      reopenTitleScreen();
    },
  });
});

/* ---------------------------------------------------------
   後読みスクリプトの関所 (2026/12/04 追加)
   src/main.ts はタイトルを早く出すため、legacyScripts の後半(戦闘・対戦・
   画質設定・見た目選択)をバックグラウンドで読み込む。島へ入る操作
   (つづきから/はじめから/エラー復帰)は、それらが全部そろってからでないと
   未ロードの機能を呼んで壊れる。そろっていれば true を返して即続行し、
   まだなら遷移ローディングを出して、そろった時点で onReady を呼び直す
   (false を返す)。読み込み自体が失敗していたらトーストで知らせて進ませない。
   入口(src/main.ts)が無い環境(単体テスト等)では従来どおり即続行する。
--------------------------------------------------------- */
let fullGameScriptsWaitPending = false;
// 2026/12/25修正(周AT): タイトル遷移の再入防止。従来は「つづきから」の
// 読み込み中・「はじめから」の確認/見た目選択中に、キーボードで後ろの
// もう一方のボタンを押せてしまい、島へ入った後にセーブ消去と見た目選択が
// 重なる等の状態遷移の競合が起き得た。遷移が始まったらタイトルへ
// 戻るまで両ボタンを止める(読み込み失敗でタイトルに留まる場合は解く)。
let titleTransitionStarted = false;
function titleTransitionBlocked(): boolean {
  return !titleScreenOpen || titleTransitionStarted || fullGameScriptsWaitPending
    || isLoadingOverlayVisible() || !!window.confirmDialogOpen
    || !!document.getElementById('appearance-modal')?.classList.contains('show');
}
function waitForFullGameScripts(onReady: () => void): boolean {
  const w = window as any;
  if (typeof w.isGameFullyLoaded !== 'function' || w.isGameFullyLoaded()) return true;
  if (fullGameScriptsWaitPending) return false;
  fullGameScriptsWaitPending = true;
  if (typeof w.showTransitionLoading === 'function') w.showTransitionLoading('start');
  const finishWait = () => {
    fullGameScriptsWaitPending = false;
    if (typeof w.hideTransitionLoading === 'function') w.hideTransitionLoading();
  };
  w.gameFullyLoaded.then(
    () => { finishWait(); onReady(); },
    () => {
      finishWait();
      if (typeof showToast === 'function') showToast('読み込みに失敗した部分があります。ページを再読み込みしてください。');
    },
  );
  return false;
}

/** 「はじめから」確定後の実際の処理(確認ダイアログが無い/はいを押した後に呼ぶ) */
function startNewGameConfirmed(): void {
  if (titleTransitionStarted) return; // 周AT: 二重確定で見た目選択を作り直さない
  // 見た目選択(appearance-chooser.ts)は後読み。そろうまで関所で待つ。
  if (!waitForFullGameScripts(startNewGameConfirmed)) return;
  titleTransitionStarted = true;
  // 2026/12/09: セーブ消去と見た目選択の開始は軽い処理なので同期実行する。
  // 重い導入開始は見た目選択の完了時(appearance-chooser側)の読み込み表示で覆う。
  if (typeof deleteSave === 'function') deleteSave();
  // ストーリーの既読フラグもリセット。bossBalance20261211 は「既存セーブの仲間へ
  // 基礎値の差分を一度だけ加算する移行」(save.ts) の実施済み印で、新規セーブの
  // 仲間は新しい基礎値で捕獲されるため、最初から実施済みにしておく
  // (無いと初回リロードで差分が二重に加算されてしまう。2026/12/12 点検で検出)。
  if (typeof storyFlags !== 'undefined') storyFlags = { bossBalance20261211: true };
  window.storyFlags = storyFlags; // 2026/09/01 追加: window側の再同期漏れ対策(save.tsのロード処理と同じ理由)
  // 2026/12/25修正(周AT): 前の冒険の島チュートリアル実習ツアーはメモリ上に
  // 残るため、タイトルへ戻って「はじめから」すると、タケオの説明前から
  // 実習の道しるべ・港のお絵かき・出発制限が新しい冒険へ漏れていた。
  if (typeof (window as any).resetIslandTutorialTour === 'function') (window as any).resetIslandTutorialTour();
  // 2026/12/26修正(周DB): 前の冒険の実習・案内状態は deleteSave の
  // 共通入口(resetTransientStateForSaveReplacement)で畳まれる。
  // やること帳バッジだけは、共通入口が storyFlags 差し替え前に数えるため、
  // 差し替え後の新しい冒険の状態でもう一度数え直す。
  if (typeof (window as any).resetTodoBookForSaveRestore === 'function') (window as any).resetTodoBookForSaveRestore();
  openAppearanceChooser(() => {
    // 2026/12/14 追加(セーブ最終点検): 見た目選択が終わったので保存の抑制を解く
    // (選択中に閉じたらセーブ無しのまま。deleteSave が抑制を立てている)
    (window as any).__kuutabiSuppressSaveUntilNewGameStarts = false;
    closeTitleScreen();
  // 2026/08/02 修正: 以前は島のフルUIが先に表示されてから会話が後からかぶる順序になっており、
  // 「なぜもう島にいるのか」の文脈がないまま拠点画面を見せてしまっていた。
  // 漂着カットシーン(黒画面→嵐→パン→会話→UIフェードイン)を経由するように変更。
  if (typeof playArrivalCutscene === 'function') {
    playArrivalCutscene();
  } else if (typeof openIslandOverlay === 'function') {
    openIslandOverlay();
    if (typeof showDialogue === 'function' && STORY.opening) {
      setTimeout(() => showDialogue(STORY.opening), 400);
    }
    }
  });
}

/**
 * 今のセーブの進行を、消えるものが分かる形で短く表す(安全に読める範囲だけ)。
 * 読めない場合は空文字を返し、呼び出し側は汎用の警告文にする。
 */
function describeCurrentSaveProgress(): string {
  // 2026/12/25修正(周AT): 本体が無い・壊れている場合でも、控え
  // (_backup/_conflictBackup)だけ残っていれば「つづきから」が出て、
  // 「はじめから」では控えも一緒に消える。従来は本体しか読まず、
  // 控えの進行が警告に出ないまま消えていた。本体→控えの順に、
  // 進行が読めた最初のものを出す(消える範囲は従来どおり)。
  for (const key of [SAVE_KEY, `${SAVE_KEY}_backup`, `${SAVE_KEY}_conflictBackup`]) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const data = JSON.parse(raw.replace(/^\uFEFF/, ''));
      if (!data || typeof data !== 'object') continue;
      const parts: string[] = [];
      const stages = Array.isArray(data.stages) ? data.stages : [];
      let highestUnlocked = 0;
      for (const s of stages) {
        if (s && s.unlocked && typeof s.no === 'number' && s.no > highestUnlocked) highestUnlocked = s.no;
      }
      if (highestUnlocked > 1) {
        const defs: any[] = (window as any).STAGES || [];
        const def = defs.find((s: any) => s.no === highestUnlocked);
        parts.push(def && def.name ? `ステージ${highestUnlocked}「${def.name}」まで進んだ記録` : `ステージ${highestUnlocked}まで進んだ記録`);
      } else if (highestUnlocked === 1) {
        parts.push('はじめたばかりの記録');
      }
      const partyCount = Array.isArray(data.party) ? data.party.length : 0;
      const boxCount = Array.isArray(data.box) ? data.box.length : 0;
      if (partyCount + boxCount > 0) parts.push(`仲間${partyCount + boxCount}人`);
      if (parts.length > 0) return parts.join('・');
    } catch (err) {
      continue; // 読めないものは次の控えへ
    }
  }
  return '';
}

if (btnTitleNew) {
  btnTitleNew.addEventListener('click', () => {
    if (titleTransitionBlocked()) return; // 周AT: 遷移・確認・見た目選択中は受け付けない
    if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
    const needsConfirm = typeof hasSaveData === 'function' && hasSaveData();
    // 2026/09/10 修正: セーブデータ削除という取り返しのつかない操作の確認だけが
    // ブラウザ標準のconfirm()のままで、ゲーム内の統一ConfirmDialogと見た目が
    // 食い違って唐突に見えていたバグ対応。汎用ConfirmDialogに乗せ替えた。
    if (!needsConfirm) {
      startNewGameConfirmed();
      return;
    }
    // 2026/12/08 追加(誤タップ防止): 消える進行を明記し、安全側の「やめる」に
    // 初期フォーカスを置く。キーボード決定もフォーカス側に従わせる。
    const progress = describeCurrentSaveProgress();
    const cloudNote = (() => {
      try {
        const cs = (window as any).CloudSave;
        return cs && typeof cs.isReady === 'function' && cs.isReady()
          ? '\n保存された続きも、新しい冒険の記録に変わります。'
          : '';
      } catch (err) { return ''; }
    })();
    openConfirmDialog({
      message: progress
        ? `今の記録（${progress}）が消えて、はじめからになります。${cloudNote}\n本当にはじめから遊びますか？`
        : `セーブデータを けして、はじめから あそびますか？${cloudNote}`,
      yesLabel: 'はじめから',
      noLabel:  'やめる',
      initialFocus: 'no',
      keyboardFollowsFocus: true,
      // 2026/12/13 ユーザー要望: うっかり消さないよう、確認をもう1回はさむ。
      // 2回とも「はじめから」を選んで初めて旧セーブを消して選択画面へ進む。
      onYes: () => {
        openConfirmDialog({
          message: progress
            ? `本当に消しますか？\n今の記録（${progress}）は、元に戻せません。`
            : '本当に消しますか？\n今の記録は、元に戻せません。',
          yesLabel: '消してはじめから',
          noLabel: 'やめる',
          initialFocus: 'no',
          keyboardFollowsFocus: true,
          onYes: () => startNewGameConfirmed(),
          onNo: () => { btnTitleNew.focus(); },
        });
      },
      onNo: () => { btnTitleNew.focus(); },
    });
  });
}

/** 「つづきから」の実際の処理(関所を通った後に呼ぶ) */
function startContinueGame(): void {
  titleTransitionStarted = true; // 周AT: 島へ入る遷移中は「はじめから」を止める
  // 2026/12/03 修正(バグ修正の弾・S1): loadGame() が false を返したら島に入らない。
  // 壊れたセーブで真っさらな島に入ると、次のセーブで壊れたセーブとバックアップを
  // 上書きしてしまう。バックアップからの復元を案内して、タイトル画面に留まる。
  if (typeof loadGame === 'function') {
    const loaded = loadGame(false);
    if (!loaded) {
      // 2026/12/10 追加(旧クライアントのバージョンずれ対策): 未来版セーブは
      // バックアップ復元の案内へ回さず、更新案内を出す(tryRestoreSaveBackup
      // 側でも同じ分岐を持つが、無い場合の文言もそろえる)。
      if (typeof (window as any).isFutureSaveLoadFailed === 'function' && (window as any).isFutureSaveLoadFailed()) {
        if (typeof (window as any).showFutureSaveMessage === 'function') (window as any).showFutureSaveMessage();
        else if (typeof showToast === 'function') showToast('新しいバージョンのセーブです。ゲームを更新してください');
      } else if (typeof window.tryRestoreSaveBackup === 'function') window.tryRestoreSaveBackup();
      else if (typeof showToast === 'function') showToast('セーブデータを よめませんでした……');
      titleTransitionStarted = false; // 周AT: タイトルに留まる場合は選び直せるようにする
      return;
    }
  }
  // 2026/12/26修正(周DC): タイトルへ戻る前に残っていた保留状態(釣りの待ち・
  // お絵かき生成待ち・回廊/店の保留など)を、読み直した冒険へ持ち込まない。
  // 復元(restoreSaveContent)・はじめから(deleteSave)と同じ畳み処理を通す。
  if (typeof (window as any).resetTransientStateForSaveReplacement === 'function') {
    (window as any).resetTransientStateForSaveReplacement();
  }
  closeTitleScreen();
  if (typeof openIslandOverlay === 'function') openIslandOverlay();
}

if (btnTitleContinue) {
  btnTitleContinue.addEventListener('click', () => {
    if (btnTitleContinue.disabled || titleTransitionBlocked()) return; // 周AT
    if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
    const runContinue = () => {
      void withLoadingOverlay('読み込み中……', async () => {
        startContinueGame();
        // 島が表示された直後の1フレームまで表示を続ける
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      });
    };
    // 島の先(ステージ・戦闘)は後読み分に依存する。そろうまで関所で待つ。
    if (!waitForFullGameScripts(runContinue)) return;
    runContinue();
  });
}

/* ---------------------------------------------------------
   エラーバウンダリ (2026/10/22 追加)
   ゲーム中に未処理の例外が発生した場合、画面を止めずに
   「島に戻りますか？」のリカバリUIを表示する。
   同じページでは最初の1回だけ表示し、連鎖エラーで
   何度もダイアログが出ないようにする。
--------------------------------------------------------- */
{
  let errorRecoveryShown = false;
  function showErrorRecovery(errorInfo: string): void {
    if (errorRecoveryShown) return;
    errorRecoveryShown = true;
    console.error('[エラーバウンダリ]', errorInfo);

    // オーバーレイを動的に生成(HTMLに依存しない)
    const overlay = document.createElement('div');
    overlay.id = 'error-recovery-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:999999;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;';
    overlay.innerHTML = `<div style="background:#2a1f33;border:3px solid #ff6b6b;border-radius:14px;padding:24px;max-width:min(88vw,420px);color:#fff;text-align:center;font-family:sans-serif;">
      <h2 style="margin:0 0 12px;font-size:1.2em;">⚠️ エラーが発生しました</h2>
      <p style="margin:0 0 8px;font-size:.85em;color:#ccc;">ゲームを続けられなくなった可能性があります。</p>
      <p style="margin:0 0 16px;font-size:.75em;color:#999;word-break:break-all;max-height:80px;overflow:auto;">${
        errorInfo.replace(/</g, '&lt;').replace(/>/g, '&gt;').slice(0, 300)
      }</p>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        <button id="err-goto-island" style="background:var(--green,#4caf50);color:#fff;border:none;border-radius:8px;padding:10px 20px;font-size:1em;cursor:pointer;">🏝️ 島に戻る</button>
        <button id="err-reload" style="background:#666;color:#fff;border:none;border-radius:8px;padding:10px 20px;font-size:1em;cursor:pointer;">🔄 リロード</button>
        <button id="err-dismiss" style="background:transparent;color:#999;border:1px solid #666;border-radius:8px;padding:10px 20px;font-size:.9em;cursor:pointer;">このまま続ける</button>
      </div>
    </div>`;
    document.body.appendChild(overlay);

    overlay.querySelector('#err-goto-island')?.addEventListener('click', () => {
      const goIsland = () => {
        overlay.remove();
        errorRecoveryShown = false;
        try {
          if (typeof saveGame === 'function') saveGame(false);
          if (typeof openIslandOverlay === 'function') openIslandOverlay();
        } catch { location.reload(); }
      };
      // 2026/12/04 追加(後読み分割): タイトル表示中のエラー復帰でも、後読み分が
      // そろうまでは島へ入らない(関所)。そろったら goIsland を呼び直す。
      if (!waitForFullGameScripts(goIsland)) return;
      goIsland();
    });
    overlay.querySelector('#err-reload')?.addEventListener('click', () => {
      try { if (typeof saveGame === 'function') saveGame(false); } catch { /* 保存できなくても続行 */ }
      location.reload();
    });
    overlay.querySelector('#err-dismiss')?.addEventListener('click', () => {
      overlay.remove();
      errorRecoveryShown = false;
    });
  }

  window.addEventListener('error', (e) => {
    // リソース読み込みエラー(img/audio/scriptの404等)は無視し、実行時エラーだけ拾う
    if (e.target && e.target !== window) return;
    // 2026/10/23 追加: 「ResizeObserver loop …」はブラウザが画面の大きさの変化を通知しきれなかった時に出す無害な通知で、
    // ゲームの不具合ではない(Chrome等で表示が変わった瞬間に出ることがある)。エラー画面を出すと遊びを止めてしまうので無視する。
    if (/ResizeObserver loop/i.test(e.message || '')) return;
    showErrorRecovery(e.message || String(e.error));
  });
  window.addEventListener('unhandledrejection', (e) => {
    showErrorRecovery(String(e.reason));
  });
}

/* ---------------------------------------------------------
   起動
--------------------------------------------------------- */
// 2026/10/16 追加: 保存してある画質設定(解像度・影・ブルーム)を、フィールド/島/戦闘の描画へ反映する。
// 3つの描画とフィールドの太陽(sun)が出来た後でないと反映できないので、起動の直前のここで1回呼ぶ。
if (typeof window.applyGraphicsSettings === 'function') window.applyGraphicsSettings();
// 2026/12/05 追加: 初期表示が縦画面のときも、リサイズを待たずにFOV補正を効かせる
// (graphics-settings.ts は後読みのため、カメラ生成時点では補正関数が無いことがある)
if (typeof window.getPortraitFov === 'function') {
  camera.fov = window.getPortraitFov(FIELD_CAMERA_BASE_FOV, camera.aspect);
  camera.updateProjectionMatrix();
}
animate();
