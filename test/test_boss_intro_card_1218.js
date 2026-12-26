// test_boss_intro_card_1218.js — ボス登場カード (2026/12/18)
// - 会話が終わって戦闘が始まる直前に、名前→肩書き→一言の順に出す
// - 再戦時は短く、タップやキーで飛ばせる
// - 動きを減らす設定ではゆれ・フラッシュを止め、表示は残す
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const story = read('js/story.ts');
const battleUi = read('js/battle-ui.ts');
const main = read('js/main.ts');
const index = read('index.html');
const css = read('css/style.css');

// 導入会話のある全ステージに登場カードの肩書き・一言がある
const introStages = [...story.matchAll(/stage(\d+)BossIntro:/g)].map((m) => Number(m[1]));
const cardBlock = story.slice(story.indexOf('const BOSS_INTRO_CARDS'), story.indexOf('const BOSS_INTRO_CARD_SPECIAL'));
const cardStages = [...cardBlock.matchAll(/^\s+(\d+): \{ title:/gm)].map((m) => Number(m[1]));
check('導入会話のある全ボスに登場カードがある',
  introStages.every((n) => cardStages.includes(n)),
  `intro=${introStages.join(',')} card=${cardStages.join(',')}`);
check('肩書きと一言が全件そろっている',
  (cardBlock.match(/title: '[^']+', quote: '[^']+'/g) || []).length === cardStages.length);
check('裏ボス・EXボスの登場カードがある',
  story.includes("dragon: { title:") && story.includes("golem: { title:")
  && story.includes("ex: { title: '怒りの姿'"));
check('getBossIntroCard が公開されている',
  story.includes('window.getBossIntroCard = getBossIntroCard'));

// DOM: 名前・肩書き・一言・スキップ案内
check('登場カードのDOMがある',
  index.includes('id="boss-intro-card"') && index.includes('id="boss-intro-card-name"')
  && index.includes('id="boss-intro-card-title"') && index.includes('id="boss-intro-card-quote"')
  && index.includes('タップでスキップ'));

// 出す順番: 名前(叩きつけ) → 肩書き → 一言 のアニメーション遅延順
const nameDelay = css.match(/#boss-intro-card\.show #boss-intro-card-name \{\s*animation: boss-card-slam [\d.]+s [^;]*?([\d.]+)s forwards;/);
const titleDelay = css.match(/#boss-intro-card\.show #boss-intro-card-title \{\s*animation: boss-card-rise [\d.]+s ease-out ([\d.]+)s forwards;/);
const quoteDelay = css.match(/#boss-intro-card\.show #boss-intro-card-quote \{\s*animation: boss-card-rise [\d.]+s ease-out ([\d.]+)s forwards;/);
check('名前→肩書き→一言の順に出る',
  !!nameDelay && !!titleDelay && !!quoteDelay
  && Number(nameDelay[1]) < Number(titleDelay[1])
  && Number(titleDelay[1]) < Number(quoteDelay[1]),
  `name=${nameDelay && nameDelay[1]} title=${titleDelay && titleDelay[1]} quote=${quoteDelay && quoteDelay[1]}`);
check('名前は大きく叩きつけるアニメーション',
  css.includes('@keyframes boss-card-slam') && css.includes('scale(2.1)'));

// 再戦時は短く、タップやキーで飛ばせる
check('再戦時は短い表示時間',
  battleUi.includes('BOSS_INTRO_CARD_SHORT_MS = 1300')
  && battleUi.includes('BOSS_INTRO_CARD_SHOW_MS = 2500')
  && battleUi.includes('showBossIntroCard(bossCardText, { short: !firstTime }, guardedNext)'));
check('タップとキーで飛ばせる',
  battleUi.includes("el.addEventListener('pointerdown', skipBossIntroCard)")
  // 周CQ: 決定キー長押しの repeat では飛ばさず、押し直しだけ受ける
  && battleUi.includes('if (event.repeat) return;')
  && battleUi.includes('skipBossIntroCard();'));
check('表示直後の入力では飛ばない猶予がある',
  battleUi.includes('BOSS_INTRO_CARD_SKIP_GUARD_MS'));
check('何があっても終わって戦闘開始を止めない保険がある',
  battleUi.includes('+ 4000)'));

// 動きを減らす設定: ゆれ・フラッシュを止め、表示は残す
check('reduced-motionと画面のゆれ設定で判定する',
  battleUi.includes("matchMedia('(prefers-reduced-motion: reduce)')")
  && battleUi.includes('window.getScreenShakeScale() <= 0'));
check('動きを減らすときはゆれ・フラッシュを出さない',
  /if \(!reduced\) \{[\s\S]*?triggerCameraShake[\s\S]*?triggerBattleFlash/.test(battleUi));
check('動きを減らすときも名前・肩書き・一言は表示される',
  css.includes('#boss-intro-card.reduced.show #boss-intro-card-name')
  && /#boss-intro-card\.reduced\.show #boss-intro-card-quote \{\s*animation: none;\s*opacity: 1;/.test(css));

// 差し込み位置: 会話終了後(finishIntro)とフィールド会話後(afterEntrance)の両経路
check('会話終了後にカードを挟んでから戦闘開始へ進む',
  battleUi.includes('showCardThen(() => {')
  && battleUi.indexOf('showCardThen(() => {') > battleUi.indexOf('const finishIntro'));
check('フィールド会話の直後もカードを挟んでからラウンド開始',
  battleUi.includes('フィールド会話経由でも開始のほえ'));
check('フィールド初回会話の直後は初回扱いにする印がある',
  main.includes('__bossCardFirstTimeStage = currentStageNo')
  && battleUi.includes('__bossCardFirstTimeStage === stageNo'));
check('ボスラッシュ・アリーナ・無限の島の中ボスは対象外',
  battleUi.includes('(enemy as any).isBossRush || (enemy as any).isArenaBattle')
  && battleUi.includes('(enemy as any).isInfiniteBoss'));
// 選ぶ画面に機能を足していない(コマンド選択まわりは無変更の目印)
check('カードはコマンド選択ではなく戦闘開始直前の魅せる画面',
  !battleUi.includes('boss-intro-card') || battleUi.indexOf('function showBossIntroCard') < battleUi.indexOf('function startRound'));

// 顔アイコン (2026/12/18 追加): 既存の図鑑アイコン撮影を流用してセットで出す
check('顔アイコンのDOMがある',
  index.includes('id="boss-intro-card-face"') && index.includes('id="boss-intro-card-face-img"'));
check('顔アイコンは既存の図鑑アイコン撮影を流用する',
  battleUi.includes('getMonsterTypeIconUrl((enemy as any).type')
  && battleUi.includes('iconUrl }'));
check('顔アイコンが無いときは枠ごと消して文字だけ出す',
  battleUi.includes("el.classList.toggle('no-face', !hasFace)")
  && css.includes('#boss-intro-card.no-face #boss-intro-card-face { display: none; }'));
check('顔アイコンは名前と一緒に叩きつけで出る',
  css.includes('#boss-intro-card.show #boss-intro-card-face')
  && css.includes('@keyframes boss-card-face-pop'));
check('動きを減らすときも顔アイコンは表示される',
  css.includes('#boss-intro-card.reduced.show #boss-intro-card-face'));

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
