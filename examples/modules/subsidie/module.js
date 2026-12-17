// Subsidie voor een activiteit (voorbeeld: een sportevenement), van quickscan tot
// vaststelling. Gebouwd op drie gedeelde modules:
// - toetsen: Bibob, staatssteun en financieel, elk door een eigen team;
// - uitbetaling: voorschot en restant naar de organisatie;
// - betaling: terugvordering als er minder is besteed dan voorgeschoten.
//
// Verloop: aanvraag door een organisatie (eHerkenning, kvk uit het token), oppakken en
// contactpersoon worden, volledigheid (met aanvullen), ontvankelijkheid (op tijd,
// budgetplafond), toetsen, voorstel, besluit (mandaat met vier ogen, of college vanaf
// een drempelbedrag), verlening met voorschot, wijzigingen, verantwoording na de
// activiteit, vaststelling met restant of terugvordering, feedback. Een jaar later een
// bericht om opnieuw aan te vragen, met de vorige aanvraag als basis.
//
// DEMOWAARDEN: plafond, termijnen, drempel en voorschotpercentage zijn niet van een
// echte gemeente.

const P = "nl.vng.subsidie.";
const A = P + "aanvraag";
const h = (s) => A + "." + s;
const ACTOR = "urn:openevents:module:subsidie";
const REGELINGEN = {
  sportevenement: {
    titel: "Subsidie sportevenementen",
    plafond: 25000000,          // per jaar, in centen
    minimaalWekenVooraf: 12,
    collegeVanaf: 5000000,      // vanaf dit bedrag besluit het college
    voorschotProcent: 80,
    verantwoordenWeken: 12,
    documenten: ["activiteitenplan", "begroting", "statuten", "jaarverslag"],
  },
};
const TOETSEN = [
  { soort: "bibob", titel: "Bibob-toets", team: "bibob" },
  { soort: "staatssteun", titel: "Toets staatssteun", team: "juridisch" },
  { soort: "financieel", titel: "Financiële toets", team: "financien" },
];
const LOPEND = ["volledigheid", "aanvullen", "toetsen", "voorstel", "besluiten", "college"];
const BUDGET = ["verleend", "vaststellen", "vastgesteld"];
const dag = (d) => d + "T00:00:00.000Z";

