<script lang="ts">
  import {onMount} from 'svelte';
  import {type BriefInfo,type ZaakProps} from './types';
  import Brief from './Brief.svelte';
  import Brp,{type Ontvanger} from './Brp.svelte';
  let ontvanger=$state.raw<Ontvanger>();
  let {z, subject, me, request, brieven, brp, opBrieven}: ZaakProps = $props();
  // Letters are written by the team that handles the case, for any kind of case.
  const schrijver = $derived(brieven && me.claims?.rol==='medewerker' && !!me.claims.team && me.claims.team===z.team);
  let lijst=$state.raw<BriefInfo[]>([]);
  async function laadBrieven(){
    const r=await request('/werkplek/brievenlijst/'+encodeURIComponent(subject));
    if(!r.ok) return;
    lijst=((await r.json()).brieven||[]).reverse();
    opBrieven?.(lijst);
  }
  onMount(()=>{ if(schrijver) void laadBrieven(); });
</script>

{#if brp}<Brp {subject} {request} bind:ontvanger/>{/if}
{#if schrijver}
  {#each lijst as brief (brief.id)}
    <Brief {brief} {ontvanger} {z} {me} {subject} {request} onbewaard={laadBrieven}/>
  {/each}
{/if}
