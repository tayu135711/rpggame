/**
 * event-stage.ts — イベントステージ「実りのオアシス島」
 * 
 * 島の右側にあった「たい肥の丘（丘くん）」と「旅のひろい屋」が移住した、
 * 豊かな海と青空に浮かぶ円形の秘密のオアシス島。
 * 
 * 【特徴・遊びの要素】
 * 1. 浮島マップ: 緑の芝生、下部の岩コーン、広大な青い海、外周のヤシの木、色とりどりの花、流れる雲。
 * 2. 海賊ゾンビの襲来:
 *    お宝と実りを狙って海賊ゾンビが徘徊！
 *    プレイヤーを見つけると赤くブルブル激しく震えてタメてから、急ダッシュで猛追してくる！
 *    上からジャンプで踏みつけるか戦闘で倒すと、大量コイン・野いちご・木の実をドロップ！
 * 3. たい肥の丘（丘くん）:
 *    消費期限の切れた仲間や、ゾンビから奪還した栄養を投入して丘を育てる。
 * 4. 旅のひろい屋（実りの物々交換所）:
 *    収穫した野いちご・木の実を、回復薬・復活薬・限定装備「旅人の守り」と物々交換！
 * 5. あそびかたの手引き:
 *    桟橋の「あそびかたの手引き」看板(Z / Enter)と、ひろい屋の「あそびかたを聞く」で
 *    いつでも説明を読み返せる。初めて来た時は案内役が一度だけ説明する。
 *
 * 2026/11/16: 先制アタック・物々交換成立時の「ペルソナ風カットイン」は不要との要望で廃止した。
 */

interface HarvestTradeItem {
  id: string;
  name: string;
  desc: string;
  costBerries: number;
  costNuts: number;
  onTrade: () => void;
}

interface EventGardenFoe {
  g: any;
  x: number;
  z: number;
  t: number;
  seed: number;
  spawnCount: number; // 個体ごとの再出現回数。配置パターンを循環させる
  m: number;   // 0: 通常徘徊, 1: 予告タメ(赤ブルブル), 2: 急ダッシュ
  tm: number;  // モードタイマー
  dashX: number; // 予告中に固定する突進方向X
  dashZ: number; // 予告中に固定する突進方向Z
  dashTravelled: number; // 今回の突進で進んだ距離
  dashPattern: number; // 0:直線, 1:蛇行, 2:短距離高速
  dashSide: number; // 蛇行方向
  archetype: number; // 0:猛追型, 1:狡猾型, 2:短気型, 3:重装型
  attackRange: number;
  windupDuration: number;
  recoveryDuration: number;
  chaseSpeed: number;
  coordinationCooldown: number; // 次の連携指示までの待ち時間
  flankX: number; // 連携時に回り込む目標地点X
  flankZ: number; // 連携時に回り込む目標地点Z
  arms: any[];
  alive: boolean;
}

let eventGardenSceneActive = false;
let eventGardenTime = 0;
let eventGardenPromptTarget: 'compost' | 'forage' | 'boat' | 'helpSign' | null = null;
let eventGardenKeyWasDown = false;

// イベントステージ用の装飾・島オブジェクト保持
const eventGardenDecorations: any[] = [];
const eventGardenClouds: any[] = [];
const eventGardenFoes: EventGardenFoe[] = [];
const eventGardenParticles: any[] = [];


/** 実りのオアシスイベントの長期進行。旧セーブデータでは初期値を使う。 */
interface EventGardenSaveState {
  piratesDefeated: number;
  bossCleared: boolean;
  bossWins: number;
  claimedMilestones: number[];
  claimedBossMilestones: number[];
}
let eventGardenProgress: EventGardenSaveState = {
  piratesDefeated: 0,
  bossCleared: false,
  bossWins: 0,
  claimedMilestones: [],
  claimedBossMilestones: [],
};
let eventGardenBoss: any = null;
let eventGardenBossHp = 3;
let eventGardenBossCooldown = 0;
let eventGardenBossPromptCooldown = 0;
let eventGardenKillsSinceBoss = 0; // 船長を倒してから撃退した海賊ゾンビの数(再戦の登場条件。この訪問中だけ数える)
const EVENT_GARDEN_BOSS_REMATCH_KILLS = 8;
let eventGardenQuestHud: HTMLElement | null = null;

function getEventGardenSaveState(): EventGardenSaveState {
  return {
    piratesDefeated: Math.max(0, Math.floor(eventGardenProgress.piratesDefeated || 0)),
    bossCleared: !!eventGardenProgress.bossCleared,
    bossWins: Math.max(0, Math.floor(eventGardenProgress.bossWins || 0)),
    claimedMilestones: [...new Set(eventGardenProgress.claimedMilestones || [])],
    claimedBossMilestones: [...new Set(eventGardenProgress.claimedBossMilestones || [])],
  };
}

function restoreEventGardenSaveState(raw: Partial<EventGardenSaveState> = {}): void {
  eventGardenProgress = {
    piratesDefeated: Math.max(0, Math.floor(Number(raw.piratesDefeated) || 0)),
    bossCleared: !!raw.bossCleared,
    bossWins: Math.max(0, Math.floor(Number(raw.bossWins) || 0)),
    claimedMilestones: Array.isArray(raw.claimedMilestones)
      ? [...new Set(raw.claimedMilestones.map(Number).filter(n => [5, 15, 30, 50].includes(n)))]
      : [],
    claimedBossMilestones: Array.isArray(raw.claimedBossMilestones)
      ? [...new Set(raw.claimedBossMilestones.map(Number).filter(n => [3, 5, 10].includes(n)))]
      : [],
  };
  updateEventGardenQuestHud();
}

(window as any).getEventGardenSaveState = getEventGardenSaveState;
(window as any).restoreEventGardenSaveState = restoreEventGardenSaveState;

function updateEventGardenQuestHud(): void {
  const status = eventGardenQuestHud?.querySelector('#event-garden-quest-status');
  if (!status) return;
  const defeated = eventGardenProgress.piratesDefeated;
  const bossUnlocked = defeated >= 8;
  const nextMilestone = [5, 15, 30, 50].find(n => n > defeated && !eventGardenProgress.claimedMilestones.includes(n));
  const nextBossMilestone = [3, 5, 10].find(n => n > eventGardenProgress.bossWins && !eventGardenProgress.claimedBossMilestones.includes(n));
  const objective = bossUnlocked
    ? (eventGardenProgress.bossCleared
      ? `★ 第1章クリア！源泉は解放された\n船長撃破 ${eventGardenProgress.bossWins}回 / 再戦可能`
      : `⚔ カビカビ船長に挑戦！\nジャンプで踏みつけて HP ${eventGardenBossHp}/3`)
    : `海賊ゾンビを撃退 ${defeated}/8体\nあと ${Math.max(0, 8 - defeated)}体で船長が出現`;
  const pirateGoal = nextMilestone ? `次の討伐報酬：${nextMilestone}体` : '海賊討伐報酬コンプリート';
  const bossGoal = nextBossMilestone ? `船長討伐報酬：${eventGardenProgress.bossWins}/${nextBossMilestone}勝` : '船長討伐報酬コンプリート';
  status.textContent = `${objective}\n${pirateGoal} / ${bossGoal}`;
}

function mountEventGardenQuestHud(): void {
  if (!eventGardenQuestHud) {
    const hud = document.createElement('aside');
    hud.id = 'event-garden-quest-hud';
    hud.innerHTML = `
      <span class="event-garden-quest-kicker">EVENT EPISODE 01</span>
      <strong class="event-garden-quest-title">実りのオアシス ― 源泉を取り戻せ</strong>
      <div id="event-garden-quest-status" aria-live="polite"></div>
      <div class="event-garden-quest-rewards">海賊討伐 5 / 15 / 30 / 50体 ＋ 船長 3 / 5 / 10勝で追加報酬</div>
    `;
    document.body.appendChild(hud);
    eventGardenQuestHud = hud;
  }
  eventGardenQuestHud.style.display = 'block';
  updateEventGardenQuestHud();
}

