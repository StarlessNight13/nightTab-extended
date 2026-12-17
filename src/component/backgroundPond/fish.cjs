// Autonomous pond fish simulation.
//
// Layout:
// 1. Persisted state (personality, needs, memory, relationships, area map).
// 2. Limited perception and habituation.
// 3. Utility scoring for behaviour selection (decisions are staggered and
//    much less frequent than rendering; steering runs every frame).
// 4. Behaviour execution through the existing heading/speed steering model.
// 5. Environmental reactions (ripples, food, startle propagation).

const {
  backgroundPondLilies,
  backgroundPondFishKinds
} = require('./config.cjs');

const pondNumber = (value, fallback) => {
  const number = typeof value === 'number' ? value : parseFloat(value);

  return Number.isFinite(number) ? number : fallback;
};

const clampPondNumber = (value, min, max) => Math.min(max, Math.max(min, value));

const clampPondUnit = (value) => clampPondNumber(value, 0, 1);

const wrapPondAngle = (angle) => {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
};

const pondFishTraitNames = [
  'curiosity',
  'sociability',
  'boldness',
  'energy',
  'cautiousness',
  'playfulness',
  'independence',
  'appetite'
];

const pondFishNeedNames = [
  'hunger',
  'energy',
  'stress',
  'curiosity',
  'social',
  'safety',
  'explore'
];

const pondBehaviorLabels = {
  swim: 'Relaxed cruise',
  explore: 'Exploring',
  investigate: 'Investigating',
  forage: 'Searching for food',
  pause: 'Resting',
  follow: 'Following',
  companion: 'Swimming alongside',
  group: 'Joining group',
  avoid: 'Avoiding crowd',
  play: 'Playful chase',
  flee: 'Startled flight',
  recover: 'Recovering',
  linger: 'Lingering',
  visit: 'Visiting plants',
  dart: 'Burst of speed'
};

const pondBehaviorNames = [
  'swim',
  'explore',
  'investigate',
  'forage',
  'pause',
  'linger',
  'visit',
  'follow',
  'companion',
  'group',
  'avoid',
  'play',
  'dart',
  'recover',
  'flee'
];

const pondFishConfig = (kind) => {
  const index = ((pondNumber(kind, 0) % backgroundPondFishKinds.length) + backgroundPondFishKinds.length) % backgroundPondFishKinds.length;

  return backgroundPondFishKinds[index] || backgroundPondFishKinds[0];
};

const pondEnvOrDefault = (env) => {
  if (env && typeof env === 'object' && typeof env.width === 'number' && typeof env.height === 'number' &&
    typeof env.unit === 'number' && typeof env.time === 'number' &&
    (env.hour === undefined || typeof env.hour === 'number') && Array.isArray(env.lilies) &&
    (env.food === undefined || env.food === null || Array.isArray(env.food)) &&
    (env.mouse === undefined || env.mouse === null || typeof env.mouse === 'object')) {
    return env;
  }

  const source = env && typeof env === 'object' ? env : {};

  return {
    width: pondNumber(source.width, 1000),
    height: pondNumber(source.height, 800),
    unit: pondNumber(source.unit, 300),
    time: pondNumber(source.time, 0),
    hour: pondNumber(source.hour, 12),
    lilies: Array.isArray(source.lilies) ? source.lilies : backgroundPondLilies,
    food: Array.isArray(source.food) ? source.food : null,
    mouse: source.mouse && typeof source.mouse === 'object' ? source.mouse : null
  };
};

const pondLightLevel = (hour) => {
  return clampPondNumber(.5 + .5 * Math.sin(((pondNumber(hour, 12) - 6) / 24) * Math.PI * 2), 0, 1);
};

// Room kept around the edges for a fish centre: targets stay inside
// the softer margin, and the position itself is hard-clamped inside
// the smaller one so a wing or a sudden dart cannot leave the pond.
const pondFishMargins = (env) => {
  return {
    x: Math.min(env.unit * .16, env.width * .12),
    y: Math.min(env.unit * .14, env.height * .11)
  };
};

// Destinations are kept a little further inside than the steering wall
// band so fish can actually arrive instead of fighting a repeller forever.
const pondTargetMargins = (env) => {
  const margins = pondFishMargins(env);

  return {
    x: margins.x + env.unit * .36,
    y: margins.y + env.unit * .36
  };
};

const pushPondPointOutOfLilies = (point, env) => {
  let x = point.x;
  let y = point.y;

  for (const lily of env.lilies) {
    const cx = lily.x * env.width;
    const cy = lily.y * env.height;
    const radius = env.unit * (lily.size * 1.23 + .32);
    const dx = x - cx;
    const dy = y - cy;
    const distance = Math.sqrt(dx * dx + dy * dy);

    if (distance < radius) {
      if (distance > .001) {
        x = cx + dx / distance * radius;
        y = cy + dy / distance * radius;
      } else {
        x = cx + radius;
      }
    }
  }

  return { x, y };
};

const clampPondPoint = (point, env) => {
  const margins = pondTargetMargins(env);
  const clamped = {
    x: env.width > margins.x * 2 ? clampPondNumber(point.x, margins.x, env.width - margins.x) : env.width / 2,
    y: env.height > margins.y * 2 ? clampPondNumber(point.y, margins.y, env.height - margins.y) : env.height / 2
  };

  return pushPondPointOutOfLilies(clamped, env);
};

const pondPointInsideLily = (x, y, env, padding) => {
  for (const lily of env.lilies) {
    const radius = env.unit * (lily.size * 1.23 * (padding || 1) + .31);
    const dx = x - lily.x * env.width;
    const dy = y - lily.y * env.height;

    if (dx * dx + dy * dy < radius * radius) {
      return true;
    }
  }

  return false;
};

const pondRandomPoint = (env, rng, avoidLilies) => {
  const margins = pondTargetMargins(env);

  for (let attempt = 0; attempt < 10; attempt++) {
    const x = env.width > margins.x * 2 ? margins.x + rng() * (env.width - margins.x * 2) : env.width / 2;
    const y = env.height > margins.y * 2 ? margins.y + rng() * (env.height - margins.y * 2) : env.height / 2;

    if (!avoidLilies || !pondPointInsideLily(x, y, env, 1)) {
      return { x, y };
    }
  }

  return { x: env.width / 2, y: env.height / 2 };
};

// Smooth, slow spatial current. Returns values through `out` so steering
// does not allocate per fish per frame.
const samplePondCurrent = (env, x, y, out) => {
  const time = env.time;
  const strength = clampPondNumber(pondNumber(env.currentStrength, 1), 0, 2);
  const nx = x / (env.width || 1) - .5;
  const ny = y / (env.height || 1) - .5;
  const angle = .35 * Math.sin(time * .045 + ny * 2.4) + Math.cos(time * .031 + nx * 2.1) * .55;
  const swirl = Math.sin(nx * 5.2 + time * .06) * Math.cos(ny * 4.3 - time * .05);
  const magnitude = (.018 + .012 * swirl) * env.unit * strength;

  out.x = Math.cos(angle) * magnitude + (-ny) * magnitude * .45;
  out.y = Math.sin(angle) * magnitude + nx * magnitude * .45;
};

const pondTraitCompatibility = (a, b) => {
  const playful = 1 - Math.abs(a.playfulness - b.playfulness) * .42;
  const energy = 1 - Math.abs(a.energy - b.energy) * .32;
  const sociable = .62 + .38 * Math.min(a.sociability, b.sociability);
  const curious = .72 + .28 * Math.min(a.curiosity, b.curiosity);

  return clampPondUnit(playful * energy * sociable * curious);
};

const createPondPersonality = (kind, rng) => {
  const config = pondFishConfig(kind);
  const base = config.personality || {
    curiosity: config.curiosity,
    sociability: .5,
    boldness: .5,
    energy: .5,
    cautiousness: .5,
    playfulness: .4,
    independence: .5,
    appetite: .5
  };
  const traits = {};

  for (const name of pondFishTraitNames) {
    const baseValue = pondNumber(base[name], .5);
    const jitter = (rng() * 2 - 1) * .075;

    traits[name] = clampPondNumber(baseValue + jitter, .06, .98);
  }

  return traits;
};

const createPondNeeds = (traits, rng) => {
  return {
    hunger: clampPondNumber(.22 + rng() * .18 + (traits.appetite - .5) * .12, .08, .6),
    energy: clampPondNumber(.72 + rng() * .2, .55, .96),
    stress: clampPondNumber(.03 + rng() * .04, 0, .15),
    curiosity: clampPondNumber(.32 + rng() * .25 + traits.curiosity * .22, .1, .9),
    social: clampPondNumber(.25 + rng() * .2 + traits.sociability * .2 - traits.independence * .12, .05, .85),
    safety: clampPondNumber(.76 + rng() * .16, .55, .96),
    explore: clampPondNumber(.28 + rng() * .2 + traits.independence * .2 + traits.curiosity * .1, .08, .9)
  };
};

const createPondMemory = () => {
  return {
    events: [],
    food: [],
    habituation: [],
    recent: []
  };
};

const createPondAreas = () => {
  return {
    cols: 4,
    rows: 3,
    familiarity: new Float32Array(12),
    lastVisit: new Float32Array(12).fill(-999)
  };
};

const createPondUtilities = () => {
  const utilities = {};

  for (const name of pondBehaviorNames) {
    utilities[name] = 0;
  }

  return utilities;
};

const createPondFish = (kind, env, rng = Math.random, id) => {
  const pond = pondEnvOrDefault(env);
  const config = pondFishConfig(kind);
  const starts = [
    { x: .27, y: .36, heading: .55 },
    { x: .68, y: .63, heading: Math.PI - .45 },
    { x: .54, y: .24, heading: Math.PI + .35 }
  ];
  const start = starts[((kind % starts.length) + starts.length) % starts.length];
  const personality = createPondPersonality(kind, rng);
  const needs = createPondNeeds(personality, rng);
  const perceptionFactor = 1.25 + .55 * personality.curiosity + .25 * personality.cautiousness;
  const x = clampPondNumber(start.x * pond.width, 0, pond.width);
  const y = clampPondNumber(start.y * pond.height, 0, pond.height);
  const seed = rng() * 20 + kind * 7;

  return {
    id: typeof id === 'number' ? id : kind,
    kind,
    size: config.size,
    x,
    y,
    heading: start.heading,
    lookHeading: start.heading,
    speed: pond.unit * config.cruise * (0.9 + 0.2 * personality.energy) * (0.75 + 0.25 * needs.energy),
    speedFactor: 1,
    tailEffort: .8,
    turnBend: 0,
    beat: rng() * Math.PI * 2,
    depth: .85,
    seed,
    mode: 'swim',
    modeTime: 5 + rng() * 4,
    modeAge: 0,
    target: clampPondPoint({ x: (1 - start.x) * pond.width, y: (1 - start.y) * pond.height }, pond),
    targetKind: null,
    loopPoints: null,
    loopIndex: 0,
    personality,
    needs,
    memory: createPondMemory(),
    areas: createPondAreas(),
    relationships: new Map(),
    perceived: [],
    perceivedRadius: perceptionFactor * pond.unit,
    perceptionFactor,
    nearbyCount: 0,
    crowding: 0,
    currentComfort: 0,
    favoriteCell: -1,
    companion: null,
    contextThreatX: 0,
    contextThreatY: 0,
    contextThreatIntensity: 0,
    contextThreatType: '',
    contextThreatAge: 999,
    contextInterestX: 0,
    contextInterestY: 0,
    contextInterestIntensity: 0,
    contextInterestType: '',
    contextInterestAge: 999,
    contextFoodX: 0,
    contextFoodY: 0,
    contextFoodStrength: 0,
    contextFoodSource: null,
    lastMouseNotice: -999,
    brainTimer: rng() * .3,
    lastPerceptionTime: -999,
    lastDecisionTime: 0,
    decisionCount: 0,
    lastReason: 'calm cruise',
    utilities: createPondUtilities(),
    recentDecisions: [],
    burstMode: 0,
    burstTime: 0,
    burstCooldown: .5 + rng() * 2,
    playCooldown: rng() * 2,
    startleCooldown: 0,
    alarmImmuneUntil: -999,
    grazeCooldown: 0,
    companionSide: rng() < .5 ? -1 : 1,
    alert: 0,
    alertX: 0,
    alertY: 0,
    alertSource: null,
    forageAmount: 0,
    targetArrived: false,
    steering: {
      targetX: x,
      targetY: y,
      desiredX: 0,
      desiredY: 0,
      avoidanceX: 0,
      avoidanceY: 0,
      socialX: 0,
      socialY: 0,
      currentX: 0,
      currentY: 0
    }
  };
};

