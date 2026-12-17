# Subsidie voor een activiteit aanvragen

Derde dienst in dit formaat, gekozen omdat de aanvrager een organisatie is
(eHerkenning) en de behandeling veel partijen kent: toetsen door andere teams,
een collegebesluit boven een grens, een voorschot en een vaststelling achteraf.
De volgorde is getoetst aan een service blueprint uit de praktijk; de regeling
(sportevenement), bedragen, plafond en termijnen zijn demowaarden.

- [blueprint.json](blueprint.json): 23 stappen van oriënteren tot het volgende jaar, met KPI's, systemen en gegevens
- [doelbindingen.json](doelbindingen.json): organisatie, team subsidies, toetsers, bestuursondersteuning, financiën, KCC
- [juridisch.json](juridisch.json): Awb titel 4.2, Wet Bibob, de-minimis; bronnen zonder datum zijn nog te verifiëren
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Modules: [subsidie](../../examples/modules/subsidie/) en twee gedeelde modules,
  [toetsen](../../examples/modules/toetsen/) en [uitbetaling](../../examples/modules/uitbetaling/);
  terugvordering gaat via [betaling](../../examples/modules/betaling/)

## Ontwerpkeuzes

- **Gedeelde bouwblokken als module.** Toetsen (Bibob, staatssteun, financieel) en uitbetalen zijn losse modules die elke dienst kan gebruiken. De subsidiemodule vraagt ze aan via handelingen en reageert op de uitkomst.
- **Quickscan zonder opslag.** De vraag `quickscan` rekent met dezelfde regels als de ontvankelijkheidstoets (tijdig, plafond, besluitvormer, stukken) en slaat niets op.
- **Plafond als regel.** Ontvankelijk en voorstel worden geweigerd als het plafond van het jaar overschreden zou worden.
- **Mandaat met vier ogen, college boven de grens.** Wie voorstelt, besluit niet; vanaf het collegebedrag besluit bestuursondersteuning na de collegedatum.
- **Verantwoording volgt de activiteit.** Een dag na de activiteit komt een herinnering; een gemelde wijziging van de datum verschuift de wekkers mee.
- **Vaststelling verrekent.** Minder besteed betekent terugvorderen via betaling, meer verleend dan uitbetaald betekent een restant via uitbetaling.
- **Hergebruik.** Een nieuwe aanvraag van dezelfde organisatie kan statuten en jaarverslag van de vorige overnemen.

## Nog niet gedekt

