// test_audit_bf_village_npc_1225.js — 規律全体チェック周BF(2026/12/25)
// 村NPC・子供・住民会話の早出し/未解放漏れと会話終了後復帰:
// 1) ステージ入口の村人(1〜8)だけボス撃破後も未撃破前提のセリフ
//    (「奥を見てきてくれんか」等)を話し続けていた。村の住人
//    (granny/child/keeper/board)のクリア後切替とそろえる。
// 2) 終盤の村(12・13)の子供の終盤編成案内がクリア後のセリフだけ
//    抜けていた(冷蔵庫案内は前後とも残るのに非対称)。
// 3) 3軒目の民家の住人「村の人」は実体があるのに顔アイコンが出なかった。
// 4) 会話中に素材が届いて姿が替わると faceTargetYaw/dialogueTalkAnim が
//    消え、浮き・傾きが残ったまま待機へ戻らなかった(周L横展開漏れ)。
// 5) 待機更新へ未登録の店主(vtPendingKeepers)が場面切替で消えず、
//    破棄済みメッシュが次の場面の村人一覧へ入り得た。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const storySrc = read('js/story.ts');
const villageSrc = read('js/village-town.ts');
const partySrc = read('js/party.ts');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

// ---- story.ts を実DOMで読み、入口村人の切替を実動確認 ----
const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), {
  url: 'http://localhost:5173/', runScripts: 'dangerously', pretendToBeVisual: true,
});
const { window } = dom;
window.matchMedia = (q) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} });
window.getTextSpeedScale = () => 0;
let loadError = '';
try {
  const el = window.document.createElement('script');
  el.textContent = transformSync('story.ts', storySrc).code;
  window.document.head.appendChild(el);
} catch (e) { loadError = e.message; }
check('story.ts が読み込める', !loadError, loadError);

const ev = (code) => window.eval(code);
const texts = (lines) => (lines || []).map((l) => l.text || '').join(' ');

// 未クリア: 従来セリフのまま(早出ししない)
window.isStageCleared = () => false;
for (const st of [1, 2, 3, 4, 5, 6, 7, 8]) {
  const lines = ev(`getVillageDialogueLines(${st})`);
  check(`ステージ${st} 未クリアは従来セリフ`, !!lines && lines === ev(`window.STAGE_VILLAGE_DIALOGUES[${st}]`));
}
check('村の無いステージ9は null のまま', ev('getVillageDialogueLines(9)') === null);

// クリア後: お礼セリフへ切り替わり、未撃破前提の文が残らない
window.isStageCleared = () => true;
const pleaWords = ['奥を見てきてくれんか', '近づかないほうがいい', '気をつけて行っておいで',
  '痛い目を見る', '行っておいで', '腕試しさせてもらう', '覚悟しときな', '構えとる'];
for (const st of [1, 2, 3, 4, 5, 6, 7, 8]) {
  const lines = ev(`getVillageDialogueLines(${st})`);
  const t = texts(lines);
  check(`ステージ${st} クリア後はお礼セリフ`, !!lines && lines === ev(`window.STAGE_VILLAGE_DIALOGUES_CLEAR[${st}]`)
    && t.includes('ありがとう') || (st === 3 || st === 5) && !!lines && lines.length >= 2, t);
  check(`ステージ${st} クリア後に未撃破前提の文が無い`, !pleaWords.some((w) => t.includes(w)), t);
  // 未来のボス・ステージ名を漏らさない(そのステージのボス名だけ)
  check(`ステージ${st} クリア後に未来の名前が無い`,
    !/菌王|クラーケン大王を倒したんだって！？ 大した/.test(t) || st === 6, t);
}
// 話者は未クリア時と同じ人(顔アイコン・向き先が変わらない)
window.isStageCleared = () => false;
const beforeNames = [1, 2, 3, 4, 5, 6, 7, 8].map((st) => ev(`getVillageDialogueLines(${st})`)[0].name);
window.isStageCleared = () => true;
const afterNames = [1, 2, 3, 4, 5, 6, 7, 8].map((st) => ev(`getVillageDialogueLines(${st})`)[0].name);
check('クリア前後で話者が同じ', JSON.stringify(beforeNames) === JSON.stringify(afterNames),
  `${beforeNames} / ${afterNames}`);
// 再戦捕獲の案内(1・5)は「もう一度」で、常時捕獲不可の例外は子供側が担う
check('ステージ1/5 クリア後に再戦捕獲の案内', [1, 5].every((st) =>
  texts(ev(`getVillageDialogueLines(${st})`)).includes('弁当につめられる')));

