# Doelbindingenregister: wie ziet wat, en waarom?

**Discussievoorstel 0.1.0 voor een open standaard.** Geen vastgestelde VNG-standaard en geen wijziging van de [huidige autorisatie](autorisatie.md). De proef beperkt zich tot lezen. Het register bevat regels, geen zaken.

Een medewerker is ook behandelaar van zaak Z-01. Tijdens een telefoontje vraagt een inwoner naar de voortgang. De medewerker ziet de titel, het nummer en de status. Pas bij het openen van de toegewezen werktaak mag dezelfde medewerker de interne notitie lezen. **De persoon en de zaak blijven gelijk. De handeling verandert.**

Open na het klonen [verkenner.html](../examples/purposes/zaakoverzicht/verkenner.html) rechtstreeks in je browser. Kies een rol met werkstap, een fictieve zaak en een gemeente. Vergelijk de twee antwoorden en de reden per veld. Is het bij een statusvraag nodig om ook de behandelaar te tonen? Dat is de enige verruiming in het concept. De pagina gebruikt vaste verwachte uitkomsten: geen dienst, echte dossiers of tweede beleidsengine.

## Wat delen we?

[ADR-0009](adr/0009-doelbindingen.md) beschrijft doelen en lokale aansluitingen, met [Gesprekken](../examples/purposes/gesprekken.json) als voorbeeld. Het ADR kiest voor een **strikt leesprofiel**: precies één vertrouwd doel per werkstap, nooit een optelsom van rollen. Een implementatie moet dit profiel expliciet ondersteunen of het pakket weigeren.

Het [voorbeeldpakket](../examples/purposes/zaakoverzicht/register.json) en het [JSON Schema](../examples/purposes/zaakoverzicht/register.schema.json) leggen drie dingen naast elkaar:

1. **Gegevensmodel.** Eén type met een bevroren JSON Schema en een versie in de schema-URI. De proef gebruikt vlakke, enkelvoudige velden van een fictieve zaak, geen officiële ZGW-veldnamen. Voor aansluiting op het [VNG API Lab](lab-aansluiting.md) moet een pakket naar de exacte release of vastgelegde bronversie met opgeloste verwijzingen wijzen, niet alleen naar `next` of `main`. Geneste structuren en gekoppelde objecten vallen buiten deze proef; een verwijzing geeft geen inzage in het andere object.
2. **Deelbare doelen.** Iedere doel-URI met versie beschrijft in gewone taal het doel, de voorgestelde grondslag, de doelgroep (`actor`), het zaakfilter (`read`) en de antwoordvelden (`fields`). De fictieve grondslag is geen juridische onderbouwing. De organisatie toetst zelf doel, noodzaak, grondslag en toepasselijkheid. Een vermelding in een register verleent geen recht.
3. **Lokale aansluiting.** Een organisatie koppelt een werkstap aan de exacte doelversie en aan een verwerking in het eigen register (`processingActivity`). Een lokale actorregel kan alleen verder beperken (`AND`). Dezelfde doelversie kan zo bij twee organisaties een andere aansluiting hebben.

`specVersion` benoemt het formaat; `version` op pakketniveau fixeert de complete beleidsset. Een doel heeft een eigen versie; `bindings[].version` verwijst daarnaar. Eenmaal gepubliceerd is iedere versie onveranderlijk. Voor de voorbeeldregels gebruiken we de filtertaal uit [OpenEvents-profielen](profielen.md), inclusief `actor()`. Een volgende standaardversie moet de ondersteunde operatoren, typen, relaties en ontbrekende waarden overdraagbaar specificeren. JSON Schema alleen valideert geen filterbetekenis.

## Hoe beslist de dienst?

1. Bepaal binnen de eigen organisatie uit de geverifieerde sessie en actuele taak wat de werkstap is. De server bepaalt ook de actieve rol en bij een statusvraag de bijbehorende zaak (`vraagZaak`). De [afspraak over werkcontext](doelbindingenregister-werkcontext.md) beschrijft hoe de werkplekbackend dit controleerbaar aan het register meegeeft. Een opgegeven doel of zaaknummer is nooit zelf het bewijs.
2. Zoek in de lokaal geactiveerde versie één aansluiting voor deze stap. Controleer doelversie, type, schema, actor en eventuele lokale beperking. Bij ontbrekende of tegenstrijdige context, onbekende regels of een ongeldige versie: geen toegang. Geen terugval naar een algemeen profiel.
3. Pas het zaakfilter vóór telling en paginering toe. Geen match betekent geen zaak, niet een leeg object. Een geldige actor zonder relatie tot deze zaak is onvoldoende.
4. Geef van een toegestane zaak uitsluitend de genoemde velden terug. Een ontbrekende veldlijst is ongeldig. Een expliciete uitsluiting in `excluded` heeft altijd voorrang; een tegenstrijdige veldlijst blokkeert publicatie. Een client mag minder vragen, niet meer.
5. Herhaal deze beslissing bij detail, lijst, export en iedere nieuwe levering op de stroom, ook na een gewijzigde toewijzing. Gebruik alleen toegestane velden voor gebruikersfilters en sortering. Leg actorreferentie, werkstap, doel- en pakketversie, verwerking, tijdstip en beslisreden controleerbaar vast, zonder veldinhoud. De beheeruitleg per verborgen veld hoort niet in het antwoord aan de gebruiker.

