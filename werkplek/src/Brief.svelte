<script lang="ts">
  import {onMount} from 'svelte';
  import {gebeurtenis} from './tijdlijn';
  import type {JSONContent} from '@tiptap/core';
  import Briefeditor from './briefeditor/Briefeditor.svelte';
  import Huisstijlkiezer from './briefeditor/Huisstijlkiezer.svelte';
  import {bewaardeStijl,onbewaard,onbewaardeStijl,toon,uitZaak,type Huisstijl,type VeldInfo} from './briefeditor/velden';
  import type {BriefInfo,ZaakProps} from './types';
  import type {Ontvanger} from './Brp.svelte';
  let {brief,z,me,subject,request,ontvanger,onbewaard:meld}: Pick<ZaakProps,'z'|'me'|'subject'|'request'> & {brief:BriefInfo;ontvanger?:Ontvanger;onbewaard:()=>void} = $props();
  const kanBewerken=$derived(brief.open);
  // The invitation came first and keeps its plain ids; other letters add their own.
  const staart=$derived(brief.id==='uitnodiging'?'':'-'+brief.id);
  type Versie={nummer:number;sha256:string;gemaakt:string;sjabloon?:{id:string;titel:string};huisstijl?:string};
  type Sjabloon={_meta:{subject:string};titel:string;team:string;brief?:string};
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
  const postvak='urn:demo:postvak:';
  let bezig=$state(false), fout=$state(''), klaar=$state(false), pdf=$state(''), gezien=$state('');
  let bestand=$state<HTMLInputElement>();
  let velden=$state.raw<VeldInfo[]>([]), sjablonen=$state.raw<Sjabloon[]>([]), gekozen=$state('');
  // The text of the current version, and what the caseworker made of it since.
  let tekst=$state.raw<{sha256:string;inhoud:JSONContent}>(), concept=$state.raw<JSONContent>();
  const bewerkbaar=$derived(kanBewerken && !stand.bezig && (!koppeling || !!verzending));
  // The letter keeps its own house style; another choice only counts once it is saved.
  let huisstijlen=$state.raw<Huisstijl[]>([]), stijl=$state('');
  const bewaard=$derived(huidig ? huidig.huisstijl||'basis' : bewaardeStijl()||'basis');
  const huisstijl=$derived(huisstijlen.find(h=>h.id===(stijl||bewaard))||huisstijlen[0]);
  const gewijzigd=$derived(!!concept || (!!huidig && !!huisstijl && huisstijl.id!==bewaard));
  const invulbaar=$derived(velden.map(v=>({naam:v.naam,label:v.label,waarde:toon(v,uitZaak(v,{...z,beslissing:brief.beslissing},huisstijl,ontvanger))})));
  const sleutel=(v:Versie)=>me.id+' '+subject+staart+' '+v.sha256;
  const url=$derived('/werkplek/brieven/'+encodeURIComponent(subject));
  let stop=false;
  async function haal(pad:string,opts:RequestInit={}){
    const r=await request(url+pad+(pad.includes('?')?'&':'?')+'brief='+brief.id,opts);
    if(!r.ok) throw new Error((await r.json().catch(()=>null))?.detail || 'Ophalen mislukt. Vernieuw het dossier.');
    return r;
  }
  async function laadTekst(v?:Versie){
    if(!v || tekst?.sha256===v.sha256) return;
    const inhoud:JSONContent=await (await haal('/'+v.nummer+'/json')).json();
    concept=onbewaard.get(sleutel(v)); stijl=onbewaardeStijl.get(sleutel(v))||''; tekst={sha256:v.sha256,inhoud};
  }
  async function laadSjablonen(){
    const lees=async(pad:string,opts?:RequestInit)=>{const r=await request(pad,opts); return r.ok?r.json():{}};
    const [v,s]=await Promise.all([lees('/werkplek/velden?soort='+encodeURIComponent(z._meta.type)),
      lees('/query',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({type:'openevents.sjabloon',filter:`soort = '${z._meta.type}'`,pageSize:200})})]);
    velden=((v.velden||[]) as VeldInfo[]).filter(v=>!v.brief||v.brief===brief.sjabloon); huisstijlen=v.huisstijlen||[]; sjablonen=((s.results||[]) as Sjabloon[]).filter(s=>s.team===z.team && (s.brief||'uitnodiging')===brief.sjabloon);
    gekozen=sjablonen[0]?._meta.subject||'';
  }
  function wijzigTekst(inhoud:JSONContent){ concept=inhoud; onbewaard.set(sleutel(huidig!),inhoud); }
  function kiesStijl(id:string){ stijl=id; bewaardeStijl(id); onbewaardeStijl.set(sleutel(huidig!),id); }
  async function probeer(f:()=>Promise<void>){
    if(bezig) return;
    fout=''; bezig=true;
    try{await f()}catch(e){fout=e instanceof Error?e.message:'Niet gelukt.'}
    finally{bezig=false}
  }
  async function bewaarTekst(){
    const oud=huidig;
    const inhoud=concept||tekst?.inhoud;
    if(!inhoud||!oud) return;
    if(await wijzig('bewerk',new Blob([JSON.stringify(inhoud)]))){ onbewaard.delete(sleutel(oud)); onbewaardeStijl.delete(sleutel(oud)); await openPdf(); }
  }
  const openPdf=()=>open(huidig!,'pdf');
  async function wijzig(actie:string, file?:Blob){
    let gelukt=false;
    await probeer(async()=>{
      if(file && file.size>1048576) throw new Error('De brief is te groot: maximaal 1 MiB.');
      const pad=actie?'?actie='+actie+'&versie='+(huidig?.nummer||0)+'&hash='+(huidig?.sha256||'')+(actie==='maak'&&gekozen?'&sjabloon='+encodeURIComponent(gekozen):'')+(huisstijl && (actie==='maak'||actie==='bewerk')?'&huisstijl='+huisstijl.id:''):'';
      const r=await haal(pad, actie?{method:'POST',body:file}:{});
      const nieuw:Stand=await r.json();
      if(nieuw.versies.at(-1)?.nummer!==huidig?.nummer){URL.revokeObjectURL(pdf); pdf=''; gezien=''}
      stand=nieuw; if(actie) meld();
      if(actie==='maak'||actie==='bewerk') stijl='';
      await laadTekst(nieuw.versies.at(-1));
      klaar=true; gelukt=true;
      if(bestand) bestand.value='';
    });
    return gelukt;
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
        const a=document.createElement('a');a.href=href;a.download=brief.id+'-v'+v.nummer+'.'+soort;a.click();
        setTimeout(()=>URL.revokeObjectURL(href),30000);
      }
    });
  }
  onMount(()=>{void laadSjablonen().then(()=>wijzig(''));return ()=>{stop=true; URL.revokeObjectURL(pdf)}});
