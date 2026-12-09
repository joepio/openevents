# Klantinteracties-façade: Open Klant vervangen zonder KISS aan te passen

OpenEvents biedt de Klantinteracties-API (Open Klant 2) aan op
`/klantinteracties/api/v1`. KISS en andere apps die Open Klant gebruiken, wijzen naar
deze URL en merken verder niets. Het is de eerste stap van het migratiepad: je zet
OpenEvents ertussen voor de extra's (events, gesprekken, wie-mag-wat), en als je
doorzet, valt het oude register weg.

## Twee standen

| Stand | Instelling | Wat er gebeurt |
|---|---|---|
| **ertussen** | `OPENEVENTS_KLANTINTERACTIES_UPSTREAM` gezet | Elke aanroep gaat door naar Open Klant; het antwoord (ook een fout) komt ongewijzigd terug. Wat terugkomt, legt OpenEvents vast als events van het profiel `nl.vng.klantinteracties`. |
| **zelf** | geen upstream | Dezelfde API, uit het register. Open Klant is niet meer nodig. |

Overstappen:

1. Zet OpenEvents ertussen: `OPENEVENTS_KLANTINTERACTIES_UPSTREAM=http://openklant:8000/klantinteracties`
   en `OPENEVENTS_KLANTINTERACTIES_UPSTREAM_TOKEN=<token van Open Klant>`. Wijs de app
   naar OpenEvents. Alles wat langskomt, staat nu ook in het register.
2. Kopieer de rest: `POST /klantinteracties/import` (als beheerder). Dat leest alle
   resources van Open Klant, pagina voor pagina, en legt vast wat nog ontbreekt of
   veranderd is. Je kunt het vaker draaien.
3. Haal de upstream-instelling weg en herstart. Uuids blijven gelijk, dus de
   verwijzingen in de app (en in andere registers) blijven kloppen.

## Inloggen zoals bij Open Klant

KISS stuurt `Authorization: Token <token>`. Zulke vaste tokens staan in
`OPENEVENTS_API_TOKENS`, als `<token>=<actor>|<claim>=<waarde>`, gescheiden door `;`:

```
OPENEVENTS_API_TOKENS="kiss-geheim=urn:systeem:kiss|rol=kcc"
```

In de stand **zelf** bepalen de profielregels wat de actor mag. In de stand
**ertussen** is het antwoord rechtstreeks dat van Open Klant, zonder lokaal
rij- of veldfilter. Geef daarom alleen vertrouwde systeemaccounts met een vast
API-token expliciet toegang, bijvoorbeeld
`OPENEVENTS_KLANTINTERACTIES_UPSTREAM_ACTORS=urn:systeem:kiss`. Deze accounts
krijgen de volledige bevoegdheid van het ingestelde upstream-token; een lege
lijst geeft niemand doorgeeftoegang. Ook bij een upgrade is deze instelling nodig.
De afzonderlijke beheerimport blijft voor beheerders.

## Wat er is

Alleen wat KISS 3.2 gebruikt (nagelezen in de broncode van KISS):

- `partijen`: lijst met `soortPartij`, `partijIdentificator__objectId`,
  `partijIdentificator__codeSoortObjectId` (en codeObjecttype, codeRegister); ophalen;
  aanmaken. `expand=digitaleAdressen`.
- `partij-identificatoren`: lijst met `partijIdentificatorObjectId` en
  `partijIdentificatorCodeSoortObjectId`; ophalen; aanmaken; `PUT`.
- `digitaleadressen`: lijst met `adres`; ophalen; aanmaken.
  `expand=verstrektDoorBetrokkene.hadKlantcontact.leiddeTotInterneTaken`.
- `betrokkenen`: lijst met `wasPartij__url` / `__uuid`; aanmaken.
- `klantcontacten`: lijst met `hadBetrokkene__uuid`, `hadBetrokkene__wasPartij__url`,
  `onderwerpobject__onderwerpobjectidentificatorObjectId`; ophalen; aanmaken. Expand:
  `hadBetrokkenen(.digitaleAdressen)`, `leiddeTotInterneTaken`,
  `gingOverOnderwerpobjecten`, `omvatteBijlagen`. Nieuwste eerst.
- `actoren`: lijst met de `actoridentificator*`-filters; ophalen; aanmaken.
- `actorklantcontacten`, `internetaken`, `onderwerpobjecten`, `bijlagen`: aanmaken,
  ophalen, lijst.

`page` en `pageSize` werken zoals in Open Klant (`count`, `next`, `previous`).

## Hoe het in het register staat

Elke resource is een subject `urn:uuid:<uuid>` van type
`nl.vng.klantinteracties.<soort>`, bijna letterlijk zoals Open Klant hem geeft.
Verwijzingen (`wasPartij`, `hadKlantcontact`) staan er als subject. Lijsten in de
andere richting (`partij.digitaleAdressen`, `klantcontact.hadBetrokkenen`) staan er niet
in: dat zijn queries. Elke wijziging is een handeling (`...partij.aangemaakt`,
`...partij-identificator.gewijzigd`), dus alles staat in `/events`, met wie het deed.

Velden die Open Klant altijd toont (lege adressen, `volledigeNaam`,
`toegewezenAanActor`), vult de façade aan, zodat een app ze vindt.

## Verschil met Open Klant 2.17

KISS stuurt bij een contactverzoek `"nummer": ""`. Open Klant 2.17.0 slaat de eerste
op met een leeg nummer, en geeft daarna bij elk volgend contactverzoek een 500
(unique constraint op `nummer`). De façade nummert zelf (`default` in het profiel,
met een teller) en heeft dat probleem niet. In de stand ertussen gaat de fout van Open
Klant ongewijzigd door.

## Vergelijkingstest

`ketentests/kiss/` doet de aanroepen van KISS in de volgorde van KISS en vergelijkt de
antwoorden van Open Klant en van de façade: status, aantallen en de velden die KISS
leest. Zie de README daar.
