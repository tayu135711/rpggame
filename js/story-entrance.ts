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
  onArrive?: (() => void) | null;
  onLeaveComplete?: (() => void) | null;
}

/** 現在アニメーション中の登場演出。同時に1件のみ(会話自体が同時に1つしか開けないため) */
let dialogueEntranceActive: DialogueEntranceState | null = null;

/** 話者名 → モデルのbuild関数、の対応表。載っていない話者はENEMY_TYPESから探す */
const DIALOGUE_ENTRANCE_BUILDERS: Record<string, () => any> = {
  'タケオ':         () => (typeof window.buildTakeoNPC === 'function') ? window.buildTakeoNPC() : null,
  'スイートポテト': () => (typeof window.buildSweetPotatoNPC === 'function') ? window.buildSweetPotatoNPC() : null,
  'イカ商人':       () => (typeof window.buildSquidMerchantNPC === 'function') ? window.buildSquidMerchantNPC() : null,
  'シャッフルさん': () => (typeof window.buildFusionMerchantNPC === 'function') ? window.buildFusionMerchantNPC() : null,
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
 * @param speaker - STORYの話者名(例: 'スイートポテト')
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
  if (opts.scale) mesh.scale.setScalar(opts.scale);
  scene.add(mesh);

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
          if (!state) { if (onComplete) onComplete(); return; }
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
}

/** 毎フレーム呼び出す。歩み寄り/退場のアニメーションを進める(main.jsのanimateループから呼ぶ) */
function updateDialogueEntrance(dt: number): void {
  const state = dialogueEntranceActive;
  if (!state) return;

  if (state.phase === 'in') {
    state.elapsed += dt;
    const t = Math.min(1, state.elapsed / state.duration);
    const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
    state.mesh.position.x = state.fromX + (state.toX - state.fromX) * eased;
    state.mesh.position.z = state.fromZ + (state.toZ - state.fromZ) * eased;
    state.mesh.position.y = Math.abs(Math.sin(state.elapsed * 8)) * 0.08; // 簡易的な歩行バウンス
    if (t >= 1) {
      state.mesh.position.y = 0;
      state.phase = 'arrived';
      const cb = state.onArrive;
      state.onArrive = null;
      if (cb) cb();
    }
    return;
  }

  if (state.phase === 'out') {
    state.elapsed += dt;
    const t = Math.min(1, state.elapsed / state.duration);
    const eased = t * t * t; // ease-in cubic (去っていく感じを出すため加速)
    state.mesh.position.x = state.toX + (state.fromX - state.toX) * eased;
    state.mesh.position.z = state.toZ + (state.fromZ - state.toZ) * eased;
    state.mesh.position.y = Math.abs(Math.sin(state.elapsed * 8)) * 0.08;
    if (t >= 1) {
      if (typeof window.scene !== 'undefined') window.scene.remove(state.mesh);
      const cb = state.onLeaveComplete;
      const previousResolver = (state as any).previousSpeakerResolver;
      dialogueEntranceActive = null;
      // 2026/12/08 修正(夜間監査): null に戻すと島タケオの会話トークアニメーションが
      // 効かなくなるため、上書き前の resolver を復元する
      (window as any).getDialogueSpeakerModel = (typeof previousResolver === 'function') ? previousResolver : null;
      if (cb) cb();
    }
  }
}

window.showDialogueWithEntrance = showDialogueWithEntrance;
window.updateDialogueEntrance = updateDialogueEntrance;

