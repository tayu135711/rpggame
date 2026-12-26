/* =========================================================
   appearance-chooser.ts — 主人公の見た目選択 (2026/10/19 全面刷新)

   これまでは「文字と絵文字のカード」だけで、選ぶとどんな見た目になるのか分からなかった。
   ・左: 選んだ見た目の3Dプレビュー(ゆっくり左右に振り向き、まばたきもする)
   ・右: ① 男の子/女の子  ② かみがた・かざり(3種類。それぞれ実際のモデルの絵つき)
   選ぶたびにフィールド/島のモデルにも反映する(従来どおり refreshPlayerFieldModel)。
   保存値は TRAINER.appearance / TRAINER.gender (save.ts)。旧セーブは ショート・男の子。

   依存: models-trainer.ts(buildTrainerModel) / party.ts(TRAINER, getPortraitIconUrl) / audio.ts(SFX)
   呼び出し元: main.ts の startNewGameConfirmed (「はじめから」)。
========================================================= */

/* <pure> */
type TrainerAppearance = 'short' | 'cap' | 'ribbon';
type TrainerGender = 'boy' | 'girl';

interface AppearanceGenderDef { id: TrainerGender; label: string; mark: string; color: string; }
interface AppearanceStyleDef { id: TrainerAppearance; title: Record<TrainerGender, string>; desc: Record<TrainerGender, string>; }

const APPEARANCE_GENDERS: AppearanceGenderDef[] = [
  { id: 'boy',  label: 'おとこのこ', mark: '♂', color: '#4b86d9' },
  { id: 'girl', label: 'おんなのこ', mark: '♀', color: '#d9638f' },
];

const APPEARANCE_STYLES: AppearanceStyleDef[] = [
  { id: 'short',
    title: { boy: 'すっきりショート', girl: 'ふんわりボブ' },
    desc:  { boy: '帽子なしで、顔がよく見える', girl: 'ゆれる髪で、顔がよく見える' } },
  { id: 'cap',
    title: { boy: 'スポーティキャップ', girl: 'スポーティキャップ' },
    desc:  { boy: '元気いっぱいの赤いキャップ', girl: '元気いっぱいの赤いキャップ' } },
  { id: 'ribbon',
    title: { boy: 'パープルリボン', girl: 'パープルリボン' },
    desc:  { boy: '耳元のリボンで少しおしゃれに', girl: '耳元のリボンで少しおしゃれに' } },
];

/** 保存値・不正値を必ず有効な値に直す(旧セーブ・壊れたセーブは ショート/男の子) */
function sanitizeTrainerGender(v: unknown): TrainerGender { return v === 'girl' ? 'girl' : 'boy'; }
function sanitizeTrainerAppearance(v: unknown): TrainerAppearance { return v === 'cap' || v === 'ribbon' ? v : 'short'; }

function appearanceStyleDef(id: unknown): AppearanceStyleDef {
  const key = sanitizeTrainerAppearance(id);
  return APPEARANCE_STYLES.find(s => s.id === key) || APPEARANCE_STYLES[0]!;
}
function appearanceGenderDef(id: unknown): AppearanceGenderDef {
  const key = sanitizeTrainerGender(id);
  return APPEARANCE_GENDERS.find(g => g.id === key) || APPEARANCE_GENDERS[0]!;
}
/** プレビューの下に出す名前(例: 「おんなのこ / ふんわりボブ」) */
function appearancePreviewName(gender: unknown, appearance: unknown): string {
  const g = appearanceGenderDef(gender);
  return `${g.label} / ${appearanceStyleDef(appearance).title[g.id]}`;
}
/** サムネイル画像のキャッシュキー(見た目の組み合わせごとに1枚) */
function appearanceThumbKey(gender: unknown, appearance: unknown): string {
  return `appearance-${sanitizeTrainerGender(gender)}-${sanitizeTrainerAppearance(appearance)}`;
}
/** 矢印キーで隣の選択肢へ移る(端で止まらずに反対側へ回る) */
function appearanceStepIndex(current: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return ((current + delta) % count + count) % count;
}
/* </pure> */

/* ---------------------------------------------------------
   3Dプレビュー (専用の小さなレンダラ。モーダルを閉じたら破棄する)
--------------------------------------------------------- */
interface AppearancePreviewState {
  renderer: any; scene: any; camera: any; model: any;
  canvas: HTMLCanvasElement; raf: number; startedAt: number; reduced: boolean;
  baseY: number; nextBlinkAt: number; blinkUntil: number;
  // 2026/12/16 修正(モーション点検ループ14): 振り向き・上下動・共通表示の
  // 位相は実時間ではなくクランプ済みdt積算の仮想時計で進める。タブ復帰時に
  // 向きや呼吸位相が跳ばないようにする(周期・振幅は不変)。
  virtualMs: number; startedVirtualMs: number; lastNowMs: number;
}
let appearancePreview: AppearancePreviewState | null = null;
// 開始rAFの世代トークンとID。モーダルを閉じた直後・形態切替で画面を作り直した
// 直後に古い開始予約が発火すると、閉じた画面のプレビューが裏で動き続けていた。
let appearancePreviewStartGeneration = 0;
let appearancePreviewStartRaf = 0;
let appearancePendingDone: (() => void) | null = null;
// 2026/12/26修正(周DS): 着せ替えを畳むたびに進める世代。非同期の
// テクスチャ読み込み完了が、畳んだ後の冒険へモデル作り直しを
// 持ち込まないようにする(確定して閉じた場合は進めないため、
// 確定直後の反映は従来どおり行われる)。
let appearanceChooserGeneration = 0;
let appearanceResizeHandler: (() => void) | null = null;
/** 3Dモデルの主人公の選択画面(openBlockySkinChooser)のあいだだけ、選んでいる見た目(a〜r)が入る。null なら従来の選択画面 */
let appearancePreviewSkin: string | null = null;
/** すがたのプレビュー用 (2026/12/05 追加)。モンスター形態のあいだはそのキャラ本人のモデルをプレビューする */
let appearancePreviewForm: string = 'human';

