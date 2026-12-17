const backgroundPondDefault = {
  opacity: 100,
  speed: 100,
  animate: true,
  themeColors: false
};

// The original koi-newtab colours. An empty background leaves the pond
// wrap colour from the stylesheet showing through the canvas.
const backgroundPondDefaultPalette = {
  waterWave: '#a4a392',
  ripple: '#dedbd2',
  lilyRim: '#9bb17e',
  lilyBody: '#709265',
  flowerCenter: '#f8d97e',
  flowerLight: '#f6eafa',
  flowerMid: '#c094eb',
  flowerOutline: '#966fba',
  fishSpot: ['#f05a39', '#eaae43', '#d44127'],
  fishBody: '#e2ddd1',
  fishDark: '#787775',
  finLight: '#d9d5c9',
  finGold: '#eabe75',
  wing: '#dad6c6',
  finSecondary: '#ded8bf',
  eye: '#121212',
  background: ''
};

const backgroundPondLimits = {
  opacity: { min: 0, max: 100 },
  speed: { min: 0, max: 200 }
};

// Lily pads as fractions of the pond, shared by the renderer and by the
// fish, which steer around them and sometimes go to visit one.
const backgroundPondLilies = [
  { x: .43, y: .13, size: .277, angle: -1.55, flower: true },
  { x: .105, y: .46, size: .208, angle: -.98, flower: true },
  { x: .72, y: .854, size: .306, angle: -2.26, flower: false }
];

// One temperament per fish. Speeds are multiples of the pond unit (the
// same scale the fish are drawn at), turn rates are radians per second
// and accelerations are pond units per second squared. The big first
// fish is the slow, majestic one that pauses often; the gold second
// fish is quick, dart-prone and curious; the third is in between but
// shyer, so it flees ripples from further away.
const backgroundPondFishKinds = [
  { size: 1.06, cruise: .20, dart: .48, agility: 1.5, acceleration: .45, curiosity: .35, fleeRadius: .55, wander: .45, pauseChance: .20, pauseLength: 1.3 },
  { size: .85, cruise: .27, dart: .68, agility: 2.4, acceleration: .75, curiosity: .80, fleeRadius: .50, wander: .75, pauseChance: .10, pauseLength: .8 },
  { size: .82, cruise: .23, dart: .58, agility: 2.0, acceleration: .60, curiosity: .55, fleeRadius: .70, wander: .60, pauseChance: .15, pauseLength: 1 }
];

const clampPondValue = (value, limit, fallback) => {
  const number = typeof value === 'number' ? value : parseFloat(value);

  if (!Number.isFinite(number)) {
    return fallback;
  }

  return Math.min(limit.max, Math.max(limit.min, number));
};

const normalizeBackgroundPond = (pond) => {
  const source = pond && typeof pond === 'object' ? pond : {};

  return {
    opacity: clampPondValue(source.opacity, backgroundPondLimits.opacity, backgroundPondDefault.opacity),
    speed: clampPondValue(source.speed, backgroundPondLimits.speed, backgroundPondDefault.speed),
    animate: typeof source.animate === 'boolean' ? source.animate : backgroundPondDefault.animate,
    themeColors: typeof source.themeColors === 'boolean' ? source.themeColors : backgroundPondDefault.themeColors
  };
};

const getBackgroundPondSettings = (background) => normalizeBackgroundPond(background && background.pond);

// Preset themes, saved custom themes and settings saved before the pond
// background existed may not carry pond values yet. Filling them in here
// keeps every control and render path working with complete settings.
const ensureBackgroundPond = (background) => {
  if (!background || typeof background !== 'object') {
    return normalizeBackgroundPond();
  }

  background.pond = normalizeBackgroundPond(background.pond);

  return background.pond;
};

const pondNumber = (value, fallback) => {
  const number = typeof value === 'number' ? value : parseFloat(value);

  return Number.isFinite(number) ? number : fallback;
};

const clampPondNumber = (value, min, max) => Math.min(max, Math.max(min, value));

