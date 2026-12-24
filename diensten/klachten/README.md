# Klacht over de gemeente

Een klacht over hoe iemand is behandeld, van telefoontje tot verbetering. De eisen komen
uit de Awb en uit de marktconsultatie van Venlo ([TenderNed 261789](https://www.tenderned.nl/aankondigingen/overzicht/261789)), die ook
rappel, managementinformatie en leren van klachten vraagt.

- [blueprint.json](blueprint.json): 13 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [klachten](../../examples/modules/klachten/)

Klantreizen als test:

- [Klacht over een baliemedewerker: bellen helpt niet, onderzoek door een ander, reactie, horen, verdagen, gegrond, verbetering en jaarcijfers](../../examples/modules/klachten/tests/bejegening-hoor-en-verbetering.json)
- [Klacht intrekken: alleen de klager, en open taken vervallen](../../examples/modules/klachten/tests/intrekken.json)
- [Klacht via het KCC die na een telefoontje klaar is, een te oude klacht, en een bezwaar dat als klacht binnenkwam](../../examples/modules/klachten/tests/opgelost-of-geen-klacht.json)

## Ontwerpkeuzes

- **Een klacht is pas klaar als er iets is verbeterd.** De verbetering is een taak voor de afdeling, met een datum.
- **Status zonder inhoud.** Het KCC ziet niet waar een klacht over gaat; bij collega's is dat gevoelig.
- **Doorsturen in plaats van afwijzen.** Een bezwaar dat als klacht binnenkomt, krijgt een eigen uitkomst.

## Nog niet gedekt

- Doorsturen maakt nog geen bezwaar of melding aan in de andere module.
- Klachten over een wethouder of raadslid (ander bestuursorgaan).
- Verder uitstel met instemming van de klager.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| indienen | indienen | aanvragen | Vertelt wat er gebeurde | Formulier, telefoon, balie of brief | KCC schrijft een klacht op voor de inwoner |  | `ingediend` | mijn-zaken |
| indienen | ontvangst | ontvangst-bevestigen | Weet dat de klacht binnen is | Bericht met nummer en datum |  |  | `verstuurd` | mijn-zaken |
| oplossen | toewijzen | overdragen |  |  | Coördinator kiest iemand die er niet bij betrokken was |  | `toegewezen` | klachten |
| oplossen | geen-klacht | doorverwijzen | Diende iets anders in dan een klacht | Uitleg en doorsturen |  |  | `doorgestuurd`, `niet-in-behandeling` | klachten |
| oplossen | bellen | contact | Wordt gebeld en kiest of het is opgelost | Voorstel in de zaak | Behandelaar zoekt eerst een oplossing |  | `oplossing-voorgesteld`, `oplossing-beantwoord` | klacht-behandelen |
| onderzoeken | reactie | beoordelen |  |  | Betrokken medewerker vertelt zijn kant |  | `gereageerd` | betrokken-medewerker |
| onderzoeken | horen | afspraak | Vertelt het verhaal, of ziet daarvan af | Uitnodiging | Verslag van het gesprek |  | `hoorzitting-gepland`, `gehoord` | klacht-behandelen |
| onderzoeken | verlengen | termijn-bewaken | Hoort dat het langer duurt | Bericht | Een keer vier weken; rappel een week vooraf | Wekkers | `verdaagd` | klacht-behandelen |
| afhandelen | afhandelen | besluiten | Leest wat er is gevonden en wat er verandert | Brief met de weg naar de ombudsman |  |  | `afgehandeld` | klacht-behandelen |
| indienen | intrekken | intrekken | Trekt de klacht in | Knop in de zaak |  |  | `ingetrokken` | mijn-zaken |
| leren | verbeteren | evalueren | Hoort wat er is verbeterd | Bericht als het klaar is | Afdeling voert de verbetering uit | Taak in de werkvoorraad | `maatregel-uitgevoerd` | klachten |
| leren | jaarcijfers | evalueren |  | Openbare cijfers zonder namen | Bestuur krijgt cijfers per soort en afdeling |  | vraag `jaarverslag` | klachten |
| onderzoeken | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en datum, niet de inhoud |  |  |  | statuscontact |
