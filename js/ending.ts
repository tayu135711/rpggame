
/* ==================================================   ending.ts — エンディング(スタッフロール)
   2026/11/20 新規追加

   ・ステージ17の最終戦で菌王ビブリオ大王(第3形態 のこりび菌王)を倒し、麹の精が仲間になったあと、島へ戻る直前に1回だけ流れる。
     (2026/11/30〜: その前に「最後の食卓」の会話 STORY.finalFeast を1回だけ挟む)
     (battle-ui.ts の returnToIslandAfterBoss が playEndingIfPending() を呼ぶ)
   ・流れたかどうかは storyFlags.endingSeen に保存する。2周目以降のステージ17クリアでは流れない。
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
const ENDING_BGM_CREDITS: string[] = [
  'BGM: MusMus（https://musmus.main.jp）',
  'BGM: 創作堂さくら紅葉（https://yukizakura.net/）（彼方サーバー・坂田白）',
  'BGM: PeriTune（https://peritune.com/）',
  'BGM: 音楽の卵（https://ontama-m.com/）（takai）',
];

/** 素材のクレジット。Kenney の素材は CC0(クレジットは必須ではないが、載せておくのが礼儀) */
const ENDING_ASSET_CREDITS: string[] = [
  'Blocky Characters',
  'by Kenney (www.kenney.nl)',
  'CC0 1.0 Universal',
  'Mini Characters / Cube Pets by Kenney (www.kenney.nl), CC0 1.0 Universal, modified',
  '3D models by Quaternius (CC0), modified',
  '3D models by Mint (CC0), modified',
  '"Low Poly Dragon" by bocdagla (https://bocdagla.itch.io/low-poly-dragon), CC BY. 大きさ・色などの改変あり',
  '"Stone Golem" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0. 大きさ・色などの改変あり',
  '"The Drowned Behemoth" by Polyfork (https://polyfork.dev/asset/the-drowned-behemoth-base), CC BY 4.0. 大きさなどの改変あり',
  '"kagami-mochi" by sugamo (https://poly.pizza/m/34UzqvW-77k), CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/), modified（改変あり）',
  '"Takoyaki" by sugamo (https://poly.pizza/m/dKZ84zp5T6O), CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/), modified（改変あり）',
  '"Palm Tree" by Polyfork (https://polyfork.dev/asset/palm-tree-a307da), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（実・目の追加、大きさ調整などの改変）',
  '"Gingerbread Man" by aimee (https://sketchfab.com/3d-models/gingerbread-man-57eadda418fa452bb70b33104d22f612), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除・頭部位置修正）',
  '"squid" by carlin.chu (https://sketchfab.com/3d-models/squid-410650f804a04f37820dfde80647ca41), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）',
  '"The Kraken" by Fabian van Dorst (https://sketchfab.com/3d-models/the-kraken-55d900af1bfa460fb0f9304ab9fc594b), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）',
  '"Taco Fighter" by Lucluc lucia (https://sketchfab.com/3d-models/taco-fighter-628464f23f1a408eb31892ded57a32a4), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除・FBXからGLBへ変換）',
  '"Arepa V4 Fighter" by Lucluc lucia (https://sketchfab.com/3d-models/arepa-v4-fighter-f522c62aa37b4d00895c3991e5bb073b), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）',
  '"Hamburguer Fighter" by Lucluc lucia (https://sketchfab.com/3d-models/hamburguer-fighter-ed0f5e257fda45b0ac1d6fc6a1d12b4b), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）',
  '"Pumpkin Knight" by Skeletal_raven_arts (https://sketchfab.com/3d-models/none-103d6bd48c4f4255a7e4fd960ac0b296), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）',
  '"Cute Ghost - Animated (Idle, Wave, Scared)" by Arsyuta777 (https://sketchfab.com/3d-models/cute-ghost-animated-idle-wave-scared-e50bb17a19d849c590bac5d66779a6c9), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）',
  '"Animated Crab" by dercruz926 (https://sketchfab.com/3d-models/animated-crab-bbfe14b8698d4cdf901f90536b7d4e1e), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変）',
  'Sushi Egg by Kenney (www.kenney.nl), CC0 1.0 Universal, modified',
  '"watermelin" by LanaGre (https://sketchfab.com/3d-models/watermelin-dc6f7a47fdf84d18a88cdcad728a8cf2), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）',
  '"Kawaiicecream" by DogOnAKeyboard (https://sketchfab.com/3d-models/kawaiicecream-98d60aa30b484fdd80db7f3d097ffde4), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）',
  '"Taiyaki" by patrakeevasveta (https://sketchfab.com/3d-models/taiyaki-a8ca187f40504b9084b9052c569e5122), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）',
  '"Dango" by Voyage (https://sketchfab.com/3d-models/dango-34e0cb9038da4e1b86fdd40fdd6ff111), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）',
  '"dorayaki" by BuuMya (https://sketchfab.com/3d-models/dorayaki-926b53a3423d4dc4834c2196fe6c9e79), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）',
  '"Castella Cake (Low Poly)" by ditovirnantio (https://sketchfab.com/3d-models/castella-cake-low-poly-5a739414f7014608a9f432f8749dd3f3), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）',
  '"Cartoon Corn Character – 3D Model" by Skill Artist (https://sketchfab.com/3d-models/cartoon-corn-character-3d-model-67a0109f3dbb437392395e95cf723eb3), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）',
  '"Cool Broccoli" by FeatheredSnek (https://sketchfab.com/3d-models/cool-broccoli-5744520600de4934b44cc3e5005da2c1), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）',
  '"Cute Cat in Cute Banana" by SOBOL (https://sketchfab.com/3d-models/cute-cat-in-cute-banana-fb3eee24c9fc422ea256b95d5148931f), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）',
  '"Carrot Crusader" by jamethy (https://sketchfab.com/3d-models/carrot-crusader-4555b3b5554f4149b4420ab9e25e76b3), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）',
  '"ChickenAndEgg" by KeitoToto (https://sketchfab.com/3d-models/chickenandegg-3e40ef02e3eb4e4faf41671a37190a63), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）',
  '整備士モデル: "Low poly Worker - Rigged" by AquaMea（https://aquamea.itch.io/low-poly-worker）。作者の説明は「Free to use. No credits needed.」。正式なライセンス名は未確認。動き・目の追加・大きさなどを改変（modified）',
  'Three.js は MIT ライセンスです',
];

