const assert = require('node:assert/strict');
const test = require('node:test');
const {
  backgroundPondLilies,
  createPondFish,
  createPondFishes,
  createPondPersonality,
  stepPondFishes,
  reactPondFishesToRipple,
  addPondFood,
  computePondFishUtilities,
  getPondFishDebugInfo,
  pondLightLevel,
  pondFishTraitNames,
  pondFishNeedNames,
  pondBehaviorNames
} = require('../src/component/backgroundPond/index.cjs');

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

const makeEnv = (extra = {}) => ({
  width: 1200,
  height: 800,
  unit: 300,
  time: 0,
  hour: 12,
  lilies: backgroundPondLilies,
  food: [],
  ...extra
});

const runSteps = (env, fishes, rng, seconds, onStep) => {
  const dt = 1 / 24;
  const steps = Math.round(seconds * 24);

  for (let i = 0; i < steps; i++) {
    env.time += dt;
    stepPondFishes(fishes, env, dt, rng);

    if (onStep) {
      onStep(i, dt);
    }
  }
};

test('fish keep persistent personalities that shape competing utilities', () => {
  const env = makeEnv();
  const rng = seededRandom(42);
  const fishes = createPondFishes(env, rng);
  const snapshot = fishes.map((fish) => ({ ...fish.personality }));

  for (const fish of fishes) {
    assert.deepEqual(Object.keys(fish.personality).sort(), [...pondFishTraitNames].sort());
    assert.deepEqual(Object.keys(fish.needs).sort(), [...pondFishNeedNames].sort());
    assert.deepEqual(Object.keys(fish.utilities).sort(), [...pondBehaviorNames].sort());

    for (const trait of pondFishTraitNames) {
      assert.ok(fish.personality[trait] >= .06 && fish.personality[trait] <= .98);
    }
  }

  // Two fish of the same kind still differ because of seeded trait jitter.
  const first = createPondPersonality(0, seededRandom(1));
  const second = createPondPersonality(0, seededRandom(2));

  assert.notDeepEqual(first, second);

  runSteps(env, fishes, rng, 40);
  assert.deepEqual(fishes.map((fish) => fish.personality), snapshot);

  // Build two same-kind fish with opposite temperaments but identical state
  // so the differences in utility scores come from personality alone.
  const base = createPondFish(0, env, seededRandom(1), 0);
  const baseNeeds = {
    hunger: .8,
    energy: .8,
    stress: .1,
    safety: .8,
    curiosity: .8,
    social: .8,
    explore: .8
  };
  const utilityFor = (traits) => {
    const fish = createPondFish(0, env, seededRandom(1), 0);

    Object.assign(fish.personality, base.personality, traits);
    Object.assign(fish.needs, baseNeeds);
    fish.contextThreatIntensity = .8;
    fish.contextThreatX = fish.x + 100;
    fish.contextThreatY = fish.y;
    fish.contextInterestIntensity = .8;
    fish.contextInterestX = fish.x + 100;
    fish.contextInterestY = fish.y;
    fish.currentComfort = .1;
    fish.crowding = .1;
    fish.perceived = [];
    fish.companion = null;

    return computePondFishUtilities(fish, [fish], env, { light: pondLightLevel(21) });
  };
  const cautious = utilityFor({
    cautiousness: .95,
    boldness: .1,
    curiosity: .2,
    playfulness: .1,
    energy: .1,
    sociability: .1,
    independence: .9,
    appetite: .1
  });
  const bold = utilityFor({
    cautiousness: .1,
    boldness: .95,
    curiosity: .95,
    playfulness: .95,
    energy: .95,
    sociability: .95,
    independence: .1,
    appetite: .95
  });

  assert.ok(cautious.flee > bold.flee, 'cautious fish should weigh fleeing more heavily');
  assert.ok(bold.investigate > cautious.investigate * 2, 'curious bold fish should investigate more');
  assert.ok(bold.play > cautious.play * 2, 'playful fish should want to play more');
  assert.ok(bold.dart > cautious.dart * 2, 'energetic fish should burst more often');
  assert.ok(cautious.explore > bold.explore, 'independent fish should weight exploring more');
  assert.ok(bold.forage > cautious.forage, 'appetite should raise foraging drive');
});

