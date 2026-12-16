<script lang="ts">
  import {onMount} from 'svelte';
  import {datum,kalender,type BriefInfo,type ZaakProps} from './types';
  import Brief from './Brief.svelte';
  import Brp,{type Ontvanger} from './Brp.svelte';
  let ontvanger=$state.raw<Ontvanger>();
  let {z, subject, me, handelingen, taken, request, brieven, brp, opBrieven}: ZaakProps = $props();
  const bezwaar = $derived(z._meta.type==='nl.vng.bezwaar.bezwaar');
  // Letters exist for one kind of case so far.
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
  // What comes next: the action the team's own task points to. The module keeps that up to date,
  // so there is no order of steps here, for any kind of case.
  const taak = $derived(taken.find(t=>t.mijn && t.handeling) ?? taken.find(t=>t.mijn));
  const stap = $derived(handelingen.find(h=>h.type===taak?.handeling));
  const ander = $derived(taken.find(t=>!t.mijn));
  const termijn = $derived((taak?.deadline ? [taak] : taken).map(t=>t.deadline).filter(d=>d!==undefined).sort()[0]);
  const dagen = $derived(termijn ? Math.round((Date.parse(kalender(termijn).slice(0,10))-Date.parse(new Date().toLocaleDateString('sv-SE')))/86_400_000) : 0);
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

<section class="kort" aria-label="Zaak in het kort">
  <div><small>Volgende stap</small>
    {#if wacht||stap}<button class="knop" onclick={actie}>{wacht?wacht.titel+' bekijken':stap?.title}</button>
    {:else if ander}<strong>Wacht op {ander.wie}</strong><span>{ander.titel}{ander.deadline?`, uiterlijk ${datum(ander.deadline)}`:''}</span>
    {:else if taak}<strong>{taak.toelichting||taak.titel}</strong>
    {:else}<strong>Geen open taken</strong>{/if}
  </div>
  {#if termijn}<div class:laat={dagen<0}><small>Uiterlijk</small><strong>{datum(termijn)}</strong>
    <span>{dagen<0?`${-dagen} ${dagen===-1?'dag':'dagen'} te laat`:dagen===0?'vandaag':`nog ${dagen} ${dagen===1?'dag':'dagen'}`}</span></div>{/if}
  {#if z.team||taak}<div><small>Behandeling</small><strong>{taak?.behandelaar || (taak?'Nog niet opgepakt':z.team)}</strong>{#if taak&&z.team}<span>team {z.team}</span>{/if}</div>{/if}
</section>
{#if brp}<Brp {subject} {request} bind:ontvanger/>{/if}
{#if schrijver}
  {#each lijst as brief (brief.id)}
    <Brief {brief} {ontvanger} {z} {me} {subject} {request} onbewaard={laadBrieven}/>
  {/each}
{/if}
<style>
  .kort{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:1rem 1.5rem;background:var(--soft);border-radius:6px;padding:1rem 1.25rem;margin:1rem 0;overflow-wrap:anywhere}
  small,strong,span{display:block}
  small,span{color:var(--muted)}
  strong{font-size:1.1rem}
  .laat strong,.laat span{color:var(--late-ink)}
  .knop{margin-top:.3rem}
</style>
