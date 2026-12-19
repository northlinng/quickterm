// Знак «>_<» в «О программе»: по клику на секунду меняет «лицо». Три разные анимации:
//   >w<  рот превращается в «w», знак сжимается и дрожит
//   UwU  глаза становятся «U», румянец и летящие сердечки
//   >_O  правый глаз округляется, знак подпрыгивает, появляется «!»
// Форма считается в JS: все фигуры сэмплируются в одинаковое число точек и плавно перетекают друг в друга.

const MASCOT = (() => {
  const N = 24, NS = 'http://www.w3.org/2000/svg';
  // Координаты те же, что у иконки приложения (знак занимает примерно 215..1030 по X и 418..787 по Y)
  const along = (pts) => {                        // N точек, равномерно вдоль ломаной
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return Array.from({ length: N }, (_, k) => {
      const d = (len[len.length - 1] * k) / (N - 1);
      let i = 1;
      while (i < len.length - 1 && len[i] < d) i++;
      const t = (d - len[i - 1]) / (len[i] - len[i - 1] || 1);
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
    });
  };
  const curve = (f, steps = 60) => along(Array.from({ length: steps + 1 }, (_, i) => f(i / steps)));
  const SHAPES = {
    gt: along([[262, 470], [452, 600], [262, 730]]),
    lt: along([[982, 470], [792, 600], [982, 730]]),
    dash: along([[527, 740], [722, 740]]),
    w: curve((t) => [500 + 250 * t, 738 - 46 * Math.cos(4 * Math.PI * t)]),
    // «U»: две стойки и полукруг снизу
    uL: curve((t) => (t < 0.3 ? [292, 470 + (t / 0.3) * 150] : t < 0.7 ? [372 - 80 * Math.cos(((t - 0.3) / 0.4) * Math.PI), 620 + 80 * Math.sin(((t - 0.3) / 0.4) * Math.PI)] : [452, 620 - ((t - 0.7) / 0.3) * 150])),
    uR: curve((t) => (t < 0.3 ? [797, 470 + (t / 0.3) * 150] : t < 0.7 ? [877 - 80 * Math.cos(((t - 0.3) / 0.4) * Math.PI), 620 + 80 * Math.sin(((t - 0.3) / 0.4) * Math.PI)] : [957, 620 - ((t - 0.7) / 0.3) * 150])),
    o: curve((t) => [877 + 88 * Math.cos(-Math.PI / 4 - t * 2 * Math.PI), 600 + 88 * Math.sin(-Math.PI / 4 - t * 2 * Math.PI)]),
  };
  const ease = {
    io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    back: (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const off = () => document.documentElement.dataset.anim === 'off';

  function build() {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '150 330 960 540');
    svg.classList.add('mascot');
    svg.innerHTML = `
      <g class="mbody">
        <g class="cheeks"><ellipse cx="350" cy="712" rx="58" ry="30"/><ellipse cx="905" cy="712" rx="58" ry="30"/></g>
        <path class="mp l"/><path class="mp m"/><path class="mp r"/>
        <text class="bang" x="1010" y="440">!</text>
        <g class="hearts"></g>
      </g>`;
    const [pl, pm, pr] = svg.querySelectorAll('.mp');
    const paths = { l: pl, m: pm, r: pr };
    const cur = { l: SHAPES.gt, m: SHAPES.dash, r: SHAPES.lt };
    const draw = (k) => paths[k].setAttribute('d', 'M' + cur[k].map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L'));
    const set = (k, shape) => { cur[k] = shape; draw(k); };
    const morph = async (k, to, ms, fn = ease.io) => {
      const from = cur[k];
      if (off() || !ms) return set(k, to);
      const t0 = performance.now();
      await new Promise((res) => {
        const step = (now) => {
          const t = Math.min(1, (now - t0) / ms), e = fn(t);
          cur[k] = from.map((p, i) => [p[0] + (to[i][0] - p[0]) * e, p[1] + (to[i][1] - p[1]) * e]);
          draw(k);
          t < 1 ? requestAnimationFrame(step) : res();
        };
        requestAnimationFrame(step);
      });
      set(k, to);
    };
    const play = (cls, ms) => { svg.classList.add(cls); return wait(off() ? 0 : ms).then(() => svg.classList.remove(cls)); };
    const heart = (x, delay) => {
      const g = document.createElementNS(NS, 'g'), h = document.createElementNS(NS, 'path');
      g.setAttribute('transform', `translate(${x} 660)`);
      h.setAttribute('d', 'M0 -14C-20 -40 -52 -14 0 28C52 -14 20 -40 0 -14Z');
      h.style.animationDelay = delay + 'ms';
      h.classList.add('heart');
      g.append(h);
      svg.querySelector('.hearts').append(g);
      setTimeout(() => g.remove(), 2600 + delay);
    };

    const faces = [
      async () => {                                     // >w<
        play('squish', 520);
        svg.classList.add('thin-m');
        await morph('m', SHAPES.w, 380, ease.back);
        await play('wiggle', 700);
        await wait(500);
        svg.classList.remove('thin-m');
        await morph('m', SHAPES.dash, 320);
      },
      async () => {                                     // UwU
        svg.classList.add('thin-m', 'thin-e');
        await Promise.all([morph('l', SHAPES.uL, 420, ease.back), morph('r', SHAPES.uR, 420, ease.back), morph('m', SHAPES.w, 420, ease.back)]);
        svg.classList.add('blush');
        [420, 640, 840].forEach((x, i) => heart(x, i * 180));
        await play('bounce', 900);
        await wait(700);
        svg.classList.remove('blush', 'thin-m', 'thin-e');
        await Promise.all([morph('l', SHAPES.gt, 360), morph('r', SHAPES.lt, 360), morph('m', SHAPES.dash, 360)]);
      },
      async () => {                                     // >_O
        play('hop', 620);
        await wait(off() ? 0 : 150);
        svg.classList.add('bang-on');
        await morph('r', SHAPES.o, 340, ease.back);
        await wait(1100);
        svg.classList.remove('bang-on');
        await morph('r', SHAPES.lt, 320);
      },
    ];
    draw('l'); draw('m'); draw('r');
    let busy = false, last = -1;
    svg.onclick = async () => {
      if (busy) return;
      busy = true;
      let i;
      do i = Math.floor(Math.random() * faces.length); while (i === last);
      last = i;
      try { await faces[i](); } finally { busy = false; }
    };
    return svg;
  }
  return { build };
})();
