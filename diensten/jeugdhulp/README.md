# Hulp voor een kind of jongere

Een ouder of jongere vraagt hulp, of een arts of rechter verwijst. De test met gescheiden
ouders volgt de casus uit de marktverkenning van Dijk en Waard ([TenderNed 289848](https://www.tenderned.nl/aankondigingen/overzicht/289848)):
een jongere van zeventien die niet wil dat een ouder meeleest, en ouders die elk alleen het eigen verhaal zien.

- [blueprint.json](blueprint.json): 15 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [jeugdhulp](../../examples/modules/jeugdhulp/)

Klantreizen als test:

- [Hulpvraag bij gescheiden ouders: elk een eigen verhaal, familieplan, verslag dat beide ouders en het kind van dertien tekenen, besluit, start en evaluatie](../../examples/modules/jeugdhulp/tests/gescheiden-ouders-en-tekenen.json)
- [Verwijzing door de huisarts voor een jongere van zeventien, die zelf kiest wie meeleest, een afgeschermde zorgmelding en een plan voor na de achttiende verjaardag](../../examples/modules/jeugdhulp/tests/zeventien-via-de-huisarts.json)

## Ontwerpkeuzes

- **Een eigen verhaal is een eigen resource.** Verbergen kan dan niet per ongeluk misgaan.
- **Inzage intrekken haalt de ouder uit de zaak.** Ook berichten, documenten en de hulp volgen die regel.
- **De verwijzer ziet niets terug.** Terugkoppelen kan alleen met toestemming.

## Nog niet gedekt

- Gezagsregister: de module gaat uit van gezag bij beide ouders in de BRP.
- Berichten met aanbieders (iJw), facturen en budgetten.
- Eerder verzonden berichten aan een ouder blijven bij die ouder staan.
- Bezwaar vult het besluit nog niet vanzelf in; de inwoner noemt het nummer.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| vragen | vragen | aanvragen | Maakt zich zorgen en vraagt hulp | Belafspraak binnen een week, bij spoed vandaag | Leeftijd en ouders komen uit de BRP | BRP | `gemeld`, `ingetrokken` | mijn-zaken |
| vragen | verwijzen | doorverwijzen | Gaat naar de huisarts | Geen nieuw onderzoek | Arts, jeugdarts, gecertificeerde instelling of rechter verwijst | Nu een eigen invoer | `verwezen`, **ontbreekt** | jeugd-verwijzen |
| onderzoeken | oppakken | overdragen |  |  | Team controleert of deze gemeente verantwoordelijk is | Woonplaatsbeginsel, met de hand | `opgepakt` | jeugd |
| onderzoeken | verhaal | situatie-verkennen | Vertelt het eigen verhaal | De andere ouder leest dit niet mee |  |  | `verhaal-gedaan` | mijn-zaken |
| onderzoeken | onderzoek | situatie-verkennen | Praat over wat er speelt en wat het gezin zelf kan | Gesprek met ouders en kind | Eerst eigen kracht en eventueel een familiegroepsplan; verslag binnen zes weken | Wekker | `onderzocht` | jeugd |
| onderzoeken | tekenen | aanvragen | Leest en tekent het verslag | Taak voor iedereen die moet tekenen | Getekend verslag telt als aanvraag |  | `ondertekend` | mijn-zaken |
| onderzoeken | inzage | informeren | Jongere van zestien kiest welke ouder meeleest | Die ouder ziet de zaak direct niet meer |  |  | `inzage-gewijzigd` | mijn-zaken |
| onderzoeken | veiligheid | signaleren |  |  | Team legt een zorgmelding vast die alleen het team ziet | Veilig Thuis of Raad voor de Kinderbescherming | `zorg-gemeld`, **ontbreekt** | jeugd |
| besluiten | besluit | besluiten | Leest welke hulp er komt | Besluit met hulp, doel, vorm en periode | Binnen tien weken; pgb alleen met een beoordeeld plan |  | `besloten` | jeugd |
| hulp | start | leveren | Begint met de hulp | Aanbieder belt | Aanbieder ziet alleen de eigen toewijzing |  | `gestart` | jeugd-aanbieder |
| hulp | evalueren | evalueren | Vertelt of het helpt |  | Zes weken voor het einde een evaluatie | Wekker | `geevalueerd` | jeugd-aanbieder |
| hulp | achttien | plan-maken | Wordt achttien | Plan voor wonen, werk, geld en zorg | Taak vanaf zeventien jaar en vier maanden | Wekker | `perspectief-vastgelegd` | jeugd |
| afronden | einde | afsluiten | Kan weer verder |  |  |  | `beeindigd` | jeugd-aanbieder |
| vragen | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn, geen inhoud |  |  |  | statuscontact |
| besluiten | bezwaar | rechtsmiddel | Is het niet eens met het besluit | Uitleg over bezwaar in het bericht | Team bezwaar behandelt het | Module bezwaar | `ingediend` | mijn-zaken |
