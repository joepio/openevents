// WOZ en gemeentelijke belastingen: aanslag, betalen in termijnen, bezwaar en uitspraak.
//
// De aanslag noemt de waarde, de woningen waarmee is vergeleken en het bedrag. Bezwaar kan zes
// weken na de dagtekening, door de eigenaar of een gemachtigde. Tijdens het bezwaar hoeft het
// deel waarover het verschil van mening gaat nog niet betaald te worden. De gemeente belt eerst;
// een taxateur kijkt opnieuw; de uitspraak komt in hetzelfde kalenderjaar. Valt de waarde lager
// uit, dan volgt een lagere rekening of geld terug. Hoger kan in bezwaar niet.
//
// Bronnen: rijksoverheid.nl over WOZ-bezwaar; uitvraag Helmond (TenderNed 396950).
// VOORBEELDWAARDEN: betaaltermijn, hoogste bedrag voor een regeling. TE VERIFIEREN: AWR en Wet
// WOZ art. 30, en dat een waarde in bezwaar niet omhoog kan (verbod van reformatio in peius).

const P = "nl.vng.woz.", G = P + "aanslag", Z = P + "bezwaar", R = P + "regeling", TEAM = "belastingen", B = "nl.vng.betalingen.betaling";
const g_ = (s) => G + "." + s, z = (s) => Z + "." + s, r_ = (s) => R + "." + s;
const REGEL = { bezwaarWeken: 6, betaalDagen: 60, regelingMax: 500000, eindeJaarWeken: 6 };
const ozb = (waarde, tarief) => Math.round((waarde * tarief) / 100000);
const DICHT = ["uitspraak", "ingetrokken"];
const vraagBetaling = (zaak, naam, wie, bedrag, omschrijving, dagen) => ({ type: B + ".gevraagd", subject: `${zaak}/betaling/${naam}`, data: { zaak, voor: wie, bedrag, omschrijving, termijnDagen: dagen } });
const openBetalingen = (zaak) => query(B, `zaak = '${zaak}' AND status = 'open'`);
const annuleer = (zaak, reden) => openBetalingen(zaak).map((b) => ({ type: B + ".geannuleerd", subject: b._meta.subject, data: { reden } }));

function verwerk(i) {
  const t = i.handeling.type;
  return t.startsWith(Z + ".") ? bezwaar(i) : t.startsWith(R + ".") ? regeling(i) : aanslag(i);
}

function aanslag(i) {
  const e = i.handeling, d = e.data || {}, a = i.stand, nu = i.nu, id = e.subject, soort = soortVan(e.type, G + ".");
  if (soort === "opgelegd") {
    if (a) return weiger("Deze aanslag bestaat al.");
    if (d.object.soort !== "bedrijf" && d.vergelijking.length < 3) return weiger("Onderbouw de waarde met minstens drie vergelijkbare verkopen.");
    const bedrag = ozb(d.waarde, d.tarief) + (d.heffing || 0);
    return klaar([maak(id, G, { ...d, nummer: { $counter: "AB-{jaar}-{n:6}" }, bedrag, openstaand: bedrag, betaaldBedrag: 0, dagtekening: tijd.datum(nu), bezwaarTot: tijd.eindeDag(tijd.termijn(tijd.weken(nu, REGEL.bezwaarWeken))), status: "opgelegd", team: TEAM })]);
  }
  if (!a) return weiger("Deze aanslag bestaat niet.");
  if (soort === "betaald") {
    const betaald = a.betaaldBedrag + d.bedrag, over = Math.max(0, a.bedrag - betaald);
    return klaar([wijzig(id, { betaaldBedrag: betaald, openstaand: over, ...(over ? {} : { status: a.status === "bezwaar" ? "bezwaar" : "betaald" }) })]);
  }
  if (soort === "aangemaand") return klaar([wijzig(id, { status: "aanmaning" }), taak.open(id, "aanmaning", { titel: "Aanslag niet betaald: bel of maan aan", team: TEAM, deadline: tijd.eindeDag(tijd.werkdagen(nu, 5)) }, nu)]);
  if (soort === "ambtshalve-verminderd") return d.waarde >= a.waarde ? weiger("Zelf aanpassen kan alleen omlaag.") : klaar([wijzig(id, nieuweWaarde(a, d.waarde))]);
  return weiger(`Onbekende handeling ${e.type}.`);
}
function nieuweWaarde(a, waarde) {
  const bedrag = ozb(waarde, a.tarief) + (a.heffing || 0);
  return { waarde, bedrag, openstaand: Math.max(0, bedrag - a.betaaldBedrag), onbestreden: null, status: bedrag <= a.betaaldBedrag ? "betaald" : "opgelegd" };
}

