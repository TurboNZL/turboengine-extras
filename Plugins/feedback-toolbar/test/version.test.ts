import { describe, expect, it } from 'vitest';
import pluginJson from '../plugin.json';
import packageJson from '../package.json';
import built from '../index.js?raw';
import { VERSION } from '../src/version.ts';

describe('version', () => {
  it('the module, plugin.json and package.json report the same version (the app shows the module\'s own)', () => {
    expect(pluginJson.version).toBe(VERSION);
    expect(packageJson.version).toBe(VERSION);
  });
  it('the built index.js carries it too (run pnpm build after a bump)', () => {
    expect(built).toContain(`"${VERSION}"`);
  });
});
