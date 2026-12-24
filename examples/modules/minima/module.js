// Individuele inkomenstoeslag en bijzondere bijstand (Participatiewet art. 36 en 35).
//
// Toeslag: wie drie jaar een laag inkomen heeft en geen uitzicht op meer, krijgt eens per
// twaalf maanden een vast bedrag. Wie al drie jaar bijstand heeft, hoeft niets aan te vragen:
// de gemeente weet het al. Bijzondere bijstand: noodzakelijke kosten die iemand niet zelf kan
// betalen en die niemand anders vergoedt. Boven de inkomensgrens telt een deel van het inkomen
// als draagkracht. Een medewerker stelt voor, een ander besluit, dan volgt de uitbetaling.
//
// Bedragen en grenzen van de toeslag: verordening Nijmegen 2026 (gmb-2026-128198).
// VOORBEELDWAARDEN: normen, vermogensgrenzen, draagkrachtpercentage, bedragen per kostensoort.

const P = "nl.vng.minima.", Z = P + "aanvraag", TEAM = "inkomen";
const z = (s) => Z + "." + s;
const REGEL = {
  norm: { alleenstaand: 140000, "alleenstaande-ouder": 140000, samenwonend: 200000 }, vermogen: { alleenstaand: 790000, "alleenstaande-ouder": 1580000, samenwonend: 1580000 },
  grensProcent: 110, referteMaanden: 36, toeslag: { alleenstaand: 45000, "alleenstaande-ouder": 57000, samenwonend: 63000 }, eensPerMaanden: 12, weken: 8, herstelWeken: 2, draagkrachtProcent: 35, terugMaanden: 12,
  // Wie dit normaal betaalt: eerst daar aankloppen.
  elders: { medisch: "uw zorgverzekeraar of de Wmo", "eigen-bijdrage-rechtsbijstand": null, reiskosten: null }, lening: ["duurzame-goederen", "inrichting"],
};
const DICHT = ["toegekend", "afgewezen", "buiten-behandeling", "ingetrokken"];

