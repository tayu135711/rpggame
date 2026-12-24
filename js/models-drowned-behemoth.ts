/* =========================================================
   models-drowned-behemoth.ts — 海の生物ボス「海苔塩ポセイドン」GLBモデル
   2026/12/16 追加(ユーザー依頼「海のポセイドンはお願いします」)

   素材: "The Drowned Behemoth" by Polyfork
         (https://polyfork.dev/asset/the-drowned-behemoth-base), CC BY 4.0
         (メッシュファイルは CC BY 4.0 でも配布。クレジット必須として扱う)
   配置: images/models/drowned-behemoth/drowned-behemoth.glb(約1.4MB)

   配置先: 無限の島30F最深部のボス「しんかいの主」の姿・名前差し替え
   (infinite-island.ts)。数値・技・報酬・解放条件・セーブ形式は現行値のまま。
   図鑑の分母は増やさない(新種登録なし。捕獲不可のまま)。

   方針(龍GLB / ロックゴーレムと同じ):
   ・モデル生成は同期。先読みが間に合えばGLB、間に合わなければ手組みの
     代替モデルを返す。戦闘中に差し替えない。読み込み失敗時も代替のまま。
   ・素材クリップは Idle / Walk / Run の3本のみ(攻撃・被弾・倒れるは無い)。
     攻撃は Run を攻撃時間に合わせて再生し、外側の既存モーション
     (接近・当たる瞬間・カメラは不変)と重ねる。被弾は Walk の短い再生+
     外側ののけぞり、倒れるは既存の倒れモーション+黒い霧に任せる
     (素材側の死亡クリップが無いため二重にはならない)。
   ・GLB本体は sw.js のプリキャッシュに入れない。必要なときに読み込む。
========================================================= */

