/* ---------------------------------------------------------
   ステージ入場中の獲得台帳 (2026/12/11 追加・ユーザー要望)
   ステージクリア時に「その入場中に獲得したもの」を全部表示するため、
   入場時点の控えと、実際の付与経路からの記録を合わせて集計する。

   集計の内訳:
   - コイン・経験値・ダイヤ・証・どうぐ・実り・魚・えさ:
     付与した場所で recordStageRun* を呼ぶ (使って減っても獲得として残る)。
   - 装備・家具・船パーツ・証アイテム・お宝地図・仲間・図鑑新規登録・
     図鑑マイルストーン・レベルアップ:
     入場時点の控えとクリア時点の実状態の差分で出す。
     付与経路が多くても実状態と食い違わないため。
   - しんか: gainExp の進化確定時に記録する。

   台帳は入場 (commitStageEntryDeparture / ボスラッシュ・無限の島の開始) で
   始まり、クリア結果を表示した時点で finishStageRunLedger が閉じる。
   全滅・リタイア・中断では discardStageRunLedger で捨てる。
--------------------------------------------------------- */

interface StageRunLootEntry {
  icon: string;
  iconHtml?: string;
  label: string;
  sort: number;
}

interface StageRunLedgerState {
  kind: string;
  stageNo: number | null;
  label: string;
  coins: number;
  exp: number;
  diamonds: number;
  proofs: number;
  items: Map<string, { label: string; icon: string; count: number }>;
  evolutions: string[];
  fighterLevels: Map<any, { name: string; level: number }>;
  fighterSet: Set<any>;
  equipSet: Set<any>;
  caughtSet: Set<string>;
  dexMilestoneSet: Set<number>;
  furnitureCounts: Map<string, number>;
  shipPartSet: Set<string>;
  storyItemSet: Set<string>;
  treasureMapSet: Set<string>;
}

let stageRunLedger: StageRunLedgerState | null = null;

function stageRunAllFighters(): any[] {
  const out: any[] = [];
  const pushAll = (list: any) => {
    if (!Array.isArray(list)) return;
    for (const f of list) if (f && !out.includes(f)) out.push(f);
  };
  if (typeof window !== 'undefined' && typeof (window as any).getAllFighters === 'function') {
    try { pushAll((window as any).getAllFighters()); } catch { /* 控えは取れる分だけでよい */ }
  }
  if (typeof window !== 'undefined') {
    pushAll((window as any).party);
    pushAll((window as any).box);
  }
  return out;
}

function stageRunEquipObjects(): Set<any> {
  const set = new Set<any>();
  const addAll = (list: any) => {
    if (!Array.isArray(list)) return;
    for (const it of list) if (it) set.add(it);
  };
  if (typeof window !== 'undefined') {
    addAll((window as any).playerEquipInventory);
    addAll((window as any).signatureEquipInventory);
  }
  for (const f of stageRunAllFighters()) {
    if (f.signatureEquip) set.add(f.signatureEquip);
    if (f.equips) {
      for (const part of ['頭', '服', '足']) {
        if (f.equips[part]) set.add(f.equips[part]);
      }
    }
  }
  return set;
}

function stageRunFurnitureCounts(): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (key: string, n: number) => {
    if (!key || !n) return;
    counts.set(key, (counts.get(key) || 0) + n);
  };
  if (typeof decorationInventory !== 'undefined' && decorationInventory) {
    for (const [key, n] of Object.entries(decorationInventory as Record<string, number>)) add(key, Number(n) || 0);
  }
  if (typeof placedDecorations !== 'undefined' && placedDecorations) {
    for (const key of Object.values(placedDecorations as Record<string, string>)) add(key, 1);
  }
  return counts;
}

function stageRunTreasureMaps(): Set<string> {
  const set = new Set<string>();
  const flags: any = (typeof window !== 'undefined' && typeof (window as any).storyFlags !== 'undefined')
    ? (window as any).storyFlags
    : ((typeof storyFlags !== 'undefined') ? storyFlags : null);
  if (flags) {
    for (const key of Object.keys(flags)) {
      if (key.startsWith('treasure_map_') && flags[key]) set.add(key.slice('treasure_map_'.length));
    }
  }
  return set;
}

function beginStageRunLedger(info?: { kind?: string; stageNo?: number | null; label?: string }): void {
  const fighters = stageRunAllFighters();
  const fighterLevels = new Map<any, { name: string; level: number }>();
  for (const f of fighters) fighterLevels.set(f, { name: f.name || '', level: Number(f.level) || 1 });
  stageRunLedger = {
    kind: (info && info.kind) || 'stage',
    stageNo: info && typeof info.stageNo === 'number' ? info.stageNo : null,
    label: (info && info.label) || '',
    coins: 0,
    exp: 0,
    diamonds: 0,
    proofs: 0,
    items: new Map(),
    evolutions: [],
    fighterLevels,
    fighterSet: new Set(fighters),
    equipSet: stageRunEquipObjects(),
    caughtSet: (typeof caughtMonsters !== 'undefined' && caughtMonsters) ? new Set(caughtMonsters) : new Set(),
    dexMilestoneSet: (typeof dexClaimedMilestones !== 'undefined' && dexClaimedMilestones) ? new Set(dexClaimedMilestones) : new Set(),
    furnitureCounts: stageRunFurnitureCounts(),
    shipPartSet: (typeof window !== 'undefined' && typeof (window as any).getOwnedShipParts === 'function')
      ? new Set((window as any).getOwnedShipParts()) : new Set(),
    storyItemSet: (typeof storyItems !== 'undefined' && storyItems) ? new Set(storyItems) : new Set(),
    treasureMapSet: stageRunTreasureMaps(),
  };
}
(window as any).beginStageRunLedger = beginStageRunLedger;

