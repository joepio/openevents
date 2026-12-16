// Cases on a map. PDOK is stubbed: a flow does not depend on the internet.
import {expect,test} from './hulp.mjs';

const PDOK=/^https:\/\/(api|service)\.pdok\.nl\//;
const leeg={version:8,sources:{},layers:[{id:'grond',type:'background',paint:{'background-color':'#dde7d5'}}]};

async function meld(api,id,lon,lat,adres){
  const r=await api('priya|rol=inwoner','/events',{specversion:'1.0',id,source:'urn:e2e',type:'nl.vng.openbareruimte.melding.gedaan',
    subject:'urn:e2e:'+id,data:{categorie:'losse-tegel',lon,lat,adres,omschrijving:'Tegel los'}});
  expect(r.status(),await r.text()).toBe(201);
}

test('zaken met een locatie staan op de kaart, en een zaak toont zijn plek',async({wie,api})=>{
  await meld(api,'tegel-1',5.1201,52.1001,'Demoplein 1');
  await meld(api,'tegel-2',5.1203,52.1002,'Demoplein 3');
  await meld(api,'tegel-3',5.1800,52.1500,'Dorpsweg 8');
  const beheer=await wie('Beheerder','/werkplek'), p=beheer.page, naarPdok=[];
  await p.route(PDOK,r=>{ naarPdok.push(r.request()); return r.fulfill({json:leeg}); });

  await test.step('Van lijst naar kaart; zaken dicht bij elkaar zijn een knop',async()=>{
    await p.locator('#nav-zaken').click();
    await beheer.knop('Kaart').click();
    await expect(beheer.knop('Kaart')).toHaveAttribute('aria-pressed','true');
    await expect(p.getByText('3 van 3 zaken hebben een locatie.')).toBeVisible();
    await expect(p.getByRole('button',{name:/^Melding.*Dorpsweg 8/})).toBeVisible();
    await beheer.knop('2 zaken, inzoomen').click();
  });
  await test.step('Een speld opent de zaak, met de plek op een kaart',async()=>{
    await p.getByRole('button',{name:/Demoplein 1$/}).click();
    await p.locator('.maplibregl-popup').getByRole('link').click();
    await expect(p.locator('dl.gegevens')).toContainText('Demoplein 1');
    await expect(p.locator('#zaakkaart canvas')).toBeVisible();
    await expect(p.locator('#zaakkaart .maplibregl-marker')).toBeVisible();
    await expect(p.locator('.kaartblok')).toContainText('52.10010, 5.12010');
    await expect(p.locator('dl.gegevens dt').getByText(/^(Lon|Lat)$/)).toHaveCount(0);
  });
  await test.step('De kaart blijft staan als de zaak ververst, en terug gaat naar de kaart',async()=>{
    const kaart=await p.locator('#zaakkaart canvas').elementHandle();
    await api('joost|rol=medewerker|team=buitenruimte-noord','/events',{specversion:'1.0',id:'n1',source:'urn:e2e',type:'openevents.notitie.geplaatst',
      subject:'urn:e2e:tegel-1/notitie/1',data:{zaak:'urn:e2e:tegel-1',tekst:'Morgen kijken.'}});
    await expect(p.locator('#tijdlijn')).toContainText('Morgen kijken.');
    expect(await kaart.evaluate(e=>e.isConnected)).toBe(true);
    await p.getByRole('link',{name:'Terug',exact:true}).click();
    await expect(p.locator('#zakenkaart canvas')).toBeVisible();
    await p.getByLabel('Zoeken in zaken').fill('dorpsweg');
    await expect(p.getByText('1 van 1 zaken heeft een locatie.')).toBeVisible();
    await expect(p.locator('#zakenkaart .speld')).toHaveCount(1);
  });
  await test.step('PDOK hoort niet welke zaak het is',async()=>{
    expect(naarPdok.length).toBeGreaterThan(0);
    for(const r of naarPdok){
      expect(r.url()).not.toContain('tegel');
      expect((await r.allHeaders()).referer).toBeUndefined();
    }
  });
});

test('zonder achtergrondkaart staat de plek er nog',async({wie,api})=>{
  await meld(api,'tegel-1',5.1201,52.1001,'Demoplein 1');
  const beheer=await wie('Beheerder','/werkplek'), p=beheer.page;
  await p.route(PDOK,r=>r.abort());
  await p.goto('/werkplek#zaak/'+encodeURIComponent('urn:e2e:tegel-1'));
  await expect(p.getByText('De achtergrondkaart laadt nu niet.')).toBeVisible();
  await expect(p.locator('#zaakkaart .maplibregl-marker')).toBeVisible();
});
