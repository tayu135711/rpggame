/*
  実機表示問題の切り分け・修正 (2026/12/05) の再発防止テスト
   ・ミニマップ: 階段/ボスの間のゲートも「見つけたマス」だけアイコンを出す
     (宝箱・回復・ボスと同じ条件。霧=未探索を隠す仕様は変えない。偽の出口は出さない)
   ・勝利まとめ: ステータス項目が文字の途中で割れないよう項目単位で包む
   ・レベルアップ表示(#stat-change-overlay): 場面遷移時に消せるよう公開されている
*/
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

const mazeRender = read('js/maze-render.ts');
const battleUi = read('js/battle-ui.ts');
const css = read('css/style.css');
const party = read('js/party.ts');

console.log('[display-fixes] ミニマップのゲートアイコン');
const gateBlock = mazeRender.slice(mazeRender.indexOf('ゲート(階段・ボスの間)アイコン'), mazeRender.indexOf('通常の敵も赤い点で表示する'));
assert(gateBlock.length > 0, 'ミニマップにゲートアイコンの描画ブロックがある');
assert(/bossGate && bossGate\.x !== null && bossGate\.z !== null && !bossGate\.triggered/.test(gateBlock),
  'ゲートは未発動のときだけ対象になる');
assert(/exploredCells\[r\] && exploredCells\[r\]\[c\]/.test(gateBlock),
  'ゲートアイコンも「見つけたマス」だけ出す(霧の仕様を変えない)');
assert(/bossGate\.kind === 'stairs'/.test(gateBlock), '階段とボスの間でアイコンを描き分ける');
assert(!/spawnFakeExit|fakeExit/.test(gateBlock), '偽の出口はミニマップに出さない');

console.log('[display-fixes] 勝利まとめの項目折り返し');
assert(/class="battle-victory-stat-item">最大HP/.test(battleUi)
  && /class="battle-victory-stat-item">こうげき/.test(battleUi)
  && /class="battle-victory-stat-item">最大MP/.test(battleUi),
  '最大HP/こうげき/最大MP が項目単位の span で包まれている');
assert(/\.battle-victory-stat-item \{[^}]*white-space: nowrap;/.test(css),
  '項目内では改行しない (「最/大MP」のように割れない)');

console.log('[display-fixes] 島HUD: 通貨行とメニューボタンの重なり');
/* 右上の「メニュー」ボタンは通貨行と同じ高さにあり(右オフセット約64px+実幅約106px)、
   通貨コンテナの max-width の見積もりが小さいと魚バッジがボタンの裏に隠れた
   (360px幅で21px重なりを実測)。狭幅向け3ブロックとも、右側の占有+間隔として
   186px を差し引く値にそろっていること。入りきらないバッジは折り返しで2段目へ行く */
const currencyMaxWidths = [...css.matchAll(/#island-currency \{[^}]*max-width: calc\(100vw - (\d+)px\)/g)].map(m => Number(m[1]));
assert(currencyMaxWidths.length >= 3 && currencyMaxWidths.every(v => v >= 180),
  `通貨コンテナの狭幅 max-width はすべて186px差し引き (実測: ${currencyMaxWidths.join(',')})`);

console.log('[display-fixes] レベルアップ表示の遷移時クリア');
assert(/function hideStatChangeOverlay\(\): void/.test(party)
  && /window\.hideStatChangeOverlay = hideStatChangeOverlay;/.test(party),
  'party.ts が hideStatChangeOverlay を公開している');
assert(/clearTimeout\(withTimer\.timer\);[\s\S]*?function hideStatChangeOverlay/.test(party)
  || /function hideStatChangeOverlay\(\): void \{[\s\S]*?clearTimeout/.test(party),
  'hideStatChangeOverlay は自動消去タイマーも止める');

console.log('display fixes 2026/12/05: all passed');