const pondHsl = (h, s, l) => {
  const hue = ((pondNumber(h, 0) % 360) + 360) % 360;
  const saturation = clampPondNumber(pondNumber(s, 0), 0, 100) / 100;
  const lightness = clampPondNumber(pondNumber(l, 0), 0, 100) / 100;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const segment = hue / 60;
  const x = chroma * (1 - Math.abs((segment % 2) - 1));
  const m = lightness - chroma / 2;

  let rgb;

  if (segment < 1) {
    rgb = [chroma, x, 0];
  } else if (segment < 2) {
    rgb = [x, chroma, 0];
  } else if (segment < 3) {
    rgb = [0, chroma, x];
  } else if (segment < 4) {
    rgb = [0, x, chroma];
  } else if (segment < 5) {
    rgb = [x, 0, chroma];
  } else {
    rgb = [chroma, 0, x];
  }

  return 'rgb(' + rgb.map((item) => { return Math.round((item + m) * 255); }).join(', ') + ')';
};

// Recolours the pond from the active theme: the accent drives the fish
// spots and flowers, the primary range drives lily pads, fish bodies and
// the water. Lightnesses are pinned to ranges that stay readable on the
// dark pond whatever the accent or contrast settings are, and each fish
// keeps its own lightness (and a hue neighbour for the gold fish) so the
// three koi stay distinct even with a greyscale theme.
const buildBackgroundPondPalette = (theme) => {
  const source = theme && typeof theme === 'object' ? theme : {};
  const accent = source.accent && typeof source.accent === 'object' ? source.accent : {};
  const primary = source.primary && typeof source.primary === 'object' ? source.primary : {};

  const accentHue = pondNumber(accent.h, pondNumber(primary.h, 221));
  const accentSaturation = pondNumber(accent.s, pondNumber(primary.s, 60));
  const accentLightness = pondNumber(accent.l, 50);
  const primaryHue = pondNumber(primary.h, accentHue);
  const primarySaturation = pondNumber(primary.s, 14);
  const contrastStart = pondNumber(primary.start, 17);
  const contrastEnd = pondNumber(primary.end, 83);
  const contrastMid = (contrastStart + contrastEnd) / 2;
  const lilySaturation = clampPondNumber(primarySaturation + 10, 0, 100);

  return {
    waterWave: pondHsl(primaryHue, primarySaturation, clampPondNumber(contrastMid + 8, 40, 65)),
    ripple: pondHsl(primaryHue, primarySaturation, clampPondNumber(contrastEnd - 4, 60, 92)),
    lilyRim: pondHsl(primaryHue, lilySaturation, clampPondNumber(contrastMid + 18, 45, 70)),
    lilyBody: pondHsl(primaryHue, lilySaturation, clampPondNumber(contrastMid + 2, 35, 58)),
    flowerCenter: pondHsl(accentHue, accentSaturation, 82),
    flowerLight: pondHsl(accentHue, accentSaturation * .35, 86),
    flowerMid: pondHsl(accentHue, accentSaturation, 68),
    flowerOutline: pondHsl(accentHue, accentSaturation, 52),
    fishSpot: [
      pondHsl(accentHue, accentSaturation, clampPondNumber(accentLightness + 5, 50, 65)),
      pondHsl(accentHue + 40, accentSaturation, clampPondNumber(accentLightness + 14, 58, 72)),
      pondHsl(accentHue - 40, accentSaturation, clampPondNumber(accentLightness - 8, 40, 55))
    ],
    fishBody: pondHsl(primaryHue, primarySaturation, clampPondNumber(contrastEnd, 65, 92)),
    fishDark: pondHsl(primaryHue, primarySaturation, clampPondNumber(contrastMid, 30, 60)),
    finLight: pondHsl(primaryHue, primarySaturation, clampPondNumber(contrastEnd - 10, 55, 85)),
    finGold: pondHsl(accentHue + 40, accentSaturation, clampPondNumber(accentLightness + 22, 62, 78)),
    wing: pondHsl(primaryHue, primarySaturation, clampPondNumber(contrastEnd - 6, 60, 88)),
    finSecondary: pondHsl(primaryHue, primarySaturation, clampPondNumber(contrastEnd - 8, 58, 86)),
    eye: pondHsl(primaryHue, primarySaturation, clampPondNumber(contrastStart, 0, 25)),
    background: pondHsl(primaryHue, primarySaturation, clampPondNumber(contrastStart, 0, 30))
  };
};

