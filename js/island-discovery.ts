/*
   島の小さな発見 (2026/10/16 追加)
   ・光る食材を拾う
   ・NPCから採集依頼を受ける
   ・夜だけ現れる時間帯限定の食材を探す(朝の拾い物は2026/12/11に撤去)

   新しい所持品の種類は増やさず、報酬は既存の魚在庫へ入れる。
   そのため図鑑・冷蔵庫・食べる処理・セーブ処理をそのまま再利用できる。
*/

interface IslandDiscoveryDef {
  id: string;
  name: string;
  pos: { x: number; z: number };
  color: number;
  rewardFish: string;
  time?: 'evening';
  questOnly?: boolean;
  /** true なら足元に小さな丘(盛り上がり)を置き、ポイントをその上に乗せる */
  hill?: boolean;
}

// 2026/10/16 修正(実ブラウザ確認): 島の可動範囲(getCurrentIslandRadius)は最初8.5で、ステージクリアごとに広がる。
// 以前は半径に関係なく表示していたため、岩の外側で光って見えるのに歩いて行けないポイントがあった。
// 「歩ける円の内側に、この余白ぶん入っている」ポイントだけを表示・採集可能にする。
// (境界岩は半径+0.15に並ぶので、0.3以上内側なら岩に重ならない)
const ISLAND_DISCOVERY_EDGE_MARGIN = 0.3;
// 丘の見た目(半径・高さ)。プレイヤーの足が埋まりすぎないよう、ごく低くしてある。
const ISLAND_DISCOVERY_HILL_RADIUS = 1.25;
const ISLAND_DISCOVERY_HILL_HEIGHT = 0.15;

const ISLAND_DISCOVERIES: IslandDiscoveryDef[] = [
  // 半径8.5の序盤島でも届く位置に置き、漂着直後から「探すと見つかる」を体験できるようにする。
  { id: 'shoreSalt', name: '浜辺の天然塩', pos: { x: 6.7, z: 4.2 }, color: 0xf5f1d2, rewardFish: 'アジ' },
  // 2026/10/16 修正: 依頼は漂着直後から受けられるのに、木の実は島の外(距離10.4)で2ステージクリアまで
  // 届かなかった。序盤島の内側(距離7.6)へ移し、台詞どおり本当に「丘」を置いた。装飾スロットdecoC1とも離した。
  { id: 'hillBerry', name: '丘のあまい木の実', pos: { x: 7.5, z: 1.3 }, color: 0xe8756d, rewardFish: 'タイ', questOnly: true, hill: true },
  // 夜限定の1つは、島が少し広がる(2ステージクリア・半径約9.2)と現れる位置。
  // 座標は、建物・装飾スロット・港/釣り場の案内の道・境界の岩から離れた場所を探索して決めた。
  // 朝限定の朝露ハーブは2026/12/11に撤去した(ユーザーの決定。朝の拾い物自体を無くす)。
  { id: 'eveningMoonfish', name: '月明かりの魚影', pos: { x: -8.2, z: 2.5 }, color: 0x8fc9ff, rewardFish: 'ブリ', time: 'evening' },
];

const islandDiscoveryGroup = new THREE.Group();
islandScene.add(islandDiscoveryGroup);
const islandDiscoveryVisuals = new Map<string, any>();
const islandDiscoveryCollected = new Set<string>();
let islandDiscoveryKeyWasDown = false;
let islandDiscoveryTime = 0;

function islandDiscoveryTimeSlot(): 'day' | 'evening' {
  // 2026/12/03 変更(dk): 端末の時刻ではなく Asia/Tokyo に統一
  // (ログインボーナス・海賊と同じ。weather-time.ts の getGameJstHour)。
  // 2026/12/11 変更: 朝の拾い物を撤去したため、時間帯は昼/夜だけになった。
  const hour = (typeof window !== 'undefined' && typeof window.getGameJstHour === 'function') ? window.getGameJstHour() : new Date().getHours();
  if (hour >= 18 || hour < 5) return 'evening';
  return 'day';
}

function islandDiscoveryFlag(def: IslandDiscoveryDef): string {
  return `foundIslandDiscovery_${def.id}`;
}

