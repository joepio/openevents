# Kwijtschelding gemeentelijke belastingen aanvragen

Eerste dienst in dit formaat. Gekozen omdat het een veelvoorkomende dienst is met
een duidelijk eind (een besluit), een externe partij (Inlichtingenbureau), een
ander team dat iets moet laten (invordering) en een koppeling met betalen. Er
loopt ook een VNG-traject over (GBLT, "Kwijtschelding aanvragen").

**Alles hier is een eigen aanname en demo.** Normbedragen, de termijn van drie
maanden voor een verzoek en de beslistermijn van acht weken zijn niet juridisch
getoetst en komen niet van een echte gemeente.

- [blueprint.json](blueprint.json): de klantreis in vijf fasen en vijftien stappen
- [doelbindingen.json](doelbindingen.json): vijf werkstappen, elk met één doel
- [module](../../examples/modules/kwijtschelding/): profiel, `module.js` en drie klantreis-tests

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| oriënteren | rekenhulp | orienteren | Vraagt zich af: kom ik in aanmerking? | Rekenhulp op de website |  | Module rekent met de regels van het besluit | vraag `berekening` |  |
| aanvragen | verzoek-indienen | aanvragen | Vraagt kwijtschelding aan voor een aanslag | Formulier in MijnOverheid, of het KCC namens de inwoner |  | OpenEvents controleert invoer en termijn | `ingediend` | mijn-zaken |
| aanvragen | ontvangst | ontvangst-bevestigen | Weet dat het verzoek binnen is en hoeft voorlopig niet te betalen | Bericht in MijnOverheid |  | Module stuurt het bericht | `verstuurd` | mijn-zaken |
| aanvragen | invordering-stil | overdragen | Krijgt geen aanmaning tijdens de behandeling |  | Team invordering zet de invordering stil | Belastingsysteem | `verstuurd` | invordering |
| behandelen | automatische-toets | gegevens-ophalen | Hoeft niets aan te leveren na toestemming voor de toets |  |  | Inlichtingenbureau: geautomatiseerde kwijtscheldingstoets | `toets-uitgevoerd` | toets |
| behandelen | toets-termijn | termijn-bewaken |  |  | Geen antwoord na twee werkdagen: naar de werkvoorraad | Wekker |  |  |
| behandelen | aanvulling | aanvullen | Levert ontbrekende gegevens aan binnen twee weken | Taak en bericht in MijnOverheid | Medewerker vraagt om aanvulling | Wekker op de hersteltermijn | `aanvulling-gevraagd`, `aangevuld` | kwijtschelding-beoordelen |
| behandelen | status-vragen | status-volgen | Belt: hoe staat het met mijn verzoek? | KCC ziet status, termijn en wat er nog nodig is |  | OpenEvents met de doelbinding statusvraag |  | statuscontact |
| besluiten | beoordelen | beoordelen |  |  | Medewerker belastingen beoordeelt in de werkvoorraad | Module berekent betalingscapaciteit en vermogen |  | kwijtschelding-beoordelen |
| besluiten | besluit | besluiten |  |  | Medewerker neemt het besluit, met motivering | Module maakt het besluit | `besloten` | kwijtschelding-beoordelen |
| besluiten | besluit-bericht | informeren | Leest de uitkomst en wat er nu moet gebeuren | Besluit in MijnOverheid |  | Module stuurt het bericht | `verstuurd` | mijn-zaken |
| nazorg | restant-betalen | betalen | Betaalt het restant bij gedeeltelijke kwijtschelding | Betaaltaak in MijnOverheid |  | Module betaling | `gevraagd`, `voldaan` | mijn-zaken |
| nazorg | invordering-hervatten | overdragen |  |  | Team invordering hervat of boekt af | Belastingsysteem | `verstuurd` | invordering |
| nazorg | beroep | rechtsmiddel | Is het niet eens met het besluit |  |  |  | **ontbreekt** |  |
| nazorg | stoppen | intrekken | Trekt het verzoek in | Knop in MijnOverheid | Hersteltermijn verstreken: buiten behandeling | Wekker | `ingetrokken`, `buiten-behandeling` | mijn-zaken |

## Wie ziet wat (doelbindingen)

| Werkstap | Wie | Ziet van het verzoek |
|---|---|---|
| mijn-zaken | inwoner | alles van het eigen verzoek en besluit |
| statuscontact | KCC | aanslag, status, datums, wat er nog nodig is; geen inkomen of berekening |
| kwijtschelding-beoordelen | team belastingen | alles |
| invordering | team invordering | wie, welke aanslag, bedrag, of de invordering stilstaat, wat er na het besluit te betalen is |
| toets | Inlichtingenbureau | wie en welke aanslag, alleen zolang de toets openstaat |

De veldenlijsten staan ook als veldregels in het profiel en worden dus al
afgedwongen. De leesfilters (bijvoorbeeld: het KCC alleen voor de persoon uit het
contact, het Inlichtingenbureau alleen tijdens de toets) nog niet.

## Wat de tests laten zien

- **klantreis-gedeeltelijk**: rekenhulp vooraf geeft dezelfde uitkomst als het besluit; verzoek; tweede verzoek voor dezelfde aanslag geweigerd; KCC en invordering zien alleen hun velden; besluit gedeeltelijk, restant als betaaltaak, invordering hervat.
- **automatische-toets**: positieve toets geeft meteen volledige kwijtschelding zonder medewerker; geen antwoord binnen twee werkdagen gaat naar de werkvoorraad; aanvulling; vermogen te hoog geeft afwijzing.
- **termijnen**: verzoek te laat; KCC dient in namens de inwoner; hersteltermijn verstreken geeft buiten behandeling; beslistermijn verstreken waarschuwt het team; intrekken ruimt taken en wekkers op.

## Vragen voor de VNG-blueprint

1. Welke stappen mist deze reis, of zitten in een andere volgorde?
2. Komt de rekenhulp vooraf voor in het traject, en met welke regels?
3. Hoe loopt de overdracht naar invordering in de praktijk (bericht, koppeling, apart systeem)?
4. Welke pijnpunten heeft het traject gevonden? Die zetten we als `pijnpunt` bij de stap.