// Fish behaviour. Each fish is a small steering agent with a heading
// and a speed, so turning is an arc rather than a snap: it accelerates,
// brakes and turns at its own rates toward whatever it has decided to
// do next. Behaviour is a short-lived mode picked at random when the
// last one runs out or its destination is reached - cruising to a
// wandering waypoint, darting across the pond, hovering nearly still
// while it slowly looks around, following one of the other fish,
// paying a lily pad a visit, swimming a loop, or fleeing from (and
// the nearest fish investigating) a click ripple. Around all of that
// the fish keep a gentle distance from each other, slip around lily
// pads and turn away from the edges, so no two laps are ever the same.
// Positions and speeds are in pixels; `env.unit` scales every speed
// so the behaviour feels the same on any screen size, and the tail
// beat and depth stored on the fish follow the speed they end up at.

const pondFishConfig = (kind) => {
  return backgroundPondFishKinds[kind] || backgroundPondFishKinds[0];
};

const pondEnvOrDefault = (env) => {
  const source = env && typeof env === 'object' ? env : {};

  return {
    width: pondNumber(source.width, 1000),
    height: pondNumber(source.height, 800),
    unit: pondNumber(source.unit, 300),
    time: pondNumber(source.time, 0),
    lilies: Array.isArray(source.lilies) ? source.lilies : backgroundPondLilies
  };
};

const wrapPondAngle = (angle) => {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
};

// Room kept around the edges for a fish centre: targets stay inside
// the softer margin, and the position itself is hard-clamped inside
// the smaller one so a wing or a sudden dart cannot leave the pond.
const pondFishMargins = (env) => {
  return {
    x: Math.min(env.unit * .30, env.width * .16),
    y: Math.min(env.unit * .24, env.height * .14)
  };
};

const clampPondPoint = (point, env) => {
  const margins = pondFishMargins(env);

  return {
    x: env.width > margins.x * 2 ? clampPondNumber(point.x, margins.x, env.width - margins.x) : env.width / 2,
    y: env.height > margins.y * 2 ? clampPondNumber(point.y, margins.y, env.height - margins.y) : env.height / 2
  };
};

const pondRandomPoint = (env, rng) => {
  const margins = pondFishMargins(env);
  const inset = (length, margin) => {
    return length > margin * 2 ? margin + rng() * (length - margin * 2) : length / 2;
  };

  return { x: inset(env.width, margins.x), y: inset(env.height, margins.y) };
};

const startPondFishPause = (fish, env, rng, length) => {
  const config = pondFishConfig(fish.kind);

  fish.mode = 'pause';
  fish.modeTime = length * config.pauseLength;
  fish.targetKind = null;
  fish.loopPoints = null;
  fish.loopIndex = 0;
  fish.target = clampPondPoint({
    x: fish.x + Math.cos(fish.heading) * env.unit * .06,
    y: fish.y + Math.sin(fish.heading) * env.unit * .06
  }, env);
  fish.lookHeading = wrapPondAngle(fish.heading + (rng() * 2 - 1) * 2.1);
};

