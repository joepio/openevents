// Schuldhulpverlening (Wet gemeentelijke schuldhulpverlening; Gedragscode
// Schuldhulpverlening en module Schuldregeling van de NVVK).
//
// - Aanmelden kan zelf, via het KCC, via een ketenpartner, of door ja te zeggen tegen
//   vroegsignalering. Eerste gesprek binnen vier weken; binnen drie werkdagen bij een
//   dreigende ontruiming, afsluiting of royement (Wgs art. 4).
// - Na het eerste gesprek volgt een beschikking met een plan van aanpak, of een weigering
//   (Wgs art. 4a). Wil de inwoner geen hulp, dan hoeft dat niet.
// - Stabilisatie: alle schuldeisers krijgen een kennisgeving. Budgetplan met versies.
// - Schuldregeling: saldo opvragen, voorstel, reacties, binnen 120 dagen. Een preferente
//   schuldeiser krijgt het dubbele percentage. Komt er een schuld bij, dan rekent de
//   module het voorstel voor iedereen opnieuw uit.
// - Weigert iemand: dwangakkoord bij de rechtbank (Faillissementswet art. 287a).
// - Na de uitdeling twee nazorggesprekken, na drie en na zes maanden.
//
// INSTELLINGEN: de beslistermijn van zes weken is die van Gouda (de wet: hooguit acht).
// Het vtlb komt uit de Recofa-calculator en wordt hier niet nagerekend.

const P = "nl.vng.schuldhulp.";
const T = P + "traject", S = P + "schuld";
const h = (s) => T + "." + s, hs = (s) => S + "." + s;
const TEAM = "schuldhulp";

const REGEL = {
  gesprekWeken: 4, gesprekBedreigendWerkdagen: 3, beslisWeken: 6, regelingDagen: 120,
  saldoDagen: 21, reactieDagen: 21, looptijd: 18, nazorgMaanden: [3, 6], waarschuwingDagen: 14, hercontroleMaanden: 6,
};
// Tijdens het sparen elk half jaar een hercontrole; niet meer op de einddatum zelf.
const hercontroles = (looptijd) => [6, 12, 18].filter((m) => m % REGEL.hercontroleMaanden === 0 && m < looptijd);
const DICHT = ["afgerond", "beeindigd", "geweigerd", "geen-hulp"];
const SCHRIJF = ["intake", "stabilisatie", "saldo-opgave", "voorstel", "dwangakkoord"];

// Verdeling: concurrent krijgt p, preferent 2p, nooit meer dan de vordering. Loopt een
// preferente schuld vol (2p > 1), dan gaat de rest naar de concurrente schulden.
// Centen die door afronden overblijven gaan naar de grootste restanten.
function verdeel(pot, schulden) {
  const pref = schulden.filter((s) => s.preferent).reduce((t, s) => t + s.bedrag, 0);
  const conc = schulden.filter((s) => !s.preferent).reduce((t, s) => t + s.bedrag, 0);
  if (!pref && !conc) return { percentage: 0, percentagePreferent: 0, bedragen: [] };
  let p = pot / (2 * pref + conc), pp = 2 * p;
  if (pp > 1) { pp = 1; p = conc ? (pot - pref) / conc : 1; }
  p = Math.max(0, Math.min(1, p)); pp = Math.min(1, pp);
  const exact = schulden.map((s) => s.bedrag * (s.preferent ? pp : p));
  const uit = exact.map(Math.floor);
  let over = Math.min(pot, pref + conc) - uit.reduce((a, b) => a + b, 0);
  const volgorde = exact.map((x, k) => [x - uit[k], k]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, k] of volgorde) if (over > 0 && uit[k] < schulden[k].bedrag) { uit[k]++; over--; }
  const rond = (x) => Math.round(x * 10000) / 100;
  return { percentage: rond(p), percentagePreferent: pref ? rond(pp) : 0, bedragen: uit };
}

const schuldenVan = (zaak) => query(S, `traject = '${zaak}'`, { pageSize: 200 });
const idVan = (s) => s._meta.subject;
const saldo = (s) => (s.saldo != null ? s.saldo : s.bedrag);
const som = (l) => l.reduce((t, x) => t + x.bedrag, 0);

