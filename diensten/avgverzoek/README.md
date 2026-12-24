# Privacyverzoeken

Inzien, verbeteren of wissen van je eigen gegevens. Een verzoek raakt vaak tien afdelingen; elke
afdeling ziet alleen de eigen vraag.

- [blueprint.json](blueprint.json): 9 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [avgverzoek](../../examples/modules/avgverzoek/)

Klantreizen als test:

- [Inzage: elke afdeling ziet alleen het eigen deel, een keer verlengen, gegevens van anderen eruit en besluit](../../examples/modules/avgverzoek/tests/inzage-over-afdelingen.json)
- [Verwijderen via het KCC: eerst de identiteit, een bewaarplicht houdt een deel tegen en ontvangers worden ingelicht; te laat verlengen kan niet](../../examples/modules/avgverzoek/tests/verwijderen-via-het-kcc.json)

## Ontwerpkeuzes

- **Deelvragen zijn eigen resources.** Belastingen ziet niet wat de Wmo vond.
- **Het systeem weet wie er mist.** De herinnering noemt de afdelingen die nog moeten antwoorden.
- **Alle rechten in een proces.** Alleen de controle per recht verschilt.

## Nog niet gedekt

- Automatisch zoeken: OpenEvents weet welke zaken over een inwoner gaan en kan dit deel zelf invullen.
- Verzoeken van een gemachtigde of ouder.
- Bezwaar vult het besluit nog niet vanzelf in; de inwoner noemt het nummer.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| vragen | vragen | aanvragen | Wil weten wat de gemeente heeft | Kiest een recht en vertelt waar het over gaat |  |  | `ingediend`, `ingetrokken` | mijn-zaken |
| vragen | identiteit | gegevens-ophalen | Laat zien wie die is | Alleen als het verzoek niet via DigiD kwam |  |  | `identiteit-vastgesteld` | privacy |
| verzamelen | uitzetten | overdragen |  |  | Privacymedewerker vraagt afdelingen |  | `uitgezet` | privacy |
| verzamelen | opleveren | gegevens-ophalen |  |  | Elke afdeling zoekt in de eigen systemen |  | `opgeleverd`, **ontbreekt** | deel-leveren |
| verzamelen | verlengen | termijn-bewaken | Hoort dat het langer duurt | Bericht binnen een maand | Een keer, hoogstens twee maanden | Wekker | `verlengd` | privacy |
| besluiten | besluit | besluiten | Krijgt een overzicht of een uitleg | Antwoord in de eigen zaak | Eerst gegevens van anderen eruit |  | `besloten` | privacy |
| besluiten | inlichten | informeren |  |  | Andere organisaties horen van de correctie |  | `ontvangers-ingelicht` | privacy |
| vragen | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn, geen inhoud |  |  |  | statuscontact |
| besluiten | bezwaar | rechtsmiddel | Is het niet eens met het besluit | Uitleg over bezwaar in het bericht | Team bezwaar behandelt het | Module bezwaar | `ingediend` | mijn-zaken |
