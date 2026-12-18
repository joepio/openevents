<script lang="ts">
  import {onMount} from 'svelte';
  import type {JSONContent} from '@tiptap/core';
  import Briefeditor from '../briefeditor/Briefeditor.svelte';
  import Huisstijlkiezer from '../briefeditor/Huisstijlkiezer.svelte';
  import {bewaardeStijl,onbewaard,type Huisstijl,type VeldInfo} from '../briefeditor/velden';
  import {algemeen,beslissing,starter} from './starter';
  import type {SjabloonProps} from '../types';
  let {me, request, naam, soorten}: SjabloonProps = $props();
  type Sjabloon={_meta:{subject:string;head:string};titel:string;soort:string;brief?:string;team:string;inhoud:JSONContent;gewijzigdOp?:string;gewijzigdDoor?:string};
  type Open={subject:string;head?:string;brief:string;titel:string;inhoud:JSONContent;sleutel:string};
  type Revisie={op:string;door:string;titel?:string;inhoud?:JSONContent};
  let lijst=$state.raw<Sjabloon[]>([]), velden=$state.raw<VeldInfo[]>([]), soort=$state(''), team=$state(''), soortTitel=$state('');
  let huisstijlen=$state.raw<Huisstijl[]>([]), stijl=$state(bewaardeStijl());
  const huisstijl=$derived(huisstijlen.find(h=>h.id===stijl)||huisstijlen[0]);
  const invulbaar=$derived(velden.filter(v=>!v.brief||v.brief===open?.brief).map(v=>v.naam==='gemeente'?{...v,waarde:huisstijl?.gemeente}:v));
  function kies(id:string){ stijl=id; bewaardeStijl(id); if(pdf) void exporteer('pdf'); }
  let open=$state.raw<Open>(), concept=$state.raw<JSONContent>(), titel=$state('');
  let brieven=$state.raw<{id:string;titel:string}[]>([]);
  const briefnaam=(id?:string)=>brieven.find(b=>b.id===(id||'uitnodiging'))?.titel||id;
  let revisies=$state.raw<Revisie[]>([]);
  let klaar=$state(false), bezig=$state(false), fout=$state(''), melding=$state(''), pdf=$state('');
  const mag=$derived(!!team && me.claims?.team===team);
  const gewijzigd=$derived(!!open && (!open.head || titel!==open.titel || concept!==open.inhoud));
  const wanneer=(iso?:string)=>iso?new Date(iso).toLocaleString('nl-NL',{timeZone:'Europe/Amsterdam',dateStyle:'medium',timeStyle:'short'}):'';
  const json={'content-type':'application/json'};
  async function haal(pad:string,opts?:RequestInit){
    const r=await request(pad,opts);
    if(!r.ok){
      if(r.status===412) throw new Error('Iemand anders heeft dit sjabloon net gewijzigd. Open het opnieuw; uw tekst gaat dan verloren, kopieer die eerst.');
      throw new Error((await r.json().catch(()=>null))?.detail || 'Dat lukte niet. Probeer het opnieuw.');
    }
    return r;
  }
  async function probeer(f:()=>Promise<void>){
    if(bezig) return;
    bezig=true; fout=''; melding='';
    try{await f()}catch(e){fout=e instanceof Error?e.message:'Niet gelukt.'}finally{bezig=false}
  }
  async function laad(){
    const r=await (await haal('/query',{method:'POST',headers:json,body:JSON.stringify({type:'openevents.sjabloon',filter:`soort = '${soort.replace(/'/g,"''")}'`,pageSize:200})})).json();
    lijst=(r.results as Sjabloon[]).sort((a,b)=>a.titel.localeCompare(b.titel,'nl'));
  }
  // Templates are per kind of case: each has its own fields and letters.
  const kiesSoort=(id:string)=>probeer(async()=>{
    const v=await (await haal('/werkplek/velden?soort='+encodeURIComponent(id))).json();
    velden=v.velden; huisstijlen=v.huisstijlen; soort=v.soort; soortTitel=v.titel||id; team=v.team; brieven=v.brieven;
    try{ localStorage.setItem('werkplek-sjabloon-soort',id); }catch{ /* geen opslag */ }
    await laad(); klaar=true;
  });
  function wisPdf(){ URL.revokeObjectURL(pdf); pdf=''; }
  const sleutel=(subject:string)=>me.id+' '+subject;
  async function toonSjabloon(s:Sjabloon){
    wisPdf();
    const id=s._meta.subject, bewaard=onbewaard.get(sleutel(id));
    open={subject:id,head:s._meta.head,brief:s.brief||'uitnodiging',titel:s.titel,inhoud:s.inhoud,sleutel:id+s._meta.head};
    titel=s.titel; concept=bewaard||s.inhoud;
    const {events=[]}=await (await haal('/subjects/'+encodeURIComponent(id)+'/audit')).json();
    type Commit={resourceData?:Partial<Sjabloon>;patch?:Partial<Sjabloon>};
    revisies=(events as {time:string;actor?:string;source:string;data?:Commit}[]).map(e=>{
      const c=e.data?.resourceData||e.data?.patch||{};
      return {op:e.time,door:naam(e.actor||e.source),titel:c.titel,inhoud:c.inhoud};
    }).sort((a,b)=>b.op.localeCompare(a.op));
  }
  function nieuw(brief:string){
    wisPdf(); fout=melding=''; revisies=[];
    const subject='urn:uuid:'+crypto.randomUUID();
    const brp=velden.some(v=>v.naam==='ontvanger.naam');
    const inhoud=brief==='brief'?algemeen(brp,soortTitel,velden):(brief==='beslissing'?beslissing:starter)(brp);
    open={subject,brief,titel:'',inhoud,sleutel:subject};
    titel='Nieuw sjabloon'; concept=inhoud;
  }
  function terug(){
    if(open) onbewaard.delete(sleutel(open.subject));
    open=undefined; wisPdf(); fout=melding='';
  }
  const bewaar=()=>probeer(async()=>{
    if(!open||!concept) return;
    if(!titel.trim()) throw new Error('Geef het sjabloon een titel.');
    const velden={titel:titel.trim(),inhoud:concept};
    const data=open.head?{patch:velden,previousCommit:open.head}:{type:'openevents.sjabloon',resourceData:{...velden,soort,team,brief:open.brief}};
    await haal('/events',{method:'POST',headers:json,body:JSON.stringify({specversion:'1.0',id:crypto.randomUUID(),source:'urn:openevents:werkplek',
      type:'openevents.sjabloon.'+(open.head?'gewijzigd':'aangemaakt'),subject:open.subject,data})});
    onbewaard.delete(sleutel(open.subject));
    const id=open.subject;
    await laad();
    const s=lijst.find(s=>s._meta.subject===id);
    if(s) await toonSjabloon(s);
    melding='Opgeslagen. Nieuwe brieven gebruiken deze tekst; bestaande brieven veranderen niet.';
  });
  const exporteer=(formaat:'pdf'|'docx')=>probeer(async()=>{
    const r=await haal('/werkplek/sjablonen/voorbeeld?formaat='+formaat+'&huisstijl='+(huisstijl?.id||'basis'),{method:'POST',headers:json,body:JSON.stringify(concept)});
    const href=URL.createObjectURL(await r.blob());
    if(formaat==='pdf'){ wisPdf(); pdf=href; return; }
    const a=document.createElement('a'); a.href=href; a.download=(titel.trim()||'sjabloon').replace(/[^\p{L}\p{N} _-]/gu,'')+'.docx'; a.click();
    setTimeout(()=>URL.revokeObjectURL(href),30000);
  });
  function wijzig(inhoud:JSONContent){ concept=inhoud; melding=''; if(open) onbewaard.set(sleutel(open.subject),inhoud); }
  function haalTerug(r:Revisie){
    if(!open||!r.inhoud) return;
    // Nothing is stored yet: this puts the old text in the editor, saving makes a new revision.
    wijzig(r.inhoud); if(r.titel) titel=r.titel;
    open={...open,sleutel:open.sleutel+'.'}; melding='Oude tekst staat in de editor. Sla op om hem weer te gebruiken.';
  }
  onMount(()=>{
    const eigen=me.claims?.team||'';
    let bewaard=''; try{ bewaard=localStorage.getItem('werkplek-sjabloon-soort')||''; }catch{ /* geen opslag */ }
    void kiesSoort(soorten.find(s=>s.id===bewaard)?.id || soorten.find(s=>s.id.split('.').includes(eigen))?.id || soorten[0]?.id || 'nl.vng.bezwaar.bezwaar');
    return ()=>URL.revokeObjectURL(pdf);
  });
