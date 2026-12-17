const { backgroundPondLilies, backgroundPondFishKinds } = require('./config.cjs');
const fishSimulation = require('./fish.cjs');

const backgroundPondDefault = {
  opacity: 100,
  speed: 100,
  fishSize: 100,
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
  speed: { min: 0, max: 200 },
  fishSize: { min: 50, max: 200 }
};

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
    fishSize: clampPondValue(source.fishSize, backgroundPondLimits.fishSize, backgroundPondDefault.fishSize),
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

// Fish behaviour lives in fish.cjs so it can be tested and profiled in
// Node without a DOM; this module re-exports the original surface plus the
// new simulation helpers.
const {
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
} = fishSimulation;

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
