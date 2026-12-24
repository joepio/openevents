// One list of cases, with the open tasks in it.
import {expect,test} from './hulp.mjs';

// Each on its own spot: the module joins reports of the same thing in the same place.
let plek=0;
const meld=async(api,id,categorie,adres,fotos)=>{
  const r=await api('priya|rol=inwoner','/events',{specversion:'1.0',id,source:'urn:e2e',type:'nl.vng.openbareruimte.melding.gedaan',
    subject:'urn:e2e:'+id,data:{categorie,lon:5.12+ ++plek/100,lat:52.1,adres,omschrijving:'Voor de deur',...fotos&&{fotos}}});
  expect(r.status(),await r.text()).toBe(201);
};

test('een medewerker werkt vanuit de lijst met zaken',async({wie,api})=>{
  await meld(api,'a','losse-tegel','Demoplein 1');
  await meld(api,'b','graffiti','Demoplein 3');
  const ahmed=await wie('Ahmed','/werkplek'), p=ahmed.page;
  const bak=naam=>p.getByRole('group',{name:'Welke zaken'}).getByRole('button',{name:new RegExp('^'+naam)});
  const rijen=p.locator('tr[data-zaak]'), rij=adres=>rijen.filter({hasText:adres});

  await test.step('Zonder eigen werk begint de lijst bij het team',async()=>{
    await expect(bak('Mijn team')).toHaveAttribute('aria-pressed','true');
    await expect(bak('Mijn werk')).toContainText('0');
    await expect(rijen).toHaveCount(2);
  });
  await test.step('Oppakken: de lijst blijft staan, en de zaak staat ook bij Mijn werk',async()=>{
    await ahmed.knop('Oppakken',rij('Demoplein 1')).click();
    await expect(rij('Demoplein 1')).toContainText('ik');
    await expect(bak('Mijn team')).toHaveAttribute('aria-pressed','true');
    await expect(bak('Nog niet opgepakt')).toContainText('1');
    await bak('Mijn werk').click();
    await expect(rijen).toHaveCount(1);
  });
  await test.step('Zoeken telt mee op elke knop, en is weer te wissen',async()=>{
    await p.getByLabel('Zoeken in zaken').fill('demoplein 3');
    await expect(p.getByText('U hebt geen open taken met deze filters.')).toBeVisible();
    await expect(bak('Mijn team')).toContainText('1');
    await ahmed.knop('Filters wissen').click();
    await expect(rijen).toHaveCount(1);
  });
  await test.step('Een nieuwe melding verschijnt vanzelf, ook tijdens het zoeken',async()=>{
    await bak('Mijn team').click();
    await p.getByLabel('Zoeken in zaken').fill('demoplein');
    await meld(api,'c','graffiti','Demoplein 5');
    await expect(rijen).toHaveCount(3);
    await expect(p.getByLabel('Zoeken in zaken')).toBeFocused();
  });
  await test.step('Meerdere tegelijk; wie kiest, houdt de keuze als er iets verandert',async()=>{
    await p.getByLabel('Alles kiezen').check();
    await expect(p.locator('#bulk')).toContainText('3 gekozen');
    await meld(api,'d','graffiti','Demoplein 7');
    await expect(p.getByText('Er is iets veranderd.')).toBeVisible();
    const keuze=await p.locator('#b-h option').filter({hasText:/^Prioriteit/}).getAttribute('value');
    await p.locator('#b-h').selectOption(keuze);
    await p.locator('#b-form select[name=prioriteit]').selectOption('hoog');
    await ahmed.knop('Op alle 3 taken doen').click();
    await expect(p.locator('#b-uit li')).toHaveCount(3);
    await expect(p.locator('#b-uit .err')).toHaveCount(0);
    await ahmed.knop('Lijst vernieuwen').click();
    await expect(rijen).toHaveCount(4);
    await p.getByLabel('Prioriteit').selectOption('hoog');
    await expect(rijen).toHaveCount(3);
    await p.getByLabel('Prioriteit').selectOption('');
  });
  await test.step('Een zaak die af is, staat alleen nog bij Alle zaken',async()=>{
    await rij('Demoplein 1').getByRole('link').click();
    await ahmed.doe('Afhandelen',{Resultaat:'opgelost'});
    await expect(p.locator('#status')).toHaveText('afgehandeld');
    await p.locator('#nav-zaken').click();
    await expect(rijen).toHaveCount(3);
    await expect(rij('afgehandeld')).toHaveCount(0);
    await bak('Alle zaken').click();
    await expect(rij('afgehandeld')).toContainText('Geen open taak');
  });
});

