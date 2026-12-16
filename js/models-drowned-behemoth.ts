/* =========================================================
   models-drowned-behemoth.ts — 海の生物ボス「沈んだ海神ベヒモス」GLBモデル
   2026/12/16 追加(ユーザー依頼「海のポセイドンはお願いします」)

   素材: "The Drowned Behemoth" by Polyfork
         (https://polyfork.dev/asset/the-drowned-behemoth-base), CC BY 4.0
         (メッシュファイルは CC BY 4.0 でも配布。クレジット必須として扱う)
   配置: images/models/drowned-behemoth/drowned-behemoth.glb(約1.4MB)

   配置先: 無限の島30F最深部のボス「しんかいの主」の姿・名前差し替え
   (infinite-island.ts)。数値・技・報酬・解放条件・セーブ形式は現行値のまま。
   図鑑の分母は増やさない(新種登録なし。捕獲不可のまま)。

   方針(龍GLB / ロックチョコゴーレムと同じ):
   ・モデル生成は同期。先読みが間に合えばGLB、間に合わなければ手組みの
     代替モデルを返す。戦闘中に差し替えない。読み込み失敗時も代替のまま。
   ・素材クリップは Idle / Walk / Run の3本のみ(攻撃・被弾・倒れるは無い)。
     攻撃は Run を攻撃時間に合わせて再生し、外側の既存モーション
     (接近・当たる瞬間・カメラは不変)と重ねる。被弾は Walk の短い再生+
     外側ののけぞり、倒れるは既存の倒れモーション+黒い霧に任せる
     (素材側の死亡クリップが無いため二重にはならない)。
   ・GLB本体は sw.js のプリキャッシュに入れない。必要なときに読み込む。
========================================================= */

const BEHEMOTH_TYPE_NAME = '沈んだ海神ベヒモス';
const BEHEMOTH_GLB_URL = 'images/models/drowned-behemoth/drowned-behemoth.glb';
// 素材の実寸は高さ約3.18m・横幅約5.68m(長い腕)。戦闘・フィールド側の
// 正規化で最終倍率が決まるため、ここでは高さ2.6へそろえるだけにする。
const BEHEMOTH_HEIGHT = 2.6;

const behemothAsset: { scene: any; clips: any[]; loading: boolean; failed: boolean; promise: Promise<boolean> | null } =
  { scene: null, clips: [], loading: false, failed: false, promise: null };

/** GLBを先読みする(1回だけ)。終わるまでは buildBehemothModel が代替を返す */
function preloadBehemothGlb(): Promise<boolean> {
  const slot = behemothAsset;
  if (slot.scene) return Promise.resolve(true);
  if (slot.promise) return slot.promise;
  if (slot.failed) return Promise.resolve(false);
  if (typeof THREE === 'undefined' || typeof (THREE as any).GLTFLoader !== 'function') {
    slot.failed = true;
    return Promise.resolve(false);
  }
  slot.loading = true;
  slot.promise = new Promise<boolean>((resolve) => {
    try {
      const loader = new (THREE as any).GLTFLoader();
      loader.load(
        BEHEMOTH_GLB_URL,
        (gltf: any) => {
          slot.scene = gltf.scene;
          slot.clips = gltf.animations || [];
          slot.loading = false;
          resolve(true);
        },
        undefined,
        () => { slot.failed = true; slot.loading = false; resolve(false); },
      );
    } catch (_e) {
      slot.failed = true; slot.loading = false;
      resolve(false);
    }
  });
  return slot.promise;
}

/** 素材が読み込み済みか(常駐モデルの作り直し判定用) */
function isBehemothAssetReady(): boolean {
  return !!behemothAsset.scene;
}