const createPondFishes = (env, rng = Math.random) => {
  return [0, 1, 2].map((kind) => createPondFish(kind, env, rng, kind));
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

    if (typeof fish.perceptionFactor === 'number' && to.unit) {
      fish.perceivedRadius = fish.perceptionFactor * to.unit;
    }

    if (fish.memory && Array.isArray(fish.memory.events)) {
      for (const event of fish.memory.events) {
        event.x *= scaleX;
        event.y *= scaleY;
      }
    }

    if (fish.memory && Array.isArray(fish.memory.food)) {
      for (const food of fish.memory.food) {
        food.x *= scaleX;
        food.y *= scaleY;
      }
    }

    if (fish.memory && Array.isArray(fish.memory.recent)) {
      for (const place of fish.memory.recent) {
        place.x *= scaleX;
        place.y *= scaleY;
      }
    }

    if (fish.contextFoodSource) {
      // Food itself is owned by the caller and scaled separately if needed.
      fish.contextFoodSource = null;
      fish.contextFoodStrength = 0;
    }
  }

  return fishes;
};

// -- Perception and memory ------------------------------------------------

const pondAreaCell = (fish, env) => {
  const areas = fish.areas;
  const col = clampPondNumber(Math.floor(fish.x / Math.max(1, env.width) * areas.cols), 0, areas.cols - 1);
  const row = clampPondNumber(Math.floor(fish.y / Math.max(1, env.height) * areas.rows), 0, areas.rows - 1);

  return row * areas.cols + col;
};

const pondAreaCentre = (fish, env, cell) => {
  const areas = fish.areas;
  const col = cell % areas.cols;
  const row = Math.floor(cell / areas.cols);

  return {
    x: (col + .5) / areas.cols * env.width,
    y: (row + .5) / areas.rows * env.height
  };
};

const updatePondFishAreas = (fish, env, dt, time) => {
  const cell = pondAreaCell(fish, env);
  const areas = fish.areas;
  const previous = areas.familiarity[cell];

  areas.familiarity[cell] = Math.min(2.2, previous + dt * .045);
  areas.lastVisit[cell] = time;
  fish.currentComfort = clampPondUnit(areas.familiarity[cell] / 1.3);

  if (fish.favoriteCell < 0 || areas.familiarity[cell] > areas.familiarity[fish.favoriteCell]) {
    fish.favoriteCell = cell;
  }
};

const recordPondRecentPlace = (fish, x, y, time) => {
  const recent = fish.memory.recent;

  recent.push({ x, y, time });

  while (recent.length > 5) {
    recent.shift();
  }
};

const rememberPondEvent = (fish, type, x, y, time, intensity, harmless) => {
  const events = fish.memory.events;

  events.push({
    type,
    x,
    y,
    time,
    intensity: clampPondUnit(intensity),
    harmless: !!harmless
  });

  while (events.length > 8) {
    events.shift();
  }
};

const rememberPondFood = (fish, x, y, time, strength, unit) => {
  const foods = fish.memory.food;
  const mergeRadius = unit * .28;

  for (let index = foods.length - 1; index >= 0; index--) {
    const entry = foods[index];
    const dx = entry.x - x;
    const dy = entry.y - y;

    if (dx * dx + dy * dy < mergeRadius * mergeRadius) {
      entry.x = x;
      entry.y = y;
      entry.time = time;
      entry.strength = Math.max(entry.strength, clampPondUnit(strength));

      return entry;
    }
  }

  const entry = { x, y, time, strength: clampPondUnit(strength) };

  foods.push(entry);

  while (foods.length > 5) {
    foods.shift();
  }

  return entry;
};

const prunePondFoodMemory = (fish, time) => {
  const foods = fish.memory.food;

  for (let index = foods.length - 1; index >= 0; index--) {
    const entry = foods[index];

    if (time - entry.time > 55 || entry.strength <= .05) {
      foods.splice(index, 1);
    }
  }
};

const habituationKey = (type, x, y, unit) => {
  const cell = Math.max(1, unit * .5);

  return type + ':' + Math.floor(x / cell) + ':' + Math.floor(y / cell);
};

const readPondHabituation = (fish, key, time) => {
  const list = fish.memory.habituation;

  for (const entry of list) {
    if (entry.key === key) {
      const elapsed = Math.max(0, time - entry.time);

      entry.value *= Math.exp(-elapsed * .009);
      entry.time = time;

      return entry.value;
    }
  }

  return 0;
};

const increasePondHabituation = (fish, key, time, amount) => {
  const list = fish.memory.habituation;

  for (const entry of list) {
    if (entry.key === key) {
      entry.value = clampPondUnit(entry.value + amount);
      entry.time = time;

      return entry.value;
    }
  }

  if (list.length >= 10) {
    let oldest = 0;

    for (let index = 1; index < list.length; index++) {
      if (list[index].time < list[oldest].time) {
        oldest = index;
      }
    }

    list.splice(oldest, 1);
  }

  const entry = { key, value: clampPondUnit(amount), time };

  list.push(entry);

  return entry.value;
};

const getPondRelationship = (fish, other, time) => {
  let relationship = fish.relationships.get(other);

  if (!relationship) {
    relationship = {
      affinity: pondTraitCompatibility(fish.personality, other.personality),
      familiarity: 0,
      lastSeen: -999
    };
    fish.relationships.set(other, relationship);
  }

  relationship.lastSeen = time;

  return relationship;
};

const ponderPondFishPerception = (fish, fishes, env, context, rng, elapsed) => {
  const unit = env.unit;
  const time = env.time;
  const personality = fish.personality;
  const needs = fish.needs;
  const radius = fish.perceptionFactor * unit;

  fish.memory.lastPerception = time;
  const headingCos = Math.cos(fish.heading);
  const headingSin = Math.sin(fish.heading);
  const radiusBehind = radius * .66;

  fish.perceivedRadius = radius;
  fish.perceived.length = 0;

  let nearbyCount = 0;
  let crowding = 0;
  let nearestDistance = Infinity;

  for (const other of fishes) {
    if (other === fish) {
      continue;
    }

    const dx = other.x - fish.x;
    const dy = other.y - fish.y;
    const distanceSquared = dx * dx + dy * dy;
    const maxDistance = radius * 1.1;

    if (distanceSquared > maxDistance * maxDistance) {
      continue;
    }

    const distance = Math.sqrt(distanceSquared) || .001;
    const forward = (dx * headingCos + dy * headingSin) / distance;

    if (distance > radiusBehind && forward < -.15 && distance > unit * .35) {
      continue;
    }

    fish.perceived.push(other);
    nearbyCount += 1;
    crowding += clampPondUnit(1 - distance / (unit * .58));

    if (distance < nearestDistance) {
      nearestDistance = distance;
    }

    const relationship = getPondRelationship(fish, other, time);

    relationship.familiarity = clampPondUnit(
      relationship.familiarity + elapsed * (.025 + .035 * personality.sociability)
    );
  }

  fish.nearbyCount = nearbyCount;
  fish.crowding = clampPondUnit(crowding);

  let companion = null;
  let companionScore = -Infinity;

  for (const other of fish.perceived) {
    const relationship = getPondRelationship(fish, other, time);
    const dx = other.x - fish.x;
    const dy = other.y - fish.y;
    const distance = Math.sqrt(dx * dx + dy * dy) || .001;
    const score = relationship.familiarity * .55 + relationship.affinity * .35 +
      .25 * (1 - distance / radius) + .15 * Math.min(1, (other.speed || 0) / (unit * .3)) -
      needs.stress * .3 * (1 - personality.sociability);

    if (score > companionScore) {
      companionScore = score;
      companion = other;
    }
  }

  fish.companion = companion;

  // Food: sight/scent is limited to the perception radius (wider in front).
  fish.contextFoodSource = null;
  fish.contextFoodStrength = 0;

  if (Array.isArray(env.food) && env.food.length) {
    let bestFoodDistance = Infinity;

    for (const food of env.food) {
      if (!food || food.depleted) {
        continue;
      }

      const amount = typeof food.amount === 'number' ? food.amount : 1;

      if (amount <= 0) {
        continue;
      }

      const dx = food.x - fish.x;
      const dy = food.y - fish.y;
      const distance = Math.sqrt(dx * dx + dy * dy) || .001;

      if (distance > radius * 1.15) {
        continue;
      }

      const forward = (dx * headingCos + dy * headingSin) / distance;

      if (forward < -.25 && distance > radiusBehind * .75) {
        continue;
      }

      const strength = clampPondUnit(.55 + (1 - distance / radius) * .45);

      rememberPondFood(fish, food.x, food.y, time, strength, unit);

      if (distance < bestFoodDistance) {
        bestFoodDistance = distance;
        fish.contextFoodSource = food;
        fish.contextFoodX = food.x;
        fish.contextFoodY = food.y;
        fish.contextFoodStrength = strength;
      }
    }
  }

  prunePondFoodMemory(fish, time);

  if (!fish.contextFoodSource && fish.memory.food.length) {
    let bestStrength = 0;

    for (const entry of fish.memory.food) {
      const dx = entry.x - fish.x;
      const dy = entry.y - fish.y;
      const distance = Math.sqrt(dx * dx + dy * dy) || .001;
      const freshness = Math.max(0, 1 - (time - entry.time) / 55);
      const score = entry.strength * freshness * (1 / (1 + distance / (unit * 1.5)));

      if (score > bestStrength) {
        bestStrength = score;
        fish.contextFoodX = entry.x;
        fish.contextFoodY = entry.y;
        fish.contextFoodStrength = score;
        fish.contextFoodSource = null;
      }
    }

    if (bestStrength <= 0) {
      fish.contextFoodStrength = 0;
    }
  }

  // Pointer movement is felt as a nearby disturbance when it is close
  // enough and moving quickly; curious fish notice it, cautious ones avoid it.
  if (env.mouse && env.mouse.active && env.mouse.speed > 18 && time - fish.lastMouseNotice > 1.25) {
    const dx = env.mouse.x - fish.x;
    const dy = env.mouse.y - fish.y;
    const distance = Math.sqrt(dx * dx + dy * dy) || .001;

    if (distance <= radius * (distance > radiusBehind ? 1 : .7)) {
      const intensity = clampPondNumber(env.mouse.speed / 700, .12, 1) * (.5 + .5 * (1 - distance / radius));
      const key = habituationKey('mouse', env.mouse.x, env.mouse.y, unit);
      const habituation = readPondHabituation(fish, key, time);

      fish.lastMouseNotice = time;

      if (habituation < .85) {
        rememberPondEvent(fish, 'mouse', env.mouse.x, env.mouse.y, time, intensity * (1 - habituation * .6), true);
        increasePondHabituation(fish, key, time, .18);
      }
    }
  }

  // Read recent memory into fresh threat/interest summaries.
  let threatIntensity = 0;
  let threatX = 0;
  let threatY = 0;
  let threatType = '';
  let threatAge = 999;
  let interestIntensity = 0;
  let interestX = 0;
  let interestY = 0;
  let interestType = '';
  let interestAge = 999;

  const events = fish.memory.events;

  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    const age = time - event.time;

    if (age > 20) {
      continue;
    }

    const key = habituationKey(event.type, event.x, event.y, unit);
    const habituation = readPondHabituation(fish, key, time);
    const fresh = Math.exp(-age / 6.5);
    const interest = event.intensity * fresh * (1 - habituation * (event.harmless ? .45 : .2));

    if (interest > interestIntensity) {
      interestIntensity = interest;
      interestX = event.x;
      interestY = event.y;
      interestType = event.type;
      interestAge = age;
    }

    if (!event.harmless || event.type === 'ripple') {
      const startle = event.intensity * fresh * (1 - habituation * .68) * (1 - personality.boldness * .35);

      if (startle > threatIntensity) {
        threatIntensity = startle;
        threatX = event.x;
        threatY = event.y;
        threatType = event.type;
        threatAge = age;
      }
    }
  }

  fish.contextThreatIntensity = threatIntensity;
  fish.contextThreatX = threatX;
  fish.contextThreatY = threatY;
  fish.contextThreatType = threatType;
  fish.contextThreatAge = threatAge;
  fish.contextInterestIntensity = interestIntensity;
  fish.contextInterestX = interestX;
  fish.contextInterestY = interestY;
  fish.contextInterestType = interestType;
  fish.contextInterestAge = interestAge;

  // Alertness keeps fish watchful for a little while after a nearby startle.
  if (threatIntensity > .55 && fish.alert < threatIntensity * .8) {
    fish.alert = Math.min(1, threatIntensity * .8);
    fish.alertX = threatX;
    fish.alertY = threatY;
  }

  if (context) {
    context.nearestDistance = nearestDistance;
  }
};

// -- Needs and internal state ---------------------------------------------

