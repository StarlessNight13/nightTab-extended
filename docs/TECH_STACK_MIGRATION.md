# Tech Stack Target and Migration Plan

## Objective

Modernize nightTab Extended into a lightweight, local-first, extensible new-tab platform. Preserve the existing visual identity, customization, bookmarks, groups, themes, backgrounds, supported browsers, and backup compatibility. Migrate incrementally; every phase must leave a usable application.

## Target stack

| Area | Target |
| --- | --- |
| Language | Strict TypeScript; allow JS during migration |
| Extension tooling | WXT, Manifest V3 where supported |
| Bundler | WXT-compatible Vite / Rolldown |
| UI | SolidJS |
| UI state | Solid signals and stores |
| Persistence | Typed storage adapters; retain existing storage initially |
| Large data | IndexedDB, optionally Dexie when justified |
| Runtime validation | Valibot |
| Dates/time | Native Date and Intl where practical |
| Drag and drop | Retain SortableJS initially |
| Styling | Modern vanilla CSS and runtime CSS variables |
| Unit/component tests | Vitest and Solid Testing Library |
| E2E | Playwright, including real extension smoke tests |
| Lint/format | ESLint or Oxlint; Prettier or Oxfmt |
| Simulation | Independent TypeScript engines |
| Background computation | Web Workers and OffscreenCanvas where profiling and browser support justify them |

Verify compatible stable versions before installing; do not force TypeScript 6, Vite 8 or Rolldown if WXT compatibility is not established. Retain existing tests until equivalent coverage exists. Do not introduce React, Redux, Tailwind, a backend, heavy UI libraries, neural networks, Rust or WASM without a demonstrated requirement.

## Architecture

Prefer feature-first modules with explicit public interfaces and ownership of domain logic, UI, state, settings and tests. Keep domain logic independent of DOM and Solid. Shared code must not depend on feature internals. Avoid a global event bus or generic engine abstractions unless actual reuse warrants them.

```text
src/
  entrypoints/
    newtab/
    background/       # only if extension functionality requires it
  app/
    bootstrap/
    providers/
    lifecycle/
  core/
    storage/
    migrations/
    settings/
    platform/
    events/
  features/
    bookmarks/
    groups/
    search/
    clock/
    themes/
    backgrounds/
    koi-pond/
    import-export/
  engines/
    simulation/
    rendering/
    animation/
  shared/
    ui/
    hooks/
    schemas/
    types/
    utilities/
  workers/
```

This is a target layout, not a requirement to create empty directories. Use WXT's supported entrypoint conventions. Keep koi-specific simulation code inside its feature; extract reusable engine primitives only when justified. Maintain a standalone web/GitHub Pages build sharing application code with extension builds.

## Storage and compatibility

- Inventory current storage keys, schemas, image storage, backup formats and migration behavior.
- Introduce typed asynchronous adapters for settings, bookmarks, themes and assets; preserve current backends initially.
- Validate loaded data and imported backups with Valibot; distinguish corrupt data from older valid schemas.
- Use explicit versioned migrations with fixtures, recovery and idempotence tests. Never silently discard user data.
- Preserve existing import/export compatibility; document unavoidable format changes and provide recovery/export paths.
- Batch writes where appropriate, flush pending writes safely, and handle multiple new-tab instances without lost updates.
- Adopt IndexedDB/Dexie only for demonstrated large-data or transactional requirements; do not duplicate sources of truth.

## Modular background system

Introduce a registry and lifecycle contract for static and interactive backgrounds. Only the selected background should load and run. Switching backgrounds must release animation callbacks, event listeners, workers, timers, GPU resources and other owned resources. Use lazy imports and handle initialization failure with a safe fallback.

Illustrative interface (adapt to actual renderer and lifecycle requirements):

```ts
interface BackgroundModule<TSettings> {
  id: string;
  initialize(context: BackgroundContext): Promise<void>;
  start(): void;
  pause(): void;
  resume(): void;
  resize(width: number, height: number): void;
  updateSettings(settings: TSettings): void;
  dispose(): void;
}
```

