/* =========================================================
   models-stone-golem.ts — 裏ボス「ロックゴーレム」GLBモデル
   2026/12/13 追加

   素材: "Stone Golem" by vinish.dev
         (https://vinish.dev/free-3d-models/), CC BY 4.0
   配置: images/models/stone-golem/stone-golem.glb(約2.6MB、属性を量子化して軽量化済み)

   方針(Food_Monsters / 龍GLBと同じ):
   ・モデル生成は同期のまま。先読みが間に合えばGLBモデル、
     間に合わなければ手組みモデルを返す。戦闘中に差し替えない。
     読み込み失敗時も手組みモデルのまま最後まで戦う。
   ・先読みはステージ12ボスの間に入った時点と、赤いゲート出現時に始める。
   ・骨つきモデルは骨ごと複製し、材質も個体ごとに複製する。
   ・外側は既存の戦闘モーション(接近・当たる瞬間・カメラは不変)、
     内側は素材のアニメーション(Idle / Walk / Run / Attack / Roar / Die)を
     AnimationMixer で再生する。ため中は Roar で予告する。
   ・GLB本体は sw.js のプリキャッシュに入れない(容量のため)。
     必要なときに読み込んで実行時キャッシュに任せる。
========================================================= */

const STONE_GOLEM_TYPE_NAME = 'ロックゴーレム';
const STONE_GOLEM_GLB_URL = 'images/models/stone-golem/stone-golem.glb';
const STONE_GOLEM_HEIGHT = 2.3;

const stoneGolemAsset: { scene: any; clips: any[]; loading: boolean; failed: boolean; promise: Promise<boolean> | null } =
  { scene: null, clips: [], loading: false, failed: false, promise: null };

/** GLBを先読みする(1回だけ)。終わるまでは buildStoneGolemModel が手組みを返す */
function preloadStoneGolemGlb(): Promise<boolean> {
  const slot = stoneGolemAsset;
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
        STONE_GOLEM_GLB_URL,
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

/** 素材が読み込み済みか(島住民・追従など常駐モデルの作り直し判定用) */
function isStoneGolemAssetReady(): boolean {
  return !!stoneGolemAsset.scene;
}

/** 骨つきモデルを骨ごと複製する(models-food-monsters.ts と同じ作法) */
function cloneStoneGolemScene(scene: any): any {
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
      // 色の出し方(2026/12/13 ユーザー指摘「色が付いていないのでは」への修正):
      // テクスチャ自体は明るい灰色だが、Rock / Fur は頂点カラー
      // (平均0.1〜0.2の暗い茶・緑)が乗算されるため、そのままだと
      // 黒く沈んで色が読めない。頂点カラーの色味(岩の茶・苔の緑)は
      // 残したまま、材質色を1より大きくして持ち上げる。
      // Glow_Core / Crystal は素材本来の青い自己発光を残して強める
      // (以前は全材質を灰色の自己発光で上書きし、青が消えていた)。
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => {
        if (!m) return;
        if (m.name === 'Glow_Core') {
          if (m.emissive && typeof m.emissive.setRGB === 'function') {
            m.emissive.setRGB(0.05, 0.75, 1.0);
            m.emissiveIntensity = 1.35;
          }
          if (m.color && typeof m.color.setRGB === 'function') m.color.setRGB(0.05, 0.35, 0.5);
        } else if (m.name === 'Crystal') {
          if (m.emissive && typeof m.emissive.setRGB === 'function') {
            m.emissive.setRGB(0.02, 0.35, 0.55);
            m.emissiveIntensity = 1.1;
          }
          if (m.color && typeof m.color.setRGB === 'function') m.color.setRGB(0.25, 0.75, 0.95);
        } else if (m.name === 'Fur') {
          if (m.color && typeof m.color.setRGB === 'function') m.color.setRGB(2.4, 2.2, 2.6);
          if (m.emissive && typeof m.emissive.setHex === 'function') {
            m.emissive.setHex(0x1d2b16);
            m.emissiveIntensity = 0.5;
          }
        } else {
          // Rock(その他も含む): 茶みのある岩肌を持ち上げる
          if (m.color && typeof m.color.setRGB === 'function') m.color.setRGB(3.4, 3.1, 2.8);
          if (m.emissive && typeof m.emissive.setHex === 'function') {
            m.emissive.setHex(0x2e2a24);
            m.emissiveIntensity = 0.5;
          }
        }
      });
      o.castShadow = true;
      o.receiveShadow = true;
      // 輪郭線(enhanceCharacterModel)は骨なし複製で bind pose の塊になるため付けない
      o.userData.skipCharacterPolish = true;
    }
  });
  return clone;
}

