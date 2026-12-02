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
 *    ぶつかって倒すと、コイン・野いちご・木の実をドロップ！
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
let eventGardenPromptTarget: 'compost' | 'forage' | 'boat' | 'helpSign' | 'wreck' | 'warehouse' | 'market' | 'station' | null = null;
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
  /** 難破船のボス(本物のカビカビ船長)を倒した回数 */
  wreckClears: number;
  /** 難破船クリア回数の追加報酬(3・5・10回)のうち、受け取り済みのもの */
  claimedWreckMilestones: number[];
  /** 倉庫(第2章)のボス(たな卸し大佐)を倒した回数 */
  warehouseClears: number;
  /** 倉庫クリア回数の追加報酬(3・5・10回)のうち、受け取り済みのもの */
  claimedWarehouseMilestones: number[];
  /** 星くず宇宙ステーション(第4章)のクリア回数 */
  stationClears: number;
  claimedStationMilestones: number[];
}
let eventGardenProgress: EventGardenSaveState = {
  piratesDefeated: 0,
  bossCleared: false,
  bossWins: 0,
  claimedMilestones: [],
  claimedBossMilestones: [],
  wreckClears: 0,
  claimedWreckMilestones: [],
  warehouseClears: 0,
  claimedWarehouseMilestones: [],
  stationClears: 0,
  claimedStationMilestones: [],
};
let eventGardenBoss: any = null;
let eventGardenBossHp = 3;
let eventGardenBossCooldown = 0;
let eventGardenBossPromptCooldown = 0;
let eventGardenKillsSinceBoss = 0; // 船長を倒してから撃退した海賊ゾンビの数(再戦の登場条件。この訪問中だけ数える)
const EVENT_GARDEN_BOSS_REMATCH_KILLS = 8;
let eventGardenQuestHud: HTMLElement | null = null;

// 難破船(船長の影を倒すと島の奥に現れる。本物のカビカビ船長がいる迷路への入口)。迷路はステージ番号101(maze-stage14-16.ts)
const EVENT_WRECK_X = 8.5;
const EVENT_WRECK_Z = -8.5;
let eventGardenWreckBuilt = false;

// 第2章「忘れられた倉庫」(難破船を1回クリアすると島の左奥に開く。迷路はステージ番号102)
const EVENT_WAREHOUSE_X = -8.5;
const EVENT_WAREHOUSE_Z = -8.5;
let eventGardenWarehouseBuilt = false;

// 第3章「おかし工房の市場」(イベント103)の入口
const EVENT_MARKET_X = 8.5;
const EVENT_MARKET_Z = -0.5;
let eventGardenMarketBuilt = false;

// 第4章「星くず宇宙ステーション」(倉庫を1回クリアすると開く)
const EVENT_STATION_X = -8.5;
const EVENT_STATION_Z = 8.5;
let eventGardenStationBuilt = false;

/** 2026/12/02 追加: イベント島のコイン報酬にも、全体倍率(config.ts COIN_REWARD_MULT)をかける */
function scaleCoinForEvent(amount: number): number {
  return typeof (window as any).scaleCoinReward === 'function' ? (window as any).scaleCoinReward(amount) : amount;
}

