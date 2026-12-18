// The overview of a team: numbers, who does what, and taking over work when someone is away.
import {expect,test} from './hulp.mjs';

let plek=0;
const meld=async(api,id,adres)=>{
  const r=await api('priya|rol=inwoner','/events',{specversion:'1.0',id,source:'urn:e2e',type:'nl.vng.openbareruimte.melding.gedaan',
    subject:'urn:e2e:'+id,data:{categorie:'losse-tegel',lon:5.12+ ++plek/100,lat:52.1,adres,omschrijving:'Voor de deur'}});
  expect(r.status(),await r.text()).toBe(201);
};

test('het team ziet zijn werk, en wie weg is draagt zijn taken over',async({wie,api})=>{
  await meld(api,'a','Demoplein 1');
  await meld(api,'b','Demoplein 3');
  const ahmed=await wie('Ahmed','/werkplek'), p=ahmed.page;
  await test.step('Ahmed pakt beide meldingen op',async()=>{
    const knoppen=p.getByRole('button',{name:'Oppakken'});
    await expect(knoppen).toHaveCount(2);
    await knoppen.first().click();
    await expect(knoppen).toHaveCount(1);
    await knoppen.first().click();
    await expect(knoppen).toHaveCount(0);
  });
  await test.step('Het overzicht telt de taken en noemt Ahmed',async()=>{
    await p.locator('#nav-overzicht').click();
    await expect(p.getByRole('heading',{name:/Overzicht team buitenruimte/})).toBeVisible();
    await expect(p.locator('.cijfers div').first()).toContainText('2');
    await expect(p.locator('tr[data-mens]').filter({hasText:'ik'})).toContainText('2');
  });
  const collega=await p.locator('#aw-vervanger option').nth(1).textContent();
  await test.step('Ahmed meldt zich afwezig; de vervanger krijgt zijn taken',async()=>{
    await p.getByText('Ik ben afwezig').click();
    await p.getByLabel('Tot en met').fill(new Date(Date.now()+7*864e5).toISOString().slice(0,10));
    await p.getByLabel(/Vervanger/).selectOption({index:1});
    await ahmed.knop('Afwezigheid melden').click();
    await expect(p.locator('tr[data-mens]').filter({hasText:'ik'})).toContainText('afwezig t/m');
    await expect(p.locator('tr[data-mens]').filter({hasText:collega})).toContainText('2');
  });
  await test.step('Weer terug',async()=>{
    await ahmed.knop('Weer terug').click();
    await expect(p.getByText('afwezig t/m')).toHaveCount(0);
  });
  // Another team does not see this absence or these tasks.
  const r=await api('bram|rol=medewerker|team=bezwaar','/query',{type:'openevents.afwezigheid'});
  expect((await r.json()).results).toEqual([]);
});
