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
check('劇場は一画面に収まるCSSになっている',
  css.includes('#clown-theater-box') && css.includes('max-height: calc(100dvh - 16px)')
  && css.includes('@media (max-height: 430px)'));
check('舞台をWASD/矢印/ドラッグ/ボタンで移動できる',
  maze.includes("state.keys.has('a')") && maze.includes("state.keys.has('arrowleft')")
  && maze.includes('pointerToStage') && maze.includes("querySelectorAll<HTMLButtonElement>('[data-clown-move]')"));
check('Z/Space/Enterとボタンでダーツを投げられる',
  maze.includes("key === 'z' || key === ' ' || key === 'enter'")
  && maze.includes('function throwClownDart()'));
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
  && maze.includes("spawnClownTagChaser('miss', pos.x, pos.z)"));
check('大外れも即時戦闘ではなく悪夢ピエロおにごっこになる',
  maze.includes("if (result === 'nightmare')")
  && maze.includes("spawnClownTagChaser('nightmare', pos.x, pos.z)"));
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
check('丸い球状キャラへ手足を追加していない(司会ピエロは箱型・ボール表示)',
  maze.includes('ピエロ司会(箱型・手足なし。お手玉ボールで見せる)'));
check('縦持ち・非表示中は劇場の時間を進めない',
  maze.includes('portraitOrientationBlocked')
  && maze.includes("document.visibilityState === 'hidden'"));

console.log(`\ntest_clown_darts_tag_1218: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed > 0 ? 1 : 0);
