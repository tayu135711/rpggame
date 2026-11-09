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
  // 朝/夜限定の2つは、島が少し広がる(2ステージクリア・半径約9.2)と現れる位置。
  // 座標は、建物・装飾スロット・港/釣り場の案内の道・境界の岩から離れた場所を探索して決めた。
  { id: 'morningHerb', name: '朝露ハーブ', pos: { x: 4.9, z: -7.0 }, color: 0x9ee88f, rewardFish: 'イワシ', time: 'morning' },
  { id: 'eveningMoonfish', name: '月明かりの魚影', pos: { x: -8.2, z: 2.5 }, color: 0x8fc9ff, rewardFish: 'ブリ', time: 'evening' },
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
  // 2026/10/16 修正: 以前は hour < 4 だったため、4時台だけ朝でも夜でもない「昼」扱いになっていた。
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
  root.visible = isIslandDiscoveryAvailable(def);
  islandDiscoveryGroup.add(root);
  islandDiscoveryVisuals.set(def.id, root);
}

ISLAND_DISCOVERIES.forEach(addIslandDiscoveryVisual);

// 採集依頼をくれる小さな旅人。既存のNPCモデルに依存せず、読み込み順にも強い簡易モデルにする。
const forageNpc = new THREE.Group();
// 2026/11/09 移動: 南側動線(4.3, 6.0)から外れ、たい肥の丘(6.4, 2.8)の隣・東の菜園エリア(7.2, 2.0)へ配置。
// 以前は中央〜南への主要動線をふさぐ位置にいたため、通行の邪魔になっていた。
// たい肥と採集依頼は「島の東エリア」でテーマが近いため、まとめると案内が自然になる。
const FORAGE_NPC_POS = { x: 7.2, z: 2.0 };
forageNpc.position.set(FORAGE_NPC_POS.x, 0, FORAGE_NPC_POS.z);
const forageBody = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.75, 10), new THREE.MeshStandardMaterial({ color: 0x5b82ae, roughness: 0.8 }));
forageBody.position.y = 0.42;
const forageHead = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), new THREE.MeshStandardMaterial({ color: 0xffc89f, roughness: 0.8 }));
forageHead.position.y = 0.98;
const forageHat = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.22, 8), new THREE.MeshStandardMaterial({ color: 0xd86c4e, roughness: 0.7 }));
forageHat.position.y = 1.28;
// 2026/11/09 追加: のっぺらぼうだった顔に目・口を追加して愛嬌のあるキャラクターにする。
// 目(左右): 小さな黒い球。頭球の前面(z+)にオフセット。
const forageEyeMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.5 });
const forageEyeL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), forageEyeMat);
forageEyeL.position.set(-0.1, 0.98, 0.24);
const forageEyeR = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), forageEyeMat);
forageEyeR.position.set(0.1, 0.98, 0.24);
// 目の白目(ハイライト): 小さな白球を目の前に重ねる
const forageEyeHighMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.3 });
const forageEyeHL = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), forageEyeHighMat);
forageEyeHL.position.set(-0.08, 1.01, 0.265);
const forageEyeHR = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), forageEyeHighMat);
forageEyeHR.position.set(0.12, 1.01, 0.265);
// 口: 小さなトーラス(ニッコリ笑顔)
const forageSmile = new THREE.Mesh(
  new THREE.TorusGeometry(0.075, 0.018, 6, 10, Math.PI),
  new THREE.MeshStandardMaterial({ color: 0xb05030, roughness: 0.6 })
);
forageSmile.position.set(0, 0.87, 0.26);
forageSmile.rotation.z = Math.PI; // 下向きの半円 → 笑顔
// 2026/11/04 調整: 体・頭・帽子・顔を縮める(以前は縮尺なしで主人公の約3倍の背だった)。足元の光る輪(forageMarker)は縮めず、そのまま。
const forageNpcScale = typeof ISLAND_FORAGE_NPC_SCALE !== 'undefined' ? ISLAND_FORAGE_NPC_SCALE : (window.ISLAND_FORAGE_NPC_SCALE ?? 0.45);
const forageVisual = new THREE.Group();
forageVisual.add(forageBody, forageHead, forageHat, forageEyeL, forageEyeR, forageEyeHL, forageEyeHR, forageSmile);
forageVisual.scale.set(forageNpcScale, forageNpcScale, forageNpcScale);
forageNpc.add(forageVisual);
const forageMarker = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 16), new THREE.MeshBasicMaterial({ color: 0xffd45a, transparent: true, opacity: 0.95 }));
forageMarker.rotation.x = -Math.PI / 2;
forageMarker.position.y = 0.04;
forageNpc.add(forageMarker);
islandScene.add(forageNpc);
// 2026/10/16 修正: 当たり判定が無く通り抜けられた。他のNPC・建物と同じ円形の障害物として登録する。
// 2026/11/09 更新: 新位置(7.2, 2.0)に追従。
if (typeof islandObstacles !== 'undefined') islandObstacles.push({ x: FORAGE_NPC_POS.x, z: FORAGE_NPC_POS.z, r: 0.38 }); // 2026/11/04: 見た目を縮めたので当たり判定も0.5→0.38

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

