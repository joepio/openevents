# Inkomenstoeslag en bijzondere bijstand

Twee regelingen voor mensen met weinig geld in een proces. De toeslag volgt de verordening van
Nijmegen 2026. Wie al drie jaar bijstand heeft, hoeft niets aan te vragen.

- [blueprint.json](blueprint.json): 10 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [minima](../../examples/modules/minima/)

Klantreizen als test:

- [Bijzondere bijstand: bewijs opvragen, draagkracht, eerst de zorgverzekeraar, een lening voor een koelkast en een voorstel dat terugkomt](../../examples/modules/minima/tests/bijzondere-bijstand.json)
- [Inkomenstoeslag op aanvraag en zonder aanvraag na drie jaar bijstand, eens per twaalf maanden](../../examples/modules/minima/tests/inkomenstoeslag.json)

## Ontwerpkeuzes

- **Geven zonder te vragen.** Wat de gemeente al weet, hoeft niemand aan te vragen.
- **Dezelfde berekening vooraf en bij het besluit.**
- **Een lening heet een lening.** Dat staat in de eerste zin van het besluit.

## Nog niet gedekt

- Automatisch alle rechthebbenden zoeken; nu start een medewerker de toeslag per persoon.
- Terugbetalen van een lening.
- Kinderopvang, sport en cultuur, en de collectieve zorgverzekering.
- Bezwaar vult het besluit nog niet vanzelf in; de inwoner noemt het nummer.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| oriënteren | check | orienteren | Vraagt zich af waar recht op is | Bedrag en uitleg, zonder iets op te slaan |  | Berekening als vraag | vraag `berekening` | mijn-zaken |
| aanvragen | aanvragen | aanvragen | Vult inkomen, vermogen en kosten in | Bevestiging met datum |  |  | `ingediend`, `ingetrokken` | mijn-zaken |
| aanvragen | ambtshalve | signaleren | Hoeft niets te doen | Krijgt bericht dat er geld komt | Medewerker start de toeslag vanuit de bijstand | Module bijstand | `ambtshalve-gestart` | minima |
| aanvragen | aanvullen | aanvullen | Stuurt bewijs na | Taak met wat er ontbreekt |  |  | `aanvulling-gevraagd`, `aangevuld` | minima |
| besluiten | beoordelen | beoordelen |  |  | Voorstel met de berekening ernaast |  | `voorgesteld` | minima |
| besluiten | besluiten | besluiten | Leest hoeveel het wordt en waarom | Besluit in gewone taal | Een ander besluit |  | `besloten` | minima |
| uitbetalen | betalen | uitbetalen | Krijgt geld |  |  | Module uitbetaling | `uitgevoerd` | financien |
| uitbetalen | opnieuw | verlengen | Hoort na een jaar dat het weer kan | Bericht |  | Wekker |  | mijn-zaken |
| aanvragen | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn, geen inhoud |  |  |  | statuscontact |
| besluiten | bezwaar | rechtsmiddel | Is het niet eens met het besluit | Uitleg over bezwaar in het bericht | Team bezwaar behandelt het | Module bezwaar | `ingediend` | mijn-zaken |
