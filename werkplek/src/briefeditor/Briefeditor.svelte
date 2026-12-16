<!--
  A letter editor that knows nothing about cases, templates or OpenEvents.
  In: a document tree and the fields one may insert. Out: the changed tree.
  The set of styles is exactly what the renderer can write to PDF and DOCX.
-->
<script lang="ts">
  import {onMount} from 'svelte';
  import Logo from './Logo.svelte';
  import type {Huisstijl} from './velden';
  import {Editor, type JSONContent} from '@tiptap/core';
  import StarterKit from '@tiptap/starter-kit';
  import {VeldNode} from './veld';
  type Veld = {naam:string; label:string; waarde?:string};
  let {inhoud, velden=[], label, huisstijl, onwijzig}:
    {inhoud:JSONContent; velden?:Veld[]; label:string; huisstijl?:Huisstijl; onwijzig:(inhoud:JSONContent)=>void} = $props();
  let plek:HTMLDivElement;
  let editor = $state.raw<Editor>();
  let tik = $state(0);
  function toon(naam:string){
    const v=velden.find(v=>v.naam===naam);
    return v ? v.waarde || v.label : 'Onbekend veld';
  }
  $effect(()=>{
    void velden;
    for(const el of plek.querySelectorAll<HTMLElement>('[data-veld]')) el.textContent=toon(el.dataset.veld||'');
  });
  const kop=$derived(huisstijl?.kop||'geen');
  const letters={sans:'"DejaVu Sans",Verdana,sans-serif',serif:'"DejaVu Serif",Georgia,serif',smal:'"DejaVu Sans Condensed","Arial Narrow",Arial,sans-serif'};
  onMount(()=>{
    const e = new Editor({
      element:plek, content:inhoud,
      extensions:[
        StarterKit.configure({heading:{levels:[1,2,3]}, blockquote:false, code:false, codeBlock:false,
          horizontalRule:false, link:false, strike:false, trailingNode:false}),
        VeldNode.configure({toon})
      ],
      editorProps:{attributes:{role:'textbox','aria-multiline':'true','aria-label':label,lang:'nl',spellcheck:'true'}},
      onTransaction:()=>{tik++},
      onUpdate:({editor})=>onwijzig(editor.getJSON())
    });
    editor=e;
    return ()=>e.destroy();
  });
  // Reading tik makes the toolbar follow the cursor; the editor itself is not reactive.
  const nu=()=>{void tik; return editor};
  const is=(naam:string,attrs?:Record<string,unknown>)=>!!nu()?.isActive(naam,attrs);
  const stijl=$derived([1,2,3].find(level=>is('heading',{level}))||0);
  const doe=(f:(c:ReturnType<Editor['chain']>)=>ReturnType<Editor['chain']>)=>()=>{ if(editor) f(editor.chain().focus()).run(); };
  const knoppen=$derived([
    {tekst:'B', naam:'Vet', aan:is('bold'), css:'font-weight:700', klik:doe(c=>c.toggleBold())},
    {tekst:'I', naam:'Cursief', aan:is('italic'), css:'font-style:italic', klik:doe(c=>c.toggleItalic())},
    {tekst:'U', naam:'Onderstrepen', aan:is('underline'), css:'text-decoration:underline', klik:doe(c=>c.toggleUnderline())},
    {tekst:'• Lijst', naam:'Opsomming', aan:is('bulletList'), css:'', klik:doe(c=>c.toggleBulletList())},
    {tekst:'1. Lijst', naam:'Genummerde lijst', aan:is('orderedList'), css:'', klik:doe(c=>c.toggleOrderedList())}
  ]);
  function kiesStijl(e:Event){
    const level=+(e.currentTarget as HTMLSelectElement).value;
    doe(c=>level ? c.setHeading({level:level as 1|2|3}) : c.setParagraph())();
  }
  function voegIn(e:Event){
    const el=e.currentTarget as HTMLSelectElement, naam=el.value;
    el.value='';
    if(naam) doe(c=>c.insertContent({type:'veld',attrs:{naam}}))();
  }
</script>

