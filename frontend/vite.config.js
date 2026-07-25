import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react()],
  // Use the sub-path only for production builds (GitHub Pages deploy).
  // In dev the app is served from the root so `http://localhost:5173/` works.
  base: command === 'build' ? '/Manager-Account-VIP/' : '/',
  server: {
    port: 5173,
    strictPort: false
  }
}))
