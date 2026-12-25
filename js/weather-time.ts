/* =========================================================
   天気と時間帯 (2026/12/03 追加 dk: 第15弾「天気と時間帯(大)」)
   ・ゲーム内時計: Asia/Tokyo の時刻から 朝(5-10)・昼(10-18)・夜(18-5) を決める。
     島・迷宮の明るさ・雰囲気が時間帯で変わる。夜は暗くしすぎないよう下限を設け、
     夜はたいまつ・街灯を明るくする。
   ・天気: 日付のハッシュで決める。1日中同じ。
     雨・晴れ・くもり。雨は THREE.Points の雨粒(新しい PointLight は作らない)。
     雨=釣りがしやすい、晴れ=足取りが軽い、くもり=敵に見つかりにくい。
   ・夜だけの内容: 夜の敵(闇属性の敵が出やすくなる)、夜の釣り場(島の桟橋の先に
     月明かりの魚影。レアな魚が出やすくなる)、夜の宝箱(行き止まりに宝箱。
     2026/12/06 の宝箱見直しで金→ふつうに格下げ)、
     ホタル+街灯。
   ・時刻の統一: 島の発見物も Asia/Tokyo に統一(ログインボーナス・海賊と同じ)。
   ・戦闘は対象外。新しい WebGL コンテキストは作らない。セーブ項目は要らない。
--------------------------------------------------------- */

type GameTimeSlot = 'morning' | 'day' | 'evening';
type GameWeather = 'sunny' | 'cloudy' | 'rainy';

// 2026/12/06 変更: 天気・時間帯の常時表示(島画面のピル)は廃止した
// (ユーザー要望「くもりとかの情報いらない」)。表示専用のラベル定数は削除。
// 天気そのものの演出・効果(空の見た目、雨、見つかりやすさ、速度)は残る。

/* Intl のフォーマッタは作り直すと重いので、1つだけ作って使い回す。 */
let jstHourFormatter: Intl.DateTimeFormat | null = null;
let jstDayFormatter: Intl.DateTimeFormat | null = null;
function getJstHourFormatter(): Intl.DateTimeFormat | null {
  if (jstHourFormatter) return jstHourFormatter;
  try { jstHourFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', hour: '2-digit', hour12: false }); }
  catch (_e) { jstHourFormatter = null; }
  return jstHourFormatter;
}
function getJstDayFormatter(): Intl.DateTimeFormat | null {
  if (jstDayFormatter) return jstDayFormatter;
  try { jstDayFormatter = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }); }
  catch (_e) { jstDayFormatter = null; }
  return jstDayFormatter;
}

/** Asia/Tokyo の「今」の時(0-23)。端末の時刻は使わない(ログインボーナス等と同じ)。 */
function getGameJstHour(date?: Date): number {
  const fmt = getJstHourFormatter();
  if (fmt) {
    try {
      const parts = fmt.formatToParts(date || new Date());
      const hourPart = parts.find(p => p.type === 'hour');
      const h = hourPart ? parseInt(hourPart.value, 10) : NaN;
      if (Number.isFinite(h)) return (h === 24) ? 0 : h;
    } catch (_e) { /* フォールバックへ */ }
  }
  return (date || new Date()).getHours();
}
window.getGameJstHour = getGameJstHour;

/** Asia/Tokyo の「今」を分・秒まで含む小数時で返す(雰囲気の補間専用)。
 *  時間帯判定(朝/昼/夜)は整数時のまま変えず、明るさだけが1時間ごとに跳ばないようにする。 */
let jstTimeFormatter: Intl.DateTimeFormat | null = null;
function getGameJstHourFloat(date?: Date): number {
  try {
    if (!jstTimeFormatter) {
      jstTimeFormatter = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
      });
    }
    const parts = jstTimeFormatter.formatToParts(date || new Date());
    const get = (type: string) => {
      const part = parts.find(p => p.type === type);
      return part ? parseInt(part.value, 10) : NaN;
    };
    const h = get('hour'), m = get('minute'), sec = get('second');
    if (Number.isFinite(h) && Number.isFinite(m)) {
      return (h === 24 ? 0 : h) + m / 60 + (Number.isFinite(sec) ? sec / 3600 : 0);
    }
  } catch (_e) { /* フォールバックへ */ }
  const d = date || new Date();
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}
window.getGameJstHourFloat = getGameJstHourFloat;

