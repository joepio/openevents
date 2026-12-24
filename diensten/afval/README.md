# Grofvuil, afvalpas en milieustraat

Drie kleine diensten met veel verkeer. Grofvuil volgt de uitleg van Den Haag; pas en milieustraat
volgen de uitvraag milieupas van Peel en Maas ([TenderNed 368155](https://www.tenderned.nl/aankondigingen/overzicht/368155)).

- [blueprint.json](blueprint.json): 9 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [afval](../../examples/modules/afval/)

Klantreizen als test:

- [Grofvuil: verkeerd afval, volle dag, wijzigen tot de avond ervoor, herinnering, en melden dat het er nog staat](../../examples/modules/afval/tests/grofvuil-ophalen.json)
- [Een pas per huishouden, een nieuwe pas blokkeert de oude, en betalen vanaf het vierde bezoek](../../examples/modules/afval/tests/pas-en-milieustraat.json)

## Ontwerpkeuzes

- **Nee met een antwoord.** Wie bouwafval opgeeft, hoort meteen waar het wel heen kan.
- **De wagen kent geen namen.** Adres en spullen zijn genoeg.
- **Verhuizen ruimt op.** De oude pas stopt vanzelf.

## Nog niet gedekt

- Plekken per wijk en route; nu een aantal per dag.
- Bewoners die niet in de BRP staan, zoals ondernemers en vakantiehuizen.
- Containers wisselen en betalen per zak.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| oriënteren | wat | orienteren | Vraagt waar iets heen kan | Per soort: ophalen, brengen of eerst melden |  |  | vraag `wat-mag` | mijn-zaken |
| afspraak | afspreken | afspraak | Kiest een dag | Alleen dagen met plek |  |  | `gemaakt`, `gewijzigd`, `geannuleerd`, vraag `dagen` | mijn-zaken |
| afspraak | herinneren | informeren | Zet het buiten | Bericht de dag ervoor |  | Wekker |  | mijn-zaken |
| ophalen | ophalen | leveren | Het is weg |  | Inzamelaar ziet adres en spullen, geen naam |  | `afgehandeld` | inzamelen |
| ophalen | gemist | signaleren | Het staat er nog | Excuus en een nieuwe dag | Taak met voorrang |  | `gemist-gemeld` | mijn-zaken |
| ophalen | afval-team | overdragen |  |  | Team stuurt een wagen |  |  | afval |
| milieustraat | pas | leveren | Vraagt een pas aan | Een per huishouden; een nieuwe blokkeert de oude | Vervalt na een verhuizing | Module verhuizing | `aangevraagd`, `geblokkeerd`, `vervallen` | mijn-zaken |
| milieustraat | bezoek | betalen | Brengt afval weg | Vanaf het vierde bezoek een rekening | De poort leest de pas | Module betaling | `geregistreerd`, **ontbreekt** | milieustraat |
| afspraak | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn, geen inhoud |  |  |  | statuscontact |
