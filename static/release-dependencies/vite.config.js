import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Forge Custom UI: the build output goes to `build/`, which is the path
// declared for the `main` resource in manifest.yml.
// `base: './'` is required: the app is served from a nested Forge iframe
// path, so absolute `/assets/...` URLs 404 and the page stays blank.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'build' },
});
