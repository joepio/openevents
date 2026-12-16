// The BRP in a case and in a letter, end to end. Same fresh local trial as smoke.mjs, with
// the fictional BRP connected (docs/brp.md): node smoke-brp.mjs
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const base='http://127.0.0.1:18151', zaak='urn:demo:bezwaar:1';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
const page=await browser.newPage({locale:'nl-NL',viewport:{width:1376,height:1050}});
page.setDefaultTimeout(7500);
const errors=[], antwoorden=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('response',async r=>{ if(/json/.test(r.headers()['content-type']||'')) antwoorden.push(await r.text().catch(()=>'')); });
const button=name=>page.getByRole('button',{name,exact:true});
const shot=async name=>{ if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/'+name+'.png',fullPage:true}); };
const als=async name=>{ await page.selectOption('#wie','https://id.example.nl/'+name); await page.waitForFunction(n=>S.me.id.endsWith('/'+n),name); };
const auth=wie=>({Authorization:'Bearer dev:https://id.example.nl/'+wie});
const bram=auth('bram|rol=medewerker|team=bezwaar');
const logboek=async wie=>(await (await page.request.post(base+'/query',{headers:auth(wie),data:{type:'openevents.raadpleging'}})).json()).results;
const naarZaak=async()=>{ await page.goto(base+'/werkplek#zaak/'+encodeURIComponent(zaak)); await page.reload(); };
try {
  await page.goto(base+'/werkplek');
  await als('bram');

  // Opening a case asks nothing; the button does, and shows the purpose with the answer.
  await naarZaak();
  const kaart=page.getByRole('region',{name:'Gegevens uit de BRP'});
  await kaart.waitFor();
  assert.equal((await logboek('fg|rol=fg')).length,0);
  await button('Ophalen uit de BRP').click();
  await kaart.getByText('J. Jansen').waitFor();
  const tekst=await kaart.innerText();
  assert.match(tekst,/Kerkstraat 1\n1234 AB DEMODAM/);
  assert.match(tekst,/De indiener van een bezwaar aanschrijven/);
  assert.doesNotMatch(tekst,/Leeftijd/);
  await shot('brp-kaart');

  // A template starts with the receiver from the BRP; a letter from it has the real lines.
  await page.locator('#nav-sjablonen').click();
  await button('Nieuw sjabloon').click();
  assert.match(await page.locator('.ProseMirror').innerText(),/^Naam ontvanger \(BRP\)\s+Adres ontvanger \(BRP\)/);
  await page.getByLabel('Titel van het sjabloon').fill('Uitnodiging met BRP');
  await button('Voorbeeld als PDF').click();
  await page.getByTitle('Voorbeeld met verzonnen gegevens').waitFor();
  await button('Sjabloon opslaan').click();
  await page.getByText('Opgeslagen.',{exact:false}).waitFor();
  assert.equal((await logboek('fg|rol=fg')).length,1);
  await naarZaak();
  await page.getByLabel('Sjabloon').waitFor();
  await button('Concept maken').click();
  await page.locator('.ProseMirror').waitFor();
  assert.equal((await logboek('fg|rol=fg')).length,2);
  // The editor shows labels until the caseworker fetches the values.
  assert.match(await page.locator('.ProseMirror').innerText(),/Naam ontvanger \(BRP\)/);
  await button('Ophalen uit de BRP').click();
  await page.locator('.ProseMirror').getByText('J. Jansen').waitFor();
  assert.match(await page.locator('.ProseMirror').innerText(),/Geachte heer Jansen,/);
  await shot('brp-brief');
  await button('PDF bekijken').click();
  await page.getByTitle('Te beoordelen PDF').waitFor();
  const brief=`${base}/werkplek/brieven/${zaak}/1`;
  for(const soort of ['pdf','docx']){
    const r=await page.request.get(`${brief}/${soort}`,{headers:bram});
    assert.equal(r.status(),200);
    if(process.env.SHOTS) (await import('node:fs')).writeFileSync(`${process.env.SHOTS}/brp-brief.${soort}`,await r.body());
  }

  // The log: the resident sees the purpose, not the employee.
  const jan=await logboek('jan|rol=inwoner');
  assert.equal(jan.length,3);
  assert.equal(jan[0].doeltitel,'De indiener van een bezwaar aanschrijven');
  assert.equal(jan[0].medewerker,undefined);
  await naarZaak();
  await page.locator('#tijdlijn li.raadpleging').nth(2).waitFor();
  assert.equal(await page.locator('#tijdlijn li.raadpleging').count(),3);
  await shot('brp-logboek');

  // Someone from another team has no button and gets no answer.
  await als('ahmed');
  await naarZaak();
  assert.equal(await button('Ophalen uit de BRP').count(),0);
  const ander=await page.request.post(`${base}/werkplek/brp/${zaak}`,{headers:auth('ahmed|rol=medewerker|team=buitenruimte-noord')});
  assert.ok([403,404].includes(ander.status()));

  // The BSN never reached the browser.
  assert.ok(antwoorden.length>10);
  assert.ok(!antwoorden.some(a=>a.includes('000000012')),'BSN in de browser');
  assert.deepEqual(errors,[]);
} catch(e) {
  if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/fout.png',fullPage:true});
  throw e;
} finally { await browser.close(); }