const updatePondFishNeeds = (fish, env, dt, light) => {
  const personality = fish.personality;
  const needs = fish.needs;
  const config = pondFishConfig(fish.kind);
  const unit = env.unit;
  const speedNorm = clampPondNumber(Math.abs(fish.speed) / Math.max(1, unit * config.cruise), 0, 2.5);
  const active = fish.mode === 'flee' || fish.mode === 'play' || fish.mode === 'dart';
  const resting = fish.mode === 'pause';

  // Hunger rises slowly, faster when active or hungry by nature.
  const metabolism = (0.0019 + 0.0029 * personality.appetite + 0.0019 * speedNorm * speedNorm) *
    (active ? 1.35 : 1) * (resting ? .72 : 1) * (.88 + .12 * light);

  needs.hunger = clampPondUnit(needs.hunger + dt * metabolism);

  // Grazing lowers hunger slowly while lingering at a forage spot.
  if (fish.mode === 'forage' && fish.targetArrived && !fish.contextFoodSource && fish.grazeCooldown > 0) {
    needs.hunger = clampPondUnit(needs.hunger - dt * (.062 + .022 * personality.appetite));
    needs.energy = clampPondUnit(needs.energy + dt * .008);
  }

  // Energy (stamina) drains with effort and recovers while resting.
  if (resting) {
    needs.energy = clampPondUnit(needs.energy + dt * (.038 + .018 * personality.boldness + .012 * (1 - light)));
  } else {
    needs.energy = clampPondUnit(needs.energy - dt * (
      .0018 + .0045 * speedNorm * speedNorm + (active ? .004 : 0) + .0012 * personality.energy
    ));
  }

  // Stress fades exponentially; bold fish settle faster, night is calming.
  const stressDecay = .05 + .055 * personality.boldness + (resting ? .025 : 0) + .018 * (1 - light);
  needs.stress = clampPondUnit(needs.stress * Math.exp(-stressDecay * dt));

  // Perceived safety chases a calm, uncrowded state.
  const crowdPenalty = fish.crowding * (0.25 + 0.35 * personality.cautiousness);
  const safetyTarget = clampPondUnit(1 - needs.stress * .95 - crowdPenalty - (fish.mode === 'flee' ? .25 : 0));
  needs.safety = clampPondUnit(needs.safety + (safetyTarget - needs.safety) * Math.min(1, dt * (.22 + .2 * personality.boldness)));

  // Current curiosity drive drifts with calm and temperament.
  const curiosityTarget = clampPondUnit(
    .24 + .45 * personality.curiosity + .15 * needs.safety - .24 * needs.stress + .08 * light
  );

  needs.curiosity = clampPondUnit(
    needs.curiosity + (curiosityTarget - needs.curiosity) * Math.min(1, dt * (.045 + .05 * personality.curiosity)) -
    (fish.mode === 'investigate' ? dt * .028 : 0) +
    (fish.mode === 'visit' || fish.mode === 'explore' ? dt * .012 : 0)
  );

  // Social need rises when alone, falls when companions are near.
  const companionBonus = fish.nearbyCount > 0 ? .22 * Math.min(1, fish.nearbyCount / 2) : 0;
  const socialTarget = clampPondUnit(
    .18 + .5 * personality.sociability - .22 * personality.independence +
    .32 * (1 - Math.min(1, fish.nearbyCount / 2)) * (.65 + .35 * personality.sociability) -
    companionBonus * (.25 + .35 * personality.sociability) +
    .12 * needs.stress * (1 - personality.sociability)
  );
  const socialInGroup = fish.mode === 'follow' || fish.mode === 'companion' || fish.mode === 'group';
  needs.social = clampPondUnit(
    needs.social + (socialTarget - needs.social) * Math.min(1, dt * (.06 + .05 * personality.sociability)) -
    (socialInGroup && fish.nearbyCount > 0 ? dt * .045 : 0)
  );

  // Desire to explore grows with boredom and independence, shrinks with stress.
  const exploreTarget = clampPondUnit(
    .12 + .48 * personality.independence + .18 * personality.curiosity +
    .2 * (1 - fish.currentComfort) - .25 * needs.stress + .08 * light
  );

  needs.explore = clampPondUnit(
    needs.explore + (exploreTarget - needs.explore) * Math.min(1, dt * (.045 + .04 * personality.independence)) -
    (fish.mode === 'explore' && fish.targetArrived ? dt * .02 : 0)
  );

  fish.alert = Math.max(0, fish.alert - dt * .32);
  fish.playCooldown = Math.max(0, fish.playCooldown - dt);
  fish.startleCooldown = Math.max(0, fish.startleCooldown - dt);
  fish.burstCooldown = Math.max(0, fish.burstCooldown - dt);
};

// -- Utility scoring ------------------------------------------------------

const pondFishEffectiveCruise = (fish, config, unit) => {
  const personality = fish.personality;
  const needs = fish.needs;

  return unit * config.cruise * (0.9 + 0.2 * personality.energy) * (0.75 + 0.25 * needs.energy);
};

const pondFishEffectiveDart = (fish, config, unit) => {
  const personality = fish.personality;
  const needs = fish.needs;

  return unit * config.dart * (0.9 + 0.2 * personality.energy) * (0.7 + 0.3 * needs.energy);
};

const pondFishCompanionAffinity = (fish, other, time) => {
  const relationship = getPondRelationship(fish, other, time);

  return clampPondUnit(relationship.familiarity * .55 + relationship.affinity * .45);
};

const computePondFishUtilities = (fish, fishes, env, context) => {
  const personality = fish.personality;
  const needs = fish.needs;
  const utilities = fish.utilities;
  const unit = env.unit;
  const time = env.time;
  const light = context.light;
  const night = 1 - light;
  const comfort = fish.currentComfort;
  const companion = fish.companion;
  const companionAffinity = companion ? pondFishCompanionAffinity(fish, companion, time) : 0;
  const activeThreat = fish.contextThreatIntensity;
  const interesting = fish.contextInterestIntensity;
  const alert = fish.alert;
  const perceivedCount = fish.perceived.length;
  const foodKnown = fish.contextFoodStrength > .08;
  const hasLilies = env.lilies.length > 0;
  const threatDistance = activeThreat > 0 ? Math.hypot(fish.contextThreatX - fish.x, fish.contextThreatY - fish.y) : 9999;
  const dangerNear = clampPondUnit(1 - threatDistance / Math.max(1, unit * 1.4));
  const startle = clampPondUnit(activeThreat * (.65 + .45 * dangerNear) * (1 - personality.boldness * .35) + needs.stress * .25 * (1 - personality.boldness * .5));

  utilities.flee = clampPondNumber(
    startle * (1.15 + .9 * personality.cautiousness) * (0.75 + .5 * (1 - needs.safety)) +
    needs.stress * personality.cautiousness * .35 * (1 - personality.boldness * .4),
    0,
    2
  );

  const recoverNeed = clampPondUnit((needs.stress - .12) * 1.25 + (1 - needs.safety) * .55 + alert * .25);

  utilities.recover = recoverNeed * (0.9 + .5 * personality.cautiousness) * (1 - .25 * personality.boldness);

  const stimulusInterest = Math.max(interesting, alert * .55);
  const novelty = clampPondUnit(1 - comfort);
  const curiousFish = perceivedCount ? fish.perceived.find((other) => {
    const relationship = fish.relationships.get(other);

    return relationship && relationship.familiarity < .25;
  }) : null;

  utilities.investigate = clampPondNumber(
    stimulusInterest * (0.35 + 1.0 * personality.curiosity) * (0.55 + .45 * personality.boldness) *
      (1 - .55 * personality.cautiousness * needs.stress) * (.45 + .55 * needs.curiosity) +
    (curiousFish && needs.safety > .5 ? .18 * personality.curiosity * needs.curiosity : 0) +
    (needs.safety > .45 ? needs.curiosity * .05 : 0),
    0,
    2
  );

  const hungerDrive = clampPondUnit((needs.hunger - .34) / .58);

  utilities.forage = clampPondNumber(
    hungerDrive * (0.38 + .72 * personality.appetite) * (.72 + .28 * needs.energy) +
    (foodKnown ? .16 + .32 * hungerDrive : 0) +
    (needs.hunger > .82 ? .12 : 0),
    0,
    2
  );

  const quietness = clampPondUnit(1 - fish.crowding * .8 - needs.stress * .5);

  utilities.pause = clampPondNumber(
    ((1 - needs.energy) * (1.1 - .12 * personality.energy) +
      (needs.stress > .22 && personality.cautiousness > .45 ? needs.stress * .16 : 0) +
      night * .13 + (comfort > .7 ? .08 : 0)) *
    (0.55 + .45 * needs.safety) * (0.85 + .2 * quietness),
    0,
    2
  );

  utilities.follow = clampPondNumber(
    2.5 * (companion ? 1 : 0) *
    needs.social * (0.36 + .86 * personality.sociability) *
    (0.58 + .42 * (1 - personality.independence)) *
    (0.76 + .24 * needs.energy) *
    (1 - .48 * needs.stress) *
    (0.5 + .5 * companionAffinity),
    0,
    2
  );

  utilities.companion = clampPondNumber(
    2.8 * (companion ? 1 : 0) *
    (0.12 + needs.social * (0.4 + .7 * personality.sociability)) *
    (0.35 + .65 * personality.sociability) *
    (0.45 + .55 * personality.playfulness) *
    (1 - .35 * personality.independence) *
    (0.62 + .38 * needs.energy) *
    (1 - .42 * needs.stress) *
    (0.42 + .58 * companionAffinity),
    0,
    2
  );

  const groupMates = fish.perceived.length;

  utilities.group = clampPondNumber(
    2.3 * (groupMates >= 2 ? 1 : 0) *
    (0.16 + needs.social * (0.35 + .85 * personality.sociability)) *
    (0.4 + .6 * (1 - personality.independence)) *
    (0.7 + .3 * companionAffinity) *
    (1 - .62 * needs.stress) *
    (1 - .55 * fish.crowding),
    0,
    2
  );

  utilities.avoid = clampPondNumber(
    fish.crowding * (0.34 + .72 * personality.cautiousness) * (0.62 + .38 * (1 - personality.sociability)) +
    needs.stress * (1 - personality.sociability * .75) * (perceivedCount ? .35 + .45 * fish.crowding : .08) +
    (alert > .4 && perceivedCount ? personality.cautiousness * .16 : 0),
    0,
    2
  );

  const playCooldownFactor = clampPondNumber(1 - fish.playCooldown / 9, .08, 1);

  utilities.play = clampPondNumber(
    personality.playfulness * (0.26 + .74 * needs.energy) * (0.55 + .45 * needs.safety) *
    (0.5 + .5 * needs.curiosity) * (1 - .45 * needs.stress) *
    (companion ? 1 : .48) * playCooldownFactor,
    0,
    2
  );

  utilities.dart = clampPondNumber(
    personality.energy * (0.22 + .78 * needs.energy) * (0.55 + .45 * personality.playfulness) *
    (0.55 + .45 * needs.safety) * (1 - .55 * needs.stress) *
    clampPondNumber(1 - fish.burstCooldown / 10, .06, 1),
    0,
    2
  );

  utilities.explore = clampPondNumber(
    (0.14 + needs.explore * (0.55 + .55 * personality.independence) * (0.7 + .3 * personality.curiosity)) *
    (0.68 + .32 * needs.safety) * (0.72 + .28 * novelty) *
    (0.7 + .3 * needs.energy) * (0.82 + .18 * light) * (1 - .2 * night),
    0,
    2
  );

  utilities.linger = clampPondNumber(
    (0.12 + comfort * (0.45 + .24 * personality.cautiousness)) *
    (0.6 + .4 * needs.safety) * (1 - .5 * needs.stress) *
    (0.75 + .25 * night) * (1 - .3 * clampPondUnit((needs.hunger - .45) / .5)),
    0,
    2
  );

  utilities.visit = clampPondNumber(
    (hasLilies ? 1 : 0) *
    (0.08 + .45 * personality.curiosity * (0.5 + .5 * needs.curiosity) + .14 * (1 - comfort)) *
    (0.6 + .4 * needs.safety) * (1 - .45 * needs.stress) * (0.85 + .15 * needs.energy),
    0,
    2
  );

  utilities.swim = clampPondNumber(
    (0.28 + .08 * needs.safety + .04 * needs.energy) * (1 - .3 * needs.stress) +
    .05 * (1 - Math.abs(needs.hunger - .4)),
    0,
    2
  );

  return utilities;
};

// -- Decision selection ---------------------------------------------------

const pondBehaviorReason = (fish, behavior, env, context) => {
  const needs = fish.needs;
  const personality = fish.personality;
  const format = (label, value) => label + ' ' + value.toFixed(2);

  switch (behavior) {
    case 'flee':
      return 'startle from ' + (fish.contextThreatType || 'disturbance') + ' ' + fish.contextThreatIntensity.toFixed(2);
    case 'recover':
      return format('stress', needs.stress) + ', safety ' + needs.safety.toFixed(2);
    case 'investigate':
      return 'curiosity ' + personality.curiosity.toFixed(2) + ' toward ' + (fish.contextInterestType || 'interesting fish');
    case 'forage':
      return format('hunger', needs.hunger) + (fish.contextFoodStrength > .08 ? ', food memory' : ', foraging');
    case 'pause':
      return format('low energy', needs.energy);
    case 'follow':
      return 'social ' + needs.social.toFixed(2) + ' with fish ' + (fish.companion ? fish.companion.id : '?');
    case 'companion':
      return 'sociability ' + personality.sociability.toFixed(2) + ' with fish ' + (fish.companion ? fish.companion.id : '?');
    case 'group':
      return 'temporary group (' + fish.perceived.length + ' nearby)';
    case 'avoid':
      return format('crowding', fish.crowding);
    case 'play':
      return 'playfulness ' + personality.playfulness.toFixed(2);
    case 'dart':
      return format('energy', needs.energy) + ', burst cooldown';
    case 'explore':
      return format('explore', needs.explore) + ', unfamiliar ' + (1 - fish.currentComfort).toFixed(2);
    case 'linger':
      return 'familiar area ' + fish.currentComfort.toFixed(2);
    case 'visit':
      return 'curiosity ' + personality.curiosity.toFixed(2) + ' near plants';
    default:
      return 'calm cruise';
  }
};

