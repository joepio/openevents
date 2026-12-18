// Bezwaar, from the resident's objection to the decision letter (Awb chapters 6 and 7).
// What cannot wait for a clock (a missed deadline, the dwangsom) is in tests/modules.rs.
import {dag,expect,pdfTekst,test,voluit} from './hulp.mjs';

const AANHEF='Geachte heer Jansen,', GROET='Met vriendelijke groet,';

// ---------- what Jan and Bram do, in their words ----------

/** Jan files an objection in the portal and ends up on the page of his case. */
async function dienIn(jan,{besluit='VG-2026-118',gronden,geleden=10}={}){
  await jan.page.locator('#nav').getByRole('link',{name:/^Zaken/}).click();
  await jan.page.getByRole('link',{name:'Bezwaar maken'}).click();
  await jan.page.getByLabel(/^Besluit waartegen/).fill(besluit);
  await jan.page.getByLabel(/^Datum van het besluit/).fill(dag(-geleden));
  if(gronden) await jan.page.getByLabel(/^Waarom bent u het er niet mee eens/).fill(gronden);
  await jan.knop('Bezwaar indienen').click();
  await expect(jan.kop('Bezwaar tegen besluit '+besluit)).toBeVisible();
  return decodeURIComponent(new URL(jan.page.url()).hash.replace('#/r/',''));
}
/** Bram opens it from his work list, not by an address he happens to know. */
async function pakOp(bram,zaak){
  const rij=bram.page.locator(`tr[data-zaak="${zaak}"]`);
  await expect(rij).toContainText('Bezwaar behandelen en beslissen');
  await rij.click();
  await expect(bram.kop(/^Bezwaar /).first()).toBeVisible();
  await bram.knop('Oppakken').click();
  await expect(bram.page.locator('.behandelaar')).toHaveText('ik');
}
const status=p=>p.page.locator('h1 + p .badge, #status');
const brief=(p,titel)=>p.page.getByRole('region',{name:titel,exact:true});

/** What is next, with its form, is the first thing in "Te doen". */
async function volgende(bram,handeling){
  const taak=bram.page.getByRole('region',{name:'Te doen'});
  await expect(bram.knop(handeling,taak)).toBeVisible();
  // Not a second time among the other actions.
  await expect(bram.page.locator('details.handeling summary').getByText(handeling,{exact:true})).toHaveCount(0);
}
async function maakSjabloon(bram,soort,titel,bewerk){
  const zaak=bram.page.url();
  await bram.page.locator('#nav-sjablonen').click();
  await bram.knop(soort==='uitnodiging'?'Nieuw sjabloon':'Nieuw sjabloon: beslissing op bezwaar').click();
  await bram.page.getByLabel('Titel van het sjabloon').fill(titel);
  if(bewerk) await bewerk(bram.page.locator('.ProseMirror'));
  await bram.knop('Sjabloon opslaan').click();
  await expect(bram.page.getByText('Opgeslagen.',{exact:false})).toBeVisible();
  await bram.page.goto(zaak);
}
/** Adds a paragraph above the line with this text, where a letter would have it. */
async function typBoven(bram,tekstvak,regel,tekst){
  await tekstvak.getByText(regel).click();
  for(const toets of ['Home','Enter','ArrowUp']) await bram.page.keyboard.press(toets);
  await bram.page.keyboard.type(tekst);
}
/** Concept, read the PDF, approve, add to the case. */
async function maakDefinitief(bram,titel,{sjabloon,aanpassing}={}){
  const b=brief(bram,titel);
  if(sjabloon) await b.getByLabel('Sjabloon',{exact:true}).selectOption({label:sjabloon});
  await bram.knop('Concept maken',b).click();
  await expect(b.getByRole('status')).toContainText('Versie 1 · Concept');
  if(aanpassing){
    await typBoven(bram,b.locator('.ProseMirror'),GROET,aanpassing);
    await bram.knop('Opslaan en PDF bekijken',b).click();
    await expect(b.getByRole('status')).toContainText('Versie 2 · Concept');
  } else await bram.knop('PDF bekijken',b).click();
  // Approving is only possible after looking at this very PDF.
  await bram.knop('Deze PDF goedkeuren',b).click();
  await expect(b.getByRole('status')).toContainText('Goedgekeurd');
  await bram.knop('Definitieve PDF aan zaak koppelen',b).click();
  await expect(b.getByRole('status')).toContainText('Gekoppeld aan deze zaak');
  return b;
}
async function verstuur(bram,b){
  await bram.knop('Verzending simuleren',b).click();
  await expect(b.getByRole('status')).toContainText('Verzonden (simulatie)');
}
/** The letter as Jan finds it in the portal. */
async function leesBrief(jan,titel,nummer=0){
  const rij=jan.page.locator('li.row').filter({hasText:titel}).nth(nummer);
  const {bytes}=await jan.download(rij.getByRole('button',{name:'Downloaden'}));
  return {bytes,tekst:await pdfTekst(bytes)};
}
const naarZaak=async(p,zaak)=>{
  await p.page.goto((/mijnoverheid/.test(p.page.url())?'/mijnoverheid#/r/':'/werkplek#zaak/')+encodeURIComponent(zaak));
  await p.page.reload();
};
const ziet=(jan,onderwerp)=>expect(jan.page.locator('details.brief summary').filter({hasText:onderwerp}).first()).toBeVisible();