test('het KCC ziet van een melding alleen de stand',async({wie,api})=>{
  await meld(api,'a','losse-tegel','Demoplein 1');
  const kim=await wie('Kim','/werkplek'), rijen=kim.page.locator('tr[data-zaak]');
  await expect(rijen).toHaveCount(1);
  await expect(rijen).toContainText('gemeld');
  await expect(rijen).not.toContainText(/Demoplein|deur|Oppakken|Geen open taak/);
});

test('op de zaakpagina staat alles een keer, en de handelingen zijn te doorzoeken',async({wie,api})=>{
  await meld(api,'a','losse-tegel','Demoplein 1');
  const ahmed=await wie('Ahmed','/werkplek'), p=ahmed.page;
  await p.locator('tr[data-zaak]').click();
  const doen=p.getByRole('region',{name:'Te doen'}), rest=p.getByRole('region',{name:'Handelingen'});
  await test.step('De taak heeft zijn eigen formulier, en staat niet nog eens in de gegevens',async()=>{
    await expect(ahmed.knop('Afhandelen',doen)).toBeVisible();
    await expect(doen).toContainText(/Uiterlijk .* nog \d+ dagen/);
    await expect(p.locator('dl.gegevens')).not.toContainText(/Streefdatum|Nummer|Prioriteit/);
    await expect(rest.getByText('Afhandelen',{exact:true})).toHaveCount(0);
  });
  await test.step('Zoeken, openen, en de pagina ververst zonder dat dit dichtklapt',async()=>{
    await p.getByLabel('Zoeken in handelingen').fill('PLAN');
    await expect(rest.locator('summary:visible')).toHaveText(['Inplannen']);
    await rest.locator('summary:visible').click();
    await ahmed.knop('Data',p.locator('#tijdlijn')).last().click();
    await expect(p.locator('#tijdlijn pre.ruw').last()).toContainText('"nl.vng.openbareruimte.melding.gedaan"');
    const r=await api('joost|rol=medewerker|team=buitenruimte-noord','/events',{specversion:'1.0',id:'n1',source:'urn:e2e',type:'openevents.notitie.geplaatst',
      subject:'urn:e2e:a/notitie/1',data:{zaak:'urn:e2e:a',tekst:'Morgen kijken.'}});
    expect(r.status()).toBe(201);
    await expect(p.locator('#tijdlijn')).toContainText('Morgen kijken.');
    await expect(p.getByLabel('Zoeken in handelingen')).toHaveValue('PLAN');
    await expect(rest.locator('details[open]')).toHaveAttribute('aria-label','Inplannen');
    await expect(p.locator('#tijdlijn pre.ruw').last()).toContainText('"nl.vng.openbareruimte.melding.gedaan"');
  });
});

test('zoeken vindt ook wat in een notitie of bericht bij de zaak staat',async({wie,api})=>{
  await meld(api,'a','losse-tegel','Demoplein 1');
  await meld(api,'b','graffiti','Demoplein 3');
  const r=await api('ahmed|rol=medewerker|team=buitenruimte','/events',{specversion:'1.0',id:'n1',source:'urn:e2e',type:'openevents.notitie.geplaatst',
    subject:'urn:e2e:b/notitie/1',data:{zaak:'urn:e2e:b',tekst:'De eigenaar van het café belde over <b>steigerhout</b>.'}});
  expect(r.status(),await r.text()).toBe(201);
  const ahmed=await wie('Ahmed','/werkplek'), p=ahmed.page, rijen=p.locator('tr[data-zaak]');
  await expect(rijen).toHaveCount(2);
  await p.getByLabel('Zoeken in zaken').fill('steiger CAFE');
  await expect(rijen).toHaveCount(1);
  await expect(rijen.locator('.vondst')).toHaveText('Notitie: De eigenaar van het café belde over <b>steigerhout</b>.');
  await expect(rijen.locator('mark')).toHaveText(['café','steigerhout']);
  await expect(p.getByLabel('Zoeken in zaken')).toBeFocused();
  // The message to the reporter belongs to both cases.
  await p.getByLabel('Zoeken in zaken').fill('melding ontvangen');
  await expect(rijen).toHaveCount(2);
  await expect(rijen.locator('.vondst').first()).toContainText('Bericht:');
  await p.getByLabel('Zoeken in zaken').fill('steigerhout');
  await expect(rijen).toHaveCount(1);
  // The resident cannot read the note, so cannot find it either.
  const z=await api('priya|rol=inwoner','/zoeken',{tekst:'steigerhout'});
  expect((await z.json()).results).toEqual([]);
  await rijen.getByRole('link').click();
  await expect(p.locator('#tijdlijn')).toContainText('steigerhout');
});