const setPondFishTarget = (fish, x, y, env) => {
  const target = clampPondPoint({ x, y }, env);

  if (fish.target && typeof fish.target === 'object') {
    fish.target.x = target.x;
    fish.target.y = target.y;
  } else {
    fish.target = target;
  }

  return target;
};

const pickPondQuietPoint = (fish, fishes, env, rng, avoidX, avoidY) => {
  const margins = pondFishMargins(env);
  const unit = env.unit;
  let best = null;
  let bestScore = -Infinity;

  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = pondRandomPoint(env, rng, true);
    let score = 0;

    for (const other of fishes) {
      if (other === fish) {
        continue;
      }

      const distance = Math.hypot(candidate.x - other.x, candidate.y - other.y);

      if (distance < unit * .6) {
        score -= (unit * .6 - distance) / (unit * .6) * 1.2;
      }
    }

    if (avoidX !== undefined) {
      const distance = Math.hypot(candidate.x - avoidX, candidate.y - avoidY);

      if (distance < unit * 1.2) {
        score -= (unit * 1.2 - distance) / (unit * 1.2) * 1.1;
      }
    }

    const wallDistance = Math.min(
      candidate.x - margins.x,
      env.width - margins.x - candidate.x,
      candidate.y - margins.y,
      env.height - margins.y - candidate.y
    );

    score += Math.min(1, wallDistance / (unit * .8)) * .25;

    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return best || pondRandomPoint(env, rng, true);
};

const pickPondUnfamiliarPoint = (fish, env, rng) => {
  const areas = fish.areas;
  const time = env.time;
  const unit = env.unit;
  let best = null;
  let bestScore = -Infinity;

  for (let attempt = 0; attempt < 7; attempt++) {
    const candidate = pondRandomPoint(env, rng, true);
    const col = clampPondNumber(Math.floor(candidate.x / Math.max(1, env.width) * areas.cols), 0, areas.cols - 1);
    const row = clampPondNumber(Math.floor(candidate.y / Math.max(1, env.height) * areas.rows), 0, areas.rows - 1);
    const cell = row * areas.cols + col;
    const familiarity = clampPondUnit(areas.familiarity[cell] / 1.6);
    const sinceVisit = clampPondNumber((time - areas.lastVisit[cell]) / 45, 0, 1.5);
    const dx = candidate.x - fish.x;
    const dy = candidate.y - fish.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    let recentPenalty = 0;

    for (const place of fish.memory.recent) {
      const rx = place.x - candidate.x;
      const ry = place.y - candidate.y;

      if (rx * rx + ry * ry < (unit * .55) * (unit * .55)) {
        recentPenalty += .35;
      }
    }

    let score = (1 - familiarity) * 1.1 + sinceVisit * .45 - recentPenalty +
      Math.min(1, distance / (unit * 2)) * .2;

    if (pondPointInsideLily(candidate.x, candidate.y, env, 1.1)) {
      score -= .6;
    }

    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return best || pondRandomPoint(env, rng, true);
};

const pickPondLilyTarget = (fish, env, rng) => {
  const lilies = env.lilies;

  if (!lilies.length) {
    return pondRandomPoint(env, rng, true);
  }

  const time = env.time;
  let bestLily = lilies[0];
  let bestScore = -Infinity;

  for (const lily of lilies) {
    const cx = lily.x * env.width;
    const cy = lily.y * env.height;
    const dx = cx - fish.x;
    const dy = cy - fish.y;
    const distance = Math.sqrt(dx * dx + dy * dy) || .001;
    const cell = pondAreaCell(fish, env);
    const familiarity = clampPondUnit(fish.areas.familiarity[cell] / 1.5);
    const recentlyVisited = fish.memory.recent.some((place) => {
      const rx = place.x - cx;
      const ry = place.y - cy;

      return rx * rx + ry * ry < (env.unit * .8) * (env.unit * .8) && time - place.time < 25;
    });
    const score = (1 - Math.min(1, distance / (env.unit * 2.5))) * .5 +
      (1 - familiarity) * .2 - (recentlyVisited ? .7 : 0) +
      (lily.flower ? .1 * fish.personality.curiosity : 0);

    if (score > bestScore) {
      bestScore = score;
      bestLily = lily;
    }
  }

  const angle = rng() * Math.PI * 2;
  const distance = env.unit * (bestLily.size + .4 + rng() * .1);

  return {
    x: bestLily.x * env.width + Math.cos(angle) * distance,
    y: bestLily.y * env.height + Math.sin(angle) * distance
  };
};

const pickPondForageTarget = (fish, env, rng) => {
  if (fish.contextFoodStrength > .08 && Number.isFinite(fish.contextFoodX) && Number.isFinite(fish.contextFoodY)) {
    return { x: fish.contextFoodX, y: fish.contextFoodY };
  }

  if (env.lilies.length && rng() < .6) {
    const lily = env.lilies[Math.floor(rng() * env.lilies.length)];
    const angle = rng() * Math.PI * 2;
    const distance = env.unit * (lily.size + .42 + rng() * .12);

    return {
      x: lily.x * env.width + Math.cos(angle) * distance,
      y: lily.y * env.height + Math.sin(angle) * distance
    };
  }

  const candidate = pondRandomPoint(env, rng, true);
  const margins = pondTargetMargins(env);

  // Foraging tends to happen toward quiet bottom or edge areas.
  if (rng() < .5 && env.height > margins.y * 2) {
    candidate.y = env.height - margins.y - rng() * Math.min(env.unit * .45, (env.height - margins.y * 2) * .35);
  }

  return candidate;
};

const pickPondSwimTarget = (fish, env, rng) => {
  const unit = env.unit;
  const heading = fish.heading;
  const angular = (rng() * 2 - 1) * 1.35;
  const distance = unit * (.45 + rng() * 1.15);
  const angle = heading + angular;
  let target = {
    x: fish.x + Math.cos(angle) * distance,
    y: fish.y + Math.sin(angle) * distance
  };

  if (pondPointInsideLily(target.x, target.y, env, 1.15)) {
    target = pondRandomPoint(env, rng, true);
  }

  return target;
};

const pickPondDartTarget = (fish, env, rng) => {
  const unit = env.unit;
  let target = null;
  let best = -Infinity;

  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = pondRandomPoint(env, rng, true);
    const distance = Math.hypot(candidate.x - fish.x, candidate.y - fish.y);
    const score = distance * (0.85 + rng() * .3) - (pondPointInsideLily(candidate.x, candidate.y, env, 1.2) ? unit * .4 : 0);

    if (score > best) {
      best = score;
      target = candidate;
    }
  }

  return target || pondRandomPoint(env, rng, true);
};

const pickPondPlayMate = (fish, fishes, rng) => {
  if (!fish.perceived.length) {
    return null;
  }

  // Prefer a familiar or playful companion, but occasionally pick any nearby fish.
  let best = null;
  let bestScore = -Infinity;

  for (const other of fish.perceived) {
    const relationship = getPondRelationship(fish, other, fish.memory.lastPerception || 0);
    const dx = other.x - fish.x;
    const dy = other.y - fish.y;
    const distance = Math.sqrt(dx * dx + dy * dy) || .001;
    const score = relationship.affinity * .5 + relationship.familiarity * .25 +
      (1 - distance / Math.max(1, fish.perceivedRadius)) * .35 + rng() * .15;

    if (score > bestScore) {
      bestScore = score;
      best = other;
    }
  }

  return best;
};

const startPondFishBehavior = (fish, behavior, fishes, env, context, rng) => {
  const unit = env.unit;
  const personality = fish.personality;
  const needs = fish.needs;
  const previous = fish.mode;

  fish.mode = behavior;
  fish.modeAge = 0;
  fish.targetKind = null;
  fish.loopPoints = null;
  fish.loopIndex = 0;
  fish.targetArrived = false;
  fish.forageAmount = 0;

  let duration = 4;

  switch (behavior) {
    case 'swim': {
      const target = pickPondSwimTarget(fish, env, rng);

      setPondFishTarget(fish, target.x, target.y, env);
      duration = 3.5 + rng() * 3.5;
      break;
    }

    case 'explore': {
      const target = pickPondUnfamiliarPoint(fish, env, rng);

      setPondFishTarget(fish, target.x, target.y, env);
      duration = 4.5 + rng() * 4;
      break;
    }

    case 'investigate': {
      let tx = fish.contextInterestX;
      let ty = fish.contextInterestY;
      let kind = fish.contextInterestType || 'disturbance';

      if (fish.contextInterestIntensity <= .04 && fish.perceived.length) {
        const unfamiliar = fish.perceived.find((other) => {
          const relationship = fish.relationships.get(other);

          return relationship && relationship.familiarity < .25;
        });

        if (unfamiliar) {
          fish.targetKind = fishes.indexOf(unfamiliar);
          tx = unfamiliar.x;
          ty = unfamiliar.y;
          kind = 'fish';
        }
      }

      if (!Number.isFinite(tx) || !Number.isFinite(ty)) {
        const target = pondRandomPoint(env, rng, true);

        tx = target.x;
        ty = target.y;
      }

      const angle = rng() * Math.PI * 2;
      const offset = kind === 'fish' ? unit * .28 : unit * (.06 + rng() * .1);

      setPondFishTarget(fish, tx + Math.cos(angle) * offset, ty + Math.sin(angle) * offset, env);
      fish.contextInterestType = kind;
      duration = 4 + rng() * 3.5;
      break;
    }

    case 'forage': {
      const target = pickPondForageTarget(fish, env, rng);

      setPondFishTarget(fish, target.x, target.y, env);
      duration = 4.5 + rng() * 3.5;
      break;
    }

    case 'pause': {
      const quiet = pickPondQuietPoint(
        fish,
        fishes,
        env,
        rng,
        fish.contextThreatIntensity > .15 ? fish.contextThreatX : undefined,
        fish.contextThreatIntensity > .15 ? fish.contextThreatY : undefined
      );

      setPondFishTarget(fish, quiet.x, quiet.y, env);
      fish.lookHeading = wrapPondAngle(fish.heading + (rng() * 2 - 1) * 1.8);
      duration = (2.8 + rng() * 3.2) * (1.15 - .25 * personality.energy) * (fish.needs.energy < .3 ? 1.3 : 1);
      break;
    }

    case 'linger': {
      const cell = fish.favoriteCell >= 0 ? fish.favoriteCell : pondAreaCell(fish, env);
      const centre = pondAreaCentre(fish, env, cell);
      const angle = rng() * Math.PI * 2;
      const radius = unit * (.12 + rng() * .25);

      setPondFishTarget(fish, centre.x + Math.cos(angle) * radius, centre.y + Math.sin(angle) * radius, env);
      fish.lookHeading = wrapPondAngle(fish.heading + (rng() * 2 - 1) * 1.2);
      duration = 5 + rng() * 4;
      break;
    }

    case 'visit': {
      const target = pickPondLilyTarget(fish, env, rng);

      setPondFishTarget(fish, target.x, target.y, env);
      fish.lookHeading = wrapPondAngle(fish.heading + (rng() * 2 - 1) * 1.4);
      duration = 6 + rng() * 4;
      break;
    }

    case 'follow':
    case 'companion': {
      let mate = fish.companion;

      if (!mate || mate === fish) {
        mate = fish.perceived[Math.floor(rng() * Math.max(1, fish.perceived.length))] || null;
      }

      if (mate && mate !== fish) {
        const index = fishes.indexOf(mate);

        if (index >= 0) {
          fish.targetKind = index;
          setPondFishTarget(fish, mate.x, mate.y, env);
        } else {
          fish.targetKind = null;
        }
      }

      duration = behavior === 'follow' ? 4 + rng() * 4 : 4 + rng() * 3.5;
      break;
    }

    case 'group': {
      let sx = 0;
      let sy = 0;
      let count = 0;

      for (const other of fish.perceived) {
        if (other.mode === 'group' || other.mode === 'companion' || other.mode === 'follow') {
          sx += other.x;
          sy += other.y;
          count += 1;
        }
      }

      if (!count) {
        for (const other of fish.perceived) {
          sx += other.x;
          sy += other.y;
          count += 1;
        }
      }

      if (count) {
        setPondFishTarget(fish, sx / count, sy / count, env);
      } else {
        const target = pondRandomPoint(env, rng, true);

        setPondFishTarget(fish, target.x, target.y, env);
      }

      duration = 3.5 + rng() * 4;
      break;
    }

    case 'avoid': {
      let sx = 0;
      let sy = 0;
      let count = 0;

      for (const other of fish.perceived) {
        const dx = other.x - fish.x;
        const dy = other.y - fish.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance < unit * .85) {
          sx += other.x;
          sy += other.y;
          count += 1;
        }
      }

      let dx = count ? fish.x - sx / count : Math.cos(fish.heading);
      let dy = count ? fish.y - sy / count : Math.sin(fish.heading);
      const length = Math.sqrt(dx * dx + dy * dy) || 1;
      const distance = unit * (.45 + rng() * .5);
      const target = clampPondPoint({
        x: fish.x + dx / length * distance,
        y: fish.y + dy / length * distance
      }, env);

      if (pondPointInsideLily(target.x, target.y, env, 1.1)) {
        const fallback = pickPondQuietPoint(fish, fishes, env, rng, fish.contextThreatX, fish.contextThreatY);

        setPondFishTarget(fish, fallback.x, fallback.y, env);
      } else {
        setPondFishTarget(fish, target.x, target.y, env);
      }

      duration = 2 + rng() * 2.2;
      break;
    }

    case 'play': {
      const mate = pickPondPlayMate(fish, fishes, rng);

      if (mate) {
        const index = fishes.indexOf(mate);

        fish.targetKind = index >= 0 ? index : null;
        setPondFishTarget(fish, mate.x, mate.y, env);
      } else {
        const target = pondRandomPoint(env, rng, true);

        setPondFishTarget(fish, target.x, target.y, env);
      }

      duration = 1.6 + rng() * 2.4;
      fish.playCooldown = 6 + rng() * 6;
      break;
    }

    case 'dart': {
      const target = pickPondDartTarget(fish, env, rng);

      setPondFishTarget(fish, target.x, target.y, env);
      duration = 1.8 + rng() * 1.8;
      fish.burstCooldown = 4 + rng() * 5;
      break;
    }

    case 'recover': {
      const quiet = pickPondQuietPoint(
        fish,
        fishes,
        env,
        rng,
        fish.contextThreatIntensity > .1 ? fish.contextThreatX : undefined,
        fish.contextThreatIntensity > .1 ? fish.contextThreatY : undefined
      );

      setPondFishTarget(fish, quiet.x, quiet.y, env);
      fish.lookHeading = wrapPondAngle(fish.heading + (rng() * 2 - 1) * 1.2);
      duration = 3 + rng() * 3.5;
      break;
    }

    case 'flee': {
      const dx = fish.contextThreatIntensity > .02 ? fish.x - fish.contextThreatX : Math.cos(fish.heading);
      const dy = fish.contextThreatIntensity > .02 ? fish.y - fish.contextThreatY : Math.sin(fish.heading);
      const length = Math.sqrt(dx * dx + dy * dy) || 1;
      const distance = unit * (.8 + rng() * .4);
      const target = clampPondPoint({
        x: fish.x + dx / length * distance,
        y: fish.y + dy / length * distance
      }, env);

      if (pondPointInsideLily(target.x, target.y, env, 1.1)) {
        const fallback = pickPondQuietPoint(fish, fishes, env, rng, fish.contextThreatX, fish.contextThreatY);

        setPondFishTarget(fish, fallback.x, fallback.y, env);
      } else {
        setPondFishTarget(fish, target.x, target.y, env);
      }

      duration = 1.3 + rng() * 1.1;
      break;
    }

    default:
      setPondFishTarget(fish, fish.x + Math.cos(fish.heading) * unit * .4, fish.y + Math.sin(fish.heading) * unit * .4, env);
      duration = 4;
  }

  fish.modeTime = Math.max(.6, duration);

  const reason = pondBehaviorReason(fish, behavior, env, context);

  fish.lastReason = reason;

  if (behavior === 'play' || behavior === 'explore' || behavior === 'forage' || behavior === 'investigate' || behavior === 'linger') {
    fish.needs.curiosity = clampPondUnit(fish.needs.curiosity + (behavior === 'investigate' ? -.12 : .04));
  }

  if (behavior === 'explore') {
    fish.needs.explore = clampPondUnit(fish.needs.explore - .08);
  }

  if (behavior === 'group' || behavior === 'companion' || behavior === 'follow') {
    fish.needs.social = clampPondUnit(fish.needs.social - .05);
  }

  fish.decisionCount += 1;
  fish.lastDecisionTime = env.time;
  fish.recentDecisions.push({
    behavior,
    reason,
    time: env.time,
    previous
  });

  while (fish.recentDecisions.length > 6) {
    fish.recentDecisions.shift();
  }

  return fish;
};

