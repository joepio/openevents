# Schade door de gemeente

Iemand rijdt een band kapot in een gat in de weg. Wat moet die persoon bewijzen, wat wist de
gemeente al en wie betaalt? Het proces volgt de uitleg van Den Haag; de grens voor de verzekeraar
komt uit een uitvraag voor een aansprakelijkheidsverzekering ([TenderNed 444196](https://www.tenderned.nl/aankondigingen/overzicht/444196)).

- [blueprint.json](blueprint.json): 12 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [schade](../../examples/modules/schade/)

Klantreizen als test:

- [Kapotte velg door een gat dat al gemeld was: bewijs, onderzoek door de beheerder, voorstel, betwisting, hoger aanbod en uitbetaling](../../examples/modules/schade/tests/gat-in-de-weg.json)
- [Letsel gaat naar de verzekeraar, die pas dan de claim ziet; omzetschade gaat naar nadeelcompensatie](../../examples/modules/schade/tests/letsel-en-omzet.json)

## Ontwerpkeuzes

- **De gemeente zoekt zelf wat zij al wist.** De inwoner hoeft niet te bewijzen dat er een melding was.
- **De beheerder beoordeelt de weg, niet de persoon.** Bedrag, naam en letsel ziet die niet.
- **Afwijzen vraagt een antwoord.** Waren er meldingen, dan moet de motivering daarop ingaan.

## Nog niet gedekt

- Wettelijke rente en smartengeld.
- Schade door de gemeente bij bedrijven met verrekening van btw.
- Verhalen van schade die de gemeente zelf lijdt.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| melden | melden | aanvragen | Heeft schade | Meteen een nummer en een datum | Meldingen van die plek komen er vanzelf bij | Module openbareruimte | `ingediend`, `ingetrokken` | mijn-zaken |
| melden | doorverwijzen | doorverwijzen | Mist omzet door wegwerk | Uitleg over nadeelcompensatie |  |  | **ontbreekt** | mijn-zaken |
| melden | bewijs | aanvullen | Stuurt foto's en rekeningen | Taak met wat er ontbreekt |  |  | `gegevens-gevraagd`, `aangevuld` | schade |
| onderzoeken | uitzetten | overdragen |  |  | Schadeteam vraagt de beheerder van de plek |  | `onderzoek-gevraagd` | schade |
| onderzoeken | onderzoek | beoordelen |  |  | Beheerder legt gebrek en laatste inspectie vast, zonder bedrag of naam |  | `onderzocht` | beheer |
| beoordelen | verzekeraar | overdragen |  |  | Letsel en schade boven het eigen risico |  | `verzekeraar-gevraagd` | schade |
| beoordelen | oordeel | beoordelen |  |  | Verzekeraar geeft een oordeel |  | `verzekeraar-geantwoord` | verzekeraar |
| beoordelen | voorstel | besluiten | Leest wat de gemeente vindt | Standpunt met reden en bedrag | Waren er meldingen, dan moet de uitleg daarover gaan |  | `voorstel-gedaan` | schade |
| beoordelen | reageren | rechtsmiddel | Gaat akkoord of legt uit waarom niet | Uitleg over de rechter |  |  | `voorstel-beantwoord` | mijn-zaken |
| afronden | betalen | uitbetalen | Krijgt geld |  |  | Module uitbetaling | `uitgevoerd` | financien |
| afronden | sluiten | afsluiten | Blijft het oneens | Brief met het laatste standpunt |  |  | `afgesloten` | schade |
| melden | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn, geen inhoud |  |  |  | statuscontact |
