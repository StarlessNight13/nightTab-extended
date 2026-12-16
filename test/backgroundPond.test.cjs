const assert = require('node:assert/strict');
const test = require('node:test');
const {
  backgroundPondDefault,
  backgroundPondDefaultPalette,
  normalizeBackgroundPond,
  getBackgroundPondSettings,
  ensureBackgroundPond,
  buildBackgroundPondPalette
} = require('../src/component/backgroundPond/index.cjs');

test('defaults pond settings when none are saved yet', () => {
  assert.deepEqual(normalizeBackgroundPond(undefined), backgroundPondDefault);
  assert.deepEqual(normalizeBackgroundPond({}), backgroundPondDefault);
  assert.deepEqual(getBackgroundPondSettings({}), backgroundPondDefault);
  assert.deepEqual(getBackgroundPondSettings(undefined), backgroundPondDefault);
});

test('keeps valid pond settings and clamps numeric ranges', () => {
  assert.deepEqual(
    normalizeBackgroundPond({ opacity: 40, speed: 150, animate: false, themeColors: true }),
    { opacity: 40, speed: 150, animate: false, themeColors: true }
  );
  assert.deepEqual(
    normalizeBackgroundPond({ opacity: -10, speed: 999, animate: 'yes', themeColors: 'yes' }),
    { opacity: 0, speed: 200, animate: true, themeColors: false }
  );
  assert.deepEqual(
    normalizeBackgroundPond({ opacity: 'nope', speed: NaN, animate: 0 }),
    backgroundPondDefault
  );
});

test('fills pond settings into backgrounds from presets and older saves', () => {
  const presetBackground = { type: 'theme', image: {}, video: {} };
  const pond = ensureBackgroundPond(presetBackground);

  assert.deepEqual(pond, backgroundPondDefault);
  assert.deepEqual(presetBackground.pond, backgroundPondDefault);

  const savedBackground = { pond: { opacity: 25 } };

  assert.deepEqual(ensureBackgroundPond(savedBackground), { opacity: 25, speed: 100, animate: true, themeColors: false });
});

test('reading settings does not mutate the saved background', () => {
  const background = { type: 'pond' };

  getBackgroundPondSettings(background);

  assert.deepEqual(background, { type: 'pond' });
});
