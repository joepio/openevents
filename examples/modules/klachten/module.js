// Klachten over gedrag van de gemeente (Awb hoofdstuk 9, titel 9.1).
//
// Eerst bellen: is de klager tevreden, dan stopt de formele behandeling (art. 9:5).
// Anders onderzoekt iemand die er niet bij betrokken was (9:7). De betrokken medewerker
// krijgt de klacht te zien (9:9), beiden kunnen hun verhaal doen (9:10). Zes weken, een
// keer vier weken erbij (9:11). De afhandeling noemt bevindingen, oordeel, conclusies en
// de ombudsman (9:12). Een klacht is pas af als de verbetering is uitgevoerd: die krijgt
// een eigen taak bij de afdeling. Tegen de afhandeling staat geen beroep open (9:3).

const K = "nl.vng.klachten.klacht", h = (s) => K + "." + s, TEAM = "klachten";
const REGEL = { weken: 6, verdaagWeken: 4, meldWeken: 4, belWerkdagen: 5, maximaalJaren: 1 };
const DICHT = ["tevreden", "afgehandeld", "niet-in-behandeling", "ingetrokken"];
const TAKEN = ["toewijzen", "bellen", "onderzoeken", "reageren", "oordelen"];
const klaarMet = (zaak) => [...TAKEN.map((x) => taak.vervalt(zaak, x)), ...["termijn", "herinnering"].map((x) => wekkers.annuleer(zaak, x))];

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, k = i.stand, nu = i.nu, zaak = e.subject, soort = soortVan(e.type, K + ".");
  const rol = i.actor.claims.rol;
  if (soort === "ingediend") {
    if (k) return weiger("Deze klacht bestaat al.");
    if (rol === "inwoner" && d.namens) return weiger("U dient deze klacht voor uzelf in.");
    if (["kcc", "medewerker"].includes(rol) && !d.namens) return weiger("Voor wie schrijft u de klacht op?");
    if (d.gebeurdOp > tijd.datum(nu)) return weiger("De datum ligt in de toekomst.");
    const tot = tijd.eindeDag(tijd.termijn(tijd.weken(nu, REGEL.weken)));
    return klaar([
      maak(zaak, K, { klager: d.namens || i.actor.id, kanaal: d.kanaal || "website", nummer: { $counter: "KL-{jaar}-{n:4}" }, soort: d.soort, over: d.over, omschrijving: d.omschrijving, gebeurdOp: d.gebeurdOp, ...(d.wens ? { wens: d.wens } : {}), ontvangen: nu, beslisTot: tot, status: "ontvangen", team: TEAM }),
      taak.open(zaak, "toewijzen", { titel: `Nieuwe klacht: ${d.soort}`, team: TEAM, handeling: h("toegewezen"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 2)) }, nu),
      wekkers.zet(zaak, "herinnering", tijd.dagen(tot, -7)), wekkers.zet(zaak, "termijn", tot),
    ]);
  }
  if (!k) return weiger("Deze klacht bestaat niet.");
  if (soort === "maatregel-uitgevoerd") {
    if (!k.maatregel || k.maatregel.uitgevoerd) return weiger("Er staat geen verbetering open.");
    return klaar([wijzig(zaak, { maatregel: { ...k.maatregel, uitgevoerd: nu, resultaat: d.resultaat } }), taak.klaar(zaak, "maatregel", nu)]);
  }
  if (DICHT.includes(k.status)) return weiger("Deze klacht is al afgesloten.");

  if (soort === "toegewezen") {
    const beklaagde = d.beklaagde || k.beklaagde;
    if (d.behandelaar === beklaagde) return weiger("De behandelaar was zelf betrokken. Kies iemand anders (Awb art. 9:7).");
    if (d.behandelaar === k.klager) return weiger("De klager kan de klacht niet zelf behandelen.");
    return klaar([
      wijzig(zaak, { behandelaar: d.behandelaar, ...(beklaagde ? { beklaagde } : {}), ...(k.status === "ontvangen" ? { status: "informeel" } : {}) }), taak.klaar(zaak, "toewijzen", nu),
      ...(k.status === "ontvangen" ? [taak.open(zaak, "bellen", { titel: "Bel de klager en zoek een oplossing", voor: d.behandelaar, handeling: h("oplossing-voorgesteld"), deadline: tijd.eindeDag(tijd.werkdagen(nu, REGEL.belWerkdagen)) }, nu)] : []),
    ]);
  }
  if (soort === "niet-in-behandeling" || soort === "doorgestuurd") {
    if (soort === "niet-in-behandeling") {
      if (nu > tijd.eindeDag(tijd.weken(k.ontvangen, REGEL.meldWeken))) return weiger("Dit moest binnen vier weken na ontvangst (Awb art. 9:8). Behandel de klacht.");
      if (d.grond === "ouder-dan-een-jaar" && tijd.datum(tijd.jaren(k.gebeurdOp + "T00:00:00Z", REGEL.maximaalJaren)) > tijd.datum(k.ontvangen)) return weiger("De gebeurtenis was korter dan een jaar voor de klacht.");
    }
    return klaar([...klaarMet(zaak), wijzig(zaak, { status: "niet-in-behandeling", ...(d.naar ? { doorgestuurd: d.naar } : {}), uitkomst: { grond: d.grond || "geen-klacht", uitleg: d.motivering || d.toelichting }, afgesloten: nu })]);
  }
  if (soort === "oplossing-voorgesteld") {
    if (!["informeel", "onderzoek"].includes(k.status)) return weiger("Wijs eerst een behandelaar aan.");
    return klaar([wijzig(zaak, { voorstel: d.voorstel }), taak.klaar(zaak, "bellen", nu), taak.open(zaak, "oordelen", { titel: "Is uw klacht opgelost?", voor: k.klager, handeling: h("oplossing-beantwoord"), deadline: tijd.eindeDag(tijd.dagen(nu, 14)) }, nu)]);
  }
  if (soort === "oplossing-beantwoord") {
    if (!k.voorstel) return weiger("Er ligt geen oplossing.");
    if (d.tevreden) return klaar([taak.klaar(zaak, "oordelen", nu), ...klaarMet(zaak).filter((c) => c && !c.resourceId.endsWith("/oordelen")), wijzig(zaak, { status: "tevreden", afgesloten: nu })]);
    return klaar([wijzig(zaak, { status: "onderzoek", voorstel: null }), taak.klaar(zaak, "oordelen", nu),
      taak.open(zaak, "onderzoeken", { titel: "Klacht onderzoeken en afhandelen", voor: k.behandelaar, handeling: h("afgehandeld"), deadline: k.beslisTot }, nu),
      ...(k.beklaagde ? [taak.open(zaak, "reageren", { titel: "Geef uw reactie op een klacht", voor: k.beklaagde, handeling: h("gereageerd"), deadline: tijd.eindeDag(tijd.dagen(nu, 10)) }, nu)] : [])]);
  }
  if (soort === "ingetrokken") return klaar([...klaarMet(zaak), wijzig(zaak, { status: "ingetrokken", afgesloten: nu })]);
  if (k.status !== "onderzoek") return weiger("Probeer de klacht eerst samen op te lossen.");
  if (soort === "gereageerd") return klaar([wijzig(zaak, { reactie: { tekst: d.reactie, op: nu } }), taak.klaar(zaak, "reageren", nu)]);
  if (soort === "hoorzitting-gepland") {
    if (d.op <= nu) return weiger("Kies een moment in de toekomst.");
    return klaar([wijzig(zaak, { hoorzitting: { gepland: d.op, ...(d.plek ? { plek: d.plek } : {}) } })]);
  }
  if (soort === "gehoord") {
    if (!d.afgezien && !d.verslag) return weiger("Van het gesprek hoort een verslag (Awb art. 9:10).");
    return klaar([wijzig(zaak, { hoorzitting: { ...(k.hoorzitting || {}), ...(d.afgezien ? { afgezien: true } : { gehouden: nu, verslag: d.verslag }) } })]);
  }
  if (soort === "verdaagd") {
    if (k.verdaagd) return weiger("De termijn is al een keer verlengd. Langer kan alleen als de klager dat goedvindt.");
    const tot = tijd.eindeDag(tijd.weken(k.beslisTot, REGEL.verdaagWeken));
    return klaar([wijzig(zaak, { verdaagd: true, beslisTot: tot }), wekkers.verzet(zaak, "termijn", tot), wekkers.zet(zaak, "herinnering-2", tijd.dagen(tot, -7))]);
  }
  if (soort === "afgehandeld") {
    const z = k.hoorzitting || {};
    if (!z.afgezien && !z.gehouden) return weiger("Hoor de klager eerst, of leg vast dat die daarvan afziet.");
    if (k.beklaagde && !k.reactie && !z.gehouden) return weiger("Geef de betrokken medewerker eerst de kans om te reageren.");
    if (["gegrond", "deels-gegrond"].includes(d.oordeel) && !d.maatregel) return weiger("De klacht klopt: schrijf op wat we anders gaan doen.");
    const voor = d.maatregelVoor ? tijd.eindeDag(d.maatregelVoor + "T00:00:00Z") : tijd.eindeDag(tijd.maanden(nu, 2));
    return klaar([
      ...klaarMet(zaak).filter((c) => c && !c.resourceId.endsWith("/onderzoeken")), taak.klaar(zaak, "onderzoeken", nu), wekkers.annuleer(zaak, "herinnering-2"),
      wijzig(zaak, { status: "afgehandeld", uitkomst: { oordeel: d.oordeel, bevindingen: d.bevindingen, conclusie: d.conclusie, optijd: nu <= k.beslisTot }, ...(d.maatregel ? { maatregel: { wat: d.maatregel, voor } } : {}), afgesloten: nu }),
      ...(d.maatregel ? [taak.open(zaak, "maatregel", { titel: `Verbetering na klacht: ${d.maatregel}`, team: k.over, handeling: h("maatregel-uitgevoerd"), deadline: voor }, nu)] : []),
    ]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const k = i.stand, zaak = i.event.subject, nu = i.nu, soort = soortVan(i.event.type, K + ".");
  if (!k || !k.klager) return null;
  const naar = (sleutel, onderwerp, tekst) => ({ handelingen: [verstuur(zaak, sleutel, k.klager, onderwerp, tekst, nu)] });
  const ombudsman = "\n\nBent u het niet eens met hoe we uw klacht hebben behandeld? Dan kunt u binnen een jaar naar de ombudsman.";
  if (soort === "ingediend") return naar("ontvangen", "We hebben uw klacht ontvangen", `Uw nummer is ${k.nummer}. We bellen u binnen een week. U hoort voor ${tijd.leesbaar(k.beslisTot)} wat we ervan vinden.`);
  if (soort === "niet-in-behandeling") return naar("uitkomst", "We behandelen uw klacht niet", `Waarom niet, leest u in uw klacht.${ombudsman}`);
  if (soort === "doorgestuurd") return naar("uitkomst", "We hebben uw bericht doorgestuurd", "Dit is geen klacht over gedrag. We hebben uw bericht daarom doorgestuurd. Naar wie, leest u in uw klacht.");
  if (soort === "hoorzitting-gepland") return naar("gesprek-" + k.hoorzitting.gepland, "Kom vertellen wat er is gebeurd", `We willen u graag spreken op ${tijd.leesbaar(k.hoorzitting.gepland)}. U mag iemand meenemen.`);
  if (soort === "verdaagd") return naar("verdaagd", "We hebben meer tijd nodig", `U hoort nu voor ${tijd.leesbaar(k.beslisTot)} van ons.`);
  if (soort === "afgehandeld") return naar("uitkomst", "We hebben uw klacht onderzocht", `Lees in uw klacht wat we vonden en wat we gaan doen.${ombudsman}`);
  if (soort === "maatregel-uitgevoerd") return naar("maatregel", "We hebben iets verbeterd na uw klacht", k.maatregel.resultaat);
  return null;
}

function wekker(i) {
  const k = i.stand, w = i.wekker;
  if (!k || DICHT.includes(k.status)) return null;
  const laat = w.naam === "termijn";
  if (laat && i.nu < k.beslisTot) return null;
  return { handelingen: [verstuur(w.zaak, w.naam, k.behandelaar || "team:" + TEAM, laat ? "Een klacht is te laat" : "Nog een week voor een klacht", `${k.nummer} moet voor ${tijd.leesbaar(k.beslisTot)} af zijn.${laat ? " Bel de klager en spreek een nieuwe datum af." : ""}`, i.nu)] };
}

function mogelijk(i) {
  const k = i.stand;
  if (!k) return [h("ingediend")];
  if (!k.klager) return [];
  if (DICHT.includes(k.status)) return k.maatregel && !k.maatregel.uitgevoerd ? [h("maatregel-uitgevoerd")] : [];
  return [
    h("toegewezen"), h("niet-in-behandeling"), h("doorgestuurd"), h("ingetrokken"),
    ...(k.behandelaar ? [h("oplossing-voorgesteld")] : []), ...(k.voorstel ? [h("oplossing-beantwoord")] : []),
    ...(k.status === "onderzoek" ? ["gereageerd", "hoorzitting-gepland", "gehoord", "afgehandeld", ...(k.verdaagd ? [] : ["verdaagd"])].map(h) : []),
  ];
}

function vraag(i) {
  if (i.vraag !== "jaarverslag") return { fout: "Onbekende vraag." };
  const j = String(i.data.jaar);
  const f = { op: "and", args: [{ op: ">=", args: [{ property: "ontvangen" }, j + "-01-01T00:00:00.000Z"] }, { op: "<=", args: [{ property: "ontvangen" }, j + "-12-31T23:59:59.999Z"] }] };
  const lijst = query(K, f, { pageSize: 1000 });
  const tel = (f2) => lijst.reduce((t, x) => { const s = f2(x); if (s) t[s] = (t[s] || 0) + 1; return t; }, {});
  const af = lijst.filter((k) => k.status === "afgehandeld");
  return {
    jaar: i.data.jaar, ontvangen: lijst.length, perStatus: tel((k) => k.status), perSoort: tel((k) => k.soort), perAfdeling: tel((k) => k.over),
    perOordeel: tel((k) => k.status === "afgehandeld" && k.uitkomst.oordeel), opTijd: af.filter((k) => k.uitkomst.optijd).length, teLaat: af.filter((k) => !k.uitkomst.optijd).length,
    maatregelen: lijst.filter((k) => k.maatregel).map((k) => ({ afdeling: k.over, wat: k.maatregel.wat, klaar: !!k.maatregel.uitgevoerd })),
  };
}
