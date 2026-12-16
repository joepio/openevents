# Index van flows

Gegenereerd door `node diensten/index.mjs`. Niet met de hand aanpassen.

6 flows, 70 stappen, 26 bouwblokken.

## Flows

| Flow | Bron | Stappen | Module in OpenEvents |
|---|---|---|---|
| Gehandicaptenparkeerkaart aanvragen | eigen blueprint | 17 | `gpk` |
| Kwijtschelding gemeentelijke belastingen aanvragen | eigen blueprint | 15 | `kwijtschelding` |
| Generieke klantroute (basis) | [VNG: Klantroutes dienstverlening voor gemeenten](https://vng.nl/artikelen/generieke-klantroutes) | 19 | geen |
| A. Melding openbare ruimte: gevaarlijk gat in het wegdek | [VNG: Klantroutes dienstverlening voor gemeenten](https://vng.nl/artikelen/generieke-klantroutes) | 6 | `openbareruimte` |
| B. Aanvraag parkeervergunning | [VNG: Klantroutes dienstverlening voor gemeenten](https://vng.nl/artikelen/generieke-klantroutes) | 6 | `parkeren` |
| C. Aanvraag (financiële) gezinsondersteuning | [VNG: Klantroutes dienstverlening voor gemeenten](https://vng.nl/artikelen/generieke-klantroutes) | 7 | geen |

## Bouwblokken: hoe vaak, en kan OpenEvents het al?

| Bouwblok | In flows | Stappen | OpenEvents |
|---|---|---|---|
| Aanvragen (`aanvragen`) | 5 | 5 | Een handeling van de module met een invoerschema; het formulier en de knop komen uit GET /handelingen. |
| Oriënteren (`orienteren`) | 4 | 5 | Een vraag van de module (POST /modules/{id}/vragen/{naam}): dezelfde regels als het besluit, zonder iets op te slaan. |
| Informeren (`informeren`) | 4 | 5 | openevents.bericht vanuit reageer(). |
| Product of voorziening leveren (`leveren`) | 4 | 4 | Resource die het product beschrijft (vergunning, toewijzing, document), zichtbaar in MijnProducten. |
| Situatie en hulpvraag verkennen (`situatie-verkennen`) | 3 | 4 | Handelingen gesprek-gepland en onderzoek-afgerond, zoals in de wmo-module. |
| Ontvangst bevestigen (`ontvangst-bevestigen`) | 3 | 3 | openevents.bericht vanuit reageer(). |
| Status volgen (`status-volgen`) | 3 | 3 | Lezen via OpenEvents (MijnOverheid, KCC) met de doelbinding van die werkstap. |
| Beoordelen (`beoordelen`) | 3 | 3 | Taak in de werkvoorraad die naar de besluit-handeling wijst; de module rekent. |
| Besluiten (`besluiten`) | 3 | 3 | Handeling die een besluit-resource maakt; één module beslist. |
| Afbouwen, nazorg en afsluiten (`afsluiten`) | 2 | 4 | Status en taken afsluiten, eventueel een wekker voor nazorg. |
| Overdragen aan ander team (`overdragen`) | 2 | 3 | Bericht of taak voor een team, of een handeling waarop een andere module reageert. |
| Gegevens ophalen (`gegevens-ophalen`) | 2 | 2 | stand()/query() op basisregistraties, of een handeling van een externe partij met een eigen rol (zoals het Inlichtingenbureau). |
| Aanvullen (`aanvullen`) | 2 | 2 | Handeling aanvulling-gevraagd, taak voor de inwoner, wekker op de hersteltermijn. |
| Betalen (`betalen`) | 2 | 2 | Module betaling: nl.vng.betalingen.betaling.gevraagd en voldaan. |
| Intrekken of stoppen (`intrekken`) | 2 | 2 | Handeling die termijnen en taken opruimt. |
| Bezwaar of beroep (`rechtsmiddel`) | 2 | 2 | Module bezwaar (Awb); administratief beroep heeft nog geen module. |
| Plan of traject opstellen (`plan-maken`) | 2 | 2 | **nog niet**: Nog geen bouwblok; een plan als eigen resource met doelen, zoals een persoonlijk plan in wmo. |
| Doorverwijzen (`doorverwijzen`) | 2 | 2 | Overdragen met bericht of taak aan een team of partner; nog geen aparte handeling. |
| Ondersteuning uitvoeren (`ondersteunen`) | 2 | 2 | Toewijzing met gestart en gestopt, zoals in de wmo-module. |
| Gebruik en verplichtingen (`verplichtingen`) | 2 | 2 | **nog niet**: Nog geen bouwblok; controle als taak, handhaving als eigen module. |
| Verlopen en verlengen (`verlengen`) | 2 | 2 | Wekker voor de einddatum plus een handeling verlengd (parkeren, wmo-herindicatie). |
| Evalueren en feedback (`evalueren`) | 2 | 2 | Handeling beoordeeld (cijfer), zoals in openbareruimte. |
| Afspraak maken (`afspraak`) | 1 | 2 | Een veld in de handeling en een eigen handeling om te verzetten; een wekker voor de herinnering. Een agendakoppeling ontbreekt nog. |
| Signaal of aanleiding (`signaleren`) | 1 | 2 | Een event van buiten (BRP-mutatie, signaal van een partner) of een handeling van de inwoner; een module kan erop reageren met een bericht of taak. |
| Termijn bewaken (`termijn-bewaken`) | 1 | 1 | openevents.wekker en wekker(). |
| Contact leggen (`contact`) | 1 | 1 | Klantcontact (profiel klantcontacten) en gesprek (Gesprekken API). |