function bezwaar(i) {
  const e = i.handeling, d = e.data || {}, b = i.stand, nu = i.nu, id = e.subject, soort = soortVan(e.type, Z + ".");
  if (soort === "ingediend") {
    if (b) return weiger("Dit bezwaar bestaat al.");
    const a = stand(d.aanslag), gemachtigd = i.actor.claims.rol === "organisatie";
    if (!a || a._meta.type !== G) return weiger("Deze aanslag bestaat niet.");
    if (!gemachtigd && a.eigenaar !== i.actor.id) return weiger("Deze aanslag staat niet op uw naam.");
    if (d.eigenWaarde && d.eigenWaarde >= a.waarde) return weiger("Uw waarde is niet lager dan die van de gemeente.");
    if (query(Z, `zaak = '${d.aanslag}'`).some((x) => !DICHT.includes(x.status))) return weiger("Er loopt al een bezwaar tegen deze aanslag.");
    const jaar = nu.slice(0, 4), eind = `${jaar}-12-31T23:59:59.000Z`, laat = tijd.eindeDag(tijd.weken(nu, REGEL.eindeJaarWeken));
    const beslis = laat > eind ? laat : eind, onbestreden = d.eigenWaarde ? ozb(d.eigenWaarde, a.tarief) + (a.heffing || 0) : a.heffing || 0;
    return klaar([
      maak(id, Z, { nummer: { $counter: "WB-{jaar}-{n:5}" }, zaak: d.aanslag, indiener: i.actor.id, eigenaar: a.eigenaar, ...(gemachtigd ? { gemachtigde: i.actor.id } : {}), gronden: d.gronden, ...(d.eigenWaarde ? { eigenWaarde: d.eigenWaarde } : {}), horen: !!d.horen, ingediend: nu, tijdig: nu <= a.bezwaarTot, beslisTot: beslis, status: gemachtigd ? "machtiging-nodig" : "in-behandeling", team: TEAM }),
      wijzig(d.aanslag, { status: "bezwaar", onbestreden }),
      gemachtigd ? taak.open(id, "machtiging", { titel: "Lever de machtiging aan", voor: i.actor.id, handeling: z("machtiging-aangeleverd"), deadline: tijd.eindeDag(tijd.weken(nu, 2)) }, nu) : taak.open(id, "bellen", { titel: "Bel de eigenaar over de waarde", team: TEAM, handeling: z("gebeld"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 10)) }, nu),
      wekkers.zet(id, "termijn", tijd.weken(beslis, -4))]);
  }
  if (!b) return weiger("Dit bezwaar bestaat niet.");
  if (DICHT.includes(b.status)) return weiger("Dit bezwaar is afgesloten.");
  const a = stand(b.zaak), dicht = [...["machtiging", "bellen", "taxeren", "beantwoorden", "uitspraak"].map((t) => taak.vervalt(id, t)), wekkers.annuleer(id, "termijn")];
  if (soort === "ingetrokken") return klaar([...dicht, wijzig(id, { status: "ingetrokken", afgesloten: nu }), wijzig(b.zaak, { status: a.openstaand ? "opgelegd" : "betaald", onbestreden: null })]);
  if (soort === "machtiging-aangeleverd") return klaar([wijzig(id, { machtiging: d.bijlage, status: "in-behandeling" }), taak.klaar(id, "machtiging", nu), taak.open(id, "bellen", { titel: "Bel de gemachtigde over de waarde", team: TEAM, handeling: z("gebeld"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 10)) }, nu)]);
  if (soort === "uitspraak-gedaan") {
    if (d.uitkomst === "niet-ontvankelijk") {
      if (b.tijdig && b.status !== "machtiging-nodig") return weiger("Het bezwaar was op tijd en compleet. Beoordeel de waarde.");
    } else {
      if (b.status === "machtiging-nodig") return weiger("De machtiging ontbreekt nog.");
      if (!b.tijdig) return weiger("Het bezwaar kwam te laat. Klopt de waarde niet, verlaag die dan zelf (ambtshalve).");
      if (b.horen && !b.gehoord) return weiger("De eigenaar wil gehoord worden. Plan eerst het gesprek.");
      if (!b.taxatie) return weiger("Laat eerst een taxateur opnieuw kijken.");
      if (d.uitkomst === "gegrond" && (!d.waarde || d.waarde >= a.waarde)) return weiger("Bij een gegrond bezwaar hoort een lagere waarde. Hoger kan in bezwaar niet.");
    }
    const lager = d.uitkomst === "gegrond";
    return klaar([...dicht.filter((c) => c && !c.resourceId.endsWith("/uitspraak")), taak.klaar(id, "uitspraak", nu),
      wijzig(id, { status: "uitspraak", uitspraak: { uitkomst: d.uitkomst, motivering: d.motivering, waarde: lager ? d.waarde : a.waarde, ...(d.kostenvergoeding ? { kostenvergoeding: d.kostenvergoeding } : {}), op: nu, opTijd: nu <= b.beslisTot }, afgesloten: nu }),
      wijzig(b.zaak, lager ? nieuweWaarde(a, d.waarde) : { status: a.openstaand ? "opgelegd" : "betaald", onbestreden: null })]);
  }
  if (b.status === "machtiging-nodig") return weiger("De machtiging ontbreekt nog.");
  const taxeren = () => (b.taxatie || bestaat(taak.id(id, "taxeren")) ? null : taak.open(id, "taxeren", { titel: "Waarde opnieuw bekijken", team: "taxateurs", handeling: z("getaxeerd"), deadline: tijd.eindeDag(tijd.weken(nu, 4)) }, nu));
  if (soort === "gebeld") {
    if (d.voorstel && d.voorstel >= a.waarde) return weiger("Een voorstel is lager dan de huidige waarde.");
    return klaar([wijzig(id, { contact: { verslag: d.verslag, op: nu }, behandelaar: i.actor.id, ...(d.voorstel ? { voorstel: d.voorstel, status: "voorstel" } : {}) }), taak.klaar(id, "bellen", nu),
      d.voorstel ? taak.open(id, "beantwoorden", { titel: "Bent u het eens met deze waarde?", voor: b.indiener, handeling: z("voorstel-beantwoord"), deadline: tijd.eindeDag(tijd.weken(nu, 2)) }, nu) : taxeren()]);
  }
  if (soort === "voorstel-beantwoord") {
    if (b.status !== "voorstel") return weiger("Er ligt geen voorstel.");
    if (!d.akkoord) return klaar([wijzig(id, { status: "in-behandeling" }), taak.klaar(id, "beantwoorden", nu), taxeren()]);
    return klaar([...dicht.filter((c) => c && !c.resourceId.endsWith("/beantwoorden")), taak.klaar(id, "beantwoorden", nu), wijzig(id, { status: "uitspraak", uitspraak: { uitkomst: "gegrond", waarde: b.voorstel, motivering: "Samen afgesproken na telefonisch contact.", op: nu, opTijd: nu <= b.beslisTot }, afgesloten: nu }), wijzig(b.zaak, nieuweWaarde(a, b.voorstel))]);
  }
  if (soort === "getaxeerd") return klaar([wijzig(id, { taxatie: { waarde: d.waarde, toelichting: d.toelichting, door: i.actor.id, op: nu } }), taak.klaar(id, "taxeren", nu), taak.open(id, "uitspraak", { titel: "Uitspraak doen op bezwaar", team: TEAM, handeling: z("uitspraak-gedaan"), deadline: b.beslisTot }, nu)]);
  if (soort === "gehoord") return klaar([wijzig(id, { gehoord: { verslag: d.verslag, op: nu } })]);
  return weiger(`Onbekende handeling ${e.type}.`);
}

