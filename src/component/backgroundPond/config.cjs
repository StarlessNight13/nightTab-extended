// Static pond configuration shared by the simulation and the renderer.

// Lily pads as fractions of the pond, shared by the renderer and by the
// fish, which steer around them and sometimes go to visit one.
const backgroundPondLilies = [
  { x: .43, y: .13, size: .277, angle: -1.55, flower: true },
  { x: .105, y: .46, size: .208, angle: -.98, flower: true },
  { x: .72, y: .854, size: .306, angle: -2.26, flower: false }
];

// Base temperaments. Speeds are multiples of the pond unit (the same
// scale the fish are drawn at), turn rates are radians per second and
// accelerations are pond units per second squared. The personality
// values are the starting point for each fish's persistent traits; a
// small seeded variation is layered on top when a fish is created so
// that two fish of the same kind are still individuals.
const backgroundPondFishKinds = [
  {
    size: 1.06,
    cruise: .20,
    dart: .48,
    agility: 1.5,
    acceleration: .45,
    curiosity: .35,
    fleeRadius: .55,
    wander: .45,
    pauseChance: .20,
    pauseLength: 1.3,
    personality: {
      curiosity: .36,
      sociability: .46,
      boldness: .50,
      energy: .32,
      cautiousness: .46,
      playfulness: .24,
      independence: .58,
      appetite: .42
    }
  },
  {
    size: .85,
    cruise: .27,
    dart: .68,
    agility: 2.4,
    acceleration: .75,
    curiosity: .80,
    fleeRadius: .50,
    wander: .75,
    pauseChance: .10,
    pauseLength: .8,
    personality: {
      curiosity: .80,
      sociability: .58,
      boldness: .62,
      energy: .84,
      cautiousness: .28,
      playfulness: .78,
      independence: .42,
      appetite: .60
    }
  },
  {
    size: .82,
    cruise: .23,
    dart: .58,
    agility: 2.0,
    acceleration: .60,
    curiosity: .55,
    fleeRadius: .70,
    wander: .60,
    pauseChance: .15,
    pauseLength: 1,
    personality: {
      curiosity: .55,
      sociability: .40,
      boldness: .32,
      energy: .55,
      cautiousness: .78,
      playfulness: .34,
      independence: .56,
      appetite: .50
    }
  }
];

module.exports = {
  backgroundPondLilies,
  backgroundPondFishKinds
};
