# Een horecazaak beginnen

Vergunning voor een café, restaurant, slijterij of sportkantine, met alles wat daarna komt: nieuwe
leidinggevenden, schorsen, intrekken en een ontheffing voor het dorpsfeest. De eisen komen uit de Alcoholwet.

- [blueprint.json](blueprint.json): 14 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [horeca](../../examples/modules/horeca/)

Klantreizen als test:

- [Café: eisen vooraf, leges, politie en Bibob, besluit door de burgemeester, leidinggevenden wijzigen en schorsen](../../examples/modules/horeca/tests/cafe-van-aanvraag-tot-schorsing.json)
- [Vergunning vervalt als de zaak niet opengaat, en een ontheffing voor het dorpsfeest](../../examples/modules/horeca/tests/niet-geopend-en-feest.json)

## Ontwerpkeuzes

- **Fouten vooraf, niet na acht weken.** Leeftijd, sociale hygiëne en oppervlakte worden bij het indienen gecontroleerd.
- **De burgemeester klikt zelf.** Vergunningen bereidt voor.
- **Hergebruik van toetsen en betalen.** Horeca heeft daar geen eigen code voor.

## Nog niet gedekt

- Aparte exploitatievergunning, terras en sluitingstijden per gemeente.
- Controle in het Register sociale hygiëne en de KVK.
- Vervallen na een jaar sluiting nadat de zaak al open was.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| aanvragen | aanvragen | aanvragen | Vraagt een vergunning aan | Fouten direct zichtbaar: leeftijd, sociale hygiëne, oppervlakte |  |  | `aangevraagd` | ondernemen |
| aanvragen | leges | betalen | Betaalt |  |  | Module betaling | `betaald`, `voldaan` | ondernemen |
| toetsen | politie | toetsen |  |  | Politie kijkt naar openbare orde en levensgedrag | Module toetsen | `getoetst`, `uitgevoerd` | politie |
| toetsen | bibob | toetsen | Levert soms gegevens over geld aan |  | Bibob-toets door een eigen team | Module toetsen | `uitgevoerd`, **ontbreekt** | bibob |
| besluiten | besluit | besluiten | Hoort of het mag | Besluit met voorschriften | De burgemeester besluit; weigeren pas na een voornemen |  | `besloten` | burgemeester |
| gebruiken | openen | verplichtingen | Meldt de opening |  | Niet open binnen zes maanden: de vergunning vervalt | Wekker | `in-gebruik-genomen`, `vervallen` | ondernemen |
| gebruiken | leiding | wijzigen | Meldt een nieuwe leidinggevende | Mag met de bevestiging al werken | Vergunningen beoordeelt |  | `leidinggevenden-gemeld` | ondernemen |
| gebruiken | leiding-besluit | beoordelen | Hoort of de leidinggevende erbij komt |  | Drie weigeringen in twee jaar: kijken of de vergunning weg moet |  | `wijziging-besloten` | vergunningen |
| handhaven | schorsen | besluiten | Mag tijdelijk niet schenken | Besluit met einddatum | Hoogstens twaalf weken | Wekker | `geschorst`, `schorsing-beeindigd`, `ingetrokken` | burgemeester |
| handhaven | controle | beoordelen |  |  | Toezichthouder ziet of de zaak open mag en wie leiding geeft | Module toezicht | **ontbreekt** | horeca-toezicht |
| aanvragen | feest | aanvragen | Wil schenken op een feest | Ontheffing voor hoogstens twaalf dagen |  |  | `aangevraagd` | ondernemen |
| besluiten | feest-besluit | besluiten | Krijgt de ontheffing | Bericht |  |  | `besloten` | vergunningen |
| aanvragen | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn, geen inhoud |  |  |  | statuscontact |
| besluiten | bezwaar | rechtsmiddel | Is het niet eens met het besluit | Uitleg over bezwaar in het bericht |  |  | **ontbreekt** |  |
