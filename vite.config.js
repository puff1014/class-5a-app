import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __VERCEL_PREVIEW__: JSON.stringify(process.env.VERCEL_ENV === 'preview'),
  },
})