/** 先読みが間に合わないときの手組みゴーレム(岩の体・太い腕・光る目) */
function buildStoneGolemFallback(): any {
  const g = new THREE.Group();
  const rock = new THREE.MeshStandardMaterial({ color: 0x9a8d7d, flatShading: true, roughness: 0.95, emissive: 0x2e2a24, emissiveIntensity: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x6f7a68, flatShading: true, roughness: 0.95, emissive: 0x1d2b16, emissiveIntensity: 0.5 });
  const add = (geo: any, mat: any, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
    return m;
  };
  add(new THREE.DodecahedronGeometry(0.62, 0), rock, 0, 1.25, 0).scale.set(1.15, 1.05, 0.8); // 胴
  add(new THREE.DodecahedronGeometry(0.34, 0), dark, 0, 2.0, 0); // 頭
  const armL = add(new THREE.DodecahedronGeometry(0.34, 0), rock, -0.85, 1.15, 0);
  armL.scale.set(0.8, 1.7, 0.8);
  const armR = add(new THREE.DodecahedronGeometry(0.34, 0), rock, 0.85, 1.15, 0);
  armR.scale.set(0.8, 1.7, 0.8);
  const legL = add(new THREE.DodecahedronGeometry(0.3, 0), dark, -0.38, 0.32, 0); legL.scale.set(0.85, 1.1, 0.85); // 脚
  const legR = add(new THREE.DodecahedronGeometry(0.3, 0), dark, 0.38, 0.32, 0); legR.scale.set(0.85, 1.1, 0.85);
  // 胸の青い核(GLB版の Glow_Core に対応)
  const core = add(new THREE.OctahedronGeometry(0.2, 0),
    new THREE.MeshStandardMaterial({ color: 0x1a7fa8, emissive: 0x0d8fc7, emissiveIntensity: 1.2, flatShading: true, roughness: 0.3 }),
    0, 1.35, 0.48);
  core.scale.set(1, 1.35, 0.7);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x7fe3ff });
  [-0.13, 0.13].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
    eye.position.set(x, 2.05, 0.3);
    g.add(eye);
  });
  g.userData.armL = armL;
  g.userData.armR = armR;
  g.userData.legL = legL;
  g.userData.legR = legR;
  g.userData.isStoneGolemFallback = true;
  // 2026/12/13 ユーザー指示: 素材の攻撃モーションがあるので剣などを持たせない
  g.userData.noHeldWeapon = true;
  g.userData.bossSkillChargeKind = 'golem';
  return g;
}

/**
 * ロックゴーレムのモデルを作る(ENEMY_TYPES の build)。
 * 先読み済みならGLB、まだなら手組みモデルを返す(戦闘中に差し替えない)。
 */
