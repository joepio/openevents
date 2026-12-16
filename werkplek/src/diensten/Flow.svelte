<script lang="ts">
  import type {Dienst,Doel,Handeling,Regel,Stap,DienstenProps} from './types';
  let {id, request}: {id:string; request:DienstenProps['request']} = $props();

  let d=$state.raw<Dienst>(), acties=$state.raw<Record<string,Handeling>>({}), fout=$state('');
  let gekozen=$state<string>(), werkstap=$state<string>(''), rol=$state('');

  $effect(()=>{
    const wie=id;
    d=undefined; gekozen=undefined; werkstap=''; fout='';
    (async()=>{
      const r=await request('/diensten/'+encodeURIComponent(wie));
      if(!r.ok) throw new Error(r.status===404?'Deze dienst bestaat niet.':'De dienst is niet te laden.');
      const dienst:Dienst=await r.json();
      if(wie!==id) return;
      d=dienst;
      gekozen=dienst.blueprint.stappen.find(s=>s.handelingen?.length)?.id ?? dienst.blueprint.stappen[0]?.id;
      if(dienst.blueprint.profiel){
        const p=await request('/profiles/'+encodeURIComponent(dienst.blueprint.profiel));
        if(p.ok) acties=(await p.json()).actions ?? {};
      }
    })().catch(e=>fout=e.message);
  });

  const bp=$derived(d?.blueprint);
  // De server sorteert sleutels; een blueprint heeft een vaste volgorde van boven naar beneden.
  const VOLGORDE=['klant','frontstage','backstage','ondersteunend'];
  const lanes=$derived(bp ? [...VOLGORDE.filter(l=>l in bp.lanes), ...Object.keys(bp.lanes).filter(l=>!VOLGORDE.includes(l))] : []);
  const LIJN:Record<string,string>={klant:'interactielijn',frontstage:'zichtlijn',backstage:'interne interactie'};
  // Kolommen per fase, in de volgorde van de blueprint.
  const fasen=$derived(bp ? bp.fasen.map(f=>({naam:f, stappen:bp.stappen.filter(s=>s.fase===f).map(s=>({...s, handelingen:s.handelingen ?? [], werkstap:s.werkstap ?? null}))})).filter(f=>f.stappen.length) : []);
  const stappen=$derived(fasen.flatMap(f=>f.stappen));
  const werkstappen=$derived([...new Set(stappen.map(s=>s.werkstap).filter((w):w is string=>!!w))]);
  const kleur=(w:string|null)=>w ? werkstappen.indexOf(w)%8 : -1;
  const regels=$derived(d?.juridisch?.regels ?? []);
  const regelsVan=(s:Stap)=>regels.filter(r=>r.stappen?.includes(s.id) || r.handelingen?.some(h=>s.handelingen.includes(h)));
  const doelVan=(w:string|null):Doel|undefined=>{
    if(!w || !d?.doelbindingen) return;
    const b=d.doelbindingen.bindings.find(b=>b.workflow===w);
    return d.doelbindingen.purposes.find(p=>p.id===b?.purpose);
  };
  const bouwblok=(id:string)=>d?.bouwblokken?.bouwblokken.find(b=>b.id===id);
  const bron=(id:string)=>d?.juridisch?.bronnen.find(b=>b.id===id);
  const doelgroepen=$derived(d?.juridisch?.doelgroepen ?? {});
  const kort=(t:string)=>t.split('.').slice(-2).join(' ');
  const stap=$derived(stappen.find(s=>s.id===gekozen));
  // Extra lagen onder de blueprint: alleen tonen als een stap ze heeft.
  const LAGEN:[keyof Stap,string][]=[['kpis',"KPI's"],['systemen','Systemen'],['gegevens','Gegevens']];
  const lagen=$derived(LAGEN.filter(([k])=>stappen.some(s=>(s[k] as string[]|undefined)?.length)));
  const lijst=(s:Stap,k:keyof Stap)=>(s[k] as string[]|undefined) ?? [];
  const zichtbaar=(s:Stap)=>!werkstap || s.werkstap===werkstap;
  const velden=(f?:string|string[])=>f===undefined ? 'alle velden' : f==='*' ? 'alle velden' : Array.isArray(f) ? f.join(', ') : f;
  const datum=(g?:string)=>!!g && /^\d{4}-\d{2}-\d{2}$/.test(g);
  // Een regel is onzeker zonder bron, of als een bron nog niet is nagekeken.
  const teVerifieren=(r:Regel)=>!r.bronnen?.length || r.bronnen.some(b=>!datum(bron(b)?.gecontroleerd));
  function kies(s:Stap){ gekozen=s.id; rol=s.werkstap ? doelgroepen[s.werkstap] ?? '' : ''; }
  function toets(e:KeyboardEvent){
    const i=stappen.findIndex(s=>s.id===gekozen);
    const n=e.key==='ArrowRight'?i+1:e.key==='ArrowLeft'?i-1:-1;
    if(n<0||n>=stappen.length||e.key!=='ArrowRight'&&e.key!=='ArrowLeft') return;
    e.preventDefault(); kies(stappen[n]);
    (document.querySelector(`[data-stap="${stappen[n].id}"]`) as HTMLElement|null)?.focus();
  }
