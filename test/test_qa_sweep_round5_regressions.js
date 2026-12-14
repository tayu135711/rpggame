/**
 * test/test_qa_sweep_round5_regressions.js — 全面点検(2026/12/04)で直したバグの回帰テスト
 * 実行方法: node test/test_qa_sweep_round5_regressions.js
 *
 * 対象:
 *  R5-1 index.html の legacy script 一覧コメントが途中で閉じてしまい、コメントのつもりの
 *       script タグが実物になっていた(本番で全 .ts が404、開発では全ファイル二重実行)。
 *       → 一覧の script タグが全てコメントの中にあることを、コメントの開閉を走査して確認する。
 *  R5-2 #field-modal に初期非表示ルールが無く、起動直後から表示されていた
 *       (他のモーダルと同じ欠陥)。全モーダルについて「隠す仕組みがあること」を確認する。
 *       ※ fishing-tournament-modal は別バッチ(zip cp)で修正済みのため、
 *         この土台(f051917)では対象から外している。統合後に外してよい。
 *  R5-3 図鑑の「発見」数がタケオ分を数えず、満タンに届かなかった(island-dex.ts)。
 *       → renderDexGrid が discoveredCount(タケオ込み)で表示していることを確認する。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('index.html');
const css = read('css/style.css');
const dexSrc = read('js/island-dex.ts');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- R5-1: legacy script タグが全てコメント内にある ----------
{
  // コメントの開閉を順に走査し、各 script タグの位置がコメント内かどうかを判定する
  const events = [];
  const re = /<!--|-->|<script\s+src="js\//g;
  let m;
  while ((m = re.exec(html)) !== null) {
    events.push({ token: m[0].startsWith('<script') ? 'script' : m[0], at: m.index });
  }
  let inComment = false;
  let liveScripts = 0;
  let commentedScripts = 0;
  for (const e of events) {
    if (e.token === '<!--') inComment = true;
    else if (e.token === '-->') inComment = false;
    else if (e.token === 'script') {
      if (inComment) commentedScripts++; else liveScripts++;
    }
  }
  check('index.html の legacy script タグに、コメントの外で生きているものが無い', liveScripts === 0, `生きているタグ: ${liveScripts}件`);
  check('legacy script タグの一覧自体は残っている(同期テストの前提)', commentedScripts >= 80, `コメント内: ${commentedScripts}件`);
}

// ---------- R5-2: 全モーダルに初期非表示の仕組みがある ----------
{
  // CSS をルール単位に分け、「#id を含むセレクタ かつ display:none を含む本体」を探す
  const ruleBlocks = [];
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  let rm;
  while ((rm = ruleRe.exec(css)) !== null) ruleBlocks.push({ sel: rm[1], body: rm[2] });
  const cssHides = (id) => ruleBlocks.some(r => r.sel.includes('#' + id) && /display\s*:\s*none/.test(r.body));

  const modalIds = [...html.matchAll(/id="([a-zA-Z0-9-]+-modal)"/g)].map(x => x[1]);
  const uniqueIds = [...new Set(modalIds)];
  check('モーダルの id が取得できる', uniqueIds.length >= 20, `${uniqueIds.length}件`);
  const skip = new Set([]); // 釣り大会モーダルは撤廃済み(2026/12/07)
  for (const id of uniqueIds) {
    if (skip.has(id)) continue;
    const tagMatch = html.match(new RegExp(`<[^>]*id="${id}"[^>]*>`));
    const tag = tagMatch ? tagMatch[0] : '';
    const inlineHidden = /display\s*:\s*none/.test(tag) || /\shidden(\s|>|=)/.test(tag);
    check(`#${id} は初期状態で隠れている`, cssHides(id) || inlineHidden, 'CSS の display:none ルールも inline の非表示も無い');
  }
}

// ---------- R5-3: 図鑑の発見数がタケオ込みで計算される ----------
{
  // 2026/12/10 追随: 発見の分子は実在する名前だけ数える形になった(タケオ分 +1 は維持)
  check('図鑑の発見数はタケオ分を含む discoveredCount で計算される',
    dexSrc.includes('const discoveredCount = Array.from(discovered).filter') && dexSrc.includes('+ (takeoProfile ? 1 : 0);'));
  check('図鑑の進捗表示は discoveredCount を使う',
    dexSrc.includes('発見 ${discoveredCount}/${totalDexCount}'));
}

// ---------- R5-4〜: 第2弾の修正(子調査A/B/Dの確定バグ) ----------
const battleCommandsSrc = read('js/battle-commands.ts');
const battleUiSrc = read('js/battle-ui.ts');
const saveSrc = read('js/save.ts');
const mazeGenSrc = read('js/maze-generate.ts');

check('R5-4 ボス戦の逃走判定は生存中の全敵を見る(召喚・分身経由の逃走防止)',
  // 2026/12/04 追随(判断バッチ): 衛兵ボス(isGuardBoss)もボス級として逃走不可に
  // 統一されたため、判定は isBoss || isGuardBoss を見る形になった。意図
  // (生存中の全敵を走査し、ボス級が1体でも生きていれば逃走不可)は不変。
  // 振る舞いの正は test_qa_sweep_round1_battle.js の同項目も参照。
  // 2026/12/08 追随(夜間監査): fleeableEvent の衛兵ボスだけ例外で逃走できる
  // 仕様が入ったため、判定は fleeBlockers へ生存中のボス級を集めてから
  // 「例外でないボス級が1体でもいれば不可」と見る形になった。
  // 2026/12/09 追随(逃走不可の戦闘): 判定は battle-ui.ts の battleFleeBlocked に
  // 集約された(ボタン無効化と実行時保険が同じ判定を使う)。意図は不変:
  // 生存中の全敵を走査し、例外でないボス級が1体でも生きていれば逃走不可。
  battleUiSrc.includes('function battleFleeBlocked(): boolean {')
  // 2026/12/10 追随(逃走フラグ棚卸し): ボス撃破後に召喚した雑魚だけが残っても
  // 逃走が解けないよう、判定結果を battleState へ保持する形になった。
  // 生存中の全敵を走査する some() 自体は不変。
  && battleUiSrc.includes('battleState.enemies.some((en: any) => en && en.hp > 0 && !en.fleeableEvent')
  && battleUiSrc.includes('fleeBlockedLatch')
  // 2026/12/09 追随(オンライン戦闘統合): 協力ボス(en.isCoopBattle)も逃走不可に加わった。
  && battleUiSrc.includes('(en.isBoss || en.isCoopBattle || en.isGuardBoss')
  && battleCommandsSrc.includes('(window as any).battleFleeBlocked()'));
check('R5-5 敵の継続ダメージ処理は配列の複製を回す(除去で次の敵が飛ばない)',
  battleUiSrc.includes('battleState.enemies.slice().forEach((e: BattleEnemy) => {'));
check('R5-6 戦闘実習の開始条件は完了フラグ(seenTakeoBattlePractice)で判定される',
  battleUiSrc.includes('window.storyFlags.seenTakeoBattlePractice') && battleUiSrc.includes('!battlePracticeDone'));
check('R5-7 セーブの消費アイテムフォールバックが実初期値(4/2)に統一されている',
  !saveSrc.includes('potion: 3, revive: 1'));
check('R5-8 ミニマップ拡大のキャンバスは vh でも制限され、overlay はスクロールできる',
  css.includes('width: min(340px, 78vw, 52vh);') && /#minimap-zoom-overlay \{[^}]*overflow: auto;/.test(css));
check('R5-9 進化・釣果のボックスに高さ制限がある',
  /#evolution-box \{[^}]*max-height: calc\(100dvh - 24px\);/.test(css) && /#fish-catch-box \{[^}]*max-height: calc\(100dvh - 24px\);/.test(css));
{
  const stageFiles = ['maze-stage1.ts', 'maze-stage2.ts', 'maze-stage3.ts', 'maze-stage5.ts', 'maze-stage6.ts', 'maze-stage7.ts', 'maze-stage8.ts', 'maze-stage13.ts', 'maze-stage14-16.ts'];
  let unclamped = 0;
  for (const f of stageFiles) {
    const src = read('js/' + f);
    for (const line of src.split('\n')) {
      if (line.includes('startZ - 1.3 * (i + 1)') && !line.includes('Math.max(')) unclamped++;
    }
  }
  check('R5-10 追従モデルの初期位置は全ステージで壁の内側にクランプされる', unclamped === 0, `未クランプ: ${unclamped}件`);
}
check('R5-11 NPC配置は宝箱・隠し要素・回廊入口のセルを除外し、選んだセルを書き戻す',
  mazeGenSrc.includes('function placedObjectCells(')
  && (mazeGenSrc.match(/placedObjectCells\(cols, rows, cellConst\)/g) || []).length >= 2
  && mazeGenSrc.includes('if (usedCells) usedCells.add(key);'));

// ---------- R5-12〜: 第3弾の修正(子調査F/Gの確定バグ) ----------
const stage2Src = read('js/maze-stage2.ts');
const battleSceneSrc = read('js/battle-scene.ts');
check('R5-12 ステージ2のスイッチ部屋に床パッチが敷かれる',
  stage2Src.includes('const patch = new THREE.Mesh(new THREE.PlaneGeometry(cellConst, cellConst), mazeFloorMat);'));
check('R5-13 ステージ2の木・松明・散布装飾は歩行不可セルを除外する',
  (stage2Src.match(/if \(wagashiBlocked\.has\(`\$\{r\},\$\{c\}`\)\) continue;/g) || []).length >= 4
  && stage2Src.includes('...[...wagashiBlocked].map('));
check('R5-14 セーブ復元は書き込み前に内容を検証する',
  saveSrc.includes('if (!parsed || !isPlausibleSaveFileData(parsed))'));
check('R5-15 気絶(stun)がバッジと頭上アイコンの両方に出る',
  battleUiSrc.includes("label: 'きぜつ'") && battleSceneSrc.includes("if ((entity.stunTurns || 0) > 0) return '💫';"));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