function unmountEventGardenQuestHud(): void {
  eventGardenQuestHud?.remove();
  eventGardenQuestHud = null;
}

/** パーティクル放出演出 */
function spawnGardenBurst(x: number, y: number, z: number, colorHex: number = 0xffd23d): void {
  const scene = (window as any).scene;
  if (!scene) return;
  const geom = new THREE.BoxGeometry(0.25, 0.25, 0.25);
  const mat = new THREE.MeshBasicMaterial({ color: colorHex });
  for (let i = 0; i < 20; i++) {
    const p = new THREE.Mesh(geom, mat);
    p.position.set(x, y, z);
    scene.add(p);
    eventGardenParticles.push({
      mesh: p,
      vx: (Math.random() - 0.5) * 8,
      vy: Math.random() * 8 + 3,
      vz: (Math.random() - 0.5) * 8,
      life: 1.0,
    });
  }
}

/** 旅のひろい屋の実り物々交換メニュー */
function openHarvestTradeModal(): void {
  const compostState = (typeof window.getCompostSaveState === 'function')
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };

  const trades: HarvestTradeItem[] = [
    {
      id: 'potion',
      name: 'HPポーション',
      desc: '味方1人のHPを50回復する',
      costBerries: 1,
      costNuts: 0,
      onTrade: () => {
        if (typeof window.playerInventory !== 'undefined') {
          window.playerInventory.potion = (window.playerInventory.potion || 0) + 1;
        }
      }
    },
    {
      id: 'mpPotion',
      name: 'MPポーション',
      desc: '味方1人のMPを30回復する',
      costBerries: 2,
      costNuts: 0,
      onTrade: () => {
        if (typeof window.playerInventory !== 'undefined') {
          window.playerInventory.mpPotion = (window.playerInventory.mpPotion || 0) + 1;
        }
      }
    },
    {
      id: 'revive',
      name: 'げんきのかけら',
      desc: 'たおれた仲間1人をHP半分で復活させる',
      costBerries: 0,
      costNuts: 1,
      onTrade: () => {
        if (typeof window.playerInventory !== 'undefined') {
          window.playerInventory.revive = (window.playerInventory.revive || 0) + 1;
        }
      }
    },
    {
      id: 'coins',
      name: 'ゴールド袋 (150 G)',
      desc: '海賊たちから取り返したコイン袋',
      costBerries: 0,
      costNuts: 2,
      onTrade: () => {
        if (typeof window.coins === 'number') {
          window.coins += 150;
          if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
        }
      }
    },
    {
      id: 'charm',
      name: '旅人の守り (限定装備)',
      desc: 'ひろい屋お手製の特別な装飾品 (HP+30, 攻撃力+8)',
      costBerries: 2,
      costNuts: 2,
      onTrade: () => {
        if (Array.isArray(window.playerEquipInventory)) {
          window.playerEquipInventory.push({
            id: 'equip-traveler-charm-' + Date.now(),
            name: '旅人の守り',
            part: '服',
            rarity: 4,
            hpBonus: 30,
            atkBonus: 8,
          });
        }
      }
    }
  ];

  if (typeof window.openConfirmDialog === 'function') {
    const available = trades.find(t => compostState.berries >= t.costBerries && compostState.nuts >= t.costNuts);
    if (!available) {
      if (typeof window.showDialogue === 'function') {
        window.showDialogue([
          { name: '旅のひろい屋', text: '実りを交換するには、たい肥の丘や海賊ゾンビから「野いちご」や「木の実」を集めてきてね！' },
          { name: '旅のひろい屋', text: '丘くんを育てるか、島をうろつく海賊ゾンビを上から踏んでたおすと手に入るよ。' },
        ]);
      } else if (typeof window.showToast === 'function') {
        window.showToast('野いちごや木の実が足りないよ。たい肥の丘や海賊ゾンビから手に入れよう！');
      }
      return;
    }

    const header = `旅のひろい屋「実りを持ってきてくれたんだね！\n現在の実り: 野いちご ${compostState.berries}こ / 木の実 ${compostState.nuts}こ」`;

    window.openConfirmDialog({
      message: `${header}\n\nおすすめの交換:\n【${available.name}】と交換しますか？\n(${available.desc})`,
      yesLabel: '交換する',
      noLabel: 'やめる',
      onYes: () => {
        compostState.berries -= available.costBerries;
        compostState.nuts -= available.costNuts;
        if (typeof window.restoreCompostSaveState === 'function') {
          window.restoreCompostSaveState(compostState);
        }
        available.onTrade();
        if (typeof window.saveGame === 'function') window.saveGame(false);

        if (typeof window.showToast === 'function') {
          window.showToast(`「${available.name}」を手に入れた！`);
        }
        if (typeof window.SFX !== 'undefined' && typeof window.SFX.coin === 'function') {
          window.SFX.coin();
        }

        if (typeof window.showDialogue === 'function') {
          window.showDialogue([
            { name: '旅のひろい屋', text: `ありがとう！「${available.name}」を どうぞ！` },
            { name: '旅のひろい屋', text: 'また実りができたら いつでも持ってきてね！' },
          ]);
        }
      }
    });
  }
}

/** イベントステージの詳しいあそびかた説明ダイアログ */
function showEventGardenHelpDialogue(onComplete?: () => void): void {
  if (typeof window.showDialogue !== 'function') return;
  const defeated = eventGardenProgress.piratesDefeated;
  window.showDialogue([
    { name: '旅のひろい屋', text: '【実りのオアシス 第1章：封じられた源泉】\n海賊ゾンビたちが島の源泉を封じ、実りが少なくなってしまったんだ。船長を追い払い、源泉を取り戻してほしい！' },
    { name: '旅のひろい屋', text: `①【海賊ゾンビを8体撃退】\n外周のゾンビを上からジャンプで踏みつけよう。現在 ${defeated}/8体。8体撃退すると、源泉の前にカビカビ船長が現れるよ！` },
    { name: '旅のひろい屋', text: '②【カビカビ船長との決戦】\n船長にはジャンプ攻撃を3回当てよう。赤い目をよく見て、近づいたらタイミングよく踏みつけるんだ。倒せば源泉が解放され、この章の物語は完結するよ。' },
    { name: '旅のひろい屋', text: '③【やりこみ報酬】\nゾンビ撃退5・15・30・50体で追加報酬！船長は何度でも再戦できて、3・5・10勝でも特別報酬がもらえるよ。再戦のたびにゴールドや実りも手に入るから、交換素材を集めよう。' },
    { name: '旅のひろい屋', text: '④【島の施設】\n丘くんに消費期限切れの仲間を預けて育てたり、ぼくと野いちご・木の実を交換したりもできるよ。南の船かリタイアボタンでいつでも帰れるんだ。' }
  ], onComplete);
}

/** 旅のひろい屋への話しかけ処理 */
function talkToForageNpcInGarden(): void {
  if (typeof window.showDialogue !== 'function') return;

  const compostState = (typeof window.getCompostSaveState === 'function')
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };

  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: `旅のひろい屋「ようこそ実りのオアシス島へ！\n現在の所持実り: 野いちご ${compostState.berries}こ / 木の実 ${compostState.nuts}こ\n\nどうする？」`,
      yesLabel: '実りを交換する',
      noLabel: 'あそびかたを聞く',
      onYes: () => {
        openHarvestTradeModal();
      },
      onNo: () => {
        showEventGardenHelpDialogue(() => {
          openHarvestTradeModal();
        });
      }
    });
  } else {
    showEventGardenHelpDialogue(() => {
      openHarvestTradeModal();
    });
  }
}