function benut(regeling, jaar, behalve) {
  return query(A, `regeling = '${regeling}' AND jaar = ${jaar}`)
    .filter((a) => a._meta.subject !== behalve && BUDGET.includes(a.status))
    .reduce((s, a) => s + (a.vastgesteldBedrag ?? a.verleend ?? 0), 0);
}
function ontvankelijkheid(r, regeling, datum, bedrag, nu, zaak) {
  const tijdig = datum >= tijd.datum(tijd.weken(nu, r.minimaalWekenVooraf));
  const over = r.plafond - benut(regeling, Number(datum.slice(0, 4)), zaak);
  return { tijdig, budgetOver: over, budgetToereikend: bedrag <= over };
}

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, a = i.stand, nu = i.nu, zaak = e.subject, me = i.actor.id;
  const soort = soortVan(e.type, A + ".");

  if (soort === "ingediend") {
    if (a) return weiger("Deze aanvraag bestaat al.");
    const r = REGELINGEN[d.regeling];
    if (!r) return weiger("Onbekende regeling.");
    const kvk = i.actor.claims.kvk;
    if (!kvk) return weiger("Log in namens de organisatie (eHerkenning).");
    let bijlagen = d.bijlagen || {};
    if (d.vorige) {
      const v = stand(d.vorige);
      if (!v || v.kvk !== kvk) return weiger("De vorige aanvraag is niet van deze organisatie.");
      // Statuten en jaarverslag van vorig jaar hergebruiken; plan en begroting zijn nieuw.
      bijlagen = { statuten: v.bijlagen?.statuten, jaarverslag: v.bijlagen?.jaarverslag, ...bijlagen };
    }
    if (d.activiteit.datum <= tijd.datum(nu)) return weiger("De activiteit moet nog plaatsvinden.");
    const o = ontvankelijkheid(r, d.regeling, d.activiteit.datum, d.bedrag, nu, zaak);
    return klaar([
      maak(zaak, A, {
        aanvrager: me, kvk, organisatie: i.actor.claims.organisatie || kvk, regeling: d.regeling,
        activiteit: d.activiteit, jaar: Number(d.activiteit.datum.slice(0, 4)), bedrag: d.bedrag, begroting: d.begroting,
        onderbouwing: d.onderbouwing, rekening: d.rekening, bijlagen, ontvankelijkheid: o,
        ...(d.vorige ? { vorige: d.vorige } : {}), status: "volledigheid", ingediend: nu, team: "subsidies",
      }),
      taak.open(zaak, "oppakken", { titel: `Subsidieaanvraag oppakken: ${d.activiteit.titel}`, team: "subsidies", handeling: h("opgepakt"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 2)) }, nu),
    ]);
  }
  if (!a) return weiger("Deze aanvraag bestaat niet.");
  const r = REGELINGEN[a.regeling];

  if (soort === "opgepakt")
    return klaar([
      wijzig(zaak, { contactpersoon: me, contactpersoonNaam: i.actor.claims.naam || null }),
      taak.klaar(zaak, "oppakken", nu),
      taak.open(zaak, "volledigheid", { titel: "Volledigheid en ontvankelijkheid toetsen", voor: me, team: "subsidies", handeling: h("ontvankelijk"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 2)) }, nu),
    ]);
  if (soort === "aanvulling-gevraagd") {
    const tot = tijd.eindeDag(tijd.dagen(nu, d.termijnDagen || 14));
    return klaar([
      wijzig(zaak, { status: "aanvullen", aanvulling: { wat: d.wat, tot } }),
      taak.open(zaak, "aanvullen", { titel: "Vul uw subsidieaanvraag aan", voor: a.aanvrager, handeling: h("aangevuld"), deadline: tot }, nu),
      wekkers.zet(zaak, "aanvullen", tot),
    ]);
  }
  if (soort === "aangevuld")
    return klaar([
      wijzig(zaak, { status: "volledigheid", bijlagen: { ...a.bijlagen, ...(d.bijlagen || {}) }, aanvulling: null }),
      taak.klaar(zaak, "aanvullen", nu),
      wekkers.annuleer(zaak, "aanvullen"),
    ]);
  if (soort === "buiten-behandeling")
    return klaar([
      wijzig(zaak, { status: "buiten-behandeling", reden: d.reden, besloten: nu, afgesloten: nu }),
      taak.klaar(zaak, "volledigheid", nu), taak.vervalt(zaak, "aanvullen"), wekkers.annuleer(zaak, "aanvullen"),
    ]);
  if (soort === "ontvankelijk") {
    const ontbreekt = r.documenten.filter((x) => !a.bijlagen?.[x]);
    if (ontbreekt.length) return weiger(`Nog niet volledig: ${ontbreekt.join(", ")}. Vraag om aanvulling.`);
    const o = ontvankelijkheid(r, a.regeling, a.activiteit.datum, a.bedrag, a.ingediend, zaak);
    if (!o.tijdig) return weiger(`Niet op tijd aangevraagd (minstens ${r.minimaalWekenVooraf} weken voor de activiteit). Neem de aanvraag buiten behandeling of wijs af.`);
    if (!o.budgetToereikend) return weiger(`Het budgetplafond is bereikt: nog ${euro(Math.max(o.budgetOver, 0))} beschikbaar.`);
    return klaar([
      wijzig(zaak, { status: "toetsen", ontvankelijkheid: o, ontvankelijkOp: nu, beslisTot: tijd.eindeDag(tijd.weken(nu, 13)) }),
      taak.klaar(zaak, "volledigheid", nu),
      wekkers.zet(zaak, "beslissen", tijd.eindeDag(tijd.weken(nu, 13))),
    ]);
  }
  if (soort === "getoetst")
    return klaar([
      wijzig(zaak, { status: "voorstel", toetsen: d.toetsen }),
      taak.open(zaak, "voorstel", { titel: "Besluit voorstellen", voor: a.contactpersoon, team: "subsidies", handeling: h("voorgesteld"), deadline: a.beslisTot }, nu),
    ]);
  if (soort === "voorgesteld") {
    if (d.besluit === "verlenen") {
      if (!d.bedrag) return weiger("Geef het bedrag.");
      if (d.bedrag > a.bedrag) return weiger("Meer verlenen dan aangevraagd kan niet.");
      const o = ontvankelijkheid(r, a.regeling, a.activiteit.datum, d.bedrag, a.ingediend, zaak);
      if (!o.budgetToereikend) return weiger(`Het budgetplafond is bereikt: nog ${euro(Math.max(o.budgetOver, 0))} beschikbaar.`);
    }
    const college = d.besluit === "verlenen" && d.bedrag >= r.collegeVanaf;
    return klaar([
      wijzig(zaak, { status: college ? "college" : "besluiten",
        voorstel: { besluit: d.besluit, bedrag: d.bedrag || 0, motivering: d.motivering, ...(d.voorwaarden ? { voorwaarden: d.voorwaarden } : {}) },
        voorgesteldDoor: me }),
      taak.klaar(zaak, "voorstel", nu),
      college
        ? taak.open(zaak, "agenderen", { titel: "Collegevoorstel agenderen", team: "bestuursondersteuning", handeling: h("geagendeerd"), deadline: a.beslisTot }, nu)
        : taak.open(zaak, "besluiten", { titel: "Besluiten in mandaat (tweede paar ogen)", team: "subsidies", handeling: h("besloten"), deadline: a.beslisTot }, nu),
    ]);
  }
  if (soort === "geagendeerd") {
    if (d.vergadering <= tijd.datum(nu)) return weiger("De vergadering moet nog komen.");
    return klaar([
      wijzig(zaak, { collegeDatum: d.vergadering }),
      taak.klaar(zaak, "agenderen", nu),
      taak.open(zaak, "collegebesluit", { titel: "Collegebesluit vastleggen", team: "bestuursondersteuning", handeling: h("besloten"), deadline: tijd.eindeDag(dag(d.vergadering)) }, nu),
    ]);
  }
  if (soort === "besloten") {
    const v = a.voorstel, college = a.status === "college";
    if (college && tijd.datum(nu) < a.collegeDatum) return weiger("Het college heeft nog niet vergaderd.");
    const uitkomst = d.uitkomst === "conform" ? v.besluit : (v.besluit === "verlenen" ? "afwijzen" : "verlenen");
    const klaarMet = [taak.klaar(zaak, college ? "collegebesluit" : "besluiten", nu), wekkers.annuleer(zaak, "beslissen")];
    const wie = { beslotenDoor: me, besluitorgaan: college ? "college" : "mandaat", besloten: nu };
    if (uitkomst !== "verlenen")
      return klaar([...klaarMet, wijzig(zaak, { ...wie, status: "afgewezen", motivering: d.motivering || v.motivering, afgesloten: nu })]);
    if (!v.bedrag) return weiger("Het voorstel heeft geen bedrag; stel opnieuw voor.");
    const voorschot = Math.round(v.bedrag * r.voorschotProcent / 100);
    const verantwoordenVoor = tijd.datum(tijd.weken(dag(a.activiteit.datum), r.verantwoordenWeken));
    return klaar([
      ...klaarMet,
      wijzig(zaak, { ...wie, status: "verleend", verleend: v.bedrag, voorschot, uitbetaald: 0, verantwoordenVoor }),
      ...verantwoordingsWekkers(zaak, a.activiteit.datum, verantwoordenVoor, nu),
    ]);
  }
  if (soort === "uitbetaling-geboekt")
    return klaar([wijzig(zaak, { uitbetaald: (a.uitbetaald || 0) + d.bedrag })]);
  if (soort === "wijziging-gemeld") {
    if (d.nieuweDatum && d.nieuweDatum <= tijd.datum(nu)) return weiger("De nieuwe datum moet in de toekomst liggen.");
    return klaar([
      wijzig(zaak, { wijziging: { omschrijving: d.omschrijving, ...(d.nieuweDatum ? { nieuweDatum: d.nieuweDatum } : {}), gemeld: nu, status: "open" } }),
      taak.open(zaak, "wijziging", { titel: "Wijziging in de activiteit beoordelen", voor: a.contactpersoon, team: "subsidies", handeling: h("wijziging-beoordeld"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 5)) }, nu),
    ]);
  }
  if (soort === "wijziging-beoordeld") {
    if (!a.wijziging || a.wijziging.status !== "open") return weiger("Er is geen wijziging gemeld.");
    const akkoord = d.uitkomst === "akkoord";
    const nieuw = akkoord && a.wijziging.nieuweDatum;
    const verantwoordenVoor = nieuw ? tijd.datum(tijd.weken(dag(nieuw), r.verantwoordenWeken)) : a.verantwoordenVoor;
    return klaar([
      wijzig(zaak, { wijziging: { ...a.wijziging, status: d.uitkomst, toelichting: d.toelichting || null },
        ...(nieuw ? { activiteit: { ...a.activiteit, datum: nieuw }, verantwoordenVoor } : {}) }),
      taak.klaar(zaak, "wijziging", nu),
      ...(nieuw ? [wekkers.annuleer(zaak, "herinnering-verantwoorden"), wekkers.annuleer(zaak, "verantwoorden"),
        ...verantwoordingsWekkers(zaak, nieuw, verantwoordenVoor, nu)] : []),
    ]);
  }
  if (soort === "verantwoord") {
    if (tijd.datum(nu) < a.activiteit.datum) return weiger("Verantwoorden kan na de activiteit.");
    return klaar([
      wijzig(zaak, { status: "vaststellen", verantwoording: { kosten: d.kosten, opbrengsten: d.opbrengsten, verslag: d.verslag, financieelVerslag: d.financieelVerslag, op: nu } }),
      taak.klaar(zaak, "verantwoorden", nu),
      taak.open(zaak, "vaststellen", { titel: "Subsidie vaststellen", voor: a.contactpersoon, team: "subsidies", handeling: h("vastgesteld"), deadline: tijd.eindeDag(tijd.weken(nu, 8)) }, nu),
      wekkers.annuleer(zaak, "herinnering-verantwoorden"), wekkers.annuleer(zaak, "verantwoorden"),
    ]);
  }
  if (soort === "vastgesteld") {
    if (d.bedrag > a.verleend) return weiger("Vaststellen boven het verleende bedrag kan niet.");
    const volgendJaar = tijd.weken(dag(a.activiteit.datum), 52 - 26);
    return klaar([
      wijzig(zaak, { status: "vastgesteld", vastgesteldBedrag: d.bedrag, vastgesteldDoor: me, vaststellingMotivering: d.motivering, afgesloten: nu }),
      taak.klaar(zaak, "vaststellen", nu),
      ...(volgendJaar > nu ? [wekkers.zet(zaak, "volgend-jaar", volgendJaar)] : []),
    ]);
  }
  if (soort === "feedback-gegeven") {
    if (a.feedback) return weiger("U heeft al feedback gegeven. Dank u wel.");
    return klaar([wijzig(zaak, { feedback: { score: d.score, ...(d.opmerking ? { opmerking: d.opmerking } : {}), op: nu } })]);
  }
  if (soort === "ingetrokken")
    return klaar([
      wijzig(zaak, { status: "ingetrokken", afgesloten: nu }),
      ...["oppakken", "volledigheid", "aanvullen", "voorstel", "besluiten", "agenderen", "collegebesluit"].map((t) => taak.vervalt(zaak, t)),
      wekkers.annuleer(zaak, "aanvullen"), wekkers.annuleer(zaak, "beslissen"),
    ]);
  return weiger(`Onbekende handeling ${e.type}.`);
}