// ---------- the flows ----------

const BRAM='bram|rol=medewerker|team=bezwaar';
const vindt=async(api,wie,tekst)=>(await (await api(wie,'/zoeken',{tekst})).json()).results.filter(r=>r.type==='openevents.brief').map(r=>r.zaak);

test('deels gegrond: van bezwaar zonder gronden tot de beslisbrief',async({wie,omgeving,api})=>{
  const {dienst}=omgeving;
  const jan=await wie('Jan','/mijnoverheid'), bram=await wie('Bram','/werkplek');
  const hoorzitting=dag(21,10);
  let zaak, verzonden;

  await test.step('Jan maakt bezwaar en vergeet te zeggen waarom',async()=>{
    zaak=await dienIn(jan);
    await ziet(jan,'Ontvangstbevestiging van uw bezwaar');
    await jan.page.getByText('Ontvangstbevestiging van uw bezwaar').click();
    await expect(jan.page.getByText(/Uw bezwaar bevat nog geen gronden/)).toBeVisible();
    await expect(jan.page.locator('#view .badge').first()).toHaveText('onvolledig');
  });
  await test.step('Bram kan zonder gronden nog niet inhoudelijk beslissen',async()=>{
    await pakOp(bram,zaak);
    await expect(bram.page.getByRole('region',{name:'Te doen'})).toContainText('Wacht op de gronden van de indiener');
    const blok=await bram.doe('Beslissen op bezwaar',{Uitkomst:'ongegrond',Motivering:'Wij blijven bij het besluit.'});
    await expect(blok).toContainText('Zonder gronden kan het bezwaar alleen niet-ontvankelijk');
  });
  await test.step('Jan vult zijn gronden aan',async()=>{
    await jan.page.getByRole('textbox',{name:'Gronden'}).fill('De dakkapel is niet te hoog en de kleur past in de straat.');
    await jan.knop('Gronden aanvullen (herstel verzuim)').click();
    await expect(jan.page.getByText('in behandeling',{exact:true}).first()).toBeVisible();
    await expect(jan.knop('Gronden aanvullen (herstel verzuim)')).toHaveCount(0);
  });
  await test.step('Bram plant de hoorzitting',async()=>{
    await naarZaak(bram,zaak);
    await expect(status(bram)).toHaveText('in-behandeling');
    await volgende(bram,'Hoorzitting plannen');
    await bram.doe('Hoorzitting plannen',{Wanneer:hoorzitting,Waar:'Stadhuis Demodam, kamer 2.14'});
    await expect(brief(bram,'Uitnodiging hoorzitting')).toBeVisible();
    await expect(brief(bram,'Beslissing op bezwaar')).toHaveCount(0);
  });
  await test.step('Bram maakt een sjabloon voor de uitnodiging',async()=>{
    await maakSjabloon(bram,'uitnodiging','Uitnodiging bezwaar',t=>typBoven(bram,t,GROET,'Neem een geldig identiteitsbewijs mee.'));
  });
  await test.step('Bram haalt de ontvanger uit de BRP en verstuurt de uitnodiging',async()=>{
    await bram.knop('Ophalen uit de BRP').click();
    await expect(bram.page.getByRole('region',{name:'Gegevens uit de BRP'})).toContainText('J. Jansen');
    const b=await maakDefinitief(bram,'Uitnodiging hoorzitting',{sjabloon:'Uitnodiging bezwaar',aanpassing:'De lift is die dag buiten gebruik.'});
    expect(await vindt(api,BRAM,'lift buiten gebruik'),'het team vindt de definitieve versie').toEqual([zaak]);
    expect(await vindt(api,'jan|rol=inwoner','lift buiten gebruik'),'nog niet verzonden').toEqual([]);
    // Not sent yet, so Jan has nothing and cannot guess the address of the PDF either.
    expect((await (await api('jan|rol=inwoner','/werkplek/brievenlijst/'+encodeURIComponent(zaak))).json()).post).toEqual([]);
    expect((await api('jan|rol=inwoner',`/werkplek/brieven/${encodeURIComponent(zaak)}/2/pdf`)).status()).toBe(404);
    // The dispatch service is down for a moment: nothing is marked as sent, and Bram can retry.
    dienst.storing=true;
    await bram.knop('Verzending simuleren',b).click();
    await expect(b.getByRole('alert')).toBeVisible();
    await expect(b.getByRole('status')).toContainText('nog niet verzonden');
    dienst.storing=false;
    await verstuur(bram,b);
    expect(dienst.verzonden).toHaveLength(1);
    expect(dienst.verzonden[0]).toMatchObject({zaak,brief:'uitnodiging',versie:2,bestemming:'urn:demo:postvak:jan'});
    expect(await vindt(api,'jan|rol=inwoner','lift buiten gebruik'),'nu wel').toEqual([zaak]);
  });
  await test.step('Jan leest de uitnodiging',async()=>{
    await naarZaak(jan,zaak);
    const {bytes,tekst}=await leesBrief(jan,'Uitnodiging hoorzitting');
    for(const stuk of ['J. Jansen','Kerkstraat 1','1234 AB DEMODAM',AANHEF,'VG-2026-118',voluit(hoorzitting),'10:00','Stadhuis Demodam, kamer 2.14','Neem een geldig identiteitsbewijs mee.','De lift is die dag buiten gebruik.'])
      expect(tekst).toContain(stuk);
    // What Jan reads is byte for byte what was stored and sent.
    expect(dienst.opslag.get(dienst.verzonden[0].sha256).pdf.equals(bytes)).toBe(true);
    expect((await api('jan|rol=inwoner',`/werkplek/brieven/${encodeURIComponent(zaak)}/1/pdf`)).status(),'een concept is niet voor Jan').toBe(404);
    expect((await api('jan|rol=inwoner',`/werkplek/brieven/${encodeURIComponent(zaak)}/2/docx`)).status()).toBe(404);
    verzonden=bytes;
  });
  await test.step('Bram legt het horen vast en beslist per grond',async()=>{
    await naarZaak(bram,zaak);
    await volgende(bram,'Horen vastleggen');
    await bram.doe('Horen vastleggen',{Verslag:'De heer Jansen liet kleurstalen zien.'});
    await volgende(bram,'Beslissen op bezwaar');
    await bram.doe('Beslissen op bezwaar',{
      Uitkomst:'deels-gegrond', Motivering:'De hoogte is in strijd met het bestemmingsplan. De kleur past in het straatbeeld.',
      'Nieuw besluit (meteen)':'U mag de dakkapel bouwen in antraciet, tot een hoogte van 1,50 meter.',
    },{regels:[{Grond:'Hoogte van de dakkapel',Oordeel:'ongegrond'},{Grond:'Kleur van de dakkapel',Oordeel:'gegrond'}]});
    await expect(status(bram)).toHaveText('besloten');
  });
  await test.step('Bram maakt de beslisbrief met een eigen sjabloon',async()=>{
    await expect(brief(bram,'Beslissing op bezwaar')).toContainText('nog geen sjabloon voor deze brief');
    await maakSjabloon(bram,'beslissing','Beslissing deels gegrond',async t=>{
      await typBoven(bram,t,'Bent u het niet eens met deze beslissing?','Oordeel per grond: ');
      await bram.page.getByLabel('Veld invoegen').selectOption({label:'Oordeel per grond'});
      await bram.page.keyboard.press('Enter');
      await bram.page.keyboard.type('Nieuw besluit: ');
      await bram.page.getByLabel('Veld invoegen').selectOption({label:'Nieuw besluit'});
    });
    // Only the template for this letter is on offer.
    await expect(brief(bram,'Beslissing op bezwaar').getByLabel('Sjabloon',{exact:true}).locator('option')).toHaveText(['Beslissing deels gegrond']);
    await verstuur(bram,await maakDefinitief(bram,'Beslissing op bezwaar'));
  });
  await test.step('Bram vindt de zaak vanaf een ander scherm terug op de tekst van de brief',async()=>{
    const p=bram.page, zoek=p.getByLabel('Zoeken in zaken'), rijen=p.locator('tr[data-zaak]');
    await zoek.fill('geldig identiteitsbewijs');
    await expect(bram.page.locator('#status')).toBeVisible();
    await zoek.press('Enter');
    await expect(rijen).toHaveCount(1);
    await expect(rijen.locator('.vondst')).toContainText('Uitnodiging hoorzitting: ');
    await expect(rijen.locator('mark')).toHaveText(['geldig','identiteitsbewijs']);
    await zoek.fill('');
    await expect(rijen.locator('.vondst')).toHaveCount(0);
  });
  await test.step('Jan leest de beslissing en weet wat hij nog kan doen',async()=>{
    await naarZaak(jan,zaak);
    await ziet(jan,'Beslissing op uw bezwaar');
    await expect(jan.page.getByText(/beslissing op bezwaar: deels gegrond/i)).toBeVisible();
    const {tekst}=await leesBrief(jan,'Beslissing op bezwaar');
    for(const stuk of ['J. Jansen',AANHEF,'Uw bezwaar is deels gegrond.',voluit(dag(0)),'De kleur past in het straatbeeld.',
      'Hoogte van de dakkapel: ongegrond','Kleur van de dakkapel: gegrond','U mag de dakkapel bouwen in antraciet','binnen zes weken een beroepschrift'])
      expect(tekst).toContain(stuk);
    expect(tekst.indexOf('Nieuw besluit:'),'het besluit staat boven de ondertekening').toBeLessThan(tekst.indexOf(GROET));
    // The invitation is still the one that was sent.
    expect((await leesBrief(jan,'Uitnodiging hoorzitting')).bytes.equals(verzonden)).toBe(true);
    expect(dienst.verzonden.map(v=>v.brief)).toEqual(['uitnodiging','beslissing-1']);
  });
  await test.step('Bram leest alles terug in een tijdlijn, en zet er een notitie bij',async()=>{
    await naarZaak(bram,zaak);
    await bram.page.getByLabel('Interne notitie toevoegen').fill('Jan belt als de dakkapel klaar is.');
    await bram.knop('Plaatsen').click();
    const momenten=bram.page.locator('#tijdlijn li');
    const titels=momenten.locator('strong');
    await expect(titels.first()).toHaveText('Notitie');
    await expect(momenten.first()).toContainText('Jan belt als de dakkapel klaar is.');
    // Newest first: from the objection at the bottom to the note at the top.
    await expect(titels.filter({hasText:'Brief verzonden'})).toHaveCount(2);
    const volgorde=(await titels.allInnerTexts()).reverse();
    const plek=t=>{ expect(volgorde).toContain(t); return volgorde.indexOf(t); };
    const verwacht=['Bezwaar ingediend','Ontvangstbevestiging van uw bezwaar','Gronden aangevuld','Hoorzitting gepland','BRP geraadpleegd','Brief verzonden','Hoorzitting gehouden','Beslissing op bezwaar genomen','Notitie'].map(plek);
    expect(verwacht).toEqual([...verwacht].sort((a,b)=>a-b));
    // The content is in the timeline itself, and what was opened stays open.
    const bericht=momenten.filter({hasText:'Ontvangstbevestiging van uw bezwaar'});
    await bericht.getByText('Bericht lezen').click();
    await expect(bericht).toContainText('Uw bezwaar bevat nog geen gronden');
    await bram.page.getByLabel('Interne notitie toevoegen').fill('Tweede notitie.');
    await bram.knop('Plaatsen').click();
    await expect(momenten.first()).toContainText('Tweede notitie.');
    await expect(bericht.getByRole('button',{name:'Bericht lezen'})).toHaveAttribute('aria-expanded','true');
    // A note is for colleagues only.
    await naarZaak(jan,zaak);
    await ziet(jan,'Beslissing op uw bezwaar');
    await expect(jan.page.getByText('Tweede notitie.')).toHaveCount(0);
  });
});

