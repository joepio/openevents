# Autorisatie

**Autorisatie is een query.** Je mag zien wat een filter over jou oplevert. Er is geen aparte beslisser, geen aparte beleidstaal en geen beslissing per rij. Het register gebruikt voor rechten dezelfde filtertaal en dezelfde engine als voor [`/query`](query.md).

In de gangbare termen is het een mix van ABAC (regels op eigenschappen) en ReBAC (regels die een relatie naar jou volgen, zoals Google Zanzibar). Het verschil met klassieke ABAC (XACML, OPA) is dat de relaties als data in het register zelf staan, en dat een regel een filter is. Daardoor draait hij als query, in plaats van dat er per rij een beslissing wordt gevraagd.

## Regels in het profiel

Per type staan in het profiel een leesregel, een aanmaak- en schrijfregel en eventueel velden per rol. Per handeling kan er een eigen regel bij ([profielen](profielen.md#handelingen)):

```yaml
gesprek:
  read: >
    gespreksdeelnames.partij = actor() OR gespreksdeelnames.actor = actor()
    OR aanleidingZaak.zaaktype.team.leden = actor()
  create: gespreksdeelnames.partij = actor() OR team = actor('team')
  write: team = actor('team')
  fields:
    - when: "actor('rol') = 'kcc'"
      show: [gespreksonderwerp, team, momentEindeGesprek]
bijdrage:
  read: gesprek.gespreksdeelnames.partij = actor() OR gesprek.team = actor('team')
handeling bijdrage.toegevoegd:
  rule: gesprek.gespreksdeelnames.partij = actor() AND gesprek.momentEindeGesprek IS NULL
```

De regels zijn [CQL2](query.md#filtertaal)-tekst, dezelfde taal als een query. Ze worden bij het registreren van het profiel geparst tot CQL2-JSON.

- `actor()` is de identiteit uit het token (een URI van een persoon, medewerker of systeem). `actor('rol')` is een claim uit het token.
- `read` bepaalt welke onderwerpen je ziet: in query's, in views, op de stroom en in de tijdlijn.
- `create` en `write` gelden voor handelingen zonder eigen `rule`, en voor een kale `json.commit` bij types met `allowCommits`.
- De `rule` van een handeling bepaalt wie die handeling mag doen. Zo mag een inwoner een bijdrage plaatsen in een open gesprek waar hij deelnemer is, zonder het gesprek zelf te mogen wijzigen.
- Een pad mag een verwijzing volgen: `gesprek.momentEindeGesprek` leest het gesprek waar de bijdrage naar wijst. In een filter van een client alleen als de lezer dat gesprek zelf mag zien.
- Een pad door een lijst matcht als *een* element matcht, per vergelijking apart. `gespreksdeelnames.partij = actor() AND gespreksdeelnames.namens = 'x'` kan dus waar zijn met de partij uit de ene deelname en de rol uit de andere. Wil je dat onderscheid, zet het onderscheid dan in een eigen veld of in een eigen regel per handeling.
- `fields` bepaalt welke velden je ziet. Zonder regel zie je alle velden van onderwerpen die je mag lezen.

## Leesrechten volgen de zaak

Een bericht, notitie, document of taak hangt onder een zaak. Wie de zaak niet mag zien, mag ook niet zien wat eronder hangt: alleen al dát er een bericht over schuldhulp is, zegt genoeg. Het basisprofiel kent de zaaktypen niet en kan hun regels dus niet overschrijven. Daarom is er een functie voor:

- `readable(zaak)` is waar als de lezer het onderwerp waar `zaak` naar wijst mag lezen, volgens de leesregel van dat type.
- `readable(zaak, 'all')` is waar als de lezer daarbij ook alle velden ziet, dus zonder veldregel die iets verbergt.

Een profiel gebruikt het zoals elke andere regel. Wijst de verwijzing nergens heen, of is de zaak gewist, dan is het antwoord nee. Een regel mag naar een type leiden dat zelf ook `readable()` gebruikt, tot vier stappen diep. In een filter van een client mag het niet, net als `actor()`.

| Wie | bericht | notitie, document | taak |
|---|---|---|---|
| ziet de hele zaak (medewerker) | alles | alles | die van het eigen team of die persoon zelf |
| ziet een deel van de zaak (KCC) | dat het er is: soort, aan wie, wanneer | alleen wat die zelf toevoegde | alles behalve de toelichting |
| ziet een deel van de zaak (medewerker, zoals een adviseur) | niets | alleen wat die zelf toevoegde | die van het eigen team of die persoon zelf |
| ziet de zaak niet | niets | niets | alleen een taak voor het eigen team of die persoon zelf |
| geadresseerde | het eigen bericht, altijd | niets | de eigen taak |

Een notitie of document toevoegen kan alleen bij een zaak die je mag zien. Een zaak die er niet is en een zaak die je niet mag zien, geven dezelfde weigering. Voor `/query`, `/zoeken`, `/related`, `/audit`, de stroom en het bestand van een document geldt dezelfde regel; `tests/zaakrechten.rs` loopt ze per rol na.

Een bijlage bij een formulier (`/bijlagen/{id}`, zoals de foto bij een melding) is zo zichtbaar als het veld waar ze in staat:

- Wie een onderwerp mag lezen en daarin het veld met de url ziet, mag het bestand openen. Ziet het KCC het veld `fotos` niet, dan ook de foto niet.
- Verwijst er nog niets naar, dan kan alleen wie het bestand plaatste erbij.
- De url kennen is niet genoeg, ook niet via een omweg: een handeling waarin andermans bijlage staat, wordt geweigerd. Alleen wie het bestand plaatste (ook via hetzelfde kanaal) of het mag lezen, kan het ergens bij zetten.

Voor een document (`/bestanden/{id}`) geldt hetzelfde, met één verschil: wie het plaatste, houdt toegang. Het register houdt daarvoor per bestand bij welke onderwerpen ernaar verwijzen; een profiel hoeft er niets voor te doen.

## Rechten zijn relaties, en relaties zijn data

De kracht zit in de paden. Teams, zaaktypen en lidmaatschappen zijn gewone onderwerpen in het register, met een eigen klein profiel (`nl.vng.organisatie`): een team heeft `leden`, een zaaktype verwijst naar een `team`. De leesregel loopt via een pad naar `actor()`.

Zo zijn alle gevallen uit MijnGesprekken één regel:

| Wie | Waarom die het ziet |
|---|---|
| inwoner | is deelnemer (`gespreksdeelnames.partij`) |
| curator, bewindvoerder | is deelnemer, `namens` de inwoner, en mag daarom ook schrijven |
| behandelaar | zit in het team van het zaaktype van de zaak |
| KCC-medewerker | zit in het KCC-team, ziet alleen onderwerp en status (`fields`) |

Van buiten komt alleen de identiteit. Wie lid is van welk team, staat in het register, en wijzigt via events zoals alles. Een gemeente die dat al in een ander systeem bijhoudt (een IAM of FTV), laat dat systeem die events publiceren.

Vertegenwoordiging werkt hetzelfde. Een gemachtigde staat als deelname met rol `gemachtigde` in het gesprek, of het token draagt zowel de vertegenwoordigde als de gemachtigde (`sub` en `act.sub` uit RFC 8693), en de regel kijkt naar beide.

## Hoe het in de engine werkt

1. De query van de client wordt geparst. Variabelen zijn daar niet toegestaan.
2. De leesregel van het type wordt geparst bij het registreren van het profiel, en bij elke query wordt `actor()` ingevuld.
3. De engine voert `filter van de client AND leesregel` uit, als één boom, met dezelfde indexen en grenzen. Dat gebeurt vóór paginering, dus tellingen, offsets en cursors lekken niets.
4. De veldregel bepaalt de representatie, ook van elke `include`. Een verborgen veld ziet eruit als een veld zonder waarde.
5. Filteren, sorteren en zoeken op een veld dat je niet mag zien, geeft dezelfde fout als een onbekend veld. Hangt de veldregel af van het onderwerp (bijvoorbeeld "andere inwoners zien een melding zonder melder"), dan ziet het filter per onderwerp alleen de getoonde velden. Zo kun je met een filter niet raden wat er in een verborgen veld staat. `POST /zoeken` werkt net zo: de woordindex levert alleen kandidaten, en een zaak telt pas als de woorden in velden staan die je mag zien. Het is een POST, zodat een naam of adres niet in de toegangslogs komt.

Er wordt nooit tekst aan een query geplakt. Een regel kan niets uitdrukken wat de query-taal niet kan, en valt dus onder dezelfde grenzen.

**Uitlegbaar:** "waarom zie ik dit gesprek?" is een vraag die het register kan beantwoorden door de takken van de regel apart te draaien. Dat is ook de basis voor logging volgens de standaard Logboek Dataverwerkingen.

## Op de stroom

Een SSE-verbinding gebruikt dezelfde leesregel. Het register houdt per open stroom bij welke onderwerpen erin vallen. Verandert dat, door een nieuw event op het onderwerp of doordat jij uit een team gaat, dan stuurt het `subject.matched` of `subject.unmatched`, en vanaf dat moment komt er wel of niets meer van dat onderwerp.

Een verlopen token sluit de stroom niet hard af. De server stuurt `auth.expiring`, de client haalt een nieuw ticket en gaat verder met `Last-Event-ID`.

## Schrijven

Een handeling mag als elke commit erin past bij de handeling en door de regel komt. Een wijziging wordt beoordeeld op de stand ervoor, een nieuwe resource op de stand erna: je kunt geen gesprek starten waarin je zelf niet zou mogen schrijven. Velden die de handeling zelf zet (`set`, zoals `door`), kan een client niet meesturen. Een weigering is altijd één 403 zonder details, zodat je niet kunt aftasten welke onderwerpen bestaan (zoals in ZaakChat #28).

Systemen zoals Open Zaak of OneGround zijn ook een `actor()`. Het profiel geeft hun rechten per `source`: OneGround mag `nl.vng.gesprekken.*` schrijven met `source` gelijk aan zijn eigen URI. Alleen de bron die een onderwerp heeft gemaakt, mag het wissen (lab ADR-0004).

## Centraal beheer

Regels zijn data. Ze staan in het profiel en zijn te lezen via `GET /profiles`. Als VNG, de G4 of een gemeente regels centraal wil beheren (zoals met FTV), kan een beheertool ze daar ophalen, tonen en via `PUT /profiles/{id}` uitrollen. Het register hoeft daarvoor niets extra's te kunnen.

Een externe beslisser (AuthZEN, OPA) is daarom niet nodig. Wil een gemeente toch voor bepaalde schrijfacties een centrale ja/nee-vraag stellen, dan kan dat later als optionele haak in het schrijfpad. Voor lezen en bevragen nooit, want daar breekt het de eigenschappen hierboven.