function getEventGardenSaveState(): EventGardenSaveState {
  return {
    piratesDefeated: Math.max(0, Math.floor(eventGardenProgress.piratesDefeated || 0)),
    bossCleared: !!eventGardenProgress.bossCleared,
    bossWins: Math.max(0, Math.floor(eventGardenProgress.bossWins || 0)),
    claimedMilestones: [...new Set(eventGardenProgress.claimedMilestones || [])],
    claimedBossMilestones: [...new Set(eventGardenProgress.claimedBossMilestones || [])],
    wreckClears: Math.max(0, Math.floor(eventGardenProgress.wreckClears || 0)),
    claimedWreckMilestones: [...new Set(eventGardenProgress.claimedWreckMilestones || [])],
    warehouseClears: Math.max(0, Math.floor(eventGardenProgress.warehouseClears || 0)),
    claimedWarehouseMilestones: [...new Set(eventGardenProgress.claimedWarehouseMilestones || [])],
    stationClears: Math.max(0, Math.floor(eventGardenProgress.stationClears || 0)),
    claimedStationMilestones: [...new Set(eventGardenProgress.claimedStationMilestones || [])],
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
    wreckClears: Math.max(0, Math.floor(Number(raw.wreckClears) || 0)),
    claimedWreckMilestones: Array.isArray(raw.claimedWreckMilestones)
      ? [...new Set(raw.claimedWreckMilestones.map(Number).filter(n => [3, 5, 10].includes(n)))]
      : [],
    warehouseClears: Math.max(0, Math.floor(Number(raw.warehouseClears) || 0)),
    claimedWarehouseMilestones: Array.isArray(raw.claimedWarehouseMilestones)
      ? [...new Set(raw.claimedWarehouseMilestones.map(Number).filter(n => [3, 5, 10].includes(n)))]
      : [],
    stationClears: Math.max(0, Math.floor(Number(raw.stationClears) || 0)),
    claimedStationMilestones: Array.isArray(raw.claimedStationMilestones)
      ? [...new Set(raw.claimedStationMilestones.map(Number).filter(n => [3, 5, 10].includes(n)))]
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
      ? (eventGardenProgress.wreckClears >= 1
        ? (eventGardenProgress.stationClears >= 1
          ? `★ 倉庫クリア ${eventGardenProgress.warehouseClears}回 / 宇宙ステーション ${eventGardenProgress.stationClears}回\n星くず宇宙ステーションを制覇した！`
          : `★ 難破船クリア ${eventGardenProgress.wreckClears}回 / 倉庫クリア ${eventGardenProgress.warehouseClears}回\n島の左奥に「忘れられた倉庫」が開いている`)
        : `★ 船長の影を撃破！ 島の奥の難破船へ\n難破船クリア ${eventGardenProgress.wreckClears}回 / 影との再戦 ${eventGardenProgress.bossWins}回`)
      : `⚔ 船長の影に挑戦！\n体当たりで HP ${eventGardenBossHp}/3`)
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
      <strong class="event-garden-quest-title">実りのオアシス ― 難破船・倉庫・星くず宇宙ステーション</strong>
      <div id="event-garden-quest-status" aria-live="polite"></div>
      <div class="event-garden-quest-rewards">海賊討伐 5 / 15 / 30 / 50体 ＋ 影 3 / 5 / 10勝 ＋ 難破船・倉庫・宇宙ステーション 各3 / 5 / 10回で追加報酬</div>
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
    { name: '旅のひろい屋', text: '【実りのオアシス 第1章：封じられた源泉】\n海賊ゾンビたちが島の源泉を封じ、実りが少なくなってしまったんだ。まず島を荒らす船長の影を追い払って、そのあと島の奥に現れる難破船で、本物のカビカビ船長を倒してほしい！' },
    { name: '旅のひろい屋', text: `①【海賊ゾンビを8体撃退】\n外周のゾンビに体当たりしよう(ぶつかると倒せるよ)。現在 ${defeated}/8体。8体撃退すると、源泉の前に船長の影が現れるよ！` },
    { name: '旅のひろい屋', text: '②【船長の影との戦い】\n影には体当たりを3回当てよう。近づいてぶつかると1回当たるよ。少し間をおいて、次を当てるんだ。倒すと、島の奥に難破船が現れるよ。' },
    { name: '旅のひろい屋', text: '③【難破船とやりこみ報酬】\n難破船の中は迷路。奥には、本物のカビカビ船長が待っているよ。倒すと源泉が戻って、いいカビの仲間もできる！ ゾンビ撃退5・15・30・50体、影3・5・10勝、難破船クリア3・5・10回で追加報酬だよ。' },
    { name: '旅のひろい屋', text: '④【第2章：忘れられた倉庫】\n難破船を1回クリアすると、島の左奥に「忘れられた倉庫」が開くよ。中は期限切れの食べ物でいっぱい。倉庫の主を倒すと、保存食の達人の仲間もできる！ 倉庫クリア3・5・10回でも追加報酬だよ。(おすすめ: ステージ11クリア以上)' },
    { name: '旅のひろい屋', text: '⑤【星くず宇宙ステーション】\n倉庫を1回クリアすると、島の北西に宇宙ステーションが開くよ。中央管制室のうに大王を倒して、星の信号を取り戻そう！ クリア3・5・10回で追加報酬だよ。' },
    { name: '旅のひろい屋', text: '④【島の施設】\n丘くんに消費期限切れの仲間を預けて育てたり、ぼくと野いちご・木の実を交換したりもできるよ。南の船かリタイアボタンでいつでも帰れるんだ。' }
  ], onComplete);
}

