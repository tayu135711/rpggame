/*
   島の小さな発見 (2026/10/16 追加)
   ・光る食材を拾う
   ・NPCから採集依頼を受ける
   ・朝/夜だけ現れる時間帯限定の食材を探す

   新しい所持品の種類は増やさず、報酬は既存の魚在庫へ入れる。
   そのため図鑑・冷蔵庫・食べる処理・セーブ処理をそのまま再利用できる。
*/

interface IslandDiscoveryDef {
  id: string;
  name: string;
  pos: { x: number; z: number };
  color: number;
  rewardFish: string;
  time?: 'morning' | 'evening';
  questOnly?: boolean;
}

const ISLAND_DISCOVERIES: IslandDiscoveryDef[] = [
  // 半径8.5の序盤島でも届く位置に1つ置き、漂着直後から「探すと見つかる」を体験できるようにする。
  { id: 'shoreSalt', name: '浜辺の天然塩', pos: { x: 6.7, z: 4.2 }, color: 0xf5f1d2, rewardFish: 'アジ' },
  { id: 'hillBerry', name: '丘のあまい木の実', pos: { x: 9.0, z: 5.3 }, color: 0xe8756d, rewardFish: 'タイ', questOnly: true },
  { id: 'morningHerb', name: '朝露ハーブ', pos: { x: 8.8, z: -8.1 }, color: 0x9ee88f, rewardFish: 'イワシ', time: 'morning' },
  { id: 'eveningMoonfish', name: '月明かりの魚影', pos: { x: -1.0, z: -10.2 }, color: 0x8fc9ff, rewardFish: 'ブリ', time: 'evening' },
];

const islandDiscoveryGroup = new THREE.Group();
islandScene.add(islandDiscoveryGroup);
const islandDiscoveryVisuals = new Map<string, any>();
const islandDiscoveryCollected = new Set<string>();
let islandDiscoveryKeyWasDown = false;
let islandDiscoveryTime = 0;

function islandDiscoveryTimeSlot(): 'morning' | 'day' | 'evening' {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 10) return 'morning';
  if (hour >= 18 || hour < 4) return 'evening';
  return 'day';
}

function islandDiscoveryFlag(def: IslandDiscoveryDef): string {
  return `foundIslandDiscovery_${def.id}`;
}

function isIslandDiscoveryAvailable(def: IslandDiscoveryDef): boolean {
  const alreadyCollected = islandDiscoveryCollected.has(def.id)
    || (typeof storyFlags !== 'undefined' && !!storyFlags[islandDiscoveryFlag(def)]);
  if (alreadyCollected) return false;
  if (def.questOnly && !(typeof storyFlags !== 'undefined' && storyFlags.islandForageQuestAccepted)) return false;
  if (def.time && islandDiscoveryTimeSlot() !== def.time) return false;
  return true;
}

function addIslandDiscoveryVisual(def: IslandDiscoveryDef): void {
  const root = new THREE.Group();
  root.position.set(def.pos.x, 0.08, def.pos.z);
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
  root.visible = isIslandDiscoveryAvailable(def);
  islandDiscoveryGroup.add(root);
  islandDiscoveryVisuals.set(def.id, root);
}

ISLAND_DISCOVERIES.forEach(addIslandDiscoveryVisual);

// 採集依頼をくれる小さな旅人。既存のNPCモデルに依存せず、読み込み順にも強い簡易モデルにする。
const forageNpc = new THREE.Group();
forageNpc.position.set(4.8, 0, 7.0);
const forageBody = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.75, 10), new THREE.MeshStandardMaterial({ color: 0x5b82ae, roughness: 0.8 }));
forageBody.position.y = 0.42;
const forageHead = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), new THREE.MeshStandardMaterial({ color: 0xffc89f, roughness: 0.8 }));
forageHead.position.y = 0.98;
const forageHat = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0xd86c4e, roughness: 0.7 }));
forageHat.position.y = 1.28;
forageNpc.add(forageBody, forageHead, forageHat);
const forageMarker = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 16), new THREE.MeshBasicMaterial({ color: 0xffd45a, transparent: true, opacity: 0.95 }));
forageMarker.rotation.x = -Math.PI / 2;
forageMarker.position.y = 0.04;
forageNpc.add(forageMarker);
islandScene.add(forageNpc);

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
  const visual = islandDiscoveryVisuals.get(def.id);
  if (visual) visual.visible = false;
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

