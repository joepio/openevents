// Letters for any kind of case: the team that handles it makes a template with the case's
// own fields, writes, approves and sends; the resident reads what was sent.
import {expect,pdfTekst,test} from './hulp.mjs';

const HULPVRAAG='Ik kan na mijn heupoperatie de trap niet meer op.';
const brief=(p,titel)=>p.page.getByRole('region',{name:titel,exact:true});

test('Wmo: een brief met de eigen gegevens van de zaak, van sjabloon tot de inwoner',async({wie,api,omgeving})=>{
  const r=await api('jan|rol=inwoner','/events',{specversion:'1.0',id:'w1',source:'urn:e2e',type:'nl.vng.wmo.melding.gedaan',subject:'urn:e2e:wmo',
    data:{hulpvraag:HULPVRAAG,leefgebieden:['woning'],woonsituatie:'alleen',voorWie:'mezelf',contact:{emailadres:'inwoner@example.nl'}}});
  expect(r.status(),await r.text()).toBe(201);
  const merve=await wie('Merve','/werkplek'), p=merve.page;

  await test.step('Merve maakt een sjabloon voor de Wmo, met de hulpvraag erin',async()=>{
    await p.locator('#nav-sjablonen').click();
    await expect(p.getByLabel('Soort zaak')).toHaveValue('nl.vng.wmo.melding');
    await merve.knop('Nieuw sjabloon').click();
    const tekst=p.locator('.ProseMirror');
    await expect(tekst).toContainText('U schreef ons:');
    await expect(tekst).toContainText('Hulpvraag');
    await p.getByLabel('Titel van het sjabloon').fill('Ontvangst hulpvraag');
    await tekst.getByText('Hier komt de tekst van de brief.').click();
    await p.keyboard.press('End');
    await p.keyboard.type(' Een consulent belt u binnen een week.');
    await merve.knop('Sjabloon opslaan').click();
    await expect(p.getByText('Opgeslagen.',{exact:false})).toBeVisible();
  });
  await test.step('Merve schrijft de brief vanuit de zaak en verstuurt hem',async()=>{
    await p.goto('/werkplek#zaak/'+encodeURIComponent('urn:e2e:wmo'));
    const b=brief(merve,'Brief');
    await b.getByLabel('Sjabloon',{exact:true}).selectOption({label:'Ontvangst hulpvraag'});
    await merve.knop('Concept maken',b).click();
    await expect(b.getByRole('status')).toContainText('Versie 1 · Concept');
    await merve.knop('PDF bekijken',b).click();
    await merve.knop('Deze PDF goedkeuren',b).click();
    await merve.knop('Definitieve PDF aan zaak koppelen',b).click();
    await expect(b.getByRole('status')).toContainText('Gekoppeld aan deze zaak');
    await merve.knop('Verzending simuleren',b).click();
    await expect(b.getByRole('status')).toContainText('Verzonden (simulatie)');
    expect(omgeving.dienst.verzonden.at(-1)).toMatchObject({zaak:'urn:e2e:wmo',brief:'brief-1',bestemming:'urn:demo:postvak:jan'});
    // The next letter can be written now; the first one stays as it was sent.
    await expect(brief(merve,'Brief 2')).toBeVisible();
  });
  await test.step('Jan leest hem in Mijn Overheid, met zijn eigen hulpvraag',async()=>{
    const jan=await wie('Jan','/mijnoverheid');
    await jan.page.goto('/mijnoverheid#/r/'+encodeURIComponent('urn:e2e:wmo'));
    const rij=jan.page.locator('li.row').filter({hasText:'Brief'}).first();
    const {bytes}=await jan.download(rij.getByRole('button',{name:'Downloaden'}));
    const tekst=await pdfTekst(bytes);
    for(const stuk of [HULPVRAAG,'Een consulent belt u binnen een week.']) expect(tekst).toContain(stuk);
  });
  await test.step('Een ander team kan de brief niet lezen, maken of vinden',async()=>{
    const bram='bram|rol=medewerker|team=bezwaar', pad=encodeURIComponent('urn:e2e:wmo');
    expect((await api(bram,'/werkplek/brievenlijst/'+pad)).ok()).toBe(false);
    expect((await api(bram,`/werkplek/brieven/${pad}/1/pdf?brief=brief-1`)).ok()).toBe(false);
    // Templates are for every caseworker; the letter itself is not.
    expect((await (await api(bram,'/zoeken',{tekst:'consulent belt'})).json()).results.filter(r=>r.type==='openevents.brief')).toEqual([]);
    expect((await (await api('merve|rol=medewerker|team=wmo','/zoeken',{tekst:'consulent belt'})).json()).results.filter(r=>r.type==='openevents.brief').map(r=>r.zaak)).toEqual(['urn:e2e:wmo']);
  });
});