test('het KCC vindt een melding niet op wat erin staat',async({wie,api})=>{
  await meld(api,'a','losse-tegel','Demoplein 1');
  const kim=await wie('Kim','/werkplek'), p=kim.page;
  await expect(p.locator('tr[data-zaak]')).toHaveCount(1);
  const klaar=p.waitForResponse(r=>r.url().endsWith('/zoeken'));
  await p.getByLabel('Zoeken in zaken').fill('tegel deur');
  await (await klaar).finished();
  // The list follows the answer; without a pause the test would look before it does.
  await p.waitForTimeout(500);
  await expect(p.locator('tr[data-zaak]')).toHaveCount(0);
});

test('gegevens aanpassen kan op de zaak zelf, voor wie dat mag',async({wie,api})=>{
  const r=await api('jan|rol=inwoner','/events',{specversion:'1.0',id:'w1',source:'urn:e2e',type:'nl.vng.wmo.melding.gedaan',subject:'urn:e2e:wmo',
    data:{hulpvraag:'Ik kan het huishouden niet meer aan.',leefgebieden:['huishouden'],woonsituatie:'alleen',voorWie:'mezelf',contact:{emailadres:'inwoner@example.nl',telefoonnummer:'0612345678'}}});
  expect(r.status(),await r.text()).toBe(201);
  const merve=await wie('Merve','/werkplek'), p=merve.page, gegevens=p.locator('dl.gegevens'), eerste=p.locator('#tijdlijn li').first();
  await p.locator('tr[data-zaak]').getByRole('link').click();
  await test.step('Wat de inwoner invulde, staat er een keer',async()=>{
    await expect(gegevens).toContainText('inwoner@example.nl');
    await expect(gegevens.getByText('Ik kan het huishouden niet meer aan.')).toHaveCount(1);
  });
  const form=p.getByRole('form',{name:'Gegevens aanpassen'});
  await test.step('Het formulier is gevuld, en annuleren verandert niets',async()=>{
    await merve.knop('Aanpassen').click();
    await expect(form.getByLabel('E-mailadres').first()).toHaveValue('inwoner@example.nl');
    await expect(form.getByLabel('huishouden',{exact:true})).toBeChecked();
    await form.getByLabel('Hulpvraag').fill('Iets anders');
    await merve.knop('Annuleren',form).click();
    await expect(gegevens).toContainText('Ik kan het huishouden niet meer aan.');
    await expect(form).toHaveCount(0);
  });
  await test.step('Alleen wat verandert gaat mee, met oud en nieuw in de tijdlijn',async()=>{
    await merve.knop('Aanpassen').click();
    await form.getByLabel('E-mailadres').first().fill('nieuw@example.nl');
    await form.getByLabel('Telefoonnummer').first().fill('');
    await form.getByLabel('vervoer',{exact:true}).check();
    await merve.knop('Opslaan',form).click();
    await expect(gegevens).toContainText('nieuw@example.nl');
    await expect(gegevens).not.toContainText('0612345678');
    await expect(eerste).toContainText('Gegevens aangepast');
    await expect(eerste.locator('del')).toHaveText(['inwoner@example.nl','0612345678','huishouden']);
    await expect(eerste.locator('ins')).toHaveText(['nieuw@example.nl','huishouden, vervoer']);
    await expect(eerste).not.toContainText('Ik kan het huishouden');
  });
  await test.step('Een fout blijft staan, met wat er is ingevuld',async()=>{
    await merve.knop('Aanpassen').click();
    await form.getByLabel('E-mailadres').first().fill('geen adres');
    await merve.knop('Opslaan',form).click();
    await expect(form.locator('.err')).not.toBeEmpty();
    await expect(form.getByLabel('E-mailadres').first()).toHaveValue('geen adres');
    await merve.knop('Annuleren',form).click();
  });
  await test.step('Het bericht staat open; de knoppen blijven op hun plek; er is een paneel open',async()=>{
    const bericht=p.locator('#tijdlijn li').filter({hasText:'We hebben uw hulpvraag ontvangen'});
    const lezen=merve.knop('Bericht lezen',bericht), data=merve.knop('Data',bericht);
    await expect(lezen).toHaveAttribute('aria-expanded','true');
    await expect(bericht.locator('.paneel')).toHaveCount(1);
    // Within the message: a click may scroll the page, depending on the height of the fonts.
    const plek=()=>bericht.evaluate(li=>{
      const knop=[...li.querySelectorAll('button')].find(b=>b.textContent.trim()==='Data').getBoundingClientRect(), vak=li.getBoundingClientRect();
      return [knop.x-vak.x,knop.y-vak.y];
    });
    const eerst=await plek();
    await lezen.click();
    await expect(bericht.locator('.paneel')).toHaveCount(0);
    expect(await plek()).toEqual(eerst);
    await data.click();
    await expect(bericht.locator('.paneel')).toHaveCount(1);
    await expect(bericht.locator('pre.ruw')).toContainText('openevents.bericht');
    await data.click();
    await expect(bericht.locator('.paneel')).toHaveCount(0);
  });
});