/** たい肥の丘へのインタラクト処理 */
function interactWithCompostInGarden(): void {
  if (typeof window.showDialogue === 'function') {
    window.showDialogue([
      { name: '丘くん', text: '•ᴗ• (たい肥の丘は あたたかく 微笑んでいる！)' },
      { name: '丘くん', text: '消費期限の切れた仲間を たい肥にして、オアシスの丘を育てる？' },
    ], () => {
      if (typeof (window as any).openCompostModal === 'function') {
        (window as any).openCompostModal();
      }
    });
  } else if (typeof (window as any).openCompostModal === 'function') {
    (window as any).openCompostModal();
  }
}

/** 桟橋の船を調べて島へ戻る処理 */
function returnToIslandFromGarden(): void {
  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: '船に乗って、自分の島へ戻りますか？',
      yesLabel: '島へ戻る',
      noLabel: 'ここに残る',
      onYes: () => {
        leaveEventGardenStage();
      }
    });
  } else {
    leaveEventGardenStage();
  }
}

/** イベントステージを片付けて島へ帰還する */
function leaveEventGardenStage(): void {
  eventGardenSceneActive = false;
  unmountEventGardenQuestHud();
  eventGardenBoss = null;
  eventGardenBossHp = 3;
  eventGardenKillsSinceBoss = 0;
  eventGardenBossCooldown = 0;

  // 装飾メッシュ・浮島・海面の片付け
  eventGardenDecorations.forEach(obj => {
    if (window.scene) window.scene.remove(obj);
    obj.traverse?.((child: any) => {
      child.geometry?.dispose?.();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m: any) => m?.dispose?.());
    });
  });
  eventGardenDecorations.length = 0;

  // 雲の片付け
  eventGardenClouds.forEach(c => {
    if (window.scene) window.scene.remove(c);
  });
  eventGardenClouds.length = 0;

  // 海賊ゾンビの片付け
  eventGardenFoes.forEach(f => {
    if (window.scene) window.scene.remove(f.g);
  });
  eventGardenFoes.length = 0;

  // パーティクルの片付け
  eventGardenParticles.forEach(p => {
    if (window.scene) window.scene.remove(p.mesh);
  });
  eventGardenParticles.length = 0;

  // たい肥の丘と旅のひろい屋をシーンから退避
  const compostHill = (window as any).compostHill;
  if (compostHill && window.scene) window.scene.remove(compostHill);
  const forageNpc = (window as any).forageNpc;
  if (forageNpc && window.scene) {
    window.scene.remove(forageNpc);
    forageNpc.visible = false;
  }

  // 島のオーバーレイを開く
  if (typeof (window as any).openIslandOverlay === 'function') {
    (window as any).openIslandOverlay();
  }
}

/** プレイヤーの左右どちらかへ回り込む連携攻撃の待機地点。 */
function getEventGardenFlankPoint(px: number, pz: number, leaderX: number, leaderZ: number, side: number, radius: number = 5.2): { x: number; z: number } {
  const dx = px - leaderX;
  const dz = pz - leaderZ;
  const length = Math.hypot(dx, dz) || 1;
  const nx = dx / length;
  const nz = dz / length;
  // リーダーの進行方向に対して左右へずらし、正面と側面から挟む。
  return { x: px + (-nz * side * radius), z: pz + (nx * side * radius) };
}

/**
 * 実りのオアシス用の敵隊形。
 * 中央の施設・プレイヤー初期位置を避け、外周から違う角度で圧力をかける。
 * 配置パターンは再出現ごとに循環し、同じ3体でも毎回同じ円形にならない。
 */
const EVENT_GARDEN_FORMATIONS = [
  { name: 'ring', angles: [0, 120, 240], radii: [14.8, 15.6, 14.8] },
  { name: 'wedge', angles: [-28, 0, 28], radii: [13.2, 15.0, 13.2] },
  { name: 'flank', angles: [-72, 0, 72], radii: [15.8, 13.0, 15.8] },
  { name: 'stagger', angles: [12, 132, 252], radii: [12.8, 16.2, 14.4] },
  { name: 'ambush', angles: [150, 180, 210], radii: [14.2, 16.0, 14.2] },
];
const EVENT_GARDEN_FOE_MIN_DISTANCE = 2.25;
const EVENT_GARDEN_FOE_MAX_RADIUS = 20.5;

function getEventGardenSpawnPoint(f: EventGardenFoe): { x: number; z: number; formation: string } {
  // spawnCountは配置を決める前の回数。初回の3体は同じ隊形に揃い、
  // 個体が再出現するたびに、その個体だけ次の隊形へ進む。
  const formationIndex = Math.max(0, f.spawnCount || 0) % EVENT_GARDEN_FORMATIONS.length;
  const formation = EVENT_GARDEN_FORMATIONS[formationIndex]!;
  const slot = ((Math.abs(f.seed) % formation.angles.length) + formation.angles.length) % formation.angles.length;
  const rotation = ((Math.max(0, f.spawnCount || 0) * 37) % 360) * Math.PI / 180;
  // 個体差は小さく固定し、同じ個体・同じ再出現回数なら必ず同じ位置になる。
  const jitter = Math.sin((f.seed + 1) * 12.9898 + (f.spawnCount + 1) * 78.233) * 0.035;
  const angle = (formation.angles[slot]! * Math.PI / 180) + rotation + jitter;
  const radius = formation.radii[slot]! + Math.cos((f.seed + 2) * 4.17 + f.spawnCount) * 0.25;
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, formation: formation.name };
}

/** 敵同士の重なりをほどき、円形島の歩行可能な範囲へ戻す。 */
function resolveEventGardenFoeSpacing(foes: EventGardenFoe[], iterations: number = 8): void {
  const active = foes.filter(f => f.alive);
  for (let pass = 0; pass < iterations; pass++) {
    for (let i = 0; i < active.length; i++) {
      const a = active[i]!;
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j]!;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let distance = Math.hypot(dx, dz);
        if (distance >= EVENT_GARDEN_FOE_MIN_DISTANCE) continue;
        if (distance < 0.0001) {
          const fallback = ((Math.abs(a.seed * 31 + b.seed * 17) % 360) * Math.PI) / 180;
          dx = Math.cos(fallback);
          dz = Math.sin(fallback);
          distance = 1;
        }
        const push = (EVENT_GARDEN_FOE_MIN_DISTANCE - distance) * 0.5;
        const nx = dx / distance;
        const nz = dz / distance;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
      }
    }
    for (const f of active) {
      const radius = Math.hypot(f.x, f.z);
      if (radius > EVENT_GARDEN_FOE_MAX_RADIUS && radius > 0) {
        const scale = EVENT_GARDEN_FOE_MAX_RADIUS / radius;
        f.x *= scale;
        f.z *= scale;
      }
    }
  }
}

/** 海賊ゾンビ1体をスポーン */
function spawnEventGardenFoe(f: EventGardenFoe, angle?: number): void {
  let x: number, z: number;
  if (typeof angle === 'number') {
    // 初回配置も均等な円形固定ではなく、個体ごとに半径を変える。
    const radius = 13.2 + (Math.abs(f.seed) % 3) * 1.35;
    x = Math.cos(angle) * radius;
    z = Math.sin(angle) * radius;
  } else {
    const point = getEventGardenSpawnPoint(f);
    x = point.x;
    z = point.z;
  }
  f.x = x;
  f.z = z;
  f.spawnCount = (f.spawnCount || 0) + 1;
  f.t = 0;
  f.m = 0;
  f.tm = 1.6 + Math.random() * 1.4;
  f.dashX = 0;
  f.dashZ = 0;
  f.dashTravelled = 0;
  f.dashPattern = 0;
  f.dashSide = 1;
  // 個体のseedから戦闘気質を固定。再スポーンしても同じ性格を保つ。
  f.archetype = Math.abs(f.seed) % 4;
  f.attackRange = [10.5, 8.8, 12.0, 9.6][f.archetype];
  f.windupDuration = [0.58, 0.88, 0.42, 1.05][f.archetype];
  f.recoveryDuration = [0.82, 1.12, 1.48, 1.72][f.archetype];
  f.chaseSpeed = [3.15, 2.55, 3.65, 2.25][f.archetype];
  f.coordinationCooldown = 0;
  f.flankX = f.x;
  f.flankZ = f.z;
  f.alive = true;
  f.g.visible = true;
  f.g.position.set(f.x, 0, f.z);
  f.g.rotation.y = Math.atan2(-f.x, -f.z);
  f.g.userData.spawnCount = f.spawnCount;
}

