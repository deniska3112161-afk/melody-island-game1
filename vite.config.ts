import { defineConfig } from 'vite';

export default defineConfig({
  base: '/melody-island-game1/',
  build: {
    target: 'es2022',
    sourcemap: false,
    minify: 'esbuild'
  }
});