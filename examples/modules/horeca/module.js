// Horeca: vergunning, leidinggevenden, schorsen en de ontheffing voor een feest (Alcoholwet).
//
// Een aanvraag kan alleen met leidinggevenden van 21 jaar of ouder met sociale hygiene en een
// zaak van minstens 35 vierkante meter; een vereniging of stichting heeft er twee nodig. Na
// betaling adviseert de politie en toetst een ander team op Bibob. De burgemeester besluit.
// Een nieuwe leidinggevende meldt de ondernemer; dat geldt als aanvraag om bijschrijven en
// diegene mag na de ontvangstbevestiging al werken. Gaat de zaak niet open, dan vervalt de
// vergunning. Schorsen kan hoogstens twaalf weken.
//
// Artikelen gelezen op maxius.nl/alcoholwet: 3, 8, 10, 27, 29 tot en met 33 en 35.
// AANNAME: drank- en exploitatievergunning zijn hier een vergunning. VOORBEELDWAARDEN: leges en
// toetstermijnen. TE VERIFIEREN: termijnen van de Wet Bibob.

const P = "nl.vng.horeca.", Z = P + "vergunning", O = P + "ontheffing", TEAM = "vergunningen", ACTOR = "urn:openevents:module:horeca";
const z = (s) => Z + "." + s, o_ = (s) => O + "." + s;
const REGEL = { leges: 65000, weken: 8, leeftijd: 21, oppervlak: 35, paraLeiders: 2, openBinnenMaanden: 6, schorsWeken: 12, ontheffingDagen: 12, weigeringen: 3, weigerJaren: 2 };
const DICHT = ["geweigerd", "ingetrokken", "vervallen"];
const TOETSEN = [{ soort: "politie", titel: "Politie: gevaar voor de openbare orde of slecht levensgedrag?", team: "politie", dagen: 15 }, { soort: "bibob", titel: "Bibob: herkomst van geld en zakelijke relaties", team: "bibob", dagen: 20 }];

function fout(leiders, nu, soort) {
  for (const l of leiders) {
    if (tijd.leeftijd(l.geboortedatum, nu) < REGEL.leeftijd) return `${l.naam} is jonger dan ${REGEL.leeftijd} jaar.`;
    if (soort && !l.sociaalHygienisch) return `Voor ${l.naam} ontbreekt het nummer in het Register sociale hygiëne.`;
  }
  return null;
}

function verwerk(i) { return i.handeling.type.startsWith(O + ".") ? ontheffing(i) : vergunning(i); }

