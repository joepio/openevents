import type {JSONContent} from '@tiptap/core';
const t=(text:string):JSONContent=>({type:'text',text});
const veld=(naam:string):JSONContent=>({type:'veld',attrs:{naam}});
const p=(...content:JSONContent[]):JSONContent=>content.length?{type:'paragraph',content}:{type:'paragraph'};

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
