import { defineConfig } from 'vite';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';

// public/audio-candidates holds audition files for sounds.html, a development
// page served only by the dev server. Vite copies all of public/ into the
// build, so drop that folder from the output once the bundle is written.
const devOnlyPublic = ['audio-candidates'];

function keepDevOnlyFilesOutOfBuild() {
  let outDir = 'dist';
  return {
    name: 'keep-dev-only-files-out-of-build',
    apply: 'build',
    configResolved(config) { outDir = resolve(config.root, config.build.outDir); },
    async closeBundle() {
      for (const dir of devOnlyPublic) await rm(resolve(outDir, dir), { recursive: true, force: true });
    },
  };
}

export default defineConfig({
  server: { host: true, port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 1200 },
  plugins: [keepDevOnlyFilesOutOfBuild()],
});