const choosePondFishBehaviour = (fish, fishes, env, rng, context) => {
  const utilities = computePondFishUtilities(fish, fishes, env, context);
  const candidates = pondBehaviorNames;
  let best = 'swim';
  let bestScore = -Infinity;

  for (const name of candidates) {
    const score = utilities[name];

    if (!Number.isFinite(score)) {
      continue;
    }

    // Tiny deterministic jitter breaks exact ties without random switching.
    const tie = ((fish.decisionCount * 17 + name.charCodeAt(0)) % 7) * .0015;
    const adjusted = score + tie;

    if (adjusted > bestScore) {
      bestScore = adjusted;
      best = name;
    }
  }

  // A few behaviours need a precondition; fall back gracefully.
  if (best === 'follow' || best === 'companion') {
    if (!fish.companion) {
      best = utilities.explore > utilities.swim ? 'explore' : 'swim';
    }
  }

  if (best === 'group' && fish.perceived.length < 2) {
    best = utilities.companion > utilities.swim ? 'companion' : 'swim';
  }

  if (best === 'investigate') {
    const hasStimulus = fish.contextInterestIntensity > .04;

    if (!hasStimulus && !fish.perceived.some((other) => {
      const relationship = fish.relationships.get(other);

      return relationship && relationship.familiarity < .25;
    })) {
      best = utilities.explore > utilities.swim ? 'explore' : 'swim';
    }
  }

  startPondFishBehavior(fish, best, fishes, env, context, rng);

  return fish;
};

// -- Environmental reactions ----------------------------------------------

const triggerPondFishStartle = (fish, fishes, env, x, y, intensity, time, rng, propagate) => {
  const personality = fish.personality;
  const needs = fish.needs;
  const effective = clampPondUnit(intensity * (1 - personality.boldness * .25));

  rememberPondEvent(fish, 'startle', x, y, time, effective, false);

  needs.stress = clampPondUnit(needs.stress + effective * (.45 + .35 * personality.cautiousness));
  needs.safety = clampPondUnit(needs.safety - effective * (.45 + .3 * personality.cautiousness));
  needs.curiosity = clampPondUnit(needs.curiosity - effective * .12);
  fish.alert = Math.max(fish.alert, clampPondUnit(effective * .85));
  fish.alertX = x;
  fish.alertY = y;
  fish.contextThreatX = x;
  fish.contextThreatY = y;
  fish.contextThreatIntensity = Math.max(fish.contextThreatIntensity, effective);
  fish.contextThreatType = 'startle';

  if (propagate && fish.startleCooldown <= 0 && effective > .28 && Array.isArray(fishes)) {
    fish.startleCooldown = 1.4;
    const unit = env.unit;
    const radius = unit * (.65 + .35 * personality.cautiousness);

    for (const other of fishes) {
      if (other === fish || other.alarmImmuneUntil > time) {
        continue;
      }

      const dx = other.x - x;
      const dy = other.y - y;
      const distance = Math.sqrt(dx * dx + dy * dy);

      if (distance > radius || distance < .001) {
        continue;
      }

      const attenuation = (1 - distance / radius) * effective * .55;
      const otherPersonality = other.personality;
      const otherNeeds = other.needs;
      const bubbled = attenuation * (1 - otherPersonality.boldness * .35);

      other.alarmImmuneUntil = time + .9;
      otherNeeds.stress = clampPondUnit(otherNeeds.stress + bubbled * (.55 + .35 * otherPersonality.cautiousness));
      otherNeeds.safety = clampPondUnit(otherNeeds.safety - bubbled * .45);
      other.alert = Math.max(other.alert, bubbled * (1.1 + otherPersonality.cautiousness * .4));
      other.alertX = x;
      other.alertY = y;
      other.alertSource = fish;
      rememberPondEvent(other, 'startle', x, y, time, bubbled, false);
    }
  }

  // Decide between fleeing and a more cautious recovery based on temperament.
  // `effective` has already been reduced by habituation at the source.
  const shouldFlee = effective * (0.7 + personality.cautiousness * .8) > .22;

  if (shouldFlee) {
    const previous = fish.mode;

    fish.mode = 'flee';
    fish.modeAge = 0;
    fish.modeTime = 1.2 + rng() * 1.1;
    fish.targetKind = null;
    fish.loopPoints = null;
    fish.loopIndex = 0;
    fish.targetArrived = false;
    fish.lastReason = 'startle from ' + (fish.contextThreatType || 'disturbance') + ' ' + effective.toFixed(2);
    fish.decisionCount += 1;
    fish.lastDecisionTime = time;
    fish.recentDecisions.push({ behavior: 'flee', reason: fish.lastReason, time, previous });

    while (fish.recentDecisions.length > 6) {
      fish.recentDecisions.shift();
    }

    const dx = fish.x - x;
    const dy = fish.y - y;
    const distance = Math.sqrt(dx * dx + dy * dy) || 1;
    let tx = fish.x + dx / distance * env.unit * .9;
    let ty = fish.y + dy / distance * env.unit * .9;

    if (pondPointInsideLily(tx, ty, env, 1.1)) {
      const side = Math.cos(fish.seed) >= 0 ? 1 : -1;
      tx = fish.x + (-dy / distance) * side * env.unit * .8;
      ty = fish.y + (dx / distance) * side * env.unit * .8;
    }

    setPondFishTarget(fish, tx, ty, env);
  } else {
    rememberPondEvent(fish, 'ripple', x, y, time, effective * .6, true);
  }

  return fish;
};

const reactPondFishesToRipple = (fishes, env, point, rng = Math.random) => {
  const pond = pondEnvOrDefault(env);
  const unit = pond.unit;

  if (!Array.isArray(fishes) || !point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return fishes;
  }

  const time = pond.time;
  const perceivers = [];

  for (const fish of fishes) {
    const personality = fish.personality;
    const needs = fish.needs;
    const radius = fish.perceptionFactor * unit;
    const dx = fish.x - point.x;
    const dy = fish.y - point.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    if (distance > radius) {
      continue;
    }

    const relative = distance / Math.max(1, radius);
    const intensity = clampPondNumber(.55 + (1 - relative) * .55, .2, 1.1) *
      (1 - personality.boldness * .25);
    const key = habituationKey('ripple', point.x, point.y, unit);
    const habituation = readPondHabituation(fish, key, time);
    const effective = intensity * (1 - habituation * .82);

    rememberPondEvent(fish, 'ripple', point.x, point.y, time, effective, true);
    increasePondHabituation(fish, key, time, .32);

    const fleeRadius = unit * Math.min(.78, (pondFishConfig(fish.kind).fleeRadius || .55) * (0.72 + .55 * personality.cautiousness));
    const close = distance < fleeRadius && distance < radius;
    const startleScore = effective * (0.7 + personality.cautiousness * .9) * (0.75 + .35 * (1 - relative));

    // Nearby fish flee; calmer or bold ones only become alert.
    if (close && startleScore > .24) {
      needs.stress = clampPondUnit(needs.stress + effective * (.4 + .35 * personality.cautiousness));
      needs.safety = clampPondUnit(needs.safety - effective * (.38 + .25 * personality.cautiousness));
      fish.alert = Math.max(fish.alert, effective * .85);
      fish.alertX = point.x;
      fish.alertY = point.y;
      fish.contextThreatX = point.x;
      fish.contextThreatY = point.y;
      fish.contextThreatIntensity = Math.max(fish.contextThreatIntensity, effective);
      fish.contextThreatType = 'ripple';
      fish.contextInterestX = point.x;
      fish.contextInterestY = point.y;
      fish.contextInterestIntensity = Math.max(fish.contextInterestIntensity, effective);
      fish.contextInterestType = 'ripple';
      triggerPondFishStartle(fish, fishes, pond, point.x, point.y, effective, time, rng, true);
      perceivers.push(fish);

      continue;
    }

    if (effective > .12) {
      needs.stress = clampPondUnit(needs.stress + effective * .12 * (1 - personality.boldness * .5));
      needs.safety = clampPondUnit(needs.safety - effective * .08);
      fish.alert = Math.max(fish.alert, effective * .45 * (1 + personality.cautiousness * .3));
      fish.alertX = point.x;
      fish.alertY = point.y;
      fish.contextInterestX = point.x;
      fish.contextInterestY = point.y;
      fish.contextInterestIntensity = Math.max(fish.contextInterestIntensity, effective * (1 - habituation * .25));
      fish.contextInterestType = 'ripple';
      fish.contextThreatX = point.x;
      fish.contextThreatY = point.y;
      fish.contextThreatIntensity = Math.max(fish.contextThreatIntensity, effective * .35);
      fish.contextThreatType = 'ripple';
      fish.contextThreatAge = 0;
      fish.contextInterestAge = 0;
    }

    perceivers.push(fish);
  }

  // The nearest unstartled, sufficiently curious fish comes to investigate.
  let nearest = null;
  let nearestDistance = Infinity;

  for (const fish of perceivers) {
    if (fish.mode === 'flee' || fish.mode === 'recover') {
      continue;
    }

    const personality = fish.personality;
    const dx = fish.x - point.x;
    const dy = fish.y - point.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const curiousEnough = personality.curiosity * (0.9 + personality.boldness * .35) > .28 &&
      rng() < clampPondUnit(.35 + personality.curiosity * .9);

    if (curiousEnough && distance < nearestDistance) {
      nearestDistance = distance;
      nearest = fish;
    }
  }

  if (nearest) {
    nearest.contextInterestX = point.x;
    nearest.contextInterestY = point.y;
    nearest.contextInterestIntensity = Math.max(.35, nearest.contextInterestIntensity);
    nearest.contextInterestType = 'ripple';
    startPondFishBehavior(nearest, 'investigate', fishes, pond, { light: pondLightLevel(pond.hour) }, rng);
    setPondFishTarget(
      nearest,
      point.x + (rng() - .5) * unit * .15,
      point.y + (rng() - .5) * unit * .15,
      pond
    );
    nearest.modeTime = 5 + rng() * 4;
    nearest.lastReason = 'curiosity ' + nearest.personality.curiosity.toFixed(2) + ' toward ripple';
    nearest.recentDecisions[nearest.recentDecisions.length - 1].reason = nearest.lastReason;
  }

  return fishes;
};