test('needs evolve, startles spike stress and recovery is gradual', () => {
  const env = makeEnv();
  const rng = seededRandom(11);
  const fishes = createPondFishes(env, rng);
  const [near, far, other] = fishes;
  const initialHunger = near.needs.hunger;

  near.x = 500;
  near.y = 400;
  far.x = 980;
  far.y = 650;
  other.x = 100;
  other.y = 100;

  reactPondFishesToRipple(fishes, env, { x: 560, y: 400 }, () => .1);

  assert.equal(near.mode, 'flee');
  assert.equal(far.mode, 'investigate');
  assert.ok(near.needs.stress > .5);
  assert.ok(near.needs.safety < .7);

  const peakStress = near.needs.stress;
  const seen = new Set(fishes.map((fish) => fish.mode));

  runSteps(env, fishes, rng, 20, () => {
    for (const fish of fishes) {
      seen.add(fish.mode);
    }
  });

  assert.ok(near.needs.stress < peakStress * .6, 'stress should decay after the disturbance');
  assert.notEqual(near.mode, 'flee', 'a fish should leave flight once the startle fades');
  assert.ok(seen.has('investigate'));
  assert.ok(seen.has('recover') || seen.has('explore') || seen.has('pause') || seen.has('forage'));
  assert.ok(near.needs.hunger > initialHunger, 'hunger should slowly rise over time');

  for (const fish of fishes) {
    for (const need of pondFishNeedNames) {
      assert.ok(fish.needs[need] >= 0 && fish.needs[need] <= 1, `${need} out of range`);
    }
  }
});

test('perception is limited and directional, while ripples are felt all around', () => {
  const env = makeEnv({ width: 2000, height: 1200 });
  const rng = seededRandom(5);
  const self = createPondFish(0, env, rng, 0);
  const other = createPondFish(1, env, rng, 1);

  self.x = 1000;
  self.y = 600;
  self.heading = 0;
  other.x = self.x - self.perceivedRadius * .82;
  other.y = self.y;
  self.brainTimer = 0;

  stepPondFishes([self, other], env, 1 / 24, rng);
  assert.equal(self.perceived.length, 0, 'a fish behind the viewer should go unnoticed');

  self.x = 1000;
  self.y = 600;
  self.heading = 0;
  self.brainTimer = 0;
  other.x = self.x + self.perceivedRadius * .82;
  other.y = self.y;
  stepPondFishes([self, other], env, 1 / 24, rng);
  assert.equal(self.perceived.length, 1, 'a fish ahead within the radius should be perceived');

  // A ripple is felt by nearby fish even from outside their forward cone.
  const pond = createPondFishes(makeEnv(), seededRandom(11));

  pond[0].x = 500;
  pond[0].y = 400;
  pond[1].x = 980;
  pond[1].y = 650;
  pond[2].x = 100;
  pond[2].y = 100;
  reactPondFishesToRipple(pond, makeEnv(), { x: 560, y: 400 }, () => .1);
  assert.equal(pond[0].mode, 'flee');

  // Curious kinds have a wider perceptive radius than calm ones.
  const calm = createPondFishes(makeEnv(), seededRandom(1));
  assert.ok(calm[1].perceivedRadius > calm[0].perceivedRadius);
});

test('repeated harmless mouse movement is remembered and habituated', () => {
  const env = makeEnv();
  const rng = seededRandom(9);
  const fish = createPondFish(0, env, rng, 0);
  const mouse = { x: 0, y: 0, speed: 600, active: true, updatedAt: 0 };
  const samples = [];

  env.mouse = mouse;
  fish.x = 600;
  fish.y = 400;

  for (let i = 0; i < 8; i++) {
    env.time += 1.5;
    mouse.x = fish.x + env.unit * .45;
    mouse.y = fish.y;
    fish.x = 600;
    fish.y = 400;
    fish.brainTimer = 0;
    stepPondFishes([fish], env, 1 / 24, rng);

    const entry = fish.memory.habituation.find((item) => item.key.startsWith('mouse:'));

    samples.push({
      habituation: entry ? entry.value : 0,
      interest: fish.contextInterestIntensity,
      events: fish.memory.events.length
    });
  }

  assert.ok(samples[0].habituation > 0);
  assert.ok(samples[4].habituation > samples[0].habituation, 'habituation should build with repetition');
  assert.ok(samples[4].habituation > .7);
  assert.ok(samples[samples.length - 1].interest < samples[0].interest * .6, 'repeated harmless movement should draw less interest');
  assert.ok(fish.needs.stress < .2, 'a harmless mouse pass should not cause lasting alarm');
});

