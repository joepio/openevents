// Bewaartermijnen: on the case page, and the list of what will be destroyed for the admin.
import {expect,test} from './hulp.mjs';

test('de zaak noemt haar bewaartermijn, en de beheerder ziet wat vernietigd wordt',async({wie,api})=>{
  const r=await api('jan|rol=inwoner','/events',{specversion:'1.0',id:'k1',source:'urn:e2e',type:'nl.vng.kwijtschelding.verzoek.ingediend',subject:'urn:e2e:kwijtschelding',
    data:{aanslag:'A-1',dagtekening:'2026-11-01',bedrag:12000,toestemmingToets:true}});
  expect(r.status(),await r.text()).toBe(201);
  const t=await (await api('jan|rol=inwoner','/retention/'+encodeURIComponent('urn:e2e:kwijtschelding'))).json();
  expect(t.termijn).toBe('7 jaar');
  expect(t.tot.slice(0,4)).toBe(String(new Date().getFullYear()+7));
  // Who may not read the case, does not learn its term either.
  expect((await api('piet|rol=inwoner','/retention/'+encodeURIComponent('urn:e2e:kwijtschelding'))).status()).toBe(404);
  const beheer=await wie('Beheerder','/werkplek'), p=beheer.page;
  await test.step('Op de zaakpagina',async()=>{
    await p.goto('/werkplek#zaak/'+encodeURIComponent('urn:e2e:kwijtschelding'));
    await expect(p.locator('dl.gegevens .bewaren')).toContainText('(7 jaar)');
  });
  await test.step('De lijst voor de beheerder',async()=>{
    await p.locator('#nav-bewaren').click();
    await expect(p.getByRole('heading',{name:'Bewaren'})).toBeVisible();
    await expect(p.locator('#vernietigen')).toHaveCount(0);
    await expect(p.locator('#zonder-termijn')).toContainText('Melding');
    await p.getByLabel('Periode').selectOption('365');
    await expect(p.getByLabel('Periode')).toHaveValue('365');
  });
  // A medewerker does not get this view.
  const bram=await wie('Bram','/werkplek');
  await expect(bram.page.locator('#nav-bewaren')).toBeHidden();
});