/** Asia/Tokyo の日付キー 'YYYY-MM-DD'。天気のハッシュと夜宝箱のIDに使う。 */
function getGameDayKey(date?: Date): string {
  const fmt = getJstDayFormatter();
  if (fmt) {
    try { return fmt.format(date || new Date()); } catch (_e) { /* フォールバックへ */ }
  }
  const d = date || new Date();
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
window.getGameDayKey = getGameDayKey;

/** 時間帯: 朝 5-10 / 昼 10-18 / 夜 18-5 (島の発見物と同じ区切り)。 */
function getGameTimeSlot(date?: Date): GameTimeSlot {
  const h = getGameJstHour(date);
  if (h >= 5 && h < 10) return 'morning';
  if (h >= 10 && h < 18) return 'day';
  return 'evening';
}
window.getGameTimeSlot = getGameTimeSlot;

/** 今日の天気を日付のハッシュで決める(1日中同じ。セーブ項目なし)。
 *  日付ハッシュで決める考え方。
 *  雨 20% / くもり 30% / 晴れ 50%。 */
function getTodayWeather(date?: Date): GameWeather {
  const key = getGameDayKey(date);
  let hash = 7;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  const roll = hash % 10;
  if (roll < 2) return 'rainy';
  if (roll < 5) return 'cloudy';
  return 'sunny';
}
window.getTodayWeather = getTodayWeather;

/** 天気による移動速度の倍率(晴れ=少し速い、くもり=少し遅い、雨=遅い)。 */
function getWeatherMoveSpeedMult(weather?: GameWeather): number {
  const w = weather || getTodayWeather();
  if (w === 'sunny') return 1.05;
  if (w === 'cloudy') return 0.95;
  return 0.9;
}
window.getWeatherMoveSpeedMult = getWeatherMoveSpeedMult;

/** 天気による敵の視界の倍率(くもり=見つかりにくい、雨=少し見つかりにくい)。 */
function getWeatherVisionMult(weather?: GameWeather): number {
  const w = weather || getTodayWeather();
  if (w === 'cloudy') return 0.8;
  if (w === 'rainy') return 0.9;
  return 1;
}
window.getWeatherVisionMult = getWeatherVisionMult;

/** レアな魚(ブリ・マグロ)の出やすさの倍率(雨の日は×2、夜は×2。釣りで使う)。 */
function getFishingRareWeightMult(date?: Date): number {
  let mult = 1;
  if (getTodayWeather(date) === 'rainy') mult *= 2;
  if (getGameTimeSlot(date) === 'evening') mult *= 2;
  return mult;
}
window.getFishingRareWeightMult = getFishingRareWeightMult;

/** 夜の深さ(0=昼、1=真夜中)。19-4時は1、8-16時は0、その間はなめらかに変わる。
 * 2026/12/03 修正(第1周QA): 4-8時と16-19時のランプが逆向きだった。
 * 旧: 4時→0・8時→1(朝になるほど暗くなる)／16時→1・19時→0(夕方になるほど明るくなる)。
 * 8時・16時・19時の境目で明るさが跳んでいた。正: 4時→1・8時→0／16時→0・19時→1。 */
function getNightFactor(hour?: number): number {
  const h = (typeof hour === 'number') ? hour : getGameJstHourFloat();
  if (h >= 19 || h < 4) return 1;
  if (h >= 8 && h < 16) return 0;
  if (h >= 4 && h < 8) return 1 - (h - 4) / 4;
  return (h - 16) / 3;
}
window.getNightFactor = getNightFactor;

/** 朝の暖かさ(0-1)。5-9時だけ。朝日で少し暖色に寄せる。 */
function getMorningFactor(hour?: number): number {
  const h = (typeof hour === 'number') ? hour : getGameJstHourFloat();
  if (h >= 5 && h < 7) return (h - 5) / 2;
  if (h >= 7 && h < 9) return 1 - (h - 7) / 2;
  return 0;
}
window.getMorningFactor = getMorningFactor;

/** 16進カラーを t (0-1) で補間する。 */
function lerpColorHex(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 0xff, ag = (a >> 8) & 0xff, ab = a & 0xff;
  const br = (b >> 16) & 0xff, bg = (b >> 8) & 0xff, bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * t), g = Math.round(ag + (bg - ag) * t), bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}
window.lerpColorHex = lerpColorHex;

/* ---------------------------------------------------------
   雰囲気(明るさ・霧・空の色)の計算と適用
--------------------------------------------------------- */

interface AtmosphereBase {
  hemi: number; sun: number;
  hemiSky: number; hemiGround: number; sunColor: number;
  fog: number; fogNear: number; fogFar: number; bg: number;
}
interface AtmosphereTarget extends AtmosphereBase { nightFactor: number; }

/** 時間帯・天気から目標の雰囲気を計算する(純粋関数。テストしやすい形)。
 *  夜は hemi×0.6・sun×0.55 まで暗くするが、下限(hemi 0.4・sun 0.2)を下回らない。
 *  ステージ11のような暗いステージでも、元の値の6割までしか暗くならない。 */
