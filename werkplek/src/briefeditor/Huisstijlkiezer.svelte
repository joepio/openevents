<script lang="ts">
  import Logo from './Logo.svelte';
  import type {Huisstijl} from './velden';
  let {huisstijlen, gekozen, onkies}:{huisstijlen:Huisstijl[]; gekozen:string; onkies:(id:string)=>void} = $props();
</script>

<fieldset>
  <legend>Huisstijl <span>(voorbeelden van verzonnen gemeenten)</span></legend>
  {#each huisstijlen as h (h.id)}
    <label style:--hoofd={h.hoofd} style:--accent={h.accent}>
      <input type="radio" name="huisstijl" value={h.id} checked={h.id===gekozen} onchange={()=>onkies(h.id)}/>
      {#if h.logo.length}<span class="staal"><Logo huisstijl={h} maat={26}/></span>{/if}
      {h.titel}
    </label>
  {/each}
</fieldset>
<style>
  fieldset{display:flex;flex-wrap:wrap;gap:.5rem;border:0;padding:0;margin:1rem 0 0}
  legend{padding:0;margin-bottom:.35rem;font-weight:600;color:inherit}
  legend span{font-weight:400}
  label{display:flex;align-items:center;gap:.5rem;margin:0;padding:.35rem .75rem .35rem .35rem;min-height:2.4rem;border:1px solid #bacbd8;border-radius:4px;background:#fff;color:#1a2734;font-weight:400;cursor:pointer}
  label:has(input:checked){border-color:var(--hoofd);box-shadow:inset 0 0 0 1px var(--hoofd);font-weight:600}
  label:has(:focus-visible){outline:3px solid #93b7d6;outline-offset:1px}
  input{margin:0 0 0 .35rem;accent-color:var(--hoofd)}
  .staal{display:flex;padding:2px;border-radius:3px;background:color-mix(in srgb,var(--hoofd) 12%,#fff)}
</style>
