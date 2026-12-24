// Overlijden en begraven (Wet op de lijkbezorging en een beheersverordening).
//
// De uitvaartondernemer geeft het overlijden aan. Is er geen verklaring van natuurlijk
// overlijden, dan geeft eerst de officier van justitie het lichaam vrij. Burgerzaken maakt de
// akte op en geeft verlof. De uitvaart is niet binnen zesendertig uur en uiterlijk op de zesde
// werkdag, tenzij de burgemeester uitstel geeft. Boeken kan tot twaalf uur de werkdag ervoor.
//
// Een graf wordt uitgegeven voor twintig of dertig jaar. Een jaar voor het einde krijgt de
// rechthebbende bericht. Is de rechthebbende zelf overleden, dan staat er een taak open om het
// graf binnen een jaar over te schrijven. Een graf vervalt nooit vanzelf.
//
// Bron: beheersverordening Opsterland 2024 (CVDR725237). VOORBEELDWAARDEN: tarieven, maten.
// Kloktijden zijn hier UTC; een echte inrichting rekent met Nederlandse tijd.
// TE VERIFIEREN: Wet op de lijkbezorging art. 16, 17, 27a en 28.

const P = "nl.vng.begraven.", Z = P + "overlijden", G = P + "graf", TEAM = "begraafplaats";
const z = (s) => Z + "." + s, g_ = (s) => G + "." + s;
const REGEL = { uren: 36, werkdagen: 6, meldUur: 12, van: 9, tot: 15.5, duurMinuten: 60, uitgifte: { 20: 180000, 30: 250000 }, verlengJaren: 10, verleng: 95000, verlengVanafMaanden: 24, mededelingMaanden: 12, overschrijfMaanden: 12, lagen: 2, steen: { hoogteCm: 100, breedteCm: 100 } };

function grenzen(op) {
  const vroegst = new Date(new Date(op).getTime() + REGEL.uren * 3600000).toISOString();
  return { vroegst, uiterlijk: tijd.eindeDag(tijd.werkdagen(op, REGEL.werkdagen)) };
}
const verlof = (id, nu) => taak.open(id, "verlof", { titel: "Akte opmaken en verlof geven", team: "burgerzaken", handeling: z("verlof-verleend"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 1)), prioriteit: "hoog" }, nu);

function verwerk(i) { return i.handeling.type.startsWith(G + ".") ? graf(i) : overlijden(i); }