// 2026/12/17 改名(ユーザー提案「海苔塩ポセイドンとか？」): 旧名「沈んだ海神ベヒモス」。
// 旧名で記録されたボス撃破回数は save.ts の RENAMED_MONSTER_NAMES で新名へ寄せる。
const BEHEMOTH_TYPE_NAME = '海苔塩ポセイドン';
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
          // 2026/12/18 修正(GLB読み込み失敗点検): scene の無い壊れた成功応答は
          // 成功扱いにせず、手組み姿のまま続ける。読み込み後の処理に失敗しても、
          // 未処理の例外で固まらず手組み姿で続ける。
          try {
            if (!gltf || !gltf.scene) { slot.failed = true; slot.loading = false; resolve(false); return; }
            slot.scene = gltf.scene;
            slot.clips = gltf.animations || [];
            slot.loading = false;
            resolve(true);
          } catch (_e) {
            slot.scene = null; slot.clips = [];
            slot.failed = true; slot.loading = false;
            resolve(false);
          }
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
 * 海苔塩ポセイドンのモデルを作る(無限の島30Fボスの build 差し替え用)。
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
  // 2026/12/24 追加(リリース前チェック3周目): bind poseの横幅(腕広げ約4.65)は
  // 待機実体(約2.05)の約2.27倍あり、フィールドで約8.5%低く、戦闘カメラが
  // 余分に引いていた。Idle実測寸法を付けて実体基準で正規化する。
  g.userData.measuredSize = { width: 2.05, height: 2.58, depth: 1.51, bottom: 0, centerX: 0.03 };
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
  mixer.update(0); // 生成直後の1回撮影でも待機姿勢を反映する(2026/12/21)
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
  // 2026/12/18 変更: reduced-motion で遅くするのは待機/歩行のループだけ。
  // 攻撃・被弾・倒れるクリップは手応えとして等速のまま残す。
  const loopKind = kind === 'idle' || kind === 'walk' || kind === 'swim';
  const reduced = loopKind && typeof window !== 'undefined' && typeof (window as any).matchMedia === 'function'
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
  if (!ud) return;
  if (!ud.behemothMixer) {
    // 代替モデル(手組み)でも必殺技の重ね動きは同じにする
    applyBehemothUltimatePose(model, elapsedMs);
    return;
  }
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
    // 2026/12/25 修正(周V): 決着後は必殺ため表示を残さず待機クリップへ戻す
    const charging = !ud.battleEndSettled && !ud.atkAnim && !ud.bossSkillChargeAnim && !ud.hitAnim
      && (!!ud.chargeGlow || ultCharged || (glowAgeMs >= 0 && glowAgeMs < 1200));
    if (charging && played.charge !== 'on') {
      played.charge = 'on';
      playBehemothClip(model, 'charge');
      // 必殺技の構え: 足元に海苔塩の渦を巻く(演出のみ)
      try { spawnBehemothUltimateFx(model, 'charge'); } catch (e) { /* 演出失敗で戦闘は止めない */ }
    } else if (!charging && played.charge === 'on') {
      played.charge = 'off';
      playBehemothClip(model, 'idle');
    }
  }
  const last = (typeof ud.behemothLastMs === 'number') ? ud.behemothLastMs : elapsedMs;
  ud.behemothLastMs = elapsedMs;
  const dt = Math.min(0.1, Math.max(0, (elapsedMs - last) / 1000));
  // 2026/12/20 監視係判断: 素材に死亡クリップが無く、撃破後も待機クリップが
  // 等速で回り続けていた。最後のセリフ(hold)中はゆっくり待機し、倒れ始め
  // (fall)からは再生速度を落として止め、外側の倒れ+黒い靄に任せる。
  if (ud.defeatAnim && ud.behemothCurrent) {
    if (ud.defeatAnim.phase === 'hold') {
      ud.behemothCurrent.timeScale = behemothClipPace('idle') * 0.6;
    } else {
      const cur = typeof ud.behemothCurrent.timeScale === 'number' ? ud.behemothCurrent.timeScale : 1;
      ud.behemothCurrent.timeScale = Math.max(0, cur - dt * 2.2);
    }
  }
  ud.behemothMixer.update(dt);
  // 必殺技の重ね動きはミキサー更新の後に足す(次のフレームで骨は素材姿勢へ戻る)
  applyBehemothUltimatePose(model, elapsedMs);
}


/* =========================================================
   海苔塩ポセイドン 必殺技モーション「海苔塩の大うずしお」
   (2026/12/17 追加、ユーザー依頼「必殺技モーションほしいな」)
   素材クリップは Idle/Walk/Run のみのため、外側のブレス必殺
   (1900ms・当たる瞬間0.42、不変)に、骨の部品単位の重ね動きと
   海苔・塩・うずしおの演出を重ねて専用モーションにする。
   構え(0〜0.30: 身を沈めて両腕を後ろへ回し、うずを巻く)
   →発動(0.30〜0.42: 両腕を大きく振り上げて前へ、海苔と塩が舞う)
   →余韻(0.42〜1: 揺れが収まる)。
   数値・判定・攻撃時間・当たる瞬間・カメラは変えない。
   戦闘中にモデルは差し替えない(代替モデルでも同じ重ね動き)。
========================================================= */
const BEHEMOTH_ULTIMATE = {
  durationMs: 1900, // ブレス必殺の攻撃時間(不変)
  strikeRatio: 0.42, // 当たる瞬間(不変)
  stanceEnd: 0.30,
  noriColor: 0x1d3b2a, // 海苔の深緑
  saltColor: 0xffffff, // 塩の白
  seaColor: 0x3fa7c4, // うずしおの海色
  maxParticles: 24,
};

function behemothReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof (window as any).matchMedia === 'function'
    && (window as any).matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 必殺技の重ねポーズ(純粋関数)。t は攻撃時間に対する 0〜1。 */
