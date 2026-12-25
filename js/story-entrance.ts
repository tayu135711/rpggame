/* =========================================================
   story-entrance.js — 会話キャラクター登場演出 (2026/08/14 追加)
   依存: story.js(showDialogue/STORY), models-trainer.js等(各キャラのbuild関数), models-enemy-types.js(ENEMY_TYPES)
   読み込み順: models-enemy-types.js の後、maze-render.js より前

   「今その場にいないはずのキャラ」が会話の直前にフィールドへ歩いて現れる演出。
   showDialogueWithEntrance()を呼ぶと、
     1) 話者の3Dモデルをプレイヤーの少し外側に生成
     2) プレイヤーの近くまでイージングで歩かせる(簡易バウンス歩行モーション付き)
     3) 到着したら通常のshowDialogue()を呼ぶ
     4) 会話終了後、来た道を歩いて戻り、消える
   会話ウィンドウの肖像画アイコン(story.js側)とは独立した仕組みなので、両方同時に効く。
========================================================= */

interface DialogueEntranceOptions {
  fromOffset?: { x: number; z: number };
  toOffset?: { x: number; z: number };
  duration?: number;
  scale?: number;
}

interface DialogueEntranceState {
  mesh: any;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  elapsed: number;
  duration: number;
  phase: 'in' | 'arrived' | 'out';
  lastArrivedAt?: number;
  arrivedVirtualMs?: number; // 到着後の共通表示用仮想時計(縦持ち・タブ復帰で跳ばない)
  onArrive?: (() => void) | null;
  onLeaveComplete?: (() => void) | null;
}

/** 現在アニメーション中の登場演出。同時に1件のみ(会話自体が同時に1つしか開けないため) */
let dialogueEntranceActive: DialogueEntranceState | null = null;

/** 話者名 → モデルのbuild関数、の対応表。載っていない話者はENEMY_TYPESから探す */
const DIALOGUE_ENTRANCE_BUILDERS: Record<string, () => any> = {
  'タケオ':         () => (typeof window.buildTakeoNPC === 'function') ? window.buildTakeoNPC() : null,
  '桜餅': () => (typeof window.buildSweetPotatoNPC === 'function') ? window.buildSweetPotatoNPC() : null,
  'ムキムキマン':   () => (typeof window.buildMukimukiManNPC === 'function') ? window.buildMukimukiManNPC() : null,
};

/** 話者名からモデルのbuild関数を探す。無ければnull(呼び出し側は通常のshowDialogueにフォールバックする) */
function getEntranceBuilder(speaker: string): (() => any) | null {
  if (DIALOGUE_ENTRANCE_BUILDERS[speaker]) return DIALOGUE_ENTRANCE_BUILDERS[speaker];
  if (typeof window.ENEMY_TYPES !== 'undefined') {
    const type = window.ENEMY_TYPES.find((t: any) => t.name === speaker);
    if (type && typeof type.build === 'function') return () => type.build({ ally: true });
  }
  return null;
}

/**
 * 話者を歩いて登場させてから会話を表示する。
 * @param speaker - STORYの話者名(例: '桜餅')
 * @param lines - showDialogue()と同じ形式の会話データ
 * @param onComplete - 会話が閉じて、退場アニメーションも終わったら呼ばれる
 * @param opts - 任意設定
 */
