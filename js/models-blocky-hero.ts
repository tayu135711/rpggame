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

const blockyHero: { scene: any; clips: any[]; loading: boolean; failed: boolean } = { scene: null, clips: [], loading: false, failed: false };

/** モデルを読み込む(1回だけ)。終わるまでは buildBlockyHeroModel が null を返す */
function loadBlockyHeroAssets(): Promise<boolean> {
  if (blockyHero.scene) return Promise.resolve(true);
  if (blockyHero.loading || blockyHero.failed) return Promise.resolve(false);
  if (typeof THREE === 'undefined' || typeof (THREE as any).GLTFLoader !== 'function') {
    blockyHero.failed = true;
    return Promise.resolve(false);
  }
  blockyHero.loading = true;
  return new Promise<boolean>((resolve) => {
    try {
      const loader = new (THREE as any).GLTFLoader();
      loader.load(
        BLOCKY_HERO_URL,
        (gltf: any) => {
          blockyHero.scene = gltf.scene;
          blockyHero.clips = gltf.animations || [];
          blockyHero.loading = false;
          resolve(true);
        },
        undefined,
        () => { blockyHero.failed = true; blockyHero.loading = false; resolve(false); },
      );
    } catch (_e) {
      blockyHero.failed = true; blockyHero.loading = false;
      resolve(false);
    }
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
function buildBlockyHeroModel(_opts?: any): any | null {
  if (!isBlockyHeroEnabled()) return null;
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
loadBlockyHeroAssets();
