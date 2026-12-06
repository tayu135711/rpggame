const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const source = fs.readFileSync(path.join(root, 'js', 'island-dex.ts'), 'utf8');
const document = new JSDOM(html).window.document;
const groups = [...document.querySelectorAll('#island-menu-dropdown-panel [data-menu-section]')];

assert.deepEqual(groups.map(group => group.dataset.menuSection), ['common', 'play', 'system']);
assert.deepEqual(
  groups.map(group => [...group.querySelectorAll(':scope > button')].map(button => button.id)),
  [
    ['btn-open-party', 'btn-open-inventory', 'btn-open-dex', 'btn-open-sea-chart', 'btn-open-todo', 'btn-open-login-bonus', 'btn-open-appearance'],
    ['btn-open-cooking', 'btn-open-festival', 'btn-open-field', 'btn-open-fishing-tournament', 'btn-open-boss-rush', 'btn-open-pvp', 'btn-decoration-mode', 'btn-open-ally-draw-hut'],
    ['btn-open-help', 'btn-open-settings', 'btn-save-game', 'btn-restore-save'],
  ],
);
assert.equal(document.querySelector('#island-menu-dropdown-panel #save-meta') !== null, true);
assert.equal(document.querySelector('#island-menu-buttons > #btn-save-game'), null);
assert.equal(document.querySelector('#island-menu-buttons > #btn-restore-save'), null);

for (const [buttonId, sectionId] of [
  ['btn-open-party', 'common'],
  ['btn-open-inventory', 'common'],
  ['btn-open-dex', 'common'],
  ['btn-open-sea-chart', 'common'],
  ['btn-open-login-bonus', 'common'],
  ['btn-open-appearance', 'common'],
  ['btn-open-ally-draw-hut', 'play'],
  ['btn-open-cooking', 'play'],
  ['btn-open-festival', 'play'],
  ['btn-open-field', 'play'],
  ['btn-open-fishing-tournament', 'play'],
  ['btn-open-boss-rush', 'play'],
  ['btn-decoration-mode', 'play'],
]) {
  assert.match(source, new RegExp(`buttonId: '${buttonId}', sectionId: '${sectionId}'`));
}
assert.match(source, /sectionId === 'common' \|\| sectionId === 'system'/);

console.log('島メニュー3グループ: 表示順・項目・解放条件の対応を確認しました。');