function verantwoordingsWekkers(zaak, datum, voor, nu) {
  const na = tijd.dagen(dag(datum), 1);
  return [
    ...(na > nu ? [wekkers.zet(zaak, "herinnering-verantwoorden", na)] : []),
    wekkers.zet(zaak, "verantwoorden", tijd.eindeDag(dag(voor))),
  ];
}

function reageer(i) {
  const e = i.event;
  // Antwoorden van de gedeelde modules.
  if (e.type === "nl.vng.toetsen.toets.uitgevoerd") {
    const t = i.stand;
    if (!t || t.door !== ACTOR) return null;
    const alle = query("nl.vng.toetsen.toets", `zaak = '${t.zaak}'`).filter((x) => x.door === ACTOR && x.status !== "vervallen");
    if (alle.some((x) => x.status === "open")) return null;
    return { handelingen: [{ type: h("getoetst"), subject: t.zaak, data: {
      toetsen: Object.fromEntries(alle.map((x) => [x.soort, x.status])) } }] };
  }
  if (e.type === "nl.vng.uitbetalingen.uitbetaling.uitgevoerd") {
    const u = i.stand;
    if (!u || u.door !== ACTOR) return null;
    return { handelingen: [{ type: h("uitbetaling-geboekt"), subject: u.zaak, data: { bedrag: u.bedrag } }] };
  }
  const a = i.stand, zaak = e.subject;
  if (!a || !a.regeling) return null;
  const r = REGELINGEN[a.regeling];
  const soort = soortVan(e.type, A + ".");
  const bericht = (sleutel, onderwerp, tekst) => verstuur(zaak, sleutel, a.aanvrager, onderwerp, tekst, i.nu);
  if (soort === "ingediend") {
    const o = a.ontvankelijkheid;
    return { handelingen: [bericht("ontvangen", "We hebben uw subsidieaanvraag ontvangen",
      `Uw aanvraag voor ${a.activiteit.titel} is binnen. Binnen twee werkdagen krijgt u een contactpersoon en hoort u of de aanvraag volledig is.` +
      (o.tijdig ? "" : ` Let op: de aanvraag is later dan ${r.minimaalWekenVooraf} weken voor de activiteit ingediend.`))] };
  }
  if (soort === "opgepakt")
    return { handelingen: [bericht("contactpersoon", "Uw subsidieaanvraag is in behandeling",
      `${a.contactpersoonNaam || "Een medewerker van team subsidies"} is uw contactpersoon. U kunt deze persoon via uw zaak een bericht sturen.`)] };
  if (soort === "aanvulling-gevraagd")
    return { handelingen: [bericht("aanvullen", "Vul uw subsidieaanvraag aan",
      `We missen nog: ${a.aanvulling.wat}. Vul dit aan voor ${tijd.leesbaar(a.aanvulling.tot)}. Anders kunnen we de aanvraag niet behandelen.`)] };
  if (soort === "buiten-behandeling")
    return { handelingen: [bericht("besluit", "Uw subsidieaanvraag wordt niet behandeld",
      `${a.reden}\n\nNiet eens? U kunt binnen zes weken bezwaar maken.`)] };
  if (soort === "ontvankelijk")
    return { handelingen: [
      ...TOETSEN.map((t) => ({ type: "nl.vng.toetsen.toets.gevraagd", subject: `${zaak}/toets/${t.soort}`,
        data: { zaak, soort: t.soort, titel: t.titel, team: t.team, eigenaar: "subsidies", werkdagen: 10 } })),
      bericht("volledig", "Uw subsidieaanvraag is volledig", `We beoordelen de aanvraag nu inhoudelijk. U hoort uiterlijk ${tijd.leesbaar(a.beslisTot)} van ons.`),
    ] };
  if (soort === "geagendeerd")
    return { handelingen: [bericht("college", "Uw aanvraag gaat naar het college",
      `Het college bespreekt uw aanvraag op ${tijd.leesbaar(dag(a.collegeDatum))}. Daarna hoort u het besluit van uw contactpersoon.`)] };
  if (soort === "besloten") {
    if (a.status === "afgewezen")
      return { handelingen: [bericht("besluit", "Besluit op uw subsidieaanvraag",
        `U krijgt geen subsidie. ${a.motivering || ""}\n\nNiet eens? U kunt binnen zes weken bezwaar maken.`)] };
    return { handelingen: [
      { type: "nl.vng.uitbetalingen.uitbetaling.gevraagd", subject: `${zaak}/uitbetaling/voorschot`,
        data: { zaak, aan: a.aanvrager, kvk: a.kvk, bedrag: a.voorschot, omschrijving: `voorschot ${r.titel.toLowerCase()}: ${a.activiteit.titel}`, rekening: a.rekening } },
      bericht("besluit", "U krijgt subsidie",
        `U krijgt ${euro(a.verleend)} voor ${a.activiteit.titel}. We maken een voorschot van ${euro(a.voorschot)} over. ` +
        `Verandert er iets aan de activiteit? Meld het in uw zaak. Na de activiteit legt u verantwoording af, uiterlijk ${tijd.leesbaar(dag(a.verantwoordenVoor))}.`),
    ] };
  }
  if (soort === "wijziging-beoordeld")
    return { handelingen: [bericht("wijziging", "Uw wijziging is beoordeeld",
      a.wijziging.status === "akkoord" ? `De wijziging is akkoord. ${a.wijziging.toelichting || ""}` : `De wijziging is niet akkoord. ${a.wijziging.toelichting || ""}`)] };
  if (soort === "verantwoord")
    return { handelingen: [bericht("verantwoord", "We hebben uw verantwoording ontvangen", "Uw contactpersoon beoordeelt de verantwoording en stelt daarna de subsidie vast.")] };
  if (soort === "vastgesteld") {
    const verschil = a.vastgesteldBedrag - (a.voorschot || 0);
    const geld = verschil > 0
      ? [{ type: "nl.vng.uitbetalingen.uitbetaling.gevraagd", subject: `${zaak}/uitbetaling/restant`,
          data: { zaak, aan: a.aanvrager, kvk: a.kvk, bedrag: verschil, omschrijving: `restant subsidie: ${a.activiteit.titel}`, rekening: a.rekening } }]
      : verschil < 0
        ? [{ type: "nl.vng.betalingen.betaling.gevraagd", subject: `${zaak}/betaling/terugvordering`,
            data: { zaak, voor: a.aanvrager, bedrag: -verschil, omschrijving: `terugvordering subsidie: ${a.activiteit.titel}`, termijnDagen: 30 } }]
        : [];
    const uitleg = verschil > 0 ? `We maken het restant van ${euro(verschil)} over.`
      : verschil < 0 ? `U heeft ${euro(-verschil)} te veel ontvangen. Dat vragen we terug; de betaaltaak staat in uw zaak.` : "U heeft het juiste bedrag al ontvangen.";
    return { handelingen: [...geld, bericht("vastgesteld", "Uw subsidie is vastgesteld",
      `De subsidie is vastgesteld op ${euro(a.vastgesteldBedrag)}. ${uitleg}\n\nWilt u ons laten weten hoe het ging? Dat kan in uw zaak.`)] };
  }
  return null;
}