function computeAtmosphereTarget(base: AtmosphereBase, weather: GameWeather, hour: number): AtmosphereTarget {
  const night = getNightFactor(hour);
  const morning = getMorningFactor(hour);
  let hemi = base.hemi, sun = base.sun;
  let hemiSky = base.hemiSky, hemiGround = base.hemiGround, sunColor = base.sunColor;
  let fog = base.fog, fogNear = base.fogNear, fogFar = base.fogFar, bg = base.bg;
  // 夜: 暗くする(ただし下限あり)。空と霧は紺色に寄せる。
  // 2026/12/14 実機指摘「背景が夕方で暗くて見えない」: 夕方〜夜の
  // 暗くし方を弱め、キャラと地形が読める明るさを残す(夕方の色味は維持)。
  hemi *= 1 - 0.32 * night;
  sun *= 1 - 0.36 * night;
  hemiSky = lerpColorHex(hemiSky, 0x2a3550, night * 0.7);
  hemiGround = lerpColorHex(hemiGround, 0x1a1626, night * 0.7);
  sunColor = lerpColorHex(sunColor, 0x8fa8d8, night * 0.7);
  fog = lerpColorHex(fog, 0x1a2038, night * 0.7);
  bg = lerpColorHex(bg, 0x141a2e, night * 0.7);
  fogNear *= 1 - 0.3 * night;
  fogFar *= 1 - 0.2 * night;
  // 朝: 少し暖色に寄せる。
  sunColor = lerpColorHex(sunColor, 0xffd9a0, morning * 0.6);
  hemiSky = lerpColorHex(hemiSky, 0xffe3b3, morning * 0.3);
  // 雨: さらに暗く、霧を濃く。くもり: 少し暗く。
  if (weather === 'rainy') {
    hemi *= 0.85; sun *= 0.7;
    fog = lerpColorHex(fog, 0x6a7a8a, 0.5);
    bg = lerpColorHex(bg, 0x5a6a7a, 0.4);
    fogNear *= 0.85; fogFar *= 0.9;
  } else if (weather === 'cloudy') {
    hemi *= 0.9; sun *= 0.75;
  }
  // 明るさの下限(暗くしすぎない)。
  hemi = Math.max(hemi, 0.52);
  sun = Math.max(sun, 0.3);
  return { hemi, sun, hemiSky, hemiGround, sunColor, fog, fogNear, fogFar, bg, nightFactor: night };
}
window.computeAtmosphereTarget = computeAtmosphereTarget;

/** シーン内の PointLight を夜だけ明るくする(たいまつ・ランタン・街灯の光)。
 *  消えている明かり(今の強さが0)は起こさない。元の強さは userData に一度だけ記録する
 *  (ステージ12の松明パズルのように、後から点いたり消えたりする明かりにも対応する)。 */
function applyNightLightBoost(scene: any, nightFactor: number): void {
  if (!scene || typeof scene.traverse !== 'function') return;
  const boost = 1 + 0.35 * nightFactor;
  scene.traverse((obj: any) => {
    if (!obj || !obj.isPointLight) return;
    if (obj.intensity <= 0) return; // 消えている明かりは起こさない
    // 2026/12/15 修正(夜間点検): 松明・回復スポットのように毎フレーム
    // ちらつきで光量を決める明かりは、そちらが夜間ブーストも掛ける。
    // ここで上書きすると設計値とブーストが毎フレーム競合するため触らない。
    if (obj.userData && obj.userData._flickerManaged) return;
    if (typeof obj.userData._weatherBaseIntensity !== 'number' || obj.userData._weatherBaseIntensity <= 0) {
      obj.userData._weatherBaseIntensity = obj.intensity;
    }
    obj.intensity = obj.userData._weatherBaseIntensity * boost;
  });
}
window.applyNightLightBoost = applyNightLightBoost;

/* ---- フィールド(迷宮・村) ---- */

let fieldAtmosphereBase: AtmosphereBase | null = null;
let fieldAtmosphereBaseGeneration: number | null = null;
let lastFieldAtmosphereKey = '';
// 2026/12/25 修正(周BD・昼夜境界): 直前に適用した目標値を控える。場面切替で
// 「元」を取り直すとき、ステージ設定が触らなかった項目(光の色・太陽光の強さ等)は
// 前の場面の夜色・減光がそのまま残っているため、それを新しい「元」にすると
// 昼になっても夜色・減光が戻らなかった(実測: 夜の次フロアで昼でも太陽光
// 0.352・空色0x6a7285のまま)。現在値が直前の適用値と一致する項目は、
// ステージ設定が置き直していないとみなして前の「元」を引き継ぐ。
let lastFieldAppliedTarget: AtmosphereTarget | null = null;
let fieldWasIndoor = false;

