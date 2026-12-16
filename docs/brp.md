# BRP raadplegen bij een zaak

Een behandelaar haalt in de zaak de naam en het adres van de indiener op uit de BRP, en
gebruikt die in de brief. De BRP is hier **fictief**: een kleine dienst met zes verzonnen
personen, die de [BRP API Personen 2.7.0](https://github.com/BRP-API/Haal-Centraal-BRP-bevragen)
naspreekt. De koppeling zelf is echt: zij praat over HTTP en kent alleen een adres.

## Hoe het werkt

```
werkplek ── POST /werkplek/brp/{zaak} ──> OpenEvents ── POST …/personen ──> BRP
            (alleen de zaak)               doel, velden,   (BSN, fields)
                                           BSN, logboek
```

1. De werkplek noemt alleen de zaak. Wie de zaak niet mag zien, krijgt hier ook niets.
2. De server zoekt het ene **doel** bij die soort zaak en toetst de regels ervan. Geen doel
   is een weigering, ook voor een beheerder. Een doel of veld dat de client meestuurt, telt niet.
3. De persoon komt uit de zaak (`indiener`, `inwoner`). De server zoekt er het BSN bij. Het BSN
   gaat naar de BRP en nergens anders heen: niet naar de browser, het register of de serverlog.
4. Vóór de vraag komt er een regel in het **logboek**. Lukt dat niet, dan gaat de vraag niet door.
   Daarna komt de uitkomst erbij. Lukt dat niet, dan krijgt de behandelaar geen gegevens.
5. `fields` is precies de lijst van het doel. Het antwoord wordt nog eens op die lijst gefilterd.

### Keuzes

| Keuze | Waarom |
|---|---|
| Niets uit de BRP in het register | De BRP is de bron. Een kopie veroudert en moet je ook beveiligen en wissen. Uitzondering: een brief bevat de naam en het adres die erin staan. |
| Velden per doel, niet per medewerker | Dit is het strikte leesprofiel van [ADR-0009](adr/0009-doelbindingen.md), hier voor het eerst uitgevoerd, alleen voor de BRP. De engine zelf leest doelbindingen nog niet. |
| Ophalen met een knop | Een zaak openen is nog geen reden om de BRP te raadplegen. Een brief met BRP-velden haalt ze wel zelf op, bij elke nieuwe versie. |
| `POST` en `no-store` | De vraag laat een spoor na en het antwoord mag niet in een cache komen. |

### Signalen

| Signaal | Gevolg |
|---|---|
| Overleden, of persoonslijst vervallen | melding, geen brief met BRP-velden |
| Verblijft vastgesteld niet op dit adres | melding, geen brief met BRP-velden |
| Geheimhouding, in onderzoek, geëmigreerd, opgeschort | melding, de brief kan wel |

### Logboek

Elke raadpleging is een `openevents.raadpleging`: medewerker, werkstap, doel met versie,
verwerking, zaak, betrokkene, veldnamen, tijd en uitkomst. Nooit de inhoud of een BSN. Alleen de
server schrijft dit. De medewerker ziet de eigen raadplegingen, de rol `fg` ziet alles. De
betrokkene ziet dat het gebeurde en waarom, maar niet welke medewerker het was.

## Doelen instellen

[`examples/purposes/brp`](../examples/purposes/brp) bevat drie bestanden:

- `doelen.json`: per doel de grondslag, wie het mag gebruiken, en per soort zaak de persoon en de velden.
- `aansluiting.json`: welke werkstap welke versie van een doel gebruikt, en de verwerking in het eigen register.
- `identiteiten.json`: van persoon in de zaak naar BSN. Dit is een **stand-in**, zie hieronder.

Nu zijn er twee doelen: een bezwaarmaker aanschrijven (naam, aanhef, adres) en Wmo-onderzoek (naam,
adres, leeftijd). De grondslagen zijn een voorstel en niet juridisch getoetst. Een onbekend doel,
twee doelen voor één soort zaak of een regel die niet klopt, houdt het starten tegen.

| Variabele | Betekenis |
|---|---|
| `OPENEVENTS_BRP_URL` | basis-URL tot en met `/haalcentraal/api/brp`; zonder deze staat de koppeling uit |
| `OPENEVENTS_BRP_API_KEY` | gaat mee als `X-API-KEY` |
| `OPENEVENTS_BRP_DOELEN` | map met `doelen.json` en `aansluiting.json` |
| `OPENEVENTS_BRP_IDENTITEITEN` | pad naar het bestand met BSN's; met echte gegevens nooit in git |

## Lokaal draaien

```
cargo run -p openevents-brp-proef      # 127.0.0.1:8214
OPENEVENTS_BRP_URL=http://127.0.0.1:8214/haalcentraal/api/brp \
OPENEVENTS_BRP_API_KEY=fictieve-sleutel-demodam \
OPENEVENTS_BRP_DOELEN=examples/purposes/brp \
OPENEVENTS_BRP_IDENTITEITEN=examples/purposes/brp/identiteiten.json \
OPENEVENTS_MODULES=examples/modules OPENEVENTS_DEV_AUTH=true cargo run -p openevents-server
```

| Indiener | Wat je ziet |
|---|---|
| jan | gewoon antwoord |
| els | geheimhouding |
| karel | adres in onderzoek |
| ria | overleden |
| noor | geëmigreerd |
| tom | woont vastgesteld niet op het adres |

## Tests

- `cargo test -p openevents-brp-proef`: antwoorden en fouten van de fictieve BRP tegen het officiële
  OpenAPI-document, dat ongewijzigd in `crates/openevents-brp-proef/spec` staat.
- `cargo test -p openevents-server --test brp`: wie mag vragen, welke velden de BRP bereiken, logboek,
  signalen, storingen, te veel geleverde gegevens, en dat er geen BSN of adres in het register komt.
- `node smoke-brp.mjs` in `werkplek`: knop, sjabloon, brief en logboek in de browser, op een verse proef
  met de fictieve BRP erbij.
- `BRP_CONTRACT_URL=… cargo test -p openevents-brp-proef -- --ignored`: dezelfde vraag aan een andere
  BRP, zoals de mock van RvIG (`ghcr.io/brp-api/personen-mock`, poort 5010). Dit is nog niet gedraaid.

## Wat een echte aansluiting nog vraagt

1. **Toegang.** RvIG beschrijft de stappen in het
   [stappenplan BRP API](https://rvig.nl/sites/default/files/2025-05/Stappenplan%20onboarding%20BRP%20API.pdf):
   autorisatie, een PKIoverheid-certificaat met OIN, een account voor de proefomgeving en Diginetwerk.
   Ga na welke versie nu geldt.
2. **Inloggen met OAuth 2.0 en het certificaat.** De koppeling stuurt nu alleen een API-sleutel. Een gateway
   van de gemeente kan dit regelen, anders moet het in `brp.rs`.
3. **Van persoon naar BSN.** `identiteiten.json` moet een dienst worden, bijvoorbeeld op basis van de
   DigiD-login. Die hoort buiten het register, want het register bewaart geen BSN's ([wissen](wissen.md)).
4. **Juridische toets** van doelen, grondslagen en velden, en van wat de betrokkene in het logboek ziet.
5. **Bewaartermijn** van het logboek, en aansluiting op de standaard Logboek Dataverwerkingen.
6. **Elke brief controleren.** Alleen een brief met BRP-velden wordt tegengehouden bij overlijden. Een brief
   zonder die velden, of een geüploade DOCX, niet.

## BAG, RDW en KVK

Die volgen hetzelfde patroon: doel bij de zaak, vaste velden, logboek met `bron`, en een fictieve dienst
die tegen de officiële specificatie wordt getest. Ze zijn nog niet gebouwd. De BAG bevat geen
persoonsgegevens en kan zonder doel. Een kenteken of eenmanszaak kan wel over een persoon gaan.

De module `basisregistraties` blijft de demobron voor formulieren en modules, en staat hier los van.
