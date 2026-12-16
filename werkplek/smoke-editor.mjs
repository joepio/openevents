// Templates and the letter editor, end to end. Same fresh local trial as smoke.mjs, before
// anyone made a letter: node smoke-editor.mjs
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const base='http://127.0.0.1:18151';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
const page=await browser.newPage({locale:'nl-NL',viewport:{width:1376,height:1050}});
page.setDefaultTimeout(7500);
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true});
const shot=async name=>{ if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/'+name+'.png',fullPage:true}); };
const als=async name=>{ await page.selectOption('#wie','https://id.example.nl/'+name); await page.waitForFunction(n=>S.me.id.endsWith('/'+n),name); };
const url=base+'/werkplek/brieven/urn:demo:bezwaar:1';
const headers={Authorization:'Bearer dev:https://id.example.nl/bram|rol=medewerker|team=bezwaar'};
const tekst=async n=>JSON.stringify(await (await page.request.get(`${url}/${n}/json`,{headers})).json());
const naarEinde=async()=>{ await page.locator('.ProseMirror').click(); await page.keyboard.press(process.platform==='darwin'?'Meta+ArrowDown':'Control+End'); };
try {
  await page.goto(base+'/werkplek');
  await als('bram');

  // A template: write, format, insert a field, export and save.
  await page.locator('#nav-sjablonen').click();
  await button('Nieuw sjabloon').click();
  await page.getByLabel('Titel van het sjabloon').fill('Uitnodiging hoorzitting');
  await page.getByRole('radio',{name:'Waterdam'}).check();
  await page.getByLabel('Briefhoofd').getByText('Gemeente Waterdam').waitFor();
  await naarEinde();
  await page.keyboard.press('Enter');
  await button('Vet').click();
  assert.equal(await button('Vet').getAttribute('aria-pressed'),'true');
  await page.keyboard.type('Neem uw brief mee: ');
  await page.getByLabel('Veld invoegen').selectOption('besluit');
  await button('Voorbeeld als PDF').click();
  await page.getByTitle('Voorbeeld met verzonnen gegevens').waitFor();
  const [docx]=await Promise.all([page.waitForEvent('download'),button('Voorbeeld als DOCX').click()]);
  assert.equal(docx.suggestedFilename(),'Uitnodiging hoorzitting.docx');
  await button('Sjabloon opslaan').click();
  await page.getByText('Opgeslagen.',{exact:false}).waitFor();
  assert.match(await page.locator('.ProseMirror').innerText(),/Gemeente Waterdam\s+Neem uw brief mee: Besluitnummer\s*$/);
  await shot('sjabloon');

  // A second revision; the first text can be brought back.
  await naarEinde();
  await page.keyboard.type(' Foutje');
  await button('Sjabloon opslaan').click();
  await page.getByText('Geschiedenis (2)').click();
  await button('Deze tekst terughalen').last().click();
  assert.doesNotMatch(await page.locator('.ProseMirror').innerText(),/Foutje/);
  await button('Sjabloon opslaan').click();
  await page.getByText('Geschiedenis (3)').waitFor();
  await page.reload();
  await page.getByRole('table',{name:'Briefsjablonen'}).getByRole('button',{name:'Uitnodiging hoorzitting'}).waitFor();

  // Another team reads but cannot save; the server decides, not the button.
  const sjabloon=(await (await page.request.post(base+'/query',{headers,data:{type:'openevents.sjabloon'}})).json()).results[0];
  const anders=await page.request.post(base+'/events',{headers:{Authorization:'Bearer dev:https://id.example.nl/ahmed|rol=medewerker|team=buitenruimte-noord'},
    data:{specversion:'1.0',id:'x1',source:'urn:test',type:'openevents.sjabloon.gewijzigd',subject:sjabloon._meta.subject,data:{patch:{titel:'Gekaapt'}}}});
  assert.equal(anders.status(),403);
  const inwoner=await page.request.post(base+'/werkplek/sjablonen/voorbeeld?formaat=pdf',{headers:{Authorization:'Bearer dev:https://id.example.nl/jan|rol=inwoner'},data:sjabloon.inhoud});
  assert.equal(inwoner.status(),403);

  // A letter from it: values come from the case, the text stays editable.
  await page.goto(base+'/werkplek#zaak/'+encodeURIComponent('urn:demo:bezwaar:1'));
  await page.getByLabel('Sjabloon').waitFor();
  await button('Concept maken').click();
  await page.getByText('sjabloon “Uitnodiging hoorzitting”',{exact:false}).waitFor();
  assert.match(await page.locator('.ProseMirror').innerText(),/Raadzaal, Demoplein 1/);
  // The house style carries over from the template screen and fills the name.
  const stijlVan=async()=>(await (await page.request.get(url,{headers})).json()).versies.at(-1).huisstijl;
  assert.equal(await stijlVan(),'waterdam');
  await page.getByRole('radio',{name:'Oud-Vestingen'}).check();
  assert.match(await page.locator('.ProseMirror').innerText(),/Gemeente Oud-Vestingen/);
  await page.getByText('Nog niet opgeslagen.',{exact:false}).waitFor();
  assert.equal(await stijlVan(),'waterdam');
  // The decision deadline in the letter is the date the case holds, not one shifted by the time zone.
  const zaak=await (await page.request.get(base+'/subjects/urn:demo:bezwaar:1',{headers})).json();
  const termijn=new Date(zaak.termijnEinde.slice(0,10)).toLocaleDateString('nl-NL',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'});
  assert.ok((await page.locator('.ProseMirror').innerText()).includes(termijn),termijn);
  assert.match(await tekst(1),/"hoorzitting.locatie"/);
  await naarEinde();
  await page.keyboard.press('Enter');
  await page.keyboard.type('De ingang is naast de bibliotheek.');

  // Unsaved text survives a live update and a visit to another page, and blocks approval.
  await page.evaluate(()=>veranderd({subject:'urn:demo:bezwaar:1'}));
  await page.locator('#bijgewerkt').waitFor();
  await page.locator('#nav-zaken').click();
  await page.getByRole('heading',{name:'Zaken'}).waitFor();
  // The case list starts with every kind of case, and can still be narrowed to one.
  await page.getByRole('button',{name:/^Alle zaken/}).click();
  await page.locator('#lijst tbody tr').first().waitFor();
  assert.equal(await page.locator('#f-soort').inputValue(),'');
  const soorten=()=>page.locator('#lijst tbody tr .soort').allInnerTexts().then(t=>new Set(t).size);
  assert.ok(await soorten()>1);
  assert.equal(await page.locator('#lijst tbody').getByText('Adres (BAG)').count(),0);
  await page.selectOption('#f-soort','nl.vng.bezwaar.bezwaar');
  await page.locator('#lijst .soort').first().waitFor({state:'detached'});
  await page.locator('#lijst tbody tr').first().waitFor();
  await page.selectOption('#f-soort','');
  await page.locator('#lijst .soort').first().waitFor();
  await page.goBack();
  await page.locator('.ProseMirror').getByText('naast de bibliotheek').waitFor();
  assert.ok(await page.getByRole('radio',{name:'Oud-Vestingen'}).isChecked());
  await button('PDF bekijken').click();
  await page.getByTitle('Te beoordelen PDF').waitFor();
  assert.equal(await button('Deze PDF goedkeuren').count(),0);

  await button('Opslaan en PDF bekijken').click();
  await page.getByText('Versie 2 · Concept',{exact:false}).waitFor();
  await button('Deze PDF goedkeuren').waitFor();
  assert.equal(await stijlVan(),'oud-vestingen');
  await shot('brief');
  assert.match(await tekst(2),/naast de bibliotheek/);
  assert.doesNotMatch(await tekst(1),/naast de bibliotheek/);
  await button('Deze PDF goedkeuren').click();
  await page.getByText('Versie 2 · Goedgekeurd',{exact:false}).waitFor();

  // A field the server does not know is refused and changes nothing.
  const v=(await (await page.request.get(url,{headers})).json()).versies.at(-1);
  const raar=await page.request.post(`${url}?actie=bewerk&versie=2&hash=${v.sha256}`,{headers,
    data:{type:'doc',content:[{type:'paragraph',content:[{type:'veld',attrs:{naam:'bsn'}}]}]}});
  assert.equal(raar.status(),422);
  assert.equal((await (await page.request.get(url,{headers})).json()).versies.length,2);
  assert.deepEqual(errors,[]);
  console.log('Templates, revisions, rights, fields, editing, drafts and approval verified.');
} catch(e) {
  console.error(errors,(await page.locator('body').innerText()).slice(0,1500));
  await shot('fout');
  throw e;
} finally { await browser.close(); }