/** 効果音の出どころ。台帳(docs/se-credits.md)と食い違わせない */
const ENDING_SE_CREDITS: string[] = [
  '効果音・声素材：効果音ラボ（https://soundeffect-lab.info/）',
  '効果音：Kenney（https://www.kenney.nl/）',
];

let endingPending = false;
let endingOpen = false;
// 2026/12/25 修正(周AS点検): 食卓→記念撮影→スタッフロール再生中の
// 二重呼び出し対策。予約フラグはロールを閉じるまで残るため、再生中に
// 島帰還がもう一度呼ばれると食卓が継ぎ足され、写真の上にロールが開き、
// 先の帰還後処理(openIsland 等)が消えていた。再生中は後処理だけ預かり、
// 終わった時に全員分を1回ずつ呼ぶ。
let endingChainInProgress = false;
let endingChainAfterCallbacks: Array<() => void> = [];
let endingCloseCallbacks: Array<() => void> = [];
// 2026/12/26追加(周DJ): セーブ置き換えの世代。食卓会話・エンディング
// 連鎖の終了処理が置き換え後の冒険で記念撮影や後処理を成立させない
// ための印(畳み入口で進める)。
let endingSaveEpoch = 0;

// QA残観点対応: 後処理の1つが例外を投げても、残りの後処理(島帰還等)を
// 必ず実行する。例外は握り潰さずコンソールへ残す。
function runEndingCallbacks(callbacks: Array<() => void>): void {
  callbacks.forEach(cb => {
    try { cb(); } catch (e) { console.error('[ending] 後処理で例外', e); }
  });
}

// QA推奨条件: 同じ後処理が重複登録されたら1回だけ実行する
// (島帰還のような後処理が二重に走る再発防止。別の関数として渡された
// ものは従来どおりそれぞれ実行する)。
function pushEndingCallback(callbacks: Array<() => void>, cb: () => void): void {
  // 島帰還のように別々の関数で渡されても同じ後処理とみなす場合は、
  // 呼び出し側が __endingDedupeKey を付ける。キーか参照が一致したら1回だけ。
  const key = (cb as any).__endingDedupeKey;
  const dupIndex = callbacks.findIndex((c) => c === cb
    || (key && (c as any).__endingDedupeKey === key));
  if (dupIndex < 0) { callbacks.push(cb); return; }
  // 同じ後処理でも、帰還ジングルやクリア演出まで含む包み側を優先する
  // (先に素の島表示だけが登録されていた場合に包み側へ差し替える)。
  const priority = (cb as any).__endingDedupePriority || 0;
  const existingPriority = (callbacks[dupIndex] as any).__endingDedupePriority || 0;
  if (priority > existingPriority) callbacks[dupIndex] = cb;
}

