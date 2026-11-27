/**
 * Source hygiene lint (QA-001).
 *
 * Lightweight, dependency-free lint for the component and domain layers. The
 * project already enforces type safety through `tsc` (`pnpm typecheck`) and the
 * pictographic icon policy through `lint-icons.mjs`; this script covers the
 * remaining hygiene rules that neither of those gates:
 *
 *   no-debugger   debugger statements left in shipped code
 *   no-console    console.log/debug/info/trace (console.error/warn are allowed
 *                 for storage error paths)
 *   no-var        legacy `var` declarations (block scoping only)
 *   no-any        explicit `any` escapes from the strict type system
 *   no-ts-ignore  @ts-ignore suppressions (fix the type instead)
 *   no-dialogs    alert/confirm/prompt blocking dialogs (toasts are the policy)
 *   no-stock-palette  Tailwind's stock colour families (slate/emerald/indigo/...)
 *                 are not this product's palette; every colour comes from the
 *                 `@theme` tokens in `src/index.css`
 *   no-hex-color  raw hex colours belong in the token layer, not in components
 *                 (generated SVG artwork in `seedData.ts` must embed literals
 *                 because a data URI is its own document and cannot read the
 *                 page's custom properties)
 *
 * Checks are line oriented and deliberately conservative heuristics: they flag
 * obvious leaks without pretending to be a full parser. Type correctness stays
 * `pnpm typecheck`'s job; the icon policy stays `pnpm lint:icons`' job.
 *
 * Usage: node scripts/lint.mjs
 * Exit code 0 = clean.
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const SCAN_ROOTS = ['src'];
const SOURCE_PATTERN = /\.(ts|tsx)$/;

const RULES = [
  {
    id: 'no-debugger',
    pattern: /\bdebugger\b/,
    message: 'remove `debugger` statements (use the toast/log-free error paths)',
  },
  {
    id: 'no-console',
    pattern: /console\.(log|debug|info|trace)\b/,
    message: 'console.log/debug/info/trace are not allowed in app code (console.error/warn are reserved for storage error paths)',
  },
  {
    id: 'no-var',
    pattern: /\bvar\s+[A-Za-z_$]/,
    message: 'use `const` or `let` instead of `var`',
  },
  {
    id: 'no-any',
    pattern: /(:\s*any\b|\bas\s+any\b|<\s*any\s*>|\bany\[\])/,
    message: 'explicit `any` escapes the strict type system; type the value instead',
  },
  {
    id: 'no-ts-ignore',
    pattern: /@ts-ignore/,
    message: '@ts-ignore suppressions are not allowed; fix the underlying type error',
  },
  {
    id: 'no-dialogs',
    pattern: /\b(alert|confirm|prompt)\s*\(/,
    message: 'blocking dialogs are not allowed; use the toast system',
  },
  {
    id: 'no-stock-palette',
    pattern:
      /\b(?:bg|text|border|border-[trblxy]|ring|ring-offset|from|via|to|fill|stroke|shadow|divide|outline|placeholder|decoration|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d{2,3})?\b/,
    message: 'stock Tailwind palette class; use the product tokens (canvas/surface/ink/brand/accent/success/danger/info)',
  },
  {
    id: 'no-hex-color',
    pattern: /#[0-9a-fA-F]{3,8}\b/,
    message: 'raw hex colour outside the token layer; reference a theme token instead',
    // A data URI cannot resolve CSS custom properties, so the generated
    // artwork keeps literal palette values.
    allowFiles: [/utils[\\/]seedData\.ts$/],
  },
];

function collectSourceFiles(directory, accumulator = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(full, accumulator);
    } else if (SOURCE_PATTERN.test(entry.name)) {
      accumulator.push(full);
    }
  }
  return accumulator;
}

const violations = [];

for (const file of collectSourceFiles(path.resolve(SCAN_ROOTS[0]))) {
  const relative = path.relative(process.cwd(), file);
  fs.readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      for (const rule of RULES) {
        if (rule.allowFiles?.some((allowed) => allowed.test(relative))) {
          continue;
        }
        const match = rule.pattern.exec(line);
        if (match) {
          violations.push(`${relative}:${index + 1} [${rule.id}] ${match[0].trim()} — ${rule.message}`);
        }
      }
    });
}

console.log('=== source hygiene lint ===');
if (violations.length > 0) {
  violations.forEach((violation) => console.log(`  FAIL ${violation}`));
  process.exitCode = 1;
} else {
  console.log(`  ok   ${RULES.length} hygiene rules clean across the component and domain layers`);
}