/** 海賊ゾンビをジャンプで踏みつけた、または倒したときの処理 */
function defeatEventGardenFoe(f: EventGardenFoe, isJumpStomp: boolean): void {
  if (!f.alive) return;
  f.alive = false;
  f.g.visible = false;
  f.t = 7.5; // 7.5秒後に再スポーン

  // パーティクル＆サウンド
  spawnGardenBurst(f.x, 1.2, f.z, 0x9b6fe0);
  spawnGardenBurst(f.x, 1.5, f.z, 0xffd23d);

  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.hitBig === 'function') {
    (window as any).SFX.hitBig();
  }

  // 報酬: コイン + 野いちご + 木の実
  const earnedCoins = 50 + Math.floor(Math.random() * 31);
  if (typeof window.coins === 'number') {
    window.coins += earnedCoins;
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  }

  const compostState = (typeof window.getCompostSaveState === 'function')
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };

  compostState.berries++;
  if (Math.random() < 0.65) compostState.nuts++;
  compostState.growth++;

  // 章の討伐数はセーブに残し、再訪・再起動後も続きから挑戦できる。
  eventGardenProgress.piratesDefeated += 1;
  const milestones = [
    { count: 5, berries: 2, nuts: 1, coins: 150 },
    { count: 15, berries: 3, nuts: 2, coins: 300 },
    { count: 30, berries: 5, nuts: 3, coins: 600 },
    { count: 50, berries: 8, nuts: 5, coins: 1000 },
  ];
  let milestoneMessage = '';
  for (const milestone of milestones) {
    if (eventGardenProgress.piratesDefeated >= milestone.count && !eventGardenProgress.claimedMilestones.includes(milestone.count)) {
      eventGardenProgress.claimedMilestones.push(milestone.count);
      compostState.berries += milestone.berries;
      compostState.nuts += milestone.nuts;
      compostState.growth += 1;
      if (typeof window.coins === 'number') window.coins += milestone.coins;
      milestoneMessage += `\n★ ${milestone.count}体達成！ +${milestone.coins}G / 野いちご+${milestone.berries} / 木の実+${milestone.nuts}`;
    }
  }
  if (typeof window.restoreCompostSaveState === 'function') window.restoreCompostSaveState(compostState);
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  if (typeof window.saveGame === 'function') window.saveGame(false);

  // 初回: 8体撃退で船長が現れる。クリア後: 船長を倒してから8体撃退するたびに再戦にやってくる。
  // (2026/11/17 修正: 倒した直後の1体で、体力0の船長がすぐ復活して1回踏むだけで毎回報酬が出る不具合)
  if (eventGardenBoss && !eventGardenBoss.visible) {
    const isFirstAppearance = !eventGardenProgress.bossCleared;
    if (!isFirstAppearance) eventGardenKillsSinceBoss++;
    const appears = isFirstAppearance ? eventGardenProgress.piratesDefeated >= 8 : eventGardenKillsSinceBoss >= EVENT_GARDEN_BOSS_REMATCH_KILLS;
    if (appears) {
      eventGardenBossHp = 3;
      eventGardenBossCooldown = 1.5;
      (eventGardenBoss.userData.hpOrbs || []).forEach((orb: any) => { orb.visible = true; });
      eventGardenBoss.visible = true;
      if (typeof window.showDialogue === 'function') {
        window.showDialogue(isFirstAppearance ? [
          { name: '案内', text: '海賊ゾンビを8体撃退した！源泉を封じていたカビカビ船長が姿を現した！' },
          { name: 'カビカビ船長', text: 'ここから先は通さんぞ！ジャンプで3回、ワシを踏みつけてみろ！' },
        ] : [
          { name: 'カビカビ船長', text: 'リベンジに来たぞ！今度こそ負けん！（ジャンプで3回踏みつけよう）' },
        ]);
      }
    }
  }
  updateEventGardenQuestHud();

  // 撃破トースト
  if (typeof window.showToast === 'function') {
    window.showToast(isJumpStomp
      ? `ナイスストンプ！ 海賊ゾンビ撃退！ +${earnedCoins}G / 野いちご+1 / 木の実+1`
      : `海賊ゾンビを撃退！ +${earnedCoins}G / 野いちご+1 / 木の実+1`);
    if (milestoneMessage) window.showToast(milestoneMessage);
  }
}

/** 源泉を封じているイベントボスを作る。3回のジャンプ踏みつけで撃破できる。 */
function buildEventGardenBoss(scene: any): any {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4b245f, roughness: 0.62 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x25172f, roughness: 0.72 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe3b64e, metalness: 0.35, roughness: 0.36 });
  const boneMat = new THREE.MeshStandardMaterial({ color: 0xffe9c5, roughness: 0.7 });
  const redMat = new THREE.MeshBasicMaterial({ color: 0xff3030 });
  const add = (geometry: any, material: any, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  add(new THREE.BoxGeometry(2.15, 2.0, 1.55), bodyMat, 0, 1.2, 0);
  add(new THREE.BoxGeometry(1.55, 1.25, 1.35), darkMat, 0, 2.75, 0.08);
  add(new THREE.BoxGeometry(0.22, 0.22, 0.12), redMat, -0.34, 2.9, 0.78);
  add(new THREE.BoxGeometry(0.22, 0.22, 0.12), redMat, 0.34, 2.9, 0.78);
  add(new THREE.BoxGeometry(0.9, 0.14, 0.12), boneMat, 0, 2.48, 0.79);
  // 海賊帽子と頭の金飾り
  add(new THREE.CylinderGeometry(1.05, 0.9, 0.18, 8), darkMat, 0, 3.43, 0.03);
  const hatTop = add(new THREE.BoxGeometry(1.35, 0.62, 0.95), darkMat, 0, 3.76, 0.02);
  hatTop.rotation.z = -0.06;
  add(new THREE.SphereGeometry(0.18, 8, 8), goldMat, 0, 4.12, 0.08);
  // 腕とベルト
  [-1, 1].forEach(side => {
    const arm = add(new THREE.BoxGeometry(0.38, 1.25, 0.42), bodyMat, side * 1.18, 1.42, 0.02);
    arm.rotation.z = side * 0.22;
  });
  add(new THREE.BoxGeometry(2.12, 0.22, 1.62), goldMat, 0, 0.63, 0);
  add(new THREE.BoxGeometry(0.38, 0.3, 0.12), goldMat, 0, 0.63, 0.84);

  const hpOrbs: any[] = [];
  for (let i = 0; i < 3; i++) {
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: 0xff5a6f }));
    orb.position.set((i - 1) * 0.62, 4.55, 0.1);
    group.add(orb);
    hpOrbs.push(orb);
  }
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const plaque = (window as any).buildAltarPlaque([
      { text: 'カビカビ船長', size: 34, color: '#fff4d7' },
      { text: 'JUMP × 3', size: 23, color: '#ffcb65' },
    ], '#43204e', '#e0a93c', 2.5, 0.72);
    plaque.position.set(0, 5.25, 0);
    group.add(plaque);
  }
  group.userData.hpOrbs = hpOrbs;
  group.userData.bodyMat = bodyMat;
  group.position.set(0, 0, -10.4);
  group.visible = eventGardenProgress.piratesDefeated >= 8;
  scene.add(group);
  return group;
}

