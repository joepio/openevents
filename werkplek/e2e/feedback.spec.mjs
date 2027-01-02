// Feedback and errors: what leaves OpenEvents, and above all what does not (docs/beheer.md).
import {test,expect} from './hulp.mjs';

const HULPVRAAG='Ik kan het huishouden niet meer aan.';
const melding=api=>api('jan|rol=inwoner','/events',{specversion:'1.0',id:'f1',source:'urn:e2e',type:'nl.vng.wmo.melding.gedaan',subject:'urn:e2e:geheim-kenmerk',
  data:{hulpvraag:HULPVRAAG,leefgebieden:['huishouden'],woonsituatie:'alleen',voorWie:'mezelf',contact:{emailadres:'inwoner@example.nl',telefoonnummer:'0612345678'}}});

test('feedback vanuit een zaak: alleen wat iemand typt en ziet gaat mee',async({wie,api,omgeving})=>{
  expect((await melding(api)).status()).toBe(201);
  const merve=await wie('Merve','/werkplek'), p=merve.page, {dienst}=omgeving;
  await p.locator('tr[data-zaak]').getByRole('link').click();
  await expect(p.locator('dl.gegevens')).toContainText(HULPVRAAG);
  await merve.knop('Feedback').click();
  const d=p.getByRole('dialog');
  await expect(d).toContainText('scherm werkplek/zaak, versie e2e-1');
  await test.step('Een BSN gaat er niet uit',async()=>{
    await d.getByLabel('Wat gaat er mis').fill('De brief voor 111.222.333 klopt niet');
    await merve.knop('Versturen',d).click();
    await expect(d.getByRole('alert')).toContainText('BSN');
    expect(dienst.sentry).toEqual([]);
  });
  await test.step('Komt het niet aan, dan staat dat er, en blijft de tekst staan',async()=>{
    dienst.storing=true;
    await d.getByLabel('Wat gaat er mis').fill('De knop Opslaan zit te ver weg');
    await merve.knop('Versturen',d).click();
    await expect(d.getByRole('alert')).toContainText('kwam niet aan');
    dienst.storing=false;
  });
  await test.step('Versturen',async()=>{
    await merve.knop('Versturen',d).click();
    await expect(d.getByRole('status')).toContainText('Bedankt');
    await merve.knop('Sluiten',d).click();
    await expect(p.locator('dialog')).toHaveCount(0);
  });
  const f=dienst.sentry.find(x=>x.event.logger==='feedback').event;
  expect(f.message).toEqual({formatted:'Feedback (werkplek/zaak)'});
  expect(f.contexts).toEqual({feedback:{message:'De knop Opslaan zit te ver weg',source:'openevents'}});
  expect(f.tags).toEqual({soort:'feedback',scherm:'werkplek/zaak','browser.name':'Chrome','os.name':expect.any(String)});
  expect(Object.keys(f).sort()).toEqual(['contexts','environment','event_id','fingerprint','level','logger','message','platform','release','sdk','tags','timestamp']);
});

test('een fout in de pagina gaat mee als plek in de code, zonder de tekst',async({wie,api,omgeving})=>{
  expect((await melding(api)).status()).toBe(201);
  const merve=await wie('Merve','/werkplek'), p=merve.page, {dienst}=omgeving;
  await p.locator('tr[data-zaak]').getByRole('link').click();
  await expect(p.locator('dl.gegevens')).toContainText(HULPVRAAG);
  // A real error in our own code, with a value of the case in its message.
  await p.evaluate(tekst=>{ try{ kalender({toString(){ return null[tekst]; }}); }catch(e){ oeFeedback.meldFout(e); } },HULPVRAAG);
  await expect.poll(()=>dienst.sentry.length).toBe(1);
  const {soort,event}=dienst.sentry[0], fout=event.exception.values[0];
  expect(soort).toBe('event');
  expect(fout.type).toBe('TypeError');
  expect(fout.stacktrace.frames.at(-1)).toMatchObject({filename:'/werkplek',function:'kalender'});
  for(const geheim of [HULPVRAAG,'geheim-kenmerk','jan','merve','127.0.0.1']) expect(JSON.stringify(event).toLowerCase()).not.toContain(geheim.toLowerCase());
  await merve.knop('Feedback').click();
  await expect(p.getByRole('dialog')).toContainText('foutreferentie '+event.event_id.slice(0,8));
});

test('de knop staat op elk scherm, ook voor de inwoner',async({wie,omgeving})=>{
  const jan=await wie('Jan','/mijnoverheid'), p=jan.page;
  for(const [pad,scherm] of [['/mijnoverheid','mijnoverheid/home'],['/formulieren','formulieren/overzicht'],['/ui','ui']]){
    await p.goto(pad);
    await jan.knop('Feedback').click();
    const d=p.getByRole('dialog');
    await expect(d).toContainText('scherm '+scherm);
    await d.getByLabel('Wat gaat er mis').fill('Test vanaf '+scherm);
    await d.getByLabel('E-mailadres').fill('tester@example.nl');
    await jan.knop('Versturen',d).click();
    await expect(d.getByRole('status')).toBeVisible();
  }
  expect(omgeving.dienst.sentry.map(x=>[x.event.tags.scherm,x.event.contexts.feedback.contact_email])).toEqual(
    ['mijnoverheid/home','formulieren/overzicht','ui'].map(s=>[s,'tester@example.nl']));
});
