// Presentation metadata only. Never infer dispatch from a document, an action name or a request.
const labels: Record<string,string> = {
  'openevents.brief.aangemaakt':'Brief opgesteld',
  'openevents.brief.gewijzigd':'Nieuwe briefversie opgeslagen',
  'openevents.brief.goedgekeurd':'PDF goedgekeurd',
  'openevents.brief.geregistreerd':'PDF geregistreerd',
  'openevents.brief.gekoppeld':'PDF aan zaak gekoppeld',
  'openevents.brief.verzonden':'Brief verzonden',
  'nl.vng.bezwaar.bezwaar.ingediend':'Bezwaar ingediend',
  'nl.vng.bezwaar.bezwaar.hoorzitting-gepland':'Hoorzitting gepland',
  'nl.vng.bezwaar.bezwaar.gehoord':'Hoorzitting gehouden',
  'nl.vng.bezwaar.bezwaar.besloten':'Beslissing op bezwaar genomen',
  'nl.vng.bezwaar.bezwaar.gronden-aangevuld':'Gronden aangevuld',
  'nl.vng.bezwaar.bezwaar.afgezien-van-horen':'Afgezien van de hoorzitting',
  'nl.vng.bezwaar.bezwaar.verdaagd':'Beslissing verdaagd',
  'nl.vng.bezwaar.bezwaar.nieuw-besluit-genomen':'Nieuw besluit genomen',
  'nl.vng.bezwaar.bezwaar.in-gebreke-gesteld':'In gebreke gesteld',
  'nl.vng.bezwaar.bezwaar.dwangsom-vastgesteld':'Dwangsom vastgesteld',
  'nl.vng.bezwaar.bezwaar.vernietigd':'Beslissing vernietigd door de rechter',
  'nl.vng.openbareruimte.melding.gedaan':'Melding ontvangen',
  'nl.vng.openbareruimte.melding.afgehandeld':'Melding afgehandeld',
  'openevents.sjabloon.aangemaakt':'Sjabloon gemaakt',
  'openevents.sjabloon.gewijzigd':'Sjabloon bijgewerkt',
  'openevents.raadpleging.gestart':'BRP geraadpleegd',
  'openevents.raadpleging.afgerond':'Antwoord van de BRP ontvangen',
  'openevents.notitie.geplaatst':'Notitie',
  'openevents.taak.opgepakt':'Taak opgepakt',
  'openevents.taak.teruggegeven':'Taak teruggegeven',
  'openevents.taak.toegewezen':'Taak toegewezen'
};
export function gebeurtenis(type:string, profileTitle?:string){
  return Object.hasOwn(labels,type)?labels[type]:profileTitle || 'Wijziging vastgelegd';
}
