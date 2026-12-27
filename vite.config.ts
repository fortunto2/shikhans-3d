import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { stamped } from './src/stamped.ts';

// ez-tree's npm build inlines its 20 bark and leaf images (~4 MB of base64, most of the page's script) and starts
// loading them all when its module loads; the demo takes only its geometry (its own textures are in public/textures).
// So the package's source is bundled instead (it ships in the package), its textures module swapped for one that
// loads nothing (the materials ez-tree builds get no maps; nothing draws them).
const EZ_TREE = 'node_modules/@dgreenheck/ez-tree/src/lib/';
function ezTreeWithoutTextures(): Plugin {
  return {
    name: 'ez-tree-without-textures',
    enforce: 'pre',
    load(id) {
      if (id.split('?')[0].replace(/\\/g, '/').endsWith(`${EZ_TREE}textures.js`)) return 'export const getBarkTexture = () => null;\nexport const getLeafTexture = () => null;\n';
    },
  };
}

/** The fingerprint of each data file, for its address (src/grab.ts): every folder of public/. */
const files = Object.fromEntries(
  readdirSync('public', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).flatMap((dir) =>
    readdirSync(`public/${dir}`, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => `${f.parentPath}/${f.name}`.replace(/\\/g, '/'))
      .map((f) => [f.slice('public/'.length), createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 10)]),
  ),
);

/** The build's data files carry their fingerprint in the name. Behind a `?v=` the server ignored it: in the seconds of a deploy a browser could
 * take the old file under the new address and keep it for a year (Rustam's guess, 2026-12-26). A name that is not there yet is a plain 404. */
function namedByContent(): Plugin {
  let out = 'dist';
  return {
    name: 'named-by-content',
    apply: 'build',
    configResolved: (c) => { out = resolve(c.root, c.build.outDir); },
    closeBundle() {
      for (const [f, print] of Object.entries(files)) renameSync(`${out}/${f}`, `${out}/${stamped(f, print)}`);
    },
  };
}

export default defineConfig(({ command, mode }) => ({
  define: { __FILES__: JSON.stringify(command === 'build' ? files : {}) },
  base: './', // relative asset paths so dist/ works under the GitHub Pages subpath
  plugins: [ezTreeWithoutTextures(), namedByContent()],
  resolve: {
    alias: [
      { find: /^@dgreenheck\/ez-tree$/, replacement: `/${EZ_TREE}index.js` },
      // (ez-tree imports 'three', in the DAG worker where it grows the trees: three's core from source, so only the
      // classes it uses are bundled; the build, with the WebGL renderer, made a ~1 MB worker)
      { find: /^three$/, replacement: 'three/src/Three.Core.js' },
    ],
  },
  // (the dev server would pre-bundle ez-tree from its npm build, past the alias and the plugin)
  optimizeDeps: { exclude: ['@dgreenheck/ez-tree'] },
  worker: { format: 'es', plugins: () => [ezTreeWithoutTextures()] }, // (ez-tree grows in the DAG worker)
  build: {
    target: 'es2022',
    // the demo, and the library's example (examples/gltf.html: a glTF scene through src/nanite-lib/ alone)
    rolldownOptions: {
      // Keep shared engine imports together so the walking entry does not pay for cross-chunk bindings.
      output: { codeSplitting: { groups: [
        { name: 'preload', test: /vite\/preload-helper/ },
        { name: 'main', test: /src\/main\.ts$/, includeDependenciesRecursively: true },
      ] } },
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        ...(mode === 'walk' ? {} : { hold: fileURLToPath(new URL('./hold.html', import.meta.url)) }),
      },
    },
  },
  // (the harness's scratch and output: browser profiles left by hung runs are ~100k files, and watching them held
  // up the dev server's first requests for minutes)
  server: { watch: { ignored: ['**/tools/tmp/**', '**/tools/out/**'] } },
}));