function defeatEventGardenBoss(): void {
  if (!eventGardenBoss || !eventGardenBoss.visible) return;
  const firstClear = !eventGardenProgress.bossCleared;
  eventGardenBoss.visible = false;
  eventGardenProgress.bossCleared = true;
  eventGardenProgress.bossWins += 1;
  eventGardenKillsSinceBoss = 0;

  const compostState = typeof window.getCompostSaveState === 'function'
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };
  const rewardCoins = firstClear ? 900 : 350;
  compostState.berries += firstClear ? 5 : 2;
  compostState.nuts += firstClear ? 4 : 1;
  compostState.growth += 2;

  // クリア後の長期やりこみ: 船長3・5・10勝で一度だけ特別報酬を付与する。
  const bossWinMilestones = [
    { count: 3, coins: 500, berries: 3, nuts: 2 },
    { count: 5, coins: 1000, berries: 5, nuts: 3 },
    { count: 10, coins: 2500, berries: 10, nuts: 8 },
  ];
  let bonusCoins = 0;
  const bonusMessages: string[] = [];
  for (const milestone of bossWinMilestones) {
    if (eventGardenProgress.bossWins >= milestone.count && !eventGardenProgress.claimedBossMilestones.includes(milestone.count)) {
      eventGardenProgress.claimedBossMilestones.push(milestone.count);
      bonusCoins += milestone.coins;
      compostState.berries += milestone.berries;
      compostState.nuts += milestone.nuts;
      compostState.growth += 1;
      bonusMessages.push(`★ 船長${milestone.count}勝達成！ +${milestone.coins}G / 野いちご+${milestone.berries} / 木の実+${milestone.nuts}`);
    }
  }

  if (typeof window.restoreCompostSaveState === 'function') window.restoreCompostSaveState(compostState);
  if (typeof window.coins === 'number') window.coins += rewardCoins + bonusCoins;
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  if (typeof window.saveGame === 'function') window.saveGame(false);
  updateEventGardenQuestHud();

  spawnGardenBurst(eventGardenBoss.position.x, 2.0, eventGardenBoss.position.z, 0xffd45c);
  spawnGardenBurst(eventGardenBoss.position.x, 3.2, eventGardenBoss.position.z, 0x86e5ff);
  if (typeof (window as any).SFX?.hitBig === 'function') (window as any).SFX.hitBig();

  if (typeof window.showDialogue === 'function') {
    window.showDialogue(firstClear ? [
      { name: 'カビカビ船長', text: 'ぐわああっ！封印が解けちまった……！源泉の光を返す！' },
      { name: '旅のひろい屋', text: '源泉が輝きを取り戻した！これでオアシスに実りが戻るね。ありがとう！' },
      { name: '案内', text: '【第1章 完】実りのオアシスの物語はここで完結！海賊ゾンビの討伐報酬や船長との再戦は、これからも何度でも挑戦できるよ。' },
    ] : [
      { name: 'カビカビ船長', text: 'また負けたぁ！だが、次こそは勝つぞ……！' },
      { name: '旅のひろい屋', text: `再戦ありがとう！ ${rewardCoins}Gと実りを受け取ってね。` },
    ]);
  }
  if (typeof window.showToast === 'function') {
    window.showToast(firstClear
      ? `第1章クリア！ +${rewardCoins}G / 野いちご+5 / 木の実+4`
      : `船長再戦クリア！ +${rewardCoins}G / 野いちご+2 / 木の実+1`);
    bonusMessages.forEach(message => window.showToast(message));
  }
}

function updateEventGardenBoss(dt: number, px: number, pz: number, py: number): void {
  if (!eventGardenBoss) return;
  eventGardenBossCooldown = Math.max(0, eventGardenBossCooldown - dt);
  eventGardenBossPromptCooldown = Math.max(0, eventGardenBossPromptCooldown - dt);
  if (!eventGardenBoss.visible) return;

  eventGardenBoss.position.y = Math.sin(eventGardenTime * 2.1) * 0.08;
  eventGardenBoss.rotation.y = Math.sin(eventGardenTime * 0.55) * 0.12;
  eventGardenBoss.children.forEach((child: any, i: number) => {
    if (child.geometry?.type === 'OctahedronGeometry') child.rotation.y += dt * (1.2 + i * 0.12);
  });

  const dx = px - eventGardenBoss.position.x;
  const dz = pz - eventGardenBoss.position.z;
  const distance = Math.hypot(dx, dz);
  if (distance > 2.15 || eventGardenBossCooldown > 0) return;

  if (py > 0.85) {
    eventGardenBossHp = Math.max(0, eventGardenBossHp - 1);
    eventGardenBossCooldown = 1.05;
    eventGardenBoss.scale.set(1.12, 0.88, 1.12);
    window.setTimeout(() => { if (eventGardenBoss) eventGardenBoss.scale.set(1, 1, 1); }, 180);
    const hpOrbs = eventGardenBoss.userData.hpOrbs || [];
    hpOrbs.forEach((orb: any, index: number) => { orb.visible = index < eventGardenBossHp; });
    spawnGardenBurst(eventGardenBoss.position.x, 3.5, eventGardenBoss.position.z, 0xff5a6f);
    updateEventGardenQuestHud();
    if (eventGardenBossHp <= 0) {
      defeatEventGardenBoss();
    } else if (typeof window.showToast === 'function') {
      window.showToast(`ナイスストンプ！ 船長のHP ${eventGardenBossHp}/3`);
    }
  } else if (eventGardenBossPromptCooldown <= 0) {
    eventGardenBossPromptCooldown = 2.2;
    if (typeof window.showToast === 'function') window.showToast('カビカビ船長は強敵！ジャンプして上から踏みつけよう！');
  }
}

