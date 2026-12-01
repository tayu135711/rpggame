/* =========================================================
   ending.ts — エンディング(スタッフロール)
   2026/11/20 新規追加

   ・ステージ16の最後の1体(のこりび菌王)を倒し、麹の精が仲間になったあと、島へ戻る直前に1回だけ流れる。
     (2026/11/30〜: その前に「最後の食卓」の会話 STORY.finalFeast を1回だけ挟む)
     (battle-ui.ts の returnToIslandAfterBoss が playEndingIfPending() を呼ぶ)
   ・流れたかどうかは storyFlags.endingSeen に保存する。2周目以降のステージ16クリアでは流れない。
   ・黒い画面に文字が下から上へ流れるだけの簡単なつくり。「スキップ」はいつでも押せる。
   ・文字の内容は下の ENDING_* の表だけで変えられる。BGM の出どころを載せたい時は ENDING_BGM_CREDITS に書く。
========================================================= */

const ENDING_GAME_TITLE = 'くうたび｜食べて、集めて、強くなる';

/** たびのおわりに(食中毒予防のまとめ。ゲームの学びの締めくくり) */
const ENDING_MESSAGE_LINES: string[] = [
  '洗って、つけない。',
  '冷やして、ふやさない。',
  '干して、ふやさない。',
  '加熱して、やっつける。',
  'そして、いい菌とは、なかよく。',
];

/** 制作者の名前 */
const ENDING_MAKER_LINES: string[] = ['クレープ'];

/**
 * BGM の出どころ(作曲者・配布元)。ここに書くと「BGM」の見出しでスタッフロールに載る。
 * 例: ['○○ 様 (配布サイト名)']。空のままなら、BGM の欄は出ない。
 */
const ENDING_BGM_CREDITS: string[] = [];

/** 素材のクレジット。Kenney の素材は CC0(クレジットは必須ではないが、載せておくのが礼儀) */
const ENDING_ASSET_CREDITS: string[] = [
  'Blocky Characters',
  'by Kenney (www.kenney.nl)',
  'CC0 1.0 Universal',
];

let endingPending = false;
let endingOpen = false;

function buildEndingSections(): { heading: string; lines: string[] }[] {
  const sections: { heading: string; lines: string[] }[] = [
    { heading: 'たびのおわりに', lines: ENDING_MESSAGE_LINES },
    { heading: '制作', lines: ENDING_MAKER_LINES },
    { heading: '3Dキャラクター素材', lines: ENDING_ASSET_CREDITS },
  ];
  if (ENDING_BGM_CREDITS.length > 0) sections.push({ heading: 'BGM', lines: ENDING_BGM_CREDITS });
  sections.push({ heading: 'あそんでくれた あなたへ', lines: ['Thank you for playing!'] });
  return sections;
}

function endingFlags(): Record<string, boolean> {
  return (typeof window.storyFlags !== 'undefined') ? window.storyFlags : {};
}

/** エンディングを流す。閉じたあとに onClose が1回だけ呼ばれる(閉じなくなる事故を避けるため必ず呼ぶ) */
function showEnding(onClose?: () => void): void {
  if (endingOpen) return;
  endingOpen = true;

  const overlay = document.createElement('div');
  overlay.id = 'ending-overlay';

  const scroll = document.createElement('div');
  scroll.className = 'ending-scroll';

  const title = document.createElement('div');
  title.className = 'ending-title';
  title.textContent = ENDING_GAME_TITLE;
  scroll.appendChild(title);

  buildEndingSections().forEach(sec => {
    const block = document.createElement('div');
    block.className = 'ending-block';
    const h = document.createElement('div');
    h.className = 'ending-heading';
    h.textContent = sec.heading;
    block.appendChild(h);
    sec.lines.forEach(line => {
      const p = document.createElement('div');
      p.className = 'ending-line';
      p.textContent = line;
      block.appendChild(p);
    });
    scroll.appendChild(block);
  });

  const skipBtn = document.createElement('button');
  skipBtn.className = 'ending-skip';
  skipBtn.textContent = 'スキップ';

  const closeBtn = document.createElement('button');
  closeBtn.className = 'ending-close';
  closeBtn.textContent = 'しまへ もどる';
  closeBtn.style.display = 'none';

  overlay.appendChild(scroll);
  overlay.appendChild(skipBtn);
  overlay.appendChild(closeBtn);
  document.body.appendChild(overlay);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    endingOpen = false;
    overlay.remove();
    const flags = endingFlags();
    if (!flags.endingSeen) {
      flags.endingSeen = true;
      if (typeof window.saveGame === 'function') window.saveGame(false);
    }
    if (onClose) onClose();
  };
  skipBtn.addEventListener('click', close);
  closeBtn.addEventListener('click', close);

  // 文字が流れきる位置と時間を、実際の高さから決める(スマホでも画面の大きさに合わせて流れる)
  const viewH = overlay.clientHeight || window.innerHeight || 600;
  const contentH = scroll.scrollHeight || 1200;
  const endY = -(contentH - viewH * 0.55);
  overlay.style.setProperty('--ending-end', `${endY}px`);
  const durationSec = Math.max(20, Math.round((contentH + viewH) / 45));
  scroll.style.animationDuration = `${durationSec}s`;
  scroll.addEventListener('animationend', () => {
    skipBtn.style.display = 'none';
    closeBtn.style.display = 'block';
  });

  if (typeof playBgm === 'function' && typeof BGM_PATHS !== 'undefined') playBgm(BGM_PATHS.title);
}

/** ステージ16を最後までクリアした時に呼ぶ。まだ見ていなければ、島へ戻る時に流す */
function queueEnding(): void {
  if (!endingFlags().endingSeen) endingPending = true;
}

/** 島へ戻る処理から呼ぶ。流す予定があれば流して true を返す(閉じた後に after が呼ばれる) */
/**
 * 2026/11/30 追加: スタッフロールの直前に、最後の食卓(STORY.finalFeast)を1回だけ流す。
 * 会話システム(showDialogueOnce)と STORY.finalFeast が無い時、または既に見た時は、すぐスタッフロールへ進む。
 */
function playFinalFeastThen(next: () => void): void {
  const canPlay = typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && !!(STORY as any).finalFeast;
  if (!canPlay) { next(); return; }
  if (typeof playBgm === 'function' && typeof BGM_PATHS !== 'undefined' && (BGM_PATHS as any).island) playBgm((BGM_PATHS as any).island);
  showDialogueOnce('finalFeast', (STORY as any).finalFeast, next);
}

function playEndingIfPending(after: () => void): boolean {
  if (!endingPending) return false;
  endingPending = false;
  playFinalFeastThen(() => showEnding(after));
  return true;
}

window.showEnding = showEnding;
window.queueEnding = queueEnding;
window.playEndingIfPending = playEndingIfPending;
