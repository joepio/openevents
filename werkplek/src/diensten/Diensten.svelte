<script lang="ts">
  import Flow from './Flow.svelte';
  import type {DienstInfo,DienstenProps} from './types';
  let {id, request}: DienstenProps = $props();
  let lijst=$state.raw<DienstInfo[]>([]), fout=$state(''), klaar=$state(false);
  $effect(()=>{
    if(id) return;
    request('/diensten').then(async r=>{
      if(!r.ok) throw new Error('De diensten zijn niet te laden.');
      lijst=(await r.json()).diensten; klaar=true;
    }).catch(e=>fout=e.message);
  });
</script>

{#if id}
  <Flow {id} {request}/>
{:else}
  <h1>Diensten</h1>
  <p class="muted uitleg">Per dienst de flow uit de service blueprint: wat de inwoner doet, wat medewerkers doen, welke handelingen OpenEvents daarvoor heeft, onder welke doelbinding en volgens welke regels.</p>
  {#if fout}<p class="err" role="alert">{fout}</p>{/if}
  {#if klaar && !lijst.length}<p>Er zijn nog geen diensten beschreven.</p>{/if}
  <ul class="diensten">
    {#each lijst as d (d.id)}
      <li>
        <a href={'#diensten/'+encodeURIComponent(d.id)}><strong>{d.titel}</strong></a>
        <span class="muted">{d.stappen} stappen in {d.fasen.length} fasen · versie {d.versie}</span>
        <ol class="fasen">{#each d.fasen as f}<li>{f}</li>{/each}</ol>
        <span class="muted klein">{d.status}</span>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .uitleg{max-width:75ch}
  .diensten{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
  .diensten > li{border:1px solid var(--line);border-radius:6px;padding:12px 14px;display:flex;flex-direction:column;gap:6px}
  .diensten a{font-size:17px}
  .fasen{display:flex;flex-wrap:wrap;gap:4px;margin:0;padding:0;list-style:none;counter-reset:f}
  .fasen li{font-size:12px;background:var(--soft);border-radius:3px;padding:1px 7px}
  .fasen li + li::before{content:'→ ';color:var(--muted)}
  .klein{font-size:13px}
</style>