function regeling(i) {
  const e = i.handeling, d = e.data || {}, r = i.stand, nu = i.nu, id = e.subject, soort = soortVan(e.type, R + ".");
  if (soort === "gevraagd") {
    const a = stand(d.aanslag);
    if (r) return weiger("Deze regeling bestaat al.");
    if (!a || a._meta.type !== G || a.eigenaar !== i.actor.id) return weiger("Deze aanslag staat niet op uw naam.");
    if (a.status === "bezwaar") return weiger("Er loopt een bezwaar. Vraag een regeling aan na de uitspraak.");
    if (!a.openstaand) return weiger("Deze aanslag is al betaald.");
    if (query(R, `zaak = '${d.aanslag}'`).length) return weiger("Voor deze aanslag was er al een regeling. Bel ons.");
    if (a.openstaand > REGEL.regelingMax) return weiger(`Boven ${euro(REGEL.regelingMax)} bekijken we dit samen. Bel ons.`);
    return klaar([maak(id, R, { zaak: d.aanslag, inwoner: i.actor.id, termijnen: d.termijnen, bedrag: a.openstaand, perTermijn: Math.floor(a.openstaand / d.termijnen), betaald: 0, status: "loopt" }), wijzig(d.aanslag, { status: "regeling" })]);
  }
  if (!r || r.status !== "loopt") return weiger("Deze regeling loopt niet.");
  if (soort === "gestopt") return klaar([wijzig(id, { status: "gestopt", afgesloten: nu })]);
  const n = r.betaald + 1;
  return klaar([wijzig(id, { betaald: n, ...(n === r.termijnen ? { status: "afgerond", afgesloten: nu } : {}) })]);
}

