// Gehandicaptenparkeerkaart (BABW art. 49-51 en de gemeentelijke beleidsregels).
//
// De volgorde volgt hoe gemeenten het in de praktijk inrichten:
// - Eerst een check ("maak ik kans?"): een vraag aan de module, zonder iets op te slaan.
// - Aanvraag met de afspraak bij de keuringsarts erin (moment, locatie, herinnering).
//   De beperking is een categorie; er is geen medisch vrij veld.
// - Eerst betalen: de aanvraag is pas ingediend na betaling, en de leges blijven
//   verschuldigd bij een afwijzing. Niet betaald binnen de termijn: de aanvraag vervalt.
// - De keuringsarts geeft aan het eind van de afspraak de uitslag. Alleen de uitslag komt
//   in het register; het medisch rapport blijft bij de arts. Voldoet de inwoner, dan is
//   de kaart toegekend (mandaat) en haalt de inwoner die meteen op aan de balie.
// - Niet verschenen: de inwoner maakt een nieuwe afspraak.
// - Een geldige eerdere keuring zonder herkeuring: geen nieuwe keuring, lagere leges.
// - Vier ogen alleen waar de gemeente zelf afweegt: een instellingskaart. Wie voorstelt,
//   besluit niet (regel in het profiel).
// - Na de afgifte: een bericht voor het verlopen en een vraag om feedback.
//
// DEMOWAARDEN: leges, termijnen, locaties en geldigheid zijn niet van een echte gemeente.

const P = "nl.vng.gpk.";
const A = P + "aanvraag";
const h = (s) => A + "." + s;
const LEGES = 11500;        // keuring en kaart
const LEGES_KAART = 4250;   // alleen de kaart (hergebruikte keuring, instelling)
const BESLIS_WEKEN = 8;
const HERINNERING_DAGEN = 2;
const KEURINGSARTS = "keuringsbureau-oost";
const LOPEND = ["betalen", "keuring", "afspraak-maken", "afgifte", "beoordelen", "voorgesteld"];