/** 今のフィールドシーンの雰囲気を「元」として記録する。 */
function captureFieldAtmosphereBase(): AtmosphereBase {
  const scene = (typeof window.scene !== 'undefined') ? window.scene : null;
  const hemi = (typeof window.hemi !== 'undefined' && window.hemi) ? window.hemi : null;
  const sun = (typeof window.sun !== 'undefined' && window.sun) ? window.sun : null;
  const captured: AtmosphereBase = {
    hemi: hemi ? hemi.intensity : 0.67,
    sun: sun ? sun.intensity : 0.55,
    hemiSky: (hemi && hemi.color) ? hemi.color.getHex() : 0xffffff,
    hemiGround: (hemi && hemi.groundColor) ? hemi.groundColor.getHex() : 0x556b2f,
    sunColor: (sun && sun.color) ? sun.color.getHex() : 0xfff6e0,
    fog: (scene && scene.fog) ? scene.fog.color.getHex() : 0x8fd0e8,
    fogNear: (scene && scene.fog) ? scene.fog.near : 30,
    fogFar: (scene && scene.fog) ? scene.fog.far : 70,
    bg: (scene && scene.background && typeof scene.background.getHex === 'function') ? scene.background.getHex() : 0x8fd0e8,
  };
  const prevBase = fieldAtmosphereBase;
  const applied = lastFieldAppliedTarget;
  if (prevBase && applied) {
    (Object.keys(captured) as Array<keyof AtmosphereBase>).forEach((k) => {
      if (Math.abs(captured[k] - applied[k]) < 1e-6) captured[k] = prevBase[k];
    });
  }
  return captured;
}

/** 記録した「元」を取り直させる(resetFieldAtmosphere() が雰囲気を初期値に戻したときに呼ぶ)。
 *  前の「元」自体は、取り直し時の夜色引き継ぎ防止(captureFieldAtmosphereBase)の
 *  参照として残す。世代を空にすることで次の適用で必ず取り直す。 */
function invalidateFieldAtmosphereBase(): void {
  fieldAtmosphereBaseGeneration = null;
  lastFieldAtmosphereKey = '';
}
window.invalidateFieldAtmosphereBase = invalidateFieldAtmosphereBase;

/** フィールド(迷宮・村)の雰囲気を時間帯・天気に合わせる。
 *  ステージごとの雰囲気上書き(ステージ10・11など)は「元」として取り込むため、
 *  シーンが切り替わったタイミング(mazeSceneGeneration の変化)で元を取り直す。 */
function applyFieldAtmosphere(): void {
  const scene = (typeof window.scene !== 'undefined') ? window.scene : null;
  if (!scene) return;
  // 2026/12/03 追加(第3周QA・R3-1): 村の家の中では適用しない。vtSetIndoor() が一度だけ
  // 設定する室内の暗い背景・光を、時間帯・天気の雰囲気で上書きしてしまうため。
  // ここで return すると「元」の取り直しもしないので、屋外の雰囲気を元にしたまま保てる。
  // 外へ出ると vtSetIndoor(false) でフラグが落ち、次回の適用からまた反映される。
  // 2026/12/25 修正(周BD): 外へ出た直後は vtLook(昼の空)が置かれているのに、
  // 分単位のキーで適用を省くと夜でも最大1分昼の空のままだった。屋内から
  // 出た最初の適用ではキーを捨ててすぐ時間帯へ合わせ直す。
  if (typeof window !== 'undefined' && (window as any).vtIndoor) { fieldWasIndoor = true; return; }
  if (fieldWasIndoor) { fieldWasIndoor = false; lastFieldAtmosphereKey = ''; }
  const generation = (typeof mazeSceneGeneration === 'number') ? mazeSceneGeneration : null;
  if (fieldAtmosphereBase === null || generation !== fieldAtmosphereBaseGeneration) {
    fieldAtmosphereBase = captureFieldAtmosphereBase();
    fieldAtmosphereBaseGeneration = generation;
  }
  const hour = getGameJstHourFloat();
  const weather = getTodayWeather();
  const key = `${Math.floor(hour * 60)}:${weather}:${generation}`; // 分単位で少しずつ寄せる
  if (key === lastFieldAtmosphereKey) return;
  lastFieldAtmosphereKey = key;
  const target = computeAtmosphereTarget(fieldAtmosphereBase, weather, hour);
  const hemi = (typeof window.hemi !== 'undefined' && window.hemi) ? window.hemi : null;
  const sun = (typeof window.sun !== 'undefined' && window.sun) ? window.sun : null;
  if (hemi) { hemi.intensity = target.hemi; if (hemi.color) hemi.color.setHex(target.hemiSky); if (hemi.groundColor) hemi.groundColor.setHex(target.hemiGround); }
  if (sun) { sun.intensity = target.sun; if (sun.color) sun.color.setHex(target.sunColor); }
  if (scene.fog) { scene.fog.color.setHex(target.fog); scene.fog.near = target.fogNear; scene.fog.far = target.fogFar; }
  if (scene.background && typeof scene.background.setHex === 'function') scene.background.setHex(target.bg);
  lastFieldAppliedTarget = target;
  applyNightLightBoost(scene, target.nightFactor);
}
window.applyFieldAtmosphere = applyFieldAtmosphere;