// -- Steering and behaviour execution -------------------------------------

const pondHoverModes = {
  pause: { speed: .022, lookDrift: .22 },
  investigate: { speed: .20, lookDrift: .45 },
  visit: { speed: .18, lookDrift: .42 },
  linger: { speed: .30, lookDrift: .5 },
  recover: { speed: .16, lookDrift: .38 },
  forage: { speed: .12, lookDrift: .35 }
};

const updatePondFishBurst = (fish, behavior, dt, rng) => {
  const active = behavior === 'swim' || behavior === 'explore' || behavior === 'play' ||
    behavior === 'dart' || behavior === 'group' || behavior === 'linger' ||
    behavior === 'visit' || behavior === 'forage';

  if (!active) {
    if (fish.burstMode !== 0) {
      fish.burstMode = 0;
      fish.burstTime = 0;
    }

    return;
  }

  if (fish.burstTime > 0) {
    fish.burstTime -= dt;

    if (fish.burstTime <= 0) {
      fish.burstMode = 0;
      fish.burstCooldown = Math.max(.8, 1.7 + rng() * 3.2 - fish.personality.energy * .7);
    }

    return;
  }

  if (fish.burstCooldown > 0) {
    return;
  }

  if (fish.targetArrived) {
    return;
  }

  const tendency = clampPondUnit(
    .22 + fish.personality.playfulness * .55 + fish.personality.energy * .35 +
    (behavior === 'play' || behavior === 'dart' ? .55 : 0)
  );

  if (rng() < tendency) {
    fish.burstMode = 1;
    fish.burstTime = .28 + rng() * .4;
  } else {
    fish.burstMode = 2;
    fish.burstTime = .75 + rng() * 1.05;
  }
};

const updatePondFishFeeding = (fish, env, dt) => {
  if (fish.mode !== 'forage' || !fish.contextFoodSource) {
    return;
  }

  const food = fish.contextFoodSource;
  const amount = typeof food.amount === 'number' ? food.amount : 1;

  if (amount <= 0 || food.depleted) {
    fish.contextFoodSource = null;
    fish.contextFoodStrength = 0;

    return;
  }

  const dx = food.x - fish.x;
  const dy = food.y - fish.y;
  const distance = Math.sqrt(dx * dx + dy * dy);
  const eatRadius = env.unit * .13;

  if (distance > eatRadius) {
    return;
  }

  const bite = Math.min(amount, dt * 1.35);

  food.amount = Math.max(0, amount - bite);
  fish.needs.hunger = clampPondUnit(fish.needs.hunger - dt * .62);
  fish.needs.energy = clampPondUnit(fish.needs.energy + dt * .015);
  fish.forageAmount += bite;
  fish.targetArrived = true;

  if (food.amount <= 0) {
    food.depleted = true;
    food.depletedAt = env.time;
    fish.contextFoodSource = null;
    fish.contextFoodStrength = 0;

    for (let index = fish.memory.food.length - 1; index >= 0; index--) {
      const entry = fish.memory.food[index];
      const ex = entry.x - food.x;
      const ey = entry.y - food.y;

      if (ex * ex + ey * ey < (env.unit * .3) * (env.unit * .3)) {
        entry.strength = 0;
      }
    }

    fish.modeTime = Math.min(fish.modeTime, .45);
    fish.lastReason = 'ate food, hunger ' + fish.needs.hunger.toFixed(2);
    fish.modeAge = 0;
  }
};

const handlePondFishArrival = (fish, fishes, env, context, rng) => {
  const unit = env.unit;
  const personality = fish.personality;
  const needs = fish.needs;
  const mode = fish.mode;
  const target = fish.target;

  if (!target || fish.targetArrived) {
    return;
  }

  if (mode === 'follow' || mode === 'companion' || mode === 'group' || mode === 'play' || mode === 'avoid') {
    return;
  }

  if (mode === 'pause' || mode === 'linger' || mode === 'visit' || mode === 'investigate' ||
    mode === 'recover') {
    const dx = target.x - fish.x;
    const dy = target.y - fish.y;
    const radius = unit * .2;

    if (dx * dx + dy * dy < radius * radius) {
      fish.targetArrived = true;
      recordPondRecentPlace(fish, fish.x, fish.y, env.time);

      if (mode === 'investigate') {
        needs.curiosity = clampPondUnit(needs.curiosity - .12);
        fish.modeTime = Math.min(fish.modeTime, 1.2 + rng() * 1.6);
        fish.lookHeading = wrapPondAngle(fish.heading + (rng() * 2 - 1) * 1.6);
      } else if (mode === 'visit') {
        needs.curiosity = clampPondUnit(needs.curiosity - .08);
        fish.modeTime = Math.min(fish.modeTime, 2.2 + rng() * 2.2);
        fish.lookHeading = wrapPondAngle(fish.heading + (rng() * 2 - 1) * 1.8);
      } else if (mode === 'linger') {
        fish.lookHeading = wrapPondAngle(fish.heading + (rng() * 2 - 1) * 1.1);
      } else if (mode === 'pause') {
        fish.lookHeading = wrapPondAngle(fish.heading + (rng() * 2 - 1) * 1.2);
      } else if (mode === 'recover') {
        fish.modeTime = Math.min(fish.modeTime, 2.4 + rng() * 2.4);
        fish.lookHeading = wrapPondAngle(fish.heading + (rng() * 2 - 1) * 1.4);
      }
    }

    return;
  }

  if (mode === 'forage' && fish.contextFoodSource) {
    const food = fish.contextFoodSource;
    const dx = food.x - fish.x;
    const dy = food.y - fish.y;

    if (dx * dx + dy * dy < (unit * .14) * (unit * .14)) {
      fish.targetArrived = true;
    }

    return;
  }

  const dx = target.x - fish.x;
  const dy = target.y - fish.y;

  if (dx * dx + dy * dy >= (unit * .19) * (unit * .19)) {
    return;
  }

  fish.targetArrived = true;
  recordPondRecentPlace(fish, fish.x, fish.y, env.time);

  if (mode === 'explore') {
    const cell = pondAreaCell(fish, env);

    fish.areas.familiarity[cell] = Math.min(3, fish.areas.familiarity[cell] + .45);
    fish.needs.explore = clampPondUnit(fish.needs.explore * .52);
    fish.needs.curiosity = clampPondUnit(fish.needs.curiosity + .08);
    fish.lastReason = 'explored a new area';
    fish.modeTime = 0;
  } else if (mode === 'forage') {
    if (fish.grazeCooldown <= 0) {
      fish.targetArrived = true;
      fish.modeTime = Math.max(fish.modeTime, 2.8 + rng() * 2.2);
      fish.grazeCooldown = 10 + rng() * 6;
      fish.lookHeading = wrapPondAngle(fish.heading + (rng() * 2 - 1) * 1.5);
      fish.lastReason = 'grazing near plants';
    } else {
      fish.modeTime = 0;
    }
  } else {
    // swim and dart finish on arrival and choose anew.
    fish.modeTime = 0;
  }
};