</script>

<svelte:window onbeforeunload={e=>{if(gewijzigd) e.preventDefault()}}/>
<section aria-labelledby="brief-titel{staart}" aria-busy={bezig}>
  <small>Proef · uitsluitend fictieve gegevens</small>
  <h2 id="brief-titel{staart}" tabindex="-1">{brief.titel}</h2>
  {#if fout}<p role="alert">{fout} <button onclick={()=>wijzig('')} disabled={bezig}>Opnieuw laden</button></p>{/if}
  {#if !klaar && !fout}<p>Laden…</p>
  {:else if klaar && !huidig}
    {#if kanBewerken}
      {#if sjablonen.length}
        <label for="sjabloon{staart}">Sjabloon</label>
        <select id="sjabloon{staart}" bind:value={gekozen}>
          {#each sjablonen as s (s._meta.subject)}<option value={s._meta.subject}>{s.titel}</option>{/each}
          {#if !staart}<option value="">Standaardbrief</option>{/if}
        </select>
      {/if}
      {#if sjablonen.length || !staart}<button class="knop" disabled={bezig} onclick={()=>wijzig('maak')}>Concept maken</button>
      {:else}<p>Er is nog geen sjabloon voor deze brief. Maak er een bij <a href="#sjablonen">Sjablonen</a>.</p>{/if}
    {:else}<p>Er is geen brief beschikbaar.</p>{/if}
  {:else if huidig}
    <p role="status">Versie {huidig.nummer} · {verzending && verzending.versie===huidig.nummer?'Verzonden (simulatie) · '+verzending.bewijs:koppeling?'Gekoppeld aan deze zaak · nog niet verzonden':stand.akkoord?'Goedgekeurd · nog niet verzonden':'Concept · nog niet goedgekeurd'}{huidig.sjabloon?' · sjabloon “'+huidig.sjabloon.titel+'”':''}</p>
    {#if bewerkbaar && tekst?.sha256===huidig.sha256}
      {#if verzending}<p>Een latere wijziging maakt een nieuw concept. De verzonden versie blijft bewaard. Deze proef verstuurt maar één keer.</p>{/if}
      <div data-onopgeslagen={gewijzigd||undefined}>
        <Huisstijlkiezer {huisstijlen} gekozen={huisstijl?.id||''} onkies={kiesStijl}/>
        {#key tekst.sha256}
          <Briefeditor inhoud={concept||tekst.inhoud} velden={invulbaar} {huisstijl} label="Tekst van de brief" onwijzig={wijzigTekst}/>
        {/key}
      </div>
      <p><button class="knop" disabled={bezig||!gewijzigd} onclick={bewaarTekst}>Opslaan en PDF bekijken</button>
        {gewijzigd?'Nog niet opgeslagen. Opslaan maakt een nieuwe versie, die opnieuw akkoord nodig heeft.':''}</p>
    {/if}
    <div class="acties">
      <button onclick={()=>open(huidig!,'docx')} disabled={bezig}>DOCX downloaden</button>
      <button onclick={openPdf} disabled={bezig}>PDF bekijken</button>
    </div>
    {#if stand.bezig}
      <p role="alert">Opslagkopie niet bevestigd. Er is geen zaakdocument gekoppeld. Controleer de opslag vóór u opnieuw indient.</p>
    {:else if bewerkbaar}
      <details><summary>Liever in Word bewerken?</summary>
      <p>Download de DOCX, pas hem aan en upload hem hier. Koppen, lijsten, vet, cursief en onderstreept blijven behouden. Tabellen en afbeeldingen kunnen niet. Invulvelden worden gewone tekst.</p>
      <label for="docx{staart}">Aangepaste brief (DOCX, maximaal 1 MiB)</label>
      <input id="docx{staart}" type="file" accept=".docx" disabled={bezig} bind:this={bestand}/>
      <button disabled={bezig} onclick={()=>{
        const file=bestand?.files?.[0];
        if(file) void wijzig('upload',file); else fout='Kies een DOCX.'
      }}>Als nieuwe versie opslaan</button>
      </details>
    {/if}
    {#if pdf}
      <iframe src={pdf} title="Te beoordelen PDF"></iframe>
      <a href={pdf} target="_blank" rel="noreferrer">PDF in nieuw venster</a>
      {#if kanBewerken && !stand.akkoord && !gewijzigd && gezien===huidig.sha256}
        <button class="knop" disabled={bezig} onclick={()=>wijzig('akkoord')}>Deze PDF goedkeuren</button>
      {/if}
    {/if}
    {#if kanBewerken && stand.akkoord && !gewijzigd && !verzending && !stand.bezig}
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
        {#if v}<li>{brief.titel} · versie {document.versie} <button disabled={bezig} onclick={()=>open(v,'pdf')}>Bekijk gekoppelde PDF v{document.versie}</button></li>{/if}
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
                  Postvak bij verzending: {verzending.bestemming.startsWith(postvak)?'Proefpostvak van '+verzending.bestemming.slice(postvak.length).replace(/^./,c=>c.toUpperCase()):verzending.bestemming}<br/>Bewijs: {verzending.bewijs}</p>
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
  input,select{max-width:100%;font:inherit}
  select{display:block;padding:.4rem;margin:.25rem 0 .75rem}
</style>
