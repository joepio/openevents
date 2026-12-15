# ADR-0009: Rechten komen uit doelbindingen

- **Status:** Voorgesteld
- **Datum:** 2026-12-15

> [Proef voor een open doelbindingenregister](../doelbindingenregister.md): een strikter leesprofiel met één doel per werkstap, een JSON Schema en een interactieve, fictieve zaak. Dit is een alternatief voor het samenvoegen van doelen hieronder, geen wijziging van de engine.

## Context

Een profiel zegt per type wie wat mag zien en doen ([ADR-0004](0004-autorisatie-als-filter.md), [autorisatie](../autorisatie.md)). Dat werkt, maar een leesregel is één grote `OR`:

```
(gespreksdeelnames.partij = actor() OR gespreksdeelnames.actor = actor())
OR team = actor('team') OR actor('rol') IN ('kcc', 'systeem')
```

Elke tak is eigenlijk een **doel**: de inwoner ziet zijn eigen gesprek (inzage), de behandelaar ziet het om de zaak af te handelen, het KCC om de inwoner te woord te staan. De AVG eist dat je persoonsgegevens alleen verwerkt voor een welbepaald doel, met een grondslag (doelbinding, art. 5 en 6). In de regel staat dat doel niet. Daardoor:

- kan het register niet zeggen *waarom* iemand iets ziet, alleen *dat*;
- kan een opvraging niet gelogd worden met het doel erbij, wat de standaard Logboek Dataverwerkingen vraagt;
- kan een jurist of FG de regels niet toetsen zonder CQL2 te lezen;
- moet elke gemeente de regels zelf schrijven, terwijl de doelen voor een domein als Gesprekken overal hetzelfde zijn.

Er zijn twee bekende manieren om doelbinding technisch te maken:

1. **Een API per doelbinding**, zoals de BRP met het autorisatiebesluit: elke afnemer krijgt een vaste uitsnede. Goed te toetsen, maar elke nieuwe doelbinding is een nieuwe API. (Zo denkt Ronald Jobse erover.)
2. **Doelbinding als data**: één API, en de doelbinding bepaalt welk filter en welke velden je krijgt.

Het doel is dat VNG de doelbindingen later als beheerde specificatie publiceert: een **doelbindingenregister**, met per domein de doelen, hun grondslag en welke gegevens erbij horen. OpenEvents is de plek om dat eerst werkend te krijgen.

## Beslissing

**Rechten op persoonsgegevens komen uit doelbindingen. Een doelbinding is een eigen document met een vaste URI, los van het profiel, zodat het later door VNG beheerd kan worden.**

### Wat een doelbinding bevat

```json
{
  "id": "https://example.org/doelbindingen/gesprekken/behandelen",
  "version": "0.1.0",
  "title": "Gesprek voeren om een zaak te behandelen",
  "description": "De medewerker van het team dat de zaak behandelt, voert het gesprek met de inwoner over die zaak.",
  "legalBasis": [
    { "type": "avg-6-1-e", "title": "Taak van algemeen belang", "source": "https://wetten.overheid.nl/BWBR0011468" }
  ],
  "actor": "actor('rol') = 'medewerker'",
  "access": {
    "nl.vng.gesprekken.gesprek": {
      "read": "team = actor('team')",
      "fields": "*",
      "actions": ["nl.vng.gesprekken.gesprek.afgesloten"]
    },
    "nl.vng.gesprekken.bijdrage": {
      "read": "gesprek.team = actor('team')",
      "fields": "*",
      "actions": ["nl.vng.gesprekken.bijdrage.toegevoegd"]
    }
  }
}
```