function reken(d, nu) {
  const norm = REGEL.norm[d.leefvorm], grens = Math.round((norm * REGEL.grensProcent) / 100), waarom = [];
  const nee = (r) => ({ recht: false, bedrag: 0, waarom: [r] });
  if (d.vermogen > REGEL.vermogen[d.leefvorm]) return nee(`U heeft meer spaargeld of bezit dan ${euro(REGEL.vermogen[d.leefvorm])}.`);
  if (d.regeling === "inkomenstoeslag") {
    if (d.inkomen > grens) return nee(`Uw inkomen is hoger dan ${euro(grens)} per maand.`);
    if ((d.maandenLaagInkomen || 0) < REGEL.referteMaanden) return nee("U moet drie jaar achter elkaar een laag inkomen hebben.");
    if (d.uitzicht) return nee("U verwacht binnenkort meer inkomen, bijvoorbeeld door een studie.");
    return { recht: true, bedrag: REGEL.toeslag[d.leefvorm], vorm: "gift", waarom: [`U heeft drie jaar een inkomen onder ${euro(grens)} per maand.`] };
  }
  const draagkracht = Math.round((Math.max(0, d.inkomen - grens) * 12 * REGEL.draagkrachtProcent) / 100);
  const posten = (d.kosten || []).map((k) => {
    if (nu && k.gemaaktOp && k.gemaaktOp < tijd.datum(tijd.maanden(nu, -REGEL.terugMaanden))) return { ...k, telt: 0, waarom: "Deze kosten zijn ouder dan een jaar." };
    const bij = REGEL.elders[k.soort];
    if (bij && k.elders == null) return { ...k, telt: 0, waarom: `Vraag dit eerst aan bij ${bij}.` };
    return { ...k, telt: Math.max(0, k.bedrag - (k.elders || 0)) };
  });
  if (!posten.length) return nee("Noem de kosten waarvoor u hulp vraagt.");
  const som = posten.reduce((t, k) => t + k.telt, 0), bedrag = Math.max(0, som - draagkracht);
  if (draagkracht) waarom.push(`U betaalt zelf ${euro(draagkracht)}, omdat uw inkomen hoger is dan ${euro(grens)}.`);
  waarom.push(...posten.filter((k) => k.waarom).map((k) => k.waarom));
  return { recht: bedrag > 0, bedrag, draagkracht, posten, vorm: posten.some((k) => k.telt && REGEL.lening.includes(k.soort)) ? "lening" : "gift", waarom };
}
const eerder = (wie, nu, zaak) => query(Z, `aanvrager = '${wie}' AND regeling = 'inkomenstoeslag' AND status IN ('ingediend', 'onvolledig', 'voorgesteld', 'toegekend')`).find((a) => a._meta.subject !== zaak && (a.status !== "toegekend" || tijd.maanden(a.peildatum, REGEL.eensPerMaanden) > nu));
const beoordelen = (zaak, tot, nu) => taak.open(zaak, "beoordelen", { titel: "Aanvraag beoordelen", team: TEAM, handeling: z("voorgesteld"), deadline: tot }, nu);

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, a = i.stand, nu = i.nu, zaak = e.subject, soort = soortVan(e.type, Z + ".");
  if (soort === "ingediend" || soort === "ambtshalve-gestart") {
    if (a) return weiger("Deze aanvraag bestaat al.");
    let g = d, wie = i.actor.id;
    if (soort === "ambtshalve-gestart") {
      const u = stand(d.uitkering);
      if (!u || u._meta.type !== "nl.vng.bijstand.uitkering" || u.status !== "lopend") return weiger("Dit is geen lopende bijstandsuitkering.");
      if (tijd.maanden(u.ingang + "T00:00:00.000Z", REGEL.referteMaanden) > nu) return weiger("Deze inwoner heeft nog geen drie jaar bijstand.");
      const s = u.situaties[u.situaties.length - 1];
      wie = u.inwoner;
      g = { regeling: "inkomenstoeslag", leefvorm: s.leefvorm === "gehuwd" ? "samenwonend" : s.leefvorm, inkomen: 0, vermogen: 0, maandenLaagInkomen: REGEL.referteMaanden, rekening: u.rekening };
    }
    if (g.regeling === "inkomenstoeslag" && eerder(wie, nu, zaak)) return weiger("De toeslag kan eens per twaalf maanden.");
    const tot = tijd.eindeDag(tijd.termijn(tijd.weken(nu, REGEL.weken)));
    return klaar([
      maak(zaak, Z, { ...g, nummer: { $counter: "MI-{jaar}-{n:5}" }, aanvrager: wie, ambtshalve: soort !== "ingediend", ingediend: nu, peildatum: nu, beslisTot: tot, berekening: reken(g, nu), status: "ingediend", team: TEAM }),
      beoordelen(zaak, tot, nu), wekkers.zet(zaak, "termijn", tijd.dagen(tot, -7))]);
  }
  if (!a) return weiger("Deze aanvraag bestaat niet.");
  if (DICHT.includes(a.status)) return weiger("Deze aanvraag is afgesloten.");
  const dicht = [...["beoordelen", "besluiten", "aanvullen"].map((t) => taak.vervalt(zaak, t)), wekkers.annuleer(zaak, "termijn"), wekkers.annuleer(zaak, "herstel")];
  if (soort === "ingetrokken") return klaar([...dicht, wijzig(zaak, { status: "ingetrokken", afgesloten: nu })]);
  if (soort === "aanvulling-gevraagd") {
    const tot = tijd.eindeDag(tijd.termijn(tijd.weken(nu, REGEL.herstelWeken)));
    return klaar([wijzig(zaak, { status: "onvolledig", gevraagd: d.wat }), taak.vervalt(zaak, "beoordelen"), taak.open(zaak, "aanvullen", { titel: "Lever bewijs aan", toelichting: d.wat, voor: a.aanvrager, handeling: z("aangevuld"), deadline: tot }, nu), wekkers.zet(zaak, "herstel", tot)]);
  }
  if (soort === "aangevuld") {
    if (a.status !== "onvolledig") return weiger("We hebben niets gevraagd.");
    const g = { ...a, ...(d.inkomen != null ? { inkomen: d.inkomen } : {}), ...(d.vermogen != null ? { vermogen: d.vermogen } : {}) };
    return klaar([wijzig(zaak, { inkomen: g.inkomen, vermogen: g.vermogen, berekening: reken(g, nu), status: "ingediend", gevraagd: null }), taak.klaar(zaak, "aanvullen", nu), wekkers.annuleer(zaak, "herstel"), beoordelen(zaak, a.beslisTot, nu)]);
  }
  if (soort === "voorgesteld") {
    if (a.status !== "ingediend") return weiger("De aanvraag is nog niet compleet.");
    const bedrag = d.afwijkendBedrag != null ? d.afwijkendBedrag : a.berekening.bedrag;
    if (d.toekennen && !bedrag) return weiger("De berekening komt op nul uit. Noem een ander bedrag, of wijs af.");
    return klaar([wijzig(zaak, { status: "voorgesteld", voorstel: { toekennen: d.toekennen, bedrag: d.toekennen ? bedrag : 0, vorm: d.vorm || a.berekening.vorm || "gift", motivering: d.motivering, door: i.actor.id } }), taak.klaar(zaak, "beoordelen", nu), taak.open(zaak, "besluiten", { titel: "Voorstel controleren", team: TEAM, handeling: z("besloten"), deadline: a.beslisTot }, nu)]);
  }
  if (soort === "besloten") {
    if (a.status !== "voorgesteld") return weiger("Er ligt nog geen voorstel.");
    if (a.voorstel.door === i.actor.id) return weiger("Een ander dan de voorsteller besluit.");
    if (!d.akkoord) return d.reden ? klaar([wijzig(zaak, { status: "ingediend", voorstel: null }), taak.klaar(zaak, "besluiten", nu), beoordelen(zaak, a.beslisTot, nu)]) : weiger("Schrijf op waarom het voorstel niet klopt.");
    const { door, ...b } = a.voorstel;
    return klaar([wijzig(zaak, { status: b.toekennen ? "toegekend" : "afgewezen", besluit: { ...b, op: nu, opTijd: nu <= a.beslisTot }, afgesloten: nu }), taak.klaar(zaak, "besluiten", nu), wekkers.annuleer(zaak, "termijn"),
      b.toekennen && a.regeling === "inkomenstoeslag" ? wekkers.zet(zaak, "opnieuw", tijd.maanden(a.peildatum, REGEL.eensPerMaanden)) : null]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const a = i.stand, nu = i.nu, zaak = i.event.subject, soort = soortVan(i.event.type, Z + ".");
  if (!a || !a.aanvrager) return null;
  const naar = (k, o, t, x) => ({ handelingen: [verstuur(zaak, k, a.aanvrager, o, t, nu), ...(x || [])] });
  if (soort === "ingediend") return naar("ontvangen", "We hebben uw aanvraag", `U hoort voor ${tijd.leesbaar(a.beslisTot)} van ons.`);
  if (soort === "aanvulling-gevraagd") return naar("aanvullen", "We missen nog iets", a.gevraagd);
  if (soort === "besloten" && a.besluit) return a.status === "toegekend"
    ? naar("besluit", "U krijgt geld van de gemeente", `U krijgt ${euro(a.besluit.bedrag)}.${a.besluit.vorm === "lening" ? " Dit is een lening. We spreken af hoe u die terugbetaalt." : ""}${a.ambtshalve ? " U hoefde hier niets voor aan te vragen." : ""} Niet eens? Maak binnen zes weken bezwaar.`,
      [{ type: "nl.vng.uitbetalingen.uitbetaling.gevraagd", subject: `${zaak}/uitbetaling/1`, data: { zaak, aan: a.aanvrager, bedrag: a.besluit.bedrag, omschrijving: a.regeling === "inkomenstoeslag" ? "individuele inkomenstoeslag" : "bijzondere bijstand", rekening: a.rekening } }])
    : naar("besluit", "U krijgt geen geld", `${a.besluit.motivering} Niet eens? Maak binnen zes weken bezwaar.`);
  return null;
}

function wekker(i) {
  const a = i.stand, w = i.wekker, nu = i.nu;
  if (!a) return null;
  if (w.naam === "opnieuw") return { handelingen: [verstuur(w.zaak, "opnieuw", a.aanvrager, "U kunt de toeslag weer krijgen", "Het is een jaar geleden dat u de inkomenstoeslag kreeg. Is er niets veranderd? Vraag hem opnieuw aan.", nu)] };
  if (DICHT.includes(a.status)) return null;
  if (w.naam === "herstel") return { handelingen: [verstuur(w.zaak, "herstel", "team:" + TEAM, "Aanvulling niet ontvangen", `${a.nummer}: bel de inwoner. Lukt het niet, stel dan een besluit voor met wat er wel is.`, nu)] };
  return { handelingen: [verstuur(w.zaak, w.naam, "team:" + TEAM, "Nog een week voor een aanvraag", `${a.nummer} moet voor ${tijd.leesbaar(a.beslisTot)} af zijn.`, nu)] };
}

function mogelijk(i) {
  const a = i.stand;
  if (!a) return [z("ingediend"), z("ambtshalve-gestart")];
  if (!a.aanvrager || DICHT.includes(a.status)) return [];
  return ["ingetrokken", ...{ ingediend: ["voorgesteld", "aanvulling-gevraagd"], onvolledig: ["aangevuld"], voorgesteld: ["besloten"] }[a.status]].map(z);
}

function vraag(i) {
  return i.vraag === "berekening" ? reken(i.data, i.nu) : { fout: "Onbekende vraag." };
}
