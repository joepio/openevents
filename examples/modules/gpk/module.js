// Gehandicaptenparkeerkaart (BABW art. 49-51 en de gemeentelijke beleidsregels).
//
// - Aanvraag door de inwoner: bestuurders- of passagierskaart.
// - Keuring door een externe keuringsarts. Alleen de uitslag komt in het register
//   (voldoet of niet, geldig tot, herkeuring ja/nee); het medisch rapport blijft bij
//   de arts. Het invoerschema laat geen andere velden toe.
// - Is er al een geldige uitslag zonder herkeuring? Dan geen nieuwe keuring.
// - Besluit met vier ogen: wie voorstelt, besluit niet (regel in het profiel).
// - Toegekend: leges via de module betaling, daarna de kaart. Acht weken voor het
//   einde een bericht om te verlengen.
//
// DEMOWAARDEN: leges, termijnen en geldigheid zijn niet van een echte gemeente.

const P = "nl.vng.gpk.";
const A = P + "aanvraag";
const h = (s) => A + "." + s;
const LEGES = 4250;
const BESLIS_WEKEN = 8;
const KEURINGSARTS = "keuringsbureau-oost";

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, a = i.stand, nu = i.nu, zaak = e.subject;
  const soort = soortVan(e.type, A + ".");

  if (soort === "ingediend") {
    if (a) return weiger("Deze aanvraag bestaat al.");
    if (d.soort === "bestuurder" && d.kenteken) return weiger("Een bestuurderskaart is persoonlijk en hoort niet bij een kenteken.");
    const lopend = query(A, `inwoner = '${i.actor.id}' AND status IN ('keuring', 'beoordelen', 'voorgesteld')`);
    if (lopend.length) return weiger("U heeft al een aanvraag lopen.");
    const beslisTot = tijd.eindeDag(tijd.weken(nu, BESLIS_WEKEN));
    // Een geldige uitslag zonder herkeuring hergebruiken: geen nieuwe keuring nodig.
    const geldig = query(P + "keuringsuitslag", `inwoner = '${i.actor.id}'`)
      .filter((k) => k.uitslag === "voldoet" && !k.herkeuring && k.geldigTot >= tijd.datum(nu));
    const basis = { inwoner: i.actor.id, soort: d.soort, ...(d.kenteken ? { kenteken: d.kenteken } : {}),
      ...(d.toelichting ? { toelichting: d.toelichting } : {}), ingediend: nu, beslisTot, team: "gpk" };
    if (geldig.length) {
      const k = geldig[0];
      return klaar([
        maak(zaak, A, { ...basis, status: "beoordelen", keuring: `${k.zaak}/keuring`, hergebruikteKeuring: true }),
        taak.open(zaak, "beoordelen", { titel: "GPK beoordelen (eerdere keuring geldig)", team: "gpk", handeling: h("voorgesteld"), deadline: beslisTot }, nu),
        wekkers.zet(zaak, "beslissen", beslisTot),
      ]);
    }
    return klaar([
      maak(zaak, A, { ...basis, status: "keuring", keuringsarts: KEURINGSARTS }),
      taak.open(zaak, "keuren", { titel: "Medische keuring gehandicaptenparkeerkaart", team: KEURINGSARTS, handeling: h("gekeurd"), deadline: tijd.weken(nu, 4) }, nu),
      wekkers.zet(zaak, "beslissen", beslisTot),
    ]);
  }
  if (!a) return weiger("Deze aanvraag bestaat niet.");

  if (soort === "gekeurd") {
    const id = `${zaak}/keuring`;
    const geldigTot = tijd.datum(tijd.jaren(nu, d.geldigJaren));
    return klaar([
      maak(id, P + "keuringsuitslag", { zaak, inwoner: a.inwoner, uitslag: d.uitslag, geldigTot, herkeuring: d.herkeuring, arts: i.actor.claims.organisatie, datum: nu }),
      wijzig(zaak, { status: "beoordelen", keuring: id }),
      taak.klaar(zaak, "keuren", nu),
      taak.open(zaak, "beoordelen", { titel: "GPK beoordelen na keuring", team: "gpk", handeling: h("voorgesteld"), deadline: a.beslisTot }, nu),
    ]);
  }
  if (soort === "voorgesteld") {
    const k = stand(a.keuring);
    if (d.voorstel === "toekennen" && (!k || k.uitslag !== "voldoet")) return weiger("Toekennen kan alleen als de keuring voldoet.");
    return klaar([
      wijzig(zaak, { status: "voorgesteld", voorstel: d.voorstel, voorgesteldDoor: i.actor.id, motivering: d.motivering }),
      taak.klaar(zaak, "beoordelen", nu),
      taak.open(zaak, "besluiten", { titel: "GPK besluiten (tweede paar ogen)", team: "gpk", handeling: h("besloten"), deadline: a.beslisTot }, nu),
    ]);
  }
  if (soort === "besloten") {
    const uitkomst = a.voorstel === "toekennen" ? "toegekend" : "afgewezen";
    return klaar([
      wijzig(zaak, { status: "besloten", uitkomst, beslotenDoor: i.actor.id, ...(d.motivering ? { motivering: d.motivering } : {}),
        ...(uitkomst === "afgewezen" ? { afgesloten: nu } : {}) }),
      taak.klaar(zaak, "besluiten", nu),
      wekkers.annuleer(zaak, "beslissen"),
    ]);
  }
  if (soort === "kaart-verstrekt") {
    if (a.status !== "besloten" || a.uitkomst !== "toegekend") return weiger("Er is geen toegekende aanvraag.");
    const k = stand(a.keuring);
    const id = `${zaak}/kaart`;
    return klaar([
      maak(id, P + "kaart", { zaak, houder: a.inwoner, soort: a.soort, nummer: { $counter: "GPK-{jaar}-{n:5}" },
        ...(a.kenteken ? { kenteken: a.kenteken } : {}), geldigTot: k.geldigTot, status: "geldig" }),
      wijzig(zaak, { status: "kaart-verstrekt", kaart: id, afgesloten: nu }),
      wekkers.zet(id, "verlopen", tijd.weken(k.geldigTot + "T00:00:00.000Z", -8)),
    ]);
  }
  if (soort === "ingetrokken") {
    return klaar([
      wijzig(zaak, { status: "ingetrokken", afgesloten: nu }),
      taak.vervalt(zaak, "keuren"), taak.vervalt(zaak, "beoordelen"), taak.vervalt(zaak, "besluiten"),
      wekkers.annuleer(zaak, "beslissen"),
    ]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const e = i.event;
  // Leges betaald: de kaart kan gemaakt worden.
  if (e.type === "nl.vng.betalingen.betaling.voldaan") {
    const b = i.stand;
    if (!b || b.door !== "urn:openevents:module:gpk") return null;
    return { handelingen: [{ type: h("kaart-verstrekt"), subject: b.zaak, data: {} }] };
  }
  const a = i.stand, zaak = e.subject;
  if (!a || !a.soort) return null;
  const soort = soortVan(e.type, A + ".");
  if (soort === "ingediend")
    return { handelingen: [verstuur(zaak, "ontvangen", a.inwoner, "We hebben uw aanvraag voor een gehandicaptenparkeerkaart ontvangen",
      a.hergebruikteKeuring
        ? `U heeft nog een geldige keuring, dus u hoeft niet opnieuw naar de keuringsarts. U hoort uiterlijk ${tijd.leesbaar(a.beslisTot)} van ons.`
        : `Een onafhankelijke keuringsarts neemt contact met u op. De arts geeft ons alleen de uitslag door, niet uw medische gegevens. U hoort uiterlijk ${tijd.leesbaar(a.beslisTot)} van ons.`, i.nu)] };
  if (soort === "besloten") {
    if (a.uitkomst === "afgewezen")
      return { handelingen: [verstuur(zaak, "besluit", a.inwoner, "Besluit op uw aanvraag gehandicaptenparkeerkaart",
        `U krijgt geen gehandicaptenparkeerkaart. ${a.motivering || ""}\n\nNiet eens? U kunt binnen zes weken bezwaar maken.`, i.nu)] };
    return { handelingen: [
      verstuur(zaak, "besluit", a.inwoner, "Besluit op uw aanvraag gehandicaptenparkeerkaart",
        `U krijgt een gehandicaptenparkeerkaart. Na betaling van de leges (${euro(LEGES)}) maken we de kaart.`, i.nu),
      { type: "nl.vng.betalingen.betaling.gevraagd", subject: `${zaak}/betaling/leges`, data: {
        zaak, voor: a.inwoner, bedrag: LEGES, omschrijving: "leges gehandicaptenparkeerkaart", termijnDagen: 30 } },
    ] };
  }
  if (soort === "kaart-verstrekt") {
    const k = stand(a.kaart);
    return { handelingen: [verstuur(zaak, "kaart", a.inwoner, "Uw gehandicaptenparkeerkaart",
      `Uw kaart ${k.nummer} is klaar en geldig tot ${tijd.leesbaar(k.geldigTot + "T00:00:00.000Z")}.`, i.nu)] };
  }
  return null;
}

function wekker(i) {
  const w = i.wekker, s = i.stand;
  if (!s) return null;
  if (w.naam === "verlopen" && s.status === "geldig")
    return { handelingen: [verstuur(w.zaak, "verlopen", s.houder, "Uw gehandicaptenparkeerkaart verloopt bijna",
      `Uw kaart ${s.nummer} is geldig tot ${tijd.leesbaar(s.geldigTot + "T00:00:00.000Z")}. Vraag op tijd een nieuwe aan.`, i.nu)] };
  if (w.naam === "beslissen" && ["keuring", "beoordelen", "voorgesteld"].includes(s.status))
    return { handelingen: [verstuur(w.zaak, "beslistermijn", "team:gpk", "Beslistermijn GPK verstreken", `Aanvraag ${w.zaak} staat nog op ${s.status}.`, i.nu)] };
  return null;
}

function mogelijk(i) {
  const a = i.stand;
  if (!a) return [h("ingediend")];
  if (!a.soort) return [];
  return {
    keuring: [h("gekeurd"), h("ingetrokken")],
    beoordelen: [h("voorgesteld"), h("ingetrokken")],
    voorgesteld: [h("besloten"), h("ingetrokken")],
  }[a.status] || [];
}