- `id`, `version`, `title`, `description`: wat het doel is, in taal die een FG kan toetsen.
- `legalBasis`: een of meer grondslagen (AVG art. 6 lid 1 sub a tot f, eventueel met een wet als bron). Waarden sluiten aan op DPV (W3C Data Privacy Vocabulary, `dpv:hasLegalBasis`), zodat het ook als linked data te publiceren is.
- `actor`: voor wie de doelbinding geldt, als regel op het token (rol, soort actor). Leeg betekent iedereen, zoals bij inzage door de betrokkene zelf.
- `access`: per type een leesfilter (`read`, CQL2 met `actor()` en paden, zoals nu), de velden (`fields`, `"*"` of een lijst), de handelingen die onder dit doel vallen (`actions`) en of je mag opvragen wat over iemand anders gaat (`about: true`).

Bewaartermijnen blijven op het type in het profiel (`retention`): die volgen uit de Archiefwet en de selectielijst, niet uit het doel.

### Wat een gemeente zelf invult

Een doelbinding van VNG is voor alle gemeenten gelijk. Twee dingen zijn lokaal en staan in een kleine **aansluiting** per register:

```json
{
  "purpose": "https://example.org/doelbindingen/gesprekken/behandelen",
  "processingActivity": "https://demodam.nl/verwerkingsregister/klantcontact-zaken",
  "actor": "actor('rol') IN ('behandelaar', 'medewerker')"
}
```

- `processingActivity`: de verwerking in het eigen verwerkingsregister (AVG art. 30). Dat id gaat in het logboek.
- `actor`: optioneel, een lokale invulling van wie de rol heeft. Het mag de regel van VNG alleen versmallen (de twee worden met `AND` gecombineerd).

Een register zonder aansluiting voor een doelbinding past die doelbinding niet toe. Zo kiest elke gemeente welke doelen zij gebruikt.

### Hoe het register het gebruikt

1. **Lezen.** De leesregel van een type wordt de `OR` van de `read`-filters van alle doelbindingen waarvan de `actor`-regel geldt. Het register bewaart per tak welk doel het is. Verder werkt alles zoals in ADR-0004: één boom, voor paginering, ook op de stroom.
2. **Velden.** Per onderwerp zie je de velden van de doelbindingen die dat onderwerp toelieten, samengevoegd. Het KCC-doel met een korte veldenlijst en het behandeldoel met `*` geven dus elk hun eigen representatie, per onderwerp.
3. **Doel meesturen.** Een client mag een of meer doelen meesturen (`"purpose": [...]` in de body van `/query`, of de header `Purpose` op de stroom). Dan gelden alleen die doelen. Dat is versmallen, nooit verruimen. Een register kan per actor eisen dat er een doel wordt meegestuurd (`requirePurpose`), zodat een medewerker niet "alles" opvraagt.
4. **Handelingen.** Een handeling mag als ze in `actions` staat van een doelbinding die geldt, en de `rule` van de handeling in het profiel waar is. De `rule` blijft over de stand gaan (`momentEindeGesprek IS NULL`); de doelbinding zegt wie en waarom.
5. **Logboek.** Elke opvraging en elke handeling wordt gelogd met actor, de onderwerpen, het doel dat ze toeliet en de `processingActivity` uit de aansluiting, in de vorm van de standaard Logboek Dataverwerkingen. Omdat het register per tak weet welk doel matchte, is dat per onderwerp te zeggen, en kan de betrokkene later zien wie zijn gegevens waarvoor gebruikte.
6. **Uitleggen.** `GET /subjects/{id}/why` geeft voor de aanroeper welke doelbindingen dit onderwerp toelaten.

### De API per doelbinding is een weergave

Ronalds model volgt hier zonder extra werk uit:

- `GET /purposes` en `GET /purposes/{id}`: de doelbindingen die dit register toepast, met grondslag en aansluiting.
- `GET /purposes/{id}/openapi.json`: een OpenAPI met alleen de types, velden en handelingen van dat doel, en de grondslag in de beschrijving. Dat is het contract dat een jurist toetst en een afnemer krijgt.
- `/purposes/{id}/query` en `/purposes/{id}/events`: dezelfde endpoints met het doel vast ingevuld. Voor een afnemer is dat letterlijk een eigen API per doelbinding.