function computeBehemothUltimatePose(t: number, reducedMotion: boolean): {
  phase: string; armBack: number; armSweep: number; armSpread: number;
  headPitch: number; twistY: number; swayZ: number;
} {
  const amp = reducedMotion ? 0.35 : 1;
  const x = Math.max(0, Math.min(1, t));
  const smooth = (p: number) => { const c = Math.max(0, Math.min(1, p)); return c * c * (3 - 2 * c); };
  const stanceEnd = BEHEMOTH_ULTIMATE.stanceEnd;
  const strike = BEHEMOTH_ULTIMATE.strikeRatio;
  if (x < stanceEnd) {
    const p = smooth(x / stanceEnd);
    return { phase: 'stance', armBack: p * amp, armSweep: 0, armSpread: p * 0.5 * amp,
      headPitch: -p * 0.35 * amp, twistY: p * 0.22 * amp, swayZ: 0 };
  }
  if (x < strike) {
    const p = smooth((x - stanceEnd) / (strike - stanceEnd));
    return { phase: 'release', armBack: (1 - p) * amp, armSweep: p * amp,
      armSpread: (0.5 + p * 0.5) * amp, headPitch: (-0.35 + p * 0.75) * amp,
      twistY: (0.22 - p * 0.44) * amp, swayZ: 0 };
  }
  const p = (x - strike) / (1 - strike);
  const decay = Math.exp(-p * 3.2);
  return { phase: 'follow', armBack: 0, armSweep: decay * amp,
    armSpread: decay * amp, headPitch: 0.4 * decay * amp,
    twistY: -0.22 * decay * amp, swayZ: Math.sin(p * Math.PI * 3) * 0.06 * decay * amp };
}

/** 海苔・塩・うずしおの演出(足元の渦の輪+塩の粒+海苔の板)。判定には触れない。 */
function spawnBehemothUltimateFx(model: any, kind: 'charge' | 'release'): void {
  const bScene = (typeof window !== 'undefined') ? (window as any).battleScene : null;
  if (!model || !bScene || typeof THREE === 'undefined') return;
  const reduced = behemothReducedMotion();
  const density = (typeof (window as any).getEffectDensity === 'function') ? (window as any).getEffectDensity() : 1;
  const group = new THREE.Group();
  group.position.copy(model.position);
  group.position.y = 0.04;
  const rings: any[] = [];
  const ringDefs = [
    { inner: 0.55, outer: 0.78, color: BEHEMOTH_ULTIMATE.seaColor, opacity: 0.55 },
    { inner: 0.85, outer: 1.02, color: BEHEMOTH_ULTIMATE.noriColor, opacity: 0.6 },
    { inner: 1.12, outer: 1.24, color: BEHEMOTH_ULTIMATE.saltColor, opacity: 0.5 },
  ];
  ringDefs.forEach((def) => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(def.inner, def.outer, 36),
      new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: def.opacity, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);
    rings.push(ring);
  });
  // 塩の粒(白)と海苔の板(深緑の薄板)が渦を巻いて上がる
  const saltCount = Math.max(4, Math.min(16, Math.round((reduced ? 8 : 16) * density)));
  const noriCount = Math.max(2, Math.min(8, Math.round((reduced ? 4 : 8) * density)));
  const parts: any[] = [];
  const saltMat = new THREE.MeshBasicMaterial({ color: BEHEMOTH_ULTIMATE.saltColor, transparent: true, opacity: 0.95 });
  for (let i = 0; i < saltCount; i++) {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.045), saltMat);
    m.userData.angle = (i / saltCount) * Math.PI * 2;
    m.userData.radius = 0.7 + (i % 4) * 0.18;
    m.userData.rise = 0.9 + (i % 3) * 0.35;
    group.add(m); parts.push(m);
  }
  const noriMat = new THREE.MeshBasicMaterial({ color: BEHEMOTH_ULTIMATE.noriColor, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  for (let i = 0; i < noriCount; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.24), noriMat);
    m.userData.angle = (i / noriCount) * Math.PI * 2 + 0.4;
    m.userData.radius = 0.95 + (i % 3) * 0.22;
    m.userData.rise = 0.7 + (i % 3) * 0.3;
    group.add(m); parts.push(m);
  }
  bScene.add(group);
  const duration = kind === 'charge' ? 1050 : 1150;
  const start = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const battleAtStart = (window as any).battleState;
  const spin = reduced ? 1.2 : (kind === 'charge' ? 3.2 : 5.2);
  const animate = () => {
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const t = (now - start) / duration;
    if (t >= 1 || (battleAtStart && (window as any).battleState !== battleAtStart)) {
      try {
        bScene.remove(group);
        const disposeFn = (window as any).disposeModel;
        if (disposeFn) disposeFn(group);
      } catch (e) { /* 演出の片付け失敗で戦闘は止めない */ }
      return;
    }
    const expand = kind === 'charge' ? (0.7 + t * 0.5) : (0.8 + t * 1.5);
    rings.forEach((ring, i) => {
      ring.scale.setScalar(expand * (1 + i * 0.08));
      ring.rotation.z = (i % 2 ? -1 : 1) * t * spin * 0.6;
      ring.material.opacity = ringDefs[i]!.opacity * (1 - t);
    });
    parts.forEach((m) => {
      const a = m.userData.angle + t * spin;
      const r = m.userData.radius * expand;
      m.position.set(Math.cos(a) * r, 0.15 + t * m.userData.rise * 1.6, Math.sin(a) * r);
      m.rotation.x = t * (reduced ? 1 : 4);
      m.rotation.y = a;
      if (m.material) m.material.opacity = 0.95 * (1 - t);
    });
    requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);
}

