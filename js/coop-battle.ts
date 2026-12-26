/* =========================================================
   coop-battle.ts — 協力ボスバトル（フェーズ5）
   部屋コードで2〜4人。ホストがターンを解決し、全員へ結果を配る。
   1人挑戦も同じエンジンで動く。参加は1人につき1体だけ。
   パーティ戦の仕組みは将来の超大型ボス戦のために残すが、画面からは選べない
   (COOP_PARTY_FORMAT_ENABLED)。
========================================================= */

// ---- ボス定義 ----

interface CoopBossDef {
  key: string;
  name: string;
  element: string;
  hp: number; // 4体(1人パーティ戦)基準の体力。人数連動は coopScalingFactors で調整する
  atk: number;
  speed: number;
  gimmicks: string[]; // charge | summon | weakness | shield | focus | phase2
  bigAttackName?: string; // 大技の名前(予告と発動で使う)
  chargeStartText?: string; // ため始めたときの文
  minionName?: string; // しもべの名前
  shieldName?: string; // シールドの名前
  shieldHealText?: string; // シールド中の回復の文(主語のあと)
  coins: number;
  miniName: string;
  build: () => any;
}

function coopMat(color: number, roughness = 0.55): any {
  return new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
}

function coopAddEyes(g: any, y: number, spread: number, z: number, angry = false): void {
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  [-spread, spread].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), eyeMat);
    eye.position.set(ex, y, z);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), pupilMat);
    pupil.position.set(ex, y + (angry ? -0.02 : 0.01), z + 0.06);
    g.add(eye, pupil);
    if (angry) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.03), pupilMat);
      brow.position.set(ex, y + 0.13, z + 0.05);
      brow.rotation.z = ex < 0 ? -0.5 : 0.5;
      g.add(brow);
    }
  });
}

function buildCoopPudding(): any {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.0, 0.9, 18), coopMat(0xf7d774, 0.35));
  body.position.y = 0.45; body.castShadow = true;
  const caramel = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.8, 0.18, 18), coopMat(0xb96a25, 0.25));
  caramel.position.y = 0.95; caramel.castShadow = true;
  const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), coopMat(0xd6304a, 0.2));
  cherry.position.y = 1.18; cherry.castShadow = true;
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.35, 0.08, 20), coopMat(0xf2f2f2, 0.3));
  plate.position.y = 0.04;
  g.add(body, caramel, cherry, plate);
  coopAddEyes(g, 0.55, 0.3, 0.82, true);
  return g;
}

function buildCoopSushiChef(): any {
  const g = new THREE.Group();
  const rice = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 0.9), coopMat(0xf8f4e8, 0.6));
  rice.position.y = 0.4; rice.castShadow = true;
  const nori = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.25, 0.94), coopMat(0x1e2a22, 0.5));
  nori.position.y = 0.62;
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.5, 12), coopMat(0xffffff, 0.4));
  hat.position.y = 1.1; hat.castShadow = true;
  const hatTop = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), coopMat(0xffffff, 0.4));
  hatTop.position.y = 1.38; hatTop.scale.y = 0.6;
  g.add(rice, nori, hat, hatTop);
  const moldMat = coopMat(0x4a7c3f, 0.8);
  [[-0.35, 0.55, 0.46], [0.3, 0.3, 0.46], [0.05, 0.75, 0.46], [-0.5, 0.2, 0.2]].forEach(([x, y, z]) => {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), moldMat);
    spot.position.set(x, y, z);
    spot.scale.z = 0.4;
    g.add(spot);
  });
  coopAddEyes(g, 0.42, 0.22, 0.46, true);
  return g;
}

function buildCoopFridgeGod(): any {
  const g = new THREE.Group();
  const bodyMat = coopMat(0xdfe9ee, 0.3);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.9, 0.9), bodyMat);
  body.position.y = 0.95; body.castShadow = true;
  const doorLine = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.05, 0.92), coopMat(0x9fb4c0, 0.4));
  doorLine.position.y = 1.35;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), coopMat(0x7d94a6, 0.35));
  handle.position.set(0.48, 1.1, 0.5);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x7fe3ff });
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.03), glowMat);
  mouth.position.set(0, 0.55, 0.47);
  g.add(body, doorLine, handle, mouth);
  [-0.25, 0.25].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), glowMat);
    eye.position.set(ex, 1.6, 0.46);
    g.add(eye);
  });
  [-0.75, 0.75].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.8, 0.18), bodyMat);
    arm.position.set(ax, 1.0, 0);
    arm.rotation.z = ax < 0 ? 0.35 : -0.35;
    arm.castShadow = true;
    g.add(arm);
  });
  return g;
}

function buildCoopMoldEmperor(): any {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 12), coopMat(0x3d5a34, 0.7));
  body.position.y = 0.85; body.scale.y = 1.1; body.castShadow = true;
  const cape = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.5, 12, 1, true), coopMat(0x5a2a4a, 0.6));
  cape.position.set(0, 0.75, -0.35);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.8, roughness: 0.25, flatShading: true });
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.25, 8), crownMat);
  crown.position.y = 1.95; crown.castShadow = true;
  g.add(body, cape, crown);
  for (let i = 0; i < 5; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 5), crownMat);
    const angle = (i / 5) * Math.PI * 2;
    spike.position.set(Math.cos(angle) * 0.36, 2.2, Math.sin(angle) * 0.36);
    g.add(spike);
  }
  const moldMat = coopMat(0x7fae5a, 0.85);
  [[-0.5, 1.2, 0.7], [0.45, 0.6, 0.8], [0.1, 1.55, 0.65]].forEach(([x, y, z]) => {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), moldMat);
    spot.position.set(x, y, z);
    spot.scale.z = 0.4;
    g.add(spot);
  });
  coopAddEyes(g, 1.15, 0.32, 0.85, true);
  return g;
}

// 2026/12/09 強さ調整(ユーザー決定): 正面から殴り合うだけでは勝てない水準にし、
// ギミックを理解して対処すれば勝てる釣り合いにする。
// 2026/12/10: 1人・2人でも対処すれば勝てるよう、体力・攻撃力・大技の圧を
// 味方の総数に連動させる形へ変更した(coopScalingFactors)。
const COOP_BOSSES: CoopBossDef[] = [
  { key: 'easy', name: 'でかプリン', element: 'light', hp: 3300, atk: 48, speed: 16, gimmicks: ['charge'], coins: 300, miniName: 'ちびプリン', build: buildCoopPudding, bigAttackName: 'プルプル落下', chargeStartText: 'プルプルふるえている……' },
  { key: 'normal', name: 'カビ寿司職人', element: 'dark', hp: 5400, atk: 74, speed: 18, gimmicks: ['summon', 'weakness'], coins: 600, miniName: 'カビ寿司', build: buildCoopSushiChef, minionName: '寿司しもべ' },
  { key: 'hard', name: 'れいぞうこの魔神', element: 'water', hp: 5000, atk: 46, speed: 17, gimmicks: ['shield', 'weakness', 'charge'], coins: 1000, miniName: 'れいぞうこミニ', build: buildCoopFridgeGod, bigAttackName: '冷気の吹き出し', chargeStartText: '扉の向こうで冷気をためている……', shieldName: '扉シールド', shieldHealText: '腐った食べ物を食べて' },
  { key: 'strongest', name: 'カビの皇帝', element: 'dark', hp: 5200, atk: 50, speed: 19, gimmicks: ['charge', 'summon', 'weakness', 'focus', 'phase2'], coins: 2000, miniName: 'カビの王子', build: buildCoopMoldEmperor, bigAttackName: 'カビの大波', chargeStartText: '力をためている……' },
];

const COOP_MINI_TYPES: Record<string, any> = {
  'ちびプリン': { name: 'ちびプリン', element: 'light', color: 0xf7d774, captureBaseHp: 240,
    skillProfile: { role: 'heal', name: 'プリンぷるぷる', healPct: 0.3, cleanse: 'all', target: 'all', targetKind: 'alive', mpCost: 10, effectElement: 'light', motion: 'heal', desc: 'みかた全員のHPを 回復し、状態異常も治す' },
    build: () => { const g = buildCoopPudding(); g.scale.set(0.55, 0.55, 0.55); return wrapModelRootScale(g); } },
  'カビ寿司': { name: 'カビ寿司', element: 'dark', color: 0x4a7c3f, captureBaseHp: 280,
    skillProfile: { role: 'debuff', name: 'カビまみれ', atkDebuffMult: 0.6, debuffTurns: 3, hitRate: 0.85, target: 'single', mpCost: 9, effectElement: 'dark', motion: 'debuff', poisonChance: 0.2, poisonTurns: 3, poisonPct: 0.06, desc: 'てき1体の こうげきりょくを 下げる。どくにする' },
    build: () => { const g = buildCoopSushiChef(); g.scale.set(0.55, 0.55, 0.55); return wrapModelRootScale(g); } },
  'れいぞうこミニ': { name: 'れいぞうこミニ', element: 'water', color: 0xdfe9ee, captureBaseHp: 300,
    skillProfile: { role: 'buff', name: 'ひえひえバリア', defBuffMult: 0.65, buffTurns: 3, target: 'all', mpCost: 10, effectElement: 'water', motion: 'buff', desc: 'みかた全員を 3ターン守る' },
    build: () => { const g = buildCoopFridgeGod(); g.scale.set(0.5, 0.5, 0.5); return wrapModelRootScale(g); } },
  'カビの王子': { name: 'カビの王子', element: 'dark', color: 0x3d5a34, captureBaseHp: 360,
    skillProfile: { role: 'attack', name: 'カビの王剣', dmgMult: 1.6, critChance: 0.18, mpCost: 11, effectElement: 'dark', motion: 'slash', desc: 'てき1体に 会心を狙う一撃' },
    build: () => { const g = buildCoopMoldEmperor(); g.scale.set(0.5, 0.5, 0.5); return wrapModelRootScale(g); } },
};

(window as any).getCoopMiniType = (name: string) => COOP_MINI_TYPES[name] || null;

// ---- 戦闘状態とターン解決（ホストが実行） ----

interface CoopFighterState {
  owner: string;
  name: string;
  typeName: string;
  element: string;
  level: number;
  hp: number;
  maxHp: number;
  atk: number;
  mp: number;
  maxMp: number;
  speed: number;
  skill: any;
  guarding?: boolean;
  // 2026/12/09 追加(戦闘リタイア): リタイアで離脱した味方。行動順・対象・勝敗判定から外れる
  retired?: boolean;
  // 2026/12/10 追加(ボット参戦): 登録編成から呼んだNPC味方。行動はホストが決める。
  // 旧スナップショットには無いので任意項目(owner が 'bot:' 始まりのものだけ true)。
  isBot?: boolean;
  botName?: string; // ボット編成の持ち主の表示名(カード・情報バーの表示用)
  atkBuffMult?: number;
  atkBuffTurns?: number;
  defBuffMult?: number;
  defBuffTurns?: number;
  tauntTurns?: number;
  bound?: boolean;
  // 2026/12/11 追加(キャラ強さ調整): 新とくぎ用の戦闘中状態(旧stateには無いので任意項目)。
  spdBuffMult?: number;
  spdBuffTurns?: number;
  critBuffPct?: number;
  critBuffTurns?: number;
  counterStanceTurns?: number;
  counterMult?: number;
  counterUsedThisTurn?: boolean;
  coverCounterActionId?: string; // かばう反撃を出した攻撃行動(全体集約で重ねない)
  thornUsedThisTurn?: boolean;
  coverTurns?: number;
  coverMult?: number;
  chargingSkill?: any;
  chargeTarget?: string;
  boundTurns?: number;
  // 2026/12/08 追加(協力戦闘統合): 他クライアントで3Dモデルを再現するための見た目情報。
  // 旧スナップショットには無いので全て任意項目(無ければ既定値で再現する)。
  isTrainer?: boolean;
  appearance?: string;
  gender?: string;
  form?: string;
  formColor?: number;
  skin?: string;
  evolved?: boolean;
  spd?: number;
  drawn?: {
    primaryElement: string;
    secondaryElement?: string | null;
    primaryColor: number;
    secondaryColor: number;
    aspect: number;
    coverage: number;
    spikeCount: number;
    imageDataUrl?: string;
    iconUrl?: string;
  } | null;
}

interface CoopBattleState {
  bossKey: string;
  bossName: string;
  bossHp: number;
  bossMaxHp: number;
  bossAtk: number;
  bossSpeed: number;
  shield: number;
  shieldMax: number;
  shieldRegenTurns: number; // シールド再生までの残りターン(-1: 再生なし)
  shieldRegenCount: number; // シールド再生の回数(回るごとに硬くなる)
  weakness: string;
  weaknessTurnsLeft: number;
  chargeTurns: number; // >0: ため中（0で大技発動）
  phase2: boolean;
  focusIdx: number;
  focusTurnsLeft: number; // 指名の残りターン(切れたら狙い直す)
  minions: Array<{ hp: number; maxHp: number; atk: number; dotTurns?: number; dotPct?: number; dotLabel?: string; atkDebuffMult?: number; atkDebuffTurns?: number; defDebuffMult?: number; defDebuffTurns?: number; spdDebuffMult?: number; spdDebuffTurns?: number; boundTurns?: number; confuseTurns?: number; angerTurns?: number; glareTurns?: number }>;
  // 2026/12/11 追加(キャラ強さ調整): ボスへのデバフ・継続ダメージ・こんらんと、まねるの記録。
  bossAtkDebuffMult?: number;
  bossAtkDebuffTurns?: number;
  bossDefDebuffMult?: number;
  bossDefDebuffTurns?: number;
  bossSpdMult?: number;
  bossSpdTurns?: number;
  bossDotTurns?: number;
  bossDotPct?: number;
  bossDotLabel?: string;
  bossConfuseTurns?: number;
  // 2026/12/15 修正(夜間バグ探し第2周): おこり・にらみも協力で配線する(通常戦闘と同じ)。
  bossAngerTurns?: number;
  bossGlareTurns?: number;
  lastAllySkill?: { skill: any; fighterName: string } | null;
  lastEnemySkill?: { skill: any; enemyName: string } | null;
  fighters: CoopFighterState[];
  turn: number;
  finished: boolean;
  victory: boolean;
  // 2026/12/09 追加(戦闘リタイア): リタイアしたメンバーのowner一覧(旧stateには無いので任意項目)
  retiredOwners?: string[];
  // 2026/12/10 追加(ボット参戦): ボットのowner一覧と持ち主の表示名(旧stateには無いので任意項目)。
  // 勝敗判定は「ボットでない味方が残っているか」で行う(ボットだけ残っても戦闘は続けない)。
  botOwners?: string[];
  botNames?: Record<string, string>;
}

const COOP_ELEMENTS = ['fire', 'water', 'nature', 'dark', 'light'];
const COOP_ELEMENT_NAMES: Record<string, string> = { fire: '火', water: '水', nature: '自然', dark: '闇', light: '光' };

function coopBossDef(key: string): CoopBossDef {
  return COOP_BOSSES.find((b) => b.key === key) || COOP_BOSSES[0]!;
}

// 2026/12/09 追加(戦闘リタイア): 戦闘に参加し続けている味方か(倒れていない・離脱していない)
function coopFighterActive(f: CoopFighterState): boolean {
  return f.hp > 0 && !f.retired;
}

// 2026/12/10 追加(協力ボスの人数連動): 味方の総数(主人公+パーティ+ボット)に応じた
// ボスの強さの倍率。4体(1人パーティ戦)を基準に、人数が増えるほど体力は緩やかに
// 増え(火力の伸びに完全には比例させない)、攻撃力と大技の圧は少しずつ上がる。
// 4体未満(1体戦・少人数)では体力・攻撃力とも緩めて、対処すれば勝てる水準にする。
function coopScalingFactors(fighterCount: number): { hpFactor: number; atkFactor: number; bigAttackMult: number } {
  const n = Math.max(1, fighterCount);
  const ratio = n / 4;
  const hpFactor = n >= 4 ? Math.pow(ratio, 0.85) : Math.pow(ratio, 0.8);
  const atkFactor = n >= 4 ? 1 + 0.12 * Math.log2(ratio) : 0.48 + 0.11 * n;
  const bigAttackMult = Math.min(5.5, 3.8 * (1 + 0.2 * Math.log2(Math.max(1, ratio))));
  return { hpFactor, atkFactor, bigAttackMult };
}

function coopInitialState(bossKey: string, fighters: CoopFighterState[]): CoopBattleState {
  const def = coopBossDef(bossKey);
  // ボスの体力・攻撃力は味方の総数に合わせて調整する(4体が基準)。
  const fighterCount = Math.max(1, fighters.length);
  const { hpFactor, atkFactor } = coopScalingFactors(fighterCount);
  const maxHp = Math.round(def.hp * hpFactor);
  const hasShield = def.gimmicks.includes('shield');
  return {
    bossKey,
    bossName: def.name,
    bossHp: maxHp,
    bossMaxHp: maxHp,
    bossAtk: Math.round(def.atk * atkFactor),
    bossSpeed: def.speed,
    shield: hasShield ? Math.round(maxHp * 0.2) : 0,
    shieldMax: hasShield ? Math.round(maxHp * 0.2) : 0,
    shieldRegenTurns: -1,
    shieldRegenCount: 0,
    weakness: COOP_ELEMENTS[Math.floor(Math.random() * COOP_ELEMENTS.length)]!,
    weaknessTurnsLeft: 3,
    chargeTurns: -1,
    phase2: false,
    focusIdx: -1,
    focusTurnsLeft: 0,
    minions: [],
    fighters: fighters.map((f) => ({ ...f, hp: f.maxHp, mp: f.maxMp, guarding: false, counterStanceTurns: 0, counterUsedThisTurn: false, thornUsedThisTurn: false, coverTurns: 0, chargingSkill: null, chargeTarget: undefined, boundTurns: 0, spdBuffTurns: 0, critBuffTurns: 0 })),
    bossAtkDebuffMult: 1,
    bossAtkDebuffTurns: 0,
    bossDefDebuffMult: 1,
    bossDefDebuffTurns: 0,
    bossSpdMult: 1,
    bossSpdTurns: 0,
    bossDotTurns: 0,
    bossDotPct: 0,
    bossConfuseTurns: 0,
    bossAngerTurns: 0,
    bossGlareTurns: 0,
    lastAllySkill: null,
    turn: 1,
    finished: false,
    victory: false,
    retiredOwners: [],
  };
}

function coopTelegraph(state: CoopBattleState): string {
  const def = coopBossDef(state.bossKey);
  const parts: string[] = [];
  if (state.chargeTurns === 0) parts.push(`${def.bigAttackName || '大技'}が来る！ ぼうぎょで受け止めよう`);
  else if (state.chargeTurns > 0) parts.push(def.chargeStartText || '力をためている……');
  if (def.gimmicks.includes('weakness')) parts.push(`弱点：${COOP_ELEMENT_NAMES[COOP_ELEMENTS.includes(state.weakness) ? state.weakness : 'fire']}（あと${Math.floor(coopClampNum(state.weaknessTurnsLeft, 0, 99, 0))}ターン）`);
  if (state.shield > 0) parts.push(`${def.shieldName || 'シールド'} ${Math.round(coopClampNum(state.shield, 0, 1000000000, 0))}（弱点属性 ${COOP_ELEMENT_NAMES[COOP_ELEMENTS.includes(state.weakness) ? state.weakness : 'fire']} で割ろう）`);
  if (state.minions.length > 0) parts.push(`${def.minionName || 'しもべ'}がいる間、ボスは回復してダメージも通りにくい。${def.minionName || 'しもべ'}を先に倒そう`);
  if (state.focusIdx >= 0 && state.fighters[state.focusIdx]
    && state.fighters[state.focusIdx]!.hp > 0 && !state.fighters[state.focusIdx]!.retired) {
    parts.push(`${state.fighters[state.focusIdx]!.name} を狙っている`);
  }
  if (state.phase2) parts.push('怒りでこうげきりょくが上がっている');
  if ((state.bossGlareTurns || 0) > 0) parts.push('にらまれて うごけない');
  if ((state.bossAngerTurns || 0) > 0) parts.push('おこって こうげきりょくが上がっている');
  return parts.join(' ／ ');
}

interface CoopEvent {
  kind: 'attack' | 'skill' | 'guard' | 'heal' | 'buff' | 'debuff' | 'boss' | 'minion' | 'info' | 'down' | 'revive';
  actor: string;
  target?: string;
  amount?: number;
  text: string;
  // 2026/12/08 追加(協力戦闘統合): 通常戦闘の演出で再生するための情報。
  // 解決ロジックは従来どおりで、ここは「誰が・誰に・何をしたか」の控えだけを足す。
  actorIndex?: number; // 行動した味方の番号(boss/minion のときは未設定)
  actorKind?: 'fighter' | 'boss' | 'minion';
  actorRef?: string; // 'fighter0' | 'boss' | 'minion0'
  targetRef?: string; // 'boss' | 'minion0' | 'ally0'
  targetIndex?: number; // 対象の味方番号(ally対象のとき)
  // 2026/12/11 追加(かばいの合図): かばいが発生したダメージイベントだけに載る表示用の合図。
  // coverRef/coverIndex = かばう側(実際にダメージを受けた味方)、
  // coveredRef/coveredIndex = 本来の対象(かばわれた味方)。
  // 再生側はこの合図を見て、かばう側が守る味方の前へ出る動きを出す。
  // 任意項目のため、古いクライアントが無視しても壊れない。判定には使わない。
  coverRef?: string; // 'ally0'
  coverIndex?: number;
  coveredRef?: string; // 'ally1'
  coveredIndex?: number;
  skillName?: string;
  mpCost?: number; // 2026/12/10 追加: 実際に消費したMP(対象無効で不発なら0)。再生側のMP表示に使う
  element?: string;
  crit?: boolean;
  weak?: boolean; // 弱点属性ヒット
  shieldHit?: boolean; // シールドに当たった(本体HPは減っていない)
  shieldAfter?: number; // 適用後のシールド残量
  // 2026/12/16 追加(モーション点検loop17): シールド再生(info)の目印。
  // 再生側は表示用シールド残量/最大をこの時点で更新する(従来はログだけで
  // ゲージが0のまま残り、ターン終了の同期で跳ねていた)。任意項目で、
  // 無い旧ホストのイベントは「再生した」文言で拾う。
  shieldRegen?: boolean;
  // loop27: 浄化(buff kindで送る)の目印。再生側はバフの金輪ではなく
  // 通常戦闘・対戦と同じ緑の光にする。任意項目で、無い旧ホストの
  // イベントは文言で拾う。
  cleanse?: boolean;
  targetDown?: boolean; // この一撃で対象(しもべ)が倒れた
  motion?: string;
  ultimateMotion?: string; // 仲間ボス必殺の再生用(表示だけ)
  explosion?: boolean; // 2026/12/11 追加: 爆発系の技の再生用
  summon?: boolean;
  minion?: { hp: number; maxHp: number; atk: number };
  chargeStart?: boolean;
  fighterChargeStart?: boolean; // 2026/12/11 追加: 味方のため開始の再生用
  chargeRelease?: boolean; // 2026/12/11 追加: ため攻撃の解放の再生用
  counter?: boolean; // 2026/12/11 追加: 反撃の再生用
  covered?: boolean; // 2026/12/11 追加: かばって受けた攻撃の再生用(盾の閃光)
  mimic?: boolean; // 2026/12/11 追加: まねるの合図の再生用
  desperateIntensity?: number; // 2026/12/11 追加: 背水の一撃の強さ(0〜1、再生用)
  bigAttack?: boolean;
  // 2026/12/16 追加(モーション点検): ボス大技(全体)の被弾イベントの目印。
  // 再生側はこれを見て、1人ずつの通常攻撃再生ではなく「大技モーション1回＋
  // 全員同時の被弾・数字」にまとめる。任意項目のため古いクライアントが
  // 無視しても壊れない(判定・数値には使わない)。
  aoe?: boolean;
  // 2026/12/16 追加(モーション点検): 継続ダメージ(info)の目印。再生側で
  // 数字・被弾・HP反映(しもべ撃破時は消滅演出)を出すために使う。
  dot?: boolean;
  phase2?: boolean;
  weakness?: string; // 弱点が変わったときの新しい弱点属性
  // 2026/12/16 追加(モーション点検loop19): 長期戦の荒ぶり開始(info)の目印。
  // 再生側はログだけでなくボス位置に光を出す(phase2 と同じ扱い)。
  // 任意項目で、無い旧ホストのイベントは「荒ぶっている」文言で拾う。
  enrage?: boolean;
  // 2026/12/16 追加(モーション点検loop19): 指名(focus)の対象が変わった
  // ときの新しい対象番号。従来はイベントが無く、情報バーの「狙っている」
  // チップがターン終了の同期で無言で切り替わっていた。任意項目で、
  // 古いクライアントはログだけ出して従来どおり同期で切り替わる。
  focusIdx?: number;
  // 2026/12/16 追加(モーション点検loop14): 記録技の役割。まねる使用者の
  // skillProfile.role(attack)で支援モーション判定していたため、まねた
  // 回復・バフ技が攻撃扱いになっていた。任意項目で旧ホスト互換。
  skillRole?: string;
  // 2026/12/16 追加(モーション点検loop14): debuffイベントの状態種別と
  // 残りターン・倍率・表示名。再生側で表示用敵へ即反映してバッジ/
  // 頭上アイコンをラウンド終了まで遅らせない。任意項目で旧ホスト互換
  // (欠けた場合は従来どおり演出とログだけ)。
  status?: 'atkDown' | 'defDown' | 'spdDown' | 'bind' | 'confuse' | 'anger' | 'glare' | 'poison' | 'burn';
  // loop32: 効果が実際には付かなかったdebuff(ためていないボスへの束縛)の
  // 目印。再生側は輪・反応・状態反映を出さず結果ログだけ出す。任意項目で
  // 旧クライアントは無視しても壊れない(判定・数値には使わない)。
  whiff?: boolean;
  statusTurns?: number;
  statusMult?: number;
  statusLabel?: string;
  // MP回復の対象と回復後MP(再生側のMPゲージ即時反映用。任意項目)
  mpRestoreTargets?: Array<{ index: number; mp: number; amount?: number }>;
  // 2026/12/16 追加(モーション点検loop15): 爆発系の自傷ダメージの目印。
  // targetRef='allyN' だけでも再生側は判定できるが、旧イベント互換の
  // 受け皿と合わせて明示する。任意項目で判定・数値には使わない。
  selfDamage?: boolean;
  // 2026/12/16 追加(モーション点検loop16): 味方の全体技で同時に当たった
  // 1件ごとの目印。再生側はボス+しもべへの被弾を1回のモーションで
  // 同時着弾させる(従来は対象ごとに攻撃モーションを繰り返していた)。
  // 任意項目で、無い旧ホストのイベントは「にも」文言で拾う。
  aoeHit?: boolean;
  // 2026/12/16 追加(モーション点検loop15): 足止めでためが中断した合図。
  // 再生側は表示用味方の chargingSkill とため光を消す。任意項目。
  chargeInterrupted?: boolean;
  // 2026/12/16 追加(モーション点検loop15): 付与時点のバフ・構え残りターンと
  // MPの控え。再生側がターン終了後(postState)の値を使うと、付与直後から
  // 残りターンが1少なく、MPもターン終了回復等を先取り表示していた。
  // 任意項目で、無い旧ホストのイベントでは従来表示に落とす。
  buffStates?: Array<{
    index: number; mp: number;
    atkBuffMult?: number; atkBuffTurns?: number;
    defBuffMult?: number; defBuffTurns?: number;
    spdBuffMult?: number; spdBuffTurns?: number;
    critBuffPct?: number; critBuffTurns?: number;
    tauntTurns?: number;
    coverTurns?: number; coverMult?: number;
    counterStanceTurns?: number; counterMult?: number;
    bound?: boolean; boundTurns?: number;
  }>;
}

/** 付与時点のバフ・構え・MPをイベントへ載せる控え(loop15) */
function coopBuffStatesSnapshot(state: CoopBattleState, indices: number[]): NonNullable<CoopEvent['buffStates']> {
  return indices
    .filter((i) => !!state.fighters[i])
    .map((i) => {
      const f = state.fighters[i]!;
      return {
        index: i, mp: f.mp,
        atkBuffMult: f.atkBuffMult ?? 1, atkBuffTurns: f.atkBuffTurns ?? 0,
        defBuffMult: f.defBuffMult ?? 1, defBuffTurns: f.defBuffTurns ?? 0,
        spdBuffMult: f.spdBuffMult ?? 1, spdBuffTurns: f.spdBuffTurns ?? 0,
        critBuffPct: f.critBuffPct ?? 0, critBuffTurns: f.critBuffTurns ?? 0,
        tauntTurns: f.tauntTurns ?? 0,
        coverTurns: f.coverTurns ?? 0, coverMult: f.coverMult ?? 0.7,
        counterStanceTurns: f.counterStanceTurns ?? 0, counterMult: f.counterMult ?? 0.7,
        bound: !!f.bound, boundTurns: f.boundTurns ?? 0,
      };
    });
}

function coopDamageToBoss(state: CoopBattleState, rawDamage: number, element: string, events: CoopEvent[], actorName: string, actorIndex?: number, crit?: boolean, isSkill = false, skillName?: string, extra?: { counter?: boolean; aoeHit?: boolean }): void {
  const def = coopBossDef(state.bossKey);
  let dmg = rawDamage;
  const isWeak = def.gimmicks.includes('weakness') && element === state.weakness;
  if (isWeak) dmg = Math.round(dmg * 1.5);
  // 2026/12/11 追加(キャラ強さ調整): ぼうぎょダウン中は受けるダメージが増える
  if ((state.bossDefDebuffTurns || 0) > 0 && state.bossDefDebuffMult) dmg = Math.round(dmg * state.bossDefDebuffMult);
  // しもべが生きている間はボスへのダメージが通りにくい(しもべ優先で倒す必要がある)
  if (state.minions.some((m) => m.hp > 0)) dmg = Math.max(1, Math.round(dmg * 0.35));
  const base = {
    actorIndex, actorKind: 'fighter' as const, actorRef: `fighter${actorIndex ?? 0}`,
    targetRef: 'boss', element, crit: !!crit, weak: isWeak, ...(skillName ? { skillName } : {}), ...(extra?.counter ? { counter: true } : {}), ...(extra?.aoeHit ? { aoeHit: true } : {}),
  };
  if (state.shield > 0) {
    // 弱点属性で割るのが正攻法。弱点以外は大きく減衰し、正面から殴るだけでは割りにくい
    const shieldDmg = isWeak ? dmg : Math.max(1, Math.round(dmg * (isSkill ? 0.35 : 0.1)));
    state.shield = Math.max(0, state.shield - shieldDmg);
    if (state.shield <= 0 && def.key === 'hard') state.shieldRegenTurns = 9;
    events.push({ kind: 'attack', actor: actorName, target: state.bossName, amount: shieldDmg, ...base, shieldHit: true, shieldAfter: state.shield, text: `${actorName} の攻撃！ ${def.shieldName || 'シールド'}に ${shieldDmg} ダメージ${isWeak ? '（弱点！）' : ''}${state.shield <= 0 ? ` ${def.shieldName || 'シールド'}が割れた！` : ''}` });
    return;
  }
  state.bossHp = Math.max(0, state.bossHp - dmg);
  events.push({ kind: 'attack', actor: actorName, target: state.bossName, amount: dmg, ...base, text: `${actorName} の攻撃！ ${state.bossName} に ${dmg} ダメージ${isWeak ? '（弱点！）' : ''}` });
}

let coopCoverCounterSeq = 0;
function coopDamageToFighter(state: CoopBattleState, idx: number, rawDamage: number, events: CoopEvent[], sourceName: string, sourceRef = 'boss', opts?: { coverable?: boolean; counterable?: boolean; aoe?: boolean; counterActionId?: string }): void {
  const f = state.fighters[idx];
  if (!f || f.hp <= 0 || f.retired) return;
  // 2026/12/11 追加(キャラ強さ調整): かばう(全員型)。挑発中がいないときだけ、
  // 攻撃をかばう側が代わりに受ける(全体攻撃も1人に集まる。2026/12/13)。
  let recipientIdx = idx;
  let coveredFrom: CoopFighterState | null = null;
  if (opts?.coverable !== false) {
    // 2026/12/14 修正(朝までのバグ見つけ): 挑発者がいるだけでボス大技(全体)の
    // かばう集約まで消えていた。全体攻撃では挑発があってもかばうを有効にする
    // (単体攻撃では従来どおり挑発優先)。
    const taunter = opts?.aoe ? null : state.fighters.find((x) => coopFighterActive(x) && (x.tauntTurns || 0) > 0);
    if (!taunter) {
      const ci = state.fighters.findIndex((x, i) => i !== idx && coopFighterActive(x) && (x.coverTurns || 0) > 0);
      if (ci >= 0) { coveredFrom = f; recipientIdx = ci; }
    }
  }
  const r = state.fighters[recipientIdx]!;
  let dmg = rawDamage;
  if (r.guarding) dmg = Math.round(dmg * 0.5);
  if (r.defBuffTurns && r.defBuffTurns > 0 && r.defBuffMult) dmg = Math.round(dmg * r.defBuffMult);
  if (coveredFrom) dmg = Math.round(dmg * (r.coverMult ?? 0.7));
  dmg = Math.max(1, dmg);
  r.hp = Math.max(0, r.hp - dmg);
  const actorKind = sourceRef.startsWith('minion') ? 'minion' as const : 'boss' as const;
  events.push({ kind: 'boss', actor: sourceName, target: r.name, amount: dmg, actorKind, actorRef: sourceRef, targetRef: `ally${recipientIdx}`, targetIndex: recipientIdx, element: coopBossDef(state.bossKey).element, ...(opts?.aoe ? { aoe: true } : {}), ...(coveredFrom ? { covered: true, coverRef: `ally${recipientIdx}`, coverIndex: recipientIdx, coveredRef: `ally${idx}`, coveredIndex: idx } : {}), text: coveredFrom ? `${r.name} が ${coveredFrom.name} を かばった！ ${sourceName} の攻撃！ ${r.name} に ${dmg} ダメージ` : `${sourceName} の攻撃！ ${r.name} に ${dmg} ダメージ` });
  if (r.hp <= 0) {
    r.chargingSkill = null;
    r.chargeTarget = undefined;
    events.push({ kind: 'down', actor: sourceName, target: r.name, actorKind, actorRef: sourceRef, targetRef: `ally${recipientIdx}`, targetIndex: recipientIdx, text: `${r.name} は たおれた…` });
  }
  // 2026/12/11 追加(キャラ強さ調整): 反撃の構え。直接攻撃を受けて生き残ったら
  // 攻撃×counterMult で反撃する。2026/12/16 変更(ユーザー最新指示):
  // かばう中は攻撃行動ごとに1回(全体集約の人数分では重ねない)、
  // かばう無しは従来どおり1ターン1回まで。反撃は反撃判定を通らない。
  const coopCoverCounter = (r.coverTurns || 0) > 0;
  const coopCounterActionId = opts?.counterActionId
    || `coop-counter-${++coopCoverCounterSeq}`;
  const coopCounterAllowed = coopCoverCounter
    ? r.coverCounterActionId !== coopCounterActionId
    : !r.counterUsedThisTurn;
  if (opts?.counterable !== false && r.hp > 0 && (r.counterStanceTurns || 0) > 0 && coopCounterAllowed) {
    r.counterUsedThisTurn = true;
    if (coopCoverCounter) r.coverCounterActionId = coopCounterActionId;
    const cAtkMult = (r.atkBuffTurns && r.atkBuffTurns > 0 && r.atkBuffMult) ? r.atkBuffMult : 1;
    const cdmg = Math.max(1, Math.round(r.atk * cAtkMult * (r.counterMult ?? 0.7)));
    if (actorKind === 'minion') {
      const mi = Number(sourceRef.slice('minion'.length));
      const m = state.minions[mi];
      if (m && m.hp > 0) {
        m.hp = Math.max(0, m.hp - cdmg);
        events.push({ kind: 'attack', actor: r.name, target: sourceName, amount: cdmg, actorIndex: recipientIdx, actorKind: 'fighter', actorRef: `fighter${recipientIdx}`, targetRef: sourceRef, skillName: '反撃', counter: true, element: r.element, targetDown: m.hp <= 0, text: `${r.name}の 反撃！ ${sourceName}に ${cdmg} ダメージ` });
      }
    } else if (state.bossHp > 0) {
      coopDamageToBoss(state, cdmg, r.element, events, r.name, recipientIdx, false, true, '反撃', { counter: true });
    }
  }
  // 2026/12/10 追加(うに大王のとげの反撃): 味方のうに大王が攻撃を受けて生き残ったら、
  // 攻撃したボス/しもべにその相手の最大HPの2%のダメージ。割合ダメージなのでシールドは貫通する。
  if (r.hp > 0 && r.typeName === 'うに大王' && !r.thornUsedThisTurn) { r.thornUsedThisTurn = true; // とげは1ターン1回(かばう集約で人数分発動しない)
    if (actorKind === 'minion') {
      const mi = Number(sourceRef.slice('minion'.length));
      const m = state.minions[mi];
      if (m && m.hp > 0) {
        const thorn = Math.max(1, Math.round(m.maxHp * 0.02));
        m.hp = Math.max(0, m.hp - thorn);
        events.push({ kind: 'attack', actor: r.name, target: sourceName, amount: thorn, actorIndex: recipientIdx, actorKind: 'fighter', actorRef: `fighter${recipientIdx}`, targetRef: sourceRef, skillName: 'とげの反撃', targetDown: m.hp <= 0, text: `${r.name}の とげが 刺さった！ ${sourceName}に ${thorn} ダメージ` });
      }
    } else if (state.bossHp > 0) {
      const thorn = Math.max(1, Math.round(state.bossMaxHp * 0.02));
      state.bossHp = Math.max(0, state.bossHp - thorn);
      events.push({ kind: 'attack', actor: r.name, target: state.bossName, amount: thorn, actorIndex: recipientIdx, actorKind: 'fighter', actorRef: `fighter${recipientIdx}`, targetRef: 'boss', skillName: 'とげの反撃', targetDown: state.bossHp <= 0, text: `${r.name}の とげが 刺さった！ ${state.bossName}に ${thorn} ダメージ` });
    }
  }
}

/**
 * 2026/12/11 変更(協力の流れ先): しもべ対象の解決。通常戦闘と同じく
 * 「選んだ時点で固定、対象が倒れていれば次の生存敵へ流れる」形にする。
 * 狙ったしもべが生きていればそのしもべ、倒れていれば次の生存しもべ
 * (番号順に後ろ→先頭へ回り込む)、しもべが全滅していれば -1(ボス)。
 */
function coopResolveMinionTarget(state: CoopBattleState, targetMinion: number): number {
  const n = state.minions.length;
  if (targetMinion < 0 || n === 0) return -1;
  if (state.minions[targetMinion] && state.minions[targetMinion]!.hp > 0) return targetMinion;
  for (let k = 1; k <= n; k++) {
    const i = (targetMinion + k) % n;
    if (state.minions[i] && state.minions[i]!.hp > 0) return i;
  }
  return -1;
}

function coopResolveTurn(state: CoopBattleState, commands: Record<number, { action: string; target?: string }>): CoopEvent[] {
  // 2026/12/15 修正(第3周): 終了済みターンは再解決しない(終了後にメンバーが
  // 離脱すると解決がもう一度走り、勝敗・報酬表示を上書きする場合があった)。
  if (state.finished) return [];
  const def = coopBossDef(state.bossKey);
  const events: CoopEvent[] = [];
  const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

  // 行動順: すばやさ順（味方とボスとしもべ）
  type Actor = { kind: 'fighter' | 'boss' | 'minion'; idx: number; speed: number };
  const actors: Actor[] = [];
  state.fighters.forEach((f, i) => { if (coopFighterActive(f)) actors.push({ kind: 'fighter', idx: i, speed: (commands[i] && commands[i]!.action === 'skill' && f.skill && f.skill.mimic) ? -9999 : f.speed * (((f.spdBuffTurns || 0) > 0 && f.spdBuffMult) ? f.spdBuffMult : 1) }); });
  actors.push({ kind: 'boss', idx: -1, speed: state.bossSpeed * (((state.bossSpdTurns || 0) > 0 && state.bossSpdMult) ? state.bossSpdMult : 1) });
  state.minions.forEach((m, i) => { if (m.hp > 0) actors.push({ kind: 'minion', idx: i, speed: 14 * (((m.spdDebuffTurns || 0) > 0 && m.spdDebuffMult) ? m.spdDebuffMult : 1) }); });
  actors.sort((a, b) => b.speed - a.speed);

  for (const actor of actors) {
    if (state.bossHp <= 0) break;
    if (actor.kind === 'fighter') {
      const f = state.fighters[actor.idx]!;
      if (!coopFighterActive(f)) continue;
      const cmd = commands[actor.idx] || { action: 'guard' };
      // 2026/12/11 追加(キャラ強さ調整): ため中はぼうぎょできず、行動は自動で発動する。
      const charging = f.chargingSkill;
      f.guarding = !charging && cmd.action === 'guard';
      if (f.bound || (f.boundTurns || 0) > 0) {
        if ((f.boundTurns || 0) > 0) f.boundTurns = (f.boundTurns || 0) - 1;
        if ((f.boundTurns || 0) <= 0) f.bound = false;
        if (charging) {
          f.chargingSkill = null;
          f.chargeTarget = undefined;
          events.push({ kind: 'info', actor: f.name, actorIndex: actor.idx, actorKind: 'fighter', actorRef: `fighter${actor.idx}`, chargeInterrupted: true, text: `${f.name} の ためは とけてしまった！` });
        }
        events.push({ kind: 'info', actor: f.name, actorIndex: actor.idx, actorKind: 'fighter', actorRef: `fighter${actor.idx}`, text: `${f.name} は うごけない！` });
        continue;
      }
      if (charging) {
        const chargeTarget = f.chargeTarget;
        f.chargingSkill = null;
        f.chargeTarget = undefined;
        const evStart = events.length;
        coopApplySkill(state, actor.idx, chargeTarget, events, rand, { chargeFire: true });
        for (let i = evStart; i < events.length; i++) {
          const ev = events[i];
          if (ev && ev.kind === 'attack') ev.chargeRelease = true;
        }
        continue;
      }
      const atkMult = (f.atkBuffTurns && f.atkBuffTurns > 0 && f.atkBuffMult) ? f.atkBuffMult : 1;
      if (cmd.action === 'guard') {
        events.push({ kind: 'guard', actor: f.name, actorIndex: actor.idx, actorKind: 'fighter', actorRef: `fighter${actor.idx}`, text: `${f.name} は ぼうぎょしている` });
      } else if (cmd.action === 'skill' && f.skill && (f.skill.mimic || f.mp >= (f.skill.mpCost || 0))) {
        // MPの消費は coopApplySkill 側で、対象が有効なときだけ行う(2026/12/10)
        coopApplySkill(state, actor.idx, cmd.target, events, rand);
      } else {
        // 通常攻撃(2026/12/11 変更: しもべ対象が倒れていたら次の生存しもべへ流れる)
        const pickedMinion = cmd.target && cmd.target.startsWith('minion')
          ? Number(cmd.target.slice('minion'.length)) : -1;
        const targetMinion = coopResolveMinionTarget(state, pickedMinion);
        const dmg = Math.max(1, Math.round(f.atk * atkMult * rand(0.9, 1.2)));
        // 2026/12/21 追加(ユーザー決定): 全攻撃全体化した種族(クラーケン大王)は
        // 協力でも通常攻撃が全体。スナップショットに新項目は足さず種族名で判定する
        // (旧クライアント・バックエンドの検証で項目が落ちる事故を避ける)。
        // 1体あたりの威力は通常戦闘と同じ全体化の代償で落とす。
        const coopAllAttacksAoe = typeof isAllAttacksAoeType === 'function'
          && isAllAttacksAoeType(null, f.typeName);
        if (coopAllAttacksAoe) {
          const aoeDmg = Math.max(1, Math.round(dmg * ALL_ATTACKS_AOE_NORMAL_MULT));
          coopDamageToBoss(state, aoeDmg, f.element, events, f.name, actor.idx, false, false, undefined, { aoeHit: true });
          state.minions.forEach((m, mi) => {
            if (m.hp > 0) {
              const dealt = Math.max(1, Math.round(aoeDmg * coopMinionDefMult(m)));
              m.hp = Math.max(0, m.hp - dealt);
              events.push({ kind: 'attack', actor: f.name, target: def.minionName || 'しもべ', amount: dealt, actorIndex: actor.idx, actorKind: 'fighter', actorRef: `fighter${actor.idx}`, targetRef: `minion${mi}`, element: f.element, aoeHit: true, targetDown: m.hp <= 0, text: `${def.minionName || 'しもべ'}にも ${dealt} ダメージ` });
            }
          });
        } else if (targetMinion >= 0) {
          // 2026/12/15 修正(残り点検): ぼうぎょダウン倍率後の実量を表示する
          const dealt = Math.max(1, Math.round(dmg * coopMinionDefMult(state.minions[targetMinion])));
          state.minions[targetMinion]!.hp = Math.max(0, state.minions[targetMinion]!.hp - dealt);
          events.push({ kind: 'attack', actor: f.name, target: def.minionName || 'しもべ', amount: dealt, actorIndex: actor.idx, actorKind: 'fighter', actorRef: `fighter${actor.idx}`, targetRef: `minion${targetMinion}`, element: f.element, targetDown: state.minions[targetMinion]!.hp <= 0, text: `${f.name} の攻撃！ ${def.minionName || 'しもべ'}に ${dealt} ダメージ${state.minions[targetMinion]!.hp <= 0 ? ` ${def.minionName || 'しもべ'}を倒した！` : ''}` });
        } else {
          coopDamageToBoss(state, dmg, f.element, events, f.name, actor.idx);
        }
      }
    } else if (actor.kind === 'boss') {
      coopBossAction(state, events, rand);
    } else {
      const m = state.minions[actor.idx]!;
      if (m.hp <= 0) continue;
      if ((m.boundTurns || 0) > 0) {
        m.boundTurns = (m.boundTurns || 0) - 1;
        events.push({ kind: 'info', actor: def.minionName || 'しもべ', actorKind: 'minion', actorRef: `minion${actor.idx}`, targetRef: `minion${actor.idx}`, text: `${def.minionName || 'しもべ'}は うごけない！` });
        continue;
      }
      if ((m.glareTurns || 0) > 0) {
        events.push({ kind: 'info', actor: def.minionName || 'しもべ', actorKind: 'minion', actorRef: `minion${actor.idx}`, targetRef: `minion${actor.idx}`, text: `${def.minionName || 'しもべ'}は にらまれて うごけない！` });
        continue;
      }
      if ((m.confuseTurns || 0) > 0 && Math.random() < 0.5) {
        events.push({ kind: 'info', actor: def.minionName || 'しもべ', actorKind: 'minion', actorRef: `minion${actor.idx}`, targetRef: `minion${actor.idx}`, text: `${def.minionName || 'しもべ'}は こんらんして うまく攻撃できない！` });
        continue;
      }
      const alive = state.fighters.map((f, i) => ({ f, i })).filter(({ f }) => coopFighterActive(f));
      if (!alive.length) continue;
      const taunt = alive.find(({ f }) => (f.tauntTurns || 0) > 0);
      const target = taunt || alive[Math.floor(Math.random() * alive.length)]!;
      coopDamageToFighter(state, target.i, Math.round(m.atk * (((m.atkDebuffTurns || 0) > 0 && m.atkDebuffMult) ? m.atkDebuffMult : 1) * (((m.angerTurns || 0) > 0) ? 1.3 : 1) * rand(0.85, 1.15)), events, def.minionName || 'しもべ', `minion${actor.idx}`);
    }
  }

  // ターン終了処理
  // 2026/12/11 追加(キャラ強さ調整): どく・やけどの継続ダメージ(シールドは貫通する)
  if ((state.bossDotTurns || 0) > 0 && state.bossHp > 0) {
    const dotDmg = Math.max(1, Math.round(state.bossMaxHp * (state.bossDotPct || 0.06)));
    const bossHpBeforeDot = state.bossHp;
    state.bossHp = Math.max(0, state.bossHp - dotDmg);
    // 2026/12/16 修正(loop16): 残りHPを超えた分まで数字・ログに出ていた。
    // 通常戦闘の敵継続ダメージと同じく、実際に減った量を表示する。
    const bossActualDot = bossHpBeforeDot - state.bossHp;
    events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', targetRef: 'boss', amount: bossActualDot, dot: true, targetDown: state.bossHp <= 0, element: state.bossDotLabel === 'やけど' ? 'fire' : 'dark', text: `${state.bossName} は 「${state.bossDotLabel || 'どく'}」で ${bossActualDot} ダメージ` });
    state.bossDotTurns = (state.bossDotTurns || 0) - 1;
  }
  state.minions.forEach((m, mi) => {
    if ((m.dotTurns || 0) > 0 && m.hp > 0) {
      const dotDmg = Math.max(1, Math.round(m.maxHp * (m.dotPct || 0.06)));
      const minionHpBeforeDot = m.hp;
      m.hp = Math.max(0, m.hp - dotDmg);
      const minionActualDot = minionHpBeforeDot - m.hp; // loop16: 実量表示(ボス側と同じ)
      events.push({ kind: 'info', actor: def.minionName || 'しもべ', actorKind: 'minion', actorRef: `minion${mi}`, targetRef: `minion${mi}`, amount: minionActualDot, dot: true, targetDown: m.hp <= 0, element: m.dotLabel === 'やけど' ? 'fire' : 'dark', text: `${def.minionName || 'しもべ'}は 「${m.dotLabel || 'どく'}」で ${minionActualDot} ダメージ` });
      m.dotTurns = (m.dotTurns || 0) - 1;
    }
  });
  if ((state.bossAtkDebuffTurns || 0) > 0) state.bossAtkDebuffTurns = (state.bossAtkDebuffTurns || 0) - 1;
  if ((state.bossDefDebuffTurns || 0) > 0) state.bossDefDebuffTurns = (state.bossDefDebuffTurns || 0) - 1;
  if ((state.bossSpdTurns || 0) > 0) state.bossSpdTurns = (state.bossSpdTurns || 0) - 1;
  if ((state.bossConfuseTurns || 0) > 0) state.bossConfuseTurns = (state.bossConfuseTurns || 0) - 1;
  if ((state.bossAngerTurns || 0) > 0) state.bossAngerTurns = (state.bossAngerTurns || 0) - 1;
  if ((state.bossGlareTurns || 0) > 0) state.bossGlareTurns = (state.bossGlareTurns || 0) - 1;
  state.minions.forEach((m) => {
    if ((m.atkDebuffTurns || 0) > 0) m.atkDebuffTurns = (m.atkDebuffTurns || 0) - 1;
    if ((m.defDebuffTurns || 0) > 0) m.defDebuffTurns = (m.defDebuffTurns || 0) - 1;
    if ((m.spdDebuffTurns || 0) > 0) m.spdDebuffTurns = (m.spdDebuffTurns || 0) - 1;
    if ((m.confuseTurns || 0) > 0) m.confuseTurns = (m.confuseTurns || 0) - 1;
    if ((m.angerTurns || 0) > 0) m.angerTurns = (m.angerTurns || 0) - 1;
    if ((m.glareTurns || 0) > 0) m.glareTurns = (m.glareTurns || 0) - 1;
  });
  state.minions = state.minions.filter((m) => m.hp > 0);
  if (state.bossHp > 0) {
    if (def.gimmicks.includes('summon') && state.minions.length > 0) {
      // しもべが多いほど回復が増える(しもべを放置する正面戦法への対策)。
      // 回復率に上限を付け、人数が増えても回復が火力を上回らないようにする(2026/12/10)
      const healNominal = Math.round(state.bossMaxHp * 0.01 * Math.min(2.5, Math.max(1, state.minions.length / 2)) * Math.min(1, 0.5 + 0.125 * state.fighters.length));
      const healBefore = state.bossHp;
      state.bossHp = Math.min(state.bossMaxHp, state.bossHp + healNominal);
      const heal = state.bossHp - healBefore;
      // 2026/12/16 修正(loop15): 満タンで「0回復」の数字・ログ・演出を出さない
      if (heal > 0) events.push({ kind: 'heal', actor: state.bossName, amount: heal, actorKind: 'boss', actorRef: 'boss', targetRef: 'boss', text: `${def.minionName || 'しもべ'}の力で ${state.bossName} が ${heal} 回復した` });
    }
    if (state.shield > 0 && def.key === 'hard') {
      const healNominal = Math.round(state.bossMaxHp * 0.035);
      const healBefore = state.bossHp;
      state.bossHp = Math.min(state.bossMaxHp, state.bossHp + healNominal);
      const heal = state.bossHp - healBefore;
      if (heal > 0) events.push({ kind: 'heal', actor: state.bossName, amount: heal, actorKind: 'boss', actorRef: 'boss', targetRef: 'boss', text: `${state.bossName} が${def.shieldHealText || '冷気で'} ${heal} 回復した` });
    }
    if (def.key === 'hard' && state.shield <= 0 && state.shieldRegenTurns > 0) {
      state.shieldRegenTurns -= 1;
      if (state.shieldRegenTurns === 0) {
        state.shieldRegenCount += 1;
        state.shield = Math.round(state.bossMaxHp * Math.min(0.18, 0.12 + state.shieldRegenCount * 0.03));
        state.shieldMax = state.shield;
        state.shieldRegenTurns = -1;
        events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', shieldAfter: state.shield, shieldRegen: true, element: def.element, text: `${state.bossName} の${def.shieldName || 'シールド'}が再生した！` });
      }
    }
    if (def.gimmicks.includes('weakness')) {
      state.weaknessTurnsLeft -= 1;
      if (state.weaknessTurnsLeft <= 0) {
        const others = COOP_ELEMENTS.filter((e) => e !== state.weakness);
        state.weakness = others[Math.floor(Math.random() * others.length)]!;
        state.weaknessTurnsLeft = 3;
        events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', weakness: state.weakness, text: `${state.bossName} の弱点が ${COOP_ELEMENT_NAMES[state.weakness]} に変わった！` });
      }
    }
    if (def.gimmicks.includes('phase2') && !state.phase2 && state.bossHp <= state.bossMaxHp * 0.5) {
      state.phase2 = true;
      state.bossAtk = Math.round(state.bossAtk * 1.3);
      state.shield = Math.round(state.bossMaxHp * 0.2);
      state.shieldMax = state.shield;
      events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', phase2: true, shieldAfter: state.shield, text: `${state.bossName} が怒りで力を増した！ ${def.shieldName || 'シールド'}が現れた！` });
    }
    if (def.gimmicks.includes('focus')) {
      const alive = state.fighters.map((f, i) => ({ f, i })).filter(({ f }) => coopFighterActive(f));
      if (alive.length) {
        // 指名は3ターン続く。倒れた・切れたら一番傷ついた人を狙い直す
        state.focusTurnsLeft = (state.focusTurnsLeft || 0) - 1;
        const cur = state.fighters[state.focusIdx];
        if (state.focusTurnsLeft <= 0 || !cur || !coopFighterActive(cur)) {
          const prevFocusIdx = state.focusIdx;
          state.focusIdx = alive.reduce((min, c) => (c.f.hp < min.f.hp ? c : min), alive[0]!).i;
          state.focusTurnsLeft = 3;
          // loop19: 指名先が変わったらイベントで知らせる(同じ人を狙い直した
          // ときは表示が変わらないので出さない)。判定・数値は従来どおり。
          if (state.focusIdx !== prevFocusIdx) {
            events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', focusIdx: state.focusIdx, text: `${state.bossName} は ${state.fighters[state.focusIdx]!.name} を 狙っている！` });
          }
        }
      }
    }
  }
  state.fighters.forEach((f) => {
    f.guarding = false;
    // 協力戦闘は道具が使えないため、MPは少しずつ回復する(長期戦でも技と回復が回るように)
    if (coopFighterActive(f)) f.mp = Math.min(f.maxMp, f.mp + 6);
    if (f.atkBuffTurns && f.atkBuffTurns > 0) f.atkBuffTurns -= 1;
    if (f.defBuffTurns && f.defBuffTurns > 0) f.defBuffTurns -= 1;
    if (f.tauntTurns && f.tauntTurns > 0) f.tauntTurns -= 1;
    if (f.spdBuffTurns && f.spdBuffTurns > 0) f.spdBuffTurns -= 1;
    if (f.critBuffTurns && f.critBuffTurns > 0) f.critBuffTurns -= 1;
    if (f.counterStanceTurns && f.counterStanceTurns > 0) f.counterStanceTurns -= 1;
    if (f.coverTurns && f.coverTurns > 0) f.coverTurns -= 1;
    f.counterUsedThisTurn = false;
    f.thornUsedThisTurn = false;
    if (f.hp <= 0) { f.chargingSkill = null; f.chargeTarget = undefined; }
  });
  // 長期戦対策: 30ターンを超えるとボスが荒ぶって攻撃力が上がり続ける(無限の立て直しを防ぐ)
  // 荒ぶり開始ターン: 少人数ほど戦いが長引くため遅らせる(4体42・8体38・16体34)
  const enrageTurn = 34 + Math.max(0, 12 - state.fighters.length);
  if (state.turn === enrageTurn && state.bossHp > 0) {
    events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', enrage: true, element: def.element, text: `${state.bossName} が荒ぶっている！ こうげきりょくが上がり続ける！` });
  }
  if (state.turn >= enrageTurn && state.bossHp > 0) state.bossAtk = Math.round(state.bossAtk * 1.05);
  state.turn += 1;
  if (state.bossHp <= 0) {
    state.finished = true;
    state.victory = true;
  } else if (!state.fighters.some((f) => coopFighterActive(f) && !f.isBot)) {
    // プレイヤーの味方が全員倒れたか離脱したときは敗北(離脱した人に報酬は渡らない)。
    // 2026/12/10 追加(ボット参戦): ボットだけが残っても戦闘は続けない。
    state.finished = true;
    state.victory = false;
  }
  return events;
}

// 2026/12/11 追加(キャラ強さ調整): 協力のボスへのデバフ適用(攻撃力・ぼうぎょ・すばやさ・足止め)。
// 命中判定は呼び出し側で1回だけ行い、ここは当たったときの適用だけを担う。
function coopMinionDefMult(m: any): number {
  return ((m.defDebuffTurns || 0) > 0 && m.defDebuffMult) ? m.defDebuffMult : 1;
}

function coopApplyBossDebuffs(state: CoopBattleState, skill: any, events: CoopEvent[], actorBase: any, targetMinionIdx = -1): boolean {
  let appliedAny = false;
  // 2026/12/14 修正(朝までのバグ見つけ): しもべを狙った技のデバフがボスに
  // 付いていた。対象がしもべならしもべ自身へ付ける(攻撃・防御・すばやさ・足止め)。
  if (targetMinionIdx >= 0) {
    const m = state.minions[targetMinionIdx];
    if (!m || m.hp <= 0) return false;
    const minionName = coopBossDef(state.bossKey).minionName || 'しもべ';
    const ref = `minion${targetMinionIdx}`;
    if (skill.atkDebuffMult) {
      appliedAny = true;
      const mm = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(m.atkDebuffMult, m.atkDebuffTurns, skill.atkDebuffMult, skill.debuffTurns || 2) : { mult: skill.atkDebuffMult, turns: skill.debuffTurns || 2 };
      m.atkDebuffMult = mm.mult; m.atkDebuffTurns = mm.turns;
      events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: ref, status: 'atkDown', statusTurns: m.atkDebuffTurns, statusMult: m.atkDebuffMult, text: `${minionName} のこうげきりょくが下がった！` });
    }
    if (skill.defDebuffMult) {
      appliedAny = true;
      const mm = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(m.defDebuffMult, m.defDebuffTurns, skill.defDebuffMult, skill.debuffTurns || 2) : { mult: skill.defDebuffMult, turns: skill.debuffTurns || 2 };
      m.defDebuffMult = mm.mult; m.defDebuffTurns = mm.turns;
      events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: ref, status: 'defDown', statusTurns: m.defDebuffTurns, statusMult: m.defDebuffMult, text: `${minionName} のぼうぎょりょくが下がった！` });
    }
    if (skill.spdDebuffMult) {
      appliedAny = true;
      const mm = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(m.spdDebuffMult, m.spdDebuffTurns, skill.spdDebuffMult, skill.debuffTurns || 2) : { mult: skill.spdDebuffMult, turns: skill.debuffTurns || 2 };
      m.spdDebuffMult = mm.mult; m.spdDebuffTurns = mm.turns;
      events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: ref, status: 'spdDown', statusTurns: m.spdDebuffTurns, statusMult: m.spdDebuffMult, text: `${minionName} のすばやさが下がった！` });
    }
    if (skill.bindTarget) {
      appliedAny = true;
      m.boundTurns = Math.max(m.boundTurns || 0, skill.bindTurns || 1);
      events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: ref, status: 'bind', statusTurns: m.boundTurns, text: `${minionName} は うごけなくなった！` });
    }
    return appliedAny;
  }
  if (skill.atkDebuffMult) {
    appliedAny = true;
    // 2026/12/14 修正(リリース前点検): 以前は bossAtk 本体を直接書き換えていたため
    // 攻撃デバフが永続・累積していた。ぼうぎょ/すばやさダウンと同じく
    // 倍率+残りターンで持ち、期限が切れたら戻る形にする(重ね掛けは強い方だけ)。
    const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(state.bossAtkDebuffMult, state.bossAtkDebuffTurns, skill.atkDebuffMult, skill.debuffTurns || 2) : { mult: skill.atkDebuffMult, turns: skill.debuffTurns || 2 };
    state.bossAtkDebuffMult = m.mult; state.bossAtkDebuffTurns = m.turns;
    events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: 'boss', status: 'atkDown', statusTurns: state.bossAtkDebuffTurns, statusMult: state.bossAtkDebuffMult, text: `${state.bossName} のこうげきりょくが下がった！` });
  }
  if (skill.defDebuffMult) {
    appliedAny = true;
    const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(state.bossDefDebuffMult, state.bossDefDebuffTurns, skill.defDebuffMult, skill.debuffTurns || 2) : { mult: skill.defDebuffMult, turns: skill.debuffTurns || 2 };
    state.bossDefDebuffMult = m.mult; state.bossDefDebuffTurns = m.turns;
    events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: 'boss', status: 'defDown', statusTurns: state.bossDefDebuffTurns, statusMult: state.bossDefDebuffMult, text: `${state.bossName} のぼうぎょりょくが下がった！` });
  }
  if (skill.spdDebuffMult) {
    appliedAny = true;
    const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(state.bossSpdMult, state.bossSpdTurns, skill.spdDebuffMult, skill.debuffTurns || 2) : { mult: skill.spdDebuffMult, turns: skill.debuffTurns || 2 };
    state.bossSpdMult = m.mult; state.bossSpdTurns = m.turns;
    events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: 'boss', status: 'spdDown', statusTurns: state.bossSpdTurns, statusMult: state.bossSpdMult, text: `${state.bossName} のすばやさが下がった！` });
  }
  if (skill.bindTarget) {
    // ボスの次の大技を遅らせる(協力の足止め表現。bindTurns ぶん遅れる)
    // loop32: ためていない(chargeTurns<0)ときは何も遅れないのに
    // 「動きが鈍った」+輪・反応の成功表示が出ていた。空振りとして伝える
    // (遅らせる条件・ターン数は従来どおり)。
    if (state.chargeTurns >= 0) {
      appliedAny = true;
      state.chargeTurns += (skill.bindTurns || 1);
      events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: 'boss', status: 'bind', statusTurns: skill.bindTurns || 1, text: `${state.bossName} の動きが鈍った` });
    } else {
      events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: 'boss', status: 'bind', whiff: true, text: `${state.bossName} には きかなかった！` });
    }
  }
  return appliedAny;
}

// 2026/12/11 追加(キャラ強さ調整): 状態異常(こんらん・どく・やけど)の付与抽選。
// ボス耐性は通常戦闘と同じく こんらん確率と継続ダメージを半分にする。
function coopApplyBossStatuses(state: CoopBattleState, skill: any, events: CoopEvent[], actorBase: any, targetMinionIdx = -1): boolean {
  let appliedAny = false;
  const bossResist = 0.5;
  if ((skill.confuseChance || 0) > 0 && Math.random() < skill.confuseChance * (targetMinionIdx >= 0 ? 1 : bossResist)) {
    if (targetMinionIdx >= 0) {
      const m = state.minions[targetMinionIdx];
      if (m && m.hp > 0) {
        m.confuseTurns = skill.confuseTurns || 2;
        appliedAny = true; events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: `minion${targetMinionIdx}`, status: 'confuse', statusTurns: m.confuseTurns, text: `${coopBossDef(state.bossKey).minionName || 'しもべ'}は こんらんした！` });
      }
    } else {
      state.bossConfuseTurns = skill.confuseTurns || 2;
      appliedAny = true; events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: 'boss', status: 'confuse', statusTurns: state.bossConfuseTurns, text: `${state.bossName} は こんらんした！` });
    }
  }
  // 2026/12/15 修正(夜間バグ探し第2周): おこり・にらみがスナップショットに
  // あるのに付与判定が無かった。通常戦闘と同じく、おこりは攻撃力1.3倍
  // (ボス耐性なし)、にらみは行動不能(ボスは付与率半分、しもべはそのまま)。
  if ((skill.angerChance || 0) > 0 && Math.random() < skill.angerChance) {
    if (targetMinionIdx >= 0) {
      const m = state.minions[targetMinionIdx];
      if (m && m.hp > 0) {
        m.angerTurns = skill.angerTurns || 2;
        appliedAny = true; events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: `minion${targetMinionIdx}`, status: 'anger', statusTurns: m.angerTurns, text: `${coopBossDef(state.bossKey).minionName || 'しもべ'}は おこった！ こうげきりょくが 上がった！` });
      }
    } else {
      state.bossAngerTurns = skill.angerTurns || 2;
      appliedAny = true; events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: 'boss', status: 'anger', statusTurns: state.bossAngerTurns, text: `${state.bossName} は おこった！ こうげきりょくが 上がった！` });
    }
  }
  if ((skill.glareChance || 0) > 0 && Math.random() < skill.glareChance * (targetMinionIdx >= 0 ? 1 : bossResist)) {
    if (targetMinionIdx >= 0) {
      const m = state.minions[targetMinionIdx];
      if (m && m.hp > 0) {
        m.glareTurns = skill.glareTurns || 1;
        appliedAny = true; events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: `minion${targetMinionIdx}`, status: 'glare', statusTurns: m.glareTurns, text: `${coopBossDef(state.bossKey).minionName || 'しもべ'}は にらまれて うごけなくなりそうだ！` });
      }
    } else {
      state.bossGlareTurns = skill.glareTurns || 1;
      appliedAny = true; events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: 'boss', status: 'glare', statusTurns: state.bossGlareTurns, text: `${state.bossName} は にらまれて うごけなくなりそうだ！` });
    }
  }
  const applyDot = (label: string, turns: number, pct: number): void => {
    if (targetMinionIdx >= 0) {
      const m = state.minions[targetMinionIdx];
      if (!m || m.hp <= 0) return;
      m.dotTurns = turns; m.dotPct = pct; m.dotLabel = label;
      appliedAny = true; events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: `minion${targetMinionIdx}`, status: label === 'やけど' ? 'burn' : 'poison', statusTurns: turns, statusLabel: label, text: `${coopBossDef(state.bossKey).minionName || 'しもべ'}は 「${label}」状態になった！` });
    } else {
      state.bossDotTurns = turns; state.bossDotPct = pct; state.bossDotLabel = label;
      appliedAny = true; events.push({ kind: 'debuff', actor: actorBase.actorName || '', ...actorBase, targetRef: 'boss', status: label === 'やけど' ? 'burn' : 'poison', statusTurns: turns, statusLabel: label, text: `${state.bossName} は 「${label}」状態になった！` });
    }
  };
  // 2026/12/15 修正(残り点検): ボス耐性(継続ダメージ半分)はボスだけ。
  // しもべは通常戦闘の非ボスと同じく半減しない(こんらん確率と同じ分け方)。
  const dotResist = targetMinionIdx >= 0 ? 1 : bossResist;
  if ((skill.poisonChance || 0) > 0 && Math.random() < skill.poisonChance) {
    applyDot('どく', skill.poisonTurns || 3, (skill.poisonPct || 0.06) * dotResist);
  }
  if ((skill.burnChance || 0) > 0 && Math.random() < skill.burnChance) {
    applyDot('やけど', skill.burnTurns || 3, (skill.burnPct || 0.06) * dotResist);
  }
  return appliedAny;
}

function coopApplySkill(state: CoopBattleState, fighterIdx: number, target: string | undefined, events: CoopEvent[], rand: (lo: number, hi: number) => number, opts?: { chargeFire?: boolean }): void {
  const def = coopBossDef(state.bossKey);
  const f = state.fighters[fighterIdx]!;
  const ownSkill = f.skill;
  if (!ownSkill) return;
  // 2026/12/11 追加(キャラ強さ調整): まねる。直前の味方とくぎ(ホスト解決順)を
  // そのまま実行する。MPはまねた技のコスト。もとが無ければMP消費なしで不発。
  let skill = ownSkill;
  let mimicFrom: string | null = null;
  let effectiveTarget = target;
  if (ownSkill.mimic) {
    const rec = (state as any).lastEnemySkill;
    if (!rec || !rec.skill) {
      events.push({ kind: 'skill', actor: f.name, actorIndex: fighterIdx, actorKind: 'fighter', actorRef: `fighter${fighterIdx}`, skillName: ownSkill.name, skillRole: ownSkill.role, element: ownSkill.effectElement || f.element, motion: ownSkill.motion, mpCost: 0, text: `${f.name} の ${ownSkill.name}！` });
      events.push({ kind: 'info', actor: f.name, actorIndex: fighterIdx, actorKind: 'fighter', actorRef: `fighter${fighterIdx}`, text: `${f.name} は まねる もとが ない！` });
      return;
    }
    skill = { ...rec.skill, mpCost: (typeof skillMpCostForLevel === 'function')
      ? skillMpCostForLevel(rec.skill.baseMpCost ?? rec.skill.mpCost ?? 0, f.level || 1)
      : (rec.skill.mpCost || 0) };
    mimicFrom = rec.enemyName;
    if (skill.role === 'heal' && skill.target === 'single') {
      const t = state.fighters[Number((effectiveTarget || 'ally0').slice(4))];
      if (!t || !coopFighterActive(t)) {
        const hurt = state.fighters.map((x, i) => ({ x, i })).filter(({ x }) => coopFighterActive(x)).sort((a, b) => (a.x.hp / a.x.maxHp) - (b.x.hp / b.x.maxHp));
        effectiveTarget = hurt.length ? `ally${hurt[0]!.i}` : `ally${fighterIdx}`;
      }
    } else if (skill.role === 'buff' && skill.target === 'single') {
      effectiveTarget = `ally${fighterIdx}`;
    } else if (skill.role === 'attack' || skill.role === 'debuff') {
      if (!effectiveTarget || effectiveTarget.startsWith('ally')) effectiveTarget = 'boss';
    }
  }
  const atkMult = (f.atkBuffTurns && f.atkBuffTurns > 0 && f.atkBuffMult) ? f.atkBuffMult : 1;
  const element = skill.effectElement || f.element;
  const actorBase = { actorIndex: fighterIdx, actorKind: 'fighter' as const, actorRef: `fighter${fighterIdx}`, skillName: skill.name, skillRole: skill.role, element, motion: skill.motion, ultimateMotion: skill.ultimateMotion, explosion: !!skill.explosion, actorName: f.name, ...(skill.desperate ? { desperateIntensity: 0.15 + 0.85 * Math.max(0, Math.min(1, 1 - (f.maxHp > 0 ? f.hp / f.maxHp : 1))) } : {}) };
  const mpCost = opts?.chargeFire ? 0 : (skill.mpCost || 0);
  // 2026/12/10 修正(回復技のMP無駄): 実行時点で対象が無効ならMPを消費しない。
  // 別の味方への自動振り替えはしない(通常戦闘・PvPと同じ)。
  const coopAllyTarget = (): CoopFighterState => state.fighters[Number((effectiveTarget || 'ally0').slice(4))] || f;
  let coopSkillValid = true;
  let coopInvalidText = '';
  if (skill.nutritionGain) {
    coopSkillValid = false;
    coopInvalidText = '協力では つかえない！';
  } else if (f.mp < mpCost) {
    coopSkillValid = false;
    coopInvalidText = 'MPが たりない！';
  } else if (skill.role === 'heal' && skill.target === 'single') {
    const t = coopAllyTarget();
    if (!coopFighterActive(t)) {
      coopSkillValid = false;
      coopInvalidText = t.retired ? `${t.name} は りだつしていて かいふくできなかった！` : `${t.name} は たおれていて かいふくできなかった！`;
    }
  } else if (skill.role === 'revive') {
    if (!state.fighters.some((x) => x.hp <= 0 && !x.retired)) {
      coopSkillValid = false;
      coopInvalidText = 'しかし誰も倒れていなかった';
    }
  } else if (skill.role === 'buff' && skill.target === 'single' && !skill.coverTurns && !skill.counterTurns) {
    const t = coopAllyTarget();
    if (!coopFighterActive(t)) {
      coopSkillValid = false;
      coopInvalidText = t.retired ? `${t.name} は りだつしていて こうかは なかった！` : `${t.name} は たおれていて こうかは なかった！`;
    }
  }
  // 2026/12/16 修正(モーション点検loop14): まねる合図(info)は記録技の
  // 宣言より前に出す(通常・対戦と同じ順序)。不発時は従来どおり出さない。
  // 待ちの合計は順序を替えるだけで変えない。
  if (mimicFrom && coopSkillValid) {
    events.push({ kind: 'info', actor: f.name, ...actorBase, mimic: true, text: `${f.name} は ${mimicFrom} の ${skill.name} を まねた！` });
  }
  const coopSkillEvent: CoopEvent = { kind: 'skill', actor: f.name, ...actorBase, mpCost: coopSkillValid ? mpCost : 0, text: `${f.name} の ${skill.name}！` };
  events.push(coopSkillEvent);
  if (!coopSkillValid) {
    events.push({ kind: 'info', actor: f.name, ...actorBase, text: coopInvalidText });
    return;
  }
  f.mp -= mpCost;
  // まねるの記録(必殺・復活系・ため攻撃・まねる自体・発酵のめぐみは記録しない)
  if (!ownSkill.mimic && !skill.chargeMult && skill.role !== 'revive' && !skill.revivePct && !skill.nutritionGain) {
    state.lastAllySkill = { skill, fighterName: f.name };
  }
  // ため攻撃: ためたターンはMPを消費して「ため中」になるだけ。発動は次のターン。
  if (skill.chargeMult && !opts?.chargeFire) {
    f.chargingSkill = skill;
    f.chargeTarget = effectiveTarget;
    events.push({ kind: 'info', actor: f.name, ...actorBase, fighterChargeStart: true, element: skill.effectElement || f.element, text: `${f.name} は 力を ためている！` });
    return;
  }
  switch (skill.role) {
    case 'attack': {
      const hpRatio = f.maxHp > 0 ? f.hp / f.maxHp : 1;
      const mult = skill.desperate
        ? 1.2 + (1 - hpRatio) * 1.8
        : (opts?.chargeFire ? (skill.chargeMult || 1.2) : (skill.dmgMult || 1.2));
      const base = Math.round(f.atk * atkMult * mult * rand(0.9, 1.2));
      // 2026/12/13 変更(確率表示の合計表示): 表示と同じ calcCritRateTotal で
      // 合計する (協力は従来どおり上限なし=1.0扱い、料理ボーナスも無し)
      const critChance = (typeof calcCritRateTotal === 'function')
        ? calcCritRateTotal(((f.critBuffTurns || 0) > 0) ? (f.critBuffPct || 0) : 0, skill.critChance || 0)
        : (skill.critChance || 0) + (((f.critBuffTurns || 0) > 0) ? (f.critBuffPct || 0) : 0);
      const crit = critChance > 0 && Math.random() < critChance;
      const dmg = crit ? Math.round(base * 1.5) : base;
      let hitMinionIdx = -1;
      if (skill.aoe) {
        coopDamageToBoss(state, dmg, element, events, f.name, fighterIdx, crit, true, undefined, { aoeHit: true });
        state.minions.forEach((m, mi) => {
          if (m.hp > 0) {
            const dealt = Math.max(1, Math.round(dmg * coopMinionDefMult(m)));
            m.hp = Math.max(0, m.hp - dealt);
            events.push({ kind: 'attack', actor: f.name, target: def.minionName || 'しもべ', amount: dealt, ...actorBase, targetRef: `minion${mi}`, crit, aoeHit: true, targetDown: m.hp <= 0, text: `${def.minionName || 'しもべ'}にも ${dealt} ダメージ` });
          }
        });
      } else if (effectiveTarget && effectiveTarget.startsWith('minion')) {
        // 2026/12/11 変更(協力の流れ先): しもべ対象が倒れていたら次の生存しもべへ流れる
        const mi = coopResolveMinionTarget(state, Number(effectiveTarget.slice('minion'.length)));
        if (mi >= 0) {
          hitMinionIdx = mi;
          const dealt = Math.max(1, Math.round(dmg * coopMinionDefMult(state.minions[mi])));
          state.minions[mi]!.hp = Math.max(0, state.minions[mi]!.hp - dealt);
          events.push({ kind: 'attack', actor: f.name, target: def.minionName || 'しもべ', amount: dealt, ...actorBase, targetRef: `minion${mi}`, crit, targetDown: state.minions[mi]!.hp <= 0, text: `${def.minionName || 'しもべ'}に ${dealt} ダメージ${crit ? ' 会心！' : ''}` });
        } else {
          coopDamageToBoss(state, dmg, element, events, f.name, fighterIdx, crit, true);
        }
      } else {
        coopDamageToBoss(state, dmg, element, events, f.name, fighterIdx, crit, true);
      }
      // 2026/12/11 追加(ユーザー決定): 爆発系の技は使用者も反動を受ける。
      // 使用1回につき1回だけ。自傷では倒れずHP1で残る。乱数を使わないため
      // ホスト解決の結果は全クライアントで一致する。
      if (typeof skill.selfDamagePct === 'number' && skill.selfDamagePct > 0 && f.hp > 1) {
        const selfDmg = Math.min(Math.max(1, Math.round(f.maxHp * skill.selfDamagePct)), f.hp - 1);
        if (selfDmg > 0) {
          f.hp = Math.max(1, f.hp - selfDmg);
          events.push({ kind: 'attack', actor: f.name, target: f.name, amount: selfDmg, ...actorBase, selfDamage: true, targetRef: `ally${fighterIdx}`, targetIndex: fighterIdx, text: `${f.name} は ばくはつの はんどうで ${selfDmg} ダメージ` });
        }
      }
      // 2026/12/14 修正(朝までのバグ見つけ): しもべ対象・全体技でもデバフと
      // 状態異常がボス中心で、狙った相手に付かなかった。対象ごとに判定する
      // (全体技はボス+生存しもべ全員、単体は実際に当たった相手)。
      const debuffTargets: number[] = skill.aoe
        ? [...(state.bossHp > 0 ? [-1] : []), ...state.minions.map((m, mi) => (m.hp > 0 ? mi : -2)).filter((mi) => mi >= 0)]
        : (hitMinionIdx >= 0
          ? (state.minions[hitMinionIdx]!.hp > 0 ? [hitMinionIdx] : [])
          : (state.bossHp > 0 ? [-1] : []));
      debuffTargets.forEach((ti) => {
        const hasMainDebuff = skill.bindTarget || skill.atkDebuffMult || skill.defDebuffMult || skill.spdDebuffMult;
        if (hasMainDebuff) {
          if (Math.random() < (skill.hitRate ?? 1)) coopApplyBossDebuffs(state, skill, events, actorBase, ti);
          else events.push({ kind: 'info', actor: f.name, ...actorBase, targetRef: ti >= 0 ? `minion${ti}` : 'boss', text: `${ti >= 0 ? (def.minionName || 'しもべ') : state.bossName} には きかなかった！` });
        }
        coopApplyBossStatuses(state, skill, events, actorBase, ti);
      });
      if (skill.lifestealPct && f.hp > 0 && f.hp < f.maxHp) {
        const drain = Math.max(1, Math.round(dmg * skill.lifestealPct));
        const before = f.hp;
        f.hp = Math.min(f.maxHp, f.hp + drain);
        if (f.hp > before) events.push({ kind: 'heal', actor: f.name, target: f.name, amount: f.hp - before, ...actorBase, targetRef: `ally${fighterIdx}`, targetIndex: fighterIdx, text: `${f.name} のHPが ${f.hp - before} 回復した` });
      }
      break;
    }
    case 'heal': {
      const pct = skill.healPct || 0.3;
      const targets = skill.target === 'single'
        ? [state.fighters[Number((effectiveTarget || 'ally0').slice(4))] || f]
        : state.fighters.filter((x) => coopFighterActive(x));
      let coopHealedAny = false;
      targets.forEach((t) => {
        if (!coopFighterActive(t)) return;
        // 2026/12/14 修正(最後の全点検): 名目量ではなく実際に増えた量を表示する
        const hpBefore = t.hp;
        t.hp = Math.min(t.maxHp, t.hp + Math.round(t.maxHp * pct));
        const amount = t.hp - hpBefore;
        if (amount <= 0) return; // 2026/12/15 修正: 満タンで「0回復」と出さない
        coopHealedAny = true;
        const ti = state.fighters.indexOf(t);
        events.push({ kind: 'heal', actor: f.name, target: t.name, amount, ...actorBase, targetRef: `ally${ti}`, targetIndex: ti, text: `${t.name} のHPが ${amount} 回復した` });
      });
      if (!coopHealedAny) events.push({ kind: 'info', actor: f.name, ...actorBase, text: 'みかたの HPは まんたんだった' });
      if (skill.cleanse) {
        const cts = (skill.cleanse === 'all' ? state.fighters.filter((x) => coopFighterActive(x)) : targets).filter((t) => coopFighterActive(t));
        // loop28: 実際に解けた味方だけを演出対象にする(全員分の輪・反応が
        // 足止めでない味方にも出ていた。通常戦闘cleanseは解けた対象だけ)。
        const cleanseIndices: number[] = [];
        cts.forEach((t) => { if (t.bound || (t.boundTurns || 0) > 0) cleanseIndices.push(state.fighters.indexOf(t)); t.bound = false; t.boundTurns = 0; });
        if (cleanseIndices.length) {
          const cleanseSingle = cleanseIndices.length === 1 ? cleanseIndices[0] : undefined;
          events.push({ kind: 'buff', cleanse: true, actor: f.name, ...actorBase, targetIndex: cleanseSingle, targetRef: cleanseSingle !== undefined ? `ally${cleanseSingle}` : undefined, buffStates: coopBuffStatesSnapshot(state, cleanseIndices), text: skill.cleanse === 'all' ? 'みかた全員の からだの へんかが もとにもどった！' : 'からだの へんかが もとにもどった！' });
        } else {
          // loop29: 解けるものが無いと宣言だけで無言だった(通常戦闘と同じ結果表示)
          events.push({ kind: 'info', actor: f.name, ...actorBase, text: 'からだの へんかは なかった！' });
        }
      }
      if (skill.mpRestore) {
        const mpRestoreTargets: Array<{ index: number; mp: number; amount: number }> = [];
        targets.forEach((t) => { if (coopFighterActive(t) && t.mp < t.maxMp) { const mpBefore = t.mp; t.mp = Math.min(t.maxMp, t.mp + (skill.mpRestore || 0)); mpRestoreTargets.push({ index: state.fighters.indexOf(t), mp: t.mp, amount: t.mp - mpBefore }); } });
        if (mpRestoreTargets.length) events.push({ kind: 'info', actor: f.name, ...actorBase, mpRestoreTargets, text: targets.length === 1 ? `${targets[0]!.name} の MPが かいふくした！` : 'みかた全員の MPが かいふくした！' });
        // loop29: 全員MP満タンだと宣言だけで無言だった
        else events.push({ kind: 'info', actor: f.name, ...actorBase, text: targets.length === 1 ? `${targets[0]!.name} の MPは まんたんだ！` : 'みかた全員の MPは まんたんだ！' });
      }
      // 2026/12/14 修正(朝までのバグ見つけ): 回復+バフ複合技(いちごケア等)は
      // heal 分岐でバフが落ちていた。回復対象へバフも付ける。
      let healBuffApplied = false;
      targets.forEach((t) => {
        if (!coopFighterActive(t)) return;
        if (skill.atkBuffMult) { const m = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(t.atkBuffMult, t.atkBuffTurns, skill.atkBuffMult, skill.buffTurns || 2, 'higher') : { mult: skill.atkBuffMult, turns: skill.buffTurns || 2 }; t.atkBuffMult = m.mult; t.atkBuffTurns = m.turns; healBuffApplied = true; }
        if (skill.defBuffMult) { const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(t.defBuffMult, t.defBuffTurns, skill.defBuffMult, skill.buffTurns || 2) : { mult: skill.defBuffMult, turns: skill.buffTurns || 2 }; t.defBuffMult = m.mult; t.defBuffTurns = m.turns; healBuffApplied = true; }
        if (skill.spdBuffMult) { const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(t.spdBuffMult, t.spdBuffTurns, skill.spdBuffMult, skill.buffTurns || 2) : { mult: skill.spdBuffMult, turns: skill.buffTurns || 2 }; t.spdBuffMult = m.mult; t.spdBuffTurns = m.turns; healBuffApplied = true; }
        if (skill.critBuffPct) { const m = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(t.critBuffPct, t.critBuffTurns, skill.critBuffPct, skill.buffTurns || 2, 'higher') : { mult: skill.critBuffPct, turns: skill.buffTurns || 2 }; t.critBuffPct = m.mult; t.critBuffTurns = m.turns; healBuffApplied = true; }
      });
      if (healBuffApplied) {
        // 2026/12/16 修正(loop15): 単体回復+バフは対象1人だけに演出を出す
        const healBuffIndices = targets.filter((t) => coopFighterActive(t)).map((t) => state.fighters.indexOf(t));
        const healBuffSingle = healBuffIndices.length === 1 ? healBuffIndices[0] : undefined;
        events.push({ kind: 'buff', actor: f.name, ...actorBase, targetIndex: healBuffSingle, targetRef: healBuffSingle !== undefined ? `ally${healBuffSingle}` : undefined, buffStates: coopBuffStatesSnapshot(state, healBuffIndices), text: '味方の力が上がった！' });
      }
      break;
    }
    case 'revive': {
      const pct = skill.revivePct || 0.5;
      const fallen = state.fighters.filter((x) => x.hp <= 0 && !x.retired);
      // 2026/12/15 修正(残り点検): 単体復活は対象選択で選んだ味方を復活させる
      // (以前は選択を無視して倒れた順の先頭を復活させていた)。
      const pickedRevive = (!skill.reviveAll && effectiveTarget && effectiveTarget.startsWith('ally'))
        ? state.fighters[Number(effectiveTarget.slice(4))] : null;
      const targets = skill.reviveAll ? fallen
        : (pickedRevive && fallen.includes(pickedRevive) ? [pickedRevive] : fallen.slice(0, 1));
      if (!targets.length) {
        events.push({ kind: 'info', actor: f.name, ...actorBase, text: 'しかし誰も倒れていなかった' });
        break;
      }
      targets.forEach((t) => {
        t.hp = Math.max(1, Math.round(t.maxHp * pct));
        const ti = state.fighters.indexOf(t);
        events.push({ kind: 'revive', actor: f.name, target: t.name, amount: t.hp, ...actorBase, targetRef: `ally${ti}`, targetIndex: ti, text: `${t.name} が復活した！` });
      });
      // 復活+回復の技(シュークリームレスキュー): いちばん傷ついた生存味方1人を回復する
      if (skill.healPct) {
        const living = state.fighters.filter((x) => coopFighterActive(x)).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp));
        const healOne = living[0];
        if (healOne && healOne.hp < healOne.maxHp) {
          const before = healOne.hp;
          healOne.hp = Math.min(healOne.maxHp, healOne.hp + Math.max(1, Math.round(healOne.maxHp * (skill.healPct || 0))));
          const ti = state.fighters.indexOf(healOne);
          events.push({ kind: 'heal', actor: f.name, target: healOne.name, amount: healOne.hp - before, ...actorBase, targetRef: `ally${ti}`, targetIndex: ti, text: `${healOne.name} のHPが ${healOne.hp - before} 回復した` });
        }
      }
      break;
    }
    case 'buff': {
      const targets = skill.target === 'single'
        ? [state.fighters[Number((effectiveTarget || 'ally0').slice(4))] || f]
        : state.fighters.filter((x) => coopFighterActive(x));
      let genericApplied = false;
      targets.forEach((t) => {
        if (t.retired) return;
        if (skill.atkBuffMult) { const m = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(t.atkBuffMult, t.atkBuffTurns, skill.atkBuffMult, skill.buffTurns || 3, 'higher') : { mult: skill.atkBuffMult, turns: skill.buffTurns || 3 }; t.atkBuffMult = m.mult; t.atkBuffTurns = m.turns; genericApplied = true; }
        if (skill.defBuffMult) { const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(t.defBuffMult, t.defBuffTurns, skill.defBuffMult, skill.buffTurns || 3) : { mult: skill.defBuffMult, turns: skill.buffTurns || 3 }; t.defBuffMult = m.mult; t.defBuffTurns = m.turns; genericApplied = true; }
        if (skill.spdBuffMult) { const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(t.spdBuffMult, t.spdBuffTurns, skill.spdBuffMult, skill.buffTurns || 3) : { mult: skill.spdBuffMult, turns: skill.buffTurns || 3 }; t.spdBuffMult = m.mult; t.spdBuffTurns = m.turns; genericApplied = true; }
        if (skill.critBuffPct) { const m = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(t.critBuffPct, t.critBuffTurns, skill.critBuffPct, skill.buffTurns || 3, 'higher') : { mult: skill.critBuffPct, turns: skill.buffTurns || 3 }; t.critBuffPct = m.mult; t.critBuffTurns = m.turns; genericApplied = true; }
      });
      if (skill.coverTurns) {
        state.fighters.forEach((x, i) => { if (i !== fighterIdx) x.coverTurns = 0; });
        f.coverTurns = skill.coverTurns;
        f.coverMult = skill.coverMult ?? 0.7;
      }
      if (skill.counterTurns) {
        f.counterStanceTurns = skill.counterTurns;
        f.counterMult = skill.counterMult ?? 0.7;
      }
      if ((skill.coverTurns || skill.counterTurns) && skill.selfDefBuffMult) {
        const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(f.defBuffMult, f.defBuffTurns, skill.selfDefBuffMult, skill.coverTurns || skill.counterTurns || 3) : { mult: skill.selfDefBuffMult, turns: skill.coverTurns || skill.counterTurns || 3 };
        f.defBuffMult = m.mult; f.defBuffTurns = m.turns;
      }
      if (skill.coverTurns || skill.counterTurns) {
        const coverText = skill.coverTurns && skill.counterTurns
          ? `${f.name} が みんなを かばう構えを とった！`
          : skill.coverTurns ? `${f.name} が みんなを かばう構えを とった！` : `${f.name} は 反撃の構えを とった！`;
        events.push({ kind: 'buff', actor: f.name, ...actorBase, targetRef: `ally${fighterIdx}`, targetIndex: fighterIdx, buffStates: coopBuffStatesSnapshot(state, [fighterIdx]), text: coverText });
      }
      if (genericApplied) {
        const singleIdx = skill.target === 'single' ? state.fighters.indexOf(targets[0]!) : undefined;
        const genericIndices = targets.filter((t) => !t.retired).map((t) => state.fighters.indexOf(t));
        events.push({ kind: 'buff', actor: f.name, ...actorBase, targetIndex: singleIdx, targetRef: singleIdx !== undefined ? `ally${singleIdx}` : undefined, buffStates: coopBuffStatesSnapshot(state, genericIndices), text: `味方の力が上がった！` });
      }
      if (skill.cleanse) {
        const cts = (skill.cleanse === 'all' ? state.fighters.filter((x) => coopFighterActive(x)) : targets).filter((t) => coopFighterActive(t));
        const cleanseIndices2: number[] = [];
        cts.forEach((t) => { if (t.bound || (t.boundTurns || 0) > 0) cleanseIndices2.push(state.fighters.indexOf(t)); t.bound = false; t.boundTurns = 0; });
        if (cleanseIndices2.length) {
          const cleanseSingle2 = cleanseIndices2.length === 1 ? cleanseIndices2[0] : undefined;
          events.push({ kind: 'buff', cleanse: true, actor: f.name, ...actorBase, targetIndex: cleanseSingle2, targetRef: cleanseSingle2 !== undefined ? `ally${cleanseSingle2}` : undefined, buffStates: coopBuffStatesSnapshot(state, cleanseIndices2), text: 'からだの へんかが もとにもどった！' });
        } else {
          events.push({ kind: 'info', actor: f.name, ...actorBase, text: 'からだの へんかは なかった！' });
        }
      }
      if (skill.mpRestore) {
        const mpRestoreTargets: Array<{ index: number; mp: number; amount: number }> = [];
        targets.forEach((t) => { if (coopFighterActive(t) && t.mp < t.maxMp) { const mpBefore = t.mp; t.mp = Math.min(t.maxMp, t.mp + (skill.mpRestore || 0)); mpRestoreTargets.push({ index: state.fighters.indexOf(t), mp: t.mp, amount: t.mp - mpBefore }); } });
        if (mpRestoreTargets.length) events.push({ kind: 'info', actor: f.name, ...actorBase, mpRestoreTargets, text: 'みかたの MPが かいふくした！' });
        else events.push({ kind: 'info', actor: f.name, ...actorBase, text: 'みかたの MPは まんたんだ！' });
      }
      // 2026/12/14 修正(朝までのバグ見つけ): バフ+回復複合技(ほくほくガード等)は
      // buff 分岐で回復が落ちていた。バフ対象へ回復も付ける。
      if (skill.healPct) {
        targets.forEach((t) => {
          if (!coopFighterActive(t) || t.hp >= t.maxHp) return;
          const hpBefore = t.hp;
          t.hp = Math.min(t.maxHp, t.hp + Math.max(1, Math.round(t.maxHp * (skill.healPct || 0))));
          const ti = state.fighters.indexOf(t);
          if (t.hp > hpBefore) events.push({ kind: 'heal', actor: f.name, target: t.name, amount: t.hp - hpBefore, ...actorBase, targetRef: `ally${ti}`, targetIndex: ti, text: `${t.name} のHPが ${t.hp - hpBefore} 回復した` });
        });
      }
      break;
    }
    case 'debuff': {
      // 2026/12/14 修正(朝までのバグ見つけ): デバフ技も対象指定によらず常に
      // ボスへ付いていた。全体技は対象ごと、しもべ指定はしもべへ付ける。
      // 2026/12/15 修正(残り点検): 全体デバフは aoe ではなく target:'all' で
      // 定義される。aoe だけ見ていたため協力では1体にしか効いていなかった。
      const debuffRoleTargets: number[] = (skill.aoe || skill.target === 'all')
        ? [...(state.bossHp > 0 ? [-1] : []), ...state.minions.map((m, mi) => (m.hp > 0 ? mi : -2)).filter((mi) => mi >= 0)]
        : (effectiveTarget && effectiveTarget.startsWith('minion')
          ? [coopResolveMinionTarget(state, Number(effectiveTarget.slice('minion'.length)))]
          : [-1]);
      let coopDebuffHitAny = false;
      debuffRoleTargets.forEach((ti) => {
        if (ti >= 0 && (!state.minions[ti] || state.minions[ti]!.hp <= 0)) return;
        if (ti < 0 && state.bossHp <= 0) return;
        // 2026/12/10 変更(阻害の確率化): 協力でも通常戦闘と同じ hitRate で判定する
        if (Math.random() >= (skill.hitRate ?? 1)) {
          events.push({ kind: 'info', actor: f.name, ...actorBase, targetRef: ti >= 0 ? `minion${ti}` : 'boss', text: `${ti >= 0 ? (def.minionName || 'しもべ') : state.bossName} には きかなかった！` });
          return;
        }
        // 2026/12/17 修正(夜間点検): 吸収回復は命中抽選ではなく実際に
        // 付いたときだけ(足止め空振り・状態異常抽選外れでは回復しない)。
        if (coopApplyBossDebuffs(state, skill, events, actorBase, ti)) coopDebuffHitAny = true;
        if (coopApplyBossStatuses(state, skill, events, actorBase, ti)) coopDebuffHitAny = true;
      });
      // 吸収回復は1体でも実際に付いたときだけ(通常戦闘・対戦と同じ)
      if (skill.lifestealPct && coopDebuffHitAny && f.hp > 0 && f.hp < f.maxHp) {
        const before = f.hp;
        f.hp = Math.min(f.maxHp, f.hp + Math.max(1, Math.round(f.maxHp * skill.lifestealPct)));
        if (f.hp > before) events.push({ kind: 'heal', actor: f.name, target: f.name, amount: f.hp - before, ...actorBase, targetRef: `ally${fighterIdx}`, targetIndex: fighterIdx, text: `${f.name} のHPが ${f.hp - before} 回復した` });
      }
      break;
    }
    case 'taunt': {
      f.tauntTurns = skill.tauntTurns || 3;
      if (skill.selfDefBuffMult) { const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(f.defBuffMult, f.defBuffTurns, skill.selfDefBuffMult, skill.tauntTurns || 3) : { mult: skill.selfDefBuffMult, turns: skill.tauntTurns || 3 }; f.defBuffMult = m.mult; f.defBuffTurns = m.turns; }
      if (skill.counterTurns) { f.counterStanceTurns = skill.counterTurns; f.counterMult = skill.counterMult ?? 0.7; }
      events.push({ kind: 'buff', actor: f.name, ...actorBase, targetRef: `ally${fighterIdx}`, targetIndex: fighterIdx, buffStates: coopBuffStatesSnapshot(state, [fighterIdx]), text: skill.counterTurns ? `${f.name} がてきの攻撃を引き受け、反撃の構えをとった！` : `${f.name} がてきの攻撃を引き受ける！` });
      break;
    }
    default:
      coopDamageToBoss(state, Math.round(f.atk * atkMult * rand(0.9, 1.2)), element, events, f.name, fighterIdx, false, true);
  }
  // 2026/12/16 追加(loop15): 技適用直後の構え(かばう交代で消えた分を含む)を
  // skill イベントへ控える。再生側は postState(ターン終了後)ではなく
  // この時点の残りターンで構えバッジ・盾を出す。
  coopSkillEvent.buffStates = coopBuffStatesSnapshot(state, state.fighters.map((_, i) => i));
}

function coopBossAction(state: CoopBattleState, events: CoopEvent[], rand: (lo: number, hi: number) => number): void {
  const def = coopBossDef(state.bossKey);
  const alive = state.fighters.map((f, i) => ({ f, i })).filter(({ f }) => coopFighterActive(f));
  if (!alive.length) return;
  // 2026/12/15 修正(夜間バグ探し第2周): にらみ中は行動できない(通常戦闘と同じ。
  // ため中の大技もこのターンは出ず、次ターンへ持ち越す)。
  if ((state.bossGlareTurns || 0) > 0) {
    events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', targetRef: 'boss', text: `${state.bossName} は にらまれて うごけない！` });
    return;
  }
  // 2026/12/11 追加(キャラ強さ調整): こんらん中は半分の確率で攻撃に失敗する
  if ((state.bossConfuseTurns || 0) > 0 && Math.random() < 0.5) {
    events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', text: `${state.bossName} は こんらんして うまく攻撃できない！` });
    return;
  }
  // シールドが立っている間はボスの攻撃が少し重い(割るのが遅いほど苦しくなる)
  const shieldAtkMult = 1.3 + 0.2 * Math.min(1, Math.max(0, (state.fighters.length - 4) / 4));
  const bossAtkDebuffed = ((state.bossAtkDebuffTurns || 0) > 0 && state.bossAtkDebuffMult)
    ? Math.max(1, Math.round(state.bossAtk * state.bossAtkDebuffMult)) : state.bossAtk;
  const bossAtkShielded = state.shield > 0 ? Math.round(bossAtkDebuffed * shieldAtkMult) : bossAtkDebuffed;
  // おこり中は攻撃力1.3倍(通常戦闘の angerAtkMult と同じ)
  const bossAtkNow = ((state.bossAngerTurns || 0) > 0) ? Math.round(bossAtkShielded * 1.3) : bossAtkShielded;
  // ため→大技(発動だけは召喚より優先する)
  if (def.gimmicks.includes('charge') && state.chargeTurns === 0) {
    state.chargeTurns = -1;
    // まねる用にボスの大技を記録する(必殺級のため威力は抑えた形でまねる)。
    (state as any).lastEnemySkill = { skill: { name: def.bigAttackName || '大技', role: 'attack', aoe: true, dmgMult: 2.2, mpCost: 12, effectElement: def.element, motion: 'smash', desc: 'てき全員に 大ダメージ' }, enemyName: state.bossName };
    events.push({ kind: 'boss', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', bigAttack: true, skillName: def.bigAttackName || '大技', element: def.element, text: `${state.bossName} の${def.bigAttackName || '大技'}！` });
    // 大技の圧は人数が多いほど少し上がる(回復役の数も増えるため、正面で受け続けると崩れる水準に保つ)
    // シールド中の大技はさらに重い(シールドを放置して正面から受け続けると崩れる)
    const bigMult = coopScalingFactors(state.fighters.length).bigAttackMult * (state.shield > 0 ? 1.2 : 1);
    alive.forEach(({ i }) => coopDamageToFighter(state, i, Math.round(bossAtkNow * bigMult * rand(0.85, 1.15)), events, state.bossName, 'boss', { counterable: true, aoe: true, counterActionId: `boss-big-${state.turn}` }));
    return;
  }
  // しもべ召喚(味方の総数が多いほど、しもべの上限も増えるが、回復の壁にならない範囲に抑える)。
  // 大技の「ため」と重なって召喚が消えないよう、ため開始より先に判定する(2026/12/10)
  const aliveMinions = state.minions.filter((m) => m.hp > 0).length;
  const minionCap = 2 + Math.floor(state.fighters.length / 4);
  if (def.gimmicks.includes('summon') && aliveMinions < minionCap && state.turn % 4 === 2 && state.turn > 1) {
    const minionHp = Math.round(def.hp * 0.05 * (0.35 + state.fighters.length / 8));
    const addCount = Math.min(minionCap - aliveMinions, Math.max(1, Math.ceil(state.fighters.length / 8)));
    for (let i = 0; i < addCount; i++) {
      const minion = { hp: minionHp, maxHp: minionHp, atk: Math.round(state.bossAtk * (def.key === 'strongest' ? 0.7 : 0.9) * Math.min(1, 0.6 + 0.1 * state.fighters.length)) };
      state.minions.push(minion);
      events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', summon: true, minion: { ...minion }, element: def.element, text: `${state.bossName} が${def.minionName || 'しもべ'}を呼んだ！` });
    }
    return;
  }
  // 大技の「ため」開始と進行(召喚のターンではためが1ターン遅れる)
  if (def.gimmicks.includes('charge')) {
    if (state.chargeTurns < 0 && state.turn % 3 === 1) {
      state.chargeTurns = 1;
      events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', chargeStart: true, element: def.element, text: `${state.bossName} が${def.chargeStartText || '力をためている…'}` });
      return;
    }
    if (state.chargeTurns > 0) state.chargeTurns -= 1;
  }
  // 通常攻撃（指名 or ランダム or 挑発）
  const taunt = alive.find(({ f }) => (f.tauntTurns || 0) > 0);
  let target = taunt;
  if (!target && def.gimmicks.includes('focus') && state.focusIdx >= 0 && coopFighterActive(state.fighters[state.focusIdx]!)) {
    target = { f: state.fighters[state.focusIdx]!, i: state.focusIdx };
  }
  if (!target) target = alive[Math.floor(Math.random() * alive.length)]!;
  // 指名中の味方への通常攻撃は少し重い(指名を放置すると崩れる)
  const focusMult = (def.gimmicks.includes('focus') && target.i === state.focusIdx) ? 1.3 : 1;
  coopDamageToFighter(state, target.i, Math.round(bossAtkNow * focusMult * rand(0.85, 1.15)), events, state.bossName);
}

// ---- スナップショット ----

function coopResolveSkill(f: any): any {
  // 2026/12/08 変更(協力戦闘統合): 通常戦闘のとくぎパネルと同じ解決
  // (getFighterSkillInfo)を最優先にする。協力戦闘画面でも同じ技が見え、
  // ホスト解決と表示が食い違わないため。無い環境では従来の解決に落とす。
  let skill: any = null;
  if (typeof (window as any).getFighterSkillInfo === 'function') {
    try { skill = (window as any).getFighterSkillInfo(f); } catch (err) { skill = null; }
  }
  if (!skill) {
    const typeName = (f.typeRef && f.typeRef.name) || f.typeName || f.name;
    const profiles = (window as any).ALLY_SKILL_PROFILES || {};
    const elementSkills = (window as any).ELEMENT_SKILLS || {};
    skill = (f.typeRef && f.typeRef.skillProfile) || profiles[typeName] || elementSkills[f.element] || elementSkills.fire;
  }
  if (!skill) return null;
  return coopSkillSnapshot(skill);
}

/** 技の完全情報スナップショット(協力・アリーナ共通)。解決と再生の両方で使う項目を全部持つ */
function coopSkillSnapshot(skill: any): any {
  if (!skill) return null;
  return {
    name: skill.name, role: skill.role, dmgMult: skill.dmgMult, healPct: skill.healPct,
    mpCost: skill.mpCost || 0, baseMpCost: skill.baseMpCost ?? skill.mpCost ?? 0, aoe: !!skill.aoe, target: skill.target, targetKind: skill.targetKind,
    effectElement: skill.effectElement,
    atkBuffMult: skill.atkBuffMult, defBuffMult: skill.defBuffMult, selfDefBuffMult: skill.selfDefBuffMult,
    buffTurns: skill.buffTurns, revivePct: skill.revivePct, reviveAll: !!skill.reviveAll,
    bindTarget: !!skill.bindTarget, atkDebuffMult: skill.atkDebuffMult, debuffTurns: skill.debuffTurns,
    critChance: skill.critChance, critBuffPct: skill.critBuffPct,
    tauntTurns: skill.tauntTurns, hitRate: skill.hitRate, motion: skill.motion, desc: skill.desc,
    // 2026/12/08 追加(アリーナ作り直しC): 相手の技をそのまま再現するため、
    // 多段ヒット・すばやさバフ・状態異常付与も持つ(協力側は未使用項目を無視する)。
    hits: skill.hits, spdBuffMult: skill.spdBuffMult, cleanseSelf: !!skill.cleanseSelf,
    // 2026/12/11 追加(爆発の自傷): 協力でも使用者へ反動を適用するため割合を持つ。
    selfDamagePct: skill.selfDamagePct,
    // 2026/12/14 修正(最後の全点検): 爆発モーションの印がスナップショットに無く、
    // 協力・アリーナで爆発系とくぎの見せ方が通常モーションになっていた
    explosion: !!skill.explosion,
    confuseChance: skill.confuseChance, confuseTurns: skill.confuseTurns,
    angerChance: skill.angerChance, angerTurns: skill.angerTurns,
    glareChance: skill.glareChance, glareTurns: skill.glareTurns,
    poisonChance: skill.poisonChance, poisonTurns: skill.poisonTurns, poisonPct: skill.poisonPct,
    // 2026/12/11 追加(キャラ強さ調整): 新とくぎ・付随効果の項目
    bindTurns: skill.bindTurns, defDebuffMult: skill.defDebuffMult, spdDebuffMult: skill.spdDebuffMult,
    burnChance: skill.burnChance, burnTurns: skill.burnTurns, burnPct: skill.burnPct,
    lifestealPct: skill.lifestealPct, cleanse: skill.cleanse, mpRestore: skill.mpRestore,
    counterTurns: skill.counterTurns, counterMult: skill.counterMult,
    coverTurns: skill.coverTurns, coverMult: skill.coverMult,
    chargeMult: skill.chargeMult, mimic: !!skill.mimic, desperate: !!skill.desperate,
    nutritionGain: skill.nutritionGain,
    ultimateMotion: typeof skill.ultimateMotion === 'string' ? skill.ultimateMotion.slice(0, 32) : undefined,
  };
}

/**
 * 協力・アリーナ共通のFighterスナップショット(2026/12/08 追加)。
 * 数値だけでなく、他クライアントで3Dモデル・技を再現できる見た目情報まで持つ。
 * 旧形式の読み取りは coopNormalizeSnapshot が吸収する。
 */
function buildSharedFighterSnapshot(f: any, owner: string): CoopFighterState {
  const typeName = (f.typeRef && f.typeRef.name) || f.typeName || f.name;
  const speed = 20 + Math.min(15, Math.floor((f.level || 1) / 6));
  const visual = (f.isDrawnAlly && f.typeRef && f.typeRef.drawnVisual) ? f.typeRef.drawnVisual : null;
  return {
    owner,
    name: f.name,
    typeName,
    element: f.element || (f.typeRef && f.typeRef.element) || 'fire',
    level: f.level || 1,
    hp: Math.max(1, Math.round(f.maxHp || f.hp || 1)),
    maxHp: Math.max(1, Math.round(f.maxHp || f.hp || 1)),
    atk: Math.max(1, Math.round(f.atk || 5)),
    mp: Math.max(0, Math.round(f.maxMp || 0)),
    maxMp: Math.max(0, Math.round(f.maxMp || 0)),
    speed,
    spd: speed,
    skill: coopResolveSkill(f),
    isTrainer: !!f.isTrainer,
    appearance: f.appearance,
    gender: f.gender,
    form: f.form,
    formColor: (typeof f.formColor === 'number') ? f.formColor : undefined,
    skin: f.skin,
    evolved: !!f.evolved,
    drawn: visual ? {
      primaryElement: visual.primaryElement || f.element || 'fire',
      secondaryElement: visual.secondaryElement ?? null,
      primaryColor: (typeof visual.primaryColor === 'number') ? visual.primaryColor : 0xcccccc,
      secondaryColor: (typeof visual.secondaryColor === 'number') ? visual.secondaryColor : 0x888888,
      aspect: (typeof visual.aspect === 'number') ? visual.aspect : 1,
      coverage: (typeof visual.coverage === 'number') ? visual.coverage : 0.5,
      spikeCount: (typeof visual.spikeCount === 'number') ? visual.spikeCount : 2,
      // H-3: アリーナ登録の検証(任意文字列20,000文字以内)に収まらない画像は落とす。
      // 落としても色情報からブロブモデルで再現できる。
      imageDataUrl: (typeof visual.imageDataUrl === 'string' && visual.imageDataUrl.length <= 20000) ? visual.imageDataUrl : undefined,
      iconUrl: (typeof visual.iconUrl === 'string' && visual.iconUrl.length <= 20000) ? visual.iconUrl : undefined,
    } : null,
  };
}

function coopFighterSnapshot(f: any, owner: string): CoopFighterState {
  return buildSharedFighterSnapshot(f, owner);
}

/**
 * 受信したスナップショットを正規化する(2026/12/08 追加)。
 * 旧クライアントの形式(見た目情報なし)でも落ちず、既定値で再現できる形にする。
 */
/** H-4: 数値を有限の範囲へ切り捨てる(受信スナップショットの上限検証用) */
function coopClampNum(value: any, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** H-4: 技スナップショットの数値を妥当な上限へ切り捨てる(倍率・確率・回数) */
function coopSanitizeSkill(skill: any): any {
  if (!skill || typeof skill !== 'object') return null;
  const s = coopSkillSnapshot(skill);
  if (!s) return null;
  const clampOpt = (key: string, min: number, max: number): void => {
    if (typeof s[key] === 'number') s[key] = coopClampNum(s[key], min, max, min);
    else if (s[key] !== undefined && s[key] !== null && typeof s[key] !== 'string' && typeof s[key] !== 'boolean') s[key] = undefined;
  };
  clampOpt('dmgMult', 0, 5);
  clampOpt('healPct', 0, 1);
  clampOpt('revivePct', 0, 1);
  clampOpt('critChance', 0, 1);
  clampOpt('critBuffPct', 0, 1);
  clampOpt('hitRate', 0, 1);
  clampOpt('confuseChance', 0, 1);
  clampOpt('angerChance', 0, 1);
  clampOpt('glareChance', 0, 1);
  clampOpt('poisonChance', 0, 1);
  clampOpt('poisonPct', 0, 1);
  clampOpt('selfDamagePct', 0, 0.5);
  clampOpt('spdBuffMult', 0, 3);
  clampOpt('atkBuffMult', 0, 3);
  clampOpt('defBuffMult', 0, 3);
  clampOpt('selfDefBuffMult', 0, 3);
  clampOpt('atkDebuffMult', 0, 2);
  clampOpt('mpCost', 0, 999);
  clampOpt('baseMpCost', 0, 999);
  clampOpt('buffTurns', 0, 10);
  clampOpt('debuffTurns', 0, 10);
  clampOpt('tauntTurns', 0, 10);
  clampOpt('confuseTurns', 0, 10);
  clampOpt('angerTurns', 0, 10);
  clampOpt('glareTurns', 0, 10);
  clampOpt('poisonTurns', 0, 10);
  // 2026/12/11 追加(キャラ強さ調整): 新とくぎ項目の範囲チェック
  clampOpt('bindTurns', 0, 10);
  clampOpt('defDebuffMult', 0, 5);
  clampOpt('spdDebuffMult', 0, 5);
  clampOpt('burnChance', 0, 1);
  clampOpt('burnPct', 0, 1);
  clampOpt('burnTurns', 0, 10);
  clampOpt('lifestealPct', 0, 1);
  clampOpt('mpRestore', 0, 999);
  clampOpt('counterTurns', 0, 10);
  clampOpt('counterMult', 0, 5);
  clampOpt('coverTurns', 0, 10);
  clampOpt('coverMult', 0, 1);
  clampOpt('chargeMult', 0, 5);
  clampOpt('nutritionGain', 0, 3);
  if (s.cleanse !== 'target' && s.cleanse !== 'all') s.cleanse = undefined;
  s.mimic = !!s.mimic;
  s.desperate = !!s.desperate;
  clampOpt('hits', 1, 10);
  if (typeof s.name === 'string') s.name = s.name.slice(0, 64);
  if (typeof s.desc === 'string') s.desc = s.desc.slice(0, 500);
  return s;
}

function coopNormalizeSnapshot(raw: any, owner: string): CoopFighterState {
  const r = (raw && typeof raw === 'object') ? raw : {};
  // H-4: レベル・HP・攻撃・MPはアリーナ登録の検証(validateParty)に準じた上限で切り捨てる
  const level = Math.floor(coopClampNum(r.level, 1, 300, 1));
  const maxHp = Math.round(coopClampNum(Number(r.maxHp) || Number(r.hp), 1, 1000000, 1));
  const maxMp = Math.round(coopClampNum(r.maxMp, 0, 100000, 0));
  const speed = coopClampNum(r.speed, 1, 200, 20 + Math.min(15, Math.floor(level / 6)));
  const drawnRaw = (r.drawn && typeof r.drawn === 'object') ? r.drawn : null;
  const resolvedOwner = String(r.owner || owner || '');
  return {
    owner: resolvedOwner,
    // 2026/12/10 追加(ボット参戦): owner が 'bot:' 始まりのものだけボットとして扱う。
    // ready 受信側では所有者を送信者に固定し直すため、ボット偽装は効かない。
    isBot: resolvedOwner.startsWith('bot:'),
    botName: (typeof r.botName === 'string') ? r.botName.slice(0, 64) : undefined,
    name: String(r.name || r.typeName || 'なかま').slice(0, 64),
    // loop13: 旧名スナップショットを新名へ寄せる
    typeName: (typeof (window as any).resolveMonsterTypeNameAlias === 'function'
      ? (window as any).resolveMonsterTypeNameAlias(String(r.typeName || r.name || '').slice(0, 64))
      : String(r.typeName || r.name || '').slice(0, 64)),
    element: String(r.element || 'fire').slice(0, 32),
    level,
    hp: maxHp,
    maxHp,
    atk: Math.round(coopClampNum(r.atk, 1, 100000, 5)),
    mp: maxMp,
    maxMp,
    speed,
    spd: coopClampNum(r.spd, 1, 200, speed),
    skill: r.skill ? coopSanitizeSkill(r.skill) : null,
    isTrainer: !!r.isTrainer,
    appearance: (typeof r.appearance === 'string') ? r.appearance : undefined,
    gender: (typeof r.gender === 'string') ? r.gender : undefined,
    form: (typeof r.form === 'string') ? r.form : undefined,
    formColor: (typeof r.formColor === 'number' && Number.isFinite(r.formColor)) ? Math.floor(coopClampNum(r.formColor, 0, 0xffffff, 0)) : undefined,
    skin: (typeof r.skin === 'string') ? r.skin : undefined,
    evolved: !!r.evolved,
    drawn: drawnRaw ? {
      primaryElement: String(drawnRaw.primaryElement || r.element || 'fire').slice(0, 32),
      secondaryElement: (typeof drawnRaw.secondaryElement === 'string') ? drawnRaw.secondaryElement.slice(0, 32) : null,
      primaryColor: Math.floor(coopClampNum(drawnRaw.primaryColor, 0, 0xffffff, 0xcccccc)),
      secondaryColor: Math.floor(coopClampNum(drawnRaw.secondaryColor, 0, 0xffffff, 0x888888)),
      // 2026/12/15 修正(セーブ夜間点検): 生成側の範囲へ丸め、画像は安全なPNG
      // data URLだけを受け取る(引用符で img 属性を抜ける経路を塞ぐ)
      aspect: coopClampNum(drawnRaw.aspect, 0.55, 1.8, 1),
      coverage: coopClampNum(drawnRaw.coverage, 0.15, 1, 0.5),
      spikeCount: Math.floor(coopClampNum(drawnRaw.spikeCount, 0, 6, 2)),
      // H-4: 検証上限(任意文字列20,000文字)を超える画像は受け取らない
      imageDataUrl: (typeof drawnRaw.imageDataUrl === 'string' && drawnRaw.imageDataUrl.length <= 20000
        && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(drawnRaw.imageDataUrl)) ? drawnRaw.imageDataUrl : undefined,
      iconUrl: (typeof drawnRaw.iconUrl === 'string' && drawnRaw.iconUrl.length <= 20000
        && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(drawnRaw.iconUrl)) ? drawnRaw.iconUrl : undefined,
    } : null,
  };
}

(window as any).buildSharedFighterSnapshot = buildSharedFighterSnapshot;
(window as any).coopNormalizeSnapshot = coopNormalizeSnapshot;

/**
 * H-3: スナップショット配列の容量ガード。
 * 全体のJSONが上限(既定30KB)を超えたら、お絵かきの画像(imageDataUrl→iconUrl)から
 * 順に落として収める。アリーナ登録(partyJson 32KB以内)で使う想定で、
 * 協力のready送信でも同じガードを通す。
 */
function coopApplySnapshotBudget(snaps: CoopFighterState[], maxBytes = 30000): CoopFighterState[] {
  const sizeOf = (list: CoopFighterState[]): number => {
    const json = JSON.stringify(list);
    return (typeof TextEncoder !== 'undefined') ? new TextEncoder().encode(json).length : json.length;
  };
  if (sizeOf(snaps) <= maxBytes) return snaps;
  const out = snaps.map((s) => ({ ...s, drawn: s.drawn ? { ...s.drawn } : s.drawn }));
  for (const key of ['imageDataUrl', 'iconUrl'] as const) {
    for (const s of out) {
      if (sizeOf(out) <= maxBytes) return out;
      if (s.drawn && s.drawn[key]) s.drawn[key] = undefined;
    }
  }
  return out;
}
(window as any).coopApplySnapshotBudget = coopApplySnapshotBudget;

/**
 * 2026/12/12 ユーザー決定: 協力ボスは1体編成だけにする。
 * パーティ戦のコード(人数上限・ボット・強さ調整・戦闘解決)は将来の
 * 超大型ボス戦のために消さず、このフラグで画面と新規部屋から閉じる。
 * true に戻すと形式選択UIとパーティ戦の新規作成が復活する。
 * 既存のパーティ戦の部屋(旧クライアントのホスト)へ入った場合は、
 * 受け取った形式のまま戦えるよう内部では party を受け付ける
 * (表示文言だけ出さない)。新規の部屋・1人挑戦は常に single。
 */
const COOP_PARTY_FORMAT_ENABLED = false;

/** 新規に作る部屋・1人挑戦の形式。フラグが閉じている間は常に1体編成。 */
function coopNewSessionFormat(requested?: string): 'single' | 'party' {
  if (!COOP_PARTY_FORMAT_ENABLED) return 'single';
  return requested === 'party' ? 'party' : 'single';
}

(window as any).COOP_PARTY_FORMAT_ENABLED = COOP_PARTY_FORMAT_ENABLED;

/**
 * H-4: 1人が連れてこられる人数の上限。1体戦は1体、パーティ戦は
 * 主人公＋仲間(MAX_PARTY)ぶんまで。
 */
function coopMaxFightersPerMember(format: string): number {
  if (format === 'single') return 1;
  const maxParty = (typeof (window as any).MAX_PARTY === 'number') ? (window as any).MAX_PARTY : 3;
  return Math.max(1, maxParty + 1);
}

/**
 * H-4: 受信した ready の fighters を検証する。人数上限で切り捨て、
 * 各スナップショットを正規化(数値上限込み)し、所有者は送信者(from)に固定する。
 */
function coopSanitizeReadyFighters(rawList: any, owner: string, format: string): CoopFighterState[] {
  if (!Array.isArray(rawList)) return [];
  const cap = coopMaxFightersPerMember(format);
  return rawList.slice(0, cap).map((f) => {
    const snap = coopNormalizeSnapshot(f, owner);
    snap.owner = owner;
    // 2026/12/10 追加(ボット参戦): メンバーの ready はボットではない(偽装防止)
    snap.isBot = false;
    snap.botName = undefined;
    return snap;
  });
}

/**
 * H-4: ホストから届いた start の state を検証する。形が壊れていれば null。
 * fighters は部屋のメンバー所有のものだけを人数上限で切り捨てて正規化する。
 */
// 2026/12/16 修正(点検候補1): ホスト発の権威stateは味方・ボット以外が
// 素通しで、弱点属性などが情報バーの innerHTML へ未エスケープで入っていた。
// 悪意あるホストの細工した状態でゲスト側にHTML注入が成立し得るため、
// start / turn_start / turn_result のすべてで同じ検証を通す。
function coopSafeWeakness(state: CoopBattleState): string {
  return COOP_ELEMENTS.includes(state.weakness) ? state.weakness : 'fire';
}

function coopSanitizeAuthorityState(rawState: any, current?: CoopBattleState | null): CoopBattleState | null {
  if (!rawState || typeof rawState !== 'object' || !Array.isArray(rawState.fighters)) return null;
  if (typeof rawState.turn !== 'number' || !Number.isFinite(rawState.turn)) return null;
  if (typeof rawState.bossKey !== 'string' || !rawState.bossKey) return null;
  let state: CoopBattleState;
  try { state = coopCloneState(rawState as CoopBattleState); } catch (err) { return null; }
  const def = coopBossDef(state.bossKey);
  state.turn = Math.floor(coopClampNum(state.turn, 1, 9999, 1));
  state.bossName = (typeof state.bossName === 'string' && state.bossName) ? state.bossName.slice(0, 64) : def.name;
  state.bossMaxHp = Math.round(coopClampNum(state.bossMaxHp, 1, 1000000000, def.hp));
  state.bossHp = Math.round(coopClampNum(state.bossHp, 0, state.bossMaxHp, state.bossMaxHp));
  state.bossAtk = Math.round(coopClampNum(state.bossAtk, 0, 1000000, def.atk));
  state.bossSpeed = coopClampNum(state.bossSpeed, 1, 1000, def.speed);
  state.shieldMax = Math.round(coopClampNum(state.shieldMax, 0, 1000000000, 0));
  state.shield = Math.round(coopClampNum(state.shield, 0, Math.max(state.shieldMax, 0), 0));
  state.shieldRegenTurns = Math.floor(coopClampNum(state.shieldRegenTurns, -1, 99, -1));
  state.shieldRegenCount = Math.floor(coopClampNum(state.shieldRegenCount, 0, 99, 0));
  state.weakness = COOP_ELEMENTS.includes(state.weakness) ? state.weakness : (COOP_ELEMENTS.includes(def.element) ? def.element : 'fire');
  state.weaknessTurnsLeft = Math.floor(coopClampNum(state.weaknessTurnsLeft, 0, 99, 3));
  state.chargeTurns = Math.floor(coopClampNum(state.chargeTurns, -99, 99, -1));
  state.phase2 = !!state.phase2;
  state.focusIdx = Math.floor(coopClampNum(state.focusIdx, -1, 15, -1));
  state.focusTurnsLeft = Math.floor(coopClampNum(state.focusTurnsLeft, 0, 99, 0));
  state.finished = !!state.finished;
  state.victory = !!state.victory;
  const mult = (v: any) => coopClampNum(v, 0, 10, 1);
  const turns = (v: any) => Math.floor(coopClampNum(v, 0, 99, 0));
  state.bossAtkDebuffMult = mult(state.bossAtkDebuffMult);
  state.bossAtkDebuffTurns = turns(state.bossAtkDebuffTurns);
  state.bossDefDebuffMult = mult(state.bossDefDebuffMult);
  state.bossDefDebuffTurns = turns(state.bossDefDebuffTurns);
  state.bossSpdMult = mult(state.bossSpdMult);
  state.bossSpdTurns = turns(state.bossSpdTurns);
  state.bossDotTurns = turns(state.bossDotTurns);
  state.bossDotPct = coopClampNum(state.bossDotPct, 0, 100, 0);
  state.bossDotLabel = (typeof state.bossDotLabel === 'string') ? state.bossDotLabel.slice(0, 32) : undefined;
  state.bossConfuseTurns = turns(state.bossConfuseTurns);
  // 2026/12/16 修正(フロント監査候補1): turn系stateで素通しだった項目を丸める。
  // botOwners が型違い/巨大配列だと情報バー更新が例外・固まりの原因になるため、
  // 現在の状態があればそちらに固定し、無ければ形式・枠上限で切り捨てる。
  state.bossAngerTurns = turns(state.bossAngerTurns);
  state.bossGlareTurns = turns(state.bossGlareTurns);
  const sanitizeLastSkill = (raw: any, nameKey: string): any => {
    if (!raw || typeof raw !== 'object') return null;
    const skill = raw.skill ? coopSanitizeSkill(raw.skill) : null;
    if (!skill) return null;
    return { skill, [nameKey]: String(raw[nameKey] || '').slice(0, 64) };
  };
  state.lastAllySkill = sanitizeLastSkill(state.lastAllySkill, 'fighterName');
  state.lastEnemySkill = sanitizeLastSkill(state.lastEnemySkill, 'enemyName');
  const botSrc: any = (current && Array.isArray(current.botOwners)) ? current : state;
  state.botOwners = coopSanitizeBotOwners(botSrc.botOwners, 0);
  const botNamesRaw2 = (botSrc.botNames && typeof botSrc.botNames === 'object' && !Array.isArray(botSrc.botNames)) ? botSrc.botNames : {};
  state.botNames = {};
  for (const bo of state.botOwners) {
    if (typeof botNamesRaw2[bo] === 'string') state.botNames[bo] = botNamesRaw2[bo].slice(0, 64);
  }
  state.minions = (Array.isArray(state.minions) ? state.minions : []).slice(0, 16).map((m: any) => {
    const src = (m && typeof m === 'object') ? m : {};
    const maxHp = Math.round(coopClampNum(src.maxHp, 1, 1000000000, 1));
    return {
      hp: Math.round(coopClampNum(src.hp, 0, maxHp, maxHp)),
      maxHp,
      atk: Math.round(coopClampNum(src.atk, 0, 1000000, 0)),
      dotTurns: turns(src.dotTurns),
      dotPct: coopClampNum(src.dotPct, 0, 100, 0),
      dotLabel: (typeof src.dotLabel === 'string') ? src.dotLabel.slice(0, 32) : undefined,
      atkDebuffMult: mult(src.atkDebuffMult),
      atkDebuffTurns: turns(src.atkDebuffTurns),
      defDebuffMult: mult(src.defDebuffMult),
      defDebuffTurns: turns(src.defDebuffTurns),
      spdDebuffMult: mult(src.spdDebuffMult),
      spdDebuffTurns: turns(src.spdDebuffTurns),
      boundTurns: turns(src.boundTurns),
      confuseTurns: turns(src.confuseTurns),
      angerTurns: turns(src.angerTurns),
      glareTurns: turns(src.glareTurns),
    };
  });
  state.retiredOwners = (Array.isArray(state.retiredOwners) ? state.retiredOwners : [])
    .filter((o: any) => typeof o === 'string').map((o: string) => o.slice(0, 64)).slice(0, 16);
  // 味方の動的状態も丸める。owner/isBot は現在の状態があればそちらに固定し、
  // ターン途中で持ち主をすり替えられないようにする。
  state.fighters = state.fighters.slice(0, 16).map((f: any, i: number) => {
    const src = (f && typeof f === 'object') ? f : {};
    const cur = current && Array.isArray(current.fighters) ? current.fighters[i] : null;
    const maxHp = Math.round(coopClampNum(src.maxHp, 1, 1000000, 1));
    const maxMp = Math.round(coopClampNum(src.maxMp, 0, 100000, 0));
    const out: any = { ...src };
    out.owner = cur ? cur.owner : String(src.owner || '').slice(0, 64);
    out.isBot = cur ? !!cur.isBot : String(out.owner).startsWith('bot:');
    out.botName = (typeof src.botName === 'string') ? src.botName.slice(0, 64) : undefined;
    out.name = String(src.name || src.typeName || 'なかま').slice(0, 64);
    out.typeName = String(src.typeName || src.name || '').slice(0, 64);
    // loop13: 旧名スナップショットを新名へ寄せる
    if (typeof (window as any).resolveMonsterTypeNameAlias === 'function') {
      const resolvedType = (window as any).resolveMonsterTypeNameAlias(out.typeName);
      if (out.name === out.typeName) out.name = resolvedType;
      out.typeName = resolvedType;
    }
    out.element = COOP_ELEMENTS.includes(src.element) ? src.element : 'fire';
    out.level = Math.floor(coopClampNum(src.level, 1, 300, 1));
    out.maxHp = maxHp;
    out.hp = Math.round(coopClampNum(src.hp, 0, maxHp, maxHp));
    out.maxMp = maxMp;
    out.mp = Math.round(coopClampNum(src.mp, 0, maxMp, maxMp));
    out.atk = Math.round(coopClampNum(src.atk, 1, 100000, 5));
    out.speed = coopClampNum(src.speed, 1, 200, 20);
    out.spd = coopClampNum(src.spd, 1, 200, out.speed);
    out.skill = src.skill ? coopSanitizeSkill(src.skill) : null;
    out.chargingSkill = src.chargingSkill ? coopSanitizeSkill(src.chargingSkill) : null;
    out.chargeTarget = (typeof src.chargeTarget === 'string') ? src.chargeTarget.slice(0, 32) : undefined;
    out.guarding = !!src.guarding;
    out.retired = !!src.retired;
    out.bound = !!src.bound;
    out.counterUsedThisTurn = !!src.counterUsedThisTurn;
    out.thornUsedThisTurn = !!src.thornUsedThisTurn;
    for (const k of ['atkBuffTurns', 'defBuffTurns', 'tauntTurns', 'spdBuffTurns', 'critBuffTurns', 'counterStanceTurns', 'coverTurns', 'boundTurns']) {
      out[k] = turns(src[k]);
    }
    for (const k of ['atkBuffMult', 'defBuffMult', 'spdBuffMult', 'counterMult', 'coverMult']) {
      out[k] = mult(src[k]);
    }
    out.critBuffPct = coopClampNum(src.critBuffPct, 0, 100, 0);
    // 見た目情報も開始時スナップショットと同じ基準で丸める(drawn素通し防止)
    for (const k of ['appearance', 'gender', 'form', 'skin']) {
      out[k] = (typeof src[k] === 'string') ? src[k].slice(0, 64) : undefined;
    }
    out.isTrainer = !!src.isTrainer;
    out.evolved = !!src.evolved;
    out.formColor = (typeof src.formColor === 'number' && Number.isFinite(src.formColor))
      ? Math.floor(coopClampNum(src.formColor, 0, 0xffffff, 0)) : undefined;
    const drawnRaw = (src.drawn && typeof src.drawn === 'object') ? src.drawn : null;
    out.drawn = drawnRaw ? {
      primaryElement: COOP_ELEMENTS.includes(drawnRaw.primaryElement) ? drawnRaw.primaryElement : out.element,
      secondaryElement: COOP_ELEMENTS.includes(drawnRaw.secondaryElement) ? drawnRaw.secondaryElement : null,
      primaryColor: Math.floor(coopClampNum(drawnRaw.primaryColor, 0, 0xffffff, 0xcccccc)),
      secondaryColor: Math.floor(coopClampNum(drawnRaw.secondaryColor, 0, 0xffffff, 0x888888)),
      aspect: coopClampNum(drawnRaw.aspect, 0.55, 1.8, 1),
      coverage: coopClampNum(drawnRaw.coverage, 0.15, 1, 0.5),
      spikeCount: Math.floor(coopClampNum(drawnRaw.spikeCount, 0, 6, 2)),
      imageDataUrl: (typeof drawnRaw.imageDataUrl === 'string' && drawnRaw.imageDataUrl.length <= 20000
        && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(drawnRaw.imageDataUrl)) ? drawnRaw.imageDataUrl : undefined,
      iconUrl: (typeof drawnRaw.iconUrl === 'string' && drawnRaw.iconUrl.length <= 20000
        && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(drawnRaw.iconUrl)) ? drawnRaw.iconUrl : undefined,
    } : null;
    return out as CoopFighterState;
  });
  return state;
}

// ホスト発イベントの検証。text は戦闘ログ(innerHTML)へそのまま渡るため、
// ここで一度だけエスケープする。弱点・数値・参照も既知の範囲へ丸める。
function coopSanitizeEvents(rawEvents: any): CoopEvent[] {
  if (!Array.isArray(rawEvents)) return [];
  const kinds = ['attack', 'skill', 'guard', 'heal', 'buff', 'debuff', 'boss', 'minion', 'info', 'down', 'revive'];
  return rawEvents.slice(0, 200).filter((ev: any) => ev && typeof ev === 'object').map((ev: any) => {
    const out: any = { ...ev };
    out.kind = kinds.includes(ev.kind) ? ev.kind : 'info';
    out.actor = String(ev.actor || '').slice(0, 64);
    out.target = (typeof ev.target === 'string') ? ev.target.slice(0, 64) : undefined;
    out.text = escapeHtml(String(ev.text || '').slice(0, 500));
    if (ev.amount !== undefined) out.amount = Math.round(coopClampNum(ev.amount, -1000000000, 1000000000, 0));
    if (ev.shieldAfter !== undefined) out.shieldAfter = Math.round(coopClampNum(ev.shieldAfter, 0, 1000000000, 0));
    if (ev.weakness !== undefined) out.weakness = COOP_ELEMENTS.includes(ev.weakness) ? ev.weakness : undefined;
    if (ev.element !== undefined) out.element = COOP_ELEMENTS.includes(ev.element) ? ev.element : undefined;
    if (ev.focusIdx !== undefined) out.focusIdx = Math.floor(coopClampNum(ev.focusIdx, -1, 15, -1));
    for (const k of ['actorIndex', 'targetIndex', 'coverIndex', 'coveredIndex']) {
      if (ev[k] !== undefined) out[k] = Math.floor(coopClampNum(ev[k], -1, 15, -1));
    }
    for (const k of ['actorRef', 'targetRef', 'coverRef', 'coveredRef', 'skillName', 'status', 'statusLabel']) {
      if (ev[k] !== undefined) out[k] = (typeof ev[k] === 'string') ? ev[k].slice(0, 64) : undefined;
    }
    // 2026/12/16 修正(フロント監査候補2): 再生側が使う残りの数値・配列も丸める。
    // 型違い/巨大配列で再生が例外・固まりにならないようにする。
    const statuses = ['atkDown', 'defDown', 'spdDown', 'bind', 'confuse', 'anger', 'glare', 'poison', 'burn'];
    if (ev.status !== undefined) out.status = statuses.includes(ev.status) ? ev.status : undefined;
    if (ev.statusTurns !== undefined) out.statusTurns = Math.floor(coopClampNum(ev.statusTurns, 0, 99, 0));
    if (ev.statusMult !== undefined) out.statusMult = coopClampNum(ev.statusMult, 0, 10, 1);
    if (ev.mpCost !== undefined) out.mpCost = Math.round(coopClampNum(ev.mpCost, 0, 9999, 0));
    if (ev.desperateIntensity !== undefined) out.desperateIntensity = coopClampNum(ev.desperateIntensity, 0, 1, 0);
    for (const k of ['crit', 'weak', 'shieldHit', 'shieldRegen', 'cleanse', 'targetDown', 'explosion', 'summon',
      'chargeStart', 'fighterChargeStart', 'chargeRelease', 'counter', 'covered', 'mimic', 'bigAttack',
      'aoe', 'dot', 'phase2', 'enrage', 'whiff', 'selfDamage', 'aoeHit', 'chargeInterrupted']) {
      if (ev[k] !== undefined) out[k] = !!ev[k];
    }
    if (ev.actorKind !== undefined) out.actorKind = ['fighter', 'boss', 'minion'].includes(ev.actorKind) ? ev.actorKind : undefined;
    if (ev.motion !== undefined) out.motion = (typeof ev.motion === 'string') ? ev.motion.slice(0, 64) : undefined;
    if (ev.skillRole !== undefined) out.skillRole = (typeof ev.skillRole === 'string') ? ev.skillRole.slice(0, 32) : undefined;
    out.buffStates = (Array.isArray(ev.buffStates) ? ev.buffStates : []).slice(0, 16)
      .filter((b: any) => b && typeof b === 'object').map((b: any) => ({
        index: Math.floor(coopClampNum(b.index, -1, 15, -1)),
        mp: Math.round(coopClampNum(b.mp, 0, 100000, 0)),
        atkBuffMult: coopClampNum(b.atkBuffMult, 0, 10, 1),
        atkBuffTurns: Math.floor(coopClampNum(b.atkBuffTurns, 0, 99, 0)),
        defBuffMult: coopClampNum(b.defBuffMult, 0, 10, 1),
        defBuffTurns: Math.floor(coopClampNum(b.defBuffTurns, 0, 99, 0)),
        spdBuffMult: coopClampNum(b.spdBuffMult, 0, 10, 1),
        spdBuffTurns: Math.floor(coopClampNum(b.spdBuffTurns, 0, 99, 0)),
        critBuffPct: coopClampNum(b.critBuffPct, 0, 100, 0),
        critBuffTurns: Math.floor(coopClampNum(b.critBuffTurns, 0, 99, 0)),
        tauntTurns: Math.floor(coopClampNum(b.tauntTurns, 0, 99, 0)),
        coverTurns: Math.floor(coopClampNum(b.coverTurns, 0, 99, 0)),
        coverMult: coopClampNum(b.coverMult, 0, 10, 0.7),
        counterStanceTurns: Math.floor(coopClampNum(b.counterStanceTurns, 0, 99, 0)),
        counterMult: coopClampNum(b.counterMult, 0, 10, 0.7),
        bound: !!b.bound,
        boundTurns: Math.floor(coopClampNum(b.boundTurns, 0, 99, 0)),
      }));
    if (!out.buffStates.length) out.buffStates = undefined;
    out.mpRestoreTargets = (Array.isArray(ev.mpRestoreTargets) ? ev.mpRestoreTargets : []).slice(0, 16)
      .filter((t: any) => t && typeof t === 'object').map((t: any) => ({
        index: Math.floor(coopClampNum(t.index, -1, 15, -1)),
        mp: Math.round(coopClampNum(t.mp, 0, 100000, 0)),
        amount: Math.round(coopClampNum(t.amount, 0, 100000, 0)),
      }));
    if (!out.mpRestoreTargets.length) out.mpRestoreTargets = undefined;
    if (ev.minion && typeof ev.minion === 'object') {
      const maxHp = Math.round(coopClampNum(ev.minion.maxHp, 1, 1000000000, 1));
      out.minion = {
        hp: Math.round(coopClampNum(ev.minion.hp, 0, maxHp, maxHp)),
        maxHp,
        atk: Math.round(coopClampNum(ev.minion.atk, 0, 1000000, 0)),
      };
    } else if (ev.minion !== undefined) {
      out.minion = undefined;
    }
    return out as CoopEvent;
  });
}

function coopSanitizeStartState(rawState: any, members: string[], format: string): CoopBattleState | null {
  if (!rawState || typeof rawState !== 'object' || !Array.isArray(rawState.fighters)) return null;
  if (typeof rawState.turn !== 'number' || !Number.isFinite(rawState.turn)) return null;
  if (typeof rawState.bossKey !== 'string' || !rawState.bossKey) return null;
  // 2026/12/10 追加(ボット参戦): ボットのownerは 'bot:' 始まりで、接続メンバー＋ボットで
  // 4人分の枠を超えない範囲だけ受理する(枠を超えたボットとその味方は捨てる)。
  const botOwners = coopSanitizeBotOwners(rawState.botOwners, members.length);
  const botNamesRaw = (rawState.botNames && typeof rawState.botNames === 'object') ? rawState.botNames : {};
  const botNames: Record<string, string> = {};
  for (const bo of botOwners) {
    if (typeof botNamesRaw[bo] === 'string') botNames[bo] = botNamesRaw[bo].slice(0, 64);
  }
  const perMember = new Map<string, number>();
  const fighters: CoopFighterState[] = [];
  for (const f of rawState.fighters) {
    const owner = String((f && f.owner) || '');
    const isBotOwner = botOwners.includes(owner);
    if (!members.includes(owner) && !isBotOwner) continue;
    const count = perMember.get(owner) || 0;
    if (count >= coopMaxFightersPerMember(format)) continue;
    perMember.set(owner, count + 1);
    const snap = coopNormalizeSnapshot(f, owner);
    snap.owner = owner;
    snap.isBot = isBotOwner;
    snap.botName = isBotOwner ? (botNames[owner] || snap.botName) : undefined;
    fighters.push(snap);
  }
  if (!fighters.length) return null;
  const state = coopSanitizeAuthorityState(rawState);
  if (!state) return null;
  // 旧形式の state でも新しいギミック状態が欠けて止まらないように既定値を入れる
  if (typeof state.shieldRegenTurns !== 'number') state.shieldRegenTurns = -1;
  if (typeof state.shieldRegenCount !== 'number') state.shieldRegenCount = 0;
  if (typeof state.focusTurnsLeft !== 'number') state.focusTurnsLeft = 0;
  if (!Array.isArray(state.retiredOwners)) state.retiredOwners = [];
  if (typeof state.bossAtkDebuffTurns !== 'number') state.bossAtkDebuffTurns = 0;
  if (typeof state.bossDefDebuffTurns !== 'number') state.bossDefDebuffTurns = 0;
  if (typeof state.bossSpdTurns !== 'number') state.bossSpdTurns = 0;
  if (typeof state.bossDotTurns !== 'number') state.bossDotTurns = 0;
  if (typeof state.bossConfuseTurns !== 'number') state.bossConfuseTurns = 0;
  if (typeof state.bossAngerTurns !== 'number') state.bossAngerTurns = 0;
  if (typeof state.bossGlareTurns !== 'number') state.bossGlareTurns = 0;
  if (state.lastAllySkill === undefined) state.lastAllySkill = null;
  state.botOwners = botOwners;
  state.botNames = botNames;
  // WS受信上限64KB対策: お絵かき画像で膨らんだ fighters は予算内に収める
  state.fighters = coopApplySnapshotBudget(fighters, 45000);
  return state;
}

// ---- ボット参戦(2026/12/10) ----
// みんなと対戦に登録された編成(自分の登録編成・他プレイヤーの編成)をNPC味方として呼ぶ。
// ボットの行動はホストが決めて既存の協力プロトコル(turn_result)で流すため、
// ゲスト側は通常の味方と同じ再生で足りる。プレイヤー自身の行動選択は手動のまま
// (オートバトル禁止の境界はプレイヤーの選択をAIに委ねないこと。ボットは敵AIと同扱い)。

const COOP_BOT_OWNER_RE = /^bot:[A-Za-z0-9:_-]{1,60}$/;
const COOP_MAX_SLOTS = 4; // 接続メンバー＋ボットの合計枠

interface CoopBotSlot {
  owner: string; // 'bot:mine' | 'bot:<playerId>'
  displayName: string;
  levelTotal: number;
  fighters: CoopFighterState[]; // 正規化済みスナップショット(形式の上限は開始時に適用)
  mine?: boolean;
}

interface CoopBotCandidate {
  key: string; // 'mine' | playerId
  displayName: string;
  levelTotal: number;
  partyJson: any;
  mine: boolean;
}

/** ボットとして受理できるowner一覧(形式・重複・枠上限で切り捨てる) */
function coopSanitizeBotOwners(raw: any, memberCount: number): string[] {
  if (!Array.isArray(raw)) return [];
  const cap = Math.max(0, COOP_MAX_SLOTS - Math.max(0, Math.floor(memberCount) || 0));
  const out: string[] = [];
  for (const v of raw) {
    const owner = String(v || '');
    if (!COOP_BOT_OWNER_RE.test(owner)) continue;
    if (out.includes(owner)) continue;
    out.push(owner);
    if (out.length >= cap) break;
  }
  return out;
}

/** あと何体ボットを呼べるか(接続メンバー＋ボットで4人分まで) */
function coopBotSlotsAvailable(memberCount: number, botCount: number): number {
  return Math.max(0, COOP_MAX_SLOTS - Math.max(0, memberCount) - Math.max(0, botCount));
}

// ---- ボットのレベル帯(2026/12/10 ユーザー決定) ----
// 呼べるボットは、ホストの参加編成のLv合計に近い帯だけに絞る。
// 帯は参加する味方のLv合計どうしで比べる(1体戦は1体ぶん)。
// 自分の登録編成(bot:mine)は帯の対象外で常時呼べる。
// 帯の根拠(scripts/sim-coop-bot-band.mjs): 自分Lv合計88でLv合計260の
// ボットを呼ぶと正面戦略でも勝ててしまい「正面では勝てない水準」が壊れる。
// 帯の上限1.4倍(≈Lv合計123)では正面は勝てず対処で勝てる水準を保つ。
const COOP_BOT_BAND_MIN_RATIO = 0.6;
const COOP_BOT_BAND_MAX_RATIO = 1.4;
const COOP_BOT_BAND_SLACK = 10; // 低レベル帯で帯が狭くなりすぎないための絶対値の余白
const COOP_BOT_BAND_RESCUE_COUNT = 3; // 帯内に候補が無いとき、最も近い候補をこの件数まで許可する

/** ホストの参加編成のLv合計(選択済みならその選択、未選択なら現在の編成) */
function coopOwnLevelTotal(s: CoopSession): number {
  const cap = coopMaxFightersPerMember(s.format);
  const ready = s.readyFighters[s.myId];
  const list = (Array.isArray(ready) && ready.length) ? ready : coopMyFighters();
  return list.slice(0, cap).reduce((sum: number, f: any) => sum + Math.max(0, Math.floor(Number(f && f.level)) || 0), 0);
}

/** ボット候補が参加する味方のLv合計(形式の上限で切り捨てた分) */
function coopBotCandidateLevelTotal(candidate: CoopBotCandidate, format: string): number {
  const cap = coopMaxFightersPerMember(format);
  return coopParseBotParty(candidate.partyJson).slice(0, cap)
    .reduce((sum: number, x: any) => sum + Math.max(0, Math.floor(Number(x && x.level)) || 0), 0);
}

/** 参加中のボットが参加する味方のLv合計 */
function coopBotSlotLevelTotal(bot: CoopBotSlot, format: string): number {
  const cap = coopMaxFightersPerMember(format);
  return bot.fighters.slice(0, cap).reduce((sum: number, f: CoopFighterState) => sum + Math.max(0, f.level || 0), 0);
}

/** 呼べる帯のLv合計範囲(自分のLv合計が取れないときは null=制限なし) */
function coopBotBandRange(ownTotal: number): { min: number; max: number } | null {
  if (!(ownTotal > 0)) return null;
  return {
    min: Math.max(1, Math.floor(ownTotal * COOP_BOT_BAND_MIN_RATIO) - COOP_BOT_BAND_SLACK),
    max: Math.ceil(ownTotal * COOP_BOT_BAND_MAX_RATIO) + COOP_BOT_BAND_SLACK,
  };
}

function coopBotInBand(botTotal: number, ownTotal: number): boolean {
  const range = coopBotBandRange(ownTotal);
  if (!range) return true;
  return botTotal >= range.min && botTotal <= range.max;
}

/**
 * 呼べる候補のキー集合。帯内の候補を許可し、帯内に1件も無ければ
 * 自分のLv合計に最も近い候補(対数距離)を救済として許可する。
 * 自分の登録編成は常に許可する。
 */
function coopBotAllowedKeys(candidates: CoopBotCandidate[], ownTotal: number, format: string): { allowed: Set<string>; rescued: boolean } {
  const allowed = new Set<string>();
  const range = coopBotBandRange(ownTotal);
  if (!range) {
    for (const c of candidates) allowed.add(c.key);
    return { allowed, rescued: false };
  }
  const others = candidates.filter((c) => !c.mine);
  for (const c of others) {
    if (coopBotInBand(coopBotCandidateLevelTotal(c, format), ownTotal)) allowed.add(c.key);
  }
  let rescued = false;
  if (!allowed.size && others.length) {
    rescued = true;
    const byDistance = others.slice().sort((a, b) => {
      const da = Math.abs(Math.log(Math.max(1, coopBotCandidateLevelTotal(a, format)) / ownTotal));
      const db = Math.abs(Math.log(Math.max(1, coopBotCandidateLevelTotal(b, format)) / ownTotal));
      return da - db;
    });
    for (const c of byDistance.slice(0, COOP_BOT_BAND_RESCUE_COUNT)) allowed.add(c.key);
  }
  for (const c of candidates) if (c.mine) allowed.add(c.key);
  return { allowed, rescued };
}

/** 候補を呼べるか(帯+救済)。呼べない理由も返す */
function coopBotCandidateVerdict(
  candidate: CoopBotCandidate,
  ownTotal: number,
  format: string,
  candidates: CoopBotCandidate[] | null,
): { allowed: boolean; reason: string } {
  if (candidate.mine) return { allowed: true, reason: '' };
  const botTotal = coopBotCandidateLevelTotal(candidate, format);
  if (coopBotInBand(botTotal, ownTotal)) return { allowed: true, reason: '' };
  if (candidates && coopBotAllowedKeys(candidates, ownTotal, format).allowed.has(candidate.key)) {
    return { allowed: true, reason: '' };
  }
  const range = coopBotBandRange(ownTotal);
  return {
    allowed: false,
    reason: range
      ? `レベルが離れているため呼べません（あなたのLv合計${ownTotal}に対して${botTotal}）`
      : 'レベルが離れているため呼べません',
  };
}

/**
 * 帯から外れた参加中ボットを外す(ホストのみ)。
 * 自分の編成や形式が変わったとき・開始時に呼ぶ。自分の登録編成は対象外。
 * 救済で許可されたボットは、候補一覧が手元にある間は外さない。
 */
function coopTrimBotsOutOfBand(): boolean {
  const s = coopSession;
  if (!s || !coopIsHost() || s.started) return false;
  const ownTotal = coopOwnLevelTotal(s);
  if (!coopBotBandRange(ownTotal)) return false;
  const allowed = s.botParties ? coopBotAllowedKeys(s.botParties, ownTotal, s.format).allowed : null;
  const kept = s.bots.filter((bot) => {
    if (bot.mine || bot.owner === 'bot:mine') return true;
    if (coopBotInBand(coopBotSlotLevelTotal(bot, s.format), ownTotal)) return true;
    return !!(allowed && allowed.has(bot.owner.replace(/^bot:/, '')));
  });
  if (kept.length === s.bots.length) return false;
  s.bots = kept;
  showToast('レベル帯から外れたボットが部屋から外れました');
  coopBroadcastSettings();
  return true;
}

/** bot-parties API の partyJson(文字列または配列)をスナップショット配列へ */
function coopParseBotParty(partyJson: any): any[] {
  let list: any = partyJson;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch (err) { return []; }
  }
  return Array.isArray(list) ? list : [];
}

/**
 * 登録編成をボットの味方スナップショットへ変換する。
 * 1体戦では編成の先頭1体(代表)、パーティ戦では編成全員(上限まで)が参加する。
 * 強さはスナップショットどおり(数値の上限は coopNormalizeSnapshot が吸収する)。
 */
function coopBotFightersFromParty(partyJson: any, botOwner: string, botName: string, format: string): CoopFighterState[] {
  const rawList = coopParseBotParty(partyJson);
  const cap = coopMaxFightersPerMember(format);
  // 2026/12/13 修正(実機指摘): ボットがみんな同じキャラに見えた。持ち主ごとに
  // 編成の並びをずらして代表を変え、強さも少し下げる(報酬はプレイヤー分のみのまま)。
  let hash = 0;
  for (const ch of botOwner) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const rotated = rawList.length > 1
    ? rawList.slice(hash % rawList.length).concat(rawList.slice(0, hash % rawList.length))
    : rawList;
  return rotated.slice(0, cap).map((raw) => {
    const snap = coopNormalizeSnapshot(raw, botOwner);
    snap.owner = botOwner;
    snap.isBot = true;
    snap.botName = botName;
    snap.maxHp = Math.max(1, Math.round(snap.maxHp * 0.7));
    snap.hp = snap.maxHp;
    snap.atk = Math.max(1, Math.round(snap.atk * 0.7));
    return snap;
  });
}

/** settings で受け取ったボット一覧を検証する(ホスト発のみ受理される前提の防御) */
function coopSanitizeBots(raw: any, memberCount: number): CoopBotSlot[] {
  if (!Array.isArray(raw)) return [];
  const owners = coopSanitizeBotOwners(raw.map((b: any) => b && b.owner), memberCount);
  const out: CoopBotSlot[] = [];
  for (const owner of owners) {
    const src = raw.find((b: any) => b && String(b.owner) === owner);
    if (!src) continue;
    const displayName = String(src.displayName || 'ボット').slice(0, 64);
    const fighters = (Array.isArray(src.fighters) ? src.fighters : [])
      .slice(0, coopMaxFightersPerMember('party'))
      .map((rawF: any) => {
        const snap = coopNormalizeSnapshot(rawF, owner);
        snap.owner = owner;
        snap.isBot = true;
        snap.botName = displayName;
        return snap;
      });
    if (!fighters.length) continue;
    out.push({
      owner,
      displayName,
      levelTotal: Math.max(0, Math.min(100000, Math.floor(Number(src.levelTotal) || fighters.reduce((sum: number, f: CoopFighterState) => sum + (f.level || 0), 0)))),
      fighters: coopApplySnapshotBudget(fighters, 12000),
      mine: owner === 'bot:mine',
    });
  }
  return out;
}

/** bot-parties API の失敗理由をプレイヤー向け文言へ(成功時は null) */
function coopBotPartiesErrorText(status: number): string | null {
  if (status >= 200 && status < 300) return null;
  if (status === 401 || status === 403) return 'みんなと対戦への参加資格がないため、ボットを呼べません。';
  if (status === 404) return 'ボット機能はまだ準備中です。';
  if (status === 429) return 'ボット候補の取得回数の上限に達しました。しばらく待ってね。';
  return 'ボット候補を取得できませんでした（通信エラー）。通常の協力はそのまま遊べます。';
}

/**
 * ボット1体の行動を決める(ホストが解決時に呼ぶ)。
 * 土台はアリーナ敵の行動抽選(performArenaEnemyAction)の役割別確率で、
 * 協力のギミック(大技の予告・しもべ・弱点)への対処とスタンプ反応を足す。
 * stamp はこのターンのコマンド選択中に押された最新のスタンプ(無ければ null)。
 */
function coopBotDecideCommand(
  state: CoopBattleState,
  fighterIdx: number,
  stamp: string | null,
  rand: () => number,
): { action: string; target?: string } {
  const f = state.fighters[fighterIdx]!;
  const skill = f.skill;
  // 2026/12/11 追加(キャラ強さ調整): ため中はためた技を返す(ホストが発動に置き換える)。
  // まねるは記録があるときだけ、発酵のめぐみは協力で使えないので候補にしない。
  if (f.chargingSkill) return { action: 'skill', target: f.chargeTarget || 'boss' };
  const canSkill = !!skill && !skill.nutritionGain && (skill.mimic ? (!!state.lastEnemySkill && f.mp >= ((typeof skillMpCostForLevel === 'function') ? skillMpCostForLevel(state.lastEnemySkill.skill.baseMpCost ?? state.lastEnemySkill.skill.mpCost ?? 0, f.level || 1) : (state.lastEnemySkill.skill.mpCost || 0))) : f.mp >= (skill.mpCost || 0)); // 2026/12/14 修正: まねるは敵の技をまねる仕様に統一済みのため、ボット判定も lastEnemySkill を見る
  const role = skill ? String(skill.role || 'attack') : '';
  const skillElement = skill ? (skill.effectElement || f.element) : f.element;
  const aliveAllies = state.fighters.map((x, i) => ({ x, i })).filter(({ x }) => coopFighterActive(x));
  const hurtAllies = aliveAllies.filter(({ x }) => x.hp < x.maxHp)
    .sort((a, b) => (a.x.hp / a.x.maxHp) - (b.x.hp / b.x.maxHp));
  const fallenAllies = state.fighters.map((x, i) => ({ x, i })).filter(({ x }) => x.hp <= 0 && !x.retired);
  const aliveMinions = state.minions.map((m, i) => ({ m, i })).filter(({ m }) => m.hp > 0)
    .sort((a, b) => a.m.hp - b.m.hp);
  const bigAttackIncoming = state.chargeTurns === 0;
  const healTarget = hurtAllies.length ? `ally${hurtAllies[0]!.i}` : undefined;
  const minionTarget = aliveMinions.length ? `minion${aliveMinions[0]!.i}` : 'boss';
  const attackTarget = (): string => {
    if (!aliveMinions.length) return 'boss';
    // シールドがある間は弱点属性の味方がボスを割る役を優先する
    if (state.shield > 0 && f.element === state.weakness) return 'boss';
    return rand() < 0.7 ? minionTarget : 'boss';
  };
  const skillCmd = (target?: string): { action: string; target?: string } => ({ action: 'skill', target });

  // スタンプ反応(行動に効くものだけ。ありがとう/ごめんは表示のみで反応なし)
  if (stamp === 'ぼうぎょして') return { action: 'guard' };
  if (stamp === '回復たのむ' && canSkill) {
    if (role === 'revive' && fallenAllies.length) return skillCmd();
    if (role === 'heal' && hurtAllies.length) return skillCmd(skill.target === 'single' ? healTarget : undefined);
  }
  if (stamp === 'しもべ優先' && aliveMinions.length) {
    if (canSkill && role === 'attack') return skillCmd(skill.aoe ? 'boss' : minionTarget);
    if (role !== 'heal' && role !== 'revive') return { action: 'attack', target: minionTarget };
  }
  if (stamp === '弱点ついて') {
    if (canSkill && role === 'attack' && skillElement === state.weakness) return skillCmd('boss');
    if (f.element === state.weakness) return { action: 'attack', target: 'boss' };
  }
  const skillBias = stamp === '任せて' ? 0.85 : stamp === 'がんばろう' ? 0.65 : 0.5;

  // 大技が来るターンはぼうぎょで受ける(瀕死の味方への回復・蘇生が先)
  const criticalAlly = hurtAllies.some(({ x }) => x.hp <= x.maxHp * 0.35);
  if (bigAttackIncoming && rand() < 0.7 && !(canSkill && ((role === 'heal' && criticalAlly) || (role === 'revive' && fallenAllies.length)))) {
    return { action: 'guard' };
  }

  if (canSkill) {
    if (role === 'heal') {
      if (hurtAllies.some(({ x }) => x.hp <= x.maxHp * 0.6) && rand() < 0.9) return skillCmd(skill.target === 'single' ? healTarget : undefined);
      if (hurtAllies.some(({ x }) => x.hp <= x.maxHp * 0.85) && rand() < 0.5) return skillCmd(skill.target === 'single' ? healTarget : undefined);
    } else if (role === 'revive') {
      if (fallenAllies.length && rand() < 0.9) return skillCmd();
    } else if (role === 'taunt') {
      if ((f.tauntTurns || 0) <= 0 && rand() < skillBias) return skillCmd();
    } else if (role === 'buff') {
      const alreadyBuffed = (skill.atkBuffMult && (f.atkBuffTurns || 0) > 0)
        || (skill.defBuffMult && (f.defBuffTurns || 0) > 0)
        || (skill.coverTurns && (f.coverTurns || 0) > 0)
        || (skill.counterTurns && (f.counterStanceTurns || 0) > 0);
      if (!alreadyBuffed && rand() < skillBias) return skillCmd(skill.target === 'single' ? `ally${fighterIdx}` : undefined);
    } else if (role === 'debuff') {
      if (rand() < 0.4) return skillCmd('boss');
    } else if (role === 'attack') {
      if (rand() < skillBias) return skillCmd(skill.aoe ? 'boss' : attackTarget());
    }
  }
  return { action: 'attack', target: attackTarget() };
}

/** そのターンのボット全員の行動を決める(ホストの解決時に呼ぶ) */
function coopBotCommandsForTurn(
  state: CoopBattleState,
  stamp: string | null,
  rand: () => number,
): Record<number, { action: string; target?: string }> {
  const commands: Record<number, { action: string; target?: string }> = {};
  state.fighters.forEach((f, i) => {
    if (f.isBot && coopFighterActive(f)) commands[i] = coopBotDecideCommand(state, i, stamp, rand);
  });
  return commands;
}

/** このターンのコマンド選択中に押されたスタンプ(無ければ null) */
function coopCurrentStamp(s: CoopSession): string | null {
  if (!s.lastStamp || !s.state) return null;
  return s.lastStamp.turn === s.state.turn ? s.lastStamp.stamp : null;
}

/** スタンプをボット反応用に控える(ホストのみ・メンバーのスタンプだけ) */
function coopRecordStamp(from: string, stamp: string): void {
  const s = coopSession;
  if (!s || !s.started || !s.state || s.state.finished) return;
  if (!coopIsHost()) return;
  if (s.members.length && !s.members.includes(from)) return;
  if (!COOP_STAMPS.includes(stamp)) return;
  s.lastStamp = { stamp, turn: s.state.turn };
}

/** ボット候補を取得する(ホストのみ。失敗しても通常の協力はそのまま遊べる) */
async function coopFetchBotParties(): Promise<void> {
  const s = coopSession;
  if (!s || s.botPartiesLoading) return;
  s.botPartiesLoading = true;
  s.botPartiesError = '';
  coopRenderLobby();
  let status = 0;
  let body: any = null;
  try {
    const cs = (window as any).CloudSave;
    if (!cs || typeof cs.api !== 'function') throw new Error('no cloud');
    const result = await cs.api('GET', '/api/v1/arena/bot-parties', undefined, cs.deviceId());
    status = (result && typeof result.status === 'number') ? result.status : 0;
    body = result ? result.body : null;
  } catch (err) {
    status = 0;
  }
  if (coopSession !== s) return;
  s.botPartiesLoading = false;
  const errorText = coopBotPartiesErrorText(status);
  if (errorText || !body || typeof body !== 'object') {
    s.botParties = null;
    s.botPartiesError = errorText || 'ボット候補を取得できませんでした（通信エラー）。通常の協力はそのまま遊べます。';
  } else {
    const candidates: CoopBotCandidate[] = [];
    const myParty = coopParseBotParty(body.myPartyJson);
    if (myParty.length) {
      candidates.push({
        key: 'mine', displayName: '自分の登録編成', mine: true, partyJson: body.myPartyJson,
        levelTotal: myParty.reduce((sum: number, x: any) => sum + (Math.floor(Number(x && x.level)) || 0), 0),
      });
    }
    for (const c of Array.isArray(body.candidates) ? body.candidates : []) {
      if (!c || typeof c !== 'object') continue;
      const party = coopParseBotParty(c.partyJson);
      if (!party.length) continue;
      candidates.push({
        key: String(c.playerId || '').slice(0, 60),
        displayName: String(c.displayName || 'なまえのないプレイヤー').slice(0, 64),
        levelTotal: Math.max(0, Math.floor(Number(c.levelTotal) || party.reduce((sum: number, x: any) => sum + (Math.floor(Number(x && x.level)) || 0), 0))),
        partyJson: c.partyJson,
        mine: false,
      });
    }
    s.botParties = candidates;
    s.botPartiesError = candidates.length ? '' : '呼べるボットがいません。みんなと対戦に編成を登録すると、自分の編成も呼べます。';
  }
  if (!s.started) coopRenderLobby();
}

/** ボットを部屋に呼ぶ(ホストのみ)。枠・重複・編成の空チェック付き */
function coopAddBot(candidate: CoopBotCandidate): void {
  const s = coopSession;
  if (!s || !coopIsHost() || s.started) return;
  const owner = candidate.mine ? 'bot:mine' : `bot:${candidate.key}`;
  if (!COOP_BOT_OWNER_RE.test(owner)) { showToast('この編成は呼べません'); return; }
  if (s.bots.some((b) => b.owner === owner)) { showToast('そのボットはもう参加しています'); return; }
  if (coopBotSlotsAvailable(s.members.length, s.bots.length) <= 0) {
    showToast('人数上限（4人分）に達しています');
    return;
  }
  // 2026/12/10 追加(レベル帯): 自分の編成のLv合計に近いボットだけ呼べる
  const verdict = coopBotCandidateVerdict(candidate, coopOwnLevelTotal(s), s.format, s.botParties);
  if (!verdict.allowed) { showToast(verdict.reason); return; }
  const fighters = coopBotFightersFromParty(candidate.partyJson, owner, candidate.displayName, 'party');
  if (!fighters.length) { showToast('この編成には参加できるキャラがいません'); return; }
  s.bots.push({
    owner,
    displayName: candidate.displayName,
    levelTotal: candidate.levelTotal,
    fighters: coopApplySnapshotBudget(fighters, 12000),
    mine: candidate.mine,
  });
  s.displayNames[owner] = candidate.displayName;
  coopBroadcastSettings();
  coopRenderLobby();
}

/** ボットを部屋から外す(ホストのみ) */
function coopRemoveBot(owner: string): void {
  const s = coopSession;
  if (!s || !coopIsHost() || s.started) return;
  s.bots = s.bots.filter((b) => b.owner !== owner);
  coopBroadcastSettings();
  coopRenderLobby();
}

/** メンバー増加で枠を超えたボットを後ろから外す(ホストのみ) */
function coopTrimBotsToSlots(): boolean {
  const s = coopSession;
  if (!s || !coopIsHost()) return false;
  let trimmed = false;
  // 2026/12/24 修正(周N): coopBotSlotsAvailable は0で止まるため <0 は
  // 永遠に成立せず、人が増えてもボットが外れなかった(ホスト5体・ゲストは
  // 枠外ボットを捨てるため人数がずれ、結果が受け付けられず止まる)。
  while (s.members.length + s.bots.length > COOP_MAX_SLOTS && s.bots.length) {
    s.bots.pop();
    trimmed = true;
  }
  if (trimmed) {
    showToast('人数上限のため、ボットが部屋から外れました');
    coopBroadcastSettings();
  }
  return trimmed;
}

// ---- 通常戦闘画面への統合(2026/12/08) ----
// 協力戦闘は通常戦闘の3D画面・コマンドUI・演出部品で戦う。
// 数値の正はホストの coopResolveTurn のまま。ここでは表示用の
// Fighter/BattleEnemy をスナップショットと権威stateから組み立てるだけ。

function coopCloneState(state: CoopBattleState): CoopBattleState {
  return JSON.parse(JSON.stringify(state));
}

function coopFallbackBuild(colorHex: number): () => any {
  return () => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), coopMat(colorHex, 0.7));
    body.position.y = 0.55; // 2026/12/24 横展開: 球底が0.10浮いていた(半径0.55)
    body.castShadow = true;
    g.add(body);
    coopAddEyes(g, 0.65, 0.18, 0.45, false);
    return g;
  };
}

const COOP_ELEMENT_COLORS: Record<string, number> = {
  fire: 0xe8541c, water: 0x3a9ad9, nature: 0x5aa843, dark: 0x6a4a8a, light: 0xf2c14e,
};

/** スナップショットから表示用Fighterを作る(実パーティには触れない) */
function coopBuildBattleFighter(snap: CoopFighterState, index: number): any {
  const fighter: any = {
    name: snap.name,
    typeName: snap.typeName,
    element: snap.element,
    level: snap.level,
    exp: 0,
    hp: snap.hp,
    maxHp: snap.maxHp,
    atk: snap.atk,
    mp: snap.mp,
    maxMp: snap.maxMp,
    spd: snap.spd ?? snap.speed,
    evolved: !!snap.evolved,
    isTrainer: !!snap.isTrainer,
    appearance: snap.appearance,
    gender: snap.gender,
    form: snap.form,
    formColor: snap.formColor,
    skin: snap.skin,
    skillProfile: snap.skill || undefined,
    equips: { '頭': null, '服': null, '足': null },
    coopIndex: index,
    coopOwner: snap.owner,
    isCoopFighter: true,
    // 2026/12/10 追加(ボット参戦): 味方カードに「ボット」印を出すための控え
    coopBot: !!snap.isBot,
    coopBotName: snap.botName,
  };
  if (snap.isTrainer) {
    // 主人公は buildHeroModel(fighter) が appearance/gender/form/skin で再現する
    fighter.typeRef = null;
    return fighter;
  }
  if (snap.drawn) {
    const visual = snap.drawn;
    if (typeof (window as any).preloadDrawnAllyArt === 'function') {
      try { (window as any).preloadDrawnAllyArt(visual); } catch (err) { /* 見た目だけなので失敗しても続ける */ }
    }
    fighter.isDrawnAlly = true;
    fighter.color = visual.primaryColor;
    fighter.typeRef = {
      name: snap.typeName || snap.name,
      evolvedName: snap.typeName || snap.name,
      color: visual.primaryColor,
      element: visual.primaryElement,
      drawnVisual: visual,
      skillProfile: snap.skill || undefined,
      build: (typeof (window as any).buildDrawnAllyModel === 'function')
        ? () => (window as any).buildDrawnAllyModel(visual)
        : coopFallbackBuild(visual.primaryColor),
    };
    return fighter;
  }
  const types: any[] = (window as any).ENEMY_TYPES || [];
  const type = types.find((t) => t.name === snap.typeName)
    || types.find((t) => t.evolvedName === snap.typeName)
    || COOP_MINI_TYPES[snap.typeName]
    || null;
  if (type) {
    fighter.typeRef = type;
    fighter.color = type.color;
  } else {
    // 本当に不明な種族だけ、名前と属性色の簡易モデルで出す(別モンスターに化けさせない)
    fighter.typeRef = {
      name: snap.typeName || snap.name,
      evolvedName: snap.typeName || snap.name,
      color: COOP_ELEMENT_COLORS[snap.element] ?? 0xcccccc,
      element: snap.element,
      skillProfile: snap.skill || undefined,
      build: coopFallbackBuild(COOP_ELEMENT_COLORS[snap.element] ?? 0xcccccc),
    };
    fighter.color = fighter.typeRef.color;
  }
  return fighter;
}

const COOP_BGM_KEYS: Record<string, string> = {
  easy: 'boss1', normal: 'boss3', hard: 'boss5', strongest: 'finalBattle',
};

/** 権威stateのボス状態を表示用敵へ映す(頭上アイコン・バッジ用。数値判定は権威側のまま) */
function coopApplyBossStatusToDisplay(enemy: any, state: CoopBattleState): void {
  enemy.atkDebuffMult = state.bossAtkDebuffMult ?? 1;
  enemy.atkDebuffTurns = state.bossAtkDebuffTurns ?? 0;
  // 防御低下は「受けるダメージ倍率>1」として defBuff 側へ映す(通常戦闘の表示定義)
  enemy.defBuffMult = state.bossDefDebuffMult ?? 1;
  enemy.defBuffTurns = state.bossDefDebuffTurns ?? 0;
  enemy.spdBuffMult = state.bossSpdMult ?? 1;
  enemy.spdBuffTurns = state.bossSpdTurns ?? 0;
  enemy.dotTurns = state.bossDotTurns ?? 0;
  enemy.dotLabel = state.bossDotLabel || 'どく';
  enemy.confuseTurns = state.bossConfuseTurns ?? 0;
  enemy.angerTurns = state.bossAngerTurns ?? 0;
  enemy.glareTurns = state.bossGlareTurns ?? 0;
  enemy.bound = false; // ボスの足止めは大技遅延の表現なので通常の bound 表示にしない
}
if (typeof window !== 'undefined') (window as any).coopApplyBossStatusToDisplay = coopApplyBossStatusToDisplay;

/** 権威stateのしもべ状態を表示用敵へ映す */
function coopApplyMinionStatusToDisplay(enemy: any, minion: any): void {
  enemy.atkDebuffMult = minion.atkDebuffMult ?? 1;
  enemy.atkDebuffTurns = minion.atkDebuffTurns ?? 0;
  enemy.defBuffMult = minion.defDebuffMult ?? 1;
  enemy.defBuffTurns = minion.defDebuffTurns ?? 0;
  enemy.spdBuffMult = minion.spdDebuffMult ?? 1;
  enemy.spdBuffTurns = minion.spdDebuffTurns ?? 0;
  enemy.dotTurns = minion.dotTurns ?? 0;
  enemy.dotLabel = minion.dotLabel || 'どく';
  enemy.confuseTurns = minion.confuseTurns ?? 0;
  enemy.angerTurns = minion.angerTurns ?? 0;
  enemy.glareTurns = minion.glareTurns ?? 0;
  enemy.boundTurns = minion.boundTurns ?? 0;
  enemy.bound = (minion.boundTurns ?? 0) > 0;
}
if (typeof window !== 'undefined') (window as any).coopApplyMinionStatusToDisplay = coopApplyMinionStatusToDisplay;

/** COOP_BOSSES の build を使う通常戦闘用のボス敵を作る */
function coopBuildBossEnemy(state: CoopBattleState): any {
  const def = coopBossDef(state.bossKey);
  const type: any = {
    name: def.name,
    baseHp: state.bossMaxHp,
    atk: state.bossAtk,
    element: def.element,
    color: COOP_ELEMENT_COLORS[def.element] ?? 0xcccccc,
    build: def.build,
    uncatchable: true,
    fleeResistance: 1,
    moveName: '大技',
    summonMoveName: 'しもべを よぶ',
    isCoopBossType: true,
  };
  const enemy: any = {
    type,
    hp: state.bossHp,
    maxHp: state.bossMaxHp,
    alive: true,
    isBoss: true,
    isCoopBattle: true,
    isCoopBoss: true,
    coopBgmKey: COOP_BGM_KEYS[def.key] || 'boss1',
    rewardExpMult: 0,
    rewardCoinMult: 0,
    atkDebuffMult: 1,
    atkDebuffTurns: 0,
    bound: false,
    mesh: null,
  };
  coopApplyBossStatusToDisplay(enemy, state);
  enemy.coopParty = [enemy];
  return enemy;
}

/**
 * 2026/12/15 修正(第3周): ボス・しもべの状態(おこり/にらみ/こんらん/
 * 継続ダメージ/攻防速デバフ/足止め)を表示用敵へ同期する。
 * 以前はHPだけ同期され、状態バッジ・頭上アイコンに出なかった。
 * defDebuffMult は「受けるダメージ倍率」なので表示側 defBuffMult へ、
 * spdDebuffMult は spdBuffMult へ写す(バッジ側が向きを判定する)。
 */
function coopSyncEnemyStatus(enemy: any, src: any): void {
  if (!enemy || !src) return;
  enemy.atkDebuffMult = src.atkDebuffMult ?? 1;
  enemy.atkDebuffTurns = src.atkDebuffTurns ?? 0;
  enemy.defBuffMult = src.defDebuffMult ?? 1;
  enemy.defBuffTurns = src.defDebuffTurns ?? 0;
  enemy.spdBuffMult = src.spdDebuffMult ?? 1;
  enemy.spdBuffTurns = src.spdDebuffTurns ?? 0;
  enemy.confuseTurns = src.confuseTurns ?? 0;
  enemy.angerTurns = src.angerTurns ?? 0;
  enemy.angerAtkMult = 1.3;
  enemy.glareTurns = src.glareTurns ?? 0;
  enemy.dotTurns = src.dotTurns ?? 0;
  enemy.dotPctPerTurn = src.dotPct ?? 0;
  enemy.dotLabel = src.dotLabel;
  enemy.boundTurns = src.boundTurns ?? 0;
  enemy.bound = (src.boundTurns ?? 0) > 0;
}

/** しもべの通常戦闘用敵を作る(ボスの縮小モデル) */
function coopBuildMinionEnemy(state: CoopBattleState, minion: { hp: number; maxHp: number; atk: number }, index: number): any {
  // 状態は戻り値へ coopSyncEnemyStatus で写す(下の return 直前)
  const def = coopBossDef(state.bossKey);
  const type: any = {
    name: def.minionName || 'しもべ',
    baseHp: minion.maxHp,
    atk: minion.atk,
    element: def.element,
    color: COOP_ELEMENT_COLORS[def.element] ?? 0xcccccc,
    build: () => { const g = def.build(); g.scale.set(0.55, 0.55, 0.55); return wrapModelRootScale(g); }, // loop10: しもべがボスより大きくならないよう倍率を内側へ
    uncatchable: true,
    fleeResistance: 1,
    moveName: 'しもべアタック',
    isCoopMinionType: true,
  };
  const enemy: any = {
    type,
    hp: minion.hp,
    maxHp: minion.maxHp,
    alive: true,
    isBoss: false,
    isCoopBattle: true,
    isCoopMinion: true,
    coopMinionIndex: index,
    rewardExpMult: 0,
    rewardCoinMult: 0,
    atkDebuffMult: 1,
    atkDebuffTurns: 0,
    bound: false,
    mesh: null,
  };
  coopApplyMinionStatusToDisplay(enemy, minion);
  return enemy;
}

function coopBattleStateNow(): any {
  return (window as any).battleState || null;
}

function coopFighterAt(index: number | undefined): any {
  if (!coopSession || !coopSession.battleFighters || index === undefined) return null;
  return coopSession.battleFighters[index] || null;
}

function coopEnemyForRef(ref: string | undefined): any {
  const s = coopSession;
  if (!s || !ref) return null;
  if (ref === 'boss') return s.bossEnemy;
  if (ref.startsWith('minion')) {
    const idx = Number(ref.slice('minion'.length));
    // loop22: 撃破したしもべを表示配列から除くと後ろが詰まるため、
    // 配列位置ではなく生成側番号(coopMinionIndex)で引く。位置で引くと
    // 後続の攻撃・デバフ・継続ダメージ・しもべ行動が別の個体(や、居なければ
    // ボス)へ再生されていた。
    return s.minionEnemies.find((m: any) => m && m.coopMinionIndex === idx) || null;
  }
  return null;
}

/** モデル再生成後に構え盾・ため光を新しいモデルへ結び直す */
function coopRefreshStanceGlows(): void {
  const s = coopSession;
  const w = window as any;
  if (!s || !s.battleFighters) return;
  s.battleFighters.forEach((f) => {
    const model = (typeof w.findModelFor === 'function') ? w.findModelFor(f) : null;
    if (!model) return;
    if ((f as any).coopRetired) { // リタイア者は本体が消えているため光だけ浮かせない
      if (typeof w.setStanceGlow === 'function') w.setStanceGlow(model, null, f, -1);
      if (typeof w.setChargeGlow === 'function') w.setChargeGlow(model, false);
      return;
    }
    if (typeof w.setStanceGlow === 'function') {
      // loop20: 気絶中は盾を付け直さない(復活で戻る。残りターンは不変)
      const kind = f.hp <= 0 ? null : (f.coverTurns || 0) > 0 ? 'cover' : (f.counterStanceTurns || 0) > 0 ? 'counter' : null;
      w.setStanceGlow(model, kind, f, -1);
    }
    if (typeof w.setChargeGlow === 'function') {
      if (f.chargingSkill) {
        w.setChargeGlow(model, true, (f.chargingSkill && f.chargingSkill.element) || f.element || null);
        if (model.userData.chargeGlow) model.userData.chargeGlow.entity = f;
      } else {
        w.setChargeGlow(model, false);
      }
    }
  });
}

/** 2026/12/16 追加(loop15): ための表示(バッジ+光)を消す。中断・down・発動で使う */
function coopClearChargeDisplay(fighter: any): void {
  if (!fighter) return;
  const w = window as any;
  fighter.chargingSkill = null;
  fighter.coopChargeTarget = undefined;
  const model = (typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
  if (model && typeof w.setChargeGlow === 'function') w.setChargeGlow(model, false);
  if (typeof w.updateAllyHpList === 'function') w.updateAllyHpList();
}

/** 権威stateで表示(HP/MP/状態/しもべ)を同期する。再生の最後とターン開始で呼ぶ */
function coopSyncFromAuthority(state: CoopBattleState): void {
  const s = coopSession;
  if (!s || !s.battleFighters || !s.bossEnemy) return;
  s.displayState = coopCloneState(state);
  state.fighters.forEach((sf, i) => {
    const f = s.battleFighters![i];
    if (!f) return;
    f.hp = sf.hp;
    f.maxHp = sf.maxHp;
    f.mp = sf.mp;
    f.maxMp = sf.maxMp;
    f.atk = sf.atk;
    f.defending = false;
    f.bound = !!sf.bound;
    f.atkBuffMult = sf.atkBuffMult ?? 1;
    f.atkBuffTurns = sf.atkBuffTurns ?? 0;
    f.defBuffMult = sf.defBuffMult ?? 1;
    f.defBuffTurns = sf.defBuffTurns ?? 0;
    f.tauntTurns = sf.tauntTurns ?? 0;
    f.spdBuffMult = sf.spdBuffMult ?? 1;
    f.spdBuffTurns = sf.spdBuffTurns ?? 0;
    f.critBuffPct = sf.critBuffPct ?? 0;
    f.critBuffTurns = sf.critBuffTurns ?? 0;
    f.counterStanceTurns = sf.counterStanceTurns ?? 0;
    f.counterMult = sf.counterMult ?? 0.7;
    f.coverTurns = sf.coverTurns ?? 0;
    f.coverMult = sf.coverMult ?? 0.7;
    f.chargingSkill = sf.chargingSkill || null;
    f.coopChargeTarget = sf.chargeTarget;
    f.boundTurns = sf.boundTurns ?? 0;
    f.coopRetired = !!sf.retired || s.retiredOwners.has(sf.owner);
    f.coopBot = !!sf.isBot;
    f.coopBotName = sf.botName;
  });
  s.bossEnemy.hp = state.bossHp;
  s.bossEnemy.maxHp = state.bossMaxHp;
  s.bossEnemy.type.atk = state.bossAtk;
  coopApplyBossStatusToDisplay(s.bossEnemy, state); // 状態異常の持続表示を同期する
  // loop10: しもべだけ同期のたびに新規オブジェクトになり、再配置の
  // 持ち主同一性による引き継ぎ(反応・対象ブレンド・進行中モーション)が
  // 外れていた。生存しもべの並びは権威側と表示側で一致するため、
  // 順序対応で旧オブジェクトを再利用し中身だけ上書きする。
  const prevMinionEnemies = s.minionEnemies || [];
  s.minionEnemies = state.minions.map((m, i) => {
    const fresh = coopBuildMinionEnemy(state, m, i);
    const prev = prevMinionEnemies[i];
    if (!prev) return fresh;
    Object.keys(prev).forEach((k) => { if (!(k in fresh)) delete prev[k]; });
    Object.assign(prev, fresh);
    return prev;
  });
  const bs = coopBattleStateNow();
  if (bs) {
    // 2026/12/11 追加(キャラ強さ調整): まねるのパネル表示用にホストの記録を映す
    bs.lastAllySkill = state.lastAllySkill || null;
    // 2026/12/16 修正(第5周): まねる表示もホスト記録へ同期する
    bs.lastEnemySkill = (state as any).lastEnemySkill || null;
    bs.enemies = [s.bossEnemy, ...s.minionEnemies];
    if (bs.targetIdx >= bs.enemies.length) bs.targetIdx = 0;
    if (typeof (window as any).placeBattleModels === 'function') (window as any).placeBattleModels();
  }
  coopRefreshBattleHud();
  coopApplyDownVisuals();
  coopApplyRetiredVisuals();
  coopRefreshStanceGlows();
}

/** 2026/12/09 追加(戦闘リタイア): 離脱した味方のモデルを隠す(placeBattleModels の直後に呼ぶ) */
function coopApplyRetiredVisuals(): void {
  const s = coopSession;
  if (!s || !s.battleFighters) return;
  s.battleFighters.forEach((f) => {
    if (!f.coopRetired) return;
    const model = (typeof (window as any).findModelFor === 'function') ? (window as any).findModelFor(f) : null;
    if (model) model.visible = false;
  });
}

function coopRefreshBattleHud(): void {
  if (typeof (window as any).updateHpBar === 'function') (window as any).updateHpBar();
  if (typeof (window as any).updateEnemyTargetRow === 'function') (window as any).updateEnemyTargetRow();
  if (typeof (window as any).updateAllyHpList === 'function') (window as any).updateAllyHpList();
  coopUpdateInfoBar();
}

/** 戦闘不能の味方モデルを倒れた見た目にする(placeBattleModels の直後に呼ぶ) */
function coopApplyDownVisuals(): void {
  const s = coopSession;
  if (!s || !s.battleFighters) return;
  s.battleFighters.forEach((f) => {
    if (f.hp > 0) return;
    const model = (typeof (window as any).findModelFor === 'function') ? (window as any).findModelFor(f) : null;
    if (model && typeof (window as any).triggerFaintEffect === 'function') (window as any).triggerFaintEffect(model);
  });
}

/** 協力戦闘画面へ入る(start/turn_start の入口) */
function coopEnterBattleScreen(): void {
  const s = coopSession;
  if (!s || !s.state) return;
  // 2026/12/09 追加(戦闘リタイア): 前の戦闘のリタイア状態を持ち越さない
  if (typeof (window as any).resetBattleRetireState === 'function') (window as any).resetBattleRetireState();
  // 2026/12/16 修正(loop6): セッション側の離脱控えも新しい戦闘では空にする
  // (残ると再戦で最初から離脱扱いになり、報酬・提出待ち判定に持ち越された)。
  // 戦闘中・再生中の保持はこの入口を通らないため従来どおり。
  s.retiredOwners = new Set();
  const state = s.state;
  state.retiredOwners = [];
  state.fighters.forEach((f) => { f.retired = false; });
  s.battleFighters = state.fighters.map((snap, i) => coopBuildBattleFighter(coopNormalizeSnapshot(snap, snap.owner), i));
  (window as any).coopBattleFighters = s.battleFighters;
  (window as any).coopBattleActive = true;
  s.bossEnemy = coopBuildBossEnemy(state);
  s.minionEnemies = [];
  s.displayState = coopCloneState(state);
  s.playing = false;
  s.needsRoundStart = false;
  s.pendingTurnStart = null;
  s.rewardsGranted = false;
  s.finishHandled = false;
  s.exiting = false;
  // 2026/12/25 修正(周AH): 前の戦闘の提出済み・コマンド・スタンプ・結果ターンを
  // 再戦へ持ち越さない(開始直後の情報バーが全員「選択済み」に見え、ターン1の
  // スタンプがボット反応へ再利用され、ホストの結果ターン判定も古い値だった)。
  s.myCommands = {};
  s.collectedCommands = {};
  s.submittedOwners = new Set();
  s.submittedOwnersAll = new Set();
  s.lastStamp = null;
  s.lastResultTurn = 0;
  s.readyAfterFinish = new Set();
  s.hasFinishedBattle = false;
  // 2026/12/25 修正(周BJ): 新しい戦闘では前戦の切断控えを持ち越さない
  // (開始経路の切断ガードと二重。残ると再戦の再生・結果が止まる)。
  s.disconnected = false;
  s.aborted = false;
  s.disconnectCode = 0;
  if (coopEl) coopEl.hidden = true;
  const islandEl = document.getElementById('island-overlay');
  if (islandEl) islandEl.style.display = 'none';
  coopShowBattleChrome();
  coopUpdateInfoBar();
  if (typeof (window as any).startBattle === 'function') (window as any).startBattle(s.bossEnemy);
}

/** 戦闘画面を閉じて協力の表示用状態を必ず戻す */
function coopExitBattleScreen(): void {
  const s = coopSession;
  if (s) s.exiting = true;
  // 2026/12/25 修正(周AH): リタイア等で画面を閉じても制限時間タイマーが残り、
  // ロビー復帰後や離脱直後に古いターン解決が走る余地があった。閉じたら止める。
  if (s && s.timer !== null) { window.clearInterval(s.timer); s.timer = null; }
  (window as any).coopBattleExiting = true;
  coopHideBattleChrome();
  if (typeof (window as any).endBattle === 'function' && coopBattleStateNow()) {
    (window as any).endBattle();
  }
  (window as any).coopBattleExiting = false;
  (window as any).coopBattleFighters = undefined;
  (window as any).coopBattleActive = false;
  if (s) {
    s.battleFighters = null;
    s.bossEnemy = null;
    s.minionEnemies = [];
    s.displayState = null;
    s.playing = false;
  }
}

// ---- 部屋・ロビー・戦闘UI ----

interface CoopSession {
  ws: WebSocket | null;
  code: string;
  myId: string;
  hostId: string;
  members: string[];
  format: 'single' | 'party';
  difficulty: string;
  readyFighters: Record<string, CoopFighterState[]>;
  readyAvailable: Record<string, number>; // 各メンバーが持っているキャラ数(担当より少ない場合の判定用)
  selectedFighterIdx: number[]; // 自分が選んだ参加キャラ(coopMyFighters の添字)
  displayNames: Record<string, string>;
  state: CoopBattleState | null;
  myCommands: Record<number, { action: string; target?: string }>;
  collectedCommands: Record<number, { action: string; target?: string }>;
  submittedOwners: Set<string>;
  timer: number | null;
  // H-8: WSテキストpingのタイマー(接続中25秒ごと)
  pingTimer: number | null;
  deadline: number;
  solo: boolean;
  started: boolean;
  // 2026/12/08 追加(協力戦闘統合): 通常戦闘画面の表示用状態
  battleFighters: any[] | null;
  bossEnemy: any | null;
  minionEnemies: any[];
  displayState: CoopBattleState | null;
  // loop22: 再生中の召喚しもべへ付ける生成側番号(ターン開始時の体数から連番)。
  // 撃破で表示配列が詰まっても、イベントの minionN と個体の対応を保つため。
  replayNextMinionIndex?: number;
  playing: boolean;
  needsRoundStart: boolean;
  pendingTurnStart: CoopBattleState | null;
  rewardsGranted: boolean;
  // 2026/12/15 追加(第3周): 終了処理を一度だけ走らせる印(旧セッションには無い)
  finishHandled?: boolean;
  exiting: boolean;
  submittedOwnersAll: Set<string>;
  // H-4: 受理済みの turn_result のターン(重複・古い結果の再生を防ぐ)
  lastResultTurn: number;
  // 2026/12/09 追加(戦闘リタイア): 離脱が確定したownerの控え。再生中のstate差し替えでも消えないよう
  // セッション側にも持ち、権威stateへ合流させる
  retiredOwners: Set<string>;
  // H-7: 接続切断の状態。aborted は戦闘を異常終了として扱う(報酬を付与しない)
  disconnected: boolean;
  aborted: boolean;
  disconnectCode: number;
  // 2026/12/25 追加(周AH): 決着後に再戦用へ届いた準備OKの持ち主。
  // 結果画面からロビーへ戻るとき、前戦の準備だけを消してこれを残す。
  readyAfterFinish?: Set<string>;
  // 周AH: このセッションで一度決着したか。再戦ロビーからの準備・設定に
  // 印を付け、まだ決着再生中の相手にも新しい準備として届けるため。
  hasFinishedBattle?: boolean;
  // 2026/12/10 追加(ボット参戦): 部屋に呼んだボットと候補取得の状態。
  // bots は settings で全員へ配る(ホスト交代時に新しいホストが引き継ぐため)。
  bots: CoopBotSlot[];
  botParties: CoopBotCandidate[] | null;
  botPartiesError: string;
  botPartiesLoading: boolean;
  lastStamp: { stamp: string; turn: number } | null;
}

let coopSession: CoopSession | null = null;
let coopEl: HTMLElement | null = null;

const COOP_STAMPS = ['回復たのむ', '弱点ついて', 'ぼうぎょして', 'しもべ優先', '任せて', 'ありがとう', 'ごめん', 'がんばろう'];

// 2026/12/17 変更(協力スタンプ型): 送受信する文字列とボット反応は従来の8種のまま、
// 選択ボタンと相手側の表示だけを絵柄中心のスタンプにする。短い文字は絵の下に残し、
// 意味を取り違えないようにする。未知の文字列(旧版など)は吹き出し絵柄で文字をそのまま出す。
const COOP_STAMP_ART: Record<string, { tone: string; art: string }> = {
  '回復たのむ': {
    tone: 'heal',
    art: '<path d="M26 8h12v18h18v12H38v18H26V38H8V26h18z" fill="currentColor" stroke="rgb(43,24,16)" stroke-width="3" stroke-linejoin="round"/><path d="M32 22v20M22 32h20" stroke="rgb(255,250,240)" stroke-width="5" stroke-linecap="round"/>',
  },
  '弱点ついて': {
    tone: 'weak',
    art: '<circle cx="28" cy="36" r="21" fill="rgb(255,250,240)" stroke="currentColor" stroke-width="6"/><circle cx="28" cy="36" r="11" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="28" cy="36" r="4" fill="currentColor"/><path d="M28 36L54 10" stroke="rgb(43,24,16)" stroke-width="5" stroke-linecap="round"/><path d="M42 8h14v14l-7-7z" fill="rgb(201,138,43)" stroke="rgb(43,24,16)" stroke-width="3" stroke-linejoin="round"/>',
  },
  'ぼうぎょして': {
    tone: 'guard',
    art: '<path d="M32 5l21 8v17c0 15-9 24-21 29C20 54 11 45 11 30V13z" fill="currentColor" stroke="rgb(43,24,16)" stroke-width="3" stroke-linejoin="round"/><path d="M32 13l13 5v12c0 10-5 16-13 20-8-4-13-10-13-20V18z" fill="rgb(255,250,240)" opacity=".88"/><path d="M23 32l7 7 12-14" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  'しもべ優先': {
    tone: 'minion',
    art: '<path d="M15 20L8 7l15 6zM49 20l7-13-15 6z" fill="currentColor" stroke="rgb(43,24,16)" stroke-width="3" stroke-linejoin="round"/><circle cx="32" cy="36" r="22" fill="currentColor" stroke="rgb(43,24,16)" stroke-width="3"/><circle cx="24" cy="34" r="3.5" fill="rgb(255,250,240)"/><circle cx="40" cy="34" r="3.5" fill="rgb(255,250,240)"/><path d="M23 45c5 4 13 4 18 0l-4 7-5-4-5 4z" fill="rgb(255,250,240)"/><circle cx="51" cy="13" r="11" fill="rgb(247,201,72)" stroke="rgb(43,24,16)" stroke-width="3"/><text x="51" y="19" text-anchor="middle" font-size="16" font-weight="900" fill="rgb(43,24,16)">1</text>',
  },
  '任せて': {
    tone: 'leave',
    art: '<rect x="7" y="34" width="13" height="24" rx="3" fill="rgb(63,168,232)" stroke="rgb(43,24,16)" stroke-width="3"/><path d="M22 58V36c6 0 9-3 11-11l2-9c1-6 10-6 10 1l-2 11h13c4 0 7 3 6 8l-3 16c-1 4-4 6-8 6z" fill="currentColor" stroke="rgb(43,24,16)" stroke-width="3" stroke-linejoin="round"/><path d="M35 38h22M34 47h20" stroke="rgb(43,24,16)" stroke-width="3" stroke-linecap="round" opacity=".45"/>',
  },
  'ありがとう': {
    tone: 'thanks',
    art: '<path d="M32 56S9 42 9 24c0-9 7-15 14-15 5 0 8 3 9 6 1-3 4-6 9-6 7 0 14 6 14 15 0 18-23 32-23 32z" fill="currentColor" stroke="rgb(43,24,16)" stroke-width="3" stroke-linejoin="round"/><path d="M20 20c-3 2-4 5-4 8" fill="none" stroke="rgb(255,250,240)" stroke-width="4" stroke-linecap="round"/><path d="M54 6l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="rgb(247,201,72)" stroke="rgb(43,24,16)" stroke-width="2" stroke-linejoin="round"/>',
  },
  'ごめん': {
    tone: 'sorry',
    art: '<circle cx="30" cy="34" r="23" fill="rgb(251,236,200)" stroke="rgb(43,24,16)" stroke-width="3"/><path d="M15 29l8 5-8 5M45 29l-8 5 8 5" fill="none" stroke="rgb(43,24,16)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M23 49c4-3 10-3 14 0" fill="none" stroke="rgb(43,24,16)" stroke-width="4" stroke-linecap="round"/><path d="M53 5c5 7 8 11 8 16a8 8 0 1 1-16 0c0-5 3-9 8-16z" fill="currentColor" stroke="rgb(43,24,16)" stroke-width="3" stroke-linejoin="round"/>',
  },
  'がんばろう': {
    tone: 'fight',
    art: '<path d="M34 4c3 12 17 18 17 33a19 19 0 1 1-38 0c0-9 5-14 9-21 1 6 4 9 8 11-1-9 0-16 4-23z" fill="currentColor" stroke="rgb(43,24,16)" stroke-width="3" stroke-linejoin="round"/><path d="M32 27c4 6 9 9 9 16a9 9 0 1 1-18 0c0-7 5-10 9-16z" fill="rgb(247,201,72)"/><path d="M10 12l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="rgb(247,201,72)" stroke="rgb(43,24,16)" stroke-width="2" stroke-linejoin="round"/>',
  },
};

function coopStampArt(stamp: string): { tone: string; art: string } {
  return COOP_STAMP_ART[stamp] || {
    tone: 'plain',
    art: '<path d="M10 12h44a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H30L16 60V48h-6a6 6 0 0 1-6-6V18a6 6 0 0 1 6-6z" fill="currentColor" stroke="rgb(43,24,16)" stroke-width="3" stroke-linejoin="round"/><circle cx="22" cy="30" r="4" fill="rgb(255,250,240)"/><circle cx="34" cy="30" r="4" fill="rgb(255,250,240)"/><circle cx="46" cy="30" r="4" fill="rgb(255,250,240)"/>',
  };
}

function coopStampSvg(stamp: string): string {
  return `<svg viewBox="0 0 64 64" focusable="false" aria-hidden="true">${coopStampArt(stamp).art}</svg>`;
}

function coopWsUrl(code: string): string {
  const cs = (window as any).CloudSave;
  const base = cs ? cs.apiBase() : 'https://kuutabi-backend.onrender.com';
  return `${base.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:')}/ws/room?code=${encodeURIComponent(code)}&mode=coop`;
}

// H-8: WSテキストping。サーバーのpingフレームはCloudflare経由で届かず
// ロビー待機で無通信切断されるため、接続中は25秒ごとに {"type":"ping"} を
// 送る(サーバーは中継せず消費し、無受信180秒でゾンビとして閉じる)。
const COOP_PING_INTERVAL_MS = 25000;

function coopStartPing(session: CoopSession): void {
  coopStopPing(session);
  session.pingTimer = window.setInterval(() => {
    const ws = session.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) { coopStopPing(session); return; }
    try { ws.send(JSON.stringify({ type: 'ping' })); } catch (err) { coopStopPing(session); }
  }, COOP_PING_INTERVAL_MS);
}

function coopStopPing(session: CoopSession): void {
  if (session.pingTimer !== null) { window.clearInterval(session.pingTimer); session.pingTimer = null; }
}

function coopSend(data: any): void {
  if (coopSession && coopSession.ws && coopSession.ws.readyState === WebSocket.OPEN) {
    coopSession.ws.send(JSON.stringify(data));
  }
}

function coopIsHost(): boolean {
  return !!coopSession && (coopSession.solo || coopSession.myId === coopSession.hostId);
}

function coopOpenLobby(): void {
  // 2026/12/08 追加(重なり不具合): 会話中は協力ロビーを開かない。
  // 会話ボックス(--z-confirm)はモーダル(--z-modal)より手前に残るため、
  // 入口の下部ボタン(1人で挑戦など)が会話に隠れて押せなくなる。
  if (typeof (window as any).isDialogueOpenNow === 'function' && (window as any).isDialogueOpenNow()) {
    if (typeof showToast === 'function') showToast('会話が終わってから開いてね');
    return;
  }
  // 2026/12/08 追加(ステージ5ゲート): 未解放のときは条件だけを伝えるロック表示を出す。
  if (typeof (window as any).isVersusUnlocked === 'function' && !(window as any).isVersusUnlocked()) {
    coopRenderVersusLocked();
    return;
  }
  const cs = (window as any).CloudSave;
  if (!cs || !cs.isReady()) { showToast('セーブの自動保存を始めると協力ボスが使えます'); return; }
  coopRenderLobby();
}

/** 協力ボスのロック表示(ステージ5未解放)。ロビーと同じ器で条件だけを伝える。 */
function coopRenderVersusLocked(): void {
  const overlay = coopEnsureEl();
  overlay.hidden = false;
  overlay.style.display = '';
  const body = document.getElementById('coop-body')!;
  body.textContent = '';
  body.append(coopLobbyHeader(coopBtn('とじる', () => coopClose(), 'btn coop-lobby-close-btn')));
  const panel = coopDiv('coop-locked');
  panel.append(coopDiv('coop-locked-title', 'まだ遊べません'));
  const msg = (window as any).VERSUS_LOCKED_MESSAGE;
  panel.append(coopP(typeof msg === 'string' && msg ? msg : 'ステージ5が開くと遊べるよ（ステージ4をクリアしよう）'));
  panel.append(coopP('お知らせ・プレゼントボックス・ご意見箱は今から使えます。', 'coop-lobby-note'));
  body.append(panel);
}

function coopEnsureEl(): HTMLElement {
  if (coopEl) return coopEl;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'coop-modal';
  overlay.hidden = true;
  const box = document.createElement('div');
  box.className = 'modal-box tag-panel coop-lobby-box';
  const body = document.createElement('div');
  body.id = 'coop-body';
  body.className = 'coop-lobby';
  box.append(body);
  overlay.append(box);
  document.body.append(overlay);
  coopEl = overlay;
  return overlay;
}

/** ロビー表示用の選択状態を入口の初期状態へ戻す(セッション破棄経路で共通) */
function coopResetLobbyGlobals(): void {
  coopLobbySelectedFighter = null;
  coopBotCandidatesOpen = false;
  coopEntryScreen = 'boss';
  coopLobbyTab = 'pick';
}

function coopClose(): void {
  if (coopSession) coopStopPing(coopSession);
  // 戦闘画面が開いている場合は、先に通常の戦闘終了処理で閉じて表示用状態を戻す
  if ((window as any).coopBattleActive) coopExitBattleScreen();
  if (coopSession && coopSession.ws) {
    try { coopSession.ws.close(); } catch (err) { /* noop */ }
  }
  if (coopSession && coopSession.timer !== null) window.clearInterval(coopSession.timer);
  coopSession = null;
  coopResetLobbyGlobals();
  if (coopEl) coopEl.hidden = true;
}

/**
 * 2026/12/26修正(周DF): セーブ置き換え(競合控え復元・ファイル読み込み・
 * はじめから・つづきから)で協力の状態も畳む。戦闘中は周CXの戦闘畳みが
 * セッションを片付けるが、ロビー(部屋作成・入室・準備OK済み)と結果画面は
 * battleState が無く素通りしていた。残すと置き換え前の準備スナップ
 * ショットで戦闘が始まり、勝利報酬(コイン・星5・家具・限定キャラ・
 * 初回クリア記録)が置き換え後の冒険へ付いていた。報酬を封じてから
 * 通常の閉じ処理(coopClose)で接続・タイマー・画面を片付ける。
 */
function resetCoopStateForSaveRestore(): void {
  if (coopSession) coopSession.rewardsGranted = true;
  coopClose();
  coopHideBattleChrome();
  coopLobbyEntryBoss = 'easy';
}
(window as any).resetCoopStateForSaveRestore = resetCoopStateForSaveRestore;

function coopBtn(label: string, onClick: () => void, className = 'btn coop-lobby-btn'): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
}

function coopP(text: string, className = 'coop-lobby-p'): HTMLElement {
  const p = document.createElement('p');
  p.textContent = text;
  p.className = className;
  return p;
}

function coopDiv(className: string, text = ''): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  if (text) el.textContent = text;
  return el;
}

/** 2026/12/12 デザイン格上げ: 見出し＋副題を入口・ロビー・ロック・切断で統一する */
function coopLobbyHeader(closeBtn: HTMLButtonElement): HTMLElement {
  const header = coopDiv('coop-lobby-header');
  const titles = coopDiv('coop-lobby-titles');
  const h = document.createElement('h2');
  h.className = 'coop-lobby-title';
  h.textContent = '協力ボスバトル';
  titles.append(h);
  titles.append(coopDiv('coop-lobby-subtitle', 'みんなで力を合わせて、強いボスに挑もう（1人につき1体）'));
  header.append(titles, closeBtn);
  return header;
}

// ---- ロビー表示用の小道具(2026/12/08 ロビー作り直しB) ----

/** 入口画面で選んでいるボス(1人挑戦と部屋作成の初期難易度に使う) */
let coopLobbyEntryBoss = 'easy';
/** 1体戦で自分が選んだ参加キャラ(選択ハイライト用) */
let coopLobbySelectedFighter: any = null;
/** メンバーアイコンのキャッシュ(メンバー+種族ごとに1回だけ作る) */
const coopMemberIconCache: Record<string, string> = {};
/** 2026/12/10 追加(ロビー組み直し): ボット候補リストを開いているか(再描画でも保つ) */
let coopBotCandidatesOpen = false;
/** 2026/12/12 作り直し: 一画面一機能。入口は「ボス選択」→「遊び方」の画面遷移、
 *  部屋の中はタブ(ボス/メンバー/参加キャラ/ボット)で切り替える。
 *  再描画(他メンバーの更新など)でもいまの画面・タブを保つ。 */
let coopEntryScreen: 'boss' | 'play' = 'boss';
let coopLobbyTab: 'boss' | 'members' | 'pick' | 'bots' = 'pick';

/** 画面切り替えタブ(入口の手順・ロビーのタブで共通) */
function coopScreenTabs(tabs: Array<{ key: string; label: string; badge?: string; active: boolean; onSelect: () => void }>): HTMLElement {
  const bar = coopDiv('coop-screen-tabs');
  bar.setAttribute('role', 'tablist');
  for (const tab of tabs) {
    const btn = coopBtn('', tab.onSelect, `btn coop-screen-tab${tab.active ? ' active' : ''}`);
    btn.dataset.tabKey = tab.key;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', tab.active ? 'true' : 'false');
    const label = document.createElement('span');
    label.textContent = tab.label;
    btn.append(label);
    if (tab.badge) btn.append(coopDiv('coop-screen-tab-badge', tab.badge));
    bar.append(btn);
  }
  return bar;
}

/** 2026/12/10 追加(ロビー組み直し): 手順番号つきの見出し(上から順に進める目印) */
function coopStepTitle(step: number, text: string): HTMLElement {
  const title = coopDiv('coop-lobby-section-title');
  // 2026/12/12 作り直し: タブで分けた画面では手順番号を出さない(step=0)
  if (step > 0) {
    const chip = coopDiv('coop-step-chip', String(step));
    chip.setAttribute('aria-hidden', 'true');
    title.append(chip);
  }
  const label = document.createElement('span');
  label.textContent = text;
  title.append(label);
  return title;
}

const COOP_GIMMICK_INFO: Record<string, { label: string; icon: string }> = {
  charge: { label: 'ためて全体大技', icon: '<path d="M8 1 L3 8.5 H6.4 L5.2 13 L11.5 5.2 H8.2 Z" fill="currentColor" stroke="none"/>' },
  summon: { label: 'しもべを呼ぶ', icon: '<circle cx="5" cy="4.8" r="2.1"/><circle cx="10.2" cy="5.8" r="1.6"/><path d="M1.4 12.6c.4-2.2 1.8-3.3 3.6-3.3s3.2 1.1 3.6 3.3M8.9 12.6c.3-1.7 1.3-2.5 2.6-2.5 1.1 0 2 .7 2.3 2"/>' },
  weakness: { label: '弱点属性が変わる', icon: '<circle cx="7" cy="7" r="5.4"/><circle cx="7" cy="7" r="2.9"/><circle cx="7" cy="7" r="1" fill="currentColor" stroke="none"/>' },
  shield: { label: '弱点で割れるシールド', icon: '<path d="M7 1.4 L12 3.4 V7 C12 10.2 10 12.3 7 13.6 C4 12.3 2 10.2 2 7 V3.4 Z"/>' },
  focus: { label: '1人を狙い続ける', icon: '<circle cx="7" cy="7" r="4.2"/><path d="M7 1v3M7 10v3M1 7h3M10 7h3"/>' },
  phase2: { label: 'HP半分で本気になる', icon: '<path d="M7 1 L8.4 5.6 L13 5 L9.6 8 L11.5 12.6 L7 10 L2.5 12.6 L4.4 8 L1 5 L5.6 5.6 Z"/>' },
};

function coopGimmickChip(gimmick: string): HTMLElement {
  const info = COOP_GIMMICK_INFO[gimmick] || { label: gimmick, icon: '' };
  const chip = document.createElement('span');
  chip.className = 'coop-gimmick-chip';
  chip.innerHTML = `<svg class="coop-gimmick-icon" viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${info.icon}</svg>`;
  const label = document.createElement('span');
  label.textContent = info.label;
  chip.append(label);
  return chip;
}

function coopBossCleared(key: string): boolean {
  const flags: any = (window as any).storyFlags || {};
  return !!flags[`coopClear_${key}`];
}

function coopBossLocked(def: CoopBossDef): boolean {
  return def.key === 'strongest' && !coopHardCleared();
}

const COOP_DIFFICULTY_LABELS: Record<string, string> = {
  easy: 'かんたん', normal: 'ふつう', hard: 'むずかしい', strongest: '最強',
};

function coopBossCard(def: CoopBossDef, opts: { selected: boolean; onSelect: (() => void) | null }): HTMLButtonElement {
  const locked = coopBossLocked(def);
  const card = document.createElement('button');
  card.type = 'button';
  card.className = `coop-boss-card${opts.selected ? ' selected' : ''}${locked ? ' locked' : ''}`;
  card.dataset.bossKey = def.key;
  card.setAttribute('aria-pressed', opts.selected ? 'true' : 'false');
  if (locked) card.setAttribute('aria-disabled', 'true');

  // 2026/12/12 作り直し: ボスの姿を大きく見せる肖像カード。
  // 肖像エリアいっぱいに既存のボスモデルを描き、難易度リボンと
  // クリア済み・未解放・選択中を肖像の上に重ねる。
  const portrait = coopDiv(`coop-boss-portrait element-${def.element}`);
  const canvas = document.createElement('canvas');
  canvas.className = 'coop-boss-canvas';
  canvas.width = 440;
  canvas.height = 360;
  portrait.append(canvas);
  coopRenderBossModel(canvas, def);
  portrait.append(coopDiv('coop-boss-ribbon', COOP_DIFFICULTY_LABELS[def.key] || ''));
  if (opts.selected) portrait.append(coopDiv('coop-boss-check', '✓'));
  if (coopBossCleared(def.key)) portrait.append(coopDiv('coop-boss-cleared', 'クリア済み'));
  if (locked) portrait.append(coopDiv('coop-boss-lock', 'むずかしいクリアで解放'));
  card.append(portrait);

  const info = coopDiv('coop-boss-info');
  const nameRow = coopDiv('coop-boss-name-row');
  const name = document.createElement('span');
  name.className = 'coop-boss-name';
  name.textContent = def.name;
  const element = document.createElement('span');
  element.className = `coop-element-chip element-${def.element}`;
  element.textContent = `${COOP_ELEMENT_NAMES[def.element] || def.element}属性`;
  nameRow.append(name, element);
  info.append(nameRow);

  const stars = COOP_BOSSES.findIndex((b) => b.key === def.key) + 1;
  const meta = coopDiv('coop-boss-meta');
  const diffEl = document.createElement('span');
  diffEl.className = 'coop-boss-difficulty';
  diffEl.textContent = COOP_DIFFICULTY_LABELS[def.key] || '';
  const starEl = document.createElement('span');
  starEl.className = 'coop-boss-stars';
  starEl.setAttribute('aria-label', `難易度 ${stars}`);
  starEl.textContent = '★'.repeat(stars) + '☆'.repeat(Math.max(0, 4 - stars));
  const reward = document.createElement('span');
  reward.className = 'coop-boss-reward';
  reward.textContent = `報酬 コイン ${def.coins}`;
  meta.append(diffEl, starEl, reward);
  if (opts.selected) meta.append(coopDiv('coop-boss-selected-chip', '選択中'));
  info.append(meta);
  info.append(coopDiv('coop-boss-mini', `初回クリアで「${def.miniName}」が仲間に`));

  const gimmicks = coopDiv('coop-boss-gimmicks');
  def.gimmicks.forEach((g) => gimmicks.append(coopGimmickChip(g)));
  info.append(gimmicks);
  card.append(info);

  card.addEventListener('click', () => {
    if (locked) { showToast('むずかしいをクリアすると解放されます'); return; }
    if (opts.onSelect) opts.onSelect();
  });
  return card;
}

function coopFighterSkillName(f: any): string {
  const skill = coopResolveSkill(f);
  return (skill && skill.name) ? String(skill.name) : 'なし';
}

function coopFighterIcon(f: any): string {
  try {
    if (typeof (window as any).getFighterIconUrl === 'function') {
      return (window as any).getFighterIconUrl(f) || '';
    }
  } catch (err) { /* アイコンが作れない環境では文字表示に落とす */ }
  return '';
}

function coopMemberIconUrl(memberId: string): string {
  const s = coopSession;
  if (!s) return '';
  if (memberId === s.myId) {
    const mine = coopMyFighters()[0];
    return mine ? coopFighterIcon(mine) : '';
  }
  const snap = (s.readyFighters[memberId] || [])[0];
  if (!snap) return '';
  if (snap.drawn && snap.drawn.iconUrl) return snap.drawn.iconUrl;
  const cacheKey = `${memberId}:${snap.typeName}:${snap.name}:${snap.evolved ? 'e' : 'n'}:${snap.skin || ''}:${snap.form || ''}:${snap.formColor ?? ''}:${snap.appearance || ''}:${snap.gender || ''}:${snap.isTrainer ? 't' : 'm'}`; // loop12: 姿を変えて再参加したら古いアイコンを返さない
  if (coopMemberIconCache[cacheKey]) return coopMemberIconCache[cacheKey]!;
  let url = '';
  let fighter: any = null;
  try {
    fighter = coopBuildBattleFighter(coopNormalizeSnapshot(snap, memberId), 0);
    url = coopFighterIcon(fighter);
  } catch (err) { url = ''; }
  // 2026/12/17 修正(夜間点検・協力): 素材読み込み前の手組み姿アイコンを
  // ここで固定すると、素材到着後もロビーの顔だけ手組み姿のまま残る。
  // getFighterIconUrl は手組み姿のとき fighter._iconUrl に残さない
  // (party.ts の isAssetFallbackCapture 保護)ので、残ったときだけ
  // こちらにもキャッシュする。表示自体は従来どおり返す。
  if (url && fighter && fighter._iconUrl === url) coopMemberIconCache[cacheKey] = url;
  return url;
}

// 形式は部屋のセッションが持つ。1体戦は各プレイヤーが好きなキャラ1体、
// パーティ戦は各プレイヤーが自分のパーティ(最大4体)で参加する。
// 2026/12/12以降、新規の部屋と個人挑戦は1体編成だけ
// (COOP_PARTY_FORMAT_ENABLED が閉じている間)。
function coopReadyValidIn(s: CoopSession, memberId: string): boolean {
  const list = s.readyFighters[memberId];
  if (!list || list.length === 0) return false;
  if (s.format === 'single') return list.length === 1;
  const available = memberId === s.myId ? coopMyFighters().length : ((s.readyAvailable || {})[memberId] || list.length);
  return list.length === Math.min(4, Math.max(1, available));
}

function coopReadyValid(memberId: string): boolean {
  return coopSession ? coopReadyValidIn(coopSession, memberId) : false;
}

function coopAllReady(s: CoopSession): boolean {
  return s.members.length > 0 && s.members.every((m) => coopReadyValidIn(s, m));
}

function coopCopyRoomCode(input: HTMLInputElement): void {
  const done = () => showToast('部屋コードをコピーしました');
  const fallback = () => {
    input.focus();
    input.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch (err) { copied = false; }
    if (copied) done();
    else showToast('コードを選択しました。長押しでコピーしてください');
  };
  const nav: any = navigator;
  if (nav.clipboard && typeof nav.clipboard.writeText === 'function') {
    nav.clipboard.writeText(input.value).then(done, fallback);
  } else {
    fallback();
  }
}

/** 形式を変えたら自分の準備を取り消す(前の形式の編成で始まらないように) */
function coopClearMyReady(): void {
  const s = coopSession;
  if (!s || !s.myId) return;
  if (!s.readyFighters[s.myId]) return;
  delete s.readyFighters[s.myId];
  if (s.readyAvailable) delete s.readyAvailable[s.myId];
  coopLobbySelectedFighter = null;
  coopSend({ kind: 'ready', fighters: [], displayName: coopMyDisplayName(), afterFinish: !!s.hasFinishedBattle && !s.started });
}

function coopRenderLobby(): void {
  // 2026/12/15 修正(第3周): 戦闘中(結果表示含む)はロビーを重ねない。
  // ロビーへ戻る経路は started を戻してから呼ぶため、ここで止めても支障はない。
  if (coopSession && coopSession.started) return;
  // H-7: 切断済みの部屋は通常ロビーではなく切断表示を出す
  if (coopSession && coopSession.disconnected && !coopSession.started) {
    coopRenderDisconnected(coopSession.disconnectCode);
    return;
  }
  const overlay = coopEnsureEl();
  overlay.hidden = false;
  overlay.style.display = '';
  const body = document.getElementById('coop-body')!;
  body.textContent = '';

  const header = coopLobbyHeader(coopBtn(coopSession ? '部屋を出る' : 'とじる', () => {
    // 2026/12/10 誤タップ点検: 部屋に入っているときは確認を挟む(誤タップで部屋を閉じない)。
    if (!coopSession || typeof (window as any).openConfirmDialog !== 'function') { coopClose(); return; }
    const opened = (window as any).openConfirmDialog({
      id: 'coop-leave-confirm',
      message: '部屋を出ますか？\n（みんなとの待ち合わせが 終わります）',
      yesLabel: '部屋を出る',
      noLabel: 'やめる',
      initialFocus: 'no',
      keyboardFollowsFocus: true,
      onYes: () => coopClose(),
    });
    if (!opened && typeof showToast === 'function') showToast('いま 確認中だよ');
  }, 'btn coop-lobby-close-btn'));
  body.append(header);

  if (!coopSession) {
    coopRenderLobbyEntry(body);
    return;
  }
  coopRenderLobbyRoom(body, coopSession);
}

/** 部屋に入る前の入口。2026/12/12 作り直し: 一画面一機能。
 *  画面1「ボス選択」=大きな肖像カードだけ。画面2「遊び方」=部屋を作る/
 *  コードで参加/1人で挑戦だけ。上の手順タブでいつでも戻れる。 */
function coopRenderLobbyEntry(body: HTMLElement): void {
  body.append(coopScreenTabs([
    { key: 'boss', label: '① ボス選択', active: coopEntryScreen === 'boss',
      onSelect: () => { coopEntryScreen = 'boss'; coopRenderLobby(); } },
    { key: 'play', label: '② 遊び方', active: coopEntryScreen === 'play',
      onSelect: () => { coopEntryScreen = 'play'; coopRenderLobby(); } },
  ]));
  if (coopEntryScreen === 'boss') coopRenderEntryBoss(body);
  else coopRenderEntryPlay(body);
}

/** 入口・画面1: ボス選択(大きな肖像カードを並べるだけの画面) */
function coopRenderEntryBoss(body: HTMLElement): void {
  const scroll = coopDiv('coop-lobby-scroll');
  body.append(scroll);
  scroll.append(coopP('みんなで力を合わせてボスを倒そう。参加は1人につき1体だけ。1人でも挑戦できるよ。挑むボスを選んでね。', 'coop-lobby-lead'));
  const bossGrid = coopDiv('coop-boss-grid coop-boss-grid-portrait');
  for (const def of COOP_BOSSES) {
    bossGrid.append(coopBossCard(def, {
      selected: coopLobbyEntryBoss === def.key,
      onSelect: () => { coopLobbyEntryBoss = def.key; coopRenderLobby(); },
    }));
  }
  scroll.append(bossGrid);

  const footer = coopDiv('coop-lobby-footer coop-entry-footer');
  const def = coopBossDef(coopLobbyEntryBoss);
  const status = coopDiv('coop-footer-status');
  status.append(coopDiv('coop-footer-summary', `${def.name}（${COOP_DIFFICULTY_LABELS[def.key] || ''}・${COOP_ELEMENT_NAMES[def.element] || def.element}属性）｜報酬 コイン ${def.coins}`));
  status.append(coopDiv('coop-footer-reason', `初回クリアで「${def.miniName}」が仲間になるよ。`));
  footer.append(status);
  footer.append(coopBtn('遊び方を選ぶ →', () => { coopEntryScreen = 'play'; coopRenderLobby(); }, 'btn coop-start-btn ready coop-entry-next-btn'));
  body.append(footer);
}

/** 入口・画面2: 遊び方(部屋を作る/コードで参加/1人で挑戦だけの画面) */
function coopRenderEntryPlay(body: HTMLElement): void {
  const scroll = coopDiv('coop-lobby-scroll');
  body.append(scroll);

  const def = coopBossDef(coopLobbyEntryBoss);
  const summary = coopDiv('coop-entry-boss-summary');
  const summaryText = coopDiv('coop-entry-boss-summary-text');
  summaryText.append(coopDiv('coop-entry-boss-summary-label', '挑むボス'));
  summaryText.append(coopDiv('coop-entry-boss-summary-name', `${def.name}（${COOP_DIFFICULTY_LABELS[def.key] || ''}・${COOP_ELEMENT_NAMES[def.element] || def.element}属性）｜報酬 コイン ${def.coins}`));
  summary.append(summaryText);
  summary.append(coopBtn('ボスを選び直す', () => { coopEntryScreen = 'boss'; coopRenderLobby(); }, 'btn coop-entry-back-btn'));
  scroll.append(summary);

  const entryGrid = coopDiv('coop-entry-grid');

  const createCard = coopDiv('coop-entry-card');
  createCard.append(coopDiv('coop-entry-badge', '友達を呼ぶ'));
  createCard.append(coopDiv('coop-entry-title', '部屋を作る'));
  createCard.append(coopP('部屋コードを発行して、友達を呼ぼう。参加は1人につき1体だけだよ。'));
  createCard.append(coopBtn('部屋を作る', () => coopCreateRoom(), 'btn coop-entry-btn'));
  entryGrid.append(createCard);

  const joinCard = coopDiv('coop-entry-card');
  joinCard.append(coopDiv('coop-entry-badge', '友達の部屋へ'));
  joinCard.append(coopDiv('coop-entry-title', 'コードで参加'));
  joinCard.append(coopP('友達の部屋コードを入れて参加しよう。ボスは部屋のホストが決めるよ。'));
  const codeRow = coopDiv('coop-code-row');
  const codeInput = document.createElement('input');
  codeInput.type = 'text';
  codeInput.className = 'coop-code-input';
  codeInput.placeholder = '部屋コード（6文字）';
  codeInput.maxLength = 6;
  codeInput.autocomplete = 'off';
  codeInput.setAttribute('aria-label', '部屋コード');
  const codeError = coopP('', 'coop-code-error');
  codeError.hidden = true;
  // H-2: 入力時に大文字化し、生成集合に無い文字はその場で落とす
  codeInput.addEventListener('input', () => {
    const filtered = codeInput.value.toUpperCase().split('').filter((ch) => COOP_CODE_ACCEPT_ALPHABET.includes(ch)).join('').slice(0, COOP_CODE_LENGTH);
    if (filtered !== codeInput.value) codeInput.value = filtered;
    codeError.hidden = true;
  });
  const join = () => {
    const result = coopValidateRoomCode(codeInput.value);
    if (!result.ok) {
      codeError.textContent = result.reason;
      codeError.hidden = false;
      showToast(result.reason);
      return;
    }
    coopJoinRoom(result.code);
  };
  codeInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') join(); });
  codeRow.append(codeInput, coopBtn('参加する', join, 'btn coop-entry-btn'));
  joinCard.append(codeRow, codeError);
  entryGrid.append(joinCard);

  const soloCard = coopDiv('coop-entry-card coop-entry-solo');
  soloCard.append(coopDiv('coop-entry-badge coop-entry-badge-solo', 'すぐ遊べる'));
  soloCard.append(coopDiv('coop-entry-title', '1人で挑戦'));
  soloCard.append(coopP('部屋なしで、そのままボスに挑めるよ。参加キャラを1体選んでね。ボットも呼べるよ。'));
  soloCard.append(coopBtn('1人で挑戦', () => coopStartSolo(coopLobbyEntryBoss), 'btn coop-entry-btn coop-solo-btn'));
  entryGrid.append(soloCard);

  scroll.append(entryGrid);
}

/** 部屋の中のロビー: 部屋コード・形式・ボス・メンバー・参加キャラ・開始
 * 2026/12/10 組み直し: 手順順(形式→ボス→メンバー→参加キャラ→ボット)に並べ、
 * 開始ボタンは画面下の固定バーに常時出す。中身だけがスクロールする。 */
function coopRenderLobbyRoom(body: HTMLElement, s: CoopSession): void {
  const isHost = coopIsHost();
  const myReady = coopReadyValid(s.myId);
  const allReady = coopAllReady(s);
  const readyCount = s.members.filter((m) => coopReadyValid(m)).length;

  // 部屋コード(1人挑戦では代わりに挑戦中表示)。1行に収める。
  const roomPanel = coopDiv('coop-room-panel');
  if (s.solo) {
    roomPanel.append(coopDiv('coop-room-label', '1人で挑戦'));
    roomPanel.append(coopP('準備ができたら、下のボタンで戦闘開始！', 'coop-room-note'));
  } else {
    roomPanel.append(coopDiv('coop-room-label', '部屋コード'));
    const codeRow = coopDiv('coop-room-code-row');
    const codeInput = document.createElement('input');
    codeInput.type = 'text';
    codeInput.className = 'coop-room-code';
    codeInput.value = s.code;
    codeInput.readOnly = true;
    codeInput.setAttribute('aria-label', '部屋コード');
    codeInput.addEventListener('focus', () => codeInput.select());
    codeRow.append(codeInput, coopBtn('コピー', () => coopCopyRoomCode(codeInput), 'btn coop-copy-btn'));
    roomPanel.append(codeRow);
    // 2026/12/24 修正(周N): ここは接続メンバー数、メンバー欄はボット込みの
    // 人数。同じ「/4人」だと食い違って見えるため、こちらはメンバーと明記。
    roomPanel.append(coopP(`メンバー${s.members.length}/4人${isHost ? '・あなたはホスト' : ''}。コードを友達に教えて呼ぼう。`, 'coop-room-note'));
  }
  body.append(roomPanel);

  // 2026/12/12 作り直し: 一画面一機能。ボス/メンバー/参加キャラ/ボットを
  // タブで切り替え、選んだ画面だけを出す。部屋コードと開始バーは常時表示。
  body.append(coopScreenTabs([
    { key: 'boss', label: 'ボス', badge: coopBossDef(s.difficulty).name, active: coopLobbyTab === 'boss',
      onSelect: () => { coopLobbyTab = 'boss'; coopRenderLobby(); } },
    { key: 'members', label: 'メンバー', badge: `準備OK ${readyCount}/${s.members.length}`, active: coopLobbyTab === 'members',
      onSelect: () => { coopLobbyTab = 'members'; coopRenderLobby(); } },
    { key: 'pick', label: '参加キャラ', badge: myReady ? '準備OK' : '選んでね', active: coopLobbyTab === 'pick',
      onSelect: () => { coopLobbyTab = 'pick'; coopRenderLobby(); } },
    { key: 'bots', label: 'ボット参戦', badge: s.bots.length ? `${s.bots.length}体参加中` : '任意', active: coopLobbyTab === 'bots',
      onSelect: () => { coopLobbyTab = 'bots'; coopRenderLobby(); } },
  ]));
  const scroll = coopDiv('coop-lobby-scroll');
  const tabHost = coopDiv('coop-lobby-tab-host');
  scroll.append(tabHost);

  // 形式(セグメント切替。変更はホストのみ)。2026/12/12: 1体編成だけに
  // するためフラグが閉じている間は画面に出さない(コード自体は残す)。
  if (COOP_PARTY_FORMAT_ENABLED) {
    const formatSection = coopDiv('coop-lobby-section');
    formatSection.append(coopStepTitle(0, isHost ? '形式（ホストが選択）' : '形式'));
    const segment = coopDiv('coop-segment');
    segment.setAttribute('role', 'group');
    segment.setAttribute('aria-label', '形式');
    const formats: Array<{ key: 'single' | 'party'; label: string }> = [
      { key: 'single', label: '1体戦' },
      { key: 'party', label: 'パーティ戦' },
    ];
    for (const fmt of formats) {
      const btn = coopBtn(fmt.label, () => {
        if (!isHost || s.format === fmt.key) return;
        s.format = fmt.key;
        coopClearMyReady();
        coopTrimBotsOutOfBand();
        coopBroadcastSettings();
        coopRenderLobby();
      }, `btn coop-segment-btn${s.format === fmt.key ? ' active' : ''}`);
      btn.setAttribute('aria-pressed', s.format === fmt.key ? 'true' : 'false');
      if (!isHost) btn.disabled = true;
      segment.append(btn);
    }
    formatSection.append(segment);
    formatSection.append(coopP(s.format === 'single' ? '1人につき1体だけ参加するよ。' : 'パーティ全員で参加するよ。', 'coop-format-note'));
    if (coopLobbyTab === 'boss') tabHost.append(formatSection);
  }

  // ボス選択カード(変更はホストのみ。ゲストは選択中のボスが見える)
  const bossSection = coopDiv('coop-lobby-section');
  bossSection.append(coopStepTitle(0, isHost ? 'ボス（ホストが選択）' : 'ボス'));
  const bossGrid = coopDiv('coop-boss-grid coop-boss-grid-portrait');
  for (const def of COOP_BOSSES) {
    bossGrid.append(coopBossCard(def, {
      selected: s.difficulty === def.key,
      onSelect: isHost ? () => {
        s.difficulty = def.key;
        coopBroadcastSettings();
        coopRenderLobby();
      } : null,
    }));
  }
  bossSection.append(bossGrid);
  // 2026/12/10 追加(ロビー組み直し): 狭い画面でカードのギミック名を省く代わりに、
  // 選択中ボスの詳細を1行で出す(CSSでスマホ横持ちだけ表示)。
  const selectedDef = COOP_BOSSES.find((b) => b.key === s.difficulty) || COOP_BOSSES[0]!;
  const gimmickText = selectedDef.gimmicks.map((g) => (COOP_GIMMICK_INFO[g] || { label: g }).label).join('／');
  bossSection.append(coopDiv('coop-boss-detail', `${selectedDef.name}（${COOP_ELEMENT_NAMES[selectedDef.element] || selectedDef.element}属性）：${gimmickText}｜初回クリアで「${selectedDef.miniName}」が仲間に`));
  if (coopLobbyTab === 'boss') tabHost.append(bossSection);

  // メンバー一覧(参加中のボットと空き枠も同じ欄に出す)
  const occupied = s.members.length + s.bots.length;
  const memberSection = coopDiv('coop-lobby-section');
  memberSection.append(coopStepTitle(0, `メンバー（${occupied}/4人分）`));
  const memberList = coopDiv('coop-member-list');
  for (const memberId of s.members) {
    const ready = coopReadyValid(memberId);
    const row = coopDiv(`coop-member-row${ready ? ' ready' : ''}`);
    const iconUrl = coopMemberIconUrl(memberId);
    if (iconUrl) {
      const img = document.createElement('img');
      img.className = 'coop-member-icon';
      img.src = iconUrl;
      img.alt = '';
      row.append(img);
    } else {
      row.append(coopDiv('coop-member-icon coop-member-icon-empty', (s.displayNames[memberId] || '?').slice(0, 1)));
    }
    const info = coopDiv('coop-member-info');
    const nameLine = coopDiv('coop-member-name');
    const nameText = document.createElement('span');
    nameText.textContent = `${s.displayNames[memberId] || memberId}${memberId === s.myId ? '（自分）' : ''}`;
    nameLine.append(nameText);
    info.append(nameLine);
    const fighters = s.readyFighters[memberId] || [];
    const fightersLine = coopDiv('coop-member-fighters');
    if (memberId === s.hostId && !s.solo) fightersLine.append(coopDiv('coop-host-badge', 'ホスト'));
    const fightersText = document.createElement('span');
    fightersText.textContent = ready ? fighters.map((f) => f.name).join('・') : '参加キャラを選んでね';
    fightersLine.append(fightersText);
    info.append(fightersLine);
    row.append(info);
    row.append(coopDiv(`coop-ready-badge${ready ? ' ready' : ''}`, ready ? '準備OK' : '準備中'));
    memberList.append(row);
  }
  // 参加中のボットはメンバー欄に反映する(外す操作もここで)
  for (const bot of s.bots) {
    const row = coopDiv('coop-member-row ready coop-bot-member-row');
    row.append(coopDiv('coop-member-icon coop-member-icon-empty coop-bot-icon', 'ボ'));
    const info = coopDiv('coop-member-info');
    const nameLine = coopDiv('coop-member-name');
    const nameText = document.createElement('span');
    nameText.textContent = `${bot.displayName}（ボット）`;
    nameLine.append(nameText);
    info.append(nameLine);
    const shown = s.format === 'single' ? bot.fighters.slice(0, 1) : bot.fighters;
    const botFightersLine = coopDiv('coop-member-fighters');
    const botFightersText = document.createElement('span');
    botFightersText.textContent = `Lv合計 ${bot.levelTotal}：${shown.map((f) => f.name).join('・')}`;
    botFightersLine.append(botFightersText);
    info.append(botFightersLine);
    row.append(info);
    if (isHost) {
      row.append(coopBtn('はずす', () => coopRemoveBot(bot.owner), 'btn coop-bot-remove-btn'));
    }
    memberList.append(row);
  }
  // 空き枠(全体像が掴めるよう4枠まで出す)
  for (let i = occupied; i < COOP_MAX_SLOTS; i++) {
    const row = coopDiv('coop-member-slot-empty');
    row.append(coopDiv('coop-member-icon coop-member-icon-empty coop-slot-icon', '＋'));
    const info = coopDiv('coop-member-info');
    info.append(coopDiv('coop-member-name', 'あき'));
    const slotLine = coopDiv('coop-member-fighters');
    const slotText = document.createElement('span');
    slotText.textContent = s.solo ? '下のボット参戦から味方を呼べるよ' : '友達の参加待ち／ボットも呼べるよ';
    slotLine.append(slotText);
    info.append(slotLine);
    row.append(info);
    memberList.append(row);
  }
  memberSection.append(memberList);
  if (coopLobbyTab === 'members') tabHost.append(memberSection);

  // 自分の参加キャラ選択
  const pickSection = coopDiv('coop-lobby-section');
  // 全快の案内は行を増やさず見出しに入れる(スマホ横持ちでカードが隠れないため)
  pickSection.append(coopStepTitle(0, s.format === 'single' ? 'あなたの参加キャラ（1体選ぶ・HP・MP全快）' : 'あなたの参加キャラ（HP・MP全快）'));
  const myFighters = coopMyFighters();
  if (!myFighters.length) {
    pickSection.append(coopP('参加できるキャラがいません。仲間を増やしてから来てね。'));
  } else {
    const pickGrid = coopDiv('coop-fighter-grid');
    for (const f of myFighters) {
      const selected = s.format === 'party'
        ? myReady
        : coopLobbySelectedFighter === f && myReady;
      const card = coopBtn('', () => {
        if (s.format === 'single') {
          coopLobbySelectedFighter = f;
          coopSetReady([f]);
        }
      }, `coop-fighter-card${selected ? ' selected' : ''}`);
      card.textContent = '';
      const iconUrl = coopFighterIcon(f);
      if (iconUrl) {
        const img = document.createElement('img');
        img.className = 'coop-fighter-icon';
        img.src = iconUrl;
        img.alt = '';
        card.append(img);
      } else {
        card.append(coopDiv('coop-fighter-icon coop-member-icon-empty', String(f.name || '?').slice(0, 1)));
      }
      const info = coopDiv('coop-fighter-info');
      info.append(coopDiv('coop-fighter-name', `${f.name}　Lv${f.level}`));
      // 2026/12/24 修正(周N): 参加スナップショットはHP・MP全快で作られ
      // 戦闘開始時も全快になるのに、カードは現在のHP・MPを出していた
      // (倒れているキャラがHP0のまま参加するように見えた)。表示を実判定へ。
      info.append(coopDiv('coop-fighter-stats', `HP ${Math.round(f.maxHp)}/${Math.round(f.maxHp)}　MP ${Math.round(f.maxMp ?? 0)}/${Math.round(f.maxMp ?? 0)}`));
      info.append(coopDiv('coop-fighter-skill', `とくぎ：${coopFighterSkillName(f)}`));
      card.append(info);
      if (s.format === 'party') card.disabled = true;
      pickGrid.append(card);
    }
    pickSection.append(pickGrid);
    if (s.format === 'party') {
      pickSection.append(coopBtn(myReady ? '準備OK済み' : '準備OK', () => coopSetReady(coopMyFighters()), 'btn coop-ready-btn'));
    } else if (myReady) {
      pickSection.append(coopP('準備OK！ 別のキャラを押すと選び直せるよ。', 'coop-ready-note'));
    }
  }
  if (coopLobbyTab === 'pick') tabHost.append(pickSection);

  // ボット参戦(任意。候補は畳んで見せる)
  if (coopLobbyTab === 'bots') tabHost.append(coopRenderBotSection(s, isHost, 0));

  body.append(scroll);

  // 固定バー: 開始ボタンと状態を常に見せる
  const footer = coopDiv('coop-lobby-footer');
  const bossDef = COOP_BOSSES.find((b) => b.key === s.difficulty) || COOP_BOSSES[0]!;
  const status = coopDiv('coop-footer-status');
  status.append(coopDiv('coop-footer-summary', `${bossDef.name}（${COOP_DIFFICULTY_LABELS[bossDef.key] || ''}）${COOP_PARTY_FORMAT_ENABLED ? `・${s.format === 'single' ? '1体戦' : 'パーティ戦'}` : ''}｜準備OK ${readyCount}/${s.members.length}人${s.bots.length ? `・ボット${s.bots.length}体` : ''}`));
  let reason = '';
  if (allReady) {
    reason = isHost ? 'みんな準備OK。いざ出発！' : 'ホストの開始を待っています……';
  } else if (!myReady) {
    reason = s.format === 'single' ? '「参加キャラ」タブでキャラを選ぶと準備OKになるよ。' : '「参加キャラ」タブの「準備OK」を押してね。';
  } else {
    const waiting = s.members.filter((m) => !coopReadyValid(m)).map((m) => s.displayNames[m] || m);
    reason = `${waiting.join('・')}の準備待ちだよ。`;
  }
  status.append(coopDiv('coop-footer-reason', reason));
  footer.append(status);
  if (isHost) {
    const startBtn = coopBtn(
      allReady ? '戦闘開始！' : `全員の準備待ち（${readyCount}/${s.members.length}）`,
      () => { if (coopAllReady(s)) coopHostStartBattle(); },
      `btn coop-start-btn${allReady ? ' ready' : ''}`,
    );
    startBtn.disabled = !allReady;
    footer.append(startBtn);
  } else {
    footer.append(coopDiv(`coop-footer-wait${myReady ? ' ready' : ''}`, myReady ? 'ホストの開始待ち' : '準備中'));
  }
  body.append(footer);
}

/** 2026/12/10 追加(ボット参戦): ロビーのボット参戦セクション(候補取得・呼ぶ・外す)
 * 2026/12/10 組み直し: 参加中のボットはメンバー欄へ移し、候補は畳んで
 * あなたの編成の強さに近い順に見せる。 */
function coopRenderBotSection(s: CoopSession, isHost: boolean, step = 5): HTMLElement {
  const section = coopDiv('coop-lobby-section coop-bot-section');
  section.append(coopStepTitle(step, isHost ? 'ボット参戦（任意・ホストが選択）' : 'ボット参戦（任意）'));
  section.append(coopP('登録編成をNPCの味方として呼べるよ（自動で戦い、スタンプに反応）。', 'coop-format-note'));
  section.append(coopP(s.format === 'single' ? 'ボットは登録編成の先頭1体が参加するよ。' : 'ボットは登録編成の全員が参加するよ。', 'coop-format-note'));

  if (!isHost) {
    section.append(coopP('ボットはホストが選ぶよ。参加中のボットはメンバー欄に出るよ。', 'coop-ready-note'));
    return section;
  }

  const slots = coopBotSlotsAvailable(s.members.length, s.bots.length);
  if (slots <= 0) {
    section.append(coopP('人数上限（4人分）に達しています。', 'coop-ready-note'));
    return section;
  }
  section.append(coopP(`あと${slots}体呼べるよ。呼んだボットはメンバー欄に出るよ。`, 'coop-ready-note'));
  if (s.botPartiesLoading) {
    section.append(coopP('ボット候補を取得しています……', 'coop-ready-note'));
    return section;
  }
  if (!s.botParties) {
    section.append(coopBtn('ボット候補を取得', () => { void coopFetchBotParties(); }, 'btn coop-bot-fetch-btn'));
    if (s.botPartiesError) section.append(coopP(s.botPartiesError, 'coop-bot-error'));
    return section;
  }
  if (s.botPartiesError) section.append(coopP(s.botPartiesError, 'coop-bot-error'));
  // 2026/12/10 追加(レベル帯): 呼べる帯と、呼べない候補の理由を見せる
  const ownTotal = coopOwnLevelTotal(s);
  const bandRange = coopBotBandRange(ownTotal);
  const { rescued } = coopBotAllowedKeys(s.botParties, ownTotal, s.format);
  if (bandRange) {
    section.append(coopP(`呼べるのは、あなたの編成のLv合計${ownTotal}に近いボットだけだよ（Lv合計${bandRange.min}〜${bandRange.max}）。自分の登録編成はいつでも呼べるよ。`, 'coop-format-note'));
    if (rescued) section.append(coopP('近い帯のボットがいないため、最も近い候補を表示しています。', 'coop-format-note'));
  }

  // 2026/12/10 組み直し: 候補はあなたの編成の強さ(Lv合計)に近い順に並べ、畳んで見せる
  const sorted = [...s.botParties].sort((a, b) =>
    Math.abs(coopBotCandidateLevelTotal(a, s.format) - ownTotal) - Math.abs(coopBotCandidateLevelTotal(b, s.format) - ownTotal));
  const toggle = coopBtn(
    coopBotCandidatesOpen ? 'ボット候補をとじる' : `ボット候補を見る（${sorted.length}件・強さの近い順）`,
    () => { coopBotCandidatesOpen = !coopBotCandidatesOpen; coopRenderLobby(); },
    'btn coop-bot-toggle',
  );
  toggle.setAttribute('aria-expanded', coopBotCandidatesOpen ? 'true' : 'false');
  section.append(toggle);

  const candList = coopDiv('coop-bot-candidates');
  candList.hidden = !coopBotCandidatesOpen;
  for (const cand of sorted) {
    const owner = cand.mine ? 'bot:mine' : `bot:${cand.key}`;
    const joined = s.bots.some((b) => b.owner === owner);
    const party = coopParseBotParty(cand.partyJson);
    const row = coopDiv('coop-bot-row');
    const info = coopDiv('coop-member-info');
    const nameLine = coopDiv('coop-member-name');
    const nameText = document.createElement('span');
    nameText.textContent = cand.displayName;
    nameLine.append(nameText);
    info.append(nameLine);
    const candFightersLine = coopDiv('coop-member-fighters');
    const candFightersText = document.createElement('span');
    // 2026/12/10 修正(QA回帰確認): 帯の判定は形式の上限で切り捨てたLv合計で
    // 行うため、表示も同じ基準にする(1体戦で表示と呼べない理由の数値がずれない)
    // 2026/12/24 修正(周N): 1体戦で参加するのは先頭1体だけなのに候補行は
    // 登録編成全員の名前を出していた(Lv合計は1体分)。名前も参加分だけに。
    const shownParty = s.format === 'single' ? party.slice(0, 1) : party;
    candFightersText.textContent = `Lv合計 ${coopBotCandidateLevelTotal(cand, s.format)}：${shownParty.map((x: any) => String((x && x.name) || 'なかま')).join('・')}`;
    candFightersLine.append(candFightersText);
    info.append(candFightersLine);
    const verdict = coopBotCandidateVerdict(cand, ownTotal, s.format, s.botParties);
    if (!verdict.allowed && !joined) info.append(coopDiv('coop-bot-band-reason', verdict.reason));
    row.append(info);
    const callBtn = coopBtn(joined ? '参加中' : verdict.allowed ? '呼ぶ' : '呼べません', () => coopAddBot(cand), 'btn coop-bot-call-btn');
    callBtn.disabled = joined || !verdict.allowed;
    row.append(callBtn);
    candList.append(row);
  }
  section.append(candList);
  if (coopBotCandidatesOpen) section.append(coopBtn('候補を更新', () => { void coopFetchBotParties(); }, 'btn coop-bot-fetch-btn'));
  return section;
}

function coopHardCleared(): boolean {
  const flags: any = (window as any).storyFlags || {};
  return !!flags.coopClear_hard;
}

function coopMyFighters(): any[] {
  const fighters = typeof (window as any).getPlayerFighters === 'function' ? (window as any).getPlayerFighters() : [];
  return fighters.filter((f: any) => f && (f.hp > 0 || f.maxHp > 0));
}

function coopSetReady(fighters: any[]): void {
  if (!coopSession) return;
  // 周AH: 戦闘中の準備変更は受け付けない(決着後の再戦準備はロビー復帰後に行う)
  if (coopSession.started && !(coopSession.state && coopSession.state.finished)) return;
  const capped = fighters.slice(0, coopMaxFightersPerMember(coopSession.format));
  const snapshots = coopApplySnapshotBudget(capped.map((f) => coopFighterSnapshot(f, coopSession!.myId)));
  coopSession.readyFighters[coopSession.myId] = snapshots;
  coopTrimBotsOutOfBand();
  (coopSession.readyAvailable = coopSession.readyAvailable || {})[coopSession.myId] = coopMyFighters().length;
  coopSend({ kind: 'ready', fighters: snapshots, available: coopMyFighters().length, displayName: coopMyDisplayName(), afterFinish: !!coopSession.hasFinishedBattle && !coopSession.started });
  coopRenderLobby();
}

function coopMyDisplayName(): string {
  const trainer: any = (window as any).TRAINER;
  return (trainer && trainer.name) || 'プレイヤー';
}

function coopBroadcastSettings(): void {
  if (!coopSession) return;
  // 2026/12/10 追加(ボット参戦): ボット一覧も配る(ホスト交代時に新しいホストが引き継ぐ)
  coopSend({ kind: 'settings', format: coopSession.format, difficulty: coopSession.difficulty, bots: coopSession.bots });
}

// H-1: 部屋コードは6文字で発行する(発行集合は現行のまま)。参加受付は6文字で、
// 受付集合は発行集合より広く L も受ける(紛らわしい I・O・0・1 だけを除く)。
const COOP_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const COOP_CODE_ACCEPT_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COOP_CODE_ACCEPT_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const COOP_CODE_LENGTH = 6;

function coopGenerateRoomCode(): string {
  let code = '';
  for (let i = 0; i < COOP_CODE_LENGTH; i++) code += COOP_CODE_ALPHABET[Math.floor(Math.random() * COOP_CODE_ALPHABET.length)];
  return code;
}

/** ステージ5ゲート(開始処理用)。未解放なら条件を伝えて false。 */
function coopRequireVersus(): boolean {
  if (typeof (window as any).requireVersusUnlocked === 'function') return (window as any).requireVersusUnlocked();
  return true;
}

function coopCreateRoom(): void {
  if (!coopRequireVersus()) return;
  coopJoinRoom(coopGenerateRoomCode());
  if (coopSession) {
    coopSession.difficulty = coopLobbyEntryBoss;
    coopRenderLobby();
  }
}

/**
 * H-2: 手入力の部屋コード検証。大文字化してから、文字種(生成集合)と
 * 長さ(6文字)を見る。不正なら理由を返し、送信前に表示する。
 */
function coopValidateRoomCode(raw: string): { ok: boolean; code: string; reason: string } {
  const code = String(raw || '').trim().toUpperCase();
  if (code.length === 4) {
    // 2026/12/17 修正(夜間点検): 旧4文字コードの受付終了と、次にすること
    // (ホストへ新しい6文字コードを聞く)を案内する。対戦側と同じ理由文。
    return { ok: false, code, reason: '旧4文字の部屋コードは使えなくなりました。ホストに6文字の新しい部屋コードを聞いてください' };
  }
  if (code.length !== 6) {
    return { ok: false, code, reason: '部屋コードは6文字で入力してください' };
  }
  if (!COOP_CODE_ACCEPT_RE.test(code)) {
    for (const ch of code) {
      if (!COOP_CODE_ACCEPT_ALPHABET.includes(ch)) {
        return { ok: false, code, reason: `「${ch}」は部屋コードに使えない文字です` };
      }
    }
    return { ok: false, code, reason: '部屋コードは6文字で入力してください' };
  }
  return { ok: true, code, reason: '' };
}

function coopJoinRoom(rawCode: string): void {
  if (!coopRequireVersus()) return;
  // H-6: どの経路から呼ばれても文字集合・長さの検証を通す(入力欄側の検証と二重に効かせる)
  const validation = coopValidateRoomCode(rawCode);
  if (!validation.ok) {
    showToast(validation.reason);
    return;
  }
  const code = validation.code;
  // 周AH: 前の部屋・1人挑戦のセッションが残ったまま上書きすると、古い接続と
  // タイマーが裏で生き続けた。新しい部屋へ入る前に必ず閉じる。
  if (coopSession) coopClose();
  const session: CoopSession = {
    ws: null, code, myId: '', hostId: '', members: [],
    format: coopNewSessionFormat(), difficulty: 'easy',
    readyFighters: {}, readyAvailable: {}, selectedFighterIdx: [], displayNames: {},
    state: null, myCommands: {}, collectedCommands: {}, submittedOwners: new Set(),
    timer: null, pingTimer: null, deadline: 0, solo: false, started: false,
    battleFighters: null, bossEnemy: null, minionEnemies: [], displayState: null,
    playing: false, needsRoundStart: false, pendingTurnStart: null, rewardsGranted: false, exiting: false,
    submittedOwnersAll: new Set(), retiredOwners: new Set(), lastResultTurn: 0,
    disconnected: false, aborted: false, disconnectCode: 0,
    bots: [], botParties: null, botPartiesError: '', botPartiesLoading: false, lastStamp: null,
  };
  coopSession = session;
  coopLobbyTab = 'pick';
  const ws = new WebSocket(coopWsUrl(code));
  session.ws = ws;
  // 周CD: 切断(close)側と同じく接続の同一性を見る。部屋を閉じてすぐ
  // 別の部屋へ入ると、古い接続に遅れて届いた通知が新しいセッションの
  // メンバー・画面を書き換えていた。
  ws.addEventListener('open', () => { if (coopSession === session) coopStartPing(session); });
  ws.addEventListener('message', (event) => { if (coopSession === session) coopOnMessage(event.data); });
  ws.addEventListener('close', (event) => {
    // 2026/12/26修正(周DF): 古い接続のclose理由を新しい部屋へ出さない
    // (message/open/error側の同一性チェックの横展開漏れ)。
    if (coopSession !== session) return;
    // H-7: ロビー・戦闘中とも、無言で固まらないよう切断表示と離脱導線を出す
    const closeReason = event.code === 1007 ? '部屋コードが正しくありません。' : event.code === 1008 ? 'その部屋は満員です。' : '';
    if (closeReason) showToast(closeReason);
    coopHandleDisconnect(session, (event && typeof event.code === 'number') ? event.code : 0);
  });
  ws.addEventListener('error', () => {
    if (coopSession === session && !session.disconnected) showToast('接続に失敗しました');
  });
  coopRenderLobby();
}

/**
 * H-7: 接続が切れたときの処理。ロビー待機中は切断表示＋離脱導線、
 * 戦闘中は異常終了として扱い報酬を付与せずに離脱できるようにする。
 * 既に勝敗が確定している場合は結果表示の流れを邪魔しない。
 */
function coopHandleDisconnect(session: CoopSession, code: number): void {
  coopStopPing(session);
  if (coopSession !== session || session.solo || session.exiting || session.disconnected) return;
  session.disconnected = true;
  session.disconnectCode = code;
  if (session.timer !== null) { window.clearInterval(session.timer); session.timer = null; }
  if (session.started) {
    if (session.state && session.state.finished) return;
    session.aborted = true;
    session.playing = false;
    // 2026/12/24 修正(周N): 再生中に切断すると再生終了時の待機復帰が
    // 走らず、強調で前に出た味方がそのまま残った。切断表示の前に戻す。
    coopCloseStampBar(); // 周BJ: 切断パネルの裏にスタンプ欄を残さない
    coopResetAllyHighlight();
    // 2026/12/25 修正(周V): 切断で異常終了した戦闘も、敵・しもべ含め
    // 決着戻しで待機へ戻す(ため光・構え盾・状態表示をパネルの裏に残さない)。
    if (typeof (window as any).settleBattleEndPoses === 'function') (window as any).settleBattleEndPoses();
    coopShowBattleDisconnectPanel(code);
    return;
  }
  coopRenderDisconnected(code);
}

/** H-7: 戦闘中の切断パネル(報酬は付与しない) */
function coopShowBattleDisconnectPanel(code: number): void {
  const root = coopEnsureBattleChrome();
  if (!root) { showToast('接続が切れました'); return; }
  root.style.display = '';
  let panel = document.getElementById('coop-disconnect-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'coop-disconnect-panel';
    panel.className = 'coop-result-panel coop-disconnect-panel';
    root.append(panel);
  }
  panel.textContent = '';
  const card = document.createElement('div');
  card.className = 'coop-result-card tag-panel coop-disconnect-card';
  const h = document.createElement('h2');
  h.className = 'coop-disconnect-title';
  h.textContent = code === 1007 ? '部屋コードが正しくありません' : '接続が切れました';
  card.append(h);
  card.append(coopP('通信が切れたため、戦闘を続けられません。'));
  const btnRow = document.createElement('div');
  btnRow.className = 'coop-result-buttons';
  const lobbyBtn = document.createElement('button');
  lobbyBtn.type = 'button';
  lobbyBtn.className = 'btn';
  lobbyBtn.textContent = 'ロビーへ戻る';
  lobbyBtn.addEventListener('click', () => {
    coopExitBattleScreen();
    if (typeof (window as any).openIslandOverlay === 'function') (window as any).openIslandOverlay();
    coopSession = null;
    coopResetLobbyGlobals();
    coopRenderLobby();
  });
  const islandBtn = document.createElement('button');
  islandBtn.type = 'button';
  islandBtn.className = 'btn';
  islandBtn.textContent = '島へ戻る';
  islandBtn.addEventListener('click', () => {
    coopExitBattleScreen();
    if (typeof (window as any).openIslandOverlay === 'function') (window as any).openIslandOverlay();
    coopClose();
  });
  btnRow.append(lobbyBtn, islandBtn);
  card.append(btnRow);
  panel.append(card);
  panel.style.display = 'flex';
}

/** H-7: ロビー待機中の切断表示 */
function coopRenderDisconnected(code: number): void {
  const overlay = coopEnsureEl();
  overlay.hidden = false;
  overlay.style.display = '';
  const body = document.getElementById('coop-body')!;
  body.textContent = '';
  body.append(coopLobbyHeader(coopBtn('とじる', () => coopClose(), 'btn coop-lobby-close-btn')));
  const panel = coopDiv('coop-disconnected');
  const title = document.createElement('p');
  title.className = 'coop-disconnected-title';
  title.textContent = code === 1007 ? '部屋コードが正しくありません' : code === 1008 ? 'その部屋は満員です' : code === 1013 ? 'メンテナンス中です' : '接続が切れました';
  panel.append(title);
  const text = document.createElement('p');
  text.className = 'coop-lobby-p';
  text.textContent = code === 1007
    ? 'コードを確かめて、もう一度入力してください。'
    : code === 1008
      ? '少し待ってから、もう一度参加してください。'
      : code === 1013
        ? 'しばらく待ってから、もう一度試してください。'
        : '通信が切れました。もう一度部屋を作るか、参加し直してください。';
  panel.append(text);
  const btnRow = coopDiv('coop-result-buttons');
  btnRow.append(coopBtn('ロビーへ戻る', () => {
    coopSession = null;
    coopResetLobbyGlobals();
    coopRenderLobby();
  }, 'btn'));
  btnRow.append(coopBtn('島へ戻る', () => coopClose(), 'btn'));
  panel.append(btnRow);
  body.append(panel);
}

function coopStartSolo(bossKey?: string, format?: 'single' | 'party'): void {
  if (!coopRequireVersus()) return;
  // 周AH: 前のセッション(結果画面からの再挑戦含む)を閉じてから作り直す
  if (coopSession) coopClose();
  const session: CoopSession = {
    ws: null, code: 'SOLO', myId: 'm1', hostId: 'm1', members: ['m1'],
    format: coopNewSessionFormat(format), difficulty: bossKey || 'easy',
    readyFighters: {}, readyAvailable: {}, selectedFighterIdx: [], displayNames: { m1: coopMyDisplayName() },
    state: null, myCommands: {}, collectedCommands: {}, submittedOwners: new Set(),
    timer: null, pingTimer: null, deadline: 0, solo: true, started: false,
    battleFighters: null, bossEnemy: null, minionEnemies: [], displayState: null,
    playing: false, needsRoundStart: false, pendingTurnStart: null, rewardsGranted: false, exiting: false,
    submittedOwnersAll: new Set(), retiredOwners: new Set(), lastResultTurn: 0,
    disconnected: false, aborted: false, disconnectCode: 0,
    bots: [], botParties: null, botPartiesError: '', botPartiesLoading: false, lastStamp: null,
  };
  coopSession = session;
  coopLobbyTab = 'pick';
  const fighters = coopMyFighters();
  coopLobbySelectedFighter = fighters[0] || null;
  const picked = session.format === 'single' ? fighters.slice(0, 1) : fighters.slice(0, 4);
  session.selectedFighterIdx = picked.map((f) => fighters.indexOf(f));
  session.readyFighters.m1 = picked.map((f) => coopFighterSnapshot(f, 'm1'));
  session.readyAvailable.m1 = fighters.length;
  coopRenderLobby();
}

function coopOnMessage(raw: string): void {
  if (!coopSession) return;
  let msg: any;
  try { msg = JSON.parse(raw); } catch (err) { return; }
  const s = coopSession;
  // 周CD: 切断後に遅れて届いた通知で切断パネルをロビー表示へ
  // 上書きしない(周BJの遅延通知ガードのサーバー通知版)。
  if (s.disconnected) return;
  if (msg.type === 'rejected') {
    // サーバーからの入室拒否（切断コードが届かない経路があるため先にメッセージで来る）
    const text = msg.code === 1008 ? 'その部屋は満員です。'
      : msg.code === 1007 ? '部屋コードが正しくありません。'
      : msg.code === 1013 ? 'メンテナンス中です。しばらく待ってから試してください。'
      : '部屋に入れませんでした。';
    // メンテナンス中はロビーを閉じず、コードを残したまま再試行できるようにする
    if (msg.code === 1013) { coopRenderDisconnected(1013); showToast(text); return; }
    coopClose();
    showToast(text);
    return;
  }
  if (msg.type === 'joined') {
    s.myId = msg.you;
    s.hostId = msg.host;
    s.members = msg.members || [];
    s.displayNames[s.myId] = coopMyDisplayName();
    coopSend({ kind: 'hello', displayName: coopMyDisplayName() });
    if (coopIsHost()) coopBroadcastSettings();
    coopRenderLobby();
    return;
  }
  if (msg.type === 'member_joined') {
    s.members = msg.members || s.members;
    if (coopIsHost()) {
      // 2026/12/10 追加(ボット参戦): 人が増えて枠を超えたボットは外す
      coopTrimBotsToSlots();
      coopBroadcastSettings();
    }
    // 2026/12/15 修正(第3周): 戦闘中に新しいメンバーが入ると戦闘画面へ
    // ロビーが重なっていた。戦闘中は情報バーだけ更新する。
    if (s.started) coopUpdateInfoBar();
    else coopRenderLobby();
    return;
  }
  if (msg.type === 'member_left') {
    s.members = msg.members || s.members;
    s.hostId = msg.host || s.hostId;
    // H-7: 自分だけが残った場合は自分がホスト(サーバー通知の欠けへの防御)
    if (s.members.length === 1 && s.members[0] === s.myId) s.hostId = s.myId;
    delete s.readyFighters[msg.member];
    if (s.readyAvailable) delete s.readyAvailable[msg.member];
    if (s.readyAfterFinish) s.readyAfterFinish.delete(msg.member);
    if (msg.hostChanged && s.started && !coopIsHost()) {
      // H-7: ゲスト側にもホスト交代が分かるようにする(戦闘は新しいホストで続く)
      showToast('ホストが変わりました');
      coopUpdateInfoBar();
    }
    if (msg.hostChanged && coopIsHost() && s.started && s.state && !s.state.finished) {
      showToast('ホストを引き継ぎました');
      // 再生中なら再生が終わってから次のターンを始める(再生完了時にホスト判定で進む)
      if (!s.playing) {
        s.needsRoundStart = true;
        coopHostBeginTurn();
      }
    } else if (s.started && coopIsHost() && s.state && !s.state.finished) {
      // 抜けた人のキャラはぼうぎょ扱いで続行する(リタイア済みの人は離脱のまま)
      s.submittedOwners.add(msg.member);
      s.submittedOwnersAll.add(msg.member);
      coopBroadcastSubmitted();
      coopUpdateInfoBar();
      coopHostMaybeResolve();
    } else if (s.started) {
      // 周AH: ゲスト側は退出後も情報バーが古い人数・選択状態のままだった
      s.submittedOwnersAll.delete(msg.member);
      coopUpdateInfoBar();
    } else {
      coopRenderLobby();
    }
    return;
  }
  if (msg.type === 'relay') {
    coopOnRelay(msg.from, msg.data);
  }
  // H-9: 未知のtype(将来のサーバー通知等)は無視する
}

/**
 * H-4: ホスト権限・所有権チェック。from はサーバーが接続ごとに刻むため信頼できる。
 * - settings / start / turn_start / turn_result / submitted はホスト発だけ受理する
 *   (hostId 未確定の間は無視する)。ゲストの turn_result 偽装で報酬を付与させない。
 * - commands は送信者自身の fighter への行動だけ格納する。
 * - ready は人数・数値の上限で切り捨て、所有者は送信者に固定する。
 * - turn_result は現在のターンと整合するものだけ再生する。
 */
const COOP_HOST_ONLY_KINDS = new Set(['settings', 'start', 'turn_start', 'turn_result', 'submitted', 'retire_notice']);

function coopOnRelay(from: string, data: any): void {
  if (!coopSession || !data || typeof data !== 'object') return;
  const s = coopSession;
  if (typeof from !== 'string' || !from) return;
  if (COOP_HOST_ONLY_KINDS.has(data.kind) && (!s.hostId || from !== s.hostId)) return;
  switch (data.kind) {
    case 'hello':
      s.displayNames[from] = String(data.displayName || from).slice(0, 64);
      if (coopIsHost()) coopBroadcastSettings();
      if (!s.started) coopRenderLobby();
      break;
    case 'settings':
      // 周BJ: 切断後に遅れて届いた設定で切断画面の裏を書き換えない
      if (s.aborted) return;
      if (!coopIsHost()) {
        // 既存のパーティ戦の部屋(旧クライアントのホスト)に入った場合は
        // 形式をそのまま受け付け、戦闘が壊れないようにする。新規部屋は
        // coopNewSessionFormat で常に1体編成になる。
        const nextFormat = data.format === 'single' ? 'single' : 'party';
        const formatChanged = s.format !== nextFormat;
        s.format = nextFormat;
        s.difficulty = String(data.difficulty || 'easy').slice(0, 32);
        // 2026/12/10 追加(ボット参戦): ボット一覧を受け取る(検証つき)
        s.bots = coopSanitizeBots(data.bots, s.members.length);
        for (const b of s.bots) s.displayNames[b.owner] = b.displayName;
        if (formatChanged && !s.started) coopClearMyReady();
        if (!s.started) coopRenderLobby();
      }
      break;
    case 'ready': {
      if (s.aborted) return; // 周BJ: 切断後の遅延準備を受け付けない
      if (s.members.length && !s.members.includes(from)) return;
      // 周AH: 決着後に届いた準備は再戦用の新しい準備として控え、結果画面から
      // ロビーへ戻るときに消さない。相手が先に決着してロビーへ戻った場合は
      // こちらがまだ決着再生中でも afterFinish の印で分かる。
      s.readyFighters[from] = coopSanitizeReadyFighters(data.fighters, from, s.format);
      if (s.started && ((s.state && s.state.finished) || data.afterFinish === true)) {
        if (!s.readyAfterFinish) s.readyAfterFinish = new Set();
        if (s.readyFighters[from].length) s.readyAfterFinish.add(from);
        else s.readyAfterFinish.delete(from);
      }
      (s.readyAvailable = s.readyAvailable || {})[from] = (typeof data.available === 'number' && Number.isFinite(data.available)) ? Math.max(0, Math.min(16, Math.floor(data.available))) : s.readyFighters[from].length;
      if (data.displayName) s.displayNames[from] = String(data.displayName).slice(0, 64);
      if (!s.started) coopRenderLobby();
      break;
    }
    case 'start': {
      if (s.started || s.disconnected || s.aborted) return;
      const state = coopSanitizeStartState(data.state, s.members, s.format);
      if (!state) return;
      s.started = true;
      s.state = state;
      s.lastResultTurn = 0;
      coopEnterBattleScreen();
      break;
    }
    case 'turn_start': {
      // 周BJ: 切断後に遅れて届いたターン開始で切断画面の裏に選択を開かない
      if (!s.started || !s.state || s.aborted) return;
      // 2026/12/15 修正(第3周): 終了済み戦闘へ古いturn_startが届いても
      // 未終了状態へ戻さない(勝利表示が敗北へ上書きされる競合の防止)。
      if (s.state.finished) return;
      const nextState = coopSanitizeAuthorityState(data.state, s.state);
      if (!nextState) return;
      // ターン整合: 現在と同じか、次のターンだけ受け付ける(古い・飛びすぎた状態は捨てる)
      if (typeof nextState.turn !== 'number' || (nextState.turn !== s.state.turn && nextState.turn !== s.state.turn + 1)) return;
      if (nextState.fighters.length !== s.state.fighters.length) return;
      // 2026/12/15 修正(第3周): ホスト交代で同じターンが再配布されると、
      // 提出済みゲストのコマンドは消えるのに選択UIが開かず60秒止まっていた。
      // 提出済みだった場合は再選択を開く(未提出の人は選択中のまま)。
      const reselect = s.submittedOwnersAll.has(s.myId) || Object.keys(s.myCommands).length > 0;
      s.myCommands = {};
      s.submittedOwnersAll = new Set();
      if (s.playing) {
        // 再生が終わってから次のターンを始める
        s.pendingTurnStart = nextState;
        break;
      }
      s.state = nextState;
      coopSyncFromAuthority(nextState);
      coopStartTimer();
      if (s.needsRoundStart || reselect) {
        s.needsRoundStart = false;
        if (typeof (window as any).startRound === 'function') (window as any).startRound();
      }
      coopUpdateInfoBar();
      break;
    }
    case 'commands':
      if (coopIsHost() && s.state && !s.state.finished && !s.aborted && data.turn === s.state.turn) {
        if (s.members.length && !s.members.includes(from)) return;
        for (const action of Array.isArray(data.actions) ? data.actions : []) {
          if (!action || typeof action !== 'object') continue;
          const idx = action.fighter;
          if (typeof idx !== 'number' || !Number.isInteger(idx)) continue;
          const fighter = s.state.fighters[idx];
          // H-4: 他人の fighter への行動は捨てる
          if (!fighter || fighter.owner !== from) continue;
          const act = (action.action === 'skill' || action.action === 'guard') ? action.action : 'attack';
          s.collectedCommands[idx] = { action: act, target: (typeof action.target === 'string') ? action.target.slice(0, 32) : undefined };
        }
        s.submittedOwners.add(from);
        s.submittedOwnersAll.add(from);
        coopBroadcastSubmitted();
        coopUpdateInfoBar();
        coopHostMaybeResolve();
      }
      break;
    case 'submitted':
      // 周AH: 決着後の提出済み通知で結果画面裏の情報バーを書き換えない
      // 周BJ: 未開始・切断後の遅延通知も同じく受け付けない
      if (!s.started || s.aborted || (s.state && s.state.finished)) return;
      s.submittedOwnersAll = new Set(
        (Array.isArray(data.owners) ? data.owners.map(String) : [])
          // 2026/12/10 追加(ボット参戦): ボットの提出済み表示も受け取る
          .filter((owner: string) => !s.members.length || s.members.includes(owner) || COOP_BOT_OWNER_RE.test(owner)),
      );
      coopUpdateInfoBar();
      break;
    case 'turn_result': {
      // H-7: 切断で異常終了した戦闘では結果を受け付けない(報酬を付与しない)
      if (!s.started || !s.state || s.state.finished || s.aborted) return;
      const postState = coopSanitizeAuthorityState(data.state, s.state);
      if (!postState) return;
      // ターン整合: 解決後のターンは現在のターン+1。重複・古い結果も捨てる
      if (postState.turn !== s.state.turn + 1 || postState.turn <= s.lastResultTurn) return;
      if (postState.bossKey !== s.state.bossKey) return;
      if (postState.fighters.length !== s.state.fighters.length) return;
      s.lastResultTurn = postState.turn;
      const preState = coopCloneState(s.state);
      void coopPlayEvents(coopSanitizeEvents(data.events), preState, postState);
      break;
    }
    case 'retire':
      // 2026/12/09 追加(戦闘リタイア): 離脱は送信者本人にだけ効く。ホストが確定して全員へ知らせる
      if (coopIsHost() && s.started && s.state && !s.state.finished) {
        if (s.members.length && !s.members.includes(from)) return;
        coopHostMarkRetired(from);
      }
      break;
    case 'retire_notice': {
      // ホストが確定した離脱を全員へ知らせる。再生中でも消えないようセッション側にも控える
      if (!s.started || !s.state) return;
      // 周BJ: 決着・切断後に遅れて届いた離脱通知で結果画面の裏の
      // 表示を再配置しない(勝利後にボス表示が戻る余地があった)。
      // 決着を知らせる通知(data.finished)は未決着のときだけ下で受ける。
      if (s.aborted || s.state.finished) return;
      const owner = String(data.owner || '');
      if (!owner) return;
      if (s.members.length && !s.members.includes(owner)) return;
      coopApplyRetiredOwner(owner, true);
      // 2026/12/15 修正(第3周): 既に勝敗が確定している場合は上書きしない。
      // ホスト交代の狭い競合で勝利表示が敗北へ変わる場合があった。
      if (data.finished && !s.state.finished) {
        s.state.finished = true;
        s.state.victory = false;
        if (!s.playing) coopFinishBattle();
      }
      break;
    }
    case 'stamp': {
      const stampText = String(data.stamp || '').slice(0, 32);
      coopShowStamp(from, stampText);
      // 2026/12/10 追加(ボット参戦): ホストはスタンプを控えてボットの行動へ反映する
      coopRecordStamp(from, stampText);
      break;
    }
    default:
      // H-9: 未知のkindは無視する
      break;
  }
}

function coopHostStartBattle(): void {
  const s = coopSession;
  // 周AH: 開始ボタンの二重押し・切断後の開始で戦闘を作り直さない
  if (!s || s.started || s.disconnected || s.aborted) return;
  // H-4: 開始時も形式×人数の上限で切り捨てる(ready 受信時の検証と二重に効かせる)
  const fighters: CoopFighterState[] = [];
  for (const member of s.members) {
    fighters.push(...coopSanitizeReadyFighters(s.readyFighters[member] || [], member, s.format));
  }
  // 2026/12/10 追加(ボット参戦): ボットの味方を加える(枠内・形式の上限で切り捨て)。
  // ボットは味方の総数に数えるため、ボスの人数連動にもそのまま効く。
  coopTrimBotsToSlots();
  coopTrimBotsOutOfBand();
  const botOwners: string[] = [];
  const botNames: Record<string, string> = {};
  for (const bot of s.bots) {
    const botFighters = coopBotFightersFromParty(bot.fighters, bot.owner, bot.displayName, s.format);
    if (!botFighters.length) continue;
    botOwners.push(bot.owner);
    botNames[bot.owner] = bot.displayName;
    fighters.push(...botFighters);
  }
  fighters.splice(16);
  if (!fighters.length) { showToast('参加キャラがいません'); return; }
  // WS受信上限64KB対策: start/turn_result が上限を超えて切断されないよう、
  // 全員の fighters を予算内(お絵かき画像から落とす)に収めてから開始する
  s.state = coopInitialState(s.difficulty, coopApplySnapshotBudget(fighters, 45000));
  s.state.botOwners = botOwners;
  s.state.botNames = botNames;
  s.started = true;
  coopSend({ kind: 'start', state: s.state });
  coopEnterBattleScreen();
  coopHostBeginTurn();
}

function coopHostBeginTurn(): void {
  const s = coopSession;
  if (!s || !s.state || s.state.finished) return;
  s.collectedCommands = {};
  s.submittedOwners = new Set();
  s.submittedOwnersAll = new Set();
  s.myCommands = {};
  // 部屋を抜けた人のキャラはぼうぎょ扱いで続行する(提出済みとして扱う)
  // 2026/12/09 追加(戦闘リタイア): 離脱した人のキャラは戦闘から外れているので、提出済みとして待たない
  // 2026/12/10 追加(ボット参戦): ボットは即時決定のため提出済みとして扱い、選択待ちにしない
  s.state.fighters.forEach((f) => {
    if (f.isBot || !s.members.includes(f.owner) || f.retired || s.retiredOwners.has(f.owner)) {
      s.submittedOwners.add(f.owner);
      s.submittedOwnersAll.add(f.owner);
    }
  });
  coopSend({ kind: 'turn_start', state: s.state });
  coopStartTimer();
  if (s.needsRoundStart) {
    s.needsRoundStart = false;
    coopSyncFromAuthority(s.state);
    if (typeof (window as any).startRound === 'function') (window as any).startRound();
  }
  coopUpdateInfoBar();
  coopHostMaybeResolve();
}

function coopHostMaybeResolve(): void {
  const s = coopSession;
  if (!s || !s.state || s.state.finished || !coopIsHost() || s.playing) return;
  const aliveOwners = new Set(s.state.fighters.filter((f) => coopFighterActive(f)).map((f) => f.owner));
  const allSubmitted = Array.from(aliveOwners).every((owner) => owner === s.myId
    ? coopMyCommandsComplete()
    : s.submittedOwners.has(owner));
  if (allSubmitted) coopHostResolve();
}

function coopMyCommandsComplete(): boolean {
  const s = coopSession;
  if (!s || !s.state) return false;
  return s.state.fighters.every((f, i) => f.owner !== s.myId || !coopFighterActive(f) || !!s.myCommands[i]);
}

function coopHostResolve(): void {
  const s = coopSession;
  if (!s || !s.state || s.state.finished || s.playing) return;
  if (s.timer !== null) { window.clearInterval(s.timer); s.timer = null; }
  const preState = coopCloneState(s.state);
  // 2026/12/10 追加(ボット参戦): ボットの行動は解決時に決める
  // (コマンド選択中に押されたスタンプをこのターンへ反映するため)
  const botCommands = coopBotCommandsForTurn(s.state, coopCurrentStamp(s), () => Math.random());
  const commands: Record<number, { action: string; target?: string }> = { ...s.collectedCommands, ...s.myCommands, ...botCommands };
  const events = coopResolveTurn(s.state, commands);
  s.lastResultTurn = s.state.turn;
  coopSend({ kind: 'turn_result', events, state: s.state });
  void coopPlayEvents(events, preState, s.state);
}

function coopStartTimer(): void {
  const s = coopSession;
  if (!s) return;
  if (s.timer !== null) window.clearInterval(s.timer);
  s.deadline = Date.now() + 60000;
  // loop36: 1人で挑戦(solo)は相手がいないのに、縦持ちゲート裏でも
  // コマンド制限60秒が実時間で消費され、横に戻すと時間切れ解決していた
  // (アリーナloop28と同じ。相手のいる協力・対戦は従来どおり実時間)。
  // loop38: soloのタブ非表示でも期限だけ過ぎて戻った瞬間に時間切れ
  // 解決していた。soloに限り非表示中も保留する(制限60秒自体は不変)。
  let coopTimerLastTickAt = Date.now();
  const tick = () => {
    const nowMs = Date.now();
    const portraitBlocked = (typeof (window as any).isPortraitOrientationBlocked === 'function'
      && (window as any).isPortraitOrientationBlocked())
      || (typeof document !== 'undefined' && document.hidden);
    if (s.solo && portraitBlocked) s.deadline += Math.max(0, nowMs - coopTimerLastTickAt);
    coopTimerLastTickAt = nowMs;
    const el = document.getElementById('coop-info-timer');
    const left = Math.max(0, Math.ceil((s.deadline - Date.now()) / 1000));
    if (el) el.textContent = `残り ${left} 秒`;
    if (left <= 0) {
      if (s.timer !== null) window.clearInterval(s.timer);
      s.timer = null;
      if (coopIsHost() && s.state && !s.state.finished) coopHostResolve();
    }
  };
  tick();
  s.timer = window.setInterval(tick, 500);
}

/** 自分のコマンドが全員分そろったとき、通常戦闘側(resolveRound)から呼ばれる */
function coopSubmitLocalCommands(intents: Array<{ fighterIndex: number; action: string; targetRef: string }>): void {
  const s = coopSession;
  if (!s || !s.state) return;
  s.myCommands = {};
  for (const intent of intents) {
    s.myCommands[intent.fighterIndex] = { action: intent.action, target: intent.targetRef };
    const fighter = coopFighterAt(intent.fighterIndex);
    if (fighter && intent.action === 'guard') fighter.defending = true;
  }
  s.submittedOwnersAll.add(s.myId);
  if (typeof (window as any).updateAllyHpList === 'function') (window as any).updateAllyHpList();
  coopSetWaitingStatus('コマンド送信済み。全員の選択を待っています……');
  coopUpdateInfoBar();
  if (!s.solo) {
    coopSend({
      kind: 'commands',
      turn: s.state.turn,
      actions: intents.map((i) => ({ fighter: i.fighterIndex, action: i.action, target: i.targetRef })),
    });
  }
  if (coopIsHost()) {
    coopBroadcastSubmitted();
    coopHostMaybeResolve();
  }
}

function coopBroadcastSubmitted(): void {
  const s = coopSession;
  if (!s) return;
  coopSend({ kind: 'submitted', owners: Array.from(s.submittedOwnersAll) });
}

function coopSetWaitingStatus(text: string): void {
  if (typeof (window as any).setBattleActionStatus === 'function') {
    (window as any).setBattleActionStatus(text);
  }
}

/** 通常戦闘側(startRound)から呼ばれる: 自分が操作するFighterだけに絞る */
function coopLocalFighters(fighters: any[]): any[] {
  if (!coopSession) return fighters;
  return fighters.filter((f) => f && f.coopOwner === coopSession!.myId);
}

function coopOnRoundStart(): void {
  coopUpdateInfoBar();
}

(window as any).coopSubmitLocalCommands = coopSubmitLocalCommands;
(window as any).coopLocalFighters = coopLocalFighters;
(window as any).coopOnRoundStart = coopOnRoundStart;

// ---- 戦闘画面の協力UI(情報バー・スタンプ・結果パネル) ----

let coopChromeEl: HTMLElement | null = null;
let coopStampBubbleTimer: number | null = null;
let coopStampBubbleSeq = 0; // loop34: 縦持ち保留タイマーはclearTimeoutで止め切れないため世代で弾く

/** 周BJ: スタンプを送れるのは戦闘中だけ(決着・切断・ロビーでは送らない) */
function coopCanSendStamp(s: CoopSession | null): boolean {
  return !!s && s.started && !s.aborted && !!s.state && !s.state.finished;
}

/** 周BJ: スタンプ欄を閉じて開閉表示も戻す(決着・切断・画面終了で共通) */
function coopCloseStampBar(): void {
  const stampBar = document.getElementById('coop-stamp-bar');
  if (stampBar) stampBar.hidden = true;
  const stampToggle = document.getElementById('coop-stamp-toggle');
  if (stampToggle) {
    stampToggle.setAttribute('aria-expanded', 'false');
    stampToggle.classList.remove('is-open');
  }
}

function coopEnsureBattleChrome(): HTMLElement | null {
  if (coopChromeEl) return coopChromeEl;
  const stageWrap = document.getElementById('battle-stage-wrap');
  const overlayEl = document.getElementById('battle-overlay');
  if (!stageWrap || !overlayEl) return null;
  const root = document.createElement('div');
  root.id = 'coop-battle-chrome';
  root.style.display = 'none';

  const infoBar = document.createElement('div');
  infoBar.id = 'coop-info-bar';
  infoBar.className = 'coop-info-bar';
  root.append(infoBar);

  // 2026/12/10 修正(協力16体の画面崩れ): スタンプ欄は常時表示だとリタイアボタンと
  // 重なり戦闘画面も覆っていたため、開閉式にする。トグルはリタイアボタンの上に置き、
  // パネルはその上へ開く。送信経路(coopShowStamp/coopRecordStamp/coopSend)は従来どおり。
  const stampToggle = document.createElement('button');
  stampToggle.type = 'button';
  stampToggle.id = 'coop-stamp-toggle';
  stampToggle.className = 'btn coop-stamp-toggle';
  stampToggle.innerHTML = `<span class="coop-stamp-toggle-art" aria-hidden="true">${coopStampSvg('ありがとう')}</span><span>スタンプ</span>`;
  stampToggle.setAttribute('aria-label', 'スタンプを送る');
  stampToggle.setAttribute('aria-expanded', 'false');
  stampToggle.setAttribute('aria-controls', 'coop-stamp-bar');
  root.append(stampToggle);

  const stampBar = document.createElement('div');
  stampBar.id = 'coop-stamp-bar';
  stampBar.className = 'coop-stamp-bar';
  stampBar.hidden = true;
  stampToggle.addEventListener('click', () => {
    // 周BJ: 決着・切断後はスタンプ欄を開けない
    if (!coopCanSendStamp(coopSession)) { coopCloseStampBar(); return; }
    const open = !!stampBar.hidden;
    stampBar.hidden = !open;
    stampToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    stampToggle.classList.toggle('is-open', open);
  });
  for (const stamp of COOP_STAMPS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn coop-stamp-btn coop-stamp-tone-${coopStampArt(stamp).tone}`;
    btn.dataset.stamp = stamp;
    btn.title = stamp;
    btn.setAttribute('aria-label', `${stamp}のスタンプを送る`);
    btn.innerHTML = `<span class="coop-stamp-art" aria-hidden="true">${coopStampSvg(stamp)}</span><span class="coop-stamp-label">${escapeHtml(stamp)}</span>`;
    btn.addEventListener('click', () => {
      // 周BJ: 決着・切断後に開いたままの欄からも送信しない
      if (!coopSession || !coopCanSendStamp(coopSession)) { coopCloseStampBar(); return; }
      coopShowStamp(coopSession.myId, stamp);
      // 2026/12/10 追加(ボット参戦): 自分のスタンプもボット反応用に控える(ホストのみ効く)
      coopRecordStamp(coopSession.myId, stamp);
      coopSend({ kind: 'stamp', stamp });
      // 送ったら閉じて、戦闘画面をすぐ見通せるようにする
      stampBar.hidden = true;
      stampToggle.setAttribute('aria-expanded', 'false');
      stampToggle.classList.remove('is-open');
    });
    stampBar.append(btn);
  }
  root.append(stampBar);

  const bubble = document.createElement('div');
  bubble.id = 'coop-stamp-bubble';
  bubble.className = 'coop-stamp-bubble';
  bubble.setAttribute('role', 'status');
  bubble.setAttribute('aria-live', 'polite');
  bubble.style.display = 'none';
  root.append(bubble);

  const result = document.createElement('div');
  result.id = 'coop-result-panel';
  result.className = 'coop-result-panel';
  result.style.display = 'none';
  root.append(result);

  stageWrap.append(root);
  coopChromeEl = root;
  return root;
}

function coopShowBattleChrome(): void {
  const root = coopEnsureBattleChrome();
  if (!root) return;
  root.style.display = '';
  // 2026/12/10 追加(協力16体): 敵HPバー等の上部表示を情報バーの下へ寄せるための目印。
  // コマンド欄側(総攻撃ボタンのはみ出し対策)にも効かせるため overlay にも付ける。
  const stageWrap = document.getElementById('battle-stage-wrap');
  if (stageWrap) stageWrap.classList.add('coop-battle-active');
  const overlayEl = document.getElementById('battle-overlay');
  if (overlayEl) overlayEl.classList.add('coop-battle-active');
  const stampBar = document.getElementById('coop-stamp-bar');
  if (stampBar) stampBar.hidden = true;
  const stampToggle = document.getElementById('coop-stamp-toggle');
  if (stampToggle) {
    stampToggle.setAttribute('aria-expanded', 'false');
    stampToggle.classList.remove('is-open');
  }
  const result = document.getElementById('coop-result-panel');
  if (result) result.style.display = 'none';
  const disconnect = document.getElementById('coop-disconnect-panel');
  if (disconnect) disconnect.style.display = 'none';
  // 周CD: 前回のスタンプ吹き出しを表示状態のまま次の戦闘へ残さない
  const stampBubble = document.getElementById('coop-stamp-bubble');
  if (stampBubble) stampBubble.style.display = 'none';
}

function coopHideBattleChrome(): void {
  if (coopChromeEl) coopChromeEl.style.display = 'none';
  const stageWrap = document.getElementById('battle-stage-wrap');
  if (stageWrap) stageWrap.classList.remove('coop-battle-active');
  const overlayEl = document.getElementById('battle-overlay');
  if (overlayEl) overlayEl.classList.remove('coop-battle-active');
  coopStampBubbleSeq++; // loop34: 保留中の古い消去が次のスタンプを消さないように
  if (coopStampBubbleTimer !== null) { window.clearTimeout(coopStampBubbleTimer); coopStampBubbleTimer = null; }
  // loop32: 表示中に戦闘が終わるとタイマーだけ消え、吹き出しがblockのまま
  // 残って次の協力戦闘の開始直後に古いスタンプが出続けていた
  const stampBubble = document.getElementById('coop-stamp-bubble');
  if (stampBubble) stampBubble.style.display = 'none';
  coopCloseStampBar(); // 周BJ: 開いたままのスタンプ欄を次の戦闘へ残さない
  // 2026/12/26修正(周CO): 結果・切断パネルは共通の焦点範囲に入ったため、
  // クロームを隠すときにパネル自体も畳んで閉じ遷移(焦点の戻し)を起こす。
  // 親だけ隠すと display:flex のまま残り、焦点が隠れたボタンに残っていた。
  const coopResultPanel = document.getElementById('coop-result-panel');
  if (coopResultPanel) coopResultPanel.style.display = 'none';
  const coopDisconnectPanel = document.getElementById('coop-disconnect-panel');
  if (coopDisconnectPanel) coopDisconnectPanel.style.display = 'none';
}

function coopMemberStatusText(owner: string): string {
  const s = coopSession;
  if (!s || !s.state) return '';
  const mine = s.state.fighters.filter((f) => f.owner === owner);
  // 2026/12/09 追加(戦闘リタイア): 離脱した人は「選択済み」ではなく離脱と出す
  if (s.retiredOwners.has(owner) || (mine.length && mine.every((f) => f.retired))) return '離脱';
  if (mine.length && mine.every((f) => f.hp <= 0)) return '戦闘不能';
  if (s.playing) return '行動中';
  return s.submittedOwnersAll.has(owner) ? '選択済み' : '選択中……';
}

function coopUpdateInfoBar(): void {
  const bar = document.getElementById('coop-info-bar');
  const s = coopSession;
  if (!bar || !s) return;
  // 2026/12/16 修正(loop13): 情報バーは innerHTML で作り直すため、シールド
  // ゲージの要素も毎回新規になり width の transition が効いていなかった。
  // 既存のゲージ要素を控えて作り直し後に差し戻し、幅だけ更新する。
  const prevShieldGauge = bar.querySelector('.coop-shield-gauge');
  const infoNum = (v: any, min: number, max: number, fallback: number): number => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };
  const state = s.displayState || s.state;
  if (!state) { bar.textContent = ''; return; }
  const def = coopBossDef(state.bossKey);
  const chips: string[] = [];
  chips.push(`<span class="coop-info-chip">ターン ${Math.floor(infoNum(state.turn, 1, 9999, 1))}</span>`);
  if (def.gimmicks.includes('weakness')) {
    const weak = coopSafeWeakness(state);
    chips.push(`<span class="coop-info-chip coop-weak-chip element-${weak}">弱点：${COOP_ELEMENT_NAMES[weak]}（あと${Math.floor(infoNum(state.weaknessTurnsLeft, 0, 99, 0))}ターン）</span>`);
  } else {
    chips.push(`<span class="coop-info-chip element-${def.element}">属性：${COOP_ELEMENT_NAMES[def.element] || def.element}</span>`);
  }
  let shieldPct: number | null = null;
  if (state.shieldMax > 0) {
    const pct = Math.max(0, Math.min(100, Math.round((state.shield / state.shieldMax) * 100)));
    shieldPct = pct;
    // 2026/12/10 修正(協力16体): シールドは残量/最大を明示し、一目で読める形にする(数値自体は不変)
    chips.push(`<span class="coop-info-chip coop-shield-chip">${def.shieldName || 'シールド'} ${Math.round(infoNum(state.shield, 0, 1000000000, 0))}/${Math.round(infoNum(state.shieldMax, 0, 1000000000, 0))}<span class="coop-shield-gauge"><span class="coop-shield-fill" style="--shield-pct:${pct}%"></span></span></span>`);
  }
  if (state.chargeTurns === 0) chips.push(`<span class="coop-info-chip coop-charge-chip">${def.bigAttackName || '大技'}が来る！</span>`);
  else if (state.chargeTurns > 0) chips.push(`<span class="coop-info-chip coop-charge-chip">${def.chargeStartText || '力をためている……'}</span>`);
  if (state.phase2) chips.push('<span class="coop-info-chip coop-phase2-chip">怒り状態</span>');
  // loop23: 指名先が倒れた・離脱したら「狙っている」チップを残さない
  // (生成側の狙い直しはターン終了のため、再生中は表示側のHP/離脱で判定する)。
  const focusDisplay = state.focusIdx >= 0
    ? ((s.battleFighters && s.battleFighters[state.focusIdx]) || state.fighters[state.focusIdx])
    : null;
  if (focusDisplay && focusDisplay.hp > 0 && !focusDisplay.retired && !focusDisplay.coopRetired) {
    chips.push(`<span class="coop-info-chip">${escapeHtml(focusDisplay.name)} を狙っている</span>`);
  }
  const aliveMinionCount = state.minions.filter((m) => m.hp > 0).length;
  if (aliveMinionCount > 0) chips.push(`<span class="coop-info-chip">${def.minionName || 'しもべ'} ${aliveMinionCount}体</span>`);
  // 2026/12/10 修正(協力16体の画面崩れ): メンバー状態は「要約＋短いチップ」にする。
  // 従来は全員分を1つの折り返し行に流し込んでいたため、4人＋ボットで枠が重なって読めなかった。
  // 誰が選択中か・誰が離脱したかはチップで分かる形を保つ(全文は title に残す)。
  const shortStatus = (status: string): string => (
    status === '選択済み' ? '済'
      : status === '選択中……' ? '選択中'
        : status === '戦闘不能' ? '不能'
          : status
  );
  // 周AH: 戦闘開始後に入室した人は参加キャラを持たず選択できないため、
  // 情報バーの人数・選択済み分母に入れない(届かない分母になっていた)。
  const participatingOwners = new Set(state.fighters.map((f) => f.owner));
  const memberEntries = s.members.filter((m) => participatingOwners.has(m)).map((m) => ({
    name: s.displayNames[m] || m,
    suffix: m === s.myId ? '（自分）' : '',
    status: coopMemberStatusText(m),
    bot: false,
  }));
  // 2026/12/10 追加(ボット参戦): ボットも情報バーに出す(名前＋ボット印＋状態)
  const botEntries = (state.botOwners || []).map((owner) => ({
    name: (state.botNames && state.botNames[owner]) || s.displayNames[owner] || 'ボット',
    suffix: '（ボット）',
    status: coopMemberStatusText(owner),
    bot: true,
  }));
  const allEntries = [...memberEntries, ...botEntries];
  const doneCount = allEntries.filter((e) => e.status === '選択済み').length;
  // 2026/12/24 修正(周N): 離脱・戦闘不能の人は選択しないため、分母に
  // 入れると「選択済み」が全員分に届かない表示になっていた。
  const selectableCount = allEntries.filter((e) => e.status !== '離脱' && e.status !== '戦闘不能').length;
  const retiredCount = allEntries.filter((e) => e.status === '離脱').length;
  const downCount = allEntries.filter((e) => e.status === '戦闘不能').length;
  const summaryParts: string[] = [];
  if (s.playing) summaryParts.push('行動中');
  else summaryParts.push(`選択済み ${doneCount}/${selectableCount}人`);
  if (retiredCount > 0) summaryParts.push(`離脱 ${retiredCount}人`);
  if (downCount > 0) summaryParts.push(`戦闘不能 ${downCount}人`);
  const summary = `<span class="coop-member-summary">${summaryParts.join('・')}</span>`;
  const memberChips = allEntries.map((e) => {
    const cls = e.status === '選択済み' ? ' done' : e.status === '離脱' ? ' retired' : e.status === '戦闘不能' ? ' down' : '';
    const botCls = e.bot ? ' coop-bot-status' : '';
    return `<span class="coop-member-status${botCls}${cls}" title="${escapeHtml(e.name)}${e.suffix}：${e.status}"><span class="coop-member-name">${escapeHtml(e.name)}${e.suffix}</span><span class="coop-member-state">${shortStatus(e.status)}</span></span>`;
  }).join('');
  bar.innerHTML = `<span class="coop-info-enemy">${chips.join('')}</span><span class="coop-info-members">${summary}${memberChips}<span id="coop-info-timer" class="coop-info-timer"></span></span>`;
  // 2026/12/16 修正(loop13): 控えた旧ゲージ要素を新しい置き場へ差し戻し、
  // 幅だけ更新して transition を効かせる。残量表示は不変。
  if (prevShieldGauge && shieldPct !== null) {
    const newGauge = bar.querySelector('.coop-shield-gauge');
    if (newGauge && newGauge !== prevShieldGauge) {
      newGauge.replaceWith(prevShieldGauge);
      const fill = prevShieldGauge.querySelector('.coop-shield-fill') as HTMLElement | null;
      if (fill) {
        fill.style.setProperty('--shield-pct', `${shieldPct}%`);
        fill.style.width = `${shieldPct}%`;
      }
    }
  }
}

function coopShowStamp(from: string, stamp: string): void {
  const bubble = document.getElementById('coop-stamp-bubble');
  if (!bubble || !coopSession) return;
  // 周AH: 決着後・切断後に届いたスタンプを結果画面の上に残さない
  // 周CD: リタイア直後(画面終了中・接続を閉じるまで)に届いたスタンプも
  // 表示状態のまま残り、次の協力戦闘の開始直後に出得たため同じく止める。
  if (!coopSession.started || coopSession.aborted || coopSession.exiting
    || (coopSession.state && coopSession.state.finished)) return;
  // 周BJ: メンバーでない相手のスタンプは名前付きで出さない(記録側と同じ)
  if (coopSession.members.length && !coopSession.members.includes(from)) return;
  const senderName = coopSession.displayNames[from] || from;
  bubble.className = `coop-stamp-bubble coop-stamp-tone-${coopStampArt(stamp).tone}`;
  bubble.setAttribute('aria-label', `${senderName}：${stamp}`);
  bubble.innerHTML = `<span class="coop-stamp-bubble-art" aria-hidden="true">${coopStampSvg(stamp)}</span><span class="coop-stamp-bubble-text"><span class="coop-stamp-bubble-from">${escapeHtml(senderName)}：</span><span class="coop-stamp-bubble-label">${escapeHtml(stamp)}</span></span>`;
  bubble.style.display = 'flex';
  if (coopStampBubbleTimer !== null) window.clearTimeout(coopStampBubbleTimer);
  // loop34: 表示2600msが実時間で、縦持ちゲート裏で消えて横に戻すと読めなかった。
  // 保留タイマーで横向きの時間だけ数える(2600ms自体は不変)。世代で古い消去を弾く。
  const stampSeq = ++coopStampBubbleSeq;
  const stampHeld = (window as any).portraitHeldTimeout;
  const hideStamp = () => { if (stampSeq === coopStampBubbleSeq) bubble.style.display = 'none'; };
  coopStampBubbleTimer = (typeof stampHeld === 'function' ? stampHeld(hideStamp, 2600) : window.setTimeout(hideStamp, 2600)) as number;
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.menu === 'function') {
    (window as any).SFX.menu();
  }
}

const coopBossImageCache: Record<string, string> = {};

function coopRenderBossModel(canvas: HTMLCanvasElement, def: CoopBossDef): void {
  const cached = coopBossImageCache[def.key];
  if (cached) {
    const img = new Image();
    img.onload = () => {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.drawImage(img, 0, 0);
    };
    img.src = cached;
    return;
  }
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    // 2026/12/12 作り直し: 肖像カード用に大きく・寄って描く(モデル自体は既存のまま)
    renderer.setSize(440, 360, false);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 440 / 360, 0.1, 50);
    camera.position.set(0, 1.35, 3.55);
    camera.lookAt(0, 0.82, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const dir = new THREE.DirectionalLight(0xffffff, 1.2);
    dir.position.set(2, 4, 3);
    scene.add(dir);
    const model = def.build();
    // 2026/12/24 修正(リリース前チェック6周目): 固定構図だとカビの皇帝の
    // 王冠が画面上端で切れていた。カードに収まる大きさへ寄せて中心に置く。
    const coopCardBox = new THREE.Box3().setFromObject(model);
    if (!coopCardBox.isEmpty()) {
      const coopCardSize = new THREE.Vector3(); coopCardBox.getSize(coopCardSize);
      const coopCardCenter = new THREE.Vector3(); coopCardBox.getCenter(coopCardCenter);
      const coopCardScale = Math.min(1, 2.05 / Math.max(coopCardSize.y, 0.1), 2.6 / Math.max(coopCardSize.x, 0.1));
      model.scale.multiplyScalar(coopCardScale);
      model.position.x -= coopCardCenter.x * coopCardScale;
      model.position.y += (-0.1 - coopCardBox.min.y) * coopCardScale;
      model.position.z -= coopCardCenter.z * coopCardScale;
    }
    scene.add(model);
    renderer.render(scene, camera);
    // 素材読み込み前の手組み姿はキャッシュに固定しない(他カードと同じ保護)
    if (!(typeof (window as any).isAssetFallbackCapture === 'function'
      && (window as any).isAssetFallbackCapture(model))) {
      coopBossImageCache[def.key] = canvas.toDataURL('image/png');
    }
    renderer.dispose();
  } catch (err) { /* 描画できない環境では名前表示のみ */ }
}

// ---- イベント再生(通常戦闘の演出部品で組む) ----

function coopWait(ms: number): Promise<void> {
  if (typeof (window as any).wait === 'function') return (window as any).wait(ms);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function coopMotionTiming(motionType: string, isEnemy: boolean): { durationMs: number; strikeDelayMs: number } {
  const durationMs = (typeof (window as any).getAttackMotionDuration === 'function')
    ? (window as any).getAttackMotionDuration(motionType, isEnemy) : 1150;
  const strikeDelayMs = (typeof (window as any).getAttackMotionStrikeDelay === 'function')
    ? (window as any).getAttackMotionStrikeDelay(motionType, isEnemy) : Math.round(durationMs * 0.55);
  return { durationMs, strikeDelayMs };
}

function coopLog(text: string): void {
  if (typeof (window as any).log === 'function') (window as any).log(text);
}

/**
 * loop23: 前のイベントの味方強調(前に出て大きくなる表示)を消す。
 * 通常戦闘は行動ごとに定位置へ戻すのに、協力再生は敵側・ターン終了の
 * イベント(召喚・継続ダメージ・弱点変更等)でも前の味方が強調されたまま
 * 残っていた。味方が主役のイベント(skill/heal/buff等)では呼ばない。
 */
function coopResetAllyHighlight(): void {
  const w = window as any;
  if (typeof w.resetAllAllyPoses === 'function') w.resetAllAllyPoses();
}

function coopAlive(): boolean {
  // H-7: 切断で異常終了した戦闘では再生を止める(報酬付与の経路へ進ませない)
  return !!coopSession && !coopSession.exiting && !coopSession.aborted && !!coopBattleStateNow();
}

async function coopPlayEvents(events: CoopEvent[], preState: CoopBattleState, postState: CoopBattleState): Promise<void> {
  const s = coopSession;
  if (!s) return;
  s.playing = true;
  s.displayState = coopCloneState(preState);
  // loop22: 生成側のしもべ番号はターン中ずっと安定する(撃破分も配列に残り、
  // 召喚は末尾へ連番で付く)。再生側も同じ番号で個体を引けるよう控える。
  s.replayNextMinionIndex = preState.minions.length;
  coopUpdateInfoBar();
  for (let evIdx = 0; evIdx < events.length; evIdx++) {
    const ev = events[evIdx]!;
    if (!coopAlive() || coopSession !== s) return;
    // 2026/12/13 修正(ターン停止の同系統点検): 1つのイベント再生の例外で
    // s.playing が立ったまま残り、次のターンのコマンド選択が開かなくなるのを防ぐ。
    // 失敗したイベントだけ飛ばして、確定状態(postState)への合流と次ターンへ進める。
    try {
      // 2026/12/16 修正(モーション点検): ボス大技は全体攻撃なのに、被弾
      // イベントを1人ずつ通常攻撃として再生していた。大技の合図に続く
      // 全体被弾(aoe)をまとめ、大技モーション1回＋全員同時の被弾・数字で
      // 再生する。間に挟まる戦闘不能・反撃・とげは同時着弾のあとに
      // 元の順序で再生する(ダメージ数値・対象は変えない)。
      // 2026/12/16 修正(loop16): 味方の全体技はボス+しもべ全員へ同時のはずが、
      // 対象ごとに攻撃モーションを繰り返して何度も殴って見えていた。
      // aoeHit の連続(旧ホストは「にも」文言)を1モーション同時着弾にまとめる。
      if (ev.kind === 'attack' && !ev.selfDamage && ev.skillName !== 'とげの反撃') {
        const aoeHits: CoopEvent[] = [ev];
        let k = evIdx + 1;
        for (; k < events.length; k++) {
          const next = events[k]!;
          const marked = next.kind === 'attack' && next.aoeHit && next.actorIndex === ev.actorIndex;
          const legacy = next.kind === 'attack' && next.actorIndex === ev.actorIndex
            && !!next.targetRef && next.targetRef.startsWith('minion')
            && typeof next.text === 'string' && next.text.includes('にも');
          if (marked || legacy) aoeHits.push(next);
          else break;
        }
        if (aoeHits.length > 1 && (ev.aoeHit || aoeHits[1]!.text.includes('にも'))) {
          await coopPlayFighterAoeAttack(aoeHits);
          evIdx = k - 1;
          continue;
        }
      }
      // 2026/12/16 修正(loop17): 召喚は1回のボス行動で複数体呼ぶことが
      // ある(9体以上の編成で2体)。従来は1体ごとに召喚モーションと
      // バナーを繰り返していたため、連続する召喚イベントはモーション
      // 1回でまとめて出現させる(全体技の同時着弾と同じ考え方)。
      if (ev.summon && ev.minion) {
        const summonEvs: CoopEvent[] = [ev];
        let m = evIdx + 1;
        for (; m < events.length; m++) {
          const next = events[m]!;
          if (next.summon && next.minion) summonEvs.push(next);
          else break;
        }
        if (summonEvs.length > 1) {
          await coopPlaySummon(summonEvs[0]!, summonEvs.slice(1));
          evIdx = m - 1;
          continue;
        }
      }
      if (ev.kind === 'boss' && ev.bigAttack) {
        const hits: CoopEvent[] = [];
        const deferred: CoopEvent[] = [];
        let j = evIdx + 1;
        for (; j < events.length; j++) {
          const next = events[j]!;
          if (next.kind === 'boss' && (next.aoe || next.actorKind === 'boss')) hits.push(next);
          else if (next.kind === 'down'
            || (next.kind === 'attack' && (next.counter || next.skillName === 'とげの反撃'))) deferred.push(next);
          else break;
        }
        if (hits.length) {
          await coopPlayBossBigAttack(ev, hits);
          evIdx = j - 1;
          for (const d of deferred) {
            if (!coopAlive() || coopSession !== s) return;
            try {
              await coopPlayEvent(d, postState);
            } catch (err) {
              console.error('[coop] イベント再生に失敗(次へ進む)', err);
            }
          }
          continue;
        }
      }
      await coopPlayEvent(ev, postState);
    } catch (err) {
      console.error('[coop] イベント再生に失敗(次へ進む)', err);
    }
  }
  if (!coopAlive() || coopSession !== s) return;
  // loop31: 支援技・防御・まねる・ため開始で強調した味方が、再生終了後も
  // コマンド選択/待機画面へ前に出たまま残っていた(通常戦闘は行動ごとに
  // 定位置へ戻す)。再生の終わりに必ず戻す。
  coopResetAllyHighlight();
  s.playing = false;
  // 2026/12/09 追加(戦闘リタイア): 再生中に届いた離脱確定を、解決後stateへ合流させる
  s.retiredOwners.forEach((owner) => {
    postState.fighters.forEach((f) => { if (f.owner === owner) f.retired = true; });
  });
  postState.retiredOwners = Array.from(s.retiredOwners);
  // 再生中に全員が離脱・全滅していたら、報酬なしの敗北として閉じる
  // (2026/12/10 ボット参戦: ボットだけが残った場合も同じく敗北として閉じる)
  // 2026/12/15 修正(第3周): ボスを倒している場合は勝利を優先し、
  // 全員離脱・全滅の敗北化で上書きしない。
  if (!postState.finished && postState.bossHp > 0 && !postState.fighters.some((f) => coopFighterActive(f) && !f.isBot)) {
    postState.finished = true;
    postState.victory = false;
  } else if (!postState.finished && postState.bossHp <= 0) {
    postState.finished = true;
    postState.victory = true;
  }
  s.state = postState;
  coopSyncFromAuthority(postState);
  if (postState.finished) {
    coopFinishBattle();
    return;
  }
  if (coopIsHost()) {
    // 再生が終わったので次のターンのコマンド選択を開く
    // (初回ターンは actuallyStartBattle 側で開始済みのため、ここで立てる)
    s.needsRoundStart = true;
    coopHostBeginTurn();
    return;
  }
  if (s.pendingTurnStart) {
    const next = s.pendingTurnStart;
    s.pendingTurnStart = null;
    s.state = next;
    coopSyncFromAuthority(next);
    coopStartTimer();
    if (typeof (window as any).startRound === 'function') (window as any).startRound();
    return;
  }
  s.needsRoundStart = true;
  coopSetWaitingStatus('次のターンを待っています……');
  coopUpdateInfoBar();
}

async function coopPlayEvent(ev: CoopEvent, postState: CoopBattleState): Promise<void> {
  const s = coopSession;
  if (!s) return;
  const w = window as any;
  // 2026/12/15 夜間点検: 構えの残りターンを毎イベント冒頭で確定後状態へ
  // 同期すると、構えを取る前に盾が出て、切れるラウンドは行動前に消えていた。
  // 構え取得は skill イベントで本人分だけ反映し、期限切れは再生終了後の
  // coopSyncFromAuthority で反映する。
  if (ev.kind === 'skill') {
    const fighter = coopFighterAt(ev.actorIndex);
    if (!fighter) { coopLog(ev.text); await coopWait(350); return; }
    const model = (typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
    if (typeof w.showAllyModel === 'function') w.showAllyModel(fighter, true);
    if (typeof w.setBattleCameraMode === 'function') w.setBattleCameraMode('action');
    if (typeof w.showSkillBanner === 'function') w.showSkillBanner(ev.skillName || '', ev.element || fighter.element || 'fire');
    if (model && typeof w.spawnSkillChargeEffect === 'function') w.spawnSkillChargeEffect(model, ev.element || fighter.element || 'fire');
    // 2026/12/13 変更: 回復・バフ系は支援モーションで長く見せる
    // 2026/12/16 修正(モーション点検loop14): まねた技はイベントの記録技roleで
    // 判定する(使用者のまねる技role=attackで支援モーションが落ちていた)。
    // skillRole が無い旧ホストのイベントでは従来どおり本人の技roleに寄せる。
    const coopSkillRole = ev.skillRole || (fighter.skillProfile && fighter.skillProfile.role) || 'attack';
    if (model && coopSkillRole !== 'attack' && typeof w.triggerSupportSkillMotion === 'function') {
      w.triggerSupportSkillMotion(model, coopSkillRole, ev.skillName);
      // 輪は技宣言の待ち(構え)が終わって効果イベントへ入る直前に出す
    }
    // 構えの取得・交代はこの skill イベントの時点で反映する。
    // 2026/12/16 修正(loop15): buffStates があれば付与時点の残りターンで
    // 出す(postState はターン終了後で1少ない)。無い旧イベントは従来どおり。
    for (const f of (s.battleFighters || [])) {
      const snap = ev.buffStates ? ev.buffStates.find((entry) => entry.index === f.coopIndex) : undefined;
      if (snap) {
        f.coverTurns = snap.coverTurns ?? 0;
        f.coverMult = snap.coverMult ?? f.coverMult;
        f.counterStanceTurns = snap.counterStanceTurns ?? 0;
        f.counterMult = snap.counterMult ?? f.counterMult;
        if (f !== fighter) {
          const otherModel = (typeof w.findModelFor === 'function') ? w.findModelFor(f) : null;
          if (otherModel && typeof w.setStanceGlow === 'function') {
            const otherKind = (f.coverTurns || 0) > 0 ? 'cover' : (f.counterStanceTurns || 0) > 0 ? 'counter' : null;
            w.setStanceGlow(otherModel, otherKind, f, -1);
          }
        }
        continue;
      }
      const post = postState.fighters[f.coopIndex];
      if (!post) continue;
      // 本人以外は、かばう交代で消えた分だけ反映する(期限切れはここでは消さない)
      if (f === fighter) {
        f.coverTurns = post.coverTurns ?? 0;
        f.counterStanceTurns = post.counterStanceTurns ?? 0;
      } else if ((post.coverTurns ?? 0) === 0 && (fighter.coverTurns || 0) > 0) {
        f.coverTurns = 0;
        const otherModel = (typeof w.findModelFor === 'function') ? w.findModelFor(f) : null;
        if (otherModel && typeof w.setStanceGlow === 'function') {
          const otherKind = (f.counterStanceTurns || 0) > 0 ? 'counter' : null;
          w.setStanceGlow(otherModel, otherKind, f, -1);
        }
      }
    }
    // 2026/12/11 追加(ため・反撃モーション): かばう/反撃の構えに入ったら盾の光を出す
    if (model && typeof w.setStanceGlow === 'function') {
      const stanceKind = (fighter.coverTurns || 0) > 0 ? 'cover' : (fighter.counterStanceTurns || 0) > 0 ? 'counter' : null;
      if (stanceKind) w.setStanceGlow(model, stanceKind, fighter, -1);
    }
    if (typeof w.logAction === 'function') w.logAction(fighter.name, ev.skillName || 'とくぎ');
    // 2026/12/10 修正: 対象無効で不発だった技はMPを消費していない。ホストが付けた
    // 実際の消費MP(ev.mpCost)を優先し、無い旧イベントでは従来どおり技のMPを使う。
    const mpCost = typeof ev.mpCost === 'number' ? ev.mpCost : ((fighter.skillProfile && fighter.skillProfile.mpCost) || 0);
    fighter.mp = Math.max(0, (fighter.mp || 0) - mpCost);
    if (typeof w.updateAllyHpList === 'function') w.updateAllyHpList();
    if (coopSkillRole !== 'attack') {
      // 2026/12/16 変更: 支援モーション延長ぶんは技宣言側だけを延ばす。
      // 対象ごとに増える効果イベント側の待ち(heal/buff/debuff等の780等)は
      // 延ばさないため、全体対象・複数項目でも追加時間は対象数に比例しない。
      // 従来の宣言待ち900ms(実時間・速度1.0で仮想675ms相当)を仮想時計へ寄せ、
      // 延長ぶん(バフ/回復/デバフ/挑発+350、復活+400)を足す。
      const coopSupportExtensionMs = (typeof w.getSupportSkillMotionExtensionMs === 'function')
        ? w.getSupportSkillMotionExtensionMs(coopSkillRole) : 350;
      if (typeof w.waitBattleVirtualMs === 'function') {
        await w.waitBattleVirtualMs(675 + coopSupportExtensionMs);
      } else {
        await coopWait(900 + coopSupportExtensionMs / 0.75);
      }
      if (model && typeof w.spawnSupportSkillEffect === 'function') {
        const coopSupportDurationMs = (typeof w.getSupportSkillMotionDuration === 'function')
          ? w.getSupportSkillMotionDuration(coopSkillRole) : 1750;
        w.spawnSupportSkillEffect(model, ev.element || fighter.element || 'light', coopSkillRole,
          { durationMs: Math.max(240, coopSupportDurationMs - (675 + coopSupportExtensionMs) + 120) });
      }
    } else {
      await coopWait(560);
    }
    return;
  }
  if (ev.kind === 'attack') {
    await coopPlayFighterAttack(ev);
    return;
  }
  if (ev.kind === 'guard') {
    const fighter = coopFighterAt(ev.actorIndex);
    if (fighter) {
      const model = (typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
      if (typeof w.showAllyModel === 'function') w.showAllyModel(fighter, true);
      if (typeof w.setBattleCameraMode === 'function') w.setBattleCameraMode('action');
      if (model && typeof w.triggerDefendMotion === 'function') w.triggerDefendMotion(model);
      fighter.defending = true;
      if (typeof w.updateAllyHpList === 'function') w.updateAllyHpList();
      if (typeof w.SFX !== 'undefined' && typeof w.SFX.defend === 'function') w.SFX.defend();
    }
    coopLog(ev.text);
    await coopWait(340);
    return;
  }
  if (ev.kind === 'heal') {
    await coopPlayHeal(ev);
    return;
  }
  if (ev.kind === 'revive') {
    const fighter = coopFighterAt(ev.targetIndex);
    if (fighter) {
      const model = (typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
      fighter.hp = Math.max(1, ev.amount || fighter.hp);
      // triggerReviveVisual が内部で粒子を出すため、直接呼び出しは二重になる
      if (model && typeof w.triggerReviveVisual === 'function') w.triggerReviveVisual(model);
      // loop21: 倒れたときに消したかばう/反撃の盾は、構えの残りターンが
      // あれば復活の時点で戻す(loop20で「復活で戻る」としたが、再生側に
      // 付け直しが無くターン終了の同期まで盾が出なかった。通常戦闘は
      // 毎フレームの希望判定で戻る。かばう優先は他所とそろえる)。
      if (model && typeof w.setStanceGlow === 'function') {
        const reviveKind = (fighter.coverTurns || 0) > 0 ? 'cover'
          : (fighter.counterStanceTurns || 0) > 0 ? 'counter' : null;
        if (reviveKind) w.setStanceGlow(model, reviveKind, fighter, -1);
      }
      if (model && typeof w.triggerSupportTargetReaction === 'function') w.triggerSupportTargetReaction(model, 'revive');
      if (typeof w.showDamagePopup === 'function') w.showDamagePopup(fighter.hp, true, true, 'ally', false, model);
      if (typeof w.updateAllyHpList === 'function') w.updateAllyHpList();
    }
    coopLog(ev.text);
    await coopWait(820);
    return;
  }
  if (ev.kind === 'buff') {
    // loop28: buffStates がある新ホストのイベントは、実際に付いた/解けた
    // 対象だけに輪・反応を出す(従来は生存全員で、離脱者や浄化不要な味方
    // にも出ていた)。無い旧ホストは従来どおりだが離脱者は除く。
    const targets = (ev.targetIndex !== undefined)
      ? [coopFighterAt(ev.targetIndex)].filter(Boolean)
      : (ev.buffStates && ev.buffStates.length)
        ? ev.buffStates.map((entry) => coopFighterAt(entry.index)).filter(Boolean)
        : (s.battleFighters || []).filter((f) => f.hp > 0 && !f.coopRetired);
    // loop27: 浄化はバフの金輪ではなく緑の光(通常戦闘・対戦再生と同じ)。
    // cleanse が無い旧ホストのイベントは文言で拾う。
    const coopIsCleanse = !!(ev.cleanse || (typeof ev.text === 'string' && ev.text.includes('からだの へんかが もとにもどった')));
    for (const t of targets) {
      const model = (typeof w.findModelFor === 'function') ? w.findModelFor(t) : null;
      // loop30: 術者本人は直前の技宣言で支援モーション+輪が出ているため、
      // バフイベントで輪・反応を重ねない(通常戦闘の味方バフと同じ。状態反映は行う)。
      const coopBuffIsActor = typeof ev.actorIndex === 'number' && t.coopIndex === ev.actorIndex;
      // モデルが無くてもバッジ・MPの表示状態は反映する(loop15横展開)
      if (!coopBuffIsActor && model && coopIsCleanse && typeof w.spawnHealEffect === 'function') w.spawnHealEffect(model, { color: 0xa8f0c8 });
      else if (!coopBuffIsActor && model && typeof w.spawnSupportSkillEffect === 'function') w.spawnSupportSkillEffect(model, ev.element || t.element || 'light', 'buff');
      if (!coopBuffIsActor && model && typeof w.triggerSupportTargetReaction === 'function') w.triggerSupportTargetReaction(model, 'buff');
      // 2026/12/16 修正(loop15): buffStates があれば付与時点の残りターンと
      // MPをそのまま反映する。postState(ターン終了後)を使うと残りターンが
      // 1少なく、MPもターン終了回復(+6)等を先取り表示していた。
      // 無い旧ホストのイベントでは従来の postState 反映に落とすが、
      // MPだけはイベント時点の値が分からないため先取りしない。
      const snap = ev.buffStates ? ev.buffStates.find((entry) => entry.index === t.coopIndex) : undefined;
      const post = snap || postState.fighters[t.coopIndex];
      if (post) {
        t.atkBuffMult = post.atkBuffMult ?? t.atkBuffMult;
        t.atkBuffTurns = post.atkBuffTurns ?? t.atkBuffTurns;
        t.defBuffMult = post.defBuffMult ?? t.defBuffMult;
        t.defBuffTurns = post.defBuffTurns ?? t.defBuffTurns;
        t.tauntTurns = post.tauntTurns ?? t.tauntTurns;
        t.spdBuffMult = post.spdBuffMult ?? t.spdBuffMult;
        t.spdBuffTurns = post.spdBuffTurns ?? t.spdBuffTurns;
        t.critBuffPct = post.critBuffPct ?? t.critBuffPct;
        t.critBuffTurns = post.critBuffTurns ?? t.critBuffTurns;
        t.bound = !!post.bound;
        t.boundTurns = post.boundTurns ?? t.boundTurns;
        if (snap) {
          t.coverTurns = snap.coverTurns ?? t.coverTurns;
          t.coverMult = snap.coverMult ?? t.coverMult;
          t.counterStanceTurns = snap.counterStanceTurns ?? t.counterStanceTurns;
          t.counterMult = snap.counterMult ?? t.counterMult;
          if (typeof snap.mp === 'number') t.mp = snap.mp;
        }
      }
    }
    coopRefreshBattleHud();
    coopLog(ev.text);
    await coopWait(780); // 効果が届く余韻
    return;
  }
  if (ev.kind === 'debuff') {
    // 2026/12/14 修正(朝までのバグ見つけ): しもべ対象のどく・やけど等の演出が
    // 常にボス位置に出ていた。targetRef の対象へ演出を出す。
    const debuffTarget = coopEnemyForRef(ev.targetRef) || s.bossEnemy;
    const bossMesh = (debuffTarget && typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(debuffTarget) : null;
    // loop32: 空振り(whiff)では成功の輪・反応を出さない
    if (!ev.whiff && bossMesh && typeof w.spawnSupportSkillEffect === 'function') w.spawnSupportSkillEffect(bossMesh, ev.element || 'dark', 'debuff');
    if (!ev.whiff && bossMesh && typeof w.triggerSupportTargetReaction === 'function') w.triggerSupportTargetReaction(bossMesh, 'debuff');
    // 2026/12/16 修正(モーション点検loop14): 状態種別がイベントにあれば
    // 表示用敵へ即反映し、チップ/バッジ/頭上アイコンをその場で更新する
    // (従来はラウンド終了の coopSyncFromAuthority まで遅れていた)。
    // status が無い旧ホストのイベントでは従来どおり演出とログだけ。
    // loop41: おこり・にらみだけ生成側に status が無く、バッジ・頭上
    // アイコンがラウンド終了の同期まで出なかった(loop14の横展開漏れ。
    // こんらん・どく等は即出る)。既存の任意項目 status/statusTurns に
    // 値を載せ、無い旧ホストは文言と既定ターン(おこり2・にらみ1)で拾う。
    const coopDebuffStatus = ev.status
      || (typeof ev.text === 'string' && ev.text.includes('おこった！') ? 'anger'
        : typeof ev.text === 'string' && ev.text.includes('にらまれて うごけなくなりそうだ') ? 'glare'
        : undefined);
    if (debuffTarget && coopDebuffStatus && !ev.whiff) {
      const turns = typeof ev.statusTurns === 'number' ? ev.statusTurns
        : coopDebuffStatus === 'anger' ? 2 : coopDebuffStatus === 'glare' ? 1 : 0;
      if (coopDebuffStatus === 'atkDown') { debuffTarget.atkDebuffMult = ev.statusMult ?? debuffTarget.atkDebuffMult; debuffTarget.atkDebuffTurns = turns; }
      else if (coopDebuffStatus === 'defDown') { debuffTarget.defBuffMult = ev.statusMult ?? debuffTarget.defBuffMult; debuffTarget.defBuffTurns = turns; }
      else if (coopDebuffStatus === 'spdDown') { debuffTarget.spdBuffMult = ev.statusMult ?? debuffTarget.spdBuffMult; debuffTarget.spdBuffTurns = turns; }
      else if (coopDebuffStatus === 'bind') {
        // ボスの足止めは大技遅延の表現なので通常の bound 表示にしない
        // (coopApplyBossStatusToDisplay と同じ分け方)。しもべだけ表示する。
        if (ev.targetRef !== 'boss') { debuffTarget.boundTurns = turns; debuffTarget.bound = turns > 0; }
        // 2026/12/16 修正(loop17): 大技が遅れたぶん、情報バーのため表示も
        // その場で遅らせる(従来はターン終了の同期まで「大技が来る！」の
        // ままだった。生成側は chargeTurns>=0 のときだけ遅らせる)。
        else if (s.displayState && s.displayState.chargeTurns >= 0) {
          s.displayState.chargeTurns += turns;
        }
      }
      else if (coopDebuffStatus === 'confuse') { debuffTarget.confuseTurns = turns; }
      else if (coopDebuffStatus === 'anger') { debuffTarget.angerTurns = turns; }
      else if (coopDebuffStatus === 'glare') { debuffTarget.glareTurns = turns; }
      else if (coopDebuffStatus === 'poison' || coopDebuffStatus === 'burn') {
        debuffTarget.dotTurns = turns;
        debuffTarget.dotLabel = ev.statusLabel || (coopDebuffStatus === 'burn' ? 'やけど' : 'どく');
      }
    }
    coopRefreshBattleHud();
    coopLog(ev.text);
    await coopWait(780); // 効果が届く余韻
    return;
  }
  if (ev.kind === 'boss') {
    if (ev.bigAttack) {
      coopResetAllyHighlight(); // loop23: 前の味方強調を大技バナーへ残さない
      // 2026/12/16 修正(loop17): 大技を撃った時点でため表示を消す
      // (従来はターン終了の同期まで「大技が来る！」チップが残っていた)。
      if (s.displayState) s.displayState.chargeTurns = -1;
      coopUpdateInfoBar();
      if (typeof w.showSkillBanner === 'function') w.showSkillBanner(ev.skillName || '大技', ev.element || 'fire');
      if (typeof w.triggerBattleFlash === 'function') w.triggerBattleFlash('#e8541c', 0.4);
      if (typeof w.triggerCameraShake === 'function') w.triggerCameraShake(0.16);
      coopLog(ev.text);
      await coopWait(620);
      return;
    }
    await coopPlayEnemyAttack(ev);
    return;
  }
  if (ev.kind === 'down') {
    const fighter = coopFighterAt(ev.targetIndex);
    if (fighter) {
      // 2026/12/16 修正(loop15): 倒れたらためバッジ・ため光を残さない
      coopClearChargeDisplay(fighter);
      const model = (typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
      // loop20: 倒れたらかばう/反撃の盾もその場で消す(残りターンは残し復活で戻す)
      if (model && typeof w.setStanceGlow === 'function') w.setStanceGlow(model, null, fighter, -1);
      if (model && typeof w.triggerFaintEffect === 'function') w.triggerFaintEffect(model);
      if (typeof w.updateAllyHpList === 'function') w.updateAllyHpList();
      coopUpdateInfoBar(); // loop23: 指名先が倒れたらチップをその場で消す
    }
    coopLog(ev.text);
    await coopWait(780); // 効果が届く余韻
    return;
  }
  // info系: 召喚・ため・弱点変更・phase2・うごけない等
  if (ev.dot) {
    await coopPlayDotDamage(ev);
    return;
  }
  if (ev.summon && ev.minion) {
    await coopPlaySummon(ev);
    return;
  }
  if (ev.mpRestoreTargets && ev.mpRestoreTargets.length) {
    // 2026/12/16 修正(モーション点検loop14): MP回復をその場でゲージへ反映する
    // (従来はラウンド終了まで遅れていた)。無い旧イベントでは従来どおり。
    for (const entry of ev.mpRestoreTargets) {
      const target = coopFighterAt(entry.index);
      if (target && typeof entry.mp === 'number') target.mp = entry.mp;
      if (target && (entry.amount || 0) > 0 && typeof w.showDamagePopup === 'function') {
        const model = (typeof w.findModelFor === 'function') ? w.findModelFor(target) : null;
        w.showDamagePopup(entry.amount || 0, false, true, 'ally', false, model, true, '', 'MP');
        // loop27: MP回復の受け側反応が無かった(対戦再生は反応あり)
        // loop31: 術者本人は宣言で支援モーション+輪が出ているため反応を
        // 重ねない(通常戦闘のMP回復・協力バフ再生と同じ)。
        const coopMpIsActor = typeof ev.actorIndex === 'number' && entry.index === ev.actorIndex;
        if (!coopMpIsActor && model && typeof w.triggerSupportTargetReaction === 'function') w.triggerSupportTargetReaction(model, 'buff');
      }
    }
    if (typeof w.updateAllyHpList === 'function') w.updateAllyHpList();
    coopLog(ev.text);
    coopUpdateInfoBar();
    await coopWait(420);
    return;
  }
  if (ev.mimic) {
    const fighter = coopFighterAt(ev.actorIndex);
    // loop23: まねる合図の主役を強調する(前のイベントの強調が別人へ残っていた)
    if (fighter && typeof w.showAllyModel === 'function') w.showAllyModel(fighter, true);
    const model = (fighter && typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
    if (model && typeof w.playMimicPose === 'function') w.playMimicPose(model);
    coopLog(ev.text);
    coopUpdateInfoBar();
    await coopWait(460);
    return;
  }
  if (ev.fighterChargeStart) {
    const fighter = coopFighterAt(ev.actorIndex);
    // loop26: ため開始の主役が強調されず、前のイベントの強調が別人へ
    // 残っていた(まねる合図でloop23に直したのと同じ横展開漏れ)。
    if (fighter && typeof w.showAllyModel === 'function') w.showAllyModel(fighter, true);
    const model = (fighter && typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
    // 2026/12/16 修正(loop15): 開始直後から「ため中」バッジを出すため
    // 表示用味方へ chargingSkill 相当を設定し、ため光にも結び付ける
    // (結び付けが無いと updateChargeGlowForMesh が entity 不明で消し得る)。
    if (fighter) fighter.chargingSkill = { name: ev.skillName || 'ため攻撃', element: ev.element || fighter.element || null };
    if (model && typeof w.playChargeStartMotion === 'function') w.playChargeStartMotion(model, ev.element || null);
    if (model && typeof w.setChargeGlow === 'function') {
      w.setChargeGlow(model, true, ev.element || null);
      if (model.userData.chargeGlow && fighter) model.userData.chargeGlow.entity = fighter;
    }
    coopRefreshBattleHud();
    coopLog(ev.text);
    coopUpdateInfoBar();
    await coopWait(700);
    return;
  }
  if (ev.chargeInterrupted || (typeof ev.text === 'string' && ev.text.includes('ためは とけてしまった'))) {
    // 2026/12/16 修正(loop15): 足止め中断でため光・バッジを残さない。
    // chargeInterrupted が無い旧ホストのイベントは文言で拾う。
    coopClearChargeDisplay(coopFighterAt(ev.actorIndex));
    // loop26: 中断の結果表示へ前のイベントの味方強調を残さない
    // (末尾の汎用infoリセットへ届く前にreturnしていた)。
    coopResetAllyHighlight();
    coopLog(ev.text);
    coopUpdateInfoBar();
    await coopWait(420);
    return;
  }
  if (ev.actorKind === 'fighter' && typeof ev.text === 'string' && ev.text.includes('うごけない')) {
    // loop39: 味方の足止めも生成側は行動時に boundTurns を消費するのに、
    // 再生側はしもべ(loop18)・対戦だけ消費表示があり、味方は汎用infoへ
    // 落ちてバッジの残りターンがターン終了の同期まで減らなかった。
    coopResetAllyHighlight();
    const boundFighter = coopFighterAt(ev.actorIndex);
    if (boundFighter) {
      if ((boundFighter.boundTurns || 0) > 0) boundFighter.boundTurns -= 1;
      boundFighter.bound = (boundFighter.boundTurns || 0) > 0;
    }
    coopLog(ev.text);
    coopRefreshBattleHud();
    coopUpdateInfoBar();
    await coopWait(420);
    return;
  }
  if (ev.actorKind === 'minion' && typeof ev.text === 'string' && ev.text.includes('うごけない')) {
    // loop18: しもべの足止めは行動時に boundTurns を消費するのに、再生側は
    // ログだけでバッジの残りターンがターン終了の同期まで減らなかった
    // (対戦の足止め消費表示の横展開)。こんらん文言とは区別する。
    // loop39: にらみで止まった回は足止めの残りを消費しない(生成側は
    // 束縛を先に判定し、にらみはターン終了に減る)。
    coopResetAllyHighlight(); // loop23: しもべの行動不能に前の味方強調を残さない
    const boundMinion = coopEnemyForRef(ev.targetRef || ev.actorRef);
    if (boundMinion && !ev.text.includes('にらまれて')) {
      if ((boundMinion.boundTurns || 0) > 0) boundMinion.boundTurns -= 1;
      boundMinion.bound = (boundMinion.boundTurns || 0) > 0;
    }
    coopLog(ev.text);
    coopRefreshBattleHud();
    await coopWait(420);
    return;
  }
  if (ev.chargeStart) {
    coopResetAllyHighlight(); // loop23: ボスのため開始に前の味方強調を残さない
    const bossMesh = (s.bossEnemy && typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(s.bossEnemy) : null;
    if (bossMesh && typeof w.spawnBossChargeGlow === 'function') w.spawnBossChargeGlow(bossMesh, ev.element || 'fire');
    if (s.displayState) s.displayState.chargeTurns = 1;
    coopLog(ev.text);
    coopUpdateInfoBar();
    await coopWait(560);
    return;
  }
  if (ev.phase2) {
    coopResetAllyHighlight(); // loop23: ターン終了の変化に前の味方強調を残さない
    const bossMesh = (s.bossEnemy && typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(s.bossEnemy) : null;
    if (typeof w.triggerBattleFlash === 'function') w.triggerBattleFlash('#6a4a8a', 0.5);
    if (bossMesh && typeof w.spawnSkillChargeEffect === 'function') w.spawnSkillChargeEffect(bossMesh, ev.element || coopBossDef(s.state!.bossKey).element);
    if (typeof w.SFX !== 'undefined' && typeof w.SFX.bossAppear === 'function') w.SFX.bossAppear();
    if (s.displayState) {
      s.displayState.phase2 = true;
      if (ev.shieldAfter !== undefined) {
        s.displayState.shield = ev.shieldAfter;
        s.displayState.shieldMax = ev.shieldAfter;
      }
    }
    coopLog(ev.text);
    coopUpdateInfoBar();
    await coopWait(720);
    return;
  }
  if (ev.shieldRegen || (ev.shieldAfter !== undefined && typeof ev.text === 'string' && ev.text.includes('が再生した'))) {
    // 2026/12/16 修正(loop17): シールド再生はログだけで、情報バーの
    // シールドゲージが0/旧最大のままターン終了まで残っていた。
    // 生成側は再生時に shieldMax=shield へ作り直すため、表示もそろえ、
    // ボス位置に再生の光を出す(数値・再生時刻は変えない)。
    coopResetAllyHighlight(); // loop23: ターン終了の変化に前の味方強調を残さない
    if (s.displayState && ev.shieldAfter !== undefined) {
      s.displayState.shield = ev.shieldAfter;
      s.displayState.shieldMax = ev.shieldAfter;
    }
    const regenMesh = (s.bossEnemy && typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(s.bossEnemy) : null;
    if (regenMesh && typeof w.spawnSkillChargeEffect === 'function') {
      w.spawnSkillChargeEffect(regenMesh, ev.element || coopBossDef((s.displayState || s.state)!.bossKey).element);
    }
    coopLog(ev.text);
    coopUpdateInfoBar();
    await coopWait(720);
    return;
  }
  if (ev.weakness && COOP_ELEMENTS.includes(ev.weakness) && s.displayState) {
    s.displayState.weakness = ev.weakness;
    s.displayState.weaknessTurnsLeft = 3;
    // loop19: 弱点が変わっても情報バーのチップが無言で切り替わるだけ
    // だった。新しい弱点属性の光をボス位置に出して変化に気づけるようにする
    // (待ち・数値は従来どおり)。
    const weaknessMesh = (s.bossEnemy && typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(s.bossEnemy) : null;
    if (weaknessMesh && typeof w.spawnSkillChargeEffect === 'function') {
      w.spawnSkillChargeEffect(weaknessMesh, ev.weakness);
    }
  }
  if (typeof ev.focusIdx === 'number' && s.displayState) {
    // loop19: 指名先の切り替わりをその場で情報バーへ反映する
    // (従来はターン終了の同期まで前の人を「狙っている」と出していた)。
    s.displayState.focusIdx = ev.focusIdx;
    s.displayState.focusTurnsLeft = 3;
  }
  if (ev.enrage || (typeof ev.text === 'string' && ev.text.includes('が荒ぶっている'))) {
    // loop19: 荒ぶり開始はログだけで、phase2(怒り)と違いボス側に何も
    // 起きていなかった。フラッシュと光で開始を見せる(待ち・数値は不変)。
    // enrage が無い旧ホストのイベントは文言で拾う。
    if (typeof w.triggerBattleFlash === 'function') w.triggerBattleFlash('#e8541c', 0.4);
    const enrageMesh = (s.bossEnemy && typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(s.bossEnemy) : null;
    if (enrageMesh && typeof w.spawnSkillChargeEffect === 'function') {
      w.spawnSkillChargeEffect(enrageMesh, ev.element || coopBossDef((s.displayState || s.state)!.bossKey).element);
    }
  }
  // loop23: こんらん行動不能・弱点/指名変更・荒ぶり・不発等の結果表示では
  // 前のイベントの味方強調を残さない(通常戦闘の行動後リセットと同じ)。
  coopResetAllyHighlight();
  coopLog(ev.text);
  coopUpdateInfoBar();
  await coopWait(420);
}

async function coopPlayFighterAttack(ev: CoopEvent): Promise<void> {
  const s = coopSession;
  const w = window as any;
  // 2026/12/16 修正(loop15): 爆発系の自傷(targetRef='allyN')は敵対象として
  // 解決できず、ログだけ出てHPが後から跳んでいた。味方モデルへ
  // 被弾・数字・HP反映を出す(selfDamage が無い旧イベントも targetRef で拾う)。
  if (ev.selfDamage || (ev.targetRef && ev.targetRef.startsWith('ally'))) {
    const selfIdx = typeof ev.targetIndex === 'number'
      ? ev.targetIndex
      : (ev.targetRef ? Number(ev.targetRef.slice('ally'.length)) : ev.actorIndex);
    const target = coopFighterAt(selfIdx);
    if (!target) { coopLog(ev.text); await coopWait(350); return; }
    const selfModel = (typeof w.findModelFor === 'function') ? w.findModelFor(target) : null;
    if (typeof w.showAllyModel === 'function') w.showAllyModel(target, true);
    if (typeof w.setBattleCameraMode === 'function') w.setBattleCameraMode('action');
    const selfAmount = ev.amount || 0;
    target.hp = Math.max(0, target.hp - selfAmount);
    if (typeof w.triggerHitReaction === 'function') {
      w.triggerHitReaction(selfModel, { element: ev.element, damage: selfAmount, sourceMesh: selfModel });
    }
    if (ev.element && typeof w.spawnElementEffect === 'function') {
      w.spawnElementEffect(selfModel, ev.element, { sourceMesh: selfModel });
    }
    if (typeof w.showDamagePopup === 'function') {
      w.showDamagePopup(selfAmount, false, false, 'ally', false, selfModel, false, '', '', target.hp <= 0);
    }
    coopLog(ev.text);
    if (typeof w.updateAllyHpList === 'function') w.updateAllyHpList();
    await coopWait(620);
    // loop24: 自傷で強調した味方を定位置へ戻す(とげ・通常攻撃の再生と同じ。
    // 従来は次のイベントまで前に出たまま残っていた)。
    coopResetAllyHighlight();
    return;
  }
  // 2026/12/16 修正(loop16): とげの反撃は通常戦闘では刺さるだけなのに、
  // 協力では通常攻撃モーションで殴りに行って見えていた。攻撃モーションは
  // 出さず、対象の被弾・数字・HP反映だけを短く見せる(数値は不変)。
  if (ev.skillName === 'とげの反撃') {
    const thornFighter = coopFighterAt(ev.actorIndex);
    const thornEnemy = coopEnemyForRef(ev.targetRef);
    if (!s || !thornEnemy) { coopLog(ev.text); await coopWait(350); return; }
    const thornModel = (thornFighter && typeof w.findModelFor === 'function') ? w.findModelFor(thornFighter) : null;
    const thornTargetMesh = (typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(thornEnemy) : null;
    if (thornFighter && typeof w.showAllyModel === 'function') w.showAllyModel(thornFighter, true);
    if (typeof w.setBattleCameraMode === 'function') w.setBattleCameraMode('action');
    const thornAmount = ev.amount || 0;
    thornEnemy.hp = Math.max(0, thornEnemy.hp - thornAmount);
    if (typeof w.triggerHitReaction === 'function') {
      w.triggerHitReaction(thornTargetMesh, { element: ev.element, damage: thornAmount, sourceMesh: thornModel });
    }
    if (typeof w.showDamagePopup === 'function') {
      w.showDamagePopup(thornAmount, false, false, 'enemy', false, thornTargetMesh, false, '', '', thornEnemy.hp <= 0);
    }
    coopLog(ev.text);
    coopRefreshBattleHud();
    if (ev.targetDown && thornEnemy.isCoopMinion) {
      await coopRemoveMinionVisual(thornEnemy);
    } else {
      await coopWait(620);
    }
    if (typeof w.resetAllAllyPoses === 'function') w.resetAllAllyPoses();
    if (typeof w.hideAllAllyModels === 'function') w.hideAllAllyModels();
    return;
  }
  const fighter = coopFighterAt(ev.actorIndex);
  // 2026/12/15 修正(第3周): 爆発の自傷は対象が味方(allyN)で来るため、
  // 敵対象として拾えずHPが再生終了まで変わらなかった。ここで反映する
  // (自傷では倒れない=HP1で残る、権威側と同じ)。
  if (fighter && ev.targetRef && ev.targetRef.startsWith('ally')) {
    const selfAmount = ev.amount || 0;
    fighter.hp = Math.max(1, fighter.hp - selfAmount);
    const selfModel = (typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
    if (selfModel && typeof w.triggerHitReaction === 'function') {
      w.triggerHitReaction(selfModel, { element: ev.element, damage: selfAmount });
    }
    if (typeof w.showDamagePopup === 'function') {
      w.showDamagePopup(selfAmount, false, false, 'ally', false, selfModel);
    }
    coopLog(ev.text);
    if (typeof w.updateAllyHpList === 'function') w.updateAllyHpList();
    await coopWait(620);
    return;
  }
  const enemy = coopEnemyForRef(ev.targetRef);
  if (!s || !fighter || !enemy) { coopLog(ev.text); await coopWait(350); return; }
  const model = (typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
  const targetMesh = (typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(enemy) : null;
  if (typeof w.showAllyModel === 'function') w.showAllyModel(fighter, true);
  if (typeof w.setBattleCameraMode === 'function') w.setBattleCameraMode('action');
  if (typeof w.logAction === 'function') w.logAction(fighter.name, ev.skillName || 'こうげき', enemy.type.name);
  // 2026/12/09 変更: 通常攻撃はそのキャラの得意な動きを使う(通常戦闘と同じ)
  // 2026/12/17 修正: 旧版ホストから一本釣りスラッシュが slash で届いても、
  // 竿・糸・針の釣りモーションで再生する(長さ・当たる瞬間は slash と同じ)。
  // 2026/12/24 修正(リリース前チェック3周目): 仲間ボスの必殺技は協力でも
  // 通常戦闘と同じ必殺モーション+武器召喚で再生する(従来は通常動きに落ちていた)。
  const coopUltimateMotion = typeof ev.ultimateMotion === 'string' && ev.ultimateMotion ? ev.ultimateMotion : '';
  const rawMotionType = coopUltimateMotion
    ? (coopUltimateMotion === 'breath' ? 'breath' : (w.ULTIMATE_WEAPON_CONFIGS?.[coopUltimateMotion]?.style || 'bodyslam'))
    : ev.skillName === '一本釣りスラッシュ' ? 'fishing'
    : ev.motion || (typeof w.resolveCharacterNormalMotion === 'function' ? w.resolveCharacterNormalMotion(fighter) : 'normal');
  const motionType = !coopUltimateMotion && typeof w.resolveCharacterElementMotion === 'function'
    ? w.resolveCharacterElementMotion(fighter, ev.element || null, rawMotionType) : rawMotionType;
  const timing = coopMotionTiming(motionType, false);
  let counterMs = 0;
  let counterStrikeMs = 0;
  if (ev.counter && typeof w.playCounterMotion === 'function') {
    // かばう反撃は通常攻撃モーション、それ以外は専用モーション。
    // 当たって見える瞬間まで待ってから数字を出す。
    counterMs = w.playCounterMotion(model, targetMesh, { coverCounter: (fighter.coverTurns || 0) > 0 }) || 1250;
    counterStrikeMs = (typeof w.getCounterStrikeDelayMs === 'function')
      ? w.getCounterStrikeDelayMs() : Math.round(counterMs * 0.62);
    await coopWait(counterStrikeMs);
  } else {
    if (ev.chargeRelease) {
      // 2026/12/16 修正(loop15): 発動したらためバッジも光と一緒に消す
      coopClearChargeDisplay(fighter);
      if (model && typeof w.setChargeGlow === 'function') w.setChargeGlow(model, false);
    }
    if (typeof w.triggerAttackMotion === 'function') {
      w.triggerAttackMotion(model, { x: 0, z: -1 }, motionType, { element: ev.element || null, targetMesh, explosion: !!ev.explosion, skillCharge: !!ev.skillName, chargeRelease: !!ev.chargeRelease, desperateIntensity: ev.desperateIntensity || 0, bossUltimate: !!coopUltimateMotion, bossMotion: coopUltimateMotion || undefined });
      if (coopUltimateMotion && coopUltimateMotion !== 'breath' && typeof w.spawnUltimateWeaponFX === 'function') {
        w.spawnUltimateWeaponFX(model, coopUltimateMotion, { x: 0, z: -1 });
      }
    }
    await coopWait(timing.strikeDelayMs);
  }
  if (!coopAlive()) return;
  const amount = ev.amount || 0;
  if (ev.shieldHit) {
    if (s.displayState && ev.shieldAfter !== undefined) s.displayState.shield = ev.shieldAfter;
  } else {
    enemy.hp = Math.max(0, enemy.hp - amount);
  }
  if (typeof w.triggerHitReaction === 'function') {
    w.triggerHitReaction(targetMesh, { big: !!(ev.weak || ev.crit), critical: !!ev.crit, element: ev.element, damage: amount, sourceMesh: model });
  }
  if (ev.element && typeof w.spawnElementEffect === 'function') w.spawnElementEffect(targetMesh, ev.element, { sourceMesh: model });
  if (typeof w.showDamagePopup === 'function') {
    w.showDamagePopup(amount, !!(ev.weak || ev.crit), false, 'enemy', !!ev.crit, targetMesh, false, '', '', !ev.shieldHit && enemy.hp <= 0);
  }
  if (ev.shieldHit) {
    coopLog(`<span class="coop-log-shield">シールドに ${amount} ダメージ${ev.weak ? '（弱点！）' : ''}${(ev.shieldAfter ?? 1) <= 0 ? ' シールドが割れた！' : ''}</span>`);
  } else if (typeof w.logDamage === 'function') {
    w.logDamage(enemy.type.name, amount, !!ev.crit);
    if (ev.weak) coopLog('<span class="coop-log-weak">弱点をついた！</span>');
  } else {
    coopLog(ev.text);
  }
  coopRefreshBattleHud();
  if (ev.targetDown && enemy.isCoopMinion) {
    await coopRemoveMinionVisual(enemy);
  }
  // 反撃のときは余韻まで見せてから定位置へ戻す
  await coopWait(ev.counter
    ? Math.max(240, (counterMs || 1250) - counterStrikeMs)
    : Math.max(240, timing.durationMs - timing.strikeDelayMs));
  if (typeof w.resetAllAllyPoses === 'function') w.resetAllAllyPoses();
  if (typeof w.hideAllAllyModels === 'function') w.hideAllAllyModels();
}

/**
 * 2026/12/16 追加(モーション点検loop16): 味方の全体技の再生。
 * モーション1回→着弾の瞬間にボス+しもべ全員の被弾・数字・HPを同時に
 * 反映する。ダメージ数値・対象・シールド判定はイベントどおり。
 */
async function coopPlayFighterAoeAttack(hits: CoopEvent[]): Promise<void> {
  const s = coopSession;
  const w = window as any;
  const first = hits[0]!;
  const fighter = coopFighterAt(first.actorIndex);
  if (!s || !fighter) { hits.forEach((h) => coopLog(h.text)); await coopWait(350); return; }
  const model = (typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
  const firstEnemy = coopEnemyForRef(first.targetRef);
  const firstMesh = (firstEnemy && typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(firstEnemy) : null;
  if (typeof w.showAllyModel === 'function') w.showAllyModel(fighter, true);
  if (typeof w.setBattleCameraMode === 'function') w.setBattleCameraMode('action');
  if (typeof w.logAction === 'function') {
    w.logAction(fighter.name, first.skillName || 'こうげき', firstEnemy ? firstEnemy.type.name : undefined);
  }
  // 旧版ホストの slash でも、技名が一本釣りスラッシュなら釣りモーションにする。
  const coopUltimateMotion = typeof first.ultimateMotion === 'string' && first.ultimateMotion ? first.ultimateMotion : '';
  const motionType = coopUltimateMotion
    ? (coopUltimateMotion === 'breath' ? 'breath' : (w.ULTIMATE_WEAPON_CONFIGS?.[coopUltimateMotion]?.style || 'bodyslam'))
    : first.skillName === '一本釣りスラッシュ' ? 'fishing'
    : first.motion || (typeof w.resolveCharacterNormalMotion === 'function' ? w.resolveCharacterNormalMotion(fighter) : 'normal');
  const timing = coopMotionTiming(motionType, false);
  if (hits.some((h) => h.chargeRelease)) {
    coopClearChargeDisplay(fighter);
    if (model && typeof w.setChargeGlow === 'function') w.setChargeGlow(model, false);
  }
  if (typeof w.triggerAttackMotion === 'function') {
    w.triggerAttackMotion(model, { x: 0, z: -1 }, motionType, {
      element: first.element || null, targetMesh: firstMesh,
      explosion: hits.some((h) => !!h.explosion), skillCharge: true,
      chargeRelease: hits.some((h) => !!h.chargeRelease),
      desperateIntensity: first.desperateIntensity || 0,
      bossUltimate: !!coopUltimateMotion, bossMotion: coopUltimateMotion || undefined,
    });
    if (coopUltimateMotion && coopUltimateMotion !== 'breath' && typeof w.spawnUltimateWeaponFX === 'function') {
      w.spawnUltimateWeaponFX(model, coopUltimateMotion, { x: 0, z: -1 });
    }
  }
  await coopWait(timing.strikeDelayMs);
  if (!coopAlive()) return;
  const downMinions: any[] = [];
  hits.forEach((hit, hitIdx) => {
    const enemy = coopEnemyForRef(hit.targetRef);
    if (!enemy) { coopLog(hit.text); return; }
    const targetMesh = (typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(enemy) : null;
    const amount = hit.amount || 0;
    if (hit.shieldHit) {
      if (s.displayState && hit.shieldAfter !== undefined) s.displayState.shield = hit.shieldAfter;
    } else {
      enemy.hp = Math.max(0, enemy.hp - amount);
    }
    if (typeof w.triggerHitReaction === 'function') {
      w.triggerHitReaction(targetMesh, {
        big: !!(hit.weak || hit.crit), critical: !!hit.crit, element: hit.element,
        damage: amount, sourceMesh: model, muteSe: hitIdx > 0,
      });
    }
    if (hit.element && typeof w.spawnElementEffect === 'function') {
      w.spawnElementEffect(targetMesh, hit.element, { sourceMesh: model });
    }
    if (typeof w.showDamagePopup === 'function') {
      w.showDamagePopup(amount, !!(hit.weak || hit.crit), false, 'enemy', !!hit.crit, targetMesh, false, '', '', !hit.shieldHit && enemy.hp <= 0);
    }
    if (hit.shieldHit) {
      coopLog(`<span class="coop-log-shield">シールドに ${amount} ダメージ${hit.weak ? '（弱点！）' : ''}${(hit.shieldAfter ?? 1) <= 0 ? ' シールドが割れた！' : ''}</span>`);
    } else if (typeof w.logDamage === 'function') {
      w.logDamage(enemy.type.name, amount, !!hit.crit);
      if (hit.weak) coopLog('<span class="coop-log-weak">弱点をついた！</span>');
    } else {
      coopLog(hit.text);
    }
    if (hit.targetDown && enemy.isCoopMinion) downMinions.push(enemy);
  });
  coopRefreshBattleHud();
  await coopWait(Math.max(240, timing.durationMs - timing.strikeDelayMs));
  // 倒れたしもべの消滅は同時着弾のあとにまとめて見せる
  if (downMinions.length) await Promise.all(downMinions.map((m) => coopRemoveMinionVisual(m)));
  if (typeof w.resetAllAllyPoses === 'function') w.resetAllAllyPoses();
  if (typeof w.hideAllAllyModels === 'function') w.hideAllAllyModels();
}

/**
 * 2026/12/16 追加(モーション点検): ボス大技(全体)の再生。
 * バナー→大技モーション(smash)1回→着弾の瞬間に全員の被弾・数字・HPを
 * 同時に反映する。ダメージ数値・対象・かばいの集約はイベントどおりで、
 * ここでは見せ方だけをまとめる。
 */
async function coopPlayBossBigAttack(bannerEv: CoopEvent, hits: CoopEvent[]): Promise<void> {
  const s = coopSession;
  const w = window as any;
  if (!s || !s.bossEnemy) { coopLog(bannerEv.text); await coopWait(620); return; }
  // loop17: 大技を撃った時点でため表示を消す(単体再生側と同じ)
  if (s.displayState) s.displayState.chargeTurns = -1;
  coopUpdateInfoBar();
  if (typeof w.showSkillBanner === 'function') w.showSkillBanner(bannerEv.skillName || '大技', bannerEv.element || 'fire');
  if (typeof w.triggerBattleFlash === 'function') w.triggerBattleFlash('#e8541c', 0.4);
  if (typeof w.triggerCameraShake === 'function') w.triggerCameraShake(0.16);
  coopLog(bannerEv.text);
  await coopWait(620);
  if (!coopAlive()) return;
  const bossMesh = (typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(s.bossEnemy) : null;
  if (typeof w.setBattleCameraMode === 'function') w.setBattleCameraMode('action');
  // 全員の姿を見せてから同時に受ける(かばう側は守る味方の前へ出る)
  const coverStepped = new Set<number>();
  const highlighted = new Set<number>();
  for (const hit of hits) {
    const fighter = coopFighterAt(hit.targetIndex);
    if (!fighter) continue;
    // loop18: 2人目以降は keepOthers で前の強調・かばう飛び出しを消さない。
    // かばいで同じ味方に複数回当たる場合は強調も1回だけにする。
    if (typeof hit.targetIndex === 'number' && !highlighted.has(hit.targetIndex)) {
      highlighted.add(hit.targetIndex);
      if (typeof w.showAllyModel === 'function') w.showAllyModel(fighter, true, highlighted.size > 1);
    }
    if (hit.covered && typeof hit.targetIndex === 'number' && !coverStepped.has(hit.targetIndex)
      && typeof w.playCoverStepMotion === 'function') {
      coverStepped.add(hit.targetIndex);
      const allyModel = (typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
      const coveredFighter = (typeof hit.coveredIndex === 'number') ? coopFighterAt(hit.coveredIndex) : null;
      const coveredModel = (coveredFighter && typeof w.findModelFor === 'function') ? w.findModelFor(coveredFighter) : null;
      if (allyModel) w.playCoverStepMotion(allyModel, coveredModel);
    }
  }
  if (typeof w.logAction === 'function') w.logAction(s.bossEnemy.type.name, bannerEv.skillName || '大技');
  // 2026/12/24 修正: 協力ボス4体の専用セリフ(config BOSS_SPEECH_LINES)が
  // 未配線だった。大技は必殺セリフをボス本人だけに出す(表示のみ)。
  if (typeof w.showBossSpeech === 'function') w.showBossSpeech(s.bossEnemy, 'ultimate', 1, 2300);
  const timing = coopMotionTiming('smash', true);
  if (typeof w.triggerAttackMotion === 'function') {
    w.triggerAttackMotion(bossMesh, { x: 0, z: 1 }, 'smash', {
      element: bannerEv.element || null, bossUltimate: true, bossMotion: 'smash',
    });
  }
  await coopWait(timing.strikeDelayMs);
  if (!coopAlive()) return;
  // 着弾: 全員同時に被弾・数字・HP反映(打撃音は1回だけ)
  hits.forEach((hit, hitIdx) => {
    const fighter = coopFighterAt(hit.targetIndex);
    if (!fighter) { coopLog(hit.text); return; }
    const allyModel = (typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
    const amount = hit.amount || 0;
    if (hit.covered && allyModel && typeof w.flashStanceShield === 'function') w.flashStanceShield(allyModel);
    fighter.hp = Math.max(0, fighter.hp - amount);
    if (typeof w.triggerHitReaction === 'function') {
      w.triggerHitReaction(allyModel, {
        element: hit.element, damage: amount, sourceMesh: bossMesh, muteSe: hitIdx > 0,
      });
    }
    if (hit.element && typeof w.spawnElementEffect === 'function') {
      w.spawnElementEffect(allyModel, hit.element, { sourceMesh: bossMesh });
    }
    if (typeof w.showDamagePopup === 'function') {
      w.showDamagePopup(amount, false, false, 'ally', false, allyModel, false, '', '', fighter.hp <= 0);
    }
    if (typeof w.logDamage === 'function') w.logDamage(fighter.name, amount, false);
    else coopLog(hit.text);
  });
  if (typeof w.updateAllyHpList === 'function') w.updateAllyHpList();
  await coopWait(Math.max(240, timing.durationMs - timing.strikeDelayMs));
  // loop24: 大技で全員を強調したまま次のイベント(戦闘不能等)へ残さない
  // (味方の攻撃再生が終わりに定位置へ戻すのと同じ)。
  coopResetAllyHighlight();
}

/**
 * 2026/12/16 追加(モーション点検): 継続ダメージ(どく・やけど)の再生。
 * 以前はログだけで、数字・被弾・HPバーが動かなかった。しもべが倒れた
 * ときは通常の消滅演出も出す(数値はイベントどおり)。
 */
async function coopPlayDotDamage(ev: CoopEvent): Promise<void> {
  const s = coopSession;
  const w = window as any;
  if (!s) { coopLog(ev.text); await coopWait(420); return; }
  coopResetAllyHighlight(); // loop23: ターン終了の継続ダメージに前の味方強調を残さない
  let enemy = coopEnemyForRef(ev.targetRef);
  if (!enemy && ev.targetRef && ev.targetRef.startsWith('minion')) {
    // 先に倒れたしもべの分だけ表示側の番号が詰まっている場合の受け皿
    enemy = (s.minionEnemies || []).find((m: any) => m && m.hp > 0) || null;
  }
  if (!enemy) { coopLog(ev.text); coopUpdateInfoBar(); await coopWait(420); return; }
  const mesh = (typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(enemy) : null;
  // 2026/12/16 修正(loop16): 旧ホストの名目量でも、残りHPを超えた分は
  // 数字・ログに出さない(生成側も実量に修正済み)。
  const amount = Math.min(ev.amount || 0, Math.max(0, enemy.hp));
  enemy.hp = Math.max(0, enemy.hp - amount);
  // loop21: 生成側は継続ダメージの直後に残りターンを1減らすのに、再生側は
  // バッジ・頭上アイコンの残りターンをターン終了の同期まで減らさなかった
  // (通常戦闘はダメージ直後に減らす。しもべ足止め消費表示の横展開)。
  if ((enemy.dotTurns || 0) > 0) enemy.dotTurns -= 1;
  if (typeof w.triggerHitReaction === 'function') {
    w.triggerHitReaction(mesh, { element: ev.element, damage: amount });
  }
  if (ev.element && typeof w.spawnElementEffect === 'function') {
    w.spawnElementEffect(mesh, ev.element, {});
  }
  if (typeof w.showDamagePopup === 'function') {
    w.showDamagePopup(amount, false, false, 'enemy', false, mesh, false, '', '', enemy.hp <= 0);
  }
  coopLog(amount !== (ev.amount || 0) ? ev.text.replace(String(ev.amount || 0), String(amount)) : ev.text);
  coopRefreshBattleHud();
  if (ev.targetDown && enemy.isCoopMinion) {
    await coopRemoveMinionVisual(enemy);
    return;
  }
  await coopWait(620);
}

async function coopPlayEnemyAttack(ev: CoopEvent): Promise<void> {
  const s = coopSession;
  const w = window as any;
  const fighter = coopFighterAt(ev.targetIndex);
  const enemy = coopEnemyForRef(ev.actorRef) || (s ? s.bossEnemy : null);
  if (!s || !fighter || !enemy) { coopLog(ev.text); await coopWait(350); return; }
  const mesh = (typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(enemy) : null;
  const allyModel = (typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
  // loop18: 通常戦闘の敵攻撃は対象を前に出して見せるのに、協力の単体
  // 敵攻撃だけ対象が列の中に埋もれたまま被弾していた。対象を強調する
  // (かばう飛び出しはこの後に重ねる)。
  if (typeof w.showAllyModel === 'function') w.showAllyModel(fighter, true);
  if (typeof w.setBattleCameraMode === 'function') w.setBattleCameraMode('action');
  if (ev.covered && allyModel && typeof w.playCoverStepMotion === 'function') {
    const coveredFighter = (typeof ev.coveredIndex === 'number') ? coopFighterAt(ev.coveredIndex) : null;
    const coveredModel = (coveredFighter && typeof w.findModelFor === 'function') ? w.findModelFor(coveredFighter) : null;
    w.playCoverStepMotion(allyModel, coveredModel);
  }
  if (typeof w.logAction === 'function') w.logAction(enemy.type.name, 'こうげき', fighter.name);
  // 2026/12/24 修正: 通常攻撃のセリフはボス本人のときだけ(しもべは出さない)。
  // 確率は通常戦闘と同じ0.5。
  if (enemy === s.bossEnemy && typeof w.showBossSpeech === 'function') w.showBossSpeech(enemy, 'attack', 0.5);
  // 2026/12/09 変更: ボス・しもべの通常攻撃も、そのキャラの得意な動きを使う
  const enemyMotion = typeof w.resolveCharacterNormalMotion === 'function' ? w.resolveCharacterNormalMotion(enemy) : 'normal';
  const timing = coopMotionTiming(enemyMotion, true);
  if (typeof w.triggerAttackMotion === 'function') {
    w.triggerAttackMotion(mesh, { x: 0, z: 1 }, enemyMotion, { element: ev.element || null, targetMesh: allyModel });
  }
  await coopWait(timing.strikeDelayMs);
  if (!coopAlive()) return;
  const amount = ev.amount || 0;
  if (ev.covered && allyModel && typeof w.flashStanceShield === 'function') w.flashStanceShield(allyModel);
  fighter.hp = Math.max(0, fighter.hp - amount);
  if (typeof w.triggerHitReaction === 'function') {
    w.triggerHitReaction(allyModel, { element: ev.element, damage: amount, sourceMesh: mesh });
  }
  if (ev.element && typeof w.spawnElementEffect === 'function') w.spawnElementEffect(allyModel, ev.element, { sourceMesh: mesh });
  if (typeof w.showDamagePopup === 'function') {
    w.showDamagePopup(amount, false, false, 'ally', false, allyModel, false, '', '', fighter.hp <= 0);
  }
  if (typeof w.logDamage === 'function') w.logDamage(fighter.name, amount, false);
  else coopLog(ev.text);
  if (typeof w.updateAllyHpList === 'function') w.updateAllyHpList();
  await coopWait(Math.max(240, timing.durationMs - timing.strikeDelayMs));
  // loop24: 受けた味方の強調を次のイベントへ残さない(大技・自傷と同じ)。
  coopResetAllyHighlight();
}

async function coopPlayHeal(ev: CoopEvent): Promise<void> {
  const s = coopSession;
  const w = window as any;
  const amount = ev.amount || 0;
  // 2026/12/16 修正(loop15): 旧ホストの「0回復」イベントは数字・ログ・
  // 演出のどれも出さない(生成側でも heal>0 のときだけ出す)。
  if (amount <= 0) return;
  if (ev.targetRef === 'boss' && s && s.bossEnemy) {
    coopResetAllyHighlight(); // loop23: ボスの回復に前の味方強調を残さない
    const mesh = (typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(s.bossEnemy) : null;
    const bossHpBefore = s.bossEnemy.hp;
    s.bossEnemy.hp = Math.min(s.bossEnemy.maxHp, s.bossEnemy.hp + amount);
    const bossGained = s.bossEnemy.hp - bossHpBefore; // loop28: 数字は実際に増えた量
    if (bossGained > 0 && mesh && typeof w.spawnHealEffect === 'function') w.spawnHealEffect(mesh);
    // loop26: ボスの回復だけ受け側反応が無かった(味方の回復再生・通常戦闘の
    // 敵自己回復は反応が出る)。
    if (bossGained > 0 && mesh && typeof w.triggerSupportTargetReaction === 'function') w.triggerSupportTargetReaction(mesh, 'heal');
    if (bossGained > 0 && typeof w.showDamagePopup === 'function') w.showDamagePopup(bossGained, true, true, 'enemy', false, mesh);
    // loop29: 満タン近くの旧イベントでは名目量の文言が出ていた(数字はloop28で実量)
    coopLog(bossGained > 0 ? ev.text : `${s.bossEnemy.type.name} の HPは まんたんだ！`);
    coopRefreshBattleHud();
    await coopWait(780); // 効果が届く余韻
    return;
  }
  const fighter = coopFighterAt(ev.targetIndex);
  if (!fighter) { coopLog(ev.text); await coopWait(350); return; }
  const model = (typeof w.findModelFor === 'function') ? w.findModelFor(fighter) : null;
  const hpBeforeHeal = fighter.hp;
  fighter.hp = Math.min(fighter.maxHp, fighter.hp + amount);
  const gainedHeal = fighter.hp - hpBeforeHeal; // loop28: 満タン近くの名目量を出さない
  if (gainedHeal > 0 && model && typeof w.spawnHealEffect === 'function') w.spawnHealEffect(model);
  if (gainedHeal > 0 && model && typeof w.triggerSupportTargetReaction === 'function') w.triggerSupportTargetReaction(model, 'heal');
  if (gainedHeal > 0 && typeof w.showDamagePopup === 'function') w.showDamagePopup(gainedHeal, true, true, 'ally', false, model);
  // loop29: ログも実際に増えた量にする(数字はloop28で実量。旧ホストの名目量対策)
  if (gainedHeal > 0 && typeof w.logHeal === 'function') w.logHeal(fighter.name, gainedHeal);
  else if (gainedHeal > 0) coopLog(ev.text);
  else coopLog(`${fighter.name} の HPは まんたんだ！`);
  if (typeof w.updateAllyHpList === 'function') w.updateAllyHpList();
  await coopWait(780); // 効果が届く余韻
}

async function coopPlaySummon(ev: CoopEvent, extraEvs: CoopEvent[] = []): Promise<void> {
  const s = coopSession;
  const w = window as any;
  if (!s || !s.bossEnemy || !ev.minion) { coopLog(ev.text); await coopWait(350); return; }
  coopResetAllyHighlight(); // loop23: ボスの召喚に前の味方強調を残さない
  // loop17: 同じボス行動で呼ばれた複数体は、モーション1回のあとに
  // まとめて出現させる(1体ごとの繰り返し再生をしない)。
  const summonEvs = [ev, ...extraEvs.filter((e) => e.minion)];
  const bossMesh = (typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(s.bossEnemy) : null;
  if (typeof w.setBattleCameraMode === 'function') w.setBattleCameraMode('action');
  if (typeof w.logAction === 'function') w.logAction(s.bossEnemy.type.name, 'しもべを よぶ');
  if (typeof w.showSkillBanner === 'function') w.showSkillBanner('しもべを よぶ', ev.element || s.bossEnemy.type.element);
  if (typeof w.triggerAttackMotion === 'function') {
    w.triggerAttackMotion(bossMesh, { x: 0, z: 1 }, 'roll', { element: ev.element || null });
  }
  const timing = coopMotionTiming('roll', true);
  await coopWait(timing.durationMs);
  if (!coopAlive()) return;
  const bs = coopBattleStateNow();
  const stateForBuild = s.displayState || s.state!;
  const newMinions: any[] = [];
  for (const summonEv of summonEvs) {
    // loop22: 召喚の番号は生成側の連番で付ける(表示配列の長さだと、
    // 先に倒れたしもべの分だけ番号が重なって後続イベントが別人へ当たる)。
    const summonIndex = typeof s.replayNextMinionIndex === 'number'
      ? s.replayNextMinionIndex++
      : s.minionEnemies.reduce((max: number, m: any) => Math.max(max, (m.coopMinionIndex ?? -1) + 1), 0);
    const minionEnemy = coopBuildMinionEnemy(stateForBuild, summonEv.minion!, summonIndex);
    s.minionEnemies.push(minionEnemy);
    if (s.displayState) s.displayState.minions.push({ ...summonEv.minion! });
    if (bs) bs.enemies.push(minionEnemy);
    newMinions.push(minionEnemy);
    coopLog(summonEv.text);
  }
  if (typeof w.triggerBattleFlash === 'function') w.triggerBattleFlash('#3a2848', 0.35);
  if (typeof w.SFX !== 'undefined' && typeof w.SFX.bossAppear === 'function') w.SFX.bossAppear();
  if (typeof w.placeBattleModels === 'function') w.placeBattleModels();
  // 召喚されたしもべだけに入場姿勢(既存個体は再配置でも動かさない)
  if (typeof w.triggerBattleEntranceForModels === 'function') {
    w.triggerBattleEntranceForModels(newMinions.map((m) => (typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(m) : null));
  }
  coopRefreshBattleHud();
  coopApplyDownVisuals();
  coopRefreshStanceGlows();
  await coopWait(780); // 効果が届く余韻
}

/** しもべ撃破の見た目(通常の消滅演出)。報酬・図鑑・捕獲には触れない */
async function coopRemoveMinionVisual(enemy: any): Promise<void> {
  const s = coopSession;
  const w = window as any;
  const bs = coopBattleStateNow();
  if (!s || !bs) return;
  const idx = bs.enemies.indexOf(enemy);
  if (idx === -1) return;
  const tracked = bs.enemies[bs.targetIdx];
  bs.enemies.splice(idx, 1);
  const models = Array.isArray(w.enemyBattleModels) ? w.enemyBattleModels : null;
  const model = models ? models[idx] : null;
  if (models) models.splice(idx, 1);
  const minionIdx = s.minionEnemies.indexOf(enemy);
  if (minionIdx !== -1) {
    s.minionEnemies.splice(minionIdx, 1);
    // loop22: 残りの coopMinionIndex は振り直さない(生成側番号のまま保ち、
    // 後続イベントの minionN が同じ個体を指すようにする)。次ターンの
    // 対象選択用の番号は再生終了後の coopSyncFromAuthority で付け直される。
    if (s.displayState) s.displayState.minions.splice(minionIdx, 1);
  }
  const trackedIdx = tracked ? bs.enemies.indexOf(tracked) : -1;
  bs.targetIdx = trackedIdx !== -1 ? trackedIdx : 0;
  // 2026/12/10 修正: 対象は選んだ時点で固定される仕様のため、対象がボス(先頭)へ
  // 移ったあともその敵が固定対象になる。「ロック中」表示と固定対象を一致させる。
  bs.isLockedOn = bs.enemies.length > 0;
  coopLog(`${coopBossDef((s.displayState || s.state)!.bossKey).minionName || 'しもべ'} を たおした！`);
  if (model && typeof w.triggerEnemyDefeatEffect === 'function') {
    w.triggerEnemyDefeatEffect(model, () => {
      try {
        if (w.battleScene) w.battleScene.remove(model);
        if (typeof w.disposeModel === 'function') w.disposeModel(model);
      } catch (err) { /* noop */ }
    });
  }
  coopRefreshBattleHud();
  await coopWait(780); // 効果が届く余韻
}

/**
 * 2026/12/09 追加(戦闘リタイア): 離脱が確定したownerを現在のstateと表示へ反映する。
 * 再生中でも消えないようセッション側の控え(retiredOwners)にも入れる。
 */
function coopApplyRetiredOwner(owner: string, announce: boolean): void {
  const s = coopSession;
  if (!s || !s.state) return;
  const already = s.retiredOwners.has(owner);
  s.retiredOwners.add(owner);
  s.state.fighters.forEach((f) => { if (f.owner === owner) f.retired = true; });
  s.state.retiredOwners = Array.from(s.retiredOwners);
  if (s.displayState) {
    s.displayState.fighters.forEach((f) => { if (f.owner === owner) f.retired = true; });
    s.displayState.retiredOwners = Array.from(s.retiredOwners);
  }
  if (!already && announce) {
    const name = s.displayNames[owner] || 'メンバー';
    coopLog(`${name} が リタイアした`);
    showToast(`${name} がリタイアしました`);
  }
  if (!s.playing) coopSyncFromAuthority(s.state);
  coopUpdateInfoBar();
}

/**
 * 2026/12/09 追加(戦闘リタイア): ホストが離脱を確定する。
 * 離脱した人のキャラは行動順・対象から外れ、その人の提出待ちも解ける。
 * 全員が離脱(または全滅)したら報酬なしの敗北として戦闘を終える。
 */
function coopHostMarkRetired(owner: string): void {
  const s = coopSession;
  if (!s || !s.state || s.state.finished || !coopIsHost()) return;
  if (s.retiredOwners.has(owner)) return;
  // 離脱した人の未解決コマンドは捨てる(そのターン以降の行動に含めない)
  s.state.fighters.forEach((f, i) => { if (f.owner === owner) delete s.collectedCommands[i]; });
  coopApplyRetiredOwner(owner, true);
  s.submittedOwners.add(owner);
  s.submittedOwnersAll.add(owner);
  coopSend({ kind: 'retire_notice', owner });
  coopBroadcastSubmitted();
  // 2026/12/10 追加(ボット参戦): ボットだけが残っても戦闘は続けない
  const anyActive = s.state.fighters.some((f) => coopFighterActive(f) && !f.isBot);
  if (!anyActive) {
    // 全員離脱: 報酬なしの敗北として終える。再生中のクライアントでも取りこぼさないよう
    // retire_notice の finished で知らせ、再生終了時にも同じ判定で閉じる
    s.state.finished = true;
    s.state.victory = false;
    coopSend({ kind: 'retire_notice', owner, finished: true });
    if (!s.playing) coopFinishBattle();
    return;
  }
  coopHostMaybeResolve();
}

/**
 * 2026/12/09 追加(戦闘リタイア): 自分がリタイアする。報酬なしで島へ戻る。
 * ホストの場合は離脱を確定してから接続を閉じ、member_left のホスト引き継ぎで
 * 次の人がボスの判断役を続ける(戦闘は止まらない)。
 */
function coopRetireBattle(): void {
  const s = coopSession;
  if (!s || !s.started || !s.state || s.state.finished) return;
  s.rewardsGranted = true; // 離脱した人に勝利報酬が渡らないよう封じる
  // 2026/12/17 追加: リタイアした本人にだけゲームオーバー表示を出す。
  // 離脱の確定・通知は今までどおり即時に行い、残りのメンバーの戦闘は止めない。
  // 画面終了も即時に行い、表示は島の画面の上に出して、終わったら島BGMとトーストを出す。
  const showRetireGameOver = () => {
    const show = (window as any).showRetireGameOver;
    if (typeof show === 'function') {
      show('リタイアした……', () => {
        if (typeof (window as any).playBgm === 'function' && (window as any).BGM_PATHS) {
          (window as any).playBgm((window as any).BGM_PATHS.island);
        }
        showToast('リタイアして 島に戻ったよ');
      });
    } else {
      showToast('リタイアして 島に戻ったよ');
    }
  };
  if (s.solo) {
    coopExitBattleScreen();
    if (typeof (window as any).openIslandOverlay === 'function') (window as any).openIslandOverlay();
    coopClose();
    showRetireGameOver();
    return;
  }
  if (coopIsHost()) {
    coopHostMarkRetired(s.myId);
  } else {
    coopSend({ kind: 'retire' });
    coopApplyRetiredOwner(s.myId, false);
  }
  coopExitBattleScreen();
  if (typeof (window as any).openIslandOverlay === 'function') (window as any).openIslandOverlay();
  showRetireGameOver();
  // 離脱通知が届いてから接続を閉じる(member_left より先に retire が処理されるように)
  const ws = s.ws;
  window.setTimeout(() => {
    if (coopSession === s) coopClose();
    else if (ws) { try { ws.close(); } catch (err) { /* noop */ } }
  }, 350);
}
(window as any).coopRetireBattle = coopRetireBattle;

// loop27: 縦持ちゲート裏では残り時間を消費しない遷移タイマー
// (battle-ui.ts の portraitHeldTimeout。無ければ従来の setTimeout)。
const coopHeldTimeout = (fn: () => void, ms: number): void => {
  const held = (window as any).portraitHeldTimeout;
  if (typeof held === 'function') held(fn, ms);
  else window.setTimeout(fn, ms);
};

function coopFinishBattle(): void {
  const s = coopSession;
  if (!s || !s.state || s.aborted) return;
  // 2026/12/15 修正(第3周): 狭い競合で終了処理が二重に走り、勝利表示が
  // 敗北表示へ上書きされるのを防ぐ。
  if (s.finishHandled) return;
  s.finishHandled = true;
  s.hasFinishedBattle = true;
  if (s.timer !== null) { window.clearInterval(s.timer); s.timer = null; }
  const w = window as any;
  coopCloseStampBar(); // 周BJ: 結果画面の裏にスタンプ欄を残さず送信も止める
  if (typeof w.setActionButtons === 'function') w.setActionButtons(false);
  if (s.state.victory) {
    const mesh = (s.bossEnemy && typeof w.enemyMeshFor === 'function') ? w.enemyMeshFor(s.bossEnemy) : null;
    if (typeof w.spawnVictoryParticles === 'function') w.spawnVictoryParticles();
    if (typeof w.triggerBattleFlash === 'function') w.triggerBattleFlash('#ffd700', 0.4);
    if (mesh && typeof w.triggerEnemyDefeatEffect === 'function') {
      // 2026/12/20 修正(全体バグ点検): 通常戦闘(removeEnemyFromBattle)と
      // しもべ撃破(coopRemoveMinionVisual)と同じく、撃破演出へ渡す前に
      // enemyBattleModels から外す。残したままだと撃破モデルが二重に
      // 登録され、待機更新や片付けと競合する。
      if (Array.isArray(w.enemyBattleModels)) {
        const modelIdx = w.enemyBattleModels.indexOf(mesh);
        if (modelIdx !== -1) w.enemyBattleModels.splice(modelIdx, 1);
      }
      w.triggerEnemyDefeatEffect(mesh, () => {
        try {
          if (w.battleScene) w.battleScene.remove(mesh);
          if (typeof w.disposeModel === 'function') w.disposeModel(mesh);
        } catch (err) { /* noop */ }
      });
    }
    // 2026/12/25 修正(周V): 協力勝利も敗北側と同じく決着戻しで待機へ戻す
    // (ボス本体は撃破演出へ渡し済みで対象外。しもべ・味方の常駐表示を残さない)。
    if (typeof w.settleBattleEndPoses === 'function') w.settleBattleEndPoses(true);
    coopLog(`${s.state.bossName} をたおした！`);
    coopHeldTimeout(() => {
      if (!coopAlive()) return;
      if (typeof w.showVictoryTeamPoseSequence === 'function') {
        // loop19: 協力勝利でも勝利音を鳴らす
        if (typeof w.SFX !== 'undefined' && w.SFX && typeof w.SFX.victory === 'function') w.SFX.victory();
        w.showVictoryTeamPoseSequence(() => coopShowResultPanel());
      } else {
        coopShowResultPanel();
      }
    }, 900);
    return;
  }
  // 2026/12/09 追加(戦闘リタイア): 全員離脱で終わったときは理由を出す
  const allRetired = s.state.fighters.length > 0
    && s.state.fighters.every((f) => f.retired || s.retiredOwners.has(f.owner));
  // 2026/12/24 修正(周R): 敗北確定時は味方・敵両方の途中モーションと
  // 踏み込み・跳躍・拡大した姿勢を決着時専用戻しで待機へ戻す
  // (ひんしは倒れた姿勢、離脱済みは非表示のまま)。
  if (typeof w.settleBattleEndPoses === 'function') w.settleBattleEndPoses();
  coopLog(allRetired ? '全員が リタイアした…' : 'みんな たおれてしまった…');
  coopHeldTimeout(() => {
    if (!coopAlive()) return;
    coopShowResultPanel();
  }, 1100);
}

/** 周AH: 結果画面からロビーへ戻るとき、前戦の準備OKだけを消す。
 * 決着後に相手が先にロビーへ戻って選び直した準備(readyAfterFinish)は残す。
 * 従来は全員分を消していたため、先に準備した相手が未準備に戻っていた。 */
function coopClearReadyForRematch(s: CoopSession): void {
  const keep = s.readyAfterFinish || new Set<string>();
  const nextReady: Record<string, CoopFighterState[]> = {};
  const nextAvailable: Record<string, number> = {};
  for (const owner of keep) {
    if (owner === s.myId) continue;
    const list = s.readyFighters[owner];
    if (!list || !list.length) continue;
    nextReady[owner] = list;
    if (s.readyAvailable && typeof s.readyAvailable[owner] === 'number') {
      nextAvailable[owner] = s.readyAvailable[owner]!;
    }
  }
  s.readyFighters = nextReady;
  s.readyAvailable = nextAvailable;
  s.readyAfterFinish = new Set();
}

function coopShowResultPanel(): void {
  const s = coopSession;
  const panel = document.getElementById('coop-result-panel');
  // H-7: 切断で異常終了した戦闘では結果パネルも報酬も出さない
  if (!s || !s.state || !panel || s.aborted) return;
  panel.textContent = '';
  const card = document.createElement('div');
  card.className = `coop-result-card tag-panel ${s.state.victory ? 'win' : 'lose'}`;
  const h = document.createElement('h2');
  h.className = 'coop-result-title';
  h.textContent = s.state.victory ? 'しょうり！' : 'はいぼく……';
  card.append(h);
  if (s.state.victory) {
    // 2026/12/09 追加(戦闘リタイア): 離脱した人に勝利報酬は渡らない
    if (s.retiredOwners.has(s.myId)) {
      card.append(coopP('リタイアしたため、報酬はもらえません。'));
    } else if (!s.rewardsGranted) {
      s.rewardsGranted = true;
      const rewards = coopGrantRewards(s.state.bossKey);
      rewards.forEach((line) => card.append(coopP(line)));
      if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
    }
  } else {
    card.append(coopP('ギミックへの対処を相談して、もう一度挑戦しよう。'));
  }
  const btnRow = document.createElement('div');
  btnRow.className = 'coop-result-buttons';
  const lobbyBtn = document.createElement('button');
  lobbyBtn.type = 'button';
  lobbyBtn.className = 'btn';
  lobbyBtn.textContent = 'ロビーへ戻る';
  lobbyBtn.addEventListener('click', () => {
    coopExitBattleScreen();
    if (typeof (window as any).openIslandOverlay === 'function') (window as any).openIslandOverlay();
    if (!coopSession) return;
    coopSession.started = false;
    coopSession.state = null;
    // 2026/12/16 修正(loop6): ロビー復帰でも離脱控えを空にする(再戦へ持ち越さない)
    coopSession.retiredOwners = new Set();
    const prevDifficulty = coopSession.difficulty;
    const prevFormat = coopSession.format;
    // 自分の準備解除を他メンバーへ知らせる。知らせないと相手側に前回の
    // 準備OKが残り、選び直していない相手を含めて再戦が始まってしまう
    coopSend({ kind: 'ready', fighters: [], displayName: coopMyDisplayName(), afterFinish: true });
    coopClearReadyForRematch(coopSession);
    coopLobbySelectedFighter = null;
    if (coopSession.solo) coopStartSolo(prevDifficulty, prevFormat);
    else coopRenderLobby();
  });
  const islandBtn = document.createElement('button');
  islandBtn.type = 'button';
  islandBtn.className = 'btn';
  islandBtn.textContent = '島へ戻る';
  islandBtn.addEventListener('click', () => {
    coopExitBattleScreen();
    if (typeof (window as any).openIslandOverlay === 'function') (window as any).openIslandOverlay();
    coopClose();
  });
  btnRow.append(lobbyBtn, islandBtn);
  card.append(btnRow);
  panel.append(card);
  panel.style.display = 'flex';
}

/** リタイア等で戦闘が外から終わったときの片付け(endBattle のフックから呼ばれる) */
function coopAbandonBattle(): void {
  const s = coopSession;
  coopHideBattleChrome();
  (window as any).coopBattleFighters = undefined;
  (window as any).coopBattleActive = false;
  if (!s) return;
  if (s.timer !== null) { window.clearInterval(s.timer); s.timer = null; }
  // 周AH: pingタイマーとロビー選択状態も残さない(coopCloseと同じ片付け)
  coopStopPing(s);
  if (s.ws) {
    try { s.ws.close(); } catch (err) { /* noop */ }
  }
  coopSession = null;
  coopResetLobbyGlobals();
  if (coopEl) coopEl.hidden = true;
}
(window as any).coopAbandonBattle = coopAbandonBattle;

function coopGrantRewards(bossKey: string): string[] {
  const def = coopBossDef(bossKey);
  const lines: string[] = [];
  const flags: any = (window as any).storyFlags || ((window as any).storyFlags = {});
  const firstClear = !flags[`coopClear_${bossKey}`];
  flags[`coopClear_${bossKey}`] = true;

  if (typeof (window as any).coins === 'number') {
    (window as any).coins += def.coins;
    lines.push(`コイン ${def.coins} を手に入れた！`);
  }
  // 装備抽選(2026/12/09 星5を本当にレアに: ふつう50%→25% / むずかしい確定→50% /
  // 最強確定→75% / 2回目以降30%→15%)
  const equipChance = firstClear
    ? (bossKey === 'easy' ? 0 : bossKey === 'normal' ? 0.25 : bossKey === 'hard' ? 0.5 : 0.75)
    : 0.15;
  if (Math.random() < equipChance) {
    const equipLine = coopGrantStar5Equip();
    if (equipLine) lines.push(equipLine);
  }
  if (firstClear && bossKey === 'easy') {
    // かんたん初回は家具がもらえる(金の宝箱と同じ抽選で未所持優先)
    const g: any = window as any;
    let furnitureName: string | null = null;
    try {
      if (typeof g.rollChestFurnitureKey === 'function' && typeof g.grantDecorationItem === 'function') {
        const key = g.rollChestFurnitureKey();
        if (key && g.grantDecorationItem(key, 1)) {
          const found = (typeof g.getDecorationItemDef === 'function') ? g.getDecorationItemDef(key) : null;
          furnitureName = found ? (found.label || found.name || '家具') : '家具'; // 名前が取れなくても英語キーは出さない (2026/12/13 名前点検)
        }
      }
    } catch (err) {
      furnitureName = null;
    }
    if (furnitureName) lines.push(`家具「${furnitureName}」を手に入れた！`);
    else {
      lines.push('野いちごを3こ手に入れた！');
      if (typeof g.addCompostBerries === 'function') g.addCompostBerries(3);
    }
  }
  if (firstClear) {
    if (coopRecruitMini(def.miniName)) {
      lines.push(`限定キャラ「${def.miniName}」が仲間になった！`);
    }
    if (bossKey === 'strongest') {
      lines.push('専用の証「カビの皇帝討伐の証」を手に入れた！');
      flags.coopEmperorProof = true;
    }
  }
  if (typeof (window as any).updateCurrencyUI === 'function') (window as any).updateCurrencyUI();
  return lines;
}

/**
 * 2026/12/11 修正(重複付与): 星5は未所持を優先し、3種とも所持済みなら
 * コイン5000に置換する(アリーナ節目報酬 onlineGrantArenaStar5 と同じ考え方)。
 * 所持判定は ownsEquipNamed(所持リスト＋装備中)。戻り値は結果表示の1行
 */
function coopGrantStar5Equip(): string | null {
  const keys = ['manpukuHat', 'moistNecklace', 'stickyApron'];
  const g: any = window as any;
  const create = g.createEffectEquipItem;
  if (typeof create !== 'function') return null;
  const unowned = keys.filter((key) => {
    const def = (typeof g.getEffectEquipDef === 'function') ? g.getEffectEquipDef(key) : null;
    const name = def && typeof def.name === 'string' ? def.name : '';
    return !(name && typeof g.ownsEquipNamed === 'function' && g.ownsEquipNamed(name));
  });
  if (!unowned.length) {
    if (typeof g.coins === 'number') g.coins += 5000;
    return 'コイン 5000 を手に入れた！(★5装備は全種所持済みのため置換)';
  }
  const key = unowned[Math.floor(Math.random() * unowned.length)]!;
  try {
    const item = create(key);
    if (!item) return null;
    if (Array.isArray(g.playerEquipInventory)) g.playerEquipInventory.push(item);
    return `★5装備「${item.name || 'とくべつな装備'}」を手に入れた！`; // 英語キーは出さない (2026/12/13 名前点検)
  } catch (err) {
    return null;
  }
}

function coopRecruitMini(miniName: string): boolean {
  const type = COOP_MINI_TYPES[miniName];
  if (!type) return false;
  const partyNow: any[] = (window as any).party || [];
  const boxNow: any[] = (window as any).box || [];
  if (partyNow.some((f) => f.name === miniName) || boxNow.some((f) => f.name === miniName)) return false;
  const stats = (typeof (window as any).calcRecruitStats === 'function')
    ? (window as any).calcRecruitStats(type.captureBaseHp, true)
    : { maxHp: type.captureBaseHp, hp: type.captureBaseHp, atk: 20 };
  const level = Math.max(1, Math.round((partyNow.reduce((sum, f) => sum + (f.level || 1), 0) / Math.max(1, partyNow.length)) || 1));
  const mpMax = (typeof (window as any).calcMaxMp === 'function') ? (window as any).calcMaxMp(level) : 30;
  const fighter: any = {
    name: miniName,
    isTrainer: false,
    color: type.color,
    element: type.element,
    typeRef: type,
    typeName: miniName,
    level,
    exp: 0,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    atk: stats.atk,
    rarity: 4,
    equips: { 頭: null, 服: null, 足: null },
    mp: mpMax,
    maxMp: mpMax,
  };
  if (typeof (window as any).initFreshness === 'function') (window as any).initFreshness(fighter);
  if (typeof (window as any).recruitDrawnAllyPermanently === 'function') {
    (window as any).recruitDrawnAllyPermanently(fighter);
    return true;
  }
  return false;
}

/** テスト用: 戦闘画面なしで表示用Fighter/敵とセッション最小構成を作る */
function coopSetupBattleDisplay(state: CoopBattleState, myId: string, hostId: string): void {
  // 2026/12/10 追加(ボット参戦): ボットのownerはメンバーに混ぜない(情報バーの二重表示防止)
  const members = Array.from(new Set([myId, hostId, ...state.fighters.filter((f) => !f.isBot).map((f) => f.owner)]));
  coopSession = {
    ws: null, code: 'TEST00', myId, hostId, members,
    format: 'party', difficulty: state.bossKey,
    readyFighters: {}, readyAvailable: {}, selectedFighterIdx: [], displayNames: {},
    state, myCommands: {}, collectedCommands: {}, submittedOwners: new Set(),
    timer: null, pingTimer: null, deadline: 0, solo: false, started: true,
    battleFighters: state.fighters.map((snap, i) => coopBuildBattleFighter(coopNormalizeSnapshot(snap, snap.owner), i)),
    bossEnemy: coopBuildBossEnemy(state),
    minionEnemies: [],
    displayState: coopCloneState(state),
    playing: false, needsRoundStart: false, pendingTurnStart: null,
    rewardsGranted: false, exiting: false, submittedOwnersAll: new Set(), retiredOwners: new Set(), lastResultTurn: 0,
    disconnected: false, aborted: false, disconnectCode: 0,
    bots: [], botParties: null, botPartiesError: '', botPartiesLoading: false, lastStamp: null,
  };
  (window as any).coopBattleFighters = coopSession.battleFighters;
  (window as any).coopBattleActive = true;
}

(window as any).CoopBattle = {
  openLobby: coopOpenLobby,
  // 2026/12/08 追加(重なり不具合の堅牢化): 協力以外の戦闘が始まるときに
  // 協力戦闘画面(情報バー等)を確実に閉じるため公開する
  exitBattleScreen: coopExitBattleScreen,
  // テスト用
  _initialState: coopInitialState,
  _resolveTurn: coopResolveTurn,
  _telegraph: coopTelegraph,
  _snapshot: coopFighterSnapshot,
  _bosses: COOP_BOSSES,
  _grantRewards: coopGrantRewards,
  _hardCleared: coopHardCleared,
  _stamps: COOP_STAMPS,
  _stampArt: COOP_STAMP_ART,
  _readyValid: coopReadyValid,
  _normalize: coopNormalizeSnapshot,
  _budget: coopApplySnapshotBudget,
  _validateCode: coopValidateRoomCode,
  _onRelay: coopOnRelay,
  _onMessage: coopOnMessage,
  _handleDisconnect: coopHandleDisconnect,
  _joinRoom: coopJoinRoom,
  _showResultPanel: coopShowResultPanel,
  _clearReadyForRematch: coopClearReadyForRematch,
  _submitLocal: coopSubmitLocalCommands,
  _sanitizeReady: coopSanitizeReadyFighters,
  _sanitizeStart: coopSanitizeStartState,
  _sanitizeAuthority: coopSanitizeAuthorityState,
  _sanitizeEvents: coopSanitizeEvents,
  _maxPerMember: coopMaxFightersPerMember,
  _generateCode: coopGenerateRoomCode,
  _buildBattleFighter: coopBuildBattleFighter,
  _buildBossEnemy: coopBuildBossEnemy,
  _setupDisplay: coopSetupBattleDisplay,
  _playEvents: coopPlayEvents,
  _sync: coopSyncFromAuthority,
  _fighterActive: coopFighterActive,
  _hostMarkRetired: coopHostMarkRetired,
  _retireBattle: coopRetireBattle,
  // 2026/12/10 追加(ボット参戦) テスト用
  _botDecide: coopBotDecideCommand,
  _botCommands: coopBotCommandsForTurn,
  _sanitizeBots: coopSanitizeBots,
  _sanitizeBotOwners: coopSanitizeBotOwners,
  _botSlots: coopBotSlotsAvailable,
  _botErrorText: coopBotPartiesErrorText,
  _parseBotParty: coopParseBotParty,
  _botFighters: coopBotFightersFromParty,
  _fetchBotParties: coopFetchBotParties,
  _addBot: coopAddBot,
  _botBandRange: coopBotBandRange,
  _botInBand: coopBotInBand,
  _botAllowedKeys: coopBotAllowedKeys,
  _botVerdict: coopBotCandidateVerdict,
  _botCandidateTotal: coopBotCandidateLevelTotal,
  _ownLevelTotal: coopOwnLevelTotal,
  _trimBotsOutOfBand: coopTrimBotsOutOfBand,
  _trimBotsToSlots: coopTrimBotsToSlots,
  _removeBot: coopRemoveBot,
  _recordStamp: coopRecordStamp,
  _currentStamp: coopCurrentStamp,
  _hostBeginTurn: coopHostBeginTurn,
  _hostResolve: coopHostResolve,
  _hostStartBattle: coopHostStartBattle,
  _applyRetiredOwner: coopApplyRetiredOwner,
  _cloneState: coopCloneState,
  _partyFormatEnabled: COOP_PARTY_FORMAT_ENABLED,
  _newSessionFormat: coopNewSessionFormat,
  _session: () => coopSession,
  _renderLobby: coopRenderLobby,
  _startSolo: coopStartSolo,
  _close: coopClose,
  _allReady: coopAllReady,
  _copyCode: coopCopyRoomCode,
  _setReady: coopSetReady,
  _bossLocked: coopBossLocked,
  _hasSession: () => !!coopSession,
  _sessionForTest: () => {
    coopSession = {
      ws: null, code: 'TEST99', myId: '', hostId: '', members: [],
      format: 'party', difficulty: 'easy',
      readyFighters: {}, readyAvailable: {}, selectedFighterIdx: [], displayNames: {},
      state: null, myCommands: {}, collectedCommands: {}, submittedOwners: new Set(),
      timer: null, pingTimer: null, deadline: 0, solo: false, started: false,
      battleFighters: null, bossEnemy: null, minionEnemies: [], displayState: null,
      playing: false, needsRoundStart: false, pendingTurnStart: null,
      rewardsGranted: false, exiting: false, submittedOwnersAll: new Set(), retiredOwners: new Set(),
      lastResultTurn: 0, disconnected: false, aborted: false, disconnectCode: 0,
      bots: [], botParties: null, botPartiesError: '', botPartiesLoading: false, lastStamp: null,
    };
  },
};
