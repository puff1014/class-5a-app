import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: Object.fromEntries([
        ['main', './index.html'],
        ...(process.env.VITE_CLASS_SITE === 'jg83' ? [] : [
          ['bank', './jg82-bank/index.html'],
          ['bankTeacher', './jg82-bank/teacher/index.html'],
        ]),
      ].map(([name,file])=>[name,fileURLToPath(new URL(file,import.meta.url))])),
    },
  },
  define: {
    __VERCEL_PREVIEW__: JSON.stringify(process.env.VERCEL_ENV === 'preview'),
  },
})
