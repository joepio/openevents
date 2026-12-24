# Index van flows

Gegenereerd door `node diensten/index.mjs`. Niet met de hand aanpassen.

14 flows, 184 stappen, 31 bouwblokken.

## Flows

| Flow | Bron | Stappen | Module in OpenEvents |
|---|---|---|---|
| Bijstandsuitkering aanvragen en ontvangen | eigen blueprint | 19 | `bijstand` |
| Evenement organiseren | eigen blueprint | 14 | `evenementen` |
| Gehandicaptenparkeerkaart aanvragen | eigen blueprint | 17 | `gpk` |
| Klacht over de gemeente | eigen blueprint | 13 | `klachten` |
| Kwijtschelding gemeentelijke belastingen aanvragen | eigen blueprint | 15 | `kwijtschelding` |
| Schoolverzuim en verlof | eigen blueprint | 10 | `leerplicht` |
| Hulp bij schulden | eigen blueprint | 16 | `schuldhulp` |
| Subsidie aanvragen voor een activiteit (boven 50.000 euro) | eigen blueprint | 23 | `subsidie` |
| Trouwen of partnerschap regelen | eigen blueprint | 12 | `burgerlijkestand` |
| Vroegsignalering van schulden | eigen blueprint | 7 | `vroegsignalering` |
| Generieke klantroute (basis) | [VNG: Klantroutes dienstverlening voor gemeenten](https://vng.nl/artikelen/generieke-klantroutes) | 19 | geen |
| A. Melding openbare ruimte: gevaarlijk gat in het wegdek | [VNG: Klantroutes dienstverlening voor gemeenten](https://vng.nl/artikelen/generieke-klantroutes) | 6 | `openbareruimte` |
| B. Aanvraag parkeervergunning | [VNG: Klantroutes dienstverlening voor gemeenten](https://vng.nl/artikelen/generieke-klantroutes) | 6 | `parkeren` |
| C. Aanvraag (financiële) gezinsondersteuning | [VNG: Klantroutes dienstverlening voor gemeenten](https://vng.nl/artikelen/generieke-klantroutes) | 7 | geen |

## Bouwblokken: hoe vaak, en kan OpenEvents het al?

| Bouwblok | In flows | Stappen | OpenEvents |
|---|---|---|---|
| Aanvragen (`aanvragen`) | 12 | 14 | Een handeling van de module met een invoerschema; het formulier en de knop komen uit GET /handelingen. |
| Beoordelen (`beoordelen`) | 10 | 11 | Taak in de werkvoorraad die naar de besluit-handeling wijst; de module rekent. |
| Besluiten (`besluiten`) | 9 | 17 | Handeling die een besluit-resource maakt; één module beslist. |
| Situatie en hulpvraag verkennen (`situatie-verkennen`) | 8 | 9 | Handelingen gesprek-gepland en onderzoek-afgerond, zoals in de wmo-module. |
| Status volgen (`status-volgen`) | 8 | 8 | Lezen via OpenEvents (MijnOverheid, KCC) met de doelbinding van die werkstap. |
| Oriënteren (`orienteren`) | 7 | 8 | Een vraag van de module (POST /modules/{id}/vragen/{naam}): dezelfde regels als het besluit, zonder iets op te slaan. |
| Evalueren en feedback (`evalueren`) | 7 | 8 | Handeling beoordeeld (cijfer), zoals in openbareruimte. |
| Bezwaar of beroep (`rechtsmiddel`) | 7 | 7 | Module bezwaar (Awb); administratief beroep heeft nog geen module. |
| Aanvullen (`aanvullen`) | 6 | 8 | Handeling aanvulling-gevraagd, taak voor de inwoner, wekker op de hersteltermijn. |
| Informeren (`informeren`) | 6 | 8 | openevents.bericht vanuit reageer(). |
| Intrekken of stoppen (`intrekken`) | 6 | 6 | Handeling die termijnen en taken opruimt. |
| Overdragen aan ander team (`overdragen`) | 5 | 6 | Bericht of taak voor een team, of een handeling waarop een andere module reageert. |
| Product of voorziening leveren (`leveren`) | 5 | 6 | Resource die het product beschrijft (vergunning, toewijzing, document), zichtbaar in MijnProducten. |
| Ontvangst bevestigen (`ontvangst-bevestigen`) | 5 | 5 | openevents.bericht vanuit reageer(). |
| Termijn bewaken (`termijn-bewaken`) | 5 | 5 | openevents.wekker en wekker(). |
| Doorverwijzen (`doorverwijzen`) | 5 | 5 | Overdragen met bericht of taak aan een team of partner; nog geen aparte handeling. |
| Afbouwen, nazorg en afsluiten (`afsluiten`) | 4 | 8 | Status en taken afsluiten, eventueel een wekker voor nazorg. |
| Betalen (`betalen`) | 4 | 4 | Module betaling: nl.vng.betalingen.betaling.gevraagd en voldaan. |
| Gegevens ophalen (`gegevens-ophalen`) | 3 | 5 | stand()/query() op basisregistraties, of een handeling van een externe partij met een eigen rol (zoals het Inlichtingenbureau). |
| Afspraak maken (`afspraak`) | 3 | 4 | Een veld in de handeling en een eigen handeling om te verzetten; een wekker voor de herinnering. Een agendakoppeling ontbreekt nog. |
| Signaal of aanleiding (`signaleren`) | 3 | 4 | Een event van buiten (BRP-mutatie, signaal van een partner) of een handeling van de inwoner; een module kan erop reageren met een bericht of taak. |
| Uitbetalen (`uitbetalen`) | 3 | 4 | Gedeelde module uitbetaling: betaalopdracht en taak voor financiën; de dienst reageert op uitgevoerd. |
| Contact leggen (`contact`) | 3 | 3 | Klantcontact (profiel klantcontacten) en gesprek (Gesprekken API). |
| Plan of traject opstellen (`plan-maken`) | 3 | 3 | **nog niet**: Nog geen bouwblok; een plan als eigen resource met doelen, zoals een persoonlijk plan in wmo. |
| Ondersteuning uitvoeren (`ondersteunen`) | 3 | 3 | Toewijzing met gestart en gestopt, zoals in de wmo-module. |
| Gebruik en verplichtingen (`verplichtingen`) | 3 | 3 | **nog niet**: Nog geen bouwblok; controle als taak, handhaving als eigen module. |
| Verlopen en verlengen (`verlengen`) | 3 | 3 | Wekker voor de einddatum plus een handeling verlengd (parkeren, wmo-herindicatie). |
| Toetsen door anderen (`toetsen`) | 2 | 3 | Gedeelde module toetsen: een toets per team, elk team ziet alleen de eigen; de dienst reageert als alle toetsen klaar zijn. |
| Wijziging melden (`wijzigen`) | 2 | 3 | Twee handelingen van de dienst: melden en beoordelen. |
| Verantwoorden (`verantwoorden`) | 2 | 2 | Een handeling met bijlagen; een wekker op de datum van de activiteit voor de herinnering en de termijn. |
| Vaststellen (`vaststellen`) | 1 | 1 | Een handeling; het verschil gaat via uitbetaling of betaling. |
