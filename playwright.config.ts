import { defineConfig } from '@playwright/test'

const baseURL = 'http://localhost:4175'

export default defineConfig({
  testDir: './e2e',
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    browserName: 'chromium',
    channel: process.platform === 'win32' ? 'msedge' : undefined,
    locale: 'fr-FR',
  },
  webServer: {
    command: 'npm run preview -- --port 4175 --strictPort',
    url: baseURL,
    reuseExistingServer: false,
  },
})
