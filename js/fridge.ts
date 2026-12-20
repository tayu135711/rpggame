/* =========================================================
   fridge.ts — 冷蔵庫・期限印字・カビ感染・ラッピング (2026/12/18 追加)
   依存: config.ts (FRIDGE_* / WRAP_*), party.ts (Fighter型)
   読み込み順: config.ts → ... → party.ts → fridge.ts → freshness.ts → stomach.ts
   UI(棚画面・3D期限探し・演出)は island-dex.ts 側の担当で、ここは純ロジックだけを持つ。

   仕様の核:
   - 棚は上・中・下の3段×4体=12体/ページ(2026/12/19 刷新)。多くなったらページ送り(fridgePage)。
   - 旧セーブ(各段6体)の slot 4/5 は autoPlaceFridge が同じ段の空きマスへ読み替える(段=鮮度倍率は保つ)。
   - 鮮度の減りは FRIDGE_DECAY_MULT(0.1)に棚倍率(上1.2/中1.0/下0.7)と
     ラップ倍率(成功0.7/大成功0.4)を掛ける。未配置は中段扱い(1.0)。
   - ラッピング判定は1キャラ1回(大成功15%/成功55%/失敗30%)。
     成功=HP・攻撃+5%、大成功=+10%(ラップ中のみ。反映量を wrapBonusHp/Atk に記録し、
     外すときに正確に戻す。レベルアップは加算式なので再計算で壊れない)。
   - カビは島帰還時に、同じページ・同じ段の左右隣へうつる。ラップ中は感染源にならない。
     パーティは対象外(box だけを渡す設計)。
========================================================= */

type ExpiryPrintPos = 'back' | 'bottom' | 'side';
type WrapResult = 'fail' | 'success' | 'great';

/**
 * ラッピング映像の差し込み口 (2026/12/18 決定)。
 * 成功用(短い)と大成功用(別の長め)の2つを用意する。素材がまだ無いため
 * 今回はどちらも null(=映像なし・通常演出)。素材が届いたらここへパスを入れるだけで、
 * UI側は getWrapVideoSource(result) の戻り値があれば映像、無ければ通常演出に倒せる。
 */
const WRAP_VIDEO_SOURCES: Record<'success' | 'great', string | null> = {
  success: null,
  great: null,
};

/** 判定結果に対応する映像の差し込み口。失敗・未判定・素材なしは null(通常演出) */
function getWrapVideoSource(result: string | null | undefined): string | null {
  if (result === 'success' || result === 'great') return WRAP_VIDEO_SOURCES[result];
  return null;
}

const EXPIRY_PRINT_POSITIONS: ExpiryPrintPos[] = ['back', 'bottom', 'side'];

/** 配置が有効か(段0-2・マス0-3・ページ0以上がそろっているか) */
function isFridgePlaced(fighter: Fighter | null | undefined): boolean {
  if (!fighter) return false;
  return Number.isInteger(fighter.fridgeShelf) && (fighter.fridgeShelf as number) >= 0 && (fighter.fridgeShelf as number) < FRIDGE_SHELF_COUNT
    && Number.isInteger(fighter.fridgeSlot) && (fighter.fridgeSlot as number) >= 0 && (fighter.fridgeSlot as number) < FRIDGE_SHELF_CAP
    && Number.isInteger(fighter.fridgePage) && (fighter.fridgePage as number) >= 0;
}

/** 旧配置(各段6体時代の slot 4/5)か。読み替え前でも段だけは有効として扱う */
function isLegacyFridgePlaced(fighter: Fighter | null | undefined): boolean {
  if (!fighter) return false;
  return Number.isInteger(fighter.fridgeShelf) && (fighter.fridgeShelf as number) >= 0 && (fighter.fridgeShelf as number) < FRIDGE_SHELF_COUNT
    && Number.isInteger(fighter.fridgeSlot) && (fighter.fridgeSlot as number) >= FRIDGE_SHELF_CAP && (fighter.fridgeSlot as number) <= 5
    && Number.isInteger(fighter.fridgePage) && (fighter.fridgePage as number) >= 0;
}

/**
 * 冷蔵庫まわりのフィールドを補完・検証する。
 * - 期限印字場所が未決定ならランダムに決める(個体ごとに固定される)
 * - 配置が壊れていれば未配置(null)に戻す
 * - ラップ判定が不正値なら未判定(null)、失敗・未判定なら wrapped=false
 * - ラップ上乗せの反映量と wrapped の食い違いを直す(反映済みなのに外れている等)
 */