/* ---- 島 ---- */

let islandAtmosphereBase: AtmosphereBase | null = null;
let lastIslandAtmosphereKey = '';

/** タイトル画面のキービジュアル表示中か(main.ts の titleScreenOpen)。
 *  タイトルでは実時刻が夜でも島を明るい昼の姿で見せるため、雰囲気の計算だけ
 *  昼・晴れに寄せる。夜の敵・釣り等のゲーム側の判定は実時刻のまま変えない。 */
function isTitlePreviewActive(): boolean {
  return typeof titleScreenOpen !== 'undefined' && !!titleScreenOpen;
}
window.isTitlePreviewActive = isTitlePreviewActive;

/** 島の雰囲気を時間帯・天気に合わせる。オープニングカットシーン中は触らない
 *  (カットシーンが STORM→CLEAR の光を補間しているため。終わった後の更新で反映される)。
 *  タイトル画面表示中は、夜でもキービジュアルが暗くならないよう昼・晴れで計算する。 */
function applyIslandAtmosphere(): void {
  if (typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying) return;
  const scene = (typeof islandScene !== 'undefined') ? islandScene : null;
  if (!scene) return;
  if (islandAtmosphereBase === null) {
    const hemi = (typeof islandHemi !== 'undefined' && islandHemi) ? islandHemi : null;
    const sun = (typeof islandSun !== 'undefined' && islandSun) ? islandSun : null;
    islandAtmosphereBase = {
      hemi: hemi ? hemi.intensity : 0.67,
      sun: sun ? sun.intensity : 0.55,
      hemiSky: (hemi && hemi.color) ? hemi.color.getHex() : 0xffe3b3,
      hemiGround: (hemi && hemi.groundColor) ? hemi.groundColor.getHex() : 0x9a7a5a,
      sunColor: (sun && sun.color) ? sun.color.getHex() : 0xffd9a0,
      fog: (scene.fog) ? scene.fog.color.getHex() : 0xa8d8e8,
      fogNear: (scene.fog) ? scene.fog.near : 45,
      fogFar: (scene.fog) ? scene.fog.far : 120,
      bg: (scene.background && typeof scene.background.getHex === 'function') ? scene.background.getHex() : 0x87b5d6,
    };
  }
  const titlePreview = isTitlePreviewActive();
  const hour = titlePreview ? 12 : getGameJstHourFloat();
  const weather = titlePreview ? 'sunny' : getTodayWeather();
  const key = `${titlePreview ? 'title:' : ''}${Math.floor(hour * 60)}:${weather}`; // 分単位で少しずつ寄せる
  if (key === lastIslandAtmosphereKey) return;
  lastIslandAtmosphereKey = key;
  const target = computeAtmosphereTarget(islandAtmosphereBase, weather, hour);
  const hemi = (typeof islandHemi !== 'undefined' && islandHemi) ? islandHemi : null;
  const sun = (typeof islandSun !== 'undefined' && islandSun) ? islandSun : null;
  if (hemi) { hemi.intensity = target.hemi; if (hemi.color) hemi.color.setHex(target.hemiSky); if (hemi.groundColor) hemi.groundColor.setHex(target.hemiGround); }
  if (sun) { sun.intensity = target.sun; if (sun.color) sun.color.setHex(target.sunColor); }
  if (scene.fog) { scene.fog.color.setHex(target.fog); scene.fog.near = target.fogNear; scene.fog.far = target.fogFar; }
  if (scene.background && typeof scene.background.setHex === 'function') scene.background.setHex(target.bg);
  updateIslandStreetlights(target.nightFactor);
  applyNightLightBoost(scene, target.nightFactor);
}
window.applyIslandAtmosphere = applyIslandAtmosphere;

/* ---------------------------------------------------------
   雨(THREE.Points。1つの Points につき1シーン分。新しい PointLight は作らない)
--------------------------------------------------------- */

const RAIN_DROP_COUNT = 500;
const RAIN_AREA = 34;   // 雨の範囲(カメラのまわり)
const RAIN_HEIGHT = 16;
const RAIN_FALL_SPEED = 14;
const RAIN_DRIFT_X = -2.5;

let fieldRain: any = null;
let islandRain: any = null;
let rainDesiredVisible = false; // 天気としての雨の表示希望(屋内ではフィールドだけ隠す)
// 2026/12/16 修正(モーション点検ループ30): 雨の開始・終了が濃さ0.55の
// 二値出現・消失だった。濃さだけ短く寄せる(天気・移動速度等の判定は
// 従来どおり即時。屋内に入ったときは家の中で降って見えないよう即時)。
const RAIN_FADE_SEC = 0.8;
const RAIN_OPACITY = 0.55;
let fieldRainFade01 = 0;
let islandRainFade01 = 0;
function rainFadeOpacity01(fade01: number): number {
  const c = Math.max(0, Math.min(1, fade01));
  return RAIN_OPACITY * (c * c * (3 - 2 * c));
}
function rainFadeStep01(cur: number, target: number, dt: number): number {
  const step = Math.max(0, Math.min(dt || 0, 0.1)) / RAIN_FADE_SEC;
  return target > cur ? Math.min(target, cur + step) : Math.max(target, cur - step);
}