/** イベントステージのセットアップ */
function setupEventStageGarden(): void {
  eventGardenSceneActive = true;
  eventGardenTime = 0;
  eventGardenPromptTarget = null;
  eventGardenKeyWasDown = false;

  (window as any).currentStageNo = 99;
  (window as any).currentMapMode = 'eventGarden';
  if (typeof (window as any).captureUsesLeft !== 'undefined') {
    (window as any).captureUsesLeft = (window as any).MAX_CAPTURE_USES || 3;
  }

  const minimapWrap = document.getElementById('minimap-wrap');
  if (minimapWrap) minimapWrap.style.display = 'none';

  const bgmPaths = (window as any).BGM_PATHS || {};
  if (typeof (window as any).playBgm === 'function') {
    (window as any).playBgm(bgmPaths.village || bgmPaths.main || '');
  }

  if (typeof (window as any).clearStageObjects === 'function') (window as any).clearStageObjects();
  if (typeof (window as any).setupMazeFloor === 'function') (window as any).setupMazeFloor();

  const scene = (window as any).scene;
  if (!scene) return;

  eventGardenBoss = null;
  eventGardenBossHp = 3;
  eventGardenKillsSinceBoss = 0;
  eventGardenBossCooldown = 0;
  eventGardenBossPromptCooldown = 0;
  mountEventGardenQuestHud();

  // ① 青空と澄んだフォグ
  scene.background = new THREE.Color(0x9ad8ff);
  if (scene.fog) {
    scene.fog.color.setHex(0xbfe6ff);
    scene.fog.near = 28;
    scene.fog.far = 85;
  }

  // ② コピーライト・ラン 3D 風の「円形浮島」ベース
  // 芝生の大地 (上面)
  const islandGround = new THREE.Mesh(
    new THREE.CylinderGeometry(24, 23, 2, 48),
    new THREE.MeshLambertMaterial({ color: 0x6fcf6a })
  );
  islandGround.position.set(0, -1, 0);
  islandGround.receiveShadow = true;
  scene.add(islandGround);
  eventGardenDecorations.push(islandGround);

  // 浮島底面の岩コーン (下向き)
  const bottomRock = new THREE.Mesh(
    new THREE.ConeGeometry(23, 18, 14),
    new THREE.MeshLambertMaterial({ color: 0x8a7560 })
  );
  bottomRock.position.set(0, -11, 0);
  bottomRock.rotation.x = Math.PI;
  scene.add(bottomRock);
  eventGardenDecorations.push(bottomRock);

  // 広大に広がる青い海面
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshLambertMaterial({ color: 0x4aa8e8 })
  );
  ocean.position.set(0, -14, 0);
  ocean.rotation.x = -Math.PI / 2;
  scene.add(ocean);
  eventGardenDecorations.push(ocean);

  // ③ 外周のヤシの木・オアシスツリー (14本)
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.3;
    const r = 19.5 + Math.sin(i * 7) * 1.5;
    const treeGroup = new THREE.Group();
    // 幹
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.45, 2, 6),
      new THREE.MeshLambertMaterial({ color: 0x8b5a2b })
    );
    trunk.position.y = 1;
    // 葉(2段)
    const leaves1 = new THREE.Mesh(
      new THREE.ConeGeometry(1.6, 3.5, 7),
      new THREE.MeshLambertMaterial({ color: 0x2e9e5a })
    );
    leaves1.position.y = 3.4;
    const leaves2 = new THREE.Mesh(
      new THREE.ConeGeometry(1.2, 2.6, 7),
      new THREE.MeshLambertMaterial({ color: 0x3cb86a })
    );
    leaves2.position.y = 5.0;
    treeGroup.add(trunk, leaves1, leaves2);
    treeGroup.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    scene.add(treeGroup);
    eventGardenDecorations.push(treeGroup);
  }

  // ④ 地面に散りばめられた80個のカラフルな小花
  const flowerColors = [0xff7ab8, 0xffe066, 0xffffff, 0xb388ff];
  const flowerGeom = new THREE.SphereGeometry(0.15, 6, 5);
  for (let i = 0; i < 80; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 21;
    const flMat = new THREE.MeshBasicMaterial({ color: flowerColors[i % 4] });
    const fl = new THREE.Mesh(flowerGeom, flMat);
    fl.position.set(Math.cos(a) * r, 0.1, Math.sin(a) * r);
    scene.add(fl);
    eventGardenDecorations.push(fl);
  }

  // ⑤ 空を漂うふわふわ雲 (12個)
  for (let i = 0; i < 12; i++) {
    const cg = new THREE.Group();
    const cMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
    for (let j = 0; j < 4; j++) {
      const sp = new THREE.Mesh(new THREE.SphereGeometry(2 + Math.random() * 2, 8, 6), cMat);
      sp.position.set(j * 2.4 - 3, Math.random(), Math.random() * 1.5);
      sp.scale.y = 0.6;
      cg.add(sp);
    }
    cg.position.set(Math.random() * 260 - 130, 16 + Math.random() * 8, -25 - Math.random() * 45);
    cg.userData.v = 0.6 + Math.random() * 0.8;
    scene.add(cg);
    eventGardenClouds.push(cg);
  }

  // ⑥ オアシスの泉 (中央北寄り)
  const pond = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 28),
    new THREE.MeshStandardMaterial({ color: 0x3aa7d8, roughness: 0.15, transparent: true, opacity: 0.88 })
  );
  pond.rotation.x = -Math.PI / 2;
  pond.position.set(0, 0.03, -2.0);
  scene.add(pond);
  eventGardenDecorations.push(pond);

  const sandRing = new THREE.Mesh(
    new THREE.RingGeometry(4.0, 5.2, 28),
    new THREE.MeshStandardMaterial({ color: 0xd9c298, roughness: 0.9 })
  );
  sandRing.rotation.x = -Math.PI / 2;
  sandRing.position.set(0, 0.025, -2.0);
  scene.add(sandRing);
  eventGardenDecorations.push(sandRing);

  // ⑦ 桟橋と小舟 (手前 z=9.5)
  const dock = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.3, 4.5),
    new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.85 })
  );
  dock.position.set(0, 0.12, 9.5);
  scene.add(dock);
  eventGardenDecorations.push(dock);

  const boat = new THREE.Mesh(
    new THREE.ConeGeometry(0.8, 2.0, 4),
    new THREE.MeshStandardMaterial({ color: 0xc87d4a, roughness: 0.7 })
  );
  boat.rotation.x = Math.PI / 2;
  boat.rotation.z = Math.PI;
  boat.position.set(0, 0.2, 12.2);
  scene.add(boat);
  eventGardenDecorations.push(boat);

  // 看板
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const boatSign = (window as any).buildAltarPlaque([
      { text: '島へもどる船', size: 38, color: '#332211' },
      { text: 'Z / Enter で 出航', size: 26, color: '#775533' },
    ], '#fef4dc', '#966030', 2.2, 0.7);
    boatSign.position.set(1.6, 0.9, 9.5);
    boatSign.rotation.y = -Math.PI / 6;
    scene.add(boatSign);
    eventGardenDecorations.push(boatSign);

    const guideSign = (window as any).buildAltarPlaque([
      { text: '📖 あそびかたの手引き', size: 36, color: '#1b4d24' },
      { text: 'Z / Enter で 読む', size: 26, color: '#3d7249' },
    ], '#eef9ef', '#3d7249', 2.3, 0.7);
    guideSign.position.set(-1.8, 0.9, 9.5);
    guideSign.rotation.y = Math.PI / 6;
    scene.add(guideSign);
    eventGardenDecorations.push(guideSign);

    const mainSign = (window as any).buildAltarPlaque([
      { text: '★ 実りのオアシス島 ★', size: 42, color: '#1b4d24' },
      { text: '海賊ゾンビの急襲に注意！', size: 28, color: '#c8362a' },
    ], '#eafbe9', '#428a4e', 3.6, 0.85);
    mainSign.position.set(0, 2.4, -7.5);
    scene.add(mainSign);
    eventGardenDecorations.push(mainSign);
  }

  // ⑧ たい肥の丘（丘くん）の配置 (安全地帯の中央西側 x=-3.5, z=0.5)
  const compostHill = (window as any).compostHill;
  if (compostHill) {
    compostHill.position.set(-3.5, 0, 0.5);
    scene.add(compostHill);
    if (typeof (window as any).updateCompostHillAppearance === 'function') {
      (window as any).updateCompostHillAppearance();
    }
    compostHill.visible = true;
  }

  // ⑨ 旅のひろい屋の配置 (安全地帯の中央東側 x=3.5, z=0.5)
  const forageNpc = (window as any).forageNpc;
  if (forageNpc) {
    forageNpc.position.set(3.5, 0, 0.5);
    scene.add(forageNpc);
    forageNpc.visible = true;
  }

  // ⑩ 海賊ゾンビの生成 (3体、島外周を徘徊)
  eventGardenFoes.length = 0;
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    // 紫の四角いボディ
    const bodyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 1.4, 1.4),
      new THREE.MeshLambertMaterial({ color: 0x6b3fa0 })
    );
    bodyMesh.position.y = 0.9;
    // 赤い目 (左右)
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b });
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.1), eyeMat);
    eyeL.position.set(-0.3, 1.2, 0.72);
    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.1), eyeMat);
    eyeR.position.set(0.3, 1.2, 0.72);
    g.add(bodyMesh, eyeL, eyeR);

    // 突き出した2本の腕
    const arms = [-1, 1].map(s => {
      const armGroup = new THREE.Group();
      armGroup.position.set(s * 0.85, 1.1, 0.2);
      const armMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.3, 0.9),
        new THREE.MeshLambertMaterial({ color: 0x57308a })
      );
      armMesh.position.set(0, 0, 0.4);
      armGroup.add(armMesh);
      g.add(armGroup);
      return armGroup;
    });

    // スプライト頭上ラベル
    if (typeof (window as any).buildAltarPlaque === 'function') {
      const tag = (window as any).buildAltarPlaque([
        { text: '海賊ゾンビ', size: 30, color: '#ffffff' }
      ], '#57308a', '#ff3b3b', 1.8, 0.45);
      tag.position.y = 2.4;
      g.add(tag);
    }

    scene.add(g);
    const foe: EventGardenFoe = {
      g,
      x: 0,
      z: 0,
      t: 0,
      seed: i,
      spawnCount: 0,
      m: 0,
      tm: 1.6 + Math.random() * 1.4,
      dashX: 0,
      dashZ: 0,
      dashTravelled: 0,
      dashPattern: 0,
      dashSide: 1,
      archetype: Math.abs(i) % 4,
      attackRange: [10.5, 8.8, 12.0, 9.6][Math.abs(i) % 4],
      windupDuration: [0.58, 0.88, 0.42, 1.05][Math.abs(i) % 4],
      recoveryDuration: [0.82, 1.12, 1.48, 1.72][Math.abs(i) % 4],
      chaseSpeed: [3.15, 2.55, 3.65, 2.25][Math.abs(i) % 4],
      coordinationCooldown: 0,
      flankX: 0,
      flankZ: 0,
      arms,
      alive: true,
    };
    eventGardenFoes.push(foe);
    spawnEventGardenFoe(foe);
  }

  // ⑪ 8体撃退後に現れる章ボス。再訪時は進行状況を引き継ぎ、再戦できる。
  eventGardenBoss = buildEventGardenBoss(scene);
  eventGardenDecorations.push(eventGardenBoss);
  updateEventGardenQuestHud();

  // プレイヤーの初期位置 (桟橋の上、北向き)
  const player = (window as any).player;
  if (player) {
    player.position.set(0, 0, 8.2);
    player.rotation.y = 0;
  }

  // パーティメンバー
  const fieldPartyModels = (window as any).fieldPartyModels;
  if (Array.isArray(fieldPartyModels)) {
    fieldPartyModels.forEach((m: any, i: number) => {
      m.position.set(-0.9 + i * 0.9, 0, 9.4);
      m.rotation.y = 0;
    });
  }

  // 初回訪問会話
  if (typeof (window as any).showDialogueOnce === 'function') {
    (window as any).showDialogueOnce('seenEventStageGardenIntro_v4', [
      { name: '案内', text: '【実りのオアシス 第1章：封じられた源泉】\n海賊ゾンビが島の源泉を封じ、オアシスの実りを奪ってしまいました。船長を追い払い、源泉を取り戻そう！' },
      { name: '案内', text: `まずは外周の海賊ゾンビを8体撃退。上からジャンプで踏みつけると倒せます。現在の累計は ${eventGardenProgress.piratesDefeated}体です。` },
      { name: '案内', text: '8体撃退するとカビカビ船長が出現！ジャンプで3回踏みつければ、この章の物語は完結です。クリア後も海賊討伐5・15・30・50体、船長3・5・10勝の追加報酬を目指して何度でも挑戦できます。' },
      { name: '案内', text: '島の施設も活用しよう。丘くんに仲間を預けて丘を育てたり、旅のひろい屋と野いちご・木の実を交換したりできます。南の船からいつでも帰還できます。' },
    ]);
  }
}

