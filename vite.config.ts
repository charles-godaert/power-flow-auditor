import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  build: { license: { fileName: 'third-party-licenses.txt' } },
  plugins: [react()],
  test: { include: ['tests/**/*.test.ts'] },
})