/** 骨つきモデルを骨ごと複製する(models-stone-golem.ts と同じ作法) */
function cloneBehemothScene(scene: any): any {
  const clone = scene.clone(true);
  const boneMap = new Map<any, any>();
  const srcBones: any[] = [];
  const dstBones: any[] = [];
  scene.traverse((o: any) => { if (o && o.isBone) srcBones.push(o); });
  clone.traverse((o: any) => { if (o && o.isBone) dstBones.push(o); });
  srcBones.forEach((bone: any, i: number) => { if (dstBones[i]) boneMap.set(bone, dstBones[i]); });
  clone.traverse((o: any) => {
    if (o && o.isSkinnedMesh && o.skeleton) {
      const bones = o.skeleton.bones.map((b: any) => boneMap.get(b) || b);
      o.bind(new THREE.Skeleton(bones, o.skeleton.boneInverses), o.matrixWorld);
    }
    if (o && o.isMesh && o.material) {
      o.material = Array.isArray(o.material) ? o.material.map((m: any) => m.clone()) : o.material.clone();
      // 暗い迷宮(無限の島30F)でも姿が沈まないよう、深海色の発光を少しだけ足す
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m: any) => { if (m && m.emissive) { m.emissive.setHex(0x142a33); m.emissiveIntensity = 0.35; } });
      o.castShadow = true;
      o.receiveShadow = true;
      // 輪郭線(enhanceCharacterModel)は骨なし複製で bind pose の塊になるため付けない
      o.userData.skipCharacterPolish = true;
    }
  });
  return clone;
}

/** 先読みが間に合わないときの手組み代替(膨れた胴・長い腕・金色の目) */
function buildBehemothFallback(): any {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x6f7f6a, flatShading: true, roughness: 0.9, emissive: 0x14261e, emissiveIntensity: 0.45 });
  const belly = new THREE.MeshStandardMaterial({ color: 0x9aa58a, flatShading: true, roughness: 0.9, emissive: 0x1c2a20, emissiveIntensity: 0.4 });
  const add = (geo: any, mat: any, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
    return m;
  };
  add(new THREE.SphereGeometry(0.95, 10, 8), skin, 0, 1.35, 0).scale.set(1.15, 1.05, 0.85); // 膨れた胴
  add(new THREE.SphereGeometry(0.72, 10, 8), belly, 0, 1.1, 0.42).scale.set(1.0, 0.95, 0.6); // 腹
  add(new THREE.SphereGeometry(0.42, 9, 7), skin, 0, 2.35, 0.1).scale.set(1.15, 0.8, 0.9); // 頭
  const armL = add(new THREE.CylinderGeometry(0.17, 0.24, 2.1, 7), skin, -1.35, 1.05, 0);
  armL.rotation.z = 0.18;
  const armR = add(new THREE.CylinderGeometry(0.17, 0.24, 2.1, 7), skin, 1.35, 1.05, 0);
  armR.rotation.z = -0.18;
  const legL = add(new THREE.CylinderGeometry(0.26, 0.3, 0.7, 7), skin, -0.45, 0.35, 0);
  const legR = add(new THREE.CylinderGeometry(0.26, 0.3, 0.7, 7), skin, 0.45, 0.35, 0);
  // 敵ボスの目は金色(現行方針)。ダークモンブランのピンクは対象外で不変。
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffc94d });
  [-0.18, 0.18].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeMat);
    eye.position.set(x, 2.42, 0.46);
    g.add(eye);
  });
  g.userData.armL = armL;
  g.userData.armR = armR;
  g.userData.legL = legL;
  g.userData.legR = legR;
  g.userData.isBehemothFallback = true;
  g.userData.noHeldWeapon = true;
  return g;
}

/**
 * 沈んだ海神ベヒモスのモデルを作る(無限の島30Fボスの build 差し替え用)。
 * 先読み済みならGLB、まだなら代替モデルを返す(戦闘中に差し替えない)。
 */
