// Local, opt-in measurements of rendered frame cadence. GPU completion
// and display presentation are separate from the animation-frame clock.
export function createFrameMeter(renderer) {
  const label = document.createElement('div');
  label.style.cssText = 'position:fixed;top:env(safe-area-inset-top,0);left:0;z-index:9999;pointer-events:none;background:#191523df;color:#fff6dc;font:11px/1.4 monospace;padding:3px 6px;white-space:pre';
  document.body.appendChild(label);
  const intervals = [];
  let last = 0, elapsed = 0, slow = 0, total = 0;
  return {
    reset() {
      if (!last) return;
      intervals.length = 0;
      last = elapsed = slow = total = 0;
      label.textContent = '';
    },
    sample(now) {
      if (last) {
        const ms = now - last;
        intervals.push(ms);
        elapsed += ms;
        total++;
        if (ms > 20) slow++;
      }
      last = now;
      if (elapsed < 1000) return;
      const fps = (intervals.length * 1000 / elapsed).toFixed(1);
      intervals.sort((a, b) => a - b);
      const p95 = intervals[Math.ceil(intervals.length * 0.95) - 1].toFixed(1);
      const { calls, triangles } = renderer.info.render;
      const { width, height } = renderer.domElement;
      label.textContent = `${fps} FPS · p95 ${p95} ms · >20 ms ${slow}/${total}\n${calls} calls · ${Math.round(triangles / 1000)}k triangles · ${width}×${height}`;
      intervals.length = 0;
      elapsed = 0;
    },
  };
}
