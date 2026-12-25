// 夜間バグ探し第8周: オンライン画面の競合・案内・読み込み固まりの回帰テスト（静的確認）
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const room = fs.readFileSync(path.join(root, 'js/online-room.ts'), 'utf8');
const hub = fs.readFileSync(path.join(root, 'js/online-hub.ts'), 'utf8');
const coop = fs.readFileSync(path.join(root, 'js/coop-battle.ts'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log('ok - ' + name); }
  else { failed++; console.log('NG - ' + name); }
}
check('PvP leftの直後startを待つ猶予がある', room.includes('pvpLeftGraceTimer'));
check('PvPメンテナンス1013案内がある', room.includes('1013') && room.includes('メンテナンス中です'));
check('協力メンテナンス1013案内がある', coop.includes('1013') && coop.includes('メンテナンス中です'));
check('協力ロビー復帰で準備解除を送る',
  // 周AH: 決着後の印付きで送り、前戦の準備だけを消す(先に選び直した相手は残す)
  coop.includes("coopSend({ kind: 'ready', fighters: [], displayName: coopMyDisplayName(), afterFinish: true });\n    coopClearReadyForRematch(coopSession);"));
check('お知らせ取得失敗で読み込み固まりにならない',
  hub.includes("try { result = await onlineApi('GET', '/api/v1/announcements?includeImages=false'); }"));
check('プレゼント取得失敗で読み込み固まりにならない',
  hub.includes("try { result = await onlineApi('GET', '/api/v1/presents'); }"));
check('アリーナホーム取得失敗で読み込み固まりにならない',
  hub.includes("try { meResult = await onlineApi('GET', '/api/v1/arena/me'); }"));
check('アリーナ報酬claimに連打ガードがある', hub.includes('onlineArenaClaiming'));
check('アリーナ検索キャンセル後の失敗を捨てる',
  hub.includes('if (seq !== onlineArenaViewSeq) return;\nshowToast'));
check('プレゼント期限切れ表示が今日までと重ならない',
  hub.includes('if (t <= Date.now()) return'));
check('ご意見のクライアント版が現行', hub.includes("clientVersion: '1.3.0'"));
console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
