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
}
let appearancePreview: AppearancePreviewState | null = null;
let appearancePendingDone: (() => void) | null = null;
let appearanceResizeHandler: (() => void) | null = null;
/** 3Dモデルの主人公の選択画面(openBlockySkinChooser)のあいだだけ、選んでいる見た目(a〜r)が入る。null なら従来の選択画面 */
let appearancePreviewSkin: string | null = null;
/** 体型のプレビュー用 (2026/12/05 追加)。'slime' のあいだはスライム型をプレビューする */
let appearancePreviewForm: string = 'human';
let appearancePreviewFormColor: number = 0;

function appearanceBuildModel(appearance: TrainerAppearance, gender: TrainerGender): any {
  // 2026/12/05 追加: スライム型を選んでいるときは、スライム型のモデルをプレビューする
  if (appearancePreviewForm === 'slime' && typeof window.buildSlimeHeroModel === 'function') {
    const slime = window.buildSlimeHeroModel({ colorIndex: appearancePreviewFormColor });
    if (slime) {
      if (typeof window.enhanceCharacterModel === 'function') {
        window.enhanceCharacterModel(slime, { outlineColor: 0x2a2040, accentColor: 0x86c9ff, accentIntensity: 0.3 });
      }
      return slime;
    }
  }
  // 2026/12/06 追加: ゴーレム型・おばけ型も、それぞれのモデルをプレビューする
  if (appearancePreviewForm === 'golem' && typeof window.buildGolemHeroModel === 'function') {
    const golem = window.buildGolemHeroModel({ colorIndex: appearancePreviewFormColor });
    if (golem) {
      if (typeof window.enhanceCharacterModel === 'function') {
        window.enhanceCharacterModel(golem, { outlineColor: 0x2a2040, accentColor: 0x86c9ff, accentIntensity: 0.3 });
      }
      return golem;
    }
  }
  if (appearancePreviewForm === 'ghost' && typeof window.buildGhostHeroModel === 'function') {
    const ghost = window.buildGhostHeroModel({ colorIndex: appearancePreviewFormColor });
    if (ghost) {
      if (typeof window.enhanceCharacterModel === 'function') {
        window.enhanceCharacterModel(ghost, { outlineColor: 0x2a2040, accentColor: 0x86c9ff, accentIntensity: 0.3 });
      }
      return ghost;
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
  model.traverse((o: any) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => m.dispose());
  });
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
  st.baseY = st.model.position.y;
  st.scene.add(st.model);
  appearanceFrameCamera(st);
}

function appearanceTickPreview(now: number): void {
  const st = appearancePreview;
  if (!st) return;
  const t = (now - st.startedAt) / 1000;
  if (st.reduced) {
    st.model.rotation.y = 0.3; // 動きを減らす設定: 少しだけ斜めを向いた静止画
  } else {
    st.model.rotation.y = Math.sin(t * 0.9) * 0.75; // 正面を中心に左右へ振り向く
    st.model.position.y = st.baseY + Math.sin(t * 2.4) * 0.012;
    if (st.model.userData && st.model.userData.blockyMixer && typeof window.updateBlockyHeroMixer === 'function') window.updateBlockyHeroMixer(st.model, now); // 3Dモデルの待機の動き
    const blinker = st.model.userData && st.model.userData.setBlink;
    if (typeof blinker === 'function') {
      if (now >= st.nextBlinkAt) { blinker(true); st.blinkUntil = now + 130; st.nextBlinkAt = now + 2400 + Math.random() * 2200; }
      else if (st.blinkUntil && now >= st.blinkUntil) { blinker(false); st.blinkUntil = 0; }
    }
  }
  st.renderer.render(st.scene, st.camera);
  st.raf = requestAnimationFrame(appearanceTickPreview);
}

/** 3Dプレビューを始める。WebGLが使えないなどで失敗したら false(その場合は静止画で代用する) */
function appearanceStartPreview(canvas: HTMLCanvasElement, appearance: TrainerAppearance, gender: TrainerGender): boolean {
  appearanceStopPreview();
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    // 2026/12/03 追加(cu): 生きているコンテキストの台帳へ登録(ロスト時の数表示用)。
    if (typeof (window as any).gameRuntime?.registerWebglContext === 'function') (window as any).gameRuntime.registerWebglContext('外見プレビュー', canvas);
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
    appearancePreview = { renderer, scene, camera, model: null, canvas, raf: 0, startedAt: now, reduced, baseY: 0, nextBlinkAt: now + 1800, blinkUntil: 0 };
    appearanceSetPreviewModel(appearance, gender);
    appearanceResizePreview();
    appearancePreview.raf = requestAnimationFrame(appearanceTickPreview);
    appearanceResizeHandler = () => appearanceResizePreview();
    window.addEventListener('resize', appearanceResizeHandler);
    return true;
  } catch (e) {
    appearanceStopPreview();
    return false;
  }
}

