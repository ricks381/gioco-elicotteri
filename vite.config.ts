import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const base = '/gioco-elicotteri/';
const pacchetto = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
const codice = (process.env.GITHUB_SHA ?? execSync('git rev-parse HEAD').toString()).slice(0, 7);
const versione = { numero: pacchetto.version, codice, data: new Date().toISOString() };
const pesi = Object.fromEntries(
  ['modelli', 'mondo'].flatMap((c) => readdirSync(`public/${c}`).map((f) => `${c}/${f}`)).map((f) => [f, statSync(`public/${f}`).size]),
);

/** Pubblica versione.json: il gioco lo rilegge per sapere se online c'è una versione più nuova. */
const pubblicaVersione: Plugin = {
  name: 'pubblica-versione',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'versione.json', source: JSON.stringify(versione) });
  },
};

export default defineConfig({
  base,
  plugins: [pubblicaVersione],
  define: { __VERSIONE__: JSON.stringify(versione), __PESI__: JSON.stringify(pesi) },
  resolve: {
    // una sola copia di Three.js: anche gli "addons" devono usare la versione WebGPU
    alias: [{ find: /^three$/, replacement: fileURLToPath(new URL('./node_modules/three/build/three.webgpu.js', import.meta.url)) }],
  },
  build: { target: 'es2023', chunkSizeWarningLimit: 4000 },
});
