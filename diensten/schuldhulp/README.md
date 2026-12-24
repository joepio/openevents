# Hulp bij schulden

Van aanmelding tot nazorg: gesprek, budgetplan, besluit, schuldregeling met alle
schuldeisers en uitdeling. De test met het echtpaar volgt de casus uit de uitvraag van
Gouda ([TenderNed 378247](https://www.tenderned.nl/aankondigingen/overzicht/378247)).

- [blueprint.json](blueprint.json): 16 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [schuldhulp](../../examples/modules/schuldhulp/)

Klantreizen als test:

- [Casus uit de aanbesteding van Gouda (TenderNed 378247, bijlage A5): echtpaar in gemeenschap van goederen, drie schuldeisers, geen afloscapaciteit, vermogen verdelen, een vierde schuld, nazorg](../../examples/modules/schuldhulp/tests/casus-gouda-echtpaar.json)
- [Dreigende ontruiming: gesprek binnen drie werkdagen; schuldbemiddeling met een weigeraar, dwangakkoord, sparen met hercontroles; stoppen kan pas na een waarschuwing](../../examples/modules/schuldhulp/tests/spoed-weigering-dwangakkoord.json)

## Ontwerpkeuzes

- **Elke schuldeiser een eigen, smalle toegang.** Hij ziet zijn vordering en het voorstel, niet die van anderen.
- **Rekenen op een plek.** De vraag `verdeling` en het voorstel gebruiken dezelfde functie.
- **Geen tweede proces.** Een lopend traject blokkeert een nieuwe aanmelding, ook van de partner (eis Gouda).

## Nog niet gedekt

- De vtlb-berekening zelf, kredietverlening door een kredietbank, moratorium (Wgs art. 5) en de Wsnp.
- Schuldenknooppunt.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.
- Elke medewerker kan berichten lezen, ook als het dossier zelf dicht is. Daarom staan er geen bedragen of redenen in berichten. De echte oplossing is een leesregel op berichten die de zaak volgt.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| aanmelden | aanmelden | aanvragen | Vraagt hulp, of iemand doet dat samen met de inwoner | Bevestiging met de datum voor het eerste gesprek |  | Vroegsignalering of ketenpartner kan aanmelden | `aangemeld` | mijn-zaken |
| aanmelden | gesprek | situatie-verkennen | Vertelt wat er speelt | Gesprek binnen vier weken, bij dreiging binnen drie werkdagen | Consulent legt de hulpvraag vast; vanaf dan loopt de beslistermijn | Wekker | `eerste-gesprek-gevoerd` | schuldhulp |
| in kaart brengen | budget | gegevens-ophalen | Levert inkomsten en uitgaven aan | Budgetplan in de zaak | Consulent rekent met het vrij te laten bedrag | Recofa-calculator (nu met de hand overgenomen) | `budget-vastgesteld`, **ontbreekt** | schuldhulp |
| in kaart brengen | schulden | gegevens-ophalen | Zoekt brieven bij elkaar | Lijst met schulden | Consulent voegt schulden toe |  | `opgevoerd` | schuldhulp |
| besluiten | besluit | besluiten | Leest of er hulp komt en wat er wordt verwacht | Beschikking met plan van aanpak | Consulent besluit binnen de termijn |  | `besloten` | schuldhulp |
| in kaart brengen | stabiliseren | ondersteunen | Komt tot rust, vaste lasten worden betaald | Gesprekken en afspraken |  |  | `gesprek-gevoerd` | schuldhulp |
| regelen | saldo | gegevens-ophalen |  |  | Schuldeiser geeft het saldo op, of de consulent schat het | Eigen toegang voor de schuldeiser | `regeling-gestart`, `saldo-opgegeven` | schuldeiser |
| regelen | voorstel | plan-maken | Ziet wat de schuldeisers krijgen | Voorstel in de zaak | Module verdeelt; preferent krijgt het dubbele percentage | Vraag verdeling | `voorstel-gedaan`, vraag `verdeling` | schuldhulp |
| regelen | antwoord | beoordelen |  |  | Schuldeiser gaat akkoord of weigert met een reden |  | `voorstel-beantwoord` | schuldeiser |
| regelen | dwang | besluiten | Hoort dat de rechter meekijkt | Uitleg over de zitting | Consulent vraagt een dwangakkoord | Rechtbank | `dwangakkoord-gevraagd`, `dwangakkoord-uitgesproken` | schuldhulp |
| aflossen | uitdelen | uitbetalen | Lost af, of sluit af met een saneringskrediet | Overzicht per schuldeiser | Consulent deelt uit; elk half jaar een controle | Financiële administratie | `uitgedeeld` | schuldhulp |
| aflossen | waarschuwen | verplichtingen | Komt afspraken niet na | Brief: wat, voor wanneer, en wie kan helpen |  |  | `gewaarschuwd` | schuldhulp |
| aflossen | stoppen | besluiten | Traject stopt | Beschikking met reden | Alleen na een waarschuwing, of op verzoek |  | `beeindigd` | schuldhulp |
| nazorg | nazorg | evalueren | Kan weer zelf verder | Gesprek na drie en zes maanden |  | Wekkers | `afgerond` | schuldhulp |
| in kaart brengen | status | status-volgen | Belt: hoe staat het ervoor? | KCC ziet status en termijn, geen bedragen |  |  |  | statuscontact |
| besluiten | bezwaar | rechtsmiddel | Is het niet eens met een besluit | Uitleg in de beschikking |  |  | **ontbreekt** |  |