function createRainPoints(): any {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(RAIN_DROP_COUNT * 3);
  for (let i = 0; i < RAIN_DROP_COUNT; i++) {
    positions[i * 3] = (Math.random() - 0.5) * RAIN_AREA;
    positions[i * 3 + 1] = Math.random() * RAIN_HEIGHT;
    positions[i * 3 + 2] = (Math.random() - 0.5) * RAIN_AREA;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0xaaccee, size: 0.14, transparent: true, opacity: 0, depthWrite: false });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return points;
}

/** 雨の表示・非表示を切り替える(雨の日だけ表示する)。 */
function setRainVisible(visible: boolean): void {
  rainDesiredVisible = visible;
  const fieldScene = (typeof window.scene !== 'undefined') ? window.scene : null;
  const islandSceneObj = (typeof islandScene !== 'undefined') ? islandScene : null;
  if (visible && fieldScene && !fieldRain) { fieldRain = createRainPoints(); fieldScene.add(fieldRain); }
  if (visible && islandSceneObj && !islandRain) { islandRain = createRainPoints(); islandSceneObj.add(islandRain); }
  // 2026/12/15 修正(夜間点検): 村の家の中ではフィールドの雨を止める(島の雨はそのまま)。
  const indoor = typeof window !== 'undefined' && !!(window as any).vtIndoor;
  if (indoor) fieldRainFade01 = 0;
  // 消える側は濃さが残っている間だけ表示を残し、updateRainFade で畳む。
  if (fieldRain) {
    fieldRain.visible = (visible && !indoor) || fieldRainFade01 > 0;
    if (fieldRain.material) fieldRain.material.opacity = rainFadeOpacity01(fieldRainFade01);
  }
  if (islandRain) {
    islandRain.visible = visible || islandRainFade01 > 0;
    if (islandRain.material) islandRain.material.opacity = rainFadeOpacity01(islandRainFade01);
  }
}
/** 雨の濃さを毎フレーム寄せる(updateWeatherTime から。縦持ち中は呼ばれない) */
function updateRainFade(dt: number): void {
  const indoor = typeof window !== 'undefined' && !!(window as any).vtIndoor;
  if (indoor) fieldRainFade01 = 0;
  else fieldRainFade01 = rainFadeStep01(fieldRainFade01, rainDesiredVisible ? 1 : 0, dt);
  islandRainFade01 = rainFadeStep01(islandRainFade01, rainDesiredVisible ? 1 : 0, dt);
  if (fieldRain) {
    fieldRain.visible = fieldRainFade01 > 0.001;
    if (fieldRain.material) fieldRain.material.opacity = rainFadeOpacity01(fieldRainFade01);
  }
  if (islandRain) {
    islandRain.visible = islandRainFade01 > 0.001;
    if (islandRain.material) islandRain.material.opacity = rainFadeOpacity01(islandRainFade01);
  }
}
window.updateRainFade = updateRainFade;
window.setRainVisible = setRainVisible;

/**
 * 雨粒の座標をカメラ中心の範囲へ剰余で包み込む(純粋関数)。
 * 2026/12/16 修正(モーション点検ループ54): 以前は範囲外なら1回だけ
 * ±RAIN_AREA していたため、ワープ等でカメラが51(=AREA+half)より
 * 大きく跳ぶと雨粒が範囲外に残り、落下して再配置されるまで
 * (最大約1.1秒)カメラ周りの雨が欠けていた。落下速度・範囲・個数は不変。
 */
function rainWrapAroundCamera(value: number, center: number, area: number): number {
  const half = area / 2;
  return center - half + (((value - (center - half)) % area) + area) % area;
}
window.rainWrapAroundCamera = rainWrapAroundCamera;

