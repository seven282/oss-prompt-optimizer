import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      // The denominator, stated plainly: the published server surface
      // (`src/`) AND the hand-written client half (`client/client.js`).
      // `lib/` stays out — it is generated from these two. The client half
      // only became measurable once tests/client-apply.test.ts started
      // loading it via vm.Script with a real filename; before that V8
      // attributed nothing to it and including it read as 0%.
      include: ['src/**/*.ts', 'client/client.js'],
      reporter: ['text-summary', 'json', 'html'],
      reportsDirectory: 'coverage',
      // The real gate for `src/`: every dimension must hold at 95% or the
      // run exits non-zero. A statement-only threshold lets branch-heavy
      // code ship untested decision paths — the exact failure mode this
      // replaces. It is a glob threshold, not a global one, on purpose:
      // the client half measures ~59/48/63/58 (settings-page rendering a
      // fake host cannot drive), so blending it into one global number
      // would either break this 95 or force lowering it. Instead
      // scripts/check-coverage.mjs (chained in `pnpm test:coverage`)
      // enforces the client ratchet at its measured floor, per-file
      // floors for `src/`, and writes coverage/uncovered.md.
      thresholds: {
        'src/**': {
          statements: 95,
          branches: 95,
          functions: 95,
          lines: 95,
        },
      },
    },
  },
})
