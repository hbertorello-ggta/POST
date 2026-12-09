import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { readFileSync } from 'fs'

// Datos del build (los escribe scripts/build-info.mjs antes de compilar).
const buildInfo = (() => {
  try {
    return JSON.parse(readFileSync(path.resolve(__dirname, 'build-info.json'), 'utf8'))
  } catch {
    return {}
  }
})()

export default defineConfig({
  // En produccion se publica bajo https://setebos/post/
  base: process.env.NODE_ENV === 'production' ? '/post/' : '/',
  plugins: [react()],
  // Sello de version visible en la UI y en /api/health.
  define: {
    __APP_VERSION__: JSON.stringify(buildInfo.version ?? '0.0.0'),
    __APP_COMMIT__: JSON.stringify(buildInfo.commit ?? 'unknown'),
    __APP_ENV__: JSON.stringify(buildInfo.env ?? 'qas'),
    __APP_DIRTY__: JSON.stringify(buildInfo.dirty ?? false),
    __APP_BUILD_TIME__: JSON.stringify(buildInfo.builtAt ?? null),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    hmr: {
      overlay: true,
    },
    proxy: {
      // changeOrigin: false conserva el Host del navegador para que la
      // validacion de origen de la API acepte el mismo host (incluido LAN/IP).
      '/api': { target: 'http://localhost:4000', changeOrigin: false },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          ui: ['@radix-ui/react-dialog', '@radix-ui/react-dropdown-menu', '@radix-ui/react-tooltip'],
          charts: ['recharts'],
          topology: ['@xyflow/react'],
          motion: ['framer-motion'],
          query: ['@tanstack/react-query'],
        },
      },
    },
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-router-dom', '@xyflow/react', 'recharts'],
  },
})