/** 雨粒を落とす(毎フレーム)。カメラのまわりに留まるよう包み込む。 */
function updateRainPoints(points: any, camera: any, dt: number): void {
  if (!points || !camera) return;
  const attr = points.geometry.getAttribute('position');
  const arr = attr.array as Float32Array;
  const cx = camera.position.x, cz = camera.position.z;
  const fall = RAIN_FALL_SPEED * dt;
  const drift = RAIN_DRIFT_X * dt;
  for (let i = 0; i < RAIN_DROP_COUNT; i++) {
    let y = (arr[i * 3 + 1] ?? 0) - fall;
    let x = (arr[i * 3] ?? 0) + drift;
    let z = arr[i * 3 + 2] ?? 0;
    if (y < 0) {
      // 下まで落ちたら上に戻す(dtが大きくても1回で正しく戻るよう剰余で包み込む)。
      y = RAIN_HEIGHT + (y % RAIN_HEIGHT);
      x = cx + (Math.random() - 0.5) * RAIN_AREA;
      z = cz + (Math.random() - 0.5) * RAIN_AREA;
    }
    x = rainWrapAroundCamera(x, cx, RAIN_AREA);
    z = rainWrapAroundCamera(z, cz, RAIN_AREA);
    arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z;
  }
  attr.needsUpdate = true;
}

/* ---------------------------------------------------------
   夜の街灯・ホタル・夜の釣り場(島)
--------------------------------------------------------- */

/* 2026/12/08 撤去: ここで広場の四隅に街灯を4本立てていたが、island-scene.ts の
   広場の街灯(±3.8)とほぼ同じ位置に重なって8本に見えていた(実機指摘)。
   街灯は island-scene.ts 側の2本に一本化し、こちらは何もしない。
   呼び出し側(island-stage.ts)と夜の明るさ更新は残しても害がない形にしておく。 */
let islandStreetlightGlows: any[] = [];
let islandStreetlightsMounted = false;

/** 旧・夜の街灯の配置。街灯は island-scene.ts 側に一本化したため何もしない。 */
function mountIslandStreetlights(): void {
  islandStreetlightsMounted = true;
}
window.mountIslandStreetlights = mountIslandStreetlights;

/** 夜は街灯の玉を明るく、昼は消えた色にする。 */
function updateIslandStreetlights(nightFactor: number): void {
  islandStreetlightGlows.forEach((mat: any) => {
    if (!mat || !mat.color) return;
    mat.color.setHex(lerpColorHex(0x8a7a5a, 0xffe9a0, Math.max(0, Math.min(1, nightFactor)))); // 二値で跳ばない
  });
}
window.updateIslandStreetlights = updateIslandStreetlights;

/**
 * 夜の出し入れ包絡 (2026/12/16 追加・モーション点検ループ42)。
 * ホタルと夜の釣り場マーカーの濃さが nightFactor に線形で、
 * 表示切替(0.05)で濃さ0.09が二値出現し、満ち切る0.5で速度が
 * 急に0になっていた。両端で速度0の包絡にする
 * (nightFactor 0.5以上・中間0.25の濃さと表示条件は不変)。
 */
function nightFade01(nightFactor: number): number {
  const k = Math.max(0, Math.min(1, nightFactor / 0.5));
  return k * k * (3 - 2 * k);
}

/* ---- ホタル ---- */

const FIREFLY_COUNT = 24;
let islandFireflies: any = null;
let islandFirefliesBase: Float32Array | null = null;
let islandFirefliesPhase: Float32Array | null = null;

/** 島の噴水のまわりにホタルを置く(初回だけ。泉の浮く光の粒と同じ作り)。 */
function mountIslandFireflies(): void {
  if (islandFireflies) return;
  const scene = (typeof islandScene !== 'undefined') ? islandScene : null;
  if (!scene || typeof THREE === 'undefined') return;
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(FIREFLY_COUNT * 3);
  const base = new Float32Array(FIREFLY_COUNT * 3);
  const phase = new Float32Array(FIREFLY_COUNT);
  for (let i = 0; i < FIREFLY_COUNT; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 2.5 + Math.random() * 5; // 噴水のまわり
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = 0.4 + Math.random() * 1.4;
    positions[i * 3] = x; positions[i * 3 + 1] = y; positions[i * 3 + 2] = z;
    base[i * 3] = x; base[i * 3 + 1] = y; base[i * 3 + 2] = z;
    phase[i] = Math.random() * Math.PI * 2;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0xd8ff9a, size: 0.18, transparent: true, opacity: 0.9, depthWrite: false });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.visible = false;
  scene.add(points);
  islandFireflies = points;
  islandFirefliesBase = base;
  islandFirefliesPhase = phase;
}
window.mountIslandFireflies = mountIslandFireflies;

let fireflyTime = 0;
function updateFireflies(dt: number, nightFactor: number): void {
  if (!islandFireflies || !islandFirefliesBase || !islandFirefliesPhase) return;
  islandFireflies.visible = nightFactor > 0.05;
  if (!islandFireflies.visible) return;
  fireflyTime += dt;
  const attr = islandFireflies.geometry.getAttribute('position');
  const arr = attr.array as Float32Array;
  const base = islandFirefliesBase;
  const phase = islandFirefliesPhase;
  for (let i = 0; i < FIREFLY_COUNT; i++) {
    arr[i * 3] = (base[i * 3] ?? 0) + Math.sin(fireflyTime * 0.6 + (phase[i] ?? 0)) * 0.5;
    arr[i * 3 + 1] = (base[i * 3 + 1] ?? 0) + Math.sin(fireflyTime * 1.1 + (phase[i] ?? 0) * 2) * 0.3;
    arr[i * 3 + 2] = (base[i * 3 + 2] ?? 0) + Math.cos(fireflyTime * 0.5 + (phase[i] ?? 0)) * 0.5;
  }
  attr.needsUpdate = true;
  (islandFireflies.material as any).opacity = (0.55 + 0.35 * Math.sin(fireflyTime * 2)) * nightFade01(nightFactor); // 出現・消失をなめらかに(loop42包絡)
}

