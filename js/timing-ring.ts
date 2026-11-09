/**
 * timing-ring.js (2026/08/05 追加)
 * 円形タイミングゲージ — 釣りの「あわせ」演出用の共通パーツ。
 *
 * 円周を回転するポインターが、ハイライトされた「ここだ！」ゾーンに重なった
 * 瞬間にボタンを押すと成功、というシンプルなタイミングゲーム。
 * 島の釣り場・迷路内の釣りゲート(ステージ6)の両方から共通で呼び出す。
 */
interface TimingRingOptions {
  durationMs?: number;   // ポインターが1周するのにかかる時間(短いほど難しい)
  zoneSizeDeg?: number;  // ハイライトゾーン(成功範囲)の角度幅。広いほどやさしい
  ringColor?: string;
  onResult?: (success: boolean) => void;
}

interface TimingRingController {
  press: () => void;
  timeout: () => void;
  destroy: () => void;
}

function createTimingRing(containerEl: HTMLElement, opts: TimingRingOptions = {}): TimingRingController {
  const {
    durationMs  = 1500,
    zoneSizeDeg = 80,
    ringColor   = '#c98a2b',
    onResult    = () => {},
  } = opts;

  const size = 108;
  const cx = size / 2, cy = size / 2, r = size / 2 - 10;
  // 2026/11/09 調整: 針は0度(真上)から時計回りに回るため、開始直後に通り過ぎる・遠すぎて間に合わない事故を防ぐ。
  // 目で針を追って合わせやすい 75度〜220度(2時半〜7時あたり)の範囲にターゲットゾーンを配置
  const maxStart = Math.max(75, 240 - zoneSizeDeg);
  const zoneStartDeg = 75 + Math.random() * (maxStart - 75);
  const svgNS = 'http://www.w3.org/2000/svg';

  function describeArc(startDeg: number, sweepDeg: number): string {
    const startRad = (startDeg - 90) * Math.PI / 180;
    const endRad   = (startDeg + sweepDeg - 90) * Math.PI / 180;
    const x1 = cx + r * Math.cos(startRad), y1 = cy + r * Math.sin(startRad);
    const x2 = cx + r * Math.cos(endRad),   y2 = cy + r * Math.sin(endRad);
    const largeArc = sweepDeg > 180 ? 1 : 0;
    return `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}`;
  }

  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.classList.add('timing-ring-svg');

  const track = document.createElementNS(svgNS, 'circle');
  track.setAttribute('cx', String(cx)); track.setAttribute('cy', String(cy)); track.setAttribute('r', String(r));
  track.setAttribute('fill', 'none');
  track.setAttribute('stroke', 'rgba(43,24,16,0.25)');
  track.setAttribute('stroke-width', '8');
  svg.appendChild(track);

  const zone = document.createElementNS(svgNS, 'path');
  zone.setAttribute('d', describeArc(zoneStartDeg, zoneSizeDeg));
  zone.setAttribute('fill', 'none');
  zone.setAttribute('stroke', ringColor);
  zone.setAttribute('stroke-width', '10');
  zone.setAttribute('stroke-linecap', 'round');
  zone.classList.add('timing-ring-zone');
  svg.appendChild(zone);

  // 針は毎フレーム先端の座標を三角関数で計算してx2/y2に直接設定する
  // (transform属性まわりの挙動に依存しないので、より確実・軽量に回せる)
  const pointer = document.createElementNS(svgNS, 'line');
  pointer.setAttribute('x1', String(cx)); pointer.setAttribute('y1', String(cy));
  pointer.setAttribute('x2', String(cx)); pointer.setAttribute('y2', String(cy - r + 2));
  pointer.setAttribute('stroke', '#2b1810');
  pointer.setAttribute('stroke-width', '4.5');
  pointer.setAttribute('stroke-linecap', 'round');
  pointer.classList.add('timing-ring-pointer');
  svg.appendChild(pointer);

  const hub = document.createElementNS(svgNS, 'circle');
  hub.setAttribute('cx', String(cx)); hub.setAttribute('cy', String(cy)); hub.setAttribute('r', '5.5');
  hub.setAttribute('fill', '#2b1810');
  svg.appendChild(hub);

  containerEl.innerHTML = '';
  containerEl.appendChild(svg);

  let startTime: number | null = null;
  let rafId: number | null = null;
  let resultTimer: ReturnType<typeof setTimeout> | null = null;
  let resolved = false;
  let destroyed = false;
  const pointerLen = r - 2;

  function angleAt(now: number): number {
    const elapsed = now - (startTime ?? now);
    return (elapsed / durationMs) * 360 % 360;
  }
  function isInZone(angle: number): boolean {
    const norm = ((angle - zoneStartDeg) % 360 + 360) % 360;
    // 針の線幅や視覚的な重なりを考慮し、前後に6度の心地よい判定マージンを持たせる
    return norm <= zoneSizeDeg + 6 || norm >= 354;
  }
  function setPointerAngle(angleDeg: number): void {
    // 0度を真上として時計回りに座標を計算する(describeArcと同じ基準)
    const rad = (angleDeg - 90) * Math.PI / 180;
    pointer.setAttribute('x2', String(cx + pointerLen * Math.cos(rad)));
    pointer.setAttribute('y2', String(cy + pointerLen * Math.sin(rad)));
  }
  function tick(now: number): void {
    if (startTime === null) startTime = now;
    setPointerAngle(angleAt(now));
    if (!resolved) rafId = requestAnimationFrame(tick);
  }
  rafId = requestAnimationFrame(tick);

  function finish(success: boolean): void {
    if (resolved) return;
    resolved = true;
    if (rafId !== null) cancelAnimationFrame(rafId);
    // 判定結果の色(当たり=緑/はずれ=赤)を少しだけ見せてからonResult()を呼ぶ
    zone.classList.add(success ? 'timing-ring-zone-hit' : 'timing-ring-zone-miss');
    resultTimer = setTimeout(() => {
      resultTimer = null;
      if (!destroyed) onResult(success);
    }, 380);
  }

  return {
    // ボタンが押された瞬間の針の角度で成否判定する
    press() { finish(isInZone(angleAt(performance.now()))); },
    // 時間切れは常に失敗
    timeout() { finish(false); },
    // UIを破棄する際、まだ判定前ならアニメーションだけ止める(onResultは呼ばない)
    destroy() {
      destroyed = true;
      resolved = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (resultTimer !== null) {
        clearTimeout(resultTimer);
        resultTimer = null;
      }
    },
  };
}

window.createTimingRing = createTimingRing;
