# Ontvangst van een bezwaar · procespakket 1.0.0

Een inwoner dient bezwaar in en krijgt een schriftelijke ontvangstbevestiging.
Hoe ziet een behandelaar of de brief ook echt de deur uit is? Dit pakket
onderscheidt een **bericht in het dossier** van een **bevestigde overdracht
aan een verzenddienst**. Ook het tweede bewijst nog geen bezorging bij de inwoner.

## Werkafspraak

**BZ-DEMO-SLA-01 is een fictieve serviceafspraak voor deze demonstratie.**
Verstuur de ontvangstbevestiging zodra die klaar is, uiterlijk 336 uur na
ontvangst (14 × 24 uur). Waarschuw het team als er 24 uur of minder over is en
er nog geen verzendbewijs is. Precies op de grens is op tijd; een seconde later
niet meer. Ontbrekende gronden stoppen deze klok niet. Een technische storing
ook niet. Alle tijden zijn UTC. Dit is geen Nederlandse wettelijke termijn,
geen bestaand gemeentelijk beleid en geen juridisch beoordeelde implementatie.

1. De inwoner dient een fictief bezwaar in. De bestaande
   [module](../../../examples/modules/bezwaar/) registreert de ontvangst en
   stelt een bericht voor de indiener op, ook als de gronden nog ontbreken.
2. De klok begint bij **ontvangst**, niet bij de eerste verzendpoging. Het
   regel-ID, de pakketversie, de uiterste tijd en het bericht-ID horen bij die
   verplichting. Herbereken oude verplichtingen niet met nieuwe regels.
3. De verzenddienst aanvaardt de overdracht en geeft een bewijs voor dit
   bericht terug. Bij een storing blijft de verzending open. Slaagt een
   volgende poging na de termijn, dan is de bevestiging verzonden én te laat.

| Scenario | Wat toetst het voor BZ-DEMO-SLA-01? |
|---|---|
| B1 · volledig | Direct verzenden mag; de juiste inwoner en zaak staan op de bevestiging. |
| B2 · onvolledig | De module registreert een onvolledige zaak. De ontvangstbevestiging gaat op de uiterste tijd alsnog op tijd uit. |
| B3 · storing | Geen vals verzendbewijs; waarschuwing en overschrijding vanaf de juiste grens; de late bevestiging blijft herkenbaar. |

## Draaien en beoordelen

Vanaf de root (Node 20 of hoger, geen installatie of netwerk nodig):

```sh
node --test processen/bezwaar/v1/scenarios.test.mjs
```

[Regels en geldigheid](regels.json) → [leesbare scenario's](scenarios.json) →
[uitvoerbare voorbeelden](scenarios.test.mjs). De tests roepen de echte
`verwerk`- en `reageer`-haken aan met een fictief dossier en vaste klok. Daarna
toetsen ze het [contract voor verzendbewijs](ontvangst.mjs) met een
gesimuleerde verzenddienst. De bestaande module noemt haar bericht
`bericht.verstuurd`; dat is hier **geen** transportbevestiging.

Dit is een moduletest, geen bewijs van verzending in productie. Hij start
geen OpenEvents-server en test geen autorisatie, post, SMTP of DemoStack. De
[HTTP/WASM-test](../../../crates/openevents-server/tests/modules.rs) en de
[bestaande ketentests](../../../ketentests/) hebben een andere scope. Voor een
echte ketentest: voer dezelfde drie scenario's uit via HTTP, laat een
verzendadapter het bewijs en het tijdstip aanleveren en lees de tijdigheid uit
het dossier. Toon een ontbrekende adapter als **niet gemeten**, niet als groen.

Voor een volgend proces: laat de behandelaar de uitzonderingen beschrijven en
de jurist de bronnen en de status toetsen. Noteer per regel of deze uit
wetgeving, lokaal beleid of een serviceafspraak komt. Geef bij een echte regel
de concrete bronversie en ingangsdatum, de verantwoordelijke beoordelaar en
diens besluit. Publiceer gewijzigde betekenis in een nieuwe pakketversie met
bijbehorende scenario's; overschrijf niet stilzwijgend het vorige dossier.