const choosePondFishBehaviour = (fish, fishes, env, rng) => {
  const config = pondFishConfig(fish.kind);
  const others = (Array.isArray(fishes) ? fishes : []).filter((other) => other !== fish);

  fish.targetKind = null;
  fish.loopPoints = null;
  fish.loopIndex = 0;

  // Never chain one hover straight into another.
  const pauseChance = fish.mode === 'pause' ? 0 : config.pauseChance;
  const dartEnd = pauseChance + .17;
  const followEnd = dartEnd + (others.length ? .11 : 0);
  const visitEnd = followEnd + (env.lilies.length ? .12 : 0);
  const loopEnd = visitEnd + .09;
  const roll = rng();

  if (roll < pauseChance) {
    startPondFishPause(fish, env, rng, 2 + rng() * 3.5);
    return fish;
  }

  if (roll < dartEnd) {
    // Dart to the farthest of a handful of sampled points.
    let target = null;
    let furthest = -1;

    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = pondRandomPoint(env, rng);
      const distance = Math.hypot(candidate.x - fish.x, candidate.y - fish.y);

      if (distance > furthest) {
        furthest = distance;
        target = candidate;
      }
    }

    fish.mode = 'dart';
    fish.modeTime = 3 + rng() * 3;
    fish.target = target;
    return fish;
  }

  if (roll < followEnd && others.length) {
    const followed = others[Math.floor(rng() * others.length)];

    fish.mode = 'follow';
    fish.modeTime = 4 + rng() * 5;
    fish.targetKind = fishes.indexOf(followed);
    fish.target = { x: followed.x, y: followed.y };
    return fish;
  }

  if (roll < visitEnd && env.lilies.length) {
    const lily = env.lilies[Math.floor(rng() * env.lilies.length)];
    const angle = rng() * Math.PI * 2;
    const distance = env.unit * lily.size * (1.2 + rng() * .3);

    fish.mode = 'visit';
    fish.modeTime = 9 + rng() * 5;
    fish.target = clampPondPoint({
      x: lily.x * env.width + Math.cos(angle) * distance,
      y: lily.y * env.height + Math.sin(angle) * distance
    }, env);
    return fish;
  }

  if (roll < loopEnd) {
    // Six waypoints around a circle just ahead of the fish, travelled
    // in whichever direction around it the fish is already facing.
    const radius = env.unit * (.20 + rng() * .11);
    const side = rng() < .5 ? -1 : 1;
    const centre = clampPondPoint({
      x: fish.x + Math.cos(fish.heading) * env.unit * .4 - Math.sin(fish.heading) * side * env.unit * .12,
      y: fish.y + Math.sin(fish.heading) * env.unit * .4 + Math.cos(fish.heading) * side * env.unit * .12
    }, env);
    const start = Math.atan2(fish.y - centre.y, fish.x - centre.x);
    const tangentX = -Math.sin(start);
    const tangentY = Math.cos(start);
    const direction = tangentX * Math.cos(fish.heading) + tangentY * Math.sin(fish.heading) >= 0 ? 1 : -1;

    fish.mode = 'circle';
    fish.modeTime = 7 + rng() * 4;
    fish.loopPoints = Array.from({ length: 6 }, (unused, index) => {
      const angle = start + direction * (index + 1) * Math.PI / 3;

      return clampPondPoint({
        x: centre.x + Math.cos(angle) * radius,
        y: centre.y + Math.sin(angle) * radius
      }, env);
    });
    fish.loopIndex = 0;
    fish.target = fish.loopPoints[0];
    return fish;
  }

  fish.mode = 'swim';
  fish.modeTime = 8 + rng() * 6;
  fish.target = pondRandomPoint(env, rng);

  return fish;
};

const createPondFish = (kind, env, rng = Math.random) => {
  const pond = pondEnvOrDefault(env);
  const config = pondFishConfig(kind);
  const starts = [
    { x: .27, y: .36, heading: .55 },
    { x: .68, y: .63, heading: Math.PI - .45 },
    { x: .54, y: .24, heading: Math.PI + .35 }
  ];
  const start = starts[((kind % starts.length) + starts.length) % starts.length];

  return {
    kind,
    size: config.size,
    x: start.x * pond.width,
    y: start.y * pond.height,
    heading: start.heading,
    lookHeading: start.heading,
    speed: pond.unit * config.cruise,
    speedFactor: 1,
    beat: rng() * Math.PI * 2,
    depth: .85,
    seed: rng() * 20 + kind * 7,
    mode: 'swim',
    modeTime: 5 + rng() * 4,
    target: clampPondPoint({ x: (1 - start.x) * pond.width, y: (1 - start.y) * pond.height }, pond),
    targetKind: null,
    loopPoints: null,
    loopIndex: 0
  };
};

const createPondFishes = (env, rng = Math.random) => {
  return [0, 1, 2].map((kind) => createPondFish(kind, env, rng));
};

const scalePondFishes = (fishes, from, to) => {
  if (!Array.isArray(fishes) || !from || !to || !from.width || !from.height || !to.width || !to.height) {
    return fishes;
  }

  const scaleX = to.width / from.width;
  const scaleY = to.height / from.height;
  const scaleSpeed = to.unit && from.unit ? to.unit / from.unit : 1;

  for (const fish of fishes) {
    fish.x *= scaleX;
    fish.y *= scaleY;
    fish.speed *= scaleSpeed;

    if (fish.target) {
      fish.target.x *= scaleX;
      fish.target.y *= scaleY;
    }

    if (Array.isArray(fish.loopPoints)) {
      for (const point of fish.loopPoints) {
        point.x *= scaleX;
        point.y *= scaleY;
      }
    }
  }

  return fishes;
};

