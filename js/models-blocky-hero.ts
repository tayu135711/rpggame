/**
 * 主人公の3Dモデル(試作) — Kenney「Blocky Characters」(CC0 / www.kenney.nl) を使う。 2026/11/12 追加
 *
 * いまの主人公(buildTrainerModel)は立方体や球を組み合わせて作っているため、形がぼんやりしがちだった。
 * ここでは「形のしっかりした既製のモデル」を読み込んで、同じ形で戦闘に出す。
 *
 * ・モデルは glTF(.glb)。頭・胴・両腕・両足の6つの部品に分かれた作りで、骨(スキン)は無い。
 *   だから、いまのキャラと同じ userData.head / armL / armR / legL / legR を付けるだけで、
 *   装備(帽子・マフラー・ブーツ)・輪郭線・向きの制御などの既存の仕組みがそのまま使える。
 * ・動き(27種類)は AnimationMixer で再生する。毎フレームの更新は updateCharacterPresentation から呼ぶ。
 * ・読み込みに失敗したり、まだ終わっていないときは buildBlockyHeroModel が null を返す
 *   → 呼び出し側(battle-scene.ts)が従来のモデルを使う。つまり、壊れても今までどおり動く。
 * ・止めたいときは window.USE_BLOCKY_HERO = false (または下の定数を false)
 *
 * 配置: images/models/blocky/character-e.glb と Textures/texture-e.png (ライセンス表記も同じ場所に置いた)
 */
const BLOCKY_HERO_URL = 'images/models/blocky/character-e.glb';
// 戦闘・島などで主人公の大きさを従来と同じに保つための高さ(従来の主人公モデルの高さに合わせる)
const BLOCKY_HERO_HEIGHT = 1.715;
const USE_BLOCKY_HERO_DEFAULT = true;

// 見た目(絵)の18種類。形は全員同じで、絵(Textures/texture-X.png)だけが違う。Previews/character-X.png は選択画面の小さな絵
const BLOCKY_DEFAULT_SKIN = 'e';
const BLOCKY_SKINS: { id: string; label: string }[] = [
  { id: 'a', label: '力じまんの旅人' }, { id: 'b', label: '赤シャツの青年' }, { id: 'c', label: '緑Tシャツの人' },
  { id: 'd', label: '黄色いヒーロー' }, { id: 'e', label: '紫の冒険者' }, { id: 'f', label: '緑シャツの青年' },
  { id: 'g', label: '赤いロボ' }, { id: 'h', label: '紫のロボ' }, { id: 'i', label: 'はかせ' },
  { id: 'j', label: 'おまわりさん' }, { id: 'k', label: '赤いシャツの人' }, { id: 'l', label: '緑のゾンビ' },
  { id: 'm', label: 'レンジャー' }, { id: 'n', label: 'はちまきの武闘家' }, { id: 'o', label: '緑の怪物' },
  { id: 'p', label: '青いベストの人' }, { id: 'q', label: 'スーツの人' }, { id: 'r', label: '黒い忍者' },
];
/** 保存値・不正値を必ず有効な見た目にする(旧セーブ・壊れたセーブは紫の冒険者) */
function sanitizeBlockySkin(v: unknown): string {
  return (typeof v === 'string' && /^[a-r]$/.test(v)) ? v : BLOCKY_DEFAULT_SKIN;
}

const blockyHero: { scene: any; clips: any[]; loading: boolean; failed: boolean; promise: Promise<boolean> | null } = { scene: null, clips: [], loading: false, failed: false, promise: null };

/** モデルを読み込む(1回だけ)。終わるまでは buildBlockyHeroModel が null を返す */
function loadBlockyHeroAssets(): Promise<boolean> {
  if (blockyHero.scene) return Promise.resolve(true);
  if (blockyHero.promise) return blockyHero.promise; // 読み込み中は、同じ結果を待つ(起動時の待ち合わせ用)
  if (blockyHero.failed) return Promise.resolve(false);
  if (typeof THREE === 'undefined' || typeof (THREE as any).GLTFLoader !== 'function') {
    blockyHero.failed = true;
    return Promise.resolve(false);
  }
  blockyHero.loading = true;
  blockyHero.promise = new Promise<boolean>((resolve) => {
    try {
      const loader = new (THREE as any).GLTFLoader();
      loader.load(
        BLOCKY_HERO_URL,
        (gltf: any) => {
          blockyHero.scene = gltf.scene;
          blockyHero.clips = gltf.animations || [];
          blockyHero.loading = false;
          resolve(true);
          applyBlockyHeroToPlayers(); // 起動後に読み込みが終わった場合も、島・フィールドの主人公を差し替える
        },
        undefined,
        () => { blockyHero.failed = true; blockyHero.loading = false; resolve(false); },
      );
    } catch (_e) {
      blockyHero.failed = true; blockyHero.loading = false;
      resolve(false);
    }
  });
  return blockyHero.promise;
}