function isForageNpcAvailable(): boolean {
  // 2026/11/09 調整: ゲーム開始直後は不要なNPCで島を狭く見せないよう、
  // ステージ1クリア(島が一段階広がるタイミング)以降に来島するようにする。
  if (typeof getIslandGrowthStageCount === 'function' && getIslandGrowthStageCount() < 1) {
    return false;
  }
  return true;
}

function openForageQuest(): void {
  if (typeof storyFlags === 'undefined') return;
  if (storyFlags.islandForageQuestComplete) {
    showToast('旅人「また何か見つけたら教えてくれ！」');
    return;
  }
  if (storyFlags.islandForageQuestAccepted) {
    showToast('旅人「島の東がわの丘に、あまい木の実があるよ！」');
    return;
  }
  storyFlags.islandForageQuestAccepted = true;
  if (typeof saveGame === 'function') saveGame(false);
  if (typeof showDialogue === 'function') {
    showDialogue([
      { name: '旅のひろい屋', text: 'やあ！ この島が広がったと聞いて、旅の途中に寄ってみたんだ。' },
      { name: '旅のひろい屋', text: 'この島には、時間や場所でしか見つからない珍しい食材があるんだよ。' },
      { name: '旅のひろい屋', text: '東がわの、こんもりした丘に「あまい木の実」があるんだ。見つけたら、ぼくに届けてくれないか？' },
      { name: '旅のひろい屋', text: '見つけた食材は、魚と同じように食べたり仲間に渡したりできるよ。' },
    ]);
  }
}

function islandDiscoveryDialogueBusy(): boolean {
  return typeof dialogueOpen !== 'undefined' && !!dialogueOpen;
}

/** 旅人の見た目の更新と、話しかけの受付。近くにいて操作できる時だけ、案内文を返す */
function updateForageNpc(dt: number, near: boolean, keyDown: boolean): string | null {
  islandDiscoveryTime += dt;
  forageNpc.position.y = Math.sin(islandDiscoveryTime * 1.8) * 0.025;
  forageMarker.scale.setScalar(1 + Math.sin(islandDiscoveryTime * 3.2) * 0.12);
  forageMarker.visible = !(typeof storyFlags !== 'undefined' && storyFlags.islandForageQuestComplete);
  if (!near || islandDiscoveryDialogueBusy()) return null;
  if (keyDown && !islandDiscoveryKeyWasDown) openForageQuest();
  return typeof storyFlags !== 'undefined' && storyFlags.islandForageQuestAccepted
    ? 'Z / Enter / Space で 依頼を確認'
    : 'Z / Enter / Space で 話す';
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
   見晴らし台 (2026/10/23 追加)
   ステージ13解放後に島の西端へ現れる見晴らし台(island-scene.ts の buildPhaseCLandmarksIfNeeded)は、
   以前は飾りで、近づいても何も起きなかった。いまは、階段の下で Z / Enter / Space を押すと
   島ぜんたいを見わたして、「いま ひろえる採集ポイント」の場所に光の柱を立てる(約20秒)。
   朝・夜だけの採集ポイント(朝露ハーブ・月明かりの魚影)は、いつ現れるかも教えてくれる。
--------------------------------------------------------- */
// 見晴らし台は島の西(x=-12.8)で中心を向いており、階段の下(島側)はおよそ x=-9.6。階段のすぐ手前に立った時だけ反応する
const LOOKOUT_STAIR_POS = { x: -9.9, z: 0 };
const LOOKOUT_TRIGGER_RADIUS = 1.5;
const LOOKOUT_BEAM_SECONDS = 20;
// kind: 'lookout'=見晴らし台で立てた採集ポイントの柱 / 'shop'=新しく解放された店を知らせる柱(店の紹介 checkShopRevealEvents から)
const lookoutBeams: { mesh: any; def?: IslandDiscoveryDef; left: number; kind: 'lookout' | 'shop' }[] = [];

/** 光の柱を1本つくって島に立てる(約7の高さ。どこからでも見える) */
function createIslandBeam(x: number, z: number, color: number, seconds: number, kind: 'lookout' | 'shop', def?: IslandDiscoveryDef): void {
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 7, 10, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide })
  );
  beam.position.set(x, 3.6, z);
  islandDiscoveryGroup.add(beam);
  lookoutBeams.push({ mesh: beam, def, left: seconds, kind });
}