/** 旅のひろい屋への話しかけ処理 */
function talkToForageNpcInGarden(): void {
  if (typeof window.showDialogue !== 'function') return;

  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: '旅のひろい屋「ようこそ実りのオアシス島へ！\n実りの物々交換は、おまつり屋台通りに統合されたんだ！\n集めた実りはスタンプに引き継がれたから、屋台通りをのぞいてみてね！」',
      yesLabel: 'おまつり屋台通りへ',
      noLabel: 'あそびかたを聞く',
      onYes: () => {
        if (typeof (window as any).openFestivalModal === 'function') {
          (window as any).openFestivalModal();
        }
      },
      onNo: () => {
        showEventGardenHelpDialogue();
      }
    });
  } else {
    showEventGardenHelpDialogue();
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

/** 難破船(島の奥に打ち上げられた海賊船)。船長の影を倒すと現れる。入口の操作は updateEventStageGarden */
function buildEventWreck(scene: any): void {
  if (eventGardenWreckBuilt || !scene) return;
  eventGardenWreckBuilt = true;
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9, flatShading: true });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x4a3320, roughness: 0.9, flatShading: true });
  // 船体(少しかたむいて、砂に打ち上げられている)
  const hull = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.5, 2.3), woodMat);
  hull.position.set(0, 0.7, 0);
  hull.rotation.z = 0.1;
  g.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.3, 1.8, 4), woodMat);
  bow.rotation.z = -Math.PI / 2;
  bow.rotation.x = Math.PI / 4;
  bow.position.set(3.2, 0.65, 0);
  g.add(bow);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.12, 2.1), darkWoodMat);
  deck.position.set(0, 1.5, 0);
  deck.rotation.z = 0.1;
  g.add(deck);
  // 板の継ぎ目
  [-1.8, -0.6, 0.6, 1.8].forEach(px => {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.4, 2.32), darkWoodMat);
    plank.position.set(px, 0.7, 0);
    plank.rotation.z = 0.1;
    g.add(plank);
  });
  // マストとやぶれた帆
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 4.4, 7), darkWoodMat);
  mast.position.set(-0.4, 3.6, 0);
  mast.rotation.z = 0.14;
  g.add(mast);
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.2), new THREE.MeshStandardMaterial({ color: 0xe8dcc0, side: THREE.DoubleSide, roughness: 1 }));
  sail.position.set(-0.5, 3.8, 0.05);
  sail.rotation.z = 0.14;
  g.add(sail);
  // 入口(船体の穴)と緑に光るランタン
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.2, 0.12), new THREE.MeshStandardMaterial({ color: 0x0c1410, roughness: 1 }));
  door.position.set(0, 0.8, 1.2);
  g.add(door);
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0x7dffc6 }));
  lantern.position.set(1.0, 1.7, 1.2);
  g.add(lantern);
  // カビ(青緑の斑点)
  const moldMat = new THREE.MeshStandardMaterial({ color: 0x4fae93, roughness: 1, flatShading: true });
  [[-2.0, 1.0, 1.2], [1.8, 0.4, 1.2], [-1.0, 1.6, 1.0], [2.2, 1.5, 0.6], [-0.6, 0.3, 1.2], [0.8, 1.7, -0.8], [-2.2, 0.5, -1.2]].forEach(([x, y, z], i) => {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.26 + (i % 3) * 0.08, 7, 6), moldMat);
    spot.scale.set(1.3, 0.55, 1);
    spot.position.set(x!, y!, z!);
    g.add(spot);
  });
  g.position.set(EVENT_WRECK_X, 0, EVENT_WRECK_Z);
  g.rotation.y = -Math.PI / 4; // 入口(+z側)が島の中心を向く
  scene.add(g);
  eventGardenDecorations.push(g);
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const sign = (window as any).buildAltarPlaque([
      { text: '難破船', size: 40, color: '#2a3a30' },
      { text: 'Z / Enter で 乗りこむ', size: 24, color: '#4a6a58' },
    ], '#e6f3e8', '#4f8a6a', 2.2, 0.7);
    sign.position.set(EVENT_WRECK_X - 3.6, 0.9, EVENT_WRECK_Z + 3.6);
    sign.rotation.y = -Math.PI / 4;
    scene.add(sign);
    eventGardenDecorations.push(sign);
  }
}

/** 難破船の入口: 乗りこむと、島を出て迷路(ステージ番号101)が始まる */
function enterEventWreck(): void {
  const go = () => {
    leaveEventGardenStage(false);
    if (typeof (window as any).setupStage101Floor1 === 'function') (window as any).setupStage101Floor1();
  };
  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: '難破船に乗りこみますか？\n中は迷路で、奥には本物のカビカビ船長がいます。\n(おすすめ: ステージ9クリア以上)',
      yesLabel: '乗りこむ',
      noLabel: 'やめておく',
      onYes: go,
    });
  } else {
    go();
  }
}