function wekker(i) {
  const w = i.wekker, a = i.stand;
  if (!a) return null;
  const bericht = (sleutel, onderwerp, tekst) => verstuur(w.zaak, sleutel, a.aanvrager, onderwerp, tekst, i.nu);
  if (w.naam === "aanvullen" && a.status === "aanvullen")
    return { handelingen: [{ type: h("buiten-behandeling"), subject: w.zaak, data: { reden: "De aanvraag is niet op tijd aangevuld." } }] };
  if (w.naam === "herinnering-verantwoorden" && a.status === "verleend") {
    const taakCommit = taak.open(w.zaak, "verantwoorden", { titel: "Leg verantwoording af over de subsidie", voor: a.aanvrager, handeling: h("verantwoord"), deadline: tijd.eindeDag(dag(a.verantwoordenVoor)) }, i.nu);
    return { handelingen: [taak.handeling(taakCommit), bericht("herinnering-verantwoorden", "Denk aan de verantwoording",
      `${a.activiteit.titel} is geweest. Leg uiterlijk ${tijd.leesbaar(dag(a.verantwoordenVoor))} verantwoording af met een inhoudelijk en financieel verslag. Het formulier staat in uw zaak.`)] };
  }
  if (w.naam === "verantwoorden" && a.status === "verleend")
    return { handelingen: [
      bericht("verantwoording-te-laat", "Uw verantwoording is te laat", "We hebben uw verantwoording nog niet ontvangen. Neem contact op met uw contactpersoon."),
      verstuur(w.zaak, "verantwoording-te-laat-team", "team:subsidies", "Verantwoording te laat", `Geen verantwoording voor ${a.activiteit.titel} (${w.zaak}).`, i.nu),
    ] };
  if (w.naam === "beslissen" && LOPEND.includes(a.status))
    return { handelingen: [verstuur(w.zaak, "beslistermijn", "team:subsidies", "Beslistermijn subsidie verstreken", `Aanvraag ${w.zaak} staat nog op ${a.status}.`, i.nu)] };
  if (w.naam === "volgend-jaar" && a.status === "vastgesteld")
    return { handelingen: [bericht("volgend-jaar", "Volgend jaar weer?",
      `Organiseert u ${a.activiteit.titel} volgend jaar opnieuw? Vraag dan op tijd subsidie aan. Statuten en jaarverslag nemen we over van deze aanvraag.`)] };
  return null;
}

