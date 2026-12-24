# Privacyoverzicht: Hulp voor een kind of jongere

Gegenereerd door `node diensten/privacy.mjs jeugdhulp` uit het profiel `nl.vng.jeugdhulp` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Hulpvraag jeugd | `jeugdige` | Identificerend |  | 20 jaar na afgesloten |
| Hulpvraag jeugd | `jeugdigeActor` | Identificerend |  | 20 jaar na afgesloten |
| Hulpvraag jeugd | `geboortedatum` | Identificerend |  | 20 jaar na afgesloten |
| Hulpvraag jeugd | `ouder1` | Identificerend |  | 20 jaar na afgesloten |
| Hulpvraag jeugd | `ouder2` | Identificerend |  | 20 jaar na afgesloten |
| Hulpvraag jeugd | `geenInzage` | Identificerend |  | 20 jaar na afgesloten |
| Hulpvraag jeugd | `vraag` | Gezondheid | **art. 9** | 20 jaar na afgesloten |
| Hulpvraag jeugd | `onderzoek` | Gezondheid | **art. 9** | 20 jaar na afgesloten |
| Hulpvraag jeugd | `tekenaars` | Identificerend |  | 20 jaar na afgesloten |
| Hulpvraag jeugd | `getekend` | Identificerend |  | 20 jaar na afgesloten |
| Hulpvraag jeugd | `besluit` | Gezondheid | **art. 9** | 20 jaar na afgesloten |
| Verhaal van een betrokkene | `van` | Identificerend |  | 20 jaar na op |
| Verhaal van een betrokkene | `tekst` | Gezondheid | **art. 9** | 20 jaar na op |
| Zorg over de veiligheid | `zorg` | Gezondheid | **art. 9** | 20 jaar na op |
| Toegewezen jeugdhulp | `jeugdige` | Identificerend |  | 20 jaar na afgesloten |
| Toegewezen jeugdhulp | `jeugdigeActor` | Identificerend |  | 20 jaar na afgesloten |
| Toegewezen jeugdhulp | `naam` | Identificerend |  | 20 jaar na afgesloten |
| Toegewezen jeugdhulp | `geboortedatum` | Identificerend |  | 20 jaar na afgesloten |
| Toegewezen jeugdhulp | `hulp` | Gezondheid | **art. 9** | 20 jaar na afgesloten |
| Toegewezen jeugdhulp | `doel` | Gezondheid | **art. 9** | 20 jaar na afgesloten |
| Toegewezen jeugdhulp | `evaluaties` | Gezondheid | **art. 9** | 20 jaar na afgesloten |
| Toegewezen jeugdhulp | `perspectief` | Gezondheid | **art. 9** | 20 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Hulp vragen voor een kind | `actor('rol') = 'inwoner'` | `jeugdige`, `vraag`, `spoed`, `familieplan` (niets anders) |
| Verwijzen naar jeugdhulp | `actor('rol') = 'verwijzer'` | `jeugdige`, `soort`, `vraag`, `hulp`, `aanbieder`, `spoed` (niets anders) |
| Mijn verhaal vertellen | `ouder1 = actor() OR ouder2 = actor() OR jeugdigeActor = actor()` | `tekst` (niets anders) |
| Hulpvraag oppakken | `actor('rol') = 'medewerker' AND actor('team') = 'jeugd'` | `woonplaatsbeginsel`, `toelichting` (niets anders) |
| Onderzoek en verslag vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'jeugd'` | `problemen`, `eigenKracht`, `nodig`, `kindGesproken`, `geenGesprek` (niets anders) |
| Verslag tekenen | `ouder1 = actor() OR ouder2 = actor() OR jeugdigeActor = actor()` | `hulpAanvragen`, `opmerking` (niets anders) |
| Besluiten over jeugdhulp | `actor('rol') = 'medewerker' AND actor('team') = 'jeugd'` | `toekennen`, `hulp`, `doel`, `vorm`, `pgbPlan`, `aanbieder`, `uren`, `van`, `tot`, `motivering` (niets anders) |
| Kiezen welke ouder meeleest | `jeugdigeActor = actor()` | `ouder`, `toegestaan` (niets anders) |
| Zorg over veiligheid melden | `actor('rol') = 'medewerker' AND actor('team') = 'jeugd'` | `zorg`, `naar` (niets anders) |
| Hulpvraag intrekken | `ouder1 = actor() OR ouder2 = actor() OR jeugdigeActor = actor()` | niets |
| Hulp gestart | `actor('rol') = 'aanbieder' AND aanbieder = actor('aanbieder')` | `op` (niets anders) |
| Evaluatie vastleggen | `(actor('rol') = 'aanbieder' AND aanbieder = actor('aanbieder')) OR (actor('rol') = 'medewerker' AND actor('team') = 'jeugd')` | `doelBehaald`, `toelichting` (niets anders) |
| Plan voor na 18 jaar vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'jeugd'` | `plan` (niets anders) |
| Hulp beëindigen | `actor('rol') = 'systeem' OR (actor('rol') = 'aanbieder' AND aanbieder = actor('aanbieder')) OR (actor('rol') = 'medewerker' AND actor('team') = 'jeugd')` | `reden` (niets anders) |

