# Voorrang op een woning

Van urgentiewijzer tot sleutel. De regels volgen de huisvestingsverordening van Uithoorn 2026, het
proces volgt de uitvraag van Holland Rijnland ([TenderNed 425958](https://www.tenderned.nl/aankondigingen/overzicht/425958)): vooraf checken,
termijn die stilstaat bij een aanvulling, advies door een commissie en verlengen op zoekgedrag.

- [blueprint.json](blueprint.json): 12 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [urgentie](../../examples/modules/urgentie/)

Klantreizen als test:

- [Na geweld: gratis, afgeschermd voor KCC en corporatie; een afwijzingsgrond met hardheidsclausule en een passende woning geweigerd](../../examples/modules/urgentie/tests/geweld-afgeschermd-en-hardheid.json)
- [Medische urgentie: wijzer, leges, termijn die stilstaat, intake, commissie, sober zoekprofiel, geweigerde woning, verlenging en huisvesting](../../examples/modules/urgentie/tests/medisch-met-verlenging.json)

## Ontwerpkeuzes

- **Eerlijk vooraf.** De wijzer zegt nee als het nee is, en laat aanvragen toch toe.
- **Geheim is een leesregel.** Een afgeschermd dossier bestaat voor het KCC niet.
- **Toestemming om te delen telt niet na geweld.** Dan gaat er nooit iets naar een corporatie.

## Nog niet gedekt

- Medisch advies als eigen, afgeschermd stuk.
- Huisgenoten en inkomenscontrole.
- Bezwaar vult het besluit nog niet vanzelf in; de inwoner noemt het nummer.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| oriënteren | wijzer | orienteren | Kijkt of aanvragen zin heeft | Antwoord met redenen; aanvragen mag altijd |  | Urgentiewijzer als vraag | vraag `wijzer` | mijn-zaken |
| aanvragen | aanvragen | aanvragen | Vertelt wat er aan de hand is | Bevestiging | Na geweld een afgeschermd dossier |  | `ingediend`, `ingetrokken` | mijn-zaken |
| aanvragen | leges | betalen | Betaalt | Niet na geweld | Niet betaald: aanvraag vervalt | Module betaling | `betaald`, `vervallen`, `voldaan` | mijn-zaken |
| aanvragen | aanvullen | aanvullen | Stuurt gegevens na | De termijn staat stil |  |  | `aanvulling-gevraagd`, `aangevuld` | urgentie |
| beoordelen | intake | situatie-verkennen | Praat met de gemeente | Gesprek |  |  | `intake-gedaan`, `termijn-verlengd` | urgentie |
| beoordelen | advies | toetsen |  |  | Commissie adviseert |  | `geadviseerd` | urgentiecommissie |
| beoordelen | besluit | besluiten | Hoort of er urgentie komt | Besluit met zoekprofiel | Een ander dan wie het gesprek voerde |  | `besloten` | urgentie |
| zoeken | zoeken | leveren | Reageert op woningen |  | Corporatie legt aanbod en weigering vast | Met toestemming | `woning-aangeboden`, **ontbreekt** | corporatie |
| zoeken | verlengen | verlengen | Heeft nog geen woning | Bericht vier weken voor het einde | Beoordeling op reacties en weigeringen | Wekker | `verlenging-gevraagd`, `verlenging-besloten` | urgentie |
| afronden | stoppen | afsluiten | Weigerde een passende woning, of de tijd is om | Bericht met reden |  |  | `ingetrokken`, `vervallen` | urgentie |
| aanvragen | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn, geen inhoud |  |  |  | statuscontact |
| beoordelen | bezwaar | rechtsmiddel | Is het niet eens met het besluit | Uitleg over bezwaar in het bericht | Team bezwaar behandelt het | Module bezwaar | `ingediend` | mijn-zaken |
