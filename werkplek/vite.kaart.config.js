// The map is a file of its own (MapLibre is large), fetched only when a map is on screen.
import {copyFileSync} from 'node:fs';
import {defineConfig} from 'vite';
export default defineConfig({
  build:{emptyOutDir:false,lib:{entry:'src/kaart.ts',formats:['es'],fileName:()=>'kaart.js'}},
  plugins:[{name:'worker',closeBundle(){ copyFileSync('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs','dist/kaart-worker.js'); }}]
});