/** 毎フレーム更新 */
function updateEventStageGarden(dt: number): void {
  if (!eventGardenSceneActive || (window as any).currentMapMode !== 'eventGarden') return;

  eventGardenTime += dt;
  const player = (window as any).player;
  if (!player) return;

  const px = player.position.x;
  const pz = player.position.z;
  const py = player.position.y || 0;

  // ① 雲の移動
  eventGardenClouds.forEach(c => {
    c.position.x += dt * (c.userData.v || 0.8);
    if (c.position.x > 140) c.position.x = -140;
  });

  // ② パーティクルの更新
  const scene = (window as any).scene;
  for (let i = eventGardenParticles.length - 1; i >= 0; i--) {
    const p = eventGardenParticles[i];
    p.vy -= 22 * dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.life -= dt * 1.5;
    p.mesh.scale.setScalar(Math.max(0, p.life));
    if (p.life <= 0) {
      if (scene) scene.remove(p.mesh);
      p.mesh.geometry?.dispose?.();
      p.mesh.material?.dispose?.();
      eventGardenParticles.splice(i, 1);
    }
  }

  // ③ 旅のひろい屋のアニメーション
  const forageNpc = (window as any).forageNpc;
  if (forageNpc && forageNpc.visible) {
    forageNpc.position.y = Math.sin(eventGardenTime * 2.2) * 0.03;
  }

  // ④ 海賊ゾンビのAI動作（徘徊 ➔ 赤ブルブルタメ ➔ 急ダッシュ突進！）
  eventGardenFoes.forEach(f => {
    if (!f.alive) {
      f.t -= dt;
      if (f.t <= 0) spawnEventGardenFoe(f);
      return;
    }

    const dx = px - f.x;
    const dz = pz - f.z;
    const dist = Math.hypot(dx, dz);

    // 0: 距離を詰める / 1: 方向を見せて予告 / 2: 狙いを固定した直線突進。
    // 突進中にプレイヤーへ追尾し続けないことで、回避できる攻撃にする。
    const frameDt = Math.min(Math.max(dt, 0), 0.05);
    f.tm -= frameDt;
    f.coordinationCooldown = Math.max(0, (f.coordinationCooldown || 0) - frameDt);
    if (f.m === 0) {
      if (dist <= f.attackRange && f.tm <= 0) {
        const inv = dist > 0.001 ? 1 / dist : 0;
        f.dashX = dx * inv;
        f.dashZ = dz * inv;
        f.dashTravelled = 0;
        // 気質と再出現回数を組み合わせ、同じ個体でも攻撃に小さな変化をつける。
        f.dashPattern = (f.archetype + f.spawnCount - 1) % 3;
        f.dashSide = ((f.seed + f.spawnCount) % 2 === 0) ? 1 : -1;
        f.m = 1;
        f.tm = f.windupDuration;
      } else if (f.tm <= 0) {
        // 遠い間は追跡を続け、攻撃予告を連発しない。
        f.tm = 0.35;
      }
    } else if (f.m === 1 && f.tm <= 0) {
      f.m = 2;
      f.tm = 0.68;
    } else if (f.m === 2 && f.tm <= 0) {
      f.m = 0;
      f.tm = f.recoveryDuration + Math.random() * 0.28;
    } else if (f.m === 3) {
      // 連携役はプレイヤーの側面へ回り込み、到着後に少し遅れて突進する。
      const flankDx = f.flankX - f.x;
      const flankDz = f.flankZ - f.z;
      const flankDist = Math.hypot(flankDx, flankDz);
      const flankStep = Math.min(flankDist, 4.2 * frameDt);
      if (flankDist > 0.001) {
        f.x += (flankDx / flankDist) * flankStep;
        f.z += (flankDz / flankDist) * flankStep;
      }
      if (flankDist <= 0.85 || f.tm <= 0) {
        const aimX = px - f.x;
        const aimZ = pz - f.z;
        const aimLength = Math.hypot(aimX, aimZ) || 1;
        f.dashX = aimX / aimLength;
        f.dashZ = aimZ / aimLength;
        f.dashTravelled = 0;
        f.dashPattern = 0; // 挟み込み役は軌道を読みやすい直線攻撃
        f.m = 1;
        f.tm = Math.max(0.28, f.windupDuration * 0.72);
      }
    }

    const bodyMesh = f.g.children[0];

    // 体色変化 & 震え演出
    if (bodyMesh && bodyMesh.material) {
      const warningColors = [0xff3030, 0xffb52e, 0xff4d75, 0x9b7cff];
      bodyMesh.material.color.setHex(f.m === 1 ? warningColors[f.archetype] : f.m === 2 ? 0xff8a30 : f.m === 3 ? 0x35c9d0 : 0x6b3fa0);
    }
    // m=1 (予告タメ中) はスケールを激しく振動させて威圧
    const shakeAmount = [0.14, 0.09, 0.19, 0.06][f.archetype];
    const shakeScale = f.m === 1 ? 1 + Math.sin(eventGardenTime * (f.archetype === 2 ? 43 : 35)) * shakeAmount : 1;
    f.g.scale.set(shakeScale, shakeScale, shakeScale);

    // 通常時は距離に応じて速度を調整し、密着時の押し込みを防ぐ。
    if (f.m === 0 && dist < 18 && dist > 1.65) {
      const chaseSpeed = Math.min(f.chaseSpeed, 1.45 + Math.max(0, 18 - dist) * 0.12);
      const step = Math.min(dist - 1.65, chaseSpeed * frameDt);
      f.x += (dx / dist) * step;
      f.z += (dz / dist) * step;
    } else if (f.m === 2) {
      // 個体ごとに攻撃を変える。蛇行型は横移動で回避しづらいが、軌道を読めば避けられる。
      const maxDistance = (f.dashPattern === 2 ? 4.2 : 5.7) * (f.archetype === 3 ? 0.88 : f.archetype === 2 ? 1.12 : 1);
      const dashSpeed = (f.dashPattern === 2 ? 10.5 : 8.4) * (f.archetype === 0 ? 1.08 : f.archetype === 3 ? 0.86 : f.archetype === 2 ? 1.16 : 0.94);
      const previousProgress = Math.min(1, f.dashTravelled / maxDistance);
      const step = Math.min(dashSpeed * frameDt, Math.max(0, maxDistance - f.dashTravelled));
      f.x += f.dashX * step;
      f.z += f.dashZ * step;
      f.dashTravelled += step;
      if (f.dashPattern === 1) {
        const progress = Math.min(1, f.dashTravelled / maxDistance);
        const previousWave = Math.sin(previousProgress * Math.PI * 2.2) * 0.72;
        const currentWave = Math.sin(progress * Math.PI * 2.2) * 0.72;
        const lateralStep = (currentWave - previousWave) * f.dashSide;
        f.x += -f.dashZ * lateralStep;
        f.z += f.dashX * lateralStep;
      }
    }

    // 腕のゆらゆら揺れ
    f.arms.forEach((a, i) => {
      a.rotation.x = -0.9 + Math.sin(eventGardenTime * 7 + i * 3 + f.seed) * 0.28;
    });

    f.g.position.set(f.x, Math.abs(Math.sin(eventGardenTime * 4 + f.seed)) * 0.18, f.z);
    f.g.rotation.y = f.m === 2 ? Math.atan2(f.dashX, f.dashZ) : f.m === 3 ? Math.atan2(f.flankX - f.x, f.flankZ - f.z) : Math.atan2(dx, dz);

    // 接触判定は移動後の座標で再計算し、突進のすり抜けを抑える。
    const contactDistance = Math.hypot(px - f.x, pz - f.z);
    if (contactDistance < 1.35) {
      // 上からジャンプで踏みつけたか？
      const isStomp = py > 0.85;
      defeatEventGardenFoe(f, isStomp);
    }
  });

  // ④-b 敵同士の連携攻撃：1体が正面攻撃を予告したら、別の1体が側面へ回り込む。
  // 同時に多数が回り込んで理不尽にならないよう、リーダー1体につき連携役は最大1体。
  const coordinatingLeader = eventGardenFoes.find(f => f.alive && f.m === 1 && f.coordinationCooldown <= 0);
  if (coordinatingLeader) {
    const flankers = eventGardenFoes.filter(f => f.alive && f !== coordinatingLeader && f.m === 0 && f.coordinationCooldown <= 0);
    flankers.sort((a, b) => Math.hypot(a.x - coordinatingLeader.x, a.z - coordinatingLeader.z) - Math.hypot(b.x - coordinatingLeader.x, b.z - coordinatingLeader.z));
    const flanker = flankers[0];
    if (flanker) {
      const side = ((coordinatingLeader.seed + flanker.seed + flanker.spawnCount) % 2 === 0) ? 1 : -1;
      const flank = getEventGardenFlankPoint(px, pz, coordinatingLeader.x, coordinatingLeader.z, side);
      flanker.flankX = flank.x;
      flanker.flankZ = flank.z;
      flanker.m = 3;
      flanker.tm = 1.45; // 回り込みに時間制限を設け、長時間の足止めを防ぐ
      flanker.coordinationCooldown = 5.0;
      coordinatingLeader.coordinationCooldown = 5.0;
    }
  }

  // ⑤ 敵同士の間隔と島の外周を補正。個別移動の後にまとめて解決することで、
  // 配列の処理順に依存せず、同じフレーム内で互いの位置を参照できる。
  resolveEventGardenFoeSpacing(eventGardenFoes);
  eventGardenFoes.forEach(f => {
    if (!f.alive) return;
    f.g.position.x = f.x;
    f.g.position.z = f.z;
    // 突進中は固定した攻撃方向を維持し、通常時だけプレイヤーへ向き直る。
    if (f.m === 2) f.g.rotation.y = Math.atan2(f.dashX, f.dashZ);
    else if (f.m === 3) f.g.rotation.y = Math.atan2(f.flankX - f.x, f.flankZ - f.z);
    else f.g.rotation.y = Math.atan2(px - f.x, pz - f.z);
  });

  // ⑥ カビカビ船長：3回のジャンプ踏みつけで決着。
  updateEventGardenBoss(dt, px, pz, py);

  // ⑥ NPC・施設とのインタラクト距離チェック
  const distCompost  = Math.hypot(px - (-3.5), pz - 0.5);
  const distForage   = Math.hypot(px - 3.5, pz - 0.5);
  const distBoat     = Math.hypot(px - 0, pz - 9.5);
  const distHelpSign = Math.hypot(px - (-1.8), pz - 9.5);

  let target: 'compost' | 'forage' | 'boat' | 'helpSign' | null = null;
  let hintText: string | null = null;

  if (distHelpSign <= 2.2) {
    target = 'helpSign';
    hintText = 'Z / Enter / Space で あそびかたの手引きを読む';
  } else if (distCompost <= 2.2) {
    target = 'compost';
    hintText = 'Z / Enter / Space で 丘くんに話す (たい肥)';
  } else if (distForage <= 2.2) {
    target = 'forage';
    hintText = 'Z / Enter / Space で ひろい屋と話す (実り交換)';
  } else if (distBoat <= 2.2) {
    target = 'boat';
    hintText = 'Z / Enter / Space で 船に乗る (島へ戻る)';
  }

  eventGardenPromptTarget = target;

  const hintEl = document.getElementById('island-discovery-hint') || document.getElementById('maze-gate-prompt');
  if (hintEl) {
    if (hintText) {
      hintEl.textContent = hintText;
      hintEl.classList.add('show');
      hintEl.style.display = 'block';
    } else {
      hintEl.classList.remove('show');
      hintEl.style.display = 'none';
    }
  }

  // キー入力
  const keys = (window as any).keys || {};
  const isKeyDown = !!(keys['z'] || keys['Z'] || keys['enter'] || keys['Enter'] || keys[' ']);

  if (isKeyDown && !eventGardenKeyWasDown) {
    if ((window as any).dialogueOpen) {
      // 会話中は story.ts 側で処理
    } else if (target === 'helpSign') {
      showEventGardenHelpDialogue();
    } else if (target === 'compost') {
      interactWithCompostInGarden();
    } else if (target === 'forage') {
      talkToForageNpcInGarden();
    } else if (target === 'boat') {
      returnToIslandFromGarden();
    }
  }
  eventGardenKeyWasDown = isKeyDown;
}

// グローバル公開
(window as any).setupEventStageGarden = setupEventStageGarden;
(window as any).updateEventStageGarden = updateEventStageGarden;
(window as any).leaveEventGardenStage = leaveEventGardenStage;
(window as any).openHarvestTradeModal = openHarvestTradeModal;