test('een verbeterd adres staat ook in de taak, als een moment',async({wie,api})=>{
  await meld(api,'a','losse-tegel','Demoplien 1');
  const ahmed=await wie('Ahmed','/werkplek'), p=ahmed.page, momenten=p.locator('#tijdlijn li');
  await p.locator('tr[data-zaak]').getByRole('link').click();
  await expect(momenten).toHaveCount(2);
  await ahmed.knop('Aanpassen').click();
  await p.getByLabel('Adres of plek').fill('Demoplein 1');
  await ahmed.knop('Opslaan').click();
  await expect(p.getByRole('region',{name:'Te doen'})).toContainText('losse tegel, Demoplein 1');
  await expect(momenten).toHaveCount(3);
  await ahmed.knop('Data',momenten.first()).click();
  await expect(momenten.first().locator('pre.ruw')).toContainText('openevents.taak.gewijzigd');
});

test('wie een zaak alleen mag lezen, kan de gegevens niet aanpassen',async({wie,api})=>{
  await meld(api,'a','losse-tegel','Demoplein 1');
  const bram=await wie('Bram','/werkplek');
  await bram.page.goto('/werkplek#zaak/urn%3Ae2e%3Aa');
  await expect(bram.page.locator('dl.gegevens')).toContainText('Demoplein 1');
  await expect(bram.knop('Aanpassen')).toHaveCount(0);
});