function showDialogueWithEntrance(
  speaker: string,
  lines: any[],
  onComplete?: () => void,
  opts: DialogueEntranceOptions = {}
): void {
  const builder = getEntranceBuilder(speaker);
  if (!builder || typeof scene === 'undefined' || typeof player === 'undefined' || dialogueEntranceActive) {
    // モデルが用意できない/既に演出中なら、今まで通り会話だけ表示する
    if (typeof showDialogue === 'function') showDialogue(lines, onComplete);
    return;
  }
  const mesh = builder();
  if (!mesh) {
    if (typeof showDialogue === 'function') showDialogue(lines, onComplete);
    return;
  }

  const fromOffset = opts.fromOffset || { x: 3.2, z: -0.5 };
  const toOffset    = opts.toOffset    || { x: 1.4, z: -0.3 };
  const facing = player.rotation.y;
  const sin = Math.sin(facing), cos = Math.cos(facing);
  const toWorld = (o: { x: number; z: number }) => ({
    x: player.position.x + o.x * cos - o.z * sin,
    z: player.position.z + o.x * sin + o.z * cos,
  });
  const from = toWorld(fromOffset);
  const to   = toWorld(toOffset);

  mesh.position.set(from.x, 0, from.z);
  mesh.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
  if (opts.scale) {
    mesh.scale.setScalar(opts.scale);
    // 到着後の共通表示が呼吸の基準倍率へ戻してしまわないよう同期する
    if (mesh.userData) mesh.userData.baseScale = opts.scale;
  }
  scene.add(mesh);

  (window as any).fieldEventLock = true; // 登場中に主人公が歩き去れないようにする
  dialogueEntranceActive = {
    mesh,
    fromX: from.x, fromZ: from.z, toX: to.x, toZ: to.z,
    elapsed: 0,
    duration: opts.duration || 0.9,
    phase: 'in', // 'in' → 到着 → 会話中 → 'out' → 消去
    onArrive: () => {
      if (typeof showDialogue === 'function') {
        showDialogue(lines, () => {
          const state = dialogueEntranceActive;
          if (!state) { (window as any).fieldEventLock = false; if (onComplete) onComplete(); return; }
          state.phase = 'out';
          state.elapsed = 0;
          state.onLeaveComplete = onComplete;
        });
      }
    },
  };
  // 2026/12/08 修正(夜間監査): 上書き前の resolver(島タケオ用)を退場時に復元できるよう控える
  const previousSpeakerResolver = (window as any).getDialogueSpeakerModel;
  (window as any).getDialogueSpeakerModel = (name: string) => name === speaker ? mesh : null;
  (dialogueEntranceActive as any).previousSpeakerResolver = previousSpeakerResolver;
  startDialogueEntranceLoop(); // 会話中も到着後の表示(向き・呼吸・まばたき)を進める
}

/** 進行方向へなめらかに振り向く。退場時は来た道へ向き直してから歩く。 */
function turnEntranceMeshToward(mesh: any, dx: number, dz: number, dt: number): void {
  if (Math.abs(dx) + Math.abs(dz) < 0.0001) return;
  const target = Math.atan2(dx, dz);
  let diff = target - mesh.rotation.y;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  mesh.rotation.y += diff * (1 - Math.exp(-10 * Math.max(0, dt)));
}

/** 両端で速度が落ちる ease(登場・退場共通)。ease-out/in の片側だけだと
 *  出発・消失の瞬間に最大速度で跳んで見えていた。 */
