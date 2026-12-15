# Werkcontext: van werkplek naar doelbindingenregister

**Conceptcontract 0.1.0**, onderdeel van het [voorstel voor een open doelbindingenregister](doelbindingenregister.md). Het formaat van het beleidsregister en dat van de werkcontext hebben elk een eigen versie. Er is nog geen runtime-implementatie.

Bij het openen van contact contact-07 weet de werkplekbackend welke zaak bij het geverifieerde contact hoort. Het doelbindingenregister weet dat nog niet. De afspraak is: **de werkplekbackend bevestigt wat de medewerker nu doet; het register bepaalt welk doel en welke rechten daarbij horen.**

## Wie verklaart wat?

1. **De werkplekbackend** authenticeert de medewerker en leest de actieve taak of het contact uit zijn eigen bron, niet uit door de browser ingevulde claims. Hij controleert de organisatie, de actuele toewijzing, de toegestane rol in deze stap en de zaak die bij het contact hoort. Hij geeft pas daarna context af voor deze concrete handeling. Alleen een sessie, een KCC-rol of een door de inwoner genoemd zaaknummer volstaat niet.
2. **Het register** accepteert context alleen van een vooraf vertrouwde issuer die voor deze organisatie en werkstap mag verklaren. Het controleert dat de context bij de geauthenticeerde aanroeper en medewerker hoort, voor dit register bestemd is en nog geldig is. De actuele taak en zaakbinding moeten controleerbaar zijn bij een vertrouwde bron (rechtstreeks of via de issuer); een handtekening bewijst alleen wat is verklaard, niet dat de taak nog open is. Bij beëindiging, gewijzigde toewijzing of onbereikbare controle geen nieuwe levering. Geen terugval op ruimere sessierechten. Dit werkplekcontract wijzigt de afzonderlijke standaardwerkstap voor geauthenticeerde inwoners in ADR-0009 niet.
3. **Het register** koppelt de geverifieerde werkstap lokaal aan precies één actieve doelversie en verwerking, en past actor-, zaak- en veldregels toe. De issuer geeft geen doel-ID, autorisatiebesluit of veldlijst mee. Alleen bij dit geval is `actor('rol')` de geverifieerde contextrol en wordt `actor('vraagZaak')` afgeleid van `vraagZaak.id`, **na** controle van type en organisatie. `actor()` komt uit de geverifieerde actoridentiteit. Applicationele velden en browserheaders mogen deze waarden niet overschrijven.

## Wat geef je mee?

| Gegeven | Betekenis |
| --- | --- |
| Geauthenticeerde actor | Stabiele actorreferentie binnen de organisatie. Geen naam, BSN of andere dossiergegevens. |
| Organisatie (`tenant`) | Scope waarin actor, taak en zaak geldig zijn; het register gebruikt geen context van een andere organisatie. |
| Versie, werkstap en rol | `version` en een lokale sleutel `workflow`, met `role` voor de actieve werkstap. De registerbeheerder configureert de doelbinding. |
| Taak/contact (`taskRef`) | Verwijzing naar het concrete, actuele werk, zonder contactinhoud. |
| Zaak (`vraagZaak`) | Verplicht bij statuscontact: type en exacte ID binnen de tenant. Een verkeerde zaak, een ander type of een aanvraag om ruimere inzage mag geen extra dossiers opleveren. Het register begrenst ook lijstvragen altijd tot deze zaak vóór tellen en pagineren. |
| Uitgever, bestemming en geldigheid | Identificeerbare issuer, de bedoelde registerdienst, afgiftetijd en harde vervaltijd. |

Accepteer alleen een ondersteunde contractversie en eenduidige context. Begin bij iedere nieuwe taak of zaak met nieuwe context; maak `vraagZaak` geen vast attribuut van een gebruiker of hele sessie. Ook bij export en iedere nieuwe levering op een stroom geldt dezelfde contextcontrole, zolang het doel actueel en de context geldig is. Bij twijfel geen inzage. Leg de beslissing vast zoals in het hoofdvoorstel, zonder het token te loggen.

## Eerste transportprofiel: ondertekend token

De tabel beschrijft de **betekenis**, niet één verplicht transport. Een voorstel om mee te beginnen is een apart, kortlevend en door de werkplekbackend ondertekend JWT, server-naar-server over TLS. Een deployment kan dezelfde context ook via een beveiligde backchannel leveren, mits herkomst, actorbinding, bestemming en geldigheid even goed toetsbaar blijven. Een bestaand DigiD-token of ander inlogtoken hoeft niet te veranderen en telt zelf niet als werkcontext.

Voor het JWT-profiel stelt deze proef `typ: doelbinding-werkcontext+jwt` voor en maximaal 120 seconden geldigheid vanaf `iat`. Valideer het aparte tokentype, handtekening en algoritme tegen lokaal configuratiebeleid, `iss`, exacte `aud`, `sub`, tijdclaims en de binding aan de geauthenticeerde werkplekverbinding. Een ander soort token of een doorgezonden gebruikersclaim mag hier niet worden aanvaard. Zie [RFC 7519](https://www.rfc-editor.org/rfc/rfc7519.html) en [RFC 8725](https://www.rfc-editor.org/rfc/rfc8725.html#section-3) voor JWT-claims en validatie. De naam van het contextobject en het JWT-profiel zijn projectvoorstellen, geen bestaande normen.

Zie de [fictieve payload](../examples/purposes/zaakoverzicht/werkcontext-statusvraag.json). Die bevat geen handtekening of bruikbaar token. De tijden horen bij een vaste testklok. De werkplek stuurt geen dossierinhoud mee en bewaart de assertions niet in de browser of in logregels.

## Acceptatiegevallen voor twee implementaties

Vaste klok: `1893456001`, tenzij anders vermeld. Gebruik Demodam, `contact-07`, Z-01 en [het bestaande voorbeeldpakket](../examples/purposes/zaakoverzicht/register.json).

| Situatie | Verwachting |
| --- | --- |
| Geauthenticeerde medewerker-B; actief contact, geldige context voor Z-01, lokale binding actief | Eén zaak met `identificatie`, `titel` en `status`, ook als de medewerker elders behandelaar is. |
| Dezelfde context bij een expliciete aanvraag van Z-02 of een gelijk nummer in een andere tenant | Geen inzage; geen terugval op behandelrol of andere context. |
| De klok staat op `1893456120`, of het contact is intussen gesloten | Geen inzage, ook niet op een lopende stroom. |
| Geen lokale binding, onbekende contextversie, afwijkende actor of bestemming, of losse browserclaim | Geen inzage, ongeacht of de medewerker is ingelogd. |
