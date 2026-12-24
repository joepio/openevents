// Trouwen, partnerschap en omzetting (BW boek 1, titels 5 en 5A).
//
// Beide partners tekenen zelf. De module toetst wat de BRP al weet: 18 jaar (1:31), niet
// al getrouwd of partner van een ander (1:33), geen ouder en kind (1:41). Een ambtenaar
// controleert de rest. Tussen melding en voltrekking zitten minstens veertien dagen
// (1:62), tenzij het Openbaar Ministerie ontheffing gaf, en de melding geldt een jaar
// (1:46). Een locatie en een trouwambtenaar zijn nooit dubbel geboekt. Twee tot vier
// meerderjarige getuigen (1:63).
//
// NIET: stuiting, kerkelijke plechtigheden, erkenning van buitenlandse huwelijken en de
// akte zelf (die hoort in het burgerlijkestandssysteem). Tarieven komen uit de tabel.

const P = "nl.vng.burgerlijkestand.", H = P + "huwelijk", h = (s) => H + "." + s, TEAM = "burgerzaken";
const PERSOON = "nl.vng.basisregistraties.persoon";
const REGEL = { wachtDagen: 14, geldigMaanden: 12, duurMinuten: 60, wisselMinuten: 30, leeftijd: 18, getuigenWerkdagen: 5 };
const DICHT = ["voltrokken", "geweigerd", "geannuleerd", "verlopen"];
const NAAM = { huwelijk: "huwelijk", partnerschap: "partnerschap", omzetting: "omzetting" };
const plusMin = (iso, m) => new Date(new Date(iso).getTime() + m * 60000).toISOString();
const oudGenoeg = (geb, op) => !!geb && tijd.datum(tijd.jaren(geb + "T00:00:00Z", REGEL.leeftijd)) <= tijd.datum(op);

// Nederlandse kloktijd (zomertijd tussen de laatste zondagen van maart en oktober).
function lokaal(iso) {
  const d = new Date(iso), j = d.getUTCFullYear();
  const zondag = (m) => { const x = new Date(Date.UTC(j, m + 1, 0, 1)); x.setUTCDate(x.getUTCDate() - x.getUTCDay()); return x; };
  const l = new Date(d.getTime() + (d >= zondag(2) && d < zondag(9) ? 2 : 1) * 3600000).toISOString();
  return { datum: l.slice(0, 10), tijd: l.slice(11, 16), dag: new Date(l.slice(0, 10) + "T00:00:00Z").getUTCDay() };
}

// Wat de BRP over deze twee zegt; een reden om te weigeren, of null.
function beletsel(a, b, soort, nu) {
  for (const p of [a, b]) {
    if (!p) return "We vinden een van u niet in de BRP. Maak een afspraak bij burgerzaken.";
    if (!oudGenoeg(p.geboortedatum, nu)) return "U moet allebei 18 jaar of ouder zijn.";
  }
  const A = a._meta.subject, B = b._meta.subject;
  if (A === B) return "Uw partner is iemand anders dan uzelf.";
  if ((a.kinderen || []).includes(B) || (b.kinderen || []).includes(A)) return "Een ouder en kind kunnen niet met elkaar trouwen.";
  if (soort === "omzetting") return a.partner === B && b.partner === A ? null : "Omzetten kan alleen als u partners van elkaar bent.";
  return a.partner || b.partner ? "Een van u is al getrouwd of heeft al een partnerschap." : null;
}