function ensureFridgeFields(fighter: Fighter, rng: () => number = Math.random): Fighter {
  if (!fighter) return fighter;
  if (!EXPIRY_PRINT_POSITIONS.includes(fighter.expiryPrintPos as ExpiryPrintPos)) {
    const r = Math.min(0.999999, Math.max(0, rng()));
    fighter.expiryPrintPos = EXPIRY_PRINT_POSITIONS[Math.floor(r * EXPIRY_PRINT_POSITIONS.length)];
  }
  if (typeof fighter.expiryChecked !== 'boolean') fighter.expiryChecked = false;
  // 旧配置(slot 4/5)はここでは消さない。autoPlaceFridge が同じ段へ読み替える
  if (!isFridgePlaced(fighter) && !isLegacyFridgePlaced(fighter)) {
    fighter.fridgeShelf = null;
    fighter.fridgeSlot = null;
    fighter.fridgePage = null;
  }
  if (fighter.wrapResult !== 'fail' && fighter.wrapResult !== 'success' && fighter.wrapResult !== 'great') {
    fighter.wrapResult = null; // 未判定('none'・不正値もここへ寄せる)
  }
  if (typeof fighter.wrapBonusHp !== 'number' || !Number.isFinite(fighter.wrapBonusHp) || fighter.wrapBonusHp < 0) fighter.wrapBonusHp = 0;
  if (typeof fighter.wrapBonusAtk !== 'number' || !Number.isFinite(fighter.wrapBonusAtk) || fighter.wrapBonusAtk < 0) fighter.wrapBonusAtk = 0;
  const canWrap = fighter.wrapResult === 'success' || fighter.wrapResult === 'great';
  if (!canWrap) fighter.wrapped = false;
  if (typeof fighter.wrapped !== 'boolean') fighter.wrapped = false;
  // 上乗せの反映状態を wrapped に合わせる(直接 wrapped を書き換えた場合の自己修復)。
  // 片側だけ記録が壊れた場合も、欠けた側だけを補う(2026/12/20 バグ点検)
  if (fighter.wrapped && (fighter.wrapBonusHp === 0 || fighter.wrapBonusAtk === 0)) {
    applyWrapStatBonus(fighter);
  } else if (!fighter.wrapped && (fighter.wrapBonusHp > 0 || fighter.wrapBonusAtk > 0)) {
    removeWrapStatBonus(fighter);
  }
  return fighter;
}

/**
 * 未配置の仲間を空きマスへ自動配置する。順序は中段→下段→上段(仕様: 中段から順)、
 * ページが埋まったら次のページへ進むので、未配置は残らない。
 * 既に配置済みの仲間は動かさない。同じマスの重なりは後から来た方を未配置として置き直す。
 * 戻り値: 新しく配置した人数。
 */
