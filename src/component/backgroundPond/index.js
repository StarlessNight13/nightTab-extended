import pondSettings from './index.cjs';

export const backgroundPondDefault = pondSettings.backgroundPondDefault;
export const backgroundPondLimits = pondSettings.backgroundPondLimits;
export const backgroundPondDefaultPalette = pondSettings.backgroundPondDefaultPalette;
export const normalizeBackgroundPond = pondSettings.normalizeBackgroundPond;
export const getBackgroundPondSettings = pondSettings.getBackgroundPondSettings;
export const ensureBackgroundPond = pondSettings.ensureBackgroundPond;
export const buildBackgroundPondPalette = pondSettings.buildBackgroundPondPalette;
export const backgroundPondLilies = pondSettings.backgroundPondLilies;
export const backgroundPondFishKinds = pondSettings.backgroundPondFishKinds;
export const createPondFish = pondSettings.createPondFish;
export const createPondFishes = pondSettings.createPondFishes;
export const stepPondFish = pondSettings.stepPondFish;
export const stepPondFishes = pondSettings.stepPondFishes;
export const scalePondFishes = pondSettings.scalePondFishes;
export const reactPondFishesToRipple = pondSettings.reactPondFishesToRipple;

// Adapted from the ASCII koi pond in koi-newtab by aliplfrh:
// https://github.com/aliplfrh/koi-newtab
// The greeting, search and shortcut parts of that page are not included;
// only the pond rendering (water, ripples, koi and lily pads) is ported,
// driven here by nightTab's background settings instead of a fixed canvas.
export const Pond = function ({
  getSettings = () => ({}),
  getPalette = false,
  isActive = () => true
} = {}) {

  this.canvas = document.createElement('canvas');
  this.canvas.setAttribute('aria-hidden', 'true');

  const ctx = this.canvas.getContext('2d');

  const { sin, cos, abs, hypot, atan2, PI, min, max, round } = Math;
  const clamp = (value) => max(0, min(1, value));
  const noise = (x, y) => {
    const n = sin(x * 73.23 + y * 17.17) * 4327.22;
    return n - Math.floor(n);
  };

  let width = 0;
  let height = 0;
  let dx = 0;
  let dy = 0;
  let unit = 0;
  let time = 0;
  let frame = false;
  let previous = 0;

  const ripples = [];

  // The fish keep their own swimming state between frames. They are
  // created on the first resize and rescaled with the pond after that.
  let fishes = [];
  let fishWidth = 0;
  let fishHeight = 0;
  let fishUnit = 0;

  const pondEnv = () => {
    return { width, height, unit, time, lilies: backgroundPondLilies };
  };

  const settings = () => normalizeBackgroundPond(getSettings());
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let palette = backgroundPondDefaultPalette;
  let canvasBackground = '';

  const currentPalette = () => {
    if (!settings().themeColors || !getPalette) {
      return backgroundPondDefaultPalette;
    }

    const built = getPalette();

    if (!built || typeof built !== 'object') {
      return backgroundPondDefaultPalette;
    }

    const merged = { ...backgroundPondDefaultPalette, ...built };

    merged.fishSpot = backgroundPondDefaultPalette.fishSpot.map((color, index) => {
      return Array.isArray(built.fishSpot) && built.fishSpot[index] ? built.fishSpot[index] : color;
    });

    return merged;
  };

  const applyPaletteBackground = (background) => {
    const value = background || '';

    if (canvasBackground !== value) {
      this.canvas.style.background = value;
      canvasBackground = value;
    }
  };

  const shouldPlay = () => {
    const pond = settings();

    return isActive() && pond.animate && pond.speed > 0 && !reducedMotion.matches && !document.hidden;
  };

  // Each character stays upright on the water's grid, even around a moving bend.
  const glyph = (x, y, char, color, opacity) => {
    ctx.globalAlpha = clamp(opacity);
    ctx.fillStyle = color;
    ctx.fillText(char, x, y);
  };

  const grid = (cx, cy, rx, ry, draw) => {
    const right = min(width, cx + rx);
    const bottom = min(height, cy + ry);

    for (let y = max(0, round((cy - ry) / dy)) * dy; y <= bottom; y += dy) {
      for (let x = max(0, round((cx - rx) / dx)) * dx; x <= right; x += dx) {
        draw(x, y, x - cx, y - cy);
      }
    }
  };

  const water = () => {
    for (let i = 0; i < 37; i++) {
      const x = width * noise(i, 5) + 19 * sin(i + time * .23);
      const y = height * noise(7, i);
      const size = 4 + round(12 * noise(4, i));

      for (let row = 0; row < 4; row++) {
        const wave = sin(time * .63 + row * .76 + i);
        glyph(x + wave * 15, y + dy * row, '_'.repeat(size - row), palette.waterWave, .028 + wave * .019);
      }
    }

    for (const ring of ripples) {
      const elapsed = time - ring.start;
      const radius = (1 - Math.exp(-elapsed * 1.4)) * unit * .52;

      grid(ring.x, ring.y, radius + dx, radius + dy, (x, y, u, v) => {
        const distance = abs(hypot(u, v * 1.3) - radius);
        if (distance < dy * .58) {
          glyph(x, y, abs(v) > abs(u) * .5 ? '-' : '.', palette.ripple, .38 * (1 - elapsed / 2) * (1 - distance / dy));
        }
      });
    }

    while (ripples.length && time - ripples[0].start > 2) {
      ripples.shift();
    }
  };

  const lily = (px, py, size, angle, flower) => {
    const cx = px * width + 5 * sin(time * .29 + angle);
    const cy = py * height + 3 * cos(time * .35 + angle);
    const r = unit * size;

    grid(cx, cy, r * 1.1, r, (x, y, u, v) => {
      const a = atan2(v * 1.08, u);
      const d = hypot(u, v * 1.08) / r + .025 * cos(5 * a) + .012 * sin(13 * a);

      if (d > 1 || cos(a - angle) > .979 + d * .008) {
        return;
      }

      const rim = d > .939;
      const vein = abs(sin((a - angle) * 8 + .46 * d)) < .17;
      const glint = .5 + .5 * cos(a + 2.5);
      const symbol = rim ? 'o' : vein ? '+' : '.,:-=+o%O'[round((.5 + .5 * cos(6 * a + d)) * glint * 6 + 2 * noise(x, y))];

      glyph(x, y, symbol, rim ? palette.lilyRim : palette.lilyBody, (rim ? .27 : vein ? .21 : .13) + glint * .20);
    });

    if (!flower) {
      return;
    }

    grid(cx + r * .28, cy + r * .26, r * .39, r * .36, (x, y, u, v) => {
      const a = atan2(v, u);
      const d = hypot(u, v * 1.16) / r;

      if (d < .09) {
        glyph(x, y, '@', palette.flowerCenter, .95);
      } else if (d < .25 + .096 * cos(8 * a)) {
        glyph(x, y, d < .2 ? 'O' : 'o', d < .2 ? palette.flowerLight : palette.flowerMid, 1.19 - 2 * d);
      } else if (d < .24 + .075 * sin(9 * a)) {
        glyph(x, y, '+', palette.flowerOutline, .63);
      }
    });
  };

  // The glyph body is drawn around the fish's own position and
  // heading. The tail beat comes from its swimming state, so it
  // sculls gently while hovering and thrashes while darting.
  const drawFish = (subject) => {
    const kind = subject.kind;
    const cx = subject.x;
    const cy = subject.y;
    const length = unit * subject.size;
    const direction = subject.heading;
    const c = cos(direction);
    const s = sin(direction);
    const beat = subject.beat;
    const depth = typeof subject.depth === 'number' ? subject.depth : .85;
    const speedFactor = typeof subject.speedFactor === 'number' ? subject.speedFactor : 1;
    const reachX = length * (.68 * abs(c) + .29 * abs(s));
    const reachY = length * (.68 * abs(s) + .29 * abs(c));

    grid(cx, cy, reachX, reachY, (x, y, u, v) => {
      // t runs from nose to tail. The amplitude grows towards the tail.
      const t = .36 - (u * c + v * s) / length;
      if (t < 0 || t > 1.03) {
        return;
      }

      const bend = (.42 + .58 * min(1.2, speedFactor)) * (.15 * t * t * sin(beat - 6.1 * t) + .012 * cos(beat - 4 * t));
      const side = (v * c - u * s) / length - bend;
      const b = abs(side);
      const grain = noise(round(t * 60), round(side * 43));
      const alpha = depth * (.72 + .28 * grain);
      const fin = side > 0 ? '/' : '\\';

      if (t >= .75) {
        const f = (t - .75) / .25;
        const spread = .019 + .116 * f;

        if (b < spread && f < .68 + .35 * b / spread && b > (f - .59) * .17) {
          glyph(x, y, grain < .2 ? '|' : fin, kind === 1 ? palette.finGold : palette.finLight, alpha * (.63 - .27 * f));
        }

        return;
      }

      const p = t / .75;
      const half = .021 + .124 * Math.sqrt(4 * p * (1 - p)) * (1 - p) ** .86;
      const edge = b / half;

      if (edge > 1) {
        const wing = (t - .19) / .216;

        if (wing > 0 && wing < 1 && b < half + .104 * sin(wing * PI) ** .65 && b > half + .125 * max(0, wing - .46)) {
          glyph(x, y, grain < .22 ? '|' : fin, palette.wing, alpha * (.53 - .2 * wing));
        } else if (t > .48 && t < .61 && b < half + .04 * sin((t - .48) * 24)) {
          glyph(x, y, fin, palette.finSecondary, alpha * .4);
        }

        return;
      }

      if (hypot(t - .076, b - .065) < .016) {
        glyph(x, y, '@', palette.eye, 1);
        return;
      }

      const spots = sin(t * 31 + kind * 7 + sin(side * 35) * 1.4) + .54 * cos(t * 60 - side * 29) + .26 * sin(side * 70 + t * 24);
      const red = kind !== 1 && (spots > .08 + edge * .45 || hypot(t - .097, side) < .056);
      const dark = kind === 2 && !red && spots < -.21;
      const color = kind === 1 || red ? palette.fishSpot[kind] : dark ? palette.fishDark : palette.fishBody;
      const light = 1 - .36 * edge - .14 * t;
      const scale = 'o0O%#@'[round(clamp(.7 * grain + light - .69) * 5)];

      glyph(x, y, scale, color, alpha * light * (red ? 1.19 : 1));
    });
  };

  const paint = () => {
    if (!width || !height || !dx || !dy) {
      return;
    }

    palette = currentPalette();
    applyPaletteBackground(palette.background);

    ctx.clearRect(0, 0, width, height);
    water();
    for (const subject of fishes) {
      drawFish(subject);
    }

    for (const pad of backgroundPondLilies) {
      lily(pad.x, pad.y, pad.size, pad.angle, pad.flower);
    }
  };

  const resize = () => {
    width = window.innerWidth;
    height = window.innerHeight;

    const ratio = min(window.devicePixelRatio || 1, 2);

    this.canvas.width = round(width * ratio);
    this.canvas.height = round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    unit = min(width * .31, height * .39, max(165, width * .222));
    dx = max(3.5, unit / 58);
    dy = dx * 1.55;

    if (!fishes.length) {
      fishes = createPondFishes({ width, height, unit });
    } else if (fishWidth && fishHeight) {
      scalePondFishes(fishes, { width: fishWidth, height: fishHeight, unit: fishUnit }, { width, height, unit });
    }

    fishWidth = width;
    fishHeight = height;
    fishUnit = unit;

    ctx.font = `${dx * 1.78}px Consolas, monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    if (isActive()) {
      paint();
    }
  };

  const tick = (now) => {
    frame = false;

    if (!shouldPlay()) {
      return;
    }

    if (now - previous >= 1000 / 24 - 1) {
      const dt = min(.1, (now - previous) / 1000) * (settings().speed / 100);

      time += dt;

      if (dt > 0 && fishes.length) {
        stepPondFishes(fishes, pondEnv(), dt);
      }

      previous = now;
      paint();
    }

    frame = requestAnimationFrame(tick);
  };

  const stop = () => {
    if (frame) {
      cancelAnimationFrame(frame);
      frame = false;
    }
  };

  this.sync = () => {
    stop();

    if (shouldPlay()) {
      previous = performance.now();
      frame = requestAnimationFrame(tick);
    } else if (isActive()) {
      // Paused, still or reduced-motion ponds show a single still frame.
      paint();
    }
  };

  this.play = () => {
    this.sync();
  };

  this.pause = () => {
    stop();
  };

  const onResize = () => {
    resize();
    this.sync();
  };

  const onPointerDown = (event) => {
    if (!shouldPlay() || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }

    const target = event.target;

    // Ripples are made by clicking the open pond, not page controls.
    if (target && typeof target.closest === 'function' && target.closest('a, button, input, textarea, select, label, [contenteditable], .menu, .modal, .toolbar')) {
      return;
    }

    if (ripples.length >= 4) {
      ripples.shift();
    }

    ripples.push({ x: event.clientX, y: event.clientY, start: time });

    // The ripple is news to the fish too: nearby ones scatter and
    // the nearest curious one comes to investigate.
    if (fishes.length) {
      reactPondFishesToRipple(fishes, pondEnv(), { x: event.clientX, y: event.clientY });
    }
  };

  this.bind = {};

  this.bind.add = () => {
    window.addEventListener('resize', onResize);
    window.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('visibilitychange', this.sync);
    reducedMotion.addEventListener('change', this.sync);
    resize();
    this.sync();
  };

  this.bind.remove = () => {
    window.removeEventListener('resize', onResize);
    window.removeEventListener('pointerdown', onPointerDown);
    document.removeEventListener('visibilitychange', this.sync);
    reducedMotion.removeEventListener('change', this.sync);
    stop();
  };

};
