// The flow of a dienst: blueprint, handelingen, doelbinding and rules on one screen.
import {expect,test} from './hulp.mjs';

test('een medewerker bekijkt de flow van een dienst',async({wie})=>{
  const femke=await wie('Femke','/werkplek'), p=femke.page;

  await test.step('Diensten staan in het menu, elk met zijn fasen',async()=>{
    await p.getByRole('link',{name:'Diensten'}).click();
    await expect(femke.kop('Diensten')).toBeVisible();
    await p.getByRole('link',{name:'Gehandicaptenparkeerkaart aanvragen'}).click();
    await expect(femke.kop('Gehandicaptenparkeerkaart aanvragen')).toBeVisible();
  });

  const blueprint=p.getByRole('grid',{name:'Service blueprint'});
  await test.step('De blueprint toont handelingen uit het profiel, de werkstap en de regels',async()=>{
    await expect(blueprint.getByText('Uitslag van de keuring doorgeven').first()).toBeVisible();
    await expect(blueprint.getByText('GPK-VIEROGEN').first()).toBeVisible();
  });

  await test.step('Een stap toont doelbinding, wie het mag en de uitleg voor het KCC',async()=>{
    await p.locator('[data-stap=keuring]').click();
    const detail=p.locator('section.detail');
    await expect(detail.getByText("actor('rol') = 'keuringsarts'",{exact:false})).toBeVisible();
    await expect(detail.getByText('art9').first()).toBeVisible();
    await p.getByRole('group',{name:'Uitleg voor'}).getByRole('button',{name:'kcc',exact:true}).click();
    await expect(detail.getByText('Het KCC ziet geen keuringsuitslag',{exact:false}).first()).toBeVisible();
  });

  await test.step('Een werkstap kiezen dimt de rest; een ontbrekende stap staat erbij',async()=>{
    await p.getByRole('group',{name:'Toon stappen van een werkstap'}).getByRole('button',{name:/^handhaving/}).click();
    await expect(p.locator('[data-stap=keuring]')).toHaveClass(/dim/);
    await expect(p.locator('[data-stap=bezwaar]')).toHaveClass(/mist/);
  });
});