const stepPondFishWithContext = (fish, fishes, env, dt, rng, context) => {
  const unit = env.unit;
  const config = pondFishConfig(fish.kind);
  const personality = fish.personality;
  const needs = fish.needs;
  const time = env.time;
  const margins = pondFishMargins(env);

  fish.brainTimer -= dt;

  if (fish.brainTimer <= 0) {
    const elapsed = fish.lastPerceptionTime > -900
      ? clampPondNumber(time - fish.lastPerceptionTime, .05, .9)
      : .3;

    ponderPondFishPerception(fish, fishes, env, context, rng, elapsed);
    updatePondFishAreas(fish, env, elapsed, time);
    fish.lastPerceptionTime = time;
    computePondFishUtilities(fish, fishes, env, context);

    const utilities = fish.utilities;
    const currentScore = utilities[fish.mode] !== undefined ? utilities[fish.mode] : 0;
    const urgent = fish.modeAge > .55;

    if (urgent && fish.mode !== 'flee' && fish.mode !== 'recover' &&
      utilities.flee > Math.max(.62, currentScore + .25) && needs.stress > .42) {
      startPondFishBehavior(fish, 'flee', fishes, env, context, rng);
    } else if (urgent && fish.mode !== 'flee' && fish.mode !== 'recover' && fish.mode !== 'pause' &&
      fish.contextFoodStrength > .12 && needs.hunger > .56 &&
      utilities.forage > currentScore + .16) {
      startPondFishBehavior(fish, 'forage', fishes, env, context, rng);
    } else if (urgent && fish.mode !== 'pause' && fish.mode !== 'flee' && needs.energy < .16 &&
      utilities.pause > currentScore + .18) {
      startPondFishBehavior(fish, 'pause', fishes, env, context, rng);
    }

    fish.brainTimer = .26 + ((Math.abs(fish.seed) * 13.7 + fish.id * .37) % 1) * .28;
  }

  fish.modeTime -= dt;
  fish.modeAge += dt;

  updatePondFishNeeds(fish, env, dt, context.light);
  fish.grazeCooldown = Math.max(0, fish.grazeCooldown - dt);
  updatePondFishFeeding(fish, env, dt);

  let invalidMode = false;

  if (fish.mode === 'follow' || fish.mode === 'companion') {
    const mate = fishes[fish.targetKind];

    if (!mate || mate === fish) {
      invalidMode = true;
    }
  } else if (fish.mode === 'play' && fish.targetKind !== null) {
    const mate = fishes[fish.targetKind];

    if (!mate || mate === fish) {
      fish.targetKind = null;
    }
  }

  if (fish.mode === 'forage' && fish.contextFoodSource) {
    const food = fish.contextFoodSource;
    const amount = typeof food.amount === 'number' ? food.amount : 1;

    if (amount > 0 && !food.depleted) {
      setPondFishTarget(fish, food.x, food.y, env);
    } else {
      fish.contextFoodSource = null;
      fish.contextFoodStrength = 0;
    }
  }

  handlePondFishArrival(fish, fishes, env, context, rng);

  if (invalidMode || fish.modeTime <= 0) {
    choosePondFishBehaviour(fish, fishes, env, rng, context);
  }

  updatePondFishBurst(fish, fish.mode, dt, rng);

  const mode = fish.mode;
  const cruise = pondFishEffectiveCruise(fish, config, unit);
  const dart = pondFishEffectiveDart(fish, config, unit);
  const hover = pondHoverModes[mode] || null;
  const steering = fish.steering;
  let targetX = fish.target ? fish.target.x : fish.x;
  let targetY = fish.target ? fish.target.y : fish.y;
  let speedTarget = cruise;
  let maxSpeed = cruise * 1.15;
  let slowing = false;
  let slowRadius = .55;
  let minSlow = .18;
  let turnFactor = 1;
  let accelFactor = 1;
  let wanderStrength = config.wander * (.55 + .5 * personality.playfulness);
  let separationScale = 1;
  let allowBurst = true;
  let alignmentX = 0;
  let alignmentY = 0;
  let hoverNow = false;

  switch (mode) {
    case 'swim':
      speedTarget = cruise;
      maxSpeed = cruise * 1.24;
      slowing = true;
      break;

    case 'explore':
      speedTarget = cruise * 1.12;
      maxSpeed = cruise * 1.32;
      slowing = true;
      wanderStrength *= 1.15;
      break;

    case 'investigate': {
      if (fish.targetKind !== null && fishes[fish.targetKind]) {
        const mate = fishes[fish.targetKind];
        const angle = fish.seed + time * .35;
        const radius = unit * .27;

        targetX = mate.x + Math.cos(angle) * radius;
        targetY = mate.y + Math.sin(angle) * radius;
        setPondFishTarget(fish, targetX, targetY, env);
      }

      speedTarget = cruise * .88;
      maxSpeed = cruise * 1.12;
      slowing = true;
      wanderStrength *= .55;
      turnFactor = 1.05;
      break;
    }

    case 'forage':
      speedTarget = fish.contextFoodSource ? cruise * 1.0 : cruise * .85;
      maxSpeed = cruise * 1.24;
      slowing = true;
      slowRadius = fish.contextFoodSource ? .35 : .5;
      wanderStrength *= .65;
      break;

    case 'pause':
      speedTarget = cruise * .5;
      maxSpeed = cruise * .62;
      slowing = true;
      wanderStrength = 0;
      turnFactor = .7;
      separationScale = .4;
      allowBurst = false;
      break;

    case 'linger':
      speedTarget = cruise * .58;
      maxSpeed = cruise * .78;
      slowing = true;
      wanderStrength *= .85;
      turnFactor = 1.05;
      break;

    case 'visit':
      speedTarget = cruise * .78;
      maxSpeed = cruise * 1.0;
      slowing = true;
      wanderStrength *= .65;
      break;

    case 'follow': {
      const mate = fishes[fish.targetKind];

      if (mate) {
        const gap = unit * (.36 + .06 * (1 - personality.sociability));
        const behindX = mate.x - Math.cos(mate.heading) * gap;
        const behindY = mate.y - Math.sin(mate.heading) * gap;
        const dxMate = mate.x - fish.x;
        const dyMate = mate.y - fish.y;
        const mateDistance = Math.sqrt(dxMate * dxMate + dyMate * dyMate);
        const dx = behindX - fish.x;
        const dy = behindY - fish.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        targetX = behindX;
        targetY = behindY;
        setPondFishTarget(fish, behindX, behindY, env);

        if (distance > .001) {
          const catchUp = mateDistance > gap ? (mateDistance - gap) * 1.45 : 0;
          const desired = clampPondNumber(
            (mate.speed || 0) * .98 + catchUp,
            unit * .04,
            Math.max(cruise * 1.35, dart * .84)
          );

          speedTarget = desired;
          maxSpeed = Math.max(cruise * 1.35, dart * .86);
        } else {
          speedTarget = (mate.speed || 0) * .8;
          maxSpeed = cruise * 1.2;
        }

        steering.targetX = targetX;
        steering.targetY = targetY;
      }

      slowing = false;
      wanderStrength *= .35;
      turnFactor = 1.12;
      allowBurst = false;
      break;
    }

    case 'companion': {
      const mate = fishes[fish.targetKind];

      if (mate) {
        const side = fish.companionSide >= 0 ? 1 : -1;
        const flank = unit * (.27 + .06 * (1 - personality.independence));
        const besideX = mate.x - Math.cos(mate.heading) * unit * .10 -
          Math.sin(mate.heading) * side * flank;
        const besideY = mate.y - Math.sin(mate.heading) * unit * .10 +
          Math.cos(mate.heading) * side * flank;
        const dx = besideX - fish.x;
        const dy = besideY - fish.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        targetX = besideX;
        targetY = besideY;
        setPondFishTarget(fish, besideX, besideY, env);
        speedTarget = clampPondNumber(
          (mate.speed || 0) * .96 + distance * 1.15,
          unit * .04,
          Math.max(cruise * 1.18, dart * .76)
        );
        maxSpeed = Math.max(cruise * 1.22, dart * .78);
        steering.targetX = targetX;
        steering.targetY = targetY;
      }

      slowing = false;
      wanderStrength *= .32;
      turnFactor = 1.08;
      allowBurst = false;
      break;
    }

    case 'group': {
      let cx = 0;
      let cy = 0;
      let count = 0;
      let avx = 0;
      let avy = 0;
      let vcount = 0;

      for (const other of fish.perceived) {
        if (other.mode === 'group' || other.mode === 'companion' || other.mode === 'follow') {
          cx += other.x;
          cy += other.y;
          avx += Math.cos(other.heading) * (other.speed || 0);
          avy += Math.sin(other.heading) * (other.speed || 0);
          count += 1;
          vcount += 1;
        }
      }

      if (!count) {
        for (const other of fish.perceived) {
          cx += other.x;
          cy += other.y;
          count += 1;
        }
      }

      if (count) {
        targetX = cx / count;
        targetY = cy / count;
        setPondFishTarget(fish, targetX, targetY, env);
        steering.targetX = targetX;
        steering.targetY = targetY;

        if (vcount) {
          alignmentX = avx / vcount;
          alignmentY = avy / vcount;
        }
      }

      speedTarget = cruise * 1.02;
      maxSpeed = cruise * 1.2;
      slowing = true;
      slowRadius = .7;
      minSlow = .35;
      wanderStrength *= .4;
      turnFactor = 1;
      allowBurst = false;
      separationScale = 1.15;
      break;
    }

    case 'avoid':
      speedTarget = cruise * 1.18;
      maxSpeed = cruise * 1.34;
      slowing = true;
      wanderStrength *= .55;
      turnFactor = 1.16;
      separationScale = 1.35;
      break;

    case 'play': {
      const mate = fish.targetKind !== null ? fishes[fish.targetKind] : null;

      if (mate) {
        // Weaving chase toward a point ahead and to the side of the
        // playmate, rather than orbiting in a fixed circle.
        const side = fish.companionSide >= 0 ? 1 : -1;
        const weave = .55 + .42 * Math.sin(time * 1.15 + fish.seed * 3.7);
        const reach = unit * (.2 + .08 * personality.playfulness);
        const angle = mate.heading + side * weave;

        targetX = mate.x + Math.cos(angle) * reach;
        targetY = mate.y + Math.sin(angle) * reach;
        speedTarget = dart * .72;
        maxSpeed = dart * .84;
        wanderStrength *= .45;
        turnFactor = 1.18;
        separationScale = .85;
      } else {
        speedTarget = dart * .68;
        maxSpeed = dart * .8;
        slowing = true;
        wanderStrength *= .7;
        turnFactor = 1.2;
      }

      steering.targetX = targetX;
      steering.targetY = targetY;
      break;
    }

    case 'dart':
      speedTarget = dart * .78;
      maxSpeed = dart * .95;
      slowing = true;
      slowRadius = .5;
      wanderStrength *= .35;
      turnFactor = 1.02;
      accelFactor = 1.25;
      break;

    case 'recover':
      speedTarget = cruise * .64;
      maxSpeed = cruise * .82;
      slowing = true;
      wanderStrength *= .55;
      turnFactor = .95;
      separationScale = .85;
      allowBurst = false;
      break;

    case 'flee':
      speedTarget = dart * 1.06;
      maxSpeed = dart * 1.16;
      wanderStrength = 0;
      turnFactor = 1.2;
      accelFactor = 1.35;
      separationScale = .45;
      allowBurst = false;
      break;

    default:
      speedTarget = cruise;
      maxSpeed = cruise * 1.15;
      slowing = true;
      break;
  }

  // After reaching a hover destination the fish slows down and looks
  // around while its remaining intention time runs out.
  if (hover && fish.targetArrived) {
    hoverNow = true;
    fish.lookHeading = wrapPondAngle(
      fish.lookHeading + Math.sin(time * .33 + fish.seed * 5.1) * dt * hover.lookDrift
    );
    speedTarget = unit * hover.speed;
    maxSpeed = Math.max(unit * hover.speed * 1.25, unit * .1);
    steering.targetX = targetX;
    steering.targetY = targetY;
  }

  let desiredX = 0;
  let desiredY = 0;

  if (hoverNow) {
    desiredX = Math.cos(fish.lookHeading) * speedTarget;
    desiredY = Math.sin(fish.lookHeading) * speedTarget;
  } else if (mode === 'pause') {
    const slowWeave = Math.sin(time * .27 + fish.seed * 3.1) * unit * .012;

    fish.lookHeading = wrapPondAngle(fish.lookHeading + Math.sin(time * .24 + fish.seed) * dt * .08);
    desiredX = Math.cos(fish.lookHeading) * unit * .025 + Math.cos(fish.lookHeading + Math.PI * .5) * slowWeave;
    desiredY = Math.sin(fish.lookHeading) * unit * .025 + Math.sin(fish.lookHeading + Math.PI * .5) * slowWeave;
  } else {
    const dx = targetX - fish.x;
    const dy = targetY - fish.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    if (distance > .001) {
      if (slowing && mode !== 'follow' && mode !== 'companion' && mode !== 'play' && mode !== 'flee') {
        speedTarget *= clampPondNumber(distance / (unit * slowRadius), minSlow, 1);
      }

      let burstFactor = 1;

      if (allowBurst && fish.burstMode === 1) {
        burstFactor = 1 + (0.22 + .28 * personality.energy) * (mode === 'play' || mode === 'dart' ? 1.2 : .72);
      } else if (allowBurst && fish.burstMode === 2) {
        burstFactor = .62;
      }

      speedTarget = Math.min(speedTarget * burstFactor, maxSpeed);
      desiredX = dx / distance * speedTarget;
      desiredY = dy / distance * speedTarget;
    }
  }

  // Wandering weave over the route, strongest while cruising.
  if (wanderStrength > 0 && (desiredX || desiredY)) {
    const angle = wanderStrength * (
      Math.sin(time * .83 + fish.seed * 12.7) * .7 +
      Math.sin(time * 1.71 + fish.seed * 6.1) * .35
    );

    if (angle !== 0) {
      const cosAngle = Math.cos(angle);
      const sinAngle = Math.sin(angle);
      const rotatedX = desiredX * cosAngle - desiredY * sinAngle;

      desiredY = desiredX * sinAngle + desiredY * cosAngle;
      desiredX = rotatedX;
    }
  }

  // Personal space and social forces.
  let socialX = 0;
  let socialY = 0;
  const personalRadius = unit * (
    .18 + .07 * personality.independence + .04 * personality.cautiousness - .05 * personality.sociability
  ) * (0.9 + 0.1 * (fish.size || 1));

  if (Array.isArray(fishes)) {
    const closeModes = mode === 'follow' || mode === 'companion' || mode === 'group' ||
      mode === 'play' || mode === 'investigate';
    const closeMate = fish.targetKind !== null ? fishes[fish.targetKind] : null;

    for (const other of fishes) {
      if (other === fish) {
        continue;
      }

      const dx = fish.x - other.x;
      const dy = fish.y - other.y;
      const distanceSquared = dx * dx + dy * dy;
      let threshold = personalRadius * separationScale;

      if (closeModes && other === closeMate) {
        threshold *= .68;
      }

      if (mode === 'flee') {
        threshold *= .55;
      } else if (mode === 'avoid') {
        threshold *= 1.25;
      } else if (needs.stress > .35) {
        threshold *= 1 + .22 * needs.stress * (1 - personality.sociability * .5);
      }

      if (distanceSquared < threshold * threshold) {
        const distance = Math.sqrt(distanceSquared);
        let pushX;
        let pushY;

        if (distance > .001) {
          pushX = dx / distance;
          pushY = dy / distance;
        } else {
          pushX = Math.cos(fish.seed);
          pushY = Math.sin(fish.seed);
        }

        const closeness = 1 - distance / threshold;
        const push = closeness * (.35 + .75 * closeness * closeness) * unit * (.52 + .25 * needs.stress);

        socialX += pushX * push;
        socialY += pushY * push;
      }
    }

    if (alignmentX || alignmentY) {
      socialX += alignmentX * .24 * (0.7 + .3 * personality.sociability);
      socialY += alignmentY * .24 * (0.7 + .3 * personality.sociability);
    }
  }

  // Anticipatory obstacle avoidance: look ahead along the current path.
  let avoidanceX = 0;
  let avoidanceY = 0;
  const lookAhead = .26 + Math.min(.34, fish.speed / Math.max(1, unit * .8));
  const cosHeading = Math.cos(fish.heading);
  const sinHeading = Math.sin(fish.heading);
  const predictX = fish.x + cosHeading * fish.speed * lookAhead;
  const predictY = fish.y + sinHeading * fish.speed * lookAhead;
  const lilyStrength = mode === 'visit' ? .55 : mode === 'forage' ? .78 : mode === 'pause' ? .85 : 1;

  for (const lily of env.lilies) {
    const cx = lily.x * env.width;
    const cy = lily.y * env.height;
    const radius = unit * lily.size + unit * .09;
    const influence = radius * 1.23 + unit * .12;
    const dx = fish.x - cx;
    const dy = fish.y - cy;
    const distanceSquared = dx * dx + dy * dy;

    if (distanceSquared < influence * influence && distanceSquared > .0001) {
      const distance = Math.sqrt(distanceSquared);
      let tangentX = -dy / distance;
      let tangentY = dx / distance;

      if (tangentX * cosHeading + tangentY * sinHeading < 0) {
        tangentX = -tangentX;
        tangentY = -tangentY;
      }

      const force = (1 - distance / influence) * lilyStrength;

      avoidanceX += ((dx / distance) * .85 + tangentX * .6) * force * unit * .36;
      avoidanceY += ((dy / distance) * .85 + tangentY * .6) * force * unit * .36;
    }

    const pdx = predictX - cx;
    const pdy = predictY - cy;
    const predictInfluence = radius * 1.2 + unit * .16;
    const predictDistanceSquared = pdx * pdx + pdy * pdy;

    if (predictDistanceSquared < predictInfluence * predictInfluence && predictDistanceSquared > .0001) {
      const distance = Math.sqrt(predictDistanceSquared);
      let tangentX = -pdy / distance;
      let tangentY = pdx / distance;

      if (tangentX * cosHeading + tangentY * sinHeading < 0) {
        tangentX = -tangentX;
        tangentY = -tangentY;
      }

      const force = (1 - distance / predictInfluence) * lilyStrength * .72;

      avoidanceX += ((pdx / distance) * .85 + tangentX * .6) * force * unit * .36;
      avoidanceY += ((pdy / distance) * .85 + tangentY * .6) * force * unit * .36;
    }
  }

  // Soft, anticipatory walls. A gentle inward bias keeps fish from
  // hugging the edges once they are near them.
  const wallBand = unit * (.18 + .12 * Math.min(1.8, fish.speed / Math.max(1, cruise)));
  const checkX = fish.x + cosHeading * fish.speed * .38;
  const checkY = fish.y + sinHeading * fish.speed * .38;
  const left = margins.x + wallBand;
  const right = env.width - margins.x - wallBand;
  const top = margins.y + wallBand;
  const bottom = env.height - margins.y - wallBand;

  if (checkX < left) {
    avoidanceX += clampPondNumber((left - checkX) / wallBand, 0, 1.6) * unit * .52;
  }

  if (checkX > right) {
    avoidanceX -= clampPondNumber((checkX - right) / wallBand, 0, 1.6) * unit * .52;
  }

  if (checkY < top) {
    avoidanceY += clampPondNumber((top - checkY) / wallBand, 0, 1.6) * unit * .52;
  }

  if (checkY > bottom) {
    avoidanceY -= clampPondNumber((checkY - bottom) / wallBand, 0, 1.6) * unit * .52;
  }

  if (fish.x < margins.x + wallBand * .65) {
    avoidanceX += clampPondNumber((margins.x + wallBand * .65 - fish.x) / (wallBand * .65), 0, 1) * unit * .16;
  }

  if (fish.x > env.width - margins.x - wallBand * .65) {
    avoidanceX -= clampPondNumber((fish.x - (env.width - margins.x - wallBand * .65)) / (wallBand * .65), 0, 1) * unit * .16;
  }

  if (fish.y < margins.y + wallBand * .65) {
    avoidanceY += clampPondNumber((margins.y + wallBand * .65 - fish.y) / (wallBand * .65), 0, 1) * unit * .16;
  }

  if (fish.y > env.height - margins.y - wallBand * .65) {
    avoidanceY -= clampPondNumber((fish.y - (env.height - margins.y - wallBand * .65)) / (wallBand * .65), 0, 1) * unit * .16;
  }

  samplePondCurrent(env, fish.x, fish.y, steering);
  const currentX = steering.currentX;
  const currentY = steering.currentY;

  desiredX += socialX + avoidanceX + currentX * .85;
  desiredY += socialY + avoidanceY + currentY * .85;

  // Alertness pulls curious/bold fish slightly toward the disturbance
  // and pushes cautious fish slightly away; it fades with time.
  if (fish.alert > .04 && mode !== 'flee' && mode !== 'pause') {
    const ax = fish.alertX - fish.x;
    const ay = fish.alertY - fish.y;
    const distance = Math.sqrt(ax * ax + ay * ay);

    if (distance > .001) {
      const reaction = clampPondNumber(
        personality.curiosity * .72 + personality.boldness * .3 - personality.cautiousness * .48,
        -1,
        1
      );
      const pull = unit * .11 * fish.alert * reaction;

      if (pull !== 0) {
        desiredX += ax / distance * pull;
        desiredY += ay / distance * pull;
      }
    }
  }

  steering.targetX = targetX;
  steering.targetY = targetY;
  steering.desiredX = desiredX;
  steering.desiredY = desiredY;
  steering.avoidanceX = avoidanceX;
  steering.avoidanceY = avoidanceY;
  steering.socialX = socialX;
  steering.socialY = socialY;

  const desiredMagnitude = Math.sqrt(desiredX * desiredX + desiredY * desiredY);
  const finalMaxSpeed = mode === 'pause' ? unit * .12 : maxSpeed * 1.12;
  const desiredSpeedTarget = Math.min(desiredMagnitude, finalMaxSpeed);
  let desiredHeading = fish.heading;

  if (mode === 'pause') {
    desiredHeading = typeof fish.lookHeading === 'number' ? fish.lookHeading : fish.heading;
  } else if (desiredMagnitude > .001) {
    desiredHeading = Math.atan2(desiredY, desiredX);
  }

  const previousSpeed = fish.speed;
  const energyTurn = .82 + .26 * needs.energy;
  const speedTurn = 1 / (1 + fish.speed / Math.max(1, unit * .9));
  const turnRate = mode === 'pause'
    ? config.agility * .32
    : Math.min(2.2, config.agility * 1.08 * energyTurn * turnFactor * (.48 + .52 * speedTurn));
  const turn = wrapPondAngle(desiredHeading - fish.heading);
  const turnStep = clampPondNumber(turn, -turnRate * dt, turnRate * dt);

  fish.heading += turnStep;
  fish.turnBend += ((turnRate > 0 ? turnStep / Math.max(.0001, turnRate * dt) : 0) - fish.turnBend) * Math.min(1, dt * 7);

  const accelerating = desiredSpeedTarget > fish.speed;
  const gliding = fish.burstMode === 2 && allowBurst;
  const accelBase = unit * config.acceleration * (.82 + .32 * needs.energy) * accelFactor;
  const accelerateRate = accelerating
    ? accelBase * (mode === 'flee' || mode === 'play' ? 1.35 : 1.1)
    : accelBase * (gliding ? .55 : mode === 'pause' ? 1.55 : 1.25);

  fish.speed += clampPondNumber(
    desiredSpeedTarget - fish.speed,
    -accelerateRate * dt,
    accelerateRate * dt
  );

  if (!Number.isFinite(fish.speed) || fish.speed < 0) {
    fish.speed = 0;
  }

  const moveCos = Math.cos(fish.heading);
  const moveSin = Math.sin(fish.heading);

  fish.x += moveCos * fish.speed * dt;
  fish.y += moveSin * fish.speed * dt;

  if (mode === 'pause') {
    // Resting fish drift very slightly with the current.
    fish.x += currentX * dt * .55;
    fish.y += currentY * dt * .55;
  }

  const hardMarginX = Math.min(unit * .12, env.width * .08);
  const hardMarginY = Math.min(unit * .10, env.height * .08);

  fish.x = env.width > hardMarginX * 2 ? clampPondNumber(fish.x, hardMarginX, env.width - hardMarginX) : env.width / 2;
  fish.y = env.height > hardMarginY * 2 ? clampPondNumber(fish.y, hardMarginY, env.height - hardMarginY) : env.height / 2;

  fish.speedFactor = fish.speed / Math.max(.001, unit * config.cruise);

  const speedChange = dt > 0 ? (fish.speed - previousSpeed) / Math.max(.001, unit * config.acceleration * dt) : 0;
  let effort = .27 + .5 * Math.min(1.6, fish.speedFactor) + .28 * Math.max(0, speedChange) +
    (mode === 'flee' || mode === 'play' || mode === 'dart' ? .17 : 0) + needs.stress * .12;

  if (gliding) {
    effort *= .68;
  }

  if (mode === 'pause') {
    effort = Math.min(effort, .24);
  }

  fish.tailEffort = clampPondNumber(effort, 0, 1.8);
  const beatRate = (.45 + 1.72 * Math.min(1.6, fish.tailEffort) + .22 * Math.max(0, fish.speedFactor - 1)) *
    (mode === 'pause' ? .62 : 1) * (1 + .08 * Math.sin(time * .7 + fish.seed * 3.1));

  fish.beat += dt * beatRate;

  const depthLift = mode === 'dart' || mode === 'play' || mode === 'flee' ? .06 : 0;
  const depthDrop = mode === 'pause' || mode === 'recover' ? -.08 : mode === 'linger' ? -.03 : 0;

  fish.depth = clampPondNumber(
    .84 + .12 * Math.sin(time * .24 + fish.seed * 17) + depthLift + depthDrop + needs.stress * .03,
    .62,
    .98
  );

  return fish;
};