/* ---------------------------------------------------------
   見た目(絵)の読み込みと適用。最初に glb と一緒に読み込まれる絵が 'e'。ほかの絵は選ばれたときに読み込む
--------------------------------------------------------- */
const blockySkinTextures: Record<string, any> = {};
const blockySkinLoading: Record<string, Promise<any>> = {};

function blockyBaseTexture(): any {
  let found: any = null;
  if (blockyHero.scene) blockyHero.scene.traverse((o: any) => { if (!found && o.isMesh && o.material && o.material.map) found = o.material.map; });
  return found;
}

/** 絵を読み込む(1回だけ。読み込めなければ null)。glTF の絵と同じ設定(上下反転なし・色の扱い)にそろえる */
function loadBlockySkinTexture(skin: unknown): Promise<any> {
  const key = sanitizeBlockySkin(skin);
  if (blockySkinTextures[key]) return Promise.resolve(blockySkinTextures[key]);
  const base = blockyBaseTexture();
  if (key === BLOCKY_DEFAULT_SKIN && base) { blockySkinTextures[key] = base; return Promise.resolve(base); }
  if (blockySkinLoading[key]) return blockySkinLoading[key];
  blockySkinLoading[key] = new Promise<any>((resolve) => {
    try {
      new THREE.TextureLoader().load(
        `images/models/blocky/Textures/texture-${key}.png`,
        (tex: any) => {
          const ref = blockyBaseTexture();
          if (ref) {
            tex.flipY = ref.flipY; tex.encoding = ref.encoding; tex.wrapS = ref.wrapS; tex.wrapT = ref.wrapT;
            tex.magFilter = ref.magFilter; tex.minFilter = ref.minFilter; tex.anisotropy = ref.anisotropy;
          }
          tex.needsUpdate = true;
          blockySkinTextures[key] = tex;
          const trainer = (window as any).TRAINER;
          if (trainer && trainer.skin === key) trainer._iconUrl = null; // 絵が届いたら、顔アイコンも作り直せるようにする
          resolve(tex);
        },
        undefined,
        () => resolve(null),
      );
    } catch (_e) { resolve(null); }
  });
  return blockySkinLoading[key];
}

/** モデルの絵を差し替える。絵がまだ届いていなければ、届いた時点で差し替わる(それまでは 'e' の絵) */
function applyBlockySkin(model: any, skin: unknown): void {
  const key = sanitizeBlockySkin(skin);
  model.userData.blockySkin = key;
  loadBlockySkinTexture(key).then((tex: any) => {
    if (!tex || model.userData.blockySkin !== key) return;
    model.traverse((o: any) => {
      if (o.isMesh && o.material && o.material.map) { o.material.map = tex; o.material.needsUpdate = true; } // 輪郭線の材質には絵が無いので対象外
    });
  });
}

/**
 * 島・フィールドの主人公(起動時は従来のモデルで作られる)を、3Dモデルに作り直す。
 * 作り直しの本体は main.ts の refreshPlayerFieldModel → rebuildTrainerVisual(装備の付け替えと同じ仕組み)。
 * 読み込みが終わっていなければ何もしない(従来のモデルのまま)。
 */
function applyBlockyHeroToPlayers(): void {
  if (!isBlockyHeroEnabled()) return;
  const trainer = (window as any).TRAINER;
  // 選ばれている見た目の絵を先に読み込んでから作り直す(顔アイコンが違う絵で撮られないように)
  loadBlockySkinTexture(trainer && trainer.skin).then(() => {
    if (trainer) trainer._iconUrl = undefined; // パーティ画面の顔アイコンも作り直す
    if (typeof (window as any).refreshPlayerFieldModel === 'function') (window as any).refreshPlayerFieldModel();
  });
}

function isBlockyHeroEnabled(): boolean {
  const flag = (window as any).USE_BLOCKY_HERO;
  return (flag === undefined ? USE_BLOCKY_HERO_DEFAULT : !!flag) && !!blockyHero.scene;
}

/**
 * 主人公のモデルを作る。使えないときは null(= 従来のモデルを使う)。
 * 高さは BLOCKY_HERO_HEIGHT に合わせる(従来の主人公と同じ大きさにそろえる)。向きは従来と同じ(正面が +z)。
 */
