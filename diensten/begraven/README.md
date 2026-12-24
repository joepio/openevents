# Overlijden, uitvaart en graf

Van aangifte van overlijden tot het graf dat na twintig jaar verlengd kan worden. De regels voor
begraafplaats en graf volgen de beheersverordening van Opsterland 2024.

- [blueprint.json](blueprint.json): 14 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [begraven](../../examples/modules/begraven/)

Klantreizen als test:

- [Graf uitgeven, overlijden, verlof, boeken binnen de wettelijke termijn, overschrijven aan de kinderen, aankondiging, verlenging en gedenkteken](../../examples/modules/begraven/tests/begrafenis-en-grafrecht.json)
- [Niet-natuurlijk overlijden: vrijgave door de officier, uitstel door de burgemeester, crematie; en een graf dat pas na aankondiging vervalt](../../examples/modules/begraven/tests/niet-natuurlijk-en-uitstel.json)

## Ontwerpkeuzes

- **Overlijden werkt door.** Het verlof zet de datum in de demo-BRP en opent een taak voor het graf van de overledene.
- **Een graf vervalt nooit vanzelf.** Er belt altijd iemand.
- **De begraafplaats ziet geen doodsoorzaak.**

## Nog niet gedekt

- Uitvaart door de gemeente als niemand die regelt.
- Ruimen, as bijzetten en kindergraven.
- Andere modules, zoals bijstand en gpk, reageren nog niet op een overlijden.
- Kloktijden zijn UTC.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| aangeven | aangeven | aanvragen | Verliest iemand | De uitvaartondernemer regelt de aangifte |  | BRP | `aangegeven` | uitvaart |
| aangeven | vrijgave | toetsen | Moet soms wachten | Uitleg waarom | Officier geeft vrij bij een niet-natuurlijke dood |  | `vrijgegeven` | officier |
| aangeven | verlof | besluiten | Hoort vanaf wanneer de uitvaart kan | Vroegste en laatste dag | Burgerzaken maakt de akte op en geeft verlof | BRP | `verlof-verleend`, vraag `termijn` | overlijden |
| uitvaart | uitstel | verlengen | Heeft meer tijd nodig |  | Burgemeester beslist |  | `uitstel-verleend` | uitstel |
| uitvaart | boeken | afspraak | Kiest dag en tijd | Bevestiging | Geen dubbele tijden; uiterlijk de werkdag ervoor voor 12 uur |  | `geboekt` | uitvaart |
| uitvaart | uitvoeren | leveren | Neemt afscheid | Daarna een bericht over wat er nog moet | Begraafplaats maakt het graf klaar |  | `uitgevoerd` | begraafplaats |
| graf | uitgeven | aanvragen | Kiest een graf voor 20 of 30 jaar | Betaalverzoek |  | Module betaling | `aangevraagd`, `betaald` | mijn-zaken |
| graf | steen | aanvragen | Wil een gedenkteken | Maten direct gecontroleerd |  |  | `bedekking-gevraagd` | mijn-zaken |
| graf | steen-besluit | besluiten | Hoort of het mag |  |  |  | `bedekking-besloten` | begraafplaats |
| later | overschrijven | wijzigen | Neemt het graf over |  | Taak ontstaat als de rechthebbende overlijdt |  | `overgeschreven` | begraafplaats |
| later | aankondigen | informeren | Hoort dat het recht afloopt | Bericht een jaar vooraf |  | Wekker | `medegedeeld` | begraafplaats |
| later | verlengen | verlengen | Verlengt met tien jaar | Betaalverzoek |  |  | `verlenging-gevraagd` | mijn-zaken |
| later | vervallen | afsluiten | Doet afstand |  | Nooit vanzelf: iemand belt de familie |  | `vervallen` | begraafplaats |
| graf | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn, geen inhoud |  |  |  | statuscontact |