function appearanceStopPreview(): void {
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
   体型(たいけい)の選択 (2026/12/05 追加)
   ・形態は models-trainer.ts の HERO_FORMS レジストリで管理する。
     実装済み(implemented)の形態だけをボタンに出す。
   ・未解放の形態はロック表示にし、解放条件(元ネタの種族を仲間にする)を添える。
   ・人間型を選んだときだけ、従来の性別・かみがた/見た目の選択を出す。
     スライム型では「体の色」の選択に置き換わる。
--------------------------------------------------------- */
interface AppearanceChooserOpts { fromIsland?: boolean; }

function appearanceCurrentForm(): string {
  return (typeof window.sanitizeHeroForm === 'function') ? window.sanitizeHeroForm(TRAINER.form) : 'human';
}

/** 体型ボタンの並びを描く。押されたら onPick(形態id) が呼ばれる */
function renderAppearanceFormOptions(formEl: HTMLElement, currentForm: string, onPick: (form: string) => void): void {
  const forms: any[] = (typeof window !== 'undefined' && Array.isArray(window.HERO_FORMS)) ? window.HERO_FORMS : [{ id: 'human', label: '人間型', implemented: true, unlockTypeName: null }];
  formEl.innerHTML = forms.filter((f: any) => f && f.implemented).map((f: any) => {
    const unlocked = (typeof window.isHeroFormUnlocked === 'function') ? window.isHeroFormUnlocked(f.id) : true;
    const note = unlocked ? '' : `<span class="appearance-form-note">🔒 ${f.unlockTypeName}を なかまにすると…</span>`;
    return `<button class="appearance-gender ${f.id === currentForm ? 'selected' : ''} ${unlocked ? '' : 'appearance-form-locked'}" data-form="${f.id}" type="button" role="radio" aria-checked="${f.id === currentForm}" ${unlocked ? '' : 'disabled aria-disabled="true"'}><span>${f.label}</span>${note}</button>`;
  }).join('');
  formEl.onclick = (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-form]');
    if (btn && !btn.disabled && btn.dataset.form) onPick(btn.dataset.form);
  };
}

/** スライム型の体の色のサムネイル(アイコン撮影を流用) */
function slimeFormThumbUrl(colorIndex: number): string {
  if (typeof getPortraitIconUrl !== 'function') return '';
  return getPortraitIconUrl(`heroform-slime-${colorIndex}`, () => (typeof window.buildSlimeHeroModel === 'function' ? window.buildSlimeHeroModel({ colorIndex }) : null)) || '';
}

/** ゴーレム型・おばけ型の体の色のサムネイル(アイコン撮影を流用) */
function heroColorFormThumbUrl(form: string, colorIndex: number): string {
  if (typeof getPortraitIconUrl !== 'function') return '';
  const builder = form === 'golem' ? window.buildGolemHeroModel : window.buildGhostHeroModel;
  return getPortraitIconUrl(`heroform-${form}-${colorIndex}`, () => (typeof builder === 'function' ? builder({ colorIndex }) : null)) || '';
}

