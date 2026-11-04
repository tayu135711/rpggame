// 島のキャラの大きさ(2026/11/04): 主人公と「周りのキャラ」の見た目の高さがバラバラにならないか確認する。
// 素の高さはモデルを実測した値(three.jsのBox3)。倍率はconfig.tsの定数をそのまま読む。
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const config = read('js/config.ts');
let passed = 0, failed = 0;
function check(name, ok) { console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}`); ok ? passed++ : failed++; }
const num = (name) => { const m = config.match(new RegExp(`const ${name}\\s*=\\s*([0-9.]+)`)); return m ? parseFloat(m[1]) : NaN; };

console.log('=== 島のキャラの大きさ ===');
const RAW = { player: 1.69, takeo: 2.04, forage: 1.5 };
const player = num('PLAYER_ISLAND_SCALE');
const forage = num('ISLAND_FORAGE_NPC_SCALE');
const takeoUsesPlayer = /const ISLAND_TAKEO_SCALE\s*=\s*PLAYER_ISLAND_SCALE/.test(config);
const hPlayer = RAW.player * player;
const hTakeo = RAW.takeo * (takeoUsesPlayer ? player : num('ISLAND_TAKEO_SCALE'));
const hForage = RAW.forage * forage;

check('倍率の定数がconfig.tsに全部ある', [player, forage, num('ISLAND_RESIDENT_SCALE')].every(Number.isFinite));
check('タケオ・旅のひろい屋は、主人公より少し大きい(1.0〜1.4倍)大人の背', [hTakeo, hForage].every(h => h / hPlayer >= 1.0 && h / hPlayer <= 1.4));
check('主人公の高さは、島の小道具(ベンチ等)に対して小さすぎない(0.5以上)', hPlayer >= 0.5);
check('島の主人公はNPCとの見分けやすさを保って存在感のある高さ(0.8以上)', hPlayer >= 0.8);
check('旅のひろい屋も主人公より小さくならず、大人NPCらしい高さ', hForage >= hPlayer && hForage <= hPlayer * 1.3);

const scene = read('js/island-scene.ts'), disc = read('js/island-discovery.ts'), life = read('js/island-life.ts');
check('タケオはISLAND_TAKEO_SCALEを使う(0.28直書きがない)', /ISLAND_TAKEO_SCALE/.test(scene) && !/takeoNPC\.scale\.set\(0\.28/.test(scene));
check('旅のひろい屋はISLAND_FORAGE_NPC_SCALEで縮尺される', /ISLAND_FORAGE_NPC_SCALE/.test(disc) && /forageVisual\.scale\.set/.test(disc));
check('島の仲間はISLAND_RESIDENT_SCALEを使う', /ISLAND_RESIDENT_SCALE/.test(life));
const party = read('js/party.ts');
check('フィールドの仲間は一律0.65倍ではなくcompanionScaleForを使う', (party.match(/companionScaleFor\(/g) || []).length >= 2 && !/m\.scale\.set\(0\.65, 0\.65, 0\.65\)/.test(party));
check('島の仲間もcompanionScaleForを使う', /companionScaleFor\(model, 'island'\)/.test(life));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