/** 忘れられた倉庫(第2章。難破船を1回クリアすると島の左奥に開く)。入口の操作は updateEventStageGarden */
function buildEventWarehouse(scene: any): void {
  if (eventGardenWarehouseBuilt || !scene) return;
  eventGardenWarehouseBuilt = true;
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8a929c, roughness: 0.9, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x4a525c, roughness: 0.8, flatShading: true });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.7, flatShading: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(5.0, 2.6, 3.4), wallMat);
  body.position.y = 1.3;
  g.add(body);
  // かたむいた2枚の屋根
  [-1, 1].forEach(sd => {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.15, 2.1), roofMat);
    roof.position.set(0, 3.0, sd * 0.9);
    roof.rotation.x = sd * 0.38;
    g.add(roof);
  });
  // 大きな入口(両開きの扉)と、赤い「期限切れ」の帯
  [-0.45, 0.45].forEach(dx => {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.0, 0.12), metalMat);
    door.position.set(dx, 1.0, 1.72);
    g.add(door);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.06), new THREE.MeshStandardMaterial({ color: 0xcfd8dc, metalness: 0.6, roughness: 0.4 }));
    handle.position.set(dx * 0.35, 1.0, 1.8);
    g.add(handle);
  });
  const band = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.26, 0.14), new THREE.MeshStandardMaterial({ color: 0xc8322a, roughness: 0.7 }));
  band.position.set(0, 2.2, 1.74);
  g.add(band);
  // 外に積まれたダンボール箱
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xb98b5a, roughness: 0.9, flatShading: true });
  [[-2.1, 0.4, 2.0, 0.8, 0.2], [-1.35, 0.3, 2.2, 0.6, -0.15], [-2.0, 1.1, 2.0, 0.6, 0.3], [2.1, 0.35, 2.1, 0.7, -0.2]].forEach(([x, y, z, sz, ry]) => {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(sz!, sz!, sz!), crateMat);
    crate.position.set(x!, y!, z!);
    crate.rotation.y = ry!;
    g.add(crate);
  });
  // 琥珀色のランタン
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc86a }));
  lantern.position.set(1.5, 2.0, 1.85);
  g.add(lantern);
  g.position.set(EVENT_WAREHOUSE_X, 0, EVENT_WAREHOUSE_Z);
  g.rotation.y = Math.PI / 4; // 入口(+z側)が島の中心を向く
  scene.add(g);
  eventGardenDecorations.push(g);
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const sign = (window as any).buildAltarPlaque([
      { text: '忘れられた倉庫', size: 36, color: '#2a2e36' },
      { text: 'Z / Enter で 入る', size: 24, color: '#5a6470' },
    ], '#e8ecf0', '#6a7480', 2.4, 0.7);
    sign.position.set(EVENT_WAREHOUSE_X + 3.6, 0.9, EVENT_WAREHOUSE_Z + 3.6);
    sign.rotation.y = Math.PI / 4;
    scene.add(sign);
    eventGardenDecorations.push(sign);
  }
}

/** 倉庫の入口: 入ると、島を出て迷路(ステージ番号102)が始まる */
function enterEventWarehouse(): void {
  const go = () => {
    leaveEventGardenStage(false);
    if (typeof (window as any).setupStage102Floor1 === 'function') (window as any).setupStage102Floor1();
  };
  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: '忘れられた倉庫に入りますか？\n中は迷路で、奥には倉庫の主「たな卸し大佐」がいます。\n(おすすめ: ステージ11クリア以上)',
      yesLabel: '入る',
      noLabel: 'やめておく',
      onYes: go,
    });
  } else {
    go();
  }
}

/** おかし工房の市場(イベント103)入口。迷路側の床・装飾はGLBで構成する。 */
function buildEventMarket(scene: any): void {
  if (eventGardenMarketBuilt || !scene) return;
  eventGardenMarketBuilt = true;
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xc47a42, roughness: 0.9, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x7b3d2b, roughness: 0.85, flatShading: true });
  const signMat = new THREE.MeshStandardMaterial({ color: 0xffd86a, roughness: 0.8, flatShading: true });
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.4, 2.8), wallMat);
  body.position.y = 1.2;
  g.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.18, 3.2), roofMat);
  roof.position.y = 2.55;
  roof.rotation.z = 0.04;
  g.add(roof);
  const doorway = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.7, 0.14), new THREE.MeshStandardMaterial({ color: 0x3c211b, roughness: 1 }));
  doorway.position.set(0, 0.85, 1.43);
  g.add(doorway);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.65, 0.12), signMat);
  sign.position.set(0, 2.05, 1.52);
  g.add(sign);
  g.position.set(EVENT_MARKET_X, 0, EVENT_MARKET_Z);
  g.rotation.y = Math.PI / 2;
  scene.add(g);
  eventGardenDecorations.push(g);
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const plaque = (window as any).buildAltarPlaque([
      { text: 'おかし工房の市場', size: 34, color: '#5d321f' },
      { text: 'Z / Enter で 入る', size: 24, color: '#8d5a2b' },
    ], '#fff0b8', '#c8843d', 2.8, 0.7);
    plaque.position.set(EVENT_MARKET_X - 2.8, 0.9, EVENT_MARKET_Z + 2.5);
    plaque.rotation.y = Math.PI / 2;
    scene.add(plaque);
    eventGardenDecorations.push(plaque);
  }
}