test('ongegrond: Jan ziet af van de hoorzitting',async({wie})=>{
  const jan=await wie('Jan','/mijnoverheid'), bram=await wie('Bram','/werkplek');
  let zaak;
  await test.step('Jan maakt bezwaar en hoeft niet gehoord te worden',async()=>{
    zaak=await dienIn(jan,{gronden:'De dakkapel is niet te hoog.'});
    await jan.knop('Afzien van horen').click();
    await expect(jan.knop('Afzien van horen')).toBeVisible();
  });
  await test.step('Bram verdaagt een keer, en Jan krijgt daar bericht van',async()=>{
    await pakOp(bram,zaak);
    await bram.doe('Beslissing verdagen',{Reden:'het advies van de welstand ontbreekt nog'});
    await expect(bram.page.locator('details.handeling summary').getByText('Beslissing verdagen')).toHaveCount(0);
    await ziet(jan,'We hebben meer tijd nodig');
    // Filed within the term: six weeks to object, six to decide, six more after the delay.
    const uiterlijk=dag(-10+18*7);
    await expect(jan.page.locator('dl')).toContainText(voluit(uiterlijk));
    await expect(bram.page.getByRole('region',{name:'Te doen'})).toContainText(voluit(uiterlijk,'short'));
  });
  await test.step('Bram beslist zonder hoorzitting en zonder uitnodiging',async()=>{
    await expect(brief(bram,'Uitnodiging hoorzitting')).toHaveCount(0);
    await bram.doe('Beslissen op bezwaar',{Uitkomst:'ongegrond',Motivering:'De dakkapel is hoger dan het bestemmingsplan toestaat.'});
    await expect(status(bram)).toHaveText('besloten');
    await maakSjabloon(bram,'beslissing','Beslissing op bezwaar');
    await verstuur(bram,await maakDefinitief(bram,'Beslissing op bezwaar'));
  });
  await test.step('Jan leest dat het besluit blijft staan',async()=>{
    await naarZaak(jan,zaak);
    const {tekst}=await leesBrief(jan,'Beslissing op bezwaar');
    expect(tekst).toContain('Uw bezwaar is ongegrond.');
    expect(tekst).toContain('De dakkapel is hoger dan het bestemmingsplan toestaat.');
  });
});

