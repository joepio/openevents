# Evenement organiseren

Van kalender tot evaluatie, met politie, brandweer, GHOR en verkeer in dezelfde zaak. De
opzet volgt de marktconsultatie van Veiligheidsregio Groningen uit 2026 ([TenderNed
439888](https://www.tenderned.nl/aankondigingen/overzicht/439888)), die een gezamenlijke omgeving voor gemeenten en diensten zoekt.

- [blueprint.json](blueprint.json): 14 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [evenementen](../../examples/modules/evenementen/)

Klantreizen als test:

- [C-evenement volgens de marktconsultatie van Veiligheidsregio Groningen (TenderNed 439888): kwaliteitscheck, vier partners in een zaak, vertrouwelijk advies, burgemeester wijkt gemotiveerd af, schouw, evaluatie](../../examples/modules/evenementen/tests/festival-met-partners.json)
- [Klein evenement melden, stilte is toestemming, verbieden met een grond, te laat, botsing op de kalender, advies blijft uit](../../examples/modules/evenementen/tests/melding-verbod-en-termijnen.json)
- [Evenement: te laat en onvolledig aangevraagd; buiten behandeling met uitleg](../../examples/modules/evenementen/tests/te-laat-en-onvolledig.json)

## Ontwerpkeuzes

- **Een zaak, geen mailrondes.** Elke dienst heeft een eigen advies en taak in dezelfde zaak.
- **Vertrouwelijk is een eigen resource.** Zo lekt politie-informatie niet via een verborgen veld naar de behandelaar of organisator.
- **Voorwaarden tellen op.** Het besluit neemt de voorwaarden uit de adviezen over.
- **Stilte is geen ja bij een vergunning,** wel bij een melding.

## Nog niet gedekt

- Tekenen op schaal in een kaart; de plattegrond is een bestand met een vinklijst.
- Geluidsnormen, Bibob en alcoholontheffing als eigen toets.
- Evenementen over gemeentegrenzen en opschaling naar een veiligheidsoverleg.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| oriënteren | check | situatie-verkennen | Wil weten of een vergunning nodig is | Antwoord met uiterste datum, stukken en kosten |  | Zelfde regels als bij het indienen | vraag `check` | mijn-zaken |
| oriënteren | kalender | orienteren | Kijkt of de datum vrij is en zet het evenement erop | Openbare kalender, zonder gegevens van organisatoren | Regionaal overzicht per gemeente en categorie |  | `vooraangekondigd`, vraag `kalender` | mijn-zaken |
| aanvragen | aanvragen | aanvragen | Vult een formulier in en uploadt stukken | Hoort meteen wat er mist |  | Controle op stukken en op de plattegrond | `aangevraagd` | mijn-zaken |
| aanvragen | aanvullen | aanvullen | Vult aan binnen twee weken | Lijst van wat er mist |  | Beslistermijn staat stil | `aangevuld`, `buiten-behandeling` | mijn-zaken |
| besluiten | klein | besluiten | Meldt een klein evenement | Hoort hij niets, dan mag het | Verbieden kan een paar dagen, met een grond | Wekker | `verboden`, `melding-akkoord` | evenementen |
| adviseren | indelen | beoordelen |  |  | Risicoscan geeft A, B of C; afwijken met motivering |  | `gecontroleerd` | evenementen |
| adviseren | adviseren | toetsen |  |  | Diensten adviseren tegelijk en zien elkaars advies; een vertrouwelijke toelichting ziet alleen de burgemeester | Adviestermijn met signaal | `uitgebracht`, `adviestermijn-verstreken` | advies-geven |
| adviseren | verdagen | termijn-bewaken | Hoort dat het langer duurt | Bericht met nieuwe datum | Een keer, nooit tot na het evenement |  | `verdaagd` | evenementen |
| besluiten | besluit | besluiten | Krijgt de vergunning met voorwaarden | Besluit met alle voorwaarden | Afwijken van een negatief advies vraagt een motivering; bij C besluit de burgemeester |  | `besloten` | burgemeester |
| besluiten | leges | betalen | Betaalt de leges | Betaaltaak |  | Gedeelde module betaling | `gevraagd` | mijn-zaken |
| uitvoeren | schouw | toetsen | Laat het terrein zien | Punten om op te lossen | Toezicht of brandweer legt vast |  | `geschouwd` | advies-geven |
| uitvoeren | afgelasten | intrekken | Het gaat niet door | Knop in de zaak | Partners krijgen bericht |  | `afgelast`, `ingetrokken` | mijn-zaken |
| evalueren | evaluatie | evalueren |  |  | Verslag, incidenten en punten voor volgend jaar | Wekker op het eind | `geweest`, `geevalueerd` | evenementen |
| besluiten | bezwaar | rechtsmiddel | Organisator of omwonende is het niet eens | Uitleg bij het besluit |  |  | **ontbreekt** |  |
