// Inburgering (Wet inburgering 2021).
//
// DUO stelt vast wie moet inburgeren en hoe lang dat mag duren; de gemeente begeleidt. Binnen
// tien weken na inschrijving in de BRP is er een plan inburgering en participatie (PIP), na een
// leerbaarheidstoets en een brede intake. Drie routes: B1, onderwijs en zelfredzaamheid. Klaar
// is wie de onderdelen van de eigen route heeft: uren, MAP en PVT, en bij B1 de examens.
//
// Asielstatushouders krijgen een cursus en in de eerste zes maanden bijstand worden vaste lasten
// voor hen betaald. Gezinsmigranten regelen de cursus zelf; de gemeente adviseert en volgt.
//
// Een boete is het laatste middel: eerst uitnodigen, praten en waarschuwen, dan stelt een
// medewerker een boete voor met de omstandigheden erbij, en beslist een ander.
//
// Bron: VNG-introductie Wet inburgering 2021 en handreiking naleving. VOORBEELDWAARDEN: de
// maximale boetes. TE VERIFIEREN: Besluit inburgering 2021.

const Z = "nl.vng.inburgering.traject", TEAM = "inburgering";
const z = (s) => Z + "." + s;
const EXAMENS = ["lezen", "luisteren", "schrijven", "spreken", "KNM"];
const REGEL = { pipWeken: 10, jaren: 3, wisselMaanden: 18, ontzorgMaanden: 6, map: 40, pvt: 12, zTaal: 800, zZelfredzaam: 800, voortgangMaanden: 3, boeteMax: { intake: 25000, plan: 80000 } };
const DICHT = ["ingeburgerd", "ontheven", "verhuisd"];
const TAKEN = ["uitnodigen", "plan", "voortgang", "boete"];
const sluit = (zaak, status, nu, extra) => klaar([...TAKEN.map((t) => taak.vervalt(zaak, t)), ...["pip", "ontzorgen", "termijn"].map((w) => wekkers.annuleer(zaak, w)), wijzig(zaak, { status, afgesloten: nu, ...(extra || {}) })]);

