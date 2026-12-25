#!/usr/bin/env node
// 周AV: 探索プレビュー・ステージ選択・航行HUDの表示一致 (2026/12/25)
//  - 出現チップ(pair+crowd)が実際の出現プール/ボスと一致する
//    (例外: 9衛兵隊長=固定配置、10門番=判断待ち、17仮の姿=意図的に伏せる)
//  - イベント103代表てきがカード/紹介文/ジオラマ代表と一致、106は代表のてきにしない
//  - イベント詳細にメイン詳細の注意文・風景モチーフが残らない
//  - 海図ゲート行き先は未開海域の名前を伏せ、発見済み目的は「めざそう」
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const islandStage = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8');
const sailing = fs.readFileSync(path.join(root, 'js', 'sailing.ts'), 'utf8');
const config = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}
function table(src, marker) {
  const i = src.indexOf(marker);
  const body = src.slice(i, src.indexOf('\n};', i));
  const out = {};
  for (const m of body.matchAll(/^\s*(\d+):\s*\[([0-9, ]+)\]/gm)) {
    out[Number(m[1])] = m[2].split(',').map((x) => Number(x.trim())).filter((x) => !Number.isNaN(x));
  }
  return out;
}
const pair = table(islandStage, 'const STAGE_PREVIEW_MONSTERS');
const crowd = table(islandStage, 'const STAGE_PREVIEW_CROWD');
const pool = table(config, 'const STAGE_MOB_TYPE_IDX');
const boss = { 1: 1, 2: 90, 3: 13, 4: 15, 5: 91, 6: 92, 7: 93, 8: 94, 9: 39, 11: 95, 12: 41, 13: 42, 14: 45, 15: 96, 16: 97, 17: 54, 101: 59, 102: 64, 103: 73, 104: 75, 105: 80 };
const knownFixed = { 9: [36, 37, 38], 10: [9], 17: [68] }; // 固定衛兵/門番(判断待ち)/仮の姿
for (const no of Object.keys(pair).map(Number)) {
  const chips = [...new Set([...pair[no], ...(crowd[no] || [])])].slice(0, 5);
  const allowed = new Set([...(pool[no] || []), ...(boss[no] != null ? [boss[no]] : []), ...(knownFixed[no] || [])]);
  const bad = chips.filter((x) => !allowed.has(x));
  check(`ステージ${no} 出現チップが出現プール/ボス内`, bad.length === 0, `chips=${chips} bad=${bad}`);
}
check('11にチョコドロップ(0)を出さない', !pair[11].includes(0) && !crowd[11].includes(0));
check('13にはなみ団子三兄弟(8)を出さない', !pair[13].includes(8) && !crowd[13].includes(8));
check('103代表てきはシュークリームぼうず/キャンディツイスト',
  islandStage.includes("103: 'シュークリームぼうず / キャンディツイスト'"));
check('106は代表のてきチップにしない',
  islandStage.includes('<strong>戦闘なし</strong><small>証拠集め</small>')
  && islandStage.includes("stageNo === 106 ? '調査イベント' : 'このステージに出現'"));
check('見出しにidがありメイン側で戻す',
  indexHtml.includes('id="stage-preview-enemies-heading-text"')
  && islandStage.includes("enemiesHeadingEl.textContent = 'このステージに出現'"));
check('イベント詳細で注意文と風景モチーフを片付ける',
  islandStage.includes("cautionEl.textContent = ''; cautionEl.style.display = 'none';")
  && islandStage.includes("stageArtEl.style.display = 'none';"));
check('未解放・未発見ではジオラマ生成なし(従来どおり)',
  islandStage.includes('st.unlocked && !sailDiscoveryBlocked ? getStagePreviewDioramaUrl(st.no) : null')
  && islandStage.includes('unlocked && stageNo !== 106'));
check('ボス札は未解放・未発見・106で伏せる(従来どおり)',
  islandStage.includes('renderStagePreviewBossPlate(st.no, !!st.unlocked && !sailDiscoveryBlocked)')
  && islandStage.includes('renderStagePreviewBossPlate(stageNo, unlocked && stageNo !== 106)'));
check('ゲート行き先は未開海域の名前を伏せる',
  sailing.includes("revealed(gate.toAreaId) ? `${sailAreaById(gate.toAreaId).name}へのゲート` : '次の海へのゲート'"));
check('発見済み目的は「めざそう」、未発見は「さがそう」',
  sailing.includes('visited: isVisited(port.stageNo)')
  && sailing.includes("${objective.visited ? 'めざそう' : 'さがそう'}"));
check('推奨Lv数値は変えていない(表示経路のみ)',
  islandStage.includes('`推奨 Lv.${lv.recommended}`')
  && islandStage.includes('`イベント / 推奨 Lv.${levelInfo.recommended}〜`'));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
