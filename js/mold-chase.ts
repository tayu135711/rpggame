/* =========================================================
   mold-chase.ts — 「ベタベタ菌王の逃走」追跡パート
   2026/12/02 新規追加

   ・旧ステージ16連戦で、ベタベタ菌王(1/3)を倒したあと、ぷくぷく菌王(2/3)が出る前に1回だけ遊ぶ横スクロールだった。
     菌王は、カビをばらまいて力をためるために逃げる。プレイヤーはそれを追いかける。
   ・ゴールは表示しない。MOLD_CHASE_SECONDS 秒たつと自動で終わる(失敗・ゲームオーバーはなし)。
   ・新鮮な食べ物を取る → ダッシュ + 終わったあとにパーティのHPが少し回復
   ・カビ(菌王がばらまく)に当たる → 減速 + 画面にカビがにじむ。当たった回数ぶん、ぷくぷく菌王が強くなる。
   ・2026/12/04(eb): ステージ17の最終戦が「1体の3形態変化」になったため、戦闘の合間に
     追跡を挟む呼び出しは無くなった。モジュール自体は残してある(再利用の余地のため)。
   ・調整は下の MOLD_CHASE_* の数字だけでできる。
========================================================= */

/** 追跡パートの長さ(秒) */
const MOLD_CHASE_SECONDS = 40;
/** ボス強化に数えるカビ被弾の上限回数 */
const MOLD_CHASE_MAX_HITS = 12;
/** カビ1回あたりの、ぷくぷく菌王のHP増加(0.04 = +4%) */
const MOLD_CHASE_HP_PER_HIT = 0.04;
/** カビ1回あたりの、ぷくぷく菌王の攻撃力増加(0.025 = +2.5%) */
const MOLD_CHASE_ATK_PER_HIT = 0.025;
/** 新鮮な食べ物1個あたりの、パーティHP回復割合(最大HPに対する割合) */
const MOLD_CHASE_HEAL_PER_FRESH = 0.03;
/** 回復割合の上限 */
const MOLD_CHASE_HEAL_MAX = 0.3;
const MOLD_CHASE_FRESH_ICONS: string[] = ['🍎', '🥦', '🍙', '🐟', '🥕', '🍞', '🍊'];

interface MoldChaseResult { hits: number; fresh: number; }
interface MoldChaseBoost { hpMult: number; atkMult: number; }

/** カビに当たった回数から、次のボスの強化倍率を出す(上限つき) */
function moldChaseBossBoost(hits: number): MoldChaseBoost {
  const h = Math.max(0, Math.min(MOLD_CHASE_MAX_HITS, Math.floor(hits) || 0));
  return { hpMult: 1 + h * MOLD_CHASE_HP_PER_HIT, atkMult: 1 + h * MOLD_CHASE_ATK_PER_HIT };
}

/** 取った新鮮な食べ物の数から、パーティHPの回復割合を出す(上限つき) */
function moldChaseHealRatio(fresh: number): number {
  const f = Math.max(0, Math.floor(fresh) || 0);
  return Math.min(MOLD_CHASE_HEAL_MAX, f * MOLD_CHASE_HEAL_PER_FRESH);
}

let moldChaseActive = false;

interface MoldChaseItem {
  k: 'f' | 'm';
  x: number; y: number; r: number;
  ph: number; rot: number; vy: number; icon: string;
}
interface MoldChasePart { x: number; y: number; vx: number; vy: number; l: number; hue: number; }
interface MoldChaseStreak { x: number; y: number; len: number; sp: number; a: number; }

/**
 * 追跡パートを遊ばせる。終わったら onDone({hits, fresh}) が1回だけ呼ばれる。
 * 遊んでいる間は全画面のオーバーレイが入力を受け取り、後ろの画面のキー入力は止める。
 */