## Wie ziet wat, en waarom

### Eigen zaak volgen

Ouders en jongere zien de zaak; ieder ziet alleen het eigen verhaal.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en Jeugdwet, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Hulpvraag jeugd** waar `ouder1 = actor() OR ouder2 = actor() OR jeugdigeActor = actor()`: alles: `nummer`, `jeugdige`, `jeugdigeActor`, `geboortedatum`, `ouder1`, `ouder2`, `geenInzage`, `bron`, `vraag` (art. 9), `spoed`, `familieplan`, `familieplanVoor`, `gemeld`, `onderzoekVoor`, `beslisTot`, `behandelaar`, `onderzoek` (art. 9), `tekenaars`, `getekend`, `besluit` (art. 9), `team`, `status`, `afgesloten`
- **Verhaal van een betrokkene** waar `van = actor()`: alles: `zaak`, `van`, `tekst` (art. 9), `op`
- **Toegewezen jeugdhulp** waar `ouder1 = actor() OR ouder2 = actor() OR jeugdigeActor = actor()`: alles: `zaak`, `jeugdige`, `jeugdigeActor`, `naam`, `geboortedatum`, `hulp` (art. 9), `doel` (art. 9), `vorm`, `aanbieder`, `uren`, `van`, `tot`, `gestart`, `evaluaties` (art. 9), `status`, `reden`, `afgesloten`, `perspectief` (art. 9)

### Jeugdhulp onderzoeken en toekennen

Het team ziet het hele dossier, ook de zorgmeldingen.

