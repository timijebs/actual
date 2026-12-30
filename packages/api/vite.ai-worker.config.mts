// GuapWise: builds the budget engine of "Connect your AI" next to the sync
// server, which runs it as a separate process (see guapwise-ai-worker.ts).
import fs from 'fs';
import path from 'path';

import {
  defaultDbPath,
  migrationsDir,
} from '@actual-app/core/default-filesystem';
import { peggyLoader } from '@actual-app/vite-plugin-peggy';
import { defineConfig } from 'vite';

const outDir = path.resolve(__dirname, '../sync-server/build/ai-worker');

export default defineConfig({
  ssr: {
    noExternal: true,
    external: ['better-sqlite3'],
    resolve: { conditions: ['api'] },
  },
  build: {
    ssr: true,
    target: 'node22',
    outDir,
    emptyOutDir: true,
    sourcemap: false,
    lib: {
      entry: { index: path.resolve(__dirname, 'guapwise-ai-worker.ts') },
      formats: ['cjs'],
    },
    // The sync server is an ES module package; this bundle is not
    rolldownOptions: { output: { entryFileNames: '[name].cjs' } },
  },
  plugins: [
    peggyLoader(),
    {
      name: 'copy-node-runtime-assets',
      closeBundle() {
        fs.cpSync(migrationsDir, path.join(outDir, 'migrations'), {
          recursive: true,
        });
        fs.copyFileSync(defaultDbPath, path.join(outDir, 'default-db.sqlite'));
      },
    },
  ],
  resolve: { conditions: ['api'] },
});
