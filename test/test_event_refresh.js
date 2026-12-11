/**
 * イベント刷新テスト (2026/12/09 追加)
 * - モンスター会話: 全ペアが真面目→普通→面白の3トーン固定順で、報酬の集合が従来どおり
 * - 配置: 台帳の pick 条件が距離3以上・本線から1セル以上外れる・行き止まり優先
 * - ピエロのルーレット: 確率40/30/30の実測、ドラムロールとピエロのモデルがある
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const genSrc = fs.readFileSync(path.join(root, 'js/maze-generate.ts'), 'utf8');
const audioSrc = fs.readFileSync(path.join(root, 'js/audio.ts'), 'utf8');
const scenerySrc = fs.readFileSync(path.join(root, 'js/models-scenery.ts'), 'utf8');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// --- MONSTER_DIALOGUES を抽出して評価する ---
function extractDialogues(src) {
  const start = src.indexOf('const MONSTER_DIALOGUES');
  const end = src.indexOf('window.MONSTER_DIALOGUES');
  if (start < 0 || end < 0) return null;
  const chunk = src.slice(start, end);
  const eq = chunk.indexOf('= {');
  const sandbox = {};
  eval('sandbox.MD ' + chunk.slice(eq));
  return sandbox.MD;
}
const MD = extractDialogues(genSrc);
check('MONSTER_DIALOGUES が抽出できる', !!MD);

// 従来の報酬の集合(ペアごとに種類と値の多重集合が変わっていないこと)
const EXPECTED_REWARDS = {
  1: ['coins:50-100', 'coins:50-100', 'hp:0.12'],
  2: ['battle:たい焼き忍者', 'battle:大福おばけ', 'hp:0.12'],
  3: ['hp:0.04', 'hp:0.04', 'hp:0.12'],
  4: ['berries:3', 'coins:50-100', 'hp:0.12'],
  5: ['berries:2', 'coins:50-100', 'hp:0.12'],
  6: ['bait:3', 'coins:50-100', 'hp:0.12'],
  7: ['berries:3', 'hp:0.12', 'nuts:2'],
  8: ['berries:3', 'hp:0.12', 'nuts:2'],
  9: ['berries:2', 'coins:50-100', 'hp:0.12'],
  10: ['berries:3', 'coins:50-100', 'hp:0.12'],
  11: ['berries:3', 'coins:50-100', 'hp:0.12'],
  12: ['bait:2', 'coins:50-100', 'hp:0.12'],
  13: ['berries:3', 'coins:50-100', 'hp:0.12'],
  14: ['hp:0.04', 'hp:0.04', 'hp:0.12'],
  15: ['coins:50-100', 'hp:0.12', 'nuts:2'],
  16: ['coins:50-100', 'hp:0.12', 'nuts:2'],
  101: ['bait:2', 'coins:50-100', 'hp:0.12'],
  102: ['hp:0.04', 'hp:0.04', 'hp:0.12'],
  104: ['berries:3', 'coins:50-100', 'hp:0.12'],
};
const rewardKey = (r) => r.kind === 'coins' ? `coins:${r.min}-${r.max}`
  : r.kind === 'hp' ? `hp:${r.pct}`
  : r.kind === 'battle' ? `battle:${r.enemyName}`
  : `${r.kind}:${r.n}`;

if (MD) {
  for (const [stage, defs] of Object.entries(MD)) {
    defs.forEach((def, i) => {
      const tones = def.options.map(o => o.tone).join(',');
      check(`S${stage} ${def.pairA.name} の返事が真面目→普通→面白の順`, tones === 'serious,normal,funny', tones);
      check(`S${stage} ${def.pairA.name} の選択肢が3つ`, def.options.length === 3);
      def.options.forEach((opt) => {
        check(`S${stage} ${def.pairA.name}「${opt.label}」に反応セリフがある`,
          Array.isArray(opt.reaction) && opt.reaction.length >= 1);
      });
      const got = def.options.map(o => rewardKey(o.reward)).sort().join('|');
      const want = (EXPECTED_REWARDS[stage] || []).slice().sort().join('|');
      check(`S${stage} ${def.pairA.name} の報酬の集合が従来どおり`, got === want, `got=${got} want=${want}`);
      if (def.kind === 'quiz') {
        check(`S${stage} ${def.pairA.name} のクイズは真面目が正解`,
          def.options[0].correct === true && !def.options[1].correct && !def.options[2].correct);
        check(`S${stage} ${def.pairA.name} のクイズ文が問いかけで終わる`,
          /[？?]$/.test(def.prompt.trim()), def.prompt);
      }
    });
  }
}

// セーブフラグのキーは変えていない
check('getPairFlagKey の形式が従来どおり',
  /return `seenPairReply_\$\{stageNo\}_\$\{pairIdx\}`;/.test(genSrc));

// --- 配置ルール ---
check('会話ペアの台帳pickが距離3以上・本線から1セル以上・行き止まり優先',
  /pick\('dialogue', \{\s*preferDeadEnd: true, minOffPath: 1, bandMin: 0\.1, minSeparation: 3, minDistFromStart: 2,\s*\}\)/.test(genSrc));
check('台帳なし経路でもペア同士の距離を確保する',
  /for \(const minSep of \[3, 2, 1\]\)/.test(genSrc));

// --- 壁・扉への埋まり防止 (2026/12/09 実機報告: ステージ3で扉パネルに埋まった) ---
check('pairPositionClearOfWalls がある', /function pairPositionClearOfWalls\(px: number, pz: number, radius: number\)/.test(genSrc));
check('壁コライダーを半径ぶん広げて判定する',
  /px > col\.minX - radius && px < col\.maxX \+ radius/.test(genSrc));
check('栄養の扉からも距離を取る', /Math\.hypot\(px - door\.x, pz - door\.z\) < radius \+ 0\.6/.test(genSrc));
check('pairB は pairA のすぐ隣(距離1.6以内)に置く',
  /function chooseFriendlyPairPartnerPosition\(/.test(genSrc)
  && /FRIENDLY_PAIR_MAX_DISTANCE = 1\.6/.test(genSrc)
  && /chooseFriendlyPairPartnerPosition\(/.test(genSrc));
check('pairA も壁・扉に食い込まない位置へ寄せる',
  /if \(!pairPositionClearOfWalls\(x, z, 0\.7\)\)/.test(genSrc));

// 判定ロジックの実測: 扉の壁(辺上のコライダー)に対して候補位置が弾かれること
{
  const m = genSrc.match(/function pairPositionClearOfWalls\(px: number, pz: number, radius: number\): boolean \{([\s\S]*?)\n\}/);
  check('pairPositionClearOfWalls が抽出できる', !!m);
  if (m) {
    const body = m[1].replace(/typeof mazeWallColliders !== 'undefined'/g, 'true')
      .replace(/typeof nutritionDoors !== 'undefined'/g, 'true');
    const clear = new Function('mazeWallColliders', 'nutritionDoors', 'px', 'pz', 'radius', body);
    // セル中心(0,0)、東の辺 x=2 に扉の壁(厚さ0.5)がある状況
    const colliders = [{ minX: 1.75, maxX: 2.25, minZ: -2, maxZ: 2 }];
    const doors = [{ x: 2, z: 0 }];
    check('セル中心は安全', clear(colliders, doors, 0, 0, 0.7) === true);
    check('扉の辺から0.9の位置は弾かれる(旧配置)', clear(colliders, doors, 1.1, 0, 0.7) === false);
    check('扉の辺から1.4の位置は通る(新配置)', clear(colliders, doors, 0.6, 0, 0.7) === true);
    check('扉パネル中心の近くは弾かれる', clear(colliders, doors, 1.6, 1.8, 0.7) === false);
  }
}

// --- ピエロのルーレット ---
check('ピエロのモデル buildPopcornClown がある', /function buildPopcornClown\(\)/.test(scenerySrc));
check('ピエロは箱型の体で手足を作らない(ボールの回転で見せる)',
  /userData\.balls/.test(scenerySrc) && /elder\.balls\.forEach/.test(genSrc));
check('ドラムロールとルーレットの音がある',
  /drumroll\(\)/.test(audioSrc) && /rouletteTick\(\)/.test(audioSrc));
check('近づいたときにドラムロールが鳴る',
  /if \(opened && typeof window\.SFX !== 'undefined' && typeof window\.SFX\.drumroll === 'function'\) window\.SFX\.drumroll\(\);/.test(genSrc));
check('大当たりのコイン計算式が従来どおり(40〜500)',
  /Math\.max\(40, Math\.min\(500, curCoins\)\)/.test(genSrc));
check('ハズレの魔物の倍率が従来どおり(HP1.35・攻撃1.15・報酬2.2/1.5)',
  /baseHp \* 1\.35/.test(genSrc) && /atk \* 1\.15/.test(genSrc)
  && /rewardCoinMult: 2\.2/.test(genSrc) && /rewardExpMult: 1\.5/.test(genSrc));
check('登場確率65%と出現条件が従来どおり',
  /Math\.random\(\) > 0\.65/.test(genSrc) && /currentStageNo <= 1/.test(genSrc));

// ルーレット確率の実測(rollClownRoulette を抽出して10000回回す)
{
  const m = genSrc.match(/function rollClownRoulette\(\)[^{]*\{([\s\S]*?)\n\}/);
  check('rollClownRoulette が抽出できる', !!m);
  if (m) {
    const roll = new Function(m[1].replace(/: 'jackpot' \| 'prize' \| 'miss'/g, ''));
    const counts = { jackpot: 0, prize: 0, miss: 0 };
    const N = 10000;
    // 未シードだと許容±0.02は約4σで、失敗時に再現できない。固定シードで決定的にする
    // (シードは環境変数 CLOWN_ROULETTE_SEED で変えられる)
    const origRandom = Math.random;
    let seedState = (Number(process.env.CLOWN_ROULETTE_SEED) || 20261210) >>> 0;
    Math.random = () => {
      seedState = (seedState + 0x6D2B79F5) >>> 0;
      let t = seedState;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    try {
      for (let i = 0; i < N; i++) counts[roll()]++;
    } finally {
      Math.random = origRandom;
    }
    const near = (v, target) => Math.abs(v / N - target) < 0.02;
    check(`大当たりが約40% (実測 ${(counts.jackpot / N * 100).toFixed(1)}%)`, near(counts.jackpot, 0.4));
    check(`中当たりが約30% (実測 ${(counts.prize / N * 100).toFixed(1)}%)`, near(counts.prize, 0.3));
    check(`ハズレが約30% (実測 ${(counts.miss / N * 100).toFixed(1)}%)`, near(counts.miss, 0.3));
  }
}

console.log(`\nイベント刷新テスト: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed ? 1 : 0);
