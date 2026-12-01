import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  resolve: { preserveSymlinks: true },
  build: {
    outDir: 'dist/ui',
    rollupOptions: {
      output: { manualChunks: (id) => id.includes('/node_modules/@xterm/') ? 'terminal-engine' : undefined }
    }
  }
})