function appearanceBuildModel(appearance: TrainerAppearance, gender: TrainerGender): any {
  // 2026/12/06 作り直し: モンスター形態は色ちがいが無いので、本人の姿をそのままプレビューする
  const monsterBuilders: Record<string, (() => any) | undefined> = {
    slime: typeof window.buildSlimeHeroModel === 'function' ? () => window.buildSlimeHeroModel({}) : undefined,
    golem: typeof window.buildGolemHeroModel === 'function' ? () => window.buildGolemHeroModel({}) : undefined,
    ghost: typeof window.buildGhostHeroModel === 'function' ? () => window.buildGhostHeroModel({}) : undefined,
  };
  const monsterBuilder = monsterBuilders[appearancePreviewForm];
  if (monsterBuilder) {
    const monster = monsterBuilder();
    if (monster) {
      if (typeof window.enhanceCharacterModel === 'function') {
        window.enhanceCharacterModel(monster, { outlineColor: 0x2a2040, accentColor: 0x86c9ff, accentIntensity: 0.3 });
      }
      return monster;
    }
  }
  const blocky = (appearancePreviewSkin && typeof window.buildBlockyHeroModel === 'function')
    ? window.buildBlockyHeroModel({ skin: appearancePreviewSkin }) : null;
  const model = blocky ?? buildTrainerModel({ clothed: true, appearance, gender });
  // ゲーム中の主人公と同じ仕上げ(輪郭線・アクセント光)をかける
  if (typeof window.enhanceCharacterModel === 'function') {
    window.enhanceCharacterModel(model, { outlineColor: 0x2a2040, accentColor: 0x86c9ff, accentIntensity: 0.3 });
  }
  return model;
}

function appearanceDisposeModel(model: any): void {
  if (!model) return;
  // 2026/12/16 修正(モーション点検ループ40): material.dispose() は
  // テクスチャを解放しない。桜餅の粒感(bumpMap)は作るたび新規生成
  // されるため、見た目を切り替えるたびプレビュー用コンテキストに
  // GPUテクスチャが残っていた。形状・素材・テクスチャを集めてから
  // 破棄する(共有テクスチャは画像が残り次回描画で再アップロードされる)
  const geometries = new Set<any>();
  const materials = new Set<any>();
  const textures = new Set<any>();
  model.traverse((o: any) => {
    if (o.geometry) geometries.add(o.geometry);
    if (!o.material) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => {
      if (!m) return;
      materials.add(m);
      Object.values(m).forEach((value: any) => {
        if (value && value.isTexture) textures.add(value);
      });
    });
  });
  geometries.forEach((geometry: any) => geometry.dispose?.());
  textures.forEach((texture: any) => texture.dispose?.());
  materials.forEach((material: any) => material.dispose?.());
}

function appearanceFrameCamera(st: AppearancePreviewState): void {
  const box = new THREE.Box3().setFromObject(st.model);
  const size = new THREE.Vector3(); box.getSize(size);
  const center = new THREE.Vector3(); box.getCenter(center);
  const fov = st.camera.fov * Math.PI / 180;
  const aspect = Math.max(0.3, st.camera.aspect);
  const distV = (size.y / 2) / Math.tan(fov / 2);
  const distH = (size.x / 2) / (Math.tan(fov / 2) * aspect);
  const dist = Math.max(distV, distH) * 1.2;
  st.camera.position.set(center.x, center.y + size.y * 0.04, center.z + dist);
  st.camera.lookAt(center.x, center.y, center.z);
  st.camera.updateProjectionMatrix();
}

function appearanceResizePreview(): void {
  const st = appearancePreview;
  if (!st) return;
  const host = st.canvas.parentElement;
  const w = Math.max(60, host ? host.clientWidth : 200);
  const h = Math.max(60, host ? host.clientHeight : 240);
  st.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  st.renderer.setSize(w, h, false);
  st.camera.aspect = w / h;
  appearanceFrameCamera(st);
}

function appearanceSetPreviewModel(appearance: TrainerAppearance, gender: TrainerGender): void {
  const st = appearancePreview;
  if (!st) return;
  if (st.model) { st.scene.remove(st.model); appearanceDisposeModel(st.model); }
  st.model = appearanceBuildModel(appearance, gender);
  st.startedAt = performance.now(); // 切替時に横向きのままにならない
  st.startedVirtualMs = st.virtualMs;
  st.baseY = st.model.position.y;
  st.scene.add(st.model);
  appearanceFrameCamera(st);
}

function appearanceTickPreview(now: number): void {
  const st = appearancePreview;
  if (!st) return;
  // 縦持ち中は仮想時計を止める(振り向き・呼吸・まばたきが裏で進まない)
  const frameDtMs = (window as any).isPortraitOrientationBlocked?.()
    ? 0
    : Math.min(100, Math.max(0, now - st.lastNowMs));
  st.lastNowMs = now;
  st.virtualMs += frameDtMs;
  const t = (st.virtualMs - st.startedVirtualMs) / 1000;
  if (st.reduced) {
    st.model.rotation.y = 0.3; // 動きを減らす設定: 少しだけ斜めを向いた静止画
  } else {
    st.model.rotation.y = Math.sin(t * 0.9) * 0.75; // 正面を中心に左右へ振り向く
    st.model.position.y = st.baseY + (0.5 + 0.5 * Math.sin(t * 2.4)) * 0.024; // 基準より下へ沈まない
    if (typeof (window as any).updateCharacterPresentation === 'function') (window as any).updateCharacterPresentation(st.model, st.virtualMs); // 呼吸・まばたき・素材クリップ(仮想時計)
    else if (st.model.userData && st.model.userData.blockyMixer && typeof window.updateBlockyHeroMixer === 'function') window.updateBlockyHeroMixer(st.model, st.virtualMs);
    // まばたきは共通表示(updateCharacterPresentation)に一本化する。自前で閉じても
    // 次フレームに共通表示が開き直し、1フレームだけのまばたきになっていた。
  }
  st.renderer.render(st.scene, st.camera);
  st.raf = requestAnimationFrame(appearanceTickPreview);
}