Vooringevulde gegevens uit het Handelsregister, een koppeling met het vergadersysteem voor het college, een beschikking als document uit een sjabloon, en bezwaar. Leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| oriënteren | vinden | orienteren | Zoekt een half jaar vooraf hoe hij subsidie aanvraagt | Chat of zoekfunctie leidt naar de juiste regeling; tip over een evenementenvergunning |  | Productcatalogus, kennisbank |  |  |
| oriënteren | quickscan | situatie-verkennen | Wil weten of een aanvraag zin heeft | Vier of vijf vragen; advies, doorlooptijd, nodige stukken en 'geen garantie' |  | Module rekent met de regels van de ontvankelijkheidstoets, zonder iets op te slaan | vraag `quickscan` |  |
| aanvragen | aanvragen | aanvragen | Logt in namens de stichting en vult de aanvraag in | Formulier met gegevens uit het KvK-register vooringevuld; opslaan en later verder |  | eHerkenning: kvk en organisatie uit het token | `ingediend`, **ontbreekt** | mijn-zaken |
| aanvragen | bijlagen | aanvullen | Uploadt plan, begroting, statuten en jaarverslag | Uitleg per document en een automatische check op het formaat |  | Bijlagen | `ingediend`, `aangevuld` | mijn-zaken |
| aanvragen | ontvangst | ontvangst-bevestigen | Weet dat de aanvraag binnen is en wat er gebeurt | Bevestiging met vervolgstappen en looptijd, volgen in de zaak |  | Module stuurt het bericht | `verstuurd` | mijn-zaken |
| behandelen | oppakken | overdragen | Krijgt een vaste contactpersoon | Bericht met naam van de contactpersoon | Behandelaar pakt de aanvraag op uit de werkvoorraad van team subsidies | Werkvoorraad op team en kenmerk | `opgepakt` | subsidie-behandelen |
| behandelen | volledigheid | aanvullen | Vult zo nodig aan | Bericht met wat ontbreekt en de termijn | Behandelaar toetst volledigheid; niet aangevuld is buiten behandeling | Wekker op de termijn | `aanvulling-gevraagd`, `aangevuld`, `buiten-behandeling` | subsidie-behandelen |
| behandelen | ontvankelijk | beoordelen |  | Bericht dat de aanvraag volledig is | Behandelaar verklaart ontvankelijk | Automatische check: op tijd en binnen het budgetplafond | `ontvankelijk` | subsidie-behandelen |
| behandelen | toetsen | toetsen |  |  | Bibob, staatssteun en financiële toets, elk door een eigen team | Gedeelde module toetsen: elk team ziet alleen de eigen toets | `gevraagd`, `uitgevoerd`, `getoetst` | toetsen |
| behandelen | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status, contactpersoon en termijn |  |  |  | statuscontact |
| besluiten | voorstel | beoordelen |  |  | Contactpersoon stelt het besluit voor, met bedrag en voorwaarden | Budget opnieuw gecheckt | `voorgesteld` | subsidie-behandelen |
| besluiten | college | besluiten | Hoort wanneer het college beslist en kan zijn bestuur informeren | Bericht met de datum van de collegevergadering | Bestuursondersteuning agendeert en legt het collegebesluit vast | Vanaf het drempelbedrag; vergadersysteem | `geagendeerd`, `besloten`, **ontbreekt** | college |
| besluiten | mandaat | besluiten |  |  | Onder de drempel besluit een tweede medewerker van het team (vier ogen) | Regel in het profiel: wie voorstelt, besluit niet | `besloten` | subsidie-behandelen |
| besluiten | beschikking | informeren | Leest het besluit, het bedrag en wat hij moet doen | Verleningsbeschikking in de zaak, met instructie voor verantwoording en wijzigingen |  |  | `verstuurd`, **ontbreekt** | mijn-zaken |
| uitvoeren | voorschot | uitbetalen | Ziet dat het voorschot is overgemaakt | Bericht met bedrag en kenmerk | Financiën voert de betaalopdracht uit | Gedeelde module uitbetaling; financiële administratie | `gevraagd`, `uitgevoerd`, `uitbetaling-geboekt` | uitbetalen |
| uitvoeren | wijziging | wijzigen | Meldt dat er iets verandert aan de activiteit | Formulier in de zaak; antwoord van de contactpersoon | Contactpersoon beoordeelt; een nieuwe datum verschuift de verantwoordingstermijn |  | `wijziging-gemeld`, `wijziging-beoordeld` | subsidie-behandelen |
| verantwoorden | herinnering | informeren | Krijgt de dag na de activiteit een herinnering | Bericht met termijn en formulier |  | Wekker op de datum van de activiteit | `verstuurd` | mijn-zaken |
| verantwoorden | verantwoorden | verantwoorden | Levert inhoudelijk en financieel verslag aan | Verantwoordingsformulier en format voor het financieel verslag | Team krijgt een signaal als de termijn verstrijkt |  | `verantwoord` | mijn-zaken |
| afronden | vaststellen | vaststellen | Hoort dat alles akkoord is, of wat hij terug moet betalen | Vaststellingsbericht; restant of betaaltaak in de zaak | Contactpersoon stelt vast; restant via uitbetaling, te veel via betaling | Gedeelde modules uitbetaling en betaling | `vastgesteld`, `gevraagd`, `gevraagd`, `voldaan` | subsidie-behandelen |
| afronden | feedback | evalueren | Laat weten hoe het ging | Korte vraag in de zaak | Team subsidies gebruikt de antwoorden om te verbeteren |  | `feedback-gegeven` | mijn-zaken |
| afronden | volgend-jaar | verlengen | Organiseert het volgend jaar weer | Bericht een half jaar vooraf; vorige aanvraag als basis |  | Statuten en jaarverslag worden overgenomen | `verstuurd` | mijn-zaken |
| afronden | bezwaar | rechtsmiddel | Maakt bezwaar tegen afwijzing of vaststelling |  |  |  | **ontbreekt** |  |
| aanvragen | intrekken | intrekken | Trekt de aanvraag in | Knop in de zaak |  |  | `ingetrokken` | mijn-zaken |
