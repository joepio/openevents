# Inburgeren

Van aanmelding door DUO tot het laatste examen, met een brede intake en een persoonlijk plan.
De stappen volgen de VNG-uitleg over de Wet inburgering 2021 en de handreiking naleving. Amsterdam
([TenderNed 388317](https://www.tenderned.nl/aankondigingen/overzicht/388317)) en Hoeksche Waard zochten hier een systeem voor; die stukken zijn niet gebruikt.

- [blueprint.json](blueprint.json): 15 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [inburgering](../../examples/modules/inburgering/)

Klantreizen als test:

- [Asielstatushouder: aanmelding door DUO, intake, plan binnen tien weken, ontzorgen, uren en vijf examens tot ingeburgerd](../../examples/modules/inburgering/tests/b1-route-tot-diploma.json)
- [Gezinsmigrant die niet komt: opnieuw uitnodigen, waarschuwen, hersteltijd, voorstel en besluit door twee mensen, betaling](../../examples/modules/inburgering/tests/boete-als-laatste-middel.json)

## Ontwerpkeuzes

- **Klaar is een berekening.** Zodra uren en examens van de route rond zijn, sluit het traject.
- **Niet verschijnen is eerst een telefoontje.** Pas daarna een waarschuwing.
- **De intake blijft binnen.** Taalschool en DUO zien geen gezin of gezondheid.

## Nog niet gedekt

- Vrijstelling per onderdeel en eerdere diploma's.
- Medeverantwoordelijkheid van de gemeente voor kosten van de cursus.
- Bezwaar vult het besluit nog niet vanzelf in; de inwoner noemt het nummer.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| aanmelden | aanmelden | ontvangst-bevestigen | Woont nieuw in de gemeente | Welkomstbericht | DUO meldt wie moet inburgeren | Nu een eigen invoer | `aangemeld`, **ontbreekt** | inburgering |
| intake | uitnodigen | afspraak | Krijgt een uitnodiging, zo nodig met tolk | Datum, plek en telefoonnummer |  |  | `uitgenodigd`, `niet-verschenen` | inburgering |
| intake | intake | situatie-verkennen | Vertelt over opleiding, gezin en wensen | Gesprek en leerbaarheidstoets |  |  | `leerbaarheid-getoetst`, `intake-gedaan` | inburgering |
| plan | plan | plan-maken | Bespreekt het plan | Plan met route, uren en hulp | Binnen tien weken na inschrijving in de BRP | Wekker | `plan-vastgesteld`, `route-gewijzigd` | inburgering |
| plan | ontzorgen | ondersteunen | Vaste lasten worden een half jaar betaald | Bericht een maand voor het stopt | Alleen voor asielstatushouders | Nu alleen de termijn | **ontbreekt** | inburgering |
| leren | uren | ondersteunen | Volgt lessen en doet mee | Uren in de zaak | Taalschool ziet alleen de eigen cursisten |  | `uren-vastgelegd` | taalschool |
| leren | examens | evalueren | Doet examen | Uitslag in de zaak |  | DUO | `examen-behaald`, `termijn-verlengd`, `ontheven` | duo |
| leren | voortgang | evalueren | Vertelt hoe het gaat | Gesprek elke drie maanden |  | Wekker | `voortgang-besproken` | inburgering |
| leren | waarschuwen | verplichtingen | Komt niet opdagen | Brief: wat, voor wanneer, wie kan helpen |  |  | `gewaarschuwd` | inburgering |
| leren | boete | besluiten | Krijgt soms een boete | Besluit met uitleg | Pas na een waarschuwing, met omstandigheden en door twee mensen | Module betaling | `boete-voorgesteld`, `boete-besloten` | inburgering |
| afronden | klaar | afsluiten | Is ingeburgerd | Felicitatie |  |  | `overgedragen` | inburgering |
| leren | mijn | status-volgen | Kijkt wat er nog moet | Eigen plan, uren en examens |  |  |  | mijn-zaken |
| afronden | cijfers | verantwoorden |  |  | Aantallen per route, zonder namen |  | vraag `overzicht` | inburgering |
| aanmelden | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn, geen inhoud |  |  |  | statuscontact |
| leren | bezwaar | rechtsmiddel | Is het niet eens met het besluit | Uitleg over bezwaar in het bericht | Team bezwaar behandelt het | Module bezwaar | `ingediend` | mijn-zaken |