function isStageRunLedgerActive(): boolean {
  return !!stageRunLedger;
}
(window as any).isStageRunLedgerActive = isStageRunLedgerActive;

function getStageRunLedgerKind(): string {
  return stageRunLedger ? stageRunLedger.kind : '';
}
(window as any).getStageRunLedgerKind = getStageRunLedgerKind;

function recordStageRunCoins(amount: number): void {
  if (!stageRunLedger || !Number.isFinite(amount) || amount <= 0) return;
  stageRunLedger.coins += Math.floor(amount);
}
(window as any).recordStageRunCoins = recordStageRunCoins;

function recordStageRunExp(amount: number): void {
  if (!stageRunLedger || !Number.isFinite(amount) || amount <= 0) return;
  stageRunLedger.exp += Math.floor(amount);
}
(window as any).recordStageRunExp = recordStageRunExp;

function recordStageRunDiamonds(amount: number): void {
  if (!stageRunLedger || !Number.isFinite(amount) || amount <= 0) return;
  stageRunLedger.diamonds += Math.floor(amount);
}
(window as any).recordStageRunDiamonds = recordStageRunDiamonds;

function recordStageRunProofs(amount: number): void {
  if (!stageRunLedger || !Number.isFinite(amount) || amount <= 0) return;
  stageRunLedger.proofs += Math.floor(amount);
}
(window as any).recordStageRunProofs = recordStageRunProofs;

/** どうぐ・実り・魚・えさなど、個数で数える獲得。key は集計キー、label は表示名 */
function recordStageRunItem(key: string, label: string, count: number = 1, icon: string = '🎒'): void {
  if (!stageRunLedger || !key || !Number.isFinite(count) || count <= 0) return;
  const cur = stageRunLedger.items.get(key);
  if (cur) cur.count += Math.floor(count);
  else stageRunLedger.items.set(key, { label, icon, count: Math.floor(count) });
}
(window as any).recordStageRunItem = recordStageRunItem;

function recordStageRunEvolution(preName: string, postName: string): void {
  if (!stageRunLedger || !postName) return;
  stageRunLedger.evolutions.push(preName ? `${preName} → ${postName}` : postName);
}
(window as any).recordStageRunEvolution = recordStageRunEvolution;

function stageRunEquipLabel(item: any): { label: string; icon: string } {
  if (item && typeof item.key === 'string' && typeof window !== 'undefined'
    && typeof (window as any).getSignatureEquipDef === 'function') {
    const def = (window as any).getSignatureEquipDef(item.key);
    if (def) return { label: `${def.name}（専用装備）`, icon: '✨' };
  }
  const partIcon: Record<string, string> = { '頭': '👑', '服': '🛡️', '足': '👢' };
  const rarity = Number(item && item.rarity) || 0;
  const stars = rarity > 0 ? ` ${'★'.repeat(Math.min(5, rarity))}` : '';
  return { label: `${(item && item.name) || 'そうび'}${stars}`, icon: partIcon[item && item.part] || '⚔️' };
}

