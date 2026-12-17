const assert = require('node:assert/strict');
const test = require('node:test');
const {
  backgroundPondDefault,
  backgroundPondDefaultPalette,
  backgroundPondLilies,
  backgroundPondFishKinds,
  normalizeBackgroundPond,
  getBackgroundPondSettings,
  ensureBackgroundPond,
  buildBackgroundPondPalette,
  createPondFishes,
  stepPondFishes,
  scalePondFishes,
  reactPondFishesToRipple
} = require('../src/component/backgroundPond/index.cjs');

test('defaults pond settings when none are saved yet', () => {
  assert.deepEqual(normalizeBackgroundPond(undefined), backgroundPondDefault);
  assert.deepEqual(normalizeBackgroundPond({}), backgroundPondDefault);
  assert.deepEqual(getBackgroundPondSettings({}), backgroundPondDefault);
  assert.deepEqual(getBackgroundPondSettings(undefined), backgroundPondDefault);
});

test('keeps valid pond settings and clamps numeric ranges', () => {
  assert.deepEqual(
    normalizeBackgroundPond({ opacity: 40, speed: 150, fishSize: 130, animate: false, themeColors: true }),
    { opacity: 40, speed: 150, fishSize: 130, animate: false, themeColors: true }
  );
  assert.deepEqual(
    normalizeBackgroundPond({ opacity: -10, speed: 999, fishSize: 999, animate: 'yes', themeColors: 'yes' }),
    { opacity: 0, speed: 200, fishSize: 200, animate: true, themeColors: false }
  );
  assert.deepEqual(
    normalizeBackgroundPond({ opacity: 'nope', speed: NaN, fishSize: 'nope', animate: 0 }),
    backgroundPondDefault
  );
  assert.equal(normalizeBackgroundPond({ fishSize: 10 }).fishSize, 50);
  assert.equal(normalizeBackgroundPond({ fishSize: 175 }).fishSize, 175);
});

test('fills pond settings into backgrounds from presets and older saves', () => {
  const presetBackground = { type: 'theme', image: {}, video: {} };
  const pond = ensureBackgroundPond(presetBackground);

  assert.deepEqual(pond, backgroundPondDefault);
  assert.deepEqual(presetBackground.pond, backgroundPondDefault);

  const savedBackground = { pond: { opacity: 25 } };

  assert.deepEqual(ensureBackgroundPond(savedBackground), { opacity: 25, speed: 100, fishSize: 100, animate: true, themeColors: false });
});

test('reading settings does not mutate the saved background', () => {
  const background = { type: 'pond' };

  getBackgroundPondSettings(background);

  assert.deepEqual(background, { type: 'pond' });
});

test('keeps the original koi colours as the default palette', () => {
  assert.equal(backgroundPondDefault.themeColors, false);
  assert.deepEqual(backgroundPondDefaultPalette.fishSpot, ['#f05a39', '#eaae43', '#d44127']);
  assert.equal(backgroundPondDefaultPalette.lilyBody, '#709265');
  assert.equal(backgroundPondDefaultPalette.background, '');
});

test('builds a pond palette from the theme accent and primary range', () => {
  const palette = buildBackgroundPondPalette({
    accent: { h: 0, s: 100, l: 50 },
    primary: { h: 240, s: 50, start: 10, end: 90 }
  });

  // Accent red at a readable lightness drives the first fish and flowers.
  assert.equal(palette.fishSpot[0], 'rgb(255, 26, 26)');
  assert.equal(palette.flowerMid, 'rgb(255, 92, 92)');
  // Primary blue drives lilies, bodies and water.
  assert.equal(palette.lilyBody, 'rgb(59, 59, 206)');
  assert.equal(palette.fishBody, 'rgb(217, 217, 242)');
  assert.equal(palette.background, 'rgb(13, 13, 38)');
  // Every colour is a complete rgb() value canvas can use directly.
  assert.match(palette.waterWave, /^rgb\(\d+, \d+, \d+\)$/);
  assert.equal(palette.fishSpot.length, 3);
});

test('theme palette follows hue changes and stays greyscale for greyscale themes', () => {
  const red = buildBackgroundPondPalette({ accent: { h: 0, s: 100, l: 50 }, primary: { h: 240, s: 50, start: 10, end: 90 } });
  const blue = buildBackgroundPondPalette({ accent: { h: 240, s: 100, l: 50 }, primary: { h: 240, s: 50, start: 10, end: 90 } });

  assert.notEqual(red.fishSpot[0], blue.fishSpot[0]);

  const mono = buildBackgroundPondPalette({ accent: { h: 0, s: 0, l: 80 }, primary: { h: 0, s: 0, start: 0, end: 100 } });

  for (const color of mono.fishSpot) {
    const [r, g, b] = color.match(/\d+/g).map(Number);
    assert.equal(r, g);
    assert.equal(g, b);
  }

  // The three fish still differ in lightness without any hue.
  assert.equal(new Set(mono.fishSpot).size, 3);
});

