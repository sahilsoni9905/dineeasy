/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // ws: the live order updates use a WebSocket under /api too.
    proxy: { '/api': { target: 'http://127.0.0.1:8010', ws: true } },
  },
  test: { environment: 'jsdom' },
})
