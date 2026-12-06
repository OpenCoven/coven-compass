// Build into a temporary directory and compare it byte for byte with the committed dist/ui/
// (AGENTS.md, "UI stack": the bundle is a generated file). A stale tree keeps its diff for review.
import { mkdtempSync, readdirSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAll } from './build.mjs';
import { collisions } from './island-names.mjs';

const source = fileURLToPath(new URL('.', import.meta.url));
const committed = join(source, '..', 'dist', 'ui');
const output = mkdtempSync(join(tmpdir(), 'compass-ui-'));
const list = directory => existsSync(directory) ? readdirSync(directory, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name).slice(directory.length + 1)).sort() : [];
try {
  process.env.COMPASS_UI_OUT_DIR = output;
  await buildAll('warn');
  const built = list(output);
  const present = list(committed);
  const missing = built.filter(name => !present.includes(name));
  const extra = present.filter(name => !built.includes(name));
  if (missing.length || extra.length) {
    throw new Error(`dist/ui/ does not match the build (missing: ${missing.join(', ') || 'none'}; unexpected: ${extra.join(', ') || 'none'}). Run (cd ui && corepack pnpm run build).`);
  }
  for (const name of built) {
    if (!readFileSync(join(committed, name)).equals(readFileSync(join(output, name)))) {
      throw new Error(`dist/ui/${name} is stale. Run (cd ui && corepack pnpm run build).`);
    }
    console.log(`Verified dist/ui/${name}`);
  }
  const clashes = collisions(readFileSync(join(committed, 'islands.css'), 'utf8'), join(source, '..', 'dist'));
  if (clashes.length) throw new Error(`dist/ui/islands.css shares names with the app:\n- ${clashes.join('\n- ')}`);
  console.log('Verified dist/ui/islands.css shares no class or theme variable names with the app');
} finally {
  rmSync(output, { recursive: true, force: true });
}
