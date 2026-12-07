// Build every committed target into dist/ui/ (or COMPASS_UI_OUT_DIR): the kit first, since it empties
// the directory, then the islands. check-generated.mjs reuses buildAll with a temporary directory.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const source = fileURLToPath(new URL('.', import.meta.url));

export async function buildAll(logLevel = 'info') {
  for (const target of ['kit', 'islands']) {
    process.env.COMPASS_UI_TARGET = target;
    await build({ root: source, configFile: join(source, 'vite.config.ts'), logLevel });
  }
  delete process.env.COMPASS_UI_TARGET;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildAll();