function buildBlockyHeroModel(opts?: any): any | null {
  if (!isBlockyHeroEnabled()) return null;
  const skin = sanitizeBlockySkin((opts && opts.fighter && opts.fighter.skin) || (opts && opts.skin));
  const root = blockyHero.scene.clone(true);
  // 色の変更(鮮度の色づけなど)が他のモデルへ移らないよう、材質は1体ごとに複製する
  root.traverse((o: any) => {
    if (o.isMesh && o.material) o.material = o.material.clone();
  });
  // 高さをそろえる(Kenneyのモデルは約2.0)。足元が y=0 のまま大きさだけ変える
  const rawBox = new THREE.Box3().setFromObject(root);
  const rawHeight = rawBox.max.y - rawBox.min.y;
  if (Number.isFinite(rawHeight) && rawHeight > 0.1) root.scale.multiplyScalar(BLOCKY_HERO_HEIGHT / rawHeight);
  const g = new THREE.Group();
  g.add(root);
  const part = (name: string) => root.getObjectByName(name) || null;
  g.userData.head = part('head');
  g.userData.armL = part('arm-left');
  g.userData.armR = part('arm-right');
  g.userData.legL = part('leg-left');
  g.userData.legR = part('leg-right');
  g.userData.torso = part('torso');
  g.userData.isBlockyHero = true;
  g.userData.equipScarfFrac = 0.6; // マフラーは首の高さ(全身の約6割)に付ける
  g.userData.cineUseHeadNode = true; // 顔のアップ(cineCut 'face')は、頭の部品の位置と大きさを基準に撮る

  // 上着の色が装備のレベルで変わる仕組み(applyEquipTierTint)用。胴と両腕の材質に目印を付ける
  const torso: any = g.userData.torso;
  if (torso && torso.material) g.userData.equipTintMaterials = { main: torso.material };

  // 動き(AnimationMixer)。idle をずっと流し、攻撃などは1回だけ流して idle に戻す
  const mixer = new THREE.AnimationMixer(root);
  const actions: Record<string, any> = {};
  blockyHero.clips.forEach((clip: any) => { actions[clip.name] = mixer.clipAction(clip); });
  g.userData.blockyMixer = mixer;
  g.userData.blockyActions = actions;
  g.userData.blockyCurrent = null;
  playBlockyHeroClip(g, 'idle', { loop: true });
  g.userData.blockySkin = skin;
  if (skin !== BLOCKY_DEFAULT_SKIN) applyBlockySkin(g, skin);
  return g;
}

/**
 * 動きを切り替える。name は clip の名前('idle' 'walk' 'attack-melee-right' 'emote-yes' など)。
 * loop=false(既定)なら1回流して、終わったら idle に戻る。
 */
function playBlockyHeroClip(model: any, name: string, opts: { loop?: boolean } = {}): void {
  const ud = model && model.userData;
  if (!ud || !ud.blockyMixer || !ud.blockyActions) return;
  const next = ud.blockyActions[name];
  if (!next) return;
  const prev = ud.blockyCurrent;
  if (prev === next && opts.loop) return;
  next.reset();
  next.enabled = true;
  if (opts.loop) {
    next.setLoop(THREE.LoopRepeat, Infinity);
  } else {
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
  }
  if (prev && prev !== next) next.crossFadeFrom(prev, 0.08, false);
  next.play();
  ud.blockyCurrent = next;
  if (!opts.loop) {
    const idle = ud.blockyActions['idle'];
    const mixer = ud.blockyMixer;
    const onFinished = (e: any) => {
      if (e.action !== next) return;
      mixer.removeEventListener('finished', onFinished);
      if (idle && ud.blockyCurrent === next) {
        idle.reset(); idle.enabled = true; idle.setLoop(THREE.LoopRepeat, Infinity);
        idle.crossFadeFrom(next, 0.12, false); idle.play();
        ud.blockyCurrent = idle;
      }
    };
    mixer.addEventListener('finished', onFinished);
  }
}

/** 毎フレーム呼ぶ(updateCharacterPresentation から)。elapsedMs は performance.now() */
function updateBlockyHeroMixer(model: any, elapsedMs: number): void {
  const ud = model && model.userData;
  if (!ud || !ud.blockyMixer) return;
  const last = (typeof ud.blockyLastMs === 'number') ? ud.blockyLastMs : elapsedMs;
  ud.blockyLastMs = elapsedMs;
  const dt = Math.min(0.1, Math.max(0, (elapsedMs - last) / 1000));
  ud.blockyMixer.update(dt);
}

(window as any).loadBlockyHeroAssets = loadBlockyHeroAssets;
(window as any).buildBlockyHeroModel = buildBlockyHeroModel;
(window as any).playBlockyHeroClip = playBlockyHeroClip;
(window as any).updateBlockyHeroMixer = updateBlockyHeroMixer;
(window as any).isBlockyHeroEnabled = isBlockyHeroEnabled;
(window as any).applyBlockyHeroToPlayers = applyBlockyHeroToPlayers;
(window as any).BLOCKY_SKINS = BLOCKY_SKINS;
(window as any).sanitizeBlockySkin = sanitizeBlockySkin;
(window as any).loadBlockySkinTexture = loadBlockySkinTexture;
(window as any).applyBlockySkin = applyBlockySkin;
loadBlockyHeroAssets();