test('niet-ontvankelijk: de gronden blijven uit',async({wie,api})=>{
  const jan=await wie('Jan','/mijnoverheid'), bram=await wie('Bram','/werkplek');
  const zaak=await dienIn(jan,{geleden:60});
  await test.step('Jan is te laat en krijgt de kans om dat uit te leggen',async()=>{
    await jan.page.getByText('Ontvangstbevestiging van uw bezwaar').click();
    await expect(jan.page.getByText(/Laat ons weten waarom u later bent/)).toBeVisible();
  });
  await test.step('Bram verklaart het bezwaar niet-ontvankelijk en schrijft de brief',async()=>{
    await pakOp(bram,zaak);
    await bram.doe('Beslissen op bezwaar',{Uitkomst:'niet-ontvankelijk',Motivering:'U heeft niet laten weten waarom u bezwaar maakt.'});
    await expect(status(bram)).toHaveText('besloten');
    await maakSjabloon(bram,'beslissing','Niet-ontvankelijk');
    await verstuur(bram,await maakDefinitief(bram,'Beslissing op bezwaar'));
  });
  await test.step('Jan leest het, en zijn open taak is weg',async()=>{
    await naarZaak(jan,zaak);
    expect((await leesBrief(jan,'Beslissing op bezwaar')).tekst).toContain('Uw bezwaar is niet-ontvankelijk.');
    const taken=(await (await api('jan|rol=inwoner','/query',{type:'openevents.taak'})).json()).results.filter(t=>t.zaak===zaak&&t.voor);
    expect(taken.map(t=>t.status)).toEqual(['vervallen']);
  });
});