- **Werkstap**: `jeugd` (verwerking https://example.org/demodam/verwerkingen/jeugdhulp)
- **Wie**: `actor('team') = 'jeugd'`
- **Grondslag**: Jeugdwet hoofdstuk 2, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Hulpvraag jeugd** waar `true`: alles: `nummer`, `jeugdige`, `jeugdigeActor`, `geboortedatum`, `ouder1`, `ouder2`, `geenInzage`, `bron`, `vraag` (art. 9), `spoed`, `familieplan`, `familieplanVoor`, `gemeld`, `onderzoekVoor`, `beslisTot`, `behandelaar`, `onderzoek` (art. 9), `tekenaars`, `getekend`, `besluit` (art. 9), `team`, `status`, `afgesloten`
- **Verhaal van een betrokkene** waar `true`: alles: `zaak`, `van`, `tekst` (art. 9), `op`
- **Toegewezen jeugdhulp** waar `true`: alles: `zaak`, `jeugdige`, `jeugdigeActor`, `naam`, `geboortedatum`, `hulp` (art. 9), `doel` (art. 9), `vorm`, `aanbieder`, `uren`, `van`, `tot`, `gestart`, `evaluaties` (art. 9), `status`, `reden`, `afgesloten`, `perspectief` (art. 9)
- **Zorg over de veiligheid** waar `true`: alles: `zaak`, `zorg` (art. 9), `naar`, `door`, `op`

### Verwijzen naar jeugdhulp

De verwijzer stuurt een verwijzing en ziet daarna niets.

- **Werkstap**: `jeugd-verwijzen` (verwerking https://example.org/demodam/verwerkingen/jeugdhulp)
- **Wie**: `actor('rol') = 'verwijzer'`
- **Grondslag**: Jeugdwet art. 2.6, nog te toetsen

### Jeugdhulp leveren

De aanbieder ziet alleen de eigen toewijzing.

- **Werkstap**: `jeugd-aanbieder` (verwerking https://example.org/demodam/verwerkingen/jeugdhulp)
- **Wie**: `actor('rol') = 'aanbieder'`
- **Grondslag**: Jeugdwet art. 7.4.0, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Toegewezen jeugdhulp** waar `aanbieder = actor('aanbieder')`: alles: `zaak`, `jeugdige`, `jeugdigeActor`, `naam`, `geboortedatum`, `hulp` (art. 9), `doel` (art. 9), `vorm`, `aanbieder`, `uren`, `van`, `tot`, `gestart`, `evaluaties` (art. 9), `status`, `reden`, `afgesloten`, `perspectief` (art. 9)

### Een statusvraag beantwoorden

Het KCC ziet nummer, status en termijn, niet de inhoud.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Hulpvraag jeugd** waar `ouder1 = actor('contactPersoon')`: `nummer`, `status`, `gemeld`, `beslisTot`, `behandelaar`

## Matrix: veld per werkstap

**Hulpvraag jeugd**

| Veld | mijn-zaken | jeugd | statuscontact |
|---|---|---|---|
| `jeugdige` | ja | ja |  |
| `jeugdigeActor` | ja | ja |  |
| `geboortedatum` | ja | ja |  |
| `ouder1` | ja | ja |  |
| `ouder2` | ja | ja |  |
| `geenInzage` | ja | ja |  |
| `vraag` | ja | ja |  |
| `onderzoek` | ja | ja |  |
| `tekenaars` | ja | ja |  |
| `getekend` | ja | ja |  |
| `besluit` | ja | ja |  |

**Verhaal van een betrokkene**

| Veld | mijn-zaken | jeugd |
|---|---|---|
| `van` | ja | ja |
| `tekst` | ja | ja |

**Zorg over de veiligheid**

| Veld | jeugd |
|---|---|
| `zorg` | ja |

**Toegewezen jeugdhulp**

| Veld | mijn-zaken | jeugd | jeugd-aanbieder |
|---|---|---|---|
| `jeugdige` | ja | ja | ja |
| `jeugdigeActor` | ja | ja | ja |
| `naam` | ja | ja | ja |
| `geboortedatum` | ja | ja | ja |
| `hulp` | ja | ja | ja |
| `doel` | ja | ja | ja |
| `evaluaties` | ja | ja | ja |
| `perspectief` | ja | ja | ja |

## Nog open

- Eigen zaak volgen: grondslag nog niet vastgesteld ("AVG art. 15 en Jeugdwet, nog te toetsen").
- Eigen zaak volgen: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Jeugdhulp onderzoeken en toekennen: grondslag nog niet vastgesteld ("Jeugdwet hoofdstuk 2, nog te toetsen").
- Jeugdhulp onderzoeken en toekennen: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Verwijzen naar jeugdhulp: grondslag nog niet vastgesteld ("Jeugdwet art. 2.6, nog te toetsen").
- Jeugdhulp leveren: grondslag nog niet vastgesteld ("Jeugdwet art. 7.4.0, nog te toetsen").
- Jeugdhulp leveren: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