</script>

<p><a href="#diensten">Alle diensten</a></p>
{#if fout}<p class="err" role="alert">{fout}</p>{/if}
{#if bp}
  <h1>{bp.titel}</h1>
  <p class="muted kop">Versie {bp.versie}{#if bp.profiel}{' '}· profiel <code>{bp.profiel}</code>{/if}{#if bp.module}{' '}· module <code>{bp.module}</code>{/if}</p>
  <p class="status">{bp.status}</p>

  {#if werkstappen.length}
    <div class="legenda" role="group" aria-label="Toon stappen van een werkstap">
      <span class="muted">Werkstap (doelbinding):</span>
      <button class="chip" aria-pressed={!werkstap} onclick={()=>werkstap=''}>Alle</button>
      {#each werkstappen as w}
        <button class="chip k{kleur(w)}" aria-pressed={werkstap===w} onclick={()=>werkstap=werkstap===w?'':w}
          title={doelVan(w)?.title}>{w}{#if doelgroepen[w]}{' '}<span class="rol">({doelgroepen[w]})</span>{/if}</button>
      {/each}
    </div>
  {/if}

  <div class="scroll">
    <div class="bp" style:grid-template-columns={`9rem repeat(${stappen.length}, minmax(11rem, 1fr))`} role="grid" aria-label="Service blueprint" tabindex="-1" onkeydown={toets}>
      <div class="hoek"></div>
      {#each fasen as f}
        <div class="fase" style:grid-column={`span ${f.stappen.length}`}>{f.naam}</div>
      {/each}

      <div class="label">Stap</div>
      {#each stappen as s (s.id)}
        <button class="kopcel" class:gekozen={s.id===gekozen} class:dim={!zichtbaar(s)} class:mist={!!s.ontbreekt}
          data-stap={s.id} onclick={()=>kies(s)} aria-pressed={s.id===gekozen}>
          <strong>{bouwblok(s.bouwblok)?.titel ?? s.bouwblok}</strong>
          <span class="muted klein">{s.id}</span>
        </button>
      {/each}

      {#each lanes as lane, i}
        <div class="label lane" title={bp.lanes[lane]}>{lane}</div>
        {#each stappen as s (s.id)}
          <div class="cel l{i}" class:gekozen={s.id===gekozen} class:dim={!zichtbaar(s)}>
            {s[lane as keyof Stap] ?? ''}
            {#if lane==='klant' && s.pijnpunt}<span class="pijn" title="Pijnpunt">⚠ {s.pijnpunt}</span>{/if}
          </div>
        {/each}
        {#if LIJN[lane] && i<lanes.length-1}
          <div class="lijn label"><span>{LIJN[lane]}</span></div>
          {#each stappen as _}<div class="lijn"></div>{/each}
        {/if}
      {/each}

      <div class="label oe">Handelingen</div>
      {#each stappen as s (s.id)}
        <div class="cel oe" class:gekozen={s.id===gekozen} class:dim={!zichtbaar(s)}>
          {#if s.ontbreekt}<span class="mistlabel">Ontbreekt</span>{/if}
          {#each s.handelingen as h}<span class="handeling" title={h}>{acties[h]?.title ?? kort(h)}</span>{/each}
          {#each s.vragen ?? [] as v}<span class="handeling vraag" title="Vraag aan de module">? {v}</span>{/each}
        </div>
      {/each}

      <div class="label oe">Werkstap</div>
      {#each stappen as s (s.id)}
        <div class="cel oe" class:gekozen={s.id===gekozen} class:dim={!zichtbaar(s)}>
          {#if s.werkstap}<span class="chip k{kleur(s.werkstap)}">{s.werkstap}</span>{/if}
        </div>
      {/each}

      <div class="label oe">Regels</div>
      {#each stappen as s (s.id)}
        <div class="cel oe" class:gekozen={s.id===gekozen} class:dim={!zichtbaar(s)}>
          {#each regelsVan(s) as r}<span class="regel" class:twijfel={teVerifieren(r)} title={r.tekst}>{r.id}</span>{/each}
        </div>
      {/each}

      {#each lagen as [k,naam]}
        <div class="label laag" title={bp.lagen?.[k as string]}>{naam}</div>
        {#each stappen as s (s.id)}
          <div class="cel laag" class:gekozen={s.id===gekozen} class:dim={!zichtbaar(s)}>
            {#if lijst(s,k).length}<ul class="kaal">{#each lijst(s,k) as x}<li>{x}</li>{/each}</ul>{/if}
          </div>
        {/each}
      {/each}
    </div>
  </div>
  <p class="muted klein">Klik op een stap voor de details. Pijltjestoetsen gaan naar de vorige of volgende stap.</p>

  {#if stap}
    {@const doel=doelVan(stap.werkstap)}
    {@const blok=bouwblok(stap.bouwblok)}
    <section class="detail" aria-live="polite">
      <h2>{blok?.titel ?? stap.bouwblok} <span class="muted">· {stap.fase}</span></h2>
      {#if stap.ontbreekt}<p class="mistregel"><strong>Ontbreekt nog:</strong> {stap.ontbreekt}</p>{/if}
      <div class="kolommen">
        <div>
          <h3>Bouwblok</h3>
          {#if blok?.omschrijving}<p>{blok.omschrijving}</p>{/if}
          {#if blok?.openevents}<p class="muted"><strong>In OpenEvents:</strong> {blok.openevents}</p>{/if}
          {#if stap.kanalen?.length}<p class="muted">Kanalen: {stap.kanalen.join(', ')}</p>{/if}
          {#each lagen as [k,naam]}
            {#if lijst(stap,k).length}<p class="muted"><strong>{naam}:</strong> {lijst(stap,k).join(' · ')}</p>{/if}
          {/each}

          <h3>Handelingen</h3>
          {#if !stap.handelingen.length && !stap.vragen?.length}<p class="muted">Geen handeling in OpenEvents bij deze stap.</p>{/if}
          <ul class="kaal">
            {#each stap.handelingen as h}
              <li><strong>{acties[h]?.title ?? kort(h)}</strong> <code class="klein">{h}</code>
                {#if acties[h]?.rule}<div class="klein">Mag als: <code>{acties[h].rule}</code></div>{/if}</li>
            {/each}
            {#each stap.vragen ?? [] as v}<li><strong>Vraag</strong> <code class="klein">{v}</code> <span class="muted klein">rekent zonder iets op te slaan</span></li>{/each}
          </ul>
        </div>
        <div>
          <h3>Doelbinding</h3>
          {#if doel}
            <p><strong>{doel.title}</strong> <span class="chip k{kleur(stap.werkstap)}">{stap.werkstap}</span></p>
            {#if doel.description}<p>{doel.description}</p>{/if}
            {#if doel.legalBasis?.length}
              <ul class="kaal klein">{#each doel.legalBasis as g}<li><span class="badge" class:art9={g.type==='art9'}>{g.type}</span> {g.title}</li>{/each}</ul>
            {/if}
            {#if doel.access}
              <table class="klein">
                <thead><tr><th>Soort</th><th>Welke</th><th>Velden</th></tr></thead>
                <tbody>
                  {#each Object.entries(doel.access) as [type,t]}
                    <tr><td>{kort(type)}</td><td><code>{t.read ?? 'alle'}</code></td><td>{velden(t.fields)}</td></tr>
                  {/each}
                </tbody>
              </table>
            {/if}
          {:else if stap.werkstap}
            <p class="err">Werkstap {stap.werkstap} heeft geen doelbinding.</p>
          {:else}
            <p class="muted">Geen werkstap: hier worden geen gegevens uit de zaak gelezen.</p>
          {/if}
        </div>
      </div>

      <h3>Regels en grondslag</h3>
      {#if !regelsVan(stap).length}<p class="muted">Bij deze stap is geen regel vastgelegd.</p>{/if}
      {#if regelsVan(stap).length && Object.keys(doelgroepen).length}
        <div class="legenda" role="group" aria-label="Uitleg voor">
          <span class="muted">Uitleg voor:</span>
          <button class="chip" aria-pressed={!rol} onclick={()=>rol=''}>Alleen de regel</button>
          {#each [...new Set(Object.values(doelgroepen))] as g}
            <button class="chip" aria-pressed={rol===g} onclick={()=>rol=g}>{g}</button>
          {/each}
        </div>
      {/if}
      {#each regelsVan(stap) as r (r.id)}
        <article class="regelkaart">
          <p><strong>{r.id}</strong>{#if r.soort} <span class="badge">{r.soort}</span>{/if}{#if r.status} <span class="badge laat">{r.status}</span>{/if}</p>
          <p>{rol && r.uitleg?.[rol] ? r.uitleg[rol] : r.tekst}</p>
          {#if rol && !r.uitleg?.[rol]}<p class="muted klein">Geen uitleg voor {rol}; dit is de regel zelf.</p>{/if}
          {#if r.parameters}<p class="klein muted">Parameters: {Object.entries(r.parameters).map(([k,v])=>`${k} = ${typeof v==='object'?JSON.stringify(v):v}`).join(' · ')}</p>{/if}
          {#if r.bronnen?.length}
            <ul class="kaal klein bronnen">
              {#each r.bronnen as b}
                {@const x=bron(b)}
                <li>{#if x?.url}<a href={x.url} target="_blank" rel="noreferrer">{x.titel}</a>{:else}{x?.titel ?? b}{/if}
                  {#if datum(x?.gecontroleerd)}<span class="muted">gecontroleerd {x?.gecontroleerd}</span>{:else}<span class="badge laat">{x?.gecontroleerd ?? 'niet gecontroleerd'}</span>{/if}
                  {#if x?.opmerking}<div class="muted">{x.opmerking}</div>{/if}</li>
              {/each}
            </ul>
          {:else}<p class="klein err">Geen bron.</p>{/if}
        </article>
      {/each}
    </section>
  {/if}
{:else if !fout}
  <p class="muted">Laden…</p>
{/if}

<style>
  .kop{margin:0} .status{max-width:80ch;font-size:14px;background:var(--soft);border-radius:4px;padding:6px 10px}
  .klein{font-size:13px}
  .legenda{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:12px 0}
  .chip{font-size:12px;border:1px solid var(--line);border-radius:999px;padding:1px 9px;background:var(--bg);color:var(--ink);white-space:nowrap}
  button.chip{cursor:pointer} button.chip[aria-pressed=true]{outline:2px solid var(--brand);outline-offset:1px}
  .chip .rol{color:var(--muted)}
  .k0{background:#dcecf7;border-color:#9cc3e0}.k1{background:#e5f1e0;border-color:#a8cf98}.k2{background:#fbeccd;border-color:#e3c27a}
  .k3{background:#efe0f5;border-color:#c9a6d9}.k4{background:#fde2e1;border-color:#e8a5a0}.k5{background:#dff3f1;border-color:#93cfc8}
  .k6{background:#ececec;border-color:#bbb}.k7{background:#f6e6da;border-color:#d8b192}
  @media (prefers-color-scheme: dark){ .k0,.k1,.k2,.k3,.k4,.k5,.k6,.k7{color:#1b1b1b} }
  .scroll{overflow-x:auto;border:1px solid var(--line);border-radius:6px}
  .bp{display:grid;font-size:13px;min-width:min-content}
  .bp > *{padding:6px 8px;border-right:1px solid var(--line);border-bottom:1px solid var(--line)}
  .hoek,.label{position:sticky;left:0;z-index:1;background:var(--bg)}
  .label{font-weight:600;color:var(--muted);text-transform:capitalize}
  .lane{cursor:help}
  .fase{background:var(--brand);color:#fff;font-weight:600;text-transform:capitalize;text-align:center}
  .kopcel{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;background:var(--soft);border:0;border-right:1px solid var(--line);border-bottom:1px solid var(--line);cursor:pointer;font:inherit;color:inherit}
  .kopcel:focus-visible{outline:2px solid var(--brand);outline-offset:-2px}
  .gekozen{box-shadow:inset 0 0 0 2px var(--brand)} .kopcel.gekozen{background:var(--open-bg)}
  .dim{opacity:.35}
  .mist{background:repeating-linear-gradient(135deg,var(--soft),var(--soft) 6px,var(--bg) 6px,var(--bg) 12px)}
  .l0{background:color-mix(in srgb,var(--open-bg) 35%,var(--bg))}
  .oe{background:color-mix(in srgb,var(--soft) 70%,var(--bg))}
  .label.oe{color:var(--brand)}
  .laag{font-size:12px;color:var(--muted)} .label.laag{font-size:13px}
  .laag li{margin:0 0 2px}
  .lijn{padding:0;height:0;border-bottom:2px dashed var(--line)}
  .lijn.label{height:auto;padding:0 8px;font-size:11px;font-weight:400;text-transform:none;border-bottom:2px dashed var(--line)}
  .lijn.label span{position:relative;top:-1px}
  .pijn{display:block;margin-top:4px;color:var(--late-ink);font-size:12px}
  .handeling{display:block;margin:2px 0;padding:2px 6px;border-radius:3px;background:var(--bg);border:1px solid var(--line)}
  .handeling.vraag{border-style:dashed}
  .regel{display:inline-block;margin:2px 4px 2px 0;font-size:11px;padding:0 5px;border-radius:3px;background:var(--done-bg);color:var(--done-ink)}
  .regel.twijfel{background:var(--late-bg);color:var(--late-ink)}
  .mistlabel{display:inline-block;font-size:11px;font-weight:700;color:var(--late-ink)}
  .detail{margin-top:16px;border-top:1px solid var(--line)}
  .detail h3{font-size:15px;margin:16px 0 6px}
  .kolommen{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:0 32px}
  .kaal{list-style:none;padding:0;margin:0} .kaal li{margin:4px 0}
  .mistregel{background:var(--late-bg);color:var(--late-ink);padding:6px 10px;border-radius:4px}
  .badge{font-size:11px;font-weight:700;border-radius:3px;padding:1px 6px;background:var(--open-bg);color:var(--open-ink)}
  .badge.laat{background:var(--late-bg);color:var(--late-ink)} .badge.art9{background:#efe0f5;color:#5b2a72}
  .regelkaart{border:1px solid var(--line);border-radius:6px;padding:8px 12px;margin:8px 0;max-width:90ch}
  .regelkaart p{margin:4px 0}
  .bronnen li{margin:2px 0}
  table{width:auto}
</style>