/** 3Dプレビューを始める。WebGLが使えないなどで失敗したら false(その場合は静止画で代用する) */
function appearanceStartPreview(canvas: HTMLCanvasElement, appearance: TrainerAppearance, gender: TrainerGender): boolean {
  appearanceStopPreview();
  // 2026/12/15 修正(モーション点検): 形態切替では旧プレビューが動いたまま
  // openAppearanceChooser が再入し、呼び出し側は切替前の canvas を捕捉している。
  // appearanceStopPreview() は forceContextLoss した canvas を DOM 上で新しい
  // canvas へ差し替えるため、捕捉済みの旧 canvas に renderer を作ると
  // 画面に出ていない要素へ描画してプレビューが空白になる。停止後に
  // id で取り直し、いま DOM にある canvas へ作る。
  const liveCanvas = (canvas.id && document.getElementById(canvas.id) as HTMLCanvasElement | null) || canvas;
  try {
    const renderer = new THREE.WebGLRenderer({ canvas: liveCanvas, antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    // 2026/12/03 追加(cu): 生きているコンテキストの台帳へ登録(ロスト時の数表示用)。
    if (typeof (window as any).gameRuntime?.registerWebglContext === 'function') (window as any).gameRuntime.registerWebglContext('外見プレビュー', liveCanvas);
    const scene = new THREE.Scene();
    // 振り向いたときに肌が白く飛ばないよう、サムネイル(party.ts のアイコン撮影)より少し弱い光にする
    // (描画は色の変換なしのリニア出力なので、光の合計が1を超えると肌色が白に潰れる)
    scene.add(new THREE.HemisphereLight(0xffffff, 0xffd9ec, 0.78));
    const sun = new THREE.DirectionalLight(0xffffff, 0.34);
    sun.position.set(1.5, 3, 4);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 30);
    const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const now = performance.now();
    appearancePreview = { renderer, scene, camera, model: null, canvas: liveCanvas, raf: 0, startedAt: now, reduced, baseY: 0, nextBlinkAt: now + 1800, blinkUntil: 0, virtualMs: 0, startedVirtualMs: 0, lastNowMs: now };
    appearanceSetPreviewModel(appearance, gender);
    appearanceResizePreview();
    appearancePreview.raf = requestAnimationFrame(appearanceTickPreview);
    appearanceResizeHandler = () => appearanceResizePreview();
    window.addEventListener('resize', appearanceResizeHandler);
    // 呼び出し側は捕捉済みの旧 canvas の display を切り替えるため、
    // 実際に描画する liveCanvas 側の表示もここで確定させる。
    liveCanvas.style.display = 'block';
    return true;
  } catch (e) {
    appearanceStopPreview();
    const fallbackCanvas = (canvas.id && document.getElementById(canvas.id) as HTMLCanvasElement | null) || null;
    if (fallbackCanvas) fallbackCanvas.style.display = 'none';
    return false;
  }
}

/** 表示してから(大きさが決まってから)プレビューを始める予約。
 * 世代トークンで古い予約を無効化し、発火時にもモーダル表示中か確認する。 */
function appearanceSchedulePreviewStart(modal: HTMLElement, startPreview: () => void): void {
  const generation = ++appearancePreviewStartGeneration;
  if (appearancePreviewStartRaf) cancelAnimationFrame(appearancePreviewStartRaf);
  appearancePreviewStartRaf = requestAnimationFrame(() => {
    if (generation !== appearancePreviewStartGeneration) return; // 閉じた/作り直した後の古い予約
    appearancePreviewStartRaf = 0;
    if (!modal.classList.contains('show')) return;
    startPreview();
  });
}

function appearanceStopPreview(): void {
  // 開始予約が残っていれば取り消す(閉じた後にプレビューが始まらないように)
  appearancePreviewStartGeneration++;
  if (appearancePreviewStartRaf) { cancelAnimationFrame(appearancePreviewStartRaf); appearancePreviewStartRaf = 0; }
  if (appearanceResizeHandler) { window.removeEventListener('resize', appearanceResizeHandler); appearanceResizeHandler = null; }
  const st = appearancePreview;
  appearancePreview = null;
  if (!st) return;
  if (st.raf) cancelAnimationFrame(st.raf);
  if (st.model) { st.scene.remove(st.model); appearanceDisposeModel(st.model); }
  try {
    if (typeof (window as any).gameRuntime?.unregisterWebglContext === 'function') (window as any).gameRuntime.unregisterWebglContext(st.canvas);
    st.renderer.dispose(); if (st.renderer.forceContextLoss) st.renderer.forceContextLoss();
  } catch (e) { /* noop */ }
  // 2026/12/03 追加(cu): 2回目以降のオープンでプレビューが真っ黒になる問題の修正。
  // forceContextLoss() した canvas に新しいレンダラーを作ると、仕様上ロストしたままの
  // 同じコンテキストが返って描画が復旧しない(three r128 のコンストラクタは
  // getContext() が null のときしか例外を出さない)。そのため、止めるときに canvas
  // そのものを新しいものに取り替えておく。次回のオープンは getElementById で
  // 新しい canvas を取ってくるので、そのまま新しいコンテキストで描画できる。
  // (冷蔵庫・ジオラマも同じ落とし穴があり、同じ方法で直してある)
  try {
    if (st.canvas && st.canvas.parentElement) {
      const fresh = document.createElement('canvas');
      fresh.id = st.canvas.id;
      fresh.className = st.canvas.className;
      fresh.style.cssText = st.canvas.style.cssText;
      const ariaHidden = st.canvas.getAttribute('aria-hidden');
      if (ariaHidden !== null) fresh.setAttribute('aria-hidden', ariaHidden);
      st.canvas.parentElement.replaceChild(fresh, st.canvas);
    }
  } catch (e) { /* noop */ }
}

/* ---------------------------------------------------------
   サムネイル(カードの絵)。party.ts のアイコン撮影を流用する
--------------------------------------------------------- */
function appearanceThumbUrl(appearance: TrainerAppearance, gender: TrainerGender): string {
  if (typeof getPortraitIconUrl !== 'function') return '';
  return getPortraitIconUrl(appearanceThumbKey(gender, appearance), () => appearanceBuildModel(appearance, gender)) || '';
}

/* ---------------------------------------------------------
   すがたの選択 (2026/12/05 追加、2026/12/06 作り直し)
   ・形態は models-trainer.ts の HERO_FORMS レジストリで管理する。
     実装済み(implemented)の形態だけをボタンに出す。ボタンの文言は
     「〜型」ではなくキャラ名そのもの (例: 「いちごスライム」)。
   ・未解放の形態はロック表示にし、解放条件(元ネタの種族を仲間にする)を添える。
   ・主人公(人間)を選んだときだけ、従来の性別・かみがた/見た目の選択を出す。
     モンスター形態は色ちがいが無いので、色の選択は出さず本人の姿を見せる。
--------------------------------------------------------- */
interface AppearanceChooserOpts { fromIsland?: boolean; justSwitchedForm?: boolean; } // loop56島: 形態切替直後だけ下段の入りを付ける

function appearanceCurrentForm(): string {
  return (typeof window.sanitizeHeroForm === 'function') ? window.sanitizeHeroForm(TRAINER.form) : 'human';
}

/** すがたボタンの並びを描く。押されたら onPick(形態id) が呼ばれる */
function renderAppearanceFormOptions(formEl: HTMLElement, currentForm: string, onPick: (form: string) => void): void {
  const forms: any[] = (typeof window !== 'undefined' && Array.isArray(window.HERO_FORMS)) ? window.HERO_FORMS : [{ id: 'human', label: '主人公', implemented: true, unlockTypeName: null }];
  formEl.innerHTML = forms.filter((f: any) => f && f.implemented).map((f: any) => {
    const unlocked = (typeof window.isHeroFormUnlocked === 'function') ? window.isHeroFormUnlocked(f.id) : true;
    const note = unlocked ? '' : `<span class="appearance-form-note">🔒 ${f.unlockTypeName}を なかまにすると……</span>`;
    return `<button class="appearance-gender ${f.id === currentForm ? 'selected' : ''} ${unlocked ? '' : 'appearance-form-locked'}" data-form="${f.id}" type="button" role="radio" aria-checked="${f.id === currentForm}" ${unlocked ? '' : 'disabled aria-disabled="true"'}><span>${f.label}</span>${note}</button>`;
  }).join('');
  formEl.onclick = (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-form]');
    if (btn && !btn.disabled && btn.dataset.form) onPick(btn.dataset.form);
  };
}