function buildEndingSections(): { heading: string; lines: string[] }[] {
  const sections: { heading: string; lines: string[] }[] = [
    { heading: 'たびのおわりに', lines: ENDING_MESSAGE_LINES },
    { heading: '制作', lines: ENDING_MAKER_LINES },
    { heading: '3Dキャラクター素材', lines: ENDING_ASSET_CREDITS },
  ];
  if (ENDING_BGM_CREDITS.length > 0) sections.push({ heading: 'BGM', lines: ENDING_BGM_CREDITS });
  if (ENDING_SE_CREDITS.length > 0) sections.push({ heading: '効果音', lines: ENDING_SE_CREDITS });
  sections.push({ heading: 'あそんでくれた あなたへ', lines: ['Thank you for playing!'] });
  return sections;
}

function endingFlags(): Record<string, boolean> {
  return (typeof window.storyFlags !== 'undefined') ? window.storyFlags : {};
}

/** エンディングを流す。閉じたあとに onClose が1回だけ呼ばれる(閉じなくなる事故を避けるため必ず呼ぶ) */
function showEnding(onClose?: () => void): void {
  // 周AS: 二重に開かれたら画面は1つのまま、閉じた後処理だけ預かる
  // (従来は後から渡された onClose が消え、島へ戻れなくなる経路があった)。
  if (endingOpen) {
    if (onClose) pushEndingCallback(endingCloseCallbacks, onClose);
    return;
  }
  endingOpen = true;
  endingCloseCallbacks = onClose ? [onClose] : [];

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
    // 2026/12/22 修正(全体バグ点検): 予約(endingPending)はセーブにも残すため、
    // 見終わった時点で予約も消す。途中で再読み込みした場合は予約が残り、
    // 次に島へ戻った時に食卓・記念撮影・スタッフロールをもう一度流す。
    if (!flags.endingSeen || flags.endingPending) {
      flags.endingSeen = true;
      delete flags.endingPending;
      if (typeof window.saveGame === 'function') window.saveGame(false);
    }
    const callbacks = endingCloseCallbacks;
    endingCloseCallbacks = [];
    runEndingCallbacks(callbacks);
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
    // loop45島: スキップの二値消失と閉じるボタンの二値出現をフェードに寄せる
    // (CSS側.18秒。押せないようpointer-eventsとフォーカスは即時に切る)
    skipBtn.classList.add('ending-skip-out');
    skipBtn.tabIndex = -1;
    closeBtn.style.display = 'block';
  });
  // loop39島: reduced-motion では CSS がロールを止めて全文を静止表示する
  // ため animationend が来ない。閉じるボタンを最初から出し、スキップは
  // 隠す(通常時の流れ・長さ・閉じ方は不変)。
  if (typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    skipBtn.style.display = 'none';
    closeBtn.style.display = 'block';
  }

  if (typeof playBgm === 'function' && typeof BGM_PATHS !== 'undefined') playBgm(BGM_PATHS.ending || BGM_PATHS.title);
}

/** ステージ17を最後までクリアした時に呼ぶ。まだ見ていなければ、島へ戻る時に流す */
function queueEnding(): void {
  const flags = endingFlags();
  if (flags.endingSeen) {
    // 周AS: 見た記録と予約が両方残った矛盾セーブは、予約だけ掃除する。
    if (flags.endingPending) {
      delete flags.endingPending;
      if (typeof window.saveGame === 'function') window.saveGame(false);
    }
    return;
  }
  endingPending = true;
  // 2026/12/22 修正(全体バグ点検): 以前はメモリ上の endingPending だけだったため、
  // ボス撃破直後〜エンディング表示前に再読み込みすると予約が消え、
  // 二度とエンディングを見られなかった。storyFlags にも残して保存する
  // (セーブ形式は変えない。storyFlags のキー追加のみ)。
  flags.endingPending = true;
  if (typeof window.saveGame === 'function') window.saveGame(false);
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
  // 2026/12/26修正(周DJ): 食卓会話の途中でセーブが置き換わったら、
  // 終了処理で置き換え後の冒険に記念撮影を開かない(置き換え後の
  // 冒険のエンディング予約はセーブ側に残り、島帰還で通常どおり流れる)。
  const epochAtFeast = endingSaveEpoch;
  showDialogueOnce('finalFeast', getFinalFeastLines(), () => {
    if (endingSaveEpoch === epochAtFeast) showFeastGroupPhoto(next);
  });
}

