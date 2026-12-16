<script lang="ts">
  import {onMount} from 'svelte';
  import {datum,type BriefInfo,type ZaakProps} from './types';
  import Brief from './Brief.svelte';
  import Brp,{type Ontvanger} from './Brp.svelte';
  let ontvanger=$state.raw<Ontvanger>();
  let {z, subject, me, handelingen, request, brieven, brp, opBrieven}: ZaakProps = $props();
  const bezwaar = $derived(z._meta.type==='nl.vng.bezwaar.bezwaar');
  const melding = $derived(z._meta.type==='nl.vng.openbareruimte.melding');
  const kcc = $derived(me.claims?.rol==='kcc');
  const schrijver = $derived(bezwaar && brieven && me.claims?.rol==='medewerker' && me.claims.team==='bezwaar');
  let lijst=$state.raw<BriefInfo[]>([]);
  // The letter that is waiting to be made or sent, if any.
  const wacht = $derived(lijst.find(b=>b.open && !b.verzonden));
  async function laadBrieven(){
    const r=await request('/werkplek/brievenlijst/'+encodeURIComponent(subject));
    if(!r.ok) return;
    lijst=((await r.json()).brieven||[]).reverse();
    opBrieven?.(lijst);
  }
  onMount(()=>{ if(schrijver) void laadBrieven(); });
  // What comes next in the order of the Awb; the server still decides what is allowed.
  // Deciding is always on offer, because an objection can be inadmissible without a hearing.
  const stap = $derived.by(()=>{
    const kan=(naam:string)=>handelingen.find(h=>h.type.endsWith('.bezwaar.'+naam));
    if(!bezwaar) return handelingen.find(h=>h.taak) ?? handelingen[0];
    if(z.status==='onvolledig' || z.status==='besloten') return undefined;
    if(z.status==='nieuw-besluit-nodig') return kan('nieuw-besluit-genomen');
    if(z.horen?.status==='te-plannen') return kan('hoorzitting-gepland');
    if(z.horen?.status==='gepland') return kan('gehoord');
    return kan('besloten');
  });
  /** Brings a part of the page into view and marks it, also when it was on screen already. */
  function wijs(el:HTMLElement|null|undefined, focus:HTMLElement|null|undefined){
    if(!el) return;
    focus?.focus({preventScroll:true});
    el.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    el.classList.remove('aangewezen'); void el.offsetWidth; el.classList.add('aangewezen');
  }
  function actie() {
    if (wacht) {
      const kop=document.querySelector<HTMLElement>('#brief-titel'+(wacht.id==='uitnodiging'?'':'-'+wacht.id));
      return wijs(kop?.closest('section'),kop);
    }
    const form=document.querySelector<HTMLDetailsElement>(`details.handeling[data-type="${stap?.type}"]`);
    if(form) form.open=true;
    wijs(form,form?.querySelector<HTMLElement>('input, select, textarea, button'));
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
      {#if stap||wacht}<article><small>Volgende handeling</small><button class="knop" onclick={actie}>{wacht?wacht.titel+' bekijken':stap?.title}</button></article>
      {:else if bezwaar && z.status==='onvolledig'}<article><small>Volgende handeling</small><h2>Wachten op de indiener</h2>De gronden ontbreken nog.</article>{/if}
    {:else}
      <p>Alleen de status en het behandelend team. Vraag de behandelaar om inhoudelijke uitleg.</p>
    {/if}
  </section>
{/if}
{#if brp}<Brp {subject} {request} bind:ontvanger/>{/if}
{#if schrijver}
  {#each lijst as brief (brief.id)}
    <Brief {brief} {ontvanger} {z} {me} {subject} {request} onbewaard={laadBrieven}/>
  {/each}
{/if}
<style>
  .focus{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(225px,100%),1fr));gap:1.5rem;background:#edf5fc;border-left:5px solid #154273;padding:1.25rem 1.5rem;margin:1.5rem 0;border-radius:4px;overflow-wrap:anywhere}
  small{display:block;color:#154273;font-weight:650}
  h2{margin:.45rem 0;font-size:1.2rem}
  p{margin:0}
  img{width:7rem;max-height:7rem;object-fit:cover}
</style>
