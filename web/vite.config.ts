import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: ['chat.dlett.io'],
    proxy: {
      '/api': {
        target: 'http://localhost:8081',
        changeOrigin: true,
        ws: true,
      },
      '/rtc': {
        target: 'http://localhost:7880',
        changeOrigin: true,
        ws: true,
      },
    },
  },
})
