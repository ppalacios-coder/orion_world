import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages (/orion_world/) and anywhere else.
export default defineConfig({
  base: './',
  build: { target: 'es2022' },
});
