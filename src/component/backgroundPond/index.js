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
export const addPondFood = pondSettings.addPondFood;
export const computePondFishUtilities = pondSettings.computePondFishUtilities;
export const choosePondFishBehaviour = pondSettings.choosePondFishBehaviour;
export const getPondFishDebugInfo = pondSettings.getPondFishDebugInfo;
export const pondFishTraitNames = pondSettings.pondFishTraitNames;
export const pondFishNeedNames = pondSettings.pondFishNeedNames;
export const pondBehaviorNames = pondSettings.pondBehaviorNames;
export const pondBehaviorLabels = pondSettings.pondBehaviorLabels;
export const samplePondCurrent = pondSettings.samplePondCurrent;
export const pondLightLevel = pondSettings.pondLightLevel;

// Optional developer switch for all ponds. Kept off by default; can also
// be enabled per pond via options, ?pondDebug=1 or localStorage.
let pondDebugOverride = null;

// Adapted from the ASCII koi pond in koi-newtab by aliplfrh:
// https://github.com/aliplfrh/koi-newtab
// The greeting, search and shortcut parts of that page are not included;
// only the pond rendering (water, ripples, koi and lily pads) is ported,
// driven here by nightTab's background settings instead of a fixed canvas.
export const Pond = function ({
  getSettings = () => ({}),
  getPalette = false,
  isActive = () => true,
  getHour = null,
  debug = null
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

  // One reusable environment object is mutated each frame so the simulation
  // does not allocate per tick. Food lives on the pond itself and scales
  // with the canvas like the fish do.
  const mouse = { x: 0, y: 0, speed: 0, active: false, updatedAt: 0, lastX: 0, lastY: 0, lastTime: 0 };
  const env = {
    width: 0,
    height: 0,
    unit: 0,
    time: 0,
    hour: 12,
    lilies: backgroundPondLilies,
    mouse,
    food: []
  };

  const pondEnv = () => env;

  // The fish keep their own swimming state between frames. They are
  // created on the first resize and rescaled with the pond after that.
  let fishes = [];
  let fishWidth = 0;
  let fishHeight = 0;
  let fishUnit = 0;

  const detectDebug = () => {
    if (debug !== null && debug !== undefined) {
      return !!debug;
    }

    try {
      if (typeof window !== 'undefined') {
        if (window.__nightTabPondDebug) {
          return true;
        }

        const search = window.location && window.location.search;

        if (search && /[?&]pondDebug=(1|true|on)(&|$)/i.test(search)) {
          return true;
        }
      }

      if (typeof window !== 'undefined' && window.localStorage && window.localStorage.getItem('pondDebug') === '1') {
        return true;
      }
    } catch (error) {
      return false;
    }

    return false;
  };

  let debugEnabled = detectDebug();
  const debugActive = () => {
    if (debugEnabled) {
      return true;
    }

    return pondDebugOverride === true;
  };

  // The pond uses the local clock for light-driven behaviour unless the
  // caller supplies its own hour source. The value is refreshed slowly so
  // the time-of-day arc can shift while a new tab stays open.
  let clockHour = 12;
  let clockHourCheckedAt = -Infinity;
  const currentHour = () => {
    if (typeof getHour === 'function') {
      const supplied = Number(getHour());

      return Number.isFinite(supplied) ? supplied : 12;
    }

    const wallNow = Date.now();

    if (wallNow - clockHourCheckedAt > 30000) {
      const date = new Date();

      clockHour = date.getHours() + date.getMinutes() / 60;
      clockHourCheckedAt = wallNow;
    }

    return clockHour;
  };

  const settings = () => normalizeBackgroundPond(getSettings());
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let palette = backgroundPondDefaultPalette;
  let canvasBackground = '';
  let fishScale = backgroundPondDefault.fishSize / 100;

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
    const length = unit * subject.size * fishScale;
    const direction = subject.heading;
    const c = cos(direction);
    const s = sin(direction);
    const beat = subject.beat;
    const depth = typeof subject.depth === 'number' ? subject.depth : .85;
    const speedFactor = typeof subject.speedFactor === 'number' ? subject.speedFactor : 1;
    const effort = typeof subject.tailEffort === 'number'
      ? min(1.25, max(0, subject.tailEffort))
      : (.42 + .58 * min(1.2, speedFactor));
    const turnBend = typeof subject.turnBend === 'number' ? subject.turnBend : 0;
    // The swim wave travels from nose to tail and grows towards the
    // tail; a hard turn straightens it a little while the body carves.
    const wave = (.16 + .34 * effort) * (1 - .3 * min(1, abs(turnBend)));
    const reachX = length * (.68 * abs(c) + .29 * abs(s));
    const reachY = length * (.68 * abs(s) + .29 * abs(c));

    grid(cx, cy, reachX, reachY, (x, y, u, v) => {
      // t runs from nose to tail.
      const t = .36 - (u * c + v * s) / length;
      if (t < 0 || t > 1.03) {
        return;
      }

      // The body is a bending spine rather than a rigid stamp: every
      // cross-section (silhouette, spots, fins, eye) is displaced from
      // the straight heading axis by the same lateral offset. The
      // travelling wave gives the living swim undulation, and the
      // turn arc curves the fish so its head leads into a turn and
      // its tail sweeps to the outside of it, as real fish do.
      const spine = wave * t * t * sin(beat - 5.4 * t) +
        .04 * t * cos(beat * .5 - 3.6 * t) -
        turnBend * .22 * t * t;
      const side = (v * c - u * s) / length - spine;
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

        if (wing > 0 && wing < 1 && b < half + .104 * sin(wing * PI) ** .65 * (1 + .18 * sin(beat * 1.3)) && b > half + .125 * max(0, wing - .46)) {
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

  const drawFood = () => {
    if (!env.food.length) {
      return;
    }

    for (const food of env.food) {
      if (!food || food.depleted || food.amount <= 0) {
        continue;
      }

      const pulse = .5 + .5 * sin(time * 2.6 + food.x * .07 + food.y * .05);
      const size = min(1, max(.35, food.amount));

      glyph(food.x, food.y, size > .7 ? 'o' : '.', palette.flowerCenter, .42 + .38 * pulse);
    }
  };

  const drawDebugOverlay = () => {
    if (!debugActive() || !fishes.length) {
      return;
    }

    const linesPerFish = 9;
    const lineHeight = max(9, min(13, Math.floor((height - 30) / (fishes.length * linesPerFish))));
    const panelHeight = 18 + fishes.length * lineHeight * linesPerFish;
    const panelWidth = min(820, width - 24);
    const fontSize = max(8, Math.min(lineHeight - 2, min(12, unit * .028)));

    ctx.save();
    ctx.globalAlpha = .82;
    ctx.fillStyle = 'rgba(12, 20, 18, .72)';
    ctx.fillRect(10, 10, panelWidth, min(panelHeight, height - 20));

    for (const fish of fishes) {
      const radius = fish.perceivedRadius || 0;
      const info = getPondFishDebugInfo(fish, fishes);

      ctx.globalAlpha = .2;
      ctx.strokeStyle = '#f8d97e';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(fish.x, fish.y, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = .55;
      ctx.beginPath();
      ctx.moveTo(fish.x, fish.y);
      ctx.lineTo(info.target ? info.target.x : fish.x, info.target ? info.target.y : fish.y);
      ctx.stroke();

      const steering = fish.steering;

      if (steering) {
        const vectorScale = 1;

        ctx.globalAlpha = .85;
        ctx.strokeStyle = '#8fe3ff';
        ctx.beginPath();
        ctx.moveTo(fish.x, fish.y);
        ctx.lineTo(fish.x + steering.desiredX * vectorScale, fish.y + steering.desiredY * vectorScale);
        ctx.stroke();

        ctx.strokeStyle = '#ff8f7a';
        ctx.beginPath();
        ctx.moveTo(fish.x, fish.y);
        ctx.lineTo(
          fish.x + (steering.avoidanceX + steering.socialX) * vectorScale,
          fish.y + (steering.avoidanceY + steering.socialY) * vectorScale
        );
        ctx.stroke();
      }
    }

    ctx.globalAlpha = .92;
    ctx.fillStyle = '#e9f3ee';
    ctx.font = `${fontSize}px Consolas, monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    let y = 16;

    for (const fish of fishes) {
      const info = getPondFishDebugInfo(fish, fishes);
      const needs = info.needs;
      const personality = info.personality;
      const sortedUtilities = Object.keys(info.utilities)
        .map((name) => [name, info.utilities[name]])
        .sort((a, b) => b[1] - a[1]);
      const utilityLines = [];

      for (let offset = 0; offset < sortedUtilities.length; offset += 5) {
        const chunk = sortedUtilities
          .slice(offset, offset + 5)
          .map(([name, value]) => name + ':' + value.toFixed(2))
          .join(' ');

        utilityLines.push('  util ' + chunk);
      }

      while (utilityLines.length < 3) {
        utilityLines.push('  util -');
      }

      const relations = info.relationships
        .slice()
        .sort((a, b) => b.familiarity + b.affinity - a.familiarity - a.affinity)
        .slice(0, 4)
        .map((relation) => 'f' + relation.fish + ' fam ' + relation.familiarity.toFixed(2) + ' aff ' + relation.affinity.toFixed(2))
        .join(', ');
      const recent = info.recentDecisions.slice(-2);

      while (recent.length < 2) {
        recent.unshift(null);
      }

      const lines = [
        `F${info.id} ${info.behavior} (${info.behaviorLabel}) r=${info.perceptionRadius.toFixed(0)}px target=${info.target ? info.target.x.toFixed(0) + ',' + info.target.y.toFixed(0) : 'none'} seen=${info.perceived.join(',') || '-'} companion=${info.companion === null ? '-' : 'f' + info.companion} reason="${info.reason}"`,
        `  needs hunger ${needs.hunger.toFixed(2)} energy ${needs.energy.toFixed(2)} stress ${needs.stress.toFixed(2)} safety ${needs.safety.toFixed(2)} social ${needs.social.toFixed(2)} curiosity ${needs.curiosity.toFixed(2)} explore ${needs.explore.toFixed(2)}`,
        `  traits cur ${personality.curiosity.toFixed(2)} soc ${personality.sociability.toFixed(2)} bold ${personality.boldness.toFixed(2)} en ${personality.energy.toFixed(2)} caut ${personality.cautiousness.toFixed(2)} play ${personality.playfulness.toFixed(2)} ind ${personality.independence.toFixed(2)} app ${personality.appetite.toFixed(2)}`,
        utilityLines[0],
        utilityLines[1],
        utilityLines[2],
        `  relationships ${relations || '-'}`,
        `  recent ${recent[0] ? recent[0].behavior + ' (' + recent[0].time.toFixed(1) + 's) "' + recent[0].reason + '"' : '-'}`,
        `  recent ${recent[1] ? recent[1].behavior + ' (' + recent[1].time.toFixed(1) + 's) "' + recent[1].reason + '"' : '-'}`
      ];

      for (const line of lines) {
        if (y + lineHeight > height - 8) {
          break;
        }

        ctx.fillText(line, 18, y);
        y += lineHeight;
      }

      if (y + lineHeight > height - 8) {
        break;
      }
    }

    ctx.restore();
  };

  const paint = () => {
    if (!width || !height || !dx || !dy) {
      return;
    }

    palette = currentPalette();
    fishScale = settings().fishSize / 100;
    applyPaletteBackground(palette.background);

    ctx.clearRect(0, 0, width, height);
    water();
    drawFood();
    for (const subject of fishes) {
      drawFish(subject);
    }

    for (const pad of backgroundPondLilies) {
      lily(pad.x, pad.y, pad.size, pad.angle, pad.flower);
    }

    drawDebugOverlay();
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

      if (env.food.length) {
        const scaleX = width / fishWidth;
        const scaleY = height / fishHeight;

        for (const food of env.food) {
          food.x *= scaleX;
          food.y *= scaleY;
        }
      }
    }

    env.width = width;
    env.height = height;
    env.unit = unit;
    env.time = time;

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
      env.time = time;
      env.hour = currentHour();
      mouse.active = now - mouse.updatedAt < 450;

      if (!mouse.active && mouse.speed > 0) {
        mouse.speed *= .72;

        if (mouse.speed < 1) {
          mouse.speed = 0;
        }
      }

      if (dt > 0 && fishes.length) {
        stepPondFishes(fishes, env, dt);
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

  const onPointerMove = (event) => {
    if (!shouldPlay()) {
      return;
    }

    const now = performance.now();
    const x = event.clientX;
    const y = event.clientY;
    const elapsed = (now - mouse.lastTime) / 1000;

    if (elapsed > 0 && elapsed < .5) {
      const distance = hypot(x - mouse.lastX, y - mouse.lastY);
      const speed = distance / elapsed;

      mouse.speed = mouse.speed * .35 + speed * .65;
    } else {
      mouse.speed = 0;
    }

    mouse.x = x;
    mouse.y = y;
    mouse.lastX = x;
    mouse.lastY = y;
    mouse.lastTime = now;
    mouse.updatedAt = now;
    mouse.active = true;
  };

  const onPointerLeave = () => {
    mouse.active = false;
    mouse.speed = 0;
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
    env.time = time;
    env.hour = currentHour();

    // The ripple is news to the fish too: nearby ones scatter and
    // the nearest curious one comes to investigate.
    if (fishes.length) {
      reactPondFishesToRipple(fishes, env, { x: event.clientX, y: event.clientY });
    }

    // A click on the open pond also drops a pinch of food where clicked.
    this.feed(event.clientX, event.clientY, 1);
  };

  // Drop a small pinch of food into the pond for fish to find. Coordinates
  // are in CSS pixels; without coordinates food lands near the centre.
  this.feed = (x, y, amount = 1) => {
    if (!width || !height) {
      return null;
    }

    const fx = Number.isFinite(x) ? x : width * .5;
    const fy = Number.isFinite(y) ? y : height * .5;
    const food = addPondFood(env, fx, fy, amount);

    if (food && isActive() && !frame) {
      paint();
    }

    return food;
  };

  this.setDebug = (value) => {
    debugEnabled = !!value;

    if (isActive()) {
      paint();
    }
  };

  this.getDebugInfo = () => {
    if (!fishes.length) {
      return [];
    }

    return fishes.map((fish) => getPondFishDebugInfo(fish, fishes));
  };

  Pond.setDebug = (value) => {
    pondDebugOverride = value === null || value === undefined ? null : !!value;
  };

  this.bind = {};

  this.bind.add = () => {
    window.addEventListener('resize', onResize);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
    document.addEventListener('visibilitychange', this.sync);
    reducedMotion.addEventListener('change', this.sync);
    resize();
    this.sync();
  };

  this.bind.remove = () => {
    window.removeEventListener('resize', onResize);
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove, { passive: true });
    window.removeEventListener('pointerleave', onPointerLeave, { passive: true });
    document.removeEventListener('visibilitychange', this.sync);
    reducedMotion.removeEventListener('change', this.sync);
    stop();
  };

};