// Wat nog moet, per route. Een lege lijst betekent: klaar.
function open(t) {
  const u = t.uren || {}, b = t.behaald || {}, r = t.pip && t.pip.route, uit = [];
  const uren = (o, n) => { if ((u[o] || 0) < n) uit.push({ onderdeel: o, nogUren: n - (u[o] || 0) }); };
  uren("PVT", REGEL.pvt);
  if (r !== "onderwijs") uren("MAP", REGEL.map);
  if (r === "Z") { uren("taal", REGEL.zTaal); uren("zelfredzaamheid", REGEL.zZelfredzaam); }
  else for (const x of EXAMENS) if (!b[x]) uit.push({ onderdeel: x });
  return uit;
}

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, t = i.stand, nu = i.nu, zaak = e.subject, soort = soortVan(e.type, Z + ".");
  if (soort === "aangemeld") {
    if (t) return weiger("Dit traject bestaat al.");
    if (query(Z, `inburgeraar = '${d.inburgeraar}'`).some((x) => !DICHT.includes(x.status))) return weiger("Voor deze inburgeraar loopt al een traject.");
    const pip = tijd.eindeDag(tijd.termijn(tijd.weken(d.ingeschreven + "T09:00:00.000Z", REGEL.pipWeken)));
    return klaar([
      maak(zaak, Z, { nummer: { $counter: "IB-{jaar}-{n:4}" }, inburgeraar: d.inburgeraar, doelgroep: d.doelgroep, ingeschreven: d.ingeschreven, pipVoor: pip, uren: {}, behaald: {}, nietVerschenen: [], boetes: [], status: "aangemeld", team: TEAM }),
      taak.open(zaak, "uitnodigen", { titel: "Uitnodigen voor de brede intake", team: TEAM, handeling: z("uitgenodigd"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 5)) }, nu),
      wekkers.zet(zaak, "pip", tijd.weken(pip, -2))]);
  }
  if (!t) return weiger("Dit traject bestaat niet.");
  if (DICHT.includes(t.status)) return weiger("Dit traject is afgesloten.");
  if (soort === "uitgenodigd") {
    if (d.op <= nu) return weiger("Kies een moment in de toekomst.");
    return klaar([wijzig(zaak, { behandelaar: i.actor.id, intake: { ...(t.intake || {}), afspraak: d.op, waar: d.waar, ...(d.tolk ? { tolk: d.tolk } : {}) }, ...(t.status === "aangemeld" ? { status: "intake" } : {}) }), taak.klaar(zaak, "uitnodigen", nu),
      t.pip ? null : taak.open(zaak, "plan", { titel: "Plan inburgering en participatie maken", team: TEAM, handeling: z("plan-vastgesteld"), deadline: t.pipVoor }, nu)]);
  }
  if (soort === "niet-verschenen") {
    const a = t.intake && t.intake.afspraak;
    if (!a || a > nu) return weiger("Er was nog geen afspraak.");
    if (t.nietVerschenen.some((x) => x.op === a)) return weiger("Deze afspraak is al vastgelegd.");
    return klaar([wijzig(zaak, { nietVerschenen: [...t.nietVerschenen, { op: a, verwijtbaar: d.verwijtbaar, ...(d.reden ? { reden: d.reden } : {}) }] }), taak.open(zaak, "uitnodigen", { titel: "Niet verschenen: bel en nodig opnieuw uit", team: TEAM, handeling: z("uitgenodigd"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 3)) }, nu)]);
  }
  if (soort === "leerbaarheid-getoetst") return klaar([wijzig(zaak, { leerbaarheid: d.advies })]);
  if (soort === "intake-gedaan") {
    if (t.status !== "intake") return weiger("Nodig de inburgeraar eerst uit.");
    return klaar([wijzig(zaak, { status: "plan", intake: { ...t.intake, taalniveau: d.taalniveau, ...(d.opleiding ? { opleiding: d.opleiding } : {}), ...(d.thuis ? { thuis: d.thuis } : {}), wensen: d.wensen, gedaan: nu } })]);
  }
  if (soort === "plan-vastgesteld") {
    if (t.status !== "plan") return weiger("Doe eerst de brede intake.");
    if (!t.leerbaarheid) return weiger("De leerbaarheidstoets ontbreekt nog.");
    if (!d.besproken) return weiger("Bespreek het plan eerst met de inburgeraar.");
    if (d.route !== t.leerbaarheid && !d.motivering) return weiger(`De toets adviseert ${t.leerbaarheid}. Leg uit waarom u een andere route kiest.`);
    if (t.doelgroep === "asielstatushouder" && !d.taalschool) return weiger("Voor asielstatushouders regelt de gemeente de cursus. Kies een taalschool.");
    const tot = tijd.eindeDag(tijd.jaren(nu, REGEL.jaren)), asiel = t.doelgroep === "asielstatushouder";
    return klaar([
      wijzig(zaak, { status: "loopt", pip: { route: d.route, urenPerWeek: d.urenPerWeek, ondersteuning: d.ondersteuning, vastgesteld: nu, opTijd: nu <= t.pipVoor, ...(d.motivering ? { motivering: d.motivering } : {}) }, termijnTot: tot, ...(d.taalschool ? { taalschool: d.taalschool } : {}), ...(asiel ? { ontzorgdTot: tijd.eindeDag(tijd.maanden(nu, REGEL.ontzorgMaanden)) } : {}) }),
      taak.klaar(zaak, "plan", nu), wekkers.annuleer(zaak, "pip"), asiel ? wekkers.zet(zaak, "ontzorgen", tijd.maanden(nu, REGEL.ontzorgMaanden - 1)) : null,
      wekkers.zet(zaak, "voortgang-1", tijd.maanden(nu, REGEL.voortgangMaanden)), wekkers.zet(zaak, "termijn", tijd.maanden(tot, -6))]);
  }
  if (soort === "ontheven") return sluit(zaak, "ontheven", nu);
  if (soort === "overgedragen") return sluit(zaak, "verhuisd", nu);
  if (soort === "gewaarschuwd") return klaar([wijzig(zaak, { waarschuwing: { wat: d.wat, herstelVoor: d.herstelVoor, op: nu, fase: t.pip ? "plan" : "intake" } })]);
  if (soort === "boete-voorgesteld") {
    const w = t.waarschuwing;
    if (!w) return weiger("Waarschuw eerst. Een boete is het laatste middel.");
    if (tijd.datum(nu) <= w.herstelVoor) return weiger(`De inburgeraar heeft nog tot ${tijd.leesbaar(w.herstelVoor + "T00:00:00Z")} om het te herstellen.`);
    if (d.bedrag > REGEL.boeteMax[w.fase]) return weiger(`De boete is hoogstens ${euro(REGEL.boeteMax[w.fase])}.`);
    return klaar([wijzig(zaak, { boetevoorstel: { bedrag: d.bedrag, motivering: d.motivering, omstandigheden: d.omstandigheden, door: i.actor.id, op: nu } }), taak.open(zaak, "boete", { titel: "Beslissen over een boete", team: TEAM, handeling: z("boete-besloten"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 10)) }, nu)]);
  }
  if (soort === "boete-besloten") {
    const v = t.boetevoorstel;
    if (!v) return weiger("Er ligt geen voorstel.");
    if (v.door === i.actor.id) return weiger("Een ander dan de voorsteller beslist.");
    return klaar([wijzig(zaak, { boetevoorstel: null, waarschuwing: null, ...(d.opleggen ? { boetes: [...t.boetes, { bedrag: v.bedrag, motivering: d.motivering, op: nu }] } : {}) }), taak.klaar(zaak, "boete", nu)]);
  }
  if (t.status !== "loopt") return weiger("Er is nog geen plan.");
  if (soort === "route-gewijzigd") {
    if (d.route === t.pip.route) return weiger("Dit is al de route.");
    if (nu > tijd.maanden(t.pip.vastgesteld, REGEL.wisselMaanden)) return weiger("Wisselen kan tot anderhalf jaar na het plan.");
    return klaar([wijzig(zaak, { pip: { ...t.pip, route: d.route, vorige: t.pip.route, motivering: d.motivering } })]);
  }
  if (soort === "termijn-verlengd") {
    const tot = tijd.eindeDag(tijd.maanden(t.termijnTot, d.maanden));
    return klaar([wijzig(zaak, { termijnTot: tot }), wekkers.verzet(zaak, "termijn", tijd.maanden(tot, -6))]);
  }
  if (soort === "voortgang-besproken") return klaar([taak.klaar(zaak, "voortgang", nu), wekkers.zet(zaak, "voortgang-" + tijd.datum(nu), tijd.maanden(nu, REGEL.voortgangMaanden)), wijzig(zaak, { intake: { ...t.intake, laatsteGesprek: { op: nu, verslag: d.verslag } } })]);
  if (soort === "uren-vastgelegd" || soort === "examen-behaald") {
    if (soort === "examen-behaald" && t.pip.route === "Z") return weiger("De zelfredzaamheidsroute kent geen examens.");
    const nieuw = soort === "uren-vastgelegd" ? { uren: { ...t.uren, [d.onderdeel]: (t.uren[d.onderdeel] || 0) + d.uren } } : { behaald: { ...t.behaald, [d.onderdeel]: { niveau: d.niveau, op: tijd.datum(nu) } } };
    return open({ ...t, ...nieuw }).length ? klaar([wijzig(zaak, nieuw)]) : sluit(zaak, "ingeburgerd", nu, nieuw);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const t = i.stand, nu = i.nu, zaak = i.event.subject, soort = soortVan(i.event.type, Z + ".");
  if (!t || !t.inburgeraar) return null;
  const naar = (k, o, tekst, extra) => ({ handelingen: [verstuur(zaak, k, t.inburgeraar, o, tekst, nu), ...(extra || [])] });
  if (soort === "aangemeld") return naar("welkom", "Welkom in onze gemeente", "U gaat inburgeren. U krijgt een uitnodiging voor een gesprek. Samen maken we een plan.");
  if (soort === "uitgenodigd") return naar("afspraak-" + t.intake.afspraak, "Kom praten over uw plan", `We zien u graag op ${tijd.leesbaar(t.intake.afspraak)}. Plek: ${t.intake.waar}.${t.intake.tolk ? " Er is een tolk." : ""} Kunt u niet? Bel ons.`);
  if (soort === "plan-vastgesteld") return naar("plan", "Uw plan is klaar", `U heeft tot ${tijd.leesbaar(t.termijnTot)} de tijd om in te burgeren.${t.ontzorgdTot ? ` Wij betalen uw huur, energie en zorgverzekering tot ${tijd.leesbaar(t.ontzorgdTot)} uit uw uitkering.` : " U zoekt zelf een taalschool. We helpen u kiezen."} Niet eens met het plan? Maak binnen zes weken bezwaar.`);
  if (soort === "gewaarschuwd") return naar("waarschuwing-" + t.waarschuwing.op, "Let op: kom uw afspraak na", `${t.waarschuwing.wat} Doe dit voor ${tijd.leesbaar(t.waarschuwing.herstelVoor + "T00:00:00Z")}. Lukt dat niet? Bel ons, dan zoeken we samen een oplossing.`);
  if (soort === "boete-besloten" && t.boetes.length) {
    const b = t.boetes[t.boetes.length - 1], id = `${zaak}/betaling/boete-${t.boetes.length}`;
    if (b.op !== nu || bestaat(id)) return null;
    return naar("boete-" + t.boetes.length, "U krijgt een boete", `${b.motivering} De boete is ${euro(b.bedrag)}. Niet eens? Maak binnen zes weken bezwaar.`, [{ type: "nl.vng.betalingen.betaling.gevraagd", subject: id, data: { zaak, voor: t.inburgeraar, bedrag: b.bedrag, omschrijving: "boete inburgering", termijnDagen: 42 } }]);
  }
  if (["uren-vastgelegd", "examen-behaald"].includes(soort) && t.status === "ingeburgerd") return naar("klaar", "Gefeliciteerd, u bent ingeburgerd", "U heeft alle onderdelen gehaald. DUO stuurt u het diploma of certificaat.");
  return null;
}

