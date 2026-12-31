import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

import { cloudflare } from "@cloudflare/vite-plugin";

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  ...(mode === 'academic' ? { base: './', build: { outDir: 'dist/academic', sourcemap: false } } : {}),
  optimizeDeps: { include: ['zod'] },
  server: {
    host: '127.0.0.1',
    fs: {
      // Conserva las exclusiones predeterminadas de Vite y protege los archivos locales de Wrangler.
      deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml',
        '**/.git/**', '.dev.vars*', '**/.wrangler/**'],
    },
  },
  plugins: mode === 'academic' ? [react()] : [react(), cloudflare()],
}))