/** 新しい店の上に光の柱を立てる (2026/10/23 追加。店の紹介 checkShopRevealEvents から呼ぶ) */
function spawnIslandShopBeam(x: number, z: number, color: number, seconds: number = 40): void {
  createIslandBeam(x, z, color, seconds, 'shop');
}

function isLookoutBuilt(): boolean {
  return typeof phaseCLandmarksBuilt !== 'undefined' && !!phaseCLandmarksBuilt;
}

/** まだひろっていない採集ポイントを「いま拾える」「あとで現れる」に分ける */
function surveyIslandDiscoveries(): { now: IslandDiscoveryDef[]; later: IslandDiscoveryDef[] } {
  const slot = islandDiscoveryTimeSlot();
  const pending = ISLAND_DISCOVERIES.filter(def => {
    const collected = islandDiscoveryCollected.has(def.id)
      || (typeof storyFlags !== 'undefined' && !!storyFlags[islandDiscoveryFlag(def)]);
    if (collected || !isIslandDiscoveryReachable(def)) return false;
    if (def.questOnly && !(typeof storyFlags !== 'undefined' && storyFlags.islandForageQuestAccepted)) return false;
    return true;
  });
  return {
    now: pending.filter(isIslandDiscoveryAvailable),
    later: pending.filter(def => !!def.time && def.time !== slot),
  };
}

function clearLookoutBeams(): void {
  // 見晴らし台の柱だけ片付ける(新しい店を知らせる柱は残す)
  for (let i = lookoutBeams.length - 1; i >= 0; i--) {
    const b = lookoutBeams[i]!;
    if (b.kind !== 'lookout') continue;
    islandDiscoveryGroup.remove(b.mesh);
    b.mesh.geometry?.dispose?.();
    b.mesh.material?.dispose?.();
    lookoutBeams.splice(i, 1);
  }
}

function openLookoutSurvey(): void {
  const { now, later } = surveyIslandDiscoveries();
  const lines: DialogueLine[] = [{ name: '', text: '見晴らし台から、島ぜんたいが 見わたせる。' }];
  clearLookoutBeams();
  if (now.length) {
    lines.push({ name: '', text: `いま ひろえそうな ものが ${now.length}か所 ある！ 光の柱が たっているところだ。（${now.map(d => d.name).join('、')}）` });
    now.forEach(def => createIslandBeam(def.pos.x, def.pos.z, def.color, LOOKOUT_BEAM_SECONDS, 'lookout', def));
  } else if (later.length) {
    const when = (d: IslandDiscoveryDef) => d.time === 'morning' ? '朝(5〜10時)' : '夜(18〜5時)';
    lines.push({ name: '', text: `いまは ひろえるものが 見あたらない。${later.map(d => `${when(d)}に ${d.name}`).join('、')}が 見つかりそうだ。` });
  } else {
    lines.push({ name: '', text: '島の ひろいものは ぜんぶ ひろったようだ。いい景色だ。' });
  }
  if (typeof showDialogue === 'function') showDialogue(lines);
}

