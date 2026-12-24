// Geboorte: erkenning, aangifte, achternaam en akte (Burgerlijk Wetboek boek 1).
//
// De verloskundige geeft de medische verklaring rechtstreeks af. Een ouder doet daarna online
// aangifte met die verklaring: moment, geslacht en plaats staan er al in. Aangifte kan tot en met
// de derde dag na de geboorte; valt die in een weekend of op een feestdag, dan schuift ze door,
// en er zijn altijd minstens twee werkdagen. De achternaam bevestigen beide ouders. De ambtenaar
// maakt de akte op en het kind komt in de demo-BRP, met het adres van de moeder.
//
// Bron: rijksoverheid.nl over aangifte. TE VERIFIEREN: BW art. 1:5 (naam), 1:19 en verder.
// AANNAME: de partner in de BRP is ook juridisch de andere ouder; anders is erkenning nodig.

const P = "nl.vng.geboorte.", Z = P + "aangifte", E = P + "erkenning", K = P + "verklaring", PERSOON = "nl.vng.basisregistraties.persoon", TEAM = "burgerzaken";
const z = (s) => Z + "." + s, e_ = (s) => E + "." + s;
const REGEL = { gemeente: "Demodam", dagen: 3, werkdagen: 2, afschrift: 1680, minimumLeeftijd: 16 };
const achternaam = (p) => p.naam.trim().split(/\s+/).pop();

function laatsteDag(geboren) {
  const derde = tijd.termijn(tijd.dagen(geboren, REGEL.dagen)), werk = tijd.werkdagen(geboren, REGEL.werkdagen);
  return tijd.eindeDag(derde > werk ? derde : werk);
}
// De andere juridische ouder: de partner in de BRP, of wie het kind heeft erkend.
function andere(moeder, geboren) {
  const p = brp.persoon(moeder), partner = p && p.partner && (stand(p.partner) || brp.persoon(p.partner));
  if (partner) return { actor: partner.actor };
  const erk = query(E, `moeder = '${moeder}' AND status = 'erkend'`).filter((x) => x.gemeld < geboren).sort((a, b) => (a.gemeld < b.gemeld ? 1 : -1))[0];
  return erk ? { actor: erk.erkenner, naam: erk.naam } : null;
}

function verwerk(i) {
  const t = i.handeling.type;
  return t.startsWith(K + ".") ? verklaring(i) : t.startsWith(E + ".") ? erkenning(i) : aangifte(i);
}

function verklaring(i) {
  const d = i.handeling.data;
  if (i.stand) return weiger("Deze verklaring bestaat al.");
  if (d.geborenOp > i.nu) return weiger("De geboorte ligt in de toekomst.");
  if (!brp.persoon(d.moeder)) return weiger("We vinden de moeder niet in de BRP.");
  return klaar([maak(i.handeling.subject, K, { ...d, verloskundige: i.actor.id, afgegeven: i.nu, gebruikt: false })]);
}

function erkenning(i) {
  const e = i.handeling, d = e.data || {}, x = i.stand, nu = i.nu, id = e.subject, soort = soortVan(e.type, E + ".");
  if (soort === "gemeld") {
    const ik = brp.persoon(i.actor.id), m = brp.persoon(d.moeder);
    if (x) return weiger("Deze erkenning bestaat al.");
    if (!ik || !m) return weiger("We vinden u of de moeder niet in de BRP.");
    if (d.moeder === i.actor.id) return weiger("De moeder hoeft het kind niet te erkennen.");
    if (ik.geboortedatum && tijd.leeftijd(ik.geboortedatum, nu) < REGEL.minimumLeeftijd) return weiger(`Erkennen kan vanaf ${REGEL.minimumLeeftijd} jaar.`);
    if (m.partner && [ik._meta.subject, i.actor.id].includes(m.partner)) return weiger("U bent getrouwd of partner. Dan bent u vanzelf de ouder.");
    return klaar([maak(id, E, { moeder: d.moeder, erkenner: i.actor.id, naam: d.naam, gemeld: nu, status: "wacht-op-moeder", team: TEAM }), taak.open(id, "toestemmen", { titel: "Geeft u toestemming voor de erkenning?", voor: d.moeder, handeling: e_("toegestemd"), deadline: tijd.eindeDag(tijd.weken(nu, 4)) }, nu)]);
  }
  if (!x) return weiger("Deze erkenning bestaat niet.");
  if (["erkend", "geweigerd"].includes(x.status)) return weiger("Deze erkenning is afgerond.");
  if (soort === "toegestemd") return d.akkoord
    ? klaar([wijzig(id, { status: "controle" }), taak.klaar(id, "toestemmen", nu), taak.open(id, "beoordelen", { titel: "Erkenning beoordelen", team: TEAM, handeling: e_("besloten"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 5)) }, nu)])
    : klaar([wijzig(id, { status: "geweigerd", motivering: "De moeder gaf geen toestemming.", afgesloten: nu }), taak.klaar(id, "toestemmen", nu)]);
  if (x.status !== "controle") return weiger("De moeder heeft nog geen toestemming gegeven.");
  if (!d.akkoord && !d.motivering) return weiger("Leg uit waarom dit niet kan.");
  return klaar([wijzig(id, { status: d.akkoord ? "erkend" : "geweigerd", ...(d.motivering ? { motivering: d.motivering } : {}), afgesloten: nu }), taak.klaar(id, "beoordelen", nu)]);
}