test('vernietigd door de rechter: een tweede beslissing met een eigen brief',async({wie,omgeving})=>{
  const jan=await wie('Jan','/mijnoverheid'), bram=await wie('Bram','/werkplek');
  const zaak=await dienIn(jan,{gronden:'De buren mochten het wel.'});
  let eerste;
  await test.step('Bram beslist en verstuurt de eerste brief',async()=>{
    await pakOp(bram,zaak);
    await bram.doe('Afzien van horen');
    await expect(bram.page.locator('dl.gegevens')).toContainText('afgezien');
    await bram.doe('Beslissen op bezwaar',{Uitkomst:'ongegrond',Motivering:'De situatie van de buren is anders.'});
    await expect(status(bram)).toHaveText('besloten');
    await maakSjabloon(bram,'beslissing','Beslissing op bezwaar');
    await verstuur(bram,await maakDefinitief(bram,'Beslissing op bezwaar'));
    await naarZaak(jan,zaak);
    eerste=(await leesBrief(jan,'Beslissing op bezwaar')).bytes;
  });
  await test.step('De rechter vernietigt; Bram beslist opnieuw',async()=>{
    await bram.doe('Vernietiging door de rechter vastleggen',{'Uitspraak (kenmerk)':'DEMO 26/1234'});
    await expect(status(bram)).toHaveText('in-behandeling');
    await bram.doe('Beslissen op bezwaar',{Uitkomst:'gegrond',Motivering:'Gelijke gevallen behandelen wij gelijk.','Nieuw besluit (meteen)':'U krijgt de vergunning alsnog.'});
    await expect(status(bram)).toHaveText('besloten');
    await expect(brief(bram,'Beslissing op bezwaar')).toHaveCount(2);
  });
  await test.step('De tweede brief gaat eruit; de eerste blijft zoals hij was',async()=>{
    const open=bram.page.getByRole('region',{name:'Beslissing op bezwaar',exact:true}).filter({has:bram.knop('Concept maken')});
    await bram.knop('Concept maken',open).click();
    const b=brief(bram,'Beslissing op bezwaar').first();
    await expect(b.getByRole('status')).toContainText('Versie 1 · Concept');
    await bram.knop('PDF bekijken',b).click();
    await bram.knop('Deze PDF goedkeuren',b).click();
    await bram.knop('Definitieve PDF aan zaak koppelen',b).click();
    await verstuur(bram,b);
    expect(omgeving.dienst.verzonden.map(v=>v.brief)).toEqual(['beslissing-1','beslissing-2']);
    await naarZaak(jan,zaak);
    await expect(jan.page.getByText('(vernietigd door de rechter)')).toBeVisible();
    expect((await leesBrief(jan,'Beslissing op bezwaar',0)).bytes.equals(eerste)).toBe(true);
    const {tekst}=await leesBrief(jan,'Beslissing op bezwaar',1);
    expect(tekst).toContain('Uw bezwaar is gegrond.');
    expect(tekst).toContain('Gelijke gevallen behandelen wij gelijk.');
  });
});

