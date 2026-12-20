const FALLBACK = ["#d64541", "#e6b450"];

const toRgb = (value) => {
  const hex = value.trim().replace("#", "");
  if (hex.length === 6) {
    const n = Number.parseInt(hex, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  return null;
};

const DEFAULTS = {
  className: "skin-fx",
  paletteVars: ["--accent", "--warning"],
  first: 800,
  launch: [5000, 10000],
  count: [26, 40],
  speed: [60, 150],
  target: [0.10, 0.45],
  gravity: 70,
  size: [1.2, 2.8],
  ttl: [0.9, 1.8],
  pad: 0,
  clamp: false,
  trail: 0,
  maxRockets: 1,
  rocketSize: 1.6,
  fill: null,
  hot: false,
  minGap: 0,
};

const rgbStr = ([r, g, b]) => `rgb(${r}, ${g}, ${b})`;

export function createFireworks(host, options = {}) {
  const cfg = {...DEFAULTS, ...options};
  const view = document.createElement("canvas");
  view.className = cfg.className;
  host.appendChild(view);
  const ctx = view.getContext("2d");

  let width = 1;
  let height = 1;
  let raf = 0;
  let last = 0;
  let clock = 0;
  let nextLaunch = cfg.first;
  let colors = FALLBACK.map(toRgb);
  const rockets = [];
  const sparks = [];

  const resize = () => {
    const box = host.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, box.width);
    height = Math.max(1, box.height);
    view.width = Math.round(width * dpr);
    view.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  const samplePalette = () => {
    const style = getComputedStyle(host);
    const picked = cfg.paletteVars
      .map((name) => toRgb(style.getPropertyValue(name)))
      .filter(Boolean);
    if (picked.length) {
      colors = picked;
    }
  };

  const pick = () => colors[Math.floor(Math.random() * colors.length)];

  const send = (xRatio, targetBand, exact) => {
    const [tLo, tHi] = targetBand ?? cfg.target;
    const bound = cfg.pad + (width - 2 * cfg.pad) * xRatio;
    let x = bound;
    if (!exact) {
      // Launch x is uniform across the band; with minGap the first candidate
      // too close to a live rocket is rejected so bursts spread out.
      x = cfg.pad + Math.random() * (bound - cfg.pad);
      for (let attempt = 0; attempt < 8 && cfg.minGap > 0; attempt += 1) {
        const candidate = cfg.pad + Math.random() * (bound - cfg.pad);
        if (rockets.every((r) => Math.abs(r.x - candidate) >= cfg.minGap)) {
          x = candidate;
          break;
        }
      }
    }
    rockets.push({
      x,
      y: height + 4,
      vy: -(height * (0.55 + Math.random() * 0.25)),
      targetY: height * (tLo + Math.random() * (tHi - tLo)),
      color: pick(),
    });
  };

  const burst = (r) => {
    const count = Math.round(cfg.count[0] + Math.random() * (cfg.count[1] - cfg.count[0]));
    const speed = cfg.speed[0] + Math.random() * (cfg.speed[1] - cfg.speed[0]);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.2;
      const v = speed * (0.35 + Math.random() * 0.75);
      sparks.push({
        x: r.x,
        y: r.y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0,
        ttl: cfg.ttl[0] + Math.random() * (cfg.ttl[1] - cfg.ttl[0]),
        size: cfg.size[0] + Math.random() * (cfg.size[1] - cfg.size[0]),
        color: Math.random() < 0.75 ? r.color : pick(),
      });
    }
  };

  const step = (time) => {
    raf = requestAnimationFrame(step);
    const dt = Math.min(0.05, (time - last) / 1000 || 0.016);
    last = time;
    if (document.hidden) {
      return;
    }
    clock += dt * 1000;

    const cap = typeof cfg.maxRockets === "function" ? cfg.maxRockets() : cfg.maxRockets;
    if (cfg.launch && clock >= nextLaunch && rockets.length < cap) {
      samplePalette();
      send(cfg.fill ? cfg.fill() : 1);
      const [lLo, lHi] = cfg.launch;
      nextLaunch = clock + lLo + Math.random() * (lHi - lLo);
    }

    if (cfg.trail > 0) {
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = `rgba(0, 0, 0, ${cfg.trail})`;
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.clearRect(0, 0, width, height);
    }
    ctx.globalCompositeOperation = "lighter";

    for (let i = rockets.length - 1; i >= 0; i -= 1) {
      const r = rockets[i];
      r.y += r.vy * dt;
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = rgbStr(r.color);
      ctx.beginPath();
      ctx.arc(r.x, r.y, cfg.rocketSize, 0, Math.PI * 2);
      ctx.fill();
      if (r.y <= r.targetY) {
        burst(r);
        rockets.splice(i, 1);
      }
    }

    for (let i = sparks.length - 1; i >= 0; i -= 1) {
      const p = sparks[i];
      p.life += dt;
      if (p.life >= p.ttl) {
        sparks.splice(i, 1);
        continue;
      }
      p.vy += cfg.gravity * dt;
      p.vx *= 1 - 1.2 * dt;
      p.vy *= 1 - 0.6 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (cfg.clamp) {
        if (p.x < 1 || p.x > width - 1) {
          p.x = Math.min(Math.max(p.x, 1), width - 1);
          p.vx *= -0.4;
        }
        if (p.y < 1 || p.y > height - 1) {
          p.y = Math.min(Math.max(p.y, 1), height - 1);
          p.vy *= -0.4;
        }
      }
      ctx.globalAlpha = Math.pow(1 - p.life / p.ttl, 1.4) * 0.95;
      let c = p.color;
      if (cfg.hot) {
        const w = Math.max(0, 1 - (p.life / p.ttl) * 2.2);
        c = [
          Math.round(c[0] + (255 - c[0]) * w),
          Math.round(c[1] + (255 - c[1]) * w),
          Math.round(c[2] + (255 - c[2]) * w),
        ];
      }
      ctx.fillStyle = rgbStr(c);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  };

  raf = requestAnimationFrame(step);

  return {
    celebrate(xRatio) {
      samplePalette();
      send(xRatio, [0.22, 0.40], true);
    },
    dispose() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      view.remove();
    },
  };
}
