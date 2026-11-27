#!/usr/bin/env node
/**
 * Compiles `src` to CommonJS under `.logic-build` for the logic suite.
 *
 * `package.json` declares `"type": "module"`, so the emitted CommonJS needs its
 * own marker file. Writing it here keeps `pnpm test` runnable from a clean
 * checkout — the directory is gitignored, so the marker cannot be committed.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, '.logic-build');

execFileSync('npx', ['tsc', '-p', 'tsconfig.logic.json'], { cwd: root, stdio: 'inherit' });

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'package.json'), `${JSON.stringify({ type: 'commonjs' }, null, 2)}\n`);
process.stdout.write('logic build ready: .logic-build (CommonJS)\n');