function entranceEase(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/** 歩行の弾み・傾きと、既存の腕・脚だけの振り。手足は付け足さない。
 *  位相は時間でなく移動距離で進める(速度が変わる区間で足が滑らない)。
 *  1ユニットあたり約4radは、従来の標準距離・標準時間での歩数とほぼ同じ。 */
function applyEntranceWalkPose(mesh: any, travelledDistance: number, amp = 1): void {
  const phase = travelledDistance * 4;
  mesh.position.y = Math.abs(Math.sin(phase)) * 0.08 * amp;
  mesh.rotation.z = Math.sin(phase) * 0.04 * amp;
  const ud = mesh.userData || {};
  if (!ud.entranceLimbBase) {
    ud.entranceLimbBase = {
      armL: ud.armL ? ud.armL.rotation.x : 0,
      armR: ud.armR ? ud.armR.rotation.x : 0,
      legL: ud.legL ? ud.legL.rotation.x : 0,
      legR: ud.legR ? ud.legR.rotation.x : 0,
    };
  }
  const swing = Math.sin(phase) * 0.45 * amp;
  if (ud.armL) ud.armL.rotation.x = ud.entranceLimbBase.armL + swing;
  if (ud.armR) ud.armR.rotation.x = ud.entranceLimbBase.armR - swing;
  if (ud.legL) ud.legL.rotation.x = ud.entranceLimbBase.legL - swing;
  if (ud.legR) ud.legR.rotation.x = ud.entranceLimbBase.legR + swing;
}

/**
 * 退場完了時に登場モデルを破棄する。モデルは build のたびに新規生成されるため
 * 形状・素材はこの個体の所有物だが、以下は共有物なので破棄しない:
 *  - 接地影のテクスチャ(models-common の全体キャッシュ)
 *  - skipCharacterPolish 部品のテクスチャ(GLB複製は素材だけ複製され、
 *    map は素材テンプレートと共有。形状は戦闘側 disposeModel と同じく
 *    破棄しても次回使用時に再アップロードされる)
 * 輪郭メッシュ等で同一形状・素材を共有する部品は二重破棄しない。
 */
function disposeEntranceModel(mesh: any): void {
  if (!mesh || typeof mesh.traverse !== 'function') return;
  const ud = mesh.userData || {};
  if (typeof ud.clearSakuramochiExpressionReturn === 'function') ud.clearSakuramochiExpressionReturn();
  const geometries = new Set<any>();
  const materials = new Set<any>();
  const textures = new Set<any>();
  const skeletons = new Set<any>();
  mesh.traverse((child: any) => {
    if (!child) return;
    if (child.geometry) geometries.add(child.geometry);
    if (child.skeleton) skeletons.add(child.skeleton); // 骨テクスチャは複製ごとの所有物
    if (!child.material) return;
    const sharedTexture = !!(child.userData && (child.userData.isGroundShadow || child.userData.skipCharacterPolish));
    (Array.isArray(child.material) ? child.material : [child.material]).forEach((material: any) => {
      if (!material) return;
      materials.add(material);
      if (sharedTexture) return;
      Object.values(material).forEach((value: any) => {
        if (value && value.isTexture) textures.add(value);
      });
    });
  });
  geometries.forEach((geometry: any) => geometry.dispose?.());
  textures.forEach((texture: any) => texture.dispose?.());
  materials.forEach((material: any) => material.dispose?.());
  skeletons.forEach((skeleton: any) => skeleton.dispose?.());
}

function resetEntranceWalkPose(mesh: any): void {
  mesh.position.y = 0;
  mesh.rotation.z = 0;
  const ud = mesh.userData || {};
  const base = ud.entranceLimbBase;
  if (!base) return;
  if (ud.armL) ud.armL.rotation.x = base.armL;
  if (ud.armR) ud.armR.rotation.x = base.armR;
  if (ud.legL) ud.legL.rotation.x = base.legL;
  if (ud.legR) ud.legR.rotation.x = base.legR;
}

/**
 * 到着後(会話中)の表示を進める。主人公の方を向き続け、呼吸・まばたき等の
 * 共通表示(updateCharacterPresentation)も止めない。
 * 会話中は main のフィールド分岐が止まり updateDialogueEntrance が呼ばれないため、
 * 下の専用ループからも呼ぶ。二重に進めないよう直近の更新時刻で間引く。
 */
function updateEntranceArrived(state: DialogueEntranceState, dt: number): void {
  const now = performance.now();
  if (state.lastArrivedAt && now - state.lastArrivedAt < 4) return;
  state.lastArrivedAt = now;
  // 共通表示の時刻は実時間でなくdt積算の仮想時計。縦持ち中はdt=0で止まる
  state.arrivedVirtualMs = (state.arrivedVirtualMs ?? 0) + Math.min(0.05, Math.max(0, dt)) * 1000;
  if (typeof player !== 'undefined' && player) {
    turnEntranceMeshToward(state.mesh,
      player.position.x - state.mesh.position.x,
      player.position.z - state.mesh.position.z, dt);
  }
  if (typeof (window as any).updateCharacterPresentation === 'function') {
    (window as any).updateCharacterPresentation(state.mesh, state.arrivedVirtualMs ?? 0);
  }
}

let dialogueEntranceLoopRunning = false;
/** 会話中だけ到着後の表示を進める専用ループ。歩み寄り/退場は main 側が進める。 */
function startDialogueEntranceLoop(): void {
  if (dialogueEntranceLoopRunning || typeof requestAnimationFrame !== 'function') return;
  dialogueEntranceLoopRunning = true;
  let lastAt = performance.now();
  const tick = () => {
    const state = dialogueEntranceActive;
    if (!state) { dialogueEntranceLoopRunning = false; return; }
    const now = performance.now();
    // 縦持ち中は到着後の表示も進めない(横に戻した瞬間に位相が跳ばない)
    const dt = (window as any).isPortraitOrientationBlocked?.()
      ? 0
      : Math.min(0.05, Math.max(0, (now - lastAt) / 1000));
    lastAt = now;
    if (state.phase === 'arrived') updateEntranceArrived(state, dt);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** 毎フレーム呼び出す。歩み寄り/退場のアニメーションを進める(main.jsのanimateループから呼ぶ) */
function updateDialogueEntrance(dt: number): void {
  const state = dialogueEntranceActive;
  if (!state) return;
  // 縦持ち中は歩み寄り・退場も進めない(main側停止の二重ガード)
  if ((window as any).isPortraitOrientationBlocked?.()) dt = 0;

  const totalDistance = Math.hypot(state.toX - state.fromX, state.toZ - state.fromZ);
  // 歩行振幅は出発・到着の両端で落とす
  const walkAmp = (t: number) => entranceEase(Math.min(state.elapsed / 0.15, (1 - t) * state.duration / 0.2));
  if (state.phase === 'in') {
    state.elapsed += dt;
    const t = Math.min(1, state.elapsed / state.duration);
    const eased = entranceEase(t);
    state.mesh.position.x = state.fromX + (state.toX - state.fromX) * eased;
    state.mesh.position.z = state.fromZ + (state.toZ - state.fromZ) * eased;
    // 到着直前から主人公の方へ向きを寄せる(到着しても進行方向を向いたまま
    // 会話が始まっていた)。前半は進行方向、後半40%で主人公方向へ滑らかに移す。
    const travelYaw = Math.atan2(state.toX - state.fromX, state.toZ - state.fromZ);
    let targetYaw = travelYaw;
    if (typeof player !== 'undefined' && player) {
      const playerYaw = Math.atan2(
        player.position.x - state.mesh.position.x,
        player.position.z - state.mesh.position.z);
      let yawDiff = playerYaw - travelYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      targetYaw = travelYaw + yawDiff * entranceEase((t - 0.6) / 0.4);
    }
    turnEntranceMeshToward(state.mesh, Math.sin(targetYaw), Math.cos(targetYaw), dt);
    applyEntranceWalkPose(state.mesh, totalDistance * eased, walkAmp(t));
    if (t >= 1) {
      resetEntranceWalkPose(state.mesh);
      state.phase = 'arrived';
      const cb = state.onArrive;
      state.onArrive = null;
      if (cb) cb();
    }
    return;
  }

  if (state.phase === 'arrived') {
    updateEntranceArrived(state, dt);
    return;
  }

  if (state.phase === 'out') {
    state.elapsed += dt;
    const t = Math.min(1, state.elapsed / state.duration);
    const eased = entranceEase(t); // 消える瞬間に最大速度にならないよう両端で落とす
    state.mesh.position.x = state.toX + (state.fromX - state.toX) * eased;
    state.mesh.position.z = state.toZ + (state.fromZ - state.toZ) * eased;
    // 2026/12/15 修正(モーション点検): 以前は登場時の向きのまま後ろ向きに退場していた。
    // 来た道へ向き直してから歩く。
    turnEntranceMeshToward(state.mesh, state.fromX - state.toX, state.fromZ - state.toZ, dt);
    applyEntranceWalkPose(state.mesh, totalDistance * eased, walkAmp(t));
    if (t >= 1) {
      if (typeof window.scene !== 'undefined') window.scene.remove(state.mesh);
      disposeEntranceModel(state.mesh); // 退場完了で形状・素材を解放する(以前は漏れていた)
      const cb = state.onLeaveComplete;
      const previousResolver = (state as any).previousSpeakerResolver;
      dialogueEntranceActive = null;
      (window as any).fieldEventLock = false;
      // 2026/12/08 修正(夜間監査): null に戻すと島タケオの会話トークアニメーションが
      // 効かなくなるため、上書き前の resolver を復元する
      (window as any).getDialogueSpeakerModel = (typeof previousResolver === 'function') ? previousResolver : null;
      if (cb) cb();
    }
  }
}

/**
 * 2026/12/25修正(周AM): 場面切替(clearStageObjects)で登場演出を片付ける。
 * 以前はモデル・入力ロック・話者解決が次の場面へ残り、以後の登場演出も
 * 「演出中」扱いで素通りしていた。登場・会話の途中なら完了処理は通さず
 * (フラグや贈呈は次に訪れたときにやり直せる)、会話が終わって退場中なら
 * 完了処理を1回だけ通す(読んだ会話の報酬を失わない)。
 */
function cancelDialogueEntrance(): void {
  const state = dialogueEntranceActive;
  if (!state) return;
  const cb = state.phase === 'out' ? state.onLeaveComplete : null;
  const previousResolver = (state as any).previousSpeakerResolver;
  dialogueEntranceActive = null;
  (window as any).fieldEventLock = false;
  if (typeof window !== 'undefined' && window.scene) window.scene.remove(state.mesh);
  else if (typeof scene !== 'undefined' && scene) scene.remove(state.mesh);
  disposeEntranceModel(state.mesh);
  (window as any).getDialogueSpeakerModel = (typeof previousResolver === 'function') ? previousResolver : null;
  if (cb) cb();
}
window.cancelDialogueEntrance = cancelDialogueEntrance;

window.showDialogueWithEntrance = showDialogueWithEntrance;
window.updateDialogueEntrance = updateDialogueEntrance;