const reactPondFishesToRipple = (fishes, env, point, rng = Math.random) => {
  const pond = pondEnvOrDefault(env);

  if (!Array.isArray(fishes) || !point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return fishes;
  }

  // The nearest fish that is not about to flee is the candidate
  // investigator; a fleeing fish nearby should not put anyone off.
  let nearest = null;
  let nearestDistance = Infinity;

  for (const fish of fishes) {
    const distance = Math.hypot(fish.x - point.x, fish.y - point.y);
    const fleeRadius = pond.unit * pondFishConfig(fish.kind).fleeRadius;

    if (distance >= fleeRadius && distance < nearestDistance) {
      nearestDistance = distance;
      nearest = fish;
    }
  }

  for (const fish of fishes) {
    const config = pondFishConfig(fish.kind);
    const distance = Math.hypot(fish.x - point.x, fish.y - point.y);

    if (distance < pond.unit * config.fleeRadius) {
      const awayX = distance > 1 ? (fish.x - point.x) / distance : Math.cos(fish.heading);
      const awayY = distance > 1 ? (fish.y - point.y) / distance : Math.sin(fish.heading);

      fish.mode = 'flee';
      fish.modeTime = 1 + rng() * 1.2;
      fish.targetKind = null;
      fish.loopPoints = null;
      fish.loopIndex = 0;
      fish.target = clampPondPoint({
        x: fish.x + awayX * pond.unit * .9,
        y: fish.y + awayY * pond.unit * .9
      }, pond);
    } else if (fish === nearest && rng() < config.curiosity) {
      fish.mode = 'investigate';
      fish.modeTime = 5 + rng() * 4;
      fish.targetKind = null;
      fish.loopPoints = null;
      fish.loopIndex = 0;
      fish.target = clampPondPoint({
        x: point.x + (rng() - .5) * pond.unit * .15,
        y: point.y + (rng() - .5) * pond.unit * .15
      }, pond);
    }
  }

  return fishes;
};