/** 今の島の広さで、歩いて届く位置にあるか(島の外に光って見えるだけのポイントを作らない) */
function isIslandDiscoveryReachable(def: IslandDiscoveryDef): boolean {
  if (typeof getCurrentIslandRadius !== 'function') return true;
  return Math.hypot(def.pos.x, def.pos.z) <= getCurrentIslandRadius() - ISLAND_DISCOVERY_EDGE_MARGIN;
}

function isIslandDiscoveryAvailable(def: IslandDiscoveryDef): boolean {
  const alreadyCollected = islandDiscoveryCollected.has(def.id)
    || (typeof storyFlags !== 'undefined' && !!storyFlags[islandDiscoveryFlag(def)]);
  if (alreadyCollected) return false;
  if (def.questOnly && !(typeof storyFlags !== 'undefined' && storyFlags.islandForageQuestAccepted)) return false;
  if (def.time && islandDiscoveryTimeSlot() !== def.time) return false;
  return isIslandDiscoveryReachable(def);
}

function addIslandDiscoveryVisual(def: IslandDiscoveryDef): void {
  const root = new THREE.Group();
  const lift = def.hill ? ISLAND_DISCOVERY_HILL_HEIGHT : 0;
  root.position.set(def.pos.x, 0.08 + lift, def.pos.z);
  if (def.hill) {
    // 草地の表面(y≈0.03)から盛り上がる、ごく低い半球。見た目だけで当たり判定は無い。
    const hill = new THREE.Mesh(
      new THREE.SphereGeometry(ISLAND_DISCOVERY_HILL_RADIUS, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x86d884, roughness: 1 })
    );
    hill.scale.y = ISLAND_DISCOVERY_HILL_HEIGHT / ISLAND_DISCOVERY_HILL_RADIUS;
    hill.position.set(def.pos.x, 0.03, def.pos.z);
    hill.receiveShadow = true;
    islandDiscoveryGroup.add(hill);
  }
  const glow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.55, 0.035, 16),
    new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.3 })
  );
  root.add(glow);
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 12, 8),
    new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.28, roughness: 0.5 })
  );
  body.position.y = 0.28;
  root.add(body);
  const stem = new THREE.Mesh(
    new THREE.ConeGeometry(0.07, 0.22, 6),
    new THREE.MeshStandardMaterial({ color: 0x547b4a, roughness: 0.9 })
  );
  stem.position.set(0, 0.47, 0);
  root.add(stem);
  root.userData.glow = glow;
  root.userData.body = body;
  root.userData.def = def;
  root.userData.lift = lift;
  // 出現/消滅は拡大縮小で連続化する(時間帯・依頼・半径の切替でポップしない)。
  // 初期値は現在の可否に合わせ、ロード直後に育ち直さない。
  root.userData.fadeT = isIslandDiscoveryAvailable(def) ? 1 : 0;
  root.visible = root.userData.fadeT > 0;
  root.scale.setScalar(Math.max(0.001, root.userData.fadeT));
  islandDiscoveryGroup.add(root);
  islandDiscoveryVisuals.set(def.id, root);
}

ISLAND_DISCOVERIES.forEach(addIslandDiscoveryVisual);

// 2026/12/08: 旅のひろい屋は削除した (ユーザーの実機評価「手抜きすぎる」)。
// タケオへのようじ(さかなをあげる)と採集依頼はタケオへの話しかけで受け付ける (event-stage.ts。2026/12/09: 実りの交換とイベント案内は削除)。

function addDiscoveryFish(name: string): void {
  if (typeof fishStock === 'undefined') return;
  const species = FISH_SPECIES.find(f => f.name === name);
  if (!species) return;
  fishStock.push({ name, ageMs: 0, cold: false });
  if (typeof syncFishCounts === 'function') syncFishCounts();
  if (typeof updateFishUI === 'function') updateFishUI();
}