</script>

<svelte:window onbeforeunload={e=>{if(open&&gewijzigd) e.preventDefault()}}/>
{#if !open}
  <h1>Briefsjablonen</h1>
  <p class="uitleg">Vaste brieven met invulvelden. In een zaak vult OpenEvents de velden in en kunt u de tekst nog aanpassen.</p>
  {#if fout}<p role="alert">{fout}</p>{/if}
  {#if soorten.length>1}<p><label for="sjabloon-soort">Soort zaak</label>
    <select id="sjabloon-soort" value={soort} disabled={bezig} onchange={e=>kiesSoort(e.currentTarget.value)}>{#each soorten as s (s.id)}<option value={s.id}>{s.titel}</option>{/each}</select></p>{/if}
  {#if klaar}
    {#if mag}{#each brieven as b, i (b.id)}<button class={i?'rand':'knop'} onclick={()=>nieuw(b.id)}>{i?'Nieuw sjabloon: '+b.titel.toLowerCase():'Nieuw sjabloon'}</button> {/each}{/if}
    {#if lijst.length}
      <table aria-label="Briefsjablonen"><thead><tr><th>Titel</th><th>Brief</th><th>Team</th><th>Laatst gewijzigd</th></tr></thead><tbody>
        {#each lijst as s (s._meta.subject)}
          <tr><td><button class="link" onclick={()=>probeer(()=>toonSjabloon(s))}>{s.titel}</button></td><td>{briefnaam(s.brief)}</td><td>{s.team}</td>
            <td>{wanneer(s.gewijzigdOp)}{s.gewijzigdDoor?' · '+naam(s.gewijzigdDoor):''}</td></tr>
        {/each}
      </tbody></table>
    {:else}<p>Er zijn nog geen sjablonen.{mag?'':' Team '+team+' kan ze maken.'}</p>{/if}
  {:else if !fout}<p>Laden…</p>{/if}
{:else}
  <p><button class="link" onclick={()=>{if(!gewijzigd||confirm('Uw wijzigingen zijn niet opgeslagen. Toch terug?')) terug()}}>← Alle sjablonen</button></p>
  <div data-onopgeslagen={gewijzigd||undefined}>
    <p>Voor: {briefnaam(open.brief)}</p>
    <label for="sjabloon-titel">Titel van het sjabloon</label>
    <input id="sjabloon-titel" type="text" maxlength="200" bind:value={titel} readonly={!mag}/>
    {#if !mag}<p>Alleen team {team} kan dit sjabloon opslaan.</p>{/if}
    <Huisstijlkiezer {huisstijlen} gekozen={huisstijl?.id||''} onkies={kies}/>
    {#key open.sleutel}
      <Briefeditor inhoud={concept||open.inhoud} velden={invulbaar} {huisstijl} label="Tekst van het sjabloon" onwijzig={wijzig}/>
    {/key}
    <div class="acties">
      {#if mag}<button class="knop" disabled={bezig||!gewijzigd} onclick={bewaar}>Sjabloon opslaan</button>{/if}
      <button class="rand" disabled={bezig} onclick={()=>exporteer('pdf')}>Voorbeeld als PDF</button>
      <button class="rand" disabled={bezig} onclick={()=>exporteer('docx')}>Voorbeeld als DOCX</button>
      <span role="status">{melding || (gewijzigd?'Nog niet opgeslagen':'')}</span>
    </div>
    {#if fout}<p role="alert">{fout}</p>{/if}
    {#if pdf}<iframe src={pdf} title="Voorbeeld met verzonnen gegevens"></iframe>{/if}
    {#if revisies.length}
      <details><summary>Geschiedenis ({revisies.length})</summary><ol>
        {#each revisies as r}<li>{wanneer(r.op)} · {r.door} {#if mag && r.inhoud}<button class="rand" onclick={()=>haalTerug(r)}>Deze tekst terughalen</button>{/if}</li>{/each}
      </ol></details>
    {/if}
  </div>
{/if}

<style>
  .uitleg{max-width:65ch}
  .acties{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}
  .acties button{margin:0}
  .knop{padding:.5rem 1rem}
  button:disabled{opacity:.55;cursor:default}
  .rand{font:inherit;background:#fff;border:1px solid #154273;color:#154273;border-radius:4px;padding:.45rem .7rem;cursor:pointer}
  .link{font:inherit;background:none;border:0;padding:0;color:var(--link,#01689b);text-decoration:underline;cursor:pointer}
  [role=alert]{color:#a12005}
  iframe{width:100%;height:75vh;margin-top:1rem;border:1px solid #bacbd8}
  table{margin-top:1rem}
  details{margin-top:1rem}
  summary{cursor:pointer}
  li{margin:.4rem 0}
</style>