| Werkstap | Welke zaak? | Wat komt terug? |
| --- | --- | --- |
| Mijn zaken | De inwoner is initiator | Nummer, titel, status en toelichting |
| Statuscontact | De zaak uit het geverifieerde contact | Nummer, titel en status |
| Werkvoorraad | De behandelaar is nu toegewezen | Alle velden van het vastgelegde schema behalve expliciete uitsluitingen |
| Technisch beheer | Geen inzage op basis van de beheerdersrol | Geen zaak |

Alleen de toegewezen behandelaar krijgt in deze proef `*`. Een nieuw gewoon veld komt mee **bij expliciete activering van de volgende schemaversie**, zonder de behandelregel te herschrijven. Het wordt nooit automatisch zichtbaar bij KCC of inwoner. Classificeer nieuwe velden vóór activering; `afgeschermdAdres` blijft bijvoorbeeld ook voor de behandelaar verborgen. Onbekende invoervelden vallen buiten het vastgelegde schema. Uitzonderlijke beheerinzage vraagt een apart doel, toestemming voor een specifieke zaak, motivering, eindtijd en controleerbare logging. Dat recht is in deze proef niet aanwezig.

## Van concept naar publicatie

- **Ontwerpen.** Kies een doel en schema. Laat voor ieder veld zien wie het onder welke voorwaarden kan lezen. Markeer nieuwe en verdwenen velden, extra lezers en onbedoeld onleesbare velden. De ontwerper kan bij een concept niet meteen de actieve versie vervangen.
- **Beoordelen.** Toon de gepubliceerde en voorgestelde antwoorden voor dezelfde fictieve context naast elkaar. Een andere beoordelaar controleert de inhoudelijke noodzaak en de verschillen. Een wijziging na beoordeling vraagt een nieuwe beoordeling. Ongeldige verwijzingen, dubbele werkstappen, ontbrekende vereiste velden en onverklaarde verruimingen blokkeren publicatie.
- **Publiceren.** Een bevoegde publiceerder activeert alleen de beoordeelde versie, met herkomst, datum en besluit. Houd oude versies raadpleegbaar voor reconstructie. Terugzetten is een nieuwe, gelogde activering. De verkenner demonstreert alleen de vergelijking.

## Delen zonder rechten over te dragen

Demodam exporteert de versies, het schema, de uitsluitingen en de doelen met `bindings: []`. Geen lokale verwerkingen, accounts, sleutels, dossiers of logregels. Controleer ook vrije tekst en filters op lokale inhoud. Proefstad importeert dit als **inactief concept**, controleert herkomst, versie en inhoud en legt zelf lokale aansluitingen vast. Import en nieuwe releases wijzigen nooit stilzwijgend de actieve versie.

**Acceptatieproef:** direct na import is in Proefstad geen zaak leesbaar. Na lokale beoordeling en activering van alleen de koppeling `balie → statusvraag@1.0.0` krijgt het KCC bij Z-01 dezelfde drie velden als in Demodam. Mijn zaken en de werkvoorraad blijven er gesloten. Een lokale wijziging in Proefstad verandert niets in Demodam.

## Controleren en verder standaardiseren

Met Python 3 en het pakket `jsonschema` (4.18 of nieuwer), vanaf de projectroot:

```sh
python3 examples/purposes/zaakoverzicht/controle.py
```

De [controle](../examples/purposes/zaakoverzicht/controle.py) valideert de twee schema's, de verwijzingen en de verwachte veldensets, toont de leesbaarheid per veld en toetst de uitwisseling. Het is een statische proef: geen CQL2-evaluatie, juridische toets of bewijs van runtimegedrag.

Laat twee onafhankelijke implementaties vóór standaardisatie dezelfde synthetische casussen uitvoeren: Z-01 en een vreemde zaak, één medewerker in twee taken, vervallen toewijzing tijdens een stroom, een onbekend doel, een nieuw gewoon veld en een nieuw uitgesloten veld. Vergelijk per kanaal zaakselectie, antwoordvelden en beslisreden. Publiceer verschillen, versies en open vragen bij de specificatie. Bespreek met gemeenten, leveranciers en privacyprofessionals in het VNG API Lab met name de doelkeuze, de grenzen van `*` en wie versies mag vaststellen. Het uitwisselcontract moet zonder OpenEvents te implementeren zijn.
