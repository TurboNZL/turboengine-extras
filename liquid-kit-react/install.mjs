#!/usr/bin/env node
// Usage: node install.mjs <path-to-app-web-folder>   (e.g. ~/turbomusic/apps/web)
// Copies the kit and the adapters into <app>/src/kit and prints the two steps left (dependencies, and a typecheck exclusion for the kit's own strictness).
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const app = resolve(process.argv[2] ?? '.');
if (!existsSync(join(app, 'package.json'))) { console.error('Not an app folder: ' + app); process.exit(1); }
const to = join(app, 'src', 'kit');
mkdirSync(to, { recursive: true });
cpSync(join(here, 'kit'), to, { recursive: true });
cpSync(join(here, 'adapters'), join(to, 'adapters'), { recursive: true });
cpSync(join(here, 'LICENSE-liquid-glass-kit'), join(to, 'LICENSE'));
console.log('Copied to ' + to + '\nNow run, in the app folder:\n  pnpm add @ui-sdk/core@0.1.0-beta.13 @ui-sdk/react@0.1.0-beta.13\nand exclude src/kit from the typecheck (the kit is written to its own tsconfig).');