function wekker(i) {
  const t = i.stand, w = i.wekker, nu = i.nu;
  if (!t || DICHT.includes(t.status)) return null;
  const team = (o, tekst) => ({ handelingen: [verstuur(w.zaak, w.naam, t.behandelaar || "team:" + TEAM, o, tekst, nu)] });
  if (w.naam === "pip") return t.pip ? null : team("Nog twee weken voor een plan", `${t.nummer}: het plan moet voor ${tijd.leesbaar(t.pipVoor)} klaar zijn.`);
  if (w.naam === "ontzorgen") return { handelingen: [verstuur(w.zaak, "ontzorgen", t.inburgeraar, "Binnenkort betaalt u zelf uw rekeningen", `Vanaf ${tijd.leesbaar(t.ontzorgdTot)} betaalt u zelf uw huur, energie en zorgverzekering. We helpen u daarbij.`, nu)] };
  if (w.naam === "termijn") return team("Nog een half jaar om in te burgeren", `${t.nummer}: nog open: ${open(t).map((x) => x.onderdeel).join(", ")}.`);
  if (w.naam.startsWith("voortgang-")) {
    return { handelingen: [taak.handeling(taak.open(w.zaak, "voortgang", { titel: "Voortgangsgesprek voeren", team: TEAM, handeling: z("voortgang-besproken"), deadline: tijd.eindeDag(tijd.weken(nu, 2)) }, nu))] };
  }
  return null;
}

