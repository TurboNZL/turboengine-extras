// Builds index.js: one ES module the app loads with import(). React is the app's own (src/react-shim.ts); html-to-image is bundled.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
await build({
  entryPoints: [here('src/index.tsx')],
  outfile: here('index.js'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
  jsx: 'transform',
  jsxFactory: 'React.createElement',
  jsxFragment: 'React.Fragment',
  alias: { react: here('src/react-shim.ts') },
  external: ['react-dom'],
  banner: { js: '// Feedback toolbar plugin for TurboNZL apps. Built from turboengine-extras/Plugins/feedback-toolbar/src (do not edit).' },
  logLevel: 'info',
});
