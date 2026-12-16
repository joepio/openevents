<script lang="ts">
  import {onMount} from 'svelte';
  import {gebeurtenis} from './tijdlijn';
  import type {ZaakProps} from './types';
  let {subject,request,kanBewerken}: Pick<ZaakProps,'subject'|'request'> & {kanBewerken:boolean} = $props();
  type Versie={nummer:number;sha256:string;gemaakt:string};
  type Verzending={versie:number;sha256:string;bevestigd:string;bewijs:string;dienst:string;bestemming:string;document:string;initiator:string};
  type Zaakdocument={id:string;zaak:string;versie:number;sha256:string;opslagreferentie?:string;gekoppeld:string};
  type Stand={bezig?:boolean;versies:Versie[];akkoord?:string;zaakdocumenten?:Zaakdocument[];
    verzending?:Verzending;log?:{type:string;versie?:number;op:string}[]};
  let stand=$state<Stand>({versies:[]});
  let huidig=$derived(stand.versies.at(-1));
  const koppeling=$derived(stand.zaakdocumenten?.find(d=>d.versie===huidig?.nummer));
  const verzending=$derived(stand.verzending);
  const verzonden=$derived(stand.versies.find(v=>v.nummer===verzending?.versie && v.sha256===verzending?.sha256));
  const tijd=(iso:string)=>new Date(iso).toLocaleString('nl-NL',{timeZone:'Europe/Amsterdam'});
  let bezig=$state(false), fout=$state(''), klaar=$state(false), pdf=$state(''), gezien=$state('');
  let bestand=$state<HTMLInputElement>();
  const url=$derived('/werkplek/brieven/'+encodeURIComponent(subject));
  let stop=false;
  async function haal(pad:string,opts:RequestInit={}){
    const r=await request(url+pad,opts);
    if(!r.ok) throw new Error((await r.json().catch(()=>null))?.detail || 'Ophalen mislukt. Vernieuw het dossier.');
    return r;
  }
  async function probeer(f:()=>Promise<void>){
    if(bezig) return;
    fout=''; bezig=true;
    try{await f()}catch(e){fout=e instanceof Error?e.message:'Niet gelukt.'}
    finally{bezig=false}
  }
  function wijzig(actie:string, file?:File){
    return probeer(async()=>{
      if(file && file.size>1048576) throw new Error('Gebruik een DOCX van maximaal 1 MiB.');
      const pad=actie?'?actie='+actie+'&versie='+(huidig?.nummer||0)+'&hash='+(huidig?.sha256||''):'';
      const r=await haal(pad, actie?{method:'POST',body:file}:{});
      const nieuw:Stand=await r.json();
      if(nieuw.versies.at(-1)?.nummer!==huidig?.nummer){URL.revokeObjectURL(pdf); pdf=''; gezien=''}
      stand=nieuw; klaar=true;
      if(bestand) bestand.value='';
    });
  }
  function open(v:Versie,soort:string){
    return probeer(async()=>{
      const r=await haal('/'+v.nummer+'/'+soort);
      const blob=await r.blob();
      if(stop)return;
      const href=URL.createObjectURL(blob);
      if(soort==='pdf' && v.nummer===huidig?.nummer){
        URL.revokeObjectURL(pdf); pdf=href; gezien=v.sha256;
      } else {
        const a=document.createElement('a');a.href=href;a.download='uitnodiging-v'+v.nummer+'.'+soort;a.click();
        setTimeout(()=>URL.revokeObjectURL(href),30000);
      }
    });
  }
  onMount(()=>{void wijzig('');return ()=>{stop=true; URL.revokeObjectURL(pdf)}});
</script>