test('overleden indiener: er gaat geen brief uit',async({wie,api,omgeving})=>{
  const zaak='urn:uuid:'+crypto.randomUUID();
  await test.step('Ria maakte bezwaar en is daarna overleden',async()=>{
    const r=await api('ria|rol=inwoner','/events',{specversion:'1.0',id:crypto.randomUUID(),source:'urn:e2e',type:'nl.vng.bezwaar.bezwaar.ingediend',subject:zaak,
      data:{besluit:'VG-2026-090',datumBesluit:dag(-10),gronden:'De boom moet blijven.'}});
    expect(r.ok(),await r.text()).toBe(true);
  });
  const bram=await wie('Bram','/werkplek');
  await test.step('Bram ziet het bij de BRP, en een brief op naam wordt geweigerd',async()=>{
    await pakOp(bram,zaak);
    await bram.doe('Hoorzitting plannen',{Wanneer:dag(21,14),Waar:'Stadhuis'});
    await expect(brief(bram,'Uitnodiging hoorzitting')).toBeVisible();
    await maakSjabloon(bram,'uitnodiging','Uitnodiging bezwaar');
    await bram.knop('Ophalen uit de BRP').click();
    await expect(bram.page.getByRole('region',{name:'Gegevens uit de BRP'}).getByRole('alert')).toContainText(/overleden/i);
    const b=brief(bram,'Uitnodiging hoorzitting');
    await bram.knop('Concept maken',b).click();
    await expect(b.getByRole('alert')).toContainText(/overleden/i);
    expect(omgeving.dienst.opslag.size).toBe(0);
    expect(omgeving.dienst.verzonden).toEqual([]);
  });
});