Define lifecycle ownership, cancellation of asynchronous initialization, idempotent cleanup and behavior on visibility changes. Prevent stale initialization from activating a previously selected background. Keep background settings typed and versioned. Future backgrounds (e.g. fireflies, galaxy, miniature ecosystems) should not require core changes.

## Koi pond simulation

Keep simulation state outside Solid reactive UI state. UI may consume throttled snapshots for settings/debugging, but per-frame fish positions must not trigger component updates.

```text
features/koi-pond/
  brain/       # utility AI, perception, personality, memory, needs
  behaviors/   # explore, rest, socialize, forage, investigate
  movement/    # steering, locomotion, avoidance
  world/       # environment, spatial queries, disturbances
  rendering/
  simulation/
  settings/
  debug/
  tests/
```

Use a hybrid of utility-based decisions and behavior execution/steering where appropriate. Model individual personalities, changing needs, limited perception, short-term memory, social preferences, natural movement and environmental reactions. Use decision commitment, hysteresis and cooldowns to avoid oscillation. Keep the pond relaxing and autonomous; no mandatory feeding, breeding, disease or death mechanics. Do not script emergent scenarios or make every fish react identically.

Separate simulation and rendering clocks. Initial tuning targets (not hard requirements):

| System | Frequency |
| --- | --- |
| Rendering | Up to 60 FPS |
| Movement | 30–60 Hz |
| Perception | 5–10 Hz |
| Brain decisions | 2–5 Hz |
| Social relationships | 1–2 Hz |
| Internal needs | Around 1 Hz |
| Persistent memory, if needed | Event-driven |

Use bounded time steps, interpolation where useful, staggered decision updates, seeded randomness for reproducible tests, and bounded memory. Avoid catch-up storms on tab resumption. Add spatial partitioning only when neighbor-query profiling warrants it. Provide opt-in debug visualization for behavior, targets, needs, utility scores, perception and steering.

## Performance and lifecycle

Treat startup latency and idle resource consumption as primary requirements for a new-tab extension.

- Centralize lifecycle ownership and visibility handling; suspend unnecessary work in hidden tabs.
- Lazy-load inactive backgrounds and settings panels; avoid unnecessary startup dependencies.
- Coordinate animation scheduling without forcing unrelated features into one monolithic loop.
- Avoid hot-loop allocations and high-frequency reactive state updates.
- Support reduced motion and adaptive rendering quality where appropriate.
- Evaluate workers and OffscreenCanvas with measured main-thread benefit, transfer overhead, CSP and browser compatibility; retain a fallback.
- Measure cold/warm startup, bundle size, frame times (including p95), long tasks, CPU/GPU usage where measurable, memory, and hidden-tab activity.
- Test multiple open new tabs, repeated background switching, resize, visibility transitions, and prolonged simulation.
- Establish baseline measurements and explicit regression budgets before migration; record browser, hardware, workload and methodology. Do not claim performance improvements without evidence.

## Migration roadmap

Each phase must have small reviewable tasks, dependencies, tests, acceptance criteria and rollback notes. Do not mix unrelated build, data and UI changes in a single large PR.

### Phase 0 — Baseline and safety

Inventory dependencies, global state, component coupling, extension manifests, asset/locale packaging, storage, rendering and current koi implementation. Verify current builds, lint and tests. Capture representative backup fixtures, visual baselines and performance measurements. Add startup smoke tests. Inspect and resolve any obsolete build configuration.

**Exit:** reproducible baseline, documented browser targets, regression budgets and recovery fixtures.

### Phase 1 — WXT and Vite

Move new-tab entrypoint and manifest generation to WXT. Reproduce assets, locales, extension packaging, permissions, CSP and standalone web deployment. Keep existing JS UI working. Verify Chrome and Firefox targets as applicable. Remove Webpack and build-only dependencies only after parity.

**Exit:** working development and production builds, extension packages and standalone web output with feature parity.