function voorstel(zaak, t, schulden, nu) {
  const pot = t.beschikbaar;
  const v = verdeel(pot, schulden.map((s) => ({ bedrag: saldo(s), preferent: s.preferent })));
  const tot = tijd.eindeDag(tijd.dagen(nu, REGEL.reactieDagen));
  return [
    wijzig(zaak, { status: "voorstel", percentage: v.percentage, percentagePreferent: v.percentagePreferent, ronde: (t.ronde || 0) + 1 }),
    // Een nieuwe ronde vraagt iedereen opnieuw om een antwoord.
    ...schulden.map((s, k) => ({ id: idVan(s), nieuw: s._nieuw, data: { voorstel: v.bedragen[k], status: "voorstel" } }))
      .map((x) => (x.nieuw ? maak(x.id, S, { ...x.nieuw, ...x.data }) : wijzig(x.id, { ...x.data, reden: null }))),
    taak.open(zaak, "reacties", { titel: "Reacties van schuldeisers verwerken", team: TEAM, deadline: tot, toelichting: "Wacht op de schuldeisers." }, nu),
    wekkers.zet(zaak, "reacties", tot),
  ];
}

const nazorg = (zaak, nu) => REGEL.nazorgMaanden.map((m) => wekkers.zet(zaak, `nazorg-${m}`, tijd.maanden(nu, m)));

const gesprek = (zaak, t, nr, d, soort, i) => maak(`${zaak}/gesprek/${nr}`, P + "gesprek", {
  traject: zaak, inwoner: t.inwoner, ...(t.partner ? { partner: t.partner } : {}), soort, wijze: d.wijze,
  verschenen: d.verschenen !== false, ...(d.afspraken ? { afspraken: d.afspraken } : {}), door: i.actor.id, op: i.nu,
});
const aantal = (type, zaak) => query(type, `traject = '${zaak}'`, { pageSize: 200 }).length;

const beschikking = (zaak, t, soort, d, grondslag, nu, plan) => maak(`${zaak}/beschikking/${soort}`, P + "beschikking", {
  zaak, inwoner: t.inwoner, ...(t.partner ? { partner: t.partner } : {}), soort, motivering: d.motivering, grondslag, datum: nu,
  rechtsmiddel: "bezwaar binnen zes weken", ...(plan ? { planVanAanpak: plan } : {}),
});

const opruimen = (zaak) => [
  ...["eerste-gesprek", "besluit", "budget", "regeling", "saldo", "reacties", "dwangakkoord", "uitdelen", "nazorg", "hercontrole", "herstel"].map((x) => taak.vervalt(zaak, x)),
  ...["eerste-gesprek", "beslissen", "saldo", "reacties", "regeling", "waarschuwing", "aflossen", ...hercontroles(REGEL.looptijd).map((m) => `hercontrole-${m}`), ...REGEL.nazorgMaanden.map((m) => `nazorg-${m}`)].map((x) => wekkers.annuleer(zaak, x)),
];