Eén engine, één register, en toch per doelbinding een eigen, toetsbare API.

### Wat in het profiel blijft

Het profiel houdt types, schema's, verwijzingen, handelingen, bewaartermijnen en `mine`. `rules.read`, `rules.fields` en `rules.about` vervallen: dat staat in de doelbindingen. `rules.create` en `rules.write` worden `actions` in een doelbinding. Inzage door de betrokkene zelf is ook een doelbinding (AVG art. 15), meestal met `read` gelijk aan de `mine`-regel.

Er komt geen migratie voor oude profielen: OpenEvents is nog in de vroege fase.

### Weg naar een VNG-specificatie

1. **Nu, in OpenEvents:** doelbindingen als JSON-bestanden naast de profielen (`examples/purposes/`), met de Gesprekken-doelen als eerste uitgewerkt voorbeeld. De voorbeelden zijn nog geen configuratie voor de engine. Doelgebonden logging en `/purposes/{id}/openapi.json` zijn beoogde vervolgstappen.
2. **Daarna, in het VNG API Lab** (alleen in `next`): een schema voor een doelbinding (`schemas/doelbinding/next.json`), een pattern voor hoe een register het toepast (meesturen, versmallen, loggen, de weergave per doel), en de doelbindingen per domein naast de domeinschema's (`schemas/gesprekken/doelbindingen/next.json`). Het register haalt ze op zoals nu de gedeelde schema's: met `$ref`, ingelezen bij het registreren, lokale kopie mogelijk.
3. **Op termijn:** VNG beheert het register van doelbindingen, met versies, vaste URI's en een status (concept, vastgesteld). Gemeenten verwijzen er vanuit hun verwerkingsregister naar.

De kern van wat VNG beheert is dus het doel, de grondslag en welke gegevens erbij horen. Hoe een register het afdwingt (CQL2, OpenEvents) is een implementatie, al is het filter wel nodig om het machineleesbaar te maken.

## Gevolgen

- Een FG of jurist toetst per doelbinding, niet per regel CQL2. De `title`, `legalBasis` en de gegenereerde OpenAPI zijn genoeg.
- Het logboek kan per opvraging het doel noemen. Dat is de stap die nu ontbreekt.
- Een gemeente schrijft geen regels meer, ze kiest doelbindingen en koppelt ze aan haar verwerkingsregister.
- De filters in een doelbinding gebruiken veldnamen van de gedeelde schema's. Een doelbinding hangt dus aan een schemaversie, en verandert mee als het schema verandert.
- Velden samenvoegen per onderwerp is duurder dan één veldregel per actor. De engine moet per onderwerp bijhouden welke takken matchten. Dat gebeurt al voor `subject.matched` op de stroom.
- Lokaal recht dat niet in een VNG-doelbinding past, kan in een eigen doelbinding van de gemeente, met een eigen URI. Het mechanisme is hetzelfde.

## Open vragen

- **Veldnamen.** Engels camelCase zoals JSON Commit (generiek protocol), of Nederlands zoals de domeinschema's in het lab? Dit voorstel kiest Engels voor de structuur en Nederlands voor de inhoud.
- **Relatie met AuthZEN.** Het NLgov AuthZEN-profiel heeft `processing_activity_id`. Een doel meesturen past daarop. Is een AuthZEN-aanroep daarmee een tweede manier om hetzelfde register te bevragen, of laten we AuthZEN weg zoals in ADR-0004?
- **FSC.** Bij verkeer tussen organisaties legt een FSC-contract vast welke organisatie welke dienst mag gebruiken. Moet een doelbinding naar een FSC-dienst verwijzen, of is `/purposes/{id}/query` zelf de dienst in het contract?
- **Wie stelt vast.** Wie bij VNG of een gemeente zet een doelbinding op "vastgesteld", en hoe zie je dat terug (ondertekening, status, git-historie)?
