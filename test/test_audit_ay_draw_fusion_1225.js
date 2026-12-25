// 周AY: お絵かき味方・AI生成・食材合成の表示と中断 (2026/12/25)
// Gemini APIの実呼び出しはしない。CloudSaveをモックして実関数を検証する。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const draw = read('js/character-draw.ts');
const fusion = read('js/island-fusion.ts');
const islandScene = read('js/island-scene.ts');
const html = read('index.html');

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); failed++; }
}

async function main() {
  // --- AI説明の取得: 上限/失敗/再試行/形違い (モックのみ) ---
  function fetchWith(responses) {
    let calls = 0;
    const payloads = [];
    const windowMock = {
      CloudSave: {
        isReady: () => true,
        deviceId: () => 'device-test',
        api: async (method, url, body) => {
          payloads.push({ method, url, body });
          const r = responses[Math.min(calls, responses.length - 1)];
          calls++;
          if (r instanceof Error) throw r;
          return r;
        },
      },
    };
    const fn = loadActualFunction('js/character-draw.ts', 'fetchDrawnAllyAiDescription', {
      window: windowMock,
      DRAWN_ALLY_AI_TIMEOUT_MS: 5000,
      DRAWN_ALLY_AI_MAX_ATTEMPTS: 3,
      setTimeout, Promise,
    }).invoke;
    return { run: () => fn('data:image/png;base64,QUJD'), calls: () => calls, payloads };
  }

  {
    const t = fetchWith([{ status: 200, body: { name: 'テスト' } }]);
    const r = await t.run();
    check('AI成功: bodyを返し上限でない', r && r.body.name === 'テスト' && r.limited === false);
    check('AI送信は絵だけ(imageBase64のみ・名前等の個人情報なし)',
      t.payloads.length === 1 && t.payloads[0].url === '/api/v1/drawn-ally/describe'
      && Object.keys(t.payloads[0].body).join(',') === 'imageBase64');
  }
  {
    const t = fetchWith([{ status: 429, body: {} }]);
    const r = await t.run();
    check('AI上限429: limitedとして伝え再試行しない', r && r.limited === true && r.body === null && t.calls() === 1);
  }
  {
    const t = fetchWith([{ status: 503, body: {} }]);
    const r = await t.run();
    check('AI停止503: ルール方式へ落ち再試行しない', r === null && t.calls() === 1);
  }
  {
    const t = fetchWith([{ status: 200, body: '文字列' }]);
    const r = await t.run();
    check('AI応答の形違い: AI無し扱いでルール方式へ', r === null && t.calls() === 1);
  }
  {
    const t = fetchWith([{ status: 502, body: {} }, { status: 200, body: { name: '再試行成功' } }]);
    const r = await t.run();
    check('一時エラー502: 再試行して成功する', r && r.body.name === '再試行成功' && t.calls() === 2);
  }
  check('AI送信画像は長辺256pxへ縮める', draw.includes('const maxSide = 256;'));
  check('design APIはクライアントから呼ばない(判断待ちとして残置)',
    !draw.includes('/design') && draw.includes('クライアントは呼ばない'));
  check('上限表示は「お休み中」と分ける(1日5回)',
    draw.includes('今日のAI評価は上限（1日5回）だったので'));
  check('設定の説明に送る内容・個人情報なし・1日5回上限がある',
    html.includes('描いた絵（小さくしたもの）だけをAIの判定に送ります')
    && html.includes('名前などの個人情報は送りません')
    && html.includes('AIの判定は1日5回まで'));

  // --- AI待ち中の中断・編集ロック・二重加入 ---
  check('AI待ち中はキャンバス描画を止める',
    draw.includes("canvas.addEventListener('pointerdown'") && draw.includes('if (isAllyDrawFinishing()) return;'));
  check('AI待ち中は色・筆・太さ・消去・undo/redoを止める',
    (draw.match(/if \(isAllyDrawFinishing\(\)\) return;/g) || []).length >= 5
    && draw.includes('if (!isAllyDrawFinishing()) undoAllyDraw();')
    && draw.includes('if (!isAllyDrawFinishing()) redoAllyDraw();'));
  check('AI待ち中は名前入力・消去・とじるをdisabledにする',
    draw.includes("'ally-draw-name-input', 'btn-ally-draw-clear', 'btn-ally-draw-close'"));
  check('加入確定後は再実行で2体目を作らない',
    draw.includes('if (allyDrawRecruitedThisEvent) return; // 加入確定後の再実行で2体目を作らない')
    && draw.includes('allyDrawRecruitedThisEvent = true;'));
  check('表示中の再開始でコールバックを差し替えない',
    draw.includes("if (modal.classList.contains('show')) return;"));

  // closeAllyDrawEvent: 加入確定後・AI待ち中は閉じない(完了の二重実行防止)
  function closeEnv({ recruited, finishing }) {
    const classes = new Set(['show']);
    const els = {
      'ally-draw-modal': { classList: { remove: (c) => classes.delete(c), contains: (c) => classes.has(c) } },
      'ally-draw-form': { style: { display: 'none' } },
      'ally-draw-reveal': { classList: { remove: () => {} } },
      'btn-ally-draw-done': { dataset: { finishing: finishing ? '1' : '' } },
    };
    const calls = [];
    return {
      classes, calls,
      env: {
        document: { getElementById: (id) => els[id] || null },
        allyDrawState: { drawing: true },
        allyDrawOnCancel: () => calls.push('cancel'),
        allyDrawOnComplete: () => calls.push('complete'),
        allyDrawOnRecruit: () => calls.push('recruit'),
        allyDrawRecruitedThisEvent: recruited,
      },
    };
  }
  {
    const t = closeEnv({ recruited: true, finishing: false });
    loadActualFunction('js/character-draw.ts', 'closeAllyDrawEvent', t.env).invoke();
    check('加入確定後(リビール中)は閉じても完了が二重に走らない',
      t.classes.has('show') && t.calls.length === 0);
  }
  {
    const t = closeEnv({ recruited: false, finishing: true });
    loadActualFunction('js/character-draw.ts', 'closeAllyDrawEvent', t.env).invoke();
    check('AI評価待ち中は閉じられない', t.classes.has('show') && t.calls.length === 0);
  }
  {
    const t = closeEnv({ recruited: false, finishing: false });
    loadActualFunction('js/character-draw.ts', 'closeAllyDrawEvent', t.env).invoke();
    check('通常の閉じるは従来どおり onCancel のみ(回帰)',
      !t.classes.has('show') && t.calls.join(',') === 'cancel');
  }

  // 導入: 加入と同じセーブに drawnFirstAlly を乗せる(リロードで小屋の追加枠にならない)
  {
    const intro = islandScene.slice(islandScene.indexOf('startCharacterDrawEvent(() => {'));
    const head = intro.slice(0, 900);
    check('導入の加入直前コールバックで drawnFirstAlly を立てる',
      head.includes('}, () => {') && (head.match(/storyFlags\.drawnFirstAlly = true;/g) || []).length >= 2);
  }

  // --- 食材合成: 候補・再検証・消費順序・演出の二重確定 ---
  {
    const normal = { name: '通常' };
    const runtime = loadActualFunction('js/island-fusion.ts', 'getFusionCandidates', {
      party: [normal, { name: '主人公', isTrainer: true }, { name: 'タケオ', isTakeoAlly: true }],
      box: [{ name: '桜餅', isSweetPotatoAlly: true }, { name: 'お絵かき', isDrawnAlly: true }],
    });
    const cands = runtime.invoke();
    check('合成候補: 主人公・タケオ・桜餅・お絵かきを除外し通常だけ残る',
      cands.length === 1 && cands[0] === normal);
  }
  check('合成実行時に手持ち・資格を再検証する',
    fusion.includes('const stillEligible') && fusion.includes('!stillEligible(fighterA)'));
  {
    const constructAt = fusion.indexOf('if (typeof initFreshness');
    const consumeAt = fusion.indexOf('coins -= FUSION_COST_COINS;');
    check('結果を構築してからコイン・素材を消費する(失敗で素材だけ消えない)',
      constructAt > 0 && consumeAt > constructAt);
  }
  check('合成演出を閉じたら残りタイマーを止め確定は1回だけ',
    fusion.includes('timers._burstTimer?.cancel();')
    && fusion.includes('closeBtn._onFusionRevealClose = undefined;'));
  check('閉店で合成確認を取り消す(周AIの回帰)',
    fusion.includes("closeConfirmDialog('fusion-execute')"));

  console.log(`\n周AY お絵かき・AI・合成: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
