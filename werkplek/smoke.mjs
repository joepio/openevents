// Only run against a fresh local DemoStack briefproef, never a shared environment.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const base = 'http://127.0.0.1:18151';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
const page = await browser.newPage({locale:'nl-NL',viewport:{width:1376,height:1050}});
const select = name => page.selectOption('#wie', 'https://id.example.nl/'+name);
const button = name => page.getByRole('button',{name,exact:true});
const shot = async name => { if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/'+name+'.png'}); };
const errors=[];
page.on('pageerror', e => errors.push(e.message));
page.setDefaultTimeout(7500);
const url=base+'/werkplek/brieven/urn:demo:bezwaar:1';
const headers={Authorization:'Bearer dev:https://id.example.nl/bram|rol=medewerker|team=bezwaar'};
const stand=async()=>await (await page.request.get(url,{headers})).json();
const digest=b=>createHash('sha256').update(b).digest('hex');
try {
  await page.goto(base+'/werkplek');
  await select('bram');
  await page.getByRole('table',{name:'Zaken'}).waitFor();
  await shot('werkvoorraad');
  await page.locator('[data-zaak="urn:demo:bezwaar:1"] a').click();
  await button('Uitnodiging hoorzitting bekijken').click();
  await page.locator('#brief-titel:focus').waitFor();
  await button('Concept maken').click();
  await button('DOCX downloaden').waitFor();
  await shot('bezwaar');
  const first=(await stand()).versies.at(-1);
  assert.equal(first.nummer,1);
  const [file]=await Promise.all([page.waitForEvent('download'),button('DOCX downloaden').click()]);
  const edited=execFileSync('python3',['-c',[
    'from docx import Document',
    'import io,sys',
    'd=Document(io.BytesIO(sys.stdin.buffer.read()))',
    'assert any("VG-2026-1" in p.text for p in d.paragraphs)',
    'assert any("Raadzaal" in p.text for p in d.paragraphs)',
    'd.add_paragraph("De ingang is naast de bibliotheek.")',
    'buf=io.BytesIO(); d.save(buf); sys.stdout.buffer.write(buf.getvalue())'
  ].join('\n')],{input:readFileSync(await file.path())});
  await button('PDF bekijken').click();
  await button('Deze PDF goedkeuren').click();
  await button('Definitieve PDF aan zaak koppelen').waitFor();
  assert.equal((await stand()).akkoord,first.sha256);
  const upload=async buffer=>{
    await page.locator('details:has(#docx)').evaluate(d=>{d.open=true});
    await page.setInputFiles('#docx',{name:'gewijzigd.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer});
    await button('Als nieuwe versie opslaan').click();
  };
  await upload(Buffer.from('ongeldig bestand'));
  await page.locator('#dossier').getByRole('alert').waitFor();
  assert.equal((await stand()).akkoord,first.sha256);
  await upload(edited);
  await page.getByText('Versie 2 · Concept',{exact:false}).waitFor();
  const after=await stand();
  assert.equal(after.akkoord,null);
  assert.equal(await button('Deze PDF goedkeuren').count(),0);
  assert.equal(await button('Definitieve PDF aan zaak koppelen').count(),0);
  const stale=await page.request.post(url+'?actie=akkoord&versie=1&hash='+first.sha256,{headers});
  assert.equal(stale.status(),409);
  const pdf=await (await page.request.get(url+'/2/pdf',{headers})).body();
  assert.equal(digest(pdf),after.versies[1].sha256);
  assert.notEqual(digest(pdf),first.sha256);
  assert.match(execFileSync('pdftotext',['-','-'],{input:pdf}).toString(),/naast de bibliotheek/);
  await button('PDF bekijken').click();
  await button('Deze PDF goedkeuren').click();
  await button('Definitieve PDF aan zaak koppelen').click();
  if (process.env.PROEF_WEIGER_OPSLAG==='1'){
    await page.locator('#dossier').getByRole('alert').waitFor();
    assert.equal((await stand()).bezig,true);
    await page.reload();
    await page.getByText(/Opslagkopie niet bevestigd/).waitFor();
    assert.deepEqual((await stand()).zaakdocumenten, []);
    assert.equal(await button('Verzending simuleren').count(),0);
    assert.equal(await button('Definitieve PDF aan zaak koppelen').count(),0);
    console.log('Storage response lost: no case link or duplicate write on reload.');
  } else {
    await page.getByText(/Gekoppeld aan deze zaak · nog niet verzonden/).waitFor();
    const [linked]=(await stand()).zaakdocumenten;
    assert.equal(linked.zaak,'urn:demo:bezwaar:1');
    assert.equal(linked.id,'urn:demo:bezwaar:1/brief/2');
    assert.equal(linked.versie,2);
    assert.equal(linked.sha256,digest(pdf));
    assert.ok(Date.parse(linked.gekoppeld));
    if(process.env.PROEF_ZONDER_KOPIE==='1') assert.equal(linked.opslagreferentie,undefined);
    else assert.match(linked.opslagreferentie,/\/documenten\/api\/v1\/enkelvoudiginformatieobjecten\//);
    await page.reload();
    await button('Bekijk gekoppelde PDF v2').waitFor();
    assert.deepEqual((await stand()).zaakdocumenten,[linked]);
    await button('Verzending simuleren').click();
    await page.locator('#dossier').getByRole('alert').waitFor();
    assert.equal((await stand()).verzending,null);
    assert.equal(await page.locator('details.bewijs').count(),0);
    await button('Verzending simuleren').click();
    await page.getByText(/Verzonden \(simulatie\) · SIM-/).waitFor();
    await page.reload();
    await page.getByText(/Verzonden \(simulatie\) · SIM-/).waitFor();
    const sent=(await stand()).verzending;
    assert.equal(sent.sha256,digest(pdf));
    assert.equal(sent.versie,2);
    assert.equal(sent.document,linked.id);
    assert.equal(sent.initiator,'https://id.example.nl/bram');
    assert.equal(sent.dienst,'urn:demo:verzenddienst');
    assert.equal(sent.bestemming,'urn:demo:postvak:jan');
    assert.ok(Date.parse(sent.bevestigd));
    await upload(readFileSync(await file.path()));
    await page.getByText('Versie 3 · Concept',{exact:false}).waitFor();
    await page.reload();
    await button('Bekijk gekoppelde PDF v2').waitFor();
    assert.deepEqual((await stand()).zaakdocumenten,[linked]);
    assert.deepEqual((await stand()).verzending,sent);
    await page.locator('details.bewijs summary').click();
    const [download]=await Promise.all([page.waitForEvent('download'),button('Bekijk brief').click()]);
    assert.equal(digest(readFileSync(await download.path())),sent.sha256);
    await shot('tijdlijn');
    console.log('Historical dispatch: actor, service, snapshot and exact v2 after v3 verified.');
    console.log('Opened task; DOCX, failed upload, edit, invalidation, PDF, registration, failed send and matching acknowledgment verified.');
  }
  await select('kim');
  await page.getByRole('heading',{name:'Statusvraag'}).waitFor();
  assert.doesNotMatch(await page.locator('main').innerText(),/dakkapel|Raadzaal|PDF|DOCX/);
  const kcc={Authorization:'Bearer dev:https://id.example.nl/kim|rol=kcc'};
  assert.equal((await page.request.get(url,{headers:kcc})).status(),403);
  assert.equal((await page.request.get(url+'/2/pdf',{headers:kcc})).status(),403);
  assert.equal(await button('Bekijk brief').count(),0);
  await shot('status');
  await page.locator('#nav-zaken').click();
  await page.selectOption('#f-soort','nl.vng.bezwaar.bezwaar');
  await page.locator('[data-zaak="urn:demo:bezwaar:1"]').waitFor();
  assert.doesNotMatch(await page.locator('#lijst').innerText(),/dakkapel|Raadzaal|VG-2026-1/);
  await select('ahmed');
  await page.waitForFunction(()=>S.me.id.endsWith('/ahmed'));
  await page.locator('#nav-zaken').click();
  // A filter stays until someone changes it.
  await page.selectOption('#f-soort','');
  await page.locator('[data-zaak="urn:demo:mor:1"] a').click();
  await page.locator('dl.gegevens').getByText('Demoplein 1').waitFor();
  await shot('melding');
  await page.locator('#dossier button').first().click();
  await page.locator('details.handeling.taak[open].aangewezen').waitFor();
  assert.deepEqual(errors,[]);
  if (process.env.PROEF_FIXTURE_DIR) {
    const path=process.env.PROEF_FIXTURE_DIR;
    const writes=readFileSync(path+'/requests.log','utf8').trim().split('\n');
    const storage=process.env.PROEF_ZONDER_KOPIE==='1'?[]:['/documenten/api/v1/enkelvoudiginformatieobjecten'];
    const dispatch=process.env.PROEF_WEIGER_OPSLAG==='1'?[]:['/simuleer','/simuleer'];
    assert.deepEqual(writes,[...storage,...dispatch]);
    if(storage.length) assert.equal(digest(readFileSync(path+'/brief.pdf')),digest(pdf));
    console.log('All fixture calls verified: '+writes.join(', ')+'; no Zaken API.');
  }
  console.log('KCC status and case list; MOR work queue, detail and focused task form verified.');
} catch(e) {
  console.error(errors, (await page.locator('body').innerText()).slice(0,1200));
  await shot('fout');
  throw e;
} finally {
  await browser.close();
}