function verwerk(i) {
  const e = i.handeling;
  if (e.type.startsWith(S + ".")) return verwerkSchuld(i);
  const d = e.data || {}, t = i.stand, nu = i.nu, zaak = e.subject, soort = soortVan(e.type, T + "."), rol = i.actor.claims.rol;

  if (soort === "aangemeld") {
    if (t) return weiger("Deze aanmelding bestaat al.");
    const inwoner = rol === "inwoner" ? i.actor.id : d.namens;
    if (!inwoner) return weiger("Voor wie is de aanmelding? (namens)");
    const wie = [inwoner, d.partner].filter(Boolean);
    for (const w of wie)
      if (query(T, `inwoner = '${w}' OR partner = '${w}'`).some((x) => !DICHT.includes(x.status)))
        return weiger("Voor deze inwoner of partner loopt al een traject.");
    const nood = d.bedreigend && d.bedreigend !== "geen";
    const voor = tijd.eindeDag(nood ? tijd.werkdagen(nu, REGEL.gesprekBedreigendWerkdagen) : tijd.weken(nu, REGEL.gesprekWeken));
    return klaar([
      maak(zaak, T, {
        inwoner, ...(d.partner ? { partner: d.partner } : {}), bedreigend: d.bedreigend || "geen", aangemeld: nu, eersteGesprekVoor: voor, status: "aangemeld", team: TEAM,
        aanmelding: { wijze: d.wijze || (rol === "ketenpartner" ? "ketenpartner" : rol === "kcc" ? "telefoon" : "website"), door: i.actor.id, ...(d.organisatie ? { organisatie: d.organisatie } : {}) },
      }),
      taak.open(zaak, "eerste-gesprek", { titel: nood ? "Eerste gesprek met spoed" : "Eerste gesprek plannen en voeren", team: TEAM, handeling: h("eerste-gesprek-gevoerd"), deadline: voor, prioriteit: nood ? "hoog" : "normaal" }, nu),
      wekkers.zet(zaak, "eerste-gesprek", voor),
    ]);
  }
  if (!t) return weiger("Dit traject bestaat niet.");
  if (DICHT.includes(t.status)) return weiger(`Het traject is ${t.status}.`);

  if (soort === "eerste-gesprek-gevoerd") {
    if (t.status !== "aangemeld") return weiger("Het eerste gesprek is al geweest.");
    const g = gesprek(zaak, t, 1, d, "intake", i);
    const velden = { hulpvraag: d.hulpvraag, hulpvraagVastgesteld: nu, burgerlijkeStaat: d.burgerlijkeStaat, gemeenschapVanGoederen: !!d.gemeenschapVanGoederen, behandelaar: i.actor.id };
    if (!d.wilHulp) return klaar([g, wijzig(zaak, { ...velden, status: "geen-hulp", resultaat: "Inwoner wil geen verdere hulp (Wgs art. 4a lid 2)", afgesloten: nu }), taak.klaar(zaak, "eerste-gesprek", nu), wekkers.annuleer(zaak, "eerste-gesprek")]);
    const beslisTot = tijd.eindeDag(tijd.weken(nu, REGEL.beslisWeken));
    return klaar([
      g, wijzig(zaak, { ...velden, status: "intake", beslisTot }),
      taak.klaar(zaak, "eerste-gesprek", nu), wekkers.annuleer(zaak, "eerste-gesprek"),
      taak.open(zaak, "budget", { titel: "Budgetplan en schulden in kaart brengen", team: TEAM, voor: i.actor.id, handeling: h("budget-vastgesteld"), deadline: tijd.eindeDag(tijd.weken(nu, 3)) }, nu),
      taak.open(zaak, "besluit", { titel: "Beschikking met plan van aanpak", team: TEAM, handeling: h("besloten"), deadline: beslisTot }, nu),
      wekkers.zet(zaak, "beslissen", beslisTot),
    ]);
  }
  if (t.status === "aangemeld" && soort !== "beeindigd") return weiger("Voer eerst het eerste gesprek.");

  if (soort === "budget-vastgesteld") {
    const nr = aantal(P + "budgetplan", zaak) + 1, inkomen = som(d.inkomsten), lasten = som(d.uitgaven);
    const cap = d.vtlb != null ? Math.max(0, inkomen - d.vtlb) : null;
    const id = `${zaak}/budgetplan/${nr}`;
    return klaar([
      maak(id, P + "budgetplan", {
        traject: zaak, inwoner: t.inwoner, ...(t.partner ? { partner: t.partner } : {}), versie: nr, per: nu, inkomsten: d.inkomsten, uitgaven: d.uitgaven, inkomen, lasten, saldo: inkomen - lasten,
        ...(cap != null ? { vtlb: d.vtlb, vtlbVersie: d.vtlbVersie || "onbekend", afloscapaciteit: cap } : {}), ...(d.vermogen != null ? { vermogen: d.vermogen } : {}), opgesteldDoor: i.actor.id,
      }),
      wijzig(zaak, { budgetplan: id, ...(cap != null ? { afloscapaciteit: cap } : {}), ...(d.vermogen != null ? { vermogen: d.vermogen } : {}) }),
      taak.klaar(zaak, "budget", nu),
      ...(t.status === "aflossen" ? [taak.klaar(zaak, "hercontrole", nu)] : []),
    ]);
  }
  if (soort === "besloten") {
    if (t.status !== "intake") return weiger("Er is al besloten.");
    if (d.besluit === "weigering") return klaar([
      beschikking(zaak, t, "weigering", d, "Wgs art. 3 en 4a", nu), ...opruimen(zaak), taak.klaar(zaak, "besluit", nu),
      wijzig(zaak, { status: "geweigerd", afgesloten: nu }),
    ]);
    if (!t.budgetplan) return weiger("Maak eerst een budgetplan: het plan van aanpak houdt rekening met de beslagvrije voet.");
    return klaar([
      beschikking(zaak, t, "toelating", d, "Wgs art. 4a", nu, { doelen: d.doelen || [], verplichtingen: ["alle informatie geven die nodig is", "meewerken aan de oplossing", ...(d.verplichtingen || [])], begeleiding: d.begeleiding || ["geen"], budgetplan: t.budgetplan, nazorg: `gesprekken na ${REGEL.nazorgMaanden.join(" en ")} maanden` }),
      wijzig(zaak, { status: "stabilisatie" }), taak.klaar(zaak, "besluit", nu), wekkers.annuleer(zaak, "beslissen"),
      taak.open(zaak, "regeling", { titel: "Stabiliseren, daarna schuldregeling starten", team: TEAM, handeling: h("regeling-gestart"), deadline: tijd.eindeDag(tijd.maanden(nu, 4)) }, nu),
    ]);
  }
  if (soort === "gesprek-gevoerd") {
    if (d.soort === "nazorg" && t.status !== "nazorg") return weiger("Nazorg begint na de uitdeling.");
    return klaar([
      gesprek(zaak, t, aantal(P + "gesprek", zaak) + 1, d, d.soort, i), wijzig(zaak, { behandelaar: i.actor.id }),
      ...(d.soort === "nazorg" ? [taak.klaar(zaak, "nazorg", nu)] : []),
    ]);
  }
  if (soort === "regeling-gestart") {
    if (t.status !== "stabilisatie") return weiger("Een regeling start na het besluit en de stabilisatie.");
    const schulden = schuldenVan(zaak);
    if (!schulden.length) return weiger("Voer eerst de schulden op.");
    if (t.afloscapaciteit == null) return weiger("Leg eerst een budgetplan met het vrij te laten bedrag vast.");
    const looptijd = d.product === "zonder-afloscapaciteit" ? 0 : d.looptijd || REGEL.looptijd;
    if (d.product === "zonder-afloscapaciteit" && t.afloscapaciteit > 0) return weiger(`Er is afloscapaciteit (${euro(t.afloscapaciteit)} per maand): kies een andere regeling.`);
    const beschikbaar = t.afloscapaciteit * looptijd + (t.vermogen || 0);
    if (!beschikbaar) return weiger("Er is niets te verdelen. Bespreek de Wsnp of een nulaanbod.");
    const regelingVoor = tijd.eindeDag(tijd.dagen(nu, REGEL.regelingDagen)), saldoVoor = tijd.eindeDag(tijd.dagen(nu, REGEL.saldoDagen));
    return klaar([
      wijzig(zaak, { status: "saldo-opgave", product: d.product, looptijd, beschikbaar, regelingVoor, ronde: 0 }),
      ...schulden.map((s) => wijzig(idVan(s), { status: "opgave-gevraagd" })),
      taak.klaar(zaak, "regeling", nu),
      taak.open(zaak, "saldo", { titel: "Saldo-opgaven verwerken, daarna voorstel doen", team: TEAM, handeling: h("voorstel-gedaan"), deadline: saldoVoor }, nu),
      wekkers.zet(zaak, "saldo", saldoVoor), wekkers.zet(zaak, "regeling", regelingVoor),
    ]);
  }
  if (soort === "voorstel-gedaan") {
    if (t.status !== "saldo-opgave") return weiger("Vraag eerst de saldo's op (regeling starten).");
    const schulden = schuldenVan(zaak), wacht = schulden.filter((s) => s.status !== "opgave-ontvangen");
    if (wacht.length) return weiger(`Nog geen saldo van: ${wacht.map((s) => s.schuldeiser).join(", ")}. Schat het of wacht.`);
    return klaar([...voorstel(zaak, t, schulden, nu), taak.klaar(zaak, "saldo", nu), wekkers.annuleer(zaak, "saldo")]);
  }
  if (soort === "dwangakkoord-gevraagd") {
    if (t.status !== "voorstel" && t.status !== "dwangakkoord") return weiger("Doe eerst een voorstel.");
    const schulden = schuldenVan(zaak);
    if (!schulden.some((s) => s.status === "niet-akkoord")) return weiger("Niemand heeft geweigerd.");
    if (schulden.some((s) => s.status === "voorstel")) return weiger("Wacht op de reactie van alle schuldeisers.");
    return klaar([
      wijzig(zaak, { status: "dwangakkoord", ...(d.zitting ? { zitting: d.zitting } : {}) }), taak.klaar(zaak, "reacties", nu), wekkers.annuleer(zaak, "reacties"),
      taak.open(zaak, "dwangakkoord", { titel: "Uitspraak dwangakkoord verwerken", team: TEAM, handeling: h("dwangakkoord-uitgesproken"), ...(d.zitting ? { deadline: tijd.eindeDag(d.zitting) } : {}) }, nu),
    ]);
  }
  if (soort === "dwangakkoord-uitgesproken") {
    if (t.status !== "dwangakkoord") return weiger("Er is geen dwangakkoord gevraagd.");
    if (!d.toegewezen) return klaar([
      beschikking(zaak, t, "beeindiging", { motivering: `De rechtbank wijst het dwangakkoord af. ${d.motivering || ""} Het verzoek om toelating tot de Wsnp loopt bij de rechtbank.` }, "Wgs art. 4a lid 6", nu),
      ...opruimen(zaak), taak.klaar(zaak, "dwangakkoord", nu), wijzig(zaak, { status: "beeindigd", resultaat: "Overgedragen aan de rechtbank (Wsnp)", afgesloten: nu }),
    ]);
    return klaar([
      ...schuldenVan(zaak).filter((s) => s.status === "niet-akkoord").map((s) => wijzig(idVan(s), { status: "akkoord-dwang" })),
      taak.klaar(zaak, "dwangakkoord", nu), ...akkoord(zaak, t, nu),
    ]);
  }
  if (soort === "uitgedeeld") {
    if (!["akkoord", "aflossen"].includes(t.status)) return weiger("Uitdelen kan als alle schuldeisers akkoord zijn.");
    if (t.status === "aflossen" && nu < t.aflossenTot) return weiger(`Bij schuldbemiddeling wordt er gespaard tot ${tijd.leesbaar(t.aflossenTot)}.`);
    const schulden = schuldenVan(zaak);
    const pot = d.bedrag != null ? d.bedrag : t.beschikbaar;
    const v = verdeel(pot, schulden.map((s) => ({ bedrag: saldo(s), preferent: s.preferent })));
    return klaar([
      ...schulden.map((s, k) => wijzig(idVan(s), { status: "voldaan", uitgekeerd: v.bedragen[k], kwijtgescholden: saldo(s) - v.bedragen[k] })),
      ...opruimen(zaak), taak.klaar(zaak, "uitdelen", nu), wijzig(zaak, { status: "nazorg" }), ...nazorg(zaak, nu),
    ]);
  }
  if (soort === "gewaarschuwd") {
    const tot = tijd.eindeDag(tijd.dagen(nu, d.termijnDagen || REGEL.waarschuwingDagen));
    return klaar([wijzig(zaak, { waarschuwing: { wat: d.wat, op: nu, tot } }), wekkers.zet(zaak, "waarschuwing", tot)]);
  }
  if (soort === "beeindigd") {
    if (d.reden === "afspraken-niet-nagekomen" && (!t.waarschuwing || nu <= t.waarschuwing.tot))
      return weiger("Waarschuw eerst en geef een termijn om het te herstellen.");
    return klaar([beschikking(zaak, t, "beeindiging", d, "Wgs art. 4a lid 6", nu), ...opruimen(zaak), wijzig(zaak, { status: "beeindigd", resultaat: d.reden, afgesloten: nu })]);
  }
  if (soort === "afgerond") {
    if (t.status !== "nazorg") return weiger("Afronden kan na de nazorg.");
    if (!query(P + "gesprek", `traject = '${zaak}' AND soort = 'nazorg'`).length) return weiger("Voer eerst een nazorggesprek.");
    return klaar([...opruimen(zaak), wijzig(zaak, { status: "afgerond", resultaat: d.resultaat, afgesloten: nu })]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

// Iedereen akkoord. Bij schuldbemiddeling spaart de inwoner eerst; anders meteen uitdelen.
function akkoord(zaak, t, nu) {
  const sparen = t.product === "schuldbemiddeling";
  const tot = tijd.eindeDag(tijd.maanden(nu, t.looptijd || 0));
  return [
    wijzig(zaak, { status: sparen ? "aflossen" : "akkoord", ...(sparen ? { aflossenTot: tot } : {}) }),
    taak.klaar(zaak, "reacties", nu), wekkers.annuleer(zaak, "reacties"), wekkers.annuleer(zaak, "regeling"),
    ...(sparen
      ? [wekkers.zet(zaak, "aflossen", tijd.dagen(tot, 1)), ...hercontroles(t.looptijd).map((m) => wekkers.zet(zaak, `hercontrole-${m}`, tijd.maanden(nu, m)))]
      // Saneringskrediet: binnen twee weken uitbetalen (NVVK, module Schuldregeling).
      : [taak.open(zaak, "uitdelen", { titel: "Uitdelen aan de schuldeisers", team: TEAM, handeling: h("uitgedeeld"), deadline: tijd.eindeDag(tijd.weken(nu, 2)) }, nu)]),
  ];
}

function verwerkSchuld(i) {
  const e = i.handeling, d = e.data || {}, nu = i.nu, id = e.subject, s = i.stand, soort = soortVan(e.type, S + ".");
  if (soort === "opgevoerd") {
    if (s) return weiger("Deze schuld staat er al.");
    const t = stand(d.traject);
    if (!t || !t.eersteGesprekVoor) return weiger("Dit traject bestaat niet.");
    if (!SCHRIJF.includes(t.status)) return weiger(`Schulden toevoegen kan niet als het traject ${t.status} is.`);
    if (t.status === "dwangakkoord") return weiger("De rechtbank beslist al over deze schuldenlijst.");
    const data = {
      traject: d.traject, inwoner: t.inwoner, ...(t.partner ? { partner: t.partner } : {}), schuldeiser: d.schuldeiser, contact: d.contact, ...(d.gemachtigde ? { gemachtigde: d.gemachtigde } : {}),
      bedrag: d.bedrag, preferent: !!d.preferent, convenant: !!d.convenant, ontstaanBij: d.ontstaanBij || "inwoner", ...(d.ontstaan ? { ontstaan: d.ontstaan } : {}),
    };
    if (t.status === "voorstel") {
      // Een schuld duikt op na het voorstel: het bedrag geldt als saldo en iedereen
      // krijgt een nieuw, lager voorstel.
      const alle = [...schuldenVan(d.traject), { ...data, saldo: d.bedrag, _nieuw: { ...data, saldo: d.bedrag }, _meta: { subject: id } }];
      return klaar(voorstel(d.traject, t, alle, nu));
    }
    return klaar([
      maak(id, S, { ...data, status: t.status === "saldo-opgave" ? "opgave-gevraagd" : "opgevoerd" }),
      ...(t.status === "saldo-opgave" ? [] : [wijzig(d.traject, { behandelaar: i.actor.id })]),
    ]);
  }
  if (!s) return weiger("Deze schuld bestaat niet.");
  const t = stand(s.traject);
  if (soort === "saldo-opgegeven") {
    if (t.status !== "saldo-opgave") return weiger("Er is nu geen saldo-opgave gevraagd.");
    if (d.geschat && i.actor.id === s.contact) return weiger("Een schatting doet de schuldhulpverlener.");
    return klaar([wijzig(id, { saldo: d.saldo, geschat: !!d.geschat, status: "opgave-ontvangen" })]);
  }
  if (soort === "voorstel-beantwoord") {
    if (s.status !== "voorstel" && s.status !== "niet-akkoord") return weiger("Er ligt geen voorstel.");
    if (!d.akkoord && !d.reden) return weiger("Geef een reden als u niet akkoord gaat.");
    const anderen = schuldenVan(s.traject).filter((x) => idVan(x) !== id);
    const iedereen = d.akkoord && anderen.every((x) => x.status === "akkoord");
    const beantwoord = anderen.every((x) => x.status !== "voorstel");
    return klaar([
      wijzig(id, { status: d.akkoord ? "akkoord" : "niet-akkoord", reden: d.akkoord ? null : d.reden }),
      ...(iedereen ? akkoord(s.traject, t, nu) : []),
      ...(!iedereen && beantwoord ? [
        taak.open(s.traject, "reacties", { titel: "Niet iedereen gaat akkoord: overleggen of dwangakkoord", team: TEAM, handeling: h("dwangakkoord-gevraagd"), toelichting: null, deadline: t.regelingVoor }, nu)] : []),
    ]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const e = i.event, nu = i.nu;
  // Vroegsignalering: een geaccepteerd aanbod is de aanvraag (Wgs art. 4 lid 1).
  if (e.type.startsWith("nl.vng.vroegsignalering.")) {
    const m = i.stand;
    if (!m || m.status !== "hulp-geaccepteerd" || bestaat(m.traject)) return null;
    const dreigt = m.bedreigend ? (query("nl.vng.vroegsignalering.signaal", `melding = '${e.subject}'`).find((s) => s.dreiging !== "geen") || {}).dreiging : null;
    return { handelingen: [{ type: h("aangemeld"), subject: m.traject, data: { namens: m.inwoner, wijze: "vroegsignalering", ...(dreigt ? { bedreigend: dreigt } : {}) } }] };
  }
  if (e.type.startsWith(S + ".")) {
    const s = i.stand, t = s && stand(s.traject);
    if (!t) return null;
    if (soortVan(e.type, S + ".") === "opgevoerd" && t.status === "voorstel") return { handelingen: voorstelBrieven(s.traject, t, nu) };
    if (soortVan(e.type, S + ".") === "opgevoerd" && t.status === "saldo-opgave") return { handelingen: [verstuur(idVan(s), "saldo", s.contact, "Verzoek om saldo-opgave", saldoTekst(s, t), nu)] };
    if (soortVan(e.type, S + ".") === "voorstel-beantwoord" && ["akkoord", "aflossen"].includes(t.status)) return { handelingen: [aanInwoner(s.traject, t, `akkoord-${t.ronde}`, "Alle schuldeisers zijn akkoord", akkoordTekst(t), nu)] };
    return null;
  }
  const t = i.stand, zaak = e.subject;
  if (!t || !t.eersteGesprekVoor) return null;
  const soort = soortVan(e.type, T + ".");
  const naar = (sleutel, onderwerp, tekst) => aanInwoner(zaak, t, sleutel, onderwerp, tekst, nu);
  if (soort === "aangemeld")
    return { handelingen: [naar("ontvangen", "We gaan u helpen met uw schulden",
      `Uw eerste gesprek is uiterlijk ${tijd.leesbaar(t.eersteGesprekVoor)}. Neem uw post en rekeningen mee, ook als ze nog dicht zijn. Sluit geen nieuwe leningen af.`)] };
  if (soort === "besloten") {
    const b = stand(`${zaak}/beschikking/${t.status === "geweigerd" ? "weigering" : "toelating"}`);
    if (t.status === "geweigerd") return { handelingen: [naar("besluit", "Besluit over schuldhulp", `U krijgt geen schuldhulp. ${b.motivering}\n\nNiet eens? U kunt binnen zes weken bezwaar maken.`)] };
    return { handelingen: [
      naar("besluit", "U krijgt schuldhulp", `Het plan van aanpak staat in uw zaak. ${b.motivering}\n\nWe schrijven uw schuldeisers aan en vragen hen om rust. Verandert er iets in uw inkomen of gezin? Laat het ons meteen weten.\n\nNiet eens? U kunt binnen zes weken bezwaar maken.`),
      ...schuldenVan(zaak).map((s) => verstuur(idVan(s), "kennisgeving", s.contact, "Kennisgeving schuldhulpverlening",
        `De gemeente helpt uw klant bij schulden. We vragen u de invordering te pauzeren. Uw vordering bij ons: ${euro(s.bedrag)}${s.gemachtigde ? ` (gemachtigde: ${s.gemachtigde})` : ""}. U hoort van ons als er een voorstel komt.`, nu)),
    ] };
  }
  if (soort === "regeling-gestart") return { handelingen: schuldenVan(zaak).map((s) => verstuur(idVan(s), "saldo", s.contact, "Verzoek om saldo-opgave", saldoTekst(s, t), nu)) };
  if (soort === "voorstel-gedaan") return { handelingen: voorstelBrieven(zaak, t, nu) };
  if (soort === "dwangakkoord-uitgesproken" && t.status !== "beeindigd") return { handelingen: [naar("dwangakkoord", "De rechter heeft het voorstel opgelegd", akkoordTekst(t))] };
  if (soort === "uitgedeeld") return { handelingen: [
    naar("uitgedeeld", "Uw schulden zijn geregeld", `Alle schuldeisers hebben hun deel gekregen; de rest is kwijtgescholden. We spreken u nog na ${REGEL.nazorgMaanden.join(" en ")} maanden.`),
    ...schuldenVan(zaak).map((s) => verstuur(idVan(s), "uitdeling", s.contact, "Uitdeling schuldregeling", `U ontvangt ${euro(s.uitgekeerd)} tegen finale kwijting van ${euro(saldo(s))}.`, nu)),
  ] };
  if (soort === "gewaarschuwd") return { handelingen: [naar(`waarschuwing-${tijd.datum(nu)}`, "Kom uw afspraken na", `${t.waarschuwing.wat}\n\nDoe dit voor ${tijd.leesbaar(t.waarschuwing.tot)}. Lukt het niet? Bel ons. Anders kan de schuldhulp stoppen.`)] };
  if (t.status === "beeindigd" && ["beeindigd", "dwangakkoord-uitgesproken"].includes(soort)) {
    const b = stand(`${zaak}/beschikking/beeindiging`);
    return { handelingen: [naar("beeindigd", "De schuldhulp stopt", `${b.motivering}\n\nNiet eens? U kunt binnen zes weken bezwaar maken. U kunt later opnieuw hulp vragen.`)] };
  }
  return null;
}

const aanInwoner = (zaak, t, sleutel, onderwerp, tekst, nu) => verstuur(zaak, sleutel, t.inwoner, onderwerp, tekst, nu);
const saldoTekst = (s, t) => `Geef binnen ${REGEL.saldoDagen} dagen het actuele saldo op van uw vordering (bij ons bekend: ${euro(s.bedrag)}). Reageert u niet, dan schatten we het. We ronden de regeling af voor ${tijd.leesbaar(t.regelingVoor)}.`;
const akkoordTekst = (t) => t.product === "schuldbemiddeling"
  ? `U spaart tot ${tijd.leesbaar(t.aflossenTot)} elke maand ${euro(t.afloscapaciteit)}. Elk half jaar kijken we of het bedrag nog klopt.`
  : "We verdelen het geld binnen twee weken over uw schuldeisers.";

const voorstelBrieven = (zaak, t, nu) => schuldenVan(zaak).map((s) => verstuur(idVan(s), `voorstel-${t.ronde}`, s.contact,
  t.ronde > 1 ? "Nieuw voorstel schuldregeling" : "Voorstel schuldregeling",
  `${t.ronde > 1 ? "Er is een schuld bij gekomen; dit voorstel vervangt het vorige. " : ""}Wij bieden u ${euro(s.voorstel)} tegen finale kwijting van ${euro(saldo(s))}. Dat is ${String(s.preferent ? t.percentagePreferent : t.percentage).replace(".", ",")}%. Reageer binnen ${REGEL.reactieDagen} dagen.`, nu));

function wekker(i) {
  const w = i.wekker, t = i.stand, nu = i.nu, zaak = w.zaak;
  if (!t || DICHT.includes(t.status)) return null;
  const team = (sleutel, onderwerp, tekst) => ({ handelingen: [verstuur(zaak, sleutel, "team:" + TEAM, onderwerp, tekst, nu)] });
  if (w.naam === "eerste-gesprek" && t.status === "aangemeld") return team("eerste-gesprek-te-laat", "Eerste gesprek is te laat", `De wettelijke termijn (Wgs art. 4) liep tot ${tijd.leesbaar(t.eersteGesprekVoor)}.`);
  if (w.naam === "beslissen" && t.status === "intake") return team("beslistermijn", "Beslistermijn schuldhulp verstreken", `De beschikking had er voor ${tijd.leesbaar(t.beslisTot)} moeten zijn.`);
  if (w.naam === "saldo" && t.status === "saldo-opgave") return team("saldo-te-laat", "Nog niet alle saldo's binnen", "Rappelleer of schat het saldo.");
  if (w.naam === "reacties" && t.status === "voorstel") return team(`reacties-te-laat-${t.ronde}`, "Nog niet alle schuldeisers reageerden", "Rappelleer. Blijft een reactie uit, leg dan niet akkoord vast met die reden.");
  if (w.naam === "regeling" && ["saldo-opgave", "voorstel", "dwangakkoord"].includes(t.status)) return team("regeling-120", "120 dagen verstreken", "Meld de schuldeisers waarom de regeling langer duurt en wanneer ze meer horen.");
  if (w.naam === "waarschuwing") return team("waarschuwing-verstreken", "Termijn na waarschuwing verstreken", "Is het hersteld? Zo niet, dan kan het traject beëindigd worden.");
  if (w.naam.startsWith("hercontrole-") && t.status === "aflossen") return { handelingen: [taak.handeling(taak.open(zaak, "hercontrole", { titel: "Halfjaarlijkse hercontrole van het budget", team: TEAM, handeling: h("budget-vastgesteld"), deadline: tijd.eindeDag(tijd.weken(nu, 4)) }, nu))] };
  if (w.naam === "aflossen" && t.status === "aflossen") return { handelingen: [taak.handeling(taak.open(zaak, "uitdelen", { titel: "Gespaard bedrag uitdelen", team: TEAM, handeling: h("uitgedeeld"), deadline: tijd.eindeDag(tijd.weken(nu, 2)) }, nu))] };
  if (w.naam.startsWith("nazorg-") && t.status === "nazorg") return { handelingen: [
    taak.handeling(taak.open(zaak, "nazorg", { titel: `Nazorggesprek na ${w.naam.slice(7)} maanden`, team: TEAM, handeling: h("gesprek-gevoerd"), deadline: tijd.eindeDag(tijd.weken(nu, 2)) }, nu)),
    aanInwoner(zaak, t, w.naam, "Hoe gaat het nu?", "We bellen u binnenkort om te horen hoe het gaat.", nu)] };
  return null;
}

function mogelijk(i) {
  const t = i.stand;
  if (!t) return [h("aangemeld"), hs("opgevoerd")];
  if (t.schuldeiser) return { "opgave-gevraagd": [hs("saldo-opgegeven")], "opgave-ontvangen": [hs("saldo-opgegeven")], voorstel: [hs("voorstel-beantwoord")], "niet-akkoord": [hs("voorstel-beantwoord")] }[t.status] || [];
  if (!t.eersteGesprekVoor) return [];
  const altijd = [h("budget-vastgesteld"), h("gesprek-gevoerd"), h("gewaarschuwd"), h("beeindigd")];
  return {
    aangemeld: [h("eerste-gesprek-gevoerd"), h("beeindigd")],
    intake: [h("besloten"), ...altijd], stabilisatie: [h("regeling-gestart"), ...altijd], "saldo-opgave": [h("voorstel-gedaan"), ...altijd],
    voorstel: [h("dwangakkoord-gevraagd"), ...altijd], dwangakkoord: [h("dwangakkoord-uitgesproken"), ...altijd],
    akkoord: [h("uitgedeeld"), ...altijd], aflossen: [h("uitgedeeld"), ...altijd], nazorg: [h("gesprek-gevoerd"), h("afgerond")],
  }[t.status] || [];
}

function vraag(i) {
  if (i.vraag !== "verdeling") return { fout: "Onbekende vraag." };
  const d = i.data || {}, v = verdeel(d.beschikbaar, d.schulden);
  return { percentage: v.percentage, percentagePreferent: v.percentagePreferent, schulden: d.schulden.map((s, k) => ({ schuldeiser: s.schuldeiser, bedrag: s.bedrag, krijgt: v.bedragen[k] })) };
}
