// 2026/12/16 点検: 協力バトル注入対策・セーブ読み込みの粗さ・お知らせ画像切替の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const coop = fs.readFileSync(path.join(root, 'js/coop-battle.ts'), 'utf8');
const save = fs.readFileSync(path.join(root, 'js/save.ts'), 'utf8');
const cloud = fs.readFileSync(path.join(root, 'js/cloud-save.ts'), 'utf8');
const hub = fs.readFileSync(path.join(root, 'js/online-hub.ts'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log('ok - ' + name); }
  else { failed++; console.log('NG - ' + name); }
}

// 候補1: ホスト発state/イベントの検証
check('権威stateの検証関数がある', coop.includes('function coopSanitizeAuthorityState'));
check('弱点属性を既知一覧で検証する',
  coop.includes("COOP_ELEMENTS.includes(state.weakness)"));
check('start状態に権威state検証を通す',
  /coopSanitizeStartState[\s\S]*?coopSanitizeAuthorityState\(rawState\)/.test(coop));
check('turn_start状態に権威state検証を通す',
  coop.includes('const nextState = coopSanitizeAuthorityState(data.state'));
check('turn_result状態に権威state検証を通す',
  coop.includes('const postState = coopSanitizeAuthorityState(data.state'));
check('イベント検証関数がある', coop.includes('function coopSanitizeEvents'));
check('turn_resultイベントに検証を通す',
  coop.includes('coopSanitizeEvents(data.events)'));
check('情報バーの弱点表示が検証済み属性だけを使う',
  !coop.includes('element-${state.weakness}') || coop.includes('coopSafeWeakness(state)'));
check('イベント文はエスケープしてログへ渡す',
  coop.includes('escapeHtml(String(ev.text'));

// 候補7: セーブ読み込みの粗さ
check('BOM正規化ヘルパーがある', save.includes('function stripSaveBom'));
check('ファイル読み込みでBOMを正規化する',
  save.includes('const content = stripSaveBom(e.target?.result)'));
check('復元でBOMを正規化して保存する',
  save.includes('content = stripSaveBom(content)'));
check('保存日時の異常値を表示しない(読み込み確認)',
  save.includes('isSaneSaveTimestamp(data && data.savedAt)'));
check('最終セーブ表示の異常値を出さない',
  save.includes('isSaneSaveTimestamp(savedAt)'));
check('競合カードの保存日時異常値は不明にする',
  cloud.includes('function cloudFormatSaveTime') && /cloudFormatSaveTime[\s\S]{0,300}Number\.isFinite/.test(cloud));
check('書き出しのrevokeを遅らせる',
  save.includes('setTimeout(() => URL.revokeObjectURL(url)'));

// お知らせ切替
check('未読バッジ確認は画像なし一覧を使う',
  hub.includes("onlineApi('GET', '/api/v1/announcements?includeImages=false')"));
check('一覧表示も画像なしで取得する',
  (hub.match(/announcements\?includeImages=false/g) || []).length >= 2);
check('画像は個別取得する',
  hub.includes('/api/v1/announcements/${encodeURIComponent(id)}/image'));
check('個別取得画像もdata URL形式を検証する',
  hub.includes('onlineAnnouncementImageUrl'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