function autoPlaceFridge(boxList: Fighter[]): number {
  if (!Array.isArray(boxList)) return 0;
  const occupied = new Set<string>();
  const keyOf = (page: number, shelf: number, slot: number) => `${page}:${shelf}:${slot}`;
  const unplaced: Fighter[] = [];
  const legacy: Fighter[] = [];
  for (const fighter of boxList) {
    if (!fighter) continue;
    ensureFridgeFields(fighter);
    if (isFridgePlaced(fighter)) {
      const key = keyOf(fighter.fridgePage as number, fighter.fridgeShelf as number, fighter.fridgeSlot as number);
      if (!occupied.has(key)) { occupied.add(key); continue; }
      // 重なっていたら未配置に戻して置き直す
      fighter.fridgeShelf = null; fighter.fridgeSlot = null; fighter.fridgePage = null;
    } else if (isLegacyFridgePlaced(fighter)) {
      legacy.push(fighter);
      continue;
    }
    unplaced.push(fighter);
  }
  // 旧配置(slot 4/5)の読み替え: 段(鮮度倍率)は保ち、元のページ以降の同じ段の空きへ移す
  let placed = 0;
  for (const fighter of legacy) {
    const shelf = fighter.fridgeShelf as number;
    const fromPage = fighter.fridgePage as number;
    let done = false;
    for (let page = fromPage; !done; page++) {
      for (let slot = 0; slot < FRIDGE_SHELF_CAP; slot++) {
        const key = keyOf(page, shelf, slot);
        if (occupied.has(key)) continue;
        fighter.fridgePage = page;
        fighter.fridgeShelf = shelf;
        fighter.fridgeSlot = slot;
        occupied.add(key);
        placed++;
        done = true;
        break;
      }
    }
  }
  const shelfOrder = [1, 2, 0]; // 中段→下段→上段
  for (const fighter of unplaced) {
    let done = false;
    for (let page = 0; !done; page++) {
      for (const shelf of shelfOrder) {
        for (let slot = 0; slot < FRIDGE_SHELF_CAP; slot++) {
          const key = keyOf(page, shelf, slot);
          if (occupied.has(key)) continue;
          fighter.fridgePage = page;
          fighter.fridgeShelf = shelf;
          fighter.fridgeSlot = slot;
          occupied.add(key);
          placed++;
          done = true;
          break;
        }
        if (done) break;
      }
    }
  }
  // 空きページを詰める(2026/12/20 バグ点検): 捨てる・パーティへ戻す等で前のページが
  // 空になると、空のページが表示され続けた。ページの並び順・段・マスは保ったまま
  // 使われているページだけを0から振り直す(鮮度倍率は段で決まるので変わらない)。
  const usedPages = Array.from(new Set(
    boxList.filter(f => f && isFridgePlaced(f)).map(f => f.fridgePage as number)
  )).sort((a, b) => a - b);
  if (usedPages.some((page, i) => page !== i)) {
    const remap = new Map(usedPages.map((page, i) => [page, i]));
    for (const fighter of boxList) {
      if (fighter && isFridgePlaced(fighter)) fighter.fridgePage = remap.get(fighter.fridgePage as number) as number;
    }
  }
  return placed;
}

/** 棚の鮮度減り倍率(FRIDGE_DECAY_MULT に掛ける)。未配置は中段扱い1.0 */
function fridgeShelfDecayMult(fighter: Fighter | null | undefined): number {
  // 読み替え前の旧配置でも段の倍率は効かせる(ロード時のオフライン劣化が autoPlace より先のため)
  if (!fighter || (!isFridgePlaced(fighter) && !isLegacyFridgePlaced(fighter))) return FRIDGE_SHELF_DECAY_MULTS[1] ?? 1;
  return FRIDGE_SHELF_DECAY_MULTS[fighter.fridgeShelf as number] ?? 1;
}

/** ラップ中の鮮度減り倍率。成功0.7/大成功0.4、それ以外(未ラップ・失敗)は1 */
function wrapDecayMult(fighter: Fighter | null | undefined): number {
  if (!fighter || !fighter.wrapped) return 1;
  if (fighter.wrapResult === 'success' || fighter.wrapResult === 'great') return WRAP_DECAY_MULT[fighter.wrapResult];
  return 1;
}

/** ラップ中のステータス倍率。成功1.05/大成功1.10、それ以外は1 */
function wrapStatMult(fighter: Fighter | null | undefined): number {
  if (!fighter || !fighter.wrapped) return 1;
  if (fighter.wrapResult === 'success' || fighter.wrapResult === 'great') return 1 + WRAP_STAT_BONUS[fighter.wrapResult];
  return 1;
}

/** ラップ上乗せを maxHp/atk へ反映する(反映量を記録するので外すときに正確に戻せる) */
function applyWrapStatBonus(fighter: Fighter): void {
  if (!fighter || (fighter.wrapResult !== 'success' && fighter.wrapResult !== 'great')) return;
  const bonus = WRAP_STAT_BONUS[fighter.wrapResult];
  // 記録がある側は反映済みとして触らず、欠けた側だけを補う(片側破損の自己修復)
  if (!((fighter.wrapBonusHp || 0) > 0)) {
    const hpBonus = Math.max(1, Math.round((fighter.maxHp || 0) * bonus));
    fighter.wrapBonusHp = hpBonus;
    fighter.maxHp = (fighter.maxHp || 0) + hpBonus;
    if (fighter.hp > 0) fighter.hp = Math.min(fighter.maxHp, fighter.hp + hpBonus);
  }
  if (!((fighter.wrapBonusAtk || 0) > 0)) {
    const atkBonus = Math.max(1, Math.round((fighter.atk || 0) * bonus));
    fighter.wrapBonusAtk = atkBonus;
    fighter.atk = (fighter.atk || 0) + atkBonus;
  }
}

