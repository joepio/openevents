# Vervoer naar school

Voor kinderen die te ver van een geschikte school wonen of niet zelf kunnen reizen. De regels
volgen de verordening van Zaanstad 2026. De test met twee adressen volgt de casus Onderwijs uit de
marktverkenning van Dijk en Waard ([TenderNed 289848](https://www.tenderned.nl/aankondigingen/overzicht/289848)).

- [blueprint.json](blueprint.json): 13 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [leerlingenvervoer](../../examples/modules/leerlingenvervoer/)

Klantreizen als test:

- [Speciaal onderwijs met een schema over twee adressen: taxi en zelf rijden, ritlijst, afmelden, te laat afmelden, declareren en schorsen](../../examples/modules/leerlingenvervoer/tests/twee-adressen-taxi-en-zelf-rijden.json)
- [Aanvulling en verdagen, eigen bijdrage, afwijzing binnen zes kilometer, en een verhuizing die het vervoer opnieuw laat bekijken](../../examples/modules/leerlingenvervoer/tests/verhuisd-en-afgewezen.json)

## Ontwerpkeuzes

- **Een beslisboom, drie gebruikers.** Ouder, medewerker en besluit rekenen met dezelfde functie.
- **Schema per dagdeel.** Daaruit volgen ritlijst en vergoeding vanzelf.
- **Afwijken mag, met een reden.** Het advies blijft in de zaak staan.

## Nog niet gedekt

- Afstand en reistijd vult de ouder in; een routeplanner is niet gekoppeld.
- Schoolvakanties tellen niet mee in de ritlijst.
- Meerdere kinderen in een aanvraag.
- Bezwaar vult het besluit nog niet vanzelf in; de inwoner noemt het nummer.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| oriënteren | check | orienteren | Vraagt zich af of er recht op vervoer is | Antwoord met reden, zonder in te loggen |  | Beslisboom als vraag | vraag `advies` | mijn-zaken |
| aanvragen | aanvragen | aanvragen | Vult school, afstand en schema in | Kinderen uit de BRP; per dagdeel wie rijdt |  | BRP en BAG | `ingediend`, `ingetrokken` | mijn-zaken |
| aanvragen | aanvullen | aanvullen | Levert gegevens na | Taak met wat er ontbreekt |  |  | `aanvulling-gevraagd`, `aangevuld` | leerlingenvervoer |
| besluiten | besluit | besluiten | Hoort welk vervoer het wordt | Besluit met uitleg | Afwijken van het advies mag met een reden; acht weken, een keer zes erbij | Beslisboom | `besloten`, `verdaagd` | leerlingenvervoer |
| besluiten | bijdrage | betalen | Betaalt soms een deel zelf | Betaalverzoek |  | Module betaling |  | mijn-zaken |
| rijden | ritlijst | leveren | Wordt opgehaald |  | Vervoerder krijgt een ritlijst per dag | Ritlijst als vraag | vraag `ritlijst` | vervoerder |
| rijden | afmelden | wijzigen | Kind is ziek | Rit afmelden tot de avond ervoor | De rit verdwijnt van de ritlijst |  | `afgemeld`, `schema-gewijzigd` | mijn-zaken |
| rijden | declareren | uitbetalen | Rijdt zelf | Kilometers per maand declareren | Elke ouder declareert de eigen ritten | Module uitbetaling | `gedeclareerd` | mijn-zaken |
| rijden | gedrag | verplichtingen | Kind misdraagt zich in de taxi | Eerst een waarschuwing | Vervoerder meldt; schorsen hoogstens vier weken |  | `gedrag-gemeld` | vervoerder |
| rijden | schorsen | besluiten | Moet zelf rijden | Bericht met einddatum |  | Wekker | `geschorst`, `hervat` | leerlingenvervoer |
| afronden | einde | afsluiten | Schooljaar is voorbij |  | Stopt vanzelf op 31 juli; na een verhuizing kijkt iemand opnieuw | Module verhuizing | `gestopt` | leerlingenvervoer |
| aanvragen | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn, geen inhoud |  |  |  | statuscontact |
| besluiten | bezwaar | rechtsmiddel | Is het niet eens met het besluit | Uitleg over bezwaar in het bericht | Team bezwaar behandelt het | Module bezwaar | `ingediend` | mijn-zaken |
