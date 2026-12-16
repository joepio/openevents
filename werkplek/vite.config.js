import {defineConfig} from 'vite';
import {svelte} from '@sveltejs/vite-plugin-svelte';
export default defineConfig({
  plugins:[svelte({compilerOptions:{css:'injected'}})],
  build:{lib:{entry:'src/main.ts',name:'Werkplek',formats:['iife'],fileName:()=> 'werkplek.js'}}
});
