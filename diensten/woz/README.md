# WOZ-waarde en gemeentelijke belastingen

De jaarlijkse aanslag, betalen in termijnen en bezwaar tegen de waarde. De eisen komen uit de
uitvraag van Helmond voor een belastingapplicatie ([TenderNed 396950](https://www.tenderned.nl/aankondigingen/overzicht/396950)).

- [blueprint.json](blueprint.json): 10 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [woz](../../examples/modules/woz/)

Klantreizen als test:

- [WOZ-bezwaar: alleen het onbestreden deel betalen, bellen, hoorgesprek, taxatie door een ander team, uitspraak en verrekening](../../examples/modules/woz/tests/bezwaar-taxatie-en-uitspraak.json)
- [Bezwaar door een gemachtigde zonder machtiging, een te laat bezwaar dat ambtshalve helpt met geld terug, en een betalingsregeling die stopt](../../examples/modules/woz/tests/gemachtigde-te-laat-en-in-termijnen.json)

## Ontwerpkeuzes

- **Bellen voor papier.** De eerste taak bij een bezwaar is een telefoontje.
- **De taxateur ziet geen naam.** De waarde hangt niet af van wie er vraagt.
- **Betalen volgt het besluit.** Elke uitspraak past de rekening vanzelf aan.

## Nog niet gedekt

- Kwijtschelding is een eigen dienst.
- Proceskostenvergoeding uitbetalen; het bedrag wordt vastgelegd.
- Invordering na de aanmaning (dwangbevel).
- Heffing per container of per bezoek.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| ontvangen | aanslag | informeren | Krijgt de aanslag | Waarde, bedrag en met welke verkopen is vergeleken | Minstens drie vergelijkbare verkopen | Waardering komt van buiten | `opgelegd`, **ontbreekt** | belastingen |
| betalen | betalen | betalen | Betaalt | Betaalverzoek |  | Module betaling | `betaald`, `aangemaand`, `voldaan` | mijn-zaken |
| betalen | termijnen | betalen | Betaalt liever in delen | Zelf regelen tot 10 termijnen | Stopt bij een gemiste termijn, met verwijzing naar hulp |  | `gevraagd`, `termijn-betaald`, `gestopt` | mijn-zaken |
| bezwaar | indienen | rechtsmiddel | Vindt de waarde te hoog | Gratis; betwist deel hoeft nog niet betaald |  |  | `ingediend`, `machtiging-aangeleverd`, `ingetrokken` | mijn-zaken |
| bezwaar | bellen | contact | Praat over de woning | De gemeente belt eerst | Voorstel kan meteen |  | `gebeld`, `gehoord` | belastingen |
| bezwaar | voorstel | informeren | Kiest of het voorstel goed is |  |  |  | `voorstel-beantwoord` | mijn-zaken |
| bezwaar | taxeren | beoordelen |  |  | Taxateur kijkt opnieuw en ziet geen naam |  | `getaxeerd` | taxeren |
| uitspraak | uitspraak | besluiten | Leest de uitspraak | Uitleg en beroep bij de rechtbank | In hetzelfde kalenderjaar |  | `uitspraak-gedaan`, `ambtshalve-verminderd` | belastingen |
| uitspraak | verrekenen | uitbetalen | Krijgt geld terug of een lagere rekening |  | Gaat vanzelf | Module betaling | `terugbetaald` | belastingen |
| ontvangen | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn, geen inhoud |  |  |  | statuscontact |