// ---- 子供NPC捕獲案内の全村一致(回帰) ----
check('子供セリフ(未クリア)は全村で捕獲案内+常時捕獲不可の例外',
  villageSrc.includes('const VILLAGE_CHILD_BOSS_CAPTURE =')
  && villageSrc.includes('菌王みたいに、つめられない相手も いるんだって')
  && (villageSrc.match(/VILLAGE_CHILD_BOSS_CAPTURE,/g) || []).length >= 6);
check('子供セリフ(クリア後)は全村で再戦捕獲の案内',
  (villageSrc.match(/VILLAGE_CHILD_BOSS_CAPTURE_CLEAR/g) || []).length >= 7);
// 2) 終盤編成案内は 12・13 の前後両方
for (const line of villageSrc.split('\n').filter((l) => l.includes('childClear: ['))) {
  if (line.includes('森が また') || line.includes('胸のあたり')) {
    check('終盤の村の子供はクリア後も終盤編成案内を残す', line.includes('VILLAGE_CHILD_LATE_PARTY'), line.trim());
  }
}
check('終盤編成案内は未クリア側にもある(12・13)',
  (villageSrc.match(/VILLAGE_CHILD_LATE_PARTY,/g) || []).length >= 2);

// ---- 3) 村の人の顔アイコン ----
check('「村の人」が村人アイコン対象に入っている',
  /const genericVillagers = \[[\s\S]*?'村の人',[\s\S]*?\];/.test(storySrc));

// ---- 4) 素材到着の姿替えで向き・姿勢状態を引き継ぐ(実動) ----
{
  const start = partySrc.indexOf('const assetPendingModelRefreshers');
  const end = partySrc.indexOf('(window as any).refreshAssetPendingModels = refreshAssetPendingModels;');
  check('姿替え処理を抽出できる', start >= 0 && end > start);
  const sandbox = { console, window: {} };
  sandbox.window = sandbox;
  sandbox.assetFallbackNowReady = () => true;
  vm.createContext(sandbox);
  vm.runInContext(transformSync('party-extract.ts', partySrc.slice(start, end)).code, sandbox);
  const model = {
    parent: {}, children: [{ id: 'old' }],
    position: { y: 0.03 }, rotation: { y: 1.2, z: 0.02 },
    userData: {
      assetFallbackPending: 'kenney-mini:female-a',
      dialogueSpeakerNames: ['ケーキ屋の子'],
      villagerHomeYaw: 0, faceTargetYaw: 2.5,
      dialogueTalkAnim: { baseY: 0, baseRotZ: 0, startedAt: 0 },
      villagerWasTalking: true, villagerTiltBlendFrom: 0.01, villagerTiltBlendElapsed: 0.1,
    },
    remove(c) { this.children = this.children.filter((x) => x !== c); },
    add(c) { this.children.push(c); },
  };
  sandbox.registerAssetPendingModel(model, () => ({
    userData: { kenneyMixer: 'fresh' }, children: [],
  }));
  sandbox.refreshAssetPendingModels();
  check('姿替え後も話しかけた向き(faceTargetYaw)が残る', model.userData.faceTargetYaw === 2.5);
  check('姿替え後もトークアニメ基準(dialogueTalkAnim)が残る',
    !!model.userData.dialogueTalkAnim && model.userData.dialogueTalkAnim.baseY === 0);
  check('姿替え後も会話終了の傾き復帰状態が残る',
    model.userData.villagerWasTalking === true && model.userData.villagerTiltBlendElapsed === 0.1);
  check('姿替えで素材側の目印は新しい姿のものになる', model.userData.kenneyMixer === 'fresh'
    && !model.userData.assetFallbackPending);
}

// ---- 5) 場面切替で未登録の店主を消す ----
{
  const reset = villageSrc.slice(villageSrc.indexOf('function resetVillageTown'));
  check('resetVillageTown が vtPendingKeepers を消す',
    reset.includes('(window as any).vtPendingKeepers = [];'));
}

// ---- お礼・報酬の二重付与ガード(現状確認・回帰) ----
check('収穫祭の報酬は完了キー付与がコイン付与より前',
  villageSrc.indexOf('openedChestIds.add(HARVEST_FESTIVAL_COMPLETE_KEY)')
  < villageSrc.indexOf('coins += 120'));
check('村お礼の金の宝箱はクリア後のみ・ID不変(★5可否は変更しない)',
  villageSrc.includes('spawnChest(spot[0]!, spot[1]!, true, `village-${stageNo}-thanks`)'));
check('店主のあいさつ・とっておきはクリア判定で切り替わる(回帰)',
  villageSrc.includes('function vtKeeperGreeting') && villageSrc.includes("const locked = def.key === 'best' && !cleared;"));

console.log(`\n周BF 村NPC: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