<section aria-labelledby="brief-titel" aria-busy={bezig}>
  <small>Proef · uitsluitend fictieve gegevens</small>
  <h2 id="brief-titel" tabindex="-1">Uitnodiging hoorzitting</h2>
  {#if fout}<p role="alert">{fout} <button onclick={()=>wijzig('')} disabled={bezig}>Opnieuw laden</button></p>{/if}
  {#if !klaar && !fout}<p>Laden…</p>
  {:else if klaar && !huidig}
    {#if kanBewerken}<button class="knop" disabled={bezig} onclick={()=>wijzig('maak')}>Concept maken</button>
    {:else}<p>Er is geen brief beschikbaar.</p>{/if}
  {:else if huidig}
    <p role="status">Versie {huidig.nummer} · {verzending && verzending.versie===huidig.nummer?'Verzonden (simulatie) · '+verzending.bewijs:koppeling?'Gekoppeld aan deze zaak · nog niet verzonden':stand.akkoord?'Goedgekeurd · nog niet verzonden':'Concept · nog niet goedgekeurd'}</p>
    <div class="acties">
      <button onclick={()=>open(huidig!,'docx')} disabled={bezig}>DOCX downloaden</button>
      <button onclick={()=>open(huidig!,'pdf')} disabled={bezig}>PDF bekijken</button>
    </div>
    {#if stand.bezig}
      <p role="alert">Opslagkopie niet bevestigd. Er is geen zaakdocument gekoppeld. Controleer de opslag vóór u opnieuw indient.</p>
    {:else if kanBewerken && (!koppeling || verzending)}
      {#if verzending}<p>Een latere wijziging maakt een nieuw concept. De verzonden versie blijft bewaard. Deze proef verstuurt maar één keer.</p>{/if}
      <p>Wijzig de tekst in uw eigen editor. De proef neemt alleen alinea’s over, niet de eigen opmaak. Controleer daarom de PDF. Een nieuwe versie vereist opnieuw akkoord.</p>
      <label for="docx">Aangepaste brief (DOCX, maximaal 1 MiB)</label>
      <input id="docx" type="file" accept=".docx" disabled={bezig} bind:this={bestand}/>
      <button disabled={bezig} onclick={()=>{
        const file=bestand?.files?.[0];
        if(file) void wijzig('upload',file); else fout='Kies een DOCX.'
      }}>Als nieuwe versie opslaan</button>
    {/if}
    {#if pdf}
      <iframe src={pdf} title="Te beoordelen PDF"></iframe>
      <a href={pdf} target="_blank" rel="noreferrer">PDF in nieuw venster</a>
      {#if kanBewerken && !stand.akkoord && gezien===huidig.sha256}
        <button class="knop" disabled={bezig} onclick={()=>wijzig('akkoord')}>Deze PDF goedkeuren</button>
      {/if}
    {/if}
    {#if kanBewerken && stand.akkoord && !verzending && !stand.bezig}
      {#if !koppeling}
        <button class="knop" disabled={bezig} onclick={()=>wijzig('registreer')}>Definitieve PDF aan zaak koppelen</button>
      {:else}
        <button class="knop" disabled={bezig} onclick={()=>wijzig('simuleer')}>Verzending simuleren</button>
      {/if}
    {/if}
    {#if stand.zaakdocumenten?.length}
      <h3>Zaakdocumenten</h3>
      <ul>{#each stand.zaakdocumenten as document (document.id)}
        {@const v=stand.versies.find(v=>v.nummer===document.versie && v.sha256===document.sha256)}
        {#if v}<li>Uitnodiging hoorzitting · versie {document.versie} <button disabled={bezig} onclick={()=>open(v,'pdf')}>Bekijk gekoppelde PDF v{document.versie}</button></li>{/if}
      {/each}</ul>
    {/if}
    <h3>Briefverloop</h3>
    <ol class="tijdlijn">
      {#each [...(stand.log || [])].reverse() as regel}
        <li>
          {#if regel.type==='openevents.brief.verzonden'}
            {#if verzending && verzonden && regel.versie===verzending.versie}
              <details class="bewijs">
                <summary><strong>{gebeurtenis(regel.type)}</strong> (simulatie) · versie {verzending.versie} · {tijd(verzending.bevestigd)}</summary>
                <p>In opdracht van: {verzending.initiator==='https://id.example.nl/bram'?'Bram (jurist bezwaar)':verzending.initiator}<br/>Bevestigd door: {verzending.dienst==='urn:demo:verzenddienst'?'Verzenddienst (simulatie)':verzending.dienst}<br/>
                  Postvak bij verzending: {verzending.bestemming==='urn:demo:postvak:jan'?'Proefpostvak van Jan':verzending.bestemming}<br/>Bewijs: {verzending.bewijs}</p>
                <button disabled={bezig} onclick={()=>open(verzonden!,'pdf')}>Bekijk brief</button>
                <p>Document: {verzending.document}<br/>SHA-256: <code>{verzending.sha256}</code></p>
              </details>
            {/if}
          {:else}
            <strong>{gebeurtenis(regel.type)}</strong>{regel.versie?' · versie '+regel.versie:''} · {tijd(regel.op)}
          {/if}
        </li>
      {/each}
    </ol>
    <details><summary>Versiegeschiedenis ({stand.versies.length})</summary>
      {#each stand.versies as v}
        <p>Versie {v.nummer} · {new Date(v.gemaakt).toLocaleString('nl-NL')} <button disabled={bezig} onclick={()=>open(v,'pdf')}>PDF v{v.nummer}</button> <code>{v.sha256}</code></p>
      {/each}
    </details>
  {/if}
</section>
<style>
  section{padding:1.4rem;border:1px solid #bacbd8;border-radius:6px;margin-block:1rem}
  h2{margin:.4rem 0}
  small{color:#154273;font-weight:650}
  button{font:inherit;padding:.45rem .7rem;cursor:pointer;margin:.25rem .4rem .25rem 0}
  button:disabled{opacity:.6;cursor:progress}
  p[role=alert]{color:#a12005}
  code{overflow-wrap:anywhere}
  iframe{width:100%;height:65vh;display:block;margin:1rem 0;border:1px solid #bacbd8}
  details{margin:1rem 0 0}
  details.bewijs{margin:0;overflow-wrap:anywhere}
  summary{cursor:pointer}
  .bewijs summary{color:#154273}
  button:not(.knop){background:#fff;border:1px solid #154273;color:#154273;border-radius:4px}
  button:hover{box-shadow:0 0 0 2px #93b7d6}
  input{max-width:100%}
</style>
