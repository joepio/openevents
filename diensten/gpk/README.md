# Gehandicaptenparkeerkaart aanvragen

Tweede dienst in dit formaat, gekozen omdat er medische gegevens en een externe
keuringsarts in zitten: een goede toets of profielen en doelbindingen een
privacytoets kunnen dragen. Gebaseerd op het openbare proces (BABW art. 49-51). Versie 0.2.0 volgt
de volgorde uit de praktijk (getoetst aan een service blueprint van een gemeente): eerst een check,
aanvraag met afspraak, eerst betalen, uitslag bij de keuring, kaart meteen aan de balie, feedback.
Leges, termijnen, locaties en geldigheid zijn demowaarden.

- [blueprint.json](blueprint.json): 17 stappen van oriënteren tot verlengen, met per stap KPI's, systemen en gegevens
- [doelbindingen.json](doelbindingen.json): inwoner, keuringsarts, team GPK, KCC, BOA
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- [module](../../examples/modules/gpk/): profiel met geclassificeerde velden, `module.js`, twee tests

## Ontwerpkeuzes voor privacy

- **Alleen de uitslag.** De keuringsarts geeft uitslag, geldigheid en herkeuring door. Het invoerschema is dicht (`additionalProperties: false`): een diagnose meesturen wordt geweigerd. Het medisch rapport komt het register nooit in.
- **Keuring hergebruiken.** Een geldige uitslag zonder herkeuring wordt hergebruikt; geen onnodige nieuwe keuring.
- **Vier ogen waar afgewogen wordt.** Na een keuring volgt het besluit de uitslag van de arts (mandaat). Bij een instellingskaart weegt de gemeente zelf af: wie voorstelt, besluit niet (regel in het profiel, getest).
- **Geen medisch vrij veld.** De beperking is een categorie; de toelichting is optioneel en kort.
- **Eerst betalen.** De aanvraag is pas ingediend na betaling; onbetaald vervalt ze. Daardoor start de beslistermijn bij betaling.
- **Doelbinding per partij.** De keuringsarts ziet alleen aanvragen die naar die arts zijn gestuurd; het KCC ziet geen toelichting en geen uitslag; de BOA ziet alleen of een kaart geldig is, niet van wie.
- **Classificatie.** Velden zijn gemarkeerd met `x-persoonsgegeven`; de uitslag is een (afgeleid) gezondheidsgegeven. De controle eist een art. 9-grondslag bij elke doelbinding die zo'n veld toont.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| oriënteren | info | orienteren | Zoekt op internet en komt direct op de juiste pagina | Productpagina met criteria, kosten (ook bij afwijzing) en de stappen | Contentbeheer: eigenaar van de inhoud, webredactie voor de taal | Website, productcatalogus |  |  |
| oriënteren | check | situatie-verkennen | Beantwoordt een paar vragen: rijd ik zelf, kan ik meer dan 100 meter lopen? | Vraagboom 'Maak ik kans?' met uitleg per vraag en een inschatting, geen belofte |  | Module rekent met dezelfde vragen als de keuringsarts, zonder iets op te slaan | vraag `check` |  |
| aanvragen | inloggen | gegevens-ophalen | Logt in en ziet zijn gegevens al ingevuld | Formulier met gegevens uit de BRP en de antwoorden uit de check, met de herkomst erbij |  | BRP; geldige eerdere keuring wordt gezocht | **ontbreekt** | mijn-zaken |
| aanvragen | aanvragen | aanvragen | Kiest de kaart en de categorie van de beperking | Formulier zonder medische vragen; optioneel een korte toelichting, zonder medische details |  | Module controleert lopende aanvragen en of een keuring nodig is | `ingediend` | mijn-zaken |
| aanvragen | afspraak | afspraak | Kiest een moment en locatie bij de keuringsarts en of hij een herinnering wil | Afsprakenplanner in het formulier |  | Agenda van de keuringsarts | `ingediend`, **ontbreekt** | mijn-zaken |
| betalen | betalen | betalen | Betaalt de leges voor keuring en kaart | Betaalpagina; de aanvraag is pas verstuurd na betaling | Financiën koppelt de betaling aan de aanvraag | Betaalprovider | `gevraagd`, `voldaan`, `betaald` | mijn-zaken |
| betalen | ontvangst | ontvangst-bevestigen | Weet dat de aanvraag verstuurd is en wanneer de afspraak is | Bevestiging met afspraak en wat mee te nemen |  | Module stuurt het bericht; onbetaald na de termijn vervalt de aanvraag | `verstuurd`, `vervallen` | mijn-zaken |
| keuren | herinnering | informeren | Krijgt een herinnering met wat mee te nemen | Herinnering via het gekozen kanaal, met route en toegankelijkheid |  | Wekker twee dagen voor de afspraak | `verstuurd` | mijn-zaken |
| keuren | verzetten | afspraak | Verzet de afspraak, zelf of via het KCC | Knop in de zaak; het KCC kan meekijken | KCC verzet of plant opnieuw na niet verschijnen | Agenda keuringsarts | `afspraak-verzet`, `niet-verschenen` | statuscontact |
| keuren | keuring | beoordelen | Gaat naar de keuringsarts met rijbewijs of ID | Keuringsarts licht de uitslag direct toe | Arts vraagt zo nodig met toestemming informatie op bij de huisarts | Alleen uitslag, geldigheid en herkeuring gaan naar de gemeente; het rapport blijft bij de arts | `gekeurd` | keuring |
| keuren | besluit | besluiten | Hoort meteen of hij de kaart krijgt | Bij afwijzing: uitleg en de mogelijkheid van bezwaar | Voldoet de inwoner, dan is de kaart toegekend (mandaat). Instellingskaart: voorstel en besluit door twee medewerkers |  | `gekeurd`, `voorgesteld`, `besloten` | gpk-behandelen |
| afgeven | afgifte | leveren | Haalt de kaart meteen op aan de balie en geeft een pasfoto | Kaart en besluit worden gemaakt terwijl hij wacht; uitleg over gebruik en verlengen | Baliemedewerker controleert de pasfoto en geeft de kaart af | Kaartprinter | `kaart-verstrekt` | gpk-behandelen |
| afgeven | feedback | evalueren | Laat weten hoe het ging | Korte vraag in de zaak, vrijwillig | Dienstverlening gebruikt de antwoorden om te verbeteren |  | `feedback-gegeven` | mijn-zaken |
| gebruiken | controle | verplichtingen | Legt de kaart zichtbaar in de auto |  | BOA controleert nummer en geldigheid | Kaartregister |  | handhaving |
| gebruiken | verlengen | verlengen | Krijgt bericht dat de kaart bijna verloopt | Bericht acht weken voor het einde |  | Wekker op de kaart | `verstuurd`, **ontbreekt** | mijn-zaken |
| gebruiken | bezwaar | rechtsmiddel | Maakt bezwaar tegen een afwijzing |  |  |  | **ontbreekt** |  |
| aanvragen | intrekken | intrekken | Trekt de aanvraag in | Knop in de zaak; na betaling geen terugbetaling |  |  | `ingetrokken` | mijn-zaken |