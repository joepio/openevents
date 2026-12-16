# Gehandicaptenparkeerkaart aanvragen

Tweede dienst in dit formaat, gekozen omdat er medische gegevens en een externe
keuringsarts in zitten: een goede toets of profielen en doelbindingen een
privacytoets kunnen dragen. Gebaseerd op het openbare proces (BABW art. 49-51);
leges, termijnen en geldigheid zijn demowaarden.

- [blueprint.json](blueprint.json): 15 stappen van oriënteren tot verlengen
- [doelbindingen.json](doelbindingen.json): inwoner, keuringsarts, team GPK, KCC, BOA
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- [module](../../examples/modules/gpk/): profiel met geclassificeerde velden, `module.js`, twee tests

## Ontwerpkeuzes voor privacy

- **Alleen de uitslag.** De keuringsarts geeft uitslag, geldigheid en herkeuring door. Het invoerschema is dicht (`additionalProperties: false`): een diagnose meesturen wordt geweigerd. Het medisch rapport komt het register nooit in.
- **Keuring hergebruiken.** Een geldige uitslag zonder herkeuring wordt hergebruikt; geen onnodige nieuwe keuring.
- **Vier ogen.** Wie het besluit voorstelt, mag het niet nemen (regel in het profiel, getest).
- **Doelbinding per partij.** De keuringsarts ziet alleen aanvragen die naar die arts zijn gestuurd; het KCC ziet geen toelichting en geen uitslag; de BOA ziet alleen of een kaart geldig is, niet van wie.
- **Classificatie.** Velden zijn gemarkeerd met `x-persoonsgegeven`; de uitslag is een (afgeleid) gezondheidsgegeven. De controle eist een art. 9-grondslag bij elke doelbinding die zo'n veld toont.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| oriënteren | info | orienteren | Kom ik in aanmerking, en moet ik gekeurd worden? | Website met criteria voor keuring en herkeuring |  |  |  |  |
| aanvragen | aanvragen | aanvragen | Vraagt een bestuurders- of passagierskaart aan | Formulier zonder medische vragen; één vrij veld voor spoed |  | Module controleert lopende aanvragen | `ingediend` | mijn-zaken |
| aanvragen | hergebruik | gegevens-ophalen | Hoeft niet opnieuw naar de arts als de vorige keuring nog geldt |  |  | Module zoekt een geldige uitslag zonder herkeuring |  |  |
| aanvragen | ontvangst | ontvangst-bevestigen | Weet wat er gebeurt en dat de arts alleen de uitslag doorgeeft | Bericht in MijnOverheid |  |  | `verstuurd` | mijn-zaken |
| keuren | keuring | beoordelen | Gaat naar de keuringsarts | Keuringsarts |  | Keuringsarts geeft alleen uitslag, geldigheid en herkeuring door; het rapport blijft bij de arts | `gekeurd` | keuring |
| keuren | status | status-volgen | Belt: hoe staat het? | KCC ziet soort, status en termijn |  |  |  | statuscontact |
| besluiten | voorstel | beoordelen |  |  | Medewerker GPK stelt een besluit voor |  | `voorgesteld` | gpk-behandelen |
| besluiten | besluit | besluiten |  |  | Een tweede medewerker besluit (functiescheiding) | Regel: wie voorstelt, besluit niet | `besloten` | gpk-behandelen |
| besluiten | besluit-bericht | informeren | Leest het besluit | Bericht in MijnOverheid |  |  | `verstuurd` | mijn-zaken |
| leveren | leges | betalen | Betaalt de leges | Betaaltaak |  | Module betaling | `gevraagd`, `voldaan` | mijn-zaken |
| leveren | kaart | leveren | Krijgt de kaart | Bericht met kaartnummer |  | Kaart met nummer en geldigheid | `kaart-verstrekt` | mijn-zaken |
| gebruiken | controle | verplichtingen | Parkeert met de kaart | BOA controleert |  | BOA ziet alleen kaartnummer, soort, kenteken en geldigheid |  | handhaving |
| gebruiken | verlengen | verlengen | Krijgt acht weken voor het einde een bericht | Bericht in MijnOverheid |  | Wekker | `verstuurd` | mijn-zaken |
| gebruiken | bezwaar | rechtsmiddel | Is het niet eens met een afwijzing |  |  | Module bezwaar (nog niet gekoppeld) | **ontbreekt** |  |
| aanvragen | intrekken | intrekken | Trekt de aanvraag in | Knop in MijnOverheid |  |  | `ingetrokken` | mijn-zaken |
