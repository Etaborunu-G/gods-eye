
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { viteStaticCopy } from 'vite-plugin-static-copy'

const cesiumSource = 'node_modules/cesium/Build/Cesium'
const cesiumBaseUrl = 'cesium'

export default defineConfig({
  plugins: [
    react(),

    viteStaticCopy({
      targets: [
        {
          src: `${cesiumSource}/Assets`,
          dest: cesiumBaseUrl,
        },
        {
          src: `${cesiumSource}/ThirdParty`,
          dest: cesiumBaseUrl,
        },
        {
          src: `${cesiumSource}/Widgets`,
          dest: cesiumBaseUrl,
        },
        {
          src: `${cesiumSource}/Workers`,
          dest: cesiumBaseUrl,
        },
      ],
    }),
  ],

  define: {
    CESIUM_BASE_URL: JSON.stringify('/cesium/'),
  },

  test: {
    environment: 'jsdom',
  },
})
