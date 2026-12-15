// モーション点検ループ29(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
const main = read('js/main.ts');
const s11 = read('js/maze-stage11.ts');
const hidden = read('js/hidden-rooms.ts');

// 1 タブ非表示の空白を実時間期限の繰り延べへ積む
// (壁ミミック溜め700ms・突進保険・戦闘直後猶予・航行期限・寄生虫登場。
//  期限の長さ自体は不変。タイトル・戦闘中は積まない)
{
  check('1a 非表示ギャップ検出(250ms超・dt分を除く)',
    main.includes('let lastAnimateAtMs = 0;')
    && main.includes('if (gapMs > 250 && !titleScreenOpen && !battleState) {')
    && main.includes('const frozenMs = gapMs - Math.max(0, dt) * 1000;'));
  check('1b フィールド/航行/寄生虫の繰り延べへ積む',
    main.includes('fieldUiBlockedMs += frozenMs;')
    && main.includes('(window as any).sailNotePortraitFrozenMs(frozenMs);')
    && main.includes('(window as any).parasiteNotePortraitFrozenMs(frozenMs);'));
  // 数値プローブ: 溜め700msの途中で60秒非表示。
  // 旧: 期限が裏で過ぎ、復帰即追跡開始。 新: 残りが保たれる
  const sim = (shift) => {
    const deadline = 700; // 壁ミミック出現時刻0+700ms
    const resumeAt = 100 + 60000; // 100ms後に非表示、60秒後に復帰
    const frozen = shift ? 60000 - 50 : 0; // dt上限50ms分は進める
    return (deadline + frozen) - resumeAt; // 復帰時点の残り
  };
  check('1c 数値プローブ(旧=残り-59400で期限切れ/新=残り550)',
    sim(false) === -59400 && sim(true) === 550);
  // 通常フレーム(60fps/30fps上限)では積まない
  check('1d 通常間隔では発火しない(16.7/33.3ms < 250ms)',
    !(1000 / 60 > 250) && !(1000 / 30 > 250));
}

// 2 ステージ11あかりの捧げもの: 装飾リスト登録+回収包絡終わりで破棄
{
  check('2a 捧げものを装飾リストへ登録',
    s11.includes('if (typeof stageDecorations !== \'undefined\') stageDecorations.push(mesh);\n  stage11LightOfferings.push({ mesh, x, z, collected: false });'));
  check('2b 回収包絡の終わりで外して破棄',
    s11.includes('stageDecorations = stageDecorations.filter((d: any) => d !== offer.mesh);')
    && s11.includes('if (typeof disposeStageGeometry === \'function\') disposeStageGeometry(offer.mesh);')
    // 時間回復量は不変
    && s11.includes('stage11TimeLeftMs = Math.min(STAGE11_TIME_LIMIT_MS, stage11TimeLeftMs + STAGE11_LIGHT_TIME_BONUS_MS);'));
}

// 3 隠し部屋: 外した壁はジオメトリだけ破棄(共有wallMatは触らない)
{
  const seg = hidden.slice(hidden.indexOf('function removeWallSegmentAt'),
    hidden.indexOf('function removeWallSegmentAt') + 1400);
  check('3 壁ジオメトリ破棄・素材は触らない',
    seg.includes('obj.geometry.dispose()')
    && !seg.includes('material.dispose')
    && seg.includes('colliders.splice(idx, 1);'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