/* ---- 夜の釣り場 ---- */

let nightFishingSpotMarker: any = null;
let nightFishingSpotMounted = false;

/** 夜だけの釣り場(島の桟橋の先に浮かぶ月明かりの魚影マーカー)。
 *  夜に島の桟橋で釣ると、レアな魚(ブリ・マグロ)が出やすくなる。 */
function mountNightFishingSpot(): void {
  if (nightFishingSpotMounted) return;
  const scene = (typeof islandScene !== 'undefined') ? islandScene : null;
  if (!scene || typeof THREE === 'undefined') return;
  nightFishingSpotMounted = true;
  const dockEnd = (typeof FISHING_DOCK_END !== 'undefined' && FISHING_DOCK_END) ? FISHING_DOCK_END : { x: -13.5, z: 12.0 };
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x7dd7ff, transparent: true, opacity: 0.9 })
  );
  marker.position.set(dockEnd.x, 0.7, dockEnd.z);
  marker.visible = false;
  scene.add(marker);
  nightFishingSpotMarker = marker;
}
window.mountNightFishingSpot = mountNightFishingSpot;

let nightSpotTime = 0;
function updateNightFishingSpot(dt: number, nightFactor: number): void {
  if (!nightFishingSpotMarker) return;
  nightFishingSpotMarker.visible = nightFactor > 0.05;
  if (!nightFishingSpotMarker.visible) return;
  if (nightFishingSpotMarker.material) {
    nightFishingSpotMarker.material.opacity = 0.9 * nightFade01(nightFactor); // 出現・消失をなめらかに(loop42包絡)
  }
  nightSpotTime += dt;
  nightFishingSpotMarker.position.y = 0.7 + Math.sin(nightSpotTime * 1.4) * 0.15;
  const s = 1 + Math.sin(nightSpotTime * 2.2) * 0.15;
  nightFishingSpotMarker.scale.set(s, s, s);
}

/* ---------------------------------------------------------
   毎フレームの更新(main.ts の animate() から呼ぶ)
--------------------------------------------------------- */

let lastWeatherTimeCheckMs = 0;
let lastWeatherTimeKey = '';

function getRainCamera(isIsland: boolean): any {
  if (typeof window === 'undefined') return null;
  if (isIsland && (window as any).islandCamera) return (window as any).islandCamera;
  if ((window as any).camera) return (window as any).camera;
  return null;
}

/** 毎フレーム main.ts の animate() から呼ぶ。
 *  雰囲気の適用はキーが変わったときだけ(1時間に1回程度+1秒ごとの再確認)。
 *  雨・ホタルの動きは毎フレーム。 */
function updateWeatherTime(dt: number): void {
  const now = (typeof performance !== 'undefined') ? performance.now() : 0;
  const titlePreview = isTitlePreviewActive();
  const key = `${Math.floor(getGameJstHourFloat() * 60)}:${getTodayWeather()}:${titlePreview ? 'title' : 'game'}`; // 分単位で雰囲気を寄せる
  if (key !== lastWeatherTimeKey || now - lastWeatherTimeCheckMs >= 1000) {
    lastWeatherTimeCheckMs = now;
    lastWeatherTimeKey = key;
    applyFieldAtmosphere();
    applyIslandAtmosphere();
    // タイトルのキービジュアルには雨を降らせない(明るい昼の島を見せる)
    setRainVisible(!titlePreview && getTodayWeather() === 'rainy');
  }
  // 屋内・屋外の切り替えは次の天気再確認(最大1秒)を待たず毎フレーム反映する
  // (屋内は即時消し、天気の切り替わりは濃さの包絡で出し入れする)
  updateRainFade(dt);
  // 雨の動き(毎フレーム)
  if (fieldRain && fieldRain.visible) updateRainPoints(fieldRain, getRainCamera(false), dt);
  if (islandRain && islandRain.visible) updateRainPoints(islandRain, getRainCamera(true), dt);
  // ホタル・夜の釣り場(毎フレーム)。タイトルでは昼扱いで消す。
  const night = titlePreview ? 0 : getNightFactor();
  updateFireflies(dt, night);
  updateNightFishingSpot(dt, night);
}
window.updateWeatherTime = updateWeatherTime;