test('food is seen, remembered, eaten and forgotten over time', () => {
  const env = makeEnv();
  const rng = seededRandom(4);
  const fish = createPondFish(1, env, rng, 0);

  fish.x = 500;
  fish.y = 400;
  fish.heading = 0;
  fish.mode = 'swim';
  fish.modeTime = 5;
  fish.brainTimer = 0;
  fish.needs.hunger = .75;

  const food = addPondFood(env, fish.x + env.unit * .8, fish.y, 1);

  assert.equal(food.amount, 1);
  assert.equal(addPondFood({}, NaN, 0, 1), null);

  stepPondFishes([fish], env, 1 / 24, rng);
  assert.equal(fish.memory.food.length, 1);
  assert.ok(fish.contextFoodStrength > .1);
  assert.equal(fish.contextFoodSource, food);

  // If the food disappears before arrival, the fish still heads for where it
  // last saw it, then forgets the stale memory.
  env.food.length = 0;
  fish.brainTimer = 0;
  fish.mode = 'swim';
  fish.modeTime = 0;
  stepPondFishes([fish], env, 1 / 24, rng);
  assert.equal(fish.mode, 'forage');
  assert.ok(Math.hypot(fish.target.x - (fish.x + env.unit * .8), fish.target.y - fish.y) < env.unit * 1.2);

  env.time += 60;
  fish.brainTimer = 0;
  stepPondFishes([fish], env, 1 / 24, rng);
  assert.equal(fish.memory.food.length, 0);
  assert.ok(fish.contextFoodStrength <= .05);

  // Real food is approached and eaten until the pinch is depleted.
  const eatEnv = makeEnv();
  const eatRng = seededRandom(4);
  const eater = createPondFish(1, eatEnv, eatRng, 0);
  const pinch = addPondFood(eatEnv, 600, 400, 1);

  eater.x = 500;
  eater.y = 400;
  eater.heading = 0;
  eater.mode = 'swim';
  eater.modeTime = 5;
  eater.needs.hunger = .9;

  const startHunger = eater.needs.hunger;
  let sawForage = false;

  runSteps(eatEnv, [eater], eatRng, 30, () => {
    if (eater.mode === 'forage' && eater.contextFoodSource === pinch) {
      sawForage = true;
    }
  });

  assert.ok(sawForage, 'a hungry fish should switch to foraging for visible food');
  assert.equal(pinch.depleted, true);
  assert.equal(pinch.amount, 0);
  assert.ok(eater.needs.hunger < startHunger - .25, 'eating should reduce hunger');
});

test('relationships build familiarity, preferred companions are chosen, and groups disperse', () => {
  const env = makeEnv();
  const rng = seededRandom(31);
  const fishes = createPondFishes(env, rng);
  const [a, b, c] = fishes;

  // Keep A and B together while C stays far away to build familiarity.
  for (let i = 0; i < 24 * 20; i++) {
    env.time += 1 / 24;
    a.x = 500;
    a.y = 400;
    a.heading = 0;
    b.x = 560;
    b.y = 410;
    b.heading = 0;
    c.x = 1100;
    c.y = 700;
    c.heading = 0;
    stepPondFishes(fishes, env, 1 / 24, rng);
  }

  const relationAB = a.relationships.get(b);
  const relationAC = a.relationships.get(c);

  assert.ok(relationAB && relationAB.familiarity > .5);
  assert.ok(relationAB.affinity >= 0 && relationAB.affinity <= 1);
  assert.ok(relationAB.familiarity > (relationAC ? relationAC.familiarity : 0));

  // Bring C close: familiarity should make B the preferred companion.
  c.x = 540;
  c.y = 420;
  a.brainTimer = 0;
  stepPondFishes(fishes, env, 1 / 24, rng);
  assert.equal(a.companion, b);

  // With plenty of company, groups form, last a bounded time and dissolve.
  const groupEnv = makeEnv();
  const groupRng = seededRandom(7);
  const groupFishes = createPondFishes(groupEnv, groupRng);
  const groupEntered = groupFishes.map(() => 0);
  const groupRun = groupFishes.map(() => 0);
  const maxGroupRun = groupFishes.map(() => 0);
  const previousModes = groupFishes.map((fish) => fish.mode);
  let sameModeFrames = 0;

  runSteps(groupEnv, groupFishes, groupRng, 120, (step, dt) => {
    groupFishes.forEach((fish, index) => {
      if (fish.mode === 'group') {
        if (previousModes[index] !== 'group') {
          groupEntered[index] += 1;
        }

        groupRun[index] += dt;
        maxGroupRun[index] = Math.max(maxGroupRun[index], groupRun[index]);
      } else {
        groupRun[index] = 0;
      }

      previousModes[index] = fish.mode;
    });

    if (groupFishes.every((fish) => fish.mode === groupFishes[0].mode)) {
      sameModeFrames += 1;
    }
  });

  assert.ok(groupEntered.reduce((sum, count) => sum + count, 0) > 0, 'fish should form groups');
  assert.ok(groupEntered.some((count) => count >= 2), 'fish should join and leave groups more than once');
  assert.ok(Math.max(...maxGroupRun) <= 8.2, 'groups should disperse rather than persist forever');
  assert.ok(sameModeFrames < 120 * 24 * .5, 'fish should not all stay permanently synchronized');

  // Crowding and stress raise the utility of avoiding others.
  const alone = createPondFish(0, env, seededRandom(8), 0);
  const crowded = createPondFish(0, env, seededRandom(8), 0);

  Object.assign(alone.needs, { hunger: .3, energy: .7, stress: 0, safety: .9, curiosity: .4, social: .3, explore: .4 });
  Object.assign(crowded.needs, alone.needs, { stress: .7 });
  crowded.crowding = .8;
  crowded.perceived = [b, c];

  const aloneUtilities = computePondFishUtilities(alone, [alone], env, { light: pondLightLevel(12) });
  const crowdedUtilities = computePondFishUtilities(crowded, [crowded, b, c], env, { light: pondLightLevel(12) });

  assert.ok(crowdedUtilities.avoid > aloneUtilities.avoid + .2);
});

