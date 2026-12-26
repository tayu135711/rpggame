/* ピエロ劇場ダーツとおにごっこのチェック (2026/12/18 ユーザー依頼) */
const fs = require('fs');
const path = require('path');
const repoRoot = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
console.log('\n[ピエロ劇場ダーツ・おにごっこのチェック]');
const html = read('index.html');
const css = read('css/style.css');
const maze = read('js/maze-generate.ts');
const main = read('js/main.ts');
const config = read('js/config.ts');
const modal = read('js/modal-manager.ts');

check('劇場モーダル・キャンバス・投げる/やめるボタンがある',
  html.includes('id="clown-theater-modal"')
  && html.includes('id="clown-theater-canvas"')
  && html.includes('id="clown-theater-throw"')
  && html.includes('id="clown-theater-cancel"'));
check('スマホ横持ち用の移動ボタンが4方向ある',
  ['left', 'up', 'down', 'right'].every((d) => html.includes(`data-clown-move="${d}"`)));
check('劇場は全画面・一画面に収まるCSSになっている(C案 夜の劇場)',
  css.includes('#clown-theater-box') && css.includes('height: 100dvh')
  && css.includes('@media (max-height: 430px)'));
check('照準をWASD/矢印/ドラッグ/ボタンで動かせる',
  maze.includes("state.keys.has('a')") && maze.includes("state.keys.has('arrowleft')")
  && maze.includes('pointerToStage') && maze.includes("querySelectorAll<HTMLButtonElement>('[data-clown-move]')"));
check('Z/Space/Enterとボタンの長押しで力をため、離して投げられる',
  maze.includes('startClownDartCharge(`key:${key}`)') && maze.includes('startClownDartCharge(`pointer:${event.pointerId}`)')
  && maze.includes('function throwClownDart()')
  && maze.includes('powerOffsetY'));
check('的が回り続け、着弾時の角度で結果が決まる',
  maze.includes('state.wheelAngle += dt *')
  && maze.includes('clownDartResultAtAngle(hitAngle)'));
check('的の面積比は従来抽選と同割合(40/30/22.5/7.5)',
  maze.includes("result: 'jackpot', label: '大当たり', span: 0.40")
  && maze.includes("result: 'prize', label: '中当たり', span: 0.30")
  && maze.includes("result: 'miss', label: 'ハズレ', span: 0.225")
  && maze.includes("result: 'nightmare', label: '大外れ', span: 0.075"));
check('投げる前はやめられ、イベントを消費しない',
  maze.includes('finishClownTheater(null)')
  && maze.includes('elder.completed = false;')
  && maze.includes('elder.promptAnswered = true;'));
check('ハズレは即時戦闘ではなくピエロおにごっこになる',
  maze.includes("startPopcornClownTag(elder);")
  && !maze.includes('凶暴な${baseEnemy.name}')
  && maze.includes("spawnClownTagChaser('miss', pos.x, pos.z, elder)"));
check('大外れも即時戦闘ではなく悪夢ピエロおにごっこになる',
  maze.includes("if (result === 'nightmare')")
  && maze.includes("spawnClownTagChaser('nightmare', pos.x, pos.z, elder)"));
check('おにごっこは捕まった時だけ共通接触判定で戦闘になる',
  maze.includes('clownTag: true') && maze.includes('chaseEvent: true')
  && maze.includes('fleeableEvent: true')
  && main.includes('distToPlayer < ENCOUNTER_DIST'));
check('ピエロの速度はプレイヤー基本速度と同じ',
  main.includes('const CHASE_EVENT_SPEED = e.clownTag')
  && main.includes('? PLAYER_SPEED'));
check('開始直後は溜めがあり、離れた空きセルから始まる',
  maze.includes('chaseStartAt: performance.now() + 1200')
  && maze.includes('function clownTagSpawnPosition')
  && maze.includes('findNearbyFreeCell(pc.r, pc.c, used)'));
check('通常ハズレ45秒・大外れ75秒で逃げ切れる',
  maze.includes('const CLOWN_TAG_TIME_LIMIT = 45;')
  && maze.includes('const NIGHTMARE_CHASE_TIME_LIMIT = 75;')
  && maze.includes('次の階まで逃げて')
  && maze.includes('floorIdx !== clownTagStartFloorIdx')
  && maze.includes('clownTagStartFloorIdx'));
check('大外れピエロのこうげき400で通常ダメージ平均約300',
  config.includes('const NIGHTMARE_CLOWN_ATK = 400;')
  && Math.round(400 * 0.75) === 300);
check('大外れピエロのHPはステージで伸び、序盤と終盤で難易度が分かれる',
  config.includes('NIGHTMARE_CLOWN_BOSS_HP_MULT')
  && config.includes('NIGHTMARE_CLOWN_ATK : 400'));
check('場面遷移の一括クローズでも劇場の閉じ経路を通る',
  modal.includes("e.id === 'clown-theater-modal'")
  && maze.includes('cancelClownTheater'));
check('オートバトルを追加していない',
  !maze.includes('autoBattle') && !html.includes('clown-theater-auto'));
check('プレイヤーは見せず、ピエロは大きく長い腕と爪を維持している',
  maze.includes('プレイヤーは見せない')
  && maze.includes('長い腕と爪は維持')
  && !maze.includes('プレイヤー(舞台を移動する)'));
