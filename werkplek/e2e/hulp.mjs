// What every domain needs: people with their own browser, forms, and reading a PDF.
import {readFileSync} from 'node:fs';
import {test as basis,expect} from 'playwright/test';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {start,wortel} from './omgeving.mjs';

export {expect};
const BSNS=Object.values(JSON.parse(readFileSync(wortel+'/examples/purposes/brp/identiteiten.json','utf8')));

/** Someone at a screen. Names and labels are what the person reads, never an id. */
class Persoon {
  constructor(page,naam){ this.page=page; this.naam=naam; }
  knop(naam,binnen=this.page){ return binnen.getByRole('button',{name:naam,exact:true}); }
  kop(naam){ return this.page.getByRole('heading',{name:naam}); }
  /** Opens a form in the list of actions, fills it in by label, and sends it. */
  async doe(handeling,velden={},{knop=handeling,regels}={}){
    const blok=this.page.locator('details.handeling').filter({has:this.page.locator('summary').getByText(handeling,{exact:true})});
    if(!(await blok.evaluate(d=>d.open))) await blok.locator('summary').click();
    await vul(blok,velden);
    for(const [i,regel] of (regels||[]).entries()){
      if(i) await this.knop('Regel toevoegen',blok).click();
      await vul(blok.locator('fieldset.rij').nth(i),regel);
    }
    await this.knop(knop,blok).click();
    return blok;
  }
  /** Clicks and returns the text of the PDF that comes down. */
  async download(knop){
    const [d]=await Promise.all([this.page.waitForEvent('download'),knop.click()]);
    return {naam:d.suggestedFilename(),bytes:readFileSync(await d.path())};
  }
}

export async function vul(blok,velden){
  for(const [label,waarde] of Object.entries(velden)){
    const veld=blok.getByLabel(label).first();
    const soort=await veld.evaluate(e=>e.tagName+' '+e.type);
    if(soort.startsWith('SELECT')) await veld.selectOption(waarde);
    else if(soort.endsWith('checkbox')) await veld.setChecked(waarde);
    else await veld.fill(waarde);
  }
}

/** The text a reader sees, with every run of white space as one space. */
export async function pdfTekst(bytes){
  const pdf=await getDocument({data:new Uint8Array(bytes),verbosity:0}).promise;
  let uit='';
  for(let n=1;n<=pdf.numPages;n++) uit+=(await (await pdf.getPage(n)).getTextContent()).items.map(i=>i.str+(i.hasEOL?' ':'')).join('')+' ';
  return uit.replace(/\s+/g,' ').trim();
}

const twee=n=>String(n).padStart(2,'0');
/** A day from now, as a date field (and with a time, a date and time field) wants it. */
export function dag(over,uur){
  const d=new Date(Date.now()+over*86_400_000);
  const datum=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam'}).format(d);
  return uur===undefined ? datum : `${datum}T${twee(uur)}:00`;
}
export const voluit=(datum,month='long')=>new Date(datum.slice(0,10)+'T12:00:00Z').toLocaleDateString('nl-NL',{day:'numeric',month,year:'numeric'});

export const test=basis.extend({
  omgeving:async({},use,info)=>{
    const o=await start();
    await use(o);
    if(info.status!==info.expectedStatus) await info.attach('logboek',{body:o.log(),contentType:'text/plain'});
    await o.stop();
  },
  /**
   * `await wie('Bram','/werkplek')` gives that person an own browser there. After each test: no script errors and no BSN
   * in anything a browser received.
   */
  wie:async({browser,omgeving},use,info)=>{
    const mensen=[], fouten=[], lekken=[];
    await use(async(naam,pad)=>{
      const context=await browser.newContext({baseURL:omgeving.base,locale:'nl-NL',timezoneId:'Europe/Amsterdam',viewport:{width:1376,height:1050}});
      const page=await context.newPage();
      page.setDefaultTimeout(10_000);
      page.on('pageerror',e=>fouten.push(`${naam}: ${e.message}`));
      page.on('response',async r=>{
        if(!/json/.test(r.headers()['content-type']||'')) return;
        const tekst=await r.text().catch(()=>'');
        if(BSNS.some(b=>tekst.includes(b))) lekken.push(`${naam}: ${r.url()}`);
      });
      await page.goto(pad);
      const keuze=page.locator(pad==='/werkplek'?'#wie':'#who');
      const id=await keuze.locator('option').filter({hasText:new RegExp(`^${naam} `)}).getAttribute('value');
      await keuze.selectOption(id);
      await page.waitForFunction(id=>(S.me?.id||S.me)===id,id);
      const p=new Persoon(page,naam);
      mensen.push(p);
      return p;
    });
    if(info.status!==info.expectedStatus)
      for(const p of mensen) await info.attach('scherm van '+p.naam,{body:await p.page.screenshot({fullPage:true}),contentType:'image/png'});
    await Promise.all(mensen.map(p=>p.page.context().close()));
    expect(fouten,'fouten in de browser').toEqual([]);
    expect(lekken,'BSN in de browser').toEqual([]);
  },
  /** The API with someone's rights, for what a screen should refuse or cannot show. */
  api:async({omgeving,request},use)=>{
    await use((token,pad,data)=>request.fetch(omgeving.base+pad,{method:data?'POST':'GET',data,headers:{Authorization:'Bearer dev:https://id.example.nl/'+token}}));
  },
});
