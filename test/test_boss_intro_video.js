/**
 * test/test_boss_intro_video.js — ボス導入会話の動画化 (2026/12/03 zip cq 追加、小+中)
 * 動画(3DS「電波人間のRPG」のケーキボス戦)の型: ボスが大きくジャンプして登場
 * → カメラが話者に寄ってボスがしゃべる → カメラがパーティに切り替わり仲間が反応する → 戦闘開始。
 * 直し方(小a): ステージ11のパーティ1人目の一言を BOSS_PARTY_STAGE_LINES に追加、古いコメントを直す。
 * 直し方(小b): 会話の行が変わるたび、話している人の3Dモデルへカメラをドアップで寄せる
 *   (行単位の話者切り替え。ボス→ボス、仲間→その仲間。地の文は動かさない)。
 * 直し方(小c): 登場に motion 'jump' を追加。付けるのはケーキ王(ステージ1)だけ。
 *   重い・大きい・浮いている・威厳のあるボスは既存の motion のまま。
 * 直し方(中a): ステージ1〜3を新式の導入に載せる(登場演出+叫び+パーティの話+ボスの会話+反応)。
 *   ステージ1のテキストの一幕(ろうそく・クリーム)は書き換えない。
 * 直し方(中b): ステージ10のEXボスに短い導入を付ける(登場演出+ボスの一行、EXボスごとに初回のみ)。
 * 直し方(中c): ボスの会話のあとにパーティの短い反応を1〜2行入れる。
 * 実行方法: node test/test_boss_intro_video.js
 * 重い処理なし。jsdom / rolldown は使わない。対象の定数・関数を抜き出して動かし、
 * あとはソースの静的チェック。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const storySrc = fs.readFileSync(path.join(root, 'js', 'story.ts'), 'utf8');
const effectsSrc = fs.readFileSync(path.join(root, 'js', 'battle-effects.ts'), 'utf8');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- 抜き出し用ヘルパー ----------
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function extractConst(text, signature, endLine) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === endLine) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

// ---------- 登場プロフィール (battle-effects.ts) ----------
const profilesCode = (extractConst(effectsSrc, 'const BOSS_ENTRANCE_PROFILES', '};') || '')
  .replace('const BOSS_ENTRANCE_PROFILES: Record<number, BossEntranceProfile> = {', 'const BOSS_ENTRANCE_PROFILES = {');
const BOSS_ENTRANCE_PROFILES = new Function(profilesCode + '\nreturn BOSS_ENTRANCE_PROFILES;')();

check('登場プロフィールにステージ1〜3がある', [1, 2, 3].every((n) => !!BOSS_ENTRANCE_PROFILES[n]));
check('ステージ1のケーキ王だけ motion が jump', BOSS_ENTRANCE_PROFILES[1] && BOSS_ENTRANCE_PROFILES[1].motion === 'jump');
check('ステージ2・3の将軍は jump ではなく wake(威厳のある立ち姿)', BOSS_ENTRANCE_PROFILES[2] && BOSS_ENTRANCE_PROFILES[2].motion === 'wake' && BOSS_ENTRANCE_PROFILES[3] && BOSS_ENTRANCE_PROFILES[3].motion === 'wake');
const unchangedMotions = { 4: 'sweep', 5: 'float', 6: 'surge', 7: 'burst', 8: 'wake', 9: 'deep', 11: 'shadow', 12: 'forest', 13: 'memory', 14: 'float', 15: 'wake', 16: 'burst', 101: 'surge', 102: 'deep', 104: 'sweep' };
check('他のボスの motion は変わっていない(重い・大きい・浮いている・威厳のあるボスは跳ばせない)',
  Object.entries(unchangedMotions).every(([n, m]) => BOSS_ENTRANCE_PROFILES[Number(n)] && BOSS_ENTRANCE_PROFILES[Number(n)].motion === m));
check('motion の型に jump が追加されている', effectsSrc.includes("motion: 'sweep' | 'surge' | 'float' | 'burst' | 'wake' | 'deep' | 'shadow' | 'forest' | 'memory' | 'jump'"));
check('登場演出に跳ねの動き(hopArc)がある', effectsSrc.includes("const hopArc = profile.motion === 'jump'"));
check('跳ねは t=0.7 で着地する(着地の衝撃とほぼ同時)', effectsSrc.includes('Math.sin((t / 0.7) * Math.PI) * 0.9'));

// ---------- パーティの話・反応・EX導入 (story.ts) ----------
const partyLinesCode = (extractConst(storySrc, 'const BOSS_PARTY_STAGE_LINES', '};') || '')
  .replace('const BOSS_PARTY_STAGE_LINES: Record<number, string> = {', 'const BOSS_PARTY_STAGE_LINES = {');
const commonLinesCode = (extractConst(storySrc, 'const BOSS_PARTY_COMMON_LINES', '];') || '')
  .replace('const BOSS_PARTY_COMMON_LINES: string[] = [', 'const BOSS_PARTY_COMMON_LINES = [');
const reactionLinesCode = (extractConst(storySrc, 'const BOSS_PARTY_REACTION_LINES', '};') || '')
  .replace('const BOSS_PARTY_REACTION_LINES: Record<number, { you: string; mate?: string }> = {', 'const BOSS_PARTY_REACTION_LINES = {');

const talkFnSrc = (extractFunction(storySrc, 'function getBossPartyTalkLines(') || '')
  .replace('function getBossPartyTalkLines(stageNo: number): DialogueLine[] {', 'function getBossPartyTalkLines(stageNo) {')
  .replace('(f: Fighter, i: number)', '(f, i)');
const reactionFnSrc = (extractFunction(storySrc, 'function getBossPartyReactionLines(') || '')
  .replace('function getBossPartyReactionLines(stageNo: number): DialogueLine[] {', 'function getBossPartyReactionLines(stageNo) {')
  .replace('const lines: DialogueLine[] = ', 'const lines = ');
const exFnSrc = (extractFunction(storySrc, 'function getExBossIntroLines(') || '')
  .replace('function getExBossIntroLines(exIdx: number): DialogueLine[] {', 'function getExBossIntroLines(exIdx) {');

const fakeWindow = {
  getAllFighters: () => [
    { name: 'あなた' },
    { name: 'タケオ' },
    { name: 'スイートポテト' },
  ],
};
const storyFns = new Function('window',
  partyLinesCode + '\n' + commonLinesCode + '\n' + reactionLinesCode + '\n'
  + talkFnSrc + '\n' + reactionFnSrc + '\n'
  + 'return { getBossPartyTalkLines, getBossPartyReactionLines };',
)(fakeWindow);
const { getBossPartyTalkLines, getBossPartyReactionLines } = storyFns;
const BOSS_PARTY_STAGE_LINES = new Function(partyLinesCode + '\nreturn BOSS_PARTY_STAGE_LINES;')();
const BOSS_PARTY_REACTION_LINES = new Function(reactionLinesCode + '\nreturn BOSS_PARTY_REACTION_LINES;')();

const fakeExStages = [
  { baseStage: 1, name: '怒りのバースデーケーキ王' },
  { baseStage: 2, name: '怒りの羊羹将軍' },
  { baseStage: 3, name: '怒りのマスクメロン将軍' },
  { baseStage: 4, name: '怒りのケガ二マン' },
  { baseStage: 5, name: '怒りの海の精霊' },
  { baseStage: 6, name: '怒りのうに大王' },
  { baseStage: 7, name: '怒りの溶岩ステーキ王' },
  { baseStage: 8, name: '怒りの大あくびフランスパン将軍' },
  { baseStage: 9, name: '怒りのカニロード' },
];
const getExBossIntroLines = new Function('EX_STAGES', exFnSrc + '\nreturn getExBossIntroLines;')(fakeExStages);

check('パーティの話にステージ1・2・3・11の一言がある',
  BOSS_PARTY_STAGE_LINES[1] === 'でっかいケーキ、いただきます！'
  && BOSS_PARTY_STAGE_LINES[2] === '将軍のほこり、受けて立つよ！'
  && BOSS_PARTY_STAGE_LINES[3] === 'メロン将軍の腕前、見せてもらうよ！'
  && BOSS_PARTY_STAGE_LINES[11] === 'おにぎりロードの挑戦、受けるよ！');
check('ステージ11のパーティの話が実際に返る', (() => {
  const lines = getBossPartyTalkLines(11);
  return lines.length === 3 && lines[0].text === 'おにぎりロードの挑戦、受けるよ！';
})());
check('ステージ1のパーティの話が実際に返る', (() => {
  const lines = getBossPartyTalkLines(1);
  return lines.length >= 1 && lines[0].text === 'でっかいケーキ、いただきます！';
})());

// ---------- 中b: EXボスの短い導入 ----------
check('EXボスの導入が9体ぶんあり、ボスの一行だけ(短い)', (() => {
  for (let i = 0; i < 9; i++) {
    const lines = getExBossIntroLines(i);
    if (lines.length !== 1) return false;
    if (lines[0].name !== fakeExStages[i].name) return false;
    if (!lines[0].text || lines[0].text.length > 40) return false;
  }
  return true;
})());
check('存在しないEXボスは導入なし(空)', getExBossIntroLines(99).length === 0);
check('EXボスの導入フラグが exIdx ごとに分かれる', uiSrc.includes('`seenExBossIntro_${(enemy as any).exIdx}`'));
check('EXボスの登場は元のボスのプロフィールを使う(baseStage)', uiSrc.includes('EX_STAGES[(enemy as any).exIdx].baseStage'));

// ---------- 中c: パーティの反応 ----------
const reactionStages = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 101, 102, 104];
check('パーティの反応が全ボス分ある(ステージ1〜16・101・102・104)', reactionStages.every((n) => !!BOSS_PARTY_REACTION_LINES[n]));
check('パーティの反応の文面は短い(1行40文字以内)', reactionStages.every((n) => {
  const r = BOSS_PARTY_REACTION_LINES[n];
  return r.you.length <= 40 && (!r.mate || r.mate.length <= 40);
}));
check('ステージ1の反応は2行(タケオがいるとき)', (() => {
  const lines = getBossPartyReactionLines(1);
  return lines.length === 2 && lines[0].name === 'あなた' && lines[1].name === 'タケオ';
})());
check('2人目がモンスターのとき反応は1行だけ(長いセリフを言わせない)', (() => {
  const monsterWindow = { getAllFighters: () => [{ name: 'あなた' }, { name: 'ぷにあめ' }] };
  const fns = new Function('window',
    partyLinesCode + '\n' + commonLinesCode + '\n' + reactionLinesCode + '\n' + reactionFnSrc + '\nreturn getBossPartyReactionLines;',
  )(monsterWindow);
  return fns(2).length === 1;
})());
check('ステージ10のEXボスにパーティの反応は無い(短い導入だけ)', getBossPartyReactionLines(10).length === 0);
check('ボスの会話のあとにパーティの反応が入る', uiSrc.includes('const startPartyReaction = () => {') && uiSrc.includes('getBossPartyReactionLines(stageNo)') && uiSrc.includes('startPartyReaction();'));

// ---------- 小b: 行単位の話者カメラ ----------
check('話者へのドアップ関数がある', uiSrc.includes('function focusCameraOnDialogueSpeaker(speaker: string, bossName: string)'));
check('会話の行が変わるたびに話者へカメラを寄せるフックがある', uiSrc.includes('focusCameraOnDialogueSpeaker(speaker, bossName)'));
check('ボスの行ではボスの3Dモデルに寄る', uiSrc.includes('window.beginBattleCameraCinematic(bossModel, 2.4, 0.9);'));
check('仲間の行ではその仲間の3Dモデルに寄る(findModelFor)', uiSrc.includes('const model = findModelFor(fighter);') && uiSrc.includes('window.beginBattleCameraCinematic(model, 2.2, 0.9);'));
check('地の文(話者なし)の行はカメラを動かさない', uiSrc.includes('if (!speaker) return;'));
check('会話が終わったらカメラを戻す(既存の復帰)', uiSrc.includes("const finishIntro = () => {") && uiSrc.includes("if (typeof window.endBattleCameraCinematic === 'function') window.endBattleCameraCinematic();"));

// ---------- 中a: ステージ1〜3の新式化 ----------
check('ステージ1〜3も新式の導入に載る(stageNo >= 1)', uiSrc.includes('if (stageNo >= 1) {'));
check('古いコメント「10・11はボスの会話のセリフが無い」が直っている', !uiSrc.includes('10・11はボスの会話のセリフが無い'));
check('2回目以降は会話をとばして戦闘開始(ステージ9の2体目も同じ挙動)', uiSrc.includes('if (alreadySeen) {'));
check('ステージ1のテキストの一幕が書き換えられていない(ろうそく・クリーム)',
  storySrc.includes('ケーキの ろうそくが ぼっ！と 燃え上がった')
  && storySrc.includes('(ケーキが むくっと 起き上がり、クリームが あなたの顔に 飛び散った)')
  && storySrc.includes('フフフッ♪ 余をただのお菓子だと思って近づいたな？'));

// ---------- 新しいCSSに #hex の直書きが無い ----------
check('新しいCSSに #hex の直書きが無い(今回はCSSの追加なし)',
  !/\.boss-intro-[a-z-]+\s*\{[^}]*#[0-9a-fA-F]{3,8}/.test(cssSrc));

console.log(failed === 0 ? 'ボス導入会話の動画化: all passed' : `ボス導入会話の動画化: ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