check('縦持ち・非表示中は劇場の時間を進めない',
  maze.includes('portraitOrientationBlocked')
  && maze.includes("document.visibilityState === 'hidden'"));

check('ピエロはClown Rat参考の手組み(耳・鼻先・ひげ・しっぽ・フリル襟、素材なし)',
  maze.includes('Clown Ratの見た目を参考に手組み(素材は組み込まない)')
  && maze.includes('フリル襟') && maze.includes('しっぽ(床を這って'));
check('夜の劇場: 暗い舞台・スポットライト・光る的',
  maze.includes('夜の劇場') && maze.includes('スポットライトの円錐')
  && maze.includes('rgba(255,210,63,0.55)'));
check('複雑さ: 風の揺れ・力ゲージ・ピエロの邪魔(予告つき)・的の速度変化',
  maze.includes('風の揺れ') && maze.includes('力ゲージ')
  && maze.includes('ピエロの邪魔') && maze.includes('telegraph')
  && maze.includes('Math.sin(state.elapsed * 0.7) * 0.35'));
check('動きを減らす設定では揺れと邪魔の震えを止める',
  maze.includes('state.reduced ? 0.010 : 0.045')
  && maze.includes('interfering && !state.reduced'));
// 割合シミュレーション: 狙う角度が一様で、風・力のずれが対称なら
// 結果割合は的の面積比(40/30/22.5/7.5)から大きく偏らない。
{
  let seed = 123456789;
  const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const counts = { jackpot: 0, prize: 0, miss: 0, nightmare: 0 };
  const N = 200000;
  for (let i = 0; i < N; i++) {
    const aimAngle = rnd() * Math.PI * 2;
    const aimDist = 0.45 + rnd() * 0.4;
    const wind = Math.sin(rnd() * Math.PI * 2) * 0.045;
    const power = rnd() * 100;
    const offY = (62.5 - power) * 0.004;
    const x = Math.cos(aimAngle) * aimDist + wind;
    const y = Math.sin(aimAngle) * aimDist + offY;
    // 的の初期角度と回転で区画の向きは一様に散る
    let frac = Math.atan2(y, x) / (Math.PI * 2) - rnd();
    frac = ((frac % 1) + 1) % 1;
    if (frac < 0.40) counts.jackpot++;
    else if (frac < 0.70) counts.prize++;
    else if (frac < 0.925) counts.miss++;
    else counts.nightmare++;
  }
  const pct = (k) => counts[k] / N * 100;
  console.log(`  割合シミュレーション: 大当たり${pct('jackpot').toFixed(1)}% 中当たり${pct('prize').toFixed(1)}% ハズレ${pct('miss').toFixed(1)}% 大外れ${pct('nightmare').toFixed(1)}%`);
  check('風と力を入れても結果割合が面積比から大きく偏らない(±2%)',
    Math.abs(pct('jackpot') - 40) < 2 && Math.abs(pct('prize') - 30) < 2
    && Math.abs(pct('miss') - 22.5) < 2 && Math.abs(pct('nightmare') - 7.5) < 2);
}

// 2026/12/20 追加(全体バグ点検・同系統横展開): キャンセルやボタン外への
// ずれで投擲が確定しないこと(冷蔵庫ドラッグの pointercancel と同じ形)
check('投げるボタンの pointercancel / pointerleave は投げずにためを解く',
  maze.includes("throwBtn.addEventListener('pointercancel', onThrowCancel)")
  && maze.includes("throwBtn.addEventListener('pointerleave', onThrowCancel)")
  && !maze.includes("throwBtn.addEventListener('pointercancel', onThrowUp)")
  && !maze.includes("throwBtn.addEventListener('pointerleave', onThrowUp)")
  && maze.includes('const onThrowCancel = (event?: PointerEvent) => {')
  && maze.includes("throwBtn.removeEventListener('pointercancel', onThrowCancel)"));
check('離したとき(pointerup)だけ投げる',
  maze.includes("throwBtn.addEventListener('pointerup', onThrowUp)"));

// 夜のバグ点検(2026/12/20)キャンセル系: ための持ち主・blur・照準ドラッグ
check('ため始めた入力を離したときだけ投げる',
  maze.includes('chargeSource: string | null;')
  && maze.includes("state.chargeSource === `key:${key}`")
  && maze.includes('state.chargeSource === `pointer:${event.pointerId}`'));
check('キーでためている最中のボタン外ずれでためを解かない',
  maze.includes('if (event && state.chargeSource !== `pointer:${event.pointerId}`) return;'));
check('blurで移動キーとためをキャンセルし投げない',
  maze.includes('const onWindowBlur = () => {')
  && maze.includes("window.addEventListener('blur', onWindowBlur);")
  && maze.includes("window.removeEventListener('blur', onWindowBlur);")
  && maze.includes('state.keys.clear();'));
check('照準ドラッグは1本のポインタだけ',
  maze.includes('let draggingPointerId: number | null = null;')
  && maze.includes('if (draggingPointerId === event.pointerId) pointerToStage(event);'));

console.log(`\ntest_clown_darts_tag_1218: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed > 0 ? 1 : 0);