function buildStoneGolemModel(): any {
  const slot = stoneGolemAsset;
  if (!slot.scene) {
    preloadStoneGolemGlb(); // 先読み開始。今回は手組みのまま
    const fallback = buildStoneGolemFallback();
    // 常駐モデル(島住民・追従・図鑑・冷蔵庫)が素材到着後に作り直せるよう目印を付ける
    fallback.userData.assetFallbackPending = 'golem';
    return fallback;
  }
  const root = cloneStoneGolemScene(slot.scene);
  const rawBox = new THREE.Box3().setFromObject(root);
  const rawHeight = rawBox.max.y - rawBox.min.y;
  if (Number.isFinite(rawHeight) && rawHeight > 0.1) {
    const s = STONE_GOLEM_HEIGHT / rawHeight;
    root.scale.multiplyScalar(s);
    root.position.y = -rawBox.min.y * s;
    root.position.x = -(rawBox.min.x + rawBox.max.x) / 2 * s;
    root.position.z = -(rawBox.min.z + rawBox.max.z) / 2 * s;
  }
  const g = new THREE.Group();
  g.add(root);
  g.userData.isStoneGolem = true;
  g.userData.noHeldWeapon = true;
  g.userData.bossSkillChargeKind = 'golem';
  // 手足の自動追加(ensureModelArmNodes)を防ぐ。素材の骨を指す。
  const bone = (name: string) => root.getObjectByName(name) || null;
  const dummy = () => { const o = new THREE.Object3D(); g.add(o); return o; };
  g.userData.armL = bone('Arm_L') || dummy();
  g.userData.armR = bone('Arm_R') || dummy();
  g.userData.legL = bone('Foot_L') || dummy();
  g.userData.legR = bone('Foot_R') || dummy();
  g.userData.head = bone('Head') || dummy();
  g.userData.headGroup = g.userData.head;

  const mixer = new THREE.AnimationMixer(root);
  const actions: Record<string, any> = {};
  slot.clips.forEach((clip: any) => { actions[clip.name] = mixer.clipAction(clip); });
  g.userData.golemMixer = mixer;
  g.userData.golemActions = actions;
  g.userData.golemCurrent = null;
  g.userData.golemPlayedFor = {};
  playStoneGolemClip(g, 'idle');
  mixer.update(0); // 生成直後の1回撮影でも待機姿勢を反映する(2026/12/21)
  return g;
}

// 2026/12/16 ユーザー依頼: ゴーレムももっとゆっくりにして威厳を出す。
// 常駐クリップの再生速度倍率。待機・歩行・走行・咆哮(構え)を重く大きくし、
// 速い刻みをなくす。攻撃・死亡など長さ指定(durationMs)で着弾・終了時刻に
// 合わせるクリップには掛けない(攻撃時間・当たる瞬間は不変)。
// 周期の目安: Idle 3秒→約4.6秒、Walk 1.7秒→約2.4秒、Run 0.95秒→約1.1秒、
// Roar 2.6秒→約3.5秒。
const STONE_GOLEM_MOTION_PACE: Record<string, number> = {
  idle: 0.65, walk: 0.7, run: 0.85, charge: 0.75, joy: 0.75, hit: 0.85,
};
function stoneGolemClipPace(kind: string): number {
  const base = STONE_GOLEM_MOTION_PACE[kind] ?? 1;
  // 2026/12/18 変更: reduced-motion で遅くするのは待機/歩行のループだけ。
  // 攻撃・被弾・倒れるクリップは手応えとして等速のまま残す。
  const loopKind = kind === 'idle' || kind === 'walk';
  const reduced = loopKind && typeof window !== 'undefined' && typeof (window as any).matchMedia === 'function'
    && (window as any).matchMedia('(prefers-reduced-motion: reduce)').matches;
  return reduced ? base * 0.75 : base;
}

const STONE_GOLEM_CLIPS: Record<string, string> = {
  idle: 'Idle', attack: 'Attack', hit: 'Roar', death: 'Die', joy: 'Roar', charge: 'Roar', walk: 'Walk',
  // 2026/12/16 追加(ユーザー決定): 素材にあったが未使用だった Run を、
  // 味方追従で主人公のダッシュ・追いつき時に party.ts が速度しきい値で選ぶ。
  run: 'Run',
};

/**
 * 素材のアニメーションを切り替える。
 * kind: 'idle' | 'attack' | 'hit' | 'death' | 'joy' | 'charge' | 'walk' | 'run'
 * durationMs を渡すと、その長さに合うよう再生速度を調整する。
 * death は最後の姿勢で止め、それ以外は終わったら待機へ戻る。
 */