test('single fish, small groups and crowded ponds stay smooth and inside bounds', () => {
  // Single fish: no social behaviours without companions, plenty of variety.
  {
    const env = makeEnv();
    const rng = seededRandom(3);
    const fish = createPondFish(1, env, rng, 0);
    const fishes = [fish];
    const modes = new Set();
    let maxTurn = 0;
    let lastHeading = fish.heading;

    runSteps(env, fishes, rng, 120, (step, dt) => {
      modes.add(fish.mode);
      const turn = Math.abs(Math.atan2(Math.sin(fish.heading - lastHeading), Math.cos(fish.heading - lastHeading))) / dt;

      maxTurn = Math.max(maxTurn, turn);
      lastHeading = fish.heading;
      assert.ok(Number.isFinite(fish.x + fish.y + fish.heading + fish.speed));
      assert.ok(fish.x >= 0 && fish.x <= env.width);
      assert.ok(fish.y >= 0 && fish.y <= env.height);
      assert.ok(fish.depth >= .62 && fish.depth <= .98);
      assert.ok(fish.tailEffort >= 0 && fish.tailEffort <= 1.8);
      assert.ok(fish.turnBend >= -1 && fish.turnBend <= 1);
    });

    for (const social of ['follow', 'companion', 'group']) {
      assert.ok(!modes.has(social), `a solitary fish should not use ${social}`);
    }

    assert.ok(modes.size >= 4, `single fish should still vary its day: ${[...modes].join(', ')}`);
    assert.ok(maxTurn <= 2.21, `turn rate exceeded cap: ${maxTurn}`);
  }

  // Small group: smooth turns, personal space, space use and variety.
  {
    const env = makeEnv();
    const rng = seededRandom(7);
    const fishes = createPondFishes(env, rng);
    const modes = new Set();
    const lastHeadings = fishes.map((fish) => fish.heading);
    let maxTurn = 0;
    let minPair = Infinity;
    let wallFrames = 0;
    let frames = 0;

    runSteps(env, fishes, rng, 90, (step, dt) => {
      frames += 1;

      for (let i = 0; i < fishes.length; i++) {
        const fish = fishes[i];
        const turn = Math.abs(Math.atan2(Math.sin(fish.heading - lastHeadings[i]), Math.cos(fish.heading - lastHeadings[i]))) / dt;

        maxTurn = Math.max(maxTurn, turn);
        lastHeadings[i] = fish.heading;
        modes.add(fish.mode);
        assert.ok(fish.x >= 0 && fish.x <= env.width && fish.y >= 0 && fish.y <= env.height);
        assert.ok(fish.depth >= .62 && fish.depth <= .98);

        if (fish.x < 60 || fish.x > env.width - 60 || fish.y < 55 || fish.y > env.height - 55) {
          wallFrames += 1;
        }

        for (let j = i + 1; j < fishes.length; j++) {
          const distance = Math.hypot(fish.x - fishes[j].x, fish.y - fishes[j].y) / env.unit;

          if (step > 24) {
            minPair = Math.min(minPair, distance);
          }
        }
      }
    });

    assert.ok(modes.size >= 5, `expected varied behaviour, saw ${[...modes].join(', ')}`);
    assert.ok(maxTurn <= 2.21, `small group turn rate exceeded cap: ${maxTurn}`);
    assert.ok(minPair >= .074, `fish overlapped: ${minPair}u`);
    assert.ok(wallFrames / (frames * fishes.length) < .08, 'fish should not hug the walls');
  }

  // Crowded pond: hard separation and numerical stability with 12 fish.
  {
    const env = makeEnv();
    const rng = seededRandom(23);
    const fishes = createPondFishes(env, rng);

    while (fishes.length < 12) {
      const fish = createPondFish(fishes.length % 3, env, rng, fishes.length);

      fish.x = 150 + rng() * 900;
      fish.y = 100 + rng() * 600;
      fishes.push(fish);
    }

    const modes = new Set();
    let minPair = Infinity;
    let maxTurn = 0;
    const lastHeadings = fishes.map((fish) => fish.heading);

    runSteps(env, fishes, rng, 40, (step, dt) => {
      for (let i = 0; i < fishes.length; i++) {
        const fish = fishes[i];
        const turn = Math.abs(Math.atan2(Math.sin(fish.heading - lastHeadings[i]), Math.cos(fish.heading - lastHeadings[i]))) / dt;

        maxTurn = Math.max(maxTurn, turn);
        lastHeadings[i] = fish.heading;
        modes.add(fish.mode);
        assert.ok(Number.isFinite(fish.x + fish.y + fish.heading + fish.speed + fish.depth));
        assert.ok(fish.x >= 0 && fish.x <= env.width && fish.y >= 0 && fish.y <= env.height);
        assert.ok(fish.depth >= .62 && fish.depth <= .98);

        for (let j = i + 1; j < fishes.length; j++) {
          const distance = Math.hypot(fish.x - fishes[j].x, fish.y - fishes[j].y) / env.unit;

          if (step > 24) {
            minPair = Math.min(minPair, distance);
          }
        }
      }
    });

    assert.ok(modes.size >= 5, `crowded pond should still show varied behaviour, saw ${[...modes].join(', ')}`);
    assert.ok(maxTurn <= 2.21, `crowded turn rate exceeded cap: ${maxTurn}`);
    assert.ok(minPair >= .07, `crowded fish overlapped: ${minPair}u`);
  }
});