function enterEventMarket(): void {
  const go = () => {
    leaveEventGardenStage(false);
    if (typeof (window as any).setupStage103Floor1 === 'function') (window as any).setupStage103Floor1();
  };
  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: 'おかし工房の市場に入りますか？\n食材と工房の迷路を抜けて、奥の大窯を目指します。',
      yesLabel: '入る',
      noLabel: 'やめておく',
      onYes: go,
    });
  } else {
    go();
  }
}

/** 星くず宇宙ステーション(イベント104)の入口。倉庫クリア後に開く。 */
function buildEventSpaceStation(scene: any): void {
  if (eventGardenStationBuilt || !scene) return;
  eventGardenStationBuilt = true;
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.5, 3.4), new THREE.MeshStandardMaterial({ color: 0x355a7d, roughness: 0.72, metalness: 0.18 }));
  hull.position.y = 1.25;
  g.add(hull);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.16, 8, 24), new THREE.MeshStandardMaterial({ color: 0x68d9ff, emissive: 0x164b75, emissiveIntensity: 0.8, roughness: 0.45 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 2.7;
  g.add(ring);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.7, 0.14), new THREE.MeshBasicMaterial({ color: 0x8cecff }));
  door.position.set(0, 0.85, 1.75);
  g.add(door);
  g.position.set(EVENT_STATION_X, 0, EVENT_STATION_Z);
  g.rotation.y = -Math.PI / 4;
  scene.add(g);
  eventGardenDecorations.push(g);
  if (typeof (window as any).buildAltarPlaque === 'function') {
    const plaque = (window as any).buildAltarPlaque([
      { text: '星くず宇宙ステーション', size: 30, color: '#d9f7ff' },
      { text: 'Z / Enter で ドッキング', size: 22, color: '#7edcff' },
    ], '#16314e', '#4aa9d8', 3.0, 0.72);
    plaque.position.set(EVENT_STATION_X + 3.4, 0.9, EVENT_STATION_Z + 3.2);
    plaque.rotation.y = -Math.PI / 4;
    scene.add(plaque);
    eventGardenDecorations.push(plaque);
  }
}

function enterEventSpaceStation(): void {
  const go = () => {
    leaveEventGardenStage(false);
    if (typeof (window as any).setupStage104Floor1 === 'function') (window as any).setupStage104Floor1();
  };
  if (typeof window.openConfirmDialog === 'function') {
    window.openConfirmDialog({
      message: '星くず宇宙ステーションにドッキングしますか？\n中央管制室には、星を集めて逃げた うに大王がいるよ。',
      yesLabel: 'ドッキングする',
      noLabel: 'やめておく',
      onYes: go,
    });
  } else {
    go();
  }
}

/**
 * イベント各章のボスを倒した時の報酬。初回は大きく、2回目以降は小さく、3・5・10回で追加報酬。
 *   難破船(第1章 / カビカビ船長) と 倉庫(第2章 / たな卸し大佐) で、金額の表と、数える項目が別。
 * 戦闘後の流れ(maze-stage14-16.ts の runEventWreckFinale / runEventWarehouseFinale)から呼ばれる。表示用のメッセージを返す。
 */