let feastPhotoOpen = false;
let feastPhotoNextCallbacks: Array<() => void> = [];

/**
 * 2026/12/04 追加(ed): 宴の締めに、仲間全員との記念撮影。
 * 「みんなで記念撮影」を押すと、party.ts の撮影用レンダラー(_captureRenderer)を
 * 流用して集合写真を撮り、PNG で保存(ダウンロード)できるようにする。
 * 新しい WebGL コンテキストは作らない。撮影の仕組みが無い環境では、
 * モーダルを出さずにそのまま次へ進む(エンディングを止めない)。
 * 写るのは getAllFighters() = 主人公+パーティ仲間(ゲスト含む)だけ。
 * 仲間にしていないキャラは写らない(finalFeast の条件分岐と同じ考え方)。
 */
function showFeastGroupPhoto(next: () => void): void {
  const w = window as any;
  // 周AS: 撮影中に二重に呼ばれたら、次処理を先に進めず預かる
  // (従来は即 next() で写真の上にスタッフロールが開いていた)。
  if (feastPhotoOpen) { pushEndingCallback(feastPhotoNextCallbacks, next); return; }
  if (typeof w.captureGroupPhotoUrl !== 'function' || typeof w.getAllFighters !== 'function') { next(); return; }
  feastPhotoOpen = true;
  feastPhotoNextCallbacks = [next];

  const overlay = document.createElement('div');
  overlay.id = 'feast-photo-overlay';

  const card = document.createElement('div');
  card.className = 'feast-photo-card';

  const title = document.createElement('div');
  title.className = 'feast-photo-title';
  title.textContent = '最後の食卓 ― 記念撮影';
  card.appendChild(title);

  const lead = document.createElement('p');
  lead.className = 'feast-photo-lead';
  lead.textContent = '宴の記念に、みんなで写真を撮ろう！';
  card.appendChild(lead);

  const img = document.createElement('img');
  img.className = 'feast-photo-img';
  img.alt = '仲間全員との記念写真';
  img.style.display = 'none';
  card.appendChild(img);

  const note = document.createElement('p');
  note.className = 'feast-photo-note';
  note.style.display = 'none';
  card.appendChild(note);

  const btnRow = document.createElement('div');
  btnRow.className = 'feast-photo-buttons';

  const photoBtn = document.createElement('button');
  photoBtn.className = 'btn feast-photo-btn';
  photoBtn.textContent = '📸 みんなで記念撮影';

  const saveLink = document.createElement('a');
  saveLink.className = 'btn feast-photo-save';
  saveLink.textContent = 'PNGで保存';
  saveLink.setAttribute('download', 'kuutabi-group-photo.png');
  saveLink.style.display = 'none';

  const closeBtn = document.createElement('button');
  closeBtn.className = 'btn feast-photo-close';
  closeBtn.textContent = 'とじる';

  btnRow.appendChild(photoBtn);
  btnRow.appendChild(saveLink);
  btnRow.appendChild(closeBtn);
  card.appendChild(btnRow);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    feastPhotoOpen = false;
    overlay.remove();
    const callbacks = feastPhotoNextCallbacks;
    feastPhotoNextCallbacks = [];
    runEndingCallbacks(callbacks);
  };
  closeBtn.addEventListener('click', close);

  photoBtn.addEventListener('click', () => {
    let url = '';
    try {
      const members = w.getAllFighters();
      url = w.captureGroupPhotoUrl(members) || '';
    } catch (e) { url = ''; }
    if (url) {
      img.src = url;
      img.style.display = 'block';
      // loop50島: 撮り直しはsrc差し替えだけで二値だったため、入りを再生する
      img.classList.remove('feast-photo-retake');
      void img.offsetWidth;
      img.classList.add('feast-photo-retake');
      saveLink.href = url;
      saveLink.style.display = '';
      note.style.display = 'none';
      photoBtn.textContent = '📸 もう一度撮る';
    } else {
      note.textContent = 'うまく撮れなかったみたい……。また今度、撮ろうね。';
      note.style.display = 'block';
    }
  });
}

/**
 * 2026/12/03 追加(dz): 宴の台本。ダークモンブランは仲間にしているときだけ登場させる。
 * 仲間にしていないときは、そのセリフ行だけ抜いて流す(他の行・順番はそのまま)。
 * 仲間かどうかの判定は、ムキムキマンの仲間化ルートと同じ getOwnedCompanionNames()
 * (捕獲済み図鑑＋パーティ＋ボックス)を使う。判定関数が無い環境では仲間なし扱いにする。
 */
