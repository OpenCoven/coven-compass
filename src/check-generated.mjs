// Compile into a temporary directory so checking a stale asset preserves the diff.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('.', import.meta.url));
const compiler = createRequire(import.meta.url).resolve('typescript/bin/tsc');
const output = mkdtempSync(join(tmpdir(), 'compass-typescript-'));
try {
  execFileSync(process.execPath, [compiler, '-p', source, '--outDir', output], { stdio: 'inherit' });
  const emitted = new Set(readdirSync(output));
  const dist = join(source, '..', 'dist');
  for (const name of readdirSync(dist).filter(name => name.endsWith('.js'))) {
    const script = readFileSync(join(dist, name), 'utf8');
    if (/^\/\/ @generated from src\//m.test(script) && !emitted.has(name)) {
      throw new Error(`dist/${name} has no matching compiler output.`);
    }
  }
  for (const name of emitted) {
    const actual = readFileSync(join(source, '..', 'dist', name));
    if (!actual.equals(readFileSync(join(output, name)))) {
      throw new Error(`dist/${name} is stale. Run (cd src && corepack pnpm run build).`);
    }
    console.log(`Verified dist/${name}`);
  }
} finally {
  rmSync(output, { recursive: true, force: true });
}