function buildBehemothModel(): any {
  const slot = behemothAsset;
  if (!slot.scene) {
    preloadBehemothGlb(); // 先読み開始。今回は代替のまま
    const fallback = buildBehemothFallback();
    fallback.userData.assetFallbackPending = 'behemoth';
    return fallback;
  }
  const root = cloneBehemothScene(slot.scene);
  const rawBox = new THREE.Box3().setFromObject(root);
  const rawHeight = rawBox.max.y - rawBox.min.y;
  if (Number.isFinite(rawHeight) && rawHeight > 0.1) {
    const s = BEHEMOTH_HEIGHT / rawHeight;
    root.scale.multiplyScalar(s);
    root.position.y = -rawBox.min.y * s;
    root.position.x = -(rawBox.min.x + rawBox.max.x) / 2 * s;
    root.position.z = -(rawBox.min.z + rawBox.max.z) / 2 * s;
  }
  const g = new THREE.Group();
  g.add(root);
  g.userData.isBehemoth = true;
  g.userData.noHeldWeapon = true;
  // 手足の自動追加(ensureModelArmNodes)を防ぐ。素材の骨を指す。
  const bone = (name: string) => root.getObjectByName(name) || null;
  const dummy = () => { const o = new THREE.Object3D(); g.add(o); return o; };
  g.userData.armL = bone('LeftArm') || dummy();
  g.userData.armR = bone('RightArm') || dummy();
  g.userData.legL = bone('LeftFoot') || dummy();
  g.userData.legR = bone('RightFoot') || dummy();
  g.userData.head = bone('Head') || dummy();
  g.userData.headGroup = g.userData.head;

  const mixer = new THREE.AnimationMixer(root);
  const actions: Record<string, any> = {};
  slot.clips.forEach((clip: any) => { actions[clip.name] = mixer.clipAction(clip); });
  g.userData.behemothMixer = mixer;
  g.userData.behemothActions = actions;
  g.userData.behemothCurrent = null;
  g.userData.behemothPlayedFor = {};
  playBehemothClip(g, 'idle');
  return g;
}

// 素材クリップは Idle / Walk / Run のみ。場面への割り当て:
// 待機=Idle(ゆっくり)、攻撃=Run(突進。攻撃時間に合わせて再生速度を調整し
// 当たる瞬間は外側モーションのまま)、被弾=Walk(短く。のけぞりは外側)、
// ため・勝利=Idle、倒れる=Idleを止めて既存の倒れ+黒い霧に任せる。
const BEHEMOTH_CLIPS: Record<string, string> = {
  idle: 'Idle', attack: 'Run', hit: 'Walk', charge: 'Idle', joy: 'Idle', walk: 'Walk', run: 'Run',
};
const BEHEMOTH_PACE: Record<string, number> = {
  idle: 0.7, charge: 0.55, joy: 0.8, walk: 0.8, run: 0.9,
};
function behemothClipPace(kind: string): number {
  const base = BEHEMOTH_PACE[kind] ?? 1;
  const reduced = typeof window !== 'undefined' && typeof (window as any).matchMedia === 'function'
    && (window as any).matchMedia('(prefers-reduced-motion: reduce)').matches;
  return reduced ? base * 0.75 : base;
}

function playBehemothClip(model: any, kind: string, durationMs?: number): void {
  const ud = model && model.userData;
  if (!ud || !ud.behemothMixer || !ud.behemothActions) return;
  const clipName = BEHEMOTH_CLIPS[kind];
  if (!clipName) return;
  const next = ud.behemothActions[clipName];
  if (!next) return;
  const prev = ud.behemothCurrent;
  if ((kind === 'idle' || kind === 'charge' || kind === 'walk' || kind === 'run') && prev === next) return;
  next.reset();
  next.enabled = true;
  const clipDur = next.getClip ? next.getClip().duration : 0;
  next.timeScale = (durationMs && durationMs > 0 && clipDur > 0)
    ? Math.max(0.35, Math.min(2.5, clipDur / (durationMs / 1000)))
    : behemothClipPace(kind);
  if (kind === 'idle' || kind === 'walk' || kind === 'run' || kind === 'charge') {
    next.setLoop(THREE.LoopRepeat, Infinity);
  } else {
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
  }
  if (prev && prev !== next) next.crossFadeFrom(prev, 0.25, false);
  next.play();
  ud.behemothCurrent = next;
  if (kind !== 'idle' && kind !== 'walk' && kind !== 'run' && kind !== 'charge') {
    const idle = ud.behemothActions[BEHEMOTH_CLIPS.idle!];
    const mixer = ud.behemothMixer;
    const onFinished = (e: any) => {
      if (e.action !== next) return;
      mixer.removeEventListener('finished', onFinished);
      if (idle && ud.behemothCurrent === next) {
        idle.reset(); idle.enabled = true; idle.timeScale = behemothClipPace('idle');
        idle.setLoop(THREE.LoopRepeat, Infinity);
        idle.crossFadeFrom(next, 0.3, false); idle.play();
        ud.behemothCurrent = idle;
      }
    };
    mixer.addEventListener('finished', onFinished);
  }
}

