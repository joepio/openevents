<script lang="ts">
  import {onMount} from 'svelte';
  import {datum,type BriefInfo,type ZaakProps} from './types';
  import Brief from './Brief.svelte';
  import Brp,{type Ontvanger} from './Brp.svelte';
  let ontvanger=$state.raw<Ontvanger>();
  let {z, subject, me, volgende, request, brieven, brp}: ZaakProps = $props();
  const bezwaar = $derived(z._meta.type==='nl.vng.bezwaar.bezwaar');
  const melding = $derived(z._meta.type==='nl.vng.openbareruimte.melding');
  const kcc = $derived(me.claims?.rol==='kcc');
  const schrijver = $derived(bezwaar && brieven && me.claims?.rol==='medewerker' && me.claims.team==='bezwaar');
  let lijst=$state.raw<BriefInfo[]>([]);
  // The letter that is waiting to be made or sent, if any.
  const wacht = $derived(lijst.find(b=>b.open && !b.verzonden));
  async function laadBrieven(){
    const r=await request('/werkplek/brievenlijst/'+encodeURIComponent(subject));
    if(r.ok) lijst=((await r.json()).brieven||[]).reverse();
  }
  onMount(()=>{ if(schrijver) void laadBrieven(); });
  function actie() {
    if (wacht) {
      document.querySelector<HTMLElement>('#brief-titel'+(wacht.id==='uitnodiging'?'':'-'+wacht.id))?.focus();
      return;
    }
    const target = document.querySelector<HTMLDetailsElement>('details.handeling.taak') ?? document.querySelector<HTMLDetailsElement>('aside details.handeling');
    if (target) {target.open=true; target.querySelector('summary')?.focus();}
  }
</script>

{#if bezwaar || melding}
  <section class="focus" aria-label="Zaak in het kort">
    <article>
      <small>{kcc?'Statusvraag':bezwaar?'Bezwaar · '+(z.besluit || 'Besluit'):'Openbare ruimte · '+(z.nummer || 'Melding')}</small>
      <h2>{z.status || 'Geen status'}</h2>
      <p>{z.team || 'Team nog niet bekend'}</p>
    </article>
    {#if !kcc}
      {#if bezwaar}
        <article><small>Beslistermijn</small><h2>{datum(z.termijnEinde)}</h2>{z.gronden || 'Gronden nog niet ontvangen'}</article>
        <article><small>Hoorzitting</small><h2>{z.horen?.status || 'Onbekend'}</h2>{z.horen?.datum ? new Date(z.horen.datum).toLocaleString('nl-NL',{timeZone:'Europe/Amsterdam'}) : ''} {z.horen?.locatie || ''}</article>
      {:else}
        <article><small>Locatie · {z.categorie || 'Onbekend'}</small><h2>{z.adres || [z.lat,z.lon].filter(v=>v!=null).join(', ') || 'Onbekend'}</h2>
          {#each z.fotos || [] as url}
            {#if /^\/bijlagen\/[a-f0-9]{32}$/.test(url)}<a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Foto van de melding openen"></a>{/if}
          {/each}
        </article>
        <article><small>Beheerder</small><h2>{z.beheerder || 'Nog te bepalen'}</h2>Streefdatum: {datum(z.streefdatum)}</article>
      {/if}
      {#if volgende||wacht}<article><small>Volgende handeling</small><button class="knop" onclick={actie}>{wacht?wacht.titel+' bekijken':volgende}</button></article>{/if}
    {:else}
      <p>Alleen de status en het behandelend team. Vraag de behandelaar om inhoudelijke uitleg.</p>
    {/if}
  </section>
{/if}
{#if brp}<Brp {subject} {request} bind:ontvanger/>{/if}
{#if schrijver}
  {#each lijst as brief (brief.id)}
    <Brief {brief} {ontvanger} {z} {me} {subject} {request} onverzonden={laadBrieven}/>
  {/each}
{/if}
<style>
  .focus{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(225px,100%),1fr));gap:1.5rem;background:#edf5fc;border-left:5px solid #154273;padding:1.25rem 1.5rem;margin:1.5rem 0;border-radius:4px;overflow-wrap:anywhere}
  small{display:block;color:#154273;font-weight:650}
  h2{margin:.45rem 0;font-size:1.2rem}
  p{margin:0}
  img{width:7rem;max-height:7rem;object-fit:cover}
</style>