function grantEventChapterRewards(kind: 'wreck' | 'warehouse' | 'station'): { firstClear: boolean; messages: string[] } {
  const tables = {
    wreck: {
      label: '難破船', clearsKey: 'wreckClears', claimedKey: 'claimedWreckMilestones',
      first: { coins: 1200, berries: 6, nuts: 5 }, repeat: { coins: 400, berries: 2, nuts: 1 },
      milestones: [
        { count: 3, coins: 600, berries: 4, nuts: 3 },
        { count: 5, coins: 1200, berries: 6, nuts: 5 },
        { count: 10, coins: 3000, berries: 12, nuts: 10 },
      ],
    },
    warehouse: {
      label: '倉庫', clearsKey: 'warehouseClears', claimedKey: 'claimedWarehouseMilestones',
      first: { coins: 1800, berries: 8, nuts: 6 }, repeat: { coins: 600, berries: 3, nuts: 2 },
      milestones: [
        { count: 3, coins: 900, berries: 5, nuts: 4 },
        { count: 5, coins: 1800, berries: 8, nuts: 6 },
        { count: 10, coins: 4500, berries: 15, nuts: 12 },
      ],
    },
    station: {
      label: '宇宙ステーション', clearsKey: 'stationClears', claimedKey: 'claimedStationMilestones',
      first: { coins: 2400, berries: 10, nuts: 8 }, repeat: { coins: 800, berries: 4, nuts: 3 },
      milestones: [
        { count: 3, coins: 1200, berries: 6, nuts: 5 },
        { count: 5, coins: 2400, berries: 10, nuts: 8 },
        { count: 10, coins: 6000, berries: 20, nuts: 16 },
      ],
    },
  };
  const t = tables[kind];
  const progress: any = eventGardenProgress;
  const firstClear = !(progress[t.clearsKey] > 0);
  progress[t.clearsKey] = (progress[t.clearsKey] || 0) + 1;
  if (!Array.isArray(progress[t.claimedKey])) progress[t.claimedKey] = [];
  const compostState = typeof window.getCompostSaveState === 'function'
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };
  const base = firstClear ? t.first : t.repeat;
  let coins = scaleCoinForEvent(base.coins);
  compostState.berries += base.berries;
  compostState.nuts += base.nuts;
  compostState.growth += 2;
  const messages: string[] = [`${t.label}クリア！ +${coins}G / 野いちご+${base.berries} / 木の実+${base.nuts}`];
  for (const m of t.milestones) {
    if (progress[t.clearsKey] >= m.count && !progress[t.claimedKey].includes(m.count)) {
      progress[t.claimedKey].push(m.count);
      const milestoneCoins = scaleCoinForEvent(m.coins);
      coins += milestoneCoins;
      compostState.berries += m.berries;
      compostState.nuts += m.nuts;
      compostState.growth += 1;
      messages.push(`★ ${t.label}${m.count}回クリア！ +${milestoneCoins}G / 野いちご+${m.berries} / 木の実+${m.nuts}`);
    }
  }
  if (typeof window.restoreCompostSaveState === 'function') window.restoreCompostSaveState(compostState);
  if (typeof window.coins === 'number') window.coins += coins;
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  if (typeof window.saveGame === 'function') window.saveGame(false);
  updateEventGardenQuestHud();
  return { firstClear, messages };
}

/** 難破船(第1章)のクリア報酬 */
function grantEventWreckClearRewards(): { firstClear: boolean; messages: string[] } {
  return grantEventChapterRewards('wreck');
}

/** 倉庫(第2章)のクリア報酬 */
function grantEventWarehouseClearRewards(): { firstClear: boolean; messages: string[] } {
  return grantEventChapterRewards('warehouse');
}

/** 星くず宇宙ステーション(第4章)のクリア報酬 */
function grantEventStationClearRewards(): { firstClear: boolean; messages: string[] } {
  return grantEventChapterRewards('station');
}

function runEventSpaceStationFinale(next: () => void): void {
  const reward = grantEventStationClearRewards();
  const done = () => { next(); };
  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && (window.STORY as any).stage104FinalVictory) {
    window.showDialogueOnce('stage104FinalVictory', (window.STORY as any).stage104FinalVictory, done);
  } else {
    done();
  }
  reward.messages.forEach((message) => { if (typeof window.showToast === 'function') window.showToast(message); });
}
window.runEventSpaceStationFinale = runEventSpaceStationFinale;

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
function leaveEventGardenStage(toIsland: boolean = true): void {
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

  // 島のオーバーレイを開く(難破船へ向かう時は開かない)
  if (toIsland && typeof (window as any).openIslandOverlay === 'function') {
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
  f.attackRange = [10.5, 8.8, 12.0, 9.6][f.archetype]!;
  f.windupDuration = [0.58, 0.88, 0.42, 1.05][f.archetype]!;
  f.recoveryDuration = [0.82, 1.12, 1.48, 1.72][f.archetype]!;
  f.chaseSpeed = [3.15, 2.55, 3.65, 2.25][f.archetype]!;
  f.coordinationCooldown = 0;
  f.flankX = f.x;
  f.flankZ = f.z;
  f.alive = true;
  f.g.visible = true;
  f.g.position.set(f.x, 0, f.z);
  f.g.rotation.y = Math.atan2(-f.x, -f.z);
  f.g.userData.spawnCount = f.spawnCount;
}

/** 海賊ゾンビに体当たりして倒したときの処理 */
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
  const earnedCoins = scaleCoinForEvent(50 + Math.floor(Math.random() * 31));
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
      const milestoneGetCoins = scaleCoinForEvent(milestone.coins);
      if (typeof window.coins === 'number') window.coins += milestoneGetCoins;
      milestoneMessage += `\n★ ${milestone.count}体達成！ +${milestoneGetCoins}G / 野いちご+${milestone.berries} / 木の実+${milestone.nuts}`;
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
          { name: '案内', text: '海賊ゾンビを8体撃退した！源泉を封じていた船長の影が姿を現した！' },
          { name: '船長の影', text: 'ここから先は通さんぞ！体当たりで3回、ワシにぶつかってみろ！' },
        ] : [
          { name: '船長の影', text: 'リベンジに来たぞ！今度こそ負けん！（体当たりで3回ぶつかろう）' },
        ]);
      }
    }
  }
  updateEventGardenQuestHud();

  // 撃破トースト
  if (typeof window.showToast === 'function') {
    window.showToast(isJumpStomp
      ? `ナイスストンプ！ 海賊ゾンビ撃退！ +${earnedCoins}G / 野いちご+1 / 木の実+1`
      : `海賊ゾンビを撃退！ +${earnedCoins}G / 野いちご+1 / 木の実+1`); // isJumpStomp は今は常に false(ジャンプ操作が無いため)。将来ジャンプを足した時のために残している
    if (milestoneMessage) window.showToast(milestoneMessage);
  }
}

