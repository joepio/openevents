import type {JSONContent} from '@tiptap/core';
const t=(text:string):JSONContent=>({type:'text',text});
const veld=(naam:string):JSONContent=>({type:'veld',attrs:{naam}});
const p=(...content:JSONContent[]):JSONContent=>content.length?{type:'paragraph',content}:{type:'paragraph'};

/** The decision: outcome, reasons, and where to go next (Awb 3:45 and 7:12). */
export const beslissing=(brp:boolean):JSONContent=>({type:'doc',content:[
  ...(brp ? [p(veld('ontvanger.naam')), p(veld('ontvanger.adres'))] : [p(t('Jan Jansen')), p(t('Kerkstraat 1')), p(t('1234 AB Demodam'))]), p(), p(veld('vandaag')), p(),
  {type:'heading',attrs:{level:1},content:[t('Beslissing op uw bezwaar')]},
  p(t('Betreft: uw bezwaar tegen besluit '),veld('besluit')), p(),
  brp ? p(veld('ontvanger.aanhef'),t(',')) : p(t('Beste heer Jansen,')), p(),
  p(t('Op '),veld('beslissing.datum'),t(' hebben wij beslist op uw bezwaar. Uw bezwaar is '),veld('beslissing.uitkomst'),t('.')), p(),
  {type:'heading',attrs:{level:2},content:[t('Waarom beslissen wij dit?')]},
  p(veld('beslissing.motivering')), p(),
  {type:'heading',attrs:{level:2},content:[t('Bent u het niet eens met deze beslissing?')]},
  p(t('Stuur dan binnen zes weken een beroepschrift naar de rechtbank. De termijn begint op de dag na de verzending van deze brief.')), p(),
  p(t('Met vriendelijke groet,')), p(t('Team Bezwaar')), p(veld('gemeente'))
]});

/** A letter for any kind of case: the case's own fields are there to put in. */
export const algemeen=(_brp:boolean, soort:string, velden:{naam:string}[]):JSONContent=>{
  const heeft=(n:string)=>velden.some(v=>v.naam===n);
  const eerste=(...namen:string[])=>namen.find(n=>velden.some(v=>v.naam==='zaak.'+n));
  const nummer=eerste('zaaknummer','nummer','kenmerk'), over=eerste('omschrijving','hulpvraag','onderwerp','toelichting');
  return {type:'doc',content:[
    heeft('ontvanger.naam') ? p(veld('ontvanger.naam')) : p(t('Jan Jansen')),
    ...(heeft('ontvanger.adres') ? [p(veld('ontvanger.adres'))] : [p(t('Kerkstraat 1')), p(t('1234 AB Demodam'))]), p(), p(veld('vandaag')), p(),
    {type:'heading',attrs:{level:1},content:[t('Over uw '+soort.toLowerCase())]},
    nummer ? p(t('Kenmerk: '),veld('zaak.'+nummer)) : p(), p(),
    heeft('ontvanger.aanhef') ? p(veld('ontvanger.aanhef'),t(',')) : p(t('Geachte heer, mevrouw,')), p(),
    over ? p(t('U schreef ons: '),veld('zaak.'+over)) : p(), p(),
    p(t('Hier komt de tekst van de brief.')), p(),
    p(t('Met vriendelijke groet,')), p(veld('gemeente'))
  ]};
};

/** A new template starts as a complete letter: changing one is easier than starting empty.
    With the BRP connected, the receiver comes from there. */
export const starter=(brp:boolean):JSONContent=>({type:'doc',content:[
  ...(brp ? [p(veld('ontvanger.naam')), p(veld('ontvanger.adres'))] : [p(t('Jan Jansen')), p(t('Kerkstraat 1')), p(t('1234 AB Demodam'))]), p(), p(veld('vandaag')), p(),
  {type:'heading',attrs:{level:1},content:[t('Uitnodiging voor een hoorzitting')]},
  p(t('Betreft: uw bezwaar tegen besluit '),veld('besluit')), p(),
  brp ? p(veld('ontvanger.aanhef'),t(',')) : p(t('Beste heer Jansen,')), p(),
  p(t('U hebt bezwaar gemaakt tegen ons besluit. Wij nodigen u uit om uw bezwaar mondeling toe te lichten.')), p(),
  {type:'heading',attrs:{level:2},content:[t('Waar en wanneer')]},
  {type:'bulletList',content:[
    {type:'listItem',content:[p({type:'text',text:'Wanneer: ',marks:[{type:'bold'}]},veld('hoorzitting.datum'))]},
    {type:'listItem',content:[p({type:'text',text:'Waar: ',marks:[{type:'bold'}]},veld('hoorzitting.locatie'))]}
  ]},
  p(), p(t('Kunt u niet op dit tijdstip? Neem dan contact op met ons team. Vermeld daarbij het nummer van het besluit. Wij beslissen uiterlijk op '),veld('beslistermijn'),t('.')), p(),
  p(t('Met vriendelijke groet,')), p(t('Team Bezwaar')), p(veld('gemeente'))
]});
