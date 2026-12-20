// Лёгкий снегопад для новогоднего скина: один canvas поверх окна, события мыши не перехватывает
const SNOW = (() => {
  let cv, cx, flakes = [], raf = 0, on = false;
  const make = (w, h, top) => ({ x: Math.random() * w, y: top ? -10 : Math.random() * h, r: .8 + Math.random() * 2.2, s: .25 + Math.random() * .8, d: Math.random() * Math.PI * 2, o: .35 + Math.random() * .55 });
  function resize() {
    if (!cv) return;
    cv.width = innerWidth; cv.height = innerHeight;
    const n = Math.min(140, Math.round(innerWidth * innerHeight / 14000));
    while (flakes.length < n) flakes.push(make(cv.width, cv.height));
    flakes.length = n;
  }
  function frame() {
    raf = 0;
    if (!on) return;
    cx.clearRect(0, 0, cv.width, cv.height);
    for (const f of flakes) {
      f.y += f.s * (f.r > 2 ? 1.5 : 1); f.d += .01; f.x += Math.sin(f.d) * .35;
      if (f.y > cv.height + 6) Object.assign(f, make(cv.width, cv.height, true));
      cx.globalAlpha = f.o; cx.beginPath(); cx.arc(f.x, f.y, f.r, 0, 6.2832); cx.fillStyle = '#fff'; cx.fill();
    }
    raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (on && !raf && !document.hidden) raf = requestAnimationFrame(frame); };
  document.addEventListener('visibilitychange', kick);
  addEventListener('resize', resize);
  return {
    start() {
      if (on) return;
      cv = document.getElementById('snow') || Object.assign(document.createElement('canvas'), { id: 'snow' });
      document.body.append(cv); cx = cv.getContext('2d'); on = true; resize(); kick();
    },
    stop() { on = false; if (raf) cancelAnimationFrame(raf); raf = 0; cv?.remove(); flakes = []; },
  };
})();