function playStoneGolemClip(model: any, kind: string, durationMs?: number): void {
  const ud = model && model.userData;
  if (!ud || !ud.golemMixer || !ud.golemActions) return;
  const clipName = STONE_GOLEM_CLIPS[kind];
  if (!clipName) return;
  const next = ud.golemActions[clipName];
  if (!next) return;
  const prev = ud.golemCurrent;
  // 繰り返しクリップは同じものを再指定されても位相を巻き戻さない
  // (walk/run は追従側が状態変化時だけ呼ぶが、念のためここでも守る)
  if ((kind === 'idle' || kind === 'charge' || kind === 'walk' || kind === 'run') && prev === next) return;
  next.reset();
  next.enabled = true;
  const clipDur = next.getClip ? next.getClip().duration : 0;
  next.timeScale = (durationMs && durationMs > 0 && clipDur > 0)
    ? Math.max(0.35, Math.min(2.5, clipDur / (durationMs / 1000)))
    : stoneGolemClipPace(kind);
  if (kind === 'idle' || kind === 'walk' || kind === 'run' || kind === 'charge') {
    next.setLoop(THREE.LoopRepeat, Infinity);
  } else {
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
  }
  if (prev && prev !== next) next.crossFadeFrom(prev, 0.25, false); // ゆっくりした切り替えで余韻を残す
  next.play();
  ud.golemCurrent = next;
  if (kind !== 'idle' && kind !== 'death' && kind !== 'walk' && kind !== 'run' && kind !== 'charge') {
    const idle = ud.golemActions[STONE_GOLEM_CLIPS.idle!];
    const mixer = ud.golemMixer;
    const onFinished = (e: any) => {
      if (e.action !== next) return;
      mixer.removeEventListener('finished', onFinished);
      if (idle && ud.golemCurrent === next) {
        idle.reset(); idle.enabled = true; idle.timeScale = stoneGolemClipPace('idle');
        idle.setLoop(THREE.LoopRepeat, Infinity);
        idle.crossFadeFrom(next, 0.3, false); idle.play();
        ud.golemCurrent = idle;
      }
    };
    mixer.addEventListener('finished', onFinished);
  }
}

/**
 * 毎フレーム呼ぶ(updateCharacterPresentation から)。
 * 既存の戦闘モーションの開始を検知して素材アニメーションを重ねる。
 * ため中(chargeGlow)は Roar を繰り返して予告を見せる。
 * 数値・当たる瞬間・カメラは変えない。
 */