/** 骨(代替モデルでは腕・頭メッシュ)へ必殺技の重ね動きを足す。ミキサー更新後に呼ぶ。 */
function applyBehemothUltimatePose(model: any, elapsedMs: number): void {
  const ud = model && model.userData;
  if (!ud) return;
  const atk = ud.atkAnim;
  if (!atk || !atk.bossUltimate || typeof atk.start !== 'number') return;
  const duration = typeof atk.duration === 'number' && atk.duration > 0 ? atk.duration : BEHEMOTH_ULTIMATE.durationMs;
  const t = (elapsedMs - atk.start) / duration;
  if (t < 0 || t > 1) return;
  // 必殺技の体の動きは手応えとして残す(reduced-motionで止めるのは画面全体のゆれ/フラッシュだけ)
  const pose = computeBehemothUltimatePose(t, false);
  const armL = ud.armL; const armR = ud.armR; const head = ud.head || ud.headGroup;
  // 構え: 両腕を後ろへ回して開く / 発動: 大きく振り上げて前へ振り下ろす
  const armX = pose.armBack * 0.9 - pose.armSweep * 1.5;
  if (armL && armL.rotation) { armL.rotation.x += armX; armL.rotation.z += pose.armSpread * 0.55; }
  if (armR && armR.rotation) { armR.rotation.x += armX; armR.rotation.z -= pose.armSpread * 0.55; }
  if (head && head.rotation) head.rotation.x += pose.headPitch;
  model.rotation.y += pose.twistY * 0.35;
  model.rotation.z += pose.swayZ;
  // 発動の瞬間(当たる瞬間)に海苔塩の渦を一度だけ出す
  const played = ud.behemothPlayedFor || (ud.behemothPlayedFor = {});
  if (t >= BEHEMOTH_ULTIMATE.strikeRatio && played.ultimateFx !== atk.start) {
    played.ultimateFx = atk.start;
    try { spawnBehemothUltimateFx(model, 'release'); } catch (e) { /* 演出失敗で戦闘は止めない */ }
  }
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
(window as any).BEHEMOTH_ULTIMATE = BEHEMOTH_ULTIMATE;
(window as any).computeBehemothUltimatePose = computeBehemothUltimatePose;
(window as any).spawnBehemothUltimateFx = spawnBehemothUltimateFx;
(window as any).applyBehemothUltimatePose = applyBehemothUltimatePose;