/** 源泉を封じているイベントボス(船長の影)を作る。3回の体当たりで撃破できる。 */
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
      { text: '船長の影', size: 34, color: '#fff4d7' },
      { text: '体当たり × 3', size: 23, color: '#ffcb65' },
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
  if (firstClear && (window as any).scene) buildEventWreck((window as any).scene); // 難破船が島の奥に現れる
  eventGardenKillsSinceBoss = 0;

  const compostState = typeof window.getCompostSaveState === 'function'
    ? window.getCompostSaveState()
    : { berries: 0, nuts: 0, growth: 0 };
  const rewardCoins = scaleCoinForEvent(firstClear ? 900 : 350);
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
      const bossMilestoneCoins = scaleCoinForEvent(milestone.coins);
      bonusCoins += bossMilestoneCoins;
      compostState.berries += milestone.berries;
      compostState.nuts += milestone.nuts;
      compostState.growth += 1;
      bonusMessages.push(`★ 船長${milestone.count}勝達成！ +${bossMilestoneCoins}G / 野いちご+${milestone.berries} / 木の実+${milestone.nuts}`);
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
      { name: '船長の影', text: 'ぐわああっ！……影が、ほどけていく……。' },
      { name: '旅のひろい屋', text: '源泉の光が少しもどった！ でも、まだ完全じゃない。本物の船長は、島の奥に流れついた難破船にいるみたい。' },
      { name: '案内', text: '島の奥に「難破船」が現れた！ 乗りこんで、本物のカビカビ船長を倒そう。(おすすめ: ステージ9クリア以上)' },
    ] : [
      { name: '船長の影', text: 'また負けたぁ！だが、次こそは勝つぞ……！' },
      { name: '旅のひろい屋', text: `再戦ありがとう！ ${rewardCoins}Gと実りを受け取ってね。` },
    ]);
  }
  if (typeof window.showToast === 'function') {
    window.showToast(firstClear
            ? `船長の影を撃破！ 難破船が現れた！ +${rewardCoins}G / 野いちご+5 / 木の実+4`
      : `船長再戦クリア！ +${rewardCoins}G / 野いちご+2 / 木の実+1`);
    bonusMessages.forEach(message => window.showToast(message));
  }
}

