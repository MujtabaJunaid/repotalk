import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Served from GitHub Pages at /repotalk/.
export default defineConfig({
  base: '/repotalk/',
  plugins: [react()],
})
