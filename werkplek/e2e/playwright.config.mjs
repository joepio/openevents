// Flows per domain, through the real screens: npm run e2e (docs/e2e.md).
import {defineConfig} from 'playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  globalSetup: './bouw.mjs',
  outputDir: 'resultaat',
  // A flow is a whole case, with several letters rendered to PDF.
  timeout: 90_000,
  expect: {timeout: 10_000},
  workers: process.env.CI ? 2 : 3,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // No retries: a flow that only passes the second time has a bug.
  retries: 0,
  // CHROMIUM: a browser that is already on this machine, as for the smoke scripts.
  use: {launchOptions: {executablePath: process.env.CHROMIUM || undefined}},
  reporter: [['list', {printSteps: true}]],
});