const termijn = (id, r, n) => vraagBetaling(r.zaak, `termijn-${n}`, r.inwoner, n === r.termijnen ? r.bedrag - r.perTermijn * (r.termijnen - 1) : r.perTermijn, `termijn ${n} van ${r.termijnen}`, 30);
// Wat er na een besluit nog te betalen of terug te geven is.
function verreken(zaak, a) {
  const uit = annuleer(zaak, "nieuwe waarde"), teveel = a.betaaldBedrag - a.bedrag;
  if (a.openstaand) uit.push(vraagBetaling(zaak, "rest-" + a.waarde, a.eigenaar, a.openstaand, `gemeentelijke belastingen ${a.jaar}, na uitspraak`, REGEL.betaalDagen));
  if (teveel > 0) {
    const b = query(B, `zaak = '${zaak}' AND status = 'betaald'`).sort((p, q) => q.bedrag - p.bedrag)[0];
    if (b) uit.push({ type: B + ".terugbetaald", subject: b._meta.subject, data: { bedrag: teveel, reden: "lagere WOZ-waarde" } });
  }
  return uit;
}

function reageer(i) {
  const e = i.event, s = i.stand, nu = i.nu, t = e.type;
  if (!s) return null;
  if (t.startsWith(B + ".")) {
    const a = s.zaak && stand(s.zaak);
    if (!a || a._meta.type !== G) return null;
    const r = query(R, `zaak = '${s.zaak}' AND status = 'loopt'`)[0], hoort = r && e.subject.includes("/termijn-");
    if (t.endsWith(".voldaan")) return { handelingen: [{ type: g_("betaald"), subject: s.zaak, data: { bedrag: s.bedrag } }, ...(hoort ? [{ type: r_("termijn-betaald"), subject: r._meta.subject, data: {} }] : [])] };
    if (a.status === "bezwaar") return null;
    return { handelingen: [...(hoort ? [{ type: r_("gestopt"), subject: r._meta.subject, data: {} }] : []), { type: g_("aangemaand"), subject: s.zaak, data: {} }] };
  }
  if (t === g_("opgelegd")) return { handelingen: [vraagBetaling(e.subject, "aanslag", s.eigenaar, s.bedrag, `gemeentelijke belastingen ${s.jaar}`, REGEL.betaalDagen),
    verstuur(e.subject, "aanslag", s.eigenaar, `Uw gemeentelijke belastingen ${s.jaar}`, `Uw woning is volgens ons ${euro(s.waarde)} waard. In de aanslag ziet u met welke verkopen we vergeleken. U betaalt ${euro(s.bedrag)}. Niet eens met de waarde? Bel ons, of maak voor ${tijd.leesbaar(s.bezwaarTot)} gratis bezwaar.`, nu)] };
  if (t === g_("ambtshalve-verminderd")) return { handelingen: verreken(e.subject, s) };
  if (t === z("ingediend")) {
    const a = stand(s.zaak), rest = a.onbestreden - a.betaaldBedrag;
    return { handelingen: [...annuleer(s.zaak, "bezwaar"), ...(rest > 0 && a.openstaand ? [vraagBetaling(s.zaak, "onbestreden", a.eigenaar, rest, `gemeentelijke belastingen ${a.jaar}, het deel zonder bezwaar`, REGEL.betaalDagen)] : []),
      verstuur(e.subject, "ontvangen", s.indiener, "We hebben uw bezwaar", `${s.tijdig ? "" : "Uw bezwaar kwam te laat. We kijken nog wel of de waarde klopt. "}We bellen u. U hoort voor ${tijd.leesbaar(s.beslisTot)} van ons. Het deel waar u het niet mee eens bent, hoeft u nu niet te betalen.`, nu)] };
  }
  if (t === z("uitspraak-gedaan") || (t === z("voorstel-beantwoord") && s.status === "uitspraak")) {
    const u = s.uitspraak;
    return { handelingen: [...verreken(s.zaak, stand(s.zaak)), verstuur(e.subject, "uitspraak", s.indiener, u.uitkomst === "gegrond" ? "U krijgt gelijk: de waarde gaat omlaag" : "Onze uitspraak op uw bezwaar", `${u.motivering} De waarde is nu ${euro(u.waarde)}. Niet eens? Ga binnen zes weken in beroep bij de rechtbank.`, nu)] };
  }
  if (t === z("ingetrokken")) return { handelingen: verreken(s.zaak, stand(s.zaak)) };
  if (t === r_("gevraagd")) return { handelingen: [...annuleer(s.zaak, "betalingsregeling"), termijn(e.subject, s, 1), verstuur(s.zaak, "regeling", s.inwoner, "U betaalt in termijnen", `U betaalt ${s.termijnen} keer ${euro(s.perTermijn)}. Betaalt u een termijn niet op tijd, dan stopt de regeling.`, nu)] };
  if (t === r_("termijn-betaald") && s.status === "loopt") return { handelingen: [termijn(e.subject, s, s.betaald + 1)] };
  if (t === r_("gestopt")) return { handelingen: [verstuur(s.zaak, "regeling-gestopt", s.inwoner, "Uw betalingsregeling is gestopt", "U betaalde een termijn niet op tijd. Bel ons, dan kijken we wat er kan. Heeft u meer schulden? Vraag gratis hulp aan de gemeente.", nu)] };
  return null;
}

function wekker(i) {
  const b = i.stand;
  if (!b || DICHT.includes(b.status)) return null;
  return { handelingen: [verstuur(i.wekker.zaak, "termijn", b.behandelaar || "team:" + TEAM, "Nog vier weken voor een uitspraak", `${b.nummer} moet voor ${tijd.leesbaar(b.beslisTot)} af zijn.`, i.nu)] };
}

function mogelijk(i) {
  const s = i.stand, type = s && s._meta && s._meta.type;
  if (!s) return [g_("opgelegd"), z("ingediend"), r_("gevraagd")];
  if (type === G) return ["ambtshalve-verminderd"].map(g_);
  if (type !== Z || DICHT.includes(s.status)) return [];
  if (s.status === "machtiging-nodig") return ["machtiging-aangeleverd", "uitspraak-gedaan", "ingetrokken"].map(z);
  return ["gebeld", "getaxeerd", "gehoord", "uitspraak-gedaan", "ingetrokken", ...(s.status === "voorstel" ? ["voorstel-beantwoord"] : [])].map(z);
}