const stepPondFish = (fish, fishes, env, dt, rng = Math.random) => {
  if (!Number.isFinite(dt) || dt <= 0) {
    return fish;
  }

  const pond = pondEnvOrDefault(env);
  const context = { light: pondLightLevel(pond.hour), nearestDistance: Infinity };

  return stepPondFishWithContext(fish, fishes, pond, dt, rng, context);
};

const stepPondFishes = (fishes, env, dt, rng = Math.random) => {
  if (!Array.isArray(fishes)) {
    return fishes;
  }

  if (!Number.isFinite(dt) || dt <= 0) {
    return fishes;
  }

  const pond = pondEnvOrDefault(env);
  const context = { light: pondLightLevel(pond.hour), nearestDistance: Infinity };

  for (const fish of fishes) {
    stepPondFishWithContext(fish, fishes, pond, dt, rng, context);
  }

  // Hard minimum separation protects against two fish briefly crossing
  // through each other during fast opposing turns.
  const minDistance = pond.unit * .075;
  const minDistanceSquared = minDistance * minDistance;

  for (let i = 0; i < fishes.length; i++) {
    const a = fishes[i];

    for (let j = i + 1; j < fishes.length; j++) {
      const b = fishes[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const distanceSquared = dx * dx + dy * dy;

      if (distanceSquared >= minDistanceSquared) {
        continue;
      }

      let distance = Math.sqrt(distanceSquared);
      let nx;
      let ny;

      if (distance > .001) {
        nx = dx / distance;
        ny = dy / distance;
      } else {
        nx = Math.cos(a.seed + b.seed);
        ny = Math.sin(a.seed + b.seed);
        distance = 0;
      }

      const push = (minDistance - distance) * .5;

      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
    }
  }

  const manageX = Math.min(pond.unit * .12, pond.width * .08);
  const manageY = Math.min(pond.unit * .10, pond.height * .08);

  for (const fish of fishes) {
    fish.x = pond.width > manageX * 2 ? clampPondNumber(fish.x, manageX, pond.width - manageX) : pond.width / 2;
    fish.y = pond.height > manageY * 2 ? clampPondNumber(fish.y, manageY, pond.height - manageY) : pond.height / 2;
  }

  // Discard long-eaten food so pond managers can feed over time without
  // keeping stale entries around.
  if (Array.isArray(pond.food) && pond.food.length) {
    for (let index = pond.food.length - 1; index >= 0; index--) {
      const food = pond.food[index];

      if (food && food.depleted && Number.isFinite(food.depletedAt) && pond.time - food.depletedAt > 25) {
        pond.food.splice(index, 1);
      }
    }
  }

  return fishes;
};

const addPondFood = (env, x, y, amount = 1) => {
  if (!env || typeof env !== 'object' || !Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }

  if (!Array.isArray(env.food)) {
    env.food = [];
  }

  if (env.food.length >= 24) {
    env.food.shift();
  }

  // Keep food inside the reachable part of the pond and out of lily pads,
  // otherwise fish could target a clamped point and never reach the pinch.
  let fx = x;
  let fy = y;

  if (Number.isFinite(env.width) && Number.isFinite(env.height) &&
    Number.isFinite(env.unit) && Array.isArray(env.lilies)) {
    const reachable = clampPondPoint({ x, y }, env);

    fx = reachable.x;
    fy = reachable.y;
  }

  const food = { x: fx, y: fy, amount: Math.max(.01, pondNumber(amount, 1)) };

  env.food.push(food);

  return food;
};

const getPondFishDebugInfo = (fish, fishes) => {
  const relationships = [];

  if (fish.relationships instanceof Map) {
    for (const [other, relationship] of fish.relationships.entries()) {
      relationships.push({
        fish: other.id,
        familiarity: relationship.familiarity,
        affinity: relationship.affinity,
        lastSeen: relationship.lastSeen
      });
    }
  }

  return {
    id: fish.id,
    behavior: fish.mode,
    behaviorLabel: pondBehaviorLabels[fish.mode] || fish.mode,
    x: fish.x,
    y: fish.y,
    heading: fish.heading,
    speed: fish.speed,
    target: fish.target ? { x: fish.target.x, y: fish.target.y } : null,
    targetFish: fish.targetKind,
    personality: { ...fish.personality },
    needs: { ...fish.needs },
    utilities: { ...fish.utilities },
    steering: { ...fish.steering },
    perceptionRadius: fish.perceivedRadius,
    perceived: fish.perceived.map((other) => other.id),
    relationships,
    recentDecisions: fish.recentDecisions.slice(),
    companion: fish.companion ? fish.companion.id : null,
    reason: fish.lastReason,
    stress: fish.needs.stress,
    alert: fish.alert,
    memory: {
      events: fish.memory.events.length,
      food: fish.memory.food.length,
      habituation: fish.memory.habituation.length
    }
  };
};

module.exports = {
  backgroundPondLilies,
  backgroundPondFishKinds,
  pondFishTraitNames,
  pondFishNeedNames,
  pondBehaviorNames,
  pondBehaviorLabels,
  createPondPersonality,
  createPondFish,
  createPondFishes,
  stepPondFish,
  stepPondFishes,
  scalePondFishes,
  reactPondFishesToRipple,
  addPondFood,
  computePondFishUtilities,
  choosePondFishBehaviour,
  getPondFishDebugInfo,
  samplePondCurrent,
  pondLightLevel
};