function overlijden(i) {
  const e = i.handeling, d = e.data || {}, o = i.stand, nu = i.nu, id = e.subject, soort = soortVan(e.type, Z + ".");
  if (soort === "aangegeven") {
    const p = stand(d.overledene);
    if (o) return weiger("Deze aangifte bestaat al.");
    if (!p) return weiger("We vinden deze persoon niet in de BRP.");
    if (p.overleden || query(Z, `overledene = '${d.overledene}'`).length) return weiger("Dit overlijden is al aangegeven.");
    if (d.overledenOp > nu) return weiger("Het moment ligt in de toekomst.");
    return klaar([
      maak(id, Z, { nummer: { $counter: "OV-{jaar}-{n:4}" }, overledene: d.overledene, naam: p.naam, overledenOp: d.overledenOp, aangever: i.actor.id, ...(d.nabestaande ? { nabestaande: d.nabestaande } : {}), natuurlijk: d.natuurlijk, vrijgegeven: d.natuurlijk, soort: d.soort, ...grenzen(d.overledenOp), status: d.natuurlijk ? "aangegeven" : "wacht-op-vrijgave", team: "burgerzaken" }),
      d.natuurlijk ? verlof(id, nu) : null, wekkers.zet(id, "uiterlijk", tijd.dagen(grenzen(d.overledenOp).uiterlijk, -1))]);
  }
  if (!o) return weiger("Deze aangifte bestaat niet.");
  if (o.status === "uitgevoerd") return weiger("Deze uitvaart is geweest.");
  if (soort === "vrijgegeven") return o.vrijgegeven ? weiger("Het lichaam is al vrijgegeven.") : klaar([wijzig(id, { vrijgegeven: true, status: "aangegeven" }), verlof(id, nu)]);
  if (soort === "uitstel-verleend") {
    if (d.tot <= tijd.datum(o.uiterlijk)) return weiger("Dit valt al binnen de gewone termijn.");
    return klaar([wijzig(id, { uitstelTot: tijd.eindeDag(d.tot + "T00:00:00Z") }), wekkers.zet(id, "uiterlijk", tijd.dagen(d.tot + "T09:00:00.000Z", -1))]);
  }
  if (soort === "verlof-verleend") {
    if (!o.vrijgegeven) return weiger("De officier van justitie heeft het lichaam nog niet vrijgegeven.");
    if (o.verlof) return weiger("Het verlof is er al.");
    // Was de overledene rechthebbende op een graf, dan moet dat op een andere naam.
    const p = stand(o.overledene), graven = query(G, `rechthebbende = '${p.actor}' AND status = 'uitgegeven'`);
    return klaar([wijzig(id, { verlof: d.aktenummer, status: o.op ? "geboekt" : "verlof" }), taak.klaar(id, "verlof", nu), wijzig(o.overledene, { overleden: tijd.datum(o.overledenOp) }),
      ...graven.flatMap((x) => [wijzig(x._meta.subject, { rechthebbendeOverleden: tijd.datum(o.overledenOp) }), taak.open(x._meta.subject, "overschrijven", { titel: `Graf ${x.nummer} op een andere naam zetten`, team: TEAM, handeling: g_("overgeschreven"), deadline: tijd.eindeDag(tijd.maanden(o.overledenOp, REGEL.overschrijfMaanden)) }, nu)])]);
  }
  if (soort === "geboekt") {
    if (!o.verlof) return weiger("Er is nog geen verlof.");
    if (d.op < o.vroegst) return weiger(`De uitvaart kan niet binnen ${REGEL.uren} uur na het overlijden.`);
    if (d.op > (o.uitstelTot || o.uiterlijk)) return weiger(`De uitvaart moet uiterlijk op ${tijd.leesbaar(o.uitstelTot || o.uiterlijk)} zijn. Vraag de burgemeester om uitstel.`);
    const basis = { op: d.op, status: "geboekt" };
    if (o.soort === "cremeren") return d.plek ? klaar([wijzig(id, { ...basis, uitvaart: { plek: d.plek } })]) : weiger("Waar is de crematie?");
    const x = d.graf && stand(d.graf), moment = new Date(d.op), uur = moment.getUTCHours() + moment.getUTCMinutes() / 60;
    if (!x || x._meta.type !== G || x.status !== "uitgegeven") return weiger("Kies een graf dat is uitgegeven.");
    if (x.bezet.length >= x.lagen) return weiger("In dit graf is geen plek meer.");
    if (moment.getUTCDay() === 0 || tijd.feestdagen(moment.getUTCFullYear()).includes(tijd.datum(d.op)) || uur < REGEL.van || uur > REGEL.tot) return weiger("Begraven kan van maandag tot en met zaterdag, van 9.00 tot 15.30 uur.");
    const meldenVoor = tijd.datum(tijd.werkdagen(d.op, -1)) + `T${REGEL.meldUur}:00:00.000Z`;
    if (nu > meldenVoor) return weiger("Boek uiterlijk de werkdag ervoor, voor 12 uur.");
    const bezet = query(Z, "status = 'geboekt'", { pageSize: 1000 }).some((y) => y._meta.subject !== id && y.soort === "begraven" && Math.abs(new Date(y.op) - moment) < REGEL.duurMinuten * 60000);
    if (bezet) return weiger("Op dat moment is er al een begrafenis.");
    return klaar([wijzig(id, { ...basis, graf: d.graf }), taak.open(id, "uitvoeren", { titel: `Graf ${x.nummer} klaarmaken`, team: TEAM, handeling: z("uitgevoerd"), deadline: d.op }, nu)]);
  }
  if (soort === "uitgevoerd") {
    if (o.status !== "geboekt" || nu < o.op) return weiger("De uitvaart is nog niet geweest.");
    const x = o.graf && stand(o.graf);
    return klaar([wijzig(id, { status: "uitgevoerd", afgesloten: nu }), taak.klaar(id, "uitvoeren", nu), wekkers.annuleer(id, "uiterlijk"), x ? wijzig(o.graf, { bezet: [...x.bezet, { zaak: id, op: tijd.datum(o.op) }] }) : null]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

const klok = (id, tot) => [wekkers.zet(id, "mededeling-" + tijd.datum(tot), tijd.maanden(tot, -REGEL.mededelingMaanden)), wekkers.zet(id, "einde-" + tijd.datum(tot), tot)];

function graf(i) {
  const e = i.handeling, d = e.data || {}, x = i.stand, nu = i.nu, id = e.subject, soort = soortVan(e.type, G + ".");
  if (soort === "aangevraagd") {
    if (x) return weiger("Dit graf bestaat al.");
    if (query(G, `nummer = '${d.nummer}' AND status <> 'vervallen'`).length) return weiger("Dit graf is al uitgegeven.");
    const wie = i.actor.claims.rol === "inwoner" ? i.actor.id : d.rechthebbende;
    if (!wie) return weiger("Wie wordt rechthebbende?");
    return klaar([maak(id, G, { nummer: d.nummer, ...(d.vak ? { vak: d.vak } : {}), rechthebbende: wie, jaren: d.jaren, lagen: REGEL.lagen, bezet: [], status: "wacht-op-betaling", team: TEAM })]);
  }
  if (!x) return weiger("Dit graf bestaat niet.");
  if (x.status === "vervallen") return weiger("Het recht op dit graf is vervallen.");
  if (soort === "betaald") {
    if (d.voor === "uitgifte") { const tot = tijd.eindeDag(tijd.jaren(nu, x.jaren)); return klaar([wijzig(id, { status: "uitgegeven", van: nu, tot }), ...klok(id, tot)]); }
    const oud = x.tot, tot = tijd.eindeDag(tijd.jaren(oud, REGEL.verlengJaren));
    return klaar([wijzig(id, { tot, medegedeeld: null, voorstel: null }), ...["mededeling-", "einde-"].map((w) => wekkers.annuleer(id, w + tijd.datum(oud))), taak.vervalt(id, "verlengen"), ...klok(id, tot)]);
  }
  if (x.status !== "uitgegeven") return weiger("Dit graf is nog niet betaald.");
  if (soort === "verlenging-gevraagd") {
    if (x.voorstel) return weiger("U heeft al verlenging gevraagd. Betaal om die af te ronden.");
    if (nu < tijd.maanden(x.tot, -REGEL.verlengVanafMaanden)) return weiger(`Verlengen kan vanaf ${tijd.leesbaar(tijd.maanden(x.tot, -REGEL.verlengVanafMaanden))}.`);
    return klaar([wijzig(id, { voorstel: { soort: "verlenging", jaren: REGEL.verlengJaren, op: nu } })]);
  }
  if (soort === "overgeschreven") {
    if (d.reden === "op-verzoek" && x.rechthebbendeOverleden) return weiger("De rechthebbende is overleden. Kies die reden.");
    if (d.reden === "overlijden" && !x.rechthebbendeOverleden) return weiger("De rechthebbende staat niet als overleden in de BRP.");
    return klaar([wijzig(id, { rechthebbende: d.naar, rechthebbendeOverleden: null }), taak.klaar(id, "overschrijven", nu)]);
  }
  if (soort === "bedekking-gevraagd") {
    if (d.hoogteCm > REGEL.steen.hoogteCm || d.breedteCm > REGEL.steen.breedteCm) return weiger(`Een gedenkteken is hoogstens ${REGEL.steen.hoogteCm} bij ${REGEL.steen.breedteCm} centimeter.`);
    return klaar([wijzig(id, { bedekking: { ...d, status: "gevraagd", op: nu } }), taak.open(id, "bedekking", { titel: `Gedenkteken graf ${x.nummer} beoordelen`, team: TEAM, handeling: g_("bedekking-besloten"), deadline: tijd.eindeDag(tijd.weken(nu, 4)) }, nu)]);
  }
  if (soort === "bedekking-besloten") {
    if (!x.bedekking || x.bedekking.status !== "gevraagd") return weiger("Er is geen aanvraag.");
    if (!d.akkoord && !d.motivering) return weiger("Leg uit waarom niet.");
    return klaar([wijzig(id, { bedekking: { ...x.bedekking, status: d.akkoord ? "vergund" : "geweigerd", ...(d.motivering ? { motivering: d.motivering } : {}) } }), taak.klaar(id, "bedekking", nu)]);
  }
  if (soort === "medegedeeld") return klaar([wijzig(id, { medegedeeld: nu }), taak.open(id, "verlengen", { titel: "Wilt u het graf houden? Verleng het recht", voor: x.rechthebbende, handeling: g_("verlenging-gevraagd"), deadline: x.tot }, nu)]);
  if (soort === "vervallen") {
    if (nu < x.tot) return weiger("Het recht loopt nog.");
    if (!x.medegedeeld || tijd.maanden(x.medegedeeld, 6) > nu) return weiger("De rechthebbende kreeg niet minstens een half jaar vooraf bericht.");
    return klaar([wijzig(id, { status: "vervallen", afgesloten: nu }), taak.klaar(id, "vervallen", nu), taak.vervalt(id, "verlengen")]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const e = i.event, s = i.stand, nu = i.nu, id = e.subject;
  if (!s) return null;
  const betaling = (naam, bedrag, omschrijving) => ({ type: "nl.vng.betalingen.betaling.gevraagd", subject: `${id}/betaling/${naam}`, data: { zaak: id, voor: s.rechthebbende, bedrag, omschrijving, termijnDagen: 90 } });
  if (e.type === "nl.vng.betalingen.betaling.voldaan") {
    const x = s.zaak && stand(s.zaak);
    return x && x._meta.type === G ? { handelingen: [{ type: g_("betaald"), subject: s.zaak, data: { voor: id.endsWith("/uitgifte") ? "uitgifte" : "verlenging" } }] } : null;
  }
  if (e.type === g_("aangevraagd")) return { handelingen: [betaling("uitgifte", REGEL.uitgifte[s.jaren], `graf ${s.nummer} voor ${s.jaren} jaar`)] };
  if (e.type === g_("verlenging-gevraagd")) return { handelingen: [betaling("verlenging-" + tijd.datum(s.tot), REGEL.verleng, `graf ${s.nummer} tien jaar langer`)] };
  if (e.type === g_("medegedeeld")) return { handelingen: [verstuur(id, "einde-" + tijd.datum(s.tot), s.rechthebbende, "Het recht op het graf loopt af", `Het recht op graf ${s.nummer} loopt tot ${tijd.leesbaar(s.tot)}. U kunt het met tien jaar verlengen. Wilt u dat niet, dan bespreken we wat er met het graf gebeurt.`, nu)] };
  const wie = [...new Set([s.aangever, s.nabestaande].filter(Boolean))];
  if (e.type === z("verlof-verleend")) return { handelingen: wie.map((w, n) => verstuur(id, "verlof-" + n, w, "De uitvaart kan doorgaan", `De uitvaart kan van ${tijd.leesbaar(s.vroegst)} tot en met ${tijd.leesbaar(s.uitstelTot || s.uiterlijk)}.`, nu)) };
  if (e.type === z("geboekt")) return { handelingen: wie.map((w, n) => verstuur(id, `geboekt-${n}-${s.op}`, w, "De uitvaart is geboekt", `De uitvaart is op ${tijd.leesbaar(s.op)}.`, nu)) };
  if (e.type === z("uitgevoerd") && s.nabestaande) return { handelingen: [verstuur(id, "na-de-uitvaart", s.nabestaande, "Wat u nu moet regelen", "De gemeente gaf het overlijden door aan de Belastingdienst, de SVB en het pensioenfonds. U regelt zelf de bank, verzekeringen en abonnementen. Hulp nodig? Maak een afspraak met een nabestaandenconsulent.", nu)] };
  return null;
}

function wekker(i) {
  const s = i.stand, w = i.wekker, nu = i.nu;
  if (!s) return null;
  if (w.naam === "uiterlijk") return ["geboekt", "uitgevoerd"].includes(s.status) ? null : { handelingen: [verstuur(w.zaak, "uiterlijk", "team:burgerzaken", "Uitvaart nog niet geregeld", `${s.nummer}: morgen is de laatste dag. Bel de uitvaartondernemer. Is er niemand die de uitvaart regelt, dan doet de gemeente dat.`, nu)] };
  if (s.status !== "uitgegeven") return null;
  if (w.naam.startsWith("mededeling-")) return { handelingen: [{ type: g_("medegedeeld"), subject: w.zaak, data: {} }] };
  return { handelingen: [taak.handeling(taak.open(w.zaak, "vervallen", { titel: `Grafrecht ${s.nummer} is voorbij: bel de familie`, team: TEAM, handeling: g_("vervallen"), deadline: tijd.eindeDag(tijd.maanden(nu, 1)) }, nu))] };
}

function mogelijk(i) {
  const s = i.stand;
  if (!s) return [z("aangegeven"), g_("aangevraagd")];
  if (s._meta && s._meta.type === G) return s.status === "uitgegeven" ? ["verlenging-gevraagd", "overgeschreven", "bedekking-gevraagd", ...(s.bedekking && s.bedekking.status === "gevraagd" ? ["bedekking-besloten"] : []), ...(i.nu >= s.tot ? ["vervallen"] : [])].map(g_) : [];
  if (!s.overledene) return [];
  return ({ "wacht-op-vrijgave": ["vrijgegeven", "uitstel-verleend"], aangegeven: ["verlof-verleend", "uitstel-verleend"], verlof: ["geboekt", "uitstel-verleend"], geboekt: ["geboekt", "uitstel-verleend", "uitgevoerd"] }[s.status] || []).map(z);
}

function vraag(i) {
  return i.vraag === "termijn" ? grenzen(i.data.overledenOp) : { fout: "Onbekende vraag." };
}
