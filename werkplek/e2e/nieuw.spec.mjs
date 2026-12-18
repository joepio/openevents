// Starting something new in the werkplek: search, an own page per form, and only what you may.
import {expect,test} from './hulp.mjs';

test('het KCC zoekt het formulier voor een melding en start de zaak',async({wie})=>{
  const kim=await wie('Kim','/werkplek');
  const rijen=kim.page.locator('ul.starten li');
  await test.step('Vanuit Zaken naar de lijst, en zoeken',async()=>{
    await kim.page.locator('#nav-zaken').click();
    await kim.page.getByRole('link',{name:'Nieuwe zaak'}).click();
    await expect(rijen.first()).toBeVisible();
    await expect(rijen.filter({hasText:'Bezwaar indienen'})).toHaveCount(0);
    await kim.page.getByLabel('Wat wilt u starten?').fill('bestaat niet');
    await expect(kim.page.getByText('Niets gevonden.',{exact:false})).toBeVisible();
    // Words in any order, from the title and the domain.
    await kim.page.getByLabel('Wat wilt u starten?').fill('ruimte MELDING');
    await expect(rijen).toHaveCount(1);
  });
  await test.step('Het formulier heeft een eigen adres, en terug werkt',async()=>{
    await rijen.first().getByRole('link').click();
    await expect(kim.kop('Melding doen')).toBeVisible();
    await kim.page.goBack();
    await expect(rijen.first()).toBeVisible();
    await kim.page.goForward();
    await kim.page.reload();
    await expect(kim.kop('Melding doen')).toBeVisible();
  });
  await test.step('Invullen en starten opent de zaak',async()=>{
    await kim.page.getByLabel('Wat is er aan de hand?').selectOption('straatverlichting');
    // The place comes from an address in the BAG; the address field is filled with it.
    await kim.page.getByLabel('Adres zoeken').fill('demoplein 3');
    await kim.page.getByRole('option',{name:'Demoplein 3, 1234AB Demodam'}).click();
    await expect(kim.page.getByLabel('Adres of plek')).toHaveValue('Demoplein 3, 1234AB Demodam');
    await expect(kim.page.locator('.plek .gekozen')).toContainText('52.10050, 5.10150');
    await kim.knop('Starten').click();
    await expect(kim.kop('Statusvraag')).toBeVisible();
  });
});

test('een plek kiezen op de kaart, en een zaak met alleen een adres staat toch op de kaart',async({wie,api})=>{
  const ahmed=await wie('Ahmed','/werkplek'), p=ahmed.page;
  await p.goto('/werkplek#nieuw');
  await p.getByLabel('Wat wilt u starten?').fill('ruimte melding');
  await p.locator('ul.starten li').first().getByRole('link').click();
  await ahmed.knop('Op de kaart kiezen').click();
  const kiezer=p.locator('.plek .kiezer');
  await expect(kiezer.locator('canvas')).toBeVisible();
  const vak=await kiezer.boundingBox();
  await p.mouse.click(vak.x+vak.width/2,vak.y+vak.height/2);
  // The nearest address comes with the spot.
  await expect(p.getByLabel('Adres of plek')).toHaveValue('Demoplein 1, 1234AB Demodam');
  await expect(p.locator('.plek .gekozen')).toContainText('Demoplein 1');
  // A case with an address and no place: the map shows where that address is.
  const r=await api('jan|rol=inwoner','/events',{specversion:'1.0',id:'a1',source:'urn:e2e',type:'nl.vng.omgevingsvergunning.aanvraag.ingediend',subject:'urn:e2e:vergunning',
    data:{activiteiten:['bouwen'],omschrijving:'Een dakkapel.',adres:'Demoplein 3, Demodam'}});
  expect(r.status(),await r.text()).toBe(201);
  const femke=await wie('Femke','/werkplek');
  await femke.page.goto('/werkplek#zaak/'+encodeURIComponent('urn:e2e:vergunning'));
  await expect(femke.page.locator('.kaartblok')).toContainText('Bij benadering, gezocht op het adres: Demoplein 3, 1234AB Demodam');
  await expect(femke.page.locator('#zaakkaart canvas')).toBeVisible();
});

test('de beheerder ziet alles, behalve een formulier dat er niet is',async({wie})=>{
  const beheer=await wie('Beheerder','/werkplek');
  await beheer.page.locator('#nav-nieuw').click();
  await expect(beheer.page.getByRole('link',{name:/Bezwaar indienen/})).toBeVisible();
  await expect(beheer.page.getByText(/Alleen via de API.*Gebied vastleggen/)).toBeVisible();
  await expect(beheer.page.getByRole('link',{name:/Gebied vastleggen/})).toHaveCount(0);
  await beheer.page.goto('/werkplek#nieuw/nl.vng.openbareruimte.gebied.vastgesteld');
  await expect(beheer.page.getByText('U kunt dit niet starten.')).toBeVisible();
});
