import type {JSONContent} from '@tiptap/core';
export type VeldInfo = {naam:string; label:string; soort:'tekst'|'regels'|'datum'|'vandaag'|'datumtijd'; pad:string; voorbeeld:string; brief?:string|null};

export type Vorm = {kleur:'hoofd'|'accent'|'wit'} & ({vorm:'cirkel';x:number;y:number;r:number} | {vorm:'vlak';punten:[number,number][]});
/** A house style is data, so the screen, the PDF and the DOCX all draw the same one. */
export type Huisstijl = {id:string; titel:string; gemeente:string; hoofd:string; accent:string;
  lettertype:'sans'|'serif'|'smal'; kop:'geen'|'balk'|'links'|'midden'|'rechts'; contact:string; logo:Vorm[]};

/** How a value looks in the editor. The renderer writes the same form in the letter. */
export function toon(v:VeldInfo, ruw:unknown){
  if(typeof ruw!=='string' || !ruw) return undefined;
  if(v.soort==='tekst'||v.soort==='regels') return ruw;
  // A calendar date such as a deadline keeps the date it was stored with (see the renderer).
  if(v.soort==='datum') return new Date(ruw.slice(0,10)).toLocaleDateString('nl-NL',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'});
  const tijd=new Date(ruw), zone={timeZone:'Europe/Amsterdam'} as const;
  const dag=tijd.toLocaleDateString('nl-NL',{...zone,day:'numeric',month:'long',year:'numeric'});
  return v.soort==='vandaag' ? dag : dag+' om '+tijd.toLocaleTimeString('nl-NL',{...zone,hour:'2-digit',minute:'2-digit'})+' uur';
}
/** Follow a JSON pointer such as /horen/datum. */
export function uitZaak(v:VeldInfo, zaak:unknown, stijl?:Huisstijl, ontvanger?:unknown){
  if(v.naam==='gemeente') return stijl?.gemeente;
  if(v.naam==='vandaag') return new Date().toISOString();
  // Values from the BRP show once they were fetched; until then the editor shows the label.
  const bron=v.naam.startsWith('ontvanger.')?ontvanger:zaak;
  const w=v.pad.split('/').slice(1).reduce<unknown>((o,k)=>(o as Record<string,unknown>|undefined)?.[k], bron);
  return Array.isArray(w) ? w.join(', ') : typeof w==='number' ? String(w) : w;
}
// Text that was not saved yet, so leaving a page and coming back does not lose it.
// Memory only: letters hold personal data and do not belong in browser storage.
export const onbewaard = new Map<string,JSONContent>();

/** House styles chosen for a letter but not saved yet, kept next to the unsaved text. */
export const onbewaardeStijl=new Map<string,string>();
/** The last chosen house style, so it carries over from a template to a letter. */
export function bewaardeStijl(id?:string){
  try{ if(id) localStorage.setItem('werkplek-huisstijl',id); return localStorage.getItem('werkplek-huisstijl')||''; }
  catch{ return id||''; }
}
