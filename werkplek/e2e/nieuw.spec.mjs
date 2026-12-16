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
    await kim.page.getByLabel('Lengtegraad').fill('5.12');
    await kim.page.getByLabel('Breedtegraad').fill('52.09');
    await kim.knop('Starten').click();
    await expect(kim.kop('Statusvraag')).toBeVisible();
  });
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