function mogelijk(i) {
  const t = i.stand;
  if (!t) return [z("aangemeld")];
  if (!t.inburgeraar || DICHT.includes(t.status)) return [];
  const loopt = ["uren-vastgelegd", "examen-behaald", "route-gewijzigd", "termijn-verlengd", "voortgang-besproken"];
  return ["uitgenodigd", "leerbaarheid-getoetst", "gewaarschuwd", "ontheven", "overgedragen", ...(t.intake && t.intake.afspraak ? ["niet-verschenen"] : []), ...(t.status === "intake" ? ["intake-gedaan"] : []), ...(t.status === "plan" ? ["plan-vastgesteld"] : []), ...(t.status === "loopt" ? loopt : []), ...(t.waarschuwing ? ["boete-voorgesteld"] : []), ...(t.boetevoorstel ? ["boete-besloten"] : [])].map(z);
}

function vraag(i) {
  if (i.vraag !== "overzicht") return { fout: "Onbekende vraag." };
  const alle = query(Z, null, { pageSize: 1000 }), tel = (f) => alle.reduce((t, x) => { const k = f(x); if (k) t[k] = (t[k] || 0) + 1; return t; }, {});
  return { trajecten: alle.length, perStatus: tel((t) => t.status), perRoute: tel((t) => t.pip && t.pip.route), planTeLaat: alle.filter((t) => (t.pip ? !t.pip.opTijd : !DICHT.includes(t.status) && i.nu > t.pipVoor)).length };
}