/** 毎フレーム呼ぶ(updateCharacterPresentation から)。数値・当たる瞬間は変えない。 */
function updateBehemothMixer(model: any, elapsedMs: number): void {
  const ud = model && model.userData;
  if (!ud || !ud.behemothMixer) return;
  if (ud.fainted) { ud.behemothLastMs = elapsedMs; return; }
  const played = ud.behemothPlayedFor || (ud.behemothPlayedFor = {});
  const trigger = (anim: any, kind: string) => {
    if (!anim || typeof anim.start !== 'number') return;
    if (played[kind] === anim.start) return;
    played[kind] = anim.start;
    playBehemothClip(model, kind, typeof anim.duration === 'number' ? anim.duration : undefined);
  };
  if (!ud.defeatAnim) {
    trigger(ud.atkAnim, 'attack');
    const atk = ud.atkAnim;
    const atkActive = !!(atk && typeof atk.start === 'number'
      && elapsedMs < atk.start + (typeof atk.duration === 'number' && atk.duration > 0 ? atk.duration : 1150));
    if (atkActive && ud.hitAnim && typeof ud.hitAnim.start === 'number') {
      played.hit = ud.hitAnim.start;
    } else {
      trigger(ud.hitAnim, 'hit');
    }
    if (ud.victoryAnim && played.joy !== ud.victoryAnim.start) {
      played.joy = ud.victoryAnim.start;
      playBehemothClip(model, 'joy');
    }
    const bs: any = (typeof window !== 'undefined') ? (window as any).battleState : null;
    const ultCharged = !!(bs && Array.isArray(bs.enemies) && bs.enemies.some((e: any) => e && e.ultimateCharged
      && (e.mesh === model || (typeof (window as any).enemyMeshFor === 'function' && (window as any).enemyMeshFor(e) === model))));
    if (ud.hitAnim) played.charge = 'off';
    const glowAgeMs = (bs && typeof ud.bossChargeGlowAt === 'number') ? elapsedMs - ud.bossChargeGlowAt : -1;
    const charging = !ud.atkAnim && !ud.bossSkillChargeAnim && !ud.hitAnim
      && (!!ud.chargeGlow || ultCharged || (glowAgeMs >= 0 && glowAgeMs < 1200));
    if (charging && played.charge !== 'on') {
      played.charge = 'on';
      playBehemothClip(model, 'charge');
    } else if (!charging && played.charge === 'on') {
      played.charge = 'off';
      playBehemothClip(model, 'idle');
    }
  }
  const last = (typeof ud.behemothLastMs === 'number') ? ud.behemothLastMs : elapsedMs;
  ud.behemothLastMs = elapsedMs;
  const dt = Math.min(0.1, Math.max(0, (elapsedMs - last) / 1000));
  ud.behemothMixer.update(dt);
}

(window as any).BEHEMOTH_TYPE_NAME = BEHEMOTH_TYPE_NAME;
(window as any).preloadBehemothGlb = preloadBehemothGlb;
(window as any).isBehemothAssetReady = isBehemothAssetReady;
(window as any).buildBehemothModel = buildBehemothModel;
(window as any).buildBehemothFallback = buildBehemothFallback;
(window as any).playBehemothClip = playBehemothClip;
(window as any).updateBehemothMixer = updateBehemothMixer;
(window as any).BEHEMOTH_PACE = BEHEMOTH_PACE;
(window as any).behemothClipPace = behemothClipPace;
