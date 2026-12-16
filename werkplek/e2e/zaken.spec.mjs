// One list of cases, with the open tasks in it.
import {expect,test} from './hulp.mjs';

// Each on its own spot: the module joins reports of the same thing in the same place.
let plek=0;
const meld=async(api,id,categorie,adres)=>{
  const r=await api('priya|rol=inwoner','/events',{specversion:'1.0',id,source:'urn:e2e',type:'nl.vng.openbareruimte.melding.gedaan',
    subject:'urn:e2e:'+id,data:{categorie,lon:5.12+ ++plek/100,lat:52.1,adres,omschrijving:'Voor de deur'}});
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
    await p.locator('#tijdlijn details.data summary').last().click();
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

test('het KCC vindt een melding niet op wat in de taak staat',async({wie,api})=>{
  await meld(api,'a','losse-tegel','Demoplein 1');
  const kim=await wie('Kim','/werkplek'), p=kim.page;
  await expect(p.locator('tr[data-zaak]')).toHaveCount(1);
  const klaar=p.waitForResponse(r=>r.url().endsWith('/zoeken'));
  await p.getByLabel('Zoeken in zaken').fill('tegel deur');
  await klaar;
  await expect(p.locator('tr[data-zaak]')).toHaveCount(0);
});