/** 入場中の獲得を、クリア結果に出す行の一覧にする (台帳は閉じない) */
function buildStageRunLootEntries(): StageRunLootEntry[] {
  if (!stageRunLedger) return [];
  const L = stageRunLedger;
  const entries: StageRunLootEntry[] = [];
  const push = (sort: number, icon: string, label: string, iconHtml?: string) => {
    entries.push({ sort, icon, label, iconHtml });
  };

  if (L.coins > 0) push(10, '金', `コイン +${L.coins}`, '<span class="icon-coin"></span>');
  if (L.exp > 0) push(11, '✨', `けいけんち +${L.exp}（みかた全員）`);
  if (L.diamonds > 0) push(12, '💎', `ダイヤ +${L.diamonds}`);
  if (L.proofs > 0) push(13, '証', `証 +${L.proofs}`, '<span class="icon-proof"></span>');

  // レベルアップ (入場時の控えとの差分)
  const fightersNow = stageRunAllFighters();
  for (const f of fightersNow) {
    const before = L.fighterLevels.get(f);
    if (!before) continue;
    const nowLevel = Number(f.level) || before.level;
    if (nowLevel > before.level) {
      push(20, '⬆️', `${f.name || before.name} Lv.${before.level} → Lv.${nowLevel}`);
    }
  }
  for (const evo of L.evolutions) push(21, '🌟', `しんか：${evo}`);

  // 新しく仲間になった個体 (捕獲・ストーリー加入・イベント報酬)
  for (const f of fightersNow) {
    if (L.fighterSet.has(f)) continue;
    const lv = Number(f.level) || 1;
    const rarity = Number(f.rarity) || 0;
    const stars = rarity > 0 ? ` ${'★'.repeat(Math.min(5, rarity))}` : '';
    push(30, '🍱', `なかま：${f.name || 'なかま'} Lv.${lv}${stars}`);
  }

  // 図鑑の新規登録とマイルストーン
  if (typeof caughtMonsters !== 'undefined' && caughtMonsters) {
    const newNames: string[] = [];
    caughtMonsters.forEach((name: string) => { if (!L.caughtSet.has(name)) newNames.push(name); });
    newNames.sort();
    for (const name of newNames) push(31, '📖', `ずかんに新規登録：${name}`);
  }
  if (typeof dexClaimedMilestones !== 'undefined' && dexClaimedMilestones) {
    const milestones: any[] = (typeof window !== 'undefined' && Array.isArray((window as any).DEX_MILESTONES))
      ? (window as any).DEX_MILESTONES : [];
    const gained: number[] = [];
    dexClaimedMilestones.forEach((n: number) => { if (!L.dexMilestoneSet.has(n)) gained.push(n); });
    gained.sort((a, b) => a - b);
    for (const n of gained) {
      const m = milestones.find((x: any) => x && x.count === n);
      push(32, '📖', `ずかん ${n}種たっせい！${m && m.label ? ` ${m.label}` : ''}`);
    }
  }

  // どうぐ・実り・魚・えさ (付与経路で記録した分)
  const itemEntries = Array.from(L.items.values()).sort((a, b) => a.label.localeCompare(b.label, 'ja'));
  for (const it of itemEntries) {
    push(40, it.icon, it.count > 1 ? `${it.label} ×${it.count}` : it.label);
  }

  // 装備 (実状態の差分。同じ名前はまとめる)
  const equipCounts = new Map<string, { label: string; icon: string; count: number }>();
  for (const item of stageRunEquipObjects()) {
    if (L.equipSet.has(item)) continue;
    const { label, icon } = stageRunEquipLabel(item);
    const cur = equipCounts.get(label);
    if (cur) cur.count++;
    else equipCounts.set(label, { label, icon, count: 1 });
  }
  for (const e of Array.from(equipCounts.values()).sort((a, b) => a.label.localeCompare(b.label, 'ja'))) {
    push(50, e.icon, e.count > 1 ? `${e.label} ×${e.count}` : e.label);
  }

  // 家具
  const furnitureNow = stageRunFurnitureCounts();
  const furnitureKeys = Array.from(furnitureNow.keys()).sort();
  for (const key of furnitureKeys) {
    const diff = (furnitureNow.get(key) || 0) - (L.furnitureCounts.get(key) || 0);
    if (diff <= 0) continue;
    const def = (typeof window !== 'undefined' && typeof (window as any).getDecorationItemDef === 'function')
      ? (window as any).getDecorationItemDef(key) : null;
    push(60, (def && def.icon) || '🪑', `家具：${(def && def.label) || key}${diff > 1 ? ` ×${diff}` : ''}`);
  }

  // 船パーツ
  if (typeof window !== 'undefined' && typeof (window as any).getOwnedShipParts === 'function') {
    for (const key of (window as any).getOwnedShipParts()) {
      if (L.shipPartSet.has(key)) continue;
      const def = typeof (window as any).getShipPartDef === 'function' ? (window as any).getShipPartDef(key) : null;
      push(61, '⛵', `船パーツ：${(def && def.name) || key}`);
    }
  }

  // 証アイテム (ボスの証など)
  if (typeof storyItems !== 'undefined' && storyItems) {
    const storyDefs: any[] = (typeof window !== 'undefined' && (window as any).STORY_ITEMS)
      ? Object.values((window as any).STORY_ITEMS) : [];
    const gained: string[] = [];
    storyItems.forEach((id: string) => { if (!L.storyItemSet.has(id)) gained.push(id); });
    gained.sort();
    for (const id of gained) {
      const def = storyDefs.find((x: any) => x && x.id === id);
      push(62, '証', (def && def.name) || id, '<span class="icon-proof"></span>');
    }
  }

  // お宝地図
  for (const id of Array.from(stageRunTreasureMaps()).sort()) {
    if (!L.treasureMapSet.has(id)) push(63, '🗺️', 'お宝地図');
  }

  entries.sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label, 'ja'));
  return entries;
}
(window as any).buildStageRunLootEntries = buildStageRunLootEntries;

/** クリア結果を表示する時点で台帳を閉じ、表示行を返す */
function finishStageRunLedger(): StageRunLootEntry[] {
  const entries = buildStageRunLootEntries();
  stageRunLedger = null;
  return entries;
}
(window as any).finishStageRunLedger = finishStageRunLedger;

/** 全滅・リタイア・中断では獲得一覧を出さずに台帳を捨てる */
function discardStageRunLedger(): void {
  stageRunLedger = null;
}
(window as any).discardStageRunLedger = discardStageRunLedger;