/** ラップ上乗せを外す(反映量ぶんだけ戻す。レベルアップ等の伸びは残る) */
function removeWrapStatBonus(fighter: Fighter): void {
  if (!fighter) return;
  const hpBonus = fighter.wrapBonusHp || 0;
  const atkBonus = fighter.wrapBonusAtk || 0;
  if (hpBonus <= 0 && atkBonus <= 0) return;
  fighter.maxHp = Math.max(1, (fighter.maxHp || 0) - hpBonus);
  fighter.atk = Math.max(0, (fighter.atk || 0) - atkBonus);
  if (fighter.hp > 0) fighter.hp = Math.max(1, Math.min(fighter.maxHp, fighter.hp - hpBonus));
  else fighter.hp = Math.min(fighter.hp || 0, fighter.maxHp);
  fighter.wrapBonusHp = 0;
  fighter.wrapBonusAtk = 0;
}

/**
 * ラップを着ける/外す(UIは wrapped を直接書き換えずこれを使うこと)。
 * 成功・大成功の個体だけ着けられる。外しても判定結果は残り、再度包むと同じ結果が効く。
 * 戻り値: 状態が変わったら true。
 */
function setFridgeWrapped(fighter: Fighter, wrapped: boolean): boolean {
  if (!fighter) return false;
  ensureFridgeFields(fighter);
  const canWrap = fighter.wrapResult === 'success' || fighter.wrapResult === 'great';
  const next = !!wrapped && canWrap;
  if (fighter.wrapped === next) return false;
  fighter.wrapped = next;
  if (next) applyWrapStatBonus(fighter);
  else removeWrapStatBonus(fighter);
  return true;
}

/**
 * ラッピング判定(1キャラ1回)。未判定のときだけ判定し、結果を返す。
 * 大成功15% / 成功55% / 失敗30%。成功・大成功はそのままラップ中になり上乗せが付く。
 * 判定済みなら何もせず null を返す(やり直し不可)。
 */
function judgeWrap(fighter: Fighter, rng: () => number = Math.random): WrapResult | null {
  if (!fighter) return null;
  ensureFridgeFields(fighter);
  if (fighter.wrapResult === 'fail' || fighter.wrapResult === 'success' || fighter.wrapResult === 'great') return null;
  const r = rng();
  // 0.15+0.55 が浮動小数点で 0.7000000000000001 になるため、境界は丸めて比べる
  const successThreshold = Math.round((WRAP_GREAT_RATE + WRAP_SUCCESS_RATE) * 1e9) / 1e9;
  const result: WrapResult = r < WRAP_GREAT_RATE ? 'great'
    : r < successThreshold ? 'success' : 'fail';
  fighter.wrapResult = result;
  if (result === 'fail') {
    fighter.wrapped = false;
  } else {
    fighter.wrapped = true;
    applyWrapStatBonus(fighter);
  }
  return result;
}

/** カビの感染源になるか(かびていて、ラップされていない) */
function isFridgeMoldSource(fighter: Fighter | null | undefined): boolean {
  return !!fighter && !!fighter.molded && !fighter.wrapped;
}

/**
 * 冷蔵庫のカビ感染。配置済みで感染源(molded かつ未ラップ)の各個体が、
 * 同じページ・同じ段の左右隣の未カビ個体1体へうつす(左を優先)。
 * 1回の呼び出しで新しく感染した個体からは連鎖しない(島帰還ごとに1歩ずつ広がる)。
 * パーティは対象外(box だけを渡すこと)。戻り値: 新しく感染した仲間の名前の配列。
 */