function completeIslandDiscovery(def: IslandDiscoveryDef): void {
  islandDiscoveryCollected.add(def.id);
  if (typeof storyFlags !== 'undefined') storyFlags[islandDiscoveryFlag(def)] = true;
  // 見た目は更新側のfadeTで縮んで消える(拾った瞬間に二値で消さない)
  addDiscoveryFish(def.rewardFish);
  if (def.questOnly && typeof storyFlags !== 'undefined') {
    storyFlags.islandForageQuestComplete = true;
    showToast(`依頼達成！ ${def.name}を届けた。${def.rewardFish}を手に入れた！`);
  } else {
    showToast(`${def.name}を見つけた！ ${def.rewardFish}を手に入れた！`);
  }
  if (typeof saveGame === 'function') saveGame(false);
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
}

function islandDiscoveryDialogueBusy(): boolean {
  return typeof dialogueOpen !== 'undefined' && !!dialogueOpen;
}

/** 案内(#island-discovery-hint)を出す/消す。同じ文面なら書き換えない */
function setIslandDiscoveryHint(text: string | null): void {
  const hint = document.getElementById('island-discovery-hint');
  if (!hint) return;
  if (text === null) {
    hint.classList.remove('show');
    return;
  }
  if (hint.textContent !== text) hint.textContent = text;
  hint.classList.add('show');
}

/** メニューが開いた時など、更新が止まる場面で案内だけが残らないように外から消す */
function hideIslandDiscoveryHint(): void {
  setIslandDiscoveryHint(null);
}

/* ---------------------------------------------------------
   光の柱 (2026/10/23 追加)
   新しく解放された店を知らせる柱(店の紹介 checkShopRevealEvents から)。
   見晴らし台の採集案内(島を見わたして柱を立てる仕組み)は、見晴らし台の
   撤去(2026/12/11)にあわせて撤去した。
--------------------------------------------------------- */
const islandBeams: { mesh: any; left: number; age: number; phase: number }[] = [];
// 明滅位相は生成時に固定する。配列インデックス依存だと、別の柱が消えた瞬間に
// 残りの柱の位相がずれて明るさが跳んでいた。
let islandBeamPhaseSeed = 0;
/** 光柱の出現フェードイン時間(秒)。出現瞬間に不透明度0.28〜0.52でポップしていた */
const ISLAND_BEAM_FADE_IN_SECONDS = 0.4;

/** 光の柱を1本つくって島に立てる(約7の高さ。どこからでも見える) */
function createIslandBeam(x: number, z: number, color: number, seconds: number): void {
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 7, 10, 1, true),
    // 出現直後の1フレーム目から見えないよう、不透明度は0で作って更新側で上げる
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
  );
  beam.position.set(x, 3.6, z);
  islandDiscoveryGroup.add(beam);
  islandBeams.push({ mesh: beam, left: seconds, age: 0, phase: (islandBeamPhaseSeed++ % 8) * (Math.PI / 4) });
}

/** 新しい店の上に光の柱を立てる (2026/10/23 追加。店の紹介 checkShopRevealEvents から呼ぶ) */
function spawnIslandShopBeam(x: number, z: number, color: number, seconds: number = 40): void {
  createIslandBeam(x, z, color, seconds);
}

/** 光の柱をゆらして、時間が来たら消す */
function updateIslandBeams(dt: number): void {
  for (let i = islandBeams.length - 1; i >= 0; i--) {
    const b = islandBeams[i]!;
    b.left -= dt;
    if (b.left <= 0) {
      islandDiscoveryGroup.remove(b.mesh);
      b.mesh.geometry?.dispose?.();
      b.mesh.material?.dispose?.();
      islandBeams.splice(i, 1);
      continue;
    }
    b.age += dt;
    // 最後の3秒でうすくなる。2026/12/16 修正(モーション点検ループ26):
    // 線形だと消え始め・消え切りの瞬間に明るさの速度が跳んでいたため、
    // 出現側と同じく両端で速度0の包絡に寄せる(3秒・中点0.5は不変)
    const fadeOutRaw = Math.min(1, Math.max(0, b.left / 3));
    const fadeOut = fadeOutRaw * fadeOutRaw * (3 - 2 * fadeOutRaw);
    // 出現時は0から0.4秒かけて上げる(終了フェードと掛け合わせるため、
    // 表示時間が短い柱でも両端で0に寄る)
    const fadeInRaw = Math.min(1, Math.max(0, b.age / ISLAND_BEAM_FADE_IN_SECONDS));
    const fadeIn = fadeInRaw * fadeInRaw * (3 - 2 * fadeInRaw);
    b.mesh.material.opacity = (0.4 + Math.sin(islandDiscoveryTime * 4 + b.phase) * 0.12) * fadeOut * fadeIn;
  }
}