function mogelijk(i) {
  const a = i.stand;
  if (!a) return [h("ingediend")];
  if (!a.regeling) return [];
  const fb = a.feedback ? [] : [h("feedback-gegeven")];
  return {
    volledigheid: a.contactpersoon ? [h("aanvulling-gevraagd"), h("ontvankelijk"), h("buiten-behandeling"), h("ingetrokken")] : [h("opgepakt"), h("ingetrokken")],
    aanvullen: [h("aangevuld"), h("buiten-behandeling"), h("ingetrokken")],
    toetsen: [h("ingetrokken")],
    voorstel: [h("voorgesteld"), h("ingetrokken")],
    besluiten: [h("besloten"), h("ingetrokken")],
    college: a.collegeDatum ? [h("besloten")] : [h("geagendeerd")],
    verleend: [h("wijziging-gemeld"), h("verantwoord"), ...(a.wijziging?.status === "open" ? [h("wijziging-beoordeld")] : [])],
    vaststellen: [h("vastgesteld")],
    vastgesteld: fb, afgewezen: fb, "buiten-behandeling": fb,
  }[a.status] || [];
}

// Quickscan "Zou ik in aanmerking kunnen komen?": op tijd, budget, wie besluit, wat
// nodig is. Slaat niets op; een inschatting, geen besluit.
function vraag(i) {
  if (i.vraag !== "quickscan") return { fout: "Onbekende vraag." };
  const d = i.data || {}, r = REGELINGEN[d.regeling];
  if (!r) return { fout: "Onbekende regeling." };
  const o = ontvankelijkheid(r, d.regeling, d.datum, d.bedrag, i.nu, null);
  const kansrijk = o.tijdig && o.budgetToereikend && !!d.doelPast;
  return {
    regeling: r.titel, kansrijk, ...o,
    redenen: [
      ...(o.tijdig ? [] : [`Vraag minstens ${r.minimaalWekenVooraf} weken voor de activiteit aan.`]),
      ...(o.budgetToereikend ? [] : ["Het budget voor dat jaar is (bijna) op."]),
      ...(d.doelPast ? [] : ["De activiteit moet passen bij de doelen van de regeling."]),
    ],
    besluit: d.bedrag >= r.collegeVanaf ? "college" : "mandaat",
    documenten: r.documenten, voorschotProcent: r.voorschotProcent,
    doorlooptijdWeken: d.bedrag >= r.collegeVanaf ? 13 : 8,
    geenGarantie: true,
  };
}