const stepPondFish = (fish, fishes, env, dt, rng = Math.random) => {
  const pond = pondEnvOrDefault(env);
  const config = pondFishConfig(fish.kind);
  const unit = pond.unit;
  const margins = pondFishMargins(pond);
  const time = pond.time;

  if (!Number.isFinite(dt) || dt <= 0) {
    return fish;
  }

  fish.modeTime -= dt;

  if (fish.modeTime <= 0) {
    choosePondFishBehaviour(fish, fishes, pond, rng);
  }

  if (fish.mode === 'follow' && (!Array.isArray(fishes) || !fishes[fish.targetKind] || fishes[fish.targetKind] === fish)) {
    choosePondFishBehaviour(fish, fishes, pond, rng);
  }

  // Reaching a destination ends most modes: a loop advances to its
  // next waypoint, a lily visit or a ripple investigation settles
  // into a short hover, and anything else simply chooses afresh.
  if (fish.target && fish.mode !== 'pause' && fish.mode !== 'flee' && fish.mode !== 'follow') {
    const distance = Math.hypot(fish.target.x - fish.x, fish.target.y - fish.y);
    const arrival = unit * (fish.mode === 'circle' ? .17 : .13);

    if (distance < arrival) {
      if (fish.mode === 'circle' && Array.isArray(fish.loopPoints)) {
        fish.loopIndex += 1;

        if (fish.loopIndex >= fish.loopPoints.length) {
          choosePondFishBehaviour(fish, fishes, pond, rng);
        } else {
          fish.target = fish.loopPoints[fish.loopIndex];
        }
      } else if (fish.mode === 'visit' || fish.mode === 'investigate') {
        startPondFishPause(fish, pond, rng, 1.4 + rng() * 2);
      } else {
        choosePondFishBehaviour(fish, fishes, pond, rng);
      }
    }
  }

  let targetPoint = fish.target;
  let speedFactor = config.cruise;
  let slowing = false;

  if (fish.mode === 'pause') {
    targetPoint = null;
  } else if (fish.mode === 'follow') {
    const followed = fishes[fish.targetKind];

    targetPoint = { x: followed.x, y: followed.y };
    slowing = true;
  } else if (fish.mode === 'flee') {
    speedFactor = config.dart * 1.05;
  } else if (fish.mode === 'dart') {
    speedFactor = config.dart;
  } else if (fish.mode === 'circle') {
    speedFactor = config.cruise * 1.18;
  } else if (fish.mode === 'visit' || fish.mode === 'investigate') {
    speedFactor = config.cruise * .9;
    slowing = true;
  } else {
    slowing = true;
  }

  let desiredSpeed = unit * speedFactor;
  let desiredX = 0;
  let desiredY = 0;

  if (fish.mode === 'pause') {
    const look = typeof fish.lookHeading === 'number' ? fish.lookHeading : fish.heading;

    desiredX = Math.cos(look) * unit * .025;
    desiredY = Math.sin(look) * unit * .025;
  } else if (targetPoint) {
    const dx = targetPoint.x - fish.x;
    const dy = targetPoint.y - fish.y;
    const distance = Math.hypot(dx, dy);

    if (distance > .001) {
      if (fish.mode === 'follow') {
        const followed = fishes[fish.targetKind];
        const gap = Math.max(0, distance - unit * .32);

        desiredSpeed = clampPondNumber((followed.speed || 0) + gap * 2, unit * .02, unit * config.cruise * 1.1);
      } else if (slowing) {
        desiredSpeed *= clampPondNumber(distance / (unit * .5), .22, 1);
      }

      desiredX = dx / distance * desiredSpeed;
      desiredY = dy / distance * desiredSpeed;
    }
  }

  // Wandering: a slow, per-fish weave layered over the route, strongest
  // while cruising and mostly gone while darting or fleeing.
  if (fish.mode !== 'pause' && fish.mode !== 'flee' && (desiredX || desiredY)) {
    const strength = config.wander * (fish.mode === 'dart' ? .35 : fish.mode === 'swim' ? 1 : .65);
    const angle = strength * (Math.sin(time * .83 + fish.seed * 12.7) * .7 + Math.sin(time * 1.71 + fish.seed * 6.1) * .35);
    const cosAngle = Math.cos(angle);
    const sinAngle = Math.sin(angle);
    const rotatedX = desiredX * cosAngle - desiredY * sinAngle;

    desiredY = desiredX * sinAngle + desiredY * cosAngle;
    desiredX = rotatedX;
  }

  // Keep a little personal space, unless the neighbour is the fish
  // being followed, in which case only avoid actually overlapping.
  if (Array.isArray(fishes)) {
    for (const other of fishes) {
      if (other === fish) {
        continue;
      }

      const dx = fish.x - other.x;
      const dy = fish.y - other.y;
      const distance = Math.hypot(dx, dy);
      const threshold = unit * (fish.mode === 'follow' && fishes[fish.targetKind] === other ? .2 : .34);

      if (distance < threshold) {
        const pushX = distance > .001 ? dx / distance : Math.cos(fish.seed);
        const pushY = distance > .001 ? dy / distance : Math.sin(fish.seed);
        const push = (1 - (distance > .001 ? distance : 0) / threshold) * unit * .4;

        desiredX += pushX * push;
        desiredY += pushY * push;
      }
    }
  }

  // Slip around lily pads: pushed out radially and nudged sideways
  // along the way the fish is already heading, so it curves around
  // a pad instead of bouncing off it. Gentler while visiting one.
  const lilyStrength = fish.mode === 'visit' ? .3 : 1;

  for (const lily of pond.lilies) {
    const centreX = lily.x * pond.width;
    const centreY = lily.y * pond.height;
    const radius = unit * lily.size;
    const influence = radius * 1.22;
    const dx = fish.x - centreX;
    const dy = fish.y - centreY;
    const distance = Math.hypot(dx, dy);

    if (distance < influence && distance > .001) {
      const force = (1 - distance / influence) * lilyStrength;
      let tangentX = -dy / distance;
      let tangentY = dx / distance;

      if (tangentX * Math.cos(fish.heading) + tangentY * Math.sin(fish.heading) < 0) {
        tangentX = -tangentX;
        tangentY = -tangentY;
      }

      desiredX += ((dx / distance) * force * .9 + tangentX * force * .55) * unit * .38;
      desiredY += ((dy / distance) * force * .9 + tangentY * force * .55) * unit * .38;
    }
  }

  // Soft walls: the closer an edge gets, the harder the push inward.
  const wallBand = unit * .5;

  if (fish.x < margins.x + wallBand) {
    desiredX += clampPondNumber((margins.x + wallBand - fish.x) / wallBand, 0, 1.4) * unit * .5;
  }

  if (fish.x > pond.width - margins.x - wallBand) {
    desiredX -= clampPondNumber((fish.x - (pond.width - margins.x - wallBand)) / wallBand, 0, 1.4) * unit * .5;
  }

  if (fish.y < margins.y + wallBand) {
    desiredY += clampPondNumber((margins.y + wallBand - fish.y) / wallBand, 0, 1.4) * unit * .5;
  }

  if (fish.y > pond.height - margins.y - wallBand) {
    desiredY -= clampPondNumber((fish.y - (pond.height - margins.y - wallBand)) / wallBand, 0, 1.4) * unit * .5;
  }

  const desiredMagnitude = Math.hypot(desiredX, desiredY);
  const maxSpeed = fish.mode === 'pause' ? unit * .12 : unit * config.dart * 1.12;
  const desiredHeading = fish.mode === 'pause' && desiredMagnitude <= unit * .1
    ? (typeof fish.lookHeading === 'number' ? fish.lookHeading : fish.heading)
    : desiredMagnitude > .001 ? Math.atan2(desiredY, desiredX) : fish.heading;
  const desiredSpeedTarget = Math.min(desiredMagnitude, maxSpeed);
  const turnRate = config.agility * (fish.mode === 'pause' ? .35 : fish.mode === 'dart' || fish.mode === 'flee' ? 1.15 : 1);
  const turn = wrapPondAngle(desiredHeading - fish.heading);
  const acceleration = unit * config.acceleration * (desiredSpeedTarget > fish.speed ? 1.4 : 1.8);

  fish.heading += clampPondNumber(turn, -turnRate * dt, turnRate * dt);
  fish.speed += clampPondNumber(desiredSpeedTarget - fish.speed, -acceleration * dt, acceleration * dt);

  if (fish.speed < 0) {
    fish.speed = 0;
  }

  fish.x += Math.cos(fish.heading) * fish.speed * dt;
  fish.y += Math.sin(fish.heading) * fish.speed * dt;

  const hardMarginX = Math.min(unit * .22, pond.width * .12);
  const hardMarginY = Math.min(unit * .18, pond.height * .12);

  fish.x = pond.width > hardMarginX * 2 ? clampPondNumber(fish.x, hardMarginX, pond.width - hardMarginX) : pond.width / 2;
  fish.y = pond.height > hardMarginY * 2 ? clampPondNumber(fish.y, hardMarginY, pond.height - hardMarginY) : pond.height / 2;

  // The tail beat follows the swimming speed - barely sculling while
  // hovering, then faster and harder the quicker the fish is moving -
  // and the depth drifts with time, a touch fainter in a hover and a
  // touch clearer in a dart or a flee.
  fish.speedFactor = fish.speed / (unit * config.cruise);
  fish.beat += dt * (.85 + 1.75 * Math.min(fish.speedFactor, 2.2));
  fish.depth = clampPondNumber(
    .84 + .13 * Math.sin(time * .27 + fish.seed * 17) + (fish.mode === 'dart' || fish.mode === 'flee' ? .07 : fish.mode === 'pause' ? -.09 : 0),
    .62,
    .98
  );

  return fish;
};

const stepPondFishes = (fishes, env, dt, rng = Math.random) => {
  if (!Array.isArray(fishes)) {
    return fishes;
  }

  for (const fish of fishes) {
    stepPondFish(fish, fishes, env, dt, rng);
  }

  return fishes;
};

module.exports = {
  backgroundPondDefault,
  backgroundPondLimits,
  backgroundPondDefaultPalette,
  backgroundPondLilies,
  backgroundPondFishKinds,
  normalizeBackgroundPond,
  getBackgroundPondSettings,
  ensureBackgroundPond,
  buildBackgroundPondPalette,
  createPondFish,
  createPondFishes,
  stepPondFish,
  stepPondFishes,
  scalePondFishes,
  reactPondFishesToRipple
};