function openForageQuest(): void {
  if (typeof storyFlags === 'undefined') return;
  if (storyFlags.islandForageQuestComplete) {
    showToast('旅人「また何か見つけたら教えてくれ！」');
    return;
  }
  if (storyFlags.islandForageQuestAccepted) {
    showToast('旅人「丘の木の実を探してくれ！」');
    return;
  }
  storyFlags.islandForageQuestAccepted = true;
  if (typeof saveGame === 'function') saveGame(false);
  if (typeof showDialogue === 'function') {
    showDialogue([
      { name: '旅のひろい屋', text: 'やあ！ この島には、時間や場所でしか見つからない食材があるんだ。' },
      { name: '旅のひろい屋', text: '丘にある「あまい木の実」を見つけたら、ぼくに届けてくれないか？' },
      { name: '旅のひろい屋', text: '見つけた食材は、魚と同じように食べたり仲間に渡したりできるよ。' },
    ]);
  }
}

function updateForageNpc(dt: number, near: boolean, keyDown: boolean): void {
  islandDiscoveryTime += dt;
  forageNpc.position.y = Math.sin(islandDiscoveryTime * 1.8) * 0.025;
  forageMarker.scale.setScalar(1 + Math.sin(islandDiscoveryTime * 3.2) * 0.12);
  forageMarker.visible = !(typeof storyFlags !== 'undefined' && storyFlags.islandForageQuestComplete);
  const hint = document.getElementById('island-discovery-hint');
  if (hint && near && !(typeof dialogueOpen !== 'undefined' && dialogueOpen)) {
    hint.textContent = typeof storyFlags !== 'undefined' && storyFlags.islandForageQuestAccepted
      ? 'Z / Enter / Space で 依頼を確認'
      : 'Z / Enter / Space で 話す';
    hint.classList.add('show');
  }
  if (near && keyDown && !islandDiscoveryKeyWasDown && !(typeof dialogueOpen !== 'undefined' && dialogueOpen)) openForageQuest();
}

function updateIslandDiscoveries(dt: number): void {
  if (typeof islandPlayer === 'undefined') return;
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const nearNpc = Math.hypot(islandPlayer.position.x - forageNpc.position.x, islandPlayer.position.z - forageNpc.position.z) <= 1.65;
  updateForageNpc(dt, nearNpc, keyDown);

  let nearDiscovery: IslandDiscoveryDef | null = null;
  for (const def of ISLAND_DISCOVERIES) {
    const visual = islandDiscoveryVisuals.get(def.id);
    if (!visual) continue;
    const available = isIslandDiscoveryAvailable(def);
    visual.visible = available;
    if (available) {
      visual.position.y = 0.08 + Math.sin(islandDiscoveryTime * 2.8 + def.pos.x) * 0.04;
      visual.rotation.y += dt * 0.9;
      visual.userData.body.rotation.y -= dt * 1.2;
      visual.userData.glow.scale.setScalar(1 + Math.sin(islandDiscoveryTime * 3 + def.pos.z) * 0.15);
      const dist = Math.hypot(islandPlayer.position.x - def.pos.x, islandPlayer.position.z - def.pos.z);
      if (dist <= 1.35) nearDiscovery = def;
    }
  }

  const hint = document.getElementById('island-discovery-hint');
  if (hint && nearDiscovery && !(typeof dialogueOpen !== 'undefined' && dialogueOpen)) {
    hint.textContent = `Z / Enter / Space で ${nearDiscovery.name}をひろう`;
    hint.classList.add('show');
  } else if (hint && !nearNpc) {
    hint.classList.remove('show');
  }
  if (nearDiscovery && keyDown && !islandDiscoveryKeyWasDown && !(typeof dialogueOpen !== 'undefined' && dialogueOpen)) {
    completeIslandDiscovery(nearDiscovery);
  }
  islandDiscoveryKeyWasDown = keyDown;
}

window.updateIslandDiscoveries = updateIslandDiscoveries;