function aangifte(i) {
  const e = i.handeling, d = e.data || {}, a = i.stand, nu = i.nu, id = e.subject, soort = soortVan(e.type, Z + ".");
  if (soort === "gedaan") {
    const v = stand(d.verklaring);
    if (a) return weiger("Deze aangifte bestaat al.");
    if (!v || v._meta.type !== K) return weiger("We hebben geen verklaring van de verloskundige.");
    if (v.gebruikt) return weiger("Voor dit kind is al aangifte gedaan.");
    if (v.gemeente !== REGEL.gemeente) return weiger(`Doe aangifte in de gemeente waar het kind is geboren: ${v.gemeente}.`);
    const o = andere(v.moeder, v.geborenOp);
    if (i.actor.id !== v.moeder && !(o && o.actor === i.actor.id)) return weiger("U bent volgens de BRP geen ouder. Erken het kind eerst, of laat de moeder aangifte doen.");
    if (!o && d.naam !== "moeder") return weiger("Er is geen andere ouder bekend. Het kind krijgt de achternaam van de moeder.");
    // Volgende kinderen van dezelfde ouders krijgen dezelfde achternaam.
    const m = brp.persoon(v.moeder), ander = o && brp.persoon(o.actor), samen = ander ? (m.kinderen || []).filter((k) => (ander.kinderen || []).includes(k)).map(stand).filter(Boolean) : [];
    const naam = samen.length ? achternaam(samen[0]) : { moeder: achternaam(m), ander: ander && achternaam(ander), beide: ander && `${achternaam(m)}-${achternaam(ander)}` }[d.naam];
    const uiterlijk = laatsteDag(v.geborenOp), laat = nu > uiterlijk, bevestigen = !!o && !samen.length, tweede = i.actor.id === v.moeder ? o && o.actor : v.moeder;
    return klaar([
      maak(id, Z, { nummer: { $counter: "GB-{jaar}-{n:4}" }, aangever: i.actor.id, moeder: v.moeder, ...(o ? { andereOuder: o.actor } : {}), verklaring: d.verklaring, voornamen: d.voornamen, achternaam: naam, naamkeuze: samen.length ? "zoals-eerder-kind" : d.naam, geslacht: v.geslacht, geborenOp: v.geborenOp, uiterlijk, teLaat: laat, naamAkkoord: [i.actor.id], gedaan: nu, afschriften: 0, status: bevestigen ? "naam-bevestigen" : "controle", team: TEAM }),
      wijzig(d.verklaring, { gebruikt: true }),
      bevestigen ? taak.open(id, "naam", { titel: `Klopt de achternaam ${naam}?`, voor: tweede, handeling: z("naam-bevestigd"), deadline: uiterlijk }, nu) : controleer(id, nu),
      laat ? taak.open(id, "te-laat", { titel: "Te late aangifte melden bij het Openbaar Ministerie", team: TEAM, deadline: tijd.eindeDag(tijd.werkdagen(nu, 2)) }, nu) : null]);
  }
  if (!a) return weiger("Deze aangifte bestaat niet.");
  if (soort === "afschrift-gevraagd") return a.status === "ingeschreven" ? klaar([wijzig(id, { afschriften: a.afschriften + d.aantal, afschriftVoor: i.actor.id })]) : weiger("De akte is er nog niet.");
  if (["ingeschreven", "geweigerd"].includes(a.status)) return weiger("Deze aangifte is afgerond.");
  if (soort === "naam-bevestigd") {
    if (a.status !== "naam-bevestigen") return weiger("De achternaam is al bevestigd.");
    if (a.naamAkkoord.includes(i.actor.id)) return weiger("De andere ouder moet dit bevestigen.");
    return klaar([wijzig(id, { naamAkkoord: [...a.naamAkkoord, i.actor.id], status: "controle" }), taak.klaar(id, "naam", nu), controleer(id, nu)]);
  }
  if (soort === "geweigerd") return klaar([wijzig(id, { status: "geweigerd", motivering: d.motivering, afgesloten: nu }), taak.vervalt(id, "naam"), taak.klaar(id, "opmaken", nu), wijzig(a.verklaring, { gebruikt: false })]);
  if (soort === "ingeschreven") {
    if (a.status !== "controle") return weiger("De achternaam is nog niet door beide ouders bevestigd.");
    const kind = `${id}/persoon`, m = brp.persoon(a.moeder), o = a.andereOuder && brp.persoon(a.andereOuder), naam = `${a.voornamen} ${a.achternaam}`;
    return klaar([
      wijzig(id, { status: "ingeschreven", akte: { nummer: d.aktenummer, op: nu, door: i.actor.id }, kind, afgesloten: nu }), taak.klaar(id, "opmaken", nu),
      maak(kind, PERSOON, { actor: `urn:actor:${kind}`, naam, geboortedatum: tijd.datum(a.geborenOp), ...(m.adres ? { adres: m.adres } : {}), sinds: tijd.datum(a.geborenOp) }),
      ...[m, o].filter(Boolean).map((p) => wijzig(p._meta.subject, { kinderen: [...(p.kinderen || []), kind] }))]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}
const controleer = (id, nu) => taak.open(id, "opmaken", { titel: "Akte van geboorte opmaken", team: TEAM, handeling: z("ingeschreven"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 1)) }, nu);

function reageer(i) {
  const e = i.event, s = i.stand, nu = i.nu, id = e.subject;
  if (!s) return null;
  if (e.type === K + ".afgegeven") return { handelingen: [verstuur(id, "aangeven", s.moeder, "Gefeliciteerd! Geef de geboorte aan", `Dit kan online, tot en met ${tijd.leesbaar(laatsteDag(s.geborenOp))}. De gegevens van de verloskundige staan al klaar.`, nu)] };
  if (e.type === e_("besloten")) return { handelingen: ["moeder", "erkenner"].map((w) => verstuur(id, `besluit-${w}`, s[w], s.status === "erkend" ? "De erkenning is geregeld" : "De erkenning kan niet", s.motivering || "U hoeft bij de geboorteaangifte niets meer te doen voor de erkenning.", nu)) };
  const ouders = (k, o, t) => ["moeder", "andereOuder"].filter((w) => s[w]).map((w) => verstuur(id, `${k}-${w}`, s[w], o, t, nu));
  if (e.type === z("ingeschreven")) return { handelingen: ouders("ingeschreven", `${s.voornamen} staat ingeschreven`, "De kinderbijslag komt vanzelf via de SVB. Meld uw kind binnen vier maanden aan bij uw zorgverzekering. Het consultatiebureau belt u.") };
  if (e.type === z("geweigerd")) return { handelingen: ouders("geweigerd", "We kunnen de geboorte niet inschrijven", s.motivering) };
  if (e.type === z("afschrift-gevraagd")) return { handelingen: [{ type: "nl.vng.betalingen.betaling.gevraagd", subject: `${id}/betaling/afschrift-${s.afschriften}`, data: { zaak: id, voor: s.afschriftVoor, bedrag: REGEL.afschrift, omschrijving: "afschrift geboorteakte", termijnDagen: 14 } }] };
  return null;
}

function mogelijk(i) {
  const s = i.stand, type = s && s._meta && s._meta.type;
  if (!s) return [K + ".afgegeven", e_("gemeld"), z("gedaan")];
  if (type === E) return { "wacht-op-moeder": [e_("toegestemd")], controle: [e_("besloten")] }[s.status] || [];
  if (type !== Z) return [];
  return ({ "naam-bevestigen": ["naam-bevestigd", "geweigerd"], controle: ["ingeschreven", "geweigerd"], ingeschreven: ["afschrift-gevraagd"] }[s.status] || []).map(z);
}

function vraag(i) {
  return i.vraag === "termijn" ? { uiterlijk: laatsteDag(i.data.geborenOp) } : { fout: "Onbekende vraag." };
}