test('documenten bij een zaak: toevoegen, terugvinden en verwijderen',async({wie,api,omgeving})=>{
  await meld(api,'a','losse-tegel','Demoplein 1');
  const ahmed=await wie('Ahmed','/werkplek'), p=ahmed.page, docs=p.getByRole('region',{name:'Documenten'});
  await p.locator('tr[data-zaak]').getByRole('link').click();
  await test.step('Een PDF en een foto gaan erbij, ook in de Documenten API',async()=>{
    await p.locator('#document-bestand').setInputFiles([
      {name:'offerte stratenmaker.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 offerte')},
      {name:'tegel.png',mimeType:'image/png',buffer:Buffer.from('89504e470d0a1a0a','hex')}]);
    await expect(docs.getByRole('listitem')).toHaveCount(2);
    await expect(docs).toContainText('offerte stratenmaker');
    await expect(docs.getByRole('listitem').filter({hasText:'offerte'})).toContainText('PDF');
    await expect(docs.getByRole('listitem').filter({hasText:'offerte'})).toContainText('in de Documenten API');
    expect([...omgeving.dienst.opslag.values()].map(d=>d.bestandsnaam)).toEqual(expect.arrayContaining(['offerte stratenmaker.pdf','tegel.png']));
    // The link gives a short url only to who may read the document; that url has the bytes.
    const href=await docs.getByRole('link',{name:'offerte stratenmaker'}).getAttribute('href');
    expect(href).toMatch(/^\/bestanden\/[0-9a-f-]{36}$/);
    expect((await p.request.get(href)).status()).toBe(401);
    const b=await (await api('joost|rol=medewerker|team=buitenruimte','/'+href.slice(1))).json();
    expect(b.status).toBe('beschikbaar');
    const bytes=await (await p.request.get(new URL(b.downloadUrl,omgeving.base).href)).body();
    expect(bytes.toString()).toBe('%PDF-1.4 offerte');
    // A photo opens in a new tab (a PDF would be a download in this browser).
    const [venster]=await Promise.all([p.waitForEvent('popup'),docs.getByRole('link',{name:'tegel'}).click()]);
    await expect.poll(()=>venster.url()).toContain(process.env.E2E_S3?'X-Amz-Signature':'handtekening=');
    await venster.close();
    await expect(p.locator('#tijdlijn li').filter({hasText:'Document toegevoegd'})).toHaveCount(2);
  });
  await test.step('Een soort bestand dat niet kan, geeft een fout en verder niets',async()=>{
    await p.locator('#document-bestand').setInputFiles({name:'script.exe',mimeType:'application/x-msdownload',buffer:Buffer.from('MZ')});
    await expect(p.locator('#document .err')).toContainText('script.exe');
    await expect(docs.getByRole('listitem')).toHaveCount(2);
  });
  await test.step('Zoeken vindt de zaak op de titel van een document',async()=>{
    await p.getByLabel('Zoeken in zaken').fill('stratenmaker');
    await p.getByLabel('Zoeken in zaken').press('Enter');
    await expect(p.locator('tr[data-zaak] .vondst')).toContainText('offerte stratenmaker');
    await p.locator('tr[data-zaak]').getByRole('link').click();
  });
  await test.step('Wie het toevoegde, kan het weer weghalen; de tijdlijn houdt het bij',async()=>{
    p.once('dialog',d=>d.accept());
    await ahmed.knop('tegel verwijderen',docs).click();
    await expect(docs.getByRole('listitem')).toHaveCount(1);
    await expect(p.locator('#tijdlijn li').first()).toContainText('Document verwijderd');
  });
  await test.step('Een inwoner ziet de documenten niet, en kan ze niet toevoegen',async()=>{
    const z=await api('priya|rol=inwoner','/query',{type:'openevents.document'});
    expect((await z.json()).results??[]).toEqual([]);
    // The melder may read the case, but not its internal documents.
    const href=await docs.getByRole('link').first().getAttribute('href');
    expect((await api('priya|rol=inwoner','/'+href.slice(1))).status()).toBe(404);
  });
});

test('een foto bij een melding opent alleen voor wie de zaak mag lezen',async({wie,api,omgeving,request})=>{
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAAAAACPAi4CAAAAKUlEQVR42u3MQREAAAwCIKMb3RD77SAA6VEEAoFAIBAIBAKBQCAQfA8G320AeXC6efoAAAAASUVORK5CYII=','base64');
  const plaats=async(type,data)=>{
    const r=await request.fetch(omgeving.base+'/bijlagen',{method:'POST',data,headers:{'content-type':type,Authorization:'Bearer dev:https://id.example.nl/priya|rol=inwoner'}});
    expect(r.status(),await r.text()).toBe(201);
    return (await r.json()).url;
  };
  const foto=await plaats('image/png',png), pdf=await plaats('application/pdf',Buffer.from('%PDF-1.4 schets'));
  if(process.env.E2E_S3) expect([...omgeving.dienst.objecten.keys()]).toContain(foto.slice(1));
  await meld(api,'a','losse-tegel','Demoplein 1',[foto,pdf]);
  // The link alone, or being someone else, is not enough.
  expect((await request.get(omgeving.base+foto)).status()).toBe(401);
  expect((await api('jan|rol=inwoner',foto)).status()).toBe(404);
  const terug=await api('priya|rol=inwoner',foto);
  expect(Buffer.from(await terug.body()).equals(png)).toBe(true);

  const ahmed=await wie('Ahmed','/werkplek'), p=ahmed.page;
  await p.locator('tr[data-zaak]').getByRole('link').click();
  const beeld=p.locator('img.foto').first();
  await expect(beeld).toBeVisible();
  await expect.poll(()=>beeld.evaluate(i=>i.naturalWidth)).toBe(64);
  await expect(p.getByRole('link',{name:'Bijlage openen'}).filter({hasText:'Bijlage openen'}).first(),'the pdf').toBeVisible();
  const [venster]=await Promise.all([p.waitForEvent('popup'),beeld.click()]);
  await expect.poll(()=>venster.url()).toContain(process.env.E2E_S3?'X-Amz-Signature':'handtekening=');
  await venster.close();
});