// Deterministic random source so simulated ponds are reproducible.
const seededRandom = (seed) => {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const simulatedPond = (seed) => {
  const rng = seededRandom(seed);

  return {
    rng,
    env: { width: 1200, height: 800, unit: 300, time: 0, lilies: backgroundPondLilies },
    fishes: createPondFishes({ width: 1200, height: 800, unit: 300 }, rng)
  };
};

const stepSimulatedPond = (pond, seconds) => {
  const steps = Math.round(seconds * 24);

  for (let step = 0; step < steps; step++) {
    pond.env.time += 1 / 24;
    stepPondFishes(pond.fishes, pond.env, 1 / 24, pond.rng);
  }
};

test('creates three fish with their own sizes and temperaments', () => {
  const { fishes } = simulatedPond(1);

  assert.equal(fishes.length, 3);
  assert.deepEqual(fishes.map((fish) => fish.kind), [0, 1, 2]);

  for (const [index, fish] of fishes.entries()) {
    assert.equal(fish.size, backgroundPondFishKinds[index].size);
    assert.ok(fish.x >= 0 && fish.x <= 1200);
    assert.ok(fish.y >= 0 && fish.y <= 800);
    assert.ok(fish.speed > 0);
  }

  // The kinds are not interchangeable: the gold fish is the quickest.
  assert.ok(backgroundPondFishKinds[1].dart > backgroundPondFishKinds[0].dart);
  assert.ok(backgroundPondFishKinds[1].curiosity > backgroundPondFishKinds[0].curiosity);
});

test('fish stay in the pond and change behaviour over a long swim', () => {
  const pond = simulatedPond(7);
  const starts = pond.fishes.map((fish) => ({ x: fish.x, y: fish.y }));
  const modes = new Set(pond.fishes.map((fish) => fish.mode));
  const speeds = new Set();

  for (let second = 0; second < 120; second++) {
    stepSimulatedPond(pond, 1);

    for (const fish of pond.fishes) {
      assert.ok(Number.isFinite(fish.x) && Number.isFinite(fish.y));
      assert.ok(fish.x >= 0 && fish.x <= pond.env.width, `fish ${fish.kind} left on the left/right at x=${fish.x}`);
      assert.ok(fish.y >= 0 && fish.y <= pond.env.height, `fish ${fish.kind} left at y=${fish.y}`);
      assert.ok(fish.speed >= 0);
      assert.ok(fish.depth >= .62 && fish.depth <= .98);
      modes.add(fish.mode);
      speeds.add(Math.round(fish.speed));
    }
  }

  // They have actually travelled, varied their speed (hovering is
  // allowed to be slow) and done more than one thing along the way.
  pond.fishes.forEach((fish, index) => {
    const travelled = Math.hypot(fish.x - starts[index].x, fish.y - starts[index].y);
    assert.ok(travelled > 100 || fish.mode === 'pause', `fish ${fish.kind} barely moved`);
  });
  assert.ok(modes.size >= 3, `expected several behaviours, saw ${[...modes].join(', ')}`);
  assert.ok(speeds.size >= 4, `expected varied speeds, saw ${[...speeds].join(', ')}`);
});

test('a fish near a ripple flees it and the nearest far fish investigates', () => {
  const pond = simulatedPond(11);
  const [near, far] = pond.fishes;

  near.x = 500;
  near.y = 400;
  far.x = 980;
  far.y = 650;
  pond.fishes[2].x = 100;
  pond.fishes[2].y = 100;

  const calm = () => 0.1;
  const before = Math.hypot(near.x - 560, near.y - 400);

  reactPondFishesToRipple(pond.fishes, pond.env, { x: 560, y: 400 }, calm);

  assert.equal(near.mode, 'flee');
  assert.equal(far.mode, 'investigate');
  assert.ok(Math.hypot(far.target.x - 560, far.target.y - 400) < pond.env.unit * .2);

  stepSimulatedPond(pond, 1.5);
  assert.ok(Math.hypot(near.x - 560, near.y - 400) > before, 'fleeing fish should move away from the ripple');
});

test('following fish keep to a sensible following distance', () => {
  const pond = simulatedPond(23);
  const [leader, follower] = pond.fishes;

  leader.x = 400;
  leader.y = 400;
  leader.heading = 0;
  leader.speed = pond.env.unit * .2;
  follower.x = 400;
  follower.y = 400 + pond.env.unit * .55;
  follower.mode = 'follow';
  follower.modeTime = 30;
  follower.targetKind = 0;

  stepSimulatedPond(pond, 3);

  const gap = Math.hypot(leader.x - follower.x, leader.y - follower.y);
  assert.ok(gap < pond.env.unit * 1.2, `follower fell too far behind: ${gap}`);
});

test('rescaling keeps fish and their targets inside the new pond', () => {
  const pond = simulatedPond(31);

  stepSimulatedPond(pond, 5);
  scalePondFishes(pond.fishes, { width: 1200, height: 800, unit: 300 }, { width: 600, height: 400, unit: 150 });

  pond.env = { ...pond.env, width: 600, height: 400, unit: 150 };
  stepSimulatedPond(pond, 2);

  for (const fish of pond.fishes) {
    assert.ok(fish.x >= 0 && fish.x <= 600);
    assert.ok(fish.y >= 0 && fish.y <= 400);
  }
});

test('builds a complete palette when theme values are missing or invalid', () => {
  for (const palette of [buildBackgroundPondPalette(), buildBackgroundPondPalette({ accent: { h: 'x' }, primary: null })]) {
    assert.equal(Object.keys(palette).length, Object.keys(backgroundPondDefaultPalette).length);
    assert.equal(palette.fishSpot.length, 3);
    assert.match(palette.background, /^rgb\(/);
  }
});