<div class="editor">
  <div class="balk" role="toolbar" aria-label="Opmaak">
    <select aria-label="Stijl" value={String(stijl)} onchange={kiesStijl}>
      <option value="0">Gewone tekst</option><option value="1">Titel</option><option value="2">Kop</option><option value="3">Tussenkop</option>
    </select>
    {#each knoppen as k (k.naam)}
      <button type="button" aria-label={k.naam} title={k.naam} aria-pressed={k.aan} style={k.css}
        onmousedown={e=>e.preventDefault()} onclick={k.klik}>{k.tekst}</button>
    {/each}
    <button type="button" aria-label="Ongedaan maken" title="Ongedaan maken" disabled={!nu()?.can().undo()} onclick={doe(c=>c.undo())}>↶</button>
    <button type="button" aria-label="Opnieuw" title="Opnieuw" disabled={!nu()?.can().redo()} onclick={doe(c=>c.redo())}>↷</button>
    {#if velden.length}
      <select class="invoegen" aria-label="Veld invoegen" onchange={voegIn}>
        <option value="">Veld invoegen…</option>
        {#each velden as v (v.naam)}<option value={v.naam}>{v.label}</option>{/each}
      </select>
    {/if}
  </div>
  <div class="papier">
    <div class="vel kop-{kop}" style:--hoofd={huisstijl?.hoofd||'#154273'} style:--accent={huisstijl?.accent||'#01689b'} style:--letter={letters[huisstijl?.lettertype||'sans']}>
      {#if huisstijl && kop!=='geen'}
        <div class="briefhoofd" role="group" aria-label="Briefhoofd"><Logo {huisstijl}/><strong>{huisstijl.gemeente}</strong></div>
      {/if}
      <div bind:this={plek}></div>
      {#if huisstijl && kop!=='geen'}<footer>{huisstijl.contact}</footer>{/if}
    </div>
  </div>
</div>

<style>
  .editor{border:1px solid #bacbd8;border-radius:6px;margin:1rem 0;background:#e9eef3;color:#1a2734}
  .balk{position:sticky;top:0;z-index:1;display:flex;flex-wrap:wrap;gap:.25rem;padding:.5rem;background:#fff;border-bottom:1px solid #bacbd8;border-radius:6px 6px 0 0}
  .balk button,.balk select{font:inherit;color:inherit;background:#fff;border:1px solid #bacbd8;border-radius:4px;padding:.3rem .65rem;min-height:2.2rem;cursor:pointer}
  .balk button[aria-pressed=true]{background:#154273;color:#fff;border-color:#154273}
  .balk button:disabled{opacity:.4;cursor:default}
  .balk :focus-visible{outline:3px solid #93b7d6;outline-offset:1px}
  .invoegen{margin-left:auto}
  .papier{padding:1.25rem}
  .vel{--rand:clamp(1.25rem,6vw,25mm);box-sizing:border-box;max-width:210mm;margin:0 auto;background:#fff;box-shadow:0 1px 4px #0003;font:11pt/1.5 var(--letter)}
  .vel:focus-within{box-shadow:0 0 0 2px #154273}
  .papier :global(.ProseMirror){min-height:55vh;padding:var(--rand);outline:none;white-space:pre-wrap;overflow-wrap:anywhere}
  .vel:not(.kop-geen) :global(.ProseMirror){padding-block:1.75rem}
  .briefhoofd{display:flex;align-items:center;gap:1rem;padding:2rem var(--rand) .25rem;color:var(--hoofd);font-size:17pt;line-height:1.2}
  .kop-rechts .briefhoofd{flex-direction:row-reverse}
  .kop-midden .briefhoofd{flex-direction:column;gap:.4rem}
  .kop-balk .briefhoofd{padding-block:1.25rem;background:var(--hoofd);color:#fff;border-bottom:5px solid var(--accent)}
  footer{margin:0 var(--rand);padding:.6rem 0 1.5rem;border-top:1px solid var(--accent);color:var(--hoofd);font-size:8pt}
  .papier :global(p){margin:0 0 .35rem;min-height:1.5em}
  .papier :global(h1),.papier :global(h2),.papier :global(h3){color:var(--hoofd);margin:.5rem 0 .35rem;line-height:1.35}
  .papier :global(h1){font-size:17pt;font-weight:400}
  .papier :global(h2){font-size:14pt}
  .papier :global(h3){font-size:12pt}
  .papier :global(ul),.papier :global(ol){margin:0 0 .35rem;padding-left:1.6rem}
  .papier :global(.veld-chip){background:#dcecf7;color:#0b4a73;border-radius:3px;padding:.05em .3em;box-decoration-break:clone;-webkit-box-decoration-break:clone}
  .papier :global(.veld-chip.ProseMirror-selectednode){outline:2px solid #154273}
</style>