/** 光の柱をゆらして、時間が来たら(または拾われたら)消す */
function updateLookoutBeams(dt: number): void {
  for (let i = lookoutBeams.length - 1; i >= 0; i--) {
    const b = lookoutBeams[i]!;
    b.left -= dt;
    const gone = b.left <= 0 || (!!b.def && !isIslandDiscoveryAvailable(b.def));
    if (gone) {
      islandDiscoveryGroup.remove(b.mesh);
      b.mesh.geometry?.dispose?.();
      b.mesh.material?.dispose?.();
      lookoutBeams.splice(i, 1);
      continue;
    }
    const fade = Math.min(1, b.left / 3); // 最後の3秒でうすくなる
    b.mesh.material.opacity = (0.4 + Math.sin(islandDiscoveryTime * 4 + i) * 0.12) * fade;
  }
}

function updateIslandDiscoveries(dt: number): void {
  if (typeof islandPlayer === 'undefined') return;
  updateLookoutBeams(dt);
  const npcActive = isForageNpcAvailable();
  forageNpc.visible = npcActive;
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const nearNpc = npcActive && Math.hypot(islandPlayer.position.x - forageNpc.position.x, islandPlayer.position.z - forageNpc.position.z) <= 1.65;
  const npcHint = npcActive ? updateForageNpc(dt, nearNpc, keyDown) : null;

  let nearDiscovery: IslandDiscoveryDef | null = null;
  for (const def of ISLAND_DISCOVERIES) {
    const visual = islandDiscoveryVisuals.get(def.id);
    if (!visual) continue;
    const available = isIslandDiscoveryAvailable(def);
    visual.visible = available;
    if (available) {
      visual.position.y = 0.08 + visual.userData.lift + Math.sin(islandDiscoveryTime * 2.8 + def.pos.x) * 0.04;
      visual.rotation.y += dt * 0.9;
      visual.userData.body.rotation.y -= dt * 1.2;
      visual.userData.glow.scale.setScalar(1 + Math.sin(islandDiscoveryTime * 3 + def.pos.z) * 0.15);
      const dist = Math.hypot(islandPlayer.position.x - def.pos.x, islandPlayer.position.z - def.pos.z);
      if (dist <= 1.35) nearDiscovery = def;
    }
  }

  let handledPress = false;
  if (nearDiscovery && keyDown && !islandDiscoveryKeyWasDown && !islandDiscoveryDialogueBusy()) {
    completeIslandDiscovery(nearDiscovery);
    nearDiscovery = null; // 拾った直後は案内を出さない
    handledPress = true;
  }
  // 見晴らし台の階段の下(採集ポイントが近い時はそちらを優先)
  const nearLookout = !nearDiscovery && !handledPress && isLookoutBuilt()
    && Math.hypot(islandPlayer.position.x - LOOKOUT_STAIR_POS.x, islandPlayer.position.z - LOOKOUT_STAIR_POS.z) <= LOOKOUT_TRIGGER_RADIUS;
  if (nearLookout && keyDown && !islandDiscoveryKeyWasDown && !islandDiscoveryDialogueBusy()) {
    openLookoutSurvey();
  }
  islandDiscoveryKeyWasDown = keyDown;

  // 会話中(旅人に話しかけた直後を含む)は案内を出さない。会話ウィンドウと重なるため。
  if (islandDiscoveryDialogueBusy()) {
    setIslandDiscoveryHint(null);
  } else if (nearDiscovery) {
    setIslandDiscoveryHint(`Z / Enter / Space で ${nearDiscovery.name}をひろう`);
  } else if (nearLookout) {
    setIslandDiscoveryHint('Z / Enter / Space で 島を見わたす');
  } else {
    setIslandDiscoveryHint(npcHint);
  }
}

window.hideIslandDiscoveryHint = hideIslandDiscoveryHint;
window.updateIslandDiscoveries = updateIslandDiscoveries;
window.spawnIslandShopBeam = spawnIslandShopBeam; // 2026/10/23 追加: 店の紹介(island-stage.ts checkShopRevealEvents)から呼ぶ

