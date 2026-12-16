<!--
  What the BRP says about the person in this case. The server decides who may ask and
  which fields come back; nothing is kept after leaving the case.
-->
<script lang="ts" module>
  export type Ontvanger={naam?:string;adres?:string;aanhef?:string};
</script>
<script lang="ts">
  import type {ZaakProps} from './types';
  let {subject,request,ontvanger=$bindable()}: Pick<ZaakProps,'subject'|'request'> & {ontvanger?:Ontvanger} = $props();
  type Antwoord={doel:{titel:string;grondslag:{title:string;source?:string}[]};geraadpleegd:string;
    signalen:{code:string;tekst:string;blokkeert:boolean}[];ontvanger:Ontvanger;persoon:{leeftijd?:number}};
  let antwoord=$state.raw<Antwoord>(), fout=$state(''), bezig=$state(false);
  async function haal(){
    bezig=true; fout='';
    try{
      const r=await request('/werkplek/brp/'+encodeURIComponent(subject),{method:'POST'});
      const v=await r.json().catch(()=>null);
      if(!r.ok||!v) throw new Error(v?.detail||'De BRP geeft nu geen antwoord. Probeer het later opnieuw.');
      antwoord=v; ontvanger=v.ontvanger;
    }catch(e){antwoord=ontvanger=undefined; fout=e instanceof Error?e.message:'Niet gelukt.'}
    finally{bezig=false}
  }
</script>

<section aria-labelledby="brp-titel" aria-busy={bezig} data-vasthouden={antwoord?true:undefined}>
  <h2 id="brp-titel">Gegevens uit de BRP</h2>
  {#if antwoord}
    {#each antwoord.signalen as s (s.code)}<p class="signaal" class:stop={s.blokkeert} role="alert">{s.tekst}</p>{/each}
    <dl>
      <dt>Naam</dt><dd>{antwoord.ontvanger.naam||'Onbekend'}</dd>
      <dt>Adres</dt><dd>{antwoord.ontvanger.adres||'Onbekend'}</dd>
      {#if antwoord.persoon.leeftijd!=null}<dt>Leeftijd</dt><dd>{antwoord.persoon.leeftijd} jaar</dd>{/if}
    </dl>
    <p class="doel">Opgehaald om {new Date(antwoord.geraadpleegd).toLocaleTimeString('nl-NL',{timeZone:'Europe/Amsterdam',hour:'2-digit',minute:'2-digit'})} uur, voor: {antwoord.doel.titel}.
      Grondslag: {#each antwoord.doel.grondslag as g, i (g.title)}{i?', ':''}{#if g.source}<a href={g.source} target="_blank" rel="noreferrer">{g.title}</a>{:else}{g.title}{/if}{/each}.</p>
  {:else if !fout}
    <p>De raadpleging wordt vastgelegd. De inwoner kan zien dat dit is gebeurd en waarom.</p>
  {/if}
  {#if fout}<p role="alert" class="signaal stop">{fout}</p>{/if}
  <button class="knop" disabled={bezig} onclick={haal}>{bezig?'Ophalen…':antwoord?'Opnieuw ophalen':'Ophalen uit de BRP'}</button>
</section>

<style>
  section{border:1px solid #bacbd8;border-radius:4px;padding:1rem 1.5rem;margin:1.5rem 0}
  section:not([data-vasthouden]){display:flex;flex-wrap:wrap;align-items:center;gap:.25rem 1rem;padding:.6rem 1.25rem}
  section:not([data-vasthouden]) :is(h2,p,.knop){margin:0}
  h2{margin:0 0 .5rem;font-size:1.1rem}
  dl{display:grid;grid-template-columns:max-content 1fr;gap:.3rem 1.5rem;margin:.75rem 0}
  dt{color:#154273;font-weight:650}
  dd{margin:0;white-space:pre-line;overflow-wrap:anywhere}
  .doel{font-size:.9rem;color:#46555f}
  .signaal{border-left:5px solid #e17000;background:#fdf3e6;padding:.6rem 1rem}
  .signaal.stop{border-color:#d52b1e;background:#fbeae9}
</style>
