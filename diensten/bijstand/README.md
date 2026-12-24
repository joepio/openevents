# Bijstandsuitkering aanvragen en ontvangen

De hele looptijd van een uitkering, dus ook wat na het besluit komt: elke maand betalen,
inkomsten verrekenen en oude maanden opnieuw uitrekenen. De scenario's volgen de
demonstratie die Rijswijk vraagt in perceel 1 werk en inkomen ([TenderNed 430137](https://www.tenderned.nl/aankondigingen/overzicht/430137)).

- [blueprint.json](blueprint.json): 19 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [bijstand](../../examples/modules/bijstand/)

Klantreizen als test:

- [Bijstand volgens de demoscenario's van Rijswijk (TenderNed 430137): voorschot na vier weken, vier ogen, maandbetaling, huisgenoot verzwegen, terugvordering, boete, inhouding, rekeningnummer, vakantiegeld, einde](../../examples/modules/bijstand/tests/aanvraag-tot-terugvordering.json)
- [Bijstand: een afwijzing na een voorschot maakt het voorschot een vordering; de gemeente kan ook afzien](../../examples/modules/bijstand/tests/afwijzing-na-voorschot.json)
- [Bijstand: onvolledige aanvraag waar de inwoner niets aan kan doen krijgt toch een voorschot; daarna trekt de inwoner in](../../examples/modules/bijstand/tests/intrekken-na-voorschot-met-de-hand.json)
- [Bijstand: zoektermijn onder 27 en overslaan, samen aanvragen, wisselend inkomen per maand, late loonstrook, nabetaling, maatregel, opschorten en hervatten, heronderzoek](../../examples/modules/bijstand/tests/jongere-en-wisselend-inkomen.json)

## Ontwerpkeuzes

- **Elke maand een eigen specificatie.** Zo is altijd na te rekenen waarom iemand een bedrag kreeg, ook na een herrekening.
- **Herrekenen levert een voorstel op, geen beslissing.** Een nabetaling gaat meteen; een terugvordering wacht op een mens.
- **Geen betaling naar een ongecontroleerd rekeningnummer.**
- **Een voorschot is een recht.** Het komt vanzelf, zonder aanvraag.

## Nog niet gedekt

- Normen voor 18 tot 21 jaar, AOW en inrichting; individuele toeslagen, bijzondere bijstand, loonkostensubsidie.
- Een wijziging telt vanaf de eerste dag van een maand, niet per dag.
- De bijverdienregels uit de Participatiewet in balans; de medewerker legt een vrijlating vast.
- Loonheffing, brutering en jaaropgave; koppelingen met SUWI, Inlichtingenbureau en CBS.
- Recidive bij boetes en het zelf melden binnen zestig dagen als automatische regel.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.
- Elke medewerker kan berichten lezen, ook als het dossier zelf dicht is. Daarom staan er geen bedragen of redenen in berichten. De echte oplossing is een leesregel op berichten die de zaak volgt.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| oriënteren | rekenen | situatie-verkennen | Wil weten of er recht is en hoeveel | Proefberekening met huisgenoten, inkomen en vermogen |  | Normen per 1 juli 2026 | vraag `berekening` | mijn-zaken |
| aanvragen | melden | aanvragen | Meldt zich; die dag telt als start | Bevestiging | Balie kan iemand helpen melden | BRP voor de leeftijd | `gemeld` | mijn-zaken |
| aanvragen | zoektermijn | termijn-bewaken | Is jonger dan 27 en zoekt eerst vier weken | Uitleg en een telefoonnummer als wachten niet kan | Team kijkt binnen drie werkdagen of wachten verantwoord is | Wekker | `zoektermijn-vervallen`, `zoektermijn-voorbij` | inkomen |
| aanvragen | aanvragen | aanvragen | Vult in; de partner tekent zelf mee | Formulier |  |  | `ingediend`, `medeondertekend`, `ingetrokken`, **ontbreekt** | mijn-zaken |
| aanvragen | aanvullen | aanvullen | Stuurt wat ontbreekt | Lijst in de zaak | Beslistermijn staat stil |  | `aanvulling-gevraagd`, `aangevuld`, `buiten-behandeling` | inkomen |
| aanvragen | voorschot | uitbetalen | Heeft na vier weken nog geen besluit en krijgt geld | Bericht met uitleg over verrekenen |  | Wekker en gedeelde module uitbetaling | `voorschot-verstrekt` | inkomen |
| besluiten | voorstel | beoordelen |  |  | Consulent stelt voor |  | `voorgesteld` | inkomen |
| besluiten | besluit | besluiten | Leest het besluit | Beschikking in de zaak | Een ander toetst en besluit |  | `getoetst` | inkomen |
| ontvangen | maand | uitbetalen | Krijgt rond de 25e geld en een specificatie | Specificatie per maand | Financiën voert de betaling uit | Maandrun met wekkers | `maand-berekend` | inkomen |
| ontvangen | inkomsten | verantwoorden | Geeft inkomsten door als die wisselen | Taak met de maand erbij | Pas daarna wordt de maand betaald |  | `inkomsten-opgegeven` | mijn-zaken |
| veranderen | verandering | wijzigen | Meldt een verandering | Formulier met soort en datum | Consulent verwerkt; oude maanden worden opnieuw berekend |  | `wijziging-gemeld`, `wijziging-verwerkt` | inkomen |
| veranderen | rekening | wijzigen | Geeft een nieuw rekeningnummer door | Waarschuwing als hij dat niet zelf deed | Controle voordat het nummer telt |  | `rekening-gewijzigd`, `rekening-gecontroleerd` | inkomen |
| veranderen | opschorten | aanvullen | Uitkering staat stil tot de gegevens er zijn | Brief met wat en wanneer | Na herstel worden de aangehouden maanden betaald |  | `opgeschort`, `gegevens-aangeleverd`, `opschorting-opgeheven` | inkomen |
| veranderen | terugvordering | besluiten | Kreeg te veel | Besluit en een klein bedrag per maand | Een mens beoordeelt het voorstel; daarna eventueel boete of waarschuwing | Inhouding in de maandrun; na einde via betaling | `vastgesteld`, `beboet`, `afgelost` | inkomen |
| veranderen | maatregel | besluiten | Kwam een afspraak niet na | Kan eerst reageren |  |  | `maatregel-opgelegd` | inkomen |
| veranderen | heronderzoek | evalueren | Laat elk jaar zien dat alles nog klopt | Uitnodiging |  | Wekker | `heronderzocht` | inkomen |
| beëindigen | einde | besluiten | Uitkering stopt | Besluit en het vakantiegeld |  |  | `beeindigd` | inkomen |
| aanvragen | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn |  |  |  | statuscontact |
| besluiten | bezwaar | rechtsmiddel | Is het niet eens | Uitleg bij elk besluit |  |  | **ontbreekt** |  |