function updateIslandDiscoveries(dt: number): void {
  islandDiscoveryTime += dt; // 上下動・光の脈動・光柱の明滅を進める(加算漏れで固定位相だった)
  if (typeof islandPlayer === 'undefined') return;
  updateIslandBeams(dt);
  const keyDown = !!(typeof keys !== 'undefined' && (keys['z'] || keys['enter'] || keys[' ']));

  let nearDiscovery: IslandDiscoveryDef | null = null;
  for (const def of ISLAND_DISCOVERIES) {
    const visual = islandDiscoveryVisuals.get(def.id);
    if (!visual) continue;
    const available = isIslandDiscoveryAvailable(def);
    const fadeTarget = available ? 1 : 0;
    const fadeStep = Math.max(0, dt) / 0.35;
    visual.userData.fadeT = Math.max(0, Math.min(1,
      (visual.userData.fadeT ?? fadeTarget) + Math.max(-fadeStep, Math.min(fadeStep, fadeTarget - (visual.userData.fadeT ?? fadeTarget)))));
    const fadeT = visual.userData.fadeT;
    visual.visible = fadeT > 0.001;
    visual.scale.setScalar(Math.max(0.001, fadeT * fadeT * (3 - 2 * fadeT)));
    if (available || fadeT > 0.001) {
      visual.position.y = 0.08 + visual.userData.lift + Math.sin(islandDiscoveryTime * 2.8 + def.pos.x) * 0.04;
      visual.rotation.y += dt * 0.9;
      visual.userData.body.rotation.y -= dt * 1.2;
      visual.userData.glow.scale.setScalar(1 + Math.sin(islandDiscoveryTime * 3 + def.pos.z) * 0.15);
      const dist = Math.hypot(islandPlayer.position.x - def.pos.x, islandPlayer.position.z - def.pos.z);
      if (available && dist <= 1.35) nearDiscovery = def;
    }
  }

  if (nearDiscovery && keyDown && !islandDiscoveryKeyWasDown && !islandDiscoveryDialogueBusy()) {
    completeIslandDiscovery(nearDiscovery);
    nearDiscovery = null; // 拾った直後は案内を出さない
  }
  islandDiscoveryKeyWasDown = keyDown;

  // 会話中(旅人に話しかけた直後を含む)は案内を出さない。会話ウィンドウと重なるため。
  if (islandDiscoveryDialogueBusy()) {
    setIslandDiscoveryHint(null);
  } else if (nearDiscovery) {
    setIslandDiscoveryHint(`${interactKeyLabel()} で ${nearDiscovery.name}をひろう`);
  } else {
    setIslandDiscoveryHint(null);
  }
}

/**
 * 2026/12/26修正(周CT・セーブ置き換え境界): 発見物の取得済み集合は
 * セッション内だけの控えで、正の記録は storyFlags 側にある。セーブ
 * 競合控え復元・ファイル読み込みで冒険が置き換わっても集合が残り、
 * 置き換え後の冒険で未取得の発見物(夜の月明かりの魚影など)が
 * 拾えなくなっていた。置き換え時は集合を空に戻し、可否は
 * 置き換え後の storyFlags で判定し直させる(見た目のフェードは
 * updateIslandDiscoveries が追随する)。報酬・出現条件は不変。
 */
function resetIslandDiscoveryForSaveRestore(): void {
  islandDiscoveryCollected.clear();
  hideIslandDiscoveryHint();
}
window.resetIslandDiscoveryForSaveRestore = resetIslandDiscoveryForSaveRestore;

window.hideIslandDiscoveryHint = hideIslandDiscoveryHint;
window.updateIslandDiscoveries = updateIslandDiscoveries;
window.spawnIslandShopBeam = spawnIslandShopBeam; // 2026/10/23 追加: 店の紹介(island-stage.ts checkShopRevealEvents)から呼ぶ

