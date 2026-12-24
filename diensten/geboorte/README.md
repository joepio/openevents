# Een kind krijgen

Erkennen, aangifte doen, de achternaam kiezen en inschrijven. De termijnregels volgen de uitleg van
de Rijksoverheid. Digitale aangifte met een verklaring van de verloskundige komt ook terug in de uitvragen
burgerzaken van Noordwijk ([TenderNed 358740](https://www.tenderned.nl/aankondigingen/overzicht/358740)) en Vlaardingen.

- [blueprint.json](blueprint.json): 9 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [geboorte](../../examples/modules/geboorte/)

Klantreizen als test:

- [Erkenning voor de geboorte met toestemming, verklaring van de verloskundige, aangifte over een lang weekend, samen de achternaam kiezen, inschrijving in de BRP en een tweede kind](../../examples/modules/geboorte/tests/erkenning-en-digitale-aangifte.json)
- [Aangifte in een andere gemeente, zonder andere ouder, te laat en dubbel](../../examples/modules/geboorte/tests/te-laat-of-andere-gemeente.json)

## Ontwerpkeuzes

- **De verloskundige is de bron.** Ouders typen geen geboortetijd over.
- **Niemand kiest alleen.** Een achternaam telt pas als beide ouders ja zeggen.
- **Wat de overheid regelt, staat in het bericht.** Kinderbijslag komt vanzelf.

## Nog niet gedekt

- Tijdstippen zijn UTC; een geboorte rond middernacht krijgt zo soms de verkeerde datum.
- Prenatale erkenning bij een notaris, buitenlandse akten en geheimhouding van het adres.
- Terugmelding aan het Openbaar Ministerie is een taak zonder koppeling.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| voor de geboorte | erkennen | aanvragen | Is niet getrouwd en wil het kind erkennen | Online vragen | Leeftijd en relatie uit de BRP | BRP | `gemeld` | mijn-zaken |
| voor de geboorte | toestemming | informeren | Moeder geeft toestemming | Taak voor de moeder |  |  | `toegestemd` | mijn-zaken |
| voor de geboorte | erkenning | beoordelen | Hoort dat het geregeld is | Bericht aan allebei |  |  | `besloten` | geboorte |
| aangeven | verklaring | gegevens-ophalen | Het kind is geboren | Felicitatie met de laatste dag voor aangifte | Verloskundige geeft de verklaring rechtstreeks af |  | `afgegeven`, vraag `termijn` | geboortezorg |
| aangeven | aangifte | aanvragen | Vult voornamen en achternaam in | De rest staat er al |  |  | `gedaan` | mijn-zaken |
| aangeven | naam | informeren | Andere ouder bevestigt de achternaam | Taak | Volgend kind krijgt dezelfde naam |  | `naam-bevestigd` | mijn-zaken |
| inschrijven | akte | besluiten | Kind staat ingeschreven | Bericht met wat er vanzelf gaat | Ambtenaar maakt de akte op | BRP | `ingeschreven`, `geweigerd`, **ontbreekt** | geboorte |
| daarna | afschrift | leveren | Bestelt een afschrift | Betaalverzoek |  | Module betaling | `afschrift-gevraagd` | mijn-zaken |
| aangeven | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn, geen inhoud |  |  |  | statuscontact |