test('wie er niets mee te maken heeft, komt er niet bij',async({wie,api})=>{
  const jan=await wie('Jan','/mijnoverheid'), bram=await wie('Bram','/werkplek');
  const zaak=await dienIn(jan,{gronden:'Persoonlijke omstandigheden die niet iedereen hoeft te weten.'});
  await pakOp(bram,zaak);
  await bram.doe('Hoorzitting plannen',{Wanneer:dag(21,10),Waar:'Stadhuis'});
  const b=await maakDefinitief(bram,'Uitnodiging hoorzitting');
  await verstuur(bram,b);
  const pad=encodeURIComponent(zaak);

  await test.step('Een andere inwoner ziet de zaak en de brief niet',async()=>{
    expect((await api('els|rol=inwoner','/subjects/'+pad)).ok()).toBe(false);
    expect((await api('els|rol=inwoner','/werkplek/brievenlijst/'+pad)).ok()).toBe(false);
    expect((await api('els|rol=inwoner',`/werkplek/brieven/${pad}/1/pdf`)).ok()).toBe(false);
    expect(await vindt(api,BRAM,'hoorzitting')).toEqual([zaak]);
    for(const ander of ['els|rol=inwoner','ahmed|rol=medewerker|team=buitenruimte-noord','kim|rol=kcc'])
      expect(await vindt(api,ander,'hoorzitting'),ander).toEqual([]);
  });
  await test.step('Een collega van een ander team kan geen brief lezen of maken',async()=>{
    const ahmed='ahmed|rol=medewerker|team=buitenruimte-noord';
    expect((await api(ahmed,'/werkplek/brievenlijst/'+pad)).ok()).toBe(false);
    expect((await api(ahmed,`/werkplek/brieven/${pad}/1/pdf`)).ok()).toBe(false);
    expect((await api(ahmed,`/werkplek/brieven/${pad}?actie=maak&versie=0&hash=`,{})).ok()).toBe(false);
    expect((await api(ahmed,'/werkplek/brp/'+pad,{})).ok()).toBe(false);
  });
  await test.step('Het KCC ziet alleen de status',async()=>{
    const kim=await wie('Kim','/werkplek');
    await kim.page.goto('/werkplek#zaak/'+pad);
    await expect(kim.kop('Statusvraag')).toBeVisible();
    await expect(kim.page.locator('#status')).toHaveText('in-behandeling');
    await expect(kim.page.locator('#view')).not.toContainText('Persoonlijke omstandigheden');
  });
});