const botst = (veld, id, van, tot, zaak) => query(H, { op: "and", args: [{ op: "=", args: [{ property: veld }, id] }, { op: "=", args: [{ property: "status" }, "gepland"] }] }, { pageSize: 500 })
  .some((x) => x._meta.subject !== zaak && van < plusMin(x.tot, REGEL.wisselMinuten) && plusMin(tot, REGEL.wisselMinuten) > x.op);

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, v = i.stand, nu = i.nu, zaak = e.subject;
  for (const t of ["locatie", "babs"]) if (e.type === `${P}${t}.vastgelegd`) return klaar([v ? wijzig(zaak, d) : maak(zaak, P + t, d)]);
  const soort = soortVan(e.type, H + ".");
  if (soort === "gemeld") {
    if (v) return weiger("Deze melding bestaat al.");
    const reden = beletsel(brp.persoon(i.actor.id), brp.persoon(d.partner), d.soort, nu);
    if (reden) return weiger(reden);
    return klaar([
      maak(zaak, H, { partner1: i.actor.id, partner2: d.partner, soort: d.soort, meegetekend: false, gemeld: nu, nummer: { $counter: "HW-{jaar}-{n:4}" }, ...(d.naamgebruik ? { naamgebruik1: d.naamgebruik } : {}), status: "wacht-op-partner", team: TEAM }),
      taak.open(zaak, "meetekenen", { titel: "Teken de melding mee", voor: d.partner, handeling: h("meegetekend"), deadline: tijd.eindeDag(tijd.dagen(nu, 30)) }, nu),
    ]);
  }
  if (!v) return weiger("Deze melding bestaat niet.");
  if (DICHT.includes(v.status)) return weiger(`Deze melding is ${v.status}.`);
  if (soort === "meegetekend") {
    if (v.meegetekend) return weiger("U heeft al meegetekend.");
    // De melding is pas compleet, en de termijnen beginnen pas, als beiden tekenden.
    const tot = tijd.maanden(nu, REGEL.geldigMaanden);
    return klaar([
      wijzig(zaak, { meegetekend: true, ...(d.naamgebruik ? { naamgebruik2: d.naamgebruik } : {}), gemeld: nu, vanaf: v.soort === "omzetting" ? tijd.datum(nu) : tijd.datum(tijd.dagen(nu, REGEL.wachtDagen)), geldigTot: tot, status: "controle" }),
      taak.klaar(zaak, "meetekenen", nu), wekkers.zet(zaak, "verlopen", tot),
      taak.open(zaak, "controleren", { titel: `Melding controleren: ${NAAM[v.soort]}`, team: TEAM, handeling: h("gecontroleerd"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 5)) }, nu),
    ]);
  }
  if (soort === "geannuleerd") return klaar([...stop(zaak), wijzig(zaak, { status: "geannuleerd", afgesloten: nu })]);
  if (soort === "verlopen") return klaar([...stop(zaak), wijzig(zaak, { status: "verlopen", afgesloten: nu })]);
  if (!v.meegetekend) return weiger("Uw partner moet eerst meetekenen.");
  if (soort === "stukken-gevraagd") {
    if (v.status !== "controle") return weiger("Stukken opvragen kan tijdens de controle.");
    return klaar([wijzig(zaak, { status: "stukken-nodig", stukkenNodig: d.stukken }), ...[1, 2].map((n) => taak.open(zaak, "stukken-" + n, { titel: "Stuur de stukken voor uw melding", voor: v["partner" + n], handeling: h("stukken-aangeleverd"), toelichting: d.stukken.join("; ") }, nu))]);
  }
  if (soort === "stukken-aangeleverd") {
    if (v.status !== "stukken-nodig") return weiger("Wij vroegen geen stukken.");
    return klaar([wijzig(zaak, { status: "controle", stukken: [...(v.stukken || []), ...d.bijlagen] }), taak.klaar(zaak, "stukken-1", nu), taak.klaar(zaak, "stukken-2", nu)]);
  }
  if (soort === "gecontroleerd") {
    if (v.status !== "controle") return weiger(v.status === "stukken-nodig" ? "Wacht op de stukken." : "De controle is al gedaan.");
    if (!d.akkoord && !d.motivering) return weiger("Leg uit waarom het niet kan.");
    const c = { akkoord: d.akkoord, door: i.actor.id, op: nu, ...(d.motivering ? { motivering: d.motivering } : {}) };
    if (!d.akkoord) return klaar([...stop(zaak).filter((x) => x && !x.resourceId.endsWith("/controleren")), taak.klaar(zaak, "controleren", nu), wijzig(zaak, { status: "geweigerd", controle: c, afgesloten: nu })]);
    return klaar([wijzig(zaak, { status: "akkoord", controle: c }), taak.klaar(zaak, "controleren", nu),
      ...[1, 2].map((n) => taak.open(zaak, "plannen-" + n, { titel: "Kies een datum en locatie", voor: v["partner" + n], handeling: h("gepland"), deadline: v.geldigTot }, nu))]);
  }
  if (soort === "ontheffing-vastgelegd") return klaar([wijzig(zaak, { ontheffing: { motivering: d.motivering, door: i.actor.id, op: nu }, vanaf: tijd.datum(nu) })]);
  if (soort === "gepland") {
    if (!["akkoord", "gepland"].includes(v.status)) return weiger("We moeten uw melding eerst controleren.");
    const van = new Date(d.op).toISOString(), tot = plusMin(van, REGEL.duurMinuten), l = lokaal(van), eind = lokaal(tot);
    if (van <= nu) return weiger("Kies een moment in de toekomst.");
    if (l.datum < v.vanaf) return weiger(`Trouwen kan vanaf ${tijd.leesbaar(v.vanaf + "T12:00:00Z")}: er moeten veertien dagen tussen zitten.`);
    if (van > v.geldigTot) return weiger(`Uw melding is geldig tot ${tijd.leesbaar(v.geldigTot)}.`);
    const loc = stand(d.locatie), babs = stand(d.babs);
    if (!loc || !loc.actief || loc.tarief == null) return weiger("Deze locatie is niet te boeken.");
    if (!babs || !babs.actief || !babs.actor) return weiger("Deze trouwambtenaar is niet te boeken.");
    if (!loc.dagen.includes(l.dag) || l.tijd < loc.van || eind.tijd > loc.tot) return weiger(`${loc.naam} is dan niet open.`);
    if (!babs.dagen.includes(l.dag)) return weiger(`${babs.naam} werkt die dag niet.`);
    if (botst("locatie", d.locatie, van, tot, zaak)) return weiger(`${loc.naam} is dan al bezet.`);
    if (botst("babs", d.babs, van, tot, zaak)) return weiger(`${babs.naam} heeft dan al een andere ceremonie.`);
    if ([v.partner1, v.partner2].includes(babs.actor)) return weiger("U kunt uw eigen huwelijk niet voltrekken.");
    const leges = loc.gratis ? 0 : [0, 6].includes(l.dag) && loc.tariefWeekend != null ? loc.tariefWeekend : loc.tarief;
    if (v.leges != null && v.leges !== leges) return weiger("Dit moment heeft een ander tarief. Bel burgerzaken om te verzetten.");
    return klaar([
      wijzig(zaak, { status: "gepland", op: van, tot, locatie: d.locatie, babs: d.babs, babsActor: babs.actor, leges }), taak.klaar(zaak, "plannen-1", nu), taak.klaar(zaak, "plannen-2", nu),
      ...(v.getuigen ? [] : [taak.open(zaak, "getuigen", { titel: "Geef uw getuigen op", voor: v.partner1, handeling: h("getuigen-opgegeven"), deadline: tijd.eindeDag(tijd.werkdagen(van, -REGEL.getuigenWerkdagen)) }, nu)]),
      wekkers.annuleer(zaak, "verlopen"), wekkers.zet(zaak, "herinnering", tijd.werkdagen(van, -REGEL.getuigenWerkdagen)),
    ]);
  }
  if (soort === "getuigen-opgegeven") {
    const op = v.op || nu;
    if (d.getuigen.some((g) => !oudGenoeg(g.geboortedatum, op))) return weiger("Getuigen moeten 18 jaar of ouder zijn.");
    return klaar([wijzig(zaak, { getuigen: d.getuigen }), taak.klaar(zaak, "getuigen", nu)]);
  }
  if (soort === "voltrokken") {
    if (v.status !== "gepland") return weiger("Er is geen datum gepland.");
    if (lokaal(nu).datum !== lokaal(v.op).datum) return weiger(`De ceremonie is op ${tijd.leesbaar(v.op)}.`);
    if (!v.getuigen) return weiger("Leg eerst de getuigen vast.");
    if (d.getuigenAanwezig < 2 || d.getuigenAanwezig > 4) return weiger("Er moeten twee tot vier getuigen zijn.");
    if (!d.jaWoord) return weiger("Zonder ja van beiden is er geen huwelijk.");
    // Nog een keer tegen de BRP: er kan sinds de melding iets zijn veranderd.
    const a = brp.persoon(v.partner1), b = brp.persoon(v.partner2), reden = beletsel(a, b, v.soort, nu);
    if (reden) return weiger(reden);
    return klaar([...stop(zaak), wijzig(zaak, { status: "voltrokken", voltrokken: nu, afgesloten: nu }),
      ...(v.soort === "omzetting" ? [] : [wijzig(a._meta.subject, { partner: b._meta.subject }), wijzig(b._meta.subject, { partner: a._meta.subject })])]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}
const stop = (zaak) => [...["meetekenen", "controleren", "stukken-1", "stukken-2", "plannen-1", "plannen-2", "getuigen"].map((x) => {
  const t = stand(taak.id(zaak, x)); return t && t.status === "open" ? taak.vervalt(zaak, x) : null;
}), ...["verlopen", "herinnering"].map((x) => wekkers.annuleer(zaak, x))];

function reageer(i) {
  const e = i.event, v = i.stand, zaak = e.subject, nu = i.nu;
  if (!v || !e.type.startsWith(H + ".")) return null;
  const soort = soortVan(e.type, H + "."), uit = [];
  const beiden = (sleutel, onderwerp, tekst) => [v.partner1, v.partner2].forEach((p, n) => uit.push(verstuur(zaak, `${sleutel}-${n + 1}`, p, onderwerp, tekst, nu)));
  if (soort === "gemeld") uit.push(verstuur(zaak, "meetekenen", v.partner2, "Teken de melding mee", "Uw partner heeft een melding gedaan. Klopt dit niet? Teken dan niet en bel ons.", nu));
  if (soort === "meegetekend") beiden("compleet", "Uw melding is compleet", `We controleren uw gegevens. Trouwen kan vanaf ${tijd.leesbaar(v.vanaf + "T12:00:00Z")} en tot ${tijd.leesbaar(v.geldigTot)}.`);
  if (soort === "gecontroleerd" && v.status === "akkoord") beiden("akkoord", "Kies nu uw datum", "Alles is in orde. Kies een datum, een locatie en een trouwambtenaar.");
  if (soort === "gecontroleerd" && v.status === "geweigerd") beiden("geweigerd", "Uw melding kan niet doorgaan", "Waarom niet, leest u in uw melding. Niet eens? Dan kunt u naar de rechtbank.");
  if (soort === "gepland") {
    beiden("gepland-" + v.op, "Uw datum staat vast", `U trouwt op ${tijd.leesbaar(v.op)} om ${lokaal(v.op).tijd} uur, ${stand(v.locatie).naam}. Neem allebei uw identiteitsbewijs mee.`);
    uit.push(verstuur(zaak, "babs-" + v.op, v.babsActor, "Nieuwe ceremonie", `Op ${tijd.leesbaar(v.op)} om ${lokaal(v.op).tijd} uur.`, nu));
    if (v.leges && !bestaat(`${zaak}/betaling/leges`)) uit.push({ type: "nl.vng.betalingen.betaling.gevraagd", subject: `${zaak}/betaling/leges`, data: { zaak, voor: v.partner1, bedrag: v.leges, omschrijving: `leges ${NAAM[v.soort]} ${v.nummer}`, termijnDagen: 14 } });
  }
  if (soort === "voltrokken") beiden("voltrokken", "Gefeliciteerd", "Uw gegevens in de BRP zijn bijgewerkt. Kiest u een andere achternaam? Vraag dan een nieuw paspoort aan.");
  if (soort === "geannuleerd") {
    beiden("geannuleerd", "Uw melding is gestopt", "Heeft u al betaald? Bel ons over de terugbetaling.");
    if (v.babsActor) uit.push(verstuur(zaak, "babs-geannuleerd", v.babsActor, "Een ceremonie gaat niet door", `De ceremonie op ${tijd.leesbaar(v.op)}.`, nu));
  }
  if (soort === "verlopen") beiden("verlopen", "Uw melding is verlopen", "Een melding geldt een jaar. Wilt u nog trouwen? Doe dan een nieuwe melding.");
  return uit.length ? { handelingen: uit } : null;
}

function wekker(i) {
  const v = i.stand, w = i.wekker;
  if (!v || DICHT.includes(v.status)) return null;
  if (w.naam === "verlopen") return { handelingen: [{ type: h("verlopen"), subject: w.zaak, data: {} }] };
  const b = stand(`${w.zaak}/betaling/leges`), mist = [...(v.getuigen ? [] : ["de getuigen"]), ...(b && b.status === "open" ? ["de betaling"] : [])];
  return mist.length ? { handelingen: [verstuur(w.zaak, "herinnering", v.partner1, "Bijna zover, maar er mist nog iets", `We missen nog: ${mist.join(" en ")}.`, i.nu)] } : null;
}

function mogelijk(i) {
  const v = i.stand;
  if (!v) return [h("gemeld"), P + "locatie.vastgelegd", P + "babs.vastgelegd"];
  if (v.tarief != null) return [P + "locatie.vastgelegd"];
  if (v.actor) return [P + "babs.vastgelegd"];
  if (!v.partner1 || DICHT.includes(v.status)) return [];
  return [...({
    "wacht-op-partner": ["meegetekend"], controle: ["gecontroleerd", "stukken-gevraagd"], "stukken-nodig": ["stukken-aangeleverd"],
    akkoord: ["gepland", "getuigen-opgegeven", "ontheffing-vastgelegd"], gepland: ["gepland", "getuigen-opgegeven", "voltrokken"],
  }[v.status] || []), "geannuleerd"].map(h);
}

function vraag(i) {
  if (i.vraag !== "tijden") return { fout: "Onbekende vraag." };
  const { datum, locatie } = i.data, dag = new Date(datum + "T00:00:00Z").getUTCDay();
  const verschil = Number(lokaal(datum + "T12:00:00Z").tijd.slice(0, 2)) - 12;
  const babsen = query(P + "babs", "actief = true").filter((b) => b.dagen.includes(dag));
  return { datum, locaties: query(P + "locatie", "actief = true").filter((l) => l.dagen.includes(dag) && (!locatie || l._meta.subject === locatie)).map((l) => {
    const tijden = [];
    for (let u = Number(l.van.slice(0, 2)); u < Number(l.tot.slice(0, 2)); u++) {
      const van = new Date(new Date(`${datum}T${String(u).padStart(2, "0")}:00:00Z`).getTime() - verschil * 3600000).toISOString(), tot = plusMin(van, REGEL.duurMinuten);
      if (van <= i.nu || botst("locatie", l._meta.subject, van, tot)) continue;
      const vrij = babsen.filter((b) => !botst("babs", b._meta.subject, van, tot)).map((b) => b.naam);
      if (vrij.length) tijden.push({ tijd: lokaal(van).tijd, op: van, trouwambtenaren: vrij });
    }
    return { locatie: l._meta.subject, naam: l.naam, tarief: l.gratis ? 0 : [0, 6].includes(dag) && l.tariefWeekend != null ? l.tariefWeekend : l.tarief, tijden };
  }) };
}