function spreadFridgeMold(boxList: Fighter[]): string[] {
  if (!Array.isArray(boxList)) return [];
  autoPlaceFridge(boxList); // 旧配置の読み替えを先に済ませ、隣判定を12体/ページで正しくする
  const byPosition = new Map<string, Fighter>();
  for (const fighter of boxList) {
    if (!fighter) continue;
    ensureFridgeFields(fighter);
    if (isFridgePlaced(fighter)) {
      byPosition.set(`${fighter.fridgePage}:${fighter.fridgeShelf}:${fighter.fridgeSlot}`, fighter);
    }
  }
  // 腐らない仲間(タケオ・桜餅・お絵かき等、鮮度対象外)は感染源にも感染先にもしない
  const canMold = (f: Fighter) => typeof isFreshnessTarget !== 'function' || isFreshnessTarget(f);
  // 感染源は呼び出し時点の状態で固定する(新規感染からの連鎖を防ぐ)
  const sources = boxList.filter((f) => f && isFridgePlaced(f) && isFridgeMoldSource(f) && canMold(f));
  const newlyInfected: Fighter[] = [];
  for (const source of sources) {
    const page = source.fridgePage as number;
    const shelf = source.fridgeShelf as number;
    const slot = source.fridgeSlot as number;
    for (const neighborSlot of [slot - 1, slot + 1]) {
      if (neighborSlot < 0 || neighborSlot >= FRIDGE_SHELF_CAP) continue;
      const neighbor = byPosition.get(`${page}:${shelf}:${neighborSlot}`);
      if (!neighbor || neighbor.molded || newlyInfected.includes(neighbor) || !canMold(neighbor)) continue;
      newlyInfected.push(neighbor);
      neighbor.molded = true;
      neighbor.moldedFrom = source.typeRef ? (source.typeRef.name || source.name) : source.name;
      break; // 感染源1体につき隣の1体まで
    }
  }
  return newlyInfected.map((f) => f.name);
}

/**
 * 期限印字の表示用情報。冷蔵庫では「あと○日」を出さない方針なので残り日数は出さず、
 * 期限の種類(消費/賞味)と状態名だけを返す。UIは pos の場所へ text を印字する。
 * kind: 'use'=消費期限(赤印字) / 'best'=賞味期限(黒印字)。
 */
function expiryPrintLabel(fighter: Fighter): { kind: 'use' | 'best'; pos: ExpiryPrintPos; text: string; checked: boolean; status: string } {
  ensureFridgeFields(fighter);
  let kind: 'use' | 'best' = 'use';
  if (typeof getDeadlineType === 'function') {
    kind = getDeadlineType(fighter) === 'best' ? 'best' : 'use';
  } else if (typeof FRESHNESS_TABLE !== 'undefined') {
    const name = fighter.typeRef ? fighter.typeRef.name : fighter.name;
    const table = name ? FRESHNESS_TABLE[name] : undefined;
    if (table) kind = table.deadlineType;
  }
  // 状態名は経過時間と期限から直接出す(tickFreshness の副作用を起こさない)
  let status = '新鮮';
  const name = fighter.typeRef ? fighter.typeRef.name : fighter.name;
  const table = (typeof FRESHNESS_TABLE !== 'undefined' && name) ? FRESHNESS_TABLE[name] : undefined;
  if (table) {
    const elapsed = fighter.freshnessElapsedMs || 0;
    if (elapsed >= table.useByMs) status = kind === 'use' ? '消費期限切れ' : '傷んでいる';
    else if (elapsed >= table.bestBeforeMs) status = kind === 'use' ? 'もうすぐ期限' : '賞味期限切れ';
  }
  const label = kind === 'use' ? '消費期限' : '賞味期限';
  return {
    kind,
    pos: fighter.expiryPrintPos as ExpiryPrintPos,
    text: `${label}・${status}`,
    checked: !!fighter.expiryChecked,
    status,
  };
}

// 他のファイル(UI担当・freshness・island-stage)からも参照できるよう公開
(window as any).WRAP_VIDEO_SOURCES = WRAP_VIDEO_SOURCES;
(window as any).getWrapVideoSource = getWrapVideoSource;
(window as any).ensureFridgeFields = ensureFridgeFields;
(window as any).isFridgePlaced = isFridgePlaced;
(window as any).isLegacyFridgePlaced = isLegacyFridgePlaced;
(window as any).autoPlaceFridge = autoPlaceFridge;
(window as any).fridgeShelfDecayMult = fridgeShelfDecayMult;
(window as any).wrapDecayMult = wrapDecayMult;
(window as any).wrapStatMult = wrapStatMult;
(window as any).setFridgeWrapped = setFridgeWrapped;
(window as any).judgeWrap = judgeWrap;
(window as any).isFridgeMoldSource = isFridgeMoldSource;
(window as any).spreadFridgeMold = spreadFridgeMold;
(window as any).expiryPrintLabel = expiryPrintLabel;