function vergunning(i) {
  const e = i.handeling, d = e.data || {}, v = i.stand, nu = i.nu, zaak = e.subject, soort = soortVan(e.type, Z + ".");
  if (soort === "aangevraagd") {
    if (v) return weiger("Deze aanvraag bestaat al.");
    if (d.oppervlakte < REGEL.oppervlak && d.soort !== "slijterij") return weiger(`Een horecazaak is minstens ${REGEL.oppervlak} vierkante meter.`);
    if (d.soort === "paracommercieel" && d.leidinggevenden.length < REGEL.paraLeiders) return weiger("Een vereniging of stichting heeft minstens twee leidinggevenden nodig.");
    const f = fout(d.leidinggevenden, nu, true);
    if (f) return weiger(f);
    return klaar([maak(zaak, Z, { ...d, nummer: { $counter: "HO-{jaar}-{n:4}" }, ondernemer: i.actor.id, terras: !!d.terras, geweigerdeWijzigingen: [], leges: REGEL.leges, aangevraagd: nu, status: "wacht-op-betaling", team: TEAM })]);
  }
  if (!v) return weiger("Deze vergunning bestaat niet.");
  if (DICHT.includes(v.status)) return weiger("Deze vergunning geldt niet meer.");
  if (soort === "betaald") {
    if (v.status !== "wacht-op-betaling") return weiger("De leges zijn al betaald.");
    const tot = tijd.eindeDag(tijd.termijn(tijd.weken(nu, REGEL.weken)));
    return klaar([wijzig(zaak, { status: "toetsing", beslisTot: tot }), wekkers.zet(zaak, "termijn", tijd.dagen(tot, -7))]);
  }
  if (soort === "getoetst") {
    if (v.status !== "toetsing") return weiger("Er loopt geen toetsing.");
    return klaar([wijzig(zaak, { status: "besluit", toetsen: d.toetsen }), taak.open(zaak, "besluiten", { titel: `Beslissen over ${v.zaaknaam}`, team: "burgemeester", handeling: z("besloten"), deadline: v.beslisTot }, nu)]);
  }
  if (soort === "besloten") {
    if (v.status !== "besluit") return weiger("De toetsen van politie en Bibob zijn nog niet klaar.");
    if (!d.verlenen && !d.weigeringsgrond) return weiger("Kies de grond om te weigeren.");
    if (!d.verlenen && !d.zienswijze) return weiger("Geef de ondernemer eerst de kans om te reageren op het voornemen.");
    if (d.verlenen && Object.values(v.toetsen).includes("niet-akkoord") && !(d.voorschriften || []).length) return weiger("Een toets is niet akkoord. Verbind voorschriften aan de vergunning, of weiger.");
    const b = { motivering: d.motivering, ...(d.weigeringsgrond && !d.verlenen ? { grond: d.weigeringsgrond } : {}), op: nu };
    return klaar([wijzig(zaak, d.verlenen ? { status: "verleend", besluit: b, voorschriften: d.voorschriften || [], verleendOp: nu } : { status: "geweigerd", besluit: b, afgesloten: nu }), taak.klaar(zaak, "besluiten", nu), wekkers.annuleer(zaak, "termijn"),
      d.verlenen ? wekkers.zet(zaak, "niet-geopend", tijd.maanden(nu, REGEL.openBinnenMaanden)) : null]);
  }
  if (soort === "ingetrokken") return klaar([wijzig(zaak, { status: "ingetrokken", besluit: { motivering: d.motivering, op: nu }, afgesloten: nu }), ...["besluiten", "wijziging"].map((t) => taak.vervalt(zaak, t)), ...["termijn", "niet-geopend"].map((w) => wekkers.annuleer(zaak, w))]);
  if (soort === "vervallen") return klaar([wijzig(zaak, { status: "vervallen", besluit: { motivering: d.reden || "Niet gebruikt.", op: nu }, afgesloten: nu })]);
  if (soort === "schorsing-beeindigd") return v.status === "geschorst" ? klaar([wijzig(zaak, { status: "verleend", schorsing: null })]) : weiger("Deze vergunning is niet geschorst.");
  if (!["verleend", "geschorst"].includes(v.status)) return weiger("Er is nog geen vergunning.");
  if (soort === "in-gebruik-genomen") return klaar([wijzig(zaak, { inGebruik: d.op }), wekkers.annuleer(zaak, "niet-geopend")]);
  if (soort === "leidinggevenden-gemeld") {
    const erbij = d.toevoegen || [], weg = d.verwijderen || [], f = fout(erbij, nu, true);
    if (!erbij.length && !weg.length) return weiger("Noem wie erbij komt of weggaat.");
    if (f) return weiger(f);
    const blijft = v.leidinggevenden.filter((l) => !weg.includes(l.naam));
    if (!blijft.length && !erbij.length) return weiger("Er moet altijd een leidinggevende zijn.");
    // Weghalen kan meteen; bijschrijven beoordeelt de gemeente.
    return klaar([wijzig(zaak, { ...(blijft.length ? { leidinggevenden: blijft } : {}), ...(erbij.length ? { wijziging: { erbij, vervangtAlles: !blijft.length, gemeld: nu } } : {}) }),
      erbij.length ? taak.open(zaak, "wijziging", { titel: "Nieuwe leidinggevende beoordelen", team: TEAM, handeling: z("wijziging-besloten"), deadline: tijd.eindeDag(tijd.weken(nu, REGEL.weken)) }, nu) : null]);
  }
  if (soort === "wijziging-besloten") {
    if (!v.wijziging) return weiger("Er is geen wijziging gemeld.");
    if (!d.akkoord && !d.motivering) return weiger("Leg uit waarom deze persoon niet op de vergunning kan.");
    if (d.akkoord) return klaar([wijzig(zaak, { leidinggevenden: [...(v.wijziging.vervangtAlles ? [] : v.leidinggevenden), ...v.wijziging.erbij], wijziging: null }), taak.klaar(zaak, "wijziging", nu)]);
    const g = [...v.geweigerdeWijzigingen, nu], recent = g.filter((x) => x > tijd.jaren(nu, -REGEL.weigerJaren));
    return klaar([wijzig(zaak, { geweigerdeWijzigingen: g, wijziging: null }), taak.klaar(zaak, "wijziging", nu),
      recent.length >= REGEL.weigeringen ? taak.open(zaak, "intrekken", { titel: "Drie keer in twee jaar een leidinggevende geweigerd: intrekken?", team: "burgemeester", handeling: z("ingetrokken"), deadline: tijd.eindeDag(tijd.weken(nu, 2)) }, nu) : null]);
  }
  if (soort === "geschorst") {
    if (v.status === "geschorst") return weiger("Deze vergunning is al geschorst.");
    const tot = tijd.eindeDag(tijd.weken(nu, d.weken));
    return klaar([wijzig(zaak, { status: "geschorst", schorsing: { tot, motivering: d.motivering, op: nu } }), wekkers.zet(zaak, "schorsing-" + tijd.datum(tot), tot)]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function ontheffing(i) {
  const e = i.handeling, d = e.data || {}, o = i.stand, nu = i.nu, id = e.subject, soort = soortVan(e.type, O + ".");
  if (soort === "aangevraagd") {
    if (o) return weiger("Deze aanvraag bestaat al.");
    if (d.tot < d.van) return weiger("Het eind ligt voor het begin.");
    if (d.van <= tijd.datum(nu)) return weiger("Vraag de ontheffing aan voor het feest begint.");
    if (tijd.verschilDagen(d.van, d.tot) + 1 > REGEL.ontheffingDagen) return weiger(`Een ontheffing geldt hoogstens ${REGEL.ontheffingDagen} dagen.`);
    const f = fout([d.leidinggevende], nu, false);
    if (f) return weiger(f);
    return klaar([maak(id, O, { ...d, nummer: { $counter: "ON-{jaar}-{n:4}" }, aanvrager: i.actor.id, status: "aangevraagd", team: TEAM }), taak.open(id, "besluiten", { titel: `Ontheffing alcohol: ${d.evenement}`, team: TEAM, handeling: o_("besloten"), deadline: tijd.eindeDag(tijd.werkdagen(d.van + "T09:00:00.000Z", -3)) }, nu)]);
  }
  if (!o) return weiger("Deze aanvraag bestaat niet.");
  if (o.status !== "aangevraagd") return weiger("Hierover is al besloten.");
  return klaar([wijzig(id, { status: d.verlenen ? "verleend" : "geweigerd", besluit: { motivering: d.motivering, op: nu }, afgesloten: nu }), taak.klaar(id, "besluiten", nu)]);
}

function reageer(i) {
  const e = i.event, s = i.stand, nu = i.nu, zaak = e.subject;
  if (!s) return null;
  if (e.type === "nl.vng.betalingen.betaling.voldaan") {
    const v = s.zaak && stand(s.zaak);
    return v && v._meta.type === Z && v.status === "wacht-op-betaling" ? { handelingen: [{ type: z("betaald"), subject: s.zaak, data: {} }] } : null;
  }
  if (e.type === "nl.vng.toetsen.toets.uitgevoerd") {
    if (s.door !== ACTOR) return null;
    const alle = query("nl.vng.toetsen.toets", `zaak = '${s.zaak}'`).filter((x) => x.door === ACTOR && x.status !== "vervallen");
    return alle.some((x) => x.status === "open") ? null : { handelingen: [{ type: z("getoetst"), subject: s.zaak, data: { toetsen: Object.fromEntries(alle.map((x) => [x.soort, x.status])) } }] };
  }
  const naar = (k, wie, o, t, x) => ({ handelingen: [verstuur(zaak, k, wie, o, t, nu), ...(x || [])] }), bezwaar = " Niet eens? Maak binnen zes weken bezwaar.";
  if (e.type === o_("besloten")) return naar("besluit", s.aanvrager, s.status === "verleend" ? "U mag alcohol schenken op uw feest" : "U krijgt geen ontheffing", s.besluit.motivering + (s.status === "verleend" ? " Houd de ontheffing bij de hand. Geen alcohol onder 18 jaar." : bezwaar));
  if (e.type === z("aangevraagd")) return naar("betalen", s.ondernemer, "Betaal om uw aanvraag te versturen", `De aanvraag kost ${euro(s.leges)}.`, [{ type: "nl.vng.betalingen.betaling.gevraagd", subject: `${zaak}/betaling/leges`, data: { zaak, voor: s.ondernemer, bedrag: s.leges, omschrijving: `leges horecavergunning ${s.zaaknaam}`, termijnDagen: 14 } }]);
  if (e.type === z("betaald")) return { handelingen: [...TOETSEN.map((t) => ({ type: "nl.vng.toetsen.toets.gevraagd", subject: `${zaak}/toets/${t.soort}`, data: { zaak, soort: t.soort, titel: t.titel, team: t.team, eigenaar: TEAM, werkdagen: t.dagen } })), verstuur(zaak, "ontvangen", s.ondernemer, "We beoordelen uw aanvraag", `U hoort voor ${tijd.leesbaar(s.beslisTot)} van ons.`, nu)] };
  if (e.type === z("besloten")) return naar("besluit", s.ondernemer, s.status === "verleend" ? "U krijgt de vergunning" : "U krijgt geen vergunning", s.besluit.motivering + (s.status === "verleend" ? ` Meld wanneer u opengaat. Gaat u niet open binnen ${REGEL.openBinnenMaanden} maanden, dan vervalt de vergunning.` : bezwaar));
  if (e.type === z("leidinggevenden-gemeld") && s.wijziging) return naar("wijziging-" + s.wijziging.gemeld, s.ondernemer, "We hebben uw melding ontvangen", "De nieuwe leidinggevende mag met deze bevestiging alvast werken. U hoort van ons of die op de vergunning komt.");
  if (e.type === z("geschorst")) return naar("geschorst-" + s.schorsing.op, s.ondernemer, "Uw vergunning is tijdelijk geschorst", `${s.schorsing.motivering} U mag tot en met ${tijd.leesbaar(s.schorsing.tot)} geen alcohol schenken.${bezwaar}`);
  if ([z("ingetrokken"), z("vervallen")].includes(e.type)) return naar("einde", s.ondernemer, "Uw vergunning geldt niet meer", s.besluit.motivering + bezwaar);
  return null;
}

function wekker(i) {
  const v = i.stand, w = i.wekker;
  if (!v || DICHT.includes(v.status)) return null;
  if (w.naam === "niet-geopend") return v.inGebruik ? null : { handelingen: [{ type: z("vervallen"), subject: w.zaak, data: { reden: `De zaak ging niet open binnen ${REGEL.openBinnenMaanden} maanden.` } }] };
  if (w.naam.startsWith("schorsing-")) return v.status === "geschorst" ? { handelingen: [{ type: z("schorsing-beeindigd"), subject: w.zaak, data: {} }] } : null;
  return { handelingen: [verstuur(w.zaak, w.naam, "team:" + TEAM, "Nog een week voor een horecavergunning", `${v.nummer} moet voor ${tijd.leesbaar(v.beslisTot)} af zijn.`, i.nu)] };
}

function mogelijk(i) {
  const s = i.stand;
  if (!s) return [z("aangevraagd"), o_("aangevraagd")];
  if (s.evenement) return s.status === "aangevraagd" ? [o_("besloten")] : [];
  if (!s.zaaknaam || DICHT.includes(s.status)) return [];
  return ["ingetrokken", ...({ besluit: ["besloten"], verleend: ["leidinggevenden-gemeld", "geschorst", ...(s.inGebruik ? [] : ["in-gebruik-genomen"])], geschorst: ["leidinggevenden-gemeld"] }[s.status] || []), ...(s.wijziging ? ["wijziging-besloten"] : [])].map(z);
}