### Phase 2 — Strict TypeScript foundation

Introduce strict TS with temporary JS interoperability. Type utilities, application state, bookmarks, groups, themes, icons/images and persisted models. New code should normally be TS. Avoid blanket any and unsafe casts.

**Exit:** typed core models and interfaces, passing type checks and existing tests.

### Phase 3 — Storage, validation and migrations

Implement typed adapters, Valibot schemas, versioned migrations, import/export validation and recovery. Preserve existing backends and data. Add migration and multi-tab regression tests before changing storage implementations.

**Exit:** all core persistence operations pass through tested, typed boundaries without data loss.

### Phase 4 — Feature-first domain architecture

Extract bookmark/group mutations, search, theme logic and settings from DOM rendering. Replace shared mutable objects with explicit ownership and domain interfaces. Introduce feature boundaries incrementally, using temporary adapters. Test pure domain logic.

**Exit:** major domain operations run independently of DOM and feature internals are not cross-imported.

### Phase 5 — Background and lifecycle foundation

Implement the background registry, lazy loading, lifecycle manager and cleanup contract. Adapt existing backgrounds without redesigning visuals. Test switching, hidden tabs, reduced motion, cancellation and failures.

**Exit:** backgrounds can be independently initialized, paused, resumed and disposed without leaks or duplicated loops.

### Phase 6 — Independent koi simulation engine

Separate existing fish brains, world state, movement and rendering into testable TS modules. Preserve existing behavior first. Establish simulation clock, deterministic tests and profiling harness. Integrate with background lifecycle.

**Exit:** existing koi behavior works independently of UI framework with stable frame pacing and bounded resources.

### Phase 7 — Incremental SolidJS UI migration

Introduce WXT Solid integration and reactive application root. Migrate shared controls, modal, forms, toolbar, settings, bookmark tiles, groups, search/header and shell in small steps. Use adapters to existing domain services. Preserve keyboard accessibility, theme variables and layout. Remove imperative UI only after replacement parity.

**Exit:** primary UI is Solid-based, with no unnecessary global mutable state or per-frame simulation reactivity.

### Phase 8 — Advanced fish intelligence

Implement personalities, needs, perception, memory, social behavior, utility decisions and natural steering incrementally. Add debug tools. Test single-fish, small-group and crowded scenarios, disturbance recovery and long-running behavior. Validate emergent behavior through observation and reproducible simulations.

**Exit:** distinguishable, purposeful, non-repetitive fish behavior; smooth movement and performance within agreed budgets.

### Phase 9 — Profile-driven optimization

Evaluate workers, OffscreenCanvas, spatial hashing, adaptive FPS, allocation reduction and bundle splitting against baseline. Implement only improvements with measured benefit and safe fallbacks.

**Exit:** documented before/after results; no unexplained startup, idle or rendering regressions.

### Phase 10 — Cleanup and regression testing

Remove obsolete adapters, unused DOM utilities, Webpack remnants and Moment where native APIs suffice. Review SortableJS only if a concrete problem exists. Finalize Vitest, Solid Testing Library and Playwright coverage; keep native tests until replaced. Verify extension and web releases, import/export compatibility, accessibility and contributor documentation.

**Exit:** target stack is the normal development workflow; all regression checks pass and legacy migration scaffolding is removed where safe.

## Execution and release rules

- Use small independently reviewable PRs; keep main buildable.
- Record architecture decisions and deviations with rationale.
- Separate refactors from behavior changes; do not redesign unrelated UI.
- Preserve supported browser targets and extension permissions unless explicitly approved.
- Require passing type checks, lint, tests and relevant build/smoke checks before merging.
- For storage changes, provide backup and recovery procedures; reverting code alone may not reverse data migrations.
- Maintain a migration task list with owners, dependencies, status, acceptance criteria and evidence.
- Review phase results before starting dependent work; parallelize only independent tasks.
- Verify tooling compatibility and baseline assumptions before implementation. This document defines the approved direction, not measured performance results or a completed source audit.
