import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    include: [
      'src/**/__tests__/**/*.{test,spec}.?(c|m)[jt]s?(x)',
      'src/**/tests/**/*.{test,spec}.?(c|m)[jt]s?(x)',
      'tools/ci-guards/__tests__/check-popups.spec.ts',
      'tools/ci-guards/__tests__/check-cycles.spec.ts',
      'tests/**/*.{test,spec}.?(c|m)[jt]s?(x)'
    ],
    exclude: [
      // ── iCloud sync-conflict copies ───────────────────────────────────────
      // iCloud Drive resolves a sync conflict by writing a SECOND file whose
      // basename gains a " <n>" suffix — `foo 2.test.ts` sitting beside
      // `foo.test.ts`. They are never tracked by git (they exist only in a
      // synced working tree), but the include globs above DO collect them, so a
      // local run silently executes a frozen copy of the suite alongside the
      // real one: test counts inflate, and a fix to the real file can look like
      // it did not bite because the stale twin still asserts the old behaviour.
      //
      // This is a PATTERN over iCloud's naming convention, deliberately NOT a
      // list of filenames. A filename list is the hand-maintained mirror that
      // goes stale the next time the sync conflicts, and the drift reads as
      // green — the defect class this repo's guards exist to avoid.
      //
      // SCOPE, stated precisely, because a broader claim would be false: this
      // excludes exactly the conflict shape the include glob COLLECTS, i.e. the
      // digits fall at the end of the stem, before the `.test`/`.spec` segment.
      // The other shape iCloud produces — `foo.test 2.ts`, digits AFTER that
      // segment — does not end in `.{test,spec}.<ext>` and is therefore never
      // matched by the include in the first place. It needs no exclude, and
      // adding one would be machinery that cannot be shown to bite.
      //
      // Nothing tracked matches this pattern; `git ls-files` is the check.
      '**/* +([0-9]).{test,spec}.?(c|m)[jt]s?(x)',
      // ── Complex DOM integration tests: need full canvas mount or network mocking ──
      'src/canvas/__tests__/ReactFlowGraph.layout.dom.spec.tsx', // CSS-var dock offsets not set in jsdom
      // `canvas.run-gating.dom.spec.tsx` was excluded here; the spec was DELETED
      // with the browser->PLoT run chains it gated, so the exclude went with it.
      // A dangling exclude silently pre-approves the next file to land at that path.
      // Note: HeroSection/RecommendationSection dead-code tests were deleted from disk
      // (Brief 5.4 Phase 2 + closeout). No longer needed in exclude list.
    ],
    environment: 'jsdom',
    watch: false,
    reporters: ['default'],
    css: false,
    setupFiles: ['tests/setup/rtl.ts'],
    // ── V5 endpoint: configured for the whole suite, at CONFIG level ──────────
    // `src/v5/v5Adapter.ts::resolveEndpoint` FAILS CLOSED — absent or blank
    // config throws rather than silently selecting the retired
    // `/bff/orchestrate/*` family, which is closed at the Netlify edge.
    // Deployed staging always bakes this, so "configured" is the realistic
    // state and the suite reproduces it.
    //
    // ⚠ THIS LIVES HERE, NOT ONLY IN THE SETUP FILE, AND THAT DISTINCTION WAS
    // MEASURED. Assigning it in `tests/setup/rtl.ts` worked locally and did NOT
    // hold in CI: `useConversation.deferredSystemSends.spec.ts` passed locally
    // and failed on shard 2 with `expected +0 to be 1` — the turn never
    // dispatched, because the spec leaves `getV5Endpoint` unmocked and the
    // throw fired before dispatch. Reproduced exactly by disabling the setup
    // assignment locally. `test.env` populates `import.meta.env` before any
    // module is transformed or evaluated, so it cannot lose that race.
    //
    // Specs that are ABOUT resolution (src/v5/__tests__/v5Adapter.test.ts)
    // delete the key in their own hooks to exercise the unconfigured branch,
    // so this does not make the fail-closed path untested.
    env: {
      VITE_V5_ENDPOINT: 'https://cee.test/proxy/v5/turn',
    },
    restoreMocks: true,
    clearMocks: true,
    mockReset: true,
    isolate: true,
    passWithNoTests: true,
    // Single thread to avoid JS heap OOM locally. CI has more RAM and uses
    // sharded runners for parallelism instead.
    // ⚠ `process.cpuUsage()` is PROCESS-wide. CI runs several worker THREADS per
    // shard (VITEST_THREADS in staging-full-tests.yml), so a spec that measures
    // CPU time must run in its own PROCESS or its siblings inflate the reading
    // (src/signals/__tests__/realtime-signals.test.ts, "performance").
    poolMatchGlobs: [['**/src/signals/__tests__/realtime-signals.test.ts', 'forks']],
    poolOptions: {
      threads: {
        maxThreads: 1,
        minThreads: 1,
      },
    },
    // P1: Coverage configuration with enterprise thresholds
    coverage: {
      provider: 'v8',
      enabled: false, // Enable via --coverage flag
      reporter: ['text-summary', 'lcov', 'html'],
      reportsDirectory: './coverage',
      // Exclude non-source files from coverage
      exclude: [
        'node_modules/**',
        'dist/**',
        'coverage/**',
        '**/*.d.ts',
        '**/__tests__/**',
        '**/tests/**',
        '**/*.config.{js,ts}',
        '**/test-utils/**',
        '**/mocks/**',
      ],
      // Enterprise coverage thresholds (baseline - can be increased over time)
      thresholds: {
        statements: 40,
        branches: 35,
        functions: 40,
        lines: 40,
      },
    },
  },
})
