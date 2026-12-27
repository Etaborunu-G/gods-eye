
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react()],

  envDir: fileURLToPath(new URL('../', import.meta.url)),

  define: {
    CESIUM_BASE_URL: JSON.stringify('/cesium/'),
  },

  test: {
    environment: 'jsdom',
  },
})