test('te laat: de beslistermijn verstrijkt, Jan stelt in gebreke en er volgt een dwangsombeschikking',async({wie,api,omgeving,request})=>{
  const jan=await wie('Jan','/mijnoverheid'), bram=await wie('Bram','/werkplek');
  const zaak=await dienIn(jan,{gronden:'De dakkapel past in de straat.'});
  await pakOp(bram,zaak);
  await test.step('De klok gaat voorbij de beslistermijn',async()=>{
    const z=await (await api(BRAM,'/subjects/'+encodeURIComponent(zaak))).json();
    const later=new Date(Date.parse(z.termijnEinde)+864e5).toISOString();
    const r=await request.fetch(`${omgeving.base}/modules/wekkers?nu=${encodeURIComponent(later)}`,{method:'POST',headers:{Authorization:'Bearer dev:urn:admin'}});
    expect((await r.json()).afgegaan).toContain(zaak+'/wekker/beslistermijn');
    await naarZaak(bram,zaak);
    await expect(status(bram)).toHaveText('termijn-verstreken');
  });
  await test.step('Jan leest dat hij in gebreke kan stellen, en doet dat',async()=>{
    await naarZaak(jan,zaak);
    await ziet(jan,'We zijn te laat met beslissen');
    await jan.knop('In gebreke stellen').click();
    await expect(jan.knop('In gebreke stellen')).toHaveCount(0);
    await jan.knop('Afzien van horen').click();
    await expect(jan.page.getByRole('listitem').filter({hasText:/Afzien van horen door/})).toBeVisible();
  });
  await test.step('Bram beslist alsnog; de module stelt de dwangsom vast',async()=>{
    await naarZaak(bram,zaak);
    await bram.doe('Beslissen op bezwaar',{Uitkomst:'ongegrond',Motivering:'Wij blijven bij het besluit.'});
    await expect(status(bram)).toHaveText('besloten');
    await expect(bram.page.locator('#tijdlijn')).toContainText(/dwangsom/i);
    await naarZaak(jan,zaak);
    // Decided within two weeks of the notice: a decision that no penalty is due (art. 4:17).
    await expect(jan.page.locator('.box').filter({hasText:/dwangsom/i}).first()).toBeVisible();
  });
});

test('het team verschuift de deadline van een taak, met een reden die blijft staan',async({wie,api})=>{
  const jan=await wie('Jan','/mijnoverheid'), bram=await wie('Bram','/werkplek');
  const zaak=await dienIn(jan,{gronden:'De dakkapel is te hoog.'});
  await pakOp(bram,zaak);
  const kaart=bram.page.locator('.kaart.taak').first();
  await kaart.getByText('Deadline verschuiven').click();
  const nieuw=dag(60).slice(0,10);
  await kaart.getByLabel('Nieuwe deadline').fill(nieuw);
  await kaart.getByLabel('Reden').fill('wacht op advies van de welstand');
  await kaart.getByRole('button',{name:'Verschuiven'}).click();
  await expect(bram.page.locator('.kaart.taak').first()).toContainText('Verschoven: wacht op advies van de welstand');
  await expect(bram.page.locator('#tijdlijn')).toContainText('Deadline verschoven');
  // Another team may not.
  const r=await api('merve|rol=medewerker|team=wmo','/events',{specversion:'1.0',id:'v1',source:'urn:e2e',type:'openevents.taak.verschoven',subject:zaak+'/taak/behandelen',data:{deadline:dag(90),verschuifreden:'zomaar'}});
  expect(r.status()).toBe(403);
});