function updateEventGardenBoss(dt: number, px: number, pz: number): void {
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

  // 2026/11/21 修正: 以前は「ジャンプで上から踏む(プレイヤーの高さ > 0.85)」が条件だったが、
  // このゲームにはジャンプ操作が無く、船長の影は永遠に倒せなかった。海賊ゾンビと同じく、ぶつかるだけで1回当たる
  // (次に当たるまで 1.05 秒あく)。
  {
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
      window.showToast(`ナイスヒット！ 船長の影のHP ${eventGardenBossHp}/3`);
    }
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

  // 難破船(船長の影を倒したことがあれば最初から。初回は倒した瞬間に現れる)
  eventGardenWreckBuilt = false;
  const allEventStages = !!(window as any).FEATURE_FLAGS?.allEventStages;
  if (eventGardenProgress.bossCleared) buildEventWreck(scene);
  if (allEventStages && !eventGardenWreckBuilt) buildEventWreck(scene);
  // 倉庫(第2章): 難破船を1回クリアしていれば開いている
  eventGardenWarehouseBuilt = false;
  if (eventGardenProgress.wreckClears >= 1) buildEventWarehouse(scene);
  if (allEventStages && !eventGardenWarehouseBuilt) buildEventWarehouse(scene);
  eventGardenMarketBuilt = false;
  if (eventGardenProgress.warehouseClears >= 1) buildEventMarket(scene);
  if (allEventStages && !eventGardenMarketBuilt) buildEventMarket(scene);
  eventGardenStationBuilt = false;
  if (eventGardenProgress.warehouseClears >= 1) buildEventSpaceStation(scene);
  if (allEventStages && !eventGardenStationBuilt) buildEventSpaceStation(scene);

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
      attackRange: [10.5, 8.8, 12.0, 9.6][Math.abs(i) % 4]!,
      windupDuration: [0.58, 0.88, 0.42, 1.05][Math.abs(i) % 4]!,
      recoveryDuration: [0.82, 1.12, 1.48, 1.72][Math.abs(i) % 4]!,
      chaseSpeed: [3.15, 2.55, 3.65, 2.25][Math.abs(i) % 4]!,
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
      { name: '案内', text: '【実りのオアシス 第1章：封じられた源泉】\n海賊ゾンビが島の源泉を封じ、オアシスの実りを奪ってしまいました。まず船長の影を追い払い、島の奥に現れる難破船で、本物の船長を倒そう！' },
      { name: '案内', text: `まずは外周の海賊ゾンビを8体撃退。体当たり(ぶつかる)だけで倒せます。現在の累計は ${eventGardenProgress.piratesDefeated}体です。` },
      { name: '案内', text: '8体撃退すると船長の影が出現！体当たりで3回ぶつかると、島の奥に難破船が現れます。難破船の中は迷路で、本物のカビカビ船長との戦いが待っています(おすすめ: ステージ9クリア以上)。難破船を1回クリアすると、島の左奥に第2章「忘れられた倉庫」が開きます(おすすめ: ステージ11クリア以上)。クリア後も、海賊討伐・影との再戦・難破船と倉庫のクリア報酬を目指して何度でも挑戦できます。' },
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
    const shakeAmount = [0.14, 0.09, 0.19, 0.06][f.archetype]!;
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
      // ぶつかると倒せる(ジャンプ操作は無い)。
      defeatEventGardenFoe(f, false);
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

  // ⑥ 船長の影：3回の体当たりで決着。
  updateEventGardenBoss(dt, px, pz);

  // ⑥ NPC・施設とのインタラクト距離チェック
  const distCompost  = Math.hypot(px - (-3.5), pz - 0.5);
  const distForage   = Math.hypot(px - 3.5, pz - 0.5);
  const distBoat     = Math.hypot(px - 0, pz - 9.5);
  const distHelpSign = Math.hypot(px - (-1.8), pz - 9.5);
  const distWreck    = eventGardenWreckBuilt ? Math.hypot(px - EVENT_WRECK_X, pz - EVENT_WRECK_Z) : Infinity;
  const distWarehouse = eventGardenWarehouseBuilt ? Math.hypot(px - EVENT_WAREHOUSE_X, pz - EVENT_WAREHOUSE_Z) : Infinity;
  const distMarket = eventGardenMarketBuilt ? Math.hypot(px - EVENT_MARKET_X, pz - EVENT_MARKET_Z) : Infinity;
  const distStation = eventGardenStationBuilt ? Math.hypot(px - EVENT_STATION_X, pz - EVENT_STATION_Z) : Infinity;

  let target: 'compost' | 'forage' | 'boat' | 'helpSign' | 'wreck' | 'warehouse' | 'market' | 'station' | null = null;
  let hintText: string | null = null;

  if (distWreck <= 3.4) {
    target = 'wreck';
    hintText = 'Z / Enter / Space で 難破船に乗りこむ';
  } else if (distWarehouse <= 3.4) {
    target = 'warehouse';
    hintText = 'Z / Enter / Space で 倉庫に入る';
  } else if (distMarket <= 3.4) {
    target = 'market';
    hintText = 'Z / Enter / Space で おかし工房に入る';
  } else if (distStation <= 3.4) {
    target = 'station';
    hintText = 'Z / Enter / Space で 宇宙ステーションにドッキング';
  } else if (distHelpSign <= 2.2) {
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
    } else if (target === 'wreck') {
      enterEventWreck();
    } else if (target === 'warehouse') {
      enterEventWarehouse();
    } else if (target === 'market') {
      enterEventMarket();
    } else if (target === 'station') {
      enterEventSpaceStation();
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
(window as any).grantEventWreckClearRewards = grantEventWreckClearRewards;
(window as any).grantEventWarehouseClearRewards = grantEventWarehouseClearRewards;
