import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/** GitHub Pages project URL is /repo-name/ — set at build time in CI (see workflow). */
const base =
  process.env.VITE_BASE_PATH?.replace(/\/?$/, '/') ?? '/'

// https://vite.dev/config/
export default defineConfig({
  base,
  plugins: [react()],
})