/** 色選択フローの形態ごとの呼び名(色名+この言葉で選択中の表示を作る) */
const HERO_COLOR_FORM_NOUN: Record<string, string> = { golem: 'ゴーレム', ghost: 'おばけ' };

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

  // 2026/12/05 追加: 島から開いたときは開始ボタンの文言を「はじめる」ではなく「する」に変える
  startBtn.textContent = opts?.fromIsland ? 'この見た目にする' : 'この見た目ではじめる';
  const kickerEl = document.getElementById('appearance-kicker');
  if (kickerEl) kickerEl.textContent = opts?.fromIsland ? 'MAKEOVER' : 'NEW ADVENTURE';

  // 2026/12/05 追加: 体型の選択行。選んだら TRAINER.form を確定させて、画面を作り直す
  // (形態ごとに下の選択肢がまるごと変わるため)。ゲーム本体への反映もこの時点でやる。
  const formEl = document.getElementById('appearance-form-options');
  const formLabelEl = document.getElementById('appearance-form-label');
  const currentForm = appearanceCurrentForm();
  if (formEl) {
    if (formLabelEl) formLabelEl.hidden = false;
    renderAppearanceFormOptions(formEl, currentForm, (nextForm) => {
      const picked = (typeof window.sanitizeHeroForm === 'function') ? window.sanitizeHeroForm(nextForm) : 'human';
      if (picked === appearanceCurrentForm()) return;
      TRAINER.form = picked;
      if (picked !== 'slime') TRAINER.formColor = (typeof window.sanitizeHeroFormColor === 'function') ? window.sanitizeHeroFormColor(TRAINER.formColor, picked) : 0;
      TRAINER._iconUrl = null;
      TRAINER._portraitUrl = null;
      if (typeof SFX !== 'undefined') { const fn = typeof SFX.cursor === 'function' ? SFX.cursor : SFX.menu; if (typeof fn === 'function') fn(); }
      if (typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();
      openAppearanceChooser(onDone, opts);
    });
  }

  // 2026/12/05 追加: スライム型のときは、体の色を選ぶ専用フローにする
  if (currentForm === 'slime') {
    openSlimeFormChooser({
      modal, optionsEl, genderEl, startBtn, canvas, fallback, nameEl,
      genderLabelEl: document.getElementById('appearance-gender-label'),
      styleLabelEl: document.getElementById('appearance-style-label'),
      currentEl: document.getElementById('appearance-current-selection'),
    }, onDone);
    return;
  }
  // 2026/12/06 追加: ゴーレム型・おばけ型も、体の色を選ぶ専用フローにする
  if (currentForm === 'golem' || currentForm === 'ghost') {
    openHeroColorFormChooser({
      modal, optionsEl, genderEl, startBtn, canvas, fallback, nameEl,
      genderLabelEl: document.getElementById('appearance-gender-label'),
      styleLabelEl: document.getElementById('appearance-style-label'),
      currentEl: document.getElementById('appearance-current-selection'),
    }, onDone, currentForm);
    return;
  }
  appearancePreviewForm = 'human';

  // 2026/11/12 追加: 3Dモデルの主人公が使えるときは、18種類の見た目から選ぶ画面にする(性別・かみがたは、このモデルには無い)
  const genderLabelEl = document.getElementById('appearance-gender-label');
  const styleLabelEl = document.getElementById('appearance-style-label');
  const currentEl = document.getElementById('appearance-current-selection');
  if (typeof window.isBlockyHeroEnabled === 'function' && window.isBlockyHeroEnabled() && Array.isArray(window.BLOCKY_SKINS)) {
    openBlockySkinChooser({ modal, optionsEl, genderEl, startBtn, canvas, fallback, nameEl, genderLabelEl, styleLabelEl, currentEl }, onDone);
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
    if (appearancePreview) appearanceSetPreviewModel(appearance, gender);
    else if (fallback) { fallback.src = appearanceThumbUrl(appearance, gender); }
  };

  /** 選んだ見た目をゲーム本体(フィールド/島/アイコン)へ反映する */
  const applyToGame = () => {
    TRAINER.gender = gender;
    TRAINER.appearance = appearance;
    TRAINER._iconUrl = null;
    if (typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();
  };

  const selectGender = (next: TrainerGender) => {
    if (next === gender) return;
    gender = next;
    playSelectSound();
    renderGenderButtons();
    renderStyleButtons(); // 絵と名前を、選んだ性別のものに入れ替える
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
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');

  // 表示してから(大きさが決まってから)プレビューを始める
  const startPreview = () => {
    const ok = !!canvas && appearanceStartPreview(canvas, appearance, gender);
    if (canvas) canvas.style.display = ok ? 'block' : 'none';
    if (fallback) { fallback.hidden = ok; if (!ok) fallback.src = appearanceThumbUrl(appearance, gender); }
    if (nameEl) nameEl.textContent = appearancePreviewName(gender, appearance);
  };
  requestAnimationFrame(startPreview);
  applyToGame();

  startBtn.onclick = () => {
    appearanceStopPreview();
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');
    const done = appearancePendingDone;
    appearancePendingDone = null;
    if (done) done();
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
    if (currentEl) currentEl.textContent = `選択中：${labelOf(skin)}　（${skins.findIndex(s => s.id === skin) + 1}番）`;
    if (appearancePreview) appearanceSetPreviewModel('short', 'boy');
  };
  /** 選んだ見た目をゲーム本体(フィールド/島/アイコン)へ反映する。絵が届いてから作り直す */
  const applyToGame = () => {
    TRAINER.skin = skin;
    TRAINER._iconUrl = null;
    const picked = skin;
    window.loadBlockySkinTexture(picked).then(() => {
      if (picked !== skin) return; // 続けて別の見た目が選ばれていたら、そちらを優先する
      TRAINER._iconUrl = null;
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
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');

  const startPreview = () => {
    const ok = !!canvas && appearanceStartPreview(canvas, 'short', 'boy');
    if (canvas) canvas.style.display = ok ? 'block' : 'none';
    if (fallback) { fallback.hidden = ok; if (!ok) fallback.src = `images/models/blocky/Previews/character-${skin}.png`; }
    if (nameEl) nameEl.textContent = `選択中：${labelOf(skin)}`;
  };
  requestAnimationFrame(startPreview);
  applyToGame();

  startBtn.onclick = () => {
    appearanceStopPreview();
    appearancePreviewSkin = null;
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');
    const done = appearancePendingDone;
    appearancePendingDone = null;
    if (done) done();
  };
}

/* ---------------------------------------------------------
   スライム型の選択画面 (2026/12/05 追加)
   ・右: 体の色を並べる。選ぶとすぐ左の3Dプレビューとゲーム本体のモデルが変わる
   ・保存値は TRAINER.form='slime' / TRAINER.formColor (save.ts)。
     性別・かみがた・見た目(skin)の選択はスライム型には無い(人間型に戻せば元のまま)
--------------------------------------------------------- */
function openSlimeFormChooser(els: BlockyChooserEls, onDone: () => void): void {
  const { modal, optionsEl, genderEl, startBtn, canvas, fallback, nameEl, genderLabelEl, styleLabelEl, currentEl } = els;
  const colors: { name: string; body: number; cheek: number }[] = (typeof window !== 'undefined' && Array.isArray(window.HERO_SLIME_COLORS)) ? window.HERO_SLIME_COLORS : [{ name: 'いちご', body: 0xff3f5f, cheek: 0xffb0c0 }];
  appearancePendingDone = onDone;
  appearancePreviewSkin = null;
  appearancePreviewForm = 'slime';
  let colorIndex: number = (typeof window.sanitizeHeroFormColor === 'function') ? window.sanitizeHeroFormColor(TRAINER.formColor, 'slime') : 0;
  appearancePreviewFormColor = colorIndex;
  TRAINER.form = 'slime';
  TRAINER.formColor = colorIndex;

  genderEl.hidden = true;
  if (genderLabelEl) genderLabelEl.hidden = true;
  if (styleLabelEl) styleLabelEl.textContent = '② 体の色をえらぶ';
  optionsEl.classList.remove('skin-grid');

  const playSelectSound = () => {
    if (typeof SFX === 'undefined') return;
    const fn = typeof SFX.cursor === 'function' ? SFX.cursor : SFX.menu;
    if (typeof fn === 'function') fn();
  };
  const renderButtons = () => {
    optionsEl.innerHTML = colors.map((c, i) => {
      const url = slimeFormThumbUrl(i);
      const thumb = url ? `<img class="appearance-choice-thumb" src="${url}" alt="" draggable="false">` : `<span class="appearance-choice-thumb appearance-choice-thumb-empty" aria-hidden="true"></span>`;
      return `<button class="appearance-choice ${i === colorIndex ? 'selected' : ''}" data-color="${i}" type="button" role="radio" aria-checked="${i === colorIndex}">
        ${thumb}<span class="appearance-choice-copy"><strong>${c.name}スライム</strong><small>この色を選ぶ</small></span><span class="appearance-check" aria-hidden="true">✓</span>
      </button>`;
    }).join('');
  };
  const updatePreview = () => {
    appearancePreviewFormColor = colorIndex;
    const label = `${colors[colorIndex]!.name}スライム`;
    if (nameEl) nameEl.textContent = `選択中：${label}`;
    if (currentEl) currentEl.textContent = `選択中：${label}`;
    if (appearancePreview) appearanceSetPreviewModel('short', 'boy');
    else if (fallback) { fallback.src = slimeFormThumbUrl(colorIndex); }
  };
  /** 選んだ色をゲーム本体(フィールド/島/アイコン)へ反映する */
  const applyToGame = () => {
    TRAINER.form = 'slime';
    TRAINER.formColor = colorIndex;
    TRAINER._iconUrl = null;
    TRAINER._portraitUrl = null;
    if (typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();
  };
  const selectColor = (next: number) => {
    if (next === colorIndex) return;
    colorIndex = next;
    playSelectSound();
    optionsEl.querySelectorAll<HTMLButtonElement>('.appearance-choice').forEach(el => {
      const on = Number(el.dataset.color) === colorIndex;
      el.classList.toggle('selected', on);
      el.setAttribute('aria-checked', String(on));
    });
    updatePreview();
    applyToGame();
  };

  optionsEl.onclick = (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('.appearance-choice');
    if (btn && btn.dataset.color !== undefined) selectColor(Number(btn.dataset.color));
  };
  optionsEl.onkeydown = (ev) => {
    const delta = (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') ? 1 : (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') ? -1 : 0;
    if (!delta) return;
    const buttons = Array.from(optionsEl.querySelectorAll<HTMLButtonElement>('.appearance-choice'));
    const cur = buttons.findIndex(b => b.classList.contains('selected'));
    const next = buttons[appearanceStepIndex(cur < 0 ? 0 : cur, delta, buttons.length)];
    if (!next || next.dataset.color === undefined) return;
    ev.preventDefault();
    selectColor(Number(next.dataset.color));
    const focusTarget = optionsEl.querySelector<HTMLButtonElement>('.appearance-choice.selected');
    if (focusTarget) focusTarget.focus();
  };

  renderButtons();
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');

  const startPreview = () => {
    const ok = !!canvas && appearanceStartPreview(canvas, 'short', 'boy');
    if (canvas) canvas.style.display = ok ? 'block' : 'none';
    if (fallback) { fallback.hidden = ok; if (!ok) fallback.src = slimeFormThumbUrl(colorIndex); }
    if (nameEl) nameEl.textContent = `選択中：${colors[colorIndex]!.name}スライム`;
    if (currentEl) currentEl.textContent = `選択中：${colors[colorIndex]!.name}スライム`;
  };
  requestAnimationFrame(startPreview);
  applyToGame();

  startBtn.onclick = () => {
    appearanceStopPreview();
    appearancePreviewForm = 'human';
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');
    const done = appearancePendingDone;
    appearancePendingDone = null;
    if (done) done();
  };
}

/* ---------------------------------------------------------
   ゴーレム型・おばけ型の選択画面 (2026/12/06 追加: Phase 2/3)
   ・スライム型の画面と同じ作りで、体の色(岩の色/もちの色)を並べる。
     色表は models-trainer.ts の heroFormColors(形態ごとの表)を使う
   ・保存値は TRAINER.form / TRAINER.formColor (save.ts)。
     性別・かみがた・見た目(skin)の選択はこれらの形態には無い
--------------------------------------------------------- */
function openHeroColorFormChooser(els: BlockyChooserEls, onDone: () => void, form: string): void {
  const { modal, optionsEl, genderEl, startBtn, canvas, fallback, nameEl, genderLabelEl, styleLabelEl, currentEl } = els;
  const noun = HERO_COLOR_FORM_NOUN[form] || '';
  const colors: { name: string; body: number; cheek: number }[] = (typeof window !== 'undefined' && typeof window.heroFormColors === 'function')
    ? window.heroFormColors(form)
    : [{ name: 'ふつう', body: 0xcccccc, cheek: 0xffffff }];
  appearancePendingDone = onDone;
  appearancePreviewSkin = null;
  appearancePreviewForm = form;
  let colorIndex: number = (typeof window.sanitizeHeroFormColor === 'function') ? window.sanitizeHeroFormColor(TRAINER.formColor, form) : 0;
  appearancePreviewFormColor = colorIndex;
  TRAINER.form = form;
  TRAINER.formColor = colorIndex;

  genderEl.hidden = true;
  if (genderLabelEl) genderLabelEl.hidden = true;
  if (styleLabelEl) styleLabelEl.textContent = '② 体の色をえらぶ';
  optionsEl.classList.remove('skin-grid');

  const playSelectSound = () => {
    if (typeof SFX === 'undefined') return;
    const fn = typeof SFX.cursor === 'function' ? SFX.cursor : SFX.menu;
    if (typeof fn === 'function') fn();
  };
  const labelOf = (i: number) => `${colors[i]!.name}${noun}`;
  const renderButtons = () => {
    optionsEl.innerHTML = colors.map((c, i) => {
      const url = heroColorFormThumbUrl(form, i);
      const thumb = url ? `<img class="appearance-choice-thumb" src="${url}" alt="" draggable="false">` : `<span class="appearance-choice-thumb appearance-choice-thumb-empty" aria-hidden="true"></span>`;
      return `<button class="appearance-choice ${i === colorIndex ? 'selected' : ''}" data-color="${i}" type="button" role="radio" aria-checked="${i === colorIndex}">
        ${thumb}<span class="appearance-choice-copy"><strong>${labelOf(i)}</strong><small>この色を選ぶ</small></span><span class="appearance-check" aria-hidden="true">✓</span>
      </button>`;
    }).join('');
  };
  const updatePreview = () => {
    appearancePreviewFormColor = colorIndex;
    const label = `選択中：${labelOf(colorIndex)}`;
    if (nameEl) nameEl.textContent = label;
    if (currentEl) currentEl.textContent = label;
    if (appearancePreview) appearanceSetPreviewModel('short', 'boy');
    else if (fallback) { fallback.src = heroColorFormThumbUrl(form, colorIndex); }
  };
  /** 選んだ色をゲーム本体(フィールド/島/アイコン)へ反映する */
  const applyToGame = () => {
    TRAINER.form = form;
    TRAINER.formColor = colorIndex;
    TRAINER._iconUrl = null;
    TRAINER._portraitUrl = null;
    if (typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();
  };
  const selectColor = (next: number) => {
    if (next === colorIndex) return;
    colorIndex = next;
    playSelectSound();
    optionsEl.querySelectorAll<HTMLButtonElement>('.appearance-choice').forEach(el => {
      const on = Number(el.dataset.color) === colorIndex;
      el.classList.toggle('selected', on);
      el.setAttribute('aria-checked', String(on));
    });
    updatePreview();
    applyToGame();
  };

  optionsEl.onclick = (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('.appearance-choice');
    if (btn && btn.dataset.color !== undefined) selectColor(Number(btn.dataset.color));
  };
  optionsEl.onkeydown = (ev) => {
    const delta = (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') ? 1 : (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') ? -1 : 0;
    if (!delta) return;
    const buttons = Array.from(optionsEl.querySelectorAll<HTMLButtonElement>('.appearance-choice'));
    const cur = buttons.findIndex(b => b.classList.contains('selected'));
    const next = buttons[appearanceStepIndex(cur < 0 ? 0 : cur, delta, buttons.length)];
    if (!next || next.dataset.color === undefined) return;
    ev.preventDefault();
    selectColor(Number(next.dataset.color));
    const focusTarget = optionsEl.querySelector<HTMLButtonElement>('.appearance-choice.selected');
    if (focusTarget) focusTarget.focus();
  };

  renderButtons();
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');

  const startPreview = () => {
    const ok = !!canvas && appearanceStartPreview(canvas, 'short', 'boy');
    if (canvas) canvas.style.display = ok ? 'block' : 'none';
    if (fallback) { fallback.hidden = ok; if (!ok) fallback.src = heroColorFormThumbUrl(form, colorIndex); }
    const label = `選択中：${labelOf(colorIndex)}`;
    if (nameEl) nameEl.textContent = label;
    if (currentEl) currentEl.textContent = label;
  };
  requestAnimationFrame(startPreview);
  applyToGame();

  startBtn.onclick = () => {
    appearanceStopPreview();
    appearancePreviewForm = 'human';
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');
    const done = appearancePendingDone;
    appearancePendingDone = null;
    if (done) done();
  };
}

// 2026/12/05 追加: 島メニュー(island-dex.ts)からも開けるよう公開する。
// appearance-chooser.ts は後読みのため、呼び出し側は読み込み完了後に使うこと。
if (typeof window !== 'undefined') (window as any).openAppearanceChooser = openAppearanceChooser;