function runMoldChase(onDone: (r: MoldChaseResult) => void): void {
  if (moldChaseActive) return;
  moldChaseActive = true;

  const ov = document.createElement('div');
  ov.id = 'mold-chase-overlay';
  ov.style.cssText = 'position:fixed;inset:0;z-index:9000;background:#05030d;touch-action:none;opacity:0;transition:opacity .35s;user-select:none;-webkit-user-select:none;';
  const cv = document.createElement('canvas');
  cv.style.cssText = 'width:100%;height:100%;display:block;';
  ov.appendChild(cv);
  document.body.appendChild(ov);
  requestAnimationFrame(() => { ov.style.opacity = '1'; });
  const g = cv.getContext('2d') as CanvasRenderingContext2D;

  let W = 0, H = 0, S = 1;
  const fit = (): void => {
    const d = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    S = Math.max(0.6, Math.min(W, H) / 360);
    cv.width = W * d; cv.height = H * d;
    g.setTransform(d, 0, 0, d, 0, 0);
  };
  fit();
  window.addEventListener('resize', fit);

  const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
  const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

  const P = { x: W * 0.25, y: H * 0.5, r: 13 * S };
  let tx = P.x, ty = P.y;
  let t = 0, hits = 0, fresh = 0;
  let inv = 0, slow = 0, dash = 0, shake = 0, flash = 0, flashColor = '#fff';
  let spawnT = 0.6, waveT = 7, trailT = 0, scroll = 0, curSpd = 0, endAt = -1;
  let done = false, raf = 0, last = performance.now();
  const items: MoldChaseItem[] = [];
  const parts: MoldChasePart[] = [];
  const streaks: MoldChaseStreak[] = [];
  for (let i = 0; i < 46; i++) streaks.push({ x: rnd(0, W), y: rnd(0, H), len: rnd(20, 90), sp: rnd(0.4, 1.6), a: rnd(0.15, 0.5) });
  const keys: Record<string, boolean> = {};
  let ptr: { x: number; y: number } | null = null;

  const onDown = (e: PointerEvent): void => { ptr = { x: e.clientX, y: e.clientY }; e.preventDefault(); };
  const onMove = (e: PointerEvent): void => {
    if (!ptr) return;
    tx += (e.clientX - ptr.x) * 1.7; ty += (e.clientY - ptr.y) * 1.7;
    ptr.x = e.clientX; ptr.y = e.clientY;
  };
  const onUp = (): void => { ptr = null; };
  const onKey = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].indexOf(k) >= 0) keys[k] = e.type === 'keydown';
    if (k.indexOf('arrow') === 0 || k === ' ') e.preventDefault();
    e.stopImmediatePropagation(); // 後ろの画面(探索)のキー操作を止める
  };
  // 2026/12/26修正(周BR): 画面を離れている間にキー/指を離すと
  // keyup/pointerupを取りこぼし、戻ったあとも動き続けていた。
  const onAway = (): void => {
    for (const k of Object.keys(keys)) keys[k] = false;
    ptr = null;
  };
  const onVisibility = (): void => { if (document.visibilityState === 'hidden') onAway(); };
  ov.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  window.addEventListener('blur', onAway);
  document.addEventListener('visibilitychange', onVisibility);

  const sfxBeep = (f: number, d: number, type: string, gain: number): void => {
    if (typeof beep === 'function') beep(f, d, type as any, gain);
  };
  const burst = (x: number, y: number, hue: number, n: number): void => {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, 6.283), s = rnd(60, 220) * S;
      parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: rnd(0.35, 0.8), hue });
    }
  };
  const bossX = (): number => W - 70 * S;
  const bossY = (): number => H * 0.5 + Math.sin(t * 1.3) * H * 0.3;
  const addFresh = (): void => {
    items.push({ k: 'f', x: W + 40 * S, y: rnd(H * 0.12, H * 0.88), r: 14 * S, ph: rnd(0, 6.28), rot: 0, vy: 0, icon: MOLD_CHASE_FRESH_ICONS[Math.floor(Math.random() * MOLD_CHASE_FRESH_ICONS.length)]! });
  };
  const addMold = (x: number, y: number): void => {
    items.push({ k: 'm', x, y, r: rnd(14, 20) * S, ph: rnd(0, 6.28), rot: rnd(0, 6.28), vy: rnd(-20, 20) * S, icon: '' });
  };
  const addWave = (): void => {
    const rows = 6, gap = Math.floor(rnd(0, rows));
    for (let i = 0; i < rows; i++) if (i !== gap) addMold(W + 40 * S, H * (0.12 + 0.76 * i / (rows - 1)));
  };

  const finish = (): void => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', fit);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKey, true);
    window.removeEventListener('blur', onAway);
    document.removeEventListener('visibilitychange', onVisibility);
    ov.style.opacity = '0';
    window.setTimeout(() => {
      ov.remove();
      moldChaseActive = false;
      try { onDone({ hits, fresh }); } catch (err) { console.error('[mold-chase] onDone', err); }
    }, 380);
  };

  const step = (dt: number): void => {
    t += dt;
    const kx = ((keys['arrowright'] || keys['d']) ? 1 : 0) - ((keys['arrowleft'] || keys['a']) ? 1 : 0);
    const ky = ((keys['arrowdown'] || keys['s']) ? 1 : 0) - ((keys['arrowup'] || keys['w']) ? 1 : 0);
    tx += kx * 320 * S * dt; ty += ky * 320 * S * dt;
    tx = clamp(tx, W * 0.1, W * 0.5); ty = clamp(ty, H * 0.1, H * 0.9);
    P.x += (tx - P.x) * Math.min(1, dt * 14); P.y += (ty - P.y) * Math.min(1, dt * 14);
    inv = Math.max(0, inv - dt); slow = Math.max(0, slow - dt); dash = Math.max(0, dash - dt);
    shake = Math.max(0, shake - dt * 2.5); flash = Math.max(0, flash - dt * 2.2);

    const prog = Math.min(1, t / MOLD_CHASE_SECONDS);
    curSpd = (330 + prog * 170) * S * (slow > 0 ? 0.5 : 1) * (dash > 0 ? 1.8 : 1);
    scroll += curSpd * dt;

    if (t < MOLD_CHASE_SECONDS - 3) {
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = Math.max(0.28, 0.75 - prog * 0.4);
        if (Math.random() < 0.55 - prog * 0.12) addFresh();
        else addMold(bossX(), clamp(bossY() + rnd(-H * 0.15, H * 0.15), H * 0.1, H * 0.9)); // 菌王が投げる
      }
      waveT -= dt;
      if (waveT <= 0) { waveT = rnd(8, 11) - prog * 3; addWave(); }
    }

    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]!;
      it.x -= curSpd * dt * (it.k === 'm' ? 1.05 : 1);
      it.ph += dt * 4;
      if (it.k === 'm') { it.y += it.vy * dt; it.rot += dt * 2; }
      const dx = it.x - P.x, dy = it.y - P.y, rr = it.r + P.r;
      if (dx * dx + dy * dy < rr * rr) {
        if (it.k === 'f') {
          fresh++; dash = 0.7;
          burst(it.x, it.y, 185, 14);
          sfxBeep(520 + Math.min(fresh, 15) * 35, 0.1, 'triangle', 0.22);
          items.splice(i, 1);
          continue;
        } else if (inv <= 0) {
          hits++; inv = 1.1; slow = 0.9; shake = 1; flash = 1; flashColor = '#7dff4f';
          burst(it.x, it.y, 100, 22);
          sfxBeep(120, 0.25, 'sawtooth', 0.25);
          items.splice(i, 1);
          continue;
        }
      }
      if (it.x < -80 * S) items.splice(i, 1);
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]!;
      p.x += p.vx * dt; p.y += p.vy * dt; p.l -= dt;
      if (p.l <= 0) parts.splice(i, 1);
    }
    trailT -= dt;
    if (trailT <= 0) {
      trailT = 0.04;
      parts.push({ x: P.x - 10 * S, y: P.y, vx: -curSpd * 0.5, vy: rnd(-20, 20) * S, l: 0.35, hue: (t * 60) % 360 });
      parts.push({ x: bossX(), y: bossY(), vx: -curSpd * 0.4, vy: rnd(-30, 30) * S, l: 0.6, hue: 100 });
    }
    for (const s of streaks) {
      s.x -= curSpd * s.sp * dt;
      if (s.x < -s.len * S) { s.x = W + rnd(0, 60); s.y = rnd(0, H); }
    }
    if (t >= MOLD_CHASE_SECONDS && endAt < 0) {
      endAt = t; flash = 1; flashColor = '#ffffff';
      if (typeof sweep === 'function') sweep(300, 900, 0.4, 'triangle' as any, 0.2);
    }
    if (endAt >= 0 && t - endAt > 0.8) finish();
  };

  const drawSpike = (x: number, y: number, r: number, rot: number): void => {
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = rot + i / 16 * 6.283, rad = r * (i % 2 ? 0.78 : 1.18);
      g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
    }
    g.closePath();
  };

  const draw = (): void => {
    const mold = Math.min(1, hits / MOLD_CHASE_MAX_HITS);
    const hue = 275 - mold * 150 + Math.sin(t * 0.7) * 12;
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, `hsl(${hue},60%,9%)`); bg.addColorStop(1, `hsl(${hue + 30},70%,4%)`);
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    g.save();
    if (shake > 0) g.translate((Math.random() - 0.5) * shake * 10 * S, (Math.random() - 0.5) * shake * 10 * S);

    g.globalCompositeOperation = 'lighter';
    g.lineWidth = 1.5 * S; g.lineCap = 'round';
    for (const s of streaks) {
      g.strokeStyle = `hsla(${hue + 40},90%,70%,${s.a})`;
      g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x + s.len * S * (dash > 0 ? 1.8 : 1), s.y); g.stroke();
    }
    g.shadowColor = `hsl(${hue},100%,60%)`; g.shadowBlur = 14 * S;
    g.strokeStyle = `hsla(${hue},100%,62%,.85)`; g.lineWidth = 3 * S;
    for (const y of [H * 0.05, H * 0.95]) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    const gapX = 120 * S;
    for (let x = -(scroll % gapX); x < W; x += gapX) {
      g.beginPath(); g.moveTo(x, H * 0.05); g.lineTo(x - 14 * S, H * 0.05 + 18 * S);
      g.moveTo(x, H * 0.95); g.lineTo(x - 14 * S, H * 0.95 - 18 * S); g.stroke();
    }
    g.shadowBlur = 0;
    g.globalCompositeOperation = 'source-over';

    // ボス(右はしで、カビをまきながら逃げる)
    const bx = bossX(), by = bossY();
    g.save();
    g.shadowColor = '#7dff4f'; g.shadowBlur = 30 * S;
    g.font = `${84 * S}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('🦠', bx + 10 * S, by);
    g.restore();

    for (const it of items) {
      if (it.k === 'f') {
        const bob = Math.sin(it.ph) * 3 * S;
        g.save();
        g.shadowColor = '#5ef0ff'; g.shadowBlur = 16 * S;
        g.strokeStyle = '#5ef0ff'; g.lineWidth = 2 * S;
        g.beginPath(); g.arc(it.x, it.y + bob, it.r * 1.15, 0, 6.283); g.stroke();
        g.font = `${it.r * 1.7}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(it.icon, it.x, it.y + bob);
        g.restore();
      } else {
        g.save();
        g.shadowColor = '#7dff4f'; g.shadowBlur = 18 * S;
        if (typeof g.createRadialGradient === 'function') {
          const gr = g.createRadialGradient(it.x, it.y, it.r * 0.1, it.x, it.y, it.r * 1.2);
          gr.addColorStop(0, '#d6ff7a'); gr.addColorStop(0.6, '#3fae2a'); gr.addColorStop(1, '#1d4d17');
          g.fillStyle = gr;
        } else {
          g.fillStyle = '#3fae2a';
        }
        drawSpike(it.x, it.y, it.r, it.rot); g.fill();
        g.fillStyle = 'rgba(20,0,30,.65)';
        g.beginPath(); g.arc(it.x - it.r * 0.25, it.y - it.r * 0.1, it.r * 0.15, 0, 6.283);
        g.arc(it.x + it.r * 0.25, it.y - it.r * 0.1, it.r * 0.15, 0, 6.283); g.fill();
        g.restore();
      }
    }

    g.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      g.fillStyle = `hsla(${p.hue},100%,65%,${Math.max(0, Math.min(1, p.l * 2))})`;
      g.fillRect(p.x - 2 * S, p.y - 2 * S, 4 * S, 4 * S);
    }
    g.globalCompositeOperation = 'source-over';

    // 主人公
    if (!(inv > 0 && Math.floor(t * 14) % 2 === 0)) {
      g.save();
      g.shadowColor = `hsl(${(t * 60) % 360},100%,65%)`; g.shadowBlur = 20 * S;
      g.font = `${34 * S}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('🏃', P.x, P.y);
      g.restore();
    }
    g.restore();

    // カビのにじみ(当たるほど画面のふちが緑になる)
    if (mold > 0 && typeof g.createRadialGradient === 'function') {
      const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.75);
      vg.addColorStop(0, 'rgba(60,255,60,0)'); vg.addColorStop(1, `rgba(90,255,60,${0.1 + mold * 0.45})`);
      g.fillStyle = vg; g.fillRect(0, 0, W, H);
    }
    if (flash > 0) { g.globalAlpha = flash * 0.4; g.fillStyle = flashColor; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }

    g.textAlign = 'left'; g.textBaseline = 'top'; g.fillStyle = '#fff';
    g.font = `bold ${16 * S}px sans-serif`;
    g.fillText(`🍎 ${fresh}    🦠 ${hits}`, 14 * S, 12 * S);

    if (t < 2.6) {
      g.globalAlpha = t < 2 ? 1 : (2.6 - t) / 0.6;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = '#000'; g.shadowBlur = 8 * S; g.fillStyle = '#fff';
      g.font = `bold ${20 * S}px sans-serif`;
      g.fillText('ベタベタ菌王が カビを まきちらして にげだした！', W / 2, H * 0.4);
      g.font = `${15 * S}px sans-serif`;
      g.fillText('ゆびで うごかして おいかけろ！ 新鮮な食べ物でダッシュ、カビは さける', W / 2, H * 0.4 + 32 * S);
      g.shadowBlur = 0; g.globalAlpha = 1;
    }
  };

  const loop = (now: number): void => {
    if (done) return;
    // 下限0: タブ復帰などで時刻が巻き戻っても時間が逆行しないようにする
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    try { step(dt); draw(); } catch (err) { console.error('[mold-chase]', err); finish(); return; }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}

(window as any).runMoldChase = runMoldChase;
(window as any).moldChaseBossBoost = moldChaseBossBoost;
(window as any).moldChaseHealRatio = moldChaseHealRatio;