function geldigeKeuring(inwoner, nu) {
  return query(P + "keuringsuitslag", `inwoner = '${inwoner}'`)
    .filter((k) => k.uitslag === "voldoet" && !k.herkeuring && k.geldigTot >= tijd.datum(nu))[0];
}

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, a = i.stand, nu = i.nu, zaak = e.subject;
  const soort = soortVan(e.type, A + ".");

  if (soort === "ingediend") {
    if (a) return weiger("Deze aanvraag bestaat al.");
    const instelling = d.soort === "instelling";
    if (instelling !== (i.actor.claims.rol === "instelling"))
      return weiger(instelling ? "Een instellingskaart vraagt een instelling aan." : "Een instelling vraagt een instellingskaart aan.");
    if (d.soort === "bestuurder" && d.kenteken) return weiger("Een bestuurderskaart is persoonlijk en hoort niet bij een kenteken.");
    if (instelling && !d.kenteken) return weiger("Een instellingskaart hoort bij het kenteken van het voertuig.");
    if (query(A, `inwoner = '${i.actor.id}' AND status IN (${LOPEND.map((s) => `'${s}'`).join(", ")})`).length)
      return weiger("U heeft al een aanvraag lopen.");
    const eerder = instelling ? null : geldigeKeuring(i.actor.id, nu);
    const keuren = !instelling && !eerder;
    if (keuren && !d.beperking) return weiger("Kies wat het beste bij uw beperking past.");
    if (keuren && !d.afspraak) return weiger("Kies een moment voor de afspraak met de keuringsarts.");
    if (keuren && d.afspraak.moment <= nu) return weiger("De afspraak moet in de toekomst liggen.");
    return klaar([
      maak(zaak, A, {
        inwoner: i.actor.id, soort: d.soort, status: "betalen", ingediend: nu, team: "gpk",
        leges: keuren ? LEGES : LEGES_KAART,
        ...(d.beperking ? { beperking: d.beperking } : {}),
        ...(d.kenteken ? { kenteken: d.kenteken } : {}),
        ...(d.toelichting ? { toelichting: d.toelichting } : {}),
        ...(keuren ? { keuringsarts: KEURINGSARTS, afspraak: d.afspraak, herinnering: d.herinnering || "geen" } : {}),
        ...(eerder ? { keuring: `${eerder.zaak}/keuring`, hergebruikteKeuring: true } : {}),
      }),
    ]);
  }
  if (!a) return weiger("Deze aanvraag bestaat niet.");

  if (soort === "betaald") {
    if (a.status !== "betalen") return weiger("Er staat geen betaling open.");
    const beslisTot = tijd.eindeDag(tijd.weken(nu, BESLIS_WEKEN));
    const basis = { betaald: nu, beslisTot };
    if (a.soort === "instelling")
      return klaar([
        wijzig(zaak, { ...basis, status: "beoordelen" }),
        taak.open(zaak, "beoordelen", { titel: "Instellingskaart beoordelen", team: "gpk", handeling: h("voorgesteld"), deadline: beslisTot }, nu),
        wekkers.zet(zaak, "beslissen", beslisTot),
      ]);
    if (a.hergebruikteKeuring) return klaar(toekennen(zaak, a, nu, basis));
    return klaar([
      wijzig(zaak, { ...basis, status: "keuring" }),
      taak.open(zaak, "keuren", { titel: "Medische keuring gehandicaptenparkeerkaart", team: a.keuringsarts, handeling: h("gekeurd"), deadline: tijd.eindeDag(a.afspraak.moment) }, nu),
      ...herinneren(zaak, a.afspraak, a.herinnering, nu),
      wekkers.zet(zaak, "beslissen", beslisTot),
    ]);
  }
  if (soort === "vervallen") {
    if (a.status !== "betalen") return weiger("Alleen een onbetaalde aanvraag vervalt.");
    return klaar([wijzig(zaak, { status: "vervallen", afgesloten: nu })]);
  }
  if (soort === "afspraak-verzet") {
    if (d.moment <= nu) return weiger("De afspraak moet in de toekomst liggen.");
    const afspraak = { moment: d.moment, locatie: d.locatie };
    return klaar([
      wijzig(zaak, { status: "keuring", afspraak }),
      wekkers.annuleer(zaak, "herinnering"),
      ...herinneren(zaak, afspraak, a.herinnering, nu),
    ]);
  }
  if (soort === "niet-verschenen") {
    return klaar([
      wijzig(zaak, { status: "afspraak-maken", nietVerschenen: (a.nietVerschenen || 0) + 1 }),
      wekkers.annuleer(zaak, "herinnering"),
    ]);
  }
  if (soort === "gekeurd") {
    const id = `${zaak}/keuring`;
    const geldigTot = tijd.datum(tijd.jaren(nu, d.geldigJaren));
    const uitslag = maak(id, P + "keuringsuitslag", { zaak, inwoner: a.inwoner, uitslag: d.uitslag, geldigTot, herkeuring: d.herkeuring, arts: i.actor.claims.organisatie, datum: nu });
    const klaarMetKeuren = [uitslag, taak.klaar(zaak, "keuren", nu), wekkers.annuleer(zaak, "herinnering")];
    if (d.uitslag === "voldoet") return klaar([...klaarMetKeuren, ...toekennen(zaak, a, nu, { keuring: id })]);
    return klaar([
      ...klaarMetKeuren,
      wijzig(zaak, { status: "afgewezen", uitkomst: "afgewezen", keuring: id, besloten: nu, afgesloten: nu,
        motivering: "De keuringsarts heeft vastgesteld dat u niet voldoet aan de criteria." }),
      wekkers.annuleer(zaak, "beslissen"),
    ]);
  }
  if (soort === "voorgesteld") {
    return klaar([
      wijzig(zaak, { status: "voorgesteld", voorstel: d.voorstel, voorgesteldDoor: i.actor.id, motivering: d.motivering }),
      taak.klaar(zaak, "beoordelen", nu),
      taak.open(zaak, "besluiten", { titel: "Instellingskaart besluiten (tweede paar ogen)", team: "gpk", handeling: h("besloten"), deadline: a.beslisTot }, nu),
    ]);
  }
  if (soort === "besloten") {
    const klaarMet = [taak.klaar(zaak, "besluiten", nu)];
    if (a.voorstel === "toekennen") return klaar([...klaarMet, ...toekennen(zaak, a, nu, { beslotenDoor: i.actor.id })]);
    return klaar([
      ...klaarMet,
      wijzig(zaak, { status: "afgewezen", uitkomst: "afgewezen", beslotenDoor: i.actor.id, besloten: nu, afgesloten: nu,
        ...(d.motivering ? { motivering: d.motivering } : {}) }),
      wekkers.annuleer(zaak, "beslissen"),
    ]);
  }
  if (soort === "kaart-verstrekt") {
    const geldigTot = a.keuring ? stand(a.keuring).geldigTot : tijd.datum(tijd.jaren(nu, 5));
    const id = `${zaak}/kaart`;
    return klaar([
      maak(id, P + "kaart", { zaak, houder: a.inwoner, soort: a.soort, nummer: { $counter: "GPK-{jaar}-{n:5}" },
        ...(a.kenteken ? { kenteken: a.kenteken } : {}), geldigTot, status: "geldig" }),
      wijzig(zaak, { status: "kaart-verstrekt", kaart: id, verstrektDoor: i.actor.id, afgesloten: nu }),
      taak.klaar(zaak, "afgeven", nu),
      wekkers.zet(id, "verlopen", tijd.weken(geldigTot + "T00:00:00.000Z", -8)),
    ]);
  }
  if (soort === "feedback-gegeven") {
    if (a.feedback) return weiger("U heeft al feedback gegeven. Dank u wel.");
    return klaar([wijzig(zaak, { feedback: { score: d.score, ...(d.opmerking ? { opmerking: d.opmerking } : {}), op: nu } })]);
  }
  if (soort === "ingetrokken") {
    return klaar([
      wijzig(zaak, { status: "ingetrokken", afgesloten: nu }),
      taak.vervalt(zaak, "keuren"), taak.vervalt(zaak, "beoordelen"), taak.vervalt(zaak, "besluiten"), taak.vervalt(zaak, "afgeven"),
      wekkers.annuleer(zaak, "beslissen"), wekkers.annuleer(zaak, "herinnering"),
    ]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

/** Toegekend: de kaart ligt klaar aan de balie. */
function toekennen(zaak, a, nu, extra) {
  return [
    wijzig(zaak, { ...extra, status: "afgifte", uitkomst: "toegekend", besloten: nu }),
    taak.open(zaak, "afgeven", { titel: "GPK afgeven aan de balie (pasfoto controleren)", team: "gpk", handeling: h("kaart-verstrekt"), deadline: tijd.eindeDag(tijd.weken(nu, 4)) }, nu),
    wekkers.annuleer(zaak, "beslissen"),
  ];
}

function herinneren(zaak, afspraak, kanaal, nu) {
  if (!afspraak || kanaal === "geen") return [];
  const wanneer = tijd.dagen(afspraak.moment, -HERINNERING_DAGEN);
  return wanneer > nu ? [wekkers.zet(zaak, "herinnering", wanneer)] : [];
}

const LOCATIES = { stadhuis: "het stadhuis", "wijkpunt-noord": "wijkpunt Noord", "wijkpunt-zuid": "wijkpunt Zuid" };
const afspraakTekst = (a) => `${tijd.leesbaar(a.moment)} bij ${LOCATIES[a.locatie] || a.locatie}`;

function reageer(i) {
  const e = i.event;
  if (e.type.startsWith("nl.vng.betalingen.betaling.")) {
    const b = i.stand;
    if (!b || b.door !== "urn:openevents:module:gpk") return null;
    if (e.type.endsWith(".voldaan")) return { handelingen: [{ type: h("betaald"), subject: b.zaak, data: {} }] };
    if (e.type.endsWith(".verlopen")) return { handelingen: [{ type: h("vervallen"), subject: b.zaak, data: {} }] };
    return null;
  }
  const a = i.stand, zaak = e.subject;
  if (!a || !a.soort) return null;
  const soort = soortVan(e.type, A + ".");
  const bericht = (sleutel, onderwerp, tekst) => verstuur(zaak, sleutel, a.inwoner, onderwerp, tekst, i.nu);
  if (soort === "ingediend")
    return { handelingen: [
      { type: "nl.vng.betalingen.betaling.gevraagd", subject: `${zaak}/betaling/leges`, data: {
        zaak, voor: a.inwoner, bedrag: a.leges, omschrijving: "leges gehandicaptenparkeerkaart", termijnDagen: 7 } },
      bericht("betalen", "Betaal om uw aanvraag te versturen",
        `Uw aanvraag is pas verstuurd als u ${euro(a.leges)} heeft betaald. Dit bedrag betaalt u ook als u de kaart niet krijgt.`),
    ] };
  if (soort === "betaald") {
    const tekst = a.status === "keuring"
      ? `Uw afspraak met de keuringsarts is op ${afspraakTekst(a.afspraak)}. Neem een geldig rijbewijs of identiteitsbewijs en een pasfoto mee. De arts geeft ons alleen de uitslag door, niet uw medische gegevens.`
      : a.status === "afgifte"
        ? "U heeft nog een geldige keuring, dus u hoeft niet opnieuw naar de keuringsarts. U kunt de kaart ophalen aan de balie. Neem een pasfoto mee."
        : `We beoordelen de aanvraag. U hoort uiterlijk ${tijd.leesbaar(a.beslisTot)} van ons.`;
    return { handelingen: [bericht("ontvangen", "We hebben uw aanvraag voor een gehandicaptenparkeerkaart ontvangen", tekst)] };
  }
  if (soort === "vervallen")
    return { handelingen: [bericht("vervallen", "Uw aanvraag is niet verstuurd", "We hebben geen betaling ontvangen. U kunt opnieuw een aanvraag doen.")] };
  if (soort === "afspraak-verzet")
    return { handelingen: [bericht("afspraak", "Uw nieuwe afspraak met de keuringsarts", `Uw afspraak is op ${afspraakTekst(a.afspraak)}.`)] };
  if (soort === "niet-verschenen")
    return { handelingen: [bericht("niet-verschenen", "U was niet bij de keuringsarts", "Maak een nieuwe afspraak in uw aanvraag, of bel ons als dat niet lukt.")] };
  if (["gekeurd", "besloten"].includes(soort) && a.uitkomst === "afgewezen")
    return { handelingen: [bericht("besluit", "Besluit op uw aanvraag gehandicaptenparkeerkaart",
      `U krijgt geen gehandicaptenparkeerkaart. ${a.motivering || ""}\n\nNiet eens? U kunt binnen zes weken bezwaar maken.`)] };
  if (["gekeurd", "besloten"].includes(soort) && a.status === "afgifte")
    return { handelingen: [bericht("besluit", "U krijgt een gehandicaptenparkeerkaart",
      "U kunt de kaart meteen ophalen aan de balie. Neem een pasfoto mee; we maken de kaart en het besluit terwijl u wacht.")] };
  if (soort === "kaart-verstrekt") {
    const k = stand(a.kaart);
    return { handelingen: [bericht("kaart", "Uw gehandicaptenparkeerkaart",
      `Uw kaart ${k.nummer} is geldig tot ${tijd.leesbaar(k.geldigTot + "T00:00:00.000Z")}. Het besluit en uitleg over het gebruik en verlengen staan in uw zaak.\n\nWilt u ons laten weten hoe het ging? Dat kan in uw zaak.`)] };
  }
  return null;
}

function wekker(i) {
  const w = i.wekker, s = i.stand;
  if (!s) return null;
  if (w.naam === "verlopen" && s.status === "geldig")
    return { handelingen: [verstuur(w.zaak, "verlopen", s.houder, "Uw gehandicaptenparkeerkaart verloopt bijna",
      `Uw kaart ${s.nummer} is geldig tot ${tijd.leesbaar(s.geldigTot + "T00:00:00.000Z")}. Vraag op tijd een nieuwe aan.`, i.nu)] };
  if (w.naam === "herinnering" && s.status === "keuring")
    return { handelingen: [verstuur(w.zaak, "herinnering", s.inwoner, "Herinnering: afspraak met de keuringsarts",
      `Uw afspraak is op ${afspraakTekst(s.afspraak)}. Neem een geldig rijbewijs of identiteitsbewijs en een pasfoto mee. Lukt het niet? Verzet de afspraak in uw zaak.`, i.nu)] };
  if (w.naam === "beslissen" && ["keuring", "afspraak-maken", "beoordelen", "voorgesteld"].includes(s.status))
    return { handelingen: [verstuur(w.zaak, "beslistermijn", "team:gpk", "Beslistermijn GPK verstreken", `Aanvraag ${w.zaak} staat nog op ${s.status}.`, i.nu)] };
  return null;
}

function mogelijk(i) {
  const a = i.stand;
  if (!a) return [h("ingediend")];
  if (!a.soort) return [];
  return {
    betalen: [h("ingetrokken")],
    keuring: [h("gekeurd"), h("niet-verschenen"), h("afspraak-verzet"), h("ingetrokken")],
    "afspraak-maken": [h("afspraak-verzet"), h("ingetrokken")],
    afgifte: [h("kaart-verstrekt")],
    beoordelen: [h("voorgesteld"), h("ingetrokken")],
    voorgesteld: [h("besloten"), h("ingetrokken")],
    "kaart-verstrekt": a.feedback ? [] : [h("feedback-gegeven")],
    afgewezen: a.feedback ? [] : [h("feedback-gegeven")],
  }[a.status] || [];
}

// "Maak ik kans?": dezelfde vragen als de keuringsarts stelt, zonder iets op te slaan.
// De uitkomst is een inschatting; de keuringsarts beslist.
function vraag(i) {
  if (i.vraag !== "check") return { fout: "Onbekende vraag." };
  const d = i.data || {};
  const kosten = { keuring: LEGES, alleenKaart: LEGES_KAART, ookBijAfwijzing: true };
  const nee = (reden) => ({ uitkomst: "geen", reden, kosten });
  if (d.instelling) return { uitkomst: "mogelijk", kaart: "instelling", reden: "Een instelling die bewoners met een beperking vervoert, kan een kaart op kenteken krijgen.", kosten };
  if (d.zesMaanden === false) return nee("De beperking moet naar verwachting minstens zes maanden duren.");
  const beperkt = d.rolstoel === true || d.loopt100m === "nee" || d.loopt100m === "soms";
  if (!beperkt) return nee("U kunt met hulpmiddelen meer dan 100 meter lopen.");
  if (d.zelfRijden) return { uitkomst: "mogelijk", kaart: "bestuurder", reden: "De keuringsarts beoordeelt of u in aanmerking komt.", kosten,
    ...(d.loopt100m === "soms" ? { let_op: "Wisselt het per dag? Vertel dat de keuringsarts." } : {}) };
  if (d.deurTotDeur) return { uitkomst: "mogelijk", kaart: "passagier", reden: "De keuringsarts beoordeelt of u in aanmerking komt.", kosten };
  return nee("Een passagierskaart is voor wie van deur tot deur hulp nodig heeft van de bestuurder.");
}