function getFinalFeastLines(): any[] {
  const feast = (STORY as any).finalFeast as any[];
  const hasDarkMontBlanc = (typeof getOwnedCompanionNames === 'function')
    && getOwnedCompanionNames().has('ダークモンブラン');
  if (hasDarkMontBlanc) return feast;
  return feast.filter((line) => !(line && typeof line === 'object' && (line as any).name === 'ダークモンブラン'));
}

function playEndingIfPending(after: () => void): boolean {
  const flags = endingFlags();
  // 再読み込み後はメモリ上の予約が無いので、セーブに残した予約も見る。
  // 予約の消去はスタッフロールを閉じた時(showEnding)に行う。食卓や
  // 記念撮影の途中で再読み込みしても、もう一度最初から流れる。
  // 周AS: 再生中の二重呼び出しは、後処理だけ預かって true を返す
  // (呼び出し側に島を開かせず、終わった時に全員分を呼ぶ)。
  if (endingChainInProgress) {
    pushEndingCallback(endingChainAfterCallbacks, after);
    return true;
  }
  if (flags.endingSeen) {
    endingPending = false;
    // 周AS: 見た記録と予約が両方残った矛盾セーブは、予約だけ掃除する。
    if (flags.endingPending) {
      delete flags.endingPending;
      if (typeof window.saveGame === 'function') window.saveGame(false);
    }
    return false;
  }
  // 旧版で予約を失ったセーブの救済: ステージ17クリア記録があり、まだ
  // エンディングを見ていなければ、島へ戻った時に流す。
  const cleared17 = typeof openedChestIds !== 'undefined'
    && !!openedChestIds && typeof openedChestIds.has === 'function'
    && openedChestIds.has('stage-cleared:17');
  if (!endingPending && !flags.endingPending && !cleared17) return false;
  endingPending = false;
  endingChainInProgress = true;
  endingChainAfterCallbacks = [after];
  // 2026/12/26修正(周DJ): 連鎖の途中でセーブが置き換わったら、
  // 預かった島帰還等の後処理を置き換え後の冒険で成立させない
  // (畳み入口が画面と後処理を捨てるため、ここは二重の守り)。
  const epochAtChain = endingSaveEpoch;
  try {
    playFinalFeastThen(() => showEnding(() => {
      if (endingSaveEpoch !== epochAtChain) return;
      endingChainInProgress = false;
      const callbacks = endingChainAfterCallbacks;
      endingChainAfterCallbacks = [];
      runEndingCallbacks(callbacks);
    }));
  } catch (e) {
    // QA残観点対応: 食卓開始で同期例外が出ても再生中フラグを滞留させず、
    // 預かった島帰還等の後処理を実行して戻す。
    console.error('[ending] エンディング開始で例外', e);
    endingChainInProgress = false;
    const callbacks = endingChainAfterCallbacks;
    endingChainAfterCallbacks = [];
    runEndingCallbacks(callbacks);
  }
  return true;
}

/**
 * 2026/12/26修正(周DJ): セーブ置き換えで冒険が置き換わったら、
 * 記念撮影・エンディング(スタッフロール)も畳む。表示中に置き換えると
 * 置き換え前の仲間の写真やロールが残り、閉じたときの終了処理が
 * 置き換え後の冒険へ endingSeen を書いて保存し(その冒険では
 * エンディングを二度と見られなくなり)、預かった島帰還等の後処理も
 * 置き換え後の冒険で成立していた。
 * 後処理は呼ばずに捨てる(置き換え経路自体が場面を整える)。
 * セーブ側の予約(storyFlags.endingPending)は触らないため、
 * 置き換え後の冒険に予約があれば島帰還で通常どおり流れる。
 * 並び・画角・解放条件・セーブ形式は変えない。
 */
// 周DJ: 記念撮影の畳み入口
function resetEndingPhotoStateForSaveRestore(): void {
  endingSaveEpoch++;
  endingPending = false;
  endingOpen = false;
  endingChainInProgress = false;
  endingChainAfterCallbacks = [];
  endingCloseCallbacks = [];
  feastPhotoOpen = false;
  feastPhotoNextCallbacks = [];
  document.getElementById('feast-photo-overlay')?.remove();
  document.getElementById('ending-overlay')?.remove();
}
window.resetEndingPhotoStateForSaveRestore = resetEndingPhotoStateForSaveRestore;

window.showEnding = showEnding;
window.queueEnding = queueEnding;
window.playEndingIfPending = playEndingIfPending;
window.showFeastGroupPhoto = showFeastGroupPhoto;