function updateStoneGolemMixer(model: any, elapsedMs: number): void {
  const ud = model && model.userData;
  if (!ud || !ud.golemMixer) return;
  if (ud.fainted) { ud.golemLastMs = elapsedMs; return; } // ひんし中は待機クリップを止める
  const played = ud.golemPlayedFor || (ud.golemPlayedFor = {});
  const trigger = (anim: any, kind: string) => {
    if (!anim || typeof anim.start !== 'number') return;
    if (played[kind] === anim.start) return;
    played[kind] = anim.start;
    playStoneGolemClip(model, kind, typeof anim.duration === 'number' ? anim.duration : undefined);
  };
  // 2026/12/16: ボスの最後のセリフ中(hold)は死亡クリップを始めない。倒れ始めてから流す
  if (!(ud.defeatAnim && ud.defeatAnim.phase === 'hold')) trigger(ud.defeatAnim, 'death');
  if (!ud.defeatAnim) {
    // 2026/12/13 ユーザー指示: 技モーションに溜めを作る。技の前半は咆哮(Roar)で
    // 溜め、後半で攻撃(Attack)へつなぐ。技全体の長さと効果の瞬間は変えない
    // (攻撃クリップは残り時間に合わせて速める)。
    const skillAnim = (ud.atkAnim && ud.atkAnim.bossSkillCharge) ? ud.atkAnim
      : (ud.bossSkillChargeAnim || null);
    if (skillAnim && typeof skillAnim.start === 'number' && played.skillCharge !== skillAnim.start) {
      played.skillCharge = skillAnim.start;
      const totalMs = typeof skillAnim.duration === 'number' && skillAnim.duration > 0 ? skillAnim.duration : 1400;
      const chargeMs = Math.min(520, Math.max(320, Math.round(totalMs * 0.34)));
      playStoneGolemClip(model, 'charge');
      ud.golemSkillReleaseAt = elapsedMs + chargeMs;
      ud.golemSkillReleaseMs = Math.max(420, totalMs - chargeMs);
      played.attack = skillAnim.start; // 通常の攻撃トリガーと二重にしない
    }
    if (typeof ud.golemSkillReleaseAt === 'number' && elapsedMs >= ud.golemSkillReleaseAt) {
      ud.golemSkillReleaseAt = null;
      playStoneGolemClip(model, 'attack', ud.golemSkillReleaseMs);
    }
    trigger(ud.atkAnim, 'attack');
    // 2026/12/16 モーション点検loop12: 攻撃・技の溜め/解放中に被弾クリップ
    // (Roar)へ置き換えると、攻撃クリップへ戻らず山が消えていた。その間は
    // 被弾クリップを出さない(体の被弾反応は外側で出る)。
    const atk = ud.atkAnim;
    const atkActive = !!(atk && typeof atk.start === 'number'
      && elapsedMs < atk.start + (typeof atk.duration === 'number' && atk.duration > 0 ? atk.duration : 1150));
    const skillActive = !!(skillAnim && typeof skillAnim.start === 'number'
      && elapsedMs < skillAnim.start + (typeof skillAnim.duration === 'number' && skillAnim.duration > 0 ? skillAnim.duration : 1400))
      || typeof ud.golemSkillReleaseAt === 'number';
    if ((atkActive || skillActive) && ud.hitAnim && typeof ud.hitAnim.start === 'number') {
      played.hit = ud.hitAnim.start;
    } else {
      trigger(ud.hitAnim, 'hit');
    }
    if (ud.victoryAnim && played.joy !== ud.victoryAnim.start) {
      played.joy = ud.victoryAnim.start;
      playStoneGolemClip(model, 'joy');
    }
    // ため予告: 溜めの光が出ている間は咆哮モーションで見せる
    // 必殺ためは実時間の窓でなく状態そのもので判定する(コマンド選択が長引くと
    // 6秒で予告だけ消え、技のあとにも咆哮が残っていた)。技の溜め光は短い窓だけ。
    const bs: any = (typeof window !== 'undefined') ? (window as any).battleState : null;
    const ultCharged = !!(bs && Array.isArray(bs.enemies) && bs.enemies.some((e: any) => e && e.ultimateCharged
      && (e.mesh === model || (typeof (window as any).enemyMeshFor === 'function' && (window as any).enemyMeshFor(e) === model))));
    if (ud.hitAnim) played.charge = 'off'; // 被弾後は咆哮へ戻れるようにする
    // 2026/12/16 モーション点検loop10: bossChargeGlowAt は仮想時計(battleNow)基準。
    // ため待ちは必殺1050・技650のwait換算で実時間が伸びるため、実時間1200ms窓では
    // 咆哮が攻撃前に切れていた。光の寿命1050仮想msに合わせた仮想窓で判定する
    // (elapsedMsは戦闘中battleNowそのもの。戦闘外では光の予告を出さない)。
    const glowAgeMs = (bs && typeof ud.bossChargeGlowAt === 'number') ? elapsedMs - ud.bossChargeGlowAt : -1;
    // 2026/12/25 修正(周V): 決着後は必殺ため表示を残さず待機クリップへ戻す
    const charging = !ud.battleEndSettled && !ud.atkAnim && !ud.bossSkillChargeAnim && !ud.hitAnim
      && (!!ud.chargeGlow || ultCharged || (glowAgeMs >= 0 && glowAgeMs < 1200));
    if (charging && played.charge !== 'on') {
      played.charge = 'on';
      playStoneGolemClip(model, 'charge');
    } else if (!charging && played.charge === 'on') {
      played.charge = 'off';
      playStoneGolemClip(model, 'idle');
    }
  }
  const last = (typeof ud.golemLastMs === 'number') ? ud.golemLastMs : elapsedMs;
  ud.golemLastMs = elapsedMs;
  const dt = Math.min(0.1, Math.max(0, (elapsedMs - last) / 1000));
  ud.golemMixer.update(dt);
}

(window as any).STONE_GOLEM_TYPE_NAME = STONE_GOLEM_TYPE_NAME;
(window as any).preloadStoneGolemGlb = preloadStoneGolemGlb;
(window as any).isStoneGolemAssetReady = isStoneGolemAssetReady;
(window as any).buildStoneGolemModel = buildStoneGolemModel;
(window as any).buildStoneGolemFallback = buildStoneGolemFallback;
(window as any).playStoneGolemClip = playStoneGolemClip;
(window as any).updateStoneGolemMixer = updateStoneGolemMixer;
(window as any).STONE_GOLEM_MOTION_PACE = STONE_GOLEM_MOTION_PACE;
(window as any).stoneGolemClipPace = stoneGolemClipPace;
