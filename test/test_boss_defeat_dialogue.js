/*
  ボス撃破後「最後に喋ってから倒れる」演出テスト (2026/12/16)
  ・撃破セリフがあるボスは、倒れるモーションを会話の後まで保留する
  ・会話はボスの最後のセリフ(+直後の地の文1行)までを先に流し、
    倒れてから残りの会話・宝箱・クリアへ進む
  ・セリフが無い/既読/捕獲/第2形態では従来の進行を壊さない
  ゲーム本体は起動せず、純粋関数だけ抜き出して確かめる。
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0, end = start;
  for (let i = start; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (i > start && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function loadFns(srcText, signatures, fileLabel) {
  const parts = [];
  for (const sig of signatures) {
    const code = extractFunction(srcText, sig);
    if (!code) throw new Error(`${fileLabel}: ${sig} が見つからない`);
    parts.push(transformSync(fileLabel, code).code);
  }
  const ctx = { console, Math, Array, Object, Number, Set };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(parts.join('\n'), ctx, { filename: fileLabel });
  return ctx;
}

const commands = read('js/battle-commands.ts');
const effects = read('js/battle-effects.ts');

// --- 会話の分割 ---
const cmdCtx = loadFns(commands, ['function splitBossVictoryLines'], 'battle-commands.ts');
const split = cmdCtx.splitBossVictoryLines;
check('splitBossVictoryLines が抜き出せる', typeof split === 'function');
{
  const lines = [
    { name: 'ボス', text: 'くっ…' },
    { name: 'ボス', text: '負けだ…' },
    'ボスは静かに座りこんだ。',
    'あたりが静かになった。',
    { name: 'あなた', text: 'やった！' },
  ];
  const r = split(lines, 'ボス');
  check('ボスの最後のセリフ+地の文1行までが前半', r.first.length === 3, JSON.stringify(r));
  check('残りは倒れた後の会話', r.rest.length === 2 && r.rest[1].name === 'あなた');
}
{
  // ボスが途中で何度も喋る場合は最後の発言まで前半
  const lines = [
    { name: 'ボス', text: 'a' }, { name: 'あなた', text: 'b' },
    { name: 'ボス', text: 'c' }, { name: 'あなた', text: 'd' },
  ];
  const r = split(lines, 'ボス');
  check('最後のボス発言まで前半', r.first.length === 3 && r.rest.length === 1);
}
{
  // ボスのセリフが無い会話(ステージ12等)は分割しない
  const lines = [{ name: 'タケオ', text: 'a' }, { name: 'あなた', text: 'b' }];
  const r = split(lines, 'マロンライダー');
  check('ボス発言なしは全部前半・残りなし', r.first.length === 2 && r.rest.length === 0);
}
{
  const r = split([], 'ボス');
  check('空でも壊れない', r.first.length === 0 && r.rest.length === 0);
  const r2 = split(null, 'ボス');
  check('nullでも壊れない', r2.first.length === 0 && r2.rest.length === 0);
}

// --- 保留中・倒れる姿勢 ---
const effCtx = loadFns(effects, [
  'function bossDefeatHoldPose',
  'function bossDefeatFallPose',
], 'battle-effects.ts');
check('bossDefeatHoldPose が抜き出せる', typeof effCtx.bossDefeatHoldPose === 'function');
check('bossDefeatFallPose が抜き出せる', typeof effCtx.bossDefeatFallPose === 'function');
{
  let maxTilt = 0;
  for (let ms = 0; ms <= 4000; ms += 50) {
    const p = effCtx.bossDefeatHoldPose(ms, 1);
    maxTilt = Math.max(maxTilt, Math.abs(p.tiltX));
    if (!(p.squashY > 0.9 && p.squashY <= 1)) { maxTilt = 99; break; }
  }
  check('保留中は弱った小さい傾きで倒れない', maxTilt > 0.01 && maxTilt < 0.2, `maxTilt=${maxTilt}`);
  const reduced = effCtx.bossDefeatHoldPose(500, 0.25);
  const normal = effCtx.bossDefeatHoldPose(500, 1);
  check('reduced-motionでは保留の揺れが小さい', Math.abs(reduced.tiltX) < Math.abs(normal.tiltX));
}
{
  const start = effCtx.bossDefeatFallPose(0, 1);
  const mid = effCtx.bossDefeatFallPose(0.5, 1);
  const end = effCtx.bossDefeatFallPose(1, 1);
  check('倒れ始めはほぼ直立', Math.abs(start.tiltX) < 0.2, JSON.stringify(start));
  check('中盤で前へ崩れていく', mid.tiltX > 0.25, JSON.stringify(mid));
  check('最後は大きく倒れて消える', end.tiltX > 1.0 && end.opacity <= 0.05, JSON.stringify(end));
  check('倒れる間は回転スピンしない', end.spinY === 0 && mid.spinY === 0);
  const reducedEnd = effCtx.bossDefeatFallPose(1, 0.25);
  check('reduced-motionでは傾きが小さいまま消える',
    Math.abs(reducedEnd.tiltX) < Math.abs(end.tiltX) && reducedEnd.opacity <= 0.05);
}

// --- 配線の静的確認 ---
check('撃破時に会話保留を判定する',
  commands.includes('holdBossForDialogue') && commands.includes('pendingBossDefeatHold'));
check('会話後に倒れてから残り会話/クリアへ進む',
  commands.includes('releasePendingBossDefeatFall'));
check('捕獲経路は保留も倒れも付けない',
  !/runBossVictorySequence\(true\)[\s\S]{0,200}holdBossForDialogue/.test(commands));
check('倒れるモーションはボス撃破だけに付く',
  effects.includes('bossFall') && commands.includes('bossFall: true'));
check('第2形態チェックが保留より前にある',
  commands.indexOf('maybeTriggerBossPhase2') < commands.indexOf('holdBossForDialogue:'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