test('day and night shift resting and exploring drives', () => {
  const env = makeEnv();
  const rng = seededRandom(5);
  const fishes = createPondFishes(env, rng);
  const fish = fishes[0];
  const day = computePondFishUtilities(fish, fishes, env, { light: pondLightLevel(12) });
  const dayValues = { pause: day.pause, linger: day.linger, explore: day.explore };
  const night = computePondFishUtilities(fish, fishes, env, { light: pondLightLevel(0) });

  assert.ok(night.pause > dayValues.pause);
  assert.ok(night.linger > dayValues.linger);
  assert.ok(night.explore < dayValues.explore);
});

test('debug snapshots expose behaviour, needs, traits, utilities, memory and steering', () => {
  const env = makeEnv();
  const rng = seededRandom(13);
  const fishes = createPondFishes(env, rng);

  fishes[0].brainTimer = 0;
  fishes[0].modeTime = 0;
  env.time += 1 / 24;
  stepPondFishes(fishes, env, 1 / 24, rng);

  const info = getPondFishDebugInfo(fishes[0], fishes);

  assert.equal(info.id, 0);
  assert.equal(info.behavior, fishes[0].mode);
  assert.ok(typeof info.behaviorLabel === 'string' && info.behaviorLabel.length > 0);
  assert.ok(Number.isFinite(info.x) && Number.isFinite(info.y));
  assert.ok(Number.isFinite(info.heading) && Number.isFinite(info.speed));
  assert.ok(Number.isFinite(info.perceptionRadius) && info.perceptionRadius > 0);
  assert.ok(info.target && Number.isFinite(info.target.x) && Number.isFinite(info.target.y));
  assert.deepEqual(Object.keys(info.personality).sort(), [...pondFishTraitNames].sort());
  assert.deepEqual(Object.keys(info.needs).sort(), [...pondFishNeedNames].sort());
  assert.deepEqual(Object.keys(info.utilities).sort(), [...pondBehaviorNames].sort());
  assert.ok(info.relationships.length >= 1);
  assert.ok(info.recentDecisions.length >= 1);
  assert.ok(info.recentDecisions[info.recentDecisions.length - 1].reason.length > 0);
  assert.ok(typeof info.reason === 'string' && info.reason.length > 0);
  assert.ok(info.memory.events >= 0 && info.memory.food >= 0 && info.memory.habituation >= 0);

  for (const key of ['desiredX', 'desiredY', 'avoidanceX', 'avoidanceY', 'socialX', 'socialY', 'currentX', 'currentY']) {
    assert.ok(Number.isFinite(info.steering[key]), `steering.${key} should be finite`);
  }
});
