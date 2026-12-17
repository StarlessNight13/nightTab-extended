const assert = require('node:assert/strict');
const test = require('node:test');
const { performance } = require('node:perf_hooks');

test('pond renderer suspends while hidden, resumes smoothly, feeds and toggles debug', async () => {
  const saved = {
    window: global.window,
    document: global.document,
    requestAnimationFrame: global.requestAnimationFrame,
    cancelAnimationFrame: global.cancelAnimationFrame
  };
  const texts = [];
  const drawn = [];
  let strokes = 0;
  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: '',
    textAlign: '',
    setTransform() {},
    clearRect() {},
    fillText(text, x, y) {
      texts.push(String(text));
      drawn.push({ text: String(text), x, y });
    },
    save() {},
    restore() {},
    fillRect() {},
    beginPath() {},
    arc() {},
    stroke() { strokes += 1; },
    moveTo() {},
    lineTo() {}
  };
  const canvas = {
    width: 0,
    height: 0,
    style: {},
    setAttribute() {},
    getContext() { return ctx; }
  };
  const listeners = new Map();
  const addListener = (map, type, fn) => {
    if (!map.has(type)) {
      map.set(type, new Set());
    }

    map.get(type).add(fn);
  };
  const removeListener = (map, type, fn) => {
    if (map.has(type)) {
      map.get(type).delete(fn);
    }
  };
  const dispatch = (map, type, event) => {
    for (const fn of [...(map.get(type) || [])]) {
      fn(event);
    }
  };
  const windowListeners = new Map();
  const documentListeners = new Map();
  const reducedMotionListeners = new Map();
  const reducedMotion = {
    matches: false,
    addEventListener(type, fn) { addListener(reducedMotionListeners, type, fn); },
    removeEventListener(type, fn) { removeListener(reducedMotionListeners, type, fn); }
  };

  global.window = {
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
    location: { search: '' },
    addEventListener(type, fn) { addListener(windowListeners, type, fn); },
    removeEventListener(type, fn) { removeListener(windowListeners, type, fn); },
    matchMedia() { return reducedMotion; }
  };
  global.document = {
    hidden: false,
    createElement() { return canvas; },
    addEventListener(type, fn) { addListener(documentListeners, type, fn); },
    removeEventListener(type, fn) { removeListener(documentListeners, type, fn); }
  };

  let nextRafId = 0;
  const rafs = new Map();

  global.requestAnimationFrame = (callback) => {
    nextRafId += 1;
    rafs.set(nextRafId, callback);

    return nextRafId;
  };
  global.cancelAnimationFrame = (id) => {
    rafs.delete(id);
  };

  const runFrame = (now) => {
    const entry = rafs.entries().next().value;

    if (!entry) {
      return false;
    }

    const [id, callback] = entry;

    rafs.delete(id);
    callback(now);

    return true;
  };

  try {
    const { Pond } = await import('../src/component/backgroundPond/index.js');
    const pondSettings = { opacity: 100, speed: 100, fishSize: 100, animate: true, themeColors: false };
    const pond = new Pond({
      getSettings: () => pondSettings,
      getPalette: false,
      isActive: () => true,
      getHour: () => 21,
      debug: false
    });

    pond.bind.add();
    texts.length = 0;

    let now = performance.now();

    for (let i = 0; i < 24; i++) {
      now += 1000 / 24;
      assert.equal(runFrame(now), true);
    }

    assert.ok(texts.length > 0);
    assert.equal(texts.some((text) => text.includes('needs hunger')), false, 'debug overlay should default off');

    // Debug overlay is opt-in and shows all required state.
    texts.length = 0;
    strokes = 0;
    pond.setDebug(true);
    assert.ok(texts.some((text) => text.includes('needs hunger')));
    assert.ok(texts.some((text) => text.includes('traits cur')));
    assert.ok(texts.some((text) => text.includes('util ')));
    assert.ok(texts.some((text) => text.includes('relationships')));
    assert.ok(texts.some((text) => text.includes('recent ')));
    assert.ok(texts.some((text) => text.includes('r=')));
    assert.ok(strokes >= 3, 'debug overlay should draw perception and steering vectors');

    const info = pond.getDebugInfo();

    assert.equal(info.length, 3);
    assert.ok(info.every((item) => item.utilities && item.needs && item.personality && item.steering));

    pond.setDebug(false);

    // Feeding returns a food object that fish can later find.
    const food = pond.feed(500, 400, .7);

    assert.ok(food && food.amount === .7 && food.depleted !== true);
    const defaultFood = pond.feed();

    assert.ok(defaultFood && defaultFood.amount === 1);

    // Clicking the open pond drops food exactly where the pointer clicked.
    drawn.length = 0;
    dispatch(windowListeners, 'pointerdown', {
      button: 0,
      clientX: 613.5,
      clientY: 477.5,
      target: null
    });
    now += 1000 / 24;
    assert.equal(runFrame(now), true);
    assert.ok(
      drawn.some((item) => item.text === 'o' && Math.abs(item.x - 613.5) < .001 && Math.abs(item.y - 477.5) < .001),
      'click should place a food glyph at the clicked point'
    );

    // Passing pointer movement updates the pond environment without errors.
    dispatch(windowListeners, 'pointermove', { clientX: 620, clientY: 420 });
    now += 1000 / 24;
    assert.equal(runFrame(now), true);

    // Hiding the tab stops the animation loop and freezes the fish.
    const beforeHide = pond.getDebugInfo();

    global.document.hidden = true;
    dispatch(documentListeners, 'visibilitychange', {});
    assert.equal(rafs.size, 0, 'no animation frame should be queued while hidden');
    assert.equal(runFrame(now + 1000), false);

    const frozen = pond.getDebugInfo();

    for (let i = 0; i < frozen.length; i++) {
      assert.equal(frozen[i].x, beforeHide[i].x);
      assert.equal(frozen[i].y, beforeHide[i].y);
    }

    // Showing the tab again restarts the loop and caps a long hidden gap.
    global.document.hidden = false;
    dispatch(documentListeners, 'visibilitychange', {});
    assert.equal(rafs.size, 1);

    const resumeNow = now + 10000;

    assert.equal(runFrame(resumeNow), true);
    assert.equal(rafs.size, 1);

    const resumed = pond.getDebugInfo();

    for (let i = 0; i < resumed.length; i++) {
      assert.ok(Number.isFinite(resumed[i].x + resumed[i].y + resumed[i].heading + resumed[i].speed));
      const jump = Math.hypot(resumed[i].x - frozen[i].x, resumed[i].y - frozen[i].y);

      assert.ok(jump < 120, `resume jumped too far: ${jump}`);
    }

    // Changing the size setting redraws fish larger while paused.
    pondSettings.animate = false;
    texts.length = 0;
    pondSettings.fishSize = 50;
    pond.sync();
    const smallFishGlyphs = texts.length;

    texts.length = 0;
    pondSettings.fishSize = 200;
    pond.sync();
    const largeFishGlyphs = texts.length;

    assert.ok(largeFishGlyphs > smallFishGlyphs, 'larger fish setting should draw more fish cells');

    pond.bind.remove();
    assert.equal(rafs.size, 0);
  } finally {
    if (saved.window === undefined) {
      delete global.window;
    } else {
      global.window = saved.window;
    }

    if (saved.document === undefined) {
      delete global.document;
    } else {
      global.document = saved.document;
    }

    if (saved.requestAnimationFrame === undefined) {
      delete global.requestAnimationFrame;
    } else {
      global.requestAnimationFrame = saved.requestAnimationFrame;
    }

    if (saved.cancelAnimationFrame === undefined) {
      delete global.cancelAnimationFrame;
    } else {
      global.cancelAnimationFrame = saved.cancelAnimationFrame;
    }

  }
});