/** モンスター形態の静止画サムネイル(プレビューのフォールバック用。アイコン撮影を流用) */
function monsterFormThumbUrl(form: string): string {
  if (typeof getPortraitIconUrl !== 'function') return '';
  const builders: Record<string, (() => any) | undefined> = {
    slime: typeof window.buildSlimeHeroModel === 'function' ? () => window.buildSlimeHeroModel({}) : undefined,
    golem: typeof window.buildGolemHeroModel === 'function' ? () => window.buildGolemHeroModel({}) : undefined,
    ghost: typeof window.buildGhostHeroModel === 'function' ? () => window.buildGhostHeroModel({}) : undefined,
  };
  const builder = builders[form];
  return getPortraitIconUrl(`heroform-${form}`, () => (builder ? builder() : null)) || '';
}

/* ---------------------------------------------------------
   選択画面
--------------------------------------------------------- */
function openAppearanceChooser(onDone: () => void, opts?: AppearanceChooserOpts): void {
  const modal = document.getElementById('appearance-modal');
  const optionsEl = document.getElementById('appearance-options');
  const genderEl = document.getElementById('appearance-gender-options');
  const startBtn = document.getElementById('btn-appearance-start') as HTMLButtonElement | null;
  const canvas = document.getElementById('appearance-preview-canvas') as HTMLCanvasElement | null;
  const fallback = document.getElementById('appearance-preview-fallback') as HTMLImageElement | null;
  const nameEl = document.getElementById('appearance-preview-name');
  if (!modal || !optionsEl || !genderEl || !startBtn) { onDone(); return; }

  // 2026/12/09 追加: 最初のキャラ選択で表示名も決められるようにする。
  // 島からの着せ替えでは出さない(名前の変更は設定側)。
  const nameGroupEl = document.getElementById('appearance-name-group');
  const nameInputEl = document.getElementById('appearance-name-input') as HTMLInputElement | null;
  if (nameGroupEl) nameGroupEl.hidden = !!opts?.fromIsland;
  if (nameInputEl && !opts?.fromIsland) {
    const cs = (window as any).CloudSave;
    const current = cs && typeof cs.displayName === 'function' ? cs.displayName() : '';
    nameInputEl.value = (current && current !== 'たびびと') ? current : ''; // 既定名は入力済みにしない
  }

  // 2026/12/05 追加: 島から開いたときは開始ボタンの文言を「はじめる」ではなく「する」に変える
  startBtn.textContent = opts?.fromIsland ? 'この見た目にする' : 'この見た目ではじめる';
  const kickerEl = document.getElementById('appearance-kicker');
  if (kickerEl) kickerEl.textContent = opts?.fromIsland ? 'MAKEOVER' : 'NEW ADVENTURE';

  // 2026/12/05 追加 (2026/12/06 作り直し): すがたの選択行。選んだら TRAINER.form を
  // 確定させて、画面を作り直す(形態ごとに下の選択肢がまるごと変わるため)。
  // ゲーム本体への反映もこの時点でやる。モンスター形態では formColor は
  // 本人の色(0)に寄せる(色ちがいは廃止したため)。
  const formEl = document.getElementById('appearance-form-options');
  const formLabelEl = document.getElementById('appearance-form-label');
  const currentForm = appearanceCurrentForm();
  if (formEl) {
    if (formLabelEl) formLabelEl.hidden = false;
    renderAppearanceFormOptions(formEl, currentForm, (nextForm) => {
      const picked = (typeof window.sanitizeHeroForm === 'function') ? window.sanitizeHeroForm(nextForm) : 'human';
      if (picked === appearanceCurrentForm()) return;
      TRAINER.form = picked;
      TRAINER.formColor = (typeof window.sanitizeHeroFormColor === 'function') ? window.sanitizeHeroFormColor(TRAINER.formColor, picked) : 0;
      TRAINER._iconUrl = null;
      TRAINER._portraitUrl = null;
      TRAINER._statusPreviewUrl = null; // 2026/12/24 修正(6周目): ステータス画像も作り直す
      if (typeof SFX !== 'undefined') { const fn = typeof SFX.cursor === 'function' ? SFX.cursor : SFX.menu; if (typeof fn === 'function') fn(); }
      if (typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();
      openAppearanceChooser(onDone, { ...opts, justSwitchedForm: true }); // loop56島: 開いたまま作り直すため二値だった
    });
  }

  // loop56島: 形態を替えた直後だけ下段(性別・見た目一覧)を.18秒で入れる(開くときは付けない)
  const markAppearanceSwitched = () => {
    if (!opts?.justSwitchedForm) return;
    [optionsEl, genderEl].forEach(el => {
      el.classList.remove('just-switched');
      void el.offsetWidth;
      el.classList.add('just-switched');
    });
  };
  // 2026/12/06 作り直し: モンスター形態のときは、色の選択を出さず本人の姿を見せる専用フローにする
  if (currentForm === 'slime' || currentForm === 'golem' || currentForm === 'ghost') {
    openMonsterFormChooser({
      modal, optionsEl, genderEl, startBtn, canvas, fallback, nameEl,
      genderLabelEl: document.getElementById('appearance-gender-label'),
      styleLabelEl: document.getElementById('appearance-style-label'),
      currentEl: document.getElementById('appearance-current-selection'),
    }, onDone, currentForm);
    markAppearanceSwitched(); // loop56島
    return;
  }
  appearancePreviewForm = 'human';

  // 2026/11/12 追加: 3Dモデルの主人公が使えるときは、18種類の見た目から選ぶ画面にする(性別・かみがたは、このモデルには無い)
  const genderLabelEl = document.getElementById('appearance-gender-label');
  const styleLabelEl = document.getElementById('appearance-style-label');
  const currentEl = document.getElementById('appearance-current-selection');
  if (typeof window.isBlockyHeroEnabled === 'function' && window.isBlockyHeroEnabled() && Array.isArray(window.BLOCKY_SKINS)) {
    openBlockySkinChooser({ modal, optionsEl, genderEl, startBtn, canvas, fallback, nameEl, genderLabelEl, styleLabelEl, currentEl }, onDone);
    markAppearanceSwitched(); // loop56島
    return;
  }
  // 従来の選択画面(3Dモデルが読み込めなかったとき): 前回の表示を元に戻す
  appearancePreviewSkin = null;
  genderEl.hidden = false;
  optionsEl.classList.remove('skin-grid');
  if (genderLabelEl) { genderLabelEl.hidden = false; genderLabelEl.textContent = '① 男の子・女の子'; }
  if (styleLabelEl) styleLabelEl.textContent = '② かみがた・かざり';

  appearancePendingDone = onDone;
  let gender: TrainerGender = sanitizeTrainerGender(TRAINER.gender);
  let appearance: TrainerAppearance = sanitizeTrainerAppearance(TRAINER.appearance);
  TRAINER.gender = gender;
  TRAINER.appearance = appearance;

  const playSelectSound = () => {
    if (typeof SFX === 'undefined') return;
    const fn = typeof SFX.cursor === 'function' ? SFX.cursor : SFX.menu;
    if (typeof fn === 'function') fn();
  };

  const renderGenderButtons = () => {
    genderEl.innerHTML = APPEARANCE_GENDERS.map(g => `<button class="appearance-gender ${g.id === gender ? 'selected' : ''}" data-gender="${g.id}" type="button" role="radio" aria-checked="${g.id === gender}" style="--appearance-color:${g.color};">
      <span class="appearance-gender-mark" aria-hidden="true">${g.mark}</span><span>${g.label}</span>
    </button>`).join('');
  };

  const renderStyleButtons = () => {
    optionsEl.innerHTML = APPEARANCE_STYLES.map(s => {
      const url = appearanceThumbUrl(s.id, gender);
      const thumb = url ? `<img class="appearance-choice-thumb" src="${url}" alt="" draggable="false">` : `<span class="appearance-choice-thumb appearance-choice-thumb-empty" aria-hidden="true"></span>`;
      return `<button class="appearance-choice ${s.id === appearance ? 'selected' : ''}" data-appearance="${s.id}" type="button" role="radio" aria-checked="${s.id === appearance}">
        ${thumb}<span class="appearance-choice-copy"><strong>${s.title[gender]}</strong><small>${s.desc[gender]}</small></span><span class="appearance-check" aria-hidden="true">✓</span>
      </button>`;
    }).join('');
  };

  const updatePreview = () => {
    if (nameEl) nameEl.textContent = appearancePreviewName(gender, appearance);
    // 2026/12/25修正(周AT・周AD同系統): 従来画面(3D主人公が使えない場合)だけ
    // 「選択中」の箱が更新されず、空のまま/前の形態の名前が残っていた。
    if (currentEl) currentEl.textContent = `選択中：${appearancePreviewName(gender, appearance)}`;
    if (appearancePreview) appearanceSetPreviewModel(appearance, gender);
    else if (fallback) { fallback.src = appearanceThumbUrl(appearance, gender); }
  };

  /** 選んだ見た目をゲーム本体(フィールド/島/アイコン)へ反映する */
  const applyToGame = () => {
    TRAINER.gender = gender;
    TRAINER.appearance = appearance;
    TRAINER._iconUrl = null;
    TRAINER._portraitUrl = null;
    TRAINER._statusPreviewUrl = null; // 2026/12/24 修正(6周目): 編成・ステータス画像も作り直す
    if (typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();
  };

  const selectGender = (next: TrainerGender) => {
    if (next === gender) return;
    gender = next;
    playSelectSound();
    renderGenderButtons();
    renderStyleButtons(); // 絵と名前を、選んだ性別のものに入れ替える
    // loop56島: 作り直した一覧が二値で替わっていたため.18秒で入れる(同じ性別の再押しは早期returnで付けない)
    [optionsEl, genderEl].forEach(el => {
      el.classList.remove('just-switched');
      void el.offsetWidth;
      el.classList.add('just-switched');
    });
    updatePreview();
    applyToGame();
  };
  const selectStyle = (next: TrainerAppearance) => {
    if (next === appearance) return;
    appearance = next;
    playSelectSound();
    optionsEl.querySelectorAll<HTMLButtonElement>('.appearance-choice').forEach(el => {
      const on = el.dataset.appearance === appearance;
      el.classList.toggle('selected', on);
      el.classList.toggle('just-picked', on); // loop56島: ✓の二値出現を寄せる
      el.setAttribute('aria-checked', String(on));
    });
    updatePreview();
    applyToGame();
  };

  // クリック(ボタンを作り直しても効くよう、親要素でまとめて受ける)
  genderEl.onclick = (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('.appearance-gender');
    if (btn) selectGender(sanitizeTrainerGender(btn.dataset.gender));
  };
  optionsEl.onclick = (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('.appearance-choice');
    if (btn) selectStyle(sanitizeTrainerAppearance(btn.dataset.appearance));
  };
  // 矢印キーで隣の選択肢へ
  const bindArrows = (groupEl: HTMLElement, selector: string, pick: (btn: HTMLButtonElement) => void) => {
    groupEl.onkeydown = (ev) => {
      const delta = (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') ? 1 : (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') ? -1 : 0;
      if (!delta) return;
      const buttons = Array.from(groupEl.querySelectorAll<HTMLButtonElement>(selector));
      const cur = buttons.findIndex(b => b.classList.contains('selected'));
      const next = buttons[appearanceStepIndex(cur < 0 ? 0 : cur, delta, buttons.length)];
      if (!next) return;
      ev.preventDefault();
      pick(next);
      const focusTarget = groupEl.querySelector<HTMLButtonElement>(`${selector}.selected`);
      if (focusTarget) focusTarget.focus();
    };
  };
  bindArrows(genderEl, '.appearance-gender', b => selectGender(sanitizeTrainerGender(b.dataset.gender)));
  bindArrows(optionsEl, '.appearance-choice', b => selectStyle(sanitizeTrainerAppearance(b.dataset.appearance)));

  renderGenderButtons();
  renderStyleButtons();
  updatePreview(); // 周AT: 初期表示でも選択中・プレビュー名を出す(選び直すまで空にしない)
  markAppearanceSwitched(); // loop56島
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');

  // 表示してから(大きさが決まってから)プレビューを始める
  const startPreview = () => {
    if (!modal.classList.contains('show')) return; // 閉じた後の開始予約では始めない
    const ok = !!canvas && appearanceStartPreview(canvas, appearance, gender);
    if (canvas) canvas.style.display = ok ? 'block' : 'none';
    if (fallback) { fallback.hidden = ok; if (!ok) fallback.src = appearanceThumbUrl(appearance, gender); }
    if (nameEl) nameEl.textContent = appearancePreviewName(gender, appearance);
  };
  appearanceSchedulePreviewStart(modal, startPreview);
  applyToGame();

  startBtn.onclick = () => {
    // 2026/12/26修正(周CS): 閉じた後の残留ボタン(焦点が残ったEnter等)で再確定しない
    if (!modal.classList.contains('show')) return;
    if (!appearanceCommitDisplayName()) return;
    appearanceStopPreview();
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');
    const done = appearancePendingDone;
    appearancePendingDone = null;
    // 2026/12/09 追加: 導入開始(カットシーン準備)の重い処理の前に読み込み中を表示する
    if (done) {
      if (typeof (window as any).withLoadingOverlay === 'function') void (window as any).withLoadingOverlay('読み込み中……', () => done());
      else done();
    }
  };
}

/* ---------------------------------------------------------
   3Dモデルの主人公の選択画面 (2026/11/12 追加)
   ・右: 18種類の見た目を小さな絵(Previews)で並べる。選ぶとすぐ左の3Dプレビューとゲーム本体のモデルが変わる
   ・保存値は TRAINER.skin (a〜r。save.ts)。性別・かみがたの選択はこのモデルには無い(従来のモデルのときだけ使う)
--------------------------------------------------------- */
interface BlockyChooserEls {
  modal: HTMLElement; optionsEl: HTMLElement; genderEl: HTMLElement; startBtn: HTMLElement;
  canvas: HTMLCanvasElement | null; fallback: HTMLImageElement | null; nameEl: HTMLElement | null;
  genderLabelEl: HTMLElement | null; styleLabelEl: HTMLElement | null; currentEl: HTMLElement | null;
}
function openBlockySkinChooser(els: BlockyChooserEls, onDone: () => void): void {
  const { modal, optionsEl, genderEl, startBtn, canvas, fallback, nameEl, genderLabelEl, styleLabelEl, currentEl } = els;
  /* 2026/11/19 変更: 選べるのは BLOCKY_PLAYER_SKINS(6種類)だけ。すでに別の見た目を使っているセーブは、その1つも並べて困らないようにする */ const skins: { id: string; label: string }[] = ((): { id: string; label: string }[] => { const base: { id: string; label: string }[] = window.BLOCKY_PLAYER_SKINS || window.BLOCKY_SKINS; const cur = window.sanitizeBlockySkin(TRAINER.skin); return base.some(s => s.id === cur) ? base : [...base, ...window.BLOCKY_SKINS.filter((s: { id: string }) => s.id === cur)]; })();
  appearancePendingDone = onDone;
  let skin: string = window.sanitizeBlockySkin(TRAINER.skin);
  TRAINER.skin = skin;
  appearancePreviewSkin = skin;

  genderEl.hidden = true;
  if (genderLabelEl) genderLabelEl.hidden = true;
  if (styleLabelEl) styleLabelEl.textContent = `② 見た目をえらぶ（${skins.length}しゅるい）`;
  optionsEl.classList.add('skin-grid');

  const labelOf = (id: string) => (skins.find(s => s.id === id) || skins[0]!).label;
  const renderButtons = () => {
    optionsEl.innerHTML = skins.map((s, i) => `<button class="appearance-choice appearance-skin ${s.id === skin ? 'selected' : ''}" data-skin="${s.id}" type="button" role="radio" aria-checked="${s.id === skin}" aria-label="${i + 1}番 ${s.label}" title="${s.label}">
      <span class="appearance-choice-number" aria-hidden="true">${i + 1}</span><img class="appearance-choice-thumb" src="images/models/blocky/Previews/character-${s.id}.png" alt="${s.label}" draggable="false"><span class="appearance-choice-copy"><strong>${s.label}</strong><small>この見た目を選ぶ</small></span><span class="appearance-check" aria-hidden="true">✓</span>
    </button>`).join('');
  };
  const playSelectSound = () => {
    if (typeof SFX === 'undefined') return;
    const fn = typeof SFX.cursor === 'function' ? SFX.cursor : SFX.menu;
    if (typeof fn === 'function') fn();
  };
  const updatePreview = () => {
    appearancePreviewSkin = skin;
    if (nameEl) nameEl.textContent = `選択中：${labelOf(skin)}`;
    if (currentEl) currentEl.textContent = `選択中：${labelOf(skin)} （${skins.findIndex(s => s.id === skin) + 1}番）`;
    if (appearancePreview) appearanceSetPreviewModel('short', 'boy');
  };
  /** 選んだ見た目をゲーム本体(フィールド/島/アイコン)へ反映する。絵が届いてから作り直す */
  const applyToGame = () => {
    TRAINER.skin = skin;
    TRAINER._iconUrl = null;
    TRAINER._portraitUrl = null;
    TRAINER._statusPreviewUrl = null; // 2026/12/24 修正(6周目)
    const picked = skin;
    const generation = appearanceChooserGeneration;
    window.loadBlockySkinTexture(picked).then(() => {
      if (picked !== skin) return; // 続けて別の見た目が選ばれていたら、そちらを優先する
      // 周DS: セーブ置き換え・場面遷移で着せ替えを畳んだ後の完了では、
      // 置き換え後の冒険のモデル・アイコンへ触らない
      if (generation !== appearanceChooserGeneration) return;
      TRAINER._iconUrl = null;
      TRAINER._portraitUrl = null;
      TRAINER._statusPreviewUrl = null;
      if (typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();
    });
  };
  const selectSkin = (next: string) => {
    next = window.sanitizeBlockySkin(next);
    if (next === skin) return;
    skin = next;
    playSelectSound();
    optionsEl.querySelectorAll<HTMLButtonElement>('.appearance-choice').forEach(el => {
      const on = el.dataset.skin === skin;
      el.classList.toggle('selected', on);
      el.classList.toggle('just-picked', on); // loop56島: ✓の二値出現を寄せる
      el.setAttribute('aria-checked', String(on));
    });
    updatePreview();
    applyToGame();
  };

  optionsEl.onclick = (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('.appearance-choice');
    if (btn && btn.dataset.skin) selectSkin(btn.dataset.skin);
  };
  optionsEl.onkeydown = (ev) => {
    const delta = (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') ? 1 : (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') ? -1 : 0;
    if (!delta) return;
    const buttons = Array.from(optionsEl.querySelectorAll<HTMLButtonElement>('.appearance-choice'));
    const cur = buttons.findIndex(b => b.classList.contains('selected'));
    const next = buttons[appearanceStepIndex(cur < 0 ? 0 : cur, delta, buttons.length)];
    if (!next || !next.dataset.skin) return;
    ev.preventDefault();
    selectSkin(next.dataset.skin);
    const focusTarget = optionsEl.querySelector<HTMLButtonElement>('.appearance-choice.selected');
    if (focusTarget) focusTarget.focus();
  };

  renderButtons();
  updatePreview(); // 周AT: プレビュー開始(rAF)を待たず初期の選択中を出す
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');

  const startPreview = () => {
    if (!modal.classList.contains('show')) return; // 閉じた後の開始予約では始めない
    const ok = !!canvas && appearanceStartPreview(canvas, 'short', 'boy');
    if (canvas) canvas.style.display = ok ? 'block' : 'none';
    if (fallback) { fallback.hidden = ok; if (!ok) fallback.src = `images/models/blocky/Previews/character-${skin}.png`; }
    if (nameEl) nameEl.textContent = `選択中：${labelOf(skin)}`;
    // 2026/12/25 修正(周AD): 初期表示でも選択中を出す(従来は選び直すまで空の箱だった)
    if (currentEl) currentEl.textContent = `選択中：${labelOf(skin)} （${skins.findIndex(s => s.id === skin) + 1}番）`;
  };
  appearanceSchedulePreviewStart(modal, startPreview);
  applyToGame();

  startBtn.onclick = () => {
    // 2026/12/26修正(周CS): 閉じた後の残留ボタン(焦点が残ったEnter等)で再確定しない
    if (!modal.classList.contains('show')) return;
    if (!appearanceCommitDisplayName()) return;
    appearanceStopPreview();
    appearancePreviewSkin = null;
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');
    const done = appearancePendingDone;
    appearancePendingDone = null;
    // 2026/12/09 追加: 導入開始(カットシーン準備)の重い処理の前に読み込み中を表示する
    if (done) {
      if (typeof (window as any).withLoadingOverlay === 'function') void (window as any).withLoadingOverlay('読み込み中……', () => done());
      else done();
    }
  };
}

/* ---------------------------------------------------------
   モンスター形態の選択画面 (2026/12/06 作り直し)
   ・色ちがいは廃止したので、選べるのは「そのキャラになる」ことだけ。
     右側は色の選択ではなく、本人の姿であることの案内だけを出す。
   ・保存値は TRAINER.form / TRAINER.formColor=0 (save.ts)。
     性別・かみがた・見た目(skin)の選択はモンスター形態には無い
     (主人公に戻せば元のまま)
--------------------------------------------------------- */
function openMonsterFormChooser(els: BlockyChooserEls, onDone: () => void, form: string): void {
  const { modal, optionsEl, genderEl, startBtn, canvas, fallback, nameEl, genderLabelEl, styleLabelEl, currentEl } = els;
  const def = (typeof window.heroFormDef === 'function') ? window.heroFormDef(form) : { label: form };
  const label = def.label;
  appearancePendingDone = onDone;
  appearancePreviewSkin = null;
  appearancePreviewForm = form;
  TRAINER.form = form;
  TRAINER.formColor = 0;

  genderEl.hidden = true;
  if (genderLabelEl) genderLabelEl.hidden = true;
  if (styleLabelEl) styleLabelEl.textContent = '② すがた';
  optionsEl.classList.remove('skin-grid');
  optionsEl.innerHTML = `<div class="appearance-form-info"><strong>${label}</strong><small>${label} 本人の すがた そのまま。色は かえられないよ</small></div>`;
  optionsEl.onclick = null;
  optionsEl.onkeydown = null;

  /** 選んだ姿をゲーム本体(フィールド/島/アイコン)へ反映する */
  const applyToGame = () => {
    TRAINER.form = form;
    TRAINER.formColor = 0;
    TRAINER._iconUrl = null;
    TRAINER._portraitUrl = null;
    TRAINER._statusPreviewUrl = null; // loop8: モンスター形態でもステータス画像を作り直す(他経路とそろえる)
    if (typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();
  };

  // 周AT: プレビュー開始(rAF)を待たず初期の選択中を出す
  if (nameEl) nameEl.textContent = `選択中：${label}`;
  if (currentEl) currentEl.textContent = `選択中：${label}`;
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');

  const startPreview = () => {
    if (!modal.classList.contains('show')) return; // 閉じた後の開始予約では始めない
    const ok = !!canvas && appearanceStartPreview(canvas, 'short', 'boy');
    if (canvas) canvas.style.display = ok ? 'block' : 'none';
    if (fallback) { fallback.hidden = ok; if (!ok) fallback.src = monsterFormThumbUrl(form); }
    const text = `選択中：${label}`;
    if (nameEl) nameEl.textContent = text;
    if (currentEl) currentEl.textContent = text;
  };
  appearanceSchedulePreviewStart(modal, startPreview);
  applyToGame();

  startBtn.onclick = () => {
    // 2026/12/26修正(周CS): 閉じた後の残留ボタン(焦点が残ったEnter等)で再確定しない
    if (!modal.classList.contains('show')) return;
    if (!appearanceCommitDisplayName()) return;
    appearanceStopPreview();
    appearancePreviewForm = 'human';
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');
    const done = appearancePendingDone;
    appearancePendingDone = null;
    // 2026/12/09 追加: 導入開始(カットシーン準備)の重い処理の前に読み込み中を表示する
    if (done) {
      if (typeof (window as any).withLoadingOverlay === 'function') void (window as any).withLoadingOverlay('読み込み中……', () => done());
      else done();
    }
  };
}

// 2026/12/09 追加: キャラ選択画面の表示名を確定する。
// 空なら何もしない(あとから設定で決められる)。形式が不正なら画面を閉じずに知らせる。
// 禁止語などの最終判定はサーバー側で、弾かれた場合は設定から直せる。
function appearanceCommitDisplayName(): boolean {
  const groupEl = document.getElementById('appearance-name-group');
  if (!groupEl || groupEl.hidden) return true;
  const input = document.getElementById('appearance-name-input') as HTMLInputElement | null;
  if (!input) return true;
  const name = input.value.trim();
  // 2026/12/13 変更(ユーザー指示): 名前が空のままでは始められない
  if (!name) {
    if (typeof showToast === 'function') showToast('名前を入れてね');
    input.focus();
    return false;
  }
  const length = [...name].length;
  const valid = length >= 1 && length <= 12 && /^[\p{L}\p{N} ]+$/u.test(name);
  if (!valid) {
    if (typeof showToast === 'function') showToast('その名前は使えません（1〜12文字、文字と数字のみ）');
    input.focus();
    return false;
  }
  const cs = (window as any).CloudSave;
  if (cs && typeof cs.setDisplayName === 'function') cs.setDisplayName(name);
  return true;
}

// 2026/12/05 追加: 島メニュー(island-dex.ts)からも開けるよう公開する。
// appearance-chooser.ts は後読みのため、呼び出し側は読み込み完了後に使うこと。

/**
 * 2026/12/26修正(周CS): セーブ競合控え復元・ファイル読み込みで冒険が
 * 置き換わったら、開いていた着せ替えを畳む。選択は選んだ時点で主人公へ
 * 即時反映される作りのため、置き換え前の画面のまま選び直す・確定すると、
 * 置き換え前の見た目・名前・完了処理(島着せ替えの保存/新規開始の導入)が
 * 置き換え後の冒険へ混ざっていた。完了処理は呼ばずに閉じ、見た目は
 * 置き換え後のセーブのものをそのまま残す(即時反映の仕様自体は変えない)。
 */
function resetAppearanceStateForSaveRestore(): void {
  const modal = document.getElementById('appearance-modal');
  // 2026/12/26修正(周DS): モーダルが既に隠れている場合も畳む。
  // 場面遷移の掃除(closeAllVisibleOverlays)が表示だけ消すと、
  // プレビューのrAF・WebGLコンテキストと完了処理が残り、後の
  // セーブ置き換えでも早期returnで片付かなかった。表示の有無に
  // かかわらず同じ畳みを通す(何も開いていないときは無害な空振り)。
  appearanceChooserGeneration++;
  appearanceStopPreview();
  appearancePendingDone = null;
  appearancePreviewSkin = null;
  appearancePreviewForm = 'human';
  if (!modal) return;
  modal.classList.remove('show');
  modal.setAttribute('aria-hidden', 'true');
  const active = document.activeElement as HTMLElement | null;
  if (active && modal.contains(active) && typeof active.blur === 'function') active.blur();
}
window.resetAppearanceStateForSaveRestore = resetAppearanceStateForSaveRestore;

if (typeof window !== 'undefined') (window as any).openAppearanceChooser = openAppearanceChooser;